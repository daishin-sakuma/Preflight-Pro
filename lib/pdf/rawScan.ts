// Byte-level PDF scanner.
// Reads the object graph directly from the file bytes: top-level objects, the
// objects packed into compressed object streams (/Type /ObjStm, PDF 1.5+), and
// every textual stream (FlateDecode inflated under a size budget). On top of
// that it resolves the page tree — page order, inherited boxes, /Rotate and
// each page's own /Resources — so preflight features pdf.js does not expose
// (raw colour operators, TrimBox, overprint ExtGStates, font embedding) can be
// attributed to the right page.

import { Inflate } from 'pako';
import { LocalizedError, lt, type LText } from '../i18n.ts';
import type { PdfScan } from '../types.ts';
import { MAX_FILE_BYTES } from '../types.ts';

const td = new TextDecoder('latin1');

// `reg`: the registration colour (/Separation /All) — ink on every plate
export interface CsInfo { kind: 'cmyk' | 'rgb' | 'gray' | 'sep' | 'other'; reg?: true }
export interface FontInfo { embedded: boolean; baseFont: string | null }
// Overprint switches of one ExtGState. `fill` / `stroke`: true/false when the
// dict sets that parameter, null when it leaves it untouched. `overprint` is
// the "any on" summary.
export interface GsInfo { overprint: boolean; fill?: boolean | null; stroke?: boolean | null }

// Resource names as one content stream sees them (a page's, or a form's own).
export interface ResourceSet {
  cs: Record<string, CsInfo>;
  fonts: Record<string, FontInfo>;
  gs: Record<string, GsInfo>;
  xobj: Record<string, number>;      // XObject name -> object number
}

export interface PageBoxes {
  media?: number[]; crop?: number[]; trim?: number[]; bleed?: number[]; art?: number[];
}

export interface PageInfo {
  boxes: PageBoxes;                  // unrotated user space, inheritance applied
  rotate: number;                    // 0 / 90 / 180 / 270 (clockwise)
  // /UserUnit: the size of one user-space unit in 1/72 inch (default 1). Every
  // length in user space — the boxes above, placed sizes, line widths — is
  // this many points on paper. Not inherited (ISO 32000-1 Table 30).
  userUnit: number;
  contentObjs: number[];             // content stream object numbers, in order
  text: string;                      // decoded content streams, concatenated
  res: ResourceSet;
}

// What an XObject name resolves to when a content stream paints it with `Do`.
export type XObjectInfo =
  | { type: 'form'; text: string; matrix: number[] | null; res: ResourceSet | null }
  | { type: 'image'; cs: CsInfo['kind'] | null; mask: boolean };

export interface RawScanResult {
  scan: PdfScan;
  // Pages in document order, or null when the page tree could not be walked
  // (damaged / encrypted structure) — callers then fall back to the
  // document-wide lists below.
  pages: PageInfo[] | null;
  xobject: (objNum: number) => XObjectInfo | null;
  // every decoded stream that looks like drawing code (page contents, forms,
  // patterns, appearance streams …) with its owning object number
  contentLike: { objNum: number; text: string }[];
  resourcesOf: (objNum: number) => ResourceSet | null;
  // decoded text of likely content streams with best-effort page attribution
  contentStreams: { text: string; page: number }[];
  csNames: Record<string, CsInfo>;   // document-wide name maps (first match wins)
  fontNames: Record<string, FontInfo>;
  gsNames: Record<string, GsInfo>;
  gradientCmyk: { c: number; m: number; y: number; k: number }[]; // Type-2 fn stops
  boxes: {
    media: number[][]; trim: number[][]; bleed: number[][];
    crop: number[][]; art: number[][];
  };
  // Illustrator records the true (largest) artboard size in XMP, even when it
  // exceeds the PDF page ceiling of 14400pt (5080mm) and the PDF boxes get
  // clamped. Recovered in mm; null if not an Illustrator file / not present.
  aiArtboard: { wMm: number; hMm: number } | null;
  notes: LText[];                    // non-blocking scan notes for the user
}

// ---- limits -----------------------------------------------------------------

// A latin1 decode of the file becomes one JS string; engines cap string length
// at roughly 512M characters, so larger files cannot be scanned at all.
export const MAX_SCAN_BYTES = MAX_FILE_BYTES;
// Decompression budget. A crafted stream of a few KB can inflate to gigabytes,
// so output is capped per stream and for the whole file.
const MAX_STREAM_OUT = 64 * 1024 * 1024;
const MAX_TOTAL_OUT = 256 * 1024 * 1024;
const MAX_DICT_LEN = 400_000;
const MAX_PAGES = 20_000;

// ---- small parsers ----------------------------------------------------------

const isWs = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;

function skipWs(s: string, p: number): number {
  while (p < s.length && isWs(s.charCodeAt(p))) p++;
  return p;
}

