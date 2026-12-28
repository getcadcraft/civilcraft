/* SPDX-License-Identifier: Apache-2.0 */
/**
 * png-store.js — a PNG written without a canvas (MW.1190): the colour cube of the scan dots must reach the engines as a picture in
 * scene.images, also where there is no DOM. Uncompressed (stored) deflate blocks, so it is large but exact and needs no library.
 *   pngBase64(w, h, rgba Uint8Array, bottomUp = false) → base64 text of a PNG
 */
let table = null;
function crc32(parts) {
  if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = table[(c ^ p[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const be32 = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
function chunk(type, data) {
  const t = new Uint8Array([...type].map((c) => c.charCodeAt(0)));
  return [be32(data.length), t, data, be32(crc32([t, data]))];
}
export function pngBase64(w, h, rgba, bottomUp = false) {
  const row = w * 4, raw = new Uint8Array((row + 1) * h);
  for (let y = 0; y < h; y++) { const src = bottomUp ? h - 1 - y : y; raw[y * (row + 1)] = 0; raw.set(rgba.subarray(src * row, (src + 1) * row), y * (row + 1) + 1); }
  // zlib: header, stored blocks of up to 65535 bytes, Adler-32
  const blocks = Math.ceil(raw.length / 65535), z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78; z[1] = 0x01;
  let o = 2, a = 1, b = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
  for (let i = 0; i < raw.length; i += 65535) {
    const n = Math.min(65535, raw.length - i);
    z[o++] = i + n >= raw.length ? 1 : 0; z[o++] = n & 255; z[o++] = n >> 8; z[o++] = ~n & 255; z[o++] = (~n >> 8) & 255;
    z.set(raw.subarray(i, i + n), o); o += n;
  }
  z.set(be32(((b << 16) | a) >>> 0), o);
  const ihdr = new Uint8Array(13); ihdr.set(be32(w), 0); ihdr.set(be32(h), 4); ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr), ...chunk('IDAT', z), ...chunk('IEND', new Uint8Array(0))];
  let bin = '';
  for (const p of parts) for (let i = 0; i < p.length; i += 0x8000) bin += String.fromCharCode.apply(null, p.subarray(i, i + 0x8000));
  return btoa(bin);
}
