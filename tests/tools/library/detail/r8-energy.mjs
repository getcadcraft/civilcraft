/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, energy: 116 more generation, renewable, distribution and oil and gas objects (new kinds; none repeated from rounds 6 and 7). Original geometry by type and size class; no maker, model or standard. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, TAU = m.PI * 2;
const R1 = (n) => m.round(n * 10) / 10;

// ------------------------------------------------------------------------------------------ helpers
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
const AXF = { x: (p, q, w) => [w, p, q], y: (p, q, w) => [p, w, q], z: (p, q, w) => [p, q, w] };
/** an annulus (or tapered ring) about the axis ax ('x','y','z') through (p, q): inner r0, outer rA at w0 and rB at w1 */
function ring(a, ax, p, q, r0, rA, w0, w1, rB = rA, seg = 24) {
  if (w0 > w1) { [w0, w1] = [w1, w0]; [rA, rB] = [rB, rA]; }
  const f = AXF[ax], flip = ax === 'y';
  const P = (r, k, w) => { const th = (k / seg) * TAU; return f(p + r * m.cos(th), q + r * m.sin(th), w); };
  const T = (A, B, C) => a.t.push(flip ? [A, C, B] : [A, B, C]);
  for (let k = 0; k < seg; k++) {
    const k2 = k + 1;
    T(P(rA, k, w0), P(rA, k2, w0), P(rB, k2, w1)); T(P(rA, k, w0), P(rB, k2, w1), P(rB, k, w1));
    T(P(r0, k, w0), P(r0, k2, w1), P(r0, k2, w0)); T(P(r0, k, w0), P(r0, k, w1), P(r0, k2, w1));
    T(P(r0, k, w1), P(rB, k, w1), P(rB, k2, w1)); T(P(r0, k, w1), P(rB, k2, w1), P(r0, k2, w1));
    T(P(r0, k, w0), P(rA, k2, w0), P(rA, k, w0)); T(P(r0, k, w0), P(r0, k2, w0), P(rA, k2, w0));
  }
  return a;
}
/** a solid cylinder about an axis from w0 to w1 */
function cylA(a, ax, p, q, w0, w1, r, seg = 12) { const f = AXF[ax]; return a.tube([f(p, q, w0), f(p, q, w1)], [r, r], seg); }
/** a flange on an axis: plate from w toward dir (+1/-1), outer ro, bore ri, nb bolts on circle rb of radius bolt, optional tapered hub of length hubL */
function flange(a, ax, p, q, w, dir, ro, t, ri, nb, rb, bolt, hubL = 0, plan = true) {
  const w1 = w + dir * t, lo = m.min(w, w1), hi = m.max(w, w1);
  ring(a, ax, p, q, ri, ro, lo, hi, ro, 28);
  for (let k = 0; k < nb; k++) {
    const th = (k / nb) * TAU + 0.2, bp = p + rb * m.cos(th), bq = q + rb * m.sin(th);
    cylA(a, ax, bp, bq, lo - bolt * 1.1, hi + bolt * 1.1, bolt * 0.5, 6);
    cylA(a, ax, bp, bq, lo - bolt * 0.9, lo, bolt * 0.9, 6); cylA(a, ax, bp, bq, hi, hi + bolt * 0.9, bolt * 0.9, 6);
  }
  if (hubL) ring(a, ax, p, q, ri, ri * 1.5, w1, w1 + dir * hubL, ri * 1.12, 20);
  if (plan) {
    const L = m.min(lo, w1 + dir * hubL, w1), H = m.max(hi, w1 + dir * hubL);
    if (ax === 'x') a.rect(L, p - ro, H, p + ro, 'EQUIP-DETAIL'); else if (ax === 'y') a.rect(p - ro, L, p + ro, H, 'EQUIP-DETAIL'); else { a.circ(p, q, ro, 'EQUIP-DETAIL'); a.circ(p, q, rb, 'EQUIP-DETAIL'); }
  }
  return a;
}
/** a horizontal hand wheel in the X-Y plane at height z: rim ring, spokes, hub, with a plan circle */
function handwheel(a, x, y, z, R, rim = 12, spokes = 4) {
  const pts = []; for (let k = 0; k <= 16; k++) { const th = (k / 16) * TAU; pts.push([x + R * m.cos(th), y + R * m.sin(th), z]); }
  a.tube(pts, pts.map(() => rim), 6);
  for (let k = 0; k < spokes; k++) { const th = (k / spokes) * TAU + 0.4; a.tube([[x, y, z], [x + R * m.cos(th), y + R * m.sin(th), z]], [rim * 0.55, rim * 0.5], 5); }
  a.cyl(x, y, z - rim * 1.6, z + rim * 1.6, rim * 1.7, 8); a.circ(x, y, R, 'EQUIP-DETAIL'); a.circ(x, y, rim * 1.7, 'EQUIP-DETAIL');
}
/** a wheel on a lateral axle */
function whl(a, x, y, r, w = 150, zc = null) { const z = zc ?? a.Z0 + r; a.xcyl(x - w / 2, x + w / 2, y, z, r, 16); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, z, r * 0.45, 10); }
/** a post-and-rail from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3) {
  a.tube([[x0, y0, z1], [x1, y1, z1]], [t, t], 6); a.tube([[x0, y0, (z0 + z1) / 2], [x1, y1, (z0 + z1) / 2]], [t * 0.7, t * 0.7], 5);
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** a ladder on the X-Z plane at y, centred on x, from z0 to z1 */
function ladderX(a, y, x, z0, z1, w = 400, rungs = 8) {
  for (const s of [-1, 1]) a.tube([[x + s * w / 2, y, z0], [x + s * w / 2, y, z1]], [12, 12], 5);
  for (let i = 0; i <= rungs; i++) { const z = z0 + ((z1 - z0) * i) / rungs; a.box(x - w / 2, y - 10, z - 8, x + w / 2, y + 10, z + 8); }
}
/** a porcelain bushing: base cup, n sheds, a cap */
function bushing(a, x, y, z0, hgt, r, n = 8) {
  a.cyl(x, y, z0, z0 + hgt * 0.1, r * 1.9, 12); a.cyl(x, y, z0 + hgt * 0.1, z0 + hgt, r, 10);
  for (let i = 0; i < n; i++) { const z = z0 + hgt * (0.16 + (0.78 * i) / n); a.cone(x, y, z, z + hgt * 0.03, r * 1.9, r * 1.5, 12); }
  a.cyl(x, y, z0 + hgt, z0 + hgt + r * 1.6, r * 0.9, 8); a.circ(x, y, r * 1.9, 'EQUIP-DETAIL');
}
/** a pressure gauge on a short stem facing the front */
function gauge(a, x, y, z, r = 50) { a.ycyl(y - 16, y, x, z, r, 12); a.ycyl(y, y + 30, x, z, r * 0.2, 6); }
/** horizontal louvres (slats) across the front face */
function louv(a, x0, x1, y, z0, z1, p = 40, t = 14) { for (let z = z0; z + t <= z1; z += p) a.box(x0, y - t * 0.8, z, x1, y, z + t * 0.5); }
/** a lever door handle on a front face at y (sticks toward -y) */
function lever(a, x, y, z, h = 90) { a.box(x - 8, y - 22, z - h / 2, x + 8, y, z + h / 2); a.box(x - 8, y - 22, z - 8, x + 40, y - 8, z + 8); }
/** a pipe stub with a flange: axis ax from w0 toward w1 */
function nozz(a, ax, p, q, w0, w1, r, fr = 1.85, t = 22) { cylA(a, ax, p, q, w0, w1, r, 12); flange(a, ax, p, q, w1, w1 > w0 ? -1 : 1, r * fr, t, r * 0.8, 8, r * fr * 0.78, m.max(10, r * 0.16), 0, true); }
/** an axial fan in the X-Y plane at height z: hub, n blades, guard ring */
function fanXY(a, x, y, z, R, nb = 5, guard = true) {
  a.cyl(x, y, z - 10, z + 10, R * 0.14, 10);
  for (let k = 0; k < nb; k++) { const th = (k / nb) * TAU + 0.3, c = m.cos(th), s = m.sin(th), n = [-s, c]; a.prism([[x + c * R * 0.12, y + s * R * 0.12], [x + c * R * 0.92 + n[0] * R * 0.14, y + s * R * 0.92 + n[1] * R * 0.14], [x + c * R * 0.95 - n[0] * R * 0.04, y + s * R * 0.95 - n[1] * R * 0.04], [x + c * R * 0.12 - n[0] * R * 0.05, y + s * R * 0.12 - n[1] * R * 0.05]], z - 6, z + 6); }
  if (guard) { const pts = []; for (let k = 0; k <= 20; k++) { const th = (k / 20) * TAU; pts.push([x + R * m.cos(th), y + R * m.sin(th), z + 40]); } a.tube(pts, pts.map(() => 7), 5); a.tube(pts.map(([px, py, pz]) => [x + (px - x) * 0.5, y + (py - y) * 0.5, pz + 8]), pts.map(() => 6), 5); for (let k = 0; k < 6; k++) { const th = (k / 6) * TAU; a.tube([[x, y, z + 44], [x + R * m.cos(th), y + R * m.sin(th), z + 40]], [6, 6], 4); } }
}
/** a base frame of channels: perimeter rails, cross members, in plan x0..x1, y0..y1 between z0 and z0+h */
function skidFrame(a, x0, x1, y0, y1, z0, h, n = 4, ch = 40) {
  a.box(x0, y0, z0, x1, y0 + ch, z0 + h); a.box(x0, y1 - ch, z0, x1, y1, z0 + h);
  for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0 - ch) * i / n; a.box(x, y0 + ch, z0, x + ch, y1 - ch, z0 + h * 0.8); }
}
/** a horizontal motor on the X axis: body with fin rings, fan cover end, terminal box */
function motor(a, x0, x1, y, z, r, fins = true) {
  a.xcyl(x0, x1, y, z, r, 20); if (fins) for (let x = x0 + r * 0.3; x < x1 - r * 0.6; x += r * 0.28) a.xcyl(x, x + r * 0.1, y, z, r * 1.06, 20);
  a.xcyl(x1, x1 + r * 0.55, y, z, r * 0.9, 18); a.ell(x1 + r * 0.55, y, z, r * 0.2, r * 0.9, r * 0.9, 12, 5);
  a.box((x0 + x1) / 2 - r * 0.4, y - r * 0.4, z + r, (x0 + x1) / 2 + r * 0.4, y + r * 0.4, z + r * 1.5);
  a.box(x0 + r * 0.2, y - r * 0.9, z - r - r * 0.3, x1 - r * 0.2, y + r * 0.9, z - r * 0.9);
}
/** thin rectangular slab-like PV panel centred on a tilt axis (x along the axis) : half-length hs along the slope, tilt radians about X */
function pvAt(a, x0, x1, yc, zc, hs, tilt, th = 36, off = 0) {
  const c = m.cos(tilt), s = m.sin(tilt), P = (sp, nn) => [yc + sp * c - nn * s, zc + sp * s + nn * c];
  prismX(a, [P(-hs, off), P(hs, off), P(hs, off - th), P(-hs, off - th)], x0, x1);
  const i = 34; if (x1 - x0 > 3 * i) prismX(a, [P(-hs + i, off), P(hs - i, off), P(hs - i, off + 8), P(-hs + i, off + 8)], x0 + i, x1 - i);
}


