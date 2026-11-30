/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dsp.js — signal processing on cc-sys (0.12 EC.14; DOM-free, no imports): spectra, windows, FIR and IIR filter design. 64-bit numbers.
 *
 *   fft(re, im) · ifft(re, im)                 any length: radix-2 (Cooley–Tukey) for powers of two, Bluestein's chirp-z otherwise
 *   WINDOWS · window(name, N, { periodic, beta }) · windowFigures(w) → { coherentGain, enbw }
 *   spectrum(x, fs, { window }) → { f, amp, db, psd, df }      single-sided amplitude spectrum, corrected by the window's coherent gain
 *   firDesign({ type, taps, fs, f1, f2, window, beta }) → { b, a: [1] }       windowed-sinc design (Oppenheim and Schafer § 7.5)
 *   kaiserOrder(attenDb, transitionHz, fs) → { taps, beta }                    Kaiser's formulas (Oppenheim and Schafer eqs. 7.75–7.76)
 *   iirDesign({ family, type, order, fs, f1, f2, rippleDb }) → { b, a, sos, zeros, poles, gain }   Butterworth or Chebyshev type I by the bilinear transform
 *   freqz(b, a, n | f[], fs) → { f, mag, db, phase }  ·  filter(b, a, x)  ·  sosFilter(sos, x)
 */

// ---------------------------------------------------------------- transforms
function fftRadix2(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inv ? 2 : -2) * Math.PI / len, half = len >> 1;
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k), a = i + k, b = a + half;
      const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}
/** Discrete Fourier transform X[k] = Σ x[n] e^{−j2πkn/N} (no scaling). Returns new arrays { re, im }. */
export function fft(reIn, imIn = null, inv = false) {
  const n = reIn.length, re = Float64Array.from(reIn), im = imIn ? Float64Array.from(imIn) : new Float64Array(n);
  if (n < 2) return { re, im };
  if ((n & (n - 1)) === 0) { fftRadix2(re, im, inv); return { re, im }; }
  // Bluestein: x[n] w[n] convolved with the conjugate chirp, w[n] = e^{−jπn²/N} (L. Bluestein, IEEE Trans. Audio Electroacoust. 18 (1970) 451–455)
  let m = 1; while (m < 2 * n - 1) m <<= 1;
  const s = inv ? 1 : -1, wr = new Float64Array(n), wi = new Float64Array(n);
  for (let k = 0; k < n; k++) { const a = s * Math.PI * ((k * k) % (2 * n)) / n; wr[k] = Math.cos(a); wi[k] = Math.sin(a); }
  const ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m);
  for (let k = 0; k < n; k++) { ar[k] = re[k] * wr[k] - im[k] * wi[k]; ai[k] = re[k] * wi[k] + im[k] * wr[k]; }
  br[0] = wr[0]; bi[0] = -wi[0]; for (let k = 1; k < n; k++) { br[k] = br[m - k] = wr[k]; bi[k] = bi[m - k] = -wi[k]; }
  fftRadix2(ar, ai, false); fftRadix2(br, bi, false);
  for (let k = 0; k < m; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
  fftRadix2(ar, ai, true);
  for (let k = 0; k < n; k++) { const r = ar[k] / m, i2 = ai[k] / m; re[k] = r * wr[k] - i2 * wi[k]; im[k] = r * wi[k] + i2 * wr[k]; }
  return { re, im };
}
export function ifft(re, im) { const o = fft(re, im, true), n = re.length; for (let k = 0; k < n; k++) { o.re[k] /= n; o.im[k] /= n; } return o; }

