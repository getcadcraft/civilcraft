/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, toys: more building toys, toy vehicles, playsets, figures and animals, games and ride-ons. Original geometry; generic by type and size class. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------ helpers
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a solid of revolution about a vertical axis at (cx, cy): prof is [[radius, height above z0], ...] bottom to top */
function lathe(a, cx, cy, z0, prof, seg = 16, cap = true) {
  const P = (r, z, j) => { const t = (2 * PI * j) / seg; return [cx + r * m.cos(t), cy + r * m.sin(t), z0 + z]; };
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
    const [r0, h0] = prof[i], [r1, h1] = prof[i + 1];
    a.t.push([P(r0, h0, j), P(r0, h0, j + 1), P(r1, h1, j + 1)], [P(r0, h0, j), P(r1, h1, j + 1), P(r1, h1, j)]);
  }
  if (cap) {
    const [rb, hb] = prof[0], [rt, ht] = prof[prof.length - 1];
    for (let j = 0; j < seg; j++) { if (rb > 0.01) a.t.push([[cx, cy, z0 + hb], P(rb, hb, j + 1), P(rb, hb, j)]); if (rt > 0.01) a.t.push([[cx, cy, z0 + ht], P(rt, ht, j), P(rt, ht, j + 1)]); }
  }
  return a;
}
/** a flat horizontal ring (tube loop) */
function ring(a, cx, cy, z, R, r, n = 18, seg = 6) { const pts = []; for (let i = 0; i <= n; i++) { const t = (2 * PI * i) / n; pts.push([cx + R * m.cos(t), cy + R * m.sin(t), z]); } a.tube(pts, pts.map(() => r), seg); }
/** a ring standing in the X-Z plane (faces -Y) */
function xzring(a, x, y, z, R, r, n = 14, seg = 5) { const pts = []; for (let i = 0; i <= n; i++) { const t = (2 * PI * i) / n; pts.push([x + R * m.cos(t), y, z + R * m.sin(t)]); } a.tube(pts, pts.map(() => r), seg); }
function sph(a, x, y, z, r, nu = 12, nv = 7) { a.ell(x, y, z, r, r, r, nu, nv); }
/** a toy wheel: tyre, rim and hub on a lateral axle */
function tw(a, x, y, R, w, z = null) { const zc = z ?? a.Z0 + R; a.xcyl(x - w / 2, x + w / 2, y, zc, R, 14); a.xcyl(x - w / 2 - 1.5, x + w / 2 + 1.5, y, zc, R * 0.55, 10); a.xcyl(x - w / 2 - 3, x + w / 2 + 3, y, zc, R * 0.15, 6); a.rect(x - w / 2, y - R, x + w / 2, y + R, 'EQUIP-DETAIL'); }
/** a thin sloped pane over the segment A->B (y,z) offset outward by off, across x0..x1 */
function pane(a, A, B, off, x0, x1, th = 2) { const dy = B[0] - A[0], dz = B[1] - A[1], L = m.hypot(dy, dz) || 1; let ny = -dz / L, nz = dy / L; if (ny > 0) { ny = -ny; nz = -nz; } prismX(a, [[A[0] + ny * off, A[1] + nz * off], [B[0] + ny * off, B[1] + nz * off], [B[0] + ny * (off + th), B[1] + nz * (off + th)], [A[0] + ny * (off + th), A[1] + nz * (off + th)]], x0, x1); }
/** a rotated rectangle (plan polygon) centred at (x, y), length l along heading th, width w */
function rrect(x, y, th, l, w) { const c = m.cos(th), s = m.sin(th), P = (u, v) => [x + u * c - v * s, y + u * s + v * c]; return [P(-l / 2, -w / 2), P(l / 2, -w / 2), P(l / 2, w / 2), P(-l / 2, w / 2)]; }
/** a closed slab from a planar 3- or 4-point face, pushed th along its normal */
function slab(a, P, th) {
  const u = P[1].map((v, i) => v - P[0][i]), w = P[2].map((v, i) => v - P[0][i]);
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const L = m.hypot(...n) || 1; n = n.map((c) => c / L);
  const Q = P.map((p) => p.map((c, i) => c + n[i] * th)), k = P.length;
  for (let i = 1; i < k - 1; i++) a.t.push([P[0], P[i + 1], P[i]], [Q[0], Q[i], Q[i + 1]]);
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; a.t.push([P[i], P[j], Q[j]], [P[i], Q[j], Q[i]]); }
  return a;
}
/** a bar between two points */
const bar = (a, p, q, r, seg = 6) => a.tube([p, q], [r, r], seg);
/** drawn() shared cab and chassis for the heavy toy trucks */
function drawn(a, o) {
  const { YF, YB, Z0, cx, W, D, H } = a, y = (f) => YF + f * D, wr = H * o.wr, ch = Z0 + wr * 1.2, cw = W * 0.44, ct = Z0 + H * o.cabH;
  a.outline('EQUIP-HIDDEN'); a.box(cx - W * 0.34, YF + 4, ch, cx + W * 0.34, YB - 4, ch + H * 0.07);
  prismX(a, [[y(0), ch], [y(o.cabL), ch], [y(o.cabL), ct], [y(0.07), ct], [y(0), Z0 + H * o.cabH * 0.62]], cx - cw, cx + cw);
  pane(a, [y(0), Z0 + H * o.cabH * 0.62], [y(0.07), ct], 0.5, cx - cw * 0.8, cx + cw * 0.8, 2);
  for (const s of [-1, 1]) { a.box(cx + s * cw * 0.7 - 6, YF, Z0 + H * o.cabH * 0.3, cx + s * cw * 0.7 + 6, YF + 3, Z0 + H * o.cabH * 0.4); a.box(cx + s * cw - (s > 0 ? 0 : 1.2), y(0.09), Z0 + H * o.cabH * 0.5, cx + s * cw + (s > 0 ? 1.2 : 0), y(o.cabL - 0.03), ct - H * 0.04); }
  a.box(cx - cw - 2, YF, ch, cx + cw + 2, YF + 3, Z0 + H * o.cabH * 0.28);
  for (const f of o.ax) for (const s of [-1, 1]) tw(a, cx + s * (W / 2 - W * 0.07), y(f), wr, W * 0.14);
  for (const f of o.ax) a.xcyl(cx - W * 0.36, cx + W * 0.36, y(f), Z0 + wr, 3, 8);
  return { y, wr, ch, ct, cw };
}

