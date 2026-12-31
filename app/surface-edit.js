/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-edit.js — editing the existing ground (0.13.1, s-2582). No DOM; bin/test-civilcraft-surface-1209.mjs drives it.
 *
 * Two parts.
 *
 * 1. THE OUTER BOUNDARY (state.surface.boundary = [{ x, y }], at least 3 corners): vertices added on a side, moved, taken out. The boundary stays
 *    one closed outline that does not cross itself.
 *      nearestSide(b, x, y) → { k, u, x, y, d }     the side k (corner k to corner k + 1) nearest a plan point, u = how far along it
 *      insertVertex(b, k, u = 0.5) → b' | b          a corner on side k at u
 *      moveVertex(b, i, x, y) → b' | null            null when the new outline would cross itself or fold a corner onto another
 *      removeVertex(b, i) → b' | null                null when fewer than 3 corners would be left, or the outline would cross itself
 *      isSimple(b) → bool                            no two sides cross, no corner on another side, and an area
 *
 * 2. THE TIN'S EDITS (state.surface.edits = [edit], kept in the file; absent = none). An edit is described by the plan places it touches, never
 *    by triangle or point numbers, so it is kept when the surface is triangulated again (new points, a moved boundary, other edits):
 *      { k: 'tri',  pts: [{x,y} x3] }               a deleted triangle: every triangle whose centre lies inside it is gone
 *      { k: 'line', pts: [{x,y}, …] }               triangles deleted by a line: every triangle the line passes through
 *      { k: 'add',  x, y, z }                       a point added to the surface
 *      { k: 'rm',   x, y }                          a survey point left out of the surface (the point itself stays in the project)
 *      { k: 'elev', x, y, z, oldZ? }                surface vertex elevation changed (the survey point stays untouched)
 *      { k: 'move', from:{x,y}, to:{x,y}, z?, oldZ? } surface vertex moved in plan, and in Z when z is given
 *      { k: 'flip', a:{x,y}, b:{x,y}, c:{x,y}, d:{x,y} }   the edge a-b swapped for c-d (the two other corners of the two triangles it joined)
 *    Order of use: points removed, then point edits (move / elev / add in journal order), the surface triangulated, edges flipped (in the order
 *    made), triangles deleted. Survey points are copied before editing: an edit never mutates the project's point table. An edit that no longer
 *    fits (an edge that is not there now, a point outside the boundary) is kept and reported as `dormant`, so "Remove edits" still shows it.
 *      buildEdited(input, edits) → { surface, report }   like tin.js buildSurface, plus report.edits = [{ state: 'applied' | 'dormant', n }]
 *      pointEditsOnInput(input, edits) → { points, state }  survey points with the point edits applied (non-mutating)
 *      cleanEdits(list) → [edit]                         untrusted file data
 *      triangleAt(S, x, y) → { t, pts } | null           the triangle under a plan point
 *      nearestVertex(S, x, y, tol) → { x, y, z } | null  (also exported as vertexAt)
 *      vertexOnLine(p, breaklines, boundary, tol) → bool   true when p belongs to a breakline or the boundary
 *      flipAt(S, x, y) → { ok, a, b, c, d } | { ok: false, why: 'none' | 'border' | 'fixed' | 'concave' }   the edge nearest the point, if it can be swapped
 *      crossedBy(S, pts) → number of triangles a line passes through
 */
import { t } from './i18n.js';
import { buildSurface, Surface, pointInPoly } from './tin.js';

export const MAX_EDITS = 5000;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const xy = (q) => (q && fin(q.x) && fin(q.y) ? { x: q.x, y: q.y } : null);
const TOL = 5e-4;   // plan distance at which two places are the same place (units)

