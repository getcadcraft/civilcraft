/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wind.js — wind and hybrid plants for the Grid study add-on (0.12 EC.11.2; DOM-free, 64-bit).
 *   Weibull wind speeds: f(v) = (k/c)(v/c)^(k-1) e^(-(v/c)^k), mean = c Gamma(1 + 1/k), E[v^3] = c^3 Gamma(1 + 3/k)   (any wind-energy text, e.g. Manwell,
 *   McGowan & Rogers, "Wind Energy Explained", ch. 2). Power-law shear v(h) = v(hRef) (h/hRef)^a.
 *   Power curve: zero below cut-in vin and above cut-out vout; rated Pr from vr to vout; between vin and vr the cubic form
 *   P = Pr (v^3 - vin^3)/(vr^3 - vin^3) (a common simplified model: the person's maker curve as a table of points is read by `tableCurve` instead).
 *   Energy: E = hours * availability * (1 - losses) * integral P(v) f(v) dv by Simpson's rule (200 panels per m/s).
 *   synthSeries: a deterministic hourly wind year for the hybrid study when the person has no measured series: AR(1) Gaussian noise (seeded) mapped through the
 *   Weibull quantile function, so the mean and the Weibull shape hold; a weak daily swing is added to the mean. It is a stand-in for a measured series and says so.
 *   hybridYear: wind kW + a solar profile + load through the battery model of plant.js (`simulate`).
 */
import { simulate, HOURS } from './plant.js';

const G = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
/** Gamma function (Lanczos, g = 7: accurate to ~1e-14 for positive arguments). */
export function gamma(z) {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1; let x = 0.99999999999980993; for (let i = 0; i < 8; i++) x += G[i] / (z + i + 1);
  const t = z + 7.5; return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
export const weibullPdf = (v, c, k) => (v < 0 ? 0 : (k / c) * Math.pow(v / c, k - 1) * Math.exp(-Math.pow(v / c, k)));
export const weibullScale = (mean, k) => mean / gamma(1 + 1 / k);
export const weibullQuantile = (u, c, k) => c * Math.pow(-Math.log(1 - u), 1 / k);
export const shear = (v, h, hRef, a = 0.14) => v * Math.pow(h / hRef, a);
export function power(curve, v) {
  const { vin, vr, vout, Pr } = curve;
  if (v < vin || v >= vout) return 0; if (v >= vr) return Pr;
  return Pr * (v ** 3 - vin ** 3) / (vr ** 3 - vin ** 3);
}
export function checkCurve(c) { return c && c.Pr > 0 && c.vin >= 0 && c.vr > c.vin && c.vout > c.vr; }
/** Annual energy of one turbine. → { ok, kWh, cf, meanPower, c, hoursRated } with Pr in kW. */
export function annualEnergy({ curve, mean, k = 2, c, hours = 8760, availability = 1, losses = 0, f = null }) {
  if (!checkCurve(curve) || !(k > 0.5) || !(mean > 0 || c > 0)) return { ok: false, bad: ['curve'] };
  const cc = c > 0 ? c : weibullScale(mean, k), vMax = Math.max(curve.vout, 4 * cc), n = Math.ceil(vMax * 200 / 2) * 2, h = vMax / n, dens = f || ((v) => weibullPdf(v, cc, k));
  let s = 0; for (let i = 0; i <= n; i++) { const v = i * h, w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2; s += w * power(curve, v) * dens(v); }
  const meanP = s * h / 3 * availability * (1 - losses), kWh = meanP * hours;
  return { ok: true, kWh, cf: meanP / curve.Pr, meanPower: meanP, c: cc, hoursRated: kWh / curve.Pr };
}
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const erf = (x) => { const s = Math.sign(x), t = 1 / (1 + 0.3275911 * Math.abs(x)); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); };
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
/** 8760 hourly speeds (m/s), seeded, with the stated mean and Weibull shape and hour-to-hour correlation rho. */
export function synthSeries({ mean, k = 2, rho = 0.95, seed = 1, hours = HOURS }) {
  const c = weibullScale(mean, k), r = rng(seed), out = new Float64Array(hours), s = Math.sqrt(1 - rho * rho);
  const gauss = () => { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  let z = gauss(); const raw = new Float64Array(hours);
  for (let i = 0; i < hours; i++) { z = rho * z + s * gauss(); raw[i] = Math.min(Math.max(phi(z), 1e-9), 1 - 1e-9); out[i] = weibullQuantile(raw[i], c, k); }
  return out;
}
/** Hourly power (kW per turbine) from speeds. */
export function windSeries(speeds, curve, n = 1) { const out = new Float64Array(speeds.length); for (let i = 0; i < speeds.length; i++) out[i] = power(curve, speeds[i]) * n; return out; }
/** A year of wind + solar + load + battery. p = { windKw[8760], pvKw (peak, 0 = none), pvProfile[8760] kW per kW, load[8760], batteryKwh, … plant.simulate options }. */
export function hybridYear(p) {
  const gen = new Float64Array(HOURS);
  for (let i = 0; i < HOURS; i++) gen[i] = (p.windKw ? p.windKw[i] : 0) + (p.pvKw > 0 && p.pvProfile ? p.pvKw * p.pvProfile[i] : 0);
  const { windKw, pvKw, pvProfile, ...rest } = p;
  const r = simulate({ ...rest, gen, pvKw: 1 });
  let wind = 0; if (windKw) for (let i = 0; i < HOURS; i++) wind += windKw[i];
  return { ...r, wind, solar: r.pv - wind };
}
