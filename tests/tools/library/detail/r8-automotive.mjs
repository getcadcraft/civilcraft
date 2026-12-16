/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, automotive: original generic shapes (no maker, model or brand). 147 variants. */
import { fam } from './r4-kit.mjs';

const I = 25.4, m = Math, TAU = m.PI * 2;
const B = (a, x0, y0, z0, x1, y1, z1) => a.box(x0, y0, z0, x1, y1, z1);
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** a closed tube loop around axis 'z' | 'x' | 'y' */
function ring3(a, x, y, z, R, r, n = 16, ax = 'z') {
  const pts = []; for (let k = 0; k <= n; k++) { const t = (k / n) * TAU; pts.push(ax === 'z' ? [x + m.cos(t) * R, y + m.sin(t) * R, z] : ax === 'x' ? [x, y + m.cos(t) * R, z + m.sin(t) * R] : [x + m.cos(t) * R, y, z + m.sin(t) * R]); }
  a.tube(pts, pts.map(() => r), 6);
}
/** wheel on a lateral axle at (x, y): radius r, width w, tyre + rim + hub + studs */
function wheel(a, x, y, r, w, o = {}) {
  const z = o.z ?? a.Z0 + r, s = x >= a.cx ? 1 : -1, rr = r * 0.64;
  a.tube([[x - w / 2, y, z], [x - w * 0.43, y, z], [x + w * 0.43, y, z], [x + w / 2, y, z]], [r * 0.82, r, r, r * 0.82], 16);
  a.xcyl(x - w * 0.46, x + w * 0.46, y, z, rr, 12);
  const xo = x + s * (w / 2 + 3);
  a.xcyl(xo - 3, xo + 3, y, z, rr * 0.96, 12); a.xcyl(xo, xo + s * 8, y, z, rr * 0.3, 8);
  for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU; a.tube([[xo + s * 4, y, z], [xo + s * 6, y + m.cos(t) * rr * 0.85, z + m.sin(t) * rr * 0.85]], [rr * 0.09, rr * 0.06], 4); }
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
/** a rounded lofted body: stations [{y, x, rx, z0, z1}] */
function sup(a, st, o = {}) {
  const seg = o.seg ?? 16, e = 2 / (o.n ?? 3), sg = (v) => (v < 0 ? -1 : 1);
  const rings = st.map((s) => { const zm = (s.z0 + s.z1) / 2, rz = (s.z1 - s.z0) / 2; return Array.from({ length: seg }, (_, k) => { const t = (k / seg) * TAU, c = m.cos(t), sn = m.sin(t); return [s.x + s.rx * sg(c) * m.abs(c) ** e, s.y, zm + rz * sg(sn) * m.abs(sn) ** e]; }); });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; a.t.push([rings[i][k], rings[i + 1][k], rings[i + 1][k2]], [rings[i][k], rings[i + 1][k2], rings[i][k2]]); }
  for (const [ri, s] of [[0, st[0]], [rings.length - 1, st[st.length - 1]]]) { const c = [s.x, s.y, (s.z0 + s.z1) / 2]; for (let k = 0; k < seg; k++) a.t.push([c, rings[ri][k], rings[ri][(k + 1) % seg]]); }
  return a;
}
const planOf = (a, st, layer = 'EQUIP') => a.poly([...st.map((s) => [s.x + s.rx, s.y]), ...st.map((s) => [s.x - s.rx, s.y]).reverse()], layer);
/** road lamps, mirrors and a front bumper */
function lamps(a, hw, zl, zrear, o = {}) {
  const { cx, YF, YB } = a;
  for (const s of [-1, 1]) {
    a.ell(cx + s * hw * 0.72, YF + 30, zl, 130, 40, 60, 10, 6); a.circ(cx + s * hw * 0.72, YF + 30, 50, 'EQUIP-DETAIL');
    B(a, cx + s * hw * 0.8 - 70, YB - 24, zrear - 55, cx + s * hw * 0.8 + 70, YB, zrear + 55);
  }
}
const floorRect = (a) => a.outline();

// ====================================================================================== vehicles
/** shared truck front end: chassis rails, cab with glazing, bumper, mirrors, wheels. returns {zr, cabEnd, hw} */
function truckBase(a, o) {
  const { cx, YF, YB, Z0, W } = a, hw = W / 2 - 100, wr = o.wr ?? 520, tw = o.tw ?? 300, zr = Z0 + wr * 1.2;
  const cabL = o.cabL ?? 1900, cabH = o.cabH ?? 1700, y0 = YF + 160, y1 = y0 + cabL, zc = zr + 180;
  for (const s of [-1, 1]) B(a, cx + s * hw * 0.55 - 55, YF + 200, zr - 130, cx + s * hw * 0.55 + 55, YB - 60, zr + 60);
  for (let k = 0; k < 6; k++) { const y = YF + 500 + k * ((YB - YF - 900) / 5); B(a, cx - hw * 0.55, y - 40, zr - 90, cx + hw * 0.55, y + 40, zr + 40); }
  B(a, cx - hw, YF, zr - 90, cx + hw, YF + 170, zr + 260);                       // bumper
  prismX(a, [[y0, zc], [y1, zc], [y1, zc + cabH], [y0 + cabL * 0.16, zc + cabH], [y0, zc + cabH * 0.62]], cx - hw * 0.97, cx + hw * 0.97);
  B(a, cx - hw * 0.97, y0 - 12, zc + 100, cx + hw * 0.97, y0 + 6, zc + 560);   // grille
  for (const s of [-1, 1]) {
    B(a, cx + s * hw * 0.97 - (s > 0 ? 0 : 10), y0 + cabL * 0.2, zc + cabH * 0.5, cx + s * hw * 0.97 + (s > 0 ? 10 : 0), y1 - cabL * 0.12, zc + cabH * 0.9);   // side glass
    B(a, cx + s * hw * 0.97 - (s > 0 ? 0 : 60), y0 + cabL * 0.34, zc + cabH * 0.1, cx + s * hw * 0.97 + (s > 0 ? 60 : 0), y0 + cabL * 0.34 + 520, zc + cabH * 0.3);  // step
    B(a, cx + s * (hw + 70) - 15, y0 + 80, zc + cabH * 0.5, cx + s * (hw + 70) + 15, y0 + 330, zc + cabH * 0.88);                                        // mirror
    a.tube([[cx + s * hw * 0.97, y0 + 200, zc + cabH * 0.65], [cx + s * (hw + 70), y0 + 200, zc + cabH * 0.65]], [14, 14], 5);
    a.ell(cx + s * hw * 0.7, YF + 10, zr + 130, 120, 30, 70, 10, 6);
  }
  a.rect(cx - hw * 0.97, y0, cx + hw * 0.97, y1, 'EQUIP-DETAIL');
  const fy = YF + (o.fa ?? 1000);
  for (const s of [-1, 1]) wheel(a, cx + s * (hw - tw / 2), fy, wr, tw);
  const rear = o.rear ?? [1100];
  for (const off of rear) for (const s of [-1, 1]) { wheel(a, cx + s * (hw - tw / 2), YB - off, wr, tw); if (o.dual !== false) wheel(a, cx + s * (hw - tw * 1.55), YB - off, wr, tw); }
  B(a, cx - hw, YB - 100, zr - 90, cx + hw, YB, zr + 80);
  return { zr, cabEnd: y1, hw, wr };
}

function minibus(a, v) {
  const { cx, YF, YB, Z0, Z1, W, D, H } = a, hw = W / 2 - 60, zf = Z0 + H * 0.2, Y = (f) => YF + D * f;
  const st = [[0.004, 0.9, 0.18, 0.85], [0.05, 1, 0.12, 0.92], [0.5, 1, 0.1, 1], [0.97, 1, 0.1, 1], [0.996, 0.92, 0.12, 0.96]].map(([f, k, b, t]) => ({ y: Y(f), x: cx, rx: hw * k, z0: Z0 + H * b + 40, z1: Z0 + H * t }));
  sup(a, st, { seg: 18, n: 4.5 }); planOf(a, st);
  const wz0 = Z0 + H * 0.5, wz1 = Z0 + H * 0.84, bays = v.bays;
  for (const s of [-1, 1]) {
    B(a, cx + s * (hw - 2) - 6, Y(0.17), wz0, cx + s * (hw + 12) + 6, Y(0.96), wz0 + 24); B(a, cx + s * (hw - 2) - 6, Y(0.17), wz1 - 24, cx + s * (hw + 12) + 6, Y(0.96), wz1);
    for (let i = 0; i <= bays; i++) { const y = Y(0.17 + (0.79 * i) / bays); B(a, cx + s * (hw - 2) - 6, y - 14, wz0, cx + s * (hw + 12) + 6, y + 14, wz1); }
    B(a, cx + s * (hw + 5) - 10, Y(0.1), Z0 + H * 0.1, cx + s * (hw + 5) + 10, Y(0.14), Z0 + H * 0.14);
    B(a, cx + s * (hw + 55) - 16, Y(0.02), Z0 + H * 0.58, cx + s * (hw + 55) + 16, Y(0.06), Z0 + H * 0.74);
    a.tube([[cx + s * hw, Y(0.04), Z0 + H * 0.64], [cx + s * (hw + 55), Y(0.04), Z0 + H * 0.64]], [11, 11], 5);
  }
  B(a, cx - hw * 0.92, YF, Z0 + H * 0.18, cx + hw * 0.92, YF + 120, Z0 + H * 0.3); B(a, cx - hw * 0.92, YB - 120, Z0 + H * 0.18, cx + hw * 0.92, YB, Z0 + H * 0.3);
  B(a, cx - hw * 0.9, Y(0.003), Z0 + H * 0.5, cx + hw * 0.9, Y(0.003) + 14, Z0 + H * 0.82);        // windscreen
  B(a, cx - 200, Y(0.2), Z1, cx + 200, Y(0.5), Z1 + 40);                                              // roof vent
  B(a, cx - hw * 0.8, Y(0.96) - 4, Z0 + H * 0.46, cx + hw * 0.8, YB, Z0 + H * 0.84);                  // rear glass
  lamps(a, hw, Z0 + H * 0.3, Z0 + H * 0.36);
  const r = v.wr, tw = r * 0.62;
  for (const f of [0.17, 0.82]) for (const s of [-1, 1]) wheel(a, cx + s * (hw - tw * 0.2), Y(f), r, tw);
  for (let i = 0; i < bays; i++) for (const s of [-1, 1]) a.line(cx + s * hw, Y(0.17 + (0.79 * i) / bays), cx + s * (hw - 80), Y(0.17 + (0.79 * i) / bays), 'EQUIP-DETAIL');
  a.line(cx - hw, Y(0.14), cx + hw, Y(0.14), 'EQUIP-DETAIL');
  a.log('Added the rounded body, window band with pillars, windscreen, rear glass, bumpers, lamps, mirrors, roof vent and four wheels (plan and 3D).');
}

function cargoTrailer(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, hw = W / 2 - 60, bz0 = Z0 + 420, tw = 190, r = 270, dl = v.draw;
  const by0 = YF + dl;
  B(a, cx - hw, by0, bz0 - 40, cx + hw, YB, bz0 + 30);                                     // floor / chassis
  for (const s of [-1, 1]) B(a, cx + s * hw * 0.6 - 30, by0, bz0 - 110, cx + s * hw * 0.6 + 30, YB, bz0 - 40);
  if (v.closed) {
    B(a, cx - hw, by0, bz0 + 30, cx + hw, YB, Z0 + H - 40);
    for (let k = 0; k <= 6; k++) { const y = by0 + ((YB - by0) * k) / 6; for (const s of [-1, 1]) B(a, cx + s * hw - 10, y - 14, bz0 + 30, cx + s * hw + 10, y + 14, Z0 + H - 40); }
    B(a, cx - hw * 0.98, by0 + 6, Z0 + H - 80, cx + hw * 0.98, YB - 6, Z0 + H);                    // roof cap
    B(a, cx - hw * 0.7, YB - 14, bz0 + 140, cx + hw * 0.7, YB, Z0 + H - 140);                      // rear door/ramp
    for (const s of [-1, 1]) B(a, cx + s * hw * 0.35 - 30, YB - 20, bz0 + H * 0.4, cx + s * hw * 0.35 + 30, YB, bz0 + H * 0.4 + 200);
    a.rect(cx - hw * 0.7, YB - 30, cx + hw * 0.7, YB, 'EQUIP-DETAIL');
  } else {
    const wall = 380;
    for (const s of [-1, 1]) { B(a, cx + s * hw - 14, by0, bz0 + 30, cx + s * hw + 14, YB, bz0 + 30 + wall); B(a, cx + s * hw - 22, by0, bz0 + 30 + wall, cx + s * hw + 22, YB, bz0 + 60 + wall); }
    B(a, cx - hw, by0, bz0 + 30, cx + hw, by0 + 24, bz0 + 30 + wall); B(a, cx - hw, YB - 24, bz0 + 30, cx + hw, YB, bz0 + 30 + wall);
    if (v.hoops) for (let k = 0; k < 4; k++) { const y = by0 + ((YB - by0) * (k + 0.5)) / 4; a.tube([[cx - hw, y, bz0 + 400], [cx - hw * 0.7, y, Z0 + H - 20], [cx + hw * 0.7, y, Z0 + H - 20], [cx + hw, y, bz0 + 400]], [12, 12, 12, 12], 6); }
    if (v.ramps) for (const s of [-1, 1]) B(a, cx + s * hw * 0.5 - 150, YB - 6, Z0 + 40, cx + s * hw * 0.5 + 150, YB + 0.01, bz0 + 400);
  }
  for (const s of [-1, 1]) wheel(a, cx + s * (hw - tw / 2 + 28), YB - v.ax, r, tw, { z: Z0 + r });
  if (v.axles === 2) for (const s of [-1, 1]) wheel(a, cx + s * (hw - tw / 2 + 28), YB - v.ax - 700, r, tw, { z: Z0 + r });
  for (const s of [-1, 1]) B(a, cx + s * (hw - tw / 2 + 28) - tw * 0.6, YB - v.ax - 330 - (v.axles === 2 ? 350 : 0), bz0 - 60, cx + s * (hw - tw / 2 + 28) + tw * 0.6, YB - v.ax + 330, bz0 + 30);
  a.tube([[cx - hw * 0.5, by0, bz0 - 40], [cx, YF + 120, bz0 + 10]], [34, 34], 6); a.tube([[cx + hw * 0.5, by0, bz0 - 40], [cx, YF + 120, bz0 + 10]], [34, 34], 6);
  B(a, cx - 60, YF, bz0 - 10, cx + 60, YF + 150, bz0 + 40); a.cyl(cx, YF + 60, bz0 + 40, bz0 + 140, 40, 8);     // coupling head
  a.cyl(cx, YF + dl * 0.55, Z0 + 150, bz0 - 20, 24, 8); a.xcyl(cx - 30, cx + 30, YF + dl * 0.55, Z0 + 90, 90, 10);  // jockey wheel
  for (const s of [-1, 1]) { B(a, cx + s * hw * 0.85 - 40, YB - 24, bz0 - 20, cx + s * hw * 0.85 + 40, YB, bz0 + 60); }
  a.outline(); a.line(cx - hw, by0, cx + hw, by0, 'EQUIP-DETAIL');
  a.log('Added the chassis, floor, ' + (v.closed ? 'enclosed body with ribs and rear door' : 'walls and' + (v.hoops ? ' hoops' : ' rails')) + ', A-frame drawbar with coupling and jockey wheel, axle wheels with mudguard bars and tail lamps (plan and 3D).');
}

function scooter(a, v) {
  const { cx, YF, YB, Z0, Z1, W, D, H } = a, r = v.wr, tw = v.tw, Y = (f) => YF + D * f, zf = Z0 + v.floor;
  for (const y of [Y(0.17), Y(0.83)]) { a.xcyl(cx - tw / 2, cx + tw / 2, y, Z0 + r, r, 18); a.xcyl(cx - tw * 0.55, cx + tw * 0.55, y, Z0 + r, r * 0.55, 10); a.xcyl(cx - tw * 0.6, cx + tw * 0.6, y, Z0 + r, r * 0.2, 8); a.rect(cx - tw / 2, y - r, cx + tw / 2, y + r, 'EQUIP-DETAIL'); }
  const bw = W * 0.55;
  const prof = [[Y(0.27), zf], [Y(0.5), zf], [Y(0.52), zf + 40], [Y(0.28), zf + 40]];
  B(a, cx - bw / 2, Y(0.3), zf, cx + bw / 2, Y(0.58), zf + 30);                                  // floor board
  prismX(a, [[Y(0.2), zf], [Y(0.33), zf], [Y(0.31), Z0 + H * 0.78], [Y(0.2), Z0 + H * 0.78]], cx - bw * 0.46, cx + bw * 0.46);    // leg shield
  sup(a, [{ y: Y(0.55), x: cx, rx: bw * 0.45, z0: zf + 20, z1: zf + 340 }, { y: Y(0.7), x: cx, rx: bw * 0.5, z0: zf + 50, z1: zf + 460 }, { y: Y(0.9), x: cx, rx: bw * 0.42, z0: zf + 140, z1: zf + 420 }, { y: Y(0.97), x: cx, rx: bw * 0.3, z0: zf + 180, z1: zf + 370 }], { seg: 12, n: 3 });
  B(a, cx - bw * 0.36, Y(0.55), zf + 340, cx + bw * 0.36, Y(0.8), zf + 420);                      // seat
  a.tube([[cx, Y(0.2), zf + 200], [cx, Y(0.15), Z0 + H * 0.9]], [20, 20], 8);                      // steering column
  a.xcyl(cx - W * 0.44, cx + W * 0.44, Y(0.15), Z0 + H * 0.9, 14, 8);                               // handlebar
  for (const s of [-1, 1]) { a.xcyl(cx + s * W * 0.34, cx + s * W * 0.44, Y(0.15), Z0 + H * 0.9, 22, 8); a.ell(cx + s * W * 0.2, Y(0.1), Z0 + H * 0.74, 90, 70, 70, 10, 6); }
  a.ell(cx, Y(0.1), Z0 + H * 0.66, 120, 60, 100, 10, 6);                                         // headlamp
  B(a, cx - 90, Y(0.15) - 60, Z0 + H * 0.95, cx + 90, Y(0.15) + 60, Z0 + H * 0.99);                 // dash
  prismX(a, [[Y(0.1), Z0 + r * 2.1], [Y(0.28), Z0 + r * 2.1], [Y(0.28), Z0 + r * 2.35], [Y(0.1), Z0 + r * 2.2]], cx - tw * 0.55, cx + tw * 0.55);   // front mudguard
  a.tube([[cx + W * 0.2, Y(0.64), zf + 40], [cx + W * 0.25, Y(0.97), zf + 80]], [30, 30], 8); a.cyl(cx + W * 0.2, Y(0.92), zf - 20, zf + 100, 45, 8);   // exhaust
  if (v.box) { B(a, cx - bw * 0.5, Y(0.74), zf + 440, cx + bw * 0.5, YB - 20, zf + 440 + v.box); B(a, cx - bw * 0.5 - 8, Y(0.74), zf + 440 + v.box - 20, cx + bw * 0.5 + 8, YB - 20, zf + 440 + v.box); }
  a.tube([[cx, Y(0.45), Z0 + 160], [cx + 120, Y(0.45), Z0 + 20]], [10, 10], 5);                    // stand
  a.poly([[cx - bw * 0.46, Y(0.2)], [cx + bw * 0.46, Y(0.2)], [cx + bw * 0.5, Y(0.7)], [cx + bw * 0.4, Y(0.95)], [cx - bw * 0.4, Y(0.95)], [cx - bw * 0.5, Y(0.7)]], 'EQUIP');
  a.log('Added two wheels with brake discs, the leg shield, floor board, rear cowl, seat, steering column and handlebar, headlamp, mudguard, exhaust and stand' + (v.box ? ', and a rear cargo box' : '') + ' (plan and 3D).');
}

