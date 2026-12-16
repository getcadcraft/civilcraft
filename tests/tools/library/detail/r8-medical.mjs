/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, block medical (medical/*): 123 more equipment variants: ward furniture, surgical accessories, imaging-room items, laboratory storage and tools, sterile processing and waste. Plain equipment shapes, no clinical claims. */
import { fam, cab, tbl, pull, T, GAP } from './r4-kit.mjs';

const IN = 25.4;
const PC = 'medical/patientcare', SU = 'medical/surgical', IM = 'medical/imaging', LB = 'medical/laboratory', SP = 'medical/support';

// ---- shared pieces ------------------------------------------------------------------------------------------------------------------
function quad(a, p, q, r, s) { a.t.push([p, q, r], [p, r, s]); }
function hexa(a, b, t) { quad(a, b[0], b[3], b[2], b[1]); quad(a, t[0], t[1], t[2], t[3]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a, b[i], b[j], t[j], t[i]); } }
/** A slab tilted along y: bottom at (y0, za) rising to (y1, zb), thickness t, spanning x0..x1. */
function slabY(a, x0, x1, y0, za, y1, zb, t) { hexa(a, [[x0, y0, za], [x1, y0, za], [x1, y1, zb], [x0, y1, zb]], [[x0, y0, za + t], [x1, y0, za + t], [x1, y1, zb + t], [x0, y1, zb + t]]); }
function wheel(a, x, y, r, w = 22) { a.xcyl(x - w / 2, x + w / 2, y, a.Z0 + r, r, 14); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-HIDDEN'); }
function casters4(a, inx, iny, h = 130) { for (const x of [a.X0 + inx, a.X1 - inx]) for (const y of [a.YF + iny, a.YB - iny]) { a.caster(x, y, h); a.circ(x, y, 24, 'EQUIP-HIDDEN'); } }
function star(a, cx, cy, z, rad, n = 5, th = 22, ch = 0) { for (let i = 0; i < n; i++) { const g = (i / n) * Math.PI * 2 + Math.PI / 2; const x = cx + Math.cos(g) * rad, y = cy + Math.sin(g) * rad; a.box(Math.min(cx, x) - th / 2, Math.min(cy, y) - th / 2, z, Math.max(cx, x) + th / 2, Math.max(cy, y) + th / 2, z + 34); a.line(cx, cy, x, y, 'EQUIP-DETAIL'); if (ch) { a.caster(x, y, ch); a.circ(x, y, 24, 'EQUIP-HIDDEN'); } } }
function screenBox(a, x0, z0, x1, z1, y, t = 30) { a.box(x0, y - t, z0, x1, y, z1); a.box(x0 + 14, y - t - 5, z0 + 14, x1 - 14, y - t, z1 - 14); a.rect(x0, y - t, x1, y, 'EQUIP-DETAIL'); }
function handle(a, x0, x1, y, z, r = 14) { a.xcyl(x0, x1, y, z, r, 8); }
function trayBox(a, x0, y0, x1, y1, z0, z1, t = 8) { a.box(x0, y0, z0, x1, y1, z0 + t); a.box(x0, y0, z0, x0 + t, y1, z1); a.box(x1 - t, y0, z0, x1, y1, z1); a.box(x0, y0, z0, x1, y0 + t, z1); a.box(x0, y1 - t, z0, x1, y1, z1); }
function dial(a, x, y, z, r = 18, dir = -1) { a.ycyl(y, y + dir * 10, x, z, r, 12); a.circ(x, y, r, 'EQUIP-DETAIL'); }

/** A general trolley: posts, shelves, optional closed sides/back, doors, drawers, push handle, casters. */
function cart(a, o = {}) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const ch = o.caster ?? 110, zb = Z0 + ch, top = o.top ?? Z1 - (o.handleH ?? 0);
  if (ch) casters4(a, 55, 55, ch);
  if (!o.solid) for (const x of [X0 + 24, X1 - 24]) for (const y of [YF + 24, YB - 24]) a.box(x - 14, y - 14, zb, x + 14, y + 14, top);
  a.box(X0 + 10, YF + 10, zb, X1 - 10, YB - 10, zb + 30);                                    // base tray
  const n = o.shelves ?? 2;
  for (let i = 0; i <= n; i++) {
    const z = zb + 30 + ((top - zb - 60) * i) / n;
    if (o.solid && i > 0 && i < n) continue;
    a.box(X0 + 6, YF + 6, z, X1 - 6, YB - 6, z + 14);
    if (o.lip) { a.box(X0 + 6, YF + 6, z + 14, X1 - 6, YF + 14, z + 14 + o.lip); a.box(X0 + 6, YB - 14, z + 14, X1 - 6, YB - 6, z + 14 + o.lip); a.box(X0 + 6, YF + 6, z + 14, X0 + 14, YB - 6, z + 14 + o.lip); a.box(X1 - 14, YF + 6, z + 14, X1 - 6, YB - 6, z + 14 + o.lip); }
  }
  if (o.solid) { a.box(X0 + 6, YF + 6, zb + 30, X0 + 18, YB - 6, top); a.box(X1 - 18, YF + 6, zb + 30, X1 - 6, YB - 6, top); a.box(X0 + 6, YB - 18, zb + 30, X1 - 6, YB - 6, top); }
  if (o.back && !o.solid) a.box(X0 + 8, YB - 10, zb + 30, X1 - 8, YB - 6, top);
  if (o.doors) {
    const dz0 = zb + 40, dz1 = o.doorTop ?? top - 20, dw = (W - 40) / o.doors;
    for (let i = 0; i < o.doors; i++) { const x0 = X0 + 20 + i * dw + 3, x1 = X0 + 20 + (i + 1) * dw - 3; a.box(x0, YF, dz0, x1, YF + 16, dz1); pull(a, 'bar', (x0 + x1) / 2, (dz0 + dz1) / 2 + (dz1 - dz0) * 0.25); a.line(x0, YF, x0, YF + 40, 'EQUIP-DETAIL'); }
  }
  if (o.drawers) {
    const dz1 = o.drawTop ?? top - 20, dh = (o.drawH ?? (dz1 - zb - 60)) / o.drawers;
    for (let i = 0; i < o.drawers; i++) { const z1 = dz1 - i * dh, z0 = z1 - dh + 5; a.box(X0 + 22, YF, z0, X1 - 22, YF + 16, z1); pull(a, 'bar', cx, z1 - Math.min(50, dh * 0.5)); }
  }
  if (o.handle) { const hz = Z1 - 40; for (const x of [X0 + 24, X1 - 24]) a.box(x - 12, YB - 36, top, x + 12, YB - 12, hz); a.xcyl(X0 + 24, X1 - 24, YB - 24, hz, 15, 10); a.line(X0 + 24, YB - 24, X1 - 24, YB - 24, 'EQUIP-DETAIL'); }
  return { zb, top };
}
const cartDesc = (bits) => `Wheeled trolley on four casters, ${bits}.`;

// ===== PATIENT CARE (round 8) ===========================================================================================================
function bedside(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const lh = v.casters ? 100 : 90, zb = Z0 + lh, ztop = Z1 - 28;
  if (v.casters) casters4(a, 42, 42, lh); else for (const x of [X0 + 34, X1 - 34]) for (const y of [YF + 34, YB - 34]) a.box(x - 20, y - 20, Z0, x + 20, y + 20, zb);
  a.box(X0 + 8, YF + 8, zb, X1 - 8, YB - 8, ztop);                                              // carcase
  a.box(X0, YF, ztop, X1, YB, Z1);                                                             // top
  a.box(X0 + 12, YF + 12, zb - 6, X1 - 12, YB - 12, zb + 20);                                  // plinth rim
  const nd = v.drawers, dz1 = ztop - 14, dh = v.drawH ?? 150;
  for (let i = 0; i < nd; i++) { const z1 = dz1 - i * (dh + 6), z0 = z1 - dh; a.box(X0 + 14, YF, z0, X1 - 14, YF + 17, z1); pull(a, 'bar', cx, z1 - dh * 0.5); }
  const cz1 = dz1 - nd * (dh + 6), cz0 = zb + 36;
  if (v.door !== false && cz1 - cz0 > 120) {
    if (v.open) { a.box(X0 + 20, YF + 14, cz0 + 8, X1 - 20, YB - 14, cz0 + 20); a.box(X0 + 20, YF + 14, (cz0 + cz1) / 2, X1 - 20, YB - 14, (cz0 + cz1) / 2 + 14); a.line(X0 + 20, YF + 40, X1 - 20, YF + 40, 'EQUIP-HIDDEN'); }
    else { a.box(X0 + 14, YF, cz0, X1 - 14, YF + 17, cz1); pull(a, 'bar', X1 - 70, (cz0 + cz1) / 2); a.arc(X0 + 14, YF, W * 0.55, 0, 90); }
  }
  if (v.rail) { for (const x of [X0 + 14, X1 - 14]) a.box(x - 6, YB - 30, Z1, x + 6, YB - 18, Z1 + 80); a.box(X0 + 14, YB - 30, Z1 + 80, X1 - 14, YB - 18, Z1 + 92); }   // back rail
  if (v.towel) { a.ycyl(YF + 70, YB - 70, X1 - 4, zb + 190, 7, 8); for (const y of [YF + 70, YB - 70]) a.box(X1 - 22, y - 7, zb + 175, X1 - 8, y + 7, zb + 205); a.line(X1 - 4, YF + 70, X1 - 4, YB - 70, 'EQUIP-DETAIL'); }
  a.line(X0 + 14, YF + 6, X1 - 14, YF + 6, 'EQUIP-DETAIL'); a.rect(X0 + 6, YF + 6, X1 - 6, YB - 6, 'EQUIP-DETAIL');
  a.log(`Added the ${v.casters ? 'casters' : 'legs'}, carcase, top, ${nd ? nd + ' drawer fronts' : 'no drawers'}${v.door === false ? '' : (v.open ? ', an open lower shelf' : ', a door with a swing arc')}${v.rail ? ', a back rail' : ''}${v.towel ? ' and a side towel bar' : ''} (plan and 3D).`);
}

function overbed(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const bx = v.baseX ?? X0 + 110, bw = 260, topz = Z1 - 30;
  for (const x of [bx - bw / 2 + 12, bx + bw / 2 - 12]) { a.box(x - 22, YF + 20, Z0 + 95, x + 22, YB - 20, Z0 + 135); for (const y of [YF + 50, YB - 50]) { a.caster(x, y, 100); a.circ(x, y, 24, 'EQUIP-HIDDEN'); } }
  a.box(bx - bw / 2, YB - 50, Z0 + 95, bx + bw / 2, YB - 20, Z0 + 135);                       // cross piece
  a.box(bx - 38, YB - 100, Z0 + 135, bx + 38, YB - 24, Z0 + 330);                              // column foot housing
  a.box(bx - 26, YB - 90, Z0 + 330, bx + 26, YB - 36, topz - 60);                              // column
  a.box(bx - 34, YB - 98, topz - 60, bx + 34, YB - 30, topz - 40);                             // collar
  a.box(bx - 34, YB - 120, topz - 60, X1 - 120, YB - 60, topz - 30);                           // support arm under the top
  if (v.round) {
    a.cyl(cx, a.cy, topz - 40, topz, Math.min(W, D) / 2 - 10, 28); a.cyl(cx, a.cy, topz, topz + 18, Math.min(W, D) / 2 - 10, 28);
    a.circ(cx, a.cy, Math.min(W, D) / 2 - 10, 'EQUIP'); a.circ(cx, a.cy, Math.min(W, D) / 2 - 60, 'EQUIP-DETAIL');
  } else {
    if (v.tilt) { slabY(a, X0 + 20, X1 - 20, YF + 10, topz - 5, YB - 20, topz + 35, 28); a.box(X0 + 20, YF + 10, topz - 10, X1 - 20, YF + 26, topz + 24); }
    else { a.box(X0 + 20, YF + 10, topz - 40, X1 - 20, YB - 10, topz); a.box(X0 + 10, YF, topz, X1 - 10, YB, topz + 18); a.box(X0 + 10, YF, topz + 18, X1 - 10, YF + 12, topz + 28); }
    a.rect(X0 + 20, YF + 10, X1 - 20, YB - 10, 'EQUIP-DETAIL');
    if (v.flap) { a.box(X1 - 220, YF + 10, topz + 18, X1 - 10, YB - 10, topz + 28); a.line(X1 - 220, YF + 10, X1 - 220, YB - 10, 'EQUIP-DETAIL'); a.box(X1 - 230, YF + 30, topz - 50, X1 - 215, YB - 30, topz - 40); }
    if (v.mirror) { a.box(X1 - 240, YF + 40, topz - 100, X1 - 20, YF + 54, topz - 40); }
  }
  if (v.tray) { a.box(bx + 70, YF + 150, topz - 80, bx + 70 + (X1 - bx - 140), YB - 150, topz - 70); for (const y of [YF + 150, YB - 150]) a.box(bx + 70, y - 5, topz - 80, X1 - 70, y + 5, topz - 40); }   // underside shelf
  a.circ(bx, YB - 60, 40, 'EQUIP-DETAIL');
  a.log(`Added the U-shaped base on four casters, the column, ${v.round ? 'a round top' : (v.tilt ? 'a tilting top with a front ledge' : 'a flat top with a raised edge')}${v.flap ? ', a side flap' : ''}${v.mirror ? ', an underside mirror panel' : ''}${v.tray ? ' and a lower shelf' : ''} (plan and 3D).`);
}

