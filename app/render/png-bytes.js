/* SPDX-License-Identifier: Apache-2.0 */
/**
 * png-bytes.js — an RGB PNG from plain bytes (moved out of pt-output.js, PERF.51).
 *
 *   pngBytes(w, h, rgb, bits = 8) → Uint8Array   rgb = Uint8Array (8 bits) or Uint16Array (16 bits), w·h·3
 */
import { deflateZlib } from '../exr/zlib.js';
import { crc32 } from './webm.js';

// ---- PNG (own: signature, IHDR, one IDAT, IEND; filter 0 rows) ----
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
export function pngBytes(w, h, rgb, bits = 8) {
  const bpp = bits === 16 ? 6 : 3, row = w * bpp + 1, raw = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < w * 3; x++) {
      const v = rgb[y * w * 3 + x], o = y * row + 1 + (bits === 16 ? x * 2 : x);
      if (bits === 16) { raw[o] = v >>> 8; raw[o + 1] = v & 255; } else raw[o] = v;
    }
  }
  const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer);
  hv.setUint32(0, w); hv.setUint32(4, h); ihdr[8] = bits; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), chunk('IDAT', deflateZlib(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
