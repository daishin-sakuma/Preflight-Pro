// Minimal PDF content-stream interpreter.
// pdf.js normalizes all colors to RGB in its operator list, so raw CMYK values
// (needed for exact TAC / rich-black / registration checks) must be read from
// the content streams directly. Tracks graphics state (CTM, separate fill and
// stroke colours, overprint, text position, line width), follows form XObjects
// through `Do`, and records LOCATIONS of problem drawing operations as markers
// for the 2D proof view.

import type { CmykUsage, ContentStats, Marker, MarkerKind } from '../types.ts';
import { lt, type LText } from '../i18n.ts';
import type { GsInfo, RawScanResult, ResourceSet, XObjectInfo } from './rawScan.ts';

type Tok =
  | { t: 'num'; v: number }
  | { t: 'name'; v: string }
  | { t: 'op'; v: string; rgb?: boolean }
  | { t: 'other' };

const isWsCh = (c: string | undefined) =>
  c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';

// End of inline-image data: an `EI` set off by white space and followed by
// something that still reads as drawing code. Sample data is binary and
// contains the two bytes "EI" by chance about once per 64KB, so the bare
// keyword is not enough.
function inlineImageEnd(src: string, from: number): number {
  const n = src.length;
  let p = from;
  for (;;) {
    p = src.indexOf('EI', p);
    if (p === -1) return n;
    const before = p === from || isWsCh(src[p - 1]);
    const after = p + 2 >= n || isWsCh(src[p + 2]);
    if (before && after) {
      let plain = true;
      for (let i = p + 2; i < Math.min(n, p + 12); i++) {
        const c = src.charCodeAt(i);
        if (!(c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127))) { plain = false; break; }
      }
      if (plain) return p + 2;
    }
    p += 2;
  }
}

function* tokenize(src: string): Generator<Tok> {
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0') { i++; continue; }
    if (c === '%') { // comment
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    if (c === '(') { // string with nesting/escapes
      let depth = 1; i++;
      while (i < n && depth > 0) {
        const ch = src[i];
        if (ch === '\\') i++;
        else if (ch === '(') depth++;
        else if (ch === ')') depth--;
        i++;
      }
      yield { t: 'other' };
      continue;
    }
    if (c === '<') {
      if (src[i + 1] === '<') { i += 2; yield { t: 'other' }; continue; }
      const e = src.indexOf('>', i);
      i = e === -1 ? n : e + 1;
      yield { t: 'other' };
      continue;
    }
    if (c === '>' && src[i + 1] === '>') { i += 2; yield { t: 'other' }; continue; }
    if (c === '[' || c === ']' || c === '{' || c === '}') { i++; yield { t: 'other' }; continue; }
    if (c === '/') {
      let j = i + 1;
      while (j < n && !/[\s()<>\[\]{}/%]/.test(src[j])) j++;
      yield { t: 'name', v: src.slice(i + 1, j) };
      i = j;
      continue;
    }
    if (c === '+' || c === '-' || c === '.' || (c >= '0' && c <= '9')) {
      // Number, read the way Acrobat and pdf.js read it: one optional sign,
      // one decimal point (a second one starts the next number, so `.5.5` is
      // two values), and a stray minus inside the digits is skipped.
      let j = i + 1;
      let dot = c === '.';
      let clean = true;
      while (j < n) {
        const ch = src[j];
        if (ch >= '0' && ch <= '9') { j++; }
        else if (ch === '.') { if (dot) break; dot = true; j++; }
        else if (ch === '-') { clean = false; j++; }
        else if ((ch === 'e' || ch === 'E') && /^[-+]?\d/.test(src.slice(j + 1, j + 3))) {
          j += 2;                                 // exponent: sign or first digit
          while (j < n && src[j] >= '0' && src[j] <= '9') j++;
          break;
        }
        else break;
      }
      const text = src.slice(i, j);
      const v = parseFloat(clean ? text : text[0] + text.slice(1).replace(/-/g, ''));
      i = j;
      yield Number.isFinite(v) ? { t: 'num', v } : { t: 'other' };
      continue;
    }
    // operator (letters, *, ', ")
    let j = i;
    while (j < n && /[A-Za-z'"*01]/.test(src[j])) j++;
    if (j === i) { i++; yield { t: 'other' }; continue; }
    const op = src.slice(i, j);
    i = j;
    if (op === 'BI') {
      // inline image: read the header up to ID, then skip the sample data
      const idRe = /[\s]ID[\s]/g;
      idRe.lastIndex = i;
      const idm = idRe.exec(src);
      if (!idm) { i = n; yield { t: 'op', v: 'BI' }; continue; }
      const head = src.slice(i, idm.index);
      const data = idm.index + idm[0].length;
      const len = /\/(?:L|Length)\s+(\d+)/.exec(head);
      let end = -1;
      if (len) {
        let q = data + +len[1];
        while (q < n && isWsCh(src[q])) q++;
        if (src.startsWith('EI', q)) end = q + 2;
      }
      i = end === -1 ? inlineImageEnd(src, data) : end;
      yield {
        t: 'op', v: 'BI',
        rgb: /\/(?:CS|ColorSpace)\s*\/(?:RGB|DeviceRGB|CalRGB)\b/.test(head),
      };
      continue;
    }
    yield { t: 'op', v: op };
  }
}

type Mat = [number, number, number, number, number, number];
const IDENT: Mat = [1, 0, 0, 1, 0, 0];
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m: Mat, x: number, y: number): [number, number] =>
  [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

interface BBox { x0: number; y0: number; x1: number; y1: number; n: number }
const newBox = (): BBox => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 });

