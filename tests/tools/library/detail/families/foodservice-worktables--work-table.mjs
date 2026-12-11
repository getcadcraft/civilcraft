/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic stainless work table with an undershelf (foodservice/worktables). Parts and formulas:
 * docs/library-objects/families/foodservice-worktables--work-table.md
 * The body is built to the size params (x -w/2..w/2, y -d..0, z 0..h). Four legs up to 72 in long, six above.
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const R = 19;          // rolled edge radius (38 mm edge)
const T = 2;           // sheet
const LEG = 20.65;     // tube radius
const COLLAR = LEG + 7;

function layout(v) {
  const w = v.w, d = v.d, h = v.h, z0 = v.z0;
  const lx = w / 2 - 62, yf = -d + 66, yb = -66;
  const six = w > 1900;
  const xs = six ? [-lx, 0, lx] : [-lx, lx];
  // cross channels: one over each pair of legs, more between so no span is much over 600 mm
  const cx = [xs[0]];
  for (let i = 1; i < xs.length; i++) {
    const n = Math.max(1, Math.ceil((xs[i] - xs[i - 1]) / 620));
    for (let k = 1; k <= n; k++) cx.push(xs[i - 1] + ((xs[i] - xs[i - 1]) * k) / n);
  }
  return { w, d, h, z0, lx, yf, yb, six, xs, cx, shelfZ: z0 + Math.round(h * 0.29), e: 14, rn: COLLAR - 1.5 };
}

const arc = (cy, cz, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cy + r * Math.cos(a), cz + r * Math.sin(a)];
});

/** Undershelf outline in plan, notched round every leg. CCW. */
function shelfOutline(L, n) {
  const { lx, yf, yb, e, rn, six } = L, s = Math.sqrt(rn * rn - e * e), a = (Math.atan2(e, s) * 180) / Math.PI;
  const out = [];
  // [centre x, centre y, from deg, to deg]: each notch runs clockwise, bulging into the shelf
  out.push(...arc(-lx, yf, rn, 90 + a, -a, n));
  if (six) out.push(...arc(0, yf, rn, 180 + a, -a, n));
  out.push(...arc(lx, yf, rn, 180 + a, 90 - a, n));
  out.push(...arc(lx, yb, rn, 270 + a, 180 - a, n));
  if (six) out.push(...arc(0, yb, rn, 360 + a, 180 - a, n));
  out.push(...arc(-lx, yb, rn, 360 + a, 270 - a, n));
  return out;
}

