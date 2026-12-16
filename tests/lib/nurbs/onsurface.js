/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * onsurface.js — cc-nurbs (0.15 MW.755): a curve drawn ON a surface, and an offset of it measured along the surface. DOM-free, our own
 * design from textbook geometry (chain rule, cubic splines, the geodesic equation).
 *
 *   The curve is a cubic spline c(t) = (u(t), v(t)) in the surface's parameters through the clicked places; the drawn curve is S(c(t)),
 *   so it lies on the surface by construction. It is handed out as an ordinary 3-D NURBS curve: cubic pieces with the exact chain-rule
 *   tangents S_u u' + S_v v', split until each piece is within `tol` of S(c(t)).
 *
 *   fitOnSurface(s, uv, { tol, closed, start, end }) → { curve, uv, deviation, closed, length }
 *     start / end = { curve, end: 'start' | 'end', cont: 'G0' | 'G1' | 'G2' }: begin / finish exactly at that end of another curve (G1:
 *     its direction too; G2 (MW.810): its curvature as well). A curve on a surface can only choose the part of its curvature that lies
 *     in the tangent plane; the part along the normal is the surface's own in that direction, so G2 is refused when the other curve's
 *     curvature asks for anything else. `joints` = [{ side, k, percent }] is read back from the two curves for every G2 end.
 *     Refused with the reason when the path crosses a seam or runs through a pole.
 *   uvAt(s, p, tol) → [u, v] of a point that must lie on the surface
 *   offsetOnSurface(s, curve, distance, { tol }) → { curve, deviation, closed, length }: every point is `distance` mm away along the
 *     surface (the geodesic square to the curve); positive = to the left of the curve's direction, seen from the surface's front.
 *   traits(s) → { closedU, closedV, poles }
 *   cleanOn(x) → the record kept on a curve item so its points can be moved again, or null
 */
import * as C from './curve.js';
import * as V from './vec.js';
import * as S from './surface.js';

const { fail } = C;
const MAX_POINTS = 1000;
const STRAIGHT = 1e-3;   // a bend radius of 1000 times the surface's size or more counts as straight
const r3 = (x) => Math.round(x * 1000) / 1000;
const r6 = (x) => Number(x.toPrecision(6));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Which directions close on themselves (a seam) and where an edge shrinks to a point (a pole). */
export function traits(s) {
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), size = S.size(s);
  const f = [0, 0.13, 0.37, 0.5, 0.71, 0.89, 1];
  const same = (p, q) => f.every((x) => V.dist(p(x), q(x)) <= 1e-9 * size);
  const closedU = same((x) => S.point(s, ua, va + (vb - va) * x), (x) => S.point(s, ub, va + (vb - va) * x));
  const closedV = same((x) => S.point(s, ua + (ub - ua) * x, va), (x) => S.point(s, ua + (ub - ua) * x, vb));
  const poles = [];
  for (const [at, line] of [[(x) => S.point(s, ua, va + (vb - va) * x), 'u'], [(x) => S.point(s, ub, va + (vb - va) * x), 'u'], [(x) => S.point(s, ua + (ub - ua) * x, va), 'v'], [(x) => S.point(s, ua + (ub - ua) * x, vb), 'v']]) {
    const p = at(0);
    if (line && f.every((x) => V.dist(at(x), p) <= 1e-9 * size) && !poles.some((q) => V.dist(q, p) <= 1e-9 * size)) poles.push(p);
  }
  return { closedU, closedV, poles, size, ua, ub, va, vb };
}

/** The parameters of a point that must lie on the surface (within tol mm). */
export function uvAt(s, p, tol = 0.01) {
  const r = S.closestPoint(s, p);
  if (!(r.d <= tol)) fail('nurbs.err.onsurf_off', { mm: r3(r.d), tol });
  return [r.u, r.v];
}

const nearPole = (T, p, tol) => T.poles.some((q) => V.dist(p, q) <= Math.max(tol, 1e-6 * T.size));

/** [u', v'] that moves along the surface as the 3-D vector w (its part in the tangent plane); null where the surface has no tangent plane. */
function toUV(Su, Sv, w) {
  const E = V.dot(Su, Su), F = V.dot(Su, Sv), G = V.dot(Sv, Sv), det = E * G - F * F;
  if (!(det > 1e-20 * E * G) || !(det > 0)) return null;
  const a = V.dot(Su, w), b = V.dot(Sv, w);
  return [(G * a - F * b) / det, (E * b - F * a) / det];
}

