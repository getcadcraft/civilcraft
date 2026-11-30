/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ground.js — heat flow through a floor slab on the ground, by the EN ISO 13370 slab-on-ground formulas (0.12 SU.1979). Host-free, 64-bit.
 * Slab on ground only: a suspended floor, a heated basement and edge insulation are NOT modelled (the report says so).
 *
 *   slab({ area, perimeter, wall, lambda, rFloor }) → { B, dt, U, Hg }
 *       B' = area / (perimeter / 2) (characteristic dimension, the whole building's floor and its exposed perimeter)
 *       dt = wall + lambda (Rsi + rFloor + Rse)                      (equivalent thickness; Rsi 0.17, Rse 0.04 m²K/W)
 *       U  = 2 lambda / (π B' + dt) · ln(π B' / dt + 1)   when dt < B'   (uninsulated or moderately insulated)
 *          = lambda / (0.457 B' + dt)                      otherwise      (well insulated)
 *       Hg = area · U   (W/K, steady)
 *   periodic({ perimeter, lambda, dt, depth }) → Hpe = 0.37 · perimeter · lambda · ln(depth / dt + 1)   (W/K, the yearly swing of the outside temperature)
 *   virtualGround(monthly[12], { Hg, Hpe, lag = 1 }) → Float64Array(12)   the temperature a steady calculation must see below the floor in each month so that
 *       it reproduces the monthly flow: mean + (Hpe / Hg)(θe of `lag` months before − mean), the ratio held at 1 at most
 *   SOILS: clay (λ 1.5, depth 2.2), sand (2.0, 3.2), rock (3.5, 4.2)   the three soil groups, conductivity W/mK and periodic penetration depth m
 *   uEquiv(c, B, z, U) → the EN 12831-1 fitted formula  a / (b + (c1 + B')^n1 + (c2 + z)^n2 + (c3 + U)^n3) + d  with the nine constants c the designer
 *       supplies from the standard's table (they are not shipped); null when a constant is missing or the result is not a positive number
 */
export const SOILS = Object.freeze({ clay: Object.freeze({ lambda: 1.5, depth: 2.2 }), sand: Object.freeze({ lambda: 2.0, depth: 3.2 }), rock: Object.freeze({ lambda: 3.5, depth: 4.2 }) });
export const RSI_DOWN = 0.17, RSE = 0.04;

export function slab({ area, perimeter, wall = 0.3, lambda = 2.0, rFloor = 0 }) {
  if (!(area > 0) || !(perimeter > 0) || !(lambda > 0)) return null;
  const B = area / (0.5 * perimeter), dt = wall + lambda * (RSI_DOWN + Math.max(0, rFloor) + RSE);
  const U = dt < B ? ((2 * lambda) / (Math.PI * B + dt)) * Math.log((Math.PI * B) / dt + 1) : lambda / (0.457 * B + dt);
  return { B, dt, U, Hg: area * U };
}
export function periodic({ perimeter, lambda = 2.0, dt, depth = 3.2 }) {
  if (!(perimeter > 0) || !(dt > 0)) return 0;
  return 0.37 * perimeter * lambda * Math.log(depth / dt + 1);
}
export function virtualGround(monthly, { Hg, Hpe, lag = 1 }) {
  const mean = monthly.reduce((s, x) => s + x, 0) / 12, k = Hg > 0 ? Math.min(1, Math.max(0, Hpe / Hg)) : 0;
  return Float64Array.from({ length: 12 }, (_, m) => mean + k * (monthly[(m - lag + 12) % 12] - mean));
}
const KEYS = ['a', 'b', 'c1', 'c2', 'c3', 'n1', 'n2', 'n3', 'd'];
export function uEquiv(c, B, z, U) {
  if (!c || KEYS.some((k) => !Number.isFinite(Number(c[k])))) return null;
  const v = c.a / (c.b + Math.pow(c.c1 + B, c.n1) + Math.pow(c.c2 + Math.max(0, z), c.n2) + Math.pow(c.c3 + U, c.n3)) + c.d;
  return Number.isFinite(v) && v > 0 ? v : null;
}
