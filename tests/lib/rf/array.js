/* SPDX-License-Identifier: Apache-2.0 */
/**
 * array.js — phased arrays, one linear row of elements (0.12 EC.8). Sources: Balanis, Antenna Theory (4th ed.), ch. 6 (array factor, grating lobes
 * at sinθ = sinθ0 + m λ/d, uniform-array beamwidth 0.886 λ/(N d cosθ0), Dolph–Chebyshev weights from the Chebyshev polynomial sampled by DFT,
 * Taylor n-bar line source with sampled aperture) and Mailloux, Phased Array Antenna Handbook (phase quantisation). The array factor is
 *   AF(θ) = Σ_n w_n exp( j 2π (d/λ) p_n sinθ + j α_n ),   p_n = n − (N−1)/2,  α_n = −2π (d/λ) p_n sinθ0 (rounded to the phase-shifter step),
 * θ from broadside. Elements are isotropic times an optional cos^q θ field pattern. Directivity uses the isotropic-element mean of |AF|² over the
 * sphere: ΣΣ W_n W_m* sinc(2π (d/λ)(n − m)). One row of equal elements; planar arrays, mutual coupling and failures are not here.
 */
import { C, cadd, cmul, cabs, cabs2, polar, db20, db10, deg, rad } from './cx.js';

export const TAPERS = ['uniform', 'triangular', 'hann', 'hamming', 'blackman', 'chebyshev', 'taylor'];
const sinc = (x) => (Math.abs(x) < 1e-12 ? 1 : Math.sin(x) / x);

/** Chebyshev polynomial of the first kind, any real argument. */
export function cheb(n, x) { if (Math.abs(x) <= 1) return Math.cos(n * Math.acos(x)); const v = Math.cosh(n * Math.acosh(Math.abs(x))); return x < 0 && n % 2 ? -v : v; }

/** Weights for N elements; sll = sidelobe level in dB below the main lobe (positive, for chebyshev and taylor); nbar for taylor. Peak weight normalised to 1. */
export function taper(kind, N, { sll = 30, nbar = 5 } = {}) {
  const w = new Array(N).fill(1);
  if (N === 1) return w;
  const pos = (n) => n - (N - 1) / 2;
  if (kind === 'uniform') return w;
  if (kind === 'triangular') return w.map((_, n) => 1 - Math.abs(pos(n)) / (N / 2)).map((v) => Math.max(v, 0));
  const cosine = (a0, a1, a2) => w.map((_, n) => { const x = (2 * Math.PI * n) / (N - 1); return a0 - a1 * Math.cos(x) + a2 * Math.cos(2 * x); });
  if (kind === 'hann') return cosine(0.5, 0.5, 0);
  if (kind === 'hamming') return cosine(0.54, 0.46, 0);
  if (kind === 'blackman') return cosine(0.42, 0.5, 0.08);
  if (kind === 'chebyshev') {
    const R = 10 ** (sll / 20), x0 = Math.cosh(Math.acosh(R) / (N - 1)), out = [];
    for (let n = 0; n < N; n++) {
      let s = 0;
      for (let m = 0; m < N; m++) { const psi = (2 * Math.PI * m) / N; s += cheb(N - 1, x0 * Math.cos(psi / 2)) * Math.cos(psi * pos(n)); }
      out.push(s / N);
    }
    const mx = Math.max(...out.map(Math.abs)); return out.map((v) => v / mx);
  }
  if (kind === 'taylor') {
    // Taylor n-bar line source (Elliott; Balanis 6.?): w(x) = 1 + 2 Σ_{m=1}^{n̄−1} F(m) cos(2π m x/L), x = element position, L = aperture length N d (d = 1 here)
    const nb = Math.max(2, Math.min(Math.floor(nbar), N)), R = 10 ** (sll / 20), A = Math.acosh(R) / Math.PI, s2 = (nb * nb) / (A * A + (nb - 0.5) ** 2);
    const fact = (k) => { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; };
    const F = [];
    for (let m = 1; m < nb; m++) {
      let num = 1, den = 1;
      for (let n = 1; n < nb; n++) { num *= 1 - (m * m) / (s2 * (A * A + (n - 0.5) ** 2)); if (n !== m) den *= 1 - (m * m) / (n * n); }
      F[m] = ((m % 2 ? 1 : -1) * fact(nb - 1) ** 2) / (fact(nb - 1 + m) * fact(nb - 1 - m)) * num / den;
    }
    const L = N, out = w.map((_, n) => { let v = 1; for (let m = 1; m < nb; m++) v += 2 * F[m] * Math.cos((2 * Math.PI * m * pos(n)) / L); return v; });
    const mx = Math.max(...out.map(Math.abs)); return out.map((v) => v / mx);
  }
  throw new Error('taper');
}

/**
 * design({ n, spacing (in wavelengths), steerDeg, taper, sll, nbar, bits (phase-shifter bits, 0 = ideal), elementExp (q of cos^q), points }) →
 * { weights, phases (applied, rad), theta[] deg, db[] (relative to the pattern peak), peakDeg, hpbwDeg, sllDb (highest sidelobe below the peak, positive),
 *   gratingDeg[], directivityDb, dMaxForNoGrating, warnings[] }
 */