// ------------------------------------------------------------------------------------------------ the spline in (u, v)

/** C2 cubic spline derivatives at the knots t for values y; natural ends, or a given end slope d0 / dn; closed = periodic. */
function slopes(t, y, closed, d0, dn) {
  const n = y.length, A = Array.from({ length: n }, () => new Array(n).fill(0)), B = new Array(n).fill(0).map(() => [0]);
  const h = (i) => t[i + 1] - t[i];
  const dy = (i) => y[(i + 1) % n] - y[i];
  for (let i = 0; i < n; i++) {
    if (!closed && i === 0) {
      if (d0 != null) { A[0][0] = 1; B[0][0] = d0; } else { A[0][0] = 2; A[0][1] = 1; B[0][0] = 3 * dy(0) / h(0); }
    } else if (!closed && i === n - 1) {
      if (dn != null) { A[i][i] = 1; B[i][0] = dn; } else { A[i][i - 1] = 1; A[i][i] = 2; B[i][0] = 3 * dy(i - 1) / h(i - 1); }
    } else {
      const p = (i + n - 1) % n, q = (i + 1) % n, hp = h(closed && i === 0 ? n - 1 : i - 1), hn = h(i);
      A[i][p] += hn; A[i][i] += 2 * (hp + hn); A[i][q] += hp;
      B[i][0] = 3 * (hn * dy(p) / hp + hp * dy(i) / hn);
    }
  }
  const X = V.solve(A, B);
  if (!X) fail('nurbs.err.fit_singular');
  return X.map((r) => r[0]);
}

/** A cubic Hermite value and derivative on [0, h]. */
function hermite(a, b, ma, mb, h, x) {
  const s = x / h, s2 = s * s, s3 = s2 * s;
  return [
    (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * ma + (-2 * s3 + 3 * s2) * b + (s3 - s2) * h * mb,
    ((6 * s2 - 6 * s) * a + (3 * s2 - 4 * s + 1) * h * ma + (-6 * s2 + 6 * s) * b + (3 * s2 - 2 * s) * h * mb) / h,
  ];
}

/** The path through the places `uv`: knots t (chord length on the surface), values and slopes; kept inside the surface.
 *  dd0 / ddn (MW.810): the second derivative [u'', v''] wanted at the start / end. The end stretch gets a quintic term that changes
 *  only that: value, slope there and everything at the stretch's other end stay as the cubic has them. */
function uvPath(s, T, uv, { closed, d0 = null, dn = null, dd0 = null, ddn = null }) {
  const pts = uv.map((q) => S.point(s, q[0], q[1]));
  const n = uv.length, segs = closed ? n : n - 1;
  const t = [0];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n, len = V.dist(pts[i], pts[j]);
    if (!(len > 1e-9 * T.size)) fail('nurbs.err.onsurf_same', { n: j + 1 });
    for (const [k, on, span] of [[0, T.closedU, T.ub - T.ua], [1, T.closedV, T.vb - T.va]]) {
      if (on && Math.abs(uv[j][k] - uv[i][k]) > span * (0.5 + 1e-9)) fail('nurbs.err.onsurf_seam', { n: i + 1, m: j + 1 });
    }
    t.push(t[i] + len);
  }
  const m = [0, 1].map((k) => slopes(t, uv.map((q) => q[k]), closed, d0 ? d0[k] : null, dn ? dn[k] : null));
  const lim = [[T.ua, T.ub], [T.va, T.vb]];
  // value, first and second derivative of one stretch
  const seg = (i, k, x) => {
    const j = (i + 1) % n, h = t[i + 1] - t[i], a = uv[i][k], b = uv[j][k], ma = m[k][i], mb = m[k][j], w = x / h, c = 1 - w;
    const out = hermite(a, b, ma, mb, h, x);
    const c2a = (6 * (b - a) - h * (4 * ma + 2 * mb)) / (h * h), c2b = (-6 * (b - a) + h * (2 * ma + 4 * mb)) / (h * h);
    out.push(c2a + (c2b - c2a) * w);
    if (dd0 && i === 0) {
      const D = dd0[k] - c2a;
      out[0] += D * h * h * w * w * c * c * c / 2; out[1] += D * h * w * c * c * (2 - 5 * w) / 2; out[2] += D * c * (1 - 8 * w + 10 * w * w);
    }
    if (ddn && i === segs - 1) {
      const D = ddn[k] - c2b;
      out[0] += D * h * h * w * w * w * c * c / 2; out[1] += D * h * w * w * c * (3 - 5 * w) / 2; out[2] += D * w * (3 - 12 * w + 10 * w * w);
    }
    return out;
  };
  // a path that would run off the surface is pulled in by easing the slopes at the ends of that stretch (it stays through every point)
  for (let pass = 0; pass < 60; pass++) {
    let out = false;
    for (let i = 0; i < segs; i++) for (let k = 0; k < 2; k++) {
      const [a, b] = lim[k], eps = 1e-9 * (b - a);
      for (let q = 1; q < 48; q++) {
        const x = seg(i, k, (t[i + 1] - t[i]) * q / 48)[0];
        if (x >= a - eps && x <= b + eps) continue;
        const j = (i + 1) % n;
        const pinned = (e) => !closed && ((e === 0 && d0) || (e === n - 1 && dn));
        if (!pinned(i)) m[k][i] *= 0.6;
        if (!pinned(j)) m[k][j] *= 0.6;
        if (pinned(i) && pinned(j)) fail('nurbs.err.onsurf_runs_off', { n: i + 1 });
        out = true; break;
      }
    }
    if (!out) break;
    if (pass === 59) fail('nurbs.err.onsurf_runs_off', { n: 1 });
  }
  return { t, segs, at: (i, x) => { const U = seg(i, 0, x), W = seg(i, 1, x); return { u: clamp(U[0], T.ua, T.ub), v: clamp(W[0], T.va, T.vb), du: U[1], dv: W[1], ddu: U[2], ddv: W[2] }; } };
}