function tipper(a, v) {
  const { cx, YF, YB, Z0, Z1, H } = a, t = truckBase(a, { rear: v.rear, cabL: 1900, cabH: 1600, wr: v.wr ?? 520, tw: 300, fa: 1050 });
  const hw = t.hw, y0 = t.cabEnd + 200, y1 = YB - 20, zb = t.zr + 90, zt = Z1 - 150;
  B(a, cx - hw, y0, zb, cx + hw, y1, zb + 120);                                                   // sub-frame floor
  prismX(a, [[y0, zb + 120], [y1, zb + 120], [y1, zt], [y0, zt + 160]], cx - hw, cx + hw);          // dump body
  for (let k = 0; k < 6; k++) { const y = y0 + 80 + (y1 - y0 - 160) * k / 5; for (const s of [-1, 1]) B(a, cx + s * hw - (s > 0 ? 0 : 24), y - 24, zb + 140, cx + s * hw + (s > 0 ? 24 : 0), y + 24, zt - 20); }
  B(a, cx - hw, y0 + 30, zt + 150, cx + hw, y0 + 60, zt + 190);                                     // top rail
  prismX(a, [[t.cabEnd - 700, Z1 - 240], [y0 + 600, zt + 230], [y0 + 600, zt + 270], [t.cabEnd - 700, Z1 - 200]], cx - hw * 0.95, cx + hw * 0.95);   // cab guard
  a.tube([[cx, y0 + 500, zb + 120], [cx, y0 + 1500, zb + 640]], [75, 75], 10); a.tube([[cx, y0 + 500, zb + 80], [cx, y0 + 500, zb + 140]], [60, 60], 8);   // hoist ram
  for (const s of [-1, 1]) { a.cyl(cx + s * (hw - 60), y1 - 10, zb + 120, zb + 300, 24, 6); B(a, cx + s * (hw - 40) - 30, y1, zb + 400, cx + s * (hw - 40) + 30, y1 + 20, zb + 520); }
  a.line(cx - hw, y0, cx + hw, y0, 'EQUIP-DETAIL'); a.line(cx - hw, y1 - 40, cx + hw, y1 - 40, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the cab with glazing, chassis rails, sub-frame, ribbed dump body with cab guard, hoist ram, tailgate pins, ' + (v.rear.length + 1) + ' axles with wheels and bumpers (plan and 3D).');
}

function tanker(a, v) {
  const { cx, YF, YB, Z0, Z1 } = a, t = truckBase(a, { rear: v.rear, cabL: 1900, cabH: 1550, wr: 500, tw: 290, fa: 1050 });
  const hw = t.hw, y0 = t.cabEnd + 160, y1 = YB - 120, R = (hw * 0.96), zc = t.zr + 80 + R * 0.9;
  B(a, cx - hw * 0.9, y0, t.zr + 60, cx + hw * 0.9, y1, t.zr + 120);
  a.ycyl(y0 + 60, y1 - 60, cx, zc, R, 20);
  a.ell(cx, y0 + 60, zc, R, 110, R, 14, 8); a.ell(cx, y1 - 60, zc, R, 110, R, 14, 8);
  const n = v.comp; for (let k = 0; k <= n; k++) { const y = y0 + 60 + ((y1 - y0 - 120) * k) / n; ring3(a, cx, y, zc, R + 12, 16, 18, 'y'); }
  for (let k = 0; k < n; k++) { const y = y0 + 60 + ((y1 - y0 - 120) * (k + 0.5)) / n; a.cyl(cx, y, zc + R * 0.88, zc + R + 160, 170, 12); a.cyl(cx, y, zc + R + 160, zc + R + 190, 195, 12); a.circ(cx, y, 180, 'EQUIP-DETAIL'); }
  B(a, cx - 90, y0 + 200, zc + R + 20, cx + 90, y1 - 200, zc + R + 50);                              // walkway
  for (const s of [-1, 1]) B(a, cx + s * R * 0.7 - 20, y0 + 200, zc + R * 0.3, cx + s * R * 0.7 + 20, y1 - 200, zc + R * 0.3 + 40);
  B(a, cx - hw * 0.7, YB - 520, t.zr - 30, cx + hw * 0.7, YB - 100, t.zr + 520);                      // valve cabinet
  for (let k = 0; k < v.comp; k++) a.xcyl(cx - 120 + k * 0, cx + 120, YB - 540, t.zr + 80 + k * 90, 28, 8);
  a.tube([[cx + hw * 0.95, t.cabEnd + 180, t.zr + 100], [cx + hw * 0.95, t.cabEnd + 180, zc + R]], [15, 15], 5);  // ladder rail
  a.outline();
  a.log('Added the cab, chassis, round tank with domed ends, ' + v.comp + ' compartments each with a domed manhole, strengthening rings, top walkway, rear valve cabinet with outlets, ladder and ' + (v.rear.length + 1) + ' axles with wheels (plan and 3D).');
}

function mixer(a, v) {
  const { cx, YF, YB, Z0, Z1 } = a, t = truckBase(a, { rear: v.rear, cabL: 1900, cabH: 1550, wr: 500, tw: 290, fa: 1050 });
  const hw = t.hw, y0 = t.cabEnd + 100, y1 = YB - 160, R = hw * 0.92, zl = t.zr + 520, zh = Z1 - R - 30;
  B(a, cx - hw * 0.8, y0, t.zr + 60, cx + hw * 0.8, y1, t.zr + 180);
  const pts = [0, 0.12, 0.3, 0.5, 0.75, 0.95, 1].map((f) => [cx, y1 - 200 - (y1 - y0 - 200) * (1 - f) * 1, 0]);
  const L = y1 - 120 - (y0 + 80), pt = [], rd = [];
  [[0, 0.5], [0.08, 0.88], [0.25, 1], [0.55, 1], [0.8, 0.9], [0.95, 0.5], [1, 0.34]].forEach(([f, k]) => { pt.push([cx, y0 + 80 + L * f, zh - (zh - (t.zr + 400 + R)) * (1 - f)]); rd.push(R * k); });
  a.tube(pt, rd, 20);
  a.tube([[cx, y0 + 60, pt[0][2] - 100], [cx, y0 + 60, t.zr + 180]], [60, 60], 8);                      // drum support
  a.tube([[cx, y1 - 250, pt[5][2] - 20], [cx, y1 - 250, t.zr + 180]], [70, 70], 8); a.box(cx - hw * 0.5, y1 - 330, t.zr + 120, cx + hw * 0.5, y1 - 170, t.zr + 260);
  for (let k = 0; k < 5; k++) { const f = 0.15 + k * 0.15, c = pt[1 + (k % 4)]; ring3(a, cx, y0 + 80 + L * f, zh - (zh - (t.zr + 400 + R)) * (1 - f), R * (k % 2 ? 1.01 : 1.02), 14, 18, 'y'); }
  a.tube([[cx - R * 0.5, y1 - 60, pt[6][2] + 40], [cx - R * 0.7, y1 + 120, pt[6][2] - 400], [cx - R * 0.7, y1 + 520, pt[6][2] - 700]], [100, 90, 60], 8);   // chute
  a.tube([[cx + hw * 0.88, y0 + 200, t.zr + 120], [cx + hw * 0.88, y0 + 200, Z1 - 200]], [18, 18], 5);          // ladder
  if (v.tank) a.ycyl(y0 + 40, y0 + 900, cx + hw * 0.55, t.zr + 520, 190, 12);
  a.outline();
  a.log('Added the cab and chassis, the tilted mixing drum with a conical nose and ring bands, drum support and cradle, discharge chute, ladder' + (v.tank ? ', water tank' : '') + ' and ' + (v.rear.length + 1) + ' axles with wheels (plan and 3D).');
}

function flatbed(a, v) {
  const { cx, YF, YB, Z0, Z1 } = a, t = truckBase(a, { rear: v.rear, cabL: v.cabL ?? 1800, cabH: 1500, wr: v.wr, tw: v.tw, fa: 950, dual: v.dual });
  const hw = t.hw, y0 = t.cabEnd + 100, y1 = YB, zb = t.zr + 80;
  B(a, cx - hw, y0, zb, cx + hw, y1, zb + 90);
  for (let k = 0; k <= 8; k++) { const y = y0 + (y1 - y0) * k / 8; for (const s of [-1, 1]) B(a, cx + s * hw - 14, y - 18, zb + 90, cx + s * hw + 14, y + 18, zb + 90 + (v.walls ? v.walls : 90)); }
  if (v.walls) { for (const s of [-1, 1]) B(a, cx + s * hw - 12, y0, zb + 90, cx + s * hw + 12, y1, zb + 90 + v.walls); B(a, cx - hw, y1 - 24, zb + 90, cx + hw, y1, zb + 90 + v.walls); }
  B(a, cx - hw, y0, zb + 90, cx + hw, y0 + 50, zb + 90 + 1050);                                       // headboard
  if (v.crane) { a.cyl(cx + hw * 0.5, y0 + 450, zb + 90, zb + 1050, 160, 12); a.tube([[cx + hw * 0.5, y0 + 450, zb + 1000], [cx + hw * 0.1, y0 + 2100, zb + 1500], [cx - hw * 0.4, y0 + 3000, zb + 1400]], [90, 75, 50], 10); a.tube([[cx + hw * 0.5, y0 + 450, zb + 700], [cx + hw * 0.3, y0 + 1400, zb + 1250]], [40, 40], 8); a.cyl(cx - hw * 0.4, y0 + 3000, zb + 1000, zb + 1400, 20, 6); a.xcyl(cx - hw * 0.4 - 60, cx - hw * 0.4 + 60, y0 + 3000, zb + 960, 45, 8); }
  if (v.lift) { B(a, cx - hw * 0.95, y1, zb + 20, cx + hw * 0.95, y1 + 80, zb + 130); a.tube([[cx - hw * 0.5, y1 - 150, zb], [cx - hw * 0.5, y1 + 60, zb - 220]], [30, 30], 6); }
  a.outline();
  a.log('Added the cab and chassis, flat deck with stake pockets, headboard' + (v.walls ? ', drop sides and tailgate' : '') + (v.crane ? ', a slewing loader crane with a boom and hoist' : '') + (v.lift ? ', a tail-lift platform' : '') + ' and ' + (v.rear.length + 1) + ' axles with wheels (plan and 3D).');
}

function forklift(a, v) {
  const { cx, YF, YB, Z0, Z1, W, D, H } = a, hw = W / 2, zf = Z0 + H * 0.12;
  const fwx = hw * 0.78, my = YF + v.fork + 70;
  // body: chassis + counterweight
  B(a, cx - fwx, YF + v.fork + 200, Z0 + H * 0.12, cx + fwx, YB - 40, Z0 + H * 0.36);
  prismX(a, [[YB - 760, Z0 + H * 0.36], [YB, Z0 + H * 0.3], [YB, Z0 + H * 0.52], [YB - 260, Z0 + H * 0.56]], cx - fwx, cx + fwx);    // counterweight
  B(a, cx - fwx * 0.9, YF + v.fork + 260, Z0 + H * 0.36, cx + fwx * 0.9, YF + v.fork + 900, Z0 + H * 0.46);
  B(a, cx - fwx * 0.75, YF + v.fork + 940, Z0 + H * 0.36, cx + fwx * 0.75, YB - 700, Z0 + H * 0.5);                 // seat base
  B(a, cx - 200, YF + v.fork + 980, Z0 + H * 0.5, cx + 200, YF + v.fork + 1380, Z0 + H * 0.56);                     // seat
  B(a, cx - 200, YF + v.fork + 1340, Z0 + H * 0.56, cx + 200, YF + v.fork + 1400, Z0 + H * 0.74);                   // backrest
  a.tube([[cx, YF + v.fork + 700, Z0 + H * 0.46], [cx, YF + v.fork + 780, Z0 + H * 0.64]], [22, 22], 6); a.cyl(cx, YF + v.fork + 790, Z0 + H * 0.64, Z0 + H * 0.65, 140, 14);   // steering wheel
  // overhead guard
  for (const s of [-1, 1]) for (const yy of [YF + v.fork + 360, YB - 780]) a.tube([[cx + s * fwx * 0.85, yy, Z0 + H * 0.46], [cx + s * fwx * 0.85, yy, Z1 - 40]], [22, 22], 6);
  for (let k = 0; k < 5; k++) B(a, cx - fwx * 0.9 + k * fwx * 0.45, YF + v.fork + 330, Z1 - 55, cx - fwx * 0.9 + k * fwx * 0.45 + 40, YB - 750, Z1 - 20);
  B(a, cx - fwx * 0.9, YF + v.fork + 330, Z1 - 30, cx + fwx * 0.9, YF + v.fork + 360, Z1); B(a, cx - fwx * 0.9, YB - 780, Z1 - 30, cx + fwx * 0.9, YB - 750, Z1);
  // mast
  const mh = Z0 + H * v.mast;
  for (const s of [-1, 1]) { B(a, cx + s * 330 - 45, my - 40, Z0 + 60, cx + s * 330 + 45, my + 90, mh); B(a, cx + s * 245 - 40, my - 30, Z0 + 60, cx + s * 245 + 40, my + 70, mh - 200); }
  B(a, cx - 330, my - 30, mh - 60, cx + 330, my + 80, mh); a.ycyl(my + 100, my + 180, cx, Z0 + 500, 55, 10); a.tube([[cx, my + 100, Z0 + 120], [cx, my + 100, mh - 300]], [45, 45], 8);
  // carriage + forks
  B(a, cx - 340, my - 70, Z0 + 140, cx + 340, my - 30, Z0 + 140 + 700);
  for (let k = 0; k < 3; k++) B(a, cx - 330, my - 72, Z0 + 190 + k * 260, cx + 330, my - 58, Z0 + 210 + k * 260);
  for (const s of [-1, 1]) { B(a, cx + s * 260 - 55, my - 100, Z0 + 140, cx + s * 260 + 55, my - 40, Z0 + 700); B(a, cx + s * 260 - 55, YF, Z0 + 140, cx + s * 260 + 55, my - 40, Z0 + 195); }
  // wheels
  const dr = v.wr, tw = v.tw;
  for (const s of [-1, 1]) { wheel(a, cx + s * (fwx - tw / 2 + 60), my + 100, dr, tw, { z: Z0 + dr }); wheel(a, cx + s * (fwx - tw / 2 + 40), YB - 520, dr * 0.8, tw * 0.8, { z: Z0 + dr * 0.8 }); }
  a.outline(); a.line(cx - fwx, my, cx + fwx, my, 'EQUIP-DETAIL');
  a.log('Added the chassis, counterweight, seat, steering wheel, overhead guard, two-stage mast with chains and ram, carriage, forks and four wheels (plan and 3D).');
}

function kart(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, hw = W / 2, r = v.wr, tw = r * 0.9, Y = (f) => YF + D * f;
  for (const s of [-1, 1]) { a.tube([[cx + s * hw * 0.45, Y(0.08), Z0 + 100], [cx + s * hw * 0.55, Y(0.4), Z0 + 100], [cx + s * hw * 0.55, Y(0.85), Z0 + 100], [cx + s * hw * 0.3, Y(0.96), Z0 + 100]], [18, 18, 18, 18], 6); }
  a.tube([[cx - hw * 0.45, Y(0.08), Z0 + 100], [cx + hw * 0.45, Y(0.08), Z0 + 100]], [18, 18], 6); a.tube([[cx - hw * 0.3, Y(0.96), Z0 + 100], [cx + hw * 0.3, Y(0.96), Z0 + 100]], [18, 18], 6);
  B(a, cx - hw * 0.5, Y(0.2), Z0 + 80, cx + hw * 0.5, Y(0.55), Z0 + 110);                       // floor pan
  for (const s of [-1, 1]) { a.tube([[cx + s * hw * 0.52, Y(0.4), Z0 + 100], [cx + s * hw * 0.55, Y(0.46), Z0 + 330]], [16, 16], 6); a.tube([[cx + s * hw * 0.55, Y(0.46), Z0 + 330], [cx + s * hw * 0.55, Y(0.78), Z0 + 330]], [16, 16], 6); }
  prismX(a, [[Y(0.5), Z0 + 150], [Y(0.7), Z0 + 150], [Y(0.7), Z0 + 330], [Y(0.62), Z0 + 560], [Y(0.5), Z0 + 560]], cx - hw * 0.36, cx + hw * 0.36);   // bucket seat
  B(a, cx - hw * 0.28, Y(0.77), Z0 + 160, cx + hw * 0.28, Y(0.9), Z0 + 430);                       // engine
  a.cyl(cx + hw * 0.18, Y(0.83), Z0 + 430, Z0 + 520, 55, 8);
  a.tube([[cx, Y(0.24), Z0 + 110], [cx, Y(0.3), Z0 + 420]], [18, 18], 6); a.cyl(cx, Y(0.3), Z0 + 420, Z0 + 440, 140, 14);  // steering
  B(a, cx - hw * 0.35, Y(0.04), Z0 + 150, cx + hw * 0.35, Y(0.16), Z0 + 260);                       // nose fairing
  a.tube([[cx - hw * 0.95, Y(0.12), Z0 + 230], [cx - hw * 0.95, Y(0.04), Z0 + 230], [cx + hw * 0.95, Y(0.04), Z0 + 230], [cx + hw * 0.95, Y(0.12), Z0 + 230]], [22, 22, 22, 22], 6);   // bumper
  for (const s of [-1, 1]) { B(a, cx + s * hw * 0.68 - 120, Y(0.38), Z0 + 160, cx + s * hw * 0.68 + 120, Y(0.62), Z0 + 330); wheel(a, cx + s * (hw - tw / 2 - 20), Y(0.16), r * 0.9, tw * 0.9, { z: Z0 + r * 0.9 }); wheel(a, cx + s * (hw - tw / 2 - 20), Y(0.84), r, tw * 1.15, { z: Z0 + r }); }
  a.xcyl(cx - hw * 0.9, cx + hw * 0.9, Y(0.84), Z0 + r, 20, 8);
  a.outline();
  a.log('Added the tube frame, bucket seat, floor pan, steering wheel and column, rear engine, side pods, bumpers and four wheels (plan and 3D).');
}

// ====================================================================================== components
/** a bare alloy rim, axis along y, standing on its rim, on two foot blocks */
function rim(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, R = H / 2 - 6, z = Z0 + H / 2, ym = (YF + YB) / 2, bd = D * 0.5;
  ring3(a, cx, ym - D * 0.36, z, R * 0.95, R * 0.07, 24, 'y'); ring3(a, cx, ym + D * 0.36, z, R * 0.95, R * 0.07, 24, 'y');   // outer lips
  a.tube([[cx, ym - D * 0.4, z], [cx, ym - D * 0.3, z], [cx, ym + D * 0.3, z], [cx, ym + D * 0.4, z]], [R * 0.99, R * 0.9, R * 0.9, R * 0.99], 28);
  a.tube([[cx, ym - D * 0.5, z], [cx, ym - D * 0.1, z]], [R * 0.2, R * 0.2], 12); a.tube([[cx, ym - D * 0.5, z], [cx, ym - D * 0.46, z]], [R * 0.2, R * 0.12], 12);
  for (let k = 0; k < v.spokes; k++) { const t = (k / v.spokes) * TAU; for (const dt of v.twin ? [-0.07, 0.07] : [0]) { const c = m.cos(t + dt), sn = m.sin(t + dt); a.tube([[cx + c * R * 0.18, ym - D * 0.42, z + sn * R * 0.18], [cx + c * R * 0.55, ym - D * 0.36, z + sn * R * 0.55], [cx + c * R * 0.88, ym - D * 0.2, z + sn * R * 0.88]], [R * 0.07, R * 0.06, R * 0.05], 5); } }
  for (let k = 0; k < v.studs; k++) { const t = (k / v.studs) * TAU; a.ycyl(ym - D * 0.52, ym - D * 0.4, cx + m.cos(t) * R * 0.3, z + m.sin(t) * R * 0.3, R * 0.03, 6); }
  for (const s of [-1, 1]) B(a, cx + s * R * 0.25 - 40, YF + 20, Z0, cx + s * R * 0.25 + 40, YB - 20, Z0 + 12);
  a.rect(cx - R * 0.95, YF + D * 0.1, cx + R * 0.95, YB - D * 0.1, 'EQUIP'); a.circ(cx, ym, R * 0.2, 'EQUIP-DETAIL');
  a.log('Added the barrel with both lips, the spoke set, the hub bore and stud holes, on two foot blocks (plan and 3D).');
}

function oilFilter(a, v) {
  const { cx, cy, Z0, W, H } = a, R = W / 2 * 0.92, ym = cy;
  a.cyl(cx, ym, Z0 + 14, Z0 + H - R * 0.35, R, 24); a.ell(cx, ym, Z0 + H - R * 0.35, R, R, R * 0.35, 18, 8);
  a.cyl(cx, ym, Z0, Z0 + 14, R * 1.03, 24);
  for (let k = 0; k < 4; k++) ring3(a, cx, ym, Z0 + H * (0.35 + k * 0.1), R + 3, 3, 20, 'z');
  a.cyl(cx, ym, Z0 + 14, Z0 + H * 0.2, R * 0.55, 14);
  for (let k = 0; k < 8; k++) { const t = (k / 8) * TAU; a.cyl(cx + m.cos(t) * R * 0.78, ym + m.sin(t) * R * 0.78, Z0, Z0 + 4, R * 0.07, 6); }
  a.circ(cx, ym, R, 'EQUIP'); a.circ(cx, ym, R * 0.55, 'EQUIP-DETAIL'); a.circ(cx, ym, R * 0.2, 'EQUIP-DETAIL');
  if (v.wrench) { B(a, cx - R * 0.8, ym - R * 0.8, Z0 + H - 10, cx + R * 0.8, ym - R * 0.5, Z0 + H); }
  a.log('Added the ribbed canister with a domed top, base plate with gasket ring, centre thread boss and inlet holes (plan and 3D).');
}

function airBox(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a;
  if (v.round) {
    const R = m.min(W, D) / 2 * 0.9, ym = (YF + YB) / 2;
    a.cyl(cx, ym, Z0 + H * 0.05, Z0 + H * 0.82, R, 24); a.cyl(cx, ym, Z0 + H * 0.82, Z0 + H * 0.9, R * 0.85, 20); a.cone(cx, ym, Z0 + H * 0.9, Z0 + H, R * 0.85, R * 0.4, 16);
    for (let k = 0; k < 3; k++) ring3(a, cx, ym, Z0 + H * (0.25 + k * 0.2), R + 4, 4, 20, 'z');
    a.xcyl(cx + R * 0.5, cx + W / 2 - 4, ym, Z0 + H * 0.4, R * 0.28, 12);
    for (const s of [-1, 1]) B(a, cx + s * R - 8, ym - 20, Z0 + H * 0.3, cx + s * R + 12, ym + 20, Z0 + H * 0.7);
    a.circ(cx, ym, R, 'EQUIP');
  } else {
    B(a, cx - W * 0.45, YF + D * 0.1, Z0 + H * 0.05, cx + W * 0.45, YB - D * 0.1, Z0 + H * 0.5);
    B(a, cx - W * 0.46, YF + D * 0.08, Z0 + H * 0.5, cx + W * 0.46, YB - D * 0.08, Z0 + H * 0.64);
    for (let k = 0; k < 5; k++) B(a, cx - W * 0.4, YF + D * 0.1, Z0 + H * 0.64 + k * 4, cx + W * 0.4, YB - D * 0.1, Z0 + H * 0.64 + k * 4 + 3);
    for (const s of [-1, 1]) for (const y of [YF + D * 0.2, YB - D * 0.2]) { a.tube([[cx + s * W * 0.46, y, Z0 + H * 0.52], [cx + s * W * 0.46, y, Z0 + H * 0.66]], [7, 7], 5); }
    a.tube([[cx - W * 0.45, (YF + YB) / 2, Z0 + H * 0.3], [cx - W * 0.5, (YF + YB) / 2, Z0 + H * 0.3]], [D * 0.18, D * 0.18], 12); a.xcyl(cx - W * 0.5, cx - W * 0.5 + (v.duct ?? 120), (YF + YB) / 2, Z0 + H * 0.3, D * 0.2, 12);
    a.ycyl(YB - D * 0.1, YB, cx + W * 0.2, Z0 + H * 0.3, D * 0.14, 12);
    a.rect(cx - W * 0.45, YF + D * 0.1, cx + W * 0.45, YB - D * 0.1);
    B(a, cx - W * 0.1, YF + D * 0.1, Z0 + H * 0.55, cx + W * 0.1, YF + D * 0.1 + 24, Z0 + H * 0.7);   // sensor housing
  }
  a.outline('EQUIP-DETAIL');
  a.log('Added the housing with lid and clamps, the filter element ribs, inlet duct and outlet pipe (plan and 3D).');
}

function alternator(a, v) {
  const { cx, cy, Z0, W, D, H } = a, zc = Z0 + H * 0.5, R = H * 0.42, x0 = a.X0 + 140, x1 = a.X1 - 10;
  a.xcyl(x0 + 60, x1 - 70, cy, zc, R, 22); a.xcyl(x0, x0 + 60, cy, zc, R * 0.92, 20); a.xcyl(x1 - 70, x1, cy, zc, R * 0.9, 20);
  for (let k = 0; k < 12; k++) { const t = (k / 12) * TAU; a.xcyl(x0 + 6, x0 + 56, cy + m.cos(t) * R * 0.75, zc + m.sin(t) * R * 0.75, 9, 5); }   // vent slots
  for (let k = 0; k < 3; k++) B(a, x0 + 90 + k * ((x1 - x0 - 260) / 2), cy - R * 0.1, zc + R * 0.99, x0 + 90 + k * ((x1 - x0 - 260) / 2) + 14, cy + R * 0.1, zc + R * 1.04);
  a.xcyl(x0 - 30, x0, cy, zc, R * 0.22, 10); a.xcyl(x0 - 120, x0 - 30, cy, zc, R * 0.5, 16); a.xcyl(x0 - 130, x0 - 120, cy, zc, R * 0.3, 10);   // shaft, pulley
  for (let k = 0; k < 5; k++) a.xcyl(x0 - 118 + k * 18, x0 - 112 + k * 18, cy, zc, R * 0.54, 16);
  for (const [xx, zz, s] of [[x0 + 20, -1, 1], [x1 - 40, -1, 1]]) { B(a, xx, cy - R * 0.3, Z0 + 4, xx + 30, cy + R * 0.3, zc - R * 0.3); a.ycyl(cy - R * 0.6, cy + R * 0.6, xx + 15, Z0 + 20, 14, 8); }
  B(a, x1 - 20, cy - R * 0.5, zc - R * 0.5, x1 + 0.1, cy + R * 0.5, zc + R * 0.5);
  B(a, x1 - 120, cy + R * 0.3, zc + R * 0.7, x1 - 40, cy + R * 0.8, zc + R * 1.1);               // regulator
  a.cyl(x1 - 80, cy - R * 0.1, zc + R * 0.9, zc + R * 1.25, 10, 8);                              // B+ stud
  a.rect(x0 - 130, cy - R, x1, cy + R, 'EQUIP');
  a.log('Added the two end frames with vent slots, the stator barrel, mounting lugs, shaft with a ribbed pulley, rear cover, regulator and the output stud (plan and 3D).');
}

function starter(a, v) {
  const { cx, cy, Z0, W, D, H } = a, R = H * 0.3, zc = Z0 + R + 6, x0 = a.X0 + 80;
  const x1 = a.X1 - 10;
  a.xcyl(x0 + W * 0.2, x1 - W * 0.05, cy + D * 0.1, zc, R, 20); a.xcyl(x1 - W * 0.05, x1, cy + D * 0.1, zc, R * 0.8, 16);
  a.tube([[x0 + W * 0.2, cy + D * 0.1, zc], [x0 + W * 0.1, cy + D * 0.1, zc], [x0 + 20, cy + D * 0.1, zc]], [R * 0.9, R * 0.55, R * 0.4], 16);
  B(a, x0, cy - D * 0.4, Z0, x0 + 20, cy + D * 0.4, zc + R);                                   // flange
  a.xcyl(x0 - 30, x0, cy + D * 0.1, zc, R * 0.25, 10); a.xcyl(x0 - 70, x0 - 30, cy + D * 0.1, zc, R * 0.33, 12);     // pinion
  a.xcyl(x0 + W * 0.28, x1 - W * 0.18, cy - D * 0.25, zc + R * 0.75, R * 0.55, 16); // solenoid
  a.xcyl(x1 - W * 0.18, x1 - W * 0.1, cy - D * 0.25, zc + R * 0.75, R * 0.5, 14);
  a.cyl(x1 - W * 0.2, cy - D * 0.25, zc + R * 1.25, zc + R * 1.6, 10, 8); a.cyl(x1 - W * 0.12, cy - D * 0.25, zc + R * 1.2, zc + R * 1.5, 7, 8);
  a.ycyl(cy - D * 0.45, cy + D * 0.45, x0 + 8, zc - R * 0.9, 18, 8);
  a.rect(x0 - 70, cy - D * 0.4, x1, cy + D * 0.4, 'EQUIP');
  a.log('Added the drive housing with mounting flange, pinion, main barrel with end cap, solenoid with terminals and studs (plan and 3D).');
}

function waterPump(a, v) {
  const { cx, cy, Z0, W, D, H } = a, zc = Z0 + H * 0.5, R = m.min(D, H) * 0.42;
  a.ycyl(cy - D * 0.3, cy + D * 0.1, cx, zc, R, 22); a.ell(cx, cy - D * 0.3, zc, R * 1.05, D * 0.1, R * 1.05, 16, 8);
  a.ycyl(cy + D * 0.1, cy + D * 0.28, cx, zc, R * 0.65, 16); a.ycyl(cy + D * 0.28, cy + D * 0.45, cx, zc, R * 0.18, 10);
  a.ycyl(cy + D * 0.4, cy + D * 0.5, cx, zc, R * 0.68, 18);
  for (let k = 0; k < 6; k++) a.ycyl(cy + D * 0.4 + 4, cy + D * 0.4 + 8, cx + m.cos(k / 6 * TAU) * R * 0.45, zc + m.sin(k / 6 * TAU) * R * 0.45, 7, 6);
  a.xcyl(cx - W * 0.46, cx - R * 0.5, cy - D * 0.3, zc + R * 0.1, R * 0.38, 14);     // inlet
  a.cyl(cx + R * 0.7, cy - D * 0.05, zc + R * 0.4, zc + R * 1.35, R * 0.28, 12);
  for (const s of [-1, 1]) { B(a, cx + s * R * 0.98 - 14, cy - D * 0.3, zc - R * 0.3, cx + s * R * 0.98 + 14, cy + D * 0.1, zc + R * 0.3); a.ycyl(cy - D * 0.3, cy + D * 0.1, cx + s * R * 0.95, zc - R * 0.15, 8, 6); }
  a.circ(cx, cy - D * 0.1, R, 'EQUIP'); a.rect(cx - W / 2 * 0.95, cy - D * 0.4, cx + W / 2 * 0.95, cy + D * 0.5, 'EQUIP-DETAIL');
  B(a, cx - 70, cy - D * 0.35, Z0, cx + 70, cy + D * 0.2, Z0 + H * 0.12);
  a.log('Added the volute housing with flat cover, bearing neck, pulley flange with bolts, curved inlet pipe, outlet stub, mounting lugs and a base block (plan and 3D).');
}

function silencer(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, zc = Z0 + H * 0.5, ym = (YF + YB) / 2, bl = D * 0.52, rx = W * 0.5 * 0.92, rz = H * 0.5 * 0.9;
  const st = [-1, -0.9, 0.9, 1].map((f) => ({ y: ym + f * bl / 2, x: cx, rx: rx * (m.abs(f) > 0.95 ? 0.7 : 1), z0: zc - rz * (m.abs(f) > 0.95 ? 0.7 : 1), z1: zc + rz * (m.abs(f) > 0.95 ? 0.7 : 1) }));
  sup(a, st, { seg: 22, n: v.oval ? 2 : 2 });
  planOf(a, st);
  a.ycyl(YF + 4, ym - bl / 2 + 20, cx, zc + (v.offset ?? 0), W * 0.07, 12); a.ycyl(ym + bl / 2 - 20, YB - 4, cx, zc + (v.offset ?? 0), W * 0.07, 12);
  if (v.dual) { a.ycyl(ym + bl / 2 - 20, YB - 4, cx - rx * 0.5, zc, W * 0.06, 12); a.ycyl(ym + bl / 2 - 20, YB - 4, cx + rx * 0.5, zc, W * 0.06, 12); }
  for (const f of [-0.6, 0.6]) { a.tube([[cx, ym + f * bl / 2, zc + rz], [cx, ym + f * bl / 2, zc + rz + 30]], [10, 10], 5); a.tube([[cx - 20, ym + f * bl / 2, zc + rz + 30], [cx + 20, ym + f * bl / 2, zc + rz + 30]], [7, 7], 5); }
  for (const f of [-0.2, 0.2]) { const pts = []; for (let k = 0; k <= 22; k++) { const t = (k / 22) * TAU; pts.push([cx + m.cos(t) * rx * 1.01, ym + f * bl / 2, zc + m.sin(t) * rz * 1.01]); } a.tube(pts, pts.map(() => 4), 5); }
  if (v.shield) B(a, cx - rx * 0.85, ym - bl / 2 * 0.7, zc + rz * 0.92, cx + rx * 0.85, ym + bl / 2 * 0.7, zc + rz * 1.02);
  B(a, cx - 60, YF + 10, Z0, cx + 60, YF + 90, Z0 + 20);
  for (const s of [-1, 1]) B(a, cx + s * rx * 0.5 - 10, ym - bl * 0.4, Z0, cx + s * rx * 0.5 + 10, ym + bl * 0.4, zc - rz * 0.8);
  a.line(cx - W * 0.5, ym - bl / 2, cx + W * 0.5, ym - bl / 2, 'EQUIP-DETAIL'); a.line(cx - W * 0.5, ym + bl / 2, cx + W * 0.5, ym + bl / 2, 'EQUIP-DETAIL');
  a.log('Added the lofted shell with end caps, inlet and outlet pipes, seam rings, hanger brackets' + (v.shield ? ', a heat shield' : '') + (v.dual ? ', twin tail pipes' : '') + ' and two feet (plan and 3D).');
}

function brakeDrum(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, R = H / 2 * 0.94, z = Z0 + H / 2, ym = (YF + YB) / 2;
  a.ycyl(ym - D * 0.1, ym + D * 0.5, cx, z, R, 26); a.ycyl(ym - D * 0.12, ym - D * 0.1, cx, z, R * 1.04, 26);
  a.tube([[cx, ym - D * 0.5, z], [cx, ym - D * 0.1, z]], [R * 0.45, R * 0.5], 18);
  for (let k = 0; k < v.fins; k++) ring3(a, cx, ym + D * 0.05 + k * (D * 0.38 / v.fins), z, R * 1.01, 4, 24, 'y');
  for (let k = 0; k < v.studs; k++) { const t = (k / v.studs) * TAU; a.ycyl(ym - D * 0.62, ym - D * 0.1, cx + m.cos(t) * R * 0.32, z + m.sin(t) * R * 0.32, R * 0.04, 6); }
  a.ycyl(ym - D * 0.55, ym - D * 0.4, cx, z, R * 0.14, 10);
  for (const s of [-1, 1]) B(a, cx + s * R * 0.4 - 40, YF + 4, Z0, cx + s * R * 0.4 + 40, YB - 4, Z0 + 10);
  a.rect(cx - R, ym - D * 0.12, cx + R, ym + D * 0.5, 'EQUIP'); a.circ(cx, ym, R * 0.32, 'EQUIP-DETAIL');
  a.log('Added the drum with its cooling rings and wear lip, the hub flange with wheel studs and centre pilot, resting on two blocks (plan and 3D).');
}

function headlamp(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, zc = Z0 + H / 2;
  const unit = (x, w, h, round) => {
    if (round) { a.ycyl(YF + D * 0.05, YB - D * 0.1, x, zc, h / 2, 22); a.ycyl(YF, YF + D * 0.08, x, zc, h / 2 * 1.06, 22); a.ell(x, YB - D * 0.1, zc, h / 2, D * 0.35, h / 2, 14, 8); a.ell(x, YF + D * 0.3, zc, h * 0.28, D * 0.2, h * 0.28, 12, 8); a.circ(x, (YF + YB) / 2, h / 2, 'EQUIP'); }
    else { B(a, x - w / 2, YF + D * 0.05, zc - h / 2, x + w / 2, YB - D * 0.3, zc + h / 2); B(a, x - w / 2 - 6, YF, zc - h / 2 - 6, x + w / 2 + 6, YF + D * 0.1, zc + h / 2 + 6); a.ell(x, YB - D * 0.3, zc, w / 2, D * 0.25, h / 2, 14, 8); B(a, x - w * 0.4, YF + D * 0.1, zc - h * 0.12, x + w * 0.4, YF + D * 0.3, zc + h * 0.12); a.rect(x - w / 2, YF, x + w / 2, YB - D * 0.1, 'EQUIP'); }
    for (const s of [-1, 1]) { B(a, x + s * (round ? h / 2 : w / 2) - 14, YB - D * 0.4, zc - 18, x + s * (round ? h / 2 : w / 2) + 14, YB - D * 0.1, zc + 18); }
    a.cyl(x, YB - D * 0.05, zc + (round ? h / 2 : h / 2) - 4, zc + h / 2 + 22, 9, 6); a.xcyl(x - 8, x + 8, YB - D * 0.05, zc - h / 2 - 12, 8, 6);   // adjusters
  };
  if (v.pair) { unit(cx - W * 0.25, W * 0.4, H * 0.7, true); unit(cx + W * 0.25, W * 0.4, H * 0.7, true); B(a, cx - W * 0.05, YB - D * 0.2, zc - 20, cx + W * 0.05, YB - D * 0.1, zc + 20); }
  else unit(cx, v.round ? H * 0.85 : W * 0.9, v.round ? H * 0.85 : H * 0.7, v.round);
  B(a, cx - W * 0.2, YB - D * 0.1, Z0 + 4, cx + W * 0.2, YB, zc - H * 0.2);                       // connector block
  a.log('Added the housing and rim, the lens with reflector cavity and inner lamp, side clips, back connector block and the two adjuster screws (plan and 3D).');
}

function cvAxle(a, v) {
  const { cx, cy, Z0, W, H } = a, zc = Z0 + H * 0.5, x0 = a.X0, x1 = a.X1, R = H * 0.28, L = x1 - x0;
  a.xcyl(x0 + L * 0.2, x1 - L * 0.22, cy, zc, v.shaft, 10);
  a.xcyl(x0, x0 + L * 0.12, cy, zc, R * 1.0, 18); a.tube([[x0 + L * 0.12, cy, zc], [x0 + L * 0.2, cy, zc]], [R * 0.9, R * 0.4], 14);
  for (let k = 0; k < 6; k++) a.tube([[x0 + L * (0.13 + k * 0.012), cy, zc], [x0 + L * (0.13 + k * 0.012 + 0.006), cy, zc]], [R * (0.85 - k * 0.08), R * (0.85 - k * 0.08)], 14);
  const j = x1 - L * 0.1; a.xcyl(j, x1, cy, zc, R * 0.78, 16); a.xcyl(x1 - 8, x1, cy, zc, R * 0.88, 16);
  a.tube([[x1 - L * 0.2, cy, zc], [x1 - L * 0.14, cy, zc], [x1 - L * 0.1, cy, zc]], [R * 0.5, R * 0.75, R * 0.8], 14);
  for (let k = 0; k < 5; k++) ring3(a, x1 - L * 0.215 + k * L * 0.012, cy, zc, R * (0.5 + k * 0.05), 3, 16, 'x');
  a.tube([[x1 - L * 0.22, cy, zc], [x1 - L * 0.1, cy, zc]], [R * 0.3, R * 0.3], 10);
  for (let k = 0; k < 6; k++) { const t = (k / 6) * TAU; a.xcyl(x1, x1 + 12, cy + m.cos(t) * R * 0.5, zc + m.sin(t) * R * 0.5, 7, 6); }
  for (const f of [0.2, 0.8]) B(a, x0 + L * f - 40, cy - R, Z0, x0 + L * f + 40, cy + R, zc - R * 0.6);
  a.rect(x0, cy - R, x1 + 12, cy + R, 'EQUIP');
  a.log('Added the splined shaft, the two rubber boots with ribs and clamps, the outer and inner joint housings, the flange studs and two support cradles (plan and 3D).');
}

function shock(a, v) {
  const { cx, cy, Z0, W, H } = a, R = v.reservoir ? W * 0.17 : v.spring ? W * 0.24 : W * 0.3, rr = R * 0.5, b = H;
  a.cyl(cx, cy, Z0 + b * 0.04, Z0 + b * 0.56, R, 18); a.cyl(cx, cy, Z0 + b * 0.5, Z0 + b * 0.96, rr, 12);
  a.cyl(cx, cy, Z0 + b * 0.96, Z0 + b * 0.99, R * 0.5, 12);
  a.cone(cx, cy, Z0 + b * 0.56, Z0 + b * 0.62, R, R * 0.6, 14);
  a.xcyl(cx - R * 1.1, cx + R * 1.1, cy, Z0 + b * 0.03, R * 0.55, 14); a.xcyl(cx - R * 1.1, cx + R * 1.1, cy, Z0 + b * 0.03, R * 0.25, 10);
  a.xcyl(cx - R * 1.1, cx + R * 1.1, cy, Z0 + b * 0.985, R * 0.45, 14);
  B(a, cx - R * 0.2, cy - R * 0.5, Z0 + b * 0.88, cx + R * 0.2, cy + R * 0.5, Z0 + b * 0.99);
  if (v.reservoir) { a.cyl(cx + R * 2.1, cy, Z0 + b * 0.14, Z0 + b * 0.5, R * 0.7, 14); a.tube([[cx + R * 0.9, cy, Z0 + b * 0.4], [cx + R * 1.6, cy, Z0 + b * 0.4], [cx + R * 2.1, cy, Z0 + b * 0.3]], [8, 8, 8], 6); B(a, cx + R * 0.9, cy - 14, Z0 + b * 0.36, cx + R * 1.3, cy + 14, Z0 + b * 0.44); a.cyl(cx + R * 2.1, cy, Z0 + b * 0.5, Z0 + b * 0.54, R * 0.5, 10); }
  if (v.spring) { for (let k = 0; k < 6; k++) { const z = Z0 + b * (0.24 + k * 0.1); a.tube([[cx - R * 1.9, cy, z], [cx + R * 1.9, cy, z + b * 0.045]], [5, 5], 5); } for (const z of [Z0 + b * 0.2, Z0 + b * 0.82]) a.cyl(cx, cy, z, z + 5, R * 2, 16); }
  a.circ(cx, cy, R, 'EQUIP'); if (v.reservoir) a.circ(cx + R * 2.1, cy, R * 0.7, 'EQUIP'); if (v.spring) a.circ(cx, cy, R * 2, 'EQUIP-DETAIL');
  a.log('Added the damper body with end caps, the piston rod, both eye mounts with bushes' + (v.reservoir ? ', a remote reservoir with hose' : '') + (v.spring ? ', a coil spring on its seats' : '') + ' (plan and 3D).');
}

function cylHead(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, n = v.cyl, L = W * 0.94, x0 = cx - L / 2, p = L / n;
  B(a, x0, YF + D * 0.1, Z0, x0 + L, YB - D * 0.1, Z0 + H * 0.42);                             // head casting
  B(a, x0 - 8, YF + D * 0.08, Z0, x0 + L + 8, YB - D * 0.08, Z0 + H * 0.06);                   // deck face
  B(a, x0 + 40, YF + D * 0.22, Z0 + H * 0.42, x0 + L - 40, YB - D * 0.22, Z0 + H * 0.82);         // cam cover
  for (let k = 0; k < 8; k++) { const x = x0 + 40 + (L - 80) * (k + 0.5) / 8; B(a, x - 6, YF + D * 0.2, Z0 + H * 0.82, x + 6, YB - D * 0.2, Z0 + H * 0.86); }
  for (let k = 0; k < n; k++) { const x = x0 + p * (k + 0.5); a.cyl(x, (YF + YB) / 2, Z0 + H * 0.42, Z0 + H * 0.9, 16, 8); a.cyl(x, (YF + YB) / 2, Z0 + H * 0.9, Z0 + H * 0.97, 24, 10);   // plug well and coil
    a.ycyl(YF, YF + D * 0.1, x - p * 0.18, Z0 + H * 0.2, p * 0.16, 10); a.ycyl(YF, YF + D * 0.1, x + p * 0.18, Z0 + H * 0.2, p * 0.16, 10);
    a.ycyl(YB - D * 0.1, YB, x - p * 0.18, Z0 + H * 0.2, p * 0.13, 10); a.ycyl(YB - D * 0.1, YB, x + p * 0.18, Z0 + H * 0.2, p * 0.13, 10);
    a.circ(x, (YF + YB) / 2, 16, 'EQUIP-DETAIL'); }
  for (let k = 0; k <= n; k++) { const x = x0 + p * k; a.cyl(x, YF + D * 0.14, Z0 + H * 0.42, Z0 + H * 0.46, 22, 8); a.cyl(x, YB - D * 0.14, Z0 + H * 0.42, Z0 + H * 0.46, 22, 8); }
  for (const s of [-1, 1]) B(a, x0 + (s > 0 ? L - 4 : 0), YF + D * 0.2, Z0 + H * 0.1, x0 + (s > 0 ? L + 20 : 4) - (s > 0 ? 0 : 24), YB - D * 0.2, Z0 + H * 0.4);
  a.rect(x0, YF + D * 0.1, x0 + L, YB - D * 0.1);
  a.log('Added the head casting with deck face, ' + n + ' plug wells with coils, the cam cover with ribs, intake and exhaust ports on both sides and the head bolt bosses (plan and 3D).');
}

// ====================================================================================== workshop
function bottleJack(a, v) {
  const { cx, cy, Z0, W, D, H } = a, R = W * 0.2;
  B(a, cx - W * 0.42, cy - D * 0.42, Z0, cx + W * 0.42, cy + D * 0.1, Z0 + H * 0.1);              // base
  a.cyl(cx, cy - D * 0.16, Z0 + H * 0.1, Z0 + H * 0.58, R, 18); a.cyl(cx, cy - D * 0.16, Z0 + H * 0.58, Z0 + H * 0.82, R * 0.6, 14);   // cylinder + ram
  a.cyl(cx, cy - D * 0.16, Z0 + H * 0.82, Z0 + H * 0.92, R * 0.85, 14); a.cyl(cx, cy - D * 0.16, Z0 + H * 0.92, Z0 + H, R * 0.7, 14);   // saddle
  for (let k = 0; k < 6; k++) a.cyl(cx, cy - D * 0.16, Z0 + H * 0.82 + k * 0, Z0 + H * 0.82 + 1, R * 0.62, 6);
  B(a, cx - R * 1.3, cy - D * 0.16 + R, Z0 + H * 0.1, cx + R * 1.3, cy - D * 0.16 + R * 1.9, Z0 + H * 0.4);   // pump block
  a.tube([[cx + R * 0.7, cy - D * 0.16 + R * 1.6, Z0 + H * 0.28], [cx + R * 0.7, cy + D * 0.42, Z0 + H * 0.52]], [R * 0.3, R * 0.2], 8);   // handle
  a.cyl(cx - R * 0.9, cy - D * 0.16 + R * 1.2, Z0 + H * 0.4, Z0 + H * 0.46, R * 0.2, 8);       // release screw
  a.rect(cx - W * 0.42, cy - D * 0.42, cx + W * 0.42, cy + D * 0.1); a.circ(cx, cy - D * 0.16, R, 'EQUIP-DETAIL'); a.line(cx + R * 0.7, cy - D * 0.16 + R * 1.6, cx + R * 0.7, cy + D * 0.42, 'EQUIP-DETAIL');
  a.log('Added the base plate, the pump block with release screw, the cylinder body, ram and serrated saddle, and the lever handle (plan and 3D).');
}

function shelving(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, n = v.levels, bays = v.bays, bw = (W - 80) / bays;
  for (let i = 0; i <= bays; i++) for (const y of [YF + 20, YB - 20]) B(a, a.X0 + 20 + bw * i - 20, y - 20, Z0, a.X0 + 20 + bw * i + 20, y + 20, Z0 + H);
  for (let l = 0; l < n; l++) {
    const z = Z0 + 120 + (H - 240) * l / (n - 1 || 1);
    for (const y of [YF + 30, YB - 30]) B(a, a.X0 + 20, y - 30, z, a.X1 - 20, y + 30, z + 50);
    B(a, a.X0 + 20, YF + 60, z + 50, a.X1 - 20, YB - 60, z + 60);
    const hItem = (H - 240) / (n - 1 || 1) - 110;
    for (let i = 0; i < bays; i++) {
      const x = a.X0 + 20 + bw * (i + 0.5), top = z + 60;
      if (l === n - 1 && n > 1) continue;
      if (v.items === 'tyres') for (let k = 0; k < 3; k++) { a.ycyl(YF + D * (0.3 + k * 0.0) - 0, YB - D * 0.2, x - bw * 0.3 + k * bw * 0.3, top + m.min(hItem, bw * 0.3) * 0.5 + 0, m.min(hItem, bw * 0.3) * 0.5, 14); }
      else if (v.items === 'drums') for (let k = 0; k < 2; k++) a.cyl(x - bw * 0.22 + k * bw * 0.44, (YF + YB) / 2, top, top + m.min(hItem, 880), D * 0.28, 16);
      else { for (let k = 0; k < 3; k++) B(a, x - bw * 0.42 + k * bw * 0.29, YF + D * 0.18, top, x - bw * 0.42 + k * bw * 0.29 + bw * 0.26, YB - D * 0.18, top + hItem * (0.5 + 0.15 * ((k + i) % 3))); }
    }
  }
  for (let i = 0; i < bays; i++) { const x0 = a.X0 + 20 + bw * i, x1 = x0 + bw; a.tube([[x0, YB - 20, Z0 + 140], [x1, YB - 20, Z0 + H - 150]], [8, 8], 4); }
  a.outline(); for (let i = 1; i < bays; i++) a.line(a.X0 + 20 + bw * i, YF, a.X0 + 20 + bw * i, YB, 'EQUIP-DETAIL');
  a.log('Added the uprights, step beams, decking and rear braces for ' + bays + ' bays of ' + n + ' levels, with stored ' + (v.items === 'tyres' ? 'tyres' : v.items === 'drums' ? 'oil drums' : 'part boxes') + ' (plan and 3D).');
}

function compressor(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2;
  if (v.vert) {
    const R = m.min(W, D) * 0.4, zb = Z0 + H * 0.14;
    a.cyl(cx, ym, zb, Z0 + H * 0.72, R, 24); a.ell(cx, ym, zb, R, R, R * 0.2, 16, 6); a.ell(cx, ym, Z0 + H * 0.72, R, R, R * 0.3, 16, 8);
    for (const s of [-1, 1]) for (const t of [-1, 1]) a.cyl(cx + s * R * 0.7, ym + t * R * 0.7, Z0 + 40, zb + 40, 16, 8);
    B(a, cx - R * 0.9, ym - R * 0.8, Z0 + H * 0.74, cx + R * 0.9, ym + R * 0.8, Z0 + H * 0.78);
    a.xcyl(cx - R * 0.8, cx + R * 0.2, ym, Z0 + H * 0.86, R * 0.28, 14); a.cyl(cx + R * 0.45, ym, Z0 + H * 0.78, Z0 + H * 0.95, R * 0.4, 14);    // motor + pump
    for (let k = 0; k < 4; k++) B(a, cx + R * 0.1, ym - R * 0.5, Z0 + H * 0.8 + k * 40, cx + R * 0.8, ym + R * 0.5, Z0 + H * 0.8 + k * 40 + 12);
    a.tube([[cx - R * 0.5, ym, Z0 + H * 0.97], [cx - R * 0.9, ym, Z0 + H * 0.99], [cx - R * 0.9, ym + R * 0.9, Z0 + H * 0.8]], [14, 14, 14], 8);
    a.cyl(cx - R * 0.7, ym - R * 0.9, Z0 + H * 0.74, Z0 + H * 0.82, 40, 10); a.cyl(cx + R * 0.1, ym - R * 0.9, Z0 + H * 0.78, Z0 + H * 0.86, 24, 8);
    a.tube([[cx + R * 0.9, ym, Z0 + H * 0.72], [cx + R * 1.35, ym, Z0 + H * 0.8]], [12, 12], 6);
    a.circ(cx, ym, R, 'EQUIP');
  } else {
    const n = v.tanks, R = m.min(D * 0.3, H * 0.2);
    for (let k = 0; k < n; k++) { const zz = Z0 + H * 0.18 + R + k * (n > 1 ? R * 2 + 20 : 0); const zc = n === 1 ? Z0 + H * 0.3 : Z0 + H * 0.3 + k * (R * 1.2) * 0 ; const y = ym + (k - (n - 1) / 2) * R * 2.2; a.xcyl(cx - W * 0.36, cx + W * 0.36, y, Z0 + H * 0.22 + R, R, 22); a.ell(cx - W * 0.36, y, Z0 + H * 0.22 + R, R * 0.4, R, R, 8, 8); a.ell(cx + W * 0.36, y, Z0 + H * 0.22 + R, R * 0.4, R, R, 8, 8); }
    const zt = Z0 + H * 0.22 + R * 2;
    B(a, cx - W * 0.3, ym - R * 1.2, zt, cx + W * 0.3, ym + R * 1.2, zt + 30);
    a.xcyl(cx - W * 0.28, cx - W * 0.05, ym, zt + H * 0.25, H * 0.12, 16); a.xcyl(cx + W * 0.05, cx + W * 0.2, ym, zt + H * 0.3, H * 0.08, 14);
    for (let k = 0; k < 5; k++) B(a, cx + W * 0.04 + k * 26, ym - 80, zt + H * 0.3 - H * 0.12, cx + W * 0.04 + k * 26 + 10, ym + 80, zt + H * 0.3 + H * 0.12);
    a.tube([[cx + W * 0.2, ym, zt + H * 0.3], [cx + W * 0.3, ym, zt + H * 0.2]], [10, 10], 6);
    for (const s of [-1, 1]) { B(a, cx + s * W * 0.3 - 30, ym - R, Z0 + 20, cx + s * W * 0.3 + 30, ym + R, Z0 + H * 0.24); }
    for (const t of v.wheels ? [-1, 1] : []) { a.xcyl(cx + W * 0.34 - 10, cx + W * 0.34 + 40, ym + t * R * 1.1, Z0 + H * 0.12, H * 0.12, 12); }
    a.tube([[cx - W * 0.36, ym + R * 1.2, zt + 20], [cx - W * 0.4, ym + R * 1.2, zt + H * 0.4], [cx - W * 0.1, ym + R * 1.2, zt + H * 0.4]], [12, 12, 12], 6);
    a.cyl(cx + W * 0.15, ym - R * 1.1, zt, zt + 110, 40, 12);
    for (let k = 0; k < n; k++) a.rect(cx - W * 0.36, ym + (k - (n - 1) / 2) * R * 2.2 - R, cx + W * 0.36, ym + (k - (n - 1) / 2) * R * 2.2 + R);
  }
  a.outline('EQUIP-DETAIL');
  a.log('Added the ' + (v.vert ? 'upright' : v.tanks + ' horizontal') + ' air tank, the pump head with fins and a belt guard, motor, pressure gauges, regulator, outlet and drain valves, and the feet' + (v.wheels ? ' with wheels' : '') + ' (plan and 3D).');
}

function wheelDolly(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2;
  const bars = v.cradle;
  for (const s of [-1, 1]) { B(a, cx + s * W * 0.34 - 25, YF + D * 0.1, Z0 + 55, cx + s * W * 0.34 + 25, YB - D * 0.1, Z0 + 55 + 55); B(a, cx + s * W * 0.34 - 25, ym - 40, Z0 + 110, cx + s * W * 0.34 + 25, ym + 40, Z0 + 110 + H * 0.12); }
  B(a, cx - W * 0.34, YF + D * 0.1, Z0 + 55, cx + W * 0.34, YF + D * 0.1 + 50, Z0 + 110); B(a, cx - W * 0.34, YB - D * 0.1 - 50, Z0 + 55, cx + W * 0.34, YB - D * 0.1, Z0 + 110);
  for (const s of [-1, 1]) for (const t of [-1, 1]) a.caster(cx + s * W * 0.38, ym + t * D * 0.38, 60 + 0), a.cyl(cx + s * W * 0.38, ym + t * D * 0.38, Z0 + 40, Z0 + 56, 25, 8);
  for (let k = 0; k < bars; k++) { const f = (k + 0.5) / bars; a.xcyl(cx - W * 0.34, cx + W * 0.34, YF + D * (0.18 + 0.64 * f), Z0 + 150 + H * 0.12, 20, 8); }
  if (v.handle) { a.tube([[cx - W * 0.15, YB - D * 0.08, Z0 + 110], [cx - W * 0.15, YB, Z0 + H * 0.7], [cx + W * 0.15, YB, Z0 + H * 0.7], [cx + W * 0.15, YB - D * 0.08, Z0 + 110]], [14, 14, 14, 14], 8); }
  if (v.tyre) { a.tube([[cx, ym - 90, Z0 + 170 + H * 0.12 + v.tyre], [cx, ym + 90, Z0 + 170 + H * 0.12 + v.tyre]], [v.tyre * 0.98, v.tyre], 18); }
  a.outline();
  a.log('Added the two side rails, cross rails, roller cradle bars, four castors' + (v.handle ? ', a tubular handle' : '') + (v.tyre ? ' and a wheel loaded on the cradle' : '') + ' (plan and 3D).');
}

function pit(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, kw = 220, kh = 120;
  for (const s of [-1, 1]) { B(a, cx + s * (W / 2 - kw / 2) - kw / 2, YF, Z0, cx + s * (W / 2 - kw / 2) + kw / 2, YB, Z0 + kh); B(a, cx + s * (W / 2 - kw) - 6, YF, Z0 + kh, cx + s * (W / 2 - kw) + 6, YB, Z0 + kh + 8); }
  B(a, cx - W / 2 + kw, YF, Z0, cx + W / 2 - kw, YF + kw, Z0 + kh); B(a, cx - W / 2 + kw, YB - kw, Z0, cx + W / 2 - kw, YB, Z0 + kh);
  for (const s of [-1, 1]) { const x = cx + s * (W / 2 - kw * 2.2); B(a, x - 40, YF + kw, Z0 + kh, x + 40, YB - kw, Z0 + kh + 30); }
  for (const y of [YF + kw * 0.5, YB - kw * 0.5]) for (const s of [-1, 1]) a.tube([[cx + s * (W / 2 - kw * 0.8), y, Z0 + kh], [cx + s * (W / 2 - kw * 0.8), y, Z0 + H]], [18, 18], 6);
  for (const y of [YB - kw * 0.5]) { a.tube([[cx - (W / 2 - kw * 0.8), y, Z0 + H], [cx + (W / 2 - kw * 0.8), y, Z0 + H]], [14, 14], 6); a.tube([[cx - (W / 2 - kw * 0.8), y, Z0 + H * 0.55], [cx + (W / 2 - kw * 0.8), y, Z0 + H * 0.55]], [12, 12], 6); }
  if (v.stairs) { B(a, cx - W * 0.25, YB - kw - 560, Z0 + kh, cx + W * 0.25, YB - kw, Z0 + kh + 14); for (let k = 0; k < 9; k++) B(a, cx - W * 0.25, YB - kw - 560 + k * 62, Z0 + kh + 14, cx + W * 0.25, YB - kw - 560 + k * 62 + 22, Z0 + kh + 26); }
  if (v.bridge) { B(a, cx - W / 2 + kw, (YF + YB) / 2 - 300, Z0 + kh, cx + W / 2 - kw, (YF + YB) / 2 + 300, Z0 + kh + 40); for (let k = 0; k < 6; k++) B(a, cx - W / 2 + kw, (YF + YB) / 2 - 300 + k * 100, Z0 + kh + 40, cx + W / 2 - kw, (YF + YB) / 2 - 300 + k * 100 + 20, Z0 + kh + 50); }
  B(a, cx - W / 2 + kw + 40, YF + kw + 40, Z0 + kh, cx - W / 2 + kw + 140, YF + kw + 180, Z0 + kh + 90);
  a.outline(); a.rect(cx - W / 2 + kw, YF + kw, cx + W / 2 - kw, YB - kw, 'EQUIP-HIDDEN');
  a.log('Added the two raised kerbs with steel edges, end walls, wheel guide rails, a safety rail across the end' + (v.stairs ? ', a grated stair landing' : '') + (v.bridge ? ', a removable cross bridge' : '') + ' and a lamp stand; the pit between is shown dashed in plan (3D shows the kerb frame).');
}

function pressureWasher(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2;
  B(a, cx - W * 0.4, YF + D * 0.1, Z0 + H * 0.12, cx + W * 0.4, YB - D * 0.1, Z0 + H * 0.2);
  for (const s of [-1, 1]) { a.xcyl(cx + s * W * 0.45 - 10, cx + s * W * 0.45 + 10, YB - D * 0.2, Z0 + H * 0.12, H * 0.12, 12); a.cyl(cx + s * W * 0.34, YF + D * 0.12, Z0, Z0 + H * 0.14, 14, 8); }
  for (const s of [-1, 1]) a.tube([[cx + s * W * 0.4, YB - D * 0.1, Z0 + H * 0.2], [cx + s * W * 0.4, YB - D * 0.05, Z0 + H * 0.82], [cx + s * W * 0.15, YB, Z0 + H * 0.88]], [10, 10, 10], 6);
  a.xcyl(cx - W * 0.15, cx + W * 0.15, YB, Z0 + H * 0.88, 11, 6);
  B(a, cx - W * 0.35, ym - D * 0.2, Z0 + H * 0.2, cx + W * 0.1, ym + D * 0.2, Z0 + H * 0.5);          // motor / engine
  for (let k = 0; k < 6; k++) B(a, cx - W * 0.35 - 6, ym - D * 0.2 + k * D * 0.07, Z0 + H * 0.24, cx - W * 0.35, ym - D * 0.2 + k * D * 0.07 + 12, Z0 + H * 0.46);
  a.xcyl(cx + W * 0.1, cx + W * 0.3, ym, Z0 + H * 0.34, H * 0.1, 14);                                  // pump head
  a.ycyl(YF + D * 0.1, YF + D * 0.35, cx + W * 0.2, Z0 + H * 0.4, 14, 8);
  a.xcyl(cx - W * 0.2, cx + W * 0.25, YF + D * 0.2, Z0 + H * 0.56, H * 0.06, 12);                         // hose reel
  const rr = H * 0.17; for (const s of [-1, 1]) a.xcyl(cx + s * W * 0.22 - 4, cx + s * W * 0.22 + 4, ym, Z0 + H * 0.62, rr, 20);
  a.xcyl(cx - W * 0.22, cx + W * 0.22, ym, Z0 + H * 0.62, rr * 0.55, 14);
  a.tube([[cx + W * 0.1, ym, Z0 + H * 0.78], [cx + W * 0.25, ym - D * 0.1, Z0 + H * 0.95]], [18, 18], 6);
  a.tube([[cx + W * 0.32, ym - D * 0.35, Z0 + H * 0.5], [cx + W * 0.32, ym - D * 0.3, Z0 + H * 0.95]], [12, 12], 6);   // lance holster
  if (v.hot) { a.cyl(cx - W * 0.22, YB - D * 0.25, Z0 + H * 0.2, Z0 + H * 0.65, H * 0.1, 14); a.cyl(cx - W * 0.22, YB - D * 0.25, Z0 + H * 0.65, Z0 + H * 0.85, 40, 10); }
  a.outline(); a.circ(cx + W * 0.2, ym, H * 0.1, 'EQUIP-DETAIL');
  a.log('Added the wheeled frame with handle, ' + (v.hot ? 'burner and flue, ' : '') + 'motor with cooling fins, pump head, hose reel with hose, spray lance holster and the high-pressure connection (plan and 3D).');
}

function lubeRack(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, n = v.reels, ym = (YF + YB) / 2, rw = (W - 160) / n;
  for (const s of [-1, 1]) { B(a, cx + s * (W / 2 - 40) - 30, YF + 20, Z0, cx + s * (W / 2 - 40) + 30, YB - 20, Z0 + H); }
  for (const z of [Z0 + 110, Z0 + H - 80]) B(a, a.X0 + 10, YF + 20, z, a.X1 - 10, YB - 20, z + 50);
  for (let k = 0; k < n; k++) {
    const x = a.X0 + 80 + rw * (k + 0.5), R = m.min(H * 0.22, rw * 0.5, D * 0.5);
    a.xcyl(x - rw * 0.36, x - rw * 0.34, ym, Z0 + H * 0.52, R, 20); a.xcyl(x + rw * 0.34, x + rw * 0.36, ym, Z0 + H * 0.52, R, 20); a.xcyl(x - rw * 0.34, x + rw * 0.34, ym, Z0 + H * 0.52, R * 0.55, 16);
    a.xcyl(x - rw * 0.4, x + rw * 0.4, ym, Z0 + H * 0.52, 14, 8);
    a.tube([[x + rw * 0.2, ym + R * 0.3, Z0 + H * 0.52 - R * 0.55], [x + rw * 0.2, ym + R * 0.9, Z0 + H * 0.3], [x + rw * 0.2, YF + 40, Z0 + H * 0.25]], [14, 12, 12], 6);
    a.cyl(x + rw * 0.2, YF + 40, Z0 + H * 0.15, Z0 + H * 0.28, 22, 8); a.cyl(x + rw * 0.2, YF + 40, Z0 + H * 0.28, Z0 + H * 0.3, 14, 8);
    B(a, x - 26, YF + 30, Z0 + H * 0.86, x + 26, YF + 70, Z0 + H * 0.9);
    a.rect(x - rw * 0.36, ym - R, x + rw * 0.36, ym + R, 'EQUIP-DETAIL');
  }
  a.outline();
  a.log('Added the two posts, the cross rails, ' + n + ' hose reels with flanges and axles, delivery hoses ending in metering nozzles and the tags (plan and 3D).');
}

function stool(a, v) {
  const { cx, cy, Z0, W, H } = a, R = W / 2;
  const sh = Z0 + H - 45;
  a.cyl(cx, cy, sh, sh + 45, R * 0.98, 24); a.cone(cx, cy, sh - 25, sh, R * 0.7, R * 0.98, 24);
  a.cyl(cx, cy, Z0 + H * 0.3, sh - 20, 26, 10); a.cyl(cx, cy, Z0 + H * 0.2, Z0 + H * 0.3, 40, 12);
  for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU; const x = cx + m.cos(t) * R * 0.95, y = cy + m.sin(t) * R * 0.95; a.tube([[cx, cy, Z0 + H * 0.22], [x, y, Z0 + 64]], [18, 14], 6); a.caster(x, y, 64); }
  if (v.ring) ring3(a, cx, cy, Z0 + H * 0.5, R * 0.8, 9, 18, 'z');
  if (v.ring) for (let k = 0; k < 3; k++) { const t = k / 3 * TAU; a.tube([[cx + m.cos(t) * R * 0.8, cy + m.sin(t) * R * 0.8, Z0 + H * 0.5], [cx, cy, Z0 + H * 0.33]], [7, 7], 4); }
  if (v.tray) { a.cyl(cx, cy, Z0 + H * 0.3, Z0 + H * 0.34, R * 0.7, 20); a.cyl(cx, cy, Z0 + H * 0.34, Z0 + H * 0.4, R * 0.74, 20); }
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R * 0.7, 'EQUIP-DETAIL');
  a.log('Added the padded round seat, the gas-lift column, the five-leg base with castors' + (v.ring ? ', a foot ring' : '') + (v.tray ? ' and a parts tray' : '') + ' (plan and 3D).');
}

