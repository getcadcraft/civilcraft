/* SPDX-License-Identifier: Apache-2.0 */
/**
 * guards.js — guards and handrails for the raised floors, sunk areas, steps and ramps of the dome generator (0.12 DOME.13, lane ramps2). Host-free, DOM-free;
 * millimetres; plain `for` loops in the numeric code.
 *
 * NOTHING HERE IS A CODE VALUE. Guard heights and the drop that needs a guard differ by code and by use; every figure is the person's. A box left empty
 * has a STARTING FIGURE labelled "not from a standard" (`from.<field> = 'start'`) for everything except the heights: with no guard height typed no guard is
 * drawn, and with no handrail height typed no handrail is drawn (the panel says so in a line).
 *
 * INPUT (raw.guards): height (guard, mm above the walking surface), handrail (mm), drop (the fall that needs a guard, mm), spacing (post spacing, mm),
 * infill ('rail' = posts and rails, 'panel' = a solid panel with a top rail), postSize, railSize (square sections, mm), rails (how many rails between posts),
 * panel (panel thickness, mm).
 *
 * WHAT IS BUILT. A run is a 3D line that the guard follows (the walking surface at the guard's own position, already moved in from the edge by the callers so that
 * the guard stands on the deck): posts at equal steps no further apart than `spacing` (ends included), rails swept along the line (a closed mesh each: a square
 * section with the corners mitred, vertical sides), or a panel and a top rail. Every piece is a closed triangle mesh; the element is an IfcRailing, predefined
 * GUARDRAIL or HANDRAIL, with its length and its post count in the quantities.
 */
import { meshCheck } from './surface.js';
import { el } from './build.js';

export const GUARD_START = { drop: 600, spacing: 1200, postSize: 50, railSize: 40, rails: 3, panel: 20, infill: 'rail' };
export const GUARD_LIMITS = { height: [300, 2500], handrail: [300, 2500], drop: [0, 5000], spacing: [150, 5000], postSize: [10, 300], railSize: [10, 200], rails: [1, 8], panel: [5, 200] };
export const INFILLS = ['rail', 'panel'];
const COLOR = { guard: '#5a5f66', hand: '#7a6a55' };
const empty = (v) => v === undefined || v === null || v === '';

/** → { height, handrail, drop, spacing, infill, postSize, railSize, rails, panel, guard (bool), hand (bool), from: { field: 'yours' | 'start' }, problems: [{ field, why, part, lo, hi }] }. Never throws. */
export function cleanGuardInput(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}, problems = [], from = {}, out = { problems, from };
  const num = (k, start) => {
    const v = src[k];
    if (empty(v)) { from[k] = start === undefined ? 'none' : 'start'; return start === undefined ? 0 : start; }
    const x = Number(v), lim = GUARD_LIMITS[k];
    if (!Number.isFinite(x) || x < lim[0] || x > lim[1]) { problems.push({ field: 'guards', why: 'guardrange', part: k, lo: lim[0], hi: lim[1] }); from[k] = start === undefined ? 'none' : 'start'; return start === undefined ? 0 : start; }
    from[k] = 'yours'; return x;
  };
  out.height = num('height'); out.handrail = num('handrail');
  out.drop = num('drop', GUARD_START.drop); out.spacing = num('spacing', GUARD_START.spacing);
  out.postSize = num('postSize', GUARD_START.postSize); out.railSize = num('railSize', GUARD_START.railSize);
  out.rails = Math.round(num('rails', GUARD_START.rails)); out.panel = num('panel', GUARD_START.panel);
  out.infill = INFILLS.includes(src.infill) ? src.infill : GUARD_START.infill; from.infill = INFILLS.includes(src.infill) ? 'yours' : 'start';
  out.guard = out.height > 0; out.hand = out.handrail > 0;
  out.any = out.guard || out.hand;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- polylines
