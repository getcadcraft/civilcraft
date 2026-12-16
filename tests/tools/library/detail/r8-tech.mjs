/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, tech: 125 more gadgets, audio, smart-home and IoT devices, wearables. Original geometry; generic size classes, no makers or models. */
import { fam } from './r4-kit.mjs';
import { loft } from './com-core.mjs';

const m = Math;

// ------------------------------------------------------------------------------------------ helpers
/** rounded rectangle polygon (convex) in a 2D plane */
function rr(x0, z0, x1, z1, r, n = 4) {
  r = m.min(r, (x1 - x0) / 2 - 0.01, (z1 - z0) / 2 - 0.01); const p = [];
  for (const [cx, cz, a0] of [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 90], [x0 + r, z0 + r, 180], [x1 - r, z0 + r, 270]]) for (let i = 0; i <= n; i++) { const t = ((a0 + (90 * i) / n) * m.PI) / 180; p.push([cx + r * m.cos(t), cz + r * m.sin(t)]); }
  return p;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a rounded slab in plan (extruded in z) */
function slab(a, x0, y0, x1, y1, z0, z1, r = 20) { a.prism(rr(x0, y0, x1, y1, r), z0, z1); a.poly(rr(x0, y0, x1, y1, r)); }
/** a rounded plate seen from the front (extruded in y) */
function plate(a, x0, z0, x1, z1, y0, y1, r = 20) { prismY(a, rr(x0, z0, x1, z1, r), y0, y1); }
/** raised ribs (vent slots) on a front face */
function ribs(a, x0, z0, x1, z1, y, n, hor = true, t = 3, dy = 3) {
  for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (hor) a.box(x0, y, z0 + (z1 - z0) * f - t / 2, x1, y + dy, z0 + (z1 - z0) * f + t / 2); else a.box(x0 + (x1 - x0) * f - t / 2, y, z0, x0 + (x1 - x0) * f + t / 2, y + dy, z1); }
}
/** a half-ring band in the X-Z plane: centre (cx, cz), mid radius R, radial thickness rt, between y0 and y1, from angle t0 to t1 */
function arcBand(a, cx, cz, R, rt, y0, y1, t0 = 0, t1 = m.PI, n = 18) { for (let i = 0; i < n; i++) { const p = (k, r) => { const th = t0 + (t1 - t0) * (k / n); return [cx + r * m.cos(th), cz + r * m.sin(th)]; }; prismY(a, [p(i, R - rt / 2), p(i + 1, R - rt / 2), p(i + 1, R + rt / 2), p(i, R + rt / 2)], y0, y1); } }
/** a ring in the X-Z plane: centre (cx, cz), ring radius R, tube radius t, at depth y */
function ringXZ(a, cx, cz, R, t, y, n = 20) { arcBand(a, cx, cz, R, 2 * t, y - t, y + t, 0, 2 * m.PI, n); }
/** a small round-footed stand of feet under a body */
function feet(a, x0, x1, y0, y1, r = 12, h = 10) { for (const x of [x0, x1]) for (const y of [y0, y1]) a.cyl(x, y, a.Z0, a.Z0 + h, r, 8); }
/** a dome (half ellipsoid with flat base) lofted from sections */
function dome(a, ox, oy, z0, rx, ry, h, n = 8) { const secs = []; for (let i = 0; i <= n; i++) { const th = (i / n) * m.PI * 0.5 * 0.985, r = m.cos(th); secs.push({ z: z0 + h * m.sin(th), x: ox, y: oy, rx: rx * r + 0.01, ry: ry * r + 0.01 }); } a.add(loft(secs, 22)); }
/** rotate the triangles added since index i0 about the X axis through (py, pz): a positive angle leans the top towards the back (+Y) */
function lean(a, i0, th, py, pz) {
  const c = m.cos(th), s = m.sin(th);
  for (let i = i0; i < a.t.length; i++) a.t[i] = a.t[i].map(([x, y, z]) => [x, py + (y - py) * c + (z - pz) * s, pz - (y - py) * s + (z - pz) * c]);
}
/** set up a leaned panel: slab thickness t, bottom at z0+zb; returns the lean angle, the panel height, the pivot and a point rotator */
function leanSetup(a, t, zb = 10, zt = 2, minth = 0.1, maxth = 0.42) {
  let th = 0.3, hh = a.H;
  for (let k = 0; k < 8; k++) { const c = m.cos(th), s = m.sin(th); hh = (a.H - zb - zt - t * s) / c; const sn = (a.D - 7 - t * c) / hh; th = m.max(minth, m.min(maxth, m.asin(m.max(0.05, m.min(0.6, sn))))); }
  const c = m.cos(th), s = m.sin(th), py = a.YB - 3 - hh * s, pz = a.Z0 + zb;
  return { th, c, s, hh, py, pz, R: (y, z) => [py + (y - py) * c + (z - pz) * s, pz - (y - py) * s + (z - pz) * c] };
}
/** a two-blade rotor: blades from a hub, angle ang (radians), length r, at height z */
function blade(a, x, y, z, r, ang, w = 4, t = 1.6) {
  for (const sg of [-1, 1]) { const ca = m.cos(ang) * sg, sa = m.sin(ang) * sg, nx = -sa * w, ny = ca * w; a.prism([[x + nx * 0.5, y + ny * 0.5], [x + ca * r + nx, y + sa * r + ny], [x + ca * r - nx, y + sa * r - ny], [x - nx * 0.5, y - ny * 0.5]], z, z + t); }
}
/** a head form (an ellipsoid on a post) for wearables */
function headForm(a, cx, cy, zc, rx = 78, ry = 96, rz = 105, post = true) {
  a.ell(cx, cy, zc, rx, ry, rz, 18, 12); if (post) { a.cyl(cx, cy, a.Z0, zc - rz + 6, 14, 12); a.cyl(cx, cy, a.Z0, a.Z0 + 5, 46, 20); }
}