export function design(o) {
  const N = Math.max(1, Math.floor(o.n || 8)), d = o.spacing > 0 ? o.spacing : 0.5, th0 = rad(o.steerDeg || 0), q = o.elementExp || 0, bits = Math.floor(o.bits || 0);
  const w = taper(o.taper || 'uniform', N, { sll: o.sll || 30, nbar: o.nbar || 5 });
  const pos = (n) => n - (N - 1) / 2, step = bits > 0 ? (2 * Math.PI) / 2 ** bits : 0;
  const phase = w.map((_, n) => { let a = -2 * Math.PI * d * pos(n) * Math.sin(th0); if (step) a = Math.round(a / step) * step; return a; });
  const W = w.map((v, n) => polar(v, phase[n]));
  const af = (theta) => { const s = Math.sin(theta); let re = 0, im = 0; for (let n = 0; n < N; n++) { const a = 2 * Math.PI * d * pos(n) * s, c = Math.cos(a), si = Math.sin(a); re += W[n].re * c - W[n].im * si; im += W[n].re * si + W[n].im * c; } return Math.hypot(re, im) * Math.max(0, Math.cos(theta)) ** q; };
  const P = o.points || 721, thetas = Array.from({ length: P }, (_, i) => -90 + (180 * i) / (P - 1)), mag = thetas.map((t) => af(rad(t)));
  let ip = 0; mag.forEach((v, i) => { if (v > mag[ip]) ip = i; });
  // refine the peak by golden-section search around the best sample
  let a = rad(thetas[Math.max(0, ip - 1)]), b = rad(thetas[Math.min(P - 1, ip + 1)]);
  for (let k = 0; k < 60; k++) { const m1 = a + (b - a) * 0.382, m2 = a + (b - a) * 0.618; if (af(m1) < af(m2)) a = m1; else b = m2; }
  const peakRad = (a + b) / 2, peak = af(peakRad), db = mag.map((v) => db20(Math.max(v, 1e-12 * peak) / peak));
  // beamwidth: the −3 dB crossings either side of the peak, linear interpolation in dB on a fine local grid
  const cross = (dir) => { let t = peakRad; const h = rad(0.01); while (t > -Math.PI / 2 && t < Math.PI / 2) { const nt = t + dir * h; if (af(nt) / peak <= Math.SQRT1_2) { const f0 = af(t) / peak, f1 = af(nt) / peak; return t + dir * h * ((f0 - Math.SQRT1_2) / (f0 - f1)); } t = nt; if (Math.abs(t - peakRad) > rad(90)) break; } return null; };
  const lo = cross(-1), hi = cross(1);
  const hpbw = lo !== null && hi !== null ? deg(hi - lo) : null;
  // sidelobes: walk down from the peak to the first minimum on each side; the highest local maximum beyond is the sidelobe level
  const peakIdx = ip; let l = peakIdx, r = peakIdx;
  while (l > 0 && mag[l - 1] <= mag[l]) l--; while (r < P - 1 && mag[r + 1] <= mag[r]) r++;
  let side = 0, found = false;
  for (let i = 1; i < P - 1; i++) { if ((i <= l || i >= r) && mag[i] >= mag[i - 1] && mag[i] >= mag[i + 1] && mag[i] > 0) { side = Math.max(side, mag[i]); found = true; } }
  if (!found) for (const i of [0, P - 1]) if (i <= l || i >= r) side = Math.max(side, mag[i]);
  const sllDb = side > 0 ? -db20(side / peak) : Infinity;
  // grating lobes: sinθ = sinθ0 + m/d
  const grating = []; for (let m = -4; m <= 4; m++) { if (!m) continue; const s = Math.sin(th0) + m / d; if (Math.abs(s) <= 1 + 1e-12) grating.push(deg(Math.asin(Math.max(-1, Math.min(1, s))))); }
  // directivity (isotropic elements)
  let denom = 0; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) denom += (W[i].re * W[j].re + W[i].im * W[j].im) * sinc(2 * Math.PI * d * (i - j));
  // Re(W_i W_j*) is what the double sum needs, since sinc is real and symmetric
  const dir = (peak * peak) / denom;
  const warnings = [];
  if (grating.length) warnings.push('grating');
  if (step && step > 0 && o.steerDeg) warnings.push('quantised');
  return { weights: w, phases: phase, theta: thetas, db, peakDeg: deg(peakRad), hpbwDeg: hpbw, sllDb, gratingDeg: grating, directivityDb: db10(dir), dMaxForNoGrating: 1 / (1 + Math.abs(Math.sin(th0))), warnings, n: N, spacing: d };
}
/** Largest spacing with no grating lobe in real space at a steer angle: d/λ < 1/(1 + |sinθ0|) (Balanis 6.?). */
export const maxSpacing = (steerDeg) => 1 / (1 + Math.abs(Math.sin(rad(steerDeg))));
/** The beam width of a uniform array: 0.886 λ/(N d cosθ0) in radians, broadside value; scan broadening 1/cosθ0 (Balanis). */
export const uniformBeamwidthDeg = (n, spacing, steerDeg = 0) => deg((0.886 / (n * spacing)) / Math.cos(rad(steerDeg)));
