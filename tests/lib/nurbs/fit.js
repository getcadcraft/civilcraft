/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * fit.js — cc-nurbs (0.8 SU.747b): curves through or near points. DOM-free.
 *
 * The NURBS Book (Piegl & Tiller, 2nd ed.) § 9.2: parameters by chord length (eq. 9.5) or centripetal (9.6), knots by
 * averaging (9.8), global interpolation (A9.1) with end derivatives (§ 9.2.2: each derivative condition adds one control point
 * and one row; its parameter is counted twice in the averaging, which keeps the system solvable); § 9.4.1 least-squares
 * approximation with the ends fixed (knots eq. 9.68–9.69, normal equations 9.66–9.67).
 *
 *   params(Q, kind = 'chord' | 'centripetal' | 'uniform') → [0 … 1]
 *   averagedKnots(t, p, count) → clamped knots for `count` control points from parameters t (repeated where a derivative is given)
 *   interpolate(Q, p, { kind, params, d0, d1 }) → curve through every point (d0 / d1: the first derivative at the ends, as vectors)
 *   approximate(Q, p, count, { kind, params, knots }) → curve with `count` control points, ends on Q[0] and Q[last], least squares
 *   fitFixedKnots(Q, t, p, knots, { fixEnds = true, weights }) → curve with the given knots (least squares)
 *   deviation(c, Q) → { max, mean, at } (closest-point distance of each point to the curve)
 *   rebuild(c, count, p = c.deg, { samples }) → { curve, deviation } (same parameterisation, new control points)
 *   rebuildToTolerance(c, tol, { degree, maxPoints }) → { curve, points, maxDeviation } | null: the fewest control points within tol,
 *     ends and end tangents kept, corners kept (MW.259); null when nothing with fewer points than the original does it
 *   curveFromPolyline(points, tol, { corner }) → { curve, maxDeviation }: a line, or a smooth curve through the points' run, split at corners
 *   interpolateMany(lists, t, p, { d0, d1 }) → { deg, knots, rows }: one interpolation matrix, many point lists of any dimension
 *     (the columns of a net: skinning, Gordon) — rows[k] are list k's control points; d0 / d1 are per-list end derivatives
 *   fitSurfaceGrid(Q, tu, tv, du, dv, Ku, Kv) → surface fitted to a grid of points Q[i][j] at (tu[i], tv[j]) (tensor least squares,
 *     rows then columns: exact for a grid, NURBS Book § 9.4.1 applied twice), corners on the grid's corners
 *   fitSurfaceTo(f, du, dv, tol, { maxCvs, samples }) → { surface, deviation } for f(u, v) on [0, 1]², refined until within tol
 *   fitTo(f, p, tol, { maxCvs, samples, start }) → { curve, deviation } for a parametric function f(t), t in [0, 1], refining
 *     the control-point count until the sampled deviation (at points between the fitting samples) is within tol
 */
import { findSpan, basisFuns, dersBasisFuns, clampedUniform } from './basis.js';
import * as C from './curve.js';
import * as V from './vec.js';

const { fail } = C;

export function params(Q, kind = 'chord') {
  const n = Q.length;
  if (n < 2) return [0];
  const d = [0];
  for (let i = 1; i < n; i++) {
    const l = V.dist(Q[i], Q[i - 1]);
    d.push(d[i - 1] + (kind === 'uniform' ? 1 : kind === 'centripetal' ? Math.sqrt(l) : l));
  }
  const total = d[n - 1];
  if (!(total > 0)) return Q.map((_, i) => i / (n - 1));
  return d.map((x) => x / total);
}

export function averagedKnots(t, p, count) {
  const U = new Array(p + 1).fill(0);
  const inner = count - p - 1;
  // A9.1 / eq. 9.8 generalised to a parameter list whose length may exceed `count` (approximation) or equal it
  if (t.length === count) {
    for (let j = 1; j <= inner; j++) { let s = 0; for (let i = j; i < j + p; i++) s += t[i]; U.push(s / p); }
  } else {
    const d = t.length / (count - p);
    for (let j = 1; j <= inner; j++) { const i = Math.floor(j * d), a = j * d - i; U.push((1 - a) * t[i - 1] + a * t[i]); }
  }
  for (let i = 0; i <= p; i++) U.push(1);
  return U;
}

function rowAt(p, U, n, u, der = 0) {
  const row = new Array(n + 1).fill(0), k = findSpan(n, p, u, U);
  const N = der ? dersBasisFuns(k, u, p, der, U)[der] : basisFuns(k, u, p, U);
  for (let j = 0; j <= p; j++) row[k - p + j] = N[j];
  return row;
}

