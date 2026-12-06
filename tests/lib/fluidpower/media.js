/* SPDX-License-Identifier: Apache-2.0 */
/**
 * media.js: the working fluids of the fluid power engine (FX.760). DOM-free, SI, 64-bit.
 *
 * Pressures in this engine are GAUGE pascals (above medium.pAtm) everywhere a person sees or sets them. The absolute pressure
 * (gauge + pAtm) is used only inside gas laws and the bulk modulus.
 *
 * OIL (a mineral hydraulic oil, ISO VG 46 class). Every value is a typical textbook figure that a person can change; none of them
 * comes from a data sheet or a standard.
 *   density            870 kg/m3        typical mineral oil, 15 to 40 C (Merritt, Hydraulic Control Systems, 1967, ch. 2; Manring 2005, ch. 2)
 *   kinematicViscosity 46e-6 m2/s       ISO VG 46 at 40 C (viscosity grade definition, mm2/s = 1e-6 m2/s)
 *   bulkModulus        1.4e9 Pa         pure liquid, isothermal-secant, typical mineral oil (Merritt ch. 2 gives 1 to 2 GPa)
 *   airFraction        0.005            entrained or dissolved air, volume of free gas / total volume AT ATMOSPHERIC PRESSURE (a guess;
 *                                       Merritt ch. 2 discusses 0 to a few per cent: set 0 to switch the air term off)
 *   airIndex           1.4              polytropic index of the free gas (1 slow = isothermal, 1.4 fast = adiabatic)
 *   vaporPressure      2e3 Pa abs       a node that falls below it is reported (cavitation is not modelled)
 * Effective bulk modulus with entrained air, derived here from the definition beta = -V dp/dV (not copied from a page):
 *   liquid volume  Vl(p)  = Vl0 (1 - (p - p0)/beta_l)          (secant, linear)
 *   free gas       Va(p)  = Va0 (p0/p)^(1/n)                    so  dVa/dp = -Va / (n p)
 *   beta_e = V / (Vl/beta_l + Va/(n p)) = (1 + r) / (1/beta_l + r/(n p)),   r = Va/Vl = r0 (p0/p)^(1/n),  r0 = a/(1 - a)
 * With airFraction = 0 beta_e = beta_l exactly (the tests rely on it). Same idea as Merritt's "beta_e" with entrained air.
 *
 * AIR (an ideal gas, dry air). R = 287.05 J/(kg K) (specific gas constant of dry air, standard value, 8.314462618 / 0.0289647).
 *   temperature 293.15 K, refDensity 1.185 kg/m3 and refTemperature 293.15 K are the reference atmosphere used by the ISO 6358 flow
 *   rating (20 C, 100 kPa, 65 % RH). We have NOT read ISO 6358 in the original: the reference values are taken from public manufacturer
 *   notes quoting it. Marked "not checked against the standard".
 * Thermal assumption of an air node (documented simplification, see README):
 *   thermal 'isothermal'  : n = 1, gas stays at `temperature`.
 *   thermal 'polytropic'  : the node follows p V^n = const for volume changes and  n R T mdot / V  for mass flow, T constant (inflow at
 *                           `temperature`). n is the parameter `index` (1.4 is adiabatic-like). No heat transfer model, no temperature state.
 */

import { msg } from './messages.js';

export const OIL_DEFAULTS = {
  kind: 'oil', density: 870, kinematicViscosity: 46e-6, bulkModulus: 1.4e9, airFraction: 0.005, airIndex: 1.4,
  pAtm: 101325, vaporPressure: 2e3, regularize: 1e3,
};
export const AIR_DEFAULTS = {
  kind: 'air', R: 287.05, temperature: 293.15, thermal: 'isothermal', index: 1.4, pAtm: 101325,
  refDensity: 1.185, refTemperature: 293.15, regularize: 3e-4,
};

const RANGES = {
  density: [100, 3000], kinematicViscosity: [1e-7, 1e-2], bulkModulus: [1e7, 1e11], airFraction: [0, 0.2], airIndex: [1, 1.67],
  pAtm: [1e3, 5e5], vaporPressure: [0, 1e5], regularize: [1e-9, 1e7], R: [50, 5000], temperature: [150, 800], index: [1, 1.67],
  refDensity: [0.1, 5], refTemperature: [200, 400],
};

/** → { medium, problems }; unknown or missing fields take the defaults; a value out of range is a problem and falls back. */
export function makeMedium(spec = {}) {
  const kind = spec && spec.kind === 'air' ? 'air' : spec && spec.kind === 'oil' ? 'oil' : null;
  const problems = [];
  if (!kind) { problems.push({ code: 'medium.kind', text: msg('fluidpower.say.medium.kind'), vars: { kind: spec && spec.kind } }); return { medium: { ...OIL_DEFAULTS }, problems }; }
  const medium = { ...(kind === 'oil' ? OIL_DEFAULTS : AIR_DEFAULTS) };
  for (const k of Object.keys(medium)) {
    if (k === 'kind' || spec[k] === undefined) continue;
    if (k === 'thermal') {
      if (spec[k] === 'isothermal' || spec[k] === 'polytropic') medium[k] = spec[k];
      else problems.push({ code: 'medium.value', text: msg('fluidpower.say.medium.thermal'), vars: { field: k } });
      continue;
    }
    const v = Number(spec[k]); const r = RANGES[k];
    if (!Number.isFinite(v) || (r && (v < r[0] || v > r[1]))) problems.push({ code: 'medium.value', text: msg('fluidpower.say.medium.range', { field: k, min: r ? r[0] : '-inf', max: r ? r[1] : 'inf' }), vars: { field: k, value: spec[k] } });
    else medium[k] = v;
  }
  if (kind === 'air') medium.n = medium.thermal === 'isothermal' ? 1 : medium.index;
  return { medium, problems };
}

/** Effective bulk modulus of the oil at gauge pressure pg (Pa). */
export function bulkEff(m, pg) {
  const pa = Math.max(pg + m.pAtm, 1e3);
  if (!(m.airFraction > 0)) return m.bulkModulus;
  const r0 = m.airFraction / (1 - m.airFraction);
  const r = r0 * Math.pow(m.pAtm / pa, 1 / m.airIndex);
  return (1 + r) / (1 / m.bulkModulus + r / (m.airIndex * pa));
}

/** Density of the gas (kg/m3) at gauge pressure pg. */
export function airDensity(m, pg) { return Math.max(pg + m.pAtm, 1e3) / (m.R * m.temperature); }
