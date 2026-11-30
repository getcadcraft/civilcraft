/* SPDX-License-Identifier: Apache-2.0 */
/**
 * smith.js — Smith chart geometry and impedance matching (0.12 EC.8). Matching formulas are Pozar §5.1 (L networks) and §5.2 (single shunt stub);
 * where a sign is delicate the solution is built from the defining condition (Re and Im of the input admittance or impedance) and then checked by
 * computing the reflection coefficient it leaves — every solution carries that residual `check` and the tests require it below 1e-9.
 * The source / system impedance is real (Z0). Component values are for one frequency; the response over frequency is `lResponse`.
 */
import { C, cadd, csub, cmul, cdiv, cscale, cabs, carg, cinv, ONE } from './cx.js';
import { abcdMul, abcdToS, seriesAbcd, shuntAbcd } from './network.js';

export const gammaOf = (z) => cdiv(csub(z, ONE), cadd(z, ONE));            // normalised impedance z → Γ
export const zOf = (g) => cdiv(cadd(ONE, g), csub(ONE, g));
/** Circle of constant normalised resistance r: centre (r/(1+r), 0), radius 1/(1+r). Arc of constant reactance x: centre (1, 1/x), radius 1/|x|. */
export const rCircle = (r) => ({ cx: r / (1 + r), cy: 0, r: 1 / (1 + r) });
export const xCircle = (x) => ({ cx: 1, cy: 1 / x, r: 1 / Math.abs(x) });
/** Points of a constant-VSWR circle |Γ| = (S − 1)/(S + 1). */
export const vswrCircle = (s, n = 90) => { const m = (s - 1) / (s + 1); return Array.from({ length: n + 1 }, (_, i) => [m * Math.cos((2 * Math.PI * i) / n), m * Math.sin((2 * Math.PI * i) / n)]); };
/** Move a reflection coefficient towards the generator by an electrical length βl (radians): Γ(l) = Γ e^{−2jβl} (lossless). */
export const towardGenerator = (g, betaL) => cmul(g, C(Math.cos(-2 * betaL), Math.sin(-2 * betaL)));
/** The path of Γ along a lossless line of up to `betaL` radians, as n+1 points. */
export const linePath = (g, betaL, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const p = towardGenerator(g, (betaL * i) / n); return [p.re, p.im]; });

const element = (x, f, kind) => {   // reactance X (series) or susceptance B (shunt) → component
  const w = 2 * Math.PI * f;
  if (kind === 'series') return Math.abs(x) < 1e-30 ? { type: 'none' } : x > 0 ? { type: 'L', value: x / w } : { type: 'C', value: -1 / (w * x) };
  return Math.abs(x) < 1e-30 ? { type: 'none' } : x > 0 ? { type: 'C', value: x / w } : { type: 'L', value: -1 / (w * x) };
};
const elAbcd = (kind, el, f) => {
  const w = 2 * Math.PI * f;
  if (el.type === 'none') return kind === 'series' ? seriesAbcd(C(0, 0)) : shuntAbcd(C(0, 0));
  const z = el.type === 'L' ? C(0, w * el.value) : C(0, -1 / (w * el.value));
  return kind === 'series' ? seriesAbcd(z) : shuntAbcd(cinv(z));
};

/**
 * L-section matches of the load zl = RL + jXL to a real Z0, two solutions (Pozar §5.1). Layout names the order from the LOAD towards the source:
 *   'shuntFirst'  a shunt element at the load, then a series element (needs RL ≥ Z0 in the sense Re(YL) ≤ 1/Z0), condition  G/(G² + (BL + B)²) = Z0
 *   'seriesFirst' a series element at the load, then a shunt element (needs RL ≤ Z0), condition  (XL + X)² = RL (Z0 − RL)
 * Each solution: { layout, series: {X, ...component}, shunt: {B, ...component}, check = |Γ| left at the source, lowpass: whether it is a low-pass L }.
 * A load with RL = 0 cannot be matched by an L section (the real part is zero) and gives [].
 */
