/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, printing: scanner, clay, fume and arm rigs, more printed parts, desk fixtures and calibration prints. Original geometry; generic shapes, no maker or model. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, TAU = m.PI * 2;
const mm = (n) => n / IN;

// ------------------------------------------------------------------------------------------ helpers (copied from round 6)
const MAP = { z: (u, v, w) => [u, v, w], y: (u, v, w) => [u, w, v], x: (u, v, w) => [w, u, v] };
/** a ring (or arc ring, or disc with ri = 0) about an axis, centred at (c1, c2), between axial positions l0 and l1 */
function ring(a, ax, c1, c2, l0, l1, ri, ro, seg = 12, a0 = 0, a1 = TAU) {
  const M = MAP[ax], full = m.abs(a1 - a0 - TAU) < 1e-6, n = full ? seg : m.max(2, m.ceil((seg * (a1 - a0)) / TAU));
  const P = (r, k, w) => { const t = a0 + ((a1 - a0) * k) / n; return M(c1 + r * m.cos(t), c2 + r * m.sin(t), w); };
  for (let k = 0; k < n; k++) {
    a.t.push([P(ro, k, l0), P(ro, k + 1, l0), P(ro, k + 1, l1)], [P(ro, k, l0), P(ro, k + 1, l1), P(ro, k, l1)]);
    if (ri > 0) a.t.push([P(ri, k, l0), P(ri, k + 1, l1), P(ri, k + 1, l0)], [P(ri, k, l0), P(ri, k, l1), P(ri, k + 1, l1)]);
    a.t.push([P(ri, k, l1), P(ro, k, l1), P(ro, k + 1, l1)], [P(ri, k, l1), P(ro, k + 1, l1), P(ri, k + 1, l1)]);
    a.t.push([P(ri, k, l0), P(ro, k + 1, l0), P(ro, k, l0)], [P(ri, k, l0), P(ri, k + 1, l0), P(ro, k + 1, l0)]);
  }
  if (!full) for (const k of [0, n]) a.t.push([P(ri, k, l0), P(ro, k, l0), P(ro, k, l1)], [P(ri, k, l0), P(ro, k, l1), P(ri, k, l1)]);
}
/** a plate (u0..u1, v0..v1, thickness w0..w1) with round holes */
function plateH(a, ax, u0, v0, u1, v1, w0, w1, holes = [], seg = 10) {
  const M = MAP[ax];
  const box = (p0, q0, r0, p1, q1, r1) => { const A = M(p0, q0, r0), C = M(p1, q1, r1); a.box(m.min(A[0], C[0]), m.min(A[1], C[1]), m.min(A[2], C[2]), m.max(A[0], C[0]), m.max(A[1], C[1]), m.max(A[2], C[2])); };
  const hs = holes.map((h) => ({ ...h, s: h.r * 1.15 }));
  const us = [u0, u1]; for (const h of hs) us.push(h.u - h.s, h.u + h.s);
  us.sort((p, q) => p - q);
  for (let i = 0; i < us.length - 1; i++) {
    const ua = us[i], ub = us[i + 1]; if (ub - ua < 0.01) continue;
    const um = (ua + ub) / 2, cov = hs.filter((h) => um > h.u - h.s && um < h.u + h.s).sort((p, q) => p.v - q.v);
    let v = v0;
    for (const h of cov) { if (h.v - h.s > v) box(ua, v, w0, ub, h.v - h.s, w1); v = h.v + h.s; }
    if (v1 > v) box(ua, v, w0, ub, v1, w1);
  }
  for (const h of hs) ring(a, ax, h.u, h.v, w0, w1, h.r, h.s * 1.45, seg);
}
const hole = (u, v, r) => ({ u, v, r });
/** extrude a convex polygon [x, z] between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** extrude a convex polygon [y, z] between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
function spoolX(a, x, y, z, r, w) {
  ring(a, 'x', y, z, x - w / 2, x - w / 2 + 4, 0, r, 18); ring(a, 'x', y, z, x + w / 2 - 4, x + w / 2, 0, r, 18);
  ring(a, 'x', y, z, x - w / 2 + 4, x + w / 2 - 4, r * 0.38, r * 0.8, 16);
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
function spoolY(a, x, y0, y1, z, r) {
  ring(a, 'y', x, z, y0, y0 + 4, 0, r, 18); ring(a, 'y', x, z, y1 - 4, y1, 0, r, 18);
  ring(a, 'y', x, z, y0 + 4, y1 - 4, r * 0.38, r * 0.8, 16);
  a.circ(x, (y0 + y1) / 2, 0.01, 'EQUIP-DETAIL');
}
function spoolZ(a, x, y, z0, r, h) {
  ring(a, 'z', x, y, z0, z0 + 4, 0, r, 18); ring(a, 'z', x, y, z0 + h - 4, z0 + h, 0, r, 18);
  ring(a, 'z', x, y, z0 + 4, z0 + h - 4, r * 0.38, r * 0.8, 16);
  a.circ(x, y, r, 'EQUIP-DETAIL'); a.circ(x, y, r * 0.38, 'EQUIP-DETAIL');
}
/** a hot end hanging from z (top) at (x, y); nozzle tip at z - 142 s */
function hotend(a, x, y, z, s = 1) {
  a.box(x - 30 * s, y - 14 * s, z - 70 * s, x + 30 * s, y + 14 * s, z); a.box(x - 22 * s, y - 50 * s, z - 70 * s, x + 22 * s, y - 14 * s, z - 28 * s);
  a.cyl(x, y - 30 * s, z - 105 * s, z - 70 * s, 12 * s, 10); a.box(x - 12 * s, y - 42 * s, z - 125 * s, x + 12 * s, y - 18 * s, z - 105 * s);
  a.cone(x, y - 30 * s, z - 142 * s, z - 125 * s, 1.5 * s, 7 * s, 8);
  a.rect(x - 30 * s, y - 50 * s, x + 30 * s, y + 14 * s, 'EQUIP-DETAIL');
}
const ext = (a, x0, y0, z0, x1, y1, z1) => a.box(x0, y0, z0, x1, y1, z1);
/** an open hinged hood at the back (as in round 6) */
function openLid(a, x0, x1, hy, hz, depth, height, theta) {
  const th = (theta * m.PI) / 180, f = [-m.cos(th), m.sin(th)], u = [m.sin(th), m.cos(th)];
  const P = (al, up) => [hy + al * f[0] + up * u[0], hz + al * f[1] + up * u[1]];
  prismX(a, [P(0, 0), P(depth, 0), P(depth, height), P(0, height)], x0, x0 + 8);
  prismX(a, [P(0, 0), P(depth, 0), P(depth, height), P(0, height)], x1 - 8, x1);
  prismX(a, [P(0, height - 8), P(depth, height - 8), P(depth, height), P(0, height)], x0, x1);
  prismX(a, [P(depth - 8, 0), P(depth, 0), P(depth, height), P(depth - 8, height)], x0, x1);
}
/** a hexagonal solid prism about z */
function hexZ(a, cx, cy, z0, z1, r) { a.prism([0, 1, 2, 3, 4, 5].map((i) => [cx + r * m.cos((i * m.PI) / 3), cy + r * m.sin((i * m.PI) / 3)]), z0, z1); }
/** four feet at the corners */
function feet(a, inset, h, r) { const { X0, X1, YF, YB, Z0 } = a; for (const x of [X0 + inset, X1 - inset]) for (const y of [YF + inset, YB - inset]) a.cyl(x, y, Z0, Z0 + h, r, 8); }
/** a rotated rectangle (length l along angle g, width w) at (x, y) as a convex prism */
function bar(a, x, y, g, l0, l1, w, z0, z1) {
  const c = m.cos(g), s = m.sin(g), P = (l, k) => [x + l * c - k * s, y + l * s + k * c];
  a.prism([P(l0, -w / 2), P(l1, -w / 2), P(l1, w / 2), P(l0, w / 2)], z0, z1);
}


