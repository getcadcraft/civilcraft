/* SPDX-License-Identifier: Apache-2.0 */
/**
 * codes.js — reading codes and text from a grey picture (0.12 EC.21.2). DOM-free, no libraries, doubles throughout.
 * A picture is the { w, h, data } of lib/bench/vision.js (0 black … 255 white).
 *
 *   Code 128   encode / draw / read, sets A, B and C with code changes, check digit verified. Pattern table: the widths of the 107 symbol
 *              characters as printed in every public description of the symbology; checked here by internal consistency (each has 11 modules,
 *              6 bars and spaces, an even number of dark modules, all distinct) and by round trip — not against the standard's own table.
 *   EAN-13     encode / draw / read, check digit verified (the digit sets are the public L, G and R sets; known real numbers are in the tests).
 *   QR code    versions 1 to 4, error correction L, M, Q, H: encode (byte mode), read from a module grid or from a picture (upright or turned
 *              in quarter turns, small tilt; no perspective), byte, numeric and alphanumeric modes, Reed–Solomon error correction (Berlekamp–Massey).
 *              Format: layout, masks, format bits and block structure of ISO/IEC 18004 as repeated in public descriptions; not read in the standard.
 *   Text       a first reader for capital letters, digits, "-" and "." drawn upright as dark marks on a light ground, in the block font of
 *              this file (5 × 7 dots; our own drawing of the shapes) or any plain upright face close to it. NOT a general text reader:
 *              no lower case, no slanted or joined writing, 0 and O (1 and I, 5 and S, 8 and B) differ only slightly (give `alphabet` to
 *              say which the field holds).
 *
 *   code128: { encode(text, { set }) → modules, valueOf(modules) , draw(modules, opts) → picture, read(picture) → { ok, text, … } }
 *   ean13:   { encode(digits) → modules, checkDigit(12 digits), draw, read }
 *   qr:      { encode(text, { ecc, version }) → { size, modules: Uint8Array, version, ecc, mask }, read(picture) → …, decodeMatrix(matrix) → …, draw(qr, opts) → picture }
 *   text:    { draw(string, opts) → picture, read(picture, { alphabet }) → { ok, lines: [string], confidence } }
 *   gf: { mul, rsEncode, rsDecode } Reed–Solomon over GF(2^8), polynomial 0x11D (the one QR uses)
 */
import { image, otsu } from './vision.js';
import { msg } from './messages.js';

const thresholdOf = (img) => (img.data.length ? otsu(img) : 128);

/** Render a list of modules (1 = dark) as a picture with a quiet zone. */
function drawModules(mods, { moduleWidth = 2, height = 40, quiet = 10 } = {}) {
  const w = (mods.length + 2 * quiet) * moduleWidth, img = image(w, height, 255);
  for (let i = 0; i < mods.length; i++) if (mods[i]) for (let y = 0; y < height; y++) for (let k = 0; k < moduleWidth; k++) img.data[y * w + (quiet + i) * moduleWidth + k] = 0;
  return img;
}
/** Dark / light run lengths of one row, starting with whatever colour the row starts with (dark = value below the threshold). */
function runsOfRow(img, y, t) {
  const runs = []; let cur = img.data[y * img.w] < t, len = 0;
  for (let x = 0; x < img.w; x++) { const d = img.data[y * img.w + x] < t; if (d === cur) len++; else { runs.push({ dark: cur, len }); cur = d; len = 1; } }
  runs.push({ dark: cur, len });
  return runs;
}

// ================================================================================== Code 128
const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
export const CODE128_PATTERNS = C128;
const START = { A: 103, B: 104, C: 105 }, STOP = 106;
const toModules = (pat) => { const out = []; let dark = 1; for (const ch of pat) { for (let i = 0; i < Number(ch); i++) out.push(dark); dark ^= 1; } return out; };
const charB = (v) => String.fromCharCode(v + 32), charA = (v) => String.fromCharCode(v < 64 ? v + 32 : v - 64);