function recliner(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zs = Z0 + (v.seat ?? 480), sw = W - 150, sx0 = cx - sw / 2, sx1 = cx + sw / 2;
  const ys0 = YB - D * 0.4, ys1 = YB - D * 0.4 - D * (v.seatLen ?? 0.28);
  if (v.casters) casters4(a, 60, 70, 110); else for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 70, YB - 70]) a.box(x - 22, y - 22, Z0, x + 22, y + 22, Z0 + 40);
  a.box(X0 + 40, YF + D * 0.32, Z0 + 40, X1 - 40, YB - 50, Z0 + 90);                          // base frame
  a.box(cx - 120, YB - D * 0.5, Z0 + 90, cx + 120, YB - D * 0.28, zs - 80);                   // pedestal
  a.box(sx0, ys1, zs - 80, sx1, ys0 + 50, zs);                                                 // seat pan
  a.box(sx0 + 10, ys1, zs, sx1 - 10, ys0, zs + 90);                                            // seat cushion
  const th = ((v.recline ?? 20) * Math.PI) / 180, L = v.backL ?? 640;
  slabY(a, sx0 + 10, sx1 - 10, ys0, zs + 20, ys0 + L * Math.sin(th), zs + 20 + L * Math.cos(th), 90);   // back cushion
  a.box(sx0 + 30, ys0 + L * Math.sin(th) - 30, zs + 20 + L * Math.cos(th) + 70, sx1 - 30, ys0 + L * Math.sin(th) + 60, zs + 20 + L * Math.cos(th) + 70 + (v.head ? 170 : 0));
  const ph = ((v.foot ?? 70) * Math.PI) / 180, Lf = 420;                                       // foot rest: 70 degrees = hanging, 15 = extended
  slabY(a, sx0 + 30, sx1 - 30, ys1 - Lf * Math.cos(ph), zs - 20 - Lf * Math.sin(ph), ys1, zs - 20, 70);
  for (const x of [sx0 - 22, sx1 + 22]) { a.box(x - 30, ys1 + 30, zs + 90, x + 30, ys0 + 90, zs + 220); a.box(x - 30, ys1 + 30, zs - 60, x + 30, ys0 + 90, zs + 90); }   // padded arms
  if (v.tray) { a.box(sx1 + 52, ys1 + 40, zs + 220, X1 - 6, ys1 + 330, zs + 240); a.box(sx1 + 100, ys1 + 140, zs + 120, sx1 + 130, ys1 + 170, zs + 220); }
  a.rect(sx0, ys1, sx1, ys0 + 50, 'EQUIP-DETAIL'); a.line(sx0, ys0, sx1, ys0, 'EQUIP-DETAIL');
  a.log(`Added the base frame${v.casters ? ' with casters' : ' with feet'}, seat cushion, back cushion leaning ${v.recline ?? 20} degrees${v.head ? ', a head cushion' : ''}, padded arm rests, a foot rest${v.tray ? ' and a swing-out side tray' : ''} (plan and 3D).`);
}

function couch(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zt = Z0 + (v.deck ?? 800), bw = W - 80;
  a.box(X0 + 40, YF + D * 0.22, Z0, X1 - 40, YB - D * 0.1, Z0 + 60);                            // plinth
  if (v.drawers) {
    a.box(X0 + 55, YF + D * 0.25, Z0 + 60, X1 - 55, YB - D * 0.14, zt - 110);
    for (let i = 0; i < v.drawers; i++) { const h = (zt - 110 - Z0 - 90) / v.drawers; const z0 = Z0 + 70 + i * h; a.box(X0 + 62, YF + D * 0.25 - 12, z0, X1 - 62, YF + D * 0.25 + 12, z0 + h - 10); pull(a, 'bar', cx, z0 + h * 0.5, YF + D * 0.25 - 12); }
  } else { a.box(cx - 130, YB - D * 0.55, Z0 + 60, cx + 130, YB - D * 0.22, zt - 110); }
  a.box(X0 + 30, YF + D * 0.15, zt - 110, X1 - 30, YB - 20, zt - 70);                           // top carriage
  const ys = YF + 40, ye = YB - 20, sec = v.back ? D * 0.36 : 0, yb0 = ye - sec;
  a.box(X0 + 20, ys, zt - 70, X1 - 20, yb0, zt);
  if (v.back) { const th = (v.back * Math.PI) / 180; slabY(a, X0 + 20, X1 - 20, yb0, zt - 70, yb0 + sec * Math.cos(th) * 0.95, zt - 70 + sec * Math.sin(th), 70); } else a.box(X0 + 20, yb0, zt - 70, X1 - 20, ye, zt);
  a.line(X0 + 20, yb0, X1 - 20, yb0); a.rect(X0 + 20, ys, X1 - 20, ye, 'EQUIP-DETAIL');
  if (v.paper) { for (const x of [X0 + 14, X1 - 14]) a.box(x - 6, ye - 80, zt, x + 6, ye - 50, zt + 70); a.xcyl(X0 + 14, X1 - 14, ye - 65, zt + 60, 32, 14); a.ell(cx, ye - 65, zt + 60, W * 0.5 - 16, 4, 4, 10, 4); }
  if (v.stirrups) for (const x of [X0 + 20, X1 - 20]) { a.tube([[x, ys + 30, zt - 40], [x, ys - 4 + 40, zt + 240], [x, ys + 130, zt + 280]], [14, 12, 12], 8); a.box(x - 40, ys + 100, zt + 240, x + 40, ys + 190, zt + 270); }
  if (v.step) { a.box(X0 + 60, YF + 4, Z0, cx - 60 + 180, YF + D * 0.2, Z0 + 180); a.line(X0 + 60, YF + D * 0.2 - 10, X0 + 240, YF + D * 0.2 - 10, 'EQUIP-DETAIL'); }
  a.log(`Added the plinth base, ${v.drawers ? v.drawers + ' drawers, ' : ''}the padded deck${v.back ? ` with the back section raised ${v.back} degrees` : ''}${v.paper ? ', a paper roll holder' : ''}${v.stirrups ? ', two leg support arms' : ''}${v.step ? ' and a step' : ''} (plan and 3D).`);
}

function bassinet(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  casters4(a, 70, 70, 100);
  const zl = Z0 + 100, zt = Z0 + (v.tubZ ?? 800), n = v.tubs ?? 1;
  for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 50, YB - 50]) a.box(x - 16, y - 16, zl, x + 16, y + 16, zt);
  a.box(X0 + 34, YF + 34, zl, X1 - 34, YB - 34, zl + 24);
  if (v.shelf) { a.box(X0 + 36, YF + 36, zl + 220, X1 - 36, YB - 36, zl + 236); for (const x of [X0 + 36, X1 - 36]) a.box(x - 4, YF + 36, zl + 236, x + 4, YB - 36, zl + 280); }
  if (v.drawers) { a.box(X0 + 40, YF + 40, zl + 24, X1 - 40, YB - 40, zt - 140); for (let i = 0; i < v.drawers; i++) { const h = (zt - 140 - zl - 24) / v.drawers; a.box(X0 + 48, YF + 22, zl + 30 + i * h, X1 - 48, YF + 40, zl + 24 + (i + 1) * h - 8); pull(a, 'bar', cx, zl + 30 + i * h + h * 0.4, YF + 22); } }
  a.box(X0 + 20, YF + 20, zt - 140, X1 - 20, YB - 20, zt - 110);                              // tub support frame
  const tw = (W - 60) / n;
  for (let i = 0; i < n; i++) {
    const x0 = X0 + 30 + i * tw + 3, x1 = X0 + 30 + (i + 1) * tw - 3;
    a.box(x0, YF + 30, zt - 110, x1, YB - 30, zt - 80);                                        // tub floor
    a.box(x0, YF + 30, zt - 80, x0 + 14, YB - 30, zt + 190); a.box(x1 - 14, YF + 30, zt - 80, x1, YB - 30, zt + 190);
    a.box(x0, YF + 30, zt - 80, x1, YF + 44, zt + 190 - (v.drop ? 120 : 0)); a.box(x0, YB - 44, zt - 80, x1, YB - 30, zt + 190);
    a.box(x0 + 14, YF + 44, zt - 80, x1 - 14, YB - 44, zt - 50);                              // mattress
    a.rect(x0 + 14, YF + 44, x1 - 14, YB - 44, 'EQUIP-DETAIL');
  }
  a.log(`Added the casters, four posts, ${v.drawers ? v.drawers + ' drawers, ' : ''}${v.shelf ? 'a lower shelf, ' : ''}${n > 1 ? n + ' tubs' : 'a tub'} with clear-style walls${v.drop ? ' and a lowered front side' : ''} and a mattress (plan and 3D).`);
}