function extractor(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2;
  B(a, cx - W * 0.4, YF + D * 0.3, Z0 + H * 0.12, cx + W * 0.4, YB - D * 0.1, Z0 + H * 0.5);
  for (let k = 0; k < 6; k++) B(a, cx - W * 0.4 - 4, YF + D * 0.3 + k * 40, Z0 + H * 0.2, cx - W * 0.4, YF + D * 0.3 + k * 40 + 14, Z0 + H * 0.45);
  a.xcyl(cx - W * 0.3, cx + W * 0.3, YF + D * 0.5, Z0 + H * 0.64, H * 0.12, 18); a.xcyl(cx - W * 0.3, cx - W * 0.3 + 6, YF + D * 0.5, Z0 + H * 0.64, H * 0.17, 18);
  for (const s of [-1, 1]) { a.xcyl(cx + s * W * 0.42 - 8, cx + s * W * 0.42 + 8, YB - D * 0.1, Z0 + H * 0.12, H * 0.12, 12); a.cyl(cx + s * W * 0.3, YF + D * 0.35, Z0, Z0 + H * 0.14, 14, 8); }
  a.tube([[cx - W * 0.2, YB - D * 0.1, Z0 + H * 0.45], [cx - W * 0.2, YB, Z0 + H * 0.8], [cx + W * 0.2, YB, Z0 + H * 0.8], [cx + W * 0.2, YB - D * 0.1, Z0 + H * 0.45]], [14, 14, 14, 14], 8);
  for (let k = 0; k < v.coils; k++) ring3(a, cx - W * 0.2 + (k % 2) * W * 0.05, YF + D * 0.12 + k * 34, Z0 + H * 0.34, H * 0.14, 12, 16, 'y');
  a.tube([[cx - W * 0.4, YF + D * 0.45, Z0 + H * 0.4], [cx - W * 0.45, YF + D * 0.2, Z0 + H * 0.3], [cx - W * 0.2, YF + 10, Z0 + H * 0.08]], [v.hose, v.hose, v.hose], 12);
  a.cone(cx - W * 0.2, YF + 10, Z0 + H * 0.02, Z0 + H * 0.14, v.hose * 1.6, v.hose, 12);
  a.outline();
  a.log('Added the motor and fan housing, the louvred cabinet, the flexible exhaust hose with a coil and a funnel nozzle, the carry handle and wheels (plan and 3D).');
}