type Space = 'rgb' | 'cmyk' | 'gray' | 'other';

// One colour register. PDF keeps the non-stroking (fill) and stroking colour
// completely separate (ISO 32000-1 §8.4): `k` must not disturb what `K` set.
interface Paint {
  space: Space;
  color: number[];
  isSep: boolean;         // current colour space is a Separation / DeviceN spot
  reg: number;            // tint of the registration colour (/Separation /All), 0 when another space is current
}

interface GState {
  ctm: Mat;
  fill: Paint;
  stroke: Paint;
  opFill: boolean;        // overprint for fills, from resolved ExtGStates
  opStroke: boolean;      // overprint for strokes
  gsUnknown: boolean;     // a `gs` ran whose dict could not be resolved
  lineWidth: number;
}

const clonePaint = (p: Paint): Paint => ({ space: p.space, color: [...p.color], isSep: p.isSep, reg: p.reg });
const cloneState = (s: GState): GState =>
  ({ ...s, ctm: [...s.ctm] as Mat, fill: clonePaint(s.fill), stroke: clonePaint(s.stroke) });

const initialState = (ctm: Mat = IDENT): GState => ({
  ctm,
  fill: { space: 'other', color: [], isSep: false, reg: 0 },
  stroke: { space: 'other', color: [], isSep: false, reg: 0 },
  opFill: false, opStroke: false, gsUnknown: false, lineWidth: 1,
});

const isWhite = (p: Paint) =>
  (p.space === 'cmyk' && p.color.length === 4 && p.color.every((v) => v <= 0.001)) ||
  (p.space === 'rgb' && p.color.length === 3 && p.color.every((v) => v >= 0.999)) ||
  (p.space === 'gray' && p.color.length === 1 && p.color[0] >= 0.999);

export type ContentStreamInput = string | { text: string; page: number };

type ResourceNames = Pick<ResourceSet, 'cs' | 'fonts' | 'gs'> & { xobj?: ResourceSet['xobj'] };

const MAX_PER_KIND = 60;
const MAX_FORM_DEPTH = 12;
const MAX_FORM_RUNS = 20000;

interface RunOpts {
  page: number;
  res: ResourceNames;
  state: GState;
  markers: boolean;       // false for streams whose page position is unknown
  depth: number;
  // The page's artwork area (its BleedBox, user space) when the page is larger
  // than that: what lies wholly outside is printer's marks — crop and
  // registration marks, colour bars, slug text — and is not judged.
  area?: number[];
  // points per user-space unit on this page (/UserUnit, default 1): widths
  // measured in user space are converted to points before they are judged
  unit?: number;
}

// tint from which the registration colour counts as a 4-colour solid
const REG_SOLID = 0.9;

