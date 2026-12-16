/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-site5.mjs - real 3D and plan for the site5 slice of the box-fix pass (2026-12-16): precast barrier runs, shipping containers, stair towers,
 * wheel wash bays, road signs on post, stone patios and walls, storm manholes, swimming pools, temporary fences, tower crane mast bases,
 * traffic signal poles, transit shelters, trash receptacles, utility poles, vendor carts, walkways, wheel stops, windsocks, wood decks and fences.
 * One builder per type, sized from the body box. Generic shapes, original geometry.
 */
const PI = Math.PI, TAU = PI * 2, mn = Math.min, mx = Math.max;

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Convex outline extruded along an axis. axis z: pts [x,y]; y: pts [x,z]; x: pts [y,z]. */
function ext(a, pts, axis, lo, hi) {
  const P = (p, v) => (axis === 'z' ? [p[0], p[1], v] : axis === 'y' ? [p[0], v, p[1]] : [v, p[0], p[1]]);
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) a.t.push([P(pts[0], lo), P(pts[i + 1], lo), P(pts[i], lo)], [P(pts[0], hi), P(pts[i], hi), P(pts[i + 1], hi)]);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a.t.push([P(p, lo), P(q, lo), P(q, hi)], [P(p, lo), P(q, hi), P(p, hi)]); }
  return a;
}

/** Revolve a (radius, along-axis) profile about an axis through c. */
function lathe(a, prof, c, axis = 'z', seg = 20) {
  const pt = (r, t, th) => (axis === 'z' ? [c[0] + r * Math.cos(th), c[1] + r * Math.sin(th), c[2] + t] : axis === 'x' ? [c[0] + t, c[1] + r * Math.cos(th), c[2] + r * Math.sin(th)] : [c[0] + r * Math.cos(th), c[1] + t, c[2] + r * Math.sin(th)]);
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, t0] = prof[i], [r1, t1] = prof[i + 1];
    if (r0 < 1e-6 && r1 < 1e-6) continue;
    for (let k = 0; k < seg; k++) {
      const th0 = (k / seg) * TAU, th1 = ((k + 1) / seg) * TAU;
      const A = pt(r0, t0, th0), B = pt(r0, t0, th1), C = pt(r1, t1, th1), D = pt(r1, t1, th0);
      if (r0 < 1e-6) a.t.push([A, C, D]); else if (r1 < 1e-6) a.t.push([A, B, D]); else a.t.push([A, B, C], [A, C, D]);
    }
  }
  return a;
}

/** A bent bar from short straight pieces with round joints (no twist). */
function bar(a, pts, r, seg = 8) {
  for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], seg);
  for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, 8, 5);
  return a;
}

/** Relief lettering in the X-Z plane facing -Y. Each glyph is seven-segment style. cell h tall, 0.55h wide. */
const SEG = { a: [0, 1.86, 1, 2], b: [0.86, 1, 1, 2], c: [0.86, 0, 1, 1], d: [0, 0, 1, 0.14], e: [0, 0, 0.14, 1], f: [0, 1, 0.14, 2], g: [0, 0.93, 1, 1.07], v: [0.43, 0, 0.57, 2], w: [0.43, 1, 0.57, 2] };
const GLY = { S: 'afgcd', T: 'av', O: 'abcdef', P: 'abfge', E: 'afged', D: 'abcdef', L: 'def', I: 'adv', M: 'abcefw', Y: 'bcdfg', 0: 'abcdef', 5: 'afgcd' };
function text(a, str, cx, zc, h, y0, y1) {
  const w = h * 0.55, adv = w * 1.3, total = (str.length - 1) * adv + w;
  let x = cx - total / 2;
  for (const ch of str) {
    for (const s of GLY[ch] || '') { const [u0, v0, u1, v1] = SEG[s]; a.box(x + u0 * w, y0, zc - h / 2 + (v0 / 2) * h, x + u1 * w, y1, zc - h / 2 + (v1 / 2) * h); }
    x += adv;
  }
}

/* ---------------------------------------------------------------- precast barrier run */
function barrier(a) {
  const { X0, Z0, Z1, W, D, cy } = a;
  const n = mx(1, Math.round(W / 3000)), gap = 30, sl = (W - gap * (n - 1)) / n, top = Z1 - 40, hb = D / 2;
  const lv = [[0, 1], [0.07, 1], [0.12, 0.93], [0.2, 0.82], [0.3, 0.7], [0.4, 0.61], [0.52, 0.53], [0.66, 0.46], [0.82, 0.41], [1, 0.38]];
  for (let i = 0; i < n; i++) {
    const x0 = X0 + i * (sl + gap), x1 = x0 + sl;
    for (let k = 0; k < lv.length - 1; k++) {
      const za = Z0 + lv[k][0] * (top - Z0), zb = Z0 + lv[k + 1][0] * (top - Z0), wa = lv[k][1] * hb, wb = lv[k + 1][1] * hb;
      ext(a, [[cy - wa, za], [cy + wa, za], [cy + wb, zb], [cy - wb, zb]], 'x', x0, x1);
    }
    for (const f of [0.2, 0.8]) {   // lifting loops, standing on the top
      const x = x0 + sl * f;
      bar(a, [[x, cy - 55, top - 20], [x, cy - 55, Z1 - 12], [x, cy + 55, Z1 - 12], [x, cy + 55, top - 20]], 13, 8);
    }
    for (const dx of [0.35, 0.65]) a.box(x0 + sl * dx - 14, cy - hb * 0.9, Z0, x0 + sl * dx + 14, cy - hb * 0.9 + 16, Z0 + 30);   // fork slots in the toe (relief)
    a.box(x0 + 40, cy - 25, top, x0 + 140, cy + 25, top + 8);   // reflector tab
    a.rect(x0, cy - hb, x1, cy + hb);
    a.rect(x0, cy - hb * 0.38, x1, cy + hb * 0.38, 'EQUIP-DETAIL');
    a.circ(x0 + sl * 0.2, cy, 14, 'EQUIP-DETAIL'); a.circ(x0 + sl * 0.8, cy, 14, 'EQUIP-DETAIL');
    if (i < n - 1) {   // connector plate and pin across the joint
      a.box(x1 - 70, cy - 50, top, x1 + gap + 70, cy + 50, top + 10);
      a.cyl(x1 + gap / 2, cy, Z0 + (top - Z0) * 0.25, top + 10, 11, 8);
      a.cyl(x1 + gap / 2, cy, Z0 + (top - Z0) * 0.25, Z0 + (top - Z0) * 0.25 + 8, 20, 10);
      a.line(x1 + gap / 2, cy - hb, x1 + gap / 2, cy + hb, 'EQUIP-HIDDEN');
    }
  }
  a.log(`Added ${n} precast safety-shape barrier segments with the stepped profile, lifting loops, joint plates and pins, fork slots and reflector tabs (plan and 3D).`);
}

/* ---------------------------------------------------------------- shipping container */
function container(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const cs = 160, pitch = 120, rw = 70;
  // base frame
  a.box(X0, YF, Z0, X1, YF + 120, Z0 + 150); a.box(X0, YB - 120, Z0, X1, YB, Z0 + 150);
  for (let x = X0 + 250; x < X1 - 200; x += 330) a.box(x, YF + 120, Z0 + 40, x + 60, YB - 120, Z0 + 120);   // cross members
  a.box(X0 + 20, YF + 120, Z0 + 120, X1 - 20, YB - 120, Z0 + 150);   // floor
  if (W < 7000) for (const fx of [X0 + W * 0.22, X0 + W * 0.62]) { a.box(fx, YF, Z0 + 20, fx + 360, YF + 120, Z0 + 130); a.box(fx, YB - 120, Z0 + 20, fx + 360, YB, Z0 + 130); }   // fork pockets
  // side walls (valley plate + ribs) and ends
  const wz0 = Z0 + 150, wz1 = Z1 - 130;
  for (const [yv, yo, yw] of [[YF + 30, YF, YF + 36], [YB - 36, YB, YB - 30]]) {
    a.box(X0 + 20, yv, wz0, X1 - 20, yw, wz1);
    for (let x = X0 + 90; x < X1 - 90; x += pitch) a.box(x, yo, wz0 + 10, x + rw, yo + 30, wz1 - 10);
  }
  for (let y = YF + 160; y < YB - 160; y += 150) a.box(X0, y, wz0 + 10, X0 + 30, y + 90, wz1 - 10);   // blank end ribs
  a.box(X0 + 10, YF + 36, wz0, X0 + 36, YB - 36, wz1);
  // roof
  a.box(X0 + 20, YF + 110, Z1 - 30, X1 - 20, YB - 110, Z1 - 24);
  for (let x = X0 + 160; x < X1 - 160; x += 150) a.box(x, YF + 130, Z1 - 24, x + 90, YB - 130, Z1);
  a.box(X0, YF, Z1 - 130, X1, YF + 110, Z1); a.box(X0, YB - 110, Z1 - 130, X1, YB, Z1);   // top side rails
  a.box(X0, YF, Z1 - 130, X0 + cs, YB, Z1); a.box(X1 - cs, YF, Z1 - 130, X1, YB, Z1);    // top end rails
  // door end
  a.box(X1 - 90, YF + 110, Z0 + 150, X1, YB - 110, Z0 + 190);   // threshold
  a.box(X1 - 90, YF + 110, Z1 - 190, X1, YB - 110, Z1 - 130);   // header
  for (const [ya, yb, hing] of [[YF + 120, cy - 3, YF + 120], [cy + 3, YB - 120, YB - 120]]) {
    a.box(X1 - 50, ya, Z0 + 190, X1 - 44, yb, Z1 - 190);
    for (let y = ya + 30; y < yb - 90; y += 110) a.box(X1 - 44, y, Z0 + 200, X1 - 2, y + 62, Z1 - 200);
    const lx = [ya + (yb - ya) * 0.22, ya + (yb - ya) * 0.4, ya + (yb - ya) * 0.6, ya + (yb - ya) * 0.78];
    const rods = hing === YF + 120 ? [lx[2], lx[3]] : [lx[0], lx[1]];
    for (const y of rods) { a.cyl(X1 + 6, y, Z0 + 170, Z1 - 170, 14, 8); a.box(X1 - 2, y - 28, Z0 + 150, X1 + 24, y + 28, Z0 + 230); a.box(X1 - 2, y - 28, Z1 - 230, X1 + 24, y + 28, Z1 - 150); }
    a.box(X1 + 2, rods[0] - 70, Z0 + 1050, X1 + 40, rods[0] + 70, Z0 + 1090);   // handle
    for (const z of [Z0 + 500, Z1 / 2 + Z0 / 2 + 500, Z1 - 500]) a.ycyl(hing - 12, hing + 12, X1 - 20, z, 18, 8);   // hinge pins
  }
  for (const x of [X0, X1 - cs]) for (const y of [YF, YB - cs]) for (const z of [Z0, Z1 - cs]) a.box(x, y, z, x + cs, y + cs, z + cs);   // corner castings
  a.rect(X0, YF, X1, YB);
  for (let x = X0 + 600; x < X1 - 300; x += 600) a.line(x, YF + 130, x, YB - 130, 'EQUIP-DETAIL');
  a.line(X1 - 12, YF + 120, X1 - 12, YB - 120); a.line(X1, cy, X1 - 90, cy);
  const lw = (D - 240) / 2;
  a.line(X1, YF + 120, X1 + lw, YF + 120, 'EQUIP-SWING'); a.arc(X1, YF + 120, lw, 0, 90);
  a.line(X1, YB - 120, X1 + lw, YB - 120, 'EQUIP-SWING'); a.arc(X1, YB - 120, lw, 270, 360);
  a.log('Added the corrugated walls, roof and end wall, base frame with cross members and fork pockets, corner castings, and the double doors with locking rods, handles and hinges (plan and 3D).');
}

