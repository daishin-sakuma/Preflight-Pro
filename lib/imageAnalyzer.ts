// Binary metadata analysis for JPEG / PNG submissions:
// dimensions, color space, embedded DPI, ICC profile, alpha channel.
//
// Every read is bounds-checked: a truncated or damaged file yields whatever
// could be read (width/height 0 when the header is missing) instead of
// throwing out of the DataView.

import type { ImageFileInfo } from './types.ts';

const ascii = (bytes: Uint8Array, off: number, len: number): string =>
  String.fromCharCode(...bytes.subarray(off, Math.min(bytes.length, off + len)));

export function analyzePng(bytes: Uint8Array): ImageFileInfo {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // signature is 8 bytes; IHDR follows
  let width = 0, height = 0, colorType = 0;
  let dpi: number | null = null;
  let hasIcc = false;
  let iccName: string | null = null;

  let off = 8;
  while (off + 8 <= bytes.length) {
    const len = dv.getUint32(off);
    const type = ascii(bytes, off + 4, 4);
    const dataOff = off + 8;
    const avail = bytes.length - dataOff;      // bytes actually present for this chunk
    if (type === 'IHDR') {
      if (avail >= 13) {
        width = dv.getUint32(dataOff);
        height = dv.getUint32(dataOff + 4);
        colorType = bytes[dataOff + 9];
      }
    } else if (type === 'pHYs') {
      if (avail >= 9) {
        const ppuX = dv.getUint32(dataOff);
        const unit = bytes[dataOff + 8];
        if (unit === 1 && ppuX > 0) dpi = Math.round(ppuX * 0.0254); // pixels per metre -> dpi
      }
    } else if (type === 'iCCP') {
      hasIcc = true;
      const stop = Math.min(bytes.length, dataOff + Math.min(len, 79));
      let e = dataOff;
      while (e < stop && bytes[e] !== 0) e++;
      iccName = new TextDecoder().decode(bytes.subarray(dataOff, e));
    } else if (type === 'IDAT' || type === 'IEND') {
      if (width) break;
    }
    off = dataOff + len + 4;
  }

  const hasAlpha = colorType === 4 || colorType === 6;
  const colorSpace: ImageFileInfo['colorSpace'] =
    colorType === 0 || colorType === 4 ? 'gray'
      : colorType === 3 ? 'palette'
        : 'rgb';

  return { format: 'png', width, height, colorSpace, hasAlpha, embeddedDpi: dpi, hasIccProfile: hasIcc, iccName };
}

// Resolution from an Exif APP1 payload (a TIFF structure): IFD0 tags
// XResolution (0x011A, RATIONAL) and ResolutionUnit (0x0128: 2 = inch, 3 = cm).
// Written by cameras and by apps that do not emit a JFIF density.
function exifDpi(bytes: Uint8Array, tiff: number, end: number): number | null {
  if (tiff + 8 > end) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = ascii(bytes, tiff, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  if (dv.getUint16(tiff + 2, le) !== 42) return null;
  const ifd = tiff + dv.getUint32(tiff + 4, le);
  if (ifd + 2 > end) return null;
  const count = dv.getUint16(ifd, le);
  let xres: number | null = null;
  let unit = 2;                                   // TIFF default: inches
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > end) break;
    const tag = dv.getUint16(e, le);
    if (tag === 0x011a) {
      const p = tiff + dv.getUint32(e + 8, le);
      if (p + 8 <= end) {
        const num = dv.getUint32(p, le), den = dv.getUint32(p + 4, le);
        if (den > 0) xres = num / den;
      }
    } else if (tag === 0x0128) {
      unit = dv.getUint16(e + 8, le);
    }
  }
  if (xres === null || !(xres > 0)) return null;
  if (unit === 2) return Math.round(xres);
  if (unit === 3) return Math.round(xres * 2.54);
  return null;                                    // unit 1: aspect ratio only
}

export function analyzeJpeg(bytes: Uint8Array): ImageFileInfo {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = bytes.length;
  let width = 0, height = 0, components = 3;
  let jfifDpi: number | null = null;
  let exif: number | null = null;
  let hasIcc = false;
  let hasAdobe = false; // APP14: Adobe CMYK JPEGs store inverted samples

  let off = 2; // skip SOI
  while (off < n) {
    if (bytes[off] !== 0xff) { off++; continue; }
    // any number of 0xFF fill bytes may precede a marker (ITU-T T.81 B.1.1.2)
    while (off < n && bytes[off] === 0xff) off++;
    if (off >= n) break;
    const marker = bytes[off];
    off++;                                         // now just past the marker byte
    if (marker === 0x00) continue;                 // stuffed 0xFF, not a marker
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // no payload
    if (marker === 0xd9 || marker === 0xda) break; // EOI / start of scan
    if (off + 2 > n) break;
    const segLen = dv.getUint16(off);              // includes its own two bytes
    if (segLen < 2) break;                         // corrupt length
    const dataOff = off + 2;
    const segEnd = Math.min(n, off + segLen);
    const has = (count: number) => dataOff + count <= segEnd;

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      // SOFn: precision, height, width, component count
      if (has(6)) {
        height = dv.getUint16(dataOff + 1);
        width = dv.getUint16(dataOff + 3);
        components = bytes[dataOff + 5];
      }
    } else if (marker === 0xe0) {
      // APP0 JFIF: density units + X density
      if (has(10) && ascii(bytes, dataOff, 4) === 'JFIF') {
        const units = bytes[dataOff + 7];
        const xd = dv.getUint16(dataOff + 8);
        if (units === 1 && xd > 0) jfifDpi = xd;
        else if (units === 2 && xd > 0) jfifDpi = Math.round(xd * 2.54);
      }
    } else if (marker === 0xe1) {
      // APP1 Exif: "Exif\0\0" followed by a TIFF header
      if (exif === null && has(14) && ascii(bytes, dataOff, 4) === 'Exif') {
        exif = exifDpi(bytes, dataOff + 6, segEnd);
      }
    } else if (marker === 0xe2) {
      if (has(11) && ascii(bytes, dataOff, 11) === 'ICC_PROFILE') hasIcc = true;
    } else if (marker === 0xee) {
      if (has(5) && ascii(bytes, dataOff, 5) === 'Adobe') hasAdobe = true;
    }
    off += segLen;
  }

  let colorSpace: ImageFileInfo['colorSpace'] = 'unknown';
  if (components === 1) colorSpace = 'gray';
  else if (components === 3) colorSpace = 'rgb';
  else if (components === 4) colorSpace = 'cmyk'; // CMYK or YCCK (both CMYK-based)

  return {
    format: 'jpeg', width, height, colorSpace, hasAlpha: false,
    // a JFIF density wins when it states real units; Exif fills the gap
    embeddedDpi: jfifDpi ?? exif,
    hasIccProfile: hasIcc, iccName: null, hasAdobeMarker: hasAdobe,
  };
}

export function sniffImage(bytes: Uint8Array): 'png' | 'jpeg' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}