/** The places (in one stretch's own parameter) where the path crosses a knot line of the surface: its derivatives may jump there. */
function crossings(s, path, i) {
  const h = path.t[i + 1] - path.t[i], cuts = [];
  const lines = [[...new Set(s.knotsU)].slice(1, -1), [...new Set(s.knotsV)].slice(1, -1)];
  let prev = path.at(i, 0), x0 = 0;
  for (let q = 1; q <= 48; q++) {
    const x1 = h * q / 48, cur = path.at(i, x1);
    for (let k = 0; k < 2; k++) {
      const get = (p) => (k ? p.v : p.u);
      for (const knot of lines[k]) {
        if ((get(prev) - knot) * (get(cur) - knot) >= 0) continue;
        let lo = x0, hi = x1;
        for (let it = 0; it < 50; it++) { const md = (lo + hi) / 2; if ((get(path.at(i, lo)) - knot) * (get(path.at(i, md)) - knot) <= 0) hi = md; else lo = md; }
        cuts.push(lo);
      }
    }
    prev = cur; x0 = x1;
  }
  return cuts.sort((a, b) => a - b).filter((x, k, a) => x > 1e-9 * h && x < h * (1 - 1e-9) && (!k || x - a[k - 1] > 1e-9 * h));
}

/** The part of S_uu u'² + 2 S_uv u' v' + S_vv v'²: the second derivative of S(c) that comes from the surface alone. */
const bend = (D, p, q) => V.add(V.add(V.mul(D[2][0], p * p), V.mul(D[1][1], 2 * p * q)), V.mul(D[0][2], q * q));

/** The curvature vector of S(c(t)) at one end of a stretch (x = 0 or its length). At a knot line the surface's second derivatives
 *  differ from side to side, so they are read on the side the path runs on. */
function trueCurvature(s, path, i, x) {
  const c = path.at(i, x), e = 1e-9 * (path.t[i + 1] - path.t[i]), near = path.at(i, x > 0 ? x - e : x + e), D = S.derivs(s, near.u, near.v, 2);
  const d1 = V.add(V.mul(D[1][0], c.du), V.mul(D[0][1], c.dv));
  const d2 = V.add(bend(D, c.du, c.dv), V.add(V.mul(D[1][0], c.ddu), V.mul(D[0][1], c.ddv)));
  const l2 = V.dot(d1, d1);
  return V.mul(V.sub(d2, V.mul(d1, V.dot(d2, d1) / l2)), 1 / l2);
}

