/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — DOM-free encoder; the words a person sees go through t() in qr-cmd.js. */
/**
 * qr-encode.js — a QR code from text (MW.32). Our own encoder, DOM-free (bin/test-qr-encode.mjs runs it in Node).
 * Byte mode (UTF-8), versions 1 to 10, error correction L, M, Q or H, the smallest version that fits, the mask with the lowest
 * penalty of the four standard rules, format bits and (from version 7) version bits. The block tables follow the public
 * description of ISO/IEC 18004; the test checks them by their total codewords per version and by decoding.
 *
 *   encodeQr(text, { ecc = 'M', version = 0 }) → { ok: true, size, modules (Uint8Array, row by row, 1 = dark), version, ecc, mask, bytes }
 *                                              | { ok: false, max }   max = the most bytes that fit (version 10 at this level)
 *   maxBytes(version, ecc) · formatBits(ecc, mask) · penalty(modules, size) · runsOf(modules, size) → [{ x, y, w }] dark runs per row
 *   QR_BLOCKS · QR_TOTAL · MAX_VERSION
 */
export const MAX_VERSION = 10;
export const QR_TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];   // codewords of the whole symbol, per version
// [ec codewords per block, blocks of the first size, data codewords of each, blocks of the second size, data codewords of each]
export const QR_BLOCKS = {
  1: { L: [7, 1, 19, 0, 0], M: [10, 1, 16, 0, 0], Q: [13, 1, 13, 0, 0], H: [17, 1, 9, 0, 0] },
  2: { L: [10, 1, 34, 0, 0], M: [16, 1, 28, 0, 0], Q: [22, 1, 22, 0, 0], H: [28, 1, 16, 0, 0] },
  3: { L: [15, 1, 55, 0, 0], M: [26, 1, 44, 0, 0], Q: [18, 2, 17, 0, 0], H: [22, 2, 13, 0, 0] },
  4: { L: [20, 1, 80, 0, 0], M: [18, 2, 32, 0, 0], Q: [26, 2, 24, 0, 0], H: [16, 4, 9, 0, 0] },
  5: { L: [26, 1, 108, 0, 0], M: [24, 2, 43, 0, 0], Q: [18, 2, 15, 2, 16], H: [22, 2, 11, 2, 12] },
  6: { L: [18, 2, 68, 0, 0], M: [16, 4, 27, 0, 0], Q: [24, 4, 19, 0, 0], H: [28, 4, 15, 0, 0] },
  7: { L: [20, 2, 78, 0, 0], M: [18, 4, 31, 0, 0], Q: [18, 2, 14, 4, 15], H: [26, 4, 13, 1, 14] },
  8: { L: [24, 2, 97, 0, 0], M: [22, 2, 38, 2, 39], Q: [22, 4, 18, 2, 19], H: [26, 4, 14, 2, 15] },
  9: { L: [30, 2, 116, 0, 0], M: [22, 3, 36, 2, 37], Q: [20, 4, 16, 4, 17], H: [24, 4, 12, 4, 13] },
  10: { L: [18, 2, 68, 2, 69], M: [26, 4, 43, 1, 44], Q: [24, 6, 19, 2, 20], H: [28, 6, 15, 2, 16] },
};
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const ECC_BITS = { L: 1, M: 0, Q: 3, H: 2 };
export const sizeOf = (v) => 17 + 4 * v;
const dataWords = (v, ecc) => { const [, a, da, b, db] = QR_BLOCKS[v][ecc]; return a * da + b * db; };
/** Bytes of text that fit (byte mode: 4 mode bits + 8 or 16 count bits, then the bytes). */
export const maxBytes = (v, ecc) => Math.floor((dataWords(v, ecc) * 8 - 4 - (v >= 10 ? 16 : 8)) / 8);

// Reed–Solomon over GF(256), polynomial 0x11d
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const generatorCache = new Map();
function generator(n) {
  if (generatorCache.has(n)) return generatorCache.get(n);
  let g = [1];
  for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= gmul(g[j], EXP[i]); } g = next; }
  generatorCache.set(n, g);
  return g;
}
function rsEncode(data, nsym) {
  const g = generator(nsym), res = new Array(nsym).fill(0);
  for (const d of data) { const f = d ^ res[0]; res.shift(); res.push(0); if (f) for (let j = 0; j < nsym; j++) res[j] ^= gmul(g[j + 1], f); }
  return res;
}

