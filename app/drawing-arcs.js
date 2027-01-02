/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drawing-arcs.js: the geometry behind the Drawing tab's tangent arc, arc between elements (fillet) and circle by radius (0.15 FX.1075, s-2678). No DOM;
 * bin/test-civilcraft-arcs-1211.mjs drives it. Arcs are the feature line's own bulge (b = tan(sweep / 4), + = counter-clockwise), exactly as drawing.js.
 *
 *   endsOf(f) → [{ x, y, dir, end: 'start' | 'end', i }]       the free ends of an OPEN line, arc, polyline or feature line; dir = the direction a line
 *                                                              continuing from that end would travel (outward), radians, + = counter-clockwise from east
 *   nearestEnd(features, x, y, tol) → { f, x, y, dir, end, d } | null
 *   tangentArcTo(p, dir, q) → { pts, end: { x, y, dir } } | { problem }          an arc leaving p along dir, ending on q
 *   tangentArcBy(p, dir, r, { length | deflection }, left) → same                a radius, then a length (units) or a deflection angle (radians)
 *   circleFromRadius(c, text) → { r } | { problem }                              "12.5", "R 12.5", "D 25"
 *   segElement(f, i) → { kind: 'line' | 'arc', a, b, c?, r?, sg?, sa? }          segment i of a line-like feature as one element
 *   fillet(e1, e2, R, pick1, pick2) → { ok: true, c, T1, T2, tau1, tau2, sweep, pts } | { ok: false, why }
 *   trimElement(e, T, k) → { ok, keepEnd: 'a' | 'b', a, b, bulge? } | { ok: false }     the element cut (or lengthened) to the tangent point T, keeping the side k points to
 *   applyFillet(feature list, { f1, i1, f2, i2, R, trim: 'none' | 'both' | 'first', pick1, pick2 }) → { ok, arc, edits: [{ id, pts }], skipped: [..] } | { ok: false, why }
 */
import { arcOf, segments, pointOnSeg } from './featureline.js';
import { readCommas } from './units.js';

const TAU = Math.PI * 2, EPS = 1e-9;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const d2 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const wrap = (a, centre) => { let v = (a - centre + Math.PI) % TAU; if (v < 0) v += TAU; return v - Math.PI + centre; };   // a into [centre - pi, centre + pi)
const rot90 = (v) => ({ x: -v.y, y: v.x });

// ------------------------------------------------------------------------------------------------ the free ends
/** Direction of the feature's travel at the end of segment i (u = 1) or the start (u = 0). */
function dirAt(f, i, u) { const j = (i + 1) % f.pts.length; return pointOnSeg(f.pts[i], f.pts[j], f.pts[i].b, u).dir; }
export function endsOf(f) {
  if (!f || f.closed || !Array.isArray(f.pts) || f.pts.length < 2) return [];
  const n = f.pts.length, out = [];
  const s = f.pts[0], e = f.pts[n - 1];
  if (fin(s?.x) && fin(s?.y) && segments(f).length) out.push({ x: s.x, y: s.y, dir: dirAt(f, 0, 0) + Math.PI, end: 'start', i: 0 });
  if (fin(e?.x) && fin(e?.y)) out.push({ x: e.x, y: e.y, dir: dirAt(f, n - 2, 1), end: 'end', i: n - 1 });
  return out;
}
export function nearestEnd(features, x, y, tol) {
  let best = null;
  for (const f of features || []) for (const e of endsOf(f)) { const d = Math.hypot(e.x - x, e.y - y); if (d <= tol && (!best || d < best.d)) best = { f, ...e, d }; }
  return best;
}

