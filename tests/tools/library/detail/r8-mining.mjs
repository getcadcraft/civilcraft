/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, block "mining": more surface, underground, processing and support objects (2026-12-15). Generic machines by type and size class; original geometry. */
import { fam } from './r4-kit.mjs';

const IN = 25.4;
const D2R = Math.PI / 180;
// ---------------------------------------------------------------- helpers (mm) ----------------------------------------------------------
const fr = (a) => ({ X: (f) => a.X0 + f * a.W, Y: (f) => a.YF * (1 - f), Z: (f) => a.Z0 + f * a.H });   // fractions: X left to right, Y front (0) to back (1), Z up
/** convex outline in the Y-Z plane [[y,z],...] extruded along X */
function profX(a, pts, x0, x1) { const n0 = a.t.length; a.prism(pts, x0, x1); for (let i = n0; i < a.t.length; i++) a.t[i] = a.t[i].map((p) => [p[2], p[0], p[1]]); return a; }
/** convex outline in the X-Z plane [[x,z],...] extruded along Y */
function profY(a, pts, y0, y1) { const n0 = a.t.length; a.prism([...pts].reverse(), y0, y1); for (let i = n0; i < a.t.length; i++) a.t[i] = a.t[i].map((p) => [p[0], p[2], p[1]]); return a; }
const beam = (a, p, q, r = 20, seg = 8) => a.tube([p, q], [r, r], seg);
/** two-rail ladder on a vertical plane facing y: rails at x and x+w */
function ladder(a, x, y, z0, z1, w = 400, r = 12) { a.cyl(x, y, z0, z1, r, 6); a.cyl(x + w, y, z0, z1, r, 6); for (let z = z0 + 150; z < z1; z += 260) a.xcyl(x, x + w, y, z, r * 0.8, 6); }
/** handrail between two floor points: posts and a top rail */
function rail(a, x0, y0, x1, y1, z, h = 1000, r = 18, n = 4) { for (let i = 0; i <= n; i++) { const t = i / n; a.cyl(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, z + h, r * 0.7, 6); } beam(a, [x0, y0, z + h], [x1, y1, z + h], r * 0.8, 6); beam(a, [x0, y0, z + h * 0.5], [x1, y1, z + h * 0.5], r * 0.6, 6); }
/** a tyre with hub, axis along X; plan rectangle */
function tire(a, x, y, r, wd, zc = null) { const z = zc ?? a.Z0 + r; a.xcyl(x - wd / 2, x + wd / 2, y, z, r, 22); a.xcyl(x - wd / 2 - 25, x + wd / 2 + 25, y, z, r * 0.52, 14); a.rect(x - wd / 2, y - r, x + wd / 2, y + r, 'EQUIP-DETAIL'); }
/** a cab block with a windscreen frame on the front face (smaller y) */
function cabin(a, x0, x1, y0, y1, z0, z1, t = 30) { a.box(x0, y0, z0, x1, y1, z1); a.frame(x0 + t, z0 + (z1 - z0) * 0.4, x1 - t, z1 - t, y0 - 8, y0 + 6, t); a.box(x0 - 8, y0 + (y1 - y0) * 0.2, z0 + (z1 - z0) * 0.45, x0 + 4, y1 - (y1 - y0) * 0.15, z1 - t * 1.2); a.box(x1 - 4, y0 + (y1 - y0) * 0.2, z0 + (z1 - z0) * 0.45, x1 + 8, y1 - (y1 - y0) * 0.15, z1 - t * 1.2); a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL'); }
/** a crawler track on one side (X from x0 to x1, Y from ya to yb), with idler, sprocket and rollers */
function crawler(a, x0, x1, ya, yb, h, rr = null) { const r = rr ?? h * 0.5, z0 = a.Z0; a.box(x0, ya + r, z0, x1, yb - r, z0 + h); a.xcyl(x0, x1, ya + r, z0 + r, r, 18); a.xcyl(x0, x1, yb - r, z0 + r, r, 18); a.box(x0 + (x1 - x0) * 0.15, ya + r, z0 + h, x1 - (x1 - x0) * 0.15, yb - r, z0 + h + 40); for (let y = ya + r * 2; y < yb - r * 1.5; y += r * 1.2) a.xcyl(x0 - 15, x1 + 15, y, z0 + r * 0.5, r * 0.4, 8); a.rect(x0, ya, x1, yb, 'EQUIP-DETAIL'); }
/** hydraulic cylinder between two points */
function hyd(a, p, q, r = 40) { const m = [p[0] + (q[0] - p[0]) * 0.5, p[1] + (q[1] - p[1]) * 0.5, p[2] + (q[2] - p[2]) * 0.5]; a.tube([p, m], [r, r], 10); a.tube([m, q], [r * 0.55, r * 0.55], 8); }
/** lamp bar (front) */
function lamps(a, xs, y, z, w = 120) { for (const x of xs) a.box(x - w / 2, y - 14, z, x + w / 2, y + 6, z + w * 0.45); }
/** horizontal cylindrical tank along Y with end domes */
function ytank(a, cx, y0, y1, zc, r) { a.ycyl(y0, y1, cx, zc, r, 24); a.ell(cx, y0, zc, r, 0.0001 + r * 0.08, r, 18, 6); a.ell(cx, y1, zc, r, r * 0.08, r, 18, 6); a.rect(cx - r, y0, cx + r, y1); }
/** truck chassis shared by the surface trucks. returns geometry numbers */
function chassis(a, o = {}) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  const r = o.r ?? H * 0.21, wd = o.wd ?? W * 0.1, fy = Y(o.fa ?? 0.15), ry = Y(o.ra ?? 0.78), inset = W * 0.02 + wd / 2;
  a.outline();
  for (const s of [-1, 1]) { a.box(cx + s * W * 0.2 - W * 0.035, Y(0.04), Z0 + r * 1.05, cx + s * W * 0.2 + W * 0.035, Y(0.98), Z0 + r * 1.05 + H * 0.07); a.line(cx + s * W * 0.2, Y(0.04), cx + s * W * 0.2, Y(0.98), 'EQUIP-DETAIL'); }
  for (const f of [0.07, 0.3, 0.55, 0.9]) a.box(cx - W * 0.22, Y(f) - D * 0.012, Z0 + r * 1.05 + H * 0.01, cx + W * 0.22, Y(f) + D * 0.012, Z0 + r * 1.05 + H * 0.06);
  a.xcyl(X0 + inset, X1 - inset, fy, Z0 + r, r * 0.16, 10); a.xcyl(X0 + inset, X1 - inset, ry, Z0 + r, r * 0.16, 10);
  for (const x of [X0 + inset, X1 - inset]) tire(a, x, fy, r, wd);
  const dual = o.dual !== false;
  for (const x of [X0 + inset, X1 - inset]) { tire(a, x, ry, r, wd); if (dual) tire(a, x + (x < cx ? 1 : -1) * (wd * 1.12), ry, r, wd); }
  a.box(cx - W * 0.3, Y(0.0), Z0 + r * 0.9, cx + W * 0.3, Y(0.035), Z0 + r * 1.5);   // bumper
  return { r, wd, fy, ry };
}

/** thick ring wall (open top) from n quads, between radii r0 and r1 */
function ringWall(a, cx, cy, r0, r1, z0, z1, n = 20) { for (let i = 0; i < n; i++) { const t0 = (i / n) * 2 * Math.PI, t1 = ((i + 1) / n) * 2 * Math.PI; a.prism([[cx + r0 * Math.cos(t0), cy + r0 * Math.sin(t0)], [cx + r1 * Math.cos(t0), cy + r1 * Math.sin(t0)], [cx + r1 * Math.cos(t1), cy + r1 * Math.sin(t1)], [cx + r0 * Math.cos(t1), cy + r0 * Math.sin(t1)]], z0, z1); } }
/** regular polygon prism standing on z0 (n sides), radius r */
function ngon(a, cx, cy, r, z0, z1, n = 8, rot = Math.PI / n) { const p = []; for (let i = 0; i < n; i++) p.push([cx + r * Math.cos(rot + (i / n) * 2 * Math.PI), cy + r * Math.sin(rot + (i / n) * 2 * Math.PI)]); a.prism(p, z0, z1); }
/** thin reflective stripe bands up a post */
function bands(a, cx, cy, z0, z1, r, n = 4) { for (let i = 0; i < n; i++) { const z = z0 + ((z1 - z0) / n) * (i + 0.2); a.cyl(cx, cy, z, z + (z1 - z0) / n * 0.45, r * 1.04, 14); } }