export function interpolate(Q, p, { kind = 'chord', params: t0 = null, d0 = null, d1 = null } = {}) {
  const m = Q.length;
  if (m < 2) fail('nurbs.err.cv_count', { min: 2 });
  const t = t0 ? t0.slice() : params(Q, kind);
  const count = m + (d0 ? 1 : 0) + (d1 ? 1 : 0);
  const deg = Math.min(p, count - 1);
  const tk = [...(d0 ? [t[0]] : []), ...t, ...(d1 ? [t[m - 1]] : [])];
  const U = averagedKnots(tk, deg, count), n = count - 1;
  const A = [], B = [];
  Q.forEach((q, i) => {
    A.push(rowAt(deg, U, n, t[i]));
    B.push([q[0], q[1], q.length > 2 ? q[2] : 0]);
    if (i === 0 && d0) { A.push(rowAt(deg, U, n, t[0], 1)); B.push(d0.slice(0, 3)); }
    if (i === m - 1 && d1) { A.push(rowAt(deg, U, n, t[m - 1], 1)); B.push(d1.slice(0, 3)); }
  });
  const P = V.solve(A, B);
  if (!P) fail('nurbs.err.fit_singular');
  return { deg, knots: U, cvs: P, w: null };
}

export function fitFixedKnots(Q, t, p, U, { fixEnds = true, weights = null } = {}) {
  const n = U.length - p - 2, m = Q.length - 1;
  const P = new Array(n + 1);
  if (fixEnds) { P[0] = Q[0].slice(0, 3); P[n] = Q[m].slice(0, 3); }
  const lo = fixEnds ? 1 : 0, hi = fixEnds ? n - 1 : n, k = hi - lo + 1;
  if (k <= 0) return { deg: p, knots: U.slice(), cvs: P.map((q, i) => q || Q[Math.round(i * m / n)].slice(0, 3)), w: null };
  const NtN = Array.from({ length: k }, () => new Array(k).fill(0)), NtR = Array.from({ length: k }, () => [0, 0, 0]);
  for (let i = 0; i <= m; i++) {
    if (fixEnds && (i === 0 || i === m)) continue;
    const row = rowAt(p, U, n, t[i]), wt = weights ? weights[i] : 1;
    let r = Q[i].slice(0, 3);
    if (fixEnds) r = V.sub(V.sub(r, V.mul(P[0], row[0])), V.mul(P[n], row[n]));
    for (let a = lo; a <= hi; a++) {
      if (!row[a]) continue;
      for (let b = lo; b <= hi; b++) if (row[b]) NtN[a - lo][b - lo] += wt * row[a] * row[b];
      for (let d = 0; d < 3; d++) NtR[a - lo][d] += wt * row[a] * r[d];
    }
  }
  // a control point no sample reaches would leave the system singular: tie it lightly to its neighbours (smoothing)
  for (let a = 0; a < k; a++) if (NtN[a][a] < 1e-12) {
    NtN[a][a] += 2e-6;
    if (a > 0) NtN[a][a - 1] -= 1e-6;
    if (a + 1 < k) NtN[a][a + 1] -= 1e-6;
  }
  const X = V.solve(NtN, NtR);
  if (!X) fail('nurbs.err.fit_singular');
  for (let a = lo; a <= hi; a++) P[a] = X[a - lo];
  return { deg: p, knots: U.slice(), cvs: P, w: null };
}

export function approximate(Q, p, count, { kind = 'chord', params: t0 = null, knots = null } = {}) {
  if (count > Q.length) fail('nurbs.err.cv_count', { min: count });
  const deg = Math.min(p, count - 1);
  const t = t0 ? t0.slice() : params(Q, kind);
  const U = knots ? knots.slice() : count === Q.length ? averagedKnots(t, deg, count) : averagedKnots(t, deg, count);
  return fitFixedKnots(Q, t, deg, U);
}

export function deviation(c, Q) {
  let max = 0, sum = 0, at = 0;
  Q.forEach((q, i) => { const d = C.closestParam(c, q).d; sum += d; if (d > max) { max = d; at = i; } });
  return { max, mean: Q.length ? sum / Q.length : 0, at };
}

export function rebuild(c, count, p = c.deg, { samples = null } = {}) {
  const [a, b] = C.domain(c), S = Math.max(samples || 0, count * 4, 32);
  const Q = [], t = [];
  for (let i = 0; i <= S; i++) { const u = a + (b - a) * i / S; Q.push(C.point(c, u)); t.push(i / S); }
  const deg = Math.min(p, count - 1);
  const out = approximate(Q, deg, count, { params: t, knots: clampedUniform(count, deg) });
  // measure between the fitting samples
  const M = [];
  for (let i = 0; i < S; i++) M.push(C.point(c, a + (b - a) * (i + 0.5) / S));
  return { curve: out, deviation: deviation(out, M) };
}