// ================================================================================================ GADGETS
/** a pen tablet leaned back on a foot: active area, express keys, a dial, a pen on its ledge and rear props */
function pentab(a, v) {
  const { X0, X1, YB, Z0, cx, W } = a, t = v.t || 9, L = leanSetup(a, t, 12, 2), { py, pz, hh } = L, y1 = py - t, kk = v.keys || 0, mx0 = X0 + (kk ? 40 : 18);
  a.outline(); const i0 = a.t.length;
  plate(a, X0, pz, X1, pz + hh, y1, py, 12);
  const ah = hh - 56; a.box(mx0, y1 - 1.4, pz + 34, X1 - 18, y1, pz + 34 + ah); a.box(mx0 + 4, y1 - 2.2, pz + 38, X1 - 22, y1 - 1.4, pz + 30 + ah);
  for (let k = 0; k < kk; k++) a.box(X0 + 12, y1 - 2, pz + 44 + k * ((ah - 30) / kk), X0 + 28, y1, pz + 44 + k * ((ah - 30) / kk) + 12);
  if (v.dial) { ringXZ(a, X0 + 20, pz + hh - 30, 11, 2, y1 - 1, 14); a.ycyl(y1 - 2, y1, X0 + 20, pz + hh - 30, 6, 12); }
  a.box(X0 + 26, y1 - 6, pz + 3, X1 - 26, y1, pz + 8); a.xcyl(X0 + 34, X1 - 34, y1 - 5, pz + 14, 3.6, 10);
  a.tube([[X1 - 34, y1 - 5, pz + 14], [X1 - 24, y1 - 5, pz + 14]], [3.6, 0.8], 8); a.xcyl(X0 + 34, X0 + 44, y1 - 5, pz + 14, 3.8, 10);
  a.cyl(X1 - 10, py - 1, pz + hh - 8, pz + hh - 3, 2.4, 8); a.box(cx - 12, py - 0.5, pz + 2, cx + 12, py + 1.5, pz + 6);
  lean(a, i0, L.th, py, pz);
  const [bx, bz] = L.R(py, pz + hh * 0.62); a.box(X0 + 16, py - t * L.c, Z0, X1 - 16, py + 6, pz + 1);
  for (const x of [X0 + W * 0.22, X1 - W * 0.22]) a.tube([[x, bx, bz], [x, YB - 2, Z0 + 1]], [3, 3], 8);
  a.rect(X0, py - t, X1, YB, 'EQUIP-DETAIL');
  a.log(`Added the leaned slab with an inset active area${kk ? `, ${kk} express keys` : ''}${v.dial ? ' and a touch dial' : ''}, a pen on its front ledge, a foot block and two rear props (plan and 3D).`);
}
/** a smart display on a speaker base, a pillar or as a cube: leaned screen, bezel, camera, mic holes, fabric base */
function sdisplay(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, t = 14;
  a.outline();
  if (v.kind === 'cube') {
    a.prism(rr(X0, YF, X1, YB, 20), Z0, Z0 + H * 0.22); a.poly(rr(X0, YF, X1, YB, 20), 'EQUIP-DETAIL'); ribs(a, X0 + 14, Z0 + 8, X1 - 14, Z0 + H * 0.22 - 5, YF - 1.2, 5, true, 1.4, 1.4);
    const i0 = a.t.length, L = leanSetup(a, t, H * 0.22 - 2, 2, 0.25, 0.3); plate(a, X0 + 4, L.pz, X1 - 4, L.pz + L.hh, L.py - t, L.py, 10); plate(a, X0 + 14, L.pz + 12, X1 - 14, L.pz + L.hh - 12, L.py - t - 1.4, L.py - t, 6); a.ycyl(L.py - t - 2, L.py - t, cx, L.pz + L.hh - 6, 1.8, 8);
    lean(a, i0, L.th, L.py, L.pz); for (const x of [cx - 10, cx, cx + 10]) a.cyl(x, YB - 8, Z0 + H * 0.22, Z0 + H * 0.22 + 1.5, 2.4, 6);
    a.log('Added the fabric speaker base and the leaned screen with a bezel, camera and a row of top mic holes (plan and 3D).'); return;
  }
  if (v.kind === 'pillar') {
    a.cyl(cx, cy, Z0, Z0 + 14, W * 0.38, 30); a.circ(cx, cy, W * 0.38, 'EQUIP-DETAIL'); a.cyl(cx, cy, Z0 + 14, Z0 + H * 0.28, W * 0.05, 14); a.ell(cx, cy, Z0 + H * 0.3, W * 0.07, W * 0.07, W * 0.07, 12, 8);
    const i0 = a.t.length, L = leanSetup(a, t, H * 0.3, 2, 0.1, 0.22); const sw = W * 0.5 - 4; plate(a, cx - sw, L.pz, cx + sw, L.pz + L.hh, L.py - t, L.py, 14); plate(a, cx - sw + 14, L.pz + 14, cx + sw - 14, L.pz + L.hh - 14, L.py - t - 1.4, L.py - t, 8); a.ycyl(L.py - t - 2, L.py - t, cx, L.pz + L.hh - 7, 2, 8); a.ycyl(L.py - 1, L.py + 5, cx, L.pz + L.hh * 0.5, 5, 10);
    lean(a, i0, L.th, L.py, L.pz); a.tube([[cx, cy, Z0 + H * 0.28], [cx, L.py + 6, L.pz + L.hh * 0.45]], [7, 5], 8);
    a.log('Added the weighted round foot, a pillar with a ball joint and a large leaned screen with bezel and camera (plan and 3D).'); return;
  }
  slab(a, X0, YF, X1, YB, Z0 + 3, Z0 + H * 0.3, 24); a.box(X0 + 14, YF - 1.2, Z0 + 12, X1 - 14, YF + 3, Z0 + H * 0.3 - 8); ribs(a, X0 + 18, Z0 + 14, X1 - 18, Z0 + H * 0.3 - 10, YF - 2, 6, true, 1.4, 1.4); for (const x of [X0 + 30, X1 - 30]) for (const y of [YF + 20, YB - 20]) a.cyl(x, y, Z0, Z0 + 3, 7, 8);
  const i0 = a.t.length, L = leanSetup(a, t, H * 0.3 - 2, 2, 0.15, 0.3); const sw = W * 0.5 - 6; plate(a, cx - sw, L.pz, cx + sw, L.pz + L.hh, L.py - t, L.py, 12); plate(a, cx - sw + 12, L.pz + 14, cx + sw - 12, L.pz + L.hh - 12, L.py - t - 1.4, L.py - t, 6); a.ycyl(L.py - t - 2, L.py - t, cx, L.pz + L.hh - 6, 2, 8); if (v.cam) a.box(cx + sw * 0.4, L.py - t - 3, L.pz + L.hh - 9, cx + sw * 0.4 + 14, L.py - t, L.pz + L.hh - 5);
  lean(a, i0, L.th, L.py, L.pz); for (let i = 0; i < 3; i++) a.cyl(cx - 40 + i * 40, YB - 14, Z0 + H * 0.3, Z0 + H * 0.3 + 2, 3, 8);
  a.log(`Added the rounded fabric speaker base on feet and the leaned screen with a bezel, ${v.cam ? 'a camera shutter bar' : 'a camera'} and top buttons (plan and 3D).`);
}
/** a game pad leaned on a small dock: a body with two grips, sticks, d-pad, face buttons, triggers and centre buttons */
function gamepad(a, v) {
  const { X0, X1, YB, Z0, cx, W } = a, t = v.t || 22, L = leanSetup(a, t, 16, 2, 0.15, 0.36), { py, pz, hh } = L, y1 = py - t, z = (f) => pz + hh * f, x = (f) => cx + W * f;
  a.outline(); const i0 = a.t.length;
  if (v.kind === 'retro') {
    plate(a, X0, z(0.15), X1, z(0.9), y1, py, 14); a.box(x(-0.4), y1 - 1, z(0.3), x(-0.12), y1, z(0.76)); a.box(x(-0.4), y1 - 3, z(0.46), x(-0.12), y1 - 1, z(0.6)); a.box(x(-0.33), y1 - 3, z(0.3) + 2, x(-0.19), y1 - 1, z(0.76) - 2);
    for (const [fx, fz] of [[0.2, 0.45], [0.35, 0.55]]) a.ycyl(y1 - 3, y1, x(fx), z(fz), 11, 14); for (const k of [-1, 1]) a.box(x(k * 0.08 - 0.03), y1 - 2, z(0.3), x(k * 0.08 + 0.03), y1, z(0.38));
    a.log('Added the wide flat pad body with a cross d-pad, two round face buttons, two small start and select bars and a shoulder edge (plan and 3D).');
  } else {
    const sc = v.kind === 'compact' ? 0.9 : 1;
    prismY(a, rr(x(-0.4 * sc), z(0.5), x(0.4 * sc), z(0.95), 24), y1, py);
    for (const s of [-1, 1]) prismY(a, [[x(s * 0.5 * sc), z(0.66)], [x(s * 0.22), z(0.6)], [x(s * 0.27), z(0.16)], [x(s * 0.43 * sc), z(0.2)]], y1 + 2, py - 1);
    for (const [fx, fz, fr] of [[-0.26, 0.76, 0.075], [0.16, 0.5, 0.075]]) { a.ycyl(y1 - 2, y1, x(fx), z(fz), W * fr * 1.5, 18); a.ycyl(y1 - 9, y1 - 2, x(fx), z(fz), W * fr, 16); a.ycyl(y1 - 11, y1 - 9, x(fx), z(fz), W * fr * 0.8, 14); }
    a.box(x(-0.2), y1 - 3, z(0.56) - 3, x(-0.04), y1, z(0.56) + 3); a.box(x(-0.14), y1 - 3, z(0.56) - 9, x(-0.1), y1, z(0.56) + 9);
    for (const [fx, fz] of [[0.26, 0.82], [0.34, 0.74], [0.18, 0.74], [0.26, 0.66]]) a.ycyl(y1 - 3, y1, x(fx), z(fz), W * 0.032, 12);
    for (const fx of [-0.07, 0.07]) a.ycyl(y1 - 2, y1, x(fx), z(0.8), 4.5, 10); a.ycyl(y1 - 3, y1, cx, z(0.7), 6, 12);
    for (const s of [-1, 1]) { a.box(x(s * 0.34 - 0.09), y1 + 2, z(0.95), x(s * 0.34 + 0.09), py - 1, z(0.95) + 6); a.box(x(s * 0.38 - 0.1), y1 + 4, z(0.95) + 6, x(s * 0.38 + 0.1), py - 6, z(0.95) + 9); }
    if (v.paddles) for (const s of [-1, 1]) a.box(x(s * 0.34 - 0.03), py, z(0.1), x(s * 0.34 + 0.03), py + 6, z(0.45));
    if (v.bar) arcBand(a, cx, z(0.62), W * 0.2, 4, py - 3, py - 1, 0.3, m.PI - 0.3, 14);
    a.log(`Added the body with two angled grips, two sticks with rings, a cross d-pad, four face buttons, centre buttons and two bumper and trigger pairs${v.paddles ? ', and four rear paddles' : ''}${v.bar ? ', and a light bar ring' : ''} (plan and 3D).`);
  }
  lean(a, i0, L.th, py, pz); a.box(X0 + 20, py - t * L.c, Z0, X1 - 20, py + 8, pz + 3); a.box(x(-0.3), py - 6, Z0 + 1, x(0.3), YB - 1, pz + 6); a.rect(X0 + 20, py - t, X1 - 20, YB, 'EQUIP-DETAIL');
}
/** an alarm clock in four forms */
function aclock(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.kind === 'bell') {
    const r = W * 0.36, zc = Z0 + H * 0.42; a.ycyl(YB - 26, YB - 4, cx, zc, r, 36); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.ycyl(YB - 30, YB - 26, cx, zc, r * 0.92, 36); ringXZ(a, cx, zc, r * 0.8, 1.5, YB - 31, 32);
    for (let i = 0; i < 12; i++) { const th = (i / 12) * 2 * m.PI; a.box(cx + m.cos(th) * r * 0.76 - 1, YB - 33, zc + m.sin(th) * r * 0.76 - 1, cx + m.cos(th) * r * 0.76 + 1, YB - 31, zc + m.sin(th) * r * 0.76 + 1); }
    a.tube([[cx, YB - 32, zc], [cx, YB - 32, zc + r * 0.55]], [2, 1], 6); a.tube([[cx, YB - 32, zc], [cx + r * 0.38, YB - 32, zc - r * 0.1]], [2, 1], 6); a.cyl(cx, YB - 15, zc + r * 0.1, zc + r * 0.1 + 2, 1, 6);
    for (const s of [-1, 1]) { a.ell(cx + s * r * 0.66, YB - 15, zc + r * 0.86, r * 0.34, r * 0.18, r * 0.2, 12, 8); a.tube([[cx + s * r * 0.6, YB - 15, zc + r * 0.85], [cx + s * r * 0.2, YB - 15, zc + r * 1.04]], [2, 2], 6); }
    a.tube([[cx - r * 0.2, YB - 15, zc + r * 1.04], [cx + r * 0.2, YB - 15, zc + r * 1.04]], [2.5, 2.5], 8); a.cyl(cx, YB - 15, zc + r * 0.98, zc + r * 1.14, 3, 8); for (const s of [-1, 1]) a.tube([[cx + s * r * 0.55, YB - 15, zc - r * 0.82], [cx + s * r * 0.75, YB - 15, Z0 + 1]], [3, 3], 6);
    a.log('Added the round case with a dial of twelve hour marks and three hands, two bells with a striker on top and two splayed legs (plan and 3D).'); return;
  }
  if (v.kind === 'sunrise') {
    slab(a, X0, YF, X1, YB, Z0, Z0 + H * 0.22, 26); dome(a, cx, cy, Z0 + H * 0.22, W * 0.46, D * 0.46, H * 0.62, 10); a.cyl(cx, cy, Z0 + H * 0.22, Z0 + H * 0.26, W * 0.4, 28);
    a.box(cx - 36, YF - 1.6, Z0 + H * 0.06, cx + 36, YF + 3, Z0 + H * 0.16); for (let i = 0; i < 4; i++) a.cyl(cx - 27 + i * 18, YF + 8, Z0 + H * 0.22, Z0 + H * 0.22 + 2, 3.2, 8);
    a.log('Added the rounded base with a display window and four buttons, and a lofted light dome (plan and 3D).'); return;
  }
  a.prism(rr(X0, YF, X1, YB, v.kind === 'radio' ? 12 : 18), Z0 + 4, Z1); a.poly(rr(X0, YF, X1, YB, 14), 'EQUIP-DETAIL'); feet(a, X0 + 14, X1 - 14, YF + 12, YB - 12, 6, 4);
  if (v.kind === 'radio') {
    a.box(X0 + 14, YF - 1.5, Z0 + H * 0.52, X1 - 14, YF + 2, Z1 - 10); a.box(X0 + 20, YF - 3, Z0 + H * 0.58, X0 + 20 + (W - 40) * 0.55, YF - 1.4, Z1 - 16); for (let i = 0; i < 4; i++) a.cyl(X0 + 28 + i * 14, YF + 1, Z0 + 9, Z0 + 11, 5, 8);
    ribs(a, X1 - 20 - 56, Z0 + 12, X1 - 20, Z0 + H * 0.45, YF - 1.5, 6, true, 1.6, 1.5); a.box(X0 + 20, YF - 5, Z1 - 2, X1 - 20, YB - 30, Z1 + 0.1); a.tube([[X1 - 14, YB, Z1 - 14], [X1 + 0, YB + 0, Z1 - 4]], [1.4, 1.4], 6);
    a.log('Added the wide case with a tuning display, a speaker grille, a big snooze bar on top and four buttons on feet (plan and 3D).');
  } else {
    a.box(X0 + 10, YF - 1.5, Z0 + H * 0.3, X1 - 10, YF + 2, Z1 - 12); const sw = (W - 30) / 4; for (let i = 0; i < 4; i++) { const x = X0 + 12 + i * (sw + 2) + sw * 0.5; a.box(x - sw * 0.3, YF - 2.6, Z0 + H * 0.34, x + sw * 0.3, YF - 1.5, Z1 - 16); }
    a.box(cx - 3, YF - 2.4, Z0 + H * 0.34, cx + 3, YF - 1.5, Z0 + H * 0.34 + 10); for (let i = 0; i < 3; i++)
    for (let i = 0; i < 3; i++) a.box(X0 + 20 + i * 14, YF + 12, Z1 - 0.1, X0 + 30 + i * 14, YF + 22, Z1 + 0); a.box(X1 - 20, YB - 5, Z0 + H * 0.4, X1 - 8, YB, Z0 + H * 0.4 + 8);
    a.log('Added the case with a seven-bar display window, four segment bars, three top buttons and a rear power port, on four feet (plan and 3D).');
  }
}
/** a portable thermal printer: body, paper roll bay, cutter slot, lid, feed button, LED, optionally a spool */
function tprinter(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, r = v.roll;
  a.outline(); slab(a, X0, YF, X1, YB, Z0 + 3, Z1 - (v.spool ? r * 2 + 8 : 0) , 14); feet(a, X0 + 12, X1 - 12, YF + 12, YB - 12, 5, 3);
  const top = Z1 - (v.spool ? r * 2 + 8 : 0);
  a.box(X0 + 6, YF - 0.8, top - 24, X1 - 6, YF + 1, top - 18); a.box(X0 + 10, YF - 4, top - 10, X1 - 10, YF + 6, top - 1);
  a.box(X0 + 18, YF + 8, top - 1, X1 - 18, YF + 14, top + 1.5);
  for (let i = 0; i < 6; i++) a.box(X0 + 12 + i * ((W - 24) / 6), YF + 6.2, top, X0 + 12 + i * ((W - 24) / 6) + 3, YF + 10, top + 1.5);
  a.cyl(X1 - 14, YF + 14, top, top + 2, 4.5, 12); a.cyl(X1 - 28, YF + 14, top, top + 1.4, 1.6, 8);
  if (v.spool) { a.xcyl(X0 + 6, X1 - 6, cy + 4, Z1 - r - 2, r, 28); a.xcyl(X0 + 3, X0 + 6, cy + 4, Z1 - r - 2, r * 1.15, 28); a.xcyl(X1 - 6, X1 - 3, cy + 4, Z1 - r - 2, r * 1.15, 28); a.xcyl(X0 + 6, X1 - 6, cy + 4, Z1 - r - 2, r * 0.3, 10); }
  else { a.rect(X0 + 8, YB - 30, X1 - 8, YB - 6, 'EQUIP-DETAIL'); a.xcyl(X0 + 8, X1 - 8, YB - 20, top - 2 + 0, r * 0.7, 24); }
  a.cyl(X0 + 14, YB - 5, Z0 + 12, Z0 + 14, 3, 8); a.box(X1 - 24, YB - 1, Z0 + 10, X1 - 8, YB, Z0 + 20);
  a.log(`Added the rounded case on four feet with a front paper slot and tear bar, a paper roll${v.spool ? ' on a top spool with end flanges' : ' in its bay'}, a feed button, a status LED and a rear power port (plan and 3D).`);
}
/** a dash camera clipped to a glass pane through a suction cup: body, lens, screen, mount arm, optional rear cam */
function dashcam(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline(); a.box(X0 + 2, YB - 4, Z0, X1 - 2, YB, Z1);
  if (v.kind === 'mirror') {
    const bz = Z0 + H * 0.2; a.prism(rr(X0 + 4, YF, X1 - 4, YB - 12, 14), bz, Z1 - 4); a.box(X0 + 14, YF - 1.4, bz + 8, X1 - 14, YF + 2, Z1 - 12); a.box(X0 + 18, YF - 2.4, bz + 12, X1 - 18, YF - 1.4, Z1 - 16);
    a.ycyl(YB - 12, YB, cx, Z1 - 20, 8, 14); for (const s of [-1, 1]) { a.box(cx + s * W * 0.34 - 10, YB - 14, bz - 8, cx + s * W * 0.34 + 10, YB - 4, bz + 4); } a.cyl(X0 + 22, YB - 24, Z1 - 4, Z1 - 1, 3, 8);
    a.log('Added the wide mirror-style body with a bright display face, two rear mount straps and a ball neck on the pane (plan and 3D).'); return;
  }
  const bx0 = cx - W * 0.32, bx1 = cx + W * 0.32, bz = Z0 + H * 0.2;
  a.ycyl(YB - 10, YB - 4, cx, Z1 - H * 0.18, H * 0.16, 20); a.ell(cx, YB - 14, Z1 - H * 0.2, 8, 10, 8, 10, 6); a.tube([[cx, YB - 12, Z1 - H * 0.2], [cx, cy, bz + (Z1 - bz) * 0.5]], [4, 4], 8);
  a.prism(rr(bx0, YF, bx1, cy + D * 0.16, v.kind === 'cube' ? 18 : 8), bz, Z1 - H * 0.08);
  a.ycyl(YF - 5, YF, bx1 - W * 0.14, bz + (Z1 - bz) * 0.5, H * 0.16, 22); a.ycyl(YF - 6.4, YF - 5, bx1 - W * 0.14, bz + (Z1 - bz) * 0.5, H * 0.1, 18); ringXZ(a, bx1 - W * 0.14, bz + (Z1 - bz) * 0.5, H * 0.19, 1.2, YF - 1, 20);
  if (v.screen) { a.box(bx0 + 8, cy + D * 0.16 - 1, bz + 6, bx1 - 8, cy + D * 0.16 + 3, Z1 - H * 0.1); a.box(bx0 + 12, cy + D * 0.16 + 3, bz + 10, bx1 - 12, cy + D * 0.16 + 4, Z1 - H * 0.14); for (let i = 0; i < 3; i++) a.cyl(bx0 + 14 + i * 8, YF + 6, Z1 - H * 0.08, Z1 - H * 0.08 + 1.5, 2.4, 6); }
  else for (let i = 0; i < 8; i++) a.cyl(bx0 + 10 + i * 5, YF + 6, Z1 - H * 0.08, Z1 - H * 0.08 + 1, 1, 6);
  a.cyl(bx0 + 10, YF + 10, bz + 4, bz + 5, 1.8, 6);
  if (v.rear) { a.ell(X0 + W * 0.1, cy, bz + 6, 9, 9, 7, 10, 6); a.ycyl(cy - 14, cy - 8, X0 + W * 0.1, bz + 6, 5, 10); a.tube([[X0 + W * 0.1, cy, bz + 8], [X0 + W * 0.1, cy + D * 0.2, bz + 14], [bx0, cy + D * 0.22, bz + 20]], [1.4, 1.4, 1.4], 6); }
  a.log(`Added the glass pane, a suction cup on a ball neck, the body with a lens and ring${v.screen ? ', a rear screen and three buttons' : ' and a grille of mic slots'}${v.rear ? ', and a small rear camera on a cable' : ''} (plan and 3D).`);
}
/** a drone: a body, arms with motors and rotors, feet, a camera gimbal and a battery */
function drone(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, n = v.arms, zb = Z0 + H * 0.34, ar = m.min(W, D) / 2 - v.pr - 4;
  a.outline(); slab(a, cx - v.bw, cy - v.bd, cx + v.bw, cy + v.bd, zb, zb + H * 0.3, 10); a.box(cx - v.bw * 0.7, cy - v.bd * 0.7, zb + H * 0.3, cx + v.bw * 0.7, cy + v.bd * 0.7, zb + H * 0.4);
  a.ell(cx, cy - v.bd, zb + H * 0.1, 9, 8, 8, 10, 6); a.ycyl(cy - v.bd - 3, cy - v.bd - 1, cx, zb + H * 0.1, 4.5, 10); a.cyl(cx, cy + v.bd, zb + H * 0.12, zb + H * 0.22, 1.4, 6);
  for (let i = 0; i < n; i++) {
    const th = n === 4 ? (45 + i * 90) * m.PI / 180 : (30 + i * 60) * m.PI / 180, ex = cx + m.cos(th) * ar * (n === 6 ? 1 : 1) * 0.9, ey = cy + m.sin(th) * ar * 0.9;
    a.tube([[cx, cy, zb + H * 0.18], [ex, ey, zb + H * 0.2]], [v.at, v.at], 8); a.cyl(ex, ey, zb + H * 0.08, zb + H * 0.36, v.at * 2.1, 12); a.cyl(ex, ey, zb + H * 0.36, zb + H * 0.4, v.at * 0.8, 8);
    blade(a, ex, ey, zb + H * 0.4, v.pr, th + 0.6 + i, v.pr * 0.18); a.circ(ex, ey, v.pr, 'EQUIP-DETAIL'); a.line(cx, cy, ex, ey, 'EQUIP-DETAIL');
    if (v.guard) { for (let k = 0; k < 20; k++) { const g0 = (k / 20) * 2 * m.PI, g1 = ((k + 1) / 20) * 2 * m.PI; a.tube([[ex + m.cos(g0) * v.pr * 1.05, ey + m.sin(g0) * v.pr * 1.05, zb + H * 0.38], [ex + m.cos(g1) * v.pr * 1.05, ey + m.sin(g1) * v.pr * 1.05, zb + H * 0.38]], [1.4, 1.4], 5); } a.tube([[ex, ey, zb + H * 0.38], [ex + m.cos(th) * v.pr * 1.05, ey + m.sin(th) * v.pr * 1.05, zb + H * 0.38]], [1.2, 1.2], 5); }
    if (i < 4) { const fx = ex * 0.5 + cx * 0.5, fy = ey * 0.5 + cy * 0.5; a.tube([[fx, fy, zb + H * 0.1], [fx + m.cos(th) * 8, fy + m.sin(th) * 8, Z0 + 1]], [1.8, 1.8], 6); a.cyl(fx + m.cos(th) * 8, fy + m.sin(th) * 8, Z0, Z0 + 3, 3, 6); }
  }
  a.log(`Added the body with a battery cover, a front camera gimbal, ${n} arms with motors and two-blade rotors${v.guard ? ' inside ring guards' : ''} and landing feet (plan and 3D).`);
}