export function lMatch(zl, z0, f) {
  const RL = zl.re, XL = zl.im, sols = [];
  if (!(RL > 0) || !(z0 > 0)) return sols;
  const Y = cinv(zl), G = Y.re, BL = Y.im;
  const push = (layout, X, B) => {
    const ser = element(X, f, 'series'), sh = element(B, f, 'shunt');
    // verify: chain from load to source = load, then the two elements as seen from the load side
    let zin;
    if (layout === 'shuntFirst') { const y = cadd(Y, C(0, B)); zin = cadd(cinv(y), C(0, X)); } else { const zz = cadd(zl, C(0, X)); zin = cinv(cadd(cinv(zz), C(0, B))); }
    const g = cdiv(csub(zin, C(z0, 0)), cadd(zin, C(z0, 0)));
    sols.push({ layout, series: { X, ...ser }, shunt: { B, ...sh }, check: cabs(g), lowpass: false });
  };
  const disc1 = G / z0 - G * G;
  if (disc1 >= 0) for (const sgn of [1, -1]) {
    const B = -BL + sgn * Math.sqrt(disc1), y = cadd(Y, C(0, B)), zz = cinv(y);
    push('shuntFirst', -zz.im, B);
  }
  const disc2 = RL * (z0 - RL);
  if (disc2 >= 0) for (const sgn of [1, -1]) {
    const X = -XL + sgn * Math.sqrt(disc2), yy = cinv(C(RL, XL + X));
    push('seriesFirst', X, -yy.im);
  }
  for (const s of sols) {
    // low-pass: series L and shunt C (lowpass) / series C and shunt L (highpass)
    s.lowpass = (s.series.type === 'L' || s.series.type === 'none') && (s.shunt.type === 'C' || s.shunt.type === 'none');
  }
  return sols;
}
/** Return loss over frequency of an L solution designed at f0 with the load held constant: Γ(f) at the source side, the chain from the load. */
export function lResponse(sol, zl, z0, f0, freqs) {
  return freqs.map((f) => {
    const sh = elAbcd('shunt', sol.shunt, f), se = elAbcd('series', sol.series, f);
    // chain order from the source: the element nearest the source first
    const chain = sol.layout === 'shuntFirst' ? abcdMul(se, sh) : abcdMul(sh, se);
    const num = cadd(cmul(chain.A, zl), chain.B), den = cadd(cmul(chain.C, zl), chain.D), zin = cdiv(num, den);
    return cabs(cdiv(csub(zin, C(z0, 0)), cadd(zin, C(z0, 0))));
  });
}

/**
 * Single shunt stub match (Pozar §5.2): a stub in parallel at a distance d from the load on a line of Z0; open or short stub of the same Z0.
 * t = tan βd = [XL ± √(RL((Z0 − RL)² + XL²)/Z0)]/(RL − Z0)   (RL ≠ Z0),   t = −XL/(2 Z0)   (RL = Z0).
 * d and l are in wavelengths on the line. Two solutions; `check` = |Γ| left (stub susceptance cancels the line's).
 */
export function singleStub(zl, z0) {
  const RL = zl.re, XL = zl.im, out = [];
  if (!(RL > 0)) return out;
  const ts = [];
  if (Math.abs(RL - z0) < 1e-12 * z0) ts.push(-XL / (2 * z0));
  else { const r = Math.sqrt(Math.max(0, (RL * ((z0 - RL) ** 2 + XL * XL)) / z0)); ts.push((XL + r) / (RL - z0), (XL - r) / (RL - z0)); }
  const y0 = 1 / z0, yl = cinv(zl);
  for (const t of ts) {
    const bd = Math.atan(t), dl = (bd >= 0 ? bd : bd + Math.PI) / (2 * Math.PI);   // d / λ
    const bdd = 2 * Math.PI * dl, tt = Math.tan(bdd);
    // admittance seen looking at the load from distance d: y = Y0 (YL + j Y0 t)/(Y0 + j YL t), normalised to Y0
    const yn = cdiv(cadd(cscale(yl, z0), C(0, tt)), cadd(ONE, cmul(C(0, tt), cscale(yl, z0))));
    const bLine = yn.im * y0, bs = -bLine;
    const wrap = (b) => (b < 0 ? b + Math.PI : b);
    const lOpen = wrap(Math.atan(bs / y0)) / (2 * Math.PI);                      // open stub: Bs = Y0 tan βl
    const lShort = wrap(Math.atan(-y0 / bs)) / (2 * Math.PI);                    // short stub: Bs = −Y0 cot βl
    const sol = { dOverLambda: dl, openOverLambda: Math.abs(bs) < 1e-18 ? 0 : lOpen, shortOverLambda: Math.abs(bs) < 1e-18 ? 0.25 : lShort, susceptance: bs };
    sol.check = Math.max(stubResidual(zl, z0, sol, 'open'), stubResidual(zl, z0, sol, 'short'));
    out.push(sol);
  }
  return out;
}
/** Reflection coefficient magnitude after a shunt stub of length lOverLambda and kind at distance dOverLambda from a load: used to test a stub solution end to end. */
export function stubResidual(zl, z0, sol, kind) {
  const bd = 2 * Math.PI * sol.dOverLambda, tt = Math.tan(bd), yl = cscale(cinv(zl), z0);
  const yn = cdiv(cadd(yl, C(0, tt)), cadd(ONE, cmul(C(0, tt), yl)));
  const bl = 2 * Math.PI * (kind === 'open' ? sol.openOverLambda : sol.shortOverLambda);
  const ys = kind === 'open' ? C(0, Math.tan(bl)) : C(0, -1 / Math.tan(bl));
  const y = cadd(yn, ys);
  return cabs(cdiv(csub(ONE, y), cadd(ONE, y)));
}