export function fitTo(f, p, tol, { maxCvs = 400, samples = 6, start = null } = {}) {
  let count = Math.max(p + 1, start || p + 1);
  let best = null;
  for (;;) {
    const S = Math.max(count * samples, 24), t = [], Q = [];
    for (let i = 0; i <= S; i++) { t.push(i / S); Q.push(f(i / S)); }
    const c = fitFixedKnots(Q, t, p, clampedUniform(count, p));
    let max = 0;
    for (let i = 0; i < S; i++) { const s = (i + 0.5) / S, d = V.dist(C.point(c, s), f(s)); if (d > max) max = d; }
    best = { curve: c, deviation: max };
    if (max <= tol || count >= maxCvs) return best;
    count = Math.min(maxCvs, Math.ceil(count * 1.5) + 1);
  }
}

export function interpolateMany(lists, t, p, { d0 = null, d1 = null } = {}) {
  const m = t.length, count = m + (d0 ? 1 : 0) + (d1 ? 1 : 0), deg = Math.min(p, count - 1);
  const tk = [...(d0 ? [t[0]] : []), ...t, ...(d1 ? [t[m - 1]] : [])];
  const U = averagedKnots(tk, deg, count), n = count - 1, dim = lists[0][0].length;
  const A = [], B = [];
  for (let i = 0; i < m; i++) {
    A.push(rowAt(deg, U, n, t[i])); B.push(lists.flatMap((L) => L[i]));
    if (i === 0 && d0) { A.push(rowAt(deg, U, n, t[0], 1)); B.push(lists.flatMap((_, k) => d0[k])); }
    if (i === m - 1 && d1) { A.push(rowAt(deg, U, n, t[m - 1], 1)); B.push(lists.flatMap((_, k) => d1[k])); }
  }
  const X = V.solve(A, B);
  if (!X) fail('nurbs.err.fit_singular');
  const rows = lists.map((_, k) => X.map((r) => r.slice(k * dim, k * dim + dim)));
  return { deg, knots: U, rows };
}

function lsqMany(lists, t, p, U) {
  // least squares with fixed knots and ends, many lists of points (any dimension) sharing one matrix
  const n = U.length - p - 2, m = t.length - 1, dim = lists[0][0].length;
  if (n === m) {
    const A = t.map((u) => rowAt(p, U, n, u)), X = V.solve(A, t.map((_, i) => lists.flatMap((L) => L[i])));
    if (!X) fail('nurbs.err.fit_singular');
    return lists.map((_, k) => X.map((r) => r.slice(k * dim, k * dim + dim)));
  }
  const k = n - 1, rows = [];
  if (k === 0) return lists.map((L) => [L[0].slice(), L[m].slice()]);   // MW.1035: two control points, both ends fixed: nothing to solve
  for (let i = 1; i < m; i++) rows.push(rowAt(p, U, n, t[i]));
  const NtN = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (const r of rows) s += r[a + 1] * r[b + 1]; return s; }));
  for (let a = 0; a < k; a++) if (NtN[a][a] < 1e-12) NtN[a][a] = 1e-12;
  const R = Array.from({ length: k }, () => new Array(lists.length * dim).fill(0));
  rows.forEach((r, ii) => {
    const i = ii + 1;
    lists.forEach((L, li) => {
      for (let d = 0; d < dim; d++) {
        const rv = L[i][d] - r[0] * L[0][d] - r[n] * L[m][d];
        for (let a = 0; a < k; a++) if (r[a + 1]) R[a][li * dim + d] += r[a + 1] * rv;
      }
    });
  });
  const X = V.solve(NtN, R);
  if (!X) fail('nurbs.err.fit_singular');
  return lists.map((L, li) => [L[0].slice(), ...X.map((r) => r.slice(li * dim, li * dim + dim)), L[m].slice()]);
}

export function fitSurfaceGrid(Q, tu, tv, du, dv, Ku, Kv) {
  // rows: each Q[i] (along v) → control points in v; then columns of those → control points in u
  const rowsV = lsqMany(Q, tv, dv, Kv);                 // rowsV[i][j'] (i over the grid's u samples)
  const nvc = rowsV[0].length;
  const cols = Array.from({ length: nvc }, (_, j) => rowsV.map((r) => r[j]));
  const colsU = lsqMany(cols, tu, du, Ku);              // colsU[j'][i']
  const nuc = colsU[0].length;
  const cvs = Array.from({ length: nuc }, (_, i) => Array.from({ length: nvc }, (_, j) => colsU[j][i].slice(0, 3)));
  return { degU: du, degV: dv, knotsU: Ku.slice(), knotsV: Kv.slice(), cvs, w: null };
}