const dist3 = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
/** Length of a 3D polyline. */
export function lineLength(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += dist3(pts[i - 1], pts[i]); return s; }
/** Douglas-Peucker on a 3D polyline: keeps the ends and every point further than `tol` mm from the chord. */
export function decimate(pts, tol = 1) {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = 1; keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], L2 = dx * dx + dy * dy + dz * dz;
    let worst = -1, wi = -1;
    for (let i = a + 1; i < b; i++) {
      const P = pts[i], px = P[0] - A[0], py = P[1] - A[1], pz = P[2] - A[2];
      const t = L2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / L2)) : 0;
      const ex = px - t * dx, ey = py - t * dy, ez = pz - t * dz, d2 = ex * ex + ey * ey + ez * ez;
      if (d2 > worst) { worst = d2; wi = i; }
    }
    if (worst > tol * tol) { keep[wi] = 1; stack.push([a, wi], [wi, b]); }
  }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}
/** Drop points closer than `eps` to the one before. */
function dedupe(pts, eps = 0.5) { const out = []; for (const p of pts) if (!out.length || dist3(out[out.length - 1], p) > eps) out.push(p); return out; }
/** The point at arc length s along a 3D polyline, and the plan direction of the segment there: { p, d: [dx, dy] }. */
function along(pts, cum, s) {
  const n = pts.length;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const A = pts[lo], B = pts[lo + 1], seg = cum[lo + 1] - cum[lo], t = seg > 0 ? Math.max(0, Math.min(1, (s - cum[lo]) / seg)) : 0;
  let dx = B[0] - A[0], dy = B[1] - A[1]; const h = Math.hypot(dx, dy) || 1; dx /= h; dy /= h;
  return { p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])], d: [dx, dy] };
}

// ---------------------------------------------------------------------------------------------------------------- meshes
function finish(positions, indices) {
  let c = meshCheck({ positions, indices });
  if (c.volume < 0) { for (let i = 0; i < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t; } c = meshCheck({ positions, indices }); }
  return { mesh: true, positions, indices, volume: c.volume, open: c.open };
}
/** A closed mesh swept through sections secs[i] = [A, B, C, D] (3D points round the section). */
export function sweepClosed(secs) {
  const n = secs.length, positions = [], indices = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) positions.push(secs[i][k][0], secs[i][k][1], secs[i][k][2]);
  const v = (i, k) => 4 * i + k;
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; indices.push(v(i, k), v(i, k2), v(i + 1, k2), v(i, k), v(i + 1, k2), v(i + 1, k)); }
  indices.push(v(0, 0), v(0, 3), v(0, 2), v(0, 0), v(0, 2), v(0, 1));
  indices.push(v(n - 1, 0), v(n - 1, 1), v(n - 1, 2), v(n - 1, 0), v(n - 1, 2), v(n - 1, 3));
  return finish(positions, indices);
}
/** A square post of side `size` standing from z0 to z1 at (x, y), its sides along the plan direction d. */
export function postMesh(x, y, d, size, z0, z1) {
  const h = size / 2, l = [-d[1], d[0]], c = [[-h, -h], [h, -h], [h, h], [-h, h]], positions = [];
  for (const zz of [z0, z1]) for (const q of c) positions.push(x + q[0] * d[0] + q[1] * l[0], y + q[0] * d[1] + q[1] * l[1], zz);
  const ix = [];
  for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; ix.push(k, k2, 4 + k2, k, 4 + k2, 4 + k); }
  ix.push(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7);
  return finish(positions, ix);
}
/** The mitred lateral (left) vectors at the vertices of a 3D polyline, in plan, scaled so that the width stays `1` across a corner. */
function laterals(pts) {
  const n = pts.length, dirs = [];
  for (let i = 0; i + 1 < n; i++) { let dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1]; const h = Math.hypot(dx, dy); if (h < 1e-9) { dx = dirs.length ? dirs[dirs.length - 1][0] : 1; dy = dirs.length ? dirs[dirs.length - 1][1] : 0; } else { dx /= h; dy /= h; } dirs.push([dx, dy]); }
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)], l1 = [-a[1], a[0]], l2 = [-b[1], b[0]], c = l1[0] * l2[0] + l1[1] * l2[1], f = 1 / Math.max(0.2, 1 + c);
    out.push([(l1[0] + l2[0]) * f, (l1[1] + l2[1]) * f]);
  }
  return out;
}
/** A bar of rectangular section (width across, height up) swept along `pts` raised by `lift` (the section's centre is `lift` above the line). */
export function railMesh(pts, width, height, lift) {
  const P = dedupe(pts); if (P.length < 2) return null;
  const L = laterals(P), hw = width / 2, hh = height / 2, secs = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i], l = L[i], zc = p[2] + lift, a = [p[0] + l[0] * hw, p[1] + l[1] * hw], b = [p[0] - l[0] * hw, p[1] - l[1] * hw];
    secs.push([[a[0], a[1], zc + hh], [b[0], b[1], zc + hh], [b[0], b[1], zc - hh], [a[0], a[1], zc - hh]]);
  }
  return sweepClosed(secs);
}
/** A panel: from `z0` above the line up to `z1` above it, `thick` across. */
export function panelMesh(pts, thick, z0, z1) { return railMesh(pts, thick, z1 - z0, (z0 + z1) / 2); }

