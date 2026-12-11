/* SPDX-License-Identifier: Apache-2.0 */
/**
 * png.js — a greyscale PNG writer, 8 or 16 bits, no library (lib/carve). DOM-free; works in Node and in a browser. MW.126.
 *   pngGrey(w, h, samples, bits) → Uint8Array         samples[w × h], row 0 at the TOP; 0 = black, 2^bits − 1 = white. zlib with STORED blocks.
 *   pngGreyAsync(w, h, samples, bits) → Promise       the same picture, deflated by the platform's CompressionStream when it has one (a smaller file)
 *   readPngGrey(bytes, inflate?) → { w, h, bits, samples }   for the tests: reads what the two writers make (filter 0 only). A stored stream needs no
 *                                                     help; a deflated one needs `inflate(zlibBytes) → bytes` from the caller.
 *   readPng16(bytes) → Promise<{ w, h, data: Float32Array 0..1 } | null>   MW.234: a 16-bit PNG read with all its levels (gray, or color weighed
 *                                                     to gray; see-through counts as white), all five filters. null for anything else (8-bit,
 *                                                     interlaced, not a PNG): the browser reads those. Needs the platform's DecompressionStream.
 */
import { crc32 } from './zip.js';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const STORED_MAX = 65535;

/** Adler-32 (RFC 1950). The sums are reduced every 5552 bytes, the most that cannot leave 32 bits. */
export function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length;) {
    const end = Math.min(bytes.length, i + 5552);
    for (; i < end; i++) { a += bytes[i]; b += a; }
    a %= 65521; b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** The scan lines before compression: a filter byte 0, then the row's samples (16-bit ones big-endian). */
function scanlines(w, h, samples, bits) {
  if (!(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0) || (bits !== 8 && bits !== 16) || !samples || samples.length !== w * h) throw new Error('png: bad picture');   // i18n-ignore (developer error)
  const bpr = w * (bits / 8), raw = new Uint8Array((bpr + 1) * h);
  let p = 0;
  for (let j = 0; j < h; j++) {
    raw[p++] = 0;
    for (let i = 0; i < w; i++) {
      const v = samples[j * w + i];
      if (bits === 16) { raw[p++] = v >>> 8; raw[p++] = v & 255; } else raw[p++] = v;
    }
  }
  return raw;
}

/** A zlib stream of stored (uncompressed) deflate blocks. */
function zlibStored(raw) {
  const blocks = Math.max(1, Math.ceil(raw.length / STORED_MAX)), out = new Uint8Array(2 + raw.length + 5 * blocks + 4);
  out[0] = 0x78; out[1] = 0x01;
  let p = 2;
  for (let k = 0; k < blocks; k++) {
    const part = raw.subarray(k * STORED_MAX, (k + 1) * STORED_MAX), n = part.length;
    out[p++] = k === blocks - 1 ? 1 : 0;
    out[p++] = n & 255; out[p++] = n >>> 8; out[p++] = ~n & 255; out[p++] = (~n >>> 8) & 255;
    out.set(part, p); p += n;
  }
  new DataView(out.buffer).setUint32(p, adler32(raw));
  return out;
}

function assemble(w, h, bits, idat) {
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = bits;   // colour type 0 (greyscale), deflate, filter method 0, no interlace: the zeros
  const chunks = [['IHDR', ihdr], ['IDAT', idat], ['IEND', new Uint8Array(0)]];
  const out = new Uint8Array(8 + chunks.reduce((n, [, d]) => n + 12 + d.length, 0)), o = new DataView(out.buffer);
  out.set(SIGNATURE, 0);
  let p = 8;
  for (const [type, data] of chunks) {
    o.setUint32(p, data.length);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    out.set(data, p + 8);
    o.setUint32(p + 8 + data.length, crc32(out.subarray(p + 4, p + 8 + data.length)));
    p += 12 + data.length;
  }
  return out;
}

export function pngGrey(w, h, samples, bits = 8) {
  return assemble(w, h, bits, zlibStored(scanlines(w, h, samples, bits)));
}

export async function pngGreyAsync(w, h, samples, bits = 8) {
  if (typeof CompressionStream !== 'function') return pngGrey(w, h, samples, bits);
  const raw = scanlines(w, h, samples, bits);
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));   // 'deflate' is the zlib wrapper PNG wants
  return assemble(w, h, bits, new Uint8Array(await new Response(stream).arrayBuffer()));
}