// ------------------------------------------------------------------------------------------------ the tangent arc
const norm = (a) => wrap(a, 0);
/** An arc from p leaving along `dir` and ending on q. The chord makes the angle th with the tangent, the sweep is 2 th. */
export function tangentArcTo(p, dir, q) {
  if (!p || !q || !fin(dir) || !fin(p.x) || !fin(q.x)) return { problem: 'dw.ta.bad' };
  const chord = d2(p, q);
  if (!(chord > EPS)) return { problem: 'dw.ta.bad' };
  const th = norm(Math.atan2(q.y - p.y, q.x - p.x) - dir);   // (-pi, pi]
  if (Math.abs(th) < 1e-9) return { problem: 'dw.ta.straight' };   // straight ahead: a line, not an arc
  if (Math.abs(th) > Math.PI - 1e-6) return { problem: 'dw.ta.behind' };   // straight back: no arc is tangent there
  const b = Math.tan(th / 2);   // sweep = 2 th, bulge = tan(sweep / 4)
  return { pts: [{ x: p.x, y: p.y, b }, { x: q.x, y: q.y }], end: { x: q.x, y: q.y, dir: dir + 2 * th } };
}
/** A radius, then a length along the arc or a deflection (sweep) angle; left = counter-clockwise. */
export function tangentArcBy(p, dir, r, { length = null, deflection = null } = {}, left = true) {
  if (!p || !fin(dir) || !(r > EPS) || !fin(r)) return { problem: 'dw.ta.radius' };
  let sweep = null;
  if (fin(deflection) && deflection > 0) sweep = deflection;
  else if (fin(length) && length > 0) sweep = length / r;
  if (sweep === null) return { problem: 'dw.ta.size' };
  if (sweep > TAU - 1e-6) return { problem: 'dw.ta.full' };
  const sg = left ? 1 : -1, nx = Math.cos(dir + sg * Math.PI / 2), ny = Math.sin(dir + sg * Math.PI / 2);
  const c = { x: p.x + r * nx, y: p.y + r * ny };   // the center is square to the tangent
  const a0 = Math.atan2(p.y - c.y, p.x - c.x), a1 = a0 + sg * sweep;
  const q = { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) };
  const b = sg * Math.tan(sweep / 4);
  return { pts: [{ x: p.x, y: p.y, b }, { x: q.x, y: q.y }], end: { x: q.x, y: q.y, dir: dir + sg * sweep }, c, r, sweep };
}

// ------------------------------------------------------------------------------------------------ the circle's radius
/** "12.5" or "R 12.5" is a radius, "D 25" or "d25" a diameter. */
export function circleFromRadius(text) {
  const s = readCommas(String(text ?? '').trim());
  const m = /^(?:([rd])\s*)?([+-]?(?:\d+\.?\d*|\.\d+))$/i.exec(s);
  if (!m) return { problem: 'dw.cr.bad' };
  const v = Number(m[2]);
  if (!(v > 0) || !fin(v)) return { problem: 'dw.cr.bad' };
  return { r: m[1] && m[1].toLowerCase() === 'd' ? v / 2 : v };
}