// ---------------------------------------------------------------------------------------------------------------- a run
/**
 * One guard or handrail along a line.
 *   cfg  = cleanGuardInput(...); kind 'guard' (height cfg.height, posts and rails or a panel) or 'hand' (one rail at cfg.handrail)
 *   line = [[x, y, z] ...] the walking surface under the guard (z the surface), in order
 *   opt  = { foot: (s, p) => z of the foot of a post (default: the line's own z), posts: true (a handrail carried by guard posts has none), tol: 1 }
 * → { pieces: [meshes], length (3D, of the line), posts: [[x, y, zFoot, zTop]], volume, open }
 */
export function buildRun(cfg, kind, line, opt = {}) {
  const pts = decimate(dedupe(line), opt.tol || 1), res = { pieces: [], length: 0, posts: [], volume: 0, open: 0, line: [] };
  if (pts.length < 2) return res;
  res.line = pts.map((q) => [q[0], q[1]]);   // 0.12.1 (finish): the line in plan, for the drawing
  const H = kind === 'guard' ? cfg.height : cfg.handrail, rs = cfg.railSize;
  if (!(H > 0)) return res;
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist3(pts[i - 1], pts[i]));
  const L = cum[cum.length - 1]; res.length = L;
  const add = (m) => { if (!m) return; res.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); res.volume += m.volume; res.open += m.open; };
  if (kind === 'guard' && cfg.infill === 'panel') {
    add(panelMesh(pts, cfg.panel, 0, H - rs)); add(railMesh(pts, rs, rs, H - rs / 2));
  } else if (kind === 'guard') {
    for (let k = 1; k <= cfg.rails; k++) add(railMesh(pts, rs, rs, (H * k) / cfg.rails - rs / 2));
  } else add(railMesh(pts, rs, rs, H - rs / 2));
  if (opt.posts !== false && !(kind === 'guard' && cfg.infill === 'panel')) {
    const n = Math.max(1, Math.ceil(L / cfg.spacing - 1e-9)), step = L / n, foot = opt.foot || ((s, p) => p[2]);
    for (let i = 0; i <= n; i++) {
      const s = Math.min(L, i * step), q = along(pts, cum, s), z0 = foot(s, q.p), z1 = q.p[2] + H;
      const m = postMesh(q.p[0], q.p[1], q.d, cfg.postSize, z0, z1);
      add(m); res.posts.push([q.p[0], q.p[1], z0, z1]);
    }
  }
  return res;
}

/**
 * A guard or handrail element from runs: key, name, kind ('guard' | 'hand'), runs = [buildRun results]; extra = { level, parent? }.
 * An IfcRailing, GUARDRAIL or HANDRAIL; `qty.length` is the length of the line, `qty.posts` the post count, `qty.volume` the steel of rails and posts.
 */
