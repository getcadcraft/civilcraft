/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic reach-in refrigerator, 1 to 3 full-height doors (solid or glass), top-mounted condensing unit.
 * Parts and formulas: docs/library-objects/families/foodservice-refrigeration--reach-in-refrigerator.md
 * y0 = handle front, yF = y1 - depth = door face, y1 = 0 = back. Own code, own numbers.
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const C = { steel: '#c3c9ce', door: '#d3d8dc', top: '#b7bec4', trim: '#9aa2a9', dark: '#34383d', gasket: '#212428', glass: '#86b4cc', hw: '#e4e7e9', screen: '#2f6d5a', leg: '#aab1b8' };
const LEG = 152;          // 6 in legs
const NUM = { one: 1, two: 2, three: 3 };

function read(v) {
  const m = /\b(one|two|three|\d)\s+(?:(?:solid|glass)\s+)?doors?\b/i.exec(v.name);
  const n = m ? NUM[m[1].toLowerCase()] ?? Number(m[1]) : Math.max(1, Math.round(v.w / 686));
  const glass = /glass/i.test(v.name);
  // hinge side per door, left to right: the outer doors hinge on the outer edge, a middle door hinges left
  const hinge = Array.from({ length: n }, (_, i) => (n > 1 && i === n - 1 ? 'right' : 'left'));
  return { n, glass, hinge };
}
const words = (n, glass) => `${['', 'one', 'two', 'three'][n] || n} ${glass ? 'glass' : 'solid'} door${n > 1 ? 's' : ''}`;

