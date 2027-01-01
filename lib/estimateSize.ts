// Pre-check ("精査") of an uploaded file before the full analysis runs:
// estimates the finished size AND extracts quick facts (measured bleed, page
// count, colour tendency, fonts, encryption, image metadata) for the confirm
// screen. Fast because nothing is rendered — only byte-level scanning.
//   Size: PDF/AI TrimBox (best) → MediaBox minus standard bleed → MediaBox
//         Images: pixel dimensions ÷ embedded DPI (JFIF / pHYs)

import { scanBundle, type ScanBundle } from './pdf/scanBundle.ts';
import { analyzeJpeg, analyzePng, sniffImage } from './imageAnalyzer.ts';
import { PAPER_PRESETS } from './presets.ts';
import { MM_PER_PT } from './types.ts';
import { lt, type LText } from './i18n.ts';

export interface SizeEstimate {
  wMm: number;              // finished-size estimate (portrait/landscape as-is)
  hMm: number;
  presetId: string | null;  // matching preset (null -> custom)
  landscape: boolean;
  sourceLabel: LText;       // how it was derived (shown to the user)
}

export interface PrecheckInfo {
  kind: 'pdf' | 'image';
  size: SizeEstimate | null;
  pageCount: number | null;
  hasTrimBox: boolean;
  bleedMm: number | null;          // measured trim→page-edge distance (min side)
  colorHint: 'cmyk' | 'rgb-mixed' | 'gray' | 'unknown';
  encrypted: boolean;
  pdfVersion: string | null;
  fontsNotEmbedded: number;
  spotColors: number;
  image?: {
    format: 'png' | 'jpeg';
    width: number;
    height: number;
    dpi: number | null;
    dpiXY?: { x: number; y: number };  // stated per axis when they differ
    colorSpace: string;
    hasAlpha: boolean;
  };
}

const TOL_MM = 1.5;
const r1 = (v: number) => Math.round(v * 10) / 10;

function matchPreset(w: number, h: number): { presetId: string; landscape: boolean } | null {
  for (const p of PAPER_PRESETS) {
    if (p.id === 'custom') continue;
    // match the preset in either orientation; the flag is the file's absolute
    // orientation (wide = landscape), matching paperSizeMm's normalisation.
    const direct = Math.abs(w - p.wMm) <= TOL_MM && Math.abs(h - p.hMm) <= TOL_MM;
    const swapped = Math.abs(w - p.hMm) <= TOL_MM && Math.abs(h - p.wMm) <= TOL_MM;
    if (direct || swapped) {
      return { presetId: p.id, landscape: w > h };
    }
  }
  return null;
}

function sizeFromBoxes(
  trim: number[] | undefined, media: number[] | undefined, bleedMm: number,
): SizeEstimate | null {
  if (trim) {
    const w = r1((trim[2] - trim[0]) * MM_PER_PT);
    const h = r1((trim[3] - trim[1]) * MM_PER_PT);
    const m = matchPreset(w, h);
    return {
      wMm: w, hMm: h,
      presetId: m?.presetId ?? null, landscape: m?.landscape ?? false,
      sourceLabel: lt('From TrimBox (trim line)', 'TrimBox (仕上がり線) から'),
    };
  }
  if (media) {
    const mw = (media[2] - media[0]) * MM_PER_PT;
    const mh = (media[3] - media[1]) * MM_PER_PT;
    const bw = r1(mw - bleedMm * 2), bh = r1(mh - bleedMm * 2);
    const mBleed = matchPreset(bw, bh);
    if (mBleed) {
      return { wMm: bw, hMm: bh, ...mBleed, sourceLabel: lt(`Page size − ${bleedMm}mm bleed ×2`, `ページサイズ − 塗り足し${bleedMm}mm×2`) };
    }
    const pw = r1(mw), ph = r1(mh);
    const mPlain = matchPreset(pw, ph);
    if (mPlain) {
      return { wMm: pw, hMm: ph, ...mPlain, sourceLabel: lt('From page size (bleed may be missing)', 'ページサイズから (塗り足しがない可能性があります)') };
    }
    return {
      wMm: bw, hMm: bh, presetId: null, landscape: false,
      sourceLabel: lt(`Page size − ${bleedMm}mm bleed ×2`, `ページサイズ − 塗り足し${bleedMm}mm×2`),
    };
  }
  return null;
}

