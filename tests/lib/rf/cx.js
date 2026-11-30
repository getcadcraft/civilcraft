/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cx.js — complex numbers and small dense complex matrices for the RF engine (0.12 EC.8). Plain objects { re, im }, 64-bit floats, no dependencies.
 * A matrix is an array of rows of complex numbers. Gauss-Jordan with partial pivoting is the textbook method (any numerical linear algebra text).
 */
export const C = (re = 0, im = 0) => ({ re, im });
export const ZERO = Object.freeze(C(0, 0)), ONE = Object.freeze(C(1, 0)), J = Object.freeze(C(0, 1));
export const cadd = (a, b) => C(a.re + b.re, a.im + b.im);
export const csub = (a, b) => C(a.re - b.re, a.im - b.im);
export const cmul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const cscale = (a, k) => C(a.re * k, a.im * k);
export const conj = (a) => C(a.re, -a.im);
export const cabs = (a) => Math.hypot(a.re, a.im);
export const cabs2 = (a) => a.re * a.re + a.im * a.im;
export const carg = (a) => Math.atan2(a.im, a.re);
export const polar = (m, ang) => C(m * Math.cos(ang), m * Math.sin(ang));
export function cdiv(a, b) {
  // Smith's algorithm: no overflow for large components
  if (Math.abs(b.re) >= Math.abs(b.im)) { const r = b.im / b.re, d = b.re + b.im * r; return C((a.re + a.im * r) / d, (a.im - a.re * r) / d); }
  const r = b.re / b.im, d = b.re * r + b.im; return C((a.re * r + a.im) / d, (a.im * r - a.re) / d);
}
export const cinv = (a) => cdiv(ONE, a);
export function cexp(a) { const e = Math.exp(a.re); return C(e * Math.cos(a.im), e * Math.sin(a.im)); }
export function csqrt(a) { const m = cabs(a); if (m === 0) return C(0, 0); const re = Math.sqrt((m + a.re) / 2), im = Math.sqrt((m - a.re) / 2); return C(re, a.im < 0 ? -im : im); }
export const csinh = (a) => C(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im));
export const ccosh = (a) => C(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im));
export const ctanh = (a) => cdiv(csinh(a), ccosh(a));
export const isC = (a) => !!a && Number.isFinite(a.re) && Number.isFinite(a.im);
/** Anything numeric or complex to complex. */
export const toC = (x) => (typeof x === 'number' ? C(x, 0) : x);

export const mzero = (n, m = n) => Array.from({ length: n }, () => Array.from({ length: m }, () => C(0, 0)));
export const mident = (n) => { const a = mzero(n); for (let i = 0; i < n; i++) a[i][i] = C(1, 0); return a; };
export const mmul = (a, b) => {
  const n = a.length, k = b.length, m = b[0].length, o = mzero(n, m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { let re = 0, im = 0; for (let l = 0; l < k; l++) { const x = a[i][l], y = b[l][j]; re += x.re * y.re - x.im * y.im; im += x.re * y.im + x.im * y.re; } o[i][j] = C(re, im); }
  return o;
};
export const madd = (a, b) => a.map((r, i) => r.map((x, j) => cadd(x, b[i][j])));
export const msub = (a, b) => a.map((r, i) => r.map((x, j) => csub(x, b[i][j])));
export const mscale = (a, k) => a.map((r) => r.map((x) => cscale(x, k)));
export const mcopy = (a) => a.map((r) => r.map((x) => C(x.re, x.im)));
export const mherm = (a) => a[0].map((_, j) => a.map((r) => conj(r[j])));
/** Inverse by Gauss-Jordan with partial pivoting; returns null when singular (pivot below 1e-14 of the largest entry). */
export function minv(a) {
  const n = a.length, m = mcopy(a), inv = mident(n);
  let big = 0; for (const r of a) for (const x of r) big = Math.max(big, cabs(x));
  if (!(big > 0)) return null;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (cabs(m[r][c]) > cabs(m[p][c])) p = r;
    if (cabs(m[p][c]) < 1e-14 * big) return null;
    [m[c], m[p]] = [m[p], m[c]]; [inv[c], inv[p]] = [inv[p], inv[c]];
    const d = cinv(m[c][c]);
    for (let j = 0; j < n; j++) { m[c][j] = cmul(m[c][j], d); inv[c][j] = cmul(inv[c][j], d); }
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r][c]; if (f.re === 0 && f.im === 0) continue; for (let j = 0; j < n; j++) { m[r][j] = csub(m[r][j], cmul(f, m[c][j])); inv[r][j] = csub(inv[r][j], cmul(f, inv[c][j])); } }
  }
  return inv;
}

/** Radix-2 FFT, in place on arrays re[], im[] (length a power of two); inverse = true divides by n. Cooley-Tukey (any signal processing text). */
export function fft(re, im, inverse = false) {
  const n = re.length;
  if (n & (n - 1)) throw new Error('fft length must be a power of two');   // i18n-ignore: developer assertion
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export const db20 = (x) => 20 * Math.log10(x);
export const db10 = (x) => 10 * Math.log10(x);
export const fromDb20 = (d) => 10 ** (d / 20);
export const fromDb10 = (d) => 10 ** (d / 10);
export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;
export const C0 = 299792458;            // speed of light in vacuum, m/s (exact, SI 2019)
export const K_B = 1.380649e-23;        // Boltzmann constant, J/K (exact, SI 2019)
export const T0 = 290;                  // standard noise temperature, K (IEEE standard reference)
export const MU0 = 4e-7 * Math.PI;      // vacuum permeability, H/m (the classical value; the 2019 value differs by 1e-10 relative)
export const ETA0 = 376.730313668;      // impedance of free space, ohm (about)