const PC8 = [
  fam({ cat: PC, title: 'Generic ward bedside cabinet', desc: (v) => `Bedside cabinet on ${v.casters ? 'casters' : 'four legs'} with ${v.drawers ? v.drawers + ' drawer' + (v.drawers > 1 ? 's' : '') : 'no drawers'}${v.door === false ? '' : (v.open ? ' and an open lower shelf' : ' and a lower door')}, a slab top${v.rail ? ' with a back rail' : ''}${v.towel ? ' and a side towel bar' : ''}.`,
    vs: [
      ['one drawer and door, 16 x 16 in', 16, 16, 34, 0, { drawers: 1, casters: true }],
      ['two drawers and door, 18 x 18 in', 18, 18, 34, 0, { drawers: 2, casters: true }],
      ['two drawers, open shelf, 18 x 16 in', 18, 16, 34, 0, { drawers: 2, open: true, casters: true }],
      ['one drawer, door and towel bar, 20 x 18 in', 20, 18, 34, 0, { drawers: 1, casters: true, towel: true }],
      ['three drawers, back rail, 20 x 18 in', 20, 18, 38, 0, { drawers: 3, casters: true, rail: true, door: false, drawH: 130 }],
      ['wide, drawer and door, on legs, 24 x 18 in', 24, 18, 32, 0, { drawers: 1, towel: true }] ], build: bedside }),
  fam({ cat: PC, title: 'Generic ward overbed table', desc: (v) => `Overbed table with a U-shaped base on four casters, a column and ${v.round ? 'a round top' : (v.tilt ? 'a tilting top with a front ledge' : 'a flat top with a raised edge')}${v.flap ? ', a side flap' : ''}${v.mirror ? ', an underside mirror panel' : ''}${v.tray ? ' and a lower shelf' : ''}.`,
    vs: [
      ['rectangular top, 32 x 15 in', 32, 15, 36, 0, {}],
      ['wide top, 36 x 16 in, side flap', 36, 16, 36, 0, { flap: true }],
      ['tilting top, 32 x 16 in', 32, 16, 38, 0, { tilt: true }],
      ['round top, 24 in', 24, 24, 36, 0, { round: true }],
      ['top with lower shelf, 32 x 16 in', 32, 16, 36, 0, { tray: true }],
      ['mirror panel and flap, 34 x 15 in', 34, 15, 36, 0, { flap: true, mirror: true }] ], build: overbed }),
  fam({ cat: PC, title: 'Generic ward recliner armchair', desc: (v) => `Padded armchair on ${v.casters ? 'casters' : 'feet'} with a seat cushion, a back leaning ${v.recline ?? 20} degrees${v.head ? ' with a head cushion' : ''}, padded arm rests and a foot rest${v.tray ? ', plus a swing-out side tray' : ''}.`,
    vs: [
      ['upright with foot rest, 28 x 36 in', 28, 36, 48, 0, { recline: 12, foot: 70, backL: 640 }],
      ['reclined with foot rest extended, 28 x 54 in', 28, 54, 42, 0, { recline: 45, foot: 15, backL: 640, D: 54 }],
      ['high back with head cushion, 30 x 40 in', 30, 40, 52, 0, { recline: 18, foot: 60, head: true, backL: 700 }],
      ['wheeled with side tray, 30 x 42 in', 30, 42, 44, 0, { recline: 20, foot: 45, casters: true, tray: true }],
      ['wide bariatric, 36 x 42 in', 36, 42, 44, 0, { recline: 20, foot: 55, seat: 500 }],
      ['treatment chair, 30 x 50 in, tray, extended', 30, 50, 46, 0, { recline: 38, foot: 20, tray: true, head: true, casters: true }] ], build: recliner }),
  fam({ cat: PC, title: 'Generic examination couch', desc: (v) => `Padded examination couch on a plinth base${v.drawers ? ` with ${v.drawers} drawers` : ''}, a deck${v.back ? ` with the back section raised ${v.back} degrees` : ''}${v.paper ? ' and a paper roll holder at the head' : ''}${v.stirrups ? ', two leg support arms' : ''}${v.step ? ' and a step at the foot end' : ''}.`,
    vs: [
      ['flat deck with paper roll, 24 x 72 in', 24, 72, 36, 0, { paper: true, deck: 840 }],
      ['back raised 40 degrees with paper, 24 x 72 in', 24, 72, 48, 0, { paper: true, back: 40, deck: 840 }],
      ['three drawers and paper, 26 x 74 in', 26, 74, 38, 0, { paper: true, drawers: 3, deck: 880 }],
      ['with step and paper, 26 x 74 in', 26, 74, 38, 0, { paper: true, step: true, deck: 880 }],
      ['with leg support arms, 26 x 72 in', 26, 72, 46, 0, { paper: true, back: 25, stirrups: true, deck: 840 }],
      ['wide bariatric, 34 x 78 in, back raised', 34, 78, 50, 0, { paper: true, back: 30, deck: 900 }] ], build: couch }),
  fam({ cat: PC, title: 'Generic nursery bassinet cart', desc: (v) => `Baby bassinet cart on four casters with four posts, ${v.drawers ? v.drawers + ' drawers, ' : ''}${v.shelf ? 'a lower shelf, ' : ''}${(v.tubs ?? 1) > 1 ? v.tubs + ' side-by-side tubs' : 'a tub'} with clear-style walls${v.drop ? ' and a lowered front side' : ''} and a mattress.`,
    vs: [
      ['single tub, 32 x 20 in', 32, 20, 44, 0, { tubZ: 800 }],
      ['single tub with lower shelf, 34 x 20 in', 34, 20, 44, 0, { tubZ: 800, shelf: true }],
      ['single tub with two drawers, 34 x 20 in', 34, 20, 44, 0, { tubZ: 820, drawers: 2 }],
      ['rooming-in with lowered side, 36 x 22 in', 36, 22, 44, 0, { tubZ: 780, drawers: 1, drop: true }],
      ['twin tubs, 46 x 22 in', 46, 22, 44, 0, { tubZ: 800, tubs: 2, shelf: true }] ], build: bassinet }),
];

// ===== SURGICAL (round 8) ===============================================================================================================
const hin = (mm) => Math.ceil(mm / IN);
function rollBase(a, o = {}) {                       // cross base with four casters, returns top z of the base
  const { X0, X1, YF, YB, Z0, W, D, cx } = a, ch = o.ch ?? 90, t = o.t ?? 70, ex = o.ex ?? 0.9;
  const cy = o.cy ?? a.cy;
  a.box(cx - (X1 - X0) * ex / 2, cy - t / 2, Z0 + ch, cx + (X1 - X0) * ex / 2, cy + t / 2, Z0 + ch + t * 0.6);
  a.box(cx - t / 2, YF + 40, Z0 + ch, cx + t / 2, YB - 40, Z0 + ch + t * 0.6);
  for (const x of [cx - (X1 - X0) * ex / 2 + 20, cx + (X1 - X0) * ex / 2 - 20]) for (const y of [YF + 50, YB - 50]) { a.box(x - 20, y - 20, Z0 + ch, x + 20, y + 20, Z0 + ch + t * 0.6); a.caster(x, y, ch); a.circ(x, y, 24, 'EQUIP-HIDDEN'); }
  a.line(cx - (X1 - X0) * ex / 2, cy, cx + (X1 - X0) * ex / 2, cy); a.line(cx, YF + 40, cx, YB - 40);
  return Z0 + ch + t * 0.6;
}

function microscope(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zb = rollBase(a, { ch: 100, t: 90, cy: YB - D * 0.45 }), cz = Z0 + v.colH, colY = YB - D * 0.45;
  a.box(cx - 80, colY - 80, zb, cx + 80, colY + 80, zb + 60);
  a.box(cx - 45, colY - 45, zb + 60, cx + 45, colY + 45, cz);                                  // column
  a.cyl(cx, colY, cz - 30, cz + 40, 70, 16);                                                    // pivot
  const reach = v.reach, ay = colY - reach * 0.55;
  a.ycyl(ay, colY + 60, cx, cz + 80, 32, 12);                                                   // first arm
  a.box(cx - 55, colY + 40, cz + 20, cx + 55, Math.min(YB - 15, colY + 200), cz + 150);         // counterweight
  let hy = ay;
  if (v.arms === 2) { a.cyl(cx, ay, cz + 40, cz + 120, 45, 14); const y2 = YF + 80 + (ay - YF - 80) * 0.15; a.ycyl(y2, ay, cx, cz + 40, 26, 12); a.cyl(cx, y2, cz - 20, cz + 50, 40, 12); hy = y2; a.line(cx, colY, cx, ay); a.line(cx, ay, cx, y2); } else a.line(cx, colY, cx, ay);
  const hz = (v.arms === 2 ? cz + 40 : cz + 80) - 140;
  a.cyl(cx, hy, hz - 110, hz + 20, 70, 16);                                                     // head body
  a.cone(cx, hy, hz - 190, hz - 110, 40, 70, 14);                                               // objective lens
  a.tube([[cx - 40, hy + 30, hz + 20], [cx - 70, hy + 90, hz + 130]], [26, 22], 10); a.tube([[cx + 40, hy + 30, hz + 20], [cx + 70, hy + 90, hz + 130]], [26, 22], 10);   // eyepieces
  a.circ(cx, hy, 70, 'EQUIP-DETAIL');
  if (v.side) { a.ycyl(hy + 20, hy + 130, cx + 140, hz - 20, 30, 12); a.box(cx + 70, hy - 30, hz - 70, cx + 110, hy + 40, hz + 20); }
  a.log(`Added the cross base on four casters, the column, ${v.arms === 2 ? 'a two-joint swing arm' : 'a counterweighted arm'}, the optical head with lens barrel and two eyepieces${v.side ? ' and a side observer tube' : ''} (plan and 3D).`);
}

function esucart(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a;
  const o = { shelves: 2, caster: 110, handleH: 130, handle: true, back: true, lip: 14 }; const { zb, top } = cart(a, o);
  const sz = (i) => zb + 30 + ((top - zb - 60) * i) / 2 + 14;
  a.box(X0 + 70, YF + 80, sz(2), X1 - 70, YB - 80, sz(2) + 190);                                 // generator housing
  a.box(X0 + 80, YF + 62, sz(2) + 90, X1 - 80, YF + 80, sz(2) + 180);                            // display panel
  a.box(X0 + 90, YF + 60, sz(2) + 20, X1 - 90, YF + 80, sz(2) + 70);
  for (let i = 0; i < 3; i++) a.ycyl(YF + 56, YF + 80, X0 + 130 + i * 90, sz(2) + 45, 16, 10);   // output sockets
  dial(a, X1 - 140, YF + 62, sz(2) + 135, 20, -1);
  if (v.units > 1) { a.cyl(cx - W * 0.2, a.cy, sz(1), sz(1) + 260, 110, 18); a.cyl(cx - W * 0.2, a.cy, sz(1) + 260, sz(1) + 280, 118, 18); a.box(cx + 20, YF + 80, sz(1), X1 - 70, YB - 80, sz(1) + 150); a.circ(cx - W * 0.2, a.cy, 110, 'EQUIP-DETAIL'); }
  if (v.units > 2) { a.box(X0 + 70, YF + 90, zb + 44, X1 - 70, YB - 90, zb + 44 + 90); a.box(X0 + 80, YF + 76, zb + 60, X1 - 80, YF + 90, zb + 124); }
  a.box(X0 + 80, YF + 50, zb + 44, X0 + 80 + 190, YF + 50 + 150, zb + 44 + 60);                  // foot-switch pad on the base tray
  a.tube([[X0 + 175, YF + 90, zb + 104], [X0 + 175, YF + 70, sz(2) + 40]], [8, 8], 6);
  a.rect(X0 + 80, YF + 50, X0 + 270, YF + 200, 'EQUIP-DETAIL');
  a.log(`Added the casters, three shelves, a generator housing with display, sockets and dial${v.units > 1 ? ', a canister and a module on the middle shelf' : ''}${v.units > 2 ? ', a drawer unit on the base tray' : ''}, a foot-switch pad with cable and a push handle (plan and 3D).`);
}

function positioner(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zb = rollBase(a, { ch: 90, t: 70 }), cz = Z0 + v.colH;
  a.box(cx - 70, a.cy - 70, zb, cx + 70, a.cy + 70, zb + 90);
  a.box(cx - 40, a.cy - 40, zb + 90, cx + 40, a.cy + 40, cz);
  a.box(cx - 55, a.cy - 55, cz - 60, cx + 55, a.cy + 55, cz);                                 // clamp collar
  const k = v.kind;
  if (k === 'arm') { a.box(cx - 150, a.cy - 40, cz, cx + 150, a.cy + 40, cz + 30); a.box(cx - 130, YF + 120, cz + 30, cx + 130, YB - 120, cz + 90); a.rect(cx - 130, YF + 120, cx + 130, YB - 120, 'EQUIP-DETAIL'); }
  else if (k === 'boot') { a.box(cx - 160, a.cy - 40, cz, cx + 160, a.cy + 40, cz + 30); a.box(cx - 150, YF + 100, cz + 30, cx - 120, YB - 100, cz + 200); a.box(cx + 120, YF + 100, cz + 30, cx + 150, YB - 100, cz + 200); a.box(cx - 150, YF + 100, cz + 30, cx + 150, YB - 100, cz + 60); a.box(cx - 120, YF + 110, cz + 60, cx + 120, YB - 110, cz + 110); a.rect(cx - 150, YF + 100, cx + 150, YB - 100, 'EQUIP-DETAIL'); a.line(cx - 120, YF + 110, cx + 120, YB - 110); }
  else if (k === 'ring') { const R = 150, p = []; for (let i = 0; i <= 16; i++) { const g = Math.PI * 0.15 + (i / 16) * Math.PI * 1.7; p.push([cx + Math.cos(g) * R, a.cy + Math.sin(g) * R, cz + 40]); } a.tube(p, p.map(() => 38), 8); a.box(cx - 30, a.cy - 40, cz, cx + 30, a.cy + 40, cz + 30); a.circ(cx, a.cy, R, 'EQUIP-DETAIL'); a.circ(cx, a.cy, R - 38, 'EQUIP-DETAIL'); }
  else if (k === 'lateral') { a.box(cx - 25, a.cy - 120, cz, cx + 25, a.cy + 120, cz + 60); a.box(cx - 40, a.cy - 120, cz + 60, cx + 40, a.cy + 120, cz + 440); a.rect(cx - 40, a.cy - 120, cx + 40, a.cy + 120, 'EQUIP-DETAIL'); }
  else { a.tube([[cx, a.cy, cz], [cx, a.cy - 40, cz + 160], [cx + 80, a.cy - 90, cz + 280]], [24, 22, 20], 8); a.box(cx + 20, a.cy - 160, cz + 270, cx + 200, a.cy - 20, cz + 330); a.rect(cx + 20, a.cy - 160, cx + 200, a.cy - 20, 'EQUIP-DETAIL'); }
  a.log(`Added the cross base on four casters, a column, a clamp collar and ${{ arm: 'a padded arm board', boot: 'a padded leg cradle', ring: 'an open head ring', lateral: 'a tall lateral support pad', crutch: 'a knee support arm with pad' }[k]} (plan and 3D).`);
}

