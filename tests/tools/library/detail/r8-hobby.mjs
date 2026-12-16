/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, hobby: more of each category. Original geometry; generic shapes, no maker or model. */
import { fam, Acc } from './r4-kit.mjs';

const IN = 25.4, m = Math, TAU = m.PI * 2;

// ------------------------------------------------------------------------------------------ helpers (copied, not imported)
const MAP = { z: (u, v, w) => [u, v, w], y: (u, v, w) => [u, w, v], x: (u, v, w) => [w, u, v] };
/** a ring, arc ring or disc (ri = 0) about an axis through (c1, c2), between l0 and l1 */
function ring(a, ax, c1, c2, l0, l1, ri, ro, seg = 14, a0 = 0, a1 = TAU) {
  const M = MAP[ax], full = m.abs(a1 - a0 - TAU) < 1e-6, n = full ? seg : m.max(2, m.ceil((seg * (a1 - a0)) / TAU));
  const P = (r, k, w) => { const t = a0 + ((a1 - a0) * k) / n; return M(c1 + r * m.cos(t), c2 + r * m.sin(t), w); };
  for (let k = 0; k < n; k++) {
    a.t.push([P(ro, k, l0), P(ro, k + 1, l0), P(ro, k + 1, l1)], [P(ro, k, l0), P(ro, k + 1, l1), P(ro, k, l1)]);
    if (ri > 0) a.t.push([P(ri, k, l0), P(ri, k + 1, l1), P(ri, k + 1, l0)], [P(ri, k, l0), P(ri, k, l1), P(ri, k + 1, l1)]);
    a.t.push([P(ri, k, l1), P(ro, k, l1), P(ro, k + 1, l1)], [P(ri, k, l1), P(ro, k + 1, l1), P(ri, k + 1, l1)]);
    a.t.push([P(ri, k, l0), P(ro, k + 1, l0), P(ro, k, l0)], [P(ri, k, l0), P(ri, k + 1, l0), P(ro, k + 1, l0)]);
  }
  if (!full) for (const k of [0, n]) a.t.push([P(ri, k, l0), P(ro, k, l0), P(ro, k, l1)], [P(ri, k, l0), P(ro, k, l1), P(ri, k, l1)]);
}
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a wheel on a lateral axle with hub */
const whl = (a, x, y, r, w, z = null) => { const zz = z ?? a.Z0 + r; a.xcyl(x - w / 2, x + w / 2, y, zz, r, 14); a.xcyl(x - w / 2 - 0.3, x + w / 2 + 0.3, y, zz, r * 0.4, 8); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL'); };
/** a rail: tube from p to q */
const bar = (a, p, q, r, seg = 6) => a.tube([p, q], [r, r], seg);
/** a closed mesh: wound outward whatever the order the caller used */
function closed(a, tris) {
  let vol = 0;
  for (const [p, q, r] of tris) vol += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
  for (const [p, q, r] of tris) a.t.push(vol < 0 ? [p, r, q] : [p, q, r]);
}
/** loft convex sections [{z, pts: [[x, y]…]}] (same point count each) into a closed solid */
function loftZ(a, secs) {
  const n = secs[0].pts.length, tris = [], P = (s, j) => [...secs[s].pts[j % n], secs[s].z];
  for (let s = 0; s < secs.length - 1; s++) for (let j = 0; j < n; j++) tris.push([P(s, j), P(s, j + 1), P(s + 1, j + 1)], [P(s, j), P(s + 1, j + 1), P(s + 1, j)]);
  for (const s of [0, secs.length - 1]) for (let j = 1; j < n - 1; j++) tris.push([P(s, 0), P(s, j), P(s, j + 1)]);
  closed(a, tris);
}
/** the same with sections along y: [{y, pts: [[x, z]…]}] */
function loftY(a, secs) {
  const n = secs[0].pts.length, tris = [], P = (s, j) => { const p = secs[s].pts[j % n]; return [p[0], secs[s].y, p[1]]; };
  for (let s = 0; s < secs.length - 1; s++) for (let j = 0; j < n; j++) tris.push([P(s, j), P(s, j + 1), P(s + 1, j + 1)], [P(s, j), P(s + 1, j + 1), P(s + 1, j)]);
  for (const s of [0, secs.length - 1]) for (let j = 1; j < n - 1; j++) tris.push([P(s, 0), P(s, j), P(s, j + 1)]);
  closed(a, tris);
}
/** build a long object lengthwise along x: the builder works with the length on y, this turns it so the front elevation is the side profile (nose to +x) */
function alongX(fn) {
  return (a, v) => {
    const b = a.b, W = b.w, D = b.d, inner = new Acc({ x: -D / 2, y: -W, z: b.z, w: D, d: W, h: b.h });
    fn(inner, v);
    const P = (x, y) => [-y - W / 2, x - D / 2];
    for (const t of inner.t) a.t.push(t.map(([x, y, z]) => [...P(x, y), z]));
    for (const q of inner.p) {
      if (q.kind === 'rect') { const p0 = P(q.x0, q.y0), p1 = P(q.x1, q.y1); a.p.push({ ...q, x0: m.min(p0[0], p1[0]), y0: m.min(p0[1], p1[1]), x1: m.max(p0[0], p1[0]), y1: m.max(p0[1], p1[1]) }); }
      else if (q.kind === 'circle') { const p = P(q.x, q.y); a.p.push({ ...q, x: p[0], y: p[1] }); }
      else if (q.kind === 'line') { const p = P(q.x1, q.y1), r = P(q.x2, q.y2); a.p.push({ ...q, x1: p[0], y1: p[1], x2: r[0], y2: r[1] }); }
      else if (q.kind === 'ellipse') { const p = P(q.x, q.y); a.p.push({ ...q, x: p[0], y: p[1], rx: q.ry, ry: q.rx }); }
      else if (q.kind === 'poly') a.p.push({ ...q, pts: q.pts.map(([x, y]) => P(x, y)) });
      else a.p.push(q);
    }
    a.msg = inner.msg;
  };
}
/** a window frame on a side wall: outer y0..y1, z0..z1, standing out x0..x1, bar width t */
function frameYZ(a, y0, z0, y1, z1, x0, x1, t) { a.box(x0, y0, z0, x1, y0 + t, z1); a.box(x0, y1 - t, z0, x1, y1, z1); a.box(x0, y0 + t, z1 - t, x1, y1 - t, z1); a.box(x0, y0 + t, z0, x1, y1 - t, z0 + t); }
const ellPts = (rx, ry, n = 14, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + rx * m.cos((i * TAU) / n), cy + ry * m.sin((i * TAU) / n)]);
const ngon = (cx, cy, r, n, rot = 0) => Array.from({ length: n }, (_, i) => [cx + r * m.cos(rot + (i * TAU) / n), cy + r * m.sin(rot + (i * TAU) / n)]);
const lerp = (a0, a1, t) => a0 + (a1 - a0) * t;
/** piecewise-linear lookup in [[t, value]…] */
function prof(pts, t) { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [t0, v0] = pts[i - 1], [t1, v1] = pts[i]; return lerp(v0, v1, (t - t0) / (t1 - t0 || 1)); } return pts[pts.length - 1][1]; }
/** a pedestal or bowl turned about z: radii over z0..z1 */
function lathe(a, x, y, z0, z1, rads, seg = 14) { const n = rads.length; a.tube(rads.map((_, i) => [x, y, z0 + ((z1 - z0) * i) / (n - 1)]), rads, seg); }

const hash = (i) => { const s = m.sin(i * 12.9898 + 4.1) * 43758.5453; return s - m.floor(s); };
const rows = (list) => list.map(([l, w, d, h, p = {}]) => [l, w, d, h, 0, p]);
const rowsX = (list) => list.map(([l, w, d, h, p = {}]) => [l, d, w, h, 0, p]);

/** a row of small round heads (screws, rivets, eyelets) on a face: axis 'y' drills the front, 'z' the top; pts = [[u, v]…] */
const heads = (a, pts, y, r, ax = 'y', seg = 8) => { for (const [u, v] of pts) { if (ax === 'y') a.ycyl(y, y + 2.4, u, v, r, seg); else a.cyl(u, v, y, y + 2.4, r, seg); } };
const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / m.max(1, n - 1), i));
// ------------------------------------------------------------------------------------------ craft
function dressForm(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, hw = v.hw * IN, dp = v.dp * IN, zt0 = Z0 + H * 0.47, zt1 = Z0 + H * 0.93;
  a.outline();
  for (let i = 0; i < 5; i++) { const g = (i * TAU) / 5 + 0.3, r = W * 0.44; bar(a, [cx, cy, Z0 + 95], [cx + r * m.cos(g), cy + r * m.sin(g), Z0 + 28], 13, 6); a.ell(cx + r * m.cos(g), cy + r * m.sin(g), Z0 + 24, 20, 20, 24, 8, 5); a.line(cx, cy, cx + r * m.cos(g), cy + r * m.sin(g)); }
  a.cyl(cx, cy, Z0 + 80, Z0 + 120, 34, 14); a.cyl(cx, cy, Z0 + 100, zt0 + 20, 13, 10); a.cyl(cx, cy, Z0 + H * 0.3, Z0 + H * 0.3 + 40, 20, 10);
  const RX = [[0, 0.8], [0.12, 0.95], [0.3, 0.76], [0.55, 0.9], [0.8, 1.0], [0.93, 0.5], [1, 0.2]], RY = [[0, 0.8], [0.12, 0.9], [0.3, 0.7], [0.55, 0.98], [0.8, 0.7], [0.93, 0.4], [1, 0.2]];
  const secs = []; for (let k = 0; k <= 12; k++) { const t = k / 12; secs.push({ z: lerp(zt0, zt1, t), pts: ellPts(hw * prof(RX, t), dp * prof(RY, t), 16, cx, cy) }); }
  loftZ(a, secs);
  a.cyl(cx, cy, zt1 - 4, Z1 - 60, 28, 12); a.ell(cx, cy, Z1 - 40, 36, 36, 40, 12, 7); a.cyl(cx, cy, Z1 - 12, Z1, 6, 8);
  a.ellp(cx, cy, hw, dp, 'EQUIP-DETAIL'); a.circ(cx, cy, 34, 'EQUIP-DETAIL');
  a.log(`Added a five-leg base with feet, a height collar and pole, a lofted torso with bust, waist and hip curves (shoulder half width ${v.hw} in), a neck cap and a top knob (plan and 3D).`);
}

function craftCart(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 20, ch = 70, tot = v.dr + v.sh, zb = Z0 + ch + 6, zt = Z1 - 18, lh = (zt - zb) / tot;
  a.outline();
  for (const x of [X0 + 10, X1 - 10]) for (const y of [YF + 10, YB - 10]) { a.caster(x, y, ch); a.circ(x, y, 9, 'EQUIP-DETAIL'); }
  for (const x of [X0 + 6, X1 - 6 - t]) for (const y of [YF + 6, YB - 6 - t]) a.box(x, y, zb, x + t, y + t, zt);
  a.box(X0, YF, zt, X1, YB, Z1); a.box(X0 + 6, YF + 6, zb - 8, X1 - 6, YB - 6, zb);
  for (let k = 0; k < tot; k++) {
    const z0 = zb + k * lh, z1 = z0 + lh;
    if (k < v.dr) {
      a.box(X0 + 6, YB - 10, z0, X1 - 6, YB - 4, z1); a.box(X0 + 6, YF + 6, z0, X0 + 12, YB - 4, z1); a.box(X1 - 12, YF + 6, z0, X1 - 6, YB - 4, z1); a.box(X0 + 6, YF + 6, z0, X1 - 6, YB - 4, z0 + 5);
      a.box(X0 + 12, YF, z0 + 4, X1 - 12, YF + 14, z1 - 4); a.box(cx - W * 0.14, YF - 6, z0 + lh * 0.45, cx + W * 0.14, YF, z0 + lh * 0.55);
      a.box(cx - W * 0.1, YF + 2, z0 + lh * 0.7, cx + W * 0.1, YF + 3, z0 + lh * 0.9);
    } else {
      a.box(X0 + 6, YF + 6, z0, X1 - 6, YB - 6, z0 + 8);
      const n = 3 + (k % 3); for (let i = 0; i < n; i++) { const x = X0 + W * (0.12 + 0.76 * (i + 0.5) / n), h = lh * (0.35 + 0.35 * hash(i + k * 5)); if (i % 2) a.cyl(x, YF + D * 0.5, z0 + 8, z0 + 8 + h, W * 0.035, 10); else a.box(x - W * 0.05, YF + D * 0.25, z0 + 8, x + W * 0.05, YF + D * 0.75, z0 + 8 + h); }
    }
  }
  a.rect(X0 + 6, YF + 6, X1 - 6, YB - 6, 'EQUIP-DETAIL');
  a.log(`Added four casters, four corner posts, ${v.dr} drawers with fronts and pulls, ${v.sh} open shelves with craft boxes and spools and a rimmed top (plan and 3D).`);
}

function threadRack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, pt = 14;
  a.outline();
  a.box(X0, YB - pt, Z0, X1, YB, Z1); a.box(X0 - 0, YB - pt - 6, Z0, X1, YB - pt, Z0 + 14); a.box(X0, YB - pt - 6, Z1 - 14, X1, YB - pt, Z1);
  for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) {
    const x = X0 + W * (c + 0.5) / v.cols, z = Z0 + 40 + (H - 80) * (r + 0.5) / v.rows, yy = YB - pt;
    a.ycyl(yy - D * 0.82, yy, x, z, 3.2, 4); a.ycyl(yy - 36, yy - 4, x, z, 9.5, 6); a.ycyl(yy - 34, yy - 6, x, z, 13.5, 8);
  }
  a.rect(X0, YB - pt, X1, YB, 'EQUIP-DETAIL');
  a.log(`Added a backboard with top and bottom rails and ${v.cols * v.rows} pegs in ${v.rows} rows, each carrying a thread spool with a core and end flanges (plan and 3D).`);
}

function yarnSwift(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = W / 2 - 8, n = 8, zc = Z0 + H * 0.55;
  a.outline();
  a.box(cx - 90, YF + 6, Z0, cx + 90, YB - 6, Z0 + 32); a.box(cx - 130, cy - 40, Z0 + 32, cx - 60, cy + 40, Z0 + 70); a.cyl(cx, cy, Z0 + 32, zc, 11, 10);
  a.cyl(cx, cy, zc - 20, zc + 40, 20, 12);
  for (let i = 0; i < n; i++) {
    const g = (i * TAU) / n, c = m.cos(g), s = m.sin(g);
    bar(a, [cx + 20 * c, cy + 20 * s, zc + 30], [cx + R * c, cy + R * s, Z1 - 60], 3.5, 5);
    bar(a, [cx + 12 * c, cy + 12 * s, zc - 10], [cx + R * 0.9 * c, cy + R * 0.9 * s, Z1 - 150], 2.5, 5);
    const g2 = ((i + 1) * TAU) / n; bar(a, [cx + R * c, cy + R * s, Z1 - 60], [cx + R * m.cos(g2), cy + R * m.sin(g2), Z1 - 60], 2.5, 5);
    a.cyl(cx + R * c, cy + R * s, Z1 - 80, Z1 - 55, 5, 6);
  }
  ring(a, 'z', cx, cy, Z1 - 66, Z1 - 60, R - 3, R + 2, 24);
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, 20, 'EQUIP-DETAIL');
  a.log(`Added a clamp base, a central post and hub, eight spreading arms with a ring and rim posts holding a ${v.dia} in skein (plan and 3D).`);
}

function woodLathe(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, bz = Z0 + (v.stand ? H * 0.78 : H * 0.28), bw = D * 0.5;
  a.outline();
  if (v.stand) {
    for (const x of [X0 + 70, X1 - 70]) { for (const y of [YF + 40, YB - 40]) a.box(x - 22, y - 22, Z0, x + 22, y + 22, bz - 20); a.box(x - 30, YF + 20, Z0, x + 30, YB - 20, Z0 + 20); a.box(x - 22, YF + 18, bz - 40, x + 22, YB - 18, bz - 20); }
    a.box(X0 + 70, cy - 20, Z0 + H * 0.25, X1 - 70, cy + 20, Z0 + H * 0.25 + 12);
  } else for (const x of [X0 + 30, X1 - 30]) for (const y of [YF + 30, YB - 30]) a.cyl(x, y, Z0, bz - 14, 12, 8);
  a.box(X0, YF + D * 0.15, bz - 20, X1, YB - D * 0.15, bz - 8);
  for (const s of [-1, 1]) a.xcyl(X0 + 10, X1 - 10, cy + s * bw * 0.28, bz, 11, 10);
  const hz = bz + 4, ax = bz + 52;
  a.box(X0 + 6, cy - bw * 0.5, hz, X0 + W * 0.22, cy + bw * 0.5, ax + 55); a.box(X0 + 6, YF + 6, ax - 26, X0 + W * 0.15, YF + 6 + 28, ax + 20);
  a.xcyl(X0 + W * 0.22, X0 + W * 0.22 + 36, cy, ax, 16, 12); a.xcyl(X0 + W * 0.22 + 36, X0 + W * 0.22 + 52, cy, ax, 5, 6);
  const tx = X1 - W * 0.12; a.box(tx - 36, cy - bw * 0.42, hz, tx + 36, cy + bw * 0.42, ax + 36); a.xcyl(tx - 70, tx - 36, cy, ax, 6, 6); a.ycyl(YF + 10, cy - bw * 0.42, tx + 4, ax, 8, 8); a.cyl(tx, YF + 12, ax - 6, ax + 6, 14, 8);
  const bx0 = X0 + W * 0.22 + 52, bx1 = tx - 70; a.xcyl(bx0, bx1, cy, ax, 36 + v.swing * 2, 14);
  const rx = (bx0 + bx1) / 2; a.box(rx - 70, cy - bw * 0.45, hz, rx + 70, cy - bw * 0.3, hz + 20); a.box(rx - 8, cy - bw * 0.42, hz + 20, rx + 8, cy - bw * 0.36, ax - 4); a.box(rx - 90, cy - bw * 0.52, ax - 8, rx + 90, cy - bw * 0.4, ax); a.xcyl(rx - 90, rx + 90, cy - bw * 0.44, ax + 4, 7, 8);
  a.rect(X0 + 6, cy - bw * 0.5, X0 + W * 0.22, cy + bw * 0.5, 'EQUIP-DETAIL'); a.rect(tx - 36, cy - bw * 0.42, tx + 36, cy + bw * 0.42, 'EQUIP-DETAIL'); a.line(X0 + 10, cy, X1 - 10, cy);
  a.log(`Added ${v.stand ? 'a leg stand with a shelf, ' : 'four feet, '}two bed bars, a headstock with spindle and drive pulley, a tailstock with handwheel, a banjo and tool rest and a ${v.swing} in swing turning blank between centres (plan and 3D).`);
}