// ---------------------------------------------------------------- windows
/** Zeroth-order modified Bessel function of the first kind, by its power series (Abramowitz and Stegun 9.6.12). */
export function besselI0(x) { let s = 1, t = 1; const q = x * x / 4; for (let k = 1; k < 200; k++) { t *= q / (k * k); s += t; if (t < 1e-17 * s) break; } return s; }
// cosine-sum windows w[n] = Σ (−1)^k a_k cos(2πkn/D) (F. J. Harris, "On the use of windows for harmonic analysis with the DFT", Proc. IEEE 66 (1978) 51–83)
const COS = { hann: [0.5, 0.5], hamming: [0.54, 0.46], blackman: [0.42, 0.5, 0.08], flattop: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368] };
export const WINDOWS = ['rectangular', 'hann', 'hamming', 'blackman', 'flattop', 'bartlett', 'kaiser'];
/**
 * A window of N points. `periodic` (the DFT-even form, for spectra) divides by N; the symmetric form (for filter design) by N − 1.
 * Flat-top coefficients: the five-term window of ISO 18431-2:2004 as quoted by G. Heinzel, A. Rüdiger, R. Schilling, "Spectrum and spectral
 * density estimation by the DFT…" (Max-Planck-Institut für Gravitationsphysik, 2002), not read in the ISO document itself.
 */
export function window(name, N, { periodic = false, beta = 8.6 } = {}) {
  const w = new Float64Array(N), D = periodic ? N : N - 1;
  if (N === 1) { w[0] = 1; return w; }
  for (let n = 0; n < N; n++) {
    if (COS[name]) { let v = 0; COS[name].forEach((a, k) => { v += (k % 2 ? -1 : 1) * a * Math.cos(2 * Math.PI * k * n / D); }); w[n] = v; }
    else if (name === 'bartlett') w[n] = 1 - Math.abs(2 * n / D - 1);
    else if (name === 'kaiser') { const r = 2 * n / D - 1; w[n] = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / besselI0(beta); }   // J. F. Kaiser 1974; Oppenheim and Schafer eq. 7.72
    else w[n] = 1;
  }
  return w;
}
/** Coherent gain Σw/N and equivalent noise bandwidth N Σw²/(Σw)² in bins (Harris 1978, eqs. 11 and 13). */
export function windowFigures(w) { let s = 0, s2 = 0; for (const v of w) { s += v; s2 += v * v; } return { coherentGain: s / w.length, enbw: w.length * s2 / (s * s) }; }

/**
 * Single-sided spectrum of a real signal. amp[k] is the amplitude of a sine at f[k] (the window's coherent gain taken out; the DC and
 * Nyquist bins are not doubled); psd[k] is the power spectral density in units²/Hz (taken out with the noise bandwidth, Heinzel et al. § 9).
 */
export function spectrum(x, fs, { window: wn = 'hann', beta = 8.6 } = {}) {
  const N = x.length, w = window(wn, N, { periodic: true, beta }), fig = windowFigures(w), xr = new Float64Array(N);
  for (let n = 0; n < N; n++) xr[n] = x[n] * w[n];
  const X = fft(xr), half = Math.floor(N / 2), f = [], amp = [], db = [], psd = [];
  const S1 = fig.coherentGain * N, S2 = w.reduce((a, v) => a + v * v, 0);
  for (let k = 0; k <= half; k++) {
    const m = Math.hypot(X.re[k], X.im[k]), two = k === 0 || (N % 2 === 0 && k === half) ? 1 : 2;
    f.push(k * fs / N); amp.push(two * m / S1); db.push(20 * Math.log10(Math.max(two * m / S1, 1e-300))); psd.push(two * m * m / (fs * S2));
  }
  return { f, amp, db, psd, df: fs / N, window: wn, coherentGain: fig.coherentGain, enbw: fig.enbw };
}

// ---------------------------------------------------------------- FIR design
const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
/**
 * Windowed-sinc FIR filter (Oppenheim and Schafer § 7.5.1): the ideal low-pass impulse response h_d[n] = 2fc sinc(2fc (n − M/2)), fc in
 * cycles per sample, times a symmetric window, so the phase is linear (type I when the number of taps is odd). High-pass, band-pass and
 * band-stop are sums and differences of ideal low-pass responses. The gain is set to exactly 1 at the middle of the pass band (DC for
 * low-pass and band-stop, Nyquist for high-pass, the centre for band-pass). High-pass and band-stop need an odd number of taps.
 */
