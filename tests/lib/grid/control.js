/* SPDX-License-Identifier: Apache-2.0 */
/**
 * control.js — controller models for the stability study (0.12 EC.11.2; DOM-free, 64-bit).
 * A loop L(s) = K e^(-s Td) / ( s^m prod (1 + s T_i) ) · (PI: (1 + 1/(Ti s)))  built from first-order lags, integrators and a dead time; with the
 * standard presets for a synchronous machine's voltage regulator (regulator lag, exciter, field winding, voltage transducer: the simplified linear
 * block diagram of Kundur, "Power System Stability and Control", ch. 8 / IEEE Std 421.5 style type-1 chain; the numbers are the person's) and for a
 * speed governor (governor lag, turbine lag, rotating mass 1/(2 H s + D) with droop R; Kundur ch. 11).
 * Frequency response by direct evaluation on a log sweep; margins by bisection on the crossings (gain margin at the -180 degree crossing, phase
 * margin at the 0 dB crossing). Closed-loop step response by RK4 on the lag chain with unity feedback (a dead time by a delay line).
 * Closed forms used by the test: L = K/(s(s+1)(s+2)) has phase crossover sqrt(2) rad/s and critical gain K = 6.
 */
const TWO_PI = 2 * Math.PI;
export function evalLoop(loop, w) {
  let re = loop.K, im = 0;   // numerator K, divided stage by stage
  const mul = (c) => { const r = re * c[0] - im * c[1], i = re * c[1] + im * c[0]; re = r; im = i; };
  const inv = (c) => { const d = c[0] * c[0] + c[1] * c[1]; mul([c[0] / d, -c[1] / d]); };
  for (let k = 0; k < (loop.integrators || 0); k++) inv([0, w]);
  for (const T of loop.lags || []) inv([1, w * T]);
  if (loop.pi) mul([1, -1 / (loop.pi * w)]);   // 1 + 1/(Ti jw) = 1 - j/(Ti w)
  if (loop.delay) { const a = -w * loop.delay; mul([Math.cos(a), Math.sin(a)]); }
  if (loop.lead) mul([1, w * loop.lead]);
  return [re, im];
}
export function bode(loop, { wMin = 1e-2, wMax = 1e3, n = 400 } = {}) {
  const out = []; let prev = null, off = 0;
  for (let i = 0; i < n; i++) {
    const w = wMin * Math.pow(wMax / wMin, i / (n - 1)), [re, im] = evalLoop(loop, w);
    let ph = Math.atan2(im, re) * 180 / Math.PI;
    if (prev !== null) { while (ph + off - prev > 180) off -= 360; while (ph + off - prev < -180) off += 360; }
    ph += off; prev = ph; out.push({ w, mag: Math.hypot(re, im), db: 20 * Math.log10(Math.hypot(re, im)), phase: ph });
  }
  return out;
}
/** → { ok, gm (linear, Infinity none), gmDb, wpc, pm (deg, null none), wgc, stable } */
export function margins(loop, opt = {}) {
  const b = bode(loop, { n: 4000, ...opt });
  let gm = Infinity, wpc = null, pm = null, wgc = null;
  const root = (f, a, c) => { let fa = f(a), fc = f(c); for (let k = 0; k < 100; k++) { const m = Math.sqrt(a * c), fm = f(m); if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else { c = m; fc = fm; } } return Math.sqrt(a * c); };
  const unwrapAt = (w) => { const lo = b[0].w, i = Math.max(0, Math.min(b.length - 1, Math.round(Math.log(w / lo) / Math.log(b[b.length - 1].w / lo) * (b.length - 1)))); const [re, im] = evalLoop(loop, w); let ph = Math.atan2(im, re) * 180 / Math.PI; while (ph - b[i].phase > 180) ph -= 360; while (ph - b[i].phase < -180) ph += 360; return ph; };
  for (let i = 1; i < b.length; i++) {
    if (wpc === null && (b[i - 1].phase + 180) * (b[i].phase + 180) < 0) { wpc = root((w) => unwrapAt(w) + 180, b[i - 1].w, b[i].w); gm = 1 / Math.hypot(...evalLoop(loop, wpc)); }
    if (wgc === null && (b[i - 1].mag - 1) * (b[i].mag - 1) < 0) { wgc = root((w) => Math.hypot(...evalLoop(loop, w)) - 1, b[i - 1].w, b[i].w); pm = unwrapAt(wgc) + 180; }
  }
  return { ok: true, gm, gmDb: Number.isFinite(gm) ? 20 * Math.log10(gm) : Infinity, wpc, pm, wgc, stable: gm > 1 && (pm === null || pm > 0) };
}
/** Closed-loop unity-feedback step. → { t[], y[], overshoot (%), settling (s, 2 %), rise (s, 10-90 %), final } */
export function step(loop, { tEnd = 10, dt = 0.001 } = {}) {
  if ((loop.integrators || 0) > 1 || loop.pi) return { ok: false, bad: ['order'] };
  const lags = loop.lags || [], m = lags.length, ni = loop.integrators || 0, n = ni + m;
  // chain: u = r - y;  x1' = K u (integrator) or (K u - x)/T … y = last state; each lag x' = (in - x)/T
  const delayN = Math.max(0, Math.round((loop.delay || 0) / dt)), buf = new Float64Array(delayN + 1);
  const x = new Float64Array(n), T = [0], Y = [0], r = 1; let bi = 0;
  const der = (xs, y_fb) => { const d = new Float64Array(n); let s = loop.K * (r - y_fb); for (let k = 0; k < ni; k++) { d[k] = s; s = xs[k]; } for (let j = 0; j < m; j++) { const idx = ni + j; d[idx] = (s - xs[idx]) / lags[j]; s = xs[idx]; } return d; };
  const steps = Math.ceil(tEnd / dt);
  for (let k = 1; k <= steps; k++) {
    const yfb = delayN ? buf[bi] : x[n - 1];
    const k1 = der(x, yfb), x2 = x.map((v, i) => v + dt / 2 * k1[i]), k2 = der(x2, yfb), x3 = x.map((v, i) => v + dt / 2 * k2[i]), k3 = der(x3, yfb), x4 = x.map((v, i) => v + dt * k3[i]), k4 = der(x4, yfb);
    for (let i = 0; i < n; i++) x[i] += dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    if (delayN) { buf[bi] = x[n - 1]; bi = (bi + 1) % buf.length; }
    if (k % Math.max(1, Math.floor(steps / 1500)) === 0) { T.push(k * dt); Y.push(x[n - 1]); }
    if (!Number.isFinite(x[n - 1]) || Math.abs(x[n - 1]) > 1e9) return { ok: true, t: T, y: Y, diverged: true, overshoot: Infinity, settling: null, rise: null, final: NaN };
  }
  const final = loop.integrators ? 1 : loop.K / (1 + loop.K), peak = Math.max(...Y);
  let settle = 0; for (let i = 0; i < Y.length; i++) if (Math.abs(Y[i] - final) > 0.02 * Math.abs(final)) settle = T[i];
  const at = (lvl) => { for (let i = 0; i < Y.length; i++) if (Y[i] >= lvl * final) return T[i]; return null; };
  const t10 = at(0.1), t90 = at(0.9);
  return { ok: true, t: T, y: Y, overshoot: Math.max(0, (peak - final) / final * 100), settling: settle >= tEnd * 0.98 ? null : settle, rise: t10 !== null && t90 !== null ? t90 - t10 : null, final, diverged: false };
}
/** Presets. Values are typical textbook sizes, the person's own replace them. */
export const PRESETS = {
  avr: () => ({ K: 10, integrators: 0, lags: [0.05, 0.5, 1.0, 0.01] }),     // K (the regulator gain), regulator 0.05 s, exciter 0.5 s, field 1.0 s, transducer 0.01 s (one gain)
  governor: (R = 0.05, H = 5, D = 1) => ({ K: 1 / R / D, integrators: 0, lags: [0.2, 0.5, 2 * H / D] }),   // 1/R governor+turbine lags with the rotating mass 1/(2Hs+D) as a lag 2H/D
};