// The area of a page that ends up on (or bleeds off) the sheet: its BleedBox,
// when the file sets one that is smaller than the page. Without a BleedBox
// the whole page counts (ISO 32000-1 §14.11.2: it defaults to the CropBox).
export function artworkArea(boxes: { media?: number[]; crop?: number[]; bleed?: number[] }): number[] | undefined {
  const b = boxes.bleed;
  const outer = boxes.crop ?? boxes.media;
  if (!b || b.length !== 4 || !outer || outer.length !== 4) return undefined;
  const inside = b[0] - outer[0] > 1 || b[1] - outer[1] > 1 || outer[2] - b[2] > 1 || outer[3] - b[3] > 1;
  return inside && b[2] > b[0] && b[3] > b[1] ? b : undefined;
}

function createInterp(
  docHasOverprint: boolean,
  xobject: ((objNum: number) => XObjectInfo | null) | null,
) {
  const cmykMap = new Map<string, CmykUsage>();
  const richText: CmykUsage[] = [];
  const markers: Marker[] = [];
  const markerCounts: Partial<Record<MarkerKind, number>> = {};
  const markerSeen = new Set<string>();
  const visitedForms = new Set<number>();
  const activeForms = new Set<number>();
  let rgbOps = 0, grayOps = 0, rgbImages = 0, whiteFillWithGs = 0, hairlineCount = 0, registrationUses = 0;
  let minLW: number | null = null;
  let formRuns = 0;

  const record = (vals: number[], inText: boolean, isFill: boolean, page: number) => {
    const [c, m, y, k] = vals;
    const key = vals.map((v) => Math.round(v * 100)).join(',') + (inText ? 'T' : '');
    const prev = cmykMap.get(key);
    if (prev) return prev;
    const u: CmykUsage = { c, m, y, k, tac: (c + m + y + k) * 100, inText, page, isFill };
    cmykMap.set(key, u);
    const heavy = vals.filter((v) => v >= 0.7).length;
    if (inText && heavy >= 3) richText.push(u);
    return u;
  };

  const run = (src: string, o: RunOpts) => {
    const { page, res } = o;
    const st = o.state;
    const stack: GState[] = [];
    let inText = false;
    let tx = 0, ty = 0, fontSize = 12;
    let curFont: string | null = null;
    let path = newBox();
    // the current subpath, and whether any subpath so far reaches into the
    // artwork area (one path often holds every crop mark of the page: judging
    // its overall box would put them all "inside")
    let sub = newBox();
    let pathInArt = false;
    const nums: number[] = [];
    let lastName: string | null = null;

    const area = o.area;
    const unit = o.unit && o.unit > 0 ? o.unit : 1;
    const inArt = (b: BBox): boolean =>
      !area || (b.n > 0 && b.x1 > area[0] + 0.5 && b.x0 < area[2] - 0.5 && b.y1 > area[1] + 0.5 && b.y0 < area[3] - 0.5);
    const closeSub = () => {
      if (sub.n > 0 && inArt(sub)) pathInArt = true;
      sub = newBox();
    };
    const resetPath = () => { path = newBox(); sub = newBox(); pathInArt = false; };
    // note where a CMYK colour is painted: in the artwork, or only in the marks
    const noteUse = (p: Paint, text: boolean, inside: boolean) => {
      if (p.space !== 'cmyk' || p.color.length !== 4) return;
      const u = cmykMap.get(p.color.map((v) => Math.round(v * 100)).join(',') + (text ? 'T' : ''));
      if (!u) return;
      if (inside) u.marksOnly = false;
      else if (u.marksOnly === undefined) u.marksOnly = true;
    };

    const addMarker = (kind: MarkerKind, box: BBox | null, label?: string | LText, point = false) => {
      if (!o.markers) return;
      if (!box || box.n === 0 || !Number.isFinite(box.x0)) return;
      if ((markerCounts[kind] ?? 0) >= MAX_PER_KIND) return;
      const w = Math.max(box.x1 - box.x0, 0.1);
      const h = Math.max(box.y1 - box.y0, 0.1);
      if (w > 20000 || h > 20000) return; // corrupt-coordinate guard
      const key = `${kind}:${page}:${Math.round(box.x0 / 4)}:${Math.round(box.y0 / 4)}:${Math.round(w / 4)}:${Math.round(h / 4)}`;
      if (markerSeen.has(key)) return;
      markerSeen.add(key);
      markerCounts[kind] = (markerCounts[kind] ?? 0) + 1;
      markers.push({ kind, page, rectPt: { x: box.x0, y: box.y0, w, h }, label, point });
    };

    const addPathPoint = (x: number, y: number) => {
      const [px, py] = apply(st.ctm, x, y);
      if (px < path.x0) path.x0 = px;
      if (py < path.y0) path.y0 = py;
      if (px > path.x1) path.x1 = px;
      if (py > path.y1) path.y1 = py;
      path.n++;
      if (px < sub.x0) sub.x0 = px;
      if (py < sub.y0) sub.y0 = py;
      if (px > sub.x1) sub.x1 = px;
      if (py > sub.y1) sub.y1 = py;
      sub.n++;
    };

    const ctmScale = () =>
      (Math.hypot(st.ctm[0], st.ctm[1]) + Math.hypot(st.ctm[2], st.ctm[3])) / 2;

    const textBox = (): BBox => {
      const box = newBox();
      const [px, py] = apply(st.ctm, tx, ty);
      box.x0 = px; box.y0 = py;
      box.x1 = px + fontSize * 6; box.y1 = py + fontSize * 1.3;
      box.n = 2;
      return box;
    };

    // the unit square an image is painted into, in page space
    const unitBox = (): BBox => {
      const box = newBox();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const [px, py] = apply(st.ctm, x, y);
        box.x0 = Math.min(box.x0, px); box.y0 = Math.min(box.y0, py);
        box.x1 = Math.max(box.x1, px); box.y1 = Math.max(box.y1, py);
      }
      box.n = 4;
      return box;
    };

    // effective overprint: exact when the ExtGState was resolved, otherwise
    // assumed on after an unresolved `gs` in a document that uses overprint
    const overprint = (stroke: boolean) =>
      (stroke ? st.opStroke : st.opFill) || (st.gsUnknown && docHasOverprint);

    // remember where a CMYK colour was first drawn (for TAC markers)
    const locate = (p: Paint, text: boolean) => {
      if (!o.markers || p.space !== 'cmyk' || p.color.length !== 4) return;
      const u = cmykMap.get(p.color.map((v) => Math.round(v * 100)).join(',') + (text ? 'T' : ''));
      if (!u || path.n === 0 || !Number.isFinite(path.x0)) return;
      const rect = {
        x: path.x0, y: path.y0,
        w: Math.max(path.x1 - path.x0, 0.1),
        h: Math.max(path.y1 - path.y0, 0.1),
      };
      if (!u.rectPt) {
        u.rectPt = rect;
        u.page = page;
      } else if (u.page !== page && (u.more?.length ?? 0) < MAX_PER_KIND &&
                 !u.more?.some((s) => s.page === page)) {
        // the same colour again on another page: one location per page
        (u.more ??= []).push({ page, rectPt: rect });
      }
    };

    const onPaint = (fills: boolean, strokes: boolean) => {
      closeSub();
      const inside = !area || pathInArt;
      if (fills) {
        const p = st.fill;
        const white = isWhite(p);
        noteUse(p, inText, inside);
        if (inside && p.reg >= REG_SOLID) {
          registrationUses++;
          addMarker('four-color', path, lt('Registration color', 'レジストレーションカラー'));
        }
        if (p.isSep) addMarker('spot', path, lt('Spot color', '特色'));
        if (p.space === 'rgb' && !white) addMarker('rgb', path, lt('RGB', 'RGB'));
        if (white && overprint(false)) {
          whiteFillWithGs++;
          addMarker('white-op', path, lt('White overprint', '白ノセ'));
        } else if (overprint(false)) {
          addMarker('overprint', path, lt('Overprint', 'オーバープリント'));
        }
        if (inside) locate(p, inText);
      }
      if (strokes) {
        const p = st.stroke;
        const white = isWhite(p);
        noteUse(p, false, inside);
        if (inside && p.reg >= REG_SOLID) {
          registrationUses++;
          addMarker('four-color', path, lt('Registration color', 'レジストレーションカラー'));
        }
        if (p.isSep) addMarker('spot', path, lt('Spot color', '特色'));
        if (p.space === 'rgb' && !white) addMarker('rgb', path, lt('RGB', 'RGB'));
        if (white && overprint(true)) {
          whiteFillWithGs++;
          addMarker('white-op', path, lt('White overprint (stroke)', '白ノセ (線)'));
        } else if (overprint(true)) {
          addMarker('overprint', path, lt('Overprint', 'オーバープリント'));
        }
        if (inside) locate(p, false);
        const eff = st.lineWidth * ctmScale() * unit;   // points on paper
        // (crop and registration marks are fine lines by design)
        if (inside && eff > 0 && eff < 0.25) {
          hairlineCount++;
          addMarker('hairline', path, `${eff.toFixed(2)}pt`);
        }
        if (inside && st.lineWidth > 0) minLW = minLW === null ? eff : Math.min(minLW, eff);
      }
      resetPath();
    };

    const setSpace = (p: Paint, name: string | null) => {
      const info = name ? res.cs[name] : undefined;
      const kind = name === 'DeviceCMYK' ? 'cmyk'
        : name === 'DeviceRGB' ? 'rgb'
          : name === 'DeviceGray' ? 'gray'
            : info ? info.kind : 'other';
      p.isSep = kind === 'sep';
      p.reg = info?.reg ? 1 : 0;    // a Separation starts at full tint
      p.space = kind === 'cmyk' || kind === 'rgb' || kind === 'gray' ? kind : 'other';
      // selecting a space resets the colour to that space's initial value
      p.color = p.space === 'cmyk' ? [0, 0, 0, 1] : p.space === 'rgb' ? [0, 0, 0] : p.space === 'gray' ? [0] : [];
    };

    // sc / scn / SC / SCN: components for whichever space is current
    const setColor = (p: Paint, isFill: boolean) => {
      if (p.reg > 0) {
        const t = nums[nums.length - 1];
        if (Number.isFinite(t)) p.reg = Math.max(t, 1e-6);   // stays "registration" at tint 0
        return;
      }
      if (p.space === 'cmyk' && nums.length >= 4) {
        p.color = nums.slice(-4);
        record(p.color, isFill && inText, isFill, page);
      } else if (p.space === 'rgb' && nums.length >= 3) {
        rgbOps++;
        p.color = nums.slice(-3);
      } else if (p.space === 'gray' && nums.length >= 1) {
        p.color = nums.slice(-1);
      } else if (p.space === 'other' && !p.isSep && !lastName) {
        // unresolved colorspace: classify by operand count
        if (nums.length === 4) {
          p.color = nums.slice(-4);
          p.space = 'cmyk';
          record(p.color, isFill && inText, isFill, page);
        } else if (nums.length === 3) {
          rgbOps++;
          p.color = nums.slice(-3);
          p.space = 'rgb';
        }
      }
    };

    try {
      for (const tok of tokenize(src)) {
        if (tok.t === 'num') { nums.push(tok.v); if (nums.length > 8) nums.shift(); continue; }
        if (tok.t === 'name') { lastName = tok.v; continue; }
        if (tok.t === 'other') { continue; }
        const op = tok.v;
        switch (op) {
          case 'q': stack.push(cloneState(st)); break;
          case 'Q': { const p = stack.pop(); if (p) Object.assign(st, p); break; }
          case 'cm': {
            if (nums.length >= 6) st.ctm = mul(nums.slice(-6) as Mat, st.ctm);
            break;
          }
          // ---- path construction ----
          case 'm': closeSub();   // a new subpath starts
          // falls through
          case 'l': {
            if (nums.length >= 2) addPathPoint(nums[nums.length - 2], nums[nums.length - 1]);
            break;
          }
          case 'c': {
            if (nums.length >= 6) {
              const a = nums.slice(-6);
              addPathPoint(a[0], a[1]); addPathPoint(a[2], a[3]); addPathPoint(a[4], a[5]);
            }
            break;
          }
          case 'v': case 'y': {
            if (nums.length >= 4) {
              const a = nums.slice(-4);
              addPathPoint(a[0], a[1]); addPathPoint(a[2], a[3]);
            }
            break;
          }
          case 're': {
            closeSub();             // a rectangle is a subpath of its own
            if (nums.length >= 4) {
              const [x, y, w, h] = nums.slice(-4);
              addPathPoint(x, y); addPathPoint(x + w, y);
              addPathPoint(x, y + h); addPathPoint(x + w, y + h);
            }
            closeSub();
            break;
          }
          case 'n': resetPath(); break;
          // ---- painting ----
          case 'f': case 'F': case 'f*': onPaint(true, false); break;
          case 'B': case 'B*': case 'b': case 'b*': onPaint(true, true); break;
          case 'S': case 's': onPaint(false, true); break;
          // ---- color (lower case = fill, upper case = stroke) ----
          case 'rg': case 'RG': {
            rgbOps++;
            const p = op === 'rg' ? st.fill : st.stroke;
            p.space = 'rgb'; p.isSep = false; p.reg = 0; p.color = nums.slice(-3);
            break;
          }
          case 'g': case 'G': {
            grayOps++;
            const p = op === 'g' ? st.fill : st.stroke;
            p.space = 'gray'; p.isSep = false; p.reg = 0; p.color = nums.slice(-1);
            break;
          }
          case 'k': case 'K': {
            const p = op === 'k' ? st.fill : st.stroke;
            p.space = 'cmyk'; p.isSep = false; p.reg = 0; p.color = nums.slice(-4);
            if (p.color.length === 4) record(p.color, inText && op === 'k', op === 'k', page);
            break;
          }
          case 'cs': setSpace(st.fill, lastName); break;
          case 'CS': setSpace(st.stroke, lastName); break;
          case 'sc': case 'scn': setColor(st.fill, true); break;
          case 'SC': case 'SCN': setColor(st.stroke, false); break;
          case 'gs': {
            const g: GsInfo | undefined = lastName ? res.gs[lastName] : undefined;
            if (!g) { st.gsUnknown = true; break; }
            if (g.fill === undefined && g.stroke === undefined) {
              // summary-only entry: one switch for both
              st.opFill = g.overprint; st.opStroke = g.overprint;
            } else {
              // null = this ExtGState leaves the parameter as it was
              if (typeof g.fill === 'boolean') st.opFill = g.fill;
              if (typeof g.stroke === 'boolean') st.opStroke = g.stroke;
            }
            break;
          }
          case 'w': {
            const v = nums[nums.length - 1];
            if (Number.isFinite(v)) st.lineWidth = v;
            break;
          }
          // ---- XObjects / inline images ----
          case 'Do': {
            const num = lastName ? res.xobj?.[lastName] : undefined;
            const x = num !== undefined && xobject ? xobject(num) : null;
            if (!x || num === undefined) break;
            if (x.type === 'image') {
              if (x.cs === 'rgb') { rgbImages++; addMarker('rgb', unitBox(), lt('RGB image', 'RGB画像')); }
              else if (x.cs === 'sep') addMarker('spot', unitBox(), lt('Spot color image', '特色の画像'));
              break;
            }
            // form XObject: its own stream, drawn through /Matrix in the
            // current graphics state, with its own (or the inherited) resources
            if (o.depth >= MAX_FORM_DEPTH || activeForms.has(num) || formRuns >= MAX_FORM_RUNS) break;
            formRuns++;
            visitedForms.add(num);
            activeForms.add(num);
            const inner = cloneState(st);
            if (x.matrix) inner.ctm = mul(x.matrix as Mat, st.ctm);
            run(x.text, { page, res: x.res ?? res, state: inner, markers: o.markers, depth: o.depth + 1, area, unit });
            activeForms.delete(num);
            break;
          }
          case 'BI': {
            if (tok.rgb) { rgbOps++; addMarker('rgb', unitBox(), lt('RGB image', 'RGB画像')); }
            break;
          }
          // ---- text ----
          case 'BT': inText = true; tx = 0; ty = 0; break;
          case 'ET': inText = false; break;
          case 'Tf': {
            if (lastName) curFont = lastName;
            const v = nums[nums.length - 1];
            if (Number.isFinite(v) && v > 0) fontSize = v;
            break;
          }
          case 'Tm': {
            if (nums.length >= 6) { tx = nums[nums.length - 2]; ty = nums[nums.length - 1]; }
            break;
          }
          case 'Td': case 'TD': {
            if (nums.length >= 2) { tx += nums[nums.length - 2]; ty += nums[nums.length - 1]; }
            break;
          }
          case 'Tj': case 'TJ': case "'": case '"': {
            // glyphs are painted with the fill colour
            const p = st.fill;
            // (slug text beside the crop marks is not part of the artwork)
            const inside = inArt(textBox());
            if (p.space === 'cmyk' && p.color.length === 4) {
              record(p.color, true, true, page);
              noteUse(p, true, inside);
              const heavy = p.color.filter((v) => v >= 0.7).length;
              if (inside && heavy >= 3) addMarker('rich-black', textBox(), lt('4C text', '4色の文字'), true);
            }
            if (inside && p.reg >= REG_SOLID) {
              registrationUses++;
              addMarker('four-color', textBox(), lt('Registration color text', 'レジストレーションカラーの文字'), true);
            }
            if (p.isSep) addMarker('spot', textBox(), lt('Spot color text', '特色の文字'), true);
            if (p.space === 'rgb') addMarker('rgb', textBox(), lt('RGB text', 'RGBの文字'), true);
            const font = curFont ? res.fonts[curFont] : undefined;
            if (font && !font.embedded) addMarker('font', textBox(), font.baseFont ?? lt('Unembedded', '未埋め込み'), true);
            if (overprint(false) && !isWhite(p)) {
              addMarker('overprint', textBox(), lt('Overprint (text)', 'オーバープリント (文字)'), true);
            } else if (overprint(false) && isWhite(p)) {
              whiteFillWithGs++;
              addMarker('white-op', textBox(), lt('White overprint (text)', '白ノセ (文字)'), true);
            }
            break;
          }
          default: break;
        }
        nums.length = 0;
        lastName = null;
      }
    } catch {
      // tolerate malformed streams — partial stats are still useful
    }
  };

  const result = (): ContentStats => ({
    rgbOps,
    grayOps,
    rgbImages,
    cmykFills: [...cmykMap.values()],
    richBlackText: richText,
    overTacColors: [],
    whiteFillWithGs,
    minLineWidthPt: minLW,
    hairlineCount,
    registrationUses,
    markers,
  });

  return { run, result, visitedForms };
}