// ---------------------------------------------------------------------------------------------------- the boundary
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
function segCross(p, q, r, s) {   // a proper crossing, or a touch, of segment pq and rs
  const o = (a, b, c) => cross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y);
  const d1 = o(p, q, r), d2 = o(p, q, s), d3 = o(r, s, p), d4 = o(r, s, q);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (a, b, c) => Math.min(a.x, b.x) - 1e-12 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-12 && Math.min(a.y, b.y) - 1e-12 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-12;
  return (d1 === 0 && on(p, q, r)) || (d2 === 0 && on(p, q, s)) || (d3 === 0 && on(r, s, p)) || (d4 === 0 && on(r, s, q));
}
export function isSimple(b) {
  const n = b?.length || 0;
  if (n < 3 || b.some((p) => !fin(p.x) || !fin(p.y))) return false;
  let a = 0;
  for (let i = 0; i < n; i++) { const p = b[i], q = b[(i + 1) % n]; a += p.x * q.y - q.x * p.y; if (Math.hypot(q.x - p.x, q.y - p.y) <= TOL) return false; }
  if (!(Math.abs(a / 2) > 1e-9)) return false;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;   // neighbours share a corner
    if (segCross(b[i], b[(i + 1) % n], b[j], b[(j + 1) % n])) return false;
  }
  return true;
}
export function nearestSide(b, x, y) {
  let best = null;
  for (let k = 0; k < b.length; k++) {
    const p = b[k], q = b[(k + 1) % b.length], dx = q.x - p.x, dy = q.y - p.y, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / L)) : 0, px = p.x + dx * u, py = p.y + dy * u, d = Math.hypot(x - px, y - py);
    if (!best || d < best.d) best = { k, u, x: px, y: py, d };
  }
  return best;
}
export function insertVertex(b, k, u = 0.5) {
  const n = b?.length || 0;
  if (!Number.isInteger(k) || k < 0 || k >= n || !(u > 1e-9) || !(u < 1 - 1e-9)) return b;
  const p = b[k], q = b[(k + 1) % n], v = { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u };
  const out = b.map((c) => ({ x: c.x, y: c.y }));
  out.splice(k + 1, 0, v);
  return out;
}
export function moveVertex(b, i, x, y) {
  if (!b?.[i] || !fin(x) || !fin(y)) return null;
  const out = b.map((c, k) => (k === i ? { x, y } : { x: c.x, y: c.y }));
  return isSimple(out) ? out : null;
}
export function removeVertex(b, i) {
  if (!b?.[i] || b.length <= 3) return null;
  const out = b.filter((_, k) => k !== i).map((c) => ({ x: c.x, y: c.y }));
  return isSimple(out) ? out : null;
}

// ---------------------------------------------------------------------------------------------------- extract and simplify (0.15 FX.1072)
const loopArea = (l) => l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + (p.x * q.y - q.x * p.y); }, 0) / 2;
/** Take out the corners that lie exactly on the line between their neighbors (nothing moves; the shape is the same). */
export function dropCollinear(loop, eps = 1e-9) {
  let out = loop.map((p) => ({ x: p.x, y: p.y })), again = true;
  while (again && out.length > 3) {
    again = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const L = Math.hypot(c.x - a.x, c.y - a.y), cr = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      const dot = (b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y);
      if (L > 0 && cr / L <= eps * Math.max(1, L) && dot > 0 && dot < L * L) { out.splice(i, 1); i--; again = true; }
    }
  }
  return out;
}
/**
 * The outer edge of a surface as one boundary (the surface's own triangles, never a bounding box): the outer loops are the edges that belong to one triangle only
 * (Surface.outline()). A loop that runs counter-clockwise is an outer edge, one that runs clockwise is a hole. A boundary holds ONE outline: with several separate
 * pieces the largest piece is taken (`pieces` says how many there are), and holes are not part of a boundary (`holes` says how many there are; the hole stays a hole
 * only if the surface's own settings make it one, e.g. the longest triangle edge).
 *   → { boundary: [{x, y}] | null, pieces, holes, why? ('none' | 'touches') }
 */