function passbox(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const t = 18, fr = 38;
  a.box(X0, YF, Z0, X1, YB, Z0 + t); a.box(X0, YF, Z1 - t, X1, YB, Z1); a.box(X0, YF, Z0, X0 + t, YB, Z1); a.box(X1 - t, YF, Z0, X1, YB, Z1);   // shell
  for (const y of [YF, YB - 14]) { a.frame(X0 + t, Z0 + t, X1 - t, Z1 - t, y, y + 14, fr); a.box(X0 + t + fr + 8, y + 4, Z0 + t + fr + 8, X1 - t - fr - 8, y + 8, Z1 - t - fr - 8); }   // door frames with glass
  for (let i = 1; i <= (v.shelves ?? 0); i++) a.box(X0 + t, YF + 20, Z0 + t + i * (Z1 - Z0 - 2 * t) / (v.shelves + 1), X1 - t, YB - 20, Z0 + t + i * (Z1 - Z0 - 2 * t) / (v.shelves + 1) + 8);
  for (const y of [YF - 0, YB]) { const s = y === YF ? -1 : 1; a.box(cx - 90, y + (s > 0 ? 0 : -22), Z1 - t - fr * 0.5 - 8, cx + 90, y + (s > 0 ? 22 : 0), Z1 - t - fr * 0.5 + 8); }
  if (v.lamps) for (const [y, s] of [[YF, -1], [YB, 1]]) for (let i = 0; i < 2; i++) { a.ycyl(y, y + s * 12, X1 - t - 50 - i * 40, Z1 - 10 - 2, 9, 8); }
  a.rect(X0 + t, YF + 14, X1 - t, YB - 14, 'EQUIP-DETAIL'); a.line(X0 + t, YF + 14, X1 - t, YF + 14); a.line(X0 + t, YB - 14, X1 - t, YB - 14, 'EQUIP-DETAIL');
  a.log(`Added the shell, two glazed door frames (front and rear) with pull handles${v.shelves ? ', a shelf' : ''}${v.lamps ? ' and two indicator lamps on each side' : ''} (plan and 3D).`);
}

function videotower(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a;
  const mh = 560, { zb, top } = cart(a, { shelves: v.shelves, caster: 120, handleH: mh, back: true, lip: 10 });
  const sz = (i) => zb + 30 + ((top - zb - 60) * i) / v.shelves + 14, pitch = (top - zb - 60) / v.shelves;
  const names = ['light', 'cam', 'insuf', 'rec', 'pump'];
  for (let i = 1; i <= v.shelves; i++) { const h = pitch - 20; a.box(X0 + 70, YF + 90, sz(i - 1) + 2, X1 - 70, YB - 90, sz(i - 1) + 2 + Math.min(h, 140)); a.box(X0 + 90, YF + 74, sz(i - 1) + 30, X1 - 90, YF + 90, sz(i - 1) + 2 + Math.min(h, 140) - 20); for (let k = 0; k < 3; k++) a.ycyl(YF + 72, YF + 90, X0 + 130 + k * 70, sz(i - 1) + 14, 9, 8); }
  const mw = 440, mhgt = 280;
  a.box(cx - 25, YB - 65, top, cx + 25, YB - 15, top + mh - 60);                              // mast
  const n = v.monitors;
  for (let i = 0; i < n; i++) { const mx = cx + (i - (n - 1) / 2) * (mw + 20); a.box(mx - 40, YB - 70, top + mh - 130, mx + 40, YB - 15, top + mh - 100); screenBox(a, mx - mw / 2, top + mh - 60 - mhgt, mx + mw / 2, top + mh - 60, YB - 70, 36); }
  a.log(`Added the cart with casters, ${v.shelves} equipment shelves each carrying a front-panel unit with sockets, a rear mast and ${n === 1 ? 'one monitor' : n + ' monitors'} on arms (plan and 3D).`);
}

const SU8 = [
  fam({ cat: SU, title: 'Generic operating room surgical microscope stand', desc: (v) => `Rolling microscope stand with a cross base on four casters, a column, ${v.arms === 2 ? 'a two-joint swing arm' : 'a counterweighted arm'}, an optical head with a lens barrel and two eyepieces${v.side ? ' and a side observer tube' : ''}.`,
    vs: [
      ['single arm, low column, 30 x 34 in', 30, 34, hin(1250 + 100), 0, { colH: 1250, reach: 700, arms: 1 }],
      ['single arm, tall column, 30 x 36 in', 30, 36, hin(1550 + 100), 0, { colH: 1550, reach: 760, arms: 1 }],
      ['two-joint arm, 34 x 40 in', 34, 40, hin(1500 + 140), 0, { colH: 1500, reach: 900, arms: 2 }],
      ['two-joint arm with observer tube, 36 x 42 in', 36, 42, hin(1600 + 140), 0, { colH: 1600, reach: 960, arms: 2, side: true }],
      ['compact single arm, 26 x 30 in', 26, 30, hin(1150 + 100), 0, { colH: 1150, reach: 620, arms: 1 }] ], build: microscope }),
  fam({ cat: SU, title: 'Generic operating room electrosurgical cart', desc: (v) => `Wheeled cart with a generator housing with display, sockets and dial, a foot-switch pad with cable on the base tray${v.units > 1 ? ', a canister and a module on the middle shelf' : ''}${v.units > 2 ? ', a drawer unit on the base tray' : ''}, and a push handle.`,
    vs: [
      ['generator only, 20 x 20 in', 20, 20, 42, 0, { units: 1 }],
      ['generator and canister, 22 x 22 in', 22, 22, 44, 0, { units: 2 }],
      ['generator, canister and drawer unit, 24 x 22 in', 24, 22, 46, 0, { units: 3 }],
      ['wide, 28 x 24 in, three units', 28, 24, 46, 0, { units: 3 }],
      ['narrow, 18 x 18 in, generator only', 18, 18, 40, 0, { units: 1 }] ], build: esucart }),
  fam({ cat: SU, title: 'Generic operating room positioning stand', desc: (v) => `Floor stand with a cross base on four casters, a column, a clamp collar and ${{ arm: 'a padded arm board', boot: 'a padded leg cradle', ring: 'an open head ring', lateral: 'a tall lateral support pad', crutch: 'a knee support arm with pad' }[v.kind]}.`,
    vs: [
      ['arm board, 24 x 24 in', 24, 24, 46, 0, { kind: 'arm', colH: 880 }],
      ['leg cradle, 26 x 26 in', 26, 26, 44, 0, { kind: 'boot', colH: 750 }],
      ['head ring, 24 x 24 in', 24, 24, 52, 0, { kind: 'ring', colH: 1150 }],
      ['lateral support pad, 24 x 26 in', 24, 26, 56, 0, { kind: 'lateral', colH: 960 }],
      ['knee support arm, 26 x 26 in', 26, 26, 48, 0, { kind: 'crutch', colH: 880 }] ], build: positioner }),
  fam({ cat: SU, title: 'Generic operating room pass-through cabinet', desc: (v) => `Wall-recessed-style pass-through box with two glazed door frames (front and rear) and pull handles${v.shelves ? ', one shelf' : ''}${v.lamps ? ' and indicator lamps on each side' : ''}.`,
    vs: [
      ['small, 18 x 12 x 18 in', 18, 12, 18, 48, {}],
      ['medium with shelf, 24 x 14 x 24 in', 24, 14, 24, 48, { shelves: 1 }],
      ['large with shelf and lamps, 36 x 16 x 30 in', 36, 16, 30, 44, { shelves: 1, lamps: true }] ], build: passbox }),
  fam({ cat: SU, title: 'Generic operating room video equipment tower', desc: (v) => `Equipment tower cart on casters with ${v.shelves} shelves each carrying a front-panel unit with sockets, a rear mast and ${v.monitors === 1 ? 'one monitor' : v.monitors + ' monitors'} on arms.`,
    vs: [
      ['three units, one monitor, 24 x 24 in', 24, 24, 68, 0, { shelves: 3, monitors: 1 }],
      ['four units, one monitor, 26 x 26 in', 26, 26, 72, 0, { shelves: 4, monitors: 1 }],
      ['four units, two monitors, 40 x 26 in', 40, 26, 72, 0, { shelves: 4, monitors: 2 }],
      ['five units, two monitors, 40 x 28 in', 40, 28, 78, 0, { shelves: 5, monitors: 2 }] ], build: videotower }),
];

// ===== IMAGING (round 8) ================================================================================================================
function dentalarm(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zm = Z0 + (Z1 - Z0) * 0.55;
  a.box(cx - 75, YB - 22, Z0, cx + 75, YB, Z1);                                                 // wall plate
  a.box(cx - 50, YB - 60, zm + 150, cx + 50, YB - 22, zm + 260);                                // timer box
  a.cyl(cx, YB - 50, zm - 60, zm + 60, 50, 16);                                                 // shoulder pivot
  const L1 = (D - 260) * v.split, L2 = (D - 260) - L1;
  a.ycyl(YB - 50 - L1, YB - 50, cx, zm, 30, 12); a.cyl(cx, YB - 50 - L1, zm - 50, zm + 50, 42, 14);   // upper arm and elbow
  a.ycyl(YB - 50 - L1 - L2, YB - 50 - L1, cx, zm - 10, 26, 12);                                 // forearm
  const hy = YB - 50 - L1 - L2;
  a.cyl(cx, hy, zm - 70, zm + 40, 34, 12);                                                      // head yoke
  a.box(cx - 70, hy - 150, zm - 130, cx + 70, hy + 30, zm + 30);                                // tube head
  a.ycyl(YF + 4, hy - 150, cx, zm - 50, 34, 14);                                                // collimator cone
  a.line(cx, YB - 50, cx, YB - 50 - L1); a.line(cx, YB - 50 - L1, cx, hy); a.circ(cx, YB - 50, 50, 'EQUIP-DETAIL'); a.circ(cx, YB - 50 - L1, 42, 'EQUIP-DETAIL');
  a.log('Added the wall plate, timer box, shoulder and elbow pivots, two arm segments and a tube head with a collimator cone (plan and 3D).');
}

