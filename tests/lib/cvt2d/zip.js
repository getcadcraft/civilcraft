/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * zip.js — a small zip reader for the 2D readers (VSDX, DWFX, DWF, AI-as-zip …): stored and deflated entries, read from the central
 * directory (so a zip with a leading header such as "(DWF V06.00)" still opens). Inflate is the platform's DecompressionStream
 * ('deflate-raw'), present in current browsers, Workers and Node. Capped: an entry over MAX_ENTRY bytes is refused.
 *   unzip(bytes) → Map(name → { size, bytes: async () => Uint8Array, text: async () => string })
 */
export const MAX_ENTRY = 256 * 1024 * 1024;
const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data, size) {
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
  w.write(data).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(), chunks = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX_ENTRY) throw new Error('zip.big'); chunks.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export function unzip(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { e = i; break; }
  if (e < 0) throw new Error('zip.not_zip');
  const n = u16(b, e + 10); let cd = u32(b, e + 16);
  const cdSize = u32(b, e + 12);
  // a zip with bytes in front of it (a signature line): offsets are relative to where the zip starts
  const lead = e - cdSize - cd >= 0 && b[e - cdSize] === 0x50 ? e - cdSize - cd : 0;
  cd += lead;
  const out = new Map(); const dec = new TextDecoder('utf-8');
  for (let k = 0; k < n; k++) {
    if (u32(b, cd) !== 0x02014b50) break;
    const method = u16(b, cd + 10), csize = u32(b, cd + 20), usize = u32(b, cd + 24), nl = u16(b, cd + 28), xl = u16(b, cd + 30), cl = u16(b, cd + 32), lo = u32(b, cd + 42) + lead;
    const name = dec.decode(b.subarray(cd + 46, cd + 46 + nl));
    const get = async () => {
      if (usize > MAX_ENTRY) throw new Error('zip.big');
      const lnl = u16(b, lo + 26), lxl = u16(b, lo + 28), start = lo + 30 + lnl + lxl, raw = b.subarray(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return inflateRaw(raw, usize);
      throw new Error('zip.method');
    };
    out.set(name, { size: usize, bytes: get, text: async () => dec.decode(await get()) });
    cd += 46 + nl + xl + cl;
  }
  return out;
}