export function firDesign({ type = 'lowpass', taps = 51, fs = 1, f1, f2, window: wn = 'hamming', beta = 8.6 } = {}) {
  const problems = [];
  let N = Math.round(taps); if (!(N >= 3)) { problems.push('taps'); N = 3; }
  if ((type === 'highpass' || type === 'bandstop') && N % 2 === 0) { N += 1; problems.push('odd'); }
  const band = type === 'bandpass' || type === 'bandstop';
  if (!(f1 > 0 && f1 < fs / 2) || (band && !(f2 > f1 && f2 < fs / 2))) return { ok: false, problems: [...problems, 'frequency'], b: [1], a: [1] };
  const M = N - 1, w = window(wn, N, { beta }), c1 = f1 / fs, c2 = band ? f2 / fs : 0, b = new Array(N);
  const lp = (c, n) => 2 * c * sinc(2 * c * (n - M / 2)), delta = (n) => (n === M / 2 ? 1 : 0);
  for (let n = 0; n < N; n++) {
    const h = type === 'lowpass' ? lp(c1, n) : type === 'highpass' ? delta(n) - lp(c1, n) : type === 'bandpass' ? lp(c2, n) - lp(c1, n) : delta(n) - (lp(c2, n) - lp(c1, n));
    b[n] = h * w[n];
  }
  const fRef = type === 'lowpass' || type === 'bandstop' ? 0 : type === 'highpass' ? fs / 2 : (f1 + f2) / 2;
  const g = freqz(b, [1], [fRef], fs).mag[0];
  return { ok: true, problems, b: b.map((v) => v / g), a: [1], taps: N, type, fs };
}
/**
 * Kaiser's estimate of the taps and β for a stop-band attenuation A dB and a transition width Δf (Oppenheim and Schafer eqs. 7.75 and 7.76):
 *   β = 0.1102 (A − 8.7) for A > 50 · 0.5842 (A − 21)^0.4 + 0.07886 (A − 21) for 21 ≤ A ≤ 50 · 0 below;   M = (A − 8) / (2.285 Δω)
 */
export function kaiserOrder(attenDb, transitionHz, fs) {
  const A = attenDb, beta = A > 50 ? 0.1102 * (A - 8.7) : A >= 21 ? 0.5842 * Math.pow(A - 21, 0.4) + 0.07886 * (A - 21) : 0;
  const M = Math.ceil((A - 8) / (2.285 * 2 * Math.PI * transitionHz / fs));
  return { taps: M + 1, beta };
}

// ---------------------------------------------------------------- IIR design
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const csqrt = (a) => { const r = Math.hypot(a[0], a[1]), re = Math.sqrt((r + a[0]) / 2), im = Math.sqrt(Math.max(0, (r - a[0]) / 2)); return [re, a[1] < 0 ? -im : im]; };
/**
 * Analog low-pass prototype with its pass-band edge at 1 rad/s.
 * Butterworth: poles on the unit circle at angles π(2k + N + 1)/(2N), |H|² = 1/(1 + Ω^{2N}) (Oppenheim and Schafer § B.1).
 * Chebyshev I: |H|² = 1/(1 + ε² T_N²(Ω)), ε² = 10^{r/10} − 1, poles on an ellipse: −sinh(μ) sin θ_k + j cosh(μ) cos θ_k,
 *   μ = asinh(1/ε)/N, θ_k = π(2k + 1)/(2N) (§ B.2; Parks and Burrus, Digital Filter Design, § 7.2).
 */
