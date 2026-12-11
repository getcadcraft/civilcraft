/* SPDX-License-Identifier: Apache-2.0 */
/** Generic portable site toilet unit: skid base, posts, ribbed walls, hinged door, roof and vent stack, and the interior fittings. */
import { Mesh, Plan, rrect, superEllipse } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const opts = (v) => ({
  urinal: /urinal/i.test(v.name) || /urinal/i.test(v.current?.description || ''),
  wash: /with[^,]*hand wash/i.test(v.name),
  acc: /accessible/i.test(v.name),
  crane: /crane/i.test(v.name),
});
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const extras = (o) => [o.urinal && 'a wall urinal with drain hose', o.wash && 'an indoor hand wash with water tank, spout, foot pedal, soap and towel dispensers',
  o.acc && 'side and rear grab bars, a low floor with threshold ramp and a wide door', o.crane && 'a steel base with fork pockets, a steel corner frame and four lifting eyes'].filter(Boolean);

export const changelog = (v) => {
  const o = opts(v);
  return `Detailed model: skid base, corner posts, ribbed wall panels with louvred vents, hinged door with handle and occupancy latch, roof with vent stack, holding tank with seat, lid and paper holder${extras(o).length ? ', plus ' + list(extras(o)) : ''}.${o.wash ? ' The hand wash is now inside the cabin.' : ''}`;
};
export const basic = null;
export const overCap = null;

