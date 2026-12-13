/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-rlf.js — relief height maps (.rlf: a text header "RELIEF FILE", "Relief is W pixels wide by H pixels high", "In real units the relief is X mm wide by Y mm high",
 * "Maximum height is ..mm", "Vertical resolution is R mm", then binary; CVT.3 wave 2). The layout was worked out from the five sample files:
 *   after the header and a run of 0xFF bytes the heights follow as little-endian u16 values (row after row, one value per pixel, height = value x Vertical resolution) cut into
 *   segments, each "u16 byte count, then that many bytes"; every segment after the first repeats the last two values of the one before it (4 bytes), which are dropped.
 *   The last row of two samples (grand canyon, half dome) is cut short in the file: those pixels are filled from the row above, and the count is said.
 * The map becomes a closed solid: the height surface (sampled at most 120 x 120 (a finer grid only draws as a mass of edge lines)), side walls and a flat base at z = 0, in millimeters.
 * Not read: relief layers / components of the original program, the 0.1 mm "position" offset, tools.
 *   readRlf(bytes, { max }) → scene (Z up, unit 0.001 m)
 */
import { newScene, note, u8, bad } from './core.js';

export function readRlf(input, opts = {}) {
  const b = u8(input), S = newScene('Relief height map', 'z', 0.001);
  const head = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 600)));
  if (!/RELIEF FILE/.test(head)) throw bad('RLF', 'it is not a relief file (no RELIEF FILE header)');
  const m1 = /(\d+) pixels wide by (\d+) pixels high/.exec(head), m2 = /([\d.]+)mm wide by ([\d.]+)mm high/.exec(head), m3 = /Vertical resolution is ([\d.]+)mm/.exec(head), m4 = /Maximum height is ([\d.]+)mm/.exec(head);
  if (!m1 || !m2 || !m3) throw bad('RLF', 'the header lacks the size or the vertical resolution');
  const W = +m1[1], H = +m1[2], ww = +m2[1], hh = +m2[2], res = +m3[1], claimed = m4 ? +m4[1] : 0;
  if (!(W > 1 && H > 1 && W * H <= 40e6 && res > 0)) throw bad('RLF', 'the size is not usable');
  let j = head.indexOf('\xff\xff\xff\xff\xff\xff\xff\xff');
  if (j < 0) throw bad('RLF', 'the data block was not found');
  while (j < b.length && b[j] === 0xff) j++;
  const need = W * H * 2, out = new Uint8Array(need + 65536); let n = 0, p = j, first = true;
  while (p + 2 <= b.length && n < need) {
    const len = b[p] | (b[p + 1] << 8), seg = b.subarray(p + 2, Math.min(b.length, p + 2 + len));
    const part = first ? seg : seg.subarray(4); first = false;
    out.set(part.subarray(0, Math.min(part.length, out.length - n)), n); n += part.length; p += 2 + len;
  }
  const have = Math.min(Math.floor(n / 2), W * H), v = new Uint16Array(W * H);
  for (let i = 0; i < have; i++) v[i] = out[i * 2] | (out[i * 2 + 1] << 8);
  if (have < W * H) throw bad('RLF', 'the height data is cut short');
  const hiRaw = claimed ? Math.round(claimed / res * 1.02) : 65535;
  let fixed = 0;   // spikes from the cut-short last row: use the pixel above
  for (let i = 0; i < v.length; i++) if (v[i] > hiRaw) { v[i] = i >= W ? v[i - W] : 0; fixed++; }
  if (fixed) note(S, 'the last row of the file is incomplete: ' + fixed + ' pixels were filled from the row above', 1);
  let vmax = 0; for (let i = 0; i < v.length; i++) if (v[i] > vmax) vmax = v[i];
  const max = opts.max || 120, sx = Math.max(1, Math.ceil(W / max)), sy = Math.max(1, Math.ceil(H / max));
  const cols = Math.floor((W - 1) / sx) + 1, rows = Math.floor((H - 1) / sy) + 1;
  const px = ww / (W - 1), py = hh / (H - 1);
  const P = [];   // top grid, then base grid
  const at = (c, r) => v[Math.min(H - 1, r * sy) * W + Math.min(W - 1, c * sx)] * res;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) P.push(Math.min(W - 1, c * sx) * px, (H - 1 - Math.min(H - 1, r * sy)) * py, at(c, r));
  const nTop = cols * rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) P.push(Math.min(W - 1, c * sx) * px, (H - 1 - Math.min(H - 1, r * sy)) * py, 0);
  const counts = [], idx = [], quad = (a, bq, c, d) => { counts.push(4); idx.push(a, bq, c, d); };
  const T = (c, r) => r * cols + c, B = (c, r) => nTop + r * cols + c;
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) { quad(T(c, r), T(c, r + 1), T(c + 1, r + 1), T(c + 1, r)); quad(B(c, r), B(c + 1, r), B(c + 1, r + 1), B(c, r + 1)); }   // top faces up (rows run toward -y), base faces down
  for (let c = 0; c + 1 < cols; c++) { quad(T(c, 0), T(c + 1, 0), B(c + 1, 0), B(c, 0)); quad(T(c, rows - 1), B(c, rows - 1), B(c + 1, rows - 1), T(c + 1, rows - 1)); }
  for (let r = 0; r + 1 < rows; r++) { quad(T(0, r), B(0, r), B(0, r + 1), T(0, r + 1)); quad(T(cols - 1, r), T(cols - 1, r + 1), B(cols - 1, r + 1), B(cols - 1, r)); }
  S.meshes.push({ name: 'Relief', P: Float64Array.from(P), counts: Int32Array.from(counts), idx: Int32Array.from(idx) });
  S.info = { width: W, height: H, widthMm: ww, heightMm: hh, maxHeightMm: vmax * res, shown: cols + ' x ' + rows };
  note(S, 'the height map is shown as a closed solid sampled at ' + cols + ' x ' + rows + ' points');
  return S;
}
