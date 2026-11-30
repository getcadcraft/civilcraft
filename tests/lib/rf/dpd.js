/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dpd.js — digital pre-distortion of a power amplifier with a memory polynomial (0.12 EC.8.2).
 *
 * Memory polynomial (Kim and Konstantinou, "Digital predistortion of wideband signals based on power amplifier model with memory", Electronics Letters 37(23), 2001;
 * Morgan, Ma, Kim, Zierdt, Pastalan, "A generalized memory polynomial model for digital predistortion of RF power amplifiers", IEEE Trans. SP 54(10), 2006 — cited from memory):
 *     y[n] = Σ_{k in orders} Σ_{m = 0..M} c(k, m) · x[n − m] · |x[n − m]|^(k − 1)
 * The model is linear in the coefficients, so a set of samples gives them by least squares (normal equations with a small ridge, solved by complex Gaussian elimination).
 * Indirect learning (Eun and Powers 1997): the amplifier output divided by the target gain is the input of a "post-distorter" fitted to give back the amplifier's input;
 * the same coefficients, used before the amplifier, pre-distort. The step is repeated a few times with the new amplifier output.
 * Amplifier models for testing and for the page: Rapp (AM/AM only, p = smoothness), Saleh 1981 (AM/AM and AM/PM, alpha_a r / (1 + beta_a r²) and alpha_p r² / (1 + beta_p r²)),
 * a typed AM/AM + AM/PM table, and a memory model (memoryless block followed by a short FIR filter, a Wiener model).
 * Test signal: a multi-carrier signal made by an inverse FFT of random QPSK subcarriers over a band, zero elsewhere (like an OFDM waveform), oversampled.
 * Measures: NMSE (dB) of the amplifier output against the wanted (gain times input), EVM (percent, after the best complex gain), ACPR from a Welch spectrum
 * (power in the adjacent channel next to the signal band over the power in the band), and PAPR.
 * Complex signals are { re: Float64Array, im: Float64Array }. 64-bit throughout.
 */
import { fft } from './cx.js';
import { solveComplex } from './linalg.js';