function injector(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  let hz;
  if (v.ceil) {
    a.box(cx - 150, a.cy - 150, Z1 - 30, cx + 150, a.cy + 150, Z1);                             // ceiling plate
    a.box(cx - 40, a.cy - 40, Z0 + 700, cx + 40, a.cy + 40, Z1 - 30);                           // drop tube
    a.box(cx - 70, a.cy - 70, Z0 + 640, cx + 70, a.cy + 70, Z0 + 700);
    hz = Z0 + 440; a.box(cx - 30, a.cy - 120, Z0 + 600, cx + 30, a.cy + 30, Z0 + 650); a.circ(cx, a.cy, 150, 'EQUIP-DETAIL');
  } else {
    const zb = rollBaseX(a); hz = Z0 + (v.hz ?? 1100);
    a.box(cx - 40, a.cy - 40, zb, cx + 40, a.cy + 40, hz - 80);
    a.box(cx - 60, a.cy - 60, hz - 80, cx + 60, a.cy + 60, hz - 40);
  }
  const hw = v.dual ? 200 : 120;
  a.box(cx - hw, a.cy - 130, hz - 40, cx + hw, a.cy + 60, hz + 90);                              // head housing
  for (let i = 0; i < (v.dual ? 2 : 1); i++) { const x = v.dual ? cx + (i ? 1 : -1) * 100 : cx; a.ycyl(a.cy - 330, a.cy - 130, x, hz + 40, 32, 14); a.ycyl(a.cy - 380, a.cy - 330, x, hz + 40, 10, 8); a.circ(x, a.cy - 250, 32, 'EQUIP-DETAIL'); }
  a.box(cx - hw + 20, a.cy - 150, hz + 20, cx + hw - 20, a.cy - 130, hz + 80);                   // display
  if (v.cons) { a.box(X1 - 260, a.cy - 70, Z0 + 740, X1 - 40, a.cy + 70, Z0 + 940); a.box(X1 - 245, a.cy - 82, Z0 + 770, X1 - 55, a.cy - 70, Z0 + 920); a.box(X1 - 160, a.cy - 40, Z0 + 640, X1 - 140, a.cy + 40, Z0 + 740); }
  a.log(`Added ${v.ceil ? 'a ceiling plate, a drop tube' : 'a rolling base, a column'}, a head housing with ${v.dual ? 'two syringe barrels' : 'one syringe barrel'} and a display${v.cons ? ', and a separate control box on a stub' : ''} (plan and 3D).`);
}
function rollBaseX(a) {
  const { X0, X1, YF, YB, Z0, W, D, cx } = a, ch = 90;
  a.box(cx - W * 0.45, a.cy - 50, Z0 + ch, cx + W * 0.45, a.cy + 50, Z0 + ch + 60); a.box(cx - 50, YF + 40, Z0 + ch, cx + 50, YB - 40, Z0 + ch + 60);
  for (const x of [cx - W * 0.45 + 20, cx + W * 0.45 - 20]) for (const y of [YF + 50, YB - 50]) { a.box(x - 22, y - 22, Z0 + ch, x + 22, y + 22, Z0 + ch + 60); a.caster(x, y, ch); a.circ(x, y, 24, 'EQUIP-HIDDEN'); }
  a.box(cx - 90, a.cy - 90, Z0 + ch + 60, cx + 90, a.cy + 90, Z0 + 330);
  return Z0 + 330;
}

function readingdesk(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zt = Z0 + 740;
  for (const x of [X0 + 20, X1 - 40]) a.box(x, YF + 40, Z0, x + 20, YB - 20, zt - 30);          // panel ends
  a.box(X0 + 20, YB - 40, Z0 + 250, X1 - 20, YB - 20, zt - 30);                                 // modesty panel
  a.box(X0, YF, zt - 30, X1, YB, zt);                                                           // top
  a.box(X0 + 40, YF + 30, zt - 62, X1 - 40, YF + 60, zt - 30);
  const n = v.mon, per = v.rows === 2 ? n / 2 : n, mw = Math.min(560, (W - 120) / per - 20);
  for (let i = 0; i < n; i++) {
    const col = v.rows === 2 ? i % per : i, row = v.rows === 2 ? (i >= per ? 1 : 0) : 0;
    const mx = cx + (col - (per - 1) / 2) * (mw + 20), z0 = zt + 120 + row * (mw * 0.6 + 40);
    if (row === 0) { a.box(mx - 120, YB - 190, zt, mx + 120, YB - 120, zt + 14); a.box(mx - 25, YB - 160, zt + 14, mx + 25, YB - 130, z0 + 40); }
    else { a.box(mx - 25, YB - 160, z0 - 80, mx + 25, YB - 130, z0 + 40); }
    screenBox(a, mx - mw / 2, z0, mx + mw / 2, z0 + mw * 0.6, YB - 130, 36);
  }
  a.box(cx - 220, YF + 100, zt, cx + 220, YF + 380, zt + 18); a.box(cx + 260, YF + 140, zt, cx + 340, YF + 300, zt + 28);   // keyboard and mouse
  a.box(cx - W * 0.5 + 40, YB - 140, Z0 + 30, cx - W * 0.5 + 220, YB - 40, Z0 + 520);           // computer under the desk
  if (v.lamp) { a.tube([[X1 - 100, YB - 80, zt], [X1 - 100, YB - 80, zt + 360], [X1 - 100, YB - 280, zt + 420]], [14, 12, 12], 8); a.box(X1 - 160, YB - 380, zt + 420, X1 - 40, YB - 220, zt + 440); }
  a.rect(cx - 220, YF + 100, cx + 220, YF + 380, 'EQUIP-DETAIL');
  a.log(`Added the panel ends, modesty panel, top, ${n} monitors on stands${v.rows === 2 ? ' in two tiers' : ''}, a keyboard and mouse, an under-desk computer box${v.lamp ? ' and a task lamp' : ''} (plan and 3D).`);
}

function leadwindow(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const ow = v.ow * IN, oh = v.oh * IN, sill = v.sill * IN, ox0 = cx - ow / 2, ox1 = cx + ow / 2, oz0 = Z0 + 120 + sill, oz1 = oz0 + oh;
  a.box(X0, YF, Z0 + 120, ox0, YB, Z1); a.box(ox1, YF, Z0 + 120, X1, YB, Z1);                  // panel either side
  a.box(ox0, YF, Z0 + 120, ox1, YB, oz0); a.box(ox0, YF, oz1, ox1, YB, Z1);
  for (const y of [YF, YB - 16]) a.frame(ox0 - 24, oz0 - 24, ox1 + 24, oz1 + 24, y, y + 16, 34);   // trim on both faces
  a.box(ox0 + 10, a.cy - 14, oz0, ox1 - 10, a.cy + 14, oz1);                                    // glass pane
  for (const x of [X0 + 20, X1 - 120]) a.box(x, YF + 20, Z0, x + 100, YB - 20, Z0 + 120);      // feet
  a.rect(ox0, YF, ox1, YB, 'EQUIP-DETAIL'); a.line(ox0 + 10, a.cy, ox1 - 10, a.cy, 'EQUIP-DETAIL');
  if (v.slot) { a.box(ox0 + 80, YF, oz0 - 60, ox1 - 80, YB, oz0 - 20); a.line(ox0 + 80, YF, ox1 - 80, YF); }
  a.log(`Added the thick wall-section panel on two feet, the ${v.ow} x ${v.oh} in opening with trim on both faces and a glass pane${v.slot ? ' and a transfer slot under the sill' : ''} (plan and 3D).`);
}

function densitometer(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const zt = Z0 + 760;
  a.box(X0 + 40, YF + 60, Z0, X1 - 40, YB - 60, Z0 + 70);
  a.box(X0 + 70, YF + 90, Z0 + 70, X1 - 70, YB - 90, zt - 160);                                 // base housing
  a.box(X0 + 40, YF + 40, zt - 160, X1 - 40, YB - 40, zt - 100);                                // deck frame
  a.box(X0 + 55, YF + 50, zt - 100, X1 - 55, YB - 50, zt);                                      // padded deck
  a.box(cx - 120, YB - 50, zt, cx + 120, YB - 30, zt + 60);                                     // pillow
  a.line(X0 + 55, YF + D * 0.28, X1 - 55, YF + D * 0.28); a.rect(X0 + 55, YF + 50, X1 - 55, YB - 50, 'EQUIP-DETAIL');
  if (v.arm) {
    const ym = YF + D * 0.45;
    a.box(X1 - 40 - 40, ym - 90, zt - 100, X1 - 40, ym + 90, zt + 560);                         // arm column on the right side
    a.box(cx - 120, ym - 70, zt + 480, X1 - 40, ym + 70, zt + 560);                             // horizontal arm
    a.box(cx - 120, ym - 100, zt + 380, cx + 80, ym + 100, zt + 480);                           // detector head
    a.box(cx - 100, ym - 60, zt + 340, cx + 60, ym + 60, zt + 380);
    a.rect(cx - 120, ym - 100, X1 - 40, ym + 100, 'EQUIP-HIDDEN');
  }
  if (v.screen) { a.box(X0 + 60, YF + 14, zt - 60, X0 + 260, YF + 50, zt + 120); }
  a.log(`Added the base, housing, padded deck with a head pillow${v.arm ? ', a side column with a horizontal arm and a detector head over the deck' : ''}${v.screen ? ' and a foot-end control panel' : ''} (plan and 3D).`);
}

const IM8 = [
  fam({ cat: IM, title: 'Generic radiology dental wall arm', desc: 'Wall-plate arm with a timer box, shoulder and elbow pivots, two arm segments and a tube head with a collimator cone.',
    vs: [
      ['short reach, 30 in', 8, 30, 30, 48, { split: 0.5 }],
      ['standard reach, 40 in', 8, 40, 30, 48, { split: 0.5 }],
      ['long reach, 50 in', 8, 50, 30, 48, { split: 0.55 }],
      ['extended reach, 60 in', 8, 60, 32, 46, { split: 0.5 }] ], build: dentalarm }),
  fam({ cat: IM, title: 'Generic imaging contrast injector stand', desc: (v) => `${v.ceil ? 'Ceiling-mounted drop tube' : 'Rolling stand with a column'} carrying a head housing with ${v.dual ? 'two syringe barrels' : 'one syringe barrel'} and a display${v.cons ? ', and a separate control box on a stub' : ''}.`,
    vs: [
      ['floor stand, single syringe, 24 x 24 in', 24, 24, 56, 0, { hz: 1100 }],
      ['floor stand, dual syringe, 26 x 26 in', 26, 26, 56, 0, { hz: 1100, dual: true }],
      ['floor stand, dual syringe with control box, 30 x 26 in', 30, 26, 56, 0, { hz: 1100, dual: true, cons: true }],
      ['ceiling-mounted, dual syringe, 24 x 24 in', 24, 24, 40, 60, { ceil: true, dual: true }] ], build: injector }),
  fam({ cat: IM, title: 'Generic radiology reading room workstation', desc: (v) => `Panel-ended desk with ${v.mon} monitors on stands${v.rows === 2 ? ' in two tiers' : ''}, a keyboard and mouse, an under-desk computer box${v.lamp ? ' and a task lamp' : ''}.`,
    vs: [
      ['two monitors, 60 x 30 in', 60, 30, 48, 0, { mon: 2 }],
      ['three monitors, 72 x 30 in', 72, 30, 48, 0, { mon: 3 }],
      ['four monitors in two tiers, 72 x 30 in', 72, 30, 66, 0, { mon: 4, rows: 2 }],
      ['four monitors with task lamp, 96 x 30 in', 96, 30, 48, 0, { mon: 4, lamp: true }] ], build: readingdesk }),
  fam({ cat: IM, title: 'Generic imaging room lead glass viewing panel', desc: (v) => `Thick wall-section panel on two feet with a ${v.ow} x ${v.oh} in opening, trim on both faces and a glass pane${v.slot ? ' and a transfer slot under the sill' : ''}.`,
    vs: [
      ['opening 24 x 24 in', 40, 6, 72, 0, { ow: 24, oh: 24, sill: 36 }],
      ['opening 30 x 36 in', 46, 6, 80, 0, { ow: 30, oh: 36, sill: 30 }],
      ['opening 36 x 40 in', 52, 6, 84, 0, { ow: 36, oh: 40, sill: 28 }],
      ['opening 40 x 36 in with transfer slot', 56, 8, 84, 0, { ow: 40, oh: 36, sill: 34, slot: true }] ], build: leadwindow }),
  fam({ cat: IM, title: 'Generic bone densitometry table', desc: (v) => `Low examination table with a base housing and padded deck with a head pillow${v.arm ? ', a side column with a horizontal arm and a detector head over the deck' : ''}${v.screen ? ' and a foot-end control panel' : ''}.`,
    vs: [
      ['table only, 26 x 80 in', 26, 80, 32, 0, {}],
      ['with scanning arm, 36 x 80 in', 36, 80, 56, 0, { arm: true }],
      ['with arm and control panel, 40 x 84 in', 40, 84, 58, 0, { arm: true, screen: true }] ], build: densitometer }),
];

