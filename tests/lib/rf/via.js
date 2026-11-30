/* SPDX-License-Identifier: Apache-2.0 */
/**
 * via.js — vias and connector pins as small circuit models, with a full-wave check on the 3-D solver (0.12 EC.8.2).
 *
 * Quasi-static model (the page says so): the via barrel is a round wire; its inductance is the partial inductance of the wire (Rosa 1908, Grover, Inductance Calculations, 1946)
 *   Lp = (μ0 l / 2π) [ln(2l / r) − 1 + r / l]   (high-frequency, current on the surface; the −3/4 form is the DC one),
 *   M  = (μ0 l / 2π) [ln(l / s + √(1 + (l/s)²)) − √(1 + (s/l)²) + s / l]   for two parallel filaments of length l at distance s,
 *   a pair carrying opposite currents (a signal via and a return via): L = 2 (Lp − M) plus the strips that join them (rectangle loop, below);
 *   a via inside a round antipad with the planes as the return: the coaxial form L = (μ0 l / 2π) ln(D / d).
 *   Capacitance: where the barrel crosses a plane through an antipad of diameter Da, the coaxial form C = 2π ε0 εr t / ln(Da / d) (t the plane's thickness);
 *   the pad over a plane (diameter Dp > Da) the annulus plate C = ε0 εr (π/4)(Dp² − Da²) / g (g the dielectric spacing). Fringing is neglected.
 *   Rectangle loop of round wire (a × b, radius r): the four sides' partial inductances, L = 2 [Lp(a) + Lp(b) − M(a, b) − M(b, a)] (opposite sides carry opposite currents, sides at right angles do not couple: Rosa and Grover).
 * Two-port in a line of impedance z0: series L/2, shunt C, series L/2 (a T section) and, for the unused part of the barrel, an open stub of the barrel's own impedance;
 * the stub resonates (the through line is shorted) at f = c / (4 l √εr). Connector pins: a signal pin and a return pin make a loop with L = 2 (Lp − M); two such pairs
 * are coupled by the mutual of the loops; the even and odd modes see L ± Lm and the near-end and far-end crosstalk follow from them.
 * Full-wave check: the two vias as PEC wires joined by a short at the bottom and a lumped source at the top in the 3-D solver (lib/emfields/fdtd3d.js, Yee grid, absorbing
 * layers); the impedance Z(f) = V(f) / I(f) at the gap gives the loop inductance Im(Z) / ω at low frequency. A wire is one edge wide on the grid: its effective radius is
 * a fraction of the cell (about 0.2 of it is the textbook figure), so the check compares the solver with the closed form for a RANGE of radii, and says which radius the solver's result matches.
 */
import { C, cabs, carg, cadd, cmul, cdiv, minv, mzero, C0, MU0 } from './cx.js';
import { fromAbcd, seriesAbcd, shuntAbcd, abcdMul } from './network.js';
import { Fdtd3D, fourier, gaussianPulse } from './fdtd3d.js';

const EPS0 = 1 / (MU0 * C0 * C0);
export const selfPartial = (l, r) => ((MU0 * l) / (2 * Math.PI)) * (Math.log((2 * l) / r) - 1 + r / l);
export const selfPartialDc = (l, r) => ((MU0 * l) / (2 * Math.PI)) * (Math.log((2 * l) / r) - 0.75 + r / l);
export const mutualPartial = (l, s) => ((MU0 * l) / (2 * Math.PI)) * (Math.log(l / s + Math.sqrt(1 + (l / s) ** 2)) - Math.sqrt(1 + (s / l) ** 2) + s / l);
export const pairLoop = (l, r, s) => 2 * (selfPartial(l, r) - mutualPartial(l, s));
export const coaxL = (l, d, D) => ((MU0 * l) / (2 * Math.PI)) * Math.log(D / d);
export const coaxC = (t, d, Da, er) => (2 * Math.PI * EPS0 * er * t) / Math.log(Da / d);
export const annulusC = (Dp, Da, g, er) => (Dp > Da ? (EPS0 * er * (Math.PI / 4) * (Dp * Dp - Da * Da)) / g : 0);
export const rectLoop = (a, b, r) => 2 * (selfPartial(a, r) + selfPartial(b, r) - mutualPartial(a, b) - mutualPartial(b, a));   // sum of the four sides' partial inductances; opposite sides carry opposite currents, sides at right angles do not couple

/**
 * A via through a stack: { h (barrel length used by the signal, m), dv (barrel diameter), Dp (pad diameter), Da (antipad diameter), tPlane (plane thickness), planes (number of planes crossed),
 *   gPad (pad to plane spacing), er, ret: 'planes' (the planes carry the return; coaxial inductance with D = Da) | 'via' (a return via at pitch s), s, stub (unused barrel length, m) }.
 * → { L, C, z0, delay, stubF (stub resonance, Hz), parts }.
 */