// ------------------------------------------------------------------------------------------------ elements
/** Segment i of a feature as a line or an arc element (a to b in the feature's direction of travel). */
export function segElement(f, i) {
  const n = f.pts.length, j = (i + 1) % n, a = f.pts[i], b = f.pts[j], A = arcOf(a, b, a.b);
  if (!A) return { kind: 'line', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
  return { kind: 'arc', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, c: { x: A.cx, y: A.cy }, r: A.r, sg: A.sweep > 0 ? 1 : -1, sa: Math.abs(A.sweep), a0: A.a0 };
}
/** Position of a point along an arc element (angle travelled from its start, extended past the ends, in (sa/2 - pi, sa/2 + pi]). */
const phi = (e, p) => e.sg * wrap(Math.atan2(p.y - e.c.y, p.x - e.c.x) - e.a0, e.sg * e.sa / 2);

function linePoint(e, t) { return { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t }; }

// ------------------------------------------------------------------------------------------------ circle-circle / line-circle helpers
function circleCircle(c1, r1, c2, r2) {
  const d = d2(c1, c2);
  if (d < EPS || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h2 = r1 * r1 - a * a, h = Math.sqrt(Math.max(0, h2));
  const ux = (c2.x - c1.x) / d, uy = (c2.y - c1.y) / d, mx = c1.x + ux * a, my = c1.y + uy * a;
  return h < 1e-9 ? [{ x: mx, y: my }] : [{ x: mx - uy * h, y: my + ux * h }, { x: mx + uy * h, y: my - ux * h }];
}
/** Points on the line through p with unit direction u, offset to the side s * R, that lie on the circle (c, rr). */
function offsetLineCircle(e, s, R, c, rr) {
  const u = unit(e.a, e.b), n = rot90(u), p = { x: e.a.x + n.x * s * R, y: e.a.y + n.y * s * R };
  const fx = p.x - c.x, fy = p.y - c.y, b = fx * u.x + fy * u.y, cc = fx * fx + fy * fy - rr * rr, disc = b * b - cc;
  if (disc < -1e-9) return [];
  const sq = Math.sqrt(Math.max(0, disc));
  const ts = sq < 1e-9 ? [-b] : [-b - sq, -b + sq];
  return ts.map((t) => ({ x: p.x + u.x * t, y: p.y + u.y * t }));
}
function unit(a, b) { const L = d2(a, b); return { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; }

/** Centers of every circle of radius R tangent to both carriers (a line extends forever, an arc is its whole circle). */
function centers(e1, e2, R) {
  const out = [];
  const radii = (e) => [e.r + R, Math.abs(e.r - R)];
  if (e1.kind === 'line' && e2.kind === 'line') {
    const u1 = unit(e1.a, e1.b), u2 = unit(e2.a, e2.b), cr = u1.x * u2.y - u1.y * u2.x;
    if (Math.abs(cr) < 1e-9) return out;   // parallel: no corner to round
    const n1 = rot90(u1), n2 = rot90(u2);
    for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const p1 = { x: e1.a.x + n1.x * s1 * R, y: e1.a.y + n1.y * s1 * R }, p2 = { x: e2.a.x + n2.x * s2 * R, y: e2.a.y + n2.y * s2 * R };
      const t = ((p2.x - p1.x) * u2.y - (p2.y - p1.y) * u2.x) / cr;
      out.push({ x: p1.x + u1.x * t, y: p1.y + u1.y * t });
    }
  } else if (e1.kind === 'line' || e2.kind === 'line') {
    const L = e1.kind === 'line' ? e1 : e2, C = e1.kind === 'line' ? e2 : e1;
    for (const s of [1, -1]) for (const rr of radii(C)) if (rr > EPS) out.push(...offsetLineCircle(L, s, R, C.c, rr));
  } else {
    for (const r1 of radii(e1)) for (const r2 of radii(e2)) if (r1 > EPS && r2 > EPS) out.push(...circleCircle(e1.c, r1, e2.c, r2));
  }
  return out;
}
/** Where the fillet circle (center P, radius R) touches the element's carrier. */
function touch(e, P, R) {
  if (e.kind === 'line') {
    const u = unit(e.a, e.b), t = (P.x - e.a.x) * u.x + (P.y - e.a.y) * u.y;
    return { x: e.a.x + u.x * t, y: e.a.y + u.y * t };
  }
  const d = d2(P, e.c);
  if (d < EPS) return null;
  const ux = (P.x - e.c.x) / d, uy = (P.y - e.c.y) / d;
  // the fillet circle outside the arc's circle or inside it (R < r) touches on the side toward P; around it (R > r) on the side away
  const toward = Math.abs(d - (e.r + R)) < 1e-6 * Math.max(1, e.r + R) || R < e.r;
  const sgn = toward ? 1 : -1;
  return { x: e.c.x + sgn * ux * e.r, y: e.c.y + sgn * uy * e.r };
}

/** The fillet arc of radius R tangent to both carriers, on the side where the two were picked (the tangent points nearest the picks win). */
export function fillet(e1, e2, R, pick1, pick2) {
  if (!(R > EPS) || !fin(R)) return { ok: false, why: 'radius' };
  const cs = centers(e1, e2, R);
  let best = null;
  for (const P of cs) {
    const T1 = touch(e1, P, R), T2 = touch(e2, P, R);
    if (!T1 || !T2 || d2(T1, T2) < 1e-9 * Math.max(1, R)) continue;
    const score = d2(T1, pick1) + d2(T2, pick2);
    if (!best || score < best.score - 1e-12) best = { P, T1, T2, score };
  }
  if (!best) return { ok: false, why: 'nofit' };
  const { P, T1, T2 } = best;
  const a1 = Math.atan2(T1.y - P.y, T1.x - P.x), a2 = Math.atan2(T2.y - P.y, T2.x - P.x);
  const sweep = norm(a2 - a1);   // the short way round, (-pi, pi]
  if (Math.abs(sweep) < 1e-9) return { ok: false, why: 'nofit' };
  const sg = sweep > 0 ? 1 : -1;
  const tau = (a) => a + sg * Math.PI / 2;   // the arc's travel direction at its angle a
  return { ok: true, c: P, r: R, T1, T2, tau1: tau(a1), tau2: tau(a2), sweep, pts: [{ x: T1.x, y: T1.y, b: Math.tan(sweep / 4) }, { x: T2.x, y: T2.y }] };
}

/** Cut or lengthen the element to T. k = the unit direction toward the side to keep (away from the fillet arc). */
export function trimElement(e, T, k) {
  if (e.kind === 'line') {
    const len = d2(e.a, e.b), u = unit(e.a, e.b), sg = Math.sign(u.x * k.x + u.y * k.y) || 1;
    const t = ((T.x - e.a.x) * u.x + (T.y - e.a.y) * u.y) / len;   // 0..1 along the element
    if (sg > 0) { if (t > 1 - 1e-9) return { ok: false }; return { ok: true, keepEnd: 'b', a: { x: T.x, y: T.y }, b: { ...e.b } }; }
    if (t < 1e-9) return { ok: false };
    return { ok: true, keepEnd: 'a', a: { ...e.a }, b: { x: T.x, y: T.y } };
  }
  const phT = phi(e, T);
  const tc = rot90({ x: T.x - e.c.x, y: T.y - e.c.y }), travel = { x: tc.x * e.sg, y: tc.y * e.sg };   // the carrier's travel direction at T
  const sg = Math.sign(travel.x * k.x + travel.y * k.y) || 1;
  const bulge = (sweepAbs) => e.sg * Math.tan(sweepAbs / 4);
  if (sg > 0) {   // keep toward the end b: the new element runs T to b
    const sa = e.sa - phT;
    if (!(sa > 1e-9) || sa > TAU - 1e-6) return { ok: false };
    return { ok: true, keepEnd: 'b', a: { x: T.x, y: T.y }, b: { ...e.b }, bulge: bulge(sa) };
  }
  const sa = phT;   // keep toward the end a: a to T
  if (!(sa > 1e-9) || sa > TAU - 1e-6) return { ok: false };
  return { ok: true, keepEnd: 'a', a: { ...e.a }, b: { x: T.x, y: T.y }, bulge: bulge(sa) };
}

/**
 * The whole job: the arc, and how each element changes. `feats` = the features by id ({ id, pts, closed }); the result's `edits` hold new point lists, nothing is mutated.
 * trim: 'none' (the default: the elements stay exactly as they are), 'both', 'first'. A closed shape, or a segment in the middle of a line, is not trimmed (reported in `skipped`).
 */
export function applyFillet(feats, o) {
  const f1 = feats[o.f1], f2 = feats[o.f2];
  if (!f1 || !f2) return { ok: false, why: 'missing' };
  if (o.f1 === o.f2 && o.i1 === o.i2) return { ok: false, why: 'same' };
  const e1 = segElement(f1, o.i1), e2 = segElement(f2, o.i2);
  const r = fillet(e1, e2, o.R, o.pick1, o.pick2);
  if (!r.ok) return r;
  const out = { ok: true, arc: { pts: r.pts, c: r.c, r: r.r, sweep: r.sweep, T1: r.T1, T2: r.T2 }, edits: [], skipped: [] };
  const mode = o.trim || 'none';
  if (mode === 'none') return out;
  const todo = [[f1, o.i1, e1, r.T1, { x: -Math.cos(r.tau1), y: -Math.sin(r.tau1) }, 1], [f2, o.i2, e2, r.T2, { x: Math.cos(r.tau2), y: Math.sin(r.tau2) }, 2]];
  const edited = {};
  for (const [f, i, e, T, k, which] of todo) {
    if (mode === 'first' && which === 2) continue;
    const tr = trimElement(e, T, k);
    if (!tr.ok) { out.skipped.push(which); continue; }
    const n = f.pts.length, j = (i + 1) % n;
    const moved = tr.keepEnd === 'b' ? i : j;   // the vertex that goes to T
    if (f.closed || (moved !== 0 && moved !== n - 1) || (tr.keepEnd === 'b' && i !== 0) || (tr.keepEnd === 'a' && j !== n - 1)) { out.skipped.push(which); continue; }
    const pts = (edited[f.id] || f.pts).map((p) => ({ ...p }));
    pts[moved] = { ...pts[moved], x: T.x, y: T.y };
    if (e.kind === 'arc') pts[i].b = tr.bulge;
    edited[f.id] = pts;
  }
  for (const [id, pts] of Object.entries(edited)) out.edits.push({ id, pts });
  return out;
}

// ================================================================================================ 0.15 s-2678 (Zane): more ways to draw an arc, and the conic arc
// bin/test-civilcraft-arcs-1212.mjs drives these. Bulge sign as above: + = counter-clockwise from the first vertex to the second.

/** Arc from the start p to the end q with radius r. `side` = +1 / -1: the arc bulges to the left / right of the direction p -> q (the side the pointer is on).
 *  `major` = the longer way round (the center then lies on the bulge side). r = half the chord is the half circle. */
export function arcFromStartEndRadius(p, q, r, side = 1, major = false) {
  if (!p || !q || !fin(p.x) || !fin(q.x) || !fin(p.y) || !fin(q.y)) return { problem: 'dw.ta.bad' };
  const L = d2(p, q);
  if (!(L > EPS)) return { problem: 'dw.ser.same' };
  if (!fin(r) || !(r > EPS)) return { problem: 'dw.ser.radius' };
  if (r < L / 2 - 1e-9 * Math.max(1, L)) return { problem: 'dw.ser.small' };   // the chord is longer than a diameter
  const s = side >= 0 ? 1 : -1, ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, nx = -uy, ny = ux;   // n = left normal
  const h = Math.sqrt(Math.max(0, r * r - (L * L) / 4));
  const minor = 2 * Math.asin(Math.min(1, L / (2 * r)));
  const sweep = major ? TAU - minor : minor;   // size of the arc
  if (major && minor < 1e-9) return { problem: 'dw.ser.full' };
  const k = s * (major ? 1 : -1) * h;          // the center sits k along n from the chord's middle
  const c = { x: (p.x + q.x) / 2 + nx * k, y: (p.y + q.y) / 2 + ny * k };
  const b = -s * Math.tan(sweep / 4);          // bulging left is travelled clockwise
  const sg = b > 0 ? 1 : -1, dir = Math.atan2(q.y - c.y, q.x - c.x) + sg * Math.PI / 2;
  return { pts: [{ x: p.x, y: p.y, b }, { x: q.x, y: q.y }], c, r, sweep: sg * sweep, end: { x: q.x, y: q.y, dir } };
}

/** Arc about the center c from the start point s, counter-clockwise, to the end: a point (the arc ends where the ray c -> e meets the circle) or `angle` degrees. */
export function arcFromCenterStartEnd(c, s, e, angle = null) {
  if (!c || !s || !fin(c.x) || !fin(s.x)) return { problem: 'dw.cse.bad' };
  const r = d2(c, s);
  if (!(r > EPS)) return { problem: 'dw.cse.bad' };
  const a0 = Math.atan2(s.y - c.y, s.x - c.x);
  let sweep;
  if (fin(angle)) { sweep = (angle * Math.PI) / 180; }
  else {
    if (!e || !fin(e.x) || !(d2(c, e) > EPS)) return { problem: 'dw.cse.bad' };
    sweep = Math.atan2(e.y - c.y, e.x - c.x) - a0; sweep = ((sweep % TAU) + TAU) % TAU;
  }
  if (!(sweep > 1e-6)) return { problem: 'dw.cse.zero' };
  if (sweep > TAU - 1e-6) return { problem: 'dw.ta.full' };
  const a1 = a0 + sweep, q = { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) };
  return { pts: [{ x: s.x, y: s.y, b: Math.tan(sweep / 4) }, { x: q.x, y: q.y }], c: { x: c.x, y: c.y }, r, sweep, end: { x: q.x, y: q.y, dir: a1 + Math.PI / 2 } };
}

// ---- the conic arc: start P0, apex P1 (where the tangents at the two ends meet), end P2, and rho in (0, 1): below 0.5 an ellipse piece, 0.5 a parabola,
// above 0.5 a hyperbola piece. The rational quadratic form with weight w = rho / (1 - rho).
export const CONIC_TOL = 1 / 2000;   // of the chord P0 P2: no point of the true curve is farther than this from the polyline
const weightOf = (rho) => rho / (1 - rho);
export const validRho = (rho) => fin(rho) && rho > 0 && rho < 1;
/** The point at parameter t (0..1). */
export function conicPoint(P0, P1, P2, rho, t) {
  const w = weightOf(rho), a = (1 - t) * (1 - t), b = 2 * w * t * (1 - t), c = t * t, den = a + b + c;
  return { x: (P0.x * a + P1.x * b + P2.x * c) / den, y: (P0.y * a + P1.y * b + P2.y * c) / den };
}
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy));
};
/** The conic as ONE polyline of points that all lie on the true curve, chosen by adaptive subdivision: an interval is split until the curve at 7 test places
 *  inside it is within tol (= CONIC_TOL x chord) of its straight piece. → { pts: [{x, y}], tol } | { problem } */