function brakeLathe(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2, zb = Z0 + (v.floor ? H * 0.5 : 0), Hh = v.floor ? H * 0.5 : H;
  if (v.floor) { B(a, cx - W * 0.4, YF + D * 0.1, Z0, cx + W * 0.4, YB - D * 0.1, zb); B(a, cx - W * 0.43, YF + D * 0.08, zb - 20, cx + W * 0.43, YB - D * 0.08, zb); } 
  B(a, cx - W * 0.45, YF + D * 0.05, zb, cx + W * 0.45, YB - D * 0.05, zb + Hh * 0.12);
  B(a, cx - W * 0.45, YB - D * 0.3, zb + Hh * 0.12, cx - W * 0.1, YB - D * 0.05, zb + Hh * 0.6);                         // headstock
  const dr = Hh * 0.22; a.xcyl(cx - W * 0.1, cx + W * 0.05, YB - dr - 60, zb + Hh * 0.36, Hh * 0.04, 12);
   a.xcyl(cx + W * 0.05, cx + W * 0.08, YB - dr - 60, zb + Hh * 0.36, dr * (v.floor ? 1 : 1), 24); a.xcyl(cx + W * 0.0, cx + W * 0.05, YB - dr - 60, zb + Hh * 0.36, dr * 0.35, 12);
  B(a, cx - W * 0.1, YF + D * 0.1, zb + Hh * 0.12, cx + W * 0.4, YB - D * 0.4, zb + Hh * 0.22);                                   // carriage
  B(a, cx + W * 0.1, YF + D * 0.15, zb + Hh * 0.22, cx + W * 0.28, YF + D * 0.32, zb + Hh * 0.3);
  a.tube([[cx + W * 0.2, YF + D * 0.25, zb + Hh * 0.3], [cx + W * 0.2, ym, zb + Hh * 0.4]], [8, 8], 5); B(a, cx + W * 0.17, ym - 14, zb + Hh * 0.36, cx + W * 0.23, ym + 80, zb + Hh * 0.42);      // tool bit
  a.cyl(cx + W * 0.34, YF + D * 0.3, zb + Hh * 0.22, zb + Hh * 0.32, 22, 10); a.cyl(cx + W * 0.34, YF + D * 0.3, zb + Hh * 0.32, zb + Hh * 0.34, 50, 10);
  B(a, cx - W * 0.1, YB - D * 0.1, zb + Hh * 0.5, cx + W * 0.3, YB - D * 0.05, zb + Hh * 0.68); 
  a.outline(); a.circ(cx + W * 0.05, YB - dr - 60, dr, 'EQUIP-DETAIL');
  a.log('Added the ' + (v.floor ? 'cabinet stand, ' : '') + 'bed, headstock with spindle and a brake disc on the arbor, tool carriage with hand wheel and cutting bit, and the control panel (plan and 3D).');
}

