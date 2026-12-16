/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cable.js — conductors for the low-voltage calculation (0.12 EC.12; DOM-free): resistance from physics, the current-carrying capacity METHOD of
 * IEC 60364-5-52 on the person's own table, and the voltage drop.
 *
 * Nothing here is a capacity table. The standard's tables are not ours to copy and were not read for this file; the person pastes the table they
 * work to (one table = one installation method, insulation and number of loaded conductors) and names where it is from.
 *
 *   resistivity at 20 °C     annealed copper 1.7241e-8 Ω·m (International Annealed Copper Standard, IEC 60028); aluminium 2.8264e-8 Ω·m (61 % IACS, IEC 60889)
 *   temperature              ρ(T) = ρ20 · (1 + α20 · (T − 20)), α20 = 0.00393 / K copper, 0.00403 / K aluminium (same documents)
 *   capacity in use          Iz = It · k_temp · k_group · k_other · (conductors in parallel)        the method of IEC 60364-5-52, 523
 *                            (clause number NOT checked against the standard)
 *   ambient temperature      k_temp = sqrt((θmax − θa) / (θmax − θref))      steady-state heating: I²R = (θ − θa) / thermal resistance, R taken constant
 *                            (the relation behind the standard's temperature table; IEC 60287-1-1 thermal model). θref = the table's own reference.
 *   coordination             Ib ≤ In ≤ Iz and I2 ≤ 1.45 · Iz        IEC 60364-4-43, 433.1 (NOT checked against the standard)
 *   voltage drop             ΔU = b · I · L · (r · cos φ + x · sin φ),  b = 2 single phase (out and back), √3 three phase (line to line)
 *                            any circuits text, e.g. the form given in IEC 60364-5-52 Annex G (NOT checked against the standard)
 *   fault withstand          t ≤ (k · S / I)²      IEC 60364-4-43, 434.5.2; k from lib/network/protection.js CABLE_K
 */
import { CABLE_K } from '../network/protection.js';
import { parseSize, sizeMm2, METRIC_MM2 } from '../elecx/sizes.js';

export const MATERIALS = { cu: { rho20: 1.7241e-8, alpha: 0.00393 }, al: { rho20: 2.8264e-8, alpha: 0.00403 } };
/** Highest conductor temperature in normal use, °C. PVC 70 and XLPE / EPR 90 are the usual ratings of those insulations (IEC 60364-5-52 Table 52.1; NOT checked against the standard). */
export const INSULATION = { pvc: { maxC: 70 }, xlpe: { maxC: 90 } };
/** Reactance of one conductor used when none is given, Ω/m: 0.08 mΩ/m, the round figure used for cables in any installation guide (also the λ of IEC 60364-5-52 Annex G; NOT checked against the standard). */
export const X_DEFAULT = 0.08e-3;
export const SIZES = METRIC_MM2.filter((a) => a >= 1);

/** Ω per metre of one conductor at tempC. */
export function rPerM(material, mm2, tempC = 20) {
  const m = MATERIALS[material] || MATERIALS.cu;
  if (!(mm2 > 0)) return NaN;
  return m.rho20 * (1 + m.alpha * (tempC - 20)) / (mm2 * 1e-6);
}
/** Ambient-temperature factor of a table whose reference is refC. 0 when the ambient is at or over the insulation's limit. */
export function tempFactor(insulation, ambientC, refC = 30) {
  const max = (INSULATION[insulation] || INSULATION.pvc).maxC;
  if (!(ambientC < max) || !(refC < max)) return 0;
  return Math.sqrt((max - ambientC) / (max - refC));
}
/** k of the adiabatic withstand formula for this conductor and insulation (A·s½/mm²). */
export const withstandK = (material, insulation) => CABLE_K[(material === 'al' ? 'Al' : 'Cu') + '-' + (insulation === 'xlpe' ? 'XLPE' : 'PVC')];

/**
 * The person's capacity table as text: one line per size, "size, amperes" (comma, semicolon or tab), '#' starts a comment, a header line is skipped.
 * → { ok, rows: [{ label, mm2, amps }] small to large, errors: [{ line, text }] }
 */
export function parseCapacity(text) {
  const rows = [], errors = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#(?!\d).*$/, '').trim();
    if (!line) return;
    const parts = line.split(/[,;\t]|\s{2,}/).map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) { const m = /^(.*\S)\s+(\d+(?:\.\d+)?)$/.exec(line); if (m) parts.splice(0, parts.length, m[1], m[2]); }
    const sz = parseSize(parts[0]), amps = Number(parts[1]);
    if (!sz || !(amps > 0)) { if (i === 0 && !sz) return; errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    if (rows.some((r) => Math.abs(r.mm2 - sz.mm2) < 1e-9)) { errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    rows.push({ label: sz.label, mm2: sz.mm2, amps });
  });
  rows.sort((a, b) => a.mm2 - b.mm2);
  return { ok: rows.length > 0 && errors.length === 0, rows, errors };
}
/** The table's amperes for a size (exact size only: no interpolation between sizes), or null. */
export function tableAmps(rows, mm2) { const r = (rows || []).find((x) => Math.abs(x.mm2 - mm2) <= 1e-6 * Math.max(1, mm2)); return r ? r.amps : null; }
/** Capacity in use. → { it, iz, k } (nulls when the table has no such size). */
export function capacityInUse({ rows, mm2, kTemp = 1, kGroup = 1, kOther = 1, parallel = 1 }) {
  const it = tableAmps(rows, mm2), k = kTemp * kGroup * kOther * Math.max(1, parallel);
  return { it, k, iz: it === null ? null : it * k };
}
/** Voltage drop in volts of one circuit. phases 3 = three-phase (line to line), else single-phase out and back. */
export function dropVolts({ amps, lengthM, r, x = X_DEFAULT, pf = 1, phases = 3, parallel = 1 }) {
  const cos = Math.min(1, Math.max(0, pf)), sin = Math.sqrt(1 - cos * cos), b = phases === 3 ? Math.sqrt(3) : 2;
  return b * amps * lengthM * (r * cos + x * sin) / Math.max(1, parallel);
}
/**
 * The smallest size that carries the device (or the load when there is no device) and keeps the drop: tries the table's sizes (else the nominal
 * sizes, capacity then unchecked). → { mm2, label, iz, it, dropPct, capacityChecked } | null
 */
