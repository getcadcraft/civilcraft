/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stemwalls.js — the dome's stem wall as plan walls (0.12 DOME.11, lane bim). DOM-free, plain numbers.
 *
 * BimCraft's Door and Window tools host only on BimCraft's own walls: straight walls and curved walls whose plan is an ARC (a wall with a Bulge: DXF bulge b = tan(theta / 4),
 * counter-clockwise positive, at most 270 degrees a wall). The stem wall is a ring of concrete of the stem's height and thickness under the dome. This module finds that ring's
 * centre line and cuts it into the walls BimCraft can hold:
 *   round plan  : a circle of the concrete's centre radius, TWO half-circle arcs (bulge 1; one arc could not close a circle: 270 degrees is BimCraft's most);
 *   long plan   : two half-circle arcs (bulge 1) and two straight walls between them;
 *   oval plan   : the centre line is the ellipse moved in along its normal by foam + half the concrete (an offset of an ellipse is not an ellipse), cut into N arcs, each the circle
 *                 through its two ends and the curve's own point half way between them, the ends spaced by equal length along the curve, N the smallest multiple of 4 (4, 8 ... 96)
 *                 for which no point of the true curve is more than `tol` mm from its arc (default 5 mm); the number reached and the largest gap found are returned.
 *   joined domes, a ring-shaped dome (torus), no stem wall: refused with a reason (`reason`), nothing is made.
 * Walls are listed counter-clockwise, so the outside of the dome is on the RIGHT of each wall (BimCraft `extSide: 'right'`); each ends where the next begins, so BimCraft's own
 * join closes the ring with no gap and no overlap (BimCraft mitres the ends; an arc meeting an arc at the same tangent is a straight-through join).
 *
 * nativeStem(result, opts) → { elements, info }: the element list with the `stem` element replaced by one element per wall, each marked `native: 'wall'` with
 *   `wall: { a, b, bulge, height, thickness }` as the entry's front wall is (hosts that do not know the mark simply have no pieces to draw), `qty.volume` the stem's concrete
 *   shared by length (so the sum is the engine's stem concrete), `props.StemWall: 'n of N'`. The engine's own quantities do not change: nothing here touches them.
 * Where a door or window element of the generator stands on the stem, `stemHostFor` names the wall it goes through.
 *
 * Sources: the DXF bulge and the three-point circle are textbook geometry (any analytic geometry text); the offset of an ellipse along its normal is the parallel curve
 * (a - off ...) formula x = a cos t - off cos t / s, s = hypot(cos t / a, sin t / b) (the unit normal is (cos t / a, sin t / b) / s).
 */
import { unitsOf } from './freebuild.js';

/** The kind the dome's stem wall pieces carry (CadCraft_Dome.WallKind): BimCraft picks them as one wall and asks before deleting it. */
export const STEM_KIND = 'Dome stem wall';
const TAU = 2 * Math.PI;
const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);

