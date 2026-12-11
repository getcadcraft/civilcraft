/* SPDX-License-Identifier: Apache-2.0 */
/** Floor-mounted combination emergency shower and eyewash: riser, overhead shower with pull handle, bowl with twin sprays and push paddle. */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: bolted floor flange, pipe riser with unions and tees, rear supply inlet, overhead shower arm with ball valve, lever, pull rod and triangle handle, bell shower head with nozzle plate, eyewash bowl on its branch with drain outlet, two spray heads with open dust covers, push paddle and a safety sign. New plan symbol.';
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0, w, h } = v;
  const cx = (x0 + x1) / 2, top = z0 + h;

  const pipe = mesh.part('pipe', '#aeb6bc');
  const fit = mesh.part('fittings', '#868f96');
  const brass = mesh.part('valves', '#b79a55');
  const yellow = mesh.part('head and bowl', '#f0c020');
  const dark = mesh.part('nozzles', '#3a4046');
  const handle = mesh.part('handles', '#2f9a54');
  const covers = mesh.part('dust covers', '#f0c020');
  const sign = mesh.part('sign', '#117a46');
  const white = mesh.part('sign marking', '#f6f7f5');

  const PR = 21, FR = 28;                                  // pipe and fitting radii
  const ry = y1 - 95, za = top - 32;                       // riser axis, shower arm height
  const HR = 140, hy = y0 + HR;                            // shower head
  const BR = 150, by = y1 - 335, rim = z0 + h * 0.47;      // eyewash bowl
  const zb = rim - 150;                                    // eyewash branch
  const bar = (p, a, b, r = PR, n = seg(12)) => p.cyl(a, b, r, r, n);
  // a threaded socket: a collar with a raised lip at each end, along one axis through c
  const collar = (c, axis, len, r = FR, p = fit) => {
    const at = (t) => c.map((q, i) => q + (i === axis ? t : 0));
    p.cyl(at(-len / 2), at(len / 2), r, r, seg(14), 3, 1);
    if (level >= 1) for (const s of [-1, 1]) p.cyl(at(s * len / 2 - 5), at(s * len / 2 + 5), r + 3, r + 3, seg(14));
  };
  const elbow = (a, corner, b, r = PR, bend = 40) => {
    const towards = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); return p.map((c, i) => c + (q[i] - c) * d / l); };
    const s = towards(corner, a, bend), e = towards(corner, b, bend), n = seg(6);
    const arc = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return corner.map((c, k) => (1 - t) ** 2 * s[k] + 2 * t * (1 - t) * c + t * t * e[k]); });
    pipe.sweep([a, ...arc, b], r, seg(12));
  };

  /* floor flange and anchor bolts */
  fit.cyl([cx, ry, z0], [cx, ry, z0 + 18], 95, 95, seg(24), 4);
  fit.cyl([cx, ry, z0 + 16], [cx, ry, z0 + 70], 40, 31, seg(18), 3);
  const bolts = [45, 135, 225, 315].map((a) => [cx + 70 * Math.cos(a * Math.PI / 180), ry + 70 * Math.sin(a * Math.PI / 180)]);
  for (const [x, y] of bolts) {
    brass.cyl([x, y, z0 + 17], [x, y, z0 + 21], 14, 14, seg(10), 1, 1);
    brass.cyl([x, y, z0 + 20], [x, y, z0 + 30], 9, 9, 6, 1, 1);
  }

  /* riser, unions, tees */
  bar(pipe, [cx, ry, z0 + 60], [cx, ry, za]);
  collar([cx, ry, z0 + 330], 2, 54);
  collar([cx, ry, zb], 2, 78); collar([cx, ry - 30, zb], 1, 34);
  collar([cx, ry, za - 14], 2, 36, 30); collar([cx, ry, za], 1, 80, 32);

  /* supply inlet to the back */
  bar(pipe, [cx, ry + 30, za], [cx, y1 - 10, za]);
  fit.cyl([cx, y1 - 14, za], [cx, y1, za], 31, 31, seg(16), 3, 1);

  /* shower arm, valve, drop into the head */
  const vy = y1 - 215, neck = top - 110;
  elbow([cx, ry - 38, za], [cx, hy, za], [cx, hy, neck]);
  collar([cx, hy, neck + 8], 2, 28);
  brass.rbox(cx - 31, vy - 40, za - 31, cx + 31, vy + 40, za + 31, 16, 2);
  for (const s of [-1, 1]) brass.cyl([cx, vy + s * 36, za], [cx, vy + s * 56, za], 29, 29, 6, 2, 1);
  brass.cyl([cx - 28, vy, za], [cx - 52, vy, za], 13, 13, seg(10), 2, 1);

  /* lever, pull rod and triangle handle on the left */
  const tw = 75, tx = x0 + 7 + tw, tz = z0 + h * 0.745;
  handle.rbox(tx - 14, vy - 13, za - 5, cx - 44, vy + 13, za + 7, 5, 2);
  fit.cyl([cx - 46, vy, za - 8], [cx - 46, vy, za + 11], 8, 8, seg(8), 2, 1);
  fit.sweep(Array.from({ length: seg(10) }, (_, i) => { const a = 2 * Math.PI * i / seg(10); return [tx + 13 * Math.cos(a), vy, za - 16 + 13 * Math.sin(a)]; }), 4, seg(6), true);
  bar(pipe, [tx, vy, za - 28], [tx, vy, tz + 130], 6, seg(8));
  const tri = [[tx - 12, tz + 130], [tx + 12, tz + 130], [tx + 22, tz + 117], [tx + tw - 3, tz + 17], [tx + tw - 4, tz + 5], [tx + tw - 18, tz], [tx - tw + 18, tz], [tx - tw + 4, tz + 5], [tx - tw + 3, tz + 17], [tx - 22, tz + 117]];
  handle.sweep(tri.map(([x, z]) => [x, vy, z]), 7, seg(8), true);

  /* shower head: bell with a recessed spray plate */
  const hz = top - 215;
  yellow.revolve([[hz + 38, 0.1], [hz + 38, HR - 22], [hz, HR - 9], [hz, HR - 2], [hz + 5, HR], [hz + 13, HR - 2], [hz + 34, HR - 10], [hz + 58, HR - 34], [hz + 76, 76], [hz + 88, 46], [hz + 92, 36], [hz + 108, 34]], cx, hy, seg(26));
  fit.revolve([[hz + 24, 0.1], [hz + 24, 82], [hz + 28, 88], [hz + 40, 88]], cx, hy, seg(24));
  const nozzle = (x, y) => dark.cyl([x, y, hz + 20], [x, y, hz + 26], 5.5, 5.5, seg(6));
  nozzle(cx, hy);
  for (const [r, n] of [[30, 6], [64, 12]]) for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; nozzle(cx + r * Math.cos(a), hy + r * Math.sin(a)); }

  /* eyewash branch, valve, supply into the bowl */
  const ey = y1 - 155;
  elbow([cx, ry - 40, zb], [cx, by + 45, zb], [cx, by + 45, rim - 38]);
  brass.rbox(cx - 29, ey - 30, zb - 29, cx + 29, ey + 30, zb + 29, 14, 2);
  for (const s of [-1, 1]) brass.cyl([cx, ey + s * 27, zb], [cx, ey + s * 44, zb], 26, 26, 6, 2, 1);
  collar([cx, by + 45, rim - 86], 2, 24);

  /* bowl and drain outlet */
  yellow.revolve([[rim - 66, 0.1], [rim - 62, 48], [rim - 44, 100], [rim - 18, BR - 20], [rim - 6, BR - 8], [rim - 6, BR - 5], [rim, BR - 6], [rim + 3, BR - 2], [rim, BR], [rim - 9, BR - 1], [rim - 30, BR - 17], [rim - 62, 108], [rim - 82, 58], [rim - 88, 34]], cx, by, seg(26));
  dark.cyl([cx, by - 12, rim - 68], [cx, by - 12, rim - 60], 24, 24, seg(16), 2, 1);
  bar(pipe, [cx, by - 12, rim - 80], [cx, by - 12, rim - 235], 20);
  collar([cx, by - 12, rim - 98], 2, 24);
  collar([cx, by - 12, rim - 232], 2, 30, 25);

  /* manifold, two spray heads and their flipped-open dust covers */
  fit.cyl([cx, by + 45, rim - 52], [cx, by + 45, rim - 12], 23, 23, seg(14), 4, 1);
  bar(pipe, [cx - 62, by + 45, rim - 22], [cx + 62, by + 45, rim - 22], 13, seg(10));
  for (const s of [-1, 1]) {
    const x = cx + s * 62;
    elbow([x - s * 4, by + 45, rim - 22], [x, by - 4, rim - 22], [x - s * 5, by - 4, rim + 12], 12, 20);
    fit.cyl([x - s * 5, by - 4, rim + 6], [x - s * 9, by - 4, rim + 34], 19, 27, seg(14), 3, 1);
    dark.cyl([x - s * 9, by - 4, rim + 32], [x - s * 9.6, by - 4, rim + 37], 20, 20, seg(14), 1, 1);
    covers.cyl([x + s * 29, by - 4, rim + 24], [x + s * 39, by - 4, rim + 58], 6, 6, seg(8), 2, 1);
    covers.cyl([x + s * 34, by - 4, rim + 56], [x + s * 46, by - 4, rim + 53], 26, 26, seg(14), 3, 1);
    fit.cyl([x + s * 4, by - 4, rim + 24], [x + s * 31, by - 4, rim + 25], 5, 5, seg(8));
  }

  /* push paddle on the right */
  const px1 = x1, px0 = x1 - 112, pdy = by - 30, ax = x1 - 62;
  bar(fit, [cx + 24, ey, zb], [cx + 52, ey, zb], 11, seg(10));
  pipe.sweep([[cx + 46, ey, zb], [ax - 45, ey, zb], [ax - 18, ey - 4, zb + 3], [ax - 4, ey - 18, zb + 10], [ax, ey - 45, zb + 24], [ax, pdy + 30, rim - 22], [ax, pdy + 14, rim - 8], [ax, pdy + 4, rim]], 9, seg(10));
  handle.rbox(px0, pdy - 8, rim - 55, px1, pdy + 8, rim + 60, 7, 2);
  white.rbox(px0 + 14, pdy - 10, rim - 18, px1 - 14, pdy - 6, rim + 24, 1.5, 1);

  /* safety sign clamped to the riser */
  const sz = z0 + h * 0.66, sy = ry - PR - 12;
  sign.rbox(cx - 110, sy - 6, sz - 140, cx + 110, sy, sz + 140, 2.5, 2);
  white.extrude([[-20, -60], [20, -60], [20, -20], [60, -20], [60, 20], [20, 20], [20, 60], [-20, 60], [-20, 20], [-60, 20], [-60, -20], [-20, -20]].map(([a, b]) => [cx + a, sz + 40 + b]), 'y', sy - 8, sy - 5);
  white.rbox(cx - 88, sy - 8, sz - 82, cx + 88, sy - 5, sz - 54, 1, 1);
  white.rbox(cx - 66, sy - 8, sz - 112, cx + 66, sy - 5, sz - 94, 1, 1);
  for (const dz of [-115, 115]) {
    fit.rbox(cx - 34, sy - 2, sz + dz - 12, cx + 34, ry - PR + 4, sz + dz + 12, 3, 1);
    collar([cx, ry, sz + dz], 2, 18, PR + 5);
    if (level >= 1) for (const s of [-1, 1]) dark.cyl([cx + s * 88, sy - 9, sz + dz], [cx + s * 88, sy - 5, sz + dz], 6, 6, seg(8), 1, 1);
  }

  /* plan */
  plan.circle(cx, hy, HR).circle(cx, hy, HR - 22, 'EQUIP-DETAIL').circle(cx, hy, 34, 'EQUIP-DETAIL');
  plan.circle(cx, by, BR, 'EQUIP-HIDDEN').circle(cx, by - 12, 24, 'EQUIP-HIDDEN');
  for (const s of [-1, 1]) plan.circle(cx + s * 53, by - 4, 27, 'EQUIP-HIDDEN').circle(cx + s * 103, by - 4, 26, 'EQUIP-HIDDEN');
  plan.circle(cx, ry, 95).circle(cx, ry, PR, 'EQUIP-DETAIL');
  for (const [x, y] of bolts) plan.circle(x, y, 9, 'EQUIP-DETAIL');
  plan.rect(cx - PR, ry + 30, cx + PR, y1);                                   // supply inlet
  for (const s of [-1, 1]) plan.line(cx + s * PR, ry - 40, cx + s * PR, hy + HR, 'EQUIP-DETAIL');
  plan.rrect(cx - 31, vy - 40, cx + 31, vy + 40, 12);
  plan.rrect(tx - 14, vy - 13, cx - 31, vy + 13, 6);
  plan.rrect(x0, vy - 7, tx + tw + 7, vy + 7, 7);                             // pull handle
  plan.rrect(px0, pdy - 8, px1, pdy + 8, 6);                                  // push paddle
  plan.poly([[cx + 31, ey], [ax, ey], [ax, pdy + 8]], 'EQUIP-HIDDEN', false);
  plan.rect(cx - 110, sy - 6, cx + 110, sy, 'EQUIP-HIDDEN');

  return finish(v, { mesh, plan, description: `Floor-mounted emergency shower with eyewash: riser on a bolted flange, overhead shower head with a pull handle, bowl with two spray heads and a push paddle, and a safety sign. About ${Math.round(w)} mm wide, ${Math.round(v.d)} mm deep, ${Math.round(h)} mm high.` });
}
