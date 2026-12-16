/* SPDX-License-Identifier: Apache-2.0 */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;
// ------------------------------------------------------------------------------------------ helpers (copied patterns; mm, z up, front -Y)
/** extrude a convex polygon of [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
// ------------------------------------------------------------------------------------------ nature helpers
/** a small deterministic random generator */
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
/** an irregular lump: an ellipsoid whose radius is displaced by smooth noise; flat cut at zmin (a buried base) */
function lump(a, cx, cy, cz, rx, ry, rz, seed = 1, amp = 0.16, nu = 16, nv = 9, zmin = null) {
  const R = rng(seed), ph = [R() * 6, R() * 6, R() * 6, R() * 6], f1 = 2 + m.floor(R() * 2), f2 = 3 + m.floor(R() * 3);
  const P = (u, v) => {
    const sx = m.sin(v) * m.cos(u), sy = m.sin(v) * m.sin(u), sz = m.cos(v);
    const n = m.sin(2.3 * sx + ph[0]) * m.cos(2.1 * sy + ph[1]) * 0.6 + m.sin(3.1 * sz + ph[2]) * 0.35 + m.sin(4.7 * sx + 3.3 * sy + ph[3]) * 0.4, k = 1 + amp * n;
    let z = cz + rz * k * sz; if (zmin !== null && z < zmin) z = zmin;
    return [cx + rx * k * sx, cy + ry * k * sy, z];
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = i / nu * 2 * PI, u1 = (i + 1) / nu * 2 * PI, v0 = j / nv * PI, v1 = (j + 1) / nv * PI;
    const A = P(u0, v0), B = P(u1, v0), C = P(u1, v1), D = P(u0, v1);
    a.t.push([A, B, C], [A, C, D]);
  }
  return a;
}
/** a heightfield solid: top surface z = f(x, y) over [x0,x1] x [y0,y1] on an nx by ny grid, skirt down to zb */
function field(a, x0, x1, y0, y1, nx, ny, f, zb) {
  const X = (i) => x0 + (x1 - x0) * i / nx, Y = (j) => y0 + (y1 - y0) * j / ny, Pt = (i, j) => [X(i), Y(j), m.max(zb + 1, f(X(i), Y(j)))];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const A = Pt(i, j), B = Pt(i + 1, j), C = Pt(i + 1, j + 1), D = Pt(i, j + 1); a.t.push([A, B, C], [A, C, D]); }
  for (let i = 0; i < nx; i++) { for (const j of [0, ny]) { const A = Pt(i, j), B = Pt(i + 1, j); a.t.push([A, B, [B[0], B[1], zb]], [A, [B[0], B[1], zb], [A[0], A[1], zb]]); } }
  for (let j = 0; j < ny; j++) { for (const i of [0, nx]) { const A = Pt(i, j), B = Pt(i, j + 1); a.t.push([A, B, [B[0], B[1], zb]], [A, [B[0], B[1], zb], [A[0], A[1], zb]]); } }
  a.t.push([[x0, y0, zb], [x1, y0, zb], [x1, y1, zb]], [[x0, y0, zb], [x1, y1, zb], [x0, y1, zb]]);
  return a;
}
/** an irregular outline polygon (for plan) around (cx, cy) with radii rx, ry and noise */
function blobPoly(cx, cy, rx, ry, seed = 1, n = 20, amp = 0.12) { const R = rng(seed), ph = [R() * 6, R() * 6]; return Array.from({ length: n }, (_, i) => { const u = i / n * 2 * PI, k = 1 + amp * (m.sin(3 * u + ph[0]) * 0.6 + m.sin(5 * u + ph[1]) * 0.4); return [cx + rx * k * m.cos(u), cy + ry * k * m.sin(u)]; }); }

/** a tapering trunk with a root flare and bark rings: base radius r0, top radius r1 */
function trunk(a, x, y, z0, z1, r0, r1, lean = [0, 0], seg = 12) {
  a.tube([[x, y, z0], [x, y, z0 + (z1 - z0) * 0.08], [x + lean[0] * 0.4, y + lean[1] * 0.4, z0 + (z1 - z0) * 0.5], [x + lean[0], y + lean[1], z1]], [r0 * 1.5, r0, (r0 + r1) / 2, r1], seg);
}
function quad(a, s) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, by = YF + D * s.by, ry = D * s.bl, rx = W * s.bw, rz = H * s.bh * 1.12, bz = Z0 + H * s.leg + rz * 0.92;
  const hl = D * s.hl, hw = W * s.hw, hh = H * s.hh, hy = YF + m.max(D * s.hy, hl * (0.9 + s.snout) + hw * 0.3 + 4), hz = Z0 + H * s.hz, ex = (k) => m.min(hw * k, W * 0.47);
  // legs: front pair under the chest, rear pair under the haunch with a bent hock
  const lr = W * s.lr * 1.7, lx = W * s.lx, fy = by - ry * 0.55, ryy = by + ry * 0.58;
  for (const sx of [-1, 1]) {
    const x = cx + sx * lx;
    a.tube([[x, fy, bz - rz * 0.2], [x, fy + D * 0.005, Z0 + H * s.leg * 0.5], [x, fy - D * 0.004, Z0 + H * 0.05], [x, fy - D * 0.004, Z0 + 3]], [lr * 1.5, lr * 1.1, lr * 0.8, lr * 0.9], 8);
    a.tube([[x, ryy, bz - rz * 0.1], [x, ryy - D * 0.025, Z0 + H * s.leg * 0.55], [x, ryy + D * 0.025, Z0 + H * s.leg * 0.28], [x, ryy + D * 0.02, Z0 + H * 0.05], [x, ryy + D * 0.02, Z0 + 3]], [lr * 1.7, lr * 1.1, lr * 0.8, lr * 0.75, lr * 0.85], 8);
    a.box(x - lr * (s.bigfoot ? 1.5 : 1), fy - D * 0.004 - lr * (s.bigfoot ? 2.4 : 1.6), Z0, x + lr * (s.bigfoot ? 1.5 : 1), fy - D * 0.004 + lr * 1.2, Z0 + H * 0.025); a.box(x - lr * (s.bigfoot ? 1.5 : 1), ryy + D * 0.02 - lr * 1.4, Z0, x + lr * (s.bigfoot ? 1.5 : 1), ryy + D * 0.02 + lr * (s.bigfoot ? 2.2 : 1.6), Z0 + H * 0.025);
    a.circ(x, fy, lr, 'EQUIP-DETAIL'); a.circ(x, ryy, lr, 'EQUIP-DETAIL');
  }
  // body, chest and haunch
  a.ell(cx, by, bz, rx, ry, rz, 16, 9);
  a.ell(cx, by - ry * 0.55, bz + rz * 0.06, rx * 0.98, ry * 0.5, rz * 1.02, 12, 8);
  a.ell(cx, by + ry * 0.6, bz + rz * 0.05, rx * 1.02, ry * 0.45, rz * 1.0, 12, 8);
  if (s.hump) a.ell(cx, by - ry * 0.4, bz + rz * 0.85, rx * 0.8, ry * 0.4, rz * 0.5, 10, 6);
  if (s.udder) a.ell(cx, by + ry * 0.55, bz - rz * 0.95, rx * 0.4, ry * 0.22, rz * 0.4, 8, 5);
  if (s.wool) for (let k = 0; k < 5; k++) for (const [ox, oz, q] of [[0, 0.55, 0.55], [-0.55, 0.25, 0.5], [0.55, 0.25, 0.5]]) a.ell(cx + ox * rx, by + (k - 2) * ry * 0.34, bz + rz * oz, rx * q, ry * 0.2, rz * q * 0.95, 8, 5);
  // neck and head
  a.tube([[cx, by - ry * 0.75, bz + rz * 0.35], [cx, (by - ry * 0.75 + hy) / 2, (bz + rz * 0.35 + hz) / 2 + hh * 0.2], [cx, hy + hl * 0.5, hz - hh * 0.1]], [W * s.neck, W * s.neck * 0.85, W * s.neck * 0.62], 10);
  a.ell(cx, hy, hz, hw, hl, hh, 12, 8);
  if (s.snout) a.ell(cx, hy - hl * 0.8, hz - hh * 0.25, hw * 0.72, hl * s.snout, hh * 0.62, 10, 6);
  a.ell(cx, hy - hl * (0.8 + s.snout * 1.0) * (s.snout ? 1 : 0.3), hz - hh * 0.2, hw * 0.28, hw * 0.2, hh * 0.22, 6, 4);   // nose
  for (const sx of [-1, 1]) { a.ell(cx + sx * hw * 0.78, hy - hl * 0.28, hz + hh * 0.35, hw * 0.12, hl * 0.12, hh * 0.15, 6, 4); }   // eyes
  for (const sx of [-1, 1]) {
    if (s.ear === 'pt') a.cone(cx + sx * hw * 0.65, hy + hl * 0.35, hz + hh * 0.75, hz + hh * 1.75, hw * 0.3, hw * 0.05, 6);
    else if (s.ear === 'long') a.tube([[cx + sx * hw * 0.55, hy + hl * 0.5, hz + hh * 0.8], [cx + sx * ex(1.9), hy + hl * 0.6, hz + hh * 1.3], [cx + sx * ex(2.7), hy + hl * 0.8, hz + hh * 1.05]], [hw * 0.34, hw * 0.3, hw * 0.1], 6);
    else if (s.ear === 'flop') a.tube([[cx + sx * hw * 0.7, hy + hl * 0.4, hz + hh * 0.7], [cx + sx * hw * 1.2, hy + hl * 0.5, hz + hh * 0.2], [cx + sx * hw * 1.3, hy + hl * 0.55, hz - hh * 0.5]], [hw * 0.3, hw * 0.35, hw * 0.12], 6);
    if (s.horns) a.tube([[cx + sx * hw * 0.7, hy + hl * 0.4, hz + hh * 0.8], [cx + sx * ex(1.7), hy + hl * 0.4, hz + hh * 1.3], [cx + sx * ex(1.9), hy + hl * 0.4, hz + hh * 2.1]], [hw * 0.18, hw * 0.13, hw * 0.04], 6);
    if (s.antlers) { const ah = H * 0.26; a.tube([[cx + sx * hw * 0.5, hy + hl * 0.4, hz + hh * 0.9], [cx + sx * W * 0.2, hy + hl * 0.1, hz + hh + ah * 0.5], [cx + sx * W * 0.28, hy - hl * 0.2, hz + hh + ah]], [hw * 0.14, hw * 0.11, hw * 0.05], 6); for (let k = 1; k <= 3; k++) { const f = k / 4; a.tube([[cx + sx * (hw * 0.5 + (W * 0.28 - hw * 0.5) * f), hy + hl * 0.4 - hl * 0.6 * f, hz + hh * 0.9 + (ah + hh * 0.1) * f], [cx + sx * (hw * 0.5 + (W * 0.28 - hw * 0.5) * f) + sx * W * 0.04, hy + hl * 0.4 - hl * 0.6 * f - hl * 0.4, hz + hh * 0.9 + (ah + hh * 0.1) * f + ah * 0.28]], [hw * 0.07, hw * 0.025], 5); } }
  }
  if (s.mane) for (let i = 0; i < 9; i++) { const f = i / 8, y = hy + hl * 0.8 + (by - ry * 0.6 - hy - hl * 0.8) * f, z = hz + hh * 0.5 + (bz + rz * 0.95 - hz - hh * 0.5) * f; a.box(cx - W * 0.015, y - D * 0.012, z - H * 0.03, cx + W * 0.015, y + D * 0.012, z + H * 0.05); }
  // tail
  const ty = by + ry * 0.98, tz = bz + rz * 0.3;
  if (s.tail === 'long') a.tube([[cx, ty - D * 0.01, tz], [cx, ty + D * 0.03, tz - H * 0.08], [cx, YB - D * 0.01, tz - H * 0.32]], [W * 0.03, W * 0.05, W * 0.035], 6);
  else if (s.tail === 'bushy') a.tube([[cx, ty - D * 0.01, tz], [cx, ty + D * 0.04, tz - H * 0.02], [cx, YB - D * 0.01, tz - H * 0.18]], [W * 0.05, W * 0.11, W * 0.07], 8);
  else if (s.tail === 'curl') a.tube([[cx, ty - D * 0.01, tz], [cx, ty + D * 0.03, tz + H * 0.1], [cx, ty + D * 0.05, tz + H * 0.03]], [W * 0.04, W * 0.03, W * 0.02], 6);
  else if (s.tail === 'short') a.tube([[cx, ty - D * 0.01, tz], [cx, YB - D * 0.015, tz - H * 0.07]], [W * 0.05, W * 0.035], 6);
  a.ellp(cx, by, rx, ry); a.ellp(cx, hy, hw, hl, 'EQUIP-DETAIL'); a.line(cx, hy + hl, cx, by - ry, 'EQUIP-DETAIL'); a.line(cx, ty, cx, YB - 2, 'EQUIP-DETAIL');
  a.log('Added the body with chest and haunch masses, four jointed legs with feet, the neck, the head with snout, eyes and ears' + (s.antlers ? ', branched antlers' : '') + (s.horns ? ', horns' : '') + (s.mane ? ', a mane' : '') + (s.udder ? ', an udder' : '') + (s.wool ? ', a wool coat' : '') + ' and a tail (plan and 3D).');
}
const base = { leg: 0.5, by: 0.52, bl: 0.28, bw: 0.4, bh: 0.2, hy: 0.09, hz: 0.88, hl: 0.08, hw: 0.2, hh: 0.075, snout: 0.8, neck: 0.15, lx: 0.26, lr: 0.05, ear: 'pt', tail: 'short' };
function bird(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, s = v.s, by = YF + D * s.by, bz = Z0 + H * s.leg + H * s.bh, rx = W * 0.4, ry = D * s.bl, rz = H * s.bh;
  const hr = H * s.hr, hy = YF + m.max(D * s.hy, hr * 2.2 + H * s.beak + 2), hz = Z0 + H * s.hz;
  a.ell(cx, by, bz, rx, ry, rz, 14, 8); a.ell(cx, by - ry * 0.6, bz + rz * 0.1, rx * 0.95, ry * 0.5, rz * 1.0, 10, 7);
  for (const sx of [-1, 1]) a.ell(cx + sx * rx * 0.78, by + ry * 0.1, bz + rz * 0.1, rx * 0.28, ry * 0.7, rz * 0.7, 8, 5);   // folded wings
  prismX(a, [[by + ry * 0.7, bz + rz * 0.3], [YB - 2, bz - rz * 0.5], [YB - 2, bz - rz * 0.8], [by + ry * 0.7, bz - rz * 0.3]], cx - W * 0.1, cx + W * 0.1);   // tail
  a.tube([[cx, by - ry * 0.7, bz + rz * 0.4], [cx, (by - ry * 0.7 + hy) / 2, (bz + hz) / 2 + (s.neck > 0.3 ? H * 0.04 : 0)], [cx, hy + hr * 0.6, hz - hr * 0.3]], [W * s.nr, W * s.nr * 0.75, W * s.nr * 0.6], 8);
  a.ell(cx, hy, hz, W * 0.17, hr * 1.1, hr, 10, 7);
  a.cone(cx, hy, hz, hz + 0.01, 1, 1, 3);
  a.tube([[cx, hy - hr, hz - hr * 0.1], [cx, hy - hr - H * s.beak, hz - hr * 0.3]], [hr * 0.55, hr * 0.12], 6);
  for (const sx of [-1, 1]) a.ell(cx + sx * W * 0.14, hy - hr * 0.3, hz + hr * 0.2, W * 0.025, hr * 0.2, hr * 0.2, 5, 4);
  for (const sx of [-1, 1]) { const x = cx + sx * W * 0.14, ly = by + ry * 0.1; a.tube([[x, ly, bz - rz * 0.6], [x, ly + 4, Z0 + H * s.leg * 0.5], [x, ly - 2, Z0 + 3]], [W * 0.035, W * 0.022, W * 0.02], 6); for (const f of [-1, 0, 1]) a.tube([[x, ly - 2, Z0 + 3], [x + f * W * 0.07, ly - W * 0.18, Z0 + 1.5]], [W * 0.012, W * 0.008], 4); }
  a.ellp(cx, by, rx, ry); a.ellp(cx, hy, W * 0.17, hr * 1.1, 'EQUIP-DETAIL'); a.line(cx, hy - hr, cx, hy - hr - H * s.beak, 'EQUIP-DETAIL'); a.poly([[cx - W * 0.1, by + ry * 0.7], [cx + W * 0.1, by + ry * 0.7], [cx, YB - 2]], 'EQUIP-DETAIL');
  a.log('Added the body with breast, folded wings and a tail, the neck, head with beak and eyes, and two legs with toes (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ round 7 helpers
/** a convex polygon of n points around (x, y), counter-clockwise, optional radius jitter */
const ngon = (x, y, rx, ry, n, rot = 0, R = null, j = 0) => Array.from({ length: n }, (_, i) => { const t = rot + i / n * 2 * PI, k = 1 + (R ? (R() - 0.5) * j : 0); return [x + m.cos(t) * rx * k, y + m.sin(t) * ry * k]; });
/** a closed solid made of stacked convex polygons (all CCW with the same point count): levels = [{ poly, z }] bottom to top */
function lofts(a, lv, capBottom = true) {
  const n = lv[0].poly.length;
  for (let k = 0; k < lv.length - 1; k++) {
    const p = lv[k].poly, q = lv[k + 1].poly, z0 = lv[k].z, z1 = lv[k + 1].z;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; a.t.push([[p[i][0], p[i][1], z0], [p[j][0], p[j][1], z0], [q[j][0], q[j][1], z1]], [[p[i][0], p[i][1], z0], [q[j][0], q[j][1], z1], [q[i][0], q[i][1], z1]]); }
  }
  const top = lv[lv.length - 1], bot = lv[0];
  for (let i = 1; i < n - 1; i++) { a.t.push([[top.poly[0][0], top.poly[0][1], top.z], [top.poly[i][0], top.poly[i][1], top.z], [top.poly[i + 1][0], top.poly[i + 1][1], top.z]]); if (capBottom) a.t.push([[bot.poly[0][0], bot.poly[0][1], bot.z], [bot.poly[i + 1][0], bot.poly[i + 1][1], bot.z], [bot.poly[i][0], bot.poly[i][1], bot.z]]); }
  return a;
}
/** a closed ring in the Y-Z plane at x (for wheels and hoops) as a tube */
function ringYZ(a, x, y, z, r, t, n = 20) { const pts = Array.from({ length: n + 1 }, (_, i) => [x, y + m.cos(i / n * 2 * PI) * r, z + m.sin(i / n * 2 * PI) * r]); a.tube(pts, pts.map(() => t), 5); }
/** a closed ring in the X-Z plane at y */
function ringXZ(a, x, y, z, r, t, n = 16) { const pts = Array.from({ length: n + 1 }, (_, i) => [x + m.cos(i / n * 2 * PI) * r, y, z + m.sin(i / n * 2 * PI) * r]); a.tube(pts, pts.map(() => t), 5); }
/** a curved tube from a to b bowing up by lift */
function arcTube(a, p, q, lift, rads, seg = 5, n = 4) { const pts = Array.from({ length: n + 1 }, (_, i) => { const f = i / n; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f + lift * 4 * f * (1 - f)]; }); a.tube(pts, rads.length === n + 1 ? rads : pts.map((_, i) => rads[0] + (rads[rads.length - 1] - rads[0]) * i / n), seg); }
/** a round basin: solid wall, water disc inside a raised coping of studs */
function roundBasin(a, cx, cy, z0, r, h, water = 0.82) {
  a.cyl(cx, cy, z0, z0 + h, r, 32); a.cyl(cx, cy, z0 + h, z0 + h + 4, r * water, 28);
  const ns = 24; for (let k = 0; k < ns; k++) { const th = k / ns * 2 * PI; a.box(cx + m.cos(th) * r * 0.93 - 7, cy + m.sin(th) * r * 0.93 - 7, z0 + h, cx + m.cos(th) * r * 0.93 + 7, cy + m.sin(th) * r * 0.93 + 7, z0 + h + 14); }
}
/** a rectangular basin / trough: solid body, four rim boxes, water box inset */
function boxBasin(a, x0, y0, x1, y1, z0, h, rim = 28, wall = 28) {
  a.box(x0, y0, z0, x1, y1, z0 + h); a.box(x0, y0, z0 + h, x1, y0 + wall, z0 + h + rim * 0.5); a.box(x0, y1 - wall, z0 + h, x1, y1, z0 + h + rim * 0.5); a.box(x0, y0, z0 + h, x0 + wall, y1, z0 + h + rim * 0.5); a.box(x1 - wall, y0, z0 + h, x1, y1, z0 + h + rim * 0.5);
  a.box(x0 + wall, y0 + wall, z0 + h, x1 - wall, y1 - wall, z0 + h + rim * 0.3);
}
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}

