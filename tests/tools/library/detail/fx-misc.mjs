/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-misc.mjs - R9 box fix, slice "misc": foodservice equipment, kitchen casework, furniture, a lamp, a shelf, two pets and an agave.
 * One builder per TYPE, sized from the body box (a.W / a.D / a.H); the name picks variants. Original generic geometry, mm, z up, plan front at -Y.
 */
const mn = Math.min, mx = Math.max, PI = Math.PI;

// ---------- helpers ----------
function quad(a, p, q, r, s) { a.t.push([p, q, r], [p, r, s]); }
/** A closed frustum: bottom rectangle (b) at zb, top rectangle (t) at zt. r = [x0,y0,x1,y1]. */
function frustum(a, b, zb, t, zt) {
  const B = [[b[0], b[1], zb], [b[2], b[1], zb], [b[2], b[3], zb], [b[0], b[3], zb]];
  const T = [[t[0], t[1], zt], [t[2], t[1], zt], [t[2], t[3], zt], [t[0], t[3], zt]];
  quad(a, B[0], B[1], B[2], B[3]); quad(a, T[0], T[1], T[2], T[3]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a, B[i], B[j], T[j], T[i]); }
}
/** Extrude a convex outline given as [y,z] pairs along X from xa to xb. */
function extX(a, xa, xb, poly) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) {
    a.t.push([[xa, ...poly[0]], [xa, ...poly[i]], [xa, ...poly[i + 1]]], [[xb, ...poly[0]], [xb, ...poly[i + 1]], [xb, ...poly[i]]]);
  }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; quad(a, [xa, ...p], [xb, ...p], [xb, ...q], [xa, ...q]); }
}
/** A short rod between two points with round joints at the ends (no twist). */
function rod(a, p, q, r, seg = 8) { a.tube([p, q], [r, r], seg); }
function knobY(a, x, z, r, y) { a.ycyl(y - 18, y, x, z, r, 10); a.ycyl(y - 24, y - 18, x, z, r * 0.6, 8); }
function foot(a, x, y, h, r = 16) { a.cyl(x, y, a.Z0, a.Z0 + h, r, 10); a.cyl(x, y, a.Z0, a.Z0 + 6, r * 1.4, 10); }
function legs4(a, h, inset = 30, r = 20) {
  for (const x of [a.X0 + inset, a.X1 - inset]) for (const y of [a.YF + inset, a.YB - inset]) { a.cyl(x, y, a.Z0 + 14, a.Z0 + h, r, 10); a.cyl(x, y, a.Z0, a.Z0 + 14, r * 0.8, 8); a.circ(x, y, r, 'EQUIP-HIDDEN'); }
}
function louvers(a, x0, x1, z0, z1, y, pitch = 22) {
  for (let z = z0; z < z1 - 8; z += pitch) a.box(x0, y - 7, z, x1, y, z + 7);
}
/** A row of round rivet / screw heads on the face at y, along x. */
function rivets(a, x0, x1, y, z, pitch = 55, r = 5) { for (let x = x0; x <= x1 + 0.1; x += pitch) a.ycyl(y - 4, y, x, z, r, 6); }
/** A tall gooseneck / swing faucet on the deck at (x, y). */
function faucet(a, x, y, zt, h, reach) {
  a.cyl(x, y, zt, zt + 26, 26, 12);
  a.cyl(x, y, zt + 26, zt + h - 14, 11, 10);
  const top = zt + h - 14;
  rod(a, [x, y, top], [x, y - reach, top], 11, 10);
  a.ell(x, y, top, 12, 12, 12, 8, 6); a.ell(x, y - reach, top, 12, 12, 12, 8, 6);
  rod(a, [x, y - reach, top], [x, y - reach, top - 55], 13, 10);
  for (const s of [-1, 1]) { a.ycyl(y - 12, y + 12, x + s * 70, zt + 34, 8, 8); a.box(x + s * 70 - 22, y - 7, zt + 36, x + s * 70 + 22, y + 7, zt + 46); a.rect(x + s * 70 - 20, y - 8, x + s * 70 + 20, y + 8, 'EQUIP-DETAIL'); }
  a.circ(x, y, 22, 'EQUIP-DETAIL');
}
/** Slab with rectangular openings (holes sorted by x). */
function deck(a, x0, x1, y0, y1, zt, t, holes) {
  let cur = x0;
  for (const h of holes) {
    if (h.x0 > cur) a.box(cur, y0, zt - t, h.x0, y1, zt);
    a.box(h.x0, y0, zt - t, h.x1, h.y0, zt); a.box(h.x0, h.y1, zt - t, h.x1, y1, zt);
    cur = h.x1;
  }
  if (cur < x1) a.box(cur, y0, zt - t, x1, y1, zt);
}
/** An open bowl (thin walls + floor) inside the hole h, from zt down by depth, with a drain. */
function bowl(a, h, zt, depth, w = 6) {
  const zb = zt - depth;
  a.box(h.x0, h.y0, zb, h.x1, h.y1, zb + w);
  a.box(h.x0 - w, h.y0 - w, zb, h.x0, h.y1 + w, zt - 2).box(h.x1, h.y0 - w, zb, h.x1 + w, h.y1 + w, zt - 2);
  a.box(h.x0, h.y0 - w, zb, h.x1, h.y0, zt - 2).box(h.x0, h.y1, zb, h.x1, h.y1 + w, zt - 2);
  const cx = (h.x0 + h.x1) / 2, cy = (h.y0 + h.y1) / 2;
  a.cyl(cx, cy, zb + w, zb + w + 6, 38, 14); a.cyl(cx, cy, zb + w + 6, zb + w + 9, 12, 8);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * PI * 2; a.box(cx + Math.cos(t) * 22 - 3, cy + Math.sin(t) * 22 - 3, zb + w + 6, cx + Math.cos(t) * 22 + 3, cy + Math.sin(t) * 22 + 3, zb + w + 10); }
  a.rect(h.x0, h.y0, h.x1, h.y1, 'EQUIP-DETAIL'); a.circ(cx, cy, 38, 'EQUIP-DETAIL');
}

// ---------- sinks ----------
function sinkUnit(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const nb = /three|3-comp/i.test(name) ? 3 : /two|2-comp|twin/i.test(name) ? 2 : 1;
  const pot = /pot/i.test(name);
  const tall = H > 1000;
  const splash = tall ? 190 : 110, zt = Z1 - splash, t = 40;
  a.outline();
  const bowlW = nb === 1 ? W - 110 : mn(560, (W - 110) / nb);
  const rest = W - nb * bowlW, db = rest / 2 - 30;
  const bowlD = D - 150, depth = pot ? 330 : 280;
  const holes = [], start = X0 + (W - nb * bowlW) / 2;
  for (let i = 0; i < nb; i++) holes.push({ x0: start + i * bowlW + 12, x1: start + (i + 1) * bowlW - 12, y0: YF + 60, y1: YF + 60 + bowlD - 20 });
  if (nb === 1) { holes[0].x0 = X0 + 60; holes[0].x1 = X1 - 60; }
  deck(a, X0, X1, YF, YB, zt, t, holes);
  // roll rim at front and sides
  a.box(X0, YF - 8, zt - 30, X1, YF + 8, zt + 10);
  a.box(X0, YB - 22, zt, X1, YB, Z1);                                            // backsplash
  a.box(X0, YB - 22, zt, X0 + 22, YB, Z1).box(X1 - 22, YB - 22, zt, X1, YB, Z1);
  a.line(X0, YB - 22, X1, YB - 22);
  for (const h of holes) bowl(a, h, zt, depth);
  // drainboard ribs
  if (nb > 1 && db > 100) for (const [xa, xb] of [[X0 + 20, X0 + 20 + db], [X1 - 20 - db, X1 - 20]]) { for (let x = xa + 20; x < xb - 10; x += 30) a.box(x, YF + 40, zt, x + 8, YB - 50, zt + 4); a.rect(xa, YF + 40, xb, YB - 50, 'EQUIP-DETAIL'); }
  // legs, rails, undershelf
  const rr = 20;
  legs4(a, zt - t, 35, rr);
  const zr = Z0 + 160;
  for (const y of [YF + 35, YB - 35]) a.box(X0 + 35, y - 12, zr, X1 - 35, y + 12, zr + 24);
  for (const x of [X0 + 35, X1 - 35]) a.box(x - 12, YF + 35, zr, x + 12, YB - 35, zr + 24);
  if (pot || tall) { a.box(X0 + 40, YF + 40, zr + 24, X1 - 40, YB - 40, zr + 34); for (let x = X0 + 80; x < X1 - 60; x += 160) a.box(x, YF + 40, zr + 34, x + 6, YB - 40, zr + 52); }
  a.box(X0 + 35, YF + 35 - 12, zt - t - 30, X1 - 35, YF + 35 + 12, zt - t);
  // faucets
  if (nb === 1) faucet(a, a.cx, YB - 50, zt, mn(splash + 70, Z1 - zt + 70) - 4, mn(230, bowlD * 0.6));
  else for (let i = 0; i < nb - 1 + (nb === 2 ? 0 : 0); i++) { if (nb === 2 && i === 0) faucet(a, start + bowlW, YB - 50, zt, splash + 40, 260); }
  if (nb === 3) { faucet(a, start + bowlW, YB - 50, zt, splash + 40, 230); faucet(a, start + 2 * bowlW, YB - 50, zt, splash + 40, 230); }
  a.log(`Added ${nb} stainless bowl${nb > 1 ? 's' : ''} with drains, a gooseneck faucet, backsplash, legs, rails${pot || tall ? ' and an undershelf' : ''}.`);
}
function floorSink(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + 28);                                      // base flange
  const w = 36; a.box(X0, YF, Z0 + 28, X0 + w, YB, Z1).box(X1 - w, YF, Z0 + 28, X1, YB, Z1).box(X0 + w, YF, Z0 + 28, X1 - w, YF + w, Z1).box(X0 + w, YB - w, Z0 + 28, X1 - w, YB, Z1);
  a.box(X0 + w, YF + w, Z0 + 28, X1 - w, YB - w, Z0 + 40);              // basin floor
  const cx = a.cx, cy = a.cy;
  a.cyl(cx, cy, Z0 + 40, Z0 + 56, 70, 18); a.ell(cx, cy, Z0 + 56, 52, 52, 22, 14, 6);
  for (let x = X0 + w + 14; x < X1 - w - 10; x += 36) a.box(x, YF + w + 12, Z0 + 40, x + 8, YB - w - 12, Z0 + 46);
  for (let i = 0; i < 8; i++) { const t = i / 8 * PI * 2; a.cyl(cx + Math.cos(t) * 30, cy + Math.sin(t) * 30, Z0 + 56, Z0 + 76, 4, 6); }
  a.box(X0 - 0, YF, Z1 - 12, X1, YF + 14, Z1);
  a.rect(X0 + w, YF + w, X1 - w, YB - w, 'EQUIP-DETAIL'); a.circ(cx, cy, 70, 'EQUIP-DETAIL'); a.circ(cx, cy, 30, 'EQUIP-DETAIL');
  a.log('Added the receptor basin with curb, floor drain, dome strainer and grate.');
}
function mopSink(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const w = 80, zf = Z0 + H * 0.58;
  a.box(X0, YF, Z0, X1, YB, Z0 + 40);
  // side walls rise from the lowered front to the full-height back
  for (const [xa, xb] of [[X0, X0 + w], [X1 - w, X1]]) extX(a, xa, xb, [[YF, Z0 + 40], [YB, Z0 + 40], [YB, Z1], [YB - 200, Z1], [YF, zf]]);
  a.box(X0 + w, YF, Z0 + 40, X1 - w, YF + w, zf);                            // low front wall
  a.box(X0 + w, YB - w, Z0 + 40, X1 - w, YB, Z1);                             // back wall
  a.box(X0 + w, YF + w, Z0 + 40, X1 - w, YB - w, Z0 + 54);                    // floor
  a.box(X0 + w - 4, YF - 10, zf - 22, X1 - w + 4, YF + w + 10, zf);          // front rim cap
  for (const x of [X0 + w + 6, X1 - w - 6]) a.box(x - 12, YF + w + 4, Z0 + 54, x + 12, YF + w + 28, Z0 + 54 + 30);
  const cx = a.cx, cy = a.cy;
  a.cyl(cx, cy, Z0 + 54, Z0 + 64, 62, 18); a.ell(cx, cy, Z0 + 64, 44, 44, 14, 14, 6);
  for (let i = 0; i < 8; i++) { const t = i / 8 * PI * 2; a.cyl(cx + Math.cos(t) * 28, cy + Math.sin(t) * 28, Z0 + 66, Z0 + 76, 4, 6); }
  a.xcyl(X0 + w, X1 - w, YB - w - 6, Z1 - 30, 7, 8);                          // mop hanger rail
  for (let i = 0; i < 3; i++) a.cyl(X0 + w + 70 + i * (W - 2 * w - 140) / 2, YB - w - 6, Z1 - 70, Z1 - 30, 10, 8);
  for (const x of [X0 + w + 4, X1 - w - 4]) { a.cyl(x, YB - w - 6, Z1 - 40, Z1 - 20, 8, 8); }
  a.rect(X0 + w, YF + w, X1 - w, YB - w, 'EQUIP-DETAIL'); a.circ(cx, cy, 62, 'EQUIP-DETAIL');
  a.log('Added the floor-mounted mop basin: low front step, stepped side walls, drain with strainer, rim cap, mop hanger rail and corner guards.');
}
function handSink(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  a.box(X0 + 20, YF + 20, Z0, X1 - 20, YB - 20, Z0 + 14);                  // floor plate
  a.cyl(a.cx, YB - 70, Z0 + 14, Z0 + H * 0.78 - 38, 34, 14); a.cone(a.cx, YB - 70, Z0 + 14, Z0 + 40, 60, 34, 14);   // pedestal
  const zt = Z0 + H * 0.78;
  a.box(X0, YB - 30, zt - 6, X1, YB, Z1);                                  // backsplash
  const h = { x0: X0 + 36, x1: X1 - 36, y0: YF + 24, y1: YB - 70 };
  a.box(X0, YF, zt - 40, X1, YB, zt - 12);
  deck(a, X0, X1, YF, YB, zt, 14, [h]);
  bowl(a, h, zt, 130, 5);
  faucet(a, a.cx, YB - 48, zt, mn(Z1 - zt - 8, 120), mn(120, D * 0.4));
  a.box(a.cx - 40, YF + 30, zt - 40, a.cx + 40, YF + 36, zt - 14);
  a.rect(h.x0, h.y0, h.x1, h.y1, 'EQUIP-DETAIL');
  a.log('Added the floor-mounted hand sink: pedestal, basin, backsplash and a deck faucet.');
}
function prepDropIn(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const zt = Z0 + H * 0.5;
  const h = { x0: X0 + 36, x1: X1 - 36, y0: YF + 36, y1: YB - 70 };
  deck(a, X0, X1, YF, YB, zt, 14, [h]);
  a.box(X0, YF, zt - 14, X1, YF + 12, zt + 4).box(X0, YB - 12, zt - 14, X1, YB, zt + 4);
  bowl(a, { x0: h.x0, x1: h.x1, y0: h.y0, y1: h.y1 }, zt, H * 0.42, 5);
  a.box(X0 + 30, YF + 30, Z0, X0 + 36, YB - 30, zt - 14); a.box(X1 - 36, YF + 30, Z0, X1 - 30, YB - 30, zt - 14);
  faucet(a, a.cx, YB - 38, zt, Z1 - zt - 2, mn(150, D * 0.4));
  a.log('Added the drop-in bowl with rim flange, drain, strainer and a gooseneck faucet.');
}