// ================================================================================== generation
/** a horizontal surface condenser: shell on saddles, water boxes with nozzles, a steam neck on top and a hotwell */
function condenser(a, v) {
  const { X0, X1, YF, Z0, Z1, cx, W, D } = a, R = v.dia * IN / 2, cy = YF + D / 2, wb = R * 0.9, xs0 = X0 + wb + 40, xs1 = X1 - wb - 40, L = xs1 - xs0, zc = Z0 + R * 1.35;
  for (const f of [0.1, 0.5, 0.9]) { const x = xs0 + L * f; a.box(x - 130, cy - R * 0.85, Z0, x + 130, cy + R * 0.85, Z0 + 30); a.box(x - 100, cy - R * 0.7, Z0 + 30, x + 100, cy + R * 0.7, zc - R * 0.55); }
  a.xcyl(xs0, xs1, cy, zc, R, 28); for (let k = 1; k < 7; k++) a.xcyl(xs0 + L * k / 7 - 14, xs0 + L * k / 7 + 14, cy, zc, R * 1.04, 28);
  a.box(cx - L * 0.14, cy - R * 0.55, Z0 + R * 0.12, cx + L * 0.14, cy + R * 0.55, zc - R * 0.7); a.box(cx - L * 0.15, cy - R * 0.6, Z0 + R * 0.1, cx + L * 0.15, cy + R * 0.6, Z0 + R * 0.16);
  nozz(a, 'y', cx, Z0 + R * 0.45, cy - R * 0.55, cy - R * 0.85, R * 0.17);
  for (const [x0, x1] of [[xs0 - wb, xs0], [xs1, xs1 + wb]]) { a.xcyl(x0, x1, cy, zc, R * 1.02, 28); flange(a, 'x', cy, zc, x0 < xs0 ? xs0 - 40 : xs1, 1, R * 1.14, 40, R * 0.96, 24, R * 1.06, 12, 0, false); }
  a.ell(xs0 - wb, cy, zc, R * 0.24, R * 1.02, R * 1.02, 16, 8); a.ell(xs1 + wb, cy, zc, R * 0.24, R * 1.02, R * 1.02, 16, 8);
  nozz(a, 'z', xs0 - wb * 0.5, cy, zc - R * 0.8, Z0 + R * 0.15, R * 0.22); nozz(a, 'z', xs1 + wb * 0.5, cy, zc + R * 0.8, zc + R * 1.2, R * 0.22);
  a.box(xs0 - wb * 0.6, cy - R * 0.14, zc + R * 0.9, xs0 - wb * 0.4, cy + R * 0.14, zc + R * 1.1);
  a.box(cx - L * 0.4, cy - R * 0.92, zc + R * 0.7, cx + L * 0.4, cy + R * 0.92, zc + R * 1.05);
  a.box(cx - L * 0.3, cy - R * 0.6, zc + R * 1.05, cx + L * 0.3, cy + R * 0.6, Z1 - 70);
  for (const z of [Z1 - 70 - (Z1 - 70 - zc - R * 1.05) * 0.3, Z1 - 70 - (Z1 - 70 - zc - R * 1.05) * 0.6]) a.box(cx - L * 0.3 - 14, cy - R * 0.6 - 14, z - 12, cx + L * 0.3 + 14, cy + R * 0.6 + 14, z + 12);
  a.box(cx - L * 0.36, cy - R * 0.68, Z1 - 70, cx + L * 0.36, cy + R * 0.68, Z1);
  for (let k = 0; k < 8; k++) { const x = cx - L * 0.32 + L * 0.64 * k / 7; for (const y of [cy - R * 0.62, cy + R * 0.62]) a.cyl(x, y, Z1, Z1 + 0.01, 1, 3); }
  gauge(a, xs0 - wb * 0.5, cy - R * 1.0 - 20, zc + R * 0.3, 70);
  a.outline(); a.rect(xs0 - wb, cy - R, xs1 + wb, cy + R, 'EQUIP-DETAIL'); a.rect(cx - L * 0.36, cy - R * 0.68, cx + L * 0.36, cy + R * 0.68, 'EQUIP-HIDDEN');
  a.circ(xs0 - wb * 0.5, cy, R * 0.22, 'EQUIP-DETAIL'); a.circ(xs1 + wb * 0.5, cy, R * 0.22, 'EQUIP-DETAIL'); for (const f of [0.1, 0.5, 0.9]) a.line(xs0 + L * f, cy - R, xs0 + L * f, cy + R, 'EQUIP-DETAIL');
  a.log('Added the ribbed shell on three saddles, bolted water boxes with dished ends and flanged cooling-water nozzles, the hotwell with its condensate outlet, the expansion-jointed steam neck with a bolted top flange and the vent and gauge (plan and 3D).');
}

/** a horizontal shell and tube heat exchanger on two saddles with a channel head and a floating head cover */
function shellTube(a, v) {
  const { X0, X1, YF, Z0, Z1, cx, W, D } = a, R = v.dia * IN / 2, cy = YF + D / 2, ch = R * 0.9, bn = R * 0.7, xs0 = X0 + ch + 30, xs1 = X1 - bn - 30, L = xs1 - xs0, zc = Z0 + R + R * 0.35 + 250;
  for (const f of [0.18, 0.78]) { const x = xs0 + L * f; a.box(x - 120, cy - R * 0.9, Z0, x + 120, cy + R * 0.9, Z0 + 30); a.box(x - 90, cy - R * 0.8, Z0 + 30, x + 90, cy + R * 0.8, zc - R * 0.55); a.cyl(x - 60, cy - R * 0.75, Z0, Z0 + 32, 14, 6); a.cyl(x + 60, cy + R * 0.75, Z0, Z0 + 32, 14, 6); }
  a.xcyl(xs0, xs1, cy, zc, R, 28);
  flange(a, 'x', cy, zc, xs0 - 20, 1, R * 1.14, 50, R * 0.97, 24, R * 1.06, 14, 0, false); flange(a, 'x', cy, zc, xs1 - 30, 1, R * 1.14, 50, R * 0.97, 24, R * 1.06, 14, 0, false);
  a.xcyl(xs0 - ch, xs0 - 20, cy, zc, R * 1.0, 28); a.ell(xs0 - ch, cy, zc, R * 0.2, R, R, 16, 8); flange(a, 'x', cy, zc, xs0 - 20 - 50, 1, R * 1.14, 50, R * 0.97, 24, R * 1.06, 14, 0, false);
  a.xcyl(xs1 + 20, xs1 + bn, cy, zc, R * 1.0, 28); a.ell(xs1 + bn, cy, zc, R * 0.3, R, R, 16, 8); flange(a, 'x', cy, zc, xs1 + 20, 1, R * 1.14, 50, R * 0.97, 24, R * 1.06, 14, 0, false);
  const nr = R * 0.2; nozz(a, 'z', xs0 - ch * 0.55, cy, zc + R * 0.85, zc + R * 1.35, nr); nozz(a, 'z', xs0 - ch * 0.55, cy, zc - R * 0.85, zc - R * 1.3, nr);
  nozz(a, 'z', xs0 + L * 0.12, cy, zc + R * 0.9, zc + R * 1.35, nr * 1.15); nozz(a, 'z', xs1 - L * 0.1, cy, zc - R * 0.9, zc - R * 1.3, nr * 1.15);
  a.cyl(xs0 + L * 0.5, cy, zc + R * 0.95, zc + R * 1.15, 22, 8); a.cyl(xs0 + L * 0.5, cy, zc + R * 1.15, zc + R * 1.2, 34, 8);
  a.tube([[xs0 + L * 0.5 - 40, cy, zc + R * 0.98], [xs0 + L * 0.5 - 40, cy, zc + R * 1.2], [xs0 + L * 0.5 + 40, cy, zc + R * 1.25]], [14, 14, 14], 6);
  for (const x of [xs0 + L * 0.3, xs0 + L * 0.65]) { a.box(x - 8, cy - 18, zc + R * 0.98, x + 8, cy + 18, zc + R * 1.2); }
  a.box(xs0 + L * 0.5 - 60, cy - R * 1.01 - 6, zc - 40, xs0 + L * 0.5 + 60, cy - R * 1.01, zc + 40);
  gauge(a, xs0 - ch * 0.55, cy - R * 1.0 - 20, zc, 60);
  a.outline(); a.rect(xs0 - ch, cy - R, xs1 + bn, cy + R, 'EQUIP-DETAIL'); a.line(xs0, cy - R, xs0, cy + R, 'EQUIP-DETAIL'); a.line(xs1, cy - R, xs1, cy + R, 'EQUIP-DETAIL');
  for (const [x, nrr] of [[xs0 - ch * 0.55, nr], [xs0 + L * 0.12, nr * 1.15], [xs1 - L * 0.1, nr * 1.15]]) a.circ(x, cy, nrr * 1.85, 'EQUIP-DETAIL');
  a.log('Added the shell on two saddles, the channel head and the floating-head cover with bolted flanges and dished ends, tube-side and shell-side flanged nozzles, a vent with a gauge and the nameplate (plan and 3D).');
}

/** a skid-mounted resistive load bank: louvred cabinet, roof fans, control door and cam-lock connectors */
function loadBank(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, D0 = YF, fh = 70;
  a.box(X0, D0 + 20, Z0, X1, D0 + 100, Z0 + 90); a.box(X0, YB - 100, Z0, X1, YB - 20, Z0 + 90);
  for (const x of [X0 + 100, X1 - 100]) a.box(x - 60, D0 + 100, Z0 + 20, x + 60, YB - 100, Z0 + 70);
  a.box(X0 + 20, D0 + 20, Z0 + 90, X1 - 20, YB - 20, Z1 - fh - 20);
  const zt = Z1 - fh - 20; a.box(X0 + 10, D0 + 10, zt, X1 - 10, YB - 10, zt + 20);
  const nf = v.nf, fw = (W - 100) / nf, fr = m.min(fw * 0.45, (D - 120) * 0.45);
  for (let i = 0; i < nf; i++) { const x = X0 + 50 + fw * (i + 0.5); a.box(x - fr - 8, YF + D / 2 - fr - 8, zt + 20, x + fr + 8, YF + D / 2 + fr + 8, zt + 36); fanXY(a, x, YF + D / 2, zt + 40, fr, 5, true); a.circ(x, YF + D / 2, fr, 'EQUIP-DETAIL'); }
  const pw = W * 0.28; a.frame(X0 + 60, Z0 + 140, X0 + 60 + pw, zt - 60, D0 - 6, D0 + 24, 22); a.box(X0 + 82, D0 - 4, Z0 + 162, X0 + 38 + pw, D0 + 18, zt - 82);
  a.box(X0 + 60 + pw - 70, D0 - 30, (Z0 + zt) / 2 - 80, X0 + 60 + pw - 52, D0 - 6, (Z0 + zt) / 2 + 80); a.ycyl(D0 - 18, D0 - 4, X0 + 60 + pw * 0.3, zt - 160, 20, 12); a.ycyl(D0 - 12, D0 - 4, X0 + 60 + pw * 0.62, zt - 160, 14, 10);
  a.ycyl(D0 - 18, D0 - 4, X0 + 60 + pw * 0.3, Z0 + 230, 20, 12);
  const cx0 = X0 + 60 + pw + 90; a.box(cx0, D0 - 8, Z0 + 150, cx0 + W * 0.2, D0 + 22, Z0 + 300);
  for (let k = 0; k < 5; k++) { const x = cx0 + 30 + k * (W * 0.2 - 60) / 4; a.ycyl(D0 - 34, D0 - 8, x, Z0 + 225, 17, 10); a.ycyl(D0 - 40, D0 - 34, x, Z0 + 225, 11, 8); a.circ(x, D0 - 20, 17, 'EQUIP-DETAIL'); }
  louv(a, cx0, X1 - 80, D0 + 20, Z0 + 340, zt - 60, 38, 14); louv(a, X0 + 60, X1 - 60, YB - 10 + 10, Z0 + 140, zt - 60, 38, 14);
  a.ycyl(D0 - 28, D0, cx0 + W * 0.32, zt - 120, 24, 12); a.ycyl(D0 - 36, D0 - 28, cx0 + W * 0.32, zt - 120, 30, 12);
  a.tube([[cx, YF + D / 2 - 40, Z1 - 4], [cx + 80, YF + D / 2 - 40, Z1 - 4], [cx + 80, YF + D / 2 + 40, Z1 - 4], [cx, YF + D / 2 + 40, Z1 - 4], [cx, YF + D / 2 - 40, Z1 - 4]], [10, 10, 10, 10, 10], 5);
  a.outline(); a.rect(X0 + 20, D0 + 20, X1 - 20, YB - 20, 'EQUIP-DETAIL'); a.rect(X0 + 60, D0, X0 + 60 + pw, D0 + 24, 'EQUIP-DETAIL'); a.rect(cx0, D0 - 8, cx0 + W * 0.2, D0 + 22, 'EQUIP-DETAIL');
  a.log(`Added the skid runners with forklift pockets, the louvred ${v.kw} kW element cabinet, ${nf} guarded roof fan${nf > 1 ? 's' : ''}, the control door with handle, dials and emergency stop and the cam-lock connector panel (plan and 3D).`);
}

