/* SPDX-License-Identifier: Apache-2.0 */
/**
 * eye.js — the eye diagram of a channel from its S21 (0.12 EC.8). Method (Bogatin, Signal and Power Integrity — Simplified; Hall, Hall and McCall,
 * High-Speed Digital System Design, ch. 6 — the pulse-response / superposition method for a linear channel):
 *   1. H(f) = S21(f), interpolated onto a uniform grid up to a stated limit, the transmit edge shape (a rise time, raised-cosine edge) and the
 *      rectangular bit of one unit interval (spectrum UI sinc(f UI)) multiplied in, DC taken as the real extrapolation of the first point;
 *   2. the bulk delay (phase slope at the low end) is taken out so the eye sits in the window, and reported;
 *   3. the pulse response p(t) = IFFT(H · bit spectrum);
 *   4. the waveform is the sum of p(t − k UI) for a PRBS-7 bit sequence (x^7 + x^6 + 1), folded modulo two UI: the eye;
 *   5. peak-distortion figures from the pulse cursors: main cursor, the sum of absolute ISI cursors, worst-case eye height = main − Σ|ISI|;
 *      measured figures from the folded waveform: eye height at the best sampling phase and eye width (the phases where the opening is at least half its best height), both relative to the swing / UI.
 * 64-bit throughout; FFT radix 2. Frequencies beyond the file's last point are zero (with a raised-cosine window over the last tenth), which is
 * said as a warning when the file stops below 0.7 times the bit rate. Reflections between a source and the channel are not modelled: the
 * source and load are the reference impedance (matched), as in the file.
 */
import { C, cabs, carg, cmul, cscale, polar, fft } from './cx.js';
import { resample } from './network.js';

/** PRBS-7 sequence (x^7 + x^6 + 1, ITU-T O.150 polynomial), 127 bits, as 0/1. */
export function prbs7() { let s = 0x7f; const out = []; for (let i = 0; i < 127; i++) { const b = ((s >> 6) ^ (s >> 5)) & 1; out.push(s & 1 ? 1 : 0); s = ((s << 1) | b) & 0x7f; } return out; }

const interp = (xs, ys, x) => { // linear on sorted xs
  if (x <= xs[0]) return ys[0]; if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0, hi = xs.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  const t = (x - xs[lo]) / (xs[hi] - xs[lo]); return ys[lo] + (ys[hi] - ys[lo]) * t;
};

/**
 * pulseResponse(channel, { bitRate, samplesPerUi = 32, uiSpan = 128, riseTime (s, 0 = ideal), removeDelay = true })
 * channel = { freqs[], h: complex[] } (a one-sided response); returns { t[] (s, from 0), p[] (V per V), ui, dt, delay, warnings[] }.
 */
