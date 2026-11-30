/* SPDX-License-Identifier: Apache-2.0 */
/**
 * zip.js — stored (uncompressed) zip files for the run packages of the Bus analysis and Test bench add-ons (0.12 EC.20 / EC.21).
 * DOM-free, no imports. Written from the published zip file format (local headers, central directory, end record; CRC-32, the
 * reflected polynomial 0xEDB88320). Studio's add-on run takes a stored zip and hands one back (docs/ADDONS-SPEC.md § 16), the same
 * contract lib/chip/run/zip.js serves.
 *   zipStored({ name: Uint8Array | string }) → Uint8Array      unzipStored(bytes) → { name: Uint8Array }      crc32(bytes) → number
 */
import { msg } from './messages.js';
let TABLE = null;
export function crc32(b) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const enc = new TextEncoder();
const bytesOf = (v) => (v instanceof Uint8Array ? v : enc.encode(String(v)));

export function zipStored(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, v] of Object.entries(files)) {
    const nb = enc.encode(name), data = bytesOf(v), crc = crc32(data);
    const h = new Uint8Array(30 + nb.length), hv = new DataView(h.buffer);
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, 0x0800, true);
    hv.setUint32(14, crc, true); hv.setUint32(18, data.length, true); hv.setUint32(22, data.length, true); hv.setUint16(26, nb.length, true); h.set(nb, 30);
    const c = new Uint8Array(46 + nb.length), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true); c.set(nb, 46);
    parts.push(h, data); central.push(c); off += h.length + data.length;
  }
  const csize = central.reduce((s, c) => s + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, csize, true); ev.setUint32(16, off, true);
  const out = new Uint8Array(off + csize + 22);
  let p = 0;
  for (const x of [...parts, ...central, end]) { out.set(x, p); p += x.length; }
  return out;
}

export function unzipStored(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error(msg('busanalysis.m.lab.zip.not_a_zip_file'));
  const n = dv.getUint16(e + 10, true), out = {}, dec = new TextDecoder();
  let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error(msg('busanalysis.m.lab.zip.the_zip_file_is_cut'));
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    if (method !== 0) throw new Error(msg('busanalysis.m.lab.zip.compressed_entry', { name }));
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    if (start + size > b.length) throw new Error(msg('busanalysis.m.lab.zip.the_zip_file_is_cut'));
    out[name] = b.slice(start, start + size);
    p += 46 + nl + xl + cl;
  }
  return out;
}