// ---------- hoods ----------
function hood(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const island = /island/i.test(name), low = /low-profile/i.test(name), mua = /makeup/i.test(name);
  a.outline();
  const rim = 50;
  const ring = (inset = 0) => {
    a.box(X0, YF, Z0, X1, YF + 30, Z0 + rim).box(X0, YF + 30, Z0, X0 + 30, YB - (island ? 30 : 0), Z0 + rim).box(X1 - 30, YF + 30, Z0, X1, YB - (island ? 30 : 0), Z0 + rim);
    if (island) a.box(X0, YB - 30, Z0, X1, YB, Z0 + rim); else a.box(X0 + 30, YB - 30, Z0, X1 - 30, YB, Z0 + rim);
  };
  ring();
  const zc = Z0 + rim;
  if (low) {
    const zh = Z0 + H * 0.92;
    frustum(a, [X0 + 6, YF + 6, X1 - 6, YB], zc, [X0 + 40, YF + 70, X1 - 40, YB], zh);
    a.box(X0 + 40, YF + 70, zh, X1 - 40, YB, Z1 - 0.01 > zh ? zh + 6 : zh);
  } else if (mua) {
    const zh = Z0 + H * 0.55;
    frustum(a, [X0 + 6, YF + 230, X1 - 6, YB], zc, [X0 + W * 0.12, YF + 330, X1 - W * 0.12, YB], Z1 - 60);
    // supply plenum with perforated face on the front
    a.box(X0 + 6, YF, zc, X1 - 6, YF + 220, zh);
    for (let z = zc + 40; z < zh - 30; z += 36) for (let x = X0 + 40; x < X1 - 40; x += 44) a.box(x, YF - 5, z, x + 30, YF, z + 12);
    a.line(X0 + 6, YF + 220, X1 - 6, YF + 220, 'EQUIP-DETAIL');
    for (const x of [X0 + 60, X1 - 60]) a.cyl(x, YF + 110, zh, zh + 40, 18, 8);
  } else if (island) {
    const ins = W * 0.3;
    frustum(a, [X0 + 6, YF + 6, X1 - 6, YB - 6], zc, [X0 + ins, YF + ins, X1 - ins, YB - ins], Z0 + H * 0.78);
  } else {
    frustum(a, [X0 + 6, YF + 6, X1 - 6, YB], zc, [X0 + W * 0.1, YF + D * 0.5, X1 - W * 0.1, YB], Z0 + H * 0.78);
  }
  const zt = low ? Z0 + H * 0.92 : mua ? Z1 - 60 : Z0 + H * 0.78;
  // exhaust collars
  const n = W > 2200 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const cx = a.cx + (n === 1 ? 0 : (i ? 1 : -1) * W * 0.22);
    const cw = low ? 150 : 210, cd = low ? 130 : 180, cyb = island ? a.cy : YB - cd / 2 - 40;
    a.box(cx - cw, cyb - cd, zt, cx + cw, cyb + cd, Z1);
    a.box(cx - cw - 14, cyb - cd - 14, Z1 - 24, cx + cw + 14, cyb + cd + 14, Z1);
    a.rect(cx - cw, cyb - cd, cx + cw, cyb + cd, 'EQUIP-HIDDEN'); a.line(cx - cw, cyb - cd, cx + cw, cyb + cd, 'EQUIP-HIDDEN'); a.line(cx - cw, cyb + cd, cx + cw, cyb - cd, 'EQUIP-HIDDEN');
  }
  // lower-face details: filter bank, lights, grease cups (see from below), seam ribs on the slope, fire-suppression line
  const filt = Math.max(1, Math.floor((W - 160) / 500));
  for (let i = 0; i < filt && !island; i++) {
    const fi = W * 0.1 + 20, fw = (W - 2 * fi) / filt, x0 = X0 + fi + i * fw, x1 = x0 + fw - 14;
    a.box(x0, YB - 120, zc, x1, YB - 100, zc + (low ? 150 : 300));
    for (let z = zc + 20; z < zc + (low ? 140 : 290); z += 36) a.box(x0 + 8, YB - 124, z, x1 - 8, YB - 120, z + 8);
    a.rect(x0, YB - 120, x1, YB - 100, 'EQUIP-HIDDEN');
  }
  for (let i = 0; i < Math.max(2, Math.round(W / 700)); i++) { const x = X0 + W * (i + 0.5) / Math.max(2, Math.round(W / 700)); a.cyl(x, island ? a.cy : YF + 200, Z0 + rim - 12, Z0 + rim, 38, 12); a.circ(x, island ? a.cy : YF + 200, 38, 'EQUIP-HIDDEN'); }
  a.cyl(X0 + 40, YF + 6, Z0 + 4, Z0 + 20, 16, 8);
  a.xcyl(X0 + 14, X1 - 14, YF + 38, Z0 + 26, 7, 8);
  for (let i = 0; i < 5; i++) a.cyl(X0 + W * (i + 0.5) / 5, YF + 38, Z0 + 10, Z0 + 28, 7, 6);
  rivets(a, X0 + 30, X1 - 30, YF, Z0 + rim / 2, 50);
  if (island) rivets(a, X0 + 30, X1 - 30, YB, Z0 + rim / 2, 50);
  for (const [x, y] of [[X0 + 24, YF + 24], [X1 - 24, YF + 24], [X0 + 24, YB - 24], [X1 - 24, YB - 24]]) { a.cyl(x, y, Z0 + rim, Z1 - 4, 6, 8); a.ell(x, y, Z1 - 4, 11, 11, 7, 8, 5); a.circ(x, y, 6, 'EQUIP-DETAIL'); }
  a.line(X0 + 30, YF + 30, X1 - 30, YF + 30, 'EQUIP-DETAIL');
  a.log('Added the hood: rim lip, sloped canopy, exhaust collar(s), filter bank, lights and grease cups.');
}
function potRack(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const zf = Z1 - 70;
  const y1 = YF + 40, y2 = YB - 40, x1 = X0 + 50, x2 = X1 - 50;
  for (const y of [y1, y2]) rod(a, [x1, y, zf], [x2, y, zf], 12, 8);
  for (const x of [x1, x2]) rod(a, [x, y1, zf], [x, y2, zf], 12, 8);
  rod(a, [a.cx, y1, zf], [a.cx, y2, zf], 10, 8);
  rod(a, [x1, a.cy, zf], [x2, a.cy, zf], 10, 8);
  for (const [x, y] of [[x1, y1], [x2, y1], [x1, y2], [x2, y2]]) { a.ell(x, y, zf, 16, 16, 16, 8, 6); a.cyl(x, y, zf, Z1 - 2, 5, 6); }
  for (const [x, y] of [[x1, y1], [x2, y1], [x1, y2], [x2, y2]]) a.box(x - 30, y - 30, Z1 - 8, x + 30, y + 30, Z1);   // ceiling plates
  a.rect(X0 + 40, YF + 30, X1 - 40, YB - 30); a.line(a.cx, YF + 30, a.cx, YB - 30, 'EQUIP-DETAIL'); a.line(X0 + 40, a.cy, X1 - 40, a.cy, 'EQUIP-DETAIL');
  const hooks = Math.max(4, Math.round(W / 150));
  for (let i = 0; i < hooks; i++) {
    const x = X0 + 80 + (W - 160) * (i + 0.5) / hooks, y = i % 2 ? a.cy - 25 : a.cy + 25;
    const ln = 60 + (i % 3) * 20;
    a.cyl(x, y, zf - ln, zf, 3.5, 6);
    a.ell(x, y, zf, 9, 9, 7, 6, 4);
    // a pot or pan hangs from every hook
    const r = 80 + (i % 3) * 22, zp = zf - ln - 12;
    if (i % 2) { a.cyl(x, y, zp - 70 - (r > 95 ? 25 : 0), zp, r * 0.75, 16); a.cyl(x, y, zp - 5, zp, r * 0.8, 16); a.xcyl(x - r - 55, x - r * 0.75, y, zp - 20, 9, 8); }
    else { a.cyl(x, y, zp - 24, zp, r, 16); a.box(x - 12, y + r - 2, zp - 16, x + 12, y + r + 100, zp - 8); a.ell(x, y + r + 100, zp - 12, 12, 12, 6, 6, 4); }
    a.circ(x, y, r * 0.8, 'EQUIP-DETAIL');
  }
  a.log('Added the rectangular bar frame, four ceiling hangers and hooks with pots and pans hanging below.');
}

