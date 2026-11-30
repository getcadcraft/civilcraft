/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rdii.js — dry-weather flow and rainfall-derived inflow and infiltration (WaterWorks sewer, WN.18). DOM-free, no imports.
 *
 * RTK unit hydrographs (the form EPA SWMM 5 uses for RDII, Reference Manual Vol. I; and the standard sanitary-sewer RDII method): a sewershed of area A has up to
 * three triangular hydrographs, each with R (the fraction of the rain that gets into the sewer), T (hours to the peak) and K (the recession time as a multiple of T).
 * One triangle of unit area is 1/(T(1+K)/2) high at its peak: u(t) = 2 t / (T² (1 + K)) rising, 2 (T(1+K) − t) / (K T² (1 + K)) falling, zero after T(1+K).
 *   Q(t) = A Σ_j R_j ∫ i(τ) u_j(t − τ) dτ                 (i the rain intensity; steady rain i gives Q = A Σ R_j i)
 * rdiiSeries({ area, rtk: [{ R, T, K }…] }, rain, { units, dt, end }) → [[t s, flow]]  rain = [[s, in/h | mm/h]] held until the next point; area in ac | ha; flow ft³/s | m³/s
 *
 * Dry-weather flow: dwf = { avg (flow), pattern: [24 hourly multipliers, mean about 1] } → dwfAt(dwf, tSeconds).
 * Population: peopleFromUnits(units, perUnit) and the average flow of a population in design.js.
 */
import { stepValue } from './hydrology.js';

export function triangle(T, K) { return { T, K, base: T * (1 + K) }; }
export function triangleOrdinate(tr, t) {          // 1/hour units: per hour of time
  if (t <= 0 || t >= tr.base) return 0;
  return t <= tr.T ? (2 * t) / (tr.T * tr.T * (1 + tr.K)) : (2 * (tr.base - t)) / (tr.K * tr.T * tr.T * (1 + tr.K));
}

export function rdiiSeries(shed, rain, { units = 'ft', dt = 300, end = 86400 } = {}) {
  const ft = units !== 'm', toLen = ft ? 1 / 12 : 1 / 1000, A = shed.area * (ft ? 43560 : 1e4);
  const n = Math.ceil(end / dt) + 1, rate = new Array(n);                          // rain length per second on the grid (the value held at the step start)
  for (let k = 0; k < n; k++) rate[k] = (stepValue(rain, (k + 0.5) * dt - dt / 2 + 1e-9) * toLen) / 3600;
  const out = [];
  const tris = (shed.rtk || []).filter((r) => r && r.R > 0 && r.T > 0).map((r) => ({ R: r.R, tr: triangle(r.T * 3600, r.K > 0 ? r.K : 1) }));
  for (let k = 0; k < n; k++) {
    const t = k * dt; let q = 0;
    for (const { R, tr } of tris) {
      // sum over rain steps m (rain constant over [m dt, (m+1) dt]); ∫ u over the part of the step = exact via the triangle's cumulative form
      const cum = (x) => { if (x <= 0) return 0; if (x >= tr.base) return 1; const T = tr.T, K = tr.K; return x <= T ? (x * x) / (T * T * (1 + K)) : 1 - ((tr.base - x) * (tr.base - x)) / (K * T * T * (1 + K)); };
      const m1 = Math.min(k, n - 1), m0 = Math.max(0, Math.floor((t - tr.base) / dt) - 1);
      for (let m = m0; m <= m1; m++) {
        const a = t - (m + 1) * dt, b = t - m * dt;                                  // time since the rain at the end and at the start of the step
        q += R * rate[m] * (cum(b) - cum(a));                              // ∫ i u dτ over the step = i (cum(b) − cum(a)); cum is the dimensionless area
      }
    }
    out.push([t, q * A]);
  }
  return out;
}

export function dwfAt(dwf, t) {
  if (!dwf) return 0;
  const hr = Math.floor((t / 3600) % 24), p = dwf.pattern && dwf.pattern.length ? dwf.pattern[Math.min(dwf.pattern.length - 1, hr * dwf.pattern.length / 24 | 0)] : 1;
  return (dwf.avg || 0) * (Number.isFinite(p) ? p : 1);
}
export const peopleFromUnits = (units, perUnit = 3.0) => units * perUnit;
