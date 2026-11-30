/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plant.js — a solar and battery plant against a load profile, hour by hour over one year (0.12 EC.11; DOM-free): yearly yield, how much of the
 * load the plant covers, what is bought and sold, and a sizing table over array and battery sizes.
 *
 * Light on the array (W/m²): the isotropic sky model of Liu & Jordan (1963) as in Duffie & Beckman, "Solar Engineering of Thermal Processes",
 * sec. 2.15:  G_T = DNI·cos θ + DHI·(1 + cos β)/2 + GHI·ρg·(1 − cos β)/2,  cos θ from the sun's height and bearing (lib/weather/solar.js, the
 * NOAA low-accuracy series). Output per installed kW = G_T/1000 · PR, PR the performance ratio the person sets (it stands for temperature, dirt,
 * wiring and inverter losses together; nothing here models them one by one). Weather = an EnergyPlus weather file read by lib/weather/epw.js.
 * Without a weather file: a clear-sky SHAPE (direct beam 1353·0.7^(AM^0.678) W/m², Meinel & Meinel 1976, AM = 1/sin h) scaled so the year adds
 * up to the yearly yield per kW the person types. That is a shape, not weather, and the result says so.
 *
 * Battery: energy bookkeeping only. Surplus charges it (power and capacity limits, charge efficiency), a shortfall discharges it (discharge
 * efficiency, lowest state of charge); what is left over is sold up to the export limit and otherwise curtailed. No ageing, no tariffs, no grid charging.
 */
import { altitude, azimuth, dayOfYear, MONTH_DAYS } from '../weather/solar.js';

const R = Math.PI / 180;
export const HOURS = 8760;

/** kW per installed kW for each hour of the year (Float64Array 8760). opts: { place: { lat, lon, tz }, tilt, azimuth (deg from north, 180 = south), pr, albedo, hours?: { ghi, dni, dhi }, yearYield? (kWh/kW, without a file) } */
export function pvProfile({ place, tilt = 30, azimuth: az = 180, pr = 0.8, albedo = 0.2, hours = null, yearYield = 1000 }) {
  const out = new Float64Array(HOURS), cb = Math.cos(tilt * R), sb = Math.sin(tilt * R);
  let sum = 0;
  for (let i = 0; i < HOURS; i++) {
    const day = Math.floor(i / 24), clock = (i % 24) + 0.5, alt = altitude(place, day, clock);
    if (!(alt > 0)) continue;
    const sa = azimuth(place, day, clock), sh = Math.sin(alt * R), cosT = Math.max(0, sh * cb + Math.cos(alt * R) * sb * Math.cos((sa - az) * R));
    if (hours) {
      const ghi = hours.ghi[i], dni = hours.dni[i], dhi = hours.dhi[i];
      const g = (Number.isFinite(dni) ? dni : 0) * cosT + (Number.isFinite(dhi) ? dhi : 0) * (1 + cb) / 2 + (Number.isFinite(ghi) ? ghi : 0) * albedo * (1 - cb) / 2;
      out[i] = Math.max(0, g) / 1000 * pr;
    } else { out[i] = 1353 * Math.pow(0.7, Math.pow(1 / Math.max(sh, 0.02), 0.678)) * cosT; sum += out[i]; }
  }
  if (!hours && sum > 0) { const k = yearYield / sum; for (let i = 0; i < HOURS; i++) out[i] *= k; }
  return out;
}

/** Round daily shapes (24 weights, hour 0 first). They are ours, for a first look: NOT measured profiles and not any standard's load profile. */
export const DAY_SHAPES = {
  flat: new Array(24).fill(1),
  home: [0.5, 0.4, 0.4, 0.4, 0.4, 0.5, 0.9, 1.3, 1.1, 0.8, 0.7, 0.8, 1.0, 0.9, 0.8, 0.8, 1.0, 1.5, 1.9, 2.0, 1.8, 1.4, 1.0, 0.7],
  office: [0.3, 0.3, 0.3, 0.3, 0.3, 0.4, 0.7, 1.2, 1.7, 1.9, 2.0, 2.0, 1.8, 1.9, 2.0, 1.9, 1.7, 1.2, 0.8, 0.5, 0.4, 0.3, 0.3, 0.3],
  works: [0.6, 0.6, 0.6, 0.6, 0.6, 0.8, 1.4, 1.6, 1.6, 1.6, 1.6, 1.5, 1.4, 1.6, 1.6, 1.6, 1.4, 1.0, 0.7, 0.6, 0.6, 0.6, 0.6, 0.6],
};
/** A year of hourly load (kW) from a yearly energy and a daily shape, or from 8760 numbers of the person's own. */
export function loadProfile({ yearKwh = 0, shape = 'flat', values = null }) {
  const out = new Float64Array(HOURS);
  if (values && values.length >= HOURS) { for (let i = 0; i < HOURS; i++) out[i] = Math.max(0, Number(values[i]) || 0); return out; }
  const w = Array.isArray(shape) && shape.length === 24 ? shape : DAY_SHAPES[shape] || DAY_SHAPES.flat, s = w.reduce((a, v) => a + v, 0), k = yearKwh / (365 * s);
  for (let i = 0; i < HOURS; i++) out[i] = w[i % 24] * k;
  return out;
}
/** Numbers from a text file: one per line, or the last column of a CSV; a header line is skipped. → { ok, values, n } */
export function parseSeries(text) {
  const vals = [];
  for (const line of String(text).split(/\r\n|\n|\r/)) { const cells = line.split(/[,;\t]/).map((c) => c.trim()).filter((c) => c !== ''); if (!cells.length) continue; const v = Number(cells[cells.length - 1]); if (Number.isFinite(v)) vals.push(v); else if (vals.length) return { ok: false, n: vals.length }; }
  return { ok: vals.length === HOURS || vals.length === 8784, values: vals.slice(0, HOURS), n: vals.length };
}