// ---- extra fine detail for the simpler families (small parts that a viewer sees close up)
const XT = {
  mesh: (a, v) => { const { cx, YF, YB, Z0, Z1, H, W } = a; if (v.kind === 'pod') { for (let k = 1; k <= 4; k++) ringXZ(a, cx, Z0 + H * 0.5, H * 0.3 + k * 2.2, 0.6, YF - 0.4, 26); for (let i = 0; i < 12; i++) { const th = (i / 12) * 2 * m.PI; a.box(cx + m.cos(th) * H * 0.24 - 1, YF - 1.2, Z0 + H * 0.5 + m.sin(th) * H * 0.24 - 1, cx + m.cos(th) * H * 0.24 + 1, YF, Z0 + H * 0.5 + m.sin(th) * H * 0.24 + 1); } ribs(a, a.X0 + 10, Z0 + 18, a.X1 - 10, Z0 + 30, YB - 27.4, 4, true, 1.2, 1.4); } else if (v.kind === 'tri') { for (let i = 0; i < 24; i++) { const th = (i / 24) * 2 * m.PI; a.box(cx + m.cos(th) * W * 0.4 - 1.5, a.cy + m.sin(th) * W * 0.38 - 1.5, Z1, cx + m.cos(th) * W * 0.4 + 1.5, a.cy + m.sin(th) * W * 0.38 + 1.5, Z1 + 0); } } },
  esl: (a, v) => { const { X0, X1, YF, Z0, Z1, W, H, D } = a, n = v.n, tw = (W - 40) / n, rz = H * 0.34; for (let i = 0; i < n; i++) { const x0 = X0 + 20 + i * tw + 3, x1 = X0 + 20 + (i + 1) * tw - 3, z0 = Z0 + rz + 4, z1 = Z1 - 8, zh = z1 - z0; if (x1 - x0 < 62) continue; for (let j = 0; j < 3; j++) a.box(x0 + 11, YF - 2.8, z1 - 14 - j * zh * 0.15, x0 + 11 + (x1 - x0) * (0.55 - j * 0.1), YF - 2.2, z1 - 14 - j * zh * 0.15 + 2.4); for (let j = 0; j < 10; j++) a.box(x1 - 12 - j * 2.6, YF - 2.8, z0 + 11, x1 - 12 - j * 2.6 + 1.2, YF - 2.2, z0 + 11 + zh * 0.16); for (let j = 0; j < 4; j++) a.box(x0 + 11 + j * 6, YF - 2.8, z0 + 11, x0 + 15 + j * 6, YF - 2.2, z0 + 11 + zh * 0.22); } for (let i = 0; 6 + i * 26 + 2 < W - 6; i++) a.box(X0 + 6 + i * 26, YF + D * 0.4 - 4.6, Z0 + rz + 6.6, X0 + 8 + i * 26, YF + D * 0.4, Z0 + rz + 9.6); },
  dashcam: (a, v) => { const { cx, YF, YB, Z0, Z1, H, W, cy } = a; for (let i = 0; i < 12; i++) { const th = (i / 12) * 2 * m.PI; a.box(cx + m.cos(th) * H * 0.12 - 1, YB - 11, Z1 - H * 0.18 + m.sin(th) * H * 0.12 - 1, cx + m.cos(th) * H * 0.12 + 1, YB - 9.6, Z1 - H * 0.18 + m.sin(th) * H * 0.12 + 1); } a.box(cx - 6, YB - 12, Z1 - H * 0.04, cx + 6, YB - 8, Z1 - H * 0.02); a.tube([[cx + W * 0.2, YB - 4, Z0 + H * 0.05], [cx + W * 0.3, YB - 6, Z0 + H * 0.02], [a.X1 - 4, YB - 6, Z0 + H * 0.02]], [1.4, 1.4, 1.4], 6); for (let k = 1; k < 4; k++) a.ycyl(YB - 4.8 - k * 0.2, YB - 4, cx, Z1 - H * 0.18, H * (0.16 - k * 0.03), 20); },
  hifi: (a, v) => { const { X0, X1, YF, Z0, Z1, H, W } = a; for (let i = 0; i < 9; i++) a.cyl(X0 + 22 + i * ((W - 44) / 8), YF - 5, Z1 - 3, Z1 - 1.4, 2.4, 6); for (let i = 0; i < 5; i++) a.ycyl(YF - 7, YF - 3, X0 + 20 + i * 12, Z0 + H * 0.2, 2.8, 8); for (let i = 0; i < 12; i++) a.box(X0 + 10 + i * ((W - 20) / 12), YF - 4, Z0 + 11, X0 + 12 + i * ((W - 20) / 12), YF - 3, Z0 + 14); },
  emeter: (a, v) => { const { X0, X1, YF, Z0, Z1, H, W } = a; if (v.ct) return; for (let i = 0; i < 8; i++) a.box(X0 + 8 + (i % 4) * ((W - 16) / 4), YF - 3, Z0 + H * 0.58 + Math.floor(i / 4) * 5, X0 + 8 + (i % 4) * ((W - 16) / 4) + (W - 16) / 4 - 3, YF - 2.4, Z0 + H * 0.58 + Math.floor(i / 4) * 5 + 2.4); for (let i = 0; i < 4; i++) a.box(X0 + 6 + i * 3, YF - 3.6, Z0 + H * 0.46, X0 + 7.8 + i * 3, YF - 3.4, Z0 + H * 0.52); a.ycyl(YF - 3, YF - 2.4, X1 - 12, Z0 + H * 0.34, 1.8, 8); },
  soil: (a, v) => { const { cx, cy, W, D, Z1, H, Z0 } = a; for (let i = 0; i < 12; i++) { const th = (i / 12) * 2 * m.PI; a.cyl(cx + m.cos(th) * W * 0.4, cy + m.sin(th) * W * 0.4, Z0 + v.prong - 6, Z0 + v.prong, 1.6, 6); } for (let i = 0; i < 5; i++) a.box(cx - 8 - 0, cy - D * 0.4, Z1 - 30 - i * 5, cx + 8, cy - D * 0.4 + 1, Z1 - 28 - i * 5); },
  aclock: (a, v) => { const { X0, X1, YF, Z0, Z1, W, H, cx } = a; if (v.kind === 'bell') return; for (let i = 0; i < 10; i++) a.cyl(X0 + 10 + i * ((W - 20) / 9), YF + 4, Z1 - 0.6, Z1, 1.2, 6); for (let i = 0; i < 4; i++) a.ycyl(YF - 3, YF - 1.4, X0 + 14 + i * 9, Z0 + H * 0.18, 2.2, 8); a.box(X1 - 16, YF - 1.6, Z0 + H * 0.12, X1 - 6, YF + 0.4, Z0 + H * 0.2); },
};

const GAD = [
  fam({ cat: 'tech/gadgets', title: 'Generic pen tablet',
    desc: (v) => `Leaned pen tablet with an inset active area${v.keys ? `, ${v.keys} express keys` : ''}${v.dial ? ', a touch dial' : ''}, a pen on a front ledge, a foot block and rear props.`,
    vs: [['small, 6 in active area', 8.6, 5.6, 9.4, 0, { keys: 0 }], ['medium, 10 in active area, 4 keys', 12.4, 6.6, 12.2, 0, { keys: 4 }], ['large, 13 in active area, 8 keys and dial', 15.4, 7.2, 14.2, 0, { keys: 8, dial: 1 }], ['extra large, 16 in active area', 18.6, 8, 16.2, 0, { keys: 6, dial: 1 }], ['pocket, 4 in with 2 keys', 6.4, 4.8, 7.4, 0, { keys: 2 }]],
    build: pentab }),
  fam({ cat: 'tech/gadgets', title: 'Generic smart display',
    desc: (v) => v.kind === 'cube' ? 'Smart display with a fabric speaker base and a small leaned screen with a camera and top mic holes.' : v.kind === 'pillar' ? 'Smart display on a round weighted foot and a pillar with a ball joint and a large leaned screen.' : 'Smart display with a fabric speaker base on feet and a leaned screen with a bezel and camera.',
    vs: [['5 in cube', 5.2, 3.8, 5.4, 0, { kind: 'cube' }], ['8 in on speaker base', 8.6, 5.4, 7.2, 0, { kind: 'base' }], ['10 in with camera shutter', 10.6, 6, 8.8, 0, { kind: 'base', cam: 1 }], ['15 in on pillar', 14.4, 9, 13.6, 0, { kind: 'pillar' }], ['10 in on pillar', 10.4, 8.2, 11.4, 0, { kind: 'pillar' }]],
    build: sdisplay }),
  fam({ cat: 'tech/gadgets', title: 'Generic game pad',
    desc: (v) => v.kind === 'retro' ? 'Wide flat game pad on a small dock with a cross d-pad, two round face buttons and two start and select bars.' : `Game pad leaned on a small dock with two angled grips, two sticks, a d-pad, four face buttons, centre buttons and bumper and trigger pairs${v.paddles ? ', and four rear paddles' : ''}${v.bar ? ', and a light bar' : ''}.`,
    vs: [['standard', 6.4, 4.4, 4.4, 0, { kind: 'std' }], ['compact', 5.6, 4.2, 4.2, 0, { kind: 'compact' }], ['with rear paddles', 6.4, 4.6, 4.6, 0, { kind: 'std', paddles: 1 }], ['retro two-button', 6.2, 3.6, 3.2, 0, { kind: 'retro' }], ['with light bar', 6.4, 4.4, 4.4, 0, { kind: 'std', bar: 1 }]],
    build: gamepad }),
  fam({ cat: 'tech/gadgets', title: 'Generic alarm clock',
    desc: (v) => v.kind === 'bell' ? 'Round twin-bell alarm clock with a dial, three hands, a striker, two bells and two legs.' : v.kind === 'sunrise' ? 'Sunrise alarm clock: a rounded base with a display window and four buttons under a lofted light dome.' : v.kind === 'radio' ? 'Clock radio: a wide case with a tuning display, a speaker grille, a big snooze bar and four buttons.' : 'Digital alarm clock with a seven-bar display window, three top buttons and a rear power port.',
    vs: [['digital, 4 in', 4.4, 2.2, 2.2, 0, { kind: 'digital' }], ['clock radio, 8 in', 8.2, 4.2, 3.6, 0, { kind: 'radio' }], ['twin-bell, 4 in', 4.2, 2.2, 5.6, 0, { kind: 'bell' }], ['sunrise lamp, 7 in', 7, 7, 5.6, 0, { kind: 'sunrise' }]],
    build: (a, v) => { aclock(a, v); XT.aclock(a, v); } }),
  fam({ cat: 'tech/gadgets', title: 'Generic portable thermal printer',
    desc: (v) => `Portable thermal printer with a front paper slot and tear bar, a ${v.spool ? 'paper roll on a top spool' : 'paper roll in its bay'}, a feed button and an LED.`,
    vs: [['pocket label, 2 in', 3.4, 3, 2, 0, { roll: 14 }], ['receipt, 58 mm', 4.4, 4.4, 2.8, 0, { roll: 18 }], ['receipt, 80 mm', 5.6, 5.8, 3.8, 0, { roll: 22 }], ['shipping label, 4 in on spool', 7, 6, 6, 0, { roll: 26, spool: 1 }]],
    build: tprinter }),
  fam({ cat: 'tech/gadgets', title: 'Generic dash camera',
    desc: (v) => `Dash camera on a glass pane with a suction cup on a ball neck, a body with a lens ring${v.screen ? ' and a rear screen' : ''}${v.rear ? ' and a small rear camera on a cable' : ''}, mic holes and a power cable.`,
    vs: [['compact cube', 3, 2.2, 2.6, 0, { kind: 'cube' }], ['with 3 in screen', 3.6, 2.6, 2.8, 0, { kind: 'box', screen: 1 }], ['dual with rear camera', 4.4, 3, 2.8, 0, { kind: 'box', screen: 1, rear: 1 }], ['mirror type, 10 in', 10, 2.6, 3, 0, { kind: 'mirror' }]],
    build: (a, v) => { dashcam(a, v); XT.dashcam(a, v); } }),
  fam({ cat: 'tech/gadgets', title: 'Generic camera drone',
    desc: (v) => `Drone with a body, a front camera gimbal, ${v.arms} arms with motors and two-blade rotors${v.guard ? ' inside ring guards' : ''}, and landing feet.`,
    vs: [['palm size with guards, 3 in', 4.4, 4.4, 1.8, 0, { arms: 4, bw: 22, bd: 22, pr: 22, at: 2, guard: 1 }], ['foldable, 8 in', 11, 11, 2.8, 0, { arms: 4, bw: 34, bd: 50, pr: 56, at: 3 }], ['racing frame, 5 in', 9, 9, 2.2, 0, { arms: 4, bw: 28, bd: 36, pr: 63, at: 3.4 }], ['camera, 14 in', 17, 17, 4.4, 0, { arms: 4, bw: 60, bd: 60, pr: 90, at: 5 }], ['hexacopter, 24 in', 27, 27, 6.4, 0, { arms: 6, bw: 80, bd: 80, pr: 130, at: 6 }]],
    build: drone }),
];

