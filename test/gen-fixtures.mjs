// Generates test PDFs / PNG with known preflight problems (and one clean file).
// PDFs are written by hand with a correct xref table (uncompressed streams).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
mkdirSync(dir, { recursive: true });

function buildPdf(objects, trailerExtra = '') {
  // objects: array of strings WITHOUT "N 0 obj"/"endobj" wrappers
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = out.length;
  out += `xref\n0 ${objects.length + 1}\n`;
  out += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailerExtra} >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// ---------------------------------------------------------------------------
// bad.pdf — A4 exact size (no bleed), RGB fill, 400% rich black, 3c heavy,
// hairline stroke, white fill with overprint gs.
// ---------------------------------------------------------------------------
{
  const W = 595.28, H = 841.89;
  const content = [
    '1 0 0 rg', '50 600 200 100 re f',                 // RGB red fill
    '1 1 1 1 k', '50 450 200 100 re f',                // 400% rich black
    '0.95 0.95 0.95 0 k', '50 300 200 100 re f',       // 3-color heavy
    '0 0 0 1 K', '0.1 w', '50 250 m 250 250 l S',      // hairline
    '/GS0 gs', '0 0 0 0 k', '300 600 100 100 re f',    // white fill + overprint gs
    '0 0 0 1 k', '350 450 80 80 re f',                 // K100 fill w/ overprint ON
    'BT /F1 24 Tf 100 700 Td (Hello) Tj ET',           // non-embedded font text
  ].join('\n');

  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R ` +
    '/Resources << /ExtGState << /GS0 5 0 R >> /Font << /F1 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /ExtGState /OP true /op true /OPM 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', // standard-14: not embedded
  ];
  writeFileSync(join(dir, 'bad.pdf'), buildPdf(objs));
}

// ---------------------------------------------------------------------------
// good.pdf — A4 + 3mm bleed, TrimBox set, CMYK-only under 300%, flate stream.
// ---------------------------------------------------------------------------
{
  const B = 3 * 72 / 25.4; // 3mm in pt
  const W = 595.28 + B * 2, H = 841.89 + B * 2;
  const trim = [B, B, W - B, H - B].map((v) => v.toFixed(2)).join(' ');
  const content = [
    '0.1 0.05 0 0 k', `0 0 ${W.toFixed(2)} ${H.toFixed(2)} re f`, // pale bg to full bleed
    '0 0 0 1 k', '100 400 200 120 re f',                          // K100
    '0.6 0.5 0.4 0.2 k', '100 200 150 100 re f',                  // 170%
    '1 w', '100 150 m 300 150 l S',
  ].join('\n');
  const flate = deflateSync(Buffer.from(content, 'latin1'));

  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] ` +
    `/TrimBox [${trim}] /BleedBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Contents 4 0 R /Resources << >> >>`,
  ];
  // stream object with binary body needs manual assembly
  let out = '%PDF-1.4\n';
  const offsets = [0];
  const push = (body) => { offsets.push(out.length); out += body; };
  objs.forEach((body, i) => push(`${i + 1} 0 obj\n${body}\nendobj\n`));
  push(`4 0 obj\n<< /Length ${flate.length} /Filter /FlateDecode >>\nstream\n`);
  const head = Buffer.from(out, 'latin1');
  const tail1 = Buffer.from('\nendstream\nendobj\n', 'latin1');
  let pos = head.length + flate.length + tail1.length;
  const xrefPos = pos;
  let xref = `xref\n0 5\n0000000000 65535 f \n`;
  for (let i = 1; i <= 4; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  xref += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  writeFileSync(join(dir, 'good.pdf'), Buffer.concat([head, flate, tail1, Buffer.from(xref, 'latin1')]));
}