// ------------------------------------------------------------------------------------------ printers
function scanner(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx } = a, pr = (v.plat * IN) / 2, pcy = YF + pr + 16, bz = Z0 + 22, zc = bz + H * 0.52;
  a.outline();
  a.box(X0 + 4, YF + 4, Z0 + 6, X1 - 4, YB - 4, bz); feet(a, 14, 6, 8);
  ring(a, 'z', cx, pcy, bz, bz + 10, 0, pr, 28); ring(a, 'z', cx, pcy, bz + 10, bz + 13, pr * 0.86, pr, 28);
  for (let i = 0; i < 12; i++) { const t = (i * TAU) / 12; a.box(cx + pr * 0.93 * m.cos(t) - 1.5, pcy + pr * 0.93 * m.sin(t) - 1.5, bz + 13, cx + pr * 0.93 * m.cos(t) + 1.5, pcy + pr * 0.93 * m.sin(t) + 1.5, bz + 15); }
  a.cone(cx, pcy, bz + 13, bz + 13 + H * 0.28, pr * 0.4, pr * 0.2, 14); a.cone(cx, pcy, bz + 13 + H * 0.28, bz + 13 + H * 0.36, pr * 0.2, pr * 0.1, 12);
  a.box(cx - 20, YB - 46, bz, cx + 20, YB - 10, Z1 - 8); a.box(cx - 4, YB - 52, bz + 20, cx + 4, YB - 46, Z1 - 24);
  a.box(cx - 32, YB - 58, zc - 22, cx + 32, YB - 40, zc + 22);
  const cy0 = m.max(YF + 40, pcy - 8);
  a.box(cx - 8, cy0 + 10, zc - 8, cx + 8, YB - 46, zc + 8);
  a.box(cx - 22, cy0 - 14, zc - 26, cx + 22, cy0 + 22, zc + 12); a.ycyl(cy0 - 30, cy0 - 14, cx, zc - 8, 12, 10);
  for (const s of [-1, 1]) { const x = s < 0 ? X0 + 10 : X1 - 18; a.box(x, pcy - 3, bz, x + 8, pcy + 3, bz + H * 0.4); a.box(x - 4 * s, pcy - 36, bz + H * 0.4, x + 12 - 4 * s, pcy + 36, bz + H * 0.4 + 40); }
  a.rect(X0 + 10, pcy - 36, X0 + 18, pcy + 36, 'EQUIP-DETAIL'); a.rect(X1 - 18, pcy - 36, X1 - 10, pcy + 36, 'EQUIP-DETAIL');
  a.circ(cx, pcy, pr, 'EQUIP-DETAIL'); a.circ(cx, pcy, pr * 0.4, 'EQUIP-DETAIL'); a.rect(cx - 22, cy0 - 14, cx + 22, cy0 + 22, 'EQUIP-DETAIL'); a.rect(cx - 20, YB - 46, cx + 20, YB - 10, 'EQUIP-DETAIL');
  a.log('Added the base with feet, a round turntable with a marked rim and a sample vase, a rear column with a rail and carriage, an arm carrying a camera with a lens, and two upright lamp panels at the sides (plan and 3D).');
}

function clayPrinter(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, p = 24, bt = 30, pr = (v.plat * IN) / 2, ztop = Z1 - 60, bz = Z0 + bt + 8, n = m.max(3, m.floor((H * 0.3) / 12));
  a.outline();
  a.box(X0, YF, Z0 + 8, X1, YB, Z0 + bt); feet(a, 20, 8, 10);
  for (const [x, y] of [[X0 + 10, YF + 10], [X1 - 10 - p, YF + 10], [X0 + 10, YB - 10 - p], [X1 - 10 - p, YB - 10 - p]]) ext(a, x, y, Z0 + bt, x + p, y + p, ztop);
  for (const y of [YF + 10, YB - 10 - p]) ext(a, X0 + 10, y, ztop - p, X1 - 10, y + p, ztop);
  for (const x of [X0 + 10, X1 - 10 - p]) ext(a, x, YF + 10, ztop - p, x + p, YB - 10, ztop);
  ring(a, 'z', cx, cy, Z0 + bt, bz, 0, pr + 6, 24); ring(a, 'z', cx, cy, bz, bz + 5, 0, pr, 24);
  for (let k = 0; k < n; k++) ring(a, 'z', cx, cy, bz + 5 + k * 12, bz + 5 + k * 12 + 10, pr * 0.5 - 5 + (k % 3), pr * 0.5 + 2 + (k % 3), 18);
  a.box(X0 + 10, cy - 14, ztop - p - 60, X1 - 10, cy + 14, ztop - p - 30);
  const hx = cx + pr * 0.1;
  a.box(hx - 30, cy - 30, ztop - p - 140, hx + 30, cy + 30, ztop - p - 60);
  a.cyl(hx, cy, ztop - p - 60, Z1 - 6, 20, 14); a.cyl(hx, cy, Z1 - 6, Z1, 24, 14); a.cone(hx, cy, bz + 5 + n * 12 + 4, ztop - p - 140, 2, 12, 10);
  a.tube([[hx, cy, Z1 - 3], [hx, YB - 40, Z1 - 3], [X1 - 60, YB - 40, Z1 - 3], [X1 - 60, YB - 40, Z0 + bt + 60]], [4, 4, 4, 4], 8);
  a.box(X1 - 110, YB - 80, Z0 + bt, X1 - 14, YB - 20, Z0 + bt + 60); a.cyl(X1 - 62, YB - 50, Z0 + bt + 60, Z0 + bt + 72, 9, 10);
  a.circ(cx, cy, pr, 'EQUIP-DETAIL'); a.circ(hx, cy, 20, 'EQUIP-DETAIL'); a.rect(X1 - 110, YB - 80, X1 - 14, YB - 20, 'EQUIP-DETAIL');
  a.log('Added a base with feet, four corner posts with a top frame, a round build plate with a coiled clay pot of ' + n + ' courses, a paste barrel with end cap and nozzle on a cross beam, an air line to a regulator box (plan and 3D).');
}