// ===== LABORATORY (round 8) =============================================================================================================
function flamcab(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const fz = Z0 + 36;
  for (const x of [X0 + 36, X1 - 36]) for (const y of [YF + 36, YB - 36]) a.box(x - 22, y - 22, Z0, x + 22, y + 22, fz);   // levelling feet
  a.box(X0, YF + 40, fz, X1, YB, Z1 - 24);                                                      // double-wall body
  a.box(X0 - 0, YF + 40, Z1 - 24, X1, YB, Z1);                                                  // top with air gap rim
  a.box(X0 + 16, YF + 22, fz + 24, X1 - 16, YF + 40, fz + 34);                                  // door sill
  const n = v.doors, dw = (W - 40) / n;
  for (let i = 0; i < n; i++) {
    const x0 = X0 + 20 + i * dw + 3, x1 = X0 + 20 + (i + 1) * dw - 3;
    a.box(x0, YF + 10, fz + 34, x1, YF + 40, Z1 - 34);
    a.box(x0 + 30, YF, fz + 80, x1 - 30, YF + 10, Z1 - 80);                                     // raised door panel
    pull(a, 'bar', i === 0 ? x1 - 60 : x0 + 60, (fz + Z1) / 2 + 20, YF + 10);
    a.ycyl(YF + 10, YF + 40, i === 0 ? x0 + 8 : x1 - 8, fz + 120, 8, 6); a.ycyl(YF + 10, YF + 40, i === 0 ? x0 + 8 : x1 - 8, Z1 - 120, 8, 6);   // hinges
    a.line(x0, YF + 10, x0, YF + 40, 'EQUIP-DETAIL'); a.arc(i === 0 ? x0 : x1, YF + 10, dw, i === 0 ? 0 : 90, i === 0 ? 90 : 180);
  }
  for (const s of [-1, 1]) for (const z of [Z1 - 80, fz + 80]) a.xcyl(s < 0 ? X0 - 0 : X1 - 14, s < 0 ? X0 + 14 : X1, YB - 80, z, 22, 10);   // vent bungs
  for (let i = 1; i <= v.shelves; i++) a.line(X0 + 24, YF + 40, X1 - 24, YF + 40, 'EQUIP-HIDDEN');
  a.rect(X0 + 20, YF + 10, X1 - 20, YF + 40, 'EQUIP-DETAIL');
  a.log(`Added the levelling feet, double-wall body and top, ${n === 1 ? 'a door' : n + ' doors'} with raised panels, hinges and pull handles, door sills and two side vent bungs (plan and 3D).`);
}

function cylrack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const n = v.n, r = 115, pitch = (W - 80) / n, ch = Z1 - Z0;
  if (v.cart) {
    for (const x of [X0 + 40, X1 - 40]) { wheel(a, x, YB - 150, 150, 40); }
    a.box(X0 + 30, YF + 20, Z0 + 150, X1 - 30, YB - 20, Z0 + 190);                              // cradle platform
    a.box(X0 + 30, YF + 10, Z0 + 150, X1 - 30, YF + 22, Z0 + 330);                              // front lip
    for (const x of [X0 + 50, X1 - 50]) a.box(x - 10, YB - 60, Z0 + 190, x + 10, YB - 30, Z1 - 60);   // handle frame
    a.xcyl(X0 + 50, X1 - 50, YB - 45, Z1 - 60, 14, 10);
  } else {
    a.box(X0 + 20, YF + 20, Z0, X1 - 20, YB - 20, Z0 + 50);                                     // base plate
  }
  const base = Z0 + (v.cart ? 190 : 50);
  for (let i = 0; i < n; i++) {
    const x = X0 + 40 + pitch * (i + 0.5), y = a.cy;
    const top = Z1 - 100; a.cyl(x, y, base, top - 55, r, 18); a.ell(x, y, top - 55, r, r, 55, 14, 6);
    a.cyl(x, y, top, top + 80, 28, 10); a.box(x - 40, y - 12, top + 30, x + 40, y + 12, top + 60);        // valve and outlet
    a.circ(x, y, r, 'EQUIP');
  }
  const cz = base + (Z1 - base) * 0.62;
  a.box(X0 + 20, YB - 60, base, X0 + 40, YB - 40, Z1 - 100); a.box(X1 - 40, YB - 60, base, X1 - 20, YB - 40, Z1 - 100);   // back posts
  a.box(X0 + 20, YB - 60, cz, X1 - 20, YB - 52, cz + 40);                                       // chain strap
  a.line(X0 + 20, YB - 55, X1 - 20, YB - 55, 'EQUIP-DETAIL');
  a.log(`Added ${v.cart ? 'a two-wheel cart with a cradle platform and handle, ' : 'a base plate, '}${n} cylinder${n > 1 ? 's' : ''} with domed shoulders and valves, back posts and a retaining strap (plan and 3D).`);
}

function dewar(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const R = Math.min(W, D) / 2 - 10, cy = a.cy, ch = 90;
  a.cyl(cx, cy, Z0 + ch, Z0 + ch + 36, R + 4, 22);                                              // dolly
  for (let i = 0; i < 3; i++) { const g = (i / 3) * Math.PI * 2 + Math.PI / 6, x = cx + Math.cos(g) * (R - 25), y = cy + Math.sin(g) * (R - 25); a.caster(x, y, ch); a.circ(x, y, 22, 'EQUIP-HIDDEN'); }
  const zb = Z0 + ch + 36, zs = Z1 - (v.neck ?? 160) - 70;
  a.cyl(cx, cy, zb, zs, R - 4, 28);                                                             // body
  a.cone(cx, cy, zs, zs + 70, R - 4, (v.neckR ?? 55), 24);                                      // shoulder
  a.cyl(cx, cy, zs + 70, Z1 - 30, v.neckR ?? 55, 18);                                           // neck
  a.cyl(cx, cy, Z1 - 30, Z1, (v.neckR ?? 55) + 14, 18);                                         // stopper
  for (const s of [-1, 1]) a.box(cx + s * (R - 4) - 10 + (s < 0 ? -14 : 14) * 0 - (s > 0 ? 0 : 0), cy - 40, zs - 140, cx + s * (R - 4) + 10, cy + 40, zs - 60);   // carry handles
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, v.neckR ?? 55, 'EQUIP-DETAIL');
  a.log(`Added the three-caster dolly, the cylindrical vessel, a domed shoulder, ${v.neckR > 70 ? 'a wide neck' : 'a narrow neck'} with a stopper and two side handles (plan and 3D).`);
}

function pcrhood(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const t = 14;
  a.box(X0, YF + 30, Z0, X1, YB, Z0 + 60);                                                      // base tray
  a.box(X0, YB - t, Z0 + 60, X1, YB, Z1 - 100); a.box(X0, YF + 30, Z0 + 60, X0 + t, YB, Z1 - 100); a.box(X1 - t, YF + 30, Z0 + 60, X1, YB, Z1 - 100);   // back and sides
  a.box(X0, YF + 30, Z1 - 100, X1, YB, Z1 - 30);                                                // top housing
  a.box(X0 + 30, YF + 20, Z1 - 120, X1 - 30, YF + 40, Z1 - 30);                                 // front fascia
  a.box(X0 + 50, YF + 30, Z0 + 70, X1 - 50, YF + 38, Z0 + 76);
  const sx0 = X0 + t + 4, sx1 = X1 - t - 4, sz0 = Z0 + 180, sz1 = Z1 - 120;
  a.frame(sx0, sz0, sx1, sz1, YF, YF + 14, 24); a.box(sx0 + 24, YF + 4, sz0 + 24, sx1 - 24, YF + 8, sz1 - 24);   // sash frame with glass
  a.xcyl(cx - 90, cx + 90, YF - 0, sz0 + 12, 12, 8);
  a.box(X0 + 40, YF + 50, Z1 - 100 - 24, X1 - 40, YB - 40, Z1 - 100);                           // lamp housing
  a.box(X1 - 190, YF + 8, Z1 - 100, X1 - 50, YF + 28, Z1 - 60);                                  // control panel
  for (const x of [X0 + 50, X1 - 50]) a.box(x - 20, YB - 120, Z1 - 30, x + 20, YB - 60, Z1);   // filter outlets
  a.rect(sx0, YF, sx1, YF + 14, 'EQUIP-DETAIL'); a.rect(X0 + t, YF + 30, X1 - t, YB - t, 'EQUIP-DETAIL');
  a.log('Added the base tray, back and side walls, top housing with a lamp bay and control panel, and a framed glass sash with a pull bar (plan and 3D).');
}

function tuberack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const c = v.cols, r = v.rows, pw = (W - 40) / c, pd = (D - 40) / r, th = Z1 - Z0;
  a.box(X0, YF, Z0, X1, YB, Z0 + 8);                                                             // base plate
  for (const x of [X0 + 6, X1 - 6]) for (const y of [YF + 6, YB - 6]) a.box(x - 5, y - 5, Z0, x + 5, y + 5, Z0 + th * 0.55);   // corner posts
  a.box(X0, YF, Z0 + th * 0.55 - 6, X1, YB, Z0 + th * 0.55);                                     // top plate
  const tr = Math.min(pw, pd) * 0.34;
  for (let i = 0; i < c; i++) for (let k = 0; k < r; k++) {
    const x = X0 + 20 + pw * (i + 0.5), y = YF + 20 + pd * (k + 0.5);
    a.cyl(x, y, Z0 + 8, Z1 - 4, tr, 8); a.cyl(x, y, Z1 - 4, Z1, tr * 1.1, 8); a.circ(x, y, tr, 'EQUIP-DETAIL');
  }
  a.log(`Added the base and top plates on four corner posts and ${c * r} capped sample tubes in a ${c} x ${r} grid (plan and 3D).`);
}