// index of the `)` closing the literal string opened at s[p], or -1
function stringEnd(s: string, p: number, end: number): number {
  let depth = 0;
  for (let i = p; i < end; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x5c) i++;                       // backslash escape
    else if (c === 0x28) depth++;
    else if (c === 0x29) { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// index just past the `>>` (or `]`) that closes the dict / array opened at
// s[p], or -1 when it is not closed within the scan limit
function compoundEnd(s: string, p: number, limit = MAX_DICT_LEN): number {
  const end = Math.min(s.length, p + limit);
  let dict = 0, arr = 0;
  for (let i = p; i < end; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x3c) {                          // <
      if (s.charCodeAt(i + 1) === 0x3c) { dict++; i++; }
      else {                                   // hex string
        const e = s.indexOf('>', i + 1);
        if (e === -1 || e >= end) return -1;
        i = e;
      }
    } else if (c === 0x3e) {                   // >
      if (s.charCodeAt(i + 1) === 0x3e) {
        dict--; i++;
        if (dict <= 0 && arr <= 0) return i + 1;
      }
    } else if (c === 0x5b) {                   // [
      arr++;
    } else if (c === 0x5d) {                   // ]
      arr--;
      if (arr <= 0 && dict <= 0) return i + 1;
    } else if (c === 0x28) {                   // (
      const e = stringEnd(s, i, end);
      if (e === -1) return -1;
      i = e;
    } else if (c === 0x25) {                   // % comment
      while (i < end && s.charCodeAt(i) !== 10 && s.charCodeAt(i) !== 13) i++;
    }
  }
  return -1;
}

type Val =
  | { t: 'dict'; s: string }
  | { t: 'array'; s: string }
  | { t: 'ref'; n: number }
  | { t: 'other'; s: string };

const REF_HEAD = /^(\d+)\s+\d+\s+R(?![A-Za-z0-9])/;
const NAME_END = /[\s()<>\[\]{}/%]/;

// Parse the value that starts at s[p]. Returns it with the index just past it.
function readVal(s: string, p0: number): [Val, number] | null {
  const p = skipWs(s, p0);
  if (p >= s.length) return null;
  const c = s[p];
  if (c === '<' && s[p + 1] === '<') {
    const e = compoundEnd(s, p);
    return e === -1 ? null : [{ t: 'dict', s: s.slice(p, e) }, e];
  }
  if (c === '[') {
    const e = compoundEnd(s, p);
    return e === -1 ? null : [{ t: 'array', s: s.slice(p, e) }, e];
  }
  if (c === '(') {
    const e = stringEnd(s, p, s.length);
    return e === -1 ? null : [{ t: 'other', s: s.slice(p, e + 1) }, e + 1];
  }
  if (c === '<') {
    const e = s.indexOf('>', p);
    return e === -1 ? null : [{ t: 'other', s: s.slice(p, e + 1) }, e + 1];
  }
  const ref = REF_HEAD.exec(s.slice(p, p + 32));
  if (ref) return [{ t: 'ref', n: +ref[1] }, p + ref[0].length];
  let e = c === '/' ? p + 1 : p;
  while (e < s.length && !NAME_END.test(s[e])) e++;
  if (e === p) return null;
  return [{ t: 'other', s: s.slice(p, e) }, e];
}

// Top-level entries of a dict (`<< /Key value … >>`). Keys nested inside inner
// dicts are deliberately not returned — `/ColorSpace` inside an inline shading
// must not be mistaken for the resource category of the same name.
function dictEntries(d: string): Map<string, Val> {
  const out = new Map<string, Val>();
  let p = skipWs(d, 0);
  if (!d.startsWith('<<', p)) return out;
  p += 2;
  for (let guard = 0; guard < 20000; guard++) {
    p = skipWs(d, p);
    if (p >= d.length || d[p] !== '/') break;
    let e = p + 1;
    while (e < d.length && !NAME_END.test(d[e])) e++;
    const key = d.slice(p + 1, e);
    const v = readVal(d, e);
    if (!v) break;
    if (!out.has(key)) out.set(key, v[0]);
    p = v[1];
  }
  return out;
}

const refsIn = (s: string): number[] =>
  [...s.matchAll(/(\d+)\s+\d+\s+R(?![A-Za-z0-9])/g)].map((m) => +m[1]);

// PDF names escape bytes as #XX. The bytes are UTF-8 in modern files but
// Shift_JIS (or MacRoman) in a lot of Japanese DTP output, so a plain
// percent-decode throws on them. Decode by trying the likely encodings in turn.
export function decodePdfName(name: string): string {
  if (!name.includes('#')) return name;
  const bytes: number[] = [];
  for (let i = 0; i < name.length; i++) {
    const hex = name[i] === '#' ? name.slice(i + 1, i + 3) : '';
    if (/^[0-9a-fA-F]{2}$/.test(hex)) { bytes.push(parseInt(hex, 16)); i += 2; }
    else bytes.push(name.charCodeAt(i) & 0xff);
  }
  const buf = new Uint8Array(bytes);
  for (const enc of ['utf-8', 'shift_jis']) {
    try { return new TextDecoder(enc, { fatal: true }).decode(buf); } catch { /* next encoding */ }
  }
  return td.decode(buf);
}

// XMP length units -> mm
const XMP_UNIT_MM: Record<string, number> = {
  Millimeters: 1, Centimeters: 10, Inches: 25.4,
  Points: 25.4 / 72, Picas: 25.4 / 6, Pixels: 25.4 / 72,
};

// Read xmpTPg:MaxPageSize (the largest artboard) from the plaintext XMP packet.
// Handles both the attribute form (stDim:w="…") and the nested-element form.
function parseAiArtboard(raw: string): { wMm: number; hMm: number } | null {
  const el = raw.match(/<xmpTPg:MaxPageSize\b[\s\S]*?(?:\/>|<\/xmpTPg:MaxPageSize>)/);
  if (!el) return null;
  const block = el[0];
  const num = (name: string): number | null => {
    const a = block.match(new RegExp(`stDim:${name}\\s*=\\s*"([\\d.]+)"`));
    if (a) return +a[1];
    const e = block.match(new RegExp(`<stDim:${name}>\\s*([\\d.]+)\\s*</stDim:${name}>`));
    return e ? +e[1] : null;
  };
  const w = num('w'), h = num('h');
  if (w == null || h == null || !(w > 0) || !(h > 0)) return null;
  const um = block.match(/stDim:unit\s*=\s*"([^"]+)"/) ?? block.match(/<stDim:unit>\s*([^<\s]+)\s*<\/stDim:unit>/);
  const k = XMP_UNIT_MM[um?.[1] ?? 'Points'] ?? XMP_UNIT_MM.Points;
  return { wMm: w * k, hMm: h * k };
}

