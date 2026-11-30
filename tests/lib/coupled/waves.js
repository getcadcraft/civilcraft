/* SPDX-License-Identifier: Apache-2.0 */
/**
 * waves.js — thin-film stacks by the transfer (characteristic) matrix, Gaussian beams by the complex beam parameter, and a piezo element as
 * its equivalent circuit (0.12 EC.10). DOM-free, 64-bit numbers. A calculation aid, not an approval.
 *
 * Sources:
 *  [Mac] H. A. Macleod, "Thin-Film Optical Filters", 4th ed., ch. 2 (the characteristic matrix of a thin film, admittances at oblique incidence).
 *  [BW]  M. Born, E. Wolf, "Principles of Optics", 7th ed., §1.5 (Fresnel formulae), §1.6 (stratified media).
 *  [He]  E. Hecht, "Optics", 4th ed., §4.6 (Fresnel equations), §9.7 (multilayer films: antireflection layers, quarter-wave stacks).
 *  [ST]  B. E. A. Saleh, M. C. Teich, "Fundamentals of Photonics", 2nd ed., ch. 3 (beam optics, the ABCD law).
 *  [Se]  S. A. Self, "Focusing of spherical Gaussian beams", Applied Optics 22 (1983) 658-661.
 *  [Ki]  G. S. Kino, "Acoustic Waves: Devices, Imaging, and Analog Signal Processing", ch. 1 (the thickness-mode transducer and its equivalent circuits).
 *  [BVD] the Butterworth-Van Dyke circuit of a resonator near one resonance (K. S. Van Dyke, Proc. IRE 16 (1928) 742; IEEE Std 176-1987
 *        uses the same circuit; the standard itself was not read for this file).
 */

// ---- complex numbers as [re, im] ---------------------------------------------------------------------------------------
export const C = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
  abs: (a) => Math.hypot(a[0], a[1]), abs2: (a) => a[0] * a[0] + a[1] * a[1], k: (a, s) => [a[0] * s, a[1] * s],
  sqrt: (a) => { const r = Math.hypot(a[0], a[1]), re = Math.sqrt((r + a[0]) / 2), im = Math.sqrt(Math.max(0, (r - a[0]) / 2)); return [re, a[1] < 0 ? -im : im]; },
  cos: (a) => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])],
  sin: (a) => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])],
};

// ---- thin films ---------------------------------------------------------------------------------------------------------
/**
 * Reflectance, transmittance and absorptance of a stack of flat films [Mac ch. 2; BW §1.6].
 * n0: index of the incident medium (real); layers: [{ n, k, d }] from the incident side, d in the same unit as lambda; sub: { n, k } substrate;
 * lambda: vacuum wavelength; angle: degrees in the incident medium; pol: 's' | 'p' | 'mean'. Indices are N = n − i·k (k ≥ 0 absorbs).
 *   phase thickness δ = 2π·N·d·cosθ/λ, with N·cosθ = sqrt(N² − n0²·sin²θ0) (Snell's law);
 *   tilted admittance η = N·cosθ (s) or N/cosθ (p);
 *   layer matrix [[cos δ, i·sin δ/η], [i·η·sin δ, cos δ]]; [B, C] = (product)·[1, η_sub];
 *   r = (η0·B − C)/(η0·B + C), R = |r|², T = 4·η0·Re(η_sub)/|η0·B + C|², A = 1 − R − T.
 */
