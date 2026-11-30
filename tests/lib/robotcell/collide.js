/* SPDX-License-Identifier: Apache-2.0 */
/**
 * collide.js — our own collision test for robot cells (0.12 EC.19): triangle meshes under a bounding-volume tree, with a box-box
 * separating-axis test as the quick reject. Yes / no answers with the pair of triangles that touch; no distances yet.
 *
 *   mesh        {pos: [[x, y, z], ...], tri: [[i, j, k], ...]}   (lib/robotcell/geom.js makes boxes, cylinders, spheres and reads STL)
 *   buildBvh(mesh)                     a tree of axis-aligned boxes over the triangles (median split on the longest axis, leaves of up to 4)
 *   triTri(a0, a1, a2, b0, b1, b2)     do two triangles touch or cross? Each edge of one against the other (the segment-triangle test of
 *                                      Moller and Trumbore, "Fast, minimum storage ray-triangle intersection", 1997), and the coplanar case
 *                                      in the plane of the triangles (edge-edge crossings and containment).
 *   obbOverlap(A, B)                   two oriented boxes {c, R (columns = axes, row-major 3×3), h}: the 15 separating axes of Gottschalk,
 *                                      Lin and Manocha, "OBBTree: a hierarchical structure for rapid interference detection", 1996.
 *   meshMesh(a, Ta, b, Tb)             two meshes with their trees, each at a pose {R, p}: → null, or {a: triangle of a, b: triangle of b,
 *                                      inside?: true} for the first contact found. A closed mesh wholly inside another has no crossing
 *                                      triangles, so one vertex of each is also tested for being inside the other (ray parity).
 * Everything is 64-bit; touching counts as contact within EPS (1e-12 of the coordinates' own scale is not attempted: EPS is absolute, metres).
 * DOM-free; imports nothing.
 */
export const EPS = 1e-12;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apply = (T, v) => [T.p[0] + T.R[0] * v[0] + T.R[1] * v[1] + T.R[2] * v[2], T.p[1] + T.R[3] * v[0] + T.R[4] * v[1] + T.R[5] * v[2], T.p[2] + T.R[6] * v[0] + T.R[7] * v[1] + T.R[8] * v[2]];
const IDENT = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 0] };
/** inverse(A) · B for rigid transforms */
function relative(A, B) {
  const Rt = [A.R[0], A.R[3], A.R[6], A.R[1], A.R[4], A.R[7], A.R[2], A.R[5], A.R[8]], d = sub(B.p, A.p), R = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i * 3 + j] = Rt[i * 3] * B.R[j] + Rt[i * 3 + 1] * B.R[3 + j] + Rt[i * 3 + 2] * B.R[6 + j];
  return { R, p: [Rt[0] * d[0] + Rt[1] * d[1] + Rt[2] * d[2], Rt[3] * d[0] + Rt[4] * d[1] + Rt[5] * d[2], Rt[6] * d[0] + Rt[7] * d[1] + Rt[8] * d[2]] };
}

/** Does the segment p→q meet triangle (a, b, c)? Endpoints on the triangle count. Segments in the triangle's plane are left to the coplanar test. */
function segTri(p, q, a, b, c) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < EPS) return false;
  const f = 1 / det, s = sub(p, a), u = f * dot(s, h); if (u < -1e-9 || u > 1 + 1e-9) return false;
  const qv = cross(s, e1), v = f * dot(d, qv); if (v < -1e-9 || u + v > 1 + 1e-9) return false;
  const t = f * dot(e2, qv); return t >= -1e-9 && t <= 1 + 1e-9;
}
const orient2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function segSeg2(a, b, c, d) {
  const o1 = orient2(a, b, c), o2 = orient2(a, b, d), o3 = orient2(c, d, a), o4 = orient2(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  const on = (p, q, r, o) => Math.abs(o) < EPS && Math.min(p[0], q[0]) - EPS <= r[0] && r[0] <= Math.max(p[0], q[0]) + EPS && Math.min(p[1], q[1]) - EPS <= r[1] && r[1] <= Math.max(p[1], q[1]) + EPS;
  return on(a, b, c, o1) || on(a, b, d, o2) || on(c, d, a, o3) || on(c, d, b, o4);
}
function inTri2(p, a, b, c) { const d1 = orient2(a, b, p), d2 = orient2(b, c, p), d3 = orient2(c, a, p); return !((d1 < -EPS || d2 < -EPS || d3 < -EPS) && (d1 > EPS || d2 > EPS || d3 > EPS)); }

export function triTri(a0, a1, a2, b0, b1, b2) {
  const n = cross(sub(a1, a0), sub(a2, a0)), nn = Math.sqrt(dot(n, n));
  if (nn > 0) {
    const s = 1e-9 * nn, d0 = dot(n, sub(b0, a0)), d1 = dot(n, sub(b1, a0)), d2 = dot(n, sub(b2, a0));
    if ((d0 > s && d1 > s && d2 > s) || (d0 < -s && d1 < -s && d2 < -s)) return false;   // B wholly on one side of A's plane
    if (Math.abs(d0) <= s && Math.abs(d1) <= s && Math.abs(d2) <= s) {   // coplanar: work in the plane, dropping the axis the normal is longest on
      const k = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2), P = (v) => (k === 0 ? [v[1], v[2]] : k === 1 ? [v[0], v[2]] : [v[0], v[1]]);
      const A = [P(a0), P(a1), P(a2)], B = [P(b0), P(b1), P(b2)];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (segSeg2(A[i], A[(i + 1) % 3], B[j], B[(j + 1) % 3])) return true;
      return inTri2(A[0], B[0], B[1], B[2]) || inTri2(B[0], A[0], A[1], A[2]);
    }
  }
  return segTri(a0, a1, b0, b1, b2) || segTri(a1, a2, b0, b1, b2) || segTri(a2, a0, b0, b1, b2) || segTri(b0, b1, a0, a1, a2) || segTri(b1, b2, a0, a1, a2) || segTri(b2, b0, a0, a1, a2);
}

