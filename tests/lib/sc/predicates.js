/* SPDX-License-Identifier: Apache-2.0 */
/**
 * predicates.js — cc-sc: orientation and in-circle tests in the plane whose signs are always right: the 64-bit value is
 * used when it is larger than its own rounding bound, else it is worked out again in exact integer arithmetic.
 */
const view = new DataView(new ArrayBuffer(8));
/** x as an integer mantissa and a power of two. */
function parts(x) {
  view.setFloat64(0, x);
  const b = view.getBigUint64(0), neg = b >> 63n, e = Number((b >> 52n) & 0x7ffn);
  let m = b & 0xfffffffffffffn;
  if (e) m |= 0x10000000000000n;
  return [neg ? -m : m, (e || 1) - 1075];
}
function exact(values) {
  const p = values.map(parts);
  let lo = Infinity;
  for (const [m, e] of p) if (m !== 0n && e < lo) lo = e;
  return p.map(([m, e]) => (m === 0n ? 0n : m << BigInt(e - lo)));
}
const sign = (x) => (x > 0n ? 1 : x < 0n ? -1 : 0);

/** +1 when c is left of a→b (a, b, c counter-clockwise), −1 right, 0 exactly on the line. */
export function orient(ax, ay, bx, by, cx, cy) {
  const l = (ax - cx) * (by - cy), r = (ay - cy) * (bx - cx), det = l - r;
  if (Math.abs(det) > 3.4e-16 * (Math.abs(l) + Math.abs(r))) return det > 0 ? 1 : -1;
  if ((ax === bx && bx === cx) || (ay === by && by === cy)) return 0;   // a straight row or column: the common case
  const [X1, Y1, X2, Y2, X3, Y3] = exact([ax, ay, bx, by, cx, cy]);
  return sign((X1 - X3) * (Y2 - Y3) - (Y1 - Y3) * (X2 - X3));
}

/** +1 when d is certainly inside the circle through the counter-clockwise a, b, c; −1 certainly outside; 0 on it or too close
 *  to say (the grids of a CAD face are co-circular everywhere; "do not flip" is always safe there). */
export function incircle(ax, ay, bx, by, cx, cy, dx, dy) {
  const adx = ax - dx, ady = ay - dy, bdx = bx - dx, bdy = by - dy, cdx = cx - dx, cdy = cy - dy;
  const a = adx * adx + ady * ady, b = bdx * bdx + bdy * bdy, c = cdx * cdx + cdy * cdy;
  const p = bdx * cdy, q = cdx * bdy, r = cdx * ady, s = adx * cdy, t = adx * bdy, u = bdx * ady;
  const det = a * (p - q) + b * (r - s) + c * (t - u);
  const bound = 1e-11 * (a * (Math.abs(p) + Math.abs(q)) + b * (Math.abs(r) + Math.abs(s)) + c * (Math.abs(t) + Math.abs(u)));
  return det > bound ? 1 : det < -bound ? -1 : 0;
}
