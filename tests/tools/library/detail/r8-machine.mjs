/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, machine: 164 more fasteners, transmission parts, frames and mounts, mechanisms. Original geometry, generic sizes by nominal dimension. */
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
function teeth(a, cx, cy, z0, z1, N, rb, rt, hb, ht, rot = 0) {
  for (let i = 0; i < N; i++) { const th = (TAU * i) / N + 0.0001 + rot; const P = (r, d) => [cx + r * m.cos(th + d), cy + r * m.sin(th + d)]; a.prism([P(rb, -hb), P(rt, -ht), P(rt, ht), P(rb, hb)], z0, z1); }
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

const ISO = { 4: { p: 0.7, af: 7, k: 2.8 }, 5: { p: 0.8, af: 8, k: 3.5 }, 6: { p: 1, af: 10, k: 4 }, 8: { p: 1.25, af: 13, k: 5.3 }, 10: { p: 1.5, af: 16, k: 6.4 }, 12: { p: 1.75, af: 18, k: 7.5 }, 16: { p: 2, af: 24, k: 10 }, 20: { p: 2.5, af: 30, k: 12.5 } };
ISO[24] = { p: 3, af: 36, k: 15 };
const AC = (af) => af / m.cos(m.PI / 6);
const hexPts = (cx, cy, af) => ptsC(cx, cy, AC(af) / 2, 6, 0);
/** a round wire swept along an arc in the XZ plane (centre cx,cz; path radius R, wire radius r) from angle t0 to t1; whole ring when span is TAU */
function sweepArc(a, cx, cy, cz, R, r, t0, t1, nu = 18, nv = 8) {
  const P = (u, v) => [cx + (R + r * m.cos(v)) * m.cos(u), cy + r * m.sin(v), cz + (R + r * m.cos(v)) * m.sin(u)];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = t0 + ((t1 - t0) * i) / nu, u1 = t0 + ((t1 - t0) * (i + 1)) / nu, v0 = (TAU * j) / nv, v1 = (TAU * (j + 1)) / nv;
    a.t.push([P(u0, v0), P(u1, v0), P(u1, v1)], [P(u0, v0), P(u1, v1), P(u0, v1)]);
  }
}
const V = (l, w, d, h, p) => [l, mi(w), mi(d), mi(h), 0, p];
/** a plain hex nut ring around a vertical rod */
const nutAt = (a, cx, cy, z0, z1, d, af) => ring(a, 'z', cx, cy, z0, z1, d / 2 * 0.9, hexRo(af / 2), 18, 0);
/** a round-headed rod end: socket as a ring with a round recess, drawn on top of a cylinder body */
const slotTop = (a, cx, cy, z, R, w, th = 1) => { const sa = m.asin(m.min(0.9, w / 2 / R)); for (let q = 0; q < 2; q++) ring(a, 'z', cx, cy, z - th, z, 0, R, 8, sa + q * m.PI, m.PI - 2 * sa); };
const crossTop = (a, cx, cy, z, R, w, th = 0.8) => { const sa = m.asin(m.min(0.9, w / 2 / (R * 0.45))); ring(a, 'z', cx, cy, z - th, z, R * 0.45, R, 24); for (let q = 0; q < 4; q++) ring(a, 'z', cx, cy, z - th, z, 0, R * 0.45, 3, sa + (q * m.PI) / 2, m.PI / 2 - 2 * sa); };
/** the threaded part of a vertical rod: core plus ring thread */
const rodThread = (a, cx, cy, z0, z1, r, p, maxN = 22) => { a.cyl(cx, cy, z0, z1, r * 0.84, 14); thread(a, cx, cy, z0, z1, r, r * 0.84, p, maxN); };
const keyIn = (r) => (i) => (i === 7 || i === 8 ? r + r * 0.34 : r);
/** a thread drawn as a zigzag of rings along x */
function threadX(a, y, z, x0, x1, rMaj, rMin, p, maxN = 14, seg = 12) {
  const n = m.max(1, m.min(maxN, m.floor((x1 - x0) / p))), st = (x1 - x0) / n, pts = [], rd = [];
  for (let i = 0; i <= 2 * n; i++) { pts.push([x0 + (i * st) / 2, y, z]); rd.push(i % 2 ? rMaj : rMin); }
  a.tube(pts, rd, seg);
}
/** polygon of a tooth on a wheel in the XZ plane (axis along y): centre (cx, cz), angle th, base/tip radius and half angles */
const toothXZ = (cx, cz, th, rb, rt, hb, ht) => { const P = (r, d) => [cx + r * m.cos(th + d), cz + r * m.sin(th + d)]; return [P(rb, -hb), P(rt, -ht), P(rt, ht), P(rb, hb)]; };
function coil(a, ax, c1, c2, p0, p1, R, wr, turns, seg = 6, per = 10) {
  const pts = [], rd = [], n = turns * per;
  for (let i = 0; i <= n; i++) { const f = i / n, t = f * turns * TAU, p = p0 + (p1 - p0) * f; pts.push(ax === 'z' ? [c1 + R * m.cos(t), c2 + R * m.sin(t), p] : ax === 'x' ? [p, c1 + R * m.cos(t), c2 + R * m.sin(t)] : [c1 + R * m.cos(t), p, c2 + R * m.sin(t)]); rd.push(wr); }
  a.tube(pts, rd, seg);
}