export const code128 = {
  /** text → modules (1 = dark), start code and check character included. set: 'auto' (C for an even run of digits, else B), 'B' or 'C'. */
  encode(text, { set = 'auto' } = {}) {
    const s = String(text); if (!s.length) throw new Error('empty');
    const useC = set === 'C' || (set === 'auto' && /^\d+$/.test(s) && s.length % 2 === 0 && s.length >= 4);
    const values = [];
    if (useC) { if (!/^\d+$/.test(s) || s.length % 2) throw new Error(msg('ccbench.codes.set_c_digits')); values.push(START.C); for (let i = 0; i < s.length; i += 2) values.push(Number(s.slice(i, i + 2))); }
    else { values.push(START.B); for (const ch of s) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) throw new Error(msg('ccbench.codes.set_b_char')); values.push(c - 32); } }
    let sum = values[0]; for (let i = 1; i < values.length; i++) sum += i * values[i];
    values.push(sum % 103, STOP);
    return values.flatMap((v) => toModules(C128[v]));
  },
  draw: drawModules,
  /** The values of one decoded symbol → text, following code changes and shifts. */
  textOf(values) {
    let set = values[0] === START.A ? 'A' : values[0] === START.B ? 'B' : 'C', out = '', shift = false;
    for (const v of values.slice(1)) {
      if (set === 'C') { if (v <= 99) out += String(v).padStart(2, '0'); else if (v === 100) set = 'B'; else if (v === 101) set = 'A'; continue; }
      if (v <= 95) { out += (shift ? (set === 'A' ? 'B' : 'A') : set) === 'A' ? charA(v) : charB(v); shift = false; }
      else if (v === 98) shift = true; else if (v === 99) set = 'C'; else if (v === 100 && set === 'A') set = 'B'; else if (v === 101 && set === 'B') set = 'A';
    }
    return out;
  },
  valueOf(modules) {                       // modules → symbol values (no check), or null
    const runs = []; let cur = modules[0], len = 0; for (const m of modules) { if (m === cur) len++; else { runs.push(len); cur = m; len = 1; } } runs.push(len);
    const vals = [];
    for (let i = 0; i + 6 <= runs.length; i += 6) { const p = runs.slice(i, i + 6).join(''); let v = C128.indexOf(p); if (v < 0 && runs.length - i === 7) v = STOP; if (v < 0) return null; vals.push(v); }
    return vals;
  },
  /** Read one picture: tries every row, both directions. → { ok, text, row, reversed, values } */
  read(img) {
    const t = thresholdOf(img);
    for (let y = Math.floor(img.h / 2), k = 0; k < img.h; k++, y = Math.floor(img.h / 2) + (k % 2 ? (k + 1) / 2 : -k / 2)) {
      if (y < 0 || y >= img.h) continue;
      const runs = runsOfRow(img, y, t);
      for (const rev of [false, true]) {
        const r = rev ? runs.slice().reverse() : runs, got = decodeRuns128(r);
        if (got) return { ok: true, text: got.text, row: y, reversed: rev, values: got.values };
      }
    }
    return { ok: false, why: 'no_code' };
  },
};
function decodeRuns128(runs) {
  for (let s = 0; s + 12 <= runs.length; s++) {
    if (!runs[s].dark) continue;
    const six = (i) => runs.slice(i, i + 6), tot = (a) => a.reduce((x, r) => x + r.len, 0);
    const first = six(s), mod = tot(first) / 11;
    if (mod < 1) continue;
    const match = (a, m, pats) => { let best = -1, bd = Infinity; for (let v = 0; v < pats.length; v++) { const p = C128[v]; if (p.length !== a.length) continue; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i].len / m - Number(p[i])); if (d < bd) { bd = d; best = v; } } return bd < 1.2 ? best : -1; };
    const st = match(first, mod, C128.slice(0, 107));
    if (st < 103 || st > 105) continue;
    const values = [st]; let i = s + 6, ok = false;
    for (let guard = 0; guard < 200 && i + 6 <= runs.length; guard++) {
      if (i + 7 <= runs.length) { const stop = runs.slice(i, i + 7), m = stop.reduce((x, r) => x + r.len, 0) / 13; let d = 0; for (let k = 0; k < 7; k++) d += Math.abs(stop[k].len / m - Number(C128[STOP][k])); if (d < 1.2 && stop[0].dark && Math.abs(m - mod) / mod < 0.35) { ok = true; break; } }
      const a = six(i), m = tot(a) / 11, v = match(a, m, C128.slice(0, 103));
      if (v < 0 || Math.abs(m - mod) / mod > 0.35) break;
      values.push(v); i += 6;
    }
    if (!ok || values.length < 3) continue;
    const check = values[values.length - 1]; let sum = values[0]; for (let k = 1; k < values.length - 1; k++) sum += k * values[k];
    if (sum % 103 !== check) continue;
    return { text: code128.textOf(values.slice(0, -1)), values };
  }
  return null;
}

