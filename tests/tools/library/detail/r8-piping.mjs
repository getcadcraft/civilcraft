/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, piping: 88 more fittings, valves, supports, spools and skids. Original geometry by type and size class; no maker, model or standard. */
import { fam, Acc } from './r4-kit.mjs';

const IN = 25.4, m = Math, TAU = m.PI * 2;
const R1 = (n) => m.round(n * 10) / 10;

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
const AXF = { x: (p, q, w) => [w, p, q], y: (p, q, w) => [p, w, q], z: (p, q, w) => [p, q, w] };
/** an annulus (or tapered ring) about the axis ax ('x','y','z') through (p, q): inner r0, outer rA at w0 and rB at w1 */
function ring(a, ax, p, q, r0, rA, w0, w1, rB = rA, seg = 24) {
  if (w0 > w1) { [w0, w1] = [w1, w0]; [rA, rB] = [rB, rA]; }
  const f = AXF[ax], flip = ax === 'y';
  const P = (r, k, w) => { const th = (k / seg) * TAU; return f(p + r * m.cos(th), q + r * m.sin(th), w); };
  const T = (A, B, C) => a.t.push(flip ? [A, C, B] : [A, B, C]);
  for (let k = 0; k < seg; k++) {
    const k2 = k + 1;
    T(P(rA, k, w0), P(rA, k2, w0), P(rB, k2, w1)); T(P(rA, k, w0), P(rB, k2, w1), P(rB, k, w1));
    T(P(r0, k, w0), P(r0, k2, w1), P(r0, k2, w0)); T(P(r0, k, w0), P(r0, k, w1), P(r0, k2, w1));
    T(P(r0, k, w1), P(rB, k, w1), P(rB, k2, w1)); T(P(r0, k, w1), P(rB, k2, w1), P(r0, k2, w1));
    T(P(r0, k, w0), P(rA, k2, w0), P(rA, k, w0)); T(P(r0, k, w0), P(r0, k2, w0), P(rA, k2, w0));
  }
  return a;
}
/** a solid cylinder about an axis from w0 to w1 */
function cylA(a, ax, p, q, w0, w1, r, seg = 12) { const f = AXF[ax]; return a.tube([f(p, q, w0), f(p, q, w1)], [r, r], seg); }
/** a flange on an axis: plate from w toward dir (+1/-1), outer ro, bore ri, nb bolts on circle rb of radius bolt, optional tapered hub of length hubL */
function flange(a, ax, p, q, w, dir, ro, t, ri, nb, rb, bolt, hubL = 0, plan = true) {
  const w1 = w + dir * t, lo = m.min(w, w1), hi = m.max(w, w1);
  ring(a, ax, p, q, ri, ro, lo, hi, ro, 28);
  for (let k = 0; k < nb; k++) {
    const th = (k / nb) * TAU + 0.2, bp = p + rb * m.cos(th), bq = q + rb * m.sin(th);
    cylA(a, ax, bp, bq, lo - bolt * 1.1, hi + bolt * 1.1, bolt * 0.5, 6);
    cylA(a, ax, bp, bq, lo - bolt * 0.9, lo, bolt * 0.9, 6); cylA(a, ax, bp, bq, hi, hi + bolt * 0.9, bolt * 0.9, 6);
  }
  if (hubL) ring(a, ax, p, q, ri, ri * 1.5, w1, w1 + dir * hubL, ri * 1.12, 20);
  if (plan) {
    const L = m.min(lo, w1 + dir * hubL, w1), H = m.max(hi, w1 + dir * hubL);
    if (ax === 'x') a.rect(L, p - ro, H, p + ro, 'EQUIP-DETAIL'); else if (ax === 'y') a.rect(p - ro, L, p + ro, H, 'EQUIP-DETAIL'); else { a.circ(p, q, ro, 'EQUIP-DETAIL'); a.circ(p, q, rb, 'EQUIP-DETAIL'); }
  }
  return a;
}
/** a horizontal hand wheel in the X-Y plane at height z: rim ring, spokes, hub, with a plan circle */
function handwheel(a, x, y, z, R, rim = 12, spokes = 4) {
  const pts = []; for (let k = 0; k <= 16; k++) { const th = (k / 16) * TAU; pts.push([x + R * m.cos(th), y + R * m.sin(th), z]); }
  a.tube(pts, pts.map(() => rim), 6);
  for (let k = 0; k < spokes; k++) { const th = (k / spokes) * TAU + 0.4; a.tube([[x, y, z], [x + R * m.cos(th), y + R * m.sin(th), z]], [rim * 0.55, rim * 0.5], 5); }
  a.cyl(x, y, z - rim * 1.6, z + rim * 1.6, rim * 1.7, 8); a.circ(x, y, R, 'EQUIP-DETAIL'); a.circ(x, y, rim * 1.7, 'EQUIP-DETAIL');
}
/** a wheel on a lateral axle */
function whl(a, x, y, r, w = 150, zc = null) { const z = zc ?? a.Z0 + r; a.xcyl(x - w / 2, x + w / 2, y, z, r, 16); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, z, r * 0.45, 10); }
/** a post-and-rail from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3) {
  a.tube([[x0, y0, z1], [x1, y1, z1]], [t, t], 6); a.tube([[x0, y0, (z0 + z1) / 2], [x1, y1, (z0 + z1) / 2]], [t * 0.7, t * 0.7], 5);
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** a ladder on the X-Z plane at y, centred on x, from z0 to z1 */
function ladderX(a, y, x, z0, z1, w = 400, rungs = 8) {
  for (const s of [-1, 1]) a.tube([[x + s * w / 2, y, z0], [x + s * w / 2, y, z1]], [12, 12], 5);
  for (let i = 0; i <= rungs; i++) { const z = z0 + ((z1 - z0) * i) / rungs; a.box(x - w / 2, y - 10, z - 8, x + w / 2, y + 10, z + 8); }
}
/** a pressure gauge on a short stem facing the front */
function gauge(a, x, y, z, r = 50) { a.ycyl(y - 16, y, x, z, r, 12); a.ycyl(y, y + 30, x, z, r * 0.2, 6); }

// nominal pipe size tables (inches): outside diameter, and flange [outside diameter, thickness, bolts, bolt circle, bolt diameter]
const OD = { 1: 1.315, 2: 2.375, 3: 3.5, 4: 4.5, 6: 6.625, 8: 8.625, 10: 10.75, 12: 12.75, 16: 16, 20: 20, 24: 24 };
const FLG = { 1: [4.25, 0.5, 4, 3.12, 0.5], 2: [6, 0.75, 4, 4.75, 0.62], 3: [7.5, 0.94, 4, 6, 0.62], 4: [9, 0.94, 8, 7.5, 0.62], 6: [11, 1, 8, 9.5, 0.75], 8: [13.5, 1.12, 8, 11.75, 0.75], 10: [16, 1.19, 12, 14.25, 0.88], 12: [19, 1.25, 12, 17, 0.88], 16: [23.5, 1.44, 16, 21.25, 1], 20: [27.5, 1.69, 20, 25, 1.12], 24: [32, 1.88, 20, 29.5, 1.25] };
const od = (n) => OD[n] * IN, fo = (n) => FLG[n][0] * IN / 2, ft = (n) => FLG[n][1] * IN;
/** a weld-neck style flange on pipe size n at the end w of an axis, plate toward dir; hub true adds the tapered neck */
function fl(a, n, ax, p, q, w, dir, hub = true) { const F = FLG[n]; flange(a, ax, p, q, w, dir, F[0] * IN / 2, F[1] * IN, OD[n] * IN / 2 * 0.86, F[2], F[3] * IN / 2, F[4] * IN, hub ? F[1] * IN * 1.7 : 0, true); }
/** a pipe along x */
function pipeX(a, x0, x1, y, z, n, seg = 20) { a.xcyl(x0, x1, y, z, OD[n] * IN / 2, seg); a.rect(x0, y - OD[n] * IN / 2, x1, y + OD[n] * IN / 2, 'EQUIP-DETAIL'); }
const hex = (a, x0, x1, y, z, r) => a.xcyl(x0, x1, y, z, r, 6);

/** a tube along a planar path with a fixed side axis u (no twist): pts [[x,y,z]...], one radius */
function sweep(a, pts, r, seg = 20, u = [0, 1, 0]) {
  const rings = pts.map((p, i) => {
    const pv = pts[m.max(0, i - 1)], nx = pts[m.min(pts.length - 1, i + 1)]; let t = [nx[0] - pv[0], nx[1] - pv[1], nx[2] - pv[2]]; const L = m.hypot(...t) || 1; t = t.map((c) => c / L);
    let w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; const wl = m.hypot(...w) || 1; w = w.map((c) => c / wl);
    return Array.from({ length: seg }, (_, k) => { const th = (k / seg) * TAU, c = m.cos(th) * r, s2 = m.sin(th) * r; return [p[0] + u[0] * c + w[0] * s2, p[1] + u[1] * c + w[1] * s2, p[2] + u[2] * c + w[2] * s2]; });
  });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; a.t.push([rings[i][k], rings[i + 1][k], rings[i + 1][k2]], [rings[i][k], rings[i + 1][k2], rings[i][k2]]); }
  for (const [ring, c, rev] of [[rings[0], pts[0], false], [rings[rings.length - 1], pts[pts.length - 1], true]]) for (let k = 0; k < seg; k++) a.t.push(rev ? [c, ring[k], ring[(k + 1) % seg]] : [c, ring[k], ring[(k + 1) % seg]]);
  return a;
}
Object.assign(OD, { 0.5: 0.84, 0.75: 1.05, 1.25: 1.66, 1.5: 1.9, 2.5: 2.875, 5: 5.563, 14: 14, 18: 18 });
Object.assign(FLG, { 1.5: [5, 0.69, 4, 3.88, 0.5], 2.5: [7, 0.88, 4, 5.5, 0.62], 5: [10, 0.94, 8, 8.5, 0.75], 14: [21, 1.38, 12, 18.75, 1], 18: [25, 1.56, 16, 22.75, 1.12] });