/* ---------------------------------------------------------------- scaffold stair tower */
function stairTower(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const rail = 1000, zt = H - rail, nF = mx(1, Math.ceil(zt / 1700)), rise = zt / nF;
  const land = 750, fl = W - 2 * land, sw = D / 2 - 90, R = 21;
  const yFa = [YF + 70, YF + 70 + sw], yBa = [YB - 70 - sw, YB - 70];   // front strip, back strip
  const xs0 = X0 + land, xs1 = X1 - land;
  const endOf = (i) => (i % 2 === 0 ? 'R' : 'L');   // flight i ends at which end
  // posts
  const postTop = { L: 0, R: 0 };
  for (let k = 1; k <= nF; k++) { const end = endOf(k - 1); postTop[end] = mx(postTop[end], Z0 + k * rise + rail); }
  for (const end of ['L', 'R']) {
    if (!postTop[end]) postTop[end] = Z0 + rise + rail;
    const x = end === 'L' ? X0 + 50 : X1 - 50;
    for (const y of [YF + 50, cy, YB - 50]) { a.cyl(x, y, Z0 + 150, postTop[end], R, 10); a.box(x - 80, y - 80, Z0, x + 80, y + 80, Z0 + 12); a.cyl(x, y, Z0 + 12, Z0 + 150, 16, 8); a.circ(x, y, R); }
  }
  // landings
  for (let k = 1; k <= nF; k++) {
    const end = endOf(k - 1), za = Z0 + k * rise, xa = end === 'R' ? X1 - land : X0, xb = end === 'R' ? X1 : X0 + land;
    a.box(xa, YF + 20, za - 60, xb, YB - 20, za - 14); a.box(xa, YF + 20, za - 14, xb, YB - 20, za);
    for (let y = YF + 60; y < YB - 40; y += 70) a.box(xa + 10, y, za, xb - 10, y + 12, za + 5);   // checker bars
    a.box(xa, YF + 20, za - 200, xb, YF + 60, za - 60); a.box(xa, YB - 60, za - 200, xb, YB - 20, za - 60);
    const px = end === 'R' ? X1 - 50 : X0 + 50, qx = end === 'R' ? X1 - land : X0 + land;
    for (const z of [za + 1000, za + 500]) { a.ycyl(YF + 50, YB - 50, px, z, R * 0.9, 8); a.xcyl(xa, xb, YF + 50, z, R * 0.9, 8); a.xcyl(xa, xb, YB - 50, z, R * 0.9, 8); }
    a.box(px - 50, YF + 50, za, px + 50, YB - 50, za + 100);   // toe board
    a.rect(xa, YF + 20, xb, YB - 20, 'EQUIP-DETAIL'); a.line(qx, YF + 20, qx, YB - 20, 'EQUIP-DETAIL');
  }
  // flights
  for (let i = 0; i < nF; i++) {
    const fwd = i % 2 === 0, ys = fwd ? yFa : yBa;
    const nr = mx(5, Math.round(rise / 180)), td = fl / nr, z0f = Z0 + i * rise, outerY = fwd ? YF + 50 : YB - 50;
    const xa = fwd ? xs0 : xs1, dir = fwd ? 1 : -1;
    for (let j = 0; j < nr; j++) {
      const zt2 = z0f + ((j + 1) * rise) / nr, xx0 = xa + dir * j * td, xx1 = xa + dir * (j + 1) * td;
      a.box(mn(xx0, xx1) + 4, ys[0] + 25, zt2 - 40, mx(xx0, xx1), ys[1] - 25, zt2);
      a.box(mn(xx0, xx1) + 4, ys[0] + 25, zt2, mx(xx0, xx1), ys[1] - 25, zt2 + 4);
      a.line(xx1, ys[0], xx1, ys[1], 'EQUIP-DETAIL');
    }
    const xe = xa + dir * fl, ze = z0f + rise;
    for (const y of [ys[0], ys[1]]) ext(a, [[xa, z0f], [xe, ze - 40], [xe, ze - 240], [xa, z0f - 200]], 'y', y - 15, y + 15);
    for (const y of [outerY, fwd ? ys[1] + 5 : ys[0] - 5]) {   // hand rails along the flight
      a.tube([[xa, y, z0f + 900], [xe, y, ze + 900]], [R * 0.9, R * 0.9], 8); a.tube([[xa, y, z0f + 450], [xe, y, ze + 450]], [R * 0.8, R * 0.8], 8);
      a.cyl(xa, y, z0f, z0f + 900, R * 0.9, 8); a.cyl(xe, y, ze - 40, ze + 900, R * 0.9, 8);
    }
    a.line(xa, (ys[0] + ys[1]) / 2, xe, (ys[0] + ys[1]) / 2, 'EQUIP-DETAIL');
    a.rect(mn(xa, xe), ys[0], mx(xa, xe), ys[1], 'EQUIP-DETAIL');
  }
  // bracing on both end faces, a lift every ~2 m
  const lifts = mx(1, Math.round(H / 2000)), lh = H / lifts;
  for (const x of [X0 + 50, X1 - 50]) for (let l = 0; l < lifts; l++) {
    const za = Z0 + 150 + l * lh, zb = Z0 + (l + 1) * lh - (l === lifts - 1 ? 40 : 0);
    const flip = (l + (x < cy ? 0 : 1)) % 2;
    a.tube([[x, flip ? YB - 50 : YF + 50, za], [x, flip ? YF + 50 : YB - 50, zb]], [R * 0.7, R * 0.7], 6);
    if (l) a.ycyl(YF + 50, YB - 50, x, za, R * 0.8, 8);
  }
  a.rect(X0, YF, X1, YB);
  a.arc(xs0, YF + 40, 220, 270, 360, 'EQUIP-DETAIL');
  a.log(`Added the scaffold stair tower: ${nF} switchback flights of treads with side stringers, landings with checker plate, corner posts on base plates, hand and mid rails, toe boards and end-face bracing (plan and 3D).`);
}

/* ---------------------------------------------------------------- wheel wash bay */
function wheelWash(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const ramp = 2400, hd = 380, kw = 450, lane0 = YF + kw, lane1 = YB - kw;
  // ramps and deck
  for (const [xa, xb, up] of [[X0, X0 + ramp, 1], [X1 - ramp, X1, 0]]) ext(a, up ? [[xa, Z0], [xb, Z0], [xb, Z0 + hd]] : [[xa, Z0], [xb, Z0], [xa, Z0 + hd]], 'y', lane0, lane1);
  a.box(X0 + ramp, lane0, Z0, X1 - ramp, lane1, Z0 + hd - 60);
  // grating over the wash trough
  const gx0 = X0 + ramp + 500, gx1 = X1 - ramp - 500;
  a.box(gx0 - 60, lane0 + 100, Z0 + hd - 60, gx1 + 60, lane0 + 160, Z0 + hd); a.box(gx0 - 60, lane1 - 160, Z0 + hd - 60, gx1 + 60, lane1 - 100, Z0 + hd);
  a.box(X0 + ramp, lane0, Z0 + hd - 60, gx0 - 60, lane1, Z0 + hd); a.box(gx1 + 60, lane0, Z0 + hd - 60, X1 - ramp, lane1, Z0 + hd);
  for (let x = gx0; x < gx1; x += 100) a.box(x, lane0 + 160, Z0 + hd - 50, x + 30, lane1 - 160, Z0 + hd - 10);
  a.box(gx0, lane0 + 160, Z0 + hd - 60, gx1, lane1 - 160, Z0 + hd - 50);
  // guide kerbs, stepped over the ramps
  for (const [ya, yb] of [[YF, lane0], [lane1, YB]]) ext(a, [[X0, Z0], [X1, Z0], [X1, Z0 + 400], [X1 - ramp, Z0 + hd + 400], [X0 + ramp, Z0 + hd + 400], [X0, Z0 + 400]], 'y', ya, yb);
  // portal arches with spray manifolds
  const na = mx(1, Math.floor((gx1 - gx0) / 2300)), ax0 = gx0 + (gx1 - gx0) / (na + 1) / 2;
  const R = 55;
  for (let i = 0; i < na; i++) {
    const x = gx0 + ((gx1 - gx0) * (i + 0.5)) / na;
    for (const y of [lane0 + 80, lane1 - 80]) {
      a.box(x - 80, y - 80, Z0 + hd + 400, x + 80, y + 80, Z1 - 200);
      a.box(x - 120, y - 120, Z0 + hd + 400, x + 120, y + 120, Z0 + hd + 430);
      for (const z of [Z0 + hd + 800, Z0 + hd + 1500, Z0 + hd + 2200]) { const d = y < cy ? 1 : -1; a.ycyl(y, y + d * 380, x, z, 22, 8); a.cone(x, y + d * 450, z - 40, z + 40, 12, 40, 8); a.circ(x, y + d * 380, 22, 'EQUIP-DETAIL'); }
    }
    a.box(x - 100, lane0 + 80 - 80, Z1 - 200, x + 100, lane1 - 80 + 80, Z1 - 100);
    for (const y of [lane0 + 80, lane1 - 80]) { const d = y < cy ? 1 : -1; ext(a, [[y, Z1 - 200], [y + d * 500, Z1 - 200], [y, Z1 - 700]], 'x', x - 15, x + 15); }
    a.ycyl(lane0 + 80, lane1 - 80, x, Z1 - 330, R, 10);
    for (let k = 0; k < 6; k++) { const y = lane0 + 400 + ((lane1 - lane0 - 800) * k) / 5; a.cone(x, y, Z1 - 520, Z1 - 330, 12, 34, 8); }
    a.rect(x - 100, YF + 40, x + 100, YB - 40, 'EQUIP-DETAIL'); a.line(x, YF + 40, x, YB - 40, 'EQUIP-HIDDEN');
  }
  // supply line, pump and control cabinet on the back kerb
  const cz = Z0 + hd + 400, px = X0 + ramp + 300;
  a.xcyl(X0 + ramp, X1 - ramp, YB - 120, cz + 90, 60, 10);
  a.box(px, YB - 440, cz, px + 900, YB - 40, cz + 1100); a.box(px + 20, YB - 440, cz + 1100, px + 880, YB - 40, cz + 1130);
  a.box(px + 60, YB - 452, cz + 500, px + 840, YB - 440, cz + 1040);
  a.cyl(px + 1300, YB - 240, cz, cz + 700, 190, 14); a.cone(px + 1300, YB - 240, cz + 700, cz + 850, 190, 90, 14); a.cyl(px + 1300, YB - 240, cz + 850, cz + 1000, 40, 8);
  for (const x of [X0 + ramp + 100, X1 - ramp - 100]) { a.cyl(x, YF + 225, Z0 + hd + 400, Z0 + hd + 460, 130, 14); a.circ(x, YF + 225, 130, 'EQUIP-DETAIL'); }
  a.rect(X0, YF, X1, YB); a.rect(X0, lane0, X1, lane1, 'EQUIP-DETAIL'); a.rect(gx0, lane0 + 160, gx1, lane1 - 160, 'EQUIP-DETAIL');
  for (const x of [X0 + ramp, X1 - ramp]) a.line(x, lane0, x, lane1, 'EQUIP-DETAIL');
  a.rect(px, YB - 440, px + 900, YB - 40); a.circ(px + 1300, YB - 240, 190);
  a.log('Added the entry and exit ramps, deck with grated wash trough, guide kerbs, spray portals with manifolds and side jets, supply line, pump and control cabinet (plan and 3D).');
}