// ================================================================================== EAN-13
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_R = EAN_L.map((p) => p.replace(/[01]/g, (c) => (c === '0' ? '1' : '0')));
const EAN_G = EAN_R.map((p) => p.split('').reverse().join(''));
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export const ean13 = {
  /** Check digit of 12 digits (EAN / GS1: weights 1, 3 alternating from the left over the 12 digits; the digit that brings the sum to a multiple of 10). */
  checkDigit(d12) { let s = 0; for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1); return (10 - (s % 10)) % 10; },
  valid(d13) { return /^\d{13}$/.test(d13) && ean13.checkDigit(d13.slice(0, 12)) === Number(d13[12]); },
  encode(digits) {
    let d = String(digits); if (/^\d{12}$/.test(d)) d += ean13.checkDigit(d);
    if (!ean13.valid(d)) throw new Error(msg('ccbench.codes.ean13_invalid'));
    const par = EAN_PARITY[Number(d[0])]; let bits = '101';
    for (let i = 0; i < 6; i++) bits += (par[i] === 'L' ? EAN_L : EAN_G)[Number(d[1 + i])];
    bits += '01010'; for (let i = 0; i < 6; i++) bits += EAN_R[Number(d[7 + i])]; bits += '101';
    return Array.from(bits, Number);
  },
  draw: drawModules,
  decodeModules(bits) {                     // 95 modules → digits | null
    if (bits.length !== 95) return null; const s = bits.join('');
    if (s.slice(0, 3) !== '101' || s.slice(45, 50) !== '01010' || s.slice(92) !== '101') return null;
    let first = '', par = '', d = '';
    for (let i = 0; i < 6; i++) { const w = s.slice(3 + 7 * i, 10 + 7 * i), l = EAN_L.indexOf(w), g = EAN_G.indexOf(w); if (l >= 0) { par += 'L'; d += l; } else if (g >= 0) { par += 'G'; d += g; } else return null; }
    const f = EAN_PARITY.indexOf(par); if (f < 0) return null; first = String(f);
    for (let i = 0; i < 6; i++) { const r = EAN_R.indexOf(s.slice(50 + 7 * i, 57 + 7 * i)); if (r < 0) return null; d += r; }
    const out = first + d; return ean13.valid(out) ? out : null;
  },
  read(img) {
    const t = thresholdOf(img);
    for (let k = 0; k < img.h; k++) {
      const y = Math.floor(img.h / 2) + (k % 2 ? (k + 1) / 2 : -k / 2); if (y < 0 || y >= img.h) continue;
      let x0 = -1, x1 = -1; for (let x = 0; x < img.w; x++) if (img.data[y * img.w + x] < t) { if (x0 < 0) x0 = x; x1 = x; }
      if (x0 < 0) continue;
      const mod = (x1 - x0 + 1) / 95; if (mod < 0.9) continue;
      const bits = []; for (let m = 0; m < 95; m++) bits.push(img.data[y * img.w + Math.min(img.w - 1, Math.floor(x0 + (m + 0.5) * mod))] < t ? 1 : 0);
      for (const b of [bits, bits.slice().reverse()]) { const d = ean13.decodeModules(b); if (d) return { ok: true, text: d, row: y, reversed: b !== bits }; }
    }
    return { ok: false, why: 'no_code' };
  },
};

// ================================================================================== Reed-Solomon over GF(256)
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0), gdiv = (a, b) => { if (!b) throw new Error('divide by zero') /* i18n-ignore: internal Galois-field check, never reached with valid input */; return a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0; };
const gpow = (a, n) => EXP[(LOG[a] * n) % 255];
function generator(n) { let g = [1]; for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= gmul(g[j], EXP[i]); } g = next; } return g; }
function rsEncode(data, nsym) { const g = generator(nsym), res = new Array(nsym).fill(0); for (const d of data) { const f = d ^ res[0]; res.shift(); res.push(0); if (f) for (let j = 0; j < nsym; j++) res[j] ^= gmul(g[j + 1], f); } return res; }
/** → { ok, data, corrected } (data = the message part, errors repaired when there are at most nsym/2) */
function rsDecode(received, nsym) {
  const r = received.slice(), n = r.length, S = [];
  const evalAt = (poly, x) => { let y = 0; for (const c of poly) y = gmul(y, x) ^ c; return y; };
  let bad = false; for (let j = 0; j < nsym; j++) { S.push(evalAt(r, EXP[j])); if (S[j]) bad = true; }
  if (!bad) return { ok: true, data: r.slice(0, n - nsym), corrected: 0 };
  // Berlekamp–Massey
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let i = 0; i < nsym; i++) {
    let d = S[i]; for (let j = 1; j <= L; j++) d ^= gmul(C[j] || 0, S[i - j]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), coef = gdiv(d, b); while (C.length < B.length + m) C.push(0);
    for (let j = 0; j < B.length; j++) C[j + m] ^= gmul(coef, B[j]);
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L > nsym / 2) return { ok: false, why: 'too_many_errors' };
  // Chien search: position p (from the left) has locator X = α^(n−1−p); root of C at X^-1
  const pos = [];
  for (let p = 0; p < n; p++) { const xinv = EXP[(255 - ((n - 1 - p) % 255)) % 255]; let v = 0, pw = 1; for (let j = 0; j < C.length; j++) { v ^= gmul(C[j], pw); pw = gmul(pw, xinv); } if (v === 0) pos.push(p); }
  if (pos.length !== L) return { ok: false, why: 'locator_fails' };
  // error evaluator Ω(x) = S(x)·C(x) mod x^nsym with S(x) = Σ S_j x^j; Forney (first root α^0): e = X · Ω(X^-1) / C'(X^-1)
  const omega = new Array(nsym).fill(0); for (let i = 0; i < nsym; i++) for (let j = 0; j < C.length && i - j >= 0; j++) omega[i] ^= gmul(C[j], S[i - j]);
  for (const p of pos) {
    const X = EXP[(n - 1 - p) % 255], xinv = EXP[(255 - ((n - 1 - p) % 255)) % 255];
    let num = 0, pw = 1; for (let j = 0; j < omega.length; j++) { num ^= gmul(omega[j], pw); pw = gmul(pw, xinv); }
    let den = 0; pw = 1; for (let j = 1; j < C.length; j += 2) { den ^= gmul(C[j], pw); pw = gmul(pw, gmul(xinv, xinv)); }     // formal derivative: odd terms only
    if (!den) return { ok: false, why: 'derivative_zero' };
    r[p] ^= gmul(X, gdiv(num, den));
  }
  for (let j = 0; j < nsym; j++) if (evalAt(r, EXP[j])) return { ok: false, why: 'not_repaired' };
  return { ok: true, data: r.slice(0, n - nsym), corrected: pos.length };
}
export const gf = { mul: gmul, div: gdiv, pow: gpow, generator, rsEncode, rsDecode, EXP, LOG };