export function fitSurfaceTo(f, du, dv, tol, { maxCvs = 60, samples = 4, start = null } = {}) {
  let nu = Math.max(du + 1, start ? start[0] : du + 1), nv = Math.max(dv + 1, start ? start[1] : dv + 1);
  const evalS = (s, u, v) => {
    // inline tensor evaluation (polynomial surface) to keep fit.js free of surface.js
    const ku = findSpan(s.cvs.length - 1, s.degU, u, s.knotsU), kv = findSpan(s.cvs[0].length - 1, s.degV, v, s.knotsV);
    const Nu = basisFuns(ku, u, s.degU, s.knotsU), Nv = basisFuns(kv, v, s.degV, s.knotsV), o = [0, 0, 0];
    for (let a = 0; a <= s.degU; a++) for (let b = 0; b <= s.degV; b++) { const q = s.cvs[ku - s.degU + a][kv - s.degV + b], g = Nu[a] * Nv[b]; o[0] += g * q[0]; o[1] += g * q[1]; o[2] += g * q[2]; }
    return o;
  };
  for (;;) {
    const Su = Math.max(nu * samples, 12), Sv = Math.max(nv * samples, 12);
    const tu = Array.from({ length: Su + 1 }, (_, i) => i / Su), tv = Array.from({ length: Sv + 1 }, (_, j) => j / Sv);
    const Q = tu.map((u) => tv.map((v) => f(u, v)));
    const s = fitSurfaceGrid(Q, tu, tv, du, dv, clampedUniform(nu, du), clampedUniform(nv, dv));
    let maxU = 0, maxV = 0;
    for (let i = 0; i < Su; i++) for (let j = 0; j <= Sv; j += Math.max(1, Sv >> 3)) { const u = (i + 0.5) / Su; maxU = Math.max(maxU, V.dist(evalS(s, u, tv[j]), f(u, tv[j]))); }
    for (let j = 0; j < Sv; j++) for (let i = 0; i <= Su; i += Math.max(1, Su >> 3)) { const v = (j + 0.5) / Sv; maxV = Math.max(maxV, V.dist(evalS(s, tu[i], v), f(tu[i], v))); }
    let mid = 0;
    for (let i = 0; i < Su; i += Math.max(1, Su >> 3)) for (let j = 0; j < Sv; j += Math.max(1, Sv >> 3)) { const u = (i + 0.5) / Su, v = (j + 0.5) / Sv; mid = Math.max(mid, V.dist(evalS(s, u, v), f(u, v))); }
    const dev = Math.max(maxU, maxV, mid);
    if (dev <= tol || (nu >= maxCvs && nv >= maxCvs)) return { surface: s, deviation: dev };
    const nu0 = nu, nv0 = nv;
    if (maxU >= maxV * 0.5 && nu < maxCvs) nu = Math.min(maxCvs, Math.ceil(nu * 1.5) + 1);
    if (maxV >= maxU * 0.5 && nv < maxCvs) nv = Math.min(maxCvs, Math.ceil(nv * 1.5) + 1);
    if (nu === nu0 && nv === nv0) { if (nu < maxCvs) nu = Math.min(maxCvs, Math.ceil(nu * 1.5) + 1); else nv = Math.min(maxCvs, Math.ceil(nv * 1.5) + 1); }
  }
}

// ------------------------------------------------------------------------------------------------ MW.259: rebuild to a tolerance

/** Interior parameters where the curve turns a corner (the tangent jumps by more than `angle` radians). */
function corners(c, angle = 1e-3) {
  const [a, b] = C.domain(c), out = [];
  for (const u of new Set(c.knots)) {
    if (!(u > a && u < b) || c.knots.filter((k) => k === u).length < c.deg) continue;
    const [l, r] = C.split(c, u);
    const d0 = C.derivs(l, C.domain(l)[1], 1)[1], d1 = C.derivs(r, C.domain(r)[0], 1)[1];
    const n = V.len(d0) * V.len(d1);
    if (n > 0 && Math.atan2(V.len(V.cross(d0, d1)), V.dot(d0, d1)) > angle) out.push(u);
  }
  return out.sort((x, y) => x - y);
}

/** Do the points run along the straight segment from the first to the last (within tol, never turning back)? → the furthest, or null. */
function straightness(Q, tol) {
  const a = Q[0], b = Q[Q.length - 1], d = V.sub(b, a), L = V.len(d);
  if (!(L > tol)) return null;
  const e = V.mul(d, 1 / L);
  let max = 0, last = -tol;
  for (const q of Q) {
    const v = V.sub(q, a), s = V.dot(v, e), off = V.len(V.sub(v, V.mul(e, s)));
    if (off > tol || s < last - tol || s > L + tol) return null;
    last = Math.max(last, s); max = Math.max(max, off);
  }
  return max;
}

/**
 * How far curve `d` (on [0, 1]) is from `c`, both ways: from samples of one to the nearest place of the other, searched from the same
 * parameter (never less than the true distance, so a curve that passes really is within it), the three worst places searched again.
 * Stops as soon as `limit` is passed.
 */