function scrollSaw(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, t = W * 0.5, sz = Z0 + H * 0.3, yb = YB - 10, yf = YF + D * 0.18;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.2); for (const x of [X0 + 30, X1 - 30]) for (const y of [YF + 30, YB - 30]) a.cyl(x, y, Z0, Z0 + 8, 18, 8);
  a.box(X0 + 20, YB - 120, Z0 + H * 0.2, X1 - 20, YB - 10, sz - 10);
  prismX(a, [[yb - 60, sz - 10], [yb, sz - 10], [yb, Z1 - 30], [yb - 50, Z1], [yf + 60, Z1], [yf + 30, Z1 - 40], [yf + 80, Z1 - 40], [yb - 90, Z1 - 40], [yb - 90, sz + 30]], cx - 40, cx + 40);
  a.box(cx - 40, yf + 10, Z1 - 70, cx + 40, yf + 90, Z1 - 20);
  a.box(X0 + 40, YF + 30, sz, X1 - 40, yb - 90, sz + 14); a.ell(cx, yf + 40, sz + 14, 50, 30, 3, 12, 4);
  a.ycyl(yf + 36, yf + 44, cx, sz + 6, 4, 6); a.box(cx - 3, yf + 34, sz + 10, cx + 3, yf + 38, Z1 - 70);
  bar(a, [cx, yf + 40, Z1 - 70], [cx, yf + 40, sz + 14], 1.4, 4); a.box(cx - 12, yf + 30, Z1 - 80, cx + 12, yf + 52, Z1 - 66);
  a.cyl(X1 - 60, YF + 50, Z0 + H * 0.2, Z0 + H * 0.2 + 30, 14, 10); a.cyl(X0 + 60, YF + 40, Z0 + H * 0.2, Z0 + H * 0.2 + 22, 10, 8);
  bar(a, [cx + 20, yf + 60, Z1 - 55], [X1 - 40, YF + 120, sz + 30], 4, 5);
  heads(a, line(6, (f) => [lerp(X0 + 60, X1 - 60, f), YF + 60 + (f > 0.5 ? 40 : 0)]), Z0 + H * 0.2, 5, 'z'); heads(a, line(4, (f) => [lerp(X0 + 50, X1 - 50, f), yb - 30]), sz + 14, 4, 'z');
  a.rect(X0 + 40, YF + 30, X1 - 40, yb - 90, 'EQUIP-DETAIL'); a.rect(cx - 40, yf, cx + 40, yb, 'EQUIP-DETAIL');
  a.log(`Added a base with feet and a motor housing, a ${v.throat} in throat C arm, a tilting table with a blade hole, the blade held between two clamps, a tension lever, a hold-down and a dust blower hose (plan and 3D).`);
}

function screenPress(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = W * 0.46, n = v.n, pz = Z0 + H * 0.2;
  a.outline();
  a.cyl(cx, cy, Z0, Z0 + 20, R * 0.3, 20); a.cyl(cx, cy, Z0, Z1 - 30, 24, 12); a.cyl(cx, cy, Z1 - 60, Z1 - 30, 44, 16);
  for (let i = 0; i < n; i++) {
    const g = (i * TAU) / n + m.PI / n, c = m.cos(g), s = m.sin(g), px = cx + R * 0.72 * c, py = cy + R * 0.72 * s;
    bar(a, [cx, cy, pz + 10], [px, py, pz + 10], 9, 6); a.cyl(px, py, Z0, pz, 8, 6);
    const fx = R * 0.74, fy = R * 0.5;
    const P = (u, w) => [cx + (R * 0.72 + u) * c - w * s, cy + (R * 0.72 + u) * s + w * c];
    a.prism([P(-fx * 0.4, -fy * 0.5), P(fx * 0.4, -fy * 0.5), P(fx * 0.4, fy * 0.5), P(-fx * 0.4, fy * 0.5)], pz + 10, pz + 24);
    bar(a, [cx, cy, Z1 - 45], [px, py, Z1 - 120], 9, 6);
    const q0 = P(-fx * 0.5, -fy * 0.5), q1 = P(fx * 0.5, -fy * 0.5), q2 = P(fx * 0.5, fy * 0.5), q3 = P(-fx * 0.5, fy * 0.5), fz0 = Z1 - 135, fz1 = Z1 - 100, tt = 8;
    for (const [p, q] of [[q0, q1], [q1, q2], [q2, q3], [q3, q0]]) { const dx = q[0] - p[0], dy = q[1] - p[1], L = m.hypot(dx, dy); const nx = -dy / L * tt, ny = dx / L * tt; a.prism([p, q, [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]], fz0, fz1); }
    a.poly([q0, q1, q2, q3], 'EQUIP-DETAIL'); a.poly([P(-fx * 0.4, -fy * 0.5), P(fx * 0.4, -fy * 0.5), P(fx * 0.4, fy * 0.5), P(-fx * 0.4, fy * 0.5)], 'EQUIP-DETAIL');
  }
  heads(a, line(8, (f) => [cx + R * 0.3 * m.cos(f * TAU * 8 / 7), cy + R * 0.3 * m.sin(f * TAU * 8 / 7)]), Z0 + 20, 5, 'z'); heads(a, line(6, (f) => [cx + 34 * m.cos(f * TAU), cy + 34 * m.sin(f * TAU)]), Z1 - 30, 4, 'z');
  a.circ(cx, cy, 24, 'EQUIP-DETAIL');
  a.log(`Added a round base, a centre post with a head, and ${n} radial arms each with a flat pallet and a mesh frame on a swing arm above it (plan and 3D).`);
}

function quiltFrame(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, bz = Z0 + H * 0.78;
  a.outline();
  for (const s of [-1, 1]) {
    const x = cx + s * (W / 2 - 40);
    a.box(x - 24, YF, Z0, x + 24, YF + 36, Z0 + 28); a.box(x - 24, YB - 36, Z0, x + 24, YB, Z0 + 28); a.box(x - 20, YF + 8, Z0 + 28, x + 20, YB - 8, Z0 + 52);
    for (const y of [YF + 22, YB - 22]) a.box(x - 20, y - 20, Z0 + 28, x + 20, y + 20, bz + 40);
    a.box(x - 20, YF + 8, bz + 20, x + 20, YB - 8, bz + 40);
    a.xcyl(x - 36, x - 18, cy, bz + 10, 12, 8); a.xcyl(x + 18, x + 36, cy + 10, bz - 20, 8, 8);
  }
  for (const [y, r] of [[YF + 22, 26], [YB - 22, 26], [cy, 20]]) a.xcyl(cx - W / 2 + 56, cx + W / 2 - 56, y, bz + (y === cy ? -60 : 0), r, 12);
  a.box(cx - W / 2 + 56, YF + 22, bz - 4, cx + W / 2 - 56, YB - 22, bz + 2);
  a.xcyl(cx - W / 2 + 30, cx + W / 2 - 30, YF + 22, bz + 40, 6, 6);
  for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 40); heads(a, line(6, (f) => [x - 12 + 24 * (f > 0.5 ? 1 : 0), YF + 12 + (YB - YF - 24) * (f % 0.5 * 2)]), Z0 + 52, 4, 'z'); heads(a, line(6, (f) => [x, YF + 30 + (YB - YF - 60) * f]), bz + 40, 3.5, 'z'); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(cx - W / 2 + 56, YF + 22, cx + W / 2 - 56, YB - 22, 'EQUIP-DETAIL');
  a.log(`Added two end frames with feet, posts and top rails, three padded take-up rollers with locking knobs and a quilt sandwich stretched between them (plan and 3D).`);
}

function jewelBench(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, tz = Z0 + H * 0.72, nw = W * 0.2;
  a.outline();
  a.box(X0, YF, tz - 40, cx - nw / 2 - 20, YB, tz); a.box(cx + nw / 2 + 20, YF, tz - 40, X1, YB, tz); a.box(cx - nw / 2 - 20, YF + D * 0.45, tz - 40, cx + nw / 2 + 20, YB, tz);
  a.box(cx - nw / 2, YF + D * 0.3, tz - 8, cx + nw / 2, YF + D * 0.45, tz + 4); a.prism([[cx - 40, YF + D * 0.45], [cx + 40, YF + D * 0.45], [cx + 12, YF + D * 0.25], [cx - 12, YF + D * 0.25]], tz, tz + 12);
  a.box(cx - nw / 2, YF + D * 0.05, tz - 80, cx + nw / 2, YF + D * 0.45, tz - 70); a.box(cx - nw / 2, YF + D * 0.05, tz - 80, cx - nw / 2 + 6, YF + D * 0.45, tz - 40); a.box(cx + nw / 2 - 6, YF + D * 0.05, tz - 80, cx + nw / 2, YF + D * 0.45, tz - 40);
  for (const x of [X0 + 36, X1 - 36]) for (const y of [YF + 36, YB - 36]) a.box(x - 24, y - 24, Z0, x + 24, y + 24, tz - 40);
  a.box(X0 + 36, YB - 60, Z0 + H * 0.35, X1 - 36, YB - 30, tz - 100); a.box(X0 + 36, YB - 55, Z0 + H * 0.12, X1 - 36, YB - 30, Z0 + H * 0.35 - 20);
  a.box(X0 + 8, YB - 40, tz, X1 - 8, YB - 10, tz + 70); a.box(X1 - 150, YB - 160, tz, X1 - 40, YB - 50, tz + 90);
  a.cyl(X0 + 160, YB - 80, tz, tz + 30, 50, 14);
  bar(a, [cx + 60, YB - 25, tz + 70], [cx + 60, YB - 25, Z1 - 20], 8, 6); bar(a, [cx + 60, YB - 25, Z1 - 20], [cx + 60, YF + D * 0.35, Z1 - 120], 5, 6); a.ell(cx + 60, YF + D * 0.35, Z1 - 120, 22, 22, 10, 10, 5);
  heads(a, line(8, (f) => [lerp(X0 + 60, X1 - 60, f), Z0 + H * 0.35 + 60]), YB - 62.4, 6); heads(a, line(8, (f) => [lerp(X0 + 20, X1 - 20, f), tz + 55]), YB - 42.4, 4);
  a.rect(X0, YF, cx - nw / 2 - 20, YB, 'EQUIP-DETAIL'); a.rect(cx + nw / 2 + 20, YF, X1, YB, 'EQUIP-DETAIL'); a.rect(cx - nw / 2, YF + D * 0.3, cx + nw / 2, YF + D * 0.45, 'EQUIP-DETAIL');
  a.log('Added a bench with a semicircle-style arm cut-out, a bench pin, a leather-catch tray under it, a back splash with a tool rail, a polishing motor, a flex shaft hanger and a task lamp on a swing arm (plan and 3D).');
}
// ------------------------------------------------------------------------------------------ models
/** a flat slab following a centre line with offset half width hw: points [[x,y]…] */
function slabAlong(a, pts, hw, z0, z1) {
  const L = (i) => { const p = pts[m.max(0, i - 1)], q = pts[m.min(pts.length - 1, i + 1)]; const dx = q[0] - p[0], dy = q[1] - p[1], d = m.hypot(dx, dy) || 1; return [-dy / d, dx / d]; };
  for (let i = 0; i < pts.length - 1; i++) { const n0 = L(i), n1 = L(i + 1); a.prism([[pts[i][0] - n0[0] * hw, pts[i][1] - n0[1] * hw], [pts[i + 1][0] - n1[0] * hw, pts[i + 1][1] - n1[1] * hw], [pts[i + 1][0] + n1[0] * hw, pts[i + 1][1] + n1[1] * hw], [pts[i][0] + n0[0] * hw, pts[i][1] + n0[1] * hw]], z0, z1); }
}
const offs = (pts, o) => pts.map((p, i) => { const q = pts[m.min(pts.length - 1, i + 1)], r = pts[m.max(0, i - 1)], dx = q[0] - r[0], dy = q[1] - r[1], d = m.hypot(dx, dy) || 1; return [p[0] - (dy / d) * o, p[1] + (dx / d) * o]; });
function trackPiece(a, v) {
  const { X0, X1, YF, YB, Z0, W, D } = a, pad = 21, gz = 16.5 / 2, tz = Z0 + 3, rz = tz + 2.2;
  a.outline();
  const arcPts = (R, ang, n, x0, y0, dir) => Array.from({ length: n + 1 }, (_, i) => { const t = (ang * i) / n; return [x0 + R * m.sin(t), y0 - dir * R * (1 - m.cos(t))]; });
  let main, branch = null;
  if (v.kind === 'straight') main = [[X0 + pad * 0.5, (YF + YB) / 2], [X1 - pad * 0.5, (YF + YB) / 2]];
  else if (v.kind === 'curve') main = arcPts(v.R * IN, (v.ang * m.PI) / 180, 24, X0 + pad, YB - pad, 1);
  else { const cy = v.hand > 0 ? YB - pad : YF + pad; main = [[X0 + pad * 0.5, cy], [X1 - pad * 0.5, cy]]; branch = arcPts(v.R * IN, (v.ang * m.PI) / 180, 20, X0 + W * 0.3, cy, v.hand > 0 ? 1 : -1); const ex = branch[branch.length - 1][0]; branch.push([ex + (X1 - pad * 0.5 - ex) * 1, branch[branch.length - 1][1] - (v.hand > 0 ? 1 : -1) * m.tan((v.ang * m.PI) / 180) * (X1 - pad * 0.5 - ex)]); }
  const paths = branch ? [main, branch] : [main];
  const res = (pts, step) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const L = m.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), k = m.max(1, m.round(L / step)); for (let j = 0; j < k; j++) out.push([lerp(pts[i][0], pts[i + 1][0], j / k), lerp(pts[i][1], pts[i + 1][1], j / k)]); } out.push(pts[pts.length - 1]); return out; };
  for (const P of paths) {
    const dense = res(P, 6);
    slabAlong(a, P.length > 8 ? P : res(P, 40), 19, Z0, tz);
    for (let i = 1; i < dense.length - 1; i++) { const p = dense[i], q = dense[i + 1], r = dense[i - 1], dx = q[0] - r[0], dy = q[1] - r[1], d = m.hypot(dx, dy), nx = -dy / d, ny = dx / d, ux = dx / d, uy = dy / d, tl = 13, tw = 1.5;
      a.prism([[p[0] - nx * tl - ux * tw, p[1] - ny * tl - uy * tw], [p[0] + nx * tl - ux * tw, p[1] + ny * tl - uy * tw], [p[0] + nx * tl + ux * tw, p[1] + ny * tl + uy * tw], [p[0] - nx * tl + ux * tw, p[1] - ny * tl + uy * tw]], tz, tz + 1.8);
      if (i % 3 === 0) a.line(p[0] - nx * tl, p[1] - ny * tl, p[0] + nx * tl, p[1] + ny * tl, 'EQUIP-DETAIL'); }
    for (const s of [-1, 1]) { const rp = offs(res(P, 15), s * gz); a.tube(rp.map((p) => [p[0], p[1], rz - 0.4 + 1.2]), rp.map(() => 1.3), 4); a.poly(rp.map((p) => [p[0], p[1]]).filter((_, i) => true).slice(0, 2).concat(rp.slice(-1)), 'EQUIP-DETAIL'); }
  }
  if (branch) { const sx = X0 + W * 0.3; a.box(sx + 24, (v.hand > 0 ? YB - pad : YF + pad) - 12 - (v.hand > 0 ? 20 : -6), Z0, sx + 44, (v.hand > 0 ? YB - pad : YF + pad) + (v.hand > 0 ? -12 : 26), Z0 + 5); }
  a.log(`Added ${v.kind === 'straight' ? 'a straight section' : v.kind === 'curve' ? `a ${v.R} in radius curve through ${v.ang} degrees` : `a ${v.hand > 0 ? 'left' : 'right'}-hand turnout with a diverging route and a point motor`} with a ballast bed, closely spaced sleepers and two rails at 16.5 mm gauge (plan and 3D).`);
}

function railSignal(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, k = v.kind;
  a.outline();
  const head = (x, z, n) => { a.box(x - 3.2, cy - 2.6, z - n * 3.4, x + 3.2, cy + 2.6, z + 1); for (let i = 0; i < n; i++) { a.ycyl(cy - 4, cy - 2.6, x, z - 1.6 - i * 3.4 + 0.4, 1.4, 8); } a.box(x - 4, cy - 4.5, z + 0.5, x + 4, cy + 3, z + 1.6); };
  if (k === 'semaphore') {
    a.box(cx - 11, cy - 9, Z0, cx + 11, cy + 9, Z0 + 6); a.cone(cx, cy, Z0 + 6, Z1 - 14, 3.2, 1.8, 8); a.box(cx - 5, cy - 2.5, Z1 - 14, cx + 5, cy + 2.5, Z1 - 3);
    a.box(cx - 2, cy - 5, Z1 - 12, cx + 24, cy - 3, Z1 - 7); a.cyl(cx + 22, cy - 6, Z1 - 17, Z1 - 4, 1.6, 8); a.box(cx - 5, cy - 7, Z0 + 30, cx + 5, cy - 3, Z0 + 33); a.ycyl(cy - 7, cy - 3, cx - 10, Z1 - 9, 2.2, 8);
    for (let i = 0; i < 6; i++) { const z = Z0 + 8 + i * ((H - 30) / 6); a.box(cx - 3, cy - 3.2, z, cx + 3, cy + 3.2, z + 1); }
    heads(a, line(4, (f, i) => [cx + (i % 2 ? 8 : -8), cy + (i < 2 ? -6 : 6)]), Z0 + 6, 1.4, 'z', 10); a.ycyl(cy - 8, cy - 5, cx + 16, Z1 - 12, 2.4, 14); a.ycyl(cy - 8, cy - 5, cx + 16, Z1 - 12, 1.2, 10); a.cyl(cx, cy, Z1 - 3, Z1, 1.8, 12); for (const sdy of [-1, 1]) a.box(cx - 2.4, cy + sdy * 3.6 - 0.4, Z0 + 8, cx - 1.8, cy + sdy * 3.6 + 0.4, Z1 - 16);
    a.rect(cx - 11, cy - 9, cx + 11, cy + 9, 'EQUIP-DETAIL'); a.line(cx, cy - 5, cx + 24, cy - 5);
  } else if (k === 'colour') {
    a.box(cx - 10, cy - 8, Z0, cx + 10, cy + 8, Z0 + 5); a.cyl(cx, cy, Z0 + 5, Z1 - 12, 2.2, 8); head(cx, Z1 - 1, 3); a.cyl(cx, cy, Z1 - 12, Z1 - 11, 3.4, 8);
    heads(a, line(4, (f, i) => [cx + (i % 2 ? 7 : -7), cy + (i < 2 ? -5 : 5)]), Z0 + 5, 1.2, 'z', 10); for (let i = 0; i < 3; i++) a.ycyl(cy - 5.6, cy - 4, cx, Z1 - 1.6 - i * 3.4 + 0.4, 1.9, 12); for (const z of [0.3, 0.5, 0.7]) a.cyl(cx, cy, Z0 + 5 + (H - 15) * z, Z0 + 5 + (H - 15) * z + 1.2, 3, 10); a.box(cx - 1.4, cy - 4, Z0 + 8, cx + 1.4, cy - 2.4, Z1 - 11);
    a.rect(cx - 10, cy - 8, cx + 10, cy + 8, 'EQUIP-DETAIL');
  } else {
    const n = v.tracks, sp = 40, span = n * sp, zg = Z1 - 12;
    for (const s of [-1, 1]) { const x = cx + s * (span / 2 + 6); a.box(x - 8, cy - 8, Z0, x + 8, cy + 8, Z0 + 5); for (const dy of [-5, 5]) a.cyl(x, cy + dy, Z0 + 5, zg + 8, 1.5, 6); for (let i = 0; i < 5; i++) { const z = Z0 + 14 + i * ((zg - Z0 - 14) / 5); a.box(x - 4, cy - 5, z, x + 4, cy + 5, z + 1); } }
    for (const dy of [-5, 5]) { bar(a, [cx - span / 2 - 6, cy + dy, zg + 8], [cx + span / 2 + 6, cy + dy, zg + 8], 1.4, 5); bar(a, [cx - span / 2 - 6, cy + dy, zg], [cx + span / 2 + 6, cy + dy, zg], 1.2, 5); }
    for (let i = 0; i <= 2 * n; i++) { const x = cx - span / 2 - 6 + (i * (span + 12)) / (2 * n); bar(a, [x, cy - 5, zg], [x + (span + 12) / (4 * n), cy - 5, zg + 8], 0.8, 4); }
    for (let i = 0; i < n; i++) { const x = cx - span / 2 + sp * (i + 0.5); a.box(x - 2, cy - 5, zg - 1, x + 2, cy - 3, zg + 4); head(x, zg + 3, 3); a.box(x - 4, cy - 5, zg + 8, x + 4, cy + 5, zg + 9); }
    a.rect(cx - span / 2 - 14, cy - 8, cx + span / 2 + 14, cy + 8, 'EQUIP-DETAIL');
  }
  a.log(k === 'semaphore' ? 'Added a base plate, a tapered mast with ladder rungs, a lamp box, a pivoting arm with a counterweight and a spectacle lamp (plan and 3D).' : k === 'colour' ? 'Added a base plate, a mast, a three-lens colour light head with hoods and a head cap (plan and 3D).' : `Added two lattice towers on base plates, a double-chord bridge with diagonal bracing, ${v.tracks} three-lens signal heads with hoods and a walkway rail (plan and 3D).`);
}