// ================================================================================== QR code, versions 1 to 4
// [total codewords, ec codewords per block, blocks] per version and level (the block structure of the symbol, data = total − ec × blocks)
const QR_BLOCKS = {
  1: { L: [26, 7, 1], M: [26, 10, 1], Q: [26, 13, 1], H: [26, 17, 1] },
  2: { L: [44, 10, 1], M: [44, 16, 1], Q: [44, 22, 1], H: [44, 28, 1] },
  3: { L: [70, 15, 1], M: [70, 26, 1], Q: [70, 18, 2], H: [70, 22, 2] },
  4: { L: [100, 20, 1], M: [100, 18, 2], Q: [100, 26, 2], H: [100, 16, 4] },
};
const ECC_BITS = { L: 1, M: 0, Q: 3, H: 2 }, ECC_OF = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' };
export const QR_CAPACITY = Object.fromEntries(Object.entries(QR_BLOCKS).map(([v, o]) => [v, Object.fromEntries(Object.entries(o).map(([l, [t, e, b]]) => [l, { dataCodewords: t - e * b, bytes: t - e * b - 2 }]))]));
const sizeOf = (v) => 17 + 4 * v;
function formatBits(ecc, mask) {          // BCH(15,5), generator 10100110111 (0x537), masked with 0x5412
  const data = (ECC_BITS[ecc] << 3) | mask; let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  return (((data << 10) | (rem & 0x3ff)) ^ 0x5412) & 0x7fff;
}
export const qrFormatBits = formatBits;
/** The grid with the function patterns drawn; `isFn[i]` marks those modules (finders, timing, alignment, format areas, dark module). */
function qrFrame(v) {
  const n = sizeOf(v), m = new Uint8Array(n * n), fn = new Uint8Array(n * n), set = (x, y, d) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y * n + x] = d ? 1 : 0; fn[y * n + x] = 1; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); } };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  if (v >= 2) { const c = n - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  for (let i = 0; i < 9; i++) { set(8, i, 0); set(i, 8, 0); } for (let i = 0; i < 8; i++) { set(n - 1 - i, 8, 0); set(8, n - 1 - i, 0); }
  set(8, n - 8, 1);
  return { n, m, fn };
}
const MASKS = [(i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0, (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0];
function placeFormat(m, n, bits) {
  const put = (x, y, b) => { m[y * n + x] = (bits >> b) & 1; };
  for (let i = 0; i <= 5; i++) put(8, i, i); put(8, 7, 6); put(8, 8, 7); put(7, 8, 8); for (let i = 9; i < 15; i++) put(14 - i, 8, i);
  for (let i = 0; i < 8; i++) put(n - 1 - i, 8, i); for (let i = 8; i < 15; i++) put(8, n - 15 + i, i);
  m[(n - 8) * n + 8] = 1;
}
function dataOrder(n, fn) {                // the cells the codeword bits fill, in order
  const cells = [];
  for (let right = n - 1, up = true; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) { const y = up ? n - 1 - k : k; for (let j = 0; j < 2; j++) { const x = right - j; if (!fn[y * n + x]) cells.push([x, y]); } }
    up = !up;
  }
  return cells;
}
function penalty(m, n) {
  let p = 0, dark = 0;
  const at = (x, y) => m[y * n + x];
  for (let y = 0; y < n; y++) { let run = 1; for (let x = 1; x <= n; x++) { if (x < n && at(x, y) === at(x - 1, y)) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; } } }
  for (let x = 0; x < n; x++) { let run = 1; for (let y = 1; y <= n; y++) { if (y < n && at(x, y) === at(x, y - 1)) run++; else { if (run >= 5) p += 3 + (run - 5); run = 1; } } }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = at(x, y); if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) p += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1];
  const scan = (get) => { for (let a = 0; a < n; a++) for (let b = 0; b + 6 < n; b++) { let hit = true; for (let k = 0; k < 7 && hit; k++) if (get(a, b + k) !== pat[k]) hit = false; if (!hit) continue; const before = b >= 4 && [1, 2, 3, 4].every((k) => get(a, b - k) === 0), after = b + 10 < n && [7, 8, 9, 10].every((k) => get(a, b + k) === 0); if (before) p += 40; if (after) p += 40; } };
  scan((a, b) => at(b, a)); scan((a, b) => at(a, b));
  for (let i = 0; i < n * n; i++) dark += m[i];
  p += 10 * (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1 < 0 ? 0 : Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1);
  return p;
}
export const qr = {
  /** text → { size, modules (1 = dark, row by row), version, ecc, mask, bytes } in byte mode (UTF-8). Chooses the smallest version that fits unless one is given. */
  encode(text, { ecc = 'M', version = 0, mask = -1 } = {}) {
    const bytes = new TextEncoder().encode(String(text));
    let v = version; if (!v) { for (v = 1; v <= 4; v++) if (bytes.length <= QR_CAPACITY[v][ecc].bytes) break; }
    if (v > 4 || !QR_BLOCKS[v] || !QR_BLOCKS[v][ecc]) throw new Error(msg('ccbench.codes.qr_too_long_versions'));
    const [total, ecPer, nb] = QR_BLOCKS[v][ecc], dataCw = total - ecPer * nb;
    if (bytes.length > dataCw - 2) throw new Error(msg('ccbench.codes.qr_too_long'));
    let bits = '0100' + bytes.length.toString(2).padStart(8, '0'); for (const b of bytes) bits += b.toString(2).padStart(8, '0');
    bits += '0'.repeat(Math.min(4, dataCw * 8 - bits.length)); bits += '0'.repeat((8 - (bits.length % 8)) % 8);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8), 2));
    for (let pad = 0xec; cw.length < dataCw; pad ^= 0xec ^ 0x11) cw.push(pad);
    const per = dataCw / nb, blocksD = [], blocksE = [];
    for (let b = 0; b < nb; b++) { const d = cw.slice(b * per, (b + 1) * per); blocksD.push(d); blocksE.push(rsEncode(d, ecPer)); }
    const all = []; for (let i = 0; i < per; i++) for (let b = 0; b < nb; b++) all.push(blocksD[b][i]); for (let i = 0; i < ecPer; i++) for (let b = 0; b < nb; b++) all.push(blocksE[b][i]);
    const { n, m, fn } = qrFrame(v), cells = dataOrder(n, fn);
    let bi = 0; for (const [x, y] of cells) { const bit = bi < all.length * 8 ? (all[bi >> 3] >> (7 - (bi & 7))) & 1 : 0; m[y * n + x] = bit; bi++; }
    let best = -1, bestP = Infinity, bestM = null;
    for (let k = 0; k < 8; k++) {
      if (mask >= 0 && k !== mask) continue;
      const c = m.slice(); for (const [x, y] of cells) if (MASKS[k](y, x)) c[y * n + x] ^= 1;
      placeFormat(c, n, formatBits(ecc, k)); const p = penalty(c, n); if (p < bestP) { bestP = p; best = k; bestM = c; }
    }
    return { size: n, modules: bestM, version: v, ecc, mask: best, bytes: bytes.length };
  },
  draw(code, { moduleWidth = 4, quiet = 4 } = {}) {
    const n = code.size, w = (n + 2 * quiet) * moduleWidth, img = image(w, w, 255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.modules[y * n + x]) for (let j = 0; j < moduleWidth; j++) for (let i = 0; i < moduleWidth; i++) img.data[((quiet + y) * moduleWidth + j) * w + (quiet + x) * moduleWidth + i] = 0;
    return img;
  },
  parseSegments,
  /** A module grid (rows of 0 / 1, or { size, modules }) → { ok, text, version, ecc, mask, corrected } | { ok: false, why } */
  decodeMatrix(grid) {
    const n = grid.size || grid.length, mod = grid.modules || Uint8Array.from(grid.flat()), v = (n - 17) / 4;
    if (!Number.isInteger(v) || v < 1 || v > 4) return { ok: false, why: 'size' };
    const read = (pairs) => { let b = 0; pairs.forEach(([x, y], i) => { b |= mod[y * n + x] << i; }); return b; };
    const c1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    const c2 = []; for (let i = 0; i < 8; i++) c2.push([n - 1 - i, 8]); for (let i = 8; i < 15; i++) c2.push([8, n - 15 + i]);
    let found = null, bestD = 4;
    for (const raw of [read(c1), read(c2)]) for (let e = 0; e < 4; e++) for (let k = 0; k < 8; k++) { const w = formatBits(ECC_OF[e], k); let d = 0, x = raw ^ w; while (x) { d += x & 1; x >>= 1; } if (d < bestD) { bestD = d; found = { ecc: ECC_OF[e], mask: k }; } }
    if (!found) return { ok: false, why: 'format' };
    const { fn } = qrFrame(v), cells = dataOrder(n, fn), bits = [];
    for (const [x, y] of cells) bits.push(mod[y * n + x] ^ (MASKS[found.mask](y, x) ? 1 : 0));
    const [total, ecPer, nb] = QR_BLOCKS[v][found.ecc], cw = []; for (let i = 0; i < total; i++) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k]; cw.push(b); }
    const dataPer = (total - ecPer * nb) / nb, blocks = Array.from({ length: nb }, () => []); let q = 0;
    for (let i = 0; i < dataPer; i++) for (let b = 0; b < nb; b++) blocks[b].push(cw[q++]);
    const ecs = Array.from({ length: nb }, () => []); for (let i = 0; i < ecPer; i++) for (let b = 0; b < nb; b++) ecs[b].push(cw[q++]);
    const data = []; let corrected = 0;
    for (let b = 0; b < nb; b++) { const r = rsDecode(blocks[b].concat(ecs[b]), ecPer); if (!r.ok) return { ok: false, why: 'errors:' + r.why }; corrected += r.corrected; data.push(...r.data); }
    const text = parseSegments(data, v); if (text === null) return { ok: false, why: 'segments' };
    return { ok: true, text, version: v, ecc: found.ecc, mask: found.mask, corrected, formatErrors: bestD };
  },
  /** A picture → { ok, text, … }. Finds the three corner squares by their 1:1:3:1:1 rows, reads the grid on the lines between them. */
  read(img) {
    const t = thresholdOf(img), cand = [];
    for (let y = 0; y < img.h; y++) {
      const runs = runsOfRow(img, y, t); let x = 0; const starts = [];
      for (const r of runs) { starts.push(x); x += r.len; }
      for (let i = 0; i + 4 < runs.length; i++) {
        if (!runs[i].dark) continue;
        const w = runs.slice(i, i + 5).map((r) => r.len), tot = w.reduce((a, b) => a + b, 0), m = tot / 7;
        if (m < 1.5 || Math.abs(w[0] - m) > m * 0.6 || Math.abs(w[1] - m) > m * 0.6 || Math.abs(w[2] - 3 * m) > m * 1.2 || Math.abs(w[3] - m) > m * 0.6 || Math.abs(w[4] - m) > m * 0.6) continue;
        const cx = starts[i] + tot / 2, vcol = Math.round(cx), up = vscan(img, t, vcol, y);
        if (up) cand.push({ x: cx, y: up.cy, m: (m + up.m) / 2 });
      }
    }
    const groups = []; for (const c of cand) { const g = groups.find((q) => Math.hypot(q.sx / q.n - c.x, q.sy / q.n - c.y) < Math.max(4, c.m * 3)); if (g) { g.sx += c.x; g.sy += c.y; g.sm += c.m; g.n++; } else groups.push({ sx: c.x, sy: c.y, sm: c.m, n: 1 }); }
    const f = groups.filter((g) => g.n >= 2).map((g) => ({ x: g.sx / g.n, y: g.sy / g.n, m: g.sm / g.n })).sort((a, b) => b.m - a.m);
    if (f.length < 3) return { ok: false, why: 'no_finders', found: f.length };
    // the three that agree in module size; try every triple, the right-angle corner is the one opposite the longest side
    for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) for (let c = b + 1; c < f.length; c++) {
      const T = [f[a], f[b], f[c]], ms = T.map((p) => p.m); if (Math.max(...ms) / Math.min(...ms) > 1.3) continue;
      const d = [Math.hypot(T[1].x - T[2].x, T[1].y - T[2].y), Math.hypot(T[0].x - T[2].x, T[0].y - T[2].y), Math.hypot(T[0].x - T[1].x, T[0].y - T[1].y)], corner = d.indexOf(Math.max(...d));
      const O = T[corner], P = T[(corner + 1) % 3], Q = T[(corner + 2) % 3], m = (ms[0] + ms[1] + ms[2]) / 3, side = Math.max(Math.hypot(P.x - O.x, P.y - O.y), Math.hypot(Q.x - O.x, Q.y - O.y));
      if (Math.abs(Math.hypot(P.x - O.x, P.y - O.y) - Math.hypot(Q.x - O.x, Q.y - O.y)) > side * 0.15) continue;
      const dim = Math.round(side / m + 7), v = (dim - 17) / 4; if (!Number.isInteger(v) || v < 1 || v > 4) continue;
      for (const [U, V] of [[P, Q], [Q, P]]) {
        const ux = (U.x - O.x) / (dim - 7), uy = (U.y - O.y) / (dim - 7), vx = (V.x - O.x) / (dim - 7), vy = (V.y - O.y) / (dim - 7), mod = new Uint8Array(dim * dim);
        for (let r = 0; r < dim; r++) for (let q = 0; q < dim; q++) { const x = O.x + (q - 3) * ux + (r - 3) * vx, y = O.y + (q - 3) * uy + (r - 3) * vy, xi = Math.round(x), yi = Math.round(y); mod[r * dim + q] = xi >= 0 && yi >= 0 && xi < img.w && yi < img.h && img.data[yi * img.w + xi] < t ? 1 : 0; }
        const res = qr.decodeMatrix({ size: dim, modules: mod }); if (res.ok) return res;
      }
    }
    return { ok: false, why: 'no_decode' };
  },
};
function vscan(img, t, x, y) {            // from a hit at (x, y) inside the central 3-module band of a finder, measure the vertical 1:1:3:1:1 through column x
  if (x < 0 || x >= img.w || y < 0 || y >= img.h) return null;
  const col = (yy) => img.data[yy * img.w + x] < t;
  if (!col(y)) return null;
  const run = (yy, dir) => { let e = yy; while (e + dir >= 0 && e + dir < img.h && col(e + dir) === col(yy)) e += dir; return e; };
  const c0 = run(y, -1), c1 = run(y, 1);
  if (c0 < 2 || c1 > img.h - 3) return null;
  const l0 = run(c0 - 1, -1); if (l0 < 1) return null;
  const d0 = run(l0 - 1, -1);
  const l1 = run(c1 + 1, 1); if (l1 > img.h - 2) return null;
  const d1 = run(l1 + 1, 1);
  const lens = [l0 - d0, c0 - l0, c1 - c0 + 1, l1 - c1, d1 - l1], m = (d1 - d0 + 1) / 7;
  if (Math.abs(lens[0] - m) > m * 0.7 || Math.abs(lens[1] - m) > m * 0.7 || Math.abs(lens[2] - 3 * m) > m * 1.3 || Math.abs(lens[3] - m) > m * 0.7 || Math.abs(lens[4] - m) > m * 0.7) return null;
  return { cy: (d0 + d1 + 1) / 2, m };
}
function parseSegments(data, v) {
  let bits = ''; for (const b of data) bits += b.toString(2).padStart(8, '0');
  let i = 0, out = '';
  const take = (n) => { if (i + n > bits.length) throw new Error('short'); const x = parseInt(bits.slice(i, i + n), 2); i += n; return x; };
  const AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  try {
    for (let guard = 0; guard < 500; guard++) {
      if (bits.length - i < 4) break;
      const mode = take(4);
      if (mode === 0) break;
      if (mode === 4) { const n = take(8), bytes = []; for (let k = 0; k < n; k++) bytes.push(take(8)); out += new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(bytes)); }
      else if (mode === 1) { let n = take(10); while (n >= 3) { out += String(take(10)).padStart(3, '0'); n -= 3; } if (n === 2) out += String(take(7)).padStart(2, '0'); else if (n === 1) out += String(take(4)); }
      else if (mode === 2) { let n = take(9); while (n >= 2) { const x = take(11); out += AL[Math.floor(x / 45)] + AL[x % 45]; n -= 2; } if (n === 1) out += AL[take(6)]; }
      else return null;
    }
  } catch { return null; }
  void v;
  return out;
}

