/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, jewellery: 171 more objects. Profiled bands, milgrain and pave bands, step-cut, oval and half-eternity rings, tiered, bar-set,
 *  contour, open and petal rings; anchor, horseshoe, open-circle, leaf, butterfly, hexagon, pearl-drop and cube pendants, paperclip, snake,
 *  station, double-strand, graduated and layered necklaces; huggie, square-stud, ear-jacket, leaf, climber, disc and bead-wire earrings on
 *  display cards; hinged and torque bangles, anklets, curb, slider, cuff and coil bracelets; asscher, radiant, rose, briolette and half-moon
 *  stones, bezel and gallery heads, pocket and square watch cases, ring mandrels, bangle stands, ring slot boxes, earring spinners and
 *  bracelet bars. Original geometry, millimetres inside the builders. Every body box is measured from the geometry itself. */
import { fam } from './r4-kit.mjs';
import { box as BOX, tube as TUBE, ellipsoid as ELL, loft as LOFT } from './com-core.mjs';

const m = Math, TAU = m.PI * 2, IN = 25.4;
const up = (mm) => m.ceil((mm / IN) * 100) / 100;           // mm -> inches, rounded up so geometry stays inside the box
/** one variant row from millimetre sizes */
const V = (label, wmm, dmm, hmm, p = {}) => [label, up(wmm), up(dmm), up(hmm), 0, p];

// ------------------------------------------------------------------------------------------ mesh helpers (all return triangle lists)
const rotX = (t, g) => { const c = m.cos(g), s = m.sin(g); return t.map((q) => q.map(([x, y, z]) => [x, y * c - z * s, y * s + z * c])); };
const rotY = (t, g) => { const c = m.cos(g), s = m.sin(g); return t.map((q) => q.map(([x, y, z]) => [x * c + z * s, y, -x * s + z * c])); };
const mv = (t, dx, dy, dz) => t.map((q) => q.map(([x, y, z]) => [x + dx, y + dy, z + dz]));
/** rotate about X then Y, then move */
const put = (t, ax, ay, dx, dy, dz) => mv(ay ? rotY(ax ? rotX(t, ax) : t, ay) : (ax ? rotX(t, ax) : t), dx, dy, dz);

/** torus around the local z axis (in the XY plane), optional arc */
function torus(R, r, n = 20, seg = 6, a0 = 0, a1 = TAU) {
  const pts = [], rads = [];
  for (let i = 0; i <= n; i++) { const g = a0 + ((a1 - a0) * i) / n; pts.push([R * m.cos(g), R * m.sin(g), 0]); rads.push(r); }
  return TUBE(pts, rads, seg);
}
/** sweep a closed [y, r] profile around the Y axis through (cx, cy, cz) in the XZ plane; prof(theta) may change with the angle */
function sweepY(prof, cx, cy, cz, n = 36, a0 = 0, a1 = TAU, sx = 1, sz = 1) {
  const tris = [], full = m.abs(a1 - a0 - TAU) < 1e-6;
  const P = (g, [y, r]) => [cx + sx * r * m.cos(g), cy + y, cz + sz * r * m.sin(g)];
  const prs = [];
  for (let i = 0; i <= n; i++) prs.push(typeof prof === 'function' ? prof(a0 + ((a1 - a0) * i) / n) : prof);
  for (let i = 0; i < n; i++) {
    const g0 = a0 + ((a1 - a0) * i) / n, g1 = a0 + ((a1 - a0) * (i + 1)) / n, A = prs[i], B = prs[i + 1], k = A.length;
    for (let j = 0; j < k; j++) { const j2 = (j + 1) % k; tris.push([P(g0, A[j]), P(g0, A[j2]), P(g1, B[j2])], [P(g0, A[j]), P(g1, B[j2]), P(g1, B[j])]); }
  }
  if (!full) for (const [g, pr] of [[a0, prs[0]], [a1, prs[n]]]) {
    const cy0 = pr.reduce((s, p) => s + p[0], 0) / pr.length, cr = pr.reduce((s, p) => s + p[1], 0) / pr.length, c = P(g, [cy0, cr]);
    for (let j = 0; j < pr.length; j++) tris.push([c, P(g, pr[j]), P(g, pr[(j + 1) % pr.length])]);
  }
  return tris;
}
/** frustum between two polygons with the same point count: [x, y] at height zA and zB, both capped */
/** PS.11 (0.12): is a plane outline concave (the heart's notch)? */
function concaveOutline(p) { let sg = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length]; const k = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (k !== 0) { if (sg && m.sign(k) !== sg) return true; sg = m.sign(k); } } return false; }
/** ear clipping of a simple outline: index triples in the outline's own winding */
function earClip(p) {
  const idx = p.map((_, i) => i); let area = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; area += p[i][0] * q[1] - q[0] * p[i][1]; }
  const sgn = area >= 0 ? 1 : -1, out = [], cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sgn;
  const inside = (q, a, b, c) => cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0;
  let guard = p.length * p.length;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length], a = p[ia], b = p[ib], c = p[ic];
      if (cr(a, b, c) <= 0) continue;
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(p[j], a, b, c))) continue;
      out.push([ia, ib, ic]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}
/** the cap of an outline at height z: a fan from the centre, or ear clipping when the outline is concave (a fan from the centre leaves slivers outside it) */
function capTris(p, z) {
  if (concaveOutline(p)) return earClip(p).map(([i, j, k]) => [[...p[i], z], [...p[j], z], [...p[k], z]]);
  const n = p.length, c = [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n, z];
  return p.map((_, i) => [c, [...p[i], z], [...p[(i + 1) % n], z]]);
}
function bandTris(pa, za, pb, zb) {
  const t = [], n = pa.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push([[...pa[i], za], [...pa[j], za], [...pb[j], zb]], [[...pa[i], za], [...pb[j], zb], [...pb[i], zb]]); }
  return t;
}
function frustum(pa, za, pb, zb) {
  return bandTris(pa, za, pb, zb).concat(capTris(pa, za), capTris(pb, zb));
}
const scl = (p, sx, sy = sx) => p.map(([x, y]) => [x * sx, y * sy]);
/** extrude a convex [x, z] polygon along Y between y0 and y1 */
function prismY(poly, y0, y1) {
  const t = [], n = poly.length;
  for (let i = 1; i < n - 1; i++) t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return t;
}
const ellPoly = (rx, ry, n = 24) => Array.from({ length: n }, (_, i) => [rx * m.cos((i / n) * TAU), ry * m.sin((i / n) * TAU)]);
const octa = (L, W, c) => [[L / 2 - c, W / 2], [L / 2, W / 2 - c], [L / 2, -W / 2 + c], [L / 2 - c, -W / 2], [-L / 2 + c, -W / 2], [-L / 2, -W / 2 + c], [-L / 2, W / 2 - c], [-L / 2 + c, W / 2]];
const pearPoly = (L, W, n = 22) => {
  let pts = Array.from({ length: n }, (_, i) => { const g = (i / n) * TAU; return [(W / 2) * m.sin(g) * (0.82 - 0.46 * m.cos(g)), (L / 2) * m.cos(g)]; });
  const mx = m.max(...pts.map((p) => m.abs(p[0]))); return pts.map(([x, y]) => [(x * W) / 2 / mx, y]);
};

// ------------------------------------------------------------------------------------------ stones (local: girdle at z=0, table up)
function gemRound(r, seg = 14) { return TUBE([[0, 0, -0.62 * r], [0, 0, 0], [0, 0, 0.05 * r], [0, 0, 0.34 * r]], [0.03 * r, r, r, 0.57 * r], seg); }
/** a step or brilliant cut on a convex girdle outline: crown steps (scale, height) and a pavilion to a small keel */
function gemPoly(poly, depth, crown, keel = [0.06, 0.06]) {
  // PS.11 (0.12): one closed solid (the girdle band, the crown steps and the pavilion as bands, a cap on top and one at the keel). Each step used to be a capped solid of its own, so the stones were
  // stacks of touching solids whose slivers the slicer split into hundreds of zero-thickness pieces.
  let t = bandTris(poly, 0, poly, 0.05 * depth * 0.5);
  let z = 0.05 * depth * 0.5, cur = poly;
  for (const [s, h] of crown) { const nx = scl(poly, s); t = t.concat(bandTris(cur, z, nx, z + h)); cur = nx; z += h; }
  t = t.concat(capTris(cur, z));
  const kp = scl(poly, keel[0], keel[1]);
  return t.concat(bandTris(poly, 0, kp, -depth), capTris(kp, -depth));
}
/** claws, a gallery ring and a base under a stone: clawPts = [x, y] positions at the girdle, bh = base height below the girdle */
function head(gem, clawPts, bh, cr = 0.5, rg = 3, tipH = 0.6) {
  let t = gem.slice();
  for (const [x, y] of clawPts) {
    t = t.concat(TUBE([[x * 0.55, y * 0.55, -bh], [x, y, 0], [x * 0.9, y * 0.9, tipH]], [cr * 1.1, cr, cr * 0.8], 5));
    t = t.concat(ELL(x * 0.88, y * 0.88, tipH + cr * 0.5, cr * 1.15, cr * 1.15, cr * 0.9, 6, 4));
  }
  t = t.concat(torus(rg * 0.8, cr * 0.8, 16, 4).map((q) => q.map(([x, y, z]) => [x, y, z - bh * 0.55])));
  t = t.concat(TUBE([[0, 0, -bh], [0, 0, -bh * 0.45]], [rg * 0.3, rg * 0.55], 8));
  return t;
}
const roundClaws = (r, n, off = m.PI / n) => Array.from({ length: n }, (_, k) => [r * 0.98 * m.cos(off + (k * TAU) / n), r * 0.98 * m.sin(off + (k * TAU) / n)]);