// `onScan` receives the structural scan of a PDF. The full check needs exactly
// the same scan, so the caller can keep it and not scan the file a second time.
export function precheckFile(bytes: Uint8Array, bleedMm = 3, onScan?: (b: ScanBundle) => void): PrecheckInfo | null {
  const isPdf = bytes.length > 4 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === '%PDF';

  if (isPdf) {
    if (bytes.length > 120 * 1024 * 1024) return null; // keep the confirm step snappy
    try {
      const raw = scanBundle(bytes);
      onScan?.(raw);
      // first page of the document (page-tree order); when the tree could not
      // be walked, the first boxes that appear in the file
      const first = raw.pages?.[0];
      const trim = first ? first.trim : raw.boxes.trim[0];
      const media = first ? first.media : raw.boxes.media[0];
      const bleedBox = first ? first.bleed : raw.boxes.bleed[0];
      const cropBox = first ? first.crop : raw.boxes.crop[0];
      const artBox = first ? first.art : raw.boxes.art[0];

      // boxes are in user-space units; one unit is /UserUnit points on paper
      const uu = first?.userUnit ?? 1;
      const pt = (b: number[] | undefined) => (b && uu !== 1 ? b.map((v) => v * uu) : b);
      let size = sizeFromBoxes(pt(trim), pt(media), bleedMm);
      // Large-format recovery: PDF pages are capped at 14400pt (5080mm); when a
      // box hits that ceiling, Illustrator's true artboard size (from XMP) is the
      // real finished size, so prefer it over the clamped box.
      const PDF_MAX_PT = 14400;
      const clamped = ([trim, media, bleedBox, cropBox, artBox] as (number[] | undefined)[])
        .some((b) => !!b && (b[2] >= PDF_MAX_PT - 1 || b[3] >= PDF_MAX_PT - 1));
      if (clamped && raw.aiArtboard &&
          (size == null || raw.aiArtboard.wMm > size.wMm + 1 || raw.aiArtboard.hMm > size.hMm + 1)) {
        const w = r1(raw.aiArtboard.wMm), h = r1(raw.aiArtboard.hMm);
        const m = matchPreset(w, h);
        size = {
          wMm: w, hMm: h,
          presetId: m?.presetId ?? null, landscape: m?.landscape ?? (w > h),
          sourceLabel: lt('From Illustrator artboard (PDF page capped at 5,080mm)', 'Illustrator のアートボードから (PDF のページは 5,080mm が上限)'),
        };
      }

      // measured bleed: min distance from trim to the outer box on any side
      let measuredBleed: number | null = null;
      const outer = bleedBox ?? media;
      if (trim && outer) {
        measuredBleed = r1(Math.max(0, Math.min(
          trim[0] - outer[0], outer[2] - trim[2],
          trim[1] - outer[1], outer[3] - trim[3],
        ) * uu * MM_PER_PT));
      }

      const pageCount = raw.pages?.length ?? null;

      // colour tendency (operator-level, no rendering)
      const content = raw.content;
      const rgb = content.rgbOps > 0 || (content.rgbImages ?? 0) > 0 || raw.scan.hasDeviceRGB || raw.scan.hasCalRGB;
      const cmyk = content.cmykFills.length > 0 || raw.scan.hasDeviceCMYK || raw.scan.iccCmykLikely;
      const colorHint: PrecheckInfo['colorHint'] =
        rgb ? 'rgb-mixed' : cmyk ? 'cmyk' : content.grayOps > 0 ? 'gray' : 'unknown';

      return {
        kind: 'pdf',
        size,
        pageCount,
        hasTrimBox: !!trim,
        bleedMm: measuredBleed,
        colorHint,
        encrypted: raw.scan.encrypted,
        pdfVersion: raw.scan.pdfVersion,
        fontsNotEmbedded: raw.scan.fontsNotEmbedded.length,
        spotColors: raw.scan.separationNames.length,
      };
    } catch {
      return null;
    }
  }

  const kind = sniffImage(bytes);
  if (!kind) return null;
  try {
    const info = kind === 'png' ? analyzePng(bytes) : analyzeJpeg(bytes);

    let size: SizeEstimate | null = null;
    if (info.embeddedDpi && info.embeddedDpi >= 70 && info.width) {
      const dw = (info.width / info.embeddedDpi) * 25.4;
      const dh = (info.height / info.embeddedDpi) * 25.4;
      const bw = r1(dw - bleedMm * 2), bh = r1(dh - bleedMm * 2);
      const mBleed = matchPreset(bw, bh);
      if (mBleed) {
        size = { wMm: bw, hMm: bh, ...mBleed, sourceLabel: lt(`Image size (${info.embeddedDpi}dpi) − ${bleedMm}mm bleed ×2`, `画像サイズ (${info.embeddedDpi}dpi) − 塗り足し${bleedMm}mm×2`) };
      } else {
        const pw = r1(dw), ph = r1(dh);
        const mPlain = matchPreset(pw, ph);
        size = mPlain
          ? { wMm: pw, hMm: ph, ...mPlain, sourceLabel: lt(`From image size (${info.embeddedDpi}dpi)`, `画像サイズ (${info.embeddedDpi}dpi) から`) }
          : { wMm: pw, hMm: ph, presetId: null, landscape: false, sourceLabel: lt(`From image size (${info.embeddedDpi}dpi) — may include bleed`, `画像サイズ (${info.embeddedDpi}dpi) から — 塗り足しを含む可能性があります`) };
      }
    }

    return {
      kind: 'image',
      size,
      pageCount: 1,
      hasTrimBox: false,
      bleedMm: null,
      colorHint: info.colorSpace === 'cmyk' ? 'cmyk'
        : info.colorSpace === 'gray' ? 'gray'
          : info.colorSpace === 'unknown' ? 'unknown' : 'rgb-mixed',
      encrypted: false,
      pdfVersion: null,
      fontsNotEmbedded: 0,
      spotColors: 0,
      image: {
        format: info.format,
        width: info.width,
        height: info.height,
        dpi: info.embeddedDpi,
        dpiXY: info.embeddedDpiXY,
        colorSpace: info.colorSpace.toUpperCase(),
        hasAlpha: info.hasAlpha,
      },
    };
  } catch {
    return null;
  }
}

// Backward-compatible helper (also used by unit tests).
export function estimateSizeFromBytes(bytes: Uint8Array, bleedMm = 3): SizeEstimate | null {
  return precheckFile(bytes, bleedMm)?.size ?? null;
}
