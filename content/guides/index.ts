// The guide articles, in the order of the index page.

import type { Guide } from './types';
import { printReadyChecklist } from './print-ready-checklist';
import { bleed } from './bleed';
import { rgbVsCmyk } from './rgb-vs-cmyk';
import { totalInkCoverage } from './total-ink-coverage';
import { richBlack } from './rich-black';
import { overprint } from './overprint';
import { imageResolution } from './image-resolution';
import { fontEmbedding } from './font-embedding';
import { hairlines } from './hairlines';
import { cropMarks } from './crop-marks';
import { pdfX } from './pdf-x';

export const GUIDES: Guide[] = [
  printReadyChecklist,
  bleed,
  rgbVsCmyk,
  totalInkCoverage,
  richBlack,
  overprint,
  imageResolution,
  fontEmbedding,
  hairlines,
  cropMarks,
  pdfX,
];

export function guideBySlug(slug: string): Guide {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) throw new Error(`Unknown guide: ${slug}`);
  return g;
}
