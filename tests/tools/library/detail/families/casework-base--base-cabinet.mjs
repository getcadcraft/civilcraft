/* SPDX-License-Identifier: Apache-2.0 */
/** Generic base cabinet (face frame, drawer over door), all widths. Parts list: docs/library-objects/families/casework-base--base-cabinet.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const IN = 25.4;
const FRONT_T = 19, PULL = 40;                  // door and drawer front thickness; pull projection in front of them
const SIDE = 16, FRAME_T = 19, STILE = 30, RAIL = 34, MULL = 36;
const TOE_H = 114, TOE_SET = 76;                // toe kick height and setback behind the face frame
const GAP = 4;                                  // reveal around the fronts
const DRAWER_H = 155;

/** Door count from the width (the same counts the live descriptions give); sections are separated by a face frame mullion. */
function layout(w) {
  const inch = Math.round(w / IN);
  if (inch <= 21) return { sections: 1, per: 1 };
  if (inch <= 36) return { sections: 1, per: 2 };
  if (inch <= 48) return { sections: 2, per: 1 };
  if (inch <= 54) return { sections: 3, per: 1 };
  return { sections: 2, per: 2 };
}
const WORD = ['', 'one', 'two', 'three', 'four'];
const count = (n, one) => `${WORD[n]} ${one}${n > 1 ? 's' : ''}`;
function facts(w) {
  const L = layout(w), doors = L.sections * L.per;
  return { ...L, doors, drawers: L.sections };
}