export function pulseResponse(channel, { bitRate, samplesPerUi = 32, uiSpan = 128, riseTime = 0, removeDelay = true } = {}) {
  const ui = 1 / bitRate, spu = samplesPerUi, N = spu * uiSpan, dt = ui / spu, df = 1 / (N * dt), warnings = [];
  if (N & (N - 1)) throw new Error('window must be a power of two samples');   // i18n-ignore: developer assertion
  const f = channel.freqs, mag = channel.h.map(cabs); let ph = [], prev = 0, off = 0;
  channel.h.forEach((c, k) => { let a = carg(c); if (k) { const d = a + off - prev; off -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); } a += off; ph.push(a); prev = a; });
  const fmax = f[f.length - 1];
  if (fmax < 0.7 * bitRate) warnings.push('bandwidth');
  // bulk delay from the phase slope across the lowest few points (not the DC extrapolation)
  let delay = 0;
  if (removeDelay && f.length >= 2) { const k = Math.min(f.length - 1, Math.max(1, Math.floor(f.length / 8))); delay = -(ph[k] - ph[0]) / (2 * Math.PI * (f[k] - f[0])); if (!(delay > 0)) delay = 0; }
  const re = new Float64Array(N), im = new Float64Array(N);
  const taperStart = 0.9 * fmax;
  for (let k = 0; k <= N / 2; k++) {
    const fr = k * df;
    let m, p;
    if (fr <= fmax) {
      if (fr < f[0]) { m = mag[0]; p = 0; }            // below the first point: flat magnitude, zero phase (the real DC extrapolation)
      else { m = interp(f, mag, fr); p = interp(f, ph, fr); }
      if (fr > taperStart && fmax > taperStart) m *= 0.5 * (1 + Math.cos((Math.PI * (fr - taperStart)) / (fmax - taperStart)));
    } else { m = 0; p = 0; }
    p += 2 * Math.PI * fr * delay;                      // take the bulk delay out
    // the bit: rectangular, one UI wide, starting at t = 0 → UI sinc(f UI) e^{−jπ f UI}; a raised-cosine edge of rise time tr multiplies by sinc-like factor cos(π f tr)/(1 − (2 f tr)²)
    const x = Math.PI * fr * ui, sinc = x === 0 ? 1 : Math.sin(x) / x;
    let edge = 1; if (riseTime > 0) { const u = 2 * fr * riseTime; edge = Math.abs(1 - u * u) < 1e-9 ? Math.PI / 4 : Math.cos(Math.PI * fr * riseTime) / (1 - u * u); }
    const bitC = polar(spu * sinc * edge, -x);   // a unit rectangle sampled every dt has DFT (UI/dt) sinc e^{−jπ f UI}
    const hc = polar(m, p), c = cmul(hc, bitC);
    re[k] = c.re; im[k] = c.im;
    if (k > 0 && k < N / 2) { re[N - k] = c.re; im[N - k] = -c.im; }
  }
  im[0] = 0; im[N / 2] = 0;
  fft(re, im, true);
  // a bit of width UI has unit area under 1/UI·rect; p is the response to a unit-amplitude bit: H(0)=1 → p plateau 1 (the df scaling: inverse FFT of spectrum with factor 1 → samples already in volts per volt)
  const p = Array.from(re), t = p.map((_, i) => i * dt);
  // the bit starts at t = 0 and we shifted the delay out; centre the bit so pre-cursors fit: shift by +4 UI (circular)
  const shift = 4 * spu, q = new Array(N); for (let i = 0; i < N; i++) q[(i + shift) % N] = p[i];
  return { t: q.map((_, i) => (i - shift) * dt), p: q, ui, dt, spu, delay, warnings, shift };
}

/**
 * eye(channel, { bitRate, samplesPerUi, riseTime, swing = 1, bits = prbs7 }) →
 *   { ui, spu, traces: number[][] (one two-UI trace per bit), mean tracks, heightFrac, widthFrac, bestPhase, cursors { main, pre[], post[] }, peakDistortionHeight, delay, warnings }
 * The cursors are the pulse response sampled every UI at the best phase. Eye height is the smallest "1" level minus the largest "0" level at the best phase,
 * normalised by the swing; eye width the horizontal span where the opening is at least half its best height, a fraction of a UI.
 */