// ------------------------------------------------------------------------------------------ round-7 helpers
/** measure what a builder draws (it must start at X0 and Z0) and return [width, depth, height] in inches. mode 'sym' = centred on cy, 'back' = anchored on the back edge (y = 0) and drawn toward -y */
function fit(build, p, mode = 'sym') {
  const a = new Acc({ x: -4000, y: -4000, z: 0, w: 8000, d: 4000, h: 4000 }); build(a, p);
  let xm = 1e9, xM = -1e9, ym = 0, yM = -1e9, zm = 1e9, zM = -1e9, yn = 1e9;
  for (const t of a.t) for (const q of t) { xm = m.min(xm, q[0]); xM = m.max(xM, q[0]); ym = m.max(ym, m.abs(q[1] - a.cy)); yM = m.max(yM, q[1]); yn = m.min(yn, q[1]); zm = m.min(zm, q[2]); zM = m.max(zM, q[2]); }
  const lx = a.X0 - xm, lz = -zm;                      // parts that stick out left of the origin or below the floor: the builder is shifted by this much
  if (lx > 1500 || lz > 150) throw new Error(`builder draws far left of X0 or below Z0 (${-lx}, ${-lz})`);
  if (mode === 'back' && yM > 1) throw new Error('back-anchored builder draws behind y = 0');
  const up = (mm, pad) => m.max(0.5, m.ceil((mm / IN + pad) * 10) / 10);
  return [up(xM - xm, 0.15), mode === 'back' ? up(-yn, 0.1) : up(2 * ym, 0.2), up(zM - zm, 0.15), lx, lz];
}
/** variant rows [label, w, d, h, 0, params] from [label, params] with measured size */
const rowsOf = (build, list, mode = 'sym') => list.map(([label, p]) => { try { const [w, d, h, lx, lz] = fit(build, p, mode); return [label, w, d, h, 0, { ...p, _lx: lx, _lz: lz }]; } catch (e) { throw new Error(`${build.name} ${label}: ${e.message}`); } });
/** points of a planar path in the X-Z plane at y: start (x, z), heading hd (deg, 0 = +x, 90 = up); ops ['L', len] or ['A', turn deg (+ turns left/up), radius] */
function pathPts(y, x, z, hd, ops, seg = 12) {
  const pts = [[x, y, z]]; let h = (hd * m.PI) / 180;
  for (const [k, p, R] of ops) {
    if (k === 'L') { x += p * m.cos(h); z += p * m.sin(h); pts.push([x, y, z]); } else {
      const t = (p * m.PI) / 180, s = m.sign(t), n = m.max(2, m.ceil((m.abs(p) / 90) * seg)), cxx = x - s * R * m.sin(h), czz = z + s * R * m.cos(h);
      for (let i = 1; i <= n; i++) { const hh = h + (t * i) / n; pts.push([cxx + s * R * m.sin(hh), y, czz - s * R * m.cos(hh)]); }
      h += t; x = pts[pts.length - 1][0]; z = pts[pts.length - 1][2];
    }
  }
  return pts;
}
/** threads as a row of thin raised bands */
function threads(a, x0, x1, y, z, r, k = 5) { const w = (x1 - x0) / (2 * k); for (let i = 0; i < k; i++) a.xcyl(x0 + 2 * i * w, x0 + (2 * i + 1) * w, y, z, r * 1.05, 14); }
const hexZ = (a, x, y, z0, z1, r) => a.cyl(x, y, z0, z1, r, 6);
/** a bolt standing on z with a nut on top and a head below */
function boltZ(a, x, y, z0, z1, r) { a.cyl(x, y, z0, z1, r * 0.5, 6); hexZ(a, x, y, z1, z1 + r * 1.1, r); hexZ(a, x, y, z0 - r * 1.1, z0, r); }
/** a floor stand: a post and a base plate under a pipe of radius r at height zc */
function stand(a, x, y, zc, r, Z0, bw = null) { const w = bw ?? r * 1.5; a.cyl(x, y, Z0 + 10, zc - r, r * 0.32, 10); a.box(x - w / 2, y - w / 2, Z0, x + w / 2, y + w / 2, Z0 + 10); a.box(x - r * 0.8, y - r * 0.8, zc - r - 6, x + r * 0.8, y + r * 0.8, zc - r); }
/** an I section along x: depth bd, flange width bw, top at ztop */
function beamX(a, y, x0, x1, ztop, bd, bw) { const z0 = ztop - bd; a.box(x0, y - bw / 2, z0, x1, y + bw / 2, z0 + bd * 0.1); a.box(x0, y - bw / 2, ztop - bd * 0.1, x1, y + bw / 2, ztop); a.box(x0, y - bd * 0.04, z0 + bd * 0.1, x1, y + bd * 0.04, ztop - bd * 0.1); }
/** an I section along y (toward the viewer) from y0 to y1 */
function beamY(a, x, y0, y1, ztop, bd, bw) { const z0 = ztop - bd; a.box(x - bw / 2, y0, z0, x + bw / 2, y1, z0 + bd * 0.1); a.box(x - bw / 2, y0, ztop - bd * 0.1, x + bw / 2, y1, ztop); a.box(x - bd * 0.04, y0, z0 + bd * 0.1, x + bd * 0.04, y1, ztop - bd * 0.1); }
/** the pipe, both flanges and bolts of a flanged run of size n along x from X0 for ff inches; returns the centre line */
function fbody(a, n, ff, up = 0) { const { X0, Z0, cy } = a, R = od(n) / 2, zc = Z0 + m.max(fo(n), R * up), X1 = X0 + ff * IN; a.xcyl(X0, X1, cy, zc, R * 1.05, 22); fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X1, -1); return { R, zc, X1, cx: (X0 + X1) / 2, cy, X0, Z0 }; }
/** a yoke, stem and hand wheel above a bonnet top zb: the wheel sits H above it */
function stemWheel(a, cx, cy, zb, H, R, wr, yoke = true, spokes = 5) {
  const rim = m.max(5, wr * 0.07), zw = zb + H, zy = zw - rim * 4;
  a.cyl(cx, cy, zb - R * 0.1, zb + R * 0.2, R * 1.15, 20);
  if (yoke) { for (const s of [-1, 1]) a.tube([[cx + s * R * 0.7, cy, zb], [cx + s * R * 0.55, cy, zy]], [R * 0.22, R * 0.2], 8); a.box(cx - R * 0.8, cy - R * 0.4, zy - R * 0.2, cx + R * 0.8, cy + R * 0.4, zy + R * 0.2); }
  a.cyl(cx, cy, zb, zw, R * 0.17, 10); a.cyl(cx, cy, zy - R * 0.5, zy + R * 0.2, R * 0.34, 10);
  handwheel(a, cx, cy, zw, wr, rim, spokes); a.cyl(cx, cy, zw + rim, zw + rim * 2.4, R * 0.18, 6);
}
/** a split pipe strap round the pipe on x at x: ring plus two bolted ears */
function strap(a, x, y, z, r, w = 0.7 * IN) { ring(a, 'x', y, z, r * 1.0, r + 0.32 * IN, x - w / 2, x + w / 2, r + 0.32 * IN, 22); for (const s of [-1, 1]) { a.box(x - w / 2, y + s * (r + 0.32 * IN) - 0.35 * IN, z - 0.45 * IN, x + w / 2, y + s * (r + 0.32 * IN) + 0.35 * IN + s * 0.5 * IN, z + 0.45 * IN); } }

function miniBall(a, x, y, zc, R, len = R * 2.6) {
  a.xcyl(x - len / 2, x + len / 2, y, zc, R * 1.38, 24); a.xcyl(x - len / 2, x - len / 2 + R * 0.3, y, zc, R * 1.5, 24); a.xcyl(x + len / 2 - R * 0.3, x + len / 2, y, zc, R * 1.5, 24);
  const zn = zc + R * 1.38; a.cyl(x, y, zn - 4, zn + R * 0.6, R * 0.38, 10); a.box(x - R * 0.35, y - R * 0.35, zn + R * 0.6, x + R * 0.35, y + R * 0.35, zn + R * 0.8);
  a.box(x - R * 0.4, y - R * 0.18, zn + R * 0.8, x + R * 3.0, y + R * 0.18, zn + R * 1.02); a.xcyl(x + R * 2.2, x + R * 3.2, y, zn + R * 0.91, R * 0.3, 8);
}
function miniGate(a, x, y, zc, R, len = R * 2.6) {
  a.ell(x, y, zc, len * 0.5, R * 1.45, R * 1.5, 18, 8); a.cyl(x, y, zc, zc + R * 2.0, R * 0.95, 18); stemWheel(a, x, y, zc + R * 2.0, R * 2.6, R * 0.9, R * 1.3, true, 4);
}