function fumeExtractor(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, t = 6, f = v.fans, fw = (W - 40) / f, fr = m.min(fw, D) * 0.34, fz = Z0 + H * 0.55;
  a.outline();
  feet(a, 14, 8, 9);
  a.box(X0, YF, Z0 + 8, X1, YB, Z0 + 14); a.box(X0, YB - t, Z0 + 14, X1, YB, Z1 - 20); a.box(X0, YF, Z0 + 14, X0 + t, YB, Z1 - 20); a.box(X1 - t, YF, Z0 + 14, X1, YB, Z1 - 20);
  a.box(X0, YF, Z1 - 26, X1, YB, Z1 - 20);
  a.box(X0 + t, YF, Z0 + 14, X1 - t, YF + 8, Z0 + 24); a.box(X0 + t, YF, Z1 - 36, X1 - t, YF + 8, Z1 - 20);
  for (let k = 0; k < 9; k++) { const z = Z0 + 36 + k * ((Z1 - Z0 - 90) / 8); a.box(X0 + t, YF + 2, z, X1 - t, YF + 8, z + 5); }
  a.box(X0 + t, YF + 8, Z0 + 24, X1 - t, YF + 22, Z1 - 36);
  for (let i = 0; i < f; i++) { const x = X0 + 20 + fw * (i + 0.5); ring(a, 'y', x, fz, YB - t - 20, YB - t, fr * 0.8, fr, 18); a.ycyl(YB - t - 18, YB - t - 4, x, fz, fr * 0.22, 8); for (let b = 0; b < 5; b++) { const g = (b * TAU) / 5; a.tube([[x, YB - t - 12, fz], [x + fr * 0.75 * m.cos(g), YB - t - 12, fz + fr * 0.75 * m.sin(g)]], [4, 2], 6); } a.cyl(x, YB - 12, Z1 - 20, Z1 - 4, fr * 0.7, 14); a.circ(x, YB - 12, fr * 0.7, 'EQUIP-DETAIL'); }
  a.box(X1 - 60, YF + 30, Z1 - 20, X1 - 20, YF + 50, Z1 - 12);
  a.rect(X0 + t, YF, X1 - t, YF + 22, 'EQUIP-DETAIL'); a.line(X0 + t, YB - t, X1 - t, YB - t, 'EQUIP-DETAIL');
  a.log('Added a cabinet on feet with a slatted front grille, a thick carbon filter pack behind it, ' + f + ' fan' + (f > 1 ? 's' : '') + ' with five blades in a rear shroud, round exhaust outlets on top and a small control switch (plan and 3D).');
}