// ---------- cabinets ----------
/** A shaker-style front: raised frame + recessed panel on the face at y, with hinge barrels at hx. */
function shaker(a, x0, z0, x1, z1, y, hx) {
  const f = Math.min(34, (x1 - x0) / 4, (z1 - z0) / 4);
  a.frame(x0 + 12, z0 + 12, x1 - 12, z1 - 12, y - 6, y, f);
  a.box(x0 + 12 + f, y - 2, z0 + 12 + f, x1 - 12 - f, y, z1 - 12 - f);
  if (hx !== undefined) for (const z of [z0 + 50, (z0 + z1) / 2, z1 - 50]) { a.cyl(hx, y + 4, z - 22, z + 22, 5, 8); a.box(hx - 8, y, z - 22, hx + 8, y + 3, z + 22); }
}
function kitchenBase(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const toe = 100, topT = 38, zc = Z1 - topT;
  a.box(X0 + 10, YF + 75, Z0, X1 - 10, YB, Z0 + toe); a.line(X0, YF + 75, X1, YF + 75, 'EQUIP-HIDDEN');
  a.box(X0, YF + T0, Z0 + toe, X1, YB, zc);
  a.box(X0 - 6, YF - 12, zc, X1 + 0.01, YB, Z1);                 // countertop with front nose
  const fz0 = Z0 + toe + 3, fz1 = zc - 3;
  const pullBar = (x, z, v) => { if (v) { a.box(x - 5, YF - 36, z - 70, x + 5, YF - 22, z + 70); a.box(x - 5, YF - 24, z - 70, x + 5, YF, z - 62); a.box(x - 5, YF - 24, z + 62, x + 5, YF, z + 70); } else { a.box(x - 60, YF - 36, z - 5, x + 60, YF - 22, z + 5); a.box(x - 60, YF - 24, z - 5, x - 52, YF, z + 5); a.box(x + 52, YF - 24, z - 5, x + 60, YF, z + 5); } };
  if (/appliance garage/i.test(name)) {
    const dz = 150;
    a.box(X0 + 3, YF, fz1 - dz, X1 - 3, YF + T0, fz1); shaker(a, X0 + 3, fz1 - dz, X1 - 3, fz1, YF); pullBar(a.cx, fz1 - dz / 2, false);
    a.box(X0 + 3, YF + T0, fz0, X1 - 3, YB - 20, fz1 - dz - 4); a.frame(X0 + 3, fz0, X1 - 3, fz1 - dz - 4, YF - 10, YF + 4, 18);
    for (const x of [X0 + 3, X1 - 21]) { a.cyl(x + 9, YF - 4, fz0, fz1 - dz - 4, 4, 6); }
    a.box(X0 + 3, YF, fz0, X1 - 3, YF + 4, fz1 - dz - 4);
    for (let z = fz0 + 6; z < fz1 - dz - 14; z += 22) a.box(X0 + 8, YF - 6, z, X1 - 8, YF, z + 15);   // tambour slats
    a.box(X0 + 3, YF - 20, fz0 - 2, X1 - 3, YF, fz0 + 14);                                                // bottom pull lip
    for (const x of [X0 + 3, X1 - 3 - 6]) a.box(x, YF - 8, fz0, x + 6, YF, fz1 - dz - 4);
    a.rect(X0 + 10, YF, X1 - 10, YF + 6, 'EQUIP-DETAIL');
  } else if (/lazy/i.test(name)) {
    for (const [lx, rx] of [[X0 + 3, a.cx - 2], [a.cx + 2, X1 - 3]]) { a.box(lx, YF, fz0, rx, YF + T0, fz1); shaker(a, lx, fz0, rx, fz1, YF, lx < a.cx ? lx + 6 : rx - 6); }
    for (const z of [fz0 + 20, fz1 - 20]) { a.box(X0 + 20, YB - 60, z - 8, X1 - 20, YB - 8, z + 8); }
    a.box(a.cx - 3, YF, fz0, a.cx + 3, YF + T0, fz1);
    pullBar(a.cx - 40, (fz0 + fz1) / 2 + 100, true); pullBar(a.cx + 40, (fz0 + fz1) / 2 + 100, true);
    a.line(a.cx, YF + 50, a.cx, YF, 'EQUIP-DETAIL');
    a.circ(a.cx, a.cy, D * 0.4, 'EQUIP-HIDDEN'); a.circ(a.cx, a.cy, D * 0.12, 'EQUIP-HIDDEN');
  } else { // sink base
    const dz = 120;
    a.box(X0 + 3, YF, fz1 - dz, X1 - 3, YF + T0, fz1);
    a.line(X0 + 120, YF + 4, X1 - 120, YF + 4, 'EQUIP-DETAIL');
    for (const [lx, rx] of [[X0 + 3, a.cx - 2], [a.cx + 2, X1 - 3]]) { a.box(lx, YF, fz0, rx, YF + T0, fz1 - dz - 4); shaker(a, lx, fz0, rx, fz1 - dz - 4, YF, lx < a.cx ? lx + 6 : rx - 6); }
    shaker(a, X0 + 3, fz1 - dz, X1 - 3, fz1, YF); a.box(a.cx - 3, YF, fz0, a.cx + 3, YF + T0, fz1 - dz - 4);
    for (const x of [X0 + 90, X1 - 90]) a.box(x - 20, YB - 120, Z0 + toe, x + 20, YB - 40, Z0 + toe + 50);
    a.xcyl(X0 + 60, X1 - 60, YB - 60, Z0 + toe + 230, 6, 8);
    pullBar(a.cx - 40, (fz0 + fz1 - dz) / 2 + 100, true); pullBar(a.cx + 40, (fz0 + fz1 - dz) / 2 + 100, true);
    // sink bowl in the top (plan) and the supply stub behind
    a.rect(X0 + 90, YF + 70, X1 - 90, YB - 80, 'EQUIP-HIDDEN'); a.circ(a.cx, a.cy, 40, 'EQUIP-HIDDEN');
    a.box(X0 + 60, YF + 30, zc - 40, X1 - 60, YF + 70, zc);    // sink rail
    for (let i = 0; i < 2; i++) a.cyl(X0 + W * (0.3 + i * 0.4), YB - 40, Z0 + toe, zc, 7, 6);
  }
  a.log('Added a framed base cabinet: toe kick, countertop with nose, doors, drawer front and bar pulls.');
}
const T0 = 19;
function warmingDrawer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  a.box(X0, YF + 25, Z0 + 30, X1, YB, Z1);                         // carcass
  for (const x of [X0 + 40, X1 - 40]) for (const y of [YF + 60, YB - 40]) a.cyl(x, y, Z0, Z0 + 30, 16, 8);
  const zc = Z1 - 120;
  a.box(X0 + 10, YF - 4, zc, X1 - 10, YF + 25, Z1 - 8);            // control strip
  for (let i = 0; i < 3; i++) { const x = X0 + W * (0.2 + i * 0.3); knobY(a, x, zc + 56, 18, YF - 4); a.circ(x, YF - 14, 18, 'EQUIP-DETAIL'); }
  a.box(X0 + W - 150, YF - 8, zc + 40, X1 - 30, YF - 4, zc + 72);  // display
  const zd = Z0 + 40, z1 = zc - 8, h = (z1 - zd) / 2;
  for (let i = 0; i < 2; i++) { const zb = zd + i * h + 3, zu = zd + (i + 1) * h - 3; a.box(X0 + 10, YF - 8, zb, X1 - 10, YF + 20, zu); a.box(X0 + 40, YF - 14, zu - 36, X1 - 40, YF - 8, zu - 20); a.box(X0 + 40, YF - 30, zu - 38, X1 - 40, YF - 22, zu - 18); for (const x of [X0 + 40, X1 - 48]) a.box(x, YF - 30, zu - 38, x + 8, YF - 8, zu - 18); }
  a.line(X0 + 10, YF + 20, X1 - 10, YF + 20, 'EQUIP-DETAIL');
  a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP-HIDDEN');
  a.log('Added the built-in warming drawer: two stainless drawer fronts with handles, a control strip with knobs and a display.');
}