/** {c, R, h}: centre, axes as the columns of a row-major 3×3, half sizes. */
export function obbOverlap(A, B) {
  const R = [], AR = [], t0 = sub(B.c, A.c), ax = (M, j) => [M[j], M[3 + j], M[6 + j]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { R[i * 3 + j] = dot(ax(A.R, i), ax(B.R, j)); AR[i * 3 + j] = Math.abs(R[i * 3 + j]) + 1e-12; }
  const t = [dot(t0, ax(A.R, 0)), dot(t0, ax(A.R, 1)), dot(t0, ax(A.R, 2))], a = A.h, b = B.h;
  for (let i = 0; i < 3; i++) if (Math.abs(t[i]) > a[i] + b[0] * AR[i * 3] + b[1] * AR[i * 3 + 1] + b[2] * AR[i * 3 + 2]) return false;
  for (let j = 0; j < 3; j++) if (Math.abs(t[0] * R[j] + t[1] * R[3 + j] + t[2] * R[6 + j]) > a[0] * AR[j] + a[1] * AR[3 + j] + a[2] * AR[6 + j] + b[j]) return false;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3, j1 = (j + 1) % 3, j2 = (j + 2) % 3;
    if (Math.abs(t[i2] * R[i1 * 3 + j] - t[i1] * R[i2 * 3 + j]) > a[i1] * AR[i2 * 3 + j] + a[i2] * AR[i1 * 3 + j] + b[j1] * AR[i * 3 + j2] + b[j2] * AR[i * 3 + j1]) return false;
  }
  return true;
}

export function buildBvh(mesh) {
  const n = mesh.tri.length, order = Array.from({ length: n }, (_, i) => i), lo = new Float64Array(n * 3), hi = new Float64Array(n * 3), cen = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = mesh.pos[mesh.tri[i][0]][k], b = mesh.pos[mesh.tri[i][1]][k], c = mesh.pos[mesh.tri[i][2]][k]; lo[i * 3 + k] = Math.min(a, b, c); hi[i * 3 + k] = Math.max(a, b, c); cen[i * 3 + k] = (a + b + c) / 3; }
  const nodes = [];
  const make = (s, e) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let q = s; q < e; q++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], lo[order[q] * 3 + k]); max[k] = Math.max(max[k], hi[order[q] * 3 + k]); }
    const node = { min, max, l: -1, r: -1, s, e }, id = nodes.push(node) - 1;
    if (e - s > 4) {
      const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]], k = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
      const part = order.slice(s, e).sort((x, y) => cen[x * 3 + k] - cen[y * 3 + k]); for (let q = 0; q < part.length; q++) order[s + q] = part[q];
      const m = (s + e) >> 1; node.l = make(s, m); node.r = make(m, e);
    }
    return id;
  };
  if (n) make(0, n);
  const min = nodes.length ? nodes[0].min : [0, 0, 0], max = nodes.length ? nodes[0].max : [0, 0, 0];
  return { mesh, nodes, order, min, max, centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], half: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2] };
}
/** The tree's root box as an oriented box at pose T. */
export const obbOf = (bvh, T = IDENT) => ({ c: apply(T, bvh.centre), R: T.R, h: bvh.half });

