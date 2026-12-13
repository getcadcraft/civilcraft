/* SPDX-License-Identifier: Apache-2.0 */
/**
 * analysis.js — cc-nurbs (0.8 SU.747b, session `nurbs`): the quality views, from the exact surface (analytic normals and
 * curvatures at every vertex of an adaptive tessellation), never from facet normals. DOM-free; a host colours the numbers.
 *
 *   zebra(n, view, { axis = [0, 0, 1], stripes = 12 }) → 0 | 1: stripes of a striped environment seen in the reflection of `view`
 *     (the unit direction from the eye to the point) about the normal n; the stripes are bands of equal angle round `axis`
 *     (a reflection-line test: the bands run on unbroken across a G1 edge and keep their width across a G2 edge)
 *   zebraValue(n, view, opts) → the continuous phase in [0, 1) (a host may smooth-step it in a shader)
 *   maps(s, { tol, maxPerSpan }) → the tessellation with per-vertex K, H, kmax (largest |principal curvature|) and their ranges
 *   comb(c, { samples, scale }) → { teeth: [{ p, q, k }], max } — curvature comb: q = p − scale·κ·N (pointing away from the centre)
 *   isoLines(s, { u = 8, v = 8 }) → { u: [curves], v: [curves] } (exact iso-curves, evenly spaced in parameter)
 *   deviation(s, points) → { max, mean, rms, at, d: Float64Array } (closest-point distance of each point to the surface)
 *   controlNet(s) · checkNet(s, { tol, factor, minAngle }) · removeSpareKnots(s, { tol }) · maxMovement(a, b) (MW.349, at the end of the file)
 *   ranges(values) → { min, max } (finite values only)
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as V from './vec.js';
import { distinctKnots } from './basis.js';

export function zebraValue(n, view, { axis = [0, 0, 1], stripes = 12 } = {}) {
  const r = V.sub(view, V.mul(n, 2 * V.dot(view, n)));
  const a = V.norm(axis), x = V.perp(a), y = V.cross(a, x);
  const ang = Math.atan2(V.dot(r, y), V.dot(r, x));      // −π … π round the axis
  const ph = ((ang / (2 * Math.PI)) * stripes) % 1;
  return ph < 0 ? ph + 1 : ph;
}
export const zebra = (n, view, opts) => (zebraValue(n, view, opts) < 0.5 ? 0 : 1);

export function ranges(values) {
  let min = Infinity, max = -Infinity;
  for (const x of values) if (Number.isFinite(x)) { if (x < min) min = x; if (x > max) max = x; }
  return min === Infinity ? { min: 0, max: 0 } : { min, max };
}

export function maps(s, { tol = 0.01, maxPerSpan = 64 } = {}) {
  const t = S.tessellate(s, { tol, maxPerSpan, curvature: true });
  const kmax = new Float64Array(t.K.length);
  for (let i = 0; i < kmax.length; i++) { const H = t.H[i], K = t.K[i], d = Math.sqrt(Math.max(0, H * H - K)); kmax[i] = Math.max(Math.abs(H + d), Math.abs(H - d)); }
  return { ...t, kmax, rangeK: ranges(t.K), rangeH: ranges(t.H), rangeKmax: ranges(kmax) };
}

export function comb(c, { samples = 64, scale = 1 } = {}) {
  const [a, b] = C.domain(c), teeth = [];
  let max = 0;
  for (let i = 0; i <= samples; i++) {
    const u = a + (b - a) * i / samples, p = C.point(c, u), kv = C.curvatureVector(c, u), k = V.len(kv);
    teeth.push({ u, p, q: V.sub(p, V.mul(kv, scale)), k });
    if (k > max) max = k;
  }
  return { teeth, max };
}

export function isoLines(s, { u = 8, v = 8 } = {}) {
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  return {
    u: Array.from({ length: u + 1 }, (_, i) => S.isoCurve(s, 'u', ua + (ub - ua) * i / u)),
    v: Array.from({ length: v + 1 }, (_, j) => S.isoCurve(s, 'v', va + (vb - va) * j / v)),
  };
}

export function deviation(s, points) {
  const d = new Float64Array(points.length);
  let max = 0, sum = 0, sq = 0, at = 0;
  points.forEach((p, i) => { const x = S.closestPoint(s, p).d; d[i] = x; sum += x; sq += x * x; if (x > max) { max = x; at = i; } });
  const n = Math.max(1, points.length);
  return { max, mean: sum / n, rms: Math.sqrt(sq / n), at, d };
}

// ------------------------------------------------------------------------------------------------ MW.349: control net
/**
 * controlNet(s) → { degreeU, degreeV, countU, countV, knotsU, knotsV, rational, points: [{ i, j, x, y, z, w }] }
 *   i runs along u, j along v. The net is that of the whole untrimmed surface.
 * checkNet(s, { tol = 1e-3, factor = 5, minAngle = 2 }) → { doubled: [{ a: {i,j}, b: {i,j}, dist }], poles: [{ edge, i|j }],
 *   creases: [{ dir, index, angle (degrees) }], spareKnots: [{ dir, knot, error }] }
 *   doubled: two control points closer than tol (a whole edge row or column of the net that is one point is a pole, listed under poles).
 *   crease: a row (dir 'u': i = index, all j) whose largest turning angle against its two neighbour rows is above `factor` times the
 *     typical (lower-quartile) angle of the rows of that direction and above `minAngle` degrees, and is not smaller than the angle of its neighbours.
 *   spare knot: one copy of an interior knot whose removal keeps the surface within tol (measured on a dense sample).
 * removeSpareKnots(s, { tol }) → { surface, removed: [{ dir, knot, error }], maxMovement } (movement measured against the input)
 */