// ---------- hot, cold and prep equipment ----------
function wells(a, n, zt, y0, y1, depth, o = {}) {
  const { X0, X1, W } = a, bw = (W - 80) / n;
  for (let i = 0; i < n; i++) {
    const h = { x0: X0 + 40 + i * bw + 14, x1: X0 + 40 + (i + 1) * bw - 14, y0: y0 + 30, y1: y1 - 30 };
    deck(a, X0 + 40 + i * bw, X0 + 40 + (i + 1) * bw, y0, y1, zt, 20, [h]);
    a.box(h.x0, h.y0, zt - depth, h.x1, h.y1, zt - depth + 6);
    a.box(h.x0 - 5, h.y0 - 5, zt - depth, h.x0, h.y1 + 5, zt - 2).box(h.x1, h.y0 - 5, zt - depth, h.x1 + 5, h.y1 + 5, zt - 2);
    a.box(h.x0, h.y0 - 5, zt - depth, h.x1, h.y0, zt - 2).box(h.x0, h.y1, zt - depth, h.x1, h.y1 + 5, zt - 2);
    // food pan with handles
    const px0 = h.x0 + 10, px1 = h.x1 - 10, py0 = h.y0 + 10, py1 = h.y1 - 10, pz = zt - depth + 60;
    a.box(px0, py0, pz, px1, py1, pz + 5);
    a.box(px0 - 3, py0, pz, px0, py1, zt + 6).box(px1, py0, pz, px1 + 3, py1, zt + 6).box(px0, py0 - 3, pz, px1, py0, zt + 6).box(px0, py1, pz, px1, py1 + 3, zt + 6);
    a.box(px0 - 16, a.cy - 20 + (y0 + y1) / 2 - a.cy, zt + 2, px0 - 3, (y0 + y1) / 2 + 20, zt + 8); a.box(px1 + 3, (y0 + y1) / 2 - 20, zt + 2, px1 + 16, (y0 + y1) / 2 + 20, zt + 8);
    a.rect(h.x0, h.y0, h.x1, h.y1, 'EQUIP-DETAIL'); a.rect(px0, py0, px1, py1, 'EQUIP-DETAIL');
    if (o.food) { a.box(px0 + 14, py0 + 14, pz + 5, px1 - 14, py1 - 14, pz + 60); }
  }
}
function hotFoodUnit(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const counter = a.Z0 > 300, bain = /bain/i.test(name);
  a.outline();
  const n = /two|twin|bain-marie/i.test(name) ? 2 : 1;
  if (counter) {
    // drop-in unit, countertop: rim flange, wells, front control strip, drain
    a.box(X0, YF, Z1 - 24, X1, YB, Z1);                           // flange
    a.box(X0 + 30, YF + 30, Z0 + 20, X1 - 30, YB - 30, Z1 - 24);
    wells(a, n, Z1, YF, YB - 60, H - 100, { food: true });
    a.box(X0 + 12, YF - 6, Z0 + 40, X1 - 12, YF + 30, Z1 - 30);    // front control panel
    for (let i = 0; i < n; i++) { const x = X0 + W * (i + 0.5) / n; knobY(a, x, Z0 + H * 0.55, 20, YF - 6); a.circ(x, YF - 14, 20, 'EQUIP-DETAIL'); }
    a.cyl(X1 - 30, YF + 40, Z0, Z0 + 40, 12, 8);
    a.log('Added the drop-in unit: rim flange, hot wells with food pans, a front control panel with knobs and a drain.');
  } else {
    const zt = Z1 - 120, zb = Z0 + 190;
    legs4(a, zb - Z0, 28, 18);
    a.box(X0 + 10, YF + 20, zb, X1 - 10, YB - 10, zt - 20);        // body
    a.box(X0, YF, zt - 20, X1, YB, zt);
    wells(a, n, zt, YF, YB, 170, { food: true });
    a.box(X0, YB - 24, zt, X1, YB, Z1);                              // backsplash
    a.box(X0, YF - 14, zt - 70, X1, YF, zt + 4);                    // front rail
    // pull-out undershelf / front panel with knobs + drawer
    a.box(X0 + 20, YF + 8, zb + 30, X1 - 20, YF + 22, zt - 80);
    for (let i = 0; i < n; i++) { const x = X0 + W * (i + 0.5) / n; knobY(a, x, zt - 34, 18, YF - 14); a.circ(x, YF - 22, 18, 'EQUIP-DETAIL'); }
    a.box(X0 + 20, YF + 22, zb - 30 + 30, X1 - 20, YB - 20, zb + 24);  // undershelf
    a.log('Added the floor-standing hot food unit: legs, undershelf, hot wells with food pans, backsplash and knobs.');
  }
}
function broiler(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const stand = a.Z0 < 300;
  a.outline();
  let zb = Z0;
  if (stand) {
    zb = Z0 + H * 0.55;
    legs4(a, zb - Z0 - 40, 30, 20);
    a.box(X0 + 20, YF + 20, Z0 + 150, X1 - 20, YB - 20, Z0 + 164);                     // undershelf
    for (const y of [YF + 30, YB - 30]) a.box(X0 + 30, y - 12, zb - 70, X1 - 30, y + 12, zb - 40);
    for (const x of [X0 + 30, X1 - 30]) a.box(x - 12, YF + 30, zb - 70, x + 12, YB - 30, zb - 40);
  } else for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 50, YB - 50]) a.cyl(x, y, Z0, Z0 + 100, 24, 10);
  const bz0 = stand ? zb - 40 : Z0 + 100, bz1 = Z1 - H * 0.12;
  a.box(X0, YF, bz0, X1, YB, bz1);                                 // chassis
  // front panel + knobs + grease drawer
  a.box(X0 + 6, YF - 16, bz0 + 10, X1 - 6, YF, bz1 - 10);
  const kn = Math.round(W / 230);
  for (let i = 0; i < kn; i++) { const x = X0 + W * (i + 0.5) / kn; knobY(a, x, bz1 - 70, 24, YF - 16); a.circ(x, YF - 20, 24, 'EQUIP-DETAIL'); }
  a.box(X0 + 40, YF - 22, bz0 + 24, X1 - 40, YF - 16, bz0 + 66); a.box(X0 + 60, YF - 34, bz0 + 40, X1 - 60, YF - 22, bz0 + 52);
  // radiant grate: heavy bars sloped to the front, trough in front
  const gz = bz1;
  a.box(X0 + 12, YF + 20, gz - 10, X1 - 12, YB - 20, gz);
  const gb = Math.round(W / 56);
  for (let i = 0; i < gb; i++) { const x = X0 + 30 + (W - 60) * i / (gb - 1); a.box(x - 7, YF + 36, gz, x + 7, YB - 150, gz + 22); }
  for (const y of [YF + 40, a.cy - 40, YB - 160]) a.box(X0 + 20, y - 8, gz, X1 - 20, y + 8, gz + 10);
  for (let i = 0; i < kn; i++) { const x = X0 + W * (i + 0.5) / kn; a.box(x - W / kn / 2 + 12, YB - 140, gz, x + W / kn / 2 - 12, YB - 130, gz + 70); }
  a.box(X0, YF - 12, gz - 26, X1, YF + 20, gz + 6);                  // front trough
  // back riser with flue
  a.box(X0, YB - 90, gz, X1, YB, Z1 - 20);
  a.box(X0 + 6, YB - 100, Z1 - 80, X1 - 6, YB - 90, Z1 - 30);
  a.box(X0 + 20, YB - 110, Z1 - 34, X1 - 20, YB - 90, Z1);
  a.line(X0 + 12, YB - 150, X1 - 12, YB - 150, 'EQUIP-DETAIL');
  for (let i = 0; i < gb; i++) { const x = X0 + 30 + (W - 60) * i / (gb - 1); a.line(x, YF + 36, x, YB - 150, 'EQUIP-DETAIL'); }
  a.log(`Added the char broiler: heavy radiant grate, front trough, knobs, grease drawer, back riser${stand ? ', legs and an undershelf' : ' and feet'}.`);
}
function griddle(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const legH = 150, zt = Z1 - 120;
  for (const x of [X0 + 40, X1 - 40]) for (const y of [YF + 40, YB - 40]) { a.cyl(x, y, Z0, Z0 + legH, 24, 10); a.cyl(x, y, Z0, Z0 + 8, 34, 10); }
  a.box(X0, YF + 10, Z0 + legH, X1, YB, zt - 40);
  a.box(X0 + 6, YF - 16, Z0 + legH + 20, X1 - 6, YF + 10, zt - 40);
  const kn = Math.round(W / 300);
  for (let i = 0; i < kn; i++) { const x = X0 + W * (i + 0.5) / kn; knobY(a, x, Z0 + legH + 150, 26, YF - 16); a.circ(x, YF - 20, 26, 'EQUIP-DETAIL'); }
  a.box(X0, YF - 10, zt - 70, X1, YF + 10, zt);                    // pilot band
  a.box(X0 + 10, YF + 10, zt - 40, X1 - 10, YB - 20, zt - 12);      // plate support
  a.box(X0 + 6, YF + 70, zt - 12, X1 - 6, YB - 20, zt);             // steel griddle plate
  a.box(X0, YF + 70, zt, X0 + 24, YB, Z1).box(X1 - 24, YF + 70, zt, X1, YB, Z1);   // side splashes
  a.box(X0, YB - 22, zt, X1, YB, Z1);                               // backsplash
  a.box(X0 + 20, YF + 10, zt - 50, X1 - 20, YF + 60, zt - 12);     // grease trough
  a.box(X1 - 140, YF + 14, zt - 40, X1 - 40, YF + 58, zt - 12);
  a.box(X1 - 150, YF - 28, zt - 56, X1 - 30, YF + 10, zt - 6);     // grease drawer cup
  a.line(X0 + 6, YF + 70, X1 - 6, YF + 70, 'EQUIP-DETAIL'); a.rect(X1 - 140, YF + 14, X1 - 40, YF + 58, 'EQUIP-DETAIL');
  for (let i = 1; i < kn; i++) a.line(X0 + W * i / kn, YF + 70, X0 + W * i / kn, YB - 22, 'EQUIP-DETAIL');
  a.log('Added the flat-top griddle: plate with splashes, grease trough and cup, knobs on the front panel and four legs.');
}
function fryer(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const n = W > 600 || /twin/i.test(name) ? 2 : 1;
  a.outline();
  const zt = Z0 + H * 0.58;
  for (const x of [X0 + 36, X1 - 36]) for (const y of [YF + 36, YB - 36]) { a.cyl(x, y, Z0, Z0 + 150, 20, 10); a.cyl(x, y, Z0, Z0 + 8, 28, 10); }
  a.box(X0, YF + 10, Z0 + 150, X1, YB, zt);
  for (let i = 0; i < n; i++) { const xa = X0 + W * i / n + 6, xb = X0 + W * (i + 1) / n - 6; a.box(xa, YF - 4, Z0 + 170, xb, YF + 10, zt - 12); a.box(xa + 20, YF - 24, zt - 90, xb - 20, YF - 4, zt - 78); a.box(xa + 20, YF - 24, zt - 90, xa + 28, YF - 4, zt - 50); a.box(xb - 28, YF - 24, zt - 90, xb - 20, YF - 4, zt - 50); a.rect(xa + 20, YF - 24, xb - 20, YF - 4, 'EQUIP-DETAIL'); a.xcyl(xa + 30, xb - 30, YF - 30, Z0 + 230, 10, 8); a.cyl(xa + 30, YF - 30, Z0 + 230, Z0 + 270, 10, 8); a.cyl(xb - 30, YF - 30, Z0 + 230, Z0 + 270, 10, 8); }
  a.box(X0 - 0, YF, zt, X1, YB - 130, zt + 22);                      // frypot deck
  const bz = zt + 22;
  for (let i = 0; i < n; i++) {
    const xa = X0 + W * i / n + 30, xb = X0 + W * (i + 1) / n - 30, h = { x0: xa, x1: xb, y0: YF + 50, y1: YB - 150 };
    a.box(xa - 4, h.y0 - 4, bz, xa, h.y1 + 4, bz + 20).box(xb, h.y0 - 4, bz, xb + 4, h.y1 + 4, bz + 20).box(xa, h.y0 - 4, bz, xb, h.y0, bz + 20).box(xa, h.y1, bz, xb, h.y1 + 4, bz + 20);
    a.box(xa, h.y0, bz + 14, xb, h.y1, bz + 18);                         // oil surface
    // wire basket + long handle
    const bx0 = xa + 14, bx1 = xb - 14, by0 = h.y0 + 20, by1 = h.y1 - 20;
    for (const x of [bx0, bx1]) a.box(x - 2, by0, bz + 18, x + 2, by1, bz + 36);
    for (const y of [by0, by1]) a.box(bx0, y - 2, bz + 18, bx1, y + 2, bz + 36);
    for (let x = bx0 + 12; x < bx1 - 6; x += 22) a.box(x - 1.5, by0, bz + 18, x + 1.5, by1, bz + 20);
    rod(a, [(bx0 + bx1) / 2, by0, bz + 30], [(bx0 + bx1) / 2, YF + 10, bz + 40], 9, 8);
    a.ell((bx0 + bx1) / 2, YF + 10, bz + 40, 12, 12, 12, 8, 6);
    a.rect(h.x0, h.y0, h.x1, h.y1, 'EQUIP-DETAIL'); a.rect(bx0, by0, bx1, by1, 'EQUIP-DETAIL');
  }
  // back riser with control panel and flue
  a.box(X0, YB - 130, zt, X1, YB, Z1 - 30);
  const zp = zt + (Z1 - zt) * 0.45;
  a.box(X0 + 8, YB - 142, zp - 90, X1 - 8, YB - 130, zp + 90);
  for (let i = 0; i < n; i++) { const x = X0 + W * (i + 0.5) / n; a.box(x - 50, YB - 150, zp + 24, x + 50, YB - 142, zp + 60); for (const dx of [-26, 26]) knobY(a, x + dx, zp - 36, 14, YB - 142); }
  a.box(X0 + 20, YB - 120, Z1 - 30, X1 - 20, YB - 20, Z1);
  a.rect(X0 + 20, YB - 120, X1 - 20, YB - 20, 'EQUIP-HIDDEN');
  a.log(`Added the fryer: ${n} frypot${n > 1 ? 's' : ''} with wire baskets, front doors and drain valves, a control riser, flue and legs.`);
}
function coffee(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const twin = /twin/i.test(name);
  a.outline();
  const zb = Z0 + 10;
  a.box(X0 + 10, YF + 10, Z0 + 10, X1 - 10, YB - 10, Z0 + H * 0.2);  // base
  for (const x of [X0 + 30, X1 - 30]) for (const y of [YF + 30, YB - 30]) a.cyl(x, y, Z0, Z0 + 10, 10, 8);
  const n = twin ? 2 : 1, per = 2;
  const zu = Z0 + H * 0.22, zh = Z0 + H * 0.6;
  // warmer plates + decanters
  const slots = twin ? 4 : 2;
  for (let i = 0; i < slots; i++) {
    const x = X0 + W * (i + 0.5) / slots, y = YF + D * 0.28;
    a.cyl(x, y, Z0 + H * 0.2, Z0 + H * 0.23, W / slots * 0.4, 14);
    a.circ(x, y, W / slots * 0.4, 'EQUIP-DETAIL');
    // glass decanter: belly, neck, handle, lid
    const r = W / slots * 0.3;
    a.cone(x, y, Z0 + H * 0.23, Z0 + H * 0.36, r * 1.0, r * 1.1, 14);
    a.cone(x, y, Z0 + H * 0.36, Z0 + H * 0.42, r * 1.1, r * 0.78, 14);
    a.cone(x, y, Z0 + H * 0.42, Z0 + H * 0.46, r * 0.78, r * 0.7, 12);
    a.cyl(x, y, Z0 + H * 0.46, Z0 + H * 0.485, r * 0.78, 12);
    rod(a, [x + r * 0.9, y, Z0 + H * 0.4], [x + r * 1.3, y, Z0 + H * 0.34], 5, 6); rod(a, [x + r * 1.3, y, Z0 + H * 0.34], [x + r * 0.95, y, Z0 + H * 0.27], 5, 6);
  }
  // brew deck, funnels, spray head
  a.box(X0 + 6, YB - D * 0.55, Z0 + H * 0.5, X1 - 6, YB, Z1);                   // upper brewer body
  a.box(X0 + 6, YF + D * 0.1, zh + 10, X1 - 6, YB - D * 0.5, zh + 22);             // brew deck
  for (let i = 0; i < slots; i++) { const x = X0 + W * (i + 0.5) / slots; a.cone(x, YF + D * 0.28, zh - 6, zh + 10, W / slots * 0.1, W / slots * 0.2, 12); a.cyl(x, YF + D * 0.28, zh + 10, zh + 70, W / slots * 0.22, 14); a.box(x - W / slots * 0.22, YF + D * 0.28 - W / slots * 0.22, zh + 70, x + W / slots * 0.22, YF + D * 0.28 + W / slots * 0.22, zh + 76); a.circ(x, YF + D * 0.28, W / slots * 0.22, 'EQUIP-DETAIL'); }
  a.box(X0 + 20, YF + D * 0.1 - 6, Z0 + H * 0.74, X1 - 20, YB - D * 0.5, Z1 - 20);       // brewer front/top
  for (let i = 0; i < n; i++) { const x = X0 + W * (i + 0.5) / n; knobY(a, x, Z0 + H * 0.88, 16, YF + D * 0.1 - 6); a.box(x - 40, YF + D * 0.1 - 20, Z0 + H * 0.78, x + 40, YF + D * 0.1 - 6, Z0 + H * 0.82); }
  a.box(X0 + 20, YB - 20, Z0 + H * 0.2, X1 - 20, YB, Z0 + H * 0.5);             // reservoir
  a.rect(X0 + 6, YB - D * 0.55, X1 - 6, YB, 'EQUIP-DETAIL');
  a.log(`Added the brewer: warmer plates with ${slots} glass decanters, brew funnels, spray deck, control knobs and a reservoir.`);
}
function sodaDispenser(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  a.box(X0 + 6, YF + 60, Z0 + H * 0.42, X1 - 6, YB, Z1);            // tower body
  a.box(X0, YF, Z0, X1, YB, Z0 + 26);                               // drip tray base
  for (let x = X0 + 20; x < X1 - 20; x += 18) a.box(x, YF + 20, Z0 + 26, x + 8, YB - 160, Z0 + 32);   // grille
  a.box(X0 + 4, YF, Z0 + 26, X1 - 4, YF + 14, Z0 + 46).box(X0 + 4, YF + 14, Z0 + 26, X0 + 14, YB - 150, Z0 + 46).box(X1 - 14, YF + 14, Z0 + 26, X1 - 4, YB - 150, Z0 + 46);
  a.box(X0 + 20, YB - 160, Z0 + 26, X1 - 20, YB, Z0 + H * 0.42);     // upright
  const nv = 6, pw = (W - 60) / nv;
  a.box(X0 + 10, YF + 50, Z0 + H * 0.44, X1 - 10, YF + 62, Z0 + H * 0.75);                   // faceplate
  for (let i = 0; i < nv; i++) {
    const x = X0 + 30 + pw * (i + 0.5), z = Z0 + H * 0.52;
    a.cyl(x, YF + 40, z, z + 30, 12, 8); a.cone(x, YF + 36, z - 38, z, 5, 11, 8); a.box(x - 12, YF + 20, z + 20, x + 12, YF + 50, z + 34);
    a.box(x - 20, YF + 46, Z0 + H * 0.68, x + 20, YF + 50, Z0 + H * 0.74);                    // flavor label
    a.circ(x, YF + 38, 11, 'EQUIP-DETAIL');
  }
  a.box(X0 + 20, YF + 60, Z0 + H * 0.8, X1 - 20, YB - 10, Z1 - 4);                              // top shroud
  a.log('Added the 6-valve beverage head: valve nozzles with levers and flavor labels, grille drip tray and a tower body.');
}
function slicer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const r = H * 0.34, bx = X0 + W * 0.66, bz = Z0 + H * 0.6, by = YB - D * 0.3, zb = Z0 + H * 0.2;
  for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 50, YB - 50]) { a.cyl(x, y, Z0, Z0 + 28, 20, 10); }
  a.box(X0 + 20, YF + 30, Z0 + 22, X1 - 20, YB - 20, zb);                  // base
  // slanted motor housing behind the blade
  a.box(bx - r * 0.7, by + 10, zb, bx + r * 0.7, YB - 16, bz + r * 0.5);
  a.ell(bx, by + 40, bz, r * 0.75, 40, r * 0.8, 16, 8);
  // blade: disc facing the front, edge ring and hub; guard ring behind it
  a.ycyl(by - 6, by + 6, bx, bz, r, 36);
  a.ycyl(by - 12, by - 6, bx, bz, r * 0.32, 16);                           // hub
  a.ycyl(by - 14, by - 12, bx, bz, r * 0.16, 12);
  a.ycyl(by + 6, by + 24, bx, bz, r * 1.04, 36);                           // guard ring
  for (let k = 0; k < 10; k++) { const t = k / 10 * PI * 2; a.ycyl(by - 8, by - 6, bx + Math.cos(t) * r * 0.62, bz + Math.sin(t) * r * 0.62, r * 0.07, 8); }
  // gauge plate in front of the blade's left side, with knob
  a.box(bx - r * 1.1, by - 40, bz - r * 0.95, bx - r * 0.1, by - 16, bz + r * 0.95);
  a.ycyl(by - 70, by - 40, bx + r * 0.7, zb + 30, 22, 12);
  a.ycyl(by - 74, by - 70, bx + r * 0.7, zb + 30, 12, 8);
  // carriage: a sliding tray on a rail, with a food grip and arm
  a.box(X0 + 30, YF + 20, zb, bx - r * 1.1 - 10, by - 44, zb + 16);
  a.box(X0 + 40, YF + 40, zb + 16, bx - r * 1.1 - 20, by - 60, zb + 22);
  a.box(X0 + 40, YF + 40, zb + 22, X0 + 56, by - 60, zb + 150);
  a.box(X0 + 56, YF + 40, zb + 22, bx - r * 1.1 - 20, YF + 54, zb + 90);
  rod(a, [X0 + 100, by - 120, zb + 120], [X0 + 100, by - 120, Z1 - 20], 8, 8);
  a.box(X0 + 60, by - 150, Z1 - 40, X0 + 160, by - 90, Z1 - 12);
  a.cyl(bx + r * 1.05, by - 40, zb, zb + H * 0.08, 18, 10);                 // sharpener
  a.box(bx + r * 0.85, by - 70, zb + H * 0.08, bx + r * 1.25, by - 20, zb + H * 0.1);
  a.circ(bx, by, r, 'EQUIP'); a.rect(bx - r * 0.7, by + 10, bx + r * 0.7, YB - 16, 'EQUIP-HIDDEN');
  a.rect(X0 + 30, YF + 20, bx - r * 1.1 - 10, by - 44, 'EQUIP-DETAIL'); a.rect(bx - r * 1.1, by - 40, bx - r * 0.1, by - 16, 'EQUIP-DETAIL');
  a.log('Added the slicer: round blade with hub, guard ring and gauge plate, sliding carriage tray with food grip, motor housing, sharpener and thickness knob.');
}
function mixer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  a.box(X0 + 10, YF + 20, Z0, X1 - 10, YB - 10, Z0 + 55);                // base foot
  for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 50, YB - 30]) a.cyl(x, y, Z0, Z0 + 10, 24, 8);
  a.box(a.cx - W * 0.28, YB - D * 0.34, Z0 + 55, a.cx + W * 0.28, YB - 10, Z0 + H * 0.78);   // column
  a.ell(a.cx, YB - D * 0.34, Z0 + H * 0.88, W * 0.3, D * 0.34, H * 0.1, 18, 8);             // motor head
  a.box(a.cx - W * 0.3, YB - D * 0.4, Z0 + H * 0.78, a.cx + W * 0.3, YB - 10, Z0 + H * 0.92);
  const by = YB - D * 0.62, br = mn(W * 0.38, D * 0.27), bz = Z0 + H * 0.3;
  a.cone(a.cx, by, bz, bz + H * 0.34, br * 0.62, br, 20);                                      // bowl
  a.cyl(a.cx, by, bz - 14, bz, br * 0.5, 14);
  a.cone(a.cx, by, bz + H * 0.34, bz + H * 0.36, br, br * 1.06, 20);                           // rolled rim
  for (const s of [-1, 1]) { a.box(a.cx + s * (br * 0.6) - 12, YB - D * 0.62 + 10, bz - 4, a.cx + s * (br * 0.6) + 12, YB - D * 0.34, bz + 20); a.box(a.cx + s * (br + 6) - 8, by - 20, bz + 40, a.cx + s * (br + 6) + 8, by + 20, bz + 90); }
  a.box(a.cx - W * 0.2, YB - D * 0.42, bz - 4, a.cx + W * 0.2, YB - D * 0.34, bz + 20);
  // agitator: shaft + hook
  a.cyl(a.cx, by, Z0 + H * 0.5, Z0 + H * 0.8, 14, 10);
  rod(a, [a.cx, by, Z0 + H * 0.5], [a.cx + br * 0.25, by, Z0 + H * 0.36], 12, 8); rod(a, [a.cx + br * 0.25, by, Z0 + H * 0.36], [a.cx - br * 0.2, by, Z0 + H * 0.34], 11, 8);
  a.ell(a.cx + br * 0.25, by, Z0 + H * 0.36, 13, 13, 13, 8, 6);
  a.ycyl(YF + 10, YB - D * 0.62 - br, a.cx, Z0 + H * 0.88, 0.01, 4);
  a.ycyl(by - br * 0.8, by - br * 0.4, a.cx, Z0 + H * 0.86, 32, 12);                              // attachment hub
  // bowl-lift lever and speed lever
  rod(a, [a.cx + W * 0.28, YB - D * 0.42, Z0 + H * 0.5], [a.cx + W * 0.44, YB - D * 0.62, Z0 + H * 0.28], 9, 8);
  a.ell(a.cx + W * 0.44, YB - D * 0.62, Z0 + H * 0.28, 15, 15, 15, 8, 6);
  rod(a, [a.cx - W * 0.28, YB - D * 0.38, Z0 + H * 0.74], [a.cx - W * 0.44, YB - D * 0.5, Z0 + H * 0.66], 8, 8);
  a.ell(a.cx - W * 0.44, YB - D * 0.5, Z0 + H * 0.66, 13, 13, 13, 8, 6);
  a.circ(a.cx, by, br, 'EQUIP'); a.circ(a.cx, by, br * 0.62, 'EQUIP-DETAIL'); a.rect(a.cx - W * 0.28, YB - D * 0.34, a.cx + W * 0.28, YB - 10, 'EQUIP-HIDDEN');
  a.log('Added the planetary mixer: base foot, column, motor head, bowl with rim and support arms, hook agitator, attachment hub and levers.');
}
function iceBin(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const machine = /ice machine/i.test(name), modular = /modular/i.test(name);
  a.outline();
  const split = modular ? Z0 : machine ? Z0 + H * 0.45 : Z1;
  const legH = 150;
  if (!modular) {
    for (const x of [X0 + 36, X1 - 36]) for (const y of [YF + 36, YB - 36]) { a.cyl(x, y, Z0, Z0 + legH, 20, 10); a.cyl(x, y, Z0, Z0 + 8, 28, 10); }
    a.box(X0, YF, Z0 + legH, X1, YB, split - (machine ? 0 : 40));
    const nd = W > 1000 ? 2 : 1;
    const zt = machine ? split : Z1;
    for (let i = 0; i < nd; i++) { const xa = X0 + W * i / nd + 24, xb = X0 + W * (i + 1) / nd - 24; a.box(xa, YF - 10, Z0 + legH + 60, xb, YF, zt - 90); a.box(xa + 30, YF - 18, Z0 + legH + 90, xb - 30, YF - 10, Z0 + legH + 110); a.rect(xa, YF - 10, xb, YF, 'EQUIP-DETAIL'); }
    if (!machine) {
      for (let i = 0; i < nd; i++) { const xa = X0 + W * i / nd + 30, xb = X0 + W * (i + 1) / nd - 30; a.box(xa, YF + 40, Z1 - 40, xb, YB - 40, Z1 - 12); a.box(xa + 10, YF + 30, Z1 - 12, xb - 10, YF + 44, Z1 - 4); a.cyl((xa + xb) / 2, YF + 80, Z1 - 4, Z1, 20, 10); a.rect(xa, YF + 40, xb, YB - 40, 'EQUIP-DETAIL'); }
      a.box(X0, YF, Z1 - 40, X1, YB, Z1 - 36);
      a.box(X0 - 0, YB - 20, Z1 - 40, X1, YB, Z1);
      a.cyl(X1 - 30, YF + 60, Z0 + legH - 16, Z0 + legH, 12, 8);          // drain
      a.box(X0 + 10, YF - 4, Z0 + legH + 10, X1 - 10, YF, Z0 + legH + 24);
    }
    a.box(X0 - 0, YF - 14, split - (machine ? 0 : 60), X1, YB, split - (machine ? 0 : 40) + 0.01 > 0 ? split - (machine ? 0 : 40) + 4 : split);
  }
  if (machine || modular) {
    const z0 = split, z1 = Z1;
    a.box(X0 + 10, YF + 10, z0, X1 - 10, YB, z1 - 24);
    a.box(X0 + 4, YF + 4, z1 - 24, X1 - 4, YB, z1);                   // top cap
    // louvered front grille + service panel + control
    const gw = W * 0.6, gx0 = X0 + 40;
    a.box(gx0 - 6, YF + 0, z0 + 40, gx0 + gw + 6, YF + 10, z0 + (z1 - z0) * 0.5 - 4);
    louvers(a, gx0, gx0 + gw, z0 + 56, z0 + (z1 - z0) * 0.5 - 20, YF + 4, 18);
    a.box(X1 - 40 - W * 0.25, YF - 2, z0 + 40, X1 - 40, YF + 10, z0 + (z1 - z0) * 0.5);
    a.box(X0 + 20, YF - 6, z0 + (z1 - z0) * 0.55, X1 - 20, YF + 10, z1 - 40);
    a.box(X0 + 40, YF - 12, z1 - 100, X0 + 120, YF - 6, z1 - 62);
    for (let i = 0; i < 2; i++) knobY(a, X1 - 100 - i * 70, z1 - 80, 16, YF - 6);
    a.rect(X0 + 40, YF, X0 + 40 + gw, YF + 10, 'EQUIP-DETAIL');
    rivets(a, X0 + 30, X1 - 30, YF + 4, z1 - 12, 40); rivets(a, X0 + 30, X1 - 30, YF + 4, z0 + 14, 40);
    for (const x of [X0 + 10, X1 - 10]) for (let z = z0 + 40; z < z1 - 40; z += 24) a.box(x === X0 + 10 ? X0 - 6 : X1 - 4, YF + 40, z, x === X0 + 10 ? X0 + 4 : X1 + 6, YB - 100, z + 9);
    for (const x of [X0 + 6, X1 - 6]) a.cyl(x, YF + 20, Z0, z0 + 14, 0.0 + 8, 6);
    a.cyl(X1 - 70, YB + 0 - 14, z0 + 60, z0 + 160, 9, 8); a.cyl(X1 - 130, YB - 14, z0 + 60, z0 + 120, 12, 8);
  }
  a.log(`Added the ${machine ? 'ice machine' : modular ? 'modular ice machine' : 'ice bin'}: ${modular ? 'louvered front, service panel, control and cap' : 'legs, sliding doors with pulls, top opening with lid, scoop rail and drain'}${machine ? ' on a bin' : ''}.`);
}
function reachIn(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const hot = /heated|hot holding/i.test(name);
  const zb = Z0 + 120, zt = Z1 - 150;
  legs4(a, 120, 40, 22);
  a.box(X0, YF + 40, zb, X1, YB, zt);                                  // carcass shell
  a.box(X0, YF, Z1 - 150, X1, YB, Z1);                                 // header
  const nd = W > 800 ? 2 : 1;
  if (hot) {
    // solid-door tall cabinet with casters, control header and latches
    for (let i = 0; i < nd; i++) { const xa = X0 + W * i / nd + 4, xb = X0 + W * (i + 1) / nd - 4; a.box(xa, YF, zb + 20, xb, YF + 40, zt - 16); a.box(xa + 30, YF - 6, zb + 60, xb - 30, YF, zt - 60); a.rect(xa, YF, xb, YF + 40, 'EQUIP-DETAIL'); const hx = i < nd / 2 ? xb - 36 : xa + 36; a.box(hx - 8, YF - 44, a.Z0 + H * 0.4, hx + 8, YF - 32, a.Z0 + H * 0.4 + 330); a.box(hx - 8, YF - 36, a.Z0 + H * 0.4, hx + 8, YF, a.Z0 + H * 0.4 + 14); a.box(hx - 8, YF - 36, a.Z0 + H * 0.4 + 316, hx + 8, YF, a.Z0 + H * 0.4 + 330); a.line(hx, YF, hx, YF - 40, 'EQUIP-SWING'); }
    a.box(X0 + 20, YF - 10, Z1 - 130, X1 - 20, YF, Z1 - 20);
    for (let i = 0; i < 3; i++) knobY(a, X0 + W * (0.25 + i * 0.25), Z1 - 75, 18, YF - 10);
    for (let x = X0 + 70; x < X1 - 70; x += 36) a.box(x, YB - 6, Z1 - 150, x + 14, YB, Z1 - 20);
    for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 60, YB - 40]) { a.cyl(x, y, Z0, Z0 + 10, 24, 10); a.xcyl(x - 8, x + 8, y, Z0 + 28, 28, 10); a.cyl(x, y, Z0 + 28, Z0 + 120, 8, 8); }
    a.box(X0 - 0, YB, Z0 + H * 0.5, X1, YB, Z0 + H * 0.5 + 0.01);
    rod(a, [X0 + 30, YB - 20, Z0 + H * 0.78], [X0 + 30, YB + 0, Z0 + H * 0.78], 1, 4);
    a.box(X0 + 10, YB - 22, Z0 + H * 0.66, X1 - 10, YB, Z0 + H * 0.68);
    a.log('Added the hot holding cabinet: insulated solid doors with latch bars, a control header, vents and casters.');
    return;
  }
  // glass-door beverage cooler: frame, glass, shelves, bottles, lighted header, grille
  const gx0 = X0 + 14, gx1 = X1 - 14;
  a.box(X0, YF + 40, zb, X0 + 14, YB, zt).box(X1 - 14, YF + 40, zb, X1, YB, zt).box(X0, YB - 14, zb, X1, YB, zt);
  a.box(X0, YF + 40, zb, X1, YB, zb + 14).box(X0, YF + 40, zt - 14, X1, YB, zt);
  for (let k = 0; k < 5; k++) {
    const z = zb + 14 + (zt - zb - 28) * (k + 0.6) / 5.2;
    a.box(gx0, YF + 60, z, gx1, YB - 14, z + 6);
    for (let x = gx0 + 36; x < gx1 - 30; x += 56) { a.cyl(x, YF + 140, z + 6, z + 150, 22, 8); a.cone(x, YF + 140, z + 150, z + 190, 22, 9, 8); a.cyl(x, YF + 140, z + 190, z + 202, 10, 6); a.cyl(x, YF + 250, z + 6, z + 150, 22, 8); }
  }
  for (let i = 0; i < nd; i++) { const xa = X0 + W * i / nd + 4, xb = X0 + W * (i + 1) / nd - 4; a.frame(xa, zb + 4, xb, zt - 4, YF, YF + 40, 36); a.box(xa + 36, YF + 18, zb + 40, xb - 36, YF + 22, zt - 40); const hx = i < nd / 2 ? xb - 44 : xa + 44; a.box(hx - 7, YF - 36, zb + 300, hx + 7, YF - 24, zb + 900); a.box(hx - 7, YF - 28, zb + 300, hx + 7, YF, zb + 312); a.box(hx - 7, YF - 28, zb + 888, hx + 7, YF, zb + 900); a.rect(xa, YF, xb, YF + 40, 'EQUIP-DETAIL'); a.arc(i < nd / 2 ? xa : xb, YF, xb - xa, i < nd / 2 ? 270 : 180, i < nd / 2 ? 360 : 270); }
  a.box(X0 + 20, YF - 8, Z1 - 140, X1 - 20, YF, Z1 - 20);
  a.box(X0 + 4, YF + 40, Z0 + 14, X1 - 4, YF + 50, zb);
  louvers(a, X0 + 20, X1 - 20, Z0 + 20, zb - 12, YF + 44, 18);
  a.box(X0 + 6, YB - 4, zb, X1 - 6, YB, zt);
  a.log('Added the glass-door reach-in cooler: door frames and glazing, handles, shelves with bottles, a lit header, a front grille and legs.');
}
function displayCase(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const cold = /cold/i.test(name), counter = Z0 > 300;
  a.outline();
  let zb = Z0;
  if (!counter) {
    // refrigerated base
    legs4(a, 100, 36, 20);
    const zs = Z0 + H * 0.4;
    a.box(X0, YF + 20, Z0 + 100, X1, YB, zs);
    const nd = Math.max(2, Math.round(W / 560));
    for (let i = 0; i < nd; i++) { const xa = X0 + W * i / nd + 5, xb = X0 + W * (i + 1) / nd - 5; a.box(xa, YF, Z0 + 114, xb, YF + 20, zs - 16); a.box(xa + 30, YF - 5, Z0 + 150, xb - 30, YF, zs - 50); a.box(a.cx * 0 + (i < nd / 2 ? xb - 40 : xa + 40) - 5, YF - 30, zs - 150, (i < nd / 2 ? xb - 40 : xa + 40) + 5, YF - 18, zs - 40); a.rect(xa, YF, xb, YF + 20, 'EQUIP-DETAIL'); }
    a.box(X0 - 4, YF - 10, zs - 6, X1 + 0.01, YB, zs + 20);
    zb = zs + 20;
  } else {
    a.box(X0 + 6, YF + 30, Z0, X1 - 6, YB, Z0 + 90);
    zb = Z0 + 90;
    for (const x of [X0 + 50, X1 - 50]) a.cyl(x, YF + 40, Z0, Z0 + 10, 16, 8);
  }
  // glass case on the base: curved (stepped) front glass, end glass, shelf with pans, light bar
  const zt = Z1 - 40, fw = 28;
  a.box(X0, YF + 20, zb, X1, YB, zb + 20);                              // well tray
  for (let x = X0 + 60; x < X1 - 60; x += 220) { a.box(x, YF + 60, zb + 20, x + 190, YB - 140, zb + 70); a.box(x + 8, YF + 68, zb + 70, x + 182, YB - 148, zb + 110); a.rect(x, YF + 60, x + 190, YB - 140, 'EQUIP-DETAIL'); }
  const mid = zb + (zt - zb) * 0.5;
  a.box(X0 + 10, YF + 40, mid, X1 - 10, YB - 70, mid + 6);                     // shelf
  for (let x = X0 + 60; x < X1 - 60; x += 220) a.box(x, YF + 70, mid + 6, x + 180, YB - 100, mid + 40);
  for (let k = 0; k < 7; k++) { const t0 = k / 7, t1 = (k + 1) / 7; const y0 = YF + 14 + 90 * Math.sin(t0 * PI / 2) * 0 + 70 * Math.sin(t0 * PI / 2), z0 = zb + 20 + (zt - zb - 20) * (1 - Math.cos(t0 * PI / 2)) * 0.9; const y1 = YF + 14 + 70 * Math.sin(t1 * PI / 2), z1 = zb + 20 + (zt - zb - 20) * (1 - Math.cos(t1 * PI / 2)) * 0.9; a.box(X0 + fw, mn(y0, y1) - 1.5, mn(z0, z1), X1 - fw, mx(y0, y1) + 1.5, mx(z0, z1) + 1); }
  a.box(X0, YF + 14, zb + 20, X0 + fw, YB, zt).box(X1 - fw, YF + 14, zb + 20, X1, YB, zt);
  a.box(X0, YF + 14, zt - 26, X1, YB, Z1);                                  // canopy / light housing
  a.box(X0 + fw, YF + 14, zb + 20, X1 - fw, YF + 24, zb + 34);
  a.box(X0 + fw, YB - 20, zb + 20, X1 - fw, YB, zt);                         // back (rear doors not drawn solid)
  for (let x = X0 + fw + 60; x < X1 - fw - 60; x += 220) a.box(x, YF + 24, zt - 44, x + 100, YF + 34, zt - 26);
  if (cold) for (let i = 0; i < 2; i++) a.box(X0 + W * (0.25 + i * 0.5) - 120, YF - 4, zb + 20, X0 + W * (0.25 + i * 0.5) + 120, YF + 4, zb + 26);
  for (let x = X0 + 70; x < X1 - 60; x += 160) { a.cone(x, YF + 120, zt - 100, zt - 28, 12, 44, 12); a.cyl(x, YF + 120, zt - 112, zt - 100, 8, 8); }
  rivets(a, X0 + 40, X1 - 40, YF + 14, zt - 12, 60); rivets(a, X0 + 40, X1 - 40, YF + 14, zb + 34, 60);
  for (const x of [X0 + fw / 2, X1 - fw / 2]) for (let z = zb + 40; z < zt - 30; z += 70) a.cyl(x, YF + 40, z - 3, z + 3, 6, 6);
  for (let x = X0 + 70; x < X1 - 60; x += 220) a.box(x + 40, YF + 66, mid + 40, x + 140, YF + 70, mid + 62);
  a.line(X0, YF + 14, X1, YF + 14, 'EQUIP-DETAIL');
  a.log(`Added the ${cold ? 'refrigerated' : 'heated'} display case: ${counter ? 'counter base' : 'doored base cabinet'}, curved front glass, end panels, shelf with pans, canopy and lights.`);
}
function tallCabinet(a) { /* reserved */ }

