/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, fixtures: 86 more lighting, bath, hardware and fitting variants. Original geometry; generic sizes. */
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
function torus(a, cx, cy, cz, R, r, axis, seg = 24, ts = 6) {
  const P = (u, v) => { const c = m.cos(u), sn = m.sin(u), w = R + r * m.cos(v), h = r * m.sin(v); return axis === 'y' ? [cx + w * c, cy + h, cz + w * sn] : [cx + h, cy + w * c, cz + w * sn]; };
  for (let i = 0; i < seg; i++) for (let k = 0; k < ts; k++) { const u0 = (i / seg) * 2 * PI, u1 = ((i + 1) / seg) * 2 * PI, v0 = (k / ts) * 2 * PI, v1 = ((k + 1) / ts) * 2 * PI; quad(a, P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)); }
  return a;
}
const ringXZ = (a, x, y, z, r, tr, seg = 24, ts = 6) => torus(a, x, y, z, r, tr, 'y', seg, m.max(ts, 6));
const ringYZ = (a, x, y, z, r, tr, seg = 24, ts = 6) => torus(a, x, y, z, r, tr, 'x', seg, m.max(ts, 6));
/** square frustum from half-size s at z0 up to half-size ts at z1 */
function pyr(a, cx, cy, s, z0, z1, ts = 6) {
  const P = (h, z) => [[cx - h, cy - h, z], [cx + h, cy - h, z], [cx + h, cy + h, z], [cx - h, cy + h, z]];
  const b = P(s, z0), t = P(ts, z1);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a, b[i], b[j], t[j], t[i]); }
  return quad(a, t[0], t[1], t[2], t[3]);
}
/** a hollow shell of revolution from an outer profile (r, z) listed top to bottom */
function shellRev(a, cx, cy, outer, t, seg = 28) {
  const inner = outer.map(([r, z]) => [m.max(r - t, 0.5), z - t * 0.7]).reverse();
  return revolve(a, cx, cy, [...outer, ...inner], seg);
}
const bulb = (a, x, y, z, r = 32) => { a.cyl(x, y, z, z + r * 0.9, r * 0.45, 10); a.ell(x, y, z - r * 0.35, r, r, r * 1.15, 12, 7); };
function canopy(a, r = 58, zTop = a.Z1) { a.cyl(a.cx, a.cy, zTop - 20, zTop, r, 20); a.cyl(a.cx, a.cy, zTop - 26, zTop - 20, r * 0.35, 12); }
function tap(a, x, y, zb, hgt, reach, lever = true) {
  a.cyl(x, y, zb, zb + 12, 24, 16);
  a.cyl(x, y, zb + 12, zb + hgt * 0.62, 15, 14);
  a.cyl(x, y, zb + hgt * 0.62, zb + hgt * 0.62 + 6, 17, 14);
  const zt = zb + hgt - 12, zs = zb + hgt * 0.62;
  sweep(a, [[x, y, zs], [x, y, zt - 20], [x, y - 14, zt], [x, y - reach * 0.55, zt + 8], [x, y - reach + 12, zt - 6], [x, y - reach, zt - 26]], [14, 14, 12, 12, 12, 12], 10);
  a.cyl(x, y - reach, zt - 40, zt - 20, 14, 10);
  if (lever) { a.tube([[x + 8, y, zs - 2], [x + 70, y, zs + 22]], [6.5, 6.5], 8); a.ell(x + 74, y, zs + 24, 12, 8, 6, 8, 5); }
  a.circ(x, y, 24); a.line(x, y, x, y - reach, 'EQUIP-DETAIL'); a.circ(x, y - reach, 8, 'EQUIP-DETAIL');
}