/* ---------------------------------------------------------------- road signs on post */
function sign(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a;
  const kind = /stop/i.test(name) ? 'stop' : /yield/i.test(name) ? 'yield' : 'speed';
  const top = Z1 - 60;
  let sh = W;
  if (kind === 'speed') { const m = /(\d+) x (\d+) mm/.exec(name); sh = m ? +m[2] : W * 1.25; } else if (kind === 'yield') sh = W * 0.866;
  const zb = top - sh;
  const py0 = YF + 7, n0 = a.t.length;
  // post: a channel with the open side to the back, stiffened base plate, anchor bolts
  a.box(cx - 25, py0, Z0 + 10, cx + 25, py0 + 6, top - 40); a.box(cx - 25, py0, Z0 + 10, cx - 20, py0 + 55, top - 40); a.box(cx + 20, py0, Z0 + 10, cx + 25, py0 + 55, top - 40);
  a.box(cx - 80, YF - 15, Z0, cx + 80, YB - 25, Z0 + 10);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * 60, cy + sy * 30, Z0 + 10, Z0 + 28, 8, 8); }
  a.box(cx - 25, py0 + 6, Z0 + 10, cx + 25, py0 + 14, Z0 + 140);
  a.circ(cx, cy, 36, 'EQUIP-DETAIL'); a.rect(cx - 80, YF + 5, cx + 80, YB - 5);
  if (kind === 'speed') {
    a.box(X0, YF + 3, zb, X1, YF + 7, top);
    const b = 16, t = 6;   // raised border and legend
    a.box(X0 + 8, YF - 14, zb + 8, X1 - 8, YF + 3, zb + 8 + b); a.box(X0 + 8, YF - 14, top - 8 - b, X1 - 8, YF + 3, top - 8);
    a.box(X0 + 8, YF - 14, zb + 8 + b, X0 + 8 + b, YF + 3, top - 8 - b); a.box(X1 - 8 - b, YF - 14, zb + 8 + b, X1 - 8, YF + 3, top - 8 - b);
    const ch = sh * 0.075;
    text(a, 'SPEED', cx, top - sh * 0.2, ch, YF - 16, YF + 1); text(a, 'LIMIT', cx, top - sh * 0.3, ch, YF - 16, YF + 1);
    text(a, '50', cx, top - sh * 0.62, sh * 0.3, YF - 16, YF + 1);
    a.rect(X0, YF, X1, YF + 7, 'EQUIP-DETAIL');
  } else if (kind === 'stop') {
    const r = W / 2, c = r * 0.4142 * 1.0;
    const oct = (s, zc) => { const q = s * 0.4142; return [[cx - q, zc + s], [cx + q, zc + s], [cx + s, zc + q], [cx + s, zc - q], [cx + q, zc - s], [cx - q, zc - s], [cx - s, zc - q], [cx - s, zc + q]]; };
    const zc = top - r;
    ext(a, oct(r, zc), 'y', YF + 3, YF + 7); ext(a, oct(r * 0.93, zc), 'y', YF - 8, YF + 3); ext(a, oct(r * 0.86, zc), 'y', YF - 14, YF - 8);
    text(a, 'STOP', cx, zc, r * 0.5, YF - 20, YF - 13);
    a.rect(cx - r, YF, cx + r, YF + 7, 'EQUIP-DETAIL');
  } else {
    const tri = (s, dz) => [[cx - W / 2 * s, top - dz], [cx + W / 2 * s, top - dz], [cx, top - dz - sh * s]];
    ext(a, tri(1, 0), 'y', YF + 3, YF + 7); ext(a, tri(0.86, sh * 0.03), 'y', YF - 8, YF + 3); ext(a, tri(0.7, sh * 0.075), 'y', YF - 14, YF - 8);
    text(a, 'YIELD', cx, top - sh * 0.26, sh * 0.1, YF - 20, YF - 13);
    a.rect(cx - W / 2, YF, cx + W / 2, YF + 7, 'EQUIP-DETAIL');
  }
  for (const z of [zb + sh * 0.15, top - sh * 0.15]) { a.ycyl(YF + 7, py0 + 12, cx, mx(zb + 40, mn(z, top - 40)), 7, 8); a.ycyl(py0 + 12, py0 + 24, cx, mx(zb + 40, mn(z, top - 40)), 11, 6); }
  a.box(cx - 30, py0 + 55, top - 50, cx + 30, py0 + 58, top - 40);
  { const seen = new Set(); for (const t of a.t.slice(n0)) for (const p of t) if (!seen.has(p)) { seen.add(p); p[1] += 20; } }   // the relief sits inside the body box
  a.log(`Added the ${kind === 'stop' ? 'octagonal stop' : kind === 'yield' ? 'triangular yield' : 'rectangular speed limit'} sign face with raised border and legend, the channel post, base plate and anchor bolts, and the sign bolts (plan and 3D).`);
}

/* ---------------------------------------------------------------- stone patio */
function patio(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const r = rng(77), jt = 12, ed = 90;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.35);   // compacted base
  const zs = Z0 + H * 0.35, zt = Z1;
  a.box(X0, YF, zs, X0 + 40, YB, zt - 6); a.box(X1 - 40, YF, zs, X1, YB, zt - 6); a.box(X0 + 40, YF, zs, X1 - 40, YF + 40, zt - 6); a.box(X0 + 40, YB - 40, zs, X1 - 40, YB, zt - 6);   // edge restraint
  a.rect(X0, YF, X1, YB);
  let y = YF + 40, row = 0;
  while (y < YB - 60) {
    const rh = mn(YB - 40 - y, 380 + r() * 360);
    let x = X0 + 40;
    while (x < X1 - 60) {
      let rw = 300 + r() * 650; if (X1 - 40 - x - rw < 260) rw = X1 - 40 - x;
      const x1 = x + rw - jt, y1 = y + rh - jt, zj = (r() - 0.5) * 3;
      a.box(x, y, zs, x1, y1, zt + zj - 0 > zt ? zt : zt + zj);
      a.rect(x, y, x1, y1, 'EQUIP-DETAIL');
      x += rw;
    }
    y += rh; row++;
  }
  a.log(`Added the compacted base, edge restraint and ${row} courses of irregular flagstone pavers with sand joints (plan and 3D).`);
}

/* ---------------------------------------------------------------- low stone wall */
function stoneWall(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const r = rng(31), nC = mx(3, Math.round((H - 80) / 105)), ch = (H - 80) / nC;
  a.box(X0 - 0, YF + 10, Z0, X1, YB - 10, Z0 + 30);
  for (let c = 0; c < nC; c++) {
    const z0 = Z0 + 30 + (c * (H - 110)) / nC, z1 = Z0 + 30 + ((c + 1) * (H - 110)) / nC - 4;
    let x = X0 + (c % 2 ? -r() * 80 : 0);
    while (x < X1 - 20) {
      let w = 220 + r() * 260; if (X1 - (x + w) < 140) w = X1 - x;
      const xa = mx(X0, x), xb = mn(X1, x + w - 6);
      if (xb - xa > 30) {
        const fz = r() * 8, bz = r() * 8;
        a.box(xa, YF + 14 + r() * 6, z0, xb, YB - 14 - r() * 6, z1 - fz * 0.2);
        a.box(xa + 12, YF + 2 + fz, z0 + 6, xb - 12, YF + 20, z1 - 6);        // rock-faced bossing, front
        a.box(xa + 12, YB - 20, z0 + 6, xb - 12, YB - 2 - bz, z1 - 6);        // and back
        a.ell((xa + xb) / 2, YF + 14, (z0 + z1) / 2, (xb - xa) * 0.4, 12, ch * 0.4, 8, 5);
        if (c === 0) a.line(xa, YF, xa, YB, 'EQUIP-DETAIL');
      }
      x += w;
    }
  }
  const zc = Z1 - 80;
  for (let x = X0; x < X1 - 20;) { const w = mn(X1 - x, 480 + r() * 160); a.box(x, YF, zc, x + w - 5, YB, Z1); a.ell(x + w / 2, YF + 6, Z1 - 4, w * 0.35, 8, 5, 8, 4); a.line(x + w - 2, YF, x + w - 2, YB, 'EQUIP-DETAIL'); x += w; }
  a.rect(X0, YF, X1, YB); a.rect(X0 + 8, YF + 8, X1 - 8, YB - 8, 'EQUIP-DETAIL');
  a.log('Added the footing, courses of staggered dressed stone with rock-faced bossing on both faces and a coping course (plan and 3D).');
}

/* ---------------------------------------------------------------- storm manhole */
function manhole(a) {
  const { X0, X1, Z0, Z1, H, cx, cy, W } = a;
  const R = mn(W / 2, 600), ro = R - 10, ri = ro - 100;
  const ringW = (zA, zB, rO, rI) => lathe(a, [[rI, zA], [rO, zA], [rO, zB], [rI, zB], [rI, zA]], [cx, cy, 0], 'z', 28);
  a.cyl(cx, cy, Z0, Z0 + 160, R, 28);   // base slab
  const zBase = Z0 + 160, zCone0 = Z0 + H * 0.62, zNeck = Z0 + H * 0.84;
  const nB = 2, bh = (zCone0 - zBase) / nB;
  for (let i = 0; i < nB; i++) { ringW(zBase + i * bh, zBase + (i + 1) * bh - 12, ro, ri); lathe(a, [[ri + 20, zBase + (i + 1) * bh - 12], [ro - 20, zBase + (i + 1) * bh - 12], [ro - 20, zBase + (i + 1) * bh], [ri + 20, zBase + (i + 1) * bh], [ri + 20, zBase + (i + 1) * bh - 12]], [cx, cy, 0], 'z', 28); }
  // eccentric-style cone from barrel to neck
  lathe(a, [[ro, zCone0], [ro - 14, zCone0], [R * 0.34, zNeck], [R * 0.34 - 90, zNeck], [ri, zCone0], [ro, zCone0]], [cx, cy, 0], 'z', 28);
  // grade rings and frame
  const zg = zNeck, gh = (Z1 - 130 - zg) / 2;
  for (let i = 0; i < 2; i++) ringW(zg + i * gh, zg + (i + 1) * gh - 6, R * 0.34, R * 0.34 - 90);
  const zf = Z1 - 130;
  lathe(a, [[R * 0.34 - 90, zf], [R * 0.52, zf], [R * 0.52, zf + 70], [R * 0.44, zf + 130], [R * 0.34 + 20 - 90, zf + 130], [R * 0.34 - 90, zf]], [cx, cy, 0], 'z', 28);
  // cover with a grid of ribs and pick holes
  const lr = R * 0.42, zl = zf + 70;
  a.cyl(cx, cy, zl, zl + 55, lr, 28);
  for (const k of [-0.7, -0.35, 0, 0.35, 0.7]) { const hw = Math.sqrt(1 - k * k) * lr * 0.88; a.box(cx - hw, cy + k * lr * 0.88 - 8, zl + 55, cx + hw, cy + k * lr * 0.88 + 8, zl + 63); a.box(cx + k * lr * 0.88 - 8, cy - hw, zl + 55, cx + k * lr * 0.88 + 8, cy + hw, zl + 63); }
  lathe(a, [[lr * 0.93, zl + 55], [lr * 0.93, zl + 66], [lr, zl + 66], [lr, zl + 55]], [cx, cy, 0], 'z', 28);
  for (const s of [-1, 1]) a.cyl(cx + s * lr * 0.55, cy, zl + 55, zl + 66, 18, 8);
  // inlet / outlet pipes with collars, low on the barrel
  const pz = zBase + 420;
  a.ycyl(cy - ro - 0, cy - ro + 40, cx, pz, 200, 16); a.ycyl(cy - ro - 30, cy - ro, cx, pz, 235, 16);
  a.ycyl(cy + ro - 40, cy + ro, cx + 80, pz + 80, 160, 16); a.ycyl(cy + ro, cy + ro + 0.5, cx + 80, pz + 80, 190, 16);
  a.line(cx - 200, cy - ro, cx + 200, cy - ro, 'EQUIP-DETAIL');
  // steps cast into the wall, on the +Y side
  for (let z = zBase + 250; z < zCone0 + 100; z += 300) { a.box(cx - 100, cy + ri - 60, z, cx - 80, cy + ri, z + 20); a.box(cx + 80, cy + ri - 60, z, cx + 100, cy + ri, z + 20); a.box(cx - 100, cy + ri - 60, z, cx + 100, cy + ri - 40, z + 20); }
  a.circ(cx, cy, ro); a.circ(cx, cy, ri, 'EQUIP-DETAIL'); a.circ(cx, cy, lr, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.52, 'EQUIP-DETAIL');
  a.line(cx - lr, cy, cx + lr, cy, 'EQUIP-DETAIL'); a.line(cx, cy - lr, cx, cy + lr, 'EQUIP-DETAIL'); a.line(cx, cy - ro, cx, cy - R * 0.52 - 1, 'EQUIP-HIDDEN');
  a.log('Added the base slab, stacked precast barrel rings with joints, the cone, grade rings, cast frame, ribbed cover with pick holes, pipe stubs with collars and the wall steps (plan and 3D).');
}

