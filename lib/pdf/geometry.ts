// Page-space geometry helpers shared by the PDF analysis (no DOM / pdf.js
// dependency, so they are unit-testable in Node).

export type Box = [number, number, number, number];
export type Rect = { x: number; y: number; w: number; h: number };

// Unrotated user space -> display space for a page shown turned `rot` degrees
// clockwise. `view` is the box pdf.js renders (crop ∩ media). With no rotation
// coordinates pass through untouched; otherwise the rotated view's lower-left
// corner becomes the origin.
//
// `unit` is the page's /UserUnit: the number of points (1/72 inch) one
// user-space unit stands for. The output is multiplied by it, so everything
// downstream works in points on paper and never sees user-space units.
export function displayMapper(rot: number, view: Box, unit = 1) {
  const k = unit > 0 ? unit : 1;
  const w = view[2] - view[0], h = view[3] - view[1];
  const point = (x: number, y: number): [number, number] => {
    const u = x - view[0], v = y - view[1];
    if (rot === 90) return [v, w - u];
    if (rot === 180) return [w - u, h - v];
    if (rot === 270) return [h - v, u];
    return [x, y];
  };
  const box = (b: Box): Box => {
    if (!rot && k === 1) return b;
    const [ax, ay] = point(b[0], b[1]);
    const [bx, by] = point(b[2], b[3]);
    return [Math.min(ax, bx) * k, Math.min(ay, by) * k, Math.max(ax, bx) * k, Math.max(ay, by) * k];
  };
  const rect = (r: Rect): Rect => {
    if (!rot && k === 1) return r;
    const b = box([r.x, r.y, r.x + r.w, r.y + r.h]);
    return { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] };
  };
  const turned: Box = !rot ? view : rot === 180 ? [0, 0, w, h] : [0, 0, h, w];
  const viewBox: Box = k === 1 ? turned : [turned[0] * k, turned[1] * k, turned[2] * k, turned[3] * k];
  return { box, rect, viewBox };
}