export function stack({ n0 = 1, layers = [], sub = { n: 1.5, k: 0 }, lambda, angle = 0, pol = 'mean' }) {
  if (pol === 'mean') { const s = stack({ n0, layers, sub, lambda, angle, pol: 's' }), p = stack({ n0, layers, sub, lambda, angle, pol: 'p' }); return { R: (s.R + p.R) / 2, T: (s.T + p.T) / 2, A: (s.A + p.A) / 2, s, p }; }
  const s0 = n0 * Math.sin(angle * Math.PI / 180), s2 = [s0 * s0, 0];
  const tilt = (N) => { let c = C.sqrt(C.sub(C.mul(N, N), s2)); if (c[1] > 0 || (c[1] === 0 && c[0] < 0)) c = C.k(c, -1); return c; };   // N·cosθ, in the fourth quadrant
  const eta = (N) => { const nc = tilt(N); return pol === 'p' ? C.div(C.mul(N, N), nc) : nc; };
  let B = [1, 0], Cc = eta([sub.n, -(sub.k || 0)]); const etaSub = Cc;
  for (let i = layers.length - 1; i >= 0; i--) {
    const L = layers[i], N = [L.n, -(L.k || 0)], e = eta(N), d = C.k(tilt(N), 2 * Math.PI * L.d / lambda), cs = C.cos(d), sn = C.sin(d);
    const nB = C.add(C.mul(cs, B), C.mul(C.div(C.mul([0, 1], sn), e), Cc)), nC = C.add(C.mul(C.mul(C.mul([0, 1], e), sn), B), C.mul(cs, Cc));
    B = nB; Cc = nC;
  }
  const e0 = pol === 'p' ? [n0 / Math.cos(angle * Math.PI / 180), 0] : [n0 * Math.cos(angle * Math.PI / 180), 0];
  const den = C.add(C.mul(e0, B), Cc), r = C.div(C.sub(C.mul(e0, B), Cc), den), R = C.abs2(r), T = 4 * e0[0] * etaSub[0] / C.abs2(den);
  return { R, T, A: 1 - R - T, r };
}
/** A spectrum: [{ lambda, R, T, A }] over n wavelengths from lo to hi. */
export function spectrum(o, lo, hi, n = 121) { const out = []; for (let i = 0; i < n; i++) { const lambda = lo + (hi - lo) * i / (n - 1), r = stack({ ...o, lambda }); out.push({ lambda, R: r.R, T: r.T, A: r.A }); } return out; }
/** Closed forms used as checks [He §4.6, §9.7; Mac ch. 2]. */
export const fresnelNormal = (n0, n1, k1 = 0) => ((n0 - n1) ** 2 + k1 * k1) / ((n0 + n1) ** 2 + k1 * k1);
export const quarterWaveR = (n0, n1, ns) => ((n0 * ns - n1 * n1) / (n0 * ns + n1 * n1)) ** 2;
/** N pairs of quarter-wave layers (high index first, next to the incident medium): the stack's admittance is (nH/nL)^(2N)·ns. */
export const braggR = (n0, nH, nL, ns, pairs) => { const y = Math.pow(nH / nL, 2 * pairs) * ns; return ((n0 - y) / (n0 + y)) ** 2; };
export const brewster = (n0, n1) => Math.atan(n1 / n0) * 180 / Math.PI;

// ---- Gaussian beams -----------------------------------------------------------------------------------------------------
/** A Gaussian beam of waist radius w0 (1/e² intensity radius) at wavelength lambda in a medium of index n; m2 = beam quality factor (1 = ideal) [ST ch. 3]. */
export function beam({ w0, lambda, n = 1, m2 = 1 }) {
  const zR = Math.PI * w0 * w0 * n / (lambda * m2), theta = m2 * lambda / (Math.PI * w0 * n);
  return { zR, theta, w: (z) => w0 * Math.sqrt(1 + (z / zR) ** 2), R: (z) => (z === 0 ? Infinity : z * (1 + (zR / z) ** 2)), gouy: (z) => Math.atan(z / zR), depthOfFocus: 2 * zR };
}
/**
 * Carry a beam through a train of elements by the ABCD law q' = (A·q + B)/(C·q + D) with q = z + i·z_R measured from the waist [ST §3.2].
 * elements: [{ kind: 'space', d } | { kind: 'lens', f }]; starts at the waist (w0). → { q, w, R (at the end), waist: { w0, z (distance from the end to the new waist, + = ahead) }, track: [[z, w]] }
 */
export function propagate({ w0, lambda, m2 = 1, elements = [], steps = 40 }) {
  const lam = lambda * m2; let q = [0, Math.PI * w0 * w0 / lam], z = 0; const track = [[0, w0]];
  const wOf = (qq) => { const inv = C.div([1, 0], qq); return Math.sqrt(-lam / (Math.PI * inv[1])); };
  for (const e of elements) {
    if (e.kind === 'lens') { q = C.div(q, C.add(C.k(q, -1 / e.f), [1, 0])); continue; }   // [[1, 0], [−1/f, 1]]
    for (let s = 1; s <= steps; s++) { const qq = [q[0] + e.d * s / steps, q[1]]; track.push([z + e.d * s / steps, wOf(qq)]); }
    q = [q[0] + e.d, q[1]]; z += e.d;
  }
  const inv = C.div([1, 0], q);
  return { q, w: wOf(q), R: inv[0] === 0 ? Infinity : 1 / inv[0], waist: { w0: Math.sqrt(q[1] * lam / Math.PI), z: -q[0], zR: q[1] }, track, length: z };
}
/** Self's formulas for a thin lens: waist w0 at distance s before a lens of focal length f → new waist distance s' and radius [Se]. */
export function selfLens({ w0, lambda, s, f, m2 = 1 }) { const zR = Math.PI * w0 * w0 / (lambda * m2), den = (s - f) ** 2 + zR * zR; return { s2: f + (s - f) * f * f / den, w02: w0 * Math.abs(f) / Math.sqrt(den), m: Math.abs(f) / Math.sqrt(den) }; }