function turntable(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = v.dia * IN / 2, ph = H * 0.4;
  a.outline();
  ring(a, 'z', cx, cy, Z0, Z0 + ph, R - 5, R, 36); a.cyl(cx, cy, Z0, Z0 + 2.5, R - 5, 36); ring(a, 'z', cx, cy, Z0 + ph, Z0 + ph + 1.5, R - 8, R + 4, 36);
  a.cyl(cx, cy, Z0 + 2.5, Z0 + ph + 2, 9, 12);
  for (const s of [-1, 1]) a.box(cx - R + 4, cy + s * 11 - 2, Z0 + ph - 1, cx + R - 4, cy + s * 11 + 2, Z0 + ph + 6);
  a.box(cx - R + 4, cy - 12, Z0 + ph + 1, cx + R - 4, cy + 12, Z0 + ph + 3);
  for (let i = 0; i < 26; i++) { const x = cx - R + 10 + (i * (2 * R - 20)) / 25; a.box(x - 1.5, cy - 14, Z0 + ph + 1, x + 1.5, cy + 14, Z0 + ph + 3); }
  for (const s of [-1, 1]) for (const e of [-1, 1]) a.cyl(cx + e * (R - 14), cy + s * 14, Z0 + ph, Z0 + ph + 2, 7, 8);
  a.box(cx + 6, cy + 14, Z0 + ph + 2, cx + 36, cy + 34, Z0 + ph + 24); a.box(cx + 4, cy + 12, Z0 + ph + 24, cx + 38, cy + 36, Z0 + ph + 27);
  for (const s of [-1, 1]) for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const x = cx + e * (R + 4 + i * 6); if (m.abs(x - cx) > W / 2 - 2) continue; a.box(x - 1.5, cy + s * 11 - 8, Z0 + ph - 1, x + 1.5, cy + s * 11 + 8, Z0 + ph + 1); }
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, 9, 'EQUIP-DETAIL'); a.rect(cx - R + 4, cy - 12, cx + R - 4, cy + 12, 'EQUIP-DETAIL');
  a.log(`Added a pit with a lining wall and floor, a rim rail, a ${v.dia} in bridge with two rails, ties, end bogies and a walkway, a centre bearing, a control hut and approach track stubs (plan and 3D).`);
}

function ship(a, v) {   // inner builder (alongX): width = beam on x, depth = length on y, bow at y = YF
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, L = D, hz = H * 0.3, fl = Z0 + H * 0.08;
  a.outline();
  const hp = [[0, 0.62], [0.04, 0.9], [0.5, 1], [0.86, 0.96], [0.97, 0.5], [1, 0.18]];  // t from bow, beam factor
  const secs = []; for (let k = 0; k <= 16; k++) { const t = k / 16, bw = (W / 2) * 0.92 * prof(hp, t), zt = fl + hz + (t < 0.1 ? H * 0.015 * (1 - t / 0.1) : 0); secs.push({ y: YF + t * L, pts: [[cx - bw * 0.4, fl], [cx + bw * 0.4, fl], [cx + bw * 0.88, fl + hz * 0.45], [cx + bw, zt], [cx - bw, zt], [cx - bw * 0.88, fl + hz * 0.45]] }); }
  loftY(a, secs);
  a.box(cx - W * 0.4, YF + L * 0.18, Z0, cx + W * 0.4, YF + L * 0.28, fl + 2); a.box(cx - W * 0.4, YF + L * 0.7, Z0, cx + W * 0.4, YF + L * 0.8, fl + 2); a.box(cx - W * 0.46, YF + L * 0.1, Z0, cx + W * 0.46, YB - L * 0.05, Z0 + H * 0.025);
  const cz = fl + hz, bays = v.bays, bl = (L * 0.6) / bays, cw = (W * 0.84) / v.rowsC, bz = cz;
  for (let b = 0; b < bays; b++) for (let r = 0; r < v.rowsC; r++) { const hgt = 1 + ((b + r) % v.tiers), x = cx - W * 0.42 + r * cw, y = YF + L * 0.09 + b * bl; a.box(x + 0.2, y + 0.2, bz, x + cw - 0.2, y + bl - 0.2, bz + hgt * H * 0.07); }
  const ax = YB - L * 0.3; a.box(cx - W * 0.36, ax, cz, cx + W * 0.36, YB - L * 0.08, cz + H * 0.2); a.box(cx - W * 0.4, ax + L * 0.02, cz + H * 0.2, cx + W * 0.4, ax + L * 0.12, cz + H * 0.26); a.box(cx - W * 0.2, ax + L * 0.03, cz + H * 0.26, cx + W * 0.2, ax + L * 0.1, cz + H * 0.31);
  a.cyl(cx, YB - L * 0.14, cz + H * 0.2, Z1, W * 0.1, 12);
  a.line(cx, YF, cx, YB);
  a.log(`Added a lofted hull with a bulbous bow and a stern, a display plinth with two cradles, ${v.bays * v.rowsC} stacked container stacks in ${v.bays} bays, an aft accommodation block with a bridge deck and a funnel (plan and 3D).`);
}

function lighthouse(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, br = D * 0.2, tr = D * 0.12, bz = Z0 + H * 0.07, tz = Z1 - H * 0.2;
  a.outline();
  a.ell(cx, cy, Z0 + H * 0.04, W * 0.48, D * 0.46, H * 0.07, 18, 6);
  a.tube([[cx, cy, bz], [cx, cy, tz]], [br, tr], 20);
  for (let i = 1; i <= v.bands; i++) { const t = (i * 2 - 0.5) / (v.bands * 2), r = lerp(br, tr, t) + 0.8; a.tube([[cx, cy, lerp(bz, tz, t)], [cx, cy, lerp(bz, tz, m.min(1, t + 0.5 / v.bands))]], [r, lerp(br, tr, m.min(1, t + 0.5 / v.bands)) + 0.8], 20); }
  for (const k of [0.3, 0.6]) a.box(cx - 1.4, cy - lerp(br, tr, k) - 0.6, lerp(bz, tz, k), cx + 1.4, cy - lerp(br, tr, k), lerp(bz, tz, k) + H * 0.04);
  a.box(cx - 3, cy - br - 1, bz, cx + 3, cy - br + 1, bz + H * 0.1);
  ring(a, 'z', cx, cy, tz, tz + H * 0.02, tr * 0.5, tr * 1.5, 20);
  const gz = tz + H * 0.02; for (let i = 0; i < 16; i++) { const g = (i * TAU) / 16; a.cyl(cx + tr * 1.45 * m.cos(g), cy + tr * 1.45 * m.sin(g), gz, gz + H * 0.03, 0.5, 4); } ring(a, 'z', cx, cy, gz + H * 0.03, gz + H * 0.034, tr * 1.4, tr * 1.5, 20);
  a.tube([[cx, cy, gz], [cx, cy, Z1 - H * 0.07]], [tr * 0.8, tr * 0.8], 12);
  for (let i = 0; i < 8; i++) { const g = (i * TAU) / 8; a.cyl(cx + tr * 0.85 * m.cos(g), cy + tr * 0.85 * m.sin(g), gz, Z1 - H * 0.07, 0.7, 4); }
  a.tube([[cx, cy, Z1 - H * 0.07], [cx, cy, Z1 - H * 0.025], [cx, cy, Z1]], [tr * 1.15, tr * 0.8, 0.5], 14); a.cyl(cx, cy, Z1 - H * 0.01, Z1, 0.6, 4);
  if (v.cottage) { const hx = cx + br + 4; a.box(hx, cy - br * 0.7, bz, hx + W * 0.28, cy + br * 0.7, bz + H * 0.14); a.prism([[hx - 1, cy - br * 0.7 - 1], [hx + W * 0.28 + 1, cy - br * 0.7 - 1], [hx + W * 0.28 + 1, cy + br * 0.7 + 1], [hx - 1, cy + br * 0.7 + 1]], bz + H * 0.14, bz + H * 0.16); a.box(hx + W * 0.1, cy - 2, bz + H * 0.16, hx + W * 0.14, cy + 2, bz + H * 0.22); a.rect(hx, cy - br * 0.7, hx + W * 0.28, cy + br * 0.7, 'EQUIP-DETAIL'); }
  a.circ(cx, cy, br, 'EQUIP-DETAIL'); a.circ(cx, cy, tr * 1.5, 'EQUIP-DETAIL'); a.ellp(cx, cy, W * 0.48, D * 0.46, 'EQUIP-DETAIL');
  a.log(`Added a rock base, a tapered round tower with ${v.bands} painted bands, a door and two windows, a gallery with a balustrade, a glazed lantern room with mullions and a domed roof${v.cottage ? ' and an attached keeper cottage with a pitched roof and chimney' : ''} (plan and 3D).`);
}

function trussBridge(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, sp = v.spans, L = (W - 20) / sp, dz = Z0 + H * 0.28, th = H * 0.62, w2 = D * 0.36;
  a.outline();
  a.box(X0, YF + 2, Z0, X0 + 20, YB - 2, dz + 5); a.box(X1 - 20, YF + 2, Z0, X1, YB - 2, dz + 5);
  for (let s = 1; s < sp; s++) { const x = X0 + 10 + s * L; a.box(x - 8, cy - D * 0.3, Z0, x + 8, cy + D * 0.3, dz); }
  for (let s = 0; s < sp; s++) {
    const x0 = X0 + 10 + s * L + 8, x1 = X0 + 10 + (s + 1) * L - 8, nb = v.bays, bw = (x1 - x0) / nb;
    a.box(x0, cy - w2, dz, x1, cy + w2, dz + 5);
    for (const sd of [-1, 1]) {
      const y = cy + sd * w2;
      a.box(x0, y - 1.6, dz, x1, y + 1.6, dz + 3);
      bar(a, [x0, y, dz + th], [x1, y, dz + th], 1.8, 5);
      for (let i = 0; i <= nb; i++) { const x = x0 + i * bw; bar(a, [x, y, dz], [x, y, dz + th], 1.4, 5); if (i < nb) bar(a, [x, y, dz], [x + bw, y, dz + th], 1, 4); }
    }
    for (let i = 0; i <= nb; i++) { const x = x0 + i * bw; bar(a, [x, cy - w2, dz + th], [x, cy + w2, dz + th], 1, 4); }
    for (const sd of [-1, 1]) a.box(x0, cy + sd * w2 - 0.5, dz + 5, x1, cy + sd * w2 + 0.5, dz + 5 + 2);
    a.rect(x0, cy - w2, x1, cy + w2, 'EQUIP-DETAIL');
    for (let i = 0; i < 18; i++) { const x = lerp(x0, x1, (i + 0.5) / 18); a.box(x - 1.2, cy - w2 * 0.7, dz + 5, x + 1.2, cy + w2 * 0.7, dz + 6.4); }
    for (const sd of [-1, 1]) a.box(x0, cy + sd * 8.25 - 1, dz + 6.4, x1, cy + sd * 8.25 + 1, dz + 8.6);
  }
  a.line(X0, cy, X1, cy);
  a.log(`Added two abutments${sp > 1 ? ' and a pier' : ''}, ${sp} through-truss span${sp > 1 ? 's' : ''} with top and bottom chords, ${v.bays} bays of verticals and diagonals per side, cross struts, a deck with sleepers and two rails (plan and 3D).`);
}

function subModel(a, v) {  // alongX: bow at y = YF
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, L = D, R = W * 0.5 * 0.9, hz = Z0 + H * 0.5;
  a.outline();
  const hp = [[0, 0.05], [0.05, 0.55], [0.15, 0.9], [0.55, 1], [0.8, 0.9], [0.95, 0.5], [1, 0.12]], pts = [], rr = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push([cx, YF + t * L, hz]); rr.push(R * prof(hp, t)); }
  a.tube(pts, rr, 16);
  a.box(cx - R * 0.22, YF + L * 0.4, hz + R * 0.8, cx + R * 0.22, YF + L * 0.58, hz + R * 1.6); a.cyl(cx, YF + L * 0.52, hz + R * 1.6, hz + R * 2.0, R * 0.06, 6);
  for (const s of [-1, 1]) { a.box(cx + s * R * 0.2 - 1, YF + L * 0.42, hz + R * 1.0, cx + s * R * 0.2 + 1, YF + L * 0.5, hz + R * 1.5); a.box(cx + s * R * 0.7, YF + L * 0.18, hz - 1, cx + s * R * 1.0, YF + L * 0.26, hz + 1); }
  a.box(cx - 1, YB - L * 0.08, hz + R * 0.1, cx + 1, YB - L * 0.02, hz + R * 0.9); a.box(cx - R * 0.6, YB - L * 0.08, hz - 1, cx + R * 0.6, YB - L * 0.03, hz + 1);
  for (const s of [-1, 1]) a.box(cx + s * R * 0.4 - 1, YB - L * 0.1, hz - R * 0.8, cx + s * R * 0.4 + 1, YB - L * 0.04, hz + 0.5);
  for (let i = 0; i < 4; i++) { const g = (i * TAU) / 4 + 0.4; a.box(cx - 0.5 + R * 0.45 * m.cos(g) - 0.4, YB - 1.5, hz + R * 0.45 * m.sin(g) - 0.4, cx + R * 0.45 * m.cos(g) + 1, YB - 0.1, hz + R * 0.45 * m.sin(g) + 1); }
  for (const f of [0.3, 0.68]) { a.box(cx - R * 0.5, YF + L * f - 5, Z0, cx + R * 0.5, YF + L * f + 5, hz - R * 0.6); a.box(cx - R * 0.8, YF + L * f - 6, Z0, cx + R * 0.8, YF + L * f + 6, Z0 + H * 0.06); }
  a.line(cx, YF, cx, YB);
  a.log('Added a tapered pressure hull on two stand cradles, a conning tower with a mast, bow planes, a rudder and stern planes and a propeller (plan and 3D).');
}

function glider(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, ch = D * 0.15, wz = Z0 + H * 0.5;
  a.outline();
  const fp = [[0, 0.1], [0.05, 0.5], [0.2, 0.9], [0.4, 1], [0.7, 0.6], [1, 0.12]], pts = [], rr = [], rf = H * 0.11;
  for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push([cx, YF + t * D, wz + 2 - t * 4]); rr.push(rf * prof(fp, t)); }
  a.tube(pts, rr, 12);
  a.ell(cx, YF + D * 0.3, wz + rf * 0.6, rf * 0.8, D * 0.1, rf * 0.8, 12, 6);
  const wy = YF + D * 0.32, tipc = ch * 0.45;
  for (const s of [-1, 1]) {
    const hs = W / 2 - 6; const poly = [[cx, wy - ch * 0.5], [cx + s * hs, wy - tipc * 0.5 + ch * 0.1], [cx + s * hs, wy + tipc * 0.5 + ch * 0.1], [cx, wy + ch * 0.5]];
    a.prism(s > 0 ? poly : poly.slice().reverse(), wz + 1, wz + 1 + ch * 0.12);
    a.prism(s > 0 ? poly.map(([x, y]) => [cx + (x - cx) * 0.96, y]) : poly.map(([x, y]) => [cx + (x - cx) * 0.96, y]).reverse(), wz - 0.5, wz + 1);
    a.line(cx + s * hs * 0.55, wy - ch * 0.5 + ch * 0.62, cx + s * hs * 0.95, wy - tipc * 0.5 + ch * 0.55 + ch * 0.2 - ch * 0.05);
  }
  const ty = YB - D * 0.06, tc = ch * 0.5, ts = W * 0.17;
  for (const s of [-1, 1]) { const poly = [[cx, ty - tc * 0.5], [cx + s * ts, ty - tc * 0.3], [cx + s * ts, ty + tc * 0.1], [cx, ty + tc * 0.5]]; a.prism(s > 0 ? poly : poly.slice().reverse(), wz + 2, wz + 3.5); }
  prismX(a, [[ty - tc * 0.5, wz + 2], [ty + tc * 0.5, wz + 2], [ty + tc * 0.3, wz + H * 0.25], [ty - tc * 0.2, wz + H * 0.22]], cx - 1.2, cx + 1.2);
  a.cyl(cx, YF + 1.5, wz, wz + 1, 0.1, 4); a.cone(cx, YF + 4, wz - 4, wz + 4, rf * 0.35, rf * 0.9, 10);
  for (const s of [-1, 1]) { const x = cx + s * W * 0.14; a.box(x - 6, wy - 12, Z0, x + 6, wy + 12, wz - 0.5); a.box(x - 14, wy - 14, Z0, x + 14, wy + 14, Z0 + 6); }
  a.rect(cx - W / 2 + 6, wy - ch * 0.5, cx + W / 2 - 6, wy + ch * 0.5, 'EQUIP-DETAIL');
  a.log(`Added a tapered fuselage with a canopy and nose cone, a ${v.span} in two-piece wing with ailerons, a tailplane and fin and a display stand with two cradles (plan and 3D).`);
}

function quadcopter(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, n = v.arms, R = W / 2 - W * 0.1, pr = W * 0.115, bz = Z0 + H * 0.32;
  a.outline();
  a.cyl(cx, cy, bz, bz + H * 0.2, R * 0.19, n === 4 ? 4 : n); a.box(cx - R * 0.13, cy - R * 0.1, bz + H * 0.2, cx + R * 0.13, cy + R * 0.1, bz + H * 0.3); a.ell(cx, cy - R * 0.16, bz - 3, R * 0.07, R * 0.06, R * 0.07, 8, 5);
  a.cyl(cx, cy, bz - 5, bz, R * 0.17, 12);
  for (let i = 0; i < n; i++) {
    const g = (i * TAU) / n + (n === 4 ? m.PI / 4 : m.PI / 6), c = m.cos(g), s = m.sin(g), mx = cx + R * c, my = cy + R * s, mz = bz + H * 0.12;
    bar(a, [cx + R * 0.15 * c, cy + R * 0.15 * s, bz + H * 0.1], [mx, my, mz], 3.2, 6);
    a.cyl(mx, my, mz - 4, mz + H * 0.14, W * 0.032, 10); a.cyl(mx, my, mz + H * 0.14, mz + H * 0.17, W * 0.012, 6);
    for (const k of [0, 1]) { const q = g + k * m.PI + 0.3; a.prism([[mx + 2 * m.cos(q + m.PI / 2), my + 2 * m.sin(q + m.PI / 2)], [mx + pr * m.cos(q), my + pr * m.sin(q) + 1.5], [mx + pr * m.cos(q), my + pr * m.sin(q) - 1.5], [mx - 2 * m.cos(q + m.PI / 2), my - 2 * m.sin(q + m.PI / 2)]], mz + H * 0.17, mz + H * 0.17 + 1.2); }
    a.circ(mx, my, pr, 'EQUIP-DETAIL'); a.line(cx, cy, mx, my);
    if (i % 2 === 0) { bar(a, [cx + R * 0.45 * c, cy + R * 0.45 * s, bz], [cx + R * 0.62 * c, cy + R * 0.62 * s, Z0 + 2], 2.2, 5); a.cyl(cx + R * 0.62 * c, cy + R * 0.62 * s, Z0, Z0 + 4, 4, 6); }
  }
  a.log(`Added a body with a battery pack and a flight controller, a gimbal camera ball, ${n} arms with motors, bells and two-blade propellers and landing legs (plan and 3D).`);
}

