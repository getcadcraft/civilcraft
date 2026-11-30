/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tline.js — transmission lines (0.12 EC.8). Sources: Pozar, Microwave Engineering (4th ed.): lossy line and input impedance (ch. 2), the
 * quarter-wave transformer and its bandwidth (§5.4), coax (Table 3.1 and §3.?), stripline (§3.7, Wheeler's formulas as printed there), microstrip
 * (§3.8: Hammerstad and Jensen static formulas, zero strip thickness), skin effect (§1.7). Lengths are metres, frequencies hertz, impedances ohms.
 * Microstrip and stripline formulas are fits with a stated accuracy (about 1 percent for the static values at the usual ratios); they are
 * not a field solution and take no account of strip thickness, dispersion or surface roughness.
 */
import { C, cadd, cmul, cdiv, csub, cscale, csqrt, cexp, csinh, ccosh, ctanh, cabs, ONE, C0, MU0, ETA0 } from './cx.js';
import { fromAbcd } from './network.js';

/** Line constants from per-length R, L, G, C: Z0 = √((R + jωL)/(G + jωC)), γ = √((R + jωL)(G + jωC)). Pozar (2.?). */
export function rlgc({ R = 0, L, G = 0, Cc, f }) {
  const w = 2 * Math.PI * f, z = C(R, w * L), y = C(G, w * Cc);
  return { z0: csqrt(cdiv(z, y)), gamma: csqrt(cmul(z, y)) };
}
/** Lossless line from impedance and relative permittivity: v = c/√εr, β = ω/v. */
export function lossless({ z0, er = 1, f, alpha = 0 }) { const beta = (2 * Math.PI * f * Math.sqrt(er)) / C0; return { z0: C(z0, 0), gamma: C(alpha, beta) }; }
/** Input impedance of a line of length l ended in zl: Zin = Z0 (ZL + Z0 tanh γl)/(Z0 + ZL tanh γl). Pozar (2.?); an open load is zl = null. */
export function zin({ z0, gamma }, l, zl) {
  const t = ctanh(cscale(gamma, l));
  if (zl === null || zl === Infinity) return cdiv(z0, t);
  const zL = typeof zl === 'number' ? C(zl, 0) : zl;
  return cmul(z0, cdiv(cadd(zL, cmul(z0, t)), cadd(z0, cmul(zL, t))));
}
/** ABCD of a line: [cosh γl, Z0 sinh γl; sinh γl / Z0, cosh γl]. */
export function abcd({ z0, gamma }, l) { const g = cscale(gamma, l), ch = ccosh(g), sh = csinh(g); return { A: ch, B: cmul(z0, sh), C: cdiv(sh, z0), D: ch }; }
/** The line as a 2-port network over frequencies; `at(f)` returns { z0, gamma } for that frequency; the S reference is `ref` (default 50). */
export function lineNetwork(freqs, at, l, ref = 50) { return fromAbcd(freqs, (f) => abcd(at(f), l), ref); }
export const wavelength = (f, er = 1) => C0 / (f * Math.sqrt(er));
export const electricalLengthDeg = (l, f, er = 1) => (360 * l) / wavelength(f, er);
/** Short stub: Zin = j Z0 tan βl. Open stub: Zin = −j Z0 cot βl (lossless, Pozar 2.?). */
export const stubZin = (z0, betaL, open) => (open ? C(0, -z0 / Math.tan(betaL)) : C(0, z0 * Math.tan(betaL)));
/** Quarter-wave transformer between real Z0 and RL: Zt = √(Z0 RL). Fractional bandwidth for a maximum reflection Γm (Pozar 5.?): Δf/f0 = 2 − (4/π) arccos[ Γm/√(1 − Γm²) · 2√(Z0 RL)/|RL − Z0| ]. */
export const quarterWave = (z0, rl) => Math.sqrt(z0 * rl);
export function quarterWaveBandwidth(z0, rl, gm) {
  const x = (gm / Math.sqrt(1 - gm * gm)) * ((2 * Math.sqrt(z0 * rl)) / Math.abs(rl - z0));
  return x >= 1 ? 2 : 2 - (4 / Math.PI) * Math.acos(x);
}
/** Skin depth δ = √(2/(ω μ σ)) and surface resistance Rs = 1/(σδ) = √(ω μ / (2σ)). Pozar §1.7. */
export const skinDepth = (f, sigma, mur = 1) => Math.sqrt(2 / (2 * Math.PI * f * MU0 * mur * sigma));
export const surfaceResistance = (f, sigma, mur = 1) => Math.sqrt((2 * Math.PI * f * MU0 * mur) / (2 * sigma));

/** Coax, inner radius a, outer radius b, relative permittivity er: Z0 = (η0/(2π√εr)) ln(b/a) = 60/√εr · ln(b/a) (Pozar Table 3.1); conductor loss α_c = Rs/(2η ln(b/a)) (1/a + 1/b); dielectric α_d = (ω√(μ ε) tanδ)/2. */
export function coax({ a, b, er = 1, tand = 0, sigma = 5.8e7, f = 1e9 }) {
  const eta = ETA0 / Math.sqrt(er), z0 = (eta / (2 * Math.PI)) * Math.log(b / a), rs = surfaceResistance(f, sigma);
  const ac = rs / (2 * eta * Math.log(b / a)) * (1 / a + 1 / b), ad = (2 * Math.PI * f * Math.sqrt(er) / C0) * tand / 2;
  return { z0, er, alphaC: ac, alphaD: ad, alpha: ac + ad, nepersToDb: 8.685889638 };
}
/** Radius ratio b/a for a wanted Z0: b/a = exp(Z0 √εr / 60) with 60 = η0/2π (the exact 59.96 is used). */
export const coaxRatio = (z0, er = 1) => Math.exp((z0 * Math.sqrt(er)) / (ETA0 / (2 * Math.PI)));

/**
 * Microstrip (zero thickness) analysis for W/h, εr: Pozar (3.195)–(3.196), Hammerstad and Jensen.
 *   εe = (εr + 1)/2 + (εr − 1)/2 · 1/√(1 + 12 h/W)
 *   Z0 = 60/√εe · ln(8h/W + W/(4h))  for W/h ≤ 1,   120π / (√εe [W/h + 1.393 + 0.667 ln(W/h + 1.444)])  for W/h ≥ 1
 * Dielectric loss (3.199): αd = k0 εr (εe − 1) tanδ / (2 √εe (εr − 1)) Np/m, k0 = ω/c. Conductor loss is not computed.
 */
export function microstripAnalysis({ wOverH, er, tand = 0, f = 1e9 }) {
  const u = wOverH, ee = (er + 1) / 2 + ((er - 1) / 2) / Math.sqrt(1 + 12 / u);
  const z0 = u <= 1 ? (60 / Math.sqrt(ee)) * Math.log(8 / u + u / 4) : (120 * Math.PI) / (Math.sqrt(ee) * (u + 1.393 + 0.667 * Math.log(u + 1.444)));
  const k0 = (2 * Math.PI * f) / C0, ad = er > 1 ? (k0 * er * (ee - 1) * tand) / (2 * Math.sqrt(ee) * (er - 1)) : 0;
  return { z0, er: ee, alphaD: ad, vp: C0 / Math.sqrt(ee) };
}
/** Microstrip synthesis, Pozar (3.197): W/h = 8 e^A/(e^{2A} − 2) for W/h < 2, else (2/π)[B − 1 − ln(2B − 1) + (εr − 1)/(2εr) (ln(B − 1) + 0.39 − 0.61/εr)]. */
export function microstripSynthesis({ z0, er }) {
  const A = (z0 / 60) * Math.sqrt((er + 1) / 2) + ((er - 1) / (er + 1)) * (0.23 + 0.11 / er);
  let u = (8 * Math.exp(A)) / (Math.exp(2 * A) - 2);
  if (u > 2) { const B = (377 * Math.PI) / (2 * z0 * Math.sqrt(er)); u = (2 / Math.PI) * (B - 1 - Math.log(2 * B - 1) + ((er - 1) / (2 * er)) * (Math.log(B - 1) + 0.39 - 0.61 / er)); }
  return { wOverH: u };
}
/** Stripline (ground spacing b, strip width W, zero thickness), Wheeler as in Pozar (3.179)-(3.180): Z0 = 30π/√εr · b/(We + 0.441 b), We/b = W/b − (0.35 − W/b)² when W/b < 0.35, else W/b. */
export function striplineAnalysis({ wOverB, er }) { const x = wOverB, we = x - (x < 0.35 ? (0.35 - x) ** 2 : 0); return { z0: ((30 * Math.PI) / Math.sqrt(er)) / (we + 0.441), er }; }
export const lineFromMicrostrip = (spec) => { const m = microstripAnalysis(spec); return { z0: C(m.z0, 0), gamma: C(m.alphaD, (2 * Math.PI * spec.f * Math.sqrt(m.er)) / C0) }; };
/** Reflection and standing waves for a load on a line of real Z0: Γ = (ZL − Z0)/(ZL + Z0), VSWR = (1 + |Γ|)/(1 − |Γ|), return loss −20 log|Γ|, mismatch loss −10 log(1 − |Γ|²). */
export function loadFigures(zl, z0) {
  const g = cdiv(csub(zl, C(z0, 0)), cadd(zl, C(z0, 0))), m = cabs(g);
  return { gamma: g, mag: m, vswr: m >= 1 ? Infinity : (1 + m) / (1 - m), returnLossDb: m === 0 ? Infinity : -20 * Math.log10(m), mismatchLossDb: m >= 1 ? Infinity : -10 * Math.log10(1 - m * m) };
}
