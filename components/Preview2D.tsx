'use client';

// 2D proof view with zoom/pan. Overlay drawing (guides / dims / TAC heat /
// markers) lives in lib/overlay.ts, shared with the 3D preview compositor.
//
// Deep zoom stays crisp: instead of upscaling a fixed bitmap (jagged/blurry),
// the current PDF page is re-rendered at a higher resolution on demand, bounded
// by a pixel budget. On-screen geometry is preserved across resolution swaps.
//
// `finished` mode (all overlays off) crops to the trim box so the 2D view shows
// the trimmed finished piece — matching the 3D preview's behaviour.

import { IconMinus, IconPlus } from '@/components/Icons';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AnalysisResult, MarkerKind, PageGeom, Settings } from '@/lib/types';
import { pageRenderScale } from '@/lib/types';
import { renderOverlays, applyWhiteOverprintSim, MARKER_STYLE } from '@/lib/overlay';
import { L, type Locale } from '@/lib/i18n';

export { MARKER_STYLE };

export interface Preview2DHandle {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
}

interface Props {
  result: AnalysisResult;
  settings: Settings;
  pageIdx: number;
  showTac: boolean;
  showGuides: boolean;
  showDims: boolean;               // dimension annotations (寸法表示)
  showBleed: boolean;              // bleed-zone shading + bleed dimensions
  markerKind: MarkerKind | null;   // active problem-spot overlay
  simWhiteOp: boolean;             // simulate white-overprint objects vanishing
  finished: boolean;               // all overlays off → show the trimmed finished piece
  locale: Locale;                  // active language: the overlay text is redrawn on a switch
}

// max pixels a re-rendered page canvas may use (~96MB at 4 bytes/px)
const PIXEL_BUDGET = 24_000_000;

// crop a full-page canvas (rendered at `scale` px/pt) to its trim box
function cropToTrim(src: HTMLCanvasElement, geom: PageGeom, scale: number): HTMLCanvasElement {
  const trim = geom.trimBoxPt;
  if (!trim) return src;
  const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
  const x = (trim[0] - vb[0]) * scale;
  const w = (trim[2] - trim[0]) * scale;
  const h = (trim[3] - trim[1]) * scale;
  const y = src.height - (trim[3] - vb[1]) * scale;
  const out = document.createElement('canvas');
  out.width = Math.max(2, Math.round(w));
  out.height = Math.max(2, Math.round(h));
  out.getContext('2d')!.drawImage(src, x, y, w, h, 0, 0, out.width, out.height);
  return out;
}

// on-screen size of overlay annotations relative to their nominal px sizes
// (lib/overlay.ts draws a label at 14px × this)
const ANNOTATION_SCALE = 0.82;