function rcBuggy(a, v) {   // alongX: front toward +x in the side view means bow at y = YF
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, L = D, r = v.wr * IN / 2, tw = r * 0.7, k = v.kind;
  a.outline();
  const wb = L * 0.72, yF1 = YF + L * 0.14, yF2 = yF1 + wb, wz = Z0 + r, tr = W / 2 - tw / 2;
  for (const y of [yF1, yF2]) for (const s of [-1, 1]) { a.xcyl(cx + s * (tr - tw / 2), cx + s * (tr + tw / 2), y, wz, r, 16); a.xcyl(cx + s * (tr - tw / 2 - 0.3), cx + s * (tr + tw / 2 + 0.3), y, wz, r * 0.55, 10); a.xcyl(cx + s * (tr + tw / 2), cx + s * (tr + tw / 2 + 2), y, wz, r * 0.2, 6); if (s > 0 || true) a.xcyl(cx, cx + s * (tr - tw / 2), y, wz, 1.6, 6); }
  a.box(cx - W * 0.2, yF1 - 6, wz + r * 0.1, cx + W * 0.2, yF2 + 6, wz + r * 0.2 + 3);
  for (const y of [yF1, yF2]) { a.box(cx - W * 0.12, y - 3, wz + r * 0.2, cx + W * 0.12, y + 3, wz + r * 0.2 + r * 0.9); a.box(cx - tr + 3, y - 1.5, wz + r * 0.4, cx + tr - 3, y + 1.5, wz + r * 0.5); }
  a.box(cx - W * 0.14, yF1 + wb * 0.3, wz + r * 0.3 + 3, cx + W * 0.14, yF1 + wb * 0.65, wz + r * 0.3 + 15); a.box(cx - W * 0.1, yF1 + wb * 0.12, wz + r * 0.3 + 3, cx + W * 0.1, yF1 + wb * 0.26, wz + r * 0.3 + 11);
  for (const y of [yF1, yF2]) for (const s of [-1, 1]) bar(a, [cx + s * W * 0.14, y, wz + r * 0.8], [cx + s * (tr - 2), y, wz + r * 0.08], 1.3, 5);
  if (k === 'buggy') { a.prism([[cx - W * 0.4, YB - 6], [cx + W * 0.4, YB - 6], [cx + W * 0.4, YB - 28], [cx - W * 0.4, YB - 28]], Z0 + H * 0.78, Z0 + H * 0.8); for (const s of [-1, 1]) a.box(cx + s * W * 0.4 - 1, YB - 28, Z0 + H * 0.5, cx + s * W * 0.4 + 1, YB - 6, Z0 + H * 0.8); a.box(cx - 3, YB - 24, wz + r * 0.5, cx + 3, YB - 20, Z0 + H * 0.78); }
  else { a.box(cx - W * 0.3, yF1 + wb * 0.1, wz + r * 0.7, cx + W * 0.3, yF1 + wb * 0.58, Z0 + H * 0.86); for (const s of [-1, 1]) for (const y of [yF1 + wb * 0.1, yF1 + wb * 0.58]) a.cyl(cx + s * W * 0.3, y, wz + r * 0.7, Z1, 1.8, 6); a.box(cx - W * 0.32, yF1 + wb * 0.08, Z1 - 3, cx + W * 0.32, yF1 + wb * 0.6, Z1); a.box(cx - W * 0.25, yF1 + wb * 0.62, wz + r * 0.7, cx + W * 0.25, YB - L * 0.08, wz + r * 0.7 + 9); }
  a.rect(cx - W * 0.2, yF1 - 6, cx + W * 0.2, yF2 + 6, 'EQUIP-DETAIL');
  a.log(`Added a chassis with a battery and receiver, four ${v.wr} in knobbly tyres with hubs, shock towers and arms, ${k === 'buggy' ? 'a rear wing on two end plates' : 'a roll cage and a cab shell'} (plan and 3D).`);
}

function sprayBooth(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, t = 5, n = v.fans;
  a.outline();
  const bz = Z0 + H * 0.08;
  a.box(X0 + 8, YF + 8, Z0, X0 + 28, YF + 28, bz); a.box(X1 - 28, YF + 8, Z0, X1 - 8, YF + 28, bz); a.box(X0 + 8, YB - 28, Z0, X0 + 28, YB - 8, bz); a.box(X1 - 28, YB - 28, Z0, X1 - 8, YB - 8, bz);
  a.box(X0, YF, bz, X1, YB, bz + t); a.box(X0, YB - t, bz, X1, YB, Z1 - H * 0.12); a.box(X0, YF, bz, X0 + t, YB, Z1 - H * 0.12); a.box(X1 - t, YF, bz, X1, YB, Z1 - H * 0.12);
  a.box(X0, YF, Z1 - H * 0.12 - t, X1, YB, Z1 - H * 0.12);
  a.box(X0 + t, YF, Z1 - H * 0.26, X1 - t, YF + 14, Z1 - H * 0.12 - t);
  a.box(cx - W * 0.2, YF + 20, Z1 - H * 0.26 - 4, cx + W * 0.2, YF + 36, Z1 - H * 0.26);
  for (let i = 0; i < n; i++) { const x = X0 + W * (i + 0.5) / n, r = m.min(W / n, H) * 0.3, fz = bz + (Z1 - H * 0.12 - bz) / 2 - H * 0.03; ring(a, 'y', x, fz, YB - 40, YB - t, r * 0.92, r, 20); a.ycyl(YB - t - 6, YB - t, x, fz, r * 0.2, 8); a.box(x - r * 0.9, YB - 12, fz - 0.5, x + r * 0.9, YB - 10, fz + 0.5); a.box(x - 0.5, YB - 12, fz - r * 0.9, x + 0.5, YB - 10, fz + r * 0.9); }
  a.ell(cx, cy, bz + t + 3, W * 0.1, D * 0.1, 3, 14, 4); a.cyl(cx, cy, bz + t, bz + t + 3, W * 0.1, 14);
  a.ycyl(YB, YB + 0.1, cx, Z1 - 20, 1, 4);
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(X0 + t, YF + 14, X1 - t, YB - t, 'EQUIP-DETAIL'); for (let i = 0; i < n; i++) a.circ(X0 + W * (i + 0.5) / n, YB - 10, m.min(W / n, H) * 0.3, 'EQUIP-DETAIL');
  a.log(`Added a tabletop booth with four feet, a floor, two sides, a back and a roof, a light bar and diffuser, a work turntable and ${n} extraction fan${n > 1 ? 's' : ''} with guard cages in the back wall (plan and 3D).`);
}
// ------------------------------------------------------------------------------------------ collecting
function cornerCabinet(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 14, pb = H * 0.1, cap = H * 0.06;
  a.outline();
  const tri = (i) => [[X0 + i, YB - i], [X1 - i * 2.4, YB - i], [X0 + i, YF + i * 2.4]];
  a.prism(tri(0), Z0, Z0 + pb); a.prism(tri(6), Z0 + pb, Z0 + pb + 6); a.prism(tri(-0), Z1 - cap, Z1);
  a.box(X0, YB - t, Z0 + pb, X1 - W * 0.04, YB, Z1 - cap); a.box(X0, YF + D * 0.04, Z0 + pb, X0 + t, YB, Z1 - cap);
  const A = [X1 - 12, YB - 12], B = [X0 + 12, YF + 12];
  const ln = (p, q, z0, z1, r) => bar(a, [p[0], p[1], z0], [q[0], q[1], z1], r, 6);
  for (const P of [A, B]) ln(P, P, Z0 + pb + 6, Z1 - cap, 6);
  ln(A, B, Z0 + pb + 8, Z0 + pb + 8, 5); ln(A, B, Z1 - cap, Z1 - cap, 5);
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; ln(mid, mid, Z0 + pb + 6, Z1 - cap, 3);
  a.cone(mid[0] + 8, mid[1] + 8, Z0 + H * 0.5, Z0 + H * 0.54, 5, 5, 8);
  for (let i = 1; i <= v.shelves; i++) {
    const z = Z0 + pb + 6 + ((H - pb - cap - 6) * i) / (v.shelves + 1), k = 18 + i * 0; a.prism([[X0 + t, YB - t], [X1 - W * 0.12, YB - t], [X0 + t, YF + D * 0.12]], z, z + 4);
    const n = 2 + (i % 2); for (let j = 0; j < n; j++) { const f = (j + 1) / (n + 1), x = lerp(X0 + t + 20, X1 - W * 0.3, f) - W * 0.05 * f, y = lerp(YB - t - 20, YF + D * 0.3, f * 0.5) - 8, hh = (H / (v.shelves + 1)) * (0.45 + 0.2 * hash(i + j * 3)); a.cone(x, y, z + 4, z + 4 + hh * 0.7, W * 0.035, W * 0.015, 10); a.ell(x, y, z + 4 + hh * 0.85, W * 0.02, W * 0.02, W * 0.02, 8, 5); }
  }
  a.poly(tri(0), 'EQUIP'); a.line(A[0], A[1], B[0], B[1], 'EQUIP-DETAIL');
  a.log(`Added a triangular plinth and top with a cornice, two solid side panels, a glazed front along the diagonal with corner posts, a centre bar and a lock, and ${v.shelves} glass shelves with turned figurines (plan and 3D).`);
}

function cloche(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, rx = W * 0.45, ry = D * 0.45, bt = H * 0.1, dh = H - bt - H * 0.06, zc = Z0 + bt;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + bt * 0.55); a.box(X0 + 5, YF + 5, Z0 + bt * 0.55, X1 - 5, YB - 5, zc);
  const nr = 6; for (let i = 0; i <= nr; i++) { const t = (i / nr) * 0.5 * m.PI, k = m.cos(t), z = zc + dh * m.sin(t) * 0.92; if (k > 0.05) a.tube(Array.from({ length: 21 }, (_, j) => { const g = (j * TAU) / 20; return [cx + rx * k * m.cos(g), cy + ry * k * m.sin(g), z]; }), Array(21).fill(0.8), 4); }
  for (let j = 0; j < 8; j++) { const g = (j * TAU) / 8; a.tube(Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * 0.5 * m.PI; return [cx + rx * m.cos(t) * m.cos(g), cy + ry * m.cos(t) * m.sin(g), zc + dh * 0.92 * m.sin(t)]; }), Array(9).fill(0.9), 4); }
  a.tube(Array.from({ length: 25 }, (_, j) => { const g = (j * TAU) / 24; return [cx + rx * m.cos(g), cy + ry * m.sin(g), zc + 2]; }), Array(25).fill(2.2), 5);
  a.cyl(cx, cy, zc + dh * 0.92, zc + dh * 0.98, 3, 8); a.ell(cx, cy, zc + dh * 0.99, 8, 8, 6, 10, 5);
  const c = v.inside;
  if (c === 'figurine') { a.cone(cx, cy, zc, zc + dh * 0.55, rx * 0.22, rx * 0.08, 14); a.ell(cx, cy, zc + dh * 0.64, rx * 0.1, rx * 0.1, rx * 0.1, 10, 6); a.cyl(cx, cy, zc, zc + 6, rx * 0.3, 14); }
  else if (c === 'shells') { for (let i = 0; i < 4; i++) { const g = i * 1.7 + 0.4, r = rx * 0.4 * (i % 2 ? 0.6 : 1); a.ell(cx + r * m.cos(g), cy + r * 0.8 * m.sin(g), zc + dh * 0.12, rx * 0.13, ry * 0.1, dh * 0.12, 10, 6); a.cone(cx + r * m.cos(g + 0.9) * 0.6, cy + r * m.sin(g + 0.9) * 0.5, zc, zc + dh * 0.3, rx * 0.1, 1, 10); } }
  else { for (let i = 0; i < 6; i++) { const g = i * 1.1, r = rx * 0.28 * (i ? 1 : 0), h = dh * (0.3 + 0.35 * hash(i)); a.tube([[cx + r * m.cos(g), cy + r * m.sin(g), zc], [cx + r * m.cos(g), cy + r * m.sin(g), zc + h * 0.8], [cx + r * m.cos(g), cy + r * m.sin(g), zc + h]], [rx * 0.07, rx * 0.07, 0.5], 6); } }
  a.ellp(cx, cy, rx, ry, 'EQUIP-DETAIL');
  a.log(`Added a moulded base with a recess, a glass dome drawn as ${nr} rings and eight meridian bars with a bead rim and a knob, and ${c === 'figurine' ? 'a collector figurine on a disc' : c === 'shells' ? 'a group of shells' : 'a cluster of crystal points'} inside (plan and 3D).`);
}

function butterflyFrame(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 14, fz = Z0 + 40, e = 18;
  a.outline();
  const fy = YB - D * 0.9; a.box(X0 + t, YB - 5, fz + t, X1 - t, YB, Z1 - t);
  a.box(X0, fy, fz, X0 + t, YB, Z1); a.box(X1 - t, fy, fz, X1, YB, Z1); a.box(X0 + t, fy, fz, X1 - t, YB, fz + t); a.box(X0 + t, fy, Z1 - t, X1 - t, YB, Z1);
  for (const [x, z] of [[X0 + t, fz + t], [X1 - t, fz + t], [X0 + t, Z1 - t], [X1 - t, Z1 - t]]) a.box(x - 4, fy, z - 4, x + 4, fy + 2, z + 4);
  for (const x of [X0 + 30, X1 - 30]) { a.box(x - 12, YB - D * 0.9, Z0, x + 12, YB, fz); a.box(x - 16, YB - D * 1.0, Z0, x + 16, YB, Z0 + 8); }
  const cols = v.cols, rws = v.rows, iw = (W - 2 * t), ih = (H - 40 - 2 * t);
  for (let r = 0; r < rws; r++) for (let c = 0; c < cols; c++) {
    const x = X0 + t + iw * (c + 0.5) / cols, z = fz + t + ih * (r + 0.5) / rws, s = m.min(iw / cols, ih / rws) * 0.36, y = YB - 12;
    prismY(a, [[x, z + s * 0.1], [x + s * 0.9, z + s * 0.75], [x + s, z + s * 0.2], [x + s * 0.5, z - s * 0.2]], y - 4, y - 3); prismY(a, [[x, z + s * 0.1], [x - s * 0.9, z + s * 0.75], [x - s, z + s * 0.2], [x - s * 0.5, z - s * 0.2]], y - 4, y - 3);
    prismY(a, [[x, z], [x + s * 0.65, z - s * 0.2], [x + s * 0.5, z - s * 0.75], [x, z - s * 0.35]], y - 4, y - 3); prismY(a, [[x, z], [x - s * 0.65, z - s * 0.2], [x - s * 0.5, z - s * 0.75], [x, z - s * 0.35]], y - 4, y - 3);
    a.box(x - s * 0.06, y - 6, z - s * 0.5, x + s * 0.06, y - 3, z + s * 0.35);
    a.cyl(x - s * 0.1, y - 3, z + s * 0.3, z + s * 0.62, s * 0.02, 4);
  }
  heads(a, line(10, (f, i) => [i < 5 ? lerp(X0 + 3, X1 - 3, f * 2) : X0 + 3 + (i % 2) * 0, fz + 5 + (Z1 - fz - 10) * (i < 5 ? 0.5 : (i - 5) / 4)]).map(([u, v], i) => i < 5 ? [lerp(X0 + t * 2, X1 - t * 2, i / 4), fz + t / 2] : [lerp(X0 + t * 2, X1 - t * 2, (i - 5) / 4), Z1 - t / 2]), fy - 0.4, 3, 'y', 8);
  heads(a, line(8, (f, i) => [lerp(X0 + t, X1 - t, f), fz + t + 3]), fy + 1.4, 2.5, 'y', 8); heads(a, line(4, (f, i) => [X0 + t / 2, lerp(fz + 20, Z1 - 20, f)]).concat(line(4, (f) => [X1 - t / 2, lerp(fz + 20, Z1 - 20, f)])), fy - 0.4, 2.2, 'y', 8);
  a.rect(X0, YB - D * 0.9, X1, YB, 'EQUIP-DETAIL');
  a.log(`Added a frame with four glass clips and a mounting board, two rear easel feet and ${cols * rws} pinned butterfly specimens with four wing panels, a body and antennae each (plan and 3D).`);
}

function geodeStand(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, r = v.dia * IN / 2, zc = Z0 + H * 0.58, th = r * 0.14, lean = 0.2;
  a.outline();
  const pt = (k) => [cx, cy - th * k, zc + th * k * lean * 0];
  const L = (z) => [cx, cy + th, z], F = (z) => [cx, cy - th, z];
  const rings = [[1, 0.0, [0.78, 0.82, 0.5]], [0.82, 0.03, [0.55, 0.5, 0.4]], [0.64, 0.06, [0.4, 0.4, 0.3]]];
  for (let i = 0; i < 3; i++) { const rr = r * [1, 0.82, 0.62][i], f = [0, 0.4, 0.8][i]; a.tube([[cx, cy + th * 0.4 - th * 0.4 - th * f - 0, zc + th * f * lean], [cx, cy + th * 0.4 + th - th * f - 0 - th * 0.0 - th * 0 - th * 0.0 - th * 1, zc]].map((p, k) => [p[0], k ? cy + th : cy + th * 0 - th * (0.6 + f), zc + (k ? 0 : 0)]), [rr, rr], 28); }
  a.ell(cx, cy - th, zc, r * 0.4, th * 0.6, r * 0.4, 10, 5);
  for (let i = 0; i < 9; i++) { const g = (i * TAU) / 9, k = 0.3 * r; a.tube([[cx + k * 0.5 * m.cos(g), cy - th * 1.5, zc + k * 0.5 * m.sin(g)], [cx + k * m.cos(g), cy - th * 1.5 - r * 0.12, zc + k * m.sin(g)]], [r * 0.035, 0.4], 5); }
  const hw = r * 0.7; a.tube([[cx - hw, cy - D * 0.3, Z0 + 4], [cx - hw * 0.8, cy, Z0 + 4], [cx - r * 0.8, cy + th + 2, zc - r * 0.2]], [3, 3, 3], 6); a.tube([[cx + hw, cy - D * 0.3, Z0 + 4], [cx + hw * 0.8, cy, Z0 + 4], [cx + r * 0.8, cy + th + 2, zc - r * 0.2]], [3, 3, 3], 6);
  a.box(cx - hw, cy - D * 0.3, Z0, cx + hw, cy - D * 0.3 + 6, Z0 + 5); a.box(cx - 8, cy + th, zc - r * 0.2, cx + 8, cy + th + 4, zc - r);
  a.box(cx - r * 0.5, cy - D * 0.12, Z0, cx + r * 0.5, cy + D * 0.35, Z0 + 5);
  a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.rect(cx - r * 0.5, cy - D * 0.12, cx + r * 0.5, cy + D * 0.35, 'EQUIP-DETAIL');
  a.log(`Added a ${v.dia} in polished slice of three layered bands with a crystal-lined centre, held on a wire stand with a foot plate and a rear prop (plan and 3D).`);
}