// ================================================================================== text
const FONT = {
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110', '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11110 00001 00001 01110 00001 00001 11110', '4': '00010 00110 01010 10010 11111 00010 00010',
  '5': '11111 10000 11110 00001 00001 10001 01110', '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000', '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01110 10001 10000 10000 10000 10001 01110', D: '11100 10010 10001 10001 10001 10010 11100', E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000', G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111', M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001', S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001', Y: '10001 10001 01010 00100 00100 00100 00100',
  Z: '11111 00001 00010 00100 01000 10000 11111', '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 01100 01100',
};
export const FONT_GLYPHS = Object.keys(FONT);
const GL = Object.fromEntries(Object.entries(FONT).map(([k, v]) => { const rows = v.split(' '), cols = [0, 1, 2, 3, 4].filter((c) => rows.some((r) => r[c] === '1')); const c0 = cols[0], c1 = cols[cols.length - 1]; return [k, { rows: rows.map((r) => Array.from(r.slice(c0, c1 + 1), Number)), w: c1 - c0 + 1, h: 7, top: rows.findIndex((r) => r.includes('1')), bottom: 6 - [...rows].reverse().findIndex((r) => r.includes('1')) }]; }));
export const text = {
  draw(s, { scale = 4, gap = 1, margin = 3 } = {}) {
    const chars = Array.from(String(s).toUpperCase()), w = (chars.length * (5 + gap) + margin * 2) * scale, h = (7 + margin * 2) * scale, img = image(w, h, 255);
    chars.forEach((ch, k) => { const g = FONT[ch]; if (!g) return; g.split(' ').forEach((row, y) => { for (let x = 0; x < 5; x++) if (row[x] === '1') for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) img.data[((margin + y) * scale + j) * w + ((margin + k * (5 + gap) + x) * scale + i)] = 0; }); });
    return img;
  },
  read(img, { alphabet = 'alnum' } = {}) {
    const t = thresholdOf(img); let dark = 0; for (let i = 0; i < img.data.length; i++) if (img.data[i] < t) dark++;
    const inv = dark > img.data.length / 2, mask = new Uint8Array(img.w * img.h); for (let i = 0; i < mask.length; i++) mask[i] = (img.data[i] < t) !== inv ? 1 : 0;
    const allowed = Object.keys(GL).filter((c) => /[-.]/.test(c) || (alphabet === 'digits' ? /[0-9]/.test(c) : alphabet === 'letters' ? /[A-Z]/.test(c) : alphabet === 'alnum' ? /[0-9A-Z]/.test(c) : true));
    const rowSum = new Array(img.h).fill(0); for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) rowSum[y] += mask[y * img.w + x];
    const lines = []; let y = 0; while (y < img.h) { while (y < img.h && !rowSum[y]) y++; if (y >= img.h) break; let e = y; while (e < img.h && rowSum[e]) e++; lines.push([y, e]); y = e; }
    const outLines = []; let worst = 0, count = 0;
    for (const [y0, y1] of lines) {
      const colSum = new Array(img.w).fill(0); for (let yy = y0; yy < y1; yy++) for (let x = 0; x < img.w; x++) colSum[x] += mask[yy * img.w + x];
      const boxes = []; let x = 0; while (x < img.w) { while (x < img.w && !colSum[x]) x++; if (x >= img.w) break; let e = x; while (e < img.w && colSum[e]) e++; boxes.push([x, e]); x = e; }
      const lineH = y1 - y0, s = lineH / 7;
      // a line of marks that are all shorter than a letter (dots, dashes) has no letter to measure by: assume the usual height of its tallest mark times 1
      let str = '', prevEnd = null;
      for (const [x0, x1] of boxes) {
        // vertical extent of this mark
        let ty = y1, by = y0; for (let yy = y0; yy < y1; yy++) { let any = false; for (let xx = x0; xx < x1; xx++) if (mask[yy * img.w + xx]) { any = true; break; } if (any) { if (yy < ty) ty = yy; if (yy >= by) by = yy + 1; } }
        const wpx = Math.max(1, Math.round((x1 - x0) / s)), hpx = Math.max(1, Math.round((by - ty) / s)), top = Math.round((ty - y0) / s);
        const cell = (gx, gy) => { const xa = x0 + (gx * (x1 - x0)) / wpx, xb = x0 + ((gx + 1) * (x1 - x0)) / wpx, ya = ty + (gy * (by - ty)) / hpx, yb = ty + ((gy + 1) * (by - ty)) / hpx; let sum = 0, n = 0; for (let yy = Math.floor(ya); yy < Math.ceil(yb); yy++) for (let xx = Math.floor(xa); xx < Math.ceil(xb); xx++) { if (yy < 0 || xx < 0 || yy >= img.h || xx >= img.w) continue; sum += mask[yy * img.w + xx]; n++; } return n ? sum / n : 0; };
        let best = null, bd = Infinity;
        for (const ch of allowed) {
          const g = GL[ch], gh = g.bottom - g.top + 1; if (Math.abs(g.w - wpx) > 1 || Math.abs(gh - hpx) > 1 || Math.abs(g.top - top) > 1) continue;
          let d = 0; const W = Math.max(g.w, wpx), Hh = Math.max(gh, hpx);
          for (let gy = 0; gy < Hh; gy++) for (let gx = 0; gx < W; gx++) { const a = gx < wpx && gy < hpx ? cell(gx, gy) : 0, b = gx < g.w && gy < gh ? g.rows[g.top + gy][gx] : 0; d += (a - b) ** 2; }
          d /= W * Hh; if (d < bd) { bd = d; best = ch; }
        }
        if (prevEnd !== null && x0 - prevEnd > 5.5 * s) str += ' ';
        str += best === null ? '?' : best; prevEnd = x1; worst = Math.max(worst, best === null ? 1 : bd); count++;
      }
      outLines.push(str);
    }
    return { ok: count > 0 && !outLines.some((l) => l.includes('?')), lines: outLines, text: outLines.join('\n'), confidence: count ? 1 - Math.min(1, worst) : 0 };
  },
};