// ================================================================================================ AUDIO
/** a subwoofer: a rounded cabinet with a driver (front or down firing), a port, feet and a control panel */
function sub(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, fh = v.kind === 'down' ? 22 : 8, zc = Z0 + fh + (Z1 - Z0 - fh) * 0.56, r = v.dr;
  a.outline(); feet(a, X0 + 24, X1 - 24, YF + 24, YB - 24, v.kind === 'down' ? 12 : 9, fh);
  a.prism(rr(X0, YF, X1, YB, 22), Z0 + fh, Z1); a.poly(rr(X0, YF, X1, YB, 22), 'EQUIP-DETAIL');
  if (v.kind === 'down') {
    a.cyl(cx, cy, Z0 + fh - 4, Z0 + fh, r * 1.05, 26); a.circ(cx, cy, r, 'EQUIP-HIDDEN');
    a.box(cx - W * 0.3, YF - 1.4, Z1 - 40, cx + W * 0.3, YF + 1, Z1 - 20); for (let i = 0; i < 3; i++) a.ycyl(YF - 6, YF, cx - 30 + i * 30, Z1 - 70, 8, 14); a.box(cx - 40, YF - 1.4, Z0 + fh + 14, cx + 40, YF + 1, Z0 + fh + 30);
    a.log('Added the rounded cabinet on four tall feet with a down-firing driver ring below, a front display strip, three knobs, a badge plate and a rear panel (plan and 3D).');
  } else if (v.kind === 'slot') {
    a.ycyl(YF - 8, YF + 2, cx, zc + (Z1 - Z0) * 0.12, r * 1.08, 30); ringXZ(a, cx, zc + (Z1 - Z0) * 0.12, r * 0.95, 4, YF - 8, 28); a.ycyl(YF - 12, YF - 8, cx, zc + (Z1 - Z0) * 0.12, r * 0.8, 26); a.ell(cx, YF - 12, zc + (Z1 - Z0) * 0.12, r * 0.22, 6, r * 0.22, 12, 8);
    a.box(cx - W * 0.36, YF - 2, Z0 + fh + 14, cx + W * 0.36, YF + 1, Z0 + fh + 36);
    a.log('Added the tall cabinet with a large front driver, a surround ring and dust cap, a wide slot port under it and a rear panel (plan and 3D).');
  } else {
    a.ycyl(YF - 6, YF + 2, cx - (v.kind === 'desk' ? 0 : 0), zc, r * 1.1, 30); ringXZ(a, cx, zc, r * 0.97, 4, YF - 6, 28); a.ycyl(YF - 10, YF - 6, cx, zc, r * 0.8, 26); a.ell(cx, YF - 10, zc, r * 0.22, 6, r * 0.22, 12, 8);
    if (v.kind === 'port') { a.ycyl(YF - 4, YF + 4, cx + W * 0.3, Z0 + fh + 40, 22, 18); a.ycyl(YF - 5, YF - 4, cx + W * 0.3, Z0 + fh + 40, 17, 14); }
    if (v.kind === 'cube') { a.frame(X0 + 14, Z0 + fh + 14, X1 - 14, Z1 - 14, YF - 3, YF + 1, 5); }
    a.ycyl(YF - 4, YF, X0 + 22, Z0 + fh + 14, 3, 6); a.box(cx - 24, YF - 1, Z0 + fh + 6, cx + 24, YF + 0.5, Z0 + fh + 14);
    a.log(`Added the rounded cabinet on four feet with a front driver, surround and dust cap${v.kind === 'port' ? ', a round front port tube' : v.kind === 'cube' ? ', a grille frame' : ''}, a power LED and a rear panel (plan and 3D).`);
  }
  a.box(X0 + 20, YB - 1, Z0 + fh + 20, X1 - 20, YB + 0, Z0 + fh + 90); for (let i = 0; i < 3; i++) a.cyl(X0 + 40 + i * 24, YB - 8, Z0 + fh + 60, Z0 + fh + 62, 2.4, 6);
}
/** an audio interface: a desktop wedge or a 1U rack unit with combo inputs, gain knobs, a monitor knob and meters */
function aif(a, v) {
  const { X0, X1, YF: YF0, YB, Z0, Z1, cx, cy, W, D, H } = a, n = v.n, YF = YF0 + (v.rack ? 10 : 0);
  a.outline();
  if (v.rack) {
    a.box(X0, YF + 40, Z0, X1, YB, Z1); a.box(X0 + 6, YF, Z0 + 2, X1 - 6, YF + 40, Z1 - 2); for (const s of [0, 1]) a.box(s ? X1 - 6 : X0, YF, Z0, s ? X1 : X0 + 6, YF + 4, Z1);
    for (const x of [X0 + 14, X1 - 14]) a.ycyl(YF - 1, YF, x, Z0 + H / 2, 3, 8);
    const sw = (W - 220) / n; for (let i = 0; i < n; i++) { const x = X0 + 24 + (i + 0.5) * sw; a.ycyl(YF - 5, YF, x, Z0 + H * 0.64, 12, 18); a.ycyl(YF - 5, YF - 4, x, Z0 + H * 0.64, 7, 12); a.ycyl(YF - 8, YF, x, Z0 + H * 0.28, 7, 14); }
    a.box(X1 - 190, YF - 1.4, Z0 + 12, X1 - 24, YF + 0.5, Z1 - 12); a.ycyl(YF - 9, YF, X1 - 50, Z0 + H * 0.5, 11, 16);
    for (let i = 0; i < 8; i++) a.box(X1 - 180 + i * 10, YF - 3, Z0 + 16, X1 - 174 + i * 10, YF, Z1 - 16);
    a.log(`Added the 1U rack panel with ears, ${n} combo inputs with gain knobs, eight meter bars, a large monitor knob and a rear body (plan and 3D).`); return;
  }
  const zs = Z0 + H * 0.55; prismX(a, [[YF, Z0], [YB, Z0], [YB, Z1], [YF + D * 0.3, Z1], [YF, zs]], X0, X1); a.rect(X0, YF, X1, YF + D * 0.3, 'EQUIP-DETAIL');
  const sw = (W - 120) / n;
  for (let i = 0; i < n; i++) { const x = X0 + 14 + (i + 0.5) * sw; a.ycyl(YF - 4, YF, x, Z0 + H * 0.34, 9, 18); a.ycyl(YF - 4, YF - 3, x, Z0 + H * 0.34, 5, 12); a.ycyl(YF - 9, YF, x, Z0 + H * 0.16, 5.4, 12); a.box(x - 1.2, YF - 5, Z0 + H * 0.2, x + 1.2, YF - 4, Z0 + H * 0.28); }
  a.ycyl(YF - 12, YF, X1 - 46, Z0 + H * 0.3, 15, 22); a.ycyl(YF - 13, YF - 12, X1 - 46, Z0 + H * 0.3, 6, 12); a.ycyl(YF - 8, YF, X1 - 16, Z0 + H * 0.16, 3.4, 10);
  for (let i = 0; i < 6; i++) a.box(X1 - 94 + i * 6, YF + D * 0.05, zs + 2 * ((YF + D * 0.3 - (YF + D * 0.05)) / D) + (Z1 - zs) * 0.12, X1 - 90 + i * 6, YF + D * 0.12, Z1 - 4);
  a.log(`Added the wedge case with ${n} combo inputs, each with a gain knob and a signal ring, a large monitor knob, a headphone jack and a row of meter bars (plan and 3D).`);
}
/** a wireless microphone set: a receiver with antennas, handheld mics in cradles or a belt pack with a lapel mic */
function wmic(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, rw = W * 0.58, rx1 = X0 + rw, rh = H * 0.28;
  a.outline(); a.box(X0, YF, Z0, rx1, YB, Z0 + rh); a.rect(X0, YF, rx1, YB, 'EQUIP'); a.box(X0 + 8, YF - 1.4, Z0 + rh * 0.3, X0 + 74, YF + 0.5, Z0 + rh - 6);
  for (let i = 0; i < 3; i++) a.ycyl(YF - 4, YF, X0 + 96 + i * 22, Z0 + rh * 0.5, 6, 12); a.cyl(rx1 - 18, YF + 8, Z0 + rh, Z0 + rh + 1.5, 3, 8);
  for (const s of [0, 1]) { const ax = X0 + 20 + s * (rw - 40); a.cyl(ax, YB - 14, Z0 + rh, Z0 + rh + 18, 5, 10); a.tube([[ax, YB - 14, Z0 + rh + 14], [ax + (s ? 24 : -24) , YB - 14, Z0 + H * 0.92]], [3, 2.2], 8); a.ell(ax + (s ? 24 : -24), YB - 14, Z0 + H * 0.92, 3.4, 3.4, 4, 8, 6); }
  if (v.pack) {
    const px = rx1 + (X1 - rx1) * 0.5; a.prism(rr(px - 36, YF + 14, px + 36, YB - 16, 8), Z0, Z0 + H * 0.34); a.box(px - 24, YF + 12.6, Z0 + H * 0.16, px + 24, YF + 14, Z0 + H * 0.3); a.cyl(px + 24, YB - 16, Z0 + H * 0.34, Z0 + H * 0.5, 3, 8); a.cyl(px - 18, YF + 22, Z0 + H * 0.34, Z0 + H * 0.34 + 2, 4, 10);
    a.tube([[px, cy, Z0 + H * 0.2], [px - 20, cy - 20, Z0 + H * 0.12], [px + 30, YF + 8, Z0 + H * 0.06]], [1.5, 1.5, 1.5], 6);
    if (v.pack === 'lav') { a.ell(px + 30, YF + 8, Z0 + H * 0.06, 6, 3, 3, 8, 6); a.box(px + 26, YF + 4, Z0 + H * 0.06 + 3, px + 34, YF + 12, Z0 + H * 0.1); }
    else { a.tube([[px + 30, YF + 8, Z0 + H * 0.06], [px + 60, YF + 6, Z0 + H * 0.5]], [1.8, 1.8], 6); arcBand(a, px + 10, Z0 + H * 0.52, 50, 3, YF + 4, YF + 8, 0.2, 2.9, 14); a.ell(px + 60, YF + 6, Z0 + H * 0.5, 5, 3, 3, 8, 6); }
    a.log(`Added the receiver with a display, three knobs and two antennas, and a belt pack with an antenna stub, a switch, and a cable to a ${v.pack === 'lav' ? 'lapel mic' : 'headset boom mic'} (plan and 3D).`); return;
  }
  const n = v.mics, hw = (X1 - rx1) / n;
  for (let i = 0; i < n; i++) { const x = rx1 + hw * (i + 0.5); a.cyl(x, cy, Z0, Z0 + 6, 20, 16); a.cyl(x, cy, Z0 + 6, Z0 + H * 0.1, 7, 10); a.cone(x, cy, Z0 + H * 0.1, Z0 + H * 0.55, 13, 17, 16); a.cyl(x, cy, Z0 + H * 0.3, Z0 + H * 0.32, 18, 16); a.ell(x, cy, Z0 + H * 0.74, 28, 28, 30, 16, 10); a.cyl(x, cy, Z0 + H * 0.55, Z0 + H * 0.6, 29, 16); a.circ(x, cy, 20, 'EQUIP-DETAIL'); a.box(x - 4, cy - 17, Z0 + H * 0.38, x + 4, cy - 12, Z0 + H * 0.46); }
  a.log(`Added the receiver with a display, three knobs and two antennas, and ${n} handheld mic${n > 1 ? 's' : ''} in round charging cradles, each with a grille ball and switch (plan and 3D).`);
}
/** a desk boom arm with a clamp, two arm sections, a shock mount, a pop filter and a mic */
function boom(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, dz = Z0 + v.desk, bx = X0 + 34;
  a.outline(); a.box(X0, YF + D * 0.2, Z0, X0 + 90, YB - D * 0.1, dz - 2 + 0, 0); a.box(X0, YF + D * 0.2, Z0, X0 + 70, YB - D * 0.1, dz);
  a.box(bx - 22, cy - 14, dz, bx + 22, cy + 14, dz + 10); a.cyl(bx, cy, dz - 36, dz - 8, 3, 6); a.cyl(bx, cy, dz - 44, dz - 36, 12, 12);
  a.cyl(bx, cy, dz + 10, dz + v.post, 10, 14); const ez = dz + v.post, ex = bx + v.l1;
  a.ell(bx, cy, ez, 14, 14, 14, 10, 8); a.tube([[bx, cy, ez], [ex, cy, ez + v.rise]], [7, 7], 10); for (let i = 1; i < 6; i++) { const f = i / 6; a.ell(bx + (ex - bx) * f, cy, ez + v.rise * f, 8.5, 8.5, 8.5, 8, 6); }
  a.ell(ex, cy, ez + v.rise, 12, 12, 12, 10, 8); const mx = ex + v.l2, mz = ez + v.rise - v.drop; a.tube([[ex, cy, ez + v.rise], [mx, cy, mz]], [6, 6], 10); a.ell(mx, cy, mz, 10, 10, 10, 10, 8);
  a.tube([[mx, cy, mz], [mx, cy, mz - 20]], [3, 3], 6); 
  const sz = mz - 56; a.xcyl(mx - 34, mx + 34, cy, sz, 3, 8); a.cyl(mx - 34, cy, sz - 22, sz + 22, 2.6, 6); a.cyl(mx + 34, cy, sz - 22, sz + 22, 2.6, 6); a.cyl(mx, cy, sz - 34, sz + 34, 24, 24); a.cyl(mx, cy, sz - 34, sz - 33, 28, 24);
  a.cyl(mx, cy, mz - 20, mz - 16, 8, 10);
  if (v.pop) { a.ycyl(cy + 26, cy + 28, mx, sz, 52, 30); ringXZ(a, mx, sz, 52, 2.4, cy + 27, 28); a.tube([[mx, cy + 26, sz - 50], [bx + v.l1 * 0.9, cy + 26, ez + v.rise * 0.4]], [1.6, 1.6], 6); }
  a.circ(ex, cy, 9, 'EQUIP-DETAIL'); a.circ(mx, cy, 24, 'EQUIP-DETAIL'); a.line(bx, cy, ex, cy, 'EQUIP-DETAIL'); a.line(ex, cy, mx, cy, 'EQUIP-DETAIL');
  a.log(`Added the desk edge with a C-clamp, a post, a sprung arm of two sections with joints, a ${v.pop ? 'pop filter on a gooseneck, ' : ''}a shock mount with a mic capsule hanging at the end (plan and 3D).`);
}
/** a party speaker on wheels: tall tower with stacked woofers, a horn tweeter, light rings, a top panel and a pull handle */
function party(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, n = v.nw, r = v.wr, bz = Z0 + 36;
  a.outline(); a.prism(rr(X0, YF, X1, YB, 24), bz, Z1 - 22); a.poly(rr(X0, YF, X1, YB, 24), 'EQUIP-DETAIL');
  for (const s of [-1, 1]) { a.xcyl(cx + s * (W * 0.5 - 4), cx + s * (W * 0.5 + 2), YB - 40, Z0 + 28, 28, 16); a.box(cx + s * W * 0.4 - 8, YB - 50, Z0 + 20, cx + s * W * 0.4 + 8, YB - 30, bz); }
  a.prism(rr(X0 + 8, YF + 6, X1 - 8, YB - 6, 20), Z1 - 22, Z1 - 8); a.box(X0 + 20, YF + 14, Z1 - 8, X1 - 20, YF + 60, Z1 - 4); for (let i = 0; i < 4; i++) a.cyl(X0 + 40 + i * ((W - 80) / 3), YF + 36, Z1 - 4, Z1 - 1, 7, 10);
  const span = (Z1 - 22 - bz) * 0.78; for (let i = 0; i < n; i++) { const z = bz + 28 + r + (n === 1 ? span * 0.45 : i * ((span - 2 * r) / (n - 1))); a.ycyl(YF - 6, YF + 2, cx, z, r * 1.14, 30); ringXZ(a, cx, z, r * 1.02, 4.4, YF - 6, 28); a.ycyl(YF - 10, YF - 6, cx, z, r * 0.84, 26); a.ell(cx, YF - 10, z, r * 0.22, 6, r * 0.22, 12, 8); if (v.lights) ringXZ(a, cx, z, r * 1.3, 3, YF - 1, 30); }
  const tz = Z1 - 22 - 40; a.ycyl(YF - 14, YF + 2, cx, tz, 34, 20); a.cone(cx, YF - 14, tz, tz, 0, 0, 3); a.ycyl(YF - 22, YF - 14, cx, tz, 22, 18); a.ycyl(YF - 24, YF - 22, cx, tz, 12, 12);
  for (const s of [-1, 1]) a.tube([[cx + s * W * 0.36, YB - 10, Z1 - 22], [cx + s * W * 0.36, YB - 10, Z1 + 0 - 4]], [5, 5], 6);
  a.box(X0 + 20, YF - 1.2, bz + 8, X1 - 20, YF + 1, bz + 22);
  a.log(`Added the rounded tower on two big wheels with ${n} woofer${n > 1 ? 's' : ''} with surrounds, a horn tweeter, ${v.lights ? 'light rings round each woofer, ' : ''}a top control panel with four knobs and a rear carry handle (plan and 3D).`);
}
/** a desktop synthesizer module with a sloping panel: knobs, sliders, step buttons, mini keys, a display and side cheeks */
function synth(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, fz = Z0 + H * 0.34, ch = v.kind === 'slider' ? 16 : 0;
  a.outline(); const zf = (y) => fz + (Z1 - fz) * ((y - YF) / (YB - YF));
  prismX(a, [[YF, Z0], [YB, Z0], [YB, Z1], [YF, fz]], X0 + ch, X1 - ch); a.rect(X0, YF, X1, YB, 'EQUIP');
  if (ch) for (const s of [0, 1]) prismX(a, [[YF - 4, Z0], [YB, Z0], [YB, Z1 + 6], [YF - 4, fz + 10]], s ? X1 - ch : X0, s ? X1 : X0 + ch);
  if (v.kind === 'keys') {
    for (let i = 0; i < v.nk; i++) { const kw = (W - 40) / v.nk; a.box(X0 + 20 + i * kw + 0.8, YF - 8, fz - 4, X0 + 20 + (i + 1) * kw - 0.8, YF + 30, fz + 10 - 2); }
    for (let i = 0; i < v.nk; i++) if ([1, 3, 6, 8, 10].includes(i % 12 % 12 === 0 ? 99 : i % 12)) { const kw = (W - 40) / v.nk; a.box(X0 + 20 + (i + 1) * kw - kw * 0.28, YF - 2, fz + 8, X0 + 20 + (i + 1) * kw + kw * 0.28, YF + 18, fz + 14); }
  }
  const rows = v.kind === 'seq' ? 1 : 2, cols = v.knobs;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = X0 + ch + 34 + c * ((W - 2 * ch - 150) / m.max(1, cols - 1)), y = YF + D * (v.kind === 'keys' ? 0.5 : 0.72) + (r ? -D * 0.2 : D * 0.0), z = zf(y); a.cyl(x, y, z, z + 10, 7, 14); a.cyl(x, y, z + 10, z + 12, 4, 10); a.box(x - 0.8, y - 7, z + 12, x + 0.8, y, z + 12.8); }
  if (v.kind === 'slider') for (let c = 0; c < 8; c++) { const x = X0 + ch + 30 + c * ((W - 2 * ch - 150) / 7), y0 = YF + D * 0.2, y1 = YF + D * 0.55; a.box(x - 1.6, y0, zf(y0), x + 1.6, y1, zf(y0) + 1.2); const yk = y0 + (y1 - y0) * (0.3 + 0.06 * c); a.box(x - 5, yk - 4, zf(yk), x + 5, yk + 4, zf(yk) + 7); }
  if (v.kind === 'seq') for (let c = 0; c < 16; c++) { const x = X0 + ch + 20 + c * ((W - 2 * ch - 160) / 15), y = YF + D * 0.35; a.box(x - 7, y - 8, zf(y - 8), x + 7, y + 8, zf(y) + 6); a.cyl(x, y + 20, zf(y + 20), zf(y + 20) + 2, 2, 6); }
  const dx = X1 - ch - 100; a.box(dx, YF + D * 0.55, zf(YF + D * 0.55), dx + 76, YF + D * 0.88, zf(YF + D * 0.88) + 3); a.box(dx + 4, YF + D * 0.58, zf(YF + D * 0.58) + 3, dx + 72, YF + D * 0.85, zf(YF + D * 0.85) + 3.6);
  for (let i = 0; i < 6; i++) a.ycyl(YB - 1, YB + 0, X0 + ch + 30 + i * 22, Z0 + 16, 5, 8);
  a.log(`Added the sloped panel${ch ? ' between wooden-style cheeks' : ''} with ${rows * cols} knobs${v.kind === 'keys' ? ` and a ${v.nk}-note mini keyboard along the front` : ''}${v.kind === 'slider' ? ', eight sliders with caps' : ''}${v.kind === 'seq' ? ' and a row of sixteen step buttons' : ''}, a display and rear jacks (plan and 3D).`);
}
/** a hi-fi component: CD player (slot or open tray), twin cassette deck or a radio tuner, with feet and a front display */
function hifi(a, v) {
  const { X0, X1, YF: YF0, YB, Z0, Z1, cx, cy, W, D, H } = a;
  const YF = YF0 + (v.open ? 80 : 12);
  a.outline(); feet(a, X0 + 24, X1 - 24, YF + 24, YB - 24, 10, 7); a.box(X0, YF, Z0 + 7, X1, YB, Z1);
  a.box(X0 + 4, YF - 3, Z0 + 11, X1 - 4, YF, Z1 - 4); a.box(X0 + 4, YF - 3, Z1 - 4, X1 - 4, YB, Z1 + 0);
  const zc = Z0 + H * 0.52;
  if (v.kind === 'cd') {
    a.box(cx - W * 0.2, YF - 4, zc + 4, cx + W * 0.2, YF + 4, zc + 12); a.box(cx - W * 0.2, YF - 8, zc - 8, cx + W * 0.2, YF - 3, zc - 4);
    if (v.open) { a.box(cx - W * 0.2 + 6, YF - 74, zc - 10, cx + W * 0.2 - 6, YF - 8, zc - 7); a.cyl(cx, YF - 44, zc - 7, zc - 5.8, 60, 36); a.cyl(cx, YF - 44, zc - 5.8, zc - 5, 12, 14); }
    else a.box(cx - W * 0.2, YF - 4, zc - 12, cx + W * 0.2, YF + 4, zc - 8);
    a.box(X0 + 20, YF - 4.6, Z0 + H * 0.3, X0 + 80, YF - 3, Z1 - 16); for (let i = 0; i < 5; i++) a.box(X1 - 150 + i * 26, YF - 6, Z0 + H * 0.3, X1 - 132 + i * 26, YF - 3, Z0 + H * 0.3 + 12); a.ycyl(YF - 10, YF - 3, X1 - 24, Z1 - 16, 8, 16);
    a.log(`Added the case on feet with a ${v.open ? 'motorised open tray holding a disc' : 'disc slot'}, a display window, five transport buttons and a volume knob (plan and 3D).`);
  } else if (v.kind === 'tape') {
    for (const s of [-1, 1]) { const x = cx + s * W * 0.22; a.box(x - W * 0.16, YF - 4, Z0 + H * 0.2, x + W * 0.16, YF + 3, Z0 + H * 0.82); a.box(x - W * 0.13, YF - 6, Z0 + H * 0.4, x + W * 0.13, YF - 4, Z0 + H * 0.78); for (const t of [-1, 1]) a.ycyl(YF - 7, YF - 6, x + t * W * 0.06, Z0 + H * 0.6, 10, 16); for (let i = 0; i < 5; i++) a.box(x - W * 0.14 + i * (W * 0.28 / 5), YF - 6, Z0 + H * 0.22, x - W * 0.14 + (i + 0.85) * (W * 0.28 / 5), YF - 4, Z0 + H * 0.34); }
    a.box(cx - 18, YF - 5, Z0 + H * 0.4, cx + 18, YF - 3, Z0 + H * 0.7); a.ycyl(YF - 10, YF - 3, cx, Z0 + H * 0.24, 7, 14);
    a.log('Added the case on feet with two cassette doors, each with a window and two reels and a row of five buttons, a centre display and a knob (plan and 3D).');
  } else {
    a.box(X0 + 30, YF - 5, Z0 + H * 0.4, X1 - 30, YF - 3, Z1 - 16); for (let i = 0; i < 24; i++) a.box(X0 + 36 + i * ((W - 72) / 24), YF - 6, Z0 + H * 0.64, X0 + 37.4 + i * ((W - 72) / 24), YF - 5, Z1 - 20); a.box(cx - 10, YF - 7, Z0 + H * 0.4 + 4, cx - 8, YF - 5, Z1 - 20);
    for (const s of [-1, 1]) a.ycyl(YF - 12, YF - 3, cx + s * W * 0.4, zc, 16, 20); for (let i = 0; i < 6; i++) a.box(X0 + 40 + i * 20, YF - 6, Z0 + 12, X0 + 54 + i * 20, YF - 3, Z0 + 24);
    a.log('Added the case on feet with a wide tuning scale and needle, two large tuning knobs and a row of six preset keys (plan and 3D).');
  }
}