/** BCH(15,5) format word for a level and mask, already xor 0x5412. */
export function formatBits(ecc, mask) {
  const data = (ECC_BITS[ecc] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  return (((data << 10) | (rem & 0x3ff)) ^ 0x5412) & 0x7fff;
}
/** BCH(18,6) version word (versions 7 and up). */
export function versionBits(v) {
  let rem = v;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
  return (v << 12) | (rem & 0xfff);
}

/** The grid with the function patterns drawn; fn marks those cells (finders, separators, timing, alignment, format and version areas, dark module). */
export function frame(v) {
  const n = sizeOf(v), m = new Uint8Array(n * n), fn = new Uint8Array(n * n);
  const set = (x, y, d) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y * n + x] = d ? 1 : 0; fn[y * n + x] = 1; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); } };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const pos = ALIGN[v];
  for (const cy of pos) for (const cx of pos) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === pos[pos.length - 1]) || (cy === 6 && cx === pos[pos.length - 1])) continue;   // the three finder corners
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  for (let i = 0; i < 9; i++) if (i !== 6) { set(8, i, 0); set(i, 8, 0); }   // MW.648: (8, 6) and (6, 8) belong to the timing patterns and stay as drawn there
  for (let i = 0; i < 8; i++) { set(n - 1 - i, 8, 0); set(8, n - 1 - i, 0); }
  set(8, n - 8, 1);
  if (v >= 7) for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = (i % 3) + n - 11; set(b, a, 0); set(a, b, 0); }
  return { n, m, fn };
}
const MASKS = [(i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0, (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0];
export const maskFn = (k) => MASKS[k];
function placeInfo(m, n, v, ecc, mask) {
  const bits = formatBits(ecc, mask), put = (x, y, b) => { m[y * n + x] = (bits >> b) & 1; };
  for (let i = 0; i <= 5; i++) put(8, i, i); put(8, 7, 6); put(8, 8, 7); put(7, 8, 8); for (let i = 9; i < 15; i++) put(14 - i, 8, i);
  for (let i = 0; i < 8; i++) put(n - 1 - i, 8, i); for (let i = 8; i < 15; i++) put(8, n - 15 + i, i);
  m[(n - 8) * n + 8] = 1;
  if (v >= 7) { const vb = versionBits(v); for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = (i % 3) + n - 11, bit = (vb >> i) & 1; m[a * n + b] = bit; m[b * n + a] = bit; } }
}
/** The cells the codeword bits fill, in order (x, y). */
export function dataOrder(n, fn) {
  const cells = [];
  for (let right = n - 1, up = true; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) { const y = up ? n - 1 - k : k; for (let j = 0; j < 2; j++) { const x = right - j; if (!fn[y * n + x]) cells.push([x, y]); } }
    up = !up;
  }
  return cells;
}
/** The four penalty rules of the standard for a finished grid (runs of 5+, 2×2 blocks, finder-like 1:1:3:1:1 with 4 light, dark share). */
export function penalty(m, n) {
  let p = 0, dark = 0;
  const at = (x, y) => m[y * n + x];
  for (let y = 0; y < n; y++) { let run = 1; for (let x = 1; x <= n; x++) { if (x < n && at(x, y) === at(x - 1, y)) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; } } }
  for (let x = 0; x < n; x++) { let run = 1; for (let y = 1; y <= n; y++) { if (y < n && at(x, y) === at(x, y - 1)) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; } } }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = at(x, y); if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) p += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1];
  const scan = (get) => {
    for (let a = 0; a < n; a++) for (let b = 0; b + 6 < n; b++) {
      let hit = true;
      for (let k = 0; k < 7 && hit; k++) if (get(a, b + k) !== pat[k]) hit = false;
      if (!hit) continue;
      const before = b >= 4 && [1, 2, 3, 4].every((k) => get(a, b - k) === 0), after = b + 10 < n && [7, 8, 9, 10].every((k) => get(a, b + k) === 0);
      if (before) p += 40;
      if (after) p += 40;
    }
  };
  scan((a, b) => at(b, a)); scan((a, b) => at(a, b));
  for (let i = 0; i < n * n; i++) dark += m[i];
  p += 10 * Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5);
  return p;
}

/** Dark runs, row by row: [{ x, y, w }] with y = 0 the top row. Joining the runs of one row gives the same cells as the grid. */
export function runsOf(m, n) {
  const out = [];
  for (let y = 0; y < n; y++) { let x = 0; while (x < n) { if (!m[y * n + x]) { x++; continue; } let e = x; while (e < n && m[y * n + e]) e++; out.push({ x, y, w: e - x }); x = e; } }
  return out;
}

export function encodeQr(text, { ecc = 'M', version = 0 } = {}) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  if (!ECC_BITS.hasOwnProperty(ecc)) ecc = 'M';
  const max = maxBytes(MAX_VERSION, ecc);
  let v = version;
  if (!v) { for (v = 1; v <= MAX_VERSION; v++) if (bytes.length <= maxBytes(v, ecc)) break; }
  if (v > MAX_VERSION || v < 1 || bytes.length > maxBytes(v, ecc)) return { ok: false, max };
  const [ecPer, nA, dA, nB, dB] = QR_BLOCKS[v][ecc], dataCw = nA * dA + nB * dB;
  const cb = v >= 10 ? 16 : 8;
  let bits = '0100' + bytes.length.toString(2).padStart(cb, '0');
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  bits += '0'.repeat(Math.min(4, dataCw * 8 - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const cw = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8), 2));
  for (let pad = 0xec; cw.length < dataCw; pad ^= 0xec ^ 0x11) cw.push(pad);
  const blocksD = [], blocksE = [];
  let at = 0;
  for (let b = 0; b < nA + nB; b++) { const len = b < nA ? dA : dB, d = cw.slice(at, at + len); at += len; blocksD.push(d); blocksE.push(rsEncode(d, ecPer)); }
  const all = [];
  for (let i = 0; i < Math.max(dA, dB); i++) for (const d of blocksD) if (i < d.length) all.push(d[i]);
  for (let i = 0; i < ecPer; i++) for (const e of blocksE) all.push(e[i]);
  const { n, m, fn } = frame(v), cells = dataOrder(n, fn);
  let bi = 0;
  for (const [x, y] of cells) { m[y * n + x] = bi < all.length * 8 ? (all[bi >> 3] >> (7 - (bi & 7))) & 1 : 0; bi++; }
  let best = -1, bestP = Infinity, bestM = null;
  for (let k = 0; k < 8; k++) {
    const c = m.slice();
    for (const [x, y] of cells) if (MASKS[k](y, x)) c[y * n + x] ^= 1;
    placeInfo(c, n, v, ecc, k);
    const p = penalty(c, n);
    if (p < bestP) { bestP = p; best = k; bestM = c; }
  }
  return { ok: true, size: n, modules: bestM, version: v, ecc, mask: best, bytes: bytes.length };
}