// ============================================================================================= FASTENERS
const fasteners = [
  fam({ cat: 'machine/fasteners', title: 'Generic square head bolt',
    desc: (v) => `Square head bolt, ${v.d} mm thread by ${v.len} mm under the head: a square head with a chamfered top, a plain grip and a rolled thread drawn as rings.`,
    vs: [[8, 40], [10, 50], [12, 60], [16, 80], [20, 100]].map(([d, len]) => V(`${d} mm x ${len} mm`, d * 1.55, d * 1.55, len + d * 0.7, { d, len })),
    build: (a, v) => {
      const { d, len } = v, I = ISO[d], cx = a.cx, cy = a.cy, k = d * 0.7, af = d * 1.5, hb = a.Z1 - k, r = d / 2;
      a.prism(ptsC(cx, cy, af / m.SQRT2, 4, m.PI / 4), hb, a.Z1 - 1); a.prism(ptsC(cx, cy, af / m.SQRT2 * 0.82, 4, m.PI / 4), a.Z1 - 1, a.Z1);
      const tl = m.min(len, 2 * d + 8); a.cyl(cx, cy, a.Z0 + tl, hb, r, 14); rodThread(a, cx, cy, a.Z0 + 1, a.Z0 + tl, r, I.p); a.cone(cx, cy, a.Z0, a.Z0 + 1.2, r * 0.7, r * 0.84, 14);
      a.rect(cx - af / 2, cy - af / 2, cx + af / 2, cy + af / 2); a.rect(cx - af * 0.41, cy - af * 0.41, cx + af * 0.41, cy + af * 0.41, 'EQUIP-DETAIL'); a.circ(cx, cy, r, 'EQUIP-HIDDEN');
      a.log('Added the square head with its chamfer, the plain grip and the rolled thread as rings (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic countersunk wood screw',
    desc: (v) => `Countersunk wood screw, ${v.d} mm gauge by ${v.len} mm long: a conical head with a cross recess, a plain upper shank, a coarse thread and a sharp gimlet point.`,
    vs: [[3.5, 30], [4, 40], [5, 50], [6, 80]].map(([d, len]) => V(`${d} mm x ${len} mm`, d * 2, d * 2, len, { d, len })),
    build: (a, v) => {
      const { d, len } = v, cx = a.cx, cy = a.cy, r = d / 2, hh = d * 0.62, zh = a.Z1 - hh, ts = (len - hh) * 0.62, p = d * 0.55;
      a.cone(cx, cy, zh, a.Z1, r * 0.95, d, 24); a.cyl(cx, cy, a.Z0 + ts, zh, r * 0.72, 14);
      a.cyl(cx, cy, a.Z0 + 2.5 * d, a.Z0 + ts, r * 0.62, 14); thread(a, cx, cy, a.Z0 + 2.2 * d, a.Z0 + ts, r, r * 0.62, p, 30, 12); a.cone(cx, cy, a.Z0, a.Z0 + 2.4 * d, r * 0.04, r * 0.7, 12);
      crossTop(a, cx, cy, a.Z1, d * 0.62, d * 0.2, d * 0.2);
      a.circ(cx, cy, d); a.line(cx - d * 0.45, cy, cx + d * 0.45, cy); a.line(cx, cy - d * 0.45, cx, cy + d * 0.45);
      a.log('Added the countersunk head with its cross recess, the plain shank, the coarse thread and the gimlet point (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic hex lag screw',
    desc: (v) => `Hex lag screw, ${v.d} mm shank by ${v.len} mm under the head: a hex head, a plain upper shank, a coarse wood thread over the lower part and a sharp gimlet point.`,
    vs: [[6, 50], [8, 60], [10, 80], [12, 100]].map(([d, len]) => V(`${d} mm x ${len} mm`, d * 1.9, d * 1.9, len + ISO[d].k, { d, len })),
    build: (a, v) => {
      const { d, len } = v, I = ISO[d], cx = a.cx, cy = a.cy, r = d / 2, hb = a.Z1 - I.k, tl = len * 0.66;
      a.prism(hexPts(cx, cy, I.af), hb, a.Z1); a.cone(cx, cy, a.Z1 - 1, a.Z1, AC(I.af) / 2 * 0.86, AC(I.af) / 2 * 0.7, 6);
      a.cyl(cx, cy, a.Z0 + tl, hb, r, 16); a.cyl(cx, cy, a.Z0 + d * 1.4, a.Z0 + tl, r * 0.66, 14); thread(a, cx, cy, a.Z0 + d * 1.2, a.Z0 + tl, r, r * 0.66, d * 0.42, 34, 12);
      a.cone(cx, cy, a.Z0, a.Z0 + d * 1.5, r * 0.05, r * 0.66, 12);
      a.poly(hexPts(cx, cy, I.af)); a.circ(cx, cy, r, 'EQUIP-HIDDEN');
      a.log('Added the hex head, the plain upper shank, the coarse wood thread and the gimlet point (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic bolted lap joint',
    desc: (v) => `Two ${v.t} mm steel plates lapped and clamped by a ${v.d} mm hex bolt: a bolt head on a washer on top, the shank through both plates and a washer, a hex nut and the thread end underneath.`,
    vs: [8, 10, 12, 16, 20].map((d) => { const t = m.round(d * 0.7), I = ISO[d], wt = m.max(1.6, d * 0.2), nh = d * 0.8, ex = 2 * I.p + 1; return V(`${d} mm bolt, ${t} mm plates`, d * 6, d * 3.4, ex + nh + wt + 2 * t + wt + I.k, { d, t, ex, nh, wt }); }),
    build: (a, v) => {
      const { d, t, ex, nh, wt } = v, I = ISO[d], cx = a.cx, cy = a.cy, r = d / 2, W = a.W, pw = W * 0.62, pd = d * 3.4, z1 = a.Z0 + ex + nh + wt, z2 = z1 + t, z3 = z2 + t;
      a.box(a.X0, cy - pd / 2, z1, a.X0 + pw, cy + pd / 2, z2); a.box(a.X1 - pw, cy - pd / 2, z2, a.X1, cy + pd / 2, z3);
      a.cyl(cx, cy, a.Z0, z3 + wt + 0.1, r * 0.98, 16); thread(a, cx, cy, a.Z0, a.Z0 + ex + nh, r, r * 0.84, I.p, 14);
      ring(a, 'z', cx, cy, a.Z0 + ex, a.Z0 + ex + nh, r * 0.9, hexRo(I.af / 2), 18, 0);
      ring(a, 'z', cx, cy, z1 - wt, z1, r * 1.05, d * 1.1, 24); ring(a, 'z', cx, cy, z3, z3 + wt, r * 1.05, d * 1.1, 24);
      a.prism(hexPts(cx, cy, I.af), z3 + wt, a.Z1);
      a.rect(a.X0, cy - pd / 2, a.X0 + pw, cy + pd / 2, 'EQUIP-DETAIL'); a.rect(a.X1 - pw, cy - pd / 2, a.X1, cy + pd / 2); a.circ(cx, cy, d * 1.1, 'EQUIP-DETAIL'); a.poly(hexPts(cx, cy, I.af));
      a.log('Added the two lapped plates, the washers, the hex head, the shank, the nut and the thread end (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic ball lock quick release pin',
    desc: (v) => `Ball lock quick release pin, ${v.d} mm shank by ${v.L} mm grip: a round push button head, a plain shank with a groove and two locking balls near the tip, and a ring on a small loop for a lanyard.`,
    vs: [[6, 20], [8, 25], [10, 30], [12, 40]].map(([d, L]) => { const R = d * 1.15, r = d * 0.13; return V(`${d} mm x ${L} mm`, d * 2.9, d * 2.2, L + d * 0.9 + 2 * R - d * 0.4 + r, { d, L, R, r }); }),
    build: (a, v) => {
      const { d, L, R, r } = v, cx = a.cx, cy = a.cy, rr = d / 2, hd = d * 1.1, ht = a.Z0 + L + d * 0.9;
      a.cyl(cx, cy, a.Z0 + d * 0.3, a.Z0 + L, rr, 20); a.cone(cx, cy, a.Z0, a.Z0 + d * 0.3, rr * 0.7, rr, 20);
      a.cyl(cx, cy, a.Z0 + L * 0.12, a.Z0 + L * 0.2, rr * 0.82, 18);
      for (const s of [-1, 1]) a.ell(cx + s * rr * 0.92, cy, a.Z0 + L * 0.28, d * 0.2, d * 0.2, d * 0.2, 10, 6);
      a.cyl(cx, cy, a.Z0 + L, a.Z0 + L + d * 0.35, rr * 1.35, 24); a.cone(cx, cy, a.Z0 + L + d * 0.35, ht, hd, hd * 0.82, 24); a.cone(cx, cy, ht - d * 0.1, ht, hd * 0.82, hd * 0.7, 24);
      a.ell(cx, cy, ht - d * 0.1, d * 0.28, d * 0.28, d * 0.18, 10, 6);
      sweepArc(a, cx, cy, ht + R - d * 0.4, R, r, 0, TAU, 28, 8);
      a.circ(cx, cy, hd); a.circ(cx, cy, rr * 1.35, 'EQUIP-DETAIL'); a.line(cx - R - r, cy, cx + R + r, cy, 'EQUIP-DETAIL'); a.circ(cx, cy, rr, 'EQUIP-HIDDEN');
      a.log('Added the shank with its groove and two locking balls, the push button head and the lanyard ring (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic cushioned P clip',
    desc: (v) => `Cushioned P clip for a ${v.D} mm pipe or cable, ${v.bw} mm wide: a rubber lining inside a steel strap that turns into a flat tab, with a pan head screw through the tab.`,
    vs: [[10, 12], [16, 12], [25, 15], [32, 15]].map(([D, bw]) => { const Ro = D / 2 + 1.6 + 0.9, tab = 14 + D * 0.25; return V(`${D} mm pipe, ${bw} mm wide`, 2 * Ro + tab, bw, 2 * Ro + 3, { D, bw, Ro, tab }); }),
    build: (a, v) => {
      const { D, bw, Ro, tab } = v, y = a.cy, y0 = y - bw / 2, y1 = y + bw / 2, cx = a.X0 + Ro, zc = a.Z0 + Ro, ri = D / 2, t = 0.9;
      ring(a, 'y', cx, zc, y0 + 0.6, y1 - 0.6, ri, ri + 1.6, 36); ring(a, 'y', cx, zc, y0, y1, ri + 1.6, ri + 1.6 + t, 36);
      a.box(cx, y0, a.Z0, cx + Ro + tab, y1, a.Z0 + t); a.cyl(cx + Ro + tab * 0.55, y, a.Z0 + t, a.Z0 + t + 1.6, m.min(4.2, bw * 0.36), 14); a.cyl(cx + Ro + tab * 0.55, y, a.Z0 + t + 1.6, a.Z0 + t + 2.4, m.min(3.2, bw * 0.28), 14);
      a.rect(a.X0, y0, a.X1, y1); a.circ(cx, y, 0.01, 'EQUIP-DETAIL'); a.line(cx, y0, cx, y1, 'EQUIP-DETAIL'); a.rect(cx + Ro, y0, a.X1, y1, 'EQUIP-DETAIL'); a.circ(cx + Ro + tab * 0.55, y, m.min(4.2, bw * 0.36), 'EQUIP-DETAIL');
      a.log('Added the rubber lining, the steel strap, the flat tab and the pan head screw (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic wedge anchor',
    desc: (v) => `Wedge anchor, ${v.d} mm by ${v.len} mm: a threaded stud with a tapered end, a steel expansion clip round the lower part, a washer and a hex nut on the top thread.`,
    vs: [[8, 75], [10, 90], [12, 110], [16, 140]].map(([d, len]) => V(`${d} mm x ${len} mm`, d * 2.4, d * 2.4, len, { d, len })),
    build: (a, v) => {
      const { d, len } = v, I = ISO[d], cx = a.cx, cy = a.cy, r = d / 2, nh = d * 0.8, wt = d * 0.2, tz = a.Z1 - (nh + wt + I.p * 2 + 2);
      a.cyl(cx, cy, a.Z0 + d * 1.2, a.Z1 - 1, r * 0.92, 16); a.cone(cx, cy, a.Z0, a.Z0 + d * 1.2, r * 0.7, r * 0.92, 16);
      a.cone(cx, cy, a.Z0 + d * 0.8, a.Z0 + d * 1.1, r * 0.95, r * 1.18, 16); ring(a, 'z', cx, cy, a.Z0 + d * 1.1, a.Z0 + d * 3.4, r * 0.9, r * 1.25, 20);
      for (const q of [0, 1, 2]) ring(a, 'z', cx, cy, a.Z0 + d * 3.4, a.Z0 + d * 3.9, r * 0.9, r * 1.2, 4, q * TAU / 3, TAU / 8);
      thread(a, cx, cy, a.Z1 - 3 * d - 2, a.Z1 - 1, r, r * 0.84, I.p, 14); a.cone(cx, cy, a.Z1 - 1.2, a.Z1, r * 0.84, r * 0.7, 14);
      ring(a, 'z', cx, cy, tz, tz + wt, r * 1.05, d * 1.1, 24); ring(a, 'z', cx, cy, tz + wt, tz + wt + nh, r * 0.9, hexRo(I.af / 2), 18, 0);
      a.circ(cx, cy, d * 1.1); a.poly(hexPts(cx, cy, I.af), 'EQUIP-DETAIL'); a.circ(cx, cy, r * 1.25, 'EQUIP-HIDDEN');
      a.log('Added the stud with its tapered end, the expansion clip, the washer, the hex nut and the top thread (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic threaded rod length with nuts',
    desc: (v) => `Fully threaded rod, ${v.d} mm by ${v.L} mm, standing on end with a washer and a hex nut near each end: a rolled thread drawn as rings along the whole length.`,
    vs: [[8, 200], [10, 300], [12, 400], [16, 500]].map(([d, L]) => V(`${d} mm x ${L} mm`, d * 2.4, d * 2.4, L, { d, L })),
    build: (a, v) => {
      const { d, L } = v, I = ISO[d], cx = a.cx, cy = a.cy, r = d / 2, nh = d * 0.8, wt = d * 0.2;
      a.cyl(cx, cy, a.Z0, a.Z1, r * 0.84, 12); thread(a, cx, cy, a.Z0, a.Z1, r, r * 0.84, I.p, 90, 10);
      for (const [z, dir] of [[a.Z0 + d, 1], [a.Z1 - d - nh - wt, 1]]) { ring(a, 'z', cx, cy, z, z + wt, r * 0.9, d * 1.1, 24); ring(a, 'z', cx, cy, z + wt, z + wt + nh, r * 0.9, hexRo(I.af / 2), 18, 0); }
      a.circ(cx, cy, d * 1.1); a.poly(hexPts(cx, cy, I.af), 'EQUIP-DETAIL'); a.circ(cx, cy, r, 'EQUIP-HIDDEN');
      a.log('Added the threaded rod with two washers and two hex nuts, one near each end (plan and 3D).');
    } }),
  fam({ cat: 'machine/fasteners', title: 'Generic captive panel screw',
    desc: (v) => `Captive panel screw, ${v.d} mm thread by ${v.L} mm, through a ${v.pt} mm panel: a knurled slotted head, a spring under the head, a plain shoulder through the panel and a retaining collar on the thread.`,
    vs: [[4, 12, 1.5], [5, 16, 2], [6, 20, 2], [8, 25, 2.5]].map(([d, L, pt]) => { const hh = d * 0.9, gap = d * 1.2; return V(`${d} mm x ${L} mm`, d * 5.2, d * 5.2, L + hh + gap + pt, { d, L, pt, hh, gap }); }),
    build: (a, v) => {
      const { d, L, pt, hh, gap } = v, I = ISO[d], cx = a.cx, cy = a.cy, r = d / 2, pz = a.Z0 + L, hr = d * 1.6;
      a.box(a.X0, a.cy - a.D / 2, pz, a.X1, a.cy + a.D / 2, pz + pt);
      a.cyl(cx, cy, a.Z0 + 1, pz + pt + gap + 0.5, r * 0.84, 14); thread(a, cx, cy, a.Z0 + 1, pz - 1.5, r, r * 0.84, I.p, 20); a.cone(cx, cy, a.Z0, a.Z0 + 1.2, r * 0.7, r * 0.84, 14);
      ring(a, 'z', cx, cy, pz - 1.4, pz - 0.2, r * 0.8, r * 1.35, 18);
      a.cyl(cx, cy, pz, pz + pt, r * 1.05, 16); coil(a, 'z', cx, cy, pz + pt, pz + pt + gap, r * 1.1, 0.35, 4, 6, 8);
      ring(a, 'z', cx, cy, pz + pt + gap, a.Z1, 0, (t) => hr * (1 + 0.045 * m.cos(24 * t)), 48);
      slotTop(a, cx, cy, a.Z1, hr * 0.92, d * 0.28, d * 0.28);
      a.rect(a.X0, a.cy - a.D / 2, a.X1, a.cy + a.D / 2, 'EQUIP-DETAIL'); a.circ(cx, cy, hr); a.line(cx - hr * 0.8, cy, cx + hr * 0.8, cy, 'EQUIP-DETAIL');
      a.log('Added the panel, the knurled slotted head, the spring, the plain shoulder and the retaining collar (plan and 3D).');
    } }),
];

// ============================================================================================= TRANSMISSION
/** an internal tooth (base on the outside, tip toward the centre) in the XZ plane */
const toothIn = (cx, cz, th, rb, rt, hb, ht) => { const P = (r, d) => [cx + r * m.cos(th + d), cz + r * m.sin(th + d)]; return [P(rb, -hb), P(rb, hb), P(rt, ht), P(rt, -ht)]; };
const gearY = (a, cx, zc, y0, y1, N, mod, ph = 0) => { const pr = (N * mod) / 2; for (let i = 0; i < N; i++) prismY(a, toothXZ(cx, zc, (TAU * i) / N + 0.0001 + ph, pr - 1.25 * mod, pr + mod, (m.PI / N) * 0.62, (m.PI / N) * 0.28), y0, y1); };
const transmission = [
  fam({ cat: 'machine/transmission', title: 'Generic internal ring gear',
    desc: (v) => `Internal ring gear, ${v.N} teeth of module ${v.mod} cut on the inside of a round wall, with a flange carrying ${v.nb} bolt heads, standing with its axis to the front.`,
    vs: [[40, 2], [60, 2], [80, 2], [48, 3]].map(([N, mod]) => { const rr = (N * mod) / 2 + 1.25 * mod, rf = rr + 22; return V(`${N} teeth, module ${mod}`, 2 * rf, 20, 2 * rf, { N, mod, rr, rf, nb: 8 }); }),
    build: (a, v) => {
      const { N, mod, rr, rf, nb } = v, cx = a.cx, zc = a.Z0 + rf, y0 = a.YF, y1 = a.YB, pr = (N * mod) / 2;
      ring(a, 'y', cx, zc, y0, y1, rr, rr + 9, 56); ring(a, 'y', cx, zc, y1 - 7, y1, rr + 9, rf, 56);
      for (let i = 0; i < N; i++) prismY(a, toothIn(cx, zc, (TAU * i) / N + 0.0001, rr + 0.4, pr - mod, (m.PI / N) * 0.55, (m.PI / N) * 0.3), y0, y1 - 7);
      for (let i = 0; i < nb; i++) { const th = (TAU * i) / nb + 0.2; a.ycyl(y1 - 11, y1 - 7, cx + (rr + 16) * m.cos(th), zc + (rr + 16) * m.sin(th), 4, 8); }
      a.outline(); a.rect(cx - rr - 9, y0, cx + rr + 9, y1 - 7, 'EQUIP-DETAIL'); a.line(cx - rr, y0, cx - rr, y1, 'EQUIP-HIDDEN'); a.line(cx + rr, y0, cx + rr, y1, 'EQUIP-HIDDEN');
      a.log('Added the round wall, the internal teeth, the bolting flange and the bolt heads (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic planetary gear set',
    desc: (v) => `Planetary gear set of module 2: a ${v.Ns} tooth sun gear on a shaft, three ${v.Np} tooth planets on pins, a ${v.Nr} tooth internal ring gear and a carrier plate behind.`,
    vs: [[12, 18], [16, 16], [20, 20], [24, 24]].map(([Ns, Np]) => { const Nr = Ns + 2 * Np, rr = Nr + 2.5, Rw = rr + 6; return V(`${Ns} tooth sun, ${Np} tooth planets`, 2 * Rw, 35, 2 * Rw, { Ns, Np, Nr, rr, Rw }); }),
    build: (a, v) => {
      const { Ns, Np, Nr, rr, Rw } = v, mod = 2, cx = a.cx, zc = a.Z0 + Rw, yA = a.YF + 14, yB = yA + 16, dist = ((Ns + Np) * mod) / 2;
      ring(a, 'y', cx, zc, yA, yB, rr, Rw, 64); ring(a, 'y', cx, zc, yB, a.YB, 0, Rw, 64);
      for (let i = 0; i < Nr; i++) prismY(a, toothIn(cx, zc, (TAU * i) / Nr + 0.0001, rr + 0.4, (Nr * mod) / 2 - mod, (m.PI / Nr) * 0.55, (m.PI / Nr) * 0.3), yA, yB);
      gearY(a, cx, zc, yA, yB, Ns, mod); a.ycyl(a.YF, yB, cx, zc, 5.5, 14); a.ycyl(yA, yB, cx, zc, (Ns * mod) / 2 - 1.25 * mod + 0.5, 16);
      for (let k = 0; k < 3; k++) { const th = m.PI / 2 + (TAU * k) / 3, px = cx + dist * m.cos(th), pz = zc + dist * m.sin(th); gearY(a, px, pz, yA, yB, Np, mod, m.PI / Np); a.ycyl(yA - 2, yB, px, pz, 3.5, 10); a.ycyl(yA - 3, yA - 2, px, pz, 5, 10); }
      a.outline(); a.rect(cx - Rw, yA, cx + Rw, yB, 'EQUIP-DETAIL'); a.rect(cx - 5.5, a.YF, cx + 5.5, yA, 'EQUIP-DETAIL');
      a.log('Added the sun gear and shaft, three planets on pins, the internal ring gear and the carrier plate (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic open belt drive',
    desc: (v) => `Open belt drive between a ${v.r1 * 2} mm and a ${v.r2 * 2} mm pulley, ${v.C} mm between centres: two flanged pulleys with hubs and shaft stubs, a flat belt over the tangent runs and a belt wrap on each pulley.`,
    vs: [[30, 60, 180], [40, 80, 240], [50, 100, 300], [60, 60, 320]].map(([r1, r2, C]) => { const fl = 6; return V(`${r1 * 2} mm to ${r2 * 2} mm pulleys, ${C} mm centres`, C + r1 + r2 + 2 * fl, 40, 2 * (m.max(r1, r2) + fl), { r1, r2, C, fl }); }),
    build: (a, v) => {
      const { r1, r2, C, fl } = v, t = 3, zc = a.Z0 + m.max(r1, r2) + fl, y = a.cy, x1 = a.X0 + r1 + fl, x2 = x1 + C, bw = 14, pw = 22, al = m.asin((r2 - r1) / C);
      const pul = (cx, r) => { a.ycyl(y - 18, y + 18, cx, zc, 6, 14); a.ycyl(y - pw / 2 - 2, y + pw / 2 + 2, cx, zc, r * 0.32, 16); ring(a, 'y', cx, zc, y - 3, y + 3, r * 0.32, r - 2, 24); ring(a, 'y', cx, zc, y - pw / 2, y + pw / 2, r - 2, r, 40); ring(a, 'y', cx, zc, y - pw / 2, y - bw / 2 - 1, r, r + fl, 40); ring(a, 'y', cx, zc, y + bw / 2 + 1, y + pw / 2, r, r + fl, 40); };
      pul(x1, r1); pul(x2, r2);
      for (const s of [1, -1]) { const n = [-m.sin(al), s * m.cos(al)]; bar(a, 'y', [x1 + (r1 + t / 2) * n[0], zc + (r1 + t / 2) * n[1]], [x2 + (r2 + t / 2) * n[0], zc + (r2 + t / 2) * n[1]], t, y - bw / 2, y + bw / 2, false); }
      ring(a, 'y', x1, zc, y - bw / 2, y + bw / 2, r1, r1 + t, 24, m.PI / 2 + al, m.PI - 2 * al); ring(a, 'y', x2, zc, y - bw / 2, y + bw / 2, r2, r2 + t, 28, -m.PI / 2 - al, m.PI + 2 * al);
      a.rect(x1 - r1 - fl, y - pw / 2, x1 + r1 + fl, y + pw / 2); a.rect(x2 - r2 - fl, y - pw / 2, x2 + r2 + fl, y + pw / 2); a.line(x1 + r1 * 0.5, y - bw / 2, x2 - r2 * 0.5, y - bw / 2, 'EQUIP-DETAIL'); a.line(x1 + r1 * 0.5, y + bw / 2, x2 - r2 * 0.5, y + bw / 2, 'EQUIP-DETAIL');
      a.log('Added the two flanged pulleys with hubs and shaft stubs, the two belt runs and the belt wrap on each pulley (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic cylindrical roller bearing',
    desc: (v) => `Cylindrical roller bearing, ${v.d} mm bore by ${v.OD} mm outside, ${v.B} mm wide: an outer ring, a flanged inner ring, ${v.nr} rollers in a ring cage and two cage rims, standing with its axis to the front.`,
    vs: [[20, 47, 14], [30, 62, 16], [40, 80, 18], [50, 90, 20], [60, 110, 22]].map(([d, OD, B]) => V(`${d} mm bore, ${OD} mm outside`, OD, B, OD, { d, OD, B, nr: m.round(m.PI * (d + OD) / 2 / ((OD - d) / 2 * 0.56)) })),
    build: (a, v) => {
      const { d, OD, B, nr } = v, cx = a.cx, zc = a.Z0 + OD / 2, y0 = a.YF, y1 = a.YB, tr = ((OD - d) / 2) * 0.22, Dw = (OD - d) / 2 - 2 * tr, Rp = (d + OD) / 4;
      ring(a, 'y', cx, zc, y0, y1, OD / 2 - tr, OD / 2, 48); ring(a, 'y', cx, zc, y0, y1, d / 2, d / 2 + tr, 40); ring(a, 'y', cx, zc, y0, y0 + 2, d / 2 + tr, d / 2 + tr + Dw * 0.28, 40); ring(a, 'y', cx, zc, y1 - 2, y1, d / 2 + tr, d / 2 + tr + Dw * 0.28, 40);
      for (let i = 0; i < nr; i++) { const th = (TAU * i) / nr; a.ycyl(y0 + 2, y1 - 2, cx + Rp * m.cos(th), zc + Rp * m.sin(th), Dw / 2 * 0.96, 10); }
      ring(a, 'y', cx, zc, y0 + 0.5, y0 + 2, Rp - Dw * 0.25, Rp + Dw * 0.25, 32); ring(a, 'y', cx, zc, y1 - 2, y1 - 0.5, Rp - Dw * 0.25, Rp + Dw * 0.25, 32);
      a.outline(); a.rect(cx - OD / 2 + tr, y0, cx + OD / 2 - tr, y1, 'EQUIP-DETAIL'); a.rect(cx - d / 2, y0, cx + d / 2, y1, 'EQUIP-HIDDEN');
      a.log('Added the outer ring, the flanged inner ring, the rollers and the two cage rims (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic compound gear train',
    desc: (v) => `Three shaft compound spur gear train of module ${v.mod}: a ${v.Ns} tooth pinion drives a ${v.Nb} tooth gear that shares its shaft with a second ${v.Ns} tooth pinion, which drives a ${v.Nb} tooth output gear; the shafts run in six small bearing blocks on a base plate.`,
    vs: [[1.5, 18, 45], [2, 16, 40], [2, 20, 50], [2.5, 16, 48]].map(([mod, Ns, Nb]) => { const dd = ((Ns + Nb) * mod) / 2, rs = (Ns * mod) / 2 + mod, rb = (Nb * mod) / 2 + mod; return V(`module ${mod}, ${Ns} and ${Nb} teeth`, 2 * dd + rs + rb + 24, 56, 6 + 2 * rb + 8, { mod, Ns, Nb, dd, rs, rb }); }),
    build: (a, v) => {
      const { mod, Ns, Nb, dd, rs, rb } = v, y0 = a.YF, zc = a.Z0 + 6 + rb + 2, xa = a.X0 + 12 + rs, xb = xa + dd, xc = xb + dd, fy = y0 + 14, ry = y0 + 30, gw = 14;
      a.box(a.X0, a.YF, a.Z0, a.X1, a.YB, a.Z0 + 6);
      gearY(a, xa, zc, fy, fy + gw, Ns, mod); gearY(a, xb, zc, fy, fy + gw, Nb, mod, m.PI / Nb); gearY(a, xb, zc, ry, ry + gw, Ns, mod, m.PI / Ns); gearY(a, xc, zc, ry, ry + gw, Nb, mod);
      for (const x of [xa, xb, xc]) { a.ycyl(y0 + 1, a.YB - 1, x, zc, 5, 14); a.ycyl(fy - 4, fy + gw + 8, x, zc, 8, 14); for (const yy of [y0, a.YB - 10]) a.box(x - 11, yy, a.Z0 + 6, x + 11, yy + 10, zc + 2); a.ycyl(y0, y0 + 10, x, zc + 2, 11, 14); a.ycyl(a.YB - 10, a.YB, x, zc + 2, 11, 14); }
      a.outline(); for (const x of [xa, xb, xc]) a.rect(x - 11, y0, x + 11, y0 + 10, 'EQUIP-DETAIL');
      a.rect(xa - (Ns * mod) / 2 - mod, fy, xb + (Nb * mod) / 2 + mod, fy + gw, 'EQUIP-DETAIL'); a.rect(xb - (Ns * mod) / 2 - mod, ry, xc + (Nb * mod) / 2 + mod, ry + gw, 'EQUIP-DETAIL');
      a.log('Added the base plate, the six bearing blocks, the three shafts and the four gears in two planes (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic drive shaft with two universal joints',
    desc: (v) => `Drive shaft, ${v.L} mm overall, lying along its length: a bolting flange at each end, two fork yokes on a cross each, the second fork of each joint turned a quarter turn, and a ${v.td} mm hollow tube between.`,
    vs: [[500, 50], [700, 50], [900, 63], [1200, 76]].map(([L, td]) => V(`${L} mm long, ${td} mm tube`, L, 80, 80, { L, td })),
    build: (a, v) => {
      const { L, td } = v, y = a.cy, zc = a.Z0 + 40, x0 = a.X0, tr = td / 2, yr = m.max(28, tr + 3);
      const flange = (x, dir) => { ring(a, 'x', y, zc, m.min(x, x + dir * 8), m.max(x, x + dir * 8), 0, 40, 32); for (let i = 0; i < 4; i++) { const th = i * m.PI / 2 + m.PI / 4; a.xcyl(m.min(x + dir * 8, x + dir * 13), m.max(x + dir * 8, x + dir * 13), y + 27 * m.cos(th), zc + 27 * m.sin(th), 5, 8); } a.xcyl(m.min(x + dir * 8, x + dir * 36), m.max(x + dir * 8, x + dir * 36), y, zc, 24, 20); };
      const joint = (xj, dir) => {
        const fx = (n) => xj + dir * n; const ex = (p, q) => [m.min(p, q), m.max(p, q)];
        const e1 = ex(fx(-25), fx(16)); for (const s of [-1, 1]) a.box(e1[0], y + s * 22 - (s > 0 ? 0 : 7), zc - 22, e1[1], y + s * 22 + (s > 0 ? 7 : 0), zc + 22);
        const e2 = ex(fx(-16), fx(22)); for (const s of [-1, 1]) a.box(e2[0], y - 22, zc + s * 22 - (s > 0 ? 0 : 7), e2[1], y + 22, zc + s * 22 + (s > 0 ? 7 : 0));
        const b2 = ex(fx(22), fx(44)); a.xcyl(b2[0], b2[1], y, zc, yr, 20);
        a.box(xj - 9, y - 9, zc - 9, xj + 9, y + 9, zc + 9); a.ycyl(y - 29, y + 29, xj, zc, 5, 10); a.cyl(xj, y, zc - 29, zc + 29, 5, 10);
        for (const s of [-1, 1]) { a.ycyl(y + s * 29 - (s > 0 ? 6 : 0), y + s * 29 + (s > 0 ? 0 : 6), xj, zc, 9, 12); a.cyl(xj, y, zc + s * 29 - (s > 0 ? 6 : 0), zc + s * 29 + (s > 0 ? 0 : 6), 9, 12); }
      };
      const xj1 = x0 + 60, xj2 = x0 + L - 60;
      flange(x0, 1); flange(x0 + L, -1); joint(xj1, -1 * -1); joint(xj2, -1);
      ring(a, 'x', y, zc, xj1 + 44, xj2 - 44, td * 0.43, tr, 32);
      a.outline(); a.rect(xj1 - 25, y - 29, xj1 + 16, y + 29, 'EQUIP-DETAIL'); a.rect(xj2 - 16, y - 29, xj2 + 25, y + 29, 'EQUIP-DETAIL'); a.rect(xj1 + 44, y - tr, xj2 - 44, y + tr, 'EQUIP-DETAIL'); a.rect(x0, y - 40, x0 + 8, y + 40, 'EQUIP-DETAIL'); a.rect(x0 + L - 8, y - 40, x0 + L, y + 40, 'EQUIP-DETAIL');
      a.log('Added the two bolting flanges, the fork yokes, the cross spiders with their caps and the hollow tube (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic spoked flywheel',
    desc: (v) => `Cast flywheel, ${v.D} mm across, standing with its axis to the front: a heavy rim, ${v.ns} spokes, a hub with a bore and a key slot, and six bolt heads on a hub flange.`,
    vs: [[200, 5], [280, 6], [360, 6], [500, 8]].map(([D, ns]) => { const wr = D * 0.16; return V(`${D} mm, ${ns} spokes`, D, wr * 1.3 + 8, D, { D, ns, wr }); }),
    build: (a, v) => {
      const { D, ns, wr } = v, R = D / 2, cx = a.cx, zc = a.Z0 + R, y0 = a.YF + 8, y1 = y0 + wr * 1.3, hr = R * 0.2, rw = R * 0.18;
      ring(a, 'y', cx, zc, y0 + wr * 0.15, y0 + wr * 1.15, R - rw, R, 64); ring(a, 'y', cx, zc, y0 + wr * 0.15, y0 + wr * 1.15, R - rw * 0.4, R, 64);
      ring(a, 'y', cx, zc, y0 + wr * 0.2, y0 + wr * 1.05, hr * 0.32, hr, 28); ring(a, 'y', cx, zc, a.YF, y1, hr * 0.32, hr * 0.6, 28);
      for (let i = 0; i < ns; i++) { const th = (TAU * i) / ns + 0.2; bar(a, 'y', [cx + hr * 0.8 * m.cos(th), zc + hr * 0.8 * m.sin(th)], [cx + (R - rw * 0.7) * m.cos(th), zc + (R - rw * 0.7) * m.sin(th)], R * 0.09, y0 + wr * 0.35, y0 + wr * 0.95, false); }
      for (let i = 0; i < 6; i++) { const th = (TAU * i) / 6; a.ycyl(a.YF, y0 + wr * 0.2, cx + hr * 0.78 * m.cos(th), zc + hr * 0.78 * m.sin(th), R * 0.025, 8); }
      a.box(cx - hr * 0.1, a.YF, zc + hr * 0.3, cx + hr * 0.1, y1, zc + hr * 0.42);
      a.outline(); a.rect(cx - R, y0 + wr * 0.15, cx + R, y0 + wr * 1.15, 'EQUIP-DETAIL'); a.rect(cx - hr, a.YF, cx + hr, y1, 'EQUIP-DETAIL');
      a.log('Added the rim, the spokes, the hub with its bore, the key slot and the flange bolt heads (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic dry clutch assembly',
    desc: (v) => `Single plate dry clutch, ${v.D} mm across, standing with its axis to the front: a flywheel face at the back, a friction disc with linings and a splined hub, a pressure plate, and a cover with ${v.na} spring arms bolted on with six bolt heads.`,
    vs: [180, 200, 225, 240].map((D) => V(`${D} mm`, D + 20, 62, D + 20, { D, na: 9 })),
    build: (a, v) => {
      const { D, na } = v, R = D / 2, cx = a.cx, zc = a.Z0 + R + 10, y1 = a.YB, fw = 12;
      ring(a, 'y', cx, zc, y1 - fw, y1, R * 0.12, R + 10, 64); ring(a, 'y', cx, zc, y1 - fw - 3, y1 - fw, R * 0.5, R * 0.97, 56);
      ring(a, 'y', cx, zc, y1 - fw - 10, y1 - fw - 3, R * 0.2, R * 0.94, 56); ring(a, 'y', cx, zc, y1 - fw - 13, y1 - fw - 10, R * 0.55, R * 0.95, 56);
      ring(a, 'y', cx, zc, y1 - fw - 24, y1 - fw - 13, R * 0.16, R * 0.28, 24, 0, TAU);
      for (let i = 0; i < 10; i++) { const th = (TAU * i) / 10; a.ycyl(y1 - fw - 14, y1 - fw - 11, cx + R * 0.78 * m.cos(th), zc + R * 0.78 * m.sin(th), 3, 8); }
      ring(a, 'y', cx, zc, y1 - fw - 30, y1 - fw - 20, R * 0.86, R + 9, 56);
      for (let i = 0; i < na; i++) { const th = (TAU * i) / na + 0.15; bar(a, 'y', [cx + R * 0.16 * m.cos(th), zc + R * 0.16 * m.sin(th)], [cx + R * 0.88 * m.cos(th), zc + R * 0.88 * m.sin(th)], R * 0.07, y1 - fw - 36, y1 - fw - 26, false); }
      ring(a, 'y', cx, zc, y1 - fw - 36, y1 - fw - 26, R * 0.12, R * 0.22, 18); ring(a, 'y', cx, zc, y1 - fw - 36, y1 - fw - 26, R * 0.84, R * 0.92, 56);
      for (let i = 0; i < 6; i++) { const th = (TAU * i) / 6 + 0.1; a.ycyl(y1 - fw - 36 - 4, y1 - fw - 26, cx + (R + 1) * m.cos(th), zc + (R + 1) * m.sin(th), 4.5, 8); }
      a.outline(); a.rect(cx - R - 9, y1 - fw - 30, cx + R + 9, y1 - fw - 20, 'EQUIP-DETAIL'); a.rect(cx - R * 0.28, y1 - fw - 36, cx + R * 0.28, y1 - fw, 'EQUIP-DETAIL');
      a.log('Added the flywheel face, the friction disc with linings and hub, the pressure plate, the cover with its spring arms and the bolt heads (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic spring belt tensioner',
    desc: (v) => `Spring loaded belt tensioner with a ${v.pd} mm idler pulley on a ${v.arm} mm arm: a round pivot housing on a base plate, a coil spring round the pivot, a flat arm and a flanged idler pulley on a bolt.`,
    vs: [[50, 70], [60, 80], [70, 95], [90, 110]].map(([pd, arm]) => { const th = 25 * m.PI / 180; return V(`${pd} mm idler, ${arm} mm arm`, 22 + arm * m.cos(th) + pd / 2 + 4, 44, 22 + m.max(22, arm * m.sin(th) + pd / 2 + 4), { pd, arm }); }),
    build: (a, v) => {
      const { pd, arm } = v, th = 25 * m.PI / 180, px = a.X0 + 22, pz = a.Z0 + 22, y0 = a.YF, qx = px + arm * m.cos(th), qz = pz + arm * m.sin(th), yp = y0 + 6;
      a.box(a.X0, y0, a.Z0, a.X0 + 44, y0 + 6, a.Z0 + 44);
      ring(a, 'y', px, pz, yp, yp + 22, 8, 20, 28); coil(a, 'y', px, pz, yp + 2, yp + 20, 21.5, 1.6, 5, 6, 10);
      bar(a, 'y', [px, pz], [qx, qz], 14, yp + 22, yp + 30, true);
      a.ycyl(yp + 22, yp + 40, qx, qz, 5, 12);
      ring(a, 'y', qx, qz, yp + 30, yp + 40, 8, pd / 2, 36); ring(a, 'y', qx, qz, yp + 30, yp + 32, pd / 2, pd / 2 + 4, 36); ring(a, 'y', qx, qz, yp + 38, yp + 40, pd / 2, pd / 2 + 4, 36);
      a.ycyl(yp + 40, yp + 44, qx, qz, 8, 6);
      a.outline(); a.circ(px, 0, 0.01, 'EQUIP-DETAIL'); a.rect(a.X0, y0, a.X0 + 44, y0 + 6, 'EQUIP-DETAIL'); a.rect(qx - pd / 2 - 4, yp + 30, qx + pd / 2 + 4, yp + 40, 'EQUIP-DETAIL');
      a.log('Added the base plate, the pivot housing with its coil spring, the arm and the flanged idler pulley (plan and 3D).');
    } }),
  fam({ cat: 'machine/transmission', title: 'Generic taper bush hub',
    desc: (v) => `Taper bush and hub for a ${v.d} mm shaft, lying along its length: a round hub with a flange disc, a split taper bush in its bore with a bush flange, three cap screws and a key slot in the bore.`,
    vs: [25, 35, 45, 60].map((d) => V(`${d} mm bore`, d * 1.2 + 14, d * 4.4, d * 4.4, { d })),
    build: (a, v) => {
      const { d } = v, y = a.cy, zc = a.Z0 + a.H / 2, x0 = a.X0, Lh = d * 1.2, Rh = d * 1.4, Rf = d * 2.2, ri = d / 2, Rb = d * 0.62;
      ring(a, 'x', y, zc, x0, x0 + Lh, d * 0.62, Rh, 40); ring(a, 'x', y, zc, x0, x0 + 8, d * 0.62, Rf, 48);
      ring(a, 'x', y, zc, x0 + Lh * 0.1, x0 + Lh + 14, ri, Rb, 32); ring(a, 'x', y, zc, x0 + Lh, x0 + Lh + 14, Rb, Rb + d * 0.45, 32);
      for (let i = 0; i < 3; i++) { const th = (TAU * i) / 3 + 0.4; a.xcyl(x0 + Lh + 14, x0 + Lh + 14 + 4, y + (Rb + d * 0.22) * m.cos(th), zc + (Rb + d * 0.22) * m.sin(th), d * 0.1, 8); }
      for (let i = 0; i < 6; i++) { const th = (TAU * i) / 6; a.xcyl(x0 + 8, x0 + 10, y + Rf * 0.8 * m.cos(th), zc + Rf * 0.8 * m.sin(th), d * 0.08, 8); }
      a.box(x0 + Lh * 0.1, y - 3, zc + ri - 0.5, x0 + Lh + 14, y + 3, zc + ri + 2);
      a.outline(); a.rect(x0, y - Rh, x0 + Lh, y + Rh, 'EQUIP-DETAIL'); a.rect(x0, y - Rf, x0 + 8, y + Rf, 'EQUIP-DETAIL'); a.rect(x0 + Lh, y - Rb - d * 0.45, x0 + Lh + 14, y + Rb + d * 0.45, 'EQUIP-DETAIL');
      a.log('Added the hub with its flange disc, the taper bush with its flange, the three cap screws and the key (plan and 3D).');
    } }),
];

// ============================================================================================= FRAMES
const frames = [
  fam({ cat: 'machine/frames', title: 'Generic bearing end cover',
    desc: (v) => `Bearing end cover for a ${v.D} mm housing, standing with its axis to the front: a round flange with ${v.nb} bolt heads, a spigot ring behind, a raised front boss with a shaft hole and a seal ring.`,
    vs: [[80, 4], [100, 6], [125, 6], [160, 8], [200, 8]].map(([D, nb]) => V(`${D} mm flange, ${nb} bolts`, D, 30, D, { D, nb })),
    build: (a, v) => {
      const { D, nb } = v, R = D / 2, cx = a.cx, zc = a.Z0 + R, y0 = a.YF;
      ring(a, 'y', cx, zc, y0 + 3, y0 + 10, R * 0.18, R * 0.34, 32); ring(a, 'y', cx, zc, y0, y0 + 3, R * 0.2, R * 0.28, 32); ring(a, 'y', cx, zc, y0 + 10, y0 + 20, R * 0.18, R, 64); ring(a, 'y', cx, zc, y0 + 20, y0 + 30, R * 0.6, R * 0.8, 56);
      for (let i = 0; i < nb; i++) { const th = (TAU * i) / nb + 0.2; const bx = cx + R * 0.82 * m.cos(th), bz = zc + R * 0.82 * m.sin(th); a.ycyl(y0 + 6, y0 + 10, bx, bz, R * 0.06, 8); }
      a.outline(); a.rect(cx - R, y0 + 10, cx + R, y0 + 20, 'EQUIP-DETAIL'); a.rect(cx - R * 0.8, y0 + 20, cx + R * 0.8, y0 + 30, 'EQUIP-DETAIL'); a.rect(cx - R * 0.34, y0, cx + R * 0.34, y0 + 10, 'EQUIP-DETAIL');
      a.log('Added the round flange with bolt heads, the spigot ring, the raised boss and the seal ring (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic welded lifting lug',
    desc: (v) => `Welded lifting lug with a ${v.rh * 2} mm eye hole: a square base plate with four bolt holes, a lug plate with a round top and a hole, and two triangular gussets.`,
    vs: [[30, 12, 10, 120], [40, 17, 14, 150], [55, 25, 20, 200], [75, 35, 30, 260]].map(([R, rh, tl, B]) => { const tb = m.round(B * 0.08); return V(`${rh * 2} mm eye hole`, B, B, tb + R * 2.2, { R, rh, tl, B, tb }); }),
    build: (a, v) => {
      const { R, rh, tl, B, tb } = v, cx = a.cx, y = a.cy, zc = a.Z0 + tb + R * 1.2, hh = B * 0.37, hx = B * 0.37;
      plateHoles(a, a.X0, a.YF, a.X1, a.YB, a.Z0, a.Z0 + tb, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => ({ x: cx + sx * hx, y: y + sy * hh, rx: B * 0.05, ry: B * 0.05 })), 4, 'z');
      plateHoles(a, cx - R, a.Z0 + tb, cx + R, zc, y - tl / 2, y + tl / 2, [{ x: cx, y: zc, rx: rh, ry: rh }], 6, 'y'); ring(a, 'y', cx, zc, y - tl / 2, y + tl / 2, rh, R, 32, 0, m.PI);
      for (const s of [-1, 1]) prismX(a, [[y + s * tl / 2, a.Z0 + tb], [y + s * (tl / 2 + B * 0.2), a.Z0 + tb], [y + s * tl / 2, a.Z0 + tb + R * 0.55]].map(([yy, zz]) => [yy, zz]), cx - R * 0.35, cx + R * 0.35);
      a.rect(a.X0, a.YF, a.X1, a.YB); a.rect(cx - R, y - tl / 2, cx + R, y + tl / 2, 'EQUIP-DETAIL'); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.circ(cx + sx * hx, y + sy * hh, B * 0.05, 'EQUIP-DETAIL');
      a.log('Added the base plate with its bolt holes, the lug plate with the eye hole and the two gussets (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic portal gantry frame',
    desc: (v) => `Portal gantry frame, ${v.S} mm between the posts and ${v.H} mm high: two square tube posts on foot beams with four casters, knee gussets, an I beam across the top and a hoist trolley with a chain and a hook block.`,
    vs: [[1200, 1500, 60], [1800, 1800, 80], [2400, 2200, 100], [3000, 2500, 120]].map(([S, H, t]) => V(`${S} mm span, ${H} mm high`, S + t + 300, S * 0.45 + 200, H, { S, H, t })),
    build: (a, v) => {
      const { S, H, t } = v, cx = a.cx, y = a.cy, cs = 90, bh = t * 2, zb = a.Z1 - bh, fl = a.D;
      for (const s of [-1, 1]) {
        const lx = cx + s * S / 2;
        a.box(lx - t / 2, a.YF, a.Z0 + cs, lx + t / 2, a.YB, a.Z0 + cs + t); a.box(lx - t / 2, y - t / 2, a.Z0 + cs + t, lx + t / 2, y + t / 2, zb);
        for (const yy of [a.YF + 40, a.YB - 40]) a.caster(lx, yy, cs);
        prismY(a, [[lx - s * t / 2, zb], [lx - s * (t / 2 + S * 0.1), zb], [lx - s * t / 2, zb - S * 0.1]], y - 5, y + 5);
        prismX(a, [[a.YF + 40, a.Z0 + cs + t], [y - t / 2, a.Z0 + cs + t], [y - t / 2, a.Z0 + cs + t + t * 2.5]], lx - 4, lx + 4);
      }
      a.box(a.X0, y - 6, zb + bh * 0.1, a.X1, y + 6, zb + bh * 0.9); a.box(a.X0, y - t * 0.9, zb + bh * 0.8, a.X1, y + t * 0.9, a.Z1); a.box(a.X0, y - t * 0.9, zb, a.X1, y + t * 0.9, zb + bh * 0.2);
      const tx = cx + S * 0.12; a.box(tx - 70, y - t * 0.9 - 12, zb - 50, tx + 70, y + t * 0.9 + 12, zb); a.xcyl(tx - 60, tx + 60, y - t * 0.9 - 6, zb + 10, 14, 10); a.xcyl(tx - 60, tx + 60, y + t * 0.9 + 6, zb + 10, 14, 10);
      a.cyl(tx, y, zb - 50 - H * 0.12, zb - 50, 6, 8); a.box(tx - 35, y - 20, zb - 50 - H * 0.12 - 70, tx + 35, y + 20, zb - 50 - H * 0.12); sweepArc(a, tx, y, zb - 50 - H * 0.12 - 70 - 28, 28, 7, m.PI * 0.2, m.PI * 1.8, 20, 8);
      a.rect(a.X0, a.YF, a.X1, a.YB, 'EQUIP-DETAIL'); for (const s of [-1, 1]) a.rect(cx + s * S / 2 - t / 2, a.YF, cx + s * S / 2 + t / 2, a.YB); a.rect(a.X0, y - t * 0.9, a.X1, y + t * 0.9, 'EQUIP-HIDDEN');
      a.log('Added the posts on foot beams with casters, the knee gussets, the top I beam and the hoist trolley with its hook block (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic forklift skid base',
    desc: (v) => `Welded machine skid ${v.L} mm by ${v.W} mm: two channel runners, cross members, two open fork pockets, a deck plate with ${v.nh} bolt holes and four lifting lugs at the corners.`,
    vs: [[1000, 600], [1200, 800], [1500, 900], [2000, 1000]].map(([L, W]) => V(`${L} mm x ${W} mm`, L, W, 150, { L, W, nh: 8 })),
    build: (a, v) => {
      const { L, W } = v, X0 = a.X0, X1 = a.X1, y0 = a.YF, y1 = a.YB, zt = a.Z0 + 110, cx = a.cx, ch = 100;
      for (const [ya, yb, s] of [[y0, y0 + 80, 1], [y1 - 80, y1, -1]]) { a.box(X0, s > 0 ? ya : yb - 6, a.Z0, X1, s > 0 ? ya + 6 : yb, zt); a.box(X0, ya, a.Z0, X1, yb, a.Z0 + 8); a.box(X0, ya, zt - 8, X1, yb, zt); }
      for (const f of [0.1, 0.9]) { const x = X0 + L * f; a.box(x - 30, y0 + 80, a.Z0, x + 30, y1 - 80, zt); }
      for (const f of [0.3, 0.7]) { const x = X0 + L * f; a.box(x - 80, y0 + 80, a.Z0, x - 74, y1 - 80, zt); a.box(x + 74, y0 + 80, a.Z0, x + 80, y1 - 80, zt); a.box(x - 80, y0 + 80, zt - 8, x + 80, y1 - 80, zt); a.box(x - 80, y0 + 80, a.Z0, x + 80, y1 - 80, a.Z0 + 8); }
      const hs = []; for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.15, 0.85]) hs.push({ x: X0 + L * fx, y: y0 + W * fy, rx: 11, ry: 11 }); hs.splice(4, 0); hs.length = 6; hs.push({ x: X0 + L * 0.2, y: y0 + W * 0.5, rx: 11, ry: 11 }, { x: X0 + L * 0.8, y: y0 + W * 0.5, rx: 11, ry: 11 });
      plateHoles(a, X0, y0, X1, y1, zt, zt + 10, hs, 4, 'z');
      for (const [lx, ly] of [[X0 + 45, y0 + 45], [X1 - 45, y0 + 45], [X0 + 45, y1 - 45], [X1 - 45, y1 - 45]]) { a.box(lx - 22, ly - 6, zt + 10, lx + 22, ly + 6, zt + 24); ring(a, 'y', lx, zt + 24, ly - 6, ly + 6, 10, 22, 14, 0, m.PI); }
      a.rect(X0, y0, X1, y1); for (const h of hs) a.circ(h.x, h.y, 11, 'EQUIP-DETAIL'); for (const f of [0.3, 0.7]) a.rect(X0 + L * f - 80, y0 + 80, X0 + L * f + 80, y1 - 80, 'EQUIP-HIDDEN');
      a.log('Added the channel runners, the cross members, the two fork pockets, the bolt-hole deck and the lifting lugs (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic C frame press body',
    desc: (v) => `C frame press body for about ${v.tn} tonnes: a heavy plate column with an upper arm and a lower bed arm, a base foot, a hydraulic cylinder on the upper arm with a rod and a ram platen, and a die plate on the bed.`,
    vs: [[10, 1], [20, 1.3], [40, 1.7], [80, 2.2]].map(([tn, s]) => V(`${tn} tonne`, 430 * s, 170 * s, 900 * s, { tn, s })),
    build: (a, v) => {
      const { s } = v, y = a.cy, x0 = a.X0, z0 = a.Z0, th = 170 * s, y0 = y - th / 2, y1 = y + th / 2, W = a.W;
      a.box(x0, y0 - 20 * s, z0, x0 + W * 0.92, y1 + 20 * s, z0 + 60 * s); a.box(x0, y0, z0 + 60 * s, x0 + 110 * s, y1, z0 + 700 * s); a.box(x0, y0, z0 + 500 * s, x0 + W * 0.97, y1, z0 + 700 * s);
      a.box(x0 + 40 * s, y0, z0 + 60 * s, x0 + W * 0.7, y1, z0 + 150 * s); a.box(x0 + 110 * s, y0, z0 + 60 * s, x0 + 330 * s, y1, z0 + 250 * s);
      prismY(a, [[x0 + 110 * s, z0 + 250 * s], [x0 + 190 * s, z0 + 250 * s], [x0 + 110 * s, z0 + 330 * s]], y0, y1); prismY(a, [[x0 + 110 * s, z0 + 500 * s], [x0 + 190 * s, z0 + 500 * s], [x0 + 110 * s, z0 + 420 * s]], y0, y1);
      const cx = x0 + W * 0.77; a.cyl(cx, y, z0 + 700 * s, z0 + 880 * s, 75 * s, 28); a.cyl(cx, y, z0 + 880 * s, z0 + 900 * s, 55 * s, 24); ring(a, 'z', cx, y, z0 + 700 * s, z0 + 740 * s, 75 * s, 90 * s, 28);
      a.cyl(cx, y, z0 + 380 * s, z0 + 500 * s, 28 * s, 16); a.box(cx - 60 * s, y - 55 * s, z0 + 350 * s, cx + 60 * s, y + 55 * s, z0 + 380 * s); a.box(cx - 90 * s, y - 70 * s, z0 + 250 * s, cx + 90 * s, y + 70 * s, z0 + 280 * s);
      a.rect(x0, y0 - 20 * s, x0 + W * 0.92, y1 + 20 * s); a.rect(x0, y0, x0 + 110 * s, y1, 'EQUIP-DETAIL'); a.circ(cx, y, 75 * s, 'EQUIP-DETAIL'); a.rect(cx - 90 * s, y - 70 * s, cx + 90 * s, y + 70 * s, 'EQUIP-DETAIL');
      a.log('Added the plate column, the upper arm and bed arm, the base foot, the hydraulic cylinder with ram platen and the die plate (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic wall pivot arm bracket',
    desc: (v) => `Wall mounted pivot arm, ${v.L} mm long: a wall plate with four bolt holes, a vertical pivot pin with two knuckles, a square tube arm reaching to the front, a diagonal brace and an end plate with four holes.`,
    vs: [300, 450, 600, 800].map((L) => V(`${L} mm arm`, 220, L + 8, 300, { L })),
    build: (a, v) => {
      const { L } = v, cx = a.cx, yb = a.YB, zc = a.Z0 + 190, tw = 40;
      plateHoles(a, cx - 90, a.Z0 + 10, cx + 90, a.Z0 + 290, yb - 8, yb, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ x: cx + sx * 62, y: a.Z0 + 150 + sz * 105, rx: 9, ry: 9 })), 4, 'y');
      a.box(cx - 25, yb - 8 - 40, a.Z0 + 40, cx + 25, yb - 8, a.Z0 + 60); a.box(cx - 25, yb - 8 - 40, a.Z0 + 240, cx + 25, yb - 8, a.Z0 + 260); a.cyl(cx, yb - 8 - 25, a.Z0 + 40, a.Z0 + 260, 11, 12);
      a.box(cx - tw / 2, a.YF + 10, zc - tw / 2, cx + tw / 2, yb - 8 - 25, zc + tw / 2); a.cyl(cx, yb - 8 - 25, zc - 25, zc + 25, 22, 16);
      bar(a, 'x', [yb - 8 - 25 - L * 0.55, zc - tw / 2], [yb - 8 - 40, a.Z0 + 30], 22, cx - 7, cx + 7, false);
      plateHoles(a, cx - 60, a.Z0 + 120, cx + 60, a.Z0 + 260, a.YF, a.YF + 10, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ x: cx + sx * 38, y: zc + sz * 38 + 0, rx: 6, ry: 6 })), 4, 'y');
      a.rect(cx - 90, yb - 8, cx + 90, yb); a.rect(cx - tw / 2, a.YF + 10, cx + tw / 2, yb - 33, 'EQUIP-DETAIL'); a.rect(cx - 60, a.YF, cx + 60, a.YF + 10); a.circ(cx, yb - 33, 22, 'EQUIP-DETAIL');
      a.log('Added the wall plate, the pivot pin with knuckles, the square tube arm, the brace and the end plate (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic shaft support block',
    desc: (v) => `Shaft support block for a ${v.d} mm round shaft, standing with the shaft to the front: a flat foot with two bolt slots, a body with a bore, a clamp screw across the top and a shaft stub through the bore.`,
    vs: [12, 16, 20, 25, 30].map((d) => V(`${d} mm shaft`, d * 4.4, d * 2.1, d * 3.2, { d })),
    build: (a, v) => {
      const { d } = v, cx = a.cx, y = a.cy, zc = a.Z0 + d * 1.8, bd = d * 1.1;
      plateHoles(a, a.X0, y - bd / 2, a.X1, y + bd / 2, a.Z0, a.Z0 + d * 0.4, [{ x: cx - d * 1.7, y, rx: d * 0.34, ry: d * 0.17 }, { x: cx + d * 1.7, y, rx: d * 0.34, ry: d * 0.17 }], 4, 'z');
      plateHoles(a, cx - d * 1.4, a.Z0 + d * 0.4, cx + d * 1.4, a.Z1, y - bd / 2, y + bd / 2, [{ x: cx, y: zc, rx: d / 2, ry: d / 2 }], 8, 'y');
      a.ycyl(a.YF, a.YB, cx, zc, d / 2 * 0.97, 20); a.xcyl(cx - d * 1.4 - d * 0.5, cx + d * 1.4, y, zc + d * 1.0, d * 0.16, 10); a.xcyl(cx - d * 1.4 - d * 0.5, cx - d * 1.4 - d * 0.1, y, zc + d * 1.0, d * 0.3, 6);
      a.rect(a.X0, y - bd / 2, a.X1, y + bd / 2); a.rect(cx - d * 1.4, y - bd / 2, cx + d * 1.4, y + bd / 2, 'EQUIP-DETAIL'); a.circ(cx - d * 1.7, y, d * 0.17, 'EQUIP-DETAIL'); a.circ(cx + d * 1.7, y, d * 0.17, 'EQUIP-DETAIL'); a.line(a.X0, y, a.X1, y, 'EQUIP-HIDDEN');
      a.log('Added the slotted foot, the body with its bore, the clamp screw and the shaft stub (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic grouted leveling base plate',
    desc: (v) => `Machine base plate ${v.B} mm square and ${v.t} mm thick, grouted on a concrete pad: four ${v.d} mm anchor bolts with washers and nuts, and four jack screws with lock nuts in the corners.`,
    vs: [[200, 20, 12], [300, 25, 16], [400, 32, 20], [500, 40, 24]].map(([B, t, d]) => { const g = 30; return V(`${B} mm plate`, B + 40, B + 40, g + t + d * 0.2 + d * 0.8 + 25, { B, t, d, g }); }),
    build: (a, v) => {
      const { B, t, d, g } = v, cx = a.cx, y = a.cy, I = ISO[d], z1 = a.Z0 + g, z2 = z1 + t, ab = B * 0.36, jj = B * 0.44;
      a.box(a.X0, a.YF, a.Z0, a.X1, a.YB, z1 - 4); a.box(cx - B / 2, y - B / 2, z1, cx + B / 2, y + B / 2, z2);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bx = cx + sx * ab, by = y + sy * ab; a.cyl(bx, by, a.Z0, a.Z1 - 2, d / 2 * 0.95, 14); thread(a, bx, by, z2 + d, a.Z1 - 1, d / 2, d / 2 * 0.84, I.p, 14);
        ring(a, 'z', bx, by, z2, z2 + d * 0.2, d / 2 * 1.05, d * 1.05, 20); ring(a, 'z', bx, by, z2 + d * 0.2, z2 + d, d / 2 * 0.9, hexRo(I.af / 2), 18, 0);
        const jx = cx + sx * jj, jy = y + sy * jj; a.cyl(jx, jy, z1 - 3, z2 + 8, 6, 10); a.prism(hexPts(jx, jy, 14), z2 + 3, z2 + 8); a.prism(hexPts(jx, jy, 14), z1 - 6, z1 - 1);
      }
      a.rect(a.X0, a.YF, a.X1, a.YB, 'EQUIP-DETAIL'); a.rect(cx - B / 2, y - B / 2, cx + B / 2, y + B / 2); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.circ(cx + sx * ab, y + sy * ab, d, 'EQUIP-DETAIL'); a.circ(cx + sx * jj, y + sy * jj, 7, 'EQUIP-DETAIL'); }
      a.log('Added the grout pad, the base plate, the four anchor bolts with washers and nuts and the four jack screws (plan and 3D).');
    } }),
  fam({ cat: 'machine/frames', title: 'Generic machine bed with prismatic ways',
    desc: (v) => `Machine bed ${v.L} mm long: two pedestals with front doors and leveling feet, a bed casting on top, a flat way and a V way along the front and back, a toothed rack along the front edge and a headstock block with a spindle nose.`,
    vs: [600, 900, 1200, 1500].map((L) => V(`${L} mm`, L, 420, 1000, { L })),
    build: (a, v) => {
      const { L } = v, X0 = a.X0, X1 = a.X1, y0 = a.YF, y1 = a.YB, y = a.cy, zb = a.Z0 + 700;
      for (const xs of [[X0, X0 + 220], [X1 - 220, X1]]) { a.box(xs[0], y0 + 20, a.Z0 + 40, xs[1], y1 - 20, zb); a.box(xs[0] + 14, y0 + 10, a.Z0 + 80, xs[1] - 14, y0 + 20, zb - 40); a.xcyl(xs[1] - 36, xs[1] - 30, y0 + 6, a.Z0 + 400, 5, 6); for (const [fx, fy] of [[xs[0] + 30, y0 + 40], [xs[1] - 30, y0 + 40], [xs[0] + 30, y1 - 40], [xs[1] - 30, y1 - 40]]) { a.cyl(fx, fy, a.Z0, a.Z0 + 40, 14, 10); a.cyl(fx, fy, a.Z0 + 32, a.Z0 + 40, 22, 10); } }
      a.box(X0 + 20, y0, zb, X1 - 20, y1, zb + 100); a.box(X0 + 20, y0 + 30, zb + 100, X1 - 20, y0 + 70, zb + 118);
      prismX(a, [[y0 + 140, zb + 100], [y0 + 190, zb + 100], [y0 + 175, zb + 135], [y0 + 155, zb + 135]], X0 + 20, X1 - 20); a.box(X0 + 20, y1 - 80, zb + 100, X1 - 20, y1 - 30, zb + 118);
      const n = m.floor((L - 440) / 14); for (let i = 0; i < n; i++) a.box(X0 + 220 + i * 14, y0 - 0, zb + 28, X0 + 220 + i * 14 + 8, y0 + 8, zb + 64);
      a.box(X0 + 20, y0 + 20, zb + 118, X0 + 300, y1 - 20, zb + 290); a.box(X0 + 20, y0 + 20, zb + 290, X0 + 300, y1 - 140, zb + 300); a.xcyl(X0 + 300, X0 + 360, y, zb + 205, 52, 22); ring(a, 'x', y, zb + 205, X0 + 360, X0 + 392, 28, 60, 22);
      a.rect(X0, y0, X1, y1); a.rect(X0 + 220, y0 + 140, X1 - 220, y0 + 190, 'EQUIP-DETAIL'); a.rect(X0 + 20, y0 + 20, X0 + 300, y1 - 20, 'EQUIP-DETAIL'); a.line(X0 + 20, y1 - 80, X1 - 20, y1 - 80, 'EQUIP-DETAIL');
      a.log('Added the two pedestals with doors and feet, the bed casting, the flat and V ways, the rack and the headstock with its spindle nose (plan and 3D).');
    } }),
];

// ============================================================================================= MECHANISMS
const hull2 = (pts) => { const p = [...pts].sort((u, w) => u[0] - w[0] || u[1] - w[1]), cr = (o, a2, b) => (a2[0] - o[0]) * (b[1] - o[1]) - (a2[1] - o[1]) * (b[0] - o[0]), lo = [], up = []; for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); } for (const q of [...p].reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); } return lo.slice(0, -1).concat(up.slice(0, -1)); };
/** a back plate standing on a foot slab: the mechanism sits on the front of it */
const panelBase = (a) => { a.box(a.X0, a.YF, a.Z0, a.X1, a.YB, a.Z0 + 14); a.box(a.X0, a.YB - 8, a.Z0, a.X1, a.YB, a.Z1); };
const mechanisms = [
  fam({ cat: 'machine/mechanisms', title: 'Generic Geneva drive',
    desc: (v) => `Geneva drive with ${v.N} slots on a back plate: a driver wheel with a lock disc, an arm and a pin, and a ${v.N} arm slotted star wheel, each on a shaft through the plate.`,
    vs: [4, 5, 6, 8].map((N) => { const ca = 30, C = ca / m.sin(m.PI / N), R = C * m.cos(m.PI / N) + 6; return V(`${N} slots`, 41 + C + R + 6, 30, 14 + 2 * m.max(R, 35) + 8, { N, ca, C, R }); }),
    build: (a, v) => {
      const { N, ca, C, R } = v, zc = a.Z0 + 14 + m.max(R, 35) + 4, x1 = a.X0 + 41, x2 = x1 + C, y1 = a.YB - 8, y0 = y1 - 8;
      panelBase(a);
      a.ycyl(y0 - 4, y1, x1, zc, 5, 12); ring(a, 'y', x1, zc, y0, y1, 0, ca * 0.9, 36); bar(a, 'y', [x1, zc], [x1 + ca * m.cos(0.7), zc + ca * m.sin(0.7)], 10, y0 - 4, y0, true); a.ycyl(y0 - 12, y0, x1 + ca * m.cos(0.7), zc + ca * m.sin(0.7), 4, 10);
      ring(a, 'y', x2, zc, y0, y1, 0, 11, 20); a.ycyl(y0 - 4, y1, x2, zc, 5, 12);
      for (let i = 0; i < N; i++) { const th = (TAU * (i + 0.5)) / N; bar(a, 'y', [x2, zc], [x2 + R * m.cos(th), zc + R * m.sin(th)], 2 * R * m.sin(m.PI / N) * 0.6, y0, y1, false); }
      a.rect(a.X0, a.YB - 8, a.X1, a.YB); a.circ(x1, 0, 0.01, 'EQUIP-DETAIL'); a.rect(x1 - ca * 0.9, y0, x1 + ca * 0.9, y1, 'EQUIP-DETAIL'); a.rect(x2 - R, y0, x2 + R, y1, 'EQUIP-DETAIL'); a.rect(a.X0, a.YF, a.X1, a.YF + 14, 'EQUIP-DETAIL');
      a.log('Added the back plate and foot, the driver wheel with lock disc, arm and pin, and the slotted star wheel (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic scotch yoke',
    desc: (v) => `Scotch yoke with ${v.s} mm stroke on a back plate: a crank disc with a pin, a rectangular yoke frame the pin slides in, a rod to a guide block and a nut-capped rod end.`,
    vs: [40, 60, 80, 120].map((s) => { const c = s / 2, left = c + 14, ht = 2 * (c + 5 + 4 + 8) + 14 + 4; return V(`${s} mm stroke`, left + c * 0.825 + 16 + 2.4 * s + 14, 38, ht, { s, c }); }),
    build: (a, v) => {
      const { s, c } = v, zc = a.Z0 + 14 + (c + 17) + 2, x1 = a.X0 + c + 14, yb = a.YB - 8, ph = 0.6, px = x1 + c * m.cos(ph), pz = zc + c * m.sin(ph), t = 8, pr = 5, fx0 = px - (pr + 3 + t), fx1 = px + (pr + 3 + t), ih = 2 * c + 2 * pr + 4;
      panelBase(a); ring(a, 'y', x1, zc, yb - 8, yb, 0, c + 14, 40); a.ycyl(yb - 4, yb, x1, zc, 6, 10); a.ycyl(yb - 26, yb - 8, px, pz, pr, 12);
      a.frame(fx0, zc - ih / 2 - t, fx1, zc + ih / 2 + t, yb - 24, yb - 14, t);
      a.xcyl(fx1, fx1 + 2.4 * s, yb - 19, zc, 6, 12); a.box(fx1 + 0.8 * s, yb - 30, zc - 26, fx1 + 1.4 * s, yb - 8, zc + 26); a.xcyl(fx1 + 2.4 * s, fx1 + 2.4 * s + 10, yb - 19, zc, 9, 6);
      a.rect(a.X0, a.YB - 8, a.X1, a.YB); a.rect(x1 - c - 14, yb - 8, x1 + c + 14, yb, 'EQUIP-DETAIL'); a.rect(fx0, yb - 24, fx1, yb - 14, 'EQUIP-DETAIL'); a.rect(fx1, yb - 22, fx1 + 2.4 * s + 10, yb - 16, 'EQUIP-DETAIL'); a.rect(a.X0, a.YF, a.X1, a.YF + 14, 'EQUIP-DETAIL');
      a.log('Added the back plate, the crank disc and pin, the yoke frame, the rod, the guide block and the rod end nut (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic parallel pneumatic gripper',
    desc: (v) => `Parallel pneumatic gripper, ${v.W} mm wide, hanging from its top face: a rectangular body with two mounting screws and two air ports, two sliding jaw blocks and a finger plate on each jaw.`,
    vs: [50, 70, 100, 140].map((W) => V(`${W} mm body`, W, W * 0.5, W * 0.95, { W })),
    build: (a, v) => {
      const { W } = v, cx = a.cx, y = a.cy, D = a.D, zb = a.Z0 + 0.45 * W;
      a.box(cx - W / 2, y - D / 2, zb, cx + W / 2, y + D / 2, a.Z1); a.box(cx - W / 2 + 2, y - D / 2 - 1.5, zb + 0.14 * W, cx + W / 2 - 2, y - D / 2, zb + 0.4 * W);
      for (const s of [-1, 1]) {
        a.box(cx + (s > 0 ? 0.2 * W : -0.5 * W), y - D / 2 + 3, a.Z0 + 0.2 * W, cx + (s > 0 ? 0.5 * W : -0.2 * W), y + D / 2 - 3, zb); a.box(cx + (s > 0 ? 0.2 * W : -0.3 * W), y - D / 2 + 3, a.Z0, cx + (s > 0 ? 0.3 * W : -0.2 * W), y + D / 2 - 3, a.Z0 + 0.2 * W);
        a.xcyl(cx + s * W * 0.5, cx + s * (W * 0.5 + W * 0.04), y, a.Z1 - 0.2 * W, W * 0.05, 10); a.cyl(cx + s * 0.34 * W, y - D * 0.1, a.Z0 + 0.2 * W - 1, a.Z0 + 0.2 * W, W * 0.04, 8);
      }
      a.rect(cx - W / 2, y - D / 2, cx + W / 2, y + D / 2); a.rect(cx - 0.5 * W, y - D / 2 + 3, cx - 0.2 * W, y + D / 2 - 3, 'EQUIP-DETAIL'); a.rect(cx + 0.2 * W, y - D / 2 + 3, cx + 0.5 * W, y + D / 2 - 3, 'EQUIP-DETAIL'); a.circ(cx - 0.24 * W, y, W * 0.045, 'EQUIP-DETAIL'); a.circ(cx + 0.24 * W, y, W * 0.045, 'EQUIP-DETAIL');
      a.log('Added the body with its air ports, the two sliding jaw blocks and the two finger plates (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic hydraulic bottle jack',
    desc: (v) => `Hydraulic bottle jack for about ${v.t} tonnes, ${v.H} mm closed: a square base, a round body with a collar, a ram with a saddle and a screw extension, a handle socket on the front and a release screw on the side.`,
    vs: [[2, 100, 180], [5, 125, 205], [10, 150, 235], [20, 190, 280]].map(([t, B, H]) => V(`${t} tonne`, B, B, H, { t, B, H })),
    build: (a, v) => {
      const { B, H } = v, cx = a.cx, cy = a.cy, rb = B * 0.3, z0 = a.Z0;
      a.box(a.X0, a.YF, z0, a.X1, a.YB, z0 + 0.07 * H); a.cyl(cx, cy, z0 + 0.07 * H, z0 + 0.62 * H, rb, 28); ring(a, 'z', cx, cy, z0 + 0.62 * H, z0 + 0.67 * H, rb * 0.7, rb * 1.1, 28);
      a.cyl(cx, cy, z0 + 0.67 * H, z0 + 0.84 * H, rb * 0.72, 24); a.cyl(cx, cy, z0 + 0.84 * H, z0 + 0.88 * H, rb * 0.95, 24); rodThread(a, cx, cy, z0 + 0.88 * H, a.Z1, rb * 0.3, rb * 0.09, 12);
      a.ycyl(a.YF + 1, cy - rb * 0.9, cx, z0 + 0.2 * H, 0.1 * B, 14); a.ycyl(a.YF, a.YF + 1.5, cx, z0 + 0.2 * H, 0.12 * B, 14);
      a.xcyl(cx + rb * 0.9, cx + rb * 1.5, cy, z0 + 0.12 * H, 0.05 * B, 10); a.xcyl(cx + rb * 1.5, cx + rb * 1.55, cy, z0 + 0.12 * H, 0.065 * B, 10);
      a.rect(a.X0, a.YF, a.X1, a.YB); a.circ(cx, cy, rb, 'EQUIP-DETAIL'); a.circ(cx, cy, rb * 0.95, 'EQUIP-DETAIL'); a.rect(cx - 0.1 * B, a.YF, cx + 0.1 * B, cy - rb, 'EQUIP-DETAIL');
      a.log('Added the base, the body with its collar, the ram with saddle and screw extension, the handle socket and the release screw (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic scissor lift mechanism',
    desc: (v) => `Scissor lift mechanism with ${v.n} stages, raised: two sides of crossed arms on cross pins, a base frame with a rail, a top platform and a hydraulic cylinder with a rod under the lowest stage.`,
    vs: [[2, 350], [3, 350], [4, 400], [5, 450]].map(([n, Lb]) => { const th = 35 * m.PI / 180; return V(`${n} stages, ${Lb} mm arms`, Lb * m.cos(th) + 160, 380, 40 + n * Lb * m.sin(th) + 18 + 14, { n, Lb }); }),
    build: (a, v) => {
      const { n, Lb } = v, th = 35 * m.PI / 180, hs = Lb * m.sin(th), run = Lb * m.cos(th), cx = a.cx, zb0 = a.Z0 + 40, xl = cx - run / 2, xr = cx + run / 2, aw = 36;
      for (const [ya, yb] of [[a.YF, a.YF + 30], [a.YB - 30, a.YB]]) { a.box(a.X0, ya, a.Z0, a.X1, yb, zb0); }
      a.box(a.X0 + 40, a.YF, a.Z0, a.X0 + 70, a.YB, zb0 - 10);
      for (let k = 0; k < n; k++) {
        const zk = zb0 + k * hs;
        for (const [ya, yb] of [[a.YF + 8, a.YF + 22], [a.YB - 22, a.YB - 8]]) { bar(a, 'y', [xl, zk], [xr, zk + hs], aw, ya, yb, true); bar(a, 'y', [xr, zk], [xl, zk + hs], aw, ya, yb, true); }
        for (const [px, pz] of [[cx, zk + hs / 2], [xl, zk + hs], [xr, zk + hs]]) a.ycyl(a.YF + 4, a.YB - 4, px, pz, 10, 10);
      }
      a.ycyl(a.YF + 4, a.YB - 4, xl, zb0, 10, 10); a.ycyl(a.YF + 4, a.YB - 4, xr, zb0, 10, 10);
      const zt = zb0 + n * hs + aw / 2; a.box(a.X0, a.YF, zt, a.X1, a.YB, zt + 14);
      a.tube([[xl + 30, a.cy, zb0 + 22], [cx - run * 0.12, a.cy, zb0 + hs * 0.62]], [24, 24], 14); a.tube([[cx - run * 0.12, a.cy, zb0 + hs * 0.62], [cx + run * 0.05, a.cy, zb0 + hs * 0.9]], [13, 13], 10);
      a.rect(a.X0, a.YF, a.X1, a.YB); a.rect(a.X0, a.YF, a.X1, a.YF + 30, 'EQUIP-DETAIL'); a.rect(a.X0, a.YB - 30, a.X1, a.YB, 'EQUIP-DETAIL'); a.line(xl, a.YF + 8, xl, a.YB - 8, 'EQUIP-HIDDEN'); a.line(xr, a.YF + 8, xr, a.YB - 8, 'EQUIP-HIDDEN');
      a.log('Added the base frame, the crossed arms on cross pins for each stage, the top platform and the hydraulic cylinder (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic worm screw jack',
    desc: (v) => `Worm screw jack, ${v.st} mm stroke: a square gear housing with round side covers and a bolting flange, a worm input shaft with a key out of the front, a guard tube, an exposed trapezoidal lifting screw and a top plate with four holes.`,
    vs: [[90, 150], [120, 250], [160, 300], [210, 400]].map(([S, st]) => V(`${S} mm housing, ${st} mm stroke`, S * 1.1, S * 1.45, S * 0.78 + st * 0.55 + 24 + st * 0.5, { S, st })),
    build: (a, v) => {
      const { S, st } = v, cx = a.cx, z0 = a.Z0, y1 = a.YB, y0 = y1 - S * 0.9, hh = S * 0.78, cy = (y0 + y1) / 2, ztop = a.Z1 - 24, rs = S * 0.16, gt = st * 0.5;
      a.box(cx - S / 2, y0, z0, cx + S / 2, y1, z0 + hh); a.box(cx - S * 0.55, y0, z0, cx + S * 0.55, y1, z0 + S * 0.08);
      for (const s of [-1, 1]) a.xcyl(s > 0 ? cx + S / 2 : cx - S * 0.55, s > 0 ? cx + S * 0.55 : cx - S / 2, cy, z0 + hh * 0.5, S * 0.3, 20);
      a.ycyl(a.YF, y0, cx, z0 + hh * 0.5, S * 0.1, 14); a.box(cx - 2.5, a.YF, z0 + hh * 0.5 + S * 0.09, cx + 2.5, a.YF + S * 0.25, z0 + hh * 0.5 + S * 0.12); ring(a, 'y', cx, z0 + hh * 0.5, y0 - 8, y0, S * 0.1, S * 0.17, 16);
      a.cyl(cx, cy, z0 + hh, z0 + hh + gt, S * 0.26, 20); ring(a, 'z', cx, cy, z0 + hh, z0 + hh + 6, S * 0.25, S * 0.3, 20);
      a.cyl(cx, cy, z0 + hh + gt, ztop, rs * 0.82, 14); thread(a, cx, cy, z0 + hh + gt, ztop, rs, rs * 0.82, S * 0.06, 40, 14);
      a.cyl(cx, cy, ztop, a.Z1, S * 0.3, 20); for (let i = 0; i < 4; i++) { const th = (TAU * i) / 4 + m.PI / 4; a.cyl(cx + S * 0.2 * m.cos(th), cy + S * 0.2 * m.sin(th), a.Z1 - 1, a.Z1, S * 0.03, 8); }
      a.rect(cx - S * 0.55, y0, cx + S * 0.55, y1); a.rect(cx - S * 0.1, a.YF, cx + S * 0.1, y0, 'EQUIP-DETAIL'); a.circ(cx, cy, S * 0.3, 'EQUIP-DETAIL'); a.circ(cx, cy, S * 0.26, 'EQUIP-DETAIL');
      a.log('Added the gear housing with its covers and flange, the worm input shaft with key, the guard tube, the lifting screw and the top plate (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic rack arbor press',
    desc: (v) => `Bench rack arbor press for about ${v.t} tonnes: a base plate with a round table and a hole, a column, a head with a vertical ram, a pinion housing on the side and a lever with a ball end.`,
    vs: [[1, 150], [2, 190], [3, 230], [5, 290]].map(([t, b]) => V(`${t} tonne`, b * 1.2, b * 0.8, b * 2.2, { t, b })),
    build: (a, v) => {
      const { b } = v, cx = a.X0 + b * 0.5, yb = a.YB, H = a.H, z0 = a.Z0, cy = a.cy;
      a.box(a.X0, a.YF, z0, a.X0 + b, yb, z0 + 0.07 * b); a.box(cx - 0.1 * b, yb - 0.22 * b, z0 + 0.07 * b, cx + 0.1 * b, yb, z0 + H - 0.38 * b);
      a.box(cx - 0.16 * b, yb - 0.5 * b, z0 + H - 0.5 * b, cx + 0.16 * b, yb, z0 + H - 0.14 * b); const ry = yb - 0.3 * b;
      a.cyl(cx, ry, z0 + 0.5 * b, z0 + H - 0.1 * b, 0.045 * b, 16); for (let i = 0; i < 4; i++) ring(a, 'z', cx, ry, z0 + H - 0.4 * b + i * 0.05 * b, z0 + H - 0.4 * b + i * 0.05 * b + 0.015 * b, 0.045 * b, 0.05 * b, 14);
      a.cyl(cx, ry, z0 + H - 0.14 * b, z0 + H, 0.08 * b, 20); a.cyl(cx, ry, z0 + 0.42 * b, z0 + 0.5 * b, 0.075 * b, 16);
      a.box(cx - 0.3 * b, ry - 0.3 * b, z0 + 0.28 * b, cx + 0.3 * b, ry + 0.3 * b, z0 + 0.36 * b); a.box(cx - 0.12 * b, yb - 0.3 * b, z0 + 0.07 * b, cx + 0.12 * b, yb - 0.2 * b, z0 + 0.28 * b);
      const px = cx + 0.16 * b, pz = z0 + H - 0.32 * b; a.xcyl(px, px + 0.1 * b, ry, pz, 0.1 * b, 18); bar(a, 'y', [px + 0.1 * b, pz], [px + 0.1 * b + 0.45 * b * m.cos(0.6), pz + 0.45 * b * m.sin(0.6)], 0.05 * b, ry - 0.025 * b, ry + 0.025 * b, true);
      a.ell(px + 0.1 * b + 0.45 * b * m.cos(0.6), ry, pz + 0.45 * b * m.sin(0.6), 0.045 * b, 0.045 * b, 0.045 * b, 10, 6);
      a.rect(a.X0, a.YF, a.X0 + b, yb); a.circ(cx, ry, 0.3 * b, 'EQUIP-DETAIL'); a.circ(cx, ry, 0.045 * b, 'EQUIP-DETAIL'); a.rect(cx - 0.16 * b, yb - 0.5 * b, cx + 0.16 * b, yb, 'EQUIP-DETAIL'); a.line(px + 0.1 * b, ry, px + 0.1 * b + 0.45 * b * m.cos(0.6), ry, 'EQUIP-DETAIL');
      a.log('Added the base plate, the column, the head with its ram, the table, the pinion housing and the lever with its ball end (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic draw latch',
    desc: (v) => `Over center draw latch, ${v.L} mm long, closed: a base plate with two pivot lugs, a handle lever, a hook link and a catch plate with a striker pin on a second plate.`,
    vs: [60, 90, 130].map((L) => V(`${L} mm`, L, L * 0.3, L * 0.42, { L })),
    build: (a, v) => {
      const { L } = v, y = a.cy, z0 = a.Z0, X0 = a.X0, wy = L * 0.1, ax = X0 + L * 0.18, az = z0 + L * 0.17;
      a.box(X0, y - L * 0.15, z0, X0 + L * 0.55, y + L * 0.15, z0 + L * 0.04); for (const s of [-1, 1]) a.box(ax - L * 0.06, y + s * L * 0.1 - L * 0.025, z0 + L * 0.04, ax + L * 0.06, y + s * L * 0.1 + L * 0.025, az + L * 0.05);
      const ex = ax + L * 0.58, ez = az + L * 0.19; for (const s of [-1, 1]) bar(a, 'y', [ax, az], [ex, ez], L * 0.075, y + s * L * 0.1 - L * 0.025, y + s * L * 0.1 + L * 0.025, true);

      bar(a, 'y', [ax + L * 0.2, az + L * 0.07], [X0 + L * 0.75, z0 + L * 0.075], L * 0.05, y - L * 0.065, y + L * 0.065, true); a.ell(ex, y, ez, L * 0.06, L * 0.12, L * 0.045, 10, 6);
      a.box(X0 + L * 0.6, y - L * 0.15, z0, X1x(a), y + L * 0.15, z0 + L * 0.04); a.box(X0 + L * 0.8, y - L * 0.12, z0 + L * 0.04, X0 + L * 0.9, y + L * 0.12, z0 + L * 0.085); a.ycyl(y - L * 0.12, y + L * 0.12, X0 + L * 0.85, z0 + L * 0.085, L * 0.02, 10);
      for (const [px, pz] of [[ax, az], [ax + L * 0.2, az + L * 0.07]]) a.ycyl(y - L * 0.14, y + L * 0.14, px, pz, L * 0.018, 8);
      a.rect(X0, y - L * 0.15, X0 + L * 0.55, y + L * 0.15); a.rect(X0 + L * 0.6, y - L * 0.15, a.X1, y + L * 0.15); a.rect(ax, y - L * 0.125, ex, y + L * 0.125, 'EQUIP-DETAIL');
      a.log('Added the base plate with its lugs, the handle lever, the hook link, the catch plate and the striker pin (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic disc brake caliper and rotor',
    desc: (v) => `Disc brake with a ${v.D} mm rotor, standing with its axis to the front: a rotor disc with a hat and five bolt heads, and a fixed caliper over the top edge with two body halves, a bridge, two pistons, two pads, mount ears with bolts and a bleed nipple.`,
    vs: [160, 203, 240, 300].map((D) => V(`${D} mm rotor`, D, 52, D + 12, { D })),
    build: (a, v) => {
      const { D } = v, R = D / 2, cx = a.cx, y = a.cy, zc = a.Z0 + R, hr = R * 0.38;
      ring(a, 'y', cx, zc, y - 4, y + 4, hr * 1.05, R, 64); ring(a, 'y', cx, zc, y + 4, y + 22, hr - 4, hr, 32); ring(a, 'y', cx, zc, y + 18, y + 22, R * 0.12, hr, 32);
      for (let i = 0; i < 5; i++) { const th = (TAU * i) / 5 + 0.3; a.ycyl(y + 22, y + 26, cx + hr * 0.62 * m.cos(th), zc + hr * 0.62 * m.sin(th), R * 0.04, 8); }
      for (let i = 0; i < 24; i++) { const th = (TAU * i) / 24; a.ycyl(y - 4.2, y + 4.2, cx + R * 0.8 * m.cos(th), zc + R * 0.8 * m.sin(th), R * 0.018, 6); }
      const zt = a.Z1; a.box(cx - 0.3 * R, y - 18, zc + 0.62 * R, cx + 0.3 * R, y - 9.5, zt - 4); a.box(cx - 0.3 * R, y + 9.5, zc + 0.62 * R, cx + 0.3 * R, y + 18, zt - 4); a.box(cx - 0.3 * R, y - 18, zc + R + 1.5, cx + 0.3 * R, y + 18, zt - 4);
      for (const s of [-1, 1]) { a.box(cx - 0.22 * R, y + s * 4.5 - (s > 0 ? 0 : 5), zc + 0.7 * R, cx + 0.22 * R, y + s * 4.5 + (s > 0 ? 5 : 0), zc + 0.97 * R); a.ycyl(y + s * 18 - (s > 0 ? 0 : 4), y + s * 18 + (s > 0 ? 4 : 0), cx - 0.12 * R, zc + 0.82 * R, 0.07 * R, 14); a.ycyl(y + s * 18 - (s > 0 ? 0 : 4), y + s * 18 + (s > 0 ? 4 : 0), cx + 0.12 * R, zc + 0.82 * R, 0.07 * R, 14); }
      for (const s of [-1, 1]) { a.box(cx + s * 0.3 * R - (s > 0 ? 0 : 0.12 * R), y - 14, zc + 0.7 * R, cx + s * 0.3 * R + (s > 0 ? 0.12 * R : 0), y + 14, zc + 0.8 * R); a.cyl(cx + s * 0.37 * R, y, zc + 0.8 * R, zc + 0.8 * R + 6, 5, 8); }
      a.cyl(cx + 0.18 * R, y - 12, zt - 4, zt, 3.5, 8); a.rect(cx - R, y - 4, cx + R, y + 4); a.rect(cx - 0.3 * R, y - 18, cx + 0.3 * R, y + 18, 'EQUIP-DETAIL'); a.rect(cx - hr, y + 4, cx + hr, y + 22, 'EQUIP-DETAIL');
      a.log('Added the rotor with its hat and bolt heads, the caliper bodies and bridge, the pistons, the pads, the mount ears and the bleed nipple (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic lifting pulley block',
    desc: (v) => `Single sheave lifting pulley block for a ${v.Ds} mm sheave: two side plates with a pin and nuts, a grooved sheave on a hub and a round shackle ring at the top.`,
    vs: [60, 80, 100, 130].map((Ds) => { const Rs = Ds / 2, Rp = Rs + 10, Rh = 0.22 * Ds + 8; return V(`${Ds} mm sheave`, 2 * Rp, 36, Rp + Rs + 18 + 2 * Rh - 8 + 5, { Ds, Rs, Rp, Rh }); }),
    build: (a, v) => {
      const { Ds, Rs, Rp, Rh } = v, cx = a.cx, y = a.cy, zc = a.Z0 + Rp, zt = zc + Rs + 18, pl = ptsC(cx, zc, Rp, 24).concat(ptsC(cx, zt - 8, 11, 12));
      for (const s of [-1, 1]) prismY(a, hull2(pl), s > 0 ? y + 6 : y - 12, s > 0 ? y + 12 : y - 6);
      ring(a, 'y', cx, zc, y - 5, y + 5, 7, Rs - 6, 36); ring(a, 'y', cx, zc, y - 5, y - 2, Rs - 6, Rs, 40); ring(a, 'y', cx, zc, y + 2, y + 5, Rs - 6, Rs, 40); a.ycyl(y - 14, y + 14, cx, zc, 5, 12);
      for (const s of [-1, 1]) prismY(a, ptsC(cx, zc, Ds * 0.11, 6), s > 0 ? y + 12 : y - 14, s > 0 ? y + 14 : y - 12);
      a.ycyl(y - 12, y + 12, cx, zt - 8, 6, 10); sweepArc(a, cx, y, zt - 8 + Rh - 5, Rh, 5, 0, TAU, 28, 8);
      a.rect(cx - Rp, y - 12, cx + Rp, y + 12); a.rect(cx - Rs, y - 5, cx + Rs, y + 5, 'EQUIP-DETAIL'); a.circ(cx, y, 0.01, 'EQUIP-DETAIL'); a.line(cx - Rh, y, cx + Rh, y, 'EQUIP-DETAIL');
      a.log('Added the two side plates, the grooved sheave, the pin with nuts and the round shackle ring (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic cross slide table',
    desc: (v) => `Cross slide table, ${v.L} mm table: a base block, a lower and an upper slide, a table top with three T slots, and two handwheels with graduated dials and handles, one at the left end and one on the front.`,
    vs: [100, 150, 200, 300].map((L) => V(`${L} mm`, L * 1.45, L * 1.35, L * 0.36, { L })),
    build: (a, v) => {
      const { L } = v, x0 = a.X0 + 0.4 * L, x1 = a.X1, yb = a.YB, ys = yb - L, z0 = a.Z0, zc = z0 + 0.17 * L, wr = 0.17 * L;
      a.box(x0, ys, z0, x1, yb, z0 + 0.12 * L); a.box(x0 + 0.04 * L, ys + 0.04 * L, z0 + 0.12 * L, x1 - 0.04 * L, yb - 0.04 * L, z0 + 0.22 * L);
      const tx0 = x0 + 0.1 * L, tx1 = x1 - 0.02 * L, ty0 = ys + 0.08 * L, ty1 = yb - 0.02 * L; a.box(tx0, ty0, z0 + 0.22 * L, tx1, ty1, z0 + 0.27 * L);
      const sw = (ty1 - ty0), gp = 0.04 * L; const seg = (sw - 3 * gp) / 4; for (let i = 0; i < 4; i++) a.box(tx0, ty0 + i * (seg + gp), z0 + 0.27 * L, tx1, ty0 + i * (seg + gp) + seg, z0 + 0.32 * L);
      const my = ys + L * 0.45; a.xcyl(a.X0 + 0.1 * L, x0, my, zc, 0.04 * L, 12); ring(a, 'x', my, zc, a.X0 + 0.06 * L, a.X0 + 0.1 * L, 0, wr, 36); ring(a, 'x', my, zc, a.X0 + 0.1 * L, a.X0 + 0.12 * L, wr * 0.82, wr, 36); a.xcyl(a.X0 + 0.01 * L, a.X0 + 0.06 * L, my + wr * 0.75, zc, 0.018 * L, 8);
      const mx = x0 + L * 0.5; a.ycyl(a.YF + 0.06 * L, ys, mx, zc, 0.04 * L, 12); ring(a, 'y', mx, zc, a.YF + 0.02 * L, a.YF + 0.06 * L, 0, wr, 36); ring(a, 'y', mx, zc, a.YF + 0.06 * L, a.YF + 0.08 * L, wr * 0.82, wr, 36); a.ycyl(a.YF, a.YF + 0.03 * L, mx + wr * 0.75, zc, 0.018 * L, 8);
      a.rect(x0, ys, x1, yb); a.rect(tx0, ty0, tx1, ty1, 'EQUIP-DETAIL'); for (let i = 1; i < 4; i++) { const yy = ty0 + i * (seg + gp) - gp / 2; a.line(tx0, yy, tx1, yy, 'EQUIP-DETAIL'); } a.circ(a.X0 + 0.08 * L, my, wr, 'EQUIP-DETAIL'); a.circ(mx, a.YF + 0.04 * L, wr, 'EQUIP-DETAIL');
      a.log('Added the base block, the two slides, the table top with T slots and the two graduated handwheels (plan and 3D).');
    } }),
  fam({ cat: 'machine/mechanisms', title: 'Generic rack and pinion rotary actuator',
    desc: (v) => `Pneumatic rack and pinion rotary actuator, ${v.B} mm bore: a long barrel with two end caps and two air ports, a central pinion housing with a bearing ring, an output shaft with a flat and a foot plate with two bolt holes.`,
    vs: [25, 32, 40, 63].map((B) => V(`${B} mm bore`, B * 4.4, B * 1.8, B * 3.4, { B })),
    build: (a, v) => {
      const { B } = v, cx = a.cx, y = a.cy, zc = a.Z0 + B * 0.85 + 4, W = a.W;
      plateHoles(a, a.X0 + B * 0.6, y - B * 0.9, a.X1 - B * 0.6, y + B * 0.9, a.Z0, a.Z0 + 4, [{ x: cx - W * 0.3, y, rx: B * 0.12, ry: B * 0.12 }, { x: cx + W * 0.3, y, rx: B * 0.12, ry: B * 0.12 }], 4, 'z');
      a.xcyl(a.X0 + B * 0.3, a.X1 - B * 0.3, y, zc, B * 0.62, 24); for (const s of [-1, 1]) { a.box(s > 0 ? a.X1 - B * 0.3 : a.X0, y - B * 0.7, zc - B * 0.7, s > 0 ? a.X1 : a.X0 + B * 0.3, y + B * 0.7, zc + B * 0.7); a.cyl(cx + s * (W / 2 - B * 0.55), y, zc + B * 0.62, zc + B * 0.62 + B * 0.18, B * 0.1, 8); }
      a.box(cx - B * 0.9, y - B * 0.8, a.Z0 + 4, cx + B * 0.9, y + B * 0.8, zc + B * 0.78); ring(a, 'z', cx, y, zc + B * 0.78, zc + B * 0.9, B * 0.2, B * 0.5, 20); a.cyl(cx, y, zc + B * 0.9, a.Z1, B * 0.3, 18); a.box(cx - B * 0.04, y - B * 0.3, a.Z1 - B * 0.4, cx + B * 0.04, y + B * 0.3, a.Z1);
      a.rect(a.X0, y - B * 0.9, a.X1, y + B * 0.9); a.rect(a.X0 + B * 0.3, y - B * 0.62, a.X1 - B * 0.3, y + B * 0.62, 'EQUIP-DETAIL'); a.circ(cx, y, B * 0.3, 'EQUIP-DETAIL'); a.circ(cx, y, B * 0.5, 'EQUIP-DETAIL');
      a.log('Added the barrel with end caps and air ports, the pinion housing and bearing ring, the output shaft with its flat and the bolted foot (plan and 3D).');
    } }),
];
const X1x = (a) => a.X1;
export default [...fasteners, ...transmission, ...frames, ...mechanisms];