/* ---------------------------------------------------------------- swimming pool */
function pool(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const longX = W >= D, L = longX ? W : D, S = longX ? D : W;
  const cop = mn(300, S * 0.09), real = H > 300;
  const deepLvl = real ? 1 : 0;
  const wall = real ? 200 : cop;
  const wl = Z1 - (real ? 170 : H * 0.7);   // water level
  // along-axis helpers: t from the shallow end, s across from the centre
  const pb = (t0, s0, t1, s1, z0, z1) => { const A = longX ? [X0 + t0, cy + s0, X0 + t1, cy + s1] : [cx + s0, YB - t1, cx + s1, YB - t0]; a.box(A[0], A[1], z0, A[2], A[3], z1); };
  // coping blocks
  const blockRow = (t0, t1, s0, s1) => { const len = t1 - t0, nb = mx(1, Math.round(len / 600)), w = len / nb; for (let i = 0; i < nb; i++) pb(t0 + i * w, s0, t0 + (i + 1) * w - 6, s1, Z1 - (real ? 60 : H), Z1); };
  blockRow(0, L, -S / 2, -S / 2 + cop - 6); blockRow(0, L, S / 2 - cop + 6, S / 2);
  blockRow(0, cop - 6, -S / 2 + cop, S / 2 - cop); blockRow(L - cop + 6, L, -S / 2 + cop, S / 2 - cop);
  const iL0 = cop, iL1 = L - cop, iS = S / 2 - cop;
  if (real) {
    pb(0, -S / 2, L, -S / 2 + wall, Z0, Z1 - 60); pb(0, S / 2 - wall, L, S / 2, Z0, Z1 - 60); pb(0, -S / 2 + wall, wall, S / 2 - wall, Z0, Z1 - 60); pb(L - wall, -S / 2 + wall, L, S / 2 - wall, Z0, Z1 - 60);
    const zs = Z0 + H * 0.4, zd = Z0 + 160, i0 = wall, i1 = L - wall;
    const prof = [[i0, zs], [i0 + (i1 - i0) * 0.34, zs], [i0 + (i1 - i0) * 0.66, zd], [i1, zd]];
    for (let k = 0; k < 3; k++) {   // sloped floor, one trapezoid at a time
      const ta = prof[k][0], tb = prof[k + 1][0], za = prof[k][1], zb = prof[k + 1][1];
      const pts = [[ta, Z0], [tb, Z0], [tb, zb], [ta, za]];
      if (longX) ext(a, pts.map((p) => [X0 + p[0], p[1]]), 'y', cy - S / 2 + wall, cy + S / 2 - wall);
      else ext(a, pts.map((p) => [YB - p[0], p[1]]), 'x', cx - S / 2 + wall, cx + S / 2 - wall);
    }
    pb(wall, -S / 2 + wall, L - wall, S / 2 - wall, wl - 8, wl);   // water surface
    // steps across the shallow end corner
    for (let j = 0; j < 3; j++) pb(wall, -S / 2 + wall, wall + 300 * (3 - j), -S / 2 + wall + 1500, zs, zs + ((wl - 250 - zs) * (j + 1)) / 3);
    // return jets and lights on the long walls, a ladder-recess pair at the deep end
    for (let t = 1200; t < L - 1200; t += 2200) for (const sd of [-1, 1]) pb(t - 30, sd * (S / 2 - wall) - (sd > 0 ? 30 : -4) * 0 - (sd > 0 ? 30 : 0), t + 30, sd * (S / 2 - wall) + (sd < 0 ? 30 : 0), wl - 330, wl - 270);
    for (const sd of [-1, 1]) pb(L - wall - 36, sd * 380 - 40, L - wall, sd * 380 + 40, zd + 300, wl - 400);
    for (let z = zd + 400; z < wl - 380; z += 300) pb(L - wall - 36, -420, L - wall, 420, z, z + 20);
    pb(L * 0.45, -S / 2 + wall, L * 0.45 + 40, -S / 2 + wall + 40, zd + 100, zd + 140);
  } else {
    pb(cop, -iS, L - cop, iS, Z0, Z0 + H * 0.35);   // tiled basin
    pb(cop, -iS, L - cop, iS, Z0 + H * 0.35, wl);   // water
    for (let j = 0; j < 3; j++) pb(cop, -iS, cop + 300 * (3 - j), -iS + 1500, Z0 + H * 0.35, Z0 + H * (0.45 + 0.08 * j));
    for (let t = 800; t < L - 800; t += 700) for (const sd of [-1, 1]) pb(t, sd * (S / 2 - cop) - 20, t + 120, sd * (S / 2 - cop) + 20, Z0 + H, Z0 + H + 1);
  }
  // skimmer lids and ladder / anchor sockets on the coping
  const zc = Z1 + (real ? 0 : 1);
  for (const [t, sd] of [[L * 0.3, 1], [L * 0.62, 1]]) { const px = longX ? X0 + t : cx + sd * (S / 2 - cop / 2), py = longX ? cy + sd * (S / 2 - cop / 2) : YB - t; a.cyl(px, py, zc - 4, zc + 1, mn(110, cop * 0.36), 14); }
  for (const sd of [-1, 1]) { const t = L - cop / 2, px = longX ? X0 + t : cx + sd * 380, py = longX ? cy + sd * 380 : YB - t; a.cyl(px, py, zc - 4, zc + 1, 36, 12); }
  // plan
  a.rect(X0, YF, X1, YB); a.rect(X0 + cop, YF + cop, X1 - cop, YB - cop, 'EQUIP-DETAIL');
  const toP = (t, s) => (longX ? [X0 + t, cy + s] : [cx + s, YB - t]);
  const seg = (t0, s0, t1, s1, lay) => { const p = toP(t0, s0), q = toP(t1, s1); a.line(p[0], p[1], q[0], q[1], lay); };
  seg(L * 0.34 + 0, -iS, L * 0.34, iS, 'EQUIP-HIDDEN'); seg(L * 0.66, -iS, L * 0.66, iS, 'EQUIP-HIDDEN');
  for (let j = 0; j < 3; j++) { const p = toP(cop + 300 * (3 - j), -iS), q = toP(cop + 300 * (3 - j), -iS + 1500); a.line(p[0], p[1], q[0], q[1], 'EQUIP-DETAIL'); }
  { const p = toP(cop, -iS + 1500), q = toP(cop + 900, -iS + 1500); a.line(p[0], p[1], q[0], q[1], 'EQUIP-DETAIL'); }
  for (const sd of [-1, 1]) { const p = toP(L - cop / 2, sd * 380); a.circ(p[0], p[1], 36); }
  for (const t of [L * 0.3, L * 0.62]) { const p = toP(t, S / 2 - cop / 2); a.rect(p[0] - 110, p[1] - 110, p[0] + 110, p[1] + 110, 'EQUIP-DETAIL'); a.circ(p[0], p[1], 90, 'EQUIP-DETAIL'); }
  for (let t = 1200; t < L - 1200; t += 2200) for (const sd of [-1, 1]) { const p = toP(t, sd * (iS - 20)); a.circ(p[0], p[1], 25, 'EQUIP-HIDDEN'); }
  a.log(`Added the coping stones, ${real ? 'concrete shell walls, sloped floor, water surface, entry steps, return jets, light niches, grab rungs' : 'tiled basin, water surface and entry steps'}, skimmer lids and ladder sockets (plan and 3D).`);
}

/* ---------------------------------------------------------------- temporary construction fence */
function tempFence(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const n = mx(1, +(/(\d+) panels/.exec(name) || [0, 3])[1]), screen = /screen/i.test(name), pw = W / n;
  const tr = 17, fh = 150, ft = 120;
  for (let i = 0; i <= n; i++) {   // stands at each joint
    const x = X0 + i * pw, sx = mn(X1 - 90, mx(X0 + 90, x));
    a.box(sx - 90, cy - 340, Z0, sx + 90, cy + 340, Z0 + fh);                  // concrete foot
    a.box(sx - 60, cy - 300, Z0 + fh, sx + 60, cy - 240, Z0 + fh + 40); a.box(sx - 60, cy + 240, Z0 + fh, sx + 60, cy + 300, Z0 + fh + 40);
    a.cyl(sx, cy, Z0 + fh, Z0 + fh + 400, 22, 8);                                 // socket
    a.rect(sx - 90, cy - 340, sx + 90, cy + 340, 'EQUIP-DETAIL'); a.circ(sx, cy, 22);
    if (i < n) a.tube([[sx, cy + 20, Z0 + H * 0.8], [sx + 10, cy + 330, Z0 + fh + 40]], [tr * 0.8, tr * 0.8], 6);   // rear stay
  }
  for (let i = 0; i < n; i++) {
    const xa = X0 + i * pw + 55, xb = X0 + (i + 1) * pw - 55, za = Z0 + 40, zb = Z1 - 20;
    for (const x of [xa, xb]) a.cyl(x, cy, za, zb, tr, 8);
    for (const z of [za, zb - 0]) a.xcyl(xa, xb, cy, z, tr, 8);
    a.xcyl(xa, xb, cy, (za + zb) / 2 + 0, tr * 0.7, 6);
    a.tube([[xa, cy, za], [xb, cy, zb]], [tr * 0.55, tr * 0.55], 6);
    for (let x = xa + 80; x < xb - 40; x += 160) a.cyl(x, cy, za + tr, zb - tr, 4.5, 4);
    for (let z = za + 120; z < zb - 40; z += 170) a.xcyl(xa + tr, xb - tr, cy + 0, z, 4.5, 4);
    for (const z of [za + 150, zb - 150]) for (const x of [xa - 55, xb + 55]) a.xcyl(x - 40, x + 40, cy, z, 25, 8);   // couplers at the joints
    if (screen) {
      a.box(xa + 2, cy + 2, za + 6, xb - 2, cy + 6, zb - 6);
      for (let x = xa + 120; x < xb - 60; x += 700) for (const z of [za + 120, zb - 120, (za + zb) / 2]) a.box(x - 14, cy - 2, z - 14, x + 14, cy + 2, z + 14);
      a.rect(xa, cy - 6, xb, cy + 6, 'EQUIP-DETAIL');
    }
    a.line(xa, cy, xb, cy);
  }
  a.log(`Added ${n} welded-frame mesh panels with couplers, rear stays and concrete feet${screen ? ', and the windscreen with ties' : ''} (plan and 3D).`);
}

