// Client-side check report (PDF).
//
// A REAL text PDF with runtime-subsetted embedded fonts (CID/Identity-H, see
// lib/fontEmbed.ts): Latin in Figtree (the app's brand face), Japanese in
// Zen Kaku Gothic New — all text selectable / searchable / sharp at any zoom.
// Fallback chain per line: Figtree → Zen Kaku → Standard-14 Helvetica
// (WinAnsi) → lossless inline image; page previews are images either way.
//
// The report is a document to hand to a print shop, so it always renders as a
// fixed light document independent of the app theme.

import { deflate } from 'pako';
import type { AnalysisResult, Settings, Severity } from './types.ts';
import { CATEGORY_ORDER, categoryLabel, formatPages, pageRenderScale } from './types.ts';
import { L, getLocale, tx } from './i18n.ts';
import { renderOverlays } from './overlay.ts';
import { verdictOf } from './verdict.ts';
import { paperSizeMm, PAPER_PRESETS, presetLabel } from './presets.ts';
import { PdfDoc, encodeWinAnsi } from './pdfdoc.ts';
import { SubsetFont } from './fontEmbed.ts';

// Embedded report fonts (fetched lazily, cached). Both SIL OFL, static glyf
// TTFs (licenses in public/fonts/): Figtree for Latin (matches the app UI),
// Zen Kaku Gothic New for Japanese.
const FONT_URLS = {
  ltRegular: '/fonts/Figtree-Regular.ttf',
  ltBold: '/fonts/Figtree-Bold.ttf',
  jpRegular: '/fonts/ZenKakuGothicNew-Regular.ttf',
  jpBold: '/fonts/ZenKakuGothicNew-Bold.ttf',
};
const jpFontCache = new Map<string, ArrayBuffer | null>();
async function fetchFont(url: string): Promise<ArrayBuffer | null> {
  if (jpFontCache.has(url)) return jpFontCache.get(url)!;
  let buf: ArrayBuffer | null = null;
  try {
    const r = await fetch(url);
    if (r.ok) buf = await r.arrayBuffer();
  } catch { /* offline etc. — raster fallback covers it */ }
  jpFontCache.set(url, buf);
  return buf;
}

// App icon for the report header, composited onto white with the same rounded
// corners the UI uses (radius = 25% of the box). Cached; null when unavailable
// (the header simply renders without it).
let logoCache: HTMLCanvasElement | null | undefined;
async function loadLogoCanvas(): Promise<HTMLCanvasElement | null> {
  if (logoCache !== undefined) return logoCache;
  try {
    const r = await fetch('/logo.png');
    if (!r.ok) throw new Error(String(r.status));
    const bmp = await createImageBitmap(await r.blob());
    const px = 144; // 46 logical units at ~3× for print sharpness
    const c = document.createElement('canvas');
    c.width = px; c.height = px;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.beginPath();
    ctx.roundRect(0, 0, px, px, px * 0.25);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, px, px);
    bmp.close();
    logoCache = c;
  } catch {
    logoCache = null;
  }
  return logoCache;
}

// logical layout grid (mapped onto the A4 page)
const W = 1240, H = 1754, M = 96;
const A4_W_PT = 595.28, A4_H_PT = 841.89;

const INK = '#1f232b', MUTED = '#5b6270', SUBTLE = '#8a909c', LINE = '#dcdfe5', WELL = '#f5f6f8';
const SEV_COLOR: Record<Severity, string> = {
  error: '#dc2626', warning: '#b45309', ok: '#15803d', info: '#64748b',
};
const SEV_LABEL: Record<Severity, string> = { error: 'ERROR', warning: 'WARN', ok: 'OK', info: 'INFO' };
const SEV_LABEL_JA: Record<Severity, string> = { error: 'エラー', warning: '注意', ok: 'OK', info: '情報' };
const SEV_RANK: Record<Severity, number> = { ok: 0, info: 1, warning: 2, error: 3 };

// Helvetica-first so canvas measurement matches the PDF's Standard-14
// Helvetica (Arial is metric-compatible where Helvetica is absent)
const FONT_STACK = 'Helvetica, Arial, sans-serif';
const fontCss = (size: number, bold: boolean) => `${bold ? 700 : 400} ${size}px ${FONT_STACK}`;

