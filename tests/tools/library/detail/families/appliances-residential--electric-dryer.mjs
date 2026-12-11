/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Family builder: electric dryer (appliances/residential). Front-loading vented electric tumble dryer with a flat top and front controls.
 * Layout (docs/library-objects/families/appliances-residential--electric-dryer.md): v.y0 = front of door grip and knob, v.y0 + 30 = front
 * face of the cabinet (so the cabinet face to the back is the item's depth), v.y1 = end of the rear exhaust collar.
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: rounded cabinet and top, control fascia with cycle knob and index marks, two option knobs, display, option and start buttons, round window door hinged left with trim ring, glass bowl and grip, lower service panel, four leveling feet, and a recessed back with exhaust collar, power terminal cover, cord clamp, vent slots and screws. Plan shows the door swing, drum and rear vent.';
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0 } = v;
  const W = x1 - x0, H = v.h, top = z0 + H, cx = (x0 + x1) / 2;
  const proud = Math.max(0, (y1 - y0) - v.d) || 30;
  const YF = y0 + proud;                 // cabinet front face
  const YR = y1 - 36;                    // recessed rear panel

  const white = '#eef0f1', trim = '#d9dde0', dark = '#2b2f33', chrome = '#b9c0c6', glass = '#3d4a55', metal = '#9aa1a8';

  /* heights */
  const zBase = z0 + 28, zTop = top - 28;
  const zKick = zBase + H * 0.095;       // seam above the lower service panel
  const zCtl = top - H * 0.185;          // lower edge of the control fascia

  /* ---------------- cabinet */
  mesh.part('cabinet', white).rbox(x0, YF + 6, zBase, x1, YR, zTop, 12, seg(3, 1));
  const sides = mesh.part('rear side flanges', white);
  for (const [a, b] of [[x0, x0 + 14], [x1 - 14, x1]]) sides.rbox(a, YR - 10, zBase, b, y1 - 12, zTop, 4, 1);
  mesh.part('top shadow gap', dark).box(x0 + 8, YF + 12, zTop - 1, x1 - 8, y1 - 20, zTop + 4);
  mesh.part('top panel', white).rbox(x0, YF, zTop + 3, x1, y1 - 12, top, 11, seg(3, 1));
  mesh.part('front panel', white).rbox(x0 + 2, YF, zKick + 3, x1 - 2, YF + 10, zCtl - 3, 4, seg(2, 1));
  mesh.part('lower service panel', trim).rbox(x0 + 2, YF + 1, zBase + 3, x1 - 2, YF + 10, zKick - 3, 4, seg(2, 1));

  /* ---------------- feet */
  const feet = mesh.part('leveling feet', dark), stems = mesh.part('foot stems', metal);
  for (const x of [x0 + 52, x1 - 52]) for (const y of [YF + 55, YR - 55]) {
    feet.cyl([x, y, z0], [x, y, z0 + 13], 24, 20, seg(12, 8), 3);
    stems.cyl([x, y, z0 + 12], [x, y, zBase + 4], 8, 8, seg(8, 6));
    stems.cyl([x, y, z0 + 15], [x, y, z0 + 22], 14, 14, 6);
  }

  /* ---------------- control fascia */
  const yc = YF - 7;                     // fascia face
  mesh.part('control fascia', trim).rbox(x0 + 2, yc, zCtl, x1 - 2, YF + 10, zTop, 6, seg(2, 1));
  const zk = (zCtl + zTop) / 2, hc = zTop - zCtl;
  const rBig = hc * 0.31, rSm = hc * 0.17;
  const knobs = mesh.part('knobs', chrome), skirts = mesh.part('knob skirts', dark), marks = mesh.part('knob pointers', dark);
  const knob = (x, z, r, front) => {
    skirts.cyl([x, yc + 1, z], [x, yc - 5, z], r * 1.16, r * 1.12, seg(r > 30 ? 22 : 14, 10), 1.5);
    knobs.cyl([x, yc - 4, z], [x, front, z], r, r * 0.9, seg(r > 30 ? 22 : 14, 10), 4);
    marks.rbox(x - 2, front - 0.8, z + r * 0.3, x + 2, front + 1.5, z + r * 0.78, 1, 1);
  };
  knob(cx, zk, rBig, y0 + 3);
  const xA = x0 + W * 0.12, xB = x0 + W * 0.27;
  knob(xA, zk - 4, rSm, y0 + 10);
  knob(xB, zk - 4, rSm, y0 + 10);
  const ticks = mesh.part('index marks', dark);
  const tick = (x, z, r, a, len) => {
    const c = Math.cos(a), s = Math.sin(a);
    ticks.cyl([x + c * r, yc - 0.6, z + s * r], [x + c * (r + len), yc - 0.6, z + s * (r + len)], 1.6, 1.6, 4);
  };
  for (let i = 0; i <= 10; i++) tick(cx, zk, rBig * 1.28, Math.PI * (-0.2 + 1.4 * i / 10), 7);
  if (level >= 1) for (const x of [xA, xB]) for (let i = 0; i <= 3; i++) tick(x, zk - 4, rSm * 1.38, Math.PI * (0.2 + 0.6 * i / 3), 6);

  /* display with digit segments */
  const dx0 = cx + W * 0.15, dx1 = x1 - W * 0.09, dz0 = zk + 4, dz1 = zk + hc * 0.3;
  mesh.part('display window', dark).rbox(dx0, yc - 3, dz0, dx1, yc + 2, dz1, 2.5, seg(2, 1));
  const digits = mesh.part('display digits', '#7fd6e8');
  const dw = 11, dh = (dz1 - dz0) * 0.56, mz = (dz0 + dz1) / 2;
  for (let i = 0; i < 3; i++) {
    const a = (dx0 + dx1) / 2 - 27 + i * 20 + (i ? 5 : 0), yy = yc - 3.6;
    for (const z of [mz - dh / 2, mz, mz + dh / 2]) digits.box(a + 1.5, yy, z - 1, a + dw - 1.5, yc - 2.5, z + 1);
    for (const x of [a, a + dw - 2]) { digits.box(x, yy, mz - dh / 2 + 1.5, x + 2, yc - 2.5, mz - 1.5); digits.box(x, yy, mz + 1.5, x + 2, yc - 2.5, mz + dh / 2 - 1.5); }
  }
  const btn = mesh.part('option buttons', chrome);
  const bw = (dx1 - dx0 - 2 * 8) / 3;
  for (let i = 0; i < 3; i++) btn.rbox(dx0 + i * (bw + 8), yc - 5, zk - hc * 0.24, dx0 + i * (bw + 8) + bw, yc + 2, zk - hc * 0.1, 3.5, seg(2, 1));
  const xs = x1 - W * 0.045;
  mesh.part('start button bezel', dark).cyl([xs, yc + 1, zk], [xs, yc - 4, zk], 19, 18, seg(14, 10), 1.5);
  mesh.part('start button', chrome).cyl([xs, yc - 3, zk], [xs, yc - 9, zk], 14, 13, seg(14, 10), 3);

  /* ---------------- round door */
  const lo = zKick + 3, hi = zCtl - 3;
  const R = Math.min(W * 0.385, (hi - lo) / 2 - 22), dz = (lo + hi) / 2;
  const n = seg(40, 24);
  const circle = (r, y) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), y, dz + r * Math.sin(a)]; });
  const turned = (part, prof, closed = true) => part.loft(prof.map(([r, y]) => circle(r, y)), closed ? { closeLoop: true } : {});

  turned(mesh.part('door gap ring', dark), [[R + 9, YF + 2], [R + 9, YF - 2], [R - 4, YF - 2], [R - 4, YF + 2]]);
  turned(mesh.part('door outer ring', white), [[R, YF - 1], [R, YF - 11], [R - 6, YF - 18], [R - 16, YF - 20], [R * 0.82, YF - 20], [R * 0.82, YF - 1]]);
  turned(mesh.part('door chrome trim', chrome), [[R * 0.825, YF - 12], [R * 0.825, YF - 21], [R * 0.79, YF - 25], [R * 0.73, YF - 23], [R * 0.69, YF - 15], [R * 0.69, YF - 12]]);
  turned(mesh.part('window seal', dark), [[R * 0.70, YF - 10], [R * 0.70, YF - 16], [R * 0.645, YF - 16], [R * 0.645, YF - 10]]);
  turned(mesh.part('glass bowl', glass), [[R * 0.655, YF - 1], [R * 0.655, YF - 11], [R * 0.58, YF - 18], [R * 0.45, YF - 23], [R * 0.28, YF - 26], [R * 0.1, YF - 27]], false);

  /* grip on the right of the door, hinges on the left */
  const ga = 26 * Math.PI / 180, ns = seg(10, 6), rg = R * 0.91, yg = y0 + 5;
  const path = [];
  for (let i = 0; i <= ns; i++) { const a = -ga + (2 * ga * i) / ns; path.push([cx + rg * Math.cos(a), yg, dz + rg * Math.sin(a)]); }
  const grip = mesh.part('door grip', chrome);
  grip.sweep(path, 5, seg(10, 6));
  for (const p of [path[0], path[ns]]) grip.cyl([p[0], YF - 17, p[2]], [p[0], y0 + 2, p[2]], 7, 6, seg(10, 6), 2);
  const hinge = mesh.part('door hinges', metal);
  for (const s of [-1, 1]) {
    const z = dz + s * R * 0.42, x = cx - Math.sqrt(R * R - (R * 0.42) ** 2) - 6;
    hinge.rbox(x - 9, YF - 5, z - 24, x + 12, YF + 2, z + 24, 3, 1);
    hinge.cyl([x, YF - 9, z - 20], [x, YF - 9, z + 20], 7, 7, seg(10, 6), 2);
  }

  /* lower panel clips */
  const clips = mesh.part('service panel screws', metal);
  for (const x of [x0 + 40, x1 - 40]) clips.cyl([x, YF + 2, (zBase + zKick) / 2], [x, YF - 1, (zBase + zKick) / 2], 5, 5, seg(8, 6), 1);

  /* ---------------- back */
  mesh.part('rear panel', metal).rbox(x0 + 18, YR - 3, zBase + 14, x1 - 18, YR + 4, zTop - 12, 3, 1);
  const back = YR + 4;
  const ex = cx + W * 0.2, ez = z0 + H * 0.19, er = 51;
  const col = mesh.part('exhaust collar', chrome);
  const ne = seg(24, 12);
  const ring = (r, y) => Array.from({ length: ne }, (_, i) => { const a = (2 * Math.PI * i) / ne; return [ex + r * Math.cos(a), y, ez + r * Math.sin(a)]; });
  col.loft([[er, back - 2], [er, y1], [er - 3, y1], [er - 3, back - 2]].map(([r, y]) => ring(r, y)), { closeLoop: true });
  col.loft([[er + 14, back - 2], [er + 14, back + 3], [er - 1, back + 3], [er - 1, back - 2]].map(([r, y]) => ring(r, y)), { closeLoop: true });
  mesh.part('duct opening', dark).cyl([ex, back - 2, ez], [ex, back + 1, ez], er - 2, er - 2, ne);

  const tx0 = x0 + W * 0.13, tx1 = x0 + W * 0.36, tz0 = z0 + H * 0.17, tz1 = z0 + H * 0.31;
  mesh.part('power terminal cover', trim).rbox(tx0, back - 2, tz0, tx1, back + 14, tz1, 6, seg(2, 1));
  const tm = (tx0 + tx1) / 2;
  const clamp = mesh.part('cord strain relief', dark);
  clamp.cyl([tm, back + 7, tz0 + 2], [tm, back + 7, tz0 - 14], 17, 17, seg(14, 8), 2);
  clamp.cyl([tm, back + 7, tz0 - 12], [tm, back + 7, tz0 - 28], 12, 10, seg(12, 8), 2);

  const screws = mesh.part('rear screws', '#6d747b');
  const screw = (x, z, y) => screws.cyl([x, y - 1, z], [x, y + 3, z], 5.5, 5, seg(8, 6), level >= 2 ? 1 : 0);
  for (const x of [x0 + 34, x1 - 34]) for (const z of [zBase + 30, (zBase + zTop) / 2, zTop - 28]) screw(x, z, back);
  screw(tm, tz1 - 14, back + 14);
  screw(tx0 + 14, tz0 + 14, back + 14);
  const slots = mesh.part('rear vent slots', dark);
  const ns2 = level >= 2 ? 12 : 8;
  for (let i = 0; i < ns2; i++) {
    const z = z0 + H * 0.56 + i * (H * 0.22 / ns2);
    slots.box(cx - W * 0.28, back - 2, z, cx - W * 0.03, back + 1.2, z + 8);
    slots.box(cx + W * 0.03, back - 2, z, cx + W * 0.28, back + 1.2, z + 8);
  }

  /* ---------------- plan */
  plan.rrect(x0, YF, x1, y1 - 12, 11);
  plan.line(x0, YF + 60, x1, YF + 60, 'EQUIP-DETAIL');
  plan.rect(cx - rBig, y0 + 3, cx + rBig, yc, 'EQUIP-DETAIL');
  for (const x of [xA, xB]) plan.rect(x - rSm, y0 + 10, x + rSm, yc, 'EQUIP-DETAIL');
  plan.poly([[cx - R, YF], [cx - R + 20, YF - 20], [cx + R - 20, YF - 20], [cx + R, YF]], 'EQUIP-DETAIL', false);
  const dr = Math.min(W * 0.43, (YR - YF) * 0.42);
  plan.rect(cx - dr, YF + 60, cx + dr, YF + 60 + (YR - YF) * 0.68, 'EQUIP-HIDDEN');
  plan.line(cx, YF + 30, cx, YF + 80 + (YR - YF) * 0.68, 'EQUIP-HIDDEN');
  plan.line(x0 + 18, YR, x1 - 18, YR, 'EQUIP-HIDDEN');
  plan.rect(ex - er, YR, ex + er, y1, 'EQUIP-DETAIL');
  plan.swing(cx - R, YF, 2 * R, 45, 'left');

  return finish(v, {
    mesh, plan,
    description: 'Electric clothes dryer: front-loading, vented, flat top, front controls, round window door hinged left, rear exhaust collar and power terminal cover.',
  });
}