export function controlNet(s) {
  const points = [];
  s.cvs.forEach((row, i) => row.forEach((p, j) => points.push({ i, j, x: p[0], y: p[1], z: p[2], w: s.w ? s.w[i][j] : 1 })));
  return { degreeU: s.degU, degreeV: s.degV, countU: s.cvs.length, countV: s.cvs[0].length, knotsU: s.knotsU.slice(), knotsV: s.knotsV.slice(), rational: !!s.w, points };
}

const distinctInterior = (U) => {
  const d = []; for (const k of distinctKnots(U)) d.push(k);
  return d.slice(1, -1);
};

function samplePoints(s, per = 5, cap = 400) {
  const mk = (U, p, n) => {
    const d = distinctKnots(U).map((k) => k.u), ts = [];
    for (let k = 0; k + 1 < d.length; k++) for (let q = 0; q < per; q++) ts.push(d[k] + (d[k + 1] - d[k]) * q / per);
    ts.push(d[d.length - 1]);
    if (ts.length > cap) { const o = []; for (let q = 0; q < cap; q++) o.push(ts[Math.round(q * (ts.length - 1) / (cap - 1))]); return o; }
    return ts;
  };
  return [mk(s.knotsU), mk(s.knotsV)];
}

/** The largest distance between two surfaces on the same parameter domain, sampled densely (several points in every span of both). */
export function maxMovement(a, b) {
  const merged = { ...a, knotsU: [...a.knotsU, ...b.knotsU].sort((x, y) => x - y), knotsV: [...a.knotsV, ...b.knotsV].sort((x, y) => x - y) };
  const [us, vs] = samplePoints(merged);
  let m = 0;
  for (const u of us) for (const v of vs) { const d = V.dist(S.point(a, u, v), S.point(b, u, v)); if (d > m) m = d; }
  return m;
}

/** Remove one copy of the interior knot t in direction 'u' or 'v' when every row of the net allows it within tol; null when not. */
function removeOne(s, dir, t, tol) {
  const sw = dir === 'v';
  const q = sw ? S.swap(s) : s;
  const nu = q.cvs.length, nv = q.cvs[0].length;
  const cols = [];
  for (let j = 0; j < nv; j++) {
    const c = { deg: q.degU, knots: q.knotsU, cvs: q.cvs.map((r) => r[j]), w: q.w ? q.w.map((r) => r[j]) : null };
    const r = C.removeKnot(c, t, 1, tol);
    if (r.removed !== 1) return null;
    cols.push(r.curve);
  }
  const n2 = cols[0].cvs.length;
  const cvs = Array.from({ length: n2 }, (_, i) => cols.map((c) => c.cvs[i]));
  const rat = cols.some((c) => c.w);
  const w = rat ? Array.from({ length: n2 }, (_, i) => cols.map((c) => (c.w ? c.w[i] : 1))) : null;
  const out = { degU: q.degU, degV: q.degV, knotsU: cols[0].knots.slice(), knotsV: q.knotsV.slice(), cvs, w };
  void nu;
  return sw ? S.swap(out) : out;
}