// ---------- carts, shelving, racks ----------
function cart(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const zs = [Z0 + 150, Z0 + 440, Z0 + 730];
  for (const [x, y] of [[X0 + 30, YF + 30], [X1 - 30, YF + 30], [X0 + 30, YB - 30], [X1 - 30, YB - 30]]) { a.cyl(x, y, Z0 + 78, Z1 - 120, 14, 8); a.caster(x, y, 100); a.circ(x, y, 22, 'EQUIP-HIDDEN'); }
  for (const z of zs) {
    a.box(X0 + 10, YF + 10, z, X1 - 10, YB - 10, z + 14);
    a.box(X0 + 10, YF + 10, z + 14, X1 - 10, YF + 20, z + 34).box(X0 + 10, YB - 20, z + 14, X1 - 10, YB - 10, z + 34).box(X0 + 10, YF + 20, z + 14, X0 + 20, YB - 20, z + 34).box(X1 - 20, YF + 20, z + 14, X1 - 10, YB - 20, z + 34);
  }
  // push handle: loop at the back
  for (const x of [X0 + 30, X1 - 30]) { rod(a, [x, YB - 30, Z1 - 120], [x, YB - 30, Z1 - 30], 14, 8); }
  rod(a, [X0 + 30, YB - 30, Z1 - 30], [X1 - 30, YB - 30, Z1 - 30], 14, 8);
  a.ell(X0 + 30, YB - 30, Z1 - 30, 14, 14, 14, 8, 6); a.ell(X1 - 30, YB - 30, Z1 - 30, 14, 14, 14, 8, 6);
  // a few bus tubs on the tiers
  for (const z of [zs[1], zs[2]]) a.box(X0 + 70, YF + 90, z + 14, X1 - 70, YB - 130, z + 120);
  a.rect(X0 + 10, YF + 10, X1 - 10, YB - 10, 'EQUIP-DETAIL');
  a.log('Added the three-tier cart: tubular posts, lipped shelves, bus tubs, push handle and four casters.');
}
function wireShelf(a, x0, x1, y0, y1, z) {
  a.box(x0, y0, z, x1, y0 + 6, z + 8).box(x0, y1 - 6, z, x1, y1, z + 8).box(x0, y0, z, x0 + 6, y1, z + 8).box(x1 - 6, y0, z, x1, y1, z + 8);
  for (let x = x0 + 30; x < x1 - 20; x += 32) a.box(x, y0 + 6, z + 1, x + 4, y1 - 6, z + 6);
  for (const y of [y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.75]) a.box(x0 + 6, y - 3, z - 5, x1 - 6, y + 3, z + 1);
}
function wireUnit(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const tiers = 4, px = [X0 + 25, X1 - 25], py = [YF + 25, YB - 25];
  const zs = []; for (let i = 0; i < tiers; i++) zs.push(Z0 + 140 + (Z1 - Z0 - 160) * i / (tiers - 1) - (i === tiers - 1 ? 40 : 0));
  for (const x of px) for (const y of py) { a.cyl(x, y, Z0 + 18, Z1, 11, 8); a.cyl(x, y, Z0, Z0 + 18, 16, 8); a.circ(x, y, 12, 'EQUIP-HIDDEN'); }
  for (const z of zs) { wireShelf(a, X0 + 10, X1 - 10, YF + 10, YB - 10, z); for (const x of px) for (const y of py) a.cyl(x, y, z - 14, z + 12, 17, 8); }
  a.rect(X0 + 10, YF + 10, X1 - 10, YB - 10, 'EQUIP-DETAIL');
  for (let x = X0 + 40; x < X1 - 30; x += 64) a.line(x, YF + 10, x, YB - 10, 'EQUIP-DETAIL');
  a.log('Added the wire shelving: round posts with sleeve collars, four wire-grid shelves with cross rods and levelling feet.');
}
function canRack(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const tiers = 4, slope = 0.13;
  const zb = Z0 + 150, dz = (Z1 - 80 - zb) / tiers;
  const yF = YF + 20, yB = YB - 20;
  for (const x of [X0 + 18, X1 - 18]) {
    for (const [y, ztop] of [[yF + 18, Z1 - 40], [yB - 18, Z1]]) { a.cyl(x, y, Z0 + 10, ztop, 13, 8); a.cyl(x, y, Z0, Z0 + 10, 20, 8); }
    for (let i = 0; i < tiers; i++) { const z = zb + i * dz; rod(a, [x, yF + 18, z + 10], [x, yB - 18, z + 10 + (yB - yF - 36) * slope], 8, 6); }
    rod(a, [x, yF + 18, Z1 - 40], [x, yB - 18, Z1 - 4], 8, 6);
    rod(a, [x, yF + 18, Z0 + 110], [x, yB - 18, Z0 + 110], 8, 6);
  }
  a.xcyl(X0 + 18, X1 - 18, yF + 18, Z0 + 110, 8, 6); a.xcyl(X0 + 18, X1 - 18, yB - 18, Z0 + 110, 8, 6);
  const cols = Math.floor((W - 90) / 112), cw = (W - 90) / cols;
  for (let i = 0; i < tiers; i++) {
    const z = zb + i * dz, run = yB - yF - 20;
    extX(a, X0 + 30, X1 - 30, [[yF, z], [yB - 10, z + run * slope], [yB - 10, z + run * slope + 8], [yF, z + 8]]);
    a.box(X0 + 30, yF - 4, z, X1 - 30, yF + 8, z + 38);                  // front stop lip
    a.box(X0 + 30, yB - 16, z + run * slope, X1 - 30, yB - 10, z + run * slope + 140 > Z1 ? Z1 - 2 : z + run * slope + 70);   // back stop
    for (let c = 0; c < cols; c++) {
      const x0 = X0 + 45 + c * cw, x1 = x0 + cw - 4;
      for (let k = 0; k < 4; k++) {
        const y = yF + 14 + 38 + k * 77; if (y > yB - 60) break;
        a.xcyl(x0, x1, y, z + 8 + (y - yF) * slope + 38, 37, 8);
      }
    }
    a.line(X0 + 30, yF, X1 - 30, yF, 'EQUIP-DETAIL');
  }
  for (let c = 1; c < cols; c++) a.line(X0 + 45 + c * cw - 2, yF, X0 + 45 + c * cw - 2, yB, 'EQUIP-DETAIL');
  a.log('Added the gravity-feed can rack: tubular end frames, sloped shelves with front stop lips and rolling rows of cans.');
}

