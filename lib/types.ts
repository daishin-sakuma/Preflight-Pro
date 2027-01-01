// Shared types for the preflight engine.

import { L, type LText } from './i18n.ts';

export type Severity = 'ok' | 'info' | 'warning' | 'error';

export interface Finding {
  id: string;            // stable key, e.g. 'rgb-object'
  category: CategoryId;
  severity: Severity;
  title: string;         // short Japanese label
  detail: string;        // explanation + how to fix
  pages?: number[];      // 1-based page numbers involved
  count?: number;        // occurrences
  markerKind?: MarkerKind; // set when the spots are locatable on the 2D preview
}

// A locatable problem spot on a page (PDF coords, origin bottom-left, pt).
export type MarkerKind =
  | 'rgb' | 'white-op' | 'tac' | 'rich-black' | 'hairline' | 'font' | 'overprint'
  | 'lowres' | 'four-color' | 'three-color' | 'spot';

export interface Marker {
  kind: MarkerKind;
  page: number;          // 1-based (best effort inside form XObjects)
  rectPt: { x: number; y: number; w: number; h: number };
  label?: string | LText; // chip text, e.g. '380%' (LText when it is wording, not a value)
  point?: boolean;       // approximate point (text position) rather than exact bounds
}

export type CategoryId =
  | 'color'       // color mode
  | 'ink'         // ink, solids, overprint
  | 'bleed'       // bleed & finished size
  | 'resolution'  // image resolution
  | 'font'        // fonts
  | 'other';      // other (transparency, annotations, version, etc.)

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  color: 'Color mode',
  ink: 'Ink & overprint',
  bleed: 'Bleed & trim size',
  resolution: 'Image resolution',
  font: 'Fonts',
  other: 'Other',
};

const CATEGORY_LABELS_JA: Record<CategoryId, string> = {
  color: 'カラーモード',
  ink: 'インキ量とオーバープリント',
  bleed: '塗り足しと仕上がりサイズ',
  resolution: '画像解像度',
  font: 'フォント',
  other: 'その他',
};

// category name in the active language
export const categoryLabel = (id: CategoryId): string => L(CATEGORY_LABELS[id], CATEGORY_LABELS_JA[id]);

export const CATEGORY_ORDER: CategoryId[] = [
  'bleed', 'color', 'ink', 'resolution', 'font', 'other',
];

// ---- Analysis raw results -------------------------------------------------

export interface PlacedImage {
  page: number;
  pxWidth: number;
  pxHeight: number;
  printWidthMm: number;   // placed size on paper
  printHeightMm: number;
  effectiveDpi: number;
  rectPt?: { x: number; y: number; w: number; h: number }; // page coords (pt, PDF origin bottom-left)
  mask?: boolean;         // 1-bit stencil mask painted in the current fill colour
}

export interface CmykUsage {
  c: number; m: number; y: number; k: number; // 0..1
  tac: number;        // percent 0..400
  inText: boolean;
  page: number;
  isFill: boolean;
  rectPt?: { x: number; y: number; w: number; h: number }; // first drawn location
  // where the same colour is first drawn on each FURTHER page (rectPt / page
  // above hold its first appearance), so every page gets its own marker
  more?: { page: number; rectPt: { x: number; y: number; w: number; h: number } }[];
  // true when the colour is painted only outside the bleed box — crop marks,
  // registration marks, colour bars. Those are not part of the artwork and are
  // not judged (undefined: never seen painted, false: used in the artwork).
  marksOnly?: boolean;
}

// Page geometry in DISPLAY space: when the page carries /Rotate, every box
// (and every marker / image rect on that page) has already been turned the way
// the page is shown, so drawing code never has to think about rotation.
export interface PageGeom {
  page: number;
  rotate?: number;       // the page's /Rotate (0 / 90 / 180 / 270), informational
  // the page's /UserUnit when it is not 1: the boxes below are already in
  // points (user-space units × UserUnit), this is kept for limits that are
  // defined in user space (the 14400-unit page ceiling)
  userUnit?: number;
  viewBoxPt?: [number, number, number, number]; // pdf.js render basis (crop)
  mediaBoxPt: [number, number, number, number];
  trimBoxPt?: [number, number, number, number];
  bleedBoxPt?: [number, number, number, number];
  cropBoxPt?: [number, number, number, number];
  artBoxPt?: [number, number, number, number];
  widthPt: number;   // effective page width (crop/media)
  heightPt: number;
}

export interface PdfScan {
  pdfVersion: string | null;
  encrypted: boolean;
  hasDeviceRGB: boolean;
  hasCalRGB: boolean;
  hasDeviceCMYK: boolean;
  hasICCBased: boolean;
  iccRgbLikely: boolean;
  iccCmykLikely: boolean;
  separationNames: string[];       // spot colors (excluding All/None)
  usesRegistrationAll: boolean;    // /Separation /All
  overprintTrue: boolean;          // any /OP true, /op true or /OPM 1
  transparencyUsed: boolean;       // /SMask non-None or /S /Transparency group or CA/ca < 1
  hasAnnotsOrForms: boolean;
  hasLayers: boolean;              // OCG
  fontsTotal: number;
  fontsNotEmbedded: string[];      // BaseFont names lacking FontFile
  outputIntent: string | null;     // e.g. GTS_PDFX subtype or ICC name
  pdfxVersion: string | null;      // e.g. PDF/X-1a:2001
}