// ------------------------------------------------------------------------------------------ chain along a path
/** arc-length samples of a polyline of [x, z] points */
function arcs(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + m.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; }
function atLen(pts, cum, s) {
  s = m.max(0, m.min(cum[cum.length - 1], s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
  const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
}
/** the displayed loop of a necklace: a teardrop-shaped closed path whose length is L; returns the dimensions and a sampler */
function loopOf(L, ratio = 1.55) {
  const P = (g, W, H) => [(W / 2) * m.sin(g) * (0.45 + 0.55 * (1 - m.cos(g)) / 2), (H / 2) * m.cos(g)];
  const pts = Array.from({ length: 241 }, (_, i) => P((i / 240) * TAU, 1, ratio)); const len = arcs(pts)[240], k = L / len;
  const W = k, H = k * ratio, path = Array.from({ length: 241 }, (_, i) => P((i / 240) * TAU, W, H));
  return { W, H, path };
}
const LK = { pitch: 8, a: 7, b: 3, r: 0.9 };
function linkTris(cx, cy, cz, tx, tz, flat, lk) {
  const tl = m.hypot(tx, tz) || 1, T = [tx / tl, 0, tz / tl], N = flat ? [0, 1, 0] : [-T[2], 0, T[0]], pts = [];
  for (let i = 0; i <= 8; i++) { const g = (i / 8) * TAU, u = lk.a * m.cos(g), w = lk.b * m.sin(g); pts.push([cx + T[0] * u + N[0] * w, cy + T[1] * u + N[1] * w, cz + T[2] * u + N[2] * w]); }
  return TUBE(pts, pts.map(() => lk.r), 4);
}
/** links along a path (array of [x, z] points relative to origin, shifted by ox, oz) */
function chainAlong(path, ox, cy, oz, lk, n0 = 0, count = null) {
  const cum = arcs(path), tot = cum[cum.length - 1], n = count ?? m.round(tot / lk.pitch); let t = [];
  for (let i = 0; i < n; i++) { const [x, z, dx, dz] = atLen(path, cum, ((i + 0.5) * tot) / n); t = t.concat(linkTris(ox + x, cy, oz + z, dx, dz, (i + n0) % 2 === 0, lk)); }
  return t;
}
const lobster = () => ELL(0, 0, 0, 5.5, 2.2, 2.0, 10, 6).concat(TUBE([[4, 0, 0], [8.5, 0, 0]], [1.0, 1.0], 6), torus(2.5, 0.7, 12, 4).map((q) => q.map(([x, y, z]) => [x + 9.5, z, y])));

// ------------------------------------------------------------------------------------------ round 7 infrastructure
// every family has a pure geom(p) returning triangles in a local frame; the body box is measured from them, so nothing floats or leaves the box
const bbox = (t) => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const q of t) for (const p of q) for (let i = 0; i < 3; i++) { if (p[i] < a[i]) a[i] = p[i]; if (p[i] > b[i]) b[i] = p[i]; } return { x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2] }; };
const rotZ = (t, g) => { const c = m.cos(g), s = m.sin(g); return t.map((q) => q.map(([x, y, z]) => [x * c - y * s, x * s + y * c, z])); };
const rotP = (g, [x, y, z]) => { const c = m.cos(g), s = m.sin(g); return [x, y * c - z * s, y * s + z * c]; };
const scaleT = (t, sx, sy, sz) => t.map((q) => q.map(([x, y, z]) => [x * sx, y * sy, z * sz]));
const cat = (...l) => [].concat(...l);
function hull2d(pts) {
  const s = [...new Map(pts.map((p) => [p[0].toFixed(2) + ',' + p[1].toFixed(2), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of s) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const hi = []; for (const p of [...s].reverse()) { while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
/** extrude a convex [x, y] polygon along Z */
function prismZ(poly, z0, z1) {
  const t = [], n = poly.length;
  for (let i = 1; i < n - 1; i++) t.push([[...poly[0], z0], [...poly[i + 1], z0], [...poly[i], z0]], [[...poly[0], z1], [...poly[i], z1], [...poly[i + 1], z1]]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; t.push([[...p, z0], [...q, z0], [...q, z1]], [[...p, z0], [...q, z1], [...p, z1]]); }
  return t;
}
/** extrude a convex [y, z] polygon along X */
function prismX(poly, x0, x1) {
  const t = [], n = poly.length;
  for (let i = 1; i < n - 1; i++) t.push([[x0, ...poly[0]], [x0, ...poly[i]], [x0, ...poly[i + 1]]], [[x1, ...poly[0]], [x1, ...poly[i + 1]], [x1, ...poly[i]]]);
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return t;
}
/** half dome of base radius R and height h standing on z = 0 */
function domeG(R, h, seg = 24, nz = 7) {
  const pts = [], rad = [];
  for (let i = 0; i <= nz; i++) { const u = i / nz; pts.push([0, 0, h * u]); rad.push(m.max(0.04 * R, R * m.sqrt(1 - u * u))); }
  return TUBE(pts, rad, seg);
}
const torusXZ = (R, r, n = 16, seg = 4) => rotX(torus(R, r, n, seg), m.PI / 2);   // ring lying in the XZ plane
const torusYZ = (R, r, n = 16, seg = 4) => rotY(torus(R, r, n, seg), m.PI / 2);   // ring lying in the YZ plane
const frontGem = (r, seg = 12) => rotX(gemRound(r, seg), m.PI / 2);                // round stone facing -Y
const rowOf = (geom, label, p = {}) => { let t = geom(p); if (p.phi) t = rotX(t, p.phi); const b = bbox(t); return V(label, b.x1 - b.x0 + 0.2, b.y1 - b.y0 + 0.2, b.z1 - b.z0 + 0.2, p); };
const rowsOf = (geom, defs) => defs.map(([label, p]) => rowOf(geom, label, p));
/** build() from a geometry function: tilt, measure, centre in the box, rest on the bottom; plan = hull silhouette + the family's own detail */
const gbuild = (geom, note, plan) => (a, v) => {
  let t = geom(v); if (v.phi) t = rotX(t, v.phi);
  const b = bbox(t), dx = a.cx - (b.x0 + b.x1) / 2, dy = a.cy - (b.y0 + b.y1) / 2, dz = a.Z0 - b.z0;
  a.add(mv(t, dx, dy, dz));
  const P = (p) => { const q = v.phi ? rotP(v.phi, p) : p; return [q[0] + dx, q[1] + dy, q[2] + dz]; };
  a.outline();
  const pts = []; for (const q of t) for (const p of q) pts.push([p[0] + dx, p[1] + dy]);
  const h = hull2d(pts); if (h.length > 2) a.poly(h, 'EQUIP-DETAIL');
  if (plan) plan(a, v, P);
  a.log(note(v));
};
const pline = (a, P, pts, layer = 'EQUIP-DETAIL', closed = true) => { const q = pts.map((p) => P(p)); for (let i = 0; i < q.length - (closed ? 0 : 1); i++) { const c = q[i], d = q[(i + 1) % q.length]; a.line(c[0], c[1], d[0], d[1], layer); } };
const circXZ = (R, n = 36) => Array.from({ length: n }, (_, i) => [R * m.cos((i / n) * TAU), 0, R * m.sin((i / n) * TAU)]);
const ringPlan = (a, v, P) => { pline(a, P, circXZ(v.ri), 'EQUIP-HIDDEN'); };
const topW = (wTop, wBot) => (g) => { const s = m.max(0, m.sin(g)); return wBot + (wTop - wBot) * s * s * s; };
function shankT(ri, t, wTop, wBot, n = 44, a0 = 0, a1 = TAU) {
  const wf = topW(wTop, wBot);
  return sweepY((g) => { const w = wf(g) / 2, h = w * 0.8; return [[-w, ri], [w, ri], [w, ri + t * 0.78], [h, ri + t], [-h, ri + t], [-w, ri + t * 0.78]]; }, 0, 0, 0, n, a0, a1);
}
/** ridged outside: grooves across the width */
function ridgeProf(ri, ro, w, ng) {
  const o = [[w / 2, ro - 0.3], [w / 2 - 0.3, ro]];
  for (let j = 0; j < ng; j++) { const yj = w / 2 - ((j + 1) * w) / (ng + 1); o.push([yj + 0.38, ro], [yj + 0.26, ro - 0.55], [yj - 0.26, ro - 0.55], [yj - 0.38, ro]); }
  o.push([-w / 2 + 0.3, ro], [-w / 2, ro - 0.3]);
  return [[-w / 2, ri], [w / 2, ri], ...o];
}
const lensPoly = (L, W, n = 10) => { const r = [], l = []; for (let i = 0; i <= n; i++) { const u = -1 + (2 * i) / n, y = (u * L) / 2, x = (W / 2) * m.pow(1 - u * u, 0.8); r.push([x, y]); if (i > 0 && i < n) l.unshift([-x, y]); } return r.concat(l); };
const ballChain = (path, r, pitch) => { const cum = arcs(path), tot = cum[cum.length - 1], n = m.round(tot / pitch); let t = []; for (let i = 0; i < n; i++) { const [x, z] = atLen(path, cum, ((i + 0.5) * tot) / n); t = t.concat(ELL(x, 0, z, r, r, r, 6, 4)); } return t; };
const loopTube = (path, r, step = 3) => { const pts = [], rads = []; for (let i = 0; i < path.length; i += step) { pts.push([path[i][0], 0, path[i][1]]); rads.push(r); } return TUBE(pts, rads, 5); };
const eyeT = (z) => mv(torusXZ(1.0, 0.4, 12, 4), 0, 0, z);          // the pendant's own eye, linked into the bail
const plateXZ = (poly, y0, y1, zc = 0) => prismY(poly.map(([x, z]) => [x, z + zc]), y0, y1);
const LK3 = { pitch: 5, a: 3.2, b: 1.4, r: 0.5 };
function backing(x) { return TUBE([[x, 0.3, 0], [x, 2.6, 0]], [0.55, 0.55], 8).concat(BOX(x - 3, 1.5, -0.5, x + 3, 2.6, 0.5), BOX(x - 0.5, 1.5, -3, x + 0.5, 2.6, 3)); }

// ------------------------------------------------------------------------------------------ round 8 rings (finger axis Y, top +Z)
const IR = (ri) => ({ ri });
const sinArc = (n) => Array.from({ length: n + 1 }, (_, k) => k / n);
function profPoly(kind, ri, w, t) {
  const h = w / 2, ro = ri + t;
  if (kind === 'dshape') return [[-h, ri], [h, ri], ...sinArc(8).map((u) => [h * m.cos(m.PI * u), ri + 0.3 * t + 0.7 * t * m.sin(m.PI * u)])];
  if (kind === 'knife') return [[-h, ri], [h, ri], [h, ri + 0.3 * t], [0, ro], [-h, ri + 0.3 * t]];
  if (kind === 'court') return [...sinArc(4).map((u) => { const y = -h + 2 * h * u; return [y, ri + 0.35 * (y / h) * (y / h)]; }), ...sinArc(8).map((u) => [h * m.cos(m.PI * u), ri + 0.55 * t + 0.45 * t * m.sin(m.PI * u)])];
  if (kind === 'bevel') return [[-h, ri], [h, ri], [h, ro - 0.7], [h - 0.7, ro], [-h + 0.7, ro], [-h, ro - 0.7]];
  if (kind === 'concave') return [[-h, ri], [h, ri], [h, ro], [h * 0.5, ro - 0.35], [0, ro - 0.5], [-h * 0.5, ro - 0.35], [-h, ro]];
  return [[-h, ri], [h, ri], [h, ro], [h - 0.8, ro], [h - 0.8, ro - 0.45], [-h + 0.8, ro - 0.45], [-h + 0.8, ro], [-h, ro]];
}
function profG(p) { return sweepY(profPoly(p.kind, p.ri, p.w, p.t), 0, 0, 0, 56); }
const profRows = rowsOf(profG, [
  ['half-round, 3 mm wide', { kind: 'dshape', w: 3, t: 1.4, ri: 8.8, phi: 0.5 }], ['half-round, 5 mm wide', { kind: 'dshape', w: 5, t: 1.7, ri: 9.0, phi: 0.5 }],
  ['knife-edge, 4 mm wide', { kind: 'knife', w: 4, t: 1.8, ri: 8.9, phi: 0.5 }], ['comfort court, 4 mm wide', { kind: 'court', w: 4, t: 1.8, ri: 8.9, phi: 0.5 }],
  ['comfort court, 6 mm wide', { kind: 'court', w: 6, t: 2.0, ri: 9.1, phi: 0.5 }], ['flat with bevelled edges, 6 mm wide', { kind: 'bevel', w: 6, t: 1.9, ri: 9.1, phi: 0.5 }],
  ['dished centre, 8 mm wide', { kind: 'concave', w: 8, t: 2.0, ri: 9.2, phi: 0.5 }], ['raised edges, 7 mm wide', { kind: 'step', w: 7, t: 2.1, ri: 9.2, phi: 0.5 }]]);

function milgrainG(p) {
  const w = p.w, ro = p.ri + 1.6, br = 0.4; let t = sweepY([[-w / 2, p.ri], [w / 2, p.ri], [w / 2, ro - 0.3], [w / 2 - 0.4, ro], [-w / 2 + 0.4, ro], [-w / 2, ro - 0.3]], 0, 0, 0, 56);
  const n = m.floor((TAU * (ro + 0.05)) / (2 * br + 0.1)), ys = [w / 2 - 0.55, -w / 2 + 0.55]; if (p.mid) ys.push(0);
  for (const y of ys) for (let i = 0; i < n; i++) { const g = (i / n) * TAU; t = t.concat(ELL((ro + 0.05) * m.cos(g), y, (ro + 0.05) * m.sin(g), br, br, br, 4, 3)); }
  return t;
}
const milRows = rowsOf(milgrainG, [['4 mm band, beaded edges', { w: 4, ri: 8.9, phi: 0.5 }], ['5.5 mm band, beaded edges', { w: 5.5, ri: 9.0, phi: 0.5 }], ['7 mm band, beaded edges and centre row', { w: 7, ri: 9.1, mid: true, phi: 0.5 }]]);

function paveG(p) {
  const r = p.r, w = 2 * r * (p.rows || 1) + 1.2 + (p.rows > 1 ? 0.3 : 0), ro = p.ri + 1.8, Rs = ro + r * 0.2;
  let t = sweepY([[-w / 2, p.ri], [w / 2, p.ri], [w / 2, ro], [-w / 2, ro]], 0, 0, 0, 56);
  const span = p.span, rows = p.rows || 1, n = m.floor((span * Rs) / (2 * r + 0.15));
  for (let rw = 0; rw < rows; rw++) {
    const y = (rw - (rows - 1) / 2) * (2 * r + 0.2);
    for (let i = 0; i < n; i++) { const th = m.PI / 2 + (i - (n - 1) / 2) * ((span === TAU ? TAU : span) / (span === TAU ? n : n)); t = t.concat(put(gemRound(r, 6), 0, m.PI / 2 - th, Rs * m.cos(th), y, Rs * m.sin(th))); }
  }
  return t;
}
const paveRows = rowsOf(paveG, [['half set, 1.4 mm stones in one row', { ri: 8.8, r: 0.7, span: m.PI, rows: 1, phi: 0.5 }], ['three-quarter set, 1.6 mm stones in one row', { ri: 8.9, r: 0.8, span: 1.5 * m.PI, rows: 1, phi: 0.5 }], ['fully set, 1.5 mm stones in one row', { ri: 8.9, r: 0.75, span: TAU, rows: 1, phi: 0.5 }], ['half set, 1.2 mm stones in two rows', { ri: 9.0, r: 0.6, span: m.PI, rows: 2, phi: 0.5 }]]);

function stepG(p) {
  const ro = p.ri + 1.7, L = p.L, W = p.W, c = p.c, depth = W * 0.62;
  const gem = gemPoly(octa(W, L, c), depth, [[0.86, 0.09 * W], [0.68, 0.1 * W], [0.5, 0.08 * W]], [0.5, 0.15]);
  const cx = W / 2 - c * 0.4, cy = L / 2 - c * 0.4, bh = depth + 0.45;
  return shankT(p.ri, 1.7, 3.6, 1.8).concat(mv(head(gem, [[cx, cy], [-cx, cy], [cx, -cy], [-cx, -cy]], bh, 0.38, W * 0.5, 0.4), 0, 0, ro - 0.3 + bh));
}
const stepRows = rowsOf(stepG, [['emerald cut 8 x 5.5 mm, four corner claws', { ri: 8.9, L: 8, W: 5.5, c: 1.0, phi: 0.95 }], ['asscher cut 7 mm square, four corner claws', { ri: 8.9, L: 7, W: 7, c: 1.5, phi: 0.95 }], ['radiant cut 8 x 6 mm, four corner claws', { ri: 9.0, L: 8, W: 6, c: 0.7, phi: 0.95 }], ['long emerald cut 10 x 6.5 mm, four corner claws', { ri: 9.1, L: 10, W: 6.5, c: 1.2, phi: 0.95 }]]);

function ovalSolG(p) {
  const ro = p.ri + 1.7, L = p.L, W = p.W, ew = p.ew, depth = W * 0.62;
  const poly = ew ? ellPoly(L / 2, W / 2, 24) : ellPoly(W / 2, L / 2, 24), ax = ew ? L / 2 : W / 2, ay = ew ? W / 2 : L / 2;
  const gem = gemPoly(poly, depth, [[0.86, 0.09 * W], [0.66, 0.1 * W], [0.5, 0.08 * W]], [0.06, 0.06]);
  return shankT(p.ri, 1.7, 3.4, 1.7).concat(mv(head(gem, [[0, ay * 0.97], [0, -ay * 0.97], [ax * 0.97, 0], [-ax * 0.97, 0]], depth + 0.45, 0.38, W * 0.5, 0.4), 0, 0, ro - 0.3 + depth + 0.45));
}
const ovalSolRows = rowsOf(ovalSolG, [['oval 7 x 5 mm, four claws', { ri: 8.8, L: 7, W: 5, phi: 0.95 }], ['oval 9 x 6.5 mm, four claws', { ri: 8.9, L: 9, W: 6.5, phi: 0.95 }], ['oval 11 x 8 mm, four claws', { ri: 9.1, L: 11, W: 8, phi: 0.95 }], ['oval 9 x 6 mm set east-west, four claws', { ri: 8.9, L: 9, W: 6, ew: true, phi: 0.95 }]]);

function halfEtG(p) {
  const r = p.r, w = 2 * r + 1.5, ro = p.ri + 1.7, Rs = ro + r * 0.25; let t = sweepY([[-w / 2, p.ri], [w / 2, p.ri], [w / 2, ro], [-w / 2, ro]], 0, 0, 0, 56);
  const n = m.floor((p.span * Rs) / (2 * r + 0.55)), d = (p.span) / n;
  for (let i = 0; i < n; i++) {
    const th = m.PI / 2 + (i - (n - 1) / 2) * d; t = t.concat(put(gemRound(r, 8), 0, m.PI / 2 - th, Rs * m.cos(th), 0, Rs * m.sin(th)));
    if (i < n - 1) for (const s of [-1, 1]) { const tp = th + d / 2, Rp = Rs + r * 0.25; t = t.concat(ELL(Rp * m.cos(tp), s * r * 0.8, Rp * m.sin(tp), 0.4, 0.4, 0.45, 5, 3)); }
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) { const tp = m.PI / 2 + e * (((n - 1) / 2) * d + d / 2), Rp = Rs + r * 0.25; t = t.concat(ELL(Rp * m.cos(tp), s * r * 0.8, Rp * m.sin(tp), 0.4, 0.4, 0.45, 5, 3)); }
  return t;
}
const halfEtRows = rowsOf(halfEtG, [['2 mm stones, half round the band', { ri: 8.7, r: 1.0, span: m.PI, phi: 0.5 }], ['2.5 mm stones, half round the band', { ri: 8.8, r: 1.25, span: m.PI, phi: 0.5 }], ['3 mm stones, half round the band', { ri: 9.0, r: 1.5, span: m.PI, phi: 0.5 }], ['2.5 mm stones, three-quarter round the band', { ri: 8.8, r: 1.25, span: 1.5 * m.PI, phi: 0.5 }]]);

function tieredG(p) {
  const ro = p.ri + 2.0; let t = shankT(p.ri, 2.0, p.rb * 0.8, 3.0), z = ro - 0.3;
  for (let k = 0; k < p.n; k++) { const rk = p.rb * (1 - 0.24 * k), h = 1.2; t = t.concat(prismZ(ellPoly(rk, rk, 28), z, z + h)); z += h; t = t.concat(torus(rk, 0.3, 28, 4).map((q) => q.map(([x, y, zz]) => [x, y, zz + z]))); }
  return t.concat(mv(gemRound(p.rs, 14), 0, 0, z + 0.05));
}
const tieredRows = rowsOf(tieredG, [['two tiers, 10 mm base, 4 mm stone', { ri: 8.9, n: 2, rb: 5, rs: 2, phi: 0.95 }], ['three tiers, 12 mm base, 5 mm stone', { ri: 9.0, n: 3, rb: 6, rs: 2.5, phi: 0.95 }], ['four tiers, 14 mm base, 6 mm stone', { ri: 9.1, n: 4, rb: 7, rs: 3, phi: 0.95 }]]);

function barSetG(p) {
  const sl = p.sl, sw = 1.7, w = sl + 1.8, ro = p.ri + 1.9, rs = ro + 0.3; let t = sweepY([[-w / 2, p.ri], [w / 2, p.ri], [w / 2, ro], [-w / 2, ro]], 0, 0, 0, 56);
  const g = gemPoly(octa(sw, sl, 0.3), 1.3, [[0.78, 0.35]], [0.5, 0.6]), d = (sw + 0.8) / rs;
  for (let i = 0; i < p.n; i++) { const th = m.PI / 2 + (i - (p.n - 1) / 2) * d; t = t.concat(put(g, 0, m.PI / 2 - th, rs * m.cos(th), 0, rs * m.sin(th))); }
  for (let i = 0; i <= p.n; i++) { const th = m.PI / 2 + (i - p.n / 2) * d; t = t.concat(put(BOX(-0.3, -sl / 2 - 0.7, rs - 0.8, 0.3, sl / 2 + 0.7, rs + 0.55), 0, m.PI / 2 - th, 0, 0, 0)); }
  return t;
}
const barSetRows = rowsOf(barSetG, [['three baguettes, 4 mm long', { ri: 8.8, n: 3, sl: 4, phi: 0.95 }], ['five baguettes, 5 mm long', { ri: 8.9, n: 5, sl: 5, phi: 0.95 }], ['seven baguettes, 6 mm long', { ri: 9.0, n: 7, sl: 6, phi: 0.95 }]]);

function contourG(p) {
  const ri = p.ri, ro = ri + 1.8;
  return sweepY((g) => { const dd = m.exp(-m.pow((g - m.PI / 2) / 0.6, 2)), w = (p.w * (1 - p.dip * dd)) / 2; return [[-w, ri], [w, ri], [w, ro - 0.3], [w * 0.8, ro], [-w * 0.8, ro], [-w, ro - 0.3]]; }, 0, 0, 0, 72);
}
const contourRows = rowsOf(contourG, [['curved notch, 3 mm band', { ri: 8.8, w: 3, dip: 0.45, phi: 0.5 }], ['curved notch, 4 mm band', { ri: 8.9, w: 4, dip: 0.55, phi: 0.5 }], ['deep curved notch, 5 mm band', { ri: 9.0, w: 5, dip: 0.6, phi: 0.5 }]]);

function paddleG(p) {
  const ri = p.ri, t0 = 1.7, ro = ri + t0, gap = p.gap, a0 = m.PI / 2 + gap / 2, a1 = m.PI / 2 + TAU - gap / 2; let t = shankT(ri, t0, p.w, p.w, 56, a0, a1);
  const R = ri + t0 / 2, pad = prismZ(ellPoly(1.5, p.w * 0.95, 14), -1.2, 0), pad2 = prismZ(ellPoly(1.5, p.w * 0.95, 14), 0, 1.2);
  t = t.concat(put(pad, 0, -a0, R * m.cos(a0), 0, R * m.sin(a0)), put(pad2, 0, -a1, R * m.cos(a1), 0, R * m.sin(a1)));
  return t;
}
const paddleRows = rowsOf(paddleG, [['small gap, 3 mm band', { ri: 8.8, w: 3, gap: 0.45, phi: 0.5 }], ['open gap, 4 mm band', { ri: 8.9, w: 4, gap: 0.7, phi: 0.5 }], ['wide gap, 5 mm band', { ri: 9.0, w: 5, gap: 1.0, phi: 0.5 }]]);

function petalG(p) {
  const ro = p.ri + 1.8, pl = p.pl, pw = pl * 0.46, n = p.np, zp = ro + 0.9; let t = shankT(p.ri, 1.8, pl * 0.8, 3.0);
  t = t.concat(TUBE([[0, 0, ro - 0.4], [0, 0, zp]], [2.6, p.rc + 1.2], 14));
  const lp = lensPoly(pl, pw, 8);
  for (let i = 0; i < n; i++) { const g = (i / n) * TAU, c = [m.cos(g), m.sin(g)];
    t = t.concat(rotZ(mv(prismZ(lp, 0, 1.0), 0, p.rc + pl / 2 - 0.2, zp - 0.1), g - m.PI / 2 + m.PI / 2 - m.PI / 2 + 0));
    t = t.concat(mv(gemRound(pw * 0.26, 8), (p.rc + pl / 2 + 0.2) * c[0] * 1, (p.rc + pl / 2 + 0.2) * c[1], zp + 0.95)); }
  return t.concat(mv(gemRound(p.rc, 16), 0, 0, zp + 0.5));
}
const petalRows = rowsOf(petalG, [['five petals, 14 mm across, 3 mm centre', { ri: 8.9, np: 5, pl: 5, rc: 1.5, phi: 0.95 }], ['six petals, 16 mm across, 4 mm centre', { ri: 9.0, np: 6, pl: 5.5, rc: 2, phi: 0.95 }], ['eight petals, 20 mm across, 5 mm centre', { ri: 9.1, np: 8, pl: 6.5, rc: 2.5, phi: 0.95 }], ['six petals, 20 mm across, 8 mm centre', { ri: 9.1, np: 6, pl: 6, rc: 4, phi: 0.95 }]]);

// ------------------------------------------------------------------------------------------ round 8 necklaces (hang in the XZ plane, loop top at z = 0)
const arcT = (R, r, a0, a1, n = 24, seg = 5) => rotX(torus(R, r, n, seg, a0, a1), m.PI / 2);     // arc in the XZ plane: angle 0 = +X, 90 deg = +Z
function pend2(p) {
  const k = p.kind;
  if (k === 'anchor') {
    const L = p.len, sr = L * 0.04, top = -2.2, R0 = L * 0.1, zc = top - R0 - sr, zs = zc - R0, zb = top - L, ab = L * 0.34, zbar = zs - L * 0.12;
    let t = eyeT(-0.9).concat(torusXZ(R0, sr, 16, 5).map((q) => q.map(([x, y, z]) => [x, y, z + zc])), TUBE([[0, 0, zs], [0, 0, zb + ab * 0.2]], [sr, sr], 8));
    t = t.concat(TUBE([[-L * 0.17, 0, zbar], [L * 0.17, 0, zbar]], [sr * 0.9, sr * 0.9], 8), ELL(-L * 0.17, 0, zbar, sr * 1.7, sr * 1.7, sr * 1.7, 6, 4), ELL(L * 0.17, 0, zbar, sr * 1.7, sr * 1.7, sr * 1.7, 6, 4));
    const arc = rotX(torus(ab, sr, 20, 5, m.PI + 0.35, TAU - 0.35), m.PI / 2).map((q) => q.map(([x, y, z]) => [x, y, z + zb + ab]));
    t = t.concat(arc);
    for (const s of [-1, 1]) { const ex = s * ab * m.cos(0.35), ez = zb + ab - ab * m.sin(0.35); t = t.concat(prismY([[ex - s * sr * 0.2, ez + 0.3], [ex + s * ab * 0.42, ez + ab * 0.18], [ex + s * ab * 0.05, ez + ab * 0.45]], -sr * 0.8, sr * 0.8)); }
    return t;
  }
  if (k === 'shoe') {
    const R = p.R, rr = R * 0.2, zc = -2.2 - R - rr, a = 0.5;
    let t = eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.6]], [0.5, 0.5], 5), mv(arcT(R, rr, m.PI / 2 + a, m.PI / 2 + TAU - a, 36, 8), 0, 0, zc));
    for (const s of [-1, 1]) { const g = m.PI / 2 + s * a; t = t.concat(ELL(R * m.cos(g), 0, zc + R * m.sin(g), rr * 1.05, rr * 1.05, rr * 1.05, 8, 5)); }
    for (let i = 0; i < 7; i++) { const g = m.PI * 0.62 + i * m.PI * 0.46 / 3 * 1.0 * 1.65 / 1.0; t = t.concat(ELL(R * m.cos(g), -rr * 0.7, zc + R * m.sin(g), rr * 0.3, rr * 0.3, rr * 0.3, 5, 3)); }
    return t;
  }
  if (k === 'circle') {
    const R = p.R, r = p.r, zc = -2.4 - R;
    let t = eyeT(-0.9).concat(mv(torusXZ(R, r, 36, 6), 0, 0, zc), TUBE([[0, 0, -1.4], [0, 0, -2.4]], [0.4, 0.4], 5));
    if (p.two) t = t.concat(mv(rotZ(torusYZ(R, r, 36, 6), 0.95), 0, 0, zc - R));
    return t;
  }
  if (k === 'leaf') {
    const L = p.len, W = L * 0.42, zc = -2.4 - L / 2, lp = lensPoly(L, W, 10).map(([x, y]) => [x, y + zc]);
    return eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.4]], [0.4, 0.4], 5), prismY(lp, -0.55, 0.55), TUBE([[0, -0.65, zc + L * 0.46], [0, -0.65, zc - L * 0.44]], [0.35, 0.3], 6), ELL(0, -0.6, zc - L * 0.46, 0.5, 0.5, 0.5, 5, 3));
  }
  if (k === 'butterfly') {
    const w = p.w, h = w * 0.85, zc = -2.4 - h / 2; let t = eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.4]], [0.4, 0.4], 5));
    for (const s of [-1, 1]) t = t.concat(ELL(s * w * 0.27, 0, zc + h * 0.16, w * 0.25, 0.7, h * 0.31, 12, 7), ELL(s * w * 0.2, 0, zc - h * 0.26, w * 0.17, 0.7, h * 0.22, 10, 6), ELL(s * w * 0.27, -0.7, zc + h * 0.16, w * 0.1, 0.25, h * 0.14, 6, 4));
    t = t.concat(ELL(0, 0, zc, w * 0.045, 0.9, h * 0.46, 8, 6), TUBE([[0, 0, zc + h * 0.44], [-w * 0.1, 0, zc + h * 0.64]], [0.18, 0.18], 4), TUBE([[0, 0, zc + h * 0.44], [w * 0.1, 0, zc + h * 0.64]], [0.18, 0.18], 4));
    return t;
  }
  if (k === 'hexplate') {
    const s = p.s, zc = -2.4 - s * 0.87, hx = Array.from({ length: 6 }, (_, i) => [s * 0.5 * m.cos((i / 6) * TAU), zc + s * 0.5 * m.sin((i / 6) * TAU)]);
    const inner = hx.map(([x, z]) => [x * 0.62, zc + (z - zc) * 0.62]);
    return eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.4]], [0.4, 0.4], 5), prismY(hx.map(([x, z]) => [x * 1.0, z + s * 0.0]), -0.6, 0.6), prismY(inner, -1.1, -0.6), mv(frontGem(s * 0.12, 10), 0, -1.1, zc));
  }
  if (k === 'pearl') {
    const r = p.r;
    return eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.8]], [0.4, 0.4], 5), TUBE([[0, 0, -2.8], [0, 0, -4.2]], [0.5, 1.9], 10), torus(2.0, 0.35, 14, 4).map((q) => q.map(([x, y, z]) => [x, y, z - 4.2])), ELL(0, 0, -4.2 - r * 0.9, r, r, r * 0.97, 18, 12));
  }
  if (k === 'cube') {
    const s = p.s, zc = -2.6 - s / 2;
    return eyeT(-0.9).concat(TUBE([[0, 0, -1.4], [0, 0, -2.6]], [0.4, 0.4], 5), BOX(-s / 2, -s / 2, zc - s / 2, s / 2, s / 2, zc + s / 2), torusXZ(s * 0.28, 0.35, 16, 4).map((q) => q.map(([x, y, z]) => [x, y - s / 2 - 0.2, z + zc])), mv(frontGem(s * 0.22, 12), 0, -s / 2 - 0.1, zc));
  }
  return [];
}
function neck2(p) {
  const pr = { ratio: 1.55, ...p }, { H, path } = loopOf(p.L, pr.ratio);
  let t = chainAlong(path, 0, 0, -H / 2, LK, 0).concat(put(lobster(), 0, 0, 0, 0, 0.5), mv(torusYZ(2.4, 0.5, 14, 4), 0, 0, -H - 0.8), mv(pend2(p), 0, 0, -H - 3.0));
  return t;
}
const nrow2 = (label, inches, p) => rowOf(neck2, label, { ...p, L: inches * IN });
const anchorRows = [nrow2('anchor 20 mm, 16 in chain', 16, { kind: 'anchor', len: 20 }), nrow2('anchor 28 mm, 18 in chain', 18, { kind: 'anchor', len: 28 }), nrow2('anchor 38 mm, 20 in chain', 20, { kind: 'anchor', len: 38 })];
const shoeRows = [nrow2('horseshoe 14 mm, 16 in chain', 16, { kind: 'shoe', R: 7 }), nrow2('horseshoe 20 mm, 18 in chain', 18, { kind: 'shoe', R: 10 }), nrow2('horseshoe 28 mm, 20 in chain', 20, { kind: 'shoe', R: 14 })];
const circRows = [nrow2('open circle 12 mm, 16 in chain', 16, { kind: 'circle', R: 6, r: 0.55 }), nrow2('open circle 18 mm, 18 in chain', 18, { kind: 'circle', R: 9, r: 0.7 }), nrow2('open circle 26 mm, 20 in chain', 20, { kind: 'circle', R: 13, r: 0.9 }), nrow2('two linked circles 20 mm, 18 in chain', 18, { kind: 'circle', R: 10, r: 0.7, two: true })];
const leafRows = [nrow2('leaf 18 mm, 16 in chain', 16, { kind: 'leaf', len: 18 }), nrow2('leaf 26 mm, 18 in chain', 18, { kind: 'leaf', len: 26 }), nrow2('leaf 36 mm, 20 in chain', 20, { kind: 'leaf', len: 36 })];
const bflyRows = [nrow2('butterfly 16 mm, 16 in chain', 16, { kind: 'butterfly', w: 16 }), nrow2('butterfly 22 mm, 18 in chain', 18, { kind: 'butterfly', w: 22 }), nrow2('butterfly 30 mm, 20 in chain', 20, { kind: 'butterfly', w: 30 })];
const hexPRows = [nrow2('hexagon plate 14 mm, 16 in chain', 16, { kind: 'hexplate', s: 14 }), nrow2('hexagon plate 20 mm, 18 in chain', 18, { kind: 'hexplate', s: 20 }), nrow2('hexagon plate 28 mm, 20 in chain', 20, { kind: 'hexplate', s: 28 })];
const pearlPRows = [nrow2('pearl 6 mm on a cap, 16 in chain', 16, { kind: 'pearl', r: 3 }), nrow2('pearl 8 mm on a cap, 18 in chain', 18, { kind: 'pearl', r: 4 }), nrow2('pearl 10 mm on a cap, 20 in chain', 20, { kind: 'pearl', r: 5 })];
const cubeRows = [nrow2('cube 8 mm with a stone, 16 in chain', 16, { kind: 'cube', s: 8 }), nrow2('cube 12 mm with a stone, 18 in chain', 18, { kind: 'cube', s: 12 }), nrow2('cube 16 mm with a stone, 20 in chain', 20, { kind: 'cube', s: 16 })];