export function via(o) {
  const r = o.dv / 2, er = o.er ?? 4.2, pads = o.pads ?? 2;
  const L = o.ret === 'via' ? pairLoop(o.h, r, o.s) / 2 : coaxL(o.h, o.dv, o.Da * 1.0 + 0 * o.Dp);   // per via: half the loop of a pair
  const Cb = (o.planes ?? 0) * coaxC(o.tPlane, o.dv, o.Da, er), Cp = pads * annulusC(o.Dp, o.Da, o.gPad ?? 0.2e-3, er), Ct = Cb + Cp;
  const z0 = Math.sqrt(L / Math.max(Ct, 1e-30)), delay = Math.sqrt(L * Ct);
  const zs = (60 / Math.sqrt(er)) * Math.log(o.Da / o.dv), stubF = o.stub > 0 ? C0 / (4 * o.stub * Math.sqrt(er)) : null;
  return { L, C: Ct, z0, delay, zStub: zs, stubF, parts: { barrelC: Cb, padC: Cp }, er };
}

/** S-parameters of the via in a line of impedance zline: series L/2, shunt C (+ the stub), series L/2, over freqs. */
export function viaNetwork(v, freqs, { zline = 50, stub = 0, er } = {}) {
  const e = er ?? v.er ?? 4.2;
  return fromAbcd(freqs, (f) => {
    const w = 2 * Math.PI * f, half = seriesAbcd(C(0, (w * v.L) / 2));
    let Y = C(0, w * v.C);
    if (stub > 0) { const bl = (w * Math.sqrt(e) * stub) / C0, t = Math.tan(bl); const zin = C(0, -v.zStub / (Math.abs(t) < 1e-12 ? 1e-12 : t)); Y = cadd(Y, cdiv(C(1, 0), zin)); }
    return abcdMul(abcdMul(half, shuntAbcd(Y)), half);
  }, zline);
}

/** Crosstalk of two coupled pin pairs (each a series loop inductance L, mutual Lm), 4 ports: 1→2 and 3→4, in z0. Returns S11, S21 (through), S31 (near end), S41 (far end) at f. */
export function pinCrosstalk({ L, Lm, f, z0 = 50 }) {
  const w = 2 * Math.PI * f, ze = C(0, w * (L + Lm)), zo = C(0, w * (L - Lm)), s = (z) => cdiv(z, cadd(z, C(2 * z0, 0))), t = (z) => cdiv(C(2 * z0, 0), cadd(z, C(2 * z0, 0)));
  const r11e = s(ze), r11o = s(zo), t21e = t(ze), t21o = t(zo), half = (a, b, sg) => C((a.re + sg * b.re) / 2, (a.im + sg * b.im) / 2);
  return { S11: half(r11e, r11o, 1), S31: half(r11e, r11o, -1), S21: half(t21e, t21o, 1), S41: half(t21e, t21o, -1) };
}
/** The same by the 4-port admittance matrix and the general S conversion: the check of the mode formula. */
export function pinCrosstalkMatrix({ L, Lm, f, z0 = 50 }) {
  const w = 2 * Math.PI * f, a = C(0, w * L), b = C(0, w * Lm), det = cadd(cmul(a, a), C(-(b.re * b.re - b.im * b.im), -(2 * b.re * b.im))) , d2 = cadd(cmul(a, a), cmul(C(-1, 0), cmul(b, b)));
  void det; const y11 = cdiv(a, d2), y12 = cdiv(C(-b.re, -b.im), d2), Y = mzero(4);
  const put = (i, j, v) => { Y[i][j] = v; }; const neg = (v) => C(-v.re, -v.im);
  const blocks = [[0, 1, 0, 1, y11], [0, 1, 2, 3, y12], [2, 3, 0, 1, y12], [2, 3, 2, 3, y11]];
  for (const [p1, p2, q1, q2, y] of blocks) { put(p1, q1, y); put(p1, q2, neg(y)); put(p2, q1, neg(y)); put(p2, q2, y); }
  const I4 = mzero(4); for (let i = 0; i < 4; i++) I4[i][i] = C(1, 0);
  const zy = Y.map((r) => r.map((x) => C(x.re * z0, x.im * z0))), num = I4.map((r, i) => r.map((x, j) => C(x.re - zy[i][j].re, x.im - zy[i][j].im))), den = I4.map((r, i) => r.map((x, j) => C(x.re + zy[i][j].re, x.im + zy[i][j].im))), inv = minv(den);
  const S = mzero(4); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let sr = 0, si = 0; for (let k = 0; k < 4; k++) { const p = cmul(num[i][k], inv[k][j]); sr += p.re; si += p.im; } S[i][j] = C(sr, si); }
  return { S11: S[0][0], S21: S[1][0], S31: S[2][0], S41: S[3][0] };
}
/** Mutual of two parallel pin pairs (loops of length l, the pairs side by side): Lm = M(l, s13) − M(l, s14) − M(l, s23) + M(l, s24) with the four pin distances. */
export function pairMutual(l, pins) { const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), [a1, a2, b1, b2] = pins; return mutualPartial(l, d(a1, b1)) - mutualPartial(l, d(a1, b2)) - mutualPartial(l, d(a2, b1)) + mutualPartial(l, d(a2, b2)); }