/** Is the point (in the mesh's own frame) inside the closed mesh? Parity of crossings along a ray; three rays vote, so a ray through an edge cannot decide alone. */
export function pointInside(bvh, p) {
  const { mesh, nodes, order } = bvh; if (!nodes.length) return false;
  const count = (d) => {
    let c = 0; const stack = [0], far = [p[0] + d[0] * 1e6, p[1] + d[1] * 1e6, p[2] + d[2] * 1e6];
    while (stack.length) {
      const nd = nodes[stack.pop()]; let skip = false;
      for (let k = 0; k < 3; k++) { const a = Math.min(p[k], far[k]), b = Math.max(p[k], far[k]); if (b < nd.min[k] - 1e-9 || a > nd.max[k] + 1e-9) { skip = true; break; } }
      if (skip) continue;
      if (nd.l >= 0) { stack.push(nd.l, nd.r); continue; }
      for (let q = nd.s; q < nd.e; q++) { const t = mesh.tri[order[q]]; if (segTri(p, far, mesh.pos[t[0]], mesh.pos[t[1]], mesh.pos[t[2]])) c++; }
    }
    return c;
  };
  const votes = [[0.5773, 0.5571, 0.5969], [-0.3015, 0.9045, 0.3015], [0.1231, -0.4924, 0.8616]].map((d) => count(d) % 2);
  return votes[0] + votes[1] + votes[2] >= 2;
}

export function meshMesh(a, Ta, b, Tb, stats = null) {
  if (!a.nodes.length || !b.nodes.length) return null;
  if (!obbOverlap(obbOf(a, Ta), obbOf(b, Tb))) return null;
  const X = relative(Ta, Tb), pb = b.mesh.pos.map((v) => apply(X, v));   // b's vertices in a's frame
  const boxB = new Map();
  const bb = (j) => { let v = boxB.get(j); if (v) return v; const nd = b.nodes[j], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let c = 0; c < 8; c++) { const w = apply(X, [c & 1 ? nd.max[0] : nd.min[0], c & 2 ? nd.max[1] : nd.min[1], c & 4 ? nd.max[2] : nd.min[2]]); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], w[k]); max[k] = Math.max(max[k], w[k]); } } v = { min, max }; boxB.set(j, v); return v; };
  const stack = [[0, 0]];
  while (stack.length) {
    const [i, j] = stack.pop(), na = a.nodes[i], nb = b.nodes[j], B = bb(j);
    if (na.min[0] > B.max[0] + 1e-9 || na.max[0] < B.min[0] - 1e-9 || na.min[1] > B.max[1] + 1e-9 || na.max[1] < B.min[1] - 1e-9 || na.min[2] > B.max[2] + 1e-9 || na.max[2] < B.min[2] - 1e-9) continue;
    if (na.l < 0 && nb.l < 0) {
      for (let x = na.s; x < na.e; x++) { const ta = a.mesh.tri[a.order[x]]; for (let y = nb.s; y < nb.e; y++) { const tb = b.mesh.tri[b.order[y]]; if (stats) stats.tests++; if (triTri(a.mesh.pos[ta[0]], a.mesh.pos[ta[1]], a.mesh.pos[ta[2]], pb[tb[0]], pb[tb[1]], pb[tb[2]])) return { a: a.order[x], b: b.order[y] }; } }
    } else if (nb.l < 0 || (na.l >= 0 && (na.e - na.s) >= (nb.e - nb.s))) stack.push([na.l, j], [na.r, j]);
    else stack.push([i, nb.l], [i, nb.r]);
  }
  // no surfaces cross: one may still be wholly inside the other
  if (pointInside(a, pb[b.mesh.tri[0][0]])) return { a: -1, b: 0, inside: true };
  if (pointInside(b, apply(relative(Tb, Ta), a.mesh.pos[a.mesh.tri[0][0]]))) return { a: 0, b: -1, inside: true };
  return null;
}
/** The same answer by testing every triangle against every triangle (the check the tree is tested against). */
export function meshMeshBrute(a, Ta, b, Tb) {
  const X = relative(Ta, Tb), pb = b.mesh.pos.map((v) => apply(X, v));
  for (let i = 0; i < a.mesh.tri.length; i++) { const ta = a.mesh.tri[i]; for (let j = 0; j < b.mesh.tri.length; j++) { const tb = b.mesh.tri[j]; if (triTri(a.mesh.pos[ta[0]], a.mesh.pos[ta[1]], a.mesh.pos[ta[2]], pb[tb[0]], pb[tb[1]], pb[tb[2]])) return { a: i, b: j }; } }
  if (pointInside(a, pb[b.mesh.tri[0][0]])) return { a: -1, b: 0, inside: true };
  if (pointInside(b, apply(relative(Tb, Ta), a.mesh.pos[a.mesh.tri[0][0]]))) return { a: 0, b: -1, inside: true };
  return null;
}