function printArm(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, bt = 40, rb = m.min(D * 0.14, 60), bx = X0 + W * 0.22, by = cy, l1 = v.reach * IN * 0.55, l2 = v.reach * IN * 0.45, zs = Z0 + bt + 30;
  a.outline();
  a.box(X0, YF, Z0 + 10, X1, YB, Z0 + bt); feet(a, 18, 10, 10);
  a.cyl(bx, by, Z0 + bt, Z0 + bt + 30, rb * 1.3, 16); a.cyl(bx, by, zs, zs + H * 0.28, rb, 16); a.cyl(bx, by, zs + H * 0.28, zs + H * 0.28 + 20, rb * 0.8, 14);
  const e1 = [bx + l1 * 0.82, by], zj = zs + H * 0.36;
  a.tube([[bx, by, zj], [e1[0], e1[1], zj]], [rb * 0.7, rb * 0.55], 12);
  a.cyl(e1[0], e1[1], zj - 16, zj + 16, rb * 0.6, 12);
  const e2x = e1[0] + l2 * 0.5, zw = zj - H * 0.18;
  a.tube([[e1[0], e1[1], zj], [e2x, e1[1], zw]], [rb * 0.5, rb * 0.35], 10);
  a.cyl(e2x, e1[1], zw - 40, zw + 10, rb * 0.34, 10); a.cone(e2x, e1[1], zw - 66, zw - 40, 3, rb * 0.34, 8);
  const pr = m.min((X1 - e2x) - 30, D * 0.4, v.reach * IN * 0.3);
  const px = e2x, pyc = e1[1];
  ring(a, 'z', px, pyc, Z0 + bt, Z0 + bt + 14, 0, m.max(20, pr), 22); ring(a, 'z', px, pyc, Z0 + bt + 14, Z0 + bt + 18, 0, m.max(20, pr) - 4, 22);
  a.box(X0 + 14, YF + 10, Z0 + bt, X0 + 90, YF + 70, Z0 + bt + 50); a.box(X1 - 90, YB - 70, Z0 + bt, X1 - 14, YB - 14, Z0 + bt + 80); a.cone(X1 - 52, YB - 42, Z0 + bt + 80, Z0 + bt + 130, 40, 12, 12);
  a.tube([[X1 - 52, YB - 42, Z0 + bt + 126], [bx - rb, YB - 30, zj + 40], [bx, by, zj - 10]], [3, 3, 3], 6);
  a.circ(bx, by, rb * 1.3, 'EQUIP-DETAIL'); a.line(bx, by, e1[0], e1[1], 'EQUIP-DETAIL'); a.circ(e2x, e1[1], m.max(20, pr), 'EQUIP-DETAIL'); a.rect(X1 - 90, YB - 70, X1 - 14, YB - 14, 'EQUIP-DETAIL');
  void Z1;
  a.log('Added a base plate on feet, a turret with a column and shoulder joint, two tapered links with an elbow, a wrist with a nozzle, a round build plate with a printed ring, a controller box and a feed hopper with a hose to the shoulder (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ printed parts
function beltTensioner(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, wall = W * 0.18, ir = m.min(H * 0.36, D * 0.3), iz = Z0 + H * 0.52;
  a.outline();
  plateH(a, 'z', X0, YF, X1, YB, Z0, Z0 + H * 0.2, [hole(X0 + W * 0.14, cy, W * 0.045), hole(X1 - W * 0.14, cy, W * 0.045)]);
  for (const s of [-1, 1]) { const x0 = s < 0 ? cx - W * 0.2 : cx + W * 0.2 - wall * 0.6; a.box(x0, YF + D * 0.1, Z0 + H * 0.2, x0 + wall * 0.6, YB - D * 0.1, Z1); }
  a.xcyl(cx - W * 0.2, cx + W * 0.2, cy, iz, ir * 0.18, 10);
  ring(a, 'x', cy, iz, cx - W * 0.12, cx + W * 0.12, ir * 0.3, ir, 20); ring(a, 'x', cy, iz, cx - W * 0.14, cx - W * 0.12, ir * 0.3, ir * 1.1, 20); ring(a, 'x', cy, iz, cx + W * 0.12, cx + W * 0.14, ir * 0.3, ir * 1.1, 20);
  a.box(cx - W * 0.2, YB - D * 0.1, Z0 + H * 0.2, cx + W * 0.2, YB, Z0 + H * 0.2 + H * 0.5); hexZ(a, cx, YB - D * 0.1 - D * 0.1, Z0 + H * 0.2, Z0 + H * 0.2 + H * 0.12, D * 0.08);
  a.circ(cx, cy, ir, 'EQUIP-DETAIL'); a.rect(cx - W * 0.2, YF + D * 0.1, cx + W * 0.2, YB - D * 0.1, 'EQUIP-DETAIL');
  a.log('Added a base plate with two mounting holes, two upright cheeks, an idler pulley with a hub and two flanges on an axle, a rear screw boss and a hex pocket (plan and 3D).');
}

function wingNut(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, hr = D * 0.3, wh = H * 0.82, th = W * 0.09;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + H * 0.5, v.bore, hr, 20); ring(a, 'z', cx, cy, Z0, Z0 + H * 0.12, v.bore, hr * 1.18, 20);
  for (const s of [-1, 1]) {
    const xi = cx + s * hr * 0.7, xo = cx + s * (W / 2 - 1), q = [[xi, Z0 + H * 0.15], [xo, Z0 + H * 0.45], [xo - s * 3, Z0 + wh], [xi, Z0 + H * 0.5]];
    prismY(a, s < 0 ? q.slice().reverse() : q, cy - th / 2, cy + th / 2);
  }
  a.circ(cx, cy, hr, 'EQUIP-DETAIL'); a.circ(cx, cy, v.bore, 'EQUIP-DETAIL'); a.rect(X0, cy - th / 2, X1, cy + th / 2, 'EQUIP-DETAIL');
  a.log('Added a round hub with a flared base and a threaded bore and two flat wings sweeping out and up from it (plan and 3D).');
}

function hoseClamp(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, ro = D / 2 - 1, wt = v.wall, lx = 12;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + H, ro - wt, ro, 28, -m.PI / 2 + 0.28, -m.PI / 2 + TAU - 0.28);
  for (const s of [-1, 1]) { const x = cx + s * lx; a.box(x - 4, YF, Z0, x + 4, cy - ro + 3, Z0 + H); }
  a.xcyl(cx - lx - 8, cx + lx + 8, YF + 5, Z0 + H * 0.5, v.bolt, 10); for (const sx of [-1, 1]) a.box(cx + sx * (lx + 8) - 3, YF + 1, Z0 + H * 0.5 - 5, cx + sx * (lx + 8) + 3, YF + 9, Z0 + H * 0.5 + 5);
  for (let k = 0; k < 6; k++) { const t = -0.2 + k * 0.62 + 1.2; a.box(cx + (ro - wt - 1) * m.cos(t) - 1, cy + (ro - wt - 1) * m.sin(t) - 1, Z0, cx + (ro - wt - 1) * m.cos(t) + 1, cy + (ro - wt - 1) * m.sin(t) + 1, Z0 + H); }
  a.circ(cx, cy, ro, 'EQUIP-DETAIL'); a.circ(cx, cy, ro - wt, 'EQUIP-DETAIL'); a.rect(cx - lx - 4, YF, cx + lx + 4, cy - ro + 3, 'EQUIP-DETAIL'); void Z1; void X0; void X1; void YF; void W;
  a.log('Added an open strap ring with inner grip ribs, two lugs at the gap and a bolt through them (plan and 3D).');
}

function lithoFrame(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = D * 0.5, b = 12, py = YB - D * 0.5, fr = m.min(W, H) * 0.07;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + b);
  a.frame(X0, Z0 + b, X1, Z1, py, py + t, fr);
  a.box(X0 + fr, py + t * 0.35, Z0 + b + fr, X1 - fr, py + t * 0.65, Z1 - fr);
  const nx = v.relief, cw = (W - 2 * fr) / nx;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nx; k++) { const hh = 1 + ((i * 3 + k * 5) % 4) * 0.8; a.box(X0 + fr + i * cw, py + t * 0.35 - hh, Z0 + b + fr + k * ((H - b - 2 * fr) / nx), X0 + fr + (i + 1) * cw - 0.5, py + t * 0.35, Z0 + b + fr + (k + 1) * ((H - b - 2 * fr) / nx) - 0.5); }
  for (const x of [X0 + W * 0.2, X1 - W * 0.2 - 8]) prismX(a, [[py + t, Z0 + b], [YB, Z0 + b], [py + t, Z0 + b + H * 0.4]], x, x + 8);
  a.rect(X0 + fr, py, X1 - fr, py + t, 'EQUIP-DETAIL');
  a.log('Added a footed base, an upright frame with a thin panel in it carrying a grid of ' + nx * nx + ' raised cells of different depth, and two rear braces (plan and 3D).');
}

function bevelPair(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, r1 = m.min(W * 0.2, H * 0.3), r2 = r1 * 0.8, n = v.teeth;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.1);
  const g1x = X0 + r1 + 4, g1z = Z0 + H * 0.1;
  a.cone(g1x, cy, g1z, g1z + H * 0.22, r1, r1 * 0.7, 20); a.cyl(g1x, cy, g1z + H * 0.22, Z1 - 4, r1 * 0.2, 10);
  for (let i = 0; i < n; i++) { const t = (i * TAU) / n, rr = r1 * 0.93; a.box(g1x + rr * m.cos(t) - 2, cy + rr * m.sin(t) - 2, g1z + H * 0.03, g1x + rr * m.cos(t) + 2, cy + rr * m.sin(t) + 2, g1z + H * 0.2); }
  const g2z = g1z + H * 0.5, g2x = g1x + r1 + 10;
  ring(a, 'x', cy, g2z, g2x, g2x + r2 * 0.5, 0, r2, 20); a.xcyl(g2x + r2 * 0.5, X1 - 4, cy, g2z, r2 * 0.2, 10);
  for (let i = 0; i < n; i++) { const t = (i * TAU) / n; a.box(g2x, cy + r2 * 0.95 * m.cos(t) - 2, g2z + r2 * 0.95 * m.sin(t) - 2, g2x + r2 * 0.5, cy + r2 * 0.95 * m.cos(t) + 2, g2z + r2 * 0.95 * m.sin(t) + 2); }
  a.box(X1 - 4 - r2 * 0.5, cy - r2 * 0.3, g1z, X1 - 4, cy + r2 * 0.3, g2z + r2 * 0.2);
  a.circ(g1x, cy, r1, 'EQUIP-DETAIL'); a.rect(g2x, cy - r2, X1 - 4, cy + r2, 'EQUIP-DETAIL');
  void YF; void YB; void D;
  a.log('Added a base plate, a toothed tapered gear on a vertical shaft and a second toothed disc gear on a horizontal shaft beside it, ' + n + ' teeth each (plan and 3D).');
}