// ------------------------------------------------------------------------------------------ lighting
function wheelChand(a, v) {
  const R = a.W / 2 - 16, cx = a.cx, cy = a.cy, zr = a.Z0 + a.H * 0.34, n = v.n;
  loop(a, cx, cy, R, zr, 5, 44, 6); loop(a, cx, cy, R * 0.52, zr, 3.4, 28, 5);
  a.cyl(cx, cy, zr - 16, zr + 16, 24, 16); a.cyl(cx, cy, zr - 46, zr - 16, 7, 10); a.ell(cx, cy, zr - 56, 12, 12, 14, 10, 6);
  for (let i = 0; i < 8; i++) { const t = (i * PI) / 4; a.tube([[cx + 20 * m.cos(t), cy + 20 * m.sin(t), zr], [cx + R * m.cos(t), cy + R * m.sin(t), zr]], [3, 3], 6); }
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * 2 * PI, x = cx + R * m.cos(t), y = cy + R * m.sin(t);
    a.cyl(x, y, zr + 4, zr + 20, 15, 12); a.cyl(x, y, zr + 20, zr + 96, 8.5, 12); a.cyl(x, y, zr + 96, zr + 104, 12, 12); a.ell(x, y, zr + 118, 7, 7, 18, 8, 6);
    a.circ(x, y, 15, 'EQUIP-DETAIL');
  }
  a.tube([[cx, cy, zr + 16], [cx, cy, a.Z1 - 20]], [4, 4], 6); a.ell(cx, cy, zr + 40, 9, 9, 12, 8, 5); canopy(a);
  a.circ(cx, cy, R + 5); a.circ(cx, cy, R * 0.52, 'EQUIP-DETAIL'); a.circ(cx, cy, 24, 'EQUIP-DETAIL');
  a.log('Added the canopy and chain, a hub with finial, two iron rings with eight spokes and ' + n + ' candle sleeves with cups and flame bulbs (plan and 3D).');
}
function swingArm(a, v) {
  const D = a.D, xc = a.cx, zc = a.Z0 + a.H * 0.6, L = D - 90, ox = a.W * 0.2;
  a.box(xc - 22, -10, zc - 64, xc + 22, 0, zc + 64); screwHead(a, xc, zc + 44, -10, 3.2); screwHead(a, xc, zc - 44, -10, 3.2);
  a.ycyl(-10, -26, xc, zc, 16, 14);
  a.tube([[xc, -26, zc], [xc + ox, -L * 0.5, zc]], [6, 6], 8); a.ell(xc + ox, -L * 0.5, zc, 11, 11, 11, 10, 6);
  a.tube([[xc + ox, -L * 0.5, zc], [xc, -L, zc]], [6, 6], 8);
  a.cyl(xc, -L, zc - 6, zc + 26, 12, 12);
  shellRev(a, xc, -L, [[26, zc + 8], [64, zc - 74]], 2.6, 24);
  loop(a, xc, -L, 63, zc - 74, 2.2, 28, 4); bulb(a, xc, -L, zc - 34, 24);
  a.rect(xc - 22, -10, xc + 22, 0); a.line(xc, -26, xc + ox, -L * 0.5, 'EQUIP-DETAIL'); a.line(xc + ox, -L * 0.5, xc, -L, 'EQUIP-DETAIL');
  a.circ(xc + ox, -L * 0.5, 11, 'EQUIP-DETAIL'); a.circ(xc, -L, 64); a.circ(xc, -L, 26, 'EQUIP-DETAIL');
  a.log('Added the wall plate with screws, a two-link swing arm with an elbow joint and a conical metal shade over a bulb (plan and 3D).');
}
function festoon(a, v) {
  const n = v.n, cy = a.cy, zt = a.Z1 - 14, sag = a.H - 110, x0 = a.X0 + 24, Wd = a.W - 48, N = 30;
  const zAt = (u) => zt - 4 * sag * u * (1 - u), pts = [];
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push([x0 + Wd * u, cy, zAt(u)]); }
  a.tube(pts, pts.map(() => 2.2), 5);
  for (const x of [x0, x0 + Wd]) { a.cyl(x, cy, zt - 6, a.Z1, 5, 8); a.box(x - 16, cy - 12, a.Z1 - 6, x + 16, cy + 12, a.Z1); a.circ(x, cy, 12, 'EQUIP-DETAIL'); }
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, x = x0 + Wd * u, z = zAt(u);
    a.cyl(x, cy, z - 32, z - 4, 6.5, 8); a.cyl(x, cy, z - 38, z - 32, 8.5, 8); a.ell(x, cy, z - 62, 15, 15, 22, 10, 6); a.circ(x, cy, 12, 'EQUIP-DETAIL');
  }
  a.outline(); a.line(x0, cy, x0 + Wd, cy, 'EQUIP-DETAIL');
  a.log('Added the sagging cable between two end posts with ceiling plates and ' + n + ' sockets each with a bulb (plan and 3D).');
}
function postLantern(a, v) {
  const cx = a.cx, cy = a.cy, s = a.W * 0.27, lh = 480, zl = a.Z1 - lh, bw = a.W / 2 - 4;
  a.box(cx - bw, cy - bw, a.Z0, cx + bw, cy + bw, a.Z0 + 40); a.box(cx - bw * 0.82, cy - bw * 0.82, a.Z0 + 40, cx + bw * 0.82, cy + bw * 0.82, a.Z0 + 70);
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.cyl(cx + dx * bw * 0.86, cy + dy * bw * 0.86, a.Z0 + 4, a.Z0 + 40, 6, 8);
  a.cone(cx, cy, a.Z0 + 70, zl - 30, bw * 0.46, bw * 0.3, 20); a.cyl(cx, cy, zl - 60, zl - 30, bw * 0.42, 20); a.cyl(cx, cy, zl - 36, zl - 18, bw * 0.4, 20);
  a.cyl(cx, cy, zl - 6, zl + 8, bw * 0.5, 20);
  a.box(cx - s, cy - s, zl + 8, cx + s, cy + s, zl + 40);
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.box(cx + dx * s - 5, cy + dy * s - 5, zl + 40, cx + dx * s + 5, cy + dy * s + 5, a.Z1 - 70);
  a.box(cx - s + 5, cy - s + 5, zl + 42, cx + s - 5, cy + s - 5, a.Z1 - 80); a.cyl(cx, cy, zl + 20, zl + 120, 7, 10); bulb(a, cx, cy, zl + 160, 30);
  pyr(a, cx, cy, s + 18, a.Z1 - 70, a.Z1 - 20, 8); a.cyl(cx, cy, a.Z1 - 22, a.Z1 - 8, 12, 10); a.ell(cx, cy, a.Z1 - 12, 9, 9, 12, 8, 5);
  a.outline(); a.circ(cx, cy, bw * 0.46, 'EQUIP-DETAIL'); a.rect(cx - s - 18, cy - s - 18, cx + s + 18, cy + s + 18, 'EQUIP-DETAIL');
  a.log('Added the base plinth with bolts, the tapered column with collar, and the lantern with four corner posts, glass, a bulb, a pyramid roof and a finial (plan and 3D).');
}
function highBay(a, v) {
  const R = a.W / 2 - 2, cx = a.cx, cy = a.cy, zb = a.Z0, hh = a.H * 0.6, zt = zb + hh, zh = a.Z1;
  shellRev(a, cx, cy, [[R * 0.3, zt], [R * 0.6, zb + hh * 0.55], [R * 0.86, zb + hh * 0.2], [R, zb]], 3.2, 32);
  loop(a, cx, cy, R - 1, zb + 1, 2.6, 36, 5);
  a.cyl(cx, cy, zt - 6, zt + a.H * 0.18, R * 0.26, 20); a.cyl(cx, cy, zt + a.H * 0.18, zt + a.H * 0.24, R * 0.32, 20);
  for (let k = 0; k < 6; k++) a.box(cx - R * 0.26 - 3, cy - 6, zt + 10 + k * (a.H * 0.18 - 20) / 6, cx + R * 0.26 + 3, cy + 6, zt + 14 + k * (a.H * 0.18 - 20) / 6);
  a.ell(cx, cy, zb + hh * 0.5, R * 0.22, R * 0.22, R * 0.3, 12, 7);
  const zk = zt + a.H * 0.24; a.tube([[cx, cy, zk], [cx, cy, zh - 20]], [4, 4], 6); ringXZ(a, cx, cy, zh - 20, 14, 4, 16, 5);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.86, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.6, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.26, 'EQUIP-DETAIL');
  a.log('Added the hollow reflector dome with a rim ring, the driver housing with cooling fins, the lamp and the hook with its hanger rod (plan and 3D).');
}
function emerg(a, v) {
  const n = v.n, hd = 100, zb = a.Z0, zt = a.Z0 + a.H * 0.5, cx = a.cx;
  a.box(a.X0, -hd, zb, a.X1, 0, zt); a.box(a.X0 + 8, -hd - 4, zb + 10, a.X1 - 8, -hd, zt - 10);
  for (const x of [a.X0 + 12, a.X1 - 12]) screwHead(a, x, zb + 14, -hd - 4, 3);
  a.ycyl(-hd - 4, -hd - 9, a.X0 + 28, zb + (zt - zb) * 0.5, 6, 10); a.box(a.X1 - 70, -hd - 4, zb + (zt - zb) * 0.5 - 12, a.X1 - 30, -hd - 9, zb + (zt - zb) * 0.5 + 12);
  const xs = n === 1 ? [cx] : [a.X0 + a.W * 0.27, a.X1 - a.W * 0.27];
  for (const x of xs) {
    a.cyl(x, -hd * 0.5, zt, zt + 34, 10, 10); a.ell(x, -hd * 0.5, zt + 34, 16, 16, 12, 10, 6);
    a.ell(x, -hd * 0.5 - 34, zt + 66, 50, 60, 44, 14, 8); a.ycyl(-hd * 0.5 - 94, -hd * 0.5 - 82, x, zt + 66, 38, 16); a.circ(x, -hd * 0.5 - 34, 50, 'EQUIP-DETAIL');
  }
  a.rect(a.X0, -hd, a.X1, 0); a.rect(a.X0 + 8, -hd - 4, a.X1 - 8, -hd, 'EQUIP-DETAIL');
  a.log('Added the wall housing with a front cover, a charge light and test button, and ' + n + ' adjustable lamp head' + (n > 1 ? 's' : '') + ' on swivel stems (plan and 3D).');
}
function cagePend(a, v) {
  const R = a.W / 2 - 6, cx = a.cx, cy = a.cy, zb = a.Z0 + 4, ch = a.H * 0.6, zt = zb + ch, nw = 12;
  for (const f of [0, 1 / 3, 2 / 3, 1]) loop(a, cx, cy, R * (f === 0 || f === 1 ? 0.78 : 1), zb + ch * f, 2.6, 36, 5);
  for (let i = 0; i < nw; i++) { const t = (i / nw) * 2 * PI, c = m.cos(t), s = m.sin(t); a.tube([[cx + R * 0.78 * c, cy + R * 0.78 * s, zb], [cx + R * c, cy + R * s, zb + ch / 3], [cx + R * c, cy + R * s, zb + (2 * ch) / 3], [cx + R * 0.78 * c, cy + R * 0.78 * s, zt]], [1.9, 1.9, 1.9, 1.9], 5); }
  for (let i = 0; i < 4; i++) { const t = (i * PI) / 2; a.tube([[cx + R * 0.78 * m.cos(t), cy + R * 0.78 * m.sin(t), zt], [cx, cy, zt + 34]], [2.2, 2.2], 5); }
  a.cyl(cx, cy, zt + 30, zt + 46, 22, 12); a.cyl(cx, cy, zb + ch * 0.45, zt + 30, 14, 10); bulb(a, cx, cy, zb + ch * 0.2, R * 0.28);
  a.tube([[cx, cy, zt + 46], [cx, cy, a.Z1 - 20]], [2.6, 2.6], 6); canopy(a);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.78, 'EQUIP-DETAIL'); a.circ(cx, cy, 58, 'EQUIP-DETAIL');
  a.log('Added the canopy and cord, the socket collar with spokes, four wire rings, twelve wire ribs and the bulb inside (plan and 3D).');
}