export function railElement(key, name, kind, runs, extra = {}) {
  const e = el(key, 'guards', 'IFCRAILING', name, 'rail', kind === 'guard' ? COLOR.guard : COLOR.hand, { predefined: kind === 'guard' ? 'GUARDRAIL' : 'HANDRAIL', objectType: kind === 'guard' ? 'Guard' : 'Handrail', props: {} });
  let length = 0, posts = 0, volume = 0;
  for (const r of runs) { for (const p of r.pieces) e.pieces.push(p); length += r.length; posts += r.posts.length; volume += r.volume; }
  if (!e.pieces.length) return null;
  e.qty.length = length; e.qty.posts = posts; e.qty.volume = volume;
  e.props = { LengthMm: Math.round(length * 10) / 10, Posts: posts, Runs: runs.length };
  e.plan = runs.filter((r) => r.line && r.line.length > 1).map((r) => ({ line: r.line, posts: r.posts.map((q) => [q[0], q[1]]) }));   // 0.12.1 (finish): plain data for the plan drawing (guardPlanEnts)
  if (extra.level !== undefined) e.level = extra.level;
  if (extra.parent) e.parent = extra.parent;
  return e;
}

// ---------------------------------------------------------------------------------------------------------------- plan helpers
/** A plan polyline moved sideways by d (positive = to the left of the way it runs), corners mitred. */
export function offsetRun(pts, d, mayClose = true) {
  const n = pts.length, dirs = [], closed = mayClose && n > 3 && Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 0.5;
  if (closed) {   // a run that comes back to its start: the corner there is mitred too, and the offset run closes on itself
    const ring = pts.slice(0, n - 1), o = offsetRun([ring[ring.length - 1], ...ring, ring[0]], d, false).slice(1, ring.length + 1);
    return [...o, o[0]];
  }
  for (let i = 0; i + 1 < n; i++) { let dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1]; const h = Math.hypot(dx, dy); if (h < 1e-9) { dx = dirs.length ? dirs[dirs.length - 1][0] : 1; dy = dirs.length ? dirs[dirs.length - 1][1] : 0; } else { dx /= h; dy /= h; } dirs.push([dx, dy]); }
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)], l1 = [-a[1], a[0]], l2 = [-b[1], b[0]], c = l1[0] * l2[0] + l1[1] * l2[1], f = 1 / Math.max(0.2, 1 + c);
    const q = pts[i]; out.push(q.length > 2 ? [q[0] + (l1[0] + l2[0]) * f * d, q[1] + (l1[1] + l2[1]) * f * d, q[2]] : [q[0] + (l1[0] + l2[0]) * f * d, q[1] + (l1[1] + l2[1]) * f * d]);
  }
  return out;
}
/**
 * The runs of a closed plan polygon's edges that are kept: keep(a, b) → [[t0, t1] …] the parts of the edge a→b (0..1) that carry a guard. Pieces that meet end to end are
 * joined, round the polygon's start too. → [[[x, y] …] …]
 */
export function edgeRuns(poly, keep) {
  const segs = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    for (const [t0, t1] of keep(a, b)) { if (t1 - t0 < 1e-9) continue; segs.push([[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]]); }
  }
  const runs = [];
  for (const sg of segs) {
    const last = runs.length ? runs[runs.length - 1] : null;
    if (last && Math.hypot(last[last.length - 1][0] - sg[0][0], last[last.length - 1][1] - sg[0][1]) < 0.5) last.push(sg[1]); else runs.push([sg[0], sg[1]]);
  }
  if (runs.length > 1) {
    const f = runs[0], l = runs[runs.length - 1];
    if (Math.hypot(l[l.length - 1][0] - f[0][0], l[l.length - 1][1] - f[0][1]) < 0.5) { l.push(...f.slice(1)); runs.shift(); }
  }
  return runs;
}
/** The parts of the edge a→b NOT inside any of the gaps (each gap = [p, q], a straight stretch on the edge's own line): the kept intervals of edgeRuns. */
export function minusGaps(a, b, gaps, tol = 2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  if (L2 < 1e-12) return [];
  const L = Math.sqrt(L2), cut = [];
  for (const [p, q] of gaps) {
    const dp = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L, dq = Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L;
    if (dp > tol || dq > tol) continue;
    let t0 = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, t1 = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    if (t1 > 0 && t0 < 1) cut.push([Math.max(0, t0), Math.min(1, t1)]);
  }
  cut.sort((x, y) => x[0] - y[0]);
  const out = []; let at = 0;
  for (const [c0, c1] of cut) { if (c0 > at) out.push([at, c0]); at = Math.max(at, c1); }
  if (at < 1) out.push([at, 1]);
  return out;
}