// ------------------------------------------------------------------------------------------ round 8 helpers
/** a horizontal ring in the X-Y plane at height z */
function ringXY(a, x, y, z, r, t, n = 18, seg = 5) { const pts = Array.from({ length: n + 1 }, (_, i) => [x + m.cos(i / n * 2 * PI) * r, y + m.sin(i / n * 2 * PI) * r, z]); a.tube(pts, pts.map(() => t), seg); }
/** a flat two-sided leaf ribbon from base b heading ang (radians, plan), length len, half-width wid, rising lift then drooping by droop */
function leaf(a, b, ang, len, wid, lift, droop, n = 6, rib = true) {
  const dx = m.cos(ang), dy = m.sin(ang), px = -dy, py = dx, P = [], C = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, w = wid * m.sin(PI * (0.14 + 0.86 * f)), cxp = b[0] + dx * len * f, cyp = b[1] + dy * len * f, z = b[2] + lift * m.sin(f * PI * 0.5) - droop * f * f;
    P.push([[cxp + px * w, cyp + py * w, z], [cxp - px * w, cyp - py * w, z]]); C.push([cxp, cyp, z]);
  }
  for (let i = 0; i < n; i++) { const [l0, r0] = P[i], [l1, r1] = P[i + 1]; a.t.push([l0, r0, r1], [l0, r1, l1], [l0, r1, r0], [l0, l1, r1]); }
  if (rib) a.tube(C, C.map((_, i) => wid * 0.07 * (1 - i / (n + 1)) + 0.6), 4);
}
/** a spray of thin spikes (cones) from a hub: n spikes, length L, spreading from the vertical by spread (0 = up) */
function spikes(a, x, y, z, n, L, r, spread, R, seg = 4) { for (let i = 0; i < n; i++) { const th = i / n * 2 * PI + R() * 0.6, sp = spread * (0.6 + R() * 0.7), l = L * (0.75 + R() * 0.5); a.tube([[x, y, z], [x + m.sin(sp) * m.cos(th) * l, y + m.sin(sp) * m.sin(th) * l, z + m.cos(sp) * l]], [r, 0.4], seg); } }
/** a tuft of grass blades (thin cones) */
function tuft(a, x, y, z, n, L, r, R) { for (let i = 0; i < n; i++) { const th = R() * 6.28, sp = 0.15 + R() * 0.45, l = L * (0.6 + R() * 0.6); a.tube([[x + m.cos(th) * r * 1.5, y + m.sin(th) * r * 1.5, z], [x + m.cos(th) * (r * 1.5 + m.sin(sp) * l), y + m.sin(th) * (r * 1.5 + m.sin(sp) * l), z + m.cos(sp) * l]], [r, 0.4], 3); } }

// ------------------------------------------------------------------------------------------ rocks
/** A sea stack: one or two tall rock pillars of banded layers rising from a wave-cut rock platform; the arch kind has a bridge of rock between two pillars. */
function seaStack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed);
  const stacks = v.arch ? [[cx - W * 0.27, 0.9, W * 0.14], [cx + W * 0.25, 1, W * 0.14]] : [[cx, 1, W * 0.27]];
  const k = [1, 0.82, 0.9, 0.72, 0.8, 0.64, 0.7, 0.55, 0.46], n = k.length;
  for (const [sx, hk, rw] of stacks) {
    const lv = k.map((kk, i) => ({ z: Z0 + H * 0.07 + H * 0.9 * hk * (i / (n - 1)), poly: ngon(sx + (i / n) * rw * 0.18 * (R() - 0.4), cy, rw * kk, rw * kk * (D / W) * 0.95, 9, 0.3, rng(v.seed * 7 + i + (sx > cx ? 50 : 0)), 0.16) }));
    lofts(a, lv);
    for (let i = 1; i < n; i += 2) { a.poly(lv[i].poly, 'EQUIP-DETAIL'); }
    a.ell(sx + rw * 0.05, cy, lv[n - 1].z + 3, rw * 0.4, rw * 0.35, H * 0.02, 8, 4);
    a.poly(lv[0].poly, 'EQUIP');
  }
  if (v.arch) lump(a, cx - W * 0.01, cy, Z0 + H * 0.8, W * 0.38, D * 0.17, H * 0.1, v.seed + 2, 0.1, 18, 7, Z0 + H * 0.68);
  lump(a, cx, cy, Z0 + H * 0.045, W * 0.49, D * 0.48, H * 0.06, v.seed + 5, 0.12, 20, 6, Z0);
  for (let i = 0; i < v.rubble; i++) { const th = i / v.rubble * 6.28 + R(), rr = 0.36 + R() * 0.1, s = 0.03 + R() * 0.035; lump(a, cx + m.cos(th) * W * rr, cy + m.sin(th) * D * rr * 0.9, Z0 + H * s * 0.9, W * s, W * s * 0.9, H * s * 0.8, v.seed + i + 9, 0.25, 9, 5, Z0); }
  a.poly(blobPoly(cx, cy, W * 0.49, D * 0.48, v.seed, 24, 0.1), 'EQUIP-DETAIL');
  a.log('Added ' + (v.arch ? 'two banded rock pillars joined by a bridge of rock' : 'a tall pillar of ' + (n - 1) + ' banded, stepped rock layers') + ', a seabird guano cap, a wave-cut rock platform and ' + v.rubble + ' fallen blocks at the foot (plan and 3D).');
}
const seaStacks = fam({ cat: 'nature/rocks', title: 'Generic coastal sea stack', desc: (v) => `Sea stack, ${v.hf} ft high: ${v.arch ? 'two banded rock pillars joined by a rock bridge' : 'a tall banded rock pillar with stepped layers'}, standing on a wave-cut platform with fallen blocks at the foot.`, build: seaStack, vs: [
  ['8 ft pillar', 60, 44, 96, 0, { seed: 1, rubble: 5, hf: 8 }], ['15 ft pillar', 96, 70, 180, 0, { seed: 2, rubble: 7, hf: 15 }], ['25 ft pillar', 140, 100, 300, 0, { seed: 3, rubble: 8, hf: 25 }], ['40 ft pillar', 200, 140, 480, 0, { seed: 4, rubble: 9, hf: 40 }],
  ['12 ft double stack with arch', 180, 70, 144, 0, { seed: 5, rubble: 7, hf: 12, arch: 1 }], ['20 ft double stack with arch', 280, 100, 240, 0, { seed: 6, rubble: 9, hf: 20, arch: 1 }] ] });