// ------------------------------------------------------------------------------------------ bath
const CB = [[-0.5, 0], [0.5, 0], [0.5, -0.3], [0.38, -0.62], [0.18, -0.9], [0, -1], [-0.18, -0.9], [-0.38, -0.62], [-0.5, -0.3]];
function cornerBasin(a, v) {
  const W = a.W, D = a.D, cx = a.cx, zB = a.Z0 + 8 * IN;
  const mk = (s) => CB.map(([x, y]) => [cx + x * W * s, -0.4 * D + (y * D + 0.4 * D) * s]);
  shellLoft(a, mk, a.Z0 + 14, zB, (t) => 0.55 + 0.45 * m.sin((t * PI) / 2), 0.09, 6);
  a.prism(mk(0.5), a.Z0 + 10, a.Z0 + 18); a.cyl(cx, -0.4 * D, a.Z0, a.Z0 + 14, 14, 12);
  a.box(cx - W * 0.28, -8, a.Z0 + 20, cx + W * 0.28, 0, zB - 10);
  const zb = zB - 20; tap(a, cx, -44, zb, a.Z1 - zb - 14, 90);
  a.poly(mk(1)); a.poly(mk(0.8), 'EQUIP-DETAIL'); a.circ(cx, -0.4 * D, 18, 'EQUIP-DETAIL');
  a.log('Added the hollow triangular bowl with a rolled rim and drain, the wall hanger plate and a deck tap at the back (plan and 3D).');
}
function soapDisp(a, v) {
  const cx = a.cx, rr = v.bw * IN / 2, bh = v.bh * IN, zb = a.Z0 + 12, y = -(rr + 14);
  a.box(a.X0, -10, a.Z0, a.X1, 0, a.Z1); screwHead(a, a.X0 + 12, a.Z1 - 14, -10, 3); screwHead(a, a.X1 - 12, a.Z1 - 14, -10, 3);
  a.cyl(cx, y, a.Z0 + 2, zb, rr + 4, 24);
  a.cyl(cx, y, zb, zb + bh * 0.78, rr, 28); a.cone(cx, y, zb + bh * 0.78, zb + bh * 0.93, rr, rr * 0.34, 24); a.cyl(cx, y, zb + bh * 0.93, zb + bh, rr * 0.34, 14);
  a.cyl(cx, y, zb + bh, zb + bh + 26, 8, 10); a.ell(cx, y, zb + bh + 30, 11, 11, 7, 10, 6);
  a.tube([[cx, y, zb + bh + 26], [cx, y - 20, zb + bh + 30], [cx, y - 46, zb + bh + 24]], [5.5, 5, 4.5], 8);
  a.rect(a.X0, -10, a.X1, 0); a.circ(cx, y, rr); a.circ(cx, y, rr * 0.34, 'EQUIP-DETAIL'); a.line(cx, y, cx, y - 46, 'EQUIP-DETAIL');
  a.log('Added the wall plate with screws, a cradle ring, the hollow bottle with a shoulder and neck, and a pump with its spout (plan and 3D).');
}
function glassShelf(a, v) {
  const D = a.D, zt = a.Z0 + 62, xs = [a.X0 + a.W * 0.17, a.X1 - a.W * 0.17];
  a.box(a.X0, -D, zt - 8, a.X1, -3, zt);
  for (const x of xs) {
    a.box(x - 12, -5, a.Z0, x + 12, 0, zt - 8); screwHead(a, x, a.Z0 + 14, -5, 2.8);
    a.box(x - 9, -D + 20, zt - 16, x + 9, -5, zt - 8); prismX(a, [[-5, a.Z0 + 6], [-5, a.Z0 + 24], [-D + 26, zt - 16], [-D + 16, zt - 16]], x - 9, x + 9);
    a.cyl(x, -D + 28, zt, zt + 4, 10, 12); a.cyl(x, -D + 28, zt - 16, zt - 8, 13, 12);
    a.rect(x - 12, -5, x + 12, 0, 'EQUIP-DETAIL');
  }
  if (v.rail) { for (const x of [a.X0 + 12, a.X1 - 12]) a.cyl(x, -D + 8, zt, zt + 24, 4, 8); a.xcyl(a.X0 + 12, a.X1 - 12, -D + 8, zt + 24, 4.5, 10); }
  a.rect(a.X0, -D, a.X1, -3); a.line(a.X0, -D + 14, a.X1, -D + 14, 'EQUIP-DETAIL');
  a.log('Added the glass shelf with two wall brackets, braces and clamp pucks' + (v.rail ? ' and a front rail on posts' : '') + ' (plan and 3D).');
}
function brushSet(a, v) {
  const R = a.W / 2 - 6, cx = a.cx, cy = a.cy, hh = a.H * 0.6;
  const mk = (s) => (v.sq ? rrect(cx, cy, 2 * R * s, 2 * R * s, 22 * s, 2) : ellPoly(cx, cy, R * s, R * s, 24));
  a.prism(mk(0.96), a.Z0, a.Z0 + 8);
  shellLoft(a, mk, a.Z0 + 8, a.Z0 + hh, (t) => 0.9 + 0.1 * t, 0.07, 4); a.prism(mk(0.84), a.Z0 + 8, a.Z0 + 16);
  ringPoly(a, mk(1.0), mk(0.34), a.Z0 + hh, a.Z0 + hh + 10);
  a.ell(cx, cy, a.Z0 + hh * 0.5, R * 0.5, R * 0.5, hh * 0.3, 12, 6);
  a.tube([[cx, cy, a.Z0 + 30], [cx, cy, a.Z1 - 34]], [7, 7], 8); a.ell(cx, cy, a.Z1 - 24, 15, 15, 24, 10, 6);
  if (v.sq) a.poly(mk(1)); else a.circ(cx, cy, R); a.poly(mk(0.34), 'EQUIP-DETAIL'); a.circ(cx, cy, 7, 'EQUIP-DETAIL');
  a.log('Added the base, a hollow ' + (v.sq ? 'square' : 'round') + ' holder, a ring lid, the bristle head inside and the handle with its grip (plan and 3D).');
}
function ovalTub(a, v) {
  const cx = a.cx, cy = a.cy, rx = a.W / 2 - 2, ry = a.D / 2 - 2, zA = a.Z0 + 55, zB = a.Z1;
  const mk = (s) => ellPoly(cx, cy, rx * s, ry * s, 44);
  shellLoft(a, mk, zA, zB, (t) => 0.74 + 0.26 * m.pow(t, 0.6), 0.06, 8); a.prism(mk(0.68), zA, zA + 24);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) a.cone(cx + dx * rx * 0.46, cy + dy * ry * 0.5, a.Z0, zA, 16, 28, 12);
  a.cyl(cx - rx * 0.55, cy, zA + 24, zA + 30, 26, 14); a.cyl(cx + rx * 0.7, cy, zB - 90, zB - 70, 20, 14);
  a.ellp(cx, cy, rx, ry); a.ellp(cx, cy, rx * 0.93, ry * 0.93, 'EQUIP-DETAIL'); a.circ(cx - rx * 0.55, cy, 26, 'EQUIP-DETAIL');
  a.log('Added the hollow oval shell with a rolled rim, the sloped floor, the drain, an overflow ring and four feet (plan and 3D).');
}
function showerCurtain(a, v) {
  const cy = -38, zr = a.Z1 - 30, xe0 = a.X0 + 24, xe1 = a.X1 - 24, n = m.round(a.W / IN / 5), nx = 48, zt = zr - 16, zb = a.Z0 + 6;
  a.xcyl(xe0, xe1, cy, zr, 11, 14);
  for (const x of [xe0, xe1]) { a.ycyl(-26, 0, x, zr, 26, 16); a.ycyl(cy, -26, x, zr, 11, 10); }
  for (let i = 0; i < n; i++) ringYZ(a, xe0 + 30 + ((xe1 - xe0 - 60) * (i + 0.5)) / n, cy, zr, 17, 2.2, 14, 5);
  const Y = (x, th) => cy + 12 * m.sin(((x - xe0) / (xe1 - xe0)) * n * PI * 1.0) + th;
  const pf = [], pb = [];
  for (let i = 0; i <= nx; i++) { const x = xe0 + 20 + ((xe1 - xe0 - 40) * i) / nx; pf.push([x, Y(x, 0)]); pb.push([x, Y(x, 1.6)]); }
  for (let i = 0; i < nx; i++) {
    quad(a, [pf[i][0], pf[i][1], zb], [pf[i + 1][0], pf[i + 1][1], zb], [pf[i + 1][0], pf[i + 1][1], zt], [pf[i][0], pf[i][1], zt]);
    quad(a, [pb[i + 1][0], pb[i + 1][1], zb], [pb[i][0], pb[i][1], zb], [pb[i][0], pb[i][1], zt], [pb[i + 1][0], pb[i + 1][1], zt]);
    quad(a, [pf[i][0], pf[i][1], zb], [pb[i][0], pb[i][1], zb], [pb[i + 1][0], pb[i + 1][1], zb], [pf[i + 1][0], pf[i + 1][1], zb]);
  }
  a.rect(xe0 - 26, -26, xe1 + 26, 0, 'EQUIP-DETAIL'); a.poly(pf.map(([x, y]) => [x, y]), 'EQUIP');
  a.log('Added the straight rod with two wall cups, ' + n + ' rings and a folded curtain panel hanging from them (plan and 3D).');
}
function wallTap(a, v) {
  const cx = a.cx, zc = a.Z0 + 55, reach = v.reach * IN;
  revolveY(a, cx, zc, 0, [[0, 0], [30, 0], [30, 5], [22, 8], [0, 8]], 20);
  sweep(a, arcPts([cx, -8, zc], [cx, -reach * 0.9, zc + 30], [cx, -reach, zc - 22]), new Array(11).fill(11), 10);
  a.cyl(cx, -reach, zc - 52, zc - 22, 13, 12);
  for (const x of [a.X0 + 28, a.X1 - 28]) {
    revolveY(a, x, zc, 0, [[0, 0], [32, 0], [32, 6], [22, 12], [0, 14]], 20); a.ycyl(-14, -32, x, zc, 9, 10);
    a.tube([[x - 36, -34, zc], [x + 36, -34, zc]], [6, 6], 8); a.ell(x - 38, -34, zc, 9, 9, 9, 8, 5); a.ell(x + 38, -34, zc, 9, 9, 9, 8, 5);
    a.circ(x, -8, 32, 'EQUIP-DETAIL'); a.line(x - 36, -34, x + 36, -34, 'EQUIP-DETAIL');
  }
  a.rect(a.X0, -34, a.X1, 0, 'EQUIP-DETAIL'); a.circ(cx, 0, 30); a.line(cx, -8, cx, -reach, 'EQUIP-DETAIL');
  a.log('Added the central spout on its rosette, arched out ' + v.reach + ' in with an aerator, and two cross handles on escutcheons (plan and 3D).');
}
function linDrain(a, v) {
  const t = 6, cx = a.cx, YF = a.YF;
  a.box(a.X0, YF, a.Z0, a.X1, YF + t, a.Z1); a.box(a.X0, -t, a.Z0, a.X1, 0, a.Z1); a.box(a.X0, YF + t, a.Z0, a.X0 + t, -t, a.Z1); a.box(a.X1 - t, YF + t, a.Z0, a.X1, -t, a.Z1);
  a.box(a.X0 + t, YF + t, a.Z0, a.X1 - t, -t, a.Z0 + 4);
  a.cyl(a.X0 + a.W * 0.15, a.cy, a.Z0 + 4, a.Z0 + 10, 22, 14);
  a.box(a.X0 + t, YF + t + 2, a.Z1 - 14, a.X1 - t, YF + t + 6, a.Z1 - 10); a.box(a.X0 + t, -t - 6, a.Z1 - 14, a.X1 - t, -t - 2, a.Z1 - 10);
  const nb = m.round((a.W - 2 * t) / 15), pitch = (a.W - 2 * t) / nb;
  for (let i = 0; i < nb; i++) a.box(a.X0 + t + pitch * i + 2, YF + t + 2, a.Z1 - 10, a.X0 + t + pitch * (i + 1) - 2, -t - 2, a.Z1 - 3);
  a.rect(a.X0, YF, a.X1, 0); a.rect(a.X0 + t, YF + t, a.X1 - t, -t, 'EQUIP-DETAIL');
  for (let i = 1; i < nb; i += 2) a.line(a.X0 + t + pitch * i, YF + t, a.X0 + t + pitch * i, -t, 'EQUIP-DETAIL');
  a.log('Added the frame, the channel floor with a round outlet and a slatted grate of ' + nb + ' bars on side rails (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ hardware
function shelfBracket(a, v) {
  const D = a.D, H = a.H, cx = a.cx, w = a.W * 0.35;
  a.box(cx - w, -5, a.Z0, cx + w, 0, a.Z1); a.box(cx - w, -D, a.Z1 - 6, cx + w, -5, a.Z1);
  prismX(a, [[-5, a.Z0 + 6], [-5, a.Z0 + 26], [-D + 20, a.Z1 - 6], [-D + 4, a.Z1 - 6]], cx - w, cx + w);
  const r = D * 0.15; ringYZ(a, cx, -5 - r, a.Z1 - 6 - r, r, 2.6, 20, 5);
  screwHead(a, cx, a.Z0 + 18, -5, 3); screwHead(a, cx, a.Z0 + H * 0.5, -5, 3);
  a.rect(cx - w, -D, cx + w, 0); a.line(cx, -5, cx, -D, 'EQUIP-DETAIL');
  a.log('Added the wall strap with screws, the horizontal arm, the diagonal brace and the scroll ring in the corner (plan and 3D).');
}
function teeHinge(a, v) {
  const H = a.H, zc = a.Z0 + H / 2, bx = a.X0 + H * 0.22, nsc = m.max(2, m.round(a.W / IN / 1.6));
  a.box(a.X0, -4, a.Z0 + H * 0.12, bx, 0, a.Z1 - H * 0.12);
  prismY(a, [[bx, a.Z0 + H * 0.1], [a.X1, zc - H * 0.1], [a.X1, zc + H * 0.1], [bx, a.Z1 - H * 0.1]], -4, 0);
  a.ell(a.X1 - 8, -2, zc, 10, 3, H * 0.1, 10, 6);
  a.cyl(bx, -7, a.Z0, a.Z1, 7, 12); for (const z of [a.Z0 + 2, a.Z1 - 2]) a.cyl(bx, -7, z - 2, z + 2, 8, 12);
  for (let i = 0; i < nsc; i++) screwHead(a, bx + 30 + ((a.X1 - bx - 50) * i) / (nsc - 1), zc, -4, 3.2);
  for (const z of [zc - H * 0.2, zc + H * 0.2]) screwHead(a, a.X0 + (bx - a.X0) * 0.5, z, -4, 3);
  a.rect(a.X0, -4, a.X1, 0); a.circ(bx, -7, 7, 'EQUIP-DETAIL');
  a.log('Added the short frame leaf, the tapered strap with ' + nsc + ' screws and the vertical barrel with end washers (plan and 3D).');
}
function knocker(a, v) {
  const cx = a.cx, zt = a.Z1 - 44, zb = a.Z0 + 44, R = (zt - zb + 6) / 2, zr = zt - R + 6;
  revolveY(a, cx, zt, 0, [[0, 0], [44, 0], [44, 6], [30, 14], [0, 16]], 24); revolveY(a, cx, zb, 0, [[0, 0], [34, 0], [34, 5], [20, 10], [0, 12]], 20);
  a.ycyl(-14, -26, cx, zt, 10, 10); a.ell(cx, -26, zt, 15, 12, 15, 10, 6);
  ringXZ(a, cx, -26, zr, R, 6.5, 36, 8); a.ell(cx, -26, zt - 4, 11, 9, 11, 8, 5);
  a.circ(cx, -2, 44); a.circ(cx, -2, 30, 'EQUIP-DETAIL'); a.line(cx - R, -26, cx + R, -26, 'EQUIP-DETAIL');
  a.log('Added the rosette and hinge lug, a ' + v.ring + ' in ring knocker with a rolled tube and a strike boss below it (plan and 3D).');
}
function casementStay(a, v) {
  const zc = a.Z0 + a.H / 2;
  a.box(a.X0, -4, a.Z0, a.X1, 0, a.Z0 + 7); a.box(a.X0, -4, a.Z1 - 7, a.X1, 0, a.Z1); a.box(a.X0, -4, a.Z0 + 7, a.X0 + 10, 0, a.Z1 - 7); a.box(a.X1 - 10, -4, a.Z0 + 7, a.X1, 0, a.Z1 - 7);
  a.box(a.X0 + 24, -9, zc - 5, a.X1 - 38, -4, zc + 5); a.ycyl(-13, -4, a.X0 + 70, zc, 5, 10); a.ycyl(-13, -9, a.X1 - 70, zc, 4, 10);
  a.ycyl(-11, -4, a.X1 - 26, zc, 8, 12); a.ell(a.X1 - 56, -12, zc, 10, 4, 10, 8, 5);
  for (const x of [a.X0 + 18, a.X1 - 18]) { screwHead(a, x, a.Z0 + 3.5, -4, 2.4); screwHead(a, x, a.Z1 - 3.5, -4, 2.4); }
  a.rect(a.X0, -4, a.X1, 0); a.rect(a.X0 + 24, -9, a.X1 - 38, -4, 'EQUIP-DETAIL');
  a.log('Added the slotted track with end blocks, the ' + v.L + ' in arm with a sliding pin, a pivot stud and a thumb knob (plan and 3D).');
}
function panicBar(a, v) {
  const zc = a.Z0 + a.H / 2;
  a.box(a.X0, -16, zc - 30, a.X1, 0, zc + 30); a.box(a.X0, -28, zc - 38, a.X0 + 96, 0, zc + 38); a.box(a.X1 - 44, -28, zc - 38, a.X1, 0, zc + 38);
  a.ycyl(-32, -28, a.X0 + 48, zc, 10, 12);
  for (const x of [a.X0 + a.W * 0.28, a.X1 - a.W * 0.22]) prismX(a, [[-16, zc - 12], [-16, zc + 12], [-52, zc + 16], [-52, zc - 16]], x - 8, x + 8);
  prismX(a, [[-50, zc - 24], [-72, zc - 20], [-80, zc], [-72, zc + 20], [-50, zc + 24]], a.X0 + 100, a.X1 - 50);
  for (const x of [a.X0 + 12, a.X1 - 12]) { screwHead(a, x, zc + 28, -28, 2.8); screwHead(a, x, zc - 28, -28, 2.8); }
  a.rect(a.X0, -28, a.X1, 0); a.rect(a.X0 + 100, -80, a.X1 - 50, -50, 'EQUIP-DETAIL'); a.circ(a.X0 + 48, -30, 10, 'EQUIP-DETAIL');
  a.log('Added the mounting channel with a latch housing and cylinder at one end, an end cap, two pivot arms and the full-width push pad (plan and 3D).');
}
function gateHinge(a, v) {
  const H = a.H, zc = a.Z0 + H / 2, ex = a.X0 + 20, hw = H * 0.17, nsc = m.max(3, m.round(a.W / IN / 3));
  a.box(a.X0, -6, a.Z0, a.X0 + 40, 0, a.Z1); a.ycyl(-8, -22, ex, zc, 8, 10);
  a.cyl(ex, -22, a.Z0, a.Z1, 11, 14); a.cyl(ex, -22, a.Z0 + 10, a.Z1 - 10, 20, 18);
  prismY(a, [[ex, zc - hw], [a.X1 - 20, zc - hw * 0.55], [a.X1 - 20, zc + hw * 0.55], [ex, zc + hw]], -10, -2);
  a.ell(a.X1 - 20, -6, zc, 18, 5, hw * 0.55, 10, 6);
  for (let i = 0; i < nsc; i++) screwHead(a, ex + 50 + ((a.X1 - ex - 110) * i) / (nsc - 1), zc, -10, 3.2);
  screwHead(a, a.X0 + 20, a.Z0 + 14, -6, 3); screwHead(a, a.X0 + 20, a.Z1 - 14, -6, 3);
  a.rect(a.X0, -22 - 20, a.X1, 0, 'EQUIP-DETAIL'); a.circ(ex, -22, 20); a.circ(ex, -22, 11, 'EQUIP-DETAIL'); a.rect(ex, -10, a.X1, -2);
  a.log('Added the post plate with a pintle arm, the pin, the rolled eye, and a ' + v.L + ' in tapered band with screws (plan and 3D).');
}
function viewer(a, v) {
  const cx = a.cx, zc = a.Z0 + a.H / 2;
  revolveY(a, cx, zc, 0, [[0, 0], [a.W / 2 - 1, 0], [a.W / 2 - 1, 3], [14, 8], [14, 12], [0, 12]], 28);
  revolveY(a, cx, zc, 0, [[11, 4], [11, 15], [0, 15]], 20); a.ell(cx, -15, zc, 9, 4, 9, 10, 6);
  a.circ(cx, -6, a.W / 2 - 1); a.circ(cx, -6, 14, 'EQUIP-DETAIL'); a.circ(cx, -6, 9, 'EQUIP-DETAIL');
  a.log('Added the domed outer ring, the raised barrel and the glass lens (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ fittings
function ceilRose(a, v) {
  const R = a.W / 2 - 2, cx = a.cx, cy = a.cy, H = a.H, z1 = a.Z1;
  revolve(a, cx, cy, [[R, z1], [R, z1 - 0.15 * H], [R * 0.9, z1 - 0.35 * H], [R * 0.8, z1 - 0.3 * H], [R * 0.65, z1 - 0.55 * H], [R * 0.55, z1 - 0.5 * H], [R * 0.4, z1 - 0.8 * H], [R * 0.2, z1 - H], [0, z1 - H]], 36);
  loop(a, cx, cy, R * 0.74, z1 - 0.4 * H, 3, 40, 5); loop(a, cx, cy, R * 0.47, z1 - 0.62 * H, 2.6, 32, 5);
  for (let i = 0; i < 8; i++) { const t = (i / 8) * 2 * PI + 0.2; a.ell(cx + R * 0.6 * m.cos(t), cy + R * 0.6 * m.sin(t), z1 - 0.58 * H, R * 0.1, R * 0.1, 3.5, 8, 4); }
  a.cyl(cx, cy, z1 - H - 14, z1 - H, 12, 12); a.circ(cx, cy, R); a.circ(cx, cy, R * 0.9, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.74, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.47, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.2, 'EQUIP-DETAIL');
  a.log('Added the stepped dished plaster-style body with two bead rings, eight petals and a centre boss (plan and 3D).');
}
function soffitVent(a, v) {
  const Rf = a.W / 2 - 1, Ro = Rf * 0.82, cx = a.cx, zc = a.Z0 + a.H / 2, ns = v.ns;
  revolveY(a, cx, zc, 0, [[Rf, 0], [Rf, 6], [Ro + 4, 6], [Ro + 4, 0]], 32); revolveY(a, cx, zc, 0, [[Ro + 4, 0], [Ro + 4, 16], [Ro, 16], [Ro, 6]], 32);
  revolveY(a, cx, zc, 0, [[0.01, 10], [Ro, 10]], 24);
  for (let k = 0; k < ns; k++) {
    const dz = (((k + 0.5) / ns) - 0.5) * 2 * Ro * 0.9, half = m.sqrt(Ro * Ro - dz * dz) - 2;
    prismX(a, [[-4, zc + dz], [-14, zc + dz + 6], [-14, zc + dz + 9], [-4, zc + dz + 3]], cx - half, cx + half);
  }
  for (let i = 0; i < 4; i++) { const t = (i / 4) * 2 * PI + PI / 4; screwHead(a, cx + (Rf - 5) * 0.9 * m.cos(t) * 0.97, zc + (Rf - 5) * 0.9 * m.sin(t) * 0.97, -6, 2.2); }
  a.circ(cx, -8, Rf); a.circ(cx, -8, Ro, 'EQUIP-DETAIL'); a.rect(cx - Ro, -14, cx + Ro, 0, 'EQUIP-DETAIL');
  a.log('Added the round flange with screws, the lip, a rear screen and ' + ns + ' slanted louvres cut to the circle (plan and 3D).');
}
function doorbell(a, v) {
  const cx = a.cx, zc = a.Z0 + a.H / 2, W = a.W, H = a.H;
  if (v.shape === 'round') revolveY(a, cx, zc, 0, [[0, 0], [W / 2, 0], [W / 2, 6], [W / 2 - 4, 8], [0, 8]], 32);
  else { prismY(a, rrect(cx, zc, W, H, 14, 3), -8, 0); }
  const zb = v.shape === 'tall' ? a.Z0 + H * 0.3 : zc, r = W * 0.22;
  revolveY(a, cx, zb, 8, [[0.01, 0], [r + 5, 0], [r + 5, 4], [r, 4], [r, 9], [r * 0.7, 12], [0.01, 12]], 24);
  ringXZ(a, cx, -9, zb, r + 3, 2.4, 28, 5);
  if (v.shape === 'tall') { a.box(cx - W * 0.32, -12, a.Z1 - H * 0.42, cx + W * 0.32, -8, a.Z1 - H * 0.12); a.rect(cx - W * 0.32, -12, cx + W * 0.32, -8, 'EQUIP-DETAIL'); }
  for (const z of [a.Z0 + 10, a.Z1 - 10]) screwHead(a, cx, z, -8, 2.4);
  if (v.shape === 'round') a.circ(cx, -4, W / 2); else a.rect(a.X0, -8, a.X1, 0); a.circ(cx, -6, r, 'EQUIP-DETAIL');
  a.log('Added the ' + (v.shape === 'round' ? 'round' : 'rounded rectangular') + ' backplate, a lit ring, a domed push button' + (v.shape === 'tall' ? ', a name card window' : '') + ' and two screws (plan and 3D).');
}
function tieback(a, v) {
  const cx = a.cx, zc = a.Z0 + a.H / 2, D = a.D, y0 = -(D - 36);
  revolveY(a, cx, zc, 0, [[0, 0], [34, 0], [34, 6], [22, 14], [0, 14]], 24);
  a.tube([[cx, -10, zc], [cx, y0 * 0.55, zc + 4], [cx, y0, zc]], [7.5, 7, 6.5], 8);
  revolveY(a, cx, zc, -(D - 38), [[0, 0], [11, 0], [32, 12], [28, 24], [0, 36]], 24);
  a.circ(cx, -4, 34); a.line(cx, -10, cx, y0, 'EQUIP-DETAIL'); a.circ(cx, y0 - 14, 30, 'EQUIP-DETAIL');
  a.log('Added the round wall rosette, a ' + v.pr + ' in arm and the flared knob that holds the curtain (plan and 3D).');
}
function chairRail(a, v) {
  const D = a.D, z1 = a.Z1;
  prismX(a, [[0, z1], [-D * 0.4, z1], [-D, z1 - D * 0.45], [-D, z1 - D * 0.7], [-D * 0.45, z1 - D * 0.9], [0, z1 - D * 0.9]], a.X0, a.X1);
  a.box(a.X0, -D * 0.4, a.Z0, a.X1, 0, z1 - D * 0.9);
  a.xcyl(a.X0, a.X1, -D * 0.4 - 2, a.Z0 + D * 0.4, D * 0.16, 10); a.box(a.X0, -D * 0.6, a.Z0, a.X1, -D * 0.4, a.Z0 + D * 0.12);
  a.rect(a.X0, -D, a.X1, 0); a.line(a.X0, -D * 0.4, a.X1, -D * 0.4, 'EQUIP-DETAIL');
  a.log('Added the board with a bead, a lower step and the quarter-round cap for a ' + v.h + ' in deep rail, ' + (a.W / IN) + ' in long (plan and 3D).');
}
function ceilHatch(a, v) {
  const f = 50, W = a.W, D = a.D, YF = a.YF;
  a.box(a.X0, YF, a.Z0 + 8, a.X1, YF + f, a.Z1); a.box(a.X0, -f, a.Z0 + 8, a.X1, 0, a.Z1); a.box(a.X0, YF + f, a.Z0 + 8, a.X0 + f, -f, a.Z1); a.box(a.X1 - f, YF + f, a.Z0 + 8, a.X1, -f, a.Z1);
  a.box(a.X0 + f + 5, YF + f + 5, a.Z0, a.X1 - f - 5, -f - 5, a.Z0 + 14);
  a.xcyl(a.X0 + 60, a.X1 - 60, -f - 2, a.Z0 + 12, 5, 10);
  loop(a, a.cx, YF + f + 50, 18, a.Z0 - 0.5 + 1, 3, 20, 5); a.cyl(a.cx, YF + f + 50, a.Z0, a.Z0 + 2, 14, 14);
  for (const x of [a.X0 + W * 0.2, a.X1 - W * 0.2]) a.cyl(x, YF + f + 20, a.Z0 + 14, a.Z0 + 22, 6, 10);
  a.rect(a.X0, YF, a.X1, 0); a.rect(a.X0 + f, YF + f, a.X1 - f, -f, 'EQUIP-DETAIL'); a.line(a.X0 + 60, -f - 2, a.X1 - 60, -f - 2, 'EQUIP-HIDDEN'); a.circ(a.cx, YF + f + 50, 18, 'EQUIP-DETAIL');
  a.log('Added the framed opening, the door panel with a piano hinge at the back, a finger ring pull and two spring catches (plan and 3D).');
}
function dryerVent(a, v) {
  const cx = a.cx, zc = a.Z0 + a.H / 2, R = v.dia * IN / 2, D = a.D, hx = R + 30;
  a.box(cx - hx, -5, zc - hx, cx + hx, 0, zc + hx);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) screwHead(a, cx + dx * (hx - 12), zc + dz * (hx - 12), -5, 3);
  a.ycyl(-5, -(D - 26), cx, zc, R + 2, 28); revolveY(a, cx, zc, -(D - 26), [[R + 2, 0], [R * 0.92, 14], [R * 0.72, 26]], 28);
  for (const s of [-1, 1]) { const z = zc + s * R * 0.3; prismX(a, [[-D + 40, z], [-D + 22, z + 14], [-D + 22, z + 18], [-D + 40, z + 4]], cx - R * 0.6, cx + R * 0.6); }
  a.rect(cx - hx, -5, cx + hx, 0); a.circ(cx, -5, R + 2); a.circ(cx, -5, R * 0.72, 'EQUIP-DETAIL');
  a.log('Added the square wall plate with screws, the ' + v.dia + ' in duct sleeve, a tapered hood and two louvre flaps (plan and 3D).');
}

export default [
  fam({ cat: 'fixtures/lighting', title: 'Generic spoke ring candle chandelier', desc: (v) => `Ceiling-hung chandelier ${v.w} in across: canopy and chain, a hub with finial, two iron rings joined by eight spokes and ${v.n} candle sleeves with drip cups and flame bulbs.`,
    vs: [['24 in, six lights', 24, 24, 26, 64, { n: 6 }], ['32 in, eight lights', 32, 32, 30, 60, { n: 8 }], ['40 in, ten lights', 40, 40, 34, 56, { n: 10 }]], build: wheelChand }),
  fam({ cat: 'fixtures/lighting', title: 'Generic swing-arm wall lamp', desc: (v) => `Wall lamp with a screwed plate, a two-link swing arm with an elbow and a conical metal shade over a bulb; it reaches ${v.d} in from the wall.`,
    vs: [['12 in reach', 9, 13, 12, 56], ['18 in reach', 11, 19, 12, 56], ['24 in reach', 13, 25, 12, 56]], build: swingArm }),
  fam({ cat: 'fixtures/lighting', title: 'Generic festoon string light', desc: (v) => `Outdoor string light ${v.w / 12} ft long hung between two end posts with ceiling plates, a sagging cable and ${v.n} sockets with bulbs.`,
    vs: [['10 ft, ten bulbs', 120, 3, 34, 84, { n: 10 }], ['15 ft, fifteen bulbs', 180, 3, 38, 84, { n: 15 }], ['25 ft, twenty-five bulbs', 300, 3, 48, 84, { n: 25 }]], build: festoon }),
  fam({ cat: 'fixtures/lighting', title: 'Generic post-top lantern light', desc: (v) => `Garden post light ${v.h} in tall: a bolted plinth, a tapered column with collar and a four-post glass lantern with a bulb, a pyramid roof and a finial.`,
    vs: [['48 in', 14, 14, 48, 0], ['72 in', 14, 14, 72, 0], ['96 in, wide plinth', 16, 16, 96, 0]], build: postLantern }),
  fam({ cat: 'fixtures/lighting', title: 'Generic industrial high-bay light', desc: (v) => `Hanging high-bay light ${v.w} in across: a hollow reflector dome with a rim ring, a finned driver housing, a lamp and a hook on a hanger rod.`,
    vs: [['12 in dome', 12, 12, 14, 156], ['16 in dome', 16, 16, 16, 154], ['20 in dome', 20, 20, 18, 152], ['24 in dome', 24, 24, 20, 150]], build: highBay }),
  fam({ cat: 'fixtures/lighting', title: 'Generic emergency lighting unit', desc: (v) => `Wall-mounted emergency light with a housing and front cover, a charge light, a test button and ${v.n} adjustable lamp head${v.n > 1 ? 's' : ''} on swivel stems.`,
    vs: [['single head, 9 in', 9, 7, 9, 84, { n: 1 }], ['two heads, 14 in', 14, 7, 9, 84, { n: 2 }], ['two heads, 18 in', 18, 7, 9, 84, { n: 2 }]], build: emerg }),
  fam({ cat: 'fixtures/lighting', title: 'Generic wire cage pendant light', desc: (v) => `Ceiling-hung pendant ${v.w} in across with a canopy, cord, a socket collar with spokes, four wire rings joined by twelve ribs and a bulb inside.`,
    vs: [['10 in cage', 10, 10, 16, 72], ['14 in cage', 14, 14, 20, 68], ['18 in cage', 18, 18, 24, 64]], build: cagePend }),

  // ---- bath
  fam({ cat: 'fixtures/bath', title: 'Generic triangular corner basin', desc: (v) => `Wall-hung triangular basin ${v.w} in wide with a hollow bowl, rolled rim, drain, a hanger plate and a deck tap at the back.`,
    vs: [['16 in', 16, 12, 14, 30], ['20 in', 20, 14, 14, 30]], build: cornerBasin }),
  fam({ cat: 'fixtures/bath', title: 'Generic wall soap dispenser', desc: (v) => `Wall soap dispenser with a screwed plate, a cradle ring, a hollow ${v.bw} in bottle with shoulder and neck, and a pump with a spout.`,
    vs: [['pump bottle, 8 oz', 3.5, 4.1, 6.4, 44, { bw: 2.6, bh: 4 }], ['pump bottle, 16 oz', 4.1, 4.7, 7.9, 44, { bw: 3.2, bh: 5.5 }], ['pump bottle, 32 oz', 4.7, 5.3, 9.4, 44, { bw: 3.8, bh: 7 }]], build: soapDisp }),
  fam({ cat: 'fixtures/bath', title: 'Generic glass bathroom shelf', desc: (v) => `Glass shelf ${v.w} in long on two wall brackets with braces and clamp pucks` + (v.rail ? ', with a front rail on two posts.' : '.'),
    vs: [['16 in', 16, 5, 2.6, 48, { rail: false }], ['24 in', 24, 5, 2.6, 48, { rail: false }], ['30 in, front rail', 30, 5, 3.6, 48, { rail: true }]], build: glassShelf }),
  fam({ cat: 'fixtures/bath', title: 'Generic toilet brush and holder', desc: (v) => `Floor toilet brush with a hollow ${v.sq ? 'square' : 'round'} holder, a ring lid, the bristle head inside and a gripped handle.`,
    vs: [['round holder, 14 in', 5.5, 5.5, 14, 0, { sq: false }], ['square holder, 16 in', 5.5, 5.5, 16, 0, { sq: true }]], build: brushSet }),
  fam({ cat: 'fixtures/bath', title: 'Generic oval freestanding soaking tub', desc: (v) => `Freestanding oval tub ${v.w} in long: a hollow shell with rolled rim, sloped floor, drain, an overflow ring and four feet.`,
    vs: [['60 in', 60, 30, 24, 0], ['66 in', 66, 32, 24, 0], ['72 in', 72, 36, 26, 0]], build: ovalTub }),
  fam({ cat: 'fixtures/bath', title: 'Generic straight shower curtain rod with curtain', desc: (v) => `Shower rod ${v.w} in long with two wall cups, rings and a folded curtain panel hanging from them.`,
    vs: [['54 in', 54, 3, 74, 70], ['60 in', 60, 3, 74, 70], ['72 in', 72, 3, 74, 70]], build: showerCurtain }),
  fam({ cat: 'fixtures/bath', title: 'Generic wall-mounted basin tap', desc: (v) => `Wall-mounted basin tap with a rosette and a ${v.reach} in arched spout with an aerator, and two cross handles on escutcheons.`,
    vs: [['6 in spout', 10, 7.2, 3.5, 40, { reach: 6 }], ['8 in spout', 12, 9.2, 3.5, 40, { reach: 8 }], ['10 in spout', 14, 11.2, 3.5, 40, { reach: 10 }]], build: wallTap }),
  fam({ cat: 'fixtures/bath', title: 'Generic linear shower drain', desc: (v) => `Linear shower drain ${v.w} in long with a frame, a channel floor, a round outlet and a slatted grate on side rails.`,
    vs: [['24 in', 24, 3.5, 1.2, 0], ['32 in', 32, 3.5, 1.2, 0], ['48 in', 48, 3.5, 1.2, 0]], build: linDrain }),

  // ---- hardware
  fam({ cat: 'fixtures/hardware', title: 'Generic gallows shelf bracket', desc: (v) => `Shelf bracket ${v.L} in deep: a wall strap with screws, a horizontal arm, a diagonal brace and a scroll ring in the corner.`,
    vs: [['6 in', 1.25, 6, 6, 0, { L: 6 }], ['8 in', 1.25, 8, 8, 0, { L: 8 }], ['10 in', 1.5, 10, 10, 0, { L: 10 }], ['12 in', 1.5, 12, 12, 0, { L: 12 }], ['16 in', 2, 16, 15, 0, { L: 16 }]], build: shelfBracket }),
  fam({ cat: 'fixtures/hardware', title: 'Generic tee hinge', desc: (v) => `Tee hinge ${v.w} in long with a short frame leaf, a tapered strap with screws and a vertical barrel with washers.`,
    vs: [['6 in', 6, 0.55, 2, 36], ['8 in', 8, 0.55, 2.4, 36], ['10 in', 10, 0.55, 2.8, 36], ['14 in', 14, 0.6, 3.4, 36]], build: teeHinge }),
  fam({ cat: 'fixtures/hardware', title: 'Generic ring door knocker', desc: (v) => `Door knocker with a rosette and hinge lug, a ${v.ring} in ring of rolled tube and a strike boss below it.`,
    vs: [['3 in ring', 3.7, 1.4, 5.8, 56, { ring: 3 }], ['4.5 in ring', 4.9, 1.5, 7.4, 56, { ring: 4.5 }]], build: knocker }),
  fam({ cat: 'fixtures/hardware', title: 'Generic casement window stay', desc: (v) => `Window stay ${v.L} in long: a slotted track with end blocks, an arm with a sliding pin, a pivot stud and a thumb knob.`,
    vs: [['8 in', 8, 0.6, 1, 36, { L: 8 }], ['10 in', 10, 0.6, 1, 36, { L: 10 }], ['12 in', 12, 0.6, 1, 36, { L: 12 }]], build: casementStay }),
  fam({ cat: 'fixtures/hardware', title: 'Generic push-bar exit device', desc: (v) => `Exit push bar ${v.w} in wide: a mounting channel with a latch housing and key cylinder, an end cap, two pivot arms and a full-width push pad.`,
    vs: [['30 in', 30, 3.3, 3.5, 36], ['36 in', 36, 3.3, 3.5, 36], ['42 in', 42, 3.3, 3.5, 36]], build: panicBar }),
  fam({ cat: 'fixtures/hardware', title: 'Generic band and pintle gate hinge', desc: (v) => `Gate hinge with a post plate, a pintle arm and pin, a rolled eye, and a ${v.L} in tapered band with screws.`,
    vs: [['12 in band', 12, 1.8, 2.5, 0, { L: 12 }], ['18 in band', 18, 1.8, 2.5, 0, { L: 18 }], ['24 in band', 24, 1.8, 2.5, 0, { L: 24 }]], build: gateHinge }),
  fam({ cat: 'fixtures/hardware', title: 'Generic wide-angle door viewer', desc: 'Door viewer with a domed outer ring, a raised barrel and a glass lens.',
    vs: [['', 1.5, 0.6, 1.5, 60]], build: viewer }),

  // ---- fittings
  fam({ cat: 'fixtures/fittings', title: 'Generic dished ceiling rose', desc: (v) => `Ceiling rose ${v.w} in across: a stepped dished body with two bead rings, eight petals and a centre boss.`,
    vs: [['12 in', 12, 12, 1.5, 94.5], ['16 in', 16, 16, 1.75, 94.25], ['20 in', 20, 20, 2, 94], ['24 in', 24, 24, 2.25, 93.75]], build: ceilRose }),
  fam({ cat: 'fixtures/fittings', title: 'Generic round louvred soffit vent', desc: (v) => `Round soffit vent with a screwed flange, a lip, a rear screen and ${v.ns} slanted louvres cut to the circle.`,
    vs: [['4 in', 5.2, 0.7, 5.2, 90, { ns: 5 }], ['6 in', 7.2, 0.7, 7.2, 88, { ns: 8 }], ['8 in', 9.2, 0.7, 9.2, 86, { ns: 10 }]], build: soffitVent }),
  fam({ cat: 'fixtures/fittings', title: 'Generic doorbell push plate', desc: (v) => `Doorbell push with a ${v.shape === 'round' ? 'round' : 'rounded rectangular'} backplate, a lit ring, a domed push button${v.shape === 'tall' ? ', a name card window' : ''} and two screws.`,
    vs: [['round, 2.4 in', 2.4, 0.8, 2.4, 44, { shape: 'round' }], ['square, 2.5 in', 2.5, 0.8, 2.5, 44, { shape: 'sq' }], ['tall, 1.6 by 4 in', 1.6, 0.8, 4, 44, { shape: 'tall' }]], build: doorbell }),
  fam({ cat: 'fixtures/fittings', title: 'Generic curtain holdback', desc: (v) => `Curtain holdback with a round wall rosette, a ${v.pr} in arm and a flared knob at the end.`,
    vs: [['4 in projection', 2.8, 4, 2.8, 52, { pr: 4 }], ['6 in projection', 2.8, 6, 2.8, 52, { pr: 6 }]], build: tieback }),
  fam({ cat: 'fixtures/fittings', title: 'Generic chair rail moulding length', desc: (v) => `Chair rail ${v.w} in long, ${v.h} in tall: a board with a bead, a lower step and a quarter-round cap.`,
    vs: [['3 ft, 2.5 in tall', 36, 0.9, 2.5, 32, { h: 2.5 }], ['4 ft, 3.5 in tall', 48, 1, 3.5, 32, { h: 3.5 }], ['8 ft, 4.5 in tall', 96, 1.1, 4.5, 32, { h: 4.5 }]], build: chairRail }),
  fam({ cat: 'fixtures/fittings', title: 'Generic ceiling access hatch', desc: (v) => `Ceiling hatch ${v.w} in by ${v.d} in with a frame, a door panel on a piano hinge, a ring pull and two spring catches.`,
    vs: [['22 in by 30 in', 22, 30, 2.4, 93.6], ['24 in by 36 in', 24, 36, 2.4, 93.6], ['30 in by 48 in', 30, 48, 2.4, 93.6]], build: ceilHatch }),
  fam({ cat: 'fixtures/fittings', title: 'Generic louvred dryer vent cap', desc: (v) => `Wall dryer vent with a square plate with screws, a ${v.dia} in duct sleeve, a tapered hood and two louvre flaps.`,
    vs: [['4 in duct', 6.4, 2.4, 6.4, 40, { dia: 4 }], ['5 in duct', 7.4, 2.4, 7.4, 40, { dia: 5 }], ['6 in duct', 8.4, 2.4, 8.4, 40, { dia: 6 }]], build: dryerVent }),
];