/**
 * One year. p = { pvKw, gen (kW per kW, 8760), load (kW, 8760), batteryKwh = 0, batteryKw = batteryKwh/2, effCharge = 0.95, effDischarge = 0.95,
 *                 socMin = 0.1, exportLimitKw = Infinity, inverterKw = Infinity }
 * → { pv, load, direct, charged, discharged, exported, imported, curtailed, batteryLoss, selfSufficiency, selfConsumption, cycles,
 *     peakImport, peakExport, monthly: [12 × { pv, load, imported, exported }], socEnd, closure }   energies in kWh
 */
export function simulate(p) {
  const n = HOURS, cap = Math.max(0, p.batteryKwh || 0), pw = p.batteryKw != null ? Math.max(0, p.batteryKw) : cap / 2, ec = p.effCharge ?? 0.95, ed = p.effDischarge ?? 0.95;
  const floor = cap * (p.socMin ?? 0.1), lim = p.exportLimitKw ?? Infinity, inv = p.inverterKw ?? Infinity;
  let soc = floor, pv = 0, load = 0, direct = 0, charged = 0, discharged = 0, exported = 0, imported = 0, curtailed = 0, peakImport = 0, peakExport = 0;
  const monthly = Array.from({ length: 12 }, () => ({ pv: 0, load: 0, imported: 0, exported: 0 })), soc0 = soc;
  let m = 0, left = MONTH_DAYS[0] * 24;
  for (let i = 0; i < n; i++) {
    if (left === 0) { m++; left = MONTH_DAYS[m] * 24; } left--;
    const raw = Math.max(0, p.gen[i] * p.pvKw), g = Math.min(raw, inv), l = Math.max(0, p.load[i]);
    let cut = raw - g, use = Math.min(g, l), surplus = g - use, short = l - use, ex = 0, im = 0;
    if (surplus > 0 && cap > 0) { const c = Math.min(surplus, pw, (cap - soc) / ec); soc += c * ec; charged += c; surplus -= c; }
    if (short > 0 && cap > 0) { const d = Math.min(short, pw, (soc - floor) * ed); soc -= d / ed; discharged += d; short -= d; }
    ex = Math.min(surplus, lim); cut += surplus - ex; im = short;
    pv += raw; load += l; direct += use; exported += ex; imported += im; curtailed += cut;
    if (im > peakImport) peakImport = im; if (ex > peakExport) peakExport = ex;
    const mo = monthly[m]; mo.pv += raw; mo.load += l; mo.imported += im; mo.exported += ex;
  }
  const stored = soc - soc0, batteryLoss = charged - discharged - stored;
  return { pv, load, direct, charged, discharged, exported, imported, curtailed, batteryLoss, stored, selfSufficiency: load > 0 ? 1 - imported / load : 0, selfConsumption: pv > 0 ? (direct + charged) / pv : 0,
    cycles: cap > 0 ? discharged / ed / (cap * (1 - (p.socMin ?? 0.1)) || 1) : 0, peakImport, peakExport, monthly, socEnd: soc,
    closure: Math.abs(pv - direct - charged - exported - curtailed) + Math.abs(load - direct - discharged - imported) };
}

/**
 * Sizing table. → { rows: [{ pvKw, batteryKwh, selfSufficiency, selfConsumption, imported, exported, cost? }], pick }
 * pick = the row that reaches `target` (share of the load covered) at the least cost when the person gave costs (their own figures, per kW
 * and per kWh), otherwise with the smallest array and then the smallest battery; null when no row reaches it.
 */
export function size({ gen, load, pvSizes, batterySizes, target = 0.6, costPerKw = null, costPerKwh = null, ...rest }) {
  const rows = [];
  for (const pvKw of pvSizes) for (const batteryKwh of batterySizes) {
    const r = simulate({ ...rest, gen, load, pvKw, batteryKwh, batteryKw: rest.batteryHours > 0 ? batteryKwh / rest.batteryHours : undefined });
    const row = { pvKw, batteryKwh, selfSufficiency: r.selfSufficiency, selfConsumption: r.selfConsumption, imported: r.imported, exported: r.exported, pv: r.pv };
    if (costPerKw != null && costPerKwh != null) row.cost = pvKw * costPerKw + batteryKwh * costPerKwh;
    rows.push(row);
  }
  const good = rows.filter((r) => r.selfSufficiency >= target - 1e-12);
  good.sort((a, b) => (a.cost != null ? a.cost - b.cost : a.pvKw - b.pvKw || a.batteryKwh - b.batteryKwh));
  return { rows, pick: good[0] || null, best: rows.reduce((a, r) => (r.selfSufficiency > a.selfSufficiency ? r : a), rows[0]) };
}
export { dayOfYear };