// shared text measurer (identical wrapping for both painters)
let measCtx: CanvasRenderingContext2D | null = null;
function measure(t: string, size: number, bold: boolean): number {
  measCtx ??= document.createElement('canvas').getContext('2d')!;
  measCtx.font = fontCss(size, bold);
  return measCtx.measureText(t).width;
}

// canvas → deflated raw RGB (lossless FlateDecode stream)
const canvasFlateRgb = (c: HTMLCanvasElement): Uint8Array => {
  const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  const rgb = new Uint8Array(c.width * c.height * 3);
  for (let i = 0, o = 0; i < data.length; i += 4) {
    rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2];
  }
  return deflate(rgb);
};

// ---- PDF painter --------------------------------------------------------------

class PdfPainter {
  doc = new PdfDoc(A4_W_PT, A4_H_PT, W, H);
  private size = 21;
  private bold = false;
  private ltReg: SubsetFont | null = null;   // Figtree (Latin, brand face)
  private ltBold: SubsetFont | null = null;
  private jpReg: SubsetFont | null = null;   // Zen Kaku Gothic New (Japanese)
  private jpBold: SubsetFont | null = null;
  // text of the block being typeset (see block()); null outside a block
  private blockText: string | null = null;

  // fetch + parse the embedded fonts (Figtree always; JP weights only when the
  // report contains CJK). Failures are fine — text() falls back per line.
  async loadFonts(needsCjk: boolean): Promise<void> {
    const [ltR, ltB, jpR, jpB] = await Promise.all([
      fetchFont(FONT_URLS.ltRegular),
      fetchFont(FONT_URLS.ltBold),
      needsCjk ? fetchFont(FONT_URLS.jpRegular) : Promise.resolve(null),
      needsCjk ? fetchFont(FONT_URLS.jpBold) : Promise.resolve(null),
    ]);
    // SubsetFont.parse returns null for a font it cannot use (truncated
    // download, unexpected format) — that line then takes the next fallback
    this.ltReg = ltR ? SubsetFont.parse(ltR) : null;
    this.ltBold = ltB ? SubsetFont.parse(ltB) : null;
    this.jpReg = jpR ? SubsetFont.parse(jpR) : null;
    this.jpBold = jpB ? SubsetFont.parse(jpB) : null;
  }

  // attach the built subsets after layout (content ops already reference F3–F6)
  finishFonts(): void {
    if (this.jpReg?.used) this.doc.setCidFont('F3', this.jpReg.build('PFPROA+ZenKakuGothicNew-Regular'));
    if (this.jpBold?.used) this.doc.setCidFont('F4', this.jpBold.build('PFPROB+ZenKakuGothicNew-Bold'));
    if (this.ltReg?.used) this.doc.setCidFont('F5', this.ltReg.build('PFPROC+Figtree-Regular'));
    if (this.ltBold?.used) this.doc.setCidFont('F6', this.ltBold.build('PFPROD+Figtree-Bold'));
  }

  // Typeset a multi-line block in ONE face: the font is chosen for the whole
  // text, so a value that wraps (a long mixed Latin/Japanese file name) does
  // not switch between Figtree and Zen Kaku from one line to the next.
  block<T>(text: string, fn: () => T): T {
    this.blockText = text;
    try { return fn(); } finally { this.blockText = null; }
  }

  // font resolution: Figtree → Zen Kaku → Helvetica → raster (null). Inside a
  // block() the face that covers the whole block is used for every line.
  private pickFont(t: string): { font: SubsetFont; res: string } | 'helvetica' | null {
    const lt = this.bold ? this.ltBold ?? this.ltReg : this.ltReg;
    const jp = this.bold ? this.jpBold ?? this.jpReg : this.jpReg;
    const asLt = lt ? { font: lt, res: lt === this.ltBold ? 'F6' : 'F5' } : null;
    const asJp = jp ? { font: jp, res: jp === this.jpBold ? 'F4' : 'F3' } : null;
    const whole = this.blockText;
    if (whole !== null && whole !== t) {
      if (asLt?.font.covers(whole)) return asLt;
      if (asJp?.font.covers(whole) && asJp.font.covers(t)) return asJp;
    }
    if (asLt?.font.covers(t)) return asLt;
    if (asJp?.font.covers(t)) return asJp;
    if (encodeWinAnsi(t) !== null) return 'helvetica';
    return null;
  }