/* ---------------------------------------------------------------- tower crane mast and ballasted base */
function craneBase(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const m = (/([\d.]+) m mast/.exec(name) || [0, 1.5])[1] * 1000, nS = +(/(\d+) sections/.exec(name) || [0, 3])[1];
  const hb = 1200, arm = W / 2 - 250, aw = 600, ch = 90;
  // base cross with pads
  a.box(cx - m / 2 - 200, cy - m / 2 - 200, Z0 + 100, cx + m / 2 + 200, cy + m / 2 + 200, Z0 + 600);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ax1 = dx ? cx + dx * arm : cx + aw / 2, ax0 = dx ? cx + dx * (m / 2 + 200) : cx - aw / 2, ay1 = dy ? cy + dy * arm : cy + aw / 2, ay0 = dy ? cy + dy * (m / 2 + 200) : cy - aw / 2;
    a.box(mn(ax0, ax1), mn(ay0, ay1), Z0 + 100, mx(ax0, ax1), mx(ay0, ay1), Z0 + 600);
    a.box(mn(ax0, ax1) + (dx ? 0 : 20), mn(ay0, ay1) + (dy ? 0 : 20), Z0 + 600, mx(ax0, ax1) - (dx ? 0 : 20), mx(ay0, ay1) - (dy ? 0 : 20), Z0 + 640);
    const ex = cx + dx * (arm + 150), ey = cy + dy * (arm + 150);
    a.box(ex - 400, ey - 400, Z0, ex + 400, ey + 400, Z0 + 100); a.cyl(ex, ey, Z0 + 100, Z0 + 150, 120, 10);
    a.rect(ex - 400, ey - 400, ex + 400, ey + 400, 'EQUIP-DETAIL');
    // ballast blocks lying along the arm
    const len = arm - m / 2 - 200 - 120, bl = len / 2 - 20, ctr = m / 2 + 200 + 60;
    for (let b = 0; b < 2; b++) {
      const t0 = ctr + b * (bl + 40), t1 = t0 + bl;
      const bx0 = dx ? cx + dx * t0 : cx - 600, bx1 = dx ? cx + dx * t1 : cx + 600, by0 = dy ? cy + dy * t0 : cy - 600, by1 = dy ? cy + dy * t1 : cy + 600;
      a.box(mn(bx0, bx1), mn(by0, by1), Z0 + 640, mx(bx0, bx1), mx(by0, by1), Z0 + hb);
      a.box(mn(bx0, bx1) + 40, mn(by0, by1) + 40, Z0 + hb, mx(bx0, bx1) - 40, mx(by0, by1) - 40, Z0 + hb + 6);
      a.rect(mn(bx0, bx1), mn(by0, by1), mx(bx0, bx1), mx(by0, by1), 'EQUIP');
      a.cyl((bx0 + bx1) / 2, (by0 + by1) / 2, Z0 + hb, Z0 + hb + 30, 24, 8);
    }
  }
  // mast: base flange, N sections with chords, lattice, flanges, ladder, top turntable
  const zS = Z0 + 640 + 40, zTop = Z1 - 450, sH = (zTop - zS) / nS, c = 70, rr = 38;
  a.box(cx - m / 2 - 160, cy - m / 2 - 160, Z0 + 600, cx + m / 2 + 160, cy + m / 2 + 160, Z0 + 640);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let s = 0; s < nS; s++) {
    const z0 = zS + s * sH, z1 = z0 + sH;
    for (const [sx, sy] of corners) a.box(cx + sx * m / 2 - c, cy + sy * m / 2 - c, z0, cx + sx * m / 2 + c, cy + sy * m / 2 + c, z1);
    const bays = mx(2, Math.round(sH / m)), bh = sH / bays;
    for (let b = 0; b <= bays; b++) {
      const z = z0 + b * bh;
      if (b > 0 && b < bays) for (let k = 0; k < 4; k++) { const [x0, y0] = corners[k], [x1, y1] = corners[(k + 1) % 4]; a.tube([[cx + x0 * m / 2, cy + y0 * m / 2, z], [cx + x1 * m / 2, cy + y1 * m / 2, z]], [rr * 0.7, rr * 0.7], 6); }
      if (b < bays) for (let k = 0; k < 4; k++) { const [x0, y0] = corners[k], [x1, y1] = corners[(k + 1) % 4], fl = (b + k) % 2; a.tube([[cx + x0 * m / 2, cy + y0 * m / 2, fl ? z + bh : z], [cx + x1 * m / 2, cy + y1 * m / 2, fl ? z : z + bh]], [rr * 0.6, rr * 0.6], 6); }
    }
    a.box(cx - m / 2 - 120, cy - m / 2 - 120, z1 - 20, cx + m / 2 + 120, cy + m / 2 + 120, z1 + 20);
    for (const [sx, sy] of corners) for (const [ox, oy] of [[-80, 0], [80, 0]]) a.cyl(cx + sx * (m / 2 + 60) + ox * 0, cy + sy * (m / 2 + 60) + oy * 0, z1 + 20, z1 + 45, 22, 6);
    if (s === 0) { const yl = cy - m / 2 + 0; for (const dx of [-170, 170]) a.cyl(cx + dx, yl + 0, z0 + 100, z1 - 100, 12, 6); }
  }
  const yl = cy - m / 2;   // climbing ladder on the front face
  for (const dx of [-170, 170]) a.cyl(cx + dx, yl - 30, zS, zTop, 12, 6);
  for (let z = zS + 150; z < zTop - 100; z += 300) a.xcyl(cx - 170, cx + 170, yl - 30, z, 9, 6);
  for (const sx of [-1, 1]) a.box(cx + sx * 170 - 8, yl - 30, zS, cx + sx * 170 + 8, yl, zS + 40);
  a.box(cx - m / 2 - 140, cy - m / 2 - 140, zTop, cx + m / 2 + 140, cy + m / 2 + 140, zTop + 50);
  lathe(a, [[m * 0.62, zTop + 50], [m * 0.62, zTop + 160], [m * 0.46, zTop + 160], [m * 0.46, zTop + 50]], [cx, cy, 0], 'z', 24);
  for (const sx of [-1, 1]) a.box(cx + sx * m * 0.6 - 25, cy - 90, zTop + 160, cx + sx * m * 0.6 + 25, cy + 90, Z1);
  a.rect(cx - m / 2, cy - m / 2, cx + m / 2, cy + m / 2); a.circ(cx, cy, m * 0.62, 'EQUIP-DETAIL');
  for (const [sx, sy] of corners) a.rect(cx + sx * m / 2 - c, cy + sy * m / 2 - c, cx + sx * m / 2 + c, cy + sy * m / 2 + c, 'EQUIP-DETAIL');
  a.rect(cx - m / 2 - 200, cy - m / 2 - 200, cx + m / 2 + 200, cy + m / 2 + 200, 'EQUIP-HIDDEN');
  a.log(`Added the cross base with ballast blocks and pads, and the ${nS}-section lattice mast with chords, bracing, bolted flanges, ladder and slewing turntable (plan and 3D).`);
}

/* ---------------------------------------------------------------- traffic signal pole with mast arm */
function signalPole(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const px = X0 + 300, R0 = 150, R1 = 90, za = Z0 + H * 0.9, top = Z1 - 60;
  a.box(px - 260, cy - 260, Z0, px + 260, cy + 260, Z0 + 30);                 // base plate
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(px + sx * 215, cy + sy * 215, Z0 + 30, Z0 + 80, 15, 8); a.box(px + sx * 215 - 25, cy + sy * 215 - 25, Z0 + 30, px + sx * 215 + 25, cy + sy * 215 + 25, Z0 + 40); }
  for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) a.box(px + dd[0] * 180 - (dd[0] ? 10 : 25), cy + dd[1] * 180 - (dd[1] ? 10 : 25), Z0 + 30, px + dd[0] * 180 + (dd[0] ? 10 : 25), cy + dd[1] * 180 + (dd[1] ? 10 : 25), Z0 + 400);
  a.cone(px, cy, Z0 + 30, za + 200, R0, R1 + 10, 16);                       // tapered pole
  a.box(px - 70, cy - R0 - 8, Z0 + 600, px + 70, cy - R0 + 20, Z0 + 1000);   // hand hole
  a.cyl(px, cy, za + 200, za + 260, R1 + 20, 16); a.ell(px, cy, za + 280, R1 + 5, R1 + 5, 40, 12, 6);
  // mast arm, upswept, in short tapered pieces
  const ax1 = X1 - 150, pts = [[px, za - 40], [px + (ax1 - px) * 0.33, za + 10], [px + (ax1 - px) * 0.66, za + 60], [ax1, za + 100]];
  for (let k = 0; k < 3; k++) a.tube([[pts[k][0], cy, pts[k][1]], [pts[k + 1][0], cy, pts[k + 1][1]]], [112 - k * 25, 87 - k * 25 + (k === 2 ? 5 : 0)], 12);
  for (const k of [1, 2]) a.ell(pts[k][0], cy, pts[k][1], 90 - k * 18, 90 - k * 18, 90 - k * 18, 10, 6);
  a.cyl(px + 180, cy, za - 60, za - 10, 120, 14);
  a.tube([[px + 100, cy, za - 280], [px + 700, cy, za - 20]], [34, 34], 8);    // arm gusset
  a.cyl(ax1, cy, za + 100, za + 100.5, 1, 3);
  // signal heads hung from the arm, three lenses each, facing the front (-Y)
  for (const [hx, hz] of [[X0 + W * 0.55, za + 10 + (X0 + W * 0.55 - px) * 0.055], [ax1 - 120, za + 85]]) {
    a.cyl(hx, cy, hz - 330, hz - 60, 12, 8); a.cyl(hx, cy, hz - 70, hz - 40, 60, 10);
    a.box(hx - 110, cy - 120, hz - 330 - 1000, hx + 110, cy + 120, hz - 330);
    a.box(hx - 150, cy - 140, hz - 330 - 1000 + 50, hx + 150, cy - 120, hz - 330 - 50);   // back plate
    for (let l = 0; l < 3; l++) {
      const z = hz - 330 - 190 - l * 310;
      a.ycyl(cy - 195, cy - 120, hx, z, 98, 14); a.ycyl(cy - 124, cy - 123, hx, z, 70, 14);
      lathe(a, [[100, cy - 125], [100, cy - 270], [118, cy - 280]], [hx, 0, z], 'y', 12);   // visor
      a.box(hx - 100, cy - 255, z + 100, hx + 100, cy - 245, z + 106);
    }
    a.rect(hx - 110, cy - 140, hx + 110, cy + 120, 'EQUIP-DETAIL');
  }
  a.box(X0 + W * 0.28, cy - 6, za + 20 + (X0 + W * 0.28 - px) * 0.055 - 150, X0 + W * 0.28 + 800, cy + 6, za + 20 + (X0 + W * 0.28 - px) * 0.055 + 40);   // street name plate
  for (const dx of [60, 740]) a.cyl(X0 + W * 0.28 + dx, cy, za + 30 + (X0 + W * 0.28 + dx - px) * 0.055, za + 45 + (X0 + W * 0.28 + dx - px) * 0.055 + 0.5, 12, 6);
  a.cyl(px + 120, cy - R0 + 30, Z0 + 1500, Z0 + 4800, 17, 8);               // conduit riser
  a.rect(px - 260, cy - 260, px + 260, cy + 260); a.circ(px, cy, R0, 'EQUIP-DETAIL'); a.line(px, cy, ax1, cy);
  a.rect(X0 + W * 0.55 - 110, cy - 140, X0 + W * 0.55 + 110, cy + 120, 'EQUIP-DETAIL'); a.rect(ax1 - 230, cy - 140, ax1 - 10, cy + 120, 'EQUIP-DETAIL');
  a.log('Added the base plate with anchor bolts and gussets, the tapered pole with hand hole, the upswept mast arm, two three-lens signal heads with back plates and visors, and the street name plate (plan and 3D).');
}