export function extractBoundary(surface) {
  const loops = surface?.nT ? surface.outline() : [];
  if (!loops.length) return { boundary: null, pieces: 0, holes: 0, why: 'none' };
  const outer = loops.filter((l) => loopArea(l) > 0).sort((a, b) => loopArea(b) - loopArea(a)), holes = loops.length - outer.length;
  if (!outer.length) return { boundary: null, pieces: 0, holes, why: 'none' };
  const b = dropCollinear(outer[0]);
  if (!isSimple(b)) return { boundary: null, pieces: outer.length, holes, why: 'touches' };
  return { boundary: b, pieces: outer.length, holes };
}
/**
 * Fewer corners (optional, default off): corners that stay within `tol` of the line between their neighbors are taken out, but only when the new side stays inside the
 * surface (the side is sampled with surface.elevationAt) and the outline stays simple, so the boundary never moves outside the triangles. → { boundary, removed }
 */
export function simplifyBoundary(b, tol, surface) {
  let out = b.map((p) => ({ x: p.x, y: p.y })), removed = 0;
  if (!(tol > 0) || out.length <= 4) return { boundary: out, removed };
  const inside = (p, q) => {
    const n = Math.min(200, Math.max(2, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / Math.max(tol, 1e-9))));
    for (let k = 1; k < n; k++) { const u = k / n; if (surface.elevationAt(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, 1e-6) === null) return false; }
    return true;
  };
  let again = true;
  while (again && out.length > 4) {
    again = false;
    for (let i = 0; i < out.length && out.length > 4; i++) {
      const a = out[(i + out.length - 1) % out.length], v = out[i], c = out[(i + 1) % out.length];
      const L = Math.hypot(c.x - a.x, c.y - a.y); if (!(L > 0)) continue;
      const d = Math.abs((v.x - a.x) * (c.y - a.y) - (v.y - a.y) * (c.x - a.x)) / L;
      if (d > tol || !inside(a, c)) continue;
      const next = out.filter((_, k) => k !== i);
      if (!isSimple(next)) continue;
      out = next; removed++; i--; again = true;
    }
  }
  return { boundary: out, removed };
}

// ---------------------------------------------------------------------------------------------------- the edits
export function cleanEdits(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const e of list.slice(0, MAX_EDITS)) {
    if (!e || typeof e !== 'object') continue;
    if (e.k === 'tri' && Array.isArray(e.pts) && e.pts.length === 3) {
      const p = e.pts.map(xy);
      if (p.every(Boolean) && Math.abs(cross(p[1].x - p[0].x, p[1].y - p[0].y, p[2].x - p[0].x, p[2].y - p[0].y)) > 0) out.push({ k: 'tri', pts: p });
    } else if (e.k === 'line' && Array.isArray(e.pts) && e.pts.length >= 2 && e.pts.length <= 1000) {
      const p = e.pts.map(xy);
      if (p.every(Boolean)) out.push({ k: 'line', pts: p });
    } else if (e.k === 'add' && fin(e.x) && fin(e.y) && fin(e.z)) out.push({ k: 'add', x: e.x, y: e.y, z: e.z });
    else if (e.k === 'rm' && fin(e.x) && fin(e.y)) out.push({ k: 'rm', x: e.x, y: e.y });
    else if (e.k === 'elev' && fin(e.x) && fin(e.y) && fin(e.z)) out.push({ k: 'elev', x: e.x, y: e.y, z: e.z, ...(fin(e.oldZ) ? { oldZ: e.oldZ } : {}) });
    else if (e.k === 'move' && xy(e.from) && xy(e['to'])) out.push({ k: 'move', from: xy(e.from), to: xy(e['to']), ...(fin(e.z) ? { z: e.z } : {}), ...(fin(e.oldZ) ? { oldZ: e.oldZ } : {}) });
    else if (e.k === 'flip') {
      const p = ['a', 'b', 'c', 'd'].map((k) => xy(e[k]));
      if (p.every(Boolean)) out.push({ k: 'flip', a: p[0], b: p[1], c: p[2], d: p[3] });
    }
  }
  return out;
}

