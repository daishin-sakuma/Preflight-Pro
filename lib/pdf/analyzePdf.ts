// PDF analysis orchestration using pdf.js:
//  - byte-level scan + content-stream interpretation run in a Web Worker
//    (lib/analysisWorker.ts) so the UI stays responsive
//  - renders page previews (also used for pixel TAC analysis)
//  - walks the operator list to compute effective DPI of every placed image
//    (tracking the CTM through save/restore/transform/form-xobjects)
//  - the first pages are rendered and measured up front, the rest afterwards
//    (lib/pdf/pageStore.ts keeps the state of every page)
//
// Geometry leaves this module in DISPLAY space: pdf.js renders a page turned
// by its /Rotate, so the page boxes, image rects and problem markers of a
// rotated page are turned the same way here, once. Everything downstream
// (overlays, trim crop, 3D texture) then lines up with the rendered canvas
// without knowing about rotation.
//
// Lengths leave this module in POINTS ON PAPER. A page may set /UserUnit, the
// size of one user-space unit in 1/72 inch: its boxes, placed sizes and
// marker positions are multiplied by it here, once. pdf.js applies the same
// factor when it renders (its viewport scale is px per point), so a render
// scale computed from the page size in points is used as it is.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { AnalysisResult, PlacedImage, PageGeom, TacResult, ContentStats, PdfScan } from '../types.ts';
import { scanPdfOffThread } from '../analysisWorker.ts';
import { analyzeTac, type TacRegion } from '../tac.ts';
import { displayMapper, type Box } from './geometry.ts';
import { placedImages } from './placedImages.ts';
import { createPageStore, type RenderedPage } from './pageStore.ts';
import { L, lt, type LText } from '../i18n.ts';

// Everything pdf.js loads at run time is served from this origin
// (scripts/copy-worker.mjs puts it in public/pdfjs/).
const PDFJS_DIR = '/pdfjs/';

// Opens a PDF with pdf.js. The caller owns the returned task: `await
// task.promise` for the document, `task.destroy()` when done with it.
export function openPdf(data: Uint8Array) {
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_DIR + 'pdf.worker.min.mjs';
  const base = new URL(PDFJS_DIR, window.location.href).href;
  return pdfjs.getDocument({
    data,
    // character maps: without them text set in fonts that use a predefined
    // CMap (common for Japanese: 90ms-RKSJ-H, UniJIS-UTF16-H …) is not drawn
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    // JPEG 2000 / JBIG2 decoders and the ICC engine + CMYK profile that turn
    // DeviceCMYK into screen colours
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
    // Pages are drawn on canvases this thread reads back (ink estimate,
    // previews), so they must not be handed to a rendering worker.
    disableWorkerRendering: true,
  });
}

// Pages rendered and measured before the result is shown. The rest follow
// afterwards (see measureAll), so a long document does not keep the user
// waiting for its first result.
export const INITIAL_PAGES = 8;

// Rendered previews are a cache with a pixel budget (a 2200px A4 page is about
// 3.4 megapixels = 14 MiB of canvas, and its ink map can take as much again).
// This holds the first pages of an ordinary document and the pages on screen.
const PREVIEW_PIXEL_BUDGET = 36_000_000;
// one page never takes more than this, whatever its size
const MAX_PAGE_PIXELS = 16_000_000;

export interface PdfAnalysis {
  pageCount: number;
  pages: PageGeom[];
  scan: PdfScan;
  aiArtboard: { wMm: number; hMm: number } | null;
  content: ContentStats;
  images: PlacedImage[];
  tac: TacResult[];
  coverage: NonNullable<AnalysisResult['coverage']>;
  previews: HTMLCanvasElement[];
  renderScale: number;         // px per pt of the first analyzed page
  renderScales: number[];      // per-page px-per-pt (mixed page sizes differ)
  notes: LText[];
  renderPage: (pageIdx: number, scale: number) => Promise<HTMLCanvasElement | null>;
  ensurePage: NonNullable<AnalysisResult['ensurePage']>;
  measurement: NonNullable<AnalysisResult['measurement']>;
  subscribe: NonNullable<AnalysisResult['subscribe']>;
  measureAll: NonNullable<AnalysisResult['measureAll']>;
  pinPages: NonNullable<AnalysisResult['pinPages']>;
  dispose: () => void;
}

function pickBox(list: number[][], pageIdx: number): Box | undefined {
  if (!list.length) return undefined;
  const b = list.length > pageIdx ? list[pageIdx] : list[0];
  return [b[0], b[1], b[2], b[3]];
}