// ---------------------------------------------------------------------------
// ai-style.pdf — Illustrator-like: ICCBased CMYK via /CS0 + scn, and a Type-2
// gradient function carrying ink values. No Device* names anywhere.
// ---------------------------------------------------------------------------
{
  const W = 612.28, H = 858.89; // A4 + 3mm bleed
  const B = 3 * 72 / 25.4;
  const trim = [B, B, W - B, H - B].map((v) => v.toFixed(2)).join(' ');
  const content = [
    '/CS0 cs 0.9 0.1 0 0 scn', `0 0 ${W} ${H} re f`,
    '0.2 0.3 0.4 0.1 scn', '100 100 200 200 re f',
  ].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [${trim}] /Contents 4 0 R ` +
    '/Resources << /ColorSpace << /CS0 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /N 4 /Length 4 >>\nstream\nFAKE\nendstream',
    '[/ICCBased 5 0 R]',
    // gradient function (endpoint inks 140% / 100%K), used by the shading below
    '<< /FunctionType 2 /Domain [0 1] /C0 [0.5 0.4 0.3 0.2] /C1 [0 0 0 1] /N 1 >>',
    '<< /ShadingType 2 /ColorSpace /DeviceCMYK /Coords [0 0 200 0] /Function 7 0 R >>',
    // tint transform of a spot ink: its CMYK equivalent is NOT a painted colour
    '[/Separation /All /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [1 1 1 1] /N 1 >>]',
  ];
  writeFileSync(join(dir, 'ai-style.pdf'), buildPdf(objs));
}

// ---------------------------------------------------------------------------
// marks.pdf — a clean A4 job exported WITH printer's marks, the way layout
// applications write it: the page is larger than the bleed (BleedBox 3mm
// outside the TrimBox, 10mm of marks area around that), and the marks area
// holds crop marks stroked in the registration colour (/Separation /All,
// 0.2pt, all in ONE path), a registration-colour target, and colour-bar
// patches (C100 M100 Y100 and a 400% patch). K-only artwork is written as
// /Separation /Black. None of that is a problem with the artwork.
// marks-bad.pdf — the same page, plus registration colour and a hairline
// INSIDE the artwork, which are real problems.
// ---------------------------------------------------------------------------
for (const bad of [false, true]) {
  const mm = 72 / 25.4;
  const MARKS = 10 * mm, BLEED = 3 * mm;
  const tw = 595.28, th = 841.89;
  const W = tw + (MARKS + BLEED) * 2, H = th + (MARKS + BLEED) * 2;
  const n = (v) => v.toFixed(2);
  const box = (inset) => [inset, inset, W - inset, H - inset].map(n).join(' ');
  const t0 = MARKS + BLEED;                 // trim offset from the page edge
  const cropMarks = [                        // every mark in one path, one stroke
    `${n(t0)} 2 m ${n(t0)} ${n(MARKS - 2)} l`,
    `2 ${n(t0)} m ${n(MARKS - 2)} ${n(t0)} l`,
    `${n(W - t0)} 2 m ${n(W - t0)} ${n(MARKS - 2)} l`,
    `${n(W - 2)} ${n(t0)} m ${n(W - MARKS + 2)} ${n(t0)} l`,
    `${n(t0)} ${n(H - 2)} m ${n(t0)} ${n(H - MARKS + 2)} l`,
    `2 ${n(H - t0)} m ${n(MARKS - 2)} ${n(H - t0)} l`,
    `${n(W - t0)} ${n(H - 2)} m ${n(W - t0)} ${n(H - MARKS + 2)} l`,
    `${n(W - 2)} ${n(H - t0)} m ${n(W - MARKS + 2)} ${n(H - t0)} l`,
  ].join(' ');
  const content = [
    '0.1 0.05 0 0 k', `${n(MARKS)} ${n(MARKS)} ${n(W - MARKS * 2)} ${n(H - MARKS * 2)} re f`, // pale bg to the bleed edge
    '0.6 0.5 0.4 0.2 k', '150 300 150 100 re f',                                        // 170% artwork
    '/CS1 cs 1 scn', '150 500 200 60 re f',                                              // K-only, as /Separation /Black
    '1 w 0 0 0 1 K', '150 250 m 350 250 l S',
    // ---- marks area ----
    '/CS0 CS 1 SCN 0.2 w', `${cropMarks} S`,
    '/CS0 cs 1 scn', `${n(W / 2 - 4)} 6 8 8 re f`,                                        // registration target
    '1 1 1 0 k', `4 ${n(H / 2)} 12 12 re f`,                                              // colour bar: C+M+Y
    '1 1 1 1 k', `4 ${n(H / 2 + 14)} 12 12 re f`,                                         // colour bar: 400%
    ...(bad ? [
      '/CS0 cs 1 scn', '200 600 80 40 re f',                                             // registration colour in the artwork
      '0 0 0 1 K 0.1 w', '150 200 m 350 200 l S',                                         // hairline in the artwork
    ] : []),
  ].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /BleedBox [${box(MARKS)}] /TrimBox [${box(t0)}] ` +
    '/Contents 4 0 R /Resources << /ColorSpace << /CS0 5 0 R /CS1 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '[/Separation /All /DeviceCMYK 7 0 R]',
    '[/Separation /Black /DeviceCMYK 8 0 R]',
    '<< /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [1 1 1 1] /N 1 >>',
    '<< /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 0 0 1] /N 1 >>',
  ];
  writeFileSync(join(dir, bad ? 'marks-bad.pdf' : 'marks.pdf'), buildPdf(objs));
}

