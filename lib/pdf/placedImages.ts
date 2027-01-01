// Placed images of one page, from the page's operator list: pixel size, size
// on paper and effective resolution of every image drawn, following the CTM
// through save / restore / transform and form XObjects.
//
// Kept free of pdf.js and the DOM (the operator codes and the image lookup
// are passed in), so what happens when an image cannot be resolved is
// testable on its own.

import type { PlacedImage } from '../types.ts';
import { MM_PER_PT } from '../types.ts';
import type { Rect } from './geometry.ts';

export type Mat = [number, number, number, number, number, number];
export const IDENT: Mat = [1, 0, 0, 1, 0, 0];
export function mul(m: Mat, n: Mat): Mat {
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

export interface OpCodes {
  save: number; restore: number; transform: number;
  paintFormXObjectBegin: number; paintFormXObjectEnd: number;
  paintImageXObject: number; paintInlineImageXObject: number; paintImageMaskXObject: number;
}

export interface OperatorList {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<unknown>;
}

export interface PlacedImagesResult {
  images: PlacedImage[];
  // images that are drawn on the page but whose pixel size could not be read:
  // their resolution is unknown, which is not the same as "no images"
  unresolved: number;
}

export function placedImages(
  ops: OperatorList,
  OPS: OpCodes,
  // pixel size of a decoded image by its id; null / throwing when unavailable
  sizeOf: (id: string) => { width: number; height: number } | null,
  o: {
    page: number;
    unit: number;                    // points per user-space unit (/UserUnit)
    toDisplay: (r: Rect) => Rect;    // user-space rect → display space, in pt
  },
): PlacedImagesResult {
  const images: PlacedImage[] = [];
  let unresolved = 0;
  let ctm: Mat = IDENT;
  const stack: Mat[] = [];
  const unit = o.unit > 0 ? o.unit : 1;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[] | null;
    if (fn === OPS.save) { stack.push(ctm); continue; }
    if (fn === OPS.restore) { ctm = stack.pop() ?? IDENT; continue; }
    if (fn === OPS.transform) { ctm = mul(args as unknown as Mat, ctm); continue; }
    if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      const m = (args?.[0] ?? null) as Mat | null;
      if (m) ctm = mul(m, ctm);
      continue;
    }
    if (fn === OPS.paintFormXObjectEnd) { ctm = stack.pop() ?? IDENT; continue; }
    if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject && fn !== OPS.paintImageMaskXObject) continue;

    // image unit square -> page space; one user-space unit is `unit` points
    const wPt = Math.hypot(ctm[0], ctm[1]) * unit;
    const hPt = Math.hypot(ctm[2], ctm[3]) * unit;
    // (smaller than a point on paper: a dot or a rule, not a picture)
    if (!(wPt >= 1) || !(hPt >= 1)) continue;

    let pw = 0, ph = 0;
    if (fn === OPS.paintImageXObject) {
      const id = args?.[0] as string;
      try {
        const obj = sizeOf(id);
        if (obj) { pw = obj.width; ph = obj.height; }
      } catch { /* unresolved */ }
      if (!pw && typeof args?.[1] === 'number') { pw = args[1] as number; ph = args[2] as number; }
    } else {
      const obj = args?.[0] as { width?: number; height?: number } | null;
      if (obj) { pw = obj.width ?? 0; ph = obj.height ?? 0; }
    }
    if (!(pw > 0) || !(ph > 0)) { unresolved++; continue; }

    const xs = [ctm[4], ctm[0] + ctm[4], ctm[2] + ctm[4], ctm[0] + ctm[2] + ctm[4]];
    const ys = [ctm[5], ctm[1] + ctm[5], ctm[3] + ctm[5], ctm[1] + ctm[3] + ctm[5]];
    images.push({
      page: o.page,
      pxWidth: pw,
      pxHeight: ph,
      printWidthMm: wPt * MM_PER_PT,
      printHeightMm: hPt * MM_PER_PT,
      effectiveDpi: Math.round(Math.min(pw / (wPt / 72), ph / (hPt / 72))),
      rectPt: o.toDisplay({
        x: Math.min(...xs), y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      }),
      mask: fn === OPS.paintImageMaskXObject || undefined,
    });
  }
  return { images, unresolved };
}