/** The curvature vector of a cubic piece at its first control point (a, b, c = the first three, from that end). */
function endCurvature(a, b, c) {
  const e1 = V.sub(b, a), l2 = V.dot(e1, e1), d2 = V.add(V.sub(c, V.mul(b, 2)), a);
  return V.mul(V.sub(d2, V.mul(e1, V.dot(d2, e1) / l2)), 2 / (3 * l2));
}

/** S(c(t)) of the path as one cubic NURBS curve within tol. The two end pieces of an open curve also carry the true curvature (MW.810). */
function toCurve(s, T, path, tol, closed = false) {
  const beziers = [], breaks = [0];
  let deviation = 0;
  const at = (i, x) => { const c = path.at(i, x), p = S.point(s, c.u, c.v); if (nearPole(T, p, tol)) fail('nurbs.err.onsurf_pole'); return p; };
  const tan = (i, x) => {   // S_u u' + S_v v', one-sided by the sample asked for
    const c = path.at(i, x), D = S.derivs(s, c.u, c.v, 1);
    return V.add(V.mul(D[1][0], c.du), V.mul(D[0][1], c.dv));
  };
  for (let i = 0; i < path.segs; i++) {
    const h = path.t[i + 1] - path.t[i];
    const stops = [0, ...crossings(s, path, i), h];
    const piece = (a, b, depth) => {
      const L = b - a, e = 1e-9 * L;
      const p0 = at(i, a), p3 = at(i, b);
      const p1 = V.add(p0, V.mul(tan(i, a + e), L / 3)), p2 = V.sub(p3, V.mul(tan(i, b - e), L / 3));
      let err = 0;
      for (const f of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
        const g = 1 - f, q = at(i, a + L * f);
        const z = [0, 1, 2].map((k) => g * g * g * p0[k] + 3 * g * g * f * p1[k] + 3 * g * f * f * p2[k] + f * f * f * p3[k]);
        err = Math.max(err, V.dist(q, z));
      }
      // the curvature at the curve's own two ends is what a later curve matches: short enough end pieces give it to 0.1 %
      let bent = false;
      // (not below a piece of 1/5000 of the surface: shorter control arms only measure rounding)
      if (!closed && L > 2e-4 * T.size) for (const [mine, x, q0, q1, q2] of [[i === 0 && a === 0, 0, p0, p1, p2], [i === path.segs - 1 && b === h, h, p3, p2, p1]]) {
        if (!mine) continue;
        const want = trueCurvature(s, path, i, x);
        if (V.dist(endCurvature(q0, q1, q2), want) > 1e-3 * Math.max(V.len(want), 0.1 / T.size)) bent = true;
      }
      if ((err > tol * 0.8 || bent) && depth < 16 && beziers.length < 20000) { const md = (a + b) / 2; piece(a, md, depth + 1); piece(md, b, depth + 1); return; }
      deviation = Math.max(deviation, err);
      beziers.push([p0, p1, p2, p3]); breaks.push(path.t[i] + b);
    };
    for (let k = 0; k + 1 < stops.length; k++) piece(stops[k], stops[k + 1], 0);
  }
  if (deviation > tol) fail('nurbs.err.onsurf_tol', { tol });
  const end = breaks[breaks.length - 1];
  const knots = [0, 0, 0, 0];
  for (let k = 1; k + 1 < breaks.length; k++) knots.push(breaks[k], breaks[k], breaks[k]);
  knots.push(end, end, end, end);
  const cvs = [beziers[0][0]];
  for (const b of beziers) cvs.push(b[1], b[2], b[3]);
  let curve = { deg: 3, knots, cvs, w: null };
  // where the two sides leave a joint with one tangent the extra knot says nothing: take it out
  for (let k = 1; k + 1 < breaks.length; k++) curve = C.removeKnot(curve, breaks[k], 1, 1e-10 * T.size).curve;
  return { curve, deviation };
}

