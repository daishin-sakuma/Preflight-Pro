'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { AnalysisResult, Finding, MarkerKind, Settings } from '@/lib/types';
import { DEFAULT_SETTINGS, MAX_FILE_BYTES, MM_PER_PT, designScale, pageRenderScale, sanitizeSettings } from '@/lib/types';
import { PAPER_PRESETS, paperSizeMm, presetLabel } from '@/lib/presets';
import type { PrecheckInfo } from '@/lib/estimateSize';
import ResultsPanel from '@/components/ResultsPanel';
import Preview2D, { type Preview2DHandle } from '@/components/Preview2D';
import { MARKER_STYLE, markerLabel, renderOverlays, applyWhiteOverprintSim } from '@/lib/overlay';
import { verdictOf } from '@/lib/verdict';
import SettingsForm from '@/components/SettingsForm';
import LangToggle from '@/components/LangToggle';
import SiteFooter from '@/components/SiteFooter';
import { HOME_FAQ } from '@/content/home';
import { inline } from '@/lib/md';
import {
  L, lt, tx, errorText, setLocale, storeLocale,
  type Locale, type LText,
} from '@/lib/i18n';
import { HOME_META, localePath, localeUrl } from '@/lib/site';
import { IconCheck, IconNotEqual, IconWarn, IconX } from '@/components/Icons';
import type { ViewCommand, Zoom3DApi, PaperFinish, FoldMode } from '@/components/Preview3D';

const Preview3D = dynamic(() => import('@/components/Preview3D'), { ssr: false });

// upload → confirm (settings review) → analyzing → result
type Phase = 'upload' | 'confirm' | 'analyzing' | 'result' | 'error';

const FORMAT_LABELS: Record<string, string | LText> = {
  pdf: 'PDF', ai: lt('Illustrator (PDF-compatible)', 'Illustrator (PDF互換)'), jpg: 'JPEG', jpeg: 'JPEG', png: 'PNG',
};
// format name for a file, from its extension
function formatLabel(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  return Object.prototype.hasOwnProperty.call(FORMAT_LABELS, ext)
    ? tx(FORMAT_LABELS[ext])
    : L('Unknown format', '不明な形式');
}

// Check settings persist across sessions (incl. custom size).
const SETTINGS_KEY = 'preflight-pro:settings:v1';
const THEME_KEY = 'preflight-pro:theme';

// In-page anchor scroll: offset for the sticky header + gap, eased over ~0.3s.
const SCROLL_OFFSET = 60; // header (44) + breathing room
// cubic-bezier easing evaluator (like CSS transition-timing-function)
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    let t = x;
    for (let i = 0; i < 6; i++) { const e = sx(t) - x; const d = dx(t); if (Math.abs(e) < 1e-4 || d === 0) break; t -= e / d; }
    return sy(t);
  };
}
// like easeInOutQuint, but a touch quicker to get moving and an even gentler,
// longer settle at the end.
const SCROLL_EASE = cubicBezier(0.62, 0, 0.05, 1);

function smoothScrollTo(targetY: number, duration = 1000) {
  const reduce = typeof matchMedia !== 'undefined'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // clamp to the actually reachable range so the ease lands exactly on the
  // target — otherwise the browser hard-clamps at the top/bottom mid-glide
  // and the motion stops abruptly.
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const y = Math.min(maxScroll, Math.max(0, targetY));
  if (reduce) { window.scrollTo(0, y); return; }
  const start = window.scrollY;
  const change = y - start;
  const t0 = performance.now();
  const ease = SCROLL_EASE;
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / duration);
    window.scrollTo(0, start + change * ease(p));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Crop a page preview to its trim box → the finished piece for the 3D view.
function croppedToTrim(result: AnalysisResult, pageIdx: number): { canvas: HTMLCanvasElement; wMm: number; hMm: number } | null {
  const src = result.previews[pageIdx];
  const geom = result.pages[pageIdx];
  if (!src || !geom) return null;
  const s = pageRenderScale(result, pageIdx);
  const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
  const trim = geom.trimBoxPt;
  if (!trim) {
    return {
      canvas: src,
      wMm: (vb[2] - vb[0]) * MM_PER_PT,
      hMm: (vb[3] - vb[1]) * MM_PER_PT,
    };
  }
  const x = (trim[0] - vb[0]) * s;
  const w = (trim[2] - trim[0]) * s;
  const h = (trim[3] - trim[1]) * s;
  const y = src.height - (trim[3] - vb[1]) * s;
  const k = ssFactor(w, h);
  const out = document.createElement('canvas');
  out.width = Math.max(2, Math.round(w * k));
  out.height = Math.max(2, Math.round(h * k));
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x, y, w, h, 0, 0, out.width, out.height);
  return { canvas: out, wMm: (trim[2] - trim[0]) * MM_PER_PT, hMm: (trim[3] - trim[1]) * MM_PER_PT };
}

// Full page (bleed included) composited with the selected overlays — used by
// the 3D preview when guides / dims / TAC are switched on.
// target long-edge (px) for the 3D paper texture, so small previews aren't
// magnified by the GPU into a jagged/soft mess (overlays stay crisp too).
const TEX_TARGET = 2600;

// Longest document whose remaining pages are measured without being asked.
const AUTO_MEASURE_MAX_PAGES = 100;
const ssFactor = (w: number, h: number) =>
  Math.min(3, Math.max(1, TEX_TARGET / Math.max(w, h)));

// `into`: a canvas from an earlier call to draw into again. Toggling an overlay
// then repaints two existing ~2600px canvases instead of allocating new ones
// (and new GPU textures) every time.
function compositedFullPage(
  result: AnalysisResult, settings: Settings, pageIdx: number,
  opts: { showTac: boolean; showGuides: boolean; showDims: boolean; showBleed: boolean; markerKind: MarkerKind | null; simWhiteOp: boolean },
  into?: HTMLCanvasElement | null,
): { canvas: HTMLCanvasElement; wMm: number; hMm: number } | null {
  const src = result.previews[pageIdx];
  const geom = result.pages[pageIdx];
  if (!src || !geom) return null;
  const k = ssFactor(src.width, src.height);
  const out = into ?? document.createElement('canvas');
  const W = Math.round(src.width * k), H = Math.round(src.height * k);
  if (out.width !== W) out.width = W;
  if (out.height !== H) out.height = H;
  const ctx = out.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, out.width, out.height);
  const { simWhiteOp, ...overlayOpts } = opts;
  if (simWhiteOp) applyWhiteOverprintSim(out, result, pageIdx, pageRenderScale(result, pageIdx) * k);
  renderOverlays(out, { result, settings, pageIdx, ...overlayOpts, scaleOverride: pageRenderScale(result, pageIdx) * k });
  const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
  const wMm = (vb[2] - vb[0]) * MM_PER_PT;
  return {
    canvas: out,
    wMm,
    // Derive height from the texture's own aspect ratio (not the ordered page
    // height): for a raster whose aspect ≠ the ordered size, the artwork keeps
    // the file's true proportions so the texture — and the dimension/bleed
    // overlays baked into it — aren't stretched onto the 3D paper mesh.
    hMm: wMm * (out.height / out.width),
  };
}

export interface GuideLink { slug: string; title: string }

interface Props {
  initialLocale: Locale;
  /** Titles of the guide articles in both languages, for the links on the landing page. */
  guides: Record<Locale, GuideLink[]>;
}