// chains without a pendant
function chainsG(p) {
  const { H, path } = loopOf(p.L, p.ratio || 1.55), P2 = path.map(([x, z]) => [x, z - H / 2]); let t;
  if (p.type === 'clip') t = chainAlong(path, 0, 0, -H / 2, { pitch: p.pitch, a: p.pitch * 0.72, b: p.pitch * 0.27, r: 0.85 }, 0);
  else if (p.type === 'snake') { const pts = [], rads = []; for (let i = 0; i < P2.length; i += 1) { pts.push([P2[i][0], 0, P2[i][1]]); rads.push(m.floor(i / 2) % 2 ? p.r : p.r * 0.7); } t = TUBE(pts, rads, 6); }
  else if (p.type === 'layer') { t = []; for (const k of p.rows) { const lp = loopOf(k * IN, 1.55); t = t.concat(ballChain(lp.path.map(([x, z]) => [x, z - lp.H / 2]), 1.2, 3.2)); } }
  else if (p.type === 'strand') { t = []; for (const [i, rr] of p.strands) { const lp = loopOf(i * IN, 1.55); const pp = lp.path.map(([x, z]) => [x, z - lp.H / 2]), cum = arcs(pp), tot = cum[cum.length - 1], n = m.floor(tot / (2 * rr + 0.1)); for (let j = 0; j < n; j++) { const [x, z] = atLen(pp, cum, ((j + 0.5) * tot) / n); t = t.concat(ELL(x, 0, z, rr, rr, rr, 5, 3)); } } }
  else if (p.type === 'grad') {
    const cum = arcs(P2), tot = cum[cum.length - 1]; t = []; let s = 0; const n = p.n;
    for (let j = 0; j < n; j++) { const f = 1 - m.abs(j - (n - 1) / 2) / ((n - 1) / 2), rr = p.r0 + (p.r1 - p.r0) * f * f; const [x, z] = atLen(P2, cum, tot * 0.02 + ((j + 0.5) * tot * 0.96) / n); t = t.concat(ELL(x, 0, z, rr, rr, rr, 6, 4)); }
    t = t.concat(ballChain(P2, 0.5, 2));
  }
  else if (p.type === 'station') {
    t = chainAlong(path, 0, 0, -H / 2, { pitch: 5, a: 3.2, b: 1.4, r: 0.5 }, 0); const cum = arcs(P2), tot = cum[cum.length - 1];
    for (let j = 0; j < p.n; j++) {
      const [x, z] = atLen(P2, cum, tot / 2 + (j - (p.n - 1) / 2) * p.pitch);
      if (p.st === 'bead') t = t.concat(ELL(x, 0, z, 3.4, 3.4, 3.4, 10, 6));
      else if (p.st === 'stone') t = t.concat(TUBE([[x, 0, z], [x, -1.0, z]], [3.4, 3.4], 14), mv(frontGem(2.6, 12), x, -1.0, z));
      else t = t.concat(BOX(x - 1.2, -1.3, z - 7, x + 1.2, 1.3, z + 7), ELL(x, 0, z - 7, 1.7, 1.7, 1.7, 6, 4), ELL(x, 0, z + 7, 1.7, 1.7, 1.7, 6, 4));
    }
  }
  if (p.type !== 'strand' && p.type !== 'layer') t = t.concat(put(lobster(), 0, 0, 0, 0, 0.5));
  else t = t.concat(put(lobster(), 0, 0, 0, 0, 0.5));
  return t;
}
const chainRow = (label, inches, p) => rowOf(chainsG, label, { ...p, L: inches * IN });
const clipRows = [chainRow('paperclip links 10 mm, 16 in', 16, { type: 'clip', pitch: 10 }), chainRow('paperclip links 14 mm, 18 in', 18, { type: 'clip', pitch: 14 }), chainRow('paperclip links 18 mm, 24 in', 24, { type: 'clip', pitch: 18 })];
const snakeRows = [chainRow('round snake chain 2.4 mm, 16 in', 16, { type: 'snake', r: 1.2 }), chainRow('round snake chain 3.2 mm, 18 in', 18, { type: 'snake', r: 1.6 }), chainRow('round snake chain 4.4 mm, 20 in', 20, { type: 'snake', r: 2.2 })];
const stationRows = [chainRow('five bead stations, 16 in chain', 16, { type: 'station', st: 'bead', n: 5, pitch: 40 }), chainRow('seven collet stone stations, 18 in chain', 18, { type: 'station', st: 'stone', n: 7, pitch: 38 }), chainRow('three bar stations, 18 in chain', 18, { type: 'station', st: 'bar', n: 3, pitch: 50 })];
const strandRows = [chainRow('5 mm beads in two strands, 16 and 18 in', 16, { type: 'strand', strands: [[16, 2.5], [18, 2.5]] }), chainRow('7 mm beads in two strands, 18 and 20 in', 18, { type: 'strand', strands: [[18, 3.5], [20, 3.5]] }), chainRow('10 mm beads in two strands, 20 and 24 in', 20, { type: 'strand', strands: [[20, 5], [24, 5]] })];
const gradRows = [chainRow('graduated beads, 3 to 8 mm, 16 in', 16, { type: 'grad', n: 15, r0: 1.5, r1: 4 }), chainRow('graduated beads, 4 to 10 mm, 18 in', 18, { type: 'grad', n: 17, r0: 2, r1: 5 }), chainRow('graduated beads, 5 to 12 mm, 20 in', 20, { type: 'grad', n: 19, r0: 2.5, r1: 6 })];
const layerRows = [chainRow('two layered ball chains, 16 and 18 in', 16, { type: 'layer', rows: [16, 18] }), chainRow('three layered ball chains, 16, 18 and 20 in', 16, { type: 'layer', rows: [16, 18, 20] }), chainRow('four layered ball chains, 16 to 22 in', 16, { type: 'layer', rows: [16, 18, 20, 22] })];

