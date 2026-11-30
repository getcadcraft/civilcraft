/* SPDX-License-Identifier: Apache-2.0 */
/**
 * arcflash.js — arc-flash incident energy by the empirical model of IEEE Std 1584-2002 (0.12 EC.12; DOM-free).
 *
 * WHERE THIS WAS READ: not in the standard (we do not hold it). The equations and the factor table are as printed in
 *   C. Inshaw, R. A. Wilson, "Arc flash hazard analysis and mitigation", Western Protective Relay Conference, Spokane WA, 2004-10-20,
 *   section III, equations (3) to (11) and Table 1.
 * Its Figure 4 (480 V switchboard, 32.219 kA bolted, 16.687 kA arcing, 0.921 s, 43.27 cal/cm², boundary 205.85 in) is reproduced by
 * bin/test-lowvolt.mjs. So every figure here is "NOT checked against the standard". The 2018 edition of IEEE 1584 replaced this model with a
 * different one (electrode configurations, enclosure size correction); that edition is NOT implemented.
 *
 *   arcing current, under 1 kV   lg Ia = K + 0.662 lg Ibf + 0.0966 V + 0.000526 G + 0.5588 V lg Ibf − 0.00304 G lg Ibf       (3)
 *                                K = −0.153 open, −0.097 in a box; Ia, Ibf in kA; V in kV; G the conductor gap in mm
 *   1 kV and over                lg Ia = 0.00402 + 0.983 lg Ibf                                                                (4)
 *   normalized energy            lg En = K1 + K2 + 1.081 lg Ia + 0.0011 G                                                      (6)
 *                                K1 = −0.792 open, −0.555 box; K2 = 0 ungrounded or high-resistance grounded, −0.113 grounded
 *   incident energy              E = Cf · En · (t / 0.2) · (610 / D)^x     cal/cm² as the paper prints it                      (8)
 *                                Cf = 1.5 at or below 1 kV, 1.0 above; t the arcing time (s); D the working distance (mm); x from Table 1
 *   boundary                     DB = 610 · (Cf · En · (t / 0.2) / EB)^(1/x)                                                   (10)
 *                                EB = 1.2 cal/cm²; the paper's figure matches EB = 5.0 J/cm² (1.195 cal/cm²), which is what is used
 *   second case                  the same at 85 % of Ia with ITS OWN arcing time; the larger energy counts (paper, step 1)
 * The paper's Figure 4 number is the 85 % case at the stated trip time (found by working it: 43.27 comes out only at 0.85 · Ia).
 */
export const CAL_TO_J = 4.184;
/** Table 1 of the paper for 0.208 to 1 kV: typical conductor gap (mm) and distance exponent. */
export const EQUIPMENT = { open: { gap: 32, x: 2.0, box: false }, switchgear: { gap: 32, x: 1.473, box: true }, panel: { gap: 25, x: 1.641, box: true }, cable: { gap: 13, x: 2.0, box: false } };
/** For over 1 kV to 15 kV the paper lists switchgear x = 0.973 and open air / cable x = 2. */
export const EQUIPMENT_MV = { open: { gap: 102, x: 2.0, box: false }, switchgear: { gap: 102, x: 0.973, box: true }, cable: { gap: 13, x: 2.0, box: false } };
const lg = Math.log10;

/** Arcing current in kA. */
export function arcingCurrentKA({ ibfKA, kV, gapMm, box = true }) {
  if (kV < 1) return 10 ** ((box ? -0.097 : -0.153) + 0.662 * lg(ibfKA) + 0.0966 * kV + 0.000526 * gapMm + 0.5588 * kV * lg(ibfKA) - 0.00304 * gapMm * lg(ibfKA));
  return 10 ** (0.00402 + 0.983 * lg(ibfKA));
}
/** Normalized incident energy (0.2 s, 610 mm), in the paper's unit. */
export const normalizedEnergy = ({ iaKA, gapMm, box = true, grounded = true }) => 10 ** ((box ? -0.555 : -0.792) + (grounded ? -0.113 : 0) + 1.081 * lg(iaKA) + 0.0011 * gapMm);
/** Incident energy at the working distance, cal/cm². */
export function incidentEnergy({ iaKA, kV, gapMm, box = true, grounded = true, timeS, distanceMm, x }) {
  return (kV <= 1 ? 1.5 : 1.0) * normalizedEnergy({ iaKA, gapMm, box, grounded }) * (timeS / 0.2) * Math.pow(610 / distanceMm, x);
}
/** Distance (mm) at which the energy falls to boundaryCal (default 5 J/cm²). */
export function boundaryMm({ iaKA, kV, gapMm, box = true, grounded = true, timeS, x, boundaryCal = 5 / CAL_TO_J }) {
  return 610 * Math.pow((kV <= 1 ? 1.5 : 1.0) * normalizedEnergy({ iaKA, gapMm, box, grounded }) * (timeS / 0.2) / boundaryCal, 1 / x);
}
/**
 * One location. clearing(I in A) → seconds the device upstream takes at that arcing current (Infinity = it does not trip); capped at maxTimeS.
 * → { ok, iaKA, cases: [{ share, iaKA, timeS, capped, cal }], cal, joule, timeS, boundaryMm, inRange, why }
 * Range the paper states for the model's use: three-phase, 208 V to 15 kV. (The standard's current and gap ranges were not in the paper; not checked.)
 */
export function arcFlash({ ibfKA, kV, equipment = 'panel', gapMm, distanceMm = 455, grounded = true, clearing, maxTimeS = 2 }) {
  const table = kV <= 1 ? EQUIPMENT : EQUIPMENT_MV, eq = table[equipment] || table.switchgear;
  if (!(ibfKA > 0) || !(kV > 0)) return { ok: false, why: 'input' };
  const G = gapMm > 0 ? gapMm : eq.gap, ia = arcingCurrentKA({ ibfKA, kV, gapMm: G, box: eq.box });
  const cases = [1, 0.85].map((share) => {
    const i = ia * share, raw = clearing ? clearing(i * 1000) : Infinity, capped = !(raw <= maxTimeS), timeS = capped ? maxTimeS : raw;
    return { share, iaKA: i, timeS, capped, cal: incidentEnergy({ iaKA: i, kV, gapMm: G, box: eq.box, grounded, timeS, distanceMm, x: eq.x }) };
  });
  const worst = cases[0].cal >= cases[1].cal ? cases[0] : cases[1];
  return { ok: true, iaKA: ia, gapMm: G, x: eq.x, cases, cal: worst.cal, joule: worst.cal * CAL_TO_J, timeS: worst.timeS, capped: worst.capped,
    boundaryMm: boundaryMm({ iaKA: worst.iaKA, kV, gapMm: G, box: eq.box, grounded, timeS: worst.timeS, x: eq.x }), inRange: kV >= 0.208 && kV <= 15 };
}
