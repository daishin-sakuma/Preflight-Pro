// Entry point: dispatches a submitted file (PDF / AI / JPEG / PNG) to the
// appropriate analyzer and assembles the final AnalysisResult with findings.

import type { AnalysisResult, Marker, Settings } from './types.ts';
import { MAX_FILE_BYTES, isLowRes, realDpi } from './types.ts';
import { analyzePdf } from './pdf/analyzePdf.ts';
import { fileKey } from './analysisWorker.ts';
import { L, LocalizedError, lt, type LText } from './i18n.ts';
import { analyzeJpeg, analyzePng, sniffImage } from './imageAnalyzer.ts';
import { analyzeTac } from './tac.ts';
import { runChecks } from './checks.ts';
import { paperSizeMm } from './presets.ts';

// Locatable problem spots for the 2D preview: the ones the content scan found,
// plus those that depend on a setting (ink limit, required resolution) and are
// therefore resolved here.
export function buildMarkers(a: Pick<AnalysisResult, 'content' | 'images'>, settings: Settings): Marker[] {
  const fills = a.content?.cmykFills ?? [];
  // every page a colour was located on (its first appearance + further pages)
  const spots = (c: (typeof fills)[number]) => [
    ...(c.rectPt ? [{ page: c.page || 1, rectPt: c.rectPt }] : []),
    ...(c.more ?? []),
  ];
  const colourMarkers = (kind: Marker['kind'], pick: (c: (typeof fills)[number]) => boolean, label: (c: (typeof fills)[number]) => string | LText): Marker[] =>
    fills.filter(pick).flatMap((c) => spots(c).map((s) => ({ kind, page: s.page, rectPt: s.rectPt, label: label(c) })));
  return [
    ...(a.content?.markers ?? []),
    // TAC-over vector colours
    ...colourMarkers('tac', (c) => c.tac > settings.tacLimit + 0.5, (c) => `${Math.round(c.tac)}%`),
    // 4-color solid fills (C100 M100 Y100 K100 / registration-like)
    ...colourMarkers('four-color', (c) => c.c >= 0.99 && c.m >= 0.99 && c.y >= 0.99 && c.k >= 0.99, () => lt('4C solid', '4色ベタ')),
    // dense 3-color fills (90%+ in all of C, M, Y, still within the TAC limit)
    ...colourMarkers('three-color',
      (c) => c.tac <= settings.tacLimit && [c.c, c.m, c.y].filter((v) => v >= 0.9).length >= 3, () => '3C'),
    // low-resolution placed images (same rule as the finding and the overlay)
    ...a.images
      .filter((im) => im.rectPt && isLowRes(im, settings))
      .map((im) => ({
        kind: 'lowres' as const,
        page: im.page || 1,
        rectPt: im.rectPt!,
        label: `${realDpi(im, settings)}dpi`,
      })),
  ];
}

// (Re)derive markers and findings from the raw analysis data. Also called
// whenever a further page of a PDF has been measured (or failed): the current
// per-page measurement is taken in one piece, so the images, the ink estimate
// and the count of pages still unmeasured always belong together.
export function evaluate(result: AnalysisResult, settings: Settings): AnalysisResult {
  const base: AnalysisResult = { ...result, ...result.measurement?.() };
  const next: AnalysisResult = { ...base, markers: buildMarkers(base, settings) };
  next.findings = runChecks(next, settings);
  return next;
}