  newPage() { this.doc.addPage(); }
  setFont(size: number, bold: boolean) { this.size = size; this.bold = bold; }
  measure(t: string) {
    // measure with the exact font the line will be typeset in, so wrapping
    // and right-alignment stay pixel-accurate
    const pick = this.pickFont(t);
    if (pick && pick !== 'helvetica') {
      const m = pick.font.measure(t, this.size);
      if (m != null) return m;
    }
    return measure(t, this.size, this.bold);
  }
  text(t: string, x: number, yBase: number, color: string) {
    const pick = this.pickFont(t);
    if (pick && pick !== 'helvetica') {
      const gids = pick.font.encode(t);
      if (gids) {
        this.doc.textCid(pick.res, gids, x, yBase, this.size, color);
        return;
      }
    }
    if (pick === 'helvetica' && this.doc.text(t, x, yBase, this.size, this.bold, color)) return;
    // last resort (fonts missing / glyph not covered anywhere): rasterize just
    // this line at 3× and place it losslessly at the text position.
    const wLog = Math.max(1, this.measure(t));
    const hLog = this.size * 1.45;
    const RAS = 3;
    const c = document.createElement('canvas');
    c.width = Math.ceil(wLog * RAS);
    c.height = Math.ceil(hLog * RAS);
    const cx = c.getContext('2d')!;
    cx.scale(RAS, RAS);
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, wLog + 1, hLog + 1);
    cx.fillStyle = color;
    cx.font = fontCss(this.size, this.bold);
    cx.fillText(t, 0, this.size * 1.1);
    this.doc.image(canvasFlateRgb(c), c.width, c.height, x, yBase - this.size * 1.1, wLog, hLog);
  }
  fillRect(x: number, yTop: number, w: number, h: number, color: string, radius = 0) {
    this.doc.fillRect(x, yTop, w, h, color, radius);
  }
  strokeRect(x: number, yTop: number, w: number, h: number, color: string, lw: number, radius = 0) {
    this.doc.strokeRect(x, yTop, w, h, color, lw, radius);
  }
  line(x1: number, y1: number, x2: number, y2: number, color: string, lw: number) {
    this.doc.line(x1, y1, x2, y2, color, lw);
  }
  image(src: HTMLCanvasElement, x: number, yTop: number, w: number, h: number, border?: string) {
    this.doc.image(canvasFlateRgb(src), src.width, src.height, x, yTop, w, h);
    if (border) this.doc.strokeRect(x, yTop, w, h, border, 1);
  }
  footers(make: (i: number, total: number) => { left: string; right: string }) {
    const total = this.doc.pageCount;
    for (let i = 0; i < total; i++) {
      this.doc.usePage(i);
      this.setFont(19, false);
      const { left, right } = make(i, total);
      this.text(left, M, H - 48, SUBTLE);
      this.text(right, W - M - this.measure(right), H - 48, SUBTLE);
    }
  }
}

// ---- shared layout ------------------------------------------------------------