const AUD = [
  fam({ cat: 'tech/audio', title: 'Generic subwoofer',
    desc: (v) => `Subwoofer with a rounded cabinet, ${v.kind === 'down' ? 'a down-firing driver, tall feet, a display strip and three knobs' : v.kind === 'slot' ? 'a large front driver and a wide slot port' : `a front driver with surround and dust cap${v.kind === 'port' ? ' and a round front port' : v.kind === 'cube' ? ' and a grille frame' : ''}`}, feet and a rear panel.`,
    vs: [['desk, 6.5 in driver', 9, 9.6, 10, 0, { kind: 'desk', dr: 42 }], ['sealed cube, 8 in driver', 12, 12.6, 12.6, 0, { kind: 'cube', dr: 50 }], ['front ported, 10 in driver', 14, 15.6, 15.6, 0, { kind: 'port', dr: 62 }], ['down-firing, 12 in driver', 15.6, 15.6, 17, 0, { kind: 'down', dr: 76 }], ['slot ported, 15 in driver', 17.6, 19, 23, 0, { kind: 'slot', dr: 92 }]],
    build: sub }),
  fam({ cat: 'tech/audio', title: 'Generic audio interface',
    desc: (v) => v.rack ? `Audio interface as a 1U rack panel with ears, ${v.n} combo inputs with gain knobs, eight meter bars and a monitor knob.` : `Desktop audio interface on a wedge case with ${v.n} combo inputs, gain knobs, a monitor knob, a headphone jack and meters.`,
    vs: [['desktop, 2 inputs', 6.6, 5.2, 2.2, 0, { n: 2 }], ['desktop, 4 inputs', 9.2, 6.6, 2.4, 0, { n: 4 }], ['desktop, 8 inputs', 14, 7.4, 2.6, 0, { n: 8 }], ['1U rack, 8 inputs', 19, 7.6, 1.75, 0, { n: 8, rack: 1 }], ['1U rack, 4 inputs', 19, 6, 1.75, 0, { n: 4, rack: 1 }]],
    build: aif }),
  fam({ cat: 'tech/audio', title: 'Generic wireless microphone set',
    desc: (v) => v.pack ? `Half-rack receiver with a display, three knobs and two antennas, and a belt pack with a ${v.pack === 'lav' ? 'lapel mic' : 'headset boom mic'}.` : `Half-rack receiver with a display, three knobs and two antennas, and ${v.mics} handheld mic${v.mics > 1 ? 's' : ''} in charging cradles.`,
    vs: [['one handheld', 12, 7.6, 10, 0, { mics: 1 }], ['two handhelds', 16.6, 7.6, 10, 0, { mics: 2 }], ['belt pack and lapel mic', 14, 7.6, 7.4, 0, { pack: 'lav' }], ['belt pack and headset mic', 14, 7.6, 8.4, 0, { pack: 'head' }]],
    build: wmic }),
  fam({ cat: 'tech/audio', title: 'Generic microphone boom arm',
    desc: (v) => `Boom arm on a C-clamp at a desk edge with a post, a sprung arm of two sections, ${v.pop ? 'a pop filter on a gooseneck, ' : ''}a shock mount and a mic.`,
    vs: [['low profile', 26, 9, 22, 0, { desk: 60, post: 70, l1: 380, rise: 30, l2: 150, drop: 60, pop: 0 }], ['standard with pop filter', 34, 9, 26, 0, { desk: 60, post: 90, l1: 500, rise: 90, l2: 200, drop: 90, pop: 1 }], ['long reach with pop filter', 40, 9, 30, 0, { desk: 60, post: 110, l1: 620, rise: 140, l2: 240, drop: 100, pop: 1 }], ['overhead broadcast', 36, 9, 32, 0, { desk: 60, post: 200, l1: 520, rise: 70, l2: 160, drop: 140, pop: 1 }]],
    build: boom }),
  fam({ cat: 'tech/audio', title: 'Generic party speaker',
    desc: (v) => `Party speaker tower on two wheels with ${v.nw} woofer${v.nw > 1 ? 's' : ''}, a horn tweeter, ${v.lights ? 'light rings round each woofer, ' : ''}a top panel with four knobs and a rear handle.`,
    vs: [['one 8 in woofer', 13, 12, 27, 0, { nw: 1, wr: 50 }], ['two 8 in woofers', 14, 13, 36, 0, { nw: 2, wr: 50 }], ['two 10 in woofers with lights', 16, 14, 40, 0, { nw: 2, wr: 64, lights: 1 }], ['one 12 in woofer', 17, 15, 34, 0, { nw: 1, wr: 76 }], ['two 12 in woofers with lights', 19, 16, 46, 0, { nw: 2, wr: 76, lights: 1 }]],
    build: party }),
  fam({ cat: 'tech/audio', title: 'Generic desktop synthesizer',
    desc: (v) => `Desktop synthesizer with a sloped panel, ${v.knobs * (v.kind === 'seq' ? 1 : 2)} knobs${v.kind === 'keys' ? `, a ${v.nk}-note mini keyboard` : ''}${v.kind === 'slider' ? ', eight sliders, wooden-style side cheeks' : ''}${v.kind === 'seq' ? ', sixteen step buttons' : ''}, a display and rear jacks.`,
    vs: [['knob module', 12, 9, 3.6, 0, { kind: 'knob', knobs: 6 }], ['mini keys, 25 notes', 17, 10, 3.6, 0, { kind: 'keys', knobs: 5, nk: 25 }], ['step sequencer', 14, 8, 3.2, 0, { kind: 'seq', knobs: 8 }], ['sliders and cheeks', 16, 10, 4.4, 0, { kind: 'slider', knobs: 6 }]],
    build: synth }),
  fam({ cat: 'tech/audio', title: 'Generic hi-fi component',
    desc: (v) => v.kind === 'cd' ? `Hi-fi CD player on feet with a ${v.open ? 'open tray holding a disc' : 'disc slot'}, a display, five transport buttons and a volume knob.` : v.kind === 'tape' ? 'Hi-fi twin cassette deck on feet with two cassette doors with reels, buttons and a display.' : 'Hi-fi tuner on feet with a wide tuning scale and needle, two knobs and six preset keys.',
    vs: [['CD player, slot', 17, 11.6, 3.6, 0, { kind: 'cd' }], ['CD player, open tray', 17, 14.8, 3.6, 0, { kind: 'cd', open: 1 }], ['twin cassette deck', 17, 9.4, 4.4, 0, { kind: 'tape' }], ['radio tuner', 17, 10.4, 3.4, 0, { kind: 'tuner' }]],
    build: (a, v) => { hifi(a, v); XT.hifi(a, v); } }),
];