// ---------------------------------------------------------------------------
// small.png — 120x120 red RGB PNG @72dpi (too small for A4 print)
// ---------------------------------------------------------------------------
{
  const W = 120, H = 120;
  const crcTable = [...Array(256)].map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'latin1');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const phys = Buffer.alloc(9);
  phys.writeUInt32BE(2835, 0); phys.writeUInt32BE(2835, 4); phys[8] = 1; // 72dpi
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 3);
    for (let x = 0; x < W; x++) {
      raw[row + 1 + x * 3] = 220; raw[row + 2 + x * 3] = 30; raw[row + 3 + x * 3] = 40;
    }
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('pHYs', phys),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(join(dir, 'small.png'), png);
}

console.log('fixtures written to', dir);

// ---------------------------------------------------------------------------
// Binary-safe builder for the structural fixtures below: objects are given as
// [number, body] in the order they should appear in the file (deliberately NOT
// document order), bodies may be Buffers (stream data).
// ---------------------------------------------------------------------------
const L = (s) => Buffer.from(s, 'latin1');
const streamObj = (dict, data) =>
  Buffer.concat([L(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, L('\nendstream')]);

function buildPdfOrdered(entries, rootNum) {
  const chunks = [L('%PDF-1.6\n%\xE2\xE3\xCF\xD3\n')];
  let pos = chunks[0].length;
  const offsets = new Map();
  for (const [num, body] of entries) {
    const b = Buffer.concat([L(`${num} 0 obj\n`), Buffer.isBuffer(body) ? body : L(body), L('\nendobj\n')]);
    offsets.set(num, pos);
    chunks.push(b);
    pos += b.length;
  }
  const size = Math.max(...offsets.keys()) + 1;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) {
    xref += offsets.has(i)
      ? String(offsets.get(i)).padStart(10, '0') + ' 00000 n \n'
      : '0000000000 65535 f \n';
  }
  xref += `trailer\n<< /Size ${size} /Root ${rootNum} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  chunks.push(L(xref));
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------------------
// multi.pdf — 3 pages whose resources reuse the SAME names with different
// meanings, written to the file in reverse of document order:
//   p1  A4 + 3mm bleed (TrimBox), /F1 embedded, /GS0 no overprint, /CS0 ICC CMYK
//   p2  A4 exact (MediaBox inherited), /F1 Helvetica (not embedded), /GS0 /OP
//       true, /CS0 a spot colour named in Shift_JIS, contents split in two
//       streams, a form XObject (4-colour black, placed by /Matrix) and an RGB
//       image XObject
//   p3  /Rotate 90, an RGB inline image
// ---------------------------------------------------------------------------
{
  const B = 3 * 72 / 25.4;
  const W1 = (595.28 + B * 2).toFixed(2), H1 = (841.89 + B * 2).toFixed(2);
  const trim = [B, B, 595.28 + B, 841.89 + B].map((v) => v.toFixed(2)).join(' ');
  const p1 = deflateSync(L([
    '/GS0 gs', '/CS0 cs 0.5 0 0 0 scn', '10 10 100 100 re f',
    'BT /F1 12 Tf 100 700 Td (ok) Tj ET',
  ].join('\n')));
  const p2a = deflateSync(L(['/GS0 gs', '0 0 0 0 k', '300 600 100 100 re f', ''].join('\n')));
  const p2b = deflateSync(L([
    'BT /F1 12 Tf 100 700 Td (x) Tj ET',
    '/CS0 cs 1 scn', '20 20 50 50 re f',
    // fill colour K100, THEN an RGB stroke colour: the fill below is not RGB
    '0 0 0 1 k', '1 0 0 RG', '100 100 50 50 re f',
    'q /Fm0 Do Q',
    'q 100 0 0 80 400 100 cm /Im0 Do Q',
  ].join('\n')));
  const p3 = Buffer.concat([
    L('q 50 0 0 50 100 200 cm\nBI /W 1 /H 1 /CS /RGB /BPC 8 ID '),
    Buffer.from([0xff, 0x00, 0x00]),
    L('\nEI Q\n0 0 0 1 k 10 10 20 20 re f\n'),
  ]);
  const form = L('1 1 1 1 k 0 0 40 40 re f');
  const entries = [
    [30, '<< /Type /Page /Parent 2 0 R /Rotate 90 /Contents 31 0 R /Resources << >> >>'],
    [31, streamObj('', p3)],
    [20, '<< /Type /Page /Parent 2 0 R /Contents [21 0 R 22 0 R] /Resources << ' +
         '/Font << /F1 23 0 R >> /ExtGState << /GS0 24 0 R >> /ColorSpace << /CS0 25 0 R >> ' +
         '/XObject << /Fm0 26 0 R /Im0 27 0 R >> >> >>'],
    [21, streamObj('/Filter /FlateDecode', p2a)],
    [22, streamObj('/Filter /FlateDecode', p2b)],
    [23, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],
    [24, '<< /Type /ExtGState /OP true >>'],
    [25, '[/Separation /#93#C1#90F /DeviceCMYK 28 0 R]'],          // 特色 in Shift_JIS
    [26, streamObj('/Type /XObject /Subtype /Form /BBox [0 0 40 40] /Matrix [1 0 0 1 200 300] /Resources << >>', form)],
    [27, streamObj('/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8',
      Buffer.from([0xff, 0x00, 0x00]))],
    [28, '<< /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 1 0] /N 1 >>'],
    [10, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W1} ${H1}] /TrimBox [${trim}] /Contents 11 0 R ` +
         '/Resources << /Font << /F1 12 0 R >> /ExtGState << /GS0 14 0 R >> /ColorSpace << /CS0 15 0 R >> >> >>'],
    [11, streamObj('/Filter /FlateDecode', p1)],
    [12, '<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Embedded /FontDescriptor 13 0 R >>'],
    [13, '<< /Type /FontDescriptor /FontName /ABCDEF+Embedded /FontFile2 16 0 R >>'],
    [14, '<< /Type /ExtGState /OP false /op false >>'],
    [15, '[/ICCBased 17 0 R]'],
    [16, streamObj('/Length1 4', L('FAKE'))],
    [17, streamObj('/N 4', L('FAKE'))],
    [1, '<< /Type /Catalog /Pages 2 0 R >>'],
    [2, '<< /Type /Pages /Kids [10 0 R 20 0 R 30 0 R] /Count 3 /MediaBox [0 0 595.28 841.89] >>'],
  ];
  writeFileSync(join(dir, 'multi.pdf'), buildPdfOrdered(entries, 1));
}