function gripHandle(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, r = D / 2 - 1;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + 6, v.bore, r * 0.85, 20);
  for (let k = 0; k < v.rings; k++) { const z0 = Z0 + 6 + (k * (H - 14)) / v.rings; ring(a, 'z', cx, cy, z0, z0 + (H - 14) / v.rings * 0.62, v.bore, r * (0.8 + 0.05 * m.abs(k - v.rings / 2) / v.rings * 2), 18); }
  a.cyl(cx, cy, Z0 + 6, Z1 - 8, v.bore + 3, 12);
  ring(a, 'z', cx, cy, Z1 - 8, Z1, v.bore, r, 20); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.circ(cx, cy, v.bore, 'EQUIP-DETAIL');
  void X0; void X1; void YF; void YB; void W;
  a.log('Added a core with a bore, a flared foot, ' + v.rings + ' finger rings along the grip and a round end cap (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ fixtures
function headphoneStand(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, br = m.min(W, D) / 2 - 1, pr = v.post;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + 10, 0, br, 24); ring(a, 'z', cx, cy, Z0 + 10, Z0 + 16, 0, br * 0.9, 24);
  a.cyl(cx, cy, Z0 + 16, Z1 - 70, pr, 12);
  const tz = Z1 - 70, hw = W * 0.4;
  a.cone(cx, cy, tz, tz + 30, pr, pr * 1.6, 12);
  prismX(a, [[cy - pr * 3, tz + 30], [cy + pr * 3, tz + 30], [cy + pr * 2, Z1], [cy - pr * 2, Z1]], cx - hw, cx + hw);
  prismX(a, [[cy - pr * 2, tz + 44], [cy + pr * 2, tz + 44], [cy + pr * 1.6, Z1 - 8], [cy - pr * 1.6, Z1 - 8]], cx - hw + 8, cx + hw - 8);
  a.circ(cx, cy, br, 'EQUIP-DETAIL'); a.circ(cx, cy, pr, 'EQUIP-DETAIL'); a.rect(cx - hw, cy - pr * 3, cx + hw, cy + pr * 3, 'EQUIP-DETAIL'); void X0; void X1; void YF; void YB;
  a.log('Added a round base with a stepped foot, a tapering post and a wide padded crossbar head with a recess (plan and 3D).');
}

function plantPot(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, R = W / 2 - 1, wt = v.wall, sh = H * 0.14, ptop = R * 0.92, pbot = R * 0.62;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + 4, 0, R, 24); ring(a, 'z', cx, cy, Z0 + 4, Z0 + sh, R - 4, R, 24);
  const n = 8;
  for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, r0 = pbot + (ptop - pbot) * t0, r1 = pbot + (ptop - pbot) * t1, z0 = Z0 + sh * 0.7 + (H - sh * 0.7 - 10) * t0, z1 = Z0 + sh * 0.7 + (H - sh * 0.7 - 10) * t1;
    a.tube([[cx, cy, z0], [cx, cy, z1]], [r0, r1], 24); }
  a.cone(cx, cy, Z0 + sh * 0.7 + 4, Z1 - 10, pbot - wt, ptop - wt, 24);
  ring(a, 'z', cx, cy, Z1 - 12, Z1, ptop - wt, ptop + 5, 24);
  for (let k = 0; k < v.feet; k++) { const t = (k * TAU) / v.feet; a.cyl(cx + (pbot - 10) * m.cos(t), cy + (pbot - 10) * m.sin(t), Z0 + 4, Z0 + sh * 0.7 + 2, 5, 8); }
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, ptop, 'EQUIP-DETAIL'); void X0; void X1; void YF; void YB; void D;
  a.log('Added a saucer with a raised lip, a tapering pot on ' + v.feet + ' small feet standing in it and a rolled rim (plan and 3D).');
}

function penCup(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, R = m.min(W, D) / 2 - 1, wt = 5;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + 6, 0, R, 6); ring(a, 'z', cx, cy, Z0 + 6, Z1, R - wt, R, 6);
  ring(a, 'z', cx, cy, Z1 - 8, Z1, R - wt - 2, R + 2, 6);
  for (let i = 0; i < v.pens; i++) { const t = (i * TAU) / v.pens + 0.3, rr = R * 0.45; a.cyl(cx + rr * m.cos(t), cy + rr * m.sin(t), Z0 + 8, Z1 + 0 - 1 - (i % 3) * 6 - 6, 4.2, 8); }
  for (let k = 0; k < 6; k++) { const t = (k * TAU) / 6 + 0.52; a.box(cx + R * m.cos(t) - 1, cy + R * m.sin(t) - 1, Z0 + H * 0.2, cx + R * m.cos(t) + 1, cy + R * m.sin(t) + 1, Z1 - 12); }
  a.poly([0, 1, 2, 3, 4, 5].map((i) => [cx + R * m.cos((i * m.PI) / 3), cy + R * m.sin((i * m.PI) / 3)]), 'EQUIP-DETAIL'); void X0; void X1; void YF; void YB; void W; void D;
  a.log('Added a six-sided cup with a solid floor, ribs up the faces, a rolled rim and ' + v.pens + ' pens standing in it (plan and 3D).');
}

function plateRack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, n = v.n, t = 8, pitch = (W - 2 * t) / n;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + 10);
  for (let i = 0; i <= n; i++) { const x = X0 + t + (pitch * i); a.box(x - 3, YF + 6, Z0 + 10, x + 3, YB - 6, Z1 - 20); }
  a.box(X0, YF, Z0 + 10, X0 + t, YB, Z1 - 10); a.box(X1 - t, YF, Z0 + 10, X1, YB, Z1 - 10);
  a.box(X0, YB - 8, Z0 + 10, X1, YB, Z1 - 4);
  for (let i = 0; i < n; i++) if (i % 3 !== 2) { const x = X0 + t + pitch * (i + 0.5); a.box(x - 1.6, YF + 14, Z0 + 12, x + 1.6, YB - 14, Z1 - 30); }
  for (let i = 0; i <= n; i++) a.line(X0 + t + pitch * i, YF + 6, X0 + t + pitch * i, YB - 6, 'EQUIP-DETAIL');
  a.log('Added a base, ' + (n + 1) + ' slot dividers, two end walls, a back wall and several flat build plates standing in the slots (plan and 3D).'); void cx; void cy; void D; void H;
}

