/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, tools: 199 more hand tools, power tools, workshop machines and storage. Original geometry; generic shapes by type and size class, no maker or model. */
import { fam, cab, Acc } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;
/** inches, rounded up to a quarter inch, for a size in mm */
const U = (mm) => m.ceil(mm / IN * 4) / 4;

// ------------------------------------------------------------------------------------------ helpers
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** convex polygon [[x,z],...] extruded along Y between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** closed torus. plane 'xz' (axis Y), 'yz' (axis X), 'xy' (axis Z) */
function ring(a, plane, cx, cy, cz, R, r, seg_ = 24, sides = 6) {
  const P = (i, j) => {
    const t = (i / seg_) * 2 * PI, f = (j / sides) * 2 * PI, rr = R + r * m.cos(f), q = r * m.sin(f), c = m.cos(t) * rr, s2 = m.sin(t) * rr;
    return plane === 'xz' ? [cx + c, cy + q, cz + s2] : plane === 'yz' ? [cx + q, cy + c, cz + s2] : [cx + c, cy + s2, cz + q];
  };
  for (let i = 0; i < seg_; i++) for (let j = 0; j < sides; j++) { const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); a.t.push([A, B, C], [A, C, D]); }
}
/** a base disc with a short post; the tool starts at z = Z0 + h */
function stand(a, cx, cy, r, h) { r = m.min(r, a.D / 2 - 3, a.W / 2 - 3); a.cyl(cx, cy, a.Z0, a.Z0 + 14, r, 22); a.cyl(cx, cy, a.Z0 + 14, a.Z0 + h, 12, 10); a.circ(cx, cy, r, 'EQUIP-DETAIL'); }
/** two small saddle blocks to rest a long tool on, at x positions xs, centred on cy, top at z */
function saddles(a, xs, cy, z, w = 60) { for (const x of xs) { a.box(x - 22, cy - w / 2, a.Z0, x + 22, cy + w / 2, z); a.rect(x - 22, cy - w / 2, x + 22, cy + w / 2, 'EQUIP-DETAIL'); } }
/** a swollen grip tube from p to q */
function grip(a, p, q, r, sides = 10) { const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; a.tube([p, mid, q], [r * 0.9, r * 1.08, r * 0.9], sides); }
/** ribs around a vertical grip */
function ribs(a, cx, cy, z0, z1, r, n = 6) { for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (i + 0.5) / n; a.cyl(cx, cy, z - 1.5, z + 1.5, r, 12); } }
function legs4(a, x0, x1, y0, y1, z0, z1, r = 20, splay = 0) { for (const [x, y, sx, sy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]]) a.tube([[x, y, z1], [x + sx * splay, y + sy * splay, z0]], [r, r], 8); }
function handwheel(a, x, y, z, R, axis = 'y') {
  if (axis === 'y') { ring(a, 'xz', x, y, z, R, 4, 22, 5); a.ycyl(y - 8, y + 8, x, z, 12, 8); for (let i = 0; i < 4; i++) { const t = (i / 4) * PI * 2; a.tube([[x, y, z], [x + m.cos(t) * R, y, z + m.sin(t) * R]], [3, 3], 4); } a.ell(x + R * 0.7, y - 4, z + R * 0.7, 9, 9, 9, 6, 4); }
  else { ring(a, 'yz', x, y, z, R, 4, 22, 5); a.xcyl(x - 8, x + 8, y, z, 12, 8); for (let i = 0; i < 4; i++) { const t = (i / 4) * PI * 2; a.tube([[x, y, z], [x, y + m.cos(t) * R, z + m.sin(t) * R]], [3, 3], 4); } }
}
function gauge(a, x, y, z, r = 22) { a.ycyl(y - 12, y, x, z, r, 14); a.ycyl(y - 14, y - 12, x, z, r * 0.8, 14); a.circ(x, y, r, 'EQUIP-DETAIL'); }
/** vertical wheels pair: wheel of radius r with hub, axis along X between x0 and x1 */
function wheelX(a, x0, x1, y, z, r) { a.xcyl(x0, x1, y, z, r, 18); a.xcyl(x0 - 2, x1 + 2, y, z, r * 0.45, 12); }
/** a cabinet drawn into a sub-box of the body */
function subCab(a, x0, w, z0, h, o, yf = a.YF) { const sub = new Acc({ x: x0, y: yf, z: z0, w, h }); cab(sub, o); for (const t of sub.t) a.t.push(t); for (const p of sub.p) a.p.push(p); }
function caster4(a, x0, x1, y0, y1, r = 38) { for (const [x, y] of [[x0 + 40, y0 + 40], [x1 - 40, y0 + 40], [x0 + 40, y1 - 40], [x1 - 40, y1 - 40]]) { a.box(x - 22, y - 22, a.Z0 + r * 2 - 4, x + 22, y + 22, a.Z0 + r * 2 + 6); a.xcyl(x - 14, x + 14, y, a.Z0 + r, r, 14); a.box(x - 18, y - 4, a.Z0 + r, x - 14, y + 4, a.Z0 + r * 2); a.box(x + 14, y - 4, a.Z0 + r, x + 18, y + 4, a.Z0 + r * 2); } }
/** a hex socket / nut body with axis along Z */
function hexZ(a, x, y, z0, z1, r) { a.cyl(x, y, z0, z1, r, 6); }
/** a pistol-grip handle: grip from the body down to the floor on a foot; hx = x of the grip top, lean = x offset at the foot */
function pistol(a, o) {
  const { Z0 } = a, cy = o.y ?? a.YF / 2, zb = Z0 + o.zb, hx = o.hx, hr = o.hr ?? 22;
  grip(a, [hx, cy, zb - o.Rm * 0.7], [hx + o.lean, cy, Z0 + o.bat], hr);
  a.box(hx - o.bw / 2 + o.lean, cy - o.bd / 2, Z0, hx + o.bw / 2 + o.lean, cy + o.bd / 2, Z0 + o.bat); a.rect(hx - o.bw / 2 + o.lean, cy - o.bd / 2, hx + o.bw / 2 + o.lean, cy + o.bd / 2, 'EQUIP');
  if (o.trigger !== false) a.box(hx - hr * 1.5, cy - hr * 0.3, zb - o.Rm * 0.7 - 36, hx - hr * 0.85, cy + hr * 0.3, zb - o.Rm * 0.7 - 2);
}
/** a flat bent strip: segs [[angle from vertical (deg, + toward +x), length mm], ...], width w measured across, extruded y0..y1. returns the end point [x, z] */
function strip(a, x, z, w, y0, y1, segs) {
  for (const [th, len] of segs) {
    const t = th * PI / 180, dx = m.sin(t), dz = m.cos(t), nx = m.cos(t), nz = -m.sin(t), x1 = x + dx * len, z1 = z + dz * len;
    prismY(a, [[x + nx * w / 2, z + nz * w / 2], [x - nx * w / 2, z - nz * w / 2], [x1 - nx * w / 2, z1 - nz * w / 2], [x1 + nx * w / 2, z1 + nz * w / 2]], y0, y1); x = x1; z = z1;
  }
  return [x, z];
}

// ------------------------------------------------------------------------------------------ hand tools
const HK = [['adjustable tubular frame, 10 in blade', { bl: 254, tube: 1 }], ['adjustable tubular frame, 12 in blade', { bl: 305, tube: 1 }], ['fixed flat-bar frame, 12 in blade', { bl: 305 }], ['junior frame, 6 in blade', { bl: 152, mini: 1 }]];
const DC = [['5 in', { L: 127 }], ['6 in', { L: 152 }], ['7 in', { L: 178 }], ['8 in', { L: 203 }]];
const HX = [['2 mm', 2, 80, 22], ['3 mm', 3, 90, 25], ['4 mm', 4, 106, 28], ['5 mm', 5, 120, 32], ['6 mm', 6, 138, 36], ['8 mm', 8, 158, 42], ['10 mm', 10, 180, 46], ['1.5 mm', 1.5, 70, 18], ['12 mm', 12, 200, 52]].map(([l, s, L, S]) => [l, { s, L, S }]);
const SK = [['shallow, 10 mm hex', 10, 0], ['shallow, 13 mm hex', 13, 0], ['shallow, 17 mm hex', 17, 0], ['shallow, 19 mm hex', 19, 0], ['shallow, 24 mm hex', 24, 0], ['deep, 13 mm hex', 13, 1], ['deep, 17 mm hex', 17, 1], ['deep, 19 mm hex', 19, 1], ['deep, 22 mm hex', 22, 1], ['deep, 27 mm hex', 27, 1], ['shallow, 8 mm hex', 8, 0], ['shallow, 14 mm hex', 14, 0], ['deep, 10 mm hex', 10, 1], ['deep, 24 mm hex', 24, 1]].map(([l, h, d]) => [l, { h, deep: d }]);
const PK = [['1 in flexible blade', { bw: 25, bl: 80, hl: 100 }], ['1-1/2 in flexible blade', { bw: 38, bl: 90, hl: 105 }], ['2 in flexible blade', { bw: 51, bl: 100, hl: 110 }], ['3 in flexible blade', { bw: 76, bl: 110, hl: 120 }], ['4 in stiff blade', { bw: 102, bl: 115, hl: 125 }], ['6 in taping blade', { bw: 152, bl: 130, hl: 135 }]];
const UK = [['snap-off, 9 mm blade', { L: 150, bw: 19, bt: 11, bl: 38, snap: 1 }], ['snap-off, 18 mm blade', { L: 175, bw: 26, bt: 14, bl: 44, snap: 1 }], ['fixed blade, 3 in', { L: 165, bw: 24, bt: 16, bl: 76, fixed: 1 }], ['heavy trapezoid blade', { L: 150, bw: 30, bt: 18, bl: 35, trap: 1 }]];
const TS = [['straight cut, 10 in', { L: 254, k: 0 }], ['left cut, 10 in', { L: 254, k: -1 }], ['right cut, 10 in', { L: 254, k: 1 }], ['compound leverage, 12 in', { L: 305, k: 0, comp: 1 }]];
const CC = [['2 in opening', { open: 51, reach: 40 }], ['3 in opening', { open: 76, reach: 52 }], ['4 in opening', { open: 102, reach: 64 }], ['6 in opening', { open: 152, reach: 90 }], ['8 in opening', { open: 203, reach: 115 }]];
const CG = [['10 oz skeleton frame', { bl: 215, br: 24, sk: 1 }], ['10 oz ratchet frame', { bl: 215, br: 24 }], ['29 oz skeleton frame', { bl: 250, br: 33, sk: 1 }], ['29 oz closed barrel', { bl: 250, br: 33, barrel: 1 }]];
const CH = [['small, 30 ft', { cw: 52, ch: 46 }], ['standard, 50 ft', { cw: 64, ch: 56 }], ['large, 100 ft', { cw: 80, ch: 70 }]];
const PC = [['mini, 1/8 to 1 in', { R: 22, L: 120 }], ['standard, 1/8 to 1-1/8 in', { R: 28, L: 150 }], ['large, 1/2 to 2 in', { R: 44, L: 230 }], ['heavy chain pattern, 2 in', { R: 52, L: 300, chain: 1 }]];
const ND = [['5.5 mm', 5.5], ['6 mm', 6], ['7 mm', 7], ['8 mm', 8], ['9 mm', 9], ['10 mm', 10], ['11 mm', 11], ['13 mm', 13]].map(([l, h]) => [l, { h }]);
const RV = [['handheld, 10 in', { L: 254, lev: 1 }], ['handheld, 12 in with swivel head', { L: 305, lev: 1, sw: 1 }], ['long-reach lazy tong, 18 in', { L: 457, lazy: 1 }]];
const WS = [['automatic, 7 in', { L: 178, auto: 1 }], ['adjustable screw, 7 in', { L: 178 }], ['cable stripper, 8 in', { L: 203, cable: 1 }]];

/** a handle pair that crosses at a pivot: used by cutters and snips. y thickness t */
function cross(a, cx, cy, zb, zp, hw, t, gripLen) {
  prismY(a, [[cx - hw * 2.1, zb], [cx - hw * 0.7, zb], [cx + hw * 0.4, zp], [cx - hw * 0.6, zp]], cy - t, cy + t);
  prismY(a, [[cx + hw * 0.7, zb], [cx + hw * 2.1, zb], [cx + hw * 0.6, zp], [cx - hw * 0.4, zp]], cy - t, cy + t);
  for (const s of [-1, 1]) prismY(a, [[cx + s * hw * 0.75, zb], [cx + s * hw * 2.25, zb], [cx + s * hw * 1.45, zb + gripLen], [cx + s * hw * 0.62, zb + gripLen]], cy - t - 2.5, cy + t + 2.5);
  a.ycyl(cy - t - 3, cy + t + 3, cx, zp, hw * 0.5, 14);
}