// Render scale (px per pt) for a page: ~2200px on the long edge regardless of
// page size, so small pages (business cards etc.) render at high scale and
// stay sharp when the preview stage displays them large / zoomed — capped at
// 10x for tiny pages, and by a pixel ceiling for very large ones.
export function previewScale(widthPt: number, heightPt: number): number {
  const longEdge = Math.max(widthPt, heightPt, 1);
  const scale = Math.min(10, Math.max(0.5, 2200 / longEdge));
  const area = Math.max(1, widthPt * heightPt);
  return Math.min(scale, Math.sqrt(MAX_PAGE_PIXELS / area));
}

export async function analyzePdf(
  bytes: Uint8Array,
  tacLimit: number,
  onProgress?: (msg: string) => void,
  scanKey?: number,          // see fileKey(): lets the pre-check's scan be reused
): Promise<PdfAnalysis> {
  const notes: LText[] = [];

  onProgress?.(L('Analyzing PDF structure…', 'PDF の構造を解析しています…'));
  const bundle = await scanPdfOffThread(bytes, scanKey);
  const content = bundle.content;
  notes.push(...bundle.notes);

  // merge gradient (shading) endpoint colors — they carry real ink values but
  // never appear as fill operators in the content stream.
  for (const g of bundle.gradientCmyk) {
    content.cmykFills.push({
      c: g.c, m: g.m, y: g.y, k: g.k,
      tac: (g.c + g.m + g.y + g.k) * 100,
      inText: false, page: 0, isFill: true,
    });
  }

  // `bytes` is not needed again, so pdf.js takes the buffer itself (no extra
  // copy of a possibly huge file).
  const task = openPdf(bytes);
  try {
    return await analyzeOpened(task, bundle, content, notes, tacLimit, onProgress);
  } catch (e) {
    // whatever went wrong after the document was opened, its worker-side data
    // must not outlive this call
    task.destroy().catch(() => {});
    throw e;
  }
}