function sneakerBox(a, v) {  // toe toward +x, along the box width
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, e = 4, n = v.pairs;
  a.outline();
  const bt = H * 0.07; a.box(X0, YF, Z0, X1, YB, Z0 + bt);
  const ix0 = X0 + 8, ix1 = X1 - 8, iy0 = YF + 8, iy1 = YB - 8, z0 = Z0 + bt, z1 = Z1 - 4;
  for (const x of [ix0, ix1]) for (const y of [iy0, iy1]) a.box(x - e, y - e, z0, x + e, y + e, z1);
  for (const z of [z0, z1 - e]) { a.box(ix0, iy0 - e, z, ix1, iy0 + e, z + e); a.box(ix0, iy1 - e, z, ix1, iy1 + e, z + e); a.box(ix0 - e, iy0, z, ix0 + e, iy1, z + e); a.box(ix1 - e, iy0, z, ix1 + e, iy1, z + e); }
  a.box(X0 + 3, YF + 3, z1, X1 - 3, YB - 3, Z1);
  const sl = (W - 40) * (v.high ? 0.8 : 0.9), sh = (H - bt - 14) / n;
  for (let k = 0; k < n; k++) {
    const zb = z0 + k * sh + 8, hh = sh * 0.82, x0 = cx - sl / 2, sw = D * 0.5;
    a.box(x0 - 4, cy - sw / 2 - 2, zb - 6, x0 + sl + 4, cy + sw / 2 + 2, zb - 2);
    const P = (f, g) => [x0 + sl * f, zb + hh * g];
    prismY(a, [P(0, 0), P(1, 0), P(1, 0.1), P(0.9, 0.16), P(0.15, 0.16), P(0, 0.14)], cy - sw / 2, cy + sw / 2);
    prismY(a, [P(0.02, 0.16), P(0.38, 0.16), P(0.44, v.high ? 0.95 : 0.62), P(0.18, v.high ? 0.98 : 0.66), P(0.03, v.high ? 0.7 : 0.55)], cy - sw * 0.42, cy + sw * 0.42);
    prismY(a, [P(0.38, 0.16), P(0.88, 0.16), P(0.97, 0.26), P(0.86, 0.38), P(0.64, 0.5), P(0.44, v.high ? 0.95 : 0.62)], cy - sw * 0.4, cy + sw * 0.4);
    for (let i = 0; i < 4; i++) { const f = 0.5 + i * 0.09; a.box(x0 + sl * f - 1, cy - sw * 0.2, zb + hh * (0.5 - i * 0.065), x0 + sl * f + 1, cy + sw * 0.2, zb + hh * (0.5 - i * 0.065) + 1.6); }
    heads(a, line(7, (f) => [x0 + sl * lerp(0.42, 0.82, f), zb + hh * (v.high ? lerp(0.9, 0.5, f) : lerp(0.6, 0.38, f))]), cy - sw * 0.42 - 2.2, 1.3, 'y', 8); heads(a, line(5, (f) => [x0 + sl * lerp(0.1, 0.9, f), zb + hh * 0.06]), cy - sw / 2 - 2.2, 1.6, 'y', 8);
    a.box(x0 + sl * 0.6, cy - sw * 0.38, zb + hh * 0.17, x0 + sl * 0.66, cy + sw * 0.38, zb + hh * 0.36);
    a.ell(x0 + sl * 0.93, cy, zb + hh * 0.22, sl * 0.04, sw * 0.38, hh * 0.1, 8, 5);
    a.rect(x0, cy - sw / 2, x0 + sl, cy + sw / 2, 'EQUIP-DETAIL');
  }
  a.log(`Added a plinth, an acrylic cover drawn as twelve edge bars and a top plate and ${n} sneaker${n > 1 ? 's' : ''} ${v.high ? '(high-top)' : '(low-top)'} each with a sole, an upper, a toe cap, a tongue and laces on a riser plate (plan and 3D).`);
}

function photoLedge(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 20;
  a.outline();
  const levels = v.levels, gap = (H - 40) / levels;
  a.box(X0, YB - 14, Z0, X1, YB, Z1);
  for (let k = 0; k < levels; k++) {
    const z = Z0 + 6 + k * gap;
    a.box(X0 + 2, YB - D, z, X1 - 2, YB - 10, z + 8); a.box(X0 + 2, YB - D, z + 8, X1 - 2, YB - D + 8, z + 22);
    a.box(X0 + 14, YB - 28, z - 20, X1 - 14, YB - 14, z); heads(a, line(6, (f) => [lerp(X0 + 30, X1 - 30, f), z + 15]), YB - D, 4, 'y', 8); heads(a, line(4, (f) => [lerp(X0 + 30, X1 - 30, f), YB - 21]), z, 4, 'z', 8);
    let x = X0 + 28; let i = 0;
    while (x < X1 - 80) {
      const fw = 80 + (i % 3) * 40 + (v.big ? 40 : 0), fh = (fw * (1.05 + 0.25 * (i % 2))), lean = 12; if (x + fw > X1 - 20) break;
      const y1 = YB - 22, thk = 10, zb = z + 8;
      prismX(a, [[y1, zb], [y1 + thk, zb], [y1 + thk - lean, zb + fh], [y1 - lean, zb + fh]], x, x + fw);
      prismX(a, [[y1 - lean * 0.2 - 1, zb + fh * 0.1], [y1 - lean * 0.2 - 1 - 2, zb + fh * 0.1], [y1 - lean * 0.8 - 2, zb + fh * 0.9], [y1 - lean * 0.8, zb + fh * 0.9]], x + fw * 0.12, x + fw * 0.88);
      x += fw + 14; i++;
      if (i % 4 === 3 && x < X1 - 120) { a.cyl(x + 20, YB - 50, z + 8, z + 8 + 90, 18, 10); a.cyl(x + 20, YB - 50, z + 8 + 90, z + 8 + 120, 8, 8); a.cone(x + 20, YB - 50, z + 8 + 120, z + 8 + 130, 8, 20, 10); x += 56; }
    }
  }
  a.rect(X0, YB - D, X1, YB, 'EQUIP'); a.line(X0 + 2, YB - D + 8, X1 - 2, YB - D + 8, 'EQUIP-DETAIL');
  a.log(`Added a wall backboard, ${levels} ledge${levels > 1 ? 's' : ''} with a front lip and two brackets each, leaning picture frames with mats and a vase between them (plan and 3D).`);
}

function bottleShip(a, v) {   // length on x
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = D * 0.42, bz = Z0 + H * 0.46;
  a.outline();
  const pr = [[0, 0.18], [0.03, 0.3], [0.1, 0.34], [0.19, 0.3], [0.22, 0.45], [0.28, 0.85], [0.34, 1], [0.9, 1], [0.97, 0.9], [1, 0.4]], pts = [], rr = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([X0 + 4 + t * (W - 8), cy, bz]); rr.push(R * prof(pr, t)); }
  a.tube(pts, rr, 16);
  a.cyl(cx, cy, Z0, bz, 0.01, 3);
  for (const f of [0.28, 0.72]) { const x = X0 + W * f; a.box(x - 14, cy - D * 0.4, Z0, x + 14, cy + D * 0.4, Z0 + H * 0.06); a.box(x - 12, cy - D * 0.4, Z0 + H * 0.06, x + 12, cy - D * 0.4 + 4, bz - R * 0.4); a.box(x - 12, cy + D * 0.4 - 4, Z0 + H * 0.06, x + 12, cy + D * 0.4, bz - R * 0.4); }
  const sx0 = X0 + W * 0.42, sl = W * 0.3, sz = bz - R * 0.5;
  prismY(a, [[sx0, sz], [sx0 + sl, sz], [sx0 + sl * 1.08, sz + R * 0.14], [sx0 - sl * 0.04, sz + R * 0.12]], cy - R * 0.12, cy + R * 0.12);
  for (const f of [0.28, 0.55, 0.78]) { const x = sx0 + sl * f; a.cyl(x, cy, sz, sz + R * 1.0, 0.6, 5); prismY(a, [[x + 0.8, sz + R * 0.2], [x + 0.8 + sl * 0.12, sz + R * 0.3], [x + 0.8 + sl * 0.1, sz + R * 0.85], [x + 0.8, sz + R * 0.95]], cy - 0.4, cy + 0.4); }
  a.line(X0, cy, X1, cy);
  a.log('Added a clear bottle with a neck, shoulders and a lip, two cradle posts on a base and a hull with three masts and square sails sitting inside (plan and 3D).');
}

function globe(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = v.dia * IN / 2, fl = v.floor, gz = Z1 - R - (fl ? H * 0.07 : H * 0.12), tilt = 0.41;
  a.outline();
  const ax = (k) => [cx + k * m.sin(tilt), cy, gz + k * m.cos(tilt)];
  a.ell(cx, cy, gz, R, R, R, 24, 14); a.tube([ax(-R * 1.18), ax(R * 1.18)], [R * 0.035, R * 0.035], 6);
  a.ell(...ax(R * 1.18), R * 0.07, R * 0.07, R * 0.07, 8, 5);
  const eqz = gz; a.tube(Array.from({ length: 25 }, (_, j) => { const g = (j * TAU) / 24; return [cx + R * 1.002 * m.cos(g) * m.cos(tilt), cy + R * 1.002 * m.sin(g), gz - R * 1.002 * m.cos(g) * m.sin(tilt)]; }), Array(25).fill(R * 0.012), 4);
  if (fl) {
    const hr = R * 1.4; ring(a, 'z', cx, cy, gz - R * 0.04, gz + R * 0.04, hr - R * 0.08, hr, 28);
    for (let i = 0; i < 3; i++) { const g = i * TAU / 3 + 0.5; bar(a, [cx + R * 0.15 * m.cos(g), cy + R * 0.15 * m.sin(g), gz - R * 0.1], [cx + W * 0.4 * m.cos(g), cy + D * 0.4 * m.sin(g), Z0 + 14], R * 0.07, 8); a.cyl(cx + W * 0.4 * m.cos(g), cy + D * 0.4 * m.sin(g), Z0, Z0 + 16, R * 0.1, 8); }
    a.cyl(cx, cy, gz - R * 1.1, gz - R * 0.1, R * 0.04, 8);
    a.cyl(cx, cy, Z0 + 14, Z0 + H * 0.25, R * 0.05, 8); a.ell(cx, cy, Z0 + H * 0.3, R * 0.22, R * 0.22, R * 0.08, 10, 5);
  } else {
    a.tube([[cx - R * 1.12, cy, gz - R * 0.2], [cx - R * 1.1, cy, gz + R * 0.1], [cx - R * 0.05, cy, gz + R * 1.14]], [R * 0.03, R * 0.03, R * 0.03], 6);
    for (let i = 0; i < 30; i++) { const g = -0.5 * m.PI + (i * m.PI) / 29, k = R * 1.12; a.tube([[cx + k * m.sin(g), cy, gz + k * m.cos(g) * 1], [cx + k * m.sin(g + 0.1), cy, gz + k * m.cos(g + 0.1)]], [R * 0.02, R * 0.02], 4); }
    lathe(a, cx, cy, Z0, gz - R * 0.9, [R * 0.5, R * 0.42, R * 0.12, R * 0.1, R * 0.12, R * 0.1, R * 0.2], 18);
  }
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, W * 0.4, 'EQUIP-DETAIL');
  a.log(`Added a ${v.dia} in sphere with an equator band, a tilted polar axis with a cap, ${fl ? 'a horizon ring on a three-leg stand with feet and a shelf disc' : 'a half meridian arc and a turned pedestal on a round foot'} (plan and 3D).`);
}

function dollhouse(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 12, st = v.storeys, fh = (H * 0.76) / st, rz = Z0 + H * 0.06 + fh * st;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.06);
  const zb = Z0 + H * 0.06;
  a.box(X0 + 4, YB - t, zb, X1 - 4, YB, rz); a.box(X0 + 4, YF + 20, zb, X0 + 4 + t, YB, rz); a.box(X1 - 4 - t, YF + 20, zb, X1 - 4, YB, rz);
  for (let s = 0; s <= st; s++) a.box(X0 + 4, YF + 20, zb + s * fh - (s ? 3 : 0), X1 - 4, YB, zb + s * fh + (s ? 3 : 3));
  for (let s = 0; s < st; s++) {
    const z0 = zb + s * fh + 3;
    a.box(cx - 3, YF + 20, z0, cx + 3, YB - t, z0 + fh - 6); a.box(cx - 3, YF + 20, z0 + fh * 0.62, cx + 3, YF + D * 0.5, z0 + fh - 6);
    a.box(X0 + 4 + t + 8, YB - t - 40, z0, X0 + 4 + t + 54, YB - t - 8, z0 + 22); a.box(X0 + 4 + t + 8, YB - t - 40, z0 + 22, X0 + 4 + t + 54, YB - t - 36, z0 + 50);
    a.box(cx + 24, YF + D * 0.4, z0, cx + 80, YF + D * 0.6, z0 + 20); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) a.box(cx + 24 + dx * 52, YF + D * 0.4 + dy * (D * 0.2 - 4), z0 + 20, cx + 28 + dx * 52, YF + D * 0.4 + 4 + dy * (D * 0.2 - 4), z0 + 30);
    for (let k = 0; k < 5; k++) a.box(cx - 74 + k * 10, YB - t - 30, z0 + k * (fh * 0.1), cx - 64 + k * 10, YB - t - 4, z0 + k * (fh * 0.1) + 4);
    for (const x of [X0 + 4, X1 - 4 - t]) frameYZ(a, YB - t - 82, z0 + fh * 0.3, YB - t - 40, z0 + fh * 0.82, x - 1, x + t + 1, 3);
    for (const x of [X0 + 4, X1 - 4 - t]) for (const f of [0.35, 0.65]) a.box(x - 1.5, YB - t - 82 + 42 * f - 1, z0 + fh * 0.3, x + t + 1.5, YB - t - 82 + 42 * f + 1, z0 + fh * 0.82);
    for (let k = 0; k < 8; k++) a.box(X1 - 4 - t - 60 + k * 6, YB - t - 90 - 20, z0, X1 - 4 - t - 54 + k * 6, YB - t - 90, z0 + 4 + k * (fh - 14) / 8);
    a.rect(cx - 3, YF + 20, cx + 3, YB - t, 'EQUIP-DETAIL');
  }
  a.prism([[X0 - 8, YB + 0.1], [X0 - 8, YF + 14], [X1 + 8, YF + 14], [X1 + 8, YB + 0.1]].length ? [[X0, YF + 14], [X1, YF + 14], [X1, YB], [X0, YB]] : [], Z0, Z0 + 0.1);
  prismX(a, [[YF + 14, rz], [YB, rz], [YB, rz], [(YF + YB) / 2 + 7, Z1 - H * 0.02]], X0 - 6, X1 + 6);
  prismX(a, [[YF + 14, rz], [(YF + YB) / 2 + 7, Z1], [YB, rz]], X0 - 6, X1 + 6);
  a.box(X1 - 80, YB - 70, rz + 10, X1 - 40, YB - 30, Z1 - 4);
  a.rect(X0 + 4, YF + 20, X1 - 4, YB, 'EQUIP-DETAIL');
  a.log(`Added a base, a back wall and two side walls with window frames, ${st} storey${st > 1 ? 's' : ''} of floors with a partition wall each, a bed, a table with chairs and a stair set per storey, and a gabled roof with a chimney, open at the front (plan and 3D).`);
}

function recordConsole(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, lz = Z0 + H * 0.22, t = 18;
  a.outline();
  for (const x of [X0 + 36, X1 - 36]) for (const y of [YF + 36, YB - 36]) bar(a, [x, y, lz - 6], [x + (x < cx ? -10 : 10), y + (y < cy ? -10 : 10), Z0 + 6], 13, 8);
  const ct = Z0 + H * 0.74, iw = (W - 4 * t) / 3.4, cw = W - 4 * t - 2 * iw;
  a.box(X0, YF, lz, X0 + t, YB, ct); a.box(X1 - t, YF, lz, X1, YB, ct); a.box(X0, YB - 8, lz, X1, YB, ct); a.box(X0, YF, lz, X1, YB, lz + t * 0.6); a.box(X0, YF, ct, X1, YB, ct + 6);
  const dx = [X0 + t + iw, X1 - t - iw]; for (const x of dx) a.box(x - t / 2, YF + 4, lz, x + t / 2, YB, ct);
  for (const [x0, x1] of [[X0 + t, dx[0] - t / 2], [dx[1] + t / 2, X1 - t]]) { a.box(x0, YF, lz + t * 0.6, x1, YF + 6, ct); const n = 12; for (let i = 0; i < n; i++) a.box(x0 + 6 + i * (x1 - x0 - 14) / (n - 1), YF - 1.5, lz + t, x0 + 9 + i * (x1 - x0 - 14) / (n - 1), YF, ct - 12); a.ycyl(YF + 7, YF + 12, (x0 + x1) / 2, lz + (ct - lz) * 0.45, (x1 - x0) * 0.36, 16); a.ycyl(YF + 12, YF + 24, (x0 + x1) / 2, lz + (ct - lz) * 0.45, (x1 - x0) * 0.12, 10); }
  const bx0 = dx[0] + t / 2, bx1 = dx[1] - t / 2; a.box(bx0, YF + 4, lz + (ct - lz) * 0.5, bx1, YB - 8, lz + (ct - lz) * 0.5 + 6);
  for (let i = 0; i < 14; i++) { const x = lerp(bx0 + 8, bx1 - 8, i / 13); a.box(x - 1.5, YF + 10, lz + t * 0.6, x + 1.5, YF + 10 + D * 0.55, lz + t * 0.6 + (ct - lz - t * 0.6) * 0.82); a.box(x - 1.5, YF + 10 + D * 0.4, lz + t * 0.6, x + 1.5, YF + 10 + D * 0.4 + 4, lz + t * 0.6 + (ct - lz - t * 0.6) * 0.82); }
  const tz = Z0 + H * 0.78, pr = m.min(D * 0.36, W * 0.17);
  a.box(cx - W * 0.2, YF + 8, tz, cx + W * 0.2, YB - 8, tz + H * 0.06);
  const px = cx - W * 0.03, py = cy - 6; a.cyl(px, py, tz + H * 0.06, tz + H * 0.075, pr, 24); a.cyl(px, py, tz + H * 0.075, tz + H * 0.078, pr * 0.97, 24); a.cyl(px, py, tz + H * 0.078, tz + H * 0.08, pr * 0.3, 16); a.cyl(px, py, tz + H * 0.08, tz + H * 0.092, 3, 6);
  const ax = cx + W * 0.16, ay = YB - 24; a.cyl(ax, ay, tz + H * 0.06, tz + H * 0.1, 14, 10); bar(a, [ax, ay, tz + H * 0.1], [px + pr * 0.6, py - 4, tz + H * 0.095], 2.2, 5); a.box(px + pr * 0.52, py - 12, tz + H * 0.088, px + pr * 0.66, py - 3, tz + H * 0.098);
  a.box(cx - W * 0.2 - 4, YB - 10, tz + H * 0.06, cx + W * 0.2 + 4, YB - 6, tz + H * 0.2); a.box(cx - W * 0.2 - 4, YB - 14, tz + H * 0.2 - 3, cx + W * 0.2 + 4, YB - 6, tz + H * 0.2);
  a.circ(px, py, pr, 'EQUIP-DETAIL'); a.line(ax, ay, px + pr * 0.6, py - 4);
  a.rect(X0 + t, YF + 8, dx[0], YB - 8, 'EQUIP-DETAIL'); a.rect(dx[1], YF + 8, X1 - t, YB - 8, 'EQUIP-DETAIL');
  a.log(`Added a console on four splayed legs, a cabinet with two speaker bays with grille cloth and cone drivers, an open centre record bay with ${14} sleeved records and dividers, a top with a ${v.plat} in turntable with record and tone arm and a hinged lid (plan and 3D).`);
}
// ------------------------------------------------------------------------------------------ outdoor
function fishingRod(a, v) {   // rod leaning on a stand, shown full height; reel on a seat
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, L = H - 30;
  a.outline();
  for (let i = 0; i < 3; i++) { const g = (i * TAU) / 3 + 1.5; bar(a, [cx, cy, Z0 + 150], [cx + W * 0.45 * m.cos(g), cy + D * 0.45 * m.sin(g), Z0 + 10], 14, 8); a.cyl(cx + W * 0.45 * m.cos(g), cy + D * 0.45 * m.sin(g), Z0, Z0 + 12, 18, 8); }
  a.cyl(cx, cy, Z0 + 140, Z0 + 330, 14, 8);
  a.cyl(cx, cy, Z0 + 330, Z0 + 360, 22, 10);
  const rz = Z0 + 360, bx = cx, by = cy;
  const pts = [], rr = []; const N = 14; for (let i = 0; i <= N; i++) { const t = i / N; pts.push([bx + m.sin(t * 0.2) * L * 0.05, by, rz + t * (H - 390)]); rr.push(lerp(9.5, 1.6, t)); }
  a.tube(pts, rr, 8);
  a.cyl(bx, by, rz - 4, rz + 150, 11.5, 10); a.cyl(bx, by, rz + 150, rz + 175, 9.5, 10);
  a.ell(bx, by - 14, rz + 135, 14, 14, 14, 10, 6);
  a.ycyl(by - 42, by - 14, bx, rz + 100, 20, 14); a.ycyl(by - 52, by - 42, bx, rz + 100, 28, 14); a.ycyl(by - 62, by - 52, bx, rz + 100, 18, 12); a.box(bx - 3, by - 62, rz + 100, bx + 3, by - 40, rz + 100 + 24);
  for (let k = 0; k < v.guides; k++) { const t = (k + 1) / (v.guides + 0.6), z = rz + 190 + t * (H - 390 - 190), x = bx + m.sin(t * 0.2) * L * 0.05, r = lerp(14, 5, t); a.tube([[x - 3, by - 2, z], [x, by - r - 3, z + r * 0.3], [x + 3, by - 2, z + r * 0.6]], [1.1, 1.1, 1.1], 4); }
  a.cyl(bx, by, Z1 - 18, Z1, 1.2, 4);
  a.circ(cx, cy, W * 0.45, 'EQUIP-DETAIL'); a.circ(bx, by, 11, 'EQUIP-DETAIL');
  a.log(`Added a three-leg floor stand with a post and a holder cup, a ${v.len} ft rod blank tapering from a cork grip with a reel seat, a spinning reel with a bail and spool, and ${v.guides} line guides (plan and 3D).`);
}

