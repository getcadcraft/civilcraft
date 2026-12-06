/* SPDX-License-Identifier: Apache-2.0 */
/**
 * poe.js — Power over Ethernet figures and the channel model (0.13 LVS.5; DOM-free).
 *
 * SOURCES. IEEE 802.3 (Ethernet): Type 1 / class 0-3 = IEEE 802.3af, Clause 33; Type 2 / class 4 = 802.3at, Clause 33 as amended; Type 3 / class 5-6 and
 * Type 4 / class 7-8 = 802.3bt, Clause 145. The figures below are the ones public summaries of the standard quote (IEEE's own overview pages and the
 * standard's tables as reproduced there). THEY WERE NOT CHECKED AGAINST THE STANDARD'S TEXT: treat each as "not checked against the standard" and type the
 * real figures when a datasheet gives them.
 *
 *   class → type, power at the switch port (PSE, watts), power guaranteed at the device (PD, watts)
 *     0  Type 1  15.4  12.95      1  Type 1   4.0   3.84      2  Type 1   7.0   6.49      3  Type 1  15.4  12.95
 *     4  Type 2  30    25.5       5  Type 3  45     40        6  Type 3  60     51        7  Type 4  75     62        8  Type 4  90     71.3
 *   lowest voltage the switch port may output (PSE): Type 1 44 V, Type 2 50 V, Type 3 class 5-6 50 V, Type 4 52.7 V
 *   lowest voltage at the device (PD): Type 1 37 V, Type 2 42.5 V, Type 3 42.5 V, Type 4 41.1 V
 *   pairs carrying power: two for classes 0-4, four for classes 5-8 (802.3bt)
 *
 * CHANNEL MODEL (the 802.3 way of working out what arrives): the current flows out on one conductor set and back on the other, so the loop resistance of
 * the channel is R = 2 · r · L / n, with r the resistance of ONE conductor per metre, L the cable length and n the number of powered pairs (two pairs: one
 * pair out and one back, R = r · L; four pairs: R = r · L / 2). The device takes P_pd watts; the switch holds V_pse volts: P_pd = (V_pse − I · R) · I, so
 *   I = (V_pse − √(V_pse² − 4 · R · P_pd)) / (2 · R),   V_pd = V_pse − I · R,   P_pse = V_pse · I = P_pd + I² · R.
 * The standard states a worst-case channel DC loop resistance (12.5 Ω for Type 2 over two pairs, quoted from public summaries; not checked against the
 * standard): this file works the resistance out from the cable actually drawn instead (conductor size, copper at a stated temperature, lib/lowvolt).
 */
import { rPerM } from '../lowvolt/cable.js';

export const POE_CLASSES = {
  0: { type: 1, pseW: 15.4, pdW: 12.95 }, 1: { type: 1, pseW: 4.0, pdW: 3.84 }, 2: { type: 1, pseW: 7.0, pdW: 6.49 }, 3: { type: 1, pseW: 15.4, pdW: 12.95 },
  4: { type: 2, pseW: 30, pdW: 25.5 }, 5: { type: 3, pseW: 45, pdW: 40 }, 6: { type: 3, pseW: 60, pdW: 51 }, 7: { type: 4, pseW: 75, pdW: 62 }, 8: { type: 4, pseW: 90, pdW: 71.3 },
};
/** Lowest PSE output volts and lowest PD input volts per type (see the header). */
export const POE_TYPES = { 1: { pseV: 44, pdV: 37 }, 2: { pseV: 50, pdV: 42.5 }, 3: { pseV: 50, pdV: 42.5 }, 4: { pseV: 52.7, pdV: 41.1 } };
export const POE_CITE = 'IEEE 802.3af / at / bt (Clauses 33 and 145) as quoted in public summaries; not checked against the standard';

export const classInfo = (cls) => POE_CLASSES[Math.round(Number(cls))] || null;
export const pairsFor = (cls) => (Number(cls) >= 5 ? 4 : 2);

/** Loop resistance (Ω) of the powered pairs of a data channel: 2 · r · L / n. mm2 = one conductor, lengthM metres, tempC the conductor temperature. */
export function loopOhms({ mm2, lengthM, tempC = 20, pairs = 2, material = 'cu' }) {
  return 2 * rPerM(material, mm2, tempC) * lengthM / Math.max(2, pairs);
}

/**
 * What arrives at the device. pdW = watts the device takes, vPse = volts the switch port holds (its lowest allowed), rOhm = loop resistance.
 * → { ok, currentA, dropV, vPd, lossW, pPseW } ; ok false (reason 'collapse') when the cable is so long the device cannot be given that power at all.
 */
export function channel({ pdW, vPse, rOhm }) {
  if (!(pdW > 0)) return { ok: true, currentA: 0, dropV: 0, vPd: vPse, lossW: 0, pPseW: 0 };
  if (!(rOhm > 0)) { const i = pdW / vPse; return { ok: true, currentA: i, dropV: 0, vPd: vPse, lossW: 0, pPseW: pdW }; }
  const disc = vPse * vPse - 4 * rOhm * pdW;
  if (disc < 0) return { ok: false, reason: 'collapse', currentA: NaN, dropV: NaN, vPd: NaN, lossW: NaN, pPseW: NaN };
  const i = (vPse - Math.sqrt(disc)) / (2 * rOhm);
  return { ok: true, currentA: i, dropV: i * rOhm, vPd: vPse - i * rOhm, lossW: i * i * rOhm, pPseW: vPse * i };
}

/** The type a port gives (poePse) can power a device of this class when the port's type is at least the class's type. */
export const portCanPower = (poePse, cls) => { const c = classInfo(cls); return !!c && Number(poePse) >= c.type; };
