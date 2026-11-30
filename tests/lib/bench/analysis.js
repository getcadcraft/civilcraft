/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * analysis.js — statistics, spectra, filters and channel arithmetic for measured channels (0.12 EC.21). DOM-free, no imports,
 * doubles throughout. Every formula carries its source.
 *
 *   stats(x) → { n, mean, min, max, peakToPeak, rms, std (sample, n − 1), stdPop }
 *   fft(re, im, inverse?) in place, any length (radix-2 Cooley–Tukey; other lengths by Bluestein's chirp-z identity)
 *   WINDOWS, windowOf(name, n)      spectrum(x, fs, { window }) → { f: [], amplitude: [], peak: { f, amplitude }, df }
 *   movingAverage(x, m)      firLowpass(taps, fc, fs) → h      filterFir(x, h)
 *   butter2(kind: 'lowpass' | 'highpass', fc, fs) → { b: [b0, b1, b2], a: [1, a1, a2] }      filterIir(x, { b, a })      gainAt({ b, a }, f, fs)
 *   evalExpr(text, channels: { name: number[] | number }, { dt }) → number[] | number      (no eval: our own small parser)
 */

/** Mean, root mean square and standard deviation (sample: divide by n − 1; population: by n). Any statistics text, e.g. NIST/SEMATECH e-Handbook § 1.3.5.6. */
export function stats(x) {
  const n = x.length;
  if (!n) return { n: 0, mean: NaN, min: NaN, max: NaN, peakToPeak: NaN, rms: NaN, std: NaN, stdPop: NaN };
  let s = 0, s2 = 0, min = Infinity, max = -Infinity;
  for (const v of x) { s += v; s2 += v * v; if (v < min) min = v; if (v > max) max = v; }
  const mean = s / n;
  let d2 = 0;
  for (const v of x) d2 += (v - mean) * (v - mean);          // second pass: no cancellation from s2 − n·mean²
  return { n, mean, min, max, peakToPeak: max - min, rms: Math.sqrt(s2 / n), std: n > 1 ? Math.sqrt(d2 / (n - 1)) : 0, stdPop: Math.sqrt(d2 / n) };
}

function fftRadix2(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, half = len >> 1;
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k), a = i + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}
/**
 * The discrete Fourier transform X[k] = Σ x[n] e^(−2πi kn/N), in place (the inverse is not divided by N).
 * Powers of two: Cooley & Tukey 1965. Other lengths: Bluestein 1970, kn = (k² + n² − (k − n)²) / 2 turns the sum into a convolution
 * done with two power-of-two transforms (Oppenheim & Schafer, Discrete-Time Signal Processing, § 9.6.2 "chirp transform").
 */
export function fft(re, im, inverse = false) {
  const n = re.length;
  if (n <= 1) return;
  if ((n & (n - 1)) === 0) { fftRadix2(re, im, inverse); return; }
  let m = 1; while (m < 2 * n - 1) m <<= 1;
  const wr = new Float64Array(n), wi = new Float64Array(n), s = inverse ? 1 : -1;
  for (let k = 0; k < n; k++) { const a = (Math.PI * ((k * k) % (2 * n))) / n; wr[k] = Math.cos(a); wi[k] = s * Math.sin(a); }
  const ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m);
  for (let k = 0; k < n; k++) { ar[k] = re[k] * wr[k] - im[k] * wi[k]; ai[k] = re[k] * wi[k] + im[k] * wr[k]; }
  br[0] = wr[0]; bi[0] = -wi[0];
  for (let k = 1; k < n; k++) { br[k] = br[m - k] = wr[k]; bi[k] = bi[m - k] = -wi[k]; }
  fftRadix2(ar, ai, false); fftRadix2(br, bi, false);
  for (let k = 0; k < m; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
  fftRadix2(ar, ai, true);
  for (let k = 0; k < n; k++) { const r = ar[k] / m, i = ai[k] / m; re[k] = r * wr[k] - i * wi[k]; im[k] = r * wi[k] + i * wr[k]; }
}

/** Window shapes, periodic form w[n] over n / N (Harris 1978, "On the use of windows for harmonic analysis with the DFT", Proc. IEEE 66, table 1). */
export const WINDOWS = {
  rectangular: () => 1,
  hann: (x) => 0.5 - 0.5 * Math.cos(2 * Math.PI * x),
  hamming: (x) => 0.54 - 0.46 * Math.cos(2 * Math.PI * x),
  blackman: (x) => 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x),
};
export function windowOf(name, n) { const f = WINDOWS[name] || WINDOWS.rectangular, w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = f(i / n); return w; }
/**
 * Single-sided amplitude spectrum. amplitude[k] = 2 |X[k]| / (N · G) for 0 < k < N / 2 and |X[k]| / (N · G) at k = 0 (and at N / 2),
 * with G the window's coherent gain (its mean; Harris 1978 § III). A sine of amplitude A that falls exactly on a bin reads A.
 */