/** an automatic transfer switch cabinet: wall-hung or floor-standing, with doors, window, pilot lights and conduit hubs */
function atsCab(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, fl = !v.wall, bz = fl ? Z0 + 100 : Z0, two = W > 40 * IN;
  if (fl) { a.box(X0, YF, Z0, X1, YB, Z0 + 100); a.line(X0 + 20, YF + 20, X1 - 20, YF + 20, 'EQUIP-HIDDEN'); }
  a.box(X0, YF + 14, bz, X1, YB, Z1 - 30); a.box(X0 - 6, YF + 4, Z1 - 30, X1 + 6, YB + 6 > 0 ? YB : YB, Z1);
  const nd = two ? 2 : 1, dw = (W - 60) / nd;
  for (let i = 0; i < nd; i++) {
    const x0 = X0 + 30 + i * dw + 6, x1 = X0 + 30 + (i + 1) * dw - 6;
    a.frame(x0, bz + 40, x1, Z1 - 70, YF, YF + 22, 22);
    if (i === 0) { const gx0 = x0 + 70, gx1 = x1 - 70, gz1 = Z1 - 70 - (Z1 - bz) * 0.28, gz0 = gz1 - (Z1 - bz) * 0.22; a.frame(gx0, gz0, gx1, gz1, YF - 4, YF + 6, 10); a.box(gx0 + 10, YF - 2, gz0 + 10, gx1 - 10, YF + 4, gz1 - 10); }
    const hx = (i === 0 && nd > 1) ? x1 - 50 : x1 - 50; lever(a, hx, YF, (bz + Z1) / 2 - 20, 130);
    for (const z of [bz + 120, Z1 - 150]) a.cyl(i === 0 && nd > 1 ? x0 - 3 : x1 + 3, YF + 8, z - 40, z + 40, 9, 6);
  }
  const lx = X0 + 30 + dw * 0.4, lz = Z1 - 70 - (Z1 - bz) * 0.12; for (let k = 0; k < 3; k++) a.ycyl(YF - 12, YF, lx + k * 55, lz - (Z1 - bz) * 0.5, 14, 10);
  a.ycyl(YF - 22, YF, lx + 190, lz - (Z1 - bz) * 0.5, 22, 12); a.box(X0 + 30 + dw * 0.1, YF - 6, lz - (Z1 - bz) * 0.62, X0 + 30 + dw * 0.1 + 120, YF, lz - (Z1 - bz) * 0.62 + 40);
  for (const x of [cx - W * 0.28, cx, cx + W * 0.28]) { a.cyl(x, YF + D * 0.5, Z1, Z1 + 0.01, 1, 3); }
  if (!fl) { for (const [x, z] of [[X0 - 36, bz + 30], [X1 + 36, bz + 30], [X0 - 36, Z1 - 60], [X1 + 36, Z1 - 60]]) { a.box(m.min(x, x < 0 ? X0 : X1), YB - 8, z, m.max(x, x < 0 ? X0 : X1), YB, z + 30); a.circ(x, YB - 4, 8, 'EQUIP-HIDDEN'); } }
  else for (const x of [X0 + 180, X1 - 180]) a.box(x - 25, YF - 8, Z0 + 20, x + 25, YF, Z0 + 80);
  a.outline(); for (let i = 0; i < nd; i++) a.line(X0 + 30 + i * dw + 6, YF + 4, X0 + 30 + (i + 1) * dw - 6, YF + 4, 'EQUIP-DETAIL');
  a.clear('Working space, front', X0, YF - 36 * IN, X1, YF, 80);
  a.log(`Added the ${fl ? 'floor-standing enclosure on a base channel' : 'wall-hung enclosure with mounting ears'}, ${nd === 2 ? 'two hinged doors' : 'a hinged door'} with frames, latches and hinges, a control window, three pilot lights, a selector, the nameplate and the top conduit hubs (plan and 3D).`);
}

const G = [
  fam({ cat: 'energy/generation', title: 'Generic horizontal steam surface condenser',
    desc: (v) => `Surface condenser with a ${v.dia} in ribbed shell on three saddles, bolted water boxes with dished ends and flanged cooling-water nozzles, a hotwell with a condensate outlet and a steam neck with expansion joint and top flange.`,
    vs: [[30, 120], [42, 168], [54, 216], [66, 264], [84, 312], [102, 372]].map(([d, l]) => [`${d} in shell, ${l / 12} ft`, l + d * 1.8 + 8, d + 30, d * 2.5 + 30, 0, { dia: d }]),
    build: (a, v) => condenser(a, v) }),
  fam({ cat: 'energy/generation', title: 'Generic floating-head shell and tube heat exchanger',
    desc: (v) => `Horizontal shell and tube heat exchanger, ${v.dia} in shell on two saddles, with a channel head and a floating-head cover on bolted flanges, flanged tube-side and shell-side nozzles, a vent with a gauge and a nameplate.`,
    vs: [[12, 96], [18, 120], [24, 144], [30, 168], [36, 192], [42, 216], [48, 240], [60, 288]].map(([d, l]) => [`${d} in shell, ${l / 12} ft`, l + d * 1.6 + 6, d + 32, d * 1.38 + 20, 0, { dia: d }]),
    build: (a, v) => shellTube(a, v) }),
  fam({ cat: 'energy/generation', title: 'Generic skid-mounted resistive load bank',
    desc: (v) => `Skid-mounted resistive load bank of ${v.kw} kW: louvred element cabinet on runners with forklift pockets, ${v.nf} guarded roof fan${v.nf > 1 ? 's' : ''}, a control door with dials and emergency stop, a lifting eye and a cam-lock connector panel.`,
    vs: [[50, 1, 48, 28, 40], [100, 1, 60, 30, 44], [250, 2, 78, 36, 52], [500, 3, 100, 42, 62], [1000, 4, 130, 48, 72], [1500, 5, 160, 54, 76], [2000, 6, 190, 60, 82]].map(([k, n, w, d, h]) => [`${k} kW, ${n} fan${n > 1 ? 's' : ''}`, w, d, h, 0, { kw: k, nf: n }]),
    build: (a, v) => loadBank(a, v) }),
  fam({ cat: 'energy/generation', title: 'Generic automatic transfer switch cabinet',
    desc: (v) => `${v.wall ? 'Wall-hung' : 'Floor-standing'} automatic transfer switch enclosure rated ${v.amps} A: hinged door${v.amps >= 1200 ? 's' : ''} with latch and hinges, a control window, pilot lights, a selector, a nameplate and conduit hubs on top.`,
    vs: [[100, 1, 16, 10, 24], [200, 1, 20, 12, 30], [400, 1, 26, 14, 40], [800, 0, 36, 22, 72], [1200, 0, 44, 24, 80], [2000, 0, 54, 30, 90], [3000, 0, 66, 36, 90], [4000, 0, 78, 36, 90]].map(([am, wl, w, d, h]) => [`${am} A, ${wl ? 'wall-hung' : 'floor-standing'}`, w, d, h, wl ? 48 : 0, { amps: am, wall: !!wl }]),
    build: (a, v) => atsCab(a, v) }),
];

// ================================================================================== renewable
/** a top-of-pole solar mount: pole, collar, cross arm, struts, two rails and a row of n tilted panels */
function poleSolar(a, v) {
  const { X0, X1, YF, Z0, Z1, cx, W, D } = a, n = v.n, pw = 40 * IN, hs = 33 * IN, tilt = 0.5236, yc = YF + D / 2, zp = Z0 + v.ph * IN, pr = 2.5 * IN, ax = n * pw / 2;
  a.cyl(cx, yc, Z0, Z0 + 14 * IN, 7 * IN, 14); a.cyl(cx, yc, Z0 + 14 * IN, zp - 8 * IN, pr, 14); a.cyl(cx, yc, zp - 8 * IN, zp - 6 * IN, pr * 1.3, 14);
  a.box(cx - ax + 40, yc - 2.5 * IN, zp - 8 * IN, cx + ax - 40, yc + 2.5 * IN, zp - 4 * IN);
  for (const sp of [-0.55, 0.55]) { const c = m.cos(tilt), s = m.sin(tilt), y = yc + sp * hs * c - 0, z = zp + sp * hs * s + 10; a.box(cx - ax + 20, y - 25, z - 20, cx + ax - 20, y + 25, z + 30); a.tube([[cx - ax * 0.6, yc, zp - 6 * IN], [cx - ax * 0.6, y, z]], [14, 14], 6); a.tube([[cx + ax * 0.6, yc, zp - 6 * IN], [cx + ax * 0.6, y, z]], [14, 14], 6); }
  for (let i = 0; i < n; i++) { const x0 = cx - ax + i * pw + 14, x1 = cx - ax + (i + 1) * pw - 14; pvAt(a, x0, x1, yc, zp + 55, hs, tilt, 36, 64); }
  a.box(cx - 140, yc + 4 * IN - 70, Z0 + 50 * IN, cx + 140, yc + 4 * IN + 70, Z0 + 50 * IN + 280);
  a.tube([[cx, yc + 4 * IN, Z0 + 50 * IN], [cx, yc + pr + 14, Z0 + 14 * IN]], [16, 16], 5);
  a.rect(cx - ax, yc - hs * m.cos(tilt), cx + ax, yc + hs * m.cos(tilt), 'EQUIP'); a.circ(cx, yc, 7 * IN, 'EQUIP-DETAIL'); a.circ(cx, yc, pr, 'EQUIP-DETAIL'); for (let i = 1; i < n; i++) a.line(cx - ax + i * pw, yc - hs * m.cos(tilt), cx - ax + i * pw, yc + hs * m.cos(tilt), 'EQUIP-DETAIL');
  a.log(`Added the foundation collar and pole with a cap, the cross arm and struts, two mounting rails and ${n} tilted panel${n > 1 ? 's' : ''} with cell grids, a junction box and the conduit down the pole (plan and 3D).`);
}