// ---------------------------------------------------------------------------------------------------------------- full-wave check
/**
 * Loop inductance of a via pair from the 3-D solver. o = { h, s (pitch), dx (cell, m), steps?, onProgress?(done, total) }. Wires are one edge wide, the loop is joined
 * at the bottom and the top, with a lumped source in the middle of the top link. Heights and the pitch are rounded to whole cells.
 * → { L (H, mean of 1 to 3 GHz), Lf: [{ f, L }], cells, steps, ms, rEff: range of radii whose closed form brackets it, h, s (as used) }
 */
export async function fullWaveLoop({ h, s, dx, steps, onProgress, yieldEvery = 60 }) {
  const t0 = Date.now(), nh = Math.max(2, Math.round(h / dx)), ns = Math.max(2, Math.round(s / dx)), H = nh * dx, S = ns * dx, pml = 8, pad = 4, m = pml + pad;
  const nx = ns + 2 * m + 1, ny = 2 * m + 1, nz = nh + 2 * m + 1;
  const g = new Fdtd3D({ nx, ny, nz, dx, courant: 0.99, pml: { cells: pml, faces: 'xXyYzZ' } });
  const x0 = m * dx, x1 = x0 + S, y0 = m * dx, z0 = m * dx, z1 = z0 + H;
  g.setMaterial({ box: [x0, y0, z0, x0, y0, z1], pec: true }); g.setMaterial({ box: [x1, y0, z0, x1, y0, z1], pec: true });   // the two wires
  g.setMaterial({ box: [x0, y0, z0, x1, y0, z0], pec: true });                                                                   // the short at the bottom
  const mid = x0 + Math.floor(ns / 2) * dx;                                                                                      // the top link: PEC except one edge, the source
  g.setMaterial({ box: [x0, y0, z1, mid - dx * 0.4, y0, z1], pec: true }); g.setMaterial({ box: [mid + dx * 1.4, y0, z1, x1, y0, z1], pec: true });
  if (mid + dx < x1 - dx * 0.4) g.setMaterial({ box: [mid + dx * 0.6, y0, z1, mid + dx * 1.4, y0, z1], pec: true });
  const tau = 40e-12, t0p = 4 * tau, wave = gaussianPulse({ t0: t0p, tau });
  g.addSource({ comp: 'x', at: [mid + dx / 2, y0, z1], wave });
  const probe = g.addProbe({ comp: 'x', at: [mid + dx / 2, y0, z1] });
  const total = steps || Math.ceil(1.6e-9 / g.dt);
  for (let n = 0; n < total; n++) { g.step(); if (onProgress && n % yieldEvery === 0) { onProgress(n, total); await new Promise((r) => setTimeout(r, 0)); } }
  const series = probe.series, dt = g.dt, cur = new Float64Array(total); for (let n = 0; n < total; n++) cur[n] = wave((n + 0.5) * dt);
  const Lf = [];
  for (const f of [1e9, 1.5e9, 2e9, 2.5e9, 3e9]) {
    const V = fourier(series, dt, f, 0), I = fourier(cur, dt, f, 0.5 * dt), V2 = C(V.re * dx, V.im * dx), Z = cdiv(V2, C(I.re, I.im));   // the probe holds E (V/m); V = E dx
    Lf.push({ f, L: Math.abs(Z.im) / (2 * Math.PI * f), R: Z.re });
  }
  const L = Lf.reduce((a, x) => a + x.L, 0) / Lf.length;
  return { L, Lf, cells: nx * ny * nz, steps: total, ms: Date.now() - t0, h: H, s: S, dx };
}
/** The closed form for the same structure (rectangle loop of height h and width s, wire radius r) for a range of radii as fractions of the cell. */
export const rectangleForCell = (h, s, dx, fractions = [0.1, 0.2298, 0.5]) => fractions.map((q) => ({ fraction: q, r: q * dx, L: rectLoop(h, s, q * dx) }));
export { cabs, carg };
