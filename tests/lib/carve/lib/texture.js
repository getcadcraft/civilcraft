/* SPDX-License-Identifier: Apache-2.0 */
/**
 * texture.js — a pattern of tool marks inside an outline (lib/carve). DOM-free. Millimetres. Our own design.
 *   texture(loops, { pattern, depth, spacing, angle, irregularity, seed, tool, center, segment, maxPoints }) → { ops, stats }
 *     loops   = closed outlines [[x, y]…]; a point is inside when it lies in an odd number of them, so a loop inside a loop is an island
 *     pattern = 'waves' | 'scallops' | 'hammered' | 'crosshatch' | 'ripples'
 *     depth   = the largest depth (mm, default 1): the deepest point of the paths is exactly this
 *     spacing = mm between lines / rows / dimples / rings (default 8); angle = degrees (waves, scallops, crosshatch: the second set is 90° from it, or `cross`)
 *     irregularity = 0 to 100 %; seed = integer: the same numbers and seed give the same paths on every machine (own small generator, never Math.random)
 *     tool    = { type: 'ball', dia } | { type: 'v', angle }; the margin to the outline is the bit's radius at the largest depth
 *     center  = [x, y] of the ripples (default the middle of the outline's box)
 *   Errors are codes: carve.err.noshape, carve.err.texture.spacing, carve.err.texture.pattern, carve.err.texture.empty, carve.err.texture.big (params n, max).
 *   stats: { depth, margin, paths, points, length, pattern }, warn: [{ key, n }] when the program is long.
 */
import { orderPaths, pathLength, bounds } from './geom.js';

export const PATTERNS = ['waves', 'scallops', 'hammered', 'crosshatch', 'ripples'];
export const TEXTURE_DEFAULTS = { pattern: 'waves', depth: 1, spacing: 8, angle: 0, irregularity: 30, seed: 1, tool: { type: 'ball', dia: 6 }, segment: 0.8, maxPoints: 1500000, warnPoints: 250000, overlap: 0.2 };

