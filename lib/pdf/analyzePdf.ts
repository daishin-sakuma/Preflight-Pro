// PDF analysis orchestration using pdf.js:
//  - byte-level scan + content-stream interpretation run in a Web Worker
//    (lib/analysisWorker.ts) so the UI stays responsive
//  - renders page previews (also used for pixel TAC analysis)
//  - walks the operator list to compute effective DPI of every placed image
//    (tracking the CTM through save/restore/transform/form-xobjects)
//  - pages beyond the initial analysis window render on demand (ensurePage)
//
// Geometry leaves this module in DISPLAY space: pdf.js renders a page turned
// by its /Rotate, so the page boxes, image rects and problem markers of a
// rotated page are turned the same way here, once. Everything downstream
// (overlays, trim crop, 3D texture) then lines up with the rendered canvas
// without knowing about rotation.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PlacedImage, PageGeom, TacResult, ContentStats, PdfScan } from '../types.ts';
import { MM_PER_PT } from '../types.ts';
import { scanPdfOffThread } from '../analysisWorker.ts';
import { analyzeTac, type TacRegion } from '../tac.ts';
import { displayMapper, type Box } from './geometry.ts';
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

type Mat = [number, number, number, number, number, number];
const IDENT: Mat = [1, 0, 0, 1, 0, 0];
function mul(m: Mat, n: Mat): Mat {
  // returns m applied then n (n ∘ m), PDF convention: cm concatenates left
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

export interface PdfAnalysis {
  pageCount: number;
  pages: PageGeom[];
  scan: PdfScan;
  aiArtboard: { wMm: number; hMm: number } | null;
  content: ContentStats;
  images: PlacedImage[];
  tac: TacResult[];
  previews: HTMLCanvasElement[];
  renderScale: number;         // px per pt of the first analyzed page
  renderScales: number[];      // per-page px-per-pt (mixed page sizes differ)
  notes: LText[];
  renderPage: (pageIdx: number, scale: number) => Promise<HTMLCanvasElement | null>;
  ensurePage: (pageIdx: number) => Promise<boolean>;
  dispose: () => void;
}

function pickBox(list: number[][], pageIdx: number): Box | undefined {
  if (!list.length) return undefined;
  const b = list.length > pageIdx ? list[pageIdx] : list[0];
  return [b[0], b[1], b[2], b[3]];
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
  const doc = await task.promise;
  const pageCount = doc.numPages;

  const pages: PageGeom[] = [];
  const images: PlacedImage[] = [];
  const tac: TacResult[] = [];
  const previews: HTMLCanvasElement[] = [];
  const renderScales: number[] = [];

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

  // page geometry for every page (cheap — no rendering)
  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const v = page.view as number[]; // crop ∩ media, unrotated
    const view: Box = [v[0], v[1], v[2], v[3]];
    const rot = (((page.rotate ?? 0) % 360) + 360) % 360;
    const map = displayMapper(rot % 90 === 0 ? rot : 0, view);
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
  // of placed images. Used for the initial window and for on-demand pages.
  const renderAnalyzePage = async (p: number) => {
    const page = await doc.getPage(p);
    const geom = pages[p - 1];

    // Target ~2200px on the long edge regardless of page size, so small pages
    // (business cards etc.) render at high scale and stay sharp when the
    // preview stage displays them large / zoomed. Cap at 10x for tiny pages.
    const longEdge = Math.max(geom.widthPt, geom.heightPt);
    const scale = Math.min(10, Math.max(0.5, 2200 / longEdge));
    renderScales[p - 1] = scale;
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
    previews[p - 1] = canvas;

    // ---- effective DPI of placed images via operator list ----
    const pageImages: PlacedImage[] = [];
    let imagesKnown = true;
    try {
      const ops = await page.getOperatorList();
      let ctm: Mat = IDENT;
      const stack: Mat[] = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        const args = ops.argsArray[i];
        switch (fn) {
          case pdfjs.OPS.save: stack.push(ctm); break;
          case pdfjs.OPS.restore: ctm = stack.pop() ?? IDENT; break;
          case pdfjs.OPS.transform:
            ctm = mul(args as Mat, ctm);
            break;
          case pdfjs.OPS.paintFormXObjectBegin: {
            stack.push(ctm);
            const m = (args?.[0] ?? null) as Mat | null;
            if (m) ctm = mul(m, ctm);
            break;
          }
          case pdfjs.OPS.paintFormXObjectEnd:
            ctm = stack.pop() ?? IDENT;
            break;
          case pdfjs.OPS.paintImageXObject:
          case pdfjs.OPS.paintInlineImageXObject:
          case pdfjs.OPS.paintImageMaskXObject: {
            let pw = 0, ph = 0;
            if (fn === pdfjs.OPS.paintImageXObject) {
              const id = args[0] as string;
              try {
                const obj: any = page.objs.has(id) ? page.objs.get(id) : null;
                if (obj) { pw = obj.width; ph = obj.height; }
              } catch { /* unresolved */ }
              if (!pw && typeof args[1] === 'number') { pw = args[1]; ph = args[2]; }
            } else {
              const obj: any = args[0];
              if (obj) { pw = obj.width ?? 0; ph = obj.height ?? 0; }
            }
            if (!pw || !ph) break;
            // image unit square -> page space
            const wPt = Math.hypot(ctm[0], ctm[1]);
            const hPt = Math.hypot(ctm[2], ctm[3]);
            if (wPt < 1 || hPt < 1) break;
            const dpiX = pw / (wPt / 72);
            const dpiY = ph / (hPt / 72);
            const xs = [ctm[4], ctm[0] + ctm[4], ctm[2] + ctm[4], ctm[0] + ctm[2] + ctm[4]];
            const ys = [ctm[5], ctm[1] + ctm[5], ctm[3] + ctm[5], ctm[1] + ctm[3] + ctm[5]];
            pageImages.push({
              page: p,
              pxWidth: pw,
              pxHeight: ph,
              printWidthMm: wPt * MM_PER_PT,
              printHeightMm: hPt * MM_PER_PT,
              effectiveDpi: Math.round(Math.min(dpiX, dpiY)),
              rectPt: mappers[p - 1].rect({
                x: Math.min(...xs), y: Math.min(...ys),
                w: Math.max(...xs) - Math.min(...xs),
                h: Math.max(...ys) - Math.min(...ys),
              }),
              mask: fn === pdfjs.OPS.paintImageMaskXObject || undefined,
            });
            break;
          }
          default: break;
        }
      }
    } catch (e) {
      imagesKnown = false;
      const why = String(e).slice(0, 80);
      notes.push(lt(`Skipped image analysis on page ${p} (${why})`, `${p} ページ目の画像解析をスキップしました (${why})`));
    }
    images.push(...pageImages);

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
    if (imagesKnown) tac.push(analyzeTac(canvas, p, tacLimit, regions));
  };

  const maxAnalyzePages = Math.min(pageCount, 8);
  if (pageCount > maxAnalyzePages) {
    notes.push(lt(
      `Many pages: image resolution and estimated ink coverage are measured on the first ${maxAnalyzePages} pages up front. ` +
      'Later pages are measured when you open them in the preview, and their results are added to the findings at that point. ' +
      'Color mode, overprint, fonts, bleed and line widths already cover every page.',
      `ページ数が多いため、画像解像度とインキ量の推定は最初の ${maxAnalyzePages} ページを先に測定しています。` +
      '以降のページはプレビューで開いた時点で測定し、その結果を判定に加えます。' +
      'カラーモード・オーバープリント・フォント・塗り足し・線幅は、すでに全ページが対象です。',
    ));
  }
  for (let p = 1; p <= maxAnalyzePages; p++) {
    onProgress?.(L(`Rendering page ${p}/${maxAnalyzePages}…`, `ページを描画しています ${p}/${maxAnalyzePages}…`));
    await renderAnalyzePage(p);
  }

  // On-demand rendering for pages beyond the initial window (deduped).
  const pendingPages = new Map<number, Promise<boolean>>();
  const ensurePage = (pageIdx: number): Promise<boolean> => {
    const p = pageIdx + 1;
    if (p < 1 || p > pageCount) return Promise.resolve(false);
    if (previews[p - 1]) return Promise.resolve(true);
    let job = pendingPages.get(p);
    if (!job) {
      job = renderAnalyzePage(p)
        .then(() => true)
        .catch(() => false)
        .finally(() => { pendingPages.delete(p); });
      pendingPages.set(p, job);
    }
    return job;
  };

  // keep `doc` alive so the 2D view can re-render the current page at higher
  // resolution on deep zoom (avoids upscaling a fixed bitmap = jagged/blurry).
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
  const dispose = () => { task.destroy().catch(() => {}); };

  return {
    pageCount, pages,
    scan: bundle.scan,
    aiArtboard: bundle.aiArtboard,
    content, images, tac, previews,
    renderScale: renderScales[0] ?? 1, renderScales, notes,
    renderPage, ensurePage, dispose,
  };
}
