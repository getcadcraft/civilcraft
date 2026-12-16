/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, military: more generic wheeled vehicles, shelters and fences, camp and field gear, depot and airfield support. Plain non-weapon scale shapes; no unit, programme, maker or model. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, FT = 304.8, m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------ helpers
/** extrude a polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** extrude a polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a wheel on a lateral axle at (x, y), radius r, width w, centre height zc, with a hub and optional lugs */
function whl(a, x, y, r, w, zc, lugs = 0) {
  a.xcyl(x - w / 2, x + w / 2, y, zc, r, 18); a.xcyl(x - w / 2 - 6, x + w / 2 + 6, y, zc, r * 0.4, 10); a.xcyl(x - w / 2 + 4, x + w / 2 - 4, y, zc, r * 0.7, 12);
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
  for (let i = 0; i < lugs; i++) { const g = (i / lugs) * PI * 2; a.box(x - w / 2, y + m.cos(g) * r * 0.98 - r * 0.06, zc + m.sin(g) * r * 0.98 - r * 0.06, x + w / 2, y + m.cos(g) * r * 0.98 + r * 0.06, zc + m.sin(g) * r * 0.98 + r * 0.06); }
}
/** wheel pairs (left and right) at each y, dual rear wheels optional */
function wheelsAt(a, ys, r, ww, dual = []) {
  const xo = a.W / 2 - ww / 2 - 6;
  ys.forEach((y, i) => { for (const s of [-1, 1]) { whl(a, a.cx + s * xo, y, r, ww, a.Z0 + r, 10); if (dual[i]) whl(a, a.cx + s * (xo - ww - 20), y, r, ww, a.Z0 + r, 10); } a.xcyl(a.cx - xo, a.cx + xo, y, a.Z0 + r, r * 0.14, 8); });
}
/** a frame ladder under a body: two rails and cross members */
function frameRails(a, y0, y1, z, hw, t = 70, h = 160) { for (const s of [-1, 1]) a.box(a.cx + s * hw - t / 2, y0, z, a.cx + s * hw + t / 2, y1, z + h); for (let i = 0; i < 6; i++) { const y = y0 + ((y1 - y0) * i) / 5; a.box(a.cx - hw, y - 25, z + h * 0.2, a.cx + hw, y + 25, z + h * 0.8); } }
/** a windscreen frame with posts, seen from the front, at y (opening z0..z1 between x0..x1) */
function glazing(a, x0, x1, y, z0, z1, t = 24, d = 30) { a.frame(x0, z0, x1, z1, y, y + d, t); a.box(x0 + t, y + d * 0.35, z0 + t, x1 - t, y + d * 0.55, z1 - t); }
/** headlamp pair, grille slats and bumper at the vehicle front */
function frontEnd(a, y, zb, zt, hw, lamp = 70) {
  a.box(a.cx - hw, y, zb - 70, a.cx + hw, y + 90, zb + 30);
  for (let i = 0; i < 5; i++) a.box(a.cx - hw * 0.55, y + 12, zb + 70 + i * ((zt - zb - 110) / 5), a.cx + hw * 0.55, y + 44, zb + 70 + i * ((zt - zb - 110) / 5) + (zt - zb - 110) / 8);
  for (const s of [-1, 1]) { a.ycyl(y + 4, y + 50, a.cx + s * hw * 0.78, zt - lamp * 1.2, lamp, 12); a.ycyl(y + 2, y + 20, a.cx + s * hw * 0.78, zb + 40, lamp * 0.45, 8); }
}
/** a post-and-rail from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3) {
  a.tube([[x0, y0, z1], [x1, y1, z1]], [t, t], 6);
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
function braceXZ(a, x0, x1, y, z0, z1, t = 10) { a.tube([[x0, y, z0], [x1, y, z1]], [t, t], 4); a.tube([[x1, y, z0], [x0, y, z1]], [t, t], 4); }
function braceYZ(a, x, y0, y1, z0, z1, t = 10) { a.tube([[x, y0, z0], [x, y1, z1]], [t, t], 4); a.tube([[x, y1, z0], [x, y0, z1]], [t, t], 4); }
/** canvas cover with bows over a bed: y0..y1, x half width hw, from z0 to z1 */
function canvasCover(a, y0, y1, hw, z0, z1, bows = 4) {
  const poly = [[a.cx - hw, z0], [a.cx + hw, z0], [a.cx + hw, z1 - (z1 - z0) * 0.3], [a.cx + hw * 0.62, z1 - (z1 - z0) * 0.07], [a.cx, z1], [a.cx - hw * 0.62, z1 - (z1 - z0) * 0.07], [a.cx - hw, z1 - (z1 - z0) * 0.3]];
  prismY(a, poly, y0, y1);
  for (let i = 0; i <= bows; i++) { const y = y0 + ((y1 - y0) * i) / bows; prismY(a, poly.map(([x, z]) => [a.cx + (x - a.cx) * 1.012, z + (z > z0 ? (z - z0) * 0.012 : 0)]), y - 9, y + 9); }
  a.rect(a.cx - hw, y0, a.cx + hw, y1, 'EQUIP-DETAIL'); a.line(a.cx, y0, a.cx, y1, 'EQUIP-DETAIL');
}
/** a lifting eye / ring */
function eye(a, x, y, z, r = 30) { a.xcyl(x - 8, x + 8, y, z, r, 10); a.cyl(x, y, z - r * 1.2, z - r * 0.4, 8, 6); }

/** a wheeled truck chassis with a cab: o = { r, ww, axles (mm from the front), dual [bool], cabL, hoodL, cabH, hoodH, fz } ; returns { zf, yb } where the body starts */
function truck(a, o) {
  const { X0, X1, YF, YB, Z0, cx, W } = a, r = o.r, zf = Z0 + r * 1.2, hw = W * 0.44;
  frameRails(a, YF + 120, YB - 40, Z0 + r * 0.85, W * 0.28, 90, zf - Z0 - r * 0.85);
  wheelsAt(a, o.axles.map((y) => YF + y), r, o.ww, o.dual || []);
  for (const y of o.axles.slice(0, o.steer ?? 1)) for (const s of [-1, 1]) a.box(cx + s * (W / 2 - o.ww * 0.5 - 6) - o.ww * 0.62, YF + y - r * 1.05, Z0 + r * 2.0, cx + s * (W / 2 - o.ww * 0.5 - 6) + o.ww * 0.62, YF + y + r * 1.05, Z0 + r * 2.08);
  a.box(cx - hw * 0.9, YF + 40, zf + 40, cx + hw * 0.9, YF + o.hoodL, zf + o.hoodH);
  a.box(cx - hw, YF + o.hoodL, zf + 40, cx + hw, YF + o.hoodL + o.cabL, zf + o.cabH);
  a.frame(cx - hw * 0.84, zf + o.cabH * 0.56, cx + hw * 0.84, zf + o.cabH - 70, YF + o.hoodL - 16, YF + o.hoodL + 6, 26);
  for (const s of [-1, 1]) { a.box(cx + s * hw - 8, YF + o.hoodL + 120, zf + o.cabH * 0.56, cx + s * hw + 8, YF + o.hoodL + o.cabL - 100, zf + o.cabH - 70); a.box(cx + s * hw - 4, YF + o.hoodL + 60, zf + 70, cx + s * hw + 12, YF + o.hoodL + o.cabL - 60, zf + 120);
    a.tube([[cx + s * (hw + 4), YF + o.hoodL + 80, zf + o.cabH * 0.7], [cx + s * (hw + 140), YF + o.hoodL + 20, zf + o.cabH * 0.7]], [8, 8], 5); a.box(cx + s * (hw + 140) - 14, YF + o.hoodL + 5, zf + o.cabH * 0.58, cx + s * (hw + 140) + 14, YF + o.hoodL + 40, zf + o.cabH * 0.82); }
  frontEnd(a, YF, zf, zf + o.hoodH, hw * 0.9, 80);
  a.rect(cx - hw, YF, cx + hw, YF + o.hoodL + o.cabL, 'EQUIP-DETAIL'); a.line(cx - hw, YF + o.hoodL, cx + hw, YF + o.hoodL, 'EQUIP-DETAIL');
  return { zf, yb: YF + o.hoodL + o.cabL + 80, hw };
}


