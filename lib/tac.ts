// Estimated total-ink-coverage (TAC) from a rendered RGB canvas.
//
// The exact inks are not recoverable once a page is rendered to RGB, so this
// models what a standard coated-offset separation produces for each pixel. The
// model follows the shape of Japan Color 2001 Coated: a medium black
// generation that starts in the mid-tones, a 350% total limit, and neutral
// black separating to about C93 M88 Y89 K80. It is a parametric fit to those
// anchor values, not an ICC conversion — results are labelled as estimates in
// the UI, and exact TAC for vector objects still comes from the raw CMYK
// operators (lib/pdf/contentInterp.ts).
//
// (The previous model used 100% black replacement — K = 1 − max(R,G,B) — which
// removes all the grey component from CMY. Its total can never reach 300%, so
// it could not flag anything at the default limit.)

import type { TacResult } from './types.ts';

// a pixel-space rectangle to evaluate (canvas coordinates, origin top-left)
export interface TacRegion { x: number; y: number; w: number; h: number }

const K_START = 0.3;     // grey level where black generation begins
const K_MAX = 0.8;       // black at full density
const K_GAMMA = 1.8;
// CMY left under full black (under-colour removal) — neutral black anchor
const C_AT_BLACK = 0.93, M_AT_BLACK = 0.88, Y_AT_BLACK = 0.89;

// black generation and the three under-colour factors for every 8-bit grey
// component g = min(C, M, Y) in 0..255
const K_LUT = new Float32Array(256);
const UCR_C = new Float32Array(256);
const UCR_M = new Float32Array(256);
const UCR_Y = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const g = i / 255;
  const t = g <= K_START ? 0 : Math.pow((g - K_START) / (1 - K_START), K_GAMMA);
  K_LUT[i] = K_MAX * t;
  UCR_C[i] = 1 - (1 - C_AT_BLACK) * t;
  UCR_M[i] = 1 - (1 - M_AT_BLACK) * t;
  UCR_Y[i] = 1 - (1 - Y_AT_BLACK) * t;
}

// estimated total ink (percent, 0..350) for one sRGB pixel
export function estimateTac(r: number, g: number, b: number): number {
  const c0 = 255 - r, m0 = 255 - g, y0 = 255 - b;
  const grey = Math.min(c0, m0, y0);
  return ((c0 * UCR_C[grey] + m0 * UCR_M[grey] + y0 * UCR_Y[grey]) / 255 + K_LUT[grey]) * 100;
}

// `regions` limits the estimate to those pixel rectangles. For PDF pages this
// is the area covered by placed raster images: vector fills and text are
// judged exactly from their CMYK operators, and estimating them from RGB would
// misread K100-only text as a 4-colour black. Omit it to evaluate everything
// (raster submissions).
export function analyzeTac(
  canvas: HTMLCanvasElement,
  page: number,
  limit: number,
  regions?: TacRegion[],
): TacResult {
  const { width, height } = canvas;

  // coverage mask: 1 where a pixel lies inside any region. Every side of a
  // rectangle is clamped to the canvas first — a rectangle hanging off an edge
  // counts only for the part on the page, and one lying outside it entirely
  // covers nothing. (An unclamped negative right edge would be read by
  // Uint8Array.fill as an offset from the END of the mask.)
  let mask: Uint8Array | null = null;
  if (regions) {
    let covered = 0;
    const clamp = (v: number, max: number) => (v > 0 ? (v < max ? v : max) : 0); // NaN → 0
    for (const r of regions) {
      const x0 = clamp(Math.floor(r.x), width), y0 = clamp(Math.floor(r.y), height);
      const x1 = clamp(Math.ceil(r.x + r.w), width), y1 = clamp(Math.ceil(r.y + r.h), height);
      if (x1 <= x0 || y1 <= y0) continue;
      mask ??= new Uint8Array(width * height);
      for (let y = y0; y < y1; y++) mask.fill(1, y * width + x0, y * width + x1);
      covered += (x1 - x0) * (y1 - y0);
    }
    // no regions, or none of them on the page: nothing was measured
    if (!mask || covered === 0) return { page, maxTac: 0, overLimitRatio: 0, evaluated: false };
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, width, height).data;

  let heat: ImageData | null = null;
  let maxTac = 0;
  let inkPixels = 0;
  let overPixels = 0;

  for (let i = 0, px = 0; i < d.length; i += 4, px++) {
    if (mask && !mask[px]) continue;
    const tac = estimateTac(d[i], d[i + 1], d[i + 2]);
    if (tac > 1) inkPixels++;
    if (tac > maxTac) maxTac = tac;
    if (tac > limit) {
      overPixels++;
      heat ??= new ImageData(width, height);
      const h = heat.data;
      h[i] = 255; h[i + 1] = 40; h[i + 2] = 40; h[i + 3] = 190;
    }
  }

  return {
    page,
    maxTac: Math.round(maxTac),
    overLimitRatio: inkPixels ? overPixels / inkPixels : 0,
    heat: heat ?? undefined,
    evaluated: true,
  };
}