// ------------------------------------------------------------------------------------------ round 8 earrings on a display card
const stud0 = (r = 2.0) => ELL(0, -1.5, 0, r, 1.2, r, 10, 6).concat(TUBE([[0, -1.5, 0], [0, 2.4, 0]], [0.55, 0.55], 8), backing(0));
function ear2(p) {
  const k = p.kind;
  if (k === 'huggie') {
    const R = p.R, rr = p.rr;
    return mv(torusXZ(R, rr, 28, 6), 0, -1.5, -R - 0.2).concat(ELL(0, -1.5, 0, rr * 1.8, rr * 1.8, rr * 1.8, 8, 5), TUBE([[0, -1.5, 0], [0, 2.4, 0]], [0.55, 0.55], 8), backing(0), TUBE([[0, -1.5, -R * 2 - 0.2], [0, -1.5, -R * 2 - 0.2 + rr]], [rr * 1.5, rr * 1.5], 8));
  }
  if (k === 'square') {
    const s = p.s, h = s / 2 + 0.7;
    return BOX(-h, -1.9, -h, h, -0.5, h).concat(mv(rotX(gemPoly(octa(s, s, s * 0.14), s * 0.5, [[0.8, 0.12 * s]], [0.3, 0.3]), m.PI / 2), 0, -1.9, 0), TUBE([[0, -0.5, 0], [0, 2.4, 0]], [0.55, 0.55], 8), backing(0));
  }
  if (k === 'jacket') {
    const R = p.R, rs = p.rs;
    return stud0(rs + 0.6).concat(mv(frontGem(rs, 12), 0, -2.2, 0), mv(arcT(R, 0.9, m.PI + 0.5, TAU - 0.5, 20, 5), 0, -1.5, -rs - R * 0.6), ELL(-R * m.cos(0.5), -1.5, -rs - R * 0.6 - R * m.sin(0.5), 1.4, 1.4, 1.4, 8, 5), ELL(R * m.cos(0.5), -1.5, -rs - R * 0.6 - R * m.sin(0.5), 1.4, 1.4, 1.4, 8, 5), TUBE([[0, -1.5, 0], [0, -1.5, -rs - R * 0.6 - R * m.sin(0.5) + 0.9]], [0.5, 0.5], 6));
  }
  if (k === 'leafdrop') {
    const L = p.len, W = L * 0.4, z0 = -4.6;
    return stud0().concat(TUBE([[0, -1.5, -1.5], [0, -1.5, -3.2]], [0.5, 0.5], 5), mv(torusYZ(1.3, 0.4, 10, 4), 0, -1.5, -3.6), prismY(lensPoly(L, W, 10).map(([x, y]) => [x, y - L / 2 + z0]), -2.0, -0.9), TUBE([[0, -2.15, z0], [0, -2.15, z0 - L]], [0.3, 0.3], 5));
  }
  if (k === 'climber') {
    const L = p.len, n = p.n, pts = [], rad = [];
    for (let i = 0; i <= 18; i++) { const u = i / 18; pts.push([0.0, -1.2 - 0.7 * m.sin(u * m.PI), -u * L - 1.0]); rad.push(0.5 + 0.45 * m.sin(u * m.PI * 0.9)); }
    let t = stud0().concat(TUBE(pts.map(([x, y, z]) => [x + 2.0 * m.sin((z / L) * m.PI * 1.1), y, z]), rad, 6));
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, z = -u * L - 1.0; t = t.concat(mv(frontGem(0.8 + 0.8 * m.sin(u * m.PI * 0.9), 8), 2.0 * m.sin((z / L) * m.PI * 1.1), -2.3, z)); }
    return t;
  }
  if (k === 'disc') {
    const R = p.R, ch = p.ch;
    return stud0().concat(chainAlong([[0, 0], [0, -ch]], 0, -1.5, -2.2, LK3, 0), mv(torusYZ(1.2, 0.4, 10, 4), 0, -1.5, -2.4 - ch), mv(rotX(TUBE([[0, 0, 0], [0, 0, 1.4]], [R, R], 28), m.PI / 2), 0, -0.8, -3.4 - ch - R), mv(rotX(torus(R * 0.82, 0.35, 28, 4), m.PI / 2), 0, -2.3, -3.4 - ch - R));
  }
  if (k === 'beadwire') {
    const r = p.r, pts = [[0, -0.9, -3], [0, -0.9, 1], [0, 0.4, 2.4], [0, 1.9, 1], [0, 1.9, -1]];
    return TUBE(pts, [0.5, 0.5, 0.5, 0.5, 0.5], 6).concat(ELL(0, -0.9, -3.4, 1.3, 1.3, 1.3, 8, 5), TUBE([[0, -0.9, -4.4], [0, -0.9, -4.4 - 2 * r - 1.4]], [0.35, 0.35], 5), ELL(0, -0.9, -4.8 - r, r, r, r, 12, 8), TUBE([[0, -0.9, -4.4 - 2 * r - 1.2], [0, -0.9, -4.4 - 2 * r - 2.2]], [0.5, 0.5], 5));
  }
  return [];
}
function earCard2(p) {
  const e = ear2(p), sp = p.sp, one = bbox(e);
  let t = cat(mv(e, -sp / 2, 0, 0), mv(e, sp / 2, 0, 0));
  const x1 = sp / 2 + one.x1 + 7, zTop = p.top ?? one.z1 + 6, zBot = one.z0 - 6, h = zTop - zBot;
  t = t.concat(BOX(-x1, 0, zBot, x1, 1.2, zTop), TUBE([[0, 1.2, zTop - h * 0.3], [0, 1.2 + h * 0.34, zBot + 0.6]], [0.7, 0.7], 6), BOX(-5, 1.2, zBot, 5, 1.2 + h * 0.34 + 0.7, zBot + 0.6));
  return t;
}
const earRows2 = (defs) => defs.map(([l, p]) => rowOf(earCard2, l, { sp: 40, ...p }));
const huggRows = earRows2([['hoop 8 mm, pair on a card', { kind: 'huggie', R: 4, rr: 0.8, sp: 30 }], ['hoop 12 mm, pair on a card', { kind: 'huggie', R: 6, rr: 1.0, sp: 34 }], ['thick hoop 16 mm, pair on a card', { kind: 'huggie', R: 8, rr: 1.5, sp: 38 }]]);
const sqRows = earRows2([['4 mm stones in square bezels, pair on a card', { kind: 'square', s: 4, sp: 30 }], ['6 mm stones in square bezels, pair on a card', { kind: 'square', s: 6, sp: 32 }], ['8 mm stones in square bezels, pair on a card', { kind: 'square', s: 8, sp: 36 }]]);
const jackRows = earRows2([['crescent jacket 14 mm, pair on a card', { kind: 'jacket', R: 7, rs: 2 }], ['crescent jacket 20 mm, pair on a card', { kind: 'jacket', R: 10, rs: 2.5 }], ['crescent jacket 28 mm, pair on a card', { kind: 'jacket', R: 14, rs: 3, sp: 46 }]]);
const leafDRows = earRows2([['leaf drop 18 mm, pair on a card', { kind: 'leafdrop', len: 18 }], ['leaf drop 28 mm, pair on a card', { kind: 'leafdrop', len: 28 }], ['leaf drop 40 mm, pair on a card', { kind: 'leafdrop', len: 40 }]]);
const climbRows = earRows2([['climber 22 mm with three stones, pair on a card', { kind: 'climber', len: 22, n: 3 }], ['climber 32 mm with five stones, pair on a card', { kind: 'climber', len: 32, n: 5 }], ['climber 44 mm with seven stones, pair on a card', { kind: 'climber', len: 44, n: 7 }]]);
const discRows = earRows2([['disc 12 mm on a chain, pair on a card', { kind: 'disc', R: 6, ch: 8 }], ['disc 16 mm on a chain, pair on a card', { kind: 'disc', R: 8, ch: 10 }], ['disc 22 mm on a chain, pair on a card', { kind: 'disc', R: 11, ch: 12, sp: 46 }]]);
const bwRows = earRows2([['wire hook with a 6 mm bead, pair on a card', { kind: 'beadwire', r: 3, top: 1.0 }], ['wire hook with an 8 mm bead, pair on a card', { kind: 'beadwire', r: 4, top: 1.0 }], ['wire hook with a 12 mm bead, pair on a card', { kind: 'beadwire', r: 6, top: 1.0 }]]);