export interface ContentStats {
  rgbOps: number;                  // rg/RG operator count
  rgbImages?: number;              // placed image XObjects whose colour space is RGB
  grayOps: number;
  cmykFills: CmykUsage[];          // unique-ish CMYK colors used (fills & strokes)
  richBlackText: CmykUsage[];      // >=3ch heavy in text
  overTacColors: CmykUsage[];      // filled colors exceeding limit (set later by checks)
  whiteFillWithGs: number;         // white fills drawn while an ExtGState is active (potential white overprint)
  minLineWidthPt: number | null;   // thinnest stroke width seen (pt, approx)
  hairlineCount: number;
  // paints in the registration colour (/Separation /All) inside the artwork;
  // its use by printer's marks outside the bleed box is not counted
  registrationUses?: number;
  markers: Marker[];               // locatable spots (rgb / white-op / rich-black / hairline)
}

export interface TacResult {
  page: number;
  maxTac: number;         // percent (estimate from the rendered RGB, see lib/tac.ts)
  overLimitRatio: number; // 0..1 fraction of ink-bearing pixels above limit
  heat?: ImageData;       // red overlay mask at render size
  evaluated?: boolean;    // false when the page had no raster area to estimate
}

// How much of a PDF has been measured page by page. Image resolution and the
// ink estimate come from rendering each page, which is done for the first
// pages up front and for the rest afterwards — until every page is in, the
// file has no overall verdict (see lib/verdict.ts).
export interface MeasureCoverage {
  total: number;              // pages in the document
  measured: number;           // rendered and measured
  pending: number;            // not measured yet
  failed: number[];           // pages that could not be rendered
  imagesUnknown: number[];    // measured pages whose image list could not be read
  unresolved: number;         // placed images whose pixel size could not be read
  unresolvedPages: number[];  // … and the pages they are on
  measuring: boolean;         // the remaining pages are being measured right now
}

export interface ImageFileInfo {
  format: 'png' | 'jpeg';
  width: number;
  height: number;
  colorSpace: 'rgb' | 'cmyk' | 'gray' | 'palette' | 'unknown';
  // the file carries transparency information: an alpha channel, or a tRNS
  // chunk that makes a palette entry / one colour transparent. Whether any
  // pixel really is transparent is a separate question (alphaUsed).
  hasAlpha: boolean;
  alphaSource?: 'channel' | 'palette' | 'color-key';
  // set once the pixels were decoded: true = transparent pixels were found,
  // false = none in the decoded image (undefined: not determined)
  alphaUsed?: boolean;
  // resolution stated in the metadata; null when absent, or when the X and Y
  // values differ (then embeddedDpiXY holds both — no single size follows)
  embeddedDpi: number | null;
  embeddedDpiXY?: { x: number; y: number };
  hasIccProfile: boolean;
  iccName?: string | null;
  // JPEG: Adobe APP14 marker present (Adobe CMYK JPEGs store inverted samples)
  hasAdobeMarker?: boolean;
}

export interface AnalysisResult {
  kind: 'pdf' | 'image';
  fileName: string;
  fileSize: number;
  pageCount: number;
  pages: PageGeom[];
  scan?: PdfScan;
  content?: ContentStats;
  images: PlacedImage[];
  tac: TacResult[];
  imageInfo?: ImageFileInfo;
  // rendered page previews (index = page-1). For a PDF this is a cache: an
  // entry is missing while the page is not rendered, or after it was dropped
  // to save memory — ask for it with ensurePage.
  previews: HTMLCanvasElement[];
  renderScale: number;             // px per pt of previews (first analyzed page)
  // per-page px-per-pt: pages render at ~2200px on the long edge, so documents
  // with mixed page sizes get a different scale per page
  renderScales?: number[];
  // true finished size from the Illustrator artboard (XMP), used when the PDF
  // page was clamped to the 14400pt (5080mm) ceiling for large-format files
  aiArtboardMm?: { wMm: number; hMm: number };
  // set when the raster preview / pixel analysis couldn't run (CMYK JPEG, or an
  // image too large for the browser to decode); metadata checks still ran
  previewUnavailable?: LText;
  findings: Finding[];
  notes: LText[];                  // non-blocking analysis notes (both languages)
  markers: Marker[];               // all locatable problem spots (2D preview)
  // PDF only: per-page measurement state behind `images` / `tac` (absent for
  // an image file, which is measured whole)
  coverage?: MeasureCoverage;
  // PDF only: the current images / tac / coverage. `evaluate` (lib/analyze.ts)
  // takes a fresh one, so a result object never changes after it was made.
  measurement?: () => Pick<AnalysisResult, 'images' | 'tac' | 'coverage'>;
  // called whenever a page was measured or failed, whichever page is shown
  subscribe?: (fn: () => void) => () => void;
  // measure every page not measured yet (retries the ones that failed)
  measureAll?: () => Promise<void>;
  // pages on screen — their previews stay in the cache
  pinPages?: (pageIdxs: number[]) => void;
  // re-render a page at an arbitrary scale (px per pt) for crisp deep zoom (PDF only)
  renderPage?: (pageIdx: number, scale: number) => Promise<HTMLCanvasElement | null>;
  // make a page's preview available, rendering (and measuring) it when needed
  // (PDF only); resolves true once it is. A page that failed before is only
  // tried again with `retry`.
  ensurePage?: (pageIdx: number, opts?: { retry?: boolean }) => Promise<boolean>;
  dispose?: () => void;            // release the retained pdf.js document
}

