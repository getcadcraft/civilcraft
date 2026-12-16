/* SPDX-License-Identifier: Apache-2.0 */
/**
 * kinds.js — route kinds (0.15 MW.763): a route is a wire bundle (the default), a hose, a flat ribbon cable or a strip. DOM-free, mm, 64-bit numbers.
 *
 * A hose has an outside diameter and a smallest bend radius. A ribbon and a strip are flat bands (width, thickness, smallest bend radius): the band's wide
 * face lies on the faces the path follows, and it cannot turn in its own plane (edgewise). The path itself is route.js's: nothing here changes it.
 *
 *   cleanKind(entry) → { kind, od, width, thickness, radius } (bundle for anything unknown)
 *   turns(points, radius) → [{ index, angle (deg), fit (largest radius that fits, mm), ok }]
 *   bandFrames(points, boxes, thickness) → [{ t, w, n, on }] one per segment · edgewise(points, frames) → [{ index, angle (deg) }]
 *   bandHits(points, frames, width, boxes) → bool · bandMesh(points, frames, width, thickness) → { positions, indices }
 */
import { inflate, triBox } from './geom.js';

export const KINDS = ['bundle', 'hose', 'ribbon', 'strip'];
export const KIND_DEFAULTS = { hose: { od: 16, radius: 80 }, ribbon: { width: 40, thickness: 1, radius: 5 }, strip: { width: 12, thickness: 0.5, radius: 10 } };
export const isFlat = (k) => k === 'ribbon' || k === 'strip';
/** The smallest turn in a band's own plane that counts as a sideways bend, degrees. */
export const SIDEWAYS_MIN = 0.5;

const pos = (v, d) => (v === '' || v === null || v === undefined || !(Number(v) > 0) || !Number.isFinite(Number(v)) ? d : Number(v));
export function cleanKind(e) {
  const kind = e && KINDS.includes(e.kind) ? e.kind : 'bundle';
  if (kind === 'bundle') return { kind };
  const d = KIND_DEFAULTS[kind];
  if (kind === 'hose') return { kind, od: pos(e.od, d.od), radius: pos(e.radius, d.radius) };
  return { kind, width: pos(e.width, d.width), thickness: pos(e.thickness, d.thickness), radius: pos(e.radius, d.radius) };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : null; };
const perp = (v, t) => unit(sub(v, mul(t, dot(v, t))));
/** v turned by `angle` about the unit axis k (Rodrigues). */
const turn = (v, k, angle) => { const c = Math.cos(angle), s = Math.sin(angle); return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c))); };
const deg = (r) => (r * 180) / Math.PI;

/**
 * For each corner, the largest bend radius the straights either side leave room for: a turn θ at radius R takes R·tan(θ/2) of each straight, and two neighbouring
 * corners share the straight between them.
 */
export function turns(points, radius) {
  const n = points.length, tan = new Array(n).fill(0), ang = new Array(n).fill(0), seg = (i) => len(sub(points[i + 1], points[i]));
  for (let i = 1; i < n - 1; i++) {
    const u = unit(sub(points[i], points[i - 1])), w = unit(sub(points[i + 1], points[i]));
    if (!u || !w) continue;
    ang[i] = Math.atan2(len(cross(u, w)), dot(u, w));
    tan[i] = ang[i] < 1e-7 ? 0 : Math.tan(Math.min(ang[i], Math.PI - 1e-9) / 2);
  }
  const out = [];
  for (let i = 1; i < n - 1; i++) {
    if (!tan[i]) continue;
    const fit = Math.min(seg(i - 1) / (tan[i] + tan[i - 1]), seg(i) / (tan[i] + tan[i + 1]));
    out.push({ index: i, angle: deg(ang[i]), fit, ok: fit >= radius - 1e-9 });
  }
  return out;
}

/** The faces a segment lies on: its centre line half a thickness off a face, within that face. Returns their outward normals. */
function facesOf(p, q, boxes, half) {
  const out = [], tol = 0.02, lo = ['x0', 'y0', 'z0'], hi = ['x1', 'y1', 'z1'], mid = mul(add(p, q), 0.5);
  for (const b of boxes) for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const plane = (s > 0 ? b[hi[k]] : b[lo[k]]) + s * half;
    if (Math.abs(p[k] - plane) > tol || Math.abs(q[k] - plane) > tol) continue;
    if (![0, 1, 2].every((j) => j === k || (mid[j] >= b[lo[j]] - half - tol && mid[j] <= b[hi[j]] + half + tol))) continue;
    const n = [0, 0, 0]; n[k] = s; out.push(n);
  }
  return out;
}

/**
 * The band over one corner: from the face normal n1 and direction t1 to direction t2 (on face n2 when the next segment lies on a face). The band folds about the
 * line where the two faces meet; what is left over after that fold is a turn in its own plane. Without a face it folds about its own width, so anything out of
 * that plane is sideways. Returns { n (the normal after the corner), side (rad) }.
 */