// ---------------------------------------------------------------- SURFACE ----------------------------------------------------------
function mineLoader(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  const r = H * 0.3, wd = W * 0.19; a.outline();
  for (const y of [Y(0.36), Y(0.72)]) { a.xcyl(X(0.12), X(0.88), y, Z0 + r, r * 0.14, 10); for (const x of [X(0.13), X(0.87)]) tire(a, x, y, r, wd); }
  a.box(X(0.3), Y(0.26), Z0 + r * 0.9, X(0.7), Y(0.46), Z0 + r * 1.55);                    // front frame
  a.box(X(0.28), Y(0.46), Z0 + r * 0.9, X(0.72), Y(0.99), Z0 + r * 1.5);                    // rear frame
  a.box(X(0.3), Y(0.62), Z0 + r * 1.5, X(0.7), Y(0.97), Z0 + r * 1.9);                      // engine hood
  a.box(X(0.28), Y(0.94), Z0 + r * 1.2, X(0.72), Y(1.0), Z0 + r * 1.9);                     // counterweight
  a.cyl(X(0.4), Y(0.8), Z0 + r * 1.9, Z0 + r * 2.15, W * 0.012, 8);
  cabin(a, X(0.3), X(0.7), Y(0.4), Y(0.62), Z0 + r * 1.55, Z(0.94), H * 0.012);
  a.cyl(cx, Y(0.46), Z0 + r * 0.9, Z0 + r * 1.55, W * 0.035, 12);                           // articulation pivot
  for (const x of [X(0.26), X(0.74)]) { beam(a, [x, Y(0.58), Z(0.62)], [x, Y(0.12), Z(0.4)], H * 0.02, 8); hyd(a, [x, Y(0.5), Z(0.52)], [x, Y(0.3), Z(0.62)], H * 0.02); }
  const bw = W * 0.82;
  profX(a, [[Y(0.0), Z(0.2)], [Y(0.16), Z(0.14)], [Y(0.16), Z(0.52)], [Y(0.08), Z(0.5)], [Y(0.0), Z(0.34)]], cx - bw / 2, cx + bw / 2);
  for (let i = 0; i < 6; i++) a.box(cx - bw / 2 + (bw / 6) * (i + 0.2), Y(-0.01), Z(0.15), cx - bw / 2 + (bw / 6) * (i + 0.8), Y(0.0), Z(0.22));
  lamps(a, [X(0.34), X(0.66)], Y(0.4), Z(0.9), W * 0.03);
  a.rect(cx - bw / 2, Y(0.0), cx + bw / 2, Y(0.16), 'EQUIP-DETAIL'); a.line(X(0.1), Y(0.54), X(0.9), Y(0.54), 'EQUIP-DETAIL');
  a.log('Added the four large tires on two axles, the articulated frame with pivot, engine hood and counterweight, the cab, the lift arms with cylinders and the toothed bucket (plan and 3D).');
}
function bucketWheel(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline();
  for (const [x0, x1] of [[X(0.0), X(0.16)], [X(0.84), X(1.0)]]) { crawler(a, x0, x1, Y(0.5), Y(0.9), H * 0.12); crawler(a, x0, x1, Y(0.9), Y(1.0) + 0.01, H * 0.1); }
  a.box(X(0.12), Y(0.52), Z(0.12), X(0.88), Y(0.98), Z(0.22));
  a.cyl(cx, Y(0.74), Z(0.22), Z(0.27), W * 0.3, 28);
  a.box(X(0.2), Y(0.56), Z(0.27), X(0.8), Y(0.94), Z(0.45));                                // slewing platform house
  cabin(a, X(0.2), X(0.4), Y(0.52), Y(0.6), Z(0.4), Z(0.55), H * 0.008);
  // boom, a lattice with two chords and diagonals, rising slightly to the wheel
  const bz0 = Z(0.4), bz1 = Z(0.34), by0 = Y(0.58), by1 = Y(0.05);
  for (const dx of [-1, 1]) { beam(a, [cx + dx * W * 0.05, by0, bz0 + H * 0.05], [cx + dx * W * 0.05, by1, bz1 + H * 0.05], H * 0.009, 8); beam(a, [cx + dx * W * 0.05, by0, bz0 - H * 0.02], [cx + dx * W * 0.05, by1, bz1 - H * 0.02], H * 0.009, 8); }
  for (let i = 0; i < 14; i++) { const t0 = i / 14, t1 = (i + 1) / 14, s = i % 2 ? 1 : -1; beam(a, [cx - W * 0.05, by0 + (by1 - by0) * t0, bz0 + (bz1 - bz0) * t0 + (s * H * 0.035)], [cx + W * 0.05, by0 + (by1 - by0) * t1, bz0 + (bz1 - bz0) * t1 - (s * H * 0.035)], H * 0.004, 5); }
  // bucket wheel (axis along X, in the plane of the boom)
  const wr = H * 0.17, wy = Y(0.035), wz = Z(0.34);
  a.xcyl(cx - W * 0.045, cx + W * 0.045, wy, wz, wr * 0.15, 12); a.xcyl(cx - W * 0.03, cx + W * 0.03, wy, wz, wr * 0.9, 24);
  for (let i = 0; i < 12; i++) { const t = (i / 12) * 2 * Math.PI; a.box(cx - W * 0.05, wy + Math.cos(t) * wr - wr * 0.12, wz + Math.sin(t) * wr - wr * 0.12, cx + W * 0.05, wy + Math.cos(t) * wr + wr * 0.12, wz + Math.sin(t) * wr + wr * 0.12); }
  // mast with stays and counter-boom with its weight
  const mz = Z(0.97), my = Y(0.66);
  for (const dx of [-1, 1]) { beam(a, [cx + dx * W * 0.12, Y(0.7), Z(0.45)], [cx, my, mz], H * 0.012, 8); beam(a, [cx, my, mz], [cx + dx * W * 0.05, by1, bz1 + H * 0.05], H * 0.003, 5); }
  beam(a, [cx, my, mz], [cx, Y(0.99), Z(0.5)], H * 0.003, 5); a.box(X(0.3), Y(0.9), Z(0.3), X(0.7), Y(1.0), Z(0.5)); a.box(X(0.36), Y(0.97), Z(0.5), X(0.64), Y(1.0), Z(0.62));
  a.rect(X(0.35), Y(0.96), X(0.65), Y(1.0), 'EQUIP-DETAIL'); a.circ(cx, Y(0.74), W * 0.3, 'EQUIP-DETAIL'); a.line(cx, Y(0.74), cx, Y(0.02), 'EQUIP-DETAIL'); a.rect(cx - W * 0.05, Y(0.0), cx + W * 0.05, Y(0.07), 'EQUIP-DETAIL');
  a.log('Added the two crawler groups, the swing ring and upper deck with cab, the lattice boom with the bucket wheel and its buckets, the mast with its stays and the counter-boom weight (plan and 3D).');
}
function coreDrill(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const th = Math.min(H * 0.1, 360);
  crawler(a, X(0.0), X(0.22), Y(0.15), Y(1.0), th); crawler(a, X(0.78), X(1.0), Y(0.15), Y(1.0), th);
  const dz = Z0 + th + 60;
  a.box(X(0.08), Y(0.18), dz, X(0.92), Y(1.0), dz + 150);
  a.box(X(0.1), Y(0.62), dz + 150, X(0.9), Y(1.0), dz + 150 + Math.min(750, H * 0.15));       // engine and pump enclosure
  a.cyl(X(0.8), Y(0.9), dz + 150 + Math.min(750, H * 0.15), dz + 150 + Math.min(750, H * 0.15) + 280, W * 0.015, 8);
  a.box(X(0.1), Y(0.4), dz + 150, X(0.42), Y(0.58), dz + 150 + 600);                         // control console
  a.box(X(0.12), Y(0.43), dz + 150 + 600, X(0.4), Y(0.5), dz + 150 + 800);
  for (let i = 0; i < 6; i++) a.ycyl(Y(0.62), Y(0.97), X(0.52 + (i % 3) * 0.1), dz + 150 + 800 + Math.floor(i / 3) * 120, 30, 8);   // spare rods on a tray
  a.box(X(0.45), Y(0.62), dz + 150 + 640, X(0.85), Y(0.64), dz + 150 + 760);
  const mt = H - 30, my = Y(0.14);
  for (const dx of [-1, 1]) { beam(a, [cx + dx * W * 0.09, my, dz + 150], [cx + dx * W * 0.09, my, Z0 + mt], 28, 6); }
  for (let z = dz + 400; z < Z0 + mt - 300; z += 500) beam(a, [cx - W * 0.09, my, z], [cx + W * 0.09, my, z + 380], 12, 5);
  a.box(cx - W * 0.1, my - 140, Z0 + mt - 260, cx + W * 0.1, my + 140, Z0 + mt);            // crown sheave block
  a.box(cx - W * 0.07, my - 130, dz + 600, cx + W * 0.07, my + 130, dz + 1100);             // rotation head on the feed
  a.cyl(cx, my, dz + 150, Z0 + mt - 260, v.rod ?? 45, 10); a.cyl(cx, my, dz + 150, dz + 450, 110, 12);
  a.circ(cx, my, 110, 'EQUIP-DETAIL'); a.rect(X(0.1), Y(0.62), X(0.9), Y(1.0), 'EQUIP-DETAIL'); a.rect(X(0.1), Y(0.4), X(0.42), Y(0.58), 'EQUIP-DETAIL');
  a.log('Added the two crawlers, the deck, the engine and pump enclosure, the control console, the spare-rod tray, the lattice mast with crown block and the rotation head and drill string (plan and 3D).');
}
function dewaterPump(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const pr = v.pipe * IN / 2 * 1.05;
  a.box(X(0.0), Y(0.0), Z0, X(0.1), Y(1.0), Z0 + H * 0.06); a.box(X(0.9), Y(0.0), Z0, X(1.0), Y(1.0), Z0 + H * 0.06);   // skid runners
  for (const f of [0.1, 0.4, 0.7, 0.95]) a.box(X(0.0), Y(f) - 40, Z0 + H * 0.06, X(1.0), Y(f) + 40, Z0 + H * 0.1);
  a.box(X(0.05), Y(0.0), Z0 + H * 0.1, X(0.95), Y(0.99), Z0 + H * 0.14);
  // diesel engine and radiator at the back, base fuel tank under, exhaust stack
  a.box(X(0.28), Y(0.5), Z0 + H * 0.14, X(0.72), Y(0.9), Z0 + H * 0.5); a.box(X(0.3), Y(0.9), Z0 + H * 0.16, X(0.7), Y(0.99), Z0 + H * 0.5);
  for (let i = 0; i < 8; i++) a.box(X(0.31), Y(0.99) - 4, Z0 + H * 0.18 + i * H * 0.04, X(0.69), Y(0.99) + 0, Z0 + H * 0.2 + i * H * 0.04);
  a.cyl(X(0.62), Y(0.62), Z0 + H * 0.5, Z0 + H * 0.92, W * 0.018, 10); a.cyl(X(0.62), Y(0.62), Z0 + H * 0.92, Z0 + H * 0.95, W * 0.026, 10);
  a.box(X(0.1), Y(0.5), Z0 + H * 0.14, X(0.28), Y(0.9), Z0 + H * 0.32);                     // fuel tank
  // pump casing and pipes
  const pz = Z0 + H * 0.3;
  a.ycyl(Y(0.3), Y(0.5), cx, pz, pr * 1.1, 18); a.xcyl(cx - pr * 1.6, cx + pr * 1.6, Y(0.28), pz, pr * 1.2, 18);
  a.ycyl(Y(0.0), Y(0.28), cx, pz, pr, 16); a.ycyl(Y(0.0), Y(0.02), cx, pz, pr * 1.4, 16);  // suction
  a.cyl(cx + pr * 1.6, Y(0.28), pz, Z0 + H * 0.8, pr * 0.9, 16); a.xcyl(cx + pr * 1.6, cx + W * 0.5 - 6, Y(0.28), Z0 + H * 0.8, pr * 0.9, 16); a.box(X(0.94), Y(0.28) - pr * 1.3, Z0 + H * 0.8 - pr * 1.3, X(1.0), Y(0.28) + pr * 1.3, Z0 + H * 0.8 + pr * 1.3);
  a.cyl(cx + pr * 1.6, Y(0.28), Z0 + H * 0.8, Z0 + H * 0.84, pr * 1.2, 16);
  a.box(X(0.1), Y(0.34), Z0 + H * 0.14, X(0.9), Y(0.36), Z0 + H * 0.2); // guard rail base
  a.rect(X(0.28), Y(0.5), X(0.72), Y(0.9), 'EQUIP-DETAIL'); a.circ(cx, Y(0.28), pr * 1.2, 'EQUIP-DETAIL'); a.rect(X(0.1), Y(0.5), X(0.28), Y(0.9), 'EQUIP-DETAIL');
  a.log('Added the skid with runners and cross members, the diesel engine with radiator and exhaust stack, the base fuel tank, the pump casing with its suction and raised discharge pipe and flanges (plan and 3D).');
}
function cableReel(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const r = Math.min(H * 0.34, D * 0.36), rz = Z0 + H * 0.4 + r * 0.0 + r, ry = Y(0.6);
  // trailer chassis
  a.box(X(0.1), Y(0.05), Z0 + H * 0.16, X(0.9), Y(0.99), Z0 + H * 0.22);
  for (const dx of [-1, 1]) beam(a, [cx + dx * W * 0.12, Y(0.05), Z0 + H * 0.19], [cx + dx * W * 0.03, Y(0.0), Z0 + H * 0.19], 30, 6);
  a.cyl(cx, Y(0.0), Z0 + H * 0.12, Z0 + H * 0.26, W * 0.02, 10);                              // tow eye post
  const wr = H * 0.14; a.xcyl(X(0.08), X(0.92), Y(0.72), Z0 + wr, wr * 0.14, 8);
  for (const x of [X(0.08), X(0.92)]) tire(a, x, Y(0.72), wr, W * 0.07);
  // reel on two upright cradles
  for (const x of [X(0.12), X(0.88)]) { a.box(x - 30, ry - r * 0.5, Z0 + H * 0.22, x + 30, ry + r * 0.5, rz - r * 0.2); a.box(x - 30, ry - r * 0.5, rz - r * 0.2, x + 30, ry + r * 0.5, rz - r * 0.1); }
  a.xcyl(X(0.1), X(0.9), ry, rz, r * 0.1, 10);
  a.xcyl(X(0.15), X(0.2), ry, rz, r, 28); a.xcyl(X(0.8), X(0.85), ry, rz, r, 28);                 // flanges
  a.xcyl(X(0.2), X(0.8), ry, rz, r * 0.62, 24);                                                  // cable wound on the drum
  for (const x of [X(0.15), X(0.85)]) for (let i = 0; i < 8; i++) { const t = (i / 8) * 2 * Math.PI; a.box(x - 12, ry + Math.cos(t) * r * 0.8 - 20, rz + Math.sin(t) * r * 0.8 - 20, x + 12, ry + Math.cos(t) * r * 0.8 + 20, rz + Math.sin(t) * r * 0.8 + 20); }
  a.box(X(0.8), ry - r * 1.05, rz - 30, X(0.9), ry - r * 0.9, rz + 30);                           // brake band hint
  a.box(X(0.3), Y(0.98), Z0 + H * 0.22, X(0.7), Y(0.99) + 20, Z0 + H * 0.3);                      // cable end box
  a.rect(X(0.15), ry - r, X(0.85), ry + r, 'EQUIP-DETAIL'); a.rect(X(0.0), Y(0.72) - wr, X(0.16), Y(0.72) + wr, 'EQUIP-DETAIL');
  a.log('Added the trailer chassis with tow eye and wheels, the two upright cradles, the reel with flanges, core and wound cable, drive spokes, a brake band and the cable end box (plan and 3D).');
}
function trafficPost(a, v) {
  const { X0, X1, Z0, W, D, H, cx, cy } = a; a.outline();
  const R = Math.min(W, D) * 0.2;
  a.box(cx - W * 0.45, cy - D * 0.45, Z0, cx + W * 0.45, cy + D * 0.45, Z0 + 14);              // base plate
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.cyl(cx + x * W * 0.37, cy + y * D * 0.37, Z0 + 14, Z0 + 40, 9, 8);
  a.cyl(cx, cy, Z0 + 14, Z0 + H * 0.95, R * 0.5, 16); a.cyl(cx, cy, Z0 + 14, Z0 + 140, R * 0.85, 16);
  bands(a, cx, cy, Z0 + 150, Z0 + 470, R * 0.5, 3);
  if (v.kind === 'signal' || v.kind === 'solar') {
    const hz = Z0 + H - 330, hw = R * 1.5;
    a.box(cx - hw, cy - 110, hz, cx + hw, cy - 10, hz + 330);
    for (let i = 0; i < 3; i++) { const z = hz + 55 + i * 100; a.ycyl(cy - 150, cy - 108, cx, z, 38, 12); a.ycyl(cy - 120, cy - 108, cx, z, 46, 12); }
    a.box(cx - hw - 6, cy - 150, hz + 330, cx + hw + 6, cy - 6, hz + 342);
    a.circ(cx, cy - 60, 40, 'EQUIP-DETAIL');
    if (v.kind === 'solar') { a.box(cx - hw * 1.6, cy - 10, hz - 420, cx + hw * 1.6, cy + 10, hz - 90); a.box(cx - hw * 1.4, cy - 14, hz - 400, cx + hw * 1.4, cy - 10, hz - 110); a.cyl(cx, cy, hz - 300, hz - 240, R * 0.5, 10); a.box(cx - 70, cy + 40, Z0 + 600, cx + 70, cy + 100, Z0 + 900); }
  } else if (v.kind === 'stop') {
    const z = Z0 + H - 300, r = 300;
    const p = []; for (let i = 0; i < 8; i++) { const t = Math.PI / 8 + (i / 8) * 2 * Math.PI; p.push([cx + r * Math.cos(t), z + r * Math.sin(t)]); }
    profY(a, p, cy - 40, cy - 22); profY(a, p.map(([x, zz]) => [cx + (x - cx) * 0.9, z + (zz - z) * 0.9]), cy - 48, cy - 40);
  } else {
    const z = Z0 + H - 520, rr = 280;
    a.box(cx - 380, cy - 40, z - 200, cx + 380, cy - 20, z + 520); a.ycyl(cy - 60, cy - 40, cx, z + 230, rr, 28);
    a.ycyl(cy - 66, cy - 58, cx, z + 230, rr * 0.8, 24); a.box(cx - rr * 0.35, cy - 68, z + 60, cx + rr * 0.35, cy - 62, z + 130);
  }
  a.circ(cx, cy, R * 0.5, 'EQUIP-DETAIL'); a.rect(cx - W * 0.45, cy - D * 0.45, cx + W * 0.45, cy + D * 0.45, 'EQUIP-DETAIL');
  a.log('Added the base plate with bolts, the round post with reflective bands' + (v.kind === 'stop' ? ' and an eight-sided stop sign face (plan and 3D).' : v.kind === 'speed' ? ' and a speed-limit sign board with its round face (plan and 3D).' : v.kind === 'solar' ? ', the three-lamp signal head with visor, a solar panel and a battery box (plan and 3D).' : ' and the three-lamp signal head with its visor (plan and 3D).'));
}
const SURFACE = [
  fam({ cat: 'mining/surface', title: 'Generic mine front-end wheel loader',
    desc: (v) => `Articulated wheel loader for the mine, ${v.m3} m3 bucket: four large tires, articulated frame with pivot, engine hood and counterweight, cab, lift arms with cylinders and a toothed bucket.`,
    vs: [[4, 120, 270, 135], [7, 150, 320, 160], [12, 180, 380, 190], [20, 220, 440, 230], [30, 260, 500, 270]].map(([m3, w, d, h]) => [`${m3} m3 bucket, pit loading`, w, d, h, 0, { m3 }]),
    build: mineLoader }),
  fam({ cat: 'mining/surface', title: 'Generic bucket-wheel excavator',
    desc: (v) => `Bucket-wheel excavator, ${v.cls} class: two crawler groups, swing ring and upper deck with cab, a lattice boom carrying the bucket wheel with its buckets, a mast with stays and a counter-boom weight.`,
    vs: [['compact', 200, 700, 300], ['large', 260, 1000, 380], ['giant', 340, 1400, 480]].map(([c, w, d, h]) => [`${c}, overburden strip`, w, d, h, 0, { cls: c }]),
    build: bucketWheel }),
  fam({ cat: 'mining/surface', title: 'Generic exploration core drill rig',
    desc: (v) => `Tracked exploration core drill rig, ${v.depth} m depth class: two crawlers, deck with engine and pump enclosure, control console, spare-rod tray, lattice mast with crown block and a rotation head on the drill string.`,
    vs: [[200, 70, 150, 240, 45], [500, 90, 180, 300, 55], [1000, 110, 210, 380, 65], [1500, 130, 240, 450, 75]].map(([depth, w, d, h, rod]) => [`${depth} m depth, exploration pad`, w, d, h, 0, { depth, rod }]),
    build: coreDrill }),
  fam({ cat: 'mining/surface', title: 'Generic pit dewatering pump skid',
    desc: (v) => `Diesel pit dewatering pump on a steel skid, ${v.pipe} in pipe: runners and cross members, engine with radiator and exhaust stack, base fuel tank, pump casing, suction pipe and a raised flanged discharge.`,
    vs: [[4, 60, 120, 60], [6, 72, 150, 72], [8, 90, 180, 90], [10, 104, 215, 104], [12, 120, 250, 120]].map(([pipe, w, d, h]) => [`${pipe} in pipe, open pit`, w, d, h, 0, { pipe }]),
    build: dewaterPump }),
  fam({ cat: 'mining/surface', title: 'Generic trailing cable reel trailer',
    desc: (v) => `Cable reel trailer for a shovel's trailing cable, reel ${v.dia} in across: trailer chassis with tow eye and wheels, two upright cradles, flanged reel with wound cable, brake band and a cable end box.`,
    vs: [[60, 100, 110, 80], [84, 132, 140, 104], [108, 160, 175, 128]].map(([dia, w, d, h]) => [`${dia} in reel, trailing cable`, w, d, h, 0, { dia }]),
    build: cableReel }),
  fam({ cat: 'mining/surface', title: 'Generic haul road control post',
    desc: (v) => v.kind === 'signal' ? 'Haul road intersection signal: base plate with bolts, a round post with reflective bands and a three-lamp signal head with a visor.' : v.kind === 'solar' ? 'Solar haul road signal: base plate, banded round post, three-lamp signal head with a visor, a solar panel and a battery box.' : v.kind === 'stop' ? 'Haul road stop sign: base plate with bolts, banded round post and an eight-sided sign face on a backing plate.' : 'Haul road speed limit sign: base plate with bolts, banded round post and a sign board with a round face.',
    vs: [['signal', 'signal head, 10 ft', 36, 36, 120], ['solar', 'solar signal, 12 ft', 42, 36, 144], ['stop', 'stop sign, 8 ft', 36, 36, 96], ['speed', 'speed limit sign, 8 ft', 36, 36, 96]].map(([kind, l, w, d, h]) => [l, w, d, h, 0, { kind }]),
    build: trafficPost }),
];

