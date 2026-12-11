/* SPDX-License-Identifier: Apache-2.0 */
/** Generic wall cabinet (face frame, five-piece or glazed doors), all widths and heights. Parts list: docs/library-objects/families/casework-wall--wall-cabinet.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const IN = 25.4;
const FRONT_T = 19, PULL = 40;                  // door thickness; pull projection in front of the doors
const SIDE = 16, FRAME_T = 19, STILE = 38, RAIL = 38, MULL = 44;
const BACK_IN = 22, BACK_T = 6, RECESS = 14;    // back panel front face from the wall; bottom panel above the bottom edge
const GAP = 4;                                  // reveal around the doors

/** Door count from the width, as the live descriptions give it. `split` = door index that has a center stile before it. */
function facts(v) {
  const inch = Math.round(v.w / IN);
  const doors = inch <= 21 ? 1 : inch <= 48 ? 2 : 3;
  const split = doors === 3 ? 2 : doors === 2 && inch >= 45 ? 1 : 0;
  return {
    inch, doors, split,
    partition: doors === 3,
    glass: /glass/i.test(v.name),
    shelves: v.h > 900 ? 3 : 2,
    hinges: v.h > 900 ? 3 : 2,
  };
}
const WORD = ['', 'one', 'two', 'three', 'four'];
const count = (n, one) => `${WORD[n]} ${one}${n > 1 ? 's' : ''}`;
const doorName = (f) => count(f.doors, f.glass ? 'glazed door' : 'five-piece door');

