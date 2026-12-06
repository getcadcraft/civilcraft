/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geom.js — small 3-D vector helpers and exact-enough distance routines for the Fluid power 3D engine (FX.766). DOM-free, mm, 64-bit numbers.
 * Nothing here imports another file. Vectors are plain arrays [x, y, z].
 */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a) => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const pathLength = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };
export const DEG = Math.PI / 180;

/** Rodrigues: v turned about the unit axis k by angle th (radians, right hand). */
export function rotate(v, k, th) {
  const c = Math.cos(th), s = Math.sin(th), kv = cross(k, v), kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}

/** Signed angle (radians) from a to b about the unit axis k, right hand. */
export const signedAngle = (a, b, k) => Math.atan2(dot(cross(a, b), k), dot(a, b));

/** A unit vector perpendicular to n (stable choice: from world Z, or X when n is nearly vertical). */
export function perp(n) {
  const ref = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  return unit(sub(ref, mul(n, dot(ref, n))));
}

/** Circumradius of three points (Infinity when they are on a line). */
export function circumradius(a, b, c) {
  const ab = dist(a, b), bc = dist(b, c), ca = dist(c, a);
  const area2 = len(cross(sub(b, a), sub(c, a)));          // twice the triangle area
  return area2 < 1e-300 ? Infinity : (ab * bc * ca) / (2 * area2);
}

/** Closest points of two segments (p1-q1, p2-q2). Returns { s, t, d, a, b } with s,t in [0,1]. Ericson, Real-Time Collision Detection 5.1.9. */
export function segSeg(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  const EPS = 1e-18;
  let s, t;
  if (a <= EPS && e <= EPS) { s = t = 0; }
  else if (a <= EPS) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = dot(d1, r);
    if (e <= EPS) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > EPS * a * e ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
      else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  const A = add(p1, mul(d1, s)), B = add(p2, mul(d2, t));
  return { s, t, d: dist(A, B), a: A, b: B };
}

/** Closest point on triangle abc to p (Ericson 5.1.5). */
export function closestOnTri(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return add(a, add(mul(ab, vb * den), mul(ac, vc * den)));
}

/** Does the segment p-q cross triangle abc? Returns the crossing point or null (Möller–Trumbore, segment-limited). */
export function segHitsTri(p, q, a, b, c) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-18) return null;
  const f = 1 / det, s = sub(p, a), u = f * dot(s, h);
  if (u < 0 || u > 1) return null;
  const qv = cross(s, e1), v = f * dot(d, qv);
  if (v < 0 || u + v > 1) return null;
  const t = f * dot(e2, qv);
  return t >= 0 && t <= 1 ? add(p, mul(d, t)) : null;
}

/** Shortest distance from segment p-q to triangle abc (0 when they cross). */
export function segTriDist(p, q, a, b, c) {
  if (segHitsTri(p, q, a, b, c)) return 0;
  let m = Math.min(dist(p, closestOnTri(p, a, b, c)), dist(q, closestOnTri(q, a, b, c)));
  m = Math.min(m, segSeg(p, q, a, b).d, segSeg(p, q, b, c).d, segSeg(p, q, c, a).d);
  return m;
}

/** Shortest distance between two polylines (and the segment indices). */
export function polyPolyDist(P, Q) {
  let best = { d: Infinity, i: -1, j: -1 };
  for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < Q.length; j++) {
    const r = segSeg(P[i], P[i + 1], Q[j], Q[j + 1]);
    if (r.d < best.d) best = { d: r.d, i, j, at: r.a };
  }
  return best;
}

/**
 * Where a centre line (polyline) of radius r comes within `clearance` of triangles. tris = [[[x,y,z],[x,y,z],[x,y,z]], ...].
 * Returns one hit per run of neighbouring segments per triangle cluster: { segment, point, distance, tri }.
 */