function strBench(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, hw = W / 2;
  for (const s of [-1, 1]) { B(a, cx + s * (hw - 80) - 80, YF, Z0 + H * 0.4, cx + s * (hw - 80) + 80, YB, Z0 + H * 0.52); B(a, cx + s * (hw - 80) - 60, YF, Z0 + H * 0.52, cx + s * (hw - 80) + 60, YB, Z0 + H * 0.56); }
  for (let k = 0; k <= 6; k++) { const y = YF + 80 + (D - 160) * k / 6; B(a, cx - hw + 60, y - 30, Z0 + H * 0.4, cx + hw - 60, y + 30, Z0 + H * 0.5); }
  for (let k = 0; k < v.legs; k++) { const y = YF + 120 + (D - 240) * k / (v.legs - 1); for (const s of [-1, 1]) { a.tube([[cx + s * (hw - 80), y, Z0], [cx + s * (hw - 80), y, Z0 + H * 0.4]], [34, 34], 8); B(a, cx + s * (hw - 80) - 90, y - 60, Z0, cx + s * (hw - 80) + 90, y + 60, Z0 + 20); } }
  for (let k = 0; k < v.rails; k++) { const y = YF + 120 + k * 0; }
  for (const p of v.towers) { const y = YF + D * p; B(a, cx - hw + 20, y - 100, Z0 + H * 0.56, cx - hw + 160, y + 100, Z0 + H * 0.62); a.tube([[cx - hw + 90, y, Z0 + H * 0.62], [cx - hw + 90, y, Z0 + H * 0.96]], [50, 40], 10); a.tube([[cx - hw + 90, y, Z0 + H * 0.96], [cx - hw + 260, y, Z0 + H * 0.9]], [28, 28], 8);
    for (let j = 0; j < 7; j++) a.cyl(cx - hw + 260 + (j % 2) * 4, y + (j - 3) * 12, Z0 + H * 0.78 + j * 0, Z0 + H * 0.9, 6, 4); a.tube([[cx - hw + 260, y, Z0 + H * 0.9], [cx - hw + 200, y, Z0 + H * 0.66]], [10, 10], 5); B(a, cx - hw + 190, y - 50, Z0 + H * 0.62, cx - hw + 230, y + 50, Z0 + H * 0.68); }
  for (const s of [-1, 1]) for (const f of [0.15, 0.85]) { const y = YF + D * f; B(a, cx + s * (hw - 80) - 40, y - 150, Z0 + H * 0.56, cx + s * (hw - 80) + 40, y + 150, Z0 + H * 0.6); }
  for (const f of [0.15, 0.85]) { const y = YF + D * f; a.tube([[cx - hw * 0.4, y, Z0 + H * 0.4], [cx - hw * 0.4, y, Z0 + H * 0.28]], [14, 14], 6); }
  a.outline(); a.rect(cx - hw + 60, YF + 80, cx + hw - 60, YB - 80, 'EQUIP-DETAIL');
  a.log('Added the two box-section rails with a slotted top, the cross bridge members, ' + v.legs * 2 + ' tubular legs with feet, pulling towers with chain and clamp, and the anchor pads (plan and 3D).');
}

// ====================================================================================== charging
function dcFast(a, v) {
  const { cx, YB, Z0, W, D, H } = a, hw0 = W / 2, hw = hw0 * 0.58, yf = a.YF + 280, YF = yf, ym = (YF + YB) / 2;
  B(a, cx - hw0 * 0.98, a.YF, Z0, cx + hw0 * 0.98, YB, Z0 + H * 0.03);
  B(a, cx - hw * 0.88, YF + D * 0.06, Z0 + H * 0.05, cx + hw * 0.88, YB - D * 0.06, Z0 + H * 0.93);
  B(a, cx - hw * 0.94, YF + D * 0.02, Z0 + H * 0.93, cx + hw * 0.94, YB - D * 0.02, Z0 + H * 0.97);
  B(a, cx - hw * 0.9, YF + D * 0.04, Z0 + H * 0.97, cx + hw * 0.9, YB - D * 0.04, Z0 + H);   // canopy cap
  B(a, cx - hw * 0.6, YF + D * 0.04, Z0 + H * 0.6, cx + hw * 0.6, YF + D * 0.06, Z0 + H * 0.82);        // screen
  B(a, cx - hw * 0.5, YF + D * 0.04, Z0 + H * 0.52, cx + hw * 0.5, YF + D * 0.06, Z0 + H * 0.56);       // card reader
  for (let k = 0; k < 8; k++) B(a, cx - hw * 0.8, YB - D * 0.06 - 3, Z0 + H * 0.1 + k * H * 0.06, cx + hw * 0.8, YB - D * 0.06, Z0 + H * 0.1 + k * H * 0.06 + 10);
  B(a, cx - hw * 0.8, YF + D * 0.04, Z0 + H * 0.94, cx + hw * 0.8, YF + D * 0.06, Z0 + H * 0.96);        // led strip
  const n = v.cables; for (let k = 0; k < n; k++) {
    const s = n === 1 ? 0 : (k ? 1 : -1), xh = cx + s * hw * 0.5, th = v.thick;
    B(a, xh - 90, YF - 40, Z0 + H * 0.36, xh + 90, YF + D * 0.06, Z0 + H * 0.5);     // holster
    a.ycyl(YF - 120, YF - 20, xh, Z0 + H * 0.42, 38, 10); a.cone(xh, YF - 170, Z0 + H * 0.42 - 5, Z0 + H * 0.42 + 5, 5, 5, 4);
    a.tube([[xh, YF - 100, Z0 + H * 0.4], [xh + s * 140, YF - 130, Z0 + H * 0.28], [xh + s * 40, YF - 160, Z0 + H * 0.16], [xh - s * 60, YF - 140, Z0 + H * 0.2], [xh, YF + D * 0.1, Z0 + H * 0.3]], [th, th, th, th, th], 8);
  }
  if (v.panel) { B(a, cx + hw * 1.0, YF + D * 0.2, Z0 + H * 0.3, cx + hw * 1.0 + 50, YB - D * 0.2, Z0 + H * 0.7); }
  for (const s of [-1, 1]) { a.cyl(cx + s * hw0 * 0.86, a.YF + 90, Z0, Z0 + 900, 60, 12); a.cyl(cx + s * hw0 * 0.86, a.YF + 90, Z0 + 900, Z0 + 920, 66, 12); }
  a.outline(); a.circ(cx - hw0 * 0.86, a.YF + 90, 60, 'EQUIP-DETAIL'); a.circ(cx + hw0 * 0.86, a.YF + 90, 60, 'EQUIP-DETAIL');
  a.log('Added the plinth, cabinet with cooling louvres and canopy cap, the touch screen and card reader, the status light strip, ' + n + ' cable holster' + (n > 1 ? 's' : '') + ' with coiled cable and connector, and two guard bollards (plan and 3D).');
}

