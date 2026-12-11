/* SPDX-License-Identifier: Apache-2.0 */
/** Generic refrigerator tower: two end panels, a two-door cabinet above, open space for the refrigerator. Parts list: docs/library-objects/families/casework-tall--refrigerator-tower.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const PANEL = 19, BAND = 2;                      // end panel and its front edge banding
const FRONT_T = 19, PULL = 40;                   // door thickness; pull projection in front of the doors
const SIDE = 16, FRAME_T = 19, STILE = 38, RAIL = 38;
const BACK_IN = 22, BACK_T = 6, RECESS = 14;     // back panel front face from the wall; bottom panel above the bottom edge
const GAP = 3;

export const basic = null;
export const overCap = null;
export const changelog = () => 'Detailed model: two full-height end panels with edge banding, an over-refrigerator cabinet with face frame, two five-piece doors, '
  + 'concealed hinges, bar pulls, top, recessed bottom, one shelf on pins, back panel, hanging rails and connector caps; the refrigerator space below is now open. '
  + 'Plan with panels, dashed refrigerator space and door swings.';

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1;
  const yF = yB - v.d;                           // face of the doors and front of the end panels
  const yFr = yF + FRONT_T, yC = yFr + FRAME_T, yBk = yB - BACK_IN;
  const zT = z0 + v.h, zc = zT - Math.round(v.h * 0.17);     // underside of the cabinet = height of the opening
  const a = x0 + PANEL, b = x1 - PANEL;          // refrigerator space and cabinet, outer faces
  const ia = a + SIDE, ib = b - SIDE;            // cabinet inside
  const zBot = zc + RECESS, zIn0 = zBot + SIDE, zIn1 = zT - SIDE;

  const panels = mesh.part('end panels', '#d6bd94');
  const band = mesh.part('panel front edge banding', '#eeece6');
  const sides = mesh.part('cabinet sides', '#c9ae82');
  const deck = mesh.part('cabinet top and bottom', '#e3cfa8');
  const back = mesh.part('cabinet back panel', '#cdb289');
  const rails = mesh.part('hanging rails', '#a8875a');
  const shelf = mesh.part('adjustable shelf', '#e9d9b6');
  const pins = mesh.part('shelf pins', '#6f767e');
  const caps = mesh.part('connector caps', '#f3f1ea');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = mesh.part('door center panels', '#dedbd2');
  const hinge = mesh.part('concealed hinges', '#7b828a');
  const pull = mesh.part('bar pulls', '#565b62');

  for (const [p, q] of [[x0, a], [b, x1]]) {
    panels.rbox(p, yF + BAND, z0, q, yB, zT, 1.5, 1);
    band.rbox(p, yF, z0, q, yF + BAND, zT, 0.9, 1);
  }

  /* cabinet carcass */
  sides.rbox(a, yC, zc, ia, yB, zT, 1.5, 1).rbox(ib, yC, zc, b, yB, zT, 1.5, 1);
  deck.box(ia, yC, zIn1, ib, yBk, zT).box(ia, yC, zBot, ib, yBk, zIn0);
  back.box(ia, yBk, zBot, ib, yBk + BACK_T, zT);
  for (const [p, q] of [[zT - 72, zT - 2], [zBot, zBot + 70]]) {
    rails.rbox(ia, yBk + BACK_T, p, ib, yB, q, 2, 1);
  }

  /* shelf and pins */
  const zs = (zIn0 + zIn1) / 2 - SIDE / 2, yShelf = yC + 20;
  shelf.rbox(ia + 2, yShelf, zs, ib - 2, yBk - 1, zs + SIDE, 1.5, 1);
  for (const [x, s] of [[ia, 1], [ib, -1]]) {
    for (const y of [yShelf + 40, yBk - 45]) pins.cyl([x, y, zs - 3.5], [x + s * 10, y, zs - 3.5], 3.5, 3.5, seg(8));
    for (const y of [yC + 60, yBk - 70]) for (const z of [zIn0 + 40, zIn1 - 40]) caps.cyl([x, y, z], [x + s * 2.5, y, z], 7, 6, seg(10), 0.8);
  }

  /* face frame */
  frameP.rbox(a, yFr, zc, a + STILE, yC, zT, 1.5, 1).rbox(b - STILE, yFr, zc, b, yC, zT, 1.5, 1);
  for (const [p, q] of [[zc, zc + RAIL], [zT - RAIL, zT]]) frameP.rbox(a + STILE, yFr, p, b - STILE, yC, q, 1.5, 1);

  /* doors, hinges, pulls */
  const dw = (b - a - 3 * GAP) / 2, dz0 = zc + GAP, dz1 = zT - GAP;
  const doors = [{ a: a + GAP, b: a + GAP + dw, left: true }, { a: b - GAP - dw, b: b - GAP, left: false }];
  const sw = Math.max(40, Math.min(58, dw * 0.2));
  const pullHalf = Math.min(80, (dz1 - dz0) * 0.24), pz = dz0 + 34 + pullHalf, yBar = yF - PULL + 6;
  for (const d of doors) {
    const open = { x0: d.a + sw, x1: d.b - sw, z0: dz0 + sw, z1: dz1 - sw };
    doorF.frame([[0, yFr], [0, yF + 5], [3, yF + 3], [5, yF], [sw - 2.5, yF], [sw, yF + 2.5], [sw, yFr]], open);
    doorP.rbox(open.x0 - 4, yF + 8, open.z0 - 4, open.x1 + 4, yFr - 3, open.z1 + 4, 1.5, 1);

    const s = d.left ? 1 : -1, edge = d.left ? a + STILE : b - STILE;
    const span = (p, q) => [Math.min(edge + s * p, edge + s * q), Math.max(edge + s * p, edge + s * q)];
    for (const z of [dz0 + 75, dz1 - 75]) {
      const [pa, pb] = span(-8, 4), [aa, ab] = span(0, 22);
      hinge.rbox(pa, yC, z - 26, pb, yC + 8, z + 26, 2.5, 1);
      hinge.rbox(aa, yFr + 2, z - 11, ab, yC + 5, z + 11, 3, 1);
      hinge.cyl([edge + s * 11, yFr - 3, z], [edge + s * 11, yFr + 5, z], 11, 11, seg(10), 1);
      if (level >= 2) for (const o of [-18, 18]) hinge.cyl([edge - s * 2, yC + 8, z + o], [edge - s * 2, yC + 10, z + o], 3.5, 3, seg(8));
    }

    const px = d.left ? d.b - sw / 2 : d.a + sw / 2;
    pull.cyl([px, yBar, pz - pullHalf], [px, yBar, pz + pullHalf], 6, 6, seg(16), 2);
    for (const o of [-(pullHalf - 16), pullHalf - 16]) {
      pull.cyl([px, yF, pz + o], [px, yBar, pz + o], 4.5, 4.5, seg(10));
      pull.cyl([px, yF, pz + o], [px, yF - 3, pz + o], 7.5, 7, seg(10));
    }
    plan.rect(d.a, yF, d.b, yFr, 'EQUIP-DETAIL');
    plan.rect(px - 6, yF - PULL, px + 6, yF, 'EQUIP-DETAIL');
    plan.swing(d.left ? d.a : d.b, yF, dw, FRONT_T, d.left ? 'left' : 'right');
  }

  /* plan: end panels are cut; the cabinet is overhead; the space for the refrigerator is crossed, dashed */
  for (const [p, q] of [[x0, a], [b, x1]]) { plan.rect(p, yF, q, yB); plan.line(p, yF + BAND, q, yF + BAND, 'EQUIP-DETAIL'); }
  plan.line(a, yB, b, yB);
  plan.rect(a, yFr, b, yB, 'EQUIP-HIDDEN');
  plan.line(a, yC, b, yC, 'EQUIP-HIDDEN');
  plan.line(a, yFr, b, yB, 'EQUIP-HIDDEN').line(a, yB, b, yFr, 'EQUIP-HIDDEN');

  const clearances = [{ name: 'door swing', x: x0, y: Math.round((yF - dw) * 10) / 10, z: zc, w: x1 - x0, d: Math.round(dw * 10) / 10, h: zT - zc }];
  const description = 'Tall refrigerator surround: two full-height end panels and a two-door cabinet above an open space for a refrigerator. The refrigerator is not included.';
  return finish(v, { mesh, plan, clearances, description });
}