export const basic = null;
export const overCap = null;
export const changelog = (v) => {
  const L = layout(v);
  return `Detailed model: stainless top with rolled front and rear edges and closed ends, ${L.cx.length} reinforcing channels under it, ${L.six ? 'six' : 'four'} round tube legs in welded sockets with set screws, adjustable bullet feet and a notched undershelf with turned-down edges and leg clamps. Legs now sit inside the stated width and depth. Plan symbol shows edges, legs, shelf and channels.`;
};

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const L = layout(v), { w, d, h, z0, lx, yf, yb, xs, cx, shelfZ, e, rn, six } = L;
  const X0 = -w / 2, X1 = w / 2, Z1 = z0 + h, cz = Z1 - R, n = seg(10, 4);

  // top: one bent sheet (front roll, flat, rear roll), closed at both ends
  const top = mesh.part('top sheet', '#cfd4d9');
  const skin = [
    ...arc(-d + R, cz, R, 270, 90, n), ...arc(-R, cz, R, 90, -90, n),
    ...arc(-R, cz, R - T, -90, 90, n), ...arc(-d + R, cz, R - T, 90, 270, n),
  ];
  top.extrude(skin, 'x', X0 + T, X1 - T);
  const ends = mesh.part('end turndowns', '#c2c8ce');
  const cap = [...arc(-d + R, cz, R, 270, 90, n), ...arc(-R, cz, R, 90, -90, n)];
  ends.extrude(cap, 'x', X0, X0 + T);
  ends.extrude(cap, 'x', X1 - T, X1);

  // hat channels under the top, front to back
  const ch = mesh.part('top channels', '#a9b0b7');
  const under = Z1 - T, deep = 24;
  const hat = (x) => [
    [x - 42, under], [x - 42, under - T], [x - 24, under - T], [x - 20, under - deep], [x + 20, under - deep], [x + 24, under - T],
    [x + 42, under - T], [x + 42, under], [x + 22, under], [x + 18, under - deep + T], [x - 18, under - deep + T], [x - 22, under],
  ];
  for (const x of cx) ch.extrude(hat(x), 'y', -d + 2 * R + 4, -2 * R - 4);

  // legs, sockets and feet
  const gus = mesh.part('leg sockets', '#959ca4');
  const screw = mesh.part('set screws', '#3b4046');
  const legs = mesh.part('legs', '#bcc2c8');
  const stem = mesh.part('foot stems', '#6f757c');
  const foot = mesh.part('bullet feet', '#9aa0a7');
  const gz = under - deep;   // socket flange sits under the channel
  for (const x of xs) for (const y of [yf, yb]) {
    const sx = x < -1 ? -1 : x > 1 ? 1 : 0, sy = y === yf ? -1 : 1;
    gus.rbox(x - 40, y - 40, gz - 4, x + 40, y + 40, gz + 0.4, 1.6, 1);
    gus.revolve([[gz - 66, LEG + 2], [gz - 63, LEG + 4.5], [gz - 40, LEG + 5], [gz - 14, LEG + 12], [gz - 3, LEG + 18]], x, y, seg(18, 8));
    // set screw faces the aisle side of the table
    screw.cyl([x, y + sy * (LEG + 2), gz - 48], [x, y + sy * (LEG + 8), gz - 48], 5, 5, seg(8, 6), 1, 1);
    legs.cyl([x, y, z0 + 40], [x, y, gz - 20], LEG, LEG, seg(18, 8));
    stem.cyl([x, y, z0 + 32], [x, y, z0 + 41], 12, 12, seg(12, 6));
    foot.revolve([[z0, 11], [z0 + 2, 13.5], [z0 + 28, LEG - 1.5], [z0 + 31, LEG - 0.8], [z0 + 34, LEG - 2.5]], x, y, seg(16, 8));
    if (level >= 2) for (const k of [35, 38]) stem.revolve([[z0 + k - 0.8, 12], [z0 + k, 13], [z0 + k + 0.8, 12]], x, y, seg(12, 6));
    if (level >= 2 && sx) screw.cyl([x + sx * (LEG - 1), y, z0 + 52], [x + sx * (LEG + 1), y, z0 + 52], 2.5, 2.5, seg(8, 6));
  }

  // undershelf: deck, turned-down edges, stiffener, leg clamps
  const deck = mesh.part('undershelf', '#c7cdd2');
  deck.extrude(shelfOutline(L, seg(6, 3)), 'z', shelfZ - 3, shelfZ);
  const lip = mesh.part('shelf edges', '#b2b9c0');
  const s = Math.sqrt(rn * rn - e * e) - 1;
  for (let i = 1; i < xs.length; i++) for (const [a, b] of [[yf - e, yf - e + 4], [yb + e - 4, yb + e]]) lip.rbox(xs[i - 1] + s, a, shelfZ - 32, xs[i] - s, b, shelfZ - 1, 1.8, 1);
  for (const [a, b] of [[-lx - e, -lx - e + 4], [lx + e - 4, lx + e]]) lip.rbox(a, yf + s, shelfZ - 32, b, yb - s, shelfZ - 1, 1.8, 1);
  const rib = mesh.part('shelf stiffener', '#a3aab1');
  const ym = (yf + yb) / 2;
  rib.extrude([[ym - 40, shelfZ - 3], [ym - 26, shelfZ - 22], [ym + 26, shelfZ - 22], [ym + 40, shelfZ - 3]], 'x', -lx - e + 4, lx + e - 4);
  const clamp = mesh.part('shelf clamps', '#8f969e');
  for (const x of xs) for (const y of [yf, yb]) {
    const sy = y === yf ? -1 : 1;
    clamp.revolve([[shelfZ - 44, LEG + 1], [shelfZ - 42, COLLAR - 1.5], [shelfZ - 34, COLLAR], [shelfZ + 5, COLLAR], [shelfZ + 8, COLLAR - 2], [shelfZ + 9, LEG + 0.5]], x, y, seg(18, 8));
    screw.cyl([x, y + sy * (COLLAR - 1), shelfZ - 22], [x, y + sy * (COLLAR + 4), shelfZ - 22], 5, 5, seg(8, 6), 1, 1);
  }

  // plan
  plan.rect(X0, -d, X1, 0);
  plan.line(X0, -d + R, X1, -d + R, 'EQUIP-DETAIL').line(X0, -R, X1, -R, 'EQUIP-DETAIL');
  plan.line(X0 + T, -d, X0 + T, 0, 'EQUIP-DETAIL').line(X1 - T, -d, X1 - T, 0, 'EQUIP-DETAIL');
  plan.poly(shelfOutline(L, 6), 'EQUIP-HIDDEN');
  for (const x of xs) for (const y of [yf, yb]) plan.circle(x, y, LEG, 'EQUIP-HIDDEN').circle(x, y, COLLAR, 'EQUIP-HIDDEN');
  for (const x of cx) plan.line(x - 22, -d + 2 * R + 4, x - 22, -2 * R - 4, 'EQUIP-HIDDEN').line(x + 22, -d + 2 * R + 4, x + 22, -2 * R - 4, 'EQUIP-HIDDEN');

  return finish(v, { mesh, plan, description: `Stainless steel work table with rolled front and rear edges, ${six ? 'six' : 'four'} tube legs with adjustable bullet feet and an undershelf.` });
}