// ------------------------------------------------------------------------------------------ round-8 helpers
/** like sweep, with a radius for every point (corrugations, bellows) */
function sweepR(a, pts, rs, seg = 18, u = [0, 1, 0]) {
  const rings = pts.map((p, i) => {
    const pv = pts[m.max(0, i - 1)], nx = pts[m.min(pts.length - 1, i + 1)]; let t = [nx[0] - pv[0], nx[1] - pv[1], nx[2] - pv[2]]; const L = m.hypot(...t) || 1; t = t.map((c) => c / L);
    let w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; const wl = m.hypot(...w) || 1; w = w.map((c) => c / wl);
    return Array.from({ length: seg }, (_, k) => { const th = (k / seg) * TAU, c = m.cos(th) * rs[i], s2 = m.sin(th) * rs[i]; return [p[0] + u[0] * c + w[0] * s2, p[1] + u[1] * c + w[1] * s2, p[2] + u[2] * c + w[2] * s2]; });
  });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; a.t.push([rings[i][k], rings[i + 1][k], rings[i + 1][k2]], [rings[i][k], rings[i + 1][k2], rings[i][k2]]); }
  for (const [rg, c] of [[rings[0], pts[0]], [rings[rings.length - 1], pts[pts.length - 1]]]) for (let k = 0; k < seg; k++) a.t.push([c, rg[k], rg[(k + 1) % seg]]);
  return a;
}
/** insert points so no segment is longer than step */
function dense(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], L = m.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), k = m.max(1, m.round(L / step)); for (let j = 1; j <= k; j++) out.push([p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k, p[2] + ((q[2] - p[2]) * j) / k]); }
  return out;
}
/** a helix about a vertical axis: radius r, from z0 to z1 in `turns` turns */
function helix(cx, cy, r, z0, z1, turns, per = 10) { const n = m.round(turns * per), pts = []; for (let i = 0; i <= n; i++) { const th = (i / per) * TAU; pts.push([cx + r * m.cos(th), cy + r * m.sin(th), z0 + ((z1 - z0) * i) / n]); } return pts; }
/** fins as thin rings around a motor on a vertical axis */
function finsZ(a, x, y, z0, z1, r, k) { for (let i = 0; i < k; i++) { const z = z0 + ((z1 - z0) * (i + 0.5)) / k; a.cyl(x, y, z - 4, z + 4, r * 1.05, 24); } }
function finsX(a, x0, x1, y, z, r, k) { for (let i = 0; i < k; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / k; a.xcyl(x - 4, x + 4, y, z, r * 1.05, 24); } }
/** a hand wheel standing in the Y-Z plane at x: rim ring, four spokes, hub */
function sideWheel(a, x, y, z, R, rim = 8) {
  ring(a, 'x', y, z, R - rim, R + rim * 0.3, x - rim * 0.6, x + rim * 0.6, R + rim * 0.3, 20);
  for (let k = 0; k < 4; k++) { const th = (k / 4) * TAU + 0.4; a.tube([[x, y, z], [x, y + (R - rim) * m.cos(th), z + (R - rim) * m.sin(th)]], [rim * 0.5, rim * 0.45], 5); }
  a.xcyl(x - rim * 1.6, x + rim * 1.6, y, z, rim * 1.5, 8);
}