// Interpret a flat list of content streams against document-wide resource
// names. Used when the page tree is unavailable (and by the quick pre-check).
export function interpretContent(
  streams: ContentStreamInput[],
  docHasOverprint: boolean,
  // colorspace resource name -> kind (resolved by rawScan; e.g. CS0 -> cmyk for
  // Illustrator's ICCBased CMYK). Without this, `/CS0 cs 0 0 0 0 scn` would be
  // unclassifiable and AI/InDesign colors would go undetected.
  csNames: ResourceSet['cs'] = {},
  // font resource name -> embedded? for locating text set in non-embedded fonts
  fontNames: ResourceSet['fonts'] = {},
  // ExtGState resource name -> overprint switches
  gsNames: ResourceSet['gs'] = {},
): ContentStats {
  const interp = createInterp(docHasOverprint, null);
  const res: ResourceNames = { cs: csNames, fonts: fontNames, gs: gsNames };
  for (const input of streams) {
    const src = typeof input === 'string' ? input : input.text;
    const page = typeof input === 'string' ? 1 : Math.max(1, input.page);
    interp.run(src, { page, res, state: initialState(), markers: true, depth: 0 });
  }
  return interp.result();
}

// Interpret a scanned document page by page: each page's content runs against
// that page's own resources (the same name can mean a different font, colour
// space or ExtGState on another page), and form XObjects are entered where
// they are painted, so their findings land on the right page at the right
// position. Falls back to the flat interpretation when rawScan could not walk
// the page tree.
export function interpretScan(raw: RawScanResult): ContentStats {
  if (!raw.pages) {
    return interpretContent(raw.contentStreams, raw.scan.overprintTrue, raw.csNames, raw.fontNames, raw.gsNames);
  }
  const interp = createInterp(raw.scan.overprintTrue, raw.xobject);
  const pageObjs = new Set<number>();
  raw.pages.forEach((pg, i) => {
    for (const n of pg.contentObjs) pageObjs.add(n);
    interp.run(pg.text, { page: i + 1, res: pg.res, state: initialState(), markers: true, depth: 0, area: artworkArea(pg.boxes), unit: pg.userUnit });
  });
  // Drawing code no page reached (tiling patterns, annotation appearances,
  // Type 3 glyphs, unused forms): its colours still count, but it has no
  // known place on a page, so it produces no markers.
  const globalRes: ResourceNames = { cs: raw.csNames, fonts: raw.fontNames, gs: raw.gsNames };
  for (const s of raw.contentLike) {
    if (pageObjs.has(s.objNum) || interp.visitedForms.has(s.objNum)) continue;
    interp.run(s.text, {
      page: 1, res: raw.resourcesOf(s.objNum) ?? globalRes,
      state: initialState(), markers: false, depth: 0,
    });
  }
  return interp.result();
}