/** The circle through three plan points → { c: [x, y], r } or null when they are in a line. */
export function circleThrough(p, q, s) {
  const ax = p[0], ay = p[1], bx = q[0], by = q[1], cx = s[0], cy = s[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { c: [ux, uy], r: Math.hypot(ax - ux, ay - uy) };
}
/** The DXF bulge of the counter-clockwise arc from p to s through q (q between them): tan(theta / 4), theta the angle the arc turns; 0 for a line. */
export function bulgeThrough3(p, q, s) {
  const k = circleThrough(p, q, s);
  if (!k) return 0;
  const chord = dist(p, s), theta = 2 * Math.asin(Math.min(1, chord / (2 * k.r)));   // the minor arc; arcs here are far smaller than a half circle
  const cross = (s[0] - p[0]) * (q[1] - p[1]) - (s[1] - p[1]) * (q[0] - p[0]);   // q to the right of p -> s (cross < 0): counter-clockwise round the inside
  return (cross < 0 ? 1 : -1) * Math.tan(theta / 4);
}

/** The centre line of the stem's concrete at parameter t of an ellipse a x b, moved in by `off`. */
function ovalPoint(a, b, off, t) {
  const c = Math.cos(t), s = Math.sin(t), g = Math.hypot(c / a, s / b);
  return [a * c - off * (c / a) / g, b * s - off * (s / b) / g];
}

/** The oval's walls: N arcs, N from 4 up in steps of 4 until the largest gap is within tol. → { walls, maxGap, arcs } */
export function ovalArcs(a, b, off, tol = 5, maxN = 96) {
  const M = 4000, pts = [], cum = [0];
  for (let i = 0; i <= M; i++) pts.push(ovalPoint(a, b, off, (TAU * i) / M));
  for (let i = 1; i <= M; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const total = cum[M];
  const tAt = (len) => {   // the parameter at a length along the curve (bisection on the cumulative table)
    let lo = 0, hi = M;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= len) lo = m; else hi = m; }
    return (TAU * (lo + (len - cum[lo]) / ((cum[hi] - cum[lo]) || 1))) / M;
  };
  let best = null;
  for (let N = 4; N <= maxN; N += 4) {
    const ts = []; for (let k = 0; k <= N; k++) ts.push(k === N ? TAU : tAt((total * k) / N));
    const walls = []; let gap = 0;
    for (let k = 0; k < N; k++) {
      const A = ovalPoint(a, b, off, ts[k]), B = k === N - 1 ? ovalPoint(a, b, off, TAU) : ovalPoint(a, b, off, ts[k + 1]), tm = (ts[k] + ts[k + 1]) / 2, Mm = ovalPoint(a, b, off, tm);
      const circ = circleThrough(A, Mm, B), bulge = bulgeThrough3(A, Mm, B);
      walls.push({ a: A, b: B, bulge });
      if (circ) for (let j = 1; j < 20; j++) { const P = ovalPoint(a, b, off, ts[k] + ((ts[k + 1] - ts[k]) * j) / 20); gap = Math.max(gap, Math.abs(Math.hypot(P[0] - circ.c[0], P[1] - circ.c[1]) - circ.r)); }
    }
    best = { walls, maxGap: gap, arcs: N };
    if (gap <= tol) break;
  }
  // close the ring exactly: the last wall ends where the first begins
  best.walls[best.walls.length - 1].b = best.walls[0].a.slice();
  return best;
}

/**
 * The stem wall of a design as plan walls. → { ok: true, kind, walls: [{ a, b, bulge }], thickness, height, centre (radius of a round centre line or null), arcs, straights, maxGap, perimeter }
 * or { ok: false, reason: 'none' | 'joined' | 'torus' | 'thin' }. `design` is result.design; `stem` the stem element (for the figures it states).
 */
export function stemRing(design, stem, opts = {}) {
  const d = design, tol = opts.tol > 0 ? opts.tol : 5;
  if (d.shape === 'torus') return { ok: false, reason: 'torus' };
  if (!(d.stem > 0) || !stem) return { ok: false, reason: 'none' };
  if (Array.isArray(d.joined) && d.joined.length > 0) return { ok: false, reason: 'joined' };
  const tb = Number(stem.props && stem.props.ThicknessMm) || d.shell + d.thicken, height = Number(stem.props && stem.props.HeightMm) || d.stem;
  const off = d.foam + tb / 2;
  const plan = d.plan === 'oval' || d.plan === 'long' ? d.plan : 'round';
  const u = unitsOf(d, [])[0];
  let walls = [], arcs = 0, straights = 0, maxGap = 0, centre = null;
  if (plan === 'oval' && u.b < u.a - 1e-6) {
    const rb = u.b - off, ra = u.a - off;
    if (rb < tb) return { ok: false, reason: 'thin' };
    const f = ovalArcs(u.a, u.b, off, tol);
    walls = f.walls; arcs = f.arcs; maxGap = f.maxGap;
  } else {
    const rc = u.a - off;
    if (!(rc > tb)) return { ok: false, reason: 'thin' };
    centre = rc;
    if (plan === 'long' && u.S > 0) {
      const S = u.S / 2;
      walls = [{ a: [S, -rc], b: [S, rc], bulge: 1 }, { a: [S, rc], b: [-S, rc], bulge: 0 }, { a: [-S, rc], b: [-S, -rc], bulge: 1 }, { a: [-S, -rc], b: [S, -rc], bulge: 0 }];
      arcs = 2; straights = 2;
    } else {
      walls = [{ a: [rc, 0], b: [-rc, 0], bulge: 1 }, { a: [-rc, 0], b: [rc, 0], bulge: 1 }];
      arcs = 2;
    }
  }
  const cx = u.cx || 0, cy = u.cy || 0;
  walls = walls.map((w) => ({ a: [w.a[0] + cx, w.a[1] + cy], b: [w.b[0] + cx, w.b[1] + cy], bulge: w.bulge }));
  const len = (w) => (w.bulge ? (dist(w.a, w.b) * (Math.atan(Math.abs(w.bulge)) * 4)) / (2 * Math.sin(Math.atan(Math.abs(w.bulge)) * 2)) : dist(w.a, w.b));
  const lens = walls.map(len), perimeter = lens.reduce((t, x) => t + x, 0);
  return { ok: true, kind: plan === 'oval' && u.b < u.a - 1e-6 ? 'oval' : plan === 'long' && u.S > 0 ? 'long' : 'round', walls: walls.map((w, i) => ({ ...w, length: lens[i] })), thickness: tb, height, centre, arcs, straights, maxGap, perimeter };
}