// ------------------------------------------------------------------------------------------ fittings
/** a 90 degree segmented (mitred) elbow in the X-Z plane: leg in from the left, M mitre joints, leg going up */
function mitre(a, v) {
  const { X0, Z0, cy } = a, n = v.n, r = od(n) / 2, R = 1.5 * n * IN, M = v.mi, d = 90 / M, leg = m.max(3 * IN, 0.8 * n * IN), zc0 = Z0 + r + 4, xc = X0 + leg, Rr = R / m.cos((d * m.PI) / 360);
  const pts = [[X0, cy, zc0], [xc, cy, zc0]]; const vtx = [];
  for (let j = 1; j <= M; j++) { const al = ((j - 0.5) * d * m.PI) / 180, p = [xc + Rr * m.sin(al), cy, zc0 + R - Rr * m.cos(al)]; pts.push(p); vtx.push(p); }
  const top = zc0 + R + leg; pts.push([xc + R, cy, zc0 + R], [xc + R, cy, top]);
  sweep(a, pts, r, 24);
  for (const p of vtx) { a.ell(p[0], p[1], p[2], r * 1.02, r * 1.02, r * 1.02, 18, 9); }
  a.xcyl(X0, X0 + 0.2 * IN, cy, zc0, r * 1.04, 24); a.cyl(xc + R, cy, top - 0.2 * IN, top, r * 1.04, 24);
  a.outline(); a.line(X0, cy, xc + R, cy, 'EQUIP-DETAIL'); a.circ(xc + R, cy, r, 'EQUIP-DETAIL'); for (const p of vtx) a.line(p[0], cy - r, p[0], cy + r, 'EQUIP-DETAIL');
  a.log(`Added the two straight legs and the ${M}-joint mitred bend of welded straight cuts, with a weld bead at each joint and bevelled ends (plan and 3D).`);
}
/** a flanged tee: run flanged both ends, branch flanged on top */
function ftee(a, v) {
  const { X0, Z0, cy } = a, n = v.n, nb = v.nb, r = od(n) / 2, rb = od(nb) / 2, C = (0.9 * n + 2.6) * IN, Cb = (0.45 * (n + nb) + 2.6) * IN, zc = Z0 + fo(n), cx = X0 + C;
  a.xcyl(X0, X0 + 2 * C, cy, zc, r * 1.05, 24); a.cyl(cx, cy, zc, zc + Cb, rb * 1.05, 22); a.ell(cx, cy, zc, rb * 1.2, rb * 1.2, rb * 1.2, 18, 9);
  fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X0 + 2 * C, -1); fl(a, nb, 'z', cx, cy, zc + Cb, -1);
  a.outline(); a.circ(cx, cy, rb, 'EQUIP-DETAIL'); a.circ(cx, cy, fo(nb), 'EQUIP-DETAIL'); a.line(X0, cy, X0 + 2 * C, cy, 'EQUIP-DETAIL');
  a.log(`Added the run with a bolted flange at each end, the ${nb === n ? 'equal' : 'reduced'} branch with its rounded crotch and a bolted flange on top (plan and 3D).`);
}
/** one end of a flexible hose: flange or hose-tail fitting; w is the tip, dir goes from the tip into the hose */
function hoseEnd(a, ax, p, q, w, dir, n, hr, e, flg) {
  const at = (t0, t1, r, seg = 20) => cylA(a, ax, p, q, w + dir * t0, w + dir * t1, r, seg);
  if (flg) { fl(a, n, ax, p, q, w, dir); at(ft(n) * 2.7, e, hr * 1.12); }
  else { at(0, e * 0.25, od(n) * 0.46, 14); at(e * 0.22, e * 0.58, hr * 1.35, 6); at(e * 0.56, e, hr * 1.12, 20); }
}
/** a flexible hose turning 90 degrees, corrugated, with a fitting on each end */
function hose(a, v) {
  const { X0, Z0, cy } = a, n = v.n, hr = (0.55 * n + 0.35) * IN, Rb = 6 * hr, L = v.L * IN, e = v.fl ? ft(n) * 3.4 : (0.9 * n + 1.6) * IN, fr = v.fl ? fo(n) : hr * 1.35, zc = Z0 + m.max(fr, hr) + 4;
  const pts = dense(pathPts(cy, X0 + e, zc, 0, [['L', L], ['A', 90, Rb], ['L', L]]), hr * 0.8);
  sweepR(a, pts, pts.map((_, i) => hr * (1 + 0.07 * (i % 2))), 20);
  const e1 = pts[pts.length - 1];
  hoseEnd(a, 'x', cy, zc, X0, 1, n, hr, e, v.fl); hoseEnd(a, 'z', e1[0], cy, e1[2] + e, -1, n, hr, e, v.fl);
  a.outline(); a.line(X0, cy, e1[0], cy, 'EQUIP-DETAIL'); a.circ(e1[0], cy, hr, 'EQUIP-DETAIL');
  a.log(`Added the corrugated hose with a 90 degree bend and ${v.fl ? 'a bolted flange with ferrule on each end' : 'a ferrule, hex nut and threaded tail on each end'} (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ valves
/** a flanged three-way ball valve: ports left, right and down, lever on top */
function threeWay(a, v) {
  const { X0, Z0, cy } = a, n = v.n, R = od(n) / 2, W = v.ff * IN, C = W / 2, X1 = X0 + W, cx = X0 + C, zc = Z0 + C, rb = R * 1.6;
  a.xcyl(X0, X1, cy, zc, R * 1.05, 22); a.cyl(cx, cy, Z0, zc, R * 1.05, 22);
  fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X1, -1); fl(a, n, 'z', cx, cy, Z0, 1);
  a.ell(cx, cy, zc, rb, rb, rb, 26, 14); a.xcyl(cx - rb * 0.95, cx + rb * 0.95, cy, zc, rb * 0.82, 26); a.xcyl(cx - rb * 0.98, cx - rb * 0.86, cy, zc, rb * 0.92, 26); a.xcyl(cx + rb * 0.86, cx + rb * 0.98, cy, zc, rb * 0.92, 26);
  const zn = zc + rb * 0.95; a.cyl(cx, cy, zn - 5, zn + R * 0.7, R * 0.45, 12); a.box(cx - R * 0.5, cy - R * 0.5, zn + R * 0.7, cx + R * 0.5, cy + R * 0.5, zn + R * 0.95);
  const ll = R * 2.4 + 3 * IN, zl = zn + R * 0.95;
  a.box(cx - R * 0.5, cy - R * 0.22, zl, cx + ll * 0.86, cy + R * 0.22, zl + R * 0.28); a.xcyl(cx + ll * 0.5, cx + ll, cy, zl + R * 0.14, R * 0.3, 10); a.box(cx - R * 0.35, cy - R * 0.22, zl - R * 0.1, cx + R * 0.35, cy + R * 0.22, zl); a.box(cx - R * 0.9, cy - R * 0.55, zl - R * 0.16, cx + R * 0.1, cy + R * 0.55, zl - R * 0.08);
  a.outline(); a.circ(cx, cy, rb, 'EQUIP-DETAIL'); a.rect(cx - R * 0.5, cy - R * 0.22, cx + ll, cy + R * 0.22, 'EQUIP-DETAIL'); a.circ(cx, cy, fo(n), 'EQUIP-HIDDEN');
  a.log('Added the left and right flanged ports, the downward flanged port, the round body with end rings, the stem neck with stop plate and the lever with grip sleeve (plan and 3D).');
}
/** a big flanged gate valve with a chain wheel and a hanging chain loop */
function chainGate(a, v) {
  const { X0, Z0, cy } = a, n = v.n, R = od(n) / 2, W = v.ff * IN, X1 = X0 + W, cx = X0 + W / 2, zc = Z0 + fo(n);
  a.xcyl(X0, X1, cy, zc, R * 1.05, 24); fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X1, -1);
  a.ell(cx, cy, zc, W * 0.3, R * 1.5, R * 1.55, 22, 11); a.cyl(cx, cy, zc, zc + R * 2.2, R * 1.0, 22);
  const zb = zc + R * 2.2, wr = m.min(fo(n) * 0.9, R * 1.6), H = R * 4.2; stemWheel(a, cx, cy, zb, H, R, wr, true, 6);
  const zw = zb + H, xr = cx + wr, zbot = m.max(Z0 + 150, zw - v.drop * IN);
  ring(a, 'z', cx, cy, wr * 0.9, wr * 1.07, zw - 12, zw + 12, wr * 1.07, 30);
  for (const s of [-1, 1]) {
    const pts = dense([[xr, cy + s * 20, zw], [xr, cy + s * 20, zbot]], 22);
    a.tube(pts, pts.map((_, i) => (i % 2 ? 2.4 : 4)), 5);
  }
  const arc = []; for (let k = 0; k <= 8; k++) { const th = (m.PI * k) / 8; arc.push([xr, cy + 20 * m.cos(th), zbot - 20 * m.sin(th)]); } a.tube(arc, arc.map(() => 4), 5);
  a.outline(); a.circ(cx, cy, wr, 'EQUIP-DETAIL'); a.circ(cx, cy, wr * 0.9, 'EQUIP-DETAIL'); a.rect(xr - 4, cy - 20, xr + 4, cy + 20, 'EQUIP-DETAIL'); a.rect(cx - R * 1.5, cy - R * 1.5, cx + R * 1.5, cy + R * 1.5, 'EQUIP-DETAIL');
  a.log('Added the flanged body with bulged centre and bonnet, the yoke with rising stem, the grooved chain wheel and the hanging chain loop (plan and 3D).');
}
/** a wafer butterfly valve between two bolted flanges with an electric actuator: gearbox, motor, hand wheel, position dome */
function motBfly(a, v) {
  const { X0, Z0, cy } = a, n = v.n, F = FLG[n], R = od(n) / 2, zc = Z0 + fo(n), tt = F[1] * IN * 2.7, st = tt + 4 * IN, wt = (n * 0.18 + 1.4) * IN, X1 = X0 + 2 * st + wt, cx = (X0 + X1) / 2, Rb = F[3] * IN / 2 + F[4] * IN * 0.9;
  a.xcyl(X0, cx - wt / 2, cy, zc, R, 22); a.xcyl(cx + wt / 2, X1, cy, zc, R, 22); fl(a, n, 'x', cy, zc, X0 + st - tt, 1); fl(a, n, 'x', cy, zc, X1 - st + tt, -1);
  ring(a, 'x', cy, zc, R * 0.78, Rb * 0.92, cx - wt / 2, cx + wt / 2, Rb * 0.92, 28); a.xcyl(cx - wt * 0.3, cx + wt * 0.3, cy, zc, R * 0.82, 24);
  for (let k = 0; k < F[2]; k++) { const th = (k / F[2]) * TAU + 0.2; cylA(a, 'x', cy + F[3] * IN / 2 * m.cos(th), zc + F[3] * IN / 2 * m.sin(th), X0 + st - tt, X1 - st + tt, F[4] * IN * 0.5, 6); }
  const zn = zc + Rb * 0.92, gw = m.max(R * 1.0, 2.6 * IN), gz = zn + R * 0.5, gh = gw * 1.1, mr = (2.2 + 0.18 * n) * IN, ml = mr * 3.4, mz = gz + gh * 0.5;
  a.cyl(cx, cy, zn - 10, gz, R * 0.3, 12); a.box(cx - R * 0.55, cy - R * 0.42, zn, cx + R * 0.55, cy + R * 0.42, gz);
  a.box(cx - gw, cy - gw * 0.8, gz, cx + gw, cy + gw * 0.8, gz + gh); a.cyl(cx, cy, gz + gh, gz + gh + gw * 0.25, gw * 0.5, 20); a.ell(cx, cy, gz + gh + gw * 0.25, gw * 0.45, gw * 0.45, gw * 0.3, 16, 6);
  a.xcyl(cx + gw, cx + gw + ml, cy, mz, mr, 26); finsX(a, cx + gw + 6, cx + gw + ml * 0.88, cy, mz, mr, 7); a.xcyl(cx + gw + ml, cx + gw + ml + mr * 0.7, cy, mz, mr * 0.78, 22);
  a.box(cx + gw + ml * 0.3, cy - mr * 0.38, mz + mr * 0.95, cx + gw + ml * 0.62, cy + mr * 0.38, mz + mr * 1.45); a.xcyl(cx + gw * 0.6, cx + gw * 1.25, cy, mz + mr * 1.45, mr * 0.13, 6);
  a.xcyl(cx - gw - gw * 0.5, cx - gw, cy, mz, gw * 0.16, 8); sideWheel(a, cx - gw - gw * 0.5, cy, mz, gw * 0.9, 8);
  a.outline(); a.rect(cx - gw, cy - gw * 0.8, cx + gw, cy + gw * 0.8, 'EQUIP'); a.rect(cx + gw, cy - mr, cx + gw + ml, cy + mr, 'EQUIP-DETAIL'); a.rect(cx - wt / 2, cy - Rb, cx + wt / 2, cy + Rb, 'EQUIP-DETAIL');
  a.log('Added the stub pipes with bolted flanges and long through-bolts, the lugged wafer body, the stem neck, the gearbox with position dome, the finned electric motor with terminal box and the side hand wheel (plan and 3D).');
}
/** a threaded bronze-style gate valve: hex tails, a rounded body, a hex bonnet and a round wheel */
function thrGate(a, v) {
  const { X0, Z0, cy } = a, R = od(v.n) / 2, rb = R * 0.95 + 0.3 * IN, L = v.ff * IN, cx = X0 + L / 2, zc = Z0 + rb * 1.3;
  a.xcyl(X0, X0 + L, cy, zc, rb * 0.8, 18); threads(a, X0, X0 + L * 0.2, cy, zc, rb * 0.8, 4); threads(a, X0 + L * 0.8, X0 + L, cy, zc, rb * 0.8, 4);
  hex(a, X0 + L * 0.22, X0 + L * 0.32, cy, zc, rb); hex(a, X0 + L * 0.68, X0 + L * 0.78, cy, zc, rb); a.ell(cx, cy, zc, L * 0.2, rb * 1.3, rb * 1.35, 18, 10);
  const zb = zc + rb * 1.4; a.cyl(cx, cy, zc, zb, rb * 1.12, 18); hexZ(a, cx, cy, zb - rb * 0.25, zb + rb * 0.35, rb * 1.3); a.cyl(cx, cy, zb + rb * 0.35, zb + rb * 0.9, rb * 0.95, 16); hexZ(a, cx, cy, zb + rb * 0.9, zb + rb * 1.3, rb * 0.8);
  const zw = zb + rb * 2.9; a.cyl(cx, cy, zb + rb * 1.3, zw, rb * 0.2, 8); handwheel(a, cx, cy, zw, rb * 1.9, m.max(5, rb * 0.17), 4); a.cyl(cx, cy, zw - rb * 0.4, zw + rb * 0.5, rb * 0.34, 8); hexZ(a, cx, cy, zw + rb * 0.5, zw + rb * 0.8, rb * 0.34);
  a.outline(); a.rect(X0, cy - rb * 0.8, X0 + L, cy + rb * 0.8, 'EQUIP-DETAIL'); a.circ(cx, cy, rb * 1.12, 'EQUIP-DETAIL');
  a.log('Added the threaded tails with hex collars, the rounded body, the round bonnet with hex bonnet nut and packing nut, the rising stem and the round hand wheel with its nut (plan and 3D).');
}
/** an instrument valve manifold: a flange pad, a body block, T-handle valves on top and optional vent valves in front */
function instMan(a, v) {
  const { X0, Z0, cy } = a, N = v.nv, pitch = 1.5 * IN, bw = N * pitch + 1.0 * IN, bd = 1.5 * IN, bh = 2.2 * IN, zb = Z0 + 0.7 * IN, zt = zb + bh;
  a.box(X0, cy - 1.15 * IN, Z0, X0 + bw, cy + 1.15 * IN, zb); for (const sx of [0.35 * IN, bw - 0.35 * IN]) for (const sy of [-0.8 * IN, 0.8 * IN]) { hexZ(a, X0 + sx, cy + sy, zb, zb + 0.25 * IN, 0.25 * IN); }
  a.box(X0 + 0.2 * IN, cy - bd / 2, zb, X0 + bw - 0.2 * IN, cy + bd / 2, zt);
  for (let i = 0; i < N; i++) {
    const x = X0 + 0.5 * IN + pitch * (i + 0.5);
    hexZ(a, x, cy, zt, zt + 0.55 * IN, 0.46 * IN); a.cyl(x, cy, zt + 0.55 * IN, zt + 0.9 * IN, 0.34 * IN, 12); a.cyl(x, cy, zt + 0.9 * IN, zt + 1.4 * IN, 0.14 * IN, 8);
    a.ycyl(cy - 0.9 * IN, cy + 0.9 * IN, x, zt + 1.5 * IN, 0.16 * IN, 8); for (const s of [-1, 1]) a.ell(x, cy + s * 0.9 * IN, zt + 1.5 * IN, 0.2 * IN, 0.2 * IN, 0.2 * IN, 8, 5);
    a.circ(x, cy, 0.46 * IN, 'EQUIP-DETAIL');
  }
  for (let k = 0; k < (v.vents || 0); k++) {
    const x = k ? X0 + bw - 0.7 * IN : X0 + 0.7 * IN, zm = zb + bh * 0.5;
    a.ycyl(cy - bd / 2 - 0.9 * IN, cy - bd / 2, x, zm, 0.4 * IN, 6); a.ycyl(cy - bd / 2 - 1.4 * IN, cy - bd / 2 - 0.9 * IN, x, zm, 0.3 * IN, 12); a.xcyl(x - 0.8 * IN, x + 0.8 * IN, cy - bd / 2 - 1.4 * IN, zm, 0.15 * IN, 8);
  }
  for (const s of [-1, 1]) { const x = s < 0 ? X0 : X0 + bw; a.xcyl(x - 0.4 * IN, x + 0.4 * IN, cy, zb + bh * 0.28, 0.4 * IN, 6); a.xcyl(x - 0.15 * IN, x + 0.15 * IN, cy, zb + bh * 0.28, 0.5 * IN, 6); }
  a.outline(); a.rect(X0 + 0.2 * IN, cy - bd / 2, X0 + bw - 0.2 * IN, cy + bd / 2, 'EQUIP-DETAIL');
  a.log(`Added the flange pad with four bolts, the body block with side ports and ${N} bonneted T-handle valves${v.vents ? ' and two front vent valves' : ''} (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ supports
/** a hydraulic snubber braced from a wall plate to a clamp on a pipe that runs toward the viewer */
function snubber(a, v) {
  const { X0, Z0, cy } = a, n = v.n, r = od(n) / 2, sr = v.sr * IN, Ls = v.ls * IN, zp = Z0 + v.zp * IN, pt = 0.9 * IN, pw = sr * 4.6, plen = m.max(18 * IN, r * 6);
  a.box(X0, cy - pw, Z0, X0 + pt, cy + pw, zp + sr * 5);
  for (const sy of [-1, 1]) for (const sz2 of [-1, 1]) { const y = cy + sy * pw * 0.7, z = zp + sz2 * sr * 3.2; a.xcyl(X0 + pt, X0 + pt + 0.4 * IN, y, z, sr * 0.45, 6); a.xcyl(X0 - 0.3 * IN, X0, y, z, sr * 0.2, 6); }
  const ex = X0 + pt, eL = sr * 2.4;
  for (const s of [-1, 1]) a.box(ex, cy + s * sr * 1.25 - 0.3 * IN, zp - sr * 1.6, ex + eL, cy + s * sr * 1.25 + 0.3 * IN, zp + sr * 1.6);
  a.ycyl(cy - sr * 1.8, cy + sr * 1.8, ex + eL * 0.6, zp, sr * 0.38, 10);
  const xa = ex + eL * 0.6 + sr * 0.9, xb = xa + Ls * 0.62, xc = X0 + pt + Ls, xp = xc + sr * 2.4 + r + 3 * IN;
  a.box(ex + eL * 0.3, cy - sr * 0.8, zp - sr * 1.0, xa, cy + sr * 0.8, zp + sr * 1.0);
  a.xcyl(xa, xb, cy, zp, sr, 26); a.xcyl(xa, xa + sr * 0.3, cy, zp, sr * 1.15, 26); a.xcyl(xb - sr * 0.3, xb, cy, zp, sr * 1.15, 26);
  const rx = xa + (xb - xa) * 0.3; a.cyl(rx, cy, zp + sr * 0.9, zp + sr * 2.1, sr * 0.55, 18); a.cyl(rx, cy, zp + sr * 2.1, zp + sr * 2.35, sr * 0.62, 18); hexZ(a, rx, cy, zp + sr * 2.35, zp + sr * 2.6, sr * 0.3);
  a.xcyl(xb, xc - sr * 0.8, cy, zp, sr * 0.42, 14); a.box(xc - sr * 1.6, cy - sr * 0.8, zp - sr * 1.0, xc - sr * 0.2, cy + sr * 0.8, zp + sr * 1.0);
  for (const s of [-1, 1]) a.box(xc - sr * 0.2, cy + s * sr * 1.0 - 0.3 * IN, zp - sr * 1.5, xc + sr * 2.2, cy + s * sr * 1.0 + 0.3 * IN, zp + sr * 1.5);
  a.ycyl(cy - sr * 1.6, cy + sr * 1.6, xc + sr * 1.3, zp, sr * 0.36, 10);
  a.box(xp - r - 0.5 * IN - sr * 2.4, cy - 0.4 * IN, zp - sr * 1.2, xp - r - 0.3 * IN, cy + 0.4 * IN, zp + sr * 1.2);
  a.ycyl(cy - plen / 2, cy + plen / 2, xp, zp, r, 26); ring(a, 'y', xp, zp, r * 1.0, r + 0.5 * IN, cy - 2 * IN, cy + 2 * IN, r + 0.5 * IN, 26);
  for (const s of [-1, 1]) a.box(xp - r - 0.7 * IN, cy + s * 2 * IN - 0.25 * IN, zp - sr * 0.9, xp - r * 0.8, cy + s * 2 * IN + 0.25 * IN, zp + sr * 0.9);
  a.outline(); a.rect(xa, cy - sr, xb, cy + sr, 'EQUIP-DETAIL'); a.rect(xp - r, cy - plen / 2, xp + r, cy + plen / 2, 'EQUIP-DETAIL'); a.line(xb, cy, xc + sr * 2.2, cy, 'EQUIP-DETAIL');
  a.log('Added the bolted wall plate with a clevis bracket, the snubber cylinder with end caps and fluid reservoir, the piston rod with its clevis, and the split clamp with lug on the pipe it restrains (plan and 3D).');
}
/** a duckfoot elbow support: a pipe coming down, a long-radius bend, and a ribbed base under the bend */
function duckfoot(a, v) {
  const { X0, Z0, cy } = a, n = v.n, r = od(n) / 2, R = 1.5 * n * IN, sh = v.sh * IN, zh = Z0 + sh + r, hv = m.max(8 * IN, n * IN * 1.3), hh = m.max(10 * IN, n * IN * 1.5), pw = r * 2.2 + 3 * IN, pd = r * 1.5 + 2 * IN;
  const dxs = R - (R + r) * m.SQRT1_2, xr = X0 + pw - dxs, xs = xr + dxs, zca = zh + R, zs = zca - (R + r) * m.SQRT1_2, zT = zca + hv;
  const pts = pathPts(cy, xr, zT, -90, [['L', hv], ['A', 90, R], ['L', hh]]); sweep(a, pts, r, 24);
  a.cyl(xr, cy, zT - 0.2 * IN, zT, r * 1.04, 24); a.xcyl(xr + R + hh - 0.2 * IN, xr + R + hh, cy, zh, r * 1.04, 24);
  a.box(xs - pw, cy - pd, Z0, xs + pw, cy + pd, Z0 + 0.8 * IN);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) boltZ(a, xs + sx * (pw - 1.1 * IN), cy + sy * (pd - 1.0 * IN), Z0 + 0.8 * IN, Z0 + 0.8 * IN + 1.1 * IN, 0.4 * IN);
  for (const s of [-1, 1]) a.box(xs - pw * 0.78, cy + s * r * 0.55 - 0.3 * IN, Z0 + 0.8 * IN, xs + pw * 0.78, cy + s * r * 0.55 + 0.3 * IN, zs + 2);
  a.box(xs - r * 1.35, cy - r * 0.95, zs, xs + r * 1.35, cy + r * 0.95, zs + 0.6 * IN);
  for (const s of [-1, 1]) prismY(a, [[xs + s * pw * 0.8, Z0 + 0.8 * IN], [xs + s * pw * 0.35, Z0 + 0.8 * IN], [xs + s * pw * 0.35, zs * 0.55 + Z0 * 0.45]].map((p) => p), cy - 0.3 * IN, cy + 0.3 * IN);
  a.outline(); a.rect(xs - pw, cy - pd, xs + pw, cy + pd, 'EQUIP'); a.line(xr, cy, xr + R + hh, cy, 'EQUIP-DETAIL'); a.circ(xr, cy, r, 'EQUIP-DETAIL'); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.circ(xs + sx * (pw - 1.1 * IN), cy + sy * (pd - 1.0 * IN), 0.4 * IN, 'EQUIP-DETAIL');
  a.log('Added the pipe coming down, the long-radius bend, the base plate with four anchor bolts, two web ribs and the bearing saddle that carries the bend, with end gussets (plan and 3D).');
}
/** a variable spring support standing on a base plate under a pipe: housing, coil, guide rods, load plate, saddle */
function springStand(a, v) {
  const { X0, Z0, cy } = a, n = v.n, r = od(n) / 2, cr = v.can * IN / 2, ch = v.canh * IN, W2 = m.max(cr * 1.5, r * 1.6), cx = X0 + W2, zb = Z0 + 0.9 * IN, zl = zb + ch * 0.95;
  a.box(cx - W2, cy - W2, Z0, cx + W2, cy + W2, zb); for (const sx of [-1, 1]) for (const sy of [-1, 1]) boltZ(a, cx + sx * (W2 - 0.9 * IN), cy + sy * (W2 - 0.9 * IN), zb, zb + 0.9 * IN, 0.35 * IN);
  ring(a, 'z', cx, cy, cr * 0.9, cr, zb, zb + ch * 0.4, cr, 30); a.cyl(cx, cy, zb, zb + 0.5 * IN, cr * 0.9, 30);
  const hx = helix(cx, cy, cr * 0.76, zb + ch * 0.1, zl - 0.2 * IN, 6.5); a.tube(hx, hx.map(() => cr * 0.1), 6);
  a.cyl(cx, cy, zl, zl + 0.8 * IN, cr * 1.0, 30);
  for (let k = 0; k < 3; k++) { const th = (k / 3) * TAU + 0.5, x = cx + cr * 1.0 * m.cos(th), y = cy + cr * 1.0 * m.sin(th); a.cyl(x, y, zb, zl + 0.8 * IN + 0.8 * IN, 0.28 * IN, 8); hexZ(a, x, y, zl + 0.8 * IN, zl + 0.8 * IN + 0.45 * IN, 0.5 * IN); }
  const zt = zl + 0.8 * IN, zpc = zt + 0.9 * IN + r; a.box(cx - r * 1.05, cy - r * 1.0, zt, cx + r * 1.05, cy + r * 1.0, zt + 0.9 * IN);
  for (const s of [-1, 1]) a.box(cx - r * 1.05, cy + s * r * 1.05 - 0.2 * IN, zt + 0.9 * IN, cx + r * 1.05, cy + s * r * 1.05 + 0.2 * IN, zt + 0.9 * IN + r * 1.4);
  a.xcyl(X0, cx + W2, cy, zpc, r, 26); a.box(cx - cr * 0.1, cy - cr - 0.5 * IN, zb + ch * 0.45, cx + cr * 0.1 + 0.4 * IN, cy - cr, zl); 
  a.outline(); a.circ(cx, cy, cr, 'EQUIP'); a.circ(cx, cy, cr * 0.76, 'EQUIP-DETAIL'); a.rect(X0, cy - r, cx + W2, cy + r, 'EQUIP-DETAIL');
  a.log('Added the base plate with four anchor bolts, the lower spring housing, the coil spring, three tie rods with nuts, the load plate, the saddle with side guides and the travel scale under the pipe (plan and 3D).');
}
/** a pipe cantilever bracket: a steel column on a base plate with k arms, each braced and carrying a pipe held by two U-bolts */
function cantilever(a, v) {
  const { X0, Z0, cy } = a, n = v.n, r = od(n) / 2, k = v.arms, pitch = 2 * r + 12 * IN, bf = 6 * IN, za0 = Z0 + 24 * IN, H = (za0 - Z0) + (k - 1) * pitch + 18 * IN, arm = r * 2 + 10 * IN, plen = m.max(20 * IN, r * 5), xc = X0 + bf;
  a.box(X0 - 1.5 * IN, cy - bf / 2 - 1.5 * IN, Z0, xc + 1.5 * IN, cy + bf / 2 + 1.5 * IN, Z0 + 0.8 * IN);
  a.box(X0, cy - bf / 2, Z0 + 0.8 * IN, X0 + 0.5 * IN, cy + bf / 2, Z0 + H); a.box(xc - 0.5 * IN, cy - bf / 2, Z0 + 0.8 * IN, xc, cy + bf / 2, Z0 + H); a.box(X0 + 0.5 * IN, cy - 0.2 * IN, Z0 + 0.8 * IN, xc - 0.5 * IN, cy + 0.2 * IN, Z0 + H);
  for (const sx of [0.4, 1.6, -0.8]) for (const sy of [-1, 1]) if (sx > 0 || true) boltZ(a, sx > 0 ? X0 + sx * IN * 3 : xc + 0.4 * IN, cy + sy * (bf / 2 + 0.5 * IN), Z0 + 0.8 * IN, Z0 + 0.8 * IN + 0.9 * IN, 0.3 * IN);
  for (let i = 0; i < k; i++) {
    const za = za0 + i * pitch, xp = xc + arm - r - 1.5 * IN, zp = za + 0.5 * IN + r;
    a.box(xc, cy - 1.6 * IN, za, xc + arm, cy + 1.6 * IN, za + 0.5 * IN); for (const s of [-1, 1]) a.box(xc, cy + s * 1.6 * IN - 0.25 * IN, za + 0.5 * IN, xc + arm, cy + s * 1.6 * IN + 0.25 * IN, za + 2.2 * IN);
    a.tube([[xc, cy, za - 13 * IN], [xc + arm * 0.8, cy, za + 0.1 * IN]], [0.8 * IN, 0.8 * IN], 8); a.box(xc, cy - 0.4 * IN, za - 14 * IN, xc + 0.6 * IN, cy + 0.4 * IN, za - 12 * IN);
    a.box(xp - r * 0.9, cy - 3 * IN, za + 0.5 * IN, xp + r * 0.9, cy + 3 * IN, za + 0.5 * IN + 0.4 * IN);
    a.ycyl(cy - plen / 2, cy + plen / 2, xp, zp, r, 24);
    for (const sy of [-1, 1]) { const y = cy + sy * 1.9 * IN, ub = []; ub.push([xp - r - 5, y, za + 0.5 * IN]); for (let q = 0; q <= 12; q++) { const th = m.PI - (m.PI * q) / 12; ub.push([xp + (r + 5) * m.cos(th), y, zp + (r + 5) * m.sin(th)]); } ub.push([xp + r + 5, y, za + 0.5 * IN]); sweep(a, ub, 5.5, 6, [0, 1, 0]); for (const sx of [-1, 1]) hexZ(a, xp + sx * (r + 5), y, za - 0.3 * IN, za, 0.35 * IN); }
    a.rect(xp - r, cy - plen / 2, xp + r, cy + plen / 2, 'EQUIP-DETAIL');
  }
  a.outline(); a.rect(X0, cy - bf / 2, xc, cy + bf / 2, 'EQUIP'); a.rect(xc, cy - 1.6 * IN, xc + arm, cy + 1.6 * IN, 'EQUIP-DETAIL');
  a.log(`Added the column with base plate and bolts, ${k} braced channel arm${k > 1 ? 's' : ''}, each carrying a pipe on a bearing plate with two U-bolts (plan and 3D).`);
}

// ------------------------------------------------------------------------------------------ spools and skids
/** a fire riser: a vertical pipe with flanged gate valve (hand wheel on the side), check valve, flow switch, gauge, test and drain */
function fireRiser(a, v) {
  const { X0, Z0, cy } = a, n = v.n, R = od(n) / 2, cx = X0 + 8 * IN + fo(n), zA = Z0 + 10 * IN, gl = (0.8 * n + 5.5) * IN, zB = zA + gl, cl = gl * 0.95, zC = zB + cl, ztop = zC + 28 * IN;
  const joint = (z) => { fl(a, n, 'z', cx, cy, z, -1); fl(a, n, 'z', cx, cy, z, 1, false); };
  fl(a, n, 'z', cx, cy, Z0, 1); a.cyl(cx, cy, Z0, ztop, R, 24); joint(zA); joint(zB); joint(zC); fl(a, n, 'z', cx, cy, ztop, -1);
  a.cyl(cx, cy, zA, zB, R * 1.35, 26); a.ell(cx, cy, zA + gl / 2, R * 1.4, R * 1.4, gl * 0.4, 20, 8);
  const zv = zA + gl / 2, xb = cx + R * 2.6; a.xcyl(cx, xb, cy, zv, R * 0.9, 20); a.xcyl(xb - R * 0.2, xb, cy, zv, R * 1.2, 20);
  const xw = cx + R * 6.0, wr = R * 2.0; a.xcyl(xb, xw, cy, zv, R * 0.17, 8); for (const s of [-1, 1]) a.tube([[xb, cy + s * R * 0.75, zv], [xw - R * 0.4, cy + s * R * 0.65, zv]], [R * 0.2, R * 0.2], 8); a.box(xw - R * 0.55, cy - R * 0.8, zv - R * 0.2, xw - R * 0.3, cy + R * 0.8, zv + R * 0.2);
  sideWheel(a, xw, cy, zv, wr, m.max(6, R * 0.17));
  const zk = zB + cl / 2; a.cyl(cx, cy, zB, zC, R * 1.3, 26); a.ell(cx, cy, zk, R * 1.45, R * 1.5, cl * 0.38, 20, 8);
  a.ycyl(cy - R * 1.6, cy - R * 1.2, cx, zk, R * 1.1, 22); for (let q = 0; q < 6; q++) { const th = (q / 6) * TAU; a.ycyl(cy - R * 1.75, cy - R * 1.6, cx + R * 0.95 * m.cos(th), zk + R * 0.95 * m.sin(th), R * 0.1, 6); }
  const zs = zC + 8 * IN; a.xcyl(cx - R - 3 * IN, cx - R + 2, cy, zs, 0.9 * IN, 12); a.box(cx - R - 7 * IN, cy - 1.6 * IN, zs - 2.2 * IN, cx - R - 3 * IN, cy + 1.6 * IN, zs + 2.2 * IN); a.xcyl(cx - R - 9 * IN, cx - R - 7 * IN, cy, zs, 0.4 * IN, 8);
  const zg = zC + 17 * IN; a.ycyl(cy - R - 1.4 * IN, cy - R + 2, cx, zg, 0.3 * IN, 8); gauge(a, cx, cy - R - 1.4 * IN, zg, 2 * IN);
  const zd = zC + 4 * IN, tl = 14 * IN; a.xcyl(cx + R * 0.5, cx + tl, cy, zd, 1 * IN, 14); miniBall(a, cx + tl + 2 * IN, cy, zd, 1.1 * IN, 3.4 * IN); a.cyl(cx + tl + 5 * IN, cy, zd - 6 * IN, zd, 0.9 * IN, 10);
  a.outline(); a.circ(cx, cy, fo(n), 'EQUIP-DETAIL'); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.rect(cx, cy - 1.2 * IN, xw, cy + 1.2 * IN, 'EQUIP-DETAIL'); a.line(cx, cy, cx + tl, cy, 'EQUIP-DETAIL');
  a.log('Added the flanged riser with a gate valve (hand wheel on the side), a check valve with cover bolts, the flow switch, the gauge and the test and drain branch with a ball valve (plan and 3D).');
}
/** an in-line circulator pump between two isolation gate valves on a pipe */
function inlinePump(a, v) {
  const { X0, Z0, cy } = a, n = v.n, R = od(n) / 2, zc = Z0 + fo(n) + 2.5 * IN, hp = R * 2.4, gv = R * 5.2, Lh = gv + R * 4.6 + ft(n) * 2.7, cx = X0 + Lh, X1 = X0 + 2 * Lh, mr = (2.6 + 0.65 * n) * IN, ml = mr * 2.8;
  a.xcyl(X0, X1, cy, zc, R, 24); fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X1, -1);
  a.xcyl(cx - hp, cx + hp, cy, zc, R * 1.5, 24); a.ell(cx, cy, zc, hp * 0.9, R * 2.0, R * 2.0, 24, 12);
  for (const s of [-1, 1]) { fl(a, n, 'x', cy, zc, cx + s * hp, -s * -1 * 1, false); fl(a, n, 'x', cy, zc, cx + s * hp, s, true); }
  const zn = zc + R * 1.9; a.cyl(cx, cy, zc, zn + 1 * IN, R * 1.0, 20); a.cyl(cx, cy, zn, zn + 1.4 * IN, R * 1.5, 24);
  for (let q = 0; q < 8; q++) { const th = (q / 8) * TAU; a.cyl(cx + R * 1.3 * m.cos(th), cy + R * 1.3 * m.sin(th), zn + 1.4 * IN, zn + 1.7 * IN, R * 0.12, 6); }
  const zm = zn + 1.4 * IN; a.cyl(cx, cy, zm, zm + ml, mr, 30); finsZ(a, cx, cy, zm + 0.6 * IN, zm + ml * 0.82, mr, 6); a.cyl(cx, cy, zm + ml, zm + ml + mr * 0.5, mr * 0.78, 24); a.ell(cx, cy, zm + ml + mr * 0.5, mr * 0.74, mr * 0.74, mr * 0.28, 18, 6);
  a.box(cx + mr * 0.7, cy - mr * 0.38, zm + ml * 0.35, cx + mr * 1.45, cy + mr * 0.38, zm + ml * 0.7); a.xcyl(cx + mr * 1.45, cx + mr * 1.8, cy, zm + ml * 0.52, mr * 0.12, 6);
  const lg = []; for (let q = 0; q <= 12; q++) { const th = (q / 12) * TAU; lg.push([cx + mr * 0.3 * m.cos(th), cy, zm + ml + mr * 0.78 + mr * 0.22 * (1 + m.sin(th)) / 1]); } 
  a.box(cx - hp * 0.8, cy - R * 1.2, Z0, cx + hp * 0.8, cy + R * 1.2, zc - R * 1.9); a.box(cx - hp, cy - R * 1.6, Z0, cx + hp, cy + R * 1.6, Z0 + 10);
  for (const s of [-1, 1]) { miniGate(a, cx + s * gv, cy, zc, R, R * 2.6); stand(a, cx + s * (gv + R * 3.4), cy, zc, R, Z0); }
  gauge(a, cx, cy - R * 2.0 - 10, zc + R * 0.4, 40);
  a.outline(); a.circ(cx, cy, mr, 'EQUIP'); a.circ(cx, cy, mr * 0.78, 'EQUIP-DETAIL'); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL'); a.rect(cx - hp, cy - R * 1.5, cx + hp, cy + R * 1.5, 'EQUIP-DETAIL');
  a.log('Added the flanged pipe run, the in-line pump casing with bolted flanges and a pedestal, the finned motor with fan cowl and terminal box, two gate valves with hand wheels, two floor stands and a gauge (plan and 3D).');
}
/** a vertical drain pot (knock-out vessel) on four legs with flanged inlet and outlet, manway, level glass and drain */
function drainPot(a, v) {
  const { X0, Z0, cy } = a, ni = v.ni, no = v.no, rs = v.dia * IN / 2, Hs = v.h * IN, legH = v.leg * IN, hd = rs * 0.28, zs0 = Z0 + legH, zs1 = zs0 + Hs, cx = X0 + rs;
  a.cyl(cx, cy, zs0, zs1, rs, 40); a.ell(cx, cy, zs1, rs, rs, hd, 30, 8); a.ell(cx, cy, zs0, rs, rs, hd, 30, 8);
  for (let q = 0; q < 4; q++) { const th = (q / 4) * TAU + m.PI / 4, x = cx + rs * 0.86 * m.cos(th), y = cy + rs * 0.86 * m.sin(th); a.tube([[x, y, Z0 + 0.7 * IN], [x, y, zs0 + hd * 0.2]], [1.4 * IN, 1.4 * IN], 8); a.box(x - 2.2 * IN, y - 2.2 * IN, Z0, x + 2.2 * IN, y + 2.2 * IN, Z0 + 0.7 * IN); a.cyl(x, y, zs0, zs0 + hd * 0.2 + 0.1 * IN, 1.9 * IN, 8); }
  const zi = zs0 + Hs * 0.72, ln = m.max(6 * IN, ft(ni) * 2.7 + 3 * IN); a.xcyl(cx + rs - 6, cx + rs + ln, cy, zi, od(ni) / 2, 20); a.xcyl(cx + rs - 4, cx + rs + 1 * IN, cy, zi, od(ni) / 2 * 1.35, 20); fl(a, ni, 'x', cy, zi, cx + rs + ln, -1);
  const ln2 = m.max(6 * IN, ft(no) * 2.7 + 3 * IN); a.cyl(cx, cy, zs1 + hd * 0.6, zs1 + hd + ln2, od(no) / 2, 20); fl(a, no, 'z', cx, cy, zs1 + hd + ln2, -1);
  const zb = zs0 - hd - 5 * IN; a.cyl(cx, cy, zb, zs0 - hd * 0.6, 1.4 * IN, 14); fl(a, 2, 'z', cx, cy, zb, 1);
  const mr = v.dia >= 24 ? 7 * IN : 3 * IN, zm = zs0 + Hs * 0.35; a.ycyl(cy - rs - 2 * IN, cy - rs + 6, cx, zm, mr, 26); a.ycyl(cy - rs - 2.8 * IN, cy - rs - 2 * IN, cx, zm, mr * 1.25, 26);
  for (let q = 0; q < 8; q++) { const th = (q / 8) * TAU; a.ycyl(cy - rs - 3.3 * IN, cy - rs - 2.8 * IN, cx + mr * 1.12 * m.cos(th), zm + mr * 1.12 * m.sin(th), 0.4 * IN, 6); }
  const gx = cx - rs * 0.45, gy = cy - rs * 0.893 - 3.5 * IN, g0 = zs0 + Hs * 0.15, g1 = zs0 + Hs * 0.85;
  a.cyl(gx, gy, g0, g1, 0.6 * IN, 12); for (const z of [g0, g1]) { a.box(gx - 0.8 * IN, gy - 0.8 * IN, z - 0.9 * IN, gx + 0.8 * IN, gy + 0.8 * IN, z + 0.9 * IN); a.ycyl(gy, gy + 3 * IN, gx, z, 0.4 * IN, 8); }
  for (const s of [-1, 1]) a.cyl(gx + s * 1.0 * IN, gy, g0, g1, 0.14 * IN, 6);
  gauge(a, cx + rs * 0.4, cy - rs * 0.9 - 2 * IN, zs1 - Hs * 0.08, 2.2 * IN);
  a.outline(); a.circ(cx, cy, rs, 'EQUIP'); a.circ(cx, cy, rs * 0.7, 'EQUIP-DETAIL'); a.rect(cx + rs, cy - od(ni) / 2, cx + rs + ln, cy + od(ni) / 2, 'EQUIP-DETAIL'); a.circ(cx, cy, od(no) / 2, 'EQUIP-DETAIL');
  a.log('Added the cylindrical shell with two dished heads on four legs with base plates, the flanged side inlet with reinforcing collar, the flanged top outlet, the bottom drain with flange, a bolted cover on the manway, the level glass with end cocks and guard rods, and a gauge (plan and 3D).');
}
/** an in-line air separator: a vertical vessel with flanged side connections, vent on top, drain below, three legs */
function airSep(a, v) {
  const { X0, Z0, cy } = a, n = v.n, R = od(n) / 2, rv = (2.4 * n + 3.4) * IN / 2, Hv = rv * 2 * 1.9, hd = rv * 0.3, Ln = rv + ft(n) * 3 + 3 * IN, legH = 10 * IN, cx = X0 + Ln, X1 = cx + Ln, zb = Z0 + legH, zc = zb + Hv * 0.55, zt = zb + Hv;
  a.cyl(cx, cy, zb, zt, rv, 40); a.ell(cx, cy, zt, rv, rv, hd, 30, 8); a.ell(cx, cy, zb, rv, rv, hd, 30, 8);
  a.xcyl(X0, cx - rv + 4, cy, zc, R * 1.05, 22); a.xcyl(cx + rv - 4, X1, cy, zc, R * 1.05, 22); fl(a, n, 'x', cy, zc, X0, 1); fl(a, n, 'x', cy, zc, X1, -1);
  a.xcyl(cx - rv, cx - rv + 1.2 * IN, cy, zc, R * 1.4, 22); a.xcyl(cx + rv - 1.2 * IN, cx + rv, cy, zc, R * 1.4, 22);
  a.cyl(cx, cy, zt + hd * 0.7, zt + hd + 3 * IN, 0.55 * IN, 10); a.ell(cx, cy, zt + hd + 5 * IN, 1.6 * IN, 1.6 * IN, 2.4 * IN, 14, 8); a.cyl(cx, cy, zt + hd + 7.2 * IN, zt + hd + 8.2 * IN, 0.7 * IN, 10);
  const zd = zb - hd - 3 * IN; a.cyl(cx, cy, zd, zb - hd * 0.6, 1.0 * IN, 12); hexZ(a, cx, cy, zd - 0.8 * IN, zd, 1.2 * IN);
  for (let q = 0; q < 3; q++) { const th = (q / 3) * TAU + 0.5, x = cx + rv * 0.82 * m.cos(th), y = cy + rv * 0.82 * m.sin(th); a.tube([[x, y, Z0 + 0.7 * IN], [x, y, zb + Hv * 0.08]], [1.2 * IN, 1.2 * IN], 8); a.box(x - 2 * IN, y - 2 * IN, Z0, x + 2 * IN, y + 2 * IN, Z0 + 0.7 * IN); }
  a.ycyl(cy - rv - 1.5 * IN, cy - rv * 0.97, cx - rv * 0.45, zt - Hv * 0.12, 0.7 * IN, 8); gauge(a, cx - rv * 0.45, cy - rv - 1.5 * IN, zt - Hv * 0.12, 2 * IN);
  a.box(cx + rv * 0.15, cy - rv - 0.3 * IN, zb + Hv * 0.28, cx + rv * 0.5, cy - rv * 0.9, zb + Hv * 0.38);
  a.outline(); a.circ(cx, cy, rv, 'EQUIP'); a.circ(cx, cy, rv * 0.7, 'EQUIP-DETAIL'); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL'); a.circ(cx, cy, 1.6 * IN, 'EQUIP-DETAIL');
  a.log('Added the cylindrical vessel with two dished heads on three legs, the flanged inlet and outlet on one centre line with reinforcing collars, the air vent with float body on top, the drain with plug below, a gauge and a nameplate (plan and 3D).');
}

// ------------------------------------------------------------------------------------------ families
const sz = (n) => `${n} in`;
const FAMS = [
  // ===================================================== fittings =====================================================
  fam({ cat: 'piping/fittings', title: 'Generic mitred 90 degree pipe bend', desc: (v) => `${v.n} in 90 degree bend made of welded straight cuts: ${v.mi} mitre joint${v.mi > 1 ? 's' : ''} with weld beads between two straight legs, bevelled ends.`,
    vs: rowsOf(mitre, [[4, 1], [8, 2], [12, 2], [16, 3], [18, 3], [20, 3], [24, 4]].map(([n, mi]) => [`${n} in, ${mi}-joint`, { n, mi }])), build: mitre }),
  fam({ cat: 'piping/fittings', title: 'Generic flanged pipe tee', desc: (v) => `${v.n} in ${v.nb === v.n ? 'equal' : `by ${v.nb} in reducing`} tee: a run with a bolted flange at each end and a flanged branch rising from a rounded crotch.`,
    vs: rowsOf(ftee, [[3, 3], [6, 6], [8, 8], [12, 12], [8, 4], [12, 6], [16, 8]].map(([n, nb]) => [nb === n ? `${n} in equal` : `${n} by ${nb} in reducing`, { n, nb }])), build: ftee }),
  fam({ cat: 'piping/fittings', title: 'Generic corrugated flexible hose assembly', desc: (v) => `${v.n} in corrugated flexible hose with a 90 degree bend, ${v.L} in legs and ${v.fl ? 'a bolted flange with ferrule' : 'a ferrule, hex nut and threaded tail'} on each end.`,
    vs: rowsOf(hose, [[1, 8, false], [2, 12, false], [3, 16, false], [4, 20, false], [3, 18, true], [4, 22, true], [6, 28, true], [8, 34, true]].map(([n, L, fl2]) => [`${n} in, ${fl2 ? 'flanged' : 'threaded'} ends`, { n, L, fl: fl2 }])), build: hose }),
  // ===================================================== valves =====================================================
  fam({ cat: 'piping/valves', title: 'Generic flanged three-way ball valve', desc: (v) => `${v.n} in flanged three-way ball valve: left, right and downward flanged ports on a round body with end rings, a stem neck with stop plate and a lever with grip sleeve.`,
    vs: rowsOf(threeWay, [[2, 10], [3, 12], [4, 14], [6, 18], [8, 22]].map(([n, ff]) => [sz(n), { n, ff }])), build: threeWay }),
  fam({ cat: 'piping/valves', title: 'Generic chain wheel gate valve', desc: (v) => `${v.n} in flanged gate valve with a yoke and rising stem, a grooved chain wheel and a chain loop hanging ${v.drop} in.`,
    vs: rowsOf(chainGate, [[8, 15, 40], [12, 19, 48], [16, 24, 60], [20, 28, 72], [24, 32, 84]].map(([n, ff, drop]) => [`${n} in, ${drop} in chain`, { n, ff, drop }])), build: chainGate }),
  fam({ cat: 'piping/valves', title: 'Generic motorized butterfly valve', desc: (v) => `${v.n} in wafer butterfly valve between bolted flanges, with an electric actuator: gearbox, position dome, finned motor with terminal box and a side hand wheel.`,
    vs: rowsOf(motBfly, [6, 8, 12, 16, 24].map((n) => [sz(n), { n }])), build: motBfly }),
  fam({ cat: 'piping/valves', title: 'Generic threaded bronze gate valve', desc: (v) => `${v.n} in threaded gate valve: hex collars and threaded tails, a rounded body, a round bonnet with hex nuts, a rising stem and a round hand wheel.`,
    vs: rowsOf(thrGate, [[0.5, 2.6], [0.75, 3.0], [1.5, 4.2], [2, 4.9]].map(([n, ff]) => [sz(n), { n, ff }])), build: thrGate }),
  fam({ cat: 'piping/valves', title: 'Generic instrument valve manifold', desc: (v) => `Instrument manifold with a bolted flange pad, a body block with side ports and ${v.nv} bonneted T-handle valves${v.vents ? ' plus two front vent valves' : ''}.`,
    vs: rowsOf(instMan, [['two valve, block and bleed', { nv: 2, vents: 0 }], ['three valve, with equalizer', { nv: 3, vents: 0 }], ['five valve, with two vents', { nv: 3, vents: 2 }]]), build: instMan }),
  // ===================================================== supports =====================================================
  fam({ cat: 'piping/supports', title: 'Generic hydraulic snubber on wall bracket', desc: (v) => `${v.n} in pipe restrained by a hydraulic snubber: a bolted wall plate with clevis bracket, a snubber cylinder with reservoir, a piston rod and a split clamp with lug on the pipe.`,
    vs: rowsOf(snubber, [[4, 1.6, 18, 12], [8, 2.2, 24, 14], [12, 2.8, 30, 16], [16, 3.4, 36, 18], [20, 4.0, 42, 20]].map(([n, sr, ls, zp]) => [`${n} in pipe, ${ls} in snubber`, { n, sr, ls, zp }])), build: snubber }),
  fam({ cat: 'piping/supports', title: 'Generic duckfoot elbow support', desc: (v) => `${v.n} in pipe coming down into a long-radius bend carried by a duckfoot: a base plate with four anchor bolts, two web ribs, end gussets and a bearing saddle.`,
    vs: rowsOf(duckfoot, [[4, 6], [6, 8], [8, 10], [12, 12], [16, 14], [20, 16]].map(([n, sh]) => [`${n} in`, { n, sh }])), build: duckfoot }),
  fam({ cat: 'piping/supports', title: 'Generic spring stand pipe support', desc: (v) => `${v.n} in pipe on a variable spring stand: a base plate with bolts, a spring housing, a coil spring, three tie rods, a load plate, a saddle with side guides and a travel scale.`,
    vs: rowsOf(springStand, [[4, 8, 12], [8, 10, 14], [12, 12, 16], [16, 14, 18], [20, 16, 20]].map(([n, can, canh]) => [`${n} in pipe, ${can} in spring can`, { n, can, canh }])), build: springStand }),
  fam({ cat: 'piping/supports', title: 'Generic cantilever pipe bracket on column', desc: (v) => `${v.n} in pipe on a steel column with ${v.arms} braced channel arm${v.arms > 1 ? 's' : ''}, each with a bearing plate and two U-bolts, on a base plate with bolts.`,
    vs: rowsOf(cantilever, [[2, 1], [4, 1], [6, 2], [8, 2], [12, 2], [16, 3]].map(([n, arms]) => [`${n} in, ${arms} arm${arms > 1 ? 's' : ''}`, { n, arms }])), build: cantilever }),
  // ===================================================== spools =====================================================
  fam({ cat: 'piping/spools', title: 'Generic fire riser assembly', desc: (v) => `${v.n} in fire riser: a flanged vertical pipe with a gate valve (hand wheel on the side), a check valve with cover bolts, a flow switch, a gauge and a test and drain branch with a ball valve.`,
    vs: rowsOf(fireRiser, [2.5, 3, 4, 6, 8].map((n) => [`${n} in`, { n }])), build: fireRiser }),
  fam({ cat: 'piping/spools', title: 'Generic in-line circulator pump set', desc: (v) => `${v.n} in in-line pump between two gate valves on a flanged pipe: a pump casing on a pedestal, a finned motor with fan cowl and terminal box, two floor stands and a gauge.`,
    vs: rowsOf(inlinePump, [2, 3, 4, 6, 8, 10].map((n) => [`${n} in line`, { n }])), build: inlinePump }),
  fam({ cat: 'piping/spools', title: 'Generic vertical drain pot on legs', desc: (v) => `${v.dia} in by ${v.h} in vertical drain pot: a shell with two dished heads on four legs, a ${v.ni} in flanged side inlet, a ${v.no} in flanged top outlet, a bottom drain, a bolted manway cover and a level glass.`,
    vs: rowsOf(drainPot, [[12, 36, 18, 2, 2], [16, 48, 20, 3, 3], [24, 60, 22, 4, 4], [30, 72, 24, 6, 6], [36, 84, 26, 6, 8]].map(([dia, h, leg, ni, no]) => [`${dia} in by ${h} in`, { dia, h, leg, ni, no }])), build: drainPot }),
  fam({ cat: 'piping/spools', title: 'Generic in-line air separator', desc: (v) => `${v.n} in in-line air separator: a vertical vessel on three legs with flanged inlet and outlet on one centre line, an air vent with float body on top, a drain below and a gauge.`,
    vs: rowsOf(airSep, [2, 3, 4, 6, 8, 12].map((n) => [sz(n), { n }])), build: airSep }),
];
for (const f of FAMS) { const b = f.build; f.build = (a, v) => { a.X0 += v._lx || 0; a.Z0 += v._lz || 0; return b(a, v); }; }
export default FAMS;