export function spectrum(x, fs, { window = 'hann' } = {}) {
  const n = x.length, w = windowOf(window, n), re = new Float64Array(n), im = new Float64Array(n);
  let g = 0;
  for (let i = 0; i < n; i++) { re[i] = x[i] * w[i]; g += w[i]; }
  g /= n;
  fft(re, im);
  const half = Math.floor(n / 2), f = new Array(half + 1), amplitude = new Array(half + 1);
  let peak = { f: 0, amplitude: -1, bin: 0 };
  for (let k = 0; k <= half; k++) {
    f[k] = (k * fs) / n;
    amplitude[k] = (Math.hypot(re[k], im[k]) / (n * g)) * (k === 0 || (n % 2 === 0 && k === half) ? 1 : 2);
    if (k > 0 && amplitude[k] > peak.amplitude) peak = { f: f[k], amplitude: amplitude[k], bin: k };
  }
  return { f, amplitude, peak, df: fs / n };
}

/** Moving average over m samples (a boxcar FIR; the first m − 1 outputs average what is there so far). */
export function movingAverage(x, m) {
  const out = new Array(x.length), k = Math.max(1, Math.floor(m));
  let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= k) s -= x[i - k]; out[i] = s / Math.min(i + 1, k); }
  return out;
}
/**
 * Windowed-sinc low-pass FIR (Oppenheim & Schafer § 7.5 "Design of FIR filters by windowing"): the ideal response
 * h[n] = 2 fc/fs · sinc(2 fc/fs · (n − M/2)) times a Hamming window, then scaled so the taps sum to 1 (gain 1 at 0 Hz).
 * Symmetric taps: linear phase, a delay of (taps − 1) / 2 samples.
 */
export function firLowpass(taps, fc, fs) {
  const n = Math.max(3, Math.floor(taps) | 1), h = new Array(n), c = (2 * fc) / fs, mid = (n - 1) / 2;
  let s = 0;
  for (let i = 0; i < n; i++) { const k = i - mid, sinc = k === 0 ? 1 : Math.sin(Math.PI * c * k) / (Math.PI * c * k); h[i] = c * sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1))); s += h[i]; }
  return h.map((v) => v / s);
}
export function filterFir(x, h) {
  const out = new Array(x.length);
  for (let i = 0; i < x.length; i++) { let s = 0; for (let k = 0; k < h.length && k <= i; k++) s += h[k] * x[i - k]; out[i] = s; }
  return out;
}
/**
 * Second-order Butterworth section by the bilinear transform with frequency pre-warping (Oppenheim & Schafer § 7.1.2; the analog
 * prototype is H(s) = 1 / (s² + √2 s + 1)). With K = tan(π fc / fs) and D = 1 + √2 K + K²:
 *   low-pass   b = [K², 2K², K²] / D        high-pass   b = [1, −2, 1] / D        a = [1, 2 (K² − 1) / D, (1 − √2 K + K²) / D]
 * The gain at fc is exactly 1/√2 (−3.0103 dB), and |H(f)|² = 1 / (1 + (tan(π f/fs) / K)⁴) for the low-pass.
 */
export function butter2(kind, fc, fs) {
  if (!(fc > 0 && fc < fs / 2)) throw new Error(msg('ccbench.analysis.corner'));
  const K = Math.tan((Math.PI * fc) / fs), D = 1 + Math.SQRT2 * K + K * K, a = [1, (2 * (K * K - 1)) / D, (1 - Math.SQRT2 * K + K * K) / D];
  return { b: kind === 'highpass' ? [1 / D, -2 / D, 1 / D] : [(K * K) / D, (2 * K * K) / D, (K * K) / D], a };
}
/** Direct form I: y[n] = b0 x[n] + b1 x[n−1] + b2 x[n−2] − a1 y[n−1] − a2 y[n−2]. */
export function filterIir(x, { b, a }) {
  const out = new Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; out[i] = y; }
  return out;
}
/** |H(e^jω)| of a filter at f: the transfer function evaluated on the unit circle, z = e^(j 2π f / fs). */
export function gainAt({ b, a = [1] }, f, fs) {
  const w = (2 * Math.PI * f) / fs, ev = (c) => { let re = 0, im = 0; c.forEach((v, k) => { re += v * Math.cos(w * k); im -= v * Math.sin(w * k); }); return [re, im]; };
  const [nr, ni] = ev(b), [dr, di] = ev(a);
  return Math.hypot(nr, ni) / Math.hypot(dr, di);
}