/** The element list with the stem element replaced by one native wall element per wall of the ring; `info` is stemRing's answer (with `count`). The list is a new array. */
export function nativeStem(result, opts = {}) {
  const els = result.built.elements, si = els.findIndex((e) => e.key === 'stem');
  const ring = stemRing(result.design, si >= 0 ? els[si] : null, opts);
  if (!ring.ok) return { elements: els, info: ring };
  const stem = els[si], total = stem.qty && Number.isFinite(stem.qty.volume) ? stem.qty.volume : 0, N = ring.walls.length;
  const made = ring.walls.map((w, i) => ({
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    ...stem, key: 'stemwall' + (i + 1), name: 'Stem wall ' + (i + 1), objectType: 'Stem wall ' + (i + 1), pieces: [], native: 'wall',
    wall: { a: w.a, b: w.b, bulge: w.bulge, height: ring.height, thickness: ring.thickness },
    props: { ...(stem.props || {}), StemWall: (i + 1) + ' of ' + N, WallKind: STEM_KIND, StemWallPieces: N },   // 0.12.1 DOME.27: the dome's stem wall is a kind of wall of its own (Pset CadCraft_Dome WallKind)
    qty: { ...(stem.qty || {}), volume: ring.perimeter > 0 ? (total * w.length) / ring.perimeter : 0 },
  }));
  return { elements: [...els.slice(0, si), ...made, ...els.slice(si + 1)], info: { ...ring, count: N } };
}

/** Distance from a plan point to a wall of the ring (an arc or a line), and the same for the whole centre line. */
export function distToWall(w, p) {
  if (!w.bulge) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dy) / L2)) : 0;
    return Math.hypot(p[0] - (w.a[0] + t * dx), p[1] - (w.a[1] + t * dy));
  }
  const chord = dist(w.a, w.b), th = 4 * Math.atan(Math.abs(w.bulge)), r = chord / (2 * Math.sin(th / 2));
  const mx = (w.a[0] + w.b[0]) / 2, my = (w.a[1] + w.b[1]) / 2, ux = (w.b[0] - w.a[0]) / chord, uy = (w.b[1] - w.a[1]) / chord, h = r * Math.cos(th / 2);
  const sgn = w.bulge > 0 ? 1 : -1;
  // the centre is on the LEFT of a -> b for bulge > 0 (the arc bulges to the right), on the right for bulge < 0
  const ctr = sgn > 0 ? [mx - uy * h, my + ux * h] : [mx + uy * h, my - ux * h];
  const a0 = Math.atan2(w.a[1] - ctr[1], w.a[0] - ctr[0]), ap = Math.atan2(p[1] - ctr[1], p[0] - ctr[0]);
  let rel = sgn > 0 ? ap - a0 : a0 - ap; rel = ((rel % TAU) + TAU) % TAU;
  if (rel <= th) return Math.abs(Math.hypot(p[0] - ctr[0], p[1] - ctr[1]) - r);
  return Math.min(dist(p, w.a), dist(p, w.b));
}

/** The index in `elements` of the stem wall element a door or window standing on the stem goes through (nearest wall to the opening's centre), or -1. */
export function stemHostFor(elements, box, stemHeight) {
  if (!box || !(box.z0 < stemHeight - 1)) return -1;
  let best = -1, bestD = Infinity;
  elements.forEach((e, i) => { if (e.native === 'wall' && e.wall && /^stemwall/.test(e.key)) { const dd = distToWall(e.wall, [box.cx, box.cy]); if (dd < bestD) { bestD = dd; best = i; } } });
  return best;
}
