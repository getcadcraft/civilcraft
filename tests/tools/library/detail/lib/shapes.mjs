/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shapes.mjs: the shared shape kit for family builders (tools/library/detail/families), taken from the three crafted builders
 * (refrigerator-24, storefront-door-pair, crafted-wingback). Units mm, z up, plan front at -Y, back at y = 0.
 * Every solid is closed with shared vertices and is turned outward by its own volume, so a part passes the gate's watertight check.
 * No booleans: an object is many separate closed solids. Coordinates are rounded to 0.1 mm (smaller files) as each solid is added.
 * Default segment counts follow level.mjs; write your own as seg(16) so a later, finer round only needs the cap changed.
 *
 *   const m = new Mesh();
 *   const door = m.part('door', '#f4f6f8');
 *   door.rbox(x0, y0, z0, x1, y1, z1, r, seg)          box with every edge rounded
 *   door.box(x0, y0, z0, x1, y1, z1)                    sharp box (hidden faces only; real exposed edges are rounded)
 *   door.cyl([x,y,z], [x,y,z], r0, r1 = r0, seg, fillet) round bar / cone between two points, ends filleted when fillet > 0
 *   door.extrude([[a,b]...], 'x'|'y'|'z', t0, t1)       simple polygon (may be concave); a,b = (y,z) for 'x', (x,z) for 'y', (x,y) for 'z'
 *   door.revolve([[z,r]...], cx, cy, seg)               turned part about a vertical axis
 *   door.loft([loop3d, ...])                            equal-length loops, capped
 *   door.sweep([[x,y,z]...], r, seg, closed)            tube along a path (welt, rail, hose, wire handle)
 *   door.frame([[out,y]...], {x0,x1,z0,z1})             mitred profile around a rectangle in the XZ plane (frames, gaskets, bezels)
 *   door.pad(loopFn, z0, z1, rBottom, rTop, crown)      upholstered slab; loopFn(inset) -> [[x,y]...]
 *   rrect(x0, y0, x1, y1, r, seg) · superEllipse(cx, cy, a, b, power, n)   2D loops
 *   const p = new Plan();  p.line / poly / rect / rrect / circle / arc / swing   layers EQUIP, EQUIP-DETAIL, EQUIP-HIDDEN, EQUIP-SWING
 */
import { seg as S } from './level.mjs';
export { seg } from './level.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const volume = (V, F) => F.reduce((s, [a, b, c]) => s + dot(V[a], cross(V[b], V[c])) / 6, 0);