function farBetween(c, d, S, limit = Infinity) {
  const [a, b] = C.domain(c);
  const fwd = (t) => { const q = C.point(c, a + (b - a) * t); const same = V.dist(C.point(d, t), q); return same <= limit / 4 ? same : Math.min(same, C.closestParam(d, q, { u0: t }).d); };
  const back = (t) => { const q = C.point(d, t), u = a + (b - a) * t; const same = V.dist(C.point(c, u), q); return same <= limit / 4 ? same : Math.min(same, C.closestParam(c, q, { u0: u }).d); };
  let max = 0;
  for (const f of [fwd, back]) {
    const v = [];
    for (let i = 0; i <= S; i++) { const x = f(i / S); v.push(x); if (x > limit) return x; if (x > max) max = x; }
    const worst = v.map((x, i) => [x, i]).sort((p, q) => q[0] - p[0]).slice(0, 3);
    for (const [, i] of worst) {
      let lo = Math.max(0, (i - 1) / S), hi = Math.min(1, (i + 1) / S);
      for (let k = 0; k < 24; k++) {   // golden section for the highest point between the two samples beside the worst
        const m1 = hi - 0.6180339887498949 * (hi - lo), m2 = lo + 0.6180339887498949 * (hi - lo);
        const f1 = f(m1), f2 = f(m2);
        if (f1 > max) max = f1;
        if (f2 > max) max = f2;
        if (f1 > f2) hi = m2; else lo = m1;
      }
      if (max > limit) return max;
    }
  }
  return max;
}