/** Where and which way an end of another curve hands over to the new curve's start (arrive: false) or end (arrive: true). */
function handOver(s, T, m, arrive, tol) {
  if (!m || !m.curve) return null;
  const c = m.curve, [a, b] = C.domain(c), atEnd = m.end === 'end', u = atEnd ? b : a;
  const p = C.point(c, u);
  const uv = uvAt(s, p, Math.max(tol, 0.01));
  if (m.cont === 'G0') return { p, uv, dir: null };
  let dir = V.norm(C.derivs(c, atEnd ? b - (b - a) * 1e-12 : a, 1)[1]);
  if (atEnd === arrive) dir = V.mul(dir, -1);
  const n = S.normal(s, uv[0], uv[1]), out = Math.asin(clamp(Math.abs(V.dot(dir, n)), 0, 1)) * 180 / Math.PI;
  if (out > 0.5) fail('nurbs.err.onsurf_tangent', { deg: r3(out) });
  const D = S.derivs(s, uv[0], uv[1], 1), flat = V.norm(V.sub(dir, V.mul(n, V.dot(dir, n))));
  const d = toUV(D[1][0], D[0][1], flat);
  if (!d) fail('nurbs.err.onsurf_pole');
  if (m.cont !== 'G2') return { p, uv, dir: d };
  // MW.810: the curvature. |S_u u' + S_v v'| = 1 here, so the surface alone gives the part along its normal (the second fundamental
  // form in that direction); only the part across the path, within the tangent plane, is free to choose.
  // second derivatives on the side the new curve runs into from here (they differ across a knot line of the surface)
  const on = [s.knotsU, s.knotsV].map((knots, k) => {
    const span = k ? T.vb - T.va : T.ub - T.ua, kn = knots.find((x) => Math.abs(x - uv[k]) <= 1e-7 * span);
    if (kn !== undefined) uv[k] = kn;
    return uv[k] + (Math.abs(d[k]) * T.size > 1e-9 * span ? Math.sign(d[k]) * (arrive ? -1e-9 : 1e-9) * span : 0);
  });
  const t = V.norm(flat), side = V.cross(n, t), A = bend(S.derivs(s, on[0], on[1], 2), d[0], d[1]);
  const want = C.curvatureVector(c, u), have = V.dot(A, n), across = V.dot(want, side);
  const got = V.add(V.mul(n, have), V.mul(side, across)), size = Math.max(V.len(want), Math.abs(have));
  if (V.dist(got, want) > Math.max(0.009 * size, 0.5 * STRAIGHT / T.size)) fail('nurbs.err.onsurf_curv', { want: r6(V.dot(want, n)), have: r6(have) });
  const dd = toUV(D[1][0], D[0][1], V.sub(V.mul(side, across), A));
  return { p, uv, dir: d, dd, curv: { c, u, want } };
}

const cleanUV = (T, q) => {
  if (!Array.isArray(q) || q.length < 2 || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) fail('nurbs.err.onsurf_points');
  return [clamp(q[0], T.ua, T.ub), clamp(q[1], T.va, T.vb)];
};