function cableWinder(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, R = m.min(W, D) / 2 - 1, fh = 5;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + fh, 0, R, 22); ring(a, 'z', cx, cy, Z1 - fh, Z1, 0, R, 22);
  ring(a, 'z', cx, cy, Z0 + fh, Z1 - fh, 0, R * 0.38, 16);
  const n = v.coils;
  for (let k = 0; k < n; k++) { const z0 = Z0 + fh + ((Z1 - Z0 - 2 * fh) * k) / n; ring(a, 'z', cx, cy, z0 + 1, z0 + (Z1 - Z0 - 2 * fh) / n - 1, R * 0.38, R * 0.62, 18); }
  a.box(cx + R * 0.3, cy - 4, Z0 + fh, cx + R * 0.9, cy + 4, Z0 + fh + 5); a.tube([[cx + R * 0.9, cy, Z0 + fh + 3], [cx + R, cy, Z0 + fh + 3]], [3, 3], 6);
  for (const s of [-1, 1]) a.box(cx + s * R * 0.7 - 5, cy - 3, Z1 - fh, cx + s * R * 0.7 + 5, cy + 3, Z1);
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.38, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.62, 'EQUIP-DETAIL'); void X0; void X1; void YF; void YB; void W; void D; void H;
  a.log('Added two round flanges, a hub core, ' + n + ' wound cable turns, a cable slot with an exit end and two grip notches on the top flange (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ calibration
function holeTest(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a, n = v.n, pitch = (W - 8) / n, holes = [];
  a.outline();
  for (let i = 0; i < n; i++) { const r = ((v.d0 + (v.dd * i)) / 2); holes.push(hole(X0 + 4 + pitch * (i + 0.5), cy, r)); }
  plateH(a, 'z', X0, YF, X1, YB, Z0, Z0 + 4, holes, 14);
  a.box(X0, YB - 3, Z0 + 4, X1, YB, Z1); for (let i = 0; i <= n; i++) a.box(X0 + 4 + pitch * i - 1, YB - 5, Z0 + 4, X0 + 4 + pitch * i + 1, YB - 3, Z0 + (Z1 - Z0) * 0.6);
  for (const h of holes) a.circ(h.u, h.v, h.r, 'EQUIP-DETAIL');
  a.log('Added a flat plate with a back wall, tick ribs between the holes and a row of ' + n + ' round holes growing in diameter by ' + v.dd + ' mm each (plan and 3D).'); void D; void YB;
}

function glyphPlate(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, b = H * 0.3, rows = v.rows, rh = (D - 8) / rows;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + b);
  for (let r = 0; r < rows; r++) {
    const y0 = YF + 4 + rh * r, hh = (Z1 - Z0 - b) * (0.45 + 0.55 * (r + 1) / rows);
    const gl = m.floor((W - 12) / (rh * 0.75));
    for (let g = 0; g < gl; g++) {
      const x = X0 + 6 + g * (rh * 0.75), s = rh * 0.62, t = m.max(1.2, s * 0.2), k = (g + r) % 4;
      a.box(x, y0 + 1, Z0 + b, x + t, y0 + s, Z0 + b + hh);
      if (k === 0) a.box(x, y0 + 1, Z0 + b, x + s * 0.6, y0 + 1 + t, Z0 + b + hh);
      else if (k === 1) a.box(x, y0 + s - t, Z0 + b, x + s * 0.6, y0 + s, Z0 + b + hh);
      else if (k === 2) { a.box(x, y0 + s / 2 - t / 2, Z0 + b, x + s * 0.6, y0 + s / 2 + t / 2, Z0 + b + hh); a.box(x + s * 0.6 - t, y0 + 1, Z0 + b, x + s * 0.6, y0 + s, Z0 + b + hh); }
      else { a.box(x + s * 0.6 - t, y0 + 1, Z0 + b, x + s * 0.6, y0 + s, Z0 + b + hh); }
      a.rect(x, y0 + 1, x + s * 0.6, y0 + s, 'EQUIP-DETAIL');
    }
  }
  a.log('Added a base plate carrying ' + rows + ' rows of upright letter-like shapes, each row taller than the one before (plan and 3D).'); void cx; void cy; void YB;
}

function wobbleColumn(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, c = m.min(W, D) * 0.2, bt = 4, bands = v.bands;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + bt);
  a.box(cx - c, cy - c, Z0 + bt, cx + c, cy + c, Z1);
  for (let k = 1; k <= bands; k++) { const z = Z0 + bt + ((Z1 - Z0 - bt) * k) / (bands + 1); a.box(cx - c - 3, cy - c - 3, z, cx + c + 3, cy + c + 3, z + 3); }
  a.box(cx - c - 8, cy - c, Z0 + bt, cx - c, cy + c, Z0 + bt + H * 0.2); a.box(cx + c, cy - c, Z0 + bt, cx + c + 8, cy + c, Z0 + bt + H * 0.2);
  a.rect(cx - c, cy - c, cx + c, cy + c, 'EQUIP-DETAIL'); a.rect(cx - c - 3, cy - c - 3, cx + c + 3, cy + c + 3, 'EQUIP-DETAIL');
  a.log('Added a thin base plate, a tall square column with ' + bands + ' thin marker bands and two foot ribs (plan and 3D).'); void YB; void D; void X1;
}

function lAxisTest(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a, t = m.min(W, D) * 0.2, n = v.steps;
  a.outline();
  a.box(X0, YB - t, Z0, X1, YB, Z1); a.box(X0, YF, Z0, X0 + t, YB, Z1);
  for (let k = 0; k < n; k++) { const x = X0 + t + ((W - t) * (k + 0.5)) / n; a.box(x - 1, YB - t - (2 + k * 0.6), Z0, x + 1, YB - t, Z0 + (Z1 - Z0) * 0.6 + (k % 2) * 4); }
  for (let k = 0; k < n; k++) { const y = YF + ((D - t) * (k + 0.5)) / n; a.box(X0 + t, y - 1, Z0, X0 + t + 2 + k * 0.6, y + 1, Z0 + (Z1 - Z0) * 0.6 + (k % 2) * 4); }
  a.circ(X0 + t / 2, YB - t / 2, t * 0.2, 'EQUIP-DETAIL'); a.line(X0 + t, YF, X0 + t, YB - t, 'EQUIP-DETAIL'); a.line(X0 + t, YB - t, X1, YB - t, 'EQUIP-DETAIL');
  a.log('Added an L-shaped block with two arms at a right angle, each arm carrying ' + n + ' little ticks of growing length (plan and 3D).'); void cx; void cy;
}