// Line breaking for Latin and Japanese text. A run of non-CJK characters (a
// word, a number with its unit) stays together and breaks at spaces; a CJK
// character may break after itself, except that a line never starts with
// closing punctuation / small kana and never ends with an opening bracket.
const CJK_CHAR = '\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef';
const BREAK_UNITS = new RegExp(`\\s+|[${CJK_CHAR}]|[^\\s${CJK_CHAR}]+`, 'g');
const NO_LINE_START = /^[、。，．・：；！？）」』】〉》ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ)\]%]/;
const NO_LINE_END = /[（「『【〈《(\[]$/;

function wrap(p: PdfPainter, text: string, maxW: number): string[] {
  const units = text.trim().match(BREAK_UNITS) ?? [];
  const lines: string[] = [];
  let line = '';
  const flush = () => {
    let carry = '';
    let out = line.trimEnd();
    while (out.length > 1 && NO_LINE_END.test(out)) { carry = out.slice(-1) + carry; out = out.slice(0, -1); }
    if (out) lines.push(out);
    line = carry;
  };
  for (const raw of units) {
    const space = /^\s/.test(raw);
    const unit = space ? ' ' : raw;
    if (space && !line) continue;                       // no leading space
    if (p.measure((line + unit).trimEnd()) <= maxW) { line += unit; continue; }
    if (space) { flush(); continue; }                   // break at the space
    if (line && NO_LINE_START.test(unit) && unit.length === 1) { line += unit; continue; }  // hang it
    if (line) flush();
    if (p.measure(line + unit) > maxW) {
      // hard-split an over-long single word (long names / values)
      let part = line;
      for (const ch of unit) {
        if (part && p.measure(part + ch) > maxW) { lines.push(part); part = ch; }
        else part += ch;
      }
      line = part;
    } else {
      line += unit;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

// page preview composited with guides/dims/bleed, capped for embedding
function previewComposite(result: AnalysisResult, settings: Settings, pageIdx: number): HTMLCanvasElement {
  const src = result.previews[pageIdx];
  const comp = document.createElement('canvas');
  comp.width = src.width; comp.height = src.height;
  const cc = comp.getContext('2d')!;
  cc.drawImage(src, 0, 0);
  renderOverlays(comp, {
    result, settings, pageIdx,
    showTac: false, showGuides: true, showDims: true, showBleed: true,
    markerKind: null, scaleOverride: pageRenderScale(result, pageIdx),
  });
  const long = Math.max(comp.width, comp.height);
  if (long <= 1800) return comp;
  const k = 1800 / long;
  const capped = document.createElement('canvas');
  capped.width = Math.round(comp.width * k);
  capped.height = Math.round(comp.height * k);
  const kc = capped.getContext('2d')!;
  kc.imageSmoothingEnabled = true;
  kc.imageSmoothingQuality = 'high';
  kc.drawImage(comp, 0, 0, capped.width, capped.height);
  return capped;
}

// Composited previews of the first pages (at most six). The preview cache of
// a PDF may have dropped a page, so each one is asked for again and composited
// right away — what the report shows does not depend on what was on screen.
const REPORT_PREVIEWS = 6;
async function reportPreviews(result: AnalysisResult, settings: Settings): Promise<Map<number, HTMLCanvasElement>> {
  const out = new Map<number, HTMLCanvasElement>();
  const limit = result.ensurePage ? result.pageCount : result.previews.length;
  for (let i = 0; i < limit && out.size < REPORT_PREVIEWS; i++) {
    if (!result.previews[i] && result.ensurePage) await result.ensurePage(i);
    if (result.previews[i]) out.set(i, previewComposite(result, settings, i));
    // (a long document is not rendered end to end for the sake of six pictures)
    if (i >= REPORT_PREVIEWS * 2) break;
  }
  return out;
}

function paintReport(
  p: PdfPainter, result: AnalysisResult, settings: Settings,
  logo: HTMLCanvasElement | null,
  previews: Map<number, HTMLCanvasElement>,
): void {
  let y = 0;
  const CW = W - M * 2;
  const newPage = () => { p.newPage(); y = M; };
  const ensure = (need: number) => { if (y + need > H - M - 40) newPage(); };

  newPage();

  // ---- title block (app icon + title, generation info at the right) ----
  // Icon and title form one lockup in the proportions of the app header: the
  // icon is ~1.4× the type size and the gap 0.4× the icon. The title is
  // centred on the icon optically — by the middle of the capitals (Latin) or
  // of the character body (Japanese, set a step smaller because its glyphs
  // fill the em box) — not by its line box.
  const ICON = 46, ICON_GAP = 18;
  const ja = getLocale() === 'ja';
  const titleSize = ja ? 29 : 32;
  const titleBase = y + 1 + ICON / 2 + titleSize * (ja ? 0.38 : 0.35);
  if (logo) p.image(logo, M, y + 1, ICON, ICON);
  p.setFont(titleSize, true);
  p.text(L('Preflight report', 'プリフライトレポート'), logo ? M + ICON + ICON_GAP : M, titleBase, INK);
  p.setFont(20, false);
  const gen = L(`Generated ${new Date().toLocaleString('en-US')} · Preflight Pro`, `作成 ${new Date().toLocaleString('ja-JP')} · Preflight Pro`);
  p.text(gen, W - M - p.measure(gen), titleBase, SUBTLE);
  y += 72;
  p.line(M, y, W - M, y, LINE, 2);
  y += 34;

  // file + criteria facts
  const paper = paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape);
  const preset = PAPER_PRESETS.find((q) => q.id === settings.paperId);
  const facts: [string, string][] = [
    [L('File', 'ファイル'), `${result.fileName} (${(result.fileSize / 1024 / 1024).toFixed(2)}MB · ${result.kind === 'pdf'
      ? L(`PDF · ${result.pageCount} page${result.pageCount > 1 ? 's' : ''}`, `PDF · ${result.pageCount} ページ`)
      : `${result.imageInfo?.format.toUpperCase() ?? L('image', '画像')}`})`],
    [L('Finished size', '仕上がりサイズ'), `${paper.wMm}×${paper.hMm}mm${preset && preset.id !== 'custom' ? ` (${presetLabel(preset)})` : ''}${settings.landscape ? L(' · landscape', ' · 横') : ''}${settings.scale !== 1 ? L(` · design scale 1:${settings.scale}`, ` · 縮尺 1:${settings.scale}`) : ''}`],
    [L('Criteria', 'チェック基準'), L(
      `Bleed ${settings.bleedMm}mm · Ink limit ${settings.tacLimit}% · Min resolution ${settings.minDpi}dpi · RGB: ${settings.requireCmyk ? 'error (CMYK required)' : 'warning only'}`,
      `塗り足し ${settings.bleedMm}mm · インキ上限 ${settings.tacLimit}% · 必要解像度 ${settings.minDpi}dpi · RGB: ${settings.requireCmyk ? 'エラー (CMYK 必須)' : '注意のみ'}`)],
  ];
  for (const [label, value] of facts) {
    p.setFont(20, true);
    p.text(label.toUpperCase(), M, y, SUBTLE);
    p.setFont(23, false);
    p.block(value, () => {
      for (const line of wrap(p, value, CW - 220)) {
        p.text(line, M + 220, y, INK);
        y += 30;
      }
    });
    y += 8;
  }
  y += 10;

  // ---- verdict banner ----
  // the same verdict as the result screen (lib/verdict.ts): a report made
  // while pages are still unmeasured says so instead of "passed"
  const verdict = verdictOf(result);
  const { errs, warns, oks } = verdict;
  const verdictColor = verdict.level === 'fail' ? SEV_COLOR.error
    : verdict.level === 'incomplete' ? SEV_COLOR.info
      : verdict.level === 'warn' ? SEV_COLOR.warning : SEV_COLOR.ok;
  p.setFont(21, false);
  const noteText = verdict.note ?? '';
  const noteLines = noteText ? p.block(noteText, () => wrap(p, noteText, CW - 56)) : [];
  const boxH = 76 + (noteLines.length ? noteLines.length * 28 + 6 : 0);
  ensure(boxH + 20);
  p.fillRect(M, y, CW, boxH, WELL, 10);
  p.strokeRect(M, y, CW, boxH, verdictColor, 2, 10);
  p.setFont(23, false);
  const tally = L(`Errors ${errs} · Warnings ${warns} · OK ${oks}`, `エラー ${errs} · 注意 ${warns} · OK ${oks}`);
  const tallyW = p.measure(tally);
  p.text(tally, W - M - 28 - tallyW, y + 47, MUTED);
  // (the headline steps down a size when it would run into the tally)
  let headSize = 27;
  p.setFont(headSize, true);
  while (headSize > 19 && p.block(verdict.text, () => p.measure(verdict.text)) > CW - 56 - tallyW - 24) {
    headSize -= 2;
    p.setFont(headSize, true);
  }
  p.block(verdict.text, () => p.text(verdict.text, M + 28, y + 47, verdictColor));
  p.setFont(21, false);
  noteLines.forEach((line, i) => p.block(noteText, () => p.text(line, M + 28, y + 84 + i * 28, MUTED)));
  y += boxH + 44;

  // ---- findings by category ----
  const catIndex = CATEGORY_ORDER.filter((cat) => result.findings.some((f) => f.category === cat));
  catIndex.forEach((cat, ci) => {
    const items = result.findings
      .filter((f) => f.category === cat)
      .sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity]);
    // height of one finding: tag + title line, detail lines, page list, gap
    const blockHeight = (f: (typeof items)[number]) => {
      p.setFont(21, false);
      const lines = p.block(f.detail, () => wrap(p, f.detail, CW - 40));
      return 34 + lines.length * 27 + (f.pages?.length ? 26 : 0) + 18;
    };
    // a heading never stays behind at the foot of a page: it moves on together
    // with the first finding of its section
    ensure(44 + (items[0] ? blockHeight(items[0]) : 26));
    p.setFont(26, true);
    p.text(`${ci + 1}. ${categoryLabel(cat)}`, M, y, INK);
    y += 14;
    p.line(M, y, W - M, y, LINE, 1);
    y += 30;

    for (const f of items) {
      p.setFont(21, false);
      const detailLines = p.block(f.detail, () => wrap(p, f.detail, CW - 40));
      ensure(blockHeight(f));

      // severity tag
      p.setFont(17, true);
      const tag = L(SEV_LABEL[f.severity], SEV_LABEL_JA[f.severity]);
      const tagW = p.measure(tag) + 18;
      p.fillRect(M, y - 17, tagW, 24, SEV_COLOR[f.severity], 4);
      p.text(tag, M + 9, y + 1, '#ffffff');
      // title
      p.setFont(23, true);
      p.text(`${f.title}${f.count ? ` (${f.count})` : ''}`, M + tagW + 14, y + 1, INK);
      y += 32;
      // detail
      p.setFont(21, false);
      p.block(f.detail, () => {
        for (const line of detailLines) {
          p.text(line, M + 40, y, MUTED);
          y += 27;
        }
      });
      if (f.pages?.length) {
        p.setFont(19, false);
        p.text(L(`Pages: ${formatPages(f.pages)}`, `ページ: ${formatPages(f.pages)}`), M + 40, y, SUBTLE);
        y += 26;
      }
      y += 18;
    }
    y += 16;
  });

  // ---- annotated page previews ----
  const previewIdxs = [...previews.keys()];
  if (previewIdxs.length) {
    ensure(120);
    p.setFont(26, true);
    p.text(`${catIndex.length + 1}. ${L('Page previews (guides / dimensions / bleed)', 'ページプレビュー (ガイド / 寸法 / 塗り足し)')}`, M, y, INK);
    y += 14;
    p.line(M, y, W - M, y, LINE, 1);
    y += 34;

    for (const i of previewIdxs) {
      const comp = previews.get(i)!;
      // a single preview may use the rest of the page (a small image over a
      // half-empty page looks unfinished); multiple previews keep a ~two-per-
      // page rhythm with a fixed height cap
      const maxH = previewIdxs.length === 1
        ? Math.max(620, (H - M - 40) - y - 64)
        : 620;
      const k = Math.min(CW / comp.width, maxH / comp.height);
      const dw = Math.round(comp.width * k), dh = Math.round(comp.height * k);
      ensure(dh + 64);
      const dx = M + Math.round((CW - dw) / 2);
      p.image(comp, dx, y, dw, dh, LINE);
      y += dh + 8;
      p.setFont(19, false);
      const cap = result.pageCount > 1 ? L(`Page ${i + 1}`, `${i + 1} ページ`) : result.fileName;
      p.text(cap, M + Math.round((CW - p.measure(cap)) / 2), y + 12, SUBTLE);
      y += 44;
    }
  }

  p.footers((i, total) => ({
    left: L('Preflight Pro — pre-submission self-check (does not replace the shop\'s inspection)', 'Preflight Pro — 入稿前のセルフチェック (印刷所のデータチェックに代わるものではありません)'),
    right: `${i + 1} / ${total}`,
  }));
}

// ---- downloads ------------------------------------------------------------

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const baseName = (n: string) => n.replace(/\.[^.]+$/, '');

// does any dynamic report text need a non-Latin (CJK) font?
function reportNeedsCjk(result: AnalysisResult): boolean {
  const texts = [
    result.fileName,
    ...result.findings.flatMap((f) => [f.title, f.detail]),
    ...result.notes.map(tx),
  ];
  // the Japanese report sets its own labels in Japanese
  return getLocale() === 'ja' || texts.some((t) => encodeWinAnsi(t) === null);
}

export async function downloadReportPdf(result: AnalysisResult, settings: Settings): Promise<void> {
  const p = new PdfPainter();
  const [logo, previews] = await Promise.all([
    loadLogoCanvas(), reportPreviews(result, settings), p.loadFonts(reportNeedsCjk(result)),
  ]);
  paintReport(p, result, settings, logo, previews);
  p.finishFonts();
  const pdf = p.doc.build();
  saveBlob(new Blob([pdf as BlobPart], { type: 'application/pdf' }), `${baseName(result.fileName)}-preflight-report.pdf`);
}