export function removeSpareKnots(s, { tol = 1e-3 } = {}) {
  let cur = s;
  const removed = [];
  let again = true, guard = 0;
  while (again && guard++ < 200) {
    again = false;
    for (const dir of ['u', 'v']) {
      for (const k of distinctInterior(dir === 'u' ? cur.knotsU : cur.knotsV)) {
        const nxt = removeOne(cur, dir, k.u, tol);
        if (!nxt) continue;
        const err = maxMovement(s, nxt);
        if (err > tol) continue;
        cur = nxt; removed.push({ dir, knot: k.u, error: err }); again = true; break;
      }
      if (again) break;
    }
  }
  return { surface: cur, removed, maxMovement: removed.length ? maxMovement(s, cur) : 0 };
}

function creaseRows(s, dir, factor, minAngle) {
  const nu = s.cvs.length, nv = s.cvs[0].length;
  const n = dir === 'u' ? nu : nv, m = dir === 'u' ? nv : nu;
  if (n < 3) return [];
  const at = (a, b) => (dir === 'u' ? s.cvs[a][b] : s.cvs[b][a]);
  const ang = new Array(n).fill(0);
  for (let a = 1; a < n - 1; a++) {
    let best = 0;
    for (let b = 0; b < m; b++) {
      const d1 = V.sub(at(a, b), at(a - 1, b)), d2 = V.sub(at(a + 1, b), at(a, b));
      const l1 = V.len(d1), l2 = V.len(d2);
      if (l1 < 1e-12 || l2 < 1e-12) continue;
      const c = Math.max(-1, Math.min(1, V.dot(d1, d2) / (l1 * l2)));
      best = Math.max(best, Math.acos(c) * 180 / Math.PI);
    }
    ang[a] = best;
  }
  const inner = ang.slice(1, n - 1).sort((x, y) => x - y);
  const med = inner[Math.floor((inner.length - 1) / 4)];   // the lower quartile: a kink and the rows beside it must not lift the reference
  const out = [];
  for (let a = 1; a < n - 1; a++) {
    if (ang[a] > Math.max(factor * med, minAngle) && ang[a] >= ang[a - 1] && ang[a] >= ang[a + 1]) out.push({ dir, index: a, angle: ang[a] });
  }
  return out;
}

export function checkNet(s, { tol = 1e-3, factor = 5, minAngle = 2 } = {}) {
  const nu = s.cvs.length, nv = s.cvs[0].length;
  const near = (p, q) => V.dist(p, q) <= tol;
  // poles: a whole edge row or column of the net that is one point
  const poles = [], inPole = (i, j) => poles.some((p) => (p.i !== undefined && p.i === i) || (p.j !== undefined && p.j === j));
  for (const i of new Set([0, nu - 1])) if (nv > 1 && s.cvs[i].every((p) => near(p, s.cvs[i][0]))) poles.push({ edge: i === 0 ? 'u0' : 'u1', i });
  for (const j of new Set([0, nv - 1])) if (nu > 1 && s.cvs.every((r) => near(r[j], s.cvs[0][j]))) poles.push({ edge: j === 0 ? 'v0' : 'v1', j });
  // doubled: a hash on cells of size tol; a pair counts once, never inside a pole
  const cell = Math.max(tol, 1e-12), key = (p) => Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell) + ',' + Math.floor(p[2] / cell);
  const grid = new Map();
  s.cvs.forEach((row, i) => row.forEach((p, j) => { const k = key(p); (grid.get(k) || grid.set(k, []).get(k)).push({ i, j, p }); }));
  const doubled = [];
  s.cvs.forEach((row, i) => row.forEach((p, j) => {
    const [cx, cy, cz] = key(p).split(',').map(Number);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const q of grid.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)) || []) {
        if (q.i < i || (q.i === i && q.j <= j)) continue;
        const d = V.dist(p, q.p);
        if (d > tol) continue;
        if (inPole(i, j) && inPole(q.i, q.j) && (poles.some((o) => (o.i !== undefined && o.i === i && o.i === q.i) || (o.j !== undefined && o.j === j && o.j === q.j)))) continue;
        doubled.push({ a: { i, j }, b: { i: q.i, j: q.j }, dist: d });
      }
    }
  }));
  const creases = [...creaseRows(s, 'u', factor, minAngle), ...creaseRows(s, 'v', factor, minAngle)];
  const spareKnots = [];
  for (const dir of ['u', 'v']) {
    for (const k of distinctInterior(dir === 'u' ? s.knotsU : s.knotsV)) {
      const nxt = removeOne(s, dir, k.u, tol);
      if (!nxt) continue;
      const err = maxMovement(s, nxt);
      if (err <= tol) spareKnots.push({ dir, knot: k.u, error: err });
    }
  }
  return { tol, factor, minAngle, doubled, poles, creases, spareKnots };
}