// ---------------------------------------------------------------- UNDERGROUND ----------------------------------------------------------
function rockBolt(a, v) {
  const { Z0, W, D, H, cx, cy } = a; a.outline();
  const pw = Math.min(W, D) * 0.46, kind = v.kind;
  // bearing plate with a domed centre, the bar standing on it
  a.box(cx - pw, cy - pw, Z0, cx + pw, cy + pw, Z0 + 8); a.cone(cx, cy, Z0 + 8, Z0 + 26, pw * 0.38, pw * 0.14, 14);
  a.rect(cx - pw, cy - pw, cx + pw, cy + pw, 'EQUIP-DETAIL'); a.circ(cx, cy, pw * 0.38, 'EQUIP-DETAIL'); a.circ(cx, cy, 11, 'EQUIP-DETAIL');
  if (kind === 'friction') {
    a.cone(cx, cy, Z0 + 26, Z0 + 60, pw * 0.2, pw * 0.2, 16);
    a.cyl(cx, cy, Z0 + 26, Z0 + H - 70, pw * 0.2, 16);                                            // slotted tube
    a.cone(cx, cy, Z0 + H - 70, Z0 + H, pw * 0.2, pw * 0.1, 16);                                     // tapered lead end
    a.cyl(cx, cy, Z0 + 20, Z0 + 32, pw * 0.5, 22);                                                   // welded ring
    for (let z = Z0 + 120; z < Z0 + H - 140; z += 160) a.box(cx - 2, cy - pw * 0.21, z, cx + 2, cy - pw * 0.19, z + 90);   // slot marks
    for (let z = Z0 + 300; z < Z0 + H - 160; z += 300) a.cyl(cx, cy, z, z + 6, pw * 0.22, 16);
  } else if (kind === 'resin') {
    a.cyl(cx, cy, Z0 + 26, Z0 + H, pw * 0.14, 12);
    for (let z = Z0 + 60; z < Z0 + 420; z += 26) a.cyl(cx, cy, z, z + 9, pw * 0.18, 12);              // thread near the nut
    ngon(a, cx, cy, pw * 0.34, Z0 + 26, Z0 + 76, 6, 0);                                              // hex nut
    for (let z = Z0 + 520; z < Z0 + H - 40; z += 120) a.cyl(cx, cy, z, z + 12, pw * 0.17, 10);       // ribs for the resin grip
    a.cone(cx, cy, Z0 + H - 30, Z0 + H, pw * 0.14, pw * 0.07, 10);
  } else {
    for (let i = 0; i < 7; i++) { const t = i === 0 ? 0 : ((i - 1) / 6) * 2 * Math.PI, rr = i === 0 ? 0 : pw * 0.12; a.cyl(cx + rr * Math.cos(t), cy + rr * Math.sin(t), Z0 + 60, Z0 + H, pw * 0.06, 8); }
    a.cone(cx, cy, Z0 + 26, Z0 + 150, pw * 0.34, pw * 0.2, 16); a.cyl(cx, cy, Z0 + 150, Z0 + 160, pw * 0.3, 16);   // barrel and wedge lock
    for (let z = Z0 + 600; z < Z0 + H - 100; z += 700) { a.cyl(cx, cy, z, z + 20, pw * 0.2, 14); }   // spacer cages along the strand
    a.cone(cx, cy, Z0 + H - 80, Z0 + H, pw * 0.1, pw * 0.1, 8);
  }
  a.log('Added the bearing plate with its dome, ' + (kind === 'friction' ? 'a slotted friction tube with a welded ring, rib marks and a tapered lead end' : kind === 'resin' ? 'a ribbed resin bar with thread, a hex nut and a tapered end' : 'the seven-wire cable strand with a barrel and wedge lock and spacer cages') + ' (plan and 3D).');
}
function ventDoor(a, v) {
  const { X0, X1, YF, Z0, Z1, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const t = Math.min(300, D * 0.7);
  const dbl = v.kind === 'double' || v.kind === 'dbl-pers';
  const ow = dbl ? W * 0.62 : Math.min(W * 0.34, 1100), oh = dbl ? H * 0.78 : Math.min(H * 0.74, 2100);
  const ox0 = dbl ? cx - ow / 2 : X0 + W * 0.18, ox1 = ox0 + ow;
  const wall = (y0) => { const y1 = y0 + t;
    a.box(X0, y0, Z0, ox0, y1, Z1); a.box(ox1, y0, Z0, X1, y1, Z1); a.box(ox0, y0, Z0 + oh, ox1, y1, Z1);
    for (let i = 1; i < 5; i++) { const z = Z0 + (H / 5) * i; a.box(X0, y0 - 8, z - 40, ox0, y0, z + 40); a.box(ox1, y0 - 8, z - 40, X1, y0, z + 40); }   // stiffening ribs on the face
    for (const x of [X0, X1 - 120]) a.box(x, y0 - 14, Z0, x + 120, y0, Z1);                                    // edge angles to the drift wall
    a.box(ox0 - 40, y0 - 12, Z0, ox0, y0, Z0 + oh + 40); a.box(ox1, y0 - 12, Z0, ox1 + 40, y0, Z0 + oh + 40); a.box(ox0 - 40, y0 - 12, Z0 + oh, ox1 + 40, y0, Z0 + oh + 40);   // door frame
    for (let z = Z0 + 200; z < Z1 - 100; z += 360) for (const x of [X0 + 60, X1 - 60]) a.cyl(x, y0 - 18, z, z + 10, 22, 8);   // anchor bolt heads
    for (let x = ox0 - 40; x < ox1 + 60; x += 180) a.cyl(x, y0 - 14, Z0 + oh + 8, Z0 + oh + 18, 20, 8);
    a.box(ox0, y0 - 16, Z0, ox1, y0, Z0 + 30);     // sill plate
    const leaves = dbl ? 2 : 1, lw = ow / leaves;
    for (let i = 0; i < leaves; i++) { const x0 = ox0 + lw * i + 6, x1 = ox0 + lw * (i + 1) - 6; a.box(x0, y0 - 40, Z0 + 20, x1, y0 - 12, Z0 + oh - 6); a.frame(x0 + 40, Z0 + 60, x1 - 40, Z0 + oh - 50, y0 - 54, y0 - 40, 36);
      a.box(x0, y0 - 46, Z0 + oh * 0.48, x1, y0 - 40, Z0 + oh * 0.52);
      const hx = leaves === 2 ? (i === 0 ? x0 : x1) : x0; for (const z of [Z0 + oh * 0.15, Z0 + oh * 0.5, Z0 + oh * 0.85]) a.cyl(hx, y0 - 20, z - 70, z + 70, 18, 8);
      const kx = leaves === 2 ? (i === 0 ? x1 - 90 : x0 + 90) : x1 - 90; a.box(kx - 8, y0 - 62, Z0 + oh * 0.5 - 80, kx + 8, y0 - 40, Z0 + oh * 0.5 + 80); a.xcyl(kx - 70, kx + 10, y0 - 60, Z0 + oh * 0.5, 12, 8); }
    if (v.kind === 'dbl-pers') { const px = cx + ow * 0.2; a.box(px - 330, y0 - 60, Z0 + 60, px + 330, y0 - 50, Z0 + 2050 * Math.min(1, oh / 2400)); a.frame(px - 330, Z0 + 60, px + 330, Z0 + 2050 * Math.min(1, oh / 2400), y0 - 62, y0 - 50, 30); }
    if (v.kind === 'reg') { const rx = ox1 + (X1 - ox1) * 0.5, rz = Z0 + H * 0.55; a.box(rx - 250, y0 - 40, rz - 250, rx + 250, y0 - 12, rz + 250); a.frame(rx - 250, rz - 250, rx + 250, rz + 250, y0 - 48, y0 - 40, 28); for (let i = 0; i < 5; i++) a.box(rx - 220, y0 - 46, rz - 200 + i * 90, rx + 220, y0 - 42, rz - 150 + i * 90); a.box(rx + 280, y0 - 54, rz - 20, rx + 360, y0 - 40, rz + 20); }
  };
  wall(YF + 6 + (v.kind === 'airlock' ? 0 : 0));
  if (v.kind === 'airlock') { wall(-t - 6); }
  if (v.kind === 'airlock') { for (const x of [X0, X1 - 50]) a.box(x, YF + t + 20, Z0, x + 50, -t - 20, Z1); a.rect(X0, YF + t, X1, -t - 6, 'EQUIP-DETAIL'); }
  a.arc(ox0, YF + 6, ow, 90, 180, 'EQUIP-SWING'); a.rect(ox0, YF + 6, ox1, YF + 6 + t, 'EQUIP-DETAIL');
  a.log('Added the bulkhead wall with its edge angles and stiffening ribs, a door frame, ' + (dbl ? 'two vehicle door leaves with hinges and latches' : 'a personnel door leaf with hinges, window and latch') + (v.kind === 'reg' ? ', a louvered regulator opening with its slide handle' : v.kind === 'dbl-pers' ? ' and a personnel door set into one leaf' : v.kind === 'airlock' ? ' and a second bulkhead behind it to form an airlock' : '') + ' (plan and 3D).');
}
function kibble(a, v) {
  const { Z0, W, D, H, cx, cy } = a; a.outline();
  const R = Math.min(W, D) / 2 * 0.95, bh = H * 0.56, t = R * 0.05;
  a.cyl(cx, cy, Z0 + H * 0.04, Z0 + H * 0.08, R * 0.96, 24);
  ringWall(a, cx, cy, R - t, R, Z0 + H * 0.08, Z0 + H * 0.08 + bh, 24);
  a.cone(cx, cy, Z0 + H * 0.0, Z0 + H * 0.05, R * 0.7, R * 0.78, 24);
  a.cyl(cx, cy, Z0 + H * 0.08 + bh - 40, Z0 + H * 0.08 + bh, R + 18, 24);                           // rolled rim
  for (const z of [Z0 + H * 0.2, Z0 + H * 0.45]) a.cyl(cx, cy, z, z + 28, R + 10, 24);           // hoops
  for (const ang of [0, 90, 180, 270]) { const x = cx + (R + 14) * Math.cos(ang * D2R), y = cy + (R + 14) * Math.sin(ang * D2R); a.box(x - 40, y - 40, Z0 + H * 0.1, x + 40, y + 40, Z0 + H * 0.58); }   // guide shoes
  a.cone(cx, cy, Z0 + H * 0.08 + bh * 0.55, Z0 + H * 0.08 + bh * 0.9, R * 0.9, R * 0.9, 24);       // spoil in the bucket
  const rz = Z0 + H * 0.08 + bh, tz = Z0 + H * 0.93;
  for (const s of [-1, 1]) { a.box(cx + s * R - 20, cy - 25, rz - 60, cx + s * R + 20, cy + 25, rz + 60); beam(a, [cx + s * R, cy, rz + 60], [cx + s * R * 0.12, cy, tz - 80], R * 0.07, 8); }
  a.cyl(cx, cy, tz - 120, tz - 40, R * 0.16, 12); a.cyl(cx, cy, tz - 40, tz, R * 0.1, 12);
  a.tube([[cx, cy, tz - 150], [cx + R * 0.14, cy, tz - 230], [cx, cy, tz - 300]], [R * 0.04, R * 0.04, R * 0.04], 8);
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R - t, 'EQUIP-DETAIL'); a.line(cx - R, cy, cx + R, cy, 'EQUIP-DETAIL');
  a.log('Added the open round bucket wall with rim, hoops and floor, four guide shoes, the spoil in the bucket, the two-arm bail with lugs, the swivel and a hook (plan and 3D).');
}
function agitator(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const r = H * 0.2, wd = W * 0.14;
  for (const y of [Y(0.2), Y(0.82)]) { a.xcyl(X(0.1), X(0.9), y, Z0 + r, r * 0.14, 8); for (const x of [X(0.1), X(0.9)]) tire(a, x, y, r, wd); }
  a.box(X(0.16), Y(0.02), Z0 + r * 1.05, X(0.84), Y(0.99), Z0 + r * 1.4);                           // chassis
  a.cyl(cx, Y(0.34), Z0 + r * 1.05, Z0 + r * 1.4, W * 0.04, 12);                                    // articulation joint
  cabin(a, X(0.18), X(0.62), Y(0.03), Y(0.28), Z0 + r * 1.4, Z(0.82), H * 0.012);
  a.box(X(0.62), Y(0.03), Z0 + r * 1.4, X(0.84), Y(0.28), Z0 + r * 2.0);                             // engine bay
  lamps(a, [X(0.2), X(0.8)], Y(0.0), Z0 + r * 1.5, W * 0.05);
  // drum: closed head low at the front, open mouth raised at the rear
  const p = (f, z) => [cx, Y(f), z], dz0 = Z(0.52), dz1 = Z(0.9);
  a.tube([p(0.3, dz0 - 60), p(0.4, dz0 + (dz1 - dz0) * 0.15), p(0.6, dz0 + (dz1 - dz0) * 0.55), p(0.88, dz0 + (dz1 - dz0) * 0.92), p(0.93, dz1 + 20)], [W * 0.14, W * 0.36, W * 0.4, W * 0.36, W * 0.2], 22);
  for (let i = 0; i < 6; i++) { const f = 0.42 + i * 0.07; a.cyl(cx, Y(f), dz0 + (dz1 - dz0) * ((f - 0.3) / 0.63) - W * 0.36, dz0 + (dz1 - dz0) * ((f - 0.3) / 0.63) - W * 0.36 + 10, 1, 4); a.ycyl(Y(f), Y(f) + 24, cx, dz0 + (dz1 - dz0) * ((f - 0.3) / 0.63), W * 0.41, 22); }
  a.box(cx - W * 0.28, Y(0.38), Z0 + r * 1.4, cx + W * 0.28, Y(0.9), dz0 + (dz1 - dz0) * 0.35);       // drum cradle
  a.box(cx - W * 0.2, Y(0.9), dz1 - W * 0.1, cx + W * 0.2, Y(0.99), dz1 + W * 0.12);               // charging hopper
  profX(a, [[Y(0.9), Z(0.5)], [Y(1.0), Z(0.42)], [Y(1.0), Z(0.46)], [Y(0.9), Z(0.56)]], cx - W * 0.07, cx + W * 0.07);   // discharge chute
  a.circ(cx, Y(0.62), W * 0.4, 'EQUIP-DETAIL'); a.rect(X(0.1), Y(0.2) - r, X(0.9), Y(0.82) + r, 'EQUIP-DETAIL');
  a.log('Added the four large tires on two axles, the articulated chassis, cab and engine bay, the tilted mixing drum with its cradle and ring bands, the charging hopper and the discharge chute (plan and 3D).');
}
function lampRack(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx } = a; a.outline();
  const cols = v.cols, rows = v.rows, mx = 60, my = 140, top = 160, bot = 170;
  a.box(X0, YF, Z0, X0 + 40, 0, Z0 + H); a.box(X1 - 40, YF, Z0, X1, 0, Z0 + H);                      // end frames
  a.box(X0, YF, Z0, X1, 0, Z0 + 80); a.box(X0 + 40, -20, Z0 + 80, X1 - 40, 0, Z0 + H - top);            // back plate and plinth
  a.box(X0 - 10, YF - 4, Z0 + H - top, X1 + 10, 0, Z0 + H);                                              // header with the label strip
  a.box(X0 + 120, YF - 8, Z0 + H - top + 40, X1 - 120, YF - 4, Z0 + H - 40);
  const cw = (W - 80) / cols, rh = (H - top - bot) / rows;
  for (let r = 0; r < rows; r++) {
    const z = Z0 + bot + r * rh; a.box(X0 + 40, YF + 20, z, X1 - 40, YF + 60, z + 14);                  // shelf
    for (let c = 0; c < cols; c++) { const x = X0 + 40 + cw * (c + 0.5); a.box(x - cw * 0.32, YF + 60, z + 14, x + cw * 0.32, YF + 60 + D * 0.5, z + rh * 0.62); a.ycyl(YF + 40, YF + 62, x, z + rh * 0.4, cw * 0.18, 10); a.box(x - cw * 0.05, YF + 90, z + rh * 0.62, x + cw * 0.05, YF + 110, z + rh * 0.72); }
  }
  for (let c = 0; c < cols; c += 2) a.line(X0 + 40 + cw * c, YF, X0 + 40 + cw * c, 0, 'EQUIP-DETAIL');
  a.log('Added the end frames, plinth and back plate, a header with a label strip, and ' + rows + ' shelves each holding ' + cols + ' charging slots with a lamp pack, lens and a hook (plan and 3D).');
}
function diamondRig(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline();
  a.box(X(0.06), Y(0.0), Z0, X(0.2), Y(1.0), Z0 + H * 0.08); a.box(X(0.8), Y(0.0), Z0, X(0.94), Y(1.0), Z0 + H * 0.08);
  for (const f of [0.05, 0.35, 0.7, 0.95]) a.box(X(0.06), Y(f) - 30, Z0 + H * 0.08, X(0.94), Y(f) + 30, Z0 + H * 0.13);
  a.box(X(0.1), Y(0.5), Z0 + H * 0.13, X(0.9), Y(0.98), Z0 + H * 0.58);                                // power pack
  for (let i = 0; i < 6; i++) a.box(X(0.14) + i * W * 0.1, Y(0.98) - 6, Z0 + H * 0.2, X(0.2) + i * W * 0.1, Y(0.98) + 0, Z0 + H * 0.52);
  a.xcyl(X(0.15), X(0.85), Y(0.7), Z0 + H * 0.65, H * 0.03, 10); a.box(X(0.55), Y(0.52), Z0 + H * 0.58, X(0.85), Y(0.7), Z0 + H * 0.74);
  // feed frame with two rails, sloping up toward the front
  const z0 = Z0 + H * 0.3, z1 = Z0 + H * 0.5;
  for (const dx of [-1, 1]) { beam(a, [cx + dx * W * 0.1, Y(0.42), z0], [cx + dx * W * 0.1, Y(0.0) - 0.0 + D * 0.02, z1], H * 0.025, 8); }
  for (let i = 0; i < 6; i++) { const f = 0.4 - i * 0.07; const z = z0 + (z1 - z0) * (1 - f / 0.42) ; beam(a, [cx - W * 0.1, Y(f), z], [cx + W * 0.1, Y(f), z], H * 0.012, 6); }
  const hx = Y(0.24), hz = z0 + (z1 - z0) * 0.43;
  a.box(cx - W * 0.1, hx - D * 0.07, hz - H * 0.1, cx + W * 0.1, hx + D * 0.07, hz + H * 0.1);       // drill head
  a.ycyl(hx - D * 0.12, hx - D * 0.07, cx, hz, H * 0.06, 14);
  a.ycyl(Y(0.0) + D * 0.02, hx - D * 0.12, cx, hz + (z1 - z0) * 0.02, H * 0.03, 12);
  a.box(cx - W * 0.1, Y(0.0), z1 - H * 0.06, cx + W * 0.1, Y(0.08), z1 + H * 0.1);                    // rod clamp
  for (let i = 0; i < 5; i++) a.ycyl(Y(0.02), Y(0.28), X(0.24) + (i % 3) * W * 0.04, Z0 + H * 0.17 + Math.floor(i / 3) * H * 0.05, H * 0.017, 10);   // rod rack
  for (const x of [X(0.22), X(0.34)]) a.box(x - 20, Y(0.02), Z0 + H * 0.13, x + 20, Y(0.04), Z0 + H * 0.24);
  a.box(X(0.1), Y(0.3), Z0 + H * 0.13, X(0.3), Y(0.46), Z0 + H * 0.5); a.box(X(0.12), Y(0.34), Z0 + H * 0.5, X(0.28), Y(0.4), Z0 + H * 0.66);   // console
  a.rect(X(0.1), Y(0.5), X(0.9), Y(0.98), 'EQUIP-DETAIL'); a.line(cx - W * 0.1, Y(0.0), cx - W * 0.1, Y(0.42), 'EQUIP-DETAIL'); a.line(cx + W * 0.1, Y(0.0), cx + W * 0.1, Y(0.42), 'EQUIP-DETAIL');
  a.log('Added the skid with runners, the power pack with cooling fins and hydraulic reservoir, the two-rail feed frame, the drill head with chuck and rod, the rod clamp and a control console (plan and 3D).');
}
const UNDERGROUND = [
  fam({ cat: 'mining/underground', title: 'Generic rock bolt with plate',
    desc: (v) => v.kind === 'friction' ? 'Friction rock bolt: a square bearing plate with a dome, a slotted steel tube with a welded ring, slot marks and a tapered lead end.' : v.kind === 'resin' ? 'Resin rock bolt: a square bearing plate with a dome, a ribbed threaded bar, a hex nut and a tapered end.' : 'Cable bolt: a bearing plate with a dome, a seven-wire strand with a barrel and wedge lock and spacer cages along its length.',
    vs: [['friction', 'friction tube, 5 ft', 6, 6, 60], ['friction', 'friction tube, 7 ft', 6, 6, 84], ['resin', 'resin bar, 6 ft', 6, 6, 72], ['resin', 'resin bar, 8 ft', 7, 7, 96], ['cable', 'cable strand, 16 ft', 8, 8, 192]].map(([kind, l, w, d, h]) => [l, w, d, h, 0, { kind }]),
    build: rockBolt }),
  fam({ cat: 'mining/underground', title: 'Generic mine ventilation door bulkhead',
    desc: (v) => `Ventilation door bulkhead for a drift: a wall with edge angles and stiffening ribs, a door frame and ${v.kind === 'double' ? 'two vehicle door leaves' : v.kind === 'dbl-pers' ? 'two vehicle door leaves with a personnel door set into one' : v.kind === 'airlock' ? 'a personnel door, with a second bulkhead behind it to form an airlock' : v.kind === 'reg' ? 'a personnel door and a louvered regulator opening' : 'a personnel door'}.`,
    vs: [['single', 'personnel door, 10 ft drift', 120, 20, 120], ['reg', 'with regulator, 12 ft drift', 144, 20, 132], ['double', 'vehicle doors, 14 ft drift', 168, 20, 144], ['dbl-pers', 'vehicle doors with man door, 16 ft drift', 192, 20, 156], ['airlock', 'airlock pair, 12 ft drift', 144, 120, 132]].map(([kind, l, w, d, h]) => [l, w, d, h, 0, { kind }]),
    build: ventDoor }),
  fam({ cat: 'mining/underground', title: 'Generic shaft sinking kibble',
    desc: (v) => `Shaft sinking kibble, ${v.m3} m3: an open round bucket with rim, hoops and floor, four guide shoes, spoil in the bucket, a two-arm bail with lugs, a swivel and a hook.`,
    vs: [[1.5, 48, 48, 100], [3, 60, 60, 124], [5, 74, 74, 150], [8, 90, 90, 180]].map(([m3, w, d, h]) => [`${m3} m3, shaft sinking`, w, d, h, 0, { m3 }]),
    build: kibble }),
  fam({ cat: 'mining/underground', title: 'Generic underground concrete agitator',
    desc: (v) => `Low-profile underground concrete agitator, ${v.m3} m3 drum: four large tires, articulated chassis, cab and engine bay, a tilted mixing drum with cradle and ring bands, charging hopper and discharge chute.`,
    vs: [[3, 82, 250, 100], [4, 90, 280, 108], [6, 100, 320, 118]].map(([m3, w, d, h]) => [`${m3} m3 drum, drift service`, w, d, h, 0, { m3 }]),
    build: agitator }),
  fam({ cat: 'mining/underground', title: 'Generic cap lamp charging rack',
    desc: (v) => `Cap lamp charging rack for ${v.cols * v.rows} lamps: end frames, plinth and back plate, a header with a label strip and ${v.rows} shelves of ${v.cols} charging slots with a lamp pack, lens and hook.`,
    vs: [[10, 2], [10, 4], [10, 6], [10, 10]].map(([cols, rows]) => [`${cols * rows} lamps, lamp room`, 44, 10, rows * 7 + 14, 0, { cols, rows }]),
    build: lampRack }),
  fam({ cat: 'mining/underground', title: 'Generic underground diamond drill rig',
    desc: (v) => `Skid-mounted underground diamond drill rig, ${v.depth} m depth class: skid with runners, power pack with cooling fins and reservoir, two-rail feed frame, drill head with chuck and rod, rod clamp and a control console.`,
    vs: [[300, 60, 120, 56], [600, 72, 150, 68], [1000, 84, 180, 80]].map(([depth, w, d, h]) => [`${depth} m depth, drill drift`, w, d, h, 0, { depth }]),
    build: diamondRig }),
];

