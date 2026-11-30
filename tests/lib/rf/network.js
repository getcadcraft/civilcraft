/* SPDX-License-Identifier: Apache-2.0 */
/**
 * network.js — S-parameter networks (0.12 EC.8): conversions, cascade, de-embedding, renormalising, resampling and the usual figures.
 * A network: { freqs: Hz[], nports, z0: number[], s: complex[][][] }. Two-port formulas are Pozar, Microwave Engineering (4th ed.), Table 4.2 (S and
 * ABCD with one real reference), the cascade formula is the signal-flow result for two 2-ports joined port to port, K and the gains are Pozar §11.3
 * (Rollett stability factor, maximum available gain). Everything is 64-bit.
 */
import { C, ONE, cadd, csub, cmul, cdiv, cscale, conj, cabs, cabs2, carg, cinv, db20, deg, mident, mmul, minv, mzero, madd, msub, csqrt } from './cx.js';

const need2 = (net) => { if (!net || net.nports !== 2) throw new Error('twoPortOnly'); };
const sameGrid = (a, b) => a.freqs.length === b.freqs.length && a.freqs.every((f, i) => Math.abs(f - b.freqs[i]) <= 1e-9 * Math.max(1, Math.abs(f)));

/** One 2-port S matrix (complex 2x2, reference z0) → ABCD { A, B, C, D }. Pozar Table 4.2. Fails (null) when S21 is 0. */
export function sToAbcd(S, z0 = 50) {
  const s11 = S[0][0], s12 = S[0][1], s21 = S[1][0], s22 = S[1][1];
  if (cabs(s21) < 1e-15) return null;
  const d = cscale(s21, 2), one = ONE, p = cmul(s12, s21);
  return {
    A: cdiv(cadd(cmul(cadd(one, s11), csub(one, s22)), p), d),
    B: cscale(cdiv(csub(cmul(cadd(one, s11), cadd(one, s22)), p), d), z0),
    C: cscale(cdiv(csub(cmul(csub(one, s11), csub(one, s22)), p), d), 1 / z0),
    D: cdiv(cadd(cmul(csub(one, s11), cadd(one, s22)), p), d),
  };
}
/** ABCD → S for reference z0. Pozar Table 4.2: S11 = (A + B/Z0 − C Z0 − D)/Δ, S12 = 2(AD − BC)/Δ, S21 = 2/Δ, S22 = (−A + B/Z0 − C Z0 + D)/Δ, Δ = A + B/Z0 + C Z0 + D. */
export function abcdToS(M, z0 = 50) {
  const { A, B, C: Cc, D } = M, b = cscale(B, 1 / z0), c = cscale(Cc, z0);
  const den = cadd(cadd(A, b), cadd(c, D)), det = csub(cmul(A, D), cmul(B, Cc));
  return [[cdiv(csub(cadd(A, b), cadd(c, D)), den), cdiv(cscale(det, 2), den)], [cdiv(C(2, 0), den), cdiv(csub(cadd(b, D), cadd(A, c)), den)]];
}
export const abcdMul = (X, Y) => ({ A: cadd(cmul(X.A, Y.A), cmul(X.B, Y.C)), B: cadd(cmul(X.A, Y.B), cmul(X.B, Y.D)), C: cadd(cmul(X.C, Y.A), cmul(X.D, Y.C)), D: cadd(cmul(X.C, Y.B), cmul(X.D, Y.D)) });
export const abcdInv = (X) => { const det = csub(cmul(X.A, X.D), cmul(X.B, X.C)); return { A: cdiv(X.D, det), B: cdiv(cscale(X.B, -1), det), C: cdiv(cscale(X.C, -1), det), D: cdiv(X.A, det) }; };

/** Two 2-port S matrices joined (a's port 2 to b's port 1), same real reference. Signal-flow result; no division by S21. */
export function cascadeS(a, b) {
  const den = csub(ONE, cmul(a[1][1], b[0][0]));
  if (cabs(den) < 1e-15) return null;
  return [[cadd(a[0][0], cdiv(cmul(cmul(a[0][1], a[1][0]), b[0][0]), den)), cdiv(cmul(a[0][1], b[0][1]), den)],
    [cdiv(cmul(a[1][0], b[1][0]), den), cadd(b[1][1], cdiv(cmul(cmul(b[0][1], b[1][0]), a[1][1]), den))]];
}

/** Linear interpolation of a network onto new frequencies (inside the range only; outside is left out). Real and imaginary parts, per entry. */
export function resample(net, freqs) {
  const f = net.freqs, out = [], keep = [];
  for (const x of freqs) {
    if (x < f[0] - 1e-9 * Math.abs(f[0]) || x > f[f.length - 1] + 1e-9 * Math.abs(x)) continue;
    let lo = 0, hi = f.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (f[mid] <= x) lo = mid; else hi = mid; }
    const span = f[hi] - f[lo], t = span > 0 ? Math.min(1, Math.max(0, (x - f[lo]) / span)) : 0;
    out.push(net.s[lo].map((row, i) => row.map((c, j) => C(c.re + (net.s[hi][i][j].re - c.re) * t, c.im + (net.s[hi][i][j].im - c.im) * t))));
    keep.push(x);
  }
  return { ...net, freqs: keep, s: out };
}
/** The frequencies two networks share the range of: a's grid limited to where b has data. */
export function commonGrid(a, b) { const lo = Math.max(a.freqs[0], b.freqs[0]), hi = Math.min(a.freqs[a.freqs.length - 1], b.freqs[b.freqs.length - 1]); return a.freqs.filter((f) => f >= lo - 1e-9 * lo && f <= hi + 1e-9 * hi); }