/** One piece with no corner in it. → { curve, maxDeviation } with fewer control points than `c`, or null. */
function rebuildSmooth(c, tol, degree, maxPoints) {
  const [a, b] = C.domain(c), w = b - a;
  const spans = new Set(c.knots).size - 1;
  const S = Math.min(4000, Math.max(240, 16 * spans));
  const Q = [];
  for (let i = 0; i <= S; i++) Q.push(C.point(c, a + w * i / S));
  const D0 = V.mul(C.derivs(c, a, 1)[1], w), D1 = V.mul(C.derivs(c, b, 1)[1], w);
  const have = c.cvs.length;
  const alongChord = (d) => V.len(V.cross(d, V.sub(Q[S], Q[0]))) <= 1e-9 * V.len(d) * V.dist(Q[S], Q[0]);
  if (have > 2 && alongChord(D0) && alongChord(D1) && straightness(Q, tol) !== null) return { curve: C.line(Q[0], Q[S]), maxDeviation: straightness(Q, tol) };

  const p = Math.max(1, Math.min(degree, 9));
  const min = p === 1 ? 2 : Math.max(p + 1, 4);
  const top = Math.min(maxPoints, have - 1);
  // where the curve bends, for the second choice of knots
  const bend = [];
  for (let i = 0; i <= S; i++) bend.push(Math.pow(V.len(C.derivs(c, a + w * i / S, 2)[2] || [0, 0, 0]) * w * w, 1 / Math.max(2, p)));
  const mean = bend.reduce((x, y) => x + y, 0) / bend.length || 1;
  const cum = [0];
  for (let i = 1; i <= S; i++) cum.push(cum[i - 1] + (bend[i] + bend[i - 1]) / 2 + mean * 0.5);
  const bentKnots = (n) => {
    const U = new Array(p + 1).fill(0), parts = n - p;
    for (let j = 1, i = 1; j < parts; j++) {
      const goal = cum[S] * j / parts;
      while (cum[i] < goal) i++;
      U.push((i - 1 + (goal - cum[i - 1]) / (cum[i] - cum[i - 1])) / S);
    }
    for (let k = 0; k <= p; k++) U.push(1);
    return U;
  };
  const unit = (d) => (V.len(d) > 1e-12 ? V.mul(d, 1 / V.len(d)) : null);
  const T0 = unit(D0), T1 = unit(D1);
  const fitWith = (n, U) => {
    // The ends are the curve's ends. Above degree 1 the second point from each end lies on the end tangent, its distance (the handle) free:
    // least squares for the handles h = (h0, h1) and the points between. Those points share one matrix M for x, y and z, so they are
    // solved first in terms of h, which leaves a 2 × 2 system for the handles.
    const m = Math.max(S, n * 8);
    const P = new Array(n);
    P[0] = Q[0].slice(); P[n - 1] = Q[S].slice();
    const held = p > 1;
    const lo = held ? 2 : 1, hi = held ? n - 3 : n - 2, k = Math.max(0, hi - lo + 1);
    const M = Array.from({ length: k }, () => new Array(k).fill(0)), R = Array.from({ length: k }, () => [0, 0, 0]);
    const B = Array.from({ length: k }, () => [0, 0]), G = [[0, 0], [0, 0]], g = [[0, 0, 0], [0, 0, 0]];
    for (let i = 1; i < m; i++) {
      const t = i / m, row = rowAt(p, U, n - 1, t);
      const q = m === S ? Q[i] : C.point(c, a + w * t);
      const e0 = held ? row[1] : 0, e1 = held ? row[n - 2] : 0;
      const at0 = row[0] + e0, at1 = row[n - 1] + e1;
      const r = [0, 1, 2].map((x) => q[x] - at0 * P[0][x] - at1 * P[n - 1][x]);
      G[0][0] += e0 * e0; G[0][1] += e0 * e1; G[1][0] += e0 * e1; G[1][1] += e1 * e1;
      for (let x = 0; x < 3; x++) { g[0][x] += e0 * r[x]; g[1][x] += e1 * r[x]; }
      for (let x = lo; x <= hi; x++) {
        if (!row[x]) continue;
        for (let y = lo; y <= hi; y++) if (row[y]) M[x - lo][y - lo] += row[x] * row[y];
        for (let d = 0; d < 3; d++) R[x - lo][d] += row[x] * r[d];
        B[x - lo][0] += row[x] * e0; B[x - lo][1] += row[x] * e1;
      }
    }
    for (let x = 0; x < k; x++) if (M[x][x] < 1e-12) M[x][x] += 1e-9;
    const Z = k ? V.solve(M, R.map((r, i) => [...r, ...B[i]])) : [];
    if (!Z) return null;
    const along = [T0, T1 && V.mul(T1, -1)];
    let h = [0, 0];
    if (held) {
      const A = [[0, 0], [0, 0]], f = [0, 0];
      for (let j = 0; j < 2; j++) {
        if (!along[j]) continue;
        for (let d = 0; d < 3; d++) f[j] += along[j][d] * (g[j][d] - Z.reduce((x, z, i) => x + B[i][j] * z[d], 0));
        for (let l = 0; l < 2; l++) {
          if (!along[l]) continue;
          A[j][l] = V.dot(along[j], along[l]) * (G[j][l] - Z.reduce((x, z, i) => x + B[i][j] * z[3 + l], 0));
        }
      }
      for (let j = 0; j < 2; j++) if (!(Math.abs(A[j][j]) > 1e-12)) { A[j] = [j === 0 ? 1 : 0, j === 1 ? 1 : 0]; f[j] = 0; }
      const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      if (Math.abs(det) > 1e-14) h = [(f[0] * A[1][1] - f[1] * A[0][1]) / det, (A[0][0] * f[1] - A[1][0] * f[0]) / det];
      // a handle that comes out backwards would turn the end tangent round: the original's own length instead
      if (T0 && !(h[0] > 0)) h[0] = V.len(D0) * U[p + 1] / p;
      if (T1 && !(h[1] > 0)) h[1] = V.len(D1) * (1 - U[n - 1]) / p;
      P[1] = T0 ? V.add(P[0], V.mul(T0, h[0])) : P[0].slice();
      P[n - 2] = T1 ? V.sub(P[n - 1], V.mul(T1, h[1])) : P[n - 1].slice();
    }
    for (let i = 0; i < k; i++) P[lo + i] = [0, 1, 2].map((d) => Z[i][d] - (T0 ? Z[i][3] * T0[d] * h[0] : 0) + (T1 ? Z[i][4] * T1[d] * h[1] : 0));
    return { deg: p, knots: U, cvs: P.map((q) => q.slice(0, 3)), w: null };
  };
  const attempt = (n) => {
    let best = null;
    for (const U of [clampedUniform(n, p), bentKnots(n)]) {
      const d = fitWith(n, U);
      if (!d) continue;
      const far = farBetween(c, d, Math.min(S, Math.max(240, 8 * n)), tol);
      if (far <= tol && (!best || far < best.maxDeviation)) best = { curve: d, maxDeviation: far };
    }
    return best;
  };

  // taking spare knots out answers exactly when the curve was only refined (any degree, rational too)
  let thin = c;
  const interior = () => [...new Set(thin.knots.slice(thin.deg + 1, thin.cvs.length))];
  for (let again = true; again && thin.cvs.length > thin.deg + 1;) {
    again = false;
    for (const u of interior()) {
      const r = C.removeKnot(thin, u, 1, Math.min(tol, 1e-7));
      if (r.removed) { thin = r.curve; again = true; }
    }
  }
  let found = null;
  if (thin.cvs.length < have && thin.deg === p) {
    const d = C.reparam(thin, 0, 1);
    const same = (x, y) => !y || (V.len(x) > 0 && V.dist(V.norm(x), y) <= 1e-6);
    const kept = same(C.derivs(d, 0, 1)[1], T0) && same(C.derivs(d, 1, 1)[1], T1);
    const far = kept ? farBetween(c, d, S, tol) : Infinity;
    if (far <= tol && d.cvs.length <= maxPoints) found = { curve: d, maxDeviation: far };
  }
  const limit = found ? Math.min(top, found.curve.cvs.length - 1) : top;
  let failed = min - 1;
  // every count up to 40, then in steps of about an eighth (the counts between are tried once one passes)
  const next = (n) => (n < 40 || n === limit ? n + 1 : Math.min(limit, Math.ceil(n * 1.12)));
  for (let n = min; n <= limit; n = next(n)) {
    const hit = attempt(n);
    if (!hit) { failed = n; continue; }
    for (let m = failed + 1; m < n; m++) { const e = attempt(m); if (e) return e; }
    return hit;
  }
  return found;
}