function infillCubes(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, n = v.n, g = 6, cw = (W - g * (n + 1)) / n, cd = D - 2 * g, t = 2;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + 2);
  for (let i = 0; i < n; i++) {
    const x0 = X0 + g + (cw + g) * i, x1 = x0 + cw, y0 = YF + g, y1 = y0 + cd, dens = 2 + i + (v.extra || 0);
    a.box(x0, y0, Z0 + 2, x1, y1, Z0 + 4);
    a.box(x0, y0, Z0 + 4, x1, y0 + t, Z1); a.box(x0, y1 - t, Z0 + 4, x1, y1, Z1); a.box(x0, y0 + t, Z0 + 4, x0 + t, y1 - t, Z1); a.box(x1 - t, y0 + t, Z0 + 4, x1, y1 - t, Z1);
    for (let k = 1; k < dens; k++) { const x = x0 + ((x1 - x0) * k) / dens, y = y0 + ((y1 - y0) * k) / dens; a.box(x - 0.6, y0 + t, Z0 + 4, x + 0.6, y1 - t, Z1 - 3); a.box(x0 + t, y - 0.6, Z0 + 4, x1 - t, y + 0.6, Z1 - 3); }
    a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL');
  }
  a.log('Added a thin base with ' + n + ' open-topped square boxes in a row, each filled with an internal grid with more bars than the one before (plan and 3D).'); void cx; void cy; void H; void YB;
}