async function analyzeOpened(
  task: ReturnType<typeof openPdf>,
  bundle: Awaited<ReturnType<typeof scanPdfOffThread>>,
  content: ContentStats,
  notes: LText[],
  tacLimit: number,
  onProgress?: (msg: string) => void,
): Promise<PdfAnalysis> {
  const doc = await task.promise;
  const pageCount = doc.numPages;

  const pages: PageGeom[] = [];

  // Boxes per page come from the scanner's walk of the page tree (document
  // order, inheritance resolved). If that walk failed or disagrees with pdf.js
  // about the page count, fall back to boxes in order of appearance.
  const scanned = bundle.pages && bundle.pages.length === pageCount ? bundle.pages : null;
  if (!scanned && pageCount > 1) {
    notes.push(lt(
      'The page structure of this PDF could not be read directly, so trim / bleed boxes and problem locations on pages after the first are a best guess.',
      'この PDF のページ構造を直接読み取れなかったため、2 ページ目以降の仕上がり・塗り足しのボックスと問題箇所の位置は推定です。',
    ));
  }
  const asBox = (b: number[] | undefined): Box | undefined => (b ? [b[0], b[1], b[2], b[3]] : undefined);
  const mappers: ReturnType<typeof displayMapper>[] = [];
  const units: number[] = [];

  // page geometry for every page (cheap — no rendering)
  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const v = page.view as number[]; // crop ∩ media, unrotated
    const view: Box = [v[0], v[1], v[2], v[3]];
    const rot = (((page.rotate ?? 0) % 360) + 360) % 360;
    // points per user-space unit — the factor pdf.js itself renders with
    const uu = typeof page.userUnit === 'number' && page.userUnit > 0 ? page.userUnit : 1;
    units.push(uu);
    const map = displayMapper(rot % 90 === 0 ? rot : 0, view, uu);
    mappers.push(map);
    const sp = scanned?.[p - 1];
    const raw = sp
      ? { media: asBox(sp.media), trim: asBox(sp.trim), bleed: asBox(sp.bleed), crop: asBox(sp.crop), art: asBox(sp.art) }
      : {
        media: pickBox(bundle.boxes.media, p - 1), trim: pickBox(bundle.boxes.trim, p - 1),
        bleed: pickBox(bundle.boxes.bleed, p - 1), crop: pickBox(bundle.boxes.crop, p - 1),
        art: pickBox(bundle.boxes.art, p - 1),
      };
    const turn = (b: Box | undefined) => (b ? map.box(b) : undefined);
    pages.push({
      page: p,
      rotate: rot,
      userUnit: uu !== 1 ? uu : undefined,
      viewBoxPt: map.viewBox,
      mediaBoxPt: map.box(raw.media ?? view),
      trimBoxPt: turn(raw.trim),
      bleedBoxPt: turn(raw.bleed),
      cropBoxPt: turn(raw.crop),
      artBoxPt: turn(raw.art),
      widthPt: map.viewBox[2] - map.viewBox[0],
      heightPt: map.viewBox[3] - map.viewBox[1],
    });
  }

  // problem locations found by the content scan: turn those on rotated pages
  // (and bring them from user-space units to points)
  for (const m of content.markers) {
    const map = mappers[m.page - 1];
    if (map) m.rectPt = map.rect(m.rectPt);
  }
  for (const c of content.cmykFills) {
    const map = c.rectPt ? mappers[c.page - 1] : undefined;
    if (map && c.rectPt) c.rectPt = map.rect(c.rectPt);
    for (const s of c.more ?? []) {
      const m2 = mappers[s.page - 1];
      if (m2) s.rectPt = m2.rect(s.rectPt);
    }
  }

  // Render + pixel-analyze one page: preview canvas, TAC heat, effective DPI
  // of placed images. Nothing is stored here — the page store commits the
  // returned preview and measurement together.
  const renderAnalyzePage = async (p: number): Promise<RenderedPage<HTMLCanvasElement>> => {
    const page = await doc.getPage(p);
    const geom = pages[p - 1];

    const scale = previewScale(geom.widthPt, geom.heightPt);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // canvas: null = draw with exactly this context (it was created with
    // willReadFrequently for the pixel read-back below)
    await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;

    // ---- effective DPI of placed images via operator list ----
    // A page whose image list cannot be read is still shown, but it is
    // recorded as such: "no images found" would be a false statement.
    let pageImages: PlacedImage[] = [];
    let imagesKnown = true;
    let unresolved = 0;
    try {
      const ops = await page.getOperatorList();
      const found = placedImages(ops, pdfjs.OPS, (id) => {
        const obj = page.objs.has(id) ? page.objs.get(id) : null;
        return obj ? { width: obj.width, height: obj.height } : null;
      }, { page: p, unit: units[p - 1], toDisplay: mappers[p - 1].rect });
      pageImages = found.images;
      unresolved = found.unresolved;
    } catch {
      imagesKnown = false;
      pageImages = [];
    }

    // ---- estimated TAC of the raster areas ----
    // Only where placed images are: vector fills and text are judged exactly
    // from their CMYK operators, and the RGB rendering cannot tell K100 text
    // from a 4-colour black. Stencil masks are vector-coloured, so they are
    // left out too.
    const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
    const regions: TacRegion[] = pageImages
      .filter((im) => im.rectPt && !im.mask)
      .map((im) => ({
        x: (im.rectPt!.x - vb[0]) * scale,
        y: canvas.height - (im.rectPt!.y + im.rectPt!.h - vb[1]) * scale,
        w: im.rectPt!.w * scale,
        h: im.rectPt!.h * scale,
      }));
    return {
      canvas, scale,
      pixels: canvas.width * canvas.height,
      images: pageImages, imagesKnown, unresolved,
      tac: imagesKnown ? analyzeTac(canvas, p, tacLimit, regions) : null,
    };
  };

  const store = createPageStore<HTMLCanvasElement>({
    pageCount,
    render: renderAnalyzePage,
    // a canvas keeps its pixels until collected; shrinking it frees them now
    release: (c) => { c.width = 0; c.height = 0; },
    pixelBudget: PREVIEW_PIXEL_BUDGET,
    // let input and painting in between the pages of a long document
    pause: () => new Promise((resolve) => setTimeout(resolve, 0)),
  });

  const initial = Math.min(pageCount, INITIAL_PAGES);
  let rendered = 0;
  for (let p = 1; p <= initial; p++) {
    onProgress?.(L(`Rendering page ${p}/${initial}…`, `ページを描画しています ${p}/${initial}…`));
    if (await store.ensure(p - 1)) rendered++;
  }
  // nothing could be drawn at all: the file is unusable here, say so now
  // (single failed pages are carried in the result instead)
  if (initial > 0 && rendered === 0) {
    throw new Error(L('None of the pages could be rendered.', 'どのページも描画できませんでした。'));
  }

  // keep `doc` alive so the 2D view can re-render the current page at higher
  // resolution on deep zoom (avoids upscaling a fixed bitmap = jagged/blurry).
  // `scale` is px per point; pdf.js multiplies in the page's UserUnit itself.
  const renderPage = async (pageIdx: number, scale: number): Promise<HTMLCanvasElement | null> => {
    if (pageIdx < 0 || pageIdx >= pageCount) return null;
    try {
      const page = await doc.getPage(pageIdx + 1);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;
      return canvas;
    } catch {
      return null;
    }
  };
  const dispose = () => {
    store.dispose();
    task.destroy().catch(() => {});
  };

  const first = store.snapshot();
  return {
    pageCount, pages,
    scan: bundle.scan,
    aiArtboard: bundle.aiArtboard,
    content,
    images: first.images, tac: first.tac, coverage: first.coverage,
    previews: store.previews,
    renderScale: store.scales[0] ?? 1, renderScales: store.scales, notes,
    renderPage,
    ensurePage: store.ensure,
    measurement: store.snapshot,
    subscribe: store.subscribe,
    measureAll: store.measureAll,
    pinPages: store.pin,
    dispose,
  };
}