export function rebuildToTolerance(c, tol, { degree = 3, maxPoints = 400 } = {}) {
  if (!(tol > 0)) fail('nurbs.err.rebuild_tol', { tol, was: c.cvs.length });
  const cuts = corners(c);
  if (!cuts.length) {
    const r = rebuildSmooth(c, tol, degree, maxPoints);
    return r && { curve: r.curve, points: r.curve.cvs.length, maxDeviation: r.maxDeviation };
  }
  const pieces = [];
  let rest = c;
  for (const u of cuts) { const [l, r] = C.split(rest, u); pieces.push(l); rest = r; }
  pieces.push(rest);
  const done = pieces.map((x) => rebuildSmooth(x, tol, degree, maxPoints) || { curve: x, maxDeviation: 0 });
  const curve = C.join(done.map((x) => x.curve), tol);
  if (curve.cvs.length >= c.cvs.length || curve.cvs.length > maxPoints) return null;
  return { curve, points: curve.cvs.length, maxDeviation: Math.max(...done.map((x) => x.maxDeviation)) };
}

// ------------------------------------------------------------------------------------------------ 0.15 MW.739: round the sharp corners

/** A quintic Bézier that leaves `a` and arrives at `b` with their positions, directions and curvature (handles of length `s`). */
function cornerBlend(A, ua, B, ub, s) {
  const p0 = C.point(A, ua), p5 = C.point(B, ub);
  const t0 = V.norm(C.derivs(A, ua, 1)[1]), t1 = V.norm(C.derivs(B, ub, 1)[1]);
  const k0 = V.mul(C.curvatureVector(A, ua), s * s), k1 = V.mul(C.curvatureVector(B, ub), s * s);
  const p1 = V.add(p0, V.mul(t0, s / 5)), p4 = V.sub(p5, V.mul(t1, s / 5));
  const p2 = V.add(V.mul(k0, 1 / 20), V.sub(V.mul(p1, 2), p0)), p3 = V.add(V.mul(k1, 1 / 20), V.sub(V.mul(p4, 2), p5));
  return { deg: 5, knots: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], cvs: [p0, p1, p2, p3, p4, p5], w: null };
}

/** How far the blend and the two cut-off ends it replaces are apart, both ways (the corner itself included). */
function blendGap(tailA, headB, blend, S) {
  let max = 0;
  const near = (c, p) => C.closestParam(c, p).d;
  for (let i = 0; i <= S; i++) {
    const [b0, b1] = C.domain(blend), q = C.point(blend, b0 + (b1 - b0) * i / S);
    max = Math.max(max, Math.min(near(tailA, q), near(headB, q)));
    for (const c of [tailA, headB]) { const [a, b] = C.domain(c); max = Math.max(max, near(blend, C.point(c, a + (b - a) * i / S))); }
  }
  return max;
}

/**
 * Round every sharp corner of a joined curve so that no place moves more than `tol`: each corner is cut back on both sides and a
 * blend that keeps direction and curvature takes its place. The rest of the curve is left exactly as it was. A corner that folds
 * back on itself stays sharp. → { curve, rounded, kept, maxDeviation }
 */