const LB8 = [
  fam({ cat: LB, title: 'Generic laboratory flammable liquids storage cabinet', desc: (v) => `Double-wall storage cabinet on levelling feet with ${v.doors === 1 ? 'a door' : v.doors + ' doors'} with raised panels, hinges and pull handles, sills and two side vent bungs.`,
    vs: [
      ['under-bench, one door, 22 x 18 x 22 in', 22, 18, 22, 0, { doors: 1, shelves: 1 }],
      ['tall, one door, 23 x 18 x 44 in', 23, 18, 44, 0, { doors: 1, shelves: 2 }],
      ['standard, two doors, 43 x 18 x 44 in', 43, 18, 44, 0, { doors: 2, shelves: 2 }],
      ['large, two doors, 43 x 34 x 65 in', 43, 34, 65, 0, { doors: 2, shelves: 3 }],
      ['wide, two doors, 59 x 34 x 65 in', 59, 34, 65, 0, { doors: 2, shelves: 3 }] ], build: flamcab }),
  fam({ cat: LB, title: 'Generic laboratory gas cylinder stand', desc: (v) => `${v.cart ? 'Two-wheel cart with a cradle platform and handle' : 'Base plate'}, ${v.n} cylinder${v.n > 1 ? 's' : ''} with domed shoulders and valves, back posts and a retaining strap.`,
    vs: [
      ['one cylinder, floor stand, 14 x 12 in', 14, 12, 60, 0, { n: 1 }],
      ['two cylinders, floor stand, 24 x 12 in', 24, 12, 60, 0, { n: 2 }],
      ['four cylinders, floor stand, 48 x 12 in', 48, 12, 60, 0, { n: 4 }],
      ['one cylinder cart, 18 x 16 in', 18, 16, 62, 0, { n: 1, cart: true }],
      ['two cylinder cart, 26 x 18 in', 26, 18, 62, 0, { n: 2, cart: true }] ], build: cylrack }),
  fam({ cat: LB, title: 'Generic laboratory liquid nitrogen dewar', desc: (v) => `Cylindrical storage vessel on a three-caster dolly with a domed shoulder, ${v.neckR > 70 ? 'a wide neck' : 'a narrow neck'} with a stopper and two side handles.`,
    vs: [
      ['25 liter class, 14 in diameter', 14, 14, 32, 0, { neckR: 40, neck: 90 }],
      ['50 liter class, 16 in diameter', 16, 16, 38, 0, { neckR: 45, neck: 100 }],
      ['100 liter class, 20 in diameter', 20, 20, 48, 0, { neckR: 55, neck: 120 }],
      ['180 liter class, 24 in diameter', 24, 24, 54, 0, { neckR: 60, neck: 130 }],
      ['wide neck sample storage, 26 in diameter', 26, 26, 42, 0, { neckR: 105, neck: 110, canisters: 0 }] ], build: dewar }),
  fam({ cat: LB, title: 'Generic laboratory PCR clean hood', desc: 'Bench-top clean hood with a base tray, back and side walls, a top housing with a lamp bay and control panel, and a framed glass sash with a pull bar.',
    vs: [
      ['24 in wide', 24, 22, 28, 0, {}],
      ['36 in wide', 36, 24, 30, 0, {}],
      ['48 in wide', 48, 26, 32, 0, {}] ], build: pcrhood }),
  fam({ cat: LB, title: 'Generic laboratory sample tube rack', desc: (v) => `Rack with a base plate and a top plate on four corner posts, holding ${v.cols * v.rows} capped sample tubes in a ${v.cols} x ${v.rows} grid.`,
    vs: [
      ['12 tubes, 3 x 4 grid', 3, 4, 2.4, 0, { cols: 3, rows: 4 }],
      ['24 tubes, 4 x 6 grid', 4, 6, 2.4, 0, { cols: 4, rows: 6 }],
      ['50 tubes, 5 x 10 grid', 5, 10, 3, 0, { cols: 5, rows: 10 }],
      ['96 tubes, 8 x 12 grid', 5.4, 3.6, 2, 0, { cols: 12, rows: 8 }] ], build: tuberack }),
  fam({ cat: LB, title: 'Generic laboratory pass box', desc: (v) => `Pass box with two glazed door frames (front and rear) and pull handles${v.shelves ? ', one shelf' : ''}${v.lamps ? ' and indicator lamps on each side' : ''}.`,
    vs: [
      ['bench-top, 18 x 18 x 18 in', 18, 18, 18, 0, {}],
      ['wall mounted with shelf, 24 x 18 x 24 in', 24, 18, 24, 40, { shelves: 1 }],
      ['wall mounted with lamps, 30 x 20 x 30 in', 30, 20, 30, 40, { shelves: 1, lamps: true }] ], build: passbox }),
];

// ===== SUPPORT (round 8) ================================================================================================================
function shell(a, t = 18, feet = 70) {                  // hollow cabinet shell with feet, returns inner z range
  const { X0, X1, YF, YB, Z0, Z1 } = a, fz = Z0 + feet;
  for (const x of [X0 + 40, X1 - 40]) for (const y of [YF + 40, YB - 40]) a.box(x - 24, y - 24, Z0, x + 24, y + 24, fz);
  a.box(X0, YF, fz, X1, YB, fz + t); a.box(X0, YF, Z1 - t, X1, YB, Z1);
  a.box(X0, YF, fz, X0 + t, YB, Z1); a.box(X1 - t, YF, fz, X1, YB, Z1); a.box(X0, YB - t, fz, X1, YB, Z1);
  return [fz + t, Z1 - t];
}
function glassDoors(a, n, z0, z1, d = 40, ft = 34) {
  const { X0, X1, YF, W } = a, t = 18, dw = (W - 2 * t) / n;
  for (let i = 0; i < n; i++) {
    const x0 = X0 + t + i * dw + 2, x1 = X0 + t + (i + 1) * dw - 2;
    a.frame(x0, z0, x1, z1, YF, YF + d / 2, ft); a.box(x0 + ft, YF + 6, z0 + ft, x1 - ft, YF + 10, z1 - ft);
    a.box(i === 0 ? x1 - 52 : x0 + 38, YF - 22, z0 + (z1 - z0) * 0.35, i === 0 ? x1 - 38 : x0 + 52, YF, z0 + (z1 - z0) * 0.65);
    a.arc(i === 0 ? x0 : x1, YF, dw, i === 0 ? 0 : 90, i === 0 ? 90 : 180);
  }
}

function dryingcab(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const [iz0, iz1] = shell(a, 18, 70);
  glassDoors(a, v.doors, iz0 + 140, iz1 - 120);
  const n = v.shelves, pitch = (iz1 - 120 - iz0 - 140) / (n + 1);
  for (let i = 1; i <= n; i++) {
    const z = iz0 + 140 + i * pitch; a.box(X0 + 18, YF + 40, z, X1 - 18, YB - 18, z + 8);
    for (let k = 0; k < 6; k++) { const x = X0 + 60 + ((W - 120) * k) / 5; a.box(x - 4, YF + 50, z + 8, x + 4, YB - 30, z + 28); }
    a.line(X0 + 18, YF + 40, X1 - 18, YF + 40, 'EQUIP-HIDDEN');
  }
  a.box(X0 + 18, YF + 40, iz1 - 120, X1 - 18, YB - 18, iz1 - 104);                              // heater plenum floor
  a.box(X0 + 30, YF + 10, iz1 - 110, X1 - 30, YF + 24, iz1 - 14);                               // upper fascia with display
  a.box(cx - 120, YF - 4, iz1 - 90, cx + 120, YF + 10, iz1 - 40);
  a.rect(X0 + 18, YF + 40, X1 - 18, YB - 18, 'EQUIP-DETAIL');
  a.log(`Added the feet, shell, ${v.doors === 1 ? 'a glazed door' : v.doors + ' glazed doors'}, ${n} shelves with instrument rails, a heater plenum and a display fascia (plan and 3D).`);
}

function carriage(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const ch = 110;
  for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 60, YB - 60]) { a.caster(x, y, ch); a.circ(x, y, 26, 'EQUIP-HIDDEN'); }
  a.box(X0 + 20, YF + 20, Z0 + ch, X1 - 20, YB - 20, Z0 + ch + 36);                             // base frame
  for (const x of [X0 + 24, X1 - 24]) for (const y of [YF + 24, YB - 24]) a.box(x - 14, y - 14, Z0 + ch + 36, x + 14, y + 14, Z1 - 160);   // posts
  const n = v.levels, pitch = (Z1 - 160 - Z0 - ch - 60) / n;
  for (let i = 0; i < n; i++) {
    const z = Z0 + ch + 60 + i * pitch;
    for (const x of [X0 + 24, X1 - 24]) a.box(x - 12, YF + 24, z, x + 12, YB - 24, z + 14);    // side runners
    for (let k = 0; k < 9; k++) { const y = YF + 40 + ((D - 80) * k) / 8; a.box(X0 + 24, y - 6, z + 14, X1 - 24, y + 6, z + 22); }   // wire mesh
    a.box(X0 + 24, YB - 30, z + 14, X1 - 24, YB - 22, z + 60);
  }
  a.box(X0 + 20, YF + 20, Z1 - 176, X1 - 20, YB - 20, Z1 - 160);                                // top frame
  for (const x of [X0 + 24, X1 - 24]) a.box(x - 12, YB - 36, Z1 - 160, x + 12, YB - 12, Z1 - 20);   // push handle uprights
  a.xcyl(X0 + 24, X1 - 24, YB - 24, Z1 - 20, 15, 10);
  a.box(X0 + 20, YF + 10, Z0 + ch + 36, X1 - 20, YF + 22, Z0 + ch + 90);                        // front stop
  a.rect(X0 + 24, YF + 24, X1 - 24, YB - 24, 'EQUIP-DETAIL'); for (let k = 0; k < 5; k++) a.line(X0 + 24, YF + 40 + ((D - 80) * k) / 4, X1 - 24, YF + 40 + ((D - 80) * k) / 4);
  a.log(`Added the casters, base frame, four posts, ${n} wire-mesh shelf levels with runners and back stops, a top frame and a push handle (plan and 3D).`);
}

function dispenser(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  a.box(X0 + 20, YF + 20, Z0, X1 - 20, YB - 20, 80);
  a.box(X0, YF + 40, Z0 + 80, X1, YB, Z1 - 560);                                                // body
  const rows = v.rows, cols = v.cols, bz1 = Z1 - 560 - 30, bz0 = Z0 + 110, ph = (bz1 - bz0) / rows, pw = (W - 60) / cols;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x0 = X0 + 30 + c * pw + 4, x1 = X0 + 30 + (c + 1) * pw - 4, z0 = bz0 + r * ph + 4, z1 = bz0 + (r + 1) * ph - 4; a.box(x0, YF + 20, z0, x1, YF + 40, z1); a.box(x0 + 20, YF + 12, z0 + (z1 - z0) * 0.55, x1 - 20, YF + 20, z0 + (z1 - z0) * 0.55 + 8); }
  a.box(X0 - 0, YF, Z1 - 590, X1, YB - 100, Z1 - 560);                                          // work surface
  a.box(X0 + 30, YB - 100, Z1 - 590, X1 - 30, YB, Z1 - 100);                                    // upper back cabinet
  a.box(X0 + 20, YB - 100, Z1 - 100, X1 - 20, YB, Z1);
  const sw = Math.min(520, W - 140);
  screenBox(a, cx - sw / 2, Z1 - 520, cx + sw / 2, Z1 - 200, YB - 100, 40);
  a.box(cx - 150, YF + 60, Z1 - 590 + 30, cx + 150, YF + 170, Z1 - 560 + 48);                    // keypad
  if (v.drawerOnly) { a.box(X0 + 30, YF + 10, Z0 + 90, X1 - 30, YF + 40, Z0 + 90 + 24); }
  a.rect(X0, YF + 40, X1, YB, 'EQUIP-DETAIL'); a.rect(cx - 150, YF + 60, cx + 150, YF + 170, 'EQUIP-DETAIL');
  a.log(`Added the plinth, a tall body with a ${cols} x ${rows} matrix of lidded pockets, a work surface with a keypad, an upper back cabinet and a screen (plan and 3D).`);
}

function warmcab(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  if (v.casters) { casters4(a, 50, 50, 110); a.box(X0 + 10, YF + 10, Z0 + 110, X1 - 10, YB - 10, Z0 + 140); }
  const fz = Z0 + (v.casters ? 140 : 70), t = 18;
  if (!v.casters) for (const x of [X0 + 40, X1 - 40]) for (const y of [YF + 40, YB - 40]) a.box(x - 24, y - 24, Z0, x + 24, y + 24, fz);
  a.box(X0, YF, fz, X1, YB, fz + t); a.box(X0, YF, Z1 - t, X1, YB, Z1); a.box(X0, YF, fz, X0 + t, YB, Z1); a.box(X1 - t, YF, fz, X1, YB, Z1); a.box(X0, YB - t, fz, X1, YB, Z1);
  const dz0 = fz + t + 20, dz1 = Z1 - 190;
  glassDoors(a, v.doors, dz0, dz1);
  const n = v.shelves, pitch = (dz1 - dz0) / n;
  for (let i = 0; i < n; i++) { const z = dz0 + i * pitch + 20; a.box(X0 + t, YF + 40, z, X1 - t, YB - t, z + 8); a.box(X0 + t + 30, YF + 70, z + 8, X1 - t - 30, YB - t - 20, z + 8 + Math.min(pitch - 60, 210)); }   // shelves with blanket stacks
  a.box(X0 + 20, YF + 8, dz1 + 12, X1 - 20, YF + 30, Z1 - 24);
  a.box(cx - 100, YF - 4, dz1 + 40, cx + 100, YF + 8, dz1 + 120);                               // display
  for (let i = 0; i < 3; i++) a.ycyl(YF - 4, YF + 8, cx - 150 + i * 150, dz1 + 150, 12, 8);
  a.rect(X0 + t, YF + 40, X1 - t, YB - t, 'EQUIP-DETAIL');
  a.log(`Added the ${v.casters ? 'casters' : 'feet'}, shell, ${v.doors === 1 ? 'a glazed door' : v.doors + ' glazed doors'}, ${n} shelves with blanket stacks, and a display with three control knobs (plan and 3D).`);
}