/* ---------------------------------------------------------------- transit shelter with advertising panel */
function shelter(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const adW = 1150, sx1 = X1 - adW, sw = sx1 - X0, nb = mx(2, Math.round(sw / 1500)), bw = sw / nb;
  const pt = 60, zr = Z1 - 250;
  const posts = [];
  for (let i = 0; i <= nb; i++) posts.push(X0 + 50 + (i * (sw - 100)) / nb);
  for (const x of posts) { a.box(x - pt / 2, YB - 160, Z0, x + pt / 2, YB - 100, zr); a.box(x - pt / 2, YF + 110, Z0, x + pt / 2, YF + 170, zr + 20); a.box(x - 80, YB - 190, Z0, x + 80, YB - 70, Z0 + 12); a.box(x - 80, YF + 85, Z0, x + 80, YF + 195, Z0 + 12); a.circ(x, YB - 130, 30, 'EQUIP-DETAIL'); a.circ(x, YF + 140, 30, 'EQUIP-DETAIL'); }
  // roof with fascia, slight fall to the front
  ext(a, [[X0 - 0, YF], [sx1 + 100, YF], [sx1 + 100, YB], [X0, YB]], 'z', zr + 20, zr + 90);
  a.box(X0, YF, zr + 90, sx1 + 100, YF + 40, zr + 250); a.box(X0, YB - 40, zr + 90, sx1 + 100, YB, zr + 220); a.box(X0, YF, zr + 90, X0 + 40, YB, zr + 220); a.box(sx1 + 60, YF, zr + 90, sx1 + 100, YB, zr + 220);
  a.cyl(X0 + 130, YF + 70, Z0 + 60, zr + 20, 28, 8);
  for (let x = X0 + 150; x < sx1 - 50; x += 450) a.box(x, YF + 40, zr + 90, x + 30, YB - 40, zr + 100);
  // glazed back and end panels
  for (let i = 0; i < nb; i++) {
    const xa = posts[i] + pt / 2, xb = posts[i + 1] - pt / 2;
    a.frame(xa, Z0 + 150, xb, zr, YB - 125, YB - 105, 35); a.box(xa + 35, YB - 118, Z0 + 185, xb - 35, YB - 112, zr - 35);
    a.box(xa, YB - 125, Z0 + 1000, xb, YB - 105, Z0 + 1040);
    a.line(xa, YB - 115, xb, YB - 115);
  }
  a.frame(X0 + 50, Z0 + 150, X0 + 90, zr, YF + 200, YB - 100, 30); a.box(X0 + 56, YF + 235, Z0 + 185, X0 + 84, YB - 135, zr - 35);
  // bench and lean rail
  a.box(X0 + 250, YB - 480, Z0 + 440, sx1 - 250, YB - 130, Z0 + 460);
  for (let y = YB - 470; y < YB - 140; y += 70) a.box(X0 + 250, y, Z0 + 460, sx1 - 250, y + 55, Z0 + 475);
  for (const x of [X0 + 270, (X0 + sx1) / 2, sx1 - 270]) { a.box(x - 18, YB - 460, Z0, x + 18, YB - 150, Z0 + 440); }
  a.xcyl(X0 + 250, sx1 - 250, YB - 160, Z0 + 1050, 20, 8);
  a.rect(X0 + 250, YB - 480, sx1 - 250, YB - 130, 'EQUIP-DETAIL');
  // advertising panel: a lit double-sided case on two posts, with its end frame
  const ax0 = sx1 + 220, ax1 = X1 - 50, ay = cy;
  for (const x of [ax0 + 80, ax1 - 80]) a.box(x - 40, ay - 55, Z0, x + 40, ay + 55, Z0 + 350);
  a.box(ax0, ay - 80, Z0 + 350, ax1, ay + 80, Z0 + 420);
  a.frame(ax0, Z0 + 420, ax1, Z1 - 150, ay - 80, ay + 80, 60);
  a.box(ax0 + 60, ay - 76, Z0 + 480, ax1 - 60, ay - 70, Z1 - 210); a.box(ax0 + 60, ay + 70, Z0 + 480, ax1 - 60, ay + 76, Z1 - 210);
  a.box(ax0 + 60, ay - 70, Z0 + 480, ax1 - 60, ay + 70, Z1 - 210);
  a.box(ax0 - 20, ay - 95, Z1 - 150, ax1 + 20, ay + 95, Z1);
  a.box(ax0 + 30, ay - 110, Z1 - 120, ax1 - 30, ay - 95, Z1 - 30);
  a.rect(ax0, ay - 80, ax1, ay + 80, 'EQUIP'); a.rect(ax0 - 20, ay - 95, ax1 + 20, ay + 95, 'EQUIP-DETAIL'); a.line(ax0 + 60, ay, ax1 - 60, ay, 'EQUIP-DETAIL');
  a.rect(X0, YF, sx1 + 100, YB); a.line(X0, YB - 105, sx1, YB - 105);
  a.log(`Added the post frame, tilted roof with fascia, ${nb} glazed back bays and end panel, slatted bench with lean rail, and the lit double-sided advertising case on its own posts (plan and 3D).`);
}

/* ---------------------------------------------------------------- trash receptacle */
function trash(a) {
  const { X0, X1, Z0, Z1, cx, cy, W, H } = a;
  const R = W / 2 - 20, ns = 22;
  a.circ(cx, cy, R + 15); a.circ(cx, cy, R * 0.55, 'EQUIP-DETAIL');
  lathe(a, [[R + 10, Z0 + 40], [R + 10, Z0 + 70], [R - 5, Z0 + 70], [R - 5, Z0 + 40], [R + 10, Z0 + 40]], [cx, cy, 0], 'z', 28);
  a.cyl(cx, cy, Z0 + 0, Z0 + 40, R - 20, 28);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) a.cyl(cx + dx * R * 0.6, cy + dy * R * 0.6, Z0, Z0 + 40, 14, 8);
  const zA = Z0 + 70, zB = Z0 + H * 0.82;
  for (let i = 0; i < ns; i++) { const th = (i / ns) * TAU; a.cyl(cx + Math.cos(th) * (R - 14), cy + Math.sin(th) * (R - 14), zA, zB, 11, 6); }
  for (const z of [zA, (zA + zB) / 2, zB - 20]) lathe(a, [[R - 25, z - 18], [R + 8, z - 18], [R + 8, z + 18], [R - 25, z + 18], [R - 25, z - 18]], [cx, cy, 0], 'z', 28);
  // liner visible inside
  lathe(a, [[R - 40, zA + 60], [R - 40, zB]], [cx, cy, 0], 'z', 28);
  // dome lid with a round opening, flap door, side handles
  lathe(a, [[R + 12, zB - 10], [R + 12, zB + 15], [R * 0.78, Z1 - 80], [R * 0.52, Z1 - 30], [R * 0.46, Z1 - 18], [R * 0.46, Z1 - 60]], [cx, cy, 0], 'z', 28);
  lathe(a, [[R * 0.46, Z1 - 55], [R * 0.52, Z1 - 55], [R * 0.52, Z1], [R * 0.46, Z1], [R * 0.46, Z1 - 55]], [cx, cy, 0], 'z', 28);
  a.box(cx - R * 0.46, cy - R * 0.06 - R * 0.5, Z1 - 60, cx + R * 0.46, cy - R * 0.5 + R * 0.06, Z1 - 55);
  a.xcyl(cx - 60, cx + 60, cy - R + 10, zB + 40, 10, 6); 
  a.ycyl(cy - R - 10, cy - R + 14, cx, zB - 120, 13, 8);
  a.log('Added the base ring and feet, slatted steel body with bands, liner, domed lid with opening ring and flap, and the lid handle (plan and 3D).');
}

/* ---------------------------------------------------------------- utility pole */
function utilityPole(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const R0 = D / 2, R1 = D * 0.36;
  a.cone(cx, cy, Z0, Z1 - 80, R0, R1, 20); a.cone(cx, cy, Z1 - 80, Z1, R1, R1 * 0.5, 20);
  a.cyl(cx, cy, Z0, Z0 + 600, R0 + 8, 20);   // ground sleeve
  a.circ(cx, cy, R0); a.circ(cx, cy, R1, 'EQUIP-HIDDEN');
  const rAt = (z) => R0 + (R1 - R0) * ((z - Z0) / (H - 80));
  const arm = (zc, len, ins, name2) => {   // crossarm with double braces and insulators
    a.box(cx - len / 2, cy - 55, zc, cx + len / 2, cy + 55, zc + 110);
    a.box(cx - 60, cy - rAt(zc) - 20, zc - 20, cx + 60, cy + rAt(zc) + 20, zc + 130);
    for (const s of [-1, 1]) { a.tube([[cx + s * 120, cy - 40, zc - 700], [cx + s * len * 0.38, cy - 40, zc + 10]], [20, 20], 6); a.tube([[cx + s * 120, cy + 40, zc - 700], [cx + s * len * 0.38, cy + 40, zc + 10]], [20, 20], 6); }
    for (let k = 0; k < ins; k++) {
      const x = ins === 3 ? cx + (k - 1) * len * 0.44 : cx + (k === 0 ? -1 : 1) * len * 0.4, z = zc + 110;
      a.cyl(x, cy, z, z + 60, 14, 6);
      for (let d = 0; d < 3; d++) a.cone(x, cy, z + 40 + d * 55, z + 90 + d * 55, 60 - d * 8, 36 - d * 6, 12);
      a.cyl(x, cy, z + 200, z + 250, 22, 8);
      a.tube([[x, cy, z + 240], [x + (k - (ins - 1) / 2) * 0, cy, z + 260]], [30, 30], 6);
      a.rect(x - 30, cy - 30, x + 30, cy + 30, 'EQUIP-DETAIL');
    }
    a.rect(cx - len / 2, cy - 55, cx + len / 2, cy + 55, 'EQUIP');
  };
  const z1 = Z1 - 600;
  arm(z1, W * 0.92, 3, 'primary');
  a.cyl(cx, cy, Z1 - 80, Z1 - 20, 28, 8); a.cone(cx, cy, Z1 - 20, Z1, 28, 14, 8);                      // top pin insulator
  a.cyl(cx, cy, Z1 - 20, Z1, 14, 6);
  arm(Z1 - 2000, W * 0.5, 2, 'secondary');
  // conductors: short droops from each insulator to the arm tips
  for (const s of [-1, 1]) { const x0 = cx + s * W * 0.44, x1 = cx + s * W * 0.5; a.tube([[x0, cy, z1 + 380], [(x0 + x1) / 2, cy, z1 + 330], [x1, cy, z1 + 300]], [12, 12, 12], 6); }
  // transformer can, secondary rack and a riser conduit
  const zt = Z0 + H * 0.66;
  a.cyl(cx + R1 + 160, cy, zt, zt + 800, 125, 20); a.cone(cx + R1 + 160, cy, zt + 800, zt + 880, 125, 100, 20);
  for (const dx of [-60, 60]) { a.cyl(cx + R1 + 160 + dx, cy, zt + 880, zt + 1000, 12, 6); a.cone(cx + R1 + 160 + dx, cy, zt + 1000, zt + 1060, 28, 18, 8); }
  a.box(cx + R1 - 10, cy - 30, zt + 150, cx + R1 + 40, cy + 30, zt + 700); a.box(cx + R1 - 10, cy - 30, zt + 650, cx + R1 + 40, cy + 30, zt + 700); a.circ(cx + R1 + 160, cy, 125, 'EQUIP-DETAIL');
  a.tube([[cx - R1 - 20, cy, Z0 + 600], [cx - R1 - 20, cy, Z1 - 2500]], [32, 32], 8);
  a.box(cx - R1 - 60, cy - 40, Z1 - 2500, cx - R1 + 10, cy + 40, Z1 - 2430);
  for (let z = Z0 + 1800, i = 0; z < Z1 - 3000; z += 450, i++) { const s = i % 2 ? 1 : -1; a.xcyl(cx + s * (rAt(z) - 8), cx + s * (rAt(z) + 130), cy, z, 12, 6); }
  a.box(cx + R0 - 12, cy - 35, Z0 + 3200, cx + R0 + 8, cy + 35, Z0 + 3400);
  a.rect(cx + R1 + 35, cy - 125, cx + R1 + 285, cy + 125, 'EQUIP-DETAIL');
  a.log('Added the tapered wood pole with ground sleeve, primary crossarm with braces and pin insulators, top insulator, secondary arm, transformer can with bushings, riser conduit, climbing steps and conductors (plan and 3D).');
}