/** a small horizontal-axis wind turbine on a tapered monopole with tail vane */
function smallWind(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a, R = v.rd * 12 * IN / 2, nl = m.max(15 * IN, R * 0.28), yr = YF + 7 * IN, yt = yr + nl * 0.55, th = v.th * 12 * IN, zh = Z0 + th + R * 0.06 + 140, rb = m.max(60, R * 0.045), rt = rb * 0.55;
  a.cyl(cx, yt, Z0, Z0 + 20, rb * 3.4, 16); for (let k = 0; k < 8; k++) { const t = k / 8 * TAU; a.cyl(cx + rb * 2.6 * m.cos(t), yt + rb * 2.6 * m.sin(t), Z0 + 20, Z0 + 20 + rb * 0.8, rb * 0.3, 6); }
  a.tube([[cx, yt, Z0 + 20], [cx, yt, Z0 + th]], [rb, rt], 16); for (const z of [0.3, 0.62]) a.cyl(cx, yt, Z0 + th * z, Z0 + th * z + 30, ((rb + (rt - rb) * z) * 1.2), 16);
  a.box(cx - rb * 1.5, yt - rb * 0.8, Z0 + th * 0.07, cx + rb * 1.5, yt - rb * 0.45, Z0 + th * 0.07 + rb * 3);
  a.cyl(cx, yt, Z0 + th, zh - 70, rt * 1.1, 14);
  a.box(cx - R * 0.045, yr + 40, zh - R * 0.05 - 40, cx + R * 0.045, yr + nl, zh + R * 0.05); a.ell(cx, yr + nl, zh - R * 0.0, R * 0.045, R * 0.05, R * 0.045, 12, 6); a.ell(cx, yr + 10, zh, R * 0.045, 80, R * 0.05, 12, 6);
  a.ycyl(yr - 14, yr + 40, cx, zh, R * 0.03, 12); a.ell(cx, yr - 14, zh, R * 0.03, R * 0.07, R * 0.03, 12, 6);
  const bt = m.max(14, R * 0.012);
  for (let k = 0; k < 3; k++) { const th0 = k * TAU / 3 + 0.5, c = m.cos(th0), s = m.sin(th0), P = (r, w) => [cx + r * c - w * s, zh + r * s + w * c]; prismY(a, [P(R * 0.08, -R * 0.035), P(R * 0.3, -R * 0.075), P(R, -R * 0.02), P(R, R * 0.02), P(R * 0.3, R * 0.075), P(R * 0.08, R * 0.035)], yr - 8, yr - 8 + bt); }
  const ty0 = yr + nl, ty1 = YB - 10; a.tube([[cx, ty0, zh], [cx, ty1 - R * 0.25, zh + R * 0.02]], [20, 14], 8); prismX(a, [[ty1 - R * 0.55, zh + R * 0.02], [ty1, zh + R * 0.03], [ty1, zh + R * 0.3], [ty1 - R * 0.4, zh + R * 0.18]], cx - 8, cx + 8);
  a.circ(cx, yt, rb * 3.4, 'EQUIP-DETAIL'); a.circ(cx, yt, rb, 'EQUIP-DETAIL'); a.rect(cx - R * 0.045, yr, cx + R * 0.045, yr + nl, 'EQUIP'); a.line(cx, yr + nl, cx, ty1, 'EQUIP'); a.line(cx - R, yr - 4, cx + R, yr - 4, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
  a.log('Added the base plate with anchor bolts, the tapered tower with joint collars and a control box, the yaw head, the nacelle with a spinner, three tapered blades and the tail boom with a vane (plan and 3D).');
}

/** a wall-mounted electric vehicle charging unit: back plate, housing, light ring, socket or holstered cable, optional twin */
function evWall(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, n = v.twin ? 2 : 1, uw = W / n;
  a.box(X0, YB - 12, Z0, X1, YB, Z1);
  for (let i = 0; i < n; i++) {
    const xc = X0 + uw * (i + 0.5), hw = uw * 0.42, hy = YB - 12;
    a.box(xc - hw, YF + 10, Z0 + 14, xc + hw, hy, Z1 - 14); a.ell(xc, hy - (hy - YF - 10) / 2, Z1 - 14, hw, (hy - YF - 10) / 2, 14, 14, 5); a.ell(xc, hy - (hy - YF - 10) / 2, Z0 + 14, hw, (hy - YF - 10) / 2, 14, 14, 5);
    const lz = Z1 - 14 - H * 0.2; a.tube(Array.from({ length: 17 }, (_, k) => { const t = k / 16 * TAU; return [xc + hw * 0.38 * m.cos(t), YF + 8, lz + hw * 0.38 * m.sin(t)]; }), Array(17).fill(5), 5);
    a.box(xc - hw * 0.28, YF + 6, lz - hw * 0.14, xc + hw * 0.28, YF + 12, lz + hw * 0.14);
    if (v.tether) {
      a.box(xc - hw * 0.5, YF + 2, Z0 + 14 + H * 0.12, xc + hw * 0.5, YF + 10, Z0 + 14 + H * 0.42); a.ycyl(YF - 32, YF + 4, xc, Z0 + 14 + H * 0.28, hw * 0.22, 12); a.ycyl(YF - 42, YF - 32, xc, Z0 + 14 + H * 0.28, hw * 0.28, 12);
      a.tube([[xc + hw * 0.1, YB - 12, Z0 + H * 0.4], [xc + hw * 0.7, YF + 30, Z0 + H * 0.46], [xc + hw * 0.9, YF + 18, Z0 + H * 0.2], [xc + hw * 0.3, YF + 14, Z0 + 6]], [10, 11, 11, 10], 6);
    } else {
      const sz = Z0 + 14 + H * 0.3; a.ycyl(YF - 12, YF + 10, xc, sz, hw * 0.4, 16); a.ycyl(YF - 16, YF - 12, xc, sz, hw * 0.46, 16); a.ycyl(YF - 20, YF - 16, xc, sz, hw * 0.3, 14);
      for (let k = 0; k < 5; k++) { const t = k / 5 * TAU; a.ycyl(YF - 24, YF - 18, xc + hw * 0.16 * m.cos(t), sz + hw * 0.16 * m.sin(t), 4, 6); }
    }
    a.rect(xc - hw, YF + 10, xc + hw, hy, 'EQUIP-DETAIL'); a.circ(xc, YF + 4, hw * 0.3, 'EQUIP-DETAIL');
  }
  for (const [x, z] of [[X0 + 20, Z0 + 14], [X1 - 20, Z0 + 14], [X0 + 20, Z1 - 24], [X1 - 20, Z1 - 24]]) a.ycyl(YB - 16, YB - 12, x, z + 4, 6, 8);
  a.outline();
  a.log(`Added the mounting plate with screw heads, ${n} rounded housing${n > 1 ? 's' : ''} with a light ring and reader pad, ${v.tether ? 'a holster with the connector and a coiled cable on the housing' : 'a round socket with a collar and pin holes'} (plan and 3D).`);
}

/** a rack of n tall gas cylinders in a frame with straps and a manifold */
function hydRack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a, P = 10.5 * IN, r = 4.5 * IN, ch = 55 * IN, bz = Z0 + 5 * IN, cols = v.cols, rows = v.rows;
  const gx0 = cx - cols * P / 2, gy0 = YF + (D - rows * P) / 2;
  a.box(X0, YF, Z0, X1, YF + 3 * IN, bz); a.box(X0, YB - 3 * IN, Z0, X1, YB, bz); for (let i = 0; i <= 3; i++) { const x = X0 + (W - 3 * IN) * i / 3; a.box(x, YF + 3 * IN, Z0, x + 3 * IN, YB - 3 * IN, bz - 30); }
  for (const [x, y] of [[X0 + 20, YF + 20], [X1 - 20, YF + 20], [X0 + 20, YB - 20], [X1 - 20, YB - 20]]) a.box(x - 20, y - 20, bz, x + 20, y + 20, bz + ch + 4 * IN);
  for (const z of [bz + ch * 0.28, bz + ch * 0.72]) { a.box(X0, YF, z - 12, X1, YF + 40, z + 12); a.box(X0, YB - 40, z - 12, X1, YB, z + 12); a.box(X0, YF, z - 12, X0 + 40, YB, z + 12); a.box(X1 - 40, YF, z - 12, X1, YB, z + 12); }
  a.box(X0, YF, bz + ch + 4 * IN - 12, X1, YF + 40, bz + ch + 4 * IN + 12); a.box(X0, YB - 40, bz + ch + 4 * IN - 12, X1, YB, bz + ch + 4 * IN + 12);
  const zt = bz + ch + 6 * IN;
  for (let j = 0; j < rows; j++) {
    const y = gy0 + P * (j + 0.5);
    for (let i = 0; i < cols; i++) {
      const x = gx0 + P * (i + 0.5);
      a.cyl(x, y, bz, bz + ch * 0.9, r, 14); a.ell(x, y, bz + ch * 0.9, r, r, r * 0.55, 14, 5); a.cyl(x, y, bz + ch * 0.9 + r * 0.5, bz + ch * 0.98, r * 0.28, 8); a.cyl(x, y, bz + ch * 0.96, bz + ch * 0.96 + 3 * IN, r * 0.38, 10);
      a.xcyl(x - r * 0.5, x + r * 0.5, y, bz + ch * 0.96 + 1.5 * IN, 18, 6); a.cyl(x, y, bz, bz + 20, r * 1.04, 14); a.circ(x, y, r, 'EQUIP-DETAIL');
      a.tube([[x, y - r * 0.3, bz + ch * 0.99 + 3 * IN], [x, y - r * 0.3, zt - 20]], [9, 9], 5);
    }
    a.tube([[gx0 + P * 0.5, y - r * 0.3, zt], [gx0 + P * (cols - 0.5), y - r * 0.3, zt]], [14, 14], 6);
  }
  const xo = gx0 + P * (cols - 0.5) + r + 30; a.tube([[xo - r - 30 + r * 0.0, gy0 + P * 0.5 - r * 0.3, zt], [xo, gy0 + P * 0.5 - r * 0.3, zt], [xo, gy0 + P * (rows - 0.5) - r * 0.3, zt]], [14, 14, 14], 6);
  const yo = gy0 + P * (rows - 0.5) - r * 0.3; a.cyl(xo, yo, zt, Z1 - 4, 14, 8); handwheel(a, xo, gy0 + P * 0.5 - r * 0.3 + (rows > 1 ? 0 : 0), zt + 4, 50, 8, 3);
  gauge(a, gx0 + P * 0.5, YF - 0, zt + 70, 50);
  a.outline(); a.rect(gx0, gy0, gx0 + cols * P, gy0 + rows * P, 'EQUIP-DETAIL');
  a.log(`Added the skid base, the four-post rack with rails and strap bands, ${cols * rows} domed cylinders with collars and valves, the row headers, the outlet valve with handwheel and the gauge (plan and 3D).`);
}

/** a vertical solar storage cylinder with jacket, connections and valves */
function solarCyl(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, R = v.dia * IN / 2, cy = YF + D / 2, legH = 5 * IN, zt = Z1 - 8 * IN;
  for (let k = 0; k < 3; k++) { const t = k / 3 * TAU + 0.5; a.cyl(cx + R * 0.75 * m.cos(t), cy + R * 0.75 * m.sin(t), Z0, Z0 + legH, 30, 8); }
  a.cyl(cx, cy, Z0 + legH, Z0 + legH + 20, R * 0.96, 24); a.cyl(cx, cy, Z0 + legH + 20, zt, R, 28); a.ell(cx, cy, zt, R, R, 6 * IN, 24, 7); a.ell(cx, cy, Z0 + legH + 20, R, R, 0.1 * IN, 24, 2);
  for (const f of [0.25, 0.5, 0.75]) a.cyl(cx, cy, Z0 + legH + (zt - Z0 - legH) * f, Z0 + legH + (zt - Z0 - legH) * f + 14, R * 1.01, 28);
  a.cyl(cx + R * 0.45, cy, zt + 6 * IN * 0.7, Z1, 50, 10); a.cyl(cx + R * 0.45, cy, Z1 - 20, Z1, 60, 10); a.cyl(cx - R * 0.4, cy - R * 0.2, zt + 6 * IN * 0.6, Z1 - 10, 24, 8);
  const zs = [0.12, 0.3, 0.62, 0.84]; for (let k = 0; k < 4; k++) { const z = Z0 + legH + (zt - Z0 - legH) * zs[k], x = cx + (k % 2 ? -1 : 1) * R * 0.55, y = cy - R * 0.84; a.ycyl(cy - R * 1.08, cy - R * 0.84, x, z, 30, 10); a.ycyl(cy - R * 1.12, cy - R * 1.08, x, z, 42, 10); a.circ(x, y, 30, 'EQUIP-DETAIL'); }
  const hz = Z0 + legH + (zt - Z0 - legH) * 0.45; a.box(cx - 90, cy - R - 60, hz - 90, cx + 90, cy - R, hz + 90); a.circ(cx, cy - R - 30, 60, 'EQUIP-DETAIL'); a.ycyl(cy - R - 80, cy - R - 60, cx, hz, 26, 10);
  a.cyl(cx - R - 20, cy, Z0 + legH + (zt - Z0) * 0.55, Z0 + legH + (zt - Z0) * 0.55 + 140, 22, 8); a.tube([[cx - R - 20, cy, Z0 + legH + (zt - Z0) * 0.55 + 140], [cx - R - 20, cy, Z0 + legH + 10]], [14, 14], 6);
  gauge(a, cx - R * 0.5, cy - R * 0.84 - 10 + (-R * 0.15), Z0 + legH + (zt - Z0) * 0.8, 40);
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 0.95, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
  a.log('Added the three feet, the insulated jacket with band rings and dished top, four flanged coil and tank connections, the heater access plate with a thermostat, the pressure relief valve with its discharge tube, the anode cap and the thermometer (plan and 3D).');
}

const R = [
  fam({ cat: 'energy/renewable', title: 'Generic top-of-pole solar panel mount',
    desc: (v) => `Pole-mounted solar array of ${v.n} panel${v.n > 1 ? 's' : ''} at 30 degrees tilt on a ${v.ph / 12} ft pole: foundation collar, pole cap, cross arm with struts, two rails, a junction box and conduit.`,
    vs: [[1, 96], [2, 96], [3, 120], [4, 120], [2, 144], [4, 144]].map(([n, ph]) => [`${n} panel${n > 1 ? 's' : ''}, ${ph / 12} ft pole`, n * 40 + 8, 66, ph + 24, 0, { n, ph }]),
    build: (a, v) => poleSolar(a, v) }),
  fam({ cat: 'energy/renewable', title: 'Generic small wind turbine on tapered monopole',
    desc: (v) => `Small horizontal-axis wind turbine with a ${v.rd} ft three-blade rotor, spinner, nacelle, tail boom with vane and a tapered ${v.th} ft monopole on an anchor-bolted base plate with a control box.`,
    vs: [[6, 20], [10, 30], [15, 40], [20, 50], [26, 60], [32, 70]].map(([rd, th]) => [`${rd} ft rotor, ${th} ft tower`, rd * 12 + 24, m.round(rd * 12 * 0.62 + 30), th * 12 + rd * 6 + 22, 0, { rd, th }]),
    build: (a, v) => smallWind(a, v) }),
  fam({ cat: 'energy/renewable', title: 'Generic wall-mounted electric vehicle charging unit',
    desc: (v) => `Wall-mounted charger of ${v.kw} kW with ${v.tether ? 'a holstered connector and coiled cable' : 'a round socket outlet'}${v.twin ? ', in a twin housing for two vehicles' : ''}: mounting plate, rounded housing, light ring and reader pad.`,
    vs: [[7, 0, 0, 8, 5, 13], [11, 0, 0, 8, 5, 13], [7, 1, 0, 9, 7, 15], [11, 1, 0, 9, 7, 15], [22, 1, 0, 10, 8, 17], [22, 1, 1, 20, 8, 17]].map(([kw, t, tw, w, d, h]) => [`${kw} kW, ${tw ? 'twin tethered' : t ? 'tethered' : 'socket'}`, w, d, h, 40, { kw, tether: !!t, twin: !!tw }]),
    build: (a, v) => evWall(a, v) }),
  fam({ cat: 'energy/renewable', title: 'Generic hydrogen cylinder bank rack',
    desc: (v) => `Framed rack holding ${v.cols * v.rows} high-pressure gas cylinders (${v.cols} by ${v.rows}) on a skid: corner posts, rails, strap bands, domed cylinders with collars and valves, row headers and an outlet valve with handwheel and gauge.`,
    vs: [[2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4]].map(([c, r]) => [`${c * r} cylinders, ${c} by ${r}`, c * 10.5 + 4, r * 10.5 + 4, 82, 0, { cols: c, rows: r }]),
    build: (a, v) => hydRack(a, v) }),
  fam({ cat: 'energy/renewable', title: 'Generic solar storage hot water cylinder',
    desc: (v) => `Vertical insulated storage cylinder of ${v.gal} gallons on three feet: band rings, dished top, four flanged connections, a heater access plate with thermostat, a relief valve with discharge tube, an anode cap and a thermometer.`,
    vs: [[30, 20, 52], [50, 22, 60], [80, 24, 66], [120, 28, 72], [200, 32, 80]].map(([g, d, h]) => [`${g} gal, ${d} in diameter`, d + 8, d + 8, h, 0, { gal: g, dia: d }]),
    build: (a, v) => solarCyl(a, v) }),
];