// ------------------------------------------------------------------------------------------ round 8 bracelets (loops in the XZ plane)
function hingedG(p) {
  const R = 30, w = p.w, th = p.th; let t = [];
  const half = (a0, a1) => sweepY([[-w / 2, R], [w / 2, R], [w / 2, R + th], [-w / 2, R + th]], 0, 0, 0, 30, a0, a1);
  t = half(m.PI / 2 + 0.05, m.PI / 2 + m.PI - 0.0).concat(half(m.PI / 2 + m.PI + 0.0, m.PI / 2 + TAU - 0.05));
  t = t.concat(TUBE([[0, -w / 2 - 0.4, -R - th / 2], [0, w / 2 + 0.4, -R - th / 2]], [th * 0.85, th * 0.85], 10), BOX(-3.5, -w / 2, R - 0.3, 3.5, w / 2, R + th + 1.4), BOX(-0.6, -w / 2 - 0.5, R + th, 0.6, w / 2 + 0.5, R + th + 2.3));
  return t;
}
const hingedRows = rowsOf(hingedG, [['plain band 6 mm', { w: 6, th: 1.6, phi: 0.5 }], ['plain band 10 mm', { w: 10, th: 1.8, phi: 0.5 }], ['wide band 15 mm', { w: 15, th: 2.0, phi: 0.5 }]]);

function torqueG(p) {
  const R = 30 + p.r, a0 = m.PI / 2 + p.gap, a1 = m.PI / 2 + TAU - p.gap, pts = [], rads = [];
  for (let i = 0; i <= 80; i++) { const g = a0 + ((a1 - a0) * i) / 80; pts.push([R * m.cos(g), 0, R * m.sin(g)]); rads.push(p.r); }
  let t = TUBE(pts, rads, 8);
  for (const g of [a0, a1]) t = t.concat(ELL(R * m.cos(g), 0, R * m.sin(g), p.r * 1.7, p.r * 1.7, p.r * 1.7, 10, 6));
  return t;
}
const torqueRows = rowsOf(torqueG, [['round wire 3 mm, ball ends', { r: 1.5, gap: 0.3, phi: 0.5 }], ['round wire 4.5 mm, ball ends', { r: 2.25, gap: 0.33, phi: 0.5 }], ['round wire 6 mm, ball ends', { r: 3, gap: 0.38, phi: 0.5 }]]);

function ankletG(p) {
  const R = 36, gap = 0.1, path = Array.from({ length: 160 }, (_, i) => { const th = m.PI / 2 + gap + (i / 159) * (TAU - 2 * gap); return [R * m.cos(th), R * m.sin(th)]; });
  let t = chainAlong(path, 0, 0, 0, { pitch: 7, a: 6, b: 2.6, r: 0.8 }, 0).concat(mv(torusXZ(3.6, 0.7, 14, 4), 0, 0, R));
  const n = p.charms, cum = arcs(path), tot = cum[cum.length - 1];
  for (let j = 0; j < n; j++) {
    const [x, z] = atLen(path, cum, tot / 2 + (j - (n - 1) / 2) * 24);
    t = t.concat(TUBE([[x, 0, z], [x, 0, z - 1.8]], [0.4, 0.4], 5), ELL(x, 0, z - 1.8 - p.cr, p.cr, p.cr, p.cr, 8, 5));
  }
  return t.concat(put(lobster(), 0, 0, -6, 0, R - 1.6));
}
const ankletRows = rowsOf(ankletG, [['plain chain with a clasp, 9 in', { charms: 0, cr: 0, phi: 0.5 }], ['three ball charms, 10 in', { charms: 3, cr: 2.2, phi: 0.5 }], ['five ball charms, 11 in', { charms: 5, cr: 2.4, phi: 0.5 }]]);