function backpack(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2;
  a.outline();
  const sec = (z, ww, dd, shift) => ({ z, pts: [[cx - ww / 2, YB - dd + shift], [cx + ww / 2, YB - dd + shift], [cx + ww / 2 * 0.96, YB - 4], [cx - ww / 2 * 0.96, YB - 4], [cx - ww * 0.58 * 0.5, YB - dd * 0.55]].slice(0, 4) });
  const mkz = [0, 0.04, 0.3, 0.7, 0.92, 1];
  const secs = [[0, 0.62, 0.7], [0.05, 0.92, 0.9], [0.35, 1, 1], [0.75, 0.95, 0.95], [0.92, 0.82, 0.7], [1, 0.7, 0.5]].map(([t, wf, df]) => sec(Z0 + 10 + t * (H * 0.86 - 10), W * 0.74 * wf, D * 0.9 * df, 0));
  loftZ(a, secs);
  const topz = Z0 + H * 0.86, tw = W * 0.74;
  a.box(cx - tw * 0.4, YB - D * 0.62, topz, cx + tw * 0.4, YB - D * 0.1, topz + H * 0.07); a.cyl(cx, YB - D * 0.4, Z1 - H * 0.07, Z1 - H * 0.02, W * 0.05, 8);
  a.box(cx - tw * 0.36, YF + D * 0.1, Z0 + H * 0.12, cx + tw * 0.36, YF + D * 0.4, Z0 + H * 0.52);
  for (const s of [-1, 1]) { a.cyl(cx + s * tw * 0.58, YB - D * 0.45, Z0 + H * 0.12, Z0 + H * 0.46, W * 0.07, 10); a.box(cx + s * tw * 0.28 - 6, YB - D * 0.92, Z0 + H * 0.2, cx + s * tw * 0.28 + 6, YB - D * 0.1, Z0 + H * 0.78); a.box(cx + s * tw * 0.5 - 12, YB - D * 0.8, Z0 + H * 0.36, cx + s * tw * 0.5 + 12, YB - D * 0.72, Z0 + H * 0.42); }
  for (const z of [0.3, 0.62]) a.box(cx - tw * 0.5, YB - D * 0.96, Z0 + H * z, cx + tw * 0.5, YB - D * 0.86, Z0 + H * z + 12);
  heads(a, line(8, (f) => [lerp(cx - tw * 0.45, cx + tw * 0.45, f), Z0 + H * 0.3 + 6]), YB - D * 0.96 - 2.4, 4, 'y', 8); heads(a, line(8, (f) => [lerp(cx - tw * 0.45, cx + tw * 0.45, f), Z0 + H * 0.62 + 6]), YB - D * 0.96 - 2.4, 4, 'y', 8); heads(a, line(6, (f) => [lerp(cx - tw * 0.3, cx + tw * 0.3, f), YB - D * 0.4]), topz + H * 0.07, 3, 'z', 8);
  if (v.frame) { for (const s of [-1, 1]) bar(a, [cx + s * tw * 0.4, YB - 4, Z0 + 20], [cx + s * tw * 0.4, YB - 4, topz], 4, 6); }
  a.ell(cx, YB - D * 0.4, Z0 + H * 0.95, 0.01, 0.01, 0.01, 3, 2);
  a.rect(cx - tw / 2, YB - D * 0.9, cx + tw / 2, YB - 4, 'EQUIP-DETAIL'); a.rect(cx - tw * 0.36, YF + D * 0.1, cx + tw * 0.36, YF + D * 0.4, 'EQUIP-DETAIL');
  a.log(`Added a lofted main body with a top lid and a lid strap with buckle, ${v.frame ? 'a frame with two stays, ' : ''}a front pocket, two side pockets, two shoulder straps and compression straps (plan and 3D).`);
}

function firePit(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = W * 0.48, bz = Z0 + H * 0.5;
  a.outline();
  if (v.kind === 'bowl') {
    a.tube([[cx, cy, bz - H * 0.18], [cx, cy, bz - H * 0.1], [cx, cy, bz + H * 0.05], [cx, cy, bz + H * 0.14]], [R * 0.45, R * 0.85, R * 0.98, R], 28); ring(a, 'z', cx, cy, bz + H * 0.14, bz + H * 0.17, R * 0.9, R * 1.01, 28);
    for (let i = 0; i < 3; i++) { const g = (i * TAU) / 3 + 0.5; bar(a, [cx + R * 0.35 * m.cos(g), cy + R * 0.35 * m.sin(g), bz - H * 0.15], [cx + R * 0.7 * m.cos(g), cy + R * 0.7 * m.sin(g), Z0 + 6], R * 0.05, 8); }
    for (let i = 0; i < 12; i++) { const g = (i * TAU) / 12; a.cyl(cx + R * 0.97 * m.cos(g), cy + R * 0.97 * m.sin(g), bz + H * 0.03, bz + H * 0.1, 3, 4); }
  } else {
    const nst = v.stones; ring(a, 'z', cx, cy, Z0, Z0 + H * 0.32, R * 0.82, R, 20);
    for (let k = 0; k < 2; k++) for (let i = 0; i < nst; i++) { const g = (i * TAU) / nst + k * (m.PI / nst); a.ell(cx + R * 0.89 * m.cos(g), cy + R * 0.89 * m.sin(g), Z0 + H * (0.14 + k * 0.17), R * 0.11, R * 0.11, H * 0.11, 8, 5); }
  }
  const gz = Z0 + H * (v.kind === 'bowl' ? 0.78 : 0.7);
  if (v.grate) { for (let i = 0; i < 3; i++) { const g = (i * TAU) / 3 + 1; a.cyl(cx + R * 0.82 * m.cos(g), cy + R * 0.82 * m.sin(g), Z0 + H * (v.kind === 'bowl' ? 0.5 : 0.3), gz, 5, 6); } ring(a, 'z', cx, cy, gz, gz + 5, R * 0.78, R * 0.84, 24); for (let k = -4; k <= 4; k++) { const y = (k * R * 0.78) / 4.5, hh = m.sqrt(m.max(0, R * R * 0.6 - y * y)); a.box(cx - hh, cy + y - 1.8, gz, cx + hh, cy + y + 1.8, gz + 3.6); } }
  const lz0 = v.kind === 'bowl' ? bz - H * 0.1 : Z0 + H * 0.08;
  for (let i = 0; i < 6; i++) { const g = i * 1.1, r = R * 0.4 * (i % 2 ? 0.8 : 0.3); a.tube([[cx + r * m.cos(g) - 40, cy + r * m.sin(g), lz0 + 20 * (i % 3)], [cx + r * m.cos(g) + 40, cy + r * m.sin(g) + 10, lz0 + 6 + 20 * (i % 3)]], [R * 0.06, R * 0.06], 6); }
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.82, 'EQUIP-DETAIL');
  a.log(`Added ${v.kind === 'bowl' ? 'a steel bowl with a rolled rim, three splayed legs and rim vent holes' : `a ring wall of ${v.stones * 2} stacked stones`}${v.grate ? ', a cooking grate on three posts' : ''} and a pile of split logs (plan and 3D).`);
}

function paddleBoard(a, v) {   // alongX style handled by wrapper: nose at y = YF
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, L = D, bt = H * 0.34, zb = Z0 + H * 0.5;
  a.outline();
  const op = [[0, 0.02], [0.03, 0.55], [0.1, 0.88], [0.25, 1], [0.7, 1], [0.9, 0.78], [0.97, 0.5], [1, 0.3]];
  const secs = []; for (let k = 0; k <= 56; k++) { const t = k / 56, hw = (W / 2) * prof(op, t), zr = prof([[0, 0.5], [0.06, 0.2], [0.5, 0], [0.9, 0.12], [1, 0.4]], t) * bt * 1.6; secs.push({ y: YF + t * L, pts: [[cx - hw * 0.6, zb - bt * 0.5 + zr], [cx + hw * 0.6, zb - bt * 0.5 + zr], [cx + hw, zb], [cx + hw * 0.7, zb + bt * 0.5 + zr * 0.3], [cx - hw * 0.7, zb + bt * 0.5 + zr * 0.3], [cx - hw, zb]] }); }
  loftY(a, secs);
  a.box(cx - W * 0.2, YF + L * 0.35, zb + bt * 0.5, cx + W * 0.2, YF + L * 0.65, zb + bt * 0.5 + 6);
  a.box(cx - 3, YB - L * 0.05, zb - bt * 0.5 - 25, cx + 3, YB - L * 0.0 - 1, zb - bt * 0.5); a.box(cx - W * 0.02, YB - L * 0.2, zb - bt * 0.5 - 30, cx + W * 0.02, YB - L * 0.08, zb - bt * 0.5);
  a.box(cx - W * 0.2, YF + L * 0.1, zb + bt * 0.5 + 4, cx + W * 0.2, YF + L * 0.14, zb + bt * 0.5 + 8);
  for (const f of [0.28, 0.72]) { a.box(cx - W * 0.45, YF + L * f - 20, Z0, cx + W * 0.45, YF + L * f + 20, Z0 + H * 0.1); a.box(cx - W * 0.45, YF + L * f - 20, Z0, cx - W * 0.45 + 8, YF + L * f + 20, zb - bt * 0.4); a.box(cx + W * 0.45 - 8, YF + L * f - 20, Z0, cx + W * 0.45, YF + L * f + 20, zb - bt * 0.4); }
  a.line(cx, YF, cx, YB);
  a.log(`Added a lofted board with a pointed nose, a rounded tail, a traction pad, a bungee tie-down at the nose, a centre fin and a tail fin box, resting on two wall cradles (plan and 3D).`);
}

function insectHotel(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 18, nt = v.tiers, th = (H - 90) / nt;
  a.outline();
  for (const x of [X0 + 20, X1 - 20]) for (const y of [YF + 20, YB - 20]) a.cyl(x, y, Z0, Z0 + 60, 10, 6);
  a.box(X0, YF, Z0 + 60, X1, YB, Z0 + 60 + t);
  a.prism([[X0 - 20, YF - 10], [X1 + 20 > X1 ? X1 : X1, YF], [X1, YB], [X0, YB]].length ? [[X0, YF], [X1, YF], [X1, YB], [X0, YB]] : [], Z0 + 60, Z0 + 60.1);
  for (let k = 0; k < nt; k++) {
    const z0 = Z0 + 60 + t + k * th, z1 = z0 + th;
    a.box(X0, YF, z0, X0 + t, YB, z1); a.box(X1 - t, YF, z0, X1, YB, z1); a.box(X0 + t, YB - 8, z0, X1 - t, YB, z1); a.box(X0, YF, z1 - 6, X1, YB, z1);
    const kind = k % 3, ix0 = X0 + t, ix1 = X1 - t, iw = ix1 - ix0;
    if (kind === 0) { const n = m.floor(iw / 40); for (let i = 0; i < n; i++) for (let r = 0; r < m.floor((th - 6) / 40); r++) { const x = ix0 + 20 + i * (iw - 40) / m.max(1, n - 1), z = z0 + 24 + r * 40; a.ycyl(YF + 8, YB - 8, x, z, 16, 6); } }
    else if (kind === 1) { const n = m.floor(iw / 24); for (let i = 0; i < n; i++) { const x = ix0 + 10 + i * (iw - 20) / m.max(1, n - 1); a.box(x - 8, YF + 6, z0 + 2, x + 8, YB - 8, z1 - 8); } }
    else { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = ix0 + 20 + i * (iw - 40) / 3, z = z0 + 16 + j * ((th - 20) / 2.5); a.ell(x + (j % 2) * 8, YF + D * 0.5, z, 16, D * 0.38, 12, 6, 4); } a.box(ix0, YF + 2, z0 + th * 0.2, ix1, YF + 3.2, z1 - 8); }
  }
  const rz = Z0 + 60 + t + nt * th; prismX(a, [[YF - 0, rz], [YB, rz], [YB, rz + 4], [(YF + YB) / 2, Z1], [YF, rz + 4]].length ? [[YF, rz], [YB, rz], [(YB + YF) / 2 + 20, Z1 - 4], [(YB + YF) / 2 - 20, Z1 - 4]] : [], X0, X1);
  a.rect(X0, YF, X1, YB, 'EQUIP');
  a.log(`Added four legs, a base, ${nt} stacked compartments in a timber frame with a back panel, filled in turn with drilled bamboo-style tubes, a bundle of cane lengths and rounded wood chunks, under a sloped roof (plan and 3D).`);
}

function batBox(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 14;
  a.outline();
  a.box(X0, YB - 18, Z0, X1, YB, Z1);
  a.box(X0, YF + 10, Z0 + 40, X0 + t, YB - 18, Z1 - H * 0.1); a.box(X1 - t, YF + 10, Z0 + 40, X1, YB - 18, Z1 - H * 0.1); a.box(X0 + t, YF + 10, Z0 + 40, X1 - t, YB - 18, Z0 + 46);
  a.box(X0 + t, YF + 10, Z0 + 46, X1 - t, YF + 24, Z1 - H * 0.12);
  a.box(X0 + t, YB - 18, Z0 + 12, X1 - t, YB - 14, Z0 + 40);
  for (let i = 0; i < v.chambers; i++) { const x = X0 + t + (W - 2 * t) * (i + 0.5) / v.chambers; a.box(x - 1.5, YF + 24, Z0 + 46, x + 1.5, YB - 18, Z1 - H * 0.2); }
  prismX(a, [[YF - 8, Z1 - H * 0.1], [YB, Z1 - H * 0.1], [YB, Z1], [YF - 8, Z1 - H * 0.04]], X0 - 0, X1);
  a.box(X0 + 20, YB - 30, Z0 + H * 0.2, X0 + 40, YB - 18, Z0 + H * 0.2 + 4); a.box(X1 - 40, YB - 30, Z0 + H * 0.2, X1 - 20, YB - 18, Z0 + H * 0.2 + 4);
  heads(a, line(14, (f, i) => [lerp(X0 + 10, X1 - 10, f), i % 2 ? Z0 + H * 0.35 : Z0 + H * 0.65]), YF + 24, 2.6, 'y', 8); for (let g = 0; g < 10; g++) a.box(X0 + t, YB - 18 - g * 2.2 - 1.2, Z0 + 14 + g * 2, X1 - t, YB - 18 - g * 2.2, Z0 + 16 + g * 2 + 20);
  heads(a, line(8, (f) => [lerp(X0 + 20, X1 - 20, f), Z1 - 20]), YB - 20, 3, 'y', 8); for (let i = 0; i < 8; i++) a.box(X0 + t + 2 + i * ((W - 2 * t - 4) / 8), YF + 10, Z1 - H * 0.1, X0 + t + 4 + i * ((W - 2 * t - 4) / 8), YB, Z1 - H * 0.1 + 3);
  a.rect(X0, YB - 18, X1, YB, 'EQUIP-DETAIL'); a.rect(X0 + t, YF + 10, X1 - t, YB - 18, 'EQUIP-DETAIL');
  a.log(`Added a back board with mounting ears, a floor, two sides, a front plate with a landing gap below it, ${v.chambers} roost chamber${v.chambers > 1 ? 's' : ''} divided by thin baffles, a grooved landing board and a sloped roof overhang (plan and 3D).`);
}

function spottingScope(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, th = Z0 + H * 0.58;
  a.outline();
  for (let i = 0; i < 3; i++) { const g = (i * TAU) / 3 + 1.57, sp = W * 0.46; bar(a, [cx + 8 * m.cos(g), cy + 8 * m.sin(g), th], [cx + sp * m.cos(g), cy + sp * m.sin(g), Z0 + 8], 7, 6); bar(a, [cx + sp * m.cos(g) * 0.1, cy + sp * m.sin(g) * 0.1, th - 60], [cx + sp * m.cos(g) * 0.55, cy + sp * m.sin(g) * 0.55, Z0 + H * 0.2], 2, 4); a.cyl(cx + sp * m.cos(g), cy + sp * m.sin(g), Z0, Z0 + 9, 8, 6); }
  a.cyl(cx, cy, th - 4, th + 12, 22, 14); a.box(cx - 8, cy - 8, th + 12, cx + 8, cy + 8, th + 34); a.xcyl(cx + 8, cx + 60, cy, th + 20, 4, 6);
  a.box(cx - 40, cy - 14, th + 34, cx + 40, cy + 14, th + 40);
  const L = v.len * IN, r = v.ap * IN / 2, zz = th + 40 + r * 0.8;
  const pr = [[0, 1.0], [0.06, 1.15], [0.2, 1.0], [0.85, 0.9], [0.93, 0.62], [1, 0.5]];
  const pts = [], rr = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push([cx, cy - L * 0.45 + t * L, zz]); rr.push(r * prof(pr, t) * 0.92); }
  a.tube(pts, rr, 16); a.ycyl(cy - L * 0.45 - 20, cy - L * 0.45, cx, zz, r * 0.98, 16); a.ycyl(cy + L * 0.5, cy + L * 0.5 + 12, cx, zz, r * 0.5, 12);
  a.ycyl(cy - L * 0.45 + L * 0.5, cy - L * 0.45 + L * 0.58, cx, zz, r * 1.02, 16); a.cyl(cx, cy - L * 0.45 + L * 0.4, zz + r * 0.9, zz + r * 1.0 + 6, 6, 6);
  a.box(cx - 14, cy - L * 0.45 + L * 0.1, zz - r * 1.3, cx + 14, cy - L * 0.45 + L * 0.2, zz - r * 0.9); a.ycyl(cy + L * 0.5 + 12, cy + L * 0.5 + 40, cx, zz + r * 0.35, r * 0.4, 10);
  a.circ(cx, cy, W * 0.46, 'EQUIP-DETAIL'); a.rect(cx - r, cy - L * 0.45, cx + r, cy + L * 0.55, 'EQUIP-DETAIL');
  a.log(`Added a three-leg tripod with braces and feet, a pan head with a lever, a mounting plate and a ${v.ap} in aperture scope with a dew shield, focus ring, sun-visor and an eyepiece (plan and 3D).`);
}