// ================================================================================== distribution
/** a wood pole carrying one or three pole-mounted transformer cans, a crossarm, insulators, cutouts and arresters */
function poleXfmr(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, yp = YF + D * 0.6, rb = 7 * IN, rt = 5.4 * IN, cr = v.can * IN / 2, ch = v.canh * IN, n = v.bank ? 3 : 1;
  a.tube([[cx, yp, Z0], [cx, yp, Z1 - 10 * IN]], [rb, rt], 14); a.cyl(cx, yp, Z0, Z0 + 12, rb * 1.12, 14); a.cone(cx, yp, Z1 - 10 * IN, Z1 - 8 * IN, rt, rt * 0.6, 14);
  const za = Z1 - 24 * IN; a.box(cx - W * 0.46, yp - 2 * IN, za, cx + W * 0.46, yp + 2 * IN, za + 4 * IN);
  for (const s of [-1, 1]) a.tube([[cx, yp - rt - 10, za - 30 * IN], [cx + s * W * 0.3, yp, za + 1 * IN]], [20, 20], 6);
  for (const x of [cx - W * 0.35, cx, cx + W * 0.35]) { a.cyl(x, yp, za + 4 * IN, za + 4 * IN + 40, 28, 8); bushing(a, x, yp, za + 4 * IN + 40, 12 * IN, 1.5 * IN, 4); }
  for (const z of [0.14, 0.2, 0.27, 0.35]) { const zz = Z0 + H * 0.3 + H * z * 0.6; for (const s of [-1, 1]) a.box(cx + s * (rt + rb) / 2 - 3 * IN, yp - rb * 1.1 - 40, zz, cx + s * (rt + rb) / 2 + 3 * IN, yp - rb * 1.0, zz + 25); }
  const bz = Z1 - 24 * IN - 30 * IN - ch; a.box(cx - 8 * IN, yp - rt - 30 * 1, bz + ch * 0.5, cx + 8 * IN, yp - rt + 20, bz + ch * 0.6 + 60);
  if (n === 1) { const yc = yp - rt - cr - 40; can(a, cx, yc, bz, cr, ch, v); a.line(cx, yc, cx, yp, 'EQUIP-DETAIL'); }
  else { a.box(cx - W * 0.4, yp - 3 * IN, bz + ch + 20, cx + W * 0.4, yp + 3 * IN, bz + ch + 20 + 5 * IN); for (const s of [-1, 0, 1]) { const x = cx + s * (cr * 2 + 6 * IN); can(a, x, yp - rt - cr - 6 * IN, bz, cr, ch, v); a.box(x - 30, yp - 20, bz + ch, x + 30, yp + 20, bz + ch + 20 + 5 * IN); } }
  for (const x of [cx - W * 0.35, cx, cx + W * 0.35]) { a.cyl(x + 60, yp + 20, za - 30 * IN * 0.5, za - 4 * IN, 32, 8); a.cyl(x + 60, yp + 20, za - 30 * IN * 0.5 - 20, za - 30 * IN * 0.5, 40, 8); }
  a.tube([[cx + rt * 0.7, yp + rt * 0.7, Z1 - 12 * IN], [cx + rt * 0.7, yp + rt * 0.7, Z0 + 20]], [10, 10], 5);
  a.rect(cx - W * 0.46, yp - 2 * IN, cx + W * 0.46, yp + 2 * IN, 'EQUIP-DETAIL'); a.circ(cx, yp, rb, 'EQUIP'); a.outline('EQUIP-HIDDEN');
  a.log(`Added the tapered wood pole with steps and ground wire, the crossarm with braces and three pin insulators, the fuse cutouts, ${n === 3 ? 'a transformer bank bracket carrying three cans' : 'a pole bracket carrying the transformer can'} with lids, bushings, lifting lugs and a tank-mounted arrester (plan and 3D).`);
}
function can(a, x, y, z, r, h, v) {
  a.cyl(x, y, z, z + h, r, 20); a.ell(x, y, z + h, r, r, r * 0.2, 20, 5); a.cyl(x, y, z + h + r * 0.15, z + h + r * 0.25 + 60, r * 0.14, 8); a.cone(x, y, z + h + r * 0.25 + 60, z + h + r * 0.25 + 160, r * 0.14, r * 0.07, 8);
  a.cyl(x, y, z + h * 0.1, z + h * 0.18, r * 1.04, 20); a.cyl(x, y, z + h - 20, z + h, r * 1.03, 20);
  for (let k = 0; k < 3; k++) { const t = 0.9 + k * 0.55; a.ycyl(y - r - 60, y - r, x + r * 0.45 * (k - 1) * 0.9, z + h * 0.78, 26, 8); void t; }
  a.box(x + r * 0.5, y - r - 6, z + h * 0.3, x + r * 0.5 + 8, y - r + 6, z + h * 0.6); a.circ(x, y, r, 'EQUIP');
}

/** a straight run of ladder-type cable tray on two floor stands with cables laid in */
function trayRun(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a, tw = v.wd * IN, cy = YF + D / 2, zt = Z0 + 30 * IN, rh = 4.5 * IN;
  for (const y of [cy - tw / 2, cy + tw / 2 - 40]) a.box(X0, y, zt, X1, y + 40, zt + rh);
  for (const y of [cy - tw / 2 - 6, cy + tw / 2 + 6 - 40]) a.box(X0, y, zt + rh - 14, X1, y + 52, zt + rh);
  for (let x = X0 + 150; x < X1 - 100; x += 12 * IN) a.box(x, cy - tw / 2 + 20, zt + 10, x + 30, cy + tw / 2 - 20, zt + 40);
  const nc = m.max(3, m.round(v.wd / 2.4)); for (let k = 0; k < nc; k++) { const y = cy - tw / 2 + 60 + (tw - 120) * (k + 0.5) / nc, r = k % 3 === 0 ? 24 : k % 3 === 1 ? 17 : 12; a.xcyl(X0 + 20, X1 - 20, y, zt + 40 + r, r, 10); }
  for (const x of [X0 + W * 0.18, X1 - W * 0.18]) {
    a.box(x - 60, cy - tw / 2 - 90, zt - 40, x + 60, cy + tw / 2 + 90, zt - 10); for (const s of [-1, 1]) a.box(x - 25, cy + s * (tw / 2 + 50) - 25, Z0 + 20, x + 25, cy + s * (tw / 2 + 50) + 25, zt - 40);
    a.box(x - 120, cy - tw / 2 - 110, Z0, x + 120, cy - tw / 2 + 0, Z0 + 20); a.box(x - 120, cy + tw / 2, Z0, x + 120, cy + tw / 2 + 110, Z0 + 20);
    a.tube([[x, cy - tw / 2 - 50, Z0 + 20], [x, cy + tw / 2 + 50, zt - 40]], [14, 14], 5); a.tube([[x, cy + tw / 2 + 50, Z0 + 20], [x, cy - tw / 2 - 50, zt - 40]], [14, 14], 5);
    a.line(x, cy - tw / 2 - 90, x, cy + tw / 2 + 90, 'EQUIP-DETAIL');
  }
  a.box(X0, cy - tw / 2 - 6, zt + rh, X0 + 6, cy + tw / 2 + 6, zt + rh + 1);
  a.outline(); a.rect(X0, cy - tw / 2, X1, cy + tw / 2, 'EQUIP-DETAIL'); for (let x = X0 + 150; x < X1 - 100; x += 12 * IN) a.line(x, cy - tw / 2, x, cy + tw / 2, 'EQUIP-HIDDEN');
  a.log(`Added the ${v.wd} in ladder tray with side rails and top flanges, rungs every 12 in, ${nc} laid cables of three sizes and two stands with base plates and cross bracing (plan and 3D).`);
}

/** a low-voltage motor control centre lineup: tall sections of bucket doors with handles, pilot lights and a wireway */
function mccLine(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, n = v.n, sw = W / n, base = 80, top = 70;
  a.box(X0, YF, Z0, X1, YB, Z0 + base); a.box(X0, YF + 8, Z0 + base, X1, YB, Z1 - top); a.box(X0 - 0, YF + 4, Z1 - top, X1, YB, Z1); for (let k = 0; k < n; k++) for (const s of [0, 1]) a.box(X0 + k * sw + 10 + s * (sw - 60), YF + 30, Z1, X0 + k * sw + 40 + s * (sw - 60), YF + 90, Z1 + 0.01);
  for (let k = 0; k < n; k++) {
    const x0 = X0 + k * sw + 8, x1 = X0 + (k + 1) * sw - 8, wx = x1 - 130; const bz = Z0 + base + 20, tz = Z1 - top - 20, nb = k === 0 && n > 2 ? 1 : v.bk, bh = (tz - bz) / nb;
    a.frame(wx, bz, x1, tz, YF, YF + 12, 8); a.box(wx + 10, YF - 4, bz + 10, x1 - 10, YF + 4, tz - 10); lever(a, wx + 22, YF - 4, (bz + tz) / 2, 120);
    for (let i = 0; i < nb; i++) { const z0 = bz + i * bh + 4, z1 = bz + (i + 1) * bh - 4; a.frame(x0, z0, wx - 8, z1, YF, YF + 16, 10); a.box(x0 + 12, YF - 2, z0 + 12, wx - 20, YF + 4, z1 - 12);
      const hz = z0 + (z1 - z0) * 0.5; a.box(x0 + 40, YF - 38, hz - 44, x0 + 56, YF - 2, hz + 44); a.box(x0 + 40, YF - 38, hz - 10, x0 + 92, YF - 22, hz + 10);
      if (nb > 1) { a.ycyl(YF - 12, YF - 2, wx - 70, z1 - (z1 - z0) * 0.2, 12, 8); a.ycyl(YF - 12, YF - 2, wx - 70 - 36, z1 - (z1 - z0) * 0.2, 12, 8); } else { a.ycyl(YF - 16, YF - 2, cx - 40, tz - 160, 26, 12); a.ycyl(YF - 16, YF - 2, cx + 40, tz - 160, 26, 12); } }
    a.line(X0 + k * sw, YF, X0 + k * sw, YB, 'EQUIP-DETAIL'); a.line(wx, YF, wx, YF + 8, 'EQUIP-DETAIL');
  }
  a.box(X0, YF - 4, Z0 + base - 30, X1, YF + 8, Z0 + base);
  a.outline(); a.clear('Working space, front', X0, YF - 42 * IN, X1, YF, 80);
  a.log(`Added ${n} tall section${n > 1 ? 's' : ''} on a base channel, ${n > 2 ? 'a main door in the first section and ' : ''}hinged bucket doors with operating handles and pilot lights, a vertical wireway door beside each stack, a top wireway cap and the section joints (plan and 3D).`);
}