export function fitOnSurface(s, uv, { tol = 0.01, closed = false, start = null, end = null } = {}) {
  if (!(tol >= 1e-6 && tol <= 1000)) fail('nurbs.err.onsurf_tol', { tol });
  if (!Array.isArray(uv) || uv.length > MAX_POINTS) fail('nurbs.err.onsurf_points');
  const T = traits(s);
  let P = uv.map((q) => cleanUV(T, q));
  if (closed && (start || end)) fail('nurbs.err.onsurf_closed_match');
  const a = handOver(s, T, start, false, tol), b = handOver(s, T, end, true, tol);
  // the matched end is the other curve's own end: a click on it (within 5 % of the next chord) is that point, else it is added
  const pin = (h, at) => {
    if (!h) return;
    const near = at === 0 ? 1 : P.length - 2;
    const d = V.dist(S.point(s, ...P[at === 0 ? 0 : P.length - 1]), h.p);
    const chord = P.length > 1 ? V.dist(S.point(s, ...P[near]), h.p) : d;
    if (d <= 0.05 * chord) P[at === 0 ? 0 : P.length - 1] = h.uv;
    else if (at === 0) P.unshift(h.uv); else P.push(h.uv);
  };
  pin(a, 0); pin(b, 1);
  if (P.length < (closed ? 3 : 2)) fail('nurbs.err.onsurf_few', { n: closed ? 3 : 2 });
  for (const q of P) if (nearPole(T, S.point(s, q[0], q[1]), tol)) fail('nurbs.err.onsurf_pole');
  const path = uvPath(s, T, P, { closed, d0: a ? a.dir : null, dn: b ? b.dir : null, dd0: a?.dd || null, ddn: b?.dd || null });
  const r = toCurve(s, T, path, tol, closed);
  // MW.810: the curvature at each matched joint, read back from the two curves themselves
  const joints = [];
  for (const [side, h] of [['start', a], ['end', b]]) {
    if (!h?.curv) continue;
    const [lo, hi] = C.domain(r.curve), mine = C.curvatureVector(r.curve, side === 'start' ? lo : hi);
    const k = V.len(h.curv.want), diff = V.dist(mine, h.curv.want), straight = k * T.size <= STRAIGHT;
    if (straight ? diff * T.size > STRAIGHT : diff > 0.01 * k) fail('nurbs.err.onsurf_curv_miss', { side });
    joints.push({ side, k, mine: V.len(mine), percent: straight ? 0 : 100 * diff / k, straight });
  }
  return { curve: r.curve, uv: P, deviation: r.deviation, closed: !!closed, length: C.arcLength(r.curve), ...(joints.length ? { joints } : {}) };
}

// ------------------------------------------------------------------------------------------------ offset along the surface