function pedestal(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2, ins = v.tether ? 240 : 125;
  B(a, cx - W / 2, YF, Z0, cx + W / 2, YB, Z0 + 40);
  B(a, cx - W * 0.4, YF + ins, Z0 + 40, cx + W * 0.4, YB - ins, Z0 + H * 0.97); B(a, cx - W * 0.44, YF + ins * 0.8, Z0 + H * 0.97, cx + W * 0.44, YB - ins * 0.8, Z0 + H);
  const faces = v.both ? [YF, YB] : [YF];
  for (const y of faces) {
    const sgn = y === YF ? -1 : 1, yy = y === YF ? YF + ins : YB - ins;
    B(a, cx - W * 0.28, Math.min(yy, yy + sgn * 4), Z0 + H * 0.7, cx + W * 0.28, Math.max(yy, yy + sgn * 4) + (y === YF ? 0 : 0.01), Z0 + H * 0.9);
    for (const j of [-1, 1]) { a.ycyl(yy + sgn * 10, yy + sgn * 90, cx + j * W * 0.12 * (v.sockets === 1 ? 0 : 1), Z0 + H * 0.5, 40, 12); a.ycyl(yy + sgn * 90, yy + sgn * 96, cx + j * W * 0.12 * (v.sockets === 1 ? 0 : 1), Z0 + H * 0.5, 46, 12); if (v.sockets === 1) break; }
    if (v.tether) { a.tube([[cx, yy + sgn * 6, Z0 + H * 0.38], [cx + W * 0.2, yy + sgn * 120, Z0 + H * 0.26], [cx + W * 0.1, yy + sgn * 200, Z0 + H * 0.12], [cx - W * 0.1, yy + sgn * 140, Z0 + H * 0.2], [cx, yy + sgn * 60, Z0 + H * 0.3]], [20, 20, 20, 20, 20], 8); }
  }
  for (let k = 0; k < 4; k++) B(a, cx - W * 0.2, ym - 4, Z0 + H * 0.2 + k * 30, cx + W * 0.2, ym + 4, Z0 + H * 0.2 + k * 30 + 8);
  a.outline(); a.circ(cx, ym, W * 0.1, 'EQUIP-DETAIL');
  a.log('Added the base plate, the slim body with a rounded cap, the status window and ' + (v.sockets === 1 ? 'one socket' : 'two sockets') + ' with covers' + (v.both ? ' on each face' : '') + (v.tether ? ' and a tethered cable with connector' : '') + ' (plan and 3D).');
}

function overheadReel(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2;
  B(a, cx - W * 0.3, ym - D * 0.3, Z0, cx + W * 0.3, ym + D * 0.3, Z0 + 30);
  a.cyl(cx - W * 0.2, ym, Z0 + 30, Z0 + H, 60, 14);
  a.tube([[cx - W * 0.2, ym, Z0 + H - 90], [cx + W * 0.1, ym, Z0 + H - 50], [cx + W * 0.4, YF + D * 0.2, Z0 + H - 20]], [50, 40, 30], 10);
  for (const f of [0.35, 0.7]) a.tube([[cx - W * 0.2, ym, Z0 + H * 0.5], [cx - W * 0.2 + W * 0.2 * f, ym, Z0 + H - 60 + 40 * f]], [18, 18], 6);
  a.cyl(cx + W * 0.4, YF + D * 0.2, Z0 + H - 160, Z0 + H, 80, 12);
  a.tube([[cx + W * 0.4, YF + D * 0.2, Z0 + H - 160], [cx + W * 0.4, YF + D * 0.2, Z0 + H * v.drop], [cx + W * 0.42, YF + D * 0.18, Z0 + H * v.drop - 120]], [14, 14, 14], 8);
  a.ycyl(YF + D * 0.06, YF + D * 0.18, cx + W * 0.42, Z0 + H * v.drop - 220, 40, 10); B(a, cx + W * 0.42 - 20, YF + D * 0.06, Z0 + H * v.drop - 320, cx + W * 0.42 + 20, YF + D * 0.18, Z0 + H * v.drop - 120);
  B(a, cx - W * 0.2 - 120, ym - 60, Z0 + H * 0.3, cx - W * 0.2 - 60, ym + 60, Z0 + H * 0.6); a.cyl(cx - W * 0.2 - 90, ym, Z0 + H * 0.6, Z0 + H * 0.64, 18, 8);
  a.outline('EQUIP-DETAIL'); a.circ(cx - W * 0.2, ym, 60, 'EQUIP'); a.line(cx - W * 0.2, ym, cx + W * 0.4, YF + D * 0.2, 'EQUIP');
  a.log('Added the base plate, the post, the swing boom with brace, the cable drop with a spring-balancer head, the connector and the isolator box (plan and 3D).');
}

function bay(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ln = 6, lw = 100;
  for (const s of [-1, 1]) B(a, cx + s * (W / 2 - lw / 2) - lw / 2, YF, Z0, cx + s * (W / 2 - lw / 2) + lw / 2, YB, Z0 + 3);
  B(a, a.X0, YB - lw, Z0, a.X1, YB, Z0 + 3);
  if (v.shared) B(a, cx - lw / 2, YF, Z0, cx + lw / 2, YB, Z0 + 3);
  B(a, cx - W * 0.35, YB - 260, Z0, cx + W * 0.35, YB - 140, Z0 + 110);                       // wheel stop
  for (const s of [-1, 1]) B(a, cx + s * W * 0.2 - 18, YB - 200, Z0 + 110, cx + s * W * 0.2 + 18, YB - 190, Z0 + 135);
  if (v.hatch) { for (let k = 0; k < 6; k++) { B(a, a.X1 - 700, YF + 200 + k * 600, Z0, a.X1 - 100, YF + 200 + k * 600 + 70, Z0 + 3); } }
  if (v.angled) { }
  const px = a.X1 - 70;
  a.cyl(px, YB - 450, Z0, Z0 + H * 0.9, 38, 10); B(a, px - 260, YB - 500, Z0 + H * 0.64, px + 260, YB - 440, Z0 + H * 0.9);  // sign
  B(a, px - 200, YB - 502, Z0 + H * 0.66, px + 200, YB - 498, Z0 + H * 0.8);
  a.cyl(px, YB - 450, Z0, Z0 + 20, 100, 12);
  if (v.bollard) for (const s of [-1, 1]) { a.cyl(cx + s * 460, YB - 70, Z0, Z0 + H * 0.5, 55, 12); a.cyl(cx + s * 460, YB - 70, Z0 + H * 0.5, Z0 + H * 0.52, 60, 12); }
  if (v.shared) { a.cyl(cx, YB - 480, Z0, Z0 + H * 0.82, 55, 12); B(a, cx - 120, YB - 540, Z0 + H * 0.5, cx + 120, YB - 420, Z0 + H * 0.82); a.tube([[cx, YB - 480, Z0 + H * 0.7], [cx + 400, YB - 620, Z0 + H * 0.3], [cx + 700, YB - 700, Z0 + 140]], [14, 14, 14], 6); }
  a.outline('EQUIP-DETAIL'); a.rect(a.X0, YF, a.X1, YB, 'EQUIP-DETAIL');
  a.log('Added the painted bay lines, the wheel stop with reflector posts, the sign post with plate' + (v.bollard ? ', two guard bollards' : '') + (v.shared ? ', a shared charger post with a cable' : '') + (v.hatch ? ' and a hatched access aisle' : '') + ' (plan and 3D).');
}

function gasDispenser(a, v) {
  const { cx, YB, Z0, W, D, H } = a, hw0 = W / 2, hw = hw0 * 0.62, yf = a.YF + 260, YF = yf, ym = (YF + YB) / 2;
  B(a, cx - hw0 * 0.98, a.YF, Z0, cx + hw0 * 0.98, YB, Z0 + H * 0.04);
  B(a, cx - hw * 0.88, YF + D * 0.08, Z0 + H * 0.06, cx + hw * 0.88, YB - D * 0.08, Z0 + H * 0.88);
  B(a, cx - hw * 0.94, YF + D * 0.04, Z0 + H * 0.88, cx + hw * 0.94, YB - D * 0.04, Z0 + H * 0.96);
  B(a, cx - hw * 0.5, YF + D * 0.02, Z0 + H * 0.84, cx + hw * 0.5, YF + D * 0.08, Z0 + H * 0.94);
  B(a, cx - hw * 0.5, YF + D * 0.06, Z0 + H * 0.64, cx + hw * 0.5, YF + D * 0.08, Z0 + H * 0.8);        // display
  B(a, cx - hw * 0.5, YF + D * 0.06, Z0 + H * 0.52, cx + hw * 0.5, YF + D * 0.08, Z0 + H * 0.6);
  for (let k = 0; k < 6; k++) B(a, cx - hw * 0.7, YB - D * 0.08 - 3, Z0 + H * 0.12 + k * H * 0.05, cx + hw * 0.7, YB - D * 0.08, Z0 + H * 0.12 + k * H * 0.05 + 10);
  if (v.cab) B(a, cx - hw * 0.94, YF + D * 0.04, Z0 + H * 0.96, cx + hw * 0.94, YB - D * 0.04, Z0 + H);
  for (let k = 0; k < v.hoses; k++) {
    const s = v.hoses === 1 ? 0 : (k ? 1 : -1), x = cx + s * hw * 0.5;
    B(a, x - 70, YF - 20, Z0 + H * 0.32, x + 70, YF + D * 0.08, Z0 + H * 0.46); a.ycyl(YF - 110, YF, x, Z0 + H * 0.4, 28, 10);
    a.tube([[x, YF - 60, Z0 + H * 0.4], [x + s * 120, YF - 90, Z0 + H * 0.28], [x, YF - 110, Z0 + H * 0.12], [x - s * 60, YF - 40, Z0 + H * 0.2], [x, YF + D * 0.1, Z0 + H * 0.18]], [v.hose, v.hose, v.hose, v.hose, v.hose], 8);
    a.cyl(x, YF - 40, Z0 + H * 0.46, Z0 + H * 0.5, 30, 8);
  }
  B(a, cx - 50, YF + D * 0.06, Z0 + H * 0.4, cx + 50, YF + D * 0.08, Z0 + H * 0.5);                       // e-stop plate
  a.outline(); for (const s of [-1, 1]) { a.cyl(cx + s * hw0 * 0.86, a.YF + 80, Z0, Z0 + 850, 60, 12); a.circ(cx + s * hw0 * 0.86, a.YF + 80, 60, 'EQUIP-DETAIL'); }
  a.log('Added the plinth, the cabinet with louvres, display and keypad, ' + v.hoses + ' hose' + (v.hoses > 1 ? 's' : '') + ' with nozzle holsters and ' + (v.kind) + ', the emergency stop and two guard bollards (plan and 3D).');
}

function fuelIsland(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2, n = v.disp;
  B(a, a.X0, YF, Z0, a.X1, YB, Z0 + 190);
  B(a, a.X0 + 40, YF + 40, Z0 + 190, a.X1 - 40, YB - 40, Z0 + 200);
  const pw = (W - 400) / n;
  for (let k = 0; k < n; k++) {
    const x = a.X0 + 200 + pw * (k + 0.5), hw = m.min(pw * 0.38, 420);
    B(a, x - hw, ym - 330, Z0 + 200, x + hw, ym + 330, Z0 + 200 + H * 0.52); B(a, x - hw * 1.05, ym - 340, Z0 + 200 + H * 0.52, x + hw * 1.05, ym + 340, Z0 + 200 + H * 0.58);
    B(a, x - hw * 0.8, ym - 345, Z0 + 200 + H * 0.34, x + hw * 0.8, ym - 330, Z0 + 200 + H * 0.5);
    for (const t of [-1, 1]) { B(a, x - 80, ym + t * 345 - (t < 0 ? 40 : 0), Z0 + 200 + H * 0.2, x + 80, ym + t * 345 + (t > 0 ? 40 : 0), Z0 + 200 + H * 0.34); a.ycyl(ym + t * 345, ym + t * 460, x, Z0 + 200 + H * 0.28, 24, 10); a.tube([[x, ym + t * 400, Z0 + 200 + H * 0.24], [x + hw * 0.5, ym + t * 450, Z0 + 200 + H * 0.1], [x + hw * 0.2, ym + t * 330, Z0 + 200 + H * 0.4]], [25, 25, 25], 8); }
    a.tube([[x, ym, Z0 + 200 + H * 0.58], [x, ym, Z0 + 200 + H * 0.64]], [60, 60], 8);
  }
  for (const s of [-1, 1]) { a.cyl(a.X0 + (s < 0 ? 100 : W - 100), ym, Z0 + 190, Z0 + 190 + 900, 70, 12); }
  if (v.def) { B(a, a.X1 - 420, ym - 250, Z0 + 200, a.X1 - 200, ym + 250, Z0 + 200 + H * 0.38); a.tube([[a.X1 - 310, ym + 250, Z0 + 200 + H * 0.3], [a.X1 - 310, ym + 420, Z0 + 200 + H * 0.2]], [18, 18], 6); }
  a.outline(); a.rect(a.X0 + 40, YF + 40, a.X1 - 40, YB - 40, 'EQUIP-DETAIL');
  a.log('Added the raised island kerb with a pad, ' + n + ' dispensers each with two nozzle holsters, hoses and a display head, two guard bollards' + (v.def ? ' and a diesel exhaust fluid unit' : '') + ' (plan and 3D).');
}

function lpgCage(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a;
  for (const [x, y] of [[a.X0 + 30, YF + 30], [a.X1 - 30, YF + 30], [a.X0 + 30, YB - 30], [a.X1 - 30, YB - 30]]) a.tube([[x, y, Z0], [x, y, Z0 + H]], [22, 22], 8);
  for (const z of [Z0 + 60, Z0 + H - 30]) { for (const y of [YF + 30, YB - 30]) a.tube([[a.X0 + 30, y, z], [a.X1 - 30, y, z]], [14, 14], 6); for (const x of [a.X0 + 30, a.X1 - 30]) a.tube([[x, YF + 30, z], [x, YB - 30, z]], [14, 14], 6); }
  const nx = m.round(W / 50), ny = m.round(D / 50);
  for (let i = 1; i < nx; i++) for (const y of [YB - 30]) a.tube([[a.X0 + 30 + (W - 60) * i / nx, y, Z0 + 60], [a.X0 + 30 + (W - 60) * i / nx, y, Z0 + H - 30]], [3, 3], 4);
  for (let i = 1; i < ny; i++) for (const x of [a.X0 + 30, a.X1 - 30]) a.tube([[x, YF + 30 + (D - 60) * i / ny, Z0 + 60], [x, YF + 30 + (D - 60) * i / ny, Z0 + H - 30]], [3, 3], 4);
  for (let i = 1; i < nx; i++) a.tube([[a.X0 + 30 + (W - 60) * i / nx, YF + 30, Z0 + 60], [a.X0 + 30 + (W - 60) * i / nx, YF + 30, Z0 + H - 30]], [3, 3], 4);
  B(a, a.X0, YF, Z0, a.X1, YB, Z0 + 40);
  const rows = v.rows, cols = v.cols, rr = m.min((W - 120) / cols, (D - 120) / rows) / 2 * 0.9, ch = H * 0.5;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const x = a.X0 + 60 + (W - 120) * (i + 0.5) / cols, y = YF + 60 + (D - 120) * (j + 0.5) / rows; a.cyl(x, y, Z0 + 40, Z0 + 40 + ch, rr, 14); a.ell(x, y, Z0 + 40 + ch, rr, rr, rr * 0.4, 10, 5); a.cyl(x, y, Z0 + 40 + ch + rr * 0.3, Z0 + 40 + ch + rr * 0.5, rr * 0.45, 8); a.circ(x, y, rr, 'EQUIP-DETAIL'); }
  B(a, cx - 120, YF + 12, Z0 + H * 0.45, cx + 120, YF + 40, Z0 + H * 0.6);           // padlock hasp
  a.tube([[a.X0 + 30, YF + 30, Z0 + H * 0.5], [a.X0 + 30, YF - 20, Z0 + H * 0.5]], [10, 10], 5);
  B(a, cx - W * 0.2, YF - 8, Z0 + H * 0.7, cx + W * 0.2, YF + 4, Z0 + H * 0.9);       // sign
  a.outline();
  a.log('Added the framed mesh cage with a base pad, ' + rows * cols + ' gas cylinders with collars and valves, the locking hasp and a sign panel (plan and 3D).');
}

function bikePump(a, v) {
  const { cx, cy, Z0, W, D, H } = a;
  B(a, cx - W * 0.45, cy - D * 0.45, Z0, cx + W * 0.45, cy + D * 0.45, Z0 + 14);
  a.cyl(cx, cy, Z0 + 14, Z0 + H * 0.74, W * 0.2, 16); a.cyl(cx, cy, Z0 + H * 0.74, Z0 + H * 0.78, W * 0.22, 16); a.cone(cx, cy, Z0 + H * 0.78, Z0 + H * 0.84, W * 0.2, W * 0.07, 14);
  a.cyl(cx, cy, Z0 + H * 0.84, Z0 + H * v.top, W * 0.07, 10);
  a.xcyl(cx - W * 0.3, cx + W * 0.3, cy, Z0 + H * v.top + W * 0.05, W * 0.05, 8);
  a.cyl(cx, cy, Z0 + H * v.top, Z0 + H * v.top + W * 0.1, W * 0.09, 10);
  a.xcyl(cx + W * 0.22, cx + W * 0.34, cy, Z0 + H * 0.6, W * 0.12, 16); a.xcyl(cx + W * 0.34, cx + W * 0.36, cy, Z0 + H * 0.6, W * 0.13, 16);   // gauge
  a.tube([[cx - W * 0.2, cy, Z0 + H * 0.6], [cx - W * 0.45, cy, Z0 + H * 0.4], [cx - W * 0.4, cy, Z0 + H * 0.22], [cx - W * 0.2, cy, Z0 + H * 0.3]], [W * 0.05, W * 0.05, W * 0.05, W * 0.05], 8);
  a.cyl(cx - W * 0.2, cy, Z0 + H * 0.3, Z0 + H * 0.4, W * 0.07, 8);
  if (v.stand) { a.tube([[cx, cy, Z0 + H * 0.74], [cx + W * 0.5, cy, Z0 + H * 0.72]], [W * 0.05, W * 0.05], 8); }
  a.circ(cx, cy, W * 0.2, 'EQUIP'); a.rect(cx - W * 0.45, cy - D * 0.45, cx + W * 0.45, cy + D * 0.45, 'EQUIP-DETAIL');
  a.log('Added the base plate, the barrel with a cap, the piston rod with a T-handle, the pressure gauge and the coiled hose with a valve head (plan and 3D).');
}

