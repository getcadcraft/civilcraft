/* SPDX-License-Identifier: Apache-2.0 */
/**
 * transients.js — electromagnetic transients for the Grid study add-on (0.12 EC.11.2; DOM-free, 64-bit).
 * Two small, honest models, each checked against its closed form in bin/test-gridstudy2.mjs:
 *   rlc(...)        a series R-L-C branch driven by a DC step or a sine source, integrated by RK4. Covers closing a breaker onto a capacitor bank or a
 *                   cable (the switching surge), the pre-charge or short-circuit discharge of a DC link capacitor, ringing of a filter.
 *                   Closed form (any circuit text, e.g. Nilsson & Riedel "Electric Circuits", step response of the series RLC):
 *                   alpha = R/(2L), w0 = 1/sqrt(LC); under-damped (alpha < w0) vC = V[1 - e^(-a t)(cos wd t + (a/wd) sin wd t)], wd = sqrt(w0^2 - a^2);
 *                   critical vC = V[1 - (1 + a t) e^(-a t)]; over-damped vC = V[1 - (s2 e^(s1 t) - s1 e^(s2 t))/(s2 - s1)], s = -a +- sqrt(a^2 - w0^2).
 *                   Peak of the under-damped step: V (1 + e^(-pi a / wd)).
 *   lineSurge(...)  a lossless line of surge impedance Z0 and travel time tau between a source (with its impedance Zs) and a load ZL, by the reflection
 *                   lattice (Bewley, Bergeron): reflection factors Gs = (Zs - Z0)/(Zs + Z0), GL = (ZL - Z0)/(ZL + Z0); first wave V Z0/(Z0 + Zs).
 *                   After k arrivals the far end has V1 (1 + GL) sum_{j<k} (Gs GL)^j. Ends at V ZL/(ZL + Zs). A model of one line: no corona, no skin
 *                   effect, no frequency-dependent loss, no three-phase coupling.
 */
export function rlcClosed({ R, L, C, V = 1, v0 = 0 }, t) {
  const a = R / (2 * L), w0 = 1 / Math.sqrt(L * C), dV = V - v0;
  if (t <= 0) return { v: v0, i: 0 };
  if (a < w0) { const wd = Math.sqrt(w0 * w0 - a * a), e = Math.exp(-a * t), c = Math.cos(wd * t), s = Math.sin(wd * t); return { v: V - dV * e * (c + a / wd * s), i: dV / (wd * L) * e * s }; }
  if (a === w0) { const e = Math.exp(-a * t); return { v: V - dV * (1 + a * t) * e, i: dV / L * t * e }; }
  const r = Math.sqrt(a * a - w0 * w0), s1 = -a + r, s2 = -a - r, e1 = Math.exp(s1 * t), e2 = Math.exp(s2 * t);
  return { v: V - dV * (s2 * e1 - s1 * e2) / (s2 - s1), i: dV / (L * (s1 - s2)) * (e1 - e2) };
}
/** → { ok, t[], i[], v[] (capacitor), vPeak, iPeak, ratio (vPeak / V for a step), alpha, w0, wd, damping: 'under' | 'critical' | 'over' } */
export function rlc(p) {
  const { R, L, C } = p;
  if (!(R >= 0 && L > 0 && C > 0)) return { ok: false, bad: ['R', 'L', 'C'].filter((k) => !(k === 'R' ? p.R >= 0 : p[k] > 0)) };
  const V = p.V ?? 1, v0 = p.v0 ?? 0, i0 = p.i0 ?? 0, sine = p.freq > 0, w = 2 * Math.PI * (p.freq || 0), ph = (p.phase || 0) * Math.PI / 180;
  const alpha = R / (2 * L), w0 = 1 / Math.sqrt(L * C), wd = alpha < w0 ? Math.sqrt(w0 * w0 - alpha * alpha) : 0;
  const tEnd = p.tEnd || 10 / Math.max(alpha, w0 / 4), fast = Math.max(w0, w, 1e-9), dt = p.dt || Math.min(tEnd / 20000, 2 * Math.PI / fast / 60);
  const n = Math.min(400000, Math.ceil(tEnd / dt)), h = tEnd / n;
  const src = (t) => (sine ? V * Math.sin(w * t + ph) : V);
  const f = (t, i, v) => [(src(t) - R * i - v) / L, i / C];
  let i = i0, v = v0, t = 0, vPeak = Math.abs(v), iPeak = Math.abs(i);
  const T = [0], I = [i], VC = [v], keep = Math.max(1, Math.floor(n / 2000));
  for (let k = 1; k <= n; k++) {
    const k1 = f(t, i, v), k2 = f(t + h / 2, i + h / 2 * k1[0], v + h / 2 * k1[1]), k3 = f(t + h / 2, i + h / 2 * k2[0], v + h / 2 * k2[1]), k4 = f(t + h, i + h * k3[0], v + h * k3[1]);
    i += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); v += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); t = k * h;
    if (Math.abs(v) > vPeak) vPeak = Math.abs(v); if (Math.abs(i) > iPeak) iPeak = Math.abs(i);
    if (k % keep === 0 || k === n) { T.push(t); I.push(i); VC.push(v); }
  }
  return { ok: true, t: T, i: I, v: VC, vPeak, iPeak, ratio: V ? vPeak / Math.abs(V) : 0, alpha, w0, wd, damping: alpha < w0 ? 'under' : alpha === w0 ? 'critical' : 'over', steps: n };
}
/** Series R-L-C seen from a DC link: pre-charge ('precharge'), or the capacitor (charged to V) discharging into a short ('short'). */
export function dcLink({ mode = 'precharge', V, R, L, C, tEnd }) {
  return mode === 'short' ? rlc({ R, L, C, V: 0, v0: V, tEnd }) : rlc({ R, L, C, V, tEnd });
}
export function lineSurge({ Z0, tau, Zs, ZL, V = 1, arrivals = 40 }) {
  if (!(Z0 > 0 && tau > 0 && Zs >= 0 && ZL >= 0)) return { ok: false, bad: ['Z0', 'tau', 'Zs', 'ZL'].filter((k) => !({ Z0, tau, Zs, ZL }[k] > (k === 'Zs' || k === 'ZL' ? -1e-300 : 0))) };
  const Gs = (Zs - Z0) / (Zs + Z0), GL = (ZL - Z0) / (ZL + Z0), V1 = V * Z0 / (Z0 + Zs), loop = Gs * GL;
  const rows = [], final = V * ZL / (ZL + Zs);
  let sum = 0, term = 1, vSend = V1, peakFar = 0, peakSend = V1;
  for (let k = 1; k <= arrivals; k++) {
    sum += term; term *= loop;
    const far = V1 * (1 + GL) * sum;
    rows.push({ t: (2 * k - 1) * tau, far, send: vSend });
    peakFar = Math.max(peakFar, Math.abs(far));
    // the sending end steps at 2k tau by the wave that came back: V1 GL (1 + Gs) (Gs GL)^(k-1)
    vSend += V1 * GL * (1 + Gs) * Math.pow(loop, k - 1); peakSend = Math.max(peakSend, Math.abs(vSend));
  }
  return { ok: true, Gs, GL, V1, final, rows, peakFar, peakSend, ratio: V ? peakFar / Math.abs(V) : 0, converged: Math.abs(loop) < 1 };
}