function corner(t1, n1, t2, n2) {
  const h = n2 ? cross(n1, n2) : null;
  if (n2 && len(h) > 1e-9) {
    const carried = turn(t1, unit(h), Math.atan2(len(h), dot(n1, n2)));
    return { n: n2, side: Math.atan2(len(cross(carried, t2)), dot(carried, t2)) };
  }
  if (n2 && dot(n1, n2) > 0) return { n: n2, side: Math.atan2(len(cross(t1, t2)), dot(t1, t2)) };
  const w = unit(cross(n1, t1)), side = Math.asin(Math.max(-1, Math.min(1, Math.abs(dot(t2, w)))));
  const flat = perp(t2, w) || t1;
  const n = turn(n1, w, Math.atan2(dot(cross(t1, flat), w), dot(t1, flat)));
  return { n: n2 || perp(n, t2) || n1, side };
}

/** One frame per segment: direction t, the band's face normal n (away from the face it lies on), its width direction w, and whether it lies on a face. */
export function bandFrames(points, boxes, thickness) {
  const m = points.length - 1;
  if (m < 1) return [];
  const t = [], faces = [];
  for (let i = 0; i < m; i++) { t.push(unit(sub(points[i + 1], points[i])) || [1, 0, 0]); faces.push(facesOf(points[i], points[i + 1], boxes, thickness / 2)); }
  let first = faces.findIndex((f) => f.length);
  const n = new Array(m).fill(null);
  if (first >= 0) n[first] = faces[first][0];
  else {   // in free air: lay it so that the first bend is a flat one
    first = 0;
    const next = t.find((u) => len(cross(t[0], u)) > 1e-6);
    n[0] = (next && perp(next, t[0])) || [[0, 0, 1], [0, 1, 0], [1, 0, 0]].map((a) => ({ a, d: Math.abs(dot(a, t[0])) })).sort((u, v) => u.d - v.d).map((u) => perp(u.a, t[0]))[0];
  }
  const step = (from, to, sign) => {
    const t1 = mul(t[from], sign), t2 = mul(t[to], sign);
    const cand = faces[to].slice().sort((a, b) => dot(b, n[from]) - dot(a, n[from]));
    n[to] = corner(t1, n[from], t2, cand[0] || null).n;
  };
  for (let i = first; i + 1 < m; i++) step(i, i + 1, 1);
  for (let i = first; i > 0; i--) step(i, i - 1, -1);
  return t.map((u, i) => ({ t: u, n: n[i], w: unit(cross(n[i], u)) || [1, 0, 0], on: faces[i].length > 0 }));
}

/** The corners where a band would have to turn in its own plane. */
export function edgewise(points, frames) {
  const out = [];
  for (let i = 0; i + 1 < frames.length; i++) {
    const a = frames[i], b = frames[i + 1], side = corner(a.t, a.n, b.t, b.on ? b.n : null).side;
    if (deg(side) > SIDEWAYS_MIN) out.push({ index: i + 1, angle: deg(side) });
  }
  return out;
}

/** Does the band's width run into a part? Each segment's flat face, as two triangles, against each box (a hundredth of a mm inside it). */
export function bandHits(points, frames, width, boxes) {
  return frames.some((f, i) => {
    const o = mul(f.w, width / 2), a = sub(points[i], o), b = add(points[i], o), c = add(points[i + 1], o), d = sub(points[i + 1], o);
    return boxes.some((x) => {
      const mid = [(x.x0 + x.x1) / 2, (x.y0 + x.y1) / 2, (x.z0 + x.z1) / 2], half = [x.x1 - x.x0, x.y1 - x.y0, x.z1 - x.z0].map((v) => v / 2 - 0.01);
      return half.every((v) => v > 0) && (triBox([a, b, c], mid, half) || triBox([a, c, d], mid, half));
    });
  });
}

/** A display band: one flat box per segment (the joints are not mitred). */
export function bandMesh(points, frames, width, thickness) {
  const positions = [], indices = [];
  for (let i = 0; i < frames.length; i++) {
    const w = mul(frames[i].w, width / 2), n = mul(frames[i].n, thickness / 2), base = positions.length / 3;
    for (const c of [points[i], points[i + 1]]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) positions.push(...add(add(c, mul(w, a)), mul(n, b)));
    for (let s = 0; s < 4; s++) { const x = (s + 1) % 4; indices.push(base + s, base + x, base + 4 + s, base + x, base + 4 + x, base + 4 + s); }
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2, base + 4, base + 5, base + 6, base + 4, base + 6, base + 7);
  }
  return { positions, indices };
}

/** Is a point within `r` of a box (an end that stands on a face)? */
export const insideInflated = (p, boxes, r) => boxes.some((b) => { const x = inflate(b, r); return p[0] > x.x0 + 1e-9 && p[0] < x.x1 - 1e-9 && p[1] > x.y0 + 1e-9 && p[1] < x.y1 - 1e-9 && p[2] > x.z0 + 1e-9 && p[2] < x.z1 - 1e-9; });