const HAND = [
  fam({ cat: 'tools/hand', title: 'Generic hacksaw on saddles',
    desc: (v) => `Hacksaw lying on two saddles: ${v.tube ? 'an adjustable tubular frame' : v.mini ? 'a light junior frame' : 'a fixed flat-bar frame'}, a ${m.round(v.bl / IN)} in blade held between two pins, a moulded D handle with a finger opening and a wing nut tensioner at the far post.`,
    vs: HK.map(([l, p]) => [l, U(p.bl + 125), 2.25, U(130), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, Lt = v.bl + 115, x0 = cx - Lt / 2, zb = Z0 + 24, xb0 = x0 + 95, xb1 = xb0 + v.bl, zs = zb + (v.mini ? 62 : 78); a.outline();
      saddles(a, [xb0 + 30, xb1 - 30], cy, zb, 40);
      a.box(xb0, cy - 0.8, zb, xb1, cy + 0.8, zb + 13); for (let x = xb0 + 2; x < xb1 - 2; x += 6) a.box(x, cy - 1.1, zb + 11, x + 2, cy + 1.1, zb + 14);
      if (v.tube) { a.tube([[xb0 + 4, cy, zb + 6], [xb0 + 4, cy, zs - 6], [xb0 + 10, cy, zs], [xb1 - 10, cy, zs], [xb1 - 4, cy, zs - 6], [xb1 - 4, cy, zb + 6]], [6, 6, 6, 6, 6, 6], 8); a.tube([[xb0 + 40, cy, zs + 4], [xb0 + 70, cy, zs + 4]], [7.5, 7.5], 8); }
      else { a.box(xb0, cy - 3, zs - 3, xb1 + 4, cy + 3, zs + 6); a.box(xb0 - 2, cy - 3, zb, xb0 + 8, cy + 3, zs); a.box(xb1 - 4, cy - 3, zb, xb1 + 4, cy + 3, zs); }
      prismY(a, [[x0 + 6, zb + 10], [x0, zs + 12], [x0 + 22, zs + 34], [xb0 + 12, zs + 34], [xb0 + 12, zs - 8], [x0 + 74, zs - 8], [x0 + 66, zb + 10]], cy - 12, cy + 12); a.box(x0 + 40, cy - 14, zs - 4, x0 + 62, cy + 14, zs + 14);
      for (const x of [xb0, xb1]) a.ycyl(cy - 5, cy + 5, x, zb + 6, 3, 8);
      a.ell(xb1 + 14, cy, zs, 8, 5, 6, 8, 5); a.box(xb1 + 8, cy - 14, zs - 2, xb1 + 20, cy + 14, zs + 2);
      a.rect(x0, cy - 13, xb1 + 20, cy + 13, 'EQUIP-DETAIL'); a.line(xb0, cy, xb1, cy, 'EQUIP'); a.log('Added the saddles, toothed blade between pins, frame, D handle with finger opening and the wing nut tensioner (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic diagonal cutters on stand',
    desc: (v) => `${m.round(v.L / IN)} in diagonal cutters on a stand with the jaws up: two crossing handles with sleeved grips, a joint rivet and a pair of short angled cutting jaws with a flush bevel.`,
    vs: DC.map(([l, p]) => [l, U(p.L * 0.075 * 5 + 22), 2.5, U(60 + p.L + 8), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, hw = v.L * 0.07, zp = zb + v.L * 0.62; a.outline(); stand(a, cx, cy, m.min(48, a.D / 2 - 4), 60);
      cross(a, cx, cy, zb, zp, hw, 4, v.L * 0.4);
      prismY(a, [[cx - hw * 0.6, zp], [cx + hw * 0.1, zp], [cx + hw * 0.3, zp + v.L * 0.28], [cx - hw * 0.1, zp + v.L * 0.33], [cx - hw * 0.8, zp + v.L * 0.22]], cy - 4, cy);
      prismY(a, [[cx + hw * 0.6, zp], [cx - hw * 0.1, zp], [cx - hw * 0.3, zp + v.L * 0.28], [cx + hw * 0.1, zp + v.L * 0.33], [cx + hw * 0.8, zp + v.L * 0.22]], cy, cy + 4);
      a.rect(cx - hw * 2.25, cy - 9, cx + hw * 2.25, cy + 9, 'EQUIP-DETAIL'); a.log('Added the stand, crossing handles with sleeved grips, the rivet and the angled cutting jaws (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic hex key on stand',
    desc: (v) => `${v.s} mm L-shaped hex key standing on a stand: a hexagonal bar with a long arm, a rounded bend and a short arm that ends in a ball-point tip.`,
    vs: HX.map(([l, p]) => [l, U(p.S + 60), 2.5, U(60 + p.L + 6), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, zt = zb + v.L, r = v.s / 2 + 0.2, x0 = cx - v.S / 2 + 10; a.outline(); stand(a, x0, cy, m.min(32, a.D / 2 - 4), 60);
      a.tube([[x0, cy, zb], [x0, cy, zt - 14], [x0 + 4, cy, zt - 5], [x0 + 14, cy, zt], [x0 + v.S - 6, cy, zt]], [r, r, r, r, r], 6); a.ell(x0 + v.S - 4, cy, zt, r + 0.8, r + 0.8, r + 0.8, 8, 5);
      a.circ(x0, cy, r + 1, 'EQUIP'); a.line(x0, cy, x0 + v.S, cy, 'EQUIP-DETAIL'); a.log('Added the stand and the hexagonal bar with long arm, bend and ball-point short arm (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic socket on table',
    desc: (v) => `${v.deep ? 'Deep' : 'Shallow'} hex socket for ${v.h} mm fasteners standing on a table: a round knurled body, a hex mouth with a chamfered lip, a wall ring and a square drive hole at the base with a spring-ball detent.`,
    vs: SK.map(([l, p]) => [l, U(p.h * 1.7 + 6), U(p.h * 1.7 + 6), U(p.h * (p.deep ? 2.7 : 1.5) + 14), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, ro = v.h * 0.85, H = v.h * (v.deep ? 2.7 : 1.5) + 12; a.outline();
      a.cyl(cx, cy, Z0, Z0 + H * 0.28, ro * 0.82, 20); a.cyl(cx, cy, Z0 + H * 0.28, Z0 + H, ro, 22); a.cyl(cx, cy, Z0 + H - 4, Z0 + H, ro * 1.06, 22);
      for (let i = 0; i < 14; i++) { const t = i / 14 * PI * 2; a.cyl(cx + m.cos(t) * ro * 1.01, cy + m.sin(t) * ro * 1.01, Z0 + H * 0.4, Z0 + H * 0.78, 0.6, 4); }
      ring(a, 'xy', cx, cy, Z0 + H, ro * 0.78, 1.8, 24, 5); a.cyl(cx, cy, Z0 + H - 1, Z0 + H + 0.1, ro * 0.74, 6); a.box(cx - 4, cy - 4, Z0, cx + 4, cy + 4, Z0 + 0.1);
      a.ell(cx + ro * 0.82, cy, Z0 + 4, 1.6, 1.6, 1.6, 6, 4);
      a.circ(cx, cy, ro, 'EQUIP'); a.circ(cx, cy, ro * 0.74, 'EQUIP-DETAIL'); for (let i = 0; i < 6; i++) { const t = i / 6 * PI * 2, u = (i + 1) / 6 * PI * 2, r = ro * 0.7; a.line(cx + m.cos(t) * r, cy + m.sin(t) * r, cx + m.cos(u) * r, cy + m.sin(u) * r); }
      a.log('Added the knurled stepped body, chamfered hex mouth with wall ring and the square drive end with detent ball (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic putty knife on stand',
    desc: (v) => `Putty knife with a ${m.round(v.bw / IN * 2) / 2} in wide blade on a stand: a plastic grip with a hang hole and a thin tapered steel blade with a bevelled edge and a ferrule.`,
    vs: PK.map(([l, p]) => [l, U(p.bw + 14), 2.5, U(60 + p.hl + p.bl + 6), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, zh = zb + v.hl, hw = m.min(18, v.bw * 0.36); a.outline(); stand(a, cx, cy, m.min(45, a.D / 2 - 4), 60);
      prismY(a, [[cx - hw, zb], [cx + hw, zb], [cx + hw * 1.15, zb + v.hl * 0.55], [cx + hw * 0.75, zh], [cx - hw * 0.75, zh], [cx - hw * 1.15, zb + v.hl * 0.55]], cy - 10, cy + 10);
      a.ycyl(cy - 11, cy + 11, cx, zb + v.hl * 0.12, 4, 10); a.box(cx - hw * 0.8, cy - 6, zh, cx + hw * 0.8, cy + 6, zh + 10);
      prismY(a, [[cx - v.bw / 2 * 0.55, zh + 10], [cx + v.bw / 2 * 0.55, zh + 10], [cx + v.bw / 2, zh + v.bl * 0.35], [cx + v.bw / 2, zh + v.bl], [cx - v.bw / 2, zh + v.bl], [cx - v.bw / 2, zh + v.bl * 0.35]], cy - 0.7, cy + 0.7);
      a.rect(cx - v.bw / 2, cy - 1, cx + v.bw / 2, cy + 1); a.rect(cx - hw, cy - 10, cx + hw, cy + 10, 'EQUIP-DETAIL'); a.log('Added the stand, grip with hang hole, ferrule and the tapered bevelled blade (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic utility knife on table',
    desc: (v) => `${v.fixed ? 'Fixed-blade' : v.trap ? 'Heavy-duty' : 'Snap-off'} utility knife lying on a table: a ${v.fixed ? 'ribbed handle with a finger guard' : 'moulded body with a ribbed thumb slider and a belt-clip slot'} and ${v.snap ? 'a segmented blade with snap-off scores' : 'a ' + (v.trap ? 'trapezoid' : 'pointed') + ' blade'}.`,
    vs: UK.map(([l, p]) => [l, U(p.L + p.bl * 0.5 + 8), U(p.bw + 8), U(p.bt + 4), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, x0 = X0 + 4, xb = x0 + v.L - 25; a.outline();
      a.prism([[x0, cy - v.bw / 2 + 4], [xb, cy - v.bw / 2], [xb + 12, cy - v.bw * 0.2], [xb + 12, cy + v.bw * 0.2], [xb, cy + v.bw / 2], [x0, cy + v.bw / 2 - 4]], Z0, Z0 + v.bt);
      if (v.fixed) { for (let x = x0 + 30; x < xb - 10; x += 12) a.box(x, cy - v.bw / 2, Z0 + v.bt, x + 3, cy + v.bw / 2, Z0 + v.bt + 1.2); a.box(xb - 6, cy - v.bw / 2 - 5, Z0, xb + 4, cy + v.bw / 2 + 5, Z0 + v.bt * 0.7); }
      else { a.box(x0 + v.L * 0.4, cy - 5, Z0 + v.bt, x0 + v.L * 0.4 + 22, cy + 5, Z0 + v.bt + 3.5); for (let i = 0; i < 4; i++) a.box(x0 + v.L * 0.4 + 3 + i * 5, cy - 5.5, Z0 + v.bt + 3.5, x0 + v.L * 0.4 + 4.5 + i * 5, cy + 5.5, Z0 + v.bt + 4.5); a.box(x0 + 10, cy - 3, Z0 + v.bt, x0 + 40, cy + 3, Z0 + v.bt + 1.5); }
      const bw = v.snap ? v.bw * 0.5 : v.trap ? v.bw * 0.7 : v.bw * 0.4, tip = xb + 12 + v.bl;
      a.prism([[xb + 8, cy - bw / 2], [tip - (v.trap ? 6 : 0), cy - bw / 2], [tip, cy + bw / 2 - (v.trap ? 0 : bw * 0.9)], [xb + 8, cy + bw / 2]], Z0 + v.bt * 0.35, Z0 + v.bt * 0.35 + 0.8);
      if (v.snap) for (let i = 1; i < 4; i++) a.line(xb + 12 + i * v.bl / 4, cy - bw / 2, xb + 12 + i * v.bl / 4 + 3, cy + bw / 2);
      a.poly([[x0, cy - v.bw / 2 + 4], [xb, cy - v.bw / 2], [xb + 12, cy - v.bw * 0.2], [xb + 12, cy + v.bw * 0.2], [xb, cy + v.bw / 2], [x0, cy + v.bw / 2 - 4]]); a.log('Added the moulded body with slider or finger guard and the blade with its point and score lines (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic aviation tin snips on stand',
    desc: (v) => `${v.comp ? 'Compound-leverage' : v.k < 0 ? 'Left-cut' : v.k > 0 ? 'Right-cut' : 'Straight-cut'} tin snips, ${m.round(v.L / IN)} in long, on a stand: crossing handles with grips, a spring and latch, ${v.comp ? 'a compound linkage' : 'a pivot'} and serrated blades ${v.k ? 'curving to the ' + (v.k < 0 ? 'left' : 'right') : 'running straight'}.`,
    vs: TS.map(([l, p]) => [l, U(p.L * 0.07 * 5 + 30), 3, U(60 + p.L + 6), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, hw = v.L * 0.07, zp = zb + v.L * 0.55; a.outline(); stand(a, cx, cy, m.min(50, a.D / 2 - 4), 60);
      cross(a, cx, cy, zb, zp, hw, 5, v.L * 0.4);
      a.box(cx - hw * 0.1, cy + 9, zb + v.L * 0.4, cx + hw * 0.1, cy + 12, zp - 8); a.box(cx + hw * 0.6, cy - 12, zb + v.L * 0.42, cx + hw * 1.0, cy - 8, zb + v.L * 0.46);
      if (v.comp) { a.ycyl(cy - 10, cy + 10, cx - hw * 0.9, zp - v.L * 0.1, hw * 0.35, 10); a.ycyl(cy - 10, cy + 10, cx + hw * 0.9, zp - v.L * 0.1, hw * 0.35, 10); }
      const jl = v.L * 0.42, s = v.k * hw * 1.4;
      prismY(a, [[cx - hw * 0.9, zp], [cx + hw * 0.1, zp], [cx + hw * 0.4 + s * 0.6, zp + jl * 0.5], [cx + hw * 0.3 + s, zp + jl], [cx - hw * 0.5 + s, zp + jl], [cx - hw * 0.7 + s * 0.4, zp + jl * 0.5]], cy - 5, cy);
      prismY(a, [[cx + hw * 0.9, zp], [cx - hw * 0.1, zp], [cx - hw * 0.1 + s * 0.6, zp + jl * 0.5], [cx - hw * 0.3 + s, zp + jl], [cx + hw * 0.6 + s, zp + jl], [cx + hw * 0.8 + s * 0.4, zp + jl * 0.5]], cy, cy + 5);
      for (let i = 0; i < 8; i++) a.box(cx - hw * 0.2 + s * (i / 8), cy - 5.4, zp + jl * 0.35 + i * jl * 0.07, cx + hw * 0.2 + s * (i / 8), cy - 4.6, zp + jl * 0.35 + i * jl * 0.07 + 2);
      a.rect(cx - hw * 2.25, cy - 12, cx + hw * 2.25 + m.abs(s), cy + 12, 'EQUIP-DETAIL'); a.log('Added the stand, crossing handles with spring and latch, the pivot' + (v.comp ? ' with compound linkage' : '') + ' and the serrated blades (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic C-clamp on stand',
    desc: (v) => `C-clamp with a ${m.round(v.open / IN)} in opening: a cast C frame with a flat anvil, a threaded screw with a swivel pad and a T-handle sliding through a head hub with ball ends.`,
    vs: CC.map(([l, p]) => [l, U(p.reach + 70), U(p.reach * 0.55 + 12), U(p.open + p.reach * 0.7 + 90), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, t = v.reach * 0.3, w = v.reach * 0.5, zl = Z0 + 14, zt = zl + t + v.open, xs = cx - v.reach * 0.7 - t / 2, xa = cx + v.reach * 0.6; a.outline();
      a.cyl(cx, cy, Z0, zl, m.min(a.D / 2 - 3, w), 18);
      a.box(xs - t / 2, cy - w / 2, zl, xs + t / 2, cy + w / 2, zt + t); a.box(xs - t / 2, cy - w / 2, zl, xa + t * 0.4, cy + w / 2, zl + t); a.box(xs - t / 2, cy - w / 2, zt, xa + t * 0.4, cy + w / 2, zt + t);
      a.box(xa - t * 0.6, cy - w / 2 - 1, zl + t, xa + t * 0.4, cy + w / 2 + 1, zl + t + 4);
      const sx = xa - t * 0.1, sr = m.max(4, v.reach * 0.1); a.cyl(sx, cy, zl + t + 6, zt + t + v.reach * 0.35, sr, 12); for (let z = zl + t + 14; z < zt; z += 5) a.cyl(sx, cy, z, z + 1.8, sr + 0.8, 12);
      a.cyl(sx, cy, zl + t + 4, zl + t + 10, sr * 1.7, 14); a.cyl(sx, cy, zt + t, zt + t + 10, sr * 1.5, 12);
      const zh = zt + t + v.reach * 0.25; a.ycyl(cy - v.reach * 0.55, cy + v.reach * 0.55, sx, zh, sr * 0.55, 8); a.ell(sx, cy - v.reach * 0.55, zh, sr * 0.9, sr * 0.9, sr * 0.9, 8, 5); a.ell(sx, cy + v.reach * 0.55, zh, sr * 0.9, sr * 0.9, sr * 0.9, 8, 5);
      a.rect(xs - t / 2, cy - w / 2, xa + t * 0.4, cy + w / 2); a.circ(sx, cy, sr, 'EQUIP-DETAIL'); a.log('Added the base disc, cast C frame with anvil, threaded screw with swivel pad and the T-handle with ball ends (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic caulking gun on blocks',
    desc: (v) => `${v.bl > 230 ? '29 oz' : '10 oz'} caulking gun lying on blocks with a cartridge loaded: ${v.barrel ? 'a closed tubular barrel with a slot' : 'a ' + (v.sk ? 'skeleton' : 'ratchet') + ' frame with a cradle'}, a toothed push rod with a plunger disc, a trigger and grip handle and a cartridge with a cut nozzle.`,
    vs: CG.map(([l, p]) => [l, U(p.bl + 150), U(p.br * 2 + 20), U(p.br * 2 + 125), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, x0 = X0 + 6, xb = x0 + 80, zc = Z0 + 112 + v.br, br = v.br; a.outline();
      a.box(xb + 10, cy - 18, Z0, xb + 40, cy + 18, Z0 + 14);
      grip(a, [xb + 8, cy, zc - br - 4], [xb + 18, cy, Z0 + 14], 14); a.box(xb + 30, cy - 4, zc - br - 74, xb + 48, cy + 4, zc - br - 22);
      a.box(x0, cy - 10, zc - br - 20, xb + 40, cy + 10, zc - br);
      a.box(xb - 20, cy - br - 3, zc - br - 10, xb + 6, cy + br + 3, zc + br + 6);
      if (v.barrel) { a.xcyl(xb + 6, xb + v.bl, cy, zc, br + 3, 20); a.box(xb + 40, cy - 3, zc + br - 1, xb + v.bl - 30, cy + 3, zc + br + 4); }
      else { for (const y of [-1, 1]) a.tube([[xb + 6, cy + y * (br + 2), zc - br], [xb + v.bl * 0.5, cy + y * (br + 2), zc - br - 2], [xb + v.bl, cy + y * (br + 2), zc - br]], [3, 3, 3], 6); a.box(xb + v.bl - 6, cy - br - 5, zc - br - 4, xb + v.bl + 8, cy + br + 5, zc + br + 8); }
      a.xcyl(xb + 8, xb + v.bl - 70, cy, zc, br * 0.82, 20); a.xcyl(xb + v.bl - 30, xb + v.bl + 22, cy, zc, br * 0.82, 20); a.cone(xb + v.bl + 22, cy, zc, zc, 0, 0, 6);
      a.tube([[xb + v.bl + 22, cy, zc], [xb + v.bl + 52, cy, zc], [xb + v.bl + 70, cy, zc - 2]], [br * 0.7, br * 0.22, 3], 12);
      a.xcyl(x0 - 6, xb - 14, cy, zc, 3.5, 8); for (let x = x0 + 8; x < xb - 24; x += 6) a.box(x, cy - 4, zc + 3, x + 2, cy + 4, zc + 6); a.ell(x0 - 8, cy, zc, 9, 9, 9, 10, 6);
      a.ycyl(cy - br, cy + br, xb + 4, zc, br * 0.95, 20);
      a.rect(x0 - 12, cy - br - 3, xb + v.bl + 70, cy + br + 3, 'EQUIP-DETAIL'); a.log('Added the grip and trigger, frame, push rod with teeth and plunger, loaded cartridge and its nozzle (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic chalk line reel on table',
    desc: (v) => `Chalk line reel, ${v.name} : a ${v.cw} mm moulded case with a fill hole and cap, a hand crank on one side, an end hook with the string drawn out in a short length and a pointed plumb-bob shape on the lower tip.`.replace(' :', ':'),
    vs: CH.map(([l, p]) => [l, U(p.cw + 120), U(p.ch * 0.55 + 14), U(p.ch + 16), 0, { ...p, name: l }]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, x0 = X0 + 6, cw = v.cw, ch = v.ch, th = ch * 0.55; a.outline();
      a.prism([[x0 + cw * 0.1, cy - th / 2], [x0 + cw * 0.9, cy - th / 2], [x0 + cw, cy - th / 2 + 6], [x0 + cw, cy + th / 2 - 6], [x0 + cw * 0.9, cy + th / 2], [x0 + cw * 0.1, cy + th / 2], [x0, cy + th / 2 - 6], [x0, cy - th / 2 + 6]].map(([x, y]) => [x, y]), Z0, Z0 + ch);
      a.cyl(x0 + cw * 0.5, cy, Z0 + ch, Z0 + ch + 6, 9, 12); a.box(x0 + cw * 0.5 - 5, cy - 4, Z0 + ch + 6, x0 + cw * 0.5 + 5, cy + 4, Z0 + ch + 9);
      a.xcyl(x0 + cw, x0 + cw + 10, cy, Z0 + ch * 0.5, 4, 8); a.tube([[x0 + cw + 10, cy, Z0 + ch * 0.5], [x0 + cw + 34, cy, Z0 + ch * 0.5], [x0 + cw + 42, cy, Z0 + ch * 0.2]], [3, 3, 2.5], 6);
      a.cone(x0 + cw * 0.5, cy, Z0, Z0 + 14, 3, 12, 10); a.ycyl(cy - th / 2 - 6, cy - th / 2, x0 + cw * 0.5, Z0 + ch * 0.55, 14, 14);
      a.tube([[x0 + cw * 0.95, cy - th / 2, Z0 + ch * 0.35], [X0 + a.W - 8, cy - th / 2, Z0 + 3]], [0.9, 0.9], 4); a.ell(X0 + a.W - 8, cy - th / 2, Z0 + 5, 4, 4, 5, 6, 4);
      a.rect(x0, cy - th / 2, x0 + cw, cy + th / 2); a.circ(x0 + cw * 0.5, cy, 9, 'EQUIP-DETAIL'); a.log('Added the moulded case with fill cap, crank, string with end hook and the pointed lower tip (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic tube cutter on stand',
    desc: (v) => `${v.chain ? 'Chain-type' : 'Roller-type'} pipe cutter, ${m.round(v.L / IN)} in long, on a stand: a ${v.chain ? 'handle with a screw feed and a steel chain loop with cutting wheels' : 'C-shaped body with a cutting wheel, two guide rollers, a feed screw with a knob and a fold-out reamer'}.`,
    vs: PC.map(([l, p]) => [l, U(p.R * 2 + 70), 3, U(60 + p.L + 10), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, R = v.R; a.outline(); stand(a, cx, cy, m.min(40, a.D / 2 - 4), 60);
      const zc = zb + v.L - R - 8;
      grip(a, [cx, cy, zb], [cx, cy, zb + v.L * 0.45], 9);
      if (v.chain) { ring(a, 'xz', cx, cy, zc, R * 0.9, 3.5, 22, 5); for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4 * PI * 2; a.ycyl(cy - 6, cy + 6, cx + m.cos(t) * R * 0.9, zc + m.sin(t) * R * 0.9, 6, 8); } a.box(cx - 8, cy - 8, zb + v.L * 0.45, cx + 8, cy + 8, zc - R * 0.85); }
      else { ring(a, 'xz', cx, cy, zc, R * 0.78, 5, 20, 5); a.box(cx - R * 0.6, cy - 7, zc - R * 0.7, cx + R * 0.6, cy + 7, zc - R * 0.45); a.box(cx - 6, cy - 7, zb + v.L * 0.45, cx + 6, cy + 7, zc - R * 0.5); a.ycyl(cy - 6, cy + 6, cx, zc + R * 0.78, 6, 12); for (const s of [-1, 1]) a.ycyl(cy - 6, cy + 6, cx + s * R * 0.6, zc - R * 0.5, 6, 12); a.xcyl(cx + R * 0.4, cx + R * 1.1, cy, zc + R * 0.78, 3, 8); a.ell(cx + R * 1.1, cy, zc + R * 0.78, 7, 7, 7, 8, 5); }
      a.rect(cx - R, cy - 7, cx + R, cy + 7, 'EQUIP-DETAIL'); a.log('Added the stand, handle and the ' + (v.chain ? 'chain loop with cutting wheels' : 'C body with cutting wheel, guide rollers, feed knob and reamer') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic nut driver on stand',
    desc: (v) => `${v.h} mm nut driver standing on a stand: a transparent-style handle with a ribbed grip, a hollow shaft and a hex socket end with a thin wall.`,
    vs: ND.map(([l, p]) => [l, 2.5, 2.5, U(60 + 150 + p.h * 3 + 120), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, hr = 15 + v.h * 0.5, hl = 105 + v.h * 2, sl = 120 + v.h * 3; a.outline(); stand(a, cx, cy, m.min(34, a.D / 2 - 4), 60);
      a.tube([[cx, cy, zb], [cx, cy, zb + 12], [cx, cy, zb + hl * 0.5], [cx, cy, zb + hl]], [hr * 0.7, hr, hr * 0.95, hr * 0.7], 14); ribs(a, cx, cy, zb + 14, zb + hl - 10, hr * 1.04, 7);
      a.cyl(cx, cy, zb + hl, zb + hl + sl, v.h * 0.55, 12); a.cyl(cx, cy, zb + hl + sl, zb + hl + sl + v.h * 1.8, v.h * 0.85, 6); ring(a, 'xy', cx, cy, zb + hl + sl + v.h * 1.8, v.h * 0.62, 1.2, 14, 4);
      a.circ(cx, cy, hr, 'EQUIP'); a.circ(cx, cy, v.h * 0.6, 'EQUIP-DETAIL'); a.log('Added the stand, ribbed handle, hollow shaft and the hex socket end (plan and 3D).');
    } }),

  fam({ cat: 'tools/hand', title: 'Generic hand riveter on stand',
    desc: (v) => `${v.lazy ? 'Lazy-tong' : 'Lever-type'} hand riveter, ${m.round(v.L / IN)} in long, on a stand: ${v.lazy ? 'a scissor linkage with a trigger grip and a nose piece' : 'two lever handles with grips, a pivot, a spring and a nosepiece with a mandrel jaw'}${v.sw ? ', a swivel head' : ''}.`,
    vs: RV.map(([l, p]) => [l, U(p.L * 0.3 + 30), 3, U(60 + p.L + 6), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, L = v.L; a.outline(); stand(a, cx, cy, m.min(45, a.D / 2 - 4), 60);
      if (v.lazy) { for (let i = 0; i < 4; i++) { const z = zb + 40 + i * (L - 80) / 4, z2 = z + (L - 80) / 4; prismY(a, [[cx - 60, z], [cx - 54, z], [cx + 60, z2], [cx + 54, z2]], cy - 3, cy); prismY(a, [[cx + 60, z], [cx + 54, z], [cx - 60, z2], [cx - 54, z2]], cy, cy + 3); a.ycyl(cy - 4, cy + 4, cx, (z + z2) / 2, 4, 8); }
        grip(a, [cx - 60, cy, zb + 4], [cx - 60, cy, zb + 60], 13); grip(a, [cx + 60, cy, zb + 4], [cx + 60, cy, zb + 60], 13); a.box(cx - 60, cy - 3, zb + L - 43, cx + 60, cy + 3, zb + L - 37); a.box(cx - 66, cy - 6, zb, cx + 66, cy + 6, zb + 5); a.cone(cx, cy, zb + L - 40, zb + L, 14, 5, 10); }
      else { prismY(a, [[cx - 40, zb], [cx - 22, zb], [cx - 4, zb + L * 0.55], [cx - 16, zb + L * 0.55]], cy - 5, cy + 5); prismY(a, [[cx + 22, zb], [cx + 40, zb], [cx + 14, zb + L * 0.55], [cx + 2, zb + L * 0.55]], cy - 5, cy + 5);
        for (const s of [-1, 1]) a.tube([[cx + s * 38, cy, zb], [cx + s * 31, cy, zb + L * 0.3]], [11, 9], 10); a.ycyl(cy - 8, cy + 8, cx - 8, zb + L * 0.55, 8, 12);
        a.box(cx - 14, cy - 8, zb + L * 0.55, cx + 14, cy + 8, zb + L * 0.78); a.cone(cx, cy, zb + L * 0.78, zb + L * (v.sw ? 0.92 : 0.98), 12, 6, 10); if (v.sw) a.ell(cx, cy, zb + L * 0.85, 14, 14, 8, 10, 6); a.cyl(cx, cy, zb + L * 0.9, zb + L, 3, 8); }
      a.rect(cx - 62, cy - 14, cx + 62, cy + 14, 'EQUIP-DETAIL'); a.log('Added the stand, ' + (v.lazy ? 'scissor linkage, trigger grips and nose' : 'lever handles with grips, pivot, spring and nosepiece') + ' (plan and 3D).'); 
    } }),

  fam({ cat: 'tools/hand', title: 'Generic wire stripper on stand',
    desc: (v) => `${v.cable ? 'Cable' : v.auto ? 'Automatic' : 'Adjustable-screw'} wire stripper, ${m.round(v.L / IN)} in long, on a stand: two crossing handles with sleeved grips, a pivot, a graduated stripping jaw${v.cable ? ' with a round notch and a ring-cut blade' : v.auto ? ' with a sliding length stop and a spring' : ' with an adjusting screw'}.`,
    vs: WS.map(([l, p]) => [l, U(p.L * 0.07 * 5 + 24), 2.75, U(60 + p.L + 6), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, hw = v.L * 0.07, zp = zb + v.L * 0.6; a.outline(); stand(a, cx, cy, m.min(48, a.D / 2 - 4), 60);
      cross(a, cx, cy, zb, zp, hw, 4.5, v.L * 0.42);
      for (const s of [-1, 1]) prismY(a, [[cx + s * hw * 0.05, zp], [cx + s * hw * 0.85, zp], [cx + s * hw * 0.7, zp + v.L * 0.3], [cx + s * hw * 0.1, zp + v.L * 0.3]], s < 0 ? cy - 4.5 : cy, s < 0 ? cy : cy + 4.5);
      for (let i = 0; i < 5; i++) a.cyl(cx, cy, zp + v.L * 0.04 + i * v.L * 0.05, zp + v.L * 0.06 + i * v.L * 0.05, 0.2 + i * 0.2, 6);
      if (v.auto) { a.box(cx + hw * 0.9, cy - 3, zp + v.L * 0.1, cx + hw * 1.3, cy + 3, zp + v.L * 0.32); a.box(cx - hw * 0.5, cy - 9, zb + v.L * 0.42, cx - hw * 0.3, cy - 5, zp - 6); }
      else if (!v.cable) a.xcyl(cx - hw * 0.8, cx + hw * 0.8, cy + 8, zb + v.L * 0.42, 2.5, 8);
      a.rect(cx - hw * 2.25, cy - 9, cx + hw * 2.25, cy + 9, 'EQUIP-DETAIL'); a.log('Added the stand, crossing sleeved handles, pivot and the graduated stripping jaw (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ power tools
const TKR = [['1000 mm guide rail', { Lr: 1000 }], ['1400 mm guide rail', { Lr: 1400 }], ['2700 mm joined guide rail', { Lr: 2700, join: 1 }]];
const PW8 = [['electric, light duty', { gas: 0, W: 430, D: 360, H: 560, wr: 105 }], ['electric, medium duty with detergent tank', { gas: 0, W: 480, D: 380, H: 600, wr: 115, tank: 1 }], ['gas engine, medium duty', { gas: 1, W: 600, D: 480, H: 680, wr: 150 }], ['gas engine, heavy duty with reel', { gas: 1, W: 680, D: 520, H: 740, wr: 165, reel: 1 }]];
const LLV = [['tripod 1.1 m, self-leveling', { Ht: 1100, dual: 0 }], ['tripod 1.5 m, self-leveling', { Ht: 1500, dual: 0 }], ['tripod 1.8 m, dual-slope', { Ht: 1800, dual: 1 }], ['short tripod 0.8 m, self-leveling', { Ht: 800, dual: 0 }]];
const POL = [['3 in pad', { pr: 38, br: 40 }], ['5 in pad', { pr: 64, br: 46 }], ['6 in pad', { pr: 76, br: 50 }]];
const LBL = [['cordless handheld, 18 V', { L: 640, tr: 36, bat: 1 }], ['corded handheld, two speed', { L: 680, tr: 38, cord: 1 }], ['cordless handheld with flat nozzle', { L: 700, tr: 34, bat: 1, flat: 1 }]];
const BSD = [['3 in belt', { bw: 76, L: 320 }], ['3 in belt, variable speed', { bw: 76, L: 340, dial: 1 }], ['4 in belt', { bw: 102, L: 380 }]];
const EAU = [['4 in bit', { R: 51, Hb: 700 }], ['6 in bit', { R: 76, Hb: 750 }], ['8 in bit', { R: 102, Hb: 800 }], ['10 in bit, two person', { R: 127, Hb: 850, two: 1 }]];
const PSD = [['3.6 V pencil grip', { L: 150, r: 10 }], ['4 V with torque ring', { L: 175, r: 11, ring: 1 }], ['3.6 V compact with bit holder', { L: 135, r: 12, holder: 1 }]];

const POWER = [
  fam({ cat: 'tools/power', title: 'Generic track saw on guide rail',
    desc: (v) => `Plunge track saw riding on a ${v.Lr} mm guide rail${v.join ? ' made of two joined sections with a splice bar' : ''}: an extruded rail with a rubber strip and slots, a base plate with a rail channel, a motor housing, a blade guard with a riving knife, a carry handle, a depth scale knob and a dust port.`,
    vs: TKR.map(([l, p]) => [l, U(p.Lr + 20), 9.5, 10.5, 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, Lr = v.Lr; a.outline();
      a.box(cx - Lr / 2, cy - 80, Z0, cx + Lr / 2, cy + 80, Z0 + 12); a.box(cx - Lr / 2, cy - 76, Z0 + 12, cx + Lr / 2, cy - 70, Z0 + 16); a.box(cx - Lr / 2, cy + 70, Z0 + 12, cx + Lr / 2, cy + 76, Z0 + 16);
      for (const s of [-1, 1]) a.box(cx - Lr / 2, cy + s * 62 - 2, Z0 + 12, cx + Lr / 2, cy + s * 62 + 2, Z0 + 13);
      if (v.join) a.box(cx - 60, cy - 66, Z0 + 12, cx + 60, cy + 66, Z0 + 14);
      const sx = cx - Lr / 2 + 320; a.box(sx - 135, cy - 105, Z0 + 12, sx + 135, cy + 105, Z0 + 20); a.box(sx - 135, cy - 84, Z0 + 20, sx + 135, cy + 84, Z0 + 26);
      a.box(sx - 60, cy + 10, Z0 + 20, sx + 95, cy + 100, Z0 + 150); a.xcyl(sx - 60, sx + 95, cy + 55, Z0 + 150, 45, 18);
      a.prism([[sx - 70, cy - 8], [sx + 20, cy - 8], [sx + 88, cy - 8], [sx + 88, cy + 10], [sx - 70, cy + 10]], Z0 + 26, Z0 + 140);
      a.xcyl(sx - 130, sx + 130, cy - 4, Z0 + 70, 70, 28); a.box(sx + 105, cy - 40, Z0 + 26, sx + 135, cy + 40, Z0 + 110); a.tube([[sx + 80, cy + 30, Z0 + 100], [sx + 125, cy + 50, Z0 + 90]], [20, 20], 10);
      a.tube([[sx - 40, cy + 55, Z0 + 190], [sx - 20, cy + 55, Z0 + 230], [sx + 40, cy + 55, Z0 + 235], [sx + 70, cy + 55, Z0 + 190]], [11, 11, 11, 11], 8); a.box(sx + 50, cy + 70, Z0 + 150, sx + 70, cy + 82, Z0 + 180);
      a.ell(sx - 110, cy + 98, Z0 + 90, 10, 6, 10, 8, 5); a.box(sx - 50, cy - 2.5, Z0 + 26, sx + 95, cy + 2.5, Z0 + 126);
      a.rect(sx - 135, cy - 105, sx + 135, cy + 105, 'EQUIP-DETAIL'); a.line(sx - 130, cy, sx + 130, cy, 'EQUIP-HIDDEN'); a.log('Added the slotted rail with rubber strips' + (v.join ? ' and splice bar' : '') + ', plate, motor housing, blade guard with riving knife, handle, depth knob and dust port (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic pressure washer cart',
    desc: (v) => `${v.gas ? 'Gas-engine' : 'Electric'} pressure washer on a two-wheel cart: a ${v.gas ? 'engine with a fuel tank, muffler and recoil starter' : 'motor shroud with a power switch'}, a high-pressure pump head, a folding tube handle, ${v.tank ? 'a detergent tank, ' : ''}${v.reel ? 'a hose reel, ' : 'a coiled hose, '}a spray gun in a holder and a lance with a nozzle.`,
    vs: PW8.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, X1, YB, cx } = a, cy = YF / 2, W = v.W, wr = v.wr; a.outline();
      a.box(X0 + 20, cy - v.D * 0.4, Z0 + wr * 0.9, X1 - 30, cy + v.D * 0.4, Z0 + wr * 0.9 + 16);
      for (const s of [-1, 1]) { a.xcyl(X1 - 28 - wr * 0.0, X1 - 28, cy, Z0 + wr, 1, 4); a.ycyl(cy + s * (v.D * 0.5 - 28), cy + s * (v.D * 0.5 - 6), X1 - wr - 8, Z0 + wr, wr, 24); a.ycyl(cy + s * (v.D * 0.5 - 30), cy + s * (v.D * 0.5 - 4), X1 - wr - 8, Z0 + wr, wr * 0.38, 12); }
      a.ycyl(cy - v.D * 0.5 + 6, cy + v.D * 0.5 - 6, X1 - wr - 8, Z0 + wr, 7, 8); a.tube([[X0 + 30, cy - v.D * 0.38, Z0 + wr * 0.9], [X0 + 20, cy - v.D * 0.38, Z0 + wr * 0.9 - 4]], [8, 8], 6); for (const s of [-1, 1]) a.cyl(X0 + 40, cy + s * v.D * 0.34, Z0, Z0 + wr * 0.9, 14, 10);
      const zb = Z0 + wr * 0.9 + 16, hb = v.H * 0.34;
      if (v.gas) { a.box(X0 + 60, cy - v.D * 0.3, zb, X0 + 60 + W * 0.45, cy + v.D * 0.3, zb + hb); a.box(X0 + 60, cy - v.D * 0.26, zb + hb, X0 + 60 + W * 0.38, cy + v.D * 0.26, zb + hb + 70); a.cyl(X0 + 60 + W * 0.45 - 20, cy, zb + hb, zb + hb + 60, 40, 16); a.xcyl(X0 + 50, X0 + 60, cy, zb + hb * 0.6, 40, 16); a.tube([[X0 + 60 + W * 0.2, cy + v.D * 0.3, zb + hb * 0.5], [X0 + 60 + W * 0.2 + 20, cy + v.D * 0.3 + 40, zb + hb * 0.5]], [10, 10], 8); a.box(X0 + 70, cy - 50, zb + hb + 70, X0 + 70 + W * 0.3, cy + 50, zb + hb + 100); }
      else { a.box(X0 + 70, cy - v.D * 0.3, zb, X0 + 70 + W * 0.5, cy + v.D * 0.3, zb + hb * 0.95); a.box(X0 + 70 + W * 0.1, cy - 25, zb + hb * 0.95, X0 + 70 + W * 0.3, cy + 25, zb + hb * 0.95 + 14); a.ell(X0 + 70 + W * 0.2, cy, zb + hb * 0.95 + 18, 14, 9, 8, 8, 5); for (let i = 0; i < 5; i++) a.box(X0 + 70 + W * 0.5 - 1, cy - v.D * 0.25 + i * v.D * 0.1, zb + hb * 0.2, X0 + 70 + W * 0.5 + 2, cy - v.D * 0.25 + i * v.D * 0.1 + 12, zb + hb * 0.75); }
      a.xcyl(X0 + 70 + W * 0.5, X0 + 70 + W * 0.62, cy, zb + hb * 0.4, 42, 18); a.ycyl(cy - 20, cy + 20, X0 + 70 + W * 0.7, zb + hb * 0.4, 32, 16);
      if (v.tank) a.box(X0 + 90 + W * 0.45, cy + v.D * 0.05, zb, X0 + 90 + W * 0.58, cy + v.D * 0.3, zb + hb * 0.5);
      a.tube([[X0 + 24, cy - v.D * 0.34, zb + 10], [X0 + 24, cy - v.D * 0.34, zb + v.H * 0.55], [X0 + 24, cy + v.D * 0.34, zb + v.H * 0.55], [X0 + 24, cy + v.D * 0.34, zb + 10]], [10, 10, 10, 10], 8); grip(a, [X0 + 24, cy - v.D * 0.22, zb + v.H * 0.55], [X0 + 24, cy + v.D * 0.22, zb + v.H * 0.55], 13);
      if (v.reel) { a.ycyl(cy - v.D * 0.3, cy - v.D * 0.18, X0 + 140, zb + hb + 40, 90, 24); a.ycyl(cy - v.D * 0.18, cy + v.D * 0.18 - 40, X0 + 140, zb + hb + 40, 30, 14); a.ycyl(cy + v.D * 0.18 - 40, cy + v.D * 0.18 - 28, X0 + 140, zb + hb + 40, 90, 24); }
      else ring(a, 'xz', X0 + 140, cy + v.D * 0.15, zb + hb + 50, 70, 10, 22, 6);
      a.box(X0 + W * 0.6, cy - v.D * 0.45, zb + v.H * 0.3, X0 + W * 0.6 + 24, cy - v.D * 0.35, zb + v.H * 0.3 + 70); a.tube([[X0 + W * 0.6 + 4, cy - v.D * 0.4, zb + v.H * 0.3 + 70], [X0 + W * 0.6 + 70, cy - v.D * 0.4, zb + v.H * 0.3 + 90], [X0 + W * 0.6 + 70, cy - v.D * 0.4, zb + v.H * 0.3 + 120]], [12, 12, 14], 10); a.tube([[X1 - 20, cy - v.D * 0.45, zb + v.H * 0.3 + 40], [X1 - 20, cy - v.D * 0.45, zb + 10]], [6, 4], 8);
      a.rect(X0 + 20, cy - v.D * 0.4, X1 - 30, cy + v.D * 0.4, 'EQUIP-DETAIL'); a.circ(X1 - wr - 8, cy - v.D * 0.45, wr * 0.6, 'EQUIP-DETAIL'); a.log('Added the two-wheel cart, ' + (v.gas ? 'engine with tank and recoil starter' : 'motor shroud with switch') + ', pump head, handle, ' + (v.reel ? 'hose reel' : 'coiled hose') + ', gun holder and lance (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic rotary laser level on tripod',
    desc: (v) => `${v.dual ? 'Dual-slope' : 'Self-leveling'} rotary laser level on a ${m.round(v.Ht / IN)} in extending tripod: three splayed legs with locking clamps and feet, a head plate with a levelling screw, a ${v.dual ? 'laser head with two slope knobs' : 'laser head'}, a rotating dome, a carry handle and a keypad.`,
    vs: LLV.map(([l, p]) => [l, U(p.Ht * 0.34 + 20), U(p.Ht * 0.34 + 20), U(p.Ht + 330), 0, p]),
    build: (a, v) => {
      const { Z0, cx, cy: _c, YF } = a, cy = YF / 2, sp = v.Ht * 0.16, zh = Z0 + v.Ht; a.outline();
      for (let i = 0; i < 3; i++) { const t = i * 2 * PI / 3 + PI / 2, fx = cx + m.cos(t) * sp, fy = cy + m.sin(t) * sp; a.tube([[cx + m.cos(t) * 20, cy + m.sin(t) * 20, zh], [fx, fy, Z0 + 12]], [10, 7], 8); a.box(fx - 7, fy - 7, Z0, fx + 7, fy + 7, Z0 + 14); a.cyl(fx, fy, Z0 + v.Ht * 0.5, Z0 + v.Ht * 0.5 + 40, 10, 8); a.cyl(cx + m.cos(t) * (sp * 0.5 + 10), cy + m.sin(t) * (sp * 0.5 + 10), Z0 + v.Ht * 0.52, Z0 + v.Ht * 0.52 + 30, 8, 8); a.line(cx, cy, fx, fy, 'EQUIP-DETAIL'); }
      a.cyl(cx, cy, zh - 12, zh, 52, 18); a.cyl(cx, cy, zh, zh + 18, 42, 18); a.cyl(cx, cy, zh + 18, zh + 24, 60, 18); a.cyl(cx, cy, zh + 24, zh + 190, 56, 20);
      a.cone(cx, cy, zh + 190, zh + 235, 56, 38, 20); a.cyl(cx, cy, zh + 235, zh + 262, 38, 20); a.cone(cx, cy, zh + 262, zh + 280, 38, 14, 16);
      a.tube([[cx - 40, cy, zh + 170], [cx - 30, cy, zh + 310], [cx + 30, cy, zh + 310], [cx + 40, cy, zh + 170]], [9, 9, 9, 9], 8);
      a.box(cx - 24, cy - 58, zh + 60, cx + 24, cy - 54, zh + 110); for (let i = 0; i < 6; i++) a.box(cx - 20 + (i % 3) * 14, cy - 60, zh + 66 + (i < 3 ? 0 : 22), cx - 11 + (i % 3) * 14, cy - 58, zh + 72 + (i < 3 ? 0 : 22));
      if (v.dual) for (const s of [-1, 1]) { a.xcyl(cx + s * 56, cx + s * 78, cy, zh + 130, 16, 14); a.xcyl(cx + s * 56, cx + s * 64, cy, zh + 130, 18, 14); }
      a.circ(cx, cy, 56, 'EQUIP-DETAIL'); a.circ(cx, cy, sp + 10, 'EQUIP-DETAIL'); a.log('Added the splayed tripod with clamps and feet, head plate, laser body with dome, handle, keypad' + (v.dual ? ' and slope knobs' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic dual-action polisher',
    desc: (v) => `Dual-action polisher with a ${m.round(v.pr * 2 / IN)} in backing pad standing on its pad: a hook-and-loop pad with a foam face, an orbital head, a tapered motor body with vent slots, a rear speed dial, a side handle on a threaded boss and a power switch collar.`,
    vs: POL.map(([l, p]) => [l, U(p.br * 2 + 120 + p.pr), U(m.max(p.pr * 2, p.br * 2.6) + 30), U(260 + p.br * 0.5), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, pr = v.pr, br = v.br; a.outline();
      a.cyl(cx, cy, Z0, Z0 + 14, pr * 0.97, 28); a.cyl(cx, cy, Z0 + 14, Z0 + 20, pr, 28); a.cyl(cx, cy, Z0 + 20, Z0 + 28, pr * 0.9, 28); a.cyl(cx, cy, Z0 + 28, Z0 + 46, br * 0.95, 20);
      a.tube([[cx, cy, Z0 + 46], [cx, cy, Z0 + 70], [cx, cy, Z0 + 170], [cx, cy, Z0 + 230]], [br * 0.9, br, br * 0.82, br * 0.55], 20);
      for (let i = 0; i < 6; i++) a.box(cx - br * 0.5 + 0, cy + br * 0.82, Z0 + 90 + i * 12, cx + br * 0.5, cy + br * 0.98, Z0 + 96 + i * 12);
      a.cyl(cx, cy, Z0 + 230, Z0 + 250, br * 0.5, 16); a.ell(cx, cy + br * 0.55, Z0 + 250, br * 0.6, br * 0.6, 16, 14, 6);
      a.ycyl(cy - br * 1.1, cy - br * 0.7, cx, Z0 + 205, 13, 12); a.box(cx - 18, cy - br * 1.1 - 2, Z0 + 185, cx + 18, cy - br * 1.1 + 1, Z0 + 225);
      a.xcyl(cx - br - 50, cx - br + 6, cy, Z0 + 130, 8, 8); a.ycyl(cy - 12, cy + 12, cx - br - 54, Z0 + 130, 18, 14); a.cyl(cx, cy, Z0 + 150, Z0 + 164, br * 1.04, 20);
      a.rect(cx - 0, cy - 0, cx + 0, cy + 0, 'EQUIP-DETAIL'); a.circ(cx, cy, pr); a.circ(cx, cy, br, 'EQUIP-DETAIL'); a.circ(cx - br - 54, cy, 18, 'EQUIP-DETAIL'); a.log('Added the foam pad and backing plate, orbital head, vented motor body, speed dial, side handle and switch collar (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic handheld leaf blower',
    desc: (v) => `${v.bat ? 'Cordless' : 'Corded'} handheld leaf blower lying on a table: a ${v.flat ? 'flat tapered' : 'round'} nozzle tube, a fan housing with intake grille, a top handle with a trigger and speed dial${v.bat ? ' and a slide-in battery pack at the rear' : ' and a cord with a strain relief'}.`,
    vs: LBL.map(([l, p]) => [l, U(p.L + 20), U(p.tr * 2 + 100), U(p.tr * 2 + 220), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, x0 = X0 + 8, L = v.L, tr = v.tr, zc = Z0 + 40 + tr + 20; a.outline();
      a.box(x0 + 110, cy - 45, Z0, x0 + 190, cy + 45, Z0 + 22); a.box(x0 + L - 160, cy - 40, Z0, x0 + L - 100, cy + 40, Z0 + 22);
      a.ycyl(cy - 56, cy + 56, x0 + 110, zc + 40, 108, 30); a.ycyl(cy - 50, cy - 56, x0 + 110, zc + 40, 70, 24); for (let i = 0; i < 5; i++) a.ycyl(cy - 56 - 2, cy - 56, x0 + 110, zc + 40, 60 - i * 12, 20);
      a.tube([[x0 + 160, cy, zc + 30], [x0 + 260, cy, zc], [x0 + L - 100, cy, zc], [x0 + L, cy, zc - 8]], v.flat ? [tr, tr, tr * 0.8, tr * 0.7] : [tr * 1.3, tr, tr, tr * 0.85], 20);
      if (v.flat) { a.box(x0 + L - 70, cy - tr * 1.6, zc - 12, x0 + L, cy + tr * 1.6, zc + 12); }
      a.tube([[x0 + 60, cy, zc + 130], [x0 + 110, cy, zc + 175], [x0 + 190, cy, zc + 170], [x0 + 210, cy, zc + 110]], [16, 16, 16, 16], 10); a.box(x0 + 190, cy - 6, zc + 90, x0 + 205, cy + 6, zc + 130);
      a.ell(x0 + 90, cy + 18, zc + 183, 12, 8, 6, 8, 5);
      if (v.bat) { a.box(x0 - 8, cy - 36, zc - 10, x0 + 80, cy + 36, zc + 100); a.box(x0 - 10, cy - 30, zc, x0 - 8, cy + 30, zc + 80); } else { a.tube([[x0 + 40, cy, zc + 60], [x0 - 10, cy, zc + 30], [x0, cy, Z0 + 10]], [8, 4, 4], 8); a.ycyl(cy - 14, cy + 14, x0 + 10, zc + 54, 12, 8); }
      a.rect(x0 + 2, cy - 56, x0 + L, cy + 56); a.circ(x0 + 110, cy, 70, 'EQUIP-DETAIL'); a.log('Added the fan housing with intake grille, nozzle tube, handle with trigger and dial and the ' + (v.bat ? 'battery pack' : 'cord') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic handheld belt sander',
    desc: (v) => `Handheld belt sander for a ${m.round(v.bw / IN)} in belt, shown in side elevation: a front and a rear roller with a tracking knob, a flat abrasive belt with a platen, a motor housing, a rear D handle, a front knob${v.dial ? ', a speed dial' : ''} and a dust bag port.`,
    vs: BSD.map(([l, p]) => [l, U(p.L + 120), U(p.bw + 70), U(190), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, cx } = a, cy = YF / 2, bw = v.bw, L = v.L, x0 = cx - L / 2, x1 = cx + L / 2, zb = Z0 + 4; a.outline();
      a.box(x0, cy - bw / 2, zb, x1, cy + bw / 2, zb + 2.5); a.box(x0 + 20, cy - bw / 2 - 2, zb + 36, x1 - 20, cy + bw / 2 + 2, zb + 38.5); a.box(x0 + 30, cy - bw / 2, zb + 2.5, x1 - 40, cy + bw / 2, zb + 12);
      for (const x of [x0, x1]) { a.ycyl(cy - bw / 2 - 4, cy + bw / 2 + 4, x, zb + 20, 20, 18); a.ycyl(cy - bw / 2 - 8, cy - bw / 2 - 4, x, zb + 20, 6, 8); }
      a.prism([[x0 + 10, cy - bw / 2 - 10], [x1 + 45, cy - bw / 2 - 10], [x1 + 45, cy + bw / 2 + 10], [x0 + 10, cy + bw / 2 + 10]], zb + 44, zb + 62);
      a.ycyl(cy - bw * 0.48, cy + bw * 0.48, x0 + L * 0.58, zb + 100, 48, 24); a.box(x0 + L * 0.58 - 40, cy - bw * 0.48, zb + 62, x0 + L * 0.58 + 40, cy + bw * 0.48, zb + 100);
      a.tube([[x1 - 20, cy, zb + 130], [x1 + 20, cy, zb + 150], [x1 + 60, cy, zb + 120], [x1 + 38, cy, zb + 60]], [11, 11, 11, 11], 8); a.box(x1 + 8, cy - 5, zb + 100, x1 + 24, cy + 5, zb + 134);
      a.ell(x0 + 45, cy, zb + 72, 24, 24, 18, 10, 6); a.tube([[x0 - 6, cy + bw / 2 + 6, zb + 58], [x0 - 26, cy + bw / 2 + 6, zb + 40]], [6, 6], 8); a.ell(x0 - 28, cy + bw / 2 + 8, zb + 38, 8, 8, 8, 8, 5);
      a.tube([[x1 - 70, cy + bw / 2 + 10, zb + 54], [x1 + 10, cy + bw / 2 + 16, zb + 54]], [16, 18], 12); if (v.dial) a.ycyl(cy - bw / 2 - 12, cy - bw / 2 - 6, x1 - 90, zb + 130, 12, 12);
      a.rect(x0 - 6, cy - bw / 2 - 10, x1 + 60, cy + bw / 2 + 10); a.rect(x0, cy - bw / 2, x1, cy + bw / 2, 'EQUIP-DETAIL'); a.log('Added the rollers, belt and platen, motor housing, rear D handle, front knob, tracking knob and dust port (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic earth auger',
    desc: (v) => `${v.two ? 'Two-person' : 'One-person'} petrol earth auger with a ${m.round(v.R * 2 / IN)} in bit standing on its point: a pointed tip with a cutting blade pair, helical flighting drawn as stepped discs on a shaft, a gearbox, an engine with a tank and a recoil starter and ${v.two ? 'two long side handles with throttle grips' : 'two side handles with a throttle grip'}.`,
    vs: EAU.map(([l, p]) => [l, U(p.R * 2 + (p.two ? 500 : 340)), U(p.R * 2 + 30 + (p.two ? 0 : 0)), U(p.Hb + 360), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, R = v.R, hb = v.Hb; a.outline();
      a.cone(cx, cy, Z0, Z0 + 55, 3, R * 0.6, 14); a.box(cx - R, cy - 5, Z0 + 52, cx + R, cy + 5, Z0 + 60);
      a.cyl(cx, cy, Z0 + 55, Z0 + hb, 12, 10); const n = m.floor((hb - 70) / 38);
      for (let i = 0; i < n; i++) { const z = Z0 + 62 + i * 38, off = m.sin(i * 1.3) * R * 0.1; a.ell(cx + off, cy, z, R, R * 0.96, 4.5, 16, 4); a.ell(cx - off, cy, z + 19, R * 0.96, R, 4.5, 16, 4); }
      a.cyl(cx, cy, Z0 + hb, Z0 + hb + 90, 40, 14); a.box(cx - 70, cy - 55, Z0 + hb + 90, cx + 90, cy + 55, Z0 + hb + 200); a.cyl(cx - 95, cy, Z0 + hb + 90, Z0 + hb + 190, 30, 12);
      a.box(cx - 20, cy - 45, Z0 + hb + 200, cx + 80, cy + 45, Z0 + hb + 250); a.xcyl(cx + 90, cx + 120, cy, Z0 + hb + 150, 38, 16); a.ycyl(cy - 12, cy + 12, cx + 125, Z0 + hb + 150, 18, 12);
      const hl = v.two ? 260 : 170; for (const s of [-1, 1]) { a.tube([[cx + s * 50, cy, Z0 + hb + 100], [cx + s * (hl - 30), cy + s * 2, Z0 + hb + 120], [cx + s * hl, cy + s * 2, Z0 + hb + 150]], [9, 9, 9], 8); grip(a, [cx + s * (hl - 5), cy, Z0 + hb + 150], [cx + s * (hl + 90), cy, Z0 + hb + 150], 14); }
      a.box(cx + 120, cy - 4, Z0 + hb + 120, cx + 160, cy + 4, Z0 + hb + 140);
      a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, 12, 'EQUIP-DETAIL'); a.line(cx - hl - 90, cy, cx + hl + 90, cy, 'EQUIP-DETAIL'); a.log('Added the pointed tip and cutting blades, stepped helical flighting, gearbox, engine with tank and starter and the side handles (plan and 3D).');
    } }),

  fam({ cat: 'tools/power', title: 'Generic cordless screwdriver on stand',
    desc: (v) => `${v.holder ? 'Compact' : 'Pencil-style'} cordless screwdriver on a stand: a slim ${v.ring ? 'two-part body with a rotating torque ring, ' : 'body '}with a ribbed grip, a forward-reverse switch, a charge light, a hex bit chuck holding a bit${v.holder ? ' and a small bit holder' : ''}.`,
    vs: PSD.map(([l, p]) => [l, 2.5, 2.5, U(60 + p.L + 70), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zb = Z0 + 60, L = v.L, r = v.r; a.outline(); stand(a, cx, cy, m.min(30, a.D / 2 - 4), 60);
      a.tube([[cx, cy, zb], [cx, cy, zb + 8], [cx, cy, zb + L * 0.45], [cx, cy, zb + L * 0.78]], [r * 0.55, r * 0.95, r, r * 0.85], 14); ribs(a, cx, cy, zb + 10, zb + L * 0.4, r * 1.03, 6);
      if (v.ring) a.cyl(cx, cy, zb + L * 0.5, zb + L * 0.58, r * 1.06, 16); a.cyl(cx, cy, zb + L * 0.78, zb + L * 0.9, r * 0.7, 12); a.box(cx - 3, cy - r - 1.5, zb + L * 0.55, cx + 3, cy - r + 1, zb + L * 0.7); a.ell(cx + r * 0.7, cy - r * 0.7, zb + L * 0.3, 1.5, 1.5, 1.5, 6, 4);
      a.cyl(cx, cy, zb + L * 0.9, zb + L, 4.5, 6); a.cyl(cx, cy, zb + L, zb + L + 28, 3, 6); if (v.holder) a.box(cx + r * 0.8, cy - 4, zb + L * 0.3, cx + r * 0.8 + 6, cy + 4, zb + L * 0.62);
      a.circ(cx, cy, r, 'EQUIP'); a.circ(cx, cy, 4, 'EQUIP-DETAIL'); a.log('Added the stand, ribbed slim body' + (v.ring ? ' with torque ring' : '') + ', switch, charge light and the hex chuck with its bit (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ workshop machines
const WL = [['benchtop mini, 8 in swing', { sw: 203, bedL: 450, ch: 100, zb: 0, legs: 0, W: 800, D: 300, H: 330 }], ['benchtop midi, 12 in swing', { sw: 305, bedL: 900, ch: 140, zb: 0, legs: 0, W: 1250, D: 380, H: 400 }], ['floor stand, 16 in swing', { sw: 406, bedL: 1100, ch: 175, zb: 700, legs: 1, W: 1450, D: 480, H: 1180 }], ['floor stand bowl lathe, 20 in swing', { sw: 508, bedL: 1100, ch: 220, zb: 700, legs: 1, W: 1500, D: 580, H: 1250, bowl: 1 }]];
const MT = [['benchtop, 1/2 in capacity', { cap: 12, W: 520, D: 340, H: 640, stand: 0 }], ['benchtop, 3/4 in capacity', { cap: 19, W: 580, D: 380, H: 700, stand: 0 }], ['floor stand, 1 in capacity', { cap: 25, W: 600, D: 420, H: 1420, stand: 1 }]];
const SPN = [['benchtop, 1/2 in spindle', { sp: 13, W: 430, D: 380, H: 520, stand: 0 }], ['benchtop, 3/4 in spindle', { sp: 19, W: 480, D: 430, H: 560, stand: 0 }], ['floor stand, 1 in spindle with five sleeves', { sp: 25, W: 560, D: 500, H: 1000, stand: 1 }]];
const EH = [['folding, 1/2 ton', { t: 1, W: 1040, D: 700, H: 1500, lg: 700, bm: 750 }], ['folding, 1 ton', { t: 2, W: 1200, D: 780, H: 1800, lg: 800, bm: 950 }], ['heavy workshop, 2 ton', { t: 3, W: 1500, D: 900, H: 2050, lg: 1000, bm: 1250 }]];
const FJ = [['low-profile, 2 ton', { W: 640, D: 220, H: 140, wr: 30, lift: 90 }], ['standard, 3 ton', { W: 700, D: 250, H: 185, wr: 38, lift: 130 }], ['long-reach, 3 ton', { W: 900, D: 260, H: 200, wr: 40, lift: 140 }], ['heavy-duty, 4 ton', { W: 760, D: 290, H: 210, wr: 44, lift: 150 }]];
const AP = [['hand, 1 ton', { W: 300, D: 260, H: 520, rt: 1 }], ['hand, 2 ton', { W: 340, D: 300, H: 640, rt: 2 }], ['hand, 3 ton', { W: 380, D: 340, H: 760, rt: 3 }], ['hand, 5 ton, with pressure gauge', { W: 440, D: 380, H: 940, rt: 5, gauge: 1 }]];
const BV = [['3 in jaw', { jw: 76 }], ['4 in jaw', { jw: 102 }], ['5 in jaw', { jw: 127 }], ['6 in jaw, swivel base', { jw: 152, sw: 1 }], ['8 in jaw, swivel base', { jw: 203, sw: 1 }]];
const TC = [['manual, 24 in', { L: 610 }], ['manual, 36 in', { L: 915 }], ['manual, 48 in with laser guide', { L: 1220, laser: 1 }]];
const BJ = [['2 ton', { t: 2, r: 36, H: 220, ext: 90 }], ['6 ton', { t: 6, r: 48, H: 280, ext: 130 }], ['12 ton', { t: 12, r: 60, H: 320, ext: 170 }], ['20 ton', { t: 20, r: 74, H: 360, ext: 190 }]];
const PS = [['50 in cut', { cut: 1270, W: 1500 }], ['62 in cut', { cut: 1575, W: 1800 }], ['100 in cut', { cut: 2540, W: 2800 }]];
const TB = [['6 ton, bench-mounted', { t: 6, W: 700, D: 380, H: 520 }], ['12 ton, floor frame', { t: 12, W: 1100, D: 500, H: 900, floor: 1 }], ['20 ton, floor frame with stand', { t: 20, W: 1400, D: 600, H: 1000, floor: 1 }]];
const TN = [['bench pedestal, 2 in tube', { cap: 51, W: 600, D: 420, H: 480 }], ['bench pedestal, 3 in tube', { cap: 76, W: 700, D: 480, H: 520 }], ['floor stand, 4 in tube', { cap: 102, W: 800, D: 560, H: 1000, floor: 1 }]];

const MACH = [
  fam({ cat: 'tools/machine', title: 'Generic wood lathe',
    desc: (v) => `${v.bowl ? 'Bowl-turning' : 'Spindle-turning'} wood lathe, ${m.round(v.sw / IN)} in swing${v.legs ? ' on cast end legs with a lower shelf' : ' for a bench'}: twin ways, a headstock with a stepped drive cover and a spindle with a faceplate, a sliding tool rest on a banjo, and a tailstock with a quill, a live centre and a handwheel.`,
    vs: WL.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zb = Z0 + v.zb, x0 = X0 + 30, x1 = X1 - 30, zs = zb + 60 + v.ch; a.outline();
      if (v.legs) { for (const [xa, xb] of [[x0 + 20, x0 + 200], [x1 - 200, x1 - 20]]) { a.box(xa, cy - v.D * 0.42, Z0, xb, cy + v.D * 0.42, Z0 + 40); a.box(xa + 30, cy - v.D * 0.3, Z0 + 40, xb - 30, cy + v.D * 0.3, zb); a.box(xa - 10, cy - v.D * 0.34, zb - 40, xb + 10, cy + v.D * 0.34, zb); } a.box(x0 + 200, cy - v.D * 0.3, Z0 + 140, x1 - 200, cy + v.D * 0.3, Z0 + 164); }
      for (const s of [-1, 1]) a.box(x0, cy + s * 56 - 22, zb, x1, cy + s * 56 + 22, zb + 60); a.box(x0, cy - 34, zb + 20, x1, cy + 34, zb + 52);
      const hx = x0 + 280; a.box(x0, cy - 100, zb + 60, hx, cy + 100, zs + 80); a.box(x0 + 20, cy - 90, zs + 80, hx - 30, cy + 90, zs + 130); a.xcyl(x0 + 20, hx - 30, cy, zs + 100, 6, 8);
      for (let i = 0; i < 3; i++) a.xcyl(x0 + 30 + i * 30, x0 + 52 + i * 30, cy + 100, zs + 30 - i * 10, 24 - i * 5, 16);
      a.xcyl(hx, hx + 40, cy, zs, 22, 16); a.xcyl(hx + 40, hx + 54, cy, zs, v.bowl ? 85 : 58, 24); a.cone(hx + 54, cy, zs, zs, 0, 0, 4); a.xcyl(hx + 54, hx + 80, cy, zs, 7, 8); a.xcyl(hx - 36, hx, cy - 100, zs + 40, 4, 6);
      const bx = hx + 200, tx = x1 - 330; a.box(bx, cy - 70, zb + 60, bx + 90, cy + 40, zb + 90); a.cyl(bx + 45, cy - 30, zb + 90, zb + 150 + v.ch * 0.4, 12, 10); a.box(bx + 15, cy - 38, zb + 150 + v.ch * 0.4, bx + 75, cy - 22, zb + 156 + v.ch * 0.4 + 10);
      a.xcyl(bx - 60, bx + 150, cy - 70, zs - 8, 7, 10); a.box(bx + 20, cy - 70, zb + 82, bx + 70, cy - 62, zs - 14);
      a.box(tx, cy - 60, zb + 60, tx + 140, cy + 60, zs + 40); a.xcyl(tx - 60, tx, cy, zs, 16, 14); a.cone(tx - 90, cy, zs, zs, 0, 0, 4); a.xcyl(tx - 98, tx - 60, cy, zs, 5, 8); a.xcyl(tx + 140, tx + 175, cy, zs, 10, 10); ring(a, 'yz', tx + 178, cy, zs, 38, 4, 20, 5); a.ycyl(cy + 60, cy + 90, tx + 70, zb + 85, 7, 8);
      a.rect(x0, cy - 78, x1, cy + 78, 'EQUIP-DETAIL'); a.rect(x0, cy - 100, hx, cy + 100, 'EQUIP-DETAIL'); a.rect(tx, cy - 60, tx + 175, cy + 60, 'EQUIP-DETAIL'); a.circ(hx + 47, cy, 58, 'EQUIP-DETAIL'); a.log('Added the twin ways' + (v.legs ? ', cast legs and shelf' : '') + ', headstock with drive cover and faceplate, tool rest on banjo and the tailstock with quill, centre and handwheel (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic hollow chisel mortiser',
    desc: (v) => `${v.stand ? 'Floor-standing' : 'Benchtop'} hollow chisel mortiser, ${m.round(v.cap / IN * 8) / 8} in capacity: a cast base with a fence and clamp, a column, a motor head with a hollow chisel and auger bit, a side feed lever with a hand grip, a depth stop and a work-clamp screw.`,
    vs: MT.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zt = v.stand ? Z0 + 880 : Z0 + 70; a.outline();
      if (v.stand) { for (const s of [-1, 1]) for (const t of [-1, 1]) a.box(cx + s * 230 - 18, cy + t * 150 - 18, Z0, cx + s * 230 + 18, cy + t * 150 + 18, zt); a.box(cx - 250, cy - 170, zt - 40, cx + 250, cy + 170, zt); a.box(cx - 250, cy - 170, Z0 + 200, cx + 250, cy + 170, Z0 + 226); }
      a.box(cx - 220, cy - 120, zt, cx + 220, cy + 120, zt + 50); a.box(cx - 200, cy - 20, zt + 50, cx + 200, cy + 20, zt + 70); for (let i = 0; i < 3; i++) a.box(cx - 190 + i * 160, cy - 22, zt + 50, cx - 180 + i * 160, cy + 22, zt + 56);
      a.box(cx - 30, cy + 100, zt + 50, cx + 30, cy + 150, zt + v.cap * 14 + 300); const zh = zt + v.cap * 6 + 200;
      a.box(cx - 70, cy - 60, zh, cx + 70, cy + 150, zh + 120); a.xcyl(cx - 70, cx + 70, cy + 20, zh + 150, 54, 20); a.box(cx - 40, cy - 40, zh - 60, cx + 40, cy + 40, zh); a.cyl(cx, cy - 10, zh - 150, zh - 60, v.cap * 0.6 + 6, 4); a.cyl(cx, cy - 10, zh - 190, zh - 150, 3, 8); a.cone(cx, cy - 10, zh - 130, zh - 40, v.cap * 0.45, v.cap * 0.5, 6);
      a.tube([[cx + 70, cy + 100, zh + 60], [cx + 150, cy + 70, zh + 60], [cx + 210, cy + 20, zh - 20]], [9, 9, 9], 8); grip(a, [cx + 205, cy + 22, zh - 15], [cx + 215, cy + 18, zh - 110], 14); a.ell(cx + 214, cy + 18, zh - 120, 13, 13, 13, 8, 5);
      a.box(cx - 100, cy - 100, zt + 50, cx + 100, cy - 80, zt + 120 + v.cap * 2); a.cyl(cx + 40, cy - 70, zt + 50, zt + 100 + v.cap * 3, 10, 8); a.box(cx + 20, cy - 80, zt + 100 + v.cap * 3, cx + 60, cy - 60, zt + 108 + v.cap * 3); a.ell(cx + 40, cy - 70, zt + 118 + v.cap * 3, 8, 8, 8, 8, 5);
      a.rect(cx - 220, cy - 120, cx + 220, cy + 120, 'EQUIP-DETAIL'); a.circ(cx, cy - 10, v.cap * 0.6 + 6, 'EQUIP-DETAIL'); a.log('Added the base, fence with clamp, column, motor head, hollow chisel and bit, feed lever with grip and depth stop' + (v.stand ? ', on a four-post stand' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic oscillating spindle sander',
    desc: (v) => `${v.stand ? 'Floor-standing' : 'Benchtop'} oscillating spindle sander with a ${m.round(v.sp / IN * 8) / 8} in sanding spindle: a round cast table with a reducing insert ring, a rubber drum and sleeve, a motor cabinet with a switch, a dust port at the back${v.stand ? ' and a sleeve rack on the front of a steel stand' : ''}.`,
    vs: SPN.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zt = v.stand ? Z0 + 800 : Z0 + 260, tr = v.D * 0.45; a.outline();
      if (v.stand) { for (const s of [-1, 1]) for (const t of [-1, 1]) a.box(cx + s * 200 - 15, cy + t * 170 - 15, Z0, cx + s * 200 + 15, cy + t * 170 + 15, Z0 + 600); a.box(cx - 230, cy - 200, Z0 + 600, cx + 230, cy + 200, Z0 + 640); a.box(cx - 200, cy - 20, Z0 + 640, cx + 200, cy + 20, Z0 + 700); }
      const zc = v.stand ? Z0 + 640 : Z0; a.box(cx - 170, cy - 170, zc, cx + 170, cy + 170, zt - 40); for (let i = 0; i < 6; i++) a.box(cx - 150, cy - 172 - 2, zc + 20 + i * 14, cx + 150, cy - 170, zc + 24 + i * 14);
      a.cyl(cx, cy, zt - 40, zt - 20, tr * 0.8, 24); a.cyl(cx, cy, zt - 20, zt, tr, 28); a.cyl(cx, cy, zt, zt + 4, tr * 0.22, 20); ring(a, 'xy', cx, cy, zt + 5, tr * 0.2, 1.5, 18, 4);
      a.cyl(cx, cy, zt, zt + 170, v.sp * 0.55, 16); a.cyl(cx, cy, zt + 8, zt + 150, v.sp * 0.9, 20); a.cyl(cx, cy, zt + 170, zt + 180, v.sp * 0.3, 12);
      a.box(cx + 120, cy - 36, zc + 60, cx + 170, cy + 4, zc + 90); a.ell(cx + 145, cy - 40, zc + 74, 14, 5, 14, 8, 5); a.tube([[cx - 100, cy + 170, zc + 60], [cx - 100, cy + 220 > a.YB ? a.YB - 4 : cy + 190, zc + 60]], [26, 26], 12);
      if (v.stand) for (let i = 0; i < 5; i++) a.cyl(cx - 120 + i * 60, cy - 120, zt + 10, zt + 80, 4 + i * 2.5, 10);
      a.circ(cx, cy, tr); a.circ(cx, cy, v.sp * 0.9, 'EQUIP-DETAIL'); a.rect(cx - 170, cy - 170, cx + 170, cy + 170, 'EQUIP-DETAIL'); a.log('Added the cabinet, round table with insert ring, rubber drum and sleeve, switch and dust port' + (v.stand ? ', sleeve rack and stand' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic folding engine hoist',
    desc: (v) => `${v.t === 3 ? 'Heavy workshop' : 'Folding'} engine hoist, ${v.t === 1 ? '1/2' : v.t === 2 ? '1' : '2'} ton, on castors: a V-shaped leg base with cross brace, a tubular mast, a telescoping boom with chain and hook, a hydraulic ram with a pump handle and a set of pins.`,
    vs: EH.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, bw = v.D * 0.8, mx = X1 - 160, wr = 40; a.outline();
      for (const s of [-1, 1]) { a.tube([[mx - 40, cy + s * 70, Z0 + wr * 2 + 26], [X0 + 100, cy + s * bw / 2, Z0 + wr * 2 + 26]], [32, 32], 4); a.box(X0 + 60, cy + s * bw / 2 - 28, Z0 + wr * 2 + 6, X0 + 140, cy + s * bw / 2 + 28, Z0 + wr * 2 + 24); a.caster(X0 + 100, cy + s * bw / 2, wr * 2); a.caster(mx - 40, cy + s * 70, wr * 2); }
      a.box(mx - 70, cy - 90, Z0 + wr * 2 + 6, mx + 20, cy + 90, Z0 + wr * 2 + 24); a.box(X0 + 400, cy - bw / 2 + 20, Z0 + wr * 2 + 50, X0 + 430, cy + bw / 2 - 20, Z0 + wr * 2 + 70); a.box(X0 + 40, cy - 32, Z0 + wr * 2 + 20, X0 + 140, cy + 32, Z0 + wr * 2 + 26);
      const zm = Z0 + v.H * 0.72; a.box(mx - 55, cy - 55, Z0 + wr * 2 + 24, mx + 5, cy + 55, zm + 40); a.box(mx - 60, cy - 60, zm + 40, mx + 10, cy + 60, zm + 55);
      const bz = zm + 20; a.tube([[mx - 20, cy, bz], [X0 + 260, cy, bz + 150], [X0 + 90, cy, bz + 150]], [34, 28, 24], 4); a.tube([[mx - 20, cy, bz + 40], [X0 + 190, cy, bz + 210]], [20, 18], 4);
      a.ycyl(cy - 24, cy + 24, X0 + 90, bz + 140, 16, 12); a.tube([[X0 + 90, cy, bz + 128], [X0 + 90, cy, bz - 130]], [4, 4], 6); a.tube([[X0 + 90, cy, bz - 130], [X0 + 90, cy, bz - 200], [X0 + 100, cy, bz - 230]], [12, 10, 9], 8); a.tube([[X0 + 100, cy, bz - 230], [X0 + 100, cy, bz - 262]], [4, 2], 6);
      a.tube([[mx - 70, cy, Z0 + wr * 2 + 40], [mx - 190, cy, bz - 40]], [28, 22], 12); a.ycyl(cy - 20, cy + 20, mx - 190, bz - 40, 8, 8); a.cyl(mx - 90, cy + 60, Z0 + wr * 2 + 24, Z0 + wr * 2 + 100, 18, 12); a.tube([[mx - 90, cy + 60, Z0 + wr * 2 + 100], [mx + 70, cy + 120, Z0 + wr * 2 + 220]], [7, 7], 6); grip(a, [mx + 66, cy + 118, Z0 + wr * 2 + 210], [mx + 120, cy + 128, Z0 + wr * 2 + 250], 11);
      a.line(X0 + 60, cy, mx, cy, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.line(X0 + 100, cy + s * bw / 2, mx - 40, cy + s * 70, 'EQUIP-DETAIL'); a.log('Added the V leg base with brace and castors, mast, telescoping boom with chain and hook, hydraulic ram and the pump handle (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic trolley floor jack',
    desc: (v) => `${v.W > 850 ? 'Long-reach' : v.H < 160 ? 'Low-profile' : 'Standard'} hydraulic trolley jack, ${m.round(v.W / IN)} in long: a steel chassis with twin side plates, two steel front wheels and two rear castors, a lift arm with a serrated saddle, a pump piston and a two-part handle with a rubber grip.`,
    vs: FJ.map(([l, p]) => [l, U(p.W + 520), U(p.D), U(p.H + 420), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, X1, cx } = a, cy = YF / 2, wr = v.wr, x0 = X0 + 10, xj = x0 + v.W; a.outline();
      for (const s of [-1, 1]) { a.box(x0 + 30, cy + s * (v.D * 0.4) - 6, Z0 + wr * 1.2, xj - 100, cy + s * (v.D * 0.4) + 6, Z0 + v.H * 0.8); a.ycyl(cy + s * (v.D * 0.45), cy + s * (v.D * 0.45 + 12), x0 + 80, Z0 + wr, wr, 16); a.ycyl(cy + s * (v.D * 0.45), cy + s * (v.D * 0.45 + 12), xj - 120, Z0 + wr * 0.7, wr * 0.7, 14); }
      a.box(x0 + 40, cy - v.D * 0.4, Z0 + wr * 1.2, xj - 100, cy + v.D * 0.4, Z0 + wr * 1.2 + 14); a.box(x0 + 150, cy - v.D * 0.36, Z0 + wr * 1.2 + 14, x0 + 150 + v.W * 0.35, cy + v.D * 0.36, Z0 + v.H * 0.55);
      a.tube([[x0 + 150 + v.W * 0.1, cy, Z0 + v.H * 0.55], [x0 + v.W * 0.55, cy, Z0 + v.H * 0.7], [xj - 40, cy, Z0 + v.H * 0.8 + v.lift]], [24, 22, 20], 4);
      a.cyl(xj - 40, cy, Z0 + v.H * 0.8 + v.lift, Z0 + v.H * 0.8 + v.lift + 10, 48, 20); for (let i = 0; i < 6; i++) a.ycyl(cy - 1, cy + 1, xj - 70 + i * 6, Z0 + v.H * 0.8 + v.lift + 12, 2, 4); a.cyl(xj - 40, cy, Z0 + v.H * 0.8 + v.lift + 10, Z0 + v.H * 0.8 + v.lift + 16, 38, 20);
      a.cyl(x0 + 130, cy, Z0 + wr * 1.2 + 14, Z0 + v.H * 0.95, 20, 14); a.tube([[x0 + 130, cy, Z0 + v.H * 0.9], [x0 - 30, cy, Z0 + v.H * 1.0 + 80], [X0 + 10, cy, Z0 + v.H + 390]], [16, 14, 12], 10); grip(a, [X0 + 20, cy, Z0 + v.H + 390], [X0 + 20, cy, Z0 + v.H + 410], 14);
      a.rect(x0 + 30, cy - v.D * 0.45, xj - 80, cy + v.D * 0.45, 'EQUIP-DETAIL'); a.circ(xj - 40, cy, 48, 'EQUIP-DETAIL'); a.log('Added the twin-plate chassis, wheels and castors, lift arm with serrated saddle, pump piston and the two-part handle (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic hand arbor press',
    desc: (v) => `${v.rt}-ton hand arbor press: a cast frame with a base foot, a work table with a hole pattern, a toothed ram and gear housing, a lever handle with ball ends${v.gauge ? ' and a pressure gauge on the head' : ''}.`,
    vs: AP.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zt = Z0 + v.H * 0.4, fw = v.D * 0.3; a.outline();
      a.box(cx - v.W * 0.36, cy - v.D * 0.4, Z0, cx + v.W * 0.36, cy + v.D * 0.4, Z0 + 24); a.box(cx - 22, cy - fw / 2, Z0 + 24, cx + 22, cy + fw / 2, Z1 - v.H * 0.12); a.box(cx - 30, cy - fw / 2 - 12, Z1 - v.H * 0.3, cx + 30, cy + fw / 2 + 12, Z1 - v.H * 0.08);
      a.box(cx - v.W * 0.3, cy - fw * 0.9, zt, cx + v.W * 0.06, cy + fw * 0.9, zt + 16); a.cyl(cx - v.W * 0.12, cy, zt + 16, zt + 22, v.D * 0.1, 16);
      a.box(cx - v.W * 0.3, cy - fw / 2, zt - 50, cx - 22, cy + fw / 2, Z1 - v.H * 0.1); a.box(cx - v.W * 0.3, cy - fw / 2 - 5, zt - 80, cx - 22, cy + fw / 2 + 5, zt - 50);
      a.box(cx - v.W * 0.3, cy - fw * 0.8, Z1 - v.H * 0.25, cx - 22, cy + fw * 0.8, Z1 - v.H * 0.07);
      const rx = cx - v.W * 0.12; a.cyl(rx, cy, zt + 22, Z1 - v.H * 0.12, v.D * 0.05, 14); for (let z = zt + 40; z < Z1 - v.H * 0.2; z += 12) a.box(rx - v.D * 0.05 - 1.5, cy - 3, z, rx + v.D * 0.05 + 1.5, cy + 3, z + 4);
      a.cyl(rx, cy, zt + 8, zt + 24, v.D * 0.07, 12); a.box(rx - 50, cy - fw / 2 - 20, Z1 - v.H * 0.3, rx + 50, cy + fw / 2 + 20, Z1 - v.H * 0.12);
      a.xcyl(rx - 20, cx + v.W * 0.4, cy - fw / 2 - 26, Z1 - v.H * 0.2, 9, 10); a.ell(cx + v.W * 0.4, cy - fw / 2 - 26, Z1 - v.H * 0.2, 17, 17, 17, 10, 6); a.ell(rx - 40, cy - fw / 2 - 26, Z1 - v.H * 0.2, 14, 14, 14, 8, 5);
      if (v.gauge) { a.ycyl(cy - fw / 2 - 40, cy - fw / 2 - 20, rx, Z1 - v.H * 0.06, 28, 20); a.ycyl(cy - fw / 2 - 42, cy - fw / 2 - 40, rx, Z1 - v.H * 0.06, 23, 18); }
      a.rect(cx - v.W * 0.36, cy - v.D * 0.4, cx + v.W * 0.36, cy + v.D * 0.4, 'EQUIP-DETAIL'); a.circ(rx, cy, v.D * 0.07, 'EQUIP-DETAIL'); a.log('Added the foot, frame, table with hole, toothed ram with gear housing, lever handle with ball ends' + (v.gauge ? ' and the gauge' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic swivel bench vise',
    desc: (v) => `${m.round(v.jw / IN)} in bench vise with${v.sw ? ' a swivel base,' : ' a fixed base,'} ${v.sw ? 'a locking handle, ' : ''}a fixed jaw with an anvil face and pipe jaws, a sliding jaw on a guide bar, serrated steel jaw plates, a screw with a T-handle and bolt slots in the base.`,
    vs: BV.map(([l, p]) => [l, U(p.jw * 2.9 + 90), U(p.jw * 1.65), U(p.jw * 1.15 + (p.sw ? 26 : 0)), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, X1, cx } = a, cy = YF / 2, jw = v.jw, zb = Z0 + (v.sw ? 24 : 0), zj = zb + jw * 0.55; a.outline();
      if (v.sw) { a.cyl(cx - jw * 0.3, cy, Z0, zb - 4, jw * 0.72, 26); a.cyl(cx - jw * 0.3, cy, zb - 4, zb, jw * 0.6, 26); a.box(cx - jw * 0.3 + jw * 0.62, cy - 6, Z0 + 2, cx - jw * 0.3 + jw * 0.9, cy + 6, Z0 + 12); }
      a.box(cx - jw * 1.1, cy - jw * 0.5, zb, cx + jw * 0.5, cy + jw * 0.5, zb + jw * 0.4); for (const s of [-1, 1]) a.cyl(cx - jw * 0.95, cy + s * jw * 0.36, zb - 2, zb + jw * 0.4, jw * 0.07, 8);
      a.box(cx - jw * 1.1, cy - jw * 0.5, zb + jw * 0.4, cx - jw * 0.7, cy + jw * 0.5, zj + jw * 0.5); a.box(cx - jw * 0.7, cy - jw * 0.5, zb + jw * 0.4 + jw * 0.1, cx - jw * 0.55, cy + jw * 0.5, zj + jw * 0.5);
      a.box(cx - jw * 0.58, cy - jw / 2, zj + jw * 0.1, cx - jw * 0.52, cy + jw / 2, zj + jw * 0.5); for (let i = 0; i < 8; i++) a.box(cx - jw * 0.52, cy - jw / 2 + 2 + i * (jw - 4) / 8, zj + jw * 0.12, cx - jw * 0.49, cy - jw / 2 + 3.5 + i * (jw - 4) / 8, zj + jw * 0.48);
      a.box(cx - jw * 1.15, cy - jw * 0.55, zj + jw * 0.5, cx - jw * 0.5, cy + jw * 0.55, zj + jw * 0.62);
      const jx = cx - jw * 0.3 + jw * 0.1; a.box(jx, cy - jw * 0.5, zb + jw * 0.4, jx + jw * 0.38, cy + jw * 0.5, zj + jw * 0.5); a.box(jx - 4, cy - jw / 2, zj + jw * 0.1, jx, cy + jw / 2, zj + jw * 0.5); for (let i = 0; i < 8; i++) a.box(jx - 6, cy - jw / 2 + 2 + i * (jw - 4) / 8, zj + jw * 0.12, jx - 4, cy - jw / 2 + 3.5 + i * (jw - 4) / 8, zj + jw * 0.48);
      a.xcyl(jx + jw * 0.38, cx + jw * 1.45, cy, zb + jw * 0.2, jw * 0.1, 12); a.xcyl(cx + jw * 1.45, cx + jw * 1.56, cy, zb + jw * 0.2, jw * 0.18, 16); a.ycyl(cy - jw * 0.6, cy + jw * 0.6, cx + jw * 1.6, zb + jw * 0.2, jw * 0.05, 8); a.ell(cx + jw * 1.6, cy - jw * 0.6, zb + jw * 0.2, jw * 0.09, jw * 0.09, jw * 0.09, 8, 5); a.ell(cx + jw * 1.6, cy + jw * 0.6, zb + jw * 0.2, jw * 0.09, jw * 0.09, jw * 0.09, 8, 5);
      a.box(jx + 6, cy - jw * 0.52, zb + jw * 0.4 - 4, jx + 6 + jw * 0.3, cy + jw * 0.52, zb + jw * 0.4);
      a.rect(cx - jw * 1.15, cy - jw * 0.55, cx + jw * 1.65, cy + jw * 0.55); a.rect(cx - jw * 1.1, cy - jw * 0.5, cx + jw * 0.5, cy + jw * 0.5, 'EQUIP-DETAIL'); if (v.sw) a.circ(cx - jw * 0.3, cy, jw * 0.72, 'EQUIP-DETAIL'); a.log('Added the base' + (v.sw ? ' with swivel plate' : '') + ', fixed jaw with anvil, sliding jaw, serrated plates, screw with T-handle (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic manual tile cutter',
    desc: (v) => `${m.round(v.L / IN)} in rail-type manual tile cutter${v.laser ? ' with a laser guide' : ''}: a steel base tray with a rubber pad and a fence, two round guide rails, a carriage with a carbide scoring wheel, a breaker foot and a long handle, and a ruled edge stop.`,
    vs: TC.map(([l, p]) => [l, U(p.L + 140), 30, 8, 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, X1, cx } = a, cy = YF / 2, x0 = X0 + 20, x1 = X1 - 60; a.outline();
      a.box(X0, cy - 180, Z0, X1 - 30, cy + 180, Z0 + 20); a.box(X0 + 20, cy - 150, Z0 + 20, X1 - 50, cy + 150, Z0 + 26); a.box(X0, cy - 180, Z0 + 20, X0 + 20, cy + 180, Z0 + 38); for (let i = 0; i < m.floor(v.L / 90); i++) a.box(x0 + 10 + i * 90, cy - 180, Z0 + 26, x0 + 14 + i * 90, cy + 180, Z0 + 28);
      for (const s of [-1, 1]) { a.xcyl(x0, x1, cy + s * 195, Z0 + 110, 7, 10); a.box(x0 - 6, cy + s * 195 - 14, Z0, x0 + 12, cy + s * 195 + 14, Z0 + 116); a.box(x1 - 12, cy + s * 195 - 14, Z0, x1 + 6, cy + s * 195 + 14, Z0 + 116); }
      const cxr = cx - v.L * 0.15; a.box(cxr - 60, cy - 200, Z0 + 94, cxr + 60, cy + 200, Z0 + 140); a.box(cxr - 40, cy - 35, Z0 + 38, cxr + 40, cy + 35, Z0 + 94); a.ycyl(cy - 6, cy + 6, cxr, Z0 + 52, 14, 16); a.box(cxr - 30, cy - 70, Z0 + 28, cxr + 30, cy + 70, Z0 + 40);
      a.tube([[cxr, cy - 200, Z0 + 140], [cxr + 40, cy - 280, Z0 + 150], [cxr + 40, cy - 330, Z0 + 150]], [18, 16, 14], 10); a.box(cxr + 30, cy - 345, Z0 + 140, cxr + 54, cy - 300, Z0 + 160);
      if (v.laser) { a.box(cxr - 20, cy + 40, Z0 + 140, cxr + 20, cy + 76, Z0 + 164); a.cyl(cxr, cy + 76, Z0 + 152, Z0 + 152.1, 2, 6); }
      a.box(cx + v.L * 0.28, cy - 200, Z0 + 38, cx + v.L * 0.28 + 20, cy - 150, Z0 + 52);
      a.rect(X0, cy - 180, X1 - 30, cy + 180); a.rect(cxr - 60, cy - 200, cxr + 60, cy + 200, 'EQUIP-DETAIL'); a.log('Added the tray with fence and rubber pad, round rails, carriage with scoring wheel and breaker foot, handle' + (v.laser ? ', laser guide' : '') + ' and the ruled stop (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic hydraulic bottle jack',
    desc: (v) => `${v.t} ton hydraulic bottle jack: a round steel body with a filler plug and a release valve, a welded base, a two-stage ram${v.ext > 140 ? ' with a screw extension' : ' with a screw top'}, a serrated saddle and a removable pump handle socket with a handle tube.`,
    vs: BJ.map(([l, p]) => [l, U(p.r * 2.6 + 12), U(p.r * 2.6 + 12), U(p.H + p.ext + 380), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, r = v.r; a.outline();
      a.box(cx - r * 1.1, cy - r * 1.1, Z0, cx + r * 1.1, cy + r * 1.1, Z0 + 14); a.cyl(cx, cy, Z0 + 14, Z0 + 16, r * 1.0, 20); a.cyl(cx, cy, Z0 + 14, Z0 + v.H * 0.62, r, 28); a.cyl(cx, cy, Z0 + v.H * 0.62, Z0 + v.H * 0.66, r * 1.04, 28);
      a.cone(cx, cy, Z0 + v.H * 0.66, Z0 + v.H * 0.8, r * 0.9, r * 0.5, 22); a.cyl(cx, cy, Z0 + v.H * 0.8, Z0 + v.H, r * 0.5, 20); a.cyl(cx, cy, Z0 + v.H * 0.88, Z0 + v.H * 0.9, r * 0.56, 20);
      a.cyl(cx, cy, Z0 + v.H, Z0 + v.H + v.ext, r * 0.36, 16); for (let z = Z0 + v.H + 10; z < Z0 + v.H + v.ext - 6; z += 6) a.cyl(cx, cy, z, z + 2, r * 0.4, 12);
      a.cyl(cx, cy, Z0 + v.H + v.ext, Z0 + v.H + v.ext + 12, r * 0.58, 20); for (let i = 0; i < 8; i++) a.ycyl(cy - r * 0.45, cy + r * 0.45, cx - r * 0.5 + i * r * 0.14, Z0 + v.H + v.ext + 13, 1.2, 4);
      a.xcyl(cx + r * 0.9, cx + r * 1.12, cy, Z0 + v.H * 0.3, r * 0.2, 10); a.ycyl(cy - r * 1.0 - 14, cy - r * 0.9, cx - r * 0.4, Z0 + v.H * 0.52, r * 0.13, 10); a.cyl(cx + r * 0.6, cy - r * 0.55, Z0 + v.H * 0.62, Z0 + v.H * 0.62 + 14, 8, 8);
      a.cyl(cx - r * 0.95, cy, Z0 + v.H * 0.2, Z0 + v.H * 0.42, r * 0.22, 12); a.tube([[cx - r * 0.95, cy, Z0 + v.H * 0.4], [cx - r * 1.2, cy, Z0 + v.H * 0.55], [cx - r * 1.2, cy, Z0 + v.H + v.ext + 320]], [r * 0.14, r * 0.11, r * 0.11], 10); grip(a, [cx - r * 1.2, cy, Z0 + v.H + v.ext + 260], [cx - r * 1.2, cy, Z0 + v.H + v.ext + 340], r * 0.17);
      a.rect(cx - r * 1.1, cy - r * 1.1, cx + r * 1.1, cy + r * 1.1); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.58, 'EQUIP-DETAIL'); a.log('Added the base, round body with filler plug and release valve, two-stage ram with screw extension, serrated saddle and the handle socket and tube (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic vertical panel saw',
    desc: (v) => `Vertical panel saw for sheets up to ${m.round(v.cut / IN)} in, standing on a steel frame: an upright back rail frame with rollers, a bottom support shelf with rollers and a stop, a saw carriage on a vertical rail with a motor and a blade guard, a rip fence and a hand wheel for angle.`,
    vs: PS.map(([l, p]) => [l, U(p.W), 26, U(p.W * 0 + 2100), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, cy = YF / 2, ft = 50; a.outline();
      for (const x of [X0 + 40, X1 - 40]) { a.box(x - ft / 2, cy - 160, Z0, x + ft / 2, cy + 160, Z0 + 40); a.box(x - 20, cy - 20, Z0 + 40, x + 20, cy + 20, Z1 - 140); a.box(x - 20, cy - 20, Z1 - 160, x + 20, cy + 20, Z1 - 100); }
      a.box(X0 + 40, cy - 30, Z0 + 600, X1 - 40, cy + 30, Z0 + 636); a.box(X0 + 40, cy - 30, Z1 - 160, X1 - 40, cy + 30, Z1 - 124); a.box(X0 + 40, cy - 30, Z0 + 360, X1 - 40, cy + 30, Z0 + 390);
      for (const z of [Z0 + 700, Z0 + 1300, Z0 + 1900]) a.box(X0 + 70, cy + 25, z, X1 - 70, cy + 60, z + 24);
      a.box(X0 + 40, cy - 190, Z0 + 580, X1 - 40, cy - 30, Z0 + 606); for (let x = X0 + 160; x < X1 - 120; x += 240) a.xcyl(x, x + 40, cy - 110, Z0 + 622, 14, 10); a.box(X1 - 220, cy - 190, Z0 + 606, X1 - 160, cy - 40, Z0 + 700);
      const sx = cx - v.cut * 0.25; a.box(sx - 40, cy - 35, Z0 + 636, sx + 40, cy + 35, Z1 - 124); a.box(sx - 120, cy - 220, Z0 + 960, sx + 150, cy + 30, Z0 + 1180); a.xcyl(sx - 100, sx + 140, cy - 100, Z0 + 1070, 55, 20); a.box(sx + 60, cy - 120, Z0 + 1180, sx + 150, cy + 20, Z0 + 1300);
      a.tube([[sx + 100, cy - 200, Z0 + 1090], [sx + 100, cy - 270, Z0 + 1060], [sx + 100, cy - 270, Z0 + 960]], [14, 14, 14], 8); grip(a, [sx + 100, cy - 270, Z0 + 1060], [sx + 100, cy - 270, Z0 + 960], 17); ring(a, 'xz', sx - 80, cy - 230, Z0 + 1070, 70, 5, 20, 5);
      a.rect(X0 + 40, cy - 190, X1 - 40, cy + 60, 'EQUIP-DETAIL'); a.log('Added the end frames and back rails, bottom shelf with rollers and stop, saw carriage on its vertical rail with motor and guard and the angle wheel (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic hydraulic tube bender',
    desc: (v) => `${v.t} ton hydraulic tube bender${v.floor ? ' on a floor-standing H frame' : ' mounted on a bench'}: a steel frame with two pin holes, a ram with a movable crosshead, a pair of die shoes, a pump with a handle, and a length of bent tube in the dies.`,
    vs: TB.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zb = Z0 + (v.floor ? v.H * 0.4 : 0), th = v.D * 0.08; a.outline();
      if (v.floor) for (const s of [-1, 1]) { a.box(cx + s * v.W * 0.4 - 20, cy - v.D * 0.4, Z0, cx + s * v.W * 0.4 + 20, cy + v.D * 0.4, zb); a.box(cx + s * v.W * 0.4 - 40, cy - v.D * 0.45, Z0, cx + s * v.W * 0.4 + 40, cy + v.D * 0.45, Z0 + 16); }
      if (v.floor) a.box(cx - v.W * 0.4, cy - 20, Z0 + zb * 0.4, cx + v.W * 0.4, cy + 20, Z0 + zb * 0.4 + 30);
      for (const s of [-1, 1]) for (const [z0, z1] of [[0, 0.05], [0.23, 0.28]]) a.box(cx - v.W * 0.46, cy + s * v.D * 0.36 - th, zb + v.H * z0, cx + v.W * 0.46, cy + s * v.D * 0.36 + th, zb + v.H * z1); a.box(cx - v.W * 0.46, cy - v.D * 0.4, zb, cx - v.W * 0.4, cy + v.D * 0.4, zb + v.H * 0.28); a.box(cx + v.W * 0.4, cy - v.D * 0.4, zb, cx + v.W * 0.46, cy + v.D * 0.4, zb + v.H * 0.28);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) a.ycyl(cy + s * v.D * 0.36 - th - 1, cy + s * v.D * 0.36 + th + 1, cx - v.W * 0.28 + i * v.W * 0.14, zb + v.H * 0.14, 6, 8);
      a.box(cx - v.W * 0.4, cy - 30, zb + v.H * 0.04, cx - v.W * 0.1, cy + 30, zb + v.H * 0.24); a.xcyl(cx - v.W * 0.1, cx + v.W * 0.12, cy, zb + v.H * 0.14, v.D * 0.1, 18); a.box(cx + v.W * 0.12, cy - v.D * 0.2, zb + v.H * 0.02, cx + v.W * 0.2, cy + v.D * 0.2, zb + v.H * 0.26);
      for (const s of [-1, 1]) { a.ycyl(cy + s * v.D * 0.2 - 12, cy + s * v.D * 0.2 + 12, cx + v.W * 0.3, zb + v.H * 0.14, v.D * 0.1, 18); }
      const tr = v.D * 0.04; a.tube([[cx + v.W * 0.46 - 8, cy - v.D * 0.4, zb + v.H * 0.14], [cx + v.W * 0.3, cy - v.D * 0.3, zb + v.H * 0.14], [cx + v.W * 0.24, cy - v.D * 0.16, zb + v.H * 0.14], [cx + v.W * 0.3 - 4, cy, zb + v.H * 0.14]], [tr, tr, tr, tr], 10);
      a.cyl(cx, cy + v.D * 0.15, zb + v.H * 0.28, zb + v.H * 0.38, 20, 12); a.tube([[cx, cy + v.D * 0.15, zb + v.H * 0.38], [cx - v.W * 0.2, cy + v.D * 0.3, zb + v.H * 0.4]], [8, 8], 8); grip(a, [cx - v.W * 0.18, cy + v.D * 0.28, zb + v.H * 0.4], [cx - v.W * 0.3, cy + v.D * 0.34, zb + v.H * 0.44], 11);
      a.rect(cx - v.W * 0.46, cy - v.D * 0.4, cx + v.W * 0.46, cy + v.D * 0.4); a.log('Added the frame with pin holes, ram with crosshead, die shoes, pump with handle and the bent tube in the dies (plan and 3D).');
    } }),

  fam({ cat: 'tools/machine', title: 'Generic tube notcher',
    desc: (v) => `${v.floor ? 'Floor-standing' : 'Bench pedestal'} tube notcher for tube up to ${m.round(v.cap / IN)} in: a cast base, a swivelling cradle with a clamp screw and an angle scale, a hole-saw cutter spindle on a motor head with a lever, a guard and a switch.`,
    vs: TN.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, zb = Z0 + (v.floor ? v.H * 0.45 : 0); a.outline();
      if (v.floor) { for (const s of [-1, 1]) for (const t of [-1, 1]) a.box(cx + s * v.W * 0.36 - 16, cy + t * v.D * 0.34 - 16, Z0, cx + s * v.W * 0.36 + 16, cy + t * v.D * 0.34 + 16, zb); a.box(cx - v.W * 0.4, cy - v.D * 0.4, zb - 24, cx + v.W * 0.4, cy + v.D * 0.4, zb); }
      a.box(cx - v.W * 0.42, cy - v.D * 0.44, zb, cx + v.W * 0.42, cy + v.D * 0.44, zb + 40); a.box(cx + v.W * 0.2, cy - 40, zb + 40, cx + v.W * 0.36, cy + 40, zb + v.H * (v.floor ? 0.55 : 0.8));
      a.cyl(cx - v.W * 0.1, cy, zb + 40, zb + 60, v.D * 0.2, 24); a.box(cx - v.W * 0.35, cy - v.D * 0.18, zb + 60, cx + v.W * 0.05, cy + v.D * 0.18, zb + 90); a.xcyl(cx - v.W * 0.3, cx + v.W * 0.0, cy, zb + 90 + v.cap * 0.3, v.cap * 0.55, 20);
      a.box(cx - v.W * 0.3, cy - v.cap * 0.7, zb + 90 + v.cap * 0.9, cx - v.W * 0.05, cy + v.cap * 0.7, zb + 100 + v.cap * 0.9); a.cyl(cx - v.W * 0.17, cy, zb + 100 + v.cap * 0.9, zb + 150 + v.cap * 0.9, 9, 8); a.ell(cx - v.W * 0.17, cy, zb + 160 + v.cap * 0.9, 12, 12, 10, 8, 5);
      const zh = zb + v.H * (v.floor ? 0.5 : 0.7); a.xcyl(cx + v.W * 0.2, cx - v.W * 0.05, cy + v.D * 0.1, zh, v.cap * 0.3 + 14, 18); a.box(cx + v.W * 0.2, cy + v.D * 0.1 - 30, zh - 30, cx + v.W * 0.34, cy + v.D * 0.1 + 30, zh + 30);
      a.ycyl(cy - 6, cy + v.D * 0.4, cx - v.W * 0.1, zb + 90 + v.cap * 0.3, v.cap * 0.45, 20);
      a.tube([[cx + v.W * 0.3, cy - 40, zh], [cx + v.W * 0.4, cy - v.D * 0.3, zh - 20]], [9, 9], 8); grip(a, [cx + v.W * 0.4, cy - v.D * 0.3, zh - 20], [cx + v.W * 0.42, cy - v.D * 0.42, zh - 40], 12);
      a.box(cx + v.W * 0.28, cy - 60, zb + 40, cx + v.W * 0.36, cy - 40, zb + 70); a.ell(cx + v.W * 0.32, cy - 62, zb + 55, 7, 4, 7, 8, 5);
      a.rect(cx - v.W * 0.42, cy - v.D * 0.44, cx + v.W * 0.42, cy + v.D * 0.44); a.circ(cx - v.W * 0.1, cy, v.D * 0.2, 'EQUIP-DETAIL'); a.log('Added the base with swivel cradle and clamp screw, tube in the cradle, hole-saw cutter on a motor head with lever, guard and switch' + (v.floor ? ' and the stand' : '') + ' (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ tool storage
const BC8 = [['fractional twist, 29 pieces', { n: 29, cols: 10, mx: 12.7, mn: 1.6, bit: 'twist' }], ['metric twist, 19 pieces', { n: 19, cols: 10, mx: 10, mn: 1, bit: 'twist' }], ['brad point, 8 pieces', { n: 8, cols: 8, mx: 12.7, mn: 3, bit: 'brad' }], ['masonry, 7 pieces', { n: 7, cols: 7, mx: 12, mn: 4, bit: 'mason' }]];
const MG = [['12 in strip', 305], ['18 in strip', 457], ['24 in strip', 610], ['36 in strip', 915], ['48 in strip', 1220]].map(([l, L]) => [l, { L }]);
const SL = [['3 ft, three steps', 3], ['4 ft, four steps', 4], ['5 ft, five steps', 5], ['6 ft, six steps', 6], ['8 ft, eight steps', 8], ['10 ft, ten steps', 10]].map(([l, ft]) => [l, { ft }]);
const XL = [['16 ft, two-section', 16], ['20 ft, two-section', 20], ['24 ft, two-section', 24], ['28 ft, two-section', 28], ['32 ft, two-section', 32]].map(([l, ft]) => [l, { ft }]);
const CR = [['25 ft cord', { r: 130, n: 1 }], ['50 ft cord', { r: 160, n: 2 }], ['75 ft cord', { r: 190, n: 3 }], ['100 ft cord, four outlets', { r: 220, n: 4 }]];
const LB = [['24 in wide, 8 bins', { W: 610, H: 760, cols: 4, rows: 2 }], ['36 in wide, 18 bins', { W: 915, H: 900, cols: 6, rows: 3 }], ['36 in wide, mixed 12 bins', { W: 915, H: 760, cols: 4, rows: 3 }], ['48 in wide, 32 bins', { W: 1220, H: 1100, cols: 8, rows: 4 }]];
const MW = [['36 in, two drawers', { W: 914, D: 610, drawers: 2 }], ['48 in, three drawers', { W: 1219, D: 610, drawers: 3 }], ['60 in, three drawers and pegboard', { W: 1524, D: 760, drawers: 3, peg: 1 }]];
const WSH = [['36 x 18 in, four shelves', { W: 914, D: 457, H: 1830, n: 4 }], ['48 x 18 in, four shelves', { W: 1219, D: 457, H: 1830, n: 4 }], ['48 x 24 in, four shelves', { W: 1219, D: 610, H: 1830, n: 4 }], ['60 x 24 in, five shelves', { W: 1524, D: 610, H: 1830, n: 5 }], ['48 x 24 in, five shelves, tall', { W: 1219, D: 610, H: 2130, n: 5 }], ['72 x 24 in, five shelves', { W: 1830, D: 610, H: 1830, n: 5 }]];
const HR = [['100 ft hose', { r: 190, w: 300 }], ['150 ft hose', { r: 230, w: 340 }], ['200 ft hose with guide', { r: 260, w: 380, guide: 1 }], ['250 ft hose, large wheels', { r: 290, w: 420, guide: 1, big: 1 }]];
const SS = [['low, 18 in seat', { sh: 460, back: 0 }], ['medium, 24 in seat with backrest', { sh: 610, back: 1 }], ['tall, 30 in seat with backrest and foot ring', { sh: 760, back: 1, ring: 1 }]];
const SR = [['6 slots', { n: 6, rows: 1 }], ['10 slots', { n: 10, rows: 1 }], ['16 slots, two rows', { n: 16, rows: 2 }], ['24 slots, two rows', { n: 24, rows: 2 }]];
const WR = [['8 wrenches', 8], ['12 wrenches', 12], ['16 wrenches', 16], ['22 wrenches', 22]].map(([l, n]) => [l, { n }]);
const BR = [['four docks', { n: 4, cols: 4 }], ['six docks', { n: 6, cols: 3 }], ['ten docks', { n: 10, cols: 5 }]];

const STORE = [
  fam({ cat: 'tools/storage', title: 'Generic open drill bit index case',
    desc: (v) => `Open drill bit index case for ${v.n} ${v.bit === 'brad' ? 'brad point' : v.bit === 'mason' ? 'masonry' : 'twist'} bits: a moulded tray with graduated holes and size labels, the bits standing in their holes in size order and a hinged lid standing open at the back with a latch.`,
    vs: BC8.map(([l, p]) => [l, U(p.cols * 22 + 70), 9.5, U(210), 0, p]),
    build: (a, v) => {
      const { Z0, YF, X0, X1, cx } = a, cy = YF / 2, rows = m.ceil(v.n / v.cols), tw = X1 - X0 - 30, td = 150 + 0; a.outline();
      a.box(X0 + 15, YF + 60, Z0, X1 - 15, cy + td / 2 + 30, Z0 + 38); a.box(X0 + 15, YF + 60, Z0 + 38, X1 - 15, YF + 66, Z0 + 46); a.box(X0 + 15, cy + td / 2 + 24, Z0 + 38, X1 - 15, cy + td / 2 + 30, Z0 + 46);
      a.box(X0 + 15, YF + 60, Z0 + 38, X0 + 21, cy + td / 2 + 30, Z0 + 46); a.box(X1 - 21, YF + 60, Z0 + 38, X1 - 15, cy + td / 2 + 30, Z0 + 46);
      for (let i = 0; i < v.n; i++) {
        const c = i % v.cols, rw = m.floor(i / v.cols), x = X0 + 38 + (tw - 46) * (c + 0.5) / v.cols, y = YF + 85 + rw * (td - 20) / m.max(1, rows) + 10, t = i / (v.n - 1 || 1), d = v.mn + (v.mx - v.mn) * t, len = 26 + 50 * t + d * 3;
        a.cyl(x, y, Z0 + 20, Z0 + 38 + len, d / 2, 8); if (v.bit === 'mason') a.cyl(x, y, Z0 + 38 + len - 8, Z0 + 38 + len, d * 0.75, 6); a.cyl(x, y, Z0 + 38, Z0 + 40, d / 2 + 3.5, 12);
        a.box(x - 4, y - 14 - d, Z0 + 38, x + 4, y - 11 - d, Z0 + 39.2); a.circ(x, y, d / 2 + 3.5, 'EQUIP-DETAIL');
      }
      a.box(X0 + 15, cy + td / 2 + 30, Z0, X1 - 15, cy + td / 2 + 36, Z0 + 190); a.box(X0 + 25, cy + td / 2 + 36, Z0 + 20, X1 - 25, cy + td / 2 + 38, Z0 + 175); a.box(cx - 14, cy + td / 2 + 24, Z0 + 150, cx + 14, cy + td / 2 + 40, Z0 + 175);
      a.box(X0 + 25, cy + td / 2 + 30, Z0 + 38, X0 + 55, cy + td / 2 + 36, Z0 + 48); a.box(X1 - 55, cy + td / 2 + 30, Z0 + 38, X1 - 25, cy + td / 2 + 36, Z0 + 48);
      a.rect(X0 + 15, YF + 60, X1 - 15, cy + td / 2 + 30); a.rect(X0 + 15, cy + td / 2 + 30, X1 - 15, cy + td / 2 + 38, 'EQUIP-DETAIL'); a.log('Added the tray with graduated holes and labels, the ' + v.n + ' bits in size order, hinged open lid, latch and hinge tabs (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic magnetic tool strip',
    desc: (v) => `${m.round(v.L / IN)} in wall-mounted magnetic tool strip: a steel-clad magnet bar on two keyhole brackets with end caps, holding a row of ${m.floor(v.L / 58)} screwdrivers, files and a pair of pliers hung from the face.`,
    vs: MG.map(([l, p]) => [l, U(p.L + 20), 5.5, U(345), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a; a.outline(); const zb = Z1 - 90, yb = YB - 28;
      a.box(X0 + 10, yb, zb, X1 - 10, YB - 14, Z1 - 30); a.box(X0 + 10, yb + 2, zb + 4, X1 - 10, YB - 14, zb + 8); for (const x of [X0 + 50, X1 - 50]) a.box(x - 20, YB - 14, zb + 6, x + 20, YB, Z1 - 36); for (const x of [X0 + 10, X1 - 20]) a.box(x, yb - 2, zb - 2, x + 10, YB - 12, Z1 - 28);
      const n = m.floor(v.L / 58);
      for (let i = 0; i < n; i++) { const x = X0 + 40 + (v.L - 60) * (i + 0.5) / n, k = i % 4, hl = 90 + (k * 23) % 60, sl = 80 + ((i * 37) % 70), yy = yb - 6;
        if (k === 3) { a.box(x - 12, yy - 8, zb - 110, x - 2, yy, zb + 20); a.box(x + 2, yy - 8, zb - 110, x + 12, yy, zb + 20); a.cyl(x, yy - 4, zb - 112, zb - 90, 3, 6); }
        else { a.cyl(x, yy - 8, zb - hl, zb + 6, 11, 10); a.box(x - 1.5, yy - 11, zb - hl - sl, x + 1.5, yy - 5, zb - hl); if (k === 1) a.box(x - 5, yy - 12, zb - hl - sl, x + 5, yy - 8, zb - hl - sl + 14); } a.rect(x - 5, yb - 10, x + 5, yb, 'EQUIP-DETAIL'); }
      a.rect(X0 + 10, yb, X1 - 10, YB - 14); a.log('Added the magnet bar with end caps and keyhole brackets and the hung screwdrivers, files and pliers (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic folding step ladder',
    desc: (v) => `${v.ft} ft folding step ladder: two flat-step front rails with ${v.ft} treads and non-slip feet, a braced rear frame, a top cap with a pail tray and a tool slot and two spreader arms with locking hinges.`,
    vs: SL.map(([l, p]) => [l, U(p.ft * 40 + 300 + 100), U(p.ft * 110 + 200), U(p.ft * 305 + 10), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, W = a.W, ft = v.ft; a.outline();
      const yf = YF + 30, yr = YB - 30, zt = Z1 - 40, yt = YF + 30 + ft * 18 + 60, xs = [X0 + 20, X1 - 20];
      for (const x of xs) { a.tube([[x, yf, Z0 + 8], [x, yt, zt]], [20, 20], 4); a.tube([[x, yr, Z0 + 8], [x, yt + 60, zt]], [16, 16], 4); a.box(x - 20, yf - 15, Z0, x + 20, yf + 15, Z0 + 10); a.box(x - 16, yr - 14, Z0, x + 16, yr + 14, Z0 + 10); }
      for (let i = 1; i <= ft; i++) { const t = (i - 0.5) / (ft + 0.4), z = Z0 + 8 + (zt - 40 - Z0 - 8) * t, y = yf + (yt - yf) * t; a.box(X0 + 20, y - 45, z - 10, X1 - 20, y + 45, z + 10); a.box(X0 + 20, y - 46, z + 9, X1 - 20, y - 40, z + 12); }
      for (const z of [0.3, 0.7]) { const zz = Z0 + (zt - Z0) * z, ya = yr - (yr - yt - 60) * z, yb = yf + (yt - yf) * z; a.box(X0 + 20, ya - 8, zz - 8, X1 - 20, ya + 8, zz + 8); }
      for (const x of xs) a.tube([[x + (x < cx ? 12 : -12), yt + 20 - 30 + 0, zt - (zt - Z0) * 0.35], [x + (x < cx ? 12 : -12), yr - 70, Z0 + (zt - Z0) * 0.42]], [6, 6], 6);
      a.box(X0 + 5, yt - 60, zt, X1 - 5, yt + 80, zt + 18); a.box(X0 + 5, yt + 40, zt + 18, X1 - 5, yt + 80, zt + 32); a.box(cx - 90, yt - 40, zt + 18, cx + 90, yt + 30, zt + 24); a.box(cx - 80, yt - 28, zt + 24, cx + 80, yt - 22, zt + 30);
      a.line(X0 + 20, yf, X0 + 20, yr, 'EQUIP-DETAIL'); a.line(X1 - 20, yf, X1 - 20, yr, 'EQUIP-DETAIL'); a.rect(X0 + 5, yt - 60, X1 - 5, yt + 80, 'EQUIP-DETAIL'); a.log('Added the front rails with treads and feet, braced rear frame, spreader arms and the top cap with pail tray (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic two-section extension ladder',
    desc: (v) => `${v.ft} ft two-section extension ladder standing upright: a base section and a fly section on guides with round rungs every 12 in, rung locks, rubber feet with swivel shoes, a halyard rope with a pulley and top hooks.`,
    vs: XL.map(([l, p]) => [l, 20, 7, U(p.ft * 305 * 0.93), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, ft = v.ft, H = a.H, yb = YF + 40, yf = YF + 120; a.outline();
      const hb = H * 0.56, z0f = Z0 + H * 0.44;
      for (const s of [-1, 1]) { const xb = cx + s * 215, xf = cx + s * 175; a.box(xb - 20, yb - 16, Z0 + 10, xb + 20, yb + 16, Z0 + hb); a.box(xb - 20, yb - 18, Z0 + 10, xb + 20, yb - 12, Z0 + hb); a.box(xf - 18, yf - 14, z0f, xf + 18, yf + 14, Z1 - 20); a.box(xb - 24, yb - 24, Z0, xb + 24, yb + 24, Z0 + 12); a.box(xb - 22, yb - 34, Z0, xb + 22, yb - 20, Z0 + 4);
        a.box(xb - 20, yb + 10, Z0 + hb * 0.55, xb + 20, yf + 14, Z0 + hb * 0.55 + 30); a.box(xf - 20, yf - 24, Z1 - 120, xf + 20, yf - 14, Z1 - 40); }
      const nb = m.floor(hb / 305), nf = m.floor((Z1 - 20 - z0f) / 305);
      for (let i = 0; i < nb; i++) a.xcyl(cx - 215, cx + 215, yb, Z0 + 150 + i * 305, 13, 8);
      for (let i = 0; i < nf; i++) a.xcyl(cx - 175, cx + 175, yf, z0f + 80 + i * 305, 13, 8);
      for (const s of [-1, 1]) { a.box(cx + s * 175 - 8, yb + 16, Z0 + hb - 120, cx + s * 175 + 8, yf - 14, Z0 + hb - 70); a.box(cx + s * 215 - 14, yb + 12, Z0 + hb - 22, cx + s * 215 + 14, yf, Z0 + hb - 8); }
      a.cyl(cx + 215, yb - 22, Z0 + hb - 80, Z0 + hb - 62, 20, 12); a.tube([[cx + 215, yb - 30, Z0 + hb - 70], [cx + 215, yb - 40, Z0 + 260], [cx + 195, yb - 42, Z0 + 250]], [3, 3, 3], 6);
      a.tube([[cx - 175, yf - 30, Z1 - 100], [cx - 175, yf - 60, Z1 - 20], [cx - 100, yf - 60, Z1 - 20]], [6, 6, 6], 8); a.tube([[cx + 175, yf - 30, Z1 - 100], [cx + 175, yf - 60, Z1 - 20], [cx + 100, yf - 60, Z1 - 20]], [6, 6, 6], 8);
      a.rect(cx - 240, yb - 34, cx + 240, yf + 14, 'EQUIP-DETAIL'); a.line(cx - 215, yb, cx - 215, yf, 'EQUIP-DETAIL'); a.line(cx + 215, yb, cx + 215, yf, 'EQUIP-DETAIL'); a.log('Added the base and fly sections with rungs, guides, rung locks, shoes, halyard with pulley and the top hooks (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic cord reel stand',
    desc: (v) => `Wall-free portable cord reel for ${v.n === 1 ? 'one' : v.n} outlet${v.n > 1 ? 's' : ''}, ${v.name}: a tube frame with a carry handle and feet, a flanged drum wound with cable, a hand crank and a face plate with ${v.n} grounded outlets, a plug lead and a thermal reset button.`,
    vs: CR.map(([l, p]) => [l, U(p.r * 2 + 60), U(p.r * 0.9 + 80), U(p.r * 2 + 150), 0, { ...p, name: l }]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, r = v.r, zc = Z0 + 50 + r, fw = v.r * 0.5; a.outline();
      for (const s of [-1, 1]) { const y = cy + s * fw / 2 * 1.3; a.tube([[cx - r - 10, y, Z0 + 14], [cx - r - 10, y, Z1 - 30], [cx + r + 10, y, Z1 - 30], [cx + r + 10, y, Z0 + 14]], [8, 8, 8, 8], 8); a.box(cx - r - 40, y - 16, Z0, cx - r + 20, y + 16, Z0 + 14); a.box(cx + r - 20, y - 16, Z0, cx + r + 40, y + 16, Z0 + 14); }
      a.tube([[cx - r - 10, cy - fw * 0.65, Z1 - 30], [cx - r * 0.4, cy, Z1 - 10], [cx + r * 0.4, cy, Z1 - 10], [cx + r + 10, cy + fw * 0.65, Z1 - 30]], [10, 10, 10, 10], 8);
      a.ycyl(cy - fw / 2 - 4, cy + fw / 2 + 4, cx, zc, 20, 14); a.ycyl(cy - fw / 2, cy - fw / 2 + 5, cx, zc, r, 30); a.ycyl(cy + fw / 2 - 5, cy + fw / 2, cx, zc, r, 30); a.ycyl(cy - fw / 2 + 5, cy + fw / 2 - 5, cx, zc, r * 0.82, 28);
      for (let i = 0; i < 7; i++) a.ycyl(cy - fw / 2 + 8 + i * (fw - 16) / 7, cy - fw / 2 + 8 + (i + 0.8) * (fw - 16) / 7, cx, zc, r * 0.9, 24);
      a.ycyl(cy - fw / 2 - 20, cy - fw / 2 - 4, cx, zc, 13, 10); a.tube([[cx, cy - fw / 2 - 20, zc], [cx + 60, cy - fw / 2 - 30, zc + 20]], [5, 5], 6); a.ell(cx + 66, cy - fw / 2 - 32, zc + 22, 12, 12, 10, 8, 5);
      a.box(cx - 70, cy + fw / 2, zc - 60, cx + 70, cy + fw / 2 + 24, zc + 60); for (let i = 0; i < v.n; i++) { const xx = cx - 50 + (v.n > 1 ? i * 100 / (v.n - 1) : 50); a.box(xx - 10, cy + fw / 2 + 24, zc - 20, xx + 10, cy + fw / 2 + 28, zc + 20); }
      a.ell(cx, cy + fw / 2 + 26, zc + 45, 7, 3, 7, 8, 4); a.tube([[cx - 60, cy + fw / 2 + 12, zc - 60], [cx - 90, cy + fw / 2 + 12, Z0 + 30], [cx - 120, cy + fw / 2 + 30, Z0 + 10]], [4, 4, 4], 6); a.box(cx - 135, cy + fw / 2 + 24, Z0, cx - 105, cy + fw / 2 + 38, Z0 + 28);
      a.circ(cx, cy, 1, 'EQUIP-DETAIL'); a.rect(cx - r - 10, cy - fw / 2, cx + r + 10, cy + fw / 2 + 28, 'EQUIP-DETAIL'); a.log('Added the tube frame with handle and feet, flanged drum with wound cable, crank, face plate with outlets and the plug lead (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic louvre panel with hanging bins',
    desc: (v) => `Wall louvre panel ${m.round(v.W / IN)} in wide: a steel back sheet with horizontal louvre slots and a top rail, hung with ${v.cols * v.rows} open-front plastic bins with a deep scoop front and a label holder.`,
    vs: LB.map(([l, p]) => [l, U(p.W), 10, U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, W = a.W; a.outline(); a.box(X0, YB - 18, Z0, X1, YB, Z1); a.box(X0, YB - 38, Z1 - 30, X1, YB - 18, Z1);
      const rh = (a.H - 80) / v.rows;
      for (let r = 0; r < v.rows; r++) { const z0 = Z0 + 30 + r * rh; for (let l = 0; l < 4; l++) a.box(X0 + 14, YB - 28, z0 + rh * 0.55 + l * 14, X1 - 14, YB - 18, z0 + rh * 0.55 + l * 14 + 7);
        for (let c = 0; c < v.cols; c++) { const bw = (W - 40) / v.cols - 10, x0 = X0 + 25 + c * (bw + 10), zb = z0 + 6, bh = rh - 26, yb = YB - 28, yf = YB - 28 - m.min(150, 90 + rh * 0.25);
          a.box(x0, yb - 3, zb, x0 + bw, yb, zb + bh); a.box(x0, yf, zb, x0 + 3, yb, zb + bh); a.box(x0 + bw - 3, yf, zb, x0 + bw, yb, zb + bh); a.box(x0, yf, zb, x0 + bw, yb, zb + 3); a.prism([[x0, yf], [x0 + bw, yf], [x0 + bw, yf + 4], [x0, yf + 4]], zb, zb + bh * 0.42); a.box(x0 + bw * 0.25, yf - 2, zb + bh * 0.12, x0 + bw * 0.75, yf, zb + bh * 0.3); a.rect(x0, yf, x0 + bw, yb, 'EQUIP-DETAIL'); } }
      a.log('Added the louvre back sheet with slots and top rail and ' + v.cols * v.rows + ' hung open-front bins with label holders (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic mobile workbench with drawer base',
    desc: (v) => `${m.round(v.W / IN)} in mobile workbench: a laminated wood top with a front lip, a steel frame on four locking castors, ${v.drawers} drawers with bar pulls in a side cabinet, a lower shelf${v.peg ? ' and a perforated pegboard back with a power strip' : ' and a rear stop rail'}.`,
    vs: MW.map(([l, p]) => [l, U(p.W), U(p.D), U(p.peg ? 1880 : 920), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, W = a.W, zt = Z0 + 900; a.outline();
      a.box(X0, YF, zt - 38, X1, YB, zt); a.box(X0, YF, zt, X1, YF + 14, zt + 20); a.rect(X0, YF, X1, YB);
      for (const [x, y] of [[X0 + 40, YF + 40], [X1 - 40, YF + 40], [X0 + 40, YB - 40], [X1 - 40, YB - 40]]) { a.box(x - 22, y - 22, Z0 + 90, x + 22, y + 22, zt - 38); a.box(x - 30, y - 30, Z0 + 90, x + 30, y + 30, Z0 + 100); a.xcyl(x - 14, x + 14, y, Z0 + 38, 38, 14); a.box(x - 18, y - 4, Z0 + 38, x - 14, y + 4, Z0 + 90); a.box(x + 14, y - 4, Z0 + 38, x + 18, y + 4, Z0 + 90); }
      a.box(X0 + 40, YF + 40, Z0 + 170, X1 - 40, YB - 40, Z0 + 186); a.box(X0 + 22, YF + 20, zt - 100, X1 - 22, YF + 40, zt - 38); a.box(X0 + 22, YB - 40, zt - 100, X1 - 22, YB - 20, zt - 38);
      subCab(a, X0 + 60, 380, Z0 + 186, zt - 38 - Z0 - 186, { drawers: v.drawers, drawerH: (zt - 38 - Z0 - 186 - 40) / v.drawers, pull: 'bar' }, YF + 30);
      if (v.peg) { a.box(X0 + 20, YB - 14, zt, X1 - 20, YB - 8, Z1 - 40); for (let i = 0; i < 26; i++) for (let j = 0; j < 9; j++) a.box(X0 + 50 + i * ((W - 100) / 26), YB - 17, zt + 80 + j * 110, X0 + 56 + i * ((W - 100) / 26), YB - 14, zt + 86 + j * 110); a.box(X0 + 20, YB - 40, zt + 20, X1 - 20, YB - 14, zt + 100); } else a.box(X0 + 20, YB - 24, zt, X1 - 20, YB - 8, zt + 60);
      a.log('Added the laminated top with lip, steel frame on locking castors, lower shelf, ' + v.drawers + '-drawer cabinet' + (v.peg ? ' and the pegboard with power strip' : ' and rear stop rail') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic wire shelving unit',
    desc: (v) => `Wire shelving unit, ${m.round(v.W / IN)} x ${m.round(v.D / IN)} in with ${v.n} shelves: four round posts with notched grooves, ${v.n} welded wire decks with a raised edge held on split sleeves, adjustable feet and a storage tote on each shelf.`,
    vs: WSH.map(([l, p]) => [l, U(p.W), U(p.D), U(p.H), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, W = a.W, D = a.D; a.outline();
      const px = [X0 + 24, X1 - 24], py = [YF + 24, YB - 24]; for (const x of px) for (const y of py) { a.cyl(x, y, Z0 + 20, Z1, 12, 10); a.cyl(x, y, Z0, Z0 + 20, 16, 10); for (let z = Z0 + 60; z < Z1 - 20; z += 25) a.cyl(x, y, z, z + 3, 13, 10); }
      for (let s = 0; s < v.n; s++) { const z = Z0 + 120 + s * (Z1 - Z0 - 240) / (v.n - 1);
        a.box(X0 + 8, YF + 8, z, X1 - 8, YF + 14, z + 22); a.box(X0 + 8, YB - 14, z, X1 - 8, YB - 8, z + 22); a.box(X0 + 8, YF + 8, z, X0 + 14, YB - 8, z + 22); a.box(X1 - 14, YF + 8, z, X1 - 8, YB - 8, z + 22);
        for (let y = YF + 40; y < YB - 30; y += 36) a.box(X0 + 14, y, z + 4, X1 - 14, y + 3, z + 8); for (let x = X0 + 50; x < X1 - 30; x += 90) a.box(x, YF + 14, z, x + 4, YB - 14, z + 4);
        for (const x of px) for (const y of py) a.cyl(x, y, z - 6, z + 16, 17, 10);
        if (s < v.n - 1) { const th = m.min(210, (Z1 - Z0 - 240) / (v.n - 1) - 60); a.box(X0 + 70, YF + 60, z + 8, X0 + W * 0.42, YB - 60, z + 8 + th); a.box(X0 + 76, YF + 66, z + 8 + th, X0 + W * 0.42 - 6, YB - 66, z + 12 + th); a.box(X0 + W * 0.5, YF + 70, z + 8, X1 - 80, YB - 70, z + 8 + th * 0.55); }
      }
      for (const x of px) for (const y of py) a.circ(x, y, 12, 'EQUIP-DETAIL'); a.rect(X0 + 8, YF + 8, X1 - 8, YB - 8, 'EQUIP-DETAIL'); a.log('Added the grooved posts with adjustable feet, ' + v.n + ' wire decks with raised edge and split sleeves and a tote on each shelf (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic hose reel cart',
    desc: (v) => `Hose reel cart for ${v.name}: a tubular frame on two wheels with a tilt handle, a flanged drum wound with hose, a side hand crank, ${v.guide ? 'a level-wind guide arm, ' : ''}a connector with a hose guide and a kickstand foot.`,
    vs: HR.map(([l, p]) => [l, U(p.r * 2 + 220), U(p.w + 120), U(p.r * 2 + 260), 0, { ...p, name: l }]),
    build: (a, v) => {
      const { Z0, Z1, YF, X0, X1, cx } = a, cy = YF / 2, r = v.r, wr = v.big ? 150 : 110, zc = Z0 + wr + r * 0.2 + 30, fw = v.w; a.outline();
      for (const s of [-1, 1]) { a.ycyl(cy + s * (fw / 2 + 24), cy + s * (fw / 2 + 44), X1 - wr - 20, Z0 + wr, wr, 22); a.ycyl(cy + s * (fw / 2 + 20), cy + s * (fw / 2 + 50), X1 - wr - 20, Z0 + wr, wr * 0.35, 12); a.tube([[X1 - wr - 20, cy + s * (fw / 2 + 24), Z0 + wr], [cx - r * 0.3, cy + s * (fw / 2 + 4), zc], [cx - r * 0.9, cy + s * (fw / 2 + 4), Z0 + 18]], [8, 8, 8], 8); a.box(cx - r - 10, cy + s * (fw / 2 + 4) - 16, Z0, cx - r + 40, cy + s * (fw / 2 + 4) + 16, Z0 + 20); }
      a.ycyl(cy - fw / 2 - 28, cy + fw / 2 + 28, X1 - wr - 20, Z0 + wr, 8, 8);
      a.tube([[cx - r * 0.3, cy - fw / 2 - 4, zc], [X0 + 30, cy - fw / 2 - 4, zc + r * 0.9], [X0 + 30, cy + fw / 2 + 4, zc + r * 0.9], [cx - r * 0.3, cy + fw / 2 + 4, zc]], [9, 9, 9, 9], 8); grip(a, [X0 + 30, cy - fw * 0.3, zc + r * 0.9], [X0 + 30, cy + fw * 0.3, zc + r * 0.9], 13);
      const dx = cx + r * 0.15; a.ycyl(cy - fw / 2, cy - fw / 2 + 6, dx, zc + r * 0.6, r * 0.95, 30); a.ycyl(cy + fw / 2 - 6, cy + fw / 2, dx, zc + r * 0.6, r * 0.95, 30); a.ycyl(cy - fw / 2 + 6, cy + fw / 2 - 6, dx, zc + r * 0.6, r * 0.45, 24); a.ycyl(cy - fw / 2 + 8, cy + fw / 2 - 8, dx, zc + r * 0.6, r * 0.8, 30);
      for (let i = 0; i < 6; i++) a.ycyl(cy - fw / 2 + 10 + i * (fw - 20) / 6, cy - fw / 2 + 10 + (i + 0.8) * (fw - 20) / 6, dx, zc + r * 0.6, r * 0.84, 26);
      a.ycyl(cy + fw / 2, cy + fw / 2 + 26, dx, zc + r * 0.6, 14, 10); a.tube([[dx, cy + fw / 2 + 26, zc + r * 0.6], [dx + r * 0.3, cy + fw / 2 + 36, zc + r * 0.6 + 10]], [5, 5], 6); a.ell(dx + r * 0.3 + 4, cy + fw / 2 + 38, zc + r * 0.6 + 10, 11, 11, 11, 8, 5);
      a.tube([[dx - r * 0.2, cy - fw / 2, zc + r * 0.6 - 10], [dx - r * 0.2, cy - fw / 2 - 30, zc + r * 0.6 - r * 0.7]], [4, 4], 6); a.box(dx - r * 0.2 - 12, cy - fw / 2 - 40, zc + r * 0.6 - r * 0.7 - 10, dx - r * 0.2 + 12, cy - fw / 2 - 28, zc + r * 0.6 - r * 0.7 + 6);
      if (v.guide) { a.box(dx + r * 0.6, cy - fw / 2 + 4, zc + r * 0.55, dx + r * 0.7, cy + fw / 2 - 4, zc + r * 0.6 + 8); }
      a.rect(cx - r - 10, cy - fw / 2 - 4, X1 - wr * 0.2, cy + fw / 2 + 4, 'EQUIP-DETAIL'); a.circ(X1 - wr - 20, cy + fw / 2 + 34, wr * 0.5, 'EQUIP-DETAIL'); a.log('Added the tubular frame with tilt handle and kickstand, wheels, flanged drum wound with hose, crank and the hose connector and guide (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic shop stool on casters',
    desc: (v) => `Rolling shop stool with a ${m.round(v.sh / IN)} in seat height: a five-point steel star base on casters, a gas lift column with a bellows cover, a round padded seat${v.back ? ' with a curved backrest on a spine' : ''}${v.ring ? ' and a welded foot ring' : ''}.`,
    vs: SS.map(([l, p]) => [l, 21, 21, U(p.sh + (p.back ? 260 : 40)), 0, p]),
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, sh = v.sh, R = 245; a.outline();
      for (let i = 0; i < 5; i++) { const t = i * 2 * PI / 5, ex = cx + m.cos(t) * R, ey = cy + m.sin(t) * R; a.tube([[cx, cy, Z0 + 80], [ex, ey, Z0 + 62]], [20, 12], 6); a.cyl(ex, ey, Z0 + 44, Z0 + 66, 8, 8); a.cyl(ex, ey, Z0 + 20, Z0 + 44, 3.5, 6); a.cyl(ex, ey, Z0, Z0 + 20, 17, 12); a.line(cx, cy, ex, ey, 'EQUIP-DETAIL'); }
      a.cyl(cx, cy, Z0 + 70, Z0 + 110, 40, 14); a.cyl(cx, cy, Z0 + 110, sh - 60, 28, 14); for (let z = Z0 + 120; z < sh - 90; z += 16) a.cyl(cx, cy, z, z + 8, 32, 14); a.cyl(cx, cy, sh - 60, sh - 40, 34, 14);
      a.cyl(cx, cy, sh - 40, sh - 24, 160, 28); a.cone(cx, cy, sh - 24, sh + 18, 165, 150, 28); a.cyl(cx, cy, sh + 18, sh + 24, 138, 28);
      if (v.ring) { ring(a, 'xy', cx, cy, Z0 + sh * 0.35, 195, 8, 28, 6); for (let i = 0; i < 3; i++) { const t = i * 2 * PI / 3 + 0.5; a.tube([[cx, cy, Z0 + sh * 0.35], [cx + m.cos(t) * 195, cy + m.sin(t) * 195, Z0 + sh * 0.35]], [6, 6], 6); } }
      if (v.back) { a.tube([[cx, cy + 140, sh + 10], [cx, cy + 200, sh + 90], [cx, cy + 200, sh + 150]], [10, 10, 10], 8); a.prism(Array.from({ length: 9 }, (_, j) => [cx + 150 * m.cos(PI * (0.15 + 0.7 * j / 8) + PI * 0.5 - PI * 0.5 + PI / 1 - PI / 1), cy + 210 + 30 * m.sin(PI * j / 8)]), sh + 120, sh + 235); }
      a.circ(cx, cy, 160); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.log('Added the five-point star base with casters, gas lift column with bellows, padded seat' + (v.back ? ', spine and curved backrest' : '') + (v.ring ? ' and the foot ring' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic wall screwdriver rack',
    desc: (v) => `Wall screwdriver rack with ${v.n} slots in ${v.rows} row${v.rows > 1 ? 's' : ''}: a hardwood back rail, a drilled shelf block with graduated holes and a front lip, holding screwdrivers of varied handle and shaft lengths pointing up.`,
    vs: SR.map(([l, p]) => [l, U(p.n / p.rows * 36 + 70), U(p.rows * 70 + 50), U(385), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, cols = m.ceil(v.n / v.rows), zs = Z0 + 90; a.outline(); a.box(X0, YB - 18, Z0 + 60, X1, YB, Z1); a.box(X0, YB - 18 - v.rows * 70, zs - 28, X1, YB - 18, zs);
      for (let r = 0; r < v.rows; r++) { const y = YB - 18 - 40 - r * 70; a.box(X0, y - 4 - 25, zs, X1, y - 25, zs + 18); }
      for (let i = 0; i < v.n; i++) { const c = i % cols, r = m.floor(i / cols), x = X0 + 40 + (X1 - X0 - 80) * (c + 0.5) / cols, y = YB - 18 - 40 - r * 70, k = i % 5, hl = 90 + k * 8, hr = 11 + (k % 3) * 2, sl = 70 + k * 22;
        a.cyl(x, y, zs - 18, zs + sl, 2 + k % 2, 6); a.cyl(x, y, zs + sl, zs + sl + hl, hr, 10); if (k % 2) a.cyl(x, y, zs + sl + hl * 0.3, zs + sl + hl * 0.9, hr + 1.2, 10); a.circ(x, y, 4, 'EQUIP-DETAIL'); }
      a.rect(X0, YB - 18 - v.rows * 70, X1, YB - 18); a.log('Added the back rail, drilled shelf block with front lip and ' + v.n + ' screwdrivers of varied lengths in their slots (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic wall wrench rack',
    desc: (v) => `Wall wrench rack for ${v.n} open-end wrenches: a steel back rail with a front lip, a row of angled slots, wrenches hung in graduating size with their double jaws up and a size label on each handle.`,
    vs: WR.map(([l, p]) => [l, U(p.n * 32 + 60), 4, U(330), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a; a.outline(); a.box(X0, YB - 14, Z0 + 20, X1, YB, Z1); a.box(X0, YB - 36, Z0 + 20, X1, YB - 14, Z0 + 60); a.box(X0, YB - 40, Z0 + 20, X1, YB - 36, Z0 + 80); a.box(X0, YB - 36, Z1 - 40, X1, YB - 14, Z1);
      for (let i = 0; i < v.n; i++) { const x = X0 + 40 + (X1 - X0 - 80) * (i + 0.5) / v.n, t = i / (v.n - 1 || 1), hw = 11 + t * 8, L = 150 + t * 120, zt = Z0 + 40 + L, hy = YB - 30;
        prismY(a, [[x - hw * 0.55, Z0 + 50], [x + hw * 0.55, Z0 + 50], [x + hw * 0.5, zt - hw], [x - hw * 0.5, zt - hw]], hy - 4, hy + 4);
        prismY(a, [[x - hw * 1.1, zt - hw], [x + hw * 1.1, zt - hw], [x + hw * 1.0, zt + hw * 0.6], [x + hw * 0.4, zt + hw * 0.6], [x + hw * 0.4, zt - hw * 0.1], [x - hw * 0.4, zt - hw * 0.1], [x - hw * 0.4, zt + hw * 0.6], [x - hw * 1.0, zt + hw * 0.6]], hy - 4, hy + 4); a.box(x - 5, hy - 5, Z0 + 90 + t * 20, x + 5, hy - 4, Z0 + 96 + t * 20);
        a.rect(x - hw, hy - 4, x + hw, hy + 4, 'EQUIP-DETAIL'); }
      a.rect(X0, YB - 40, X1, YB); a.log('Added the back rail with front lip, the ' + v.n + ' graduated open-end wrenches with double jaws and size labels (plan and 3D).');
    } }),

  fam({ cat: 'tools/storage', title: 'Generic battery charging wall rack',
    desc: (v) => `Wall rack for cordless tool batteries with ${v.n} docks: a steel back plate with a top rail, ${v.n} charger docks with indicator lights, ${m.ceil(v.n * 0.6)} slide-on battery packs seated in them, a power strip with a switch and a cable management tray.`,
    vs: BR.map(([l, p]) => [l, U(p.cols * 150 + 80), 6, U(Math.ceil(p.n / p.cols) * 190 + 160), 0, p]),
    build: (a, v) => {
      const { Z0, Z1, YF, YB, X0, X1, cx } = a, rows = m.ceil(v.n / v.cols); a.outline(); a.box(X0, YB - 12, Z0, X1, YB, Z1); a.box(X0, YB - 20, Z1 - 30, X1, YB - 12, Z1);
      const cw = (X1 - X0 - 60) / v.cols;
      for (let i = 0; i < v.n; i++) { const c = i % v.cols, r = m.floor(i / v.cols), x = X0 + 30 + c * cw + 10, z = Z1 - 60 - (r + 1) * 190 + 20;
        a.box(x, YB - 60, z, x + cw - 20, YB - 12, z + 70); a.box(x + 6, YB - 64, z + 10, x + cw - 26, YB - 60, z + 62); a.box(x + cw * 0.3, YB - 66, z + 56, x + cw * 0.3 + 12, YB - 62, z + 60); a.ell(x + cw - 40, YB - 63, z + 20, 4, 2, 4, 6, 4);
        if (i % 5 < 3) { a.box(x + 8, YB - 90, z + 70, x + cw - 28, YB - 18, z + 150); a.box(x + 14, YB - 96, z + 74, x + cw - 34, YB - 90, z + 140); a.box(x + cw * 0.2, YB - 62, z + 150, x + cw * 0.6, YB - 40, z + 162); a.line(x + 16, YB - 90, x + cw - 36, YB - 90, 'EQUIP-DETAIL'); }
        a.rect(x, YB - 60, x + cw - 20, YB - 12, 'EQUIP-DETAIL'); }
      a.box(X0 + 20, YB - 40, Z0 + 20, X1 - 20, YB - 12, Z0 + 56); a.ell(X1 - 50, YB - 42, Z0 + 38, 8, 3, 8, 8, 4); a.box(X0 + 30, YB - 50, Z0 + 56, X1 - 30, YB - 20, Z0 + 62);
      a.rect(X0, YB - 20, X1, YB); a.log('Added the back plate with top rail, charger docks with lights, seated battery packs, the power strip with switch and the cable tray (plan and 3D).');
    } }),
];
export default [ ...HAND, ...POWER, ...MACH, ...STORE,];