const FAMS = [
  // ===================================================== vehicles =====================================================
  fam({ cat: 'military/vehicles', title: 'Generic airfield crash tender truck, unarmed',
    desc: (v) => `${v.drive} airfield rescue tender, ${v.len} in long: ladder frame, wheels, cab with windscreen and mirrors, a water tank body with ${v.lock} roller-shutter equipment lockers per side, a roof water monitor on a riser, a roof ladder rack with a light bar, a rear pump panel with gauges and a front bumper with a tow eye.`,
    vs: [['4x4, 260 in', '4x4', 260, 92, 118, 19, 2, 3], ['6x6, 330 in', '6x6', 330, 98, 126, 21, 3, 4], ['6x6 heavy, 380 in', '6x6', 380, 100, 130, 22, 3, 5], ['8x8, 430 in', '8x8', 430, 102, 134, 23, 4, 6]].map(([l, drive, len, w, h, r, ax, lock]) => [l, w, len, h, 0, { drive, len, r, ax, lock }]),
    build: (a, v) => {
      const r = v.r * IN, L = a.D, W = a.W, cx = a.cx, ww = r * 0.6;
      const axles = v.ax === 2 ? [L * 0.16, L * 0.78] : v.ax === 3 ? [L * 0.14, L * 0.7, L * 0.85] : [L * 0.12, L * 0.26, L * 0.74, L * 0.88];
      const T = truck(a, { r, ww, axles, dual: axles.map(() => false), steer: v.ax === 4 ? 2 : 1, cabL: L * 0.17, hoodL: L * 0.15, cabH: a.H * 0.5, hoodH: a.H * 0.34 });
      const y0 = T.yb, y1 = a.YB - 10, zf = T.zf, hw = W * 0.45, top = a.H - 170 + a.Z0;
      a.box(cx - hw, y0, zf, cx + hw, y1, zf + 120);
      a.box(cx - hw * 0.94, y0 + 10, zf + 120, cx + hw * 0.94, y1 - 120, top);
      const n = v.lock, ly = (y1 - 120 - y0 - 60) / n;
      for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const yy = y0 + 40 + i * ly; a.box(cx + s * hw * 0.94 - (s > 0 ? 0 : 14), yy + 12, zf + 220, cx + s * hw * 0.94 + (s > 0 ? 14 : 0), yy + ly - 12, top - 100); for (let k = 0; k < 6; k++) a.box(cx + s * hw * 0.94 - (s > 0 ? 0 : 20), yy + 20, zf + 250 + k * ((top - zf - 400) / 6), cx + s * hw * 0.94 + (s > 0 ? 20 : 0), yy + ly - 20, zf + 250 + k * ((top - zf - 400) / 6) + 18); }
      a.box(cx - hw * 0.8, y1 - 120, zf + 120, cx + hw * 0.8, y1, zf + 900); for (let k = 0; k < 3; k++) a.ycyl(y1 - 6, y1 + 0, cx - hw * 0.5 + k * hw * 0.5, zf + 700, 55, 12);
      a.xcyl(cx - hw * 0.5, cx + hw * 0.5, y1 - 40, zf + 400, 24, 8);
      a.cyl(cx, y0 + (y1 - y0) * 0.38, top, top + 220, 55, 10); a.tube([[cx, y0 + (y1 - y0) * 0.38, top + 220], [cx, y0 + (y1 - y0) * 0.38 - 80, top + 300], [cx, y0 + (y1 - y0) * 0.38 - 260, top + 300]], [28, 28, 26], 8); a.box(cx - 40, y0 + (y1 - y0) * 0.38 - 360, top + 260, cx + 40, y0 + (y1 - y0) * 0.38 - 240, top + 340);
      for (const s of [-1, 1]) { a.tube([[cx + s * hw * 0.62, y0 + 120, top + 30], [cx + s * hw * 0.62, y1 - 280, top + 30]], [22, 22], 6); for (let k = 0; k < 6; k++) a.tube([[cx + s * hw * 0.62 - 0, y0 + 120 + k * ((y1 - y0 - 400) / 5), top + 30], [cx + s * hw * 0.62, y0 + 120 + k * ((y1 - y0 - 400) / 5), top + 90]], [12, 12], 4); }
      a.box(cx - hw * 0.6, y0 + 30, top, cx + hw * 0.6, y0 + 140, top + 110);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); a.circ(cx, y0 + (y1 - y0) * 0.38, 55, 'EQUIP-DETAIL'); a.line(cx - hw * 0.94, y0 + 40, cx - hw * 0.94, y1 - 120, 'EQUIP-DETAIL'); a.line(cx + hw * 0.94, y0 + 40, cx + hw * 0.94, y1 - 120, 'EQUIP-DETAIL'); a.rect(cx - hw * 0.8, y1 - 120, cx + hw * 0.8, y1, 'EQUIP-DETAIL');
      a.log('Added the ladder frame, wheels, cab, tank body with roller-shutter lockers, roof water monitor, ladder rack, light bar and the rear pump panel with gauges (plan and 3D).');
    } }),

  fam({ cat: 'military/vehicles', title: 'Generic stake-side flatbed truck, depot',
    desc: (v) => `${v.drive} stake-side flatbed truck, ${v.len} in long: ladder frame, ${v.ax} axles with wheels, hood with grille and lamps, cab with windscreen and mirrors, a timber-boarded flat deck with ${v.st} stake pockets, drop side boards, a headboard behind the cab and a rear tailboard with chains.`,
    vs: [['4x2 light, 230 in', '4x2', 230, 80, 100, 17, 2, 6], ['4x4, 260 in', '4x4', 260, 84, 108, 18, 2, 8], ['6x4, 310 in', '6x4', 310, 94, 114, 20, 3, 10], ['6x6, 340 in', '6x6', 340, 96, 120, 21, 3, 10], ['8x8, 390 in', '8x8', 390, 100, 126, 23, 4, 12], ['6x4 long bed, 360 in', '6x4', 360, 96, 116, 20, 3, 12]].map(([l, drive, len, w, h, r, ax, st]) => [l, w, len, h, 0, { drive, len, r, ax, st }]),
    build: (a, v) => {
      const r = v.r * IN, L = a.D, W = a.W, cx = a.cx, ww = r * 0.6;
      const axles = v.ax === 2 ? [L * 0.16, L * 0.78] : v.ax === 3 ? [L * 0.14, L * 0.7, L * 0.85] : [L * 0.12, L * 0.26, L * 0.74, L * 0.88];
      const T = truck(a, { r, ww, axles, dual: axles.map((_, i) => v.ax >= 3 && i >= (v.ax === 4 ? 2 : 1)), steer: v.ax === 4 ? 2 : 1, cabL: L * 0.17, hoodL: L * 0.16, cabH: a.H * 0.75, hoodH: a.H * 0.5 });
      const y0 = T.yb, y1 = a.YB - 10, zf = T.zf, hw = W * 0.46, dz = zf + 120;
      a.box(cx - hw, y0, zf, cx + hw, y1, dz);
      const nb = 8; for (let i = 0; i < nb; i++) a.box(cx - hw + (2 * hw * i) / nb + 3, y0, dz, cx - hw + (2 * hw * (i + 1)) / nb - 3, y1, dz + 24);
      const sh = 330, z1 = dz + 24;
      a.box(cx - hw, y0, z1, cx + hw, y0 + 40, z1 + sh * 2.2);
      for (const s of [-1, 1]) { a.box(cx + s * hw - 22, y0 + 40, z1, cx + s * hw + 22, y1, z1 + sh); const n = v.st; for (let i = 0; i <= n / 2; i++) { const y = y0 + 50 + ((y1 - y0 - 100) * i) / (n / 2); a.box(cx + s * hw - 30, y - 22, z1 - 20, cx + s * hw + 30, y + 22, z1 + sh * 1.6); } a.tube([[cx + s * hw, y0 + 50, z1 + sh * 1.6], [cx + s * hw, y1 - 50, z1 + sh * 1.6]], [12, 12], 6); }
      a.box(cx - hw, y1 - 30, z1, cx + hw, y1, z1 + sh); for (const s of [-1, 1]) a.tube([[cx + s * hw * 0.8, y1, z1 + sh * 0.7], [cx + s * hw * 0.8, y1 + 0, z1 + sh * 1.5]], [10, 10], 4);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); for (let i = 1; i < nb; i++) a.line(cx - hw + (2 * hw * i) / nb, y0, cx - hw + (2 * hw * i) / nb, y1, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.rect(cx + s * hw - 22, y0 + 40, cx + s * hw + 22, y1, 'EQUIP-DETAIL');
      a.log('Added the ladder frame, wheels, hood and cab, boarded deck with stake pockets and stakes, side boards, headboard and tailboard (plan and 3D).');
    } }),

  fam({ cat: 'military/vehicles', title: 'Generic mobile workshop box truck',
    desc: (v) => `${v.drive} workshop truck, ${v.len} in long, unarmed: ladder frame, wheels, hood and cab with windscreen and mirrors, an enclosed box body with two side service hatches propped open as awnings, a rear roller door with a step, a roof vent and exhaust stack, ${v.crane ? 'and a rear-corner folding crane post with a boom' : 'and a roof tool rack'}.`,
    vs: [['4x4 light, 250 in', '4x4', 250, 88, 120, 18, 2, false], ['6x6, 310 in', '6x6', 310, 96, 134, 21, 3, false], ['6x6 with crane, 350 in', '6x6', 350, 98, 138, 22, 3, true], ['8x8 with crane, 400 in', '8x8', 400, 100, 142, 23, 4, true]].map(([l, drive, len, w, h, r, ax, crane]) => [l, w, len, h, 0, { drive, len, r, ax, crane }]),
    build: (a, v) => {
      const r = v.r * IN, L = a.D, W = a.W, cx = a.cx, ww = r * 0.6;
      const axles = v.ax === 2 ? [L * 0.16, L * 0.78] : v.ax === 3 ? [L * 0.14, L * 0.7, L * 0.85] : [L * 0.12, L * 0.26, L * 0.74, L * 0.88];
      const T = truck(a, { r, ww, axles, dual: axles.map((_, i) => v.ax >= 3 && i >= (v.ax === 4 ? 2 : 1)), steer: v.ax === 4 ? 2 : 1, cabL: L * 0.17, hoodL: L * 0.15, cabH: a.H * 0.46, hoodH: a.H * 0.32 });
      const y0 = T.yb, y1 = a.YB - 10, zf = T.zf, hw = W * 0.44, bt = a.Z1 - (v.crane ? 250 : 130), bz = zf + 120;
      a.box(cx - hw, y0, zf, cx + hw, y1, bz); a.box(cx - hw, y0, bz, cx + hw, y1, bt);
      for (let i = 0; i <= 6; i++) { const y = y0 + ((y1 - y0) * i) / 6; a.box(cx - hw - 5, y - 6, bz + 20, cx + hw + 5, y + 6, bt - 20); }
      for (const s of [-1, 1]) { const ym = y0 + (y1 - y0) * 0.5; a.box(cx + s * hw, ym - 300, bz + 380, cx + s * hw + s * 4, ym + 300, bt - 100); a.prism([[cx + s * hw, ym - 300], [cx + s * hw + s * 360, ym - 280], [cx + s * hw + s * 360, ym + 280], [cx + s * hw, ym + 300]], bt - 100, bt - 80); a.tube([[cx + s * (hw + 340), ym - 280, bt - 90], [cx + s * (hw + 340), ym - 280, bz + 380]], [8, 8], 4); a.tube([[cx + s * (hw + 340), ym + 280, bt - 90], [cx + s * (hw + 340), ym + 280, bz + 380]], [8, 8], 4); }
      a.box(cx - hw * 0.7, y1 - 6, bz + 160, cx + hw * 0.7, y1 + 0, bt - 80); a.box(cx - hw * 0.5, y1 - 90, bz - 80, cx + hw * 0.5, y1, bz); a.box(cx - 120, y0 + (y1 - y0) * 0.3, bt, cx + 120, y0 + (y1 - y0) * 0.3 + 300, bt + 70); a.cyl(cx + hw * 0.6, y0 + 100, bt, bt + 180, 40, 10);
      if (v.crane) { a.cyl(cx + hw * 0.8, y1 - 120, bt, a.Z1 - 20, 55, 12); a.tube([[cx + hw * 0.8, y1 - 120, a.Z1 - 60], [cx + hw * 0.3, y1 - 600, a.Z1 - 40]], [34, 22], 8); a.cyl(cx + hw * 0.3, y1 - 600, a.Z1 - 200, a.Z1 - 40, 10, 6); }
      else { for (const s of [-1, 1]) a.tube([[cx + s * hw * 0.8, y0 + 100, bt + 20], [cx + s * hw * 0.8, y1 - 100, bt + 20]], [14, 14], 6); }
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); for (const s of [-1, 1]) a.rect(cx + s * hw, (y0 + y1) / 2 - 300, cx + s * (hw + 360), (y0 + y1) / 2 + 300, 'EQUIP-DETAIL'); a.rect(cx - hw * 0.7, y1 - 90, cx + hw * 0.7, y1, 'EQUIP-DETAIL');
      a.log('Added the frame, wheels, cab, box body with side service hatches as awnings, rear roller door with step, roof vent and exhaust' + (v.crane ? ' and the rear folding crane post with boom' : ' and the roof tool rack') + ' (plan and 3D).');
    } }),

  fam({ cat: 'military/vehicles', title: 'Generic drawbar flatbed trailer, two-wheel to tri-axle',
    desc: (v) => `${v.kind} drawbar flatbed trailer, ${v.len} in long: a boarded deck on a frame, ${v.ax} axle${v.ax > 1 ? 's' : ''} with ${v.dual ? 'dual ' : ''}wheels and mudguards, a drawbar with a towing eye${v.steer ? ' and a turntable front axle' : ''}, a parking stand, side rails with stake pockets and a rear lamp bar.`,
    vs: [['single axle, 150 in', 'light', 150, 78, 40, 15, 1, false, false], ['tandem axle, 220 in', 'medium', 220, 90, 44, 17, 2, false, false], ['tandem, turntable steer, 300 in', 'long', 300, 96, 46, 18, 2, false, true], ['tri-axle, dual wheels, 360 in', 'heavy', 360, 100, 50, 20, 3, true, false]].map(([l, kind, len, w, h, r, ax, dual, steer]) => [l, w, len, h, 0, { kind, len, r, ax, dual, steer }]),
    build: (a, v) => {
      const r = v.r * IN, L = a.D, W = a.W, cx = a.cx, hw = W * 0.46, ww = r * 0.55, dz = a.Z0 + r * 1.35, dbL = L * 0.22;
      const axles = v.ax === 1 ? [L * 0.6] : v.ax === 2 ? (v.steer ? [L * 0.3, L * 0.8] : [L * 0.58, L * 0.76]) : [L * 0.5, L * 0.66, L * 0.82];
      wheelsAt(a, axles.map((y) => a.YF + y), r, ww, axles.map(() => v.dual));
      for (const y of axles) for (const s of [-1, 1]) a.box(cx + s * (W / 2 - ww / 2 - 6) - ww * 0.7, a.YF + y - r * 1.1, a.Z0 + r * 1.95, cx + s * (W / 2 - ww / 2 - 6) + ww * 0.7, a.YF + y + r * 1.1, a.Z0 + r * 2.05);
      frameRails(a, a.YF + dbL, a.YB - 10, dz - 160, hw * 0.55, 90, 140);
      a.tube([[cx - hw * 0.25, a.YF + dbL + 40, dz - 90], [cx, a.YF + 80, dz - 60]], [40, 40], 6); a.tube([[cx + hw * 0.25, a.YF + dbL + 40, dz - 90], [cx, a.YF + 80, dz - 60]], [40, 40], 6); a.ycyl(a.YF + 0, a.YF + 90, cx, dz - 60, 38, 12); a.cyl(cx, a.YF + dbL * 0.6, a.Z0 + 30, dz - 100, 24, 8); a.box(cx - 70, a.YF + dbL * 0.6 - 70, a.Z0, cx + 70, a.YF + dbL * 0.6 + 70, a.Z0 + 30);
      const nb = 9; for (let i = 0; i < nb; i++) a.box(cx - hw + (2 * hw * i) / nb + 3, a.YF + dbL, dz, cx - hw + (2 * hw * (i + 1)) / nb - 3, a.YB, dz + 30);
      for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { const y = a.YF + dbL + 80 + ((a.YB - a.YF - dbL - 160) * i) / 4; a.box(cx + s * hw - 14, y - 14, dz, cx + s * hw + 14, y + 14, dz + 280); } a.tube([[cx + s * hw, a.YF + dbL + 80, dz + 280], [cx + s * hw, a.YB - 80, dz + 280]], [12, 12], 6); for (const y of axles) a.box(cx + s * (W / 2 - 3) - ww * 0.55, a.YF + y - r * 1.15, a.Z0 + r * 1.6, cx + s * (W / 2 - 3) + ww * 0.55, a.YF + y + r * 1.15, a.Z0 + r * 1.7); }
      a.box(cx - hw * 0.9, a.YB - 24, dz + 30, cx + hw * 0.9, a.YB - 4, dz + 80);
      a.rect(cx - hw, a.YF + dbL, cx + hw, a.YB, 'EQUIP'); a.line(cx - hw * 0.25, a.YF + dbL, cx, a.YF + 40, 'EQUIP-DETAIL'); a.line(cx + hw * 0.25, a.YF + dbL, cx, a.YF + 40, 'EQUIP-DETAIL'); a.circ(cx, a.YF + 20, 38, 'EQUIP-DETAIL');
      a.log('Added the boarded deck on its frame, ' + v.ax + ' axle(s) with wheels and mudguards, drawbar with eye, parking stand, stake pockets with side rails and the rear lamp bar (plan and 3D).');
    } }),

  fam({ cat: 'military/vehicles', title: 'Generic utility pickup truck, crew and canopy',
    desc: (v) => `${v.cab} pickup, ${v.len} in long, unarmed: a ladder frame, four wheels, hood with grille, bumpers and headlamps, a ${v.cab === 'Double-cab' ? 'four-door' : 'two-door'} cab with windscreen and mirrors, a load bed with side walls and a tailgate${v.cano ? ', and a ribbed canopy over the bed with a rear flap' : ' and a rear grab bar'}.`,
    vs: [['single cab, short bed, 200 in', 'Single-cab', 200, 74, 74, 16, false], ['double cab, short bed, 220 in', 'Double-cab', 220, 76, 76, 17, false], ['single cab, long bed, canopy, 232 in', 'Single-cab', 232, 78, 82, 17, true], ['double cab, canopy, 236 in', 'Double-cab', 236, 78, 84, 17, true]].map(([l, cab, len, w, h, r, cano]) => [l, w, len, h, 0, { cab, len, r, cano }]),
    build: (a, v) => {
      const r = v.r * IN, L = a.D, W = a.W, cx = a.cx, ww = r * 0.55, dbl = v.cab === 'Double-cab';
      const T = truck(a, { r, ww, axles: [L * 0.2, L * 0.78], cabL: L * (dbl ? 0.34 : 0.24), hoodL: L * 0.2, cabH: a.H * 0.9, hoodH: a.H * 0.58, dual: [false, false] });
      const y0 = T.yb - 40, y1 = a.YB - 8, zf = T.zf, hw = W * 0.44, wl = 360;
      a.box(cx - hw, y0, zf, cx + hw, y1, zf + 90);
      for (const s of [-1, 1]) a.box(cx + s * hw - (s > 0 ? 40 : 0), y0, zf + 90, cx + s * hw + (s > 0 ? 0 : 40), y1, zf + 90 + wl);
      a.box(cx - hw, y0, zf + 90, cx + hw, y0 + 40, zf + 90 + wl); a.box(cx - hw, y1 - 40, zf + 90, cx + hw, y1, zf + 90 + wl * 0.9);
      if (dbl) for (const s of [-1, 1]) a.box(cx + s * hw - 6, T.yb - L * 0.19, zf + 80, cx + s * hw + 6, T.yb - L * 0.19 + 6, zf + a.H * 0.45);
      if (v.cano) { const pz = zf + 90 + wl; prismY(a, [[cx - hw, pz], [cx + hw, pz], [cx + hw, a.Z1 - 120], [cx - hw * 0.7, a.Z1 - 10], [cx + hw * 0.7, a.Z1 - 10], [cx + hw, a.Z1 - 120]].slice(0, 5), y0 + 40, y1 - 40); for (let i = 0; i <= 5; i++) { const y = y0 + 40 + ((y1 - y0 - 80) * i) / 5; a.box(cx - hw - 4, y - 7, pz, cx + hw + 4, y + 7, a.Z1 - 120); } a.frame(cx - hw * 0.6, pz + 80, cx + hw * 0.6, a.Z1 - 140, y0 + 40 - 10, y0 + 40, 22); }
      else a.tube([[cx - hw * 0.7, y0 + 60, zf + 90 + wl + 160], [cx + hw * 0.7, y0 + 60, zf + 90 + wl + 160]], [14, 14], 6);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); a.rect(cx - hw + 40, y0 + 40, cx + hw - 40, y1 - 40, 'EQUIP-DETAIL');
      a.log('Added the frame, wheels, hood, ' + (dbl ? 'four-door' : 'two-door') + ' cab, load bed with side walls and tailgate' + (v.cano ? ' and the ribbed canopy' : ' and the grab bar') + ' (plan and 3D).');
    } }),

  // ===================================================== shelters =====================================================
  fam({ cat: 'military/shelters', title: 'Generic expandable container shelter, field',
    desc: (v) => `${v.ft} ft container-frame shelter with ${v.wl + v.wr === 2 ? 'two' : 'one'} folded-out side section${v.wl + v.wr === 2 ? 's' : ''}: a ribbed steel container body with corner posts, an end door with locking bars and a step, ${v.wl + v.wr === 2 ? 'floored wings' : 'a floored wing'} with walls, a roof panel and framed windows, and a roof air-conditioning unit.`,
    vs: [['20 ft, one wing', 20, 1, 0, 72], ['20 ft, two wings', 20, 1, 1, 72], ['40 ft, two wings', 40, 1, 1, 84]].map(([l, ft, wl, wr, ww]) => [l, 96 + (wl + wr) * ww, ft * 12, 110, 0, { ft, wl, wr, ww }]),
    build: (a, v) => {
      const ww = v.ww * IN, cw = 96 * IN, x0 = a.X0 + v.wl * ww, x1 = x0 + cw, cz = a.Z0 + 108 * IN, y0 = a.YF + 40, y1 = a.YB - 40, mx = (x0 + x1) / 2;
      a.box(x0, y0, a.Z0 + 80, x1, y1, cz); const nr = Math.round(v.ft * 1.6);
      for (let i = 0; i <= nr; i++) { const y = y0 + ((y1 - y0 - 30) * i) / nr; a.box(x0 - 5, y, a.Z0 + 200, x1 + 5, y + 30, cz - 60); }
      for (const sx of [x0, x1 - 100]) for (const y of [y0, y1 - 100]) a.box(sx, y, a.Z0 + 80, sx + 100, y + 100, cz + 10);
      a.box(x0, y0, a.Z0, x1, y1, a.Z0 + 80);
      a.box(x0 + 220, y0 - 40, a.Z0 + 80, x1 - 220, y0, cz - 120); for (const sx of [x0 + 340, x1 - 340]) a.box(sx - 10, y0 - 70, a.Z0 + 200, sx + 10, y0 - 40, cz - 200);
      a.box(x0 + 250, y0 - 160, a.Z0, x1 - 250, y0 - 40, a.Z0 + 60);
      a.box(x0 + 700, y0 + 600, cz, x1 - 700, y0 + 1500, cz + 200); a.ycyl(y0 + 700, y0 + 1400, mx, cz + 100, 160, 14);
      const win = (xo, dir, wy) => { const t = 12 * dir; a.box(xo, wy - 330, a.Z0 + 880, xo + t, wy + 330, a.Z0 + 960); a.box(xo, wy - 330, a.Z0 + 1560, xo + t, wy + 330, a.Z0 + 1640); a.box(xo, wy - 330, a.Z0 + 960, xo + t, wy - 250, a.Z0 + 1560); a.box(xo, wy + 250, a.Z0 + 960, xo + t, wy + 330, a.Z0 + 1560); a.box(xo, wy - 250, a.Z0 + 960, xo + t * 0.4, wy + 250, a.Z0 + 1560); };
      const wing = (xa, xb, dir) => {
        const hz = a.Z0 + 96 * IN, fz = a.Z0 + 80; a.box(xa, y0, a.Z0, xb, y1, fz); a.box(xa, y0, fz, xb, y0 + 40, hz); a.box(xa, y1 - 40, fz, xb, y1, hz);
        const ox = dir > 0 ? xb : xa; a.box(dir > 0 ? xb - 40 : xa, y0, fz, dir > 0 ? xb : xa + 40, y1, hz);
        a.prism([[xa, y0 - 30], [xb, y0 - 30], [xb, y1 + 30], [xa, y1 + 30]], hz, hz + 70);
        const n = Math.floor(v.ft / 5); for (let k = 1; k <= n; k++) win(ox, dir, y0 + ((y1 - y0) * k) / (n + 1));
        a.box(dir > 0 ? xa : xb - 8, y0 + 20, fz, dir > 0 ? xa + 8 : xb, y1 - 20, hz);
      };
      if (v.wl) wing(a.X0, x0, -1); if (v.wr) wing(x1, a.X1, 1);
      a.rect(x0, y0, x1, y1, 'EQUIP'); if (v.wl) a.rect(a.X0, y0, x0, y1, 'EQUIP-DETAIL'); if (v.wr) a.rect(x1, y0, a.X1, y1, 'EQUIP-DETAIL'); a.rect(x0 + 700, y0 + 600, x1 - 700, y0 + 1500, 'EQUIP-DETAIL'); a.rect(x0 + 250, y0 - 160, x1 - 250, y0, 'EQUIP-DETAIL');
      a.log('Added the ribbed container body with corner posts, end door and step, the folded-out floored wing(s) with walls, roof panel and framed windows, and the roof air-conditioning unit (plan and 3D).');
    } }),

  fam({ cat: 'military/shelters', title: 'Generic prefabricated guard hut, gabled',
    desc: (v) => `${v.wf} by ${v.df} ft prefabricated guard hut: a skid floor, panelled walls with corner posts, a gabled roof with eaves overhang, a front door with a frame and handle, framed windows on the front and both sides, a roof light on a short mast and an entry step with a rail.`,
    vs: [['6 by 6 ft', 6, 6], ['8 by 8 ft', 8, 8], ['6 by 10 ft', 6, 10], ['10 by 10 ft', 10, 10]].map(([l, wf, df]) => [l, wf * 12 + 24, df * 12 + 36, 128, 0, { wf, df }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 305, y0 = a.YF + 420, y1 = a.YB - 200, fz = a.Z0 + 120, ez = a.Z0 + 96 * IN, rz = a.Z1 - 60;
      for (const s of [-1, 1]) a.box(cx + s * (hw - 100) - 60, y0, a.Z0, cx + s * (hw - 100) + 60, y1, fz);
      a.box(cx - hw, y0, fz, cx + hw, y1, fz + 50);
      a.box(cx - hw, y0, fz + 50, cx + hw, y0 + 70, ez); a.box(cx - hw, y1 - 70, fz + 50, cx + hw, y1, ez); for (const s of [-1, 1]) a.box(cx + s * hw - (s > 0 ? 70 : 0), y0, fz + 50, cx + s * hw + (s > 0 ? 0 : 70), y1, ez);
      for (const sx of [-1, 1]) for (const y of [y0, y1 - 90]) a.box(cx + sx * hw - 45, y, fz + 50, cx + sx * hw + 45, y + 90, ez);
      const ng = Math.max(2, Math.round(v.df / 3)); for (let k = 1; k < ng; k++) for (const s of [-1, 1]) a.box(cx + s * hw - (s > 0 ? 8 : -8) - 6, y0 + ((y1 - y0) * k) / ng - 20, fz + 60, cx + s * hw - (s > 0 ? 8 : -8) + 6, y0 + ((y1 - y0) * k) / ng + 20, ez - 40);
      a.frame(cx - hw * 0.62, fz + 60, cx - hw * 0.1, ez - 100, y0 - 14, y0, 50); a.box(cx - hw * 0.57, y0 - 6, fz + 110, cx - hw * 0.15, y0 - 2, ez - 150); a.cyl(cx - hw * 0.18, y0 - 30, fz + 700, fz + 760, 16, 8);
      a.frame(cx + hw * 0.1, fz + 700, cx + hw * 0.7, ez - 120, y0 - 14, y0, 40); a.box(cx + hw * 0.1 + 40, y0 - 8, fz + 740, cx + hw * 0.7 - 40, y0 - 4, ez - 160);
      for (const s of [-1, 1]) { const xo = cx + s * hw, t = 14 * s; a.box(xo, (y0 + y1) / 2 - 360, fz + 700, xo + t, (y0 + y1) / 2 + 360, fz + 780); a.box(xo, (y0 + y1) / 2 - 360, ez - 200, xo + t, (y0 + y1) / 2 + 360, ez - 120); a.box(xo, (y0 + y1) / 2 - 360, fz + 780, xo + t, (y0 + y1) / 2 - 290, ez - 200); a.box(xo, (y0 + y1) / 2 + 290, fz + 780, xo + t, (y0 + y1) / 2 + 360, ez - 200); }
      prismX(a, [[y0 - 140, ez], [y1 + 140, ez], [y1 + 140, ez + 50], [(y0 + y1) / 2, rz], [y0 - 140, ez + 50]].map(([y, z]) => [y, z]), cx - hw - 160, cx + hw + 160);
      a.box(cx - hw - 160, y0 - 150, ez - 10, cx + hw + 160, y0 - 140, ez + 50);
      a.tube([[cx + hw * 0.5, (y0 + y1) / 2, rz - 20], [cx + hw * 0.5, (y0 + y1) / 2, a.Z1 - 20]], [20, 20], 6); a.cyl(cx + hw * 0.5, (y0 + y1) / 2, a.Z1 - 60, a.Z1, 40, 10);
      a.box(cx - hw * 0.62, y0 - 360, a.Z0 + 40, cx - hw * 0.1, y0 - 90, fz); a.tube([[cx - hw * 0.64, y0 - 360, fz], [cx - hw * 0.64, y0 - 360, fz + 700], [cx - hw * 0.64, y0 - 100, fz + 700]], [14, 14, 14], 6);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); a.rect(cx - hw - 160, y0 - 140, cx + hw + 160, y1 + 140, 'EQUIP-DETAIL'); a.line(cx - hw - 160, (y0 + y1) / 2, cx + hw + 160, (y0 + y1) / 2, 'EQUIP-DETAIL'); a.rect(cx - hw * 0.62, y0 - 360, cx - hw * 0.1, y0, 'EQUIP-DETAIL');
      a.log('Added the skid floor, panelled walls with corner posts, gabled roof with eaves, framed door with handle, windows on three sides, roof light mast and the entry step with rail (plan and 3D).');
    } }),

  fam({ cat: 'military/shelters', title: 'Generic arch-rib fabric vehicle shelter',
    desc: (v) => `${v.wf} by ${v.lf} ft arch-rib fabric shelter open at both ends: ${v.bays + 1} tube arch ribs on base plates, a fabric roof skin over the ribs, base rails along both sides, purlin tubes and ground anchors with guy lines at each rib foot.`,
    vs: [['20 by 40 ft', 20, 40, 4], ['30 by 60 ft', 30, 60, 6], ['40 by 80 ft', 40, 80, 8], ['40 by 120 ft', 40, 120, 12]].map(([l, wf, lf, bays]) => [l, wf * 12 + 24, lf * 12, wf * 12 * 0.55, 0, { wf, lf, bays }]),
    build: (a, v) => {
      const cx = a.cx;
      const R = a.W / 2 - 150, H = a.H - 40, y0 = a.YF + 60, y1 = a.YB - 60; const pts = [];
      for (let k = 0; k <= 16; k++) { const g = PI - (PI * k) / 16; pts.push([cx + R * m.cos(g), a.Z0 + 60 + (H - 60) * m.sin(g)]); }
      const inner = pts.map(([x, z]) => [cx + (x - cx) * 0.985, a.Z0 + 60 + (z - a.Z0 - 60) * 0.985 - 30]);
      for (let k = 0; k < 16; k++) prismY(a, [pts[k], pts[k + 1], inner[k + 1], inner[k]], y0, y1);
      for (let i = 0; i <= v.bays; i++) { const y = y0 + 60 + ((y1 - y0 - 120) * i) / v.bays; a.tube(pts.map(([x, z]) => [x, y, z - 40]), pts.map(() => 24), 6); for (const s of [-1, 1]) { a.box(cx + s * R - 100, y - 100, a.Z0, cx + s * R + 100, y + 100, a.Z0 + 20); a.tube([[cx + s * R, y, a.Z0 + 60], [cx + s * (R + 200), y, a.Z0 + 10]], [4, 4], 4); a.cyl(cx + s * (R + 200), y, a.Z0, a.Z0 + 40, 14, 6); } }
      for (const s of [-1, 1]) a.tube([[cx + s * R, y0, a.Z0 + 60], [cx + s * R, y1, a.Z0 + 60]], [16, 16], 6);
      for (const g of [3, 8, 13]) a.tube([[pts[g][0], y0 + 40, pts[g][1] - 40], [pts[g][0], y1 - 40, pts[g][1] - 40]], [12, 12], 5);
      a.rect(cx - R, y0, cx + R, y1, 'EQUIP'); for (let i = 0; i <= v.bays; i++) { const y = y0 + 60 + ((y1 - y0 - 120) * i) / v.bays; a.line(cx - R, y, cx + R, y, 'EQUIP-DETAIL'); } a.line(cx, y0, cx, y1, 'EQUIP-DETAIL');
      a.log('Added the arch ribs on base plates, the fabric roof skin, base rails, purlin tubes and the ground anchors with guy lines (plan and 3D).');
    } }),

  fam({ cat: 'military/shelters', title: 'Generic chain-link perimeter fence bay',
    desc: (v) => `${v.hf} ft chain-link perimeter fence ${v.gate === 0 ? 'bay' : v.gate === 1 ? 'bay with a pedestrian gate' : 'bay with a double swing gate'}: tube line posts with caps in footings, a top rail, a bottom tension wire, crossed-wire diamond mesh${v.arm ? ', an outward top arm with three strand wires' : ''}${v.gate ? ' and a braced gate frame with hinges and a latch' : ''}.`,
    vs: [['6 ft, 10 ft bay', 6, 120, 0, false], ['8 ft, 10 ft bay', 8, 120, 0, false], ['8 ft with top arm, 10 ft bay', 8, 120, 0, true], ['10 ft with top arm, 10 ft bay', 10, 120, 0, true], ['8 ft, pedestrian gate, 8 ft bay', 8, 96, 1, true], ['8 ft, double swing gate, 12 ft bay', 8, 144, 2, true]].map(([l, hf, len, gate, arm]) => [l, len, arm ? 30 : 12, hf * 12 + (arm ? 10 : 0), 0, { hf, len, gate, arm }]),
    build: (a, v) => {
      const X0 = a.X0, X1 = a.X1, my = (a.YF + a.YB) / 2, fh = v.hf * 12 * IN, t = 20, mz = a.Z0 + fh;
      const gw = v.gate === 1 ? 48 * IN : v.gate === 2 ? 144 * IN : 0, mx1 = X1 - gw;
      const posts = []; const nb = Math.max(1, Math.round((mx1 - X0) / (96 * IN))); for (let i = 0; i <= nb; i++) posts.push(X0 + 40 + ((mx1 - X0 - 80) * i) / nb);
      if (v.gate) posts.push(X1 - 40); if (v.gate === 2) posts.splice(posts.length - 1, 0, (mx1 + X1) / 2);
      for (const x of posts) { a.cyl(x, my, a.Z0 - 0, a.Z0 + 200, 150, 12); a.tube([[x, my, a.Z0 + 200], [x, my, mz + 10]], [28, 28], 8); a.ell(x, my, mz + 30, 36, 36, 30, 8, 5); }
      a.tube([[X0 + 40, my, mz - 20], [posts[posts.length - 1], my, mz - 20]], [20, 20], 6);
      const mxe = v.gate ? mx1 : X1 - 40; a.tube([[X0 + 40, my, a.Z0 + 120], [mxe, my, a.Z0 + 120]], [8, 8], 4);
      const nw = Math.round((mxe - X0 - 80) / 70); for (let i = 0; i < nw; i++) { const xa = X0 + 40 + ((mxe - X0 - 80) * i) / nw, xb = X0 + 40 + ((mxe - X0 - 80) * (i + 1)) / nw; a.tube([[xa, my, a.Z0 + 120], [xb, my, mz - 20]], [5, 5], 4); a.tube([[xa, my, mz - 20], [xb, my, a.Z0 + 120]], [5, 5], 4); }
      a.box(X0 + 40, my - 4, a.Z0 + 120, mxe, my + 4, a.Z0 + 126);
      if (v.arm) for (const x of posts) { a.tube([[x, my, mz - 40], [x, my + 480, mz + 360]], [24, 24], 6); }
      if (v.arm) for (let k = 0; k < 3; k++) { const f = (k + 1) / 3; a.tube([[X0 + 40, my + 480 * f, mz - 40 + 400 * f], [mxe, my + 480 * f, mz - 40 + 400 * f]], [3, 3], 3); }
      if (v.gate) { const gx0 = mx1 + 20, gx1 = X1 - 60, lv = v.gate === 2 ? 2 : 1, lw = (gx1 - gx0) / lv; for (let l = 0; l < lv; l++) { const xa = gx0 + l * lw + 10, xb = gx0 + (l + 1) * lw - 10; a.frame(xa, a.Z0 + 100, xb, mz - 20, my - 14, my + 14, 28); a.tube([[xa, my, a.Z0 + 100], [xb, my, mz - 20]], [14, 14], 5); for (let i = 1; i < 8; i++) a.tube([[xa + ((xb - xa) * i) / 8, my, a.Z0 + 110], [xa + ((xb - xa) * i) / 8, my, mz - 30]], [4, 4], 3); a.box((l === 0 ? xa : xb) - 25, my - 26, a.Z0 + 400, (l === 0 ? xa : xb) + 25, my + 26, a.Z0 + 500); } a.box((gx0 + gx1) / 2 - 20, my - 26, a.Z0 + fh * 0.45, (gx0 + gx1) / 2 + 20, my + 26, a.Z0 + fh * 0.45 + 120); }
      a.line(X0 + 40, my, mxe, my, 'EQUIP'); for (const x of posts) a.circ(x, my, 100, 'EQUIP-DETAIL'); if (v.arm) a.rect(X0, my, X1, my + 480, 'EQUIP-DETAIL'); a.rect(X0, my - 60, X1, my + 60, 'EQUIP');
      a.log('Added the posts in footings with caps, the top rail and tension wire, the crossed-wire mesh' + (v.arm ? ', the outward top arm with three strand wires' : '') + (v.gate ? ' and the gate leaf(s) with brace, hinges and latch' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'military/shelters', title: 'Generic raised timber tent deck platform',
    desc: (v) => `${v.wf} by ${v.lf} ft raised timber tent deck, 18 in above the ground: ${v.piers} concrete pier blocks, beams and joists at 16 in centres, deck boards, two entry steps with a handrail, and a perimeter guard rail on three sides${v.lf >= 32 ? ' with a mid-length access gap' : ''}.`,
    vs: [['12 by 16 ft', 12, 16], ['16 by 20 ft', 16, 20], ['16 by 32 ft', 16, 32], ['20 by 20 ft', 20, 20], ['20 by 40 ft', 20, 40]].map(([l, wf, lf]) => [l, wf * 12 + 8, lf * 12 + 24, 60, 0, { wf, lf, piers: (Math.round(wf / 6) + 1) * (Math.round(lf / 8) + 1) }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 100, y0 = a.YF + 400, y1 = a.YB - 20, dz = a.Z0 + 18 * IN - 40, bz = a.Z0 + 220;
      const nx = Math.round(v.wf / 6) + 1, ny = Math.round(v.lf / 8) + 1;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = cx - hw + 60 + ((2 * hw - 120) * i) / (nx - 1), y = y0 + 80 + ((y1 - y0 - 160) * j) / (ny - 1); a.box(x - 120, y - 120, a.Z0, x + 120, y + 120, bz - 90); }
      for (let i = 0; i < nx; i++) { const x = cx - hw + 60 + ((2 * hw - 120) * i) / (nx - 1); a.box(x - 45, y0 + 20, bz - 90, x + 45, y1 - 20, bz + 40); }
      const nj = Math.round((2 * hw) / (16 * IN)); for (let i = 0; i <= nj; i++) { const x = cx - hw + 20 + ((2 * hw - 40) * i) / nj; a.box(x - 20, y0, bz + 40, x + 20, y1, bz + 40 + 140); }
      const bw = 140, nb = Math.floor((y1 - y0) / (bw + 4)); for (let k = 0; k < nb; k++) a.box(cx - hw, y0 + k * (bw + 4), dz + 0, cx + hw, y0 + k * (bw + 4) + bw, dz + 38);
      a.box(cx - hw * 0.5, y0 - 140, a.Z0 + 20, cx + hw * 0.5, y0 - 10, a.Z0 + 330);
      a.box(cx - hw * 0.5, y0 - 280, a.Z0 + 20, cx + hw * 0.5, y0 - 10, a.Z0 + 150);
      for (const s of [-1, 1]) a.tube([[cx + s * hw * 0.5, y0 - 300, a.Z0 + 900], [cx + s * hw * 0.5, y0, a.Z0 + 1080]], [16, 16], 6);
      const rz = a.Z1 - 20, tp = dz + 38, gp = v.lf >= 32 ? 0.5 : -1;
      const rail = (xa, ya, xb, yb) => { a.tube([[xa, ya, rz], [xb, yb, rz]], [16, 16], 6); a.tube([[xa, ya, tp + 500], [xb, yb, tp + 500]], [10, 10], 5); const n = Math.max(2, Math.round(Math.hypot(xb - xa, yb - ya) / 1200)); for (let i = 0; i <= n; i++) { const f = i / n; a.tube([[xa + (xb - xa) * f, ya + (yb - ya) * f, tp], [xa + (xb - xa) * f, ya + (yb - ya) * f, rz]], [18, 18], 6); } };
      rail(cx - hw + 20, y0 + 20, cx - hw + 20, y1 - 20); rail(cx + hw - 20, y0 + 20, cx + hw - 20, y1 - 20); rail(cx - hw + 20, y1 - 20, cx + hw - 20, y1 - 20);
      rail(cx - hw + 20, y0 + 20, cx - hw * 0.5, y0 + 20); rail(cx + hw * 0.5, y0 + 20, cx + hw - 20, y0 + 20);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); for (let k = 0; k < nb; k += 3) a.line(cx - hw, y0 + k * (bw + 4), cx + hw, y0 + k * (bw + 4), 'EQUIP-DETAIL'); for (let i = 0; i < nx; i++) a.circ(cx - hw + 60 + ((2 * hw - 120) * i) / (nx - 1), y0 + 80, 100, 'EQUIP-HIDDEN'); a.rect(cx - hw * 0.5, y0 - 280, cx + hw * 0.5, y0, 'EQUIP-DETAIL');
      a.log('Added the pier blocks, beams and joists at 16 in centres, deck boards, entry steps with handrail and the three-sided guard rail (plan and 3D).');
    } }),

  // ===================================================== field =====================================================
  fam({ cat: 'military/field', title: 'Generic skid water purification unit, field',
    desc: (v) => `Skid-mounted field water purification unit, ${v.gpd} gal/day class: a steel skid with lifting eyes, ${v.n} vertical filter vessel${v.n > 1 ? 's' : ''} with domes and sight ports, a feed pump with motor, an inlet and outlet manifold with valves and gauges, a product tank, a hinged control panel on a post and two coiled hoses.`,
    vs: [['1,000 gal/day', 1000, 1, 38, 56], ['3,000 gal/day', 3000, 2, 54, 62], ['6,000 gal/day', 6000, 3, 74, 70], ['12,000 gal/day', 12000, 4, 96, 80]].map(([l, gpd, n, w, d]) => [l, w, d, 66, 0, { gpd, n }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 30, sk = a.Z0 + 110;
      for (const s of [-1, 1]) a.box(cx + s * (hw - 50) - 50, a.YF + 30, a.Z0, cx + s * (hw - 50) + 50, a.YB - 30, sk); for (let i = 0; i < 4; i++) { const y = a.YF + 80 + ((a.D - 160) * i) / 3; a.box(cx - hw, y - 40, a.Z0 + 20, cx + hw, y + 40, sk); }
      a.box(cx - hw, a.YF + 30, sk, cx + hw, a.YB - 30, sk + 40); for (const s of [-1, 1]) for (const y of [a.YF + 30, a.YB - 30]) { a.cyl(cx + s * (hw - 30), y, sk + 40, sk + 120, 30, 8); a.xcyl(cx + s * (hw - 30) - 15, cx + s * (hw - 30) + 15, y, sk + 130, 28, 10); }
      const vr = Math.min(a.W * 0.4 / v.n, 260), vy = a.YB - 300 - vr, vz = sk + 40, vh = a.H * 0.62;
      for (let i = 0; i < v.n; i++) { const x = cx - hw + vr * 1.1 + ((2 * hw - vr * 2.2) * (v.n === 1 ? 0.5 : i / (v.n - 1))); a.cyl(x, vy, vz, vz + vh, vr, 18); a.ell(x, vy, vz + vh, vr, vr, vr * 0.55, 14, 7); a.cyl(x, vy, vz - 0, vz + 40, vr * 1.1, 18); a.ycyl(vy - vr - 20, vy - vr, x, vz + vh * 0.55, 50, 10); a.circ(x, vy, vr, 'EQUIP'); a.circ(x, vy, vr * 0.3, 'EQUIP-DETAIL'); a.tube([[x, vy, vz + vh + vr * 0.55], [x, vy, vz + vh + vr * 0.55 + 90]], [14, 14], 6); a.tube([[x, vy - 20, vz + vh * 0.15], [x, vy - 400, vz + vh * 0.15], [x, vy - 400, vz + 140]], [24, 24, 24], 8); }
      a.tube([[cx - hw + 80, vy - 60, vz + vh * 0.85], [cx + hw - 80, vy - 60, vz + vh * 0.85]], [28, 28], 8); a.tube([[cx - hw + 80, vy - 400, vz + vh * 0.15], [cx + hw - 80, vy - 400, vz + vh * 0.15]], [28, 28], 8);
      for (let i = 0; i < v.n; i++) { const x = cx - hw + vr * 1.1 + ((2 * hw - vr * 2.2) * (v.n === 1 ? 0.5 : i / (v.n - 1))); a.cyl(x, vy - 60, vz + vh * 0.85 - 40, vz + vh * 0.85 + 60, 40, 8); a.ycyl(vy - 120, vy - 60, x, vz + vh * 0.85, 30, 8); }
      a.xcyl(cx - hw + 100, cx - hw + 460, a.YF + 260, vz + 180, 110, 14); a.box(cx - hw + 460, a.YF + 190, vz + 40, cx - hw + 640, a.YF + 330, vz + 260); a.xcyl(cx - hw + 90, cx - hw + 120, a.YF + 260, vz + 180, 140, 14); a.box(cx - hw + 100, a.YF + 190, vz, cx - hw + 520, a.YF + 330, vz + 40);
      a.xcyl(cx + hw * 0.1, cx + hw * 0.95, a.YF + 280, vz + 300, 250, 18); a.xcyl(cx + hw * 0.1 - 20, cx + hw * 0.1, a.YF + 280, vz + 300, 270, 18); a.box(cx + hw * 0.1, a.YF + 120, vz, cx + hw * 0.95, a.YF + 440, vz + 50);
      a.tube([[cx - hw * 0.4, a.YF + 330, vz + 160], [cx + hw * 0.1, a.YF + 280, vz + 300]], [24, 24], 8);
      a.tube([[cx + hw - 40, a.YB - 60, vz], [cx + hw - 40, a.YB - 60, vz + 900]], [24, 24], 6); a.box(cx + hw - 220, a.YB - 120, vz + 700, cx + hw + 0, a.YB - 70, vz + 1100); a.box(cx + hw - 200, a.YB - 75, vz + 740, cx + hw - 20, a.YB - 70, vz + 1060);
      for (const s of [-1, 1]) { a.tube([[cx + s * (hw * 0.3), a.YF + 520, vz + 50], [cx + s * (hw * 0.3 + 40), a.YF + 560, vz + 160], [cx + s * (hw * 0.3 + 40), a.YF + 520, vz + 240]], [16, 16, 16], 6); }
      a.rect(cx - hw, a.YF + 30, cx + hw, a.YB - 30, 'EQUIP'); a.circ(cx - hw + 280, a.YF + 260, 110, 'EQUIP-DETAIL'); a.rect(cx + hw * 0.1, a.YF + 120, cx + hw * 0.95, a.YF + 440, 'EQUIP-DETAIL'); a.rect(cx + hw - 220, a.YB - 120, cx + hw, a.YB - 70, 'EQUIP-DETAIL');
      a.log('Added the lifting skid, ' + v.n + ' filter vessel(s) with domes and sight ports, feed pump and motor, manifolds with valves, product tank, control panel on a post and the coiled hoses (plan and 3D).');
    } }),

  fam({ cat: 'military/field', title: 'Generic folding field map desk with lamp',
    desc: (v) => `${v.wi} in folding map desk: a sloped drawing top with a front lip and a pencil groove, a folding scissor-braced steel tube frame with foot pads, a lower shelf, and a clamp-on swing-arm lamp with a shade and a cable.`,
    vs: [['48 in', 48, 30], ['60 in', 60, 34], ['72 in', 72, 36], ['96 in', 96, 40]].map(([l, wi, d]) => [l, wi, d, 48, 0, { wi }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 40, y0 = a.YF + 40, y1 = a.YB - 40, zt = a.Z0 + 34 * IN, zb = a.Z0 + 28 * IN, lz = a.Z0 + 120;
      prismX(a, [[y0, zt - 20], [y1, zb - 20], [y1, zb + 14], [y0, zt + 20]], cx - hw, cx + hw);
      a.box(cx - hw, y0 - 20, zt - 50, cx + hw, y0 + 22, zt + 70); a.box(cx - hw, y1 - 20, zb - 20, cx + hw, y1 + 0, zb + 50); for (const s of [-1, 1]) a.box(cx + s * hw - 14, y0, zt, cx + s * hw + 14, y1, zb + 14);
      a.box(cx - hw + 30, y0 + 60, zt + 14, cx + hw - 30, y0 + 90, zt + 30);
      for (const s of [-1, 1]) { const xx = cx + s * (hw - 60); a.tube([[xx, y0 + 60, zt - 30], [xx - s * 90, y1 - 60, lz]], [20, 20], 6); a.tube([[xx, y1 - 60, zb - 30], [xx - s * 90, y0 + 60, lz]], [20, 20], 6); a.box(xx - s * 90 - 70, y0 + 30, a.Z0, xx - s * 90 + 70, y0 + 100, lz); a.box(xx - s * 90 - 70, y1 - 100, a.Z0, xx - s * 90 + 70, y1 - 30, lz); a.cyl(xx, (y0 + y1) / 2, zt - 40, zt - 20, 25, 8); }
      a.tube([[cx - hw + 60, y0 + 60, a.Z0 + 520], [cx + hw - 60, y0 + 60, a.Z0 + 520]], [14, 14], 6); a.tube([[cx - hw + 60, y1 - 60, a.Z0 + 520], [cx + hw - 60, y1 - 60, a.Z0 + 520]], [14, 14], 6); a.box(cx - hw + 80, y0 + 40, a.Z0 + 500, cx + hw - 80, y1 - 40, a.Z0 + 520);
      const lx = cx + hw - 140, ly = y1 - 90, lb = zb + 20; a.box(lx - 40, ly - 40, lb, lx + 40, ly + 40, lb + 40); a.tube([[lx, ly, lb + 30], [lx, ly - 60, lb + 420], [lx - hw * 0.6, ly - 120, a.Z1 - 120]], [12, 10, 10], 6); a.cyl(lx, ly - 60, lb + 410, lb + 430, 16, 8);
      a.cone(lx - hw * 0.6, ly - 120, a.Z1 - 250, a.Z1 - 40, 120, 20, 14); a.ell(lx - hw * 0.6, ly - 120, a.Z1 - 250, 100, 100, 20, 12, 5);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); a.rect(cx - hw + 30, y0 + 60, cx + hw - 30, y0 + 90, 'EQUIP-DETAIL'); a.circ(lx - hw * 0.6, ly - 120, 120, 'EQUIP-DETAIL'); a.rect(lx - 40, ly - 40, lx + 40, ly + 40, 'EQUIP-DETAIL');
      a.log('Added the sloped top with lip and pencil groove, the crossed-brace frame with foot pads, lower shelf, and the clamp-on swing-arm lamp with shade (plan and 3D).');
    } }),

  fam({ cat: 'military/field', title: 'Generic telescopic floodlight tripod, field',
    desc: (v) => `${v.ft} ft telescopic floodlight tripod: three splayed tube legs with foot pads and a spreader collar, a two-stage telescopic mast with a clamp, a head bar carrying ${v.n} lamp housings with reflectors and a power cable run down one leg to a plug box.`,
    vs: [['8 ft, 2 lamps', 8, 2], ['10 ft, 3 lamps', 10, 3], ['12 ft, 4 lamps', 12, 4], ['14 ft, 6 lamps', 14, 6]].map(([l, ft, n]) => [l, 34 + ft * 4, 34 + ft * 4, ft * 12 + 6, 0, { ft, n }]),
    build: (a, v) => {
      const cx = a.cx, my = (a.YF + a.YB) / 2, R = a.W / 2 - 120, mz = a.Z1 - 260, cz = a.Z0 + (mz - a.Z0) * 0.5;
      for (let i = 0; i < 3; i++) { const g = (i / 3) * PI * 2 + PI / 2, x = cx + R * m.cos(g), y = my + R * m.sin(g); a.tube([[x, y, a.Z0 + 50], [cx + (x - cx) * 0.06, my + (y - my) * 0.06, cz]], [20, 16], 6); a.cyl(x, y, a.Z0, a.Z0 + 50, 60, 10); a.circ(x, y, 60, 'EQUIP-DETAIL'); a.line(cx, my, x, y, 'EQUIP-DETAIL'); }
      for (let i = 0; i < 3; i++) { const f = 0.5, zf = a.Z0 + 50 + (cz - a.Z0 - 50) * 0.5, g = (i / 3) * PI * 2 + PI / 2, x = cx + R * f * m.cos(g), y = my + R * f * m.sin(g), g2 = ((i + 1) / 3) * PI * 2 + PI / 2, x2 = cx + R * f * m.cos(g2), y2 = my + R * f * m.sin(g2); a.tube([[x, y, zf], [x2, y2, zf]], [8, 8], 4); }
      a.cyl(cx, my, cz - 60, cz + 100, 70, 12); a.cyl(cx, my, cz, mz - 40, 32, 10); a.cyl(cx, my, mz - 600, mz - 540, 42, 10); a.cyl(cx, my, mz - 40, mz + 120, 24, 10); a.box(cx - 30, my - 50, cz + 100, cx + 30, my + 50, cz + 220);
      const hb = a.W * 0.44, hz = mz + 120; a.box(cx - hb, my - 20, hz, cx + hb, my + 20, hz + 40); for (let i = 0; i < v.n; i++) { const col = i % 2, row = Math.floor(i / 2); const nc = Math.min(2, v.n); const xs = v.n === 3 ? [-0.6, 0, 0.6][i] : (i % 2 ? 0.5 : -0.5) * (v.n > 4 ? 1.4 : 1); const zz = hz + 80 + (v.n > 2 && v.n !== 3 ? Math.floor(i / 2) * 170 : 0) - (v.n > 4 ? 170 : 0); a.box(cx + xs * hb * 0.8 - 60, my - 140, zz + 0, cx + xs * hb * 0.8 + 60, my - 20, zz + 140); a.ycyl(my - 200, my - 140, cx + xs * hb * 0.8, zz + 70, 62, 12); a.ycyl(my - 205, my - 200, cx + xs * hb * 0.8, zz + 70, 48, 12); }
      a.tube([[cx + R * m.cos(PI / 2 + 0.05), my + R * m.sin(PI / 2), a.Z0 + 100], [cx + R * 0.6 * m.cos(PI / 2 + 0.05), my + R * 0.6 * m.sin(PI / 2), a.Z0 + 20]], [5, 5], 4); a.box(cx + R * 0.6 - 80, my + R * 0.6 - 80, a.Z0, cx + R * 0.6 + 80, my + R * 0.6 + 80, a.Z0 + 110);
      a.circ(cx, my, 70, 'EQUIP'); a.rect(cx - hb, my - 200, cx + hb, my + 20, 'EQUIP-DETAIL');
      a.log('Added the splayed tube legs with foot pads and spreader, the two-stage telescopic mast with clamp, the head bar with ' + v.n + ' lamp housings and reflectors and the cable to a plug box (plan and 3D).');
    } }),

  fam({ cat: 'military/field', title: 'Generic jerry can storage rack, field',
    desc: (v) => `Steel storage rack for ${v.cols * v.rows} twenty-litre fuel cans: ${v.cols} by ${v.rows} bays of angle-iron shelves on a frame with a slatted deck, a drip tray under the bottom row, cross braces and a cargo strap bar across the front, loaded with cans that have handles, caps and spouts.`,
    vs: [['2 by 3, 6 cans', 2, 3], ['3 by 4, 12 cans', 3, 4], ['4 by 5, 20 cans', 4, 5], ['5 by 6, 30 cans', 5, 6]].map(([l, cols, rows]) => [l, (cols * 370 + 100) / 25.4, 22, (rows * 520 + 220) / 25.4, 0, { cols, rows }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 30, y0 = a.YF + 20, y1 = a.YB - 20, cw = (2 * hw) / v.cols, rh = 520, base = a.Z0 + 120;
      a.box(cx - hw, y0 - 10, a.Z0 + 30, cx + hw, y1 + 10, base - 30); a.box(cx - hw + 20, y0 + 20, a.Z0, cx + hw - 20, y1 - 20, a.Z0 + 30);
      for (let c = 0; c <= v.cols; c++) { const x = cx - hw + c * cw; for (const y of [y0 + 15, y1 - 15]) a.box(x - 20, y - 15, base, x + 20, y + 15, base + v.rows * rh + 20); }
      for (let r = 0; r <= v.rows; r++) { const z = base + r * rh; a.box(cx - hw, y0, z, cx + hw, y1, z + 12); for (let k = 1; k < 4; k++) a.box(cx - hw, y0 + ((y1 - y0) * k) / 4 - 14, z + 12, cx + hw, y0 + ((y1 - y0) * k) / 4 + 14, z + 28); }
      for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) { const x0 = cx - hw + c * cw + 24, x1 = cx - hw + (c + 1) * cw - 24, z = base + r * rh + 28; a.box(x0 + 4, y0 + 40, z, x1 - 4, y1 - 40, z + 440); a.box(x0 + 30, y0 + 28, z + 40, x1 - 30, y0 + 40, z + 400); a.tube([[x0 + (x1 - x0) * 0.3, y1 - 130, z + 440], [x0 + (x1 - x0) * 0.35, y1 - 130, z + 490], [x0 + (x1 - x0) * 0.65, y1 - 130, z + 490], [x0 + (x1 - x0) * 0.7, y1 - 130, z + 440]], [12, 12, 12, 12], 5); a.cyl(x1 - 50, y1 - 50, z + 440, z + 480, 22, 8); a.tube([[x1 - 50, y1 - 50, z + 470], [x1 - 110, y1 - 90, z + 440]], [6, 6], 4); }
      for (const s of [-1, 1]) { a.tube([[cx + s * hw, y1 - 15, base], [cx + s * hw, (y1 + y0) / 2, base + v.rows * rh * 0.5]], [8, 8], 4); }
      a.tube([[cx - hw, y0 - 8, a.Z1 - 40], [cx + hw, y0 - 8, a.Z1 - 40]], [12, 12], 6);
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); for (let c = 1; c < v.cols; c++) a.line(cx - hw + c * cw, y0, cx - hw + c * cw, y1, 'EQUIP-DETAIL'); a.rect(cx - hw + 20, y0 + 20, cx + hw - 20, y1 - 20, 'EQUIP-DETAIL');
      a.log('Added the frame with slatted shelf decks, drip tray, cross braces, strap bar and ' + v.cols * v.rows + ' fuel cans with handles, caps and spouts (plan and 3D).');
    } }),

  fam({ cat: 'military/field', title: 'Generic multi-arm direction signpost, camp',
    desc: (v) => `Camp direction signpost with ${v.n} pointed arm boards: a round tube pole on a base plate with four gussets and anchor bolts, ${v.n} timber-pattern arm boards with pointed ends alternating left and right on clamp bands, a pole cap and a bottom collar.`,
    vs: [['2 arms', 2], ['3 arms', 3], ['4 arms', 4], ['5 arms', 5], ['6 arms', 6]].map(([l, n]) => [l, 78, 24, 80 + n * 7, 0, { n }]),
    build: (a, v) => {
      const cx = a.cx, my = (a.YF + a.YB) / 2, bp = 220, pz = a.Z1 - 60, top = pz;
      a.box(cx - bp, my - bp, a.Z0, cx + bp, my + bp, a.Z0 + 20); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(cx + sx * bp * 0.78, my + sy * bp * 0.78, a.Z0 + 20, a.Z0 + 50, 14, 6);
      a.cyl(cx, my, a.Z0 + 20, a.Z0 + 120, 75, 12); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) prismX(a, [[my + dy * 130, a.Z0 + 20], [my + dy * 40, a.Z0 + 200], [my + dy * 40, a.Z0 + 20]].map(([y, z]) => [y, z]), dx === 0 ? cx - 6 : cx + dx * 40, dx === 0 ? cx + 6 : cx + dx * 140 + (dx > 0 ? 0 : 0));
      a.tube([[cx, my, a.Z0 + 120], [cx, my, top]], [34, 34], 12); a.cyl(cx, my, top, top + 50, 44, 12); a.ell(cx, my, top + 50, 40, 40, 30, 10, 5);
      for (let i = 0; i < v.n; i++) { const dir = i % 2 ? -1 : 1, z0 = top - 120 - i * 7 * IN * 0.92 * 1 - 0, len = a.W / 2 - 30, bh = 150; const pts = dir > 0 ? [[cx + 40, z0 - bh / 2], [cx + len - 90, z0 - bh / 2], [cx + len, z0], [cx + len - 90, z0 + bh / 2], [cx + 40, z0 + bh / 2]] : [[cx - 40, z0 - bh / 2], [cx - len + 90, z0 - bh / 2], [cx - len, z0], [cx - len + 90, z0 + bh / 2], [cx - 40, z0 + bh / 2]]; prismY(a, pts, my - 16, my + 16); a.cyl(cx, my, z0 - bh / 2 - 12, z0 + bh / 2 + 12, 44, 12); a.box(cx + dir * 60, my - 20, z0 - 8, cx + dir * 100, my + 20, z0 + 8); a.line(cx, my, cx + dir * len, my, 'EQUIP-DETAIL'); }
      a.circ(cx, my, 34, 'EQUIP'); a.rect(cx - bp, my - bp, cx + bp, my + bp, 'EQUIP-DETAIL'); for (let i = 0; i < v.n; i++) { const dir = i % 2 ? -1 : 1; a.rect(Math.min(cx, cx + dir * (a.W / 2 - 30)), my - 16 + i * 2, Math.max(cx, cx + dir * (a.W / 2 - 30)), my + 16 + i * 2, 'EQUIP-DETAIL'); }
      a.log('Added the base plate with gussets and anchor bolts, the tube pole with collar and cap, and ' + v.n + ' pointed arm boards on clamp bands (plan and 3D).');
    } }),

  // ===================================================== support =====================================================
  fam({ cat: 'military/support', title: 'Generic tilt-down windsock mast, airfield',
    desc: (v) => `${v.ft} ft tilt-down windsock mast: a base plate with anchor bolts and a hinge bracket, a tapered tube mast with a pivot pin and a lowering winch bracket, a swivel ring with a ${v.sk} in banded windsock sleeve and a top cap.`,
    vs: [['10 ft', 10, 54], ['15 ft', 15, 72], ['20 ft', 20, 96], ['25 ft', 25, 120]].map(([l, ft, sk]) => [l, sk + 44, 30, ft * 12 + 14, 0, { ft, sk }]),
    build: (a, v) => {
      const mx = a.X0 + 500, my = (a.YF + a.YB) / 2, top = a.Z0 + v.ft * 12 * IN, bp = 280;
      a.box(mx - bp, my - bp, a.Z0, mx + bp, my + bp, a.Z0 + 20); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(mx + sx * bp * 0.78, my + sy * bp * 0.78, a.Z0 + 20, a.Z0 + 60, 12, 6);
      for (const s of [-1, 1]) a.box(mx - 50, my + s * 110 - 8, a.Z0 + 20, mx + 50, my + s * 110 + 8, a.Z0 + 260); a.xcyl(mx - 70, mx + 70, my + 0, a.Z0 + 240, 0 + 0.001 * 0 + 14, 8);
      a.tube([[mx, my, a.Z0 + 240], [mx, my, top - 100], [mx, my, top]], [60, 34, 28], 12); a.ycyl(my - 120, my + 120, mx, a.Z0 + 240, 20, 8);
      a.box(mx + 30, my - 40, a.Z0 + 600, mx + 100, my + 40, a.Z0 + 760); a.xcyl(mx + 100, mx + 180, my, a.Z0 + 680, 40, 10);
      a.cyl(mx, my, top, top + 40, 34, 10); a.cyl(mx, my, top - 120, top - 70, 48, 12);
      const sr = v.sk * IN * 0.5; const ln = v.sk * IN, r0 = sr * 0.36, r1 = sr * 0.14, x0 = mx + 80, nb = 5;
      a.xcyl(x0 - 40, x0, my, top - 160, r0 * 1.18, 14); a.cyl(mx, my, top - 160 - r0 * 1.2, top - 160 - 0, 0.0001 + 20, 6);
      for (let i = 0; i < nb; i++) { const xa = x0 + (ln * i) / nb, xb = x0 + (ln * (i + 1)) / nb, ra = r0 + (r1 - r0) * (i / nb), rb = r0 + (r1 - r0) * ((i + 1) / nb); a.tube([[xa, my, top - 160], [xb, my, top - 160 - ((i + 1) / nb) * 90]], [ra, rb], 16); }
      a.circ(mx, my, 34, 'EQUIP'); a.rect(mx - bp, my - bp, mx + bp, my + bp, 'EQUIP-DETAIL'); a.line(mx, my, mx + ln + 80, my, 'EQUIP-DETAIL'); a.rect(mx + 80, my - r0, mx + 80 + ln, my + r0, 'EQUIP-DETAIL');
      a.log('Added the base plate with hinge bracket, tapered tilt-down mast with pivot pin and winch bracket, swivel ring and the banded windsock sleeve (plan and 3D).');
    } }),

  fam({ cat: 'military/support', title: 'Generic airfield cargo dolly, towed',
    desc: (v) => `Towed airfield cargo dolly, ${v.wi} by ${v.le} in deck: a steel deck on a frame with a raised edge lip, four swivelling castor wheels with brakes, a ${v.rails ? 'set of corner stanchions with two rail levels, ' : ''}a folding towing bar with a coupling eye and a safety chain, and rubber corner bumpers.`,
    vs: [['60 by 88 in deck', 60, 88, false], ['88 by 108 in deck', 88, 108, false], ['88 by 125 in deck with rails', 88, 125, true], ['96 by 196 in deck, long', 96, 196, true]].map(([l, wi, le, rails]) => [l, wi + 4, le + 52, rails ? 62 : 28, 0, { wi, le, rails }]),
    build: (a, v) => {
      const cx = a.cx, hw = v.wi * IN / 2, y1 = a.YB - 20, y0 = y1 - v.le * IN, dz = a.Z0 + 14 * IN, wr = 5.5 * IN;
      a.box(cx - hw, y0, dz - 80, cx + hw, y1, dz); a.box(cx - hw, y0, dz, cx - hw + 30, y1, dz + 40); a.box(cx + hw - 30, y0, dz, cx + hw, y1, dz + 40); a.box(cx - hw, y0, dz, cx + hw, y0 + 30, dz + 40); a.box(cx - hw, y1 - 30, dz, cx + hw, y1, dz + 40);
      for (let i = 0; i < 5; i++) { const x = cx - hw + 80 + ((2 * hw - 160) * i) / 4; a.box(x - 30, y0 + 30, dz - 190, x + 30, y1 - 30, dz - 80); }
      for (const sx of [-1, 1]) for (const y of [y0 + 150, y1 - 150]) { const x = cx + sx * (hw - 130); a.box(x - 80, y - 80, dz - 190, x + 80, y + 80, dz - 190 + 30); a.cyl(x, y, dz - 160, dz - 190 + 0 + 70, 24, 8); a.xcyl(x - 40, x + 40, y, a.Z0 + wr, wr, 14); a.xcyl(x - 50, x + 50, y, a.Z0 + wr, wr * 0.4, 8); a.box(x - 10, y - wr, a.Z0 + wr * 1.6, x + 10, y + wr, dz - 190); }
      for (const sx of [-1, 1]) for (const y of [y0, y1 - 60]) a.box(cx + sx * hw - (sx > 0 ? 60 : 0) + (sx > 0 ? 0 : 0), y, dz - 60, cx + sx * hw + (sx > 0 ? 0 : 60), y + 60, dz + 20);
      const bz = dz - 100;
      a.tube([[cx - hw * 0.6, y0, bz], [cx, a.YF + 40, bz + 20]], [26, 26], 6); a.tube([[cx + hw * 0.6, y0, bz], [cx, a.YF + 40, bz + 20]], [26, 26], 6); a.ycyl(a.YF + 10, a.YF + 70, cx, bz + 20, 40, 12); a.box(cx - 30, a.YF + 80, bz + 20 - 20, cx + 30, a.YF + 140, bz + 40); a.tube([[cx, y0, bz - 30], [cx + 40, y0 - 120, bz - 150], [cx, a.YF + 80, bz]], [6, 6, 6], 4);
      if (v.rails) for (const sx of [-1, 1]) for (const y of [y0 + 30, y1 - 30]) { a.tube([[cx + sx * (hw - 30), y, dz + 40], [cx + sx * (hw - 30), y, a.Z1 - 20]], [22, 22], 8); a.tube([[cx + sx * (hw - 30), y, a.Z1 - 20], [cx + sx * (hw - 30), y1 - 30 + (y === y0 + 30 ? 0 : 0), a.Z1 - 20]], [12, 12], 6); }
      if (v.rails) { for (const sx of [-1, 1]) { a.tube([[cx + sx * (hw - 30), y0 + 30, a.Z1 - 20], [cx + sx * (hw - 30), y1 - 30, a.Z1 - 20]], [14, 14], 6); a.tube([[cx + sx * (hw - 30), y0 + 30, dz + 400], [cx + sx * (hw - 30), y1 - 30, dz + 400]], [12, 12], 6); } }
      a.rect(cx - hw, y0, cx + hw, y1, 'EQUIP'); a.rect(cx - hw + 30, y0 + 30, cx + hw - 30, y1 - 30, 'EQUIP-DETAIL'); a.line(cx - hw * 0.6, y0, cx, a.YF + 40, 'EQUIP-DETAIL'); a.line(cx + hw * 0.6, y0, cx, a.YF + 40, 'EQUIP-DETAIL'); for (const sx of [-1, 1]) for (const y of [y0 + 150, y1 - 150]) a.circ(cx + sx * (hw - 130), y, 80, 'EQUIP-DETAIL');
      a.log('Added the edged deck on its frame, four brake castors, the folding towing bar with eye and chain, corner bumpers' + (v.rails ? ' and the corner stanchions with two rail levels' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'military/support', title: 'Generic wheeled fire suppression cart, airfield',
    desc: (v) => `${v.lb} lb wheeled fire suppression cart: ${v.n > 1 ? 'two' : 'one'} pressure cylinder${v.n > 1 ? 's' : ''} with a valve and gauge on a tubular frame, two spoked wheels with a rear foot, a push handle, a hose reel with a coiled hose and a discharge nozzle in a holder.`,
    vs: [['50 lb', 50, 1, 24, 28, 44, 5], ['125 lb', 125, 1, 28, 36, 50, 7], ['150 lb, twin', 150, 2, 36, 40, 54, 7], ['350 lb, twin', 350, 2, 46, 52, 60, 9]].map(([l, lb, n, w, d, h, cr]) => [l, w, d, h, 0, { lb, n, cr }]),
    build: (a, v) => {
      const cx = a.cx, wr = 8 * IN, cr = v.cr * IN * 0.9, y1 = a.YB - 80, yc = a.YB - 250 - cr, hz = a.Z0 + wr;
      for (const s of [-1, 1]) { const x = cx + s * (a.W / 2 - 40); whl(a, x, a.YB - 130, wr * 0.95, 60, a.Z0 + wr * 0.95, 0); }
      a.xcyl(cx - a.W / 2 + 50, cx + a.W / 2 - 50, a.YB - 130, a.Z0 + wr * 0.95, 14, 8);
      a.box(cx - a.W * 0.4, a.YB - 130 - 70, a.Z0 + wr * 1.5, cx + a.W * 0.4, a.YF + 90, a.Z0 + wr * 1.5 + 36);
      a.box(cx - a.W * 0.4, a.YF + 40, a.Z0, cx + a.W * 0.4, a.YF + 150, a.Z0 + 50);
      const bw = a.W * 0.8, nb = v.n;
      for (let i = 0; i < nb; i++) { const x = nb === 1 ? cx : cx + (i === 0 ? -1 : 1) * cr * 1.05, h = a.H * 0.62; a.cyl(x, yc, a.Z0 + wr * 1.5 + 36, a.Z0 + wr * 1.5 + 36 + h, cr, 18); a.ell(x, yc, a.Z0 + wr * 1.5 + 36 + h, cr, cr, cr * 0.42, 14, 7); a.cyl(x, yc, a.Z0 + wr * 1.5 + 36 + h + cr * 0.4, a.Z0 + wr * 1.5 + 36 + h + cr * 0.4 + 60, 30, 8); a.ycyl(yc - 100, yc, x, a.Z0 + wr * 1.5 + 36 + h + cr * 0.4 + 30, 14, 6); a.circ(x, yc, cr, 'EQUIP'); a.circ(x, yc, 30, 'EQUIP-DETAIL'); a.cyl(x, yc - cr * 0.9, a.Z0 + wr * 1.5 + 36 + h * 0.6, a.Z0 + wr * 1.5 + 36 + h * 0.6 + 4, 40, 10); }
      for (const s of [-1, 1]) a.tube([[cx + s * a.W * 0.38, a.YB - 140, a.Z0 + wr * 1.5 + 36], [cx + s * a.W * 0.38, a.YB - 140, a.Z1 - 80], [cx + s * a.W * 0.3, a.YB - 20, a.Z1 - 30]], [14, 14, 14], 6);
      a.tube([[cx - a.W * 0.3, a.YB - 20, a.Z1 - 30], [cx + a.W * 0.3, a.YB - 20, a.Z1 - 30]], [14, 14], 6);
      const rx = cx + (nb === 1 ? cr + 50 : 0) * 0 + a.W * 0.44; a.xcyl(cx - a.W * 0.4, cx - a.W * 0.4 + 40, y1 - 200, a.Z0 + wr * 1.5 + 36 + a.H * 0.35, 210, 16); a.xcyl(cx - a.W * 0.4 + 40, cx - a.W * 0.4 + 70, y1 - 200, a.Z0 + wr * 1.5 + 36 + a.H * 0.35, 100, 12);
      a.tube([[cx + a.W * 0.4 - 30, a.YF + 100, a.Z0 + wr * 1.5 + 180], [cx + a.W * 0.4 - 30, a.YF + 160, a.Z0 + wr * 1.5 + 400]], [20, 20], 6); a.tube([[cx + a.W * 0.4 - 30, a.YF + 160, a.Z0 + wr * 1.5 + 400], [cx + a.W * 0.4 - 30, a.YF + 40, a.Z0 + wr * 1.5 + 470]], [18, 14], 6); a.box(cx + a.W * 0.4 - 70, a.YF + 20, a.Z0 + wr * 1.5 + 420, cx + a.W * 0.4 + 10, a.YF + 80, a.Z0 + wr * 1.5 + 470);
      a.rect(cx - a.W * 0.4, a.YF + 40, cx + a.W * 0.4, a.YB - 70, 'EQUIP'); for (const s of [-1, 1]) a.rect(cx + s * (a.W / 2 - 40) - 30, a.YB - 130 - wr, cx + s * (a.W / 2 - 40) + 30, a.YB - 130 + wr, 'EQUIP-DETAIL'); a.rect(cx - a.W * 0.4, y1 - 200 - 210, cx - a.W * 0.4 + 70, y1 - 200 + 210, 'EQUIP-DETAIL');
      a.log('Added the tubular frame with foot, two wheels, ' + (v.n > 1 ? 'twin ' : '') + 'pressure cylinder(s) with valve and gauge, push handle, hose reel with hose and the nozzle holder (plan and 3D).');
    } }),

  fam({ cat: 'military/support', title: 'Generic hangar scissor access platform, raised',
    desc: (v) => `${v.ft} ft scissor access platform shown raised: a wheeled chassis with outrigger pads, ${v.n} stacked scissor stages of paired arms with pivot pins on both sides, a lift cylinder, a work platform with mid and top rails, a toe board and a control box.`,
    vs: [['8 ft platform', 8, 2, 30, 66], ['16 ft platform', 16, 3, 40, 80], ['26 ft platform', 26, 4, 46, 96], ['36 ft platform', 36, 6, 60, 124]].map(([l, ft, n, w, d]) => [l, w, d, ft * 12 + 8 + 42, 0, { ft, n }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 80, my = (a.YF + a.YB) / 2, wr = 7 * IN, ch = a.Z0 + wr * 1.7, pf = a.Z0 + v.ft * 12 * IN - 0, yl = a.YF + a.D * 0.1, yr = a.YB - a.D * 0.1;
      a.box(cx - hw, yl, ch - 80, cx + hw, yr, ch + 60); for (const s of [-1, 1]) for (const y of [yl + a.D * 0.14, yr - a.D * 0.14]) { a.xcyl(cx + s * hw - 40, cx + s * hw + 60 * (s > 0 ? 1 : 1), y, a.Z0 + wr, wr, 14); }
      for (const s of [-1, 1]) a.box(cx + s * (hw - 20) - 20, yl + 100, a.Z0 + 30, cx + s * (hw - 20) + 20, yl + 140, ch - 80);
      for (const s of [-1, 1]) for (const y of [yl + 40, yr - 40]) a.box(cx + s * hw - 100, y - 70, a.Z0, cx + s * hw + 100, y + 70, a.Z0 + 30);
      const n = v.n, sh = (pf - 120 - ch - 60) / n, span = (yr - yl) * 0.72, ym = my;
      for (const s of [-1, 1]) { const x = cx + s * hw * 0.82; for (let i = 0; i < n; i++) { const z0 = ch + 60 + i * sh, z1 = z0 + sh; const yA = ym - span / 2, yB = ym + span / 2; a.tube([[x, yA, z0], [x, yB, z1]], [22, 22], 6); a.tube([[x, yB, z0], [x, yA, z1]], [22, 22], 6); a.xcyl(x - 24, x + 24, ym, (z0 + z1) / 2, 28, 10); a.xcyl(x - 24, x + 24, yA, z0, 22, 8); a.xcyl(x - 24, x + 24, yB, z0, 22, 8); } a.box(x - 20, ym - span / 2 - 40, pf - 150, x + 20, ym + span / 2 + 40, pf - 120); }
      a.tube([[cx, yl + 100, ch + 120], [cx, ym + span * 0.1, ch + 60 + sh * 0.8]], [34, 26], 8); a.box(cx - hw, yl + 20, pf - 120, cx + hw, yr - 20, pf);
      const px0 = cx - hw, px1 = cx + hw, py0 = a.YF + 20, py1 = a.YB - 20, rz = a.Z1 - 20, tz = pf + 150;
      a.box(px0 - 20, py0 - 20, pf, px1 + 20, py1 + 20, pf + 40);
      for (const [xa, ya, xb, yb] of [[px0, py0, px0, py1], [px1, py0, px1, py1], [px0, py1, px1, py1], [px0, py0, px1, py0]]) { a.tube([[xa, ya, rz], [xb, yb, rz]], [16, 16], 6); a.tube([[xa, ya, pf + 500], [xb, yb, pf + 500]], [12, 12], 6); a.box(Math.min(xa, xb) - 6, Math.min(ya, yb) - 6, pf + 40, Math.max(xa, xb) + 6, Math.max(ya, yb) + 6, tz); for (const f of [0, 0.5, 1]) a.tube([[xa + (xb - xa) * f, ya + (yb - ya) * f, pf + 40], [xa + (xb - xa) * f, ya + (yb - ya) * f, rz]], [14, 14], 6); }
      a.box(px1 - 160, py0 - 70, pf + 700, px1 + 40, py0 - 20, pf + 1000); a.box(px0 + 100, py0 - 4, pf + 40, px0 + 400, py0 + 4, pf + 500);
      a.rect(cx - hw, yl, cx + hw, yr, 'EQUIP'); a.rect(cx - hw, py0, cx + hw, py1, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.line(cx + s * hw * 0.82, ym - span / 2, cx + s * hw * 0.82, ym + span / 2, 'EQUIP-DETAIL'); for (const s of [-1, 1]) for (const y of [yl + 40, yr - 40]) a.rect(cx + s * hw - 100, y - 70, cx + s * hw + 100, y + 70, 'EQUIP-DETAIL');
      a.log('Added the wheeled chassis with outrigger pads, ' + n + ' scissor stages with pivot pins on both sides, lift cylinder, work platform with rails, toe board, gate and control box (plan and 3D).');
    } }),

  fam({ cat: 'military/support', title: 'Generic mobile aircraft boarding steps, airfield',
    desc: (v) => `Mobile aircraft boarding steps, ${v.hi} in platform height: ${v.n} treads on two sloped side stringers, a top platform with a rail and an entry gate, two sloped handrails on posts, a front wheel pair with a tow handle, a rear stabiliser foot and non-slip tread strips.`,
    vs: [['60 in platform', 60], ['90 in platform', 90], ['120 in platform', 120], ['150 in platform', 150], ['190 in platform', 190]].map(([l, hi]) => [l, 46, Math.round(hi * 1.3 + 78), hi + 50, 0, { hi, n: Math.max(5, Math.round(hi / 7.5)) }]),
    build: (a, v) => {
      const cx = a.cx, hw = a.W / 2 - 50, n = v.n, rise = (v.hi * IN - 110) / n, run = 250, yF = a.YF + 340, zb = a.Z0 + 260, zT = zb + n * rise, yTop = yF + n * run;
      for (const s of [-1, 1]) { const x = cx + s * hw; prismX(a, [[yF, zb], [yTop, zT], [yTop, zT - 200], [yF, zb - 200]], x - 25, x + 25); a.box(x - 25, yTop, zT - 200, x + 25, a.YB - 40, zT - 20); }
      for (let i = 0; i < n; i++) { const y = yF + i * run, z = zb + (i + 1) * rise; a.box(cx - hw, y, z - 30, cx + hw, y + run, z); a.box(cx - hw + 30, y + 30, z, cx + hw - 30, y + 60, z + 4); a.box(cx - hw + 30, y + run - 60, z, cx + hw - 30, y + run - 30, z + 4); }
      a.box(cx - hw - 30, yTop, zT - 30, cx + hw + 30, a.YB - 40, zT); for (let k = 0; k < 4; k++) a.box(cx - hw + 30, yTop + 40 + k * ((a.YB - yTop - 150) / 3), zT, cx + hw - 30, yTop + 70 + k * ((a.YB - yTop - 150) / 3), zT + 5);
      a.box(cx - hw, yTop + 20, zT - 200, cx + hw, a.YB - 60, zT - 170); for (let i = 0; i < 4; i++) a.box(cx - hw + i * ((2 * hw - 40) / 3), yTop + 40, zT - 170, cx - hw + i * ((2 * hw - 40) / 3) + 40, a.YB - 80, zT - 20);
      const rz = 900;
      for (const s of [-1, 1]) { const x = cx + s * (hw + 20); a.tube([[x, yF, zb + rz], [x, yTop, zT + rz]], [16, 16], 6); a.tube([[x, yF, zb + rz * 0.5], [x, yTop, zT + rz * 0.5]], [12, 12], 6); for (let i = 0; i <= n; i += Math.max(1, Math.round(n / 4))) a.tube([[x, yF + i * run, zb + i * rise], [x, yF + i * run, zb + i * rise + rz]], [16, 16], 6); a.tube([[x, yTop, zT + rz], [x, a.YB - 40, zT + rz]], [16, 16], 6); a.tube([[x, a.YB - 40, zT], [x, a.YB - 40, zT + rz]], [16, 16], 6); a.tube([[x, yTop, zT + rz * 0.5], [x, a.YB - 40, zT + rz * 0.5]], [12, 12], 6); }
      a.tube([[cx - hw, a.YB - 40, zT + rz], [cx + hw, a.YB - 40, zT + rz]], [16, 16], 6); a.tube([[cx - hw, a.YB - 40, zT + rz * 0.5], [cx + hw, a.YB - 40, zT + rz * 0.5]], [12, 12], 6);
      a.tube([[cx - hw * 0.3, yTop, zT + rz * 0.5], [cx - hw * 0.3, yTop, zT + rz]], [12, 12], 6); a.tube([[cx + hw * 0.3, yTop, zT + rz * 0.5], [cx + hw * 0.3, yTop, zT + rz]], [12, 12], 6);
      const wr = 150; for (const s of [-1, 1]) { whl(a, cx + s * (hw + 40), a.YB - 200, wr * 1.2, 60, a.Z0 + wr * 1.2, 0); a.box(cx + s * (hw + 10) - 15, a.YB - 240, a.Z0 + wr * 1.2, cx + s * (hw + 10) + 15, a.YB - 160, zT - 200); }
      a.tube([[cx, yF - 30, zb], [cx, yF - 200, a.Z0 + 400]], [30, 30], 6); a.box(cx - hw, a.YF + 20, a.Z0 + 60, cx + hw, yF + 100, a.Z0 + 120); a.tube([[cx - hw * 0.7, yF, zb - 100], [cx - hw * 0.7, a.YF + 120, a.Z0 + 120]], [24, 24], 6); a.tube([[cx + hw * 0.7, yF, zb - 100], [cx + hw * 0.7, a.YF + 120, a.Z0 + 120]], [24, 24], 6);
      a.rect(cx - hw, yF, cx + hw, a.YB - 40, 'EQUIP'); for (let i = 1; i < n; i++) a.line(cx - hw, yF + i * run, cx + hw, yF + i * run, 'EQUIP-DETAIL'); a.line(cx - hw, yTop, cx + hw, yTop, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.rect(cx + s * (hw + 40) - 30, a.YB - 200 - wr * 1.2, cx + s * (hw + 40) + 30, a.YB - 200 + wr * 1.2, 'EQUIP-DETAIL'); a.rect(cx - hw, a.YF + 20, cx + hw, yF + 100, 'EQUIP-DETAIL');
      a.log('Added the sloped stringers, ' + n + ' treads with non-slip strips, top platform with rails and gate, sloped handrails on posts, front wheels with tow handle and the rear stabiliser foot (plan and 3D).');
    } }),
];
export default FAMS;