/** Small seeded generator (mulberry32). */
export function rand(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const cplx = (n) => ({ re: new Float64Array(n), im: new Float64Array(n) });
const abs2 = (x, n) => x.re[n] * x.re[n] + x.im[n] * x.im[n];
export const power = (x) => { let s = 0; for (let n = 0; n < x.re.length; n++) s += abs2(x, n); return s / x.re.length; };
export const papr = (x) => { let p = 0; for (let n = 0; n < x.re.length; n++) p = Math.max(p, abs2(x, n)); return 10 * Math.log10(p / power(x)); };

/** Multi-carrier test signal: n samples (power of 2) at sample rate fs; subcarriers from −bw/2 to +bw/2 (bw as a share of fs, e.g. 0.2), unit RMS. */
export function multicarrier({ n = 8192, bw = 0.2, seed = 1 }) {
  const r = rand(seed), re = new Float64Array(n), im = new Float64Array(n), half = Math.floor((bw * n) / 2);
  for (let k = -half; k <= half; k++) { if (k === 0) continue; const idx = (k + n) % n, ph = (Math.floor(r() * 4) + 0.5) * Math.PI / 2; re[idx] = Math.cos(ph); im[idx] = Math.sin(ph); }
  fft(re, im, true); const x = cplx(n); x.re.set(re); x.im.set(im);
  const p = Math.sqrt(power(x)); for (let i = 0; i < n; i++) { x.re[i] /= p; x.im[i] /= p; }
  return x;
}

// ---- amplifier models ------------------------------------------------------------------------------------------------------------
export const rapp = ({ gain = 1, vsat = 1, p = 2 }) => (x) => { const y = cplx(x.re.length); for (let n = 0; n < x.re.length; n++) { const r = Math.hypot(x.re[n], x.im[n]), g = gain / Math.pow(1 + Math.pow((gain * r) / vsat, 2 * p), 1 / (2 * p)); y.re[n] = g * x.re[n]; y.im[n] = g * x.im[n]; } return y; };
export const SALEH_1981 = { aa: 2.1587, ba: 1.1517, ap: 4.0033, bp: 9.1040 };
export const saleh = ({ aa, ba, ap, bp, scale = 1 }) => (x) => { const y = cplx(x.re.length); for (let n = 0; n < x.re.length; n++) { const r = Math.hypot(x.re[n], x.im[n]) * scale, A = (aa * r) / (1 + ba * r * r), P = (ap * r * r) / (1 + bp * r * r), ph = Math.atan2(x.im[n], x.re[n]) + P; y.re[n] = (A / scale) * Math.cos(ph); y.im[n] = (A / scale) * Math.sin(ph); } return y; };
/** table: [{ r (input amplitude), a (output amplitude), p (phase shift, degrees) }] sorted by r, linear between points, held beyond. */
export function tableAmp(table) {
  const t = [...table].sort((a, b) => a.r - b.r);
  const at = (r) => { if (r <= t[0].r) { const g = t[0].a / (t[0].r || 1); return { a: g * r, p: t[0].p }; } for (let k = 1; k < t.length; k++) if (r <= t[k].r) { const u = (r - t[k - 1].r) / (t[k].r - t[k - 1].r); return { a: t[k - 1].a + u * (t[k].a - t[k - 1].a), p: t[k - 1].p + u * (t[k].p - t[k - 1].p) }; } return { a: t[t.length - 1].a, p: t[t.length - 1].p }; };
  return (x) => { const y = cplx(x.re.length); for (let n = 0; n < x.re.length; n++) { const r = Math.hypot(x.re[n], x.im[n]), q = at(r), ph = Math.atan2(x.im[n], x.re[n]) + (q.p * Math.PI) / 180; y.re[n] = q.a * Math.cos(ph); y.im[n] = q.a * Math.sin(ph); } return y; };
}
/** Memoryless block followed by an FIR filter with complex taps (real taps given as numbers): a Wiener model with memory. */
export const withMemory = (block, taps) => (x) => { const z = block(x), y = cplx(z.re.length); for (let n = 0; n < z.re.length; n++) for (let m = 0; m < taps.length && m <= n; m++) { const c = typeof taps[m] === 'number' ? { re: taps[m], im: 0 } : taps[m]; y.re[n] += c.re * z.re[n - m] - c.im * z.im[n - m]; y.im[n] += c.re * z.im[n - m] + c.im * z.re[n - m]; } return y; };

// ---- memory polynomial -----------------------------------------------------------------------------------------------------------
export const oddOrders = (K) => Array.from({ length: Math.ceil(K / 2) }, (_, i) => 2 * i + 1);
function basis(x, orders, M, n, out) { let j = 0; for (const k of orders) for (let m = 0; m <= M; m++) { const i = n - m; if (i < 0) { out.re[j] = 0; out.im[j] = 0; } else { const a = Math.pow(abs2(x, i), (k - 1) / 2); out.re[j] = x.re[i] * a; out.im[j] = x.im[i] * a; } j++; } }
/** Apply the model: c = { orders, M, re: Float64Array, im: Float64Array } (coefficient j = order index × (M + 1) + m). */
export function applyMP(c, x) {
  const N = x.re.length, y = cplx(N), b = cplx(c.re.length);
  for (let n = 0; n < N; n++) { basis(x, c.orders, c.M, n, b); let sr = 0, si = 0; for (let j = 0; j < c.re.length; j++) { sr += c.re[j] * b.re[j] - c.im[j] * b.im[j]; si += c.re[j] * b.im[j] + c.im[j] * b.re[j]; } y.re[n] = sr; y.im[n] = si; }
  return y;
}
/** Least squares fit of the model from input x to output y: normal equations A^H A c = A^H y with a ridge of `ridge` times the mean diagonal. */
export function fitMP(x, y, { orders = [1, 3, 5], M = 0, ridge = 1e-9 } = {}) {
  const N = x.re.length, P = orders.length * (M + 1), Ar = Array.from({ length: P }, () => new Float64Array(P)), Ai = Array.from({ length: P }, () => new Float64Array(P)), br = new Float64Array(P), bi = new Float64Array(P), b = cplx(P);
  for (let n = 0; n < N; n++) {
    basis(x, orders, M, n, b);
    for (let i = 0; i < P; i++) { // (A^H A)_{ij} += conj(b_i) b_j ;  (A^H y)_i += conj(b_i) y
      const ir = b.re[i], ii = -b.im[i]; br[i] += ir * y.re[n] - ii * y.im[n]; bi[i] += ir * y.im[n] + ii * y.re[n];
      for (let j = 0; j < P; j++) { Ar[i][j] += ir * b.re[j] - ii * b.im[j]; Ai[i][j] += ir * b.im[j] + ii * b.re[j]; }
    }
  }
  let tr = 0; for (let i = 0; i < P; i++) tr += Ar[i][i]; const lam = (ridge * tr) / P; for (let i = 0; i < P; i++) Ar[i][i] += lam;
  const s = solveComplex(Ar, Ai, br, bi); if (!s) return null;
  return { orders: orders.slice(), M, re: Float64Array.from(s.re), im: Float64Array.from(s.im) };
}

// ---- measures --------------------------------------------------------------------------------------------------------------------
/** Best complex gain g (least squares) of y over x, and the error y − g x. */
export function bestGain(x, y) { let nr = 0, ni = 0, d = 0; for (let n = 0; n < x.re.length; n++) { nr += y.re[n] * x.re[n] + y.im[n] * x.im[n]; ni += y.im[n] * x.re[n] - y.re[n] * x.im[n]; d += abs2(x, n); } return { re: nr / d, im: ni / d }; }
export function nmseDb(want, got) { let e = 0, p = 0; for (let n = 0; n < want.re.length; n++) { const dr = got.re[n] - want.re[n], di = got.im[n] - want.im[n]; e += dr * dr + di * di; p += abs2(want, n); } return 10 * Math.log10(e / p); }
/** EVM in percent of the output y against the input x after the best complex gain. */
export function evmPercent(x, y) { const g = bestGain(x, y), w = cplx(x.re.length); for (let n = 0; n < x.re.length; n++) { w.re[n] = g.re * x.re[n] - g.im * x.im[n]; w.im[n] = g.re * x.im[n] + g.im * x.re[n]; } return 100 * Math.pow(10, nmseDb(w, y) / 20); }
/** Welch spectrum: segments of nfft with a Hann window, 50 % overlap; returns the power per bin (linear), bin 0 = DC, in FFT order (index k: frequency k / nfft of the sample rate, k > nfft/2 negative). */
export function welch(x, nfft = 1024) {
  const N = x.re.length, w = new Float64Array(nfft); let wp = 0; for (let i = 0; i < nfft; i++) { w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / nfft); wp += w[i] * w[i]; }
  const acc = new Float64Array(nfft); let segs = 0;
  for (let s = 0; s + nfft <= N; s += nfft / 2) { const re = new Float64Array(nfft), im = new Float64Array(nfft); for (let i = 0; i < nfft; i++) { re[i] = x.re[s + i] * w[i]; im[i] = x.im[s + i] * w[i]; } fft(re, im); for (let i = 0; i < nfft; i++) acc[i] += re[i] * re[i] + im[i] * im[i]; segs++; }
  for (let i = 0; i < nfft; i++) acc[i] /= segs * wp * nfft;
  return acc;
}
/** ACPR (dB): power in the two adjacent channels (each as wide as the signal band, starting `gap` of the sample rate beyond the band edge) over the band power; worse of the two. */
export function acpr(x, { bw = 0.2, gap = 0, nfft = 1024 } = {}) {
  const P = welch(x, nfft), bin = (f) => Math.round(f * nfft), sum = (f0, f1) => { let s = 0; for (let k = bin(f0); k < bin(f1); k++) s += P[((k % nfft) + nfft) % nfft]; return s; };
  const main = sum(-bw / 2, bw / 2), up = sum(bw / 2 + gap, bw * 1.5 + gap), lo = sum(-bw * 1.5 - gap, -bw / 2 - gap);
  return { upper: 10 * Math.log10(up / main), lower: 10 * Math.log10(lo / main), worst: 10 * Math.log10(Math.max(up, lo) / main), P };
}
/** AM/AM and AM/PM of a model: sweeps the input amplitude 0 … rmax in n steps. */
export function amCurves(pa, rmax, n = 60) { const r = [], a = [], p = []; for (let k = 1; k <= n; k++) { const rr = (rmax * k) / n, x = { re: Float64Array.of(rr), im: Float64Array.of(0) }, y = pa(x); r.push(rr); a.push(Math.hypot(y.re[0], y.im[0])); p.push((Math.atan2(y.im[0], y.re[0]) * 180) / Math.PI); } return { r, a, p }; }