export const basic = null;
export const overCap = null;
export const changelog = (v) => {
  const f = facts(v.w);
  return `Detailed model: face frame, ${count(f.doors, 'five-piece door')}, ${count(f.drawers, 'drawer front')} with open drawer box and slides, bar pulls, notched end panels, recessed toe kick, bottom, shelf on pins, `
    + `${f.sections > 1 ? 'partition, ' : ''}back panel with hanging rails, top stretchers, corner blocks and hinges; plan with door swings and hidden parts.`;
};

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1, W = x1 - x0, H = v.h;
  const f = facts(v.w);
  const yF = yB - v.d;                          // face of doors and drawer fronts
  const yFr = yF + FRONT_T;                     // face frame, front
  const yC = yFr + FRAME_T;                     // face frame, back = front edge of the carcass panels
  const yToe = yFr + TOE_SET;
  const yBk = yB - 22;                          // front face of the back panel
  const zT = z0 + H, zToe = z0 + TOE_H;
  const drawerZ0 = zT - 6 - DRAWER_H, doorZ1 = drawerZ0 - GAP, doorZ0 = zToe + GAP;
  const bounds = Array.from({ length: f.sections + 1 }, (_, i) => x0 + (W * i) / f.sections);

  const carcass = mesh.part('end panels and partitions', '#d6bd94');
  const deck = mesh.part('bottom and shelf', '#e3cfa8');
  const back = mesh.part('back panel', '#cdb289');
  const rails = mesh.part('hanging rails and stretchers', '#b99a6c');
  const toe = mesh.part('toe kick board', '#4a4a4c');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = mesh.part('door center panels', '#dedbd2');
  const dFront = mesh.part('drawer fronts', '#f2f0ea');
  const dBox = mesh.part('drawer boxes', '#d9b47c');
  const slide = mesh.part('drawer slides', '#8d949c');
  const hinge = mesh.part('hinges and shelf pins', '#6f767e');
  const pull = mesh.part('bar pulls', '#565b62');

  /* end panels, notched for the toe kick */
  const side = [[yB, z0], [yToe, z0], [yToe, zToe], [yC, zToe], [yC, zT], [yB, zT]];
  carcass.extrude(side, 'x', x0, x0 + SIDE).extrude(side, 'x', x1 - SIDE, x1);
  for (const x of bounds.slice(1, -1)) carcass.box(x - SIDE / 2, yC, zToe + SIDE, x + SIDE / 2, yBk, zT - SIDE);

  /* bottom, back, rails, toe board */
  const ix0 = x0 + SIDE, ix1 = x1 - SIDE;
  deck.box(ix0, yC, zToe, ix1, yBk, zToe + SIDE);
  back.box(ix0, yBk, zToe, ix1, yBk + 6, zT);
  for (const [a, b] of [[zT - 96, zT - 4], [zToe + 4, zToe + 80]]) rails.rbox(ix0, yBk + 6, a, ix1, yB, b, 2, 1);
  rails.rbox(ix0, yC, zT - SIDE, ix1, yC + 90, zT, 1.5, 1);
  rails.rbox(ix0, yBk - 90, zT - SIDE, ix1, yBk, zT, 1.5, 1);
  toe.rbox(ix0, yToe, z0, ix1, yToe + 12, zToe, 1.5, 1);
  /* corner blocks glued under the top, against each end panel */
  const g = Math.min(70, W * 0.22);
  for (const [x, s] of [[ix0, 1], [ix1, -1]]) {
    rails.extrude([[x, yC + 90], [x + s * g, yC + 90], [x, yC + 90 + g]], 'z', zT - SIDE - 14, zT - 1);
    rails.extrude([[x, yBk - 90], [x + s * g, yBk - 90], [x, yBk - 90 - g]], 'z', zT - SIDE - 14, zT - 1);
  }

  /* face frame: end stiles, mullions, three rails per section */
  frameP.rbox(x0, yFr, zToe, x0 + STILE, yC, zT, 1.5, 1).rbox(x1 - STILE, yFr, zToe, x1, yC, zT, 1.5, 1);
  for (const x of bounds.slice(1, -1)) frameP.rbox(x - MULL / 2, yFr, zToe, x + MULL / 2, yC, zT, 1.5, 1);

  const yShelf = yC + (yBk - yC) * 0.42, zShelf = zToe + (drawerZ0 - zToe) * 0.52;
  const pulls = [], swings = [], drawerPlan = [];
  for (let s = 0; s < f.sections; s++) {
    const a = bounds[s], b = bounds[s + 1];
    const first = s === 0, last = s === f.sections - 1;
    const oa = a + (first ? STILE : MULL / 2), ob = b - (last ? STILE : MULL / 2);     // frame opening
    const fa = a + (first ? GAP : GAP / 2), fb = b - (last ? GAP : GAP / 2);           // front extent
    for (const [za, zb] of [[zT - RAIL, zT], [drawerZ0 - RAIL / 2 - 2, drawerZ0 + RAIL / 2 - 2], [zToe, zToe + RAIL]]) frameP.box(oa, yFr, za, ob, yC, zb);

    /* shelf and its four pins */
    const sa = a + (first ? SIDE : SIDE / 2), sb = b - (last ? SIDE : SIDE / 2);
    deck.rbox(sa + 2, yShelf, zShelf, sb - 2, yBk - 1, zShelf + SIDE, 1.5, 1);
    for (const [x, d] of [[sa, 1], [sb, -1]]) for (const y of [yShelf + 30, yBk - 35]) hinge.cyl([x, y, zShelf - 4], [x + d * 9, y, zShelf - 4], 4, 4, seg(8));

    /* drawer front, box and slides */
    dFront.rbox(fa, yF, drawerZ0, fb, yFr, zT - 6, 3, seg(2, 1));
    const ba = oa + 4, bb = ob - 4, bz0 = drawerZ0 + 20, bz1 = zT - RAIL - 6, by1 = yFr + Math.min(480, yBk - yFr - 40), T = 12;
    dBox.rbox(ba, yFr, bz0, ba + T, by1, bz1, 2, 1).rbox(bb - T, yFr, bz0, bb, by1, bz1, 2, 1);
    dBox.rbox(ba + T, by1 - T, bz0, bb - T, by1, bz1 - 8, 2, 1).box(ba + T, yFr, bz0, bb - T, yFr + T, bz1);
    dBox.box(ba + T, yFr + T, bz0 + 8, bb - T, by1 - T, bz0 + 14);
    for (const [from, to] of [[sa, ba], [bb, sb]]) {
      slide.box(from, yC, bz0 + 12, to, by1, bz0 + 42);
      if (level >= 2) slide.box(from, yC, bz0 + 22, to + (from === sa ? 2 : -2), by1 - 20, bz0 + 32);
    }
    drawerPlan.push([ba, by1, bb]);
    const cx = (fa + fb) / 2, cz = (drawerZ0 + zT - 6) / 2, half = Math.min(80, (fb - fa) * 0.28);
    pulls.push({ dir: 'x', x: cx, z: cz, half });

    /* doors */
    const dw = (fb - fa - GAP * (f.per - 1)) / f.per;
    for (let k = 0; k < f.per; k++) {
      const da = fa + k * (dw + GAP), db = da + dw;
      const hingeLeft = f.per === 2 ? k === 0 : f.sections === 1 || !last;
      const sw = Math.max(40, Math.min(58, dw * 0.2));
      doorF.frame([[0, yFr], [0, yF + 5], [3, yF + 3], [5, yF], [sw - 2.5, yF], [sw, yF + 2.5], [sw, yFr]], { x0: da + sw, x1: db - sw, z0: doorZ0 + sw, z1: doorZ1 - sw });
      doorP.rbox(da + sw - 4, yF + 8, doorZ0 + sw - 4, db - sw + 4, yFr - 3, doorZ1 - sw + 4, 1.5, 1);
      pulls.push({ dir: 'z', x: hingeLeft ? db - sw / 2 : da + sw / 2, z: doorZ1 - 50 - 80, half: 80 });
      swings.push({ x: hingeLeft ? da : db, w: dw, side: hingeLeft ? 'left' : 'right' });
      /* concealed hinges: arm on the frame edge, cup in the back of the door */
      const edge = hingeLeft ? oa : ob, d = hingeLeft ? 1 : -1;                    // the frame edge on the hinge side
      for (const z of [doorZ0 + 90, doorZ1 - 90]) {
        hinge.rbox(Math.min(edge - d * 6, edge + d * 14), yC, z - 24, Math.max(edge - d * 6, edge + d * 14), yC + 12, z + 24, 3, 1);
        hinge.cyl([edge + d * 12, yFr - 1, z], [edge + d * 12, yC + 4, z], 11, 11, seg(8));
      }
    }
  }

  /* bar pulls: two posts and a round bar */
  const yBar = yF - PULL + 6;
  for (const p of pulls) {
    const at = (t, y) => (p.dir === 'x' ? [p.x + t, y, p.z] : [p.x, y, p.z + t]);
    pull.cyl(at(-p.half, yBar), at(p.half, yBar), 6, 6, seg(12), 2);
    for (const t of [-(p.half - 14), p.half - 14]) {
      pull.cyl(at(t, yF), at(t, yBar), 4.5, 4.5, seg(10));
      pull.cyl(at(t, yF), at(t, yF - 3), 7.5, 7, seg(10));
    }
  }

  /* plan: body, face frame, fronts, pulls, swings; hidden carcass, shelf, drawers and toe line */
  plan.rect(x0, yFr, x1, yB);
  plan.line(x0, yC, x1, yC, 'EQUIP-DETAIL');
  for (let s = 0; s < f.sections; s++) {
    const fa = bounds[s] + (s === 0 ? GAP : GAP / 2), fb = bounds[s + 1] - (s === f.sections - 1 ? GAP : GAP / 2);
    plan.rect(fa, yF, fb, yFr, 'EQUIP-DETAIL');
    plan.line(bounds[s] + SIDE, yShelf, bounds[s + 1] - SIDE, yShelf, 'EQUIP-HIDDEN');
  }
  for (const x of [x0 + SIDE, x1 - SIDE]) plan.line(x, yC, x, yBk, 'EQUIP-HIDDEN');
  for (const x of bounds.slice(1, -1)) plan.rect(x - SIDE / 2, yC, x + SIDE / 2, yBk, 'EQUIP-HIDDEN');
  plan.line(x0 + SIDE, yBk, x1 - SIDE, yBk, 'EQUIP-HIDDEN');
  plan.line(x0, yToe, x1, yToe, 'EQUIP-HIDDEN');
  for (const [a, y, b] of drawerPlan) plan.poly([[a, yC], [a, y], [b, y], [b, yC]], 'EQUIP-HIDDEN', false);
  for (const p of pulls) if (p.dir === 'x') {
    plan.rect(p.x - p.half, yF - PULL, p.x + p.half, yF - PULL + 12, 'EQUIP-DETAIL');
    for (const t of [-(p.half - 14), p.half - 14]) plan.line(p.x + t, yF - PULL + 12, p.x + t, yF, 'EQUIP-DETAIL');
  }
  for (const s of swings) plan.swing(s.x, yF, s.w, FRONT_T, s.side);

  const description = `${f.doors === 1 && Math.round(v.w / IN) <= 9 ? 'Narrow base' : 'Base'} cabinet with ${count(f.doors, 'door')} under ${count(f.drawers, 'drawer')}, bar pulls, a shelf and a recessed toe kick. No countertop.`;
  return finish(v, { mesh, plan, description });
}