const vkey = (x, y) => Math.round(x * 1000) + ',' + Math.round(y * 1000);
function vertexIndex(S) {
  const used = S.usedVertices(), map = new Map();
  for (let i = 0; i < S.X.length; i++) if (used[i]) map.set(vkey(S.X[i] + S.ox, S.Y[i] + S.oy), i);
  return (x, y) => {
    const gx = Math.round(x * 1000), gy = Math.round(y * 1000);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const i = map.get((gx + dx) + ',' + (gy + dy));
      if (i !== undefined && Math.hypot(S.X[i] + S.ox - x, S.Y[i] + S.oy - y) <= TOL) return i;
    }
    return -1;
  };
}
const orientL = (S, a, b, c) => cross(S.X[b] - S.X[a], S.Y[b] - S.Y[a], S.X[c] - S.X[a], S.Y[c] - S.Y[a]);
const pairKey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);

/** The triangles (indexes) that have both vertices a and b. */
function sharing(tris, a, b) {
  const out = [];
  for (let t3 = 0; t3 < tris.length; t3 += 3) {
    const x = tris[t3], y = tris[t3 + 1], z = tris[t3 + 2];
    if ((x === a || y === a || z === a) && (x === b || y === b || z === b)) out.push(t3 / 3);
  }
  return out;
}
/** The two triangles of edge a-b and the corners opposite it, if the edge can be swapped. */
function flipPlan(S, tris, a, b) {
  const con = new Set((S.constrainedEdges || []).map(([p, q]) => pairKey(p, q)));
  if (con.has(pairKey(a, b))) return { ok: false, why: 'fixed' };
  const ts = sharing(tris, a, b);
  if (ts.length < 2) return { ok: false, why: 'border' };
  if (ts.length > 2) return { ok: false, why: 'concave' };
  const opp = ts.map((k) => [tris[3 * k], tris[3 * k + 1], tris[3 * k + 2]].find((v) => v !== a && v !== b));
  const [c, d] = opp;
  if (c === d) return { ok: false, why: 'concave' };
  // the quadrilateral a-c-b-d must be strictly convex: c and d on opposite sides of a-b, and a and b on opposite sides of c-d
  const s1 = orientL(S, a, b, c), s2 = orientL(S, a, b, d), s3 = orientL(S, c, d, a), s4 = orientL(S, c, d, b);
  if (!(s1 * s2 < 0) || !(s3 * s4 < 0)) return { ok: false, why: 'concave' };
  return { ok: true, ts, c, d };
}
function doFlip(S, tris, plan, a, b) {
  const { ts, c, d } = plan, n1 = [a, d, c], n2 = [b, c, d];
  for (const n of [n1, n2]) if (orientL(S, n[0], n[1], n[2]) < 0) { const x = n[1]; n[1] = n[2]; n[2] = x; }
  tris.set(n1, 3 * ts[0]); tris.set(n2, 3 * ts[1]);
}