const Preview2D = forwardRef<Preview2DHandle, Props>(function Preview2D(
  { result, settings, pageIdx, showTac, showGuides, showDims, showBleed, markerKind, simWhiteOp, finished, locale }, ref,
) {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);

  // zoom/pan state (imperative for smooth wheel handling; % mirrored to React)
  const view = useRef({ z: 1, fitZ: 1, tx: 0, ty: 0 });
  const [pct, setPct] = useState(100);
  const drag = useRef<{ x: number; y: number } | null>(null);
  // true while the view is exactly the fitted one (nobody zoomed or panned)
  const atFit = useRef(true);
  const vpSize = useRef({ w: 0, h: 0 });
  // touch: active pointers + pinch baseline (2-finger pinch zoom / pan)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);

  // base (as-analyzed) scale of the current page — pages can differ when the
  // document mixes page sizes
  const baseScale = pageRenderScale(result, pageIdx);

  // current displayed resolution (px per pt). Mirrored to state so the draw
  // effect redraws at the right scale after a re-render swaps the base bitmap.
  const srcScale = useRef(baseScale);
  const [loadedScale, setLoadedScale] = useState(baseScale);
  const hiResCanvas = useRef<HTMLCanvasElement | null>(null); // current full-page hi-res render (or null = base preview)
  const hiResToken = useRef(0);                               // cancels stale async renders
  const hiResTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const smoothTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // toggle a CSS transition on the zoom layer so button-driven zoom/fit eases
  // over the standard duration, while wheel/drag stay instant.
  const setSmooth = useCallback((on: boolean) => {
    const l = layerRef.current;
    if (l) l.style.transition = on ? 'transform var(--dur) ease' : 'none';
  }, []);

  // Annotations (labels, guide lines) keep a constant size on screen: they
  // are drawn for the zoom they were last painted at (`annoZ`), and repainted
  // once the zoom has settled somewhere else.
  const annoZ = useRef(0);
  const annoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [annoTick, setAnnoTick] = useState(0);
  const scheduleAnno = useCallback((delay = 180) => {
    if (annoTimer.current) clearTimeout(annoTimer.current);
    annoTimer.current = setTimeout(() => {
      const z = view.current.z, drawn = annoZ.current;
      if (!drawn || Math.abs(z - drawn) / drawn > 0.04) setAnnoTick((t) => t + 1);
    }, delay);
  }, []);
  useEffect(() => () => { if (annoTimer.current) clearTimeout(annoTimer.current); }, []);

  const apply = useCallback(() => {
    const l = layerRef.current;
    if (!l) return;
    const v = view.current;
    l.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.z})`;
    setPct(Math.round((v.z / (v.fitZ || 1)) * 100));
    scheduleAnno();
  }, [scheduleAnno]);

  // fit the currently displayed canvas into the viewport (= 100%)
  const fit = useCallback(() => {
    const vp = viewportRef.current, base = baseRef.current, l = layerRef.current;
    if (!vp || !base || !l) return;
    const vw = vp.clientWidth, vh = vp.clientHeight;
    const cw = base.width, ch = base.height;
    if (!vw || !vh || !cw || !ch) return;
    const z = Math.min(vw / cw, vh / ch) * 0.92;
    view.current = { z, fitZ: z, tx: (vw - cw * z) / 2, ty: (vh - ch * z) / 2 };
    atFit.current = true;
    vpSize.current = { w: vw, h: vh };
    l.style.width = `${cw}px`;
    l.style.height = `${ch}px`;
    apply();
  }, [apply]);

  // highest scale (px per pt) allowed for this page within the pixel budget
  const maxScale = useCallback(() => {
    const g = result.pages[pageIdx];
    const wPt = g?.widthPt || 600, hPt = g?.heightPt || 600;
    return Math.max(pageRenderScale(result, pageIdx), Math.min(60, Math.sqrt(PIXEL_BUDGET / (wPt * hPt))));
  }, [result, pageIdx]);

  // after zoom settles, re-render the page sharper (or drop back to the base
  // preview when zoomed out) so what's on screen is never an upscaled bitmap.
  const scheduleHiRes = useCallback(() => {
    if (!result.renderPage) return; // images / no re-render available
    if (hiResTimer.current) clearTimeout(hiResTimer.current);
    hiResTimer.current = setTimeout(async () => {
      const base = pageRenderScale(result, pageIdx);
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const onScreenPxPerPt = view.current.z * srcScale.current; // invariant across swaps
      const target = Math.max(base, Math.min(maxScale(), onScreenPxPerPt * dpr));
      const cur = srcScale.current;
      const wantUp = target > cur * 1.25;
      const wantDown = target < base * 1.05 && cur > base * 1.05;
      if (!wantUp && !wantDown) return;
      const token = ++hiResToken.current;
      if (wantDown) {
        const f = base / srcScale.current;
        view.current.z /= f; view.current.fitZ /= f;
        srcScale.current = base;
        hiResCanvas.current = null;
        setLoadedScale(base);
        return;
      }
      const canvas = await result.renderPage!(pageIdx, target);
      if (!canvas || token !== hiResToken.current) return; // stale (zoomed again / changed page)
      const f = target / srcScale.current;
      view.current.z /= f; view.current.fitZ /= f;
      srcScale.current = target;
      hiResCanvas.current = canvas;
      setLoadedScale(target);
    }, 160);
  }, [result, pageIdx, maxScale]);

  // zoom keeping the given viewport point fixed (cursor-centered for wheel)
  const zoomAt = useCallback((px: number, py: number, factor: number, smooth = false) => {
    const v = view.current;
    const nz = Math.min(v.fitZ * 12, Math.max(v.fitZ * 0.15, v.z * factor));
    const cx = (px - v.tx) / v.z;
    const cy = (py - v.ty) / v.z;
    v.tx = px - cx * nz;
    v.ty = py - cy * nz;
    v.z = nz;
    atFit.current = false;
    setSmooth(smooth);
    apply();
    if (smooth) {
      scheduleAnno(340);             // after the eased zoom has finished
      if (smoothTimer.current) clearTimeout(smoothTimer.current);
      smoothTimer.current = setTimeout(() => { setSmooth(false); scheduleHiRes(); }, 320);
    } else {
      scheduleHiRes();
    }
  }, [apply, scheduleHiRes, setSmooth, scheduleAnno]);

  // Button zoom: add/subtract a fixed 10 percentage points of the fit size
  // (relative to fit = 100%), so 114% → 124% → 134% … The offset is additive,
  // not multiplicative, so the step size stays a constant 10% and never drifts.
  const zoomStep = useCallback((dir: 1 | -1) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const v = view.current;
    const STEP = 10;
    const curPct = (v.z / (v.fitZ || 1)) * 100;
    const target = Math.min(1200, Math.max(15, curPct + dir * STEP)); // matches zoomAt's fit*0.15..fit*12
    const nz = v.fitZ * (target / 100);
    zoomAt(vp.clientWidth / 2, vp.clientHeight / 2, nz / v.z, true); // eased
  }, [zoomAt]);

  const fitAndRevert = useCallback(() => {
    setSmooth(true);
    fit();
    scheduleAnno(340);
    if (smoothTimer.current) clearTimeout(smoothTimer.current);
    smoothTimer.current = setTimeout(() => { setSmooth(false); scheduleHiRes(); }, 320);
  }, [fit, scheduleHiRes, setSmooth, scheduleAnno]);

  // imperative zoom controls for keyboard shortcuts driven from the page
  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomStep(1),
    zoomOut: () => zoomStep(-1),
    fit: () => fitAndRevert(),
  }), [zoomStep, fitAndRevert]);

  // wheel: native non-passive listener (React's onWheel can't preventDefault)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.045 : 0.0016));
      zoomAt(e.clientX - r.left, e.clientY - r.top, factor);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Viewport resized (window resize, the results panel changing the column
  // height, a mobile browser bar sliding away …): refit only if the view was
  // still the fitted one. A view the user zoomed or panned keeps its zoom —
  // the point at the centre stays at the centre, and only the "100% = fit"
  // reference is updated.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const base = baseRef.current;
      const vw = vp.clientWidth, vh = vp.clientHeight;
      if (!vw || !vh) return;
      if (atFit.current || !base || !base.width || !base.height || !vpSize.current.w) { fit(); return; }
      const v = view.current;
      v.tx += (vw - vpSize.current.w) / 2;
      v.ty += (vh - vpSize.current.h) / 2;
      v.fitZ = Math.min(vw / base.width, vh / base.height) * 0.92;
      vpSize.current = { w: vw, h: vh };
      apply();
    });
    ro.observe(vp);
    return () => ro.disconnect();
  }, [fit, apply]);

  const lastPageKey = useRef('');

  // reset to the base preview whenever the file/page changes
  useEffect(() => {
    const base = pageRenderScale(result, pageIdx);
    hiResToken.current++;          // cancel any in-flight hi-res render
    hiResCanvas.current = null;
    srcScale.current = base;
    if (loadedScale !== base) setLoadedScale(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, pageIdx]);

  // draw the base bitmap (+ overlays), cropping to trim in finished mode
  useEffect(() => {
    const base = baseRef.current, over = overRef.current, l = layerRef.current;
    if (!base || !over || !l) return;
    setSmooth(false); // redraws / page changes / hi-res swaps are instant
    const geom = result.pages[pageIdx];
    const pageBase = pageRenderScale(result, pageIdx);
    const useHi = hiResCanvas.current && Math.abs(loadedScale - pageBase) > 1e-6;
    const raw = useHi ? hiResCanvas.current! : result.previews[pageIdx];
    if (!raw || !geom) return;
    const scale = useHi ? loadedScale : pageBase;
    const src = finished ? cropToTrim(raw, geom, scale) : raw;

    base.width = src.width; base.height = src.height;
    over.width = src.width; over.height = src.height;
    base.getContext('2d')!.drawImage(src, 0, 0);
    if (simWhiteOp && !finished) applyWhiteOverprintSim(base, result, pageIdx, scale);
    l.style.width = `${src.width}px`;
    l.style.height = `${src.height}px`;

    // refit when a different page/file/mode is shown (keeps zoom across toggles)
    const pageKey = `${result.fileName}:${pageIdx}:${result.previews[pageIdx]?.width}:${finished}`;
    if (pageKey !== lastPageKey.current) {
      lastPageKey.current = pageKey;
      fit();
    } else {
      apply();
    }

  }, [result, settings, pageIdx, simWhiteOp, finished, loadedScale, fit, apply, setSmooth]);

  // draw the overlays (after the effect above has sized the canvases and set
  // the zoom). Runs again when the zoom settled at another level (annoTick),
  // and when the language changes: lib/overlay.ts draws its labels in the
  // active one.
  useEffect(() => {
    const over = overRef.current;
    if (!over || !over.width) return;
    over.getContext('2d')!.clearRect(0, 0, over.width, over.height);
    const z = view.current.z;
    annoZ.current = z;
    if (finished || !result.previews[pageIdx]) return;
    const pageBase = pageRenderScale(result, pageIdx);
    const useHi = hiResCanvas.current && Math.abs(loadedScale - pageBase) > 1e-6;
    renderOverlays(over, {
      result, settings, pageIdx, showTac, showGuides, showDims, showBleed, markerKind,
      scaleOverride: useHi ? loadedScale : pageBase,
      uiScale: ANNOTATION_SCALE / (z || 1),
    });
  }, [result, settings, pageIdx, showTac, showGuides, showDims, showBleed, markerKind, simWhiteOp, finished, loadedScale, annoTick, locale]);


  return (
    <div
      className="stage2d zoomable"
      ref={viewportRef}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        setSmooth(false); // dragging is instant even right after a button zoom
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        if (pointers.current.size === 2) {
          // second finger down → switch from drag to pinch
          const [a, b] = [...pointers.current.values()];
          pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
          drag.current = null;
        } else if (pointers.current.size === 1) {
          drag.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.current.size >= 2 && pinch.current) {
          // pinch: zoom around the midpoint, pan with the midpoint drift
          const [a, b] = [...pointers.current.values()];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          view.current.tx += mx - pinch.current.mx;
          view.current.ty += my - pinch.current.my;
          atFit.current = false;
          const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          zoomAt(mx - r.left, my - r.top, pinch.current.dist > 0 ? dist / pinch.current.dist : 1);
          pinch.current = { dist, mx, my };
        } else if (drag.current) {
          view.current.tx += e.clientX - drag.current.x;
          view.current.ty += e.clientY - drag.current.y;
          atFit.current = false;
          drag.current = { x: e.clientX, y: e.clientY };
          apply();
        }
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        pinch.current = null;
        // one finger left → continue as a plain drag from its current spot
        const rest = [...pointers.current.values()];
        drag.current = rest.length === 1 ? { x: rest[0].x, y: rest[0].y } : null;
      }}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        pinch.current = null;
        drag.current = null;
      }}
    >
      <div className="zoomLayer" ref={layerRef}>
        <canvas ref={baseRef} style={{ display: 'block', background: '#fff' }} />
        <canvas
          ref={overRef}
          className="overlayBox"
          style={{ inset: 0, width: '100%', height: '100%' }}
        />
      </div>
      <div className="zoomCtl" onPointerDown={(e) => e.stopPropagation()}>
        <button title={L('Zoom out', '縮小')} aria-label={L('Zoom out', '縮小')} onClick={() => zoomStep(-1)}><IconMinus /></button>
        <span className="zoomPct" aria-live="off">{pct}%</span>
        <button title={L('Zoom in', '拡大')} aria-label={L('Zoom in', '拡大')} onClick={() => zoomStep(1)}><IconPlus /></button>
        <button title={L('Fit to view', '全体表示')} onClick={fitAndRevert}>{L('Fit', '全体表示')}</button>
      </div>
    </div>
  );
});

export default Preview2D;