export function pickSize({ rows, need, i2 = 0, amps, lengthM, volts, phases, pf, material, tempC, x, kTemp = 1, kGroup = 1, kOther = 1, parallel = 1, maxDropPct = Infinity, roomPct = Infinity, sizes = null, allowed = null }) {
  // sizes / allowed: a wire type's own list, which a picked size must be one of
  const list = rows && rows.length ? rows.filter((r) => !allowed || allowed(r.mm2)).map((r) => ({ mm2: r.mm2, label: r.label })) : sizes ? sizes.map((x) => ({ mm2: sizeMm2(x), label: x })) : SIZES.map((a) => ({ mm2: a, label: String(a) }));
  for (const s of list) {
    const c = capacityInUse({ rows, mm2: s.mm2, kTemp, kGroup, kOther, parallel });
    if (rows && rows.length && (c.iz === null || c.iz + 1e-9 < need || (i2 > 0 && i2 > 1.45 * c.iz + 1e-9))) continue;
    const dv = dropVolts({ amps, lengthM, r: rPerM(material, s.mm2, tempC), x, pf, phases, parallel }), pct = volts > 0 ? dv / volts * 100 : 0;
    if (pct > Math.min(maxDropPct, roomPct) + 1e-9) continue;
    return { mm2: s.mm2, label: s.label, iz: c.iz, it: c.it, dropPct: pct, capacityChecked: !!(rows && rows.length) };
  }
  return null;
}