function wastebin(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const R = Math.min(W, D) / 2 - 6, cy = a.cy, bz = Z0 + 40, lz = Z1 - 70;
  if (v.round) {
    a.cyl(cx, cy, Z0, bz, R - 12, 18); a.cyl(cx, cy, bz, lz, R, 26);
    a.cyl(cx, cy, lz, lz + 42, R + 2, 26); a.cone(cx, cy, lz + 42, Z1, R, R - 40, 26);
    a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R - 40, 'EQUIP-DETAIL');
  } else {
    a.box(X0 + 14, YF + 14, Z0, X1 - 14, YB - 14, bz); a.box(X0, YF, bz, X1, YB, lz);
    a.box(X0 - 0, YF, lz, X1, YB, lz + 36); a.box(X0 + 20, YF + 20, lz + 36, X1 - 20, YB - 20, Z1);
    a.rect(X0 + 20, YF + 20, X1 - 20, YB - 20, 'EQUIP-DETAIL');
  }
  a.xcyl(cx - 25, cx + 25, v.round ? cy + R + 0 - 20 : YB - 10, lz + 20, 14, 8);                 // hinge
  const py = YF + 4;                                                                              // pedal
  a.box(cx - 70, py, Z0 + 30, cx + 70, py + 110, Z0 + 52);
  a.box(cx - 8, py + 60, Z0 + 40, cx + 8, v.round ? cy - R * 0.5 : YF + 40, lz - 30);           // linkage rod
  if (v.label) a.box(cx - 90, v.round ? cy - R - 0.01 : YF - 0.01, lz - 260, cx + 90, v.round ? cy - R + 0.5 : YF + 0.5, lz - 120);
  a.circ(cx, YF + 60, 50, 'EQUIP-HIDDEN');
  a.log(`Added the ${v.round ? 'round' : 'square'} body on a base, a hinged lid with a handle, a front foot pedal with a linkage rod${v.label ? ' and a label panel' : ''} (plan and 3D).`);
}

function sharps(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a; a.outline();
  const bz = Z0 + (v.mount === 'stand' ? Z1 - Z0 - 320 : (v.mount === 'cabinet' ? 0 : 0));
  if (v.mount === 'wall') {
    a.box(X0, YB - 16, Z0, X1, YB, Z1); a.box(X0 + 10, YB - 60, Z0 + 14, X1 - 10, YB - 16, Z0 + 40);
    a.box(X0 + 6, YF + 10, Z0 + 40, X1 - 6, YB - 60, Z1 - 80); a.box(X0 + 6, YF + 10, Z1 - 80, X1 - 6, YB - 60, Z1 - 58);
    slabY(a, X0 + 6, X1 - 6, YF + 10, Z1 - 70, YB - 60, Z1 - 20, 20); a.box(cx - 70, YF + 40, Z1 - 55, cx + 70, YF + 80, Z1 - 45);
    a.rect(X0 + 6, YF + 10, X1 - 6, YB - 60, 'EQUIP-DETAIL');
  } else if (v.mount === 'stand') {
    for (const x of [X0 + 30, X1 - 30]) for (const y of [YF + 30, YB - 30]) { a.caster(x, y, 100); a.circ(x, y, 22, 'EQUIP-HIDDEN'); a.box(x - 12, y - 12, Z0 + 100, x + 12, y + 12, bz); }
    a.box(X0 + 14, YF + 14, Z0 + 100, X1 - 14, YB - 14, Z0 + 130); a.box(X0 + 14, YF + 14, bz - 20, X1 - 14, YB - 14, bz);
    a.box(X0 + 20, YF + 20, bz, X1 - 20, YB - 20, Z1 - 60); slabY(a, X0 + 20, X1 - 20, YF + 20, Z1 - 60, YB - 20, Z1 - 10, 20);
    a.box(cx - 70, YF + 60, Z1 - 45, cx + 70, YF + 100, Z1 - 35); a.rect(X0 + 20, YF + 20, X1 - 20, YB - 20, 'EQUIP-DETAIL');
  } else {
    a.box(X0, YF + 20, Z0, X1, YB, Z1); a.box(X0 + 14, YF, Z0 + 14, X1 - 14, YF + 20, Z1 - 14); pull(a, 'lock', X1 - 60, Z0 + (Z1 - Z0) / 2, YF);
    a.box(cx - 80, YF - 6, Z1 - 90, cx + 80, YF + 0, Z1 - 60); a.arc(X0 + 14, YF, W - 28, 0, 90); a.line(X0 + 14, YF + 20, X1 - 14, YF + 20);
  }
  a.log(`Added the ${v.mount === 'wall' ? 'wall plate and bracket' : (v.mount === 'stand' ? 'four-caster stand' : 'locking cabinet door')}, the container body and a sloped lid with an opening slot (plan and 3D).`);
}

function suctioncart(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a;
  const { zb, top } = cart(a, { shelves: 2, caster: 100, handleH: 250, back: true, lip: 12, handle: false });
  const sz1 = zb + 30 + (top - zb - 60) / 2 + 14, sz2 = top - 30 + 14;
  a.box(X0 + 70, YF + 80, sz2, X1 - 70, YB - 80, sz2 + 170);                                    // pump housing
  a.box(X0 + 90, YF + 60, sz2 + 50, X1 - 90, YF + 80, sz2 + 150);
  dial(a, X0 + 150, YF + 60, sz2 + 110, 28, -1); a.xcyl(cx - 20, cx + 60, YF + 60, sz2 + 110, 12, 8);
  const n = v.cans, pitch = (W - 120) / n;
  for (let i = 0; i < n; i++) { const x = X0 + 60 + pitch * (i + 0.5); a.cyl(x, a.cy, sz1, sz1 + v.canH, Math.min(pitch / 2 - 10, 100), 18); a.cyl(x, a.cy, sz1 + v.canH, sz1 + v.canH + 24, Math.min(pitch / 2 - 6, 106), 18); a.circ(x, a.cy, Math.min(pitch / 2 - 10, 100), 'EQUIP-DETAIL'); }
  for (const x of [X0 + 40, X1 - 40]) a.box(x - 12, YB - 36, top, x + 12, YB - 12, Z1 - 30); a.xcyl(X0 + 40, X1 - 40, YB - 24, Z1 - 30, 15, 10);
  a.log(`Added the cart with casters, a pump housing with gauge dial and key, ${n} collection canister${n > 1 ? 's' : ''} with lids on the lower shelf and a push handle (plan and 3D).`);
}

const SP8 = [
  fam({ cat: SP, title: 'Generic sterile processing instrument drying cabinet', desc: (v) => `Cabinet on feet with ${v.doors === 1 ? 'a glazed door' : v.doors + ' glazed doors'}, ${v.shelves} shelves with instrument rails, a heater plenum and a display fascia.`,
    vs: [
      ['one door, 3 shelves, 24 x 24 x 72 in', 24, 24, 72, 0, { doors: 1, shelves: 3 }],
      ['one door, 4 shelves, 30 x 28 x 78 in', 30, 28, 78, 0, { doors: 1, shelves: 4 }],
      ['two doors, 4 shelves, 48 x 28 x 78 in', 48, 28, 78, 0, { doors: 2, shelves: 4 }],
      ['two doors, 5 shelves, 60 x 30 x 84 in', 60, 30, 84, 0, { doors: 2, shelves: 5 }] ], build: dryingcab }),
  fam({ cat: SP, title: 'Generic sterile processing loading carriage', desc: (v) => `Open wheeled carriage with a base frame, four posts, ${v.levels} wire-mesh shelf levels with runners and back stops, a top frame and a push handle.`,
    vs: [
      ['three levels, 20 x 30 in', 20, 30, 50, 0, { levels: 3 }],
      ['three levels, 24 x 36 in', 24, 36, 56, 0, { levels: 3 }],
      ['four levels, 24 x 36 in', 24, 36, 64, 0, { levels: 4 }],
      ['five levels, 30 x 40 in', 30, 40, 70, 0, { levels: 5 }] ], build: carriage }),
  fam({ cat: SP, title: 'Generic pharmacy automated dispensing cabinet', desc: (v) => `Tall dispensing cabinet with a plinth, a ${v.cols} x ${v.rows} matrix of lidded pockets, a work surface with a keypad, an upper back cabinet and a screen.`,
    vs: [
      ['two columns, 3 rows, 24 x 26 x 66 in', 24, 26, 66, 0, { cols: 2, rows: 3 }],
      ['three columns, 4 rows, 30 x 26 x 70 in', 30, 26, 70, 0, { cols: 3, rows: 4 }],
      ['four columns, 4 rows, 40 x 28 x 70 in', 40, 28, 70, 0, { cols: 4, rows: 4 }],
      ['five columns, 5 rows, 52 x 28 x 74 in', 52, 28, 74, 0, { cols: 5, rows: 5 }] ], build: dispenser }),
  fam({ cat: SP, title: 'Generic hospital blanket warming cabinet', desc: (v) => `Cabinet on ${v.casters ? 'casters' : 'feet'} with ${v.doors === 1 ? 'a glazed door' : v.doors + ' glazed doors'}, ${v.shelves} shelves with blanket stacks and a display with three control knobs.`,
    vs: [
      ['one door, 2 shelves, 24 x 24 x 54 in', 24, 24, 54, 0, { doors: 1, shelves: 2 }],
      ['one door, 3 shelves on casters, 26 x 26 x 66 in', 26, 26, 66, 0, { doors: 1, shelves: 3, casters: true }],
      ['two doors, 3 shelves, 40 x 26 x 66 in', 40, 26, 66, 0, { doors: 2, shelves: 3 }],
      ['two doors, 4 shelves on casters, 48 x 28 x 72 in', 48, 28, 72, 0, { doors: 2, shelves: 4, casters: true }] ], build: warmcab }),
  fam({ cat: SP, title: 'Generic hospital foot-pedal biohazard waste bin', desc: (v) => `${v.round ? 'Round' : 'Square'} bin on a base with a hinged lid and handle, a front foot pedal with a linkage rod${v.label ? ' and a label panel' : ''}.`,
    vs: [
      ['round, 12 gallon class', 15, 15, 26, 0, { round: true }],
      ['round, 23 gallon class with label', 18, 18, 32, 0, { round: true, label: true }],
      ['square, 20 gallon class', 17, 14, 32, 0, {}],
      ['square, 32 gallon class with label', 20, 17, 36, 0, { label: true }],
      ['round, 50 gallon class on base', 23, 23, 38, 0, { round: true, label: true }] ], build: wastebin }),
  fam({ cat: SP, title: 'Generic hospital sharps disposal container mount', desc: (v) => `Sharps container with ${v.mount === 'wall' ? 'a wall plate and bracket' : (v.mount === 'stand' ? 'a four-caster stand' : 'a locking cabinet door')}, a container body and a sloped lid with an opening slot.`,
    vs: [
      ['wall bracket, 1 gallon class', 8, 8, 10, 48, { mount: 'wall' }],
      ['wall bracket, 3 gallon class', 10, 10, 14, 48, { mount: 'wall' }],
      ['rolling stand, 8 gallon class', 16, 16, 40, 0, { mount: 'stand' }],
      ['locking wall cabinet, 5 gallon class', 14, 10, 18, 48, { mount: 'cabinet' }] ], build: sharps }),
  fam({ cat: SP, title: 'Generic hospital portable suction unit cart', desc: (v) => `Cart on casters with a pump housing with gauge dial and key, ${v.cans} collection canister${v.cans > 1 ? 's' : ''} with lids on the lower shelf and a push handle.`,
    vs: [
      ['one canister, 18 x 18 in', 18, 18, 40, 0, { cans: 1, canH: 270 }],
      ['two canisters, 22 x 18 in', 22, 18, 42, 0, { cans: 2, canH: 270 }],
      ['three canisters, 28 x 20 in', 28, 20, 44, 0, { cans: 3, canH: 300 }] ], build: suctioncart }),
];
export default [...PC8, ...(typeof SU8 !== "undefined" ? SU8 : []), ...(typeof IM8 !== "undefined" ? IM8 : []), ...(typeof LB8 !== "undefined" ? LB8 : []), ...(typeof SP8 !== "undefined" ? SP8 : [])];