// ------------------------------------------------------------------------------------------ blocks and building toys
/** the panel faces of a magnetic-tile model, as lists of 3 or 4 [x,y,z] points */
function tileModel(kind, W, D, H, X0, YF, Z0) {
  const P = (u, w, h) => [X0 + u * W, YF + w * D, Z0 + h * H], F = [];
  const cube = (h0, h1, open) => { const A = [P(0, 0, h0), P(1, 0, h0), P(1, 1, h0), P(0, 1, h0)], B = [P(0, 0, h1), P(1, 0, h1), P(1, 1, h1), P(0, 1, h1)];
    F.push([A[0], A[1], B[1], B[0]], [A[1], A[2], B[2], B[1]], [A[2], A[3], B[3], B[2]], [A[3], A[0], B[0], B[3]]); if (!open) F.push([A[3], A[2], A[1], A[0]]); return B; };
  if (kind === 'cube') { cube(0, 1); F.push([P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)]); }
  else if (kind === 'house') { const k = 2 / 3; cube(0, k); const r = [P(0, 0, k), P(1, 0, k), P(1, 1, k), P(0, 1, k)];
    F.push([P(0, 0, k), P(1, 0, k), P(0.5, 0, 1)], [P(1, 1, k), P(0, 1, k), P(0.5, 1, 1)], [P(0, 1, k), P(0, 0, k), P(0.5, 0, 1), P(0.5, 1, 1)], [P(1, 0, k), P(1, 1, k), P(0.5, 1, 1), P(0.5, 0, 1)]); F.push(r.slice().reverse()); }
  else if (kind === 'pyramid') { const T = P(0.5, 0.5, 1), B = [P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)]; for (let i = 0; i < 4; i++) F.push([B[i], B[(i + 1) % 4], T]); F.push(B.slice().reverse()); }
  else if (kind === 'tower') { for (let i = 0; i < 3; i++) { cube(i / 3, (i + 1) / 3, true); } F.push([P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(0, 1, 0), P(1, 1, 0), P(1, 0, 0), P(0, 0, 0)]); }
  else if (kind === 'tent') { F.push([P(0, 0, 0), P(0.5, 0, 1), P(0.5, 1, 1), P(0, 1, 0)], [P(0.5, 0, 1), P(1, 0, 0), P(1, 1, 0), P(0.5, 1, 1)], [P(0, 0, 0), P(1, 0, 0), P(0.5, 0, 1)], [P(1, 1, 0), P(0, 1, 0), P(0.5, 1, 1)]); }
  else if (kind === 'ramp') { F.push([P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 0.05)], [P(0, 1, 0), P(0, 1, 0.05), P(1, 1, 1), P(1, 1, 0)], [P(0, 0, 0.05), P(1, 0, 1), P(1, 1, 1), P(0, 1, 0.05)], [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)], [P(0, 1, 0), P(1, 1, 0), P(1, 0, 0), P(0, 0, 0)]); }
  return F;
}
const blocks = [
  fam({ cat: 'toys/blocks', title: 'Generic wooden shape stacker',
    desc: (v) => `Stacking toy: a round base disc with a centre peg and ${v.n} wooden pieces threaded on it (cylinder, cube, arch, triangular prism and hexagon in turn), each smaller than the one below, with a rounded knob on the peg.`,
    vs: [['4 pieces, 6 in', 6, 6, 6.5, 0, { n: 4 }], ['5 pieces, 8 in', 8, 8, 8, 0, { n: 5 }], ['6 pieces, 9 in', 9, 9, 10, 0, { n: 6 }], ['8 pieces, 11 in', 11, 11, 12.5, 0, { n: 8 }], ['10 pieces, 14 in', 14, 14, 16, 0, { n: 10 }]],
    build: (a, v) => {
      const { cx, cy, Z0, H, W } = a, bt = H * 0.05, pegR = W * 0.035, top = Z0 + H - pegR * 1.6;
      a.cyl(cx, cy, Z0, Z0 + bt, W / 2, 40); a.circ(cx, cy, W / 2); a.cyl(cx, cy, Z0 + bt, top, pegR, 10); sph(a, cx, cy, top, pegR * 1.6, 10, 6);
      const ph = (H - bt - pegR * 3.4) / v.n; let z = Z0 + bt;
      for (let i = 0; i < v.n; i++) {
        const r = W * 0.44 * (1 - 0.55 * i / v.n), k = i % 5;
        if (k === 0) a.cyl(cx, cy, z, z + ph, r, 18);
        else if (k === 1) a.box(cx - r, cy - r, z, cx + r, cy + r, z + ph);
        else if (k === 2) { const poly = [[cx - r, z], [cx + r, z]]; for (let j = 0; j <= 8; j++) { const t = (PI * j) / 8; poly.push([cx + r * m.cos(t), z + ph * 0.4 + ph * 0.6 * m.sin(t)]); } poly.splice(2, 1); prismY(a, poly, cy - r, cy + r); }
        else if (k === 3) prismY(a, [[cx - r, z], [cx + r, z], [cx, z + ph]], cy - r * 0.9, cy + r * 0.9);
        else a.prism(Array.from({ length: 6 }, (_, j) => [cx + r * m.cos(PI / 3 * j), cy + r * m.sin(PI / 3 * j)]), z, z + ph);
        sph(a, cx + r * 0.62, cy, z + ph, ph * 0.2, 10, 6); sph(a, cx - r * 0.62, cy, z + ph, ph * 0.2, 10, 6); a.circ(cx, cy, r, 'EQUIP-DETAIL'); z += ph;
      }
      a.log('Added the base disc, the peg with its knob and the graded pieces (plan and 3D).');
    } }),
  fam({ cat: 'toys/blocks', title: 'Generic wooden rainbow arch stacker',
    desc: (v) => `Stacking toy of ${v.n} nested half-ring arches of graded size, each a row of wedge segments, standing side by side in the same plane.`,
    vs: [['5 arches, 6 in', 6, 1.2, 3, 0, { n: 5 }], ['7 arches, 9 in', 9, 1.6, 4.5, 0, { n: 7 }], ['9 arches, 11 in', 11, 2, 5.5, 0, { n: 9 }], ['12 arches, 14 in', 14, 2.4, 7, 0, { n: 12 }], ['12 arches, 20 in', 20, 3.2, 10, 0, { n: 12 }]],
    build: (a, v) => {
      const { cx, Z0, YF, YB, W } = a, R0 = W / 2, t = R0 / (v.n + 1.1) * 0.92, seg = 14; a.outline('EQUIP-HIDDEN');
      for (let i = 0; i < v.n; i++) {
        const Ro = R0 - i * t * 1.06, Ri = Ro - t * 0.98, y0 = YF + 1, y1 = YB - 1;
        for (let j = 0; j < seg; j++) { const a0 = PI - (PI * j) / seg, a1 = PI - (PI * (j + 1)) / seg; prismY(a, [[cx + Ro * m.cos(a0), Z0 + Ro * m.sin(a0)], [cx + Ro * m.cos(a1), Z0 + Ro * m.sin(a1)], [cx + Ri * m.cos(a1), Z0 + Ri * m.sin(a1)], [cx + Ri * m.cos(a0), Z0 + Ri * m.sin(a0)]], y0, y1); }
        a.rect(cx - Ro, YF, cx - Ri, YB, 'EQUIP-DETAIL'); a.rect(cx + Ri, YF, cx + Ro, YB, 'EQUIP-DETAIL');
      }
      a.log('Added the nested wedge-segment arches (plan and 3D).');
    } }),
  fam({ cat: 'toys/blocks', title: 'Generic gear board toy',
    desc: (v) => `Gear board: a flat base with ${v.cols * v.rows} spur gears (twelve teeth each) on upright pegs in a ${v.cols} by ${v.rows} grid, each gear with a hub and four spoke windows' worth of rim, and a crank knob on the first gear.`,
    vs: [['3 gears, 9 x 5 in', 9, 5, 2.2, 0, { cols: 3, rows: 1 }], ['4 gears, 8 x 8 in', 8, 8, 2.2, 0, { cols: 2, rows: 2 }], ['6 gears, 12 x 8 in', 12, 8, 2.2, 0, { cols: 3, rows: 2 }], ['8 gears, 16 x 8 in', 16, 8, 2.2, 0, { cols: 4, rows: 2 }], ['9 gears, 12 x 12 in', 12, 12, 2.2, 0, { cols: 3, rows: 3 }]],
    build: (a, v) => {
      const { X0, YF, Z0, W, D, H } = a, bt = H * 0.22, sx = W / v.cols, sy = D / v.rows, s = m.min(sx, sy), r = s * 0.4, gz = Z0 + bt + 2, gt = H * 0.22;
      a.box(a.X0, a.YF, Z0, a.X1, a.YB, Z0 + bt); a.outline();
      for (let i = 0; i < v.cols; i++) for (let j = 0; j < v.rows; j++) {
        const x = X0 + sx * (i + 0.5), y = YF + sy * (j + 0.5), rr = r * (((i + j) & 1) ? 0.9 : 1);
        a.cyl(x, y, Z0 + bt, gz + gt + H * 0.3, rr * 0.13, 8); a.cyl(x, y, gz, gz + gt, rr, 20); a.cyl(x, y, gz + gt, gz + gt + 1.2, rr * 0.36, 12);
        for (let k = 0; k < 12; k++) { const th = (2 * PI * k) / 12 + ((i + j) & 1 ? PI / 12 : 0); a.prism(rrect(x + (rr + rr * 0.07) * m.cos(th), y + (rr + rr * 0.07) * m.sin(th), th, rr * 0.2, rr * 0.2), gz, gz + gt); }
        a.circ(x, y, rr); a.circ(x, y, rr * 0.36, 'EQUIP-DETAIL');
        if (i === 0 && j === 0) { a.cyl(x + rr * 0.62, y, gz + gt, gz + gt + H * 0.34, rr * 0.1, 8); sph(a, x + rr * 0.62, y, gz + gt + H * 0.36, rr * 0.2, 8, 5); }
      }
      a.log('Added the base, the pegs, the toothed gears with hubs and the crank knob (plan and 3D).');
    } }),
  fam({ cat: 'toys/blocks', title: 'Generic toy block wagon',
    desc: (v) => `Pull wagon carrying ${v.nx * v.ny * v.ly} plain wooden cubes in ${v.ly} layer${v.ly > 1 ? 's' : ''}: a flat bed with four side boards, a looped pull handle on a hinged stem, two axles with four wheels and a front fender board.`,
    vs: [['6 cubes, 8 in', 4, 8, 3.8, 0, { nx: 2, ny: 3, ly: 1 }], ['12 cubes, 10 in', 5.2, 10, 5, 0, { nx: 2, ny: 3, ly: 2 }], ['18 cubes, 12 in', 6.4, 12, 5.6, 0, { nx: 3, ny: 3, ly: 2 }], ['24 cubes, 14 in', 7.6, 14, 6.6, 0, { nx: 3, ny: 4, ly: 2 }], ['36 cubes, 18 in', 9.6, 18, 7.6, 0, { nx: 4, ny: 3, ly: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, R = H * 0.14, bz = Z0 + R * 1.5, bw = W * 0.5, y0 = YF + D * 0.32, rim = H * 0.16, bt = 4;
      a.box(cx - bw, y0, bz, cx + bw, YB, bz + bt); a.rect(cx - bw, y0, cx + bw, YB);
      for (const s of [-1, 1]) a.box(cx + s * bw - (s > 0 ? bt : 0), y0, bz + bt, cx + s * bw + (s > 0 ? 0 : bt), YB, bz + bt + rim);
      a.box(cx - bw, y0, bz + bt, cx + bw, y0 + bt, bz + bt + rim); a.box(cx - bw, YB - bt, bz + bt, cx + bw, YB, bz + bt + rim);
      for (const f of [0.22, 0.8]) { const yy = y0 + (YB - y0) * f; a.xcyl(cx - bw - 1, cx + bw + 1, yy, Z0 + R, 2.4, 8); for (const s of [-1, 1]) tw(a, cx + s * (bw + 4), yy, R, 5); }
      const cs = m.min((2 * bw - 2 * bt) / v.nx, (YB - y0 - 2 * bt) / v.ny) * 0.96, ox = cx - cs * v.nx / 2, oy = y0 + ((YB - y0) - cs * v.ny) / 2;
      for (let l = 0; l < v.ly; l++) for (let i = 0; i < v.nx; i++) for (let j = 0; j < v.ny; j++) a.box(ox + i * cs + 0.4, oy + j * cs + 0.4, bz + bt + l * cs, ox + (i + 1) * cs - 0.4, oy + (j + 1) * cs - 0.4, bz + bt + (l + 1) * cs - 0.4);
      const hx = cx, hy = YF + 4; a.tube([[hx, y0, bz + 2], [hx, y0 - D * 0.1, bz + H * 0.12], [hx, YF + D * 0.1, Z1 - H * 0.08]], [2.2, 2.2, 2.2], 6); ring(a, hx, YF + D * 0.05, Z1 - H * 0.08, D * 0.05, 1.6, 12, 5);
      a.line(cx - bw, y0 + (YB - y0) * 0.22, cx + bw, y0 + (YB - y0) * 0.22, 'EQUIP-DETAIL'); a.line(cx - bw, y0 + (YB - y0) * 0.8, cx + bw, y0 + (YB - y0) * 0.8, 'EQUIP-DETAIL');
      a.log('Added the bed with side boards, the cubes, the pull handle, axles and wheels (plan and 3D).');
    } }),
  fam({ cat: 'toys/blocks', title: 'Generic magnetic tile model',
    desc: (v) => `Magnetic tile construction, ${v.kind}: ${v.n} thin slab panels (squares and triangles) with a raised centre plate each, joined along their edges.`,
    vs: [['cube, 6 in', 6, 6, 6, 0, { kind: 'cube', n: 6 }], ['house with roof, 6 in', 6, 6, 9, 0, { kind: 'house', n: 9 }], ['square pyramid, 6 in', 6, 6, 5, 0, { kind: 'pyramid', n: 5 }], ['tower of three, 4 in', 4, 4, 12, 0, { kind: 'tower', n: 14 }], ['tent, 8 in', 8, 6, 5, 0, { kind: 'tent', n: 4 }], ['ramp, 8 in', 8, 5, 4, 0, { kind: 'ramp', n: 5 }]],
    build: (a, v) => {
      const { X0, YF, Z0, W, D, H } = a, F = tileModel(v.kind, W, D, H, X0, YF, Z0), th = m.max(1.6, W * 0.012);
      a.outline('EQUIP-HIDDEN');
      for (const f of F) {
        slab(a, f, th);
        const c = f[0].map((_, i) => f.reduce((s, p) => s + p[i], 0) / f.length), inner = f.map((p) => p.map((q, i) => c[i] + (q - c[i]) * 0.62));
        slab(a, inner, th * 1.8);
      }
      for (const f of F) { const k = f.length, c = f[0].map((_, i) => f.reduce((s, p) => s + p[i], 0) / k); for (let i = 0; i < k; i++) { a.tube([f[i], f[(i + 1) % k]], [th * 0.6, th * 0.6], 5); const p = f[i]; sph(a, p[0] + (c[0] - p[0]) * 0.1, p[1] + (c[1] - p[1]) * 0.1, p[2] + (c[2] - p[2]) * 0.1, th * 0.9, 6, 4); } }
      for (const f of F.slice(0, 5)) a.poly(f.map((p) => [p[0], p[1]]), 'EQUIP-DETAIL');
      a.log('Added the slab panels with raised centre plates, joined into the ' + v.kind + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/blocks', title: 'Generic toy log hut building set',
    desc: (v) => `Notch-free log building set assembled into a hut: ${v.layers} courses of round logs, front and back courses alternating with side courses, a door gap in the front wall, two sloped roof boards and a ridge log${v.chimney ? ', plus a stack chimney of small blocks' : ''}.`,
    vs: [['6 courses, 8 in', 8, 6, 5.2, 0, { layers: 6 }], ['8 courses, 10 in', 10, 8, 6.2, 0, { layers: 8 }], ['10 courses, 12 in', 12, 9, 7.4, 0, { layers: 10 }], ['12 courses with chimney, 14 in', 14, 10, 9.2, 0, { layers: 12, chimney: true }], ['14 courses with chimney, 18 in', 18, 12, 11.6, 0, { layers: 14, chimney: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, wallH = H * 0.7, r = wallH / (2 * v.layers) / 0.9, step = r * 1.8, dw = W * 0.18, dl = m.ceil(v.layers * 0.55);
      a.outline('EQUIP-HIDDEN');
      for (let k = 0; k < v.layers; k++) {
        const z = Z0 + r + k * step;
        if (k % 2 === 0) for (const y of [YF + r, YB - r]) {
          if (y < cy && k < dl) { a.xcyl(X0, cx - dw / 2, y, z, r, 8); a.xcyl(cx + dw / 2, X1, y, z, r, 8); } else a.xcyl(X0, X1, y, z, r, 8);
        } else for (const x of [X0 + r, X1 - r]) a.ycyl(YF, YB, x, z, r, 8);
      }
      const zt = Z0 + r + v.layers * step, rh = Z1 - zt;
      prismX(a, [[YF - 0, zt], [cy, zt + rh * 0.92], [cy, zt + rh * 0.92 - 2], [YF + 2, zt - 2]], X0, X1);
      a.box(X0, YF, zt - 1, X1, YF + 2, zt + 1); a.box(X0, YB - 2, zt - 1, X1, YB, zt + 1);
      prismX(a, [[YB, zt], [cy, zt + rh * 0.92], [cy, zt + rh * 0.92 - 2], [YB - 2, zt - 2]], X0, X1); a.xcyl(X0, X1, cy, zt + rh * 0.95, r * 0.7, 8);
      if (v.chimney) for (let k = 0; k < 4; k++) a.box(X1 - W * 0.22, cy + D * 0.08, zt + k * rh * 0.22, X1 - W * 0.08, cy + D * 0.22, zt + (k + 1) * rh * 0.22 - 1);
      a.rect(X0, YF, X1, YB); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL');
      a.log('Added the courses of logs with the door gap, the roof boards and ridge log (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ toy vehicles
/** a pointed hull plan polygon (bow toward -Y) scaled by s about the centreline, running from y(0.02) to y(0.98) */
const hullPoly = (cx, YF, D, w, s) => { const y = (f) => YF + f * D; return [[cx, y(0.02)], [cx + w * 0.55 * s, y(0.2)], [cx + w * s, y(0.55)], [cx + w * 0.8 * s, y(0.97)], [cx - w * 0.8 * s, y(0.97)], [cx - w * s, y(0.55)], [cx - w * 0.55 * s, y(0.2)]]; };
const vehicles = [
  fam({ cat: 'toys/vehicles', title: 'Generic toy tow truck',
    desc: (v) => ({ wrecker: 'Toy wrecker: a cab with sloped glass, a chassis with a service body behind it, a raised boom over the bed with a cable and hook block, two rear stabilizer legs and six wheels.', flat: 'Toy recovery truck: a cab with sloped glass, a flat bed tilted down at the rear with side rails and a front winch drum, a small car shape riding on the bed, and wheels.' })[v.kind],
    vs: [['wrecker, 8 in', 3.4, 8, 4.4, 0, { kind: 'wrecker', ax: [0.14, 0.72, 0.88] }], ['wrecker, 12 in', 4.8, 12, 6.2, 0, { kind: 'wrecker', ax: [0.14, 0.72, 0.88] }], ['wrecker, 18 in', 7, 18, 9, 0, { kind: 'wrecker', ax: [0.14, 0.72, 0.88] }], ['flatbed recovery, 10 in', 4, 10, 4.2, 0, { kind: 'flat', ax: [0.14, 0.82] }], ['flatbed recovery, 14 in', 5.4, 14, 5.6, 0, { kind: 'flat', ax: [0.14, 0.82] }]],
    build: (a, v) => {
      const { YF, YB, Z0, Z1, cx, W, D, H } = a, B = drawn(a, { wr: 0.13, cabH: 0.5, cabL: 0.3, ax: v.ax }), y = B.y, bz = B.ch + H * 0.07;
      if (v.kind === 'wrecker') {
        a.box(cx - W * 0.3, y(0.34), bz, cx + W * 0.3, y(0.99), bz + H * 0.12); a.box(cx - W * 0.31, y(0.34), bz + H * 0.12, cx + W * 0.31, y(0.5), bz + H * 0.19);
        const p0 = [cx, y(0.5), bz + H * 0.16], p1 = [cx, y(0.82), Z1 - H * 0.12];
        a.tube([p0, p1], [W * 0.06, W * 0.045], 8); a.tube([[cx, y(0.76), bz + H * 0.12], [cx, y(0.82), Z1 - H * 0.2]], [W * 0.02, W * 0.02], 6); a.tube([[cx, y(0.84), Z1 - H * 0.13], [cx, y(0.88), bz + H * 0.3]], [0.9, 0.9], 5);
        a.box(cx - W * 0.04, y(0.875) - 3, bz + H * 0.22, cx + W * 0.04, y(0.875) + 3, bz + H * 0.3); a.tube([[cx, y(0.88), bz + H * 0.22], [cx + 3, y(0.88), bz + H * 0.17], [cx, y(0.88), bz + H * 0.16]], [1.1, 1.1, 1.1], 5);
        for (const s of [-1, 1]) { a.box(cx + s * W * 0.3 - 1.5, y(0.95), bz - H * 0.02, cx + s * W * 0.3 + 1.5, YB - 1, bz + H * 0.1); a.box(cx + s * W * 0.3 - 5, y(0.97), Z0 + 1, cx + s * W * 0.3 + 5, YB - 1, Z0 + 3); }
        a.circ(cx, y(0.82), 3, 'EQUIP-DETAIL');
      } else {
        const z1 = bz + H * 0.1, z2 = bz + H * 0.02;
        prismX(a, [[y(0.34), z1], [y(1), z2], [y(1), z2 + 4], [y(0.34), z1 + 4]], cx - W * 0.32, cx + W * 0.32);
        for (const s of [-1, 1]) prismX(a, [[y(0.34), z1 + 4], [y(1), z2 + 4], [y(1), z2 + 4 + H * 0.05], [y(0.34), z1 + 4 + H * 0.05]], cx + s * W * 0.32 - (s > 0 ? 2.5 : 0), cx + s * W * 0.32 + (s > 0 ? 0 : 2.5));
        a.ycyl(y(0.36), y(0.42), cx, z1 + 4 + H * 0.06, W * 0.06, 10); a.box(cx - W * 0.33, y(0.34), bz, cx + W * 0.33, y(0.4), z1);
        const cz = z1 + 4 + H * 0.04, cl = (y(0.95) - y(0.5)) * 0.5; a.box(cx - W * 0.2, y(0.5), cz, cx + W * 0.2, y(0.5) + cl * 2, cz + H * 0.1); a.box(cx - W * 0.17, y(0.58), cz + H * 0.1, cx + W * 0.17, y(0.58) + cl, cz + H * 0.2);
        for (const s of [-1, 1]) for (const f of [0.55, 0.9]) tw(a, cx + s * W * 0.2, y(f), H * 0.06, 3, cz + H * 0.02 - H * 0.06 + H * 0.06);
        a.rect(cx - W * 0.32, y(0.34), cx + W * 0.32, YB, 'EQUIP-DETAIL');
      }
      a.log('Added the cab, chassis and wheels, with the ' + (v.kind === 'wrecker' ? 'service body, boom, cable, hook and stabilizer legs' : 'tilted flat bed, rails, winch and the small car') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy refuse truck',
    desc: (v) => v.kind === 'rear' ? 'Toy refuse truck: a cab with sloped glass, a rounded compactor body, a low rear hopper with a tailgate, two lift arms at the back, a side step and wheels.' : 'Toy side-loading refuse truck: a cab with sloped glass, a rounded body, a side arm that holds a wheeled bin at the kerb side, a top hatch and wheels.',
    vs: [['rear loader, 8 in', 3.4, 8, 4.2, 0, { kind: 'rear', ax: [0.14, 0.8] }], ['rear loader, 12 in', 4.8, 12, 5.8, 0, { kind: 'rear', ax: [0.14, 0.72, 0.88] }], ['rear loader, 16 in', 6.4, 16, 7.6, 0, { kind: 'rear', ax: [0.14, 0.72, 0.88] }], ['side loader, 12 in', 5.8, 12, 5.8, 0, { kind: 'side', ax: [0.14, 0.72, 0.88] }], ['side loader, 16 in', 7.6, 16, 7.6, 0, { kind: 'side', ax: [0.14, 0.72, 0.88] }]],
    build: (a, v) => {
      const { YF, YB, Z0, Z1, cx, W, D, H } = a, side = v.kind === 'side', B = drawn(a, { wr: 0.12, cabH: 0.5, cabL: 0.28, ax: v.ax }), y = B.y, bz = B.ch + H * 0.07, bw = side ? W * 0.25 : W * 0.34, bx = side ? cx - W * 0.08 : cx;
      prismX(a, [[y(0.33), bz], [y(0.98), bz], [y(0.98), Z1 - H * 0.08], [y(0.75), Z1], [y(0.4), Z1 - H * 0.04], [y(0.33), Z1 - H * 0.14]], bx - bw, bx + bw);
      a.box(bx - bw * 0.8, y(0.33) - 2, bz + H * 0.12, bx + bw * 0.8, y(0.33), Z1 - H * 0.2); a.rect(bx - bw, y(0.33), bx + bw, YB, 'EQUIP-DETAIL');
      for (const f of [0.5, 0.65, 0.8]) a.box(bx - bw - 0.6, y(f), bz + 3, bx + bw + 0.6, y(f) + 1.4, Z1 - H * 0.16);
      if (side) {
        const hx = cx + W * 0.19; a.box(hx, y(0.4), Z1 - H * 0.2, hx + W * 0.12, y(0.46), Z1 - H * 0.08);
        a.tube([[cx + bw - W * 0.08 + 2, y(0.5), bz + H * 0.4], [cx + W * 0.4, y(0.5), bz + H * 0.45]], [2, 2], 6); a.box(cx + W * 0.32, y(0.43), bz + H * 0.1, cx + W * 0.46, y(0.57), bz + H * 0.5); a.box(cx + W * 0.31, y(0.43), bz + H * 0.5, cx + W * 0.47, y(0.57), bz + H * 0.53);
        a.box(cx - bw - 6, y(0.9), bz, cx - bw, y(0.98), bz + 4); a.rect(cx + W * 0.32, y(0.43), cx + W * 0.46, y(0.57));
      } else {
        a.box(cx - bw, y(0.98), bz, cx + bw, YB - 1, bz + H * 0.16); a.box(cx - bw * 0.9, y(0.98), bz + H * 0.16, cx + bw * 0.9, YB - 1, bz + H * 0.2);
        for (const s of [-1, 1]) { a.tube([[cx + s * bw * 0.95, y(0.97), bz + H * 0.35], [cx + s * bw * 0.95, YB, bz + H * 0.2]], [1.8, 1.8], 6); a.tube([[cx + s * bw * 0.95, y(0.97), bz + H * 0.35], [cx + s * bw * 0.95, y(0.98), Z1 - H * 0.2]], [1.6, 1.6], 6); }
        a.box(cx - bw - 5, y(0.9), bz - 2, cx - bw, y(0.99), bz + 3);
      }
      a.cyl(bx, y(0.7), Z1 - H * 0.06, Z1 - H * 0.02, W * 0.09, 12); a.circ(bx, y(0.7), W * 0.09, 'EQUIP-DETAIL');
      a.log('Added the cab, the compactor body' + (side ? ', the side arm with a wheeled bin' : ', the rear hopper with lift arms') + ' and wheels (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy racing car',
    desc: (v) => v.kind === 'open' ? 'Toy open-wheel racing car: a slim tub with a pointed nose, a front wing with end plates, a rear wing on two posts, side pods, an air intake behind a driver figure with a helmet, four exposed wheels on suspension arms.' : 'Toy sports racer: a low rounded body with a canopy, a roll hoop, a rear spoiler on posts, an air scoop, four wheels half-covered by wheel arches.',
    vs: [['open-wheel, 6 in', 3.4, 6, 1.6, 0, { kind: 'open' }], ['open-wheel, 9 in', 5, 9, 2.4, 0, { kind: 'open' }], ['open-wheel, 12 in', 6.8, 12, 3.2, 0, { kind: 'open' }], ['open-wheel, 16 in', 9, 16, 4.2, 0, { kind: 'open' }], ['sports racer, 10 in', 4.4, 10, 2.8, 0, { kind: 'sports' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, R = H * 0.36, ww = W * 0.2, wx = W / 2 - ww / 2, zc = Z0 + R;
      a.outline('EQUIP-HIDDEN');
      if (v.kind === 'open') {
        a.ell(cx, y(0.58), zc + R * 0.1, W * 0.13, D * 0.28, R * 0.6, 14, 8); a.tube([[cx, y(0.35), zc + R * 0.05], [cx, y(0.1), zc - R * 0.1], [cx, y(0.02), zc - R * 0.25]], [R * 0.5, R * 0.3, R * 0.14], 10);
        for (const s of [-1, 1]) { a.box(cx + s * W * 0.19 - W * 0.06, y(0.45), zc - R * 0.3, cx + s * W * 0.19 + W * 0.06, y(0.7), zc + R * 0.45); a.tube([[cx + s * W * 0.12, y(0.2), zc], [cx + s * (wx - ww / 2), y(0.2), zc]], [1.5, 1.5], 5); a.tube([[cx + s * W * 0.12, y(0.8), zc], [cx + s * (wx - ww / 2), y(0.8), zc]], [1.5, 1.5], 5); }
        sph(a, cx, y(0.58), zc + R * 0.85, R * 0.32, 10, 6); a.cone(cx, y(0.68), zc + R * 0.5, zc + R * 1.35, R * 0.18, R * 0.3, 8);
        a.box(cx - W * 0.46, y(0), Z0 + 1, cx + W * 0.46, y(0.08), Z0 + 3); for (const s of [-1, 1]) a.box(cx + s * W * 0.46 - (s > 0 ? 1.5 : 0), y(0), Z0, cx + s * W * 0.46 + (s > 0 ? 0 : 1.5), y(0.1), Z0 + R * 0.7);
        const rz = Z1 - 2; for (const s of [-1, 1]) a.box(cx + s * W * 0.04 - 1.2, y(0.92), zc, cx + s * W * 0.04 + 1.2, y(0.96), rz - 3); a.box(cx - W * 0.4, y(0.9), rz - 3, cx + W * 0.4, y(0.99), rz); for (const s of [-1, 1]) a.box(cx + s * W * 0.4 - (s > 0 ? 1.5 : 0), y(0.88), rz - R * 0.8, cx + s * W * 0.4 + (s > 0 ? 0 : 1.5), YB, rz);
      } else {
        a.ell(cx, y(0.5), zc + R * 0.2, W * 0.3, D * 0.46, R * 0.75, 16, 8); a.ell(cx, y(0.55), zc + R * 0.9, W * 0.17, D * 0.17, R * 0.55, 12, 7); a.ycyl(y(0.55) - 2, y(0.55) + D * 0.12, cx, Z1 - R * 0.2, 0.01, 4);
        xzring(a, cx, y(0.66), zc + R * 1.15, R * 0.55, 1.6, 12, 4); a.box(cx - W * 0.1, y(0.2), zc + R * 0.95, cx + W * 0.1, y(0.3), zc + R * 1.05);
        for (const s of [-1, 1]) a.box(cx + s * W * 0.38 - 1.2, y(0.9), zc + R * 0.3, cx + s * W * 0.38 + 1.2, y(0.94), Z1 - 2); a.box(cx - W * 0.4, y(0.9), Z1 - 3, cx + W * 0.4, y(0.99), Z1 - 1);
      }
      for (const s of [-1, 1]) for (const f of [0.2, 0.8]) tw(a, cx + s * wx, y(f), R, ww, zc);
      a.rect(cx - W * 0.13, y(0.3), cx + W * 0.13, y(0.9), 'EQUIP-DETAIL'); a.log('Added the tub, nose, wings, wheels on suspension arms and the driver details (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy monster truck',
    desc: (v) => `Toy oversize-wheel truck: a ${v.kind === 'pickup' ? 'cab and open bed' : 'boxy wagon body'} raised on a chassis above four very large tyres, with axles, coil-style struts, a grille, a roof lamp bar and bumpers.`,
    vs: [['pickup body, 6 in', 4, 6, 3.6, 0, { kind: 'pickup' }], ['pickup body, 9 in', 5.6, 9, 5.2, 0, { kind: 'pickup' }], ['pickup body, 12 in', 7.4, 12, 6.8, 0, { kind: 'pickup' }], ['wagon body, 12 in', 7.4, 12, 6.8, 0, { kind: 'wagon' }], ['pickup body, 18 in', 11, 18, 10, 0, { kind: 'pickup' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, R = H * 0.31, ww = W * 0.22, wx = W / 2 - ww / 2, zc = Z0 + R, ch = Z0 + R * 1.55, bw = W * 0.3;
      a.outline('EQUIP-HIDDEN'); a.box(cx - bw * 0.8, y(0.04), ch - 4, cx + bw * 0.8, y(0.96), ch + 4);
      for (const f of [0.22, 0.78]) { a.xcyl(cx - wx, cx + wx, y(f), zc, 3, 8); for (const s of [-1, 1]) { a.tube([[cx + s * bw * 0.6, y(f), ch - 4], [cx + s * bw * 0.65, y(f), zc + 5]], [2.4, 2.4], 6); a.tube([[cx + s * bw * 0.6 + 3, y(f), ch - 4], [cx + s * bw * 0.7 + 3, y(f), zc + 5]], [1.2, 1.2], 5); } for (const s of [-1, 1]) tw(a, cx + s * wx, y(f), R, ww, zc); }
      const ct = Z1 - 4, bt = ch + 4;
      if (v.kind === 'pickup') {
        prismX(a, [[y(0.08), bt], [y(0.5), bt], [y(0.5), ct], [y(0.2), ct], [y(0.12), bt + (ct - bt) * 0.55], [y(0.08), bt + (ct - bt) * 0.45]], cx - bw, cx + bw); pane(a, [y(0.12), bt + (ct - bt) * 0.55], [y(0.2), ct], 0.5, cx - bw * 0.85, cx + bw * 0.85, 2);
        a.box(cx - bw, y(0.5), bt, cx + bw, y(0.96), bt + (ct - bt) * 0.4); for (const s of [-1, 1]) a.box(cx + s * bw - (s > 0 ? 2 : 0), y(0.5), bt + (ct - bt) * 0.4, cx + s * bw + (s > 0 ? 0 : 2), y(0.96), bt + (ct - bt) * 0.55); a.box(cx - bw, y(0.94), bt + (ct - bt) * 0.4, cx + bw, y(0.96), bt + (ct - bt) * 0.55);
      } else {
        prismX(a, [[y(0.08), bt], [y(0.96), bt], [y(0.96), ct], [y(0.3), ct], [y(0.2), bt + (ct - bt) * 0.5], [y(0.08), bt + (ct - bt) * 0.4]], cx - bw, cx + bw); pane(a, [y(0.2), bt + (ct - bt) * 0.5], [y(0.3), ct], 0.5, cx - bw * 0.85, cx + bw * 0.85, 2);
        for (const s of [-1, 1]) for (const f of [0.4, 0.62, 0.84]) a.box(cx + s * bw - (s > 0 ? 0 : 1.4), y(f), bt + (ct - bt) * 0.5, cx + s * bw + (s > 0 ? 1.4 : 0), y(f + 0.14), ct - 4);
      }
      a.box(cx - bw * 0.8, y(0.05), ct - 4, cx + bw * 0.8, y(0.08), ct); for (let i = 0; i < 4; i++) sph(a, cx - bw * 0.6 + i * bw * 0.4, y(0.05), ct - 1, 2.4, 6, 4);
      a.box(cx - bw * 1.05, y(0), ch - 2, cx + bw * 1.05, y(0.05), ch + 6); a.box(cx - bw * 1.05, y(0.96), ch - 2, cx + bw * 1.05, YB, ch + 6); for (const s of [-1, 1]) sph(a, cx + s * bw * 0.7, y(0.08), bt + (ct - bt) * 0.25, 2.2, 6, 4);
      a.rect(cx - bw, y(0.08), cx + bw, y(0.96), 'EQUIP-DETAIL'); a.log('Added the chassis, axles and struts, the ' + v.kind + ' body, lamp bar, bumpers and four large tyres (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy bulldozer',
    desc: (v) => `Toy crawler tractor: two track units with end wheels and rollers, a body with a sloped engine hood and exhaust stack, ${v.cab ? 'a cab with four posts, a roof and a seat' : 'an open operator seat with a roll bar'}, a front blade on two push arms with rams${v.ripper ? ' and a three-tooth ripper at the rear' : ''}.`,
    vs: [['8 in', 4.4, 8, 3.8, 0, { cab: true }], ['10 in, open seat', 5.4, 10, 4.2, 0, { cab: false }], ['12 in', 6.6, 12, 5.6, 0, { cab: true }], ['16 in with ripper', 8.4, 16, 7.4, 0, { cab: true, ripper: true }], ['20 in with ripper', 10.6, 20, 9.2, 0, { cab: true, ripper: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, tw0 = W * 0.2, th = H * 0.3, tx = W * 0.5 - tw0 / 2 - W * 0.07, y0 = y(v.ripper ? 0.26 : 0.2), y1 = v.ripper ? y(0.8) : y(0.97);
      a.outline('EQUIP-HIDDEN');
      for (const s of [-1, 1]) { const x0 = cx + s * (W * 0.5 - W * 0.07) - tw0 / 2 * 1, xa = cx + s * (W * 0.5 - W * 0.07 - tw0 / 2) - (s > 0 ? 0 : 0);
        const xx0 = (s > 0 ? X1 - W * 0.07 - tw0 : X0 + W * 0.07), xx1 = xx0 + tw0;
        prismX(a, [[y0 + th * 0.4, Z0], [y1 - th * 0.4, Z0], [y1, Z0 + th * 0.4], [y1 - th * 0.35, Z0 + th], [y0 + th * 0.55, Z0 + th], [y0, Z0 + th * 0.55]], xx0, xx1);
        for (const yy of [y0 + th * 0.5, y1 - th * 0.5]) a.xcyl(xx0 - 1, xx1 + 1, yy, Z0 + th * 0.5, th * 0.4, 12);
        for (let i = 1; i <= 3; i++) a.xcyl(xx0 - 0.5, xx1 + 0.5, y0 + (y1 - y0) * (0.2 + 0.2 * i), Z0 + th * 0.28, th * 0.2, 8);
        for (let i = 0; i < 9; i++) a.box(xx0 - 0.5, y0 + (y1 - y0) * (i / 9), Z0 + th - 0.2, xx1 + 0.5, y0 + (y1 - y0) * (i / 9) + 1.4, Z0 + th + 0.8);
        a.rect(xx0, y0, xx1, y1); a.rect(xx0 + 1, y0 + 1, xx1 - 1, y1 - 1, 'EQUIP-DETAIL'); }
      const bw = W * 0.28, bz = Z0 + th * 0.7, ht = Z0 + H * 0.58;
      a.box(cx - bw, y(0.3), bz, cx + bw, y1 - 2, ht - H * 0.12);
      prismX(a, [[y(0.28), ht - H * 0.12], [y(0.62), ht - H * 0.12], [y(0.62), ht - H * 0.04], [y(0.32), ht - H * 0.05]], cx - bw * 0.85, cx + bw * 0.85);
      a.cyl(cx + bw * 0.5, y(0.34), ht - H * 0.06, ht + H * 0.2, W * 0.018, 6); a.cone(cx + bw * 0.5, y(0.34), ht + H * 0.2, ht + H * 0.24, W * 0.018, W * 0.03, 6);
      const sz = ht - H * 0.12;
      if (v.cab) { for (const s of [-1, 1]) for (const f of [0.66, 0.9]) a.cyl(cx + s * bw * 0.85, y(f), sz, Z1 - 3, m.max(1.4, W * 0.015), 6); a.box(cx - bw, y(0.64), Z1 - 4, cx + bw, y(0.94), Z1); a.box(cx - bw * 0.5, y(0.76), sz, cx + bw * 0.5, y(0.86), sz + H * 0.1); }
      else { a.box(cx - bw * 0.4, y(0.7), sz, cx + bw * 0.4, y(0.8), sz + H * 0.1); a.box(cx - bw * 0.4, y(0.78), sz + H * 0.1, cx + bw * 0.4, y(0.82), sz + H * 0.24); xzring(a, cx, y(0.9), sz + H * 0.15, bw * 0.8, 1.4, 12, 4); }
      const bwid = W * 0.98, bd = D * 0.2;
      prismX(a, [[YF, Z0 + H * 0.06], [YF + 5, Z0 + H * 0.05], [YF + bd * 0.5, Z0 + th * 1.5], [YF + 2, Z0 + th * 1.55]], cx - bwid / 2, cx + bwid / 2);
      prismX(a, [[YF + 3, Z0 + H * 0.05], [YF + 6, Z0 + H * 0.05], [YF + 6, Z0 + th * 1.5], [YF + 3, Z0 + th * 1.5]], cx - bwid / 2, cx + bwid / 2);
      for (const s of [-1, 1]) { const x = cx + s * (bw + (W * 0.5 - bw) * 0.55); a.tube([[x, y(0.3), Z0 + th * 0.7], [x, YF + bd * 0.4, Z0 + H * 0.15]], [2.4, 2.4], 6); a.tube([[cx + s * bw * 0.7, y(0.34), ht - H * 0.1], [x, YF + bd * 0.4, Z0 + th * 1.3]], [1.6, 1.6], 6); }
      if (v.ripper) { a.box(cx - W * 0.3, y(0.76), bz, cx + W * 0.3, YB - 2, bz + H * 0.1); for (const k of [-1, 0, 1]) { a.tube([[cx + k * W * 0.2, y(0.92), bz + H * 0.05], [cx + k * W * 0.2, YB - 1, Z0 + H * 0.06]], [1.8, 0.8], 6); } }
      a.rect(cx - bwid / 2, YF, cx + bwid / 2, YF + 6); a.rect(cx - bw, y(0.3), cx + bw, y1 - 2, 'EQUIP-DETAIL');
      a.log('Added the tracks with end wheels and rollers, the body, hood, cab or seat, blade with push arms' + (v.ripper ? ', ripper' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy tram',
    desc: (v) => `Toy electric tram: ${v.secs > 1 ? v.secs + ' body sections joined by dark folding connectors, ' : 'a rounded-end body, '}a row of window frames and a doorway on each side, ${v.dd ? 'an open upper deck with a railing, ' : ''}a roof with a folding pantograph arm and contact bar, a headlamp, a destination board and small flanged wheels on rail bogies.`,
    vs: [['single car, 8 in', 2.6, 8, 4, 0, { secs: 1 }], ['single car, 12 in', 3.4, 12, 5.4, 0, { secs: 1 }], ['articulated, 18 in', 3.4, 18, 5.4, 0, { secs: 2 }], ['three-section, 26 in', 3.4, 26, 5.4, 0, { secs: 3 }], ['open-top double-deck, 12 in', 3.4, 12, 7.4, 0, { secs: 1, dd: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, wr = H * 0.07, bz = Z0 + wr * 1.6, bw = W * 0.46, top = v.dd ? Z0 + H * 0.55 : Z1 - H * 0.2, gap = D * 0.03, sl = (D - gap * (v.secs - 1)) / v.secs;
      a.outline('EQUIP-HIDDEN');
      for (let s = 0; s < v.secs; s++) {
        const y0 = YF + s * (sl + gap), y1 = y0 + sl, body = [[y0 + (s === 0 ? 4 : 0), bz], [y1 - (s === v.secs - 1 ? 4 : 0), bz], [y1, bz + (top - bz) * 0.15], [y1, top - (top - bz) * 0.12], [y1 - 3, top], [y0 + 3, top], [y0, top - (top - bz) * 0.12], [y0, bz + (top - bz) * 0.15]];
        prismX(a, body, cx - bw, cx + bw);
        const nw = m.max(2, m.round(sl / (H * 0.9))); for (const sd of [-1, 1]) for (let i = 0; i < nw; i++) { const f = (i + 0.7) / (nw + 0.6); a.box(cx + sd * bw - (sd > 0 ? 0 : 1.2), y0 + sl * f, bz + (top - bz) * 0.45, cx + sd * bw + (sd > 0 ? 1.2 : 0), y0 + sl * f + sl / (nw + 0.6) * 0.7, top - (top - bz) * 0.2); }
        for (const sd of [-1, 1]) a.box(cx + sd * bw - (sd > 0 ? 0 : 1.4), y0 + sl * 0.42, bz + 1, cx + sd * bw + (sd > 0 ? 1.4 : 0), y0 + sl * 0.5, bz + (top - bz) * 0.78);
        for (const f of [0.14, 0.86]) for (const sd of [-1, 1]) { tw(a, cx + sd * (bw - 1), y0 + sl * f, wr, 2.6, Z0 + wr); } a.xcyl(cx - bw, cx + bw, y0 + sl * 0.14, Z0 + wr, 1.2, 6); a.xcyl(cx - bw, cx + bw, y0 + sl * 0.86, Z0 + wr, 1.2, 6);
        if (v.dd) { for (const sd of [-1, 1]) { a.box(cx + sd * bw - (sd > 0 ? 1.2 : 0), y0 + 2, top, cx + sd * bw + (sd > 0 ? 0 : 1.2), y1 - 2, top + H * 0.14); } for (const f of [0.12, 0.88]) a.box(cx - bw, y0 + sl * f - 0.6, top, cx + bw, y0 + sl * f + 0.6, top + H * 0.14); a.box(cx - bw, y0 + 2, top + H * 0.14, cx + bw, y0 + 3.2, top + H * 0.18); }
        if (s > 0) a.box(cx - bw * 0.9, y0 - gap, bz + (top - bz) * 0.2, cx + bw * 0.9, y0, top - (top - bz) * 0.15);
        const pz = top + (v.dd ? H * 0.18 : 0), py = y0 + sl * 0.3; if (s === 0 || v.secs > 2 && s === 1) { a.tube([[cx, py + sl * 0.2, pz], [cx, py, pz + H * 0.1], [cx, py + sl * 0.08, Z1 - 2]], [0.8, 0.8, 0.8], 5); a.box(cx - bw * 0.5, py + sl * 0.08 - 1, Z1 - 2, cx + bw * 0.5, py + sl * 0.08 + 1, Z1); }
        a.rect(cx - bw, y0, cx + bw, y1);
      }
      sph(a, cx, YF + 1, bz + (top - bz) * 0.3, 2.2, 6, 4); a.box(cx - bw * 0.5, YF, top - (top - bz) * 0.28, cx + bw * 0.5, YF + 1.6, top - (top - bz) * 0.12);
      a.log('Added the body sections with windows and doorways, wheels on bogies, pantograph and destination board (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy sailing yacht on stand',
    desc: (v) => `Toy sailing yacht on a display stand: a three-layer pointed hull, a deck with ${v.cabin ? 'a deckhouse with a hatch' : 'a low hatch'}, a fin keel, ${v.masts === 2 ? 'two masts each with a boom and a mainsail, a foresail on the bow' : 'a mast with a boom, a mainsail and a jib'}, a railing and two cradle blocks on a base board.`,
    vs: [['sloop, 8 in', 3, 8, 10, 0, { masts: 1 }], ['sloop, 12 in', 4.4, 12, 15, 0, { masts: 1 }], ['sloop, 18 in', 6, 18, 22, 0, { masts: 1, cabin: true }], ['two-mast ketch, 16 in', 5.4, 16, 19, 0, { masts: 2 }], ['two-mast ketch with deckhouse, 24 in', 8, 24, 28, 0, { masts: 2, cabin: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, bt = H * 0.03, hz = Z0 + bt + H * 0.08, hh = H * 0.1, w = W * 0.4;
      a.box(cx - W * 0.45, YF + D * 0.05, Z0, cx + W * 0.45, YB - D * 0.02, Z0 + bt); a.outline();
      for (const f of [0.35, 0.72]) a.box(cx - w * 0.5, y(f) - 3, Z0 + bt, cx + w * 0.5, y(f) + 3, hz);
      const keelB = hz - H * 0.04; prismY(a, [[cx - 2, keelB], [cx + 2, keelB], [cx + 2, hz + 2], [cx - 2, hz + 2]], y(0.3), y(0.7));
      for (let k = 0; k < 3; k++) a.prism(hullPoly(cx, YF, D, w, 0.6 + 0.2 * k), hz + k * hh / 3, hz + (k + 1) * hh / 3);
      const zd = hz + hh; a.prism(hullPoly(cx, YF, D, w, 1.0), zd, zd + 1.4);
      if (v.cabin) { a.box(cx - w * 0.5, y(0.48), zd, cx + w * 0.5, y(0.74), zd + H * 0.05); a.box(cx - w * 0.3, y(0.56), zd + H * 0.05, cx + w * 0.3, y(0.66), zd + H * 0.065); } else a.box(cx - w * 0.25, y(0.5), zd, cx + w * 0.25, y(0.58), zd + H * 0.025);
      for (const s of [-1, 1]) a.tube([[cx + s * w * 0.78, y(0.6), zd + 4], [cx + s * w * 0.9, y(0.35), zd + 4], [cx + s * w * 0.55, y(0.12), zd + 4]], [0.7, 0.7, 0.7], 4);
      const masts = v.masts === 2 ? [[0.46, 0.82, 0.78], [0.7, 0.6, 0.6]] : [[0.5, 1, 0.88]];
      for (const [f, hf, sf] of masts) {
        const mz = Z0 + H * hf, ym = y(f); a.cyl(cx, ym, zd, mz, W * 0.018, 6); a.ycyl(ym, ym + D * 0.32, cx, zd + H * 0.07, W * 0.012, 5);
        prismX(a, [[ym + 1.5, zd + H * 0.08], [ym + D * 0.3, zd + H * 0.08], [ym + 1.5, mz - 2]], cx - 0.9, cx + 0.9);
      }
      const fm = v.masts === 2 ? y(0.46) : y(0.5), fmz = Z0 + H * (v.masts === 2 ? 0.82 : 1); prismX(a, [[YF + D * 0.03, zd + 4], [fm - 1.5, zd + H * 0.06], [fm - 1.5, fmz - H * 0.1]], cx - 0.9, cx + 0.9);
      a.tube([[cx, y(0.04), zd + 2], [cx, YF + 1, zd + 3]], [1, 1], 5);
      for (let i = 0; i < 7; i++) a.box(cx - w * 0.5 + (i * w) / 6.5 - 0.3, y(0.3), zd + 1.4, cx - w * 0.5 + (i * w) / 6.5 + 0.3, y(0.9), zd + 1.9);
      for (const s of [-1, 1]) for (const f of [0.32, 0.45, 0.58, 0.72, 0.85]) { const hw = (f < 0.55 ? w * (0.55 + 0.45 * (f - 0.2) / 0.35) : w * (1 - 0.2 * (f - 0.55) / 0.42)); a.xcyl(cx + s * (hw - 0.9), cx + s * (hw + 0.3), y(f), hz + hh * 0.84, 1.1, 8); a.box(cx + s * w * 0.8 - 1, y(f) - 1, zd + 1.5, cx + s * w * 0.8 + 1, y(f) + 1, zd + 3); }
      for (const [f, hf] of masts) for (const s of [-1, 1]) a.tube([[cx + s * w * 0.8, y(f) + 3, zd + 2], [cx, y(f), Z0 + H * hf * 0.75]], [0.4, 0.4], 4); a.ellp(cx, cy_(a), w, D * 0.46); a.line(cx, YF, cx, YB, 'EQUIP-DETAIL');
      a.log('Added the base and cradles, the layered hull, deck, keel, mast or masts, sails and the railing (plan and 3D).');
    } }),
  fam({ cat: 'toys/vehicles', title: 'Generic toy motorbike',
    desc: (v) => `Toy motorbike: two spoked-look wheels on a tubular frame, a front fork with a handlebar and headlamp, a fuel tank, a seat, an engine block, an exhaust pipe and a stand${v.side ? ', with a one-wheel side carrier on the right: a platform, a rounded tub and a wheel' : ''}.`,
    vs: [['sport, 6 in', 2, 6, 3.2, 0, {}], ['cruiser, 9 in', 3, 9, 4.4, 0, {}], ['trail, 12 in', 3.8, 12, 6.4, 0, {}], ['with side carrier, 10 in', 5.6, 10, 4.2, 0, { side: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, bxw = v.side ? W * 0.3 : W, bx = v.side ? X0 + bxw / 2 : cx, R = H * 0.3, ww = bxw * 0.13;
      a.outline('EQUIP-HIDDEN'); tw(a, bx, y(0.14), R, ww); tw(a, bx, y(0.86), R, ww);
      const hz = Z0 + H * 0.78, fz = Z0 + R;
      for (const s of [-1, 1]) a.tube([[bx + s * ww * 0.5, y(0.14), fz], [bx + s * ww * 0.45, y(0.24), hz]], [1.6, 1.6], 6);
      a.tube([[bx, y(0.24), hz], [bx, y(0.34), Z0 + H * 0.52], [bx, y(0.8), Z0 + H * 0.4], [bx, y(0.86), fz]], [2, 2, 2, 2], 6); a.box(bx - bxw * 0.35, y(0.24) - 2, hz, bx + bxw * 0.35, y(0.24) + 2, hz + 3);
      a.ell(bx, y(0.42), Z0 + H * 0.66, bxw * 0.18, D * 0.14, H * 0.12, 12, 7); a.box(bx - bxw * 0.12, y(0.5), Z0 + H * 0.56, bx + bxw * 0.12, y(0.78), Z0 + H * 0.64); a.ell(bx, y(0.64), Z0 + H * 0.64, bxw * 0.13, D * 0.14, H * 0.05, 10, 5);
      a.box(bx - bxw * 0.12, y(0.42), Z0 + H * 0.28, bx + bxw * 0.12, y(0.6), Z0 + H * 0.5); a.ycyl(y(0.5), y(0.96), bx + bxw * 0.2, Z0 + H * 0.3, 2.2, 7); a.cone(bx + bxw * 0.2, y(0.97), Z0 + H * 0.3, Z0 + H * 0.3 + 0.01, 3.2, 3.2, 7);
      sph(a, bx, y(0.2), hz - H * 0.06, bxw * 0.1, 8, 5); a.ycyl(y(0.5), y(0.56), bx - bxw * 0.3, Z0 + 2, 1.4, 5);
      if (v.side) {
        const sx = X1 - W * 0.26, sw = W * 0.26; a.box(sx - sw / 2, y(0.3), Z0 + H * 0.26, sx + sw / 2, y(0.8), Z0 + H * 0.3); a.ell(sx, y(0.5), Z0 + H * 0.4, sw * 0.46, D * 0.25, H * 0.14, 12, 7);
        a.tube([[bx + bxw * 0.3, y(0.45), Z0 + H * 0.5], [sx - sw * 0.2, y(0.45), Z0 + H * 0.3]], [1.4, 1.4], 5); a.tube([[bx + bxw * 0.3, y(0.7), Z0 + H * 0.45], [sx - sw * 0.2, y(0.7), Z0 + H * 0.3]], [1.4, 1.4], 5);
        tw(a, sx, y(0.62), R * 0.8, sw * 0.4); a.rect(sx - sw / 2, y(0.3), sx + sw / 2, y(0.8), 'EQUIP');
      }
      a.log('Added the wheels, frame, fork with handlebar and lamp, tank, seat, engine, exhaust' + (v.side ? ' and the side carrier' : '') + ' (plan and 3D).');
    } }),
];
function cy_(a) { return a.cy; }

// ------------------------------------------------------------------------------------------ figures and playsets
const NR = 0.82, ndims = (n, h) => { let s = 0; for (let i = 0; i < n; i++) s += NR ** i; return [+(0.6 * h * s * 1.06).toFixed(2), +(0.6 * h).toFixed(2), h]; };
/** one seated or standing quadruped animal, drawn from ellipsoids and tubes */
function animal(a, kind) {
  const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, z = (f) => Z0 + f * H, lg = (x, f, top, r) => a.cyl(x, y(f), Z0, z(top), r, 8);
  a.outline('EQUIP-HIDDEN');
  if (kind === 'elephant') {
    a.ell(cx, y(0.58), z(0.55), W * 0.3, D * 0.3, H * 0.3, 14, 8); for (const s of [-1, 1]) for (const f of [0.42, 0.76]) { lg(cx + s * W * 0.17, f, 0.4, W * 0.1); a.rect(cx + s * W * 0.17 - W * 0.1, y(f) - W * 0.1, cx + s * W * 0.17 + W * 0.1, y(f) + W * 0.1, 'EQUIP-DETAIL'); }
    a.ell(cx, y(0.2), z(0.64), W * 0.22, D * 0.13, H * 0.2, 12, 7); a.tube([[cx, y(0.1), z(0.6)], [cx, y(0.05), z(0.42)], [cx, y(0.05), z(0.18)], [cx + 3, y(0.08), z(0.1)]], [W * 0.1, W * 0.08, W * 0.06, W * 0.045], 8);
    for (const s of [-1, 1]) { a.ell(cx + s * W * 0.34, y(0.28), z(0.66), 2.4, D * 0.11, H * 0.2, 10, 6); a.cone(cx + s * W * 0.1, y(0.1), z(0.52), z(0.4), 2.4, 0.5, 6); } a.tube([[cx, y(0.86), z(0.6)], [cx, y(0.97), z(0.4)]], [2, 1.2], 6);
  } else if (kind === 'giraffe') {
    a.ell(cx, y(0.62), z(0.5), W * 0.28, D * 0.26, H * 0.15, 12, 7); for (const s of [-1, 1]) for (const f of [0.5, 0.78]) lg(cx + s * W * 0.16, f, 0.44, W * 0.05);
    a.tube([[cx, y(0.45), z(0.55)], [cx, y(0.3), z(0.78)], [cx, y(0.2), z(0.92)]], [W * 0.1, W * 0.07, W * 0.06], 8); a.ell(cx, y(0.12), z(0.93), W * 0.1, D * 0.1, H * 0.05, 10, 6);
    for (const s of [-1, 1]) { a.cyl(cx + s * W * 0.05, y(0.2), z(0.95), z(0.99), 1.2, 5); sph(a, cx + s * W * 0.05, y(0.2), z(0.99), 1.6, 6, 4); }
    for (const [dx, f, h] of [[-0.15, 0.55, 0.55], [0.12, 0.7, 0.55], [0, 0.62, 0.62], [-0.1, 0.78, 0.5], [0.16, 0.5, 0.5]]) sph(a, cx + dx * W, y(f), z(h) , W * 0.04, 6, 4); a.tube([[cx, y(0.9), z(0.52)], [cx, y(0.99), z(0.3)]], [1.4, 0.8], 5);
  } else if (kind === 'penguin') {
    a.ell(cx, y(0.5), z(0.44), W * 0.3, D * 0.3, H * 0.42, 14, 8); a.ell(cx, y(0.3), z(0.4), W * 0.22, D * 0.12, H * 0.32, 12, 7); sph(a, cx, y(0.5), z(0.86), W * 0.2, 12, 7);
    a.cone(cx, y(0.3), z(0.83), z(0.83) + 0.01, 0.01, 0.01, 4); a.tube([[cx, y(0.3), z(0.84)], [cx, y(0.1), z(0.82)]], [W * 0.07, 0.6], 8);
    for (const s of [-1, 1]) { a.ell(cx + s * W * 0.34, y(0.5), z(0.48), 2.2, D * 0.12, H * 0.22, 8, 5); a.box(cx + s * W * 0.14 - W * 0.09, y(0.2), Z0, cx + s * W * 0.14 + W * 0.09, y(0.4), Z0 + H * 0.04); sph(a, cx + s * W * 0.08, y(0.32), z(0.9), W * 0.025, 6, 4); }
  } else if (kind === 'lion') {
    a.ell(cx, y(0.62), z(0.5), W * 0.26, D * 0.3, H * 0.24, 12, 7); for (const s of [-1, 1]) for (const f of [0.45, 0.82]) lg(cx + s * W * 0.16, f, 0.38, W * 0.07);
    a.ell(cx, y(0.3), z(0.62), W * 0.4, D * 0.16, H * 0.34, 14, 8); sph(a, cx, y(0.2), z(0.64), W * 0.22, 12, 7); a.ell(cx, y(0.1), z(0.58), W * 0.1, D * 0.06, H * 0.08, 8, 5);
    for (const s of [-1, 1]) sph(a, cx + s * W * 0.18, y(0.24), z(0.9), W * 0.06, 6, 4); a.tube([[cx, y(0.9), z(0.5)], [cx, y(0.97), z(0.4)], [cx, y(0.99), z(0.22)]], [1.6, 1.4, 1.2], 6); sph(a, cx, y(0.99), z(0.2), 3, 6, 4);
  } else if (kind === 'hippo') {
    a.ell(cx, y(0.56), z(0.46), W * 0.4, D * 0.34, H * 0.36, 14, 8); for (const s of [-1, 1]) for (const f of [0.4, 0.75]) lg(cx + s * W * 0.22, f, 0.3, W * 0.12);
    a.ell(cx, y(0.16), z(0.5), W * 0.36, D * 0.14, H * 0.28, 12, 7); for (const s of [-1, 1]) { sph(a, cx + s * W * 0.12, y(0.03), z(0.58), 2.2, 6, 4); sph(a, cx + s * W * 0.2, y(0.14), z(0.8), W * 0.06, 6, 4); a.ell(cx + s * W * 0.3, y(0.22), z(0.82), 2, 3, 3.5, 6, 4); }
    a.tube([[cx, y(0.88), z(0.5)], [cx, y(0.98), z(0.4)]], [1.6, 0.8], 5);
  } else {
    a.tube([[cx, y(0.3), z(0.4)], [cx, y(0.5), z(0.45)], [cx, y(0.75), z(0.42)], [cx + 2, y(0.92), z(0.3)], [cx - 2, y(0.99), z(0.18)]], [H * 0.3, H * 0.38, H * 0.34, H * 0.2, H * 0.06], 10);
    a.tube([[cx, y(0.3), z(0.4)], [cx, y(0.05), z(0.32)]], [H * 0.28, H * 0.16], 10); a.box(cx - W * 0.1, y(0.03), z(0.5), cx + W * 0.1, y(0.07), z(0.58));
    for (const s of [-1, 1]) { sph(a, cx + s * W * 0.1, y(0.28), z(0.8), H * 0.12, 6, 4); for (const f of [0.4, 0.8]) { a.tube([[cx + s * W * 0.2, y(f), z(0.35)], [cx + s * W * 0.4, y(f), z(0.12)], [cx + s * W * 0.42, y(f) - 4, Z0 + 1]], [H * 0.1, H * 0.08, H * 0.1], 6); } }
    for (let i = 0; i < 6; i++) a.box(cx - 1, y(0.36 + i * 0.09), z(0.62), cx + 1, y(0.4 + i * 0.09), z(0.7));
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) a.cone(cx + s * H * 0.14, y(0.06 + i * 0.026), z(0.28), z(0.28) + 3, 0.9, 0.01, 4);
    for (const s of [-1, 1]) for (const f of [0.4, 0.8]) for (const t of [-1, 0, 1]) a.cone(cx + s * W * 0.42 + t * 2, y(f) - 5, Z0 + 1, Z0 + 1.1, 1.1, 0.4, 5);
  }
  a.ellp(cx, y(0.55), W * 0.3, D * 0.3); a.log('Added the body, legs, head with its features, ears or tail (plan and 3D).');
}
const NEST = [4, 5, 6, 8, 11];
const dolls = [
  fam({ cat: 'toys/dolls', title: 'Generic nesting doll set',
    desc: (v) => `Set of ${v.n} nesting dolls standing in a row from the tallest to the smallest: each an egg-shaped turned body with a headscarf band, a face disc, an apron panel and a base ring.`,
    vs: [3, 4, 5, 7, 10].map((n, i) => [`${n} dolls, ${NEST[i] + (i > 2 ? 3 : 0)} in`, ...ndims(n, NEST[i] + (i > 2 ? 3 : 0)), 0, { n }]),
    build: (a, v) => {
      const { X0, cx, cy, Z0, W, D, H } = a, ws = []; let tot = 0; for (let i = 0; i < v.n; i++) { const hh = H * NR ** i, r = hh * 0.29; ws.push([hh, r]); tot += r * 2 * 1.06; }
      let x = cx - tot / 2; a.outline('EQUIP-HIDDEN');
      for (const [hh, r] of ws) {
        x += r * 1.06; lathe(a, x, cy, Z0, [[r * 0.82, 0], [r, hh * 0.08], [r * 1.04, hh * 0.38], [r * 0.82, hh * 0.62], [r * 0.64, hh * 0.72], [r * 0.7, hh * 0.78], [r * 0.7, hh * 0.9], [r * 0.4, hh * 0.985], [0.01, hh]], 16);
        ring(a, x, cy, Z0 + hh * 0.72, r * 0.66, r * 0.07, 14, 4); a.ell(x, cy - r * 0.78, Z0 + hh * 0.86, r * 0.34, r * 0.08, r * 0.3, 8, 5); a.ell(x, cy - r * 0.9, Z0 + hh * 0.3, r * 0.5, r * 0.07, hh * 0.18, 10, 5); ring(a, x, cy, Z0 + hh * 0.06, r * 0.95, r * 0.05, 14, 4);
        a.circ(x, cy, r); x += r * 1.06;
      }
      a.log('Added the turned egg-shaped bodies with scarf bands, faces, aprons and base rings (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic wooden zoo animal',
    desc: (v) => ({ elephant: 'Toy elephant: a rounded body on four thick legs, a head with a curved trunk, two flat ears, two short tusks and a tail.', giraffe: 'Toy giraffe: a small body on four slim legs, a long curved neck, a head with two knobbed horns and a tail, with spots as small domes.', penguin: 'Toy penguin: an upright oval body with a lighter belly panel, a round head with a beak and eyes, two flippers and two flat feet.', lion: 'Toy lion: a body on four legs with a large round mane disc behind the face, a snout, small ears and a tail with a tuft.', hippo: 'Toy hippopotamus: a wide barrel body on four short legs, a broad head with nostrils, eye bumps, ears and a stub tail.', croc: 'Toy crocodile: a long low body with a tail tapering to a point, a long snout, four splayed legs and a row of back ridges.' })[v.kind],
    vs: [['elephant, 6 in', 4, 7, 5, 0, { kind: 'elephant' }], ['elephant, 10 in', 6.4, 11, 8, 0, { kind: 'elephant' }], ['giraffe, 9 in', 3.2, 6, 9, 0, { kind: 'giraffe' }], ['giraffe, 14 in', 5, 9.6, 14, 0, { kind: 'giraffe' }], ['penguin, 5 in', 2.6, 2.6, 5, 0, { kind: 'penguin' }], ['lion, 6 in', 3, 7, 4.8, 0, { kind: 'lion' }], ['hippopotamus, 6 in', 3.8, 7, 3.6, 0, { kind: 'hippo' }], ['crocodile, 10 in', 3.2, 11, 2, 0, { kind: 'croc' }]],
    build: (a, v) => animal(a, v.kind) }),
  fam({ cat: 'toys/dolls', title: 'Generic toy fire station playset',
    desc: (v) => `Open-back playset fire station with ${v.bays} engine bay${v.bays > 1 ? 's' : ''}: a floor slab, a back wall, two side walls, a front wall with ${v.bays} tall door opening${v.bays > 1 ? 's' : ''} under a sign band, a flat roof with a parapet${v.tower ? ', and a tall side hose tower with a clock ring and a pointed roof' : ''}${v.engine ? ', with a small engine shape inside the first bay' : ''}.`,
    vs: [['1 bay, 10 in', 10, 8, 7, 0, { bays: 1, engine: true }], ['2 bays, 14 in', 14, 9, 8, 0, { bays: 2, engine: true }], ['2 bays with hose tower, 16 in', 16, 9, 14, 0, { bays: 2, tower: true }], ['3 bays, 20 in', 20, 10, 9, 0, { bays: 3, engine: true }], ['3 bays with hose tower, 24 in', 24, 10, 16, 0, { bays: 3, tower: true, engine: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, t = 6, tw0 = v.tower ? W * 0.2 : 0, mx1 = X1 - tw0, mh = v.tower ? H * 0.55 : H, mw = mx1 - X0, bw = mw / v.bays;
      a.box(X0, YF, Z0, X1, YB, Z0 + 3); a.box(X0, YB - t, Z0 + 3, mx1, YB, Z0 + mh); a.box(X0, YF, Z0 + 3, X0 + t, YB, Z0 + mh); a.box(mx1 - t, YF, Z0 + 3, mx1, YB, Z0 + mh); a.box(X0, YF, Z0 + mh - 3, mx1, YB, Z0 + mh); a.box(X0, YF, Z0 + mh, mx1, YF + 2, Z0 + mh + 5); a.box(X0, YB - 2, Z0 + mh, mx1, YB, Z0 + mh + 5);
      const dh = (mh - 3) * 0.66, dw = bw * 0.7;
      for (let i = 0; i < v.bays; i++) { const x0 = X0 + bw * i + (bw - dw) / 2; a.box(x0 - (bw - dw) / 2, YF, Z0 + 3, x0, YF + t, Z0 + mh - 3); a.frame(x0, Z0 + 3, x0 + dw, Z0 + 3 + dh, YF, YF + t, 3); a.box(x0, YF, Z0 + 3 + dh, x0 + dw, YF + t, Z0 + mh - 3); a.line(x0, YF, x0 + dw, YF, 'EQUIP-HIDDEN'); }
      a.box(mx1 - (bw - dw) / 2, YF, Z0 + 3, mx1, YF + t, Z0 + mh - 3); a.box(X0 + 4, YF - 0, Z0 + mh - 3 - mh * 0.12, mx1 - 4, YF + 2, Z0 + mh - 3 - mh * 0.02);
      if (v.engine) { const ex = X0 + bw / 2, ew = bw * 0.26; a.box(ex - ew, YF + D * 0.3, Z0 + 5, ex + ew, YF + D * 0.85, Z0 + 5 + mh * 0.22); a.box(ex - ew, YF + D * 0.3, Z0 + 5 + mh * 0.22, ex + ew, YF + D * 0.5, Z0 + 5 + mh * 0.34); for (const s of [-1, 1]) for (const f of [0.4, 0.75]) a.xcyl(ex + s * ew - 1, ex + s * ew + 1, YF + D * f, Z0 + 8, 6, 8); }
      if (v.tower) { const x0 = mx1, x1 = X1, tz = Z0 + H * 0.78; a.box(x0, YB - D * 0.6, Z0 + 3, x1, YB, tz); a.box(x0, YB - D * 0.6, Z0 + 3, x0 + 2, YB, tz); a.frame(x0 + tw0 * 0.25, tz - H * 0.3, x1 - tw0 * 0.25, tz - H * 0.1, YB - D * 0.6 - 1.4, YB - D * 0.6, 2); a.cone((x0 + x1) / 2, YB - D * 0.3, tz, Z1, m.hypot(tw0, D * 0.6) * 0.46, 0.01, 4); a.box(x0 + 3, YB - D * 0.6, Z0 + 3, x1 - 3, YB - D * 0.6 + 0.01, Z0 + 4); xzring(a, (x0 + x1) / 2, YB - D * 0.6 - 1, tz - H * 0.1, tw0 * 0.22, 1, 14, 4); a.rect(x0, YB - D * 0.6, x1, YB); }
      for (let i = 0; i < v.bays; i++) { const x0 = X0 + bw * i + (bw - dw) / 2; for (let q = 0; q < 5; q++) a.box(x0 + 2, YF + 1, Z0 + 3 + dh - (q + 1) * dh * 0.06, x0 + dw - 2, YF + 3, Z0 + 3 + dh - q * dh * 0.06 - 1); for (const f of [0.18, 0.62]) { const wz = Z0 + 3 + dh + (mh - 3 - dh) * 0.16, wx = x0 + dw * f; if (mh - 3 - dh > 18) a.frame(wx, wz, wx + dw * 0.2, wz + (mh - 3 - dh) * 0.5, YF, YF + 2, 1.6); } }
      for (const s of [-1, 1]) for (const f of [0.3, 0.65]) { const yy = YF + D * f, sx = s > 0 ? mx1 : X0, wz = Z0 + mh * 0.4; a.box(sx - 0.8, yy, wz, sx + 0.8, yy + D * 0.14, wz + mh * 0.3); a.box(sx - 1.2, yy - 1.4, wz - 1.4, sx + 1.2, yy + D * 0.14 + 1.4, wz); a.box(sx - 1.2, yy - 1.4, wz + mh * 0.3, sx + 1.2, yy + D * 0.14 + 1.4, wz + mh * 0.3 + 1.4); }
      for (const q of [0.25, 0.5, 0.75]) a.box(X0 + mw * q - 4, YB - D * 0.3, Z0 + mh + 5, X0 + mw * q + 4, YB - D * 0.18, Z0 + mh + 9); a.cyl(X0 + 6, YF + 6, Z0 + mh, Z0 + mh + H * 0.25, 0.9, 6); prismX(a, [[YF + 6, Z0 + mh + H * 0.25], [YF + 6, Z0 + mh + H * 0.17], [YF + 6 + D * 0.15, Z0 + mh + H * 0.2]], X0 + 5.5, X0 + 6.5);
      a.rect(X0, YF, mx1, YB); a.log('Added the floor, walls, door openings with frames, sign band, parapet' + (v.tower ? ', hose tower with clock and roof' : '') + (v.engine ? ' and the engine shape' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic toy pirate ship playset',
    desc: (v) => `Toy sailing-ship playset on two cradle blocks: a five-layer flared hull with a raised stern deck, ${v.masts} masts each with square sails on yards, a crow's nest, a bowsprit, a ship's wheel, deck rails and barrels.`,
    vs: [['2 masts, 12 in', 4.4, 12, 13, 0, { masts: 2 }], ['3 masts, 18 in', 6, 18, 18, 0, { masts: 3 }], ['3 masts, 24 in', 8, 24, 24, 0, { masts: 3 }], ['3 masts with flags, 30 in', 10, 30, 30, 0, { masts: 3, flags: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, ct = H * 0.03, w = W * 0.42, hz = Z0 + ct + H * 0.06, hh = H * 0.2;
      a.box(cx - w * 0.9, y(0.06), Z0, cx + w * 0.9, y(0.96), Z0 + ct); a.outline('EQUIP-HIDDEN'); for (const f of [0.35, 0.7]) a.box(cx - w * 0.6, y(f) - 3, Z0 + ct, cx + w * 0.6, y(f) + 3, hz);
      for (let k = 0; k < 5; k++) a.prism(hullPoly(cx, YF, D, w, 0.5 + 0.12 * k), hz + k * hh / 5, hz + (k + 1) * hh / 5);
      const zd = hz + hh; a.prism(hullPoly(cx, YF, D, w, 1.0), zd, zd + 1.5);
      for (const s of [-1, 1]) { a.tube([[cx + s * w * 0.98, y(0.6), zd + 1.5], [cx + s * w * 0.98, y(0.6), zd + H * 0.03]], [0.8, 0.8], 4); for (let i = 0; i < 8; i++) { const f = 0.3 + i * 0.09; a.cyl(cx + s * w * (0.95 - 0.1 * m.abs(f - 0.6) * 1.2), y(f), zd + 1.5, zd + H * 0.035, 0.7, 4); } }
      const sd = zd + H * 0.07; a.box(cx - w * 0.7, y(0.75), zd, cx + w * 0.7, y(0.96), sd); a.box(cx - w * 0.72, y(0.75), sd, cx + w * 0.72, y(0.97), sd + 1.4);
      a.cyl(cx, y(0.7), zd, zd + H * 0.05, 1, 6); xzring(a, cx, y(0.7), zd + H * 0.07, H * 0.025, 0.7, 10, 4);
      for (const [dx, f] of [[-0.35, 0.28], [0.3, 0.3], [-0.2, 0.42]]) a.cyl(cx + dx * w, y(f), zd + 1.5, zd + H * 0.035, H * 0.018, 8);
      const mf = v.masts === 2 ? [0.4, 0.7] : [0.3, 0.52, 0.76], mh = v.masts === 2 ? [0.86, 0.78] : [0.8, 0.98, 0.72];
      mf.forEach((f, i) => {
        const mz = Z0 + H * mh[i] , ym = y(f); a.cyl(cx, ym, zd, mz, W * 0.016, 6); const yw = [[0.44, 0.7], [0.32, 0.5]];
        [0.2, 0.55].forEach((q, j) => { const zy = zd + (mz - zd) * (q + 0.1 * j + 0.15), wd = w * (1.5 - 0.35 * j) * 0.8, hgt = (mz - zd) * (j ? 0.26 : 0.34); a.xcyl(cx - wd / 2 - 2, cx + wd / 2 + 2, ym, zy + hgt, W * 0.008, 5); a.box(cx - wd / 2, ym - 1, zy, cx + wd / 2, ym + 1, zy + hgt); a.line(cx - wd / 2, ym, cx + wd / 2, ym, 'EQUIP-DETAIL'); });
        if (v.flags && i === 1) prismX(a, [[ym, mz], [ym + D * 0.05, mz - H * 0.015], [ym, mz - H * 0.03]], cx - 0.5, cx + 0.5);
        if (i === (v.masts === 2 ? 0 : 1)) { a.cyl(cx, ym, mz - (mz - zd) * 0.28, mz - (mz - zd) * 0.28 + H * 0.025, W * 0.035, 8); ring(a, cx, ym, mz - (mz - zd) * 0.28 + H * 0.025, W * 0.035, 0.6, 10, 4); }
      });
      a.tube([[cx, y(0.06), zd + 2], [cx, YF + 1, zd + H * 0.1]], [W * 0.012, W * 0.01], 5); a.ellp(cx, a.cy, w, D * 0.47); a.line(cx, YF, cx, YB, 'EQUIP-DETAIL');
      a.log('Added the cradle, layered hull, deck with rails and barrels, stern deck, masts, sails, crow\'s nest and bowsprit (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic toy lighthouse playset',
    desc: (v) => `Toy lighthouse on a rock base: a tapering tower in six alternating bands, a gallery ring with a rail, a lamp room with glazing posts and a domed cap${v.cottage ? ', a keeper cottage with a gable roof and chimney beside the tower' : ''}, a door, small windows and a mound of rocks.`,
    vs: [['8 in', 5, 5, 8, 0, {}], ['12 in', 7, 7, 12, 0, {}], ['18 in with cottage', 12, 8, 18, 0, { cottage: true }], ['24 in with cottage', 15, 10, 24, 0, { cottage: true }], ['30 in with cottage', 18, 12, 30, 0, { cottage: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, tx = v.cottage ? X0 + W * 0.32 : cx, R = m.min(W * (v.cottage ? 0.17 : 0.2), D * 0.3), h = H * 0.62, z0 = Z0 + H * 0.06, ga = z0 + h;
      a.ell(cx, cy, Z0 + H * 0.03, W * 0.5, D * 0.5, H * 0.06, 16, 6); for (const [dx, dy, r] of [[-0.3, 0.2, 0.1], [0.28, -0.22, 0.09], [0.1, 0.3, 0.08], [-0.15, -0.3, 0.07]]) a.ell(cx + dx * W, cy + dy * D, Z0 + H * 0.05, W * r, D * r, H * 0.05, 8, 5);
      for (let i = 0; i < 6; i++) { const r0 = R * (1 - 0.38 * i / 6), r1 = R * (1 - 0.38 * (i + 1) / 6), e = i % 2 ? 0.8 : 0; lathe(a, tx, cy, z0 + h * i / 6, [[r0 + e, 0], [r1 + e, h / 6]], 18); }
      a.cyl(tx, cy, ga, ga + H * 0.025, R * 1.6, 20); ring(a, tx, cy, ga + H * 0.075, R * 1.55, 0.8, 20, 4); for (let i = 0; i < 12; i++) { const t = 2 * PI * i / 12; a.cyl(tx + R * 1.55 * m.cos(t), cy + R * 1.55 * m.sin(t), ga + H * 0.025, ga + H * 0.075, 0.7, 4); }
      const lz = ga + H * 0.025, lh = H * 0.1, lr = R * 0.78; a.cyl(tx, cy, lz, lz + lh, lr * 0.5, 10); for (let i = 0; i < 8; i++) { const t = 2 * PI * i / 8; a.cyl(tx + lr * m.cos(t), cy + lr * m.sin(t), lz, lz + lh, 0.9, 4); } ring(a, tx, cy, lz + lh, lr, 0.9, 16, 4);
      lathe(a, tx, cy, lz + lh, [[lr * 1.15, 0], [lr * 0.8, H * 0.025], [lr * 0.3, H * 0.05], [0.01, H * 0.06]], 16); a.cyl(tx, cy, lz + lh + H * 0.06, Z1 - 1, 0.7, 4); sph(a, tx, cy, Z1 - 1.5, 1.5, 6, 4);
      a.box(tx - R * 0.22, cy - R * 1.02, z0, tx + R * 0.22, cy - R * 0.85, z0 + h * 0.18); for (const f of [0.38, 0.62, 0.84]) a.box(tx - R * 0.1, cy - R * (1 - 0.3 * f) - 0.5, z0 + h * f, tx + R * 0.1, cy - R * (1 - 0.3 * f) + 0.2, z0 + h * f + h * 0.07);
      if (v.cottage) { const x0 = tx + R * 1.5, x1 = X1 - W * 0.04, y0 = cy - D * 0.2, y1 = cy + D * 0.22, wz = z0 + H * 0.16; a.box(x0, y0, z0, x1, y1, wz); prismX(a, [[y0 - 1, wz], [(y0 + y1) / 2, wz + H * 0.08], [y1 + 1, wz]], x0 - 1, x1 + 1); a.box(x1 - 3, y0 + 3, wz, x1 - 1, y0 + 6, wz + H * 0.1); a.box((x0 + x1) / 2 - 2, y0 - 0.6, z0, (x0 + x1) / 2 + 2, y0, z0 + H * 0.09); a.frame(x0 + 3, z0 + H * 0.05, x0 + 8, z0 + H * 0.1, y0 - 0.6, y0, 1); a.rect(x0, y0, x1, y1); }
      a.circ(tx, cy, R); a.circ(tx, cy, R * 1.6, 'EQUIP-DETAIL'); a.ellp(cx, cy, W * 0.5, D * 0.5, 'EQUIP-HIDDEN'); a.log('Added the rock base, banded tower, gallery with rail, lamp room, dome' + (v.cottage ? ', keeper cottage' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic toy parking garage playset',
    desc: (v) => `Toy car park building with ${v.levels} parking decks: deck slabs held by square columns, low edge walls, a zig-zag ramp strip down the right side, lane markings and parked car shapes${v.lift ? ', a glazed lift tower at the left end' : ''}${v.pad ? ' and a roof landing pad drawn as a ring with a letter bar' : ''}.`,
    vs: [['2 decks, 12 in', 12, 9, 8, 0, { levels: 2 }], ['3 decks, 16 in', 16, 11, 12, 0, { levels: 3 }], ['4 decks, 20 in', 20, 12, 16, 0, { levels: 4 }], ['4 decks with lift tower, 22 in', 22, 12, 17, 0, { levels: 4, lift: true }], ['5 decks with roof pad, 24 in', 24, 13, 21, 0, { levels: 5, lift: true, pad: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, lw = v.lift ? W * 0.1 : 0, rw = W * 0.18, mx0 = X0 + lw, mx1 = X1 - rw, lh = (H - (v.pad ? 4 : 0)) / v.levels, sl = 3.5, cs = m.min(lh * 0.3, 12);
      a.box(X0, YF, Z0, X1, YB, Z0 + 2); a.outline();
      for (let i = 0; i < v.levels; i++) {
        const z = Z0 + 2 + i * lh, top = i === v.levels - 1;
        if (i > 0) a.box(mx0, YF, z - sl, mx1, YB, z); for (const x of [mx0 + 3, (mx0 + mx1) / 2, mx1 - 3]) for (const y of [YF + 3, YB - 3]) a.cyl(x, y, z, z + lh - (i + 1 < v.levels ? sl : 0), 2.2, 6);
        a.box(mx0, YF, z, mx1, YF + 1.6, z + 4); a.box(mx0, YB - 1.6, z, mx1, YB, z + 4); a.box(mx0, YF, z, mx0 + 1.6, YB, z + 4);
        for (let k = 0; k < 3; k++) { const px = mx0 + (mx1 - mx0) * (0.17 + 0.33 * k), py = YF + D * (k % 2 ? 0.2 : 0.7); if (i % 2 === 0 || k !== 1) { a.box(px - cs * 0.9, py - cs * 0.5, z, px + cs * 0.9, py + cs * 0.5, z + cs * 0.3); a.box(px - cs * 0.5, py - cs * 0.4, z + cs * 0.3, px + cs * 0.4, py + cs * 0.4, z + cs * 0.55); } }
        if (i + 1 < v.levels) { const up = i % 2 === 0, ya = up ? YF + D * 0.04 : YB - D * 0.04, yb = up ? YB - D * 0.04 : YF + D * 0.04, z1 = z + lh; prismX(a, up ? [[ya, z], [yb, z1 - sl], [yb, z1], [ya, z + sl]] : [[yb, z1 - sl], [ya, z], [ya, z + sl], [yb, z1]], mx1 + 2, X1 - 2); }
        a.line(mx0, cy, mx1, cy, 'EQUIP-DETAIL');
      }
      const zt = Z0 + 2 + (v.levels - 1) * lh + lh; a.box(mx0, YF, zt - sl, mx1, YB, zt); a.box(mx1 + 2, YF, Z0 + 2, X1 - 2, YF + D * 0.06, Z0 + 5);
      if (v.lift) { for (let i = 0; i < v.levels; i++) { const z = Z0 + 2 + i * lh; a.frame(X0, z + 1, X0 + lw, z + lh - 1, cy - D * 0.12, cy + D * 0.12, 1.6); } a.cyl(X0 + lw / 2, cy, Z0 + 2, zt + 2, 1, 4); a.box(X0, cy - D * 0.12, zt, X0 + lw, cy + D * 0.12, zt + 3); a.rect(X0, cy - D * 0.12, X0 + lw, cy + D * 0.12, 'EQUIP'); }
      if (v.pad) { const px = (mx0 + mx1) / 2; ring(a, px, cy, zt + 0.5, D * 0.3, 0.9, 20, 4); a.box(px - D * 0.12, cy - 1, zt, px + D * 0.12, cy + 1, zt + 1); a.box(px - 1, cy - D * 0.12, zt, px + 1, cy + D * 0.12, zt + 1); a.circ(px, cy, D * 0.3, 'EQUIP-DETAIL'); }
      a.rect(mx0, YF, mx1, YB, 'EQUIP-DETAIL'); a.log('Added the deck slabs, columns, edge walls, parked car shapes, zig-zag ramps' + (v.lift ? ', lift tower' : '') + (v.pad ? ' and the roof pad' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic jointed toy figure',
    desc: (v) => ({ plain: 'Jointed toy figure standing with arms slightly out: a head with a neck, a torso, a pelvis block, upper and lower arms with hands, upper and lower legs with knees and flat feet.', astro: 'Jointed toy space-suit figure: a large round helmet with a flat visor, a torso with a chest pack, thick limbs with ring cuffs, boots, and a back pack with two hoses.', knight: 'Jointed toy armoured figure: a helmet with a visor slit and a plume, a tabard torso, a round shield on the left forearm, plated limbs and boots.', explorer: 'Jointed toy explorer figure: a brimmed hat, a torso with a belt, a rucksack with a bedroll, a canteen at the hip, upper and lower limbs and boots.' })[v.kind],
    vs: [['plain, 6 in', 3.4, 1.7, 6, 0, { kind: 'plain' }], ['plain, 9 in', 5, 2.4, 9, 0, { kind: 'plain' }], ['space-suit, 9 in', 5.4, 3.4, 9, 0, { kind: 'astro' }], ['armoured, 9 in', 5.2, 3, 9, 0, { kind: 'knight' }], ['explorer, 12 in', 6.6, 4, 12, 0, { kind: 'explorer' }]],
    build: (a, v) => {
      const { cx, cy, Z0, H, W } = a, u = H / 10, z = (n) => Z0 + n * u, k = v.kind, th = k === 'astro' ? 1.15 : 1, lr = u * 0.45 * th;
      a.outline('EQUIP-HIDDEN');
      for (const s of [-1, 1]) { a.box(cx + s * u * 0.9 - u * 0.5, cy - u * 0.9, Z0, cx + s * u * 0.9 + u * 0.5, cy + u * 0.4, Z0 + u * 0.4); a.tube([[cx + s * u * 0.9, cy, z(0.4)], [cx + s * u * 0.9, cy, z(2.4)], [cx + s * u * 0.8, cy, z(4.2)]], [lr, lr * 1.15, lr * 1.1], 8); sph(a, cx + s * u * 0.9, cy, z(2.4), lr * 1.2, 8, 5); if (k === 'astro') ring(a, cx + s * u * 0.9, cy, z(1.4), lr * 1.2, 0.8, 10, 4); }
      a.box(cx - u * 1.6, cy - u * 0.8, z(4.2), cx + u * 1.6, cy + u * 0.8, z(5.2)); a.box(cx - u * 1.9, cy - u * 0.9, z(5.2), cx + u * 1.9, cy + u * 0.9, z(7.6));
      if (k === 'knight') { a.box(cx - u * 1.95, cy - u * 1, z(4.4), cx + u * 1.95, cy - u * 0.6, z(6.6)); } if (k === 'explorer') { a.box(cx - u * 1.95, cy - u * 0.2, z(4.9), cx + u * 1.95, cy + u * 0.2, z(5.1)); }
      for (const s of [-1, 1]) { const sx = cx + s * u * 2.3; a.tube([[sx, cy, z(7.3)], [sx + s * u * 0.4, cy, z(5.6)], [sx + s * u * 0.5, cy, z(4.1)]], [lr * 0.9, lr, lr * 0.85], 8); sph(a, sx + s * u * 0.5, cy, z(3.9), lr * 1.1, 8, 5); if (k === 'astro') ring(a, sx + s * u * 0.45, cy, z(5), lr * 1.1, 0.8, 10, 4); }
      a.cyl(cx, cy, z(7.6), z(8.1), u * 0.5, 8);
      if (k === 'astro') { sph(a, cx, cy, z(9), u * 1.15, 14, 8); a.ell(cx, cy - u * 0.9, z(9), u * 0.8, u * 0.25, u * 0.6, 10, 6); a.box(cx - u * 1.5, cy + u * 0.9, z(5.3), cx + u * 1.5, cy + u * 1.7, z(7.5)); for (const s of [-1, 1]) a.tube([[cx + s * u * 1.1, cy + u * 0.9, z(6.5)], [cx + s * u * 1.6, cy + u * 0.5, z(7.9)]], [0.8, 0.8], 5); a.box(cx - u * 0.8, cy - u * 0.98, z(6.2), cx + u * 0.8, cy - u * 0.9, z(7)); a.rect(cx - u * 1.5, cy + u * 0.9, cx + u * 1.5, cy + u * 1.7, 'EQUIP-DETAIL'); }
      else { sph(a, cx, cy, z(8.9), u * 0.85, 12, 7); a.ell(cx, cy - u * 0.8, z(8.7), u * 0.2, u * 0.1, u * 0.1, 6, 4); }
      if (k === 'knight') { a.box(cx - u * 0.9, cy - u * 0.82, z(8.7), cx + u * 0.9, cy - u * 0.7, z(8.95)); a.cone(cx, cy, z(9.6), z(9.9), u * 0.5, 0.01, 8); a.tube([[cx, cy + u * 0.2, z(9.7)], [cx, cy + u * 0.8, z(9.5)], [cx, cy + u * 1.2, z(8.6)]], [u * 0.25, u * 0.2, u * 0.1], 6); prismY(a, Array.from({ length: 10 }, (_, j) => [cx - u * 3.2 + u * 1.1 * m.cos(2 * PI * j / 10), z(5.2) + u * 1.5 * m.sin(2 * PI * j / 10)]), cy - u * 1.3, cy - u * 1.0); }
      if (k === 'explorer') { a.cyl(cx, cy, z(9.5), z(9.8), u * 0.85, 12); a.cone(cx, cy, z(9.8), z(10), u * 1.2, 0.01, 12); a.cyl(cx, cy, z(9.35), z(9.5), u * 1.25, 14); a.box(cx - u * 1.2, cy + u * 0.9, z(4.9), cx + u * 1.2, cy + u * 1.6, z(7.6)); a.ycyl(cy + u * 0.9, cy + u * 1.6, cx, z(7.9), u * 0.4, 8); a.cyl(cx + u * 2.1, cy - u * 0.2, z(4.3), z(5.1), u * 0.35, 8); }
      a.circ(cx, cy, u * 1.9, 'EQUIP-DETAIL'); a.rect(cx - u * 1.9, cy - u * 0.9, cx + u * 1.9, cy + u * 0.9); a.log('Added the head and neck, torso, pelvis, arms with hands, legs with knees and feet, and the ' + k + ' details (plan and 3D).');
    } }),
  fam({ cat: 'toys/dolls', title: 'Generic stuffed pet toy',
    desc: (v) => ({ dog: 'Soft toy dog sitting: a round body, a round head with a short snout and nose, two long floppy ears, two front paws, back feet and a curled tail.', cat: 'Soft toy cat sitting: a pear-shaped body, a round head with a pointed ear on each side, a small nose, front paws and a long tail curling up behind.', rabbit: 'Soft toy rabbit sitting: a pear-shaped body, a round head, two very long upright ears, a small nose, front paws, large back feet and a round tail.', owl: 'Soft toy owl: an upright round body, a wide head with two large eye discs, a small beak, two tufts, two folded wings and two feet.' })[v.kind],
    vs: [['dog, 10 in', 5, 6, 10, 0, { kind: 'dog' }], ['cat, 9 in', 4.6, 6, 9, 0, { kind: 'cat' }], ['rabbit, 12 in', 4.6, 6, 12, 0, { kind: 'rabbit' }], ['owl, 8 in', 5, 4.4, 8, 0, { kind: 'owl' }]],
    build: (a, v) => {
      const { cx, cy, Z0, W, D, H } = a, z = (f) => Z0 + f * H, y = (f) => a.YF + f * D, k = v.kind; a.outline('EQUIP-HIDDEN');
      if (k === 'owl') {
        a.ell(cx, cy, z(0.4), W * 0.36, D * 0.4, H * 0.38, 14, 8); a.ell(cx, cy, z(0.78), W * 0.42, D * 0.38, H * 0.2, 14, 8); for (const s of [-1, 1]) { a.cyl(cx + s * W * 0.2, y(0.3), z(0.8), z(0.82), W * 0.15, 14); sph(a, cx + s * W * 0.2, y(0.27), z(0.81), W * 0.07, 8, 5); a.cone(cx + s * W * 0.3, cy, z(0.92), z(1.0), W * 0.07, 0.01, 6); a.ell(cx + s * W * 0.4, cy, z(0.4), 2, D * 0.22, H * 0.28, 8, 5); a.box(cx + s * W * 0.12 - W * 0.07, y(0.25), Z0, cx + s * W * 0.12 + W * 0.07, y(0.42), Z0 + H * 0.03); }
        a.cone(cx, y(0.18), z(0.7), z(0.62), W * 0.05, 0.01, 6); a.ell(cx, y(0.22), z(0.4), W * 0.2, D * 0.08, H * 0.2, 10, 6);
      } else {
        a.ell(cx, cy, z(0.28), W * 0.4, D * 0.4, H * 0.28, 14, 8); a.ell(cx, y(0.35), z(0.68), W * 0.34, D * 0.32, H * 0.2, 14, 8);
        for (const s of [-1, 1]) { a.ell(cx + s * W * 0.25, y(0.16), z(0.1), W * 0.1, D * 0.14, H * 0.08, 8, 5); a.ell(cx + s * W * 0.34, y(0.7), z(0.08), W * 0.12, D * 0.2, H * 0.07, 8, 5); sph(a, cx + s * W * 0.12, y(0.18), z(0.72), W * 0.04, 6, 4); }
        sph(a, cx, y(0.12), z(0.66), W * 0.05, 6, 4);
        if (k === 'dog') { a.ell(cx, y(0.2), z(0.62), W * 0.14, D * 0.12, H * 0.08, 8, 5); for (const s of [-1, 1]) a.ell(cx + s * W * 0.36, y(0.36), z(0.66), 2.5, D * 0.1, H * 0.16, 8, 5); a.tube([[cx, y(0.88), z(0.2)], [cx, y(0.98), z(0.3)], [cx, y(0.96), z(0.42)]], [2, 1.6, 1], 6); }
        if (k === 'cat') { for (const s of [-1, 1]) a.cone(cx + s * W * 0.22, y(0.35), z(0.82), z(0.98), W * 0.08, 0.01, 4); a.tube([[cx + W * 0.3, y(0.85), z(0.1)], [cx + W * 0.42, y(0.9), z(0.4)], [cx + W * 0.3, y(0.95), z(0.6)]], [2, 1.8, 1.2], 6); }
        if (k === 'rabbit') { for (const s of [-1, 1]) a.ell(cx + s * W * 0.14, y(0.4), z(0.9), W * 0.07, D * 0.05, H * 0.15, 8, 5); sph(a, cx, y(0.95), z(0.2), W * 0.1, 8, 5); }
      }
      a.ellp(cx, cy, W * 0.4, D * 0.4); a.log('Added the soft body, head, ears or tufts, paws or feet and tail (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ games, instruments and ride-ons
const games = [
  fam({ cat: 'toys/games', title: 'Generic toy cash register',
    desc: (v) => `Toy till: a base with a sloped key bank of ${v.rows * v.cols} round keys, a raised display screen on a post, a pulled-out cash drawer with a coin tray and ${v.coins} round coins${v.scan ? ', a flat scanner window on the right and a card reader on a short stalk' : ''}.`,
    vs: [['basic, 8 in', 7, 8, 6, 0, { rows: 3, cols: 4, coins: 4 }], ['with scanner, 10 in', 10, 10, 7, 0, { rows: 3, cols: 5, coins: 6, scan: true }], ['with card reader, 12 in', 12, 11, 8, 0, { rows: 4, cols: 5, coins: 8, scan: true }], ['large, 14 in', 14, 13, 9.5, 0, { rows: 4, cols: 6, coins: 10, scan: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, z = (f) => Z0 + f * H, bx1 = v.scan ? cx + W * 0.2 : X1;
      a.outline('EQUIP-HIDDEN'); a.box(X0, y(0.24), Z0, bx1, YB, z(0.3)); prismX(a, [[y(0.28), z(0.3)], [y(0.7), z(0.3)], [y(0.7), z(0.5)]], X0, bx1); a.box(X0, y(0.7), z(0.3), bx1, YB, z(0.52));
      a.box(X0 + W * 0.1, y(0.82), z(0.52), bx1 - W * 0.1, y(0.92), z(0.92)); a.frame(X0 + W * 0.1 + 2, z(0.62), bx1 - W * 0.1 - 2, z(0.88), y(0.82) - 1.2, y(0.82), 2); a.box(cx - W * 0.1, y(0.86), z(0.52), cx + W * 0.1, y(0.9), z(0.6));
      const kw = (bx1 - X0 - W * 0.12) / v.cols, ks = m.min(kw * 0.34, D * 0.05); for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) { const f = 0.34 + (r / v.rows) * 0.3, yy = y(f), zz = z(0.3) + (y(f) - y(0.28)) / (y(0.7) - y(0.28)) * (z(0.5) - z(0.3)); a.cyl(X0 + W * 0.06 + kw * (c + 0.5), yy, zz, zz + 2.2, ks, 8); }
      a.box(X0 + 2, y(0.0), z(0.04), bx1 - 2, y(0.26), z(0.1)); a.box(X0 + 2, YF, z(0.04), bx1 - 2, YF + 3, z(0.18)); a.box(X0 + 2, y(0.0), z(0.1), X0 + 5, y(0.26), z(0.13)); a.box(bx1 - 5, y(0.0), z(0.1), bx1 - 2, y(0.26), z(0.13));
      for (let i = 0; i < v.coins; i++) { const col = i % 4, row = m.floor(i / 4); a.cyl(X0 + (bx1 - X0) * (0.2 + col * 0.2), y(0.05 + row * 0.1), z(0.1), z(0.1) + 1.2, m.min(D * 0.035, 7), 10); }
      if (v.scan) { const sx = bx1 + 1; a.box(sx, y(0.3), Z0, X1, y(0.95), z(0.18)); a.box(sx + 3, y(0.4), z(0.18), X1 - 3, y(0.85), z(0.2)); a.rect(sx, y(0.3), X1, y(0.95), 'EQUIP'); a.tube([[sx + 6, y(0.2), z(0.3)], [sx + 6, y(0.2), z(0.42)], [sx + 12, y(0.14), z(0.46)]], [1.8, 1.8, 1.8], 6); a.box(sx + 6, y(0.1), z(0.46), sx + 20, y(0.22), z(0.52)); }
      a.rect(X0, y(0.24), bx1, YB); a.rect(X0, YF, bx1, y(0.26), 'EQUIP-DETAIL'); a.log('Added the base, sloped key bank with keys, the display on its post, the open cash drawer with coins' + (v.scan ? ' and the scanner and card reader' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic backgammon board set',
    desc: (v) => `Open backgammon board, ${v.w} in wide: a flat board with a raised edge and a centre bar, twenty-four triangular points in two rows, thirty round checkers stacked in the starting positions, two dice and a doubling cube.`,
    vs: [['10 in travel size', 10, 7.2, 0.9, 0, { w: 10 }], ['14 in', 14, 10, 1.1, 0, { w: 14 }], ['18 in', 18, 13, 1.3, 0, { w: 18 }], ['22 in', 22, 16, 1.5, 0, { w: 22 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, bt = H * 0.3, ed = W * 0.035, bar = W * 0.05, pw = (W - 2 * ed - bar) / 12, ph = (D - 2 * ed) * 0.4, ch = H * 0.12;
      a.box(X0, YF, Z0, X1, YB, Z0 + bt); a.box(X0, YF, Z0 + bt, X1, YF + ed, Z0 + H * 0.55); a.box(X0, YB - ed, Z0 + bt, X1, YB, Z0 + H * 0.55); a.box(X0, YF, Z0 + bt, X0 + ed, YB, Z0 + H * 0.55); a.box(X1 - ed, YF, Z0 + bt, X1, YB, Z0 + H * 0.55); a.box(cx - bar / 2, YF + ed, Z0 + bt, cx + bar / 2, YB - ed, Z0 + H * 0.5); a.outline();
      const px = (i) => i < 6 ? X1 - ed - pw * (i + 0.5) : i < 12 ? cx - bar / 2 - pw * (i - 6 + 0.5) : i < 18 ? X0 + ed + pw * (i - 12 + 0.5) : cx + bar / 2 + pw * (i - 18 + 0.5), bot = (i) => i < 12;
      for (let i = 0; i < 24; i++) { const x = px(i), base = bot(i) ? YF + ed : YB - ed, tip = bot(i) ? base + ph : base - ph; a.prism([[x - pw * 0.46, base], [x + pw * 0.46, base], [x, tip]], Z0 + bt, Z0 + bt + 0.8); a.poly([[x - pw * 0.46, base], [x + pw * 0.46, base], [x, tip]], 'EQUIP-DETAIL'); }
      const stacks = [[0, 2, 1], [11, 5, 1], [16, 3, 1], [18, 5, 1], [23, 2, 0], [12, 5, 0], [7, 3, 0], [5, 5, 0]];
      for (const [i, n, c] of stacks) for (let k = 0; k < n; k++) { const x = px(i), base = bot(i) ? YF + ed : YB - ed, r = pw * 0.42, y = base + (bot(i) ? 1 : -1) * (r + k * r * 2 * 1.02); a.cyl(x, y, Z0 + bt + 0.8, Z0 + bt + 0.8 + ch, r, 12); if (k === n - 1) a.circ(x, y, r, 'EQUIP-DETAIL'); }
      const ds = pw * 0.5; for (const [dx, dy] of [[0.25, 0], [0.45, 0.2]]) a.box(cx + W * dx - ds / 2, a.cy + D * dy - ds / 2, Z0 + bt + 0.8, cx + W * dx + ds / 2, a.cy + D * dy + ds / 2, Z0 + bt + 0.8 + ds); a.box(cx - bar / 2 - 1, a.cy - ds / 2, Z0 + H * 0.5, cx + bar / 2 + 1, a.cy + ds / 2, Z0 + H * 0.5 + ds * 0.7);
      a.log('Added the board with edge and bar, the twenty-four points, the checker stacks, dice and doubling cube (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic seed-and-pit board game',
    desc: (v) => `Two-row pit board: an oval-ended wooden body with ${v.n} round pits per row, each ringed by a raised lip, a larger store pit at each end, and loose round seeds (four in each small pit).`,
    vs: [['4 pits per row, 10 in', 10, 4, 1.2, 0, { n: 4 }], ['6 pits per row, 14 in', 14, 5, 1.4, 0, { n: 6 }], ['6 pits per row, 18 in', 18, 6.2, 1.6, 0, { n: 6 }], ['7 pits per row, 22 in', 22, 6.8, 1.8, 0, { n: 7 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, bt = H * 0.6, er = D / 2, pr = m.min((W - 2 * er) / (v.n * 2.4), D * 0.22);
      a.box(X0 + er, YF, Z0, X1 - er, YB, Z0 + bt); for (const s of [-1, 1]) a.cyl(cx + s * (W / 2 - er), cy, Z0, Z0 + bt, er, 20); a.rect(X0 + er, YF, X1 - er, YB); a.arc(X0 + er, cy, er, 90, 270, 'EQUIP'); a.arc(X1 - er, cy, er, -90, 90, 'EQUIP');
      const span = W - 2 * er * 1.0, sw = span / v.n;
      for (const s of [-1, 1]) { ring(a, cx + s * (W / 2 - er), cy, Z0 + bt, er * 0.62, 1, 18, 4); a.ell(cx + s * (W / 2 - er), cy, Z0 + bt, er * 0.52, er * 0.52, 0.6, 12, 4); a.circ(cx + s * (W / 2 - er), cy, er * 0.62, 'EQUIP-DETAIL'); }
      for (let i = 0; i < v.n; i++) for (const yy of [cy - D * 0.22, cy + D * 0.22]) { const x = cx - span / 2 + sw * (i + 0.5); ring(a, x, yy, Z0 + bt, pr, 0.9, 14, 4); a.circ(x, yy, pr, 'EQUIP-DETAIL'); for (let k = 0; k < 4; k++) { const t = PI / 2 * k + 0.5; sph(a, x + pr * 0.4 * m.cos(t), yy + pr * 0.4 * m.sin(t), Z0 + bt + 1.5, pr * 0.22, 6, 4); } }
      a.log('Added the oval-ended body, the ringed pits in two rows, the end stores and the seeds (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toy pogo stick',
    desc: (v) => `Spring jumping stick for children, ${v.h} in tall: a rubber foot on a lower rod, a coil spring over the rod, an outer tube, two foot pegs on a bracket, a long stem and a crossbar handlebar with round grips.`,
    vs: [['30 in', 14, 8, 30, 0, { h: 30 }], ['36 in', 16, 9, 36, 0, { h: 36 }], ['42 in', 18, 10, 42, 0, { h: 42 }]],
    build: (a, v) => {
      const { cx, cy, Z0, W, D, H } = a, z = (f) => Z0 + f * H, r = D * 0.06;
      a.cone(cx, cy, Z0, Z0 + H * 0.04, r * 1.7, r * 1.1, 12); a.cyl(cx, cy, Z0 + H * 0.04, z(0.3), r * 0.55, 8);
      const pts = []; for (let i = 0; i <= 44; i++) { const t = i / 44, th = t * 2 * PI * 7; pts.push([cx + r * 1.3 * m.cos(th), cy + r * 1.3 * m.sin(th), z(0.08) + t * (z(0.3) - z(0.08))]); } a.tube(pts, pts.map(() => r * 0.2), 4);
      a.cyl(cx, cy, z(0.3), z(0.78), r * 1.1, 12); a.cyl(cx, cy, z(0.3), z(0.32), r * 1.5, 12); a.cyl(cx, cy, z(0.78), z(0.8), r * 1.4, 12);
      a.box(cx - r * 1.2, cy - r * 1.2, z(0.42), cx + r * 1.2, cy + r * 1.2, z(0.45)); for (const s of [-1, 1]) { a.tube([[cx + s * r * 1.2, cy, z(0.435)], [cx + s * W * 0.34, cy, z(0.435)]], [r * 0.25, r * 0.25], 6); a.xcyl(cx + s * W * 0.3 - (s > 0 ? 0 : -1) * 0, cx + s * W * 0.44, cy, z(0.435), r * 0.45, 8); }
      a.cyl(cx, cy, z(0.8), z(0.94), r * 0.55, 8); a.xcyl(cx - W * 0.46, cx + W * 0.46, cy, z(0.95), r * 0.4, 8); for (const s of [-1, 1]) a.xcyl(cx + s * W * 0.34, cx + s * W * 0.5, cy, z(0.95), r * 0.62, 10);
      a.circ(cx, cy, r * 1.7); a.line(cx - W * 0.5, cy, cx + W * 0.5, cy, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 1.1, 'EQUIP-DETAIL'); a.log('Added the rubber foot, spring, outer tube, foot pegs, stem and handlebar with grips (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toddler seesaw',
    desc: (v) => `Toddler seesaw, ${v.l} in long: a long plank pivoting on a central A-frame, a seat with a low backrest and a grab handle at each end${v.spring ? ', and two ground springs under the ends instead of a free pivot' : ''}, with end bumper pads.`,
    vs: [['36 in', 36, 12, 16, 0, { l: 36 }], ['48 in', 48, 14, 18, 0, { l: 48 }], ['60 in', 60, 16, 20, 0, { l: 60 }], ['72 in with end springs', 72, 18, 24, 0, { l: 72, spring: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, pz = Z0 + H * 0.28, pt = H * 0.05, pw0 = D * 0.5; a.outline('EQUIP-HIDDEN');
      a.box(X0, cy - pw0 / 2, pz, X1, cy + pw0 / 2, pz + pt); a.rect(X0, cy - pw0 / 2, X1, cy + pw0 / 2);
      if (v.spring) for (const s of [-1, 1]) { const x = cx + s * W * 0.4, pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, th = t * 2 * PI * 5; pts.push([x + D * 0.12 * m.cos(th), cy + D * 0.12 * m.sin(th), Z0 + 3 + t * (pz - Z0 - 3)]); } a.tube(pts, pts.map(() => 1.4), 4); a.box(x - D * 0.18, cy - D * 0.18, Z0, x + D * 0.18, cy + D * 0.18, Z0 + 3); }
      else for (const s of [-1, 1]) { const ty = cy + s * D * 0.42; a.tube([[cx, ty, pz], [cx - W * 0.03, ty + s * D * 0.08, Z0 + 2]], [2.4, 2.4], 6); a.tube([[cx, ty, pz], [cx + W * 0.03, ty + s * D * 0.08, Z0 + 2]], [2.4, 2.4], 6); a.xcyl(cx - W * 0.05, cx + W * 0.05, ty + s * D * 0.08, Z0 + 2, 2, 6); }
      if (!v.spring) a.ycyl(cy - D * 0.42, cy + D * 0.42, cx, pz - 2, 2.2, 8);
      for (const s of [-1, 1]) { const x = cx + s * W * 0.38; a.box(x - W * 0.05, cy - pw0 * 0.4, pz + pt, x + W * 0.05, cy + pw0 * 0.4, pz + pt + H * 0.08); a.box(x + s * W * 0.05 - (s > 0 ? 2 : 0), cy - pw0 * 0.4, pz + pt, x + s * W * 0.05 + (s > 0 ? 0 : 2), cy + pw0 * 0.4, pz + pt + H * 0.26); const hx = x - s * W * 0.1; a.cyl(hx, cy, pz + pt, Z1 - 4, 1.6, 6); a.xcyl(hx - 0, hx, cy, Z1 - 4, 0.01, 4); a.ycyl(cy - pw0 * 0.3, cy + pw0 * 0.3, hx, Z1 - 3, 1.8, 8); a.box(X0 + (s < 0 ? 0 : W - 8), cy - pw0 * 0.5, pz - 3, X0 + (s < 0 ? 8 : W), cy + pw0 * 0.5, pz); }
      for (const s of [-1, 1]) { const x = cx + s * W * 0.38; a.ell(x, cy, pz + pt + H * 0.095, W * 0.045, pw0 * 0.36, H * 0.03, 12, 5); for (const dx of [-1, 1]) for (const dy of [-1, 1]) a.cyl(x + dx * W * 0.035, cy + dy * pw0 * 0.3, pz + pt, pz + pt + 1.4, 1.4, 8); for (const dy of [-1, 1]) a.tube([[x - s * W * 0.14, cy + dy * pw0 * 0.3, pz + pt], [x - s * W * 0.14, cy + dy * pw0 * 0.3, pz + pt + H * 0.04]], [1.1, 1.1], 6); a.xcyl(x - s * W * 0.16, x - s * W * 0.08, cy, pz + pt + 2, 1.6, 8); }
      a.line(cx, cy - pw0 / 2, cx, cy + pw0 / 2, 'EQUIP-DETAIL'); a.log('Added the plank, the A-frame pivot' + (v.spring ? ' replaced by ground springs' : '') + ', two seats with backrests, grab handles and end pads (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toy drum kit',
    desc: (v) => `Drum kit for children with ${v.n}: a front-facing bass drum on legs, a snare on a stand, ${v.toms ? v.toms + ' tom drums on arms over the bass drum, ' : ''}${v.floor ? 'a floor tom on three legs, ' : ''}a hi-hat of two cymbals on a stand${v.crash ? ', ' + v.crash + ' crash cymbal' + (v.crash > 1 ? 's' : '') + ' on stands' : ''} and a round stool with three legs.`,
    vs: [['3 pieces, 18 in', 18, 16, 20, 0, { n: 'three pieces', toms: 0, floor: false, crash: 0 }], ['5 pieces, 26 in', 26, 24, 24, 0, { n: 'five pieces', toms: 2, floor: true, crash: 1 }], ['7 pieces, 34 in', 34, 30, 28, 0, { n: 'seven pieces', toms: 3, floor: true, crash: 2 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, z = (f) => Z0 + f * H, kr = H * 0.25, ky = y(0.5), kz = z(0.28);
      a.outline('EQUIP-HIDDEN'); a.ycyl(ky - D * 0.12, ky + D * 0.12, cx, kz, kr, 20); a.ycyl(ky - D * 0.125, ky - D * 0.12, cx, kz, kr * 1.05, 20); a.ycyl(ky + D * 0.12, ky + D * 0.125, cx, kz, kr * 1.05, 20); for (const s of [-1, 1]) a.tube([[cx + s * kr * 0.9, ky - D * 0.08, kz - kr * 0.8], [cx + s * kr * 1.25, ky - D * 0.14, Z0 + 1]], [1.4, 1.4], 5); a.circ(cx, ky, kr, 'EQUIP-DETAIL');
      const stand = (x, yy, top, r, ty = 'cymbal') => { a.cyl(x, yy, Z0, top, 1.2, 6); for (let i = 0; i < 3; i++) { const t = 2 * PI * i / 3 + 0.5; a.tube([[x, yy, z(0.1)], [x + W * 0.05 * m.cos(t), yy + W * 0.05 * m.sin(t), Z0 + 1]], [0.8, 0.8], 4); } if (r) { a.cone(x, yy, top, top + H * 0.02, r, r * 0.2, 14); a.circ(x, yy, r, 'EQUIP-DETAIL'); } };
      stand(cx - W * 0.36, y(0.3), z(0.62), W * 0.085); a.cone(cx - W * 0.36, y(0.3), z(0.65), z(0.67), W * 0.085, W * 0.02, 14);
      const sx = cx - W * 0.2, sy = y(0.68); a.cyl(sx, sy, z(0.38), z(0.38) + H * 0.1, W * 0.1, 16); a.cyl(sx, sy, Z0, z(0.38), 1.2, 6); for (let i = 0; i < 3; i++) { const t = 2 * PI * i / 3; a.tube([[sx, sy, z(0.14)], [sx + W * 0.07 * m.cos(t), sy + W * 0.07 * m.sin(t), Z0 + 1]], [0.8, 0.8], 4); } a.circ(sx, sy, W * 0.1, 'EQUIP-DETAIL');
      const tn = v.toms; for (let i = 0; i < tn; i++) { const tx = cx + (i - (tn - 1) / 2) * W * 0.16, tr = W * 0.07; a.tube([[tx, ky, kz + kr], [tx, ky - D * 0.02, z(0.62)]], [1.2, 1.2], 5); a.cyl(tx, ky - D * 0.02, z(0.62), z(0.62) + H * 0.1, tr, 16); a.circ(tx, ky - D * 0.02, tr, 'EQUIP-DETAIL'); }
      if (v.floor) { const fx = cx + W * 0.28, fy = y(0.55); a.cyl(fx, fy, z(0.3), z(0.3) + H * 0.14, W * 0.1, 16); for (let i = 0; i < 3; i++) { const t = 2 * PI * i / 3 + 0.4; a.tube([[fx + W * 0.08 * m.cos(t), fy + W * 0.08 * m.sin(t), z(0.3)], [fx + W * 0.1 * m.cos(t), fy + W * 0.1 * m.sin(t), Z0 + 1]], [0.9, 0.9], 4); } a.circ(fx, fy, W * 0.1, 'EQUIP-DETAIL'); }
      for (let i = 0; i < v.crash; i++) stand(i ? cx + W * 0.34 : cx - W * 0.1, y(i ? 0.82 : 0.86), z(0.88 + (i ? 0.04 : 0)), W * 0.09);
      const stx = cx + W * 0.08, sty = y(0.84 - (v.crash ? 0.0 : 0)); if (v.crash < 1) { a.cyl(stx, sty, z(0.2), z(0.26), W * 0.08, 14); for (let i = 0; i < 3; i++) { const t = 2 * PI * i / 3; a.tube([[stx, sty, z(0.2)], [stx + W * 0.07 * m.cos(t), sty + W * 0.07 * m.sin(t), Z0 + 1]], [0.8, 0.8], 4); } }
      a.log('Added the bass drum on legs, snare, toms, floor tom, hi-hat, crash cymbals and the stool as the kit size needs (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toddler slide and climber',
    desc: (v) => `Toddler play slide, ${v.h} in high: a square platform on four legs, a ladder with rungs at the back, a sloped chute with side rails running down to the front, platform guard rails${v.canopy ? ' and a canopy roof on four posts' : ''}.`,
    vs: [['30 in', 14, 40, 30, 0, { h: 30 }], ['40 in', 18, 52, 40, 0, { h: 40 }], ['52 in', 22, 66, 52, 0, { h: 52 }], ['60 in with canopy', 26, 78, 72, 0, { h: 60, canopy: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, ph = (v.canopy ? H * 0.8 : H) * 0.78, pd = D * 0.3, pz = Z0 + ph, t = 4, y0 = YB - pd;
      a.outline('EQUIP-HIDDEN'); a.box(X0, y0, pz - t, X1, YB, pz);
      for (const x of [X0 + 3, X1 - 3]) for (const yy of [y0 + 3, YB - 3]) a.cyl(x, yy, Z0, pz - t, 2.6, 8);
      for (const x of [X0 + 3, X1 - 3]) a.ycyl(y0 + 3, YB - 3, x, Z0 + ph * 0.3, 1.2, 5);
      for (const s of [-1, 1]) { const x = s > 0 ? X1 - 1.5 : X0 + 1.5; a.cyl(x, y0 + 2, pz, pz + H * 0.14, 1, 5); a.cyl(x, YB - 2, pz, pz + H * 0.14, 1, 5); a.ycyl(y0 + 2, YB - 2, x, pz + H * 0.14, 1.1, 6); a.ycyl(y0 + 2, YB - 2, x, pz + H * 0.07, 0.9, 5); }
      a.box(X0, YB - 2, pz, X1, YB, pz + H * 0.14); const cw = W * 0.8, sl = [[y0, pz - t], [YF, Z0 + 5], [YF, Z0 + 5 + t], [y0, pz]];
      prismX(a, sl, cx - cw / 2, cx + cw / 2); for (const s of [-1, 1]) prismX(a, [[y0, pz], [YF, Z0 + 5 + t], [YF, Z0 + 5 + t + H * 0.07], [y0, pz + H * 0.09]], s > 0 ? cx + cw / 2 - 2 : cx - cw / 2, s > 0 ? cx + cw / 2 : cx - cw / 2 + 2);
      prismX(a, [[YF, Z0 + 5 + t], [YF + 8, Z0 + 5 + t], [YF + 8, Z0 + 3], [YF, Z0 + 3]], cx - cw / 2, cx + cw / 2);
      const lx0 = cx - W * 0.3, lx1 = cx + W * 0.3, lyb = YB + 0, ly1 = YB - 1; for (const x of [lx0, lx1]) a.tube([[x, ly1, pz - 2], [x, YB - 0.01 - 0, Z0 + 1]], [1.4, 1.4], 6);
      const nr = m.max(3, m.round(ph / 30)); for (let i = 1; i <= nr; i++) { const zz = Z0 + (ph - 4) * i / (nr + 0.4); a.xcyl(lx0, lx1, YB - 1.5, zz, 1, 5); }
      if (v.canopy) { const rz = Z1 - 4; for (const x of [X0 + 2, X1 - 2]) for (const yy of [y0 + 2, YB - 2]) a.cyl(x, yy, pz, rz, 1.4, 6); prismX(a, [[y0 - 3, rz], [(y0 + YB) / 2, Z1], [YB + 0, rz]], X0 - 0, X1); }
      a.rect(cx - cw / 2, YF, cx + cw / 2, y0, 'EQUIP-DETAIL'); a.rect(X0, y0, X1, YB); a.log('Added the platform with legs and guard rails, the ladder, the sloped chute with rails' + (v.canopy ? ' and the canopy' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toy basketball hoop on stand',
    desc: (v) => `Adjustable basketball set for children, ${v.h} in tall: a weighted base box on two small wheels, a round pole, a sliding height collar, a rectangular backboard with a target frame, a rim ring with fourteen net strands and a net bottom ring.`,
    vs: [['36 in', 20, 22, 36, 0, { h: 36 }], ['48 in', 24, 26, 48, 0, { h: 48 }], ['60 in', 28, 30, 60, 0, { h: 60 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bh = H * 0.08, px = cx, py = YB - D * 0.18, z = (f) => Z0 + f * H, bw = W * 0.9, bz0 = z(0.84), bz1 = Z1 - 1;
      a.box(cx - W * 0.4, YB - D * 0.5, Z0 + 4, cx + W * 0.4, YB, Z0 + 4 + bh); a.outline('EQUIP-HIDDEN'); for (const s of [-1, 1]) tw(a, cx + s * W * 0.4, YB - D * 0.08, 4, 3, Z0 + 4);
      a.cyl(px, py, Z0 + 4 + bh, bz0, W * 0.045, 12); a.cyl(px, py, z(0.5), z(0.56), W * 0.065, 12); a.box(px - 2, py - W * 0.06 - 2, z(0.54), px + 2, py - W * 0.06, z(0.56));
      a.tube([[px, py - W * 0.045, bz0 - 2], [px, py - D * 0.12, bz0 - 2]], [W * 0.03, W * 0.03], 8); a.box(cx - bw / 2, py - D * 0.12 - 3, bz0, cx + bw / 2, py - D * 0.12, bz1); a.frame(cx - bw * 0.22, bz0 + (bz1 - bz0) * 0.1, cx + bw * 0.22, bz0 + (bz1 - bz0) * 0.5, py - D * 0.12 - 5, py - D * 0.12 - 3, 1.4);
      const ry = py - D * 0.12 - 3 - W * 0.25 - 4, rz = bz0 + (bz1 - bz0) * 0.12, rr = W * 0.24; a.box(cx - 2, ry + rr, rz - 1, cx + 2, py - D * 0.12 - 3, rz + 1); ring(a, cx, ry, rz, rr, 1.1, 18, 4);
      for (let i = 0; i < 14; i++) { const t = 2 * PI * i / 14; a.tube([[cx + rr * m.cos(t), ry + rr * m.sin(t), rz], [cx + rr * 0.62 * m.cos(t), ry + rr * 0.62 * m.sin(t), rz - H * 0.1]], [0.4, 0.4], 3); } ring(a, cx, ry, rz - H * 0.1, rr * 0.62, 0.5, 14, 3);
      a.rect(cx - W * 0.4, YB - D * 0.5, cx + W * 0.4, YB); a.circ(cx, ry, rr, 'EQUIP-DETAIL'); a.rect(cx - bw / 2, py - D * 0.12 - 3, cx + bw / 2, py - D * 0.12);
      a.log('Added the base with wheels, pole with height collar, backboard with target frame, rim and net (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic toddler swing frame',
    desc: (v) => `Toddler swing frame, ${v.w} in wide: two A-frame leg pairs joined by a top bar and a low stretcher${v.n > 0 ? `, with ${v.n} hanging seat${v.n > 1 ? 's' : ''} on paired chains` : ''}${v.bucket ? ', one of them a deep bucket seat with leg openings and a front bar' : ''}.`,
    vs: [['single seat, 30 in', 30, 36, 40, 0, { n: 1 }], ['two seats, 48 in', 48, 40, 48, 0, { n: 2 }], ['two seats with a bucket seat, 54 in', 54, 40, 50, 0, { n: 2, bucket: true }], ['three seats, 72 in', 72, 44, 52, 0, { n: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, tr = H * 0.012 + 1.6, top = Z1 - 2; a.outline('EQUIP-HIDDEN');
      for (const x of [X0 + 6, X1 - 6]) { for (const s of [-1, 1]) a.tube([[x, cy + s * D * 0.46, Z0], [x, cy, top]], [tr, tr], 8); a.ycyl(cy - D * 0.46, cy + D * 0.46, x, Z0 + 2, tr * 0.7, 6); a.ycyl(cy - D * 0.3, cy + D * 0.3, x, Z0 + H * 0.28, tr * 0.6, 6); }
      a.xcyl(X0, X1, cy, top, tr * 1.3, 10); a.rect(X0, YF, X0 + 12, YB); a.rect(X1 - 12, YF, X1, YB); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL');
      const n = v.n, sw = W * 0.9 / n; for (let i = 0; i < n; i++) {
        const x = X0 + W * 0.05 + sw * (i + 0.5), bk = v.bucket && i === 0, sz = Z0 + H * 0.3, sx = m.min(sw * 0.56, 7 * IN * 0.9) / 2;
        for (const s of [-1, 1]) { const cxl = x + s * sx * 0.9, zb = sz + (bk ? H * 0.12 : 2), nl = 7, lh = (top - zb) / nl; for (let q = 0; q < nl; q++) { const zz = zb + lh * (q + 0.5), pts = []; for (let j = 0; j <= 8; j++) { const t = 2 * PI * j / 8; pts.push(q % 2 ? [cxl + lh * 0.3 * m.cos(t), cy, zz + lh * 0.55 * m.sin(t)] : [cxl, cy + lh * 0.3 * m.cos(t), zz + lh * 0.55 * m.sin(t)]); } a.tube(pts, pts.map(() => 0.55), 4); } }
        if (bk) { a.box(x - sx, cy - D * 0.13, sz, x + sx, cy + D * 0.13, sz + 2); a.box(x - sx, cy + D * 0.1, sz, x + sx, cy + D * 0.13, sz + H * 0.14); for (const s of [-1, 1]) a.box(x + s * sx - (s > 0 ? 2 : 0), cy - D * 0.13, sz, x + s * sx + (s > 0 ? 0 : 2), cy + D * 0.13, sz + H * 0.12); a.box(x - sx, cy - D * 0.14, sz, x + sx, cy - D * 0.11, sz + H * 0.14); a.box(x - sx, cy - D * 0.12, sz + H * 0.13, x + sx, cy - D * 0.1, sz + H * 0.14); a.rect(x - sx, cy - D * 0.14, x + sx, cy + D * 0.13); }
        else { a.box(x - sx, cy - D * 0.07, sz, x + sx, cy + D * 0.07, sz + 3); a.rect(x - sx, cy - D * 0.07, x + sx, cy + D * 0.07); }
      }
      a.log('Added the A-frame legs, top bar, stretchers and the hanging seats on chains (plan and 3D).');
    } }),
  fam({ cat: 'toys/games', title: 'Generic ride-on animal toy',
    desc: (v) => ({ elephant: 'Toddler ride-on elephant: a rounded body with a flat saddle seat, a head with a curved trunk, two large ears, short tusks, a handle bar behind the head and four small wheels on two axles.', duck: 'Toddler ride-on duck: an egg-shaped body with a saddle seat, a neck and round head with a flat beak, two wing bumps, a tail tuft, a handle bar and four small wheels on two axles.', dog: 'Toddler ride-on dog: a long body with a saddle seat, a head with a snout and nose, two floppy ears, a curled tail, a handle bar and four small wheels on two axles.', ladybird: 'Toddler ride-on ladybird-style bug: a domed round shell with dots and a centre line, a seat on top, a small round head with two antennae, a handle bar and four small wheels on two axles.' })[v.kind],
    vs: [['elephant, 20 in', 12, 20, 15, 0, { kind: 'elephant' }], ['duck, 18 in', 11, 18, 16, 0, { kind: 'duck' }], ['dog, 22 in', 11, 22, 15, 0, { kind: 'dog' }], ['ladybird, 18 in', 14, 18, 12, 0, { kind: 'ladybird' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, y = (f) => YF + f * D, z = (f) => Z0 + f * H, R = H * 0.1, k = v.kind;
      a.outline('EQUIP-HIDDEN'); for (const f of [0.3, 0.74]) { a.xcyl(cx - W * 0.4, cx + W * 0.4, y(f), Z0 + R, 1.6, 6); for (const s of [-1, 1]) tw(a, cx + s * W * 0.42, y(f), R, W * 0.1); }
      const bz = z(0.4), bl = k === 'dog' ? 0.38 : 0.3;
      if (k === 'ladybird') { a.ell(cx, y(0.55), bz, W * 0.42, D * 0.38, H * 0.3, 16, 8); a.ycyl(y(0.2), y(0.9), cx, z(0.7), 0.5, 4); for (const [dx, f] of [[-0.18, 0.4], [0.2, 0.46], [-0.2, 0.7], [0.18, 0.75], [0, 0.58]]) sph(a, cx + dx * W, y(f), z(0.62 + (dx === 0 ? 0.06 : 0)), W * 0.05, 6, 4); a.ell(cx, y(0.58), z(0.7), W * 0.17, D * 0.14, H * 0.06, 10, 5); sph(a, cx, y(0.12), z(0.5), W * 0.15, 10, 6); for (const s of [-1, 1]) a.tube([[cx + s * W * 0.06, y(0.08), z(0.6)], [cx + s * W * 0.12, y(0.02), z(0.78)]], [0.6, 0.6], 4); }
      else {
        a.ell(cx, y(0.58), bz, W * 0.34, D * bl, H * 0.22, 14, 8); a.ell(cx, y(0.62), bz + H * 0.2, W * 0.2, D * 0.12, H * 0.05, 10, 5);
        if (k === 'elephant') { a.ell(cx, y(0.2), z(0.55), W * 0.3, D * 0.12, H * 0.25, 12, 7); a.tube([[cx, y(0.1), z(0.55)], [cx, y(0.04), z(0.36)], [cx + 2, y(0.06), z(0.22)]], [W * 0.1, W * 0.07, W * 0.05], 8); for (const s of [-1, 1]) { a.ell(cx + s * W * 0.4, y(0.28), z(0.6), 2.4, D * 0.1, H * 0.2, 8, 5); a.cone(cx + s * W * 0.12, y(0.1), z(0.46), z(0.4), 2, 0.5, 5); } a.tube([[cx, y(0.9), z(0.45)], [cx, y(0.98), z(0.32)]], [1.6, 0.8], 5); }
        if (k === 'duck') { a.tube([[cx, y(0.3), z(0.5)], [cx, y(0.2), z(0.72)], [cx, y(0.16), z(0.86)]], [W * 0.14, W * 0.1, W * 0.1], 8); sph(a, cx, y(0.14), z(0.88), W * 0.18, 10, 6); a.ell(cx, y(0.04), z(0.84), W * 0.15, D * 0.07, H * 0.025, 8, 4); for (const s of [-1, 1]) { a.ell(cx + s * W * 0.34, y(0.6), z(0.5), 2.2, D * 0.18, H * 0.13, 8, 5); sph(a, cx + s * W * 0.1, y(0.1), z(0.92), 1.8, 5, 4); } a.cone(cx, y(0.96), z(0.46), z(0.6), W * 0.1, 0.01, 6); }
        if (k === 'dog') { a.ell(cx, y(0.18), z(0.68), W * 0.24, D * 0.1, H * 0.2, 10, 6); a.ell(cx, y(0.07), z(0.62), W * 0.12, D * 0.05, H * 0.08, 8, 5); sph(a, cx, y(0.02) + 3, z(0.64), 2, 5, 4); for (const s of [-1, 1]) a.ell(cx + s * W * 0.3, y(0.2), z(0.66), 2.2, D * 0.07, H * 0.15, 8, 5); a.tube([[cx, y(0.92), z(0.45)], [cx, y(0.99), z(0.58)], [cx, y(0.96), z(0.7)]], [1.6, 1.4, 1], 5); }
      }
      const hz = z(0.95); a.cyl(cx, y(0.34), bz, hz - 2, 1.2, 6); a.xcyl(cx - W * 0.3, cx + W * 0.3, y(0.34), hz, 1.2, 6); for (const s of [-1, 1]) a.xcyl(cx + s * W * 0.2, cx + s * W * 0.32, y(0.34), hz, 2, 8);
      a.ellp(cx, y(0.55), W * 0.34, D * 0.34); a.log('Added the body, head and features, saddle seat, handle bar and four small wheels on two axles (plan and 3D).');
    } }),
];
export default [...blocks, ...vehicles, ...dolls, ...games];