/** A granite tor: weathered rounded blocks stacked in horizontal layers on a heath mound, with joints between the blocks. */
function tor(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), nl = v.layers;
  lump(a, cx, cy, Z0 + H * 0.05, W * 0.49, D * 0.49, H * 0.1, v.seed, 0.1, 18, 6, Z0);
  let z = Z0 + H * 0.05; const th = H * 0.9 / nl;
  for (let i = 0; i < nl; i++) {
    const f = i / nl, bw = W * (0.34 - f * 0.1) * (0.9 + R() * 0.2), nb = i < 2 ? 2 : 1;
    for (let b = 0; b < nb; b++) {
      const ox = nb > 1 ? (b - 0.5) * bw * 0.95 : (R() - 0.5) * W * 0.12, oy = (R() - 0.5) * D * 0.1;
      lump(a, cx + ox, cy + oy, z + th * 0.5, bw * (nb > 1 ? 0.52 : 1), D * (0.3 - f * 0.08), th * 0.56, v.seed + i * 4 + b, 0.1, 14, 7, z - 2);
      a.poly(blobPoly(cx + ox, cy + oy, bw * (nb > 1 ? 0.52 : 1), D * (0.3 - f * 0.08), v.seed + i * 4 + b, 14, 0.08), i === 0 ? 'EQUIP' : 'EQUIP-DETAIL');
    }
    z += th * 0.86;
  }
  for (let i = 0; i < v.rubble; i++) { const ph = i * 2.2 + R(), s = 0.04 + R() * 0.04; lump(a, cx + m.cos(ph) * W * 0.4, cy + m.sin(ph) * D * 0.4, Z0 + H * s * 0.5, W * s, W * s * 0.9, H * s, v.seed + 30 + i, 0.2, 9, 5, Z0); }
  a.log('Added ' + nl + ' layers of rounded weathered granite blocks with joints, a heath mound base and ' + v.rubble + ' loose boulders (plan and 3D).');
}
const tors = fam({ cat: 'nature/rocks', title: 'Generic granite tor', desc: (v) => `Granite tor, ${v.hf} ft high: ${v.layers} stacked layers of rounded, jointed blocks on a low heath mound with loose boulders around the foot.`, build: tor, vs: [
  ['6 ft, 3 layers', 72, 50, 72, 0, { seed: 1, layers: 3, rubble: 4, hf: 6 }], ['9 ft, 4 layers', 100, 70, 108, 0, { seed: 2, layers: 4, rubble: 5, hf: 9 }], ['13 ft, 5 layers', 130, 90, 156, 0, { seed: 3, layers: 5, rubble: 6, hf: 13 }],
  ['18 ft, 6 layers', 170, 110, 216, 0, { seed: 4, layers: 6, rubble: 7, hf: 18 }], ['25 ft, 7 layers', 220, 150, 300, 0, { seed: 5, layers: 7, rubble: 8, hf: 25 }], ['4 ft, 2 layers', 56, 40, 48, 0, { seed: 6, layers: 2, rubble: 3, hf: 4 }] ] });

/** Limestone pavement: a flat slab cut into blocks (clints) by deep fissures (grykes), with fern tufts in the cracks and an erratic boulder. */
function pavement(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), nx = v.nx, ny = v.ny, g = m.min(W / nx, D / ny) * 0.09;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x0 = X0 + W * i / nx + g, x1 = X0 + W * (i + 1) / nx - g, y0 = YF + D * j / ny + g, y1 = YF + D * (j + 1) / ny - g, h = Z0 + H * (0.55 + R() * 0.25);
    const ch = m.min(x1 - x0, y1 - y0) * 0.14, ph = [[x0 + ch, y0], [x1 - ch * 0.5, y0 + ch * 0.3], [x1, y1 - ch], [x1 - ch, y1], [x0 + ch * 0.4, y1], [x0, y0 + ch]];
    lofts(a, [{ z: Z0 + H * 0.2, poly: ph }, { z: h - H * 0.04, poly: ph }, { z: h, poly: ph.map(([x, y]) => [cx + (x - cx) * 0.99, cy + (y - cy) * 0.99]) }]);
    a.poly(ph, 'EQUIP-DETAIL');
  }
  for (let i = 0; i < v.ferns; i++) { const gx = X0 + W * (1 + m.floor(R() * (nx - 1))) / nx, y = YF + D * R(); tuft(a, gx, y, Z0 + H * 0.25, 6, H * 0.4, 3, R); }
  lump(a, X0 + W * 0.7, YF + D * 0.35, Z0 + H * 0.9, W * 0.1, D * 0.13, H * 0.22, v.seed + 4, 0.18, 12, 6, Z0 + H * 0.58);
  a.rect(X0, YF, X1, YB, 'EQUIP');
  a.log('Added ' + nx * ny + ' separate limestone blocks with chamfered edges, the fissures between them, ' + v.ferns + ' fern tufts in the cracks and one erratic boulder (plan and 3D).');
}
const pavements = fam({ cat: 'nature/rocks', title: 'Generic limestone pavement', desc: (v) => `Limestone pavement, ${v.sf}: ${v.nx * v.ny} separate flat-topped blocks divided by deep fissures, fern tufts in the cracks and one erratic boulder.`, build: pavement, vs: [
  ['6 by 4 ft', 72, 48, 14, 0, { seed: 1, nx: 5, ny: 4, ferns: 6, sf: '6 by 4 ft' }], ['8 by 6 ft', 96, 72, 16, 0, { seed: 2, nx: 6, ny: 5, ferns: 8, sf: '8 by 6 ft' }], ['10 by 8 ft', 120, 96, 18, 0, { seed: 3, nx: 7, ny: 6, ferns: 10, sf: '10 by 8 ft' }],
  ['14 by 10 ft', 168, 120, 20, 0, { seed: 4, nx: 9, ny: 7, ferns: 12, sf: '14 by 10 ft' }], ['12 by 12 ft', 144, 144, 18, 0, { seed: 5, nx: 8, ny: 8, ferns: 12, sf: '12 by 12 ft' }] ] });

/** A cave mouth in a rock face: wedge-block arch over a dark passage with a sloping floor, stalactites and stalagmites, rock masses either side. */
function caveMouth(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), ri = W * v.open, ro = ri + W * 0.1, zs = Z0 + H * 0.28, n = 9, dd = D * 0.6;
  const P = (t, r) => [cx + m.cos(t) * r, zs + m.sin(t) * r * 1.05];
  for (let k = 0; k < n; k++) { const t0 = PI * k / n, t1 = PI * (k + 1) / n; prismY(a, [P(t0, ri), P(t1, ri), P(t1, ro * (0.97 + R() * 0.08)), P(t0, ro * (0.97 + R() * 0.08))], YF, YF + dd * (0.9 + R() * 0.15)); }
  for (const s of [-1, 1]) { const xm = cx + s * (ri + (W * 0.5 - ri) * 0.5); for (let j = 0; j < 3; j++) lump(a, xm, cy + (j - 1) * D * 0.08, Z0 + H * (0.14 + j * 0.13), (W * 0.5 - ri) * 0.55, D * 0.42, H * 0.22, v.seed + j * 3 + (s > 0 ? 8 : 0), 0.14, 12, 6, Z0); }
  lump(a, cx, cy, Z0 + H * 0.62, W * 0.48, D * 0.47, H * 0.38, v.seed + 20, 0.1, 18, 7, zs + ri * 0.95);
  a.box(cx - ri * 1.02, YF + dd * 0.95, Z0, cx + ri * 1.02, YB - 2, zs + ri * 1.03);
  a.box(cx - ri, YF, Z0, cx + ri, YF + dd, Z0 + H * 0.025);
  for (let i = 0; i < v.stal; i++) { const x = cx + (R() - 0.5) * ri * 1.5, y = YF + dd * (0.1 + R() * 0.8), l = H * (0.04 + R() * 0.06); const zt = zs + m.sqrt(m.max(0, ri * ri - (x - cx) * (x - cx))) * 1.0 - 4; a.cone(x, y, zt - l, zt, 0.6, l * 0.22, 5); if (R() > 0.4) a.cone(x + 3, y + 4, Z0 + H * 0.025, Z0 + H * 0.025 + l * 0.7, l * 0.2, 0.6, 5); }
  for (let i = 0; i < 4; i++) lump(a, cx + (R() - 0.5) * ri * 1.6, YF + dd * (0.1 + R() * 0.2), Z0 + H * 0.035, W * 0.03, W * 0.03, H * 0.025, v.seed + i, 0.2, 8, 4, Z0);
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(cx - ri, YF, cx + ri, YF + dd, 'EQUIP-DETAIL'); a.arc(cx, YF, ri, 0, 180, 'EQUIP-DETAIL');
  a.log('Added the arch of ' + n + ' wedge blocks over a dark passage with a floor, rock masses either side and above, ' + v.stal + ' stalactites with matching stalagmites and fallen stones (plan and 3D).');
}
const caves = fam({ cat: 'nature/rocks', title: 'Generic cave mouth in a rock face', desc: (v) => `Cave mouth, ${v.of} ft opening: an arch of wedge blocks over a dark passage with a floor, rock masses beside and above, and ${v.stal} stalactites with stalagmites.`, build: caveMouth, vs: [
  ['3 ft opening, small', 96, 60, 84, 0, { seed: 1, open: 0.15, stal: 4, of: 3 }], ['5 ft opening', 120, 72, 108, 0, { seed: 2, open: 0.16, stal: 6, of: 5 }], ['7 ft opening', 160, 90, 144, 0, { seed: 3, open: 0.18, stal: 8, of: 7 }],
  ['10 ft opening', 220, 120, 192, 0, { seed: 4, open: 0.18, stal: 10, of: 10 }], ['14 ft opening, wide', 300, 150, 240, 0, { seed: 5, open: 0.2, stal: 12, of: 14 }] ] });

/** A river cobble bank: a sloping gravel bed strewn with rounded cobbles and a few larger boulders. */
function cobbleBank(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), slope = (x, y) => Z0 + H * 0.12 + H * 0.2 * ((y - YF) / D) * (0.8 + 0.2 * m.sin((x - X0) / W * 7));
  field(a, X0, X1, YF, YB, 14, 10, slope, Z0);
  for (let i = 0; i < v.n; i++) {
    const x = X0 + W * (0.05 + R() * 0.9), y = YF + D * (0.05 + R() * 0.9), big = R() > 0.88, s = (big ? 0.075 : 0.028) + R() * (big ? 0.03 : 0.025), rz = s * H * 2.2 * 0.7;
    lump(a, x, y, slope(x, y) + rz * 0.35, W * s * 0.9, W * s * 0.7, rz, v.seed + i, 0.1, 8, 5, slope(x, y) - 2); if (big || i % 5 === 0) a.poly(blobPoly(x, y, W * s * 0.9, W * s * 0.7, i, 8, 0.08), 'EQUIP-DETAIL');
  }
  for (let i = 0; i < v.sand; i++) { const x = X0 + W * (0.1 + R() * 0.8), y = YF + D * (0.05 + R() * 0.3); a.ell(x, y, slope(x, y) + 1, W * 0.05, D * 0.03, 2, 8, 3); }
  a.rect(X0, YF, X1, YB, 'EQUIP');
  a.log('Added the sloping gravel bed and ' + v.n + ' rounded cobbles of mixed size with larger boulders among them (plan and 3D).');
}
const cobbles = fam({ cat: 'nature/rocks', title: 'Generic river cobble bank', desc: (v) => `River cobble bank, ${v.sf}: a sloping gravel bed covered with ${v.n} rounded cobbles and a few larger boulders.`, build: cobbleBank, vs: [
  ['4 by 3 ft', 48, 36, 10, 0, { seed: 1, n: 40, sand: 2, sf: '4 by 3 ft' }], ['6 by 4 ft', 72, 48, 12, 0, { seed: 2, n: 60, sand: 3, sf: '6 by 4 ft' }], ['8 by 5 ft', 96, 60, 14, 0, { seed: 3, n: 80, sand: 3, sf: '8 by 5 ft' }],
  ['12 by 6 ft', 144, 72, 16, 0, { seed: 4, n: 110, sand: 4, sf: '12 by 6 ft' }], ['16 by 8 ft', 192, 96, 18, 0, { seed: 5, n: 150, sand: 5, sf: '16 by 8 ft' }] ] });

