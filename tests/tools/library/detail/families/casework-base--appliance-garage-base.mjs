/* SPDX-License-Identifier: Apache-2.0 */
/** Generic base cabinet with a roll-up (tambour) door for a small appliance. Parts list: docs/library-objects/families/casework-base--appliance-garage-base.md */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const PROUD = 32;                               // pull face in front of the face frame
const SIDE = 16, FRAME_T = 19, STILE = 38, TOP_RAIL = 72, BOT_RAIL = 38;
const TOE_H = 114, TOE_SET = 76;
const BEND = 60, SLAT = 25, SLAT_T = 9, LEAD = 46;

export const basic = null;
export const overCap = null;
export const changelog = () => 'Detailed model: face frame, slatted roll-up door with canvas backing, leading rail and bar pull, curved side tracks, '
  + 'pull-out appliance tray on slides, cord grommet, notched end panels, recessed toe kick, bottom, back panel, hanging rails and top stretchers; plan with hidden parts and the tray pulled out.';

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, z0 } = v, yB = v.y1, W = x1 - x0, zT = z0 + v.h;
  const yF = yB - v.d, yFr = yF + PROUD, yC = yFr + FRAME_T, yToe = yFr + TOE_SET, yBk = yB - 22;
  const zToe = z0 + TOE_H, ix0 = x0 + SIDE, ix1 = x1 - SIDE;

  const carcass = mesh.part('end panels', '#d6bd94');
  const deck = mesh.part('bottom deck', '#e3cfa8');
  const back = mesh.part('back panel', '#cdb289');
  const rails = mesh.part('hanging rails and stretchers', '#b99a6c');
  const toe = mesh.part('toe kick board', '#4a4a4c');
  const frameP = mesh.part('face frame', '#c9c4b8');
  const track = mesh.part('door tracks', '#7d848c');
  const cloth = mesh.part('door canvas backing', '#8a7a62');
  const slats = mesh.part('door slats', '#eeece6');
  const lead = mesh.part('door leading rail', '#dedbd2');
  const pull = mesh.part('bar pull', '#565b62');
  const tray = mesh.part('pull-out appliance tray', '#d9b47c');
  const slide = mesh.part('tray slides', '#a7adb4');
  const grom = mesh.part('cord grommet', '#2f3033');

  /* carcass */
  const side = [[yB, z0], [yToe, z0], [yToe, zToe], [yC, zToe], [yC, zT], [yB, zT]];
  carcass.extrude(side, 'x', x0, ix0).extrude(side, 'x', ix1, x1);
  deck.box(ix0, yC, zToe, ix1, yBk, zToe + SIDE);
  back.box(ix0, yBk, zToe, ix1, yBk + 6, zT);
  for (const [a, b] of [[zT - 96, zT - 4], [zToe + 4, zToe + 80]]) rails.rbox(ix0, yBk + 6, a, ix1, yB, b, 2, 1);
  rails.rbox(ix0, yC + 22, zT - SIDE, ix1, yC + 60, zT, 1.5, 1);
  rails.rbox(ix0, yBk - 90, zT - SIDE, ix1, yBk, zT, 1.5, 1);
  toe.rbox(ix0, yToe, z0, ix1, yToe + 12, zToe, 1.5, 1);

  /* face frame */
  frameP.rbox(x0, yFr, zToe, x0 + STILE, yC, zT, 2, 1).rbox(x1 - STILE, yFr, zToe, x1, yC, zT, 2, 1);
  frameP.rbox(x0 + STILE, yFr, zT - TOP_RAIL, x1 - STILE, yC, zT, 2, 1);
  frameP.rbox(x0 + STILE, yFr, zToe, x1 - STILE, yC, zToe + BOT_RAIL, 2, 1);

  /* the curtain path: up behind the frame, a bend, then back under the top. at(s) -> point and direction in (y, z) */
  const yD = yC + 8, zRun = zT - 30, zBend = zRun - BEND, zStart = zToe + BOT_RAIL;
  const up = zBend - zStart, arc = (BEND * Math.PI) / 2, yEnd = yB - 70;
  const at = (s) => {
    if (s <= up) return { y: yD, z: zStart + s, ty: 0, tz: 1 };
    if (s <= up + arc) { const a = (s - up) / BEND; return { y: yD + BEND * (1 - Math.cos(a)), z: zBend + BEND * Math.sin(a), ty: Math.sin(a), tz: Math.cos(a) }; }
    return { y: yD + BEND + (s - up - arc), z: zRun, ty: 1, tz: 0 };
  };
  /* tracks: a web on each end panel and two lips that hold the slat ends */
  const n = seg(8);
  const stations = [0, ...Array.from({ length: n + 1 }, (_, i) => up + (arc * i) / n), up + arc + (yEnd - yD - BEND)];
  const band = (a, b) => {                                          // offsets along the normal (+ = toward the inside of the bend)
    const line = (o) => stations.map((s) => { const p = at(s); return [p.y + p.tz * o, p.z - p.ty * o]; });
    return [...line(a), ...line(b).reverse()];
  };
  for (const [wall, d] of [[ix0, 1], [ix1, -1]]) {
    const span = (a, b) => [Math.min(wall + d * a, wall + d * b), Math.max(wall + d * a, wall + d * b)];
    track.extrude(band(-7.5, 7.5), 'x', ...span(0, 2.5));
    track.extrude(band(-7.5, -5), 'x', ...span(2.5, 13));
    track.extrude(band(5, 7.5), 'x', ...span(2.5, 13));
  }

  /* slats: rounded face outward, from the leading rail up to a little past the opening and round the bend */
  const sx0 = ix0 + 3, sx1 = ix1 - 3;
  const length = zT - TOP_RAIL - zStart + 3 * SLAT;
  const count = Math.round((length - LEAD) / SLAT), pitch = (length - LEAD) / count;
  const curve = seg(5, 3);
  for (let i = 0; i < count; i++) {
    const p = at(LEAD + pitch * (i + 0.5)), half = pitch / 2 - 0.6;
    /* local (t along the curtain, o outward from the cabinet center of the bend) */
    const prof = [[-half, 1.5], [-half, -1.5]];
    for (let k = 1; k < curve; k++) { const u = -1 + (2 * k) / curve; prof.push([u * half, -1.5 - (SLAT_T - 5) * Math.sqrt(1 - u * u * 0.9)]); }
    prof.push([half, -1.5], [half, 1.5]);
    slats.extrude(prof.map(([t, o]) => [p.y + p.ty * t + p.tz * o, p.z + p.tz * t - p.ty * o]), 'x', sx0, sx1);
  }
  const back0 = [LEAD - 4, ...stations.filter((s) => s > LEAD && s < length), length];
  const cl = (o) => back0.map((s) => { const p = at(s); return [p.y + p.tz * o, p.z - p.ty * o]; });
  cloth.extrude([...cl(1), ...cl(3).reverse()], 'x', sx0 + 6, sx1 - 6);

  /* leading rail and bar pull */
  lead.rbox(sx0, yD - 8, zStart, sx1, yD + 4, zStart + LEAD, 3, seg(2, 1));
  const cx = (x0 + x1) / 2, cz = zStart + LEAD / 2, half = Math.min(130, W * 0.17);
  const yBar = yF + 6;
  pull.cyl([cx - half, yBar, cz], [cx + half, yBar, cz], 6, 6, seg(12), 2);
  for (const t of [-(half - 16), half - 16]) {
    pull.cyl([cx + t, yD - 8, cz], [cx + t, yBar, cz], 4.5, 4.5, seg(10));
    pull.cyl([cx + t, yD - 8, cz], [cx + t, yD - 11, cz], 8, 7.5, seg(10));
  }

  /* pull-out tray on two slides */
  const zTray = zToe + 220, tx0 = ix0 + 28, tx1 = ix1 - 28, ty0 = yC + 22, ty1 = yBk - 20, T = 14;
  tray.box(tx0 + T, ty0 + T, zTray, tx1 - T, ty1 - T, zTray + 14);
  tray.rbox(tx0, ty0, zTray - 6, tx0 + T, ty1, zTray + 48, 3, 1).rbox(tx1 - T, ty0, zTray - 6, tx1, ty1, zTray + 48, 3, 1);
  tray.rbox(tx0 + T, ty0, zTray - 6, tx1 - T, ty0 + T, zTray + 30, 3, 1).rbox(tx0 + T, ty1 - T, zTray - 6, tx1 - T, ty1, zTray + 48, 3, 1);
  for (const [wall, edge, d] of [[ix0, tx0, 1], [ix1, tx1, -1]]) {
    const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
    const fixed = span(wall, wall + d * 15), moving = span(wall + d * 15, edge);
    slide.rbox(fixed[0], ty0 - 4, zTray, fixed[1], yBk, zTray + 36, 2, 1);
    slide.rbox(moving[0], ty0, zTray + 8, moving[1], ty1, zTray + 28, 1.5, 1);
    if (level >= 2) for (const y of [ty0 + 30, ty1 - 30]) slide.cyl([wall + d * 15, y, zTray + 4], [wall + d * 18, y, zTray + 4], 4, 4, seg(8));
  }

  /* cord grommet: a ring and its slotted cap on the back panel */
  const gx = x1 - W * 0.24, gz = zTray + 180;
  grom.cyl([gx, yBk, gz], [gx, yBk - 5, gz], 32, 30, seg(20), 1.5);
  grom.cyl([gx, yBk - 5, gz], [gx, yBk - 7, gz], 22, 21, seg(16));
  grom.box(gx - 8, yBk - 9, gz - 22, gx + 8, yBk - 6.5, gz - 8);

  /* plan */
  plan.rect(x0, yFr, x1, yB);
  plan.line(x0, yC, x0 + STILE, yC, 'EQUIP-DETAIL').line(x1 - STILE, yC, x1, yC, 'EQUIP-DETAIL');
  for (const x of [x0 + STILE, x1 - STILE]) plan.line(x, yFr, x, yC, 'EQUIP-DETAIL');
  plan.rect(sx0, yD - 8, sx1, yD + 4, 'EQUIP-DETAIL');                       // roll-up door
  plan.rect(cx - half, yF, cx + half, yF + 12, 'EQUIP-DETAIL');
  for (const t of [-(half - 16), half - 16]) plan.line(cx + t, yF + 12, cx + t, yFr, 'EQUIP-DETAIL');
  for (const x of [ix0, ix1]) plan.line(x, yC, x, yBk, 'EQUIP-HIDDEN');
  plan.line(ix0, yBk, ix1, yBk, 'EQUIP-HIDDEN');
  plan.line(ix0, yEnd, ix1, yEnd, 'EQUIP-HIDDEN');                           // end of the stowed-door track
  plan.line(x0, yToe, x1, yToe, 'EQUIP-HIDDEN');
  plan.rect(tx0, ty0, tx1, ty1, 'EQUIP-HIDDEN');
  const out = (ty1 - ty0) * 0.8;
  plan.poly([[tx0, yF], [tx0, ty0 - out], [tx1, ty0 - out], [tx1, yF]], 'EQUIP-SWING', false);   // tray pulled out
  plan.circle(gx, yBk - 22, 22, 'EQUIP-HIDDEN');

  const description = 'Base cabinet with a slatted roll-up door, a pull-out tray for a small appliance, a cord grommet and a recessed toe kick. No countertop.';
  return finish(v, { mesh, plan, description });
}
