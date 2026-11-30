/* SPDX-License-Identifier: Apache-2.0 */
/**
 * genset.js — generator data sheet for a three-phase synchronous machine, and comparison of a measured curve with a calculated one (0.12 EC.9.2).
 * DOM-free, 64-bit. Per-phase equivalent circuit E = V + (Ra + j Xs) I with the cylindrical-rotor (non-salient) model; salient-pole machines need the
 * two-axis model, which this sheet does not have (stated in the panel).
 * Sources: the per-phase circuit, voltage regulation and the load angle are textbook (Chapman, Electric Machinery Fundamentals, ch. 5; Fitzgerald, Kingsley
 * & Umans, Electric Machinery, ch. 5). Xs from the open-circuit and short-circuit tests: Zs = Voc(phase) / Isc at the same field current, Xs = sqrt(Zs^2 - Ra^2).
 * Steady-state power limit: P = 3 (V E cos(theta - delta) - V^2 cos(theta)) / |Zs| for Zs = |Zs| at angle theta, largest at delta = theta; with Ra = 0, 3 V E / Xs at 90 degrees.
 */
const C = (re, im = 0) => ({ re, im }), cadd = (a, b) => C(a.re + b.re, a.im + b.im), cmul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re), cabs = (a) => Math.hypot(a.re, a.im), carg = (a) => Math.atan2(a.im, a.re);

/** Synchronous speed in rpm for a frequency and a pole count. */
export const syncRpm = (f, poles) => 120 * f / poles;
/** Xs from the open and short circuit tests (per phase). */
export function xsFromTests({ vocPhase, isc, ra = 0 }) { const zs = vocPhase / isc; return { zs, xs: zs > ra ? Math.sqrt(zs * zs - ra * ra) : 0 }; }

/**
 * Operating point. in: { s (VA rated), vl (line V rated), f, poles, wye (true: Y), ra, xs (ohm per phase), load (fraction of rated current), pf, leading,
 *   vt (terminal line volts; default rated), pfw (friction + windage W), pcore (W), pfield (field copper W), pstray (fraction of output, default 0.005) }
 */
export function operate(o) {
  const vphase = (o.wye ? 1 / Math.sqrt(3) : 1) * (o.vt ?? o.vl), iRated = o.s / (3 * (o.wye ? o.vl / Math.sqrt(3) : o.vl)), I = o.load * iRated;
  const phi = Math.acos(Math.min(1, Math.max(0, o.pf))) * (o.leading ? 1 : -1), Iph = C(I * Math.cos(phi), I * Math.sin(phi)), V = C(vphase, 0);
  const Zs = C(o.ra, o.xs), E = cadd(V, cmul(Zs, Iph)), Eabs = cabs(E), delta = carg(E);
  const Pout = 3 * vphase * I * o.pf, Pcu = 3 * I * I * o.ra, Pstray = (o.pstray ?? 0.005) * Pout, losses = Pcu + (o.pfw ?? 0) + (o.pcore ?? 0) + (o.pfield ?? 0) + Pstray, Pin = Pout + losses;
  const nsync = syncRpm(o.f, o.poles), tq = Pin / (2 * Math.PI * nsync / 60);
  const ocLine = Eabs * (o.wye ? Math.sqrt(3) : 1);   // open-circuit line voltage at this field
  const zm = Math.hypot(o.ra, o.xs), Pmax = 3 * (vphase * Eabs - vphase * vphase * o.ra / zm) / zm;   // at delta = angle of Zs; with Ra = 0 this is 3 V E / Xs
  return { iRated, I, vphase, Eabs, delta, deltaDeg: delta * 180 / Math.PI, regulation: (Eabs - vphase) / vphase, ocLine, Pout, Pcu, Pstray, losses, Pin, eff: Pout / Pin, nsync, torque: tq, Pmax, isc: Eabs / Math.hypot(o.ra, o.xs), Qout: 3 * vphase * I * Math.sin(Math.abs(phi)) * (o.leading ? -1 : 1) };
}
/** External characteristic: terminal phase voltage against load current at a fixed E (field fixed) and power factor, solved from E = V + Z I with V real: a quadratic in V. */
export function externalCurve(o, Eabs, points = 25) {
  const out = [], iRated = operate({ ...o, load: 1 }).iRated, phi = Math.acos(o.pf) * (o.leading ? 1 : -1);
  for (let k = 0; k < points; k++) {
    const I = iRated * 1.5 * k / (points - 1), a = o.ra * Math.cos(phi) - o.xs * Math.sin(phi), b = o.ra * Math.sin(phi) + o.xs * Math.cos(phi);   // Z I = I (a + j b) in the V axis
    // |E|^2 = (V + I a)^2 + (I b)^2
    const disc = Eabs * Eabs - (I * b) ** 2; out.push([I / iRated, disc > 0 ? Math.max(0, Math.sqrt(disc) - I * a) : 0]);
  }
  return out;
}

/** Linear interpolation of the table (x ascending) at x; null outside the range. */
export function interp(tab, x) {
  if (!tab.length || x < tab[0][0] || x > tab[tab.length - 1][0]) return null;
  let lo = 0, hi = tab.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m][0] <= x) lo = m; else hi = m; }
  const [x0, y0] = tab[lo], [x1, y1] = tab[hi]; return x1 === x0 ? y0 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}
/** Text of "x, y" lines to a sorted table. */
export function parsePairs(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[#\/]/.test(l)).map((l) => l.split(/[,;\t ]+/).map((v) => parseFloat(v.replace(',', '.')))).filter((r) => r.length >= 2 && Number.isFinite(r[0]) && Number.isFinite(r[1])).map((r) => [r[0], r[1]]).sort((a, b) => a[0] - b[0]);
}
/** Compare a measured curve with a calculated one at the measured x values (the calculated curve interpolated, optionally on a log x axis). Differences are in the unit of y (use dB columns for dB). */
export function compare(measured, model, { tol = 3, logx = false } = {}) {
  const tm = logx ? model.map(([x, y]) => [Math.log10(x), y]) : model, d = [];
  for (const [x, y] of measured) { const m = interp(tm, logx ? Math.log10(x) : x); if (m !== null) d.push({ x, meas: y, calc: m, diff: m - y }); }
  const n = d.length; if (!n) return { n: 0, points: [] };
  const mean = d.reduce((s, p) => s + p.diff, 0) / n, rms = Math.sqrt(d.reduce((s, p) => s + p.diff * p.diff, 0) / n), max = Math.max(...d.map((p) => Math.abs(p.diff)));
  const mm = d.reduce((s, p) => s + p.meas, 0) / n, mc = d.reduce((s, p) => s + p.calc, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (const p of d) { sxy += (p.meas - mm) * (p.calc - mc); sxx += (p.meas - mm) ** 2; syy += (p.calc - mc) ** 2; }
  return { n, bias: mean, rms, max, corr: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null, within: d.filter((p) => Math.abs(p.diff) <= tol).length / n, points: d };
}