// ------------------------------------------------------------------------------------------ trees
/** A gnarled olive: one or two twisted trunks with root flare, forked limbs, a wide silvery crown of flattened leaf masses and small fruit. */
function olive(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), tr = v.trunks, r = W * 0.07 * (tr > 1 ? 0.75 : 1);
  lump(a, cx, cy, Z0 + 4, W * 0.3, D * 0.3, 8, v.seed, 0.2, 12, 4, Z0);
  const tops = [];
  for (let t = 0; t < tr; t++) {
    const th = t / tr * 6.28 + 0.5, bx = cx + m.cos(th) * W * 0.05 * (tr > 1), by = cy + m.sin(th) * D * 0.05 * (tr > 1), pts = [], rd = [];
    for (let k = 0; k <= 6; k++) { const f = k / 6, tw = m.sin(f * 7 + t * 2) * r * 0.9 * f; pts.push([bx + m.cos(th) * W * 0.05 * f + tw, by + m.sin(f * 5 + t) * r * 0.8 * f, Z0 + H * 0.34 * f]); rd.push(r * (1.5 - f * 0.55)); }
    a.tube(pts, rd, 10); const top = pts[6]; tops.push(top);
    for (let k = 0; k < 4; k++) { const ph = th + k * 1.6 + 0.4, L = H * (0.22 + R() * 0.07); a.tube([top, [top[0] + m.cos(ph) * L * 0.5, top[1] + m.sin(ph) * L * 0.5 * D / W, top[2] + L * 0.5], [top[0] + m.cos(ph) * L * (0.5 + R() * 0.3), top[1] + m.sin(ph) * L * D / W * 0.6, top[2] + L * 1.2]], [r * 0.75, r * 0.5, r * 0.25], 7); }
    for (let k = 0; k < 4; k++) { const ph = th + k * 1.57; a.tube([[bx, by, Z0 + H * 0.02], [bx + m.cos(ph) * r * 2.2, by + m.sin(ph) * r * 2.2, Z0 + 2]], [r * 0.7, r * 0.3], 6); }
  }
  for (let i = 0; i < v.blobs; i++) { const th = i * 2.399 + R(), rr = m.sqrt((i + 0.5) / v.blobs), x = cx + m.cos(th) * W * 0.36 * rr, y = cy + m.sin(th) * D * 0.36 * rr, z = Z0 + H * (0.5 + 0.28 * (1 - rr * rr) + (R() - 0.5) * 0.05), s = W * (0.14 + R() * 0.05); lump(a, x, y, z, s, s * 0.85, s * 0.5, v.seed + i, 0.25, 10, 6, Z0 + H * 0.4); }
  for (let i = 0; i < v.fruit; i++) { const th = R() * 6.28, rr = 0.2 + R() * 0.17; a.ell(cx + m.cos(th) * W * rr, cy + m.sin(th) * D * rr * 0.9, Z0 + H * (0.62 + R() * 0.2), 5, 5, 6, 5, 4); }
  a.circ(cx, cy, r * 1.6, 'EQUIP-DETAIL'); a.poly(blobPoly(cx, cy, W * 0.46, D * 0.46, v.seed, 24, 0.14), 'EQUIP'); a.poly(blobPoly(cx, cy, W * 0.28, D * 0.28, v.seed + 2, 16, 0.14), 'EQUIP-DETAIL');
  a.log('Added ' + tr + ' twisted trunk' + (tr > 1 ? 's' : '') + ' with root flare, forked limbs, ' + v.blobs + ' flattened silvery leaf masses and ' + v.fruit + ' small olives (plan and 3D).');
}
const olives = fam({ cat: 'nature/trees', title: 'Generic gnarled olive tree', desc: (v) => `Olive tree, ${v.hf} ft: ${v.trunks > 1 ? 'two twisted trunks' : 'a twisted trunk'} with a root flare, forked limbs, a wide crown of flattened leaf masses and small olives.`, build: olive, vs: [
  ['6 ft, young', 48, 48, 72, 0, { seed: 1, trunks: 1, blobs: 9, fruit: 6, hf: 6 }], ['10 ft, mature', 84, 84, 120, 0, { seed: 2, trunks: 1, blobs: 13, fruit: 10, hf: 10 }], ['14 ft, old twisted', 120, 120, 168, 0, { seed: 3, trunks: 1, blobs: 17, fruit: 14, hf: 14 }],
  ['12 ft, twin trunk', 110, 110, 144, 0, { seed: 4, trunks: 2, blobs: 16, fruit: 12, hf: 12 }], ['18 ft, ancient twin trunk', 156, 156, 216, 0, { seed: 5, trunks: 2, blobs: 20, fruit: 16, hf: 18 }], ['8 ft, potted-size', 60, 60, 96, 0, { seed: 6, trunks: 1, blobs: 10, fruit: 8, hf: 8 }] ] });

/** A branching yucca tree: a thick shaggy trunk forking into arms, each ending in a rosette of stiff spiky leaves with a skirt of dead leaves below. */
function yucca(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), r = W * 0.055, zf = Z0 + H * 0.45, L = H * 0.17;
  lump(a, cx, cy, Z0 + 3, W * 0.22, D * 0.22, 6, v.seed, 0.2, 10, 4, Z0);
  a.tube([[cx, cy, Z0], [cx, cy, Z0 + H * 0.05], [cx + W * 0.01, cy, zf - H * 0.1], [cx, cy, zf]], [r * 1.5, r, r * 0.9, r * 0.8], 10);
  for (let i = 0; i < 9; i++) { const z = Z0 + H * (0.05 + i * 0.045); a.cyl(cx, cy, z, z + 6, r * (1.15 - i * 0.025) + 2.5, 10); }
  const tips = [[cx, cy, zf, 0]];
  for (let i = 0; i < v.arms; i++) {
    const th = i / v.arms * 6.28 + 0.6, f = 0.9 + i * 0.05, dz = H * (0.1 + 0.07 * (i % 3)), tx = cx + m.cos(th) * W * 0.3 * (0.6 + 0.2 * (i % 2)), ty = cy + m.sin(th) * D * 0.3 * (0.6 + 0.2 * (i % 2)), tz = zf + dz;
    a.tube([[cx, cy, zf - H * 0.04], [cx + (tx - cx) * 0.5, cy + (ty - cy) * 0.5, zf + dz * 0.15], [tx, ty, tz]], [r * 0.75, r * 0.6, r * 0.45], 8); tips.push([tx, ty, tz]);
  }
  for (const [x, y, z] of tips) { spikes(a, x, y, z, v.leaves, L, 2.6, 1.15, R, 4); spikes(a, x, y, z - L * 0.1, v.leaves * 0.5, L * 0.8, 2.4, 2.1, R, 4); a.ell(x, y, z + 3, L * 0.2, L * 0.2, 7, 6, 4); }
  a.circ(cx, cy, r * 1.4, 'EQUIP'); for (const [x, y] of tips) a.circ(x, y, L * 0.5, 'EQUIP-DETAIL');
  a.log('Added the shaggy ringed trunk, ' + v.arms + ' forked arm' + (v.arms > 1 ? 's' : '') + ', and a rosette of ' + v.leaves + ' stiff spiked leaves with a skirt of drooping dead leaves at each tip (plan and 3D).');
}
const yuccas = fam({ cat: 'nature/trees', title: 'Generic branching yucca tree', desc: (v) => `Branching yucca tree, ${v.hf} ft: a shaggy ringed trunk with ${v.arms} forked arm${v.arms > 1 ? 's' : ''}, each ending in a spiky leaf rosette with a skirt of dead leaves.`, build: yucca, vs: [
  ['5 ft, one fork', 48, 48, 60, 0, { seed: 1, arms: 1, leaves: 22, hf: 5 }], ['8 ft, two arms', 72, 72, 96, 0, { seed: 2, arms: 2, leaves: 24, hf: 8 }], ['12 ft, three arms', 104, 104, 144, 0, { seed: 3, arms: 3, leaves: 26, hf: 12 }],
  ['16 ft, four arms', 140, 140, 192, 0, { seed: 4, arms: 4, leaves: 26, hf: 16 }], ['20 ft, five arms', 170, 170, 240, 0, { seed: 5, arms: 5, leaves: 28, hf: 20 }], ['10 ft, two arms, dense', 90, 90, 120, 0, { seed: 6, arms: 2, leaves: 34, hf: 10 }] ] });

/** A banana plant clump: tall pseudostems of wrapped leaf bases, each crowned by long drooping leaves; the tallest carries a hanging fruit stalk with hands of fruit and a purple bud. */
function banana(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), r = W * 0.028;
  lump(a, cx, cy, Z0 + 3, W * 0.36, D * 0.36, 7, v.seed, 0.2, 12, 4, Z0);
  for (let s = 0; s < v.stems; s++) {
    const th = s / v.stems * 6.28 + 0.7, off = s === 0 ? 0 : W * 0.12, bx = cx + m.cos(th) * off, by = cy + m.sin(th) * off, hs = H * (s === 0 ? 0.58 : 0.4 + R() * 0.12), top = [bx, by, Z0 + hs];
    a.tube([[bx, by, Z0], [bx, by, Z0 + hs * 0.5], top], [r * 1.35, r * 1.05, r * 0.8], 10);
    for (let k = 1; k < 7; k++) a.cyl(bx, by, Z0 + hs * k / 7, Z0 + hs * k / 7 + 5, r * (1.3 - k * 0.07) + 2, 10);
    const nl = s === 0 ? v.leaves : v.leaves - 2;
    for (let k = 0; k < nl; k++) leaf(a, top, k / nl * 6.28 + s, H * (s === 0 ? 0.44 : 0.34), W * 0.085, H * 0.12, H * (0.18 + 0.08 * (k % 3)), 6);
    if (s === 0) {
      const sx = bx + W * 0.04, sy = by - W * 0.05; a.tube([[bx, by, top[2] - 6], [sx, sy, top[2] + 10], [sx + 6, sy - 10, top[2] - H * 0.14]], [r * 0.3, r * 0.28, r * 0.25], 6);
      for (let h = 0; h < v.hands; h++) { const z = top[2] - H * (0.05 + h * 0.045); for (let f = 0; f < 5; f++) a.tube([[sx + 6, sy - 10 + 2, z], [sx + 6 + (f - 2) * 7, sy - 10 - 4, z - H * 0.045]], [3.5, 3], 5); }
      a.ell(sx + 7, sy - 12, top[2] - H * (0.08 + v.hands * 0.045), 9, 9, 18, 8, 5);
    }
    a.circ(bx, by, r * 1.35, 'EQUIP-DETAIL');
  }
  for (let i = 0; i < v.suckers; i++) { const th = i * 1.9, x = cx + m.cos(th) * W * 0.22, y = cy + m.sin(th) * D * 0.22; a.cone(x, y, Z0, Z0 + H * 0.12, r * 0.45, r * 0.15, 6); leaf(a, [x, y, Z0 + H * 0.12], th, H * 0.12, W * 0.03, H * 0.02, H * 0.03, 4); }
  a.poly(blobPoly(cx, cy, W * 0.46, D * 0.46, v.seed, 20, 0.14), 'EQUIP');
  a.log('Added ' + v.stems + ' wrapped pseudostems, long drooping two-sided leaves with midribs, a fruit stalk with ' + v.hands + ' hands of fruit and a bud, and ' + v.suckers + ' young suckers (plan and 3D).');
}
const bananas = fam({ cat: 'nature/trees', title: 'Generic banana plant clump', desc: (v) => `Banana plant clump, ${v.hf} ft: ${v.stems} wrapped pseudostems with long drooping leaves, a fruit stalk with ${v.hands} hands of fruit and ${v.suckers} young suckers.`, build: banana, vs: [
  ['6 ft, 2 stems', 72, 72, 84, 0, { seed: 1, stems: 2, leaves: 6, hands: 3, suckers: 1, hf: 6 }], ['8 ft, 3 stems', 96, 96, 110, 0, { seed: 2, stems: 3, leaves: 7, hands: 4, suckers: 2, hf: 8 }], ['10 ft, 4 stems', 120, 120, 130, 0, { seed: 3, stems: 4, leaves: 7, hands: 5, suckers: 2, hf: 10 }],
  ['13 ft, 5 stems', 150, 150, 160, 0, { seed: 4, stems: 5, leaves: 8, hands: 6, suckers: 3, hf: 13 }], ['5 ft, single', 60, 60, 64, 0, { seed: 5, stems: 1, leaves: 6, hands: 2, suckers: 1, hf: 5 }] ] });

/** A newly planted sapling: a thin trunk and small crown in a mulch ring, tied to stakes, inside a wire-and-rod tree guard. */
function sapling(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), r = W * 0.018, gr = W * 0.36;
  lump(a, cx, cy, Z0 + 5, W * 0.46, D * 0.46, 11, v.seed, 0.08, 20, 5, Z0);
  a.cyl(cx, cy, Z0, Z0 + H * 0.02, r * 2.6, 10);
  a.tube([[cx, cy, Z0], [cx + W * 0.01, cy, Z0 + H * 0.4], [cx - W * 0.005, cy, Z0 + H * 0.74]], [r * 1.5, r * 1.1, r * 0.7], 8);
  for (let k = 0; k < 6; k++) { const th = k * 2.4, f = 0.45 + k * 0.08, z = Z0 + H * f * 0.95; a.tube([[cx, cy, z], [cx + m.cos(th) * W * 0.1, cy + m.sin(th) * W * 0.1, z + H * 0.05]], [r * 0.6, r * 0.25], 5); }
  for (let i = 0; i < v.blobs; i++) { const th = i * 2.399, rr = m.sqrt((i + 0.5) / v.blobs), s = W * 0.085; lump(a, cx + m.cos(th) * W * 0.12 * rr, cy + m.sin(th) * W * 0.12 * rr, Z0 + H * (0.78 + 0.12 * (1 - rr)), s, s, s * 0.9, v.seed + i, 0.25, 9, 5, Z0 + H * 0.66); }
  for (let i = 0; i < v.stakes; i++) { const th = i / v.stakes * 6.28 + 0.4, x = cx + m.cos(th) * W * 0.17, y = cy + m.sin(th) * W * 0.17; a.cyl(x, y, Z0 - 3, Z0 + H * 0.62, W * 0.014, 8); a.tube([[cx, cy, Z0 + H * 0.5], [(cx + x) / 2, (cy + y) / 2, Z0 + H * 0.52], [x, y, Z0 + H * 0.54]], [r * 0.7, r * 0.5, r * 0.7], 5); ringXY(a, cx, cy, Z0 + H * 0.5, r * 1.6, r * 0.5, 8, 4); a.circ(x, y, W * 0.014, 'EQUIP-DETAIL'); }
  if (v.guard) { const nr = 12; for (let i = 0; i < nr; i++) { const th = i / nr * 6.28; a.cyl(cx + m.cos(th) * gr, cy + m.sin(th) * gr, Z0, Z0 + H * 0.48, 2.2, 5); } for (const f of [0.05, 0.25, 0.47]) ringXY(a, cx, cy, Z0 + H * f, gr, 1.6, 20, 4); a.circ(cx, cy, gr, 'EQUIP-DETAIL'); }
  a.circ(cx, cy, W * 0.46, 'EQUIP'); a.circ(cx, cy, r * 1.5, 'EQUIP-DETAIL');
  a.log('Added the mulch ring, a thin trunk with side twigs and a small crown' + (v.stakes ? ', ' + v.stakes + ' stake' + (v.stakes > 1 ? 's' : '') + ' with a rubber tie' : '') + (v.guard ? ' and a ring-and-rod tree guard' : '') + ' (plan and 3D).');
}
const saplings = fam({ cat: 'nature/trees', title: 'Generic staked sapling', desc: (v) => `Newly planted sapling, ${v.hf} ft: a thin trunk and small crown in a mulch ring${v.stakes ? ', tied to ' + v.stakes + ' stake' + (v.stakes > 1 ? 's' : '') : ''}${v.guard ? ', inside a ring-and-rod tree guard' : ''}.`, build: sapling, vs: [
  ['4 ft, one stake', 30, 30, 48, 0, { seed: 1, stakes: 1, blobs: 4, guard: 0, hf: 4 }], ['5 ft, two stakes', 36, 36, 60, 0, { seed: 2, stakes: 2, blobs: 5, guard: 0, hf: 5 }], ['6 ft, three stakes', 44, 44, 72, 0, { seed: 3, stakes: 3, blobs: 6, guard: 0, hf: 6 }],
  ['5 ft, one stake and guard', 36, 36, 60, 0, { seed: 4, stakes: 1, blobs: 5, guard: 1, hf: 5 }], ['7 ft, two stakes and guard', 48, 48, 84, 0, { seed: 5, stakes: 2, blobs: 7, guard: 1, hf: 7 }], ['8 ft, standard with guard', 54, 54, 96, 0, { seed: 6, stakes: 2, blobs: 8, guard: 1, hf: 8 }] ] });