function printableRatio(s: string): number {
  if (!s.length) return 0;
  let p = 0;
  const n = Math.min(s.length, 2000);
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) p++;
  }
  return p / n;
}

const CONTENT_RE = /(^|[\s>])(q|Q|BT|ET|re|cm|Do|Tj|TJ|gs|scn?|k|K|rg|RG|w)(\s|$)/;

const BOX_NUMS = '\\[\\s*([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)\\s*\\]';

const normBox = (b: number[]): number[] =>
  [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];

// Inflate with an output cap. Returns the bytes, 'over' when the cap was hit,
// or null when the data is not a usable Flate stream. A stream that breaks
// part-way keeps what was recovered (viewers are equally tolerant).
function inflateCapped(span: Uint8Array, cap: number): Uint8Array | 'over' | null {
  const inf = new Inflate();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let over = false;
  inf.onData = (chunk) => {
    const c = chunk as Uint8Array;
    total += c.length;
    if (total > cap) { over = true; throw new Error('inflate budget exceeded'); }
    chunks.push(c);
  };
  try { inf.push(span, true); } catch { /* aborted (budget) or corrupt input */ }
  if (over) return 'over';
  if (!total) return null;
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

const NON_FLATE = /\/(?:DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode|LZWDecode|ASCII85Decode|ASCIIHexDecode|RunLengthDecode|Crypt|DCT|JPX|CCF|LZW|A85|AHx|RL)\b/;

// colorant names of the four process plates: a Separation / DeviceN that names
// only these is ordinary CMYK output, not a spot colour
const PROCESS_INKS = ['Cyan', 'Magenta', 'Yellow', 'Black'];

export function rawScanPdf(bytes: Uint8Array): RawScanResult {
  if (bytes.length > MAX_SCAN_BYTES) {
    const mb = Math.round(bytes.length / 1024 / 1024), max = Math.round(MAX_SCAN_BYTES / 1024 / 1024);
    throw new LocalizedError(lt(
      `This PDF is ${mb}MB, which is larger than the browser can analyze (limit about ${max}MB). Split the file, or export with image compression enabled.`,
      `この PDF は ${mb}MB あり、ブラウザで解析できる大きさ (約 ${max}MB) を超えています。ファイルを分割するか、画像を圧縮して書き出してください。`,
    ));
  }
  const raw = td.decode(bytes);
  const notes: LText[] = [];

  const objMap = new Map<number, string>();          // object number -> dict / array / value text
  const decoded = new Map<number, string>();         // stream object number -> decoded text
  const parts: string[] = [raw];                     // every text the feature scans look at
  const contentLike: { objNum: number; text: string }[] = [];
  let budget = MAX_TOTAL_OUT;
  let overBudget = false;

  const handleStream = (num: number, dict: string, ds: number, de: number) => {
    // image samples, font programs and cross-reference data are never text:
    // skipping them avoids inflating by far the largest streams in the file
    if (/\/Subtype\s*\/Image\b/.test(dict)) return;
    if (/\/Type\s*\/XRef\b/.test(dict)) return;
    if (/\/Length[123]\b/.test(dict) || /\/Subtype\s*\/(?:Type1C|CIDFontType0C|OpenType)\b/.test(dict)) return;
    const fm = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(dict);
    const filter = fm ? fm[1] : '';
    if (NON_FLATE.test(filter)) return;
    // PNG / TIFF predictors would need un-filtering first (in practice only
    // cross-reference streams use them)
    if (/\/Predictor\s+(?:[2-9]|1\d)\b/.test(dict)) return;
    if (budget <= 0) { overBudget = true; return; }

    const span = bytes.subarray(ds, de);
    let text: string | null = null;
    // always try Flate first: /Filter may be an indirect reference we did not
    // resolve, and a non-Flate body fails on its first bytes at no cost
    {
      const out = inflateCapped(span, Math.min(MAX_STREAM_OUT, budget));
      if (out === 'over') { overBudget = true; return; }
      if (out) { budget -= out.length; text = td.decode(out); }
    }
    if (text === null && !filter) {
      // no filter: the stream is stored as plain text
      if (span.length > Math.min(MAX_STREAM_OUT, budget)) { overBudget = true; return; }
      const t = td.decode(span);
      if (printableRatio(t) > 0.85) { budget -= span.length; text = t; }
    }
    if (text === null) return;

    if (/\/Type\s*\/ObjStm\b/.test(dict)) {
      // compressed object stream: "num offset" pairs, then the objects
      // themselves (no `obj` / `endobj` keywords around them)
      const n = +(/\/N\s+(\d+)/.exec(dict)?.[1] ?? 0);
      const first = +(/\/First\s+(\d+)/.exec(dict)?.[1] ?? 0);
      if (n > 0 && first > 0 && first <= text.length) {
        const head = text.slice(0, first).match(/\d+/g) ?? [];
        const count = Math.min(n, head.length >> 1);
        for (let i = 0; i < count; i++) {
          const start = first + +head[i * 2 + 1];
          const stop = i + 1 < count ? first + +head[i * 2 + 3] : text.length;
          if (start < stop && stop <= text.length) objMap.set(+head[i * 2], text.slice(start, stop));
        }
      }
      parts.push(text);
      return;
    }
    if (printableRatio(text) > 0.7) {
      parts.push(text);
      decoded.set(num, text);
      if (CONTENT_RE.test(text.slice(0, 4000)) || CONTENT_RE.test(text)) contentLike.push({ objNum: num, text });
    }
  };

  // ---- walk every `N G obj`, in file order (a later definition of the same
  // object number — incremental update — replaces the earlier one) ----
  {
    const objRe = /(\d+)\s+\d+\s+obj\b/g;
    let m: RegExpExecArray | null;
    while ((m = objRe.exec(raw)) !== null) {
      const num = +m[1];
      const p = skipWs(raw, objRe.lastIndex);
      const dEnd = raw.startsWith('<<', p) ? compoundEnd(raw, p) : -1;
      if (dEnd === -1) {
        // array / number / name / string object (or an unterminated dict)
        const e = raw.indexOf('endobj', p);
        const stop = e === -1 ? Math.min(raw.length, p + 20000) : Math.min(e, p + MAX_DICT_LEN);
        objMap.set(num, raw.slice(p, stop));
        objRe.lastIndex = stop;
        continue;
      }
      const dict = raw.slice(p, dEnd);
      objMap.set(num, dict);
      objRe.lastIndex = dEnd;
      const q = skipWs(raw, dEnd);
      if (!raw.startsWith('stream', q)) continue;
      let ds = q + 6;
      if (raw[ds] === '\r') ds++;
      if (raw[ds] === '\n') ds++;
      // prefer the declared /Length (binary data may contain "endstream")
      let de = -1;
      const lm = /\/Length\s+(\d+)(?!\d|\s+\d+\s+R)/.exec(dict);
      if (lm) {
        const cand = ds + +lm[1];
        if (cand <= raw.length && raw.startsWith('endstream', skipWs(raw, cand))) de = cand;
      }
      if (de === -1) {
        const e = raw.indexOf('endstream', ds);
        if (e === -1) break;
        de = e;
        // trim the EOL before `endstream` (inflate rejects trailing bytes)
        while (de > ds && '\r\n \t'.includes(raw[de - 1])) de--;
      }
      objRe.lastIndex = Math.max(objRe.lastIndex, de);  // never match inside stream data
      handleStream(num, dict, ds, de);
    }
  }
  if (overBudget) {
    notes.push(lt(
      'This PDF expands beyond the in-browser analysis budget (some streams were too large to decode), so color, ink and overprint findings may be incomplete.',
      'この PDF は展開後のサイズがブラウザ内で解析できる上限を超えています (一部のストリームは大きすぎて展開できませんでした)。そのため、カラー・インキ量・オーバープリントの判定は不完全な可能性があります。',
    ));
  }

  // feature scans run over each text separately — never one concatenated
  // corpus, which doubled peak memory and could exceed the string-length limit
  const has = (re: RegExp) => parts.some((s) => re.test(s));
  const each = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    for (const s of parts) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(s)) !== null) {
        fn(m);
        if (m[0] === '') re.lastIndex++;
      }
    }
  };

  // ---- value resolution through the object graph ----
  const bodyOf = (n: number): string => (objMap.get(n) ?? '').trimStart();
  const asDict = (v: Val | undefined, depth = 0): string | null => {
    if (!v || depth > 4) return null;
    if (v.t === 'dict') return v.s;
    if (v.t !== 'ref') return null;
    const b = bodyOf(v.n);
    if (b.startsWith('<<')) {
      const e = compoundEnd(b, 0);
      return e === -1 ? b : b.slice(0, e);
    }
    const r = REF_HEAD.exec(b);
    return r ? asDict({ t: 'ref', n: +r[1] }, depth + 1) : null;
  };
  const asArray = (v: Val | undefined, depth = 0): string | null => {
    if (!v || depth > 4) return null;
    if (v.t === 'array') return v.s;
    if (v.t !== 'ref') return null;
    const b = bodyOf(v.n);
    if (b.startsWith('[')) {
      const e = compoundEnd(b, 0);
      return e === -1 ? b : b.slice(0, e);
    }
    const r = REF_HEAD.exec(b);
    return r ? asArray({ t: 'ref', n: +r[1] }, depth + 1) : null;
  };
  const valText = (v: Val | undefined): string =>
    !v ? '' : v.t === 'ref' ? bodyOf(v.n) : v.s;

  // ---- colour spaces ----
  let iccCmyk = false, iccRgb = false;
  const classifyCs = (body: string, depth = 0): CsInfo => {
    const b = body.trimStart();
    if (depth > 4 || !b) return { kind: 'other' };
    const ref = REF_HEAD.exec(b);
    if (ref) return classifyCs(bodyOf(+ref[1]), depth + 1);
    const byName = (n: string): CsInfo['kind'] =>
      n === 'DeviceCMYK' || n === 'CMYK' ? 'cmyk'
        : n === 'DeviceRGB' || n === 'RGB' || n === 'CalRGB' ? 'rgb'
          : n === 'DeviceGray' || n === 'G' || n === 'CalGray' ? 'gray'
            : 'other';
    if (b[0] === '/') return { kind: byName(/^\/([A-Za-z0-9]+)/.exec(b)?.[1] ?? '') };
    const fam = /^\[\s*\/([A-Za-z0-9]+)/.exec(b);
    if (fam) {
      const rest = b.slice(fam[0].length);
      switch (fam[1]) {
        case 'ICCBased': {
          const r = REF_HEAD.exec(rest.trimStart());
          const n = r ? /\/N\s+(\d)/.exec(bodyOf(+r[1])) : null;
          if (!n) return { kind: 'other' };
          const kind: CsInfo['kind'] = n[1] === '4' ? 'cmyk' : n[1] === '3' ? 'rgb' : 'gray';
          if (kind === 'cmyk') iccCmyk = true;
          if (kind === 'rgb') iccRgb = true;
          return { kind };
        }
        case 'Separation': {
          // /All (registration) and /None are not spot inks, and neither is a
          // single process plate (/Black is how many tools write K-only text)
          const nm = /^\s*\/([^\s/\]<>()\[]+)/.exec(rest)?.[1];
          if (nm === 'All') return { kind: 'other', reg: true };
          return { kind: nm === 'None' || (nm !== undefined && PROCESS_INKS.includes(nm)) ? 'other' : 'sep' };
        }
        case 'DeviceN': {
          const names = /^\s*\[([^\]]*)\]/.exec(rest)?.[1].match(/\/[^\s/\]]+/g) ?? [];
          const spot = names.some((n) => n !== '/None' && !PROCESS_INKS.includes(n.slice(1)));
          return { kind: spot ? 'sep' : 'other' };
        }
        case 'Indexed': case 'I':
          return classifyCs(rest, depth + 1);    // judged by its base space
        default:
          return { kind: byName(fam[1]) };
      }
    }
    // not a recognisable colour-space value: fall back to what it mentions
    if (/\/Separation|\/DeviceN/.test(b)) return { kind: 'sep' };
    if (/\/DeviceCMYK/.test(b)) return { kind: 'cmyk' };
    if (/\/DeviceRGB|\/CalRGB/.test(b)) return { kind: 'rgb' };
    if (/\/DeviceGray|\/CalGray/.test(b)) return { kind: 'gray' };
    return { kind: 'other' };
  };

  // ---- fonts ----
  const HAS_FONT_FILE = /\/FontFile[23]?(?![A-Za-z0-9])/;
  const usedDescriptors = new Set<number>();   // descriptors reached from a font object
  const resolveFont = (body: string, depth = 0): FontInfo | null => {
    if (depth > 3 || !/\/Type\s*\/Font\b|\/BaseFont/.test(body)) return null;
    const bf = body.match(/\/BaseFont\s*\/([^\s/\]<>()]+)/);
    let baseFont = bf ? decodePdfName(bf[1]).replace(/^[A-Z]{6}\+/, '') : null;
    const fd = body.match(/\/FontDescriptor\s+(\d+)\s+\d+\s+R/);
    const desc = fd ? bodyOf(+fd[1]) : '';
    if (fd) {
      usedDescriptors.add(+fd[1]);
      if (!baseFont) {
        const fn = desc.match(/\/FontName\s*\/([^\s/\]<>()]+)/);
        if (fn) baseFont = decodePdfName(fn[1]).replace(/^[A-Z]{6}\+/, '');
      }
    }
    // Type 3 fonts carry their glyphs as drawing code — nothing to embed, even
    // when they come with a descriptor (Chrome / Skia writes one without a
    // font file)
    if (/\/Subtype\s*\/Type3\b/.test(body)) return { embedded: true, baseFont };
    if (fd) return { embedded: HAS_FONT_FILE.test(desc), baseFont };
    const df = body.match(/\/DescendantFonts\s*\[?\s*(\d+)\s+\d+\s+R/);
    if (df) {
      let child = bodyOf(+df[1]);
      if (child.startsWith('[')) {                 // indirect array of descendants
        const r = REF_HEAD.exec(child.slice(1).trimStart());
        child = r ? bodyOf(+r[1]) : '';
      }
      const c = resolveFont(child, depth + 1);
      if (c) return { embedded: c.embedded, baseFont: baseFont ?? c.baseFont };
    }
    // no descriptor (standard-14 etc.) and no embedded file in the dict itself
    return { embedded: HAS_FONT_FILE.test(body), baseFont };
  };

  // ---- ExtGState overprint ----
  const gsInfo = (body: string): GsInfo => {
    const OP = /\/OP\s+(true|false)/.exec(body)?.[1];
    const op = /\/op\s+(true|false)/.exec(body)?.[1];
    // /OP alone governs both stroking and non-stroking (ISO 32000-1 table 58)
    const stroke = OP ? OP === 'true' : null;
    const fill = op ? op === 'true' : stroke;
    return { overprint: !!stroke || !!fill, fill, stroke };
  };

  // ---- per-content-stream resources ----
  const resCache = new Map<string, ResourceSet>();
  const buildResources = (resDict: string | null): ResourceSet | null => {
    if (!resDict) return null;
    const cached = resCache.get(resDict);
    if (cached) return cached;
    const res: ResourceSet = { cs: {}, fonts: {}, gs: {}, xobj: {} };
    resCache.set(resDict, res);
    const top = dictEntries(resDict);
    const cat = (key: string) => {
      const d = asDict(top.get(key));
      return d ? dictEntries(d) : new Map<string, Val>();
    };
    for (const [name, v] of cat('ColorSpace')) {
      const info = classifyCs(valText(v));
      if (info.kind !== 'other' || info.reg) res.cs[name] = info;
    }
    for (const [name, v] of cat('Font')) {
      const f = resolveFont(asDict(v) ?? valText(v));
      if (f) res.fonts[name] = f;
    }
    for (const [name, v] of cat('ExtGState')) {
      const d = asDict(v);
      if (d) res.gs[name] = gsInfo(d);
    }
    for (const [name, v] of cat('XObject')) {
      if (v.t === 'ref') res.xobj[name] = v.n;
    }
    return res;
  };
  const resourcesOf = (objNum: number): ResourceSet | null => {
    const d = bodyOf(objNum);
    return d.startsWith('<<') ? buildResources(asDict(dictEntries(d).get('Resources'))) : null;
  };

  const xobjCache = new Map<number, XObjectInfo | null>();
  const xobject = (objNum: number): XObjectInfo | null => {
    if (xobjCache.has(objNum)) return xobjCache.get(objNum)!;
    let info: XObjectInfo | null = null;
    const d = bodyOf(objNum);
    if (d.startsWith('<<')) {
      const top = dictEntries(d);
      const sub = top.get('Subtype');
      const subtype = sub?.t === 'other' ? sub.s : '';
      if (subtype === '/Form') {
        const text = decoded.get(objNum);
        if (text !== undefined) {
          const mx = asArray(top.get('Matrix'))?.match(/[-+\d.]+/g)?.map(Number) ?? null;
          info = {
            type: 'form', text,
            matrix: mx && mx.length === 6 && mx.every(Number.isFinite) ? mx : null,
            res: buildResources(asDict(top.get('Resources'))),
          };
        }
      } else if (subtype === '/Image') {
        const mask = valText(top.get('ImageMask')) === 'true';
        const cs = top.get('ColorSpace');
        info = { type: 'image', cs: mask || !cs ? null : classifyCs(valText(cs)).kind, mask };
      }
    }
    xobjCache.set(objNum, info);
    return info;
  };

  // ---- page tree: order, inherited attributes, per-page resources ----
  const boxFrom = (v: Val | undefined): number[] | undefined => {
    const a = asArray(v);
    const n = a?.match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g)?.map(Number);
    return n && n.length >= 4 && n.slice(0, 4).every(Number.isFinite) ? normBox(n.slice(0, 4)) : undefined;
  };
  const userUnitOf = (v: Val | undefined): number => {
    const n = v ? parseFloat(valText(v)) : NaN;
    return Number.isFinite(n) && n > 0 ? n : 1;
  };
  const walkPages = (): PageInfo[] | null => {
    // the catalog: last /Root in the file (trailer or cross-reference stream)
    let root = -1;
    for (const m of raw.matchAll(/\/Root\s+(\d+)\s+\d+\s+R/g)) root = +m[1];
    if (root === -1) return null;
    const pagesRef = dictEntries(bodyOf(root)).get('Pages');
    if (!pagesRef || pagesRef.t !== 'ref') return null;

    const pages: PageInfo[] = [];
    const seen = new Set<number>();
    interface Inherited { media?: number[]; crop?: number[]; rotate: number; res: string | null }
    const visit = (num: number, inh: Inherited, depth: number) => {
      if (seen.has(num) || depth > 60 || pages.length >= MAX_PAGES) return;
      seen.add(num);
      const d = bodyOf(num);
      if (!d.startsWith('<<')) return;
      const top = dictEntries(d);
      const rot = top.get('Rotate');
      const rotN = rot ? parseInt(valText(rot), 10) : NaN;
      const cur: Inherited = {
        media: boxFrom(top.get('MediaBox')) ?? inh.media,
        crop: boxFrom(top.get('CropBox')) ?? inh.crop,
        rotate: Number.isFinite(rotN) ? ((rotN % 360) + 360) % 360 : inh.rotate,
        res: asDict(top.get('Resources')) ?? inh.res,
      };
      const kids = asArray(top.get('Kids'));
      if (kids !== null) {
        for (const k of refsIn(kids)) visit(k, cur, depth + 1);
        return;
      }
      // leaf page
      const cv = top.get('Contents');
      let contentObjs: number[] = [];
      if (cv?.t === 'ref') {
        contentObjs = decoded.has(cv.n) ? [cv.n] : refsIn(asArray(cv) ?? '');
        if (!contentObjs.length) contentObjs = [cv.n];
      } else if (cv?.t === 'array') {
        contentObjs = refsIn(cv.s);
      }
      pages.push({
        boxes: {
          media: cur.media, crop: cur.crop,
          trim: boxFrom(top.get('TrimBox')),
          bleed: boxFrom(top.get('BleedBox')),
          art: boxFrom(top.get('ArtBox')),
        },
        rotate: cur.rotate % 90 === 0 ? cur.rotate : 0,
        userUnit: userUnitOf(top.get('UserUnit')),
        contentObjs,
        text: contentObjs.map((n) => decoded.get(n) ?? '').join('\n'),
        res: buildResources(cur.res) ?? { cs: {}, fonts: {}, gs: {}, xobj: {} },
      });
    };
    visit(pagesRef.n, { rotate: 0, res: null }, 0);
    return pages.length ? pages : null;
  };
  let pages: PageInfo[] | null = null;
  try { pages = walkPages(); } catch { pages = null; }
  if (pages) {
    // drawing code that exists but could not be decoded (encrypted file, or a
    // stream encoding other than Flate): say so instead of reporting "clean"
    const blind = pages.filter((pg) => pg.contentObjs.length > 0 && pg.text.trim() === '').length;
    if (blind > 0) {
      const all = blind === pages.length;
      notes.push(lt(
        `The drawing code of ${all ? 'this PDF' : `${blind} of ${pages.length} pages`} could not be decoded ` +
        '(encrypted, or stored with an encoding this tool does not read), so color, ink, overprint and line-width findings there are incomplete.',
        `${all ? 'この PDF' : `${pages.length} ページ中 ${blind} ページ`}の描画内容を読み取れませんでした ` +
        '(暗号化されているか、このツールが対応していない形式で格納されています)。該当部分のカラー・インキ量・オーバープリント・線幅の判定は不完全です。',
      ));
    }
  }

  // ---- page attribution for the flat stream list ----
  const objToPage = new Map<number, number>();
  if (pages) {
    pages.forEach((pg, i) => {
      for (const n of pg.contentObjs) if (!objToPage.has(n)) objToPage.set(n, i + 1);
    });
  } else {
    // no page tree: take /Contents refs in the order page dicts appear
    let pageNo = 0;
    each(/\/Type\s*\/Page\b(?!s)[\s\S]{0,900}/g, (m) => {
      pageNo++;
      const single = m[0].match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      const list = single ? [+single[1]] : refsIn(m[0].match(/\/Contents\s*\[([^\]]*)\]/)?.[1] ?? '');
      for (const n of list) if (!objToPage.has(n)) objToPage.set(n, pageNo);
    });
  }
  const contentStreams = contentLike.map((s) => ({ text: s.text, page: objToPage.get(s.objNum) ?? 1 }));

  // ---- document-wide resource name maps (used when a stream's own resources
  // are unknown). A name can mean different things on different pages; the
  // first definition wins here, the per-page sets above are exact. ----
  const csNames: Record<string, CsInfo> = {};
  const fontNames: Record<string, FontInfo> = {};
  const gsNames: Record<string, GsInfo> = {};
  each(/\/([A-Za-z][\w.+-]{0,40})\s+(\d+)\s+\d+\s+R/g, (m) => {
    const name = m[1];
    const body = objMap.get(+m[2]);
    if (!body) return;
    if (csNames[name] === undefined &&
        /\/ICCBased|\/Separation|\/DeviceN|\/Device(?:CMYK|RGB|Gray)|\/CalRGB|\/Indexed/.test(body) &&
        !/\/Type\s*\/|\/Subtype\s*\//.test(body.slice(0, 200))) {
      const info = classifyCs(body);
      if (info.kind !== 'other' || info.reg) csNames[name] = info;
    }
    if (fontNames[name] === undefined && /\/Type\s*\/Font\b/.test(body)) {
      const r = resolveFont(body);
      if (r) fontNames[name] = r;
    }
    if (gsNames[name] === undefined &&
        (/\/Type\s*\/ExtGState\b/.test(body) || /\/(?:OP|op)\s+(?:true|false)/.test(body)) &&
        !/\/Type\s*\/(?:Page|Font|XObject|Catalog)\b/.test(body)) {
      gsNames[name] = gsInfo(body);
    }
  });
  each(/\/([A-Za-z][\w.+-]{0,40})\s*(\[\s*\/ICCBased\s+\d+\s+\d+\s+R\s*\])/g, (m) => {
    if (csNames[m[1]] !== undefined) return;
    const info = classifyCs(m[2]);
    if (info.kind !== 'other') csNames[m[1]] = info;
  });
  each(/\/([A-Za-z][\w.+-]{0,40})\s*<<([^<>]{0,400})>>/g, (m) => {
    if (gsNames[m[1]] !== undefined) return;
    if (/\/Type\s*\/ExtGState\b/.test(m[2]) || /\/(?:OP|op)\s+(?:true|false)/.test(m[2])) {
      gsNames[m[1]] = gsInfo(m[2]);
    }
  });

  // Gradient (shading) endpoint colours: 4-component Type-2 functions that a
  // shading actually uses, followed through stitching functions. A bare scan
  // for /C0 /C1 would also collect the tint transforms of Separation / DeviceN
  // spaces (/All → [1 1 1 1], a spot ink's CMYK equivalent …): those describe
  // one ink, they are not colours that get painted.
  const gradientCmyk: { c: number; m: number; y: number; k: number }[] = [];
  {
    const seen = new Set<string>();
    const visited = new Set<number>();
    const QUAD = /\/C[01]\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g;
    const SPOT_SPACE = /\[\s*\/(?:Separation|DeviceN)\b/g;
    const FN_REFS = /\/Functions?\s*(?:\[([^\]]*)\]|(\d+)\s+\d+\s+R)/g;
    // the text with every [/Separation …] / [/DeviceN …] array cut out
    const withoutTintTransforms = (b: string): string => {
      let out = '', from = 0;
      SPOT_SPACE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = SPOT_SPACE.exec(b)) !== null) {
        const e = compoundEnd(b, m.index);
        if (e <= m.index) continue;
        out += b.slice(from, m.index);
        from = e;
        SPOT_SPACE.lastIndex = e;
      }
      return out + b.slice(from);
    };
    const collect = (body: string, depth: number) => {
      if (depth > 6) return;
      const b = withoutTintTransforms(body);
      QUAD.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = QUAD.exec(b)) !== null) {
        const key = m.slice(1, 5).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        gradientCmyk.push({ c: +m[1], m: +m[2], y: +m[3], k: +m[4] });
      }
      const refs: number[] = [];
      FN_REFS.lastIndex = 0;
      while ((m = FN_REFS.exec(b)) !== null) {
        if (m[2]) refs.push(+m[2]);
        else for (const r of m[1].matchAll(/(\d+)\s+\d+\s+R/g)) refs.push(+r[1]);
      }
      for (const n of refs) {
        if (visited.has(n)) continue;
        visited.add(n);
        collect(bodyOf(n), depth + 1);
      }
    };
    for (const body of objMap.values()) {
      if (body.includes('/ShadingType')) collect(body, 0);
    }
  }

  // ---- spot colours ----
  const sepNames = new Set<string>();
  let usesRegistrationAll = false;
  each(/\/Separation\s*\/([^\s/\]<>()\[]+)/g, (m) => {
    const name = decodePdfName(m[1]);
    if (name === 'All') usesRegistrationAll = true;
    else if (name !== 'None' && !PROCESS_INKS.includes(name)) sepNames.add(name);
  });
  each(/\/DeviceN\s*\[((?:\s*\/[^\s/\]]+)+)\s*\]/g, (m) => {
    for (const nm of m[1].match(/\/[^\s/\]]+/g) ?? []) {
      const n = decodePdfName(nm.slice(1));
      if (n !== 'None' && n !== 'All' && !PROCESS_INKS.includes(n)) sepNames.add(n);
    }
  });

  // ---- fonts: every font object in the graph, judged from its own descriptor
  // (never from neighbouring text — descriptors packed side by side in an
  // object stream used to lend each other their /FontFile) ----
  const fontsNotEmbedded: string[] = [];
  const fontSeen = new Set<string>();
  const noteFont = (name: string, embedded: boolean) => {
    fontSeen.add(name);
    if (!embedded && !fontsNotEmbedded.includes(name)) fontsNotEmbedded.push(name);
  };
  for (const body of objMap.values()) {
    if (/\/Type\s*\/Font\b/.test(body) && !/\/Subtype\s*\/CIDFontType[02]\b/.test(body)) {
      const r = resolveFont(body);
      if (r) noteFont(r.baseFont ?? '(unnamed font)', r.embedded);
    }
  }
  // descriptors no font object points at (damaged graph) still count
  for (const [num, body] of objMap) {
    if (usedDescriptors.has(num) || !/\/Type\s*\/FontDescriptor\b/.test(body)) continue;
    const fn = body.match(/\/FontName\s*\/([^\s/\]<>()]+)/);
    if (fn) noteFont(decodePdfName(fn[1]).replace(/^[A-Z]{6}\+/, ''), HAS_FONT_FILE.test(body));
  }
  for (const f of Object.values(fontNames)) noteFont(f.baseFont ?? '(unnamed font)', f.embedded);
  for (const pg of pages ?? []) {
    for (const f of Object.values(pg.res.fonts)) noteFont(f.baseFont ?? '(unnamed font)', f.embedded);
  }
  if (objMap.size === 0) {
    // no parsable objects at all: descriptor + nearby FontFile heuristic
    each(/\/FontName\s*\/([^\s/\]<>()]+)[\s\S]{0,400}/g, (m) => {
      noteFont(decodePdfName(m[1]).replace(/^[A-Z]{6}\+/, ''), HAS_FONT_FILE.test(m[0]));
    });
  }

  // PDF/X output intent
  let pdfxVersion: string | null = null;
  let outputIntent: string | null = null;
  each(/\/GTS_PDFXVersion\s*\(([^)]*)\)/g, (m) => { pdfxVersion ??= m[1]; });
  each(/\/OutputConditionIdentifier\s*\(([^)]*)\)/g, (m) => { outputIntent ??= m[1]; });

  const header = raw.slice(0, 32).match(/%PDF-(\d\.\d)/);

  // Transparency: soft masks, transparency groups, or constant alpha < 1
  let transparencyUsed = has(/\/SMask\s+\d+\s+\d+\s+R/) || has(/\/S\s*\/Transparency/);
  if (!transparencyUsed) {
    each(/\/(?:CA|ca)\s+([\d.]+)/g, (m) => { if (parseFloat(m[1]) < 1) transparencyUsed = true; });
  }

  let aiArtboard: { wMm: number; hMm: number } | null = null;
  for (const s of parts) {
    if (!s.includes('<xmpTPg:MaxPageSize')) continue;
    aiArtboard = parseAiArtboard(s);
    if (aiArtboard) break;
  }

  // box lists: per page when the tree was walked, else in order of appearance
  const flatBoxes = (key: 'MediaBox' | 'TrimBox' | 'BleedBox' | 'CropBox' | 'ArtBox'): number[][] => {
    const out: number[][] = [];
    each(new RegExp(`/${key}\\s*${BOX_NUMS}`, 'g'), (m) => { out.push(normBox([+m[1], +m[2], +m[3], +m[4]])); });
    return out;
  };
  const pageBoxes = (k: keyof PageBoxes): number[][] =>
    (pages ?? []).map((pg) => pg.boxes[k]).filter((b): b is number[] => !!b);
  const boxes = pages
    ? { media: pageBoxes('media'), trim: pageBoxes('trim'), bleed: pageBoxes('bleed'), crop: pageBoxes('crop'), art: pageBoxes('art') }
    : { media: flatBoxes('MediaBox'), trim: flatBoxes('TrimBox'), bleed: flatBoxes('BleedBox'), crop: flatBoxes('CropBox'), art: flatBoxes('ArtBox') };

  const scan: PdfScan = {
    pdfVersion: header ? header[1] : null,
    encrypted: /\/Encrypt\s+\d+\s+\d+\s+R/.test(raw),
    hasDeviceRGB: has(/\/DeviceRGB/),
    hasCalRGB: has(/\/CalRGB/),
    hasDeviceCMYK: has(/\/DeviceCMYK/),
    hasICCBased: has(/\/ICCBased/),
    iccRgbLikely: iccRgb || has(/\/Alternate\s*\/DeviceRGB/),
    iccCmykLikely: iccCmyk || has(/\/Alternate\s*\/DeviceCMYK/),
    separationNames: [...sepNames],
    usesRegistrationAll,
    // /OPM 1 alone (Illustrator default) does NOT overprint — require OP/op true.
    overprintTrue: has(/\/(?:OP|op)\s+true/),
    transparencyUsed,
    hasAnnotsOrForms:
      has(/\/Subtype\s*\/(?:Widget|FreeText|Square|Circle|Line|Ink|Stamp|Highlight|Underline|StrikeOut|Squiggly)/) ||
      has(/\/AcroForm/),
    hasLayers: has(/\/OCGs?[\s\[]/) || has(/\/Type\s*\/OCG/),
    fontsTotal: fontSeen.size,
    fontsNotEmbedded,
    outputIntent,
    pdfxVersion,
  };

  return {
    scan, pages, xobject, contentLike, resourcesOf,
    contentStreams, csNames, fontNames, gsNames, gradientCmyk,
    boxes, aiArtboard, notes,
  };
}
