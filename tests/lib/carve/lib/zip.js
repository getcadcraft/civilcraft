/* SPDX-License-Identifier: Apache-2.0 */
/**
 * zip.js — a store-only zip writer (and a reader for what it writes), no library (lib/carve). DOM-free.
 *   zipStore([{ name, bytes | text }]) → Uint8Array     stored (no compression), CRC-32, names UTF-8
 *   zipRead(bytes) → [{ name, bytes }]                  only stored entries; used by the tests and to check a file before it is saved
 */
let TABLE = null;
export function crc32(bytes) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function zipStore(files) {
  const enc = new TextEncoder(), list = [];
  let size = 0;
  for (const f of files) {
    const name = enc.encode(String(f.name)), data = f.bytes instanceof Uint8Array ? f.bytes : enc.encode(String(f.text ?? ''));
    if (name.length > 65535 || data.length >= 0xffffffff) throw Object.assign(new Error('carve.err.zip.big'), { key: 'carve.err.zip.big' });
    list.push({ name, data, crc: crc32(data), off: size });
    size += 30 + name.length + data.length;
  }
  if (list.length > 65534) throw Object.assign(new Error('carve.err.zip.big'), { key: 'carve.err.zip.big' });
  const cd = list.reduce((s, e) => s + 46 + e.name.length, 0), total = size + cd + 22;
  if (total >= 0xffffffff) throw Object.assign(new Error('carve.err.zip.big'), { key: 'carve.err.zip.big' });   // no zip64
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  let p = 0;
  for (const e of list) {
    dv.setUint32(p, 0x04034b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 0x0800, true); dv.setUint16(p + 8, 0, true);
    dv.setUint16(p + 10, 0, true); dv.setUint16(p + 12, 0x21, true); dv.setUint32(p + 14, e.crc, true); dv.setUint32(p + 18, e.data.length, true); dv.setUint32(p + 22, e.data.length, true);
    dv.setUint16(p + 26, e.name.length, true); dv.setUint16(p + 28, 0, true);
    out.set(e.name, p + 30); out.set(e.data, p + 30 + e.name.length); p += 30 + e.name.length + e.data.length;
  }
  for (const e of list) {
    dv.setUint32(p, 0x02014b50, true); dv.setUint16(p + 4, 20, true); dv.setUint16(p + 6, 20, true); dv.setUint16(p + 8, 0x0800, true); dv.setUint16(p + 10, 0, true);
    dv.setUint16(p + 12, 0, true); dv.setUint16(p + 14, 0x21, true); dv.setUint32(p + 16, e.crc, true); dv.setUint32(p + 20, e.data.length, true); dv.setUint32(p + 24, e.data.length, true);
    dv.setUint16(p + 28, e.name.length, true); dv.setUint32(p + 42, e.off, true);
    out.set(e.name, p + 46); p += 46 + e.name.length;
  }
  dv.setUint32(p, 0x06054b50, true); dv.setUint16(p + 8, list.length, true); dv.setUint16(p + 10, list.length, true); dv.setUint32(p + 12, cd, true); dv.setUint32(p + 16, size, true);
  return out;
}
export function zipRead(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dec = new TextDecoder(), out = [];
  let e = bytes.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('carve.err.zip.read');
  let p = dv.getUint32(e + 16, true);
  for (let k = dv.getUint16(e + 10, true); k > 0; k--) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('carve.err.zip.read');
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), n = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (method !== 0) throw new Error('carve.err.zip.read');
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = bytes.subarray(start, start + n);
    if (crc32(data) !== crc) throw new Error('carve.err.zip.read');
    out.push({ name, bytes: data });
  }
  return out;
}