export function clearanceHits(points, radius, tris, { clearance = 0, max = 50 } = {}) {
  const lim = radius + clearance, hits = [];
  for (let i = 0; i + 1 < points.length && hits.length < max; i++) {
    const p = points[i], q = points[i + 1];
    const lo = [Math.min(p[0], q[0]) - lim, Math.min(p[1], q[1]) - lim, Math.min(p[2], q[2]) - lim];
    const hi = [Math.max(p[0], q[0]) + lim, Math.max(p[1], q[1]) + lim, Math.max(p[2], q[2]) + lim];
    let best = null;
    for (let k = 0; k < tris.length; k++) {
      const [a, b, c] = tris[k];
      if (Math.max(a[0], b[0], c[0]) < lo[0] || Math.min(a[0], b[0], c[0]) > hi[0] || Math.max(a[1], b[1], c[1]) < lo[1] || Math.min(a[1], b[1], c[1]) > hi[1]
        || Math.max(a[2], b[2], c[2]) < lo[2] || Math.min(a[2], b[2], c[2]) > hi[2]) continue;
      const d = segTriDist(p, q, a, b, c);
      if (d < lim && (!best || d < best.distance)) best = { segment: i, distance: d, tri: k, point: closestOnTri(segSeg(p, q, a, b).a, a, b, c) };
    }
    if (best) hits.push(best);
  }
  return hits;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// GJK distance between two convex bodies given by support functions (analytic: no polygon approximation of a round body).
// ---------------------------------------------------------------------------------------------------------------------------------

/** Closest point to the origin on the convex hull of 1..4 points: tries every subset with the affine hull solved by its Gram system. */
function closestOnSimplex(pts) {
  const n = pts.length;
  let best = null;
  for (let mask = 1; mask < (1 << n); mask++) {
    const idx = []; for (let i = 0; i < n; i++) if (mask & (1 << i)) idx.push(i);
    const k = idx.length;
    let lam;
    if (k === 1) lam = [1];
    else {
      // minimise |sum l_i p_i|^2 with sum l_i = 1: solve [G 1; 1 0][l; mu] = [0; 1]
      const m = k + 1, M = Array.from({ length: m }, () => new Array(m + 1).fill(0));
      for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) M[i][j] = dot(pts[idx[i]], pts[idx[j]]); M[i][k] = 1; M[k][i] = 1; }
      M[k][m] = 1;
      let singular = false;
      for (let c = 0; c < m; c++) {
        let piv = c; for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
        if (Math.abs(M[piv][c]) < 1e-14) { singular = true; break; }
        [M[c], M[piv]] = [M[piv], M[c]];
        for (let r = 0; r < m; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let q = c; q <= m; q++) M[r][q] -= f * M[c][q]; }
      }
      if (singular) continue;
      lam = []; for (let i = 0; i < k; i++) lam.push(M[i][m] / M[i][i]);
      if (lam.some((l) => l < -1e-13)) continue;
    }
    let v = [0, 0, 0]; for (let i = 0; i < k; i++) v = add(v, mul(pts[idx[i]], lam[i]));
    const d2 = dot(v, v);
    if (!best || d2 < best.d2 - 1e-300) best = { v, d2, idx, lam };
  }
  return best;
}

/**
 * Distance between convex bodies A and B (support functions sA(d), sB(d) → point). Returns { distance, a, b } (a closest point on each);
 * distance 0 and a === b when they overlap or touch. Converges to ~1e-10 mm for the round bodies used here.
 */
export function convexDistance(sA, sB, { tol = 1e-11, maxIter = 400 } = {}) {
  let d = [1, 0, 0];
  let simplex = [{ w: sub(sA(d), sB(mul(d, -1))), a: sA(d), b: sB(mul(d, -1)) }];
  let best = { distance: Infinity };
  for (let it = 0; it < maxIter; it++) {
    const cl = closestOnSimplex(simplex.map((s) => s.w));
    const v = cl.v, vl = Math.sqrt(cl.d2);
    // barycentric points on A and B
    let pa = [0, 0, 0], pb = [0, 0, 0];
    cl.idx.forEach((i, q) => { pa = add(pa, mul(simplex[i].a, cl.lam[q])); pb = add(pb, mul(simplex[i].b, cl.lam[q])); });
    if (cl.idx.length === 4 || vl < 1e-12) return { distance: 0, a: pa, b: pa };
    best = { distance: vl, a: pa, b: pb };
    const dir = mul(v, -1);
    const a = sA(dir), b = sB(mul(dir, -1)), w = sub(a, b);
    // every x of the difference set has x.v >= w.v (w is the support point in the direction -v), so the distance is at least w.v / |v|
    const lower = dot(v, w) / vl;
    if (vl - lower <= tol * Math.max(1, vl)) return best;
    simplex = cl.idx.map((i) => simplex[i]);
    if (simplex.some((s) => dist(s.w, w) < 1e-15)) return best;
    simplex.push({ w, a, b });
  }
  return best;
}