export const basic = null;
export const overCap = null;
export const changelog = (v) => {
  const f = facts(v);
  return `Detailed model: face frame${f.split ? ' with center stile' : ''}, ${doorName(f)}${f.glass ? ' with panes and glazing beads' : ''}, bar pulls, concealed hinges, end panels, top, recessed bottom, `
    + `${f.partition ? 'partition, ' : ''}${count(f.shelves, 'shelf').replace('shelfs', 'shelves')} on pins, back panel and hanging rails; plan with door swings and hidden carcass.`;
};

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1, W = x1 - x0, H = v.h;
  const f = facts(v);
  const yF = yB - v.d;                          // face of the doors
  const yFr = yF + FRONT_T;                     // face frame, front
  const yC = yFr + FRAME_T;                     // face frame, back = front edge of the carcass panels
  const yBk = yB - BACK_IN;
  const zT = z0 + H, zBot = z0 + RECESS, zIn0 = zBot + SIDE, zIn1 = zT - SIDE;
  const ix0 = x0 + SIDE, ix1 = x1 - SIDE;

  const ends = mesh.part(f.partition ? 'end panels and partition' : 'end panels', '#d6bd94');
  const deck = mesh.part('top and bottom panels', '#e3cfa8');
  const back = mesh.part('back panel', '#cdb289');
  const rails = mesh.part('hanging rails', '#a8875a');
  const shelf = mesh.part('adjustable shelves', '#e9d9b6');
  const pins = mesh.part('shelf pins', '#6f767e');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = f.glass ? mesh.part('glass panes', '#a9cbd8') : mesh.part('door center panels', '#dedbd2');
  const bead = f.glass ? mesh.part('glazing beads', '#d3d0c8') : null;
  const hinge = mesh.part('concealed hinges', '#7b828a');
  const pull = mesh.part('bar pulls', '#565b62');

  /* carcass */
  ends.rbox(x0, yC, z0, ix0, yB, zT, 1.5, 1).rbox(ix1, yC, z0, x1, yB, zT, 1.5, 1);
  deck.box(ix0, yC, zIn1, ix1, yBk, zT).box(ix0, yC, zBot, ix1, yBk, zIn0);
  back.box(ix0, yBk, zBot, ix1, yBk + BACK_T, zT);
  for (const [a, b] of [[zT - 82, zT - 2], [zBot, zBot + 80]]) {
    rails.rbox(ix0, yBk + BACK_T, a, ix1, yB, b, 2, 1);
    if (level >= 2) for (const x of [ix0 + 30, ix1 - 30]) rails.cyl([x, yB - 2, (a + b) / 2], [x, yB, (a + b) / 2], 5, 4, seg(8));
  }

  /* door positions: equal widths; a wider reveal is not needed at the center stile, the doors overlay it */
  const dw = (W - 2 * GAP - GAP * (f.doors - 1)) / f.doors;
  const doors = Array.from({ length: f.doors }, (_, k) => {
    const a = x0 + GAP + k * (dw + GAP);
    // one door: hinged left. Pair: hinged outward. Third door: hinged right.
    return { a, b: a + dw, left: f.doors === 1 || k === 0 };
  });
  const xm = f.split ? doors[f.split].a - GAP / 2 : null;      // center line of the center stile

  /* face frame: end stiles full height, rails between, center stile */
  frameP.rbox(x0, yFr, z0, x0 + STILE, yC, zT, 1.5, 1).rbox(x1 - STILE, yFr, z0, x1, yC, zT, 1.5, 1);
  for (const [a, b] of [[z0, z0 + RAIL], [zT - RAIL, zT]]) frameP.rbox(x0 + STILE, yFr, a, x1 - STILE, yC, b, 1.5, 1);
  if (f.split) frameP.box(xm - MULL / 2, yFr, z0 + RAIL, xm + MULL / 2, yC, zT - RAIL);
  if (f.partition) ends.box(xm - SIDE / 2, yC, zIn0, xm + SIDE / 2, yBk, zIn1);

  /* shelves on four pins each */
  const bays = f.partition ? [[ix0, xm - SIDE / 2], [xm + SIDE / 2, ix1]] : [[ix0, ix1]];
  const yShelf = yC + 14;
  for (let i = 1; i <= f.shelves; i++) {
    const z = zIn0 + ((zIn1 - zIn0) * i) / (f.shelves + 1) - SIDE / 2;
    for (const [a, b] of bays) {
      shelf.rbox(a + 2, yShelf, z, b - 2, yBk - 1, z + SIDE, 1.5, 1);
      for (const [x, d] of [[a, 1], [b, -1]]) for (const y of [yShelf + 28, yBk - 32]) pins.cyl([x, y, z - 3.5], [x + d * 10, y, z - 3.5], 3.5, 3.5, seg(8));
    }
  }

  /* doors, hinges and pulls */
  const dz0 = z0 + GAP, dz1 = zT - GAP;
  const sw = Math.max(40, Math.min(58, dw * 0.2));
  const pullHalf = 64 + (f.shelves > 2 ? 16 : 0), pullX = [];
  for (const d of doors) {
    const open = { x0: d.a + sw, x1: d.b - sw, z0: dz0 + sw, z1: dz1 - sw };
    doorF.frame([[0, yFr], [0, yF + 5], [3, yF + 3], [5, yF], [sw - 2.5, yF], [sw, yF + 2.5], [sw, yFr]], open);
    if (f.glass) {
      doorP.box(open.x0 - 4, yF + 10, open.z0 - 4, open.x1 + 4, yF + 14, open.z1 + 4);
      bead.frame([[-9, yF + 10], [-8, yF + 7], [-5, yF + 5], [0.5, yF + 4], [0.5, yF + 10]], open);
    } else doorP.rbox(open.x0 - 4, yF + 8, open.z0 - 4, open.x1 + 4, yFr - 3, open.z1 + 4, 1.5, 1);

    /* hinge: arm and mounting plate behind the frame edge, cup into the back of the door */
    const s = d.left ? 1 : -1;
    const k = doors.indexOf(d);
    const edge = d.left ? (f.split && k === f.split ? xm + MULL / 2 : x0 + STILE) : (f.split && k === f.split - 1 ? xm - MULL / 2 : x1 - STILE);
    const span = (a, b) => [Math.min(edge + s * a, edge + s * b), Math.max(edge + s * a, edge + s * b)];
    for (let i = 0; i < f.hinges; i++) {
      const z = dz0 + 100 + ((dz1 - dz0 - 200) * i) / (f.hinges - 1);
      const [pa, pb] = span(-8, 4), [aa, ab] = span(0, 22);
      hinge.rbox(pa, yC, z - 26, pb, yC + 8, z + 26, 2.5, 1);
      hinge.rbox(aa, yFr + 2, z - 11, ab, yC + 5, z + 11, 3, 1);
      hinge.cyl([edge + s * 11, yFr - 3, z], [edge + s * 11, yFr + 5, z], 11, 11, seg(10), 1);
      if (level >= 2) for (const dzs of [-18, 18]) hinge.cyl([edge - s * 2, yC + 8, z + dzs], [edge - s * 2, yC + 10, z + dzs], 3.5, 3, seg(8));
    }
    pullX.push({ x: d.left ? d.b - sw / 2 : d.a + sw / 2, z: dz0 + 45 + pullHalf });
  }

  /* bar pulls: round bar on two posts with collars */
  const yBar = yF - PULL + 6;
  for (const p of pullX) {
    pull.cyl([p.x, yBar, p.z - pullHalf], [p.x, yBar, p.z + pullHalf], 6, 6, seg(14), 2);
    for (const t of [-(pullHalf - 16), pullHalf - 16]) {
      pull.cyl([p.x, yF, p.z + t], [p.x, yBar, p.z + t], 4.5, 4.5, seg(10));
      pull.cyl([p.x, yF, p.z + t], [p.x, yF - 3, p.z + t], 7.5, 7, seg(10));
    }
  }

  /* plan: the cabinet is above the cut plane, so the carcass is dashed; fronts, pulls and swings on top */
  plan.rect(x0, yFr, x1, yB, 'EQUIP-HIDDEN');
  plan.line(x0, yC, x1, yC, 'EQUIP-HIDDEN');
  for (const x of [ix0, ix1]) plan.line(x, yC, x, yBk, 'EQUIP-HIDDEN');
  plan.line(ix0, yBk, ix1, yBk, 'EQUIP-HIDDEN');
  for (const [a, b] of bays) plan.line(a, yShelf, b, yShelf, 'EQUIP-HIDDEN');
  if (f.partition) plan.rect(xm - SIDE / 2, yC, xm + SIDE / 2, yBk, 'EQUIP-HIDDEN');
  for (const d of doors) {
    plan.rect(d.a, yF, d.b, yFr, 'EQUIP-DETAIL');
    if (f.glass) plan.line(d.a + sw, yF + 12, d.b - sw, yF + 12, 'EQUIP-DETAIL');
    plan.swing(d.left ? d.a : d.b, yF, dw, FRONT_T, d.left ? 'left' : 'right');
  }
  for (const p of pullX) plan.rect(p.x - 6, yF - PULL, p.x + 6, yF, 'EQUIP-DETAIL');

  const description = `${f.shelves > 2 ? 'Tall wall' : 'Wall'} cabinet with ${count(f.doors, f.glass ? 'glass door' : 'door')}, bar pulls, a face frame and ${WORD[f.shelves]} adjustable shelves.`;
  return finish(v, { mesh, plan, description });
}