function curbG(p) {
  const R = 27, path = Array.from({ length: 140 }, (_, i) => { const th = m.PI / 2 + 0.2 + (i / 139) * (TAU - 0.4); return [R * m.cos(th), R * m.sin(th)]; });
  let t = chainAlong(path, 0, 0, 0, { pitch: p.pitch, a: p.pitch * 0.85, b: p.pitch * 0.4, r: p.wr }, 0);
  return t.concat(mv(torusXZ(4.2, 0.8, 16, 5), -1.0, 0, R), TUBE([[3.2, -3, R], [3.2, 3, R]], [1.0, 1.0], 8), ELL(3.2, -3, R, 1.5, 1.5, 1.5, 8, 5), ELL(3.2, 3, R, 1.5, 1.5, 1.5, 8, 5));
}
const curbRows = rowsOf(curbG, [['fine curb links, toggle clasp', { pitch: 6, wr: 0.7, phi: 0.5 }], ['medium curb links, toggle clasp', { pitch: 8, wr: 0.95, phi: 0.5 }], ['heavy curb links, toggle clasp', { pitch: 11, wr: 1.3, phi: 0.5 }]]);

function sliderG(p) {
  const R = 29; let t = TUBE(Array.from({ length: 49 }, (_, i) => { const g = (i / 48) * TAU; return [R * m.cos(g), 0, R * m.sin(g)]; }), Array(49).fill(0.9), 6);
  const z = R;
  if (p.s === 'tube') t = t.concat(TUBE([[-5, 0, z], [5, 0, z]], [2.8, 2.8], 14), torusYZ(2.9, 0.4, 14, 4).map((q) => q.map(([x, y, zz]) => [x + 5, y, zz + z])), torusYZ(2.9, 0.4, 14, 4).map((q) => q.map(([x, y, zz]) => [x - 5, y, zz + z])));
  if (p.s === 'disc') t = t.concat(mv(rotX(TUBE([[0, 0, 0], [0, 0, 2.2]], [7, 7], 24), m.PI / 2), 0, -1.1, z - 1.0), mv(rotX(torus(5.2, 0.4, 24, 4), m.PI / 2), 0, -1.5, z - 1.0));
  if (p.s === 'stone') t = t.concat(ELL(0, 0, z, 6, 6, 6, 14, 9), ELL(0, 0, z, 6.2, 1.0, 6.2, 14, 4));
  if (p.s === 'bar') t = t.concat(BOX(-9, -2.2, z - 1.2, 9, 2.2, z + 1.2), BOX(-9, -2.2, z + 1.2, 9, -1.4, z + 1.6), BOX(-9, 1.4, z + 1.2, 9, 2.2, z + 1.6));
  return t;
}
const sliderRows = rowsOf(sliderG, [['cord with a tube slide', { s: 'tube', phi: 0.5 }], ['cord with a flat disc slide', { s: 'disc', phi: 0.5 }], ['cord with a 12 mm ball slide', { s: 'stone', phi: 0.5 }], ['cord with a flat bar slide', { s: 'bar', phi: 0.5 }]]);

function cuffStoneG(p) {
  const R = 29, w = p.w, th = 1.7, gap = 0.45, a0 = -m.PI / 2 + gap, a1 = 1.5 * m.PI - gap; let t = sweepY([[-w / 2, R], [w / 2, R], [w / 2, R + th], [-w / 2, R + th]], 0, 0, 0, 40, a0, a1);
  const rs = p.rs, rr = R + th + rs * 0.3, n = m.floor(((a1 - a0) * 0.6 * rr) / (2 * rs + 0.5)), d = (2 * rs + 0.5) / rr;
  for (let i = 0; i < n; i++) { const th0 = m.PI / 2 + (i - (n - 1) / 2) * d; t = t.concat(put(gemRound(rs, 10), 0, m.PI / 2 - th0, rr * m.cos(th0), 0, rr * m.sin(th0))); }
  return t;
}
const cuffRows = rowsOf(cuffStoneG, [['open cuff 14 mm with 3 mm stones', { w: 14, rs: 1.5, phi: 0.5 }], ['open cuff 18 mm with 4 mm stones', { w: 18, rs: 2, phi: 0.5 }], ['open cuff 24 mm with 5 mm stones', { w: 24, rs: 2.5, phi: 0.5 }]]);

function coilG(p) {
  const R = 29 + p.r, pts = [], rads = [], N = 60 * p.turns, pitch = p.pitch;
  for (let i = 0; i <= N; i++) { const g = (i / 60) * TAU; pts.push([R * m.cos(g), (i / N - 0.5) * p.turns * pitch, R * m.sin(g)]); rads.push(p.r); }
  const e0 = pts[0], e1 = pts[N];
  return TUBE(pts, rads, 6).concat(ELL(...e0, p.r * 1.9, p.r * 1.9, p.r * 1.9, 8, 5), ELL(...e1, p.r * 1.9, p.r * 1.9, p.r * 1.9, 8, 5));
}
const coilRows = rowsOf(coilG, [['two coils of 1.4 mm wire', { turns: 2, pitch: 4, r: 0.7, phi: 0.5 }], ['three coils of 2 mm wire', { turns: 3, pitch: 5, r: 1.0, phi: 0.5 }], ['five coils of 2.6 mm wire', { turns: 5, pitch: 6, r: 1.3, phi: 0.5 }]]);

// ------------------------------------------------------------------------------------------ round 8 stones, heads, watches and display pieces
function padStone(poly, depth, steps, keel) {
  const g = gemPoly(poly, depth, steps, keel), b = bbox(g), pr = m.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 2;
  return TUBE([[0, 0, 0], [0, 0, 0.8]], [pr, pr], 28).concat(mv(g, 0, 0, 0.75 - b.z0));
}
function stone2(p) {
  const L = p.L, W = p.W;
  if (p.cut === 'asscher') return padStone(octa(L, L, L * 0.17), L * 0.6, [[0.88, 0.08 * L], [0.72, 0.08 * L], [0.56, 0.08 * L]], [0.3, 0.3]);
  if (p.cut === 'radiant') return padStone(octa(L, W, W * 0.11), W * 0.62, [[0.9, 0.07 * W], [0.74, 0.09 * W], [0.55, 0.07 * W]], [0.1, 0.1]);
  if (p.cut === 'halfmoon') return padStone(Array.from({ length: 13 }, (_, i) => [(L / 2) * m.cos((i / 12) * m.PI), (L / 2) * m.sin((i / 12) * m.PI) * 1.0 - L * 0.2]), L * 0.38, [[0.84, 0.07 * L], [0.6, 0.09 * L]], [0.1, 0.1]);
  if (p.cut === 'rose') { const pad = TUBE([[0, 0, 0], [0, 0, 0.8]], [L / 2 + 2, L / 2 + 2], 28); return pad.concat(mv(TUBE([[0, 0, 0], [0, 0, 0.5]], [L / 2, L / 2], 6), 0, 0, 0.8), mv(domeG(L / 2, p.hz, 6, 3), 0, 0, 1.3)); }
  if (p.cut === 'brio') {
    const pts = [], rad = [], n = 9;
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push([0, 0, u * L]); rad.push(m.max(0.12, (W / 2) * m.pow(m.sin(m.PI * m.pow(u, 0.75)), 0.85) * (1.0 - 0.15 * u))); }
    const body = rotY(TUBE(pts, rad, 8), m.PI / 2), loop = torusXZ(W * 0.2, 0.25, 12, 4), pr = m.max(L, W) / 2 + 2;
    return TUBE([[0, 0, 0], [0, 0, 0.8]], [pr, pr], 28).concat(mv(body, -L / 2, 0, 0.8 + W / 2 - 0.2), mv(loop, L / 2 + W * 0.1, 0, 0.8 + W / 2 - 0.2));
  }
  return [];
}
const stoneRows = (defs) => defs.map(([l, p]) => rowOf(stone2, l, p));
const assRows = stoneRows([['asscher cut, 5 mm', { cut: 'asscher', L: 5 }], ['asscher cut, 7 mm', { cut: 'asscher', L: 7 }], ['asscher cut, 9 mm', { cut: 'asscher', L: 9 }]]);
const radRows = stoneRows([['radiant cut, 6 x 4 mm', { cut: 'radiant', L: 6, W: 4 }], ['radiant cut, 8 x 6 mm', { cut: 'radiant', L: 8, W: 6 }], ['radiant cut, 10 x 7 mm', { cut: 'radiant', L: 10, W: 7 }]]);
const roseRows = stoneRows([['rose cut, 5 mm', { cut: 'rose', L: 5, hz: 1.6 }], ['rose cut, 8 mm', { cut: 'rose', L: 8, hz: 2.6 }], ['rose cut, 12 mm', { cut: 'rose', L: 12, hz: 3.8 }]]);
const brioRows = stoneRows([['briolette, 8 x 5 mm', { cut: 'brio', L: 8, W: 5 }], ['briolette, 12 x 7 mm', { cut: 'brio', L: 12, W: 7 }], ['briolette, 16 x 10 mm', { cut: 'brio', L: 16, W: 10 }]]);
const hmRows = stoneRows([['half-moon, 5 mm', { cut: 'halfmoon', L: 5 }], ['half-moon, 7 mm', { cut: 'halfmoon', L: 7 }], ['half-moon, 9 mm', { cut: 'halfmoon', L: 9 }]]);

function bezelCupG(p) {
  const r = p.r, rw = r + 0.55, hc = r * 1.0, zr = 0.8 + hc; let t = TUBE([[0, 0, 0], [0, 0, 0.8]], [rw * 0.62, rw * 0.62], 24);
  t = t.concat(TUBE([[0, 0, 0.8], [0, 0, zr]], [rw * 0.66, rw], 28), torus(rw * 0.98, 0.25, 28, 4).map((q) => q.map(([x, y, z]) => [x, y, z + zr])));
  t = t.concat(mv(gemRound(r * 0.98, 16), 0, 0, zr - 0.3));
  if (p.bail) t = t.concat(mv(torusYZ(r * 0.6, 0.45, 14, 4), 0, 0, zr + r * 0.34 + r * 0.6));
  return t;
}
const bezelRows = rowsOf(bezelCupG, [['5 mm round stone, open back', { r: 2.5 }], ['7 mm round stone, open back', { r: 3.5 }], ['10 mm round stone with a hanging bail', { r: 5, bail: true }]]);

function galleryG(p) {
  const r = p.r, bh = r * 0.9 + 0.8; let t = head(gemRound(r, 16), roundClaws(r, 6), bh, m.max(0.38, r * 0.11), r, r * 0.22);
  t = t.concat(torus(r * 0.62, 0.3, 24, 4).map((q) => q.map(([x, y, z]) => [x, y, z - bh * 0.25])));
  return t;
}
const galRows = rowsOf(galleryG, [['6 mm round stone, six claws', { r: 3 }], ['8 mm round stone, six claws', { r: 4 }], ['11 mm round stone, six claws', { r: 5.5 }]]);

function pocketG(p) {
  const R = p.R; let t = TUBE([[0, 0, 0], [0, 0, 5]], [R, R], 40);
  t = t.concat(TUBE([[0, 0, 5], [0, 0, 6.2]], [R * 0.93, R * 0.9], 40), torus(R * 0.9, 0.6, 40, 5).map((q) => q.map(([x, y, z]) => [x, y, z + 6.2])), TUBE([[0, 0, 5.0], [0, 0, 5.5]], [R * 0.86, R * 0.86], 40), torus(R * 0.78, 0.3, 40, 4).map((q) => q.map(([x, y, z]) => [x, y, z + 5.6])));
  for (let i = 0; i < 12; i++) { const g = (i / 12) * TAU, rr = R * 0.72, hl = i % 3 === 0 ? 2.4 : 1.4; t = t.concat(rotZ(BOX(-0.6, rr - hl, 5.5, 0.6, rr + hl, 6.1), g)); }
  t = t.concat(BOX(-0.5, -0.5, 5.6, 0.5, R * 0.62, 6.5), BOX(-0.5, -0.5, 5.6, R * 0.46, 0.5, 6.5), TUBE([[0, 0, 5.2], [0, 0, 6.9]], [1.3, 1.3], 8));
  t = t.concat(TUBE([[0, R, 2.5], [0, R + 3.5, 2.5]], [2.6, 2.6], 12), rotY(torus(R * 0.3, 0.8, 24, 5), m.PI / 2).map((q) => q.map(([x, y, z]) => [x, y + R + 3.5 + R * 0.3, z + 2.5])));
  return t;
}
const pocketRows = rowsOf(pocketG, [['40 mm case with a bow ring', { R: 20, phi: 1.0 }], ['46 mm case with a bow ring', { R: 23, phi: 1.0 }], ['52 mm case with a bow ring', { R: 26, phi: 1.0 }]]);