// ---------------------------------------------------------------- PROCESSING ----------------------------------------------------------
/** a spiral path of n points per turn rising from z0 to z1 around (cx,cy) */
function helix(a, cx, cy, z0, z1, R, turns, rad, phase = 0, seg = 6) { const n = Math.round(turns * 14), pts = [], rs = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([cx + R * Math.cos(phase + t * turns * 2 * Math.PI), cy + R * Math.sin(phase + t * turns * 2 * Math.PI), z1 + (z0 - z1) * t]); rs.push(rad); } a.tube(pts, rs, seg); }
function filterPress(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const hw = Math.min(W * 0.045, 260), cl = W * 0.1, n = v.n, zb = Z0 + H * 0.22, zt = Z0 + H * 0.86, bz = Z0 + H * 0.8;
  const px0 = X0 + hw + 20, px1 = X1 - cl - hw - 20, pt = (px1 - px0) / n;
  for (const x of [X0, X1 - cl - hw]) { a.box(x, Y(0.02), zb - H * 0.02, x + hw, Y(0.98), zt + H * 0.04); a.box(x + hw * 0.1, Y(0.1), Z0, x + hw * 0.9, Y(0.2), zb); a.box(x + hw * 0.1, Y(0.8), Z0, x + hw * 0.9, Y(0.9), zb); }
  a.box(X1 - cl - hw - 10, Y(0.06), Z0 + H * 0.12, X1 - cl - hw + 10, Y(0.94), zb - H * 0.02);
  a.xcyl(X1 - cl, X1, cx * 0 + Y(0.5), (zb + zt) / 2, H * 0.09, 14); a.xcyl(X1 - cl - hw, X1 - cl, Y(0.5), (zb + zt) / 2, H * 0.05, 12); a.box(X1 - cl * 0.15, Y(0.04), zb, X1, Y(0.96), zt);     // closing cylinder and its end
  for (const f of [0.03, 0.97]) a.xcyl(X0 + hw * 0.5, X1 - cl * 0.15, Y(f), bz, H * 0.022, 10);                // side bars
  for (let i = 0; i < n; i++) { const x = px0 + i * pt; a.box(x, Y(0.08), zb + H * 0.02, x + pt * 0.78, Y(0.92), zt - H * 0.02); a.box(x, Y(0.04), bz - H * 0.025, x + pt * 0.78, Y(0.08), bz + H * 0.025); a.box(x, Y(0.92), bz - H * 0.025, x + pt * 0.78, Y(0.96), bz + H * 0.025); if (i % 2 === 0) a.ycyl(Y(0.02) - 10, Y(0.08), x + pt * 0.39, zb - H * 0.01, H * 0.012, 6); }
  a.box(px0, Y(0.04), Z0 + H * 0.13, px1 + pt, Y(0.96), Z0 + H * 0.16);                                           // drip tray
  for (const y of [Y(0.04), Y(0.96)]) a.box(px0, y - 10, Z0 + H * 0.16, px1 + pt, y + 10, Z0 + H * 0.24);
  a.xcyl(X0 - 0, X0 + hw, Y(0.5), zb + H * 0.1, H * 0.05, 12); a.cyl(X0 + hw * 0.5, Y(0.5), zb + H * 0.1, zb + H * 0.28, H * 0.04, 12);   // feed port
  a.box(X1 - cl, Y(0.1), Z0, X1, Y(0.35), Z0 + H * 0.2);                                                       // hydraulic power unit
  a.rect(X0, Y(0.02), X0 + hw, Y(0.98), 'EQUIP-DETAIL'); a.rect(X1 - cl - hw, Y(0.02), X1 - cl, Y(0.98), 'EQUIP-DETAIL'); for (let i = 0; i < n; i += Math.max(1, Math.round(n / 14))) a.line(px0 + i * pt, Y(0.08), px0 + i * pt, Y(0.92), 'EQUIP-DETAIL');
  a.log('Added the fixed and moving heads on legs, ' + n + ' filter plates with lugs on two side bars, the closing cylinder, the feed port, a drip tray and the hydraulic power unit (plan and 3D).');
}
function kiln(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const R = Math.min(H * 0.36, D * 0.3), zc = Z0 + H * 0.52, yc = Y(0.42);
  a.xcyl(X(0.05), X(0.95), yc, zc, R, 32);
  const st = [0.2, 0.5, 0.8];
  for (const f of st) {
    a.xcyl(X(f) - W * 0.012, X(f) + W * 0.012, yc, zc, R * 1.1, 32);                                    // riding ring
    a.box(X(f) - W * 0.04, yc - R * 1.3, Z0, X(f) + W * 0.04, yc + R * 1.3, zc - R * 0.85);            // pier
    for (const s of [-1, 1]) { a.xcyl(X(f) - W * 0.02, X(f) + W * 0.02, yc + s * R * 0.7, zc - R * 0.78, R * 0.16, 14); a.xcyl(X(f) - W * 0.03, X(f) + W * 0.03, yc + s * R * 0.7, zc - R * 0.78, R * 0.04, 8); }
    a.rect(X(f) - W * 0.012, yc - R * 1.1, X(f) + W * 0.012, yc + R * 1.1, 'EQUIP-DETAIL');
  }
  a.xcyl(X(0.62), X(0.66), yc, zc, R * 1.2, 36); for (let i = 0; i < 24; i++) { const t = (i / 24) * 2 * Math.PI; a.box(X(0.62), yc + R * 1.2 * Math.cos(t) - 14, zc + R * 1.2 * Math.sin(t) - 14, X(0.66), yc + R * 1.2 * Math.cos(t) + 14, zc + R * 1.2 * Math.sin(t) + 14); }   // girth gear
  a.xcyl(X(0.62), X(0.66), Y(0.8), zc - R * 0.7, R * 0.2, 14); a.box(X(0.6), Y(0.78), Z0, X(0.68), Y(0.9), zc - R * 0.9);                         // pinion and its stand
  a.box(X(0.7), Y(0.78), Z0 + H * 0.03, X(0.82), Y(0.94), Z0 + H * 0.28); a.xcyl(X(0.66), X(0.7), Y(0.8), zc - R * 0.7, R * 0.08, 8);                 // motor and gearbox
  a.box(X(0.0), yc - R * 0.9, zc - R * 0.8, X(0.06), yc + R * 0.9, zc + R * 1.0); a.cone(X(0.02), yc, zc + R * 1.0, zc + R * 1.5, R * 0.4, R * 0.25, 14);                // feed hood and chute
  a.box(X(0.94), yc - R * 1.0, Z0 + H * 0.02, X(1.0), yc + R * 1.0, zc + R * 0.95);                                                               // firing hood on its rails
  a.xcyl(X(0.97), X(1.0), yc, zc, R * 0.3, 14);
  a.box(X(0.92), yc - R * 1.2, Z0, X(1.0), yc + R * 1.2, Z0 + H * 0.04);
  for (let i = 0; i < 12; i++) a.xcyl(X(0.06) + i * W * 0.08, X(0.06) + i * W * 0.08 + 14, yc, zc, R * 1.02, 24);                              // shell weld seams
  a.rect(X(0.05), yc - R, X(0.95), yc + R, 'EQUIP-DETAIL'); a.rect(X(0.7), Y(0.78), X(0.82), Y(0.94), 'EQUIP-DETAIL');
  a.log('Added the long steel shell with weld seams, three riding rings on piers with roller pairs, the girth gear with pinion, motor and gearbox, the feed hood and the firing hood on rails (plan and 3D).');
}
function trommel(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const R = Math.min(H * 0.27, D * 0.3), yc = Y(0.5), zc = Z0 + H * 0.5;
  a.tube([[X(0.12), yc, zc + R * 0.06], [X(0.88), yc, zc - R * 0.06]], [R, R], 24);
  for (let i = 0; i < 12; i++) { const t = (i / 12) * 2 * Math.PI; beam(a, [X(0.12), yc + (R + 8) * Math.cos(t), zc + R * 0.06 + (R + 8) * Math.sin(t)], [X(0.88), yc + (R + 8) * Math.cos(t), zc - R * 0.06 + (R + 8) * Math.sin(t)], R * 0.025, 5); }
  for (const f of [0.14, 0.3, 0.46, 0.62, 0.78, 0.86]) { const z = zc + R * 0.06 - R * 0.12 * ((f - 0.12) / 0.76); a.xcyl(X(f) - 14, X(f) + 14, yc, z, R + 14, 24); }
  for (const f of [0.28, 0.7]) for (const s of [-1, 1]) a.xcyl(X(f) - 25, X(f) + 25, yc + s * R * 0.72, zc - R * 0.75, R * 0.14, 12);
  for (const f of [0.28, 0.7]) for (const s of [-1, 1]) { a.box(X(f) - 12, yc + s * R * 0.72 - 40, Z0 + H * 0.2, X(f) + 12, yc + s * R * 0.72 + 40, zc - R * 0.85); }
  for (const x of [X(0.06), X(0.94)]) for (const s of [-1, 1]) a.box(x - 20, yc + s * R * 1.2 - 20, Z0, x + 20, yc + s * R * 1.2 + 20, zc + R * 0.5);          // frame legs
  for (const f of [0.1, 0.5, 0.9]) a.box(X(0.06), yc - R * 1.3, Z0 + H * 0.15, X(0.94), yc - R * 1.2, Z0 + H * 0.19);
  a.box(X(0.06), yc + R * 1.2, Z0 + H * 0.15, X(0.94), yc + R * 1.3, Z0 + H * 0.19);
  profY(a, [[X(0.14), zc - R * 0.9], [X(0.86), zc - R * 0.95], [X(0.7), Z0 + H * 0.22], [X(0.3), Z0 + H * 0.22]], yc - R * 0.95, yc + R * 0.95);      // undersize hopper
  a.box(X(0.0), yc - R * 0.6, zc + R * 0.5, X(0.14), yc + R * 0.6, zc + R * 1.3); a.box(X(0.0), yc - R * 0.7, zc + R * 1.3, X(0.18), yc + R * 0.7, zc + R * 1.45);        // feed hopper
  a.box(X(0.88), yc - R * 0.6, zc - R * 0.8, X(1.0), yc + R * 0.6, zc - R * 0.1); a.box(X(0.88), yc - R * 0.6, zc - R * 0.1, X(0.96), yc + R * 0.6, zc + R * 0.7);
  a.box(X(0.4), Y(0.88), Z0 + H * 0.15, X(0.55), Y(0.97), Z0 + H * 0.4); a.box(X(0.36), Y(0.9), Z0 + H * 0.4, X(0.58), Y(0.95), Z0 + H * 0.45);      // drive motor and chain guard
  a.rect(X(0.12), yc - R, X(0.88), yc + R, 'EQUIP-DETAIL'); a.line(X(0.12), yc, X(0.88), yc, 'EQUIP-DETAIL');
  a.log('Added the sloping screen drum with longitudinal bars and rings, riding rollers on stands, the frame and legs, the feed hopper, the undersize hopper, the discharge chute and the drive motor with chain guard (plan and 3D).');
}
function slurryPump(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const zc = Z0 + H * 0.36, pr = Math.min(W * 0.38, H * 0.3);
  a.box(X(0.0), Y(0.0), Z0, X(1.0), Y(1.0), Z0 + H * 0.06); for (const x of [X(0.1), X(0.9)]) a.box(x - 25, Y(0.0), Z0 + H * 0.06, x + 25, Y(1.0), Z0 + H * 0.1);
  a.box(X(0.08), Y(0.04), Z0 + H * 0.1, X(0.92), Y(0.96), Z0 + H * 0.14);
  // electric motor at the back: finned body, rear fan cowl, terminal box, feet
  a.ycyl(Y(0.62), Y(0.98), cx, zc, pr * 0.8, 24); for (let i = 0; i < 10; i++) a.ycyl(Y(0.64) + i * D * 0.033, Y(0.64) + i * D * 0.033 + 14, cx, zc, pr * 0.86, 24);
  a.ycyl(Y(0.96), Y(0.995), cx, zc, pr * 0.7, 20); a.box(cx - pr * 0.35, Y(0.7), zc + pr * 0.75, cx + pr * 0.35, Y(0.82), zc + pr * 1.05);
  for (const s of [-1, 1]) a.box(cx + s * pr * 0.65 - 30, Y(0.65), Z0 + H * 0.14, cx + s * pr * 0.65 + 30, Y(0.95), zc - pr * 0.55);
  a.ycyl(Y(0.48), Y(0.62), cx, zc, pr * 0.14, 12); a.box(cx - pr * 0.5, Y(0.46), zc - pr * 0.45, cx + pr * 0.5, Y(0.64), zc + pr * 0.45);    // coupling guard
  // bearing pedestal and volute casing
  a.box(cx - pr * 0.5, Y(0.32), Z0 + H * 0.14, cx + pr * 0.5, Y(0.46), zc + pr * 0.3); a.ycyl(Y(0.3), Y(0.46), cx, zc, pr * 0.3, 16);
  a.ycyl(Y(0.14), Y(0.3), cx, zc, pr * 0.95, 28); a.ycyl(Y(0.12), Y(0.14), cx, zc, pr * 0.7, 28);
  for (let i = 0; i < 8; i++) { const t = (i / 8) * 2 * Math.PI; a.ycyl(Y(0.115), Y(0.14), cx + pr * 0.85 * Math.cos(t), zc + pr * 0.85 * Math.sin(t), pr * 0.05, 8); }
  const dr = pr * 0.34;
  a.cyl(cx + pr * 0.5, Y(0.22), zc, Z0 + H * 0.88, dr, 16); a.cyl(cx + pr * 0.5, Y(0.22), Z0 + H * 0.88, Z0 + H * 0.92, dr * 1.4, 16);
  a.ycyl(Y(0.0), Y(0.12), cx, zc, dr * 1.1, 16); a.ycyl(Y(0.0), Y(0.025), cx, zc, dr * 1.55, 16);
  a.cyl(cx - pr * 0.5, Y(0.22), Z0 + H * 0.14, zc - pr * 0.5, pr * 0.1, 8);                                   // gland water line
  a.circ(cx, Y(0.22), pr * 0.95, 'EQUIP-DETAIL'); a.rect(cx - pr * 0.8, Y(0.62), cx + pr * 0.8, Y(0.98), 'EQUIP-DETAIL');
  a.log('Added the baseplate with runners, the finned electric motor with fan cowl and terminal box, the coupling guard, the bearing pedestal, the volute casing with bolted cover and the flanged suction and raised discharge pipes (plan and 3D).');
}
function transferChute(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const x0 = X(0.14), x1 = X(0.86), t = 18;
  for (const x of [x0, x1 - t]) profX(a, [[Y(0.4), Z(0.58)], [Y(0.9), Z(0.58)], [Y(0.9), Z(0.96)], [Y(0.4), Z(0.96)]], x, x + t);                       // hood side walls
  for (const x of [x0, x1 - t]) profX(a, [[Y(0.42), Z(0.3)], [Y(0.7), Z(0.3)], [Y(0.9), Z(0.58)], [Y(0.4), Z(0.58)]], x, x + t);                       // funnel walls
  a.box(x0, Y(0.4), Z(0.94), x1, Y(0.9), Z(0.98)); a.box(x0, Y(0.9), Z(0.58), x1, Y(0.93), Z(0.98));                                                // roof and back wall
  profX(a, [[Y(0.4), Z(0.58)], [Y(0.42), Z(0.3)], [Y(0.46), Z(0.3)], [Y(0.43), Z(0.58)]], x0, x1);                                                   // sloping front plate
  a.frame(x0 + 60, Z(0.64), x1 - 60, Z(0.9), Y(0.4) - 8, Y(0.4), 28); a.box(x0 + 60, Y(0.4) - 4, Z(0.64), x1 - 60, Y(0.4), Z(0.9)); for (const x of [x0 + 90, x1 - 90]) a.cyl(x, Y(0.4) - 14, Z(0.66), Z(0.88), 12, 8);
  a.box(x0 - 14, Y(0.4), Z(0.28), x1 + 14, Y(0.7), Z(0.3));                                                                                         // skirt rubber
  for (const x of [x0 + 20, x1 - 20]) a.box(x - 25, Y(0.42), Z(0.12), x + 25, Y(0.7), Z(0.3));
  // receiving belt stub below and incoming belt stub behind
  for (const x of [x0 - 30, x1 - 10]) { a.box(x, Y(0.0), Z(0.08), x + 40, Y(0.78), Z(0.13)); }
  a.box(x0, Y(0.0), Z(0.12), x1, Y(0.78), Z(0.14));
  for (let f = 0.04; f < 0.78; f += 0.07) a.xcyl(x0 - 20, x1 + 20, Y(f), Z(0.16), 28, 10);
  for (const x of [x0 - 30, x1 - 10]) a.box(x, Y(0.9), Z(0.55), x + 40, Y(1.0), Z(0.6));
  a.box(x0, Y(0.9), Z(0.57), x1, Y(1.0), Z(0.58)); for (let f = 0.92; f < 1.0; f += 0.04) a.xcyl(x0 - 20, x1 + 20, Y(f), Z(0.6), 26, 10);
  for (const x of [x0 - 20, x1 + 20]) for (const f of [0.55, 0.96]) a.cyl(x, Y(f), Z0, Z(0.56), 22, 8);                                              // support columns
  for (const f of [0.55, 0.96]) a.box(x0 - 30, Y(f) - 10, Z(0.4), x1 + 30, Y(f) + 10, Z(0.44));
  a.xcyl(x0 - 20, x1 + 20, Y(0.8), Z(0.8), 60, 14);                                                                                                   // head pulley seen at the hood ends
  a.rect(x0, Y(0.0), x1, Y(0.78), 'EQUIP-DETAIL'); a.rect(x0, Y(0.4), x1, Y(0.9), 'EQUIP-DETAIL'); a.line(cx, Y(0.0), cx, Y(1.0), 'EQUIP-DETAIL');
  a.log('Added the head chute hood with side walls, roof and funnel, the inspection door with latches, skirt rubber, the receiving belt stub with idlers, the incoming belt stub with head pulley and the support columns (plan and 3D).');
}
function mobileCrusher(a, v) {
  const { X0, X1, Z0, W, D, H, cx } = a, { Y, X, Z } = fr(a);
  a.outline(); const th = H * 0.16;
  crawler(a, X(0.0), X(0.18), Y(0.05), Y(0.95), th); crawler(a, X(0.82), X(1.0), Y(0.05), Y(0.95), th);
  a.box(X(0.12), Y(0.1), Z0 + th, X(0.88), Y(0.95), Z0 + th + H * 0.08);
  a.box(X(0.2), Y(0.45), Z0 + th + H * 0.08, X(0.8), Y(0.72), Z0 + H * 0.66);                                        // jaw body
  for (const x of [X(0.17), X(0.83)]) a.xcyl(x - 50, x + 50, Y(0.6), Z0 + H * 0.5, H * 0.13, 22);                         // flywheels
  a.xcyl(X(0.17), X(0.83), Y(0.6), Z0 + H * 0.5, H * 0.03, 12);
  for (const s of [-1, 1]) profX(a, [[Y(0.7), Z0 + H * 0.66], [Y(1.0), Z0 + H * 0.66], [Y(1.0), Z0 + H * 0.92], [Y(0.7), Z0 + H * 0.78]], s < 0 ? X(0.08) : X(0.92) - 30, s < 0 ? X(0.08) + 30 : X(0.92)); // hopper sides
  a.box(X(0.08), Y(1.0) - 30, Z0 + H * 0.66, X(0.92), Y(1.0), Z0 + H * 0.92); a.box(X(0.08), Y(0.7), Z0 + H * 0.66, X(0.92), Y(0.73), Z0 + H * 0.78);
  profX(a, [[Y(0.45), Z0 + th + H * 0.12], [Y(0.0), Z0 + H * 0.62], [Y(0.0), Z0 + H * 0.69], [Y(0.45), Z0 + th + H * 0.19]], cx - W * 0.16, cx + W * 0.16);       // discharge conveyor
  for (const s of [-1, 1]) profX(a, [[Y(0.45), Z0 + th + H * 0.19], [Y(0.0), Z0 + H * 0.69], [Y(0.0), Z0 + H * 0.76], [Y(0.45), Z0 + th + H * 0.26]], s < 0 ? cx - W * 0.17 : cx + W * 0.15, s < 0 ? cx - W * 0.15 : cx + W * 0.17);
  a.xcyl(cx - W * 0.17, cx + W * 0.17, Y(0.0), Z0 + H * 0.66, H * 0.045, 14);
  a.box(X(0.2), Y(0.1), Z0 + th + H * 0.08, X(0.5), Y(0.4), Z0 + H * 0.5); for (let i = 0; i < 6; i++) a.box(X(0.2), Y(0.1) + 0, Z0 + th + H * 0.12 + i * H * 0.05, X(0.5), Y(0.1) - 6, Z0 + th + H * 0.14 + i * H * 0.05);   // engine pack and cooler
  a.cyl(X(0.45), Y(0.25), Z0 + H * 0.5, Z0 + H * 0.8, W * 0.012, 8);
  a.box(X(0.55), Y(0.12), Z0 + th + H * 0.08, X(0.8), Y(0.4), Z0 + H * 0.44);                                       // electrical and control cabinet
  beam(a, [X(0.9), Y(0.95), Z0 + H * 0.66], [X(0.9), Y(0.78), Z0 + H * 0.66], 14, 5);
  a.rect(X(0.08), Y(0.7), X(0.92), Y(1.0), 'EQUIP-DETAIL'); a.rect(X(0.2), Y(0.45), X(0.8), Y(0.72), 'EQUIP-DETAIL'); a.rect(cx - W * 0.16, Y(0.0), cx + W * 0.16, Y(0.45), 'EQUIP-DETAIL');
  a.log('Added the two crawlers and chassis, the jaw body with flywheels, the flared feed hopper, the sloping discharge conveyor with its side walls and head pulley, the engine pack with cooler and the control cabinet (plan and 3D).');
}
function spiral(a, v) {
  const { X0, X1, Z0, W, D, H, cx, cy } = a; a.outline();
  const nc = v.cols, cw = W / nc, R = Math.min(cw, D) * 0.4;
  for (let c = 0; c < nc; c++) {
    const x = X0 + cw * (c + 0.5), y = cy;
    a.cyl(x, y, Z0 + H * 0.1, Z0 + H * 0.92, R * 0.2, 14);                                                               // center column
    helix(a, x, y, Z0 + H * 0.14, Z0 + H * 0.88, R * 0.82, v.turns, R * 0.15, 0, 6);
    helix(a, x, y, Z0 + H * 0.12, Z0 + H * 0.86, R * 0.45, v.turns, R * 0.1, 0, 6);
    if (v.start === 2) { helix(a, x, y, Z0 + H * 0.14, Z0 + H * 0.88, R * 0.82, v.turns, R * 0.15, Math.PI, 6); helix(a, x, y, Z0 + H * 0.12, Z0 + H * 0.86, R * 0.45, v.turns, R * 0.1, Math.PI, 6); }
    a.box(x - R * 0.55, y - R * 0.55, Z0 + H * 0.92, x + R * 0.55, y + R * 0.55, Z0 + H * 0.97);                       // feed box at the top
    a.cone(x, y, Z0 + H * 0.06, Z0 + H * 0.1, R * 0.55, R * 0.25, 14);                                                  // product collector
    a.circ(x, y, R, 'EQUIP-DETAIL'); a.circ(x, y, R * 0.2, 'EQUIP-DETAIL');
  }
  a.box(X0, cy - D * 0.4, Z0 + H * 0.0, X1, cy + D * 0.4, Z0 + H * 0.05);                                               // launder and base frame
  for (const x of [X0 + 20, X1 - 20]) for (const s of [-1, 1]) a.cyl(x, cy + s * D * 0.38, Z0 + H * 0.05, Z0 + H * 0.97, 18, 8);
  beam(a, [X0 + 20, cy - D * 0.38, Z0 + H * 0.97], [X1 - 20, cy - D * 0.38, Z0 + H * 0.97], 14, 6); beam(a, [X0 + 20, cy + D * 0.38, Z0 + H * 0.97], [X1 - 20, cy + D * 0.38, Z0 + H * 0.97], 14, 6);
  for (let c = 0; c < nc; c++) beam(a, [X0 + cw * (c + 0.5), cy - D * 0.38, Z0 + H * 0.97], [X0 + cw * (c + 0.5), cy, Z0 + H * 0.95], 12, 6);
  a.log('Added the base frame with launder, ' + (nc > 1 ? nc + ' columns' : 'a column') + ' with ' + (v.start === 2 ? 'twin-start' : 'single-start') + ' helical troughs, inner and outer rims, the feed box and the product collector, and the corner posts with top rails (plan and 3D).');
}
const PROCESSING = [
  fam({ cat: 'mining/processing', title: 'Generic plate and frame filter press',
    desc: (v) => `Plate and frame filter press with ${v.n} chambers: fixed and moving heads on legs, ${v.n} plates hung on two side bars, a hydraulic closing cylinder, feed port, drip tray and a power unit.`,
    vs: [[20, 100, 56, 70], [30, 130, 56, 70], [45, 170, 72, 90], [60, 215, 84, 100]].map(([n, w, d, h]) => [`${n} chambers, filter plant`, w, d, h, 0, { n }]),
    build: filterPress }),
  fam({ cat: 'mining/processing', title: 'Generic rotary kiln',
    desc: (v) => `Rotary kiln ${v.dia} ft across and ${v.len} ft long: a steel shell with weld seams, three riding rings on piers with roller pairs, a girth gear with pinion, motor and gearbox, a feed hood and a firing hood on rails.`,
    vs: [[8, 60, 720, 170, 130], [10, 100, 1220, 200, 160], [12, 140, 1700, 230, 190]].map(([dia, len, w, d, h]) => [`${dia} ft by ${len} ft, calcining`, w, d, h, 0, { dia, len }]),
    build: kiln }),
  fam({ cat: 'mining/processing', title: 'Generic rotary trommel screen',
    desc: (v) => `Rotary trommel screen, ${v.dia} ft by ${v.len} ft: a sloping drum with longitudinal bars and rings on riding rollers, a frame with legs, a feed hopper, an undersize hopper, a discharge chute and a drive motor with chain guard.`,
    vs: [[4, 10, 160, 80, 90], [5, 14, 220, 100, 110], [6, 20, 300, 120, 130], [8, 28, 400, 150, 165]].map(([dia, len, w, d, h]) => [`${dia} ft by ${len} ft, screening plant`, w, d, h, 0, { dia, len }]),
    build: trommel }),
  fam({ cat: 'mining/processing', title: 'Generic slurry pump set',
    desc: (v) => `Horizontal slurry pump set, ${v.dis} in discharge: baseplate on runners, a finned electric motor with fan cowl and terminal box, a coupling guard, a bearing pedestal, a volute casing with bolted cover and flanged suction and raised discharge pipes.`,
    vs: [[4, 30, 70, 40], [6, 40, 90, 52], [8, 52, 120, 68], [12, 72, 160, 95]].map(([dis, w, d, h]) => [`${dis} in discharge, motor drive`, w, d, h, 0, { dis }]),
    build: slurryPump }),
  fam({ cat: 'mining/processing', title: 'Generic conveyor transfer chute',
    desc: (v) => `Transfer chute for a ${v.bw} in belt: a hood with side walls, roof and funnel, an inspection door with latches, skirt rubber, a receiving belt stub with idlers, an incoming belt stub with head pulley and support columns.`,
    vs: [[36, 76, 150, 120], [48, 92, 180, 140], [72, 120, 230, 170]].map(([bw, w, d, h]) => [`${bw} in belt, transfer tower`, w, d, h, 0, { bw }]),
    build: transferChute }),
  fam({ cat: 'mining/processing', title: 'Generic tracked mobile crushing plant',
    desc: (v) => `Tracked mobile jaw crushing plant, ${v.tph} t/h class: two crawlers and chassis, a jaw body with flywheels, a flared feed hopper, a sloping discharge conveyor, an engine pack with cooler and a control cabinet.`,
    vs: [[150, 110, 330, 120], [350, 140, 420, 150], [600, 170, 520, 180]].map(([tph, w, d, h]) => [`${tph} t/h class, pit face`, w, d, h, 0, { tph }]),
    build: mobileCrusher }),
  fam({ cat: 'mining/processing', title: 'Generic spiral concentrator',
    desc: (v) => `Spiral concentrator: ${v.cols > 1 ? v.cols + ' columns' : 'one column'} with ${v.start === 2 ? 'twin-start' : 'single-start'} helical troughs of ${v.turns} turns, inner and outer rims, a feed box and a product collector, on a launder base with corner posts and top rails.`,
    vs: [[1, 1, 5, 40, 40, 100], [1, 2, 7, 40, 40, 140], [4, 1, 5, 150, 44, 110]].map(([cols, start, turns, w, d, h]) => [`${cols > 1 ? 'bank of ' + cols : start === 2 ? 'twin-start' : 'single'}, ${turns} turns, gravity circuit`, w, d, h, 0, { cols, start, turns }]),
    build: spiral }),
];