function alignTwo(a, b) {
  need2(a); need2(b);
  if (Math.abs(a.z0[0] - b.z0[0]) > 1e-9 || Math.abs(a.z0[1] - a.z0[0]) > 1e-9 || Math.abs(b.z0[1] - b.z0[0]) > 1e-9) throw new Error('referenceDiffers');
  if (sameGrid(a, b)) return [a, b];
  const g = commonGrid(a, b); if (!g.length) throw new Error('noOverlap');
  return [resample(a, g), resample(b, g)];
}

/** Cascade a then b (a's port 2 to b's port 1) at the frequencies both have. */
export function cascade(a, b) {
  const [x, y] = alignTwo(a, b), s = [];
  for (let i = 0; i < x.freqs.length; i++) { const r = cascadeS(x.s[i], y.s[i]); if (!r) throw new Error('resonant'); s.push(r); }
  return { freqs: x.freqs, nports: 2, z0: x.z0.slice(), s, param: 'S' };
}
/**
 * De-embed: the measured network is  fixtureA · DUT · fixtureB  (A on port 1, B on port 2, each oriented from the instrument towards the device, as measured).
 * DUT = A^-1 · measured · B^-1 in ABCD (the chain matrix inverse). Needs S21 of every network non-zero.
 */
export function deembed(measured, fixtureA, fixtureB) {
  need2(measured);
  const fa = fixtureA || thru(measured), fb = fixtureB || thru(measured);
  const grid = commonGrid(commonGridNet(measured, fa), fb);
  const m = resample(measured, grid), A = resample(fa, grid), B = resample(fb, grid), s = [], z = measured.z0[0];
  for (let i = 0; i < grid.length; i++) {
    const M = sToAbcd(m.s[i], z), Ma = sToAbcd(A.s[i], z), Mb = sToAbcd(B.s[i], z);
    if (!M || !Ma || !Mb) throw new Error('noTransmission');
    s.push(abcdToS(abcdMul(abcdMul(abcdInv(Ma), M), abcdInv(Mb)), z));
  }
  return { freqs: grid, nports: 2, z0: measured.z0.slice(), s, param: 'S' };
}
const commonGridNet = (a, b) => ({ freqs: commonGrid(a, b) , s: [], nports: 2, z0: a.z0 });
/** The through connection on a network's frequencies. */
export function thru(net) { return { freqs: net.freqs.slice(), nports: 2, z0: net.z0.slice(), s: net.freqs.map(() => [[C(0, 0), C(1, 0)], [C(1, 0), C(0, 0)]]), param: 'S' }; }
/** An N-port from per-frequency 2-port matrices built by f → ABCD. */
export function fromAbcd(freqs, fn, z0 = 50) { return { freqs: freqs.slice(), nports: 2, z0: [z0, z0], s: freqs.map((f) => abcdToS(fn(f), z0)), param: 'S' }; }

/** N-port S → Z (real references): Z = √R (I − S)^-1 (I + S) √R. Null when I − S is singular. */
export function sToZ(S, z0) {
  const n = S.length, I = mident(n), inv = minv(msub(I, S)); if (!inv) return null;
  const Z = mmul(inv, madd(I, S));
  return Z.map((row, i) => row.map((c, j) => cscale(c, Math.sqrt(z0[i] * z0[j]))));
}
/** N-port Z → S (real references): S = (z − I)(z + I)^-1 with z = Z normalised by √R on both sides. */
export function zToS(Z, z0) {
  const n = Z.length, I = mident(n), z = Z.map((row, i) => row.map((c, j) => cscale(c, 1 / Math.sqrt(z0[i] * z0[j])))), inv = minv(madd(z, I)); if (!inv) return null;
  return mmul(msub(z, I), inv);
}
/** Change the reference impedance(s). Two ports with one old and one new real value go through ABCD (works for a through); other cases through Z. */
export function renormalize(net, newZ0) {
  const n = net.nports, z1 = Array.isArray(newZ0) ? newZ0 : Array(n).fill(newZ0);
  if (z1.length !== n || z1.some((x) => !(x > 0))) throw new Error('badReference');
  const s = net.s.map((S) => {
    if (n === 2 && Math.abs(net.z0[0] - net.z0[1]) < 1e-12 && Math.abs(z1[0] - z1[1]) < 1e-12) {
      const M = sToAbcd(S, net.z0[0]);
      if (M) return abcdToS(M, z1[0]);
    }
    const Z = sToZ(S, net.z0); if (!Z) throw new Error('singular');
    const r = zToS(Z, z1); if (!r) throw new Error('singular');
    return r;
  });
  return { ...net, z0: z1, s };
}