// ---------- furniture ----------
function coatRack(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const cx = a.cx, cy = a.cy, R = W / 2;
  a.cyl(cx, cy, Z0 + 28, Z1 - 40, 17, 12);
  a.ell(cx, cy, Z0 + 40, 36, 36, 36, 10, 6);
  // four splayed feet
  for (let i = 0; i < 4; i++) {
    const t = i * PI / 2 + PI / 4, c = Math.cos(t), s = Math.sin(t);
    rod(a, [cx, cy, Z0 + 40], [cx + c * (R - 20), cy + s * (R - 20), Z0 + 8], 15, 8);
    a.ell(cx + c * (R - 20), cy + s * (R - 20), Z0 + 14, 22, 22, 14, 8, 5);
    a.circ(cx + c * (R - 20), cy + s * (R - 20), 18, 'EQUIP-DETAIL');
  }
  // two tiers of hooks: arm out and up, with a ball tip
  for (const [z, n, L] of [[Z1 - 200, 4, R - 30], [Z1 - 340, 4, R - 50]]) {
    a.cyl(cx, cy, z - 20, z + 20, 28, 12);
    for (let i = 0; i < n; i++) {
      const t = i * 2 * PI / n + (z > Z1 - 250 ? 0 : PI / n), c = Math.cos(t), s = Math.sin(t);
      const p1 = [cx + c * L * 0.55, cy + s * L * 0.55, z + 4], p2 = [cx + c * L, cy + s * L, z + 60];
      rod(a, [cx + c * 20, cy + s * 20, z], p1, 8, 8); rod(a, p1, p2, 8, 8);
      a.ell(p1[0], p1[1], p1[2], 8, 8, 8, 6, 4); a.ell(p2[0], p2[1], p2[2], 14, 14, 14, 8, 6);
    }
  }
  a.ell(cx, cy, Z1 - 30, 28, 28, 30, 12, 6);
  a.cyl(cx, cy, Z1 - 70, Z1 - 55, 24, 12);
  a.circ(cx, cy, 18); a.circ(cx, cy, R - 20, 'EQUIP-DETAIL');
  for (let i = 0; i < 4; i++) { const t = i * PI / 2 + PI / 4; a.line(cx, cy, cx + Math.cos(t) * (R - 20), cy + Math.sin(t) * (R - 20), 'EQUIP-DETAIL'); }
  a.log('Added the freestanding coat rack: pole with a finial, four splayed feet and two tiers of curved hooks.');
}
function hallTree(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const sz = Z0 + 470, st = 45;
  // lower storage: side panels, shoe shelf, bench seat
  for (const x of [X0 + 10, X1 - 10 - 38]) a.box(x, YF + 10, Z0, x + 38, YB, sz);
  a.box(X0 + 48, YB - 30, Z0 + 60, X1 - 48, YB, sz);
  a.box(X0 + 48, YF + 20, Z0 + 180, X1 - 48, YB - 30, Z0 + 200);
  a.box(X0 + 48, YF + 20, Z0 + 60, X1 - 48, YB - 30, Z0 + 76);
  for (let x = X0 + 70; x < X1 - 110; x += 90) a.cone(x + 45, a.cy, Z0 + 76, Z0 + 150, 30, 12, 8);
  a.box(X0, YF, sz - st, X1, YB, sz);                                    // seat
  a.box(X0 + 8, YF - 8, sz, X1 - 8, YB - 20, sz + 40);                   // cushion
  a.box(X0 + 38, YF + 10, sz - st - 40, X1 - 38, YF + 28, sz - st);
  // upright back: two posts, mirror panel, hat shelf, hook rail
  const bx0 = X0 + 20, bx1 = X1 - 20;
  a.box(bx0, YB - 70, sz, bx0 + 60, YB - 8, Z1).box(bx1 - 60, YB - 70, sz, bx1, YB - 8, Z1);
  a.box(bx0 + 60, YB - 40, sz, bx1 - 60, YB - 8, Z1 - 150);
  a.frame(bx0 + 90, sz + 640, bx1 - 90, Z1 - 200, YB - 44, YB - 40, 40);
  a.box(bx0 + 130, YB - 42, sz + 680, bx1 - 130, YB - 39, Z1 - 240);
  a.box(X0, YB - 190, Z1 - 150, X1, YB, Z1 - 120);                        // hat shelf
  a.box(X0, YB - 190, Z1 - 120, X1, YB - 176, Z1 - 80);
  a.box(X0, YB - 190, Z1 - 150, X1, YB - 176, Z1 - 150 + 0.01);
  a.box(bx0 + 30, YB - 190, Z1 - 120, bx0 + 38, YB - 8, Z1 - 20); a.box(bx1 - 38, YB - 190, Z1 - 120, bx1 - 30, YB - 8, Z1 - 20);
  a.box(X0 + 6, YB - 80, Z1 - 140, X1 - 6, YB - 44, Z1 - 104);
  const rail = sz + 540, nh = 5;
  a.box(bx0 + 60, YB - 60, rail, bx1 - 60, YB - 40, rail + 70);
  for (let i = 0; i < nh; i++) { const x = bx0 + 110 + (bx1 - bx0 - 220) * i / (nh - 1); rod(a, [x, YB - 60, rail + 36], [x, YB - 130, rail + 36], 7, 8); rod(a, [x, YB - 130, rail + 36], [x, YB - 150, rail + 78], 7, 8); a.ell(x, YB - 150, rail + 78, 11, 11, 11, 8, 6); a.ell(x, YB - 130, rail + 36, 8, 8, 8, 6, 4); }
  // umbrella pot in the left side + drip tray
  a.rect(X0 + 10, YF + 10, X1 - 10, YB, 'EQUIP');
  a.rect(X0 + 60, YB - 190, X1 - 60, YB - 8, 'EQUIP-HIDDEN');
  a.line(X0 + 8, YF + 10, X1 - 8, YF + 10, 'EQUIP-DETAIL');
  a.log('Added the hall tree: storage bench with shoe shelf and cushion, mirrored back, hat shelf and a row of hooks.');
}
function floorLamp(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const cx = a.cx, cy = a.cy;
  a.cyl(cx, cy, Z0, Z0 + 16, W * 0.38, 28); a.cone(cx, cy, Z0 + 16, Z0 + 38, W * 0.38, W * 0.12, 28);
  a.cyl(cx, cy, Z0 + 38, Z0 + H * 0.66, 9, 10);
  a.ell(cx, cy, Z0 + H * 0.66, 15, 15, 15, 10, 6);
  // adjustable arm: lower arm rises to an elbow, upper arm angles out to the shade
  const el = [cx + W * 0.2, cy, Z0 + H * 0.82], tip = [cx + W * 0.36, cy, Z0 + H * 0.88];
  rod(a, [cx, cy, Z0 + H * 0.66], el, 7, 8); a.ell(el[0], el[1], el[2], 12, 12, 12, 8, 6);
  rod(a, el, tip, 6, 8);
  // conical shade over a bulb
  const sx = tip[0], sy = tip[1];
  a.cone(sx, sy, Z0 + H * 0.74, Z1 - 6, W * 0.38 * 0.78, W * 0.32 * 0.45, 24);
  a.cyl(sx, sy, Z1 - 6, Z1, 16, 12);
  a.ell(sx, sy, Z0 + H * 0.86, 24, 24, 30, 10, 6);
  a.cyl(sx, sy, Z0 + H * 0.74 - 2, Z0 + H * 0.74 + 4, 22, 10);
  // switch + cord
  a.cyl(cx, cy, Z0 + H * 0.5, Z0 + H * 0.52, 12, 8);
  rod(a, [cx - 14, cy, Z0 + H * 0.5], [cx - 70, cy, Z0 + H * 0.15], 2.5, 5); rod(a, [cx - 70, cy, Z0 + H * 0.15], [cx - W * 0.4, cy + 40, Z0 + 20], 2.5, 5);
  a.circ(cx, cy, W * 0.38); a.circ(cx, cy, 12, 'EQUIP-DETAIL'); a.circ(sx, sy, W * 0.38 * 0.78, 'EQUIP-DETAIL'); a.line(cx, cy, sx, sy, 'EQUIP-DETAIL');
  a.log('Added the reading floor lamp: weighted base, pole with switch and cord, jointed arm and a conical shade over a bulb.');
}
function roomDivider(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const n = 3, pw = W / n;
  for (let i = 0; i < n; i++) {
    const xa = X0 + i * pw + (i ? 6 : 0), xb = X0 + (i + 1) * pw - (i < n - 1 ? 6 : 0);
    const ya = i % 2 ? YF + 4 : YF + 6, yb = i % 2 ? YB - 6 : YB - 4;
    a.frame(xa, Z0 + 60, xb, Z1 - 4, ya, yb, 48);
    const xin = a.xcyl; a.box(xa + 48, (ya + yb) / 2 - 4, Z0 + 108, xb - 48, (ya + yb) / 2 + 4, Z1 - 52);     // fabric
    for (let z = Z0 + 108 + 120; z < Z1 - 52; z += 240) a.box(xa + 48, ya + 4, z, xb - 48, yb - 4, z + 6);        // rails
    a.box(xa + 30, ya, Z0 + 6, xa + 140, yb, Z0 + 60); a.box(xb - 140, ya, Z0 + 6, xb - 30, yb, Z0 + 60);          // feet
    a.rect(xa, ya, xb, yb);
    a.line(xa + 48, (ya + yb) / 2, xb - 48, (ya + yb) / 2, 'EQUIP-DETAIL');
    if (i < n - 1) for (const z of [Z0 + 240, (Z0 + Z1) / 2, Z1 - 240]) { a.cyl(xb + 3, (ya + yb) / 2, z - 55, z + 55, 9, 8); a.circ(xb + 3, (ya + yb) / 2, 9, 'EQUIP-DETAIL'); }
  }
  a.log('Added the three-panel folding screen: framed fabric panels, rails, hinge knuckles and splayed feet.');
}
function wallShelf(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const slim = H < 100;
  const t = slim ? mn(H - 8, 26) : 28;
  const zt = Z1;
  a.box(X0, YF, zt - t, X1, YB, zt);                                   // plank
  a.box(X0 + 2, YF - 2, zt - t, X1 - 2, YF, zt);                       // edge band
  a.box(X0 + 20, YB - 30, zt - t - (slim ? 0 : 60), X1 - 20, YB - 6, zt - t);   // wall cleat
  if (!slim) {
    const nb = Math.max(2, Math.round(W / 420) + 1);
    for (let i = 0; i < nb; i++) {
      const x = X0 + 60 + (W - 120) * i / (nb - 1);
      extX(a, x - 9, x + 9, [[YB - 10, zt - t], [YF + 20, zt - t], [YB - 10, Z0]]);          // gusset bracket
      a.box(x - 9, YB - 10, Z0, x + 9, YB, zt - t);
      a.ycyl(YB - 2, YB + 0.01 > YB ? YB : YB, x, Z0 + 30, 8, 8);
      a.line(x, YB - 10, x, YF + 20, 'EQUIP-HIDDEN');
      a.cyl(x, YB - 10, zt - t - 70, zt - t - 50, 10, 8);
    }
  } else {
    // slim floating shelf: hidden cleat shown dashed, front lip, screw caps
    for (let i = 0; i < 5; i++) a.ycyl(YB - 6, YB, X0 + 40 + (W - 80) * i / 4, zt - t / 2, 6, 8);
    a.box(X0 + 6, YF + 12, zt, X1 - 6, YF + 20, Z1 > zt ? Z1 : zt + 0.01);
    for (let i = 0; i < 6; i++) a.cyl(X0 + 60 + (W - 120) * i / 5, YF + 36, zt - t, zt - t + 0.01, 0.01, 3);
  }
  // a front lip and a back rail so the plank reads as a shelf, plus a bead along the edge
  a.box(X0, YB - 14, zt - t - 20, X1, YB, zt);
  a.xcyl(X0 + 6, X1 - 6, YF + 3, zt - t / 2, t * 0.5, 10);
  for (let x = X0 + 30; x < X1 - 20; x += 90) a.box(x, YF + 8, zt - t + 4, x + 3, YB - 30, zt - t + 6);
  for (let x = X0 + 30; x < X1 - 20; x += 90) a.box(x, YF + 8, zt - 6, x + 3, YB - 30, zt - 3);
  a.line(X0 + 20, YB - 30, X1 - 20, YB - 30, 'EQUIP-HIDDEN');
  a.line(X0, YF + 6, X1, YF + 6, 'EQUIP-DETAIL');
  for (let i = 0; i < 4; i++) a.circ(X0 + 40 + (W - 80) * i / 3, YB - 14, 6, 'EQUIP-DETAIL');
  a.log('Added the wall shelf: plank with edge band, wall cleat, gusset brackets and screw heads.');
}
function traySlide(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  a.outline();
  const zr = Z1 - 14, ys = [YF + 40, a.cy, YB - 40];
  const ps = [X0 + 30, X0 + W * 0.5, X1 - 30];
  for (const y of ys) { a.xcyl(X0, X1, y, zr, 14, 10); }
  for (const x of ps) {
    for (const y of [YF + 40, YB - 40]) { a.cyl(x, y, Z0 + 20, zr - 14, 15, 8); }
    a.box(x - 14, YF + 40, zr - 40, x + 14, YB - 40, zr - 28);
    for (const y of ys) a.box(x - 22, y - 22, zr - 30, x + 22, y + 22, zr - 14);
    a.box(x - 40, YF + 20, Z0, x + 40, YF + 60, Z0 + 20); a.box(x - 40, YB - 60, Z0, x + 40, YB - 20, Z0 + 20);
    a.circ(x, YF + 40, 16, 'EQUIP-HIDDEN'); a.circ(x, YB - 40, 16, 'EQUIP-HIDDEN');
  }
  a.xcyl(X0 + 30, X1 - 30, YF + 40, Z0 + 260, 10, 8); a.xcyl(X0 + 30, X1 - 30, YB - 40, Z0 + 260, 10, 8);
  for (const y of ys) a.line(X0, y, X1, y, 'EQUIP');
  a.ell(X0, a.cy, zr, 14, 14, 14, 8, 6); a.ell(X1, a.cy, zr, 14, 14, 14, 8, 6);
  a.log('Added the cafeteria tray slide: three tubular rails, bracket plates, post legs with feet and a lower rail.');
}

