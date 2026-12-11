/* SPDX-License-Identifier: Apache-2.0 */
/** Generic sink base cabinet (false drawer front over two doors, open back), no top or sink. Parts list: docs/library-objects/families/casework-base--sink-base.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const FRONT_T = 19, PULL = 40;                   // door thickness; pull projection in front of the doors
const SIDE = 16, FRAME_T = 19, STILE = 38, RAIL = 38;
const TOE_H = 114, TOE_SET = 76, GAP = 3, FALSE_H = 155;

export const basic = null;
export const overCap = null;
export const changelog = () => 'Detailed model: face frame with no center stile, fixed false drawer front over two five-piece doors, concealed hinges, bar pulls, '
  + 'notched end panels, recessed toe kick, bottom, open back with hanging rails for plumbing and top corner braces; plan with door swings, hidden parts and sink zone. No countertop or sink.';

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, y0, z0 } = v, yB = v.y1, W = x1 - x0;
  const yF = y0 + PULL, yFr = yF + FRONT_T, yC = yFr + FRAME_T, yToe = yFr + TOE_SET, yBk = yB - 19;
  const zT = z0 + v.h, zToe = z0 + TOE_H;
  const falseZ0 = zT - 5 - FALSE_H, doorZ0 = zToe + 4, doorZ1 = falseZ0 - GAP;
  const ix0 = x0 + SIDE, ix1 = x1 - SIDE, cx = (x0 + x1) / 2;

  const carcass = mesh.part('end panels', '#d6bd94');
  const deck = mesh.part('bottom panel', '#e3cfa8');
  const rails = mesh.part('hanging rails and cleats', '#b99a6c');
  const brace = mesh.part('top corner braces', '#a8875a');
  const toe = mesh.part('toe kick board', '#4a4a4c');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const front = mesh.part('false drawer front', '#f2f0ea');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = mesh.part('door center panels', '#dedbd2');
  const hinge = mesh.part('concealed hinges', '#8d949c');
  const screw = mesh.part('screws', '#5d646c');
  const pull = mesh.part('bar pulls', '#565b62');

  /* end panels notched for the toe kick, bottom, toe board */
  const side = [[yB, z0], [yToe, z0], [yToe, zToe], [yC, zToe], [yC, zT], [yB, zT]];
  carcass.extrude(side, 'x', x0, ix0).extrude(side, 'x', ix1, x1);
  deck.rbox(ix0, yC, zToe, ix1, yB, zToe + SIDE, 1, 1);
  toe.rbox(ix0, yToe, z0, ix1, yToe + 12, zToe, 1.5, 1);

  /* open back: two hanging rails with screws; no top panel, only corner braces so the bowl can drop in */
  for (const [a, b] of [[zT - 100, zT], [zToe + SIDE, zToe + SIDE + 90]]) {
    rails.rbox(ix0, yBk, a, ix1, yB, b, 2, 1);
    for (const x of [ix0 + 30, cx, ix1 - 30]) screw.cyl([x, yBk - 3, (a + b) / 2], [x, yBk, (a + b) / 2], 4.5, 6, seg(10), 1);
  }
  const g = Math.min(110, W * 0.13);
  for (const [x, s] of [[ix0, 1], [ix1, -1]]) for (const [y, t] of [[yC, 1], [yBk, -1]]) {
    brace.extrude([[x, y], [x + s * g, y], [x + s * g, y + t * 18], [x + s * 18, y + t * g], [x, y + t * g]], 'z', zT - 19, zT - 1);
    for (const [px, py] of [[x + s * g * 0.65, y + t * 17], [x + s * 17, y + t * g * 0.65]]) screw.cyl([px, py, zT - 22], [px, py, zT - 19], 4.5, 5.5, seg(8), 1);
  }

  /* face frame: no center stile, the whole width stays open behind the doors */
  frameP.rbox(x0, yFr, zToe, x0 + STILE, yC, zT, 1.5, 1).rbox(x1 - STILE, yFr, zToe, x1, yC, zT, 1.5, 1);
  for (const [za, zb] of [[zT - RAIL, zT], [falseZ0 - RAIL / 2, falseZ0 + RAIL / 2], [zToe, zToe + RAIL]]) frameP.rbox(x0 + STILE, yFr, za, x1 - STILE, yC, zb, 1.5, 1);

  /* false drawer front, fixed by two upright cleats screwed behind the frame rails */
  front.rbox(x0 + GAP, yF, falseZ0, x1 - GAP, yFr, zT - 5, 3.5, seg(3, 1));
  for (const x of [x0 + W * 0.22, x1 - W * 0.22]) {
    rails.rbox(x - 22, yC, falseZ0 - 12, x + 22, yC + 12, zT - 12, 2, 1);
    for (const z of [falseZ0 - 2, zT - 24]) screw.cyl([x, yC + 15, z], [x, yC + 12, z], 4, 5, seg(8), 1);
  }

  /* doors, hinged at the outer sides */
  const dw = (W - 3 * GAP) / 2, sw = Math.max(40, Math.min(58, dw * 0.2));
  const doors = [0, 1].map((k) => ({ a: x0 + GAP + k * (dw + GAP), left: k === 0 }));
  for (const { a: da, left } of doors) {
    const db = da + dw;
    doorF.frame([[0, yFr], [0, yF + 5], [1.5, yF + 1.5], [5, yF], [sw - 6, yF], [sw - 4, yF + 2], [sw - 2, yF + 4], [sw, yF + 6], [sw, yFr]], { x0: da + sw, x1: db - sw, z0: doorZ0 + sw, z1: doorZ1 - sw });
    doorP.rbox(da + sw - 4, yF + 8, doorZ0 + sw - 4, db - sw + 4, yFr - 3, doorZ1 - sw + 4, 1.5, 1);

    const edge = left ? x0 + STILE : x1 - STILE, d = left ? 1 : -1;      // face frame opening edge on the hinge side
    const span = (p, q) => [Math.min(edge + d * p, edge + d * q), Math.max(edge + d * p, edge + d * q)];
    for (const z of [doorZ0 + 90, doorZ1 - 90]) {
      const [pa, pb] = span(0, 8), [aa, ab] = span(6, 34), [ca, cb] = span(10, 46);
      hinge.rbox(pa, yC - 6, z - 28, pb, yC + 36, z + 28, 2.5, 1);          // mounting plate on the frame edge
      hinge.rbox(aa, yFr + 5, z - 11, ab, yC + 22, z + 11, 4, seg(2, 1));   // arm
      hinge.rbox(ca, yFr, z - 26, cb, yFr + 6, z + 26, 2.5, 1);             // cup flange on the back of the door
      for (const s of [-19, 19]) screw.cyl([edge + d * 38, yFr + 8, z + s], [edge + d * 38, yFr + 6, z + s], 3.5, 4.5, seg(8), 0.8);
      if (level >= 2) for (const y of [yC, yC + 28]) screw.cyl([edge + d * 11, y, z + 18], [edge + d * 8, y, z + 18], 3, 4, seg(8));
    }
  }

  /* vertical bar pulls near the meeting stiles: round bar, two posts with rosettes */
  const half = 80, pz = doorZ1 - 55 - half, yBar = yF - PULL + 6;
  const pulls = doors.map(({ a, left }) => (left ? a + dw - sw / 2 : a + sw / 2));
  for (const px of pulls) {
    pull.cyl([px, yBar, pz - half], [px, yBar, pz + half], 6, 6, seg(14), 2);
    for (const t of [-(half - 16), half - 16]) {
      pull.cyl([px, yF, pz + t], [px, yBar, pz + t], 4.5, 4.5, seg(10));
      pull.cyl([px, yF, pz + t], [px, yF - 3, pz + t], 8, 7, seg(12));
    }
  }

  /* plan */
  plan.rect(x0, yFr, x1, yB);
  plan.line(x0, yC, x1, yC, 'EQUIP-DETAIL');
  for (const { a, left } of doors) {
    plan.rect(a, yF, a + dw, yFr, 'EQUIP-DETAIL');
    plan.swing(left ? a : a + dw, yF, dw, FRONT_T, left ? 'left' : 'right');
  }
  for (const px of pulls) { plan.circle(px, yBar, 6, 'EQUIP-DETAIL'); plan.line(px, yBar + 6, px, yF, 'EQUIP-DETAIL'); }
  for (const x of [ix0, ix1]) plan.line(x, yC, x, yBk, 'EQUIP-HIDDEN');
  plan.line(ix0, yBk, ix1, yBk, 'EQUIP-HIDDEN');
  plan.line(x0, yToe, x1, yToe, 'EQUIP-HIDDEN');
  for (const [x, s] of [[ix0, 1], [ix1, -1]]) for (const [y, t] of [[yC, 1], [yBk, -1]]) plan.line(x + s * g, y, x, y + t * g, 'EQUIP-HIDDEN');
  const sx = Math.min(397, W / 2 - 60), sy0 = yC + 45, sy1 = yBk - 40;      // typical sink zone and drain, as the earlier symbol showed
  plan.rrect(cx - sx, sy0, cx + sx, sy1, 50, 'EQUIP-HIDDEN');
  plan.circle(cx, (sy0 + sy1) / 2, 50.8, 'EQUIP-HIDDEN');

  const description = 'Sink base cabinet: a fixed false drawer front over two doors, no center stile or shelf and an open back for plumbing. Countertop, sink and faucet not included.';
  return finish(v, { mesh, plan, description });
}