// ================================================================================================ IOT
/** a mesh Wi-Fi unit in five forms */
function mesh(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  if (v.kind === 'tower') {
    const r = W / 2; a.cyl(cx, cy, Z0, Z0 + 6, r * 0.96, 30); a.cyl(cx, cy, Z0 + 6, Z1 - 8, r, 34); a.circ(cx, cy, r);
    for (let z = Z0 + 18; z < Z1 - 26; z += 11) a.cyl(cx, cy, z, z + 3.2, r * 1.025, 34); a.cyl(cx, cy, Z1 - 8, Z1, r * 0.9, 30);
    for (let i = 0; i < 12; i++) { const th = (i / 12) * 2 * m.PI; a.box(cx + m.cos(th) * r * 0.55 - 3, cy + m.sin(th) * r * 0.55 - 3, Z1 - 3, cx + m.cos(th) * r * 0.55 + 3, cy + m.sin(th) * r * 0.55 + 3, Z1); }
    a.ycyl(YF - 1, YF, cx, Z0 + 14, 3, 8); a.tube([[cx + r * 0.5, cy + r * 0.85, Z0 + 6], [cx + r * 0.7, YB, Z0 + 6]], [3, 3], 6);
    a.log('Added the round tower with stacked vent rings, a light ring cap, a status LED and a network cable at the base (plan and 3D).'); return;
  }
  if (v.kind === 'tri') {
    const R = W * 0.58, pts = [0, 1, 2].map((i) => [cx + m.cos((-90 + i * 120) * m.PI / 180) * R, cy + m.sin((-90 + i * 120) * m.PI / 180) * R * 0.95]);
    a.prism(pts, Z0, Z1 - 6); a.poly(pts); a.prism(pts.map(([x, y]) => [cx + (x - cx) * 0.9, cy + (y - cy) * 0.9]), Z1 - 6, Z1);
    for (let i = 0; i < 6; i++) a.box(pts[0][0] - 6, pts[0][1] - 0.6, Z0 + 18 + i * ((Z1 - Z0 - 44) / 6), pts[0][0] + 6, pts[0][1] + 1, Z0 + 21 + i * ((Z1 - Z0 - 44) / 6));
    a.log('Added the three-sided tower with vent slots on each face and a lighter cap (plan and 3D).'); return;
  }
  if (v.kind === 'pod') {
    a.outline(); a.box(X0 + 4, YB - 26, Z0, X1 - 4, YB, Z1); a.box(cx - 14, YB, Z1 - 30, cx - 10, YB + 0, Z1 - 12);
    a.ycyl(YF + 4, YB - 26, cx, Z0 + H * 0.5, H * 0.4, 30); a.ycyl(YF, YF + 4, cx, Z0 + H * 0.5, H * 0.3, 26); a.ycyl(YF - 1, YF, cx, Z0 + H * 0.5, 3, 8);
    for (const s of [-1, 1]) a.box(cx + s * 9 - 1.2, YB - 30, Z0 + H * 0.16, cx + s * 9 + 1.2, YB - 26, Z0 + H * 0.26); ribs(a, X0 + 10, Z0 + 6, X1 - 10, Z0 + 14, YB - 27.4, 3, true, 1.2, 1.4);
    a.log('Added the wall-plug body with two prongs, a round front dome with an LED and slots along the base (plan and 3D).'); return;
  }
  a.outline(); a.prism(rr(X0, YF, X1, YB, v.kind === 'cube' ? 18 : 10), Z0 + 4, Z1 - (v.ants ? 0 : 0)); a.poly(rr(X0, YF, X1, YB, 12), 'EQUIP-DETAIL'); feet(a, X0 + 14, X1 - 14, YF + 12, YB - 12, 6, 4);
  if (v.kind === 'cube') { ribs(a, X0 + 14, Z0 + 14, X1 - 14, Z1 - 14, YF - 1.4, 7, true, 1.4, 1.4); a.ycyl(YF - 2, YF, cx, Z0 + 10, 2.4, 8); }
  else { for (let i = 0; i < v.ants; i++) { const x = X0 + 24 + i * ((W - 48) / (v.ants - 1 || 1)); a.cyl(x, YB - 12, Z1, Z1 + 0.5, 6, 10); a.tube([[x, YB - 12, Z1 - 2], [x + (i - (v.ants - 1) / 2) * 4, YB - 12, Z1 + 0]], [4, 3], 8); } for (let i = 0; i < 4; i++) a.ycyl(YF - 2, YF, X0 + 20 + i * 14, Z0 + 10, 2.2, 8); a.box(X1 - 60, YB - 2, Z0 + 10, X1 - 14, YB, Z1 - 8); for (let i = 0; i < 4; i++) a.box(X1 - 56 + i * 11, YB, Z0 + 14, X1 - 48 + i * 11, YB + 0, Z0 + 22); }
  a.log(`Added the rounded body on four feet with ${v.kind === 'cube' ? 'a ribbed front and a status LED' : `${v.ants} hinged antennas, front LEDs and a rear port bank`} (plan and 3D).`);
}
/** a smoke or heat detector on a square back plate: round body, vent ring, test button, LED and optional speaker grille */
function smoke(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, zc = Z0 + H / 2, r = H * 0.46;
  a.outline(); a.box(cx - r * 1.02, YB - 6, zc - r * 1.02, cx + r * 1.02, YB, zc + r * 1.02);
  a.ycyl(YB - 22, YB - 6, cx, zc, r, 40); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.ycyl(YF + 4, YB - 22, cx, zc, r * 0.78, 36); a.ycyl(YF, YF + 4, cx, zc, r * 0.4, 30);
  if (v.kind !== 'heat') { for (let i = 0; i < 16; i++) { const th = (i / 16) * 2 * m.PI; a.box(cx + m.cos(th) * r * 0.62 - 1.6, YB - 22.6, zc + m.sin(th) * r * 0.62 - 1.6, cx + m.cos(th) * r * 0.62 + 1.6, YB - 21.4, zc + m.sin(th) * r * 0.62 + 1.6); } ringXZ(a, cx, zc, r * 0.64, 1.4, YB - 21.4, 24); }
  else { a.ycyl(YF - 5, YF, cx, zc, r * 0.22, 16); }
  a.ycyl(YF - 2, YF, cx, zc, r * 0.2, 14); a.ycyl(YF - 1.4, YF, cx + r * 0.5, zc + r * 0.5, 2.2, 8);
  if (v.kind === 'co') { a.box(cx - r * 0.34, YF - 1.4, zc - r * 0.62, cx + r * 0.34, YF + 0.4, zc - r * 0.46); a.ycyl(YF - 1.4, YF, cx - r * 0.5, zc + r * 0.5, 2.2, 8); }
  if (v.kind === 'voice') for (let k = 0; k < 3; k++) ringXZ(a, cx, zc, r * (0.28 + k * 0.1), 0.9, YF + 4 - 1.6, 22);
  a.log(`Added the square back plate, a round body ${v.kind === 'heat' ? 'with a heat dome' : 'with a ring of vent slots'}, a central test button and an LED${v.kind === 'co' ? ', a second LED and a gas label window' : ''}${v.kind === 'voice' ? ' and concentric speaker rings' : ''} (plan and 3D).`);
}
/** a garden soil sensor: ground pad, flat prongs, a stem and a head with a display or solar cell */
function soil(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, gz = Z0 + v.prong;
  a.outline(); a.cyl(cx, cy, gz - 6, gz, W * 0.46, 30); a.circ(cx, cy, W * 0.46, 'EQUIP-DETAIL');
  for (let k = 0; k < v.n; k++) { const x = cx + (k - (v.n - 1) / 2) * (W * 0.22); a.box(x - 7, cy - 1.6, Z0, x + 7, cy + 1.6, gz - 6); a.prism([[x - 7, cy - 1.6], [x + 7, cy - 1.6], [x + 7, cy + 1.6], [x - 7, cy + 1.6]], Z0, Z0 + 1); for (let z = Z0 + 14; z < gz - 20; z += 24) a.box(x - 7.4, cy - 2, z, x + 7.4, cy + 2, z + 3); }
  a.cyl(cx, cy, gz, gz + 14, 7, 12); const hz = gz + 14, hh = Z1 - hz;
  a.prism(rr(X0 + W * 0.12, YF + D * 0.1, X1 - W * 0.12, YB - D * 0.1, 8), hz, Z1 - (v.solar ? 6 : 0)); a.poly(rr(X0 + W * 0.12, YF + D * 0.1, X1 - W * 0.12, YB - D * 0.1, 8), 'EQUIP-DETAIL');
  if (v.disp) { a.box(cx - W * 0.2, YF + D * 0.1 - 1.4, hz + hh * 0.2, cx + W * 0.2, YF + D * 0.1 + 1, hz + hh * 0.7); a.box(cx - W * 0.16, YF + D * 0.1 - 2.2, hz + hh * 0.3, cx + W * 0.16, YF + D * 0.1 - 1.4, hz + hh * 0.6); }
  if (v.solar) { prismX(a, [[YF + D * 0.05, Z1 - 12], [YB - D * 0.05, Z1 - 12], [YB - D * 0.05, Z1], [YF + D * 0.05, Z1 - 6]], X0 + W * 0.08, X1 - W * 0.08); for (let i = 1; i < 4; i++) a.box(X0 + W * 0.08 + i * (W * 0.84 / 4), YF + D * 0.05, Z1 - 5.5, X0 + W * 0.08 + i * (W * 0.84 / 4) + 1, YB - D * 0.05, Z1 - 4); }
  a.ycyl(YF + D * 0.1 - 2, YF + D * 0.1, cx + W * 0.26, hz + hh * 0.12, 2, 8); a.cyl(cx, YB - D * 0.1, hz + hh * 0.3, Z1 - 4, 1.8, 6);
  a.log(`Added the ground pad, ${v.n} flat probe blades with depth marks, a stem and a head with ${v.disp ? 'a display window, ' : ''}${v.solar ? 'a top solar cell, ' : ''}an LED and an antenna stub (plan and 3D).`);
}
/** a DIN-rail energy meter: rail, modules with a front window, LCD, LEDs, buttons and terminals, or a clamp monitor with CT rings */
function emeter(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
  a.outline();
  if (v.ct) {
    a.prism(rr(X0 + 4, YF + 20, X0 + W * 0.45, YB, 8), Z0, Z1 - 4); a.box(X0 + 14, YF + 18.6, Z0 + H * 0.35, X0 + W * 0.45 - 10, YF + 20.2, Z1 - 16); for (let i = 0; i < 3; i++) a.ycyl(YF + 16, YF + 20, X0 + 24 + i * 16, Z0 + H * 0.15, 3, 8);
    for (let k = 0; k < v.ct; k++) { const x = X0 + W * 0.7 + (k % 2) * 6, z = Z0 + H * 0.28 + k * (H * 0.4); ringXZ(a, x, z, 24, 8, cy, 24); a.box(x - 8, cy - 11, z + 20, x + 8, cy + 11, z + 34); a.tube([[x, cy, z - 24], [X0 + W * 0.45, cy, Z0 + H * 0.2 + k * 12]], [1.8, 1.8], 6); }
    a.log(`Added the monitor box with a display and ports, and ${v.ct} split-core clamp rings with latches on cables (plan and 3D).`); return;
  }
  a.box(X0 - 0, YB - 8, Z0, X1, YB, Z1); a.box(X0, YB - 8, Z0 + H * 0.34, X1, YB - 7, Z0 + H * 0.34 + 3); a.box(X0, YB - 8, Z0 + H * 0.66 - 3, X1, YB - 7, Z0 + H * 0.66);
  a.prism(rr(X0 + 2, YF, X1 - 2, YB - 8, 3), Z0 + 4, Z1 - 4); a.poly(rr(X0 + 2, YF, X1 - 2, YB - 8, 3), 'EQUIP-DETAIL');
  a.box(X0 + 5, YF - 2.4, Z0 + H * 0.3, X1 - 5, YF, Z1 - 12); a.box(X0 + 9, YF - 3.4, Z0 + H * 0.4, X1 - 9, YF - 2.4, Z0 + H * 0.54);
  for (let i = 0; i < v.mod; i++) { const x = X0 + 4 + (i + 0.5) * ((W - 8) / v.mod); a.cyl(x - 5, YF + 18, Z1 - 4, Z1 - 1, 3.4, 10); a.cyl(x + 5, YF + 18, Z1 - 4, Z1 - 1, 3.4, 10); a.cyl(x - 5, YF + 18, Z0, Z0 + 4, 3.4, 10); a.cyl(x + 5, YF + 18, Z0, Z0 + 4, 3.4, 10); }
  for (let i = 0; i < v.mod; i++) a.ycyl(YF - 4, YF - 2.4, X0 + 8 + i * 12, Z0 + H * 0.2, 1.6, 8); a.ycyl(YF - 4, YF - 2.4, X1 - 8, Z0 + H * 0.2, 2.6, 8);
  a.log(`Added the rail, a ${v.mod}-module housing with a front cover, an LCD window, pulse LEDs, buttons and screw terminals at top and bottom (plan and 3D).`);
}
/** a microcontroller board on standoffs: header rows, USB port, shield can, chip, buttons, LED and an optional display or antenna */
function mcu(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bz = Z0 + 6, th = 3;
  a.outline(); for (const x of [X0 + 8, X1 - 8]) for (const y of [YF + 8, YB - 8]) { a.cyl(x, y, Z0, bz, 3.4, 8); a.cyl(x, y, bz + th, bz + th + 0.4, 2, 6); }
  slab(a, X0, YF, X1, YB, bz, bz + th, 5);
  const hz = bz + th, hn = v.pins; for (const y of [YF + 5, YB - 5]) { a.box(X0 + 10, y - 3, hz, X1 - 10, y + 3, hz + 8.6); for (let i = 0; i < hn; i++) a.box(X0 + 12 + i * ((W - 24) / hn) + 0.8, y - 0.6, hz + 8.6, X0 + 12 + i * ((W - 24) / hn) + 1.8, y + 0.6, hz + 14); }
  a.box(X0 - 2, cy - 5, hz, X0 + 14, cy + 5, hz + 3.5); a.box(X0 - 3.4, cy - 4, hz + 0.6, X0 - 2, cy + 4, hz + 2.8);
  if (v.can) { a.box(cx - 2, cy - 7, hz, cx + 22, cy + 7, hz + 3); } a.prism(rr(cx - W * 0.18, cy - D * 0.16, cx + W * 0.04, cy + D * 0.16, 1), hz, hz + 1.2);
  for (const y of [cy - D * 0.3, cy + D * 0.3]) a.box(X0 + 20, y - 3, hz, X0 + 26, y + 3, hz + 2.8); a.cyl(X0 + 34, cy - D * 0.32, hz, hz + 1, 1.4, 6);
  if (v.ant) for (let i = 0; i < 5; i++) a.box(X1 - 26 + (i % 2) * 6, cy - D * 0.3 + i * (D * 0.15), hz, X1 - 20 + (i % 2) * 6, cy - D * 0.3 + i * (D * 0.15) + 1.2, hz + 0.6);
  if (v.disp) { a.prism(rr(cx - W * 0.1, cy - D * 0.3, X1 - 12, cy + D * 0.3, 1.5), hz + 8.6, hz + 12); a.box(cx - W * 0.06, cy - D * 0.26, hz + 12, X1 - 16, cy + D * 0.26, hz + 12.8); }
  a.log(`Added the board on four standoffs with two ${hn}-pin header rows, a USB port, a chip, two buttons, an LED${v.can ? ', a shield can' : ''}${v.ant ? ' and a meander antenna' : ''}${v.disp ? ' and a small display on the headers' : ''} (plan and 3D).`);
}
/** a PIR motion sensor on a wall plate: round base, ribbed dome lens, optional sunshade */
function pir(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, zc = Z0 + H * 0.46, r = m.min(W, H) * 0.44;
  a.outline(); a.box(cx - r * 1.05, YB - 10, zc - r * 1.05, cx + r * 1.05, YB, zc + r * 1.05);
  a.ycyl(YB - 22, YB - 10, cx, zc, r * 0.95, 34); a.circ(cx, cy, r * 0.95, 'EQUIP-DETAIL');
  const ry = (YB - 22) - YF;
  a.ell(cx, YB - 22, zc, r * 0.8, ry, r * 0.8, 20, 10);
  for (let k = 0; k < 8; k++) { const th = (k / 8) * 2 * m.PI; a.tube([[cx + m.cos(th) * r * 0.2, YF + 4, zc + m.sin(th) * r * 0.2], [cx + m.cos(th) * r * 0.78, YB - 30, zc + m.sin(th) * r * 0.78]], [1.2, 1.2], 5); }
  a.ycyl(YF - 1.6, YF + 2, cx, zc, r * 0.14, 10); a.ycyl(YB - 22, YB - 19, cx + r * 0.7, zc - r * 0.7, 3, 8);
  if (v.hood) { a.box(cx - r * 1.12, YF - 6, zc + r * 0.8, cx + r * 1.12, YB - 10, zc + r * 0.86); a.box(cx - r * 1.12, YF - 6, zc + r * 0.2, cx - r * 1.08, YB - 10, zc + r * 0.86); a.box(cx + r * 1.08, YF - 6, zc + r * 0.2, cx + r * 1.12, YB - 10, zc + r * 0.86); }
  a.log(`Added the square wall plate, a round base, a ribbed dome lens with eight facet ribs, a light window and an LED${v.hood ? ', and a sunshade hood with side cheeks' : ''} (plan and 3D).`);
}
/** a solar outdoor camera: wall plate, arm, top solar panel, a camera body with lens and optional floodlight or dome head */
function scam(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bz = Z0 + H * 0.12, br = W * 0.2;
  a.outline(); a.box(cx - W * 0.16, YB - 8, Z0 + H * 0.5, cx + W * 0.16, YB, Z1 - H * 0.1); a.tube([[cx, YB - 8, Z0 + H * 0.6], [cx, YB - D * 0.24, Z0 + H * 0.5]], [6, 6], 10); a.ell(cx, YB - D * 0.24, Z0 + H * 0.5, 14, 14, 14, 10, 8);
  prismX(a, [[YB - D * 0.5, Z1 - H * 0.28], [YB, Z1 - H * 0.1], [YB, Z1], [YB - D * 0.5, Z1 - H * 0.16]], cx - W * 0.4, cx + W * 0.4); for (let i = 1; i < 4; i++) a.box(cx - W * 0.4 + i * (W * 0.2), YB - D * 0.5, Z1 - H * 0.28 + 2, cx - W * 0.4 + i * (W * 0.2) + 1, YB, Z1 - H * 0.12);
  const ez = Z0 + H * 0.4;
  if (v.kind === 'dome') { a.ell(cx, YB - D * 0.24, ez, br * 1.1, br * 1.1, br * 1.2, 18, 12); a.ycyl(YF + D * 0.2, YF + D * 0.5, cx, ez, br * 0.6, 20); }
  else { a.ycyl(YF + D * 0.1, YB - D * 0.24, cx, ez, br, 28); a.ycyl(YF + D * 0.04, YF + D * 0.1, cx, ez, br * 0.84, 26); a.ycyl(YF, YF + D * 0.04, cx, ez, br * 0.46, 20); ringXZ(a, cx, ez, br * 0.9, 1.4, YF + D * 0.04, 22); for (let i = 0; i < 6; i++) { const th = (i / 6) * 2 * m.PI; a.ycyl(YF + D * 0.04 - 1, YF + D * 0.04, cx + m.cos(th) * br * 0.65, ez + m.sin(th) * br * 0.65, 1.8, 6); } a.box(cx - br * 1.05, YF + D * 0.1, ez + br * 0.9, cx + br * 1.05, YB - D * 0.24 - 10, ez + br * 1.04); }
  if (v.kind === 'flood') for (const s of [-1, 1]) { a.ycyl(YF + D * 0.1, YF + D * 0.16, cx + s * W * 0.42, bz + H * 0.38, H * 0.11, 20); a.tube([[cx + s * W * 0.2, YB - D * 0.24, ez], [cx + s * W * 0.42, YB - D * 0.3, bz + H * 0.38]], [3, 3], 8); a.ycyl(YF + D * 0.1 - 2, YF + D * 0.1, cx + s * W * 0.42, bz + H * 0.38, H * 0.08, 16); }
  a.log(`Added the wall plate, a ball-joint arm, a tilted solar panel with cell lines and ${v.kind === 'dome' ? 'a dome camera head' : 'a barrel camera with a lens ring, infrared dots and a sunshade'}${v.kind === 'flood' ? ', and two floodlight discs on arms' : ''} (plan and 3D).`);
}
/** an electronic shelf label tile (or two) clipped in a shelf-edge rail */
function esl(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, rz = H * 0.34;
  a.outline(); a.box(X0, YB - 14, Z0, X1, YB, Z1); a.box(X0, YF + D * 0.4, Z0, X1, YB - 14, Z0 + rz); a.box(X0, YF + D * 0.4, Z0 + rz, X1, YF + D * 0.4 + 3, Z0 + rz + 6);
  a.box(X0, YF + D * 0.4 - 4, Z0 + rz + 6, X1, YF + D * 0.4, Z0 + rz + 10); a.box(X0, YB - 16, Z0 + rz * 0.4, X1, YB - 14, Z0 + rz * 0.4 + 3);
  const n = v.n, tw = (W - 40) / n;
  for (let i = 0; i < n; i++) { const x0 = X0 + 20 + i * tw + 3, x1 = X0 + 20 + (i + 1) * tw - 3, z0 = Z0 + rz + 4, z1 = Z1 - 8;
    plate(a, x0, z0, x1, z1, YF, YF + D * 0.4, 5); a.box(x0 + 6, YF - 1.4, z0 + 6, x1 - 6, YF, z1 - 6); a.box(x0 + 9, YF - 2.2, z0 + 9, x1 - 9, YF - 1.4, z1 - 9); a.ycyl(YF - 1.4, YF, x1 - 5, z0 + 3, 1.2, 6);
    a.box(x0 + 3, YF + D * 0.4, z0 + 4, x0 + 9, YF + D * 0.4 + 5, z0 + 7); a.box(x1 - 9, YF + D * 0.4, z0 + 4, x1 - 3, YF + D * 0.4 + 5, z0 + 7); a.box(x0 + 6, YF + 2, z0 - 3, x1 - 6, YF + 5, z0); }
  a.log(`Added the shelf-edge rail with a channel and price strip, and ${n} clipped label tile${n > 1 ? 's' : ''} with an inset screen, an LED and two rail hooks (plan and 3D).`);
}