export function roundCorners(c, tol) {
  if (!(tol > 0)) fail('nurbs.err.smooth_tol', { tol });
  const cuts = corners(c);
  const pieces = [];
  let rest = c;
  for (const u of cuts) { const [l, r] = C.split(rest, u); pieces.push(l); rest = r; }
  pieces.push(rest);
  const n = pieces.length;
  const ends = C.endsOf(c);
  const turnAt = (A, B) => {
    const d0 = V.norm(C.derivs(A, C.domain(A)[1], 1)[1]), d1 = V.norm(C.derivs(B, C.domain(B)[0], 1)[1]);
    return Math.atan2(V.len(V.cross(d0, d1)), V.dot(d0, d1));
  };
  const seam = V.dist(ends.start, ends.end) <= 1e-6 && turnAt(pieces[n - 1], pieces[0]) > 1e-3;
  const joints = [];   // [piece before, piece after]
  for (let i = 0; i + 1 < n; i++) joints.push([i, i + 1]);
  if (seam) joints.push([n - 1, 0]);
  const L = pieces.map((p) => C.arcLength(p));
  const count = new Array(n).fill(0);
  for (const [i, j] of joints) { count[i]++; count[j]++; }
  const cut = pieces.map(() => ({ from: 0, to: 0 }));   // length taken off each end
  const blends = [];
  let kept = 0, maxDeviation = 0, rounded = 0;
  for (const [i, j] of joints) {
    const A = pieces[i], B = pieces[j];
    if (turnAt(A, B) > Math.PI * 17 / 18) { kept++; blends.push(null); continue; }
    const room = (k) => L[k] * (count[k] > 1 ? 0.495 : 0.9);
    const most = Math.min(room(i), room(j));
    const make = (d) => {
      const ua = C.paramAtLength(A, L[i] - d), ub = C.paramAtLength(B, d);
      return { ua, ub, curve: cornerBlend(A, ua, B, ub, 2 * d), tail: C.split(A, ua)[1], head: C.split(B, ub)[0] };
    };
    let d = most, got = make(d), gap = blendGap(got.tail, got.head, got.curve, 24);
    if (gap > tol) {
      let lo = 0, hi = most;
      for (let k = 0; k < 28; k++) {
        const mid = (lo + hi) / 2, t = make(mid);
        if (blendGap(t.tail, t.head, t.curve, 24) > tol * 0.999) hi = mid; else lo = mid;
      }
      d = lo || most * 1e-6; got = make(d);
    }
    gap = blendGap(got.tail, got.head, got.curve, 96);
    maxDeviation = Math.max(maxDeviation, gap);
    cut[i].to = d; cut[j].from = d; blends.push(got.curve); rounded++;
  }
  if (!rounded) return { curve: c, rounded: 0, kept, maxDeviation: 0 };
  const trimmed = pieces.map((p, k) => {
    let q = p;
    if (cut[k].to > 0) q = C.split(q, C.paramAtLength(q, L[k] - cut[k].to))[0];
    if (cut[k].from > 0) q = C.split(q, C.paramAtLength(q, cut[k].from))[1];
    return q;
  });
  const list = [];
  for (let k = 0; k < n; k++) {
    list.push(trimmed[k]);
    const at = joints.findIndex(([i]) => i === k);
    if (at >= 0 && blends[at]) list.push(blends[at]);
  }
  return { curve: C.join(list, 1e-6), rounded, kept, maxDeviation };
}

export function curveFromPolyline(points, tol, { corner = Math.PI / 6 } = {}) {
  const Q = [];
  for (const p of points) if (!Q.length || V.dist(p, Q[Q.length - 1]) > 1e-9) Q.push([p[0], p[1], p.length > 2 ? p[2] : 0]);
  if (Q.length < 2) fail('nurbs.err.cv_count', { min: 2 });
  const turn = (a, b, c) => { const x = V.sub(b, a), y = V.sub(c, b); return Math.atan2(V.len(V.cross(x, y)), V.dot(x, y)); };
  const closed = Q.length > 3 && V.dist(Q[0], Q[Q.length - 1]) <= Math.max(1e-9, tol / 10);
  // a closed run starts at a corner when it has one, so that corner is not smoothed over
  if (closed) {
    const ring = Q.slice(0, -1), n = ring.length;
    const at = ring.findIndex((p, i) => turn(ring[(i + n - 1) % n], p, ring[(i + 1) % n]) > corner);
    if (at > 0) { const turned = [...ring.slice(at), ...ring.slice(0, at)]; Q.splice(0, Q.length, ...turned, turned[0]); }
  }
  const pieces = [[Q[0]]];
  for (let i = 1; i < Q.length; i++) {
    pieces[pieces.length - 1].push(Q[i]);
    if (i + 1 < Q.length && turn(Q[i - 1], Q[i], Q[i + 1]) > corner) pieces.push([Q[i]]);
  }
  // each piece is measured against its own points (a nearest-place search across a sharp corner is not to be trusted)
  let maxDeviation = 0;
  const measured = (curve, P) => { maxDeviation = Math.max(maxDeviation, deviation(curve, P).max); return curve; };
  const done = pieces.map((P) => {
    if (P.length === 2 || straightness(P, tol) !== null) { maxDeviation = Math.max(maxDeviation, straightness(P, tol) || 0); return C.line(P[0], P[P.length - 1]); }
    const smoothSeam = closed && pieces.length === 1;
    const t = params(P), n = P.length - 1;
    // a smooth closed run leaves and arrives along one direction (from its neighbours on both sides)
    const seam = smoothSeam ? V.mul(V.sub(P[1], P[n - 1]), 1 / (t[1] + 1 - t[n - 1])) : null;
    const through = interpolate(P, 3, { params: t, d0: seam, d1: seam });
    const r = rebuildToTolerance(through, tol * 0.9, { degree: 3, maxPoints: through.cvs.length });
    return measured(r ? r.curve : through, P);
  });
  const curve = done.length > 1 ? C.join(done, Math.max(tol, 1e-6)) : done[0];
  return { curve, maxDeviation };
}