// ------------------------------------------------------------------------------- figures
export const gammaIn = (s11) => s11;
export const returnLossDb = (g) => (cabs(g) < 1e-300 ? Infinity : -db20(cabs(g)));
/** VSWR = (1 + |Γ|)/(1 − |Γ|). Pozar (2.?): Infinity at |Γ| = 1. */
export const vswr = (g) => { const m = cabs(g); return m >= 1 ? Infinity : (1 + m) / (1 - m); };
/** Impedance from a reflection coefficient: Z = Z0 (1 + Γ)/(1 − Γ). */
export const zFromGamma = (g, z0 = 50) => cscale(cdiv(cadd(ONE, g), csub(ONE, g)), z0);
export const gammaFromZ = (z, z0 = 50) => cdiv(csub(z, C(z0, 0)), cadd(z, C(z0, 0)));
export const insertionLossDb = (s21) => -db20(Math.max(cabs(s21), 1e-300));
/** Group delay −dφ/dω from the unwrapped phase of an entry, by central differences (seconds); same length as freqs. */
export function groupDelay(net, i = 1, j = 0) {
  const f = net.freqs, ph = []; let prev = 0, off = 0;
  net.s.forEach((m, k) => { let a = carg(m[i][j]); if (k) { const d = a + off - prev; if (d > Math.PI) off -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); else if (d < -Math.PI) off -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); } a += off; ph.push(a); prev = a; });
  return f.map((_, k) => { const lo = Math.max(0, k - 1), hi = Math.min(f.length - 1, k + 1); return hi === lo ? NaN : -(ph[hi] - ph[lo]) / (2 * Math.PI * (f[hi] - f[lo])); });
}
/** Rollett K, |Δ|, and the two gains for a 2-port S matrix. MAG = |S21/S12| (K − √(K²−1)) for K > 1 (Pozar §11.3), MSG = |S21/S12|. */
export function stability(S) {
  const s11 = S[0][0], s12 = S[0][1], s21 = S[1][0], s22 = S[1][1], delta = csub(cmul(s11, s22), cmul(s12, s21)), p = cabs(s12) * cabs(s21);
  const K = p < 1e-300 ? Infinity : (1 - cabs2(s11) - cabs2(s22) + cabs2(delta)) / (2 * p);
  const ratio = cabs(s12) < 1e-300 ? Infinity : cabs(s21) / cabs(s12);
  const mu = (1 - cabs2(s11)) / (cabs(csub(s22, cmul(delta, conj(s11)))) + p);
  return { K, delta: cabs(delta), mu, unconditional: K > 1 && cabs(delta) < 1, msg: ratio, mag: K > 1 && Number.isFinite(ratio) ? ratio * (K - Math.sqrt(K * K - 1)) : null };
}
/** Largest singular value of a 2-port S matrix (≤ 1 for a passive network) — closed form for a 2x2 Hermitian S^H S. */
export function maxSingular2(S) {
  const a = cabs2(S[0][0]) + cabs2(S[1][0]), d = cabs2(S[0][1]) + cabs2(S[1][1]), b = cadd(cmul(conj(S[0][0]), S[0][1]), cmul(conj(S[1][0]), S[1][1]));
  const tr = a + d, det = a * d - cabs2(b);
  return Math.sqrt(Math.max(0, tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - det))));
}
/** The checks a person wants after reading a file: passive, reciprocal, matched. Tolerances are stated. */
export function checkNetwork(net, { passiveTol = 1e-3, recipTol = 1e-2 } = {}) {
  const res = { passive: true, worstSingular: 0, reciprocal: net.nports === 2 || net.nports > 1, worstRecip: 0, lossless: null };
  net.s.forEach((S) => {
    if (net.nports === 2) { const sv = maxSingular2(S); res.worstSingular = Math.max(res.worstSingular, sv); if (sv > 1 + passiveTol) res.passive = false; }
    for (let i = 0; i < net.nports; i++) for (let j = i + 1; j < net.nports; j++) res.worstRecip = Math.max(res.worstRecip, cabs(csub(S[i][j], S[j][i])));
  });
  if (net.nports !== 2) res.passive = null;
  res.reciprocal = res.worstRecip <= recipTol;
  return res;
}
/** Get a network entry as dB over frequency: { f[], db[] }. */
export const entryDb = (net, i, j) => ({ f: net.freqs, db: net.s.map((m) => db20(Math.max(cabs(m[i][j]), 1e-300))) });
/** The value of an entry at one frequency (linear interpolation of re and im). */
export function at(net, f, i = 0, j = 0) { const r = resample(net, [f]); return r.s.length ? r.s[0][i][j] : null; }

/** Series impedance Z between the ports of a 2-port in a Z0 system: S21 = 2 Z0 / (2 Z0 + Z) (Pozar Ex. 4.?) — the building block of the tests and of the matching responses. */
export const seriesAbcd = (Z) => ({ A: C(1, 0), B: Z, C: C(0, 0), D: C(1, 0) });
export const shuntAbcd = (Y) => ({ A: C(1, 0), B: C(0, 0), C: Y, D: C(1, 0) });