// ---------------------------------------------------------------------------
// objstm.pdf — PDF 1.5+ layout as written by InDesign / Acrobat / Illustrator:
// the Catalog, page tree, page, ExtGState and font live inside a compressed
// object stream (/Type /ObjStm) and the cross-reference table is a stream.
// A scanner that only looks for "N 0 obj << … >>" sees none of them.
// ---------------------------------------------------------------------------
{
  const B = 3 * 72 / 25.4;
  const W = (595.28 + B * 2).toFixed(2), H = (841.89 + B * 2).toFixed(2);
  const trim = [B, B, 595.28 + B, 841.89 + B].map((v) => v.toFixed(2)).join(' ');
  const packed = [
    [1, '<< /Type /Catalog /Pages 2 0 R >>'],
    [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [${trim}] /Contents 4 0 R ` +
        '/Resources << /ExtGState << /GS0 5 0 R >> /Font << /F1 6 0 R >> >> >>'],
    [5, '<< /Type /ExtGState /OP true /op true >>'],
    [6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],
  ];
  let head = '', body = '';
  for (const [num, text] of packed) { head += `${num} ${body.length} `; body += text + '\n'; }
  const objStm = deflateSync(L(head + body));
  const content = deflateSync(L([
    `0.1 0.05 0 0 k 0 0 ${W} ${H} re f`,
    '/GS0 gs', '0 0 0 0 k', '100 100 50 50 re f',
    'BT /F1 10 Tf 50 50 Td (a) Tj ET',
  ].join('\n')));

  const chunks = [L('%PDF-1.6\n%\xE2\xE3\xCF\xD3\n')];
  let pos = chunks[0].length;
  const offsets = new Map();
  const put = (num, bodyBuf) => {
    const b = Buffer.concat([L(`${num} 0 obj\n`), bodyBuf, L('\nendobj\n')]);
    offsets.set(num, pos); chunks.push(b); pos += b.length;
  };
  put(4, streamObj('/Filter /FlateDecode', content));
  put(7, streamObj(`/Type /ObjStm /N ${packed.length} /First ${head.length} /Filter /FlateDecode`, objStm));
  // cross-reference stream: W [1 4 2] — type, offset | objstm number, gen | index
  const xrefPos = pos;
  offsets.set(8, xrefPos);
  const rows = [];
  const row = (t, a, b) => { const r = Buffer.alloc(7); r[0] = t; r.writeUInt32BE(a, 1); r.writeUInt16BE(b, 5); rows.push(r); };
  row(0, 0, 65535);
  for (let n = 1; n <= 8; n++) {
    const idx = packed.findIndex(([num]) => num === n);
    if (idx !== -1) row(2, 7, idx);
    else row(1, offsets.get(n), 0);
  }
  put(8, streamObj('/Type /XRef /Size 9 /W [1 4 2] /Root 1 0 R', Buffer.concat(rows)));
  chunks.push(L(`startxref\n${xrefPos}\n%%EOF\n`));
  writeFileSync(join(dir, 'objstm.pdf'), Buffer.concat(chunks));
}

// ---------------------------------------------------------------------------
// nine-pages.pdf — eight empty A4 pages, then a ninth with one 72×72px image
// placed at 72×72pt (72dpi). The only problem of the file sits beyond the
// pages measured up front: the file must not pass before page 9 is measured.
// long.pdf — the same with 104 pages: too long to be measured unasked.
// ---------------------------------------------------------------------------
for (const [name, N] of [['nine-pages.pdf', 9], ['long.pdf', 104]]) {
  const kids = Array.from({ length: N }, (_, i) => `${3 + i} 0 R`).join(' ');
  const contentNum = 3 + N, imageNum = 4 + N;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${N} /MediaBox [0 0 612.28 858.9] >>`,
  ];
  for (let i = 0; i < N; i++) {
    const box = '/TrimBox [8.5 8.5 603.78 850.4] /BleedBox [0 0 612.28 858.9]';
    objs.push(i === N - 1
      ? `<< /Type /Page /Parent 2 0 R ${box} /Resources << /XObject << /I ${imageNum} 0 R >> >> /Contents ${contentNum} 0 R >>`
      : `<< /Type /Page /Parent 2 0 R ${box} /Resources << >> >>`);
  }
  const content = 'q 72 0 0 72 100 100 cm /I Do Q';
  objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const px = 'a'.repeat(72 * 72);
  objs.push(`<< /Type /XObject /Subtype /Image /Width 72 /Height 72 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${px.length} >>\nstream\n${px}\nendstream`);
  writeFileSync(join(dir, name), buildPdf(objs));
}

// ---------------------------------------------------------------------------
// user-unit.pdf — /UserUnit 2: one user-space unit is 2pt. The 360×360 page
// is 720×720pt (254mm); the 72×72px image placed at 72×72 units is 144pt
// (50.8mm) wide = 36dpi; the 0.2-unit rule is 0.4pt (not a hairline), the
// 0.1-unit rule is 0.2pt (a hairline).
// A second page has no UserUnit, is rotated 90° and does not start at 0,0.
// ---------------------------------------------------------------------------
{
  const c1 = 'q 72 0 0 72 0 0 cm /I Do Q\n0 0 0 1 K\n0.2 w 100 100 m 300 100 l S\n0.1 w 100 200 m 300 200 l S';
  const c2 = '0 0 0 1 K\n0.2 w 120 120 m 300 120 l S';
  const px = 'a'.repeat(72 * 72);
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R /Version /1.7 >>',
    '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /UserUnit 2 /MediaBox [0 0 360 360] /TrimBox [10 10 350 350] /Resources << /XObject << /I 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width 72 /Height 72 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${px.length} >>\nstream\n${px}\nendstream`,
    '<< /Type /Page /Parent 2 0 R /Rotate 90 /MediaBox [100 100 460 640] /Resources << >> /Contents 7 0 R >>',
    `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`,
  ];
  writeFileSync(join(dir, 'user-unit.pdf'), buildPdf(objs));
}