function squareWatchG(p) {
  const W = p.w, H = p.w * 1.1, th = 9; let t = BOX(-W / 2, -H / 2, 0, W / 2, H / 2, th);
  t = t.concat(BOX(-W / 2 + 1.2, -H / 2 + 1.2, th, W / 2 - 1.2, H / 2 - 1.2, th + 1.0), BOX(-W / 2 + 3, -H / 2 + 3, th + 1.0, W / 2 - 3, H / 2 - 3, th + 1.4));
  for (const s of [-1, 1]) for (const e of [-1, 1]) t = t.concat(BOX(s * (W / 2 - 3.2), e * (H / 2 + 0.5), 1.8, s * (W / 2 - 0.4), e * (H / 2 + 7.5), 6.6));
  for (const e of [-1, 1]) t = t.concat(TUBE([[-W / 2 + 3.6, e * (H / 2 + 6.5), 4.2], [W / 2 - 3.6, e * (H / 2 + 6.5), 4.2]], [0.9, 0.9], 6));
  t = t.concat(TUBE([[W / 2, 0, 4.5], [W / 2 + 3, 0, 4.5]], [1.7, 1.7], 10), BOX(-0.3, -0.3, th + 1.4, 0.3, H * 0.28, th + 1.8), BOX(-0.3, -0.3, th + 1.4, W * 0.2, 0.3, th + 1.8));
  return t;
}
const sqWatchRows = rowsOf(squareWatchG, [['30 mm case with lugs and crown', { w: 30, phi: 0.95 }], ['36 mm case with lugs and crown', { w: 36, phi: 0.95 }], ['42 mm case with lugs and crown', { w: 42, phi: 0.95 }]]);

function mandrelG(p) {
  const H = p.H, r0 = p.r0, r1 = p.r1; let t = TUBE([[0, 0, 0], [0, 0, 5]], [r1 + 12, r1 + 12], 32).concat(TUBE([[0, 0, 5], [0, 0, 8]], [r1 + 6, r1 + 3], 32));
  t = t.concat(TUBE([[0, 0, 8], [0, 0, 8 + H]], [r1, r0], 36));
  const n = p.marks; for (let i = 1; i < n; i++) { const u = i / n, z = 8 + H * u, r = r1 + (r0 - r1) * u; t = t.concat(torus(r + 0.15, 0.3, 36, 4).map((q) => q.map(([x, y, zz]) => [x, y, zz + z]))); }
  return t.concat(ELL(0, 0, 8 + H + 1.2, r0, r0, 2.4, 12, 6));
}
const mandRows = rowsOf(mandrelG, [['tapered rod 8 in with size marks', { H: 203, r0: 6.4, r1: 9.6, marks: 8 }], ['tapered rod 12 in with size marks', { H: 305, r0: 6.4, r1: 11.2, marks: 14 }], ['tapered rod 14 in with size marks', { H: 356, r0: 6.0, r1: 12.4, marks: 20 }]]);

function bangleStandG(p) {
  const rs = [...p.radii].sort((a, b) => b - a), bR = (r) => sweepY([[-3.6, r], [3.6, r], [3.6, r + 2.4], [-3.6, r + 2.4]], 0, 0, 0, 32).map((q) => q.map(([x, y, z]) => [x, z, y]));
  let t = TUBE([[0, 0, 0], [0, 0, 5]], [rs[rs.length - 1] + 12, rs[rs.length - 1] + 12], 36), z = 5;
  rs.forEach((r, i) => { const h = 20; t = t.concat(TUBE([[0, 0, z], [0, 0, z + h]], [r - 0.2, r - 0.2], 32), TUBE([[0, 0, z + h], [0, 0, z + h + 1.2]], [r + 1.0, r + 1.0], 32)); const a = bR(r + 0.3).map((q) => q.map(([x, y, zz]) => [x, y, zz + z + h * 0.45])); t = t.concat(a); z += h + 1.2; });
  return t;
}
const bangleStandRows = rowsOf(bangleStandG, [['two stepped drums with bangles, 4 in', { radii: [28, 32] }], ['three stepped drums with bangles, 6 in', { radii: [26, 30, 34] }], ['four stepped drums with bangles, 8 in', { radii: [24, 28, 32, 36] }]]);

function slotBoxG(p) {
  const cols = p.cols, rows = p.rows, sw = 26, rd = 14, W = cols * sw + 12, D = rows * rd + 8, H = 22; let t = BOX(-W / 2, -D / 2, 0, W / 2, D / 2, H);
  const ring = sweepY([[-1.2, 8.8], [1.2, 8.8], [1.2, 10.2], [-1.2, 10.2]], 0, 0, 0, 24);
  for (let r = 0; r < rows; r++) {
    const y0 = -D / 2 + 4 + r * rd, top = H + r * 11; t = t.concat(BOX(-W / 2, y0 - 4, H, W / 2, y0 + rd, top));
    for (let c = 0; c < cols; c++) { const x = -W / 2 + 6 + (c + 0.5) * sw; t = t.concat(mv(ring, x, y0 + rd / 2, top + 4.5)); if (c < cols - 1) t = t.concat(BOX(x + sw / 2 - 0.5, y0 - 2, top, x + sw / 2 + 0.5, y0 + rd - 1, top + 7)); }
  }
  t = t.concat(BOX(-W / 2 - 1, -D / 2 - 0.8, 0, W / 2 + 1, -D / 2, H + 2));
  return t;
}
const slotRows = rowsOf(slotBoxG, [['six slots with rings, one row', { cols: 6, rows: 1 }], ['twelve slots with rings, two rows', { cols: 6, rows: 2 }], ['eighteen slots with rings, three rows', { cols: 6, rows: 3 }]]);

function spinnerG2(p) {
  const n = p.n, Rc = (n * 34) / TAU; let t = TUBE([[0, 0, 0], [0, 0, 5]], [60, 60], 36).concat(TUBE([[0, 0, 5], [0, 0, p.h]], [4, 4], 14), TUBE([[0, 0, p.h - 10], [0, 0, p.h]], [Rc - 1, Rc - 1], 28), TUBE([[0, 0, p.h], [0, 0, p.h + 3]], [Rc - 1, 4], 28), ELL(0, 0, p.h + 5, 4.5, 4.5, 4.5, 8, 5));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, cx = (Rc + 1.5) * m.cos(g), cy = (Rc + 1.5) * m.sin(g), px = (Rc - 1) * m.cos(g), py = (Rc - 1) * m.sin(g);
    t = t.concat(mv(rotZ(BOX(-14, -0.5, -26, 14, 0.5, 0), g - m.PI / 2), cx, cy, p.h - 1.5), TUBE([[px, py, p.h - 2], [cx, cy, p.h - 2]], [0.6, 0.6], 4));
    t = t.concat(mv(rotZ(BOX(-5, -0.9, -17, -2, 0.1, -14), g - m.PI / 2), cx, cy, p.h - 1.5), mv(rotZ(BOX(2, -0.9, -17, 5, 0.1, -14), g - m.PI / 2), cx, cy, p.h - 1.5));
  }
  return t;
}
const spinRows = rowsOf(spinnerG2, [['eight cards on a tabletop post, 14 in', { n: 8, R: 66, h: 340 }], ['twelve cards on a tabletop post, 16 in', { n: 12, R: 90, h: 400 }], ['sixteen cards on a tabletop post, 18 in', { n: 16, R: 110, h: 450 }]]);

function barStandG(p) {
  const n = p.n, H = p.h; let t = TUBE([[0, 0, 0], [0, 0, 5]], [58, 58], 36).concat(TUBE([[0, 0, 5], [0, 0, H]], [3.6, 3.6], 12), ELL(0, 0, H + 2, 5.5, 5.5, 5.5, 10, 6));
  for (let k = 0; k < n; k++) {
    const z = 40 + (k * (H - 70)) / m.max(1, n - 1), s = k % 2 ? -1 : 1, Lb = 120;
    t = t.concat(k % 2 ? TUBE([[0, -Lb / 2, z], [0, Lb / 2, z]], [11, 11], 16) : TUBE([[-Lb / 2, 0, z], [Lb / 2, 0, z]], [11, 11], 16), k % 2 ? ELL(0, -Lb / 2, z, 11.2, 1.8, 11.2, 12, 4) : ELL(-Lb / 2, 0, z, 1.8, 11.2, 11.2, 12, 4), k % 2 ? ELL(0, Lb / 2, z, 11.2, 1.8, 11.2, 12, 4) : ELL(Lb / 2, 0, z, 1.8, 11.2, 11.2, 12, 4));
    t = t.concat(TUBE([[0, 0, z - 3], [0, 0, z + 3]], [4.5, 4.5], 10));
  }
  return t;
}
const barStandRows = rowsOf(barStandG, [['two padded bars on a stem, 8 in', { n: 2, h: 200 }], ['three padded bars on a stem, 10.5 in', { n: 3, h: 266 }], ['four padded bars on a stem, 13 in', { n: 4, h: 330 }]]);

