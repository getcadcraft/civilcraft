/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, speedrun (168 more: new families only). Original geometry; generic shapes, no franchise, character, brand or game. */
import { fam, cab, tbl, T } from './r4-kit.mjs';

const IN = 25.4, m = Math, TAU = m.PI * 2;
const C = (n, lo, hi) => m.max(lo, m.min(hi, n));

// ------------------------------------------------------------------------------------------ helpers
/** twice the signed area of a polygon (positive = counter-clockwise) */
function area2(p) { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s; }
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length; if (area2(poly) < 0) poly = poly.slice().reverse();
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length; if (area2(poly) > 0) poly = poly.slice().reverse();
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** extrude a star-shaped (not necessarily convex) polygon [x,y] between z0 and z1, fanned from its centre */
function prismS(a, poly, z0, z1) {
  const n = poly.length, cx = poly.reduce((s, p) => s + p[0], 0) / n, cy = poly.reduce((s, p) => s + p[1], 0) / n;
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[cx, cy, z0], [q[0], q[1], z0], [p[0], p[1], z0]], [[cx, cy, z1], [p[0], p[1], z1], [q[0], q[1], z1]], [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1]], [[p[0], p[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]]); }
  return a;
}
/** a star outline with n points, outer radius ro, inner ri */
function starPts(cx, cy, ro, ri, n = 5, rot = 0) { const o = []; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, t = rot + (i * m.PI) / n; o.push([cx + r * m.cos(t), cy + r * m.sin(t)]); } return o; }
/** a body of revolution about the vertical axis at (cx, cy): prof = [[z above z0, radius], …] bottom to top */
function lathe(a, cx, cy, z0, prof, seg = 20) { a.tube(prof.map(([z]) => [cx, cy, z0 + z]), prof.map(([, r]) => m.max(r, 0.01)), seg); return a; }
/** a body of revolution about a lateral (x) axis */
function latheX(a, y, z, x0, prof, seg = 16) { a.tube(prof.map(([x]) => [x0 + x, y, z]), prof.map(([, r]) => m.max(r, 0.01)), seg); return a; }
/** a ring of n small boxes (merlons, studs, teeth) at radius r, half-size s, height h from z0 */
function ringOf(a, cx, cy, r, n, z0, h, s, rot = 0) { for (let i = 0; i < n; i++) { const t = rot + (i * TAU) / n, x = cx + r * m.cos(t), y = cy + r * m.sin(t); a.box(x - s, y - s, z0, x + s, y + s, z0 + h); } }
/** a cone along y from y0 (base radius r) to y1 (tip) at (x, z) */
function ycone(a, y0, y1, x, z, r) { a.tube([[x, y0, z], [x, y1, z]], [r, 0.01], 12); }
/** convex polyhedron from a point set: every plane with all points on one side becomes a (fan-triangulated) face */
function hull(a, P, sx = 1, ox = 0, oy = 0, oz = 0) {
  const n = P.length, seen = new Set(), faces = [], sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], dt = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cen = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let nv = cr(sub(P[j], P[i]), sub(P[k], P[i])); const L = m.hypot(...nv); if (L < 1e-9) continue; nv = nv.map((x) => x / L);
    const d = dt(nv, P[i]); let pos = 0, neg = 0; const on = [];
    for (let q = 0; q < n; q++) { const e = dt(nv, P[q]) - d; if (e > 1e-6) pos++; else if (e < -1e-6) neg++; else on.push(q); }
    if (pos && neg) continue;
    const key = on.join(','); if (seen.has(key)) continue; seen.add(key);
    if (dt(nv, sub(cen, P[i])) > 0) nv = nv.map((x) => -x);
    const c0 = [0, 1, 2].map((q) => on.reduce((s, p) => s + P[p][q], 0) / on.length);
    const ref = m.abs(nv[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u0 = cr(nv, ref), ul = m.hypot(...u0), u = u0.map((x) => x / ul), w = cr(nv, u);
    on.sort((p, q) => m.atan2(dt(sub(P[p], c0), w), dt(sub(P[p], c0), u)) - m.atan2(dt(sub(P[q], c0), w), dt(sub(P[q], c0), u)));
    const T3 = (p) => [ox + P[p][0] * sx, oy + P[p][1] * sx, oz + P[p][2] * sx];
    for (let q = 1; q < on.length - 1; q++) a.t.push([T3(on[0]), T3(on[q]), T3(on[q + 1])]);
    faces.push({ c: [ox + c0[0] * sx, oy + c0[1] * sx, oz + c0[2] * sx], n: nv });
  }
  return faces;
}
/** a ball */
function ball(a, x, y, z, r, nu = 12, nv = 7) { a.ell(x, y, z, r, r, r, nu, nv); }
/** a wheel on a lateral axle at (x, y), radius r, centre height z, width w, with hub */
function whl(a, x, y, z, r, w) { a.xcyl(x - w / 2, x + w / 2, y, z, r, 16); a.xcyl(x - w / 2 - 3, x + w / 2 + 3, y, z, r * 0.45, 10); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL'); }
/** a post-and-rail from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3) {
  a.tube([[x0, y0, z1], [x1, y1, z1]], [t, t], 6);
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** seven-segment digit made of boxes in the X-Z plane facing -Y; x,z = lower left; w,h = size; t = bar width; y = front face */
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function digit(a, ch, x, z, w, h, t, y) {
  const s = SEG[ch] || '', d = m.max(8, h * 0.06), bar = (x0, z0, x1, z1) => a.box(x0, y - d, z0, x1, y, z1), hh = h / 2;
  if (s.includes('a')) bar(x + t, z + h - t, x + w - t, z + h); if (s.includes('g')) bar(x + t, z + hh - t / 2, x + w - t, z + hh + t / 2); if (s.includes('d')) bar(x + t, z, x + w - t, z + t);
  if (s.includes('f')) bar(x, z + hh, x + t, z + h - t); if (s.includes('b')) bar(x + w - t, z + hh, x + w, z + h - t); if (s.includes('e')) bar(x, z + t, x + t, z + hh); if (s.includes('c')) bar(x + w - t, z + t, x + w, z + hh);
}
/** extrude a star-shaped polygon given as [x, z] points between y0 and y1 (facing -Y) */
function prismSY(a, poly, y0, y1) {
  const n = poly.length, cx = poly.reduce((s, p) => s + p[0], 0) / n, cz = poly.reduce((s, p) => s + p[1], 0) / n;
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[cx, y0, cz], [p[0], y0, p[1]], [q[0], y0, q[1]]], [[cx, y1, cz], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]]], [[p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]]); }
  return a;
}
/** a curved band (annular sector) about centre (x0, y0) from radius r0 to r1 between angles t0..t1 (radians), z0..z1, in steps convex quads */
function arcBand(a, x0, y0, r0, r1, t0, t1, z0, z1, steps = 12) {
  for (let i = 0; i < steps; i++) {
    const s = t0 + ((t1 - t0) * i) / steps, e = t0 + ((t1 - t0) * (i + 1)) / steps, p = [[x0 + r0 * m.cos(s), y0 + r0 * m.sin(s)], [x0 + r1 * m.cos(s), y0 + r1 * m.sin(s)], [x0 + r1 * m.cos(e), y0 + r1 * m.sin(e)], [x0 + r0 * m.cos(e), y0 + r0 * m.sin(e)]];
    a.prism(area2(p) < 0 ? p.slice().reverse() : p, z0, z1);
  }
}
/** a one-piece wheel on a lateral axle: tyre, rim and hub */
function tyre(a, x, y, z, r, w) { a.xcyl(x - w / 2, x + w / 2, y, z, r, 18); a.xcyl(x - w / 2 - 2, x + w / 2 + 2, y, z, r * 0.55, 12); a.xcyl(x - w / 2 - 4, x + w / 2 + 4, y, z, r * 0.2, 8); a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL'); }
/** a monitor panel facing -Y: bezel frame, screen, from (x, z) lower left, width w, height h, front face y */
function panel(a, x, z, w, h, y, th) { a.box(x, y, z, x + w, y + th, z + h); a.frame(x - 2, z - 2, x + w + 2, z + h + 2, y - 2, y + 4, w * 0.012 + 2); a.box(x + w * 0.012, y - 3, z + w * 0.012, x + w - w * 0.012, y - 2, z + h - w * 0.012); }

/** a horizontal ring (torus-ish) about a vertical axis: centre (x, y, z), ring radius R, tube radius r */
function ringXY(a, x, y, z, R, r, seg = 20) { a.tube(Array.from({ length: seg + 1 }, (_, i) => [x + R * m.cos((i / seg) * TAU), y + R * m.sin((i / seg) * TAU), z]), Array(seg + 1).fill(r), 6); }
/** a ring in the X-Z plane (facing -Y) */
function ringXZ(a, x, y, z, R, r, seg = 24) { a.tube(Array.from({ length: seg + 1 }, (_, i) => [x + R * m.cos((i / seg) * TAU), y, z + R * m.sin((i / seg) * TAU)]), Array(seg + 1).fill(r), 6); }
/** a rounded dome (mouse, handheld body): rings of an ellipse stepping in, convex hull. top ring pushed back by hump (0..1) */
function dome(a, cx, cy, z0, rx, ry, h, hump = 0.25, n = 14) {
  const P = []; for (const [f, s, sh] of [[0, 1, 0], [0.45, 0.98, 0], [0.8, 0.82, hump * 0.5], [1, 0.5, hump]]) for (let i = 0; i < n; i++) { const t = (i / n) * TAU; P.push([cx + rx * s * m.cos(t), cy + ry * s * m.sin(t) + ry * sh, z0 + h * f]); } return hull(a, P);
}
/** three splayed tripod legs from (cx, cy, zTop) to a foot circle of radius R at z0 */
function legs3(a, cx, cy, zTop, z0, R, r = 12) { for (let i = 0; i < 3; i++) { const t = (i / 3) * TAU + m.PI / 2; a.tube([[cx, cy, zTop], [cx + R * m.cos(t), cy + R * m.sin(t), z0 + r]], [r, r * 0.8], 6); a.cyl(cx + R * m.cos(t), cy + R * m.sin(t), z0, z0 + r * 1.2, r * 1.1, 8); } }
/** star base of five feet with casters-ish bumps */
function star5(a, cx, cy, z0, R, r = 14) { for (let i = 0; i < 5; i++) { const t = (i / 5) * TAU + m.PI / 2, x = cx + R * m.cos(t), y = cy + R * m.sin(t); a.tube([[cx, cy, z0 + r * 1.6], [x, y, z0 + r * 1.2]], [r * 1.1, r * 0.8], 6); a.cyl(x, y, z0, z0 + r * 1.6, r * 0.9, 8); } }
/** a small cup for shelves: foot, stem, bowl, two ear handles */
function cup(a, x, y, z, h, rad) { lathe(a, x, y, z, [[0, rad * 0.5], [h * 0.06, rad * 0.5], [h * 0.1, rad * 0.14], [h * 0.38, rad * 0.14], [h * 0.46, rad * 0.4], [h * 0.82, rad * 0.55], [h, rad * 0.5]], 14); for (const s of [-1, 1]) a.tube([[x + s * rad * 0.5, y, z + h * 0.78], [x + s * rad * 0.9, y, z + h * 0.7], [x + s * rad * 0.75, y, z + h * 0.52]], [rad * 0.06, rad * 0.06, rad * 0.06], 5); }
const TC = (n) => n;
export default [
// ============================================================================================ speedrun/setups
fam({ cat: 'speedrun/setups', title: 'Generic electric standing desk, two-column frame',
  desc: (v) => `Sit-stand desk: a ${v.top} top on two telescoping columns with floor feet and a crossbar${v.dual ? ', a motor housing on each column' : ''}, a keypad at the front edge and a rear cable tray${v.hook ? ', plus a side headset hook' : ''}.`,
  vs: [
    ['48 x 24 in, seated height', 48, 24, 29, 0, { top: 'laminate', dual: false }],
    ['55 x 28 in, seated height', 55, 28, 29, 0, { top: 'laminate', dual: false }],
    ['60 x 30 in, seated height, dual motor', 60, 30, 29, 0, { top: 'laminate', dual: true }],
    ['60 x 30 in, standing height, dual motor', 60, 30, 46, 0, { top: 'laminate', dual: true }],
    ['72 x 30 in, standing height, dual motor', 72, 30, 46, 0, { top: 'bamboo', dual: true }],
    ['72 x 30 in, seated height, headset hook', 72, 30, 29, 0, { top: 'bamboo', dual: true, hook: true }],
    ['80 x 32 in, standing height, headset hook', 80, 32, 46, 0, { top: 'bamboo', dual: true, hook: true }],
    ['48 x 24 in, standing height, compact', 48, 24, 46, 0, { top: 'laminate', dual: false }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, tt = 1.1 * IN, zt = Z0 + H, mid = (YF + YB) / 2, zu = zt - tt;
    a.box(X0, YF, zu, X1, YB, zt); a.outline();
    for (const x of [X0 + W * 0.13, X1 - W * 0.13]) {
      a.box(x - 1.6 * IN, YF + 2.5 * IN, Z0, x + 1.6 * IN, YB - 2.5 * IN, Z0 + 1.8 * IN);
      a.box(x - 1.5 * IN, mid - 1.5 * IN, Z0 + 1.8 * IN, x + 1.5 * IN, mid + 1.5 * IN, Z0 + (zu - Z0) * 0.55);
      a.box(x - 1.2 * IN, mid - 1.2 * IN, Z0 + (zu - Z0) * 0.5, x + 1.2 * IN, mid + 1.2 * IN, zu - 1.2 * IN);
      a.box(x - 3 * IN, YF + 3 * IN, zu - 1.2 * IN, x + 3 * IN, YB - 3 * IN, zu);
      if (v.dual) a.box(x - 2 * IN, mid + 1.6 * IN, Z0 + (zu - Z0) * 0.55, x + 2 * IN, mid + 3.6 * IN, Z0 + (zu - Z0) * 0.55 + 6 * IN);
      a.rect(x - 1.6 * IN, YF + 2.5 * IN, x + 1.6 * IN, YB - 2.5 * IN, 'EQUIP-HIDDEN');
    }
    a.box(X0 + W * 0.13, mid - 0.9 * IN, zu - 3.4 * IN, X1 - W * 0.13, mid + 0.9 * IN, zu - 1.4 * IN);
    a.box(X1 - 11 * IN, YF + 0.4 * IN, zu - 1.8 * IN, X1 - 5 * IN, YF + 2.2 * IN, zu); a.box(X1 - 10 * IN, YF, zu - 1.4 * IN, X1 - 8.5 * IN, YF + 0.4 * IN, zu - 0.9 * IN);
    a.box(X0 + W * 0.2, YB - 4.5 * IN, zu - 3 * IN, X1 - W * 0.2, YB - 1.2 * IN, zu - 2.6 * IN); a.box(X0 + W * 0.2, YB - 4.5 * IN, zu - 3 * IN, X1 - W * 0.2, YB - 4.1 * IN, zu - 1.2 * IN);
    if (v.hook) { a.box(X1 - 1.2 * IN, mid - 0.4 * IN, zu - 0.5 * IN, X1, mid + 0.4 * IN, zu - 0.1 * IN); a.tube([[X1 - 0.6 * IN, mid, zu - 0.5 * IN], [X1 + 0, mid, zu - 3 * IN], [X1 - 2 * IN, mid, zu - 3.4 * IN]], [0.3 * IN, 0.3 * IN, 0.3 * IN], 6); }
    a.line(X0 + W * 0.2, YB - 4.5 * IN, X1 - W * 0.2, YB - 4.5 * IN); a.rect(X1 - 11 * IN, YF, X1 - 5 * IN, YF + 2.2 * IN, 'EQUIP-DETAIL');
    a.log('Added the top, telescoping columns with feet and brackets, crossbar, keypad, cable tray and hook where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/setups', title: 'Generic desk monitor riser shelf',
  desc: (v) => `Raised shelf for a monitor with a ${v.pan ? 'full-height side panel' : 'slab'} leg at each end${v.drawer ? ', a centre drawer with a bar handle under the shelf' : ''}${v.usb ? ', a front strip of USB ports and a phone slot on top' : ''}${v.tier ? ' and a second rear tier for speakers' : ''}.`,
  vs: [
    ['20 in, open', 20, 9, 4, 0, { pan: false }],
    ['27 in, open', 27, 10, 4.5, 0, { pan: false }],
    ['32 in, side panels', 32, 10, 5, 0, { pan: true }],
    ['32 in, drawer', 32, 10, 5, 0, { pan: true, drawer: true }],
    ['40 in, drawer and USB strip', 40, 11, 5.5, 0, { pan: true, drawer: true, usb: true }],
    ['40 in, two tiers', 40, 11, 9, 0, { pan: true, tier: true }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W, cx } = a, t = 0.7 * IN, zt = Z0 + (v.tier ? H * 0.55 : H);
    a.box(X0, YF, zt - t, X1, YB, zt); a.outline();
    for (const [x0, x1] of [[X0, X0 + t * 1.6], [X1 - t * 1.6, X1]]) a.box(x0, YF + (v.pan ? 0 : 1 * IN), Z0, x1, YB - (v.pan ? 0 : 1 * IN), zt - t);
    if (v.drawer) { a.box(cx - 5 * IN, YF, Z0 + 0.3 * IN, cx + 5 * IN, YF + 0.5 * IN, zt - t - 0.3 * IN); a.box(cx - 2 * IN, YF - 0.6 * IN, (Z0 + zt - t) / 2 - 0.2 * IN, cx + 2 * IN, YF, (Z0 + zt - t) / 2 + 0.2 * IN); a.box(cx - 5 * IN, YF + 0.5 * IN, Z0, cx + 5 * IN, YB, Z0 + 0.3 * IN); }
    else if (!v.pan) a.box(X0 + t, YB - 0.5 * IN, Z0 + 0.8 * IN, X1 - t, YB, zt - t);
    if (v.usb) { a.box(X0 + 3 * IN, YF - 0.2 * IN, zt - t * 1.3, X0 + 9 * IN, YF + 0.5 * IN, zt - 0.1 * IN); for (let i = 0; i < 3; i++) a.box(X0 + 3.6 * IN + i * 1.7 * IN, YF - 0.4 * IN, zt - 0.85 * IN, X0 + 4.8 * IN + i * 1.7 * IN, YF - 0.2 * IN, zt - 0.5 * IN); a.box(X1 - 8 * IN, YF + 2 * IN, zt, X1 - 3 * IN, YF + 2.5 * IN, zt + 0.5 * IN); a.box(X1 - 8 * IN, YF + 3.5 * IN, zt, X1 - 3 * IN, YF + 4 * IN, zt + 0.5 * IN); }
    if (v.tier) { const z1 = Z0 + H; a.box(X0 + 1 * IN, YB - 5 * IN, zt, X0 + t * 2, YB - 1 * IN, z1 - t); a.box(X1 - t * 2, YB - 5 * IN, zt, X1 - 1 * IN, YB - 1 * IN, z1 - t); a.box(X0 + 1 * IN, YB - 5.5 * IN, z1 - t, X1 - 1 * IN, YB - 0.5 * IN, z1); a.rect(X0 + 1 * IN, YB - 5.5 * IN, X1 - 1 * IN, YB - 0.5 * IN, 'EQUIP-DETAIL'); }
    a.line(X0 + t * 1.6, YF, X0 + t * 1.6, YB, 'EQUIP-HIDDEN'); a.line(X1 - t * 1.6, YF, X1 - t * 1.6, YB, 'EQUIP-HIDDEN');
    a.log('Added the shelf, end legs or panels, drawer, USB strip, phone slot and upper tier where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/setups', title: 'Generic floor pole stand for multiple monitors',
  desc: (v) => `Floor stand with a weighted base plate, a round pole, a cross arm and ${v.n} flat monitor${v.n > 1 ? 's' : ''} (${v.diag} in class) on swivel mounts, with a cable clip down the pole.`,
  vs: [
    ['1 screen, 24 in class', 25, 20, 62, 0, { n: 1, diag: 24 }],
    ['2 screens, 24 in class', 44, 20, 62, 0, { n: 2, diag: 24 }],
    ['3 screens, 24 in class', 65, 20, 62, 0, { n: 3, diag: 24 }],
    ['2 screens, 27 in class', 49, 20, 64, 0, { n: 2, diag: 27 }],
    ['3 screens, 27 in class', 73, 20, 64, 0, { n: 3, diag: 27 }],
    ['2 screens, 32 in class', 57, 22, 66, 0, { n: 2, diag: 32 }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H } = a, sw = v.diag * 0.872 * IN, sh = v.diag * 0.49 * IN, py = YB - 7 * IN, zc = Z0 + H - sh / 2 - 1 * IN, bw = Math.min(24 * IN, a.W * 0.9);
    a.box(cx - bw / 2, YF, Z0, cx + bw / 2, YB, Z0 + 1 * IN); a.outline(); a.rect(cx - bw / 2, YF, cx + bw / 2, YB, 'EQUIP-DETAIL');
    a.cyl(cx, py, Z0 + 1 * IN, Z0 + H - 1 * IN, 1.2 * IN, 14); a.cyl(cx, py, Z0 + 1 * IN, Z0 + 4 * IN, 2.4 * IN, 14);
    a.box(X0 + 0.5 * IN, py - 1 * IN, zc - 1 * IN, X1 - 0.5 * IN, py + 1 * IN, zc + 1 * IN);
    a.box(cx - 0.8 * IN, py - 2.2 * IN, Z0 + 20 * IN, cx + 0.8 * IN, py - 1.2 * IN, Z0 + 26 * IN);
    for (let i = 0; i < v.n; i++) { const x = X0 + a.W / 2 + (i - (v.n - 1) / 2) * (sw + 1.5 * IN) - sw / 2; panel(a, x, zc - sh / 2, sw, sh, py - 3.5 * IN, 1.1 * IN); a.box(x + sw / 2 - 1.2 * IN, py - 2.4 * IN, zc - 1.2 * IN, x + sw / 2 + 1.2 * IN, py - 1 * IN, zc + 1.2 * IN); a.rect(x, py - 3.5 * IN, x + sw, py - 2.4 * IN, 'EQUIP-DETAIL'); }
    a.circ(cx, py, 1.2 * IN, 'EQUIP-DETAIL');
    a.log('Added the base plate, pole, cross arm, swivel mounts, framed screens and cable clip (plan and 3D).');
  } }),

fam({ cat: 'speedrun/setups', title: 'Generic acoustic wedge panel stand',
  desc: (v) => `Free-standing sound-absorbing wall on two feet: a backing board and ${v.cols} x ${v.rows} wedge foam tiles with vertical ridges, a top rail and a rear brace pair.`,
  vs: [
    ['2 tiles wide, 2 high', 24, 14, 28, 0, { cols: 2, rows: 2 }],
    ['3 tiles wide, 3 high', 36, 14, 40, 0, { cols: 3, rows: 3 }],
    ['4 tiles wide, 3 high', 48, 14, 40, 0, { cols: 4, rows: 3 }],
    ['4 tiles wide, 4 high', 48, 14, 52, 0, { cols: 4, rows: 4 }],
    ['5 tiles wide, 4 high', 60, 16, 52, 0, { cols: 5, rows: 4 }],
    ['6 tiles wide, 5 high', 72, 16, 64, 0, { cols: 6, rows: 5 }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, zb = Z0 + 3 * IN, zt = Z0 + H - 1 * IN, bk = YB - 4.5 * IN, dep = 2 * IN, tw = 12 * IN, pw = tw / 4;
    a.box(X0, bk, zb, X1, bk + 1 * IN, zt); a.outline();
    a.box(X0, bk - 0.3 * IN, zt, X1, bk + 1.3 * IN, zt + 1 * IN);
    for (const x of [X0 + 3 * IN, X1 - 3 * IN]) { a.box(x - 1 * IN, YF, Z0, x + 1 * IN, YB, zb); a.tube([[x, YB - 1 * IN, zb + 2 * IN], [x, YB - 0.5 * IN, Z0 + 9 * IN]], [0.5 * IN, 0.5 * IN], 6); }
    for (let c = 0; c < v.cols; c++) for (let r = 0; r < v.rows; r++) for (let k = 0; k < 4; k++) {
      const x = X0 + c * tw + k * pw, z0 = zb + (zt - zb - v.rows * tw) / 2 + r * tw; if (z0 + tw > zt + 1) continue;
      a.prism([[x, bk], [x + pw, bk], [x + pw / 2, bk - dep]], z0 + 0.3 * IN, z0 + tw - 0.3 * IN);
    }
    a.line(X0, bk - dep, X1, bk - dep, 'EQUIP-DETAIL');
    a.log('Added the backing board, foam wedge ridges, top rail, feet and rear braces (plan and 3D).');
  } }),

fam({ cat: 'speedrun/setups', title: 'Generic open-cubby media console for retro consoles',
  desc: (v) => `Low console with ${v.bays} open bays divided by upright panels, a thick top, a plinth base${v.drawer ? ', a drawer under each of the end bays with bar pulls' : ''} and a back panel with a cable cut-out.`,
  vs: [
    ['36 in, 2 bays', 36, 16, 20, 0, { bays: 2 }],
    ['48 in, 3 bays', 48, 16, 20, 0, { bays: 3 }],
    ['60 in, 3 bays', 60, 18, 22, 0, { bays: 3 }],
    ['60 in, 4 bays with drawers', 60, 18, 24, 0, { bays: 4, drawer: true }],
    ['72 in, 4 bays', 72, 18, 22, 0, { bays: 4 }],
    ['72 in, 5 bays with drawers', 72, 18, 26, 0, { bays: 5, drawer: true }],
    ['84 in, 6 bays', 84, 18, 24, 0, { bays: 6 }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, t = 0.75 * IN, pl = 3 * IN, zt = Z0 + H, bw = (W - t) / v.bays;
    a.box(X0, YF, zt - t, X1, YB, zt); a.box(X0, YF + 1 * IN, Z0 + pl, X1, YB, Z0 + pl + t); a.box(X0 + 1 * IN, YF + 1.5 * IN, Z0, X1 - 1 * IN, YB - 1.5 * IN, Z0 + pl); a.outline();
    a.box(X0, YB - 0.5 * IN, Z0 + pl, X1, YB, zt - t);
    for (let i = 0; i <= v.bays; i++) { const x = X0 + i * bw; a.box(x, YF + 1 * IN, Z0 + pl, x + t, YB, zt - t); a.line(x + t / 2, YF + 1 * IN, x + t / 2, YB, 'EQUIP-HIDDEN'); }
    if (v.drawer) for (const i of [0, v.bays - 1]) { const x = X0 + i * bw + t; a.box(x + 0.3 * IN, YF, Z0 + pl + t, x + bw - t - 0.3 * IN, YF + 0.7 * IN, Z0 + pl + t + 5 * IN); a.box(x + bw / 2 - 2 * IN, YF - 0.5 * IN, Z0 + pl + t + 2.3 * IN, x + bw / 2 + 2 * IN, YF, Z0 + pl + t + 2.7 * IN); }
    a.box(X0 + W * 0.45, YB - 0.6 * IN, Z0 + pl + t, X0 + W * 0.45 + 3 * IN, YB, Z0 + pl + t + 2 * IN);
    a.log('Added the top, plinth, bay dividers, mid shelf, drawers where fitted and the back panel (plan and 3D).');
  } }),

// ============================================================================================ speedrun/gear
fam({ cat: 'speedrun/gear', title: 'Generic all-button leverless arcade controller',
  desc: (v) => `Sloped steel-and-plastic case with ${v.n} round action buttons in a staggered grid, four directional buttons on the left, a row of small menu keys, a recessed cable port at the back and four rubber feet${v.pad ? ' and a flat wrist rest at the front' : ''}.`,
  vs: [
    ['8 buttons, mini', 9, 6, 1.6, 0, { n: 8 }],
    ['10 buttons, compact', 11, 7, 1.7, 0, { n: 10 }],
    ['12 buttons', 13, 8, 1.8, 0, { n: 12 }],
    ['16 buttons', 15, 9, 1.9, 0, { n: 16 }],
    ['20 buttons, wide', 18, 10, 2, 0, { n: 20 }],
    ['12 buttons with wrist rest', 13, 11, 1.8, 0, { n: 12, pad: true }],
    ['24 buttons, full size', 21, 11, 2.1, 0, { n: 24 }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W, D } = a, yc0 = YF + (v.pad ? 3.2 * IN : 0), zf = Z0 + 0.5 * IN, zb = Z0 + H, zAt = (y) => zf + ((y - yc0) / (YB - yc0)) * (zb - zf);
    prismX(a, [[yc0, Z0 + 0.25 * IN], [YB, Z0 + 0.25 * IN], [YB, zb], [yc0, zf]], X0, X1); a.outline();
    if (v.pad) { a.box(X0 + 0.5 * IN, YF, Z0 + 0.25 * IN, X1 - 0.5 * IN, yc0, Z0 + 0.7 * IN); a.rect(X0 + 0.5 * IN, YF, X1 - 0.5 * IN, yc0, 'EQUIP-DETAIL'); }
    const bpc = Math.ceil(v.n / 2), bs = Math.min(1.05 * IN, (W * 0.62) / bpc), bx0 = X1 - 0.8 * IN - bpc * bs;
    for (let i = 0; i < v.n; i++) { const r = i % 2, c = Math.floor(i / 2), x = bx0 + c * bs + bs / 2 + (r ? bs * 0.25 : 0), y = YB - 1.4 * IN - r * bs * 1.05 - (v.pad ? 0 : 0), zz = zAt(y); a.cyl(x, y, zz - 0.1 * IN, zz + 0.3 * IN, bs * 0.4, 12); a.circ(x, y, bs * 0.4, 'EQUIP-DETAIL'); }
    const dx = X0 + 1.2 * IN, dy = [YB - 1.2 * IN, YB - 2.7 * IN];
    for (const [ox, oy] of [[0, 0], [1.1, 0], [2.2, 0], [1.1, 1.2]]) { const x = dx + ox * IN * 0.9, y = YB - 1.7 * IN - oy * IN * 0.9, zz = zAt(y); a.cyl(x, y, zz - 0.1 * IN, zz + 0.3 * IN, 0.42 * IN, 12); a.circ(x, y, 0.42 * IN, 'EQUIP-DETAIL'); }
    for (let i = 0; i < 4; i++) { const x = X0 + W * 0.35 + i * 0.7 * IN, y = YB - 0.7 * IN; a.box(x, y - 0.2 * IN, zAt(y) - 0.05 * IN, x + 0.45 * IN, y + 0.2 * IN, zAt(y) + 0.15 * IN); }
    a.box(a.cx - 0.6 * IN, YB - 0.2 * IN, Z0 + 0.5 * IN, a.cx + 0.6 * IN, YB, Z0 + 0.9 * IN);
    for (const x of [X0 + 0.8 * IN, X1 - 0.8 * IN]) for (const y of [yc0 + 0.8 * IN, YB - 0.8 * IN]) a.cyl(x, y, Z0, Z0 + 0.25 * IN, 0.35 * IN, 8);
    a.log('Added the sloped case, staggered action buttons, directional cluster, menu keys, cable port, feet and wrist rest where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/gear', title: 'Generic hands-free foot pedal switch',
  desc: (v) => `Floor pedal block with ${v.n} hinged treadle${v.n > 1 ? 's' : ''} on a ${v.metal ? 'cast metal' : 'moulded plastic'} base, a toe stop at the front, rubber pads underneath and a short cable boss at the back${v.guard ? '; a hoop guard rises over the treadles' : ''}.`,
  vs: [
    ['1 pedal', 4.5, 7, 2.2, 0, { n: 1 }],
    ['2 pedals', 8, 7, 2.2, 0, { n: 2 }],
    ['3 pedals', 11.5, 7, 2.2, 0, { n: 3 }],
    ['1 pedal, metal, hoop guard', 5, 8, 4, 0, { n: 1, metal: true, guard: true }],
    ['2 pedals, metal, hoop guard', 9, 8, 4, 0, { n: 2, metal: true, guard: true }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, pw = W / v.n;
    a.box(X0, YF, Z0 + 0.2 * IN, X1, YB, Z0 + 0.7 * IN); a.outline(); a.box(X0, YF, Z0 + 0.7 * IN, X1, YF + 0.5 * IN, Z0 + 1.2 * IN);
    for (let i = 0; i < v.n; i++) { const x0 = X0 + i * pw + 0.3 * IN, x1 = X0 + (i + 1) * pw - 0.3 * IN; prismX(a, [[YF + 0.8 * IN, Z0 + 0.7 * IN], [YB - 0.8 * IN, Z0 + 0.7 * IN], [YB - 0.8 * IN, Z0 + 1.8 * IN], [YF + 0.8 * IN, Z0 + 0.9 * IN]], x0, x1); for (let k = 0; k < 4; k++) a.line(x0 + 0.3 * IN, YF + 1.5 * IN + k * 0.9 * IN, x1 - 0.3 * IN, YF + 1.5 * IN + k * 0.9 * IN, 'EQUIP-DETAIL'); a.ycyl(YB - 0.9 * IN, YB - 0.4 * IN, (x0 + x1) / 2, Z0 + 1.2 * IN, 0.25 * IN, 8); }
    for (const x of [X0 + 0.5 * IN, X1 - 0.5 * IN]) for (const y of [YF + 0.5 * IN, YB - 0.5 * IN]) a.cyl(x, y, Z0, Z0 + 0.2 * IN, 0.35 * IN, 8);
    a.ycyl(YB - 0.6 * IN, YB, a.cx, Z0 + 0.5 * IN, 0.2 * IN, 8);
    if (v.guard) a.tube([[X0 + 0.4 * IN, YB - 1 * IN, Z0 + 1.2 * IN], [X0 + 0.4 * IN, YB - 1 * IN, Z0 + H - 0.4 * IN], [X1 - 0.4 * IN, YB - 1 * IN, Z0 + H - 0.4 * IN], [X1 - 0.4 * IN, YB - 1 * IN, Z0 + 1.2 * IN]], [0.3 * IN, 0.3 * IN, 0.3 * IN, 0.3 * IN], 6);
    a.log('Added the base, toe stop, hinged treadles with grip lines, rubber pads, cable boss and guard hoop where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/gear', title: 'Generic desk condenser microphone with pop filter',
  desc: (v) => `${v.kind} microphone: a lathe-turned capsule body with a grille, a shock-mount cradle on elastic cords, a ${v.arm ? 'tripod-leg' : 'weighted round'} desk stand and a pop filter ring on a short arm.`,
  vs: [
    ['small diaphragm, round base', 7, 7, 11, 0, { kind: 'Small-diaphragm', r: 0.7, len: 5 }],
    ['standard, round base', 8, 8, 13, 0, { kind: 'Mid-size', r: 1, len: 6 }],
    ['large diaphragm, round base', 9, 9, 15, 0, { kind: 'Large-diaphragm', r: 1.3, len: 7 }],
    ['standard, tripod stand', 12, 11, 15, 0, { kind: 'Mid-size', r: 1, len: 6, arm: true }],
    ['large diaphragm, tripod stand', 14, 12, 17, 0, { kind: 'Large-diaphragm', r: 1.3, len: 7, arm: true }],
    ['side-address studio, tripod stand', 14, 12, 18, 0, { kind: 'Studio side-address', r: 1.5, len: 8, arm: true }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H } = a, my = YB - a.D * 0.35, R = v.r * IN, L = v.len * IN, zc = Z0 + H - 3.2 * IN - L * 0.5;
    if (v.arm) { for (let i = 0; i < 3; i++) { const t = (i / 3) * TAU + Math.PI / 2; a.tube([[cx, my, Z0 + 5 * IN], [cx + 5 * IN * Math.cos(t), my + 5 * IN * Math.sin(t) * 0.9, Z0 + 0.4 * IN]], [0.5 * IN, 0.35 * IN], 6); a.cyl(cx + 5 * IN * Math.cos(t), my + 5 * IN * Math.sin(t) * 0.9, Z0, Z0 + 0.4 * IN, 0.45 * IN, 8); } a.cyl(cx, my, Z0 + 5 * IN, zc - L / 2 - 1 * IN, 0.45 * IN, 8); }
    else { lathe(a, cx, my, Z0, [[0, 3.4 * IN], [0.7 * IN, 3.4 * IN], [0.9 * IN, 3 * IN], [1.1 * IN, 0.5 * IN]], 22); a.cyl(cx, my, Z0 + 1 * IN, zc - L / 2 - 1 * IN, 0.45 * IN, 8); }
    ringXZ(a, cx, my, zc, R * 1.55, 0.18 * IN, 18); for (const s of [-1, 1]) a.tube([[cx + s * R * 1.55, my, zc], [cx + s * R * 0.9, my, zc - L * 0.45]], [0.2 * IN, 0.2 * IN], 5);
    a.cyl(cx, my, zc - L / 2 - 1.5 * IN, zc - L / 2 - 0.6 * IN, R * 1.3, 14);
    lathe(a, cx, my, zc - L / 2, [[0, R * 0.8], [L * 0.04, R * 0.95], [L * 0.7, R], [L * 0.92, R * 0.92], [L, R * 0.4]], 18);
    for (let i = 0; i < 4; i++) a.cyl(cx, my, zc - L / 2 + L * (0.15 + i * 0.17), zc - L / 2 + L * (0.17 + i * 0.17), R * 1.02, 18);
    a.tube([[cx, my, Z0 + 2 * IN], [cx + a.W * 0.32, my + a.D * 0.18, Z0 + 0.5 * IN], [cx + a.W * 0.38, YB - 0.5 * IN, Z0 + 0.3 * IN]], [0.12 * IN, 0.12 * IN, 0.12 * IN], 5);
    const py = YF + 1.6 * IN; a.tube([[cx, my - R * 1.55, zc + 0.6 * IN], [cx, py + 0.5 * IN, zc + 0.6 * IN]], [0.15 * IN, 0.15 * IN], 5); ringXZ(a, cx, py, zc + 0.6 * IN, 2.9 * IN, 0.14 * IN, 22); a.cyl(cx, py, zc - 2.2 * IN, zc + 3.4 * IN, 0.01, 4);
    if (v.arm) for (let i = 0; i < 3; i++) a.circ(cx + 5 * IN * Math.cos((i / 3) * TAU + Math.PI / 2), my + 5 * IN * Math.sin((i / 3) * TAU + Math.PI / 2) * 0.9, 0.45 * IN, 'EQUIP-DETAIL'); else a.circ(cx, my, 3.4 * IN, 'EQUIP-DETAIL');
    a.circ(cx, my, R, 'EQUIP-DETAIL'); a.ellp(cx, py, 2.9 * IN, 0.2 * IN, 'EQUIP-DETAIL'); a.outline();
    a.log('Added the stand, capsule body with grille bands, shock-mount cradle, pop filter ring and cable (plan and 3D).');
  } }),

fam({ cat: 'speedrun/gear', title: 'Generic programmable key pad for stream control',
  desc: (v) => `Desktop macro pad: a sloped plinth with a ${v.c} x ${v.r} grid of square keys with gaps${v.knob ? ', two rotary knobs along the top' : ''}, a recessed port at the back and rubber feet${v.stand ? ' and a hinged rear leg that raises the pad' : ''}.`,
  vs: [
    ['3 x 2 keys', 5, 4, 1.2, 0, { c: 3, r: 2 }],
    ['4 x 2 keys', 6, 4, 1.2, 0, { c: 4, r: 2 }],
    ['5 x 3 keys', 7, 5, 1.4, 0, { c: 5, r: 3 }],
    ['5 x 3 keys with stand', 7, 6, 2.4, 0, { c: 5, r: 3, stand: true }],
    ['6 x 3 keys with knobs', 9, 6, 1.5, 0, { c: 6, r: 3, knob: true }],
    ['8 x 4 keys', 11, 7, 1.6, 0, { c: 8, r: 4 }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W, D } = a, zf = Z0 + 0.5 * IN, zb = Z0 + (v.stand ? 1.4 * IN : H), kn = v.knob ? 1.3 * IN : 0, zAt = (y) => zf + ((y - YF) / (YB - YF)) * (zb - zf);
    prismX(a, [[YF, Z0 + 0.2 * IN], [YB, Z0 + 0.2 * IN], [YB, zb], [YF, zf]], X0, X1); a.outline();
    const gx0 = X0 + 0.5 * IN, gw = (W - 1 * IN) / v.c, gy1 = YB - 0.5 * IN - kn, gh = (gy1 - (YF + 0.5 * IN)) / v.r;
    for (let i = 0; i < v.c; i++) for (let j = 0; j < v.r; j++) { const x = gx0 + i * gw + 0.1 * IN, y = YF + 0.5 * IN + j * gh + 0.1 * IN, zz = zAt(y); a.box(x, y, zz, x + gw - 0.2 * IN, y + gh - 0.2 * IN, zz + 0.25 * IN); a.rect(x, y, x + gw - 0.2 * IN, y + gh - 0.2 * IN, 'EQUIP-DETAIL'); }
    if (v.knob) for (const s of [0.25, 0.75]) { const x = X0 + W * s, y = YB - 0.7 * IN; a.cyl(x, y, zAt(y), zAt(y) + 0.5 * IN, 0.4 * IN, 12); a.circ(x, y, 0.4 * IN, 'EQUIP-DETAIL'); }
    if (v.stand) prismX(a, [[YB - 0.4 * IN, Z0], [YB, Z0], [YB, zb], [YB - 0.4 * IN, zb - 0.3 * IN]], X0 + 0.4 * IN, X1 - 0.4 * IN);
    a.box(a.cx - 0.3 * IN, YB - 0.2 * IN, Z0 + 0.3 * IN, a.cx + 0.3 * IN, YB, Z0 + 0.6 * IN);
    for (const x of [X0 + 0.5 * IN, X1 - 0.5 * IN]) for (const y of [YF + 0.5 * IN, YB - 0.5 * IN]) a.cyl(x, y, Z0, Z0 + 0.2 * IN, 0.25 * IN, 8);
    a.log('Added the sloped plinth, key grid with gaps, rotary knobs, stand leg, port and feet where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/gear', title: 'Generic powered USB hub',
  desc: (v) => `${v.tower ? 'Upright tower hub' : 'Flat desktop hub'} with ${v.n} USB ports along the ${v.tower ? 'sides' : 'front edge'}${v.tower ? ', a status light on top' : ''}, a socket block at the back, rubber feet${v.sw ? ' and a switch beside each port' : ''}.`,
  vs: [
    ['4 ports', 4.5, 2, 0.8, 0, { n: 4 }],
    ['7 ports', 7.5, 3, 1, 0, { n: 7 }],
    ['10 ports, per-port switches', 10, 3.5, 1.1, 0, { n: 10, sw: true }],
    ['7 port tower', 3, 3, 7, 0, { n: 7, tower: true }],
    ['10 port tower, per-port switches', 3.5, 3.5, 9, 0, { n: 10, tower: true, sw: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a;
    a.box(X0, YF, Z0 + 0.15 * IN, X1, YB, Z0 + H); a.outline();
    for (const x of [X0 + 0.4 * IN, X1 - 0.4 * IN]) for (const y of [YF + 0.4 * IN, YB - 0.4 * IN]) a.cyl(x, y, Z0, Z0 + 0.15 * IN, 0.2 * IN, 8);
    if (v.tower) { const per = Math.ceil(v.n / 2); for (let i = 0; i < v.n; i++) { const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), z = Z0 + 1 * IN + (k + 0.5) * ((H - 2 * IN) / per); a.box(side > 0 ? X1 - 0.1 * IN : X0 - 0.15 * IN, a.cy - 0.4 * IN, z - 0.15 * IN, side > 0 ? X1 + 0 : X0 + 0.1 * IN, a.cy + 0.4 * IN, z + 0.15 * IN); if (v.sw) a.box(side > 0 ? X1 - 0.1 * IN : X0 - 0.1 * IN, a.cy + 0.6 * IN, z - 0.1 * IN, side > 0 ? X1 : X0 + 0.1 * IN, a.cy + 0.9 * IN, z + 0.1 * IN); }
      a.box(cx - 0.4 * IN, YF - 0.05 * IN, Z0 + H - 0.7 * IN, cx + 0.4 * IN, YF, Z0 + H - 0.5 * IN); }
    else { const pw = (W - 1 * IN) / v.n; for (let i = 0; i < v.n; i++) { const x = X0 + 0.5 * IN + (i + 0.5) * pw; a.box(x - pw * 0.3, YF - 0.05 * IN, Z0 + H * 0.3, x + pw * 0.3, YF + 0.1 * IN, Z0 + H * 0.7); if (v.sw) a.box(x - 0.1 * IN, YF - 0.05 * IN, Z0 + H * 0.78, x + 0.1 * IN, YF + 0.02 * IN, Z0 + H * 0.92); a.line(x - pw * 0.3, YF, x + pw * 0.3, YF, 'EQUIP-DETAIL'); } }
    a.box(X0 + 0.5 * IN, YB, Z0 + H * 0.3, X0 + 1.1 * IN, YB + 0, Z0 + H * 0.7); a.cyl(X1 - 0.8 * IN, YB - 0.2 * IN, Z0 + H * 0.35, Z0 + H * 0.65, 0.01, 4);
    a.log('Added the housing, port openings with switches where fitted, status light, power and uplink sockets and feet (plan and 3D).');
  } }),

fam({ cat: 'speedrun/gear', title: 'Generic seven-segment split timer, desk',
  desc: (v) => `Desk timer with a framed black faceplate, a row of ${v.n} seven-segment digit${v.n > 1 ? 's' : ''}, three start / split / reset buttons below, a rear stand block and rubber feet.`,
  vs: [
    ['4 digits, small', 5, 2.5, 3, 0, { n: 4, colon: true }],
    ['4 digits, large', 8, 3, 4.5, 0, { n: 4, colon: true }],
    ['6 digits, mm:ss.hh', 9, 3, 4, 0, { n: 6, colon: true }],
    ['6 digits, large', 14, 4, 6, 0, { n: 6, colon: true }],
    ['8 digits, h:mm:ss.hh', 15, 4, 5, 0, { n: 8, colon: true }],
    ['8 digits, extra large', 24, 5, 8, 0, { n: 8, colon: true }],
    ['2 digits, lap counter', 5, 2.5, 3.5, 0, { n: 2 }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W } = a;
    a.box(X0, YF + 0.4 * IN, Z0 + 0.2 * IN, X1, YB, Z0 + H); a.frame(X0 + 0.2 * IN, Z0 + H * 0.3, X1 - 0.2 * IN, Z0 + H - 0.2 * IN, YF + 0.1 * IN, YF + 0.4 * IN, 0.25 * IN); a.box(X0 + 0.2 * IN, YF + 0.35 * IN, Z0 + H * 0.3, X1 - 0.2 * IN, YF + 0.45 * IN, Z0 + H - 0.2 * IN); a.outline();
    prismX(a, [[YB - 0.4 * IN, Z0], [YB, Z0], [YB, Z0 + H * 0.8], [YB - 0.4 * IN, Z0 + H * 0.7]], X0 + W * 0.15, X1 - W * 0.15);
    const pitch = (W * 0.9) / v.n, dw = pitch * 0.78, dh = H * 0.5, text = '1234567890'.slice(0, v.n);
    for (let i = 0; i < v.n; i++) digit(a, text[i], X0 + W * 0.05 + i * pitch + (pitch - dw) / 2, Z0 + H * 0.4, dw, dh, dw * 0.16, YF + 0.1 * IN);
    for (let i = 0; i < 3; i++) { const x = cx + (i - 1) * W * 0.18; a.box(x - W * 0.04, YF - 0.1 * IN, Z0 + 0.5 * IN, x + W * 0.04, YF + 0.4 * IN, Z0 + H * 0.2); a.rect(x - W * 0.04, YF - 0.1 * IN, x + W * 0.04, YF + 0.4 * IN, 'EQUIP-DETAIL'); }
    for (const x of [X0 + 0.4 * IN, X1 - 0.4 * IN]) for (const y of [YF + 0.8 * IN, YB - 0.4 * IN]) a.cyl(x, y, Z0, Z0 + 0.2 * IN, 0.2 * IN, 8);
    a.line(X0, YF + 0.5 * IN, X1, YF + 0.5 * IN, 'EQUIP-DETAIL');
    a.log('Added the framed housing, seven-segment digits, three buttons, rear stand block and feet (plan and 3D).');
  } }),
// ============================================================================================ speedrun/tracks
fam({ cat: 'speedrun/tracks', title: 'Generic go-kart, open wheel',
  desc: (v) => `Open-wheel kart: a tubular frame with floor pan, ${v.seats === 2 ? 'two bucket seats side by side' : 'a bucket seat'}, a steering column and wheel, four slick-tyred wheels, a nose cone, side pods, a rear engine block and bumper tubes${v.roll ? ' and a roll hoop behind the seat' : ''}.`,
  vs: [
    ['child, 40 in long', 28, 40, 18, 0, { seats: 1, k: 0.75 }],
    ['junior, 52 in long', 34, 52, 20, 0, { seats: 1, k: 0.9 }],
    ['adult, 70 in long', 40, 70, 22, 0, { seats: 1, k: 1.0 }],
    ['adult with roll hoop', 40, 70, 30, 0, { seats: 1, k: 1.0, roll: true }],
    ['two-seat, 80 in long', 48, 80, 24, 0, { seats: 2, k: 1.05 }],
    ['two-seat with roll hoop', 48, 80, 32, 0, { seats: 2, k: 1.05, roll: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a, k = v.k, tr = 5.5 * IN * k, fw = W - 8 * IN * k, hw = W * 0.5 - 4 * IN * k;
    const fy = YF + D * 0.2, ry = YB - D * 0.18;
    a.box(cx - fw * 0.36, YF + D * 0.1, Z0 + 3 * IN, cx + fw * 0.36, YB - D * 0.08, Z0 + 3.8 * IN); a.outline();
    for (const s of [-1, 1]) { a.tube([[cx + s * fw * 0.36, YF + D * 0.12, Z0 + 4.4 * IN], [cx + s * fw * 0.4, YB - D * 0.1, Z0 + 4.4 * IN]], [0.7 * IN, 0.7 * IN], 6); a.tube([[cx + s * fw * 0.36, YF + D * 0.12, Z0 + 4.4 * IN], [cx + s * 3 * IN, YF + D * 0.02, Z0 + 4.4 * IN]], [0.6 * IN, 0.6 * IN], 6); }
    prismY(a, [[cx - 2.5 * IN * k, Z0 + 3 * IN], [cx + 2.5 * IN * k, Z0 + 3 * IN], [cx + 8 * IN * k, Z0 + 3 * IN + 5 * IN * k], [cx - 8 * IN * k, Z0 + 3 * IN + 5 * IN * k]].map(([x, z]) => [x, z]), YF, YF + D * 0.22);
    for (const s of [-1, 1]) { a.box(cx + s * (fw * 0.36 + 2 * IN * k) - 2.2 * IN * k, fy + D * 0.15, Z0 + 3.2 * IN, cx + s * (fw * 0.36 + 2 * IN * k) + 2.2 * IN * k, ry - D * 0.1, Z0 + 3.2 * IN + 5.5 * IN * k); tyre(a, cx + s * hw, fy, Z0 + tr, tr, 5 * IN * k); tyre(a, cx + s * hw, ry, Z0 + tr, tr * 1.05, 8 * IN * k); a.xcyl(cx - hw, cx + hw, ry, Z0 + tr, 0.55 * IN, 8); a.tube([[cx + s * fw * 0.36, fy, Z0 + 4 * IN], [cx + s * hw, fy, Z0 + tr]], [0.45 * IN, 0.45 * IN], 5); }
    const seatY = YB - D * 0.4, sx = v.seats === 2 ? [-1, 1].map((s) => cx + s * W * 0.2) : [cx];
    for (const x of sx) { const sw = (v.seats === 2 ? 11 : 14) * IN * k; a.box(x - sw / 2, seatY - 7 * IN * k, Z0 + 4 * IN, x + sw / 2, seatY + 7 * IN * k, Z0 + 5.5 * IN); a.box(x - sw / 2, seatY + 6 * IN * k, Z0 + 5.5 * IN, x + sw / 2, seatY + 8.4 * IN * k, Z0 + 5.5 * IN + 14 * IN * k); a.rect(x - sw / 2, seatY - 7 * IN * k, x + sw / 2, seatY + 8.4 * IN * k, 'EQUIP-DETAIL'); }
    const col = YF + D * 0.32; a.tube([[cx, col, Z0 + 5 * IN], [cx, col + 8 * IN * k, Z0 + 15 * IN * k]], [0.5 * IN, 0.5 * IN], 6); ringXZ(a, cx, col + 8.6 * IN * k, Z0 + 15.5 * IN * k, 4.4 * IN * k, 0.4 * IN, 16);
    a.box(cx - 7 * IN * k, YB - D * 0.12, Z0 + 4 * IN, cx + 7 * IN * k, YB - 2 * IN, Z0 + 12 * IN * k); a.cyl(cx + 3 * IN * k, YB - D * 0.07, Z0 + 12 * IN * k, Z0 + 14 * IN * k, 2 * IN * k, 10);
    a.tube([[X0 + 3 * IN, YB - 1.2 * IN, Z0 + 6 * IN], [X1 - 3 * IN, YB - 1.2 * IN, Z0 + 6 * IN]], [0.8 * IN, 0.8 * IN], 6);
    if (v.roll) a.tube([[cx - sx.length * 0 - W * 0.3, seatY + 8 * IN, Z0 + 6 * IN], [cx - W * 0.3, seatY + 8 * IN, Z0 + H - 1 * IN], [cx + W * 0.3, seatY + 8 * IN, Z0 + H - 1 * IN], [cx + W * 0.3, seatY + 8 * IN, Z0 + 6 * IN]], [0.7 * IN, 0.7 * IN, 0.7 * IN, 0.7 * IN], 6);
    a.log('Added the tubular frame and floor pan, nose cone, side pods, bucket seats, steering column and wheel, four wheels on axles, engine block and bumpers (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic pole vault runway end with uprights and landing mat',
  desc: (v) => `Pole vault station: a sunk-box collar at the runway end, two upright standards on heavy bases with a crossbar on pegs, a thick landing mat in ${v.pads ? 'three' : 'one'} section${v.pads ? 's with side pads and a front pad' : ''}${v.cover ? ' and a weather cover frame behind the mat' : ''}.`,
  vs: [
    ['youth, 12 ft uprights', 180, 200, 144, 0, { pads: false }],
    ['school, 15 ft uprights', 200, 230, 180, 0, { pads: true }],
    ['senior, 17 ft uprights', 236, 280, 204, 0, { pads: true }],
    ['senior, wide mat with back cover frame', 260, 300, 204, 0, { pads: true, cover: true }],
    ['indoor, 15 ft uprights, compact mat', 190, 200, 180, 0, { pads: false }],
    ['practice, 12 ft uprights, foam blocks', 150, 170, 144, 0, { pads: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a, mt = 30 * IN, my0 = YB - D * 0.62, ux = W * 0.38;
    a.box(X0 + 2 * IN, my0, Z0, X1 - 2 * IN, YB - (v.cover ? 4 * IN : 0), Z0 + mt); a.outline();
    if (v.pads) { for (const s of [-1, 1]) a.box(s < 0 ? X0 : X1 - 8 * IN, my0, Z0, s < 0 ? X0 + 8 * IN : X1, YB - 14 * IN, Z0 + 22 * IN); a.box(X0 + 10 * IN, my0 - 8 * IN, Z0, X1 - 10 * IN, my0, Z0 + 20 * IN); }
    a.box(cx - 14 * IN, YF + D * 0.1, Z0, cx + 14 * IN, my0 - (v.pads ? 12 : 4) * IN, Z0 + 0.4 * IN);
    a.rect(cx - 7 * IN, my0 - 28 * IN, cx + 7 * IN, my0 - 8 * IN, 'EQUIP-DETAIL'); a.box(cx - 8 * IN, my0 - 30 * IN, Z0, cx + 8 * IN, my0 - 9 * IN, Z0 + 1 * IN); a.box(cx - 3 * IN, my0 - 30 * IN, Z0, cx + 3 * IN, my0 - 18 * IN, Z0 + 3 * IN);
    for (const s of [-1, 1]) { const x = cx + s * ux; a.box(x - 11 * IN, my0 - 22 * IN, Z0, x + 11 * IN, my0 - 2 * IN, Z0 + 4 * IN); a.box(x - 1.6 * IN, my0 - 14 * IN, Z0 + 4 * IN, x + 1.6 * IN, my0 - 10 * IN, Z0 + H - 2 * IN); a.box(x - 0.6 * IN, my0 - 15 * IN, Z0 + 8 * IN, x + 0.6 * IN, my0 - 9 * IN, Z0 + H - 4 * IN); a.cyl(x - s * 3.4 * IN, my0 - 12 * IN, Z0 + H * 0.82, Z0 + H * 0.82 + 0.6 * IN, 0.7 * IN, 8); a.cyl(x, my0 - 12 * IN, Z0 + H - 2 * IN, Z0 + H, 1.3 * IN, 10); }
    a.tube([[cx - ux + 0.2 * IN, my0 - 12 * IN, Z0 + H * 0.82 + 1.2 * IN], [cx + ux - 0.2 * IN, my0 - 12 * IN, Z0 + H * 0.82 + 1.2 * IN]], [0.55 * IN, 0.55 * IN], 6);
    if (v.cover) a.tube([[X0 + 4 * IN, YB - 2 * IN, Z0 + mt], [X0 + 4 * IN, YB - 2 * IN, Z0 + 90 * IN], [X1 - 4 * IN, YB - 2 * IN, Z0 + 90 * IN], [X1 - 4 * IN, YB - 2 * IN, Z0 + mt]], [1 * IN, 1 * IN, 1 * IN, 1 * IN], 6);
    a.line(X0 + 2 * IN, my0, X1 - 2 * IN, my0, 'EQUIP-DETAIL');
    a.log('Added the runway strip and sunk box, upright standards with bases, pegs and crossbar, landing mat sections, pads and cover frame where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic steeplechase barrier and water pit',
  desc: (v) => `Steeplechase station: a heavy cross-beam ${v.hh} in above the track on two end frames with feet${v.pit ? ', followed by a raised kerbed water tray with a sloped timber ramp up to the barrier and a flat water surface' : ''}.`,
  vs: [
    ['barrier only, 36 in', 144, 14, 36, 0, { hh: 36 }],
    ['barrier only, 30 in', 144, 14, 30, 0, { hh: 30 }],
    ['water jump, 36 in barrier, 12 ft pit', 144, 200, 36, 0, { hh: 36, pit: true, L: 140 }],
    ['water jump, 30 in barrier, 12 ft pit', 144, 200, 30, 0, { hh: 30, pit: true, L: 140 }],
    ['water jump, 36 in barrier, 14 ft pit', 160, 232, 36, 0, { hh: 36, pit: true, L: 170 }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a, bh = v.hh * IN, by = YB - 7 * IN;
    a.box(X0 + 8 * IN, by - 5 * IN, Z0 + bh - 5 * IN, X1 - 8 * IN, by + 5 * IN, Z0 + bh); a.outline();
    for (const s of [-1, 1]) { const x = s < 0 ? X0 + 8 * IN : X1 - 8 * IN; a.box(x - 3 * IN, by - 7 * IN, Z0 + bh - 5 * IN, x + 3 * IN, by + 7 * IN, Z0 + bh - 4 * IN); a.box(x - 1.5 * IN, by - 1.5 * IN, Z0, x + 1.5 * IN, by + 1.5 * IN, Z0 + bh - 5 * IN); a.box(x - 3 * IN, by - 7 * IN, Z0, x + 3 * IN, by + 7 * IN, Z0 + 1 * IN); a.tube([[x, by - 6 * IN, Z0 + 1 * IN], [x, by - 1 * IN, Z0 + bh - 7 * IN]], [0.5 * IN, 0.5 * IN], 6); }
    a.box(X0 + 8 * IN, by - 6 * IN, Z0 + bh * 0.6, X1 - 8 * IN, by - 5 * IN, Z0 + bh * 0.6 + 1 * IN);
    if (v.pit) { const L = v.L * IN, py1 = by - 8 * IN, py0 = py1 - L, kh = 4 * IN; const pw = W - 24 * IN;
      for (const s of [-1, 1]) a.box(s < 0 ? cx - pw / 2 : cx + pw / 2 - 3 * IN, py0, Z0, s < 0 ? cx - pw / 2 + 3 * IN : cx + pw / 2, py1, Z0 + kh + 2 * IN);
      a.box(cx - pw / 2, py0 - 3 * IN, Z0, cx + pw / 2, py0, Z0 + kh + 2 * IN); a.box(cx - pw / 2, py1, Z0, cx + pw / 2, py1 + 3 * IN, Z0 + bh * 0.6);
      a.box(cx - pw / 2 + 3 * IN, py0, Z0, cx + pw / 2 - 3 * IN, py1, Z0 + kh);
      prismX(a, [[py1 - 70 * IN, Z0 + kh], [py1, Z0 + bh * 0.6], [py1, Z0 + kh], [py1 - 70 * IN, Z0 + kh]].slice(0, 3), cx - pw / 2 + 3 * IN, cx + pw / 2 - 3 * IN);
      a.rect(cx - pw / 2, py0, cx + pw / 2, py1, 'EQUIP-DETAIL'); a.line(cx - pw / 2 + 3 * IN, py1 - 70 * IN, cx + pw / 2 - 3 * IN, py1 - 70 * IN, 'EQUIP-DETAIL'); }
    a.line(X0 + 8 * IN, by, X1 - 8 * IN, by, 'EQUIP-DETAIL');
    a.log('Added the heavy cross-beam, end frames with feet and braces, and the kerbed water tray with its sloped ramp where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic lane number post row',
  desc: (v) => `A row of ${v.n} lane posts, each a weighted round base, a round pole and a ${v.tall ? 'tall' : 'square'} number plate with a seven-segment style digit${v.tall ? ' and a top flag' : ''}, spaced one lane apart.`,
  vs: [
    ['lanes 1 to 2', 96, 14, 54, 0, { n: 2 }],
    ['lanes 1 to 4', 192, 14, 54, 0, { n: 4 }],
    ['lanes 1 to 6', 288, 14, 54, 0, { n: 6 }],
    ['lanes 1 to 8', 384, 14, 54, 0, { n: 8 }],
    ['lanes 1 to 9', 432, 14, 54, 0, { n: 9 }],
    ['lanes 1 to 8, tall plates with flags', 384, 14, 78, 0, { n: 8, tall: true }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, sp = W / v.n, pw = 11 * IN, ph = (v.tall ? 16 : 11) * IN, my = (YF + YB) / 2;
    a.outline();
    for (let i = 0; i < v.n; i++) { const x = X0 + (i + 0.5) * sp, zt = Z0 + H - (v.tall ? 6 * IN : 1 * IN);
      a.cyl(x, my, Z0, Z0 + 1.6 * IN, 5.5 * IN, 16); a.cyl(x, my, Z0 + 1.6 * IN, zt - ph, 0.8 * IN, 8);
      a.box(x - pw / 2, my - 0.5 * IN, zt - ph, x + pw / 2, my + 0.5 * IN, zt); a.frame(x - pw / 2, zt - ph, x + pw / 2, zt, my - 1 * IN, my - 0.5 * IN, 0.6 * IN);
      digit(a, String((i + 1) % 10), x - pw * 0.28, zt - ph + ph * 0.18, pw * 0.56, ph * 0.64, pw * 0.1, my - 1 * IN);
      if (v.tall) { a.cyl(x, my, zt, Z0 + H, 0.35 * IN, 6); a.box(x, my - 0.2 * IN, Z0 + H - 3.5 * IN, x + 5 * IN, my + 0.2 * IN, Z0 + H); }
      a.circ(x, my, 5.5 * IN, 'EQUIP'); a.rect(x - pw / 2, my - 0.5 * IN, x + pw / 2, my + 0.5 * IN, 'EQUIP-DETAIL'); }
    a.log('Added each weighted base, pole, number plate with digit, and flags where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic slot car track bridge ramp',
  desc: (v) => `Scale track overpass: a ${v.rise}-in rise on a symmetrical trapezoid deck with a centre slot and two rubber borders, ${v.piers} support pier${v.piers > 1 ? 's' : ''} and tube guard rails on both sides.`,
  vs: [
    ['low rise, 24 in', 8, 24, 2.5, 0, { rise: 2, piers: 0 }],
    ['standard, 36 in', 8, 36, 4, 0, { rise: 3.5, piers: 1 }],
    ['standard, 48 in', 8, 48, 5, 0, { rise: 4.5, piers: 2 }],
    ['tall, 60 in', 8, 60, 7, 0, { rise: 6.5, piers: 2 }],
    ['wide two-lane, 48 in', 14, 48, 5, 0, { rise: 4.5, piers: 2, wide: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a, r = v.rise * IN, ramp = D * 0.3, t = 0.5 * IN;
    prismX(a, [[YF, Z0], [YF + ramp, Z0 + r], [YB - ramp, Z0 + r], [YB, Z0]], X0 + 0.5 * IN, X1 - 0.5 * IN); a.outline();
    for (const s of [-1, 1]) { prismX(a, [[YF, Z0], [YF + ramp, Z0 + r], [YB - ramp, Z0 + r], [YB, Z0]].map(([y, z]) => [y, z + t]), cx + s * (W / 2 - 1 * IN) - 0.5 * IN, cx + s * (W / 2 - 1 * IN) + 0.5 * IN);
      a.tube([[cx + s * (W / 2 - 1 * IN), YF + ramp * 0.15, Z0 + r * 0.15 + 2 * IN], [cx + s * (W / 2 - 1 * IN), YF + ramp, Z0 + r + 2 * IN], [cx + s * (W / 2 - 1 * IN), YB - ramp, Z0 + r + 2 * IN], [cx + s * (W / 2 - 1 * IN), YB - ramp * 0.15, Z0 + r * 0.15 + 2 * IN]], [0.3 * IN, 0.3 * IN, 0.3 * IN, 0.3 * IN], 6); }
    for (let i = 0; i < v.piers; i++) { const y = YF + ramp + ((D - 2 * ramp) * (i + 0.5)) / v.piers; if (y > YF + ramp && y < YB - ramp) for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 1.5 * IN) - 0.6 * IN, y - 0.6 * IN, Z0, cx + s * (W / 2 - 1.5 * IN) + 0.6 * IN, y + 0.6 * IN, Z0 + r); }
    a.line(cx, YF, cx, YB, 'EQUIP-DETAIL'); if (v.wide) a.line(cx - W * 0.25, YF, cx - W * 0.25, YB, 'EQUIP-DETAIL'), a.line(cx + W * 0.25, YF, cx + W * 0.25, YB, 'EQUIP-DETAIL');
    a.line(X0, YF + ramp, X1, YF + ramp, 'EQUIP-DETAIL'); a.line(X0, YB - ramp, X1, YB - ramp, 'EQUIP-DETAIL');
    a.log('Added the sloped deck, borders, slot lines, support piers and guard rails (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic start light tower',
  desc: (v) => v.gantry ? `Overhead start gantry: two columns with weighted bases and a cross beam carrying ${v.n} round lights, each in a deep hood, with a cable box on one column.` : `Start light column: a weighted base, a square mast and a lamp box with ${v.n} stacked round lights, each in a deep hood and a green light at the bottom, plus a cable box.`,
  vs: [
    ['column, 3 lights', 16, 16, 60, 0, { n: 3 }],
    ['column, 5 lights', 16, 16, 72, 0, { n: 5 }],
    ['column, 7 lights', 16, 16, 90, 0, { n: 7 }],
    ['column, 5 lights, tall mast', 18, 18, 108, 0, { n: 5, tall: true }],
    ['overhead gantry, 5 lights, 60 in span', 72, 20, 90, 0, { n: 5, gantry: true }],
    ['overhead gantry, 5 lights, 96 in span', 108, 20, 96, 0, { n: 5, gantry: true }],
    ['overhead gantry, 7 lights, 144 in span', 156, 20, 100, 0, { n: 7, gantry: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W } = a, my = (YF + YB) / 2, lr = 2.4 * IN;
    a.outline();
    if (!v.gantry) {
      const bw = Math.min(W, 16 * IN) / 2; a.box(cx - bw, YF, Z0, cx + bw, YB, Z0 + 1.6 * IN); a.box(cx - 1.5 * IN, my - 1.5 * IN, Z0 + 1.6 * IN, cx + 1.5 * IN, my + 1.5 * IN, Z0 + H - (v.n * 5.6 + 2) * IN);
      const top = Z0 + H, bot = top - (v.n * 5.6 + 2) * IN; a.box(cx - 4 * IN, my - 3 * IN, bot, cx + 4 * IN, my + 3 * IN, top);
      for (let i = 0; i < v.n; i++) { const z = top - 3.3 * IN - i * 5.6 * IN; a.ycyl(my - 5 * IN, my - 3 * IN, cx, z, lr, 16); a.ycyl(my - 5.5 * IN, my - 3 * IN, cx, z, lr + 0.4 * IN, 16); a.ycyl(my - 5.2 * IN, my - 4.9 * IN, cx, z, lr * 0.7, 12); }
      a.box(cx + 1.5 * IN, my + 1.5 * IN, Z0 + 20 * IN, cx + 4.5 * IN, my + 4 * IN, Z0 + 28 * IN); a.rect(cx - bw, YF, cx + bw, YB, 'EQUIP-DETAIL'); a.circ(cx, my, 3 * IN, 'EQUIP-DETAIL');
    } else {
      const top = Z0 + H, bw = 9 * IN;
      for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 5 * IN); a.box(x - bw / 2, YF, Z0, x + bw / 2, YB, Z0 + 1.6 * IN); a.box(x - 1.6 * IN, my - 1.6 * IN, Z0 + 1.6 * IN, x + 1.6 * IN, my + 1.6 * IN, top - 3 * IN); }
      a.box(X0 + 1 * IN, my - 3 * IN, top - 9 * IN, X1 - 1 * IN, my + 3 * IN, top - 3 * IN);
      const sp = (W - 24 * IN) / v.n; for (let i = 0; i < v.n; i++) { const x = cx - ((v.n - 1) * sp) / 2 + i * sp; a.ycyl(my - 6 * IN, my - 3 * IN, x, top - 6 * IN, 2.5 * IN, 16); a.ycyl(my - 6.5 * IN, my - 3 * IN, x, top - 6 * IN, 2.9 * IN, 16); }
      a.box(cx + W / 2 - 8 * IN, my + 1.5 * IN, Z0 + 20 * IN, cx + W / 2 - 2 * IN, my + 4 * IN, Z0 + 28 * IN);
    }
    a.log('Added the base, mast or columns, lamp housing or beam, hooded lights and cable box (plan and 3D).');
  } }),

fam({ cat: 'speedrun/tracks', title: 'Generic time trial start ramp',
  desc: (v) => `Cycle time-trial start platform ${v.h} in high: a flat deck, a sloped run-off ramp at the front, back steps and a hold-bar post with a bike support${v.rails ? ', plus a handrail on both sides' : ''}.`,
  vs: [
    ['12 in platform', 72, 108, 49, 0, { h: 12 }],
    ['16 in platform, rails', 72, 120, 53, 0, { h: 16, rails: true }],
    ['24 in platform, rails', 80, 144, 61, 0, { h: 24, rails: true }],
    ['32 in platform, rails', 80, 168, 69, 0, { h: 32, rails: true }],
    ['40 in platform, rails and steps', 84, 192, 77, 0, { h: 40, rails: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W, D } = a, h = v.h * IN, pl = 66 * IN, ramp = D * 0.42, py = YF + ramp;
    prismX(a, [[YF, Z0], [py, Z0 + h], [YB - 18 * IN, Z0 + h], [YB - 18 * IN, Z0]], X0, X1); a.outline();
    const n = Math.max(2, Math.round(v.h / 7));
    for (let i = 0; i < n; i++) { const y0 = YB - 18 * IN + (18 * IN * i) / n, y1 = YB - 18 * IN + (18 * IN * (i + 1)) / n; a.box(X0 + 8 * IN, y0, Z0, X1 - 8 * IN, y1, Z0 + h * (1 - (i + 1) / (n + 1))); }
    a.box(cx - 2 * IN, py + 18 * IN, Z0 + h, cx + 2 * IN, py + 22 * IN, Z0 + h + 36 * IN); a.box(cx - 10 * IN, py + 16 * IN, Z0 + h + 34 * IN, cx + 10 * IN, py + 24 * IN, Z0 + h + 36 * IN); a.box(cx - 8 * IN, py + 6 * IN, Z0 + h, cx + 8 * IN, py + 12 * IN, Z0 + h + 4 * IN);
    if (v.rails) for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 1.5 * IN); a.tube([[x, py + 12 * IN, Z0 + h + 36 * IN], [x, YB - 22 * IN, Z0 + h + 36 * IN]], [0.9 * IN, 0.9 * IN], 6); for (const y of [py + 12 * IN, YB - 22 * IN]) a.cyl(x, y, Z0 + h, Z0 + h + 36 * IN, 0.8 * IN, 8); a.tube([[x, YB - 22 * IN, Z0 + h + 36 * IN], [x, YB - 1 * IN, Z0 + 14 * IN]], [0.9 * IN, 0.9 * IN], 6); }
    a.line(X0, py, X1, py, 'EQUIP-DETAIL'); a.line(X0, YB - 18 * IN, X1, YB - 18 * IN, 'EQUIP-DETAIL');
    a.log('Added the deck, front run-off ramp, back steps, hold-bar post with bike cradle and side handrails where fitted (plan and 3D).');
  } }),

// ============================================================================================ speedrun/trophies
fam({ cat: 'speedrun/trophies', title: 'Generic star-topped column trophy',
  desc: (v) => `Award with a two-tier square base and engraving plate, a turned column with a collar ring and a flat five-point star plate on top, ${v.H} in tall.`,
  vs: [
    ['6 in tall', 4, 4, 6, 0, { H: 6 }], ['8 in tall', 5, 5, 8, 0, { H: 8 }], ['10 in tall', 5, 5, 10, 0, { H: 10 }], ['12 in tall', 6, 6, 12, 0, { H: 12 }],
    ['16 in tall', 7, 7, 16, 0, { H: 16 }], ['20 in tall', 8, 8, 20, 0, { H: 20 }], ['24 in tall', 9, 9, 24, 0, { H: 24 }], ['30 in tall', 10, 10, 30, 0, { H: 30 }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H, W } = a, b1 = H * 0.07, b2 = H * 0.13, R = Math.min(W * 0.48, H * 0.2), zs = Z0 + H - R;
    a.box(X0, YF, Z0, X1, YB, Z0 + b1); a.box(X0 + W * 0.08, YF + W * 0.08, Z0 + b1, X1 - W * 0.08, YB - W * 0.08, Z0 + b2); a.outline(); a.rect(X0 + W * 0.08, YF + W * 0.08, X1 - W * 0.08, YB - W * 0.08, 'EQUIP-DETAIL');
    a.box(cx - W * 0.22, YF + W * 0.06, Z0 + b1 + (b2 - b1) * 0.2, cx + W * 0.22, YF + W * 0.08, Z0 + b2 * 0.9);
    lathe(a, cx, cy, Z0 + b2, [[0, W * 0.24], [H * 0.02, W * 0.18], [H * 0.06, W * 0.1], [H * 0.2, W * 0.07], [H * 0.3, W * 0.12], [H * 0.34, W * 0.12], [H * 0.36, W * 0.07], [zs - Z0 - b2 - H * 0.04, W * 0.06], [zs - Z0 - b2, W * 0.04]], 16);
    a.cyl(cx, cy, Z0 + b2 + H * 0.3, Z0 + b2 + H * 0.34, W * 0.15, 14);
    prismSY(a, starPts(cx, zs, R, R * 0.42, 5, Math.PI / 2), cy - W * 0.05, cy + W * 0.05); a.circ(cx, cy, W * 0.07, 'EQUIP-DETAIL');
    a.log('Added the two-tier base with plate, turned column, collar ring and star plate (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic medal hook board on feet',
  desc: (v) => `Standing display board with ${v.rows} row${v.rows > 1 ? 's' : ''} of ${v.per} brass hooks, each holding a round medal on a ribbon strip, a top rail and two T-shaped feet.`,
  vs: [
    ['1 row of 4', 20, 12, 22, 0, { rows: 1, per: 4 }], ['1 row of 6', 28, 12, 22, 0, { rows: 1, per: 6 }], ['2 rows of 5', 26, 12, 34, 0, { rows: 2, per: 5 }],
    ['2 rows of 8', 38, 14, 34, 0, { rows: 2, per: 8 }], ['3 rows of 6', 30, 14, 46, 0, { rows: 3, per: 6 }], ['3 rows of 10', 46, 14, 46, 0, { rows: 3, per: 10 }], ['4 rows of 8', 38, 16, 58, 0, { rows: 4, per: 8 }]],
  build: (a, v) => {
    const { X0, X1, YF, YB, Z0, H, W } = a, by = YB - 2 * IN, fh = 3 * IN, bw = W - 2 * IN, rh = (H - fh - 4 * IN) / v.rows, pitch = bw / v.per;
    a.box(X0 + 1 * IN, by, Z0 + fh, X1 - 1 * IN, by + 1 * IN, Z0 + H); a.box(X0 + 0.5 * IN, by - 0.3 * IN, Z0 + H - 1.2 * IN, X1 - 0.5 * IN, by + 1.3 * IN, Z0 + H); a.outline();
    for (const s of [0, 1]) { const x = s ? X1 - 4 * IN : X0 + 2 * IN; a.box(x, YF, Z0, x + 2 * IN, YB, Z0 + fh); a.box(x + 0.2 * IN, by, Z0 + fh, x + 1.8 * IN, by + 1 * IN, Z0 + fh + 4 * IN); }
    for (let r = 0; r < v.rows; r++) { const zh = Z0 + H - 3.2 * IN - r * rh;
      a.box(X0 + 1.5 * IN, by - 0.2 * IN, zh - 0.5 * IN, X1 - 1.5 * IN, by, zh - 0.3 * IN);
      for (let i = 0; i < v.per; i++) { const x = X0 + 1 * IN + (i + 0.5) * pitch; a.ycyl(by - 0.9 * IN, by, x, zh, 0.15 * IN, 6); a.box(x - 0.55 * IN, by - 1.1 * IN, zh - rh * 0.28, x + 0.55 * IN, by - 0.9 * IN, zh); a.ycyl(by - 1.5 * IN, by - 1.1 * IN, x, zh - rh * 0.28 - 0.9 * IN, 1.05 * IN, 16); a.ycyl(by - 1.65 * IN, by - 1.5 * IN, x, zh - rh * 0.28 - 0.9 * IN, 0.55 * IN, 10); } }
    a.rect(X0 + 1 * IN, by, X1 - 1 * IN, by + 1 * IN, 'EQUIP-DETAIL');
    a.log('Added the board, top rail, feet, hooks, ribbon strips and round medals (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic sliding name plate standings board',
  desc: (v) => `Floor-standing frame for ${v.rows} places: a header board with a ${v.topper ? 'star topper, ' : ''}title strip, one horizontal slot rail per place with a number tile and a long sliding name plate, two posts and two cross feet.`,
  vs: [
    ['3 places', 30, 18, 40, 0, { rows: 3 }], ['5 places', 34, 18, 52, 0, { rows: 5 }], ['6 places, star topper', 36, 18, 64, 0, { rows: 6, topper: true }],
    ['8 places', 36, 20, 68, 0, { rows: 8 }], ['10 places', 40, 20, 80, 0, { rows: 10 }], ['10 places, star topper', 40, 20, 90, 0, { rows: 10, topper: true }]],
  build: (a, v) => {
    const { cx, X0, X1, YF, YB, Z0, H, W } = a, my = (YF + YB) / 2, fh = 3 * IN, hh = 7 * IN, top = Z0 + H - (v.topper ? 6 * IN : 0), rh = (top - Z0 - fh - hh - 1 * IN) / v.rows;
    for (const s of [-1, 1]) { a.box(cx + s * (W / 2 - 3 * IN) - 1 * IN, YF + 1 * IN, Z0, cx + s * (W / 2 - 3 * IN) + 1 * IN, YB - 1 * IN, Z0 + fh); a.box(cx + s * (W / 2 - 3 * IN) - 1 * IN, my - 1 * IN, Z0 + fh, cx + s * (W / 2 - 3 * IN) + 1 * IN, my + 1 * IN, top); }
    a.box(X0 + 1 * IN, my - 0.8 * IN, top - hh, X1 - 1 * IN, my + 0.8 * IN, top); a.box(X0 + 1.5 * IN, my - 1.3 * IN, top - hh + 1.2 * IN, X1 - 1.5 * IN, my - 0.8 * IN, top - 1.2 * IN); a.outline(); a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN');
    a.box(X0 + 3 * IN, my - 0.5 * IN, Z0 + fh, X1 - 3 * IN, my + 0.5 * IN, top - hh);
    for (let i = 0; i < v.rows; i++) { const z1 = top - hh - 0.5 * IN - i * rh, z0 = z1 - rh * 0.78; a.box(X0 + 3 * IN, my - 1 * IN, z0, X1 - 3 * IN, my - 0.5 * IN, z0 + 0.3 * IN); a.box(X0 + 3.4 * IN, my - 1.3 * IN, z0 + 0.3 * IN, X0 + 3.4 * IN + rh * 0.78, my - 0.5 * IN, z1); a.box(X0 + 3.4 * IN + rh * 0.9, my - 1.2 * IN, z0 + 0.3 * IN, X1 - 3.4 * IN, my - 0.5 * IN, z1); a.line(X0 + 3 * IN, my - 1.2 * IN, X1 - 3 * IN, my - 1.2 * IN, 'EQUIP-DETAIL'); }
    if (v.topper) prismSY(a, starPts(cx, top + 3.2 * IN, 3.1 * IN, 1.3 * IN, 5, Math.PI / 2), my - 0.4 * IN, my + 0.4 * IN);
    a.log('Added the posts and feet, header board, slot rail, number tiles, sliding name plates and star topper where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic laurel wreath award on stand',
  desc: (v) => `A ring of ${v.leaves} paired leaf shapes on a round wire, a ribbon bow at the bottom and a short pole on a weighted round base, ${v.R * 2} in across.`,
  vs: [
    ['8 in wreath', 10, 6, 12, 0, { R: 4, leaves: 16 }], ['12 in wreath', 14, 7, 17, 0, { R: 6, leaves: 20 }], ['16 in wreath', 18, 8, 21, 0, { R: 8, leaves: 24 }],
    ['24 in wreath', 26, 10, 30, 0, { R: 12, leaves: 28 }], ['32 in wreath', 34, 12, 40, 0, { R: 16, leaves: 36 }]],
  build: (a, v) => {
    const { cx, cy, Z0, H, W, X0, X1, YF, YB } = a, R = v.R * IN, zc = Z0 + H - R - 0.8 * IN, lr = Math.min(R * 0.22, 2 * IN);
    a.cyl(cx, cy, Z0, Z0 + 0.8 * IN, Math.min(W * 0.3, 4 * IN + R * 0.25), 18); a.cyl(cx, cy, Z0 + 0.8 * IN, zc - R + 0.5 * IN, 0.45 * IN, 8); a.outline();
    ringXZ(a, cx, cy, zc, R, 0.2 * IN, 28);
    for (let i = 0; i < v.leaves; i++) { const t = (i / v.leaves) * TAU, x = cx + R * Math.cos(t), z = zc + R * Math.sin(t), h = Math.abs(Math.cos(t)) > Math.abs(Math.sin(t)); const o = (i % 2 ? 1 : -1) * lr * 0.5, nx = -Math.sin(t) * o, nz = Math.cos(t) * o; if (R * 0 + Math.hypot(x - cx, z - (zc - R)) < R * 0.45) continue; a.ell(x + Math.cos(t) * lr * 0.3, cy, z + Math.sin(t) * lr * 0.3, h ? lr * 0.35 : lr, 0.25 * IN, h ? lr : lr * 0.35, 8, 5); }
    a.ell(cx - lr * 1.1, cy, zc - R, lr * 1.2, 0.35 * IN, lr * 0.7, 10, 6); a.ell(cx + lr * 1.1, cy, zc - R, lr * 1.2, 0.35 * IN, lr * 0.7, 10, 6); a.cyl(cx, cy, zc - R - lr * 0.4, zc - R + lr * 0.4, lr * 0.4, 10);
    a.circ(cx, cy, Math.min(W * 0.3, 4 * IN + R * 0.25), 'EQUIP-DETAIL'); a.circ(cx, cy, 0.45 * IN, 'EQUIP-DETAIL');
    a.log('Added the base, pole, wire ring, paired leaves and ribbon bow (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic victory bell on a post frame',
  desc: (v) => `A flared ${v.dia}-in bell hung from a cross beam between two posts, with a clapper, two foot plates${v.base ? ' on a shared base plank' : ''}${v.dia >= 8 ? ' and a pull rope with a knot' : ''}.`,
  vs: [
    ['4 in bell, desk', 7, 5, 8, 0, { dia: 4 }], ['6 in bell, desk', 9, 6, 11, 0, { dia: 6 }], ['8 in bell, table', 12, 7, 15, 0, { dia: 8, base: true }],
    ['10 in bell, floor', 15, 9, 22, 0, { dia: 10, base: true }], ['12 in bell, floor', 18, 10, 26, 0, { dia: 12, base: true }], ['16 in bell, floor', 23, 12, 34, 0, { dia: 16, base: true }], ['20 in bell, floor', 28, 14, 42, 0, { dia: 20, base: true }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H, W } = a, bd = v.dia * IN, pl = v.base ? 1.2 * IN : 0.5 * IN, post = Math.max(0.5 * IN, bd * 0.06), top = Z0 + H, beam = top - post * 1.2, bh = bd * 0.85;
    if (v.base) a.box(X0, YF, Z0, X1, YB, Z0 + pl); a.outline();
    for (const s of [-1, 1]) { const x = cx + s * (W / 2 - post * 1.2); a.box(x - post, cy - post, Z0 + pl, x + post, cy + post, top); a.box(x - post * 1.7, cy - post * 1.7, Z0, x + post * 1.7, cy + post * 1.7, Z0 + pl); }
    a.box(X0, cy - post, beam, X1, cy + post, top); a.ycyl(cy - post * 1.2, cy + post * 1.2, cx, beam - post * 0.3, post * 0.45, 8);
    lathe(a, cx, cy, beam - post * 0.5 - bh, [[0, bd / 2], [bh * 0.04, bd * 0.47], [bh * 0.12, bd * 0.4], [bh * 0.3, bd * 0.3], [bh * 0.55, bd * 0.22], [bh * 0.8, bd * 0.17], [bh * 0.95, bd * 0.12], [bh, bd * 0.06]], 20);
    a.tube([[cx, cy, beam - post * 0.5 - bh * 0.8], [cx, cy, beam - post * 0.5 - bh - bd * 0.05]], [bd * 0.02, bd * 0.03], 6); a.ell(cx, cy, beam - post * 0.5 - bh - bd * 0.05, bd * 0.06, bd * 0.06, bd * 0.06, 8, 5);
    if (v.dia >= 8) { a.tube([[cx + bd * 0.12, cy, beam - post * 0.5 - bh * 0.5], [cx + bd * 0.2, cy, Z0 + pl + (beam - Z0) * 0.3], [cx + bd * 0.2, cy, Z0 + pl + (beam - Z0) * 0.25]], [bd * 0.012, bd * 0.012, bd * 0.012], 5); a.ell(cx + bd * 0.2, cy, Z0 + pl + (beam - Z0) * 0.22, bd * 0.03, bd * 0.03, bd * 0.04, 6, 4); }
    a.circ(cx, cy, bd / 2, 'EQUIP-DETAIL'); a.circ(cx, cy, bd * 0.06, 'EQUIP-DETAIL');
    a.log('Added the posts and foot plates, cross beam, flared bell with clapper and the pull rope where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic hourglass timing trophy',
  desc: (v) => `Hourglass with two glass bulbs on a pinched neck, a sand fill in the lower bulb, round top and bottom plates joined by ${v.posts} turned posts, on a stepped plinth with an engraving plate.`,
  vs: [
    ['6 in, three posts', 4, 4, 6, 0, { posts: 3 }], ['8 in, three posts', 5, 5, 8, 0, { posts: 3 }], ['10 in, four posts', 6, 6, 10, 0, { posts: 4 }],
    ['14 in, four posts', 7, 7, 14, 0, { posts: 4 }], ['18 in, four posts', 8, 8, 18, 0, { posts: 4 }], ['24 in, three posts', 10, 10, 24, 0, { posts: 3 }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H, W } = a, pb = H * 0.14, pt = H * 0.05, g0 = Z0 + pb + pt, g1 = Z0 + H - pt, gh = g1 - g0, R = W * 0.32;
    a.box(X0, YF, Z0, X1, YB, Z0 + pb * 0.5); a.cyl(cx, cy, Z0 + pb * 0.5, Z0 + pb, W * 0.42, 24); a.cyl(cx, cy, Z0 + pb, g0, W * 0.38, 24); a.cyl(cx, cy, g1, Z0 + H, W * 0.38, 24); a.outline(); a.circ(cx, cy, W * 0.38, 'EQUIP-DETAIL');
    a.box(cx - W * 0.2, YF + W * 0.05, Z0 + pb * 0.1, cx + W * 0.2, YF + W * 0.08, Z0 + pb * 0.45);
    lathe(a, cx, cy, g0, [[0, R * 0.7], [gh * 0.05, R * 0.9], [gh * 0.2, R], [gh * 0.35, R * 0.75], [gh * 0.47, R * 0.2], [gh * 0.5, R * 0.1], [gh * 0.53, R * 0.2], [gh * 0.65, R * 0.75], [gh * 0.8, R], [gh * 0.95, R * 0.9], [gh, R * 0.7]], 24);
    lathe(a, cx, cy, g0, [[0, R * 0.55], [gh * 0.08, R * 0.8], [gh * 0.18, R * 0.82], [gh * 0.3, R * 0.5], [gh * 0.4, R * 0.1], [gh * 0.4, 0.01]], 18);
    for (let i = 0; i < v.posts; i++) { const t = (i / v.posts) * TAU + Math.PI / 4, x = cx + W * 0.33 * Math.cos(t), y = cy + W * 0.33 * Math.sin(t); lathe(a, x, y, g0, [[0, W * 0.035], [gh * 0.1, W * 0.025], [gh * 0.9, W * 0.025], [gh, W * 0.035]], 8); }
    a.log('Added the plinth and plate, end plates, glass bulbs with sand, and the turned posts (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic finish tape stand pair',
  desc: (v) => `Two round-based posts ${v.post} in tall with a ball cap, joined by a ${v.tapeW}-in wide tape that droops slightly${v.bunting ? ', with a row of triangular pennants under the tape' : ''}.`,
  vs: [
    ['6 ft span', 84, 14, 52, 0, { post: 48, tapeW: 2 }], ['10 ft span', 132, 14, 52, 0, { post: 48, tapeW: 2 }], ['12 ft span, wide tape', 156, 14, 52, 0, { post: 48, tapeW: 3 }],
    ['15 ft span', 192, 14, 56, 0, { post: 52, tapeW: 3 }], ['20 ft span with pennants', 252, 14, 56, 0, { post: 52, tapeW: 3, bunting: true }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H, W } = a, ph = v.post * IN, pr = 0.9 * IN;
    a.outline();
    for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 7 * IN); a.cyl(x, cy, Z0, Z0 + 1.2 * IN, 6.5 * IN, 18); a.cyl(x, cy, Z0 + 1.2 * IN, Z0 + ph, pr, 10); a.ell(x, cy, Z0 + ph + pr, pr * 1.3, pr * 1.3, pr * 1.3, 10, 6); a.circ(x, cy, 6.5 * IN, 'EQUIP-DETAIL'); a.cyl(x, cy, Z0 + ph * 0.5, Z0 + ph * 0.5 + 1 * IN, pr * 1.4, 10); }
    const xa = cx - (W / 2 - 7 * IN), xb = cx + (W / 2 - 7 * IN), n = 10, tw = v.tapeW * IN, zt = Z0 + ph - 2 * IN;
    for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 1) / n, sag = (f) => 4 * f * (1 - f) * 4 * IN; a.prism([[xa + (xb - xa) * f0, cy - 0.1 * IN], [xa + (xb - xa) * f1, cy - 0.1 * IN], [xa + (xb - xa) * f1, cy + 0.1 * IN], [xa + (xb - xa) * f0, cy + 0.1 * IN]], zt - sag((f0 + f1) / 2) - tw / 2, zt - sag((f0 + f1) / 2) + tw / 2);
      if (v.bunting && i % 1 === 0) { const xm = xa + (xb - xa) * (f0 + f1) / 2, zz = zt - sag((f0 + f1) / 2) - tw / 2; prismY(a, [[xm - 5 * IN, zz], [xm + 5 * IN, zz], [xm, zz - 8 * IN]], cy - 0.05 * IN, cy + 0.05 * IN); } }
    a.line(xa, cy, xb, cy, 'EQUIP-DETAIL');
    a.log('Added the weighted bases, posts with ball caps, drooping tape sections and pennants where fitted (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic shield plaque award on plinth',
  desc: (v) => `A ${v.w}-in shield-shaped plate with a raised rim, a centre star and an engraving plate, mounted upright on a two-step square plinth.`,
  vs: [
    ['6 in shield', 7, 5, 9, 0, { w: 6 }], ['8 in shield', 9, 5, 11, 0, { w: 8 }], ['10 in shield', 11, 6, 14, 0, { w: 10 }], ['12 in shield', 13, 6, 16, 0, { w: 12 }],
    ['16 in shield', 17, 7, 21, 0, { w: 16 }], ['20 in shield', 21, 8, 26, 0, { w: 20 }], ['24 in shield', 25, 9, 31, 0, { w: 24 }]],
  build: (a, v) => {
    const { cx, cy, X0, X1, YF, YB, Z0, H, W, D } = a, sw = v.w * IN, pb = H * 0.18, z0 = Z0 + pb, sh = H - pb, my = cy;
    a.box(X0, YF, Z0, X1, YB, Z0 + pb * 0.5); a.box(X0 + W * 0.08, YF + D * 0.1, Z0 + pb * 0.5, X1 - W * 0.08, YB - D * 0.1, z0); a.outline();
    a.box(cx - sw * 0.3, YF + D * 0.06, Z0 + pb * 0.1, cx + sw * 0.3, YF + D * 0.1, Z0 + pb * 0.45);
    const sp = (s) => [[cx - sw * s / 2, z0 + sh * s * 1], [cx + sw * s / 2, z0 + sh * s], [cx + sw * s / 2, z0 + sh * 0.5], [cx + sw * s * 0.3, z0 + sh * 0.2], [cx, z0], [cx - sw * s * 0.3, z0 + sh * 0.2], [cx - sw * s / 2, z0 + sh * 0.5]];
    const outer = [[cx - sw / 2, z0 + sh], [cx + sw / 2, z0 + sh], [cx + sw / 2, z0 + sh * 0.5], [cx + sw * 0.28, z0 + sh * 0.18], [cx, z0 + sh * 0.02], [cx - sw * 0.28, z0 + sh * 0.18], [cx - sw / 2, z0 + sh * 0.5]];
    prismY(a, outer, my - 0.4 * IN, my + 0.4 * IN);
    const k = 0.84, inner = outer.map(([x, z]) => [cx + (x - cx) * k, z0 + sh * 0.55 + (z - (z0 + sh * 0.55)) * k]);
    prismY(a, inner, my - 0.7 * IN, my - 0.4 * IN);
    prismSY(a, starPts(cx, z0 + sh * 0.62, sw * 0.22, sw * 0.09, 5, Math.PI / 2), my - 0.95 * IN, my - 0.7 * IN);
    a.box(cx - sw * 0.2, my - 0.9 * IN, z0 + sh * 0.3, cx + sw * 0.2, my - 0.7 * IN, z0 + sh * 0.38);
    a.box(cx - sw * 0.1, my, z0 - 0.1 * IN, cx + sw * 0.1, my + 0.8 * IN, z0 + sh * 0.4);
    a.line(X0 + W * 0.08, YF + D * 0.1, X1 - W * 0.08, YF + D * 0.1, 'EQUIP-DETAIL');
    a.log('Added the plinth steps with plate, shield plate with raised rim, centre star, engraving panel and rear support (plan and 3D).');
  } }),

fam({ cat: 'speedrun/trophies', title: 'Generic round victory step riser',
  desc: (v) => `Circular stepped riser of ${v.tiers} stacked drums ${v.dia} in across at the base with a rim ring on each tier, a flat top disc and a front number plate on every step, set on a thin foot ring.`,
  vs: [
    ['2 tiers, 24 in', 24, 24, 12, 0, { tiers: 2, dia: 24, th: 6 }], ['2 tiers, 36 in', 36, 36, 16, 0, { tiers: 2, dia: 36, th: 8 }], ['3 tiers, 30 in', 30, 30, 18, 0, { tiers: 3, dia: 30, th: 6 }],
    ['3 tiers, 42 in', 42, 42, 24, 0, { tiers: 3, dia: 42, th: 8 }], ['3 tiers, 60 in', 60, 60, 30, 0, { tiers: 3, dia: 60, th: 10 }], ['4 tiers, 48 in', 48, 48, 28, 0, { tiers: 4, dia: 48, th: 7 }],
    ['4 tiers, 72 in', 72, 72, 36, 0, { tiers: 4, dia: 72, th: 9 }], ['5 tiers, 84 in', 84, 84, 40, 0, { tiers: 5, dia: 84, th: 8 }]],
  build: (a, v) => {
    const { cx, cy, Z0, H, W, YF } = a, th = (H - 1 * IN) / v.tiers, R0 = W / 2;
    a.cyl(cx, cy, Z0, Z0 + 1 * IN, R0, 36); a.outline(); a.circ(cx, cy, R0, 'EQUIP');
    for (let i = 0; i < v.tiers; i++) { const r = R0 * (1 - i * (0.75 / v.tiers)) - 0.5 * IN, z0 = Z0 + 1 * IN + i * th; a.cyl(cx, cy, z0, z0 + th, r, 36); ringXY(a, cx, cy, z0 + th, r - 0.4 * IN, 0.35 * IN, 30); a.circ(cx, cy, r, 'EQUIP-DETAIL');
      a.box(cx - r * 0.12, cy - r - 0.15 * IN, z0 + th * 0.3, cx + r * 0.12, cy - r + 0.5 * IN, z0 + th * 0.8); }
    a.log('Added the foot ring, stacked drums with rim rings and the front number plates (plan and 3D).');
  } }),
];