const triBox = (S, tris, k) => {
  const a = tris[3 * k], b = tris[3 * k + 1], c = tris[3 * k + 2];
  return [Math.min(S.X[a], S.X[b], S.X[c]) + S.ox, Math.min(S.Y[a], S.Y[b], S.Y[c]) + S.oy, Math.max(S.X[a], S.X[b], S.X[c]) + S.ox, Math.max(S.Y[a], S.Y[b], S.Y[c]) + S.oy];
};
/** Does segment p-q pass through the inside of triangle k (not just touch a corner or run along an edge)? Project coordinates. */
function segThrough(S, tris, k, p, q) {
  const v = [tris[3 * k], tris[3 * k + 1], tris[3 * k + 2]].map((i) => ({ x: S.X[i] + S.ox, y: S.Y[i] + S.oy }));
  const sgn = cross(v[1].x - v[0].x, v[1].y - v[0].y, v[2].x - v[0].x, v[2].y - v[0].y) >= 0 ? 1 : -1;
  const dx = q.x - p.x, dy = q.y - p.y;
  let u0 = 0, u1 = 1;
  for (let i = 0; i < 3; i++) {
    const a = v[i], b = v[(i + 1) % 3];
    const f0 = sgn * cross(b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y), fd = sgn * cross(b.x - a.x, b.y - a.y, dx, dy);
    if (fd === 0) { if (f0 < 0) return false; continue; }
    const u = -f0 / fd;
    if (fd > 0) u0 = Math.max(u0, u); else u1 = Math.min(u1, u);
    if (u0 > u1) return false;
  }
  if (!(u1 - u0 > 1e-9)) return false;
  const um = (u0 + u1) / 2, m = { x: p.x + dx * um, y: p.y + dy * um };
  let min = Infinity;
  for (let i = 0; i < 3; i++) { const a = v[i], b = v[(i + 1) % 3], len = Math.hypot(b.x - a.x, b.y - a.y) || 1; min = Math.min(min, sgn * cross(b.x - a.x, b.y - a.y, m.x - a.x, m.y - a.y) / len); }
  return min > 1e-9;
}

/** Triangles a polyline passes through, as indexes. */
function crossedSet(S, tris, pts, only = null) {
  const hit = new Set(), n = tris.length / 3;
  for (let s = 0; s + 1 < pts.length; s++) {
    const p = pts[s], q = pts[s + 1], x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    for (let k = 0; k < n; k++) {
      if (hit.has(k) || (only && !only[k])) continue;
      const bx = triBox(S, tris, k);
      if (bx[2] < x0 || bx[0] > x1 || bx[3] < y0 || bx[1] > y1) continue;
      if (segThrough(S, tris, k, p, q)) hit.add(k);
    }
  }
  return hit;
}
export function crossedBy(S, pts) { return S ? crossedSet(S, S.tris, pts).size : 0; }

export function triangleAt(S, x, y) {
  const r = S?.locate(x - S.ox, y - S.oy, 0);
  if (!r) return null;
  const pts = [0, 1, 2].map((i) => { const v = S.tris[3 * r.t + i]; return { x: S.X[v] + S.ox, y: S.Y[v] + S.oy, z: S.Z[v] }; });
  return { t: r.t, pts };
}
export function nearestVertex(S, x, y, tol) {
  const r = triangleAt(S, x, y);
  let best = null, bd = tol;
  const look = (pts) => { for (const p of pts) { const d = Math.hypot(p.x - x, p.y - y); if (d <= bd) { bd = d; best = p; } } };
  if (r) look(r.pts);
  else { // outside every triangle: the vertices of the triangles under the corners of the tolerance box
    for (const [dx, dy] of [[tol, 0], [-tol, 0], [0, tol], [0, -tol]]) { const q = triangleAt(S, x + dx, y + dy); if (q) look(q.pts); }
  }
  return best ? { x: best.x, y: best.y, z: best.z } : null;
}
export const vertexAt = nearestVertex;
/** True when a plan point belongs to a breakline or the boundary (those are edited as lines, not as surface points). */
export function vertexOnLine(p, breaklines = [], boundary = null, tol = TOL) {
  const hit = (q) => q && Math.hypot(q.x - p.x, q.y - p.y) <= tol;
  if ((boundary || []).some(hit)) return true;
  for (const b of breaklines || []) if ((b.pts || []).some(hit)) return true;
  return false;
}
export function flipAt(S, x, y) {
  const tr = triangleAt(S, x, y);
  if (!tr) return { ok: false, why: 'none' };
  let best = null;
  for (let i = 0; i < 3; i++) {
    const p = tr.pts[i], q = tr.pts[(i + 1) % 3], dx = q.x - p.x, dy = q.y - p.y, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / L)) : 0, d = Math.hypot(x - p.x - dx * u, y - p.y - dy * u);
    if (!best || d < best.d) best = { d, i };
  }
  const vi = vertexIndex(S), P = tr.pts[best.i], Q = tr.pts[(best.i + 1) % 3];
  const a = vi(P.x, P.y), b = vi(Q.x, Q.y);
  if (a < 0 || b < 0) return { ok: false, why: 'none' };
  const plan = flipPlan(S, S.tris, a, b);
  if (!plan.ok) return plan;
  const at = (i) => ({ x: S.X[i] + S.ox, y: S.Y[i] + S.oy });
  return { ok: true, a: at(a), b: at(b), c: at(plan.c), d: at(plan.d) };
}

