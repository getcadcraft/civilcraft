/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, fun. Original geometry; generic shapes, no franchise, character, brand or game. */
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
  const s = SEG[ch] || '', d = 8, bar = (x0, z0, x1, z1) => a.box(x0, y - d, z0, x1, y, z1), hh = h / 2;
  if (s.includes('a')) bar(x + t, z + h - t, x + w - t, z + h); if (s.includes('g')) bar(x + t, z + hh - t / 2, x + w - t, z + hh + t / 2); if (s.includes('d')) bar(x + t, z, x + w - t, z + t);
  if (s.includes('f')) bar(x, z + hh, x + t, z + h - t); if (s.includes('b')) bar(x + w - t, z + hh, x + w, z + h - t); if (s.includes('e')) bar(x, z + t, x + t, z + hh); if (s.includes('c')) bar(x + w - t, z + t, x + w, z + hh);
}
/** extrude a star-shaped polygon given as [x, z] points between y0 and y1 (facing -Y) */
function prismSY(a, poly, y0, y1) {
  const n = poly.length, cx = poly.reduce((s, p) => s + p[0], 0) / n, cz = poly.reduce((s, p) => s + p[1], 0) / n;
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[cx, y0, cz], [p[0], y0, p[1]], [q[0], y0, q[1]]], [[cx, y1, cz], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]]], [[p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]]); }
  return a;
}
export default [

// ============================================================================================ fun/characters
fam({ cat: 'fun/characters', title: 'Generic rabbit mascot figure',
  desc: (v) => `Sitting rabbit mascot with a pear-shaped body, a round head with two eyes, a nose and cheeks, ${v.lop ? 'two long drooping ears' : 'two tall upright ears with inner pads'}, two front paws, two long hind feet and a round tail${v.carrot ? ', holding a carrot with a leafy top' : ''}${v.bow ? ' and a bow tie' : ''}.`,
  vs: [
    ['sitting, 18 in', 10, 12, 18, 0, {}],
    ['lop-eared, 20 in', 11, 13, 20, 0, { lop: true }],
    ['with carrot, 24 in', 14, 14, 24, 0, { carrot: true }],
    ['with bow tie, 30 in', 15, 16, 30, 0, { bow: true }],
    ['tall ears with carrot and bow, 40 in', 18, 18, 40, 0, { carrot: true, bow: true }],
    ['giant lobby size, 72 in', 32, 34, 72, 0, { bow: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2 + D * 0.04, bw = W * 0.34, bz = Z0 + H * 0.26, hr = H * 0.15, hz = Z0 + H * (v.lop ? 0.55 : 0.5);
    a.ell(cx, yc, bz, bw, D * 0.34, H * 0.22, 18, 10); a.ell(cx, yc - D * 0.1, bz + H * 0.02, bw * 0.7, D * 0.22, H * 0.16, 12, 8);
    a.ell(cx, yc, hz, hr * 1.05, hr, hr * 0.95, 16, 10);
    for (const s of [-1, 1]) {
      ball(a, cx + s * hr * 0.45, yc - hr * 0.92, hz + hr * 0.25, hr * 0.13, 8, 5);
      a.ell(cx + s * hr * 0.55, yc - hr * 0.7, hz - hr * 0.25, hr * 0.38, hr * 0.3, hr * 0.3, 8, 5);
      if (v.lop) { a.tube([[cx + s * hr * 0.7, yc, hz + hr * 0.6], [cx + s * hr * 1.05, yc, hz + hr * 0.1], [cx + s * hr * 1.15, yc, hz - hr * 0.9]], [hr * 0.22, hr * 0.26, hr * 0.2], 8); }
      else { a.ell(cx + s * hr * 0.5, yc, hz + hr * 1.9, hr * 0.26, hr * 0.14, hr * 1.1, 8, 7); a.ell(cx + s * hr * 0.5, yc - hr * 0.1, hz + hr * 1.9, hr * 0.14, hr * 0.06, hr * 0.85, 6, 5); }
      a.ell(cx + s * bw * 0.65, yc - D * 0.28, Z0 + H * 0.03, bw * 0.28, D * 0.2, H * 0.03, 10, 5); a.ellp(cx + s * bw * 0.65, yc - D * 0.28, bw * 0.28, D * 0.2, 'EQUIP-DETAIL');
      a.tube([[cx + s * bw * 0.75, yc - D * 0.12, bz + H * 0.09], [cx + s * bw * 0.6, yc - D * 0.3, bz - H * 0.04]], [bw * 0.17, bw * 0.14], 8);
    }
    ball(a, cx, yc - hr * 1.0, hz - hr * 0.1, hr * 0.12, 6, 4);
    ball(a, cx, yc + D * 0.34, bz - H * 0.02, bw * 0.28, 10, 6);
    if (v.carrot) { const kx = cx + bw * 0.1, ky = yc - D * 0.34, kz = bz + H * 0.02; a.tube([[kx, ky - 2, kz + H * 0.08], [kx, ky - H * 0.1, kz - H * 0.07]], [H * 0.045, 1], 10); for (let i = -1; i <= 1; i++) a.tube([[kx, ky - 2, kz + H * 0.08], [kx + i * H * 0.03, ky - 2, kz + H * 0.17]], [H * 0.01, 0.5], 5); }
    if (v.bow) { const nz = hz - hr * 0.95; for (const s of [-1, 1]) prismY(a, [[cx, nz], [cx + s * hr * 0.55, nz + hr * 0.2], [cx + s * hr * 0.55, nz - hr * 0.2]], yc - hr * 0.95, yc - hr * 0.82); ball(a, cx, yc - hr * 0.88, nz, hr * 0.1, 6, 4); }
    a.circ(cx, yc, hr, 'EQUIP-DETAIL'); a.ellp(cx, yc, bw, D * 0.34); a.log('Added the body, head, ears, paws, hind feet, tail and the carrot or bow tie (plan and 3D).');
  } }),

fam({ cat: 'fun/characters', title: 'Generic octopus mascot figure',
  desc: (v) => `Octopus mascot with a domed head, two big eyes with pupils, a smile, ${v.arms} curling tentacles with rounded tips${v.hat ? ', a small top hat' : ''}${v.glasses ? ' and round glasses' : ''}${v.bubbles ? ' and three bubbles floating above' : ''}.`,
  vs: [
    ['eight-armed, 14 in', 16, 16, 14, 0, { arms: 8 }],
    ['eight-armed, 24 in', 28, 28, 24, 0, { arms: 8, bubbles: true }],
    ['six-armed little, 10 in', 11, 11, 10, 0, { arms: 6 }],
    ['top hat, 30 in', 34, 34, 30, 0, { arms: 8, hat: true }],
    ['with glasses, 36 in', 40, 40, 36, 0, { arms: 8, glasses: true }],
    ['giant lobby size, 72 in', 80, 80, 72, 0, { arms: 8, hat: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, R = m.min(W, D) / 2, hr = R * 0.42, hz = Z0 + H * 0.52;
    a.ell(cx, yc, hz, hr, hr, H * 0.34, 18, 12);
    for (let i = 0; i < v.arms; i++) {
      const t = (i * TAU) / v.arms + 0.2, c = m.cos(t), s = m.sin(t);
      const pts = [], rd = [], zs = hz - H * 0.14, zf = Z0 + H * 0.05;
      for (let k = 0; k <= 8; k++) { const f = k / 8, rr = hr * 0.7 + (R * 0.92 - hr * 0.7) * m.pow(f, 0.85), w = 0.16 * m.sin(f * m.PI) * (i % 2 ? 1 : -1), e = f < 0.6 ? (f / 0.6) * (f / 0.6) * (3 - 2 * f / 0.6) : 1, zz = zs + (zf - zs) * e + (f > 0.6 ? m.pow((f - 0.6) / 0.4, 2) * H * 0.12 : 0); pts.push([cx + c * rr - s * R * w * 0.25, yc + s * rr + c * R * w * 0.25, zz]); rd.push(hr * (0.36 - 0.27 * f) + 1); }
      a.tube(pts, rd, 8);
      a.line(cx + c * hr * 0.5, yc + s * hr * 0.5, cx + c * R * 0.9, yc + s * R * 0.9, 'EQUIP-DETAIL');
    }
    const fy = yc - hr * 0.95, ez = hz + H * 0.03;
    for (const s of [-1, 1]) { a.ell(cx + s * hr * 0.4, fy + 2, ez, hr * 0.28, 4, hr * 0.3, 10, 8); ball(a, cx + s * hr * 0.4, fy - 1, ez - hr * 0.03, hr * 0.13, 6, 4); if (v.glasses) a.tube([[cx + s * hr * 0.4 - hr * 0.34, fy - 3, ez], [cx + s * hr * 0.4, fy - 3, ez + hr * 0.34], [cx + s * hr * 0.4 + hr * 0.34, fy - 3, ez], [cx + s * hr * 0.4, fy - 3, ez - hr * 0.34], [cx + s * hr * 0.4 - hr * 0.34, fy - 3, ez]], [hr * 0.04, hr * 0.04, hr * 0.04, hr * 0.04, hr * 0.04], 5); }
    if (v.glasses) a.tube([[cx - hr * 0.06, fy - 3, ez], [cx + hr * 0.06, fy - 3, ez]], [hr * 0.04, hr * 0.04], 5);
    a.tube([[cx - hr * 0.3, fy - 1, hz - hr * 0.35], [cx - hr * 0.1, fy - 3, hz - hr * 0.5], [cx + hr * 0.1, fy - 3, hz - hr * 0.5], [cx + hr * 0.3, fy - 1, hz - hr * 0.35]], [hr * 0.05, hr * 0.05, hr * 0.05, hr * 0.05], 5);
    const topz = hz + H * 0.34;
    if (v.hat) { a.cyl(cx, yc, topz - hr * 0.1, topz, hr * 0.85, 16); a.cyl(cx, yc, topz, Z0 + H, hr * 0.5, 16); }
    if (v.bubbles) for (const [bx, bz, br] of [[0.3, 0.9, 0.06], [0.45, 0.78, 0.045], [0.18, 0.78, 0.035]]) ball(a, cx + R * bx, yc + R * bx * 0.2, Z0 + H * bz, H * br, 10, 6);
    a.circ(cx, yc, hr, 'EQUIP'); a.circ(cx, yc, R * 0.98, 'EQUIP-HIDDEN'); a.log('Added the head, eyes, mouth, curling tentacles and the hat, glasses or bubbles (plan and 3D).');
  } }),

fam({ cat: 'fun/characters', title: 'Generic matryoshka nesting doll set',
  desc: (v) => `Row of ${v.n} wooden nesting dolls from tallest to smallest, each a turned egg-shaped body with a painted face, a head scarf, an apron panel and a waist seam line${v.open ? ', the largest opened with its top half lifted off' : ''}, standing on flat bases.`,
  vs: [
    ['three dolls, 8 in', 12, 5, 8, 0, { n: 3 }],
    ['five dolls, 8 in', 18, 5, 8, 0, { n: 5 }],
    ['seven dolls, 10 in', 26, 6, 10, 0, { n: 7 }],
    ['five dolls, 14 in', 32, 9, 14, 0, { n: 5 }],
    ['opened set of four, 12 in', 24, 8, 12, 0, { n: 4, open: true }],
    ['display set of five, 30 in', 66, 19, 30, 0, { n: 5 }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, n = v.n;
    const sc = (i) => 1 - (i * 0.55) / m.max(1, n - 1), rr = (i) => m.min(sc(i) * H * 0.3, D * 0.48), tot = Array.from({ length: n }, (_, i) => 2 * rr(i)).reduce((s, x) => s + x, 0), k = m.min(1, (W * 0.97) / tot), gap = n > 1 ? m.max(0, W - tot * k) / (n - 1) : 0;
    let x = a.X0 + (n > 1 ? 0 : (W - tot * k) / 2);
    for (let i = 0; i < n; i++) {
      const r = rr(i) * k, h = sc(i) * H, px = x + r, open = v.open && i === 0; x += 2 * r + gap;
      const top = open ? 0.5 : 1, lift = open ? h * 0.0 : 0;
      lathe(a, px, yc, Z0, [[0.02 * h, r * 0.78], [0.1 * h, r * 0.96], [0.3 * h, r], [0.5 * h, r * 0.9], [0.62 * h, r * 0.72], [0.7 * h, r * 0.62]].filter(([z]) => z <= top * h + 0.001), 16);
      if (open) { lathe(a, px, yc, Z0, [[0.5 * h, r * 0.9], [0.5 * h - 2, r * 0.82]], 16); a.cyl(px, yc, Z0 + h * 0.5 - 1, Z0 + h * 0.5, r * 0.85, 16); }
      if (!open) {
        a.ell(px, yc, Z0 + h * 0.82, r * 0.62, r * 0.6, h * 0.17, 14, 9);
        a.ell(px, yc - r * 0.5, Z0 + h * 0.83, r * 0.4, r * 0.18, h * 0.12, 10, 6);
        for (const s of [-1, 1]) ball(a, px + s * r * 0.16, yc - r * 0.62, Z0 + h * 0.84, r * 0.05, 5, 4);
        a.tube([[px - r * 0.62, yc, Z0 + h * 0.78], [px, yc - r * 0.62, Z0 + h * 0.76], [px + r * 0.62, yc, Z0 + h * 0.78], [px, yc + r * 0.62, Z0 + h * 0.78], [px - r * 0.62, yc, Z0 + h * 0.78]], [r * 0.05, r * 0.05, r * 0.05, r * 0.05, r * 0.05], 6);
        a.ell(px, yc - r * 0.86, Z0 + h * 0.4, r * 0.38, 3, h * 0.2, 10, 6);
      } else {
        lathe(a, px, yc, Z0 + h * 0.62, [[0, r * 0.88], [h * 0.12, r * 0.7], [h * 0.2, r * 0.62]], 16); a.ell(px, yc, Z0 + h * 0.97, r * 0.62, r * 0.6, h * 0.17, 14, 9);
      }
      a.tube([[px, yc, Z0 + h * 0.5], [px, yc, Z0 + h * 0.5 + 0.1]], [r * 0.92, r * 0.92], 16); a.circ(px, yc, r, 'EQUIP'); a.circ(px, yc, r * 0.6, 'EQUIP-DETAIL');
    }
    a.log('Added each turned doll with its face, scarf, apron and seam, and the opened top half (plan and 3D).');
  } }),

fam({ cat: 'fun/characters', title: 'Generic cactus character in pot',
  desc: (v) => `Cactus character in a tapered clay pot with a soil top, a ribbed round-topped trunk${v.arms ? `, ${v.arms} upturned arm${v.arms > 1 ? 's' : ''}` : ''}, two eyes and a smile${v.flower ? ', a flower of eight petals on top' : ''}${v.shades ? ' and sunglasses' : ''}.`,
  vs: [
    ['one-armed, 12 in', 8, 7, 12, 0, { arms: 1 }],
    ['two-armed, 18 in', 12, 9, 18, 0, { arms: 2 }],
    ['flowering, 20 in', 12, 9, 20, 0, { arms: 2, flower: true }],
    ['armless barrel, 10 in', 8, 8, 10, 0, { arms: 0, flower: true }],
    ['with sunglasses, 30 in', 20, 13, 30, 0, { arms: 2, shades: true }],
    ['giant lobby size, 72 in', 44, 28, 72, 0, { arms: 2, flower: true, shades: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, pr = m.min(W * (v.arms ? 0.2 : 0.4), D * 0.46), ph = H * 0.3, tr = pr * (v.arms ? 0.9 : 1.05), tz0 = Z0 + ph;
    a.cone(cx, yc, Z0, Z0 + ph * 0.86, pr * 0.72, pr, 18); a.cyl(cx, yc, Z0 + ph * 0.86, Z0 + ph, pr * 1.08, 18); a.cyl(cx, yc, Z0 + ph, Z0 + ph + 1.5, pr * 0.95, 18);
    const top = Z0 + H * (v.flower ? 0.9 : 0.97);
    a.tube([[cx, yc, tz0], [cx, yc, top - tr * 0.8], [cx, yc, top - tr * 0.3], [cx, yc, top]], [tr * 0.98, tr, tr * 0.8, tr * 0.12], 14);
    for (let i = 0; i < 6; i++) { const t = (i * TAU) / 6; a.tube([[cx + tr * 0.98 * m.cos(t), yc + tr * 0.98 * m.sin(t), tz0 + 4], [cx + tr * 0.98 * m.cos(t), yc + tr * 0.98 * m.sin(t), top - tr * 0.7]], [tr * 0.07, tr * 0.07], 5); }
    for (let k = 0; k < v.arms; k++) { const s = k ? 1 : -1, ax = tr * 0.9, az = tz0 + (top - tz0) * (k ? 0.46 : 0.58);
      a.tube([[cx + s * ax, yc, az], [cx + s * (ax + tr * 0.9), yc, az], [cx + s * (ax + tr * 0.95), yc, az + (top - tz0) * 0.3]], [tr * 0.42, tr * 0.4, tr * 0.38], 10); ball(a, cx + s * (ax + tr * 0.95), yc, az + (top - tz0) * 0.3, tr * 0.38, 8, 5); }
    const fy = yc - tr * 0.98, ez = tz0 + (top - tz0) * 0.6;
    for (const s of [-1, 1]) { if (v.shades) { a.box(cx + s * tr * 0.45 - tr * 0.3, fy - 2, ez - tr * 0.18, cx + s * tr * 0.45 + tr * 0.3, fy + 1, ez + tr * 0.16); } else { ball(a, cx + s * tr * 0.38, fy, ez, tr * 0.14, 8, 5); } }
    if (v.shades) a.box(cx - tr * 0.2, fy - 2, ez + tr * 0.04, cx + tr * 0.2, fy + 1, ez + tr * 0.1);
    a.tube([[cx - tr * 0.35, fy, ez - tr * 0.4], [cx - tr * 0.12, fy - 2, ez - tr * 0.55], [cx + tr * 0.12, fy - 2, ez - tr * 0.55], [cx + tr * 0.35, fy, ez - tr * 0.4]], [tr * 0.05, tr * 0.05, tr * 0.05, tr * 0.05], 5);
    if (v.flower) { const fz = Z0 + H * 0.94; for (let i = 0; i < 8; i++) { const t = (i * TAU) / 8; a.ell(cx + tr * 0.5 * m.cos(t), yc + tr * 0.5 * m.sin(t), fz, tr * 0.3, tr * 0.3, tr * 0.08, 8, 4); } ball(a, cx, yc, fz + 1, tr * 0.22, 8, 5); }
    a.circ(cx, yc, pr, 'EQUIP'); a.circ(cx, yc, tr, 'EQUIP-DETAIL'); for (let k = 0; k < v.arms; k++) a.circ(cx + (k ? 1 : -1) * (tr * 1.8), yc, tr * 0.4, 'EQUIP-DETAIL');
    a.log('Added the pot, ribbed trunk, arms, face, sunglasses and the flower (plan and 3D).');
  } }),

// ============================================================================================ fun/novelty
fam({ cat: 'fun/novelty', title: 'Generic carousel merry-go-round',
  desc: (v) => `Fairground carousel on a round platform with a centre column, a scalloped canopy with a ${v.tiers === 2 ? 'second smaller tier and a ' : ''}finial, ${v.n} poled horses in a ring and ${v.lamps ? 'a ring of lamps under the canopy rim and ' : ''}a step ring around the base.`,
  vs: [
    ['six horses, 96 in', 96, 96, 108, 0, { n: 6, tiers: 1 }],
    ['eight horses, 132 in', 132, 132, 144, 0, { n: 8, tiers: 1, lamps: true }],
    ['ten horses two-tier, 168 in', 168, 168, 180, 0, { n: 10, tiers: 2, lamps: true }],
    ['four-horse junior, 72 in', 72, 72, 84, 0, { n: 4, tiers: 1 }],
    ['table model, 24 in', 24, 24, 28, 0, { n: 6, tiers: 1 }],
    ['twelve horses two-tier, 240 in', 240, 240, 240, 0, { n: 12, tiers: 2, lamps: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, R = m.min(W, D) / 2, pz = Z0 + H * 0.05, cz = Z0 + H * 0.74;
    a.cyl(cx, yc, Z0, Z0 + H * 0.025, R, 28); a.cyl(cx, yc, Z0 + H * 0.025, pz, R * 0.92, 28); a.circ(cx, yc, R, 'EQUIP'); a.circ(cx, yc, R * 0.92, 'EQUIP-DETAIL');
    a.cyl(cx, yc, pz, cz, R * 0.11, 14); a.cyl(cx, yc, pz, pz + H * 0.1, R * 0.17, 14); a.circ(cx, yc, R * 0.14, 'EQUIP-DETAIL');
    const rm = R * 0.88, rr = R * 0.62;
    for (let i = 0; i < v.n; i++) {
      const t = (i * TAU) / v.n, c = m.cos(t), s = m.sin(t), hx = cx + rr * c, hy = yc + rr * s, hz = pz + H * (0.2 + 0.05 * (i % 2)), alongX = m.abs(s) > m.abs(c), L = H * 0.17, sg = alongX ? (s > 0 ? -1 : 1) : (c > 0 ? 1 : -1);
      a.cyl(hx, hy, pz, cz - H * 0.02, H * 0.008 + 1.5, 6);
      const bx = alongX ? L : L * 0.38, by = alongX ? L * 0.38 : L;
      a.ell(hx, hy, hz, bx, by, H * 0.07, 12, 8);
      const nx = hx + (alongX ? sg * L * 0.9 : 0), ny = hy + (alongX ? 0 : sg * L * 0.9);
      a.ell(nx, ny, hz + H * 0.07, H * 0.03, H * 0.03, H * 0.07, 8, 6); a.ell(nx + (alongX ? sg * H * 0.05 : 0), ny + (alongX ? 0 : sg * H * 0.05), hz + H * 0.1, H * 0.035, H * 0.035, H * 0.03, 8, 5);
      a.tube([[hx - (alongX ? sg * L : 0), hy - (alongX ? 0 : sg * L), hz + H * 0.02], [hx - (alongX ? sg * L * 1.12 : 0), hy - (alongX ? 0 : sg * L * 1.12), hz - H * 0.06]], [H * 0.012, H * 0.006], 5);
      for (const q of [-0.5, 0.5]) a.cyl(hx + (alongX ? q * L : 0), hy + (alongX ? 0 : q * L), hz - H * 0.1, hz - H * 0.02, H * 0.01, 5);
      a.ellp(hx, hy, bx, by, 'EQUIP-DETAIL'); a.circ(hx, hy, 3, 'EQUIP-DETAIL');
    }
    a.cone(cx, yc, cz, Z0 + H * (v.tiers === 2 ? 0.86 : 0.95), rm * 1.08, rm * (v.tiers === 2 ? 0.45 : 0.06), 28); a.cyl(cx, yc, cz - H * 0.025, cz, rm * 1.1, 28);
    for (let i = 0; i < 20; i++) { const t = (i * TAU) / 20; ball(a, cx + rm * 1.08 * m.cos(t), yc + rm * 1.08 * m.sin(t), cz - H * 0.03, H * 0.016, 6, 4); }
    if (v.tiers === 2) { const z2 = Z0 + H * 0.86; a.cyl(cx, yc, z2 - 2, z2 + H * 0.02, rm * 0.46, 20); a.cone(cx, yc, z2 + H * 0.02, Z0 + H * 0.97, rm * 0.4, 0.05 * rm, 20); }
    if (v.lamps) for (let i = 0; i < 16; i++) { const t = (i * TAU) / 16 + 0.1; ball(a, cx + rm * 0.98 * m.cos(t), yc + rm * 0.98 * m.sin(t), cz - H * 0.07, H * 0.012, 6, 4); }
    ball(a, cx, yc, Z0 + H * 0.985, H * 0.015, 8, 5); a.circ(cx, yc, rm * 1.1, 'EQUIP-HIDDEN');
    a.log('Added the platform, centre column, poled horses, canopy with scalloped rim, lamps and finial (plan and 3D).');
  } }),

fam({ cat: 'fun/novelty', title: 'Generic hourglass novelty',
  desc: (v) => `Hourglass with two glass bulbs joined at a narrow neck, ${v.sand} of the sand in the lower bulb, round wooden end plates and ${v.posts} turned posts between them${v.rotate ? ', held in a ring frame that pivots on two side pins on a base' : ''}.`,
  vs: [
    ['three-post desk, 8 in', 4, 4, 8, 0, { posts: 3, sand: 'most' }],
    ['four-post, 12 in', 6, 6, 12, 0, { posts: 4, sand: 'half' }],
    ['three-post, 20 in', 9, 9, 20, 0, { posts: 3, sand: 'most' }],
    ['pivoting ring frame, 16 in', 10, 6, 16, 0, { posts: 0, rotate: true, sand: 'half' }],
    ['giant floor standing, 60 in', 24, 24, 60, 0, { posts: 4, sand: 'half' }],
    ['miniature, 3 in', 2, 2, 3, 0, { posts: 3, sand: 'most' }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, R = m.min(W, D) / 2, pl = H * 0.07, gr = R * (v.rotate ? 0.62 : 0.66), zb = Z0 + (v.rotate ? H * 0.06 : 0), z0 = zb + pl, z1 = Z0 + H - (v.rotate ? H * 0.06 : 0) - pl, hh = z1 - z0;
    if (v.rotate) {
      a.cyl(cx, yc, Z0, zb, R * 0.85, 20); a.circ(cx, yc, R * 0.85, 'EQUIP');
      a.box(a.X0 + W * 0.02, yc - D * 0.08, Z0, a.X1 - W * 0.02, yc + D * 0.08, Z0 + H * 0.05);
      for (const s of [-1, 1]) { a.box(cx + s * W * 0.43 - 3, yc - 3, Z0 + H * 0.05, cx + s * W * 0.43 + 3, yc + 3, Z0 + H * 0.5); }
      a.tube([[cx - W * 0.4, yc, Z0 + H * 0.5], [cx, yc, Z0 + H * 0.5 + H * 0.4], [cx + W * 0.4, yc, Z0 + H * 0.5], [cx, yc, Z0 + H * 0.5 - H * 0.4], [cx - W * 0.4, yc, Z0 + H * 0.5]], [3, 3, 3, 3, 3], 6);
      a.xcyl(cx - W * 0.46, cx - W * 0.38, yc, Z0 + H * 0.5, 3, 8); a.xcyl(cx + W * 0.38, cx + W * 0.46, yc, Z0 + H * 0.5, 3, 8);
    }
    const gz0 = v.rotate ? Z0 + H * 0.1 : z0, gz1 = v.rotate ? Z0 + H * 0.9 : z1, gh = gz1 - gz0, gR = v.rotate ? W * 0.28 : gr;
    a.cyl(cx, yc, gz0 - pl, gz0, v.rotate ? gR * 1.3 : R * 0.98, 20); a.cyl(cx, yc, gz1, gz1 + pl, v.rotate ? gR * 1.3 : R * 0.98, 20);
    lathe(a, cx, yc, gz0, [[0, gR * 0.55], [gh * 0.06, gR * 0.9], [gh * 0.2, gR], [gh * 0.35, gR * 0.78], [gh * 0.45, gR * 0.3], [gh * 0.5, gR * 0.09], [gh * 0.55, gR * 0.3], [gh * 0.65, gR * 0.78], [gh * 0.8, gR], [gh * 0.94, gR * 0.9], [gh, gR * 0.55]], 18);
    const lv = v.sand === 'most' ? 0.62 : 0.4; a.cone(cx, yc, gz0 + gh * 0.02, gz0 + gh * 0.02 + gh * 0.3 * lv / 0.62 * 0.9, gR * 0.8, gR * 0.12, 16);
    a.cone(cx, yc, gz0 + gh * 0.66, gz0 + gh * (0.66 + (v.sand === 'most' ? 0.12 : 0.22)), gR * 0.5, gR * 0.78, 16); a.cyl(cx, yc, gz0 + gh * 0.44, gz0 + gh * 0.56, gR * 0.03, 6);
    if (!v.rotate) for (let i = 0; i < v.posts; i++) { const t = (i * TAU) / v.posts + (v.posts === 4 ? m.PI / 4 : m.PI / 2); a.tube([[cx + R * 0.82 * m.cos(t), yc + R * 0.82 * m.sin(t), gz0], [cx + R * 0.82 * m.cos(t), yc + R * 0.82 * m.sin(t), gz0 + gh * 0.5], [cx + R * 0.82 * m.cos(t), yc + R * 0.82 * m.sin(t), gz1]], [R * 0.07, R * 0.045, R * 0.07], 8); a.circ(cx + R * 0.82 * m.cos(t), yc + R * 0.82 * m.sin(t), R * 0.07, 'EQUIP-DETAIL'); }
    a.circ(cx, yc, v.rotate ? gR : gr, 'EQUIP-DETAIL'); if (!v.rotate) a.circ(cx, yc, R * 0.98, 'EQUIP'); else a.outline();
    a.log('Added the end plates, glass bulbs with neck, sand cones and the posts or pivoting ring frame (plan and 3D).');
  } }),

fam({ cat: 'fun/novelty', title: 'Generic gumball vending machine',
  desc: (v) => `Gumball machine with a clear round globe holding ${v.rows} layers of gumballs, a metal collar and lid, a body with a coin slot, a turning knob and a tray with a flap door${v.stand ? ', on a pedestal stand with a round foot' : ''}.`,
  vs: [
    ['countertop, 13 in', 8, 8, 13, 0, { rows: 3 }],
    ['countertop large globe, 16 in', 10, 10, 16, 0, { rows: 4 }],
    ['pedestal stand, 40 in', 14, 14, 40, 0, { rows: 4, stand: true }],
    ['pedestal tall globe, 52 in', 18, 18, 52, 0, { rows: 6, stand: true }],
    ['mini desk, 9 in', 5, 5, 9, 0, { rows: 2 }],
    ['giant novelty display, 84 in', 36, 36, 84, 0, { rows: 8, stand: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, R = m.min(W, D) / 2, sz = Z0 + (v.stand ? H * 0.32 : 0), bodyh = (v.stand ? H * 0.2 : H * 0.34), gr = R * 0.85, gz = sz + bodyh + gr * 0.9, fy = yc - R * 0.82;
    if (v.stand) { a.cyl(cx, yc, Z0, Z0 + H * 0.03, R * 0.85, 20); a.cone(cx, yc, Z0 + H * 0.03, sz, R * 0.22, R * 0.14, 14); a.cyl(cx, yc, sz - H * 0.03, sz, R * 0.6, 18); a.circ(cx, yc, R * 0.85, 'EQUIP'); }
    else { a.cyl(cx, yc, Z0, Z0 + bodyh * 0.14, R * 0.92, 20); }
    a.cone(cx, yc, sz + (v.stand ? 0 : bodyh * 0.14), sz + bodyh, R * 0.8, R * 0.62, 20);
    a.box(cx - R * 0.3, fy - 3, sz + bodyh * 0.55, cx + R * 0.3, fy + 3, sz + bodyh * 0.78); a.box(cx - R * 0.03, fy - 4, sz + bodyh * 0.6, cx + R * 0.03, fy - 3, sz + bodyh * 0.75);
    a.xcyl(cx + R * 0.45, cx + R * 0.6, fy + 2, sz + bodyh * 0.66, R * 0.12, 10); a.box(cx + R * 0.47, fy - 4, sz + bodyh * 0.66 - 2, cx + R * 0.58, fy + 0.5, sz + bodyh * 0.66 + 2);
    a.box(cx - R * 0.35, fy - R * 0.2, sz + bodyh * 0.14, cx + R * 0.35, fy + 4, sz + bodyh * 0.4); a.box(cx - R * 0.3, fy - R * 0.2 - 1, sz + bodyh * 0.16, cx + R * 0.3, fy - R * 0.2 + 1, sz + bodyh * 0.3);
    a.cyl(cx, yc, sz + bodyh, sz + bodyh + H * 0.03, gr * 0.62, 18);
    a.ell(cx, yc, gz, gr, gr, gr, 20, 14); a.cyl(cx, yc, gz + gr * 0.82, gz + gr * 0.95, gr * 0.5, 16); a.cyl(cx, yc, gz + gr * 0.95, Z0 + H, gr * 0.3, 14); ball(a, cx, yc, Z0 + H - gr * 0.1, gr * 0.2, 10, 6);
    let cnt = 0; for (let r = 0; r < v.rows; r++) { const zz = sz + bodyh + H * 0.03 + gr * 0.14 + r * gr * 0.32, rad = m.sqrt(m.max(0.001, gr * gr - (zz - gz) * (zz - gz))) * 0.78, nb = m.max(1, m.floor(rad * TAU / (gr * 0.36)));
      for (let i = 0; i < nb; i++) { const t = (i * TAU) / nb + r * 0.4; ball(a, cx + rad * 0.85 * m.cos(t), yc + rad * 0.85 * m.sin(t), zz, gr * 0.15, 6, 4); cnt++; }
      if (rad > gr * 0.3) ball(a, cx, yc, zz, gr * 0.15, 6, 4); }
    a.circ(cx, yc, R * 0.8, 'EQUIP'); a.circ(cx, yc, gr, 'EQUIP-DETAIL'); a.rect(cx - R * 0.35, yc - R * 0.9, cx + R * 0.35, yc - R * 0.6, 'EQUIP-DETAIL');
    a.log('Added the base, body with coin slot, knob and tray, the globe, collar, lid and gumballs (plan and 3D).');
  } }),

fam({ cat: 'fun/novelty', title: 'Generic jack-in-the-box toy',
  desc: (v) => `Square toy box with ${v.open ? 'its lid hinged open at the back' : 'its lid raised on a spring'}, a side crank with a knob, a clown head on a coiled spring with a ruff collar and a pointed hat${v.stars ? ', and a star on each box side' : ''}.`,
  vs: [
    ['small, 6 in', 6, 6, 12, 0, { open: true }],
    ['classic, 8 in', 8, 8, 16, 0, { open: true, stars: true }],
    ['tall spring, 10 in', 10, 10, 26, 0, { open: true }],
    ['large, 16 in', 16, 16, 32, 0, { open: true, stars: true }],
    ['sprung head only, 8 in', 8, 8, 14, 0, { open: false }],
    ['giant display, 36 in', 36, 36, 84, 0, { open: true, stars: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, bw = W * 0.34, bh = H * (v.open ? 0.4 : 0.45), t = bw * 0.1;
    a.box(cx - bw, yc - bw, Z0, cx + bw, yc + bw, Z0 + bh); a.rect(cx - bw, yc - bw, cx + bw, yc + bw);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.box(cx + sx * bw - (sx > 0 ? 0 : -1) * 0 - (sx > 0 ? t : 0) , yc + sy * bw - (sy > 0 ? t : 0), Z0, cx + sx * bw + (sx > 0 ? 0 : t), yc + sy * bw + (sy > 0 ? 0 : t), Z0 + bh + 2);
    a.box(cx - bw - 2, yc - bw - 2, Z0 + bh * 0.9, cx + bw + 2, yc + bw + 2, Z0 + bh);
    a.xcyl(cx + bw, cx + bw * 1.38, yc, Z0 + bh * 0.55, bw * 0.06, 8); a.tube([[cx + bw * 1.38, yc, Z0 + bh * 0.55], [cx + bw * 1.38, yc - bw * 0.35, Z0 + bh * 0.55]], [bw * 0.05, bw * 0.05], 8); a.xcyl(cx + bw * 1.3, cx + bw * 1.5, yc - bw * 0.38, Z0 + bh * 0.55, bw * 0.09, 10);
    if (v.stars) for (const s of [-1, 1]) { const pts = starPts(0, 0, bw * 0.28, bw * 0.12, 5, m.PI / 2); prismSY(a, pts.map(([x, z]) => [cx + s * 0 + x * 1 + (s > 0 ? 0 : 0), Z0 + bh * 0.5 + z]), yc - bw, yc - bw - 3); break; }
    const hx = cx, spr0 = Z0 + bh, hr = bw * 0.42;
    if (v.open) {
      const L = bw * 2, ph = 85 * m.PI / 180, dy = -m.cos(ph), dz = m.sin(ph), hy = yc + bw, hz = Z0 + bh, ny = -dz * 0.5, nz = dy * 0.5;
      prismX(a, [[hy, hz], [hy + L * dy, hz + L * dz], [hy + L * dy + 5 * ny * 1, hz + L * dz + 5 * nz * 1], [hy + 5 * ny, hz + 5 * nz]], cx - bw, cx + bw);
      a.line(cx - bw, yc + bw, cx + bw, yc + bw, 'EQUIP-DETAIL');
    } else { a.box(cx - bw * 1.02, yc - bw * 1.02, Z0 + bh, cx + bw * 1.02, yc + bw * 1.02, Z0 + bh + t * 0.8); }
    const sh = (Z0 + H - hr * 2.6) - spr0 - (v.open ? 0 : t); const coil = []; const turns = 6; for (let i = 0; i <= turns * 8; i++) { const f = i / (turns * 8), tt = f * turns * TAU; coil.push([hx + hr * 0.6 * m.cos(tt), yc + hr * 0.6 * m.sin(tt), spr0 + (v.open ? 0 : t) + f * sh]); }
    a.tube(coil, coil.map(() => hr * 0.07), 5);
    const hz = Z0 + H - hr * 1.6; a.ell(hx, yc, hz, hr * 1.3, hr * 1.25, hr * 1.25, 16, 10);
    for (let i = 0; i < 12; i++) { const tt = (i * TAU) / 12; ball(a, hx + hr * 1.3 * m.cos(tt), yc + hr * 1.3 * m.sin(tt), hz - hr * 1.2, hr * 0.4, 6, 4); }
    for (const s of [-1, 1]) { ball(a, hx + s * hr * 0.45, yc - hr * 1.15, hz + hr * 0.2, hr * 0.17, 6, 4); ball(a, hx + s * hr * 1.0, yc - hr * 0.7, hz - hr * 0.2, hr * 0.28, 8, 5); }
    ball(a, hx, yc - hr * 1.28, hz - hr * 0.1, hr * 0.2, 8, 5);
    a.cone(hx, yc, hz + hr * 0.95, Z0 + H - hr * 0.1, hr * 0.7, hr * 0.06, 14); ball(a, hx, yc, Z0 + H - hr * 0.1, hr * 0.14, 8, 5);
    a.circ(hx, yc, hr * 1.3, 'EQUIP-DETAIL'); a.circ(hx, yc, hr * 0.6, 'EQUIP-DETAIL');
    a.log('Added the box, lid, crank, spring, clown head with ruff and hat (plan and 3D).');
  } }),

fam({ cat: 'fun/novelty', title: 'Generic prize wheel on stand',
  desc: (v) => `Upright spinning prize wheel with ${v.n} numbered sector ribs, a ring of rim pegs, a hub with a spinner handle, a pointer flapper at the top and ${v.table ? 'a tabletop A-frame stand' : 'a floor stand with two splayed legs and a cross bar'}.`,
  vs: [
    ['eight sectors tabletop, 18 in', 18, 8, 22, 0, { n: 8, table: true }],
    ['twelve sectors tabletop, 24 in', 24, 9, 29, 0, { n: 12, table: true }],
    ['twelve sectors floor, 36 in', 36, 18, 60, 0, { n: 12 }],
    ['sixteen sectors floor, 48 in', 48, 20, 76, 0, { n: 16 }],
    ['twenty sectors floor, 60 in', 60, 24, 90, 0, { n: 20 }],
    ['six sectors kids table, 14 in', 14, 7, 17, 0, { n: 6, table: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, wr = W * 0.5 * 0.97, wz = Z0 + H - wr - H * 0.03, wy0 = yc - D * 0.14, wy1 = yc + D * 0.1;
    a.ycyl(wy0, wy1, cx, wz, wr, 32); a.ycyl(wy0 - 3, wy0, cx, wz, wr * 0.96, 32); a.circ(cx, yc, wr, 'EQUIP');
    for (let i = 0; i < v.n; i++) { const t = (i * TAU) / v.n; const c = m.cos(t), s = m.sin(t); a.box(cx + c * wr * 0.52 - 1.5 - m.abs(s) * 0, wy0 - 5, wz + s * wr * 0.52 - 1.5, cx + c * wr * 0.52 + 1.5, wy0 - 3, wz + s * wr * 0.52 + 1.5); a.tube([[cx + c * wr * 0.12, wy0 - 3, wz + s * wr * 0.12], [cx + c * wr * 0.9, wy0 - 3, wz + s * wr * 0.9]], [1.5, 1.5], 4); ball(a, cx + c * wr * 0.99, wy0 - 3, wz + s * wr * 0.99, wr * 0.02 + 1, 6, 4); a.line(cx, yc, cx + c * wr, yc, 'EQUIP-HIDDEN'); }
    a.ycyl(wy0 - 12, wy1 + 12, cx, wz, wr * 0.07, 12); a.tube([[cx, wy0 - 12, wz], [cx + wr * 0.35, wy0 - 12, wz + wr * 0.1]], [wr * 0.025, wr * 0.025], 8); ball(a, cx + wr * 0.35, wy0 - 12, wz + wr * 0.1, wr * 0.05, 8, 5);
    prismY(a, [[cx - wr * 0.06, wz + wr * 1.02], [cx + wr * 0.06, wz + wr * 1.02], [cx, wz + wr * 0.82]], wy0 - 8, wy0 - 3);
    const ay = yc + D * 0.02;
    if (v.table) { for (const s of [-1, 1]) { a.tube([[cx + s * wr * 0.14, ay, wz], [cx + s * wr * 0.6, ay, Z0 + 1]], [wr * 0.06, wr * 0.07], 8); a.cyl(cx + s * wr * 0.6, ay, Z0, Z0 + 3, wr * 0.1, 8); } a.box(cx - wr * 0.6, ay - 3, Z0 + wr * 0.18, cx + wr * 0.6, ay + 3, Z0 + wr * 0.18 + 5); }
    else { for (const s of [-1, 1]) { a.tube([[cx + s * wr * 0.1, ay, wz], [cx + s * wr * 0.5, ay, Z0 + 3]], [wr * 0.045, wr * 0.055], 8); a.box(cx + s * wr * 0.5 - wr * 0.12, yc - D * 0.45, Z0, cx + s * wr * 0.5 + wr * 0.12, yc + D * 0.45, Z0 + 3); } a.box(cx - wr * 0.5, ay - 2.5, Z0 + H * 0.2, cx + wr * 0.5, ay + 2.5, Z0 + H * 0.2 + 4); }
    a.rect(a.X0 + W * 0.08, yc - D * 0.45, a.X1 - W * 0.08, yc + D * 0.45, 'EQUIP-DETAIL'); a.rect(cx - wr, wy0, cx + wr, wy1, 'EQUIP');
    a.log('Added the wheel disc, sector ribs, rim pegs, hub with spinner, pointer and the stand (plan and 3D).');
  } }),

// ============================================================================================ fun/puzzles
fam({ cat: 'fun/puzzles', title: 'Generic jigsaw puzzle on upright display board',
  desc: (v) => `Jigsaw puzzle assembled on an upright display board with a raised rim and two feet: a grid of ${v.c} by ${v.r} interlocking pieces with round tabs${v.gaps ? `, ${v.gaps} pieces still missing and loose pieces resting on a front ledge` : ''}.`,
  vs: [
    ['4 by 3 pieces, 12 in', 12, 4, 11, 0, { c: 4, r: 3 }],
    ['6 by 4 pieces, 18 in', 18, 5, 15, 0, { c: 6, r: 4, gaps: 2 }],
    ['8 by 6 pieces, 24 in', 24, 5, 21, 0, { c: 8, r: 6 }],
    ['8 by 6 pieces unfinished, 24 in', 24, 5, 21, 0, { c: 8, r: 6, gaps: 7 }],
    ['5 by 5 pieces square, 15 in', 15, 5, 17, 0, { c: 5, r: 5 }],
    ['3 by 2 pieces kids, 9 in', 9, 4, 8, 0, { c: 3, r: 2 }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, bt = D * 0.22, by0 = YB - bt, fh = H * 0.07, rim = m.min(W, H) * 0.05, pz = bt * 0.5, ledge = v.gaps ? D * 0.42 : 0, gz0 = Z0 + fh + (v.gaps ? H * 0.07 : 0);
    a.box(a.X0, by0, Z0 + fh, a.X1, YB, Z0 + H); for (const s of [-1, 1]) a.box(cx + s * W * 0.36 - W * 0.07, YF, Z0, cx + s * W * 0.36 + W * 0.07, YB, Z0 + fh);
    a.box(a.X0, by0 - 2, Z0 + H - rim, a.X1, by0, Z0 + H); a.box(a.X0, by0 - 2, gz0 - rim * 0.5, a.X1, by0, gz0 + rim * 0.5 - 0); a.box(a.X0, by0 - 2, gz0, a.X0 + rim, by0, Z0 + H); a.box(a.X1 - rim, by0 - 2, gz0, a.X1, by0, Z0 + H);
    if (v.gaps) { a.box(a.X0, YF, Z0 + fh, a.X1, by0, Z0 + fh + H * 0.07); }
    a.rect(a.X0, YF, a.X1, YB); a.rect(a.X0, by0, a.X1, YB, 'EQUIP-DETAIL');
    const gx = W - 2 * rim, gh = Z0 + H - rim - (gz0 + rim * 0.5), px = gx / v.c, py = gh / v.r, gap = 0.5, mk = [[1, 1], [v.c - 2, v.r - 2], [2, 0], [0, v.r - 1], [v.c - 1, 0], [3, v.r - 1], [v.c - 3, 1]], miss = new Set(); for (let i = 0; i < (v.gaps || 0); i++) miss.add(mk[i][0] + ',' + mk[i][1]);
    for (let i = 0; i < v.c; i++) for (let j = 0; j < v.r; j++) {
      if (miss.has(i + ',' + j)) continue; const x0 = a.X0 + rim + i * px, z0 = gz0 + rim * 0.5 + j * py, kr = m.min(px, py) * 0.14;
      a.box(x0 + gap, by0 - pz, z0 + gap, x0 + px - gap, by0, z0 + py - gap);
      if (i < v.c - 1 && (i + j) % 2 === 0) a.ycyl(by0 - pz, by0, x0 + px, z0 + py / 2, kr, 8);
      if (j < v.r - 1 && (i + j) % 2 === 1) a.ycyl(by0 - pz, by0, x0 + px / 2, z0 + py, kr, 8);
    }
    if (v.gaps) for (let k = 0; k < 3; k++) a.box(a.X0 + W * (0.2 + k * 0.2), YF + (D - bt) * 0.25, Z0 + fh + H * 0.07, a.X0 + W * (0.2 + k * 0.2) + px * 0.8, YF + (D - bt) * 0.25 + py * 0.8 * 0 + px * 0.8, Z0 + fh + H * 0.07 + 2.5);
    a.log('Added the upright board with rim and feet, the grid of puzzle pieces with tabs, and any missing pieces and the front ledge (plan and 3D).');
  } }),

fam({ cat: 'fun/puzzles', title: 'Generic noughts and crosses upright board',
  desc: (v) => `Upright game board on two feet with a framed three-by-three grid of ridges, ${v.state === 'empty' ? 'nine empty cells' : v.state === 'win' ? 'a won game with a diagonal line of three crosses' : 'a game part played with crosses and rings'}${v.tray ? ', and a front tray holding spare pieces' : ''}.`,
  vs: [
    ['empty, 9 in', 9, 3, 10, 0, { state: 'empty' }],
    ['part played, 12 in', 12, 3.5, 13, 0, { state: 'mid' }],
    ['won line of crosses, 14 in', 14, 4, 15, 0, { state: 'win' }],
    ['with spare tray, 16 in', 16, 6, 17, 0, { state: 'mid', tray: true }],
    ['large lawn size, 48 in', 48, 12, 51, 0, { state: 'mid' }],
    ['deep pieces, 14 in', 14, 5, 15, 0, { state: 'win', deep: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, bt = D * (v.tray ? 0.3 : 0.4), by0 = YB - bt, fh = H * 0.08, fr = W * 0.06, gz0 = Z0 + fh + fr, gs = W - 2 * fr, cell = gs / 3, pd = bt * (v.deep ? 1.4 : 0.8);
    a.box(a.X0, by0, Z0 + fh, a.X1, YB, Z0 + H); a.rect(a.X0, YF, a.X1, YB); a.rect(a.X0, by0, a.X1, YB, 'EQUIP-DETAIL');
    for (const s of [-1, 1]) a.box(cx + s * W * 0.35 - W * 0.09, YF, Z0, cx + s * W * 0.35 + W * 0.09, YB, Z0 + fh);
    const rw = W * 0.012 + 0.4; a.box(a.X0, by0 - 2, Z0 + fh, a.X1, by0, Z0 + fh + fr); a.box(a.X0, by0 - 2, Z0 + H - fr, a.X1, by0, Z0 + H); a.box(a.X0, by0 - 2, Z0 + fh, a.X0 + fr, by0, Z0 + H); a.box(a.X1 - fr, by0 - 2, Z0 + fh, a.X1, by0, Z0 + H);
    for (let i = 1; i <= 2; i++) { a.box(a.X0 + fr + i * cell - rw, by0 - 2, gz0, a.X0 + fr + i * cell + rw, by0, gz0 + gs); a.box(a.X0 + fr, by0 - 2, gz0 + i * cell - rw, a.X1 - fr, by0, gz0 + i * cell + rw); }
    const g = v.state === 'empty' ? [] : v.state === 'win' ? ['X', 'O', '', 'O', 'X', '', '', 'O', 'X'] : ['X', '', 'O', '', 'X', '', 'O', '', ''];
    const X = (px, pz, r, y0, y1) => { prismY(a, [[px - r, pz - r * 0.14], [px - r * 0.14, pz - r], [px + r, pz + r * 0.14], [px + r * 0.14, pz + r]], y0, y1); prismY(a, [[px - r, pz + r * 0.14], [px - r * 0.14, pz + r], [px + r, pz - r * 0.14], [px + r * 0.14, pz - r]], y0, y1); };
    const O = (px, pz, r, y0, y1) => { for (let k = 0; k < 16; k++) { const t0 = (k * TAU) / 16, t1 = ((k + 1) * TAU) / 16, ri = r * 0.68; prismY(a, [[px + r * m.cos(t0), pz + r * m.sin(t0)], [px + r * m.cos(t1), pz + r * m.sin(t1)], [px + ri * m.cos(t1), pz + ri * m.sin(t1)], [px + ri * m.cos(t0), pz + ri * m.sin(t0)]], y0, y1); } };
    for (let k = 0; k < g.length; k++) { if (!g[k]) continue; const i = k % 3, j = 2 - m.floor(k / 3), px = a.X0 + fr + (i + 0.5) * cell, pz = gz0 + (j + 0.5) * cell, r = cell * 0.34; if (g[k] === 'X') X(px, pz, r, by0 - pd, by0); else O(px, pz, r, by0 - pd, by0); }
    if (v.tray) { a.box(a.X0 + fr, YF, Z0 + fh, a.X1 - fr, by0, Z0 + fh + H * 0.05); a.rect(a.X0 + fr, YF, a.X1 - fr, by0, 'EQUIP-DETAIL'); const tz = Z0 + fh + H * 0.05; for (let k = 0; k < 2; k++) { a.box(a.X0 + W * (0.25 + k * 0.2), YF + 2, tz, a.X0 + W * (0.25 + k * 0.2) + cell * 0.5, YF + 2 + cell * 0.5, tz + 4); } a.cyl(a.X0 + W * 0.72, YF + D * 0.25, tz, tz + 4, cell * 0.22, 10); }
    a.log('Added the upright board with feet, frame, grid ridges and the crosses and rings (plan and 3D).');
  } }),

fam({ cat: 'fun/puzzles', title: 'Generic upright four-in-a-row game frame',
  desc: (v) => `Upright drop-disc game frame with ${v.c} columns and ${v.r} rows of round windows, two side panels, a slotted top, two feet and ${v.filled} discs dropped in${v.pull ? ', with a pull-out base slide' : ''}.`,
  vs: [
    ['7 by 6, 12 in', 12, 3, 11, 0, { c: 7, r: 6, filled: 18 }],
    ['7 by 6, 18 in', 18, 4, 16, 0, { c: 7, r: 6, filled: 24, pull: true }],
    ['5 by 4 travel, 8 in', 8, 3, 7, 0, { c: 5, r: 4, filled: 8 }],
    ['6 by 5 mid, 14 in', 14, 3, 12, 0, { c: 6, r: 5, filled: 14 }],
    ['7 by 6 full, 24 in', 24, 5, 21, 0, { c: 7, r: 6, filled: 42 }],
    ['7 by 6 giant, 60 in', 60, 9, 52, 0, { c: 7, r: 6, filled: 20, pull: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, fw = W * 0.045, ft = D * 0.35, ftz = H * 0.07, gx = W - 2 * fw, gz0 = Z0 + ftz + H * 0.03, gh = H - ftz - H * 0.06, cw = gx / v.c, rh = gh / v.r, wr = m.min(cw, rh) * 0.38, fd = D * 0.9;
    for (const s of [-1, 1]) { a.box(cx + s * (W / 2 - fw / 2) - fw / 2, yc - fd / 2, Z0 + ftz, cx + s * (W / 2 - fw / 2) + fw / 2, yc + fd / 2, Z0 + H); a.box(cx + s * (W * 0.36) - W * 0.1, yc - D * 0.5, Z0, cx + s * (W * 0.36) + W * 0.1, yc + D * 0.5, Z0 + ftz); }
    a.box(cx - W / 2 + fw, yc - fd / 2, Z0 + H - H * 0.03, cx + W / 2 - fw, yc + fd / 2, Z0 + H); a.box(cx - W / 2 + fw, yc - fd / 2, Z0 + ftz, cx + W / 2 - fw, yc + fd / 2, gz0);
    const fy0 = yc - fd * 0.3, fy1 = yc + fd * 0.3;
    for (let i = 0; i <= v.c; i++) a.box(cx - gx / 2 + i * cw - 1.2, yc - fd / 2, gz0, cx - gx / 2 + i * cw + 1.2, yc - fd / 2 + 2, gz0 + gh); for (let j = 0; j <= v.r; j++) a.box(cx - gx / 2, yc - fd / 2, gz0 + j * rh - 1.2, cx + gx / 2, yc - fd / 2 + 2, gz0 + j * rh + 1.2);
    let n = 0, order = []; for (let i = 0; i < v.c; i++) for (let j = 0; j < v.r; j++) order.push([i, j]); order.sort((p, q) => p[1] - q[1] || ((p[0] * 3) % v.c) - ((q[0] * 3) % v.c));
    const heights = Array(v.c).fill(0); for (const [i] of order) { if (n >= v.filled) break; if (heights[i] >= v.r) continue; const j = heights[i]++; a.ycyl(yc - fd * 0.2, yc + fd * 0.2, cx - gx / 2 + (i + 0.5) * cw, gz0 + (j + 0.5) * rh, wr, 12); n++; }
    for (let i = 0; i < v.c; i++) a.box(cx - gx / 2 + (i + 0.5) * cw - wr * 0.7, yc - fd / 2, Z0 + H - H * 0.03, cx - gx / 2 + (i + 0.5) * cw + wr * 0.7, yc + fd / 2, Z0 + H - H * 0.03 + 0.1);
    if (v.pull) a.box(cx - gx / 2, yc - fd * 0.55 > YF ? yc - fd * 0.55 : YF, Z0 + ftz * 0.4, cx + gx / 2, yc + fd * 0.4, Z0 + ftz);
    a.rect(cx - W / 2, yc - fd / 2, cx + W / 2, yc + fd / 2); for (let i = 0; i < v.c; i++) a.circ(cx - gx / 2 + (i + 0.5) * cw, yc, wr * 0.8, 'EQUIP-DETAIL');
    a.log('Added the side panels, feet, grid of windows, top slots and the dropped discs (plan and 3D).');
  } }),

fam({ cat: 'fun/puzzles', title: 'Generic nesting cube box set',
  desc: (v) => `Set of ${v.n} open-top wooden cubes in descending sizes, ${v.stacked ? 'stacked as a tower with each box inverted on the one below' : 'standing side by side in a row'}, each with a plain rim and base${v.num ? ' and a small raised dot pattern on the front' : ''}.`,
  vs: [
    ['three boxes row, 6 in', 12, 4, 4, 0, { n: 3 }],
    ['five boxes row, 8 in', 22, 8, 8, 0, { n: 5 }],
    ['five boxes stacked, 12 in', 10, 10, 15, 0, { n: 5, stacked: true }],
    ['seven boxes stacked, 14 in', 12, 12, 24, 0, { n: 7, stacked: true, num: true }],
    ['four boxes kids row, 8 in', 22, 8, 8, 0, { n: 4, num: true }],
    ['ten boxes giant stacked, 30 in', 24, 24, 44, 0, { n: 10, stacked: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, n = v.n, sc = (i) => 1 - i * 0.7 / m.max(1, n);
    const box = (px, z0, s, up) => { const w = s * 0.5, t = s * 0.07; a.box(px - w, yc - w, z0, px + w, yc + w, z0 + t); a.box(px - w, yc - w, z0, px + w, yc - w + t, z0 + s); a.box(px - w, yc + w - t, z0, px + w, yc + w, z0 + s); a.box(px - w, yc - w, z0, px - w + t, yc + w, z0 + s); a.box(px + w - t, yc - w, z0, px + w, yc + w, z0 + s); a.box(px - w - 0.8, yc - w - 0.8, z0 + s * 0.78, px + w + 0.8, yc + w + 0.8, z0 + s * 0.88); if (up) a.rect(px - w, yc - w, px + w, yc + w); };
    if (v.stacked) { const base = m.min(W, D) * 0.98, tot = Array.from({ length: n }, (_, i) => sc(i)).reduce((s, x) => s + x, 0), k = H / (tot * 1.0); let z = Z0; for (let i = 0; i < n; i++) { const s = m.min(base * sc(i), k * sc(i)); box(cx, z, s, i === 0); z += s; if (i > 0) a.rect(cx - s / 2, yc - s / 2, cx + s / 2, yc + s / 2, 'EQUIP-DETAIL'); } }
    else { const raw = Array.from({ length: n }, (_, i) => H * sc(i)), k0 = m.min(1, (W * 0.98) / raw.reduce((s, x) => s + x, 0), D * 0.98 / H), sizes = raw.map((x) => x * k0), tot = sizes.reduce((s, x) => s + x, 0), gap = m.max(0, W - tot) / m.max(1, n - 1); let x = a.X0; for (let i = 0; i < n; i++) { const s = m.min(sizes[i], D * 0.98); box(x + sizes[i] / 2, Z0, s, true); if (v.num) for (let d = 0; d < i + 1 && d < 5; d++) ball(a, x + sizes[i] / 2 + (d - (m.min(n, 5) - 1) / 2 * 0) * 0 + (d - m.min(i, 4) / 2) * s * 0.12, yc - s / 2 - 1, Z0 + s * 0.5, s * 0.03 + 0.5, 6, 4); x += sizes[i] + gap; } }
    a.log('Added each open-top cube with its base, rim and walls, in a row or stacked (plan and 3D).');
  } }),

// ============================================================================================ fun/fantasy
fam({ cat: 'fun/fantasy', title: 'Generic elf tree house in a great tree',
  desc: (v) => `Great tree with a flared root base, a thick trunk and a layered leafy canopy, carrying ${v.houses > 1 ? `${v.houses} round-roofed cottages joined by a plank bridge` : 'a round-roofed cottage with a door and two windows'} on a railed platform, with a spiral stair and rope ladder${v.lanterns ? ' and hanging lanterns' : ''}.`,
  vs: [
    ['single cottage, 120 in', 96, 96, 120, 0, { houses: 1 }],
    ['single cottage lanterns, 160 in', 120, 120, 160, 0, { houses: 1, lanterns: true }],
    ['twin cottages, 180 in', 180, 110, 180, 0, { houses: 2, lanterns: true }],
    ['small play tree, 84 in', 70, 70, 84, 0, { houses: 1 }],
    ['grand tree, 240 in', 200, 200, 240, 0, { houses: 1, lanterns: true }],
    ['desk model, 18 in', 14, 14, 18, 0, { houses: 1 }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, R = m.min(W, D) / 2, tr = R * (v.houses > 1 ? 0.14 : 0.16), pz = Z0 + H * 0.38;
    a.tube([[cx, yc, Z0], [cx, yc, Z0 + H * 0.08], [cx, yc, pz], [cx, yc, Z0 + H * 0.7]], [tr * 2.2, tr * 1.3, tr, tr * 0.8], 14);
    for (let i = 0; i < 6; i++) { const t = (i * TAU) / 6; a.tube([[cx + tr * 0.9 * m.cos(t), yc + tr * 0.9 * m.sin(t), Z0 + H * 0.12], [cx + tr * 2.4 * m.cos(t), yc + tr * 2.4 * m.sin(t), Z0 + 1]], [tr * 0.5, tr * 0.4], 6); }
    a.circ(cx, yc, tr, 'EQUIP'); a.circ(cx, yc, tr * 2.4, 'EQUIP-DETAIL');
    for (const [dx, dy, dz, rr] of [[0, 0, 0.82, 0.5], [0.3, 0.1, 0.72, 0.36], [-0.32, -0.1, 0.74, 0.34], [0.05, 0.28, 0.9, 0.3]]) a.ell(cx + dx * R * 0.9, yc + dy * R * 0.9, Z0 + H * dz, R * rr * 1.2, R * rr * 1.2, H * rr * 0.24, 14, 8);
    const hx = v.houses > 1 ? [cx - R * 0.5, cx + R * 0.5] : [cx], hr = R * (v.houses > 1 ? 0.22 : 0.3), hh = H * 0.14;
    a.cyl(cx, yc, pz - H * 0.015, pz, R * (v.houses > 1 ? 0.95 : 0.55), 20); a.circ(cx, yc, R * (v.houses > 1 ? 0.95 : 0.55), 'EQUIP-DETAIL');
    hx.forEach((x, k) => { const y = yc + (k ? R * 0.1 : -R * 0.1); a.cyl(x, y, pz, pz + hh, hr, 14); a.cone(x, y, pz + hh, pz + hh + H * 0.1, hr * 1.25, 0.05, 14); a.box(x - hr * 0.22, y - hr - 2, pz, x + hr * 0.22, y - hr + 1, pz + hh * 0.7); for (const s of [-1, 1]) a.box(x + s * hr * 0.55 - hr * 0.15, y - hr * 0.84, pz + hh * 0.5, x + s * hr * 0.55 + hr * 0.15, y - hr * 0.8, pz + hh * 0.85); a.circ(x, y, hr, 'EQUIP-DETAIL'); });
    if (v.houses > 1) a.box(hx[0] + R * 0.22, yc - R * 0.07, pz + 1, hx[1] - R * 0.22, yc + R * 0.07, pz + 3);
    const prr = R * (v.houses > 1 ? 0.95 : 0.55);
    for (let i = 0; i < 16; i++) { const t = (i * TAU) / 16; a.cyl(cx + prr * m.cos(t), yc + prr * m.sin(t), pz, pz + H * 0.035, 1.8, 5); } a.tube(Array.from({ length: 17 }, (_, i) => [cx + prr * m.cos((i * TAU) / 16), yc + prr * m.sin((i * TAU) / 16), pz + H * 0.035]), Array(17).fill(2), 5);
    const sp = []; for (let i = 0; i <= 28; i++) { const f = i / 28, t = f * TAU * 1.5 + 2; sp.push([cx + tr * 1.5 * m.cos(t), yc + tr * 1.5 * m.sin(t), Z0 + f * (pz - Z0)]); } a.tube(sp, sp.map(() => 3), 5);
    for (let i = 0; i < 8; i++) { const t = i * 0.85 + 2.0; a.box(cx + (tr * 1.5 + 6) * m.cos(t) - 5, yc + (tr * 1.5 + 6) * m.sin(t) - 5, Z0 + i * (pz - Z0) / 8, cx + (tr * 1.5 + 6) * m.cos(t) + 5, yc + (tr * 1.5 + 6) * m.sin(t) + 5, Z0 + i * (pz - Z0) / 8 + 2); }
    if (v.lanterns) for (let i = 0; i < 4; i++) { const t = (i * TAU) / 4 + 0.5; a.tube([[cx + prr * m.cos(t), yc + prr * m.sin(t), pz + H * 0.035], [cx + prr * m.cos(t), yc + prr * m.sin(t), pz - H * 0.06]], [0.6, 0.6], 4); ball(a, cx + prr * m.cos(t), yc + prr * m.sin(t), pz - H * 0.075, H * 0.012 + 1, 6, 4); }
    a.log('Added the root flare, trunk, canopy, platform with railing, cottages, bridge, stair and lanterns (plan and 3D).');
  } }),

fam({ cat: 'fun/fantasy', title: 'Generic stone arch bridge with parapets',
  desc: (v) => `Fantasy stone bridge of ${v.spans} round arch${v.spans > 1 ? 'es' : ''} on ${v.spans > 1 ? 'piers' : 'abutments'}, with a paved deck, two parapet walls with coping${v.towers ? ' and a round gate tower with a conical roof at each end' : ''}${v.lamps ? ' and lamp posts along the parapets' : ''}.`,
  vs: [
    ['single arch, 120 in', 120, 40, 60, 0, { spans: 1 }],
    ['two arches, 200 in', 200, 44, 70, 0, { spans: 2, lamps: true }],
    ['three arches, 300 in', 300, 48, 76, 0, { spans: 3, lamps: true }],
    ['single arch with towers, 160 in', 160, 56, 100, 0, { spans: 1, towers: true }],
    ['three arches with towers, 360 in', 360, 60, 120, 0, { spans: 3, towers: true, lamps: true }],
    ['garden footbridge, 72 in', 72, 28, 34, 0, { spans: 1, lamps: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, tw = v.towers ? D * 0.9 : 0, endX = v.towers ? W * 0.1 : 0, bx0 = a.X0 + endX, bx1 = a.X1 - endX, BL = bx1 - bx0, L = BL / v.spans, pier = L * 0.1, Rin = L / 2 - pier / 2, wt = D * 0.14;
    const deckT = H * (v.towers ? 0.22 : 0.18) * 0.5, dz = Z0 + H * (v.towers ? 0.6 : 0.78) - H * 0.12, ztop = dz, zs = Z0 + (dz - Z0 - deckT - Rin > 0 ? m.max(H * 0.05, dz - Z0 - deckT - Rin) : H * 0.05), wallTop = Z0 + H * (v.towers ? 0.7 : 0.9) - H * 0.02, arcR = m.min(Rin, dz - zs - deckT - 1);
    a.box(bx0, yc - D / 2 + wt, dz - deckT, bx1, yc + D / 2 - wt, dz);
    for (const sd of [-1, 1]) {
      const y0 = sd < 0 ? yc - D / 2 : yc + D / 2 - wt, y1 = y0 + wt;
      for (let sp = 0; sp < v.spans; sp++) { const xc = bx0 + L * (sp + 0.5), N = 36; for (let k = 0; k < N; k++) { const xa = xc - Rin + (2 * Rin * k) / N, xb = xc - Rin + (2 * Rin * (k + 1)) / N, xm = (xa + xb) / 2, zz = zs + m.sqrt(m.max(0, arcR * arcR - (xm - xc) * (xm - xc))) * (Rin > 0 ? 1 : 1); a.box(xa, y0, m.min(zz, dz - deckT - 1), xb, y1, dz - 0.0 + 0); } }
      for (let sp = 0; sp <= v.spans; sp++) { const xp = bx0 + L * sp; a.box(m.max(bx0, xp - pier / 2), y0 - (sp % 1) * 0, Z0, m.min(bx1, xp + pier / 2), y1, dz); }
      a.box(bx0, y0, dz, bx1, y1, wallTop); a.box(bx0 - 1.5, y0 - 1.5, wallTop, bx1 + 1.5, y1 + 1.5, wallTop + H * 0.03);
    }
    for (let sp = 0; sp <= v.spans; sp++) { const xp = bx0 + L * sp; a.box(m.max(bx0, xp - pier / 2), yc - D / 2 + wt, Z0, m.min(bx1, xp + pier / 2), yc + D / 2 - wt, dz - deckT); }
    for (let sp = 0; sp < v.spans; sp++) { const xc = bx0 + L * (sp + 0.5); a.rect(xc - Rin, yc - D / 2, xc + Rin, yc + D / 2, 'EQUIP-HIDDEN'); }
    a.rect(bx0, yc - D / 2, bx1, yc + D / 2); a.line(bx0, yc - D / 2 + wt, bx1, yc - D / 2 + wt, 'EQUIP-DETAIL'); a.line(bx0, yc + D / 2 - wt, bx1, yc + D / 2 - wt, 'EQUIP-DETAIL');
    if (v.towers) for (const sx of [0, 1]) { const tx = sx ? a.X1 - endX / 2 - 2 : a.X0 + endX / 2 + 2, tr = m.min(endX / 2, tw / 2); a.cyl(tx, yc, Z0, Z0 + H * 0.78, tr, 18); a.cone(tx, yc, Z0 + H * 0.78, Z0 + H, tr * 1.25, 0.05, 18); a.box(tx - tr * 0.2, yc - tr - 1, dz, tx + tr * 0.2, yc - tr + 1, dz + H * 0.15); a.circ(tx, yc, tr, 'EQUIP'); for (let i = 0; i < 12; i++) { const t = (i * TAU) / 12; a.box(tx + tr * 1.0 * m.cos(t) - 1.2, yc + tr * m.sin(t) - 1.2, Z0 + H * 0.74, tx + tr * 1.0 * m.cos(t) + 1.2, yc + tr * m.sin(t) + 1.2, Z0 + H * 0.78); } }
    if (v.lamps) for (let k = 0; k <= v.spans * 2; k++) for (const sd of [-1, 1]) { const lx = bx0 + (BL * k) / (v.spans * 2) * 0.98 + BL * 0.01, ly = yc + sd * (D / 2 - wt / 2); a.cyl(lx, ly, wallTop + H * 0.03, wallTop + H * 0.12, 1.6, 6); ball(a, lx, ly, wallTop + H * 0.14, H * 0.025, 8, 5); }
    a.log('Added the arch ring walls, piers, deck, parapets with coping, towers and lamp posts (plan and 3D).');
  } }),

fam({ cat: 'fun/fantasy', title: 'Generic fantasy market stall with awning',
  desc: (v) => `Market stall with a counter, four corner posts, a striped sloping awning of ${v.stripes} stripes with a scalloped valance, a back shelf${v.sign ? ', a hanging shop sign' : ''}, crates, a barrel and sacks on the counter${v.lantern ? ' and two hanging lanterns' : ''}.`,
  vs: [
    ['small, 72 in', 72, 48, 96, 0, { stripes: 6 }],
    ['with sign, 96 in', 96, 56, 108, 0, { stripes: 8, sign: true }],
    ['lanterns, 120 in', 120, 60, 112, 0, { stripes: 10, sign: true, lantern: true }],
    ['narrow, 48 in', 48, 40, 90, 0, { stripes: 4, lantern: true }],
    ['wide market bay, 168 in', 168, 66, 116, 0, { stripes: 14, sign: true, lantern: true }],
    ['toy size, 24 in', 24, 16, 30, 0, { stripes: 4, sign: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, ch = H * 0.36, pr = W * 0.012 + 1.5, zA = Z0 + H * 0.78;
    a.box(a.X0 + 1, YF + D * 0.18, Z0, a.X1 - 1, YF + D * 0.7, Z0 + ch); a.box(a.X0, YF + D * 0.15, Z0 + ch, a.X1, YF + D * 0.72, Z0 + ch + 2.5); a.rect(a.X0, YF + D * 0.15, a.X1, YF + D * 0.72);
    for (let i = 1; i < 4; i++) a.line(a.X0 + (W * i) / 4, YF + D * 0.18, a.X0 + (W * i) / 4, YF + D * 0.7, 'EQUIP-DETAIL');
    for (const [x, y] of [[a.X0 + pr, YF + pr], [a.X1 - pr, YF + pr], [a.X0 + pr, YB - pr], [a.X1 - pr, YB - pr]]) { a.cyl(x, y, Z0, y < yc ? zA - H * 0.1 : Z0 + H * 0.88, pr, 8); a.circ(x, y, pr, 'EQUIP-DETAIL'); }
    a.box(a.X0, YB - 3, Z0 + H * 0.3, a.X1, YB - 1, Z0 + H * 0.34); a.box(a.X0, YB - 3, Z0 + H * 0.52, a.X1, YB - 1, Z0 + H * 0.56); a.box(a.X0, YB - 2, Z0 + H * 0.28, a.X1, YB - 1, Z0 + H * 0.6); for (let i = 0; i < m.max(2, m.floor(W / (14 * IN))); i++) { const jx = a.X0 + W * ((i + 0.5) / m.max(2, m.floor(W / (14 * IN)))); a.cyl(jx, YB - 7, Z0 + H * 0.34, Z0 + H * 0.34 + H * 0.07, 3 + (i % 2), 8); a.cyl(jx, YB - 7, Z0 + H * 0.56, Z0 + H * 0.56 + H * 0.05, 3, 8); }
    const sw = W / v.stripes; for (let i = 0; i < v.stripes; i++) { const x0 = a.X0 + i * sw, x1 = x0 + sw, up = i % 2 ? 0 : 2; prismX(a, [[YB, Z0 + H * 0.88 + up], [YB, Z0 + H * 0.88 + up + 2], [YF, zA + up + 2], [YF, zA + up]], x0, x1);
      const cr = sw * 0.5; a.cone(x0 + cr, YF - 1, zA - cr, zA, cr * 0.9, 0.05, 8); }
    a.rect(a.X0, YF, a.X1, YB, 'EQUIP-DETAIL');
    for (let i = 0; i < m.max(2, m.floor(W / (18 * IN))); i++) { const x = a.X0 + W * ((i + 0.5) / m.max(2, m.floor(W / (18 * IN)))); if (i % 3 === 0) a.box(x - 7, yc - D * 0.2, Z0 + ch + 2.5, x + 7, yc - D * 0.2 + 12, Z0 + ch + 12); else if (i % 3 === 1) a.cyl(x, yc - D * 0.12, Z0 + ch + 2.5, Z0 + ch + 16, 7, 12); else { a.ell(x, yc - D * 0.12, Z0 + ch + 9, 8, 7, 7, 8, 5); } }
    if (v.sign) { const sx = cx; a.box(sx - W * 0.2, YF + 0.5, zA - H * 0.2, sx + W * 0.2, YF + 3, zA - H * 0.08); for (const s of [-1, 1]) a.tube([[sx + s * W * 0.17, YF + 1.5, zA - H * 0.08], [sx + s * W * 0.17, YF + 1.5, zA - 1]], [0.8, 0.8], 4); }
    if (v.lantern) for (const s of [-1, 1]) { const lx = cx + s * W * 0.36; a.tube([[lx, YF + D * 0.3, zA - 4], [lx, YF + D * 0.3, zA - H * 0.1]], [0.5, 0.5], 4); a.cyl(lx, YF + D * 0.3, zA - H * 0.2, zA - H * 0.1, 3.2, 8); a.cone(lx, YF + D * 0.3, zA - H * 0.1, zA - H * 0.08, 3.6, 0.5, 8); }
    a.log('Added the counter, corner posts, striped awning with scalloped valance, shelf and goods (plan and 3D).');
  } }),

fam({ cat: 'fun/fantasy', title: 'Generic toy galleon on display stand',
  desc: (v) => `Toy sailing galleon with a curved hull, a raised stern castle with windows, a bowsprit, ${v.masts} mast${v.masts > 1 ? 's' : ''} with billowed sails and yards${v.flags ? ', pennant flags' : ''}, a crow's nest and a pair of rails along the deck, on two cradle posts and a wooden base plate.`,
  vs: [
    ['one mast, 18 in', 20, 8, 18, 0, { masts: 1 }],
    ['two masts, 24 in', 28, 9, 22, 0, { masts: 2, flags: true }],
    ['three masts, 30 in', 36, 11, 28, 0, { masts: 3, flags: true }],
    ['three masts, 48 in', 56, 16, 44, 0, { masts: 3 }],
    ['two masts, 40 in', 46, 14, 36, 0, { masts: 2 }],
    ['giant lobby model, 96 in', 112, 32, 88, 0, { masts: 3, flags: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, bz = Z0 + H * 0.12, hl = W * 0.9, hx0 = cx - hl / 2, hr = D * 0.4, hz = bz + H * 0.14;
    a.box(a.X0 + W * 0.04, yc - D * 0.45, Z0, a.X1 - W * 0.04, yc + D * 0.45, Z0 + H * 0.025); a.rect(a.X0 + W * 0.04, yc - D * 0.45, a.X1 - W * 0.04, yc + D * 0.45);
    for (const s of [-1, 1]) a.box(cx + s * W * 0.2 - 2, yc - D * 0.08, Z0 + H * 0.025, cx + s * W * 0.2 + 2, yc + D * 0.08, bz + H * 0.02);
    a.ell(cx - hl * 0.04, yc, hz - H * 0.04, hl * 0.46, hr, H * 0.1, 20, 10); a.box(cx - hl * 0.46, yc - hr * 0.96, hz - H * 0.015, cx + hl * 0.34, yc + hr * 0.96, hz); a.ellp(cx - hl * 0.04, yc, hl * 0.46, hr);
    a.box(cx - hl * 0.48, yc - hr * 0.8, hz, cx - hl * 0.28, yc + hr * 0.8, hz + H * 0.1); a.box(cx - hl * 0.5, yc - hr * 0.75, hz + H * 0.1, cx - hl * 0.26, yc + hr * 0.75, hz + H * 0.115);
    for (let i = 0; i < 3; i++) a.box(cx - hl * 0.495, yc - hr * 0.55 + i * hr * 0.4, hz + H * 0.04, cx - hl * 0.48, yc - hr * 0.55 + i * hr * 0.4 + hr * 0.2, hz + H * 0.08);
    a.box(cx + hl * 0.3, yc - hr * 0.5, hz, cx + hl * 0.4, yc + hr * 0.5, hz + H * 0.03);
    a.tube([[cx + hl * 0.4, yc, hz + H * 0.03], [cx + hl * 0.5 + 1, yc, hz + H * 0.09]], [H * 0.012, H * 0.008], 6);
    for (const s of [-1, 1]) a.tube([[cx - hl * 0.26, yc + s * hr * 0.94, hz + H * 0.04], [cx + hl * 0.3, yc + s * hr * 0.9, hz + H * 0.04]], [0.9, 0.9], 4);
    const mp = v.masts === 1 ? [0.0] : v.masts === 2 ? [-0.12, 0.2] : [-0.26, 0.04, 0.26], mh = [H * 0.72, H * 0.8, H * 0.6];
    mp.forEach((f, k) => { const mx = cx + hl * f, top = Z0 + (v.masts === 1 ? H * 0.96 : k === 1 || v.masts === 2 && k === 0 ? H * 0.98 : H * 0.88); a.cyl(mx, yc, hz, top, H * 0.011 + 0.7, 8);
      for (let r = 0; r < (v.masts === 1 ? 2 : 2); r++) { const zy = hz + (top - hz) * (0.28 + r * 0.38), sw = D * 0.46 * (1 - r * 0.25); a.tube([[mx, yc - sw, zy + 2], [mx, yc + sw, zy + 2]], [0.9, 0.9], 4); a.ell(mx + 1.5, yc, zy - (top - hz) * 0.14, 3.2, sw * 0.92, (top - hz) * 0.17, 5, 6); }
      a.cyl(mx, yc, top - H * 0.04, top - H * 0.015, H * 0.025, 8); if (v.flags) prismX(a, [[yc, top], [yc + hl * 0.07, top - H * 0.015], [yc, top - H * 0.03]], mx - 0.4, mx + 0.4); });
    a.log('Added the base plate, cradle posts, hull, stern castle, bowsprit, masts, yards and sails (plan and 3D).');
  } }),

fam({ cat: 'fun/fantasy', title: 'Generic rune-carved obelisk monument',
  desc: (v) => `Tapering four-sided obelisk with a pyramid tip on a stepped plinth of ${v.steps} steps, ${v.bands} raised rune bands with carved glyph blocks on the front face${v.crystal ? ', a faceted crystal seated on the tip' : ''}${v.bowls ? ' and a stone fire bowl on a pedestal at each front corner' : ''}.`,
  vs: [
    ['small, 60 in', 24, 24, 60, 0, { steps: 2, bands: 2 }],
    ['with crystal, 96 in', 36, 36, 96, 0, { steps: 3, bands: 3, crystal: true }],
    ['tall, 144 in', 48, 48, 144, 0, { steps: 3, bands: 4 }],
    ['with fire bowls, 120 in', 80, 56, 120, 0, { steps: 2, bands: 3, bowls: true }],
    ['crystal with bowls, 180 in', 100, 70, 180, 0, { steps: 3, bands: 5, crystal: true, bowls: true }],
    ['garden marker, 36 in', 14, 14, 36, 0, { steps: 1, bands: 1 }],
    ['three steps with crystal, 72 in', 30, 30, 72, 0, { steps: 3, bands: 2, crystal: true }]],
  build: (a, v) => {
    const { cx, YF, YB, Z0, H, W, D } = a, yc = (YF + YB) / 2, bw = (v.bowls ? m.min(W * 0.5, D * 0.8) : m.min(W, D)) / 2, sh = H * 0.05 * v.steps;
    for (let i = 0; i < v.steps; i++) { const w = bw * (1 - i * 0.14), z0 = Z0 + i * H * 0.05, z1 = z0 + H * 0.05; a.box(cx - w, yc - w, z0, cx + w, yc + w, z1); }
    a.rect(cx - bw, yc - bw, cx + bw, yc + bw); a.rect(cx - bw * 0.7, yc - bw * 0.7, cx + bw * 0.7, yc + bw * 0.7, 'EQUIP-DETAIL');
    const z0 = Z0 + sh, bs = bw * 0.62 * (1 - (v.steps - 1) * 0.1), top = bs * 0.55, ht = H * (v.crystal ? 0.78 : 0.95) - sh, zt = z0 + ht * 0.88, zp = z0 + ht;
    const P = []; for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P.push([sx * bs, sy * bs, 0]); P.push([sx * top, sy * top, zt - z0]); } P.push([0, 0, zp - z0]); hull(a, P, 1, cx, yc, z0);
    for (let b = 0; b < v.bands; b++) { const f = (b + 0.8) / (v.bands + 0.6), zz = z0 + (zt - z0) * f * 0.95, w = bs + (top - bs) * f * 0.95 + 1.6; a.box(cx - w, yc - w, zz, cx + w, yc + w, zz + H * 0.012 + 0.8);
      for (let g = -1; g <= 1; g++) { const gh = (zt - z0) * 0.035; a.box(cx + g * w * 0.5 - w * 0.07, yc - w - 1.2, zz + H * 0.02, cx + g * w * 0.5 + w * 0.07, yc - w + 0.5, zz + H * 0.02 + gh * 2); a.box(cx + g * w * 0.5 - w * 0.22, yc - w - 1.2, zz + H * 0.02 + gh * 0.8, cx + g * w * 0.5 + w * 0.22, yc - w + 0.5, zz + H * 0.02 + gh * 1.1); } }
    if (v.crystal) { const cz = zp + 2, cr = top * 0.9; const Q = [[0, 0, -cr * 0.2], [cr, 0, cr * 0.6], [-cr, 0, cr * 0.6], [0, cr, cr * 0.6], [0, -cr, cr * 0.6], [0, 0, cr * 2.6]]; hull(a, Q, 1, cx, yc, cz); }
    if (v.bowls) for (const s of [-1, 1]) { const bx = cx + s * (W / 2 - W * 0.12), by = YF + D * 0.2, pr = W * 0.07; a.box(bx - pr, by - pr, Z0, bx + pr, by + pr, Z0 + H * 0.22); a.cone(bx, by, Z0 + H * 0.22, Z0 + H * 0.3, pr * 1.8, pr * 1.2, 14); a.cone(bx, by, Z0 + H * 0.3, Z0 + H * 0.35, pr * 0.9, 0.3, 8); a.rect(bx - pr, by - pr, bx + pr, by + pr); a.circ(bx, by, pr * 1.8, 'EQUIP-DETAIL'); }
    a.log('Added the stepped plinth, tapering shaft, rune bands with glyph blocks, crystal and fire bowls (plan and 3D).');
  } }),

];