/** A mangrove: a short trunk held up by arching prop roots, a dense crown with hanging seedlings, and a ring of breathing roots in mud with a water film. */
function mangrove(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), r = W * 0.04, zt = Z0 + H * 0.58;
  lump(a, cx, cy, Z0 + 4, W * 0.49, D * 0.49, 9, v.seed, 0.1, 22, 5, Z0); a.cyl(cx, cy, Z0 + 5, Z0 + 9, W * 0.4, 28);
  for (let i = 0; i < v.roots; i++) { const th = i / v.roots * 6.28 + 0.3, rr = W * (0.26 + R() * 0.14), z0 = Z0 + H * (0.36 + R() * 0.12); arcTube(a, [cx + m.cos(th) * r * 0.6, cy + m.sin(th) * r * 0.6, z0], [cx + m.cos(th) * rr, cy + m.sin(th) * rr * D / W, Z0 + 8], H * 0.1, [r * 0.55, r * 0.5, r * 0.45, r * 0.4, r * 0.3], 6, 4); }
  a.tube([[cx, cy, Z0 + H * 0.3], [cx + W * 0.01, cy, Z0 + H * 0.45], [cx, cy, zt + H * 0.1]], [r * 1.4, r * 1.1, r * 0.9], 10);
  for (let i = 0; i < v.blobs; i++) { const th = i * 2.399, rr = m.sqrt((i + 0.5) / v.blobs), s = W * (0.11 + R() * 0.04); lump(a, cx + m.cos(th) * W * 0.3 * rr, cy + m.sin(th) * D * 0.3 * rr, zt + H * (0.03 + 0.15 * (1 - rr)), s, s * 0.9, s * 0.7, v.seed + i, 0.25, 10, 6, zt - H * 0.06); }
  for (let i = 0; i < v.seedlings; i++) { const th = R() * 6.28, rr = 0.1 + R() * 0.25, x = cx + m.cos(th) * W * rr, y = cy + m.sin(th) * D * rr, zs = zt + H * 0.02; a.cone(x, y, zs - H * 0.1, zs, 1, 2.6, 5); }
  for (let i = 0; i < v.pneu; i++) { const th = R() * 6.28, rr = 0.12 + R() * 0.3; a.cone(cx + m.cos(th) * W * rr, cy + m.sin(th) * D * rr, Z0 + 8, Z0 + 8 + H * (0.03 + R() * 0.03), 3.2, 1.3, 5); }
  a.circ(cx, cy, W * 0.4, 'EQUIP-DETAIL'); a.poly(blobPoly(cx, cy, W * 0.49, D * 0.49, v.seed, 24, 0.1), 'EQUIP'); a.circ(cx, cy, r * 1.4, 'EQUIP-DETAIL');
  a.log('Added the trunk, ' + v.roots + ' arching prop roots, a dense crown of ' + v.blobs + ' leaf masses, ' + v.seedlings + ' hanging seedlings, ' + v.pneu + ' breathing roots and the mud bed with a water film (plan and 3D).');
}
const mangroves = fam({ cat: 'nature/trees', title: 'Generic mangrove on prop roots', desc: (v) => `Mangrove tree, ${v.hf} ft: a trunk held up by ${v.roots} arching prop roots with a dense crown, hanging seedlings and breathing roots in a mud bed.`, build: mangrove, vs: [
  ['6 ft, 6 roots', 84, 84, 72, 0, { seed: 1, roots: 6, blobs: 8, seedlings: 8, pneu: 10, hf: 6 }], ['9 ft, 8 roots', 120, 120, 108, 0, { seed: 2, roots: 8, blobs: 11, seedlings: 12, pneu: 14, hf: 9 }], ['12 ft, 9 roots', 156, 156, 144, 0, { seed: 3, roots: 9, blobs: 14, seedlings: 16, pneu: 16, hf: 12 }],
  ['16 ft, 11 roots', 200, 200, 192, 0, { seed: 4, roots: 11, blobs: 17, seedlings: 20, pneu: 20, hf: 16 }], ['8 ft, 7 roots, dense', 110, 110, 96, 0, { seed: 5, roots: 7, blobs: 12, seedlings: 14, pneu: 18, hf: 8 }] ] });

/** An uprooted tree: the upturned root plate stands on edge with soil clods and radiating roots, the pit in front, the trunk lying on the ground behind. */
function rootPlate(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), pr = m.min(W, H) * 0.46, pz = Z0 + H * 0.5, py = YF + D * 0.2, tr = W * 0.09;
  const pt = D * 0.012; a.ell(cx, py, pz, pr, pt, pr * 0.95, 20, 9);
  for (let i = 0; i < v.roots; i++) {
    const th = i / v.roots * 6.28 + R() * 0.3, L = pr * (0.95 + R() * 0.2), mx = cx + m.cos(th) * L * 0.55, mz = pz + m.sin(th) * L * 0.55, ex = cx + m.cos(th + 0.15) * L, ez = pz + m.sin(th + 0.15) * L;
    a.tube([[cx, py - pt * 0.5, pz], [mx, py - pt - 14, mz], [ex, py - pt - 24 - R() * 30, ez]], [tr * 0.75, tr * 0.45, tr * 0.1], 6);
    a.tube([[mx, py - pt - 14, mz], [mx + m.cos(th + 0.9) * L * 0.2, py - pt - 34, mz + m.sin(th + 0.9) * L * 0.2]], [tr * 0.28, tr * 0.06], 5);
  }
  for (let i = 0; i < v.clods; i++) { const th = R() * 6.28, rr = R() * 0.8, s = pr * (0.06 + R() * 0.05); lump(a, cx + m.cos(th) * pr * rr, py - pt - 4, pz + m.sin(th) * pr * rr, s, s * 0.5, s, v.seed + i, 0.25, 8, 5); }
  a.tube([[cx, py + 6, pz - pr * 0.1], [cx + W * 0.02, py + D * 0.2, Z0 + tr * 1.4], [cx + W * 0.03, YB - 20, Z0 + tr * 1.1]], [tr * 1.25, tr, tr * 0.7], 12);
  for (let k = 0; k < 4; k++) { const y = py + D * (0.25 + k * 0.17), sx = k % 2 ? 1 : -1; a.tube([[cx + W * 0.02, y, Z0 + tr], [cx + W * 0.02 + sx * W * 0.12, y + 14, Z0 + tr * 1.6], [cx + W * 0.02 + sx * W * 0.2, y + 30, Z0 + tr * 1.3]], [tr * 0.4, tr * 0.25, tr * 0.1], 5); }
  lump(a, cx, YF + D * 0.1, Z0 + 6, pr * 0.75, D * 0.1, 10, v.seed + 7, 0.2, 14, 4, Z0); lump(a, cx, py + 24, Z0 + 4, pr * 1.0, D * 0.05, 8, v.seed + 9, 0.2, 14, 4, Z0);
  a.ellp(cx, py, pr, pt); a.line(cx + W * 0.02, py + 6, cx + W * 0.03, YB - 20, 'EQUIP-DETAIL'); a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN');
  a.log('Added the upturned root plate with ' + v.roots + ' radiating roots and ' + v.clods + ' soil clods, the pit mound in front, and the fallen trunk with side stubs lying behind it (plan and 3D).');
}
const rootPlates = fam({ cat: 'nature/trees', title: 'Generic uprooted tree root plate', desc: (v) => `Uprooted tree, ${v.hf} ft root plate: the upturned plate of ${v.roots} radiating roots with soil clods, the pit mound in front and the fallen trunk lying behind.`, build: rootPlate, vs: [
  ['5 ft plate', 64, 120, 66, 0, { seed: 1, roots: 9, clods: 6, hf: 5 }], ['7 ft plate', 90, 168, 90, 0, { seed: 2, roots: 11, clods: 8, hf: 7 }], ['9 ft plate', 116, 216, 114, 0, { seed: 3, roots: 13, clods: 10, hf: 9 }],
  ['12 ft plate', 150, 288, 150, 0, { seed: 4, roots: 14, clods: 12, hf: 12 }], ['3 ft plate, small', 40, 80, 42, 0, { seed: 5, roots: 8, clods: 5, hf: 3 }] ] });

// ------------------------------------------------------------------------------------------ water
/** A low weir across a channel: stone-faced banks, a stepped crest body with a thin water sheet over it, the upstream pool, the plunge pool below and optional stop-log boards. */
function weir(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), bw = W * 0.14, zc = Z0 + H * 0.58, zl = Z0 + H * 0.2, ya = -D * 0.3, yb = -D * 0.3 - D * 0.26, x0 = X0 + bw, x1 = X1 - bw;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.12);
  for (const [xa, xb] of [[X0, x0], [x1, X1]]) { a.box(xa, YF, Z0 + H * 0.12, xb, YB, Z0 + H * 0.8); a.box(xa - (xa === X0 ? 0 : 0), YF, Z0 + H * 0.8, xb, YB, Z0 + H * 0.86); for (let k = 1; k < 5; k++) a.box(xa, YF, Z0 + H * (0.12 + k * 0.14) - 2, xb, YB, Z0 + H * (0.12 + k * 0.14) + 2); }
  for (let i = 0; i < v.steps; i++) { const ya0 = ya + (yb - ya) * (i + 1) / v.steps, ya1 = ya + (yb - ya) * i / v.steps, ht = zc - (zc - zl) * i / v.steps; a.box(x0, ya0, Z0 + H * 0.12, x1, ya1, ht); a.line(x0, ya0, x1, ya0, 'EQUIP-DETAIL'); }
  a.box(x0, ya, zc, x1, ya + 22, zc + 18);
  a.box(x0, ya, Z0 + H * 0.12, x1, YB, zc + H * 0.05);
  prismX(a, [[ya, zc + H * 0.05], [ya + 6, zc + H * 0.065], [yb + 4, zl + H * 0.07], [yb, zl + 2], [ya - 3, zc + 3]], x0 + 4, x1 - 4);
  a.box(x0, YF, Z0 + H * 0.12, x1, yb, zl + H * 0.05);
  for (let i = 0; i < v.rocks; i++) { const x = x0 + (x1 - x0) * (0.1 + R() * 0.8), y = yb - D * (0.04 + R() * 0.22), s = W * (0.03 + R() * 0.02); lump(a, x, y, zl + H * 0.04, s, s, s * 0.7, v.seed + i, 0.25, 8, 5, zl); }
  if (v.boards) { for (const x of [x0 + 20, x1 - 20]) a.box(x - 20, ya - 20, zc, x + 20, ya + 20, zc + H * 0.18); for (let k = 0; k < v.boards; k++) a.box(x0 + 40, ya - 14, zc + 20 + k * (H * 0.05), x1 - 40, ya + 14, zc + 20 + (k + 0.85) * (H * 0.05)); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.line(x0, YF, x0, YB, 'EQUIP-DETAIL'); a.line(x1, YF, x1, YB, 'EQUIP-DETAIL'); a.line(cx, YB - 30, cx, YF + 30, 'EQUIP-DETAIL'); a.line(cx, YF + 30, cx - 60, YF + 90, 'EQUIP-DETAIL'); a.line(cx, YF + 30, cx + 60, YF + 90, 'EQUIP-DETAIL');
  a.log('Added the stone-coursed banks, a ' + v.steps + '-step weir body with a capped crest, the water sheet over it, the upstream pool, the plunge pool with ' + v.rocks + ' rocks' + (v.boards ? ' and ' + v.boards + ' stop-log boards between slotted posts' : '') + ' (plan and 3D).');
}
const weirs = fam({ cat: 'nature/water', title: 'Generic low stepped weir', desc: (v) => `Low weir across a channel, ${v.wf} ft wide: stone-faced banks, a ${v.steps}-step crest with a water sheet over it, the upstream pool and a plunge pool with rocks${v.boards ? ', plus stop-log boards between posts' : ''}.`, build: weir, vs: [
  ['4 ft wide, 2 steps', 48, 72, 36, 0, { seed: 1, steps: 2, rocks: 4, wf: 4 }], ['6 ft wide, 3 steps', 72, 96, 42, 0, { seed: 2, steps: 3, rocks: 5, wf: 6 }], ['8 ft wide, 3 steps', 96, 120, 48, 0, { seed: 3, steps: 3, rocks: 6, wf: 8 }],
  ['12 ft wide, 4 steps', 144, 156, 60, 0, { seed: 4, steps: 4, rocks: 8, wf: 12 }], ['6 ft wide, 2 steps with boards', 72, 84, 44, 0, { seed: 5, steps: 2, rocks: 4, boards: 3, wf: 6 }], ['10 ft wide, 5 steps', 120, 180, 66, 0, { seed: 6, steps: 5, rocks: 8, wf: 10 }] ] });