// ---------------------------------------------------------------- SUPPORT ----------------------------------------------------------
function radioMast(a, v) {
  const { Z0, W, D, H, cx, cy } = a; a.outline();
  const Rb = Math.min(W, D) * 0.46, Rt = Rb * 0.36, zt = Z0 + H * 0.9, n = v.panels;
  const leg = (i, z) => { const t = Math.PI / 2 + (i / 3) * 2 * Math.PI, f = (z - Z0 - 60) / (zt - Z0 - 60), R = Rb + (Rt - Rb) * Math.max(0, Math.min(1, f)); return [cx + R * Math.cos(t), cy + R * Math.sin(t), z]; };
  const lv = (k) => Z0 + 60 + ((zt - Z0 - 60) / n) * k;
  for (let i = 0; i < 3; i++) { beam(a, leg(i, lv(0)), leg(i, lv(n)), H * 0.004 + 14, 8); const p = leg(i, Z0); a.box(p[0] - 90, p[1] - 90, Z0, p[0] + 90, p[1] + 90, Z0 + 60); }
  for (let k = 0; k <= n; k++) for (let i = 0; i < 3; i++) { beam(a, leg(i, lv(k)), leg((i + 1) % 3, lv(k)), 11, 5); if (k < n) { const up = k % 2 ? 1 : 0; beam(a, leg(i, lv(k)), leg((i + 1) % 3, lv(k + 1)), 8, 4); beam(a, leg((i + 1) % 3, lv(k)), leg(i, lv(k + 1)), 8, 4); } }
  ladder(a, cx - 150, cy + Rb * 0.5 + 20, Z0 + 200, zt - 400, 300, 9);
  const pz = zt - 300; for (let i = 0; i < 3; i++) { const p = leg(i, pz), q = leg((i + 1) % 3, pz); beam(a, [p[0], p[1], pz + 900], [q[0], q[1], pz + 900], 10, 5); a.cyl(p[0], p[1], pz, pz + 900, 9, 5); }
  a.ell(cx, cy, pz + 4, Rt * 1.5, Rt * 1.5, 14, 14, 3);
  a.cyl(cx, cy, zt, Z0 + H, Rt * 0.18, 10);                                                       // top mast
  for (let i = 0; i < 3; i++) { const t = Math.PI / 2 + (i / 3) * 2 * Math.PI + 0.5; a.box(cx + Rt * 1.3 * Math.cos(t) - 150, cy + Rt * 1.3 * Math.sin(t) - 20, pz + 120, cx + Rt * 1.3 * Math.cos(t) + 150, cy + Rt * 1.3 * Math.sin(t) + 20, pz + 900); }   // panel antennas
  a.cyl(cx, cy, Z0 + H - 600, Z0 + H, 14, 8); a.box(cx - 60, cy - 60, Z0 + H - 120, cx + 60, cy + 60, Z0 + H - 100);
  a.circ(cx, cy, Rb, 'EQUIP-DETAIL'); for (let i = 0; i < 3; i++) { const p = leg(i, Z0), q = leg((i + 1) % 3, Z0); a.line(p[0], p[1], q[0], q[1], 'EQUIP-DETAIL'); }
  a.log('Added the three tapering legs on footings, ' + n + ' braced panels with ring beams and crossed diagonals, a ladder, a work platform with rail, a top mast with panel antennas and a beacon plate (plan and 3D).');
}
function boomGate(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx, cy } = a; a.outline();
  const hw = 420, hz = Z0 + H * 0.62;
  a.box(X0, YF, Z0, X0 + hw + 120, 0, Z0 + 30);                                                    // base plate
  a.box(X0 + 60, YF + 60, Z0 + 30, X0 + hw, -60, hz + 160); a.box(X0 + 40, YF + 40, hz + 160, X0 + hw + 20, -40, hz + 200);        // housing and cap
  a.box(X0 + 100, YF + 40, Z0 + 150, X0 + hw - 40, YF + 60, hz - 60); a.cyl(X0 + hw - 100, YF + 36, Z0 + 600, Z0 + 700, 10, 6);   // service door and lock
  a.cyl(X0 + 240, cy, hz + 200, hz + 330, 40, 10); a.ell(X0 + 240, cy, hz + 360, 90, 90, 70, 12, 6);                                  // warning lamp
  a.xcyl(X0 + hw, X0 + hw + 90, cy, hz, 70, 14);                                                                                       // arm pivot hub
  const ax0 = X0 + hw + 90, ax1 = X1 - 220, ah = 90, n = Math.max(4, Math.round((ax1 - ax0) / 450));
  for (let i = 0; i < n; i++) { const x0 = ax0 + ((ax1 - ax0) / n) * i, x1 = ax0 + ((ax1 - ax0) / n) * (i + 1); a.box(x0, cy - 40, hz - ah / 2, x1, cy + 40, hz + ah / 2); a.box(x0 + 4, cy - 44, hz - ah / 2 + 6, x1 - 4, cy - 40, hz + ah / 2 - 6); }
  a.box(ax1 - 60, cy - 60, hz - 60, ax1, cy + 60, hz + 60); a.ell(ax1 - 20, cy, hz + 70, 40, 40, 40, 10, 5);                           // tip light
  a.box(X0 + hw + 100, cy - 60, hz - 200, X0 + hw + 260, cy + 60, hz - 60);                                                           // counterweight
  if (v.skirt) for (let x = ax0 + 60; x < ax1 - 60; x += 130) a.box(x, cy - 3, hz - ah / 2 - 520, x + 40, cy + 3, hz - ah / 2);        // skirt droppers
  a.box(X1 - 160, cy - 60, Z0 + 30, X1 - 100, cy + 60, hz - 60); a.box(X1 - 220, cy - 80, hz - 60, X1 - 40, cy + 80, hz - 20);         // arm rest post and cradle
  a.box(X1 - 220, cy - 80, hz - 60, X1 - 200, cy + 80, hz + 60); a.box(X1 - 60, cy - 80, hz - 60, X1 - 40, cy + 80, hz + 60);
  a.box(X1 - 260, cy - 80, Z0, X1 - 20, cy + 80, Z0 + 30);
  a.rect(X0 + 60, YF + 60, X0 + hw, -60, 'EQUIP-DETAIL'); a.line(ax0, cy, ax1, cy, 'EQUIP-DETAIL'); a.rect(X1 - 220, cy - 80, X1 - 40, cy + 80, 'EQUIP-DETAIL');
  a.log('Added the base plate, the drive housing with service door, cap and warning lamp, the pivot hub, the striped arm' + (v.skirt ? ' with hanging skirt droppers' : '') + ', a tip light, a counterweight and the arm rest post with cradle (plan and 3D).');
}
/** a wall along u (horizontal), thickness in v; windows = [[u0,u1],...] cut between sill and head */
function winWall(a, sw, u0, u1, v0, v1, z0, z1, wins, sill = 900, head = 2150) {
  const b = (p0, q0, zz0, p1, q1, zz1) => sw ? a.box(q0, p0, zz0, q1, p1, zz1) : a.box(p0, q0, zz0, p1, q1, zz1);
  const sorted = [...wins].sort((p, q) => p[0] - q[0]); let u = u0;
  b(u0, v0, z0, u1, v1, z0 + sill); b(u0, v0, z0 + head, u1, v1, z1);
  for (const [w0, w1] of sorted) { b(u, v0, z0 + sill, w0, v1, z0 + head); u = w1; const vm = (v0 + v1) / 2; b(w0, vm - 4, z0 + sill, w1, vm + 4, z0 + head); b(w0, v0 - 8, z0 + sill - 20, w1, v0, z0 + sill); b(w0, v0 - 4, z0 + sill, w0 + 40, v1 + 4, z0 + head); b(w1 - 40, v0 - 4, z0 + sill, w1, v1 + 4, z0 + head); b((w0 + w1) / 2 - 15, v0 - 4, z0 + sill, (w0 + w1) / 2 + 15, v1 + 4, z0 + head); }
  b(u, v0, z0 + sill, u1, v1, z0 + head);
}
function gatehouse(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx } = a; a.outline();
  const bd = v.bd * IN, y1 = -(D - bd) * 0 - (a.D - bd), by0 = YF + (a.D - bd) * 0 + 0;      // building at the back, canopy toward the front
  const yb0 = -bd + 130, yb1 = -30, t = 90, fh = 150, rz = Z0 + H - 520;
  a.box(X0 + 60, yb0 - 40, Z0, X1 - 60, yb1, Z0 + fh);                                         // floor plinth
  const z0 = Z0 + fh, z1 = rz;
  const wn = v.wins, ww = (W - 400) / wn;
  const frontWins = Array.from({ length: wn }, (_, i) => [X0 + 200 + ww * i + 120, X0 + 200 + ww * (i + 1) - 120]);
  winWall(a, false, X0 + 60, X1 - 60, yb0, yb0 + t, z0, z1, frontWins);
  winWall(a, false, X0 + 60, X1 - 60, yb1 - t, yb1, z0, z1, [[cx - 300, cx + 300]]);
  winWall(a, true, yb0, yb1, X0 + 60, X0 + 60 + t, z0, z1, [[yb0 + bd * 0.25, yb1 - bd * 0.25]]);
  // door wall on the right with an opening and a leaf
  const dz = 2050, d0 = yb0 + bd * 0.2, d1 = d0 + 900;
  a.box(X1 - 60 - t, yb0, z0, X1 - 60, d0, z1); a.box(X1 - 60 - t, d1, z0, X1 - 60, yb1, z1); a.box(X1 - 60 - t, d0, z0 + dz, X1 - 60, d1, z1);
  a.box(X1 - 60 - t * 0.6, d0 + 20, z0, X1 - 60 - t * 0.4, d1 - 20, z0 + dz - 20); a.box(X1 - 60 - t * 0.4, d1 - 200, z0 + 950, X1 - 10, d1 - 150, z0 + 1050);
  a.box(X1 - 60, d0 - 40, Z0, X1, d1 + 40, Z0 + fh * 0.5);
  a.box(X0, yb0 - 80, rz, X1, yb1 + 30, rz + 100); a.box(X0, yb0 - 100, rz + 100, X1, yb0 - 80, rz + 160);   // roof slab and fascia
  a.box(X0 + 300, yb1 - 700, rz + 100, X0 + 900, yb1 - 200, rz + 330); a.cyl(X1 - 300, yb0 + 300, rz + 100, rz + 330, 24, 8); a.ell(X1 - 300, yb0 + 300, rz + 370, 60, 60, 40, 10, 5);   // roof unit and beacon
  if (a.D > bd + 300) { const cf = YF; for (const x of [X0 + 120, X1 - 120]) a.box(x - 40, cf + 100, Z0, x + 40, cf + 180, rz); a.box(X0, cf, rz, X1, yb0 - 80, rz + 100); a.box(X0, cf - 0, rz + 100, X1, cf + 20, rz + 160); a.box(X0 + 60, cf + 20, Z0, X1 - 60, yb0 - 40, Z0 + 20); a.rect(X0, cf, X1, yb0 - 80, 'EQUIP-DETAIL'); }
  a.rect(X0 + 60, yb0, X1 - 60, yb1, 'EQUIP-DETAIL'); a.arc(X1 - 60, d1, 900, 90, 180, 'EQUIP-SWING');
  a.log('Added the floor plinth, four walls with window bands and mullions, the side door with step and handle, the roof slab with fascia, a roof unit and beacon' + (a.D > bd + 300 ? ', and a lane canopy on two posts' : '') + ' (plan and 3D).');
}
function shelter(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx, cy } = a; a.outline();
  const np = v.posts, rz = Z0 + H * 0.82;
  for (let i = 0; i < np; i++) for (const y of [YF + 100, -100]) { const x = X0 + 100 + ((W - 200) / (np - 1)) * i; a.box(x - 90, y - 90, Z0, x + 90, y + 90, Z0 + 12); a.box(x - 60, y - 60, Z0 + 12, x + 60, y + 60, rz); a.circ(x, y, 60, 'EQUIP-DETAIL'); }
  for (const y of [YF + 100, -100]) a.box(X0 + 40, y - 60, rz - 10, X1 - 40, y + 60, rz + 110);                                       // eaves beams
  for (let i = 0; i < np; i++) { const x = X0 + 100 + ((W - 200) / (np - 1)) * i; profY(a, [[x - 50, rz + 100], [x + 50, rz + 100], [x + 30, Z0 + H - 100], [x - 30, Z0 + H - 100]], YF + 40, -40); }
  a.box(X0, YF, Z0 + H - 100, X1, 0, Z0 + H);                                                                                         // roof sheet
  for (let k = 1; k < 5; k++) a.box(X0 + 20, YF + (-YF / 5) * k - 25, rz + 100, X1 - 20, YF + (-YF / 5) * k + 25, Z0 + H - 100);   // purlins
  for (let i = 0; i < np; i++) { const x = X0 + 100 + ((W - 200) / (np - 1)) * i; for (const y of [YF + 100, -100]) beam(a, [x, y, rz - 400], [x + (i < np / 2 ? 350 : -350), y, rz], 18, 6); }   // knee braces
  a.box(X0 + 100, -100 - 60 + 20, Z0 + 450, X1 - 100, -60, Z0 + 500);                                                                   // bench seat against the back
  for (let i = 0; i < np; i++) { const x = X0 + 100 + ((W - 200) / (np - 1)) * i + 400; if (x < X1 - 120) a.box(x - 30, -100 - 50, Z0, x + 30, -80, Z0 + 450); }
  a.box(X0 + 100, -100 - 80, Z0 + 500, X1 - 100, -100 - 60, Z0 + 1100);                                                              // back panel
  a.box(X0 + W * 0.3, YF + 60, Z0 + 1500, X0 + W * 0.3 + 900, YF + 100, Z0 + 2300); a.box(X0 + W * 0.3 + 60, YF + 52, Z0 + 1560, X0 + W * 0.3 + 840, YF + 60, Z0 + 2240);  // sign board
  a.cyl(X0 + W * 0.3 + 100, YF + 80, Z0, Z0 + 1500, 25, 8); a.cyl(X0 + W * 0.3 + 800, YF + 80, Z0, Z0 + 1500, 25, 8);
  a.rect(X0 + 100, -100 - 80, X1 - 100, -60, 'EQUIP-DETAIL');
  a.log('Added ' + np * 2 + ' posts on base plates, eaves beams, trusses and a roof sheet, a bench along the back, a back panel and a free-standing sign board on two posts (plan and 3D).');
}
function steelRack(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx, cy } = a; a.outline();
  const lv = v.levels, nb = v.rods, fx = [YF + 60, YF / 2, -60];
  for (const y of fx) for (const x of [X0 + 50, X1 - 50]) { a.box(x - 40, y - 40, Z0, x + 40, y + 40, Z0 + H); a.box(x - 80, y - 80, Z0, x + 80, y + 80, Z0 + 14); a.circ(x, y, 50, 'EQUIP-DETAIL'); }
  for (let k = 0; k < lv; k++) { const z = Z0 + 140 + (H - 300) / Math.max(1, lv - 1) * k * (lv === 1 ? 0 : 1);
    for (const y of fx) a.box(X0 + 50, y - 40, z - 25, X1 - 50, y + 40, z + 25);
    for (let i = 0; i <= nb; i++) { const x = X0 + 130 + ((W - 260) / nb) * i; a.box(x - 12, YF + 40, z + 25, x + 12, -40, z + 90); }    // separator rails along the rod lengths
    for (let i = 0; i < nb; i++) { const x = X0 + 130 + ((W - 260) / nb) * (i + 0.5); a.ycyl(YF + 50, -50, x, z + 25 + 24, 24, 10); a.ycyl(YF + 50, YF + 160, x, z + 25 + 24, 30, 10); a.ycyl(-160, -50, x, z + 25 + 24, 30, 10); }  // rods with couplings
  }
  for (const x of [X0 + 50, X1 - 50]) beam(a, [x, fx[0], Z0 + 140], [x, fx[2], Z0 + H - 160], 14, 5);
  a.box(X0 + 50, -60 - 40, Z0 + H, X1 - 50, -60 + 40, Z0 + H + 0.01);
  a.line(X0 + 50, fx[0], X1 - 50, fx[0], 'EQUIP-DETAIL'); a.line(X0 + 50, fx[2], X1 - 50, fx[2], 'EQUIP-DETAIL');
  a.log('Added the side frames in three bays on base plates, ' + lv + ' levels of cross rails, separators along the rod lengths and ' + nb * lv + ' drill rods with end couplings, with diagonal braces (plan and 3D).');
}
function tireRack(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx, cy } = a; a.outline();
  const R = (H - 250) / 2 - 15, n = v.n, tw = (D - 300) / n * 0.78, pitch = (D - 300) / n, base = 250, zc = Z0 + base + R;
  for (const s of [-1, 1]) a.box(cx + s * R * 0.55 - 70, YF, Z0, cx + s * R * 0.55 + 70, 0, Z0 + base - 40);       // base rails
  for (const y of [YF + 60, YF / 2, -60]) a.box(X0 + 20, y - 60, Z0, X1 - 20, y + 60, Z0 + 50);
  for (let i = 0; i < n; i++) {
    const y0 = YF + 150 + pitch * i + (pitch - tw) / 2, y1 = y0 + tw;
    a.ycyl(y0, y1, cx, zc, R, 30); a.ycyl(y0 - 18, y1 + 18, cx, zc, R * 0.5, 22);
    for (let r = 0; r < 5; r++) { const yy = y0 + tw * (r + 0.5) / 5; a.ycyl(yy - 6, yy + 6, cx, zc, R + 14, 30); }
    for (let k = 0; k < 10; k++) { const t = (k / 10) * 2 * Math.PI; a.ycyl(y0 - 28, y0 - 18, cx + R * 0.38 * Math.cos(t), zc + R * 0.38 * Math.sin(t), R * 0.03, 6); }
    a.rect(cx - R, y0, cx + R, y1, 'EQUIP-DETAIL');
  }
  for (let i = 0; i <= n; i++) { const y = YF + 150 + pitch * i; a.box(cx - R * 0.6, y - 18, Z0 + base, cx + R * 0.6, y + 18, Z0 + base + R * 0.9); }       // separator plates
  for (const s of [-1, 1]) { a.box(cx + s * R * 1.0 - 40, YF + 20, Z0 + base - 40, cx + s * R * 1.0 + 40, YF + 100, Z0 + base + R * 1.2); a.box(cx + s * R * 1.0 - 40, -100, Z0 + base - 40, cx + s * R * 1.0 + 40, -20, Z0 + base + R * 1.2); }
  beam(a, [cx - R, YF + 60, Z0 + base + R * 1.2], [cx - R, -60, Z0 + base + R * 1.2], 22, 6); beam(a, [cx + R, YF + 60, Z0 + base + R * 1.2], [cx + R, -60, Z0 + base + R * 1.2], 22, 6);
  a.log('Added the base rails on cross members, ' + n + ' large tires standing in separators with rim hubs, tread rings and bolt circles, and the end uprights with top rails (plan and 3D).');
}
function lubeSkid(a, v) {
  const { X0, X1, YF, Z0, W, D, H, cx, cy } = a; a.outline();
  const n = v.n, lip = 200;
  a.box(X0, YF, Z0, X1, 0, Z0 + 60);                                                                                         // bund floor
  a.box(X0, YF, Z0, X1, YF + 40, Z0 + lip); a.box(X0, -40, Z0, X1, 0, Z0 + lip); a.box(X0, YF, Z0, X0 + 40, 0, Z0 + lip); a.box(X1 - 40, YF, Z0, X1, 0, Z0 + lip);
  const tw = (W - 120) / n, tr = Math.min(tw * 0.38, D * 0.22), ty = -D * 0.28, th = H * 0.62;
  for (let i = 0; i < n; i++) { const x = X0 + 60 + tw * (i + 0.5);
    for (const s of [-1, 1]) for (const f of [-1, 1]) a.box(x + s * tr * 0.7 - 30, ty + f * tr * 0.7 - 30, Z0 + 60, x + s * tr * 0.7 + 30, ty + f * tr * 0.7 + 30, Z0 + 300);
    a.cyl(x, ty, Z0 + 300, Z0 + 300 + th, tr, 24); a.ell(x, ty, Z0 + 300 + th, tr, tr, tr * 0.22, 20, 5); a.ell(x, ty, Z0 + 300, tr, tr, tr * 0.18, 20, 4);
    for (const z of [0.3, 0.6]) a.cyl(x, ty, Z0 + 300 + th * z, Z0 + 300 + th * z + 22, tr + 10, 24);
    a.cyl(x, ty, Z0 + 300 + th + tr * 0.2, Z0 + 300 + th + tr * 0.32, tr * 0.18, 10);                                       // fill cap
    a.box(x + tr * 0.9, ty - 20, Z0 + 500, x + tr * 0.9 + 30, ty + 20, Z0 + 300 + th * 0.9); a.ycyl(YF + 50, ty - tr, x, Z0 + 420, 22, 8);   // level gauge and draw line
    a.circ(x, ty, tr, 'EQUIP-DETAIL');
  }
  a.box(X0 + 60, YF + 60, Z0 + 60, X0 + 60 + W * 0.45, YF + 300, Z0 + 1300);                                                 // pump cabinet
  a.box(X0 + 60, YF + 52, Z0 + 700, X0 + 60 + W * 0.45, YF + 60, Z0 + 1300);
  for (let i = 0; i < 3; i++) { const x = X0 + 60 + W * 0.45 + 200 + i * 280; a.ycyl(YF + 70, YF + 200, x, Z0 + 1000, 120, 18); a.ycyl(YF + 60, YF + 70, x, Z0 + 1000, 40, 10); a.box(x - 20, YF + 50, Z0 + 60, x + 20, YF + 200, Z0 + 880); }   // hose reels
  a.box(X1 - 500, -40 - 20, Z0 + lip, X1 - 80, -40, Z0 + lip + 450);                                                           // spill kit box
  a.rect(X0, YF, X1, 0, 'EQUIP-DETAIL'); a.rect(X0 + 60, YF + 60, X0 + 60 + W * 0.45, YF + 300, 'EQUIP-DETAIL');
  a.log('Added the bunded skid with its lip, ' + n + ' upright tanks on legs with domed ends, hoops, fill caps, gauges and draw lines, a pump cabinet, three hose reels and a spill kit box (plan and 3D).');
}
const SUPPORT = [
  fam({ cat: 'mining/support', title: 'Generic mine radio mast',
    desc: (v) => `Self-supporting lattice radio mast, ${v.ft} ft: three tapering legs on footings, ${v.panels} braced panels with ring beams and crossed diagonals, a ladder, a work platform with rail, a top mast with panel antennas and a beacon plate.`,
    vs: [[40, 8, 36], [60, 10, 48], [80, 12, 60], [100, 14, 72]].map(([ft, panels, w]) => [`${ft} ft, site communications`, w, w, ft * 12, 0, { ft, panels }]),
    build: radioMast }),
  fam({ cat: 'mining/support', title: 'Generic mine road boom gate',
    desc: (v) => `Road boom gate with a ${v.arm} ft arm: a base plate, a drive housing with service door, cap and warning lamp, a pivot hub, a striped arm${v.skirt ? ' with hanging skirt droppers' : ''}, a tip light, a counterweight and an arm rest post with cradle.`,
    vs: [[10, 0], [14, 0], [20, 1], [26, 1]].map(([arm, skirt]) => [`${arm} ft arm, haul road checkpoint`, arm * 12 + 28, 20, 64, 0, { arm, skirt }]),
    build: boomGate }),
  fam({ cat: 'mining/support', title: 'Generic mine gatehouse',
    desc: (v) => `Security gatehouse, ${v.label}: a floor plinth, four walls with window bands and mullions, a side door with step, a roof slab with fascia, a roof unit and beacon${v.canopy ? ' and a lane canopy on two posts' : ''}.`,
    vs: [['6 by 6 ft', 0, 72, 72, 108, 6, 1], ['8 by 8 ft with canopy', 1, 96, 160, 114, 8, 2], ['14 by 10 ft with canopy', 1, 168, 200, 120, 10, 3]].map(([label, canopy, w, d, h, bd, wins]) => [`${label}, mine entrance`, w, d, h, 0, { label, canopy, bd: bd * 12, wins }]),
    build: gatehouse }),
  fam({ cat: 'mining/support', title: 'Generic emergency assembly shelter',
    desc: (v) => `Open-sided emergency assembly shelter, ${v.label}: ${v.posts * 2} posts on base plates, eaves beams, trusses and a roof sheet, a bench along the back, a back panel and a free-standing sign board on two posts.`,
    vs: [['12 by 8 ft', 3, 144, 96, 120], ['20 by 10 ft', 4, 240, 120, 126], ['30 by 12 ft', 6, 360, 144, 132]].map(([label, posts, w, d, h]) => [`${label}, surface muster point`, w, d, h, 0, { label, posts }]),
    build: shelter }),
  fam({ cat: 'mining/support', title: 'Generic drill steel storage rack',
    desc: (v) => `Drill steel rack with ${v.levels} levels of ${v.rods} rods: side frames in three bays on base plates, cross rails, separators along the rod lengths, rods with end couplings and diagonal braces.`,
    vs: [[2, 6, 48, 156, 44], [3, 8, 60, 156, 62], [4, 10, 72, 192, 80]].map(([levels, rods, w, d, h]) => [`${levels} levels, ${rods} rods each, drill store`, w, d, h, 0, { levels, rods }]),
    build: steelRack }),
  fam({ cat: 'mining/support', title: 'Generic large tire storage rack',
    desc: (v) => `Storage rack for ${v.n} large haul tires of ${v.dia} in diameter: base rails on cross members, tires standing in separators with rim hubs, tread rings and bolt circles, and end uprights with top rails.`,
    vs: [[60, 4], [100, 3], [140, 3]].map(([dia, n]) => [`${dia} in tires, ${n} positions, tire bay`, dia + 24, n * dia * 0.4 + 24, dia + 14, 0, { dia, n }]),
    build: tireRack }),
  fam({ cat: 'mining/support', title: 'Generic mine lube oil storage skid',
    desc: (v) => `Bunded lube oil storage skid with ${v.n} upright tanks: the bund with its lip, tanks on legs with domed ends, hoops, fill caps, gauges and draw lines, a pump cabinet, three hose reels and a spill kit box.`,
    vs: [[2, 130], [4, 210], [6, 290]].map(([n, w]) => [`${n} tanks, lube bay`, w, 90, 100, 0, { n }]),
    build: lubeSkid }),
];
export default [...SURFACE, ...UNDERGROUND, ...PROCESSING, ...SUPPORT];