function unstore(z) {
  let p = 2;
  const parts = [];
  for (;;) {
    const head = z[p++];
    if (head !== 0 && head !== 1) throw new Error('png: not a stored stream');   // i18n-ignore (developer error)
    const n = z[p] | (z[p + 1] << 8);
    if ((n ^ 0xffff) !== (z[p + 2] | (z[p + 3] << 8))) throw new Error('png: bad block length');   // i18n-ignore (developer error)
    parts.push(z.subarray(p + 4, p + 4 + n)); p += 4 + n;
    if (head === 1) break;
  }
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of parts) { out.set(x, o); o += x.length; }
  if (new DataView(z.buffer, z.byteOffset + p, 4).getUint32(0) !== adler32(out)) throw new Error('png: bad Adler-32');   // i18n-ignore (developer error)
  return out;
}

export function readPngGrey(bytes, inflate = null) {
  if (!SIGNATURE.every((v, i) => bytes[i] === v)) throw new Error('png: not a PNG');   // i18n-ignore (developer error)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), idat = [];
  let w = 0, h = 0, bits = 0;
  for (let p = 8; p < bytes.length;) {
    const n = dv.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), data = bytes.subarray(p + 8, p + 8 + n);
    if (crc32(bytes.subarray(p + 4, p + 8 + n)) !== dv.getUint32(p + 8 + n)) throw new Error('png: bad CRC in ' + type);   // i18n-ignore (developer error)
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bits = data[8]; if (data[9] !== 0 || data[12] !== 0) throw new Error('png: not plain greyscale'); }   // i18n-ignore (developer error)
    if (type === 'IDAT') idat.push(data);
    p += 12 + n;
  }
  const z = new Uint8Array(idat.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of idat) { z.set(x, o); o += x.length; }
  const raw = inflate ? inflate(z) : unstore(z), bpr = w * (bits / 8);
  if (raw.length !== (bpr + 1) * h) throw new Error('png: wrong length');   // i18n-ignore (developer error)
  const samples = bits === 16 ? new Uint16Array(w * h) : new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const at = j * (bpr + 1);
    if (raw[at] !== 0) throw new Error('png: filtered row');   // i18n-ignore (developer error)
    for (let i = 0; i < w; i++) samples[j * w + i] = bits === 16 ? (raw[at + 1 + 2 * i] << 8) | raw[at + 2 + 2 * i] : raw[at + 1 + i];
  }
  return { w, h, bits, samples };
}

export const PNG16_MAX_PIXELS = 40e6;

export async function readPng16(bytes) {
  if (bytes.length < 33 || !SIGNATURE.every((v, i) => bytes[i] === v) || typeof DecompressionStream !== 'function') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), idat = [];
  const w = dv.getUint32(16), h = dv.getUint32(20), type = bytes[25];
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (bytes[24] !== 16 || !ch || bytes[28] !== 0 || !(w > 0) || !(h > 0) || w * h > PNG16_MAX_PIXELS) return null;
  for (let p = 8; p + 12 <= bytes.length;) {
    const n = dv.getUint32(p);
    if (String.fromCharCode(...bytes.subarray(p + 4, p + 8)) === 'IDAT') idat.push(bytes.subarray(p + 8, p + 8 + n));
    p += 12 + n;
  }
  const bpp = 2 * ch, bpr = w * bpp;
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  if (raw.length < (bpr + 1) * h) throw new Error('png: short picture');   // i18n-ignore (developer error)
  let prev = new Uint8Array(bpr), row = new Uint8Array(bpr);
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const at = j * (bpr + 1), filter = raw[at];
    if (filter > 4) throw new Error('png: unknown filter');   // i18n-ignore (developer error)
    for (let i = 0; i < bpr; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[i] = (raw[at + 1 + i] + add) & 255;
    }
    for (let i = 0; i < w; i++) {
      const v = (k) => ((row[i * bpp + 2 * k] << 8) | row[i * bpp + 2 * k + 1]) / 65535;
      let g = ch >= 3 ? 0.299 * v(0) + 0.587 * v(1) + 0.114 * v(2) : v(0);
      if (type === 4 || type === 6) { const alpha = v(ch - 1); g = g * alpha + (1 - alpha); }
      data[j * w + i] = g;
    }
    [prev, row] = [row, prev];
  }
  return { w, h, data };
}