/** A tidal rock pool: a bowl of rock holding a still water surface, with seaweed strands, mussel clusters, limpets and starfish on the rim. */
function tidalPool(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), rx = W * 0.33, ry = D * 0.33, zw = Z0 + H * 0.5;
  lump(a, cx, cy, Z0 + H * 0.22, W * 0.49, D * 0.49, H * 0.26, v.seed, 0.1, 22, 6, Z0);
  const n = v.rim; for (let i = 0; i < n; i++) { const th = i / n * 6.28 + R() * 0.1, s = W * (0.07 + R() * 0.03); lump(a, cx + m.cos(th) * rx * 1.12, cy + m.sin(th) * ry * 1.12, Z0 + H * (0.55 + R() * 0.18), s * 1.2, s * (D / W), H * (0.17 + R() * 0.07), v.seed + i, 0.2, 10, 6, Z0 + H * 0.38); }
  a.ell(cx, cy, zw, rx, ry, 5, 24, 3);
  for (let i = 0; i < v.weed; i++) { const th = R() * 6.28, rr = 0.2 + R() * 0.6, x = cx + m.cos(th) * rx * rr, y = cy + m.sin(th) * ry * rr, L = H * (0.18 + R() * 0.12); a.tube([[x, y, zw - 4], [x + 5, y + 3, zw + L * 0.4], [x - 4, y - 3, zw + L * 0.75], [x + 6, y + 2, zw + L]], [3.2, 2.6, 2.2, 1], 5); }
  for (let i = 0; i < v.mussel; i++) { const th = R() * 6.28, x = cx + m.cos(th) * rx * 1.18, y = cy + m.sin(th) * ry * 1.18, z = Z0 + H * 0.5; for (let k = 0; k < 5; k++) a.ell(x + (R() - 0.5) * 40, y + (R() - 0.5) * 40, z + R() * 25, 9, 6, 11, 6, 4); }
  for (let i = 0; i < v.stars; i++) { const th = R() * 6.28, x = cx + m.cos(th) * rx * 1.05, y = cy + m.sin(th) * ry * 1.05, z = Z0 + H * 0.56; for (let k = 0; k < 5; k++) { const q = k / 5 * 6.28 + i; a.tube([[x, y, z], [x + m.cos(q) * 35, y + m.sin(q) * 35, z + 3]], [7, 2.5], 4); } a.ell(x, y, z + 2, 9, 9, 4, 6, 3); }
  for (let i = 0; i < v.limpets; i++) { const th = R() * 6.28, rr = 1.02 + R() * 0.2, x = cx + m.cos(th) * rx * rr, y = cy + m.sin(th) * ry * rr; a.cone(x, y, Z0 + H * (0.58 + R() * 0.12), Z0 + H * (0.6 + R() * 0.12) + 6, 8, 2.5, 7); }
  a.poly(blobPoly(cx, cy, W * 0.49, D * 0.49, v.seed, 26, 0.1), 'EQUIP'); a.poly(blobPoly(cx, cy, rx, ry, v.seed + 1, 22, 0.08), 'EQUIP-DETAIL');
  a.log('Added the rock bowl with ' + n + ' rim rocks, the still water surface, ' + v.weed + ' seaweed strands, ' + v.mussel + ' mussel clusters, ' + v.stars + ' starfish and ' + v.limpets + ' limpets (plan and 3D).');
}
const tidalPools = fam({ cat: 'nature/water', title: 'Generic tidal rock pool', desc: (v) => `Tidal rock pool, ${v.sf}: a bowl of rock with ${v.rim} rim rocks around a still water surface, seaweed strands, mussel clusters, limpets and starfish.`, build: tidalPool, vs: [
  ['3 ft wide', 36, 30, 14, 0, { seed: 1, rim: 12, weed: 4, mussel: 2, stars: 1, limpets: 6, sf: '3 ft wide' }], ['5 ft wide', 60, 48, 20, 0, { seed: 2, rim: 15, weed: 6, mussel: 3, stars: 2, limpets: 9, sf: '5 ft wide' }], ['7 ft wide', 84, 66, 26, 0, { seed: 3, rim: 18, weed: 8, mussel: 4, stars: 2, limpets: 12, sf: '7 ft wide' }],
  ['10 ft wide', 120, 90, 32, 0, { seed: 4, rim: 22, weed: 11, mussel: 5, stars: 3, limpets: 16, sf: '10 ft wide' }], ['14 ft wide, deep', 168, 120, 44, 0, { seed: 5, rim: 26, weed: 14, mussel: 6, stars: 4, limpets: 20, sf: '14 ft wide' }] ] });

/** A sinkhole pool: a round pit with a rim of rocks, stepped inner walls dropping to green water, hanging vines and a rope ladder. */
function sinkhole(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), ri = W * 0.27, k = D / W, n = v.n;
  const ring = (rad, z, s, rz, sd) => { for (let i = 0; i < n; i++) { const th = i / n * 6.28 + sd; lump(a, cx + m.cos(th) * rad, cy + m.sin(th) * rad * k, z, s, s * k, rz, v.seed + i + sd * 9, 0.25, 8, 5, Z0); } };
  ring(W * 0.4, Z0 + H * 0.25, W * 0.09, H * 0.25, 0.2); ring(ri * 1.45, Z0 + H * 0.58, W * 0.07, H * 0.2, 0.1);
  ring(ri * 1.22, Z0 + H * 0.78, W * 0.055, H * 0.17, 0.3); ring(ri * 1.05, Z0 + H * 0.6, W * 0.045, H * 0.17, 0.5); ring(ri * 0.93, Z0 + H * 0.38, W * 0.04, H * 0.15, 0.7);
  a.cyl(cx, cy, Z0 + H * 0.12, Z0 + H * 0.17, ri * 0.8, 24);
  for (let i = 0; i < v.vines; i++) { const th = R() * 6.28, x = cx + m.cos(th) * ri * 1.12, y = cy + m.sin(th) * ri * 1.12 * k, L = H * (0.35 + R() * 0.25); a.tube([[x, y, Z0 + H * 0.85], [x - m.cos(th) * 14, y - m.sin(th) * 14, Z0 + H * 0.85 - L * 0.5], [x - m.cos(th) * 24, y - m.sin(th) * 24, Z0 + H * 0.85 - L]], [3, 2.6, 1.4], 4); }
  if (v.ladder) { const th = 4.7, x = cx + m.cos(th) * ri * 1.0, y = cy + m.sin(th) * ri * 1.0 * k; for (const dx of [-W * 0.02, W * 0.02]) a.tube([[x + dx, y, Z0 + H * 0.9], [x + dx, y + 10, Z0 + H * 0.2]], [2, 2], 4); for (let r = 0; r < 8; r++) { const z = Z0 + H * (0.86 - r * 0.085); a.tube([[x - W * 0.02, y + 2, z], [x + W * 0.02, y + 2, z]], [2, 2], 4); } }
  a.circ(cx, cy, ri * 0.8, 'EQUIP-DETAIL'); a.circ(cx, cy, ri * 1.1, 'EQUIP-DETAIL'); a.poly(blobPoly(cx, cy, W * 0.49, D * 0.49, v.seed, 26, 0.08), 'EQUIP');
  a.log('Added the outer mound, a rim of rocks, stepped inner walls dropping to a water surface, ' + v.vines + ' hanging vines' + (v.ladder ? ' and a rope ladder' : '') + ' (plan and 3D).');
}
const sinkholes = fam({ cat: 'nature/water', title: 'Generic sinkhole pool', desc: (v) => `Sinkhole pool, ${v.sf} across: a round pit with a rock rim and stepped walls dropping to a water surface, ${v.vines} hanging vines${v.ladder ? ' and a rope ladder' : ''}.`, build: sinkhole, vs: [
  ['6 ft across', 84, 84, 40, 0, { seed: 1, n: 14, vines: 5, sf: '6 ft' }], ['9 ft across', 126, 126, 52, 0, { seed: 2, n: 16, vines: 7, sf: '9 ft' }], ['12 ft across with ladder', 168, 168, 64, 0, { seed: 3, n: 18, vines: 8, ladder: 1, sf: '12 ft' }],
  ['18 ft across', 252, 252, 84, 0, { seed: 4, n: 22, vines: 10, sf: '18 ft' }], ['24 ft across with ladder', 336, 336, 108, 0, { seed: 5, n: 26, vines: 12, ladder: 1, sf: '24 ft' }] ] });

/** A cattail marsh patch: a mud bed with patches of open water, cattail stems with brown seed spikes and long blades, and grass tufts. */
function marsh(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed);
  lump(a, cx, cy, Z0 + 4, W * 0.49, D * 0.49, 8, v.seed, 0.1, 22, 4, Z0);
  const pools = []; for (let i = 0; i < v.pools; i++) { const x = cx + (R() - 0.5) * W * 0.5, y = cy + (R() - 0.5) * D * 0.5, rx = W * (0.08 + R() * 0.07), ry = D * (0.08 + R() * 0.07); pools.push([x, y, rx, ry]); a.ell(x, y, Z0 + 9, rx, ry, 3, 14, 3); a.poly(blobPoly(x, y, rx, ry, v.seed + i, 12, 0.1), 'EQUIP-DETAIL'); }
  for (let i = 0; i < v.n; i++) {
    let x = cx + (R() - 0.5) * W * 0.8, y = cy + (R() - 0.5) * D * 0.8; if (pools.some(([px, py, rx, ry]) => ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2 < 0.9)) continue;
    const hh = H * (0.6 + R() * 0.35), lx = (R() - 0.5) * W * 0.06, r = 1.8;
    a.tube([[x, y, Z0 + 8], [x + lx * 0.4, y, Z0 + hh * 0.5], [x + lx, y, Z0 + hh]], [r * 1.4, r, r * 0.7], 5);
    a.tube([[x + lx, y, Z0 + hh * 0.7], [x + lx, y, Z0 + hh * 0.7 + H * 0.12]], [4.8, 4.4], 7); a.tube([[x + lx, y, Z0 + hh * 0.7 + H * 0.12], [x + lx, y, Z0 + hh * 0.7 + H * 0.2]], [1.2, 0.6], 4);
    for (let k = 0; k < 2; k++) leaf(a, [x, y, Z0 + 8], R() * 6.28, H * 0.07, 5, H * 0.34, H * 0.0, 4, false);
    a.circ(x, y, 3, 'EQUIP-DETAIL');
  }
  for (let i = 0; i < v.tufts; i++) tuft(a, cx + (R() - 0.5) * W * 0.8, cy + (R() - 0.5) * D * 0.8, Z0 + 8, 6, H * 0.3, 2, R);
  a.poly(blobPoly(cx, cy, W * 0.49, D * 0.49, v.seed, 26, 0.12), 'EQUIP');
  a.log('Added the mud bed, ' + v.pools + ' open-water patches, cattail stems with brown seed spikes and long blades, and ' + v.tufts + ' grass tufts (plan and 3D).');
}
const marshes = fam({ cat: 'nature/water', title: 'Generic cattail marsh patch', desc: (v) => `Cattail marsh patch, ${v.sf}: a mud bed with ${v.pools} open-water patches, cattail stems with brown seed spikes and long blades, and grass tufts.`, build: marsh, vs: [
  ['4 ft across', 48, 48, 52, 0, { seed: 1, n: 22, pools: 1, tufts: 4, sf: '4 ft' }], ['6 ft across', 72, 72, 60, 0, { seed: 2, n: 34, pools: 2, tufts: 6, sf: '6 ft' }], ['9 ft across', 108, 108, 68, 0, { seed: 3, n: 48, pools: 2, tufts: 8, sf: '9 ft' }],
  ['12 ft across', 144, 144, 76, 0, { seed: 4, n: 62, pools: 3, tufts: 10, sf: '12 ft' }], ['16 ft long strip', 192, 72, 64, 0, { seed: 5, n: 56, pools: 3, tufts: 9, sf: '16 by 6 ft' }] ] });

/** A rain garden swale: a shallow planted channel between grassed banks, with stone check dams, gravel in the bed, a pipe inlet with splash stones and plants on the slopes. */
function swale(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), cw = W * 0.3, bank = (x) => { const s = m.max(0, 1 - m.abs(x - cx) / cw); return Z0 + H * (0.78 - 0.5 * s * s * (3 - 2 * s) * 0.9); };
  field(a, X0, X1, YF, YB, 20, v.dams * 4 + 6, (x, y) => bank(x) - H * 0.04 * ((y - YF) / D), Z0);
  for (let i = 0; i < v.dams; i++) { const y = YF + D * (i + 1) / (v.dams + 1), hz = bank(cx) + H * 0.12; for (let k = 0; k < 7; k++) { const x = cx - cw * 0.95 + k * cw * 0.32; lump(a, x, y, hz - H * 0.02, cw * 0.19, D * 0.04, H * 0.11, v.seed + i * 9 + k, 0.2, 8, 5, bank(x) - H * 0.03); } a.line(cx - cw, y, cx + cw, y, 'EQUIP-DETAIL'); }
  for (let i = 0; i < v.stones; i++) { const x = cx + (R() - 0.5) * cw * 1.6, y = YF + D * (0.05 + R() * 0.9), s = W * (0.012 + R() * 0.012); lump(a, x, y, bank(x) + s * 0.4, s, s, s * 0.6, v.seed + i, 0.2, 7, 4, bank(x) - 2); }
  a.tube([[cx, YB + 4, bank(cx) + H * 0.12], [cx, YB - D * 0.07, bank(cx) + H * 0.1]], [W * 0.035, W * 0.035], 12); for (let i = 0; i < 5; i++) lump(a, cx + (i - 2) * W * 0.045, YB - D * 0.1, bank(cx) + 4, W * 0.025, W * 0.02, 8, v.seed + i, 0.2, 7, 4, bank(cx));
  for (let i = 0; i < v.plants; i++) { const side = i % 2 ? 1 : -1, x = cx + side * (cw * (0.8 + R() * 0.9)), y = YF + D * R(); tuft(a, x, y, bank(x), 7, H * 0.4, 2.4, R); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.line(cx, YB - 20, cx, YF + 20, 'EQUIP-DETAIL'); a.line(cx, YF + 20, cx - 40, YF + 80, 'EQUIP-DETAIL'); a.line(cx, YF + 20, cx + 40, YF + 80, 'EQUIP-DETAIL');
  a.log('Added the shaped swale between grassed banks, ' + v.dams + ' stone check dams, scattered gravel stones, a pipe inlet with splash stones and ' + v.plants + ' plant tufts (plan and 3D).');
}
const swales = fam({ cat: 'nature/water', title: 'Generic rain garden swale', desc: (v) => `Rain garden swale, ${v.sf}: a shallow channel between grassed banks with ${v.dams} stone check dam${v.dams > 1 ? 's' : ''}, gravel, a pipe inlet with splash stones and plant tufts.`, build: swale, vs: [
  ['8 ft long, 1 dam', 72, 96, 18, 0, { seed: 1, dams: 1, stones: 10, plants: 8, sf: '8 ft long' }], ['12 ft long, 2 dams', 84, 144, 20, 0, { seed: 2, dams: 2, stones: 14, plants: 10, sf: '12 ft long' }], ['16 ft long, 3 dams', 96, 192, 22, 0, { seed: 3, dams: 3, stones: 18, plants: 12, sf: '16 ft long' }],
  ['24 ft long, 4 dams', 108, 288, 24, 0, { seed: 4, dams: 4, stones: 24, plants: 16, sf: '24 ft long' }], ['32 ft long, 5 dams, wide', 144, 384, 28, 0, { seed: 5, dams: 5, stones: 30, plants: 20, sf: '32 ft long' }] ] });