export function prototype(family, N, rippleDb = 1) {
  const p = [];
  if (family === 'chebyshev1') {
    const eps = Math.sqrt(Math.pow(10, rippleDb / 10) - 1), mu = Math.asinh(1 / eps) / N;
    for (let k = 0; k < N; k++) { const th = Math.PI * (2 * k + 1) / (2 * N); p.push([-Math.sinh(mu) * Math.sin(th), Math.cosh(mu) * Math.cos(th)]); }
    return { poles: p, eps, gainRef: N % 2 ? 1 : 1 / Math.sqrt(1 + eps * eps) };
  }
  for (let k = 0; k < N; k++) { const th = Math.PI * (2 * k + N + 1) / (2 * N); p.push([Math.cos(th), Math.sin(th)]); }
  return { poles: p, eps: 1, gainRef: 1 };
}
/**
 * Butterworth or Chebyshev type I digital filter by the bilinear transform with pre-warped edges (Oppenheim and Schafer § 7.2.2):
 * analog edge Ω = 2 fs tan(π f / fs); low-pass to high-pass, band-pass and band-stop by the classical frequency transformations
 * (s → Ω₀/s, s → (s² + Ω₀²)/(B s), s → B s/(s² + Ω₀²); Parks and Burrus § 7.2), then s = 2 fs (z − 1)/(z + 1) pole by pole.
 * The result is exact at the edges: a Butterworth is 1/√2 there, a Chebyshev is at its ripple level. → b, a (direct form) and `sos`
 * (second-order sections [b0, b1, b2, 1, a1, a2], the form to filter with), plus the z-plane zeros and poles.
 */
export function iirDesign({ family = 'butterworth', type = 'lowpass', order = 4, fs = 1, f1, f2, rippleDb = 1 } = {}) {
  const N = Math.round(order), band = type === 'bandpass' || type === 'bandstop';
  if (!(N >= 1 && N <= 20)) return { ok: false, problems: ['order'], b: [1], a: [1], sos: [] };
  if (!(f1 > 0 && f1 < fs / 2) || (band && !(f2 > f1 && f2 < fs / 2))) return { ok: false, problems: ['frequency'], b: [1], a: [1], sos: [] };
  if (family === 'chebyshev1' && !(rippleDb > 0)) return { ok: false, problems: ['ripple'], b: [1], a: [1], sos: [] };
  const proto = prototype(family, N, rippleDb), K = 2 * fs, W1 = K * Math.tan(Math.PI * f1 / fs), W2 = band ? K * Math.tan(Math.PI * f2 / fs) : 0, W0sq = W1 * W2, B = W2 - W1;
  // analog poles and zeros after the frequency transformation
  let P = [], Z = [];
  for (const p of proto.poles) {
    if (type === 'lowpass') P.push([p[0] * W1, p[1] * W1]);
    else if (type === 'highpass') { P.push(cdiv([W1, 0], p)); Z.push([0, 0]); }
    else if (type === 'bandpass') { const h = [p[0] * B / 2, p[1] * B / 2], d = csqrt([h[0] * h[0] - h[1] * h[1] - W0sq, 2 * h[0] * h[1]]); P.push([h[0] + d[0], h[1] + d[1]], [h[0] - d[0], h[1] - d[1]]); Z.push([0, 0]); }
    else { const q = cdiv([B / 2, 0], p), d = csqrt([q[0] * q[0] - q[1] * q[1] - W0sq, 2 * q[0] * q[1]]); P.push([q[0] + d[0], q[1] + d[1]], [q[0] - d[0], q[1] - d[1]]); Z.push([0, Math.sqrt(W0sq)], [0, -Math.sqrt(W0sq)]); }
  }
  // bilinear: z = (K + s)/(K − s); an analog zero at infinity lands on z = −1
  const bil = (s) => cdiv([K + s[0], s[1]], [K - s[0], -s[1]]);
  const zp = P.map(bil), zz = Z.map(bil); while (zz.length < zp.length) zz.push([-1, 0]);
  const polyOf = (roots) => { let p = [[1, 0]]; for (const r of roots) { const q = new Array(p.length + 1).fill(null).map(() => [0, 0]); for (let i = 0; i < p.length; i++) { q[i] = [q[i][0] + p[i][0], q[i][1] + p[i][1]]; const m = cmul(p[i], r); q[i + 1] = [q[i + 1][0] - m[0], q[i + 1][1] - m[1]]; } p = q; } return p.map((c) => c[0]); };
  let b = polyOf(zz); const a = polyOf(zp);
  // gain: 1 (or the ripple level for an even Chebyshev) at the pass-band reference frequency
  const fRef = type === 'lowpass' ? 0 : type === 'highpass' ? fs / 2 : type === 'bandpass' ? fs / Math.PI * Math.atan(Math.sqrt(W0sq) / K) : 0;
  const g = proto.gainRef / freqz(b, a, [fRef], fs).mag[0]; b = b.map((v) => v * g);
  // second-order sections: pair each complex pole with its conjugate and the nearest zeros
  const pair = (roots) => { const left = roots.map((r) => r.slice()), out = []; while (left.length) { const r = left.shift(); if (Math.abs(r[1]) < 1e-9 * Math.max(1, Math.hypot(r[0], r[1]))) { const j = left.findIndex((q) => Math.abs(q[1]) < 1e-9 * Math.max(1, Math.hypot(q[0], q[1]))); out.push(j >= 0 ? [[r[0], 0], [left.splice(j, 1)[0][0], 0]] : [[r[0], 0]]); } else { let bj = 0, bd = Infinity; left.forEach((q, i) => { const d = Math.hypot(q[0] - r[0], q[1] + r[1]); if (d < bd) { bd = d; bj = i; } }); left.splice(bj, 1); out.push([r, [r[0], -r[1]]]); } } return out; };
  const pp = pair(zp), zq = pair(zz), sos = pp.map((ps, i) => { const zs = zq[i] || [], nb = polyOf(zs), na = polyOf(ps); while (nb.length < 3) nb.push(0); while (na.length < 3) na.push(0); return [...nb, ...na]; });
  if (sos.length) { let gs = g; for (let k = 0; k < 3; k++) sos[0][k] *= gs; }
  return { ok: true, problems: [], b, a, sos, zeros: zz, poles: zp, gain: g, family, type, order: N, fs };
}