// ---------- pets and a plant ----------
function pet(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const dog = /dog/i.test(name), sit = /sitting/i.test(name);
  const ell = (x, y, z, rx, ry, rz, u = 14, v = 8) => a.ell(x, y, z, rx, ry, rz, u, v);
  a.ellp(cx, -D * 0.5, W * 0.4, D * 0.4);
  if (sit) {
    if (!dog) {
      ell(cx, -D * 0.24, Z0 + H * 0.22, W * 0.4, D * 0.2, H * 0.2);
      ell(cx, -D * 0.5, Z0 + H * 0.46, W * 0.28, D * 0.2, H * 0.4);
      ell(cx, -D * 0.68, Z0 + H * 0.4, W * 0.27, D * 0.13, H * 0.36);
      ell(cx, -D * 0.75, Z0 + H * 0.8, W * 0.26, D * 0.11, H * 0.14);
      ell(cx, -D * 0.87, Z0 + H * 0.74, W * 0.1, D * 0.06, H * 0.05, 10, 6);
      for (const s of [-1, 1]) {
        a.cone(cx + s * W * 0.16, -D * 0.7, Z0 + H * 0.88, Z0 + H * 0.99, W * 0.1, W * 0.01, 4);
        a.cyl(cx + s * W * 0.15, -D * 0.74, Z0 + H * 0.04, Z0 + H * 0.5, W * 0.06, 8);
        ell(cx + s * W * 0.15, -D * 0.79, Z0 + H * 0.03, W * 0.08, D * 0.07, H * 0.03, 10, 5);
        ell(cx + s * W * 0.27, -D * 0.4, Z0 + H * 0.04, W * 0.09, D * 0.13, H * 0.04, 10, 5);
        ell(cx + s * W * 0.07, -D * 0.82, Z0 + H * 0.76, W * 0.035, D * 0.02, H * 0.035, 6, 4);
      }
      const tp = [[cx + W * 0.2, -D * 0.1, Z0 + H * 0.06], [cx + W * 0.4, -D * 0.2, Z0 + H * 0.04], [cx + W * 0.42, -D * 0.5, Z0 + H * 0.035], [cx + W * 0.3, -D * 0.78, Z0 + H * 0.04]];
      for (let i = 0; i < 3; i++) rod(a, tp[i], tp[i + 1], 11 - i * 1.5, 8);
      for (const p of tp.slice(1, 3)) ell(p[0], p[1], p[2], 10, 10, 10, 8, 5);
      a.line(cx + W * 0.2, -D * 0.1, cx + W * 0.4, -D * 0.2); a.line(cx + W * 0.4, -D * 0.2, cx + W * 0.42, -D * 0.5); a.line(cx + W * 0.42, -D * 0.5, cx + W * 0.3, -D * 0.78);
    } else {
      ell(cx, -D * 0.3, Z0 + H * 0.2, W * 0.42, D * 0.28, H * 0.2);
      ell(cx, -D * 0.58, Z0 + H * 0.47, W * 0.3, D * 0.17, H * 0.36);
      ell(cx, -D * 0.62, Z0 + H * 0.72, W * 0.2, D * 0.1, H * 0.12);
      ell(cx, -D * 0.74, Z0 + H * 0.84, W * 0.27, D * 0.12, H * 0.12);
      ell(cx, -D * 0.9, Z0 + H * 0.8, W * 0.14, D * 0.09, H * 0.07, 12, 6);
      ell(cx, -D * 0.98, Z0 + H * 0.82, W * 0.06, D * 0.03, H * 0.035, 8, 5);
      for (const s of [-1, 1]) {
        ell(cx + s * W * 0.26, -D * 0.74, Z0 + H * 0.78, W * 0.07, D * 0.04, H * 0.14, 8, 6);       // floppy ear
        a.cyl(cx + s * W * 0.18, -D * 0.8, Z0 + H * 0.04, Z0 + H * 0.55, W * 0.07, 8);
        ell(cx + s * W * 0.18, -D * 0.84, Z0 + H * 0.025, W * 0.09, D * 0.07, H * 0.03, 10, 5);
        ell(cx + s * W * 0.34, -D * 0.38, Z0 + H * 0.04, W * 0.1, D * 0.17, H * 0.04, 10, 5);
        ell(cx + s * W * 0.08, -D * 0.89, Z0 + H * 0.87, W * 0.025, D * 0.015, H * 0.025, 6, 4);
      }
      const tp = [[cx + W * 0.1, -D * 0.06, Z0 + H * 0.04], [cx + W * 0.28, -D * 0.04, Z0 + H * 0.025], [cx + W * 0.4, -D * 0.12, Z0 + H * 0.03]];
      for (let i = 0; i < 2; i++) rod(a, tp[i], tp[i + 1], 14 - i * 2, 8);
      a.line(cx + W * 0.1, -D * 0.06, cx + W * 0.28, -D * 0.04); a.line(cx + W * 0.28, -D * 0.04, cx + W * 0.4, -D * 0.12);
      a.cyl(cx, -D * 0.77, Z0 + H * 0.67, Z0 + H * 0.69, W * 0.2, 14);   // collar
    }
    a.circ(cx, -D * 0.74, W * 0.2, 'EQUIP-DETAIL');
  } else {
    // standing dog
    ell(cx, -D * 0.5, Z0 + H * 0.58, W * 0.4, D * 0.3, H * 0.19);
    ell(cx, -D * 0.65, Z0 + H * 0.62, W * 0.42, D * 0.16, H * 0.22);
    ell(cx, -D * 0.28, Z0 + H * 0.58, W * 0.4, D * 0.14, H * 0.2);
    rod(a, [cx, -D * 0.78, Z0 + H * 0.66], [cx, -D * 0.88, Z0 + H * 0.82], W * 0.18, 10);
    ell(cx, -D * 0.9, Z0 + H * 0.86, W * 0.26, D * 0.08, H * 0.1);
    ell(cx, -D * 0.96, Z0 + H * 0.82, W * 0.12, D * 0.045, H * 0.06, 10, 6);
    ell(cx, -D * 0.995, Z0 + H * 0.835, W * 0.05, D * 0.012, H * 0.03, 8, 5);
    for (const s of [-1, 1]) {
      ell(cx + s * W * 0.27, -D * 0.89, Z0 + H * 0.84, W * 0.05, D * 0.04, H * 0.09, 8, 5);
      ell(cx + s * W * 0.08, -D * 0.945, Z0 + H * 0.89, W * 0.025, D * 0.015, H * 0.025, 6, 4);
      for (const [yy, ru, rl] of [[-D * 0.74, 0.1, 0.07], [-D * 0.24, 0.12, 0.07]]) {
        const lx = cx + s * W * 0.28;
        rod(a, [lx, yy, Z0 + H * 0.56], [lx, yy + (yy < -D * 0.5 ? 0 : D * 0.04), Z0 + H * 0.3], W * ru, 8);
        rod(a, [lx, yy + (yy < -D * 0.5 ? 0 : D * 0.04), Z0 + H * 0.3], [lx, yy, Z0 + H * 0.06], W * rl, 8);
        ell(lx, yy - D * 0.02, Z0 + H * 0.025, W * 0.09, D * 0.045, H * 0.03, 10, 5);
        a.circ(lx, yy - D * 0.02, W * 0.07, 'EQUIP-DETAIL');
      }
    }
    const tp = [[cx, -D * 0.15, Z0 + H * 0.66], [cx, -D * 0.045, Z0 + H * 0.78], [cx, -D * 0.03, Z0 + H * 0.93]];
    for (let i = 0; i < 2; i++) rod(a, tp[i], tp[i + 1], 15 - i * 4, 8);
    a.ell(tp[2][0], tp[2][1], tp[2][2], 10, 10, 10, 8, 5);
    a.cyl(cx, -D * 0.82, Z0 + H * 0.72, Z0 + H * 0.76, W * 0.2, 14);
  }
  a.log(`Added the ${dog ? 'dog' : 'cat'}: body, haunch and chest forms, head with ${dog ? 'floppy' : 'pointed'} ears and snout, legs with paws and a tail.`);
}
function agave(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const R = W / 2 - 12;
  a.cyl(cx, cy, Z0, Z0 + H * 0.14, 24, 12); a.cone(cx, cy, Z0 + H * 0.14, Z0 + H * 0.2, 24, 40, 12);
  a.ell(cx, cy, Z0 + H * 0.18, 70, 70, 46, 14, 6);
  const rings = [{ n: 10, reach: 0.95, rise: 0.46, zb: 0.12, droop: 0.9, phase: 0 }, { n: 10, reach: 0.74, rise: 0.66, zb: 0.17, droop: 0.65, phase: 0.5 }, { n: 8, reach: 0.5, rise: 0.84, zb: 0.22, droop: 0.4, phase: 0.25 }, { n: 6, reach: 0.28, rise: 0.98, zb: 0.28, droop: 0.2, phase: 0.6 }];
  for (const rg of rings) {
    for (let i = 0; i < rg.n; i++) {
      const t = (i + rg.phase) / rg.n * PI * 2, c = Math.cos(t), s = Math.sin(t);
      const hr = R * rg.reach, zb = Z0 + H * rg.zb, up = H * rg.rise - H * rg.zb;
      const pts = [];
      for (let k = 0; k <= 3; k++) { const u = k / 3; const d = 24 + (hr - 24) * (u ** 0.9); const z = zb + up * (u - rg.droop * 0.5 * u * u); pts.push([cx + c * d, cy + s * d, Math.min(z, Z1 - 4)]); }
      const rw = [30, 27, 18, 2.5];
      for (let k = 0; k < 3; k++) a.tube([pts[k], pts[k + 1]], [rw[k] * (rg.reach > 0.5 ? 1 : 0.8), rw[k + 1] * (rg.reach > 0.5 ? 1 : 0.8)], 6);
      a.ell(pts[1][0], pts[1][1], pts[1][2], 22, 22, 14, 6, 4);
    }
  }
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.5, 'EQUIP-DETAIL');
  for (let i = 0; i < 28; i++) { const t = i / 28 * PI * 2; a.line(cx + Math.cos(t) * 20, cy + Math.sin(t) * 20, cx + Math.cos(t) * R * (0.9 - (i % 3) * 0.2), cy + Math.sin(t) * R * (0.9 - (i % 3) * 0.2), 'EQUIP-DETAIL'); }
  a.log('Added the agave: a woody crown and four rings of tapered, arching leaves from tall centre spears to low drooping outer leaves.');
}

