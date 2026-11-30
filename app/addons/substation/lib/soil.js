/* SPDX-License-Identifier: Apache-2.0 */
/**
 * soil.js — layered soil from Wenner readings (0.12 EC.13.2; DOM-free, 64-bit).
 *   Wenner four-pin reading: rho_a = 2 pi a R (a = pin spacing in m, R = measured V/I in ohm; exact for uniform soil; any earthing text, e.g. IEEE Std 81 method).
 *   Two layers (top layer rho1 and thickness h over an infinitely deep rho2), Wenner array, image series (Sunde; the form printed in IEEE Std 80 and in
 *   earthing texts such as Sunde "Earth Conduction Effects in Transmission Systems"):
 *       rho_a(a) = rho1 [ 1 + 4 sum_{n>=1} k^n ( 1/sqrt(1 + (2 n h / a)^2) - 1/sqrt(4 + (2 n h / a)^2) ) ],     k = (rho2 - rho1)/(rho2 + rho1).
 *   Fit: least squares on the log of the apparent resistivity (coarse grid, then a Nelder-Mead polish) over rho1, rho2 and h. A one-layer answer is
 *   reported when two layers do not fit better by the stated margin. Not read in the standard itself (the series is the same in the textbooks I
 *   could reach); the test checks limits (a small against h gives rho1, a large gives rho2), k = 0, and that a fit recovers a made-up soil.
 */
export const wennerRho = (a, R) => 2 * Math.PI * a * R;
export function twoLayer(a, rho1, rho2, h, terms = 400) {
  const k = (rho2 - rho1) / (rho2 + rho1);
  if (k === 0) return rho1;
  let s = 0, kn = 1;
  for (let n = 1; n <= terms; n++) {
    kn *= k; const x = (2 * n * h) / a, term = kn * (1 / Math.sqrt(1 + x * x) - 1 / Math.sqrt(4 + x * x));
    s += term; if (Math.abs(term) < 1e-16 * Math.abs(s) && n > 3) break;
  }
  return rho1 * (1 + 4 * s);
}
function nelder(f, x0, step, iters = 400) {
  const n = x0.length, pts = [x0.slice()]; for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step[i]; pts.push(p); }
  let vals = pts.map(f);
  for (let it = 0; it < iters; it++) {
    const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]); const P = idx.map((i) => pts[i]), V = idx.map((i) => vals[i]);
    for (let i = 0; i <= n; i++) { pts[i] = P[i]; vals[i] = V[i]; }
    if (Math.abs(vals[n] - vals[0]) < 1e-14) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += pts[i][j] / n;
    const mk = (t) => c.map((v, j) => v + t * (pts[n][j] - v)); const xr = mk(-1), fr = f(xr);
    if (fr < vals[0]) { const xe = mk(-2), fe = f(xe); if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; } }
    else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
    else { const xc = mk(fr < vals[n] ? -0.5 : 0.5), fc = f(xc); if (fc < Math.min(fr, vals[n])) { pts[n] = xc; vals[n] = fc; } else for (let i = 1; i <= n; i++) { pts[i] = pts[0].map((v, j) => v + 0.5 * (pts[i][j] - v)); vals[i] = f(pts[i]); } }
  }
  const b = vals.indexOf(Math.min(...vals)); return { x: pts[b], f: vals[b] };
}
/** readings: [{ a (m), rho (ohm m) }] or [{ a, R }]. → { ok, layers: 1 | 2, rho1, rho2, h, k, rms (relative, of the chosen model), rms1, rms2, rhoMean, residuals: [{ a, measured, model }] } */
export function fit(readings, { margin = 0.9 } = {}) {
  const pts = readings.map((r) => ({ a: Number(r.a), rho: r.rho !== undefined && r.rho !== '' ? Number(r.rho) : wennerRho(Number(r.a), Number(r.R)) })).filter((p) => p.a > 0 && p.rho > 0);
  if (pts.length < 3) return { ok: false, bad: ['readings'] };
  pts.sort((p, q) => p.a - q.a);
  const lg = (x) => Math.log(x), meanLog = Math.exp(pts.reduce((s, p) => s + lg(p.rho), 0) / pts.length);
  const rms1 = Math.sqrt(pts.reduce((s, p) => s + (lg(p.rho) - lg(meanLog)) ** 2, 0) / pts.length);
  const cost = (v) => { const [l1, l2, lh] = v; if (Math.abs(l1) > 14 || Math.abs(l2) > 14 || lh < -6 || lh > 7) return 1e9; const r1 = Math.exp(l1), r2 = Math.exp(l2), h = Math.exp(lh); let s = 0; for (const p of pts) s += (lg(twoLayer(p.a, r1, r2, h)) - lg(p.rho)) ** 2; return Math.sqrt(s / pts.length); };
  let best = { f: Infinity, x: null };
  const rLo = Math.min(...pts.map((p) => p.rho)), rHi = Math.max(...pts.map((p) => p.rho)), aMax = pts[pts.length - 1].a, aMin = pts[0].a;
  for (const r1 of [rLo, pts[0].rho, Math.sqrt(rLo * rHi), rHi]) for (const r2 of [rLo / 3, rLo, Math.sqrt(rLo * rHi), rHi, rHi * 3]) for (const h of [aMin / 3, aMin, Math.sqrt(aMin * aMax), aMax, aMax * 3]) { const v = [lg(r1), lg(r2), lg(h)], c = cost(v); if (c < best.f) best = { f: c, x: v }; }
  const polished = nelder(cost, best.x, [0.3, 0.3, 0.3]), nm = nelder(cost, polished.x, [0.05, 0.05, 0.05]);
  const [l1, l2, lh] = nm.x, rho1 = Math.exp(l1), rho2 = Math.exp(l2), h = Math.exp(lh), rms2 = nm.f;
  const two = rms2 < margin * rms1 && Math.abs(rho2 / rho1 - 1) > 0.02;
  const model = (a) => (two ? twoLayer(a, rho1, rho2, h) : meanLog);
  return { ok: true, layers: two ? 2 : 1, rho1: two ? rho1 : meanLog, rho2: two ? rho2 : meanLog, h: two ? h : null, k: two ? (rho2 - rho1) / (rho2 + rho1) : 0, rms: two ? rms2 : rms1, rms1, rms2, rhoMean: meanLog,
    residuals: pts.map((p) => ({ a: p.a, measured: p.rho, model: model(p.a) })), n: pts.length };
}
/** A first single value for the earthing grid: the model's apparent resistivity at a spacing equal to the grid's equivalent radius sqrt(A/pi) (a first
 *  estimate, marked: the standard's two-layer grid method is not implemented). */
export function effective(f, area) { return f.layers === 2 ? twoLayer(Math.sqrt(area / Math.PI), f.rho1, f.rho2, f.h) : f.rho1; }