/** a small substation relay shelter: walls, gable roof, steel door, louvres, wall air conditioners, conduit stubs */
function ctrlHouse(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, pl = 12 * IN * 0.7, zw = Z0 + 11 * 12 * IN * 0 + (H - 40 * IN - 8 * IN * 0) * 1;
  const wallTop = Z0 + 132 * IN + 8 * IN, ov = 8 * IN;
  a.box(X0, YF, Z0, X1, YB, Z0 + 8 * IN); a.box(X0 + 6 * IN, YF + 6 * IN, Z0 + 8 * IN, X1 - 6 * IN, YB - 6 * IN, wallTop);
  prismX(a, [[YF + 0.1, wallTop], [YB - 0.1, wallTop], [YB - 0.1, wallTop + 6 * IN], [(YF + YB) / 2, Z1], [YF + 0.1, wallTop + 6 * IN]], X0 + 2, X1 - 2);
  a.box(X0 + 1, (YF + YB) / 2 - 0.02 * IN - 12, Z1 - 8, X1 - 1, (YF + YB) / 2 + 12, Z1);
  const dx = X0 + 6 * IN + 3 * IN, dw = 36 * IN; a.frame(dx, Z0 + 8 * IN, dx + dw, Z0 + 8 * IN + 84 * IN, YF, YF + 6 * IN, 3 * IN); a.box(dx + 3 * IN, YF + 6 * IN - 40, Z0 + 8 * IN + 3 * IN, dx + dw - 3 * IN, YF + 6 * IN, Z0 + 8 * IN + 84 * IN - 3 * IN);
  lever(a, dx + dw - 5 * IN, YF, Z0 + 8 * IN + 42 * IN, 90); louv(a, dx + 7 * IN, dx + dw - 7 * IN, YF, Z0 + 8 * IN + 8 * IN, Z0 + 8 * IN + 24 * IN, 40, 14);
  a.box(dx - 6 * IN, YF - 28 * IN * 0.0 - 0, Z0 + 8 * IN + 84 * IN + 4 * IN, dx + dw + 6 * IN, YF + 6 * IN, Z0 + 8 * IN + 84 * IN + 6 * IN); a.box(dx + dw / 2 - 5 * IN, YF + 1, Z0 + 8 * IN + 90 * IN, dx + dw / 2 + 5 * IN, YF + 4 * IN, Z0 + 8 * IN + 94 * IN);
  const ac = (x, z) => { a.box(x - 20 * IN, YF + 1, z - 7 * IN, x + 20 * IN, YF + 7 * IN, z + 7 * IN); louv(a, x - 17 * IN, x + 17 * IN, YF + 1, z - 5 * IN, z + 5 * IN, 28, 10); a.tube([[x + 14 * IN, YF + 7 * IN, z], [x + 14 * IN, YF + 7 * IN, z - 20 * IN]], [14, 14], 6); a.rect(x - 20 * IN, YF, x + 20 * IN, YF + 7 * IN, 'EQUIP-DETAIL'); };
  const nac = W > 15 * 12 * IN ? 3 : W > 11 * 12 * IN ? 2 : 1; for (let i = 0; i < nac; i++) ac(dx + dw + 28 * IN + i * 52 * IN > X1 - 30 * IN ? X1 - 30 * IN - i * 48 * IN : dx + dw + 28 * IN + i * 52 * IN, Z0 + 8 * IN + 78 * IN);
  for (const x of [X1 - 40 * IN, X1 - 80 * IN]) { a.box(x - 12 * IN, YB - 6 * IN - 2, Z0 + 8 * IN + 18 * IN, x + 12 * IN, YB - 6 * IN, Z0 + 8 * IN + 42 * IN); louv(a, x - 10 * IN, x + 10 * IN, YB - 6 * IN, Z0 + 8 * IN + 20 * IN, Z0 + 8 * IN + 40 * IN, 36, 12); }
  for (let k = 0; k < 4; k++) a.cyl(X0 + 6 * IN + 14 * IN + k * 8 * IN, YF + 3 * IN, Z0 + 8 * IN, Z0 + 8 * IN + 28 * IN, 26, 8);
  a.outline(); a.rect(X0 + 6 * IN, YF + 6 * IN, X1 - 6 * IN, YB - 6 * IN, 'EQUIP-DETAIL'); a.arc(dx, YF + 6 * IN, dw, 270, 360, 'EQUIP-SWING'); a.line(dx, YF + 6 * IN, dx + dw, YF + 6 * IN, 'EQUIP-DETAIL'); a.line(X0, (YF + YB) / 2, X1, (YF + YB) / 2, 'EQUIP-HIDDEN');
  a.log('Added the plinth, walls, gable roof with a ridge cap, the steel door with frame, louvre, lever handle and canopy light, wall air-conditioner units, two rear vent louvres and the cable conduit stubs (plan and 3D).');
}