function spireTest(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, R = m.min(W, D) / 2 - 1, n = v.layers, lh = (H - 4) / n;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + 4, 0, R, 24);
  for (let k = 0; k < n; k++) { const f = 1 - k / n, r = R * (0.2 + 0.7 * f * f); ring(a, 'z', cx, cy, Z0 + 4 + k * lh, Z0 + 4 + (k + 1) * lh, r * 0.6, r, 22); }
  a.cyl(cx, cy, Z0 + 4, Z1 - 2, R * 0.08, 8);
  for (let q = 0; q < 4; q++) { const t = (q * TAU) / 4 + 0.78, zb = Z0 + 4 + H * (0.2 + 0.18 * q); a.tube([[cx + R * 0.08 * m.cos(t), cy + R * 0.08 * m.sin(t), zb], [cx + R * 0.7 * m.cos(t), cy + R * 0.7 * m.sin(t), zb]], [R * 0.04, R * 0.04], 6); }
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.2, 'EQUIP-DETAIL'); void X0; void X1; void YF; void YB; void Z1;
  a.log('Added a round base, a narrowing spire of ' + n + ' hollow rings on a thin core and four arms sticking out sideways at rising heights (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ families
const mmv = (arr, f) => arr.map((r) => f(...r));
const FAMS = [
  fam({ cat: 'printing/printers', title: 'Generic turntable 3D scanner rig',
    desc: (v) => `Scanner rig with a footed base, a ${v.plat} in marked turntable with a sample vase, a rear column with a rail, an arm carrying a camera and two lamp panels at the sides.`,
    vs: [4, 6, 8, 10, 12, 14].map((p) => [`${p} in turntable`, p + 3, p + 5, p * 0.9 + 9, 0, { plat: p }]), build: scanner }),
  fam({ cat: 'printing/printers', title: 'Generic clay paste 3D printer',
    desc: (v) => `Paste printer with four posts and a top frame, a ${v.plat} in round plate holding a coiled pot, a barrel with nozzle on a cross beam and an air line to a regulator box.`,
    vs: [5, 7, 9, 12, 15, 18].map((p) => [`${p} in plate`, p + 9, p + 9, p * 1.3 + 16, 0, { plat: p }]), build: clayPrinter }),
  fam({ cat: 'printing/printers', title: 'Generic printer fume extractor cabinet',
    desc: (v) => `Cabinet on feet with a slatted front grille, a filter pack, ${v.fans} fan${v.fans > 1 ? 's' : ''} in a rear shroud and round outlets on top.`,
    vs: [[6, 1, 6, 9], [8, 1, 7, 10], [10, 1, 8, 11], [12, 1, 9, 12], [14, 2, 9, 12], [18, 2, 10, 13], [24, 3, 10, 13], [30, 4, 11, 14]].map(([w, f, d, h]) => [`${f} fan, ${w} in wide`, w, d, h, 0, { fans: f }]), build: fumeExtractor }),
  fam({ cat: 'printing/printers', title: 'Generic robotic arm 3D printing cell',
    desc: (v) => `Printing cell on a base plate with a turret, shoulder column, two tapered links, a wrist with a nozzle, a round plate with a printed ring, a controller box and a hopper with a hose, ${v.reach} in reach.`,
    vs: [8, 10, 12, 14, 18, 22, 26, 30].map((r) => [`${r} in reach`, r * 1.4 + 6, r * 0.9 + 4, r + 7, 0, { reach: r }]), build: printArm }),
  fam({ cat: 'printing/parts', title: 'Generic printed belt tensioner',
    desc: 'Printed tensioner with a base plate and two mounting holes, two cheeks holding an idler pulley with two flanges on an axle, a rear screw boss and a hex pocket.',
    vs: [10, 12, 14, 16, 20, 24].map((i) => [`${i} mm idler`, mm(i * 3 + 30), mm(i * 1.7 + 12), mm(i * 2.4 + 16), 0, {}]), build: beltTensioner }),
  fam({ cat: 'printing/parts', title: 'Generic printed wing nut',
    desc: 'Printed wing nut with a round hub, a flared foot, a bore for a rod and two flat wings sweeping out and up.',
    vs: [3, 4, 5, 6, 8, 10].map((b) => [`for ${b} mm rod`, mm(b * 10 + 25), mm(b * 4.2 + 12), mm(b * 4 + 14), 0, { bore: b / 2 }]), build: wingNut }),
  fam({ cat: 'printing/parts', title: 'Generic printed hose clamp',
    desc: 'Printed open clamp ring with grip ribs inside, two lugs at the gap and a bolt through them.',
    vs: [20, 30, 40, 60, 80, 100].map((d) => [`${d} mm hose`, mm(d + 28), mm(d + 28), mm(d < 50 ? 12 : 18), 0, { wall: 2 + d / 25, bolt: 2 + d / 60 }]), build: hoseClamp }),
  fam({ cat: 'printing/parts', title: 'Generic printed lithophane frame',
    desc: (v) => `Footed frame with a thin panel carrying a grid of ${v.relief * v.relief} raised cells of different depth, with two rear braces.`,
    vs: [[4, 6], [5, 6], [6, 8], [8, 8], [10, 10], [12, 10]].map(([w, n]) => [`${w} in wide, ${n} by ${n} cells`, w, 1.2 + w * 0.12, w * 0.8 + 1, 0, { relief: n }]), build: lithoFrame }),
  fam({ cat: 'printing/parts', title: 'Generic printed bevel gear pair',
    desc: (v) => `Printed gear pair with a base plate, a toothed tapered gear on a vertical shaft and a toothed disc gear on a horizontal shaft, ${v.teeth} teeth each.`,
    vs: [[15, 12], [20, 16], [25, 20], [30, 24], [40, 30], [50, 36]].map(([r, t]) => [`${t} teeth`, mm(r * 5), mm(r * 2.2 + 8), mm(r * 5), 0, { teeth: t }]), build: bevelPair }),
  fam({ cat: 'printing/parts', title: 'Generic printed finger-ring grip handle',
    desc: (v) => `Printed grip with a bore, a flared foot, ${v.rings} finger rings along the grip and a round end cap.`,
    vs: [[20, 3, 60], [24, 4, 80], [28, 5, 100], [32, 6, 110], [36, 7, 125], [40, 8, 140]].map(([d, r, h]) => [`${d} mm, ${r} rings`, mm(d), mm(d), mm(h), 0, { rings: r, bore: 2 }]), build: gripHandle }),
  fam({ cat: 'printing/fixtures', title: 'Generic printed headphone stand',
    desc: 'Desk stand with a round stepped base, a tapering post and a wide padded crossbar head with a recess.',
    vs: [[6, 5, 10, 8], [7, 6, 11, 9], [8, 6, 12, 10], [8, 7, 13, 10], [9, 7, 14, 11], [10, 8, 15, 12]].map(([w, d, h, p]) => [`${h} in tall`, w, d, h, 0, { post: p }]), build: headphoneStand }),
  fam({ cat: 'printing/fixtures', title: 'Generic printed plant pot with saucer',
    desc: (v) => `Round pot with a rolled rim on ${v.feet} small feet standing in a saucer with a raised lip.`,
    vs: [2, 3, 4, 5, 6, 8].map((d) => [`${d} in pot`, d, d, d * 0.9 + 1, 0, { wall: 2.4, feet: d < 4 ? 3 : 4 }]), build: plantPot }),
  fam({ cat: 'printing/fixtures', title: 'Generic printed hex pen cup',
    desc: (v) => `Six-sided cup with a solid floor, ribs up the faces, a rolled rim and ${v.pens} pens standing in it.`,
    vs: [[2.5, 3.5, 5], [3, 4, 7], [3.5, 4.5, 9], [4, 5, 11], [4.5, 5, 13], [5, 5.5, 16]].map(([w, h, p]) => [`${w} in, ${p} pens`, w, w, h, 0, { pens: p }]), build: penCup }),
  fam({ cat: 'printing/fixtures', title: 'Generic printed build plate rack',
    desc: (v) => `Rack with a base, ${v.n + 1} slot dividers, end walls, a back wall and flat build plates standing in the slots.`,
    vs: [4, 5, 6, 8, 10, 12].map((n) => [`${n} slots`, n * 0.7 + 1, 9, 8, 0, { n }]), build: plateRack }),
  fam({ cat: 'printing/fixtures', title: 'Generic printed cable winder',
    desc: (v) => `Round winder with two flanges, a hub core, ${v.coils} wound cable turns, a cable slot with an exit end and two grip notches.`,
    vs: [[2, 1.2, 3], [2.5, 1.4, 4], [3, 1.6, 5], [3.5, 1.8, 6], [4, 2, 7], [5, 2.4, 8]].map(([d, h, c]) => [`${d} in, ${c} turns`, d, d, h, 0, { coils: c }]), build: cableWinder }),
  fam({ cat: 'printing/calibration', title: 'Generic hole accuracy test plate',
    desc: (v) => `Flat plate with a raised back wall and tick ribs between a row of ${v.n} round holes growing in diameter by ${v.dd} mm each.`,
    vs: [[5, 2, 0.5], [6, 3, 0.5], [8, 3, 0.25], [10, 4, 0.2], [8, 3, 1], [12, 3, 0.5]].map(([n, d0, dd]) => { const mx = d0 + dd * (n - 1), p = mx + 8; return [`${n} holes, ${dd} mm steps`, mm(n * p + 8), mm(mx + 14), mm(12), 0, { n, d0, dd }]; }), build: holeTest }),
  fam({ cat: 'printing/calibration', title: 'Generic text relief test plate',
    desc: (v) => `Base plate with ${v.rows} rows of upright letter-like shapes, each row taller than the one before.`,
    vs: [[2, 60], [3, 60], [3, 80], [4, 80], [4, 100], [5, 100]].map(([r, w]) => [`${r} rows, ${w} mm wide`, mm(w), mm(r * 14 + 8), mm(24), 0, { rows: r }]), build: glyphPlate }),
  fam({ cat: 'printing/calibration', title: 'Generic Z wobble column test',
    desc: (v) => `Thin base plate, a tall square column with ${v.bands} thin marker bands and two foot ribs.`,
    vs: [[60, 3], [80, 4], [100, 5], [120, 6], [150, 7], [200, 9]].map(([h, b]) => [`${h} mm tall`, mm(40), mm(40), mm(h), 0, { bands: b }]), build: wobbleColumn }),
  fam({ cat: 'printing/calibration', title: 'Generic axis alignment L test',
    desc: (v) => `L-shaped block with two arms at a right angle, each carrying ${v.steps} small ticks of growing length.`,
    vs: [[40, 5], [60, 6], [80, 8], [100, 9], [120, 10], [150, 12]].map(([l, s]) => [`${l} mm arms`, mm(l), mm(l), mm(10), 0, { steps: s }]), build: lAxisTest }),
  fam({ cat: 'printing/calibration', title: 'Generic infill cube row test',
    desc: (v) => `Thin base with ${v.n} open-topped square boxes in a row, each filled with an internal grid with more bars than the one before.`,
    vs: [[3, 20], [4, 20], [5, 20], [3, 30], [4, 30], [5, 40]].map(([n, c]) => [`${n} boxes, ${c} mm`, mm(n * (c + 6) + 6), mm(c + 12), mm(c + 4), 0, { n }]), build: infillCubes }),
  fam({ cat: 'printing/calibration', title: 'Generic cooling spire test',
    desc: (v) => `Round base with a narrowing spire of ${v.layers} hollow rings on a thin core and four arms sticking out sideways at rising heights.`,
    vs: [[12, 40, 40], [16, 40, 50], [20, 50, 60], [24, 50, 70], [30, 60, 85], [36, 60, 100]].map(([n, w, h]) => [`${n} layers, ${h} mm tall`, mm(w), mm(w), mm(h), 0, { layers: n }]), build: spireTest }),
];
export default FAMS;