function repairStand(a, v) {
  const { cx, cy, Z0, W, D, H } = a;
  B(a, cx - W * 0.4, cy - D * 0.4, Z0, cx + W * 0.4, cy + D * 0.4, Z0 + 12);
  a.cyl(cx, cy, Z0 + 12, Z0 + H * 0.82, 38, 12); a.cyl(cx, cy, Z0 + H * 0.7, Z0 + H * 0.74, 50, 12);
  a.tube([[cx, cy, Z0 + H * 0.82], [cx + W * 0.2, cy, Z0 + H * 0.9]], [24, 24], 8);
  B(a, cx + W * 0.15, cy - 40, Z0 + H * 0.88, cx + W * 0.4, cy + 40, Z0 + H * 0.96); a.cyl(cx + W * 0.2, cy, Z0 + H * 0.96, Z0 + H, 14, 8);
  a.xcyl(cx + W * 0.15, cx + W * 0.4, cy, Z0 + H * 0.94, 5, 5);
  B(a, cx - W * 0.2, cy - 30, Z0 + H * 0.34, cx + W * 0.2, cy + 30, Z0 + H * 0.58);
  for (let k = 0; k < v.tools; k++) { const x = cx - W * 0.16 + (k * W * 0.32) / (v.tools - 1 || 1); a.tube([[x, cy - 32, Z0 + H * 0.46], [x + 20, cy - 80, Z0 + H * 0.3 - k * 10], [x + 10, cy - 100, Z0 + H * 0.2]], [3, 3, 3], 4); B(a, x - 6, cy - 120, Z0 + H * 0.12 + k * 15, x + 6, cy - 100, Z0 + H * 0.24 + k * 15); }
  a.circ(cx, cy, 38, 'EQUIP'); a.rect(cx - W * 0.4, cy - D * 0.4, cx + W * 0.4, cy + D * 0.4, 'EQUIP-DETAIL');
  a.log('Added the base plate, the post with a collar, the swing arm with a clamp head, the tool box and ' + v.tools + ' cabled tools (plan and 3D).');
}

function lampCharger(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a, ym = (YF + YB) / 2, pr = W * 0.09;
  a.cyl(cx, ym, Z0, Z0 + 40, pr * 2.2, 14); a.cone(cx, ym, Z0 + 40, Z0 + H * 0.8, pr * 1.5, pr * 0.8, 14); a.cyl(cx, ym, Z0 + H * 0.8, Z0 + H - 90, pr * 0.8, 12);
  a.tube([[cx, ym, Z0 + H - 90], [cx - W * 0.12, ym, Z0 + H - 50], [cx - W * 0.3, ym, Z0 + H - 110]], [pr * 0.6, pr * 0.5, pr * 0.4], 8);
  a.ell(cx - W * 0.38, ym, Z0 + H - 140, W * 0.12, D * 0.2, 40, 12, 6);
  B(a, cx - pr * 2, ym - D * 0.18, Z0 + H * 0.22, cx + pr * 2, ym + D * 0.18, Z0 + H * 0.52);
  B(a, cx - pr * 1.6, ym - D * 0.18 - 4, Z0 + H * 0.38, cx + pr * 1.6, ym - D * 0.18, Z0 + H * 0.5);
  for (let k = 0; k < v.sockets; k++) { const y = ym - D * 0.1 + k * D * 0.2 / (v.sockets - 1 || 1); a.xcyl(cx + pr * 2, cx + pr * 2 + 60, y, Z0 + H * 0.34, 34, 10); }
  a.cyl(cx, ym, Z0 + H * 0.3, Z0 + H * 0.33, pr * 1.9, 14);
  if (v.banner) B(a, cx + pr * 2, ym - 10, Z0 + H * 0.62, cx + pr * 2 + 260, ym + 10, Z0 + H * 0.9);
  a.circ(cx, ym, pr * 2.2, 'EQUIP'); a.rect(cx - W * 0.4, ym - D * 0.2, cx + pr * 3, ym + D * 0.2, 'EQUIP-DETAIL');
  a.log('Added the base flange, the tapered pole with a collar, the curved arm with a luminaire, the charging box with a door and ' + v.sockets + ' socket' + (v.sockets > 1 ? 's' : '') + (v.banner ? ' and a banner arm' : '') + ' (plan and 3D).');
}

function holster(a, v) {
  const { cx, YF, YB, Z0, W, D, H } = a;
  B(a, cx - W * 0.4, YB - 20, Z0, cx + W * 0.4, YB, Z0 + H);                                    // back plate
  for (const s of [-1, 1]) for (const z of [0.1, 0.9]) a.ycyl(YB - 26, YB - 18, cx + s * W * 0.3, Z0 + H * z, 10, 8);
  B(a, cx - W * 0.3, YB - D * 0.55, Z0 + H * 0.42, cx + W * 0.3, YB - 20, Z0 + H * 0.5);    // shelf
  B(a, cx - W * 0.3, YB - D * 0.55, Z0 + H * 0.5, cx - W * 0.22, YB - 20, Z0 + H * 0.64); B(a, cx + W * 0.22, YB - D * 0.55, Z0 + H * 0.5, cx + W * 0.3, YB - 20, Z0 + H * 0.64);
  a.ycyl(YB - D * 0.5, YB - D * 0.15, cx, Z0 + H * 0.64, W * 0.1, 12); a.ycyl(YB - D * 0.5, YB - D * 0.46, cx, Z0 + H * 0.64, W * 0.12, 12);
  a.tube([[cx, YB - D * 0.2, Z0 + H * 0.64], [cx + W * 0.1, YB - D * 0.3, Z0 + H * 0.2]], [W * 0.06, W * 0.05], 8);
  for (let k = 0; k < v.hooks; k++) { const z = Z0 + H * (0.12 + k * 0.1); a.tube([[cx - W * 0.28, YB - 20, z], [cx - W * 0.28, YB - 100, z], [cx - W * 0.28, YB - 140, z + 40]], [8, 8, 8], 6); }
  B(a, cx - W * 0.4, YB - 40, Z0 + H * 0.84, cx + W * 0.4, YB - 20, Z0 + H * 0.98);
  a.outline(); a.circ(cx, YB - D * 0.33, W * 0.1, 'EQUIP-DETAIL');
  a.log('Added the wall plate with screw heads, the shelf with side cheeks, the connector cradle, the cable hooks and the label bar (plan and 3D).');
}