function archeryTarget(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = v.dia * IN / 2, tz = Z0 + H - R - 40;
  a.outline();
  for (const s of [-1, 1]) { a.box(cx + s * W * 0.38 - 14, YF, Z0, cx + s * W * 0.38 + 14, YB, Z0 + 40); bar(a, [cx + s * W * 0.38, cy, Z0 + 40], [cx + s * R * 0.7, cy, tz - R * 0.3], 11, 6); a.box(cx + s * R * 0.7 - 22, cy - 20, tz - R * 0.35, cx + s * R * 0.7 + 22, cy + 20, tz + R * 0.2); }
  a.box(cx - W * 0.38, cy - 10, Z0 + H * 0.35, cx + W * 0.38, cy + 10, Z0 + H * 0.35 + 30);
  a.ycyl(cy - D * 0.4, cy + D * 0.4, cx, tz, R, 36);
  const cols = [0.2, 0.4, 0.6, 0.8, 1]; for (let i = 0; i < 5; i++) a.ycyl(cy - D * 0.4 - 0.8 - i * 0.2, cy - D * 0.4 - 0.2 - i * 0.2, cx, tz, R * (1 - i * 0.2) * 0.98, 36);
  ring(a, 'y', cx, tz, cy - D * 0.4 - 3, cy + D * 0.4, R * 0.98, R * 1.04, 36);
  for (let i = 0; i < 4; i++) a.ycyl(cy - D * 0.4 - 0.3, cy - D * 0.4 + 0.1, cx + (i - 1.5) * R * 0.1, tz + R * 0.05, 3.2, 4);
  a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.rect(X0, YF, X1, YB, 'EQUIP');
  a.log(`Added a foam butt ${v.dia} in across with five scoring rings, a binding rim and arrow holes, held by two angled posts on weighted feet with a cross brace (plan and 3D).`);
}

function campLantern(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, R = W * 0.4, bz = Z0 + H * 0.1;
  a.outline();
  a.cone(cx, cy, Z0, bz, R * 0.9, R, 20); a.cyl(cx, cy, bz, bz + H * 0.04, R, 20);
  if (v.kind === 'led') { a.tube([[cx, cy, bz + H * 0.04], [cx, cy, bz + H * 0.6], [cx, cy, bz + H * 0.7]], [R * 0.98, R * 0.92, R * 0.9], 20); for (let i = 0; i < 8; i++) { const g = (i * TAU) / 8; a.cyl(cx + R * m.cos(g), cy + R * m.sin(g), bz + H * 0.04, bz + H * 0.7, 1.8, 4); } a.ell(cx, cy, bz + H * 0.2, R * 0.55, R * 0.55, H * 0.14, 12, 7); }
  else { a.cyl(cx, cy, bz + H * 0.04, bz + H * 0.09, R * 0.5, 14); for (let i = 0; i < 4; i++) { const g = (i * TAU) / 4 + m.PI / 4; a.cyl(cx + R * 0.88 * m.cos(g), cy + R * 0.88 * m.sin(g), bz + H * 0.04, bz + H * 0.62, 2.5, 6); } a.tube([[cx, cy, bz + H * 0.1], [cx, cy, bz + H * 0.3], [cx, cy, bz + H * 0.58]], [R * 0.3, R * 0.7, R * 0.45], 14); a.cone(cx, cy, bz + H * 0.58, bz + H * 0.66, R * 0.92, R * 0.1, 20); a.cone(cx, cy, bz + H * 0.45, bz + H * 0.56, R * 0.35, R * 0.12, 12); }
  a.cone(cx, cy, bz + H * 0.7, Z1 - H * 0.12, R * 1.05, R * 0.5, 20); a.cyl(cx, cy, Z1 - H * 0.12, Z1 - H * 0.08, R * 0.45, 12);
  a.tube(Array.from({ length: 13 }, (_, i) => { const g = (i / 12) * m.PI; return [cx + R * 0.9 * m.cos(g), cy, Z1 - H * 0.08 + H * 0.08 * m.sin(g)]; }), Array(13).fill(2), 4);
  a.ycyl(cy + R * 0.9, cy + R * 1.05, cx + R * 0.7, bz + H * 0.02, 3, 6);
  a.circ(cx, cy, R, 'EQUIP-DETAIL');
  a.log(`Added a base with a ${v.kind === 'led' ? 'battery housing, a frosted globe and a ring of uprights' : 'fuel tank, a glass chimney on four posts, a mantle and a vent cap'}, a vented crown, a carry bail and a control knob (plan and 3D).`);
}

function pottingBench(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, t = 22, tz = Z0 + H * 0.52;
  a.outline();
  for (const x of [X0 + 20, X1 - 20 - 44]) for (const y of [YF + 20, YB - 20 - 44]) a.box(x, y, Z0, x + 44, y + 44, v.hutch ? Z1 : tz);
  for (const y of [YF + 20, YB - 64]) a.box(X0 + 20, y + 4, Z0 + H * 0.12, X1 - 20, y + 40, Z0 + H * 0.12 + 20);
  a.box(X0, YF, tz, X1, YB, tz + t);
  const sx = X0 + W * 0.58; a.box(sx, YF + D * 0.18, tz - 100, X1 - 10, YB - D * 0.18, tz + 2);
  a.box(sx + 10, YF + D * 0.2, tz - 98, X1 - 12, YB - D * 0.2, tz - 70); a.ycyl(YB - D * 0.25, YB - D * 0.1, X1 - W * 0.12, tz + t + 40, 6, 8);
  a.box(X0 + 20, YB - D * 0.5, Z0 + H * 0.12 + 20, X0 + W * 0.52, YB - 24, Z0 + H * 0.12 + 160);
  for (let i = 0; i < 3; i++) { const x = X0 + 70 + i * 140; if (x > sx - 90) break; a.cone(x, YF + D * 0.5, tz + t, tz + t + 70, 40, 30, 12); a.cyl(x, YF + D * 0.5, tz + t + 70, tz + t + 95, 8, 6); a.ell(x, YF + D * 0.5, tz + t + 125, 30, 30, 36, 8, 5); }
  if (v.hutch) { a.box(X0 + 20, YB - 20, tz + t, X1 - 20, YB, Z1 - 30); a.box(X0, YB - 130, Z0 + H * 0.78, X1, YB - 18, Z0 + H * 0.78 + 20); a.prism([[X0, YB - 130], [X1, YB - 130], [X1, YB], [X0, YB]], Z1 - 30, Z1); for (let i = 0; i < 5; i++) a.cyl(X0 + 60 + i * (W - 120) / 4, YB - 14, Z0 + H * 0.52 + t + 120, Z0 + H * 0.52 + t + 135, 5, 6); }
  else a.box(X0 + 20, YB - 22, tz + t, X1 - 20, YB, tz + t + 90);
  a.rect(sx, YF + D * 0.18, X1 - 10, YB - D * 0.18, 'EQUIP-DETAIL'); a.rect(X0 + 20, YB - D * 0.5, X0 + W * 0.52, YB - 24, 'EQUIP-DETAIL');
  a.log(`Added four posts with front and back rails, a lower shelf with a soil bin, a slatted work top with a sink basin and a tap, ${v.hutch ? 'a tall back hutch with a shelf and hanging hooks' : 'a low back splash'} and pots with plants on the top (plan and 3D).`);
}