/* ---------------------------------------------------------------- vendor cart with umbrella */
function vendorCart(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const C = (+(/([\d.]+) m cart/.exec(name) || [0, 1.5])[1]) * 1000, dep = 800, zc = Z0 + 2;
  const cx0 = cx - C / 2, cx1 = cx + C / 2, cy0 = cy - dep / 2, cy1 = cy + dep / 2;
  // chassis, cabinet, counter
  a.box(cx0, cy0 + 20, zc + 220, cx1, cy1 - 20, zc + 260);
  a.box(cx0 + 20, cy0 + 40, zc + 260, cx1 - 20, cy1 - 40, zc + 780);
  const nd = C > 1600 ? 3 : 2, dw = (C - 140) / nd;
  for (let i = 0; i < nd; i++) { a.box(cx0 + 70 + i * dw + 4, cy0 + 24, zc + 290, cx0 + 70 + (i + 1) * dw - 4, cy0 + 40, zc + 760); a.box(cx0 + 70 + i * dw + dw / 2 - 40, cy0 + 12, zc + 640, cx0 + 70 + i * dw + dw / 2 + 40, cy0 + 24, zc + 660); a.line(cx0 + 70 + i * dw, cy0 + 24, cx0 + 70 + i * dw, cy0 + 40, 'EQUIP-DETAIL'); }
  a.box(cx0 - 20, cy0 - 10, zc + 780, cx1 + 20, cy1 + 10, zc + 830);
  a.box(cx0 - 20, cy0 - 10, zc + 830, cx1 + 20, cy0 + 10, zc + 870); a.box(cx0 - 20, cy1 - 10, zc + 830, cx1 + 20, cy1 + 10, zc + 870);
  // wheels (4), a tow handle at the +X end, leg stand at the -X end
  for (const x of [cx0 + 160, cx1 - 160]) for (const y of [cy0 - 10, cy1 + 10]) { a.ycyl(y - 18, y + 18, x, zc + 150, 150, 16); a.ycyl(y - 6, y + 6, x, zc + 150, 40, 8); }
  a.ycyl(cy0, cy1, cx0 + 160, zc + 150, 14, 8); a.ycyl(cy0, cy1, cx1 - 160, zc + 150, 14, 8);
  bar(a, [[cx1, cy0 + 60, zc + 400], [cx1 + 200, cy0 + 60, zc + 900], [cx1 + 200, cy1 - 60, zc + 900], [cx1, cy1 - 60, zc + 400]], 18, 8);
  for (const y of [cy0 + 60, cy1 - 60]) a.cyl(cx0 + 40, y, zc + 20, zc + 220, 16, 8);
  // sneeze guard over the front half of the counter, a gas bottle and a cooler
  a.frame(cx0 + 60, zc + 870, cx1 - 400, zc + 1100, cy0 + 40, cy0 + 50, 20); a.box(cx0 + 80, cy0 + 43, zc + 890, cx1 - 420, cy0 + 47, zc + 1080);
  a.cyl(cx1 - 160, cy1 - 150, zc + 870, zc + 1220, 120, 14); a.ell(cx1 - 160, cy1 - 150, zc + 1220, 120, 120, 50, 14, 6);
  a.box(cx1 - 380, cy0 + 120, zc + 870, cx1 - 200, cy0 + 520, zc + 1010);
  // the umbrella: pole through the cart, ribbed canopy and a scalloped valance
  const up = mn(W, D) / 2 - 20, pz0 = zc + 830, ztop = Z1 - 5;
  a.cyl(cx, cy, pz0, ztop - 40, 22, 10); a.cyl(cx, cy, zc + 780, pz0 + 70, 46, 12);
  lathe(a, [[up, ztop - 580], [up * 0.7, ztop - 360], [up * 0.38, ztop - 150], [0, ztop - 40]], [cx, cy, 0], 'z', 24);
  lathe(a, [[up, ztop - 620], [up, ztop - 580]], [cx, cy, 0], 'z', 24);
  lathe(a, [[up * 0.99, ztop - 650], [up * 0.99, ztop - 580], [up * 0.96, ztop - 580], [up * 0.96, ztop - 650]], [cx, cy, 0], 'z', 24);
  for (let k = 0; k < 8; k++) { const th = (k / 8) * TAU; a.tube([[cx, cy, ztop - 110], [cx + Math.cos(th) * up * 0.85, cy + Math.sin(th) * up * 0.85, ztop - 520]], [10, 10], 6); a.tube([[cx, cy, pz0 + 700], [cx + Math.cos(th) * up * 0.5, cy + Math.sin(th) * up * 0.5, ztop - 330]], [6, 6], 6); }
  a.cone(cx, cy, ztop - 40, ztop, 22, 8, 8); a.cyl(cx, cy, pz0 + 600, pz0 + 700, 30, 10);
  a.circ(cx, cy, up, 'EQUIP-HIDDEN'); a.circ(cx, cy, 22);
  a.rect(cx0 - 20, cy0 - 10, cx1 + 20, cy1 + 10);
  for (const x of [cx0 + 160, cx1 - 160]) { a.rect(x - 150, cy0 - 28, x + 150, cy0 + 8, 'EQUIP-DETAIL'); a.rect(x - 150, cy1 - 8, x + 150, cy1 + 28, 'EQUIP-DETAIL'); }
  a.line(cx1 + 200, cy0 + 60, cx1 + 200, cy1 - 60, 'EQUIP-DETAIL'); a.circ(cx1 - 160, cy1 - 150, 120, 'EQUIP-DETAIL');
  a.log(`Added the ${C / 1000} m push cart (cabinet doors, counter with lip, four wheels, tow handle, sneeze guard, gas bottle) under a ribbed octagonal-style umbrella canopy with valance on a through pole (plan and 3D).`);
}

/* ---------------------------------------------------------------- concrete walkway */
function walkway(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const nx = mx(1, Math.round(W / 1250)), pw = W / nx, nz = mx(1, Math.round(D / 1250)), pd = D / nz;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.45);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = X0 + i * pw + 4, xb = X0 + (i + 1) * pw - 4, ya = YF + j * pd + 4, yb = YF + (j + 1) * pd - 4;
    a.box(xa, ya, Z0 + H * 0.45, xb, yb, Z1 - 3);
    for (let x = xa + 30; x < xb - 20; x += 45) a.box(x, ya + 6, Z1 - 3, x + 4, yb - 6, Z1);   // broom finish
    a.rect(xa, ya, xb, yb, 'EQUIP-DETAIL');
  }
  a.box(X0, YF, Z0, X1, YF + 8, Z1); a.box(X0, YB - 8, Z0, X1, YB, Z1);   // trowelled edges
  a.rect(X0, YF, X1, YB);
  for (let i = 1; i < nx; i++) a.line(X0 + i * pw, YF, X0 + i * pw, YB, 'EQUIP-HIDDEN');
  a.log(`Added the compacted base, ${nx * nz} poured slab panels with control joints, broom finish and trowelled edges (plan and 3D).`);
}

/* ---------------------------------------------------------------- wheel stop */
function wheelStop(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const rub = /rubber/i.test(name), hz = (f) => Z0 + H * f;
  // a rounded, tapered section: half widths by height fraction
  const sec = rub ? [[0, 1], [0.12, 1], [0.35, 0.9], [0.7, 0.72], [0.9, 0.6], [1, 0.52]] : [[0, 1], [0.1, 1], [0.3, 0.92], [0.55, 0.8], [0.8, 0.68], [0.95, 0.6], [1, 0.52]];
  const slab = (x0, x1, k) => { for (let i = 0; i < sec.length - 1; i++) { const wa = (D / 2) * sec[i][1] * k, wb = (D / 2) * sec[i + 1][1] * k; ext(a, [[cy - wa, hz(sec[i][0])], [cy + wa, hz(sec[i][0])], [cy + wb, hz(sec[i + 1][0])], [cy - wb, hz(sec[i + 1][0])]], 'x', x0, x1); } };
  const e1 = rub ? 25 : 45;
  slab(X0 + e1 * 2, X1 - e1 * 2, 1); slab(X0 + e1, X0 + e1 * 2, 0.95); slab(X1 - e1 * 2, X1 - e1, 0.95); slab(X0, X0 + e1, 0.88); slab(X1 - e1, X1, 0.88);
  const inset = rub ? W * 0.16 : mn(260, W * 0.14);
  for (const x of [X0 + inset, X1 - inset]) {
    lathe(a, [[34, Z1 - 6], [34, Z1], [18, Z1], [18, Z1 - 6]], [x, cy, 0], 'z', 14);          // countersunk collar
    a.cyl(x, cy, Z1 - 30, Z1 - 4, 12, 8); a.circ(x, cy, 34, 'EQUIP-DETAIL'); a.circ(x, cy, 12, 'EQUIP-DETAIL');
  }
  if (rub) {
    for (let x = X0 + 110; x < X1 - 90; x += 55) { if (Math.abs(x - X0 - inset) < 50 || Math.abs(x - X1 + inset) < 50) continue; a.box(x, cy - D * 0.2, Z1, x + 26, cy + D * 0.2, Z1 + 0); a.box(x, cy - D * 0.26, Z1 - 9, x + 26, cy + D * 0.26, Z1); }
    a.box(X0 + e1 * 2, cy - D * 0.48, hz(0.12), X1 - e1 * 2, cy - D * 0.46, hz(0.3)); a.box(X0 + e1 * 2, cy + D * 0.46, hz(0.12), X1 - e1 * 2, cy + D * 0.48, hz(0.3));
    for (const sd of [-1, 1]) for (const x of [X0 + 140, X1 - 140]) a.xcyl(x - 25, x + 25, cy + sd * D * 0.49, hz(0.08), 9, 8);   // drain slots
    a.rect(X0, cy - D / 2, X1, cy + D / 2); a.rect(X0 + e1, cy - D * 0.3, X1 - e1, cy + D * 0.3, 'EQUIP-DETAIL');
    for (let x = X0 + 110; x < X1 - 90; x += 55) a.line(x, cy - D * 0.24, x, cy + D * 0.24, 'EQUIP-DETAIL');
  } else {
    for (const f of [0.3, 0.7]) a.box(X0 + e1 * 2 + (X1 - X0 - e1 * 4) * f - 25, cy - D * 0.3, Z1, X0 + e1 * 2 + (X1 - X0 - e1 * 4) * f + 25, cy + D * 0.3, Z1 + 0);
    a.box(X0 + e1 * 2, cy - D * 0.42, hz(0.25), X1 - e1 * 2, cy - D * 0.41, hz(0.5));   // painted band
    for (const x of [X0 + W * 0.3, X0 + W * 0.7]) for (const sd of [-1, 1]) { bar(a, [[x - 30, cy + sd * D * 0.2, Z1 - 2], [x - 30, cy + sd * D * 0.2, Z1 + 0], [x + 30, cy + sd * D * 0.2, Z1 + 0]], 3, 4); }
    for (const x of [X0 + W * 0.3, X0 + W * 0.7]) { lathe(a, [[40, Z1 - 4], [40, Z1], [0, Z1]], [x, cy, 0], 'z', 12); }   // lifting pockets
    for (let x = X0 + e1 * 2 + 150; x < X1 - e1 * 2 - 100; x += 300) a.box(x, cy - D * 0.5, Z0, x + 20, cy - D * 0.5 + 8, Z0 + 14);   // drainage notches
    a.rect(X0, cy - D / 2, X1, cy + D / 2); a.rect(X0 + e1, cy - D * 0.3, X1 - e1, cy + D * 0.3, 'EQUIP-DETAIL');
    for (const x of [X0 + e1, X1 - e1]) a.line(x, cy - D / 2, x, cy + D / 2, 'EQUIP-DETAIL');
  }
  a.log(rub ? 'Added the molded rubber body with rounded section, ribbed top, reflective strips, drain slots, end chamfers and two countersunk anchor bolts (plan and 3D).' : 'Added the precast concrete block with the rounded, chamfered section and chamfered ends, two countersunk dowel anchors, lifting pockets, drainage notches and a paint band (plan and 3D).');
}