// ---- Settings --------------------------------------------------------------

export interface Settings {
  paperId: string;          // preset id or 'custom'
  customWmm: number;
  customHmm: number;
  landscape: boolean;
  bleedMm: number;          // required bleed (usually 3)
  tacLimit: number;         // 250..350
  minDpi: number;           // e.g. 300 / 350
  safeMarginMm: number;     // text-safe area inside trim (usually 3)
  requireCmyk: boolean;     // treat RGB as error (true) or warning (false)
  scale: number;            // design scale factor: real size = file size × scale
                            // (1 = 1:1 full size, 10 = drawn at 1:10, etc.)
}

export const DEFAULT_SETTINGS: Settings = {
  paperId: 'a4',
  customWmm: 210,
  customHmm: 297,
  landscape: false,
  bleedMm: 3,
  tacLimit: 300,
  minDpi: 300,
  safeMarginMm: 3,
  requireCmyk: true,
  scale: 1,
};

// Largest file the analysis accepts. The byte-level PDF scan decodes the file
// into one JS string, and engines cap string length at roughly 512M
// characters; reading a larger file would only exhaust memory first.
export const MAX_FILE_BYTES = 500 * 1024 * 1024;

// Allowed range of every numeric setting. Values typed into the form and
// values restored from storage are both held to these, so a stray 0, a
// negative or a non-finite number can never reach the geometry maths.
export const SETTING_LIMITS = {
  customWmm: [1, 100000],
  customHmm: [1, 100000],
  bleedMm: [0, 100],
  tacLimit: [1, 400],
  minDpi: [1, 4800],
  safeMarginMm: [0, 100],
  scale: [0.01, 1000],
} as const satisfies Partial<Record<keyof Settings, readonly [number, number]>>;

// Coerce anything (a parsed localStorage blob, a partial object) into valid
// Settings: unknown keys dropped, wrong types and out-of-range numbers replaced
// by the default / clamped.
export function sanitizeSettings(input: unknown): Settings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (typeof src.paperId === 'string' && src.paperId.length <= 40) out.paperId = src.paperId;
  if (typeof src.landscape === 'boolean') out.landscape = src.landscape;
  if (typeof src.requireCmyk === 'boolean') out.requireCmyk = src.requireCmyk;
  for (const key of Object.keys(SETTING_LIMITS) as (keyof typeof SETTING_LIMITS)[]) {
    const v = src[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const [lo, hi] = SETTING_LIMITS[key];
    out[key] = Math.min(hi, Math.max(lo, v));
  }
  return out;
}

// design scale factor (real size = file size × factor), never 0 / NaN
export const designScale = (s: Pick<Settings, 'scale'>): number =>
  Number.isFinite(s.scale) && s.scale > 0 ? s.scale : 1;

// Real-world effective resolution of a placed image (drops by the design-scale
// factor when the file is enlarged) and the single low-resolution rule shared
// by the findings, the markers and the preview overlay.
export const realDpi = (im: Pick<PlacedImage, 'effectiveDpi'>, s: Pick<Settings, 'scale'>): number =>
  Math.round(im.effectiveDpi / designScale(s));
export const isLowRes = (im: PlacedImage, s: Pick<Settings, 'scale' | 'minDpi'>): boolean =>
  realDpi(im, s) < s.minDpi &&
  im.printWidthMm * designScale(s) > 5 && im.printHeightMm * designScale(s) > 5;

// "1, 2, 3, 7" -> "1–3, 7": page lists stay readable on long documents
export function formatPages(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const sep = L(', ', '、');
  const out: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    out.push(j > i + 1 ? `${sorted[i]}–${sorted[j]}` : j === i + 1 ? `${sorted[i]}${sep}${sorted[j]}` : `${sorted[i]}`);
    i = j;
  }
  return out.join(sep);
}

export const MM_PER_PT = 25.4 / 72;
export const PT_PER_MM = 72 / 25.4;

// px-per-pt of a specific page's preview (mixed page sizes render at different scales)
export const pageRenderScale = (
  r: Pick<AnalysisResult, 'renderScale' | 'renderScales'>, pageIdx: number,
): number => r.renderScales?.[pageIdx] ?? r.renderScale;
