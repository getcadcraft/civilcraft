/* SPDX-License-Identifier: Apache-2.0 */
/** Generic L-shaped corner base cabinet (folding two-leaf corner door), no top. Parts list: docs/library-objects/families/casework-base--corner-base-cabinet.md */
import { Mesh, Plan, box, rbox, frame } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const FRONT_T = 19, PULL = 40;                  // door thickness; pull projection in front of the door
const SIDE = 16, FRAME_T = 19, STILE = 38, RAIL = 38;
const TOE_H = 114, TOE_SET = 76, GAP = 3;
const LEG = 609.6;                              // wall to door face on each leg (24 in), limited for a small square

export const basic = null;
export const overCap = null;
export const changelog = () => 'Detailed model: L-shaped corner cabinet in place of a plain box, with a folding two-leaf five-piece corner door, folding and frame hinges, one bar pull, face frame, '
  + 'notched end panels, recessed toe kick on both faces, L-shaped bottom and shelf on pins, two back panels with hanging rails, top stretchers and corner blocks; plan with door swing and hidden parts. No countertop.';

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1;
  const yE = yB - v.d;                                      // outer face of the end panel on the side-wall leg
  const leg = Math.min(LEG, Math.min(v.w, v.d) * 0.7);
  const yF = yB - leg, yFr = yF + FRONT_T, yC = yFr + FRAME_T;     // leg along the back wall: door face, frame front, frame back
  const xF = x0 + leg, xFr = xF - FRONT_T, xC = xFr - FRAME_T;     // leg along the side wall: the same, facing +X
  const yToe = yFr + TOE_SET, xToe = xFr - TOE_SET;
  const zT = z0 + v.h, zToe = z0 + TOE_H;
  const doorZ0 = zToe + 4, doorZ1 = zT - 6;
  const bx = x0 + 22, by = yB - 22;                          // inner faces of the two back panels
  const ix1 = x1 - SIDE, iyE = yE + SIDE;

  const ends = mesh.part('end panels', '#d6bd94');
  const bottom = mesh.part('bottom panel', '#e3cfa8');
  const shelf = mesh.part('corner shelf', '#e8d6b2');
  const back = mesh.part('back panels', '#cdb289');
  const rails = mesh.part('hanging rails and stretchers', '#b99a6c');
  const blocks = mesh.part('corner blocks', '#a8875a');
  const toe = mesh.part('toe kick boards', '#4a4a4c');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = mesh.part('door center panels', '#dedbd2');
  const hinge = mesh.part('hinges', '#6f767e');
  const pins = mesh.part('shelf pins and screws', '#8d949c');
  const pull = mesh.part('bar pull', '#565b62');

  /* end panels, notched for the toe kick: one closes each leg */
  ends.extrude([[yB, z0], [yToe, z0], [yToe, zToe], [yC, zToe], [yC, zT], [yB, zT]], 'x', ix1, x1);
  ends.extrude([[x0, z0], [xToe, z0], [xToe, zToe], [xC, zToe], [xC, zT], [x0, zT]], 'y', yE, iyE);

  /* L-shaped bottom, two backs, hanging rails */
  bottom.extrude([[bx, iyE], [xC, iyE], [xC, yC], [ix1, yC], [ix1, by], [bx, by]], 'z', zToe, zToe + SIDE);
  back.box(bx, by, zToe, ix1, by + 6, zT);
  back.box(bx - 6, iyE, zToe, bx, by, zT);
  for (const [a, b] of [[zT - 96, zT - 4], [zToe + 4, zToe + 80]]) {
    rails.rbox(x0, by + 6, a, ix1, yB, b, 2, 1);
    rails.rbox(x0, iyE, a, bx - 6, by + 6, b, 2, 1);
  }
  /* top stretchers along both fronts and both backs */
  rails.rbox(xC, yC, zT - SIDE, ix1, yC + 90, zT, 1.5, 1);
  rails.rbox(xC - 90, iyE, zT - SIDE, xC, yC + 90, zT, 1.5, 1);
  rails.rbox(bx, by - 90, zT - SIDE, ix1, by, zT, 1.5, 1);
  rails.rbox(bx, iyE, zT - SIDE, bx + 90, by - 90, zT, 1.5, 1);
  const g = 70, zb0 = zT - SIDE - 14;
  const gusset = (x, y, sx, sy) => blocks.extrude([[x, y], [x + sx * g, y], [x, y + sy * g]], 'z', zb0, zT - SIDE);
  gusset(ix1, yC, -1, 1); gusset(ix1, by, -1, -1); gusset(bx, by, 1, -1); gusset(bx, iyE, 1, 1); gusset(xC, iyE, -1, 1);

  /* toe kick boards, meeting at the inside corner */
  toe.rbox(xToe, yToe, z0, ix1, yToe + 12, zToe, 1.5, 1);
  toe.rbox(xToe - 12, iyE, z0, xToe, yToe + 12, zToe, 1.5, 1);

  /* face frame: one stile at each outer end, no post at the inside corner, L-shaped top and bottom rails */
  frameP.rbox(x1 - STILE, yFr, zToe, x1, yC, zT, 1.5, 1);
  frameP.rbox(xC, yE, zToe, xFr, yE + STILE, zT, 1.5, 1);
  const rail = [[xC, yE + STILE], [xFr, yE + STILE], [xFr, yFr], [x1 - STILE, yFr], [x1 - STILE, yC], [xC, yC]];
  frameP.extrude(rail, 'z', zT - RAIL, zT).extrude(rail, 'z', zToe, zToe + RAIL);

  /* L-shaped fixed-height shelf on pins, set back from the opening */
  const zS = zToe + (zT - zToe) * 0.48, set = 40;
  shelf.extrude([[bx + 2, iyE + 2], [xC - set, iyE + 2], [xC - set, yC + set], [ix1 - 2, yC + set], [ix1 - 2, by - 2], [bx + 2, by - 2]], 'z', zS, zS + SIDE);
  const pin = (a, b) => pins.cyl(a, b, 4, 4, seg(10), 1);
  for (const y of [yC + set + 35, by - 50]) pin([ix1, y, zS - 4], [ix1 - 11, y, zS - 4]);
  for (const x of [bx + 50, xC - set - 35]) { pin([x, iyE, zS - 4], [x, iyE + 11, zS - 4]); }
  for (const x of [bx + 50, (bx + ix1) / 2, ix1 - 60]) pin([x, by, zS - 4], [x, by - 11, zS - 4]);
  for (const y of [(iyE + by) / 2, iyE + 80]) pin([bx, y, zS - 4], [bx + 11, y, zS - 4]);

  /* the two door leaves, built in face coordinates: u along the face, t into the cabinet */
  const faceA = (u, t, z) => [u, yF + t, z];                // faces -Y
  const faceB = (u, t, z) => [xF - t, u, z];                // faces +X
  const put = (part, map, solid) => part.add({ V: solid.V.map(([u, t, z]) => map(u, t, z)), F: solid.F });
  const leaf = (map, u0, u1) => {
    const sw = Math.max(40, Math.min(55, (u1 - u0) * 0.2)), T = FRONT_T;
    put(doorF, map, frame([[0, T], [0, 5], [1.5, 2], [4, 0], [sw - 8, 0], [sw - 4, 2], [sw, 6], [sw, T]], { x0: u0 + sw, x1: u1 - sw, z0: doorZ0 + sw, z1: doorZ1 - sw }));
    put(doorP, map, rbox(u0 + sw - 4, 9, doorZ0 + sw - 4, u1 - sw + 4, T - 3, doorZ1 - sw + 4, 1.5, 1));
    /* raised field of the center panel */
    put(doorP, map, rbox(u0 + sw + 16, 4, doorZ0 + sw + 16, u1 - sw - 16, 10, doorZ1 - sw - 16, 5, seg(2, 1)));
    return sw;
  };
  const uA0 = xF, uA1 = x1 - GAP, uB0 = yE + GAP, uB1 = yF - 2;
  leaf(faceA, uA0, uA1);
  put(doorF, faceA, box(xFr, 0, doorZ0, xF, FRONT_T, doorZ1));          // leaf A runs on into the corner, behind the edge of leaf B
  const swB = leaf(faceB, uB0, uB1);

  const hz = [doorZ0 + 100, doorZ1 - 100];
  const screw = (a, b) => pins.cyl(a, b, 4, 3.2, seg(10), 0.8);
  for (const z of hz) {
    /* concealed hinges on the frame stile: mounting plate, arm and cup */
    const e = x1 - STILE;
    hinge.rbox(e - 14, yC, z - 26, e + 18, yC + 5, z + 26, 2, 1);
    hinge.rbox(e - 16, yC + 4, z - 11, e + 8, yC + 15, z + 11, 4, seg(2, 1));
    hinge.cyl([e - 13, yFr - 1, z], [e - 13, yC + 5, z], 17, 17, seg(14), 2);
    for (const dz of [-19, 19]) screw([e + 8, yC + 5, z + dz], [e + 8, yC + 8, z + dz]);
    /* folding hinge across the inside corner: a leaf on each door and the knuckle */
    hinge.rbox(xFr, yFr, z - 32, xFr + 42, yFr + 3, z + 32, 1.2, 1);
    hinge.rbox(xFr - 3, uB1 - 42, z - 32, xFr, yFr + 3, z + 32, 1.2, 1);
    hinge.cyl([xFr - 3, yFr + 3, z - 32], [xFr - 3, yFr + 3, z + 32], 5, 5, seg(10), 1.5);
    for (const dz of [-20, 20]) {
      screw([xFr + 28, yFr + 3, z + dz], [xFr + 28, yFr + 6, z + dz]);
      screw([xFr - 3, uB1 - 28, z + dz], [xFr - 6, uB1 - 28, z + dz]);
    }
  }

  /* one vertical bar pull at the free end of the folding leaf */
  const uP = uB0 + swB / 2, half = 80, zP = doorZ1 - 50 - half, xBar = xF + PULL - 6;
  pull.cyl([xBar, uP, zP - half], [xBar, uP, zP + half], 6, 6, seg(16), 2.5);
  for (const t of [-(half - 14), half - 14]) {
    pull.cyl([xF, uP, zP + t], [xBar, uP, zP + t], 4.5, 4.5, seg(12));
    pull.cyl([xF, uP, zP + t], [xF + 3, uP, zP + t], 8, 7, seg(12), 1);
  }
  if (level >= 2) for (const z of [zT - 50, zToe + 42]) for (const x of [bx + 60, (bx + ix1) / 2, ix1 - 60]) screw([x, by, z], [x, by - 3, z]);

  /* plan: L-shaped body, face frame, doors, pull, swing; hidden carcass, shelf and toe lines */
  plan.poly([[x0, yB], [x1, yB], [x1, yFr], [xFr, yFr], [xFr, yE], [x0, yE]]);
  plan.poly([[xC, yE + STILE], [xC, yC], [x1 - STILE, yC]], 'EQUIP-DETAIL', false);
  plan.poly([[xFr, yF], [x1 - GAP, yF], [x1 - GAP, yFr], [xFr, yFr]], 'EQUIP-DETAIL');
  plan.rect(xFr, uB0, xF, uB1, 'EQUIP-DETAIL');
  plan.rect(xBar - 6, uP - 6, xBar + 6, uP + 6, 'EQUIP-DETAIL');
  plan.line(xF, uP, xBar - 6, uP, 'EQUIP-DETAIL');
  plan.poly([[bx, iyE], [bx, by], [ix1, by]], 'EQUIP-HIDDEN', false);
  plan.line(bx, iyE, xC, iyE, 'EQUIP-HIDDEN');
  plan.line(ix1, yC, ix1, by, 'EQUIP-HIDDEN');
  plan.poly([[xC - set, iyE], [xC - set, yC + set], [ix1, yC + set]], 'EQUIP-HIDDEN', false);
  plan.poly([[xToe, yE], [xToe, yToe], [x1, yToe]], 'EQUIP-HIDDEN', false);
  const wA = uA1 - uA0;
  plan.swing(uA1, yF, wA, FRONT_T, 'right');
  plan.rect(uA1 - 2 * FRONT_T - 4, yF - wA, uA1 - FRONT_T - 4, yF - wA + (uB1 - uB0), 'EQUIP-SWING');   // second leaf folded back against the first

  const description = 'L-shaped corner base cabinet with a folding two-leaf corner door, one bar pull, an L-shaped shelf and a recessed toe kick. Fits a corner with the side wall on the left. No countertop.';
  return finish(v, { mesh, plan, description });
}