export function conicPolyline(P0, P1, P2, rho, tolFrac = CONIC_TOL) {
  if (![P0, P1, P2].every((p) => p && fin(p.x) && fin(p.y))) return { problem: 'dw.cn.bad' };
  if (!validRho(rho)) return { problem: 'dw.cn.rho' };
  const chord = d2(P0, P2), area2 = (P1.x - P0.x) * (P2.y - P0.y) - (P1.y - P0.y) * (P2.x - P0.x);
  if (!(chord > EPS) || d2(P0, P1) < EPS || d2(P1, P2) < EPS) return { problem: 'dw.cn.bad' };
  if (Math.abs(area2) < 1e-9 * Math.max(1, chord * chord)) return { problem: 'dw.cn.line' };   // the three places in a line: no curve
  const tol = chord * tolFrac, at = (t) => conicPoint(P0, P1, P2, rho, t), TESTS = [1 / 8, 2 / 8, 3 / 8, 4 / 8, 5 / 8, 6 / 8, 7 / 8];
  const out = [P0];
  const walk = (ta, A, tb, B, depth) => {
    let bad = depth < 3;
    if (!bad && depth < 18 && out.length < 6000) for (const f of TESTS) { if (segDist(at(ta + (tb - ta) * f), A, B) > tol * 0.9) { bad = true; break; } }
    if (bad && depth < 18 && out.length < 6000) { const tm = (ta + tb) / 2, M = at(tm); walk(ta, A, tm, M, depth + 1); out.push(M); walk(tm, M, tb, B, depth + 1); }
  };
  walk(0, P0, 1, P2, 0);
  out.push({ x: P2.x, y: P2.y });
  return { pts: out.map((p) => ({ x: p.x, y: p.y })), tol };
}
/** The rho that makes the curve pass through X, or null when no conic of this triangle does (X outside the angle at the apex, or on a tangent). */
export function rhoThrough(P0, P1, P2, X) {
  const D = (P1.x - P0.x) * (P2.y - P0.y) - (P1.y - P0.y) * (P2.x - P0.x);
  if (Math.abs(D) < 1e-12) return null;
  const u1 = ((X.x - P0.x) * (P2.y - P0.y) - (X.y - P0.y) * (P2.x - P0.x)) / D;   // barycentric weights of X against P0, P1, P2
  const u2 = ((P1.x - P0.x) * (X.y - P0.y) - (P1.y - P0.y) * (X.x - P0.x)) / D;
  const u0 = 1 - u1 - u2;
  if (!(u0 > 1e-9) || !(u1 > 1e-9) || !(u2 > 1e-9)) return null;
  const w = u1 / (2 * Math.sqrt(u0 * u2)), rho = w / (1 + w);   // u1^2 = 4 w^2 u0 u2 on the curve
  return validRho(rho) ? Math.min(0.995, Math.max(0.005, rho)) : null;
}
/** ellipse | parabola | hyperbola for a rho. */
export const conicKind = (rho) => (Math.abs(rho - 0.5) < 1e-9 ? 'parabola' : rho < 0.5 ? 'ellipse' : 'hyperbola');

