/* SPDX-License-Identifier: Apache-2.0 */
/**
 * risk.js — lightning risk management of a structure (0.12 EC.13.2; DOM-free, 64-bit). The method of IEC 62305-2: risk R = sum of components
 * R_x = N_x P_x L_x, compared with a tolerable risk RT. NONE of the standard was read: the formulas and tables below are the ones that circulate in
 * public guides and were typed from them, so every one is `checked: false` and the panel says so. The person can overwrite any probability or loss.
 *   Ng = flash density (per km2 and year): an input; the helper ng(Td) = 0.1 Td is the simple relation of public guides (Td thunderstorm days a year).
 *   Collection area of an isolated structure (L, W, H in m): Ad = L W + 2 (3H)(L + W) + pi (3H)^2.   Near-structure area Am = 2 (500)(L + W) + pi 500^2.
 *   ND = Ng Ad Cd 1e-6 (direct strikes, Cd the environment factor), NM = Ng Am 1e-6 (strikes near the structure).
 *   Components used here: RA (injury by touch and step voltage), RB (physical damage), RC (failure of internal systems), RM (failure of internal
 *   systems by induced surges): RA = ND PA LA, RB = ND PB LB, RC = ND PC LC, RM = NM PM LM. Services (lines) are left out and said so.
 *   Probabilities PB by LPS class and PA, PC, PM as the person's chosen protection factors (defaults 1 = none). Tolerable risk R1 (loss of life) 1e-5.
 */
export const CD = { surrounded: 0.25, same: 0.5, isolated: 1, hilltop: 2 };
export const PB = { none: 1, IV: 0.2, III: 0.1, II: 0.05, I: 0.02 };
export const RT = { R1: 1e-5, R2: 1e-3, R3: 1e-4 };
export const MARKS = { all: 'ng, Cd, PB, tolerable risks and collection areas were typed from public guides to IEC 62305-2; the standard was not read' };
export const ng = (Td) => 0.1 * Td;
export const collectionArea = (L, W, H) => L * W + 2 * (3 * H) * (L + W) + Math.PI * (3 * H) ** 2;
export const nearArea = (L, W) => 2 * 500 * (L + W) + Math.PI * 500 * 500;
/** p = { Ng, L, W, H, env, lps: 'none'|'IV'.., PA = 1, PC = 1, PM = 1, LA, LB, LC, LM (loss per event, 0..1), target: 'R1' | 'R2' | 'R3', RT? }
 *  → { ok, Ad, Am, ND, NM, components: { RA, RB, RC, RM }, R, RT, tolerable, factor (R / RT), worst } */
export function assess(p) {
  const bad = []; for (const k of ['Ng', 'L', 'W', 'H']) if (!(p[k] > 0)) bad.push(k);
  if (!(p.env in CD)) bad.push('env'); if (!(p.lps in PB)) bad.push('lps');
  if (bad.length) return { ok: false, bad };
  const Ad = collectionArea(p.L, p.W, p.H), Am = nearArea(p.L, p.W), ND = p.Ng * Ad * CD[p.env] * 1e-6, NM = p.Ng * Am * 1e-6;
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
  const PA = num(p.PA, 1), PC = num(p.PC, 1), PM = num(p.PM, 1), pb = num(p.PBcustom, PB[p.lps]);
  const LA = num(p.LA, 0), LB = num(p.LB, 0), LC = num(p.LC, 0), LM = num(p.LM, 0);
  const components = { RA: ND * PA * LA, RB: ND * pb * LB, RC: ND * PC * LC, RM: NM * PM * LM };
  const R = components.RA + components.RB + components.RC + components.RM;
  const target = RT[p.target] ? p.target : 'R1', tol = num(p.RT, RT[target]);
  const worst = Object.entries(components).sort((a, b) => b[1] - a[1])[0][0];
  return { ok: true, Ad, Am, ND, NM, components, R, RT: tol, target, tolerable: R <= tol, factor: R / tol, worst, PB: pb };
}
