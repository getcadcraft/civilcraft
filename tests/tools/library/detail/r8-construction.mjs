/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, construction: more site equipment, temporary works, formwork and shoring, and tools. Original geometry; generic by type and size class. */
import { fam, cab, tbl, pull, T, GAP, leaves, F, FU, M, S, C, O, A } from './r4-kit.mjs';

const IN = 25.4, m = Math;
const tub = (a, p, q, r, seg = 5) => a.tube([p, q], [r, r], seg);
function whl(a, x, y, r, w = 60, zc) { const z = zc ?? a.Z0 + r; a.xcyl(x - w / 2, x + w / 2, y, z, r, 16); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL'); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, z, r * 0.4, 8); }
function rail(a, x0, y0, x1, y1, z0, z1, posts = 3, t = 14) { tub(a, [x0, y0, z1], [x1, y1, z1], t, 5); tub(a, [x0, y0, (z0 + z1) / 2], [x1, y1, (z0 + z1) / 2], t * 0.8, 5); for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); tub(a, [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1], t * 0.8, 5); } a.line(x0, y0, x1, y1, 'EQUIP-DETAIL'); }
function cst(a, x, y, h) { const r = h * 0.4; a.xcyl(x - 12, x + 12, y, a.Z0 + r, r, 12); a.box(x - 25, y - 30, a.Z0 + 2 * r, x + 25, y + 30, a.Z0 + h - 10); a.box(x - 30, y - 35, a.Z0 + h - 10, x + 30, y + 35, a.Z0 + h); a.rect(x - 30, y - 35, x + 30, y + 35, 'EQUIP-DETAIL'); }
const sz = (rows, f) => rows.map((r) => f(...r));