// ---- circles by two or three places
/** The circle through three places (center and radius), or { problem } when they are in a line or two coincide. */
export function circleFromThreePoints(a, b, c) {
  if (![a, b, c].every((p) => p && fin(p.x) && fin(p.y))) return { problem: 'dw.c3.line' };
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const scale = Math.max(1, d2(a, b) * d2(b, c));
  if (Math.abs(d) < 1e-9 * scale) return { problem: 'dw.c3.line' };
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d, y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { c: { x, y }, r: Math.hypot(a.x - x, a.y - y) };
}
/** The circle that has the segment a b as a diameter. */
export function circleFromTwoPoints(a, b) {
  if (![a, b].every((p) => p && fin(p.x) && fin(p.y)) || !(d2(a, b) > EPS)) return { problem: 'dw.c2.same' };
  return { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r: d2(a, b) / 2 };
}
/** Where the curve crosses the guide from the midpoint of the chord to the apex: rho is how far along that guide (0 at the midpoint, 1 at the apex). */
export function markerAt(P0, P1, P2, rho) {
  const mx = (P0.x + P2.x) / 2, my = (P0.y + P2.y) / 2;
  return { x: mx + rho * (P1.x - mx), y: my + rho * (P1.y - my) };
}
/** The reverse: the rho for a marker place X (it is projected on the guide, then kept inside 0.01 .. 0.99, the slider's ends). null when the apex is on the chord. */
export function rhoFromMarker(P0, P1, P2, X) {
  const mx = (P0.x + P2.x) / 2, my = (P0.y + P2.y) / 2, gx = P1.x - mx, gy = P1.y - my, l2 = gx * gx + gy * gy;
  if (!(l2 > EPS)) return null;
  return Math.min(0.99, Math.max(0.01, ((X.x - mx) * gx + (X.y - my) * gy) / l2));
}