export default function HomeApp({ initialLocale, guides }: Props) {
  // ---- language ----
  // The page starts in the language of its URL (/ is English, /ja Japanese),
  // which is also the language of the exported HTML. The module state in
  // lib/i18n.ts is set on every render, before any L() below, so it always
  // matches the React state.
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  setLocale(locale);

  const [phase, setPhase] = useState<Phase>('upload');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const resultRef = useRef<AnalysisResult | null>(null); // latest result, for callbacks
  resultRef.current = result;
  const [errorMsg, setErrorMsg] = useState<LText | null>(null); // both languages: follows a switch
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const preReqRef = useRef(0);                       // latest pre-check request (older ones are ignored)
  const analyzedFileRef = useRef<File | null>(null); // file behind the current result
  const analyzedSettingsRef = useRef<Settings>(DEFAULT_SETTINGS); // settings that result was judged with
  useEffect(() => {
    document.documentElement.lang = locale;
    // The findings are text in the language they were generated in: re-derive
    // them from the analysis that is already there.
    if (!resultRef.current) return;
    let cancelled = false;
    void import('@/lib/analyze').then(({ evaluate }) => {
      if (!cancelled) setResult((r) => (r ? evaluate(r, analyzedSettingsRef.current) : r));
    });
    return () => { cancelled = true; };
  }, [locale]);
  // The language switch is a link to the other version of the page, but here
  // it switches in place, so a loaded file and its results are kept: the text
  // changes, and the address and the tab title follow to the other version
  // (a reload or a shared link then opens that version).
  const switchLocale = useCallback((next: Locale) => {
    setLocale(next);
    storeLocale(next);
    setLocaleState(next); // → the [locale] effect above re-derives the findings
    window.history.replaceState(null, '', localePath(next, '/') + window.location.search + window.location.hash);
    document.title = HOME_META[next].title;
  }, []);
  const scCloseRef = useRef<HTMLButtonElement>(null);
  const scReturnFocus = useRef<HTMLElement | null>(null);
  const disposeRef = useRef<(() => void) | null>(null); // releases the previous PDF's retained doc
  const preview2dRef = useRef<Preview2DHandle>(null);
  const preview3dApiRef = useRef<Zoom3DApi | null>(null);
  const previewColRef = useRef<HTMLDivElement>(null);
  const [panelMaxH, setPanelMaxH] = useState<number | undefined>(undefined);
  const [scMounted, setScMounted] = useState(false); // shortcuts modal in DOM
  const [scOpen, setScOpen] = useState(false);        // shortcuts modal visible (transition)
  const scTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openShortcuts = useCallback(() => {
    if (scTimer.current) clearTimeout(scTimer.current);
    scReturnFocus.current = document.activeElement as HTMLElement | null;
    setScMounted(true);
    requestAnimationFrame(() => setScOpen(true)); // next frame → enter transition
  }, []);
  const closeShortcuts = useCallback(() => {
    setScOpen(false);
    if (scTimer.current) clearTimeout(scTimer.current);
    scTimer.current = setTimeout(() => setScMounted(false), 300); // unmount after exit
    scReturnFocus.current?.focus?.();              // back to where the dialog was opened from
    scReturnFocus.current = null;
  }, []);
  // modal dialog: focus moves into it when it opens
  useEffect(() => { if (scMounted) scCloseRef.current?.focus(); }, [scMounted]);

  // preview state
  const [tab, setTab] = useState<'3d' | '2d'>('3d');
  const [pageIdx, setPageIdx] = useState(0);
  const [showTac, setShowTac] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [showDims, setShowDims] = useState(true);
  const [showBleed, setShowBleed] = useState(true);
  const [markerKind, setMarkerKind] = useState<MarkerKind | null>(null);
  const [simWhiteOp, setSimWhiteOp] = useState(false); // white-overprint print simulation
  const [autoRotate, setAutoRotate] = useState(false);
  const [command, setCommand] = useState<ViewCommand>({ cmd: 'reset', n: 0 });
  const [facing3d, setFacing3d] = useState<'front' | 'back'>('front'); // which face the 3D camera sees
  const [paperFinish, setPaperFinish] = useState<PaperFinish>('matte'); // 3D paper surface
  const [fold, setFold] = useState<FoldMode>('none');                   // 3D fold simulation
  const [foldAngle, setFoldAngle] = useState(100);                      // fold opening angle (deg)
  const [pageLoading, setPageLoading] = useState(false); // on-demand page render in flight
  const [exporting, setExporting] = useState(false);     // report download in flight

  // Return to the top (upload) page — used by the header logo.
  const goHome = useCallback(() => {
    disposeRef.current?.();
    disposeRef.current = null;
    fileRef.current = null;
    analyzedFileRef.current = null;
    preReqRef.current++;               // drop any pre-check still in flight
    // (lazy modules: nothing to forget when the worker module never loaded)
    void import('@/lib/analysisWorker').then((m) => m.forgetScan());
    setResult(null);
    setPre(null);
    setEstimating(false);
    setMarkerKind(null);
    setPhase('upload');
  }, []);

  // Match the results panel's scroll height to the preview column (desktop),
  // so it scrolls on its own instead of stretching the page.
  useEffect(() => {
    if (phase !== 'result') return;
    const el = previewColRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setPanelMaxH(window.innerWidth > 1000 ? el.offsetHeight : undefined);
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    update();
    return () => { ro.disconnect(); window.removeEventListener('resize', update); };
  }, [phase, result]);

  // Page turning (works in both 2D and 3D; also bound to ← / → keys).
  // Wraps around: past the last page → first, before the first → last, so a
  // 2-page front/back can be flipped repeatedly with one arrow. When the
  // result supports on-demand rendering (PDF), every page is navigable and
  // renders as you reach it; otherwise navigation stays within the previews.
  const viewablePages = result
    ? (result.ensurePage ? result.pageCount : Math.min(result.pageCount, result.previews.length))
    : 0;
  const goPage = useCallback((delta: number) => {
    if (viewablePages > 1) {
      setPageIdx((i) => ((i + delta) % viewablePages + viewablePages) % viewablePages);
    }
  }, [viewablePages]);

  // Keyboard shortcuts while viewing results (ignored while typing in a field
  // or when a browser/OS modifier is held).
  useEffect(() => {
    if (phase !== 'result') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      // active-view zoom/fit helpers, shared by both the 2D and 3D previews
      const zoom = (dir: 1 | -1) => {
        if (tab === '2d') (dir > 0 ? preview2dRef.current?.zoomIn() : preview2dRef.current?.zoomOut());
        else (dir > 0 ? preview3dApiRef.current?.zoomIn() : preview3dApiRef.current?.zoomOut());
      };
      const fitView = () => (tab === '2d' ? preview2dRef.current?.fit() : preview3dApiRef.current?.reset());
      // ⌘0 / Ctrl+0 → fit the active preview (overrides browser reset-zoom)
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === '0') {
        e.preventDefault();
        fitView();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        // ---- both views ----
        case 'ArrowLeft': e.preventDefault(); goPage(-1); break;   // previous page
        case 'ArrowRight': e.preventDefault(); goPage(1); break;   // next page
        case '2': setTab('2d'); break;                             // 2D proof
        case '3': setTab('3d'); break;                             // 3D preview
        case '+': case '=': e.preventDefault(); zoom(1); break;    // zoom in
        case '-': case '_': e.preventDefault(); zoom(-1); break;   // zoom out
        case '0': fitView(); break;                                // fit
        case 'g': case 'G': setShowGuides((v) => !v); break;       // guides
        case 'd': case 'D': setShowDims((v) => !v); break;         // dimensions
        case 'b': case 'B': setShowBleed((v) => !v); break;        // bleed
        case 'i': case 'I': setShowTac((v) => !v); break;          // ink
        case 'o': case 'O': setSimWhiteOp((v) => !v); break;       // white-overprint sim
        // ---- 3D only ----
        case ' ': if (tab === '3d') { e.preventDefault(); setAutoRotate((v) => !v); } break; // spin
        case 'f': case 'F': if (tab === '3d') setCommand((c) => ({ cmd: facing3d === 'back' ? 'front' : 'back', n: c.n + 1 })); break; // flip front/back
        case 'r': case 'R': if (tab === '3d') setCommand((c) => ({ cmd: 'reset', n: c.n + 1 })); break; // reset view
        // ---- help / dismiss ----
        case '?': e.preventDefault(); scMounted ? closeShortcuts() : openShortcuts(); break;
        case 'Escape':
          if (scMounted) closeShortcuts();
          else setMarkerKind(null);
          break;
        default: break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, tab, facing3d, goPage, scMounted, openShortcuts, closeShortcuts]);

  // Locate a finding's spots: jump to the 2D view (and its first page).
  // Toggling the same finding off just clears the markers — the current
  // view/page is left as-is.
  const onLocate = useCallback((f: Finding) => {
    if (!f.markerKind) return;
    if (markerKind === f.markerKind) {
      setMarkerKind(null);
      return;
    }
    setMarkerKind(f.markerKind);
    setTab('2d');
    if (result) {
      const first = result.markers.find((m) => m.kind === f.markerKind);
      const navigable = result.ensurePage ? result.pageCount : result.previews.length;
      if (first && first.page - 1 < navigable) setPageIdx(first.page - 1);
    }
  }, [markerKind, result]);

  const runAnalysis = useCallback(async (file: File, s: Settings) => {
    fileRef.current = file;
    // Re-check of the PDF that is already analyzed, with other criteria: the
    // file's data is unchanged, only the judgement differs — so the findings
    // are re-derived on the spot instead of parsing and rendering it all again.
    // (A different ink limit changes the measured ink map itself, so that one
    // does need the full run.)
    const prev = resultRef.current;
    if (prev && prev.kind === 'pdf' && analyzedFileRef.current === file
        && analyzedSettingsRef.current.tacLimit === s.tacLimit) {
      const { evaluate } = await import('@/lib/analyze');
      analyzedSettingsRef.current = s;
      setMarkerKind(null);
      setResult(evaluate(prev, s));
      setPhase('result');
      return;
    }
    setPhase('analyzing');
    setMarkerKind(null);
    setSimWhiteOp(false);
    setProgress(L('Loading file…', 'ファイルを読み込んでいます…'));
    try {
      const { analyzeFile } = await import('@/lib/analyze');
      const r = await analyzeFile(file, s, setProgress);
      disposeRef.current?.();            // release the previous file's retained PDF
      disposeRef.current = r.dispose ?? null;
      // a different file starts from a neutral 3D view: the previous file's
      // fold / spin does not carry over (a re-check of the same file keeps them)
      if (analyzedFileRef.current !== file) {
        setFold('none');
        setFoldAngle(100);
        setAutoRotate(false);
        setShowTac(false);
      }
      analyzedFileRef.current = file;
      analyzedSettingsRef.current = s;
      setResult(r);
      setPageIdx(0);
      setTab('3d');
      setPhase('result');
    } catch (e: unknown) {
      setErrorMsg(errorText(e));
      setPhase('error');
    }
  }, []);

  // In-page anchor links (landing nav / in-text): scroll with a header offset
  // so the target isn't hidden, eased over 0.3s like the rest of the app.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = a.getAttribute('href')!.slice(1);
      const el = id ? document.getElementById(id) : null;
      if (!el) return;
      e.preventDefault();
      const y = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET;
      smoothScrollTo(y);
      history.replaceState(null, '', `#${id}`);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // On the confirm screen, Enter runs the check — but not while a value field
  // (size / bleed / ink / dpi / dropdown) is focused, so confirming an input
  // with Enter doesn't accidentally start the check.
  useEffect(() => {
    if (phase !== 'confirm') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      e.preventDefault();
      if (fileRef.current) runAnalysis(fileRef.current, settings);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, runAnalysis, settings]);

  // Selecting a file moves to the settings-confirmation step; the check only
  // starts when the user explicitly presses Start check. Size estimation
  // (from TrimBox / image DPI) runs in the background for the confirm screen.
  const onFile = useCallback((f: File | null | undefined) => {
    if (!f) return;
    fileRef.current = f;
    setPhase('confirm');
    setPre(null);
    // Each selection gets a request id. Picking a second file while the first
    // is still being inspected must not let the first one's (later) answer
    // overwrite the pre-check shown for the second.
    const req = ++preReqRef.current;
    // the pre-check reads the whole file into memory: skip it for a file the
    // full check will refuse anyway (which then explains the size limit)
    if (f.size > MAX_FILE_BYTES) { setEstimating(false); return; }
    setEstimating(true);
    void (async () => {
      let info: PrecheckInfo | null = null;
      try {
        const buf = new Uint8Array(await f.arrayBuffer());
        // byte scanning runs in a Web Worker so huge files don't freeze the UI
        // (the worker keeps this scan under the file's key for the full check)
        const { precheckOffThread, fileKey } = await import('@/lib/analysisWorker');
        info = await precheckOffThread(buf, settings.bleedMm, fileKey(f));
      } catch {
        info = null;
      }
      if (preReqRef.current !== req) return;       // superseded by a newer file
      setPre(info);
      setEstimating(false);
    })();
  }, [settings.bleedMm]);
  // <input type="file">: take the File, then clear the input so choosing the
  // very same file again still fires a change event
  const onInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = '';
    onFile(f);
  }, [onFile]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    setSettings((s) => ({ ...s, [k]: v }));

  // ---- theme (dark = default identity / light) ----
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    try {
      if (localStorage.getItem(THEME_KEY) === 'light') setTheme('light');
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (theme === 'light') document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* quota */ }
  }, [theme]);

  // ---- settings persistence (localStorage) ----
  useEffect(() => {
    try {
      const stored = localStorage.getItem(SETTINGS_KEY);
      // stored values are untrusted input (hand-edited, written by an older
      // version, or by another script on this origin): validate every field
      if (stored) setSettings(sanitizeSettings(JSON.parse(stored)));
    } catch { /* corrupted storage — keep defaults */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* quota */ }
  }, [settings]);

  // ---- pre-check (size estimate + quick facts) state ----
  const [pre, setPre] = useState<PrecheckInfo | null>(null);
  const [estimating, setEstimating] = useState(false);
  // bumped by "Use detected settings" to remount the form (resets sticky Custom… modes)
  const [settingsFormKey, setSettingsFormKey] = useState(0);

  // Finished-size estimate for the confirm screen. When the file carries no size
  // metadata (e.g. an image with no embedded DPI), fall back to pixel count ÷ the
  // configured required-resolution (minDpi) so the size is still derivable and
  // "Use detected settings" stays usable.
  const estSize = useMemo(() => {
    if (!pre) return null;
    if (pre.size) return { ...pre.size, fromDpi: false };
    if (pre.image?.width && pre.image?.height && settings.minDpi > 0) {
      const dpi = settings.minDpi;
      const wMm = Math.round((pre.image.width / dpi) * 25.4 * 10) / 10;
      const hMm = Math.round((pre.image.height / dpi) * 25.4 * 10) / 10;
      const px = `${pre.image.width.toLocaleString()}×${pre.image.height.toLocaleString()}px`;
      return {
        wMm, hMm, presetId: null as string | null, landscape: wMm > hMm,
        sourceLabel: lt(`From ${px} at the set ${dpi}dpi`, `${px} を必要解像度 ${dpi}dpi で換算`),
        fromDpi: true,
      };
    }
    return null;
  }, [pre, settings.minDpi]);
  // the paper preset the estimate matched, if any
  const estPreset = estSize?.presetId ? PAPER_PRESETS.find((p) => p.id === estSize.presetId) : undefined;

  // settings the pre-check could infer from the file (size + bleed + dpi)
  const detected = useMemo(() => {
    if (!pre) return null;
    // real size = file size × design scale (1 for full-size data)
    const sc = designScale(settings);
    const d: Partial<Settings> = {};
    if (estSize) {
      // at reduced scale the file dimensions don't map to a paper preset, so
      // import the real (scaled-up) size as a custom size.
      if (sc === 1 && estSize.presetId) { d.paperId = estSize.presetId; d.landscape = estSize.landscape; }
      else { d.paperId = 'custom'; d.customWmm = Math.round(estSize.wMm * sc * 10) / 10; d.customHmm = Math.round(estSize.hMm * sc * 10) / 10; d.landscape = estSize.wMm > estSize.hMm; }
    }
    // measured bleed from a PDF TrimBox (real size = file bleed × scale; snap to nearest option)
    if (pre.kind === 'pdf' && pre.hasTrimBox && pre.bleedMm != null && pre.bleedMm * sc > 0.3) {
      const realBleed = pre.bleedMm * sc;
      d.bleedMm = [0, 2, 3, 5, 10].reduce((a, b) => Math.abs(b - realBleed) < Math.abs(a - realBleed) ? b : a);
    }
    // embedded image resolution → required resolution (real dpi = file dpi ÷ scale).
    // Ignore screen-resolution metadata (< 70dpi, e.g. the 72dpi default) — the
    // same guard the size estimate uses — so applying it can't silently loosen
    // the required-resolution check.
    if (pre.image?.dpi && pre.image.dpi >= 70) d.minDpi = Math.round(pre.image.dpi / sc);
    return Object.keys(d).length ? d : null;
  }, [pre, estSize, settings.scale]);

  // bleed measured in the file, converted to real size (× design scale) so it
  // is compared with the required bleed in the same units as the full check
  const preBleedMm = pre?.kind === 'pdf' && pre.hasTrimBox && pre.bleedMm !== null
    ? Math.round(pre.bleedMm * designScale(settings) * 10) / 10
    : null;

  const sizeMatchesSettings = useMemo(() => {
    if (!estSize) return false;
    const sc = designScale(settings);
    const cur = paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape);
    return Math.abs(cur.wMm - estSize.wMm * sc) <= 0.6 && Math.abs(cur.hMm - estSize.hMm * sc) <= 0.6;
  }, [estSize, settings]);

  // does every detected field already match the current settings?
  const detectedMatchesSettings = useMemo(() => {
    if (!detected) return true;
    if ((detected.paperId !== undefined || detected.customWmm !== undefined) && !sizeMatchesSettings) return false;
    if (detected.bleedMm !== undefined && detected.bleedMm !== settings.bleedMm) return false;
    if (detected.minDpi !== undefined && detected.minDpi !== settings.minDpi) return false;
    return true;
  }, [detected, sizeMatchesSettings, settings.bleedMm, settings.minDpi]);

  const applyDetected = useCallback(() => {
    if (!detected) return;
    setSettings((s) => sanitizeSettings({ ...s, ...detected }));
    // remount the settings form so sticky "Custom…" selections reset and the
    // applied values show as their matching presets
    setSettingsFormKey((k) => k + 1);
  }, [detected]);

  // settings persist across sessions (by design), so offer a way back to the
  // documented defaults when past "Use detected settings" / preset picks linger
  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setSettingsFormKey((k) => k + 1);
  }, []);

  // the overall verdict — the same function the PDF report uses
  // (locale: its wording is in the active language)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summary = useMemo(() => (result ? verdictOf(result) : null), [result, locale]);

  // overlays shown in 3D too: full page (bleed included) with composited guides
  const overlaysOn = showGuides || showDims || showBleed || showTac || !!markerKind || simWhiteOp;
  const overlayOpts = useMemo(
    () => ({ showTac, showGuides, showDims, showBleed, markerKind, simWhiteOp }),
    [showTac, showGuides, showDims, showBleed, markerKind, simWhiteOp],
  );
  // The composited front / back pages are drawn into two long-lived canvases
  // (see compositedFullPage); `rev` tells the 3D view their pixels changed.
  const frontSlot = useRef<HTMLCanvasElement | null>(null);
  const backSlot = useRef<HTMLCanvasElement | null>(null);
  const texRev = useRef(0);
  const paper3d = useMemo(() => {
    if (!result) return null;
    if (!overlaysOn) return croppedToTrim(result, pageIdx);
    const p = compositedFullPage(result, settings, pageIdx, overlayOpts, frontSlot.current);
    if (p) frontSlot.current = p.canvas;
    return p;
    // locale: the overlay text baked into the texture is in the active language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, pageIdx, overlaysOn, overlayOpts, settings, locale]);
  // the page shown on the back face of the 3D sheet (front/back are paired)
  const backPageIdx = useMemo(() => {
    if (!result || result.pageCount < 2) return null;
    const other = pageIdx === 0 ? 1 : pageIdx + (pageIdx % 2 === 0 ? 1 : -1);
    // every page of a PDF is reachable (rendered on demand below), not just
    // the ones inside the initially rendered window
    const reachable = result.ensurePage ? result.pageCount : result.previews.length;
    return other >= 0 && other < reachable ? other : null;
  }, [result, pageIdx]);
  const back3d = useMemo(() => {
    if (!result || backPageIdx === null) return null;
    if (!overlaysOn) return croppedToTrim(result, backPageIdx)?.canvas ?? null;
    const p = compositedFullPage(result, settings, backPageIdx, overlayOpts, backSlot.current);
    if (p) backSlot.current = p.canvas;
    return p?.canvas ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, backPageIdx, overlaysOn, overlayOpts, settings, locale]);
  // a new number whenever either face was (re)drawn
  const rev3d = useMemo(() => ++texRev.current, [paper3d, back3d]); // eslint-disable-line react-hooks/exhaustive-deps

  // Previews on demand (PDF): when the shown page (or its 3D back face) has no
  // preview — not rendered yet, or dropped from the cache — render it.
  // (A page that failed to render is not asked for again here; "Retry" does that.)
  useEffect(() => {
    if (phase !== 'result' || !result?.ensurePage) return;
    const shown = [pageIdx, backPageIdx].filter((i): i is number => i !== null && i < result.pageCount);
    result.pinPages?.(shown);            // previews on screen stay in the cache
    const need = shown.filter((i) => !result.previews[i]);
    if (!need.length) { setPageLoading(false); return; }
    let cancelled = false;
    setPageLoading(true);
    void Promise.all(need.map((i) => result.ensurePage!(i))).then(() => {
      if (!cancelled) setPageLoading(false);
    });
    return () => { cancelled = true; };
  }, [phase, result, pageIdx, backPageIdx]);

  // A page of the open file was measured (or failed): take the new state into
  // the result. This does not depend on which page is shown, or on the
  // request that started the rendering still being current — only on the
  // measurement belonging to the file on screen (`subscribe` is that file's
  // own; a result of an earlier file finds no listener). Changes arriving
  // close together, as while the remaining pages are measured in the
  // background, are taken in one go.
  const subscribeToPages = result?.subscribe;
  useEffect(() => {
    if (!subscribeToPages) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let live = true;
    const analyze = import('@/lib/analyze');
    const unsubscribe = subscribeToPages(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void analyze.then(({ evaluate }) => {
          if (!live) return;
          setResult((r) => (r && r.subscribe === subscribeToPages ? evaluate(r, analyzedSettingsRef.current) : r));
        });
      }, 80);
    });
    return () => { live = false; unsubscribe(); if (timer) clearTimeout(timer); };
  }, [subscribeToPages]);

  // Pages beyond the ones measured up front: measured in the background right
  // away on a document of ordinary length, so the verdict completes without
  // anything having to be opened. (A very long document waits for the
  // "Measure all pages" button — that is minutes of work.)
  const measureAllPages = result?.measureAll;
  useEffect(() => {
    const r = resultRef.current;
    if (phase !== 'result' || !measureAllPages || !r?.coverage) return;
    if (r.coverage.pending > 0 && r.pageCount <= AUTO_MEASURE_MAX_PAGES) void measureAllPages();
  }, [phase, measureAllPages]);

  // whether this file has any white-overprint spots to simulate
  const hasWhiteOp = !!result?.markers.some((m) => m.kind === 'white-op');

  // report download (fully client-side: vector-text PDF, see lib/report.ts)
  const exportReport = useCallback(async () => {
    if (!result || exporting) return;
    setExporting(true);
    try {
      const report = await import('@/lib/report');
      await report.downloadReportPdf(result, settings);
    } finally {
      setExporting(false);
    }
  }, [result, settings, exporting]);

  const g = (slug: string) => localePath(locale, `/guide/${slug}`);

  return (
    <>
      <header className="header">
        <button className="logo" onClick={goHome} title={L('Back to top', 'トップに戻る')} aria-label={L('Back to top', 'トップに戻る')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logoImg" src="/logo.png" alt={L('Preflight Pro logo', 'Preflight Pro のロゴ')} width={20} height={20} />
          <span className="mark">Preflight Pro</span>
        </button>
        <div className="headerActions">
          <a className="headerLink" href={localePath(locale, '/guide')}>{L('Guides', 'ガイド')}</a>
          <LangToggle locale={locale} path="/" onSwitch={switchLocale} />
          <button
            className="themeToggle"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={L('Toggle light / dark mode', 'ライト / ダークモードを切り替える')}
            aria-label={L('Toggle light / dark mode', 'ライト / ダークモードを切り替える')}
          >
            <span className="themeIcon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {phase === 'upload' && (
        <div className="uploadWrap single">
          <div className="card">
            <div className="cardHead">{L('Upload print data', '入稿データをアップロード')}</div>
            <div className="cardBody">
              <div
                className={`dropzone ${drag ? 'drag' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={(e) => {
                  // moving onto a child fires dragleave too — only leaving the
                  // drop zone itself ends the highlight
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
                }}
                onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
              >
                <svg className="dropIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="0.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                  <path d="M14 2v5h5" />
                </svg>
                <div className="big">{L('Drag & drop a file', 'ファイルをドラッグ&ドロップ')}</div>
                <div>{L('or', 'または')}</div>
                <button className="btn" onClick={() => inputRef.current?.click()}>
                  {L('Choose file', 'ファイルを選択')}
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,.ai,.jpg,.jpeg,.png"
                  hidden
                  aria-label={L('Choose a file to check', 'チェックするファイルを選択')}
                  onChange={onInputChange}
                />
                <div className="formats">
                  {locale === 'ja' ? (<>
                    対応形式: PDF / Illustrator (.ai、PDF互換で保存) / JPEG / PNG<br />解析はすべてブラウザ内で実行され、ファイルがサーバーにアップロードされることはありません。<br />ファイルを選択すると、次の画面でチェック設定 (サイズ、塗り足し、インキ量など) を確認できます。
                  </>) : (<>
                  Supported: PDF / Illustrator (.ai, saved PDF-compatible) / JPEG / PNG<br />
                  All analysis runs in your browser — your files are never uploaded to a server.<br />
                  After selecting a file, you can review the check settings (size, bleed, ink, etc.) on the next screen.
                  </>)}
                </div>
              </div>
            </div>
          </div>

          <section className="landing">
            <h1>{L('Free online PDF preflight: check print data in your browser', 'ブラウザで完結する、無料の入稿データチェック・PDF プリフライト')}</h1>
            <p>
              {locale === 'ja' ? (<>
                <strong>Preflight Pro</strong> は、ブラウザだけで動作する無料の入稿データ用プリフライト・校正ツールです。印刷所に入稿する前に、PDF、Adobe Illustrator (.ai)、JPEG、PNG をドロップすると、詳しいチェック結果がすぐに表示されます。登録は不要で、ファイルはどこにもアップロードされません。解析はすべてブラウザ内で行われるため、入稿データがお使いのコンピューターの外に出ることはありません。パンフレットを制作するデザイナーの方にも、フォトブックを作る写真家の方にも、名刺やチラシを印刷する事業者の方にも、ブラウザでのプリフライトと校正は、費用のかかる刷り直しにつながる問題を事前に見つけるのに役立ちます。
              </>) : (<>
              <strong>Preflight Pro</strong> is a free tool for print data preflight and proofing that runs
              entirely in your browser. Before you submit artwork to a print shop, drop in a PDF, Adobe
              Illustrator (.ai), JPEG or PNG and get an instant, detailed report. There is no sign-up and
              nothing is uploaded — every file is analysed locally in your browser, so your print data
              never leaves your computer. Whether you are a designer preparing a brochure, a photographer
              building a photo book, or a small business printing business cards and flyers, doing your
              preflight and proofing in the browser helps you catch problems before they turn into a
              costly reprint.
              </>)}
            </p>

            <nav className="landingNav" aria-label={L('On this page', 'このページの内容')}>
              <a href="#checks">{L('What it checks', 'チェック項目')}</a>
              <a href="#how">{L('How it works', '使い方')}</a>
              <a href="#formats">{L('File types', '対応ファイル')}</a>
              <a href="#why">{L('Why preflight', 'プリフライトの必要性')}</a>
              <a href="#limits">{L('Limits', 'できないこと')}</a>
              <a href="#glossary">{L('Print glossary', '印刷用語集')}</a>
              <a href="#privacy">{L('Privacy', 'プライバシー')}</a>
              <a href="#guides">{L('Guides', 'ガイド')}</a>
              <a href="#faq">{L('FAQ', 'よくある質問')}</a>
            </nav>

            <h2 id="checks">{L('What Preflight Pro checks', 'Preflight Pro のチェック項目')}</h2>
            <p>
              {locale === 'ja' ? (<>
                Preflight Pro は、プリプレスのオペレーターが行うのと同じ基本的なチェックを実行し、問題のある箇所を3Dの紙面プレビューと拡大できる2D校正で正確に示します。各指摘にはわかりやすい説明が付き、可能な場合は該当するオブジェクトを矢印で示すので、校正をすばやく確実に進められます。
              </>) : (<>
              Preflight Pro runs the same core checks a prepress operator would, and shows exactly where each
              problem is on a 3D paper preview and a zoomable 2D proof. Every finding comes with a
              plain-language explanation and, where possible, an arrow that points to the affected object
              so proofing is fast and unambiguous:
              </>)}
            </p>
            <ul className="landingList">
              <li><a href={g('rgb-vs-cmyk')}><strong>{L('Color mode', 'カラーモード')}</strong></a>{L(' — detects RGB objects that should be CMYK, plus spot colors and ICC profiles that may shift on press.', ' — CMYK にすべき RGB オブジェクトのほか、印刷で色が変わるおそれのある特色や ICC プロファイルを検出します。')}</li>
              <li><a href={g('total-ink-coverage')}><strong>{L('Total ink coverage (TAC)', '総インキ量 (TAC)')}</strong></a>{L(' — flags colors that exceed your ink limit, and estimates the ink in images so you can see the heavy areas on the page.', ' — インキ上限を超える色を検出します。画像のインキ量も推定し、濃い部分をページ上で確認できます。')}</li>
              <li><a href={g('rich-black')}><strong>{L('Blacks', '黒の種類')}</strong></a>{L(' — tells K100, rich black, 4-color black and registration color apart, and flags the ones that smear, set off or blur small text.', ' — K100、リッチブラック、4色ベタ、レジストレーションカラーを見分け、にじみや裏移り、文字のぼやけの原因になるものを指摘します。')}</li>
              <li><a href={g('bleed')}><strong>{L('Bleed & trim size', '塗り足しと仕上がりサイズ')}</strong></a>{L(' — verifies the finished size and that enough bleed is present so no white edges appear after cutting.', ' — 仕上がりサイズと、断裁後に白フチが出ないだけの塗り足しがあるかを確認します。')}</li>
              <li><a href={g('overprint')}><strong>{L('Overprint', 'オーバープリント')}</strong></a>{L(' — finds overprint and white overprint that looks fine on screen but can vanish in print, and simulates the printed result.', ' — 画面では問題なく見えても印刷で消えることのある、オーバープリントと白ノセを検出し、印刷したときの見え方を再現します。')}</li>
              <li><a href={g('font-embedding')}><strong>{L('Fonts', 'フォント')}</strong></a>{L(' — checks that every font is embedded or converted to outlines so text is not substituted at the shop.', ' — 印刷所で別のフォントに置き換わらないよう、すべてのフォントが埋め込みまたはアウトライン化されているかを確認します。')}</li>
              <li><a href={g('image-resolution')}><strong>{L('Image resolution', '画像解像度')}</strong></a>{L(' — calculates the effective DPI of placed images against your required resolution to avoid blurry output.', ' — 配置画像の実効解像度を算出して必要解像度と比較し、ぼやけた仕上がりを防ぎます。')}</li>
              <li><a href={g('hairlines')}><strong>{L('Hairlines', '極細線')}</strong></a>{L(' — counts lines thinner than 0.25 pt, which can break up or disappear on press.', ' — 印刷でかすれたり消えたりするおそれのある、0.25pt 未満の線を数えます。')}</li>
              <li><a href={g('pdf-x')}><strong>{L('PDF standard', 'PDF の規格')}</strong></a>{L(' — reports the PDF/X version, the output intent and whether transparency is used.', ' — PDF/X のバージョン、出力インテント、透明効果の使用の有無を報告します。')}</li>
            </ul>
            <p>
              {locale === 'ja' ? (<>
                用語がわからないときは、<a href="#glossary">印刷用語集</a>で塗り足し、仕上がりサイズ、TAC、オーバープリント、実効解像度の簡単な説明を確認できます。
              </>) : (<>
              Not sure what a term means? Jump to the <a href="#glossary">print glossary</a> for short
              definitions of bleed, trim, TAC, overprint and effective resolution.
              </>)}
            </p>

            <h2 id="how">{L('How preflight and proofing works', 'プリフライトと校正の流れ')}</h2>
            <p>
              {locale === 'ja' ? (<>
                校正は3つのステップで完了します。まず、ファイルを選択するか、上のアップロード欄にドラッグします。ファイルはすぐに読み込まれ、簡易的な事前チェックが実行されます。次に、チェック設定 (仕上がりサイズ、塗り足し、インキ上限、必要解像度) を確認します。仕上がりサイズと塗り足しはファイルから推定でき、設定は次回のために保存されます。最後に「チェック」を押すと本チェックが実行され、結果が表示されます。3Dの紙面プレビューは回転や表裏の反転ができ、どちらのプレビューも拡大と全体表示に対応しています。ガイド、寸法、塗り足し、インキ量のオーバーレイも切り替えられます。すべてブラウザ内で計算されるため結果は数秒で表示され、設定を変えて<a href="#checks">チェック</a>を何度でもやり直せます。
              </>) : (<>
              Getting a proof takes three quick steps. First, choose a file or drag it onto the uploader
              above — the tool reads it immediately and runs a fast pre-check. Second, confirm the check
              settings: finished size, bleed, ink limit and required resolution. Preflight Pro can estimate
              the finished size and bleed from the file itself, and your settings are remembered for next
              time. Third, press Check to run the full inspection and review the result. You can rotate
              the 3D paper preview, flip between front and back, zoom and fit either preview, and toggle
              guides, dimensions, bleed and an ink-coverage overlay. Because everything is computed in your browser, the
              report appears in seconds and you can re-run the <a href="#checks">checks</a> with different
              settings as many times as you like.
              </>)}
            </p>

            <h2 id="formats">{L('Supported file types', '対応ファイル形式')}</h2>
            <p>
              {locale === 'ja' ? (<>
                Preflight Pro は、入稿でよく使われる形式に対応しています。対応形式は <strong>PDF</strong>、PDF互換で保存した Adobe <strong>Illustrator (.ai)</strong>、<strong>JPEG</strong>、<strong>PNG</strong> です。PDF や Illustrator などのベクターファイルはオブジェクト単位で検査するため、正確な CMYK 値、オーバープリント設定、フォントをファイルから直接読み取ります。JPEG や PNG などのラスターファイルは、カラーモード、透明部分、指定した印刷サイズに対してピクセル数が十分かどうかをチェックします。色を厳密に管理したい場合は CMYK の PDF/X で書き出すことをおすすめしますが、通常の書き出しデータでも十分にチェックできます。
              </>) : (<>
              Preflight Pro accepts the formats most commonly used for print submission: <strong>PDF</strong>,
              Adobe <strong>Illustrator (.ai)</strong> saved as PDF-compatible, <strong>JPEG</strong> and
              <strong> PNG</strong>. Vector files such as PDF and Illustrator are inspected object by object,
              so exact CMYK values, overprint settings and fonts are read directly from the file. Raster
              files such as JPEG and PNG are checked for color mode, transparency and whether their pixel
              size is high enough for the chosen print size. For the strictest color control, exporting a
              CMYK PDF/X file is recommended, but the tool works well with everyday exports too.
              </>)}
            </p>

            <h2 id="why">{L('Why preflight before you print?', '印刷前にプリフライトが必要な理由')}</h2>
            <p>
              {locale === 'ja' ? (<>
                刷り直しや想定外の追加料金の多くは、RGB のままのデータ、4色で作られた黒文字、塗り足しの不足、未埋め込みのフォント、低解像度の画像といった、事前に防げるいくつかの問題が原因です。プリフライトと校正の段階で見つけておけば、時間と費用、そして印刷所との煩わしいやり取りを減らせます。商業印刷では、版を作った後にミスを「取り消す」ことはできません。事前の数分のチェックが、もっとも安上がりな保険になります。Preflight Pro はわかりやすいレポートを表示し、問題の位置をプレビュー上で示すので、<a href="#formats">入稿データ</a>を確実に修正してから入稿できます。
              </>) : (<>
              Most reprints and unexpected charges come from a handful of avoidable issues: artwork left in
              RGB, black text built from four inks, missing bleed, non-embedded fonts, or low-resolution
              images. Catching these during preflight and proofing saves time, money and a frustrating
              back-and-forth with the printer. A commercial press cannot “undo” a mistake once plates are
              made, so a few minutes of checking up front is the cheapest insurance you can buy. Preflight Pro
              gives you a clear report and pinpoints each issue on the preview so you can fix it with
              confidence before you submit your <a href="#formats">print data</a>.
              </>)}
            </p>

            <h2 id="limits">{L('What it does not do', 'Preflight Pro でできないこと')}</h2>
            <ul className="landingList">
              <li>{L('It does not change your file. It shows what is wrong and where; you correct it in the application the file was made with.', 'ファイルの修正は行いません。どこに何の問題があるかを示すツールです。修正は、データを作成したアプリで行います。')}</li>
              <li>{L('It does not know your print shop’s own rules. Limits differ between shops and products, so set the bleed, ink limit and resolution your shop asks for.', '印刷所ごとの基準は反映されていません。基準は印刷所や商品によって異なるため、塗り足し、インキ上限、解像度は入稿先の指定に合わせて設定してください。')}</li>
              <li>{L('The preview is not a color proof. Colors on a screen differ from ink on paper.', 'プレビューは色校正の代わりにはなりません。画面の色と、紙に刷ったインキの色は異なります。')}</li>
              <li>{L('Ink coverage inside images is an estimate. Vector colors are read exactly from the file.', '画像のインキ量は推定値です。ベクターオブジェクトの色は、ファイルから正確に読み取ります。')}</li>
              <li>{L('Password-protected PDFs, files over 500 MB and Illustrator files saved without PDF compatibility cannot be analysed.', 'パスワードで保護された PDF、500MB を超えるファイル、PDF 互換なしで保存した Illustrator ファイルは解析できません。')}</li>
              <li>{L('It does not read the text. Spelling, prices, dates and QR codes still need a human check.', '文章の内容は確認しません。誤字、価格、日付、QR コードは、人の目で確かめる必要があります。')}</li>
            </ul>

            <h2 id="glossary">{L('Print glossary', '印刷用語集')}</h2>
            <ul className="landingList">
              <li><a href={g('bleed')}><strong>{L('Bleed', '塗り足し')}</strong></a>{L(' — extra artwork (usually 3\u00a0mm) extending past the trim so no white edge shows after cutting.', ' — 断裁後に白フチが出ないよう、仕上がり線の外側まで伸ばしておく絵柄 (通常は3mm)。')}</li>
              <li><a href={g('crop-marks')}><strong>{L('Trim', '仕上がりサイズ')}</strong></a>{L(' — the final cut line; the finished size of the printed piece.', ' — 断裁後の印刷物の最終的なサイズ。断裁する位置が仕上がり線です。')}</li>
              <li><strong>{L('Safe area', '文字安全域')}</strong>{L(' — a margin inside the trim where important text and logos should stay.', ' — 仕上がり線の内側に設ける余白。重要な文字やロゴはこの内側に収めます。')}</li>
              <li><a href={g('total-ink-coverage')}><strong>{L('TAC / total ink coverage', '総インキ量 (TAC)')}</strong></a>{L(' — the sum of C, M, Y and K percentages; too high and ink will not dry.', ' — C、M、Y、K の網点%の合計。高すぎるとインキが乾きにくくなります。')}</li>
              <li><a href={g('overprint')}><strong>{L('Overprint', 'オーバープリント')}</strong></a>{L(' — printing one ink on top of another instead of knocking it out; white overprint can disappear.', ' — 下の色を抜かずに、インキを重ねて刷ること。白のオーバープリント (白ノセ) は印刷で消えることがあります。')}</li>
              <li><a href={g('rich-black')}><strong>{L('Rich black', 'リッチブラック')}</strong></a>{L(' — black mixed from several inks for a deeper tone; risky for small text.', ' — 複数のインキを掛け合わせた深みのある黒。小さな文字には不向きです。')}</li>
              <li><a href={g('image-resolution')}><strong>{L('Effective resolution (DPI)', '実効解像度 (dpi)')}</strong></a>{L(' — an image’s real resolution at its placed size, which drops as you scale it up.', ' — 配置サイズでの画像の実際の解像度。拡大するほど低くなります。')}</li>
              <li><a href={g('rgb-vs-cmyk')}><strong>{L('CMYK vs RGB', 'CMYK と RGB')}</strong></a>{L(' — presses print in CMYK, so RGB artwork is converted and vivid colors can look duller.', ' — 印刷は CMYK で行うため、RGB のデータは変換され、鮮やかな色がくすんで見えることがあります。')}</li>
            </ul>

            <h2 id="privacy">{L('Private by design', 'プライバシーを前提とした設計')}</h2>
            <p>
              {locale === 'ja' ? (<>
                Preflight Pro は完全にクライアントサイドで動作します。PDF、Illustrator、JPEG、PNG のファイルはすべてブラウザ内で処理され、サーバーに送信されることはないため、機密性の高いデータも安全に扱えます。無料で利用でき、アカウントは不要です。ページを一度読み込めば、接続が不安定な環境でも動作します。
              </>) : (<>
              Preflight Pro is fully client-side. Your PDF, Illustrator, JPEG and PNG files are processed
              entirely in your browser and are never sent to a server, which keeps confidential artwork
              safe. It is free to use, requires no account, and works even without a stable connection once
              the page has loaded.
              </>)}
            </p>

            <h2 id="guides">{L('Print data guides', '入稿データのガイド')}</h2>
            <p>
              {L('Each check has a short guide that explains the problem, the usual requirement and how to fix it.', 'チェック項目ごとに、問題の内容、一般的な基準、直し方を解説したガイドがあります。')}
            </p>
            <ul className="landingList">
              {guides[locale].map((it) => (
                <li key={it.slug}><a href={g(it.slug)}>{it.title}</a></li>
              ))}
            </ul>

            <h2 id="faq">{L('Frequently asked questions', 'よくある質問')}</h2>
            {HOME_FAQ[locale].map((it) => (
              <Fragment key={it.q}>
                <h3>{it.q}</h3>
                <p>{inline(it.a, locale)}</p>
              </Fragment>
            ))}
          </section>
          <SiteFooter locale={locale} path="/" onSwitch={switchLocale} />
        </div>
      )}

      {phase === 'confirm' && fileRef.current && (
        <div className="uploadWrap">
            <div className="card">
              <div className="cardHead">{L('Uploaded file', 'アップロードしたファイル')}</div>
              <div className="cardBody">
                <div className="fileSummary">
                  <svg className="fileIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
                    <path d="M14 2v5h5" />
                  </svg>
                  <div>
                    <div className="fsName">{fileRef.current.name}</div>
                    <div className="fsMeta">
                      {formatLabel(fileRef.current.name)}
                      {' · '}{(fileRef.current.size / 1024 / 1024).toFixed(2)}MB
                    </div>
                  </div>
                  <button className="btn ghost small pushEnd"
                    onClick={() => inputRef.current?.click()}>
                    {L('Choose another file', '別のファイルを選択')}
                  </button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".pdf,.ai,.jpg,.jpeg,.png"
                    hidden
                    aria-label={L('Choose a file to check', 'チェックするファイルを選択')}
                    onChange={onInputChange}
                  />
                </div>
                <div className="estimateBox">
                  {estimating ? (
                    <span className="estWait">{L('Inspecting file…', 'ファイルを確認しています…')}</span>
                  ) : pre ? (
                    <>
                      <div className="estHead">{L('Detected from the file (pre-check)', 'ファイルから検出した内容 (事前チェック)')}</div>
                      <div className="pcGrid">
                        <span className="pcLabel">{L('Est. finished size', '仕上がり (推定)')}</span>
                        <span className="pcValue">
                          {estSize ? (
                            <>
                              <span className="estValue">
                                {settings.scale !== 1
                                  ? `${Math.round(estSize.wMm * settings.scale * 10) / 10}×${Math.round(estSize.hMm * settings.scale * 10) / 10}mm ${L(`(at 1:${settings.scale})`, `(縮尺 1:${settings.scale})`)}`
                                  : estSize.presetId
                                    ? `${estPreset ? presetLabel(estPreset) : ''}${estSize.landscape ? L(' landscape', ' 横') : ''}`
                                    : `${estSize.wMm}×${estSize.hMm}mm ${L('(custom)', '(カスタム)')}`}
                              </span>
                              {sizeMatchesSettings
                                ? <span className="estOk withIcon"><IconCheck />{L('Matches settings', '設定と一致')}</span>
                                : <span className="pcWarn withIcon"><IconNotEqual />{L('Differs from current settings', '現在の設定と異なります')}</span>}
                              <span className="pcSub">
                                {tx(estSize.sourceLabel)}
                                {estSize.fromDpi ? L(' — adjust the required resolution to change this', ' — 必要解像度を変更すると、この値も変わります') : ''}
                                {settings.scale !== 1 ? L(` · file ${estSize.wMm}×${estSize.hMm}mm × ${settings.scale}`, ` · ファイル ${estSize.wMm}×${estSize.hMm}mm × ${settings.scale}`) : ''}
                              </span>
                            </>
                          ) : (
                            <span className="pcDim">{L('Could not estimate (no size or resolution info) — set it in the settings panel', '推定できませんでした (サイズ・解像度の情報なし) — チェック設定で指定してください')}</span>
                          )}
                        </span>

                        <span className="pcLabel">{L('Bleed', '塗り足し')}</span>
                        <span className="pcValue">
                          {pre.kind === 'pdf' ? (
                            preBleedMm !== null ? (
                              preBleedMm >= settings.bleedMm - 0.3
                                ? <span className="pcOk withIcon">{L(`~${preBleedMm}mm`, `約${preBleedMm}mm`)}<IconCheck /></span>
                                : preBleedMm > 0.3
                                  ? <span className="pcWarn withIcon">{L(`~${preBleedMm}mm (need ${settings.bleedMm}mm)`, `約${preBleedMm}mm (${settings.bleedMm}mm必要)`)}<IconWarn /></span>
                                  : <span className="pcWarn withIcon">{L('None', 'なし')}<IconWarn /></span>
                            ) : <span className="pcDim">{L('No TrimBox — will be judged from size in the full check', 'TrimBox なし — 本チェックでサイズから判定します')}</span>
                          ) : <span className="pcDim">{L('Raster file — judged in the full check', 'ラスターファイル — 本チェックで判定します')}</span>}
                        </span>

                        <span className="pcLabel">{L('Pages', 'ページ数')}</span>
                        <span className="pcValue">{pre.pageCount ?? '—'}</span>

                        <span className="pcLabel">{L('Color', 'カラー')}</span>
                        <span className="pcValue">
                          {pre.colorHint === 'cmyk' && <span className="pcOk withIcon">CMYK<IconCheck /></span>}
                          {pre.colorHint === 'rgb-mixed' && <span className="pcWarn withIcon">{L('Contains RGB', 'RGB を含む')}<IconWarn /></span>}
                          {pre.colorHint === 'gray' && L('Grayscale', 'グレースケール')}
                          {pre.colorHint === 'unknown' && <span className="pcDim">{L('Undetermined', '判定できません')}</span>}
                        </span>

                        {pre.image && (
                          <>
                            <span className="pcLabel">{L('Image', '画像')}</span>
                            <span className="pcValue">
                              {pre.image.format.toUpperCase()} · {pre.image.colorSpace} · {pre.image.width}×{pre.image.height}px
                              {pre.image.dpi
                                ? ` · ${pre.image.dpi}dpi`
                                : pre.image.dpiXY
                                  ? ` · ${pre.image.dpiXY.x}×${pre.image.dpiXY.y}dpi`
                                  : L(' · no resolution info', ' · 解像度情報なし')}
                              {pre.image.hasAlpha && <span className="pcWarn withIcon">{L(' · transparency data', ' · 透明情報あり')}<IconWarn /></span>}
                            </span>
                          </>
                        )}

                        {(pre.encrypted || pre.fontsNotEmbedded > 0 || pre.spotColors > 0) && (
                          <>
                            <span className="pcLabel">{L('Warnings', '注意')}</span>
                            <span className="pcValue pcWarn withIcon">
                              {[
                                pre.encrypted && L('Encrypted', '暗号化あり'),
                                pre.fontsNotEmbedded > 0 && L(`${pre.fontsNotEmbedded} unembedded font(s)`, `未埋め込みフォント ${pre.fontsNotEmbedded}件`),
                                pre.spotColors > 0 && L(`${pre.spotColors} spot color(s)`, `特色 ${pre.spotColors}色`),
                              ].filter(Boolean).join(' · ')}
                              <IconWarn />
                            </span>
                          </>
                        )}
                      </div>
                      {detected && !detectedMatchesSettings && (
                        <div className="estApply">
                          <button className="btn ghost small" onClick={applyDetected}>{L('Use detected settings', '検出した設定を使用')}</button>
                          <span className="pcSub">
                            {L('Applies', '適用内容:')}{' '}
                            {[
                              (detected.paperId !== undefined || detected.customWmm !== undefined) && L('size', 'サイズ'),
                              detected.bleedMm !== undefined && L(`bleed ${detected.bleedMm}mm`, `塗り足し ${detected.bleedMm}mm`),
                              detected.minDpi !== undefined && L(`resolution ${detected.minDpi}dpi`, `解像度 ${detected.minDpi}dpi`),
                            ].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                      <div className="estSrc">{L('Pre-check summary only. The full inspection runs after you press Check.', '事前チェックの概要です。本チェックは「チェック」を押すと実行されます。')}</div>
                    </>
                  ) : (
                    <span className="estNone">
                      {L('Could not inspect the file. Set the finished size in the settings panel and start the check.', 'ファイルを確認できませんでした。チェック設定で仕上がりサイズを指定してから、チェックを開始してください。')}
                    </span>
                  )}
                </div>
              </div>
            </div>

          <div className="card">
            <div className="cardHead">
              {L('Check settings', 'チェック設定')}
              <button className="btn ghost small pushEnd"
                title={L('Restore the default check criteria (settings are otherwise remembered between sessions)', 'チェック基準を初期設定に戻します (設定は通常、次回以降も保持されます)')}
                onClick={resetSettings}>
                {L('Reset to defaults', '初期設定に戻す')}
              </button>
            </div>
            <div className="cardBody">
              <SettingsForm key={settingsFormKey} settings={settings} onChange={set} locale={locale} />
            </div>
          </div>

          <div className="confirmBar">
            <p className="confirmHint">
              {locale === 'ja' ? (<>
                開始する前に、ファイルとチェック設定 (仕上がりサイズ、塗り足し、インキ上限など) が注文内容と合っていることを確認してください。設定は次回のために保存され、結果画面から変更して再チェックすることもできます。
              </>) : (<>
              Make sure the file and the check settings (finished size, bleed, ink limit, etc.)
              match your order before starting. Settings are saved for next time and can also be
              changed on the results screen to re-run the check.
              </>)}
            </p>
            <button className="btn confirmCheck" onClick={() => fileRef.current && runAnalysis(fileRef.current, settings)}>
              {L('Check', 'チェック')}
            </button>
          </div>
        </div>
      )}

      {phase === 'analyzing' && (
        <div className="analyzing">
          <svg className="orbit" viewBox="25 25 50 50" role="status" aria-label={L('Loading', '読み込み中')}>
            <circle className="orbitPath" cx="50" cy="50" r="20" fill="none" />
          </svg>
          <h2>{L('Checking data…', 'データをチェックしています…')}</h2>
          <div className="msg" role="status" aria-live="polite">{progress}</div>
        </div>
      )}

      {phase === 'error' && (
        <div className="errorBox" role="alert">
          <h2>{L('Couldn’t run the check', 'チェックを実行できませんでした')}</h2>
          <p>{tx(errorMsg)}</p>
          <p className="errorActions">
            <button className="btn" onClick={() => setPhase('upload')}>{L('Back to upload', 'アップロードに戻る')}</button>
          </p>
        </div>
      )}

      {phase === 'result' && result && summary && (
        <div className="resultWrap">
          <div className={`summaryBanner ${summary.level}`}>
            <span className="sbIcon" aria-hidden="true">
              {summary.level === 'incomplete' ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                </svg>
              ) : summary.errs ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" /><path d="m14.5 9.5-5 5M9.5 9.5l5 5" />
                </svg>
              ) : summary.warns ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                  <path d="M12 9v4M12 17h.01" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" />
                </svg>
              )}
            </span>
            <span className="sbText" role="status">
              {summary.text}
              {summary.note && <span className="sbNote">{summary.note}</span>}
            </span>
            <span className="chips">
              {summary.errs > 0 && <span className="chip err"><i />{L('Errors', 'エラー')} <b>{summary.errs}</b></span>}
              {summary.warns > 0 && <span className="chip warn"><i />{L('Warnings', '注意')} <b>{summary.warns}</b></span>}
              <span className="chip ok"><i />OK <b>{summary.oks}</b></span>
            </span>
            <span className="sbActions">
              {summary.measuring ? (
                <span className="sbBusy">{L('Measuring the remaining pages…', '残りのページを測定しています…')}</span>
              ) : summary.pending > 0 ? (
                <button className="btn ghost small" onClick={() => void result.measureAll?.()}>
                  {L('Measure all pages', 'すべてのページを測定')}
                </button>
              ) : summary.unverified > 0 && result.measureAll ? (
                <button className="btn ghost small" onClick={() => void result.measureAll?.()}>
                  {L('Retry', 'もう一度測定')}
                </button>
              ) : null}
              <button className="btn ghost small" disabled={exporting} onClick={exportReport}>
                {exporting ? L('Exporting…', '書き出し中…') : L('PDF report', 'PDFレポート')}
              </button>
            </span>
          </div>

          <div className="previewCol" ref={previewColRef}>
          <div className="card previewCard">
            <div className="previewTabs">
              {!result.previewUnavailable && (
                // Both tabs stay in the Tab order and ← / → are left alone:
                // the arrow keys turn pages everywhere on this screen, also
                // right after a tab was clicked.
                <div className="tabList" role="tablist" aria-label={L('Preview mode', 'プレビューモード')}>
                  <button id="tab-3d" role="tab" aria-selected={tab === '3d'} aria-controls="previewPanel"
                    className={tab === '3d' ? 'on' : ''} onClick={() => setTab('3d')}>{L('3D preview', '3Dプレビュー')}</button>
                  <button id="tab-2d" role="tab" aria-selected={tab === '2d'} aria-controls="previewPanel"
                    className={tab === '2d' ? 'on' : ''} onClick={() => setTab('2d')}>{L('2D proof', '2D校正')}</button>
                </div>
              )}
              <div className="tabInfo">
                <span className="name" title={result.fileName}>{result.fileName}</span>
                <span className="meta">
                  {(result.fileSize / 1024 / 1024).toFixed(2)}MB · {L(`${result.pageCount} page${result.pageCount > 1 ? 's' : ''}`, `${result.pageCount}ページ`)} ·
                  {result.kind === 'pdf' ? ' PDF' : L(` ${result.imageInfo?.format.toUpperCase()} image`, ` ${result.imageInfo?.format.toUpperCase()} 画像`)}
                </span>
                <button className="tabAction" onClick={() => setPhase('confirm')}>
                  {L('Change settings', '設定を変更')}
                </button>
              </div>
            </div>
            <div
              className="previewStage" id="previewPanel"
              {...(result.previewUnavailable ? {} : { role: 'tabpanel', 'aria-labelledby': `tab-${tab}` })}
            >
              {result.previewUnavailable ? (
                <div className="previewMissing">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="9" cy="9" r="2" /><path d="m21 15-3.5-3.5L11 18" /><path d="m2 2 20 20" />
                  </svg>
                  <div className="pmTitle">{L('Preview unavailable', 'プレビューを表示できません')}</div>
                  <p>{tx(result.previewUnavailable)}</p>
                </div>
              ) : (<>
              {tab === '3d' && paper3d && (
                <Preview3D
                  front={paper3d.canvas}
                  back={back3d}
                  rev={rev3d}
                  wMm={paper3d.wMm}
                  hMm={paper3d.hMm}
                  autoRotate={autoRotate}
                  command={command}
                  stageColor={theme === 'light' ? '#b9bcc2' : '#454547'}
                  finish={paperFinish}
                  fold={fold}
                  foldAngle={foldAngle}
                  onFacing={setFacing3d}
                  controlRef={preview3dApiRef}
                  locale={locale}
                />
              )}
              {tab === '2d' && result.previews[pageIdx] && (
                <Preview2D
                  ref={preview2dRef}
                  result={result}
                  settings={settings}
                  pageIdx={pageIdx}
                  showTac={showTac}
                  showGuides={showGuides}
                  showDims={showDims}
                  showBleed={showBleed}
                  markerKind={markerKind}
                  simWhiteOp={simWhiteOp}
                  finished={!overlaysOn}
                  locale={locale}
                />
              )}
              {!pageLoading && !result.previews[pageIdx] && result.coverage?.failed.includes(pageIdx + 1) && (
                <div className="pageLoading pageFailed" role="status">
                  <p>{L('This page could not be rendered.', 'このページは描画できませんでした。')}</p>
                </div>
              )}
              {pageLoading && !result.previews[pageIdx] && (
                <div className="pageLoading" role="status" aria-label={L('Rendering page', 'ページを描画しています')}>
                  <svg className="orbit" viewBox="25 25 50 50">
                    <circle className="orbitPath" cx="50" cy="50" r="20" fill="none" />
                  </svg>
                </div>
              )}
              {result.pageCount > 1 && (
                <>
                  <button className="pageNav left"
                    onClick={() => goPage(-1)} title={L('Previous page (←)', '前のページ (←)')} aria-label={L('Previous page', '前のページ')}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
                  </button>
                  <button className="pageNav right"
                    onClick={() => goPage(1)} title={L('Next page (→)', '次のページ (→)')} aria-label={L('Next page', '次のページ')}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                  <div className="pageBadge">
                    {(() => {
                      // in 3D, follow which face the camera currently sees
                      const viewingBack = tab === '3d' && facing3d === 'back';
                      if (viewingBack && backPageIdx === null) return L('Blank back', '裏面 (白紙)');
                      const idx = viewingBack && backPageIdx !== null ? backPageIdx : pageIdx;
                      return result.pageCount === 2
                        ? (idx === 0 ? L('Front', '表面') : L('Back', '裏面'))
                        : L(`Page ${idx + 1} / ${result.pageCount}`, `${idx + 1} / ${result.pageCount}ページ`);
                    })()}
                  </div>
                </>
              )}
              </>)}
            </div>
            <div className="previewCtrl">
              {tab === '3d' && (
                <>
                  <button className={`btn ghost small spinToggle ${autoRotate ? 'active' : ''}`}
                    aria-pressed={autoRotate}
                    onClick={() => setAutoRotate((v) => !v)}
                    title={autoRotate ? L('Stop rotation', '回転を停止') : L('Auto-rotate', '自動回転')}>
                    {autoRotate ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <rect x="7" y="5" width="3.4" height="14" rx="1" />
                        <rect x="13.6" y="5" width="3.4" height="14" rx="1" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M8 5.2v13.6a1 1 0 0 0 1.52.85l11-6.8a1 1 0 0 0 0-1.7l-11-6.8A1 1 0 0 0 8 5.2Z" />
                      </svg>
                    )}
                    <span>{autoRotate ? L('Stop', '停止') : L('Spin', '回転')}</span>
                  </button>
                  <span className="sep" />
                </>
              )}
              <button className={`btn ghost small ${showGuides ? 'active' : ''}`}
                aria-pressed={showGuides}
                onClick={() => setShowGuides((v) => !v)}>
                {L('Guides', 'ガイド')}
              </button>
              <button className={`btn ghost small ${showDims ? 'active' : ''}`}
                aria-pressed={showDims}
                onClick={() => setShowDims((v) => !v)}>
                {L('Dimensions', '寸法')}
              </button>
              <button className={`btn ghost small ${showBleed ? 'active' : ''}`}
                aria-pressed={showBleed}
                onClick={() => setShowBleed((v) => !v)}>
                {L('Bleed', '塗り足し')}
              </button>
              <button className={`btn ghost small ${showTac ? 'active' : ''}`}
                aria-pressed={showTac}
                onClick={() => setShowTac((v) => !v)}>
                {L(`Ink (over ${settings.tacLimit}%)`, `インキ量 (${settings.tacLimit}%超)`)}
              </button>
              {hasWhiteOp && (
                <button className={`btn ghost small ${simWhiteOp ? 'active' : ''}`}
                  aria-pressed={simWhiteOp}
                  onClick={() => setSimWhiteOp((v) => !v)}
                  title={L('Simulate the printed result: white objects set to overprint disappear', '印刷結果をシミュレーションします: オーバープリント設定の白いオブジェクトは消えます')}>
                  {L('White-op sim', '白ノセ再現')}
                </button>
              )}
              {tab === '3d' && (
                <>
                  <span className="sep" />
                  <select className="ctlSelect" value={paperFinish} title={L('Paper finish', '用紙の種類')} aria-label={L('Paper finish', '用紙の種類')}
                    onChange={(e) => setPaperFinish(e.target.value as PaperFinish)}>
                    <option value="gloss">{L('Gloss coated', 'グロスコート')}</option>
                    <option value="matte">{L('Matte coated', 'マットコート')}</option>
                    <option value="uncoated">{L('Uncoated', '上質紙')}</option>
                  </select>
                  <select className="ctlSelect" value={fold} title={L('Fold simulation', '折りのシミュレーション')} aria-label={L('Fold simulation', '折りのシミュレーション')}
                    onChange={(e) => {
                      const v = e.target.value as FoldMode;
                      setFold(v);
                      // triangle fold: open at its signature closed-prism shape
                      // (60° interior angle); other folds keep a readable gap
                      if (v === 'tri') setFoldAngle(60);
                      else if (foldAngle < 80) setFoldAngle(100);
                    }}>
                    <option value="none">{L('No fold', '折りなし')}</option>
                    <option value="half">{L('Half fold', '二つ折り')}</option>
                    <option value="z">{L('Z fold', 'Z折り')}</option>
                    <option value="tri">{L('Triangle fold', '三つ折り (三角柱)')}</option>
                  </select>
                  {fold !== 'none' && (
                    <input className="ctlRange" type="range" min={fold === 'tri' ? 60 : 40} max={180} step={1}
                      value={foldAngle} title={L(`Fold angle ${foldAngle}°`, `折りの角度 ${foldAngle}°`)}
                      aria-label={L('Fold opening angle', '折りの開き角度')}
                      onChange={(e) => setFoldAngle(+e.target.value)} />
                  )}
                </>
              )}
              {markerKind && (
                <button className="btn ghost small markerClear"
                  style={{ borderColor: MARKER_STYLE[markerKind].color, color: MARKER_STYLE[markerKind].color }}
                  title={L('Stop showing these locations', 'この位置表示を終了')}
                  onClick={() => setMarkerKind(null)}>
                  <i className="mcDot" style={{ background: MARKER_STYLE[markerKind].color }} />
                  <span>{L(`Showing “${markerLabel(markerKind)}”`, `「${markerLabel(markerKind)}」を表示中`)}</span>
                  <span className="mcX"><IconX /></span>
                </button>
              )}
              {tab === '3d' ? (
                <span className="note">
                  {/* real size: the file's dimensions × the design scale */}
                  {paper3d && `${overlaysOn ? L('Data', 'データ') : L('Trim', '仕上がり')} ${Math.round(paper3d.wMm * designScale(settings))}×${Math.round(paper3d.hMm * designScale(settings))}mm · `}
                  {L('Drag to rotate / wheel to zoom (cursor-centered)', 'ドラッグで回転 / ホイールでズーム (カーソル位置が中心)')}
                </span>
              ) : (
                <span className="note">
                  {!overlaysOn && L('Finished (trimmed) preview · ', '仕上がり (断裁後) のプレビュー · ')}
                  {L('Wheel to zoom (cursor-centered) / drag to pan', 'ホイールでズーム (カーソル位置が中心) / ドラッグで移動')}
                </span>
              )}
            </div>
            {(
              <div className="legend">
                {showBleed && <span className="key"><span className="swatch" style={{ background: 'rgba(40,110,240,.35)' }} />{L('Bleed (trim-off) area', '塗り足し (断裁で落ちる部分)')}</span>}
                <span className="key"><span className="swatch" style={{ border: '2px dashed #e11d48', background: 'transparent' }} />{L('Trim line (cut position)', '仕上がり線 (断裁位置)')}</span>
                <span className="key"><span className="swatch" style={{ border: '2px dashed #0d9488', background: 'transparent' }} />{L(`Safe area (${settings.safeMarginMm}mm inside)`, `文字安全域 (内側${settings.safeMarginMm}mm)`)}</span>
                <span className="key"><span className="swatch" style={{ border: '2px solid #dc2626', background: 'transparent' }} />{L('Low-resolution image', '低解像度画像')}</span>
                {showTac && <span className="key"><span className="swatch" style={{ background: 'rgba(255,40,40,.75)' }} />{L(`Total ink over ${settings.tacLimit}% (est.)`, `総インキ量 ${settings.tacLimit}%超 (推定)`)}</span>}
                {simWhiteOp && (
                  <span className="key">
                    <span className="swatch" style={{ border: `2px solid ${MARKER_STYLE['white-op'].color}`, background: 'transparent' }} />
                    {L('White-overprint objects removed (simulated, approximate)', '白ノセのオブジェクトを消した状態 (シミュレーション、近似)')}
                  </span>
                )}
                {markerKind && (
                  <span className="key">
                    <span className="swatch" style={{ border: `2.5px solid ${MARKER_STYLE[markerKind].color}`, background: 'transparent' }} />
                    {L(`${markerLabel(markerKind)} location (approx.)`, `${markerLabel(markerKind)}の位置 (目安)`)}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="footerNote">
            {locale === 'ja' ? (<>
              注: このツールは入稿前のセルフチェック用であり、印刷所による正式なデータチェックの代わりにはなりません。ベクターオブジェクトの総インキ量は CMYK 値から正確に判定しますが、画像の総インキ量は推定値です (レンダリングした RGB を標準的なコート紙オフセットのモデルで分版)。重要な暗部は元データで確認してください。
              {result.kind === 'pdf' && ` 判定基準: 仕上がり ${paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape).wMm}×${paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape).hMm}mm / 塗り足し ${settings.bleedMm}mm / インキ上限 ${settings.tacLimit}% / ${settings.minDpi}dpi以上`}
            </>) : (<>
            Note: This tool is a pre-submission self-check and does not replace the print shop’s official data inspection.
            Total ink of vector objects is judged exactly from their CMYK values; for images it is an estimate
            (the rendered RGB separated with a standard coated-offset model), so verify critical dark areas in the source file.
            {result.kind === 'pdf' && ` Criteria: finished ${paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape).wMm}×${paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape).hMm}mm / bleed ${settings.bleedMm}mm / ink limit ${settings.tacLimit}% / ${settings.minDpi}dpi or higher`}
            </>)}
          </div>
          </div>

          <ResultsPanel
            findings={result.findings}
            onLocate={onLocate}
            activeMarkerKind={markerKind}
            maxHeight={panelMaxH}
            locale={locale}
          />
        </div>
      )}

      {scMounted && (
        <div className={`shortcutsOverlay ${scOpen ? 'open' : ''}`} onClick={closeShortcuts}>
          <div
            className="shortcutsCard" role="dialog" aria-modal="true" aria-labelledby="scTitle"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              // the close button is the dialog's only control: keep focus on it
              if (e.key === 'Tab') { e.preventDefault(); scCloseRef.current?.focus(); }
            }}
          >
            <div className="scHead">
              <span id="scTitle">{L('Keyboard shortcuts', 'キーボードショートカット')}</span>
              <button className="scClose" ref={scCloseRef} aria-label={L('Close', '閉じる')} onClick={closeShortcuts}><IconX /></button>
            </div>
            <div className="scGrid">
              <div className="scGroup">
                <div className="scGroupTitle">{L('Pages & views', 'ページと表示')}</div>
                <div className="scRow"><span><kbd>←</kbd><kbd>→</kbd></span>{L(' Previous / next page', ' 前 / 次のページ')}</div>
                <div className="scRow"><span><kbd>2</kbd></span>{L(' 2D proof', ' 2D校正')}</div>
                <div className="scRow"><span><kbd>3</kbd></span>{L(' 3D preview', ' 3Dプレビュー')}</div>
                <div className="scRow"><span><kbd>?</kbd></span>{L(' Toggle this help', ' このヘルプを表示 / 非表示')}</div>
              </div>
              <div className="scGroup">
                <div className="scGroupTitle">{L('Zoom & fit', 'ズームと全体表示')} <span className="scBoth">2D · 3D</span></div>
                <div className="scRow"><span><kbd>+</kbd><kbd>−</kbd></span>{L(' Zoom in / out', ' 拡大 / 縮小')}</div>
                <div className="scRow"><span><kbd>0</kbd><kbd>⌘0</kbd></span>{L(' Fit to view', ' 全体表示')}</div>
              </div>
              <div className="scGroup">
                <div className="scGroupTitle">{L('Overlays', 'オーバーレイ')} <span className="scBoth">2D · 3D</span></div>
                <div className="scRow"><span><kbd>G</kbd></span>{L(' Toggle guides', ' ガイドを切り替え')}</div>
                <div className="scRow"><span><kbd>D</kbd></span>{L(' Toggle dimensions', ' 寸法を切り替え')}</div>
                <div className="scRow"><span><kbd>B</kbd></span>{L(' Toggle bleed', ' 塗り足しを切り替え')}</div>
                <div className="scRow"><span><kbd>I</kbd></span>{L(' Toggle ink overlay', ' インキ量の表示を切り替え')}</div>
                <div className="scRow"><span><kbd>O</kbd></span>{L(' White-overprint sim', ' 白ノセ再現を切り替え')}</div>
                <div className="scRow"><span><kbd>Esc</kbd></span>{L(' Clear “locate” markers', ' 位置表示のマーカーを消去')}</div>
              </div>
              <div className="scGroup">
                <div className="scGroupTitle">{L('3D preview', '3Dプレビュー')}</div>
                <div className="scRow"><span><kbd>Space</kbd></span>{L(' Start / stop spin', ' 回転の開始 / 停止')}</div>
                <div className="scRow"><span><kbd>F</kbd></span>{L(' Flip front / back', ' 表面 / 裏面を切り替え')}</div>
                <div className="scRow"><span><kbd>R</kbd></span>{L(' Reset view', ' 表示をリセット')}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
