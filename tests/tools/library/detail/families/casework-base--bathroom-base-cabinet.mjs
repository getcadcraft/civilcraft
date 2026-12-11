/* SPDX-License-Identifier: Apache-2.0 */
/** Generic bathroom (vanity) base cabinet, no top. Parts list: docs/library-objects/families/casework-base--bathroom-base-cabinet.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const FRONT_T = 19, PULL = 40;                   // door thickness; pull projection in front of the doors
const SIDE = 16, FRAME_T = 19, STILE = 38, RAIL = 38, MULL = 50;
const TOE_H = 102, TOE_SET = 76, GAP = 3, DRAWER_H = 140;

/* The layout each live description states: 24 in two doors; 36 in two doors and a drawer; 48 in four doors. */
function facts(w) {
  const inch = Math.round(w / 25.4);
  return { sections: inch >= 42 ? 2 : 1, drawer: inch >= 30 && inch < 42 };
}
const doorsText = (f) => (f.sections === 2 ? 'four five-piece doors in two pairs' : 'a pair of five-piece doors');

export const basic = null;
export const overCap = null;
export const changelog = (v) => {
  const f = facts(v.w);
  return `Detailed model: face frame, ${doorsText(f)}, ${f.drawer ? 'drawer with a U-shaped box around the plumbing and side slides, ' : ''}bar pulls, concealed hinges, notched end panels, `
    + `recessed toe kick, bottom, ${f.sections > 1 ? 'center partition, ' : ''}open back with hanging rails, top stretchers and corner blocks; plan with door swings and hidden parts. No countertop.`;
};

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1, W = x1 - x0, H = v.h;
  const f = facts(v.w);
  const yF = yB - v.d, yFr = yF + FRONT_T, yC = yFr + FRAME_T, yToe = yFr + TOE_SET, yBk = yB - 19;
  const zT = z0 + H, zToe = z0 + TOE_H;
  const drawerZ0 = zT - 6 - DRAWER_H;
  const doorZ0 = zToe + 4, doorZ1 = f.drawer ? drawerZ0 - GAP : zT - 6;
  const bounds = Array.from({ length: f.sections + 1 }, (_, i) => x0 + (W * i) / f.sections);
  const ix0 = x0 + SIDE, ix1 = x1 - SIDE;

  const carcass = mesh.part('end panels and partition', '#d6bd94');
  const deck = mesh.part('bottom panel', '#e3cfa8');
  const rails = mesh.part('hanging rails, stretchers, corner blocks', '#b99a6c');
  const toe = mesh.part('toe kick board', '#4a4a4c');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const doorF = mesh.part('door stiles and rails', '#eeece6');
  const doorP = mesh.part('door center panels', '#dedbd2');
  const hinge = mesh.part('concealed hinges', '#8d949c');
  const screw = mesh.part('rail screws', '#6f767e');
  const pull = mesh.part('bar pulls', '#565b62');

  /* end panels notched for the toe kick, partition, bottom, toe board */
  const side = [[yB, z0], [yToe, z0], [yToe, zToe], [yC, zToe], [yC, zT], [yB, zT]];
  carcass.extrude(side, 'x', x0, ix0).extrude(side, 'x', ix1, x1);
  for (const x of bounds.slice(1, -1)) carcass.box(x - SIDE / 2, yC, zToe + SIDE, x + SIDE / 2, yBk, zT - SIDE);
  deck.rbox(ix0, yC, zToe, ix1, yB, zToe + SIDE, 1, 1);
  toe.rbox(ix0, yToe, z0, ix1, yToe + 12, zToe, 1.5, 1);

  /* open back: two hanging rails with screws; two top stretchers and corner blocks */
  for (const [a, b] of [[zT - 100, zT], [zToe + SIDE, zToe + SIDE + 90]]) {
    rails.rbox(ix0, yBk, a, ix1, yB, b, 2, 1);
    for (const x of [ix0 + 30, ...bounds.slice(1, -1), ix1 - 30]) screw.cyl([x, yBk - 3, (a + b) / 2], [x, yBk, (a + b) / 2], 4.5, 6, seg(10), 1);
  }
  rails.rbox(ix0, yC, zT - SIDE, ix1, yC + 80, zT, 1.5, 1);
  rails.rbox(ix0, yBk - 80, zT - SIDE, ix1, yBk, zT, 1.5, 1);
  const g = Math.min(70, W * 0.12);
  for (const [x, s] of [[ix0, 1], [ix1, -1]]) {
    rails.extrude([[x, yC + 80], [x + s * g, yC + 80], [x, yC + 80 + g]], 'z', zT - 30, zT - 1);
    rails.extrude([[x, yBk - 80], [x + s * g, yBk - 80], [x, yBk - 80 - g]], 'z', zT - 30, zT - 1);
  }

  /* face frame */
  frameP.rbox(x0, yFr, zToe, x0 + STILE, yC, zT, 1.5, 1).rbox(x1 - STILE, yFr, zToe, x1, yC, zT, 1.5, 1);
  for (const x of bounds.slice(1, -1)) frameP.rbox(x - MULL / 2, yFr, zToe + RAIL, x + MULL / 2, yC, zT - RAIL, 1.5, 1);
  const railsZ = [[zT - RAIL, zT], [zToe, zToe + RAIL]];
  if (f.drawer) railsZ.push([drawerZ0 - RAIL / 2, drawerZ0 + RAIL / 2]);
  for (const [za, zb] of railsZ) frameP.rbox(x0 + STILE, yFr, za, x1 - STILE, yC, zb, 1, 1);

  const pulls = [], swings = [];
  for (let s = 0; s < f.sections; s++) {
    const a = bounds[s], b = bounds[s + 1], first = s === 0, last = s === f.sections - 1;
    const oa = a + (first ? STILE : MULL / 2), ob = b - (last ? STILE : MULL / 2);
    const fa = a + (first ? GAP : GAP / 2), fb = b - (last ? GAP : GAP / 2);
    const dw = (fb - fa - GAP) / 2;
    for (let k = 0; k < 2; k++) {
      const da = fa + k * (dw + GAP), db = da + dw, left = k === 0;
      const sw = Math.max(40, Math.min(58, dw * 0.2));
      doorF.frame([[0, yFr], [0, yF + 5], [1.5, yF + 1.5], [5, yF], [sw - 4, yF], [sw - 1.5, yF + 1.5], [sw, yF + 5], [sw, yFr]], { x0: da + sw, x1: db - sw, z0: doorZ0 + sw, z1: doorZ1 - sw });
      doorP.rbox(da + sw - 4, yF + 8, doorZ0 + sw - 4, db - sw + 4, yFr - 3, doorZ1 - sw + 4, 1.5, 1);
      pulls.push({ dir: 'z', x: left ? db - sw / 2 : da + sw / 2, z: doorZ1 - 50 - 64, half: 64 });
      swings.push({ x: left ? da : db, w: dw, side: left ? 'left' : 'right' });
      const edge = left ? oa : ob, d = left ? 1 : -1;
      const span = (p, q) => [Math.min(edge + d * p, edge + d * q), Math.max(edge + d * p, edge + d * q)];
      for (const z of [doorZ0 + 90, doorZ1 - 90]) {
        const [pa, pb] = span(0, 8), [aa, ab] = span(6, 34), [ca, cb] = span(10, 44);
        hinge.rbox(pa, yC - 6, z - 28, pb, yC + 36, z + 28, 2.5, 1);          // mounting plate on the frame edge
        hinge.rbox(aa, yFr + 5, z - 11, ab, yC + 22, z + 11, 3, seg(2, 1));   // arm
        hinge.rbox(ca, yFr, z - 24, cb, yFr + 5, z + 24, 2, 1);               // cup flange on the back of the door
        hinge.cyl([edge + d * 27, yFr + 4, z], [edge + d * 27, yFr + 13, z], 17, 17, seg(12), 2);
      }
    }
  }

  /* drawer: full-width front over a box notched at the back around the basin trap and supply pipes */
  let U = null;
  if (f.drawer) {
    const front = mesh.part('drawer front', '#f2f0ea');
    const dBox = mesh.part('U-shaped drawer box', '#d9b47c');
    const slide = mesh.part('drawer slides', '#767d85');
    const fa = x0 + GAP, fb = x1 - GAP, cx = (fa + fb) / 2;
    front.rbox(fa, yF, drawerZ0, fb, yFr, zT - 6, 3, seg(3, 1));
    const ba = x0 + STILE + 6, bb = x1 - STILE - 6, bz0 = drawerZ0 + 24, bz1 = zT - RAIL - 6;
    const by1 = yBk - 40, T = 12, nw = Math.min(300, W * 0.34) / 2, ny = yC + 120;
    U = [[ba, yFr], [bb, yFr], [bb, by1], [cx + nw, by1], [cx + nw, ny], [cx - nw, ny], [cx - nw, by1], [ba, by1]];
    dBox.rbox(ba, yFr, bz0, ba + T, by1, bz1, 2, 1).rbox(bb - T, yFr, bz0, bb, by1, bz1, 2, 1);
    dBox.rbox(ba + T, yFr, bz0, bb - T, yFr + T, bz1, 1.5, 1);
    for (const [p, q] of [[ba + T, cx - nw], [cx + nw, bb - T]]) dBox.rbox(p, by1 - T, bz0, q, by1, bz1 - 6, 2, 1);
    for (const [p, q] of [[cx - nw - T, cx - nw], [cx + nw, cx + nw + T]]) dBox.rbox(p, ny, bz0, q, by1 - T, bz1 - 6, 2, 1);
    dBox.rbox(cx - nw - T, ny - T, bz0, cx + nw + T, ny, bz1 - 6, 2, 1);
    dBox.extrude([[ba + T, yFr + T], [bb - T, yFr + T], [bb - T, by1 - T], [cx + nw + T, by1 - T], [cx + nw + T, ny - T], [cx - nw - T, ny - T], [cx - nw - T, by1 - T], [ba + T, by1 - T]], 'z', bz0 + 6, bz0 + 12);
    for (const [wall, box, d] of [[ix0, ba, 1], [ix1, bb, -1]]) {   // spacer on the end panel, then the slide against the box
      const mid = box - d * 13, span = (p, q) => [Math.min(p, q), Math.max(p, q)];
      const [sa, sb] = span(wall, mid), [ra, rb] = span(mid, box);
      rails.box(sa, yC, bz0 + 14, sb, by1, bz0 + 54);
      slide.rbox(ra, yC, bz0 + 18, rb, by1, bz0 + 50, 2, 1);
    }
    pulls.push({ dir: 'x', x: cx, z: (drawerZ0 + zT - 6) / 2, half: 96 });
  }

  /* bar pulls: round bar, two posts with rosettes */
  const yBar = yF - PULL + 6;
  for (const p of pulls) {
    const at = (t, y) => (p.dir === 'x' ? [p.x + t, y, p.z] : [p.x, y, p.z + t]);
    pull.cyl(at(-p.half, yBar), at(p.half, yBar), 6, 6, seg(12), 2);
    for (const t of [-(p.half - 16), p.half - 16]) {
      pull.cyl(at(t, yF), at(t, yBar), 4.5, 4.5, seg(10));
      pull.cyl(at(t, yF), at(t, yF - 3), 7.5, 7, seg(10));
    }
  }

  /* plan */
  plan.rect(x0, yFr, x1, yB);
  plan.line(x0, yC, x1, yC, 'EQUIP-DETAIL');
  for (const s of swings) {
    const a = s.side === 'left' ? s.x : s.x - s.w;
    plan.rect(a, yF, a + s.w, yFr, 'EQUIP-DETAIL');
    plan.swing(s.x, yF, s.w, FRONT_T, s.side);
  }
  for (const x of [ix0, ix1]) plan.line(x, yC, x, yBk, 'EQUIP-HIDDEN');
  for (const x of bounds.slice(1, -1)) plan.rect(x - SIDE / 2, yC, x + SIDE / 2, yBk, 'EQUIP-HIDDEN');
  plan.line(ix0, yBk, ix1, yBk, 'EQUIP-HIDDEN');
  plan.line(x0, yToe, x1, yToe, 'EQUIP-HIDDEN');
  if (U) plan.poly(U, 'EQUIP-HIDDEN');
  for (const p of pulls) {                       // seen from above: a horizontal bar, or the end of a vertical one
    const half = p.dir === 'x' ? p.half : 6;
    plan.rect(p.x - half, yF - PULL, p.x + half, yF - PULL + 12, 'EQUIP-DETAIL');
    for (const t of p.dir === 'x' ? [-(p.half - 16), p.half - 16] : [0]) plan.line(p.x + t, yF - PULL + 12, p.x + t, yF, 'EQUIP-DETAIL');
  }

  const description = `Vanity base cabinet with ${f.sections === 2 ? 'four doors' : f.drawer ? 'two doors and a drawer' : 'two doors'}, bar pulls, an open back for plumbing and a recessed toe kick. No countertop or basin.`;
  return finish(v, { mesh, plan, description });
}