// ---------------------------------------------------------------------------
// PNGs with transparency that is not an alpha channel, and with a different
// resolution per axis.
// ---------------------------------------------------------------------------
{
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  const crc32 = (buf) => {
    let c = -1;
    for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'latin1');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // 2×1 pixels of the given colour type; `rows` is the raw scanline data
  const png = (colorType, rows, extra = []) => {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(1, 4);
    ihdr[8] = 8; ihdr[9] = colorType;
    return Buffer.concat([SIG, chunk('IHDR', ihdr), ...extra, chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
  };
  const plte = chunk('PLTE', Buffer.from([255, 0, 0, 0, 0, 255]));
  // indexed colour, first palette entry fully transparent, and used
  writeFileSync(join(dir, 'trns-palette.png'), png(3, [0, 0, 1], [plte, chunk('tRNS', Buffer.from([0, 255]))]));
  // … the transparent entry exists but no pixel uses it
  writeFileSync(join(dir, 'trns-unused.png'), png(3, [0, 1, 1], [plte, chunk('tRNS', Buffer.from([0, 255]))]));
  // … a tRNS chunk that makes nothing transparent
  writeFileSync(join(dir, 'trns-opaque.png'), png(3, [0, 0, 1], [plte, chunk('tRNS', Buffer.from([255, 255]))]));
  // truecolour with one colour keyed out
  writeFileSync(join(dir, 'trns-key.png'), png(2, [0, 255, 0, 0, 0, 0, 255], [chunk('tRNS', Buffer.from([0, 255, 0, 0, 0, 0]))]));
  // 300dpi across, 150dpi down
  const phys = Buffer.alloc(9);
  phys.writeUInt32BE(11811, 0); phys.writeUInt32BE(5906, 4); phys[8] = 1;
  writeFileSync(join(dir, 'phys-xy.png'), png(2, [0, 255, 0, 0, 0, 0, 255], [chunk('pHYs', phys)]));
}