export default [
  [/agave/i, (a) => agave(a)],
  [/\b(cat|dog), (sitting|standing)/i, (a, n) => pet(a, n)],
  [/appliance garage|lazy susan|sink base/i, (a, n) => kitchenBase(a, n)],
  [/warming drawer/i, (a) => warmingDrawer(a)],
  [/pot rack/i, (a) => potRack(a)],
  [/hood/i, (a, n) => hood(a, n)],
  [/char ?broiler/i, (a, n) => broiler(a, n)],
  [/griddle/i, (a) => griddle(a)],
  [/fryer/i, (a, n) => fryer(a, n)],
  [/coffee brewer/i, (a, n) => coffee(a, n)],
  [/soda dispenser/i, (a) => sodaDispenser(a)],
  [/meat slicer/i, (a) => slicer(a)],
  [/mixer/i, (a) => mixer(a)],
  [/ice bin|ice machine/i, (a, n) => iceBin(a, n)],
  [/hot food unit|bain-marie/i, (a, n) => hotFoodUnit(a, n)],
  [/beverage cooler|heated cabinet|hot holding cabinet/i, (a, n) => reachIn(a, n)],
  [/display case/i, (a, n) => displayCase(a, n)],
  [/bussing cart/i, (a) => cart(a)],
  [/can rack/i, (a, n) => canRack(a, n)],
  [/wire shelving/i, (a, n) => wireUnit(a, n)],
  [/coat rack/i, (a) => coatRack(a)],
  [/hall tree/i, (a) => hallTree(a)],
  [/floor lamp/i, (a) => floorLamp(a)],
  [/room divider/i, (a) => roomDivider(a)],
  [/wall shelf/i, (a) => wallShelf(a)],
  [/tray slide/i, (a) => traySlide(a)],
  [/floor sink/i, (a) => floorSink(a)],
  [/mop sink/i, (a) => mopSink(a)],
  [/hand sink/i, (a) => handSink(a)],
  [/prep sink, drop-in/i, (a) => prepDropIn(a)],
  [/sink/i, (a, n) => sinkUnit(a, n)],
];