// ---------------------------------------------------------------- channel arithmetic: a small recursive-descent parser, no eval
const FN1 = { abs: Math.abs, sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, exp: Math.exp, log: Math.log, log10: Math.log10 };
const REDUCE = { mean: (x) => stats(x).mean, rms: (x) => stats(x).rms, min: (x) => stats(x).min, max: (x) => stats(x).max, std: (x) => stats(x).std };
const isArr = (v) => Array.isArray(v) || ArrayBuffer.isView(v);
const map2 = (a, b, f) => { if (!isArr(a) && !isArr(b)) return f(a, b); const n = isArr(a) ? a.length : b.length; if (isArr(a) && isArr(b) && a.length !== b.length) throw new Error(msg('ccbench.analysis.lengths')); const out = new Array(n); for (let i = 0; i < n; i++) out[i] = f(isArr(a) ? a[i] : a, isArr(b) ? b[i] : b); return out; };
const map1 = (a, f) => (isArr(a) ? Array.from(a, f) : f(a));
/**
 * + − * / ^, brackets, numbers, channel names (letters, digits, _ and . ; or any name in 'single quotes'), the functions abs sqrt sin cos
 * exp log log10 (each sample), mean rms min max std (one number from a channel), diff(x) and integ(x) (difference quotient and
 * trapezoid-rule integral with the sample interval dt). Channels combine sample by sample; a number combines with every sample.
 */
export function evalExpr(text, channels = {}, { dt = 1 } = {}) {
  const src = String(text), toks = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|'([^']*)'|([A-Za-z_][A-Za-z0-9_.]*)|(.))/y;
  let m;
  re.lastIndex = 0;
  while (re.lastIndex < src.length && (m = re.exec(src))) { if (m[1] !== undefined) toks.push({ num: Number(m[1]) }); else if (m[2] !== undefined) toks.push({ name: m[2], quoted: true }); else if (m[3] !== undefined) toks.push({ name: m[3] }); else if (m[4] && m[4].trim()) toks.push({ op: m[4] }); }
  let p = 0;
  const peek = () => toks[p], eat = (op) => { if (toks[p] && toks[p].op === op) { p++; return true; } return false; }, need = (op) => { if (!eat(op)) throw new Error('expected ' + op); };
  const primary = () => {
    const t = toks[p++];
    if (!t) throw new Error(msg('ccbench.analysis.ends_early'));
    if (t.num !== undefined) return t.num;
    if (t.op === '(') { const v = sum(); need(')'); return v; }
    if (t.op === '-') return map1(power(), (v) => -v);
    if (t.name !== undefined) {
      if (!t.quoted && peek() && peek().op === '(') {
        p++; const arg = sum(); need(')');
        if (FN1[t.name]) return map1(arg, FN1[t.name]);
        if (REDUCE[t.name]) return isArr(arg) ? REDUCE[t.name](arg) : arg;
        if (t.name === 'diff') { if (!isArr(arg)) return 0; return Array.from(arg, (v, i) => (i === 0 ? (arg.length > 1 ? (arg[1] - arg[0]) / dt : 0) : (v - arg[i - 1]) / dt)); }
        if (t.name === 'integ') { if (!isArr(arg)) throw new Error(msg('ccbench.analysis.integ')); let s = 0; return Array.from(arg, (v, i) => (i === 0 ? 0 : (s += ((v + arg[i - 1]) / 2) * dt))); }
        throw new Error(msg('ccbench.analysis.unknown_function', { name: t.name }));
      }
      if (t.name === 'pi' && channels.pi === undefined) return Math.PI;
      if (channels[t.name] === undefined) throw new Error(msg('ccbench.analysis.unknown_channel', { name: t.name }));
      return channels[t.name];
    }
    throw new Error('unexpected ' + t.op);
  };
  const power = () => { const base = primary(); return eat('^') ? map2(base, power(), Math.pow) : base; };
  const product = () => { let v = power(); for (;;) { if (eat('*')) v = map2(v, power(), (a, b) => a * b); else if (eat('/')) v = map2(v, power(), (a, b) => a / b); else return v; } };
  function sum() { let v = product(); for (;;) { if (eat('+')) v = map2(v, product(), (a, b) => a + b); else if (eat('-')) v = map2(v, product(), (a, b) => a - b); else return v; } }
  const out = sum();
  if (p < toks.length) throw new Error('unexpected ' + (toks[p].op || toks[p].name || toks[p].num));
  return out;
}
