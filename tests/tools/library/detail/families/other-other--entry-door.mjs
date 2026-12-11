/* SPDX-License-Identifier: Apache-2.0 */
/**
 * other-other--entry-door: a single six-panel entry door leaf with its hardware. Own code, own numbers (first principles).
 * The leaf fills the nominal size (no frame or threshold: the item's width and height are the door's). Swing side is -Y (as the live
 * plan), hinges on the left. Parts list: docs/library-objects/families/other-other--entry-door.md
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: a six-panel door leaf (stiles, rails and mullion, recessed panels with mouldings and raised fields on both faces), three butt hinges on the left, lever handles on both faces, a deadbolt with thumb turn and keyed cylinder, latch and bolt faceplates on the edge, a door viewer and a bottom sweep with a seal. Plan shows the leaf, hardware and swing.';
export const basic = null;
export const overCap = null;

const DOOR = '#a9503f', MOULD = '#b8604d', FIELD = '#b25947', METAL = '#c9ccd1', DARK = '#6d7278', SEAL = '#2b2d30';

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const cx = (v.x0 + v.x1) / 2, W = v.x1 - v.x0, X0 = v.x0, X1 = v.x1;
  const Z0 = v.z0, Z1 = Z0 + v.h - 6;                 // 3 mm clearance below and above the nominal height
  const T = 44.4, YC = -98, YF = YC - T / 2, YB = YC + T / 2;   // leaf faces; centred where the live body was
  const REACH = (v.d - T) / 2;                        // lever projection from each face: exactly the item's depth overall
  const web = 12;                                     // half thickness of the panel web
  const FACES = [[YF, -1], [YB, 1]];                  // [face y, outward direction]

  /* ---- leaf: stiles, rails, mullion ---- */
  const stile = Math.round(W * 0.127), mull = Math.round(W * 0.112);
  const zs = Z0 + 9;                                  // leaf bottom (the seal hangs below)
  const k = (Z1 - Z0) / 2026;
  const Z = (a) => Z0 + a * k;
  const rails = [[zs, Z(238)], [Z(838), Z(1040)], [Z(1646), Z(1756)], [Z(1908), Z1]];
  const rows = [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]], [rails[2][1], rails[3][0]]];
  const cols = [[X0 + stile, cx - mull / 2], [cx + mull / 2, X1 - stile]];
  const R = 1.6;
  const stiles = mesh.part('stiles', DOOR);
  stiles.rbox(X0, YF, zs, X0 + stile, YB, Z1, R, 1).rbox(X1 - stile, YF, zs, X1, YB, Z1, R, 1);
  const railP = mesh.part('rails', DOOR);
  for (const [a, b] of rails) railP.rbox(X0 + stile, YF, a, X1 - stile, YB, b, R, 1);
  const mu = mesh.part('mullion', DOOR);
  for (const [a, b] of rows) mu.rbox(cx - mull / 2, YF, a, cx + mull / 2, YB, b, R, 1);

  /* ---- six panels: web, moulding and raised field on both faces ---- */
  const webs = mesh.part('panel webs', DOOR), mould = mesh.part('panel mouldings', MOULD), field = mesh.part('raised fields', FIELD);
  for (const [x0, x1] of cols) for (const [z0, z1] of rows) {
    webs.box(x0 - 1, YC - web, z0 - 1, x1 + 1, YC + web, z1 + 1);
    const m = Math.min(22, (z1 - z0) * 0.15, (x1 - x0) * 0.1);          // moulding width
    for (const [face, d] of FACES) {
      const y = (depth) => face - d * depth;                            // depth below the face
      const base = YC + d * (web - 0.5);
      const prof = [[0.5, y(1.2)], [-m * 0.2, y(0.2)], [-m * 0.38, y(0.8)], [-m * 0.55, y(3.5)], [-m * 0.75, y(5)], [-m, base], [0.5, base]];
      mould.frame(prof, { x0, x1, z0, z1 });
      const gap = m + Math.min(16, (z1 - z0) * 0.08), bev = Math.min(24, (z1 - z0 - 2 * gap) * 0.25);
      const loop = (ins, yy) => rrect(x0 + gap + ins, z0 + gap + ins, x1 - gap - ins, z1 - gap - ins, 3, seg(2, 1)).map(([x, z]) => [x, yy, z]);
      field.loft([loop(0, base), loop(1, y(8.5)), loop(bev * 0.5, y(5)), loop(bev, y(2.6)), loop(bev + 2, y(2.2))]);
    }
  }

  /* ---- three butt hinges on the left, knuckles on the swing side ---- */
  const knuckle = mesh.part('hinge knuckles', METAL), leaf = mesh.part('hinge leaves', DARK);
  const HH = 102, hx = X0 + 4.2, hy = YF - 6.5;
  const hz = [Z0 + 280 * k, (Z0 + 280 * k + Z1 - 180) / 2, Z1 - 180];
  for (const z of hz) {
    const zb = z - HH / 2, n = 5, each = HH / n;
    for (let i = 0; i < n; i++) knuckle.cyl([hx, hy, zb + i * each + 0.5], [hx, hy, zb + (i + 1) * each - 0.5], 7, 7, seg(10, 6), 0.8, 1);
    knuckle.cyl([hx, hy, zb - 5], [hx, hy, zb + HH + 5], 3.8, 3.8, seg(8, 5), 2, 1);       // pin with button tips
    leaf.box(hx - 3, hy + 3, zb, hx + 3, YF + 1, zb + HH);                                   // leaf return to the edge
    leaf.rbox(X0 - 1.6, YF, zb, X0 + 0.4, YF + 34, zb + HH, 0.8, 1);                          // mortised leaf on the edge
    for (const dz of [14, HH / 2, HH - 14]) leaf.cyl([X0 - 2.4, YF + (dz === HH / 2 ? 26 : 18), zb + dz], [X0 - 1, YF + (dz === HH / 2 ? 26 : 18), zb + dz], 4, 4, seg(8, 5));
  }

  /* ---- lever set and deadbolt on the latch side ---- */
  const lx = X1 - 70, lz = Z0 + 945 * k, bz = lz + 142;
  const rose = mesh.part('lever roses', METAL), lever = mesh.part('levers', METAL), bolt = mesh.part('deadbolt trim', METAL), turn = mesh.part('thumb turn', DARK), key = mesh.part('keyed cylinder', DARK);
  for (const [face, d] of FACES) {
    const y = (out) => face + d * out;
    const disc = (p, x, z, r, a, b, f = 0, r1 = r, n = seg(20, 8)) => p.cyl([x, y(a), z], [x, y(b), z], r, r1, n, f);
    disc(rose, lx, lz, 33, -0.3, 10, 3);
    disc(rose, lx, lz, 15, 9, 15, 1.5, 15, seg(14, 8));
    disc(rose, lx, lz, 11, 14, REACH - 6, 0, 11, seg(12, 8));
    const ya = y(REACH - 12), yb = y(REACH);
    lever.rbox(lx - 112, Math.min(ya, yb), lz - 10, lx + 13, Math.max(ya, yb), lz + 10, 6, seg(3, 2));
    disc(bolt, lx, bz, 32, -0.3, 12, 3);
    if (d < 0) {                                       // swing side: thumb turn
      disc(turn, lx, bz, 13, 11, 15, 1, 13, seg(14, 8));
      turn.rbox(lx - 6, y(27), bz - 19, lx + 6, y(14), bz + 19, 4, 2);
    } else {                                           // outer face: key cylinder
      disc(key, lx, bz, 16, 11, 17, 1.5, 14, seg(18, 8));
      disc(key, lx, bz, 9, 16, 19, 0.8, 9, seg(12, 8));
      turn.box(lx - 1.2, y(18.5), bz - 6, lx + 1.2, y(19.6), bz + 6);                       // keyway
    }
    if (level >= 2) for (const dz of [-23, 23]) disc(turn, lx, bz + dz, 3, 11, 12.8, 0, 3, seg(8, 5));
  }

  /* ---- latch and bolt on the free edge ---- */
  const plates = mesh.part('edge faceplates', METAL), tongue = mesh.part('latch and bolt', DARK);
  for (const [z, h] of [[lz, 58], [bz, 58]]) {
    plates.rbox(X1 - 0.6, YC - 13, z - h / 2, X1 + 1.2, YC + 13, z + h / 2, 0.9, 1);
    for (const dz of [-h / 2 + 7, h / 2 - 7]) plates.cyl([X1 + 0.8, YC, z + dz], [X1 + 2, YC, z + dz], 4, 3.4, seg(8, 5));
  }
  tongue.extrude([[X1 + 0.5, YC - 8], [X1 + 2.9, YC - 1], [X1 + 2.9, YC + 8], [X1 + 0.5, YC + 8]], 'z', lz - 12, lz + 12);
  tongue.rbox(X1 + 0.5, YC - 8, bz - 13, X1 + 2.4, YC + 8, bz + 13, 0.8, 1);

  /* ---- door viewer in the mullion ---- */
  const viewer = mesh.part('door viewer', METAL), lens = mesh.part('viewer lens', SEAL);
  const vz = Z0 + 1500 * k;
  for (const [face, d] of FACES) {
    viewer.cyl([cx, face - d * 0.3, vz], [cx, face + d * 5, vz], 13, 11, seg(16, 8), 1.5);
    lens.cyl([cx, face + d * 4.5, vz], [cx, face + d * 6.5, vz], 6.5, 5.5, seg(12, 8), 0.8);
  }

  /* ---- bottom sweep and seal ---- */
  const sweepP = mesh.part('bottom sweep', METAL), seal = mesh.part('sweep seal', SEAL), screws = mesh.part('sweep screws', DARK);
  for (const [face, d] of FACES) {
    const a = face - d * 0.4, b = face + d * 4;
    sweepP.rbox(X0 + 10, Math.min(a, b), zs + 1, X1 - 3, Math.max(a, b), zs + 38, 2, seg(2, 1));
    for (let i = 0; i < 5; i++) { const x = X0 + 50 + ((W - 100) * i) / 4; screws.cyl([x, face + d * 3.6, zs + 22], [x, face + d * 5.2, zs + 22], 4, 3, seg(8, 5)); }
  }
  for (const y of [YC - 12, YC + 6]) seal.rbox(X0 + 4, y, Z0, X1 - 4, y + 6, zs + 1, 2, 1);

  /* ---- plan: leaf section, hardware, opening edges, swing ---- */
  plan.rect(X0, YF, X1, YB);
  for (const x of [X0 + stile, cx - mull / 2, cx + mull / 2, X1 - stile]) plan.line(x, YF, x, YB, 'EQUIP-DETAIL');
  for (const [x0, x1] of cols) for (const s of [-1, 1]) plan.line(x0, YC + s * web, x1, YC + s * web, 'EQUIP-DETAIL');
  for (const [face, d] of FACES) {
    plan.rect(lx - 33, Math.min(face, face + d * 10), lx + 33, Math.max(face, face + d * 10), 'EQUIP-DETAIL');
    plan.rrect(lx - 112, Math.min(face + d * (REACH - 12), face + d * REACH), lx + 13, Math.max(face + d * (REACH - 12), face + d * REACH), 5, 'EQUIP-DETAIL');
    for (const x of [lx - 11, lx + 11]) plan.line(x, face + d * 10, x, face + d * (REACH - 12), 'EQUIP-DETAIL');
  }
  plan.circle(hx, hy, 7, 'EQUIP-DETAIL');
  const half = v.w / 2;
  for (const x of [cx - half, cx + half]) plan.line(x, -v.d, x, 0, 'EQUIP-HIDDEN');       // opening edges (wall thickness)
  plan.swing(X0, YF, W, T, 'left');

  return finish(v, { mesh, plan, description: 'Single six-panel entry door leaf, hinged left, with three butt hinges, lever handles, deadbolt, door viewer and bottom sweep. Frame and threshold not included.' });
}