export const changelog = (v) => {
  const { n, glass } = read(v);
  return `Detailed model: stainless cabinet with ${words(n, glass)} (${glass ? 'framed windows with glazing gaskets' : 'rounded flush panels'}), magnetic door gaskets, bar handles, key locks, top and bottom hinges, a top condensing compartment with louvered front panel and temperature controller, rear panel, vent and wall bumpers, and ${n > 2 ? 'six' : 'four'} adjustable legs. New plan symbol with door swings and handles.`;
};
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { n, glass, hinge } = read(v);
  const { x0: X0, x1: X1, y0: Y0, y1: Y1, z0: Z0 } = v;
  const H = Z0 + v.h, cx = (X0 + X1) / 2;
  const yF = Y1 - v.d;                       // door face
  const proj = yF - Y0;                      // handle projection
  const yC = yF + 60;                        // cabinet front face
  const yR = Y1 - 14;                        // cabinet rear skin
  const zb = Z0 + LEG;                       // cabinet bottom
  const topH = Math.round(v.h * 0.125);      // condensing compartment
  const zT = H - topH;
  const bay = v.w / n;
  const zd0 = zb + 36, zd1 = zT - 24;        // door bottom and top

  /* ---------------------------------------------------------------- cabinet and top compartment */
  const cab = mesh.part('cabinet', C.steel);
  cab.rbox(X0, yC, zb, X1, yR, zT, 10, seg(2));
  const house = mesh.part('condensing compartment', C.top);
  house.rbox(X0, yF + 34, zT + 1.5, X1, yR, H, 10, seg(2));
  const m = 32, lx0 = X0 + m, lx1 = X1 - m, lz0 = zT + m + 1.5, lz1 = H - m;
  mesh.part('louver panel frame', C.door).frame([[0, yF + 12], [4, yF + 8], [m - 8, yF + 8], [m - 2.5, yF + 10.5], [m, yF + 16], [m, yF + 36], [0, yF + 36]], { x0: lx0, x1: lx1, z0: lz0, z1: lz1 });
  mesh.part('louver shadow', C.dark).box(lx0 - 2, yF + 31, lz0 - 2, lx1 + 2, yF + 35, lz1 + 2);

  // controller in the middle of the louver panel; the louvers stop at its sides
  const cw = Math.min(190, (lx1 - lx0) * 0.36), ch = Math.min(86, lz1 - lz0 - 24), cz = (lz0 + lz1) / 2;
  const slats = mesh.part('louvers', C.trim);
  const count = Math.max(5, Math.floor((lz1 - lz0) / 24)), pitch = (lz1 - lz0) / count;
  for (const [a, b] of [[lx0, cx - cw / 2 - 8], [cx + cw / 2 + 8, lx1]]) for (let i = 0; i < count; i++) {
    const z = lz0 + i * pitch + 2;
    slats.extrude([[yF + 12, z], [yF + 15, z - 1], [yF + 32, z + pitch * 0.55], [yF + 32, z + pitch * 0.55 + 5], [yF + 28, z + pitch * 0.55 + 6], [yF + 12, z + 5]], 'x', a - 1, b + 1);
  }
  const mull = mesh.part('louver mullions', C.door);
  for (const x of [cx - cw / 2 - 5, cx + cw / 2 + 5]) mull.rbox(x - 5, yF + 10, lz0 - 2, x + 5, yF + 32, lz1 + 2, 3, 1);
  mull.rbox(cx - cw / 2 - 2, yF + 14, lz0 - 2, cx + cw / 2 + 2, yF + 32, lz1 + 2, 3, 1);
  const ctl = mesh.part('temperature controller', C.dark);
  ctl.rbox(cx - cw / 2 + 8, yF + 4, cz - ch / 2, cx + cw / 2 - 8, yF + 16, cz + ch / 2, 6, seg(2));
  mesh.part('controller display', C.screen).rbox(cx - cw * 0.26, yF + 2, cz - 2, cx + cw * 0.26, yF + 6, cz + ch * 0.32, 1.5, 1);
  const keys = mesh.part('controller keys', C.hw);
  for (const k of [-1, 0, 1]) keys.cyl([cx + k * cw * 0.2, yF + 5, cz - ch * 0.26], [cx + k * cw * 0.2, yF + 1, cz - ch * 0.26], 7, 7, seg(10), 1.5, 1);
  const screws = mesh.part('panel screws', C.hw);
  for (const x of [X0 + m / 2, X1 - m / 2]) for (const z of [lz0 - m / 2, lz1 + m / 2]) {
    screws.cyl([x, yF + 9, z], [x, yF + 5, z], 6.5, 6.5, seg(10), 1.5, 1);
    if (level >= 2) mesh.part('screw slots', C.dark).box(x - 4.5, yF + 4.6, z - 0.9, x + 4.5, yF + 5.4, z + 0.9);
  }

  /* ---------------------------------------------------------------- doors */
  const doors = [];
  for (let i = 0; i < n; i++) {
    const dx0 = X0 + i * bay + 3.5, dx1 = X0 + (i + 1) * bay - 3.5, left = hinge[i] === 'left';
    const tag = n > 1 ? ` ${i + 1}` : '';
    const door = mesh.part('door' + tag, C.door);
    const sw = Math.min(66, bay * 0.11);
    if (glass) {
      const op = { x0: dx0 + sw, x1: dx1 - sw, z0: zd0 + sw + 20, z1: zd1 - sw };
      // the bottom rail is deeper than the stiles: the ring covers the stiles and top, a rail fills the rest
      door.frame([[0, yF + 16], [10, yF], [sw - 9, yF], [sw - 2.6, yF + 2.6], [sw, yF + 9], [sw, yF + 52], [0, yF + 52]], { ...op, z0: zd0 + sw });
      door.rbox(op.x0 - 4, yF, zd0 + sw - 4, op.x1 + 4, yF + 52, op.z0, 5, seg(2));
      mesh.part('glass' + tag, C.glass).box(op.x0 - 4, yF + 24, op.z0 - 4, op.x1 + 4, yF + 30, op.z1 + 4);
      mesh.part('glazing gasket' + tag, C.gasket).frame([[-9, yF + 19], [1, yF + 16], [1, yF + 25], [-9, yF + 25]], op);
    } else {
      door.rbox(dx0, yF, zd0, dx1, yF + 52, zd1, 12, seg(3));
    }
    mesh.part('door gasket' + tag, C.gasket).frame([[0, yF + 51], [7, yF + 51], [9, yF + 55], [7, yC + 1], [0, yC + 1]], { x0: dx0 + 18, x1: dx1 - 18, z0: zd0 + 18, z1: zd1 - 18 });

    // bar handle on the swing side, with two mounting bases
    const hx = left ? dx1 - (glass ? sw / 2 : 52) : dx0 + (glass ? sw / 2 : 52);
    const len = Math.min(620, (zd1 - zd0) * 0.38), hz = zd0 + (zd1 - zd0) * 0.56;
    const r = 10.5, bend = Math.min(22, proj - r - 2), yb = Y0 + r;
    const path = [], steps = seg(5);
    path.push([hx, yF + 2, hz - len / 2]);
    for (let k = 0; k <= steps; k++) { const a = (k / steps) * Math.PI / 2; path.push([hx, yb + bend * (1 - Math.sin(a)), hz - len / 2 + bend * (1 - Math.cos(a))]); }
    for (let k = steps; k >= 0; k--) { const a = (k / steps) * Math.PI / 2; path.push([hx, yb + bend * (1 - Math.sin(a)), hz + len / 2 - bend * (1 - Math.cos(a))]); }
    path.push([hx, yF + 2, hz + len / 2]);
    mesh.part('handle' + tag, C.hw).sweep(path, r, seg(10));
    const base = mesh.part('handle bases' + tag, C.trim);
    for (const z of [hz - len / 2, hz + len / 2]) base.cyl([hx, yF + 1, z], [hx, yF - 7, z], 17, 17, seg(14), 3);
    // key lock above the handle
    const lz = hz + len / 2 + 90;
    mesh.part('lock' + tag, C.hw).cyl([hx, yF + 1, lz], [hx, yF - 8, lz], 13, 13, seg(14), 2.5);
    mesh.part('keyway' + tag, C.dark).box(hx - 1.5, yF - 8.6, lz - 7, hx + 1.5, yF - 7.4, lz + 7);

    // top and bottom hinges: a cabinet leaf, a door strap and the pivot pin
    const hg = mesh.part('hinges' + tag, C.trim);
    const edge = left ? dx0 : dx1, s = left ? 1 : -1, px = edge + s * 22;
    for (const [za, zc, pz0, pz1] of [[zd0 - 15, zd0 - 4, zd0 - 20, zd0 + 1], [zd1 + 4, zd1 + 15, zd1 - 1, zd1 + 20]]) {
      hg.rbox(Math.min(edge + s * 2, edge + s * 86), yF + 6, za, Math.max(edge + s * 2, edge + s * 86), yC + 1, zc, 3.5, 1);
      hg.cyl([px, yF + 24, pz0], [px, yF + 24, pz1], 9, 9, seg(12), 2, 1);
    }
    doors.push({ dx0, dx1, left, hx, sw });
  }

  /* ---------------------------------------------------------------- back */
  const rear = mesh.part('rear panels', C.trim);
  for (let i = 0; i < n; i++) {
    const a = X0 + i * bay + 45, b = X0 + (i + 1) * bay - 45;
    rear.rbox(a, yR - 2, zb + 60, b, yR + 6, zT - 60, 3.5, 1);
    for (const t of [0.3, 0.5, 0.7]) rear.rbox(a + 30, yR + 4, zb + (zT - zb) * t - 11, b - 30, yR + 9, zb + (zT - zb) * t + 11, 2.4, 1);
  }
  const vent = mesh.part('rear vent', C.dark);
  const vx0 = Math.max(cx - 260, X0 + 70), vx1 = Math.min(cx + 260, X1 - 175), vn = 6;   // clear of the power inlet
  for (let i = 0; i < vn; i++) {
    const z = zT + 36 + i * ((topH - 80) / (vn - 1));
    vent.rbox(vx0, yR - 2, z, vx1, yR + 5, z + 9, 3, 1);
  }
  const bump = mesh.part('wall bumpers', C.dark);
  for (const x of [X0 + 32, X1 - 32]) for (const z of [zb + 40, H - 40]) bump.cyl([x, yR - 2, z], [x, Y1, z], 17, 14, seg(12), 3, 1);
  mesh.part('power inlet', C.dark).rbox(X1 - 150, yR - 2, zT + 30, X1 - 80, Y1 - 3, zT + 90, 4, 1);
  mesh.part('power cord', C.gasket).sweep([[X1 - 115, Y1 - 8, zT + 34], [X1 - 115, Y1 - 6, zT - 40], [X1 - 100, Y1 - 6, zT - 200], [X1 - 96, Y1 - 6, zT - 520]], 4.5, seg(8));
  mesh.part('power plug', C.gasket).rbox(X1 - 112, Y1 - 12, zT - 572, X1 - 80, Y1 - 1, zT - 516, 5, 1);

  /* ---------------------------------------------------------------- legs */
  const lxs = [X0 + 55, ...(n > 2 ? [cx] : []), X1 - 55], lys = [yC + 45, yR - 50];
  const plate = mesh.part('leg plates', C.trim), leg = mesh.part('legs', C.leg), foot = mesh.part('adjustable feet', C.hw);
  for (const x of lxs) for (const y of lys) {
    plate.rbox(x - 38, y - 38, zb - 9, x + 38, y + 38, zb + 1, 3, 1);
    leg.revolve([[Z0 + 44, 18], [Z0 + 47, 21], [zb - 24, 21], [zb - 21, 26], [zb - 8, 26]], x, y, seg(14));
    foot.revolve([[Z0, 15], [Z0 + 4, 19], [Z0 + 28, 17], [Z0 + 34, 12], [Z0 + 45, 12]], x, y, seg(14));
  }

  /* ---------------------------------------------------------------- plan */
  plan.rect(X0, yF, X1, Y1);
  plan.line(X0, yC, X1, yC, 'EQUIP-DETAIL');
  plan.rect(X0 + 12, yF + 36, X1 - 12, yR, 'EQUIP-HIDDEN');
  for (const x of lxs) for (const y of lys) plan.circle(x, y, 21, 'EQUIP-HIDDEN');
  for (const d of doors) {
    plan.rect(d.dx0, yF, d.dx1, yF + 52, 'EQUIP-DETAIL');
    if (glass) for (const y of [yF + 24, yF + 30]) plan.line(d.dx0 + d.sw, y, d.dx1 - d.sw, y, 'EQUIP-DETAIL');
    plan.rrect(d.hx - 10.5, Y0, d.hx + 10.5, yF, 8, 'EQUIP-DETAIL');
    const hx = d.left ? d.dx0 : d.dx1, w = d.dx1 - d.dx0, s = d.left ? 1 : -1;
    plan.arc(hx, yF, w, d.left ? 270 : 180, d.left ? 360 : 270, 'EQUIP-SWING');
    plan.line(hx, yF, hx, yF - w, 'EQUIP-SWING');
    plan.circle(hx + s * 22, yF + 24, 9);
  }

  const description = `Upright reach-in refrigerator with ${words(n, glass)}, bar handles, key locks and hinges, a top condensing compartment with louvered panel and temperature controller, and ${n > 2 ? 'six' : 'four'} adjustable legs.`;
  return finish(v, { mesh, plan, description });
}