/** Walk `len` mm along the geodesic that leaves (u, v) in the 3-D direction `dir`, in n Runge–Kutta steps. */
function walk(s, T, u, v, dir, len, n) {
  const D0 = S.derivs(s, u, v, 1), d0 = toUV(D0[1][0], D0[0][1], dir);
  if (!d0) fail('nurbs.err.onsurf_pole');
  const f = (y) => {   // y = [u, v, u', v']: the acceleration that has no part in the tangent plane
    const D = S.derivs(s, clamp(y[0], T.ua, T.ub), clamp(y[1], T.va, T.vb), 2), p = y[2], q = y[3];
    const A = V.add(V.add(V.mul(D[2][0], p * p), V.mul(D[1][1], 2 * p * q)), V.mul(D[0][2], q * q));
    const k = toUV(D[1][0], D[0][1], A);
    if (!k) fail('nurbs.err.onsurf_pole');
    return [p, q, -k[0], -k[1]];
  };
  let y = [u, v, d0[0], d0[1]];
  const h = len / n, add = (a, b, k) => a.map((x, i) => x + b[i] * k);
  for (let i = 0; i < n; i++) {
    const k1 = f(y), k2 = f(add(y, k1, h / 2)), k3 = f(add(y, k2, h / 2)), k4 = f(add(y, k3, h));
    y = y.map((x, j) => x + h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    for (const [j, a, b, shut] of [[0, T.ua, T.ub, T.closedU], [1, T.va, T.vb, T.closedV]]) {
      const eps = 1e-7 * (b - a);
      if (y[j] < a - eps || y[j] > b + eps) fail(shut ? 'nurbs.err.onsurf_offset_seam' : 'nurbs.err.onsurf_offset_off');
    }
  }
  const uu = clamp(y[0], T.ua, T.ub), vv = clamp(y[1], T.va, T.vb);
  return { u: uu, v: vv, p: S.point(s, uu, vv) };
}

export function offsetOnSurface(s, curve, distance, { tol = 0.01 } = {}) {
  if (!(tol >= 1e-6 && tol <= 1000)) fail('nurbs.err.onsurf_tol', { tol });
  if (!Number.isFinite(distance) || distance === 0) fail('nurbs.err.onsurf_distance');
  const T = traits(s), [a, b] = C.domain(curve), e = C.endsOf(curve);
  const closed = V.dist(e.start, e.end) <= Math.max(tol, 1e-9 * T.size);
  // no sharp corners: an offset of one leaves a gap or a fold there
  const inner = [...new Set(curve.knots)].filter((k) => k > a && k < b);
  const dirAt = (t) => V.norm(C.derivs(curve, t, 1)[1]);
  for (const k of inner) if (V.dot(dirAt(k - (b - a) * 1e-10), dirAt(k + (b - a) * 1e-10)) < Math.cos(Math.PI / 360)) fail('nurbs.err.onsurf_offset_corner');
  if (closed && V.dot(dirAt(a), dirAt(b)) < Math.cos(Math.PI / 360)) fail('nurbs.err.onsurf_offset_corner');
  const one = (t, uv0) => {
    const p = C.point(curve, t);
    const r = S.closestPoint(s, p, uv0 ? { uv0 } : {});
    const q = r.d > Math.max(tol, 0.01) ? S.closestPoint(s, p) : r;
    if (q.d > Math.max(2 * tol, 0.05)) fail('nurbs.err.onsurf_off', { mm: r3(q.d), tol: Math.max(2 * tol, 0.05) });
    const n = S.normal(s, q.u, q.v), d = dirAt(t), flat = V.sub(d, V.mul(n, V.dot(d, n)));
    const side = V.mul(V.norm(V.cross(n, flat)), Math.sign(distance));
    let prev = walk(s, T, q.u, q.v, side, Math.abs(distance), 8), got = prev;
    for (let k = 16; k <= 1024; k *= 2) {
      got = walk(s, T, q.u, q.v, side, Math.abs(distance), k);
      if (V.dist(got.p, prev.p) <= tol / 50) break;
      prev = got;
    }
    if (nearPole(T, got.p, tol)) fail('nurbs.err.onsurf_pole');
    return { uv: [got.u, got.v], p: got.p, foot: [q.u, q.v], on: p };
  };
  let N = Math.min(64, Math.max(16, inner.length + 1));
  for (;;) {
    const list = [];
    let uv0 = null;
    const count = closed ? N : N + 1;
    for (let i = 0; i < count; i++) { const x = one(a + (b - a) * i / N, uv0); uv0 = x.foot; list.push(x); }
    for (let i = 0; i + 1 < list.length + (closed ? 1 : 0); i++) {
      const p = list[i], q = list[(i + 1) % list.length];
      if (!(V.dot(V.sub(q.p, p.p), V.sub(q.on, p.on)) > 0)) fail('nurbs.err.onsurf_offset_fold', { mm: Math.abs(distance) });
    }
    const path = uvPath(s, T, list.map((x) => x.uv), { closed });
    const r = toCurve(s, T, path, tol / 2, closed);
    // the true offset half way between the samples must lie on the fitted curve
    let worst = 0;
    for (let i = 0; i < N; i++) { const x = one(a + (b - a) * (i + 0.5) / N, list[i].foot); worst = Math.max(worst, C.closestParam(r.curve, x.p).d); }
    if (worst <= tol) return { curve: r.curve, deviation: Math.max(worst, r.deviation), closed, length: C.arcLength(r.curve) };
    if (N >= 512) fail('nurbs.err.onsurf_tol', { tol });
    N *= 2;
  }
}

// ------------------------------------------------------------------------------------------------ the record kept on a curve

const ID = /^[A-Za-z0-9_.-]{1,64}$/;
const END = /^[A-Za-z0-9_.-]{1,64}\.(start|end)$/;

/** Untrusted in: { surface, uv?, closed?, tol?, startTo?, startMatch?, endTo?, endMatch? } or null. */
export function cleanOn(x) {
  if (!x || typeof x !== 'object' || typeof x.surface !== 'string' || !ID.test(x.surface)) return null;
  const out = { surface: x.surface };
  if (Array.isArray(x.uv) && x.uv.length >= 2 && x.uv.length <= MAX_POINTS && x.uv.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]))) {
    out.uv = x.uv.map((q) => [q[0], q[1]]);
    out.closed = x.closed === true;
    out.tol = Number.isFinite(x.tol) && x.tol >= 1e-6 && x.tol <= 1000 ? x.tol : 0.01;
    for (const side of ['start', 'end']) {
      if (typeof x[side + 'To'] === 'string' && END.test(x[side + 'To'])) { out[side + 'To'] = x[side + 'To']; out[side + 'Match'] = ['G0', 'G2'].includes(x[side + 'Match']) ? x[side + 'Match'] : 'G1'; }
    }
  }
  return out;
}