const IOT = [
  fam({ cat: 'tech/iot', title: 'Generic mesh Wi-Fi unit',
    desc: (v) => v.kind === 'tower' ? 'Mesh Wi-Fi tower with stacked vent rings, a light ring cap, a status LED and a network cable.' : v.kind === 'tri' ? 'Mesh Wi-Fi unit as a three-sided tower with vent slots on each face and a lighter cap.' : v.kind === 'pod' ? 'Mesh Wi-Fi wall-plug unit with two prongs, a round front dome with an LED and slots at the base.' : v.kind === 'cube' ? 'Mesh Wi-Fi rounded cube on four feet with a ribbed front and a status LED.' : `Wi-Fi router on four feet with ${v.ants} hinged antennas, front LEDs and a rear port bank.`,
    vs: [['round tower, 9 in', 3.6, 3.6, 9, 0, { kind: 'tower' }], ['triangular tower, 8 in', 3.8, 3.8, 8, 0, { kind: 'tri' }], ['wall-plug pod', 3, 3.6, 3, 0, { kind: 'pod' }], ['cube, 5 in', 5, 5, 5, 0, { kind: 'cube' }], ['router with four antennas', 9, 6, 2.2, 0, { kind: 'router', ants: 4 }]],
    build: (a, v) => { mesh(a, v); XT.mesh(a, v); } }),
  fam({ cat: 'tech/iot', title: 'Generic smoke detector',
    desc: (v) => `Detector on a square back plate with a round body${v.kind === 'heat' ? ' and a heat dome' : ' and a ring of vent slots'}, a central test button and an LED${v.kind === 'co' ? ', a second LED and a gas label window' : ''}${v.kind === 'voice' ? ' and concentric speaker rings' : ''}.`,
    vs: [['round, 4.5 in', 4.8, 1.8, 4.8, 0, { kind: 'plain' }], ['with carbon monoxide sensing', 5, 1.9, 5, 0, { kind: 'co' }], ['with voice speaker rings', 5.6, 2, 5.6, 0, { kind: 'voice' }], ['heat detector, 4 in', 4.4, 1.8, 4.4, 0, { kind: 'heat' }]],
    build: smoke }),
  fam({ cat: 'tech/iot', title: 'Generic soil moisture sensor',
    desc: (v) => `Garden stake with a ground pad, ${v.n} flat probe blades with depth marks, a stem and a head with ${v.disp ? 'a display window, ' : ''}${v.solar ? 'a top solar cell, ' : ''}an LED.`,
    vs: [['basic stake, 9 in', 2.2, 1.2, 9, 0, { n: 1, prong: 150 }], ['with display, 10 in', 2.6, 1.4, 10, 0, { n: 1, prong: 160, disp: 1 }], ['solar head, 12 in', 3, 2.2, 12, 0, { n: 1, prong: 190, solar: 1 }], ['three-depth probe, 24 in', 3.6, 2.2, 24, 0, { n: 3, prong: 420, solar: 1 }]],
    build: (a, v) => { soil(a, v); XT.soil(a, v); } }),
  fam({ cat: 'tech/iot', title: 'Generic energy meter',
    desc: (v) => v.ct ? `Energy monitor box with a display and ports and ${v.ct} split-core clamp rings with latches on cables.` : `DIN-rail energy meter: a ${v.mod}-module housing on a rail with a front cover, LCD window, pulse LEDs and screw terminals.`,
    vs: [['one module, single phase', 0.72, 2.6, 3.6, 0, { mod: 1 }], ['two modules with display', 1.44, 2.6, 3.6, 0, { mod: 2 }], ['four modules, three phase', 2.88, 2.6, 3.6, 0, { mod: 4 }], ['clamp monitor, two clamps', 6, 2.4, 6.4, 0, { ct: 2 }]],
    build: (a, v) => { emeter(a, v); XT.emeter(a, v); } }),
  fam({ cat: 'tech/iot', title: 'Generic microcontroller board',
    desc: (v) => `Board on four standoffs with two ${v.pins}-pin header rows, a USB port, a chip, two buttons and an LED${v.can ? ', a shield can' : ''}${v.ant ? ', a meander antenna' : ''}${v.disp ? ', a small display on the headers' : ''}.`,
    vs: [['mini, 2 in', 2, 0.9, 0.7, 0, { pins: 10 }], ['with antenna, 2.6 in', 2.6, 1.1, 0.8, 0, { pins: 15, can: 1, ant: 1 }], ['40-pin, 3.3 in', 3.3, 2.1, 0.9, 0, { pins: 20, can: 1 }], ['with display, 3 in', 3, 1.4, 1.4, 0, { pins: 15, disp: 1 }], ['carrier, 4 in', 4, 2.4, 1.0, 0, { pins: 18, can: 1, ant: 1 }]],
    build: mcu }),
  fam({ cat: 'tech/iot', title: 'Generic motion sensor',
    desc: (v) => `Motion sensor on a square wall plate with a round base, a ribbed dome lens with facet ribs and an LED${v.hood ? ', and a sunshade hood' : ''}.`,
    vs: [['indoor, 3 in', 3.2, 2, 3.2, 0, {}], ['large dome, 4.4 in', 4.6, 2.4, 4.6, 0, {}], ['outdoor with sunshade, 4 in', 4.4, 3, 4.6, 0, { hood: 1 }]],
    build: pir }),
  fam({ cat: 'tech/iot', title: 'Generic solar security camera',
    desc: (v) => `Wall plate, a ball-joint arm, a tilted solar panel and ${v.kind === 'dome' ? 'a dome camera head' : 'a barrel camera with a lens ring and infrared dots'}${v.kind === 'flood' ? ', plus two floodlight discs' : ''}.`,
    vs: [['barrel camera, 6 in', 6, 5.2, 7.2, 0, { kind: 'barrel' }], ['with floodlights, 11 in', 11.4, 5.2, 7.6, 0, { kind: 'flood' }], ['dome head, 5 in', 5.6, 5, 7.6, 0, { kind: 'dome' }]],
    build: scam }),
  fam({ cat: 'tech/iot', title: 'Generic electronic shelf label',
    desc: (v) => `Shelf-edge rail with a channel and price strip and ${v.n} clipped label tile${v.n > 1 ? 's' : ''} with an inset screen (text bars and a barcode on the larger tiles), an LED and rail hooks.`,
    vs: [['one 1.5 in tile', 2.6, 1.3, 1.9, 0, { n: 1 }], ['one 2.9 in tile', 4.2, 1.3, 2.6, 0, { n: 1 }], ['two 2.1 in tiles', 6, 1.3, 2.4, 0, { n: 2 }]],
    build: (a, v) => { esl(a, v); XT.esl(a, v); } }),
];

// ================================================================================================ WEARABLES
/** head geometry derived from the body box: radii, centre height and post */
function hg(a, post = 60) { const rx = a.W / 2 - 16, ry = a.D / 2 - 12, rz = (a.H - post) / 2; return { rx, ry, rz, zc: a.Z0 + post + rz }; }
/** a closed loop round the head at height z, radii scaled, as a chain of tubes */
function hloop(a, cx, cy, rx, ry, z, t, n = 28) { for (let i = 0; i < n; i++) { const p = (k) => [cx + rx * m.cos((k / n) * 2 * m.PI), cy + ry * m.sin((k / n) * 2 * m.PI), z]; a.tube([p(i), p(i + 1)], [t, t], 6); } }
/** an over-the-head strap in the Y-Z plane from the forehead to the back, offset outward by k */
function topStrap(a, cx, cy, ry, zc, rz, t, x = 0, k = 6, from = 0.15, to = 0.85, n = 14) { const pts = []; for (let i = 0; i <= n; i++) { const th = m.PI * (from + (to - from) * (i / n)); pts.push([cx + x, cy - (ry + k) * m.cos(th), zc + (rz + k) * m.sin(th)]); } a.tube(pts, pts.map(() => t), 6); }
/** a bone-conduction headset on a head form: two ear pods with a rear wrap-around band, an optional boom mic or over-head band */
function bone(a, v) {
  const { cx, cy } = a, { rx, ry, rz, zc } = hg(a);
  a.outline(); headForm(a, cx, cy, zc, rx, ry, rz); a.ellp(cx, cy, rx, ry, 'EQUIP-DETAIL');
  const ez = zc - rz * 0.08, pts = []; for (let i = 0; i <= 16; i++) { const th = m.PI * (1 - i / 16); pts.push([cx + (rx + 7) * m.cos(th), cy + 12 + (ry - 8) * m.sin(th) + 6, ez - 6 * m.sin(th)]); }
  a.tube(pts, pts.map(() => v.bt), 8);
  for (const s of [-1, 1]) { a.prism(rr(cx + s * (rx + 6) - 8, cy - 12, cx + s * (rx + 6) + 8, cy + 24, 6), ez - 18, ez + 18); a.box(cx + s * (rx + 14) - 2, cy - 4, ez - 8, cx + s * (rx + 14) + 2, cy + 14, ez + 8); a.tube([[cx + s * (rx + 6), cy + 24, ez], [cx + s * (rx + 7), cy + 30, ez - 2]], [v.bt, v.bt], 8); }
  if (v.over) { arcBand(a, cx, zc, rz + 8, v.bt * 2, cy - 5, cy + 5, 0.05, m.PI - 0.05, 20); }
  if (v.boom) { a.tube([[cx - rx - 8, cy - 8, ez - 6], [cx - rx * 0.9, cy - ry * 0.75, ez - 34], [cx - rx * 0.35, cy - ry * 1.02, ez - 58]], [2.4, 2.4, 2.4], 8); a.ell(cx - rx * 0.35, cy - ry * 1.02, ez - 58, 5, 5, 5, 8, 6); }
  a.log(`Added the head form on a post, two flat ear pods with buttons, a thick rear wrap-around band${v.over ? ', an over-head band' : ''}${v.boom ? ', a bendable boom mic' : ''} (plan and 3D).`);
}
/** a GPS pet collar on a neck form: band, a tracker box on the front with LED and button, buckle, a D-ring and optional light strip */
function collar(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, rn = W / 2 - 30, ch = v.ch, cz = Z0 + H * 0.36;
  a.outline(); a.cyl(cx, cy, Z0, Z0 + 6, rn + 26, 34); a.cyl(cx, cy, Z0 + 6, Z1, rn, 30); a.ell(cx, cy, Z1, rn, rn, rn * 0.4, 18, 8);
  a.cyl(cx, cy, cz, cz + ch, rn + 4, 40); a.circ(cx, cy, rn + 4, 'EQUIP-DETAIL'); for (const z of [cz, cz + ch - 2]) a.cyl(cx, cy, z, z + 2, rn + 5.2, 40);
  const fy = cy - rn - 4; a.prism(rr(cx - v.tw / 2, fy - v.td, cx + v.tw / 2, fy + 3, 6), cz - 6, cz + ch + 14); a.box(cx - v.tw * 0.3, fy - v.td - 1.4, cz + ch * 0.4, cx + v.tw * 0.3, fy - v.td, cz + ch + 8); a.ycyl(fy - v.td - 2, fy - v.td, cx + v.tw * 0.32, cz + 2, 2.4, 8); a.ycyl(fy - v.td - 1.6, fy - v.td, cx - v.tw * 0.3, cz + 2, 2.4, 8);
  ringXZ(a, cx, cz - 14, 11, 2.4, fy - 2, 18); a.box(cx + rn * 0.2, cy + rn + 2, cz + 2, cx + rn * 0.2 + 26, cy + rn + 8, cz + ch - 2); a.box(cx + rn * 0.2 + 6, cy + rn + 8, cz + 6, cx + rn * 0.2 + 20, cy + rn + 10, cz + ch - 6);
  if (v.light) for (let i = 0; i < 24; i++) { const th = (i / 24) * 2 * m.PI; if (m.sin(th) > -0.7) a.box(cx + (rn + 4) * m.cos(th) - 2, cy + (rn + 4) * m.sin(th) - 2, cz + ch + 0, cx + (rn + 4) * m.cos(th) + 2, cy + (rn + 4) * m.sin(th) + 2, cz + ch + 2.4); }
  a.log(`Added the neck form on a round base, a collar band with edge stitching, a tracker box with a screen window, an LED and a button, a D-ring, a buckle${v.light ? ' and a ring of light dots' : ''} (plan and 3D).`);
}
/** a sleep headband on a head form: stacked soft bands, ear speaker discs, a front control pod, optional eye mask or sensor pad */
function sleepband(a, v) {
  const { cx, cy } = a, { rx, ry, rz, zc } = hg(a), bz = zc + rz * 0.18;
  a.outline(); headForm(a, cx, cy, zc, rx, ry, rz); a.ellp(cx, cy, rx, ry, 'EQUIP-DETAIL');
  for (let k = 0; k < v.rows; k++) hloop(a, cx, cy, rx + 3, ry + 3, bz + (k - (v.rows - 1) / 2) * 9, 5);
  for (const s of [-1, 1]) { a.xcyl(cx + s * (rx + 2), cx + s * (rx + 10), cy + 4, bz - 10, 24, 20); a.xcyl(cx + s * (rx + 10), cx + s * (rx + 12), cy + 4, bz - 10, 14, 14); }
  a.prism(rr(cx - 22, cy - ry - 12, cx + 22, cy - ry + 4, 5), bz - 14, bz + 14); a.ycyl(cy - ry - 14, cy - ry - 12, cx, bz, 4, 8);
  if (v.mask) a.ell(cx, cy - ry + 4, zc - rz * 0.02, rx * 0.86, 14, rz * 0.26, 18, 10);
  if (v.pad) { a.prism(rr(cx - 40, cy - ry - 10, cx + 40, cy - ry + 2, 6), bz + 16, bz + 40); a.ycyl(cy - ry - 12, cy - ry - 10, cx - 26, bz + 28, 3, 8); a.ycyl(cy - ry - 12, cy - ry - 10, cx + 26, bz + 28, 3, 8); }
  a.log(`Added the head form on a post, ${v.rows} soft band row${v.rows > 1 ? 's' : ''}, two flat ear speaker discs with caps, a front control pod${v.mask ? ', a padded eye mask' : ''}${v.pad ? ' and a forehead sensor pad with two electrodes' : ''} (plan and 3D).`);
}
/** an AR headset on a head form: wraparound visor, flip-up visor, monocle on a boom or helmet style, with strap and ratchet knob */
function arhead(a, v) {
  const { cx, cy } = a, { rx, ry, rz, zc } = hg(a), vz = zc + rz * 0.02;
  a.outline(); headForm(a, cx, cy, zc, rx, ry, rz); a.ellp(cx, cy, rx, ry, 'EQUIP-DETAIL');
  hloop(a, cx, cy, rx + 5, ry + 5, zc + rz * 0.25, 7); hloop(a, cx, cy, rx + 5, ry + 5, zc + rz * 0.25 - 14, 5); a.box(cx - 20, cy + ry + 2, zc + rz * 0.25 - 14, cx + 20, cy + ry + 22, zc + rz * 0.25 + 4); a.cyl(cx, cy + ry + 22, zc + rz * 0.25 - 10, zc + rz * 0.25 + 0, 12, 14);
  if (v.kind === 'mono') {
    arcBand(a, cx, zc, rz + 9, 6, cy - 4, cy + 4, 0.05, m.PI - 0.05, 20); a.tube([[cx - rx - 4, cy - 20, vz + 10], [cx - rx * 0.7, cy - ry * 1.0, vz + 4], [cx - rx * 0.4, cy - ry - 24, vz + 2]], [3, 3, 3], 8); a.prism(rr(cx - rx * 0.62, cy - ry - 46, cx - rx * 0.2, cy - ry - 8, 5), vz - 12, vz + 14); a.ycyl(cy - ry - 48, cy - ry - 46, cx - rx * 0.4, vz + 1, 10, 14);
    a.log('Added the head form, a rear strap with ratchet knob, an over-head band and a monocle pod on a boom with a lens (plan and 3D).'); return;
  }
  const lift = v.kind === 'flip' ? rz * 0.55 : 0, vh = rz * 0.34;
  a.ell(cx, cy - ry * 0.74, vz + lift, rx * 1.06, ry * 0.36, vh, 22, 10); a.ell(cx, cy - ry * 0.74, vz + lift, rx * 0.94, ry * 0.4, vh * 0.78, 20, 8);
  for (const s of [-1, 1]) { a.tube([[cx + s * (rx + 4), cy - ry * 0.3, vz + lift * 0.4], [cx + s * (rx + 6), cy - ry * 0.7, vz + lift]], [4, 4], 8); a.box(cx + s * (rx * 1.04) - 4, cy - ry - 6, vz + lift - 6, cx + s * (rx * 1.04) + 4, cy - ry * 0.55, vz + lift + 6); }
  if (v.kind === 'flip') a.cyl(cx + rx * 0.9, cy - ry * 0.4, vz + 4, vz + 12, 8, 10);
  if (v.kind === 'helmet') { a.ell(cx, cy, zc + rz * 0.34, rx + 12, ry + 12, rz * 0.82, 22, 10); topStrap(a, cx, cy, ry, zc, rz, 4, 0, 14); }
  else topStrap(a, cx, cy, ry, zc, rz, 4, 0, 8);
  a.log(`Added the head form, a ratchet head ring with a rear knob, a top strap, ${v.kind === 'wide' ? 'a wide wraparound visor' : v.kind === 'flip' ? 'a flip-up visor raised on side hinges' : 'a half-shell helmet with a front visor'} and two sensor bars (plan and 3D).`);
}
/** a wearable neck fan on a bust: a U band with a fan pod on each front end */
function neckfan(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, rn = m.min(W, D) * 0.2, bz = Z0 + H * 0.36;
  a.outline(); a.ell(cx, cy, Z0 + H * 0.16, W * 0.46, D * 0.42, H * 0.18, 18, 10); a.cyl(cx, cy, Z0 + H * 0.2, Z0 + H * 0.8, rn, 24); a.ell(cx, cy, Z0 + H * 0.8, rn, rn, rn * 0.5, 12, 6);
  const R0 = rn + v.bt; const pts2 = []; for (let i = 0; i <= 16; i++) { const ph = m.PI * (40 + 280 * (i / 16)) / 180; pts2.push([cx + R0 * m.sin(ph), cy - R0 * m.cos(ph), bz]); }
  a.tube(pts2, pts2.map(() => v.bt), 8);
  const ends = [pts2[0], pts2[16]];
  for (const [x, y] of ends) { a.cyl(x, y, bz - 4, bz + v.ph, v.pr, 22); a.cyl(x, y, bz + v.ph, bz + v.ph + 2, v.pr * 0.9, 22); a.circ(x, y, v.pr, 'EQUIP-DETAIL'); if (v.kind === 'bladeless') { a.cyl(x, y, bz + v.ph, bz + v.ph + 6, v.pr * 0.88, 22); } else { for (let k = 0; k < 4; k++) { const th = k * m.PI / 4; a.tube([[x + m.cos(th) * v.pr * 0.8, y + m.sin(th) * v.pr * 0.8, bz + v.ph + 1], [x - m.cos(th) * v.pr * 0.8, y - m.sin(th) * v.pr * 0.8, bz + v.ph + 1]], [0.9, 0.9], 4); } a.cyl(x, y, bz + v.ph, bz + v.ph + 4, v.pr * 0.22, 10); } }
  if (v.batt) { a.prism(rr(cx - 50, cy + rn + v.bt - 4, cx + 50, cy + rn + v.bt + 18, 6), bz - 12, bz + 22); }
  a.ycyl(cy + rn + v.bt, cy + rn + v.bt + 2, cx + 18, bz + 4, 2.4, 8);
  a.log(`Added the bust form with a neck, a U-shaped neck band and two fan pods with ${v.kind === 'bladeless' ? 'smooth ring outlets' : 'grille spokes and hubs'}${v.batt ? ', and a rear battery box' : ''} (plan and 3D).`);
}
/** a pair of smart insoles standing upright in a rack: foot-shaped layers, sensor discs and a battery pod */
function insole(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, L = H - 26, wd = L * v.wr, zb = Z0 + 22;
  a.outline(); a.box(X0, YF, Z0, X1, YB, Z0 + 14); a.box(X0 + 6, YB - 10, Z0 + 14, X1 - 6, YB, Z0 + 14 + H * 0.5); a.rect(X0, YF, X1, YB, 'EQUIP');
  for (const s of [-1, 1]) {
    const x = cx + s * W * 0.25, y = cy + 2; a.box(x - wd * 0.46, y - 7, Z0 + 14, x + wd * 0.46, y + 9, Z0 + 22); a.box(x - wd * 0.5, y + 6, Z0 + 14, x + wd * 0.5, y + 9, Z0 + 38);
    a.ell(x, y, zb + L * 0.78, wd * 0.5, 3.4, L * 0.22, 16, 8); a.ell(x, y, zb + L * 0.46, wd * 0.4, 3.4, L * 0.28, 14, 8); a.ell(x, y, zb + L * 0.14, wd * 0.44, 3.6, L * 0.15, 14, 8);
    for (const [fx, fz] of [[0, 0.9], [-0.28, 0.74], [0.24, 0.72], [0, 0.12]]) a.ycyl(y - 6, y - 3, x + fx * wd, zb + fz * L, wd * 0.09, 12);
    if (v.pod) a.prism(rr(x - 14, y - 9, x + 14, y - 2, 3), zb + L * 0.42, zb + L * 0.54);
    a.line(x, y - 10, x, y + 10, 'EQUIP-DETAIL');
  }
  a.log(`Added the display rack with a base, a back rest and a slot for each foot, and a pair of upright foot-shaped insoles with forefoot, arch and heel layers and four sensor discs${v.pod ? ', plus a battery pod on each arch' : ''} (plan and 3D).`);
}
/** a body camera on a torso form: clip, harness, shoulder or lanyard mount */
function bodycam(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, cz = Z0 + H * 0.6;
  a.outline(); a.cyl(cx, cy, Z0, Z0 + 6, W * 0.3, 28); a.cyl(cx, cy, Z0 + 6, Z0 + H * 0.2, 12, 12); a.ell(cx, cy, Z0 + H * 0.5, W * 0.3, D * 0.3, H * 0.3, 20, 12); a.ell(cx, cy, Z1 - 6, 24, 24, 18, 12, 8);
  const fy = cy - D * 0.3, cw = v.cw, ch = v.ch;
  if (v.kind === 'harness') for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.3, cy - D * 0.08, Z0 + H * 0.86], [cx + s * W * 0.08, fy - 2, cz + 6], [cx - s * W * 0.2, cy - D * 0.12, Z0 + H * 0.26]], [4, 4, 4], 8); }
  if (v.kind === 'lanyard') { a.tube([[cx - 26, cy - 14, Z1 - 12], [cx - 14, fy - 3, cz + 30], [cx, fy - 4, cz + ch / 2 + 6], [cx + 14, fy - 3, cz + 30], [cx + 26, cy - 14, Z1 - 12]], [1.6, 1.6, 1.6, 1.6, 1.6], 6); }
  if (v.kind === 'shoulder') { const sx = cx - W * 0.28, sz = Z0 + H * 0.78; a.prism(rr(sx - cw / 2, fy - 20, sx + cw / 2, fy + 6, 4), sz, sz + ch); a.ycyl(fy - 24, fy - 20, sx, sz + ch * 0.55, ch * 0.28, 14); a.ycyl(fy - 22, fy - 20, sx + cw * 0.28, sz + ch * 0.9, 3, 8); a.tube([[sx, fy, sz], [sx, fy + 4, sz - 20]], [6, 6], 8); a.log('Added the torso form on a base, a shoulder mount, a wide body camera with a lens ring and a light dot (plan and 3D).'); return; }
  a.box(cx - cw * 0.5 - 2, fy - 4, cz - 6, cx + cw * 0.5 + 2, fy + 2, cz + ch + 4); a.prism(rr(cx - cw / 2, fy - 22, cx + cw / 2, fy - 2, 4), cz, cz + ch);
  a.ycyl(fy - 28, fy - 22, cx - cw * 0.18, cz + ch * 0.55, ch * 0.3, 18); a.ycyl(fy - 29, fy - 28, cx - cw * 0.18, cz + ch * 0.55, ch * 0.2, 14); a.ycyl(fy - 24, fy - 22, cx + cw * 0.3, cz + ch * 0.8, 3, 8); a.box(cx + cw * 0.18, fy - 24, cz + ch * 0.2, cx + cw * 0.42, fy - 22, cz + ch * 0.4);
  if (v.kind === 'clip') a.box(cx - 8, fy - 3, cz + ch, cx + 8, fy + 3, cz + ch + 12);
  if (v.kind === 'magnet') { a.cyl(cx, fy - 2, cz - 10, cz - 8, 18, 18); }
  a.log(`Added the torso form on a base, ${v.kind === 'harness' ? 'a cross-chest harness with straps, ' : v.kind === 'lanyard' ? 'a neck lanyard cord, ' : v.kind === 'clip' ? 'a spring clip on a back plate, ' : 'a magnet backing disc, '}a body camera with a lens ring, a record button and a light dot (plan and 3D).`);
}
/** a hearing aid pair with a charging case: bays, aids of three styles, a lid and optional dehumidifier tower */
function hearing(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, cw = v.tower ? W * 0.62 : W, ch = H * 0.5;
  a.outline(); slab(a, X0, YF, X0 + cw, YB, Z0, Z0 + ch, 14); a.box(X0 + 6, YF - 1, Z0 + ch * 0.3, X0 + cw - 6, YF + 1, Z0 + ch * 0.46);
  plate(a, X0 + 2, Z0 + ch, X0 + cw - 2, Z1 - 4, YB - 12, YB - 4, 10);
  for (const s of [-1, 1]) {
    const x = X0 + cw / 2 + s * cw * 0.24, bz = Z0 + ch; a.cyl(x, cy, bz - 6, bz, cw * 0.17, 20); a.cyl(x, cy, bz, bz + 1.5, cw * 0.16, 20);
    if (v.kind === 'ite') { a.ell(x, cy, bz + 12, 11, 12, 12, 12, 8); a.ell(x, cy - 6, bz + 22, 6, 6, 8, 10, 6); a.cyl(x, cy + 4, bz + 14, bz + 28, 1.2, 4); }
    else { a.ell(x, cy, bz + 22, 8, 6, 19, 12, 8); a.ell(x, cy, bz + 8, 10, 7, 6, 10, 6); a.tube([[x, cy, bz + 38], [x + s * 5, cy - 6, bz + 48], [x + s * 12, cy - 6, bz + 36], [x + s * 14, cy - 8, bz + 24]], v.kind === 'ric' ? [0.9, 0.9, 0.9, 2.6] : [3, 2.4, 2.4, 2], 6); if (v.kind === 'ric') a.ell(x + s * 14, cy - 8, bz + 22, 4, 4, 5, 8, 6); }
    a.ycyl(cy - 7, cy - 6, x - s * 4, bz + 28, 1.2, 6);
  }
  a.ycyl(YF - 1, YF + 1, X0 + cw - 10, Z0 + ch * 0.8, 2.2, 8);
  if (v.tower) { const tx = X1 - W * 0.14; a.cyl(tx, cy, Z0, Z1 - 20, W * 0.12, 24); a.cyl(tx, cy, Z1 - 20, Z1 - 14, W * 0.13, 24); for (let i = 0; i < 6; i++) a.cyl(tx, cy, Z0 + 14 + i * 8, Z0 + 16.4 + i * 8, W * 0.125, 24); a.cyl(tx, cy, Z1 - 14, Z1 - 4, W * 0.07, 14); }
  a.log(`Added the rounded charging case with a front LED strip, two round bays each holding ${v.kind === 'ite' ? 'a small in-ear shell with a pull wire' : v.kind === 'ric' ? 'a slim body with a thin wire to a receiver tip' : 'a curved body with a sound tube and tip'}, and an open lid behind${v.tower ? ', beside a dehumidifier tower with vent rings' : ''} (plan and 3D).`);
}