/* ------------------------------------------------------------------ 2D loops */
/** CCW rounded rectangle. */
export function rrect(x0, y0, x1, y1, r, seg = S(4, 1)) {
  r = Math.max(0.02, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  const o = [];
  for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]]) {
    for (let s = 0; s <= seg; s++) { const a = ((a0 + (90 * s) / seg) * Math.PI) / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  }
  return o;
}
export function superEllipse(cx, cy, a, b, power = 4, n = S(48, 8)) {
  const o = [], e = 2 / power;
  for (let i = 0; i < n; i++) { const t = (2 * Math.PI * i) / n, c = Math.cos(t), s = Math.sin(t); o.push([cx + a * Math.sign(c) * Math.abs(c) ** e, cy + b * Math.sign(s) * Math.abs(s) ** e]); }
  return o;
}
const area2 = (p) => p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0);
function earClip(poly) {
  const idx = poly.map((_, i) => i), out = [];
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const inTri = (p, a, b, c) => cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9;
  let guard = 0;
  while (idx.length > 3 && guard++ < 20000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(poly[a], poly[b], poly[c]) <= 1e-9) continue;
      if (idx.some((j) => j !== a && j !== b && j !== c && inTri(poly[j], poly[a], poly[b], poly[c]))) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

/* ------------------------------------------------------------------ solids: {V:[[x,y,z]], F:[[a,b,c]]} */
export function loft(loops, { closeLoop = false, caps = true } = {}) {
  const V = [], F = [], n = loops[0].length;
  for (const L of loops) for (const p of L) V.push(p);
  const m = closeLoop ? loops.length : loops.length - 1;
  for (let k = 0; k < m; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = ((k + 1) % loops.length) * n + j, d = ((k + 1) % loops.length) * n + i;
    F.push([a, b, c], [a, c, d]);
  }
  if (!closeLoop && caps) for (const [k, rev] of [[0, true], [loops.length - 1, false]]) {
    const c = [0, 0, 0]; for (const p of loops[k]) for (let q = 0; q < 3; q++) c[q] += p[q] / n;
    const ci = V.push(c) - 1;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push(rev ? [ci, k * n + j, k * n + i] : [ci, k * n + i, k * n + j]); }
  }
  return { V, F };
}
export function box(x0, y0, z0, x1, y1, z1) {
  return loft([[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]]);
}
export function rbox(x0, y0, z0, x1, y1, z1, r = 4, seg = S(2, 1)) {
  r = Math.min(r, (x1 - x0) / 2 - 0.05, (y1 - y0) / 2 - 0.05, (z1 - z0) / 2 - 0.05);
  if (!(r > 0.05)) return box(x0, y0, z0, x1, y1, z1);
  const layers = [];
  const at = (j, z) => { const ins = r * (1 - Math.sin((j / seg) * Math.PI / 2)); return rrect(x0 + ins, y0 + ins, x1 - ins, y1 - ins, Math.max(r - ins, 0.05), seg).map(([x, y]) => [x, y, z]); };
  const dz = (j) => r * (1 - Math.cos((j / seg) * Math.PI / 2));
  for (let j = 0; j <= seg; j++) layers.push(at(j, z0 + dz(j)));
  for (let j = seg; j >= 0; j--) layers.push(at(j, z1 - dz(j)));
  return loft(layers);
}
export function cyl(p0, p1, r0, r1 = r0, seg = S(16, 6), fillet = 0, fs = S(2, 1)) {
  const ax = sub(p1, p0), L = Math.hypot(...ax), u = unit(ax);
  const e1 = unit(cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross(u, e1);
  const ring = (s, rad) => Array.from({ length: seg }, (_, i) => { const a = (2 * Math.PI * i) / seg; return [0, 1, 2].map((q) => p0[q] + u[q] * s + rad * (Math.cos(a) * e1[q] + Math.sin(a) * e2[q])); });
  const layers = [];
  if (fillet > 0) {
    const f = Math.min(fillet, r0 * 0.9, r1 * 0.9, L / 2.1);
    for (let j = 0; j <= fs; j++) { const t = (j / fs) * Math.PI / 2; layers.push(ring(f * (1 - Math.cos(t)), r0 - f * (1 - Math.sin(t)))); }
    for (let j = fs; j >= 0; j--) { const t = (j / fs) * Math.PI / 2; layers.push(ring(L - f * (1 - Math.cos(t)), r1 - f * (1 - Math.sin(t)))); }
  } else layers.push(ring(0, Math.max(r0, 0.05)), ring(L, Math.max(r1, 0.05)));
  return loft(layers);
}
export function extrude(poly, axis, t0, t1) {
  if (area2(poly) < 0) poly = [...poly].reverse();
  const fn = axis === 'x' ? (a, b, t) => [t, a, b] : axis === 'y' ? (a, b, t) => [a, t, b] : (a, b, t) => [a, b, t];
  const n = poly.length, V = [...poly.map(([a, b]) => fn(a, b, t0)), ...poly.map(([a, b]) => fn(a, b, t1))], F = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([i, j, n + j], [i, n + j, n + i]); }
  for (const [a, b, c] of earClip(poly)) F.push([a, c, b], [n + a, n + b, n + c]);
  return { V, F };
}
export function revolve(profile, cx, cy, seg = S(24, 8)) {
  return loft(profile.map(([z, r]) => Array.from({ length: seg }, (_, i) => { const a = (2 * Math.PI * i) / seg; return [cx + Math.max(r, 0.05) * Math.cos(a), cy + Math.max(r, 0.05) * Math.sin(a), z]; })));
}
export function sweep(path, r, seg = S(8, 5), closed = false) {
  const n = path.length;
  const T = path.map((_, i) => unit(sub(path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], path[closed ? (i + n - 1) % n : Math.max(0, i - 1)])));
  let N = unit(cross(T[0], Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const loops = path.map((p, i) => {
    const d = dot(N, T[i]); N = unit([N[0] - T[i][0] * d, N[1] - T[i][1] * d, N[2] - T[i][2] * d]);
    const B = cross(T[i], N);
    return Array.from({ length: seg }, (_, j) => { const a = (2 * Math.PI * j) / seg; return [0, 1, 2].map((q) => p[q] + r * (Math.cos(a) * N[q] + Math.sin(a) * B[q])); });
  });
  return loft(loops, { closeLoop: closed });
}
/** profile [[out, y]]: `out` = offset outward from the opening, y = depth coordinate. */
export function frame(profile, { x0, x1, z0, z1 }) {
  return loft(profile.map(([u, y]) => [[x0 - u, y, z0 - u], [x1 + u, y, z0 - u], [x1 + u, y, z1 + u], [x0 - u, y, z1 + u]]), { closeLoop: true });
}
export function pad(loopFn, z0, z1, rb = 20, rt = 20, crown = 0, fs = S(4, 2), topRings = S(6, 3)) {
  const loops = [];
  for (let i = 0; i <= fs; i++) { const a = (Math.PI / 2) * i / fs; loops.push(loopFn(rb * (1 - Math.sin(a))).map(([x, y]) => [x, y, z0 + rb * (1 - Math.cos(a))])); }
  for (let i = fs; i >= 0; i--) { const a = (Math.PI / 2) * i / fs; loops.push(loopFn(rt * (1 - Math.sin(a))).map(([x, y]) => [x, y, z1 - rt * (1 - Math.cos(a))])); }
  if (crown) {
    const base = loopFn(rt), c = base.reduce((s, q) => [s[0] + q[0] / base.length, s[1] + q[1] / base.length], [0, 0]);
    for (let i = 1; i < topRings; i++) { const s = 1 - i / topRings; loops.push(base.map(([x, y]) => [c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s, z1 + crown * (1 - s * s)])); }
  }
  return loft(loops);
}

/* ------------------------------------------------------------------ parts and mesh */
export class Part {
  constructor(name, color) { this.name = name; this.color = color; this.V = []; this.F = []; }
  add({ V, F }) {
    const seen = new Map(), at = [], W = [];
    for (const v of V) {
      const p = v.map((c) => Math.round(c * 10) / 10 || 0), k = p.join(',');
      if (!seen.has(k)) seen.set(k, W.push(p) - 1);
      at.push(seen.get(k));
    }
    V = W;
    F = F.map((f) => f.map((i) => at[i])).filter(([a, b, c]) => a !== b && b !== c && a !== c);
    if (volume(V, F) < 0) F = F.map(([a, b, c]) => [a, c, b]);
    const o = this.V.length;
    for (const v of V) this.V.push(v);
    for (const f of F) this.F.push([f[0] + o, f[1] + o, f[2] + o]);
    return this;
  }
  box(...a) { return this.add(box(...a)); }
  rbox(...a) { return this.add(rbox(...a)); }
  cyl(...a) { return this.add(cyl(...a)); }
  extrude(...a) { return this.add(extrude(...a)); }
  revolve(...a) { return this.add(revolve(...a)); }
  loft(...a) { return this.add(loft(...a)); }
  sweep(...a) { return this.add(sweep(...a)); }
  frame(...a) { return this.add(frame(...a)); }
  pad(...a) { return this.add(pad(...a)); }
}
export class Mesh {
  constructor() { this.parts = []; }
  part(name, color = '#c8ccd0') { const p = new Part(name, color); this.parts.push(p); return p; }
  /** → {body, parts: [{name, color, tri0, tri1}]} */
  build() {
    const positions = [], indices = [], parts = [];
    for (const p of this.parts) {
      const o = positions.length / 3, tri0 = indices.length / 3;
      for (const v of p.V) positions.push(v[0], v[1], v[2]);
      for (const f of p.F) indices.push(f[0] + o, f[1] + o, f[2] + o);
      parts.push({ name: p.name, color: p.color, tri0, tri1: indices.length / 3 });
    }
    return { body: { type: 'mesh', positions, indices }, parts };
  }
}

/* ------------------------------------------------------------------ plan symbol */
export class Plan {
  constructor() { this.E = []; }
  #push(e) { this.E.push(e); return this; }
  line(x1, y1, x2, y2, layer = 'EQUIP') { return this.#push({ type: 'line', layer, color: null, x1: R2(x1), y1: R2(y1), x2: R2(x2), y2: R2(y2) }); }
  /** pts [[x, y] or [x, y, bulge]] */
  poly(pts, layer = 'EQUIP', closed = true) { return this.#push({ type: 'poly', layer, color: null, closed, pts: pts.map(([x, y, b]) => (b === undefined ? [R2(x), R2(y)] : [R2(x), R2(y), b])) }); }
  rect(x0, y0, x1, y1, layer = 'EQUIP') { return this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], layer); }
  rrect(x0, y0, x1, y1, r, layer = 'EQUIP') {
    const b = Math.tan(Math.PI / 8);
    r = Math.max(0.1, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
    return this.poly([[x0 + r, y0, 0], [x1 - r, y0, b], [x1, y0 + r, 0], [x1, y1 - r, b], [x1 - r, y1, 0], [x0 + r, y1, b], [x0, y1 - r, 0], [x0, y0 + r, b]], layer);
  }
  circle(x, y, r, layer = 'EQUIP') { return this.#push({ type: 'circle', layer, color: null, x: R2(x), y: R2(y), r: R2(r) }); }
  arc(x, y, r, a0, a1, layer = 'EQUIP') { return this.#push({ type: 'arc', layer, color: null, x: R2(x), y: R2(y), r: R2(r), a0, a1 }); }
  /** A door leaf open 90 degrees toward -Y with its arc. hinge (hx, hy), leaf width w, thickness t, side 'left' | 'right'. */
  swing(hx, hy, w, t, side = 'left') {
    const s = side === 'left' ? 1 : -1;
    this.arc(hx, hy, w, side === 'left' ? 270 : 180, side === 'left' ? 360 : 270, 'EQUIP-SWING');
    return this.rect(Math.min(hx, hx + s * t), hy - w, Math.max(hx, hx + s * t), hy, 'EQUIP-SWING');
  }
  build() {
    const color = { EQUIP: 7, 'EQUIP-DETAIL': 8, 'EQUIP-HIDDEN': 8, 'EQUIP-SWING': 8 };
    return { layers: [...new Set(this.E.map((e) => e.layer))].map((name) => ({ name, color: color[name] ?? 8 })), entities: this.E };
  }
}
function R2(v) { return Math.round(v * 10) / 10 || 0; }