// ---- a piezo element ----------------------------------------------------------------------------------------------------
/**
 * The Butterworth-Van Dyke circuit: C0 in parallel with the series branch R1, L1, C1 [BVD; Ki ch. 1].
 *  f_s = 1/(2π·sqrt(L1·C1)),  f_p = f_s·sqrt(1 + C1/C0),  Q = 2π·f_s·L1/R1,  k_eff² = (f_p² − f_s²)/f_p² = C1/(C0 + C1).
 */
export function bvd({ C0, R1, L1, C1 }) {
  const fs = 1 / (2 * Math.PI * Math.sqrt(L1 * C1)), fp = fs * Math.sqrt(1 + C1 / C0);
  const Z = (f) => { const w = 2 * Math.PI * f, zm = [R1, w * L1 - 1 / (w * C1)], y = C.add(C.div([1, 0], zm), [0, w * C0]); return C.div([1, 0], y); };
  return { fs, fp, Q: 2 * Math.PI * fs * L1 / R1, keff2: C1 / (C0 + C1), Z, Zs: C.abs(Z(fs)), Zp: C.abs(Z(fp)), Clow: C0 + C1 };
}
/** |Z| and phase over a band: [{ f, mag, phase }], log-spaced. Also the frequencies of least and greatest |Z|. */
export function impedanceSweep(Z, f0, f1, n = 241) {
  const pts = []; let lo = null, hi = null;
  for (let i = 0; i < n; i++) { const f = f0 * Math.pow(f1 / f0, i / (n - 1)), z = Z(f), p = { f, mag: C.abs(z), phase: Math.atan2(z[1], z[0]) * 180 / Math.PI }; pts.push(p); if (!lo || p.mag < lo.mag) lo = p; if (!hi || p.mag > hi.mag) hi = p; }
  return { pts, fmin: lo.f, fmax: hi.f };
}
/**
 * A thickness-mode plate (electrodes on the large faces, free faces) [Ki ch. 1, the one-dimensional thickness-mode transducer]:
 *   Z(ω) = (1/(jωC0))·(1 − k_t²·tan(X)/X),  X = ω·t/(2·v),  C0 = ε^S·A/t (clamped capacitance),  v = sound speed along the thickness.
 *  Parallel resonance (|Z| → ∞) at X = π/2: f_p = v/(2t). Series resonance (Z = 0) where tan(X)/X = 1/k_t², i.e. k_t² = X_s·cot(X_s) with
 *  X_s = (π/2)·f_s/f_p. Low frequency: C → C0/(1 − k_t²) (the free capacitance).
 *  Loss is put in as a complex sound speed v·(1 + j/(2·Q_m)).
 * The circuit fitted to the first resonance keeps f_s and f_p exactly: C1 = C0·(f_p²/f_s² − 1), L1 = 1/((2π·f_s)²·C1), R1 = 2π·f_s·L1/Q_m.
 */
export function plate({ t, area, epsS, kt, v, Qm = 100 }) {
  const C0 = epsS * 8.8541878128e-12 * area / t, fp = v / (2 * t), k2 = kt * kt;
  // solve X·cot(X) = k_t² on (0, π/2) by bisection: the left side falls from 1 to 0
  let a = 1e-9, b = Math.PI / 2 - 1e-12; for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (m / Math.tan(m) > k2) a = m; else b = m; }
  const Xs = (a + b) / 2, fs = fp * Xs / (Math.PI / 2), C1 = C0 * (fp * fp / (fs * fs) - 1), L1 = 1 / ((2 * Math.PI * fs) ** 2 * C1), R1 = 2 * Math.PI * fs * L1 / Qm;
  const Z = (f) => { const w = 2 * Math.PI * f, vc = [v, v / (2 * Qm)], X = C.div([w * t / 2, 0], vc), tn = C.div(C.sin(X), C.cos(X)); return C.mul(C.div([1, 0], [0, w * C0]), C.sub([1, 0], C.k(C.div(tn, X), k2))); };
  return { C0, fp, fs, Xs, C1, L1, R1, Z, Cfree: C0 / (1 - k2), circuit: bvd({ C0, R1, L1, C1 }) };
}
