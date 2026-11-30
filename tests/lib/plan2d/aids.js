/* SPDX-License-Identifier: Apache-2.0 */
/**
 * aids.js — drafting aids for plan drawing (cc-plan2d, 0.12 PLAN2D.7). DOM-free, no host imports, plain numbers (64-bit).
 *
 *   rect3(a, b, c) → [p0, p1, p2, p3] | null
 *        The 3-point rectangle: a is the first corner, a to b is one side (its length and angle), c says how far out the other
 *        side goes and on which side of a to b. The width is the distance of c from the line a to b.
 *   segLabel(a, b, unit) → { x, y, rot, along } the anchor of a length label by a segment: its middle, the text turned to read
 *        left to right, `off` = the unit normal the label sits on (so a label can stand clear of the line).
 *   nearestParallel(seg, others, opts) → { id, gap, centre, from, to } | null
 *        The closest segment that runs parallel to seg (within opts.angle, default 0.5 degrees) and overlaps it along its
 *        length. `centre` = distance between the centre lines, `gap` = centre minus both half thicknesses (never below 0).
 *        seg and each other: { a: {x, y}, b: {x, y}, t?: thickness, id? }. from / to = the middle of seg's overlap and the
 *        point straight across on the other one (the ends of the dimension line).
 *   alongDirection(from, toward, dist) → point  dist along the way from `from` to `toward` (a typed move: M, then 500).
 */

const fin = Number.isFinite;

export function rect3(a, b, c) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
  if (!(L > 1e-12) || ![a.x, a.y, b.x, b.y, c.x, c.y].every(fin)) return null;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const w = (c.x - a.x) * nx + (c.y - a.y) * ny;
  if (!(Math.abs(w) > 1e-12)) return null;
  return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: b.x + nx * w, y: b.y + ny * w }, { x: a.x + nx * w, y: a.y + ny * w }];
}

export function segLabel(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
  // read left to right: turn by half a turn when the line runs leftward, and keep it in (-90, 90]
  let r = Math.atan2(dy, dx);
  if (r > Math.PI / 2 + 1e-9) r -= Math.PI; else if (r <= -Math.PI / 2 + 1e-9) r += Math.PI;
  const n = L > 1e-12 ? { x: -Math.sin(r), y: Math.cos(r) } : { x: 0, y: 1 };   // up from the reading direction
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rot: r, off: n, length: L };
}

export function nearestParallel(seg, others, opts = {}) {
  const tol = (opts.angle ?? 0.5) * Math.PI / 180;
  const dx = seg.b.x - seg.a.x, dy = seg.b.y - seg.a.y, L = Math.hypot(dx, dy);
  if (!(L > 1e-12)) return null;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  let best = null;
  for (const o of others || []) {
    if (!o || o === seg || (o.id !== undefined && o.id === seg.id)) continue;
    const ex = o.b.x - o.a.x, ey = o.b.y - o.a.y, M = Math.hypot(ex, ey);
    if (!(M > 1e-12)) continue;
    const sin = Math.abs(ux * ey - uy * ex) / M;
    if (sin > Math.sin(tol) || ux * ex + uy * ey === 0) continue;
    // positions along seg of the other's ends, and its distance across
    const s1 = (o.a.x - seg.a.x) * ux + (o.a.y - seg.a.y) * uy, s2 = (o.b.x - seg.a.x) * ux + (o.b.y - seg.a.y) * uy;
    const lo = Math.max(0, Math.min(s1, s2)), hi = Math.min(L, Math.max(s1, s2));
    if (hi - lo < -1e-9) continue;   // they do not face each other
    const d1 = (o.a.x - seg.a.x) * nx + (o.a.y - seg.a.y) * ny, d2 = (o.b.x - seg.a.x) * nx + (o.b.y - seg.a.y) * ny;
    const d = (d1 + d2) / 2, centre = Math.abs(d);
    const gap = Math.max(0, centre - (seg.t || 0) / 2 - (o.t || 0) / 2);
    if (centre < 1e-9) continue;
    if (!best || centre < best.centre) {
      const mid = hi >= lo ? (lo + hi) / 2 : L / 2;
      const from = { x: seg.a.x + ux * mid, y: seg.a.y + uy * mid };
      best = { id: o.id, gap, centre, from, to: { x: from.x + nx * d, y: from.y + ny * d } };
    }
  }
  return best;
}

export function alongDirection(from, toward, dist) {
  const dx = toward.x - from.x, dy = toward.y - from.y, L = Math.hypot(dx, dy);
  if (!(L > 1e-12) || !fin(dist)) return null;
  return { x: from.x + dx / L * dist, y: from.y + dy / L * dist };
}