// ------------------------------------------------------------------------------------------ wildlife
const QS = (o) => ({ ...base, ...o });
const quadFam = (title, desc, vs) => fam({ cat: 'nature/wildlife', title, desc: (v) => desc.replace('{sx}', v.sx), build: (a, v) => quad(a, v.s), vs: vs.map(([label, w, d, h, sx, o]) => [label, w, d, h, 0, { sx, s: QS(o) }]) });
const catS = { leg: 0.4, bl: 0.27, bw: 0.3, bh: 0.18, hy: 0.09, hz: 0.8, hl: 0.09, hw: 0.24, hh: 0.12, snout: 0.25, neck: 0.14, lx: 0.2, lr: 0.03, ear: 'pt', tail: 'long' };
const cats = quadFam('Generic cat', 'Cat scale shape, {sx}: lithe body, four legs with paws, a round head with a short muzzle and pointed ears, and a tail.', [
  ['kitten, 6 in at the shoulder', 3, 12, 6, 'kitten', { ...catS, leg: 0.34, bh: 0.24, hw: 0.28, hh: 0.15 }], ['house cat, 10 in', 5, 22, 11, 'house cat', catS], ['large cat, 14 in', 7, 30, 15, 'large cat', { ...catS, bw: 0.34, bh: 0.2, lr: 0.035 }],
  ['short-tailed wild cat, 20 in', 9, 36, 22, 'wild cat', { ...catS, tail: 'short', bw: 0.34, bh: 0.2, lr: 0.04, hw: 0.26 }]]);
const wolfS = { leg: 0.48, bl: 0.27, bw: 0.3, bh: 0.15, hy: 0.09, hz: 0.85, hl: 0.1, hw: 0.18, hh: 0.09, snout: 1.0, neck: 0.15, lx: 0.2, lr: 0.03, ear: 'pt', tail: 'bushy' };
const wolves = quadFam('Generic wolf', 'Wolf scale shape, {sx}: deep chest, four long legs with paws, a long muzzle with upright ears and a bushy tail.', [
  ['pup, 14 in at the shoulder', 6, 24, 15, 'pup', { ...wolfS, leg: 0.36, bh: 0.2, hw: 0.24, hh: 0.12, snout: 0.6 }], ['coyote-size, 24 in', 9, 44, 26, 'coyote-size', { ...wolfS, bw: 0.28 }], ['wolf, 32 in', 12, 58, 34, 'wolf', wolfS],
  ['large wolf, 38 in', 14, 68, 40, 'large wolf', { ...wolfS, bw: 0.32, lr: 0.035 }]]);
const llamaS = { leg: 0.5, bl: 0.27, bw: 0.36, bh: 0.17, hy: 0.07, hz: 0.95, hl: 0.08, hw: 0.14, hh: 0.06, snout: 0.5, neck: 0.075, lx: 0.22, lr: 0.03, ear: 'long', tail: 'short' };
const llamas = quadFam('Generic llama and alpaca', 'Llama scale shape, {sx}: woolly body, four long legs with split feet, a very long neck and a small head with long ears.', [
  ['cria, 30 in at the shoulder', 10, 34, 46, 'cria', { ...llamaS, leg: 0.46, neck: 0.1, hz: 0.9 }], ['alpaca, 36 in', 13, 48, 58, 'alpaca', { ...llamaS, wool: true }], ['llama, 44 in', 17, 62, 72, 'llama', llamaS],
  ['large llama, 50 in', 20, 70, 82, 'large llama', { ...llamaS, bw: 0.38, lr: 0.035 }]]);
const ramS = { leg: 0.36, bl: 0.3, bw: 0.42, bh: 0.24, hy: 0.09, hz: 0.72, hl: 0.09, hw: 0.18, hh: 0.08, snout: 0.6, neck: 0.17, lx: 0.26, lr: 0.04, ear: 'flop', tail: 'short', wool: true };
const rams = quadFam('Generic ram and ewe', 'Sheep scale shape, {sx}: woolly body, short legs with hooves, a head with drooping ears' + ' and, on the ram, curled horns.', [
  ['lamb, 20 in at the shoulder', 8, 26, 24, 'lamb', { ...ramS, leg: 0.34, bh: 0.26 }], ['ewe, 28 in', 13, 44, 34, 'ewe', ramS], ['horned ram, 32 in', 16, 50, 38, 'horned ram', { ...ramS, horns: true, hw: 0.2 }],
  ['large horned ram, 36 in', 18, 58, 42, 'large horned ram', { ...ramS, horns: true, hw: 0.2, bw: 0.44, lr: 0.045 }]]);
const lionS = { leg: 0.38, bl: 0.3, bw: 0.4, bh: 0.24, hy: 0.1, hz: 0.7, hl: 0.1, hw: 0.22, hh: 0.13, snout: 0.5, neck: 0.2, lx: 0.26, lr: 0.06, ear: 'pt', tail: 'long', bigfoot: true };
const lions = quadFam('Generic big cat with mane', 'Big cat scale shape, {sx}: heavy body, four thick legs with broad paws, a large head with a short muzzle and rounded ears, a long tail' + ' and, on the male, a thick mane.', [
  ['cub, 14 in at the shoulder', 8, 30, 18, 'cub', { ...lionS, leg: 0.34, bh: 0.28, hw: 0.26, hh: 0.16, lr: 0.05 }], ['female, 34 in', 15, 62, 40, 'female', { ...lionS, mane: false }], ['male with mane, 38 in', 19, 68, 46, 'male', { ...lionS, mane: true, hw: 0.24 }],
  ['large male with mane, 42 in', 21, 76, 50, 'large male', { ...lionS, mane: true, hw: 0.25, bw: 0.42 }]]);

/** A standing penguin: upright oval body with a pale belly, round head, beak, two flippers, feet and a short tail. v.chick = fluffy rounded chick */
function penguin(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, c = v.chick;
  a.ell(cx, cy, Z0 + H * (c ? 0.4 : 0.46), W * 0.32, D * 0.34, H * (c ? 0.38 : 0.42), 16, 9);
  a.ell(cx, cy - D * 0.1, Z0 + H * (c ? 0.36 : 0.42), W * 0.26, D * 0.26, H * (c ? 0.32 : 0.36), 14, 8);
  a.ell(cx, cy - D * 0.02, Z0 + H * (c ? 0.84 : 0.88), W * (c ? 0.24 : 0.19), D * (c ? 0.24 : 0.19), H * (c ? 0.15 : 0.115), 12, 7);
  a.tube([[cx, cy - D * 0.18, Z0 + H * (c ? 0.83 : 0.87)], [cx, cy - D * 0.36, Z0 + H * (c ? 0.8 : 0.84)]], [H * 0.025, H * 0.008], 6);
  for (const sx of [-1, 1]) {
    a.tube([[cx + sx * W * 0.28, cy + D * 0.02, Z0 + H * 0.68], [cx + sx * W * 0.46, cy + D * 0.04, Z0 + H * 0.5], [cx + sx * W * 0.47, cy + D * 0.08, Z0 + H * 0.32]], [H * 0.04, H * 0.03, H * 0.012], 6);
    a.ell(cx + sx * W * 0.12, cy - D * 0.07, Z0 + H * 0.93, W * 0.03, D * 0.03, H * 0.02, 5, 4);
    a.box(cx + sx * W * 0.2 - W * 0.09, cy - D * 0.3, Z0, cx + sx * W * 0.2 + W * 0.09, cy - D * 0.04, Z0 + H * 0.04);
  }
  a.tube([[cx, cy + D * 0.2, Z0 + H * 0.1], [cx, YB - 2, Z0 + H * 0.03]], [W * 0.1, W * 0.03], 6);
  a.ellp(cx, cy, W * 0.32, D * 0.34); a.ellp(cx, cy - D * 0.02, W * 0.19, D * 0.19, 'EQUIP-DETAIL'); a.line(cx, cy - D * 0.19, cx, cy - D * 0.36, 'EQUIP-DETAIL');
  a.log('Added the upright body with a pale belly, the head with a beak and eyes, two flippers, two feet and a short tail (plan and 3D).');
}
const penguins = fam({ cat: 'nature/wildlife', title: 'Generic standing penguin', desc: (v) => `Penguin scale shape, ${v.sx}: upright body with a pale belly, a round head with a beak and eyes, two flippers, two feet and a short tail.`, build: penguin, vs: [
  ['fluffy chick, 8 in', 4.5, 4.5, 8, 0, { chick: 1, sx: 'chick' }], ['juvenile, 16 in', 7, 7, 16, 0, { sx: 'juvenile' }], ['small adult, 14 in', 6, 6, 14, 0, { sx: 'small adult' }], ['adult, 26 in', 10, 10, 26, 0, { sx: 'adult' }], ['tall adult, 36 in', 13, 13, 36, 0, { sx: 'tall adult' }] ] });

/** A bird nest in a branch fork: a short branch splitting into three limbs, a woven cup of twig rings, a lining, and eggs or chicks inside. */
function nest(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), zb = Z0 + H * 0.3, zn = Z0 + H * 0.5, rr = W * 0.3, r = W * 0.03;
  a.tube([[cx, cy, Z0], [cx, cy, Z0 + H * 0.15], [cx, cy, zb]], [r * 1.5, r * 1.3, r * 1.1], 8); a.cyl(cx, cy, Z0, Z0 + 5, W * 0.1, 12);
  for (let i = 0; i < 3; i++) { const th = i * 2.09 + 0.5, L = W * 0.4; a.tube([[cx, cy, zb], [cx + m.cos(th) * L * 0.5, cy + m.sin(th) * L * 0.5, zb + H * 0.12], [cx + m.cos(th) * L, cy + m.sin(th) * L, zb + H * 0.4]], [r, r * 0.8, r * 0.4], 6); }
  for (let k = 0; k < 4; k++) { const z = zn + k * H * 0.055 - H * 0.04, rad = rr * (0.62 + 0.38 * m.sin((k + 1.2) / 4.5 * PI)); ringXY(a, cx, cy, z, rad, H * 0.03, 16, 5); ringXY(a, cx + 3, cy - 2, z + H * 0.018, rad * 0.96, H * 0.024, 16, 5); }
  a.ell(cx, cy, zn - H * 0.03, rr * 0.68, rr * 0.68, H * 0.05, 14, 5);
  for (let i = 0; i < v.twigs; i++) { const th = R() * 6.28, L = rr * (1.15 + R() * 0.4), z = zn + R() * H * 0.12; a.tube([[cx + m.cos(th) * rr * 0.7, cy + m.sin(th) * rr * 0.7, z], [cx + m.cos(th) * L, cy + m.sin(th) * L, z + H * 0.03 * R()]], [H * 0.014, H * 0.008], 4); }
  for (let i = 0; i < v.eggs; i++) { const th = i / v.eggs * 6.28, rad = v.eggs > 1 ? rr * 0.3 : 0; if (v.chicks) { const x = cx + m.cos(th) * rad, y = cy + m.sin(th) * rad; a.ell(x, y, zn + H * 0.1, rr * 0.18, rr * 0.18, rr * 0.16, 8, 5); a.tube([[x, y - rr * 0.15, zn + H * 0.13], [x, y - rr * 0.34, zn + H * 0.12]], [rr * 0.1, rr * 0.03], 5); } else a.ell(cx + m.cos(th) * rad, cy + m.sin(th) * rad, zn + H * 0.07, rr * 0.16, rr * 0.16, rr * 0.22, 8, 5); }
  a.circ(cx, cy, rr, 'EQUIP'); a.circ(cx, cy, rr * 0.7, 'EQUIP-DETAIL'); for (let i = 0; i < 3; i++) a.line(cx, cy, cx + m.cos(i * 2.09 + 0.5) * W * 0.4, cy + m.sin(i * 2.09 + 0.5) * W * 0.4, 'EQUIP-DETAIL');
  a.log('Added the supporting branch splitting into three limbs, a woven cup of twig rings with a lining, ' + v.twigs + ' loose twigs and ' + v.eggs + (v.chicks ? ' chicks' : ' eggs') + ' inside (plan and 3D).');
}
const nests = fam({ cat: 'nature/wildlife', title: 'Generic bird nest in a branch fork', desc: (v) => `Bird nest, ${v.sf}: a short branch splitting into three limbs, a woven cup of twig rings with a lining and ${v.eggs} ${v.chicks ? 'chicks' : 'eggs'}.`, build: nest, vs: [
  ['songbird, 5 in cup, 3 eggs', 8, 8, 9, 0, { seed: 1, eggs: 3, twigs: 8, sf: '5 in cup' }], ['songbird, 5 in cup, 4 chicks', 8, 8, 9, 0, { seed: 2, eggs: 4, chicks: 1, twigs: 8, sf: '5 in cup' }], ['crow-size, 10 in cup, 4 eggs', 18, 18, 20, 0, { seed: 3, eggs: 4, twigs: 12, sf: '10 in cup' }],
  ['hawk-size, 24 in cup, 2 eggs', 40, 40, 44, 0, { seed: 4, eggs: 2, twigs: 16, sf: '24 in cup' }], ['eagle-size, 40 in cup, 2 chicks', 66, 66, 70, 0, { seed: 5, eggs: 2, chicks: 1, twigs: 20, sf: '40 in cup' }] ] });