// ====================================================================================== families
export default [
  // ---------------------------------------------------------------- vehicles (36)
  fam({ cat: 'automotive/vehicles', title: 'Generic minibus',
    desc: (v) => `Minibus shape, ${v.len} in long with ${v.bays} window bays per side: a rounded body, window band with pillars, windscreen, rear glass, roof vent, bumpers, lamps, mirrors and four wheels.`,
    vs: [['9-seat van-based, 200 in', 78, 200, 100, 0, { bays: 4, wr: 330, len: 200 }], ['15-seat, 228 in', 80, 228, 104, 0, { bays: 5, wr: 340, len: 228 }], ['22-seat, 276 in', 84, 276, 112, 0, { bays: 6, wr: 380, len: 276 }], ['school-type 25-seat, 300 in', 88, 300, 118, 0, { bays: 7, wr: 400, len: 300 }]],
    build: minibus }),
  fam({ cat: 'automotive/vehicles', title: 'Generic cargo trailer',
    desc: (v) => `${v.kind} cargo trailer, ${v.len} in long on ${v.axles === 2 ? 'two axles' : 'one axle'}: a chassis with a floor, ${v.closed ? 'an enclosed ribbed body with a rear door' : 'low walls' + (v.hoops ? ' with cover hoops' : '') + (v.ramps ? ' and loading ramps' : '')}, an A-frame drawbar with a coupling and jockey wheel, wheels with mudguard bars and tail lamps.`,
    vs: [['enclosed single-axle, 120 in', 66, 120, 66, 0, { closed: true, axles: 1, ax: 800, draw: 900, len: 120, kind: 'Enclosed single-axle' }], ['enclosed tandem, 168 in', 80, 168, 84, 0, { closed: true, axles: 2, ax: 900, draw: 1100, len: 168, kind: 'Enclosed tandem-axle' }], ['open car hauler with ramps, 216 in', 84, 216, 40, 0, { closed: false, ramps: true, axles: 2, ax: 1100, draw: 1200, len: 216, kind: 'Open car-hauler' }], ['open box with cover hoops, 132 in', 66, 132, 64, 0, { closed: false, hoops: true, axles: 1, ax: 800, draw: 1000, len: 132, kind: 'Open box' }]],
    build: cargoTrailer }),
  fam({ cat: 'automotive/vehicles', title: 'Generic step-through scooter',
    desc: (v) => `${v.kind} step-through scooter, ${v.len} in long: two wheels with brake discs, a leg shield, a low floor board, a rear cowl and seat, handlebar with mirrors, a headlamp and exhaust${v.box ? ', with a rear cargo box' : ''}.`,
    vs: [['small commuter, 70 in', 26, 70, 44, 0, { wr: 150, tw: 90, floor: 220, len: 70, kind: 'Small commuter' }], ['mid-size commuter, 75 in', 28, 75, 46, 0, { wr: 160, tw: 100, floor: 240, len: 75, kind: 'Mid-size commuter' }], ['large maxi, 86 in', 32, 86, 52, 0, { wr: 170, tw: 130, floor: 260, len: 86, kind: 'Large maxi' }], ['delivery with cargo box, 78 in', 30, 78, 54, 0, { wr: 160, tw: 100, floor: 240, box: 380, len: 78, kind: 'Delivery' }]],
    build: scooter }),
  fam({ cat: 'automotive/vehicles', title: 'Generic tipper lorry',
    desc: (v) => `${v.kind} tipper lorry, ${v.len} in long: a cab with glazing, chassis rails and cross members, a ribbed dump body with a cab guard, a hoist ram, ${v.rear.length + 1} axles with wheels and a bumper.`,
    vs: [['site tipper 4x4, 212 in', 88, 212, 96, 0, { rear: [900], wr: 480, len: 212, kind: 'Compact site' }], ['rigid 4x2, 240 in', 94, 240, 104, 0, { rear: [900], wr: 440, len: 240, kind: 'Rigid two-axle' }], ['rigid 6x4, 290 in', 98, 290, 118, 0, { rear: [1500, 500], wr: 520, len: 290, kind: 'Rigid three-axle' }], ['quarry 6x4, 330 in', 100, 330, 124, 0, { rear: [1700, 600], wr: 540, len: 330, kind: 'Quarry three-axle' }]],
    build: tipper }),
  fam({ cat: 'automotive/vehicles', title: 'Generic road tanker',
    desc: (v) => `${v.kind} road tanker, ${v.len} in long: a cab, chassis, a round tank with domed ends and ${v.comp} compartment${v.comp > 1 ? 's' : ''} each with a manhole, ring bands, a top walkway, a rear valve cabinet and ${v.rear.length + 1} axles with wheels.`,
    vs: [['small 2-compartment, 224 in', 90, 224, 114, 0, { comp: 2, rear: [900], len: 224, kind: 'Small two-compartment' }], ['rigid 1-compartment, 260 in', 96, 260, 120, 0, { comp: 1, rear: [1000], len: 260, kind: 'Rigid single-compartment' }], ['3-axle, 3 compartments, 300 in', 98, 300, 122, 0, { comp: 3, rear: [1600, 600], len: 300, kind: 'Three-axle three-compartment' }], ['heavy 4-compartment, 336 in', 100, 336, 124, 0, { comp: 4, rear: [1900, 900], len: 336, kind: 'Heavy four-compartment' }]],
    build: tanker }),
  fam({ cat: 'automotive/vehicles', title: 'Generic concrete mixer truck',
    desc: (v) => `${v.kind} concrete mixer truck, ${v.len} in long: a cab and chassis, a tilted mixing drum with a conical nose and ring bands, a drum cradle, discharge chute, ladder${v.tank ? ', a water tank' : ''} and ${v.rear.length + 1} axles with wheels.`,
    vs: [['2-axle, short drum, 260 in', 96, 260, 134, 0, { rear: [1000], len: 260, kind: 'Two-axle', tank: false }], ['3-axle, rear discharge, 300 in', 98, 300, 140, 0, { rear: [1500, 500], len: 300, kind: 'Three-axle', tank: true }], ['4-axle, large drum, 330 in', 100, 330, 146, 0, { rear: [1900, 900, 0].slice(0, 2), len: 330, kind: 'Four-axle', tank: true }]],
    build: mixer }),
  fam({ cat: 'automotive/vehicles', title: 'Generic flatbed lorry',
    desc: (v) => `${v.kind} flatbed lorry, ${v.len} in long: a cab and chassis, a flat deck with stake pockets and a headboard${v.walls ? ', drop sides and a tailgate' : ''}${v.crane ? ', a slewing loader crane' : ''}${v.lift ? ', a tail-lift' : ''} and ${v.rear.length + 1} axles with wheels.`,
    vs: [['light, drop sides, 216 in', 90, 216, 92, 0, { rear: [900], wr: 400, tw: 230, dual: false, walls: 350, len: 216, kind: 'Light drop-side' }], ['medium with tail-lift, 264 in', 96, 264, 100, 0, { rear: [1000], wr: 450, tw: 250, dual: true, lift: true, len: 264, kind: 'Medium tail-lift' }], ['heavy with loader crane, 312 in', 98, 312, 118, 0, { rear: [1500, 500], wr: 520, tw: 300, dual: true, crane: true, len: 312, kind: 'Heavy crane' }], ['tandem with drop sides, 336 in', 98, 336, 104, 0, { rear: [1700, 700], wr: 500, tw: 290, dual: true, walls: 400, len: 336, kind: 'Tandem drop-side' }]],
    build: flatbed }),
  fam({ cat: 'automotive/vehicles', title: 'Generic counterbalance forklift',
    desc: (v) => `${v.cap} counterbalance forklift, ${v.len} in long with forks: a chassis with a counterweight, seat, steering wheel, overhead guard, a two-stage mast with chains and a lift ram, a carriage with a backrest, forks and four wheels.`,
    vs: [['1 ton electric, 84 in', 36, 84, 80, 0, { fork: 800, mast: 0.97, wr: 170, tw: 100, len: 84, cap: '1 ton electric' }], ['1.5 ton electric, 100 in', 40, 100, 83, 0, { fork: 900, mast: 0.97, wr: 190, tw: 110, len: 100, cap: '1.5 ton electric' }], ['2.5 ton gas, 116 in', 44, 116, 84, 0, { fork: 1070, mast: 0.97, wr: 230, tw: 150, len: 116, cap: '2.5 ton gas' }], ['3.5 ton diesel, 128 in', 50, 128, 88, 0, { fork: 1220, mast: 0.97, wr: 280, tw: 180, len: 128, cap: '3.5 ton diesel' }], ['5 ton diesel, 148 in', 58, 148, 96, 0, { fork: 1370, mast: 0.97, wr: 330, tw: 220, len: 148, cap: '5 ton diesel' }]],
    build: forklift }),
  fam({ cat: 'automotive/vehicles', title: 'Generic go-kart',
    desc: (v) => `${v.kind} go-kart, ${v.len} in long: a tube frame, bucket seat, floor pan, steering wheel and column, a rear engine, side pods, bumpers and four small wheels.`,
    vs: [['junior, 58 in', 42, 58, 22, 0, { wr: 130, len: 58, kind: 'Junior' }], ['adult racing, 70 in', 50, 70, 24, 0, { wr: 140, len: 70, kind: 'Adult racing' }], ['senior wide-track, 72 in', 54, 72, 25, 0, { wr: 150, len: 72, kind: 'Senior wide-track' }], ['leisure, 76 in', 52, 76, 26, 0, { wr: 150, len: 76, kind: 'Leisure' }]],
    build: kart }),

  // ---------------------------------------------------------------- components (37)
  fam({ cat: 'automotive/components', title: 'Generic bare alloy rim',
    desc: (v) => `Bare ${v.dia} in alloy rim on two foot blocks: a barrel with both lips, ${v.spokes * (v.twin ? 2 : 1)} spokes, a hub bore and ${v.studs} stud holes.`,
    vs: [['15 in, five-spoke', 15.5, 7, 15.5, 0, { spokes: 5, studs: 4, twin: false, dia: 15 }], ['17 in, twin five-spoke', 17.5, 8, 17.5, 0, { spokes: 5, studs: 5, twin: true, dia: 17 }], ['19 in, seven-spoke', 19.5, 9, 19.5, 0, { spokes: 7, studs: 5, twin: false, dia: 19 }], ['22.5 in, truck, ten-spoke', 22.5, 8.5, 22.5, 0, { spokes: 10, studs: 10, twin: false, dia: '22.5' }]],
    build: rim }),
  fam({ cat: 'automotive/components', title: 'Generic spin-on oil filter',
    desc: (v) => `Spin-on oil filter, ${v.dia} in across: a ribbed canister with a domed top, a base plate with a gasket ring, a threaded centre boss and eight inlet holes.`,
    vs: [['small, 3 in', 3, 3, 3.6, 0, { dia: 3 }], ['standard, 3.7 in', 3.7, 3.7, 4.6, 0, { dia: 3.7 }], ['large, 5.2 in', 5.2, 5.2, 7, 0, { dia: 5.2 }]],
    build: oilFilter }),
  fam({ cat: 'automotive/components', title: 'Generic air filter housing',
    desc: (v) => v.round ? 'Round heavy-duty air cleaner: a cylindrical canister with ring ribs, a cone cap, a side outlet and two clips.' : `Air filter box, ${v.w} in wide: a lower housing and lid with pleated ribs, four clamps, an inlet duct, an outlet pipe and a sensor housing.`,
    vs: [['passenger car box, 16 in', 16, 10, 7, 0, { round: false, duct: 120, w: 16 }], ['heavy-duty round cleaner, 11 in', 11, 11, 18, 0, { round: true }], ['truck box, 24 in', 24, 14, 12, 0, { round: false, duct: 200, w: 24 }]],
    build: airBox }),
  fam({ cat: 'automotive/components', title: 'Generic alternator',
    desc: (v) => `${v.k} alternator: two end frames with vent slots, a stator barrel, mounting lugs, a ribbed pulley on a shaft, a regulator and an output stud.`,
    vs: [['70 A, 12 V', 12, 6.5, 6.5, 0, { k: '70 A 12 V' }], ['120 A, 12 V', 13, 7.5, 7.5, 0, { k: '120 A 12 V' }], ['heavy-duty, 24 V', 15, 9, 9, 0, { k: 'Heavy-duty 24 V' }]],
    build: alternator }),
  fam({ cat: 'automotive/components', title: 'Generic starter motor',
    desc: (v) => `${v.k} starter motor: a drive housing with a mounting flange and pinion, a main barrel with an end cap, a solenoid with terminals and studs.`,
    vs: [['compact, 11 in', 11, 5, 5, 0, { k: 'Compact' }], ['standard, 13 in', 13, 6, 6, 0, { k: 'Standard' }], ['heavy-duty, 17 in', 17, 8, 8, 0, { k: 'Heavy-duty' }]],
    build: starter }),
  fam({ cat: 'automotive/components', title: 'Generic coolant water pump',
    desc: (v) => `${v.k} water pump: a volute housing with a flat cover, a bearing neck, a pulley flange with bolts, a curved inlet pipe, an outlet stub, mounting lugs and a base block.`,
    vs: [['small, 9 in', 9, 6, 7, 0, { k: 'Small' }], ['standard, 12 in', 12, 7, 8.5, 0, { k: 'Standard' }], ['heavy-duty, 16 in', 16, 9, 11, 0, { k: 'Heavy-duty' }]],
    build: waterPump }),
  fam({ cat: 'automotive/components', title: 'Generic rear silencer',
    desc: (v) => `${v.k} rear silencer: a lofted shell with end caps, inlet and outlet pipes, seam rings, hanger brackets and two feet${v.shield ? ', with a heat shield' : ''}${v.dual ? ' and twin tail pipes' : ''}.`,
    vs: [['round, 24 in', 7, 24, 7, 0, { k: 'Round', shield: false, dual: false }], ['oval, 22 in', 11, 22, 6.5, 0, { k: 'Oval', shield: false, dual: false }], ['dual-outlet with heat shield, 28 in', 12, 28, 8, 0, { k: 'Dual-outlet', shield: true, dual: true }]],
    build: silencer }),
  fam({ cat: 'automotive/components', title: 'Generic brake drum',
    desc: (v) => `${v.dia} in brake drum: a drum with ${v.fins} cooling rings, a lip, a hub flange with ${v.studs} wheel studs and a centre pilot, on two blocks.`,
    vs: [['passenger, 10 in', 10, 5, 10, 0, { fins: 5, studs: 5, dia: 10 }], ['light truck, 12.5 in', 12.5, 7, 12.5, 0, { fins: 6, studs: 6, dia: 12.5 }], ['heavy truck, 16.5 in', 16.5, 9, 16.5, 0, { fins: 8, studs: 10, dia: 16.5 }]],
    build: brakeDrum }),
  fam({ cat: 'automotive/components', title: 'Generic headlamp unit',
    desc: (v) => `${v.k} headlamp unit: a housing and rim, a lens with a reflector cavity and inner lamp${v.pair ? ', two lamps in one housing' : ''}, side clips, a back connector block and two adjuster screws.`,
    vs: [['round, 7 in', 8, 5, 8, 0, { round: true, pair: false, k: 'Round' }], ['rectangular, 14 in', 14, 6, 6, 0, { round: false, pair: false, k: 'Rectangular' }], ['twin round pair, 16 in', 16, 6, 7, 0, { pair: true, k: 'Twin round' }]],
    build: headlamp }),
  fam({ cat: 'automotive/components', title: 'Generic drive axle shaft',
    desc: (v) => `Drive axle shaft, ${v.len} in long: a splined shaft, two ribbed rubber boots with clamps, outer and inner joint housings, a flange with six studs and two support cradles.`,
    vs: [['front-drive, 24 in', 24, 4, 4, 0, { shaft: 14, len: 24 }], ['long, 32 in', 32, 4.5, 4.5, 0, { shaft: 16, len: 32 }], ['truck, 44 in', 44, 6, 6, 0, { shaft: 24, len: 44 }]],
    build: cvAxle }),
  fam({ cat: 'automotive/components', title: 'Generic shock absorber',
    desc: (v) => `${v.k} shock absorber, ${v.h} in: a damper body with end caps, a piston rod, eye mounts with bushes${v.reservoir ? ', a remote reservoir with a hose' : ''}${v.spring ? ' and a coil spring on seats' : ''}.`,
    vs: [['twin-tube, 15 in', 3, 3, 15, 0, { reservoir: false, spring: false, k: 'Twin-tube', h: 15 }], ['remote reservoir, 17 in', 7, 3, 17, 0, { reservoir: true, spring: false, k: 'Remote-reservoir', h: 17 }], ['coil-over, 14 in', 8, 8, 14, 0, { reservoir: false, spring: true, k: 'Coil-over', h: 14 }]],
    build: shock }),
  fam({ cat: 'automotive/components', title: 'Generic cylinder head',
    desc: (v) => `Cylinder head for ${v.cyl} cylinders: a head casting with a deck face, ${v.cyl} plug wells with coils, a ribbed cam cover, ports on both sides and head-bolt bosses.`,
    vs: [['inline four, 18 in', 18, 8, 7, 0, { cyl: 4 }], ['inline six, 26 in', 26, 8, 7, 0, { cyl: 6 }], ['one V8 bank, 20 in', 20, 7, 7, 0, { cyl: 4 }]],
    build: cylHead }),

  // ---------------------------------------------------------------- workshop (37)
  fam({ cat: 'automotive/workshop', title: 'Generic bottle jack',
    desc: (v) => `${v.t} ton bottle jack: a base plate, pump block with release screw, cylinder body, ram, serrated saddle and a lever handle.`,
    vs: [['2 ton', 6, 12, 8, 0, { t: 2 }], ['6 ton', 7, 14, 10, 0, { t: 6 }], ['12 ton', 8.5, 16, 12, 0, { t: 12 }]],
    build: bottleJack }),
  fam({ cat: 'automotive/workshop', title: 'Generic workshop shelving',
    desc: (v) => `Workshop shelving with ${v.bays} bays of ${v.levels} levels: uprights, step beams, decking and rear braces, with ${v.items === 'tyres' ? 'tyres' : v.items === 'drums' ? 'oil drums' : 'part boxes'} stored on the lower levels.`,
    vs: [['parts boxes, 3 bays, 108 in', 108, 24, 78, 0, { bays: 3, levels: 4, items: 'boxes' }], ['tyre rack, 2 bays, 96 in', 96, 30, 72, 0, { bays: 2, levels: 3, items: 'tyres' }], ['oil drum rack, 2 bays, 96 in', 96, 36, 72, 0, { bays: 2, levels: 2, items: 'drums' }], ['heavy parts racking, 4 bays, 144 in', 144, 30, 84, 0, { bays: 4, levels: 5, items: 'boxes' }]],
    build: shelving }),
  fam({ cat: 'automotive/workshop', title: 'Generic workshop air compressor',
    desc: (v) => `${v.k} workshop air compressor: ${v.vert ? 'an upright air tank' : v.tanks + ' horizontal tank' + (v.tanks > 1 ? 's' : '')} with a finned pump head, belt guard, motor, gauges, a regulator, drain valve and feet${v.wheels ? ' with wheels' : ''}.`,
    vs: [['upright, 24 gal', 26, 22, 52, 0, { vert: true, k: 'Upright 24 gal' }], ['upright, 60 gal', 30, 26, 66, 0, { vert: true, k: 'Upright 60 gal' }], ['horizontal, 30 gal, wheeled', 38, 20, 34, 0, { vert: false, tanks: 1, wheels: true, k: 'Horizontal 30 gal' }], ['twin tank, 60 gal, wheeled', 44, 32, 36, 0, { vert: false, tanks: 2, wheels: true, k: 'Twin-tank 60 gal' }]],
    build: compressor }),
  fam({ cat: 'automotive/workshop', title: 'Generic wheel dolly',
    desc: (v) => `Wheel dolly: side rails, cross rails, ${v.cradle} roller cradle bars and four castors${v.handle ? ', a tubular handle' : ''}${v.tyre ? ' and a wheel loaded on the cradle' : ''}.`,
    vs: [['tyre skate, 28 in', 28, 22, 8, 0, { cradle: 4, handle: false, tyre: 0 }], ['truck dolly with handle, 30 in', 30, 26, 40, 0, { cradle: 3, handle: true, tyre: 340 }], ['low tow dolly, 36 in', 36, 20, 6, 0, { cradle: 3, handle: false, tyre: 0 }]],
    build: wheelDolly }),
  fam({ cat: 'automotive/workshop', title: 'Generic vehicle inspection pit',
    desc: (v) => `Vehicle inspection pit, ${v.len} in long: two raised steel kerbs, end walls, wheel guide rails, a safety rail across the end${v.stairs ? ', a grated stair landing' : ''}${v.bridge ? ', a removable cross bridge' : ''} and a lamp stand. The pit is shown dashed in plan.`,
    vs: [['short, 144 in', 54, 144, 40, 0, { stairs: false, bridge: false, len: 144 }], ['standard with stairs, 192 in', 60, 192, 40, 0, { stairs: true, bridge: false, len: 192 }], ['long with stairs, 240 in', 66, 240, 40, 0, { stairs: true, bridge: false, len: 240 }], ['coach pit with bridge, 288 in', 66, 288, 40, 0, { stairs: true, bridge: true, len: 288 }]],
    build: pit }),
  fam({ cat: 'automotive/workshop', title: 'Generic pressure washer',
    desc: (v) => `${v.k} pressure washer: a wheeled frame with a handle, ${v.hot ? 'a burner with flue, ' : ''}a motor with cooling fins, a pump head, a hose reel with hose and a spray lance holster.`,
    vs: [['electric, cold water', 22, 24, 36, 0, { hot: false, k: 'Electric cold-water' }], ['petrol, cold water', 28, 30, 40, 0, { hot: false, k: 'Petrol cold-water' }], ['hot water, burner', 30, 40, 44, 0, { hot: true, k: 'Hot-water' }]],
    build: pressureWasher }),
  fam({ cat: 'automotive/workshop', title: 'Generic lubricant hose reel rack',
    desc: (v) => `Lubricant hose reel rack with ${v.reels} reels: two posts, rails, flanged hose reels on axles and delivery hoses ending in metering nozzles.`,
    vs: [['4 reels, 60 in', 60, 14, 60, 0, { reels: 4 }], ['6 reels, 84 in', 84, 14, 60, 0, { reels: 6 }], ['8 reels, 108 in', 108, 14, 60, 0, { reels: 8 }]],
    build: lubeRack }),
  fam({ cat: 'automotive/workshop', title: 'Generic mechanic stool',
    desc: (v) => `${v.k} mechanic stool: a padded round seat, a gas-lift column and a five-leg base with castors${v.ring ? ', with a foot ring' : ''}${v.tray ? ' and a parts tray' : ''}.`,
    vs: [['low, 17 in', 15, 15, 17, 0, { ring: false, tray: false, k: 'Low' }], ['tall with foot ring, 30 in', 17, 17, 30, 0, { ring: true, tray: false, k: 'Tall' }], ['with parts tray, 19 in', 16, 16, 19, 0, { ring: false, tray: true, k: 'Tray' }]],
    build: stool }),
  fam({ cat: 'automotive/workshop', title: 'Generic exhaust fume extractor',
    desc: (v) => `Mobile exhaust fume extractor: a motor and fan housing, a louvred cabinet, ${v.coils} coils of flexible hose ending in a funnel nozzle, a carry handle and wheels.`,
    vs: [['single-vehicle, 30 in', 30, 24, 40, 0, { coils: 2, hose: 50 }], ['workshop trolley, 36 in', 36, 28, 44, 0, { coils: 3, hose: 60 }], ['heavy twin-hose, 42 in', 42, 30, 48, 0, { coils: 4, hose: 75 }]],
    build: extractor }),
  fam({ cat: 'automotive/workshop', title: 'Generic brake disc lathe',
    desc: (v) => `${v.floor ? 'Floor-standing' : 'Bench'} brake disc lathe: ${v.floor ? 'a cabinet stand, ' : ''}a bed, a headstock with spindle and a disc on the arbor, a tool carriage with a hand wheel and a cutting bit, and a control panel.`,
    vs: [['bench, 36 in', 36, 24, 26, 0, { floor: false }], ['floor-standing, 48 in', 48, 30, 50, 0, { floor: true }], ['heavy floor-standing, 56 in', 56, 32, 54, 0, { floor: true }]],
    build: brakeLathe }),
  fam({ cat: 'automotive/workshop', title: 'Generic chassis straightening bench',
    desc: (v) => `Chassis straightening bench, ${v.len} ft: two box-section rails, cross bridge members, ${v.legs * 2} tubular legs and ${v.towers.length} pulling tower${v.towers.length > 1 ? 's' : ''} with chain and clamp.`,
    vs: [['14 ft, 1 tower', 84, 168, 44, 0, { legs: 3, towers: [0.5], len: 14 }], ['16 ft, 2 towers', 86, 192, 46, 0, { legs: 4, towers: [0.3, 0.7], len: 16 }], ['18 ft, 3 towers', 88, 216, 48, 0, { legs: 4, towers: [0.2, 0.5, 0.8], len: 18 }], ['20 ft heavy, 4 towers', 92, 240, 50, 0, { legs: 5, towers: [0.15, 0.38, 0.62, 0.85], len: 20 }]],
    build: strBench }),

  // ---------------------------------------------------------------- charging (37)
  fam({ cat: 'automotive/charging', title: 'Generic DC fast charger',
    desc: (v) => `${v.k} DC fast charger: a plinth, cabinet with cooling louvres, a touch screen and card reader, a light strip, ${v.cables} cable holster${v.cables > 1 ? 's' : ''} with coiled cable and connector, and two guard bollards.`,
    vs: [['50 kW, one cable', 52, 26, 78, 0, { cables: 1, thick: 24, k: '50 kW' }], ['150 kW, two cables', 56, 28, 84, 0, { cables: 2, thick: 28, k: '150 kW' }], ['350 kW liquid-cooled, two cables', 64, 30, 90, 0, { cables: 2, thick: 36, k: '350 kW' }], ['150 kW with power cabinet, two cables', 60, 28, 84, 0, { cables: 2, thick: 28, panel: true, k: '150 kW satellite' }]],
    build: dcFast }),
  fam({ cat: 'automotive/charging', title: 'Generic AC charging pedestal',
    desc: (v) => `AC charging pedestal: a base plate, a slim body with a rounded cap, a status window and ${v.sockets === 1 ? 'one socket' : 'two sockets'} with covers${v.both ? ' on each face' : ''}${v.tether ? ' and a tethered cable with connector' : ''}.`,
    vs: [['single socket, 7 kW', 12, 20, 48, 0, { sockets: 1, both: false, tether: false }], ['two-sided twin, 22 kW', 14, 22, 56, 0, { sockets: 2, both: true, tether: false }], ['tethered cable, 22 kW', 14, 24, 54, 0, { sockets: 1, both: false, tether: true }]],
    build: pedestal }),
  fam({ cat: 'automotive/charging', title: 'Generic charging cable boom',
    desc: () => 'Charging cable boom: a base plate, a post, a swing boom with brace, a cable drop with a spring-balancer head, a connector and an isolator box.',
    vs: [['short, 108 in', 48, 30, 108, 0, { drop: 0.45 }], ['standard, 120 in', 72, 36, 120, 0, { drop: 0.5 }], ['depot, 168 in', 96, 40, 168, 0, { drop: 0.55 }]],
    build: overheadReel }),
  fam({ cat: 'automotive/charging', title: 'Generic charging bay layout',
    desc: (v) => `Charging bay, ${v.w} in wide: painted bay lines, a wheel stop with reflector posts, a sign post with plate${v.bollard ? ', two guard bollards' : ''}${v.shared ? ', a shared charger post with a cable' : ''}${v.hatch ? ' and a hatched access aisle' : ''}.`,
    vs: [['standard 90 degree, 108 in', 108, 216, 72, 0, { w: 108 }], ['with access aisle, 192 in', 192, 216, 72, 0, { w: 192, hatch: true }], ['double bay with shared post, 216 in', 216, 216, 80, 0, { w: 216, shared: true }], ['compact with bollards, 96 in', 96, 192, 72, 0, { w: 96, bollard: true }]],
    build: bay }),
  fam({ cat: 'automotive/charging', title: 'Generic compressed natural gas dispenser',
    desc: (v) => `Compressed natural gas dispenser with ${v.hoses} hose${v.hoses > 1 ? 's' : ''}: a plinth, a louvred cabinet with display and keypad, ${v.kind}, an emergency stop and two guard bollards.`,
    vs: [['one hose', 44, 24, 84, 0, { hoses: 1, hose: 18, kind: 'a nozzle holster with a hose', cab: false }], ['two hoses', 56, 26, 90, 0, { hoses: 2, hose: 18, kind: 'two nozzle holsters with hoses', cab: false }], ['heavy-duty, two hoses with cap', 64, 28, 98, 0, { hoses: 2, hose: 24, kind: 'two heavy nozzle holsters with hoses and a top cap', cab: true }]],
    build: gasDispenser }),
  fam({ cat: 'automotive/charging', title: 'Generic hydrogen dispenser',
    desc: (v) => `Hydrogen dispenser with ${v.hoses} hose${v.hoses > 1 ? 's' : ''}: a plinth, a tall louvred cabinet with display, ${v.kind}, an emergency stop and two guard bollards.`,
    vs: [['standard, one hose', 48, 26, 96, 0, { hoses: 1, hose: 16, kind: 'an insulated hose with a nozzle holster', cab: false }], ['tall, two hoses', 60, 28, 108, 0, { hoses: 2, hose: 16, kind: 'two insulated hoses with nozzle holsters', cab: false }], ['heavy-duty with canopy cap', 68, 30, 112, 0, { hoses: 2, hose: 22, kind: 'two heavy insulated hoses with nozzle holsters and a top cap', cab: true }]],
    build: gasDispenser }),
  fam({ cat: 'automotive/charging', title: 'Generic truck fuel island',
    desc: (v) => `Truck fuel island with ${v.disp} dispensers: a raised kerb with a pad, dispensers each with two nozzle holsters, hoses and a display head, two guard bollards${v.def ? ' and a diesel exhaust fluid unit' : ''}.`,
    vs: [['two dispensers, 168 in', 168, 48, 80, 0, { disp: 2 }], ['four dispensers, 288 in', 288, 48, 80, 0, { disp: 4 }], ['two dispensers and exhaust fluid, 192 in', 192, 48, 80, 0, { disp: 2, def: true }]],
    build: fuelIsland }),
  fam({ cat: 'automotive/charging', title: 'Generic gas cylinder exchange cage',
    desc: (v) => `Gas cylinder exchange cage holding ${v.rows * v.cols} cylinders: a framed mesh cage on a base pad, cylinders with collars and valves, a locking hasp and a sign panel.`,
    vs: [['six cylinders, 48 in', 48, 36, 48, 0, { rows: 2, cols: 3 }], ['twelve cylinders, 72 in', 72, 48, 60, 0, { rows: 3, cols: 4 }], ['twenty-four cylinders, 108 in', 108, 54, 72, 0, { rows: 3, cols: 8 }]],
    build: lpgCage }),
  fam({ cat: 'automotive/charging', title: 'Generic cycle pump station',
    desc: () => 'Cycle pump station: a base plate, a barrel with a cap, a piston rod with a T-handle, a pressure gauge and a coiled hose with a valve head.',
    vs: [['floor pump post, 36 in', 14, 14, 36, 0, { top: 0.86 }], ['tall pump station, 42 in', 16, 16, 42, 0, { top: 0.86, stand: true }], ['heavy-duty, 48 in', 18, 18, 48, 0, { top: 0.88 }]],
    build: bikePump }),
  fam({ cat: 'automotive/charging', title: 'Generic cycle repair stand',
    desc: (v) => `Cycle repair stand: a base plate, a post, a swing arm with a clamp head, a tool box and ${v.tools} tools on cables.`,
    vs: [['four tools, 66 in', 20, 20, 66, 0, { tools: 4 }], ['six tools, 72 in', 24, 24, 72, 0, { tools: 6 }]],
    build: repairStand }),
  fam({ cat: 'automotive/charging', title: 'Generic lamp-post charger',
    desc: (v) => `Lamp-post charger with ${v.sockets} socket${v.sockets > 1 ? 's' : ''}: a base flange, a tapered pole with a collar, a curved arm with a luminaire and a charging box with a door${v.banner ? ' and a banner arm' : ''}.`,
    vs: [['single socket, 18 ft', 48, 16, 216, 0, { sockets: 1 }], ['twin sockets, 18 ft', 48, 16, 216, 0, { sockets: 2 }], ['with banner arm, 21 ft', 52, 16, 252, 0, { sockets: 2, banner: true }]],
    build: lampCharger }),
  fam({ cat: 'automotive/charging', title: 'Generic connector holster bracket',
    desc: (v) => `Connector holster bracket: a wall plate with screw heads, a shelf with side cheeks, a connector cradle, ${v.hooks} cable hooks and a label bar.`,
    vs: [['two hooks, 24 in', 12, 8, 24, 0, { hooks: 2 }], ['four hooks, 30 in', 14, 9, 30, 0, { hooks: 4 }], ['five hooks, 36 in', 16, 10, 36, 0, { hooks: 5 }]],
    build: holster }),
];