export function build(v) {
  const o = opts(v), mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0: X0, x1: X1, z0: Z0, y1: YB } = v, W = X1 - X0, H = v.h, D = v.d, cx = (X0 + X1) / 2;
  const YF = YB - D, YL = v.y0;                       // front wall face, front of toe lip and hardware
  const bh = o.acc ? 70 : o.crane ? 220 : 140;        // finished floor
  const F = Z0 + bh, ZW = Z0 + H - 170, Z1 = Z0 + H;  // floor, wall top, overall top
  const P = o.crane ? 60 : 75;                        // corner post size
  const xi0 = X0 + 38, xi1 = X1 - 38, yi1 = YB - 38;  // inner wall faces

  const base = mesh.part('base', '#4a4f55'), floor = mesh.part('floor', '#767c82'), posts = mesh.part('posts', o.crane ? '#d6a21c' : '#24557f');
  const walls = mesh.part('walls', '#3677ab'), ribs = mesh.part('ribs', '#4286bb'), vents = mesh.part('vents', '#20262d'), louv = mesh.part('louvres', '#9aa6b1');
  const door = mesh.part('door', '#5b9aca'), trim = mesh.part('door trim', '#2c628f'), metal = mesh.part('hardware', '#c3c9ce');
  const roof = mesh.part('roof', '#e6ebee'), stack = mesh.part('vent stack', '#2d3238');
  const tank = mesh.part('holding tank', '#8e979f'), seat = mesh.part('seat and lid', '#f1f2f0'), dark = mesh.part('openings', '#15181b');
  const fit = mesh.part('fittings', '#dfe3e6'), paper = mesh.part('paper', '#fbfaf4');

  /* ---- base ---- */
  if (o.crane) {
    const st = mesh.part('steel base', '#c8941a'), t = 70, hz = 120;
    for (const y of [YF, YB - t]) st.rbox(X0, y, Z0, X1, y + t, Z0 + 20, 4, 1).rbox(X0, y, Z0 + hz - 20, X1, y + t, Z0 + hz, 4, 1);
    for (const x of [X0, X1 - t]) st.rbox(x, YF + t, Z0, x + t, YB - t, Z0 + hz, 8, 1);
    // front and back rails are split so the two fork pockets stay open
    const pk = [-0.24 * W, 0.24 * W].map((c) => [cx + c - 110, cx + c + 110]);
    const spans = [[X0, pk[0][0]], [pk[0][1], pk[1][0]], [pk[1][1], X1]];
    for (const y of [YF, YB - t]) for (const [a, b] of spans) st.rbox(a, y, Z0 + 18, b, y + t, Z0 + hz - 18, 4, 1);
    for (const [a, b] of pk) { st.rbox(a - 12, YF + t, Z0 + 4, a, YB - t, Z0 + hz - 4, 3, 1); st.rbox(b, YF + t, Z0 + 4, b + 12, YB - t, Z0 + hz - 4, 3, 1); plan.rect(a, YF, b, YB, 'EQUIP-HIDDEN'); }
    base.rbox(X0 + 12, YF + 10, Z0 + hz, X1 - 12, YB - 8, F - 20, 18, 2);
    floor.rbox(X0, YL, F - 30, X1, YB, F, 10, 2);
  } else {
    const rh = bh - 45;
    for (const x of [X0 + 25, cx - 70, X1 - 165]) base.extrude([[YF + 70, Z0], [YB - 70, Z0], [YB - 8, Z0 + rh * 0.65], [YB - 8, Z0 + rh + 6], [YF + 8, Z0 + rh + 6], [YF + 8, Z0 + rh * 0.65]], 'x', x, x + 140);
    base.rbox(X0, YF, Z0 + rh, X1, YB, F - 12, 10, 2);
    floor.rbox(X0, o.acc ? YF : YL, F - 14, X1, YB, F, 5, 1);
    if (o.acc) floor.extrude([[YL, Z0], [YF + 20, Z0], [YF + 20, F - 2], [YL, Z0 + 12]], 'x', X0 + P, X1 - P);
  }
  const nT = Math.round((W - 200) / 90);
  for (let i = 0; i < nT; i++) { const x = X0 + 110 + ((W - 220) * i) / (nT - 1); floor.extrude([[x - 10, F - 2], [x + 10, F - 2], [x + 6, F + 5], [x - 6, F + 5]], 'y', YF + 50, YB - 60); }

  /* ---- posts ---- */
  const postTop = o.crane ? Z1 - 88 : ZW + 4;
  for (const x of [X0, X1 - P]) for (const y of [YF, YB - P]) posts.rbox(x, y, F - 4, x + P, y + P, postTop, o.crane ? 8 : 28, o.crane ? 1 : seg(2));

  /* ---- side and back walls ---- */
  const vz0 = ZW - 270, vz1 = ZW - 90;
  for (const s of [-1, 1]) {
    const edge = s < 0 ? X0 : X1, at = (a, b) => [Math.min(edge - s * a, edge - s * b), Math.max(edge - s * a, edge - s * b)];
    const [a, b] = at(22, 38); walls.box(a, YF + P - 12, F - 4, b, YB - P + 12, ZW);
    const [r0, r1] = at(8, 24), n = 4, span = D - 2 * P - 60;
    for (let i = 0; i < n; i++) { const y = YF + P + 30 + (span * (i + 0.5)) / n; ribs.rbox(r0, y - 32, F + 90, r1, y + 32, vz0 - 70, 8, 1); }
    const [c0, c1] = at(10, 24);
    for (const z of [F + 20, vz0 - 48]) ribs.rbox(c0, YF + P - 4, z, c1, YB - P + 4, z + 34, 6, 1);
    const [v0, v1] = at(16, 24), vy0 = YF + P + 70, vy1 = YB - P - 70;
    vents.box(v0, vy0, vz0, v1, vy1, vz1);
    const [f0, f1] = at(4, 22);
    for (const z of [vz0 - 14, vz1]) louv.rbox(f0, vy0 - 14, z, f1, vy1 + 14, z + 14, 4, 1);
    for (const y of [vy0 - 14, vy1]) louv.rbox(f0, y, vz0, f1, y + 14, vz1, 4, 1);
    const [l0, l1] = at(8, 18);
    for (let k = 1; k <= 5; k++) louv.extrude([[edge - s * 8, vz0 + k * 30 - 10], [edge - s * 18, vz0 + k * 30 + 2], [edge - s * 18, vz0 + k * 30 + 9], [edge - s * 8, vz0 + k * 30 - 3]], 'y', vy0, vy1);
  }
  walls.box(X0 + P - 12, YB - 38, F - 4, X1 - P + 12, YB - 22, ZW);
  {
    const n = 4, span = W - 2 * P - 60;
    for (let i = 0; i < n; i++) { const x = X0 + P + 30 + (span * (i + 0.5)) / n; ribs.rbox(x - 36, YB - 24, F + 90, x + 36, YB - 8, vz0 - 70, 8, 1); }
    for (const z of [F + 20, vz0 - 48]) ribs.rbox(X0 + P - 4, YB - 24, z, X1 - P + 4, YB - 10, z + 34, 6, 1);
    vents.box(cx - W * 0.27, YB - 24, vz0, cx + W * 0.27, YB - 15, vz1);
    for (let k = 0; k <= 6; k++) louv.extrude([[YB - 8, vz0 + k * 30 - 10], [YB - 18, vz0 + k * 30 + 2], [YB - 18, vz0 + k * 30 + 9], [YB - 8, vz0 + k * 30 - 3]], 'x', cx - W * 0.28, cx + W * 0.28);
  }

  /* ---- front wall and door ---- */
  const dw = o.acc ? 1000 : Math.round(W * 0.7), dx0 = cx - dw / 2, dx1 = cx + dw / 2;
  const dz0 = F + 8, dz1 = ZW - 210;
  for (const [a, b] of [[X0 + P - 10, dx0 - 5], [dx1 + 5, X1 - P + 10]]) {
    walls.rbox(a, YF + 6, F - 4, b, YF + 32, ZW, 5, 1);
    if (b - a > 90) ribs.rbox((a + b) / 2 - 22, YF + 1, F + 90, (a + b) / 2 + 22, YF + 10, dz1 - 90, 6, 1);
  }
  walls.rbox(dx0 - 12, YF + 6, dz1 + 6, dx1 + 12, YF + 32, ZW, 5, 1);
  trim.frame([[0, YF + 8], [0, YF - 4], [6, YF - 7], [26, YF - 7], [32, YF - 4], [32, YF + 8]], { x0: dx0 - 4, x1: dx1 + 4, z0: dz0 - 4, z1: dz1 + 4 });
  const hz0 = dz1 + 58, hz1 = ZW - 30;
  vents.box(cx - dw * 0.36, YF + 1, hz0, cx + dw * 0.36, YF + 8, hz1);
  for (let k = 0; k < 4; k++) { const z = hz0 + ((hz1 - hz0) * (k + 0.5)) / 4; louv.extrude([[YF - 6, z - 10], [YF + 4, z + 2], [YF + 4, z + 8], [YF - 6, z - 4]], 'x', cx - dw * 0.37, cx + dw * 0.37); }

  door.rbox(dx0, YF - 6, dz0, dx1, YF + 24, dz1, 6, 2);
  trim.frame([[0, YF - 4], [0, YF - 12], [5, YF - 15], [17, YF - 15], [22, YF - 12], [22, YF - 4]], { x0: dx0 + 75, x1: dx1 - 95, z0: dz0 + 330, z1: dz1 - 300 });
  const nr = o.acc ? 4 : 3;
  for (let i = 0; i < nr; i++) { const x = dx0 + 75 + ((dw - 170) * (i + 0.5)) / nr; door.rbox(x - 34, YF - 12, dz0 + 380, x + 34, YF - 2, dz1 - 350, 5, 1); }
  for (const [z, n] of [[dz0 + 90, 5], [dz1 - 220, 4]]) for (let k = 0; k < n; k++) vents.rbox(cx - dw * 0.26, YF - 9, z + k * 36, cx + dw * 0.26, YF - 3, z + k * 36 + 15, 3, 1);
  louv.rbox(cx - 85, YF - 11, dz1 - 66, cx + 85, YF - 4, dz1 - 12, 3, 1);     // blank sign plate
  for (const z of [dz0 + 170, (dz0 + dz1) / 2, dz1 - 230]) {
    metal.rbox(dx0 - 30, YF - 10, z - 55, dx0 - 4, YF - 4, z + 55, 2, 1).rbox(dx0 + 4, YF - 11, z - 55, dx0 + 34, YF - 5, z + 55, 2, 1);
    metal.cyl([dx0, YF - 14, z - 60], [dx0, YF - 14, z + 60], 9, 9, seg(8));
    if (level >= 2) for (const s of [-38, 38]) for (const x of [dx0 - 18, dx0 + 20]) metal.cyl([x, YF - 8, z + s], [x, YF - 14, z + s], 5, 5, seg(8), 1);
  }
  // latch with occupancy dial, and the pull handle reaching the front of the footprint
  const lx = dx1 - 55, lz = F + (o.acc ? 940 : 1010);
  metal.rbox(lx - 32, YF - 16, lz - 55, lx + 32, YF - 4, lz + 55, 6, 1);
  stack.cyl([lx, YF - 14, lz + 18], [lx, YF - 24, lz + 18], 21, 21, seg(14), 2);
  mesh.part('occupancy dial', '#2f9d58').cyl([lx, YF - 22, lz + 18], [lx, YF - 26, lz + 18], 13, 13, seg(14));
  stack.rbox(lx - 8, YF - 26, lz - 36, lx + 8, YF - 14, lz - 14, 4, 1);
  const gy = YL + 8;
  stack.sweep([[lx, YF - 10, lz - 75], [lx, gy + 7, lz - 82], [lx, gy, lz - 100], [lx, gy, lz - 200], [lx, gy + 7, lz - 218], [lx, YF - 10, lz - 225]], 8, seg(8));
  metal.cyl([dx0 + 45, YF - 6, dz1 - 150], [dx0 + 45, YF - 18, dz1 - 150], 14, 14, seg(10), 2);

  /* ---- roof ---- */
  const ri = o.crane ? 56 : 0, ry0 = o.crane ? YF + 56 : YF - 14;
  const loop = (ins) => rrect(X0 + ri + ins, ry0 + ins, X1 - ri - ins, YB - ri - ins, Math.max(60 - ins, 2), seg(4));
  roof.pad(loop, ZW, ZW + 55, 8, 18, 0, seg(2));
  roof.pad((ins) => loop(45 + ins), ZW + 45, ZW + 70, 2, 14, 38, seg(2), seg(4));
  for (const f of [0.28, 0.5, 0.72]) { const x = X0 + W * f; roof.rbox(x - 22, ry0 + 130, ZW + 75, x + 22, YB - 230, ZW + 106, 14, 1); }

  const sx = X1 - (o.crane ? 150 : 95), sy = YB - (o.crane ? 130 : 95);   // clear of the lifting eyes and the rear grab bar
  const tz = F + (o.acc ? 450 - bh * 0.2 : 430);
  stack.cyl([sx, sy, tz - 30], [sx, sy, Z1 - 30], 38, 38, seg(12));
  stack.revolve([[ZW + 52, 40], [ZW + 60, 68], [ZW + 82, 62], [ZW + 100, 44]], sx, sy, seg(16));
  stack.revolve([[Z1 - 42, 20], [Z1 - 36, 58], [Z1 - 22, 60], [Z1 - 8, 46], [Z1, 18]], sx, sy, seg(16));

  if (o.crane) {
    for (const y of [YF, YB - 45]) posts.rbox(X0 + P - 5, y, ZW - 4, X1 - P + 5, y + 45, ZW + 50, 6, 1);
    for (const x of [X0, X1 - 45]) posts.rbox(x, YF + P - 5, ZW - 4, x + 45, YB - P + 5, ZW + 50, 6, 1);
    const n = seg(14);
    for (const x of [X0 + 32, X1 - 32]) for (const y of [YF + 32, YB - 32]) {
      posts.rbox(x - 30, y - 18, Z1 - 92, x + 30, y + 18, Z1 - 78, 3, 1);
      metal.sweep(Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [x + 22 * Math.cos(a), y, Z1 - 45 + 36 * Math.sin(a)]; }), 9, seg(8), true);
      plan.circle(x, y, 22, 'EQUIP-DETAIL');
    }
  }

  /* ---- holding tank, seat, lid ---- */
  const tx0 = o.acc ? xi1 - 800 : xi0, tx1 = xi1;
  const td = o.acc ? 560 : Math.min(500, D * 0.42), ty = yi1 - td;
  const scx = o.acc ? xi1 - 440 : cx, scy = ty + td * 0.43, sa = 180, sb = Math.min(215, td * 0.42);
  tank.extrude([[ty + 40, F], [yi1, F], [yi1, tz], [ty + 18, tz], [ty, tz - 18], [ty, tz - 120], [ty + 40, tz - 180]], 'x', tx0, tx1);
  tank.rbox(tx0 + 4, ty - 6, tz - 40, tx1 - 4, yi1 - 4, tz + 10, 12, 1);
  const oval = (a, b, z, n) => superEllipse(scx, scy, a, b, 2.3, n).map(([x, y]) => [x, y, z]);
  dark.extrude(superEllipse(scx, scy, sa - 40, sb - 45, 2.3, seg(24)), 'z', tz + 8, tz + 14);
  seat.sweep(oval(sa - 24, sb - 26, tz + 28, seg(22)), 22, seg(8), true);
  const lb = scy + sb - 5, lh = 2 * sb - 60;
  seat.extrude(superEllipse(scx, tz + 28 + lh / 2, sa, lh / 2, 2.8, seg(28)), 'y', lb, lb + 18);
  for (const s of [-70, 70]) seat.cyl([scx + s - 25, lb + 2, tz + 28], [scx + s + 25, lb + 2, tz + 28], 13, 13, seg(10), 2);

  // paper holder with two rolls on the right wall
  const py = ty + 40, pz = F + (o.acc ? 660 : 700);
  fit.rbox(xi1 - 135, py - 130, pz + 62, xi1 + 2, py + 130, pz + 92, 8, 2).rbox(xi1 - 20, py - 125, pz - 55, xi1 + 2, py + 125, pz + 70, 5, 1);
  for (const s of [-62, 62]) { paper.cyl([xi1 - 130, py + s, pz], [xi1 - 18, py + s, pz], 55, 55, seg(14)); dark.cyl([xi1 - 133, py + s, pz], [xi1 - 128, py + s, pz], 17, 17, seg(10)); }
  // coat hook on the left wall
  metal.rbox(xi0 - 2, YF + 150, F + 1420, xi0 + 8, YF + 200, F + 1500, 3, 1).sweep([[xi0 + 4, YF + 175, F + 1470], [xi0 + 45, YF + 175, F + 1455], [xi0 + 55, YF + 175, F + 1485]], 7, seg(8));

  /* ---- urinal ---- */
  if (o.urinal) {
    const uy = ty - 160, rz = F + 640;
    const D2 = (a, b, z) => Array.from({ length: seg(14) + 1 }, (_, i) => { const t = -Math.PI / 2 + (Math.PI * i) / seg(14); return [xi0 - 2 + a * Math.cos(t), uy + b * Math.sin(t), z]; });
    fit.loft([D2(40, 40, rz - 330), D2(90, 80, rz - 270), D2(165, 125, rz - 120), D2(200, 140, rz)]);
    fit.sweep(D2(200, 140, rz), 13, seg(8));
    dark.loft([D2(172, 114, rz - 2), D2(172, 114, rz + 4)]);
    fit.rbox(xi0 - 2, uy - 130, rz - 10, xi0 + 22, uy + 130, rz + 230, 9, 2);
    stack.sweep([[xi0 + 35, uy, rz - 310], [xi0 + 35, uy + 15, rz - 380], [xi0 + 50, uy + 90, tz - 150], [xi0 + 55, ty + 80, tz - 160]], 18, seg(10));
    plan.poly(D2(200, 140, 0).map(([x, y]) => [x, y]), 'EQUIP-DETAIL');
    plan.circle(xi0 + 70, uy, 22, 'EQUIP-DETAIL');
  }

  /* ---- hand wash (right wall, near the door) ---- */
  if (o.wash) {
    const hx0 = xi1 - 270, a = YF + 70, b = Math.min(YF + 470, ty - 40), ym = (a + b) / 2, top = F + 800;
    fit.rbox(hx0 + 40, a + 15, F, xi1, b - 15, top - 90, 30, 3);
    metal.rbox(hx0, a, top - 100, xi1, b, top, 28, 3);
    dark.extrude(superEllipse(hx0 + 115, ym, 85, (b - a) / 2 - 55, 3, seg(24)), 'z', top - 2, top + 2);
    metal.sweep(superEllipse(hx0 + 115, ym, 92, (b - a) / 2 - 48, 3, seg(24)).map(([x, y]) => [x, y, top + 3]), 7, seg(6), true);
    metal.sweep([[xi1 - 40, ym, top - 4], [xi1 - 40, ym, top + 130], [xi1 - 60, ym, top + 160], [xi1 - 120, ym, top + 160], [xi1 - 140, ym, top + 125]], 12, seg(10));
    fit.rbox(xi1 - 90, a + 30, top + 220, xi1 + 2, a + 140, top + 420, 18, 2);
    fit.rbox(xi1 - 110, b - 190, top + 240, xi1 + 2, b - 10, top + 560, 20, 2);
    paper.rbox(xi1 - 85, b - 165, top + 200, xi1 - 75, b - 35, top + 250, 2, 1);
    stack.cyl([hx0 + 90, ym - 100, F + 570], [hx0 + 90, ym - 100, F + 580], 8, 8, seg(8));
    stack.rbox(hx0 - 80, ym - 65, F, hx0 + 45, ym + 65, F + 18, 6, 1);
    metal.extrude([[hx0 - 90, F + 20], [hx0 + 30, F + 40], [hx0 + 30, F + 56], [hx0 - 90, F + 36]], 'y', ym - 55, ym + 55);
    stack.sweep([[hx0 + 30, ym, F + 30], [hx0 + 55, ym + 20, F + 45]], 12, seg(8));
    plan.rrect(hx0, a, xi1, b, 28, 'EQUIP-DETAIL').circle(hx0 + 115, ym, 75, 'EQUIP-DETAIL').line(xi1 - 40, ym, xi1 - 140, ym, 'EQUIP-DETAIL').rect(hx0 - 90, ym - 55, hx0, ym + 55, 'EQUIP-HIDDEN');
  }

  /* ---- accessible fittings ---- */
  if (o.acc) {
    const gz = F + 860;
    const bar = (p, q, n) => {   // grab bar standing 60 off the wall; n = direction away from the wall
      const out = (a) => [a[0] + n[0] * 62, a[1] + n[1] * 62, a[2]];
      metal.cyl(out(p), out(q), 18, 18, seg(12), 5);
      for (const e of [p, q]) { metal.cyl(e, out(e), 15, 15, seg(10)); metal.cyl(e, [e[0] + n[0] * 10, e[1] + n[1] * 10, e[2]], 38, 38, seg(12)); }
    };
    bar([xi1, yi1 - 130, gz], [xi1, yi1 - 1150, gz], [-1, 0, 0]);
    bar([xi1 - 140, yi1, gz + 40], [xi1 - 900, yi1, gz + 40], [0, -1, 0]);
    bar([dx0 + 160, YF + 24, F + 900], [dx1 - 200, YF + 24, F + 900], [0, 1, 0]);
    plan.rect(xi1 - 80, yi1 - 1150, xi1 - 44, yi1 - 130, 'EQUIP-DETAIL').rect(xi1 - 900, yi1 - 80, xi1 - 140, yi1 - 44, 'EQUIP-DETAIL');
    const turn = Math.min(750, (xi1 - xi0) / 2, (ty - YF - 38) / 2 + 150);   // turning space, may run under the seat front
    plan.circle(xi0 + turn, YF + 38 + turn, turn, 'EQUIP-HIDDEN');
    plan.line(X0 + P, YL, X1 - P, YL, 'EQUIP-DETAIL').line(X0 + P, YL, X0 + P, YF, 'EQUIP-DETAIL').line(X1 - P, YL, X1 - P, YF, 'EQUIP-DETAIL');
  }

  /* ---- plan ---- */
  plan.rrect(X0, YF, X1, YB, o.crane ? 8 : 28);
  for (const x of [X0, X1 - P]) for (const y of [YF, YB - P]) plan.rect(x, y, x + P, y + P, 'EQUIP-DETAIL');
  plan.poly([[dx0, YF + 38], [xi0, YF + 38], [xi0, yi1], [xi1, yi1], [xi1, YF + 38], [dx1, YF + 38]], 'EQUIP-DETAIL', false);
  plan.swing(dx0, YF, dw, 30, 'left');
  plan.rect(tx0, ty, tx1, yi1, 'EQUIP-DETAIL');
  plan.poly(superEllipse(scx, scy, sa, sb, 2.3, 28), 'EQUIP-DETAIL').poly(superEllipse(scx, scy, sa - 45, sb - 50, 2.3, 24), 'EQUIP-DETAIL');
  plan.circle(sx, sy, 38, 'EQUIP-DETAIL');

  const description = `Portable site toilet unit: ribbed, molded-plastic enclosure on a ${o.crane ? 'steel-framed' : 'skid'} base with vented walls, an outward-opening door with occupancy latch, roof vent stack, holding tank with seat and paper holder${extras(o).length ? ', plus ' + list(extras(o)) : ''}.`;
  return finish(v, { mesh, plan, description });
}