export async function analyzeFile(
  file: File,
  settings: Settings,
  onProgress?: (msg: string) => void,
): Promise<AnalysisResult> {
  // refuse before reading: loading a multi-GB file into memory just to reject
  // it afterwards can take the tab down
  if (file.size > MAX_FILE_BYTES) {
    const mb = Math.round(file.size / 1024 / 1024), max = Math.round(MAX_FILE_BYTES / 1024 / 1024);
    throw new LocalizedError(lt(
      `This file is ${mb.toLocaleString('en-US')}MB, which is larger than the browser can analyze (limit about ${max}MB). Split the file, or export it with image compression enabled.`,
      `このファイルは ${mb.toLocaleString('ja-JP')}MB あり、ブラウザで解析できる大きさ (約 ${max}MB) を超えています。ファイルを分割するか、画像を圧縮して書き出してください。`,
    ));
  }
  let buf: Uint8Array;
  try {
    buf = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new LocalizedError(lt(
      'The browser could not read this file into memory. Close other tabs and try again, or reduce the file size.',
      'ブラウザがこのファイルをメモリに読み込めませんでした。ほかのタブを閉じて再度お試しいただくか、ファイルサイズを小さくしてください。',
    ));
  }
  const name = file.name.toLowerCase();

  const isPdfLike = buf.length > 4 &&
    String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) === '%PDF';

  if (name.endsWith('.ai') && !isPdfLike) {
    throw new LocalizedError(lt(
      'This Illustrator file was not saved in a PDF-compatible format. ' +
      'Re-save with “Create PDF Compatible File” enabled, or export as PDF.',
      'この Illustrator ファイルは PDF 互換形式で保存されていません。' +
      '「PDF 互換ファイルを作成」を有効にして保存し直すか、PDF として書き出してください。',
    ));
  }

  if (isPdfLike) {
    onProgress?.(L('Loading PDF…', 'PDF を読み込んでいます…'));
    const r = await analyzePdf(buf, settings.tacLimit, onProgress, fileKey(file));
    const result: AnalysisResult = {
      kind: 'pdf',
      fileName: file.name,
      fileSize: file.size,
      pageCount: r.pageCount,
      pages: r.pages,
      scan: r.scan,
      content: r.content,
      images: r.images,
      tac: r.tac,
      coverage: r.coverage,
      previews: r.previews,
      renderScale: r.renderScale,
      renderScales: r.renderScales,
      aiArtboardMm: r.aiArtboard ?? undefined,
      findings: [],
      notes: r.notes,
      renderPage: r.renderPage,
      ensurePage: r.ensurePage,
      measurement: r.measurement,
      subscribe: r.subscribe,
      measureAll: r.measureAll,
      pinPages: r.pinPages,
      dispose: r.dispose,
      markers: [],
    };
    if (name.endsWith('.ai')) {
      result.notes.push(lt('Analyzed the Illustrator (.ai) file as PDF-compatible data.', 'Illustrator (.ai) ファイルを PDF 互換データとして解析しました。'));
    }
    return evaluate(result, settings);
  }

  const kind = sniffImage(buf);
  if (!kind) {
    throw new LocalizedError(lt(
      'Unsupported file format. Please submit PDF / AI (PDF-compatible) / JPEG / PNG.',
      '対応していないファイル形式です。PDF / AI (PDF 互換) / JPEG / PNG のいずれかを指定してください。',
    ));
  }

  onProgress?.(L('Analyzing image…', '画像を解析しています…'));
  const info = kind === 'png' ? analyzePng(buf) : analyzeJpeg(buf);
  if (!(info.width > 0) || !(info.height > 0)) {
    throw new LocalizedError(lt(
      'Could not read the image dimensions — the file looks truncated or damaged. Re-export it and try again.',
      '画像の寸法を読み取れませんでした。ファイルが途中で切れているか、破損している可能性があります。書き出し直してから再度お試しください。',
    ));
  }

  // Decode a small preview, pushed as close to the real browser limits as we can:
  //  - CMYK JPEGs can't be decoded by the browser itself → wrap the JPEG in a
  //    one-page PDF (DCTDecode passthrough) and let pdf.js decode it instead.
  //  - Everything else is attempted via resize-on-decode (createImageBitmap with
  //    resizeWidth/Height). For JPEG this uses DCT down-scaling, so even ~500 MP
  //    files decode straight to a small bitmap without hitting GPU-texture /
  //    canvas-area limits or exhausting memory.
  //  - PNG must fully decompress to RGBA, so it's bounded by memory (~1 GB RGBA
  //    ≈ 260 MP); above that we skip to avoid crashing the tab.
  const isCmyk = info.colorSpace === 'cmyk';
  const area = (info.width || 0) * (info.height || 0);
  const pngTooLarge = kind === 'png' && area > 260_000_000;

  const decodePreview = async (): Promise<HTMLCanvasElement | null> => {
    const maxEdge = 2400;
    const w = info.width || 0, h = info.height || 0;
    const long = Math.max(w, h);
    const sc = long > 0 ? Math.min(1, maxEdge / long) : 1;
    const rw = w > 0 ? Math.max(1, Math.round(w * sc)) : 0;
    const rh = h > 0 ? Math.max(1, Math.round(h * sc)) : 0;
    const blob = new Blob([buf.buffer as ArrayBuffer]);
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = (rw && rh && (rw < w || rh < h))
        ? await createImageBitmap(blob, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'high' })
        : await createImageBitmap(blob);
    } catch {
      // browser rejected the resize options — try a plain full-size decode
      try { bitmap = await createImageBitmap(blob); } catch { return null; }
    }
    try {
      const tw = rw || bitmap.width, th = rh || bitmap.height;
      const c = document.createElement('canvas');
      c.width = tw; c.height = th;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      // The file says it can be transparent (alpha channel / tRNS): look at
      // the decoded pixels before the white backdrop goes in, so an alpha
      // channel that is opaque everywhere is not reported as transparency.
      if (info.hasAlpha) {
        try {
          ctx.clearRect(0, 0, tw, th);
          ctx.drawImage(bitmap, 0, 0, tw, th);
          const px = ctx.getImageData(0, 0, tw, th).data;
          let used = false;
          for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { used = true; break; }
          info.alphaUsed = used;
          ctx.clearRect(0, 0, tw, th);
        } catch { /* left undetermined */ }
      }
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(bitmap, 0, 0, tw, th); // downscales if the bitmap is full-size
      bitmap.close();
      return c;
    } catch {
      try { bitmap.close(); } catch { /* noop */ }
      return null;
    }
  };

  // CMYK JPEG: browsers can't decode these, but pdf.js can — wrap the JPEG
  // bytes (unmodified) in a minimal one-page PDF and render that. Adobe CMYK
  // JPEGs store inverted samples, signalled by the APP14 marker → /Decode.
  const decodeCmykJpeg = async (): Promise<HTMLCanvasElement | null> => {
    try {
      const [{ buildImagePdf }, { openPdf }] = await Promise.all([
        import('./minipdf.ts'),
        import('./pdf/analyzePdf.ts'),
      ]);
      const w = info.width || 1, h = info.height || 1;
      const long = Math.max(w, h);
      const fit = Math.min(1, 14000 / long); // stay under the 14400pt PDF page cap
      const pdf = buildImagePdf([{
        data: buf, filter: 'DCTDecode',
        pxW: w, pxH: h, wPt: w * fit, hPt: h * fit,
        colorSpace: 'DeviceCMYK',
        invertDecode: !!info.hasAdobeMarker,
      }]);
      const task = openPdf(pdf);
      try {
        const doc = await task.promise;
        const page = await doc.getPage(1);
        const targetLong = Math.min(2400, long);
        const viewport = page.getViewport({ scale: targetLong / (long * fit) });
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(viewport.width));
        c.height = Math.max(1, Math.ceil(viewport.height));
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;
        return c;
      } finally {
        task.destroy().catch(() => {});
      }
    } catch {
      return null;
    }
  };

  let rawImg: HTMLCanvasElement | null = null;
  if (isCmyk) {
    onProgress?.(L('Decoding CMYK JPEG…', 'CMYK JPEG をデコードしています…'));
    rawImg = await decodeCmykJpeg();
  } else if (!pngTooLarge) {
    rawImg = await decodePreview();
  }

  let previewUnavailable: LText | undefined;
  if (!rawImg) {
    const has = !!(info.width && info.height);
    const mp = Math.round(area / 1e6);
    const px = has ? `${info.width.toLocaleString('en-US')}×${info.height.toLocaleString('en-US')}px, ~${mp} megapixels` : '';
    const pxJa = has ? `${info.width.toLocaleString('ja-JP')}×${info.height.toLocaleString('ja-JP')}px、約 ${mp} メガピクセル` : '';
    let reason: LText;
    if (isCmyk) reason = lt('it is a CMYK JPEG this browser could not decode (even via the PDF decode path)', 'このブラウザではデコードできない CMYK JPEG である (PDF 経由のデコードも失敗)');
    else if (pngTooLarge) reason = lt(`it is a very large PNG (${px}) — beyond the memory a browser can use to decompress a PNG`, `非常に大きな PNG (${pxJa}) で、ブラウザが PNG の展開に使えるメモリを超えている`);
    else if (px) reason = lt(`the browser could not decode it at this size (${px}) — beyond this browser/GPU's limit`, `このサイズ (${pxJa}) はブラウザ / GPU の上限を超えており、デコードできなかった`);
    else reason = lt('the browser could not decode it', 'ブラウザがデコードできなかった');
    previewUnavailable = lt(
      `The visual preview and ink-coverage (TAC) estimate were skipped because ${reason.en}. Size, resolution and color checks below were still run from the file's metadata.`,
      `${reason.ja}ため、プレビューとインキ量 (TAC) の推定は行っていません。サイズ・解像度・カラーのチェックは、ファイルのメタデータをもとに実行しています。`,
    );
  }

  // page geometry: one page at the ordered size + bleed (reflects size/orientation)
  const paper = paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape);
  const wPt = (paper.wMm + settings.bleedMm * 2) * (72 / 25.4);
  const hPt = (paper.hMm + settings.bleedMm * 2) * (72 / 25.4);
  const trim: [number, number, number, number] = [
    settings.bleedMm * (72 / 25.4), settings.bleedMm * (72 / 25.4),
    wPt - settings.bleedMm * (72 / 25.4), hPt - settings.bleedMm * (72 / 25.4),
  ];

  // Compose the artwork onto an ordered-size (bleed) canvas, preserving the
  // image's own aspect (contain, centered on white). This makes the preview
  // reflect the chosen size/orientation while never stretching the artwork; a
  // letterbox appears when the image aspect differs from the order (flagged by
  // the aspect-ratio check). When rotating the image 90° fits the ordered
  // orientation better (e.g. a landscape photo on a portrait order), it is
  // composited rotated — matching how the resolution check judges it.
  let canvas: HTMLCanvasElement | null = null;
  if (rawImg) {
    const LONG = 2400;
    const pageAspect = wPt / hPt;
    const cw = pageAspect >= 1 ? LONG : Math.max(1, Math.round(LONG * pageAspect));
    const ch = pageAspect >= 1 ? Math.max(1, Math.round(LONG / pageAspect)) : LONG;
    const page = document.createElement('canvas');
    page.width = cw; page.height = ch;
    const pctx = page.getContext('2d', { willReadFrequently: true })!;
    pctx.fillStyle = '#fff';
    pctx.fillRect(0, 0, cw, ch);
    const fitSc = (iw: number, ih: number) => Math.min(cw / iw, ch / ih); // contain
    const rotate = fitSc(rawImg.height, rawImg.width) > fitSc(rawImg.width, rawImg.height);
    pctx.imageSmoothingEnabled = true; pctx.imageSmoothingQuality = 'high';
    if (rotate) {
      const sc = fitSc(rawImg.height, rawImg.width);
      const dw = rawImg.width * sc, dh = rawImg.height * sc; // pre-rotation size
      pctx.save();
      pctx.translate(cw / 2, ch / 2);
      pctx.rotate(Math.PI / 2);
      pctx.drawImage(rawImg, -dw / 2, -dh / 2, dw, dh);
      pctx.restore();
    } else {
      const sc = fitSc(rawImg.width, rawImg.height);
      const dw = rawImg.width * sc, dh = rawImg.height * sc;
      pctx.drawImage(rawImg, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    }
    canvas = page;
  }

  onProgress?.(L('Estimating ink coverage…', 'インキ量を推定しています…'));
  const tac = canvas ? [analyzeTac(canvas, 1, settings.tacLimit)] : [];

  const result: AnalysisResult = {
    kind: 'image',
    fileName: file.name,
    fileSize: file.size,
    pageCount: 1,
    pages: [{
      page: 1,
      mediaBoxPt: [0, 0, wPt, hPt],
      trimBoxPt: trim,
      widthPt: wPt,
      heightPt: hPt,
    }],
    images: [],
    tac,
    imageInfo: info,
    previews: canvas ? [canvas] : [],
    renderScale: canvas ? canvas.width / wPt : 1,
    previewUnavailable,
    findings: [],
    notes: [],
    markers: [],
  };
  result.findings = runChecks(result, settings);
  return result;
}
