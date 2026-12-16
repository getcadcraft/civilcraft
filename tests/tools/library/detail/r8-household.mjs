/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, household: 160 more kitchenware, cleaning, storage and decor pieces. Original geometry; generic sizes. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;
const mmi = (n) => n * IN;
// ------------------------------------------------------------------------------------------ helpers
const quad = (a, p0, p1, p2, p3) => { a.t.push([p0, p1, p2], [p0, p2, p3]); return a; };
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** rounded rectangle outline, n points per corner */
function rrect(cx, cy, w, d, r, n = 4) {
  r = m.min(r, w / 2 - 0.01, d / 2 - 0.01); const pts = [];
  for (const [x, y, a0] of [[cx + w / 2 - r, cy + d / 2 - r, 0], [cx - w / 2 + r, cy + d / 2 - r, 90], [cx - w / 2 + r, cy - d / 2 + r, 180], [cx + w / 2 - r, cy - d / 2 + r, 270]])
    for (let i = 0; i <= n; i++) { const t = ((a0 + (90 * i) / n) * PI) / 180; pts.push([x + r * m.cos(t), y + r * m.sin(t)]); }
  return pts;
}
function ellPoly(cx, cy, rx, ry, n = 32) { const p = []; for (let i = 0; i < n; i++) { const t = (i / n) * 2 * PI; p.push([cx + rx * m.cos(t), cy + ry * m.sin(t)]); } return p; }
/** a hollow extrusion between two outlines with the same point count (walls inside and out, rim on top, floor underneath) */
function ringPoly(a, outer, inner, z0, z1) {
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, o0 = outer[i], o1 = outer[j], i0 = inner[i], i1 = inner[j];
    quad(a, [...o0, z0], [...o1, z0], [...o1, z1], [...o0, z1]);
    quad(a, [...o0, z1], [...o1, z1], [...i1, z1], [...i0, z1]);
    quad(a, [...i1, z0], [...i0, z0], [...i0, z1], [...i1, z1]);
  }
  return a;
}
/** surface of revolution about a vertical axis through (cx, cy): prof = [[radius, z], …] in order; a closed profile makes a hollow solid */
function revolve(a, cx, cy, prof, seg = 20) {
  const rings = prof.map(([r, z]) => { const ring = []; for (let k = 0; k < seg; k++) { const t = (k / seg) * 2 * PI; ring.push([cx + r * m.cos(t), cy + r * m.sin(t), z]); } return ring; });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) {
    const k2 = (k + 1) % seg, A = rings[i][k], B = rings[i + 1][k], C = rings[i + 1][k2], D = rings[i][k2];
    if (prof[i][0] < 0.01) a.t.push([A, C, B]); else if (prof[i + 1][0] < 0.01) a.t.push([A, C, D]); else quad(a, A, D, C, B);
  }
  return a;
}
/** surface of revolution about a horizontal axis along Y through (cx, cz): prof = [[radius, t]], t = distance out from y0 toward the front (−Y) */
function revolveY(a, cx, cz, y0, prof, seg = 20) {
  const rings = prof.map(([r, t]) => { const ring = []; for (let k = 0; k < seg; k++) { const u = (k / seg) * 2 * PI; ring.push([cx + r * m.cos(u), y0 - t, cz + r * m.sin(u)]); } return ring; });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) {
    const k2 = (k + 1) % seg, A = rings[i][k], B = rings[i + 1][k], C = rings[i + 1][k2], D = rings[i][k2];
    if (prof[i][0] < 0.01) a.t.push([A, B, C]); else if (prof[i + 1][0] < 0.01) a.t.push([A, C, D]); else quad(a, A, B, C, D);
  }
  return a;
}
/** a closed loop of tube (a ring) in a horizontal plane at z */
function loop(a, cx, cy, r, z, tr, seg = 28, ts = 6) { const pts = []; for (let i = 0; i <= seg; i++) { const t = (i / seg) * 2 * PI; pts.push([cx + r * m.cos(t), cy + r * m.sin(t), z]); } return a.tube(pts, pts.map(() => tr), ts); }
/** a smooth tube through bezier-ish arc points */
function arcPts(p0, p1, p2, n = 10) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1], u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2]]); } return o; }
/** a tube along a planar path with a fixed frame (no twisting where the path turns vertical); falls back to a.tube for straight or non-planar paths */
function sweep(a, pts, rads, seg = 8) {
  const n = pts.length, p0 = pts[0], pm = pts[n >> 1], pl = pts[n - 1];
  const A = [pm[0] - p0[0], pm[1] - p0[1], pm[2] - p0[2]], B = [pl[0] - p0[0], pl[1] - p0[1], pl[2] - p0[2]];
  let N = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const nl = m.hypot(...N);
  if (n < 3 || nl < 1e-6 * m.hypot(...A) * m.hypot(...B) + 1e-9) return a.tube(pts, rads, seg);
  N = N.map((x) => x / nl);
  const rings = []; let bad = false;
  for (let i = 0; i < n; i++) {
    const pr = pts[m.max(0, i - 1)], nx = pts[m.min(n - 1, i + 1)];
    let t = [nx[0] - pr[0], nx[1] - pr[1], nx[2] - pr[2]]; const tl = m.hypot(...t) || 1; t = t.map((x) => x / tl);
    let w = [t[1] * N[2] - t[2] * N[1], t[2] * N[0] - t[0] * N[2], t[0] * N[1] - t[1] * N[0]]; const wl = m.hypot(...w);
    if (wl < 0.6) bad = true; w = w.map((x) => x / (wl || 1));
    const ring = []; for (let k = 0; k < seg; k++) { const u = (k / seg) * 2 * PI, c = m.cos(u) * rads[i], s = m.sin(u) * rads[i]; ring.push([pts[i][0] + N[0] * c + w[0] * s, pts[i][1] + N[1] * c + w[1] * s, pts[i][2] + N[2] * c + w[2] * s]); }
    rings.push(ring);
  }
  if (bad) return a.tube(pts, rads, seg);
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; a.t.push([rings[i][k], rings[i + 1][k], rings[i + 1][k2]], [rings[i][k], rings[i + 1][k2], rings[i][k2]]); }
  for (const [ring, c] of [[rings[0], pts[0]], [rings[n - 1], pts[n - 1]]]) for (let k = 0; k < seg; k++) a.t.push([c, ring[k], ring[(k + 1) % seg]]);
  return a;
}
const screwHead = (a, x, z, y, r = 4) => revolveY(a, x, z, y, [[0, 0], [r, 0], [r, 2], [0, 2.5]], 8);
/** a tapered hollow wall between two outline pairs (outer and inner at z0, outer and inner at z1); top = also the rim strip at z1 */
function ringLoft(a, o0, i0, z0, o1, i1, z1, top = false) {
  const n = o0.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    quad(a, [...o0[i], z0], [...o0[j], z0], [...o1[j], z1], [...o1[i], z1]);
    quad(a, [...i0[j], z0], [...i0[i], z0], [...i1[i], z1], [...i1[j], z1]);
    if (top) quad(a, [...o1[i], z1], [...o1[j], z1], [...i1[j], z1], [...i1[i], z1]);
  }
  return a;
}
/** a bowl shell: mk(s) is the outline at scale s; prof(t) the outer scale from the bottom (t = 0) to the rim (t = 1); th the wall as a scale fraction */
function shellLoft(a, mk, zA, zB, prof, th, n = 8, rim = true) {
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n, s0 = prof(t0), s1 = prof(t1);
    ringLoft(a, mk(s0), mk(s0 - th), zA + (zB - zA) * t0, mk(s1), mk(s1 - th), zA + (zB - zA) * t1, rim && k === n - 1);
  }
  return a;
}
/** a hollow vessel: outer = [[radius, z], …] from the base up; wall thickness; the base is solid for one wall thickness */
function vessel(a, cx, cy, outer, wall, seg = 28, closedTop = false) {
  const z0 = outer[0][1], inner = outer.slice().reverse().map(([r, z], i, arr) => [m.max(r - wall, 0.01), i === arr.length - 1 ? z0 + wall : z]);
  const prof = [[0.01, z0], ...outer, ...(closedTop ? [] : inner), [0.01, z0 + wall]];
  return revolve(a, cx, cy, closedTop ? [[0.01, z0], ...outer, [0.01, outer[outer.length - 1][1]]] : prof, seg);
}
/** a quarter-ellipse bowl profile from the base ring (rb) to the rim (r) over height h */
function bowlProf(rb, r, h, z0, n = 8) { const o = [[rb, z0]]; for (let i = 1; i <= n; i++) { const q = (i / n) * PI / 2; o.push([rb + (r - rb) * m.sin(q), z0 + h * (1 - m.cos(q))]); } return o; }
const handleLoop = (a, x, y0, y1, z0, z1, r = 9, bulge = 40) => a.tube(arcPts([x, y0, z0], [x, (y0 + y1) / 2 - bulge, (z0 + z1) / 2], [x, y1, z1], 10), new Array(11).fill(r), 8);


// ------------------------------------------------------------------------------------------ small shared parts
/** a ring in the X–Z plane (vertical) at y, as a thin tube */
const ringXZ = (a, cx, zc, y, r, tr = 2.5, seg = 28) => { const pts = []; for (let i = 0; i <= seg; i++) { const t = (i / seg) * 2 * PI; pts.push([cx + r * m.cos(t), y, zc + r * m.sin(t)]); } return a.tube(pts, pts.map(() => tr), 5); };
/** a hollow glass dome open at the bottom: rim at (r, zb), height dh, wall w */
function domeShell(a, cx, cy, zb, r, dh, w = 2.2, seg = 32) {
  const O = [[r, zb], [r, zb + dh * 0.45], [r * 0.9, zb + dh * 0.72], [r * 0.62, zb + dh * 0.92], [r * 0.25, zb + dh * 0.99], [0.01, zb + dh]];
  const I = O.slice(0, -1).map(([rr, z]) => [m.max(rr - w, 0.01), z - w]).reverse();
  revolve(a, cx, cy, [...O, ...I], seg);
  loop(a, cx, cy, r - w / 2, zb + 1.2, w * 0.7, seg, 4);
}
/** a planter pot with soil and a clump of leaf blades; r0 = base radius, r1 = rim radius */
function potPlant(a, cx, cy, z, r0, r1, h, n = 7, lh = 160) {
  vessel(a, cx, cy, [[r0, z], [r1, z + h]], 2.4, 20);
  loop(a, cx, cy, r1, z + h - 2, 3, 20, 4);
  a.cyl(cx, cy, z + h - 12, z + h - 10, r1 - 3, 18);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * PI + 0.3, ux = m.cos(t), uy = m.sin(t), L = lh * (0.7 + 0.3 * ((i * 5) % 3) / 2);
    a.tube([[cx + 4 * ux, cy + 4 * uy, z + h - 11], [cx + r1 * 0.45 * ux, cy + r1 * 0.45 * uy, z + h + L * 0.55], [cx + r1 * 0.95 * ux, cy + r1 * 0.95 * uy, z + h + L * 0.85]], [3, 5, 1.5], 4);
  }
}
/** a hollow box open at the top: outer x0..x1, y0..y1, z0..z1, wall t, floor f */
function openBox(a, x0, y0, z0, x1, y1, z1, t = 3, f = 3) {
  a.box(x0, y0, z0, x1, y1, z0 + f);
  a.box(x0, y0, z0 + f, x0 + t, y1, z1); a.box(x1 - t, y0, z0 + f, x1, y1, z1);
  a.box(x0 + t, y0, z0 + f, x1 - t, y0 + t, z1); a.box(x0 + t, y1 - t, z0 + f, x1 - t, y1, z1);
}
/** a wall in the plane y = const (spanning x and z) with a rectangular hole */
function wallHoleY(a, y0, y1, x0, x1, z0, z1, hx0, hx1, hz0, hz1) {
  a.box(x0, y0, z0, x1, y1, hz0); a.box(x0, y0, hz1, x1, y1, z1);
  a.box(x0, y0, hz0, hx0, y1, hz1); a.box(hx1, y0, hz0, x1, y1, hz1);
}
const tiltPoly = (yp, zp, th, d0, d1, v0, v1) => [[d0, v0], [d1, v0], [d1, v1], [d0, v1]].map(([d, v]) => [yp + v * m.sin(th) - d * m.cos(th), zp + v * m.cos(th) + d * m.sin(th)]);

// ------------------------------------------------------------------------------------------ extra shared parts (round 8)
/** a horizontal rod along X at (y, z) */
const rodX = (a, x0, x1, y, z, r = 3, seg = 6) => a.tube([[x0, y, z], [x1, y, z]], [r, r], seg);
/** a closed tube ring through a list of [x, y, z] points */
const loopPts = (a, pts, r, seg = 4) => a.tube([...pts, pts[0]], new Array(pts.length + 1).fill(r), seg);
/** a slab leaning back: x0..x1, z0..z1, front face at y (plan), thickness t, top shifted back by lean (mm, toward +y) */
function leanBox(a, x0, x1, z0, z1, y, t, lean) {
  const P = (x, yy, z) => [x, yy + (lean * (z - z0)) / (z1 - z0), z];
  const v = [[x0, y, z0], [x1, y, z0], [x1, y + t, z0], [x0, y + t, z0], [x0, y, z1], [x1, y, z1], [x1, y + t, z1], [x0, y + t, z1]].map(([x, yy, z]) => P(x, yy, z));
  for (const [i, j, k, l] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]]) quad(a, v[i], v[j], v[k], v[l]);
  return a;
}
/** a picture frame leaning back: outer box, border b, a darker inset panel */
function leanFrame(a, x0, x1, z0, z1, y, t, lean, b) {
  leanBox(a, x0, x1, z0, z0 + b, y, t, lean); leanBox(a, x0, x1, z1 - b, z1, y, t, lean);
  leanBox(a, x0, x0 + b, z0, z1, y, t, lean); leanBox(a, x1 - b, x1, z0, z1, y, t, lean);
  leanBox(a, x0 + b, x1 - b, z0 + b, z1 - b, y + t * 0.4, t * 0.3, lean);
}
const sph = (a, x, y, z, r, nu = 10, nv = 6) => a.ell(x, y, z, r, r, r, nu, nv);

