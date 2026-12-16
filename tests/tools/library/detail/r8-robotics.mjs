/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, robotics: tool changers, soft grippers, gantry loaders, charging docks, surface vessels, drag chains, linear guides, cylinders, interlock doors, scissor lifts and weld booths. Original geometry; generic scale shapes, not particular robots. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, TAU = Math.PI * 2, m = Math;
const R3 = (n) => m.round(n * 1000) / 1000;
const mi = (mm) => R3(mm / IN);
// ------------------------------------------------------------------ geometry helpers
function prismX(a, poly, x0, x1) {   // poly of [y, z]
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
function prismY(a, poly, y0, y1) {   // poly of [x, z]
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
const ptsC = (cx, cy, r, n, rot = 0) => Array.from({ length: n }, (_, i) => [cx + r * m.cos(rot + (i * TAU) / n), cy + r * m.sin(rot + (i * TAU) / n)]);
/** A ring (annulus) around an axis. ax 'z' (c1,c2 = x,y), 'y' (x,z) or 'x' (y,z); p0..p1 along the axis; ri number or (sliceIndex)=>r; ro number or (angle)=>r. */
function ring(a, ax, c1, c2, p0, p1, ri, ro, n = 24, rot = 0, span = TAU) {
  const rif = typeof ri === 'function' ? ri : () => ri, rof = typeof ro === 'function' ? ro : () => ro;
  for (let i = 0; i < n; i++) {
    const t0 = rot + (i * span) / n, t1 = rot + ((i + 1) * span) / n, r0 = rif(i);
    const P = (t, r) => [c1 + r * m.cos(t), c2 + r * m.sin(t)];
    const poly = r0 > 0.01 ? [P(t0, r0), P(t0, rof(t0, i)), P(t1, rof(t1, i)), P(t1, r0)] : [[c1, c2], P(t0, rof(t0, i)), P(t1, rof(t1, i))];
    if (ax === 'z') a.prism(poly, p0, p1); else if (ax === 'y') prismY(a, poly, p0, p1); else prismX(a, poly, p0, p1);
  }
  return a;
}
const hexRo = (ap) => (t) => { const d = (((t % (TAU / 6)) + TAU / 6) % (TAU / 6)) - TAU / 12; return ap / m.cos(d); };
const sqRo = (h) => (t) => h / m.max(m.abs(m.cos(t)), m.abs(m.sin(t)));
/** a thread drawn as a zigzag of rings between rMin and rMaj */
function thread(a, cx, cy, z0, z1, rMaj, rMin, p, maxN = 14, seg = 12) {
  const n = m.max(1, m.min(maxN, m.floor((z1 - z0) / p))), st = (z1 - z0) / n, pts = [], rd = [];
  for (let i = 0; i <= 2 * n; i++) { pts.push([cx, cy, z0 + (i * st) / 2]); rd.push(i % 2 ? rMaj : rMin); }
  a.tube(pts, rd, seg);
}
/** a rod (bar) between two points in a plane. pl 'z' (xy plane, extruded z0..z1), 'x' (yz plane, extruded between x0..x1), 'y' (xz plane) */
function bar(a, pl, p, q, w, e0, e1, round = true) {
  const dx = q[0] - p[0], dy = q[1] - p[1], L = m.hypot(dx, dy) || 1, nx = (-dy / L) * (w / 2), ny = (dx / L) * (w / 2);
  const poly = [[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]];
  if (pl === 'z') a.prism(poly, e0, e1); else if (pl === 'x') prismX(a, poly, e0, e1); else prismY(a, poly, e0, e1);
  if (round) for (const c of [p, q]) { if (pl === 'z') a.cyl(c[0], c[1], e0, e1, w / 2, 10); else if (pl === 'x') a.xcyl(e0, e1, c[0], c[1], w / 2, 10); else a.ycyl(e0, e1, c[0], c[1], w / 2, 10); }
}
/** a flat plate x0..x1, y0..y1, z0..z1 with round or slotted holes cut through: holes [{x,y,rx,ry}] (rx > ry gives a slot with round ends) */
function plateHoles(a, x0, y0, x1, y1, z0, z1, holes, bands = 4, pl = 'z') {
  const bx = (xa, ya, xb, yb) => (pl === 'z' ? a.box(xa, ya, z0, xb, yb, z1) : a.box(xa, z0, ya, xb, z1, yb));
  const ys = new Set([y0, y1]);
  for (const h of holes) for (let i = 0; i <= bands; i++) ys.add(m.round((h.y - h.ry + (2 * h.ry * i) / bands) * 10) / 10);
  const yl = [...ys].filter((y) => y >= y0 && y <= y1).sort((p, q) => p - q);
  for (let k = 0; k < yl.length - 1; k++) {
    const ya = yl[k], yb = yl[k + 1]; if (yb - ya < 0.3) continue; const ym = (ya + yb) / 2, iv = [];
    for (const h of holes) { const dy = m.abs(ym - h.y); if (dy >= h.ry) continue; const s = m.sqrt(1 - (dy / h.ry) ** 2); iv.push([h.x - (h.rx - h.ry) - h.ry * s, h.x + (h.rx - h.ry) + h.ry * s]); }
    iv.sort((p, q) => p[0] - q[0]);
    let cur = x0;
    for (const [s0, s1] of iv) { if (s0 > cur) bx(cur, ya, m.min(s0, x1), yb); cur = m.max(cur, s1); }
    if (cur < x1) bx(cur, ya, x1, yb);
  }
  if (pl === 'z') for (const h of holes) { if (h.rx > h.ry) { a.line(h.x - (h.rx - h.ry), h.y - h.ry, h.x + (h.rx - h.ry), h.y - h.ry, 'EQUIP-DETAIL'); a.line(h.x - (h.rx - h.ry), h.y + h.ry, h.x + (h.rx - h.ry), h.y + h.ry, 'EQUIP-DETAIL'); a.arc(h.x - (h.rx - h.ry), h.y, h.ry, 90, 270, 'EQUIP-DETAIL'); a.arc(h.x + (h.rx - h.ry), h.y, h.ry, -90, 90, 'EQUIP-DETAIL'); } else a.circ(h.x, h.y, h.ry, 'EQUIP-DETAIL'); }
}
/** gear or sprocket teeth around a z axis */
function teeth(a, cx, cy, z0, z1, N, rb, rt, hb, ht) {
  for (let i = 0; i < N; i++) { const th = (TAU * i) / N + 0.0001; const P = (r, d) => [cx + r * m.cos(th + d), cy + r * m.sin(th + d)]; a.prism([P(rb, -hb), P(rt, -ht), P(rt, ht), P(rb, hb)], z0, z1); }
}
/** spokes from a hub to a rim in the XY plane */
function spokes(a, cx, cy, z0, z1, rIn, rOut, n, w) { for (let i = 0; i < n; i++) { const th = (TAU * i) / n + 0.3; bar(a, 'z', [cx + rIn * m.cos(th), cy + rIn * m.sin(th)], [cx + rOut * m.cos(th), cy + rOut * m.sin(th)], w, z0, z1, false); } }

/** extrude a convex polygon [[u,v],...] through a mapper map(u, v, t) between t0 and t1 */
function extrude(a, map, poly, t0, t1) {
  const n = poly.length, M = (p, t) => map(p[0], p[1], t);
  for (let i = 1; i < n - 1; i++) a.t.push([M(poly[0], t0), M(poly[i + 1], t0), M(poly[i], t0)], [M(poly[0], t1), M(poly[i], t1), M(poly[i + 1], t1)]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([M(p, t0), M(q, t0), M(q, t1)], [M(p, t0), M(q, t1), M(p, t1)]); }
}
/** a T-slot aluminium profile of size S (mm) along axis ax between p0 and p1, centred on (c1, c2). Slot opening s. */
function extrusion(a, ax, c1, c2, p0, p1, S, s) {
  const map = ax === 'y' ? (u, v, t) => [c1 + u, t, c2 + v] : ax === 'x' ? (u, v, t) => [t, c1 + u, c2 + v] : (u, v, t) => [c1 + u, c2 + v, t];
  const h = S / 2, c = S * 0.2, dC = S * 0.3, t = S * 0.1;
  const rot = (u, v, f) => { for (let i = 0; i < f; i++) [u, v] = [-v, u]; return [u, v]; };
  const FP = (poly, f) => poly.map(([u, d]) => rot(u, h - d, f));
  for (let f = 0; f < 4; f++) {
    extrude(a, map, FP([[s / 2, 0], [h, 0], [h, t], [s / 2, t]], f), p0, p1); extrude(a, map, FP([[-h, 0], [-s / 2, 0], [-s / 2, t], [-h, t]], f), p0, p1);
    extrude(a, map, FP([[h - c, t], [h, t], [h, c], [h - c, c]], f), p0, p1);
    const A = [S * 0.34, h - S * 0.34], B = [h - dC, dC], dx = B[0] - A[0], dy = B[1] - A[1], L = m.hypot(dx, dy), nx = (-dy / L) * t * 0.45, ny = (dx / L) * t * 0.45;
    extrude(a, map, FP([[A[0] + nx, A[1] + ny], [B[0] + nx, B[1] + ny], [B[0] - nx, B[1] - ny], [A[0] - nx, A[1] - ny]], f), p0, p1);
  }
  ring(a, ax, c1, c2, p0, p1, S * 0.085, sqRo(h - dC), 16, 0.0);
  const w = S * 0.0; 
}

// ------------------------------------------------------------------ robot helpers
const limb = (a, p, q, r0, r1, seg = 14) => a.tube([p, q], [r0, r1], seg);
/** a rotary joint housing: a cylinder along x (or z) with a cap */
const jointX = (a, x0, x1, y, z, r, seg = 18) => { a.xcyl(x0, x1, y, z, r, seg); a.xcyl(x0 - r * 0.04, x0, y, z, r * 0.8, seg); a.xcyl(x1, x1 + r * 0.04, y, z, r * 0.8, seg); };
/** a 4-bolt flange face disc pointing down at (x, y, z) */
const flangeDown = (a, x, y, z, r) => { a.cyl(x, y, z - r * 0.28, z, r, 20); a.cyl(x, y, z - r * 0.36, z - r * 0.28, r * 0.5, 14); for (let i = 0; i < 4; i++) { const t = (TAU * i) / 4 + 0.78; a.cyl(x + r * 0.72 * m.cos(t), y + r * 0.72 * m.sin(t), z - r * 0.34, z - r * 0.28, r * 0.09, 6); } };
/** a wheel on a lateral axle (x) at (x, y), radius r resting at height zc */
function whl(a, x, y, r, w, zc, spokes = 0) {
  a.xcyl(x - w / 2, x + w / 2, y, zc, r, 20); a.xcyl(x - w / 2 - 2, x + w / 2 + 2, y, zc, r * 0.5, 14); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, zc, r * 0.2, 8);
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
/** a lidar puck: base, spinning head with a window band, top cap */
function puck(a, x, y, z, r, h) { a.cyl(x, y, z, z + h * 0.3, r, 20); a.cyl(x, y, z + h * 0.3, z + h * 0.75, r * 0.88, 20); a.cyl(x, y, z + h * 0.75, z + h, r * 0.8, 20); a.circ(x, y, r, 'EQUIP-DETAIL'); }
const beaconAt = (a, x, y, z, r = 25, h = 55) => { a.cyl(x, y, z, z + h * 0.25, r * 0.7, 10); a.cyl(x, y, z + h * 0.25, z + h * 0.9, r, 14); a.ell(x, y, z + h * 0.9, r, r, r * 0.35, 12, 4); a.circ(x, y, r, 'EQUIP-DETAIL'); };
const estop = (a, x, y, z, r = 14) => { a.cyl(x, y, z, z + 5, r * 1.5, 14); a.cyl(x, y, z + 5, z + 5 + r, r, 14); a.circ(x, y, r, 'EQUIP-DETAIL'); };
const V = (l, W, D, H, p = {}) => [l, mi(W), mi(D), mi(H), 0, p];
const grip = { flange: (a, cx, cy, zt, r) => { a.cyl(cx, cy, zt - r * 0.2, zt, r, 22); a.cyl(cx, cy, zt - r * 0.32, zt - r * 0.2, r * 0.62, 16); for (let i = 0; i < 4; i++) { const t = (TAU * i) / 4 + 0.78; a.cyl(cx + r * 0.78 * m.cos(t), cy + r * 0.78 * m.sin(t), zt - 0.1, zt + 0.5, r * 0.09, 6); } a.circ(cx, cy, r, 'EQUIP-DETAIL'); } };

// ============================================================================================= ARMS
const boltHoles = (a, cx, cy, z0, z1, r, n, hr, rot = 0.78) => { for (let i = 0; i < n; i++) { const t = (TAU * i) / n + rot; a.cyl(cx + r * m.cos(t), cy + r * m.sin(t), z0 - 0.3, z1 + 0.3, hr, 6); } };
const hexP = (cx, cy, r) => ptsC(cx, cy, r, 6, 0.3);

const arms = [
  fam({ cat: 'robotics/arms', title: 'Generic robot tool changer',
    desc: (v) => `Quick tool changer for a robot wrist, ${v.D0} mm across: a tool plate with a bolt circle, a pilot neck, a locking collar with a ring of ball heads, a master plate, a top flange with bolts, a side block with ${v.ports} air ports and an electrical contact module opposite.`,
    vs: [40, 50, 63, 80, 100, 125, 160, 200].map((D0) => V(`${D0} mm master and tool plate`, D0 * 1.5, D0 * 1.5, D0 * 0.95, { D0, ports: D0 < 63 ? 2 : D0 < 100 ? 4 : 6 })),
    build: (a, v) => {
      const D0 = v.D0, r = D0 / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, zA = z0 + H * 0.3, zB = z0 + H * 0.62, zC = z0 + H * 0.88;
      a.cyl(cx, cy, z0, zA, r * 0.95, 32); boltHoles(a, cx, cy, z0 + 1, zA - 1, r * 0.7, 6, r * 0.07, 0.3); a.cyl(cx, cy, z0, z0 + H * 0.02, r * 0.5, 20);
      a.cone(cx, cy, zA, zA + H * 0.05, r * 0.95, r * 0.8, 28); a.cyl(cx, cy, zA + H * 0.05, zB, r, 32);
      for (let i = 0; i < 12; i++) { const t = (TAU * i) / 12; a.ell(cx + r * 0.99 * m.cos(t), cy + r * 0.99 * m.sin(t), (zA + zB) / 2 + H * 0.02, r * 0.07, r * 0.07, r * 0.07, 6, 4); }
      a.cyl(cx, cy, zA + H * 0.05, zA + H * 0.075, r * 1.03, 32); a.cyl(cx, cy, zB - H * 0.025, zB, r * 1.03, 32);
      a.cyl(cx, cy, zB, zC, r * 0.92, 32); a.cyl(cx, cy, zC, z0 + H, r * 0.8, 28); boltHoles(a, cx, cy, zC + 1, z0 + H - 0.5, r * 0.62, 8, r * 0.06, 0.2);
      const zl0 = zB + H * 0.04, zl1 = zC - H * 0.04;
      a.box(cx + r * 0.9, cy - r * 0.34, zl0, cx + r * 1.25, cy + r * 0.34, zl1);
      for (let i = 0; i < v.ports; i++) { const row = i >> 1, col = i % 2, nr = m.ceil(v.ports / 2), zz = zl0 + ((zl1 - zl0) * (row + 0.5)) / nr; a.xcyl(cx + r * 1.25, cx + r * 1.42, cy + (col ? 1 : -1) * r * 0.16, zz, r * 0.055, 8); }
      a.box(cx - r * 1.22, cy - r * 0.36, zl0, cx - r * 0.9, cy + r * 0.36, zl1);
      for (let i = 0; i < 6; i++) a.xcyl(cx - r * 1.3, cx - r * 1.22, cy - r * 0.25 + (i % 3) * r * 0.25, zl0 + (zl1 - zl0) * (i < 3 ? 0.3 : 0.7), r * 0.045, 6);
      a.circ(cx, cy, r); a.circ(cx, cy, r * 0.8, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.62, 'EQUIP-DETAIL'); a.rect(cx + r * 0.9, cy - r * 0.34, cx + r * 1.25, cy + r * 0.34, 'EQUIP-DETAIL'); a.rect(cx - r * 1.22, cy - r * 0.36, cx - r * 0.9, cy + r * 0.36, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the tool plate, the pilot neck, the locking collar with ball heads, the master plate, the top flange, the air port block and the electrical module (plan and 3D).');
    } }),
  fam({ cat: 'robotics/arms', title: 'Generic bellows suction cup',
    desc: (v) => `Bellows suction cup, ${v.d} mm lip with ${v.n === 1 ? 'one and a half' : 'two and a half'} folds: a flared lip with an inner rib ring, ${v.n === 1 ? 'a short' : 'a deep'} pleated bellows, a neck with a hex nut and a threaded fitting with a side vacuum barb.`,
    vs: [[20, 1], [32, 1], [50, 1], [50, 2], [75, 2], [100, 2], [40, 2], [63, 1]].map(([d, n]) => V(`${d} mm, ${n === 1 ? '1.5' : '2.5'} fold`, d * 1.2, d * 1.2, d * (0.8 + 0.4 * n) + 30, { d, n })),
    build: (a, v) => {
      const d = v.d, n = v.n, cx = a.cx, cy = a.cy, z0 = a.Z0, r = d / 2, pitch = d * 0.2;
      a.cone(cx, cy, z0, z0 + d * 0.1, r, r * 0.82, 32); a.cone(cx, cy, z0 + d * 0.1, z0 + d * 0.18, r * 0.82, r * 0.62, 32); ring(a, 'z', cx, cy, z0 + d * 0.06, z0 + d * 0.16, r * 0.3, r * 0.62, 24);
      const pts = [], rd = []; let z = z0 + d * 0.18; const nf = n === 1 ? 3 : 5;
      for (let i = 0; i <= nf * 2; i++) { pts.push([cx, cy, z]); rd.push(i % 2 ? r * 0.5 - i * r * 0.012 : r * 0.7 - i * r * 0.02); z += pitch * 0.5; }
      a.tube(pts, rd, 28); const zt = z;
      a.cone(cx, cy, zt, zt + d * 0.08, r * 0.4, r * 0.2, 20); a.cyl(cx, cy, zt + d * 0.08, zt + d * 0.2, r * 0.2, 16);
      a.prism(hexP(cx, cy, r * 0.3), zt + d * 0.1, zt + d * 0.2); a.cyl(cx, cy, zt + d * 0.2, a.Z1, r * 0.16, 14);
      for (let i = 0; i < 6; i++) a.cyl(cx, cy, zt + d * 0.22 + i * 3, zt + d * 0.22 + i * 3 + 1.2, r * 0.19, 10);
      a.xcyl(cx, cx + r * 0.62, cy, zt + d * 0.15, r * 0.1, 10); a.xcyl(cx + r * 0.5, cx + r * 0.58, cy, zt + d * 0.15, r * 0.13, 10);
      a.circ(cx, cy, r); a.circ(cx, cy, r * 0.62, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.3, 'EQUIP-DETAIL'); a.line(cx, cy, cx + r * 0.62, cy, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the lip with its rib ring, the pleated bellows, the neck with hex nut, the threaded fitting and the vacuum barb (plan and 3D).');
    } }),
  fam({ cat: 'robotics/arms', title: 'Generic overhead gantry loader',
    desc: (v) => `Portal gantry loader, ${v.S} mm between posts: two square posts on base plates with floor skids and diagonal braces, a box cross beam with a rail strip and a cable chain trough, a carriage with a vertical Z-slide and a two-finger gripper, end stops and a control box on a post.`,
    vs: [1500, 2000, 3000, 4000, 5000, 6000].map((S) => V(`${S} mm span`, S + 500, 900, 2400, { S })),
    build: (a, v) => {
      const S = v.S, x0 = a.X0, x1 = a.X1, cy = a.cy, z0 = a.Z0, H = a.H, px = [x0 + 150, x1 - 150], zb = H - 120;
      for (const x of px) {
        a.box(x - 20, a.YF + 20, z0, x + 20, a.YB - 20, z0 + 80); a.box(x - 130, cy - 130, z0 + 80, x + 130, cy + 130, z0 + 95); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(x + sx * 100, cy + sy * 100, z0 + 95, z0 + 105, 12, 8);
        a.box(x - 80, cy - 80, z0 + 95, x + 80, cy + 80, H - 330);
      }
      const dir = [1, -1]; px.forEach((x, i) => bar(a, 'y', [x + dir[i] * 80, z0 + 700], [x + dir[i] * 380, H - 330], 40, cy - 25, cy + 25, false));
      a.box(x0 + 60, cy - 130, H - 330, x1 - 60, cy + 130, zb); a.box(x0 + 60, cy - 135, H - 330, x1 - 60, cy - 130, zb - 140);
      a.box(x0 + 80, cy - 150, zb - 190, x1 - 80, cy - 135, zb - 150); a.box(x0 + 80, cy - 150, zb - 110, x1 - 80, cy - 135, zb - 70);
      a.box(x0 + 100, cy + 20, zb, x1 - 100, cy + 100, zb + 90); a.box(x0 + 100, cy + 20, zb, x1 - 100, cy + 28, zb + 110);
      const xc = a.cx - S * 0.18; a.box(xc - 170, cy - 235, zb - 250, xc + 170, cy - 150, zb - 20); a.box(xc - 150, cy - 150, zb - 230, xc + 150, cy - 135, zb - 40);
      a.box(xc - 55, cy - 330, zb - 240, xc + 55, cy - 235, z0 + 560); a.box(xc - 45, cy - 340, zb - 230, xc + 45, cy - 330, z0 + 600); a.box(xc - 35, cy - 330, z0 + 560, xc + 35, cy - 235, z0 + 590);
      a.box(xc - 130, cy - 360, z0 + 440, xc + 130, cy - 205, z0 + 560); for (const s of [-1, 1]) { a.box(xc + s * 105 - 14, cy - 345, z0 + 250, xc + s * 105 + 14, cy - 220, z0 + 440); a.box(xc + s * 70 - 8, cy - 345, z0 + 250, xc + s * 70 + 8, cy - 220, z0 + 330); }
      for (const [x, s] of [[x0 + 80, 1], [x1 - 80, -1]]) a.box(x, cy - 135, zb - 190, x + s * 40, cy + 135, zb - 70);
      a.box(px[0] + 80, cy - 60, z0 + 900, px[0] + 230, cy + 60, z0 + 1300); a.cyl(px[0] + 160, cy - 60, z0 + 1230, z0 + 1232, 0.01, 3);
      a.rect(px[0] - 130, cy - 130, px[0] + 130, cy + 130); a.rect(px[1] - 130, cy - 130, px[1] + 130, cy + 130); a.rect(x0 + 60, cy - 130, x1 - 60, cy + 130, 'EQUIP-DETAIL'); a.rect(xc - 170, cy - 235, xc + 170, cy - 150, 'EQUIP-DETAIL'); a.rect(xc - 130, cy - 360, xc + 130, cy - 205, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the posts, plates and skids, the braces, the cross beam with rail strip and cable trough, the carriage, the Z-slide, the two-finger gripper, the end stops and the control box (plan and 3D).');
    } }),
  fam({ cat: 'robotics/arms', title: 'Generic soft finger gripper',
    desc: (v) => `Soft finger gripper with ${v.n} ribbed pneumatic fingers, ${v.D0} mm base: a tool flange with a bolt circle, a housing with an air manifold ring and fittings, and ${v.n} pleated fingers curling inward with flat fingertip pads.`,
    vs: [[2, 70], [3, 90], [3, 130], [4, 130], [5, 170]].map(([n, D0]) => V(`${n} fingers, ${D0} mm base`, D0 * 2.2, D0 * 2.2, D0 * 1.9, { n, D0 })),
    build: (a, v) => {
      const { n, D0 } = v, r = D0 / 2, cx = a.cx, cy = a.cy, zt = a.Z1, L = D0 * 1.0;
      grip.flange(a, cx, cy, zt, r * 0.8); a.cyl(cx, cy, zt - D0 * 0.5, zt - r * 0.2, r, 28); ring(a, 'z', cx, cy, zt - D0 * 0.62, zt - D0 * 0.5, r * 0.85, r * 1.12, 28);
      for (let i = 0; i < n; i++) {
        const t = (TAU * i) / n + 1.571, ux = m.cos(t), uy = m.sin(t), pts = [], rd = [];
        for (let k = 0; k <= 10; k++) { const s = k / 10, rad = r * 1.0 + L * 0.16 * m.sin(s * 2.6), z = zt - D0 * 0.62 - s * L * 1.05; pts.push([cx + ux * rad, cy + uy * rad, z]); rd.push(k % 2 ? r * 0.18 : r * 0.23); }
        a.tube(pts, rd, 10); const e = pts[10]; a.box(e[0] - r * 0.2, e[1] - r * 0.2, e[2] - r * 0.1, e[0] + r * 0.2, e[1] + r * 0.2, e[2] + r * 0.02);
        a.cyl(cx + ux * r * 1.0, cy + uy * r * 1.0, zt - D0 * 0.62, zt - D0 * 0.62 + r * 0.25, r * 0.07, 6); a.circ(e[0], e[1], r * 0.2, 'EQUIP-DETAIL');
      }
      a.cyl(cx + r * 0.3, cy + r * 0.9, zt - D0 * 0.35, zt - D0 * 0.3, r * 0.08, 8); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 1.12); a.outline('EQUIP-HIDDEN');
      a.log('Added the tool flange, the housing with its manifold ring and fittings and the pleated fingers with fingertip pads (plan and 3D).');
    } }),
];

const mobile = [
  fam({ cat: 'robotics/mobile', title: 'Generic robot charging dock',
    desc: (v) => `Charging dock for a mobile robot, ${v.Wd} mm wide${v.wall ? ', wall-mounted' : ''}: ${v.wall ? 'a back panel with bracket feet' : 'a floor base with a driving ramp'}, ${v.bays > 1 ? 'two bays each with' : 'a'} pair of spring contact plates, guide funnels, a status light strip, a power supply box and an alignment mark on the floor.`,
    vs: [[400, 1, false, 'floor ramp'], [600, 1, false, 'floor ramp'], [800, 1, false, 'floor ramp with cover'], [1100, 2, false, 'twin-bay floor ramp'], [500, 1, true, 'wall-mounted']].map(([Wd, bays, wall, l]) => V(`${Wd} mm, ${l}`, Wd, wall ? 400 : 650, wall ? 700 : 500, { Wd, bays, wall, cover: l.includes('cover') })),
    build: (a, v) => {
      const { Wd, bays, wall, cover } = v, x0 = a.X0, x1 = a.X1, yF = a.YF, z0 = a.Z0, H = a.H, bw = Wd / bays;
      if (!wall) { prismX(a, [[yF + 20, z0], [a.YB - 70, z0], [a.YB - 70, z0 + 45], [yF + 120, z0 + 12]], x0 + 10, x1 - 10); a.box(x0, a.YB - 70, z0, x1, a.YB, z0 + 45); }
      a.box(x0, a.YB - 60, z0 + (wall ? 150 : 45), x1, a.YB - 15, z0 + H - (cover ? 0 : 60)); a.box(x0 + 10, a.YB - 15, z0 + (wall ? 150 : 45), x1 - 10, a.YB, z0 + H - 80);
      if (wall) for (const sx of [-1, 1]) { a.box(sx * (Wd / 2 - 40) - 20, a.YB - 150, z0 + 160, sx * (Wd / 2 - 40) + 20, a.YB - 60, z0 + 200); a.box(sx * (Wd / 2 - 40) - 20, a.YB - 150, z0 + H - 200, sx * (Wd / 2 - 40) + 20, a.YB - 60, z0 + H - 160); }
      for (let b = 0; b < bays; b++) {
        const bx = x0 + bw * (b + 0.5), zc = z0 + (wall ? 150 + (H - 150) * 0.35 : 45 + 75);
        for (const s of [-1, 1]) { a.box(bx + s * 50 - 22, a.YB - 85, zc - 25, bx + s * 50 + 22, a.YB - 60, zc + 25); a.cyl(bx + s * 50, a.YB - 105, zc - 0, zc + 0.01, 0.01, 3); a.ycyl(a.YB - 105, a.YB - 85, bx + s * 50, zc, 12, 10); }
        if (!wall) for (const s of [-1, 1]) bar(a, 'z', [bx + s * (bw * 0.42), yF + 140], [bx + s * 90, a.YB - 100], 18, z0 + 45, z0 + 90, false);
        else for (const s of [-1, 1]) a.box(bx + s * 90 - 6, a.YB - 150, zc - 60, bx + s * 90 + 6, a.YB - 60, zc + 60);
        a.box(bx - bw * 0.3, a.YB - 62, z0 + H - 60 - 22, bx + bw * 0.3, a.YB - 58, z0 + H - 60 - 8);
        if (!wall) { a.line(bx, yF + 20, bx, yF + 150, 'EQUIP-DETAIL'); a.rect(bx - 30, a.YB - 85, bx + 30, a.YB - 60, 'EQUIP-DETAIL'); } else a.rect(bx - 30, a.YB - 105, bx + 30, a.YB - 60, 'EQUIP-DETAIL');
      }
      const psx = x1 - Math.min(160, Wd * 0.3); a.box(psx - 70, a.YB - 130, z0 + (wall ? 150 : 45), psx + 70, a.YB - 60, z0 + (wall ? 150 : 45) + 90); for (let i = 0; i < 4; i++) a.box(psx - 50 + i * 28, a.YB - 132, z0 + (wall ? 150 : 45) + 20, psx - 38 + i * 28, a.YB - 130, z0 + (wall ? 150 : 45) + 70);
      a.rect(x0, a.YB - 60, x1, a.YB); if (!wall) a.rect(x0 + 10, yF + 20, x1 - 10, a.YB - 70, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the ' + (wall ? 'back panel with bracket feet' : 'ramp and base') + ', the contact plates, the guide funnels, the status strip and the power supply box (plan and 3D).');
    } }),
  fam({ cat: 'robotics/mobile', title: 'Generic spherical rolling robot',
    desc: (v) => `Spherical rolling robot, ${v.d} mm shell, resting on a charging cradle: a two-part shell with an equator seam band, a camera window ring on the front, a charge contact ring, a short antenna and a three-spoke cradle base with a rubber ring.`,
    vs: [120, 180, 250, 350, 500].map((d) => V(`${d} mm shell`, d * 1.1, d * 1.1, d * 1.2, { d })),
    build: (a, v) => {
      const d = v.d, r = d / 2, cx = a.cx, cy = a.cy, z0 = a.Z0, zc = z0 + r * 0.3 + r * 0.87 + d * 0.0;
      a.cyl(cx, cy, z0, z0 + r * 0.12, r * 0.8, 28); ring(a, 'z', cx, cy, z0 + r * 0.12, z0 + r * 0.3, r * 0.5, r * 0.7, 28); a.cyl(cx, cy, z0 + r * 0.3, z0 + r * 0.32, r * 0.58, 28);
      for (let i = 0; i < 3; i++) { const t = (TAU * i) / 3 + 0.5; bar(a, 'z', [cx, cy], [cx + r * 0.78 * m.cos(t), cy + r * 0.78 * m.sin(t)], r * 0.1, z0 + r * 0.02, z0 + r * 0.12, false); }
      a.ell(cx, cy, zc, r, r, r, 28, 16); ring(a, 'z', cx, cy, zc - r * 0.04, zc + r * 0.04, r * 0.985, r * 1.015, 32);
      a.ycyl(cy - r * 1.02, cy - r * 0.86, cx, zc + r * 0.2, r * 0.2, 18); a.ycyl(cy - r * 1.04, cy - r * 1.0, cx, zc + r * 0.2, r * 0.13, 14); ring(a, 'y', cx, zc + r * 0.2, cy - r * 1.04, cy - r * 0.98, r * 0.2, r * 0.25, 18);
      a.cyl(cx, cy, zc + r * 0.97, zc + r * 1.0 + r * 0.05, r * 0.09, 10); a.tube([[cx + r * 0.1, cy, zc + r * 0.99], [cx + r * 0.22, cy, zc + r * 1.0 + r * 0.14]], [r * 0.012, r * 0.01], 6);
      a.circ(cx, cy, r * 0.8); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.5, 'EQUIP-HIDDEN'); a.circ(cx, cy - r * 0.95, r * 0.2, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the shell with seam band, the camera window ring, the antenna and the cradle with its spokes and rubber ring (plan and 3D).');
    } }),
  fam({ cat: 'robotics/mobile', title: 'Generic follow-me cargo robot',
    desc: (v) => `Follow-me cargo robot for ${v.kg} kg, ${v.L} mm long: a four-wheel chassis, a cargo bin with a hinged lid and a carry handle, a front sensor bar with a lidar puck, a camera mast with a beacon, headlight pods and a rear bumper.`,
    vs: [[25, 600, 450], [50, 750, 520], [80, 900, 600], [120, 1050, 680], [200, 1250, 760], [300, 1450, 860]].map(([kg, L, Wd]) => V(`${kg} kg payload, ${L} mm`, Wd, L, 650 + kg * 1.4, { kg, L, Wd })),
    build: (a, v) => {
      const { L, Wd } = v, x0 = a.X0, x1 = a.X1, y0 = a.YF, y1 = a.YB, z0 = a.Z0, H = a.H, cx = a.cx, wr = L * 0.1, wy = [y0 + L * 0.2, y1 - L * 0.2], tw = Wd * 0.1;
      for (const y of wy) for (const s of [-1, 1]) { a.xcyl(s > 0 ? x1 - tw : x0, s > 0 ? x1 : x0 + tw, y, z0 + wr, wr, 20); a.xcyl(s > 0 ? x1 - tw - 3 : x0 - 0, s > 0 ? x1 - tw : x0 + 3, y, z0 + wr, wr * 0.55, 12); a.rect(s > 0 ? x1 - tw : x0, y - wr, s > 0 ? x1 : x0 + tw, y + wr, 'EQUIP-DETAIL'); }
      const zc0 = z0 + wr * 0.9, zc1 = z0 + wr * 2.3; a.box(x0 + tw, y0 + 10, zc0, x1 - tw, y1 - 10, zc1); a.box(x0 + tw + 20, y0 + 5, zc1, x1 - tw - 20, y0 + 25, zc1 + 40);
      a.box(x0 + tw + 10, y1 - 10, zc0 + 20, x1 - tw - 10, y1 + 0, zc1 - 10); a.box(x0 + tw + 10, y0 + 40, zc1, x1 - tw - 10, y0 + L * 0.2, zc1 + 160);
      a.box(x0 + tw + 15, y0 + L * 0.2 + 20, zc1, x1 - tw - 15, y1 - 30, z0 + H * 0.62); a.box(x0 + tw + 5, y0 + L * 0.2 + 15, z0 + H * 0.62, x1 - tw - 5, y1 - 25, z0 + H * 0.66);
      a.box(x0 + tw + 20, y0 + L * 0.2 + 20, z0 + H * 0.66, x1 - tw - 20, y1 - 30, z0 + H * 0.66 + 14); a.tube([[x0 + tw + 30, y1 - 60, z0 + H * 0.69], [x0 + tw + 30, y1 - 60, z0 + H * 0.74], [x1 - tw - 30, y1 - 60, z0 + H * 0.74], [x1 - tw - 30, y1 - 60, z0 + H * 0.69]], [8, 8, 8, 8], 8);
      a.box(x0 + tw + 20, y0 + L * 0.2 + 18, z0 + H * 0.62 - 20, x0 + tw + 60, y0 + L * 0.2 + 22, z0 + H * 0.62 + 12); a.box(x1 - tw - 60, y0 + L * 0.2 + 18, z0 + H * 0.62 - 20, x1 - tw - 20, y0 + L * 0.2 + 22, z0 + H * 0.62 + 12);
      a.cyl(cx, y0 + L * 0.1, zc1 + 160, zc1 + 560 > a.Z1 - 90 ? a.Z1 - 90 : zc1 + 560, 14, 12); a.box(cx - 70, y0 + L * 0.1 - 30, a.Z1 - 140, cx + 70, y0 + L * 0.1 + 30, a.Z1 - 70); a.ycyl(y0 + L * 0.1 - 50, y0 + L * 0.1 - 30, cx, a.Z1 - 105, 16, 12); beaconAt(a, cx, y0 + L * 0.1, a.Z1 - 70, 18, 70);
      puck(a, cx, y0 + 28 + 0, zc1 + 40, 40, 70 > 0 ? 70 : 70); a.box(x0 + tw + 20, y0 + 5, zc0 + 30, x0 + tw + 90, y0 + 22, zc0 + 70); a.box(x1 - tw - 90, y0 + 5, zc0 + 30, x1 - tw - 20, y0 + 22, zc0 + 70);
      a.rect(x0 + tw, y0, x1 - tw, y1); a.rect(x0 + tw + 15, y0 + L * 0.2 + 20, x1 - tw - 15, y1 - 30, 'EQUIP-DETAIL'); a.circ(cx, y0 + L * 0.1, 40, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the chassis and wheels, the cargo bin with hinged lid and handle, the sensor bar with lidar puck, the camera mast with beacon, the headlight pods and the bumper (plan and 3D).');
    } }),
  fam({ cat: 'robotics/mobile', title: 'Generic catamaran surface vessel',
    desc: (v) => `Unmanned catamaran surface vessel, ${v.L} mm long: two tapered hulls, a flat deck with a deck rail, a sensor mast with antenna and beacon, a solar panel, a sealed instrument box and a stern thruster pod on each hull.`,
    vs: [800, 1200, 1800, 2500, 3500, 4500].map((L) => V(`${L} mm`, L * 0.6, L, L * 0.45, { L })),
    build: (a, v) => {
      const L = v.L, Wd = L * 0.6, x0 = a.X0, x1 = a.X1, y0 = a.YF, y1 = a.YB, z0 = a.Z0, cx = a.cx, rh = L * 0.07, zh = z0 + rh * 1.1, hx = Wd * 0.34;
            for (const s of [-1, 1]) {
        a.ell(cx + s * hx, (y0 + y1) / 2, zh, rh * 0.8, L * 0.49, rh * 0.75, 22, 12); for (const f of [0.28, 0.72]) a.box(cx + s * hx - rh * 0.12, y0 + L * f - 12, zh + rh * 0.5, cx + s * hx + rh * 0.12, y0 + L * f + 12, zh + rh * 1.0);
        a.ycyl(y1 - L * 0.07, y1 - L * 0.01, cx + s * hx, zh - rh * 0.3, rh * 0.22, 12); a.ell(cx + s * hx, y1 - L * 0.01, zh - rh * 0.3, rh * 0.1, rh * 0.06, rh * 0.22, 8, 5);
        a.ellp(cx + s * hx, (y0 + y1) / 2, rh, L * 0.48, 'EQUIP');
      }
      const zd = zh + rh * 0.9; a.box(cx - hx - rh * 0.6, y0 + L * 0.12, zd, cx + hx + rh * 0.6, y1 - L * 0.12, zd + L * 0.015);
      for (const s of [-1, 1]) a.box(cx + s * (hx + rh * 0.6) - 4, y0 + L * 0.12, zd - 0.3 * rh, cx + s * (hx + rh * 0.6) + 4, y1 - L * 0.12, zd);
      a.box(cx - hx * 0.9, y0 + L * 0.3, zd + L * 0.015, cx + hx * 0.9, y0 + L * 0.5, zd + L * 0.07); a.box(cx - hx * 0.9 - 3, y0 + L * 0.3 - 3, zd + L * 0.065, cx + hx * 0.9 + 3, y0 + L * 0.5 + 3, zd + L * 0.07);
      const my = y0 + L * 0.28; a.cyl(cx, my, zd + L * 0.015, a.Z1 - L * 0.05, L * 0.008, 8); beaconAt(a, cx, my, a.Z1 - L * 0.07, L * 0.015, L * 0.05); a.tube([[cx + L * 0.01, my, a.Z1 - L * 0.07], [cx + L * 0.03, my, a.Z1 - L * 0.01]], [L * 0.003, L * 0.003], 6); a.box(cx - L * 0.02, my - L * 0.015, zd + L * 0.06, cx + L * 0.02, my + L * 0.015, zd + L * 0.075);
      a.box(cx - hx * 0.8, y0 + L * 0.58, zd + L * 0.015, cx + hx * 0.8, y1 - L * 0.16, zd + L * 0.022); for (let i = 1; i < 4; i++) a.line(cx - hx * 0.8 + (i * hx * 1.6) / 4, y0 + L * 0.58, cx - hx * 0.8 + (i * hx * 1.6) / 4, y1 - L * 0.16, 'EQUIP-DETAIL');
      a.rect(cx - hx * 0.9, y0 + L * 0.3, cx + hx * 0.9, y0 + L * 0.5, 'EQUIP-DETAIL'); a.rect(cx - hx * 0.8, y0 + L * 0.58, cx + hx * 0.8, y1 - L * 0.16, 'EQUIP-DETAIL'); a.circ(cx, my, L * 0.015, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the two hulls with stern pods, the deck with rails, the instrument box, the sensor mast with antenna and beacon and the solar panel (plan and 3D).');
    } }),
];

const parts = [
  fam({ cat: 'robotics/parts', title: 'Generic cable drag chain',
    desc: (v) => `Cable drag chain run for ${v.Wi} mm inner width and ${v.R} mm bend radius: two side link strings with cross bars, an upper run, a bend, a lower run, a fixed end bracket and a moving end bracket on a base plate.`,
    vs: [[25, 55], [38, 75], [50, 100], [75, 125], [100, 150], [150, 175], [200, 200], [300, 250]].map(([Wi, R]) => V(`${Wi} mm wide, ${R} mm radius`, 7 * R + 140, Wi + 90, 2.6 * R + 40, { Wi, R })),
    build: (a, v) => {
      const { Wi, R } = v, x0 = a.X0, cy = a.cy, z0 = a.Z0, h = R * 0.3, Lr = 5 * R, xs = x0 + 70, xb = xs + Lr, zT = z0 + 12 + 2 * R + h / 2 + 4, zB = zT - 2 * R, zc = (zT + zB) / 2, p = m.max(R * 0.4, 24);
      const path = []; for (let x = xs; x < xb; x += p) path.push([x, zT]); const na = m.max(5, m.round((m.PI * R) / p)); for (let i = 0; i <= na; i++) { const t = m.PI / 2 - (m.PI * i) / na; path.push([xb + R * m.cos(t), zc + R * m.sin(t)]); } for (let x = xb; x > xs; x -= p) path.push([x, zB]); path.push([xs, zB]);
      const sy = Wi / 2 + 6;
      for (let i = 0; i < path.length - 1; i++) { for (const s of [-1, 1]) bar(a, 'y', path[i], path[i + 1], h, cy + s * sy - 4, cy + s * sy + 4, false); if (i % 2 === 0) { const q = [(path[i][0] + path[i + 1][0]) / 2, (path[i][1] + path[i + 1][1]) / 2]; a.box(q[0] - 3, cy - sy + 4, q[1] - h / 2 + 1, q[0] + 3, cy + sy - 4, q[1] - h / 2 + 4); a.box(q[0] - 3, cy - sy + 4, q[1] + h / 2 - 4, q[0] + 3, cy + sy - 4, q[1] + h / 2 - 1); } }
      a.box(x0 + 10, cy - sy - 15, z0, a.X1 - 10, cy + sy + 15, z0 + 12);
      for (const [xx, zz] of [[xs, zT], [xs, zB]]) { a.box(xx - 30, cy - sy - 12, zz - h * 0.7, xx - 6, cy + sy + 12, zz + h * 0.7); a.box(xx - 30, cy - sy - 12, zz - h * 0.7, xx + 6, cy + sy + 12, zz - h * 0.7 + 8); }
      a.box(xs - 35, cy - sy - 12, z0 + 12, xs - 5, cy + sy + 12, zB - h * 0.7); a.box(xs - 35, cy - sy - 12, zB + h * 0.7, xs - 5, cy + sy + 12, zT - h * 0.7);
      a.rect(xs - 35, cy - sy - 12, a.X1 - 10, cy + sy + 12, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.line(xs, cy + s * sy, xb, cy + s * sy, 'EQUIP-DETAIL'); a.ellp(xb, cy, R, sy, 'EQUIP-HIDDEN'); a.outline();
      a.log('Added the side link strings with cross bars along the upper run, the bend and the lower run, the end brackets and the base plate (plan and 3D).');
    } }),
  fam({ cat: 'robotics/parts', title: 'Generic profile rail linear guide',
    desc: (v) => `Profile rail linear guide, size ${v.S}, ${v.len} mm long: a ground steel rail with counterbored cap screws at regular pitch, a carriage block with end caps, wiper seals, grease nipples and four mounting holes.`,
    vs: [[15, 300], [20, 500], [25, 800], [25, 1200], [35, 1500], [45, 2000], [55, 2500], [20, 1000]].map(([S, len]) => V(`size ${S}, ${len} mm rail`, len, ({ 15: 34, 20: 44, 25: 48, 35: 70, 45: 86, 55: 100 })[S], ({ 15: 24, 20: 30, 25: 36, 35: 48, 45: 60, 55: 70 })[S], { S, len })),
    build: (a, v) => {
      const { S, len } = v, cw = a.D, ch = a.H, rw = ({ 15: 15, 20: 20, 25: 23, 35: 34, 45: 45, 55: 53 })[S], rh = ch * 0.62, cl = cw * 1.2, cx = a.cx, cy = a.cy, z0 = a.Z0, x0 = a.X0, x1 = a.X1, pitch = ({ 15: 60, 20: 60, 25: 60, 35: 80, 45: 105, 55: 120 })[S];
      a.box(x0, cy - rw / 2, z0, x1, cy + rw / 2, z0 + rh); const n = m.floor((len - pitch / 2) / pitch);
      for (let i = 0; i < n; i++) { const x = x0 + pitch / 2 + i * pitch; a.cyl(x, cy, z0 + rh - 1, z0 + rh + 1.2, rw * 0.22, 8); a.circ(x, cy, rw * 0.22, 'EQUIP-DETAIL'); }
      a.box(cx - cl / 2 + cl * 0.08, cy - cw / 2, z0 + rh + 2, cx + cl / 2 - cl * 0.08, cy + cw / 2, z0 + ch);
      for (const s of [-1, 1]) a.box(cx - cl / 2 + cl * 0.08, s > 0 ? cy + rw / 2 + 1 : cy - cw / 2, z0 + ch * 0.25, cx + cl / 2 - cl * 0.08, s > 0 ? cy + cw / 2 : cy - rw / 2 - 1, z0 + rh + 2);
      for (const s of [-1, 1]) { a.box(cx + s * (cl / 2 - cl * 0.08), cy - cw * 0.46, z0 + ch * 0.28, cx + s * (cl / 2 - cl * 0.01), cy + cw * 0.46, z0 + ch * 0.96); a.box(cx + s * (cl / 2 - cl * 0.01), cy - cw * 0.44, z0 + ch * 0.3, cx + s * cl / 2, cy + cw * 0.44, z0 + ch * 0.35); a.xcyl(cx + s * cl / 2, cx + s * (cl / 2 + cw * 0.06), cy, z0 + ch * 0.7, cw * 0.035, 8); }
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * cl * 0.28, cy + sy * cw * 0.3, z0 + ch - 0.5, z0 + ch + 0.01, cw * 0.06, 8); a.circ(cx + sx * cl * 0.28, cy + sy * cw * 0.3, cw * 0.06, 'EQUIP-DETAIL'); }
      a.rect(x0, cy - rw / 2, x1, cy + rw / 2); a.rect(cx - cl / 2 - cw * 0.06, cy - cw / 2, cx + cl / 2 + cw * 0.06, cy + cw / 2); a.line(cx - cl / 2 + cl * 0.08, cy - cw / 2, cx - cl / 2 + cl * 0.08, cy + cw / 2, 'EQUIP-DETAIL'); a.line(cx + cl / 2 - cl * 0.08, cy - cw / 2, cx + cl / 2 - cl * 0.08, cy + cw / 2, 'EQUIP-DETAIL');
      a.log('Added the rail with its counterbored screws, the carriage block with end caps, seals and grease nipples and the mounting holes (plan and 3D).');
    } }),
  fam({ cat: 'robotics/parts', title: 'Generic tie-rod pneumatic cylinder',
    desc: (v) => `Double-acting pneumatic cylinder, ${v.B} mm bore and ${v.s} mm stroke: a tube barrel between square end caps, four tie rods with nuts, two air ports with elbow fittings, cushion screws, a piston rod with a thread, jam nut and clevis, and a pair of foot brackets.`,
    vs: [[12, 50], [20, 100], [32, 160], [40, 200], [63, 320], [80, 400], [100, 500], [125, 500]].map(([B, s]) => V(`${B} mm bore, ${s} mm stroke`, s + 4.5 * B, B * 1.6, B * 1.3 + B * 0.55, { B, s })),
    build: (a, v) => {
      const { B, s } = v, cs = B * 1.3, cap = B * 0.45, Lb = s + B * 0.6, cy = a.cy, z0 = a.Z0, zc = z0 + B * 0.18 + cs / 2, xa = a.X0 + B * 0.3, xb = xa + cap, xc = xb + Lb, xd = xc + cap;
      a.box(xa, cy - cs / 2, zc - cs / 2, xb, cy + cs / 2, zc + cs / 2); a.box(xc, cy - cs / 2, zc - cs / 2, xd, cy + cs / 2, zc + cs / 2); a.xcyl(xb, xc, cy, zc, B * 0.58, 24); for (const x of [xb + Lb * 0.0 + 0.5, xc - 4]) a.xcyl(x, x + 3.5, cy, zc, B * 0.62, 24);
      const tr = B * 0.04, to = cs / 2 - B * 0.12; for (const sy of [-1, 1]) for (const sz of [-1, 1]) { a.xcyl(xa - B * 0.12, xd + B * 0.12, cy + sy * to, zc + sz * to, tr, 6); a.xcyl(xa - B * 0.12, xa, cy + sy * to, zc + sz * to, tr * 2.2, 6); a.xcyl(xd, xd + B * 0.12, cy + sy * to, zc + sz * to, tr * 2.2, 6); }
      for (const x of [xa + cap * 0.5, xd - cap * 0.5]) { a.cyl(x, cy, zc + cs / 2, zc + cs / 2 + B * 0.18, B * 0.1, 8); a.cyl(x, cy, zc + cs / 2 + B * 0.18, zc + cs / 2 + B * 0.3, B * 0.16, 6); a.circ(x, cy, B * 0.1, 'EQUIP-DETAIL'); }
      for (const x of [xa + cap * 0.25, xd - cap * 0.25]) a.ycyl(cy - cs / 2 - B * 0.12, cy - cs / 2, x, zc - cs * 0.2, B * 0.055, 6);
      for (const [x1, x2] of [[xa + 0, xb], [xc, xd]]) { a.box(x1, cy - cs / 2 - B * 0.12, z0, x2, cy + cs / 2 + B * 0.12, z0 + B * 0.18); a.box(x1, cy - cs / 2 - B * 0.12, z0, x2, cy - cs / 2 + 2, z0 + B * 0.18 + cs * 0.3); a.box(x1, cy + cs / 2 - 2, z0, x2, cy + cs / 2 + B * 0.12, z0 + B * 0.18 + cs * 0.3); }
      a.xcyl(xd, a.X1 - B * 1.1, cy, zc, B * 0.2, 14); a.xcyl(xd, xd + B * 0.12, cy, zc, B * 0.32, 14); const xj = xd + B * 1.0;
      a.box(xj, cy - B * 0.3, zc - B * 0.28, xj + B * 0.14, cy + B * 0.3, zc + B * 0.28); a.xcyl(xj + B * 0.14, a.X1 - B * 0.05, cy, zc, B * 0.2, 14); a.box(a.X1 - B * 1.2, cy - B * 0.34, zc - B * 0.3, a.X1 - B * 0.05, cy - B * 0.2, zc + B * 0.3); a.box(a.X1 - B * 1.2, cy + B * 0.2, zc - B * 0.3, a.X1 - B * 0.05, cy + B * 0.34, zc + B * 0.3); a.ycyl(cy - B * 0.38, cy + B * 0.38, a.X1 - B * 0.62, zc, B * 0.09, 10);
      a.rect(xa, cy - cs / 2, xd, cy + cs / 2); a.rect(xb, cy - B * 0.58, xc, cy + B * 0.58, 'EQUIP-DETAIL'); a.rect(xd, cy - B * 0.2, a.X1 - B * 0.05, cy + B * 0.2, 'EQUIP-DETAIL'); a.rect(a.X1 - B * 1.2, cy - B * 0.34, a.X1 - B * 0.05, cy + B * 0.34, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the barrel, the square end caps, the tie rods and nuts, the ports with elbows, the cushion screws, the piston rod with clevis and the foot brackets (plan and 3D).');
    } }),
  fam({ cat: 'robotics/parts', title: 'Generic pan-tilt servo bracket',
    desc: (v) => `Pan-tilt servo bracket for ${v.s} mm class servos${v.cam ? ' with a small camera module' : ''}: a base plate with four screw holes, a yaw servo with a horn disc, a U bracket with two side plates, a tilt servo on one side plate with a horn on the other and a ${v.cam ? 'camera body with a lens and ring' : 'platform plate with four holes'}.`,
    vs: [[23, 'micro', false], [40, 'small', false], [40, 'small, with camera', true], [60, 'medium', false], [100, 'large', false]].map(([s, l, cam]) => V(`${l}, ${s} mm servos`, s * 2.4, s * 2.4, s * 3.6, { s, cam })),
    build: (a, v) => {
      const s = v.s, cx = a.cx, cy = a.cy, z0 = a.Z0;
      a.box(cx - 1.1 * s, cy - 1.1 * s, z0, cx + 1.1 * s, cy + 1.1 * s, z0 + 0.08 * s); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * 0.9 * s, cy + sy * 0.9 * s, z0 + 0.08 * s, z0 + 0.11 * s, 0.07 * s, 8); a.circ(cx + sx * 0.9 * s, cy + sy * 0.9 * s, 0.07 * s, 'EQUIP-DETAIL'); }
      a.box(cx - 0.5 * s, cy - 0.25 * s, z0 + 0.08 * s, cx + 0.5 * s, cy + 0.25 * s, z0 + 0.9 * s); a.box(cx - 0.66 * s, cy - 0.25 * s, z0 + 0.5 * s, cx + 0.66 * s, cy + 0.25 * s, z0 + 0.56 * s);
      a.cyl(cx, cy, z0 + 0.9 * s, z0 + 1.0 * s, 0.14 * s, 14); a.cyl(cx, cy, z0 + 1.0 * s, z0 + 1.07 * s, 0.22 * s, 18);
      const zb = z0 + 1.07 * s; a.box(cx - 0.6 * s, cy - 0.38 * s, zb, cx + 0.6 * s, cy + 0.38 * s, zb + 0.07 * s);
      for (const sx of [-1, 1]) a.box(cx + sx * 0.6 * s - (sx > 0 ? 0.07 * s : 0), cy - 0.38 * s, zb, cx + sx * 0.6 * s + (sx > 0 ? 0 : 0.07 * s), cy + 0.38 * s, zb + 1.5 * s);
      const zt = zb + 1.0 * s; a.box(cx + 0.67 * s, cy - 0.45 * s, zt - 0.22 * s, cx + 1.15 * s, cy + 0.45 * s, zt + 0.22 * s); a.xcyl(cx + 0.6 * s, cx + 0.67 * s, cy, zt, 0.12 * s, 12); a.xcyl(cx - 0.62 * s - 0.1 * s, cx - 0.6 * s, cy, zt, 0.2 * s, 14); a.xcyl(cx - 0.6 * s - 0.0, cx - 0.52 * s, cy, zt, 0.08 * s, 10);
      if (v.cam) { a.box(cx - 0.5 * s, cy - 0.2 * s, zt - 0.3 * s, cx + 0.5 * s, cy + 0.2 * s, zt + 0.3 * s); a.ycyl(cy - 0.42 * s, cy - 0.2 * s, cx, zt, 0.2 * s, 18); ring(a, 'y', cx, zt, cy - 0.44 * s, cy - 0.42 * s, 0.14 * s, 0.24 * s, 18); a.circ(cx, cy, 0.2 * s, 'EQUIP-DETAIL'); }
      else { a.box(cx - 0.5 * s, cy - 0.3 * s, zt - 0.05 * s, cx + 0.5 * s, cy + 0.3 * s, zt + 0.0 * s); a.box(cx - 0.5 * s, cy - 0.3 * s, zt - 0.05 * s, cx + 0.5 * s, cy + 0.3 * s, zt + 0.02 * s); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(cx + sx * 0.35 * s, cy + sy * 0.2 * s, zt + 0.02 * s, zt + 0.06 * s, 0.04 * s, 6); }
      a.rect(cx - 1.1 * s, cy - 1.1 * s, cx + 1.1 * s, cy + 1.1 * s); a.rect(cx - 0.5 * s, cy - 0.25 * s, cx + 0.5 * s, cy + 0.25 * s, 'EQUIP-DETAIL'); a.rect(cx + 0.67 * s, cy - 0.45 * s, cx + 1.15 * s, cy + 0.45 * s, 'EQUIP-DETAIL'); a.circ(cx, cy, 0.22 * s, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the base plate, the yaw servo with horn, the U bracket, the tilt servo with its horn and the ' + (v.cam ? 'camera module' : 'platform plate') + ' (plan and 3D).');
    } }),
];

const cells = [
  fam({ cat: 'robotics/cells', title: 'Generic cell interlock door',
    desc: (v) => `${v.slide ? 'Sliding' : 'Hinged'} interlock door for a robot cell fence, ${v.Wd} mm clear width and 2000 mm high: two posts on base plates, a top rail, a framed mesh leaf, a pull handle, ${v.slide ? 'a top track with two rollers and a floor guide' : 'three hinges and a door swing arc'}, and a coded safety switch on the post with its actuator on the door.`,
    vs: [[800, false], [1000, false], [1200, false], [1500, true], [2000, true], [2500, true]].map(([Wd, slide]) => V(`${slide ? 'sliding' : 'hinged'}, ${Wd} mm wide`, Wd + 200 + (slide ? Wd * 0.55 : 0), slide ? 200 : Wd + 60, 2000, { Wd, slide })),
    build: (a, v) => {
      const { Wd, slide } = v, x0 = a.X0, z0 = a.Z0, H = a.H, yd = slide ? a.cy : a.YB - 40, xl = x0 + 100, xr = xl + Wd, hp = 50;
      for (const x of [xl - 50, xr + 50]) { a.box(x - 75, yd - 75, z0, x + 75, yd + 75, z0 + 10); a.box(x - hp / 2, yd - hp / 2, z0 + 10, x + hp / 2, yd + hp / 2, H - 100); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(x + sx * 55, yd + sy * 55, z0 + 10, z0 + 18, 7, 6); }
      a.box(xl - 100, yd - 30, H - 100, xr + 100, yd + 30, H - 40);
      const lw = slide ? Wd * 0.62 : Wd - 12, lx = slide ? xl + 6 + Wd * 0.55 : xl + 6, lz0 = z0 + 100, lz1 = H - 140, t = 36; a.frame(lx, lz0, lx + lw, lz1, yd - 15, yd + 15, t);
      const nv = m.max(4, m.round(lw / 60)), nh = m.round((lz1 - lz0) / 60); for (let i = 1; i < nv; i++) a.box(lx + (lw * i) / nv - 1.5, yd - 3, lz0 + t, lx + (lw * i) / nv + 1.5, yd + 3, lz1 - t); for (let i = 1; i < nh; i++) a.box(lx + t, yd - 3, lz0 + (lz1 - lz0) * (i / nh) - 1.5, lx + lw - t, yd + 3, lz0 + (lz1 - lz0) * (i / nh) + 1.5);
      const hx = slide ? lx + lw - 70 : lx + lw - 60; a.tube([[hx, yd - 30, lz0 + 900], [hx, yd - 70, lz0 + 900], [hx, yd - 70, lz0 + 1250], [hx, yd - 30, lz0 + 1250]], [12, 12, 12, 12], 8);
      const sw = slide ? xr + 50 - hp / 2 : xr + 50 - hp / 2; a.box(slide ? xr + 25 : xr + 25, yd - 50, lz0 + 1000, slide ? xr + 75 : xr + 75, yd - hp / 2, lz0 + 1200); a.box(xr + 30, yd - 56, lz0 + 1050, xr + 70, yd - 50, lz0 + 1110); beaconAt(a, xr + 50, yd, H - 100, 14, 60);
      if (!slide) { for (const z of [lz0 + 100, (lz0 + lz1) / 2, lz1 - 100]) { a.cyl(xl + 3, yd + 18, z - 40, z + 40, 12, 10); a.box(xl - 6, yd + 14, z - 40, xl + 12, yd + 22, z + 40); } a.box(lx + lw - 30, yd - 28, lz0 + 1000, lx + lw - 6, yd - 15, lz0 + 1100); }
      else { a.box(lx + 80, yd - 36, H - 150, lx + lw - 80, yd + 36, H - 100); for (const x of [lx + 80, lx + lw - 80]) a.xcyl(x - 20, x + 20, yd, H - 118, 18, 12); a.box(xl - 100, yd - 36, H - 40, xl + Wd + Wd * 0.6 + 200, yd + 36, H - 36 + 4 > H ? H : H - 4); a.box(xl, yd - 10, z0, xr + Wd * 0.55 + 50, yd + 10, z0 + 14); a.box(lx + 30, yd - 14, z0 + 14, lx + 60, yd + 14, lz0); }
      a.rect(xl - 75, yd - 75, xl + 25, yd + 75); a.rect(xr + 25, yd - 75, xr + 125, yd + 75); a.rect(lx, yd - 15, lx + lw, yd + 15, 'EQUIP-DETAIL');
      if (!slide) { a.line(xl, yd, xl, yd + Wd - 20, 'EQUIP-SWING'); a.arc(xl, yd, Wd - 12, 0, 90, 'EQUIP-SWING'); }
      else a.line(lx, yd, xr + Wd * 0.55 + 50, yd, 'EQUIP-HIDDEN');
      a.outline('EQUIP-HIDDEN');
      a.log('Added the posts, the top rail, the framed mesh leaf, the handle, the ' + (slide ? 'track, rollers and floor guide' : 'hinges and swing arc') + ' and the coded safety switch with actuator (plan and 3D).');
    } }),
  fam({ cat: 'robotics/cells', title: 'Generic scissor lift table',
    desc: (v) => `Scissor lift table with ${v.n} scissor tiers raised to ${v.stroke} mm of travel: a base frame on skid feet, crossed arm pairs with pivot pins and roller guides, a hydraulic lifting cylinder, a power pack box with a hand pendant, a top platform ${v.Pw} x ${v.Pd} mm with an edge rim and a floor-level kick plate.`,
    vs: [[800, 600, 800, 2], [1000, 800, 1000, 3], [1200, 800, 1000, 3], [1200, 1000, 1300, 4], [1500, 800, 1500, 4], [1600, 1200, 1500, 4]].map(([Pw, Pd, stroke, n]) => V(`${Pw} x ${Pd} mm, ${stroke} mm travel`, Pw + 100, Pd + 100, stroke + 220, { Pw, Pd, stroke, n })),
    build: (a, v) => {
      const { Pw, Pd, stroke, n } = v, cx = a.cx, cy = a.cy, z0 = a.Z0, H = a.H, ws = Pw * 0.62, ht = stroke / n, zb = z0 + 120, sy = Pd * 0.36;
      a.box(cx - Pw / 2, cy - Pd / 2, z0, cx + Pw / 2, cy + Pd / 2, z0 + 40); for (const sx of [-1, 1]) for (const yy of [-1, 1]) a.box(cx + sx * (Pw / 2 - 60) - 40, cy + yy * (Pd / 2 - 40) - 30, z0, cx + sx * (Pw / 2 - 60) + 40, cy + yy * (Pd / 2 - 40) + 30, z0 + 20);
      for (const s of [-1, 1]) { a.box(cx - ws / 2 - 60, cy + s * sy - 35, z0 + 40, cx + ws / 2 + 60, cy + s * sy + 35, zb); }
      for (let i = 0; i < n; i++) {
        const za = zb + i * ht, zbn = za + ht;
        for (const s of [-1, 1]) {
          const y0 = cy + s * sy - 28, y1 = cy + s * sy + 28; bar(a, 'y', [cx - ws / 2, za], [cx + ws / 2, zbn], 70, y0, y1, false); bar(a, 'y', [cx + ws / 2, za], [cx - ws / 2, zbn], 70, y0, y1, false);
          a.ycyl(y0 - 8, y1 + 8, cx, (za + zbn) / 2, 22, 10); for (const x of [cx - ws / 2, cx + ws / 2]) { a.ycyl(y0 - 6, y1 + 6, x, za, 18, 10); a.ycyl(y0 - 6, y1 + 6, x, zbn, 18, 10); }
        }
      }
      const zt = zb + stroke; for (const s of [-1, 1]) a.box(cx - ws / 2 - 60, cy + s * sy - 35, zt, cx + ws / 2 + 60, cy + s * sy + 35, zt + 40);
      a.box(cx - Pw / 2, cy - Pd / 2, zt + 40, cx + Pw / 2, cy + Pd / 2, zt + 70); for (const [x0, y0, x1, y1] of [[cx - Pw / 2, cy - Pd / 2, cx + Pw / 2, cy - Pd / 2 + 12], [cx - Pw / 2, cy + Pd / 2 - 12, cx + Pw / 2, cy + Pd / 2], [cx - Pw / 2, cy - Pd / 2, cx - Pw / 2 + 12, cy + Pd / 2], [cx + Pw / 2 - 12, cy - Pd / 2, cx + Pw / 2, cy + Pd / 2]]) a.box(x0, y0, zt + 70, x1, y1, zt + 100);
      const cc = zt - ht * 0.5; a.tube([[cx - ws * 0.25, cy, zb + 80], [cx + ws * 0.05, cy, zt - ht * 0.4]], [34, 26], 12); a.tube([[cx - ws * 0.25, cy, zb + 80], [cx - ws * 0.25 - 0.1, cy, zb + 40]], [40, 40], 12);
      a.box(cx + Pw / 2 - 40, cy - 120, z0 + 40, cx + Pw / 2 + 30, cy + 120, z0 + 330); a.box(cx + Pw / 2 + 30, cy - 90, z0 + 120, cx + Pw / 2 + 36, cy + 90, z0 + 300); a.tube([[cx + Pw / 2 + 30, cy + 60, z0 + 150], [cx + Pw / 2 + 80, cy + 60, z0 + 150], [cx + Pw / 2 + 80, cy + 60, z0 + 60]], [6, 6, 6], 6);
      a.rect(cx - Pw / 2, cy - Pd / 2, cx + Pw / 2, cy + Pd / 2); a.rect(cx - Pw / 2 + 12, cy - Pd / 2 + 12, cx + Pw / 2 - 12, cy + Pd / 2 - 12, 'EQUIP-DETAIL'); a.rect(cx - ws / 2 - 60, cy - sy - 35, cx + ws / 2 + 60, cy - sy + 35, 'EQUIP-HIDDEN'); a.rect(cx - ws / 2 - 60, cy + sy - 35, cx + ws / 2 + 60, cy + sy + 35, 'EQUIP-HIDDEN'); a.rect(cx + Pw / 2 - 40, cy - 120, cx + Pw / 2 + 30, cy + 120, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the base frame and feet, the ' + n + ' scissor tiers with pivots and rollers, the hydraulic cylinder, the power pack with pendant and the platform with its rim (plan and 3D).');
    } }),
  fam({ cat: 'robotics/cells', title: 'Generic tray stacker magazine',
    desc: (v) => `Tray stacker magazine for ${v.n} trays of ${v.Tw} x ${v.Td} mm: a base plate, four corner posts with tray guide rails, ${v.n} stacked part trays with rim, pockets and parts, a top frame, a pneumatic pusher at the rear with a push plate and a sensor bracket on a post.`,
    vs: [[400, 300, 6], [400, 300, 10], [600, 400, 8], [600, 400, 12], [800, 600, 10]].map(([Tw, Td, n]) => V(`${Tw} x ${Td} mm trays, ${n} high`, Tw + 160, Td + 260, 150 + n * 60, { Tw, Td, n })),
    build: (a, v) => {
      const { Tw, Td, n } = v, cx = a.cx, z0 = a.Z0, H = a.H, y0 = a.YF + 20, y1 = y0 + Td + 120, x0 = cx - Tw / 2 - 40, x1 = cx + Tw / 2 + 40, pitch = 60;
      a.box(cx - Tw / 2 - 80, y0 - 20, z0, cx + Tw / 2 + 80, y1 + 20, z0 + 25);
      for (const x of [x0, x1]) for (const y of [y0, y1]) { a.box(x - 20, y - 20, z0 + 25, x + 20, y + 20, H - 40); a.box(x - 30, y - 30, z0 + 25, x + 30, y + 30, z0 + 35); }
      for (const z of [z0 + 25 + 30, H - 40]) { a.box(x0 - 20, y0 - 20, z, x1 + 20, y0 + 20, z + 40); a.box(x0 - 20, y1 - 20, z, x1 + 20, y1 + 20, z + 40); a.box(x0 - 20, y0 - 20, z, x0 + 20, y1 + 20, z + 40); a.box(x1 - 20, y0 - 20, z, x1 + 20, y1 + 20, z + 40); }
      for (const x of [x0 + 20, x1 - 20]) a.box(x - 10, y0 + 20, z0 + 75, x + 10, y1 - 20, H - 70);
      const tx0 = cx - Tw / 2, ty0 = y0 + 60;
      for (let i = 0; i < n; i++) { const z = z0 + 95 + i * pitch; a.box(tx0, ty0, z, tx0 + Tw, ty0 + Td, z + 6); a.box(tx0, ty0, z + 6, tx0 + Tw, ty0 + 6, z + 22); a.box(tx0, ty0 + Td - 6, z + 6, tx0 + Tw, ty0 + Td, z + 22); a.box(tx0, ty0, z + 6, tx0 + 6, ty0 + Td, z + 22); a.box(tx0 + Tw - 6, ty0, z + 6, tx0 + Tw, ty0 + Td, z + 22); for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) a.box(tx0 + 25 + c * (Tw - 50) / 4, ty0 + 20 + r * (Td - 40) / 3, z + 6, tx0 + 25 + c * (Tw - 50) / 4 + (Tw - 50) / 4 - 10, ty0 + 20 + r * (Td - 40) / 3 + (Td - 40) / 3 - 8, z + 6 + 10 + (i + c + r) % 2 * 8); }
      a.box(cx - 60, y1 + 20, z0 + 120, cx + 60, y1 + 120, z0 + 220); a.xcyl(cx - 12, cx + 12, y1 + 125, z0 + 170, 3, 4); a.ycyl(y1 + 20 - 0, y1 + 120, cx, z0 + 170, 14, 10); a.box(cx - Tw * 0.4, y1 - 50, z0 + 110, cx + Tw * 0.4, y1 - 20, z0 + 140);
      a.box(x1 + 20, y0 + 40, H - 160, x1 + 50, y0 + 70, H - 100); a.cyl(x1 + 35, y0 + 40, H - 130, H - 130.01, 0.01, 3); a.ycyl(y0 + 24, y0 + 40, x1 + 35, H - 130, 7, 8);
      a.rect(cx - Tw / 2 - 80, y0 - 20, cx + Tw / 2 + 80, y1 + 20); a.rect(tx0, ty0, tx0 + Tw, ty0 + Td, 'EQUIP-DETAIL'); a.rect(cx - 60, y1 + 20, cx + 60, y1 + 120, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the base plate, the four posts with guide rails, the stacked trays with pockets and parts, the top frame, the rear pusher and the sensor bracket (plan and 3D).');
    } }),
  fam({ cat: 'robotics/cells', title: 'Generic robot weld booth',
    desc: (v) => `Enclosed robot weld booth, ${v.Bw} x ${v.Bd} mm: a steel base sill, panelled walls with joint lines, a front with a double access door, a dark viewing window with frame and a pull handle, a roof panel with a fume extraction duct and a lighting strip, a beacon and an outside control box on a bracket.`,
    vs: [[2500, 2500], [3000, 3000], [4000, 3000], [4500, 4000], [5500, 4000], [6000, 5000]].map(([Bw, Bd]) => V(`${Bw} x ${Bd} mm`, Bw + 300, Bd, 2900, { Bw, Bd })),
    build: (a, v) => {
      const { Bw, Bd } = v, x0 = a.X0 + 0, x1 = x0 + Bw, y0 = a.YF + 60, y1 = a.YB, z0 = a.Z0, t = 60, hz = 2600, cx = (x0 + x1) / 2;
      a.box(x0, y0, z0, x1, y1, z0 + 100);
      for (const [xa, ya, xb, yb] of [[x0, y1 - t, x1, y1], [x0, y0, x0 + t, y1], [x1 - t, y0, x1, y1]]) a.box(xa, ya, z0 + 100, xb, yb, hz);
      const dw = m.min(1800, Bw * 0.4); a.box(x0, y0, z0 + 100, cx - dw / 2, y0 + t, hz); a.box(cx + dw / 2, y0, z0 + 100, x1, y0 + t, hz); a.box(cx - dw / 2, y0, z0 + 2200, cx + dw / 2, y0 + t, hz);
      for (const s of [-1, 1]) { a.box(cx + s * dw / 4 - dw / 4 + (s > 0 ? 0 : 0), y0 - 10, z0 + 100, cx + s * dw / 4 + dw / 4, y0 + 20, z0 + 2200); }
      for (const s of [0, 1]) { const xa = cx - dw / 2 + s * dw / 2, xb = xa + dw / 2; a.box(xa + 8, y0 - 12, z0 + 140, xb - 8, y0 - 2, z0 + 2160); a.frame(xa + 6, z0 + 120, xb - 6, z0 + 2180, y0 - 26, y0 - 8, 50); a.frame(xa + dw * 0.08, z0 + 1450, xb - dw * 0.08, z0 + 2000, y0 - 34, y0 - 12, 40); a.box(xa + dw * 0.08 + 40, y0 - 26, z0 + 1490, xb - dw * 0.08 - 40, y0 - 12, z0 + 1960); }
      a.box(cx - 90, y0 - 50, z0 + 950, cx - 60, y0 - 26, z0 + 1250); a.box(cx + 60, y0 - 50, z0 + 950, cx + 90, y0 - 26, z0 + 1250);
      for (let i = 1; i < 4; i++) { const xj = x0 + (Bw * i) / 4; if (m.abs(xj - cx) > dw / 2 + 40) a.box(xj - 5, y0 - 8, z0 + 100, xj + 5, y0, hz); }
      a.box(x0 - 20, y0 - 20, hz, x1 + 20, y1, hz + 60); a.box(x0 + 200, y0 + 200, hz + 60, x1 - 200, y1 - 200, hz + 90);
      a.cyl(cx, a.cy, hz + 90, a.Z1 - 60, m.min(300, Bw * 0.07), 24); a.cyl(cx, a.cy, a.Z1 - 60, a.Z1, m.min(340, Bw * 0.08), 24); a.box(cx - m.min(300, Bw * 0.08) - 450, a.cy - 150, hz + 90, cx - m.min(300, Bw * 0.08) + 0, a.cy + 150, hz + 130);
      for (const x of [x0 + 500, x1 - 500]) a.box(x - 400, y0 + 400, hz - 20, x + 400, y0 + 450, hz);
      a.box(x1 + 20, y0 + 60, z0 + 900, x1 + 280, y0 + 260, z0 + 1500); a.box(x1 + 280, y0 + 90, z0 + 1000, x1 + 290, y0 + 230, z0 + 1400); a.box(x1, y0 + 60, z0 + 1000, x1 + 20, y0 + 260, z0 + 1100); beaconAt(a, x1 - 150, y0 + 150, hz + 60, 60, 160);
      a.rect(x0, y0, x1, y1); a.rect(x0 + t, y0 + t, x1 - t, y1 - t, 'EQUIP-DETAIL'); a.rect(x1 + 20, y0 + 60, x1 + 280, y0 + 260, 'EQUIP-DETAIL'); a.circ(cx, a.cy, m.min(300, Bw * 0.07), 'EQUIP-DETAIL'); a.line(cx - dw / 2, y0, cx + dw / 2, y0, 'EQUIP-DETAIL'); a.outline('EQUIP-HIDDEN');
      a.log('Added the base sill, the panelled walls, the double access door with window and handles, the roof with extraction duct, the beacon and the control box (plan and 3D).');
    } }),
];
export default [...arms, ...mobile, ...parts, ...cells];