/** three post-type instrument transformers (current or voltage) on a steel stand */
function instXfmr(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, cy = YF + D / 2, hs = v.st * IN, r = v.pr * IN, sp = v.sp * IN;
  for (const dx of [-sp, 0, sp]) {
    const x = cx + dx; a.box(x - r * 1.9, cy - r * 1.9, Z0 + hs, x + r * 1.9, cy + r * 1.9, Z0 + hs + 8 * IN); a.box(x - r * 1.9, cy - r * 1.9, Z0 + hs + 8 * IN, x + r * 1.9, cy - r * 1.7, Z0 + hs + 8 * IN + 1);
    for (const s of [-1, 1]) for (const t of [-1, 1]) a.tube([[x + s * r * 1.5, cy + t * r * 1.5, Z0], [x + s * r * 1.5, cy + t * r * 1.5, Z0 + hs]], [24, 24], 6);
    for (const z of [0.4, 0.75]) { a.box(x - r * 1.6, cy - r * 1.6 - 12, Z0 + hs * z, x + r * 1.6, cy - r * 1.45, Z0 + hs * z + 18); a.box(x - r * 1.6, cy + r * 1.45, Z0 + hs * z, x + r * 1.6, cy + r * 1.6 + 12, Z0 + hs * z + 18); }
    a.box(x - r * 1.0, cy - r * 1.9 - 28, Z0 + hs + 8 * IN + 10, x + r * 1.0, cy - r * 1.9, Z0 + hs + 8 * IN + 8 * IN + 70); lever(a, x + r * 0.55, cy - r * 1.9 - 28, Z0 + hs + 8 * IN + 4 * IN + 50, 60); a.box(x - r * 0.7, cy - r * 1.9 - 32, Z0 + hs + 8 * IN + 8 * IN + 20, x + r * 0.7, cy - r * 1.9 - 28, Z0 + hs + 8 * IN + 8 * IN + 50);
    const zc0 = Z0 + hs + 8 * IN, hh = Z1 - zc0 - r * 3.2 - 8 * IN; bushing(a, x, cy, zc0, hh, r * 0.55, v.sheds);
    const zh = zc0 + hh + r * 1.6; a.ell(x, cy, zh + r * 0.4, r * 1.45, r * 1.45, r * 1.2, 16, 8); a.cyl(x, cy, zh - r * 0.2, zh + r * 0.2, r * 1.2, 16); a.box(x - r * 0.9, cy - 20, zh + r * 1.6, x + r * 0.9, cy + 20, zh + r * 1.6 + 8 * 1); a.box(x - r * 0.9, cy - 20, zh + r * 1.6, x + r * 0.9, cy + 20, m.min(Z1, zh + r * 1.6 + 30));
    a.tube([[x + r * 1.5, cy + r * 1.5, Z0 + hs * 0.2], [x + r * 1.5, cy + r * 1.5, Z0 + hs]], [8, 8], 4); a.circ(x, cy, r * 1.9, 'EQUIP'); a.circ(x, cy, r * 1.0, 'EQUIP-DETAIL');
  }
  a.box(cx - sp - r * 1.9, cy - 20, Z0 + hs * 0.55, cx + sp + r * 1.9, cy + 20, Z0 + hs * 0.55 + 90); a.line(cx - sp, cy, cx + sp, cy, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
  a.log(`Added the three-column steel stand with cross braces, the porcelain columns with ${v.sheds} sheds, the oil heads with a terminal pad, a secondary terminal box with door and lever on each, the nameplates and a ground lead (plan and 3D).`);
}

const Dst = [
  fam({ cat: 'energy/distribution', title: 'Generic pole-mounted distribution transformer assembly',
    desc: (v) => `Wood pole carrying ${v.bank ? 'a bank of three' : 'a'} ${v.kva} kVA pole-mounted transformer can${v.bank ? 's' : ''} on a bracket, with a crossarm, three insulators, fuse cutouts, climbing steps and a ground wire.`,
    vs: [[10, 14, 26, 0, 360], [25, 16, 30, 0, 360], [50, 19, 34, 0, 360], [25, 16, 30, 1, 456], [50, 19, 34, 1, 480]].map(([k, d, h, b, H]) => [`${b ? '3 x ' : ''}${k} kVA${b ? ' bank' : ', single-phase'}`, 96, 44, H, 0, { kva: k, can: d, canh: h, bank: !!b }]),
    build: (a, v) => poleXfmr(a, v) }),
  fam({ cat: 'energy/distribution', title: 'Generic ladder cable tray run on floor stands',
    desc: (v) => `Ten foot run of ${v.wd} in ladder cable tray with side rails, rungs every 12 in and laid cables, held on two floor stands with base plates and cross bracing.`,
    vs: [6, 12, 18, 24, 30, 36].map((w) => [`${w} in wide, 10 ft`, 120, w + 8, 40, 0, { wd: w }]),
    build: (a, v) => trayRun(a, v) }),
  fam({ cat: 'energy/distribution', title: 'Generic motor control centre lineup',
    desc: (v) => `Low-voltage motor control centre of ${v.n} tall section${v.n > 1 ? 's' : ''}: base channel, hinged bucket doors with operating handles and pilot lights, a wireway door beside each stack and a top wireway.`,
    vs: [[1, 6], [2, 6], [3, 8], [4, 6], [5, 6], [6, 8]].map(([n, bk]) => [`${n} section${n > 1 ? 's' : ''}, ${bk} buckets each`, n * 20, 20, 90, 0, { n, bk }]),
    build: (a, v) => mccLine(a, v) }),
  fam({ cat: 'energy/distribution', title: 'Generic substation relay shelter',
    desc: (v) => `Small prefabricated relay shelter, ${v.wf} by ${v.df} ft: plinth, walls, gable roof with ridge cap, a steel door with louvre, lever handle and light, wall air conditioners, vent louvres and cable conduit stubs.`,
    vs: [[12, 8], [16, 10], [20, 12], [28, 12], [36, 14], [44, 16]].map(([w, d]) => [`${w} by ${d} ft`, w * 12, d * 12, 178, 0, { wf: w, df: d }]),
    build: (a, v) => ctrlHouse(a, v) }),
  fam({ cat: 'energy/distribution', title: 'Generic three-phase instrument transformer set on steel stand',
    desc: (v) => `Set of three post-type instrument transformers for ${v.kv} kV on a braced steel stand: porcelain columns with ${v.sheds} sheds, oil heads with terminal pads, and a secondary terminal box with door and lever at each base.`,
    vs: [[15, 80, 4, 2.4, 30, 30], [35, 100, 5, 2.8, 36, 38], [69, 135, 7, 3.2, 48, 44], [115, 165, 10, 3.6, 60, 54], [138, 190, 12, 4, 66, 60], [230, 240, 16, 4.6, 84, 72]].map(([kv, h, sh, r, sp, st]) => [`${kv} kV class`, sp * 2 + r * 4 + 12, r * 4 + 16, h, 0, { kv, sheds: sh, pr: r, sp, st }]),
    build: (a, v) => instXfmr(a, v) }),
];

// ================================================================================== oil and gas
/** a horizontal end-suction centrifugal process pump set on a baseplate with motor and coupling guard */
function procPump(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, cy = YF + D / 2, rm = v.mr * IN, bh = 6 * IN, zc = Z0 + bh + rm, mx0 = X0 + 4 * IN, mx1 = X0 + W * 0.46, gx1 = mx1 + W * 0.1, rp = rm * 0.95;
  a.box(X0, cy - D * 0.45, Z0, X1, cy + D * 0.45, Z0 + bh); a.box(X0 + 20, cy - D * 0.45 + 20, Z0 + bh, X1 - 20, cy - D * 0.45 + 50, Z0 + bh + 10); for (const k of [0.1, 0.5, 0.9]) a.box(X0 + W * k - 40, cy - D * 0.45, Z0 + bh, X0 + W * k + 40, cy + D * 0.45, Z0 + bh + 40);
  motor(a, mx0, mx1, cy, zc, rm * 0.92, true);
  a.box(mx1 + 20, cy - rm * 0.5, zc - rm * 0.5, gx1 - 10, cy + rm * 0.5, zc + rm * 0.5 + 20); a.xcyl(mx1, gx1 + 40, cy, zc, rm * 0.12, 8);
  a.box(mx1 - 20, cy - rm * 0.7, Z0 + bh, mx1 + 20, cy + rm * 0.7, zc - rm * 0.6);
  const px = gx1 + 40; a.box(px, cy - rm * 0.45, Z0 + bh, px + W * 0.12, cy + rm * 0.45, zc - rm * 0.3); a.xcyl(px, px + W * 0.16, cy, zc, rm * 0.4, 14);
  const cx1 = px + W * 0.16, cx2 = cx1 + rp * 1.1; a.xcyl(cx1, cx2, cy, zc, rp, 24); a.ell(cx2, cy, zc, rp * 0.2, rp, rp, 16, 5); flange(a, 'x', cy, zc, cx1, 1, rp * 1.06, 24, rp * 0.96, 8, rp * 1.0, 12, 0, false);
  nozz(a, 'x', cy, zc, cx2, X1 - 8, rp * 0.5, 2.0, 30); nozz(a, 'z', cx1 + rp * 0.55, cy, zc + rp * 0.8, zc + rp + rp * 0.9, rp * 0.4, 2.0, 28);
  a.xcyl(cx1 + 10, cx2, cy - rp * 1.04, zc, 8, 6); a.tube([[cx1 + rp * 0.2, cy + rp, zc], [cx1 + rp * 0.2, cy + rp * 1.3, zc + rp * 0.3], [cx1 + rp * 0.8, cy + rp * 1.3, zc + rp * 0.7]], [10, 10, 10], 5);
  gauge(a, cx1 + rp * 0.55 + rp * 0.7, cy - rp * 0.6, zc + rp * 1.4, 36);
  a.outline(); a.rect(mx0, cy - rm * 0.92, mx1, cy + rm * 0.92, 'EQUIP-DETAIL'); a.rect(mx1 + 20, cy - rm * 0.5, gx1 - 10, cy + rm * 0.5, 'EQUIP-DETAIL'); a.circ(cx1 + rp * 0.55, cy, rp * 0.8, 'EQUIP-DETAIL'); a.ellp(cx1 + rp * 0.55, cy, rp * 1.0, rp * 1.0, 'EQUIP-DETAIL');
  a.log(`Added the baseplate with grout cross members and drip rim, the ${v.hp} hp finned motor with terminal box, the coupling guard, the bearing pedestal, the volute casing with an axial flanged suction and a top flanged discharge, the gauge and the seal flush tube (plan and 3D).`);
}

/** a wellsite chemical injection skid: containment pan, drums or totes, plunger pumps and tubing */
function chemSkid(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, pan = 6 * IN, cy = YF + D / 2, n = v.n, pw = 40 * IN, tw = W - pw - 8 * IN;
  a.box(X0, YF, Z0, X1, YB, Z0 + 20); a.box(X0, YF, Z0, X1, YF + 30, Z0 + pan); a.box(X0, YB - 30, Z0, X1, YB, Z0 + pan); a.box(X0, YF, Z0, X0 + 30, YB, Z0 + pan); a.box(X1 - 30, YF, Z0, X1, YB, Z0 + pan);
  for (let x = X0 + 50; x < X1 - 60; x += 70) a.box(x, YF + 30, Z0 + 20, x + 14, YB - 30, Z0 + 50);
  const gz = Z0 + 50; a.box(X0 + 36, YF + 36, gz, X1 - 36, YB - 36, gz + 8);
  const px0 = X1 - pw;
  for (let i = 0; i < n; i++) {
    const x = X0 + 36 + tw * (i + 0.5) / n;
    if (v.tote) {
      const bw = tw / n - 70, bd = D - 140; a.box(x - bw / 2, cy - bd / 2, gz + 8, x + bw / 2, cy + bd / 2, gz + 8 + 6 * IN); a.box(x - bw / 2, cy - bd / 2, gz + 8 + 6 * IN, x + bw / 2, cy + bd / 2, gz + 8 + 6 * IN + 36 * IN);
      a.ell(x, cy, gz + 8 + 42 * IN, bw / 2 - 20, bd / 2 - 20, 2 * IN, 14, 4); a.box(x - bw * 0.3, cy - bd * 0.3, gz + 8 + 42 * IN, x + bw * 0.3, cy + bd * 0.3, gz + 8 + 44 * IN);
      for (let k = 0; k < 5; k++) { const z = gz + 8 + 6 * IN + 36 * IN * k / 4; a.box(x - bw / 2 - 8, cy - bd / 2 - 8, z, x + bw / 2 + 8, cy - bd / 2, z + 8); a.box(x - bw / 2 - 8, cy + bd / 2, z, x + bw / 2 + 8, cy + bd / 2 + 8, z + 8); }
      for (let k = 0; k <= 4; k++) { const xx = x - bw / 2 + bw * k / 4; a.box(xx - 5, cy - bd / 2 - 8, gz + 8 + 6 * IN, xx + 5, cy - bd / 2, gz + 8 + 42 * IN); }
      a.ycyl(cy - bd / 2 - 70, cy - bd / 2, x, gz + 8 + 10 * IN, 24, 10); a.cyl(x + bw * 0.25, cy + bd * 0.25, gz + 8 + 42 * IN + 2 * IN, gz + 8 + 42 * IN + 5 * IN, 44, 10);
      a.rect(x - bw / 2, cy - bd / 2, x + bw / 2, cy + bd / 2, 'EQUIP-DETAIL'); a.circ(x + bw * 0.25, cy + bd * 0.25, 44, 'EQUIP-DETAIL');
    } else {
      const dr = 11.5 * IN; a.cyl(x, cy, gz + 8, gz + 8 + 34.5 * IN, dr, 22); for (const f of [0.1, 0.5, 0.9]) a.cyl(x, cy, gz + 8 + 34.5 * IN * f - 8, gz + 8 + 34.5 * IN * f + 8, dr * 1.04, 22); a.cyl(x, cy, gz + 8 + 34.5 * IN, gz + 8 + 35 * IN, dr * 0.96, 22);
      a.cyl(x - dr * 0.4, cy, gz + 8 + 35 * IN, gz + 8 + 36 * IN, 36, 10); a.cyl(x + dr * 0.5, cy, gz + 8 + 35 * IN, gz + 8 + 36 * IN, 24, 10); a.tube([[x, cy - dr * 0.1, gz + 8 + 36 * IN], [x, cy - dr * 0.1, gz + 8 + 30 * IN], [x + dr * 0.9, cy - dr * 0.1, gz + 8 + 26 * IN]], [12, 12, 12], 6);
      a.circ(x, cy, dr, 'EQUIP-DETAIL');
    }
  }
  for (let k = 0; k < v.np; k++) {
    const y = cy + (k - (v.np - 1) / 2) * (D / 2.4 > 480 ? 480 : D / 2.6), x0 = px0 + 40; const sz = gz + 8;
    a.box(x0, y - 200, sz, X1 - 60, y + 200, sz + 12 * IN); a.box(x0 + 20, y - 150, sz + 12 * IN, x0 + 340, y + 150, sz + 12 * IN + 8 * IN); a.xcyl(x0 + 340, X1 - 80, y, sz + 12 * IN + 4 * IN, 4.5 * IN, 16); for (let f = 0; f < 6; f++) a.xcyl(x0 + 400 + f * 36, x0 + 410 + f * 36, y, sz + 12 * IN + 4 * IN, 4.8 * IN, 16);
    a.box(X1 - 80 - 90, y - 60, sz + 12 * IN + 8 * IN, X1 - 80 - 10, y + 60, sz + 12 * IN + 10 * IN); a.cyl(x0 + 150, y - 90, sz + 12 * IN + 8 * IN, sz + 12 * IN + 8 * IN + 8 * IN, 36, 10); a.cyl(x0 + 150, y - 90, sz + 12 * IN + 16 * IN, sz + 12 * IN + 18 * IN, 22, 10);
    a.tube([[x0 + 150, y, sz + 12 * IN + 8 * IN], [x0 + 150, y + 70, sz + 12 * IN + 14 * IN], [x0 + 40, y + 70, sz + 12 * IN + 14 * IN], [x0 - 120, y + 70, gz + 8 + 24 * IN]], [10, 10, 10, 10], 5); a.rect(x0, y - 200, X1 - 60, y + 200, 'EQUIP-DETAIL');
  }
  a.tube([[X1 - 130, cy - D * 0.25, gz + 40], [X1 - 30, cy - D * 0.25, gz + 40], [X1 - 30, YF + 6, gz + 40]], [10, 10, 10], 5); a.cyl(X1 - 40, cy - D * 0.3, gz + 36, gz + 70, 20, 8);
  a.outline(); a.rect(X0 + 30, YF + 30, X1 - 30, YB - 30, 'EQUIP-DETAIL');
  a.log(`Added the containment pan with grating, ${n} ${v.tote ? 'caged 275 gallon tote' : '55 gallon drum'}${n > 1 ? 's' : ''}${v.tote ? ' with pallet bases and bottom valves' : ' with rolling rings, bungs and dip tubes'}, ${v.np} plunger pump${v.np > 1 ? 's' : ''} on a stand with motor, pulsation damper and gauge, and the injection tubing (plan and 3D).`);
}

/** a low steel pipe rack with a pyramid stack of tubing or casing joints between stakes */
function pipeRack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, r = v.od * IN / 2, p = r * 2 * 1.04, n = v.n, ln = v.lay, cy = YF + D / 2, sh = 9 * IN, x0 = X0 + 14 * IN, x1 = X1 - 14 * IN, y0 = cy - n * p / 2;
  for (const f of [0.04, 0.3, 0.5, 0.7, 0.96]) { const x = x0 + (x1 - x0) * f; a.box(x - 3 * IN, YF + 6 * IN, Z0, x + 3 * IN, YB - 6 * IN, Z0 + sh); a.box(x - 5 * IN, YF + 2 * IN, Z0, x + 5 * IN, YF + 6 * IN, Z0 + 14); a.box(x - 5 * IN, YB - 6 * IN, Z0, x + 5 * IN, YB - 2 * IN, Z0 + 14); for (const s of [-1, 1]) { const yy = s < 0 ? y0 - 40 : y0 + n * p + 40; a.box(x - 20, yy - 20, Z0 + sh, x + 20, yy + 20, Z1 - 20); a.box(x - 20, yy - 20, Z1 - 30, x + 20, yy + 20, Z1 - 10); void yy; } }
  for (let k = 0; k < ln; k++) { const c = n - k; for (let i = 0; i < c; i++) { const y = y0 + p * (i + 0.5 + k * 0.5), z = Z0 + sh + r + k * p * 0.866; a.xcyl(x0 + 10, x1 - 10, y, z, r, 12); a.circ(x0 + 10, y, r, 'EQUIP-HIDDEN'); } }
  const zt = Z0 + sh + r + (ln - 1) * p * 0.866 + r;
  for (const f of [0.18, 0.5, 0.82]) { const x = x0 + (x1 - x0) * f; a.box(x - 6, y0 - 60, zt + 4, x + 6, y0 + n * p + 60, zt + 14); }
  a.outline(); a.rect(x0, y0, x1, y0 + n * p, 'EQUIP-DETAIL'); for (const f of [0.04, 0.3, 0.5, 0.7, 0.96]) a.line(x0 + (x1 - x0) * f, YF + 6 * IN, x0 + (x1 - x0) * f, YB - 6 * IN, 'EQUIP-DETAIL');
  a.log(`Added five steel sleepers with base plates, stake posts at both sides, and ${ln} stacked layers of ${v.od} in pipe joints nested in a pyramid, with chain straps on top (plan and 3D).`);
}