/** mulberry32-style generator: seed → () => [0, 1). Integer maths only, so it is the same everywhere. */
export function rng(seed) {
  let a = (Math.floor(Number(seed)) || 0) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const fail = (key, params) => { throw Object.assign(new Error(key), { key, ...(params ? { params } : {}) }); };

/** The point's distance to the nearest edge of the loops. */
function edgeDist(loops, x, y) {
  let best = Infinity;
  for (const l of loops) for (let i = 0, n = l.length; i < n; i++) {
    const a = l[i], b = l[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    let t = L2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
    if (d < best) best = d;
  }
  return best;
}
function inside(loops, x, y) {
  let c = false;
  for (const l of loops) for (let i = 0, n = l.length, j = n - 1; i < n; j = i++) {
    const a = l[i], b = l[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

export function texture(loopsIn, o = {}) {
  const D = TEXTURE_DEFAULTS, num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const loops = (loopsIn || []).filter((l) => Array.isArray(l) && l.length >= 3);
  if (!loops.length) fail('carve.err.noshape');
  const pattern = o.pattern === undefined ? D.pattern : PATTERNS.includes(o.pattern) ? o.pattern : fail('carve.err.texture.pattern');
  const depth = num(o.depth, D.depth) > 0 ? num(o.depth, D.depth) : D.depth;
  const spacing = num(o.spacing, D.spacing);
  if (!(spacing >= 0.2)) fail('carve.err.texture.spacing');
  const irr = Math.max(0, Math.min(100, num(o.irregularity, D.irregularity))) / 100;
  const seed = Math.floor(num(o.seed, D.seed)), rnd = rng(seed);
  const ang = (num(o.angle, D.angle) * Math.PI) / 180;
  const tool = o.tool && o.tool.type ? o.tool : D.tool;
  const margin = (tool.type === 'v' ? depth * Math.tan((num(tool.angle, 60) * Math.PI) / 360) : num(tool.dia, 6) / 2) + 1e-6;
  const seg = Math.max(0.05, num(o.segment, D.segment)), overlap = Math.max(0, Math.min(0.8, num(o.overlap, D.overlap)));
  const maxPoints = num(o.maxPoints, D.maxPoints);
  const bb = bounds(loops), cx0 = (bb.x0 + bb.x1) / 2, cy0 = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) / 2 + 1;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const rot = (u, v) => [cx0 + u * ca - v * sa, cy0 + u * sa + v * ca];   // pattern space (u along the angle, v across) → drawing

  // raw paths: pts [[x, y, f]] where f is the share (0 to 1) of the largest depth; clipped afterwards
  const raw = [];
  let estimate = 0;
  const count = (len) => { estimate += len / seg + 2; if (estimate > maxPoints) fail('carve.err.texture.big', { n: Math.round(estimate), max: maxPoints }); };
  const line = (v, u0, u1, fn, tag) => {   // a line across at v, from u0 to u1, with f = fn(u)
    const n = Math.max(2, Math.ceil((u1 - u0) / seg)), pts = [];
    count(u1 - u0);
    for (let k = 0; k <= n; k++) { const u = u0 + ((u1 - u0) * k) / n, p = rot(u, v); pts.push([p[0], p[1], fn(u)]); }
    raw.push({ pts, tag });
  };
  if (pattern === 'waves') {
    for (let v = -R; v <= R; v += spacing) {
      const wv = Math.max(spacing * 2, 24) * (1 + irr * (rnd() - 0.5)), ph = rnd() * 2 * Math.PI, amp = 1 - irr * 0.5 * rnd();
      line(v, -R, R, (u) => amp * (0.15 + 0.85 * (0.5 + 0.5 * Math.sin((2 * Math.PI * u) / wv + ph))), 'w');
    }
  } else if (pattern === 'crosshatch') {
    for (const [a2, tag] of [[0, 'a'], [Math.PI / 2, 'b']]) {
      const c2 = Math.cos(a2), s2 = Math.sin(a2);
      for (let v = -R; v <= R; v += spacing) {
        const n = Math.max(2, Math.ceil((2 * R) / seg)), pts = [];
        count(2 * R);
        for (let k = 0; k <= n; k++) { const u = -R + (2 * R * k) / n, uu = u * c2 - v * s2, vv = u * s2 + v * c2, p = rot(uu, vv); pts.push([p[0], p[1], 1]); }
        raw.push({ pts, tag });
      }
    }
  } else if (pattern === 'scallops') {
    const L = spacing, adv = L * (1 - overlap);
    let row = 0;
    for (let v = -R; v <= R; v += spacing, row++) {
      const off = row % 2 ? adv / 2 : 0;
      for (let u = -R + off; u < R; u += adv) {
        const len = L * (1 + irr * 0.3 * (rnd() - 0.5)), f = 1 - irr * 0.4 * rnd(), n = Math.max(4, Math.ceil(len / seg)), pts = [];
        count(len);
        for (let k = 0; k <= n; k++) { const q = k / n, p = rot(u + len * q, v); pts.push([p[0], p[1], f * Math.sin(Math.PI * q)]); }
        raw.push({ pts, tag: 's' });
      }
    }
  } else if (pattern === 'hammered') {
    // seeded dart throwing with a smallest spacing; the number of tries is bounded
    const min = spacing, cell = min / Math.SQRT2, gw = Math.ceil((bb.x1 - bb.x0) / cell) + 1, gh = Math.ceil((bb.y1 - bb.y0) / cell) + 1, grid = new Map(), dots = [];
    const target = Math.ceil(((bb.x1 - bb.x0) * (bb.y1 - bb.y0)) / (min * min) * 1.1), tries = Math.min(40 * target + 100, 4e6);
    if (gw * gh > 2e7) fail('carve.err.texture.big', { n: gw * gh, max: 2e7 });
    const rr = ((tool.type === 'ball' ? num(tool.dia, 6) : 2 * depth * Math.tan((num(tool.angle, 60) * Math.PI) / 360)) / 2);
    for (let t = 0; t < tries && dots.length < target; t++) {
      const x = bb.x0 + rnd() * (bb.x1 - bb.x0), y = bb.y0 + rnd() * (bb.y1 - bb.y0), gx = Math.floor((x - bb.x0) / cell), gy = Math.floor((y - bb.y0) / cell);
      let clash = false;
      for (let j = gy - 2; j <= gy + 2 && !clash; j++) for (let i = gx - 2; i <= gx + 2 && !clash; i++) { const d = grid.get(j * gw + i); if (d && Math.hypot(d[0] - x, d[1] - y) < min) clash = true; }
      if (clash) continue;
      const dot = [x, y]; grid.set(gy * gw + gx, dot); dots.push(dot);
    }
    const ring = Math.min(0.5 * rr, 0.4 * spacing);
    for (const [x, y] of dots) {
      const f = 1 - irr * 0.5 * rnd(), pts = [];
      count(2 * Math.PI * ring + seg);
      for (let k = 0; k <= 8; k++) { const a = (2 * Math.PI * k) / 8; pts.push([x + ring * Math.cos(a), y + ring * Math.sin(a), f * Math.sin(Math.PI * k / 8)]); }
      raw.push({ pts, tag: 'h' });
    }
  } else {   // ripples
    const c = Array.isArray(o.center) && Number.isFinite(Number(o.center[0])) && Number.isFinite(Number(o.center[1])) ? [Number(o.center[0]), Number(o.center[1])] : [cx0, cy0];
    let far = 0; for (const l of loops) for (const p of l) far = Math.max(far, Math.hypot(p[0] - c[0], p[1] - c[1]));
    far = Math.max(far, spacing);
    for (let r = spacing; r <= far + spacing; r += spacing) {
      const n = Math.max(12, Math.ceil((2 * Math.PI * r) / seg)), ph = rnd() * 2 * Math.PI, w = irr * 0.3 * spacing, k2 = 2 + Math.floor(rnd() * 3), pts = [];
      count(2 * Math.PI * r);
      const fade = Math.max(0.12, 1 - r / (far + spacing)) * (1 - irr * 0.3 * rnd());
      for (let k = 0; k <= n; k++) { const a = (2 * Math.PI * k) / n, rr = r + w * Math.sin(k2 * a + ph); pts.push([c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), fade]); }
      raw.push({ pts, tag: 'r' });
    }
  }

  // clip: keep the runs of points that are inside the outline with the margin; a run is cut where one point fails
  const out = [];
  for (const p of raw) {
    let run = [];
    const flush = () => { if (run.length >= (p.tag === 'h' ? 9 : 2)) out.push(run); run = []; };
    for (const q of p.pts) { if (inside(loops, q[0], q[1]) && edgeDist(loops, q[0], q[1]) >= margin) run.push(q); else flush(); }
    flush();
  }
  if (!out.length) fail('carve.err.texture.empty');
  // the deepest point is the depth typed: scale the shares so the largest is exactly 1
  let top = 0; for (const p of out) for (const q of p) if (q[2] > top) top = q[2];
  if (!(top > 0)) fail('carve.err.texture.empty');
  const fix = (v) => Math.round(v * 1e4) / 1e4;
  const paths = out.map((p) => p.map((q) => [fix(q[0]), fix(q[1]), -fix((depth * q[2]) / top)]));
  const ordered = orderPaths(paths, [bb.x0, bb.y0]);
  // orderPaths may reverse a path; the dimples and scoops are symmetric, waves and rings need no direction
  const pts = ordered.reduce((s, p) => s + p.length, 0);
  const warn = pts > (num(o.warnPoints, D.warnPoints)) ? [{ key: 'carve.warn.texture.long', n: pts }] : [];
  return { ops: [{ id: 'texture', tool, paths: ordered }], warn, stats: { depth, margin, paths: ordered.length, points: pts, length: ordered.reduce((s, p) => s + pathLength(p), 0), pattern, seed } };
}