export function eye(channel, o = {}) {
  const swing = o.swing || 1, pr = pulseResponse(channel, o), spu = pr.spu, ui = pr.ui, bits = o.bits || prbs7();
  const N = pr.p.length, base = pr.shift;   // index of t = 0 (the bit's first edge) in the response
  let pk = 0; for (let i = 0; i < N; i++) if (pr.p[i] > pr.p[pk]) pk = i;
  // decision instant: within one UI of the pulse peak, the sample where (main cursor - sum of |ISI| cursors) is largest (the peak-distortion criterion)
  const isiAt = (c) => { let sum = 0; for (let k = -20; k <= 20; k++) { if (!k) continue; const i = c + k * spu; if (i >= 0 && i < N) sum += Math.abs(pr.p[i]); } return pr.p[c] - sum; };
  let dec = pk, bestPd = -Infinity; for (let c = Math.max(0, pk - spu); c <= Math.min(N - 1, pk + spu); c++) { const v = isiAt(c); if (v > bestPd) { bestPd = v; dec = c; } }
  { const near = []; for (let c = Math.max(0, pk - spu); c <= Math.min(N - 1, pk + spu); c++) if (isiAt(c) >= bestPd - 0.02 * Math.abs(bestPd)) near.push(c); dec = near[Math.floor(near.length / 2)]; }   // a plateau of equally good instants: take the middle one
  pk = dec;
  const peakOffset = pk - base;             // samples from the bit edge to the decision instant of a bit
  const cur = (k) => { const i = pk + k * spu; return i >= 0 && i < N ? pr.p[i] : 0; };
  const K = 20, pre = [], post = []; for (let k = 1; k <= K; k++) { pre.push(cur(-k)); post.push(cur(k)); }
  const main = cur(0), isi = pre.concat(post).reduce((a, v) => a + Math.abs(v), 0);
  const nb = bits.length, per = nb * spu, wf = new Float64Array(per);
  for (let b = 0; b < nb; b++) {
    const lvl = ((bits[b] ? 1 : 0) - 0.5) * swing;
    for (let i = 0; i < N; i++) { const idx = ((((i - base) + b * spu) % per) + per) % per; wf[idx] += lvl * pr.p[i]; }
  }
  const at = (n) => wf[((n % per) + per) % per];
  const traces = []; for (let b = 0; b < nb; b++) { const t0 = b * spu + peakOffset - spu, tr = new Array(2 * spu); for (let j = 0; j < 2 * spu; j++) tr[j] = at(t0 + j); traces.push(tr); }
  // decision-phase scan over two UI around the chosen instant (phase j - spu samples): the ones' minimum and the zeros' maximum over all bits
  const S2 = 2 * spu, one = new Array(S2).fill(Infinity), zero = new Array(S2).fill(-Infinity);
  for (let b = 0; b < nb; b++) for (let j = 0; j < S2; j++) { const v = at(b * spu + peakOffset + j - spu); if (bits[b]) one[j] = Math.min(one[j], v); else zero[j] = Math.max(zero[j], v); }
  let bestH = -Infinity; for (let j = spu / 2; j < spu + spu / 2; j++) bestH = Math.max(bestH, one[j] - zero[j]);
  const isOpen = (j) => one[j] > 0 && zero[j] < 0 && one[j] - zero[j] >= 0.5 * bestH;   // width = the run of phases around the decision instant where the eye is at least half its best height
  let l = spu, r = spu; if (isOpen(spu)) { while (l > 0 && isOpen(l - 1)) l--; while (r < S2 - 1 && isOpen(r + 1)) r++; }
  const runLen = isOpen(spu) ? r - l + 1 : 0, best = isOpen(spu) ? Math.round((l + r) / 2) : spu;
  return { ui, spu, traces, one, zero, heightFrac: Math.max(0, bestH) / swing, widthFrac: Math.min(1, runLen / spu), bestPhase: (best - spu) / spu,
    cursors: { main, pre, post }, isi, peakDistortionHeight: (main - isi), delay: pr.delay, warnings: pr.warnings, pulse: pr, swing, bits: nb };
}

/** A lossy line channel as a one-sided response (no Touchstone file needed): H(f) = exp(−(a √f_GHz + b f_GHz) L_in /8.686 − jβ L), a in dB/in/√GHz, b in dB/in/GHz; propagation delay `delay` (s). */
export function lossyLineChannel({ aSkin = 0.1, bDiel = 0.1, lengthIn = 10, delay = 1.4e-9, fmax = 40e9, points = 400 }) {
  const freqs = Array.from({ length: points }, (_, i) => ((i + 1) * fmax) / points);
  const h = freqs.map((f) => { const g = f / 1e9, aDb = (aSkin * Math.sqrt(g) + bDiel * g) * lengthIn; return polar(10 ** (-aDb / 20), -2 * Math.PI * f * delay); });
  return { freqs, h };
}
/** A channel from a network's S21 entry. */
export const channelFromNetwork = (net, i = 1, j = 0) => ({ freqs: net.freqs.slice(), h: net.s.map((m) => m[i][j]) });
/** A single-pole low-pass channel, H = 1/(1 + jωτ) — for the tests (step response 1 − e^{−t/τ}). */
export const rcChannel = (tau, fmax, points = 800) => { const freqs = Array.from({ length: points }, (_, i) => ((i + 1) * fmax) / points); return { freqs, h: freqs.map((f) => { const w = 2 * Math.PI * f * tau, d = 1 + w * w; return C(1 / d, -w / d); }) }; };