/** a vertical cylindrical fired process heater: legs, radiant shell with doors, burner plenum, cone, stack with damper, platform and ladder */
function firedHeater(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, R = v.dia * IN / 2, cy = YF + D / 2, lh = H * 0.1, zs0 = Z0 + lh, zs1 = Z0 + H * 0.58, zc1 = Z0 + H * 0.68, sr = R * 0.3;
  for (let k = 0; k < 6; k++) { const t = k / 6 * TAU + 0.26; a.cyl(cx + R * 0.88 * m.cos(t), cy + R * 0.88 * m.sin(t), Z0, zs0 + 10, R * 0.045, 8); a.box(cx + R * 0.88 * m.cos(t) - R * 0.1, cy + R * 0.88 * m.sin(t) - R * 0.1, Z0, cx + R * 0.88 * m.cos(t) + R * 0.1, cy + R * 0.88 * m.sin(t) + R * 0.1, Z0 + 14); }
  a.cyl(cx, cy, zs0 - 10, zs0 + 60, R * 1.03, 28); a.cyl(cx, cy, zs0 + 60, zs1, R, 32); for (const f of [0.25, 0.5, 0.75]) a.cyl(cx, cy, zs0 + (zs1 - zs0) * f - 12, zs0 + (zs1 - zs0) * f + 12, R * 1.03, 32);
  for (let k = 0; k < 5; k++) { const t = k / 5 * TAU + 0.5, c = m.cos(t), s = m.sin(t), bx = cx + R * 0.45 * c, by = cy + R * 0.45 * s; a.cone(bx, by, zs0 - 90, zs0 + 10, R * 0.08, R * 0.14, 12); a.cyl(bx, by, zs0 - 160, zs0 - 90, R * 0.06, 8); a.circ(bx, by, R * 0.1, 'EQUIP-DETAIL'); }
  a.tube([[cx, cy, zs0 - 40], [cx + R * 0.5, cy, zs0 - 120]], [R * 0.025, R * 0.025], 6);
  a.cone(cx, cy, zs1, zc1, R, sr, 28); a.cyl(cx, cy, zc1, Z1 - 20, sr, 20); a.cyl(cx, cy, Z1 - 20, Z1, sr * 1.08, 20); for (const f of [0.35, 0.65]) a.cyl(cx, cy, zc1 + (Z1 - zc1) * f - 8, zc1 + (Z1 - zc1) * f + 8, sr * 1.08, 20);
  a.box(cx - sr * 1.6, cy - sr * 0.7, zc1 + (Z1 - zc1) * 0.18, cx + sr * 1.6, cy + sr * 0.7, zc1 + (Z1 - zc1) * 0.18 + sr * 0.9); for (let k = 0; k < 2; k++) a.cyl(cx + (k ? 1 : -1) * sr * 1.1, cy - sr * 0.7 - 20, zc1 + (Z1 - zc1) * 0.45, zc1 + (Z1 - zc1) * 0.45 + 150, 22, 8);
  const dz = zs0 + (zs1 - zs0) * 0.3; a.frame(cx - R * 0.14, dz, cx + R * 0.14, dz + R * 0.3, cy - R - 24, cy - R + 10, 30); a.box(cx - R * 0.1, cy - R - 20, dz + 30, cx + R * 0.1, cy - R + 8, dz + R * 0.3 - 30); lever(a, cx + R * 0.1, cy - R - 24, dz + R * 0.15, 70);
  for (const [dx, f] of [[-0.4, 0.55], [0.4, 0.55], [-0.4, 0.82], [0.4, 0.82]]) { const z = zs0 + (zs1 - zs0) * f; a.box(cx + R * dx - 60, cy - R - 40, z - 60, cx + R * dx + 60, cy - R + 2, z + 60); a.ycyl(cy - R - 60, cy - R - 40, cx + R * dx, z, 40, 10); }
  const zp = zs0 + (zs1 - zs0) * 0.62, pr = R + 560; ring(a, 'z', cx, cy, R * 1.03, pr, zp, zp + 20, pr, 32);
  const rp = []; for (let k = 0; k <= 32; k++) { const t = k / 32 * TAU; rp.push([cx + (pr - 20) * m.cos(t), cy + (pr - 20) * m.sin(t), zp + 1000]); } a.tube(rp, rp.map(() => 14), 5); const mp = rp.map(([x, y]) => [x, y, zp + 500]); a.tube(mp, mp.map(() => 10), 4); for (let k = 0; k < 12; k++) { const t = k / 12 * TAU; a.tube([[cx + (pr - 20) * m.cos(t), cy + (pr - 20) * m.sin(t), zp + 20], [cx + (pr - 20) * m.cos(t), cy + (pr - 20) * m.sin(t), zp + 1000]], [12, 12], 5); }
  ladderX(a, cy - R - 580, cx - R * 0.7, Z0, zp, 420, m.max(8, m.round((zp - Z0) / 300)));
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, pr, 'EQUIP-DETAIL'); a.circ(cx, cy, sr, 'EQUIP-DETAIL'); a.rect(cx - R * 0.7 - 210, cy - R - 590, cx - R * 0.7 + 210, cy - R - 570, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
  a.log(`Added the six legs on base plates, the ${v.dia} in refractory shell with band rings, five floor burners with gas supply line, four sight ports, an access door with lever, the cone to the stack with a damper box and sample ports, the platform with handrails and a caged-free side ladder (plan and 3D).`);
}

/** a pipeline cathodic protection rectifier cabinet on a two-post steel frame over a pad */
function cpRect(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, cw = v.cw * IN, cd = v.cd * IN, ch = v.ch * IN, cy = YF + D / 2, zb = Z0 + 36 * IN;
  a.box(X0, YF, Z0, X1, YB, Z0 + 4 * IN);
  for (const s of [-1, 1]) { a.box(cx + s * (cw / 2 - 30) - 40, cy - 40, Z0 + 4 * IN, cx + s * (cw / 2 - 30) + 40, cy + 40, zb); a.box(cx + s * (cw / 2 - 30) - 60, cy - 60, Z0 + 4 * IN, cx + s * (cw / 2 - 30) + 60, cy + 60, Z0 + 4 * IN + 12); }
  a.box(cx - cw / 2 + 10, cy - 30, zb - 70, cx + cw / 2 - 10, cy + 30, zb - 30); a.box(cx - cw / 2 - 10, cy - cd / 2 - 10, zb, cx + cw / 2 + 10, cy + cd / 2 + 10, zb + 20);
  a.box(cx - cw / 2, cy - cd / 2, zb + 20, cx + cw / 2, cy + cd / 2, zb + ch); a.box(cx - cw / 2 - 12, cy - cd / 2 - 12, zb + ch, cx + cw / 2 + 12, cy + cd / 2 + 12, zb + ch + 26);
  const yf = cy - cd / 2; a.frame(cx - cw / 2 + 26, zb + 46, cx + cw / 2 - 26, zb + ch - 26, yf - 6, yf + 10, 18); a.box(cx - cw / 2 + 44, yf - 8, zb + 64, cx + cw / 2 - 44, yf + 4, zb + ch - 44);
  lever(a, cx + cw / 2 - 70, yf - 8, zb + ch * 0.5, 100);
  const mz = zb + ch * 0.68; for (const k of [-1, 1]) { a.ycyl(yf - 22, yf - 8, cx + k * cw * 0.2, mz, cw * 0.1, 14); a.circ(cx + k * cw * 0.2, yf - 15, cw * 0.1, 'EQUIP-DETAIL'); }
  a.box(cx - cw * 0.3, yf - 18, zb + ch * 0.32, cx + cw * 0.05, yf - 8, zb + ch * 0.4); a.ycyl(yf - 24, yf - 8, cx - cw * 0.2, zb + ch * 0.2, 16, 8); a.ycyl(yf - 24, yf - 8, cx + cw * 0.05, zb + ch * 0.2, 16, 8);
  louv(a, cx - cw / 2 + 44, cx + cw / 2 - 44, yf - 8, zb + 60, zb + 120, 22, 8);
  a.cyl(cx - cw * 0.3, cy, Z0 + 4 * IN, zb - 70, 18, 8); a.tube([[cx - cw * 0.3, cy, zb - 70], [cx - cw * 0.3, cy, zb + 20]], [18, 18], 6); a.cyl(cx + cw * 0.3, cy, Z0 + 4 * IN + 20, zb - 70, 14, 8);
  if (v.sol) { const hs = 22 * IN, t = 0.52; pvAt(a, cx - cw / 2 - 40, cx + cw / 2 + 40, cy, zb + ch + 26 + 14 * IN, hs * 0.55, t, 22, 0); a.tube([[cx - cw / 2 + 30, cy, zb + ch + 26], [cx - cw / 2 + 30, cy - 4 * IN, zb + ch + 26 + 9 * IN]], [10, 10], 5); a.tube([[cx + cw / 2 - 30, cy, zb + ch + 26], [cx + cw / 2 - 30, cy - 4 * IN, zb + ch + 26 + 9 * IN]], [10, 10], 5); }
  a.outline(); a.rect(cx - cw / 2, cy - cd / 2, cx + cw / 2, cy + cd / 2, 'EQUIP-DETAIL'); a.rect(cx - cw / 2 - 12, cy - cd / 2 - 12, cx + cw / 2 + 12, cy + cd / 2 + 12, 'EQUIP-HIDDEN'); a.clear('Working space, front', X0, YF - 36 * IN, X1, YF, 80);
  a.log(`Added the pad, two steel posts with base plates, the cross channel, the cabinet with hinged door and lever, louvres, two meters and a breaker panel, a drip-edged cap, the conduit and cable to the pad${v.sol ? ' and a tilted solar panel on the roof with its brackets' : ''} (plan and 3D).`);
}

const O = [
  fam({ cat: 'energy/oilgas', title: 'Generic end-suction process pump set on baseplate',
    desc: (v) => `Horizontal process pump set of ${v.hp} hp on a baseplate with grout cross members and a drip rim: finned motor, coupling guard, bearing pedestal, volute casing with axial flanged suction and top flanged discharge, a gauge and a seal flush tube.`,
    vs: [[3, 50, 18, 24, 5.5], [7.5, 62, 20, 28, 6.5], [15, 76, 24, 32, 8], [30, 94, 28, 38, 10], [60, 114, 32, 44, 12.5], [125, 140, 38, 52, 15]].map(([hp, w, d, h, mr]) => [`${hp} hp`, w, d, h, 0, { hp, mr }]),
    build: (a, v) => procPump(a, v) }),
  fam({ cat: 'energy/oilgas', title: 'Generic wellsite chemical injection skid',
    desc: (v) => `Chemical injection skid with a containment pan and grating, ${v.n} ${v.tote ? 'caged 275 gallon tote' : '55 gallon drum'}${v.n > 1 ? 's' : ''}, ${v.np} plunger pump${v.np > 1 ? 's' : ''} on a stand with motor, damper and gauge, and injection tubing.`,
    vs: [[1, 0, 1, 72, 34], [2, 0, 1, 96, 34], [1, 1, 1, 118, 56], [2, 1, 2, 168, 56], [3, 1, 2, 226, 56]].map(([n, t, np, w, d]) => [`${n} ${t ? 'tote' : 'drum'}${n > 1 ? 's' : ''}, ${np} pump${np > 1 ? 's' : ''}`, w, d, t ? 80 : 56, 0, { n, tote: !!t, np }]),
    build: (a, v) => chemSkid(a, v) }),
  fam({ cat: 'energy/oilgas', title: 'Generic oilfield pipe rack with stacked joints',
    desc: (v) => `Low steel pipe rack with five sleepers and stake posts holding ${v.lay} layers of ${v.od} in pipe joints, ${v.n} across the bottom layer, in a nested stack with chain straps on top.`,
    vs: [[2.875, 12, 3, 30], [2.875, 16, 4, 30], [4.5, 10, 3, 30], [4.5, 12, 4, 40], [5.5, 10, 4, 30], [5.5, 12, 5, 40]].map(([od, n, lay, ft]) => [`${od} in pipe, ${lay} layers, ${ft} ft`, ft * 12 + 40, n * od * 1.04 + 24, 9 + od * 1.04 * 0.866 * (lay - 1) + od + 8, 0, { od, n, lay }]),
    build: (a, v) => pipeRack(a, v) }),
  fam({ cat: 'energy/oilgas', title: 'Generic vertical cylindrical fired heater',
    desc: (v) => `Vertical cylindrical process heater of ${v.mm} MMBtu per hour class: six legs, a ${v.dia} in refractory shell with sight ports and an access door, floor burners with a gas line, a cone and stack with damper box, a railed platform and a side ladder.`,
    vs: [[2, 60, 300], [5, 84, 400], [10, 108, 500], [20, 138, 600], [40, 168, 720], [80, 210, 860]].map(([mm, d, h]) => [`${mm} MMBtu per hour class`, d + 50, d + 50, h, 0, { mm, dia: d }]),
    build: (a, v) => firedHeater(a, v) }),
  fam({ cat: 'energy/oilgas', title: 'Generic pipeline cathodic protection rectifier cabinet',
    desc: (v) => `Cathodic protection rectifier of ${v.amps} A on a two-post steel frame over a pad: louvred cabinet with hinged door and lever, two meters, a breaker panel, a drip cap and a conduit${v.sol ? ', with a tilted solar panel on the roof' : ''}.`,
    vs: [[10, 0, 16, 10, 20], [25, 0, 20, 12, 26], [50, 0, 24, 14, 30], [100, 0, 30, 16, 36], [200, 0, 36, 20, 42], [25, 1, 20, 12, 26]].map(([am, sol, w, d, h]) => [`${am} A${sol ? ', solar powered' : ''}`, w + 12, d + 12, 36 + h + 4 + (sol ? 24 : 0), 0, { amps: am, sol: !!sol, cw: w, cd: d, ch: h }]),
    build: (a, v) => cpRect(a, v) }),
];

const FAMS = [...G, ...R, ...Dst, ...O];
export default FAMS;