/** An ant hill: a layered mound of soil with entrance holes and a trail of ants carrying twigs, in a ring of grass tufts. */
function antHill(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), k = [1, 0.84, 0.62, 0.4, 0.16];
  lofts(a, k.map((kk, i) => ({ z: Z0 + H * [0.04, 0.28, 0.55, 0.8, 1][i] * 0.8 + (i === 0 ? 0 : 0), poly: ngon(cx, cy, W * 0.3 * kk, D * 0.3 * kk, 14, 0.2, rng(v.seed + i), 0.14) })));
  lump(a, cx, cy, Z0 + 2, W * 0.46, D * 0.46, H * 0.08, v.seed, 0.1, 18, 4, Z0);
  for (let i = 0; i < v.holes; i++) { const th = i * 2.4 + 0.6, rr = 0.55 - 0.25 * (i % 3) / 3, hz = Z0 + H * (0.04 + 0.5 * (1 - rr / 0.55) * 0.75 + 0.05); ringXY(a, cx + m.cos(th) * W * 0.3 * rr, cy + m.sin(th) * D * 0.3 * rr, hz + H * 0.1, W * 0.022, W * 0.01, 8, 4); a.circ(cx + m.cos(th) * W * 0.3 * rr, cy + m.sin(th) * D * 0.3 * rr, W * 0.02, 'EQUIP-DETAIL'); }
  for (let t = 0; t < v.trails; t++) { const th = t * 2.1 + 1; for (let i = 0; i < v.ants; i++) { const f = 0.4 + 0.58 * i / v.ants, x = cx + m.cos(th + 0.15 * m.sin(i)) * W * 0.46 * f, y = cy + m.sin(th + 0.15 * m.sin(i)) * D * 0.46 * f; a.ell(x, y, Z0 + H * 0.06, W * 0.014, W * 0.01, H * 0.025, 5, 3); if (i % 4 === 0) a.tube([[x - 3, y, Z0 + H * 0.1], [x + 6, y + 4, Z0 + H * 0.115]], [1, 1], 3); } }
  for (let i = 0; i < v.tufts; i++) { const th = i / v.tufts * 6.28 + R(); tuft(a, cx + m.cos(th) * W * 0.44, cy + m.sin(th) * D * 0.44, Z0 + 2, 6, H * 0.5, 1.4, R); }
  a.poly(blobPoly(cx, cy, W * 0.3, D * 0.3, v.seed, 20, 0.1), 'EQUIP'); a.poly(blobPoly(cx, cy, W * 0.16, D * 0.16, v.seed + 2, 14, 0.1), 'EQUIP-DETAIL'); a.circ(cx, cy, W * 0.46, 'EQUIP-DETAIL');
  a.log('Added the five-layer soil mound, ' + v.holes + ' entrance holes, ' + v.trails + ' ant trails of ' + v.ants + ' ants carrying twigs, and ' + v.tufts + ' grass tufts around it (plan and 3D).');
}
const antHills = fam({ cat: 'nature/wildlife', title: 'Generic ant hill with ant trails', desc: (v) => `Ant hill, ${v.sf}: a layered soil mound with ${v.holes} entrance holes, ${v.trails} trails of ants carrying twigs and grass tufts around it.`, build: antHill, vs: [
  ['8 in mound', 14, 14, 6, 0, { seed: 1, holes: 3, trails: 2, ants: 8, tufts: 5, sf: '8 in' }], ['14 in mound', 24, 24, 10, 0, { seed: 2, holes: 4, trails: 3, ants: 10, tufts: 7, sf: '14 in' }], ['24 in mound', 40, 40, 16, 0, { seed: 3, holes: 5, trails: 3, ants: 14, tufts: 9, sf: '24 in' }] ] });

/** A log pile habitat: stacked logs lying across the depth in staggered rows, end rings, gaps for small animals, optional plank roof. */
function woodpile(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), rows = v.rows, lr = H * (v.roof ? 0.84 : 1) / (rows * 1.72 + 0.28);
  for (let r = 0; r < rows; r++) {
    const n = v.cols - (r % 2), x0 = cx - (n - 1) * lr * 1.8 / 2;
    for (let c = 0; c < n; c++) {
      const x = x0 + c * lr * 1.8, z = Z0 + lr * (1 + r * 1.62), rad = lr * (0.82 + R() * 0.16), L = D * (0.9 + R() * 0.1), y0 = YF + (D - L) * R();
      a.tube([[x, y0, z], [x, y0 + L, z]], [rad, rad], 9);
      a.tube([[x, y0 - 2, z], [x, y0 + 2, z]], [rad * 0.98, rad * 0.98], 9); ringXZ(a, x, y0 - 3, z, rad * 0.55, 2.4, 10); ringXZ(a, x, y0 - 3, z, rad * 0.25, 2.2, 8);
    }
  }
  const ztop = Z0 + lr * (1 + (rows - 1) * 1.62) + lr;
  if (v.roof) { for (let i = 0; i < 4; i++) a.box(cx - W * 0.5, YF + D * i * 0.25 + 4, ztop, cx + W * 0.5, YF + D * (i + 1) * 0.25 - 4, ztop + H * 0.1); }
  for (let i = 0; i < v.stakes; i++) { const sx = i % 2 ? 1 : -1; a.cyl(cx + sx * (W * 0.5 - 14), YF + D * (0.12 + 0.76 * (i >> 1) / m.max(1, v.stakes / 2 - 1)), Z0, ztop + (v.roof ? H * 0.1 : -lr), 12, 8); }
  a.rect(cx - W * 0.5, YF, cx + W * 0.5, YB, 'EQUIP'); for (let c = 1; c < v.cols; c++) a.line(cx - W * 0.5 + W * c / v.cols, YF, cx - W * 0.5 + W * c / v.cols, YB, 'EQUIP-DETAIL');
  a.log('Added ' + rows + ' staggered rows of logs with end grain rings, gaps between them' + (v.roof ? ', a plank roof' : '') + (v.stakes ? ' and ' + v.stakes + ' retaining stakes' : '') + ' (plan and 3D).');
}
const woodpiles = fam({ cat: 'nature/wildlife', title: 'Generic log pile wildlife habitat', desc: (v) => `Log pile habitat, ${v.sf}: ${v.rows} staggered rows of logs laid lengthwise with gaps for small animals${v.roof ? ', a plank roof' : ''}${v.stakes ? ' and retaining stakes' : ''}.`, build: woodpile, vs: [
  ['3 rows, 4 ft long', 40, 48, 24, 0, { seed: 1, rows: 3, cols: 4, roof: 0, stakes: 2, sf: '3 rows by 4 ft' }], ['4 rows, 6 ft long', 56, 72, 32, 0, { seed: 2, rows: 4, cols: 5, roof: 0, stakes: 4, sf: '4 rows by 6 ft' }], ['5 rows, 8 ft long, roofed', 66, 96, 44, 0, { seed: 3, rows: 5, cols: 6, roof: 1, stakes: 4, sf: '5 rows by 8 ft' }],
  ['6 rows, 10 ft long', 84, 120, 50, 0, { seed: 4, rows: 6, cols: 7, roof: 0, stakes: 6, sf: '6 rows by 10 ft' }], ['4 rows, 6 ft long, roofed', 56, 72, 38, 0, { seed: 5, rows: 4, cols: 5, roof: 1, stakes: 2, sf: '4 rows by 6 ft' }] ] });

/** An insect hotel: a timber frame on legs with a pitched roof and bays packed with reed tubes, a drilled log, pine cones, a perforated brick and straw. */
function insectHotel(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = rng(v.seed), lg = H * 0.1, zb = Z0 + lg, zr = Z1 - H * 0.16, t = W * 0.02, bw = (W - 2 * t) / v.cols, bh = (zr - zb - t) / v.rows;
  for (const x of [X0 + W * 0.06, X1 - W * 0.06]) for (const y of [YF + D * 0.2, YB - D * 0.2]) a.box(x - t, y - t, Z0, x + t, y + t, zb);
  a.box(X0, YF, zb, X1, YB, zb + t); a.box(X0, YB - t, zb, X1, YB, zr); a.box(X0, YF, zb, X0 + t, YB, zr); a.box(X1 - t, YF, zb, X1, YB, zr);
  for (let r = 1; r <= v.rows; r++) a.box(X0, YF, zb + bh * r, X1, YB, zb + bh * r + t);
  for (let c = 1; c < v.cols; c++) a.box(X0 + t + bw * c - t / 2, YF, zb, X0 + t + bw * c + t / 2, YB, zr);
  prismX(a, [[YF - D * 0.12, zr], [YB + D * 0.12, zr], [YB + D * 0.12, zr + H * 0.05], [(YF + YB) / 2, Z1], [YF - D * 0.12, zr + H * 0.05]].reverse(), X0 - W * 0.04, X1 + W * 0.04);
  const kinds = ['reed', 'log', 'cone', 'brick', 'straw', 'bark'];
  for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) {
    const kind = kinds[(r * 2 + c + v.seed) % kinds.length], x0 = X0 + t + bw * c + 6, x1 = X0 + t + bw * (c + 1) - 6, z0 = zb + t + bh * r + 6, z1 = zb + bh * (r + 1) - 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (kind === 'reed') { const n = 4, rd = (x1 - x0) / (n * 2 + 1); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { a.tube([[x0 + rd * (1 + 2 * i), YF + 6, z0 + (z1 - z0) * (j + 0.5) / 3], [x0 + rd * (1 + 2 * i), YB - 4, z0 + (z1 - z0) * (j + 0.5) / 3]], [rd * 0.85, rd * 0.85], 6); } }
    else if (kind === 'log') { a.box(x0, YF + 10, z0, x1, YB - 4, z1); for (let i = 0; i < 6; i++) { const hx = x0 + (x1 - x0) * (0.2 + 0.6 * (i % 3) / 2), hz = z0 + (z1 - z0) * (0.3 + 0.4 * (i >> 1) / 2); a.tube([[hx, YF + 4, hz], [hx, YF + 14, hz]], [4 + (i % 3) * 1.5, 4 + (i % 3) * 1.5], 8); } }
    else if (kind === 'cone') { for (let i = 0; i < 4; i++) a.cone(x0 + (x1 - x0) * (0.15 + 0.23 * i), YF + (YB - YF) * 0.5, z0, z0 + (z1 - z0) * 0.7, (x1 - x0) * 0.1, (x1 - x0) * 0.02, 7); a.box(x0, YB - 20, z0, x1, YB - 4, z1); }
    else if (kind === 'brick') { a.box(x0 + 2, YF + 12, z0, x1 - 2, YB - 6, z1); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const hx = x0 + (x1 - x0) * (0.18 + i * 0.21), hz = z0 + (z1 - z0) * (0.3 + j * 0.4); a.tube([[hx, YF + 6, hz], [hx, YF + 14, hz]], [4, 4], 6); } }
    else if (kind === 'straw') { for (let i = 0; i < 9; i++) { const sx = x0 + (x1 - x0) * (i + 0.5) / 9; a.tube([[sx, YF + 6, mz + (i % 2 ? 6 : -6)], [sx + 2, YB - 6, mz + (i % 3 - 1) * 14]], [(x1 - x0) * 0.055, (x1 - x0) * 0.05], 5); } }
    else { for (let i = 0; i < 4; i++) a.box(x0 + (x1 - x0) * i / 4 + 2, YF + 8, z0, x0 + (x1 - x0) * (i + 0.9) / 4, YB - 6, z0 + (z1 - z0) * (0.55 + 0.4 * ((i * 7 + r) % 3) / 2)); }
  }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(X0 - W * 0.04, YF - D * 0.12, X1 + W * 0.04, YB + D * 0.12, 'EQUIP-DETAIL');
  a.log('Added the timber frame on four legs, a pitched roof with overhang and ' + v.cols * v.rows + ' bays filled with reed tubes, drilled logs, pine cones, a perforated brick, straw and bark (plan and 3D).');
}
const hotels = fam({ cat: 'nature/wildlife', title: 'Generic insect hotel', desc: (v) => `Insect hotel, ${v.sf}: a timber frame on four legs with a pitched roof and ${v.cols * v.rows} bays packed with reed tubes, drilled logs, pine cones, a perforated brick, straw and bark.`, build: insectHotel, vs: [
  ['2 by 2 bays, small', 16, 8, 24, 0, { seed: 1, cols: 2, rows: 2, sf: '2 by 2 bays' }], ['3 by 2 bays', 24, 9, 26, 0, { seed: 2, cols: 3, rows: 2, sf: '3 by 2 bays' }], ['3 by 3 bays', 28, 10, 34, 0, { seed: 3, cols: 3, rows: 3, sf: '3 by 3 bays' }],
  ['4 by 3 bays', 38, 11, 38, 0, { seed: 4, cols: 4, rows: 3, sf: '4 by 3 bays' }], ['5 by 4 bays, large', 56, 14, 56, 0, { seed: 5, cols: 5, rows: 4, sf: '5 by 4 bays' }] ] });

export default [seaStacks, tors, pavements, caves, cobbles, olives, yuccas, bananas, saplings, mangroves, rootPlates, weirs, tidalPools, sinkholes, marshes, swales,
  cats, wolves, llamas, rams, lions, penguins, nests, antHills, woodpiles, hotels];