// ---------------------------------------------------------------------------------------------------- building
const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) <= TOL;

/** Survey points with the point edits applied, in journal order, without mutating the input. Returns the state of the point edits. */
export function pointEditsOnInput(input, edits) {
  const E = Array.isArray(edits) ? edits : [];
  const state = E.map(() => ({ state: 'dormant', n: 0 }));
  const points = (input.points || []).map((p) => ({ ...p }));
  // points taken out first: they are anchored to the original survey coordinates
  E.forEach((e, i) => {
    if (e.k !== 'rm') return;
    let n = 0;
    for (let j = points.length - 1; j >= 0; j--) if (Math.hypot(points[j].x - e.x, points[j].y - e.y) <= TOL) { points.splice(j, 1); n++; }
    if (n) state[i] = { state: 'applied', n };
  });
  // move, elev and add in journal order, so an elevation follows a moved point and can follow an added one
  E.forEach((e, i) => {
    if (e.k === 'move') {
      let n = 0;
      for (const p of points) if (Math.hypot(p.x - e.from.x, p.y - e.from.y) <= TOL) {
        p.x = e['to'].x; p.y = e['to'].y;
        if (fin(e.z)) p.z = e.z;
        n++;
      }
      if (n) state[i] = { state: 'applied', n };
    } else if (e.k === 'elev') {
      let n = 0;
      for (const p of points) if (Math.hypot(p.x - e.x, p.y - e.y) <= TOL) { p.z = e.z; n++; }
      if (n) state[i] = { state: 'applied', n };
    } else if (e.k === 'add') points.push({ x: e.x, y: e.y, z: e.z });
  });
  return { points, state };
}

/** tin.js buildSurface with the edits applied (see the header for the order). */
export function buildEdited(input, edits) {
  const E = Array.isArray(edits) ? edits : [];
  const { points, state } = pointEditsOnInput(input, E);
  const r = buildSurface({ ...input, points });
  r.report.edits = state;
  if (!r.surface) return r;
  return editSurface(r, E, state);
}

/** Point edits on a TIN read from a file (LandXML): its vertices are moved / re-elevated in place, in journal order. */
function pointEditsOnTin(S, E, state) {
  const X = Float64Array.from(S.X), Y = Float64Array.from(S.Y), Z = Float64Array.from(S.Z);
  const used = S.usedVertices(), map = new Map();
  for (let i = 0; i < X.length; i++) if (used[i]) map.set(vkey(X[i] + S.ox, Y[i] + S.oy), i);
  const find = (x, y) => {
    const gx = Math.round(x * 1000), gy = Math.round(y * 1000);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const i = map.get((gx + dx) + ',' + (gy + dy));
      if (i !== undefined && Math.hypot(X[i] + S.ox - x, Y[i] + S.oy - y) <= TOL) return i;
    }
    return -1;
  };
  let touched = false;
  E.forEach((e, i) => {
    if (e.k !== 'elev' && e.k !== 'move') return;
    const k = find(e.k === 'move' ? e.from.x : e.x, e.k === 'move' ? e.from.y : e.y);
    if (k < 0) return;
    map.delete(vkey(X[k] + S.ox, Y[k] + S.oy));
    if (e.k === 'move') { X[k] = e['to'].x - S.ox; Y[k] = e['to'].y - S.oy; if (fin(e.z)) Z[k] = e.z; }
    else Z[k] = e.z;
    map.set(vkey(X[k] + S.ox, Y[k] + S.oy), k);
    state[i] = { state: 'applied', n: 1 };
    touched = true;
  });
  if (!touched) return S;
  const S2 = new Surface(X, Y, Z, S.tris, S.ox, S.oy);
  S2.constrainedEdges = S.constrainedEdges;
  return S2;
}