// ------------------------------------------------------------------------------------------ kitchenware
function mokaPot(a, v) {
  const R = a.D / 2, z0 = a.Z0, H = a.H, cy = a.cy, sp = R * 0.2, cx = a.X0 + sp + R, zl = z0 + H * 0.4, zr = z0 + H * 0.84, hr = m.max(R * 0.1, 4);
  revolve(a, cx, cy, [[0.01, z0], [R * 0.8, z0], [R, z0 + H * 0.05], [R, z0 + H * 0.13], [R * 0.74, z0 + H * 0.36], [R * 0.72, zl], [0.01, zl]], 8);
  loop(a, cx, cy, R * 0.99, z0 + H * 0.09, 1.8, 8, 4);
  revolve(a, cx, cy, [[0.01, zl], [R * 0.72, zl], [R * 0.72, zl + H * 0.03], [R * 0.78, zl + H * 0.18], [R * 0.9, zr - H * 0.12], [R * 0.93, zr - H * 0.04], [R * 0.93, zr], [0.01, zr]], 8);
  revolve(a, cx, cy, [[R * 0.93, zr], [R * 0.93, zr + H * 0.03], [R * 0.62, zr + H * 0.07], [0.01, zr + H * 0.08]], 8);
  a.cyl(cx, cy, zr + H * 0.07, zr + H * 0.12, hr * 0.5, 8); sph(a, cx, cy, zr + H * 0.14, hr * 1.1, 10, 6);
  a.tube([[cx - R * 0.78, cy, zr - H * 0.02], [a.X0 + 2, cy, zr + H * 0.012]], [R * 0.16, R * 0.05], 8);
  a.tube([[cx + R * 0.88, cy, zr - H * 0.05], [a.X1 - hr, cy, zr - H * 0.06], [a.X1 - hr, cy, zl + H * 0.2], [cx + R * 0.74, cy, zl + H * 0.12]], [hr, hr, hr, hr], 8);
  a.box(a.X1 - hr * 2.2, cy - hr * 0.9, zr - H * 0.2, a.X1, cy + hr * 0.9, zr - H * 0.08);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.72, 'EQUIP-DETAIL'); a.rect(cx + R, cy - hr, a.X1, cy + hr);
  a.log('Added the eight-sided boiler and collector chambers with the waist seam, a hinged-style lid with a knob, a pouring spout and a side handle (plan and 3D).');
}
function grillPan(a, v) {
  const pw = v.pw * IN, D = a.D, z0 = a.Z0, H = a.H, x0 = a.X0, x1 = x0 + pw, cx = (x0 + x1) / 2, cy = a.cy, hl = a.W - pw, R = D / 2;
  if (v.round) { vessel(a, cx, cy, [[R * 0.9, z0], [R, z0 + H]], 4, 36); loop(a, cx, cy, R, z0 + H - 1, 3, 36, 4); } else openBox(a, x0, a.YF, z0, x1, 0, z0 + H, 4, 6);
  const n = m.floor((D - 36) / 24);
  for (let i = 0; i < n; i++) {
    const y = a.YF + 20 + ((D - 40) * (i + 0.5)) / n, dy = y - cy, half = v.round ? m.sqrt(m.max((R - 6) ** 2 - dy * dy, 0)) : pw / 2 - 5;
    if (half > 8) { a.box(cx - half, y - 5, z0 + 5, cx + half, y + 5, z0 + 14); a.line(cx - half, y, cx + half, y); }
  }
  a.tube([[x1 - 4, cy, z0 + H * 0.55], [x1 + hl * 0.3, cy, z0 + H * 0.92]], [8, 8], 6); a.xcyl(x1 + hl * 0.3, a.X1, cy, z0 + H * 0.92, 10, 10);
  a.box(x0 + 2, cy - 12, z0 + H * 0.5, x0 + 14, cy + 12, z0 + H);
  if (!v.round) loopPts(a, [[x0 + 2, a.YF + 2, z0 + H], [x1 - 2, a.YF + 2, z0 + H], [x1 - 2, -2, z0 + H], [x0 + 2, -2, z0 + H]], 3, 6);
  for (let i = 0; i < 3; i++) sph(a, x1 + hl * (0.5 + i * 0.16), cy, z0 + H * 0.92 + 10, 3.2, 8, 5);
  a.xcyl(a.X1 - 26, a.X1 - 8, cy, z0 + H * 0.92, 13, 10); a.xcyl(a.X1 - 28, a.X1 - 6, cy, z0 + H * 0.92, 5, 8);
  for (const s of [-1, 1]) { const ex = v.round ? cx + s * R : (s < 0 ? x0 : x1); a.cyl(ex - s * 1, cy + (v.round ? 0 : s * D * 0.25), z0 + H - 6, z0 + H + 2, 4, 6); }
  for (let i = 0; i < n; i++) { const y = a.YF + 20 + ((D - 40) * (i + 0.5)) / n; a.box(x0 + 3, y - 2, z0 + 2, x0 + 7, y + 2, z0 + 6); }
  a.log('Added the ' + (v.round ? 'round' : 'rectangular') + ' pan with a flat floor and ' + n + ' raised cooking ridges, a stub helper lug, a rim bead, a long riveted handle with a hang ring on a bracket (plan and 3D).');
  if (v.round) { a.circ(cx, cy, R); a.circ(cx, cy, R * 0.9, 'EQUIP-DETAIL'); a.rect(x1, cy - 10, a.X1, cy + 10); } else { a.rect(x0, a.YF, x1, 0); a.rect(x1, cy - 10, a.X1, cy + 10); }
}
function pieDish(a, v) {
  const R = v.dia * IN / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, Rf = a.W / 2 * 0.985, N = 48;
  vessel(a, cx, cy, [[R * 0.78, z0], [R, z0 + H]], 3, 36);
  const outer = [], inner = [];
  for (let i = 0; i < N; i++) { const t = (i / N) * 2 * PI, r = Rf * (1 + 0.022 * m.cos(24 * t)); outer.push([cx + r * m.cos(t), cy + r * m.sin(t)]); inner.push([cx + (R - 2) * m.cos(t), cy + (R - 2) * m.sin(t)]); }
  ringPoly(a, outer, inner, z0 + H - 2, z0 + H + 1.5);
  if (v.lattice) {
    a.ell(cx, cy, z0 + H * 0.6, R * 0.94, R * 0.94, H * 0.34, 20, 8);
    for (let i = -3; i <= 3; i++) { const o = i * R * 0.24; a.tube([[cx + o, cy - R * 0.8, z0 + H * 0.9], [cx + o, cy + R * 0.8, z0 + H * 0.9]], [3.5, 3.5], 5); a.tube([[cx - R * 0.8, cy + o, z0 + H * 0.93], [cx + R * 0.8, cy + o, z0 + H * 0.93]], [3.5, 3.5], 5); }
  }
  a.circ(cx, cy, Rf); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.78, 'EQUIP-HIDDEN');
  a.log('Added the sloped dish wall, a flat floor and a fluted flange with 24 scallops' + (v.lattice ? ', and a filling heap under a lattice of crust strips' : '') + ' (plan and 3D).');
}
function loafTin(a, v) {
  const W = a.W, D = a.D, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, t = 2.2, fl = 9, z1 = z0 + H - (v.lid ? 14 : 0);
  const base = rrect(cx, cy, W - 2 * fl - 30, D - 2 * fl - 24, 8, 3), baseI = rrect(cx, cy, W - 2 * fl - 30 - 2 * t, D - 2 * fl - 24 - 2 * t, 8, 3);
  const top = rrect(cx, cy, W - 2 * fl, D - 2 * fl, 10, 3), topI = rrect(cx, cy, W - 2 * fl - 2 * t, D - 2 * fl - 2 * t, 10, 3);
  ringLoft(a, base, baseI, z0, top, topI, z1, false); a.prism(baseI, z0, z0 + 3);
  ringPoly(a, rrect(cx, cy, W, D, 12, 3), topI, z1 - 2, z1 + 1);
  loopPts(a, rrect(cx, cy, W - 2 * fl + 1, D - 2 * fl + 1, 10, 3).map(([x, y]) => [x, y, z1 + 1]), 1.8, 6);
  const nr = m.max(4, m.floor(W / 40));
  for (let i = 1; i < nr; i++) { const x = cx - (W - 2 * fl - 30) / 2 + ((W - 2 * fl - 30) * i) / nr; a.box(x - 2, cy - (D - 2 * fl - 24) / 2 - 1, z0 + 8, x + 2, cy - (D - 2 * fl - 24) / 2 + 2, z1 - 6); a.box(x - 2, cy + (D - 2 * fl - 24) / 2 - 2, z0 + 8, x + 2, cy + (D - 2 * fl - 24) / 2 + 1, z1 - 6); }
  for (const s of [-1, 1]) { a.box(cx + s * (W / 2 - 3) - 4, cy - 14, z1 - 2, cx + s * (W / 2 - 3) + 4, cy + 14, z1 + 3); sph(a, cx + s * (W / 2 - 12), cy, z1 + 1, 3, 6, 4); }
  if (v.lid) { a.box(cx - W / 2 + 10, cy - D / 2 + 8, z1 + 1, cx + W / 2 - 10, cy + D / 2 - 8, z1 + 7); a.box(cx - 24, cy - 6, z1 + 7, cx + 24, cy + 6, z1 + 13); }
  a.outline(); a.rect(cx - W / 2 + fl, cy - D / 2 + fl, cx + W / 2 - fl, cy + D / 2 - fl, 'EQUIP-DETAIL');
  a.log('Added the flared tin walls with a rolled rim flange, a flat floor, wall ribs, end tabs' + (v.lid ? ', a sliding flat lid with a lift tab' : '') + ' (plan and 3D).');
}
function saladSpinner(a, v) {
  const R = (a.W - 1.4 * IN) / 2, cx = a.X0 + R + 0.4 * IN, cy = a.cy, z0 = a.Z0, H = a.H, zt = z0 + H * 0.58, zd = z0 + H * (v.pump ? 0.82 : 0.78);
  vessel(a, cx, cy, [[R * 0.62, z0], [R * 0.7, z0 + H * 0.04], [R * 0.84, z0 + H * 0.25], [R, zt]], 3.5, 32);
  loop(a, cx, cy, R * 0.98, zt, 3.5, 32, 4); loop(a, cx, cy, R * 0.9, z0 + H * 0.5, 2, 32, 4);
  revolve(a, cx, cy, [[R * 1.02, zt], [R * 1.02, zt + H * 0.04], [R * 0.9, zt + H * 0.15], [R * 0.55, zd - H * 0.03], [R * 0.3, zd], [0.01, zd]], 32);
  if (v.pump) { a.cyl(cx, cy, zd, a.Z1 - 8, R * 0.17, 16); a.cyl(cx, cy, a.Z1 - 8, a.Z1, R * 0.22, 16); }
  else { a.cyl(cx, cy, zd, zd + 10, R * 0.14, 12); a.tube([[cx, cy, zd + 8], [cx + R * 0.55, cy, zd + 8], [cx + R * 0.62, cy, a.Z1 - 14]], [5, 5, 5], 6); a.ycyl(cy - 9, cy + 9, cx + R * 0.62, a.Z1 - 10, 8, 8); }
  a.tube([[cx - R * 0.5, cy, zt + H * 0.1], [cx - R * 1.04 - 10, cy, zt + H * 0.04]], [R * 0.12, R * 0.07], 8);
  a.box(cx + R * 0.15, a.YF + 4, z0 + H * 0.08, cx + R * 0.4, a.YF + 12, z0 + H * 0.2);
  a.circ(cx, cy, R * 1.02); a.circ(cx, cy, R * 0.3, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.62, 'EQUIP-HIDDEN');
  a.log('Added the deep bowl with a base ring, a domed lid with a ' + (v.pump ? 'push-pump plunger and cap' : 'folding crank arm and grip') + ', a pouring lip and a brake button (plan and 3D).');
}
function coolingRack(a, v) {
  const W = a.W, D = a.D, z0 = a.Z0, H = a.H, cx = a.cx, cy = a.cy, fz = v.tiers > 1 ? H * 0.46 : 12, hx = W / 2 - 3, hy = D / 2 - 3, r = 2.2;
  const grid = (z) => {
    if (v.round) { loop(a, cx, cy, hx, z, 3, 40, 4); for (let x = -hx + 18; x < hx - 6; x += 18) { const h = m.sqrt(hx * hx - x * x); a.tube([[cx + x, cy - h, z], [cx + x, cy + h, z]], [r, r], 4); } for (let y = -hx + 20; y < hx - 6; y += 22) { const h = m.sqrt(hx * hx - y * y); a.tube([[cx - h, cy + y, z + 2.4], [cx + h, cy + y, z + 2.4]], [r, r], 4); } }
    else { loopPts(a, [[cx - hx, cy - hy, z], [cx + hx, cy - hy, z], [cx + hx, cy + hy, z], [cx - hx, cy + hy, z]], 3, 4); for (let x = -hx + 18; x < hx - 6; x += 18) a.tube([[cx + x, cy - hy, z], [cx + x, cy + hy, z]], [r, r], 4); for (let y = -hy + 22; y < hy - 8; y += 22) a.tube([[cx - hx, cy + y, z + 2.4], [cx + hx, cy + y, z + 2.4]], [r, r], 4); }
  };
  grid(z0 + fz);
  const pts = v.round ? [[hx * 0.7, hx * 0.7], [-hx * 0.7, hx * 0.7], [-hx * 0.7, -hx * 0.7], [hx * 0.7, -hx * 0.7]] : [[hx - 6, hy - 6], [-hx + 6, hy - 6], [-hx + 6, -hy + 6], [hx - 6, -hy + 6]];
  for (const [px, py] of pts) a.tube([[cx + px, cy + py, z0], [cx + px, cy + py, z0 + fz]], [3, 3], 6);
  if (v.tiers > 1) { grid(z0 + H - 4); for (const [px, py] of pts) a.tube([[cx + px, cy + py, z0 + fz], [cx + px, cy + py, z0 + H - 4]], [2.6, 2.6], 6); }
  if (v.round) { a.circ(cx, cy, hx); a.circ(cx, cy, hx - 6, 'EQUIP-DETAIL'); } else { a.outline(); a.rect(cx - hx, cy - hy, cx + hx, cy + hy, 'EQUIP-DETAIL'); }
  a.line(a.X0 + 10, cy, a.X1 - 10, cy);
  a.log('Added the ' + (v.round ? 'round' : 'rectangular') + ' perimeter wire, a grid of crossing wires, and ' + (v.tiers > 1 ? 'a second tier on four tall legs' : 'four short feet') + ' (plan and 3D).');
}
function boxGrater(a, v) {
  const hw0 = a.W / 2, hd0 = a.D / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, zt = z0 + a.H * 0.84, f = 0.52, hw1 = hw0 * f, hd1 = hd0 * f;
  const P = (x, y, z) => [cx + x, cy + y, z], q = (i, j, k, l) => quad(a, i, j, k, l);
  const b = [P(-hw0, -hd0, z0), P(hw0, -hd0, z0), P(hw0, hd0, z0), P(-hw0, hd0, z0)], t = [P(-hw1, -hd1, zt), P(hw1, -hd1, zt), P(hw1, hd1, zt), P(-hw1, hd1, zt)];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(b[i], b[j], t[j], t[i]); }
  q(t[0], t[1], t[2], t[3]);
  const n = v.rows;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.7) / (n + 0.4), z = z0 + (zt - z0) * (0.08 + 0.86 * u) - 2, hw = hw0 + (hw1 - hw0) * (z - z0) / (zt - z0), hd = hd0 + (hd1 - hd0) * (z - z0) / (zt - z0);
    a.box(cx - hw * 0.78, cy - hd - 2.6, z, cx + hw * 0.78, cy - hd + 0.4, z + 4); a.box(cx - hw - 2.6, cy - hd * 0.78, z, cx - hw + 0.4, cy + hd * 0.78, z + 4);
  }
  for (let k = 0; k < n; k++) { const u = (k + 0.7) / (n + 0.4), z = z0 + (zt - z0) * (0.08 + 0.86 * u) - 2, hw = hw0 + (hw1 - hw0) * (z - z0) / (zt - z0), hd = hd0 + (hd1 - hd0) * (z - z0) / (zt - z0); for (let j = 0; j < 6; j++) { const x = cx - hw * 0.7 + (hw * 1.4 * (j + 0.5)) / 6; a.box(x - 3, cy + hd - 2.4, z + 4, x + 3, cy + hd + 0.4, z + 7); sph(a, x, cy - hd - 3, z + 2, 2.4, 6, 4); } }
  loopPts(a, [[cx - hw0, cy - hd0, z0 + 2], [cx + hw0, cy - hd0, z0 + 2], [cx + hw0, cy + hd0, z0 + 2], [cx - hw0, cy + hd0, z0 + 2]], 2.4, 6);
  const hh = a.Z1 - 7; a.tube([[cx - hw1 * 0.7, cy, zt], [cx - hw1 * 0.7, cy, hh], [cx + hw1 * 0.7, cy, hh], [cx + hw1 * 0.7, cy, zt]], [7, 7, 7, 7], 8);
  a.outline(); a.rect(cx - hw1, cy - hd1, cx + hw1, cy + hd1, 'EQUIP-DETAIL');
  a.log('Added the tapering four-sided body with ' + n + ' rows of raised teeth on the front and left faces, a flat top, a base bead and an arched handle (plan and 3D).');
}
function steamer(a, v) {
  const R = a.W / 2 - 3, cx = a.cx, cy = a.cy, z0 = a.Z0, n = v.tiers, lidH = R * 0.34, ht = (a.H - lidH - 8) / n;
  for (let k = 0; k < n; k++) {
    const zb = z0 + k * ht;
    vessel(a, cx, cy, [[R, zb], [R, zb + ht - 2]], 4, 32); loop(a, cx, cy, R + 1.5, zb + 5, 3, 32, 4); loop(a, cx, cy, R + 1.5, zb + ht - 8, 3, 32, 4);
    for (let x = -R + 14; x < R - 8; x += 15) { const h = m.sqrt(R * R - x * x) - 5; a.box(cx + x - 3.5, cy - h, zb + ht * 0.2, cx + x + 3.5, cy + h, zb + ht * 0.2 + 5); }
  }
  const zl = z0 + n * ht - 2;
  revolve(a, cx, cy, [[R + 3, zl], [R + 3, zl + 8], [R * 0.82, zl + lidH * 0.45], [R * 0.45, zl + lidH * 0.82], [0.01, zl + lidH]], 32);
  loop(a, cx, cy, R + 3, zl + 3, 3, 32, 4); a.cyl(cx, cy, zl + lidH - 2, zl + lidH + 8, 5, 8); sph(a, cx, cy, zl + lidH + 12, 11, 10, 6);
  a.circ(cx, cy, R + 3); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, 11, 'EQUIP-DETAIL');
  a.log('Added ' + n + ' woven-style tier' + (n > 1 ? 's' : '') + ' with rim bands and a slatted floor each, a domed lid and a ball knob (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ cleaning
function spinMop(a, v) {
  const D = a.D, R = D / 2 * 0.9, cx = a.X0 + D / 2, cy = a.cy, z0 = a.Z0, wh = v.wheels ? 56 : 22, zb = z0 + wh, bh = v.bh * IN, zr = zb + bh;
  vessel(a, cx, cy, [[R * 0.72, zb], [R * 0.82, zb + bh * 0.35], [R, zr]], 3.5, 32); loop(a, cx, cy, R, zr - 1, 4, 32, 5); loop(a, cx, cy, R * 0.9, zb + bh * 0.55, 2.5, 32, 4);
  a.box(cx - R * 0.28, a.YF + 2, zb + 6, cx + R * 0.28, cy - R * 0.62, zb + 26); a.box(cx - R * 0.2, a.YF, zb + 20, cx + R * 0.2, a.YF + 26, zb + 32);
  if (v.wheels) { a.xcyl(cx - R * 0.62, cx + R * 0.62, cy + R * 0.45, z0 + 26, 5, 8); for (const s of [-1, 1]) a.xcyl(cx + s * R * 0.62, cx + s * (R * 0.62 + 20), cy + R * 0.45, z0 + 26, 26, 14); a.caster(cx, cy - R * 0.55, 70); }
  else for (const s of [-1, 1]) a.xcyl(cx + s * R * 0.55, cx + s * (R * 0.55 + 16), cy + R * 0.4, z0 + 11, 11, 10);
  a.tube([[cx - R, cy, zr - 6], [cx, cy, zr + bh * 0.55], [cx + R, cy, zr - 6]], [4, 4, 4], 6);
  a.cyl(cx, cy, zb + bh * 0.2, zr - bh * 0.1, 9, 10);
  const hx = cx + R * 0.3, hz = zr + 26, ex = a.X1 - 12, ez = a.Z1 - 10;
  a.tube([[hx, cy, hz], [ex, cy, ez]], [8, 8], 8); a.tube([[ex - 6, cy, ez - 28], [ex + 6, cy, ez]], [11, 11], 8);
  for (let i = 0; i < 10; i++) { const t = (i / 10) * 2 * PI; a.tube([[hx, cy, hz - 8], [hx + R * 0.36 * m.cos(t), cy + R * 0.36 * m.sin(t), hz - 38 - (i % 2) * 8]], [5, 3], 4); }
  sph(a, hx, cy, hz - 6, R * 0.3, 10, 6);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.68, 'EQUIP-DETAIL'); a.rect(cx - R * 0.28, a.YF, cx + R * 0.28, cy - R * 0.62); a.line(hx, cy, ex, cy);
  a.log('Added the round bucket with a spin basket ring, a front foot pedal, ' + (v.wheels ? 'rear wheels with a front caster' : 'two rear rollers') + ', a bail handle, and a leaning mop pole with a grip and a strand head (plan and 3D).');
}
function carpetSweeper(a, v) {
  const W = a.W, hx = W / 2 - 14, cx = a.cx, z0 = a.Z0, bd = 7.2 * IN, yf = a.YF, H1 = v.bh * IN, wr = 26;
  prismY(a, [[-hx, z0 + 14], [hx, z0 + 14], [hx * 0.97, z0 + H1 * 0.6], [hx * 0.6, z0 + H1], [-hx * 0.6, z0 + H1], [-hx * 0.97, z0 + H1 * 0.6]], yf + 6, yf + bd);
  a.box(-hx, yf, z0 + 14, hx, yf + 12, z0 + 30);
  for (const s of [-1, 1]) { a.xcyl(s * (hx + 2), s * (hx + 14), yf + bd * 0.28, z0 + wr, wr, 14); a.xcyl(s * (hx + 2), s * (hx + 14), yf + bd * 0.8, z0 + wr, wr, 14); }
  a.box(-hx * 0.5, yf + bd * 0.42, z0 + H1, hx * 0.5, yf + bd * 0.8, z0 + H1 + 6); a.box(-hx * 0.26, yf + bd * 0.5, z0 + H1 + 6, hx * 0.26, yf + bd * 0.72, z0 + H1 + 12);
  const px = cx, py = yf + bd * 0.9, pz = z0 + H1 * 0.8; a.cyl(px, py, pz - 14, pz + 14, 14, 10);
  a.tube([[px, py, pz], [px, -10, a.Z1 - 12]], [8, 8], 8); a.xcyl(-70, 70, -10, a.Z1 - 8, 10, 10);
  a.xcyl(-hx + 6, hx - 6, yf + 30, z0 + 26, 15, 14);
  for (let i = 0; i < 26; i++) { const x = -hx + 12 + ((2 * hx - 24) * i) / 25, t = (i % 4) * 0.8; a.tube([[x, yf + 30 + 14 * m.cos(t), z0 + 26 - 14 * m.sin(t)], [x, yf + 30 + 21 * m.cos(t), z0 + 26 - 21 * m.sin(t) + 2]], [2.2, 1.2], 4); }
  for (const s of [-1, 1]) for (const yy of [yf + bd * 0.28, yf + bd * 0.8]) { a.xcyl(s * (hx + 14), s * (hx + 17), yy, z0 + wr, 9, 10); for (let q = 0; q < 5; q++) { const u = (q / 5) * 2 * PI; a.tube([[s * (hx + 16), yy, z0 + wr], [s * (hx + 16), yy + (wr - 4) * m.cos(u), z0 + wr + (wr - 4) * m.sin(u)]], [1.5, 1.5], 4); } }
  a.box(-hx * 0.9, yf + bd - 4, z0 + H1 * 0.55, -hx * 0.9 + 14, yf + bd, z0 + H1 * 0.85); a.box(hx * 0.9 - 14, yf + bd - 4, z0 + H1 * 0.55, hx * 0.9, yf + bd, z0 + H1 * 0.85);
  a.rect(-hx, yf + 6, hx, yf + bd); a.rect(-hx * 0.5, yf + bd * 0.42, hx * 0.5, yf + bd * 0.8, 'EQUIP-DETAIL'); a.line(px, py, px, -10);
  a.log('Added the rounded sweeper body with a front brush slot, four side wheels, a rotating bristle roller, a dust-pan lid with latches, and a swivel socket carrying a leaning handle with a cross grip (plan and 3D).');
}
function squeegeeSet(a, v) {
  const bd = v.bd * IN, R = bd / 2, cx = a.X0 + R, cy = a.cy, z0 = a.Z0, bh = 10 * IN, bl = v.blade * IN, sx = a.X1 - bl / 2 - 6, Z1 = a.Z1;
  vessel(a, cx, cy, [[R * 0.76, z0], [R, z0 + bh]], 3, 32); loop(a, cx, cy, R, z0 + bh - 1, 3.5, 32, 5);
  a.tube([[cx - R, cy, z0 + bh - 6], [cx, cy, z0 + bh + 150], [cx + R, cy, z0 + bh - 6]], [4, 4, 4], 6);
  a.ell(cx - R * 0.35, cy + R * 0.2, z0 + bh + 4, 60, 38, 12, 10, 6);
  a.box(sx - bl / 2, cy - 1.5, z0, sx + bl / 2, cy + 1.5, z0 + 10); a.box(sx - bl / 2, cy - 7, z0 + 10, sx + bl / 2, cy + 7, z0 + 24);
  for (const s of [-1, 1]) a.box(sx + s * (bl / 2 - 8) - 3, cy - 9, z0 + 24, sx + s * (bl / 2 - 8) + 3, cy + 9, z0 + 60);
  a.ell(sx, cy, z0 + 50, 24, 14, 22, 10, 6); a.tube([[sx, cy, z0 + 60], [sx + 10, cy, Z1 - 60]], [8, 8], 8); a.tube([[sx + 10, cy, Z1 - 100], [sx + 10, cy, Z1]], [11, 11], 8);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.76, 'EQUIP-HIDDEN'); a.rect(sx - bl / 2, cy - 7, sx + bl / 2, cy + 7); a.line(sx - bl / 2, cy, sx + bl / 2, cy);
  a.log('Added the round bucket with a bail handle and a sponge, and a standing squeegee with a rubber blade, a channel head with end clips, a swivel and a long pole with a grip (plan and 3D).');
}
function trashStation(a, v) {
  const n = v.n, W = a.W, D = a.D, z0 = a.Z0 + (v.casters ? 70 : 24), Z1 = a.Z1, bw = (W - 28) / n, x0 = a.X0 + 14, yf = a.YF, t = 6;
  a.box(a.X0, yf, z0 - 10, a.X1, 0, z0 + 8); a.box(a.X0, yf, Z1 - 24, a.X1, 0, Z1);
  for (let k = 0; k <= n; k++) a.box(x0 + k * bw - 7, yf + 6, z0 + 8, x0 + k * bw + 7, -6, Z1 - 24);
  a.box(a.X0 + 4, -6, z0 + 8, a.X1 - 4, -2, Z1 - 24);
  for (let k = 0; k < n; k++) {
    const bx0 = x0 + k * bw + 8, bx1 = x0 + (k + 1) * bw - 8, hz0 = Z1 - 24 - (Z1 - z0) * 0.42, hz1 = Z1 - 24 - 70;
    wallHoleY(a, yf, yf + t, bx0, bx1, z0 + 8, Z1 - 24, bx0 + 28, bx1 - 28, hz0, hz1);
    openBox(a, bx0 + 4, yf + t, z0 + 12, bx1 - 4, -8, Z1 - 30, 2.5, 3);
    a.xcyl(bx0 + 40, bx1 - 40, yf - 6, hz1 + 20, 5, 8); a.box(bx0 + 30, yf - 2, hz0 - 56, bx1 - 30, yf, hz0 - 20);
    loopPts(a, [[bx0 + 28, yf + t, hz0], [bx1 - 28, yf + t, hz0], [bx1 - 28, yf + t, hz1], [bx0 + 28, yf + t, hz1]], 2, 5);
    for (let q = 0; q < 6; q++) a.box(bx0 + 10 + q * ((bx1 - bx0 - 20) / 6) , -8, z0 + 40, bx0 + 14 + q * ((bx1 - bx0 - 20) / 6), -6, Z1 - 60);
    a.ycyl(yf + t, yf + t + 12, bx0 + 22, hz1 + 18, 5, 8); a.ycyl(yf + t, yf + t + 12, bx1 - 22, hz1 + 18, 5, 8);
    a.box((bx0 + bx1) / 2 - 22, yf - 3, Z1 - 24 - 40, (bx0 + bx1) / 2 + 22, yf, Z1 - 24 - 20);
  }
  if (v.casters) for (const [x, y] of [[a.X0 + 30, yf + 30], [a.X1 - 30, yf + 30], [a.X0 + 30, -30], [a.X1 - 30, -30]]) a.caster(x, y, 70);
  else for (const [x, y] of [[a.X0 + 16, yf + 16], [a.X1 - 16, yf + 16], [a.X0 + 16, -16], [a.X1 - 16, -16]]) a.box(x - 10, y - 10, a.Z0, x + 10, y + 10, z0 - 10);
  a.outline(); for (let k = 1; k < n; k++) a.line(x0 + k * bw, yf, x0 + k * bw, 0);
  a.log('Added the frame with ' + n + ' front-opening bin slots with pull bars, hinge pins, liner rims, label plates and back vents' + (v.casters ? ', on four casters' : ', on short feet') + ' (plan and 3D).');
}
function popHamper(a, v) {
  const R = (a.W - 1.4 * IN) / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, zt = z0 + H - 4;
  const rings = v.flat ? 3 : 6, hh = (H - 10) / (rings - 1);
  vessel(a, cx, cy, [[R, z0 + 2], [R, zt - 6]], 1.6, 32);
  for (let i = 0; i < rings; i++) loop(a, cx, cy, R + 1, z0 + 4 + i * hh, 2.4, 32, 4);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * 2 * PI; a.tube([[cx + (R + 1.5) * m.cos(t), cy + (R + 1.5) * m.sin(t), z0 + 2], [cx + (R + 1.5) * m.cos(t), cy + (R + 1.5) * m.sin(t), zt - 6]], [1.8, 1.8], 4); }
  a.cyl(cx, cy, z0, z0 + 3, R + 2, 32); a.cyl(cx, cy, zt - 6, zt, R + 3, 32);
  a.tube([[cx - R * 0.32, cy, zt], [cx - R * 0.3, cy, zt + 22], [cx + R * 0.3, cy, zt + 22], [cx + R * 0.32, cy, zt]], [4, 4, 4, 4], 6);
  for (const s of [-1, 1]) a.tube([[cx + s * R, cy, zt - 46], [cx + s * (R + 20), cy, zt - 34], [cx + s * R, cy, zt - 22]], [3.5, 3.5, 3.5], 6);
  a.circ(cx, cy, R + 3); a.circ(cx, cy, R - 4, 'EQUIP-DETAIL');
  a.log('Added the fabric drum with ' + rings + ' spring hoops and six ribs, a base disc, a lid with a grab loop and two side carry loops (plan and 3D).');
}
function accordionRack(a, v) {
  const n = v.n, W = a.W, D = a.D, hx = W / 2 - 22, z0 = a.Z0, H = a.H, zl = z0 + 30, zh = z0 + H - 30, yk = (k) => -4 - (k * (D - 12)) / n;
  for (const s of [-1, 1]) {
    a.box(s * hx - 20, -6, z0, s * hx + 20, 0, z0 + H);
    for (let k = 0; k < n; k++) {
      a.tube([[s * hx, yk(k), zl], [s * hx, yk(k + 1), zh]], [7, 7], 4); a.tube([[s * hx, yk(k), zh], [s * hx, yk(k + 1), zl]], [7, 7], 4);
      a.cyl(s * hx, yk(k + 0.5), zl + (zh - zl) / 2 - 1, zl + (zh - zl) / 2 + 1, 0, 3);
    }
  }
  for (let k = 0; k <= n; k++) { a.xcyl(-hx, hx, yk(k), zl, 9, 8); a.xcyl(-hx, hx, yk(k), zh, 9, 8); }
  for (let k = 0; k < n; k++) a.xcyl(-hx, hx, yk(k + 0.5), (zl + zh) / 2, 6, 6);
  a.rect(a.X0, a.YF, a.X1, 0, 'EQUIP-HIDDEN'); for (const s of [-1, 1]) a.rect(s * hx - 20, -6, s * hx + 20, 0); for (let k = 0; k <= n; k++) a.line(-hx, yk(k), hx, yk(k));
  a.log('Added two wall plates with ' + n + ' pairs of crossing scissor links between them and ' + (2 * (n + 1) + n) + ' dowel rails (plan and 3D).');
}
function shopVac(a, v) {
  const R = m.min(a.D / 2 * 0.86, a.W / 2 / 1.8), cx = a.X0 + R * 1.04 + 6, cy = a.cy, z0 = a.Z0, H = a.H, wh = 50, zb = z0 + wh, zt = zb + H * 0.5, zh = zt + H * 0.12;
  vessel(a, cx, cy, [[R * 0.9, zb], [R * 0.98, zb + 12], [R, zt]], 3, 32); loop(a, cx, cy, R * 0.9, zb + 2, 3, 32, 4); loop(a, cx, cy, R, zt * 0.5 + zb * 0.5, 2, 32, 4);
  revolve(a, cx, cy, [[R * 1.04, zt], [R * 1.04, zt + 14], [R * 0.92, zh], [R * 0.6, zh + 16], [R * 0.52, zh + 32], [0.01, zh + 38]], 32);
  a.cyl(cx, cy, zh + 30, a.Z1 - 28, R * 0.3, 16);
  a.tube([[cx - R * 0.6, cy, a.Z1 - 28], [cx, cy, a.Z1 - 9], [cx + R * 0.6, cy, a.Z1 - 28]], [8, 8, 8], 8);
  for (const ang of [-0.6, 0.6, 3.14]) a.box(cx + R * 1.04 * m.cos(ang + 1.57) - 6, cy + R * 1.04 * m.sin(ang + 1.57) - 6, zt - 10, cx + R * 1.04 * m.cos(ang + 1.57) + 6, cy + R * 1.04 * m.sin(ang + 1.57) + 6, zt + 24);
  a.tube([[cx + R * 0.95, cy, zb + H * 0.28], [cx + R * 1.3, cy, zb + H * 0.3]], [24, 24], 12);
  a.tube(arcPts([cx + R * 1.3, cy, zb + H * 0.3], [cx + R * 1.75, cy, zb + H * 0.1], [cx + R * 1.6, cy, z0 + 60], 10), new Array(11).fill(15), 8);
  for (let i = 0; i < 5; i++) { const t = (i / 5) * 2 * PI + 0.4, lx = cx + (R * 0.9) * m.cos(t), ly = cy + (R * 0.9) * m.sin(t); a.tube([[cx, cy, zb + 20], [lx, ly, zb + 6]], [9, 9], 6); a.caster(lx, ly, wh * 1.25); }
  a.circ(cx, cy, R * 1.04); a.circ(cx, cy, R * 0.3, 'EQUIP-DETAIL'); a.circ(cx + R * 1.3, cy, 24, 'EQUIP-DETAIL');
  a.log('Added the ribbed drum on a five-leg caster base, a motor head with a handle, three latches, a hose inlet and a curved hose (plan and 3D).');
}
function sleeveBoard(a, v) {
  const W = a.W, D = a.D, zt = a.Z0 + a.H, cx = a.cx, cy = a.cy, bw = D * 0.5, nw = D * 0.22, x0 = a.X0 + 6, x1 = a.X1 - 6;
  const pl = [[x0, cy - bw / 2], [x0 + 40, cy - bw / 2 - 4], [x1 - 80, cy - nw / 2 - 2], [x1 - 6, cy - nw / 2 + 6], [x1, cy], [x1 - 6, cy + nw / 2 - 6], [x1 - 80, cy + nw / 2 + 2], [x0 + 40, cy + bw / 2 + 4], [x0, cy + bw / 2]];
  a.prism(pl, zt - 32, zt); a.prism(pl.map(([x, y]) => [x * 0.97 + cx * 0.03, y * 0.9 + cy * 0.1]), zt - 44, zt - 32);
  const lx = [x0 + (x1 - x0) * 0.3, x0 + (x1 - x0) * 0.7];
  for (const x of lx) for (const s of [-1, 1]) { a.tube([[x, cy + s * D * 0.14, zt - 44], [x + (x < cx ? -14 : 14), cy + s * (D * 0.5 - 14), a.Z0 + 8]], [7, 7], 6); a.box(x + (x < cx ? -14 : 14) - 12, cy + s * (D * 0.5 - 14) - 10, a.Z0, x + (x < cx ? -14 : 14) + 12, cy + s * (D * 0.5 - 14) + 10, a.Z0 + 10); }
  for (const x of lx) a.tube([[x, cy - D * 0.4, zt * 0.55 + a.Z0 * 0.45], [x, cy + D * 0.4, zt * 0.55 + a.Z0 * 0.45]], [4, 4], 5);
  a.tube([[lx[0], cy, a.Z0 + 14], [lx[1], cy, a.Z0 + 14]], [4, 4], 5);
  if (v.rest) { a.box(x1 - 130, cy - nw * 0.5, zt - 6, x1 - 30, cy + nw * 0.5, zt + 4); a.box(x1 - 120, cy - nw * 0.38, zt + 4, x1 - 40, cy + nw * 0.38, zt + 12); }
  loopPts(a, pl.map(([x, y]) => [x * 0.985 + cx * 0.015, y * 0.96 + cy * 0.04, zt - 3]), 1.3, 4);
  for (const x of lx) for (const s of [-1, 1]) { const px = x + (x < cx ? -14 : 14), py = cy + s * (D * 0.5 - 14); a.cyl(px, py, a.Z0, a.Z0 + 4, 14, 8); sph(a, x, cy + s * D * 0.14, zt - 46, 8, 8, 5); }
  a.xcyl(lx[0] - 12, lx[1] + 12, cy, zt - 52, 4, 6); for (let i = 0; i < 6; i++) a.box(a.X0 + 20 + i * ((W - 60) / 5), cy - bw * 0.45, zt - 46, a.X0 + 26 + i * ((W - 60) / 5), cy + bw * 0.45, zt - 44);
  a.poly(pl); for (const x of lx) a.line(x, cy - D * 0.45, x, cy + D * 0.45, 'EQUIP-HIDDEN');
  a.log('Added the tapered padded board with a stitched edge and ribs on a plywood base, two splayed leg pairs with feet and a cross rung' + (v.rest ? ' and an iron rest plate at the narrow end' : '') + ' (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ storage
function doorRack(a, v) {
  const n = v.n, W = a.W, hx = W / 2 - 14, z0 = a.Z0, Z1 = a.Z1, yf = a.YF, td = 46, hl = 78, yp0 = yf + hl, yp1 = yp0 + 7, rows = n > 6 ? 2 : 1;
  const bars = n > 6 ? [0.08, 0.34, 0.6, 0.86] : [0.08, 0.55, 0.86];
  for (const f of bars) a.box(-hx, yp0, z0 + (Z1 - z0 - 40) * (1 - f), hx, yp1, z0 + (Z1 - z0 - 40) * (1 - f) + 14);
  for (const s of [-1, 1]) a.box(s * hx - 7, yp0 - 2, z0, s * hx + 7, yp1 + 2, Z1 - 14);
  a.box(-hx, yp0 - 2, Z1 - 20, hx, yp1 + 2, Z1 - 12);
  for (const s of [-1, 1]) {
    const x = s * (hx - 24); a.tube([[x, yp0 + 3, Z1 - 12], [x, yp0 + 3, Z1 - 4], [x, yp1 + td + 6, Z1 - 4], [x, yp1 + td + 6, Z1 - 120]], [5, 5, 5, 5], 6);
    a.box(x - 12, yp1 + td + 2, Z1 - 120, x + 12, yp1 + td + 10, Z1 - 60);
  }
  const per = m.ceil(n / rows);
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
    const k = r * per + i; if (k >= n) break;
    const x = -hx + 40 + ((2 * hx - 80) * (per === 1 ? 0.5 : i / (per - 1))), z = Z1 - 90 - r * 150 - (rows > 1 && r ? 0 : 0);
    a.tube([[x, yp0 + 2, z], [x, yf + 12, z], [x, yf + 4, z + 22]], [5, 5, 5], 6); sph(a, x, yf + 4, z + 26, 7, 8, 5);
  }
  a.rect(-hx, yp0, hx, yp1); a.rect(a.X0, yf, a.X1, 0, 'EQUIP-HIDDEN');
  for (let i = 0; i < per; i++) { const x = -hx + 40 + ((2 * hx - 80) * (per === 1 ? 0.5 : i / (per - 1))); a.line(x, yp0, x, yf + 4); }
  a.log('Added the frame of two side rails and cross bars with a top bar, two over-the-door hooks with back pads and ' + n + ' ball-tipped hooks' + (rows > 1 ? ' in two rows' : '') + ' (plan and 3D).');
}
function crate(a, v) {
  const W = a.W, D = a.D, x0 = a.X0, x1 = a.X1, yf = a.YF, t = 4, n = v.stack || 1, h1 = a.H / (n === 2 ? 1.88 : 1), cy = a.cy;
  for (let k = 0; k < n; k++) {
    const zb = a.Z0 + k * h1 * 0.88, zt = zb + h1;
    a.box(x0, yf, zb, x1, 0, zb + 8);
    for (const y of [yf, -t]) {
      a.box(x0, y, zb + 8, x1, y + t, zb + 24); a.box(x0, y, zt - 22, x1, y + t, zt);
      const nr = m.max(5, m.floor(W / 55));
      for (let i = 0; i <= nr; i++) { const x = x0 + ((W - 14) * i) / nr; a.box(x, y, zb + 24, x + 14, y + t, zt - 22); }
    }
    for (const s of [-1, 1]) {
      const xs = s < 0 ? x0 : x1 - t, hz0 = zt - h1 * 0.55, hz1 = zt - 22;
      a.box(xs, yf + t, zb + 8, xs + t, -t, hz0); a.box(xs, yf + t, hz1, xs + t, -t, zt);
      a.box(xs, yf + t, hz0, xs + t, cy - D * 0.2, hz1); a.box(xs, cy + D * 0.2, hz0, xs + t, -t, hz1);
    }
    a.box(x0, yf, zt - 10, x1, yf + 8, zt); a.box(x0, -8, zt - 10, x1, 0, zt);
    for (const s of [-1, 1]) { const xs = s < 0 ? x0 : x1 - t; for (const f of [0.15, 0.85]) a.box(xs - (s < 0 ? 3 : -0), yf + D * f - 5, zb + 24, xs + t + (s < 0 ? 0 : 3), yf + D * f + 5, zt - 24); a.box(xs - 2, cy - D * 0.2 - 4, zt - h1 * 0.55 - 6, xs + t + 2, cy + D * 0.2 + 4, zt - h1 * 0.55); }
    for (const [x, y] of [[x0 + 10, yf + 10], [x1 - 18, yf + 10], [x0 + 10, -18], [x1 - 18, -18]]) a.box(x, y, zt, x + 8, y + 8, zt + 6);
    if (k === 0) for (const [x, y] of [[x0 + 8, yf + 8], [x1 - 8, yf + 8], [x0 + 8, -8], [x1 - 8, -8]]) a.box(x - 8, y - 8, a.Z0 - 0, x + 8, y + 8, zb + 8);
  }
  a.outline(); a.rect(x0 + t, yf + t, x1 - t, -t, 'EQUIP-DETAIL'); a.rect(x0, cy - D * 0.2, x0 + t, cy + D * 0.2, 'EQUIP-HIDDEN'); a.rect(x1 - t, cy - D * 0.2, x1, cy + D * 0.2, 'EQUIP-HIDDEN');
  a.log('Added the vented open crate with a solid floor, slatted long sides, hand holes in both short ends, end ribs, rim bars, corner feet and stacking lugs' + (n > 1 ? ', with a second crate stacked on it' : '') + ' (plan and 3D).');
}
function cornerShelf(a, v) {
  const R = a.W, x0 = a.X0, n = v.n, z0 = a.Z0, Z1 = a.Z1, N = 12, arc = [];
  for (let i = 0; i <= N; i++) { const th = (i / N) * PI / 2; arc.push([x0 + R * m.cos(th), -R * m.sin(th)]); }
  const pl = [[x0, 0], ...arc];
  const poly = [[x0, 0], ...arc.map(([x, y]) => [x, y])];
  for (let k = 0; k < n; k++) {
    const z = z0 + 90 + (k * (Z1 - z0 - 110)) / (n - 1 || 1);
    a.prism(poly, z, z + 18);
    a.prism(poly.map(([x, y], i) => i === 0 ? [x0 + 10, -10] : [x0 + (x - x0) * 0.97, y * 0.97]), z + 18, z + 28);
  }
  const post = (x, y) => a.tube([[x, y, z0], [x, y, Z1 - 4]], [7, 7], 8);
  for (const th of [0.12, PI / 4, PI / 2 - 0.12]) { const x = x0 + (R - 14) * m.cos(th), y = -(R - 14) * m.sin(th); post(x, y); a.cyl(x, y, z0, z0 + 14, 10, 8); sph(a, x, y, Z1 - 4, 9, 8, 5); }
  a.box(x0, -16, z0, x0 + 16, -0, Z1 - 30); a.box(x0, -16, z0, x0 + 16, 0, Z1);
  a.poly(poly); a.line(x0, 0, x0 + R * 0.7, -R * 0.7, 'EQUIP-HIDDEN');
  a.log('Added ' + n + ' quarter-round shelves with raised edges, three front posts with feet and ball finials and a corner post (plan and 3D).');
}
function ottoman(a, v) {
  const W = a.W, D = a.D, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, lh = 24, lz = z0 + H - lh - 46, lt = z0 + H - 46, lg = 150;
  for (const [x, y] of [[a.X0 + 40, a.YF + 40], [a.X1 - 40, a.YF + 40], [a.X0 + 40, -40], [a.X1 - 40, -40]]) a.tube([[x, y, z0], [x, y, z0 + lg]], [14, 20], 8);
  a.prism(rrect(cx, cy, W - 20, D - 20, 20, 3), z0 + lg - 4, lt - 22);
  a.prism(rrect(cx, cy, W, D, 22, 3), lt - 22, lt + 24);
  a.prism(rrect(cx, cy, W - 12, D - 12, 22, 3), lt + 24, lt + 24 + 22);
  const bx = m.max(2, m.round(W / 180)), by = m.max(2, m.round(D / 180));
  for (let i = 0; i < bx; i++) for (let j = 0; j < by; j++) sph(a, a.X0 + 40 + ((W - 80) * (i + 0.5)) / bx, a.YF + 40 + ((D - 80) * (j + 0.5)) / by, lt + 46, 7, 8, 5);
  for (const s of [-1, 1]) a.tube([[s * (W / 2 - 4), cy - 40, lt - 80], [s * (W / 2 + 4), cy, lt - 60], [s * (W / 2 - 4), cy + 40, lt - 80]].map(([x, y, z]) => [x * 0.985, y, z]), [5, 5, 5], 6);
  for (const s of [-1, 1]) a.box(s * W * 0.3 - 20, -8, lt + 6, s * W * 0.3 + 20, -2, lt + 34);
  a.outline(); a.rect(a.X0 + 14, a.YF + 14, a.X1 - 14, -14, 'EQUIP-DETAIL'); a.line(a.X0, -10, a.X1, -10, 'EQUIP-HIDDEN');
  a.log('Added four tapered legs, a padded body with side carry loops, a hinged lid with a pillowed top, ' + (bx * by) + ' tufting buttons and rear hinge plates (plan and 3D).');
}
function slatWall(a, v) {
  const W = a.W, hx = W / 2, z0 = a.Z0, Z1 = a.Z1, sl = 74, gap = 14;
  for (let z = z0; z < Z1 - 40; z += sl + gap) a.box(-hx, -14, z, hx, 0, m.min(z + sl, Z1));
  a.box(-hx, -18, z0, -hx + 14, 0, Z1); a.box(hx - 14, -18, z0, hx, 0, Z1);
  const hk = (x, z, L = 70) => { a.tube([[x, -14, z], [x, -14 - L, z], [x, -14 - L, z + 28]], [4, 4, 4], 6); };
  const nh = m.max(3, m.floor(W / 230));
  for (let i = 0; i < nh; i++) hk(-hx + 90 + ((W - 180) * i) / (nh - 1), Z1 - 130);
  const sx0 = -hx + 40, sx1 = hx - 40;
  a.box(sx0, -190, z0 + (Z1 - z0) * 0.42, sx1, -14, z0 + (Z1 - z0) * 0.42 + 8); a.box(sx0, -194, z0 + (Z1 - z0) * 0.42, sx1, -186, z0 + (Z1 - z0) * 0.42 + 40);
  for (let i = 0; i < nh - 1; i++) { const x = -hx + 130 + (W - 260) * (i / m.max(nh - 2, 1)); a.tube([[x, -14, z0 + (Z1 - z0) * 0.42], [x - 0, -100, z0 + (Z1 - z0) * 0.42 - 60]], [3, 3], 5); }
  const bx = -hx * 0.35; hk(bx, z0 + (Z1 - z0) * 0.7, 40); hk(bx + 120, z0 + (Z1 - z0) * 0.7, 40);
  openBox(a, hx * 0.2, -150, z0 + (Z1 - z0) * 0.1, hx * 0.2 + 150, -14, z0 + (Z1 - z0) * 0.1 + 120, 3, 4);
  vessel(a, hx * 0.55, -55, [[28, z0 + (Z1 - z0) * 0.6], [32, z0 + (Z1 - z0) * 0.6 + 80]], 2.6, 14);
  a.tube([[hx * 0.55 - 32, -14, z0 + (Z1 - z0) * 0.6 + 78], [hx * 0.55 - 32, -22, z0 + (Z1 - z0) * 0.6 + 50]], [3, 3], 5);
  a.rect(-hx, -14, hx, 0); a.rect(sx0, -190, sx1, -14, 'EQUIP-DETAIL'); a.rect(hx * 0.2, -150, hx * 0.2 + 150, -14, 'EQUIP-DETAIL');
  a.log('Added the horizontal wall slats with end rails, ' + nh + ' hooks, a lipped shelf, a hanging bin and a mug on a hook (plan and 3D).');
}
function utilityCart(a, v) {
  const n = v.n, W = a.W, D = a.D, x0 = a.X0, x1 = a.X1, yf = a.YF, z0 = a.Z0, Z1 = a.Z1, ch = 62, hp = 22;
  for (const [x, y] of [[x0 + hp, yf + hp], [x1 - hp, yf + hp], [x0 + hp, -hp], [x1 - hp, -hp]]) { a.tube([[x, y, z0 + ch], [x, y, Z1 - 4]], [6, 6], 8); a.caster(x, y, ch * 1.25); }
  for (let k = 0; k < n; k++) {
    const z = z0 + ch + 40 + (k * (Z1 - z0 - ch - 140)) / (n - 1 || 1);
    openBox(a, x0 + 4, yf + 4, z, x1 - 4, -4, z + 52, 3, 4);
    for (let i = 1; i < 6; i++) a.box(x0 + 8 + ((W - 16) * i) / 6 - 2, yf + 8, z + 4, x0 + 8 + ((W - 16) * i) / 6 + 2, -8, z + 6);
    for (const [x, y] of [[x0 + hp, yf + hp], [x1 - hp, yf + hp], [x0 + hp, -hp], [x1 - hp, -hp]]) a.cyl(x, y, z - 6, z + 52, 9, 8);
  }
  a.tube([[x0 + 4, yf + D * 0.5, Z1 - 30], [x0 - 0, yf + D * 0.5 - 0, Z1 - 2], [x1 - 4, yf + D * 0.5, Z1 - 2], [x1 - 4, yf + D * 0.5, Z1 - 30]], [6, 6, 6, 6], 6);
  a.outline(); a.rect(x0 + 8, yf + 8, x1 - 8, -8, 'EQUIP-DETAIL');
  a.log('Added four corner posts on casters, ' + n + ' slatted trays with lips and sleeves, and a top grab handle (plan and 3D).');
}
function garmentBag(a, v) {
  const W = a.W, D = a.D, hx = W / 2 - 4, cy = a.cy, z0 = a.Z0, Z1 = a.Z1, Zt = Z1 - 120, Zs = Zt - 200, y0 = cy - D / 2 + 8, y1 = cy + D / 2 - 8;
  prismY(a, [[-hx, z0 + 20], [-hx + 14, z0], [hx - 14, z0], [hx, z0 + 20], [hx, Zs], [hx * 0.36, Zs + 110], [hx * 0.12, Zt], [-hx * 0.12, Zt], [-hx * 0.36, Zs + 110], [-hx, Zs]], y0, y1);
  a.box(-4, y0 - 2, z0 + 20, 4, y0 + 1, Zs + 90); a.box(-hx * 0.8, y0 - 2, z0 + (Zs - z0) * 0.42, hx * 0.8, y0 - 0.5, z0 + (Zs - z0) * 0.7);
  a.box(-hx * 0.62, y0 - 4, z0 + (Zs - z0) * 0.46, hx * 0.62, y0 - 2, z0 + (Zs - z0) * 0.66);
  if (v.pocket) a.box(-hx * 0.7, y0 - 18, z0 + (Zs - z0) * 0.12, hx * 0.7, y0, z0 + (Zs - z0) * 0.34);
  for (let i = 0; i < 28; i++) { const z = z0 + 24 + ((Zs + 80 - z0 - 24) * i) / 27; a.box(-6, y0 - 3, z, 6, y0 - 1, z + 4); }
  a.box(-5, y0 - 5, Zs + 70, 5, y0 - 2, Zs + 100);
  loopPts(a, [[-hx + 6, y0 - 1, z0 + 24], [hx - 6, y0 - 1, z0 + 24], [hx - 6, y0 - 1, Zs - 6], [hx * 0.3, y0 - 1, Zs + 100], [-hx * 0.3, y0 - 1, Zs + 100], [-hx + 6, y0 - 1, Zs - 6]], 1.4, 4);
  a.box(-hx * 0.2, y0 - 2, Zt - 28, hx * 0.2, y1 + 2, Zt);
  a.tube([[0, cy, Zt], [0, cy, Zt + 36], [22, cy, Zt + 66], [8, cy, Zt + 100], [-16, cy, Zt + 84], [-12, cy, Zt + 62]], [3.5, 3.5, 3.5, 3.5, 3.5, 3.5], 6);
  for (const s of [-1, 1]) a.tube([[s * hx, cy - 30, z0 + (Zs - z0) * 0.6], [s * (hx + 6), cy, z0 + (Zs - z0) * 0.55], [s * hx, cy + 30, z0 + (Zs - z0) * 0.6]], [3, 3, 3], 5);
  a.rect(-hx, y0, hx, y1); a.line(0, y0, 0, y1, 'EQUIP-DETAIL'); a.circ(0, cy, 10, 'EQUIP-DETAIL');
  a.log('Added the shouldered bag body with a centre zip, a clear window panel, a stitched seam, zip teeth with a pull' + (v.pocket ? ', a front pocket' : '') + ', carry loops at the sides and a hanger neck with a hook (plan and 3D).');
}
function wireTower(a, v) {
  const n = v.n, W = a.W, D = a.D, x0 = a.X0, x1 = a.X1, yf = a.YF, z0 = a.Z0, Z1 = a.Z1, fz = 50, hp = 12;
  const P = [[x0 + hp, yf + hp], [x1 - hp, yf + hp], [x1 - hp, -hp], [x0 + hp, -hp]];
  for (const [x, y] of P) { a.tube([[x, y, z0], [x, y, Z1]], [5, 5], 8); a.box(x - 9, y - 9, z0, x + 9, y + 9, z0 + 10); }
  for (let k = 0; k < n; k++) {
    const zb = z0 + fz + (k * (Z1 - z0 - fz - 150)) / (n - 1 || 1), zt = zb + 140;
    for (const z of [zb, zt - 4]) loopPts(a, [[x0 + 6, yf + 6, z], [x1 - 6, yf + 6, z], [x1 - 6, -6, z], [x0 + 6, -6, z]], 3, 4);
    for (let i = 1; i < 9; i++) { const x = x0 + (W * i) / 9; a.tube([[x, yf + 6, zb], [x, -6, zb]], [2, 2], 4); a.tube([[x, yf + 6, zb], [x, yf + 6, zt]], [1.6, 1.6], 4); }
    for (let i = 1; i < 6; i++) { const y = yf + (D * i) / 6; a.tube([[x0 + 6, y, zb], [x1 - 6, y, zb + 0.01]], [2, 2], 4); a.tube([[x0 + 6, y, zb], [x0 + 6, y, zt]], [1.6, 1.6], 4); }
    for (const z of [zb + 70]) loopPts(a, [[x0 + 6, yf + 6, z], [x1 - 6, yf + 6, z], [x1 - 6, -6, z], [x0 + 6, -6, z]], 2, 4);
  }
  a.outline(); a.rect(x0 + 6, yf + 6, x1 - 6, -6, 'EQUIP-DETAIL');
  a.log('Added four corner posts with feet and ' + n + ' wire baskets, each a rim wire, a wire floor and wired front and side panels (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ decor
function macramePlanter(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, Z1 = a.Z1, pr = v.pr * IN / 2, ph = pr * 0.95, fr = v.fringe * IN, zp = z0 + fr, zr = zp + ph, zg = Z1 - 60;
  potPlant(a, cx, cy, zp, pr * 0.66, pr, ph, 8, pr * 1.3);
  loop(a, cx, cy, pr + 3, zp + ph * 0.45, 2.5, 24, 4);
  ringXZ(a, cx, Z1 - 24, cy, 22, 4, 20); sph(a, cx, cy, zg, 14, 10, 6);
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * 2 * PI + PI / 4, px = cx + pr * 0.98 * m.cos(t), py = cy + pr * 0.98 * m.sin(t), mx = cx + (pr * 0.5) * m.cos(t), my = cy + (pr * 0.5) * m.sin(t);
    a.tube([[cx, cy, zg], [mx, my, (zg + zr) / 2 + (zr - zg) * 0.05], [px, py, zr - 4]], [3, 3, 3], 5);
    sph(a, mx, my, (zg + zr) / 2 + (zr - zg) * 0.05, 7, 8, 5);
    a.tube([[px, py, zp + ph * 0.45], [cx + (pr * 0.55) * m.cos(t), cy + (pr * 0.55) * m.sin(t), zp + 4], [cx, cy, zp - 8]], [2.5, 2.5, 2.5], 5);
  }
  sph(a, cx, cy, zp - 12, 13, 10, 6);
  for (let i = 0; i < 10; i++) { const t = (i / 10) * 2 * PI, rr = 9 + (i % 3) * 3; a.tube([[cx, cy, zp - 16], [cx + rr * m.cos(t), cy + rr * m.sin(t), z0 + 8 + (i % 2) * 10]], [2.2, 1.4], 4); }
  a.circ(cx, cy, pr); a.circ(cx, cy, pr * 0.66, 'EQUIP-HIDDEN'); a.circ(cx, cy, 22, 'EQUIP-DETAIL');
  a.log('Added the ceiling ring, four knotted macrame cords with mid knots gathering under the pot, a banded pot with a leafy plant and a fringe of cord ends (plan and 3D).');
}
function hurricane(a, v) {
  const R = a.W / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, zb = z0 + 18, ch = v.ch * IN, w = 2.4;
  a.cyl(cx, cy, z0, z0 + 6, R * 0.9, 28); revolve(a, cx, cy, [[R * 0.9, z0 + 6], [R * 0.8, z0 + 10], [R * 0.52, z0 + 16], [R * 0.5, zb]], 28);
  loop(a, cx, cy, R * 0.52, zb, 3, 28, 4);
  const O = [[R * 0.9, zb], [R * 0.74, zb + (H - 18) * 0.35], [R * 0.78, zb + (H - 18) * 0.7], [R * 0.9, z0 + H]];
  const I = O.map(([r, z]) => [r - w, z]).reverse();
  revolve(a, cx, cy, [...O, ...I], 32); loop(a, cx, cy, R * 0.9, z0 + H - 1, 2, 32, 4); loop(a, cx, cy, R * 0.9, zb + 1, 2, 32, 4);
  a.cyl(cx, cy, zb, zb + ch, R * 0.34, 24); a.cyl(cx, cy, zb + ch, zb + ch + 6, R * 0.04, 6); a.ell(cx, cy, zb + ch + 18, R * 0.07, R * 0.07, 14, 8, 6);
  a.circ(cx, cy, R * 0.9); a.circ(cx, cy, R * 0.34, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.74, 'EQUIP-HIDDEN');
  a.log('Added the footed stand, an open waisted glass chimney with rim rings, a pillar candle with a wick and a flame (plan and 3D).');
}
function pictureLedge(a, v) {
  const W = a.W, hx = W / 2, z0 = a.Z0, D = a.D, zs = z0 + 38, n = v.n, yb = -D * 0.64, t = 12;
  a.box(-hx, -D, z0 + 8, hx, 0, zs); a.box(-hx, -D, zs, hx, -D + 14, zs + 26); a.box(-hx, -D + 14, z0, hx, -6, z0 + 8);
  a.box(-hx + 8, -7, z0 + 6, hx - 8, 0, z0 + 34);
  const hs = [0.62, 0.9, 0.5, 0.78, 0.68], ws = [0.55, 0.7, 0.45, 0.6, 0.5], tw = ws.slice(0, n).reduce((p, q) => p + q, 0), avail = W * 0.94 - n * 12, tot = 0;
  let x = -hx + W * 0.03;
  const th = a.H - 38 - 10;
  for (let i = 0; i < n; i++) {
    const fw = (ws[i] / tw) * avail, fh = th * hs[i], lean = 46;
    const bb = m.min(fw, fh) * 0.09; leanFrame(a, x, x + fw, zs, zs + fh, yb - t, t, lean, bb);
    for (const [cxm, czm] of [[x, zs], [x + fw - bb, zs], [x, zs + fh - bb], [x + fw - bb, zs + fh - bb]]) leanBox(a, cxm, cxm + bb, czm, czm + bb, yb - t - 2, 3, lean * 0.02);
    a.tube([[x + fw * 0.15, yb + lean * 0.7, zs + fh * 0.7], [x + fw * 0.5, yb + lean * 0.8, zs + fh * 0.8], [x + fw * 0.85, yb + lean * 0.7, zs + fh * 0.7]], [1, 1, 1], 4);
    x += fw + 12;
  }
  a.box(-hx + 14, -D + 8, zs - 6, -hx + 22, -D + 12, zs - 2);
  vessel(a, hx - 36, -D + 34, [[10, zs], [16, zs + 22], [8, zs + 50], [12, zs + 62]], 2, 20); a.tube([[hx - 36, -D + 34, zs + 10], [hx - 30, -D + 30, zs + 120], [hx - 26, -D + 28, zs + 150]], [1.6, 1.6, 1.6], 5); sph(a, hx - 26, -D + 28, zs + 156, 9, 8, 5);
  for (let i = 0; i < 3; i++) a.box(-hx + 30, -D + 20 + i * 2, zs + i * 12, -hx + 130 - i * 10, -D + 70 - i * 2, zs + i * 12 + 12);
  if (v.plant) potPlant(a, hx - 70, -D + 62, zs, 22, 30, 52, 7, 90);
  a.rect(-hx, -D, hx, 0); a.line(-hx + 6, -D + 14, hx - 6, -D + 14);
  a.log('Added the deep ledge with a front lip and a wall cleat, ' + n + ' leaning frames of different sizes with borders, corner blocks and hanging wires, a small vase with a flower and a stack of three books' + (v.plant ? ', and a small potted plant' : '') + ' (plan and 3D).');
}
function wreath(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, R = a.W / 2, tr = R * 0.22, rr = R - tr * 1.15, zc = z0 + a.H / 2 - R * 0.06;
  ringXZ(a, cx, zc, cy, rr, tr * 0.8, 28);
  const N = m.max(14, m.round(rr / 9));
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 2 * PI, x = cx + rr * m.cos(t), z = zc + rr * m.sin(t);
    a.ell(x, cy + ((i % 3) - 1) * tr * 0.25, z, tr * 0.75, tr * 0.7, tr * 0.75, 8, 5);
    if (v.berries && i % 3 === 0) sph(a, x + tr * 0.5 * m.cos(t + 0.5), cy - tr * 0.8, z + tr * 0.5 * m.sin(t + 0.5), tr * 0.22, 6, 4);
  }
  if (v.bow) {
    const bz = zc - rr, bw = R * 0.34;
    sph(a, cx, cy - tr * 0.9, bz, bw * 0.24, 8, 5);
    for (const s of [-1, 1]) { a.ell(cx + s * bw * 0.5, cy - tr * 0.8, bz + bw * 0.1, bw * 0.46, 4, bw * 0.32, 10, 6); a.box(cx + s * bw * 0.1 - bw * 0.1, cy - tr * 0.95, bz - bw * 1.2, cx + s * bw * 0.1 + bw * 0.1, cy - tr * 0.85, bz - bw * 0.1); }
  }
  a.tube([[cx - 10, cy, zc + rr + tr * 0.9], [cx, cy, a.Z1 - 4], [cx + 10, cy, zc + rr + tr * 0.9]], [2, 2, 2], 5);
  a.circ(cx, cy, R); a.circ(cx, cy, rr - tr, 'EQUIP-DETAIL'); a.rect(a.X0, cy - tr, a.X1, cy + tr, 'EQUIP-HIDDEN');
  a.log('Added the ring base wrapped in ' + N + ' foliage clusters' + (v.berries ? ' with berry sprigs' : '') + (v.bow ? ', a ribbon bow with two loops and tails' : '') + ' and a hanging loop (plan and 3D).');
}
function bookends(a, v) {
  const W = a.W, D = a.D, z0 = a.Z0, H = a.H, n = v.n, be = 6, t = 12, hx = W / 2, cy = a.cy;
  for (const s of [-1, 1]) { a.box(s < 0 ? -hx : hx - 5, -D, z0 + t, s < 0 ? -hx + 5 : hx, 0, z0 + H * 0.9); a.box(s < 0 ? -hx : hx - 90, -D, z0, s < 0 ? -hx + 90 : hx, 0, z0 + t); a.box(s < 0 ? -hx : hx - 5, -D, z0 + H * 0.9, s < 0 ? -hx + 5 : hx, 0, z0 + H * 0.9 + 6); }
  a.box(-hx + 80, -D + 6, z0, hx - 80, -6, z0 + 4);
  const hp = [0.9, 1, 0.84, 0.96, 0.92, 0.8, 1, 0.88], tp = [30, 38, 24, 34, 28, 42, 26, 32], avail = W - 2 * be - 10;
  let sum = 0; for (let i = 0; i < n; i++) sum += tp[i % 8]; const k = avail / (sum + 30);
  let x = -hx + be + 2;
  for (let i = 0; i < n; i++) {
    const w = tp[i % 8] * k, h = (H - t - 14) * hp[i % 8], by = -D + 6;
    if (i === n - 1) { leanBox(a, x, x + w, z0 + t, z0 + t + h, by, D - 14, 40); }
    else { a.box(x, by, z0 + t, x + w, -6, z0 + t + h); a.box(x + 1, by - 2, z0 + t + 8, x + w - 1, by, z0 + t + h - 8); a.box(x + 1, by - 3, z0 + t + h * 0.7, x + w - 1, by, z0 + t + h * 0.7 + 4); a.box(x + 1, by - 3, z0 + t + h * 0.3, x + w - 1, by, z0 + t + h * 0.3 + 4); a.box(x - 1, by - 1, z0 + t + h - 7, x + w + 1, -4, z0 + t + h); a.box(x - 1, by - 1, z0 + t, x + w + 1, -4, z0 + t + 7); a.box(x + w * 0.25, by - 4, z0 + t + h * 0.45, x + w * 0.75, by - 2, z0 + t + h * 0.58); }
    x += w;
  }
  if (v.deco) { sph(a, x + 40, -D / 2, z0 + t + 50, 40, 12, 8); a.cyl(x + 40, -D / 2, z0 + t, z0 + t + 12, 28, 14); a.cyl(x + 40, -D / 2, z0 + t + 12, z0 + t + 20, 14, 12); }
  for (const s of [-1, 1]) { const gx = s < 0 ? -hx + 5 : hx - 5; prismX(a, [[-D + 4, z0 + t], [-6, z0 + t], [-6, z0 + t + 60], [-D + 4, z0 + t + 8]], s < 0 ? gx : gx - 5, s < 0 ? gx + 5 : gx); for (const yy of [-D * 0.7, -D * 0.3]) for (const zz of [z0 + H * 0.45, z0 + H * 0.75]) a.xcyl(s < 0 ? -hx + 5 : hx - 5 - 3, s < 0 ? -hx + 5 + 3 : hx - 5, yy, zz, 4, 8); }
  a.outline(); a.rect(-hx + 4, -D + 6, hx - 4, -6, 'EQUIP-DETAIL'); a.log('Added two L-shaped end plates with gussets, screws and a base bar, ' + n + ' books with spines, bands and page blocks (the last leaning)' + (v.deco ? ', and a ball on a short pedestal' : '') + ' (plan and 3D).');
}
function floorLantern(a, v) {
  const R = a.W / 2 * 0.88, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, zb = z0 + H * 0.06, zr = z0 + H * 0.82, hexP = (r, z) => [0, 1, 2, 3, 4, 5].map((i) => [cx + r * m.cos((i / 6) * 2 * PI), cy + r * m.sin((i / 6) * 2 * PI), z]);
  a.prism(hexP(R * 1.02, 0).map(([x, y]) => [x, y]), z0, zb);
  for (const [x, y] of hexP(R, 0)) a.tube([[x, y, zb], [x, y, zr]], [R * 0.05, R * 0.05], 8);
  for (const z of [zb + 6, zb + (zr - zb) * 0.55, zr - 3]) loopPts(a, hexP(R, z), R * 0.04, 4);
  const mid = (zb + zr) / 2; for (let i = 0; i < 6; i++) { const [x0, y0] = hexP(R, 0)[i], [x1, y1] = hexP(R, 0)[(i + 1) % 6]; a.tube([[x0, y0, zb + 6], [x1, y1, mid]], [R * 0.018, R * 0.018], 4); a.tube([[x0, y0, zr - 3], [x1, y1, mid]], [R * 0.018, R * 0.018], 4); }
  a.prism(hexP(R * 0.9, 0).map(([x, y]) => [x, y]), zb, zb + 6);
  a.cyl(cx, cy, zb + 6, zb + 6 + v.ch * IN, R * 0.34, 20); a.ell(cx, cy, zb + 6 + v.ch * IN + 22, R * 0.07, R * 0.07, 20, 8, 6);
  revolve(a, cx, cy, [[R * 1.04, zr], [R * 1.04, zr + H * 0.015], [R * 0.7, zr + H * 0.07], [R * 0.3, zr + H * 0.1], [0.01, zr + H * 0.11]], 6);
  a.tube([[cx - R * 0.5, cy, zr + H * 0.08], [cx, cy, a.Z1 - 4], [cx + R * 0.5, cy, zr + H * 0.08]].map(([x, y, z]) => [x, y, z]), [R * 0.04, R * 0.04, R * 0.04], 6);
  a.poly(hexP(R * 1.02, 0).map(([x, y]) => [x, y])); a.circ(cx, cy, R * 0.34, 'EQUIP-DETAIL');
  a.log('Added the six-sided base, six corner posts with three rings and cross wires, a pillar candle with a flame, a roof cone and an arched carry handle; the glass panes are not drawn (plan and 3D).');
}
function dreamCatcher(a, v) {
  const cx = a.cx, cy = a.cy, z0 = a.Z0, Z1 = a.Z1, R = v.dia * IN / 2, zc = Z1 - R - 40, hs = 14 + R * 0.15;
  ringXZ(a, cx, zc, cy, R, R * 0.045 + 1.5, 32);
  const ring = (r, nn, rad) => { const pts = []; for (let i = 0; i < nn; i++) { const t = (i / nn) * 2 * PI; pts.push([cx + r * m.cos(t), cy, zc + r * m.sin(t)]); } loopPts(a, pts, rad, 4); };
  ring(R * 0.7, 8, 1.4); ring(R * 0.42, 8, 1.4); ring(R * 0.2, 8, 1.2);
  for (let i = 0; i < 8; i++) { const t = (i / 8) * 2 * PI; a.tube([[cx + R * 0.1 * m.cos(t), cy, zc + R * 0.1 * m.sin(t)], [cx + R * m.cos(t), cy, zc + R * m.sin(t)]], [1.2, 1.2], 4); }
  sph(a, cx, cy, zc, R * 0.08, 8, 5);
  const ns = v.strands, len = [0.9, 1.3, 1.0, 1.4, 0.8];
  for (let i = 0; i < ns; i++) {
    const t = -PI / 2 + (i - (ns - 1) / 2) * (0.7 / m.max(ns - 1, 1)) * 2, bx = cx + R * m.cos(t + (i === 0 ? 0 : 0)), bz = zc + R * m.sin(t), L = (zc - R * 0.5 - z0) * len[i % 5] * 0.6 + R * 0.2;
    const ex = bx + (i - (ns - 1) / 2) * 6, ez = m.max(bz - L, z0 + 30);
    a.tube([[bx, cy, bz], [ex, cy, ez]], [1.2, 1.2], 4); sph(a, ex * 0.3 + bx * 0.7, cy, (bz + ez) / 2, 4.5, 6, 4);
    a.ell(ex, cy, ez - 16, 8, 2.2, 28, 8, 6); a.tube([[ex, cy, ez], [ex, cy, ez - 40]], [1, 0.6], 4);
  }
  a.tube([[cx - 9, cy, zc + R], [cx, cy, Z1 - 4], [cx + 9, cy, zc + R]], [1.6, 1.6, 1.6], 4);
  a.circ(cx, cy, 4); a.rect(cx - R, cy - 4, cx + R, cy + 4); a.line(cx - R, cy, cx + R, cy);
  a.log('Added the hoop, three web rings with eight spokes and a centre bead, ' + ns + ' hanging strands with beads and long feathers, and a hanging loop (plan and 3D).');
}
function tableEasel(a, v) {
  const W = a.W, D = a.D, hx = W / 2 - 14, z0 = a.Z0, Z1 = a.Z1, yf = a.YF, cw = v.cw * IN, chh = v.ch * IN, lz = z0 + (Z1 - z0) * 0.18;
  for (const s of [-1, 1]) { a.tube([[s * hx, yf + 22, z0], [s * hx * 0.55, -D * 0.46, Z1 - 12]], [8, 8], 8); a.box(s * hx - 14, yf + 10, z0, s * hx + 14, yf + 34, z0 + 8); }
  a.tube([[0, -D * 0.5, Z1 - 30], [0, -16, z0 + 8]], [8, 8], 8); a.box(-16, -30, z0, 16, -6, z0 + 8);
  a.box(-hx - 6, -D * 0.52 - 30, Z1 - 40, hx * 0.55 + hx * 0.45 + 6 - 0, -D * 0.5 + 6 + 0, Z1 - 6);
  a.box(-hx, yf + 18, lz - 14, hx, yf + 70, lz); a.box(-hx, yf + 18, lz, hx, yf + 28, lz + 20);
  a.box(-hx * 0.55 - 20, -D * 0.52, Z1 - 16, hx * 0.55 + 20, -D * 0.5 + 24, Z1 - 4);
  const lean = (Z1 - 12 - lz) * 0.17;
  leanFrame(a, -cw / 2, cw / 2, lz, lz + chh, yf + 28, 18, lean, 8);
  if (v.tray) { a.box(-hx, yf + 4, lz - 70, hx, yf + 18, lz - 14); openBox(a, hx * 0.2, yf + 24, lz - 60, hx * 0.2 + 110, yf + 80, lz - 14, 2.5, 3); }
  a.xcyl(-cw / 2 - 4, cw / 2 + 4, yf + 46 + lean * 0.9, lz + chh + 10, 6, 8);
  a.tube([[-hx * 0.78, yf + 60, z0 + (Z1 - z0) * 0.35], [hx * 0.78, yf + 60, z0 + (Z1 - z0) * 0.35]], [4, 4], 6);
  for (const s of [-1, 1]) { screwHead(a, s * hx * 0.55, Z1 - 24, -D * 0.46 + 12, 9); a.cyl(s * hx, yf + 22, z0 - 0, z0 + 3, 12, 8); a.box(s * hx * 0.6 - 7, yf + 24, lz - 70, s * hx * 0.6 + 7, yf + 70, lz - 14); sph(a, s * hx * 0.78, yf + 60, z0 + (Z1 - z0) * 0.35, 8, 8, 5); }
  sph(a, 0, -D * 0.5, Z1 - 30, 10, 8, 5); screwHead(a, 0, Z1 - 24, -D * 0.5 + 8, 8);
  a.rect(-hx, yf + 18, hx, yf + 70); a.rect(-hx - 6, -D * 0.52 - 30, hx + 6, -D * 0.5 + 6, 'EQUIP-DETAIL'); a.line(0, -D * 0.5, 0, -16, 'EQUIP-HIDDEN');
  a.log('Added two front legs with feet, a rear support leg, a cross brace, wing bolts, a lipped canvas ledge, a canvas on a leaning frame with a top clamp bar' + (v.tray ? ' and a brush tray' : '') + ' (plan and 3D).');
}

export default [
  // ---- kitchenware
  fam({ cat: 'household/kitchenware', title: 'Generic stovetop moka pot', desc: 'Eight-sided two-chamber coffee maker with a waist seam, a lid with a knob, a pouring spout and a side handle.',
    vs: [['1 cup', 5.4, 2.8, 4.9], ['3 cup', 6.4, 3.4, 6.2], ['6 cup', 7.2, 4, 7.4], ['9 cup', 8, 4.5, 8.4], ['12 cup', 8.8, 5, 9.4]], build: mokaPot }),
  fam({ cat: 'household/kitchenware', title: 'Generic ridged grill pan', desc: (v) => `${v.round ? 'Round' : 'Rectangular'} pan with raised cooking ridges across the floor, a stub helper lug, a rim bead and a long riveted handle with a hang ring on a bracket.`,
    vs: [['square, 9 in', 14.5, 9, 2, 0, { pw: 9 }], ['square, 11 in', 17, 11, 2.2, 0, { pw: 11 }], ['round, 10 in', 15, 10, 2.1, 0, { pw: 10, round: 1 }], ['round, 12 in', 17.6, 12, 2.3, 0, { pw: 12, round: 1 }], ['rectangular, double-burner', 24.5, 10.5, 2, 0, { pw: 20 }]], build: grillPan }),
  fam({ cat: 'household/kitchenware', title: 'Generic fluted pie dish', desc: (v) => `Sloped-wall pie dish ${v.dia} in across with a flat floor and a scalloped flange${v.lattice ? ', filled and topped with a lattice of crust strips' : ''}.`,
    vs: [['7 in', 8.2, 8.2, 1.4, 0, { dia: 7 }], ['9 in', 10.2, 10.2, 1.7, 0, { dia: 9 }], ['9 in, lattice crust', 10.2, 10.2, 2.3, 0, { dia: 9, lattice: 1 }], ['10 in, deep', 11.2, 11.2, 2.3, 0, { dia: 10 }], ['11 in, lattice crust', 12.2, 12.2, 2.8, 0, { dia: 11, lattice: 1 }]], build: pieDish }),
  fam({ cat: 'household/kitchenware', title: 'Generic flanged loaf tin', desc: (v) => `Flared loaf tin with a rolled rim flange and bead, wall ribs, end tabs and a flat floor${v.lid ? ', closed by a flat sliding lid with a lift tab' : ''}.`,
    vs: [['1 lb', 8.5, 4.5, 2.8], ['2 lb', 10, 5, 3], ['3 lb, deep', 12, 5.5, 3.5], ['sliding lid, 13 in', 13, 4.5, 4.4, 0, { lid: 1 }], ['narrow terrine, 12 in', 12.3, 3.5, 3.4]], build: loafTin }),
  fam({ cat: 'household/kitchenware', title: 'Generic lettuce spinner', desc: (v) => `Deep bowl on a base ring with a domed lid, a ${v.pump ? 'push-pump plunger' : 'folding crank arm and grip'}, a pouring lip and a brake button.`,
    vs: [['compact 8 in, crank', 9.4, 8, 5.5, 0, {}], ['medium 9.5 in, crank', 10.9, 9.5, 6.4, 0, {}], ['large 11 in, crank', 12.4, 11, 7, 0, {}], ['large 11 in, pump', 12.4, 11, 8, 0, { pump: 1 }], ['extra large 12 in, pump', 13.4, 12, 8.6, 0, { pump: 1 }]], build: saladSpinner }),
  fam({ cat: 'household/kitchenware', title: 'Generic wire cooling rack', desc: (v) => `${v.round ? 'Round' : 'Rectangular'} wire rack with a perimeter wire and a grid of crossing wires, on ${v.tiers > 1 ? 'tall legs carrying a second tier' : 'four short feet'}.`,
    vs: [['round, 10 in', 10.2, 10.2, 0.6, 0, { round: 1, tiers: 1 }], ['rectangular, 10 by 15 in', 15, 10, 0.6, 0, { tiers: 1 }], ['rectangular, 12 by 17 in', 17, 12, 0.6, 0, { tiers: 1 }], ['rectangular, 14 by 20 in', 20, 14, 0.6, 0, { tiers: 1 }], ['two-tier, 12 by 17 in', 17, 12, 6, 0, { tiers: 2 }]], build: coolingRack }),
  fam({ cat: 'household/kitchenware', title: 'Generic four-sided box grater', desc: (v) => `Tapering four-sided grater with ${v.rows} rows of raised teeth on the front and left faces, a flat top, a base bead and an arched handle.`,
    vs: [['6 in', 3.6, 2.6, 6.4, 0, { rows: 6 }], ['8 in', 4, 3, 8.4, 0, { rows: 8 }], ['10 in', 4.4, 3.4, 10.4, 0, { rows: 10 }], ['10 in, coarse', 4.4, 3.4, 10.4, 0, { rows: 6 }], ['12 in, tall', 4.8, 3.6, 12.4, 0, { rows: 13 }]], build: boxGrater }),
  fam({ cat: 'household/kitchenware', title: 'Generic stacking bamboo-style steamer', desc: (v) => `${v.tiers} stacked steaming tier${v.tiers > 1 ? 's' : ''} with rim bands and a slatted floor each, under a domed lid with a ball knob.`,
    vs: [['8 in, one tier', 8.8, 8.8, 4.6, 0, { tiers: 1 }], ['8 in, two tiers', 8.8, 8.8, 7.2, 0, { tiers: 2 }], ['10 in, two tiers', 10.8, 10.8, 7.8, 0, { tiers: 2 }], ['10 in, three tiers', 10.8, 10.8, 10.6, 0, { tiers: 3 }], ['12 in, three tiers', 12.8, 12.8, 11.4, 0, { tiers: 3 }]], build: steamer }),
  // ---- cleaning
  fam({ cat: 'household/cleaning', title: 'Generic spin mop bucket set', desc: (v) => `Round bucket with a spin basket ring, a front foot pedal, ${v.wheels ? 'rear wheels with a front caster' : 'two rear rollers'}, a bail handle and a leaning mop pole with a strand head.`,
    vs: [['8 qt, rollers', 22, 12, 38, 0, { bh: 10 }], ['12 qt, rollers', 24, 14, 42, 0, { bh: 12 }], ['16 qt, wheeled', 27, 16, 46, 0, { bh: 13, wheels: 1 }], ['5 gal, wheeled', 29, 18, 48, 0, { bh: 14, wheels: 1 }], ['compact, short pole', 20, 11, 32, 0, { bh: 9 }]], build: spinMop }),
  fam({ cat: 'household/cleaning', title: 'Generic push carpet sweeper', desc: 'Rounded sweeper body with a front brush slot, four side wheels, a rotating bristle roller, a dust lid with latches and a swivel socket carrying a leaning handle with a cross grip.',
    vs: [['9 in', 9.6, 17, 36, 0, { bh: 3.2 }], ['10.5 in', 11, 17, 38, 0, { bh: 3.4 }], ['12 in', 12.6, 18, 40, 0, { bh: 3.6 }], ['14 in, wide', 14.6, 18, 40, 0, { bh: 3.8 }], ['12 in, low profile', 12.6, 18, 36, 0, { bh: 2.8 }]], build: carpetSweeper }),
  fam({ cat: 'household/cleaning', title: 'Generic window squeegee and bucket', desc: (v) => `Round bucket with a bail handle and a sponge, beside a standing squeegee with a ${v.blade} in rubber blade, end clips, a swivel and a long pole with a grip.`,
    vs: [['8 in blade', 19, 10, 40, 0, { bd: 10, blade: 8 }], ['10 in blade', 21.5, 10, 42, 0, { bd: 10, blade: 10 }], ['12 in blade', 24, 11, 50, 0, { bd: 11, blade: 12 }], ['14 in blade', 26.5, 12, 56, 0, { bd: 12, blade: 14 }], ['18 in blade, long pole', 31, 12, 72, 0, { bd: 12, blade: 18 }]], build: squeegeeSet }),
  fam({ cat: 'household/cleaning', title: 'Generic sorting waste station', desc: (v) => `Frame with ${v.n} front-opening bin slots with pull bars, hinge pins, liner rims, label plates and back vents${v.casters ? ', on four casters' : ', on short feet'}.`,
    vs: [['two bins', 22, 15, 34, 0, { n: 2 }], ['three bins', 31, 15, 34, 0, { n: 3 }], ['four bins', 40, 15, 34, 0, { n: 4 }], ['three bins, casters', 31, 15, 36, 0, { n: 3, casters: 1 }], ['two bins, tall, casters', 22, 15, 42, 0, { n: 2, casters: 1 }]], build: trashStation }),
  fam({ cat: 'household/cleaning', title: 'Generic pop-up laundry hamper', desc: (v) => `Fabric drum on ${v.flat ? 'three' : 'six'} spring hoops with six ribs, a base disc, a lid with a grab loop and two side carry loops.`,
    vs: [['small, 12 in', 13.4, 12, 22, 0, {}], ['medium, 14 in', 15.4, 14, 26, 0, {}], ['large, 16 in', 17.4, 16, 28, 0, {}], ['tall, 14 by 30 in', 15.4, 14, 32, 0, {}], ['collapsed flat, 16 in', 17.4, 16, 6, 0, { flat: 1 }]], build: popHamper }),
  fam({ cat: 'household/cleaning', title: 'Generic wall-mounted accordion drying rack', desc: (v) => `Two wall plates with ${v.n} pairs of crossing scissor links between them and dowel rails at every joint, drawn extended.`,
    vs: [['16 in wide, 3 cells', 16, 16, 11, 20, { n: 3 }], ['24 in wide, 5 cells', 24, 24, 11, 20, { n: 5 }], ['30 in wide, 5 cells', 30, 24, 11, 20, { n: 5 }], ['36 in wide, 6 cells', 36, 30, 11, 20, { n: 6 }], ['36 in wide, 8 cells, deep', 36, 40, 11, 20, { n: 8 }]], build: accordionRack }),
  fam({ cat: 'household/cleaning', title: 'Generic wet and dry shop vacuum', desc: 'Ribbed drum on a five-leg caster base with a motor head and carry handle, three latches, a hose inlet and a curved hose.',
    vs: [['5 gal', 18, 13, 22, 0], ['8 gal', 21, 15, 25, 0], ['12 gal', 23, 17, 28, 0], ['16 gal', 25, 19, 31, 0], ['20 gal', 27, 21, 34, 0]], build: shopVac }),
  fam({ cat: 'household/cleaning', title: 'Generic sleeve ironing board', desc: (v) => `Tapered padded board with a stitched edge and ribs on a plywood base, two splayed leg pairs with feet and a cross rung${v.rest ? ' and an iron rest plate at the narrow end' : ''}.`,
    vs: [['24 in, standing', 24, 14, 33, 0], ['30 in, standing', 30, 14, 33, 0], ['36 in, standing, iron rest', 36, 16, 33, 0, { rest: 1 }], ['24 in, tabletop', 24, 12, 8, 0], ['30 in, tabletop, iron rest', 30, 13, 9, 0, { rest: 1 }]], build: sleeveBoard }),
  // ---- storage
  fam({ cat: 'household/storage', title: 'Generic over-door hook rack', desc: (v) => `Frame of two side rails and cross bars with a top bar, two over-the-door hooks with back pads and ${v.n} ball-tipped hooks${v.n > 6 ? ' in two rows' : ''}.`,
    vs: [['3 hooks', 12, 4.5, 12, 0, { n: 3 }], ['5 hooks', 18, 4.5, 14, 0, { n: 5 }], ['6 hooks', 22, 4.5, 14, 0, { n: 6 }], ['8 hooks, two rows', 22, 4.5, 24, 0, { n: 8 }], ['10 hooks, two rows, wide', 30, 4.5, 26, 0, { n: 10 }]], build: doorRack }),
  fam({ cat: 'household/storage', title: 'Generic vented stacking crate', desc: (v) => `Open crate with a solid floor, slatted long sides, hand holes in both short ends, end ribs, rim bars, corner feet and stacking lugs${v.stack ? ', with a second crate stacked on it' : ''}.`,
    vs: [['small, 14 by 10 in', 14, 10, 6], ['medium, 18 by 12 in', 18, 12, 9], ['large, 22 by 15 in', 22, 15, 12], ['two stacked, medium', 18, 12, 17, 0, { stack: 2 }], ['two stacked, large', 22, 15, 22, 0, { stack: 2 }]], build: crate }),
  fam({ cat: 'household/storage', title: 'Generic quarter-round corner shelf', desc: (v) => `${v.n} quarter-round shelves with raised edges, three front posts with feet and ball finials and a corner post.`,
    vs: [['3 tiers, 12 in', 12, 12, 28, 0, { n: 3 }], ['4 tiers, 14 in', 14, 14, 40, 0, { n: 4 }], ['5 tiers, 14 in', 14, 14, 52, 0, { n: 5 }], ['4 tiers, 16 in', 16, 16, 46, 0, { n: 4 }], ['5 tiers, 16 in, tall', 16, 16, 60, 0, { n: 5 }]], build: cornerShelf }),
  fam({ cat: 'household/storage', title: 'Generic tufted storage ottoman', desc: 'Padded body on four tapered legs with side carry loops and a hinged pillowed lid with tufting buttons and rear hinge plates.',
    vs: [['cube, 15 in', 15, 15, 16], ['square, 20 in', 20, 20, 17], ['rectangular, 30 by 16 in', 30, 16, 17], ['bench, 42 by 16 in', 42, 16, 18], ['bench, 48 by 18 in', 48, 18, 19]], build: ottoman }),
  fam({ cat: 'household/storage', title: 'Generic slatted wall organizer', desc: 'Horizontal wall slats with end rails, hooks, a lipped shelf, a hanging bin and a mug on a hook.',
    vs: [['24 by 24 in', 24, 8, 24], ['32 by 24 in', 32, 8, 24], ['36 by 36 in', 36, 8, 36], ['48 by 24 in', 48, 8, 24], ['48 by 48 in', 48, 8, 48]], build: slatWall }),
  fam({ cat: 'household/storage', title: 'Generic slim rolling utility cart', desc: (v) => `Four corner posts on casters, ${v.n} slatted trays with lips and sleeves and a top grab handle.`,
    vs: [['3 tier, slim', 16, 8, 30, 0, { n: 3 }], ['3 tier, standard', 18, 13, 32, 0, { n: 3 }], ['4 tier', 17, 13, 36, 0, { n: 4 }], ['5 tier, tall', 17, 13, 42, 0, { n: 5 }], ['2 tier, wide', 24, 14, 28, 0, { n: 2 }]], build: utilityCart }),
  fam({ cat: 'household/storage', title: 'Generic hanging garment bag', desc: (v) => `Shouldered bag body with a centre zip, a clear window panel, a stitched seam, zip teeth with a pull${v.pocket ? ', a front pocket' : ''}, side carry loops and a hanger neck with a hook.`,
    vs: [['short, 40 in', 22, 3, 40], ['suit, 44 in', 24, 3, 44], ['dress, 60 in', 24, 3, 60], ['long dress, 72 in', 24, 3, 72], ['travel, 54 in, pocket', 24, 5, 54, 0, { pocket: 1 }]], build: garmentBag }),
  fam({ cat: 'household/storage', title: 'Generic stacking wire basket tower', desc: (v) => `Four corner posts with feet and ${v.n} wire baskets, each a rim wire, a wire floor and wired front and side panels.`,
    vs: [['2 baskets', 12, 14, 18, 0, { n: 2 }], ['3 baskets', 12, 14, 26, 0, { n: 3 }], ['4 baskets', 12, 14, 34, 0, { n: 4 }], ['5 baskets', 12, 14, 42, 0, { n: 5 }], ['3 baskets, wide', 18, 16, 28, 0, { n: 3 }]], build: wireTower }),
  // ---- decor
  fam({ cat: 'household/decor', title: 'Generic macrame hanging planter', desc: 'Ceiling ring and four knotted macrame cords with mid knots gathering under a banded pot with a leafy plant, ending in a fringe of cord ends.',
    vs: [['4 in pot', 9, 9, 24, 48, { pr: 4, fringe: 10 }], ['5 in pot', 10, 10, 28, 48, { pr: 5, fringe: 11 }], ['6 in pot', 12, 12, 32, 46, { pr: 6, fringe: 12 }], ['8 in pot', 14, 14, 38, 44, { pr: 8, fringe: 14 }], ['10 in pot, long drop', 17, 17, 46, 40, { pr: 10, fringe: 16 }]], build: macramePlanter }),
  fam({ cat: 'household/decor', title: 'Generic glass hurricane candle holder', desc: 'Footed stand with an open waisted glass chimney with rim rings holding a pillar candle with a wick and a flame.',
    vs: [['8 in', 5, 5, 8, 0, { ch: 4 }], ['10 in', 6, 6, 10, 0, { ch: 5 }], ['12 in', 7, 7, 12, 0, { ch: 6.5 }], ['14 in', 8, 8, 14, 0, { ch: 7.5 }], ['18 in, wide', 9, 9, 18, 0, { ch: 9 }]], build: hurricane }),
  fam({ cat: 'household/decor', title: 'Generic picture ledge with leaning frames', desc: (v) => `Deep ledge with a front lip and a wall cleat carrying ${v.n} leaning frames of different sizes with borders, corner blocks and hanging wires, a small vase with a flower and a stack of three books${v.plant ? ' and a small potted plant' : ''}.`,
    vs: [['24 in, 2 frames', 24, 4.5, 17, 0, { n: 2 }], ['36 in, 3 frames', 36, 4.5, 18, 0, { n: 3 }], ['48 in, 4 frames', 48, 4.5, 20, 0, { n: 4 }], ['36 in, 3 frames and plant', 36, 4.5, 19, 0, { n: 3, plant: 1 }], ['60 in, 5 frames', 60, 4.5, 22, 0, { n: 5 }]], build: pictureLedge }),
  fam({ cat: 'household/decor', title: 'Generic foliage door wreath', desc: (v) => `Ring base wrapped in foliage clusters${v.berries ? ' with berry sprigs' : ''}${v.bow ? ', a ribbon bow with two loops and tails' : ''} and a hanging loop.`,
    vs: [['12 in', 12, 4, 13, 0, {}], ['16 in, berries', 16, 4.5, 17, 0, { berries: 1 }], ['20 in, berries and bow', 20, 5, 25, 0, { berries: 1, bow: 1 }], ['24 in, bow', 24, 5.5, 29, 0, { bow: 1 }], ['30 in, berries and bow', 30, 6.5, 35, 0, { berries: 1, bow: 1 }]], build: wreath }),
  fam({ cat: 'household/decor', title: 'Generic bookends with row of books', desc: (v) => `Two L-shaped end plates with gussets, screws and a base bar holding ${v.n} books with spines, bands and page blocks, the last one leaning${v.deco ? ', and a ball on a short pedestal beside them' : ''}.`,
    vs: [['4 books', 8, 6, 9, 0, { n: 4 }], ['6 books', 11, 6, 10, 0, { n: 6 }], ['8 books', 14, 6.5, 10, 0, { n: 8 }], ['8 books and ball', 18, 6.5, 10, 0, { n: 8, deco: 1 }], ['5 large books', 13, 9, 14, 0, { n: 5 }]], build: bookends }),
  fam({ cat: 'household/decor', title: 'Generic standing hex lantern', desc: 'Six-sided base, six corner posts with three rings and cross wires, a pillar candle with a flame, a roof cone and an arched carry handle; the glass panes are not drawn.',
    vs: [['12 in', 6, 6, 12, 0, { ch: 4 }], ['16 in', 7, 7, 16, 0, { ch: 5.5 }], ['20 in', 8, 8, 20, 0, { ch: 7 }], ['26 in', 9.5, 9.5, 26, 0, { ch: 9 }], ['32 in, floor', 11, 11, 32, 0, { ch: 11 }]], build: floorLantern }),
  fam({ cat: 'household/decor', title: 'Generic feathered dream catcher', desc: (v) => `Hoop with three web rings, eight spokes and a centre bead, ${v.strands} hanging strands with beads and long feathers, and a hanging loop.`,
    vs: [['4 in hoop, 3 strands', 6, 1, 16, 40, { dia: 4, strands: 3 }], ['6 in hoop, 3 strands', 8, 1, 22, 38, { dia: 6, strands: 3 }], ['8 in hoop, 5 strands', 10, 1, 28, 36, { dia: 8, strands: 5 }], ['10 in hoop, 5 strands', 12, 1, 34, 34, { dia: 10, strands: 5 }], ['14 in hoop, 5 strands', 16, 1, 44, 30, { dia: 14, strands: 5 }]], build: dreamCatcher }),
  fam({ cat: 'household/decor', title: 'Generic tabletop display easel', desc: (v) => `Two front legs with feet, a rear support leg, a lipped ledge, a cross brace, wing bolts, a canvas on a leaning frame with a top clamp bar${v.tray ? ' and a brush tray' : ''}.`,
    vs: [['16 in canvas', 14, 12, 22, 0, { cw: 8, ch: 10 }], ['20 in canvas', 16, 14, 26, 0, { cw: 11, ch: 14 }], ['24 in canvas', 18, 15, 30, 0, { cw: 14, ch: 18 }], ['24 in canvas, brush tray', 20, 16, 30, 0, { cw: 14, ch: 18, tray: 1 }], ['30 in canvas', 24, 17, 36, 0, { cw: 18, ch: 24 }]], build: tableEasel }),
];
