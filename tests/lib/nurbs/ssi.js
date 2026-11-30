/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * ssi.js — cc-nurbs (0.12 KRN.1 phase 3, session `krn-phase3a`): FREE-FORM surface–surface intersection. Any two NURBS surfaces (a
 * general B-spline surface, or the exact rational patch of a plane, cylinder, cone, sphere or torus): start points by subdivision,
 * curves by marching with every point Newton-corrected onto BOTH surfaces, edges as cubic B-splines through the corrected points
 * with their measured distance from both surfaces. DOM-free; written from the plain definitions (no kernel's code read).
 *
 * Method.
 *   1. Start points. Both surfaces are cut into cells (at their knots first, then in halves), each cell with the box of its own
 *      control points (a cell of a B-spline surface lies in the convex hull of the control points of that piece, weights > 0).
 *      Pairs of cells whose boxes meet are subdivided until both boxes are no larger than the leaf size h; a pair whose boxes are
 *      apart holds no intersection. In every leaf pair that no marched curve explains, Newton (least-norm, 3 equations, 4
 *      unknowns) looks for a common point from the cells' middles and corners; a point found starts a march.
 *   2. Marching. From a point X with unit tangent T = (na × nb) / |na × nb| the next point is predicted at X + L·T and corrected by
 *      Newton onto both surfaces in the plane through the predicted point square to T (4 equations, 4 unknowns), to POINT_TOL.
 *      The step L follows the curve: the chord's sag L·α / 8 (α = the turn of the tangent over the step) stays within the chord
 *      tolerance and α within MAX_TURN; a step that does not converge is halved. A march ends where a parameter leaves its
 *      surface's domain (the end point is solved ON that boundary: 3 equations, 3 unknowns), or where it comes back to its start (a
 *      closed loop). A parameter of a surface that is closed in that direction (a full turn) wraps instead.
 *   3. Singular points. Where the surfaces' normals are parallel within TANGENT_SIN the curve has no tangent (the surfaces touch:
 *      a tangent contact, a branch point, two coincident surfaces): refused, `tangent`. A march that cannot go on with a step above
 *      the smallest step is refused, `ssi_step`.
 *   4. Nothing missed silently. After the marches every leaf pair must be (a) passed through by a marched curve, or within h / 4 of
 *      one, or (b) proved apart by subdividing it further (down to h / 2^DEEP): otherwise the intersection is refused,
 *      `ssi_unresolved` (surfaces that touch without crossing, or come closer than the resolution, end here). So a component is
 *      either marched or refused whatever its size, with one stated exception: a component that stays within h / 4 of ANOTHER
 *      marched curve along its whole length is not looked for. h defaults to 1/64 of the smaller surface's size (SEED_DIV).
 *   5. Edges. fit() writes a marched curve as a cubic B-spline: the Hermite cubic through the corrected points with their exact
 *      tangents (C1, double knots; no system is solved). Its distance from BOTH surfaces is measured between the points (nearest
 *      point by Newton, three places a span, the middle among them); where it exceeds the edge tolerance a corrected point is added, until it holds.
 *      The record carries the measured maximum: { kind: 'bspline', curve, fitted: true, dev, sc }.
 *
 *   POINT_TOL = 1e-9 mm (a corrected point's distance between the two surfaces; Newton stops at ~1e-11 or rounding)
 *   CHORD_REL = 1e-5 (the marching chord tolerance, as a share of the surfaces' size) · EDGE_TOL = 1e-8 mm (the fitted edge)
 *   TANGENT_SIN = 1e-4 · MAX_TURN = 0.15 rad · SEED_DIV = 64 · DEEP = 4
 *   wrap(surface) → W { s, du, dv, cu, cv (closed in u / v), size }      evalAt(W, u, v) → { P, Su, Sv }
 *   nearest(W, p, uv0) → { u, v, d }   (Gauss–Newton from a guess: the foot of p on the surface near uv0)
 *   intersect(sa, sb, { chord, seed }) → { curves: [{ pts: [{ p, a: [u, v], b: [u, v], T }], closed, ends: [end | null, end | null] }],
 *       stats: { h, leafPairs, seeds, marched, deepened } }      end = { surf: 0 | 1, dir: 'u' | 'v', side: 0 | 1 }
 *       (a, b: the point's parameters on each surface, continuous along the curve: a closed direction is not wrapped back)
 *       throws analytic.Refuse: `tangent`, `ssi_step`, `ssi_unresolved`, `ssi_long`
 *   pointOn(Wa, Wb, guess { a, b }, Q, T) → the common point in the plane through Q square to T, or null
 *   fit(Wa, Wb, pts, { tol, closed }) → { curve, dev, points }      hermite(pts) → the cubic through points with tangents
 */
import * as S from './surface.js';
import * as V from './vec.js';
import { distinctKnots } from './basis.js';
import { Refuse } from './analytic.js';

export const POINT_TOL = 1e-9;
export const CHORD_REL = 1e-5;
export const EDGE_TOL = 1e-8;
export const TANGENT_SIN = 1e-4;
export const MAX_TURN = 0.15;
export const SEED_DIV = 64;
export const DEEP = 4;
const MAX_POINTS = 200000;
const refuse = (why, vars) => { throw new Refuse(why, vars); };

const WR = new WeakMap();
export function wrap(s) {
  if (WR.has(s)) return WR.get(s);
  const du = S.domainU(s), dv = S.domainV(s), size = S.size(s), fs = [0.13, 0.5, 0.87];
  const cu = fs.every((f) => { const v = dv[0] + (dv[1] - dv[0]) * f; return V.dist(S.point(s, du[0], v), S.point(s, du[1], v)) <= 1e-9 * size; });
  const cv = fs.every((f) => { const u = du[0] + (du[1] - du[0]) * f; return V.dist(S.point(s, u, dv[0]), S.point(s, u, dv[1])) <= 1e-9 * size; });
  const W = { s, du, dv, cu, cv, size, root: null };
  WR.set(s, W);
  return W;
}
const modIn = (x, a, b) => { const T = b - a; let y = x - T * Math.floor((x - a) / T); if (y > b) y = b; return y; };
/** The parameters brought into the domain: a closed direction wraps, an open one is clamped. */
export const inDomain = (W, u, v) => [W.cu ? modIn(u, W.du[0], W.du[1]) : Math.min(W.du[1], Math.max(W.du[0], u)), W.cv ? modIn(v, W.dv[0], W.dv[1]) : Math.min(W.dv[1], Math.max(W.dv[0], v))];
export function evalAt(W, u, v) {
  const [x, y] = inDomain(W, u, v), D = S.derivs(W.s, x, y, 1);
  return { P: D[0][0], Su: D[1][0], Sv: D[0][1] };
}
/** How far (u, v) is outside the open directions of the domain, as [which, overshoot] of the worst, or null when inside. */
function outside(W, u, v, slack = 0) {
  let worst = null;
  const put = (dir, side, over, span) => { if (over > slack * span && (!worst || over / span > worst.rel)) worst = { dir, side, rel: over / span }; };
  if (!W.cu) { put('u', 0, W.du[0] - u, W.du[1] - W.du[0]); put('u', 1, u - W.du[1], W.du[1] - W.du[0]); }
  if (!W.cv) { put('v', 0, W.dv[0] - v, W.dv[1] - W.dv[0]); put('v', 1, v - W.dv[1], W.dv[1] - W.dv[0]); }
  return worst;
}

/** The foot of p on the surface near the guess (Gauss–Newton on |S − p|²; the guess must be close: this is not a global search). */
export function nearest(W, p, uv0) {
  let [u, v] = uv0, E = evalAt(W, u, v), r = V.sub(E.P, p);
  for (let i = 0; i < 12; i++) {
    const a = V.dot(E.Su, E.Su), b = V.dot(E.Su, E.Sv), c = V.dot(E.Sv, E.Sv), g1 = -V.dot(r, E.Su), g2 = -V.dot(r, E.Sv), det = a * c - b * b;
    if (!(Math.abs(det) > 1e-300)) break;
    let du = (g1 * c - g2 * b) / det, dv = (a * g2 - b * g1) / det;
    const lim = 0.25, su = (W.du[1] - W.du[0]) * lim, sv = (W.dv[1] - W.dv[0]) * lim;
    du = Math.max(-su, Math.min(su, du)); dv = Math.max(-sv, Math.min(sv, dv));
    u += du; v += dv;
    if (!W.cu) u = Math.min(W.du[1], Math.max(W.du[0], u));
    if (!W.cv) v = Math.min(W.dv[1], Math.max(W.dv[0], v));
    E = evalAt(W, u, v); r = V.sub(E.P, p);
    if (Math.abs(du) <= 1e-15 * (W.du[1] - W.du[0]) && Math.abs(dv) <= 1e-15 * (W.dv[1] - W.dv[0])) break;
  }
  return { u, v, d: V.len(r), E };
}

function tangentOf(Ea, Eb) {
  const na = V.cross(Ea.Su, Ea.Sv), nb = V.cross(Eb.Su, Eb.Sv), la = V.len(na), lb = V.len(nb);
  if (!(la > 0 && lb > 0)) return { T: null, sin: 0 };
  const t = V.cross(na, nb), l = V.len(t), sin = l / (la * lb);
  return { T: l > 0 ? V.mul(t, 1 / l) : null, sin };
}
const tolOf = (Wa, Wb) => Math.max(1e-11, 2e-14 * Math.max(Wa.size, Wb.size));
const limit = (W, du, dv) => { const su = (W.du[1] - W.du[0]) / 4, sv = (W.dv[1] - W.dv[0]) / 4; return [Math.max(-su, Math.min(su, du)), Math.max(-sv, Math.min(sv, dv))]; };

/** The common point of both surfaces in the plane through Q square to T, from the guess: { a, b, p, Ea, Eb } or null. */
export function pointOn(Wa, Wb, guess, Q, T) {
  let [ua, va] = guess.a, [ub, vb] = guess.b;
  const tol = tolOf(Wa, Wb);
  for (let i = 0; i < 16; i++) {
    const Ea = evalAt(Wa, ua, va), Eb = evalAt(Wb, ub, vb), r = V.sub(Ea.P, Eb.P), g = V.dot(V.sub(Ea.P, Q), T);
    if (V.len(r) <= tol && Math.abs(g) <= tol) return { a: [ua, va], b: [ub, vb], p: V.lerp(Ea.P, Eb.P, 0.5), Ea, Eb, gap: V.len(r) };
    const M = [0, 1, 2].map((k) => [Ea.Su[k], Ea.Sv[k], -Eb.Su[k], -Eb.Sv[k]]);
    M.push([V.dot(T, Ea.Su), V.dot(T, Ea.Sv), 0, 0]);
    const x = V.solve(M, [[-r[0]], [-r[1]], [-r[2]], [-g]]);
    if (!x) return null;
    const [da, dva] = limit(Wa, x[0][0], x[1][0]), [db, dvb] = limit(Wb, x[2][0], x[3][0]);
    ua += da; va += dva; ub += db; vb += dvb;
    if (![ua, va, ub, vb].every(Number.isFinite)) return null;
  }
  const Ea = evalAt(Wa, ua, va), Eb = evalAt(Wb, ub, vb), gap = V.dist(Ea.P, Eb.P);
  return gap <= POINT_TOL / 10 && Math.abs(V.dot(V.sub(Ea.P, Q), T)) <= POINT_TOL ? { a: [ua, va], b: [ub, vb], p: V.lerp(Ea.P, Eb.P, 0.5), Ea, Eb, gap } : null;
}
/** A common point with one parameter held (the curve's end on a boundary): which = 0…3 of (ua, va, ub, vb), at value. */
function pointAtBound(Wa, Wb, guess, which, value) {
  const x = [guess.a[0], guess.a[1], guess.b[0], guess.b[1]], free = [0, 1, 2, 3].filter((k) => k !== which), tol = tolOf(Wa, Wb);
  x[which] = value;
  for (let i = 0; i < 20; i++) {
    const Ea = evalAt(Wa, x[0], x[1]), Eb = evalAt(Wb, x[2], x[3]), r = V.sub(Ea.P, Eb.P);
    if (V.len(r) <= tol) return { a: [x[0], x[1]], b: [x[2], x[3]], p: V.lerp(Ea.P, Eb.P, 0.5), Ea, Eb, gap: V.len(r) };
    const cols = [Ea.Su, Ea.Sv, V.mul(Eb.Su, -1), V.mul(Eb.Sv, -1)], M = [0, 1, 2].map((k) => free.map((c) => cols[c][k]));
    const d = V.solve(M, [[-r[0]], [-r[1]], [-r[2]]]);
    if (!d) return null;
    free.forEach((c, j) => { const W = c < 2 ? Wa : Wb, span = (c % 2 ? W.dv[1] - W.dv[0] : W.du[1] - W.du[0]) / 4; x[c] += Math.max(-span, Math.min(span, d[j][0])); });
    if (!x.every(Number.isFinite)) return null;
  }
  return null;
}
/** Any common point near the guess (least-norm Newton: 3 equations, 4 unknowns), inside both domains, or null. */
function seedFrom(Wa, Wb, guess) {
  let [ua, va] = guess.a, [ub, vb] = guess.b;
  const tol = tolOf(Wa, Wb);
  for (let i = 0; i < 24; i++) {
    [ua, va] = inDomain(Wa, ua, va); [ub, vb] = inDomain(Wb, ub, vb);
    const Ea = evalAt(Wa, ua, va), Eb = evalAt(Wb, ub, vb), r = V.sub(Ea.P, Eb.P);
    if (V.len(r) <= tol) return { a: [ua, va], b: [ub, vb], p: V.lerp(Ea.P, Eb.P, 0.5), Ea, Eb };
    const J = [0, 1, 2].map((k) => [Ea.Su[k], Ea.Sv[k], -Eb.Su[k], -Eb.Sv[k]]);
    const JJ = J.map((ri) => J.map((rj) => ri[0] * rj[0] + ri[1] * rj[1] + ri[2] * rj[2] + ri[3] * rj[3]));
    const y = V.solve(JJ, [[-r[0]], [-r[1]], [-r[2]]]);
    if (!y) return null;
    const d = [0, 1, 2, 3].map((c) => J[0][c] * y[0][0] + J[1][c] * y[1][0] + J[2][c] * y[2][0]);
    const [da, dva] = limit(Wa, d[0], d[1]), [db, dvb] = limit(Wb, d[2], d[3]);
    ua += da; va += dva; ub += db; vb += dvb;
    if (![ua, va, ub, vb].every(Number.isFinite)) return null;
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ cells

const boxOf = (s) => { const b = S.bbox(s); return [...b.min, ...b.max]; };
const diag = (b) => Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
const meet = (a, b, s) => a[0] <= b[3] + s && b[0] <= a[3] + s && a[1] <= b[4] + s && b[1] <= a[4] + s && a[2] <= b[5] + s && b[2] <= a[5] + s;
function cellOf(sub) { const du = S.domainU(sub), dv = S.domainV(sub), box = boxOf(sub); return { sub, du, dv, box, d: diag(box), kids: null }; }
function kidsOf(c) {
  if (c.kids) return c.kids;
  const s = c.sub, nu = s.cvs.length, nv = s.cvs[0].length, mi = Math.floor(nu / 2), mj = Math.floor(nv / 2);
  let lu = 0, lv = 0;
  for (let i = 1; i < nu; i++) lu += V.dist(s.cvs[i][mj], s.cvs[i - 1][mj]);
  for (let j = 1; j < nv; j++) lv += V.dist(s.cvs[mi][j], s.cvs[mi][j - 1]);
  const dir = lu >= lv ? 'u' : 'v', [a, b] = dir === 'u' ? c.du : c.dv, mid = (a + b) / 2;
  // at a knot when the cell still holds one (the pieces then are single polynomial pieces), else in the middle
  const inner = distinctKnots(dir === 'u' ? s.knotsU : s.knotsV).map((k) => k.u).filter((k) => k > a + 1e-12 * (b - a) && k < b - 1e-12 * (b - a));
  const t = inner.length ? inner.reduce((best, k) => (Math.abs(k - mid) < Math.abs(best - mid) ? k : best), inner[0]) : mid;
  c.kids = S.split(s, dir, t).map(cellOf);
  return c.kids;
}
function leafPairs(a, b, h, slack, out, depth = 0) {
  if (!meet(a.box, b.box, slack)) return;
  if ((a.d <= h && b.d <= h) || depth > 60) { out.push([a, b]); return; }
  if (a.d >= b.d) for (const k of kidsOf(a)) leafPairs(k, b, h, slack, out, depth + 1); else for (const k of kidsOf(b)) leafPairs(a, k, h, slack, out, depth + 1);
}

// ------------------------------------------------------------------------------------------------ marching

function march(Wa, Wb, start, sign, chord, maxStep, P0 = null) {
  const out = [], minStep = Math.max(1e-7 * Math.max(Wa.size, Wb.size), 100 * tolOf(Wa, Wb));
  let cur = start, L = Math.min(maxStep, Math.max(minStep * 10, Math.sqrt(8 * chord * maxStep) / 4)), end = null, closed = false;
  const tan = (x) => { const t = tangentOf(x.Ea, x.Eb); if (!t.T || t.sin < TANGENT_SIN) refuse('tangent', { at: 'ssi', sin: t.sin, p: x.p }); return V.mul(t.T, sign); };
  let T = tan(cur);
  for (let n = 0; ; n++) {
    if (n > MAX_POINTS) refuse('ssi_long');
    if (P0 && n >= 3) {   // back at the start: a closed loop (the start lies ahead within one step, on the chord)
      const d = V.sub(P0, cur.p), along = V.dot(d, T);
      if (along > 0 && along <= 1.05 * L && V.len(V.sub(d, V.mul(T, along))) <= 0.25 * along + minStep) { closed = true; break; }
    }
    let next = null, exit = null;
    for (;;) {
      const Q = V.add(cur.p, V.mul(T, L));
      // the parameters of the predicted point: the step along T in each surface's own (u, v), least squares
      const st = (E) => { const a = V.dot(E.Su, E.Su), b = V.dot(E.Su, E.Sv), c = V.dot(E.Sv, E.Sv), g1 = V.dot(T, E.Su) * L, g2 = V.dot(T, E.Sv) * L, det = a * c - b * b; return [(g1 * c - g2 * b) / det, (a * g2 - b * g1) / det]; };
      const sa = st(cur.Ea), sb = st(cur.Eb), guess = { a: [cur.a[0] + sa[0], cur.a[1] + sa[1]], b: [cur.b[0] + sb[0], cur.b[1] + sb[1]] };
      const oa = outside(Wa, ...guess.a), ob = outside(Wb, ...guess.b);
      let cand = oa || ob ? null : pointOn(Wa, Wb, guess, Q, T), xo = null;
      if (cand) { const ca = outside(Wa, ...cand.a), cb = outside(Wb, ...cand.b); if (ca || cb) { xo = [ca, cb]; cand = null; } } else if (oa || ob) xo = [oa, ob];
      if (xo) {
        // a parameter leaves its domain: the end point ON that boundary (tried for each surface that is left, the one further out first)
        const order = [0, 1].filter((k) => xo[k]).sort((p, q) => xo[q].rel - xo[p].rel);
        for (const k of order) {
          const W = k ? Wb : Wa, o = xo[k], which = k * 2 + (o.dir === 'u' ? 0 : 1), value = (o.dir === 'u' ? W.du : W.dv)[o.side];
          const e = pointAtBound(Wa, Wb, { a: cur.a, b: cur.b }, which, value);
          if (!e || outside(Wa, ...e.a, 1e-9) || outside(Wb, ...e.b, 1e-9)) continue;
          const d = V.sub(e.p, cur.p), along = V.dot(d, T);
          if (along < -minStep || V.len(d) > 2.5 * L + minStep) continue;
          exit = { pt: e, end: { surf: k, dir: o.dir, side: o.side } };
          break;
        }
        if (exit) break;
      }
      if (cand) {
        const t2 = tangentOf(cand.Ea, cand.Eb);
        if (!t2.T || t2.sin < TANGENT_SIN) { if (L <= minStep) refuse('tangent', { at: 'ssi', sin: t2.sin, p: cand.p }); L = Math.max(minStep, L / 2); continue; }
        const T2 = V.mul(t2.T, sign), cos = Math.max(-1, Math.min(1, V.dot(T, T2))), turn = Math.acos(cos), sag = L * turn / 8;
        const step = V.sub(cand.p, cur.p);
        if (V.dot(step, T) > 0 && ((sag <= chord && turn <= MAX_TURN) || L <= minStep)) {
          if (turn > 4 * MAX_TURN) refuse('tangent', { at: 'ssi_turn', p: cand.p });   // the tangent jumps over the smallest step: a singular point
          next = { ...cand, T: T2, sag, turn };
          break;
        }
      }
      if (L <= minStep) refuse('ssi_step', { p: cur.p });
      L = Math.max(minStep, L / 2);
    }
    if (exit) { const t = tangentOf(exit.pt.Ea, exit.pt.Eb); out.push({ ...exit.pt, T: t.T && t.sin >= TANGENT_SIN ? V.mul(t.T, sign) : T }); end = exit.end; break; }
    out.push(next);
    const grow = next.sag > 0 ? Math.sqrt(chord / next.sag) * 0.8 : 2, byTurn = next.turn > 0 ? 0.6 * MAX_TURN / next.turn : 2;
    L = Math.max(minStep, Math.min(maxStep, L * Math.max(0.5, Math.min(2, grow, byTurn))));
    cur = next; T = next.T;
  }
  return { pts: out, end, closed };
}

export function intersect(sa, sb, { chord = null, seed = null } = {}) {
  const Wa = wrap(sa), Wb = wrap(sb), size = Math.max(Wa.size, Wb.size), small = Math.min(Wa.size, Wb.size);
  const h = seed || small / SEED_DIV, ch = chord || CHORD_REL * size, slack = 1e-9 * size, maxStep = Math.max(h / 2, small / 40);
  if (!Wa.root) Wa.root = cellOf(sa);
  if (!Wb.root) Wb.root = cellOf(sb);
  const pairs = [];
  leafPairs(Wa.root, Wb.root, h, slack, pairs);
  const curves = [], dense = [];   // dense: every marched point and the points between them no further apart than h / 4
  const stats = { h, leafPairs: pairs.length, seeds: 0, marched: 0, deepened: 0 };
  const near = (p, r) => { for (const q of dense) { const dx = q[0] - p[0]; if (dx > r || dx < -r) continue; if (Math.hypot(dx, q[1] - p[1], q[2] - p[2]) <= r) return true; } return false; };
  const addDense = (pts, closed) => {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      dense.push(pts[i].p);
      const q = i + 1 < n ? pts[i + 1] : closed ? pts[0] : null;
      if (!q) continue;
      const d = V.dist(pts[i].p, q.p), k = Math.ceil(d / (h / 4));
      for (let j = 1; j < k; j++) dense.push(V.lerp(pts[i].p, q.p, j / k));
    }
  };
  const run = (s0) => {
    const t = tangentOf(s0.Ea, s0.Eb);
    if (!t.T || t.sin < TANGENT_SIN) refuse('tangent', { at: 'seed', sin: t.sin, p: s0.p });
    const st = { ...s0, T: t.T }, f = march(Wa, Wb, st, 1, ch, maxStep, st.p);
    let pts, ends, closed = f.closed;
    if (closed) { pts = [st, ...f.pts]; ends = [null, null]; }
    else { const b = march(Wa, Wb, st, -1, ch, maxStep, null); pts = [...b.pts.reverse().map((q) => ({ ...q, T: V.mul(q.T, -1) })), st, ...f.pts]; ends = [b.end, f.end]; }
    if (!closed && (!ends[0] || !ends[1])) refuse('ssi_step', { p: st.p });
    curves.push({ pts: pts.map((q) => ({ p: q.p, a: q.a, b: q.b, T: q.T })), closed, ends });
    addDense(pts, closed);
    stats.marched++;
  };
  const mid = (c) => [(c.du[0] + c.du[1]) / 2, (c.dv[0] + c.dv[1]) / 2];
  const starts = (a, b) => [{ a: mid(a), b: mid(b) }, { a: [a.du[0], a.dv[0]], b: mid(b) }, { a: [a.du[1], a.dv[1]], b: mid(b) }, { a: mid(a), b: [b.du[0], b.dv[0]] }, { a: mid(a), b: [b.du[1], b.dv[1]] }];
  const centre = (a, b) => [0, 1, 2].map((k) => (Math.max(a.box[k], b.box[k]) + Math.min(a.box[k + 3], b.box[k + 3])) / 2);
  /** Look in one pair: true when it is explained (a curve passes, a new one was marched from it, or its boxes are apart). */
  const look = (a, b, depth) => {
    if (!meet(a.box, b.box, slack)) return true;
    if (near(centre(a, b), Math.max(a.d, b.d) / 2 + h / 4)) return true;
    for (const g of starts(a, b)) {
      const s0 = seedFrom(Wa, Wb, g);
      if (!s0) continue;
      stats.seeds++;
      if (near(s0.p, h / 4)) continue;
      run(s0);
      if (near(centre(a, b), Math.max(a.d, b.d) / 2 + h / 4)) return true;
    }
    if (depth >= DEEP) return false;
    stats.deepened++;
    // deeper: every sub-pair must be explained
    const [x, y, flip] = a.d >= b.d ? [a, b, false] : [b, a, true];
    return kidsOf(x).every((k) => (flip ? look(y, k, depth + 1) : look(k, y, depth + 1)));
  };
  for (const [a, b] of pairs) if (!look(a, b, 0)) refuse('ssi_unresolved', { p: centre(a, b), h });
  return { curves, stats, Wa, Wb };
}

// ------------------------------------------------------------------------------------------------ the fitted edge

/** The C1 cubic through points with unit tangents (Hermite pieces, chord-length speeds) as one B-spline with double knots. */
export function hermite(pts) {
  const n = pts.length - 1, t = [0], cvs = [pts[0].p.slice()];
  for (let i = 0; i < n; i++) {
    const c = V.dist(pts[i].p, pts[i + 1].p);
    t.push(t[i] + c);
    cvs.push(V.add(pts[i].p, V.mul(pts[i].T, c / 3)), V.sub(pts[i + 1].p, V.mul(pts[i + 1].T, c / 3)));
  }
  cvs.push(pts[n].p.slice());
  const knots = [0, 0, 0, 0];
  for (let i = 1; i < n; i++) knots.push(t[i], t[i]);
  knots.push(t[n], t[n], t[n], t[n]);
  return { curve: { deg: 3, knots, cvs, w: null }, t };
}
const bez = (P0, P1, P2, P3, x) => { const y = 1 - x, a = y * y * y, b = 3 * y * y * x, c = 3 * y * x * x, d = x * x * x; return [0, 1, 2].map((k) => a * P0[k] + b * P1[k] + c * P2[k] + d * P3[k]); };
const bezD = (P0, P1, P2, P3, x) => { const y = 1 - x; return [0, 1, 2].map((k) => 3 * (y * y * (P1[k] - P0[k]) + 2 * y * x * (P2[k] - P1[k]) + x * x * (P3[k] - P2[k]))); };

/**
 * A marched curve as a fitted edge: the Hermite cubic through its corrected points, refined with further corrected points until
 * its measured distance from both surfaces is within tol (or the point cap is reached: the measured number is returned either way).
 */
export function fit(Wa, Wb, pts0, { tol = EDGE_TOL, closed = false, maxPoints = 2000 } = {}) {
  // the parameters continuous along the curve (a closed direction of a patch is not wrapped back between two points)
  const turn = (W, ref, uv) => [W.cu ? uv[0] + (W.du[1] - W.du[0]) * Math.round((ref[0] - uv[0]) / (W.du[1] - W.du[0])) : uv[0], W.cv ? uv[1] + (W.dv[1] - W.dv[0]) * Math.round((ref[1] - uv[1]) / (W.dv[1] - W.dv[0])) : uv[1]];
  let pts = pts0.map((q) => ({ ...q }));
  if (closed) pts.push({ ...pts[0] });
  for (let i = 1; i < pts.length; i++) { pts[i].a = turn(Wa, pts[i - 1].a, pts[i].a); pts[i].b = turn(Wb, pts[i - 1].b, pts[i].b); }
  let dev = Infinity;
  for (let round = 0; round < 12; round++) {
    const add = [];
    dev = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const A = pts[i], B = pts[i + 1], c = V.dist(A.p, B.p), P1 = V.add(A.p, V.mul(A.T, c / 3)), P2 = V.sub(B.p, V.mul(B.T, c / 3));
      let worst = 0;
      for (const x of [0.25, 0.5, 0.75]) {   // a Hermite piece is furthest from its curve at its middle
        const q = bez(A.p, P1, P2, B.p, x), ga = [A.a[0] + (B.a[0] - A.a[0]) * x, A.a[1] + (B.a[1] - A.a[1]) * x], gb = [A.b[0] + (B.b[0] - A.b[0]) * x, A.b[1] + (B.b[1] - A.b[1]) * x];
        worst = Math.max(worst, nearest(Wa, q, ga).d, nearest(Wb, q, gb).d);
      }
      if (worst > dev) dev = worst;
      if (worst > tol && c > 1e-9) {
        const q = bez(A.p, P1, P2, B.p, 0.5), d = V.norm(bezD(A.p, P1, P2, B.p, 0.5));
        const m = pointOn(Wa, Wb, { a: [(A.a[0] + B.a[0]) / 2, (A.a[1] + B.a[1]) / 2], b: [(A.b[0] + B.b[0]) / 2, (A.b[1] + B.b[1]) / 2] }, q, d);
        if (m) { const t = tangentOf(m.Ea, m.Eb); if (t.T) add.push([i, { p: m.p, a: m.a, b: m.b, T: V.dot(t.T, d) < 0 ? V.mul(t.T, -1) : t.T }]); }
      }
    }
    if (!add.length || pts.length + add.length > maxPoints) break;
    const next = [];
    let k = 0;
    for (let i = 0; i < pts.length; i++) { next.push(pts[i]); if (k < add.length && add[k][0] === i) next.push(add[k++][1]); }
    pts = next;
  }
  const H = hermite(pts);
  return { curve: H.curve, dev, points: pts, t: H.t };
}