/* ---------------------------------------------------------------- windsock */
function windsock(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const L = (+(/([\d.]+) m sock/.exec(name) || [0, 2.5])[1]) * 1000, px = X0 + 280;
  const r0 = L * 0.15, r1 = r0 * 0.45, zc = Z1 - r0 - 40;
  a.box(px - 200, cy - 200, Z0, px + 200, cy + 200, Z0 + 20);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(px + sx * 150, cy + sy * 150, Z0 + 20, Z0 + 55, 14, 8); a.box(px + sx * 150 - 25, cy + sy * 150 - 25, Z0 + 55, px + sx * 150 + 25, cy + sy * 150 + 25, Z0 + 62); }
  a.cone(px, cy, Z0 + 20, zc - 100, 100, 55, 16);
  a.cyl(px, cy, Z0 + 20, Z0 + 420, 118, 16);              // hinged base sleeve
  a.cyl(px, cy, Z0 + 420, Z0 + 460, 135, 16);
  a.cyl(px, cy, zc - 100, zc - 40, 70, 14);                // swivel
  a.cyl(px, cy, zc - 40, zc + 10, 40, 10);
  a.xcyl(px, px + 190, cy, zc, 22, 10);                    // arm to the sock ring
  const rx = px + 190;
  // sock ring: a torus of short tubes + 4 spokes
  const nrg = 20;
  const ring = [];
  for (let k = 0; k <= nrg; k++) { const th = (k / nrg) * TAU; ring.push([rx, cy + Math.cos(th) * r0, zc + Math.sin(th) * r0]); }
  for (let k = 0; k < nrg; k++) a.tube([ring[k], ring[k + 1]], [14, 14], 6);
  for (let k = 0; k < 4; k++) { const th = (k / 4) * TAU + 0.4; a.tube([[rx, cy, zc], [rx, cy + Math.cos(th) * r0, zc + Math.sin(th) * r0]], [8, 8], 6); }
  // sock: five bands, alternating, each slightly proud
  const nbnd = 5, bl = (L - 120) / nbnd;
  for (let b = 0; b < nbnd; b++) {
    const ra = r0 + (r1 - r0) * (b / nbnd), rb = r0 + (r1 - r0) * ((b + 1) / nbnd), x0 = rx + 40 + b * bl, k = b % 2 ? 16 : 0;
    lathe(a, [[ra - 4 + k, 0], [rb - 4 + k, bl], [rb - 12, bl], [ra - 12, 0], [ra - 4 + k, 0]], [x0, cy, zc], 'x', 24);
  }
  a.tube([[rx + L - 80, cy, zc], [rx + L, cy, zc - 10]], [3, 3], 4);
  a.circ(px, cy, 100); a.circ(px, cy, 135, 'EQUIP-DETAIL'); a.rect(px - 200, cy - 200, px + 200, cy + 200, 'EQUIP-DETAIL');
  a.line(px, cy, rx + L - 80, cy);
  a.line(rx + 40, cy - r0, rx + L - 80, cy - r1); a.line(rx + 40, cy + r0, rx + L - 80, cy + r1);
  for (let b = 1; b < nbnd; b++) { const x = rx + 40 + b * bl, rr = r0 + (r1 - r0) * (b / nbnd); a.line(x, cy - rr, x, cy + rr, 'EQUIP-DETAIL'); }
  a.log(`Added the base plate with anchor bolts, hinged sleeve and tapered pole, swivel head, sock ring with spokes and the ${nbnd}-band tapered sock (plan and 3D).`);
}

/* ---------------------------------------------------------------- wood deck */
function woodDeck(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const stairRun = mn(900, D * 0.2), yd0 = YF + stairRun, tb = 28, jd = mn(140, H * 0.3), bd = jd;
  const zb = Z1 - tb, zj = zb - jd, zm = zj - bd;
  // deck blocks and beams
  const bx = [X0 + W * 0.18, cx, X1 - W * 0.18];
  for (const x of bx) {
    a.box(x - 45, yd0 + 60, zm, x + 45, YB - 60, zj);
    for (let y = yd0 + 300; y < YB - 100; y += 1500) { a.box(x - 110, y - 110, Z0, x + 110, y + 110, zm - 0); a.rect(x - 110, y - 110, x + 110, y + 110, 'EQUIP-HIDDEN'); }
  }
  for (let y = yd0 + 40; y < YB - 60; y += 400) a.box(X0 + 40, y, zj, X1 - 40, y + 38, zb);   // joists
  a.box(X0 + 40, yd0 + 40, zj, X1 - 40, yd0 + 78, zb); a.box(X0 + 40, YB - 78, zj, X1 - 40, YB - 40, zb); a.box(X0 + 40, yd0 + 40, zj, X0 + 78, YB - 40, zb); a.box(X1 - 78, yd0 + 40, zj, X1 - 40, YB - 40, zb);
  // ledger against the house at the back, with bolts
  a.box(X0 + 40, YB - 38, zj - 10, X1 - 40, YB, zb); for (let x = X0 + 250; x < X1 - 100; x += 500) { a.xcyl(x - 5, x + 5, YB - 38, zj + jd / 2, 12, 6); a.ycyl(YB - 46, YB - 38, x, zj + jd / 2, 18, 6); }
  // decking boards, running front-to-back with one staggered butt joint
  const bwid = 140, gap = 6, nB = Math.floor((W - 20) / (bwid + gap));
  const x00 = cx - (nB * (bwid + gap) - gap) / 2;
  for (let i = 0; i < nB; i++) {
    const xa = x00 + i * (bwid + gap), xb = xa + bwid, mid = yd0 + (YB - yd0) * (i % 2 ? 0.4 : 0.62);
    a.box(xa, yd0, zb, xb, mid - 3, Z1); a.box(xa, mid + 3, zb, xb, YB, Z1);
    a.line(xa, yd0, xa, YB, 'EQUIP-DETAIL');
    for (let y = yd0 + 200; y < YB - 150; y += 400) a.cyl(xa + 25, y + 20, Z1, Z1 + 0.5, 3, 4);
  }
  a.box(X0, yd0 - 28, zj, X1, yd0, Z1); a.box(X0, yd0, zj, X0 + 28, YB, Z1); a.box(X1 - 28, yd0, zj, X1, YB, Z1);   // fascia
  // stairs down the front
  const sw = mn(1200, W * 0.4), sx0 = cx - sw / 2, sx1 = cx + sw / 2, nR = 3, rh = (Z1 - Z0) / nR, run = stairRun / nR;
  for (const x of [sx0, sx1 - 40]) ext(a, [[YF, Z0], [yd0, Z1 - tb], [yd0, mx(Z0 + 10, Z1 - tb - 190)], [YF + (190 / (Z1 - Z0)) * stairRun, Z0]], 'x', x, x + 40);
  for (let j = 0; j < nR - 1; j++) { const z = Z0 + (j + 1) * rh; a.box(sx0 + 40, YF + j * run + 20, z - 25, sx1 - 40, YF + (j + 1) * run + 40, z); }
  a.rect(X0, yd0, X1, YB); a.rect(sx0, YF, sx1, yd0);
  for (let j = 0; j < nR; j++) a.line(sx0, YF + j * run, sx1, YF + j * run, 'EQUIP-DETAIL');
  a.line(X0, YB - 38, X1, YB - 38, 'EQUIP-HIDDEN');
  a.log('Added the deck blocks and beams, joists with rim joists, the ledger with bolts, spaced decking boards with butt joints, fascia and the three-step stair (plan and 3D).');
}

/* ---------------------------------------------------------------- wood fence */
function woodFence(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const priv = /privacy/i.test(name), pw = 138, gap = priv ? 5 : 60, pt = 19, ps = 90;
  const nPost = mx(2, Math.ceil(W / 2600) + 1);
  const xs = Array.from({ length: nPost }, (_, i) => X0 + ps / 2 + (i * (W - ps)) / (nPost - 1));
  const yp0 = cy - 40, yp1 = cy + 40, yPick0 = cy - 25, yPick1 = yPick0 + pt, yr0 = yPick1, yr1 = yr0 + 38;
  for (const x of xs) { a.box(x - ps / 2, yp0, Z0, x + ps / 2, yp1, Z1 - 30); a.box(x - ps / 2 - 8, yp0 - 8, Z1 - 30, x + ps / 2 + 8, yp1 + 8, Z1 - 15); ext(a, [[x - ps / 2 - 8, yp0 - 8], [x + ps / 2 + 8, yp0 - 8], [x + ps / 2 + 8, yp1 + 8], [x - ps / 2 - 8, yp1 + 8]], 'z', Z1 - 15, Z1 - 15.01); a.cone(x, cy, Z1 - 15, Z1, 52, 18, 4); a.rect(x - ps / 2, yp0, x + ps / 2, yp1); }
  const rz = priv ? [Z0 + 250, Z0 + H * 0.5, Z1 - 250] : [Z0 + 300, Z1 - 300];
  for (let s = 0; s < nPost - 1; s++) {
    const xa = xs[s] + ps / 2, xb = xs[s + 1] - ps / 2;
    for (const z of rz) { a.box(xa, yr0, z - 19, xb, yr1, z + 19); a.box(xa - 4, yr0, z - 30, xa + 4, yr1, z + 30); a.box(xb - 4, yr0, z - 30, xb + 4, yr1, z + 30); }
    const n = Math.floor((xb - xa + gap) / (pw + gap)), x00 = xa + ((xb - xa) - (n * (pw + gap) - gap)) / 2;
    for (let i = 0; i < n; i++) {
      const xp = x00 + i * (pw + gap), top = Z1 - 8, bot = Z0 + (priv ? 90 : 60);
      ext(a, [[xp, bot], [xp + pw, bot], [xp + pw, top - 30], [xp + pw / 2, top], [xp, top - 30]], 'y', yPick0, yPick1);
      if (!priv) a.line(xp, cy, xp + pw, cy, 'EQUIP-DETAIL');
      for (const z of rz) a.cyl(xp + pw / 2, yPick0 - 1, z, z + 0.01, 0.1, 3) || a.ycyl(yPick0 - 3, yPick0, xp + pw / 2, z, 4, 5);
    }
    if (priv) { a.box(xa, yPick0 - 2, Z0 + 20, xb, yPick1 + 2, Z0 + 90); a.box(xa - 2, yPick0 - 12, Z1 - 8, xb + 2, yr1, Z1 + 0); a.box(xa, yPick0 - 15, Z1 - 70, xb, yPick0 - 2, Z1 - 8 + 0); }
    a.line(xa, yp0 + 20, xb, yp0 + 20, 'EQUIP-DETAIL'); a.line(xa, yp1 - 20, xb, yp1 - 20, 'EQUIP-DETAIL');
  }
  a.rect(X0, yp0, X1, yp1, 'EQUIP');
  a.log(`Added the 4x4 posts with caps, ${rz.length} rails, ${priv ? 'tight dog-ear pickets, kick board and cap rail' : 'spaced dog-ear pickets'} and nailed fixings (plan and 3D).`);
}

export default [
  [/precast barrier run/i, barrier],
  [/shipping container/i, container],
  [/stair tower/i, stairTower],
  [/wheel wash bay/i, wheelWash],
  [/(speed limit|stop|yield) sign/i, sign],
  [/stone patio/i, patio],
  [/stone wall/i, stoneWall],
  [/storm manhole/i, manhole],
  [/swimming pool/i, pool],
  [/temporary construction fence/i, tempFence],
  [/tower crane mast/i, craneBase],
  [/traffic signal pole/i, signalPole],
  [/transit shelter/i, shelter],
  [/trash receptacle/i, trash],
  [/utility pole/i, utilityPole],
  [/vendor cart/i, vendorCart],
  [/walkway/i, walkway],
  [/wheel stop/i, wheelStop],
  [/windsock/i, windsock],
  [/wood deck/i, woodDeck],
  [/wood (privacy )?fence/i, woodFence],
];