// ------------------------------------------------------------------------------------------ families
const N = (s) => () => s;
const KIND = { dshape: 'half-round', knife: 'knife-edge', court: 'comfort-fit court', bevel: 'flat with bevelled edges', concave: 'dished', step: 'flat with raised edges' };
export default [
  // ---- rings (band-type rings lean back on their rim, face-type rings 55 degrees so the stone side reads from the front)
  fam({ cat: 'jewellery/rings', title: 'Generic profiled plain band ring',
    desc: (v) => `Plain band ring leaning on its rim, ${v.w} mm wide, with a ${KIND[v.kind]} outer profile and a ${v.kind === 'court' ? 'rounded comfort-fit' : 'flat'} inside.`,
    vs: profRows, build: gbuild(profG, N('Added the band swept round the finger circle with its profile (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic milgrain edge band ring',
    desc: (v) => `Band ring leaning on its rim, ${v.w} mm wide, with a rounded face and a row of tiny beads along each edge${v.mid ? ' and one down the centre' : ''}.`,
    vs: milRows, build: gbuild(milgrainG, N('Added the band and the rows of small edge beads (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic pave-set band ring',
    desc: (v) => `Band ring leaning on its rim with small round stones set shoulder to shoulder in ${v.rows > 1 ? v.rows + ' rows' : 'a row'} ${v.span >= TAU - 0.01 ? 'all the way round' : v.span > 3.2 ? 'round three quarters of the band' : 'round the upper half'}.`,
    vs: paveRows, build: gbuild(paveG, N('Added the band and the rows of small stones (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic step-cut solitaire ring',
    desc: (v) => `Solitaire ring leaning back: a tapering band under a ${v.L === v.W ? 'square' : 'rectangular'} step-cut stone with cut corners, held by four corner claws on a gallery ring.`,
    vs: stepRows, build: gbuild(stepG, N('Added the tapered band, the stepped stone, the claws and the gallery (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic oval solitaire ring',
    desc: (v) => `Solitaire ring leaning back: a tapering band under an oval faceted stone with four claws${v.ew ? ', set across the finger (east-west)' : ''}.`,
    vs: ovalSolRows, build: gbuild(ovalSolG, N('Added the tapered band, the oval stone, four claws and the gallery (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic shared-prong half eternity ring',
    desc: (v) => `Band ring leaning on its rim with ${v.span > 4 ? 'three quarters' : 'the top half'} set with round stones, one small prong shared between each pair on both edges.`,
    vs: halfEtRows, build: gbuild(halfEtG, N('Added the band, the round stones and the shared prongs (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic tiered dome ring',
    desc: (v) => `Ring leaning back with ${v.n} stacked round tiers, each narrower than the one below and edged with a bead ring, under a round stone at the top.`,
    vs: tieredRows, build: gbuild(tieredG, N('Added the tapering band, the stacked tiers and the top stone (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic bar-set baguette ring',
    desc: (v) => `Ring leaning back: a flat band carrying ${v.n} small step-cut stones set across its width, separated by thin metal bars.`,
    vs: barSetRows, build: gbuild(barSetG, N('Added the band, the cross-set stones and the dividing bars (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic contoured notch band ring',
    desc: (v) => `Band ring leaning on its rim, ${v.w} mm at its widest, narrowing in a curved notch at the top so it sits against a stone ring.`,
    vs: contourRows, build: gbuild(contourG, N('Added the band with its curved notch (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic open torque ring with paddle ends',
    desc: (v) => `Open ring leaning on its rim: a ${v.w} mm band that stops short of closing at the top, each end finished with a flat rounded paddle.`,
    vs: paddleRows, build: gbuild(paddleG, N('Added the open band and the two paddle ends (plan and 3D).'), ringPlan) }),
  fam({ cat: 'jewellery/rings', title: 'Generic petal ring',
    desc: (v) => `Ring leaning back: a tapering band under a round plate carrying a centre stone and ${v.np} flat pointed petals, each tipped with a small stone.`,
    vs: petalRows, build: gbuild(petalG, N('Added the band, the plate, the petals and the stones (plan and 3D).'), ringPlan) }),

  // ---- necklaces
  fam({ cat: 'jewellery/necklaces', title: 'Generic anchor pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and an anchor ${v.len} mm tall: a ring, a shaft, a cross bar with ball ends and a curved fluke arm with pointed palms.`,
    vs: anchorRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the anchor (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic horseshoe pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and an open horseshoe ${v.R * 2} mm wide with ball ends and a row of small stud marks.`,
    vs: shoeRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the horseshoe (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic open circle pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and ${v.two ? 'two round wire circles linked through each other' : 'one plain open circle of round wire'} hanging from a bail.`,
    vs: circRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the wire circle or circles (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic leaf pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and a flat pointed leaf ${v.len} mm long with a raised centre vein.`,
    vs: leafRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the leaf (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic butterfly pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and a butterfly ${v.w} mm wide: two upper and two lower wings, a body and two antennae.`,
    vs: bflyRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the butterfly (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic hexagon plate pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and a flat six-sided plate with a raised inner panel and a round centre stone.`,
    vs: hexPRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the hexagon plate (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic capped pearl drop necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and one ${v.r * 2} mm pearl hanging from a cone cap and ring.`,
    vs: pearlPRows, build: gbuild(neck2, N('Added the chain, clasp, bail, cap and the pearl (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic stone-faced cube pendant necklace',
    desc: (v) => `Necklace of ${m.round(v.L / IN)} in chain links with a lobster clasp and a ${v.s} mm metal cube with a ring and a round stone set in its front face.`,
    vs: cubeRows, build: gbuild(neck2, N('Added the chain, clasp, bail and the cube with its stone (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic paperclip chain necklace',
    desc: (v) => `Chain of ${m.round(v.L / IN)} in made of long oval links ${v.pitch} mm long, alternately flat and on edge, with a lobster clasp.`,
    vs: clipRows, build: gbuild(chainsG, N('Added the long oval links and the clasp (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic segmented snake chain necklace',
    desc: (v) => `Round segmented snake chain, ${m.round(v.L / IN)} in, ${v.r * 2} mm thick, with a lobster clasp.`,
    vs: snakeRows, build: gbuild(chainsG, N('Added the segmented tube chain and the clasp (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic station chain necklace',
    desc: (v) => `Fine chain of ${m.round(v.L / IN)} in with a lobster clasp and ${v.n} ${v.st === 'bead' ? 'round bead' : v.st === 'stone' ? 'collet stone' : 'short bar'} stations spaced round the lower part.`,
    vs: stationRows, build: gbuild(chainsG, N('Added the chain, clasp and the stations (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic double strand bead necklace',
    desc: (v) => `Two strands of round beads of the same size hung from one clasp, the longer strand hanging below the shorter one.`,
    vs: strandRows, build: gbuild(chainsG, N('Added the two bead strands and the clasp (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic graduated bead necklace',
    desc: (v) => `Single strand of ${v.n} round beads growing from small at the clasp to large at the centre, on a fine thread, with a lobster clasp.`,
    vs: gradRows, build: gbuild(chainsG, N('Added the graduated beads, the thread and the clasp (plan and 3D).')) }),
  fam({ cat: 'jewellery/necklaces', title: 'Generic layered ball chain necklace',
    desc: (v) => `${v.rows.length} ball chains of different lengths hung from one clasp, one below the other.`,
    vs: layerRows, build: gbuild(chainsG, N('Added the layered ball chains and the clasp (plan and 3D).')) }),

  // ---- earrings (pairs on a standing display card) and bracelets
  fam({ cat: 'jewellery/earrings', title: 'Generic huggie hoop earrings on a display card',
    desc: (v) => `Pair of small hinged hoops ${v.R * 2} mm across, each with a hinge knuckle and a snap end, on a standing card with a prop leg.`,
    vs: huggRows, build: gbuild(earCard2, N('Added the two hoops and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic square bezel stud earrings on a display card',
    desc: (v) => `Pair of studs, each a ${v.s} mm square step-cut stone in a square bezel with a post and butterfly back, on a standing card.`,
    vs: sqRows, build: gbuild(earCard2, N('Added the two bezel studs and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic crescent ear jacket earrings on a display card',
    desc: (v) => `Pair of ear jackets, each a round stone stud with a crescent wire arc hanging below it, on a standing card.`,
    vs: jackRows, build: gbuild(earCard2, N('Added the two jackets and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic leaf drop earrings on a display card',
    desc: (v) => `Pair of earrings, each a ball stud, a short post and a flat pointed leaf ${v.len} mm long with a centre vein, on a standing card.`,
    vs: leafDRows, build: gbuild(earCard2, N('Added the two leaves and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic ear climber earrings on a display card',
    desc: (v) => `Pair of climbers, each a ball stud above a curved bar ${v.len} mm long set with ${v.n} stones growing then shrinking in size, on a standing card.`,
    vs: climbRows, build: gbuild(earCard2, N('Added the two climbers and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic hanging disc earrings on a display card',
    desc: (v) => `Pair of earrings, each a ball stud, a short chain and a flat round disc ${v.R * 2} mm across with a rim ring, on a standing card.`,
    vs: discRows, build: gbuild(earCard2, N('Added the two discs and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic bead on wire hook earrings on a display card',
    desc: (v) => `Pair of hook-wire earrings, each with a ball above a ${v.r * 2} mm round bead held by end caps, hooked over the top of a standing card.`,
    vs: bwRows, build: gbuild(earCard2, N('Added the two wire hooks and beads and the card (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic hinged oval bangle',
    desc: (v) => `Bangle of two ${v.w} mm wide half bands joined by a hinge barrel at the bottom and a box catch with a safety tongue at the top, leaning on its edge.`,
    vs: hingedRows, build: gbuild(hingedG, N('Added the two half bands, the hinge and the catch (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic open torque bangle with ball ends',
    desc: (v) => `Open bangle of ${v.r * 2} mm round wire that stops short of closing at the top, each end finished with a ball, leaning on its edge.`,
    vs: torqueRows, build: gbuild(torqueG, N('Added the open wire and the two ball ends (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic chain anklet with clasp',
    desc: (v) => v.charms ? `Fine chain anklet with a lobster clasp and ${v.charms} small ball charms hanging near the front, leaning on its edge.` : 'Fine chain anklet with a ring and a lobster clasp, leaning on its edge.',
    vs: ankletRows, build: gbuild(ankletG, N('Added the chain, the clasp and the charms (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic curb link bracelet with toggle',
    desc: (v) => `Bracelet of twisted oval curb links ${v.pitch} mm long, closed with a ring and a toggle bar, leaning on its edge.`,
    vs: curbRows, build: gbuild(curbG, N('Added the curb links and the toggle clasp (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic adjustable cord slider bracelet',
    desc: (v) => `Round cord bracelet loop that tightens through a ${v.s === 'tube' ? 'metal tube with two collars' : v.s === 'disc' ? 'flat round disc with a rim' : v.s === 'stone' ? 'round ball with a seam' : 'flat bar with raised edges'}, leaning on its edge.`,
    vs: sliderRows, build: gbuild(sliderG, N('Added the cord loop and the slide (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic open stone-row cuff bracelet',
    desc: (v) => `Open cuff ${v.w} mm wide with a gap at the bottom, set along the middle of its upper outer face with a row of round faceted stones, leaning on its edge.`,
    vs: cuffRows, build: gbuild(cuffStoneG, N('Added the open band and the row of stones (plan and 3D).')) }),
  fam({ cat: 'jewellery/earrings', title: 'Generic coil wrap bracelet',
    desc: (v) => `Bracelet of one ${v.r * 2} mm round wire wound in ${v.turns} turns round the wrist, with a ball at each end, leaning on its edge.`,
    vs: coilRows, build: gbuild(coilG, N('Added the wound wire and the two ball ends (plan and 3D).')) }),

  // ---- settings, stones, watches and display pieces
  fam({ cat: 'jewellery/settings', title: 'Generic asscher cut stone',
    desc: (v) => `Loose square step-cut stone with cut corners, ${v.L} mm across, with three crown steps and a deep pavilion, on a thin pad.`,
    vs: assRows, build: gbuild(stone2, N('Added the square stepped crown, girdle and pavilion on a pad (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic radiant cut stone',
    desc: (v) => `Loose rectangular stone with trimmed corners, ${v.L} x ${v.W} mm, with stepped crown and pavilion, on a thin pad.`,
    vs: radRows, build: gbuild(stone2, N('Added the rectangular crown, girdle and pavilion on a pad (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic rose cut stone',
    desc: (v) => `Loose flat-backed six-sided rose cut, ${v.L} mm across, with a faceted low dome, on a thin pad.`,
    vs: roseRows, build: gbuild(stone2, N('Added the flat girdle and the faceted dome on a pad (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic briolette stone',
    desc: (v) => `Loose faceted drop-shaped stone ${v.L} x ${v.W} mm lying on its side with a fine wire loop at the narrow end, on a thin pad.`,
    vs: brioRows, build: gbuild(stone2, N('Added the faceted drop, the wire loop and the pad (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic half-moon stone',
    desc: (v) => `Loose half-disc stone, ${v.L} mm across the flat edge, with stepped crown and pavilion, on a thin pad.`,
    vs: hmRows, build: gbuild(stone2, N('Added the half-moon crown, girdle and pavilion on a pad (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic open-back bezel cup setting',
    desc: (v) => `Loose bezel setting: a round base disc, a straight collar with a rolled rim and a ${v.r * 2} mm round stone seated in it${v.bail ? ', with a ring bail on top' : ''}.`,
    vs: bezelRows, build: gbuild(bezelCupG, N('Added the base, the collar, the stone and the rim (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic six-claw gallery head',
    desc: (v) => `Loose ring head for a ${v.r * 2} mm round stone: six claws, a gallery ring and a base with six spokes between them.`,
    vs: galRows, build: gbuild(galleryG, N('Added the six claws, the gallery ring, the spokes and the stone (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic pocket watch case with bow ring',
    desc: (v) => `Round pocket watch case ${v.R * 2} mm across, leaning back, with a domed crystal, twelve hour marks, two hands, a crown and a bow ring.`,
    vs: pocketRows, build: gbuild(pocketG, N('Added the case, the bezel, the dial marks, the hands, the crown and the bow (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic square watch case with lugs',
    desc: (v) => `Square wristwatch case ${v.w} mm wide, leaning back, with a bezel, a crystal, two hands, four lugs with strap bars and a crown.`,
    vs: sqWatchRows, build: gbuild(squareWatchG, N('Added the case, the bezel, the lugs, the strap bars and the crown (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic ring sizing mandrel on a stand',
    desc: (v) => `Tapered round rod standing on a stepped round base, with rings engraved along it at each size and a rounded top.`,
    vs: mandRows, build: gbuild(mandrelG, N('Added the base, the tapered rod and the size marks (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic stepped drum bangle display stand',
    desc: (v) => `Display stand: a round base and ${v.radii.length} stacked drums, biggest at the bottom, each with a lip and one bangle around it.`,
    vs: bangleStandRows, build: gbuild(bangleStandG, N('Added the base, the drums, the lips and the bangles (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic slotted foam ring display box',
    desc: (v) => `Open box with stepped foam in ${v.rows} row${v.rows > 1 ? 's' : ''}, each row cut into ${v.cols} slots with a ring standing in each, facing front, and thin dividers between the slots.`,
    vs: slotRows, build: gbuild(slotBoxG, N('Added the box, the slots and the rings (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic earring card spinner display',
    desc: (v) => `Countertop spinner: a round base, a post and a round head carrying ${v.n} earring cards on pegs all round, each with a pair of earrings.`,
    vs: spinRows, build: gbuild(spinnerG2, N('Added the base, the post, the head and the cards (plan and 3D).')) }),
  fam({ cat: 'jewellery/settings', title: 'Generic padded bar bracelet display stand',
    desc: (v) => `Display stand: a round base and a stem with ${v.n} horizontal padded bars at different heights, each turned a quarter turn from the one below, with a boss and end caps.`,
    vs: barStandRows, build: gbuild(barStandG, N('Added the base, the stem and the padded bars (plan and 3D).')) }),
];