// ---------------------------------------------------------------- response and filtering
/** H(e^{jω}) = Σ b_k e^{−jωk} / Σ a_k e^{−jωk} at n evenly spaced points from 0 to fs/2, or at the frequencies given. */
export function freqz(b, a, n = 512, fs = 1) {
  const f = Array.isArray(n) ? n : Array.from({ length: n }, (_, i) => (i * fs) / (2 * (n - 1))), mag = [], db = [], phase = [];
  const ev = (c, w) => { let re = 0, im = 0; for (let k = 0; k < c.length; k++) { re += c[k] * Math.cos(w * k); im -= c[k] * Math.sin(w * k); } return [re, im]; };
  for (const fi of f) { const w = 2 * Math.PI * fi / fs, h = cdiv(ev(b, w), ev(a, w)), m = Math.hypot(h[0], h[1]); mag.push(m); db.push(20 * Math.log10(Math.max(m, 1e-300))); phase.push(Math.atan2(h[1], h[0])); }
  return { f, mag, db, phase };
}
/** y[n] = (Σ b_k x[n−k] − Σ a_k y[n−k]) / a_0, in the transposed direct form II (Oppenheim and Schafer § 6.3, fig. 6.26). */
export function filter(b, a, x) {
  const n = Math.max(b.length, a.length), bb = Array.from({ length: n }, (_, i) => (b[i] || 0) / a[0]), aa = Array.from({ length: n }, (_, i) => (a[i] || 0) / a[0]), z = new Array(n).fill(0), y = new Array(x.length);
  for (let i = 0; i < x.length; i++) { const yi = bb[0] * x[i] + z[0]; for (let k = 1; k < n; k++) z[k - 1] = bb[k] * x[i] + (z[k] || 0) - aa[k] * yi; y[i] = yi; }
  return y;
}
export function sosFilter(sos, x) { let y = Array.from(x); for (const s of sos) y = filter(s.slice(0, 3), s.slice(3, 6), y); return y; }