export default [
/* ---------------- equipment ---------------- */
fam({ cat: 'construction/equipment', title: 'Generic walk-behind pallet stacker, site',
  desc: (v) => `Walk-behind pallet stacker with a ${v.lh} in lift: two splayed outer legs with load wheels, a pair of forks, a two-stage mast with a carriage and chains, a hydraulic cylinder, a battery box, a steering wheel head on a tiller handle and a rear drive wheel.`,
  vs: sz([[63, 45, 60], [79, 45, 74], [98, 47, 90], [118, 47, 106], [138, 48, 122], [158, 48, 138], [177, 49, 154]], (lh, d, h) => [`${lh} in lift`, 36, d + 20, h + 20, 0, { lh }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, W } = a; a.outline();
    const lh = v.lh * IN * 0.5, mz = Z1 - 150;
    for (const sx of [-1, 1]) { const x = cx + sx * (W / 2 - 80); a.box(x - 50, YF + 20, Z0 + 60, x + 50, YB - 760, Z0 + 150); whl(a, x, YF + 120, 60, 70, Z0 + 60); a.box(x - 20, YF + 20, Z0 + 150, x + 20, YF + 800, Z0 + 175); a.rect(x - 50, YF + 20, x + 50, YB - 760, 'EQUIP-DETAIL'); }
    a.box(X0 + 40, YB - 840, Z0 + 60, X1 - 40, YB - 700, Z0 + 150);
    for (const sx of [-1, 1]) { const x = cx + sx * (W * 0.22); a.box(x - 50, YB - 760, Z0 + 150, x + 50, YB - 700, mz); a.box(x - 70, YB - 770, Z0 + 150, x + 70, YB - 740, Z0 + 250); a.box(x - 25, YB - 700, lh * 0.2, x + 25, YB - 650, lh * 0.2 + 900); }
    a.box(cx - W * 0.3, YB - 780, mz - 40, cx + W * 0.3, YB - 740, mz);
    a.box(cx - W * 0.3, YB - 820, Z0 + 180 + lh * 0.4, cx + W * 0.3, YB - 760, Z0 + 420 + lh * 0.4);
    for (const sx of [-1, 1]) { const x = cx + sx * (W * 0.22); a.box(x - 30, YF + 40, Z0 + 180 + lh * 0.4, x + 30, YB - 760, Z0 + 205 + lh * 0.4); }
    tub(a, [cx, YB - 790, Z0 + 150], [cx, YB - 790, Z0 + 180 + lh * 0.4], 28, 8); a.box(cx - W * 0.28, YB - 640, Z0 + 150, cx + W * 0.28, YB - 300, Z0 + 520); a.cyl(cx, YB - 150, Z0 + 20, Z0 + 150, 90, 12);
    tub(a, [cx, YB - 300, Z0 + 500], [cx, YB - 100, Z1 - 60], 18, 5); a.box(cx - 180, YB - 130, Z1 - 120, cx + 180, YB - 60, Z1 - 60); a.cyl(cx, YB - 95, Z1 - 60, Z1 - 30, 40, 10);
    a.rect(cx - W * 0.28, YB - 640, cx + W * 0.28, YB - 300, 'EQUIP-DETAIL'); a.circ(cx, YB - 150, 90, 'EQUIP-DETAIL');
    a.log('Added the outer legs with load wheels, forks, two-stage mast with carriage and ram, battery box, drive wheel and tiller handle (plan and 3D).');
  } }),

fam({ cat: 'construction/equipment', title: 'Generic vertical mast material lift',
  desc: (v) => `Push-around vertical mast material lift reaching ${v.rh} ft: a wheeled base with four outrigger feet, a stacked telescoping mast with guy ties, a winch box with a hand crank, a fork-style load tray and a safety pawl rail.`,
  vs: sz([[10, 36], [13, 40], [16, 44], [20, 48], [24, 52], [28, 56], [32, 60]], (rh, w) => [`${rh} ft reach`, w, w + 4, rh * 12 + 10, 0, { rh }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    a.box(cx - 150, YB - 800, Z0 + 80, cx + 150, YB - 100, Z0 + 180);
    for (const [x, y] of [[X0 + 100, YF + 100], [X1 - 100, YF + 100], [X0 + 100, YB - 100], [X1 - 100, YB - 100]]) { a.box(x - 60, y - 60, Z0, x + 60, y + 60, Z0 + 50); tub(a, [cx, cy, Z0 + 130], [x, y, Z0 + 50], 18, 5); a.rect(x - 60, y - 60, x + 60, y + 60, 'EQUIP-DETAIL'); }
    const ts = 4, mz = Z1 - 60; for (let i = 0; i < ts; i++) { const h = Z0 + 180 + (mz - Z0 - 180) * (i + 1) / ts, hw = 110 - i * 14; a.box(cx - hw, cy - hw, Z0 + 180 + (mz - Z0 - 180) * i / ts, cx + hw, cy + hw, h); }
    for (const [x, y] of [[X0 + 100, YF + 100], [X1 - 100, YB - 100]]) tub(a, [cx, cy, mz * 0.7 + Z0 * 0.3], [x, y, Z0 + 60], 6, 4);
    a.box(cx + 130, cy - 120, Z0 + 260, cx + 400, cy + 120, Z0 + 520); a.xcyl(cx + 400, cx + 520, cy, Z0 + 390, 22, 8); tub(a, [cx + 520, cy, Z0 + 390], [cx + 520, cy + 150, Z0 + 390], 14, 5);
    const tz = Z0 + 500 + (mz - Z0) * 0.3; a.box(cx - 80, YF + 60, tz, cx + 80, cy - 100, tz + 40); a.box(cx - 120, cy - 110, tz - 40, cx + 120, cy + 110, tz + 200); a.box(cx - 100, YF + 60, tz + 40, cx - 80, cy - 100, tz + 140); a.box(cx + 80, YF + 60, tz + 40, cx + 100, cy - 100, tz + 140);
    a.rect(cx - 110, cy - 110, cx + 110, cy + 110, 'EQUIP-DETAIL'); a.rect(cx - 80, YF + 60, cx + 80, cy - 100, 'EQUIP-DETAIL');
    a.log('Added the outrigger base with feet, telescoping mast sections with ties, winch box with crank, and the fork tray (plan and 3D).');
  } }),

fam({ cat: 'construction/equipment', title: 'Generic glazing trolley with vacuum lifter',
  desc: (v) => `Site glazing trolley for panes up to ${v.cap} lb: a tube-frame chassis on four braked castors, a raisable mast with a cross arm, a pivoting vacuum plate carrying two suction cups, a pump unit with a gauge and a push handle.`,
  vs: sz([[250, 36], [400, 40], [600, 44], [800, 48], [1000, 52], [1300, 56], [1700, 60]], (cap, w) => [`${cap} lb`, w, w + 24, 76 + cap / 50, 0, { cap }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
    const zb = Z0 + 170, hw = W / 2 - 60;
    for (const sx of [-1, 1]) { tub(a, [cx + sx * hw, YF + 80, zb], [cx + sx * hw, YB - 80, zb], 20, 5); cst(a, cx + sx * hw, YF + 80, 170); cst(a, cx + sx * hw, YB - 80, 170); }
    tub(a, [cx - hw, YB - 80, zb], [cx + hw, YB - 80, zb], 20, 5); tub(a, [cx - hw, YF + 80, zb], [cx + hw, YF + 80, zb], 20, 5); tub(a, [cx - hw, a.cy, zb], [cx + hw, a.cy, zb], 16, 5);
    const mz = Z1 - 200; a.box(cx - 50, YB - 300, zb, cx + 50, YB - 200, mz); a.box(cx - 70, YB - 330, zb, cx + 70, YB - 170, zb + 100);
    tub(a, [cx - hw * 0.8, YF + 200, mz - 200], [cx + hw * 0.8, YF + 200, mz - 200], 22, 6); tub(a, [cx, YB - 250, mz - 200], [cx, YF + 200, mz - 200], 24, 6);
    a.box(cx - hw * 0.9, YF + 120, mz - 600, cx + hw * 0.9, YF + 180, mz - 120); for (const sx of [-0.55, 0.55]) for (const sz2 of [0.3, 0.75]) a.cyl(cx + sx * hw, YF + 100, mz - 600 + 480 * sz2 - 40, mz - 600 + 480 * sz2 + 40, 55, 10);
    a.box(cx + 120, YB - 360, zb + 100, cx + 340, YB - 180, zb + 340); a.cyl(cx + 230, YB - 190, zb + 260, zb + 262, 50, 10); tub(a, [cx + 200, YB - 360, zb + 250], [cx, YF + 160, mz - 400], 6, 4);
    tub(a, [cx - 120, YB - 250, mz - 100], [cx - 120, YB - 40, Z0 + 700], 16, 5); tub(a, [cx + 120, YB - 250, mz - 100], [cx + 120, YB - 40, Z0 + 700], 16, 5); tub(a, [cx - 120, YB - 40, Z0 + 700], [cx + 120, YB - 40, Z0 + 700], 16, 5);
    a.rect(X0 + 40, YF + 60, X1 - 40, YB - 60, 'EQUIP-DETAIL'); a.rect(cx - hw * 0.9, YF + 120, cx + hw * 0.9, YF + 180, 'EQUIP'); a.line(cx, YF + 200, cx, YB - 250, 'EQUIP-DETAIL');
    a.log('Added the tube chassis on four castors, mast with cross arm, vacuum plate with two cups, pump with gauge and the push handle (plan and 3D).');
  } }),

fam({ cat: 'construction/equipment', title: 'Generic concrete placing bucket on a stand',
  desc: (v) => `Crane-lifted concrete placing bucket of ${v.cy} cubic yard on a tube-frame stand: a conical steel hopper, a lever-operated bottom gate with a discharge chute, two lifting lugs and a four-leg chain bridle, side handles and a stand with cross bracing.`,
  vs: sz([[0.5, 36, 52], [1, 44, 62], [1.5, 52, 70], [2, 58, 76], [2.5, 62, 80], [3, 66, 86], [4, 72, 94]], (cy, w, h) => [`${cy} cu yd`, w, w, h, 0, { cy }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy: cyy, W } = a; a.outline();
    const r = W / 2 - 60, zs = Z0 + 420;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = cx + sx * (r * 0.75), y = cyy + sy * (r * 0.75); tub(a, [x, y, Z0], [x, y, zs], 20, 5); a.box(x - 50, y - 50, Z0, x + 50, y + 50, Z0 + 20); }
    for (const sy of [-1, 1]) tub(a, [cx - r * 0.75, cyy + sy * r * 0.75, zs - 100], [cx + r * 0.75, cyy + sy * r * 0.75, zs - 100], 12, 4);
    for (const sx of [-1, 1]) tub(a, [cx + sx * r * 0.75, cyy - r * 0.75, zs - 100], [cx + sx * r * 0.75, cyy + r * 0.75, zs - 100], 12, 4);
    a.cone(cx, cyy, zs, zs + 260, 130, r * 0.9, 20); a.cyl(cx, cyy, zs + 260, Z1 - 450, r, 24); a.cyl(cx, cyy, Z1 - 450, Z1 - 420, r + 15, 24);
    a.cyl(cx, cyy, zs - 60, zs + 20, 120, 14); a.box(cx - 40, cyy - 200, zs - 40, cx + 40, cyy - 120, zs + 30); tub(a, [cx + 40, cyy - 160, zs - 10], [cx + r * 0.9, cyy - 300, zs + 200], 10, 4);
    for (const sx of [-1, 1]) { a.box(cx + sx * (r + 5) - 10, cyy - 60, Z1 - 800, cx + sx * (r + 5) + 10, cyy + 60, Z1 - 560); tub(a, [cx + sx * r * 0.95, cyy, Z1 - 450], [cx, cyy, Z1 - 100], 7, 4); }
    a.box(cx - 60, cyy - 40, Z1 - 120, cx + 60, cyy + 40, Z1 - 20);
    a.circ(cx, cyy, r, 'EQUIP'); a.circ(cx, cyy, 130, 'EQUIP-DETAIL'); a.rect(cx - r * 0.75 - 50, cyy - r * 0.75 - 50, cx + r * 0.75 + 50, cyy + r * 0.75 + 50, 'EQUIP-DETAIL');
    a.log('Added the conical hopper, bottom gate with chute and lever, lifting bridle with lugs, side handles and the braced four-leg stand (plan and 3D).');
  } }),

/* ---------------- temporary works ---------------- */
fam({ cat: 'construction/temporary', title: 'Generic covered pedestrian walkway, site',
  desc: (v) => `Covered site walkway ${v.len} ft long and ${v.wd} ft wide: steel posts every 8 ft with a roof of ply sheeting and a timber parapet upstand, handrail-height side screens of ply on one side and mesh on the other, a toe board, and a light on the soffit.`,
  vs: sz([[16, 5], [24, 5], [32, 5], [16, 8], [24, 8], [32, 8], [48, 8]], (len, wd) => [`${len} ft long, ${wd} ft wide`, len * 12, wd * 12 + 8, 108, 0, { len, wd }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    const n = m.round(v.len / 8), bay = (W - 160) / n, y0 = YF + 60, y1 = YB - 60;
    for (let i = 0; i <= n; i++) { const x = X0 + 80 + i * bay; for (const y of [y0, y1]) { a.box(x - 50, y - 50, Z0, x + 50, y + 50, Z0 + 20); a.box(x - 35, y - 35, Z0 + 20, x + 35, y + 35, Z1 - 250); } a.box(x - 30, y0, Z1 - 330, x + 30, y1, Z1 - 250); a.line(x, y0, x, y1, 'EQUIP-DETAIL'); }
    a.box(X0, y0 - 80, Z1 - 250, X1, y1 + 80, Z1 - 210); a.box(X0, y0 - 80, Z1 - 210, X1, y0 - 60, Z1 - 100); a.box(X0, y1 + 60, Z1 - 210, X1, y1 + 80, Z1 - 100);
    a.box(X0 + 40, y0 - 14, Z0 + 20, X1 - 40, y0, Z0 + 1150); for (const z of [0.35, 0.65, 0.95]) tub(a, [X0 + 80, y1, Z0 + 1300 * z], [X1 - 80, y1, Z0 + 1300 * z], 9, 4); a.box(X0 + 40, y1 - 10, Z0 + 20, X1 - 40, y1, Z0 + 170);
    for (let i = 0; i < n; i++) { const x = X0 + 80 + (i + 0.5) * bay; a.box(x - 150, cy - 30, Z1 - 330, x + 150, cy + 30, Z1 - 300); }
    a.rect(X0, y0 - 80, X1, y1 + 80, 'EQUIP'); a.line(X0, y0, X1, y0, 'EQUIP-DETAIL'); a.line(X0, y1, X1, y1, 'EQUIP-DETAIL');
    a.log('Added the posts on base plates, roof beams and sheeting with parapets, ply and mesh side screens, toe board and soffit lights (plan and 3D).');
  } }),

fam({ cat: 'construction/temporary', title: 'Generic steel trench cover plate stack',
  desc: (v) => `Stack of ${v.n} steel trench cover plates, each 8 ft by 4 ft: chequer-pattern top, two lifting holes with recessed pockets, edge ribs underneath and a pair of timber bearers under the pile.`,
  vs: sz([[1, 8], [2, 10], [3, 12], [4, 14], [5, 16], [6, 18], [8, 22]], (n, h) => [`${n} plate${n > 1 ? 's' : ''}`, 99, 51, h + 4, 0, { n }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    for (const x of [X0 + 300, X1 - 600]) a.box(x, YF + 30, Z0, x + 300, YB - 30, Z0 + 90);
    for (let i = 0; i < v.n; i++) { const z0 = Z0 + 90 + i * 24; a.box(X0 + 20, YF + 20, z0, X1 - 20, YB - 20, z0 + 22); for (const x of [X0 + 300, X1 - 300]) a.box(x - 15, YF + 20, z0 - 0 + 0.01, x + 15, YB - 20, z0 + 22); }
    const zt = Z0 + 90 + v.n * 24; for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) a.box(X0 + 250 + k * 280, YF + 120 + j * 300, zt, X0 + 250 + k * 280 + 150, YF + 135 + j * 300, zt + 4);
    for (const x of [X0 + 400, X1 - 400]) { a.cyl(x, cy, zt, zt + 4, 40, 10); a.circ(x, cy, 40, 'EQUIP-DETAIL'); a.circ(x, cy, 60, 'EQUIP-DETAIL'); }
    a.rect(X0 + 20, YF + 20, X1 - 20, YB - 20, 'EQUIP'); a.line(X0 + 300, YF + 20, X0 + 300, YB - 20, 'EQUIP-DETAIL'); a.line(X1 - 300, YF + 20, X1 - 300, YB - 20, 'EQUIP-DETAIL');
    a.log('Added the timber bearers, the stacked plates with edge ribs, the chequer top and the lifting-hole pockets (plan and 3D).');
  } }),

fam({ cat: 'construction/temporary', title: 'Generic debris chute run',
  desc: (v) => `Vertical debris chute of ${v.n} tapered plastic sections: a hopper with a loading collar and hinged door at the top, sections hung on chain links with steel hoops, a bracket back to the floor edge with a wall clamp, and a lower discharge sleeve with a bin plate.`,
  vs: sz([[3, 90], [4, 114], [5, 138], [6, 162], [8, 210], [10, 258], [12, 306]], (n, h) => [`${n} sections`, 30, 36, h, 0, { n }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
    const sh = (Z1 - Z0 - 600) / v.n, yb = YB - 200;
    a.cone(cx, yb - 20, Z1 - 440, Z1 - 150, 150, 300, 16); a.cyl(cx, yb - 20, Z1 - 150, Z1 - 80, 320, 16); a.box(cx - 150, yb - 340, Z1 - 450, cx + 150, yb - 280, Z1 - 150);
    for (let i = 0; i < v.n; i++) { const z0 = Z1 - 440 - (i + 1) * sh, z1 = Z1 - 440 - i * sh; a.cone(cx, yb - 20, z0 + 20, z1, 160 + 0 * i, 170, 16); a.cyl(cx, yb - 20, z1 - 20, z1 + 10, 195, 16); }
    a.cyl(cx, yb - 20, Z0 + 200, Z0 + 400, 150, 14); a.box(cx - 300, yb - 320, Z0, cx + 300, yb + 280, Z0 + 40); a.box(cx - 20, yb - 20, Z0 + 40, cx + 20, yb + 20, Z0 + 200);
    for (const sx of [-1, 1]) { a.box(cx + sx * 230 - 15, yb + 140, Z0 + 150, cx + sx * 230 + 15, YB - 10, Z1 - 100); tub(a, [cx + sx * 230, yb + 140, Z1 - 300], [cx + sx * 190, yb - 20, Z1 - 300], 10, 4); }
    a.circ(cx, yb - 20, 195, 'EQUIP'); a.circ(cx, yb - 20, 160, 'EQUIP-DETAIL'); a.rect(cx - 300, yb - 320, cx + 300, yb + 280, 'EQUIP-DETAIL'); a.line(cx - 230, yb + 140, cx + 230, yb + 140, 'EQUIP-DETAIL');
    a.log('Added the loading hopper with door, the tapered hooped sections, the wall brackets and clamps, discharge sleeve and bin plate (plan and 3D).');
  } }),

fam({ cat: 'construction/temporary', title: 'Generic double-wall site fuel tank',
  desc: (v) => `Bunded site fuel tank of ${v.gal} US gallon: a horizontal cylindrical tank inside a bund skid with fork pockets, a top manway, a vent, a gauge, a hand-pump and hose reel cabinet with a lockable door, a nozzle holder and a spill tray.`,
  vs: sz([[100, 48, 30, 40], [250, 66, 32, 44], [500, 84, 40, 52], [1000, 108, 48, 60], [2000, 132, 56, 68], [3000, 156, 62, 74], [5000, 190, 72, 84]], (gal, w, d, h) => [`${gal} gal`, w, d, h, 0, { gal }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    a.box(X0, YF, Z0 + 100, X1, YB, Z0 + 140); for (const [x0, x1, y0, y1] of [[X0, X1, YF, YF + 40], [X0, X1, YB - 40, YB], [X0, X0 + 40, YF, YB], [X1 - 40, X1, YF, YB]]) a.box(x0, y0, Z0 + 140, x1, y1, Z0 + 330);
    for (const y of [YF + D * 0.25, YB - D * 0.25]) a.box(X0 + 100, y - 60, Z0, X1 - 100, y + 60, Z0 + 100);
    const tr = m.min(D * 0.3, (Z1 - Z0 - 400) / 2), tz = Z0 + 330 + tr + 40, tx0 = X0 + 120, tx1 = X1 - W * 0.22;
    a.xcyl(tx0, tx1, YB - D * 0.4, tz, tr, 24); a.xcyl(tx0 + 4, tx1 - 4, YB - D * 0.4, tz, tr + 18, 24); for (const x of [tx0 + 150, tx1 - 150]) a.box(x - 40, YB - D * 0.4 - tr, Z0 + 330, x + 40, YB - D * 0.4 + tr, tz - tr + 60);
    a.cyl((tx0 + tx1) / 2, YB - D * 0.4, tz + tr, tz + tr + 80, 130, 14); a.cyl(tx0 + 250, YB - D * 0.4, tz + tr, tz + tr + 120, 20, 8); a.cyl(tx1 - 200, YB - D * 0.4, tz + tr, tz + tr + 90, 40, 8);
    const cw = W * 0.2; a.box(X1 - cw - 60, YF + 90, Z0 + 330, X1 - 60, YB - 90, Z1); a.box(X1 - cw - 70, YF + 90, Z1 - 20, X1 - 50, YB - 90, Z1 + 0.01);
    a.cyl(X1 - cw / 2 - 60, YF + 60, Z0 + 360, Z0 + 480, 60, 8); a.box(X1 - 60, YF + 150, Z0 + 700, X1 - 20, YF + 300, Z0 + 800); a.rect(X1 - cw - 60, YF + 90, X1 - 60, YB - 90, 'EQUIP-DETAIL');
    a.rect(tx0, YB - D * 0.4 - tr, tx1, YB - D * 0.4 + tr, 'EQUIP'); a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP-DETAIL'); a.arc(X1 - 60, YF + 90, 300, 90, 180);
    a.log('Added the bund skid with fork pockets and walls, saddle-mounted tank in a second shell, manway, vent and gauge, and the pump cabinet with door and nozzle holder (plan and 3D).');
  } }),

fam({ cat: 'construction/temporary', title: 'Generic site loading ramp, steel',
  desc: (v) => `Steel loading ramp ${v.len} ft long and ${v.wd} ft wide for site trolleys and pallet trucks: a ribbed tread deck, two tapered side kerbs with handrails, a hinged lip plate at the top, a rubber foot pad and cross bracing under the deck.`,
  vs: sz([[6, 3], [8, 3], [10, 3], [12, 4], [14, 4], [16, 5], [20, 6]], (len, wd) => [`${len} ft long, ${wd} ft wide`, wd * 12, len * 12, m.ceil(40 + len * 1.55), 0, { len, wd }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline(); const len0 = v.len;
    const zt = Z0 + 80 + len0 * 38, dk = [[X0 + 40, YF + 40, Z0 + 40], [X1 - 40, YF + 40, Z0 + 40], [X1 - 40, YB - 120, zt], [X0 + 40, YB - 120, zt]];
    const n = 24; for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 1) / n, y0 = YF + 40 + (YB - 160 - YF) * f0, y1 = YF + 40 + (YB - 160 - YF) * f1, z0 = Z0 + 40 + (zt - Z0 - 40) * f0, z1 = Z0 + 40 + (zt - Z0 - 40) * f1;
      a.prism([[X0 + 40, y0], [X1 - 40, y0], [X1 - 40, y1], [X0 + 40, y1]], m.min(z0, z1) - 40, m.max(z0, z1)); a.box(X0 + 40, y0 + 10, z1, X1 - 40, y0 + 25, z1 + 6); }
    a.box(X0 + 40, YB - 160, zt - 40, X1 - 40, YB - 40, zt); a.box(X0 + 40, YB - 40, zt - 80, X1 - 40, YB, zt); a.box(X0 + 60, YF, Z0, X1 - 60, YF + 80, Z0 + 30);
    for (const sx of [-1, 1]) { const x = cx + sx * (W / 2 - 60); tub(a, [x, YF + 100, Z0 + 40], [x, YF + 100, Z0 + 940], 12, 4); tub(a, [x, YB - 160, zt], [x, YB - 160, zt + 900], 12, 4); tub(a, [x, YF + 100, Z0 + 940], [x, YB - 160, zt + 900], 14, 5); tub(a, [x, YF + 100, Z0 + 500], [x, YB - 160, zt + 450], 10, 4); a.box(x - 15, YF + 40, Z0 + 40, x + 15, YB - 120, zt - 40 + 0.01 + 40 - 40 + 60); }
    a.rect(X0 + 40, YF + 40, X1 - 40, YB - 120, 'EQUIP'); a.rect(X0 + 40, YB - 160, X1 - 40, YB - 40, 'EQUIP-DETAIL'); for (let y = YF + 200; y < YB - 200; y += 160) a.line(X0 + 40, y, X1 - 40, y, 'EQUIP-DETAIL');
    a.log('Added the ribbed sloped deck, side kerbs with handrails, hinged lip plate, foot pad and underside bracing (plan and 3D).');
  } }),

/* ---------------- formwork and shoring ---------------- */
fam({ cat: 'construction/formwork', title: 'Generic trench shield box',
  desc: (v) => `Trench shield for a trench ${v.tw} ft wide: two steel side panels ${v.len} ft long, ${v.ph} ft tall, a skin plate with a welded rib frame and a lifting lug on each panel, held apart by four adjustable spreader tubes with end shoes.`,
  vs: sz([[3, 8, 4], [4, 8, 4], [4, 10, 6], [5, 10, 6], [6, 12, 6], [7, 12, 8], [8, 16, 8]], (tw, len, ph) => [`${tw} ft wide, ${len} ft long, ${ph} ft high`, tw * 12 + 8, len * 12, ph * 12, 0, { tw, len, ph }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    const t = 60; for (const sx of [-1, 1]) { const xo = sx < 0 ? X0 : X1 - t; a.box(xo, YF + 10, Z0 + 50, xo + t, YB - 10, Z1 - 20);
      const xi = sx < 0 ? X0 + t : X1 - t - 70; for (let y = YF + 300; y < YB - 100; y += (YB - YF - 600) / 3) a.box(xi + (sx < 0 ? -60 : 60) - 25, y - 30, Z0 + 50, xi + (sx < 0 ? -60 : 60) + 25, y + 30, Z1 - 20);
      a.box(xo - 10, YF + 10, Z0, xo + t + 10, YB - 10, Z0 + 50); a.box(xo + 5, cy - 100, Z1 - 20, xo + t - 5, cy + 100, Z1 + 0.01); a.cyl(xo + t / 2, cy, Z1 - 120, Z1 - 20, 40, 8); a.rect(xo, YF + 10, xo + t, YB - 10, 'EQUIP'); }
    for (const y of [YF + (YB - YF) * 0.14, YF + (YB - YF) * 0.4, YF + (YB - YF) * 0.6, YF + (YB - YF) * 0.86]) for (const z of [Z0 + (Z1 - Z0) * 0.3, Z0 + (Z1 - Z0) * 0.78]) { tub(a, [X0 + t, y, z], [X1 - t, y, z], 22, 6); a.box(X0 + t, y - 50, z - 50, X0 + t + 20, y + 50, z + 50); a.box(X1 - t - 20, y - 50, z - 50, X1 - t, y + 50, z + 50); }
    for (const y of [YF + (YB - YF) * 0.14, YF + (YB - YF) * 0.4, YF + (YB - YF) * 0.6, YF + (YB - YF) * 0.86]) a.line(X0 + t, y, X1 - t, y, 'EQUIP-DETAIL');
    a.log('Added the two ribbed side panels with lifting lugs and the four adjustable spreader tubes with end shoes (plan and 3D).');
  } }),

fam({ cat: 'construction/formwork', title: 'Generic cantilever loading platform, scaffold',
  desc: (v) => `Cantilever material platform ${v.w} ft wide projecting ${v.pr} ft from the slab edge: two steel main beams with bolted slab anchors, tubular back-ties, a plank deck, toe boards, a full guardrail with a drop gate and diagonal support struts underneath.`,
  vs: sz([[6, 4], [8, 4], [8, 5], [10, 5], [10, 6], [12, 6], [14, 7]], (w, pr) => [`${w} ft wide, ${pr} ft out`, w * 12, pr * 12 + 36, 66, 0, { w, pr }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
    const pr = v.pr * 12 * IN, zd = Z0 + 280, yo = YB - 500;
    for (const x of [X0 + W * 0.2, X1 - W * 0.2]) { a.box(x - 50, YF + 40, zd - 150, x + 50, YB - 40, zd); a.box(x - 90, YB - 500, Z0 + 20, x + 90, YB - 440, zd - 150 + 0.01 + 500); tub(a, [x, YF + 200, zd - 150], [x, YB - 440, zd + 200], 18, 5); tub(a, [x, YB - 40, zd], [x, YB - 40, Z1 - 400], 16, 5); a.box(x - 80, YB - 80, Z0 + 40, x + 80, YB - 30, Z0 + 140); a.rect(x - 50, YF + 40, x + 50, YB - 40, 'EQUIP-DETAIL'); }
    a.box(X0 + 20, YF + 20, zd, X1 - 20, YB - 100, zd + 50); for (let y = YF + 60; y < YB - 100; y += 100) a.line(X0 + 20, y, X1 - 20, y, 'EQUIP-DETAIL');
    a.box(X0 + 20, YF + 20, zd + 50, X1 - 20, YF + 35, zd + 200); a.box(X0 + 20, YF + 20, zd + 50, X0 + 35, YB - 100, zd + 200); a.box(X1 - 35, YF + 20, zd + 50, X1 - 20, YB - 100, zd + 200);
    const gz = Z1 - 10; for (const [x0, y0, x1, y1] of [[X0 + 25, YF + 25, X1 - 25, YF + 25], [X0 + 25, YF + 25, X0 + 25, YB - 100], [X1 - 25, YF + 25, X1 - 25, YB - 100]]) { rail(a, x0, y0, x1, y1, zd + 50, zd + 1100, 3, 14); }
    tub(a, [cx, YF + 25, zd + 50], [cx, YF + 25, zd + 1100], 10, 4); a.rect(X0 + 20, YF + 20, X1 - 20, YB - 100, 'EQUIP'); a.arc(cx - W * 0.15, YF + 25, W * 0.3, 90, 180);
    a.log('Added the main beams with slab anchors and back-ties, the plank deck, toe boards, guardrail with drop gate and the underside struts (plan and 3D).');
  } }),

fam({ cat: 'construction/formwork', title: 'Generic steel sheet pile stack',
  desc: (v) => `Stack of ${v.n} corrugated steel sheet piles ${v.len} ft long on timber dunnage: each pile a trough section with interlocking edge claws, a lifting hole at the head and a pointed toe, laid in layers of four.`,
  vs: sz([[4, 10], [8, 15], [12, 20], [16, 25], [20, 30], [24, 35], [28, 40]], (n, len) => [`${n} piles, ${len} ft`, 60, len * 12 + 12, 12 + m.ceil(n / 4) * 3, 0, { n, len }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, W, D } = a; a.outline();
    const pw = W / 4 - 4, ph = 52; const layers = m.ceil(v.n / 4);
    for (const y of [YF + 200, cx * 0 + (YF + YB) / 2, YB - 200]) a.box(X0 + 10, y - 50, Z0, X1 - 10, y + 50, Z0 + 90);
    let k = 0; for (let l = 0; l < layers; l++) for (let i = 0; i < 4 && k < v.n; i++, k++) { const x0 = X0 + 8 + i * (pw + 4), z0 = Z0 + 90 + l * (ph + 4);
      a.prism([[x0, YF + 20], [x0 + pw, YF + 20], [x0 + pw, YB - 20], [x0, YB - 20]], z0, z0 + 12);
      a.box(x0 + pw * 0.2, YF + 20, z0 + 12, x0 + pw * 0.35, YB - 20, z0 + ph); a.box(x0 + pw * 0.65, YF + 20, z0, x0 + pw * 0.8, YB - 20, z0 + ph - 12); a.box(x0, YF + 20, z0, x0 + 16, YB - 20, z0 + 22); a.box(x0 + pw - 16, YF + 20, z0 + ph - 22, x0 + pw, YB - 20, z0 + ph);
      a.cyl(x0 + pw / 2, YB - 80, z0 + ph - 12, z0 + ph + 0.01 - 0 + 0.5, 25, 8); if (l === layers - 1) a.circ(x0 + pw / 2, YB - 80, 25, 'EQUIP-DETAIL'); }
    for (let i = 0; i <= 4; i++) a.line(X0 + 8 + i * (pw + 4), YF + 20, X0 + 8 + i * (pw + 4), YB - 20, 'EQUIP-DETAIL'); a.rect(X0 + 8, YF + 20, X1 - 8, YB - 20, 'EQUIP');
    a.log('Added the timber dunnage, the layers of trough-section piles with edge claws, lifting holes and pointed toes (plan and 3D).');
  } }),

/* ---------------- tools ---------------- */
fam({ cat: 'construction/tools', title: 'Generic rotating laser level on tripod',
  desc: (v) => `Site rotating laser level on an extendable tripod: ${v.ht} in working height, three splayed telescoping legs with locking clamps and rubber feet, a head plate with a levelling base, a laser body with a spinning head dome, a handle and a battery cap.`,
  vs: sz([[36, 30], [44, 34], [52, 38], [60, 42], [68, 46], [76, 50], [84, 54]], (ht, w) => [`${ht} in high`, w, w, ht + 6, 0, { ht }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W } = a; a.outline();
    const zh = Z1 - 300, rr = W / 2 - 40;
    for (let i = 0; i < 3; i++) { const g = i * 2 * m.PI / 3 + m.PI / 2, fx = cx + m.cos(g) * rr, fy = cy + m.sin(g) * rr; tub(a, [cx, cy, zh], [fx, fy, Z0 + 30], 22, 6); const mx = cx + (fx - cx) * 0.6, my = cy + (fy - cy) * 0.6; a.cyl(mx, my, Z0 + (zh - Z0) * 0.4, Z0 + (zh - Z0) * 0.4 + 70, 32, 8); a.cyl(fx, fy, Z0, Z0 + 40, 30, 8); a.circ(fx, fy, 30, 'EQUIP-DETAIL'); a.line(cx, cy, fx, fy, 'EQUIP-DETAIL'); }
    a.cyl(cx, cy, zh - 30, zh + 20, 130, 18); a.cyl(cx, cy, zh + 20, zh + 60, 90, 14);
    a.box(cx - 60, cy - 60, zh + 60, cx + 60, cy + 60, Z1 - 100); a.cyl(cx, cy, Z1 - 100, Z1 - 40, 55, 14); a.cone(cx, cy, Z1 - 40, Z1, 55, 30, 12);
    tub(a, [cx - 55, cy, zh + 180], [cx - 55, cy, Z1 - 120], 10, 4); a.cyl(cx + 55, cy, zh + 100, zh + 190, 14, 8); a.circ(cx, cy, 130, 'EQUIP-DETAIL');
    a.log('Added the three telescoping legs with clamps and feet, the head plate, laser body with spinning dome, handle and battery cap (plan and 3D).');
  } }),

fam({ cat: 'construction/tools', title: 'Generic site air hose reel cart',
  desc: (v) => `Pneumatic hose reel cart with ${v.hl} ft of air hose: a tube-frame cart on two pneumatic wheels and a nose stand, a large drum reel with a crank handle, a pressure gauge and manifold with two quick couplers, a hose guide and a tool rest.`,
  vs: sz([[50, 28, 30, 32], [75, 30, 32, 34], [100, 32, 36, 36], [150, 36, 40, 38], [200, 40, 44, 40], [250, 44, 48, 42], [300, 48, 52, 44]], (hl, w, d, h) => [`${hl} ft hose`, w, d, h, 0, { hl }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    for (const sx of [-1, 1]) whl(a, cx + sx * (W / 2 - 50), YB - 260, 260, 70);
    const dr = m.min(W * 0.36, (Z1 - Z0) * 0.4);
    for (const sx of [-1, 1]) { tub(a, [cx + sx * (W / 2 - 100), YB - 260, Z0 + 260], [cx + sx * (W / 2 - 100), YF + 200, Z0 + 140], 15, 5); tub(a, [cx + sx * (W / 2 - 100), YB - 260, Z0 + 260], [cx + sx * 120, YB - 80, Z1 - 80], 15, 5); }
    tub(a, [cx - 120, YB - 80, Z1 - 80], [cx + 120, YB - 80, Z1 - 80], 18, 5); tub(a, [cx - (W / 2 - 100), YF + 200, Z0 + 140], [cx + (W / 2 - 100), YF + 200, Z0 + 140], 15, 5); a.box(cx - 130, YF + 150, Z0, cx + 130, YF + 260, Z0 + 140);
    const rz = Z0 + 300 + dr * 0.8, ry = cy - 40; a.xcyl(cx - W * 0.2, cx + W * 0.2, ry, rz, dr, 24); a.xcyl(cx - W * 0.2 - 12, cx - W * 0.2 + 12, ry, rz, dr + 20, 24); a.xcyl(cx + W * 0.2 - 12, cx + W * 0.2 + 12, ry, rz, dr + 20, 24); a.xcyl(cx - W * 0.2, cx + W * 0.2, ry, rz, dr * 0.35, 12);
    tub(a, [cx + W * 0.2, ry, rz], [cx + W * 0.2 + 120, ry, rz], 12, 4); tub(a, [cx + W * 0.2 + 120, ry, rz], [cx + W * 0.2 + 120, ry - 120, rz + 40], 10, 4); a.cyl(cx + W * 0.2 + 120, ry - 120, rz + 40, rz + 70, 22, 8);
    a.box(cx - 130, YF + 40, Z0 + 460, cx + 130, YF + 120, Z0 + 560); a.cyl(cx - 60, YF + 30, Z0 + 500, Z0 + 520, 35, 10); a.cyl(cx + 60, YF + 25, Z0 + 490, Z0 + 540, 14, 8); a.cyl(cx + 110, YF + 25, Z0 + 490, Z0 + 540, 14, 8);
    a.circ(cx, ry, dr, 'EQUIP-DETAIL'); a.rect(cx - W * 0.2, ry - dr, cx + W * 0.2, ry + dr, 'EQUIP');
    a.log('Added the tube-frame cart on two wheels with a nose stand, the drum reel with crank, manifold with gauge and couplers, and hose guide (plan and 3D).');
  } }),

fam({ cat: 'construction/tools', title: 'Generic site hydraulic power pack trolley',
  desc: (v) => `Hydraulic power pack on a trolley, ${v.hp} hp: a steel reservoir tank with a filler cap and sight glass, an electric motor driving a pump, a valve block with two hose ports, a cooling coil, a roll cage frame and two wheels with a handle.`,
  vs: sz([[3, 28, 30, 34], [5, 32, 34, 36], [7.5, 36, 36, 38], [10, 40, 38, 40], [15, 46, 42, 42], [20, 52, 46, 44], [30, 60, 50, 46]], (hp, w, d, h) => [`${hp} hp`, w, d, h, 0, { hp }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    for (const sx of [-1, 1]) whl(a, cx + sx * (W / 2 - 40), YB - 200, 200, 60); const zb = Z0 + 140;
    a.box(X0 + 40, YF + 40, zb, X1 - 40, YB - 100, zb + 50);
    a.box(cx - W * 0.4, YB - 520, zb + 50, cx + W * 0.05, YB - 100, Z1 - 160); a.cyl(cx - W * 0.2, YB - 300, Z1 - 160, Z1 - 120, 40, 10); a.box(cx - W * 0.41, YB - 380, zb + 200, cx - W * 0.4, YB - 240, zb + 350);
    a.xcyl(cx + W * 0.05, cx + W * 0.4, YB - 350, zb + 250, 150, 16); for (let x = cx + W * 0.1; x < cx + W * 0.36; x += 35) a.xcyl(x, x + 12, YB - 350, zb + 250, 160, 16);
    a.box(cx + W * 0.25, YB - 560, zb + 50, cx + W * 0.4, YB - 480, zb + 300); a.box(cx - W * 0.3, YF + 100, zb + 50, cx + W * 0.1, YF + 300, zb + 330); for (const sx of [-0.2, 0.0]) { a.cyl(cx + W * sx, YF + 90, zb + 230, zb + 290, 22, 8); a.cyl(cx + W * sx, YF + 60, zb + 232, zb + 288, 14, 8); }
    for (const sx of [-1, 1]) { tub(a, [cx + sx * (W / 2 - 100), YB - 100, zb + 50], [cx + sx * (W / 2 - 100), YB - 100, Z1 - 40], 14, 5); tub(a, [cx + sx * (W / 2 - 100), YF + 80, zb + 50], [cx + sx * (W / 2 - 100), YF + 80, Z1 - 40], 14, 5); tub(a, [cx + sx * (W / 2 - 100), YF + 80, Z1 - 40], [cx + sx * (W / 2 - 100), YB - 100, Z1 - 40], 14, 5); }
    tub(a, [cx - W / 2 + 100, YF + 80, Z1 - 40], [cx + W / 2 - 100, YF + 80, Z1 - 40], 14, 5); tub(a, [cx - W / 2 + 100, YB - 100, Z1 - 40], [cx + W / 2 - 100, YB - 100, Z1 - 40], 14, 5);
    a.rect(cx - W * 0.4, YB - 520, cx + W * 0.05, YB - 100, 'EQUIP-DETAIL'); a.rect(cx + W * 0.05, YB - 500, cx + W * 0.4, YB - 200, 'EQUIP-DETAIL'); a.rect(X0 + 40, YF + 40, X1 - 40, YB - 100, 'EQUIP');
    a.log('Added the reservoir with filler and sight glass, motor and pump with cooling coil, valve block with ports, roll cage and the two wheels (plan and 3D).');
  } }),

fam({ cat: 'construction/tools', title: 'Generic site tool cart with drawers',
  desc: (v) => `Rolling site tool cart, ${v.dr} drawers: a steel body with full-width drawers with pull handles and a top lock bar, a flat work top with a raised back lip, a side handle, a pegboard back panel and four swivel castors, two with brakes.`,
  vs: sz([[3, 28, 18, 34], [4, 30, 20, 36], [5, 36, 22, 38], [6, 40, 22, 40], [7, 44, 24, 42], [8, 48, 24, 44], [10, 54, 26, 46]], (dr, w, d, h) => [`${dr} drawers, ${w} in wide`, w, d, h, 0, { dr }]),
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D } = a; a.outline();
    for (const x of [X0 + 70, X1 - 70]) for (const y of [YF + 70, YB - 70]) cst(a, x, y, 120);
    const zb = Z0 + 120, zt = Z1 - 300; a.box(X0 + 10, YF + 10, zb, X1 - 10, YB - 10, zt);
    const dh = (zt - zb - 30) / v.dr; for (let i = 0; i < v.dr; i++) { const z0 = zb + 15 + i * dh; a.box(X0 + 25, YF - 10, z0 + 5, X1 - 25, YF + 12, z0 + dh - 5); a.box(cx - W * 0.2, YF - 28, z0 + dh / 2 - 8, cx + W * 0.2, YF - 10, z0 + dh / 2 + 8); a.line(X0 + 25, YF + 12, X1 - 25, YF + 12, 'EQUIP-DETAIL'); }
    a.box(X0 + 5, YF + 5, zt, X1 - 5, YB - 5, zt + 30); a.box(X0 + 5, YB - 40, zt + 30, X1 - 5, YB - 5, zt + 110);
    a.box(X0 + 20, YB - 20, zt + 110, X1 - 20, YB - 5, Z1); for (let z = zt + 160; z < Z1 - 40; z += 70) for (let x = X0 + 80; x < X1 - 60; x += 70) a.cyl(x, YB - 24, z, z + 4, 6, 4);
    tub(a, [X1 - 10, YF + 80, zt - 100], [X1 + 0.01 - 0, YF + 80, zt - 100], 10, 4); tub(a, [X1 - 10, YF + 80, zb + 100], [X1 - 10, YF + 80, zt - 100], 10, 4); a.box(cx - 40, YF - 22, zt - 25, cx + 40, YF - 5, zt - 5);
    a.rect(X0 + 10, YF + 10, X1 - 10, YB - 10, 'EQUIP'); a.line(X0 + 10, YB - 40, X1 - 10, YB - 40, 'EQUIP-DETAIL'); a.rect(cx - W * 0.2, YF - 28, cx + W * 0.2, YF - 10, 'EQUIP-DETAIL');
    a.log('Added the drawers with pulls and lock bar, work top with back lip, pegboard panel, side handle and four castors (plan and 3D).');
  } }),
];
function cy(a) { return a.cy; }