/** A TIN that was read from a file (no survey points to take out or put in): point edits, flips and deletions of the edits. */
export function editTin(r, edits) {
  const E = Array.isArray(edits) ? edits : [];
  r.report.edits = E.map(() => ({ state: 'dormant', n: 0 }));
  if (!r.surface) return r;
  r.surface = pointEditsOnTin(r.surface, E, r.report.edits);
  return editSurface(r, E, r.report.edits);
}

function editSurface(r, E, state) {
  const S = r.surface;
  let tris = null;
  const mine = () => (tris ||= Int32Array.from(S.tris));
  let vi = null;
  E.forEach((e, i) => {
    if (e.k === 'add') { vi ||= vertexIndex(S); if (vi(e.x, e.y) >= 0) state[i] = { state: 'applied', n: 1 }; }
  });
  E.forEach((e, i) => {
    if (e.k !== 'flip') return;
    vi ||= vertexIndex(S);
    const a = vi(e.a.x, e.a.y), b = vi(e.b.x, e.b.y), c = vi(e.c.x, e.c.y), d = vi(e.d.x, e.d.y);
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const T = mine(), plan = flipPlan(S, T, a, b);
    if (!plan.ok || !((plan.c === c && plan.d === d) || (plan.c === d && plan.d === c))) return;
    doFlip(S, T, plan, a, b);
    state[i] = { state: 'applied', n: 1 };
  });
  // deletions last: marks over the triangulation as it is now
  const cur = tris || S.tris, nT = cur.length / 3, gone = new Uint8Array(nT);
  const centres = [];
  E.forEach((e, i) => {
    if (e.k === 'tri') {
      const xs = e.pts.map((p) => p.x), ys = e.pts.map((p) => p.y);
      centres.push({ i, e, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    } else if (e.k === 'line') {
      const hit = crossedSet(S, cur, e.pts);
      for (const k of hit) gone[k] = 1;
      if (hit.size) state[i] = { state: 'applied', n: hit.size };
    }
  });
  if (centres.length) {
    for (let k = 0; k < nT; k++) {
      const a = cur[3 * k], b = cur[3 * k + 1], c = cur[3 * k + 2];
      const cx = (S.X[a] + S.X[b] + S.X[c]) / 3 + S.ox, cy = (S.Y[a] + S.Y[b] + S.Y[c]) / 3 + S.oy;
      for (const m of centres) {
        if (cx < m.box[0] || cx > m.box[2] || cy < m.box[1] || cy > m.box[3] || !pointInPoly(cx, cy, m.e.pts)) continue;
        gone[k] = 1; state[m.i] = { state: 'applied', n: state[m.i].n + 1 };
      }
    }
  }
  const dormant = state.filter((s) => s.state === 'dormant').length;
  if (dormant) r.report.notes.push(t('se.note.dormant', { n: dormant }));
  let left = 0;
  for (let k = 0; k < nT; k++) if (!gone[k]) left++;
  if (left === 0) { r.report.notes.push(t('se.note.none-left')); return { surface: S, report: r.report }; }
  if (!tris && left === nT) return r;
  const out = new Int32Array(left * 3);
  let w = 0;
  for (let k = 0; k < nT; k++) if (!gone[k]) { out[w++] = cur[3 * k]; out[w++] = cur[3 * k + 1]; out[w++] = cur[3 * k + 2]; }
  const S2 = new Surface(S.X, S.Y, S.Z, out, S.ox, S.oy);
  S2.constrainedEdges = S.constrainedEdges;
  return { surface: S2, report: r.report };
}