/**
 * Indirect-learning pre-distorter: pa is a function x → y. x is the wanted signal (already scaled to the drive level). Returns { coef, iterations: [{ nmse, evm, acpr }], before, after, u (pre-distorted input), y (output with the predistorter), gain }.
 */
export function learn(pa, x, { orders = [1, 3, 5], M = 0, iterations = 3, bw = 0.2, gap = 0.04, nfft = 2048 } = {}) {
  const y0 = pa(x), g = bestGain(x, y0), gc = Math.hypot(g.re, g.im);
  // the wanted output is the small-signal-gain copy of the input; estimate the small-signal gain at a tenth of the amplitude
  const low = cplx(x.re.length); for (let n = 0; n < low.re.length; n++) { low.re[n] = x.re[n] * 0.02; low.im[n] = x.im[n] * 0.02; }
  const yl = pa(low), gs = bestGain(low, yl), G = Math.hypot(gs.re, gs.im), gph = Math.atan2(gs.im, gs.re); void gc;
  const want = cplx(x.re.length); for (let n = 0; n < want.re.length; n++) { want.re[n] = G * (x.re[n] * Math.cos(gph) - x.im[n] * Math.sin(gph)); want.im[n] = G * (x.re[n] * Math.sin(gph) + x.im[n] * Math.cos(gph)); }
  const measure = (y) => ({ nmse: nmseDb(want, y), evm: evmPercent(want, y), acpr: acpr(y, { bw, gap, nfft }).worst });
  const before = measure(y0); let u = x, y = y0, coef = null; const hist = [];
  for (let it = 0; it < iterations; it++) {
    // post-distorter: input y / G (rotated back), output u (what was fed in)
    const z = cplx(y.re.length); for (let n = 0; n < z.re.length; n++) { const a = y.re[n] / G, b = y.im[n] / G; z.re[n] = a * Math.cos(-gph) - b * Math.sin(-gph); z.im[n] = a * Math.sin(-gph) + b * Math.cos(-gph); }
    coef = fitMP(z, u, { orders, M }); if (!coef) break;
    u = applyMP(coef, x); y = pa(u); hist.push(measure(y));
  }
  return { coef, iterations: hist, before, after: hist.length ? hist[hist.length - 1] : before, u, y, y0, want, gain: { mag: G, phaseDeg: (gph * 180) / Math.PI }, papr: { in: papr(x), out: papr(u) } };
}
