// The structural half of a PDF analysis — byte-level scan + content-stream
// interpretation — reduced to the plain data the main thread needs. Runs in
// the analysis worker (and on the main thread only where Workers are missing).

import type { ContentStats, PdfScan } from '../types.ts';
import type { LText } from '../i18n.ts';
import { rawScanPdf } from './rawScan.ts';
import { interpretScan } from './contentInterp.ts';

export interface PageScan {
  media?: number[]; crop?: number[]; trim?: number[]; bleed?: number[]; art?: number[];
  rotate: number;
  userUnit: number;                  // points per user-space unit (default 1)
}

export interface ScanBundle {
  scan: PdfScan;
  // per-page boxes in document order (unrotated user space, in user-space
  // units: multiply by the page's userUnit for points), or null when the
  // page tree could not be walked — then `boxes` (order of appearance) is all
  // there is
  pages: PageScan[] | null;
  boxes: { media: number[][]; trim: number[][]; bleed: number[][]; crop: number[][]; art: number[][] };
  aiArtboard: { wMm: number; hMm: number } | null;
  gradientCmyk: { c: number; m: number; y: number; k: number }[];
  content: ContentStats;
  notes: LText[];
}

export function scanBundle(bytes: Uint8Array): ScanBundle {
  const raw = rawScanPdf(bytes);
  return {
    scan: raw.scan,
    pages: raw.pages ? raw.pages.map((p) => ({ ...p.boxes, rotate: p.rotate, userUnit: p.userUnit })) : null,
    boxes: raw.boxes,
    aiArtboard: raw.aiArtboard,
    gradientCmyk: raw.gradientCmyk,
    content: interpretScan(raw),
    notes: raw.notes,
  };
}