const WEAR = [
  fam({ cat: 'tech/wearables', title: 'Generic bone-conduction headset',
    desc: (v) => `Headset on a head form: two flat ear pods with buttons and a thick rear wrap-around band${v.over ? ', plus an over-head band' : ''}${v.boom ? ', plus a bendable boom mic' : ''}.`,
    vs: [['sport wraparound', 7.6, 9.2, 10.6, 0, { bt: 4 }], ['with boom microphone', 7.6, 9.2, 10.6, 0, { bt: 4, boom: 1 }], ['with over-head band', 7.6, 9.2, 10.8, 0, { bt: 3.4, over: 1 }], ['kids, small', 6.4, 7.8, 9, 0, { bt: 3.4 }]],
    build: bone }),
  fam({ cat: 'tech/wearables', title: 'Generic GPS pet collar',
    desc: (v) => `Collar on a neck form with a tracker box with a screen window, an LED and a button, a D-ring and a buckle${v.light ? ', and a ring of light dots' : ''}.`,
    vs: [['small dog, 10 in neck', 4.6, 4.6, 6, 0, { ch: 18, tw: 38, td: 12 }], ['medium dog, 16 in neck', 6.6, 6.6, 7, 0, { ch: 24, tw: 48, td: 14 }], ['large dog, 22 in neck', 8.6, 8.6, 8, 0, { ch: 30, tw: 56, td: 16 }], ['large dog with light ring', 8.6, 8.6, 8, 0, { ch: 30, tw: 56, td: 16, light: 1 }]],
    build: collar }),
  fam({ cat: 'tech/wearables', title: 'Generic sleep headband',
    desc: (v) => `Sleep headband on a head form with ${v.rows} soft band row${v.rows > 1 ? 's' : ''}, two flat ear speaker discs and a front control pod${v.mask ? ', and a padded eye mask' : ''}${v.pad ? ', and a forehead sensor pad with two electrodes' : ''}.`,
    vs: [['thin band', 7.6, 9, 10.6, 0, { rows: 1 }], ['wide knit band', 7.6, 9, 10.6, 0, { rows: 3 }], ['with eye mask', 7.8, 9.6, 10.6, 0, { rows: 2, mask: 1 }], ['with forehead sensor pad', 7.6, 9.4, 10.6, 0, { rows: 2, pad: 1 }]],
    build: sleepband }),
  fam({ cat: 'tech/wearables', title: 'Generic AR headset',
    desc: (v) => v.kind === 'mono' ? 'AR headset on a head form: a ratchet strap with rear knob, an over-head band and a monocle pod on a boom with a lens.' : `AR headset on a head form with a ratchet ring and rear knob, a top strap, ${v.kind === 'wide' ? 'a wide wraparound visor' : v.kind === 'flip' ? 'a flip-up visor on side hinges' : 'a half-shell helmet with a front visor'} and two sensor bars.`,
    vs: [['wide visor', 8, 10.4, 11, 0, { kind: 'wide' }], ['flip-up visor', 8, 10.6, 11.6, 0, { kind: 'flip' }], ['monocle on boom', 8, 12, 11, 0, { kind: 'mono' }], ['helmet style', 8.8, 11, 12, 0, { kind: 'helmet' }]],
    build: arhead }),
  fam({ cat: 'tech/wearables', title: 'Generic wearable neck fan',
    desc: (v) => `Neck fan on a bust: a U-shaped neck band and two fan pods with ${v.kind === 'bladeless' ? 'smooth ring outlets' : 'grille spokes and hubs'}${v.batt ? ', and a rear battery box' : ''}.`,
    vs: [['dual fan', 8, 7.6, 6.4, 0, { kind: 'fan', bt: 9, pr: 32, ph: 24 }], ['bladeless', 8, 7.6, 6.4, 0, { kind: 'bladeless', bt: 9, pr: 32, ph: 24 }], ['with battery box', 8.4, 8, 6.6, 0, { kind: 'fan', bt: 9, pr: 34, ph: 26, batt: 1 }], ['kids, small', 6.8, 6.4, 5.4, 0, { kind: 'fan', bt: 7, pr: 26, ph: 20 }]],
    build: neckfan }),
  fam({ cat: 'tech/wearables', title: 'Generic smart insole pair',
    desc: (v) => `Display rack with a base, a back rest and a slot for each foot, with a pair of upright foot-shaped insoles with forefoot, arch and heel layers and four sensor discs${v.pod ? ' and a battery pod on each arch' : ''}.`,
    vs: [['small', 6.4, 2, 10, 0, { wr: 0.37 }], ['medium with battery pods', 7.6, 2, 11.6, 0, { wr: 0.37, pod: 1 }], ['large with battery pods', 8.8, 2, 13, 0, { wr: 0.38, pod: 1 }]],
    build: insole }),
  fam({ cat: 'tech/wearables', title: 'Generic body camera',
    desc: (v) => v.kind === 'shoulder' ? 'Body camera on a torso form, a wide camera on a shoulder mount with a lens ring and a light dot.' : `Body camera on a torso form with ${v.kind === 'harness' ? 'a cross-chest harness' : v.kind === 'lanyard' ? 'a neck lanyard' : v.kind === 'clip' ? 'a spring clip' : 'a magnet backing disc'}, a lens ring, a record button and a light dot.`,
    vs: [['clip-on', 8, 5, 9, 0, { kind: 'clip', cw: 60, ch: 50 }], ['chest harness', 9, 5.6, 9.6, 0, { kind: 'harness', cw: 62, ch: 54 }], ['shoulder with light', 9, 5.6, 9.6, 0, { kind: 'shoulder', cw: 70, ch: 40 }], ['magnetic with lanyard', 8, 5, 9, 0, { kind: 'lanyard', cw: 54, ch: 44 }]],
    build: bodycam }),
  fam({ cat: 'tech/wearables', title: 'Generic hearing aid pair with charging case',
    desc: (v) => `Rounded charging case with a front LED strip and two bays holding ${v.kind === 'ite' ? 'small in-ear shells with pull wires' : v.kind === 'ric' ? 'slim bodies with thin wires to receiver tips' : 'curved bodies with sound tubes and tips'}, an open lid behind${v.tower ? ' and a dehumidifier tower with vent rings beside it' : ''}.`,
    vs: [['behind-ear pair', 3.4, 2.4, 3.2, 0, { kind: 'bte' }], ['in-ear pair', 3, 2.2, 2.6, 0, { kind: 'ite' }], ['slim receiver pair', 3.4, 2.4, 3.2, 0, { kind: 'ric' }], ['behind-ear with drying tower', 5.6, 2.6, 3.6, 0, { kind: 'bte', tower: 1 }]],
    build: hearing }),
];

export default [...GAD, ...AUD, ...IOT, ...WEAR];