function equatorial(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a, cy = (YF + YB) / 2, th = Z0 + H * 0.42, lat = 0.7, L = v.len * IN, r = v.ap * IN / 2;
  a.outline();
  for (let i = 0; i < 3; i++) { const g = (i * TAU) / 3 + 1.57, sp = W * 0.46; bar(a, [cx + 10 * m.cos(g), cy + 10 * m.sin(g), th], [cx + sp * m.cos(g), cy + sp * m.sin(g), Z0 + 8], 12, 6); a.cyl(cx + sp * m.cos(g), cy + sp * m.sin(g), Z0, Z0 + 9, 13, 6); }
  a.cyl(cx, cy, Z0 + H * 0.12, Z0 + H * 0.12 + 14, W * 0.1, 14); a.cyl(cx, cy, th - 8, th + 20, 40, 16);
  const hx = cx, ax = (k) => [hx, cy + k * m.cos(lat), th + 40 + k * m.sin(lat)];
  a.tube([ax(-100), ax(300)], [34, 34], 12); a.box(hx - 36, cy - 30, th + 20, hx + 36, cy + 30, th + 50);
  const dc = ax(300); a.box(dc[0] - 60, dc[1] - 25, dc[2] - 10, dc[0] + 60, dc[1] + 25, dc[2] + 25);
  const cz = dc[2] + 25; a.box(dc[0] - 40, dc[1] - 20, cz, dc[0] + 40, dc[1] + 20, cz + 30);
  const tpt = []; const tr = []; const pr = [[0, 1], [0.08, 1.1], [0.9, 1], [1, 0.8]];
  const tz0 = cz + 30 + r * 0.5; for (let i = 0; i <= 14; i++) { const t = i / 14; tpt.push([cx, cy - L * 0.4 + t * L * m.cos(0.5), tz0 + t * L * m.sin(0.5) - L * 0.12]); tr.push(r * prof(pr, t)); }
  a.tube(tpt, tr, 16); a.box(cx - r * 1.3, cy - 8, tz0 - r * 1.1, cx + r * 1.3, cy + 8, tz0 - r * 0.8);
  a.ycyl(cy + L * 0.5, cy + L * 0.5 + 14, cx, tz0 + L * 0.3, r * 0.3, 8); a.cyl(cx + r * 1.3, cy - 6, tz0 - r * 0.8, tz0 - r * 0.8 + 60, 10, 8);
  const cwz = ax(-100); a.cyl(cwz[0] + 0, cwz[1] + 0, cwz[2] - 140, cwz[2], 4, 6); a.cyl(cwz[0], cwz[1], cwz[2] - 150, cwz[2] - 130, 40, 12); a.ell(cwz[0], cwz[1], cwz[2] - 170, 42, 42, 30, 10, 6);
  a.circ(cx, cy, W * 0.46, 'EQUIP-DETAIL'); a.circ(cx, cy, 40, 'EQUIP-DETAIL');
  a.log(`Added a three-leg tripod with spreader and feet, an equatorial head with a polar axis, a declination axis with a counterweight shaft and weight, and a ${v.ap} in aperture reflector tube with a dew cap, a finder and a focuser (plan and 3D).`);
}
const FAMS = [
  // ---------------------------------------------------------------- craft
  fam({ cat: 'hobby/craft', title: 'Generic tailor dress form',
    desc: (v) => `Adjustable-style dress form with a five-leg base with feet, a height collar and pole, a lofted torso with bust, waist and hip curves (shoulder half width ${v.hw} in), a neck cap and a top knob.`,
    vs: rows([['women size 4, 62 in', 24, 24, 62, { hw: 7.2, dp: 4.6 }], ['women size 8, 63 in', 24, 24, 63, { hw: 7.6, dp: 4.9 }], ['women size 12, 64 in', 24, 24, 64, { hw: 8, dp: 5.2 }], ['women size 16, 64 in', 24, 24, 64, { hw: 8.5, dp: 5.6 }], ['women size 20, 65 in', 25, 25, 65, { hw: 9, dp: 6 }], ['men 38 in chest, 66 in', 24, 24, 66, { hw: 8.4, dp: 5.4 }], ['men 42 in chest, 67 in', 25, 25, 67, { hw: 8.9, dp: 5.9 }], ['men 46 in chest, 68 in', 26, 26, 68, { hw: 9.4, dp: 6.4 }]]),
    build: dressForm }),
  fam({ cat: 'hobby/craft', title: 'Generic rolling craft cart',
    desc: (v) => `Rolling cart on four casters with four corner posts, ${v.dr} drawers with fronts and pulls, ${v.sh} open shelves holding craft boxes and spools, and a rimmed top.`,
    vs: rows([['three open shelves, 18 in', 18, 14, 34, { dr: 0, sh: 3 }], ['four open shelves, 24 in', 24, 16, 38, { dr: 0, sh: 4 }], ['three drawers and one shelf, 20 in', 20, 15, 34, { dr: 3, sh: 1 }], ['four drawers and two shelves, 24 in', 24, 16, 40, { dr: 4, sh: 2 }], ['five drawers, 24 in', 24, 16, 36, { dr: 5, sh: 0 }], ['six drawers, 30 in wide', 30, 18, 38, { dr: 6, sh: 0 }], ['eight drawers and a shelf, 30 in', 30, 18, 44, { dr: 8, sh: 1 }], ['two drawers and three shelves, 28 in', 28, 17, 42, { dr: 2, sh: 3 }]]),
    build: craftCart }),
  fam({ cat: 'hobby/craft', title: 'Generic wall thread rack',
    desc: (v) => `Wall rack with a backboard, top and bottom rails and ${v.cols * v.rows} pegs in ${v.rows} rows, each carrying a thread spool with a core and end flanges.`,
    vs: rows([['4 x 5 pegs, 12 x 14 in', 12, 3.5, 14, { cols: 4, rows: 5 }], ['6 x 6 pegs, 18 x 16 in', 18, 3.5, 16, { cols: 6, rows: 6 }], ['8 x 6 pegs, 24 x 16 in', 24, 3.5, 16, { cols: 8, rows: 6 }], ['8 x 9 pegs, 24 x 24 in', 24, 3.5, 24, { cols: 8, rows: 9 }], ['10 x 8 pegs, 30 x 22 in', 30, 3.5, 22, { cols: 10, rows: 8 }], ['12 x 10 pegs, 36 x 28 in', 36, 3.5, 28, { cols: 12, rows: 10 }], ['5 x 3 pegs, 15 x 9 in', 15, 3.5, 9, { cols: 5, rows: 3 }]]),
    build: threadRack }),
  fam({ cat: 'hobby/craft', title: 'Generic umbrella yarn swift',
    desc: (v) => `Umbrella swift with a clamp base, a central post and hub, eight spreading arms with a ring and rim posts holding a ${v.dia} in skein.`,
    vs: rows([['small, 24 in skein', 17, 17, 22, { dia: 24 }], ['standard, 30 in skein', 21, 21, 26, { dia: 30 }], ['large, 38 in skein', 26, 26, 30, { dia: 38 }]]),
    build: yarnSwift }),
  fam({ cat: 'hobby/craft', title: 'Generic benchtop wood lathe',
    desc: (v) => `Wood lathe with ${v.stand ? 'a leg stand with a shelf' : 'four feet'}, two bed bars, a headstock with spindle and drive pulley, a tailstock with handwheel, a banjo and tool rest and a ${v.swing} in swing turning blank between centres.`,
    vs: rows([['mini, 12 in swing, 24 in bed', 33, 11, 11, { swing: 6 }], ['midi, 12 in swing, 36 in bed', 45, 12, 12, { swing: 6 }], ['benchtop, 16 in swing, 40 in bed', 52, 13, 13, { swing: 8 }], ['on stand, 12 in swing', 48, 14, 38, { swing: 6, stand: true }], ['on stand, 16 in swing', 56, 16, 40, { swing: 8, stand: true }], ['on stand, 20 in swing, long bed', 66, 18, 42, { swing: 10, stand: true }]]),
    build: woodLathe }),
  fam({ cat: 'hobby/craft', title: 'Generic hobby scroll saw',
    desc: (v) => `Scroll saw with a base with feet and a motor housing, a ${v.throat} in throat C arm, a tilting table with a blade hole, the blade held between two clamps, a tension lever, a hold-down and a dust blower hose.`,
    vs: rowsX([['16 in throat', 26, 14, 16, { throat: 16 }], ['18 in throat', 28, 15, 17, { throat: 18 }], ['21 in throat', 32, 16, 18, { throat: 21 }], ['24 in throat', 36, 17, 20, { throat: 24 }]]),
    build: scrollSaw }),
  fam({ cat: 'hobby/craft', title: 'Generic screen printing carousel',
    desc: (v) => `Screen printing press with a round base, a centre post with a head and ${v.n} radial arms, each with a flat pallet and a mesh frame on a swing arm above it.`,
    vs: rows([['two stations', 44, 44, 40, { n: 2 }], ['four stations', 60, 60, 44, { n: 4 }], ['six stations', 78, 78, 46, { n: 6 }], ['eight stations', 96, 96, 48, { n: 8 }]]),
    build: screenPress }),
  fam({ cat: 'hobby/craft', title: 'Generic floor quilting frame',
    desc: 'Quilting frame with two end frames on feet with posts and top rails, three padded take-up rollers with locking knobs and a quilt sandwich stretched between them.',
    vs: rows([['lap size, 60 in', 60, 30, 40, {}], ['queen size, 100 in', 100, 36, 42, {}], ['king size, 120 in', 120, 36, 44, {}]]),
    build: quiltFrame }),
  fam({ cat: 'hobby/craft', title: 'Generic jeweller\'s workbench',
    desc: 'Bench with an arm cut-out, a bench pin, a leather-catch tray under it, a back splash with a tool rail, a polishing motor, a flex shaft hanger and a task lamp on a swing arm.',
    vs: rows([['single position, 36 in', 36, 24, 40, {}], ['wide, 48 in', 48, 26, 42, {}], ['two position, 60 in', 60, 28, 42, {}]]),
    build: jewelBench }),
  // ---------------------------------------------------------------- models
  fam({ cat: 'hobby/models', title: 'Generic model railway track piece',
    desc: (v) => `HO-scale track piece: ${v.kind === 'straight' ? 'a straight section' : v.kind === 'curve' ? `a ${v.R} in radius curve through ${v.ang} degrees` : `a ${v.hand > 0 ? 'left' : 'right'}-hand turnout with a diverging route and a point motor`} with a ballast bed, closely spaced sleepers and two rails at 16.5 mm gauge.`,
    vs: [['straight, 9 in', 9.2, 1.7, 0.3, 0, { kind: 'straight' }], ['straight, 18 in', 18.2, 1.7, 0.3, 0, { kind: 'straight' }], ['straight, 36 in', 36.2, 1.7, 0.3, 0, { kind: 'straight' }],
      ['curve, 18 in radius, 30 degrees', 10.7, 4.5, 0.3, 0, { kind: 'curve', R: 18, ang: 30 }], ['curve, 18 in radius, 45 degrees', 14.3, 7.3, 0.3, 0, { kind: 'curve', R: 18, ang: 45 }], ['curve, 24 in radius, 30 degrees', 13.8, 5.7, 0.3, 0, { kind: 'curve', R: 24, ang: 30 }], ['curve, 36 in radius, 22.5 degrees', 15.2, 6.2, 0.3, 0, { kind: 'curve', R: 36, ang: 22.5 }],
      ['turnout, left hand, 12 in', 12.2, 3.8, 0.3, 0, { kind: 'turnout', hand: 1, R: 30, ang: 12 }], ['turnout, right hand, 12 in', 12.2, 3.8, 0.3, 0, { kind: 'turnout', hand: -1, R: 30, ang: 12 }]],
    build: trackPiece }),
  fam({ cat: 'hobby/models', title: 'Generic model railway signal',
    desc: (v) => v.kind === 'semaphore' ? 'Semaphore signal with a base plate, a tapered mast with ladder rungs, a lamp box, a pivoting arm with a counterweight and a spectacle lamp.' : v.kind === 'colour' ? 'Colour light signal with a base plate, a mast and a three-lens head with hoods.' : `Signal gantry over ${v.tracks} tracks with two lattice towers on base plates, a double-chord bridge with diagonal bracing, ${v.tracks} three-lens heads with hoods and a walkway rail.`,
    vs: rows([['semaphore, single arm, 4 in', 0.9, 0.7, 4.2, { kind: 'semaphore' }], ['colour light, three aspect, 3 in', 0.9, 0.7, 3.2, { kind: 'colour' }], ['gantry over two tracks', 3.9, 0.7, 4, { kind: 'gantry', tracks: 2 }], ['gantry over three tracks', 5.5, 0.7, 4, { kind: 'gantry', tracks: 3 }]]),
    build: railSignal }),
  fam({ cat: 'hobby/models', title: 'Generic model railway turntable',
    desc: (v) => `Turntable with a pit and lining wall, a rim rail, a ${v.dia} in bridge with two rails, ties and a walkway, a centre bearing, a control hut and approach track stubs.`,
    vs: rows([['HO, 12 in bridge', 15, 15, 1.4, { dia: 12 }], ['HO, 16 in bridge', 19, 19, 1.4, { dia: 16 }], ['O scale, 24 in bridge', 28, 28, 2.4, { dia: 24 }]]),
    build: turntable }),
  fam({ cat: 'hobby/models', title: 'Generic model container ship',
    desc: (v) => `Display model with a lofted hull with a bulbous bow and a stern, a plinth with two cradles, ${v.bays * v.rowsC} stacked container stacks in ${v.bays} bays, an aft accommodation block with a bridge deck and a funnel.`,
    vs: rowsX([['12 in long, 6 bays', 1.9, 12, 3.6, { bays: 6, rowsC: 4, tiers: 2 }], ['20 in long, 10 bays', 3.1, 20, 5.4, { bays: 10, rowsC: 5, tiers: 3 }], ['30 in long, 15 bays', 4.5, 30, 7.6, { bays: 15, rowsC: 6, tiers: 3 }], ['40 in long, 20 bays', 5.9, 40, 9.6, { bays: 20, rowsC: 7, tiers: 4 }]]),
    build: alongX(ship) }),
  fam({ cat: 'hobby/models', title: 'Generic model lighthouse',
    desc: (v) => `Model lighthouse with a rock base, a tapered round tower with ${v.bands} painted bands, a door and two windows, a gallery with a balustrade, a glazed lantern room with mullions and a domed roof${v.cottage ? ' and an attached keeper cottage with a pitched roof' : ''}.`,
    vs: rows([['plain tower, 8 in', 5, 5, 8, { bands: 0, cottage: false }], ['with keeper cottage, 12 in', 9, 6, 12, { bands: 0, cottage: true }], ['banded tower, 18 in', 7, 7, 18, { bands: 3, cottage: false }], ['tall coastal with cottage, 26 in', 12, 9, 26, { bands: 4, cottage: true }]]),
    build: lighthouse }),
  fam({ cat: 'hobby/models', title: 'Generic model truss railway bridge',
    desc: (v) => `Truss bridge model with two abutments${v.spans > 1 ? ' and a pier' : ''}, ${v.spans} through-truss span${v.spans > 1 ? 's' : ''} with top and bottom chords, ${v.bays} bays of verticals and diagonals per side, cross struts, a deck with sleepers and two rails.`,
    vs: rows([['single span, 12 in', 12, 3.6, 4.2, { spans: 1, bays: 6 }], ['single span, 18 in', 18, 3.6, 4.2, { spans: 1, bays: 9 }], ['single span, 24 in', 24, 3.6, 4.6, { spans: 1, bays: 12 }], ['two spans, 36 in', 36, 3.6, 4.6, { spans: 2, bays: 8 }]]),
    build: trussBridge }),
  fam({ cat: 'hobby/models', title: 'Generic model submarine on stand',
    desc: 'Display model with a tapered pressure hull on two stand cradles, a conning tower with a mast, bow planes, a rudder and stern planes and a propeller.',
    vs: rowsX([['10 in long', 1.6, 10, 3.4, {}], ['18 in long', 2.6, 18, 5.2, {}], ['30 in long', 4, 30, 7.6, {}]]),
    build: alongX(subModel) }),
  fam({ cat: 'hobby/models', title: 'Generic radio-control glider',
    desc: (v) => `Display model with a tapered fuselage with a canopy and nose cone, a ${v.span} in two-piece wing with ailerons, a tailplane and fin and a display stand with two cradles.`,
    vs: rows([['40 in span', 40, 26, 9, { span: 40 }], ['60 in span', 60, 36, 11, { span: 60 }], ['84 in span', 84, 46, 14, { span: 84 }], ['118 in span', 118, 62, 18, { span: 118 }]]),
    build: glider }),
  fam({ cat: 'hobby/models', title: 'Generic model multirotor drone',
    desc: (v) => `Multirotor model with a body with a battery pack and a flight controller, a gimbal camera ball, ${v.arms} arms with motors, bells and two-blade propellers and landing legs.`,
    vs: rows([['quad, 8 in frame', 11, 11, 4, { arms: 4 }], ['quad, 12 in frame', 16, 16, 5, { arms: 4 }], ['quad, 18 in frame', 24, 24, 7, { arms: 4 }], ['hex, 24 in frame', 32, 32, 8, { arms: 6 }]]),
    build: quadcopter }),
  fam({ cat: 'hobby/models', title: 'Generic radio-control off-road car',
    desc: (v) => `Model car with a chassis with a battery and receiver, four ${v.wr} in knobbly tyres with hubs, shock towers and arms, ${v.kind === 'buggy' ? 'a rear wing on two end plates' : 'a roll cage and a cab shell'}.`,
    vs: rowsX([['buggy, 1:10', 8.5, 17, 6, { kind: 'buggy', wr: 4 }], ['buggy, 1:8', 11.5, 21, 7.5, { kind: 'buggy', wr: 5 }], ['crawler, 1:10', 8.5, 20, 7, { kind: 'crawler', wr: 4.4 }], ['crawler, 1:6', 15, 32, 12, { kind: 'crawler', wr: 7 }]]),
    build: alongX(rcBuggy) }),
  fam({ cat: 'hobby/models', title: 'Generic airbrush spray booth',
    desc: (v) => `Tabletop booth with four feet, a floor, two sides, a back and a roof, a light bar and diffuser, a work turntable and ${v.fans} extraction fan${v.fans > 1 ? 's' : ''} with guard cages in the back wall.`,
    vs: rows([['compact, 14 in', 14, 12, 14, { fans: 1 }], ['standard, 20 in', 20, 14, 16, { fans: 1 }], ['large, 28 in, two fans', 28, 15, 18, { fans: 2 }]]),
    build: sprayBooth }),
  // ---------------------------------------------------------------- collecting
  fam({ cat: 'hobby/collecting', title: 'Generic corner display cabinet',
    desc: (v) => `Triangular corner cabinet with a plinth and top with a cornice, two solid side panels, a glazed front along the diagonal with corner posts, a centre bar and a lock, and ${v.shelves} glass shelves with turned figurines.`,
    vs: rows([['3 shelves, 24 in', 24, 24, 56, { shelves: 3 }], ['4 shelves, 28 in', 28, 28, 62, { shelves: 4 }], ['5 shelves, 30 in', 30, 30, 72, { shelves: 5 }], ['5 shelves, tall, 34 in', 34, 34, 80, { shelves: 5 }], ['2 shelves, low, 36 in', 36, 36, 38, { shelves: 2 }]]),
    build: cornerCabinet }),
  fam({ cat: 'hobby/collecting', title: 'Generic glass dome display',
    desc: (v) => `Display with a moulded base, a glass dome drawn as rings and meridian bars with a bead rim and a knob, and ${v.inside === 'figurine' ? 'a collector figurine on a disc' : v.inside === 'shells' ? 'a group of shells' : 'a cluster of crystal points'} inside.`,
    vs: rows([['round, 6 in, figurine', 7, 7, 10, { inside: 'figurine' }], ['round, 8 in, shells', 9, 9, 12, { inside: 'shells' }], ['round, 10 in, crystals', 11, 11, 14, { inside: 'crystals' }], ['round, 14 in, figurine', 15, 15, 19, { inside: 'figurine' }], ['oval, 14 x 9 in, shells', 15, 10, 13, { inside: 'shells' }], ['oval, 18 x 11 in, crystals', 19, 12, 15, { inside: 'crystals' }]]),
    build: cloche }),
  fam({ cat: 'hobby/collecting', title: 'Generic butterfly display frame',
    desc: (v) => `Display frame with four glass clips and a mounting board, two rear easel feet and ${v.cols * v.rows} pinned butterfly specimens with four wing panels, a body and antennae each.`,
    vs: rows([['single, 8 x 10 in', 8, 3, 13, { cols: 1, rows: 1 }], ['three, 12 x 16 in', 12, 3, 19, { cols: 3, rows: 1 }], ['six, 16 x 20 in', 16, 3, 23, { cols: 3, rows: 2 }], ['nine, 20 x 24 in', 20, 3, 27, { cols: 3, rows: 3 }]]),
    build: butterflyFrame }),
  fam({ cat: 'hobby/collecting', title: 'Generic geode slice stand',
    desc: (v) => `${v.dia} in polished slice of three layered bands with a crystal-lined centre, held on a wire stand with a foot plate and a rear prop.`,
    vs: rows([['3 in slice', 4, 4, 5, { dia: 3 }], ['5 in slice', 6, 5, 7.5, { dia: 5 }], ['7 in slice', 8, 6, 10, { dia: 7 }], ['10 in slice', 11, 7, 13.5, { dia: 10 }], ['14 in slice', 15, 9, 18, { dia: 14 }]]),
    build: geodeStand }),
  fam({ cat: 'hobby/collecting', title: 'Generic sneaker display box',
    desc: (v) => `Display box with a plinth, an acrylic cover drawn as twelve edge bars and a top plate and ${v.pairs} sneaker${v.pairs > 1 ? 's' : ''} (${v.high ? 'high-top' : 'low-top'}) each with a sole, an upper, a toe cap, a tongue and laces on a riser plate.`,
    vs: rows([['low-top, single', 14, 7, 9, { pairs: 1, high: false }], ['high-top, single', 14, 7, 12, { pairs: 1, high: true }], ['low-top, stacked pair', 14, 7, 16, { pairs: 2, high: false }], ['high-top, stacked pair', 14, 7, 22, { pairs: 2, high: true }]]),
    build: sneakerBox }),
  fam({ cat: 'hobby/collecting', title: 'Generic photo ledge shelf',
    desc: (v) => `Wall piece with a backboard, ${v.levels} ledge${v.levels > 1 ? 's' : ''} with a front lip and two brackets each, leaning picture frames with mats and a vase between them.`,
    vs: rows([['24 in, one ledge', 24, 4.5, 12, { levels: 1 }], ['36 in, one ledge', 36, 4.5, 14, { levels: 1 }], ['48 in, one ledge', 48, 4.5, 16, { levels: 1 }], ['36 in, two ledges', 36, 4.5, 28, { levels: 2 }], ['60 in, one ledge, large frames', 60, 4.5, 20, { levels: 1, big: true }]]),
    build: photoLedge }),
  fam({ cat: 'hobby/collecting', title: 'Generic ship in a bottle',
    desc: 'Clear bottle with a neck, shoulders and a lip, two cradle posts on a base and a hull with three masts and square sails sitting inside.',
    vs: rows([['10 in bottle', 10, 3.6, 5.2, {}], ['16 in bottle', 16, 5, 7.4, {}], ['24 in bottle', 24, 7, 10, {}]]),
    build: bottleShip }),
  fam({ cat: 'hobby/collecting', title: 'Generic terrestrial globe',
    desc: (v) => `${v.dia} in sphere with an equator band, a tilted polar axis with a cap, ${v.floor ? 'a horizon ring on a three-leg stand with feet and a shelf disc' : 'a half meridian arc and a turned pedestal on a round foot'}.`,
    vs: rows([['desk, 6 in', 7.5, 7.5, 10, { dia: 6, floor: false }], ['desk, 10 in', 12, 12, 15.5, { dia: 10, floor: false }], ['desk, 12 in', 14.5, 14.5, 18.5, { dia: 12, floor: false }], ['desk, 16 in', 19, 19, 24, { dia: 16, floor: false }], ['floor stand, 16 in', 26, 26, 40, { dia: 16, floor: true }], ['floor stand, 20 in', 32, 32, 44, { dia: 20, floor: true }]]),
    build: globe }),
  fam({ cat: 'hobby/collecting', title: 'Generic open-front dollhouse',
    desc: (v) => `Dollhouse with a base, a back wall and two side walls with window frames, ${v.storeys} storey${v.storeys > 1 ? 's' : ''} of floors with a partition wall each, a bed, a table with chairs and a stair set per storey, and a gabled roof with a chimney, open at the front.`,
    vs: rows([['single storey, 20 in wide', 20, 12, 16, { storeys: 1 }], ['two storeys, 24 in wide', 24, 14, 30, { storeys: 2 }], ['three storeys, 30 in wide', 30, 16, 44, { storeys: 3 }], ['two storeys, wide, 40 in', 40, 16, 32, { storeys: 2 }]]),
    build: dollhouse }),
  fam({ cat: 'hobby/collecting', title: 'Generic record player console',
    desc: (v) => `Console on four splayed legs with two speaker bays with grille cloth, an open centre bay of sleeved records with dividers and a top with a ${v.plat} in turntable with record and tone arm and a hinged dust cover.`,
    vs: rows([['30 in wide', 30, 14, 24, { plat: 12 }], ['42 in wide', 42, 16, 26, { plat: 12 }], ['54 in wide', 54, 17, 28, { plat: 13 }]]),
    build: recordConsole }),
  // ---------------------------------------------------------------- outdoor
  fam({ cat: 'hobby/outdoor', title: 'Generic spinning rod on stand',
    desc: (v) => `Three-leg floor stand with a post and a holder cup, a ${v.len} ft rod blank tapering from a cork grip with a reel seat, a spinning reel with a bail and spool, and ${v.guides} line guides.`,
    vs: rows([['6 ft ultralight', 18, 18, 84, { len: 6, guides: 6 }], ['7 ft medium', 18, 18, 96, { len: 7, guides: 7 }], ['8 ft surf', 20, 20, 108, { len: 8, guides: 8 }], ['9 ft heavy', 22, 22, 120, { len: 9, guides: 9 }]]),
    build: fishingRod }),
  fam({ cat: 'hobby/outdoor', title: 'Generic hiking backpack',
    desc: (v) => `Pack with a lofted main body, a top lid and a lid strap with buckle, ${v.frame ? 'a frame with two stays, ' : ''}a front pocket, two side pockets, two shoulder straps and compression straps.`,
    vs: rows([['daypack, 20 litre', 12, 8, 20, { frame: false }], ['weekend, 35 litre', 14, 10, 24, { frame: false }], ['trekking, 50 litre', 16, 11, 28, { frame: true }], ['expedition, 65 litre', 18, 12, 32, { frame: true }], ['expedition, 80 litre', 20, 13, 35, { frame: true }], ['mountaineering, 90 litre', 20, 14, 38, { frame: true }]]),
    build: backpack }),
  fam({ cat: 'hobby/outdoor', title: 'Generic camp fire pit',
    desc: (v) => `${v.kind === 'bowl' ? 'Steel bowl with a rolled rim, three splayed legs and rim vent holes' : `Ring wall of ${v.stones * 2} stacked stones`}${v.grate ? ', a cooking grate on three posts' : ''} and a pile of split logs.`,
    vs: rows([['steel bowl, 24 in', 24, 24, 15, { kind: 'bowl', grate: false }], ['steel bowl with grate, 30 in', 30, 30, 18, { kind: 'bowl', grate: true }], ['stone ring, 36 in', 36, 36, 12, { kind: 'ring', stones: 9, grate: false }], ['stone ring with grate, 42 in', 42, 42, 14, { kind: 'ring', stones: 11, grate: true }], ['stone ring, 54 in', 54, 54, 14, { kind: 'ring', stones: 14, grate: false }]]),
    build: firePit }),
  fam({ cat: 'hobby/outdoor', title: 'Generic stand-up paddle board',
    desc: 'Board with a pointed nose, a rounded tail, a traction pad, a bungee tie-down at the nose, a centre fin and a tail fin box, resting on two wall cradles.',
    vs: rowsX([['all-round, 10 ft', 31, 120, 14, {}], ['touring, 12 ft', 30, 144, 14, {}], ['race, 14 ft', 25, 168, 14, {}], ['surf, 9 ft', 30, 108, 14, {}]]),
    build: alongX(paddleBoard) }),
  fam({ cat: 'hobby/outdoor', title: 'Generic insect hotel',
    desc: (v) => `Four-legged frame with ${v.tiers} stacked compartments in a timber frame with a back panel, filled in turn with drilled tubes, a bundle of cane lengths and rounded wood chunks, under a sloped roof.`,
    vs: rows([['two compartments, 14 in', 14, 6, 22, { tiers: 2 }], ['three compartments, 20 in', 20, 7, 30, { tiers: 3 }], ['four compartments, 24 in', 24, 8, 38, { tiers: 4 }], ['six compartments, 30 in', 30, 9, 52, { tiers: 6 }]]),
    build: insectHotel }),
  fam({ cat: 'hobby/outdoor', title: 'Generic bat roost box',
    desc: (v) => `Box with a back board with mounting ears, a floor, two sides, a front plate with a landing gap below it, ${v.chambers} roost chamber${v.chambers > 1 ? 's' : ''} divided by thin baffles and a sloped roof overhang.`,
    vs: rows([['single chamber, 12 in', 12, 7, 18, { chambers: 1 }], ['two chambers, 16 in', 16, 8, 24, { chambers: 2 }], ['four chambers, 24 in', 24, 9, 30, { chambers: 4 }]]),
    build: batBox }),
  fam({ cat: 'hobby/outdoor', title: 'Generic spotting scope on tripod',
    desc: (v) => `Three-leg tripod with braces and feet, a pan head with a lever and a ${v.ap} in aperture scope with a dew shield, a focus ring and an eyepiece.`,
    vs: rows([['2.4 in aperture', 36, 36, 56, { ap: 2.4, len: 12 }], ['3.2 in aperture', 38, 38, 60, { ap: 3.2, len: 14 }], ['3.9 in aperture', 40, 40, 62, { ap: 3.9, len: 16 }], ['4.5 in aperture, long', 42, 42, 64, { ap: 4.5, len: 18 }]]),
    build: spottingScope }),
  fam({ cat: 'hobby/outdoor', title: 'Generic archery target stand',
    desc: (v) => `Foam butt ${v.dia} in across with five scoring rings, a binding rim and arrow holes, held by two angled posts on weighted feet with a cross brace.`,
    vs: rows([['24 in butt', 30, 8, 54, { dia: 24 }], ['30 in butt', 36, 10, 60, { dia: 30 }], ['36 in butt', 42, 12, 66, { dia: 36 }], ['48 in butt', 54, 14, 78, { dia: 48 }]]),
    build: archeryTarget }),
  fam({ cat: 'hobby/outdoor', title: 'Generic camping lantern',
    desc: (v) => `Lantern with a base with a ${v.kind === 'led' ? 'battery housing, a frosted globe and a ring of uprights' : 'fuel tank, a glass chimney on four posts, a mantle and a vent cap'}, a vented crown, a carry bail and a control knob.`,
    vs: rows([['LED, 6 in', 4.5, 4.5, 6.5, { kind: 'led' }], ['LED, 9 in', 6, 6, 9.5, { kind: 'led' }], ['fuel, 11 in', 7, 7, 11.5, { kind: 'fuel' }], ['fuel, 14 in', 8, 8, 14, { kind: 'fuel' }]]),
    build: campLantern }),
  fam({ cat: 'hobby/outdoor', title: 'Generic garden potting bench',
    desc: (v) => `Bench with four posts with front and back rails, a lower shelf with a soil bin, a slatted work top with a sink basin and a tap, ${v.hutch ? 'a tall back hutch with a shelf and hanging hooks' : 'a low back splash'} and pots with plants on top.`,
    vs: rows([['low back, 36 in', 36, 18, 36, { hutch: false }], ['low back, 48 in', 48, 20, 36, { hutch: false }], ['with hutch, 48 in', 48, 20, 66, { hutch: true }], ['with hutch, 60 in', 60, 22, 70, { hutch: true }]]),
    build: pottingBench }),
  fam({ cat: 'hobby/outdoor', title: 'Generic equatorial reflector telescope',
    desc: (v) => `Three-leg tripod with spreader and feet, an equatorial head with a polar axis, a declination axis with a counterweight shaft and weight, and a ${v.ap} in aperture reflector tube with a dew cap and a focuser.`,
    vs: rows([['4.5 in aperture', 36, 36, 56, { ap: 4.5, len: 18 }], ['6 in aperture', 40, 40, 60, { ap: 6, len: 28 }], ['8 in aperture', 44, 44, 64, { ap: 8, len: 40 }], ['10 in aperture', 50, 50, 68, { ap: 10, len: 48 }]]),
    build: equatorial }),
];
export default FAMS;
