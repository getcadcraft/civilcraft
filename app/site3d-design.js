/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d-design.js: the 3D view's "Proposed surface" and "Existing ground clipped" (FX.1021, 0.15). No DOM, no three.js (bin/test-civilcraft-site3d-design.mjs).
 *
 * Both are cut out of the two surfaces the view already has, by one rule: a triangle's middle point is compared with the other surface
 * at the same plan place. Where the proposed surface (the graded surface: existing ground with the pads, corridors and feature lines
 * merged in) is higher or lower than the existing ground by more than `tol`, or there is no existing ground, the design lies there.
 *
 *   designSplit(eg, fg, { tol }) → { proposed: Surface | null, clipped: Surface | null, nProposed, nClipped, nKept }
 *       proposed = the triangles of fg where the design differs from the ground (the whole proposed surface, alone)
 *       clipped  = the triangles of eg that the design does not replace (the existing ground with holes where the design lies);
 *                  with `rings` (the design objects' outlines) the ground is cut along them instead (s-3212)
 *                  and `proposed` then also holds everything of fg inside them, so the two leave no holes
 *       null for either when it would have no triangle; `ok: false, why` when a surface is missing or too large to cut here
 *
 * A triangle is kept or dropped whole, so the edge of a hole is as fine as the triangles there; no new points are made and no height is changed.
 */
import { Surface } from './tin.js';
import { split, inRing } from './site3d-clip.js';

export const DESIGN_MAX_TRIANGLES = 300000;
export const DESIGN_TOL = 0.005;   // project units: a difference smaller than this is the same ground

function pick(s, keep) {
  const out = [];
  for (let t = 0; t < s.tris.length; t += 3) if (keep[t / 3]) out.push(s.tris[t], s.tris[t + 1], s.tris[t + 2]);
  if (!out.length) return null;
  const r = new Surface(s.X, s.Y, s.Z, s.tris.constructor.from(out), s.ox, s.oy);
  return r;
}

/** For each triangle of `a`: does the surface `b` differ from it at its middle? (true also where b has no ground there when `missing` is true) */
function differs(a, b, tol, missing) {
  const { X, Y, Z, tris } = a, n = tris.length / 3, out = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const i = tris[3 * t], j = tris[3 * t + 1], k = tris[3 * t + 2];
    const cx = (X[i] + X[j] + X[k]) / 3, cy = (Y[i] + Y[j] + Y[k]) / 3, cz = (Z[i] + Z[j] + Z[k]) / 3;
    const z = b.elevationAt(cx + a.ox, cy + a.oy, 1e-6);
    out[t] = Number.isFinite(z) ? (Math.abs(z - cz) > tol ? 1 : 0) : (missing ? 1 : 0);
  }
  return out;
}

/** A triangle divided by a cut can leave its neighbor whole: give the neighbor the new corners on its sides, or the side reads as a loose edge. */
function stitch(X, Y, Z, tris, added, cell) {
  if (!added.length) return tris;
  const half = new Set(), key = (a, b) => a * 4294967296 + b;
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) half.add(key(tris[t + k], tris[t + (k + 1) % 3]));
  const grid = new Map(), at = (v) => Math.floor(v / cell);
  for (const i of added) { const k = at(X[i]) + ',' + at(Y[i]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  const on = (a, b) => {   // the new corners strictly inside side a-b, in order from a
    const dx = X[b] - X[a], dy = Y[b] - Y[a], len = Math.hypot(dx, dy), found = [];
    if (!(len > 2e-4)) return [];
    for (let cx = at(Math.min(X[a], X[b]) - 1e-4); cx <= at(Math.max(X[a], X[b]) + 1e-4); cx++) for (let cy = at(Math.min(Y[a], Y[b]) - 1e-4); cy <= at(Math.max(Y[a], Y[b]) + 1e-4); cy++) {
      for (const i of grid.get(cx + ',' + cy) || []) {
        const d = ((X[i] - X[a]) * dx + (Y[i] - Y[a]) * dy) / len;
        if (d > 1e-4 && d < len - 1e-4 && Math.abs((X[i] - X[a]) * dy - (Y[i] - Y[a]) * dx) / len < 1e-4) found.push([d, i]);
      }
    }
    return found.sort((p, q) => p[0] - q[0]).map((f) => f[1]);
  };
  const out = [];
  for (let t = 0; t < tris.length; t += 3) {
    const tri = [tris[t], tris[t + 1], tris[t + 2]], ring = [];
    let extra = false;
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], mid = half.has(key(b, a)) ? [] : on(a, b);
      ring.push(a, ...mid);
      if (mid.length) extra = true;
    }
    if (!extra) { out.push(...tri); continue; }
    const c = X.push((X[tri[0]] + X[tri[1]] + X[tri[2]]) / 3) - 1;   // on the triangle's own plane
    Y.push((Y[tri[0]] + Y[tri[1]] + Y[tri[2]]) / 3); Z.push((Z[tri[0]] + Z[tri[1]] + Z[tri[2]]) / 3);
    ring.forEach((a, k) => out.push(c, a, ring[(k + 1) % ring.length]));
  }
  return out;
}

/**
 * s-3212: the ground with the design's outlines cut out of it: each triangle crossing an outline is divided along it, so the edge of the hole is the
 * outline itself. New corners lie on the ground (no height changes). rings = [[{x,y}]] in project coordinates. → { surface | null, nClipped }
 * With `whole` (one flag per triangle) it is the other half: the parts INSIDE the outlines are kept, and the flagged triangles whole.
 */
function cutOutside(eg, rings, whole = null) {
  const local = rings.map((r) => r.map((p) => [p.x - eg.ox, p.y - eg.oy]));
  const box = local.map((r) => { const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const x0 = Math.min(...box.map((b) => b[0])), y0 = Math.min(...box.map((b) => b[1]));
  const cell = Math.max(Math.max(...box.map((b) => b[2])) - x0, Math.max(...box.map((b) => b[3])) - y0, 1) / 128;
  const at = (v, o) => Math.floor((v - o) / cell), grid = new Map(), edges = [];
  for (const r of local) for (let i = 0; i < r.length; i++) {   // the outlines' edges, binned so a triangle only asks the ones near it
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], len = Math.hypot(bx - ax, by - ay);
    if (!(len > 1e-9)) continue;
    const e = edges.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by), side: (p) => ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) / len }) - 1;
    for (let cx = at(edges[e].x0, x0); cx <= at(edges[e].x1, x0); cx++) for (let cy = at(edges[e].y0, y0); cy <= at(edges[e].y1, y0); cy++) { const k = cx + ',' + cy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e); }
  }
  const X = Array.from(eg.X), Y = Array.from(eg.Y), Z = Array.from(eg.Z), made = new Map(), out = [];
  const index = (v) => {
    if (v.i !== undefined) return v.i;
    const k = Math.round(v.p[0] * 1e5) + ' ' + Math.round(v.p[1] * 1e5);
    let i = made.get(k);
    if (i === undefined) { i = X.push(v.p[0]) - 1; Y.push(v.p[1]); Z.push(v.p[2]); made.set(k, i); }
    return i;
  };
  let nClipped = 0;
  for (let t = 0; t < eg.tris.length; t += 3) {
    const tri = [0, 1, 2].map((m) => { const i = eg.tris[t + m]; return { i, p: [eg.X[i], eg.Y[i], eg.Z[i]] }; });
    if (whole?.[t / 3]) { out.push(tri[0].i, tri[1].i, tri[2].i); continue; }
    const ax = Math.min(tri[0].p[0], tri[1].p[0], tri[2].p[0]), bx = Math.max(tri[0].p[0], tri[1].p[0], tri[2].p[0]);
    const ay = Math.min(tri[0].p[1], tri[1].p[1], tri[2].p[1]), by = Math.max(tri[0].p[1], tri[1].p[1], tri[2].p[1]);
    const near = new Set();
    for (let cx = Math.max(0, at(ax, x0)); cx <= Math.min(128, at(bx, x0)); cx++) for (let cy = Math.max(0, at(ay, y0)); cy <= Math.min(128, at(by, y0)); cy++) for (const e of grid.get(cx + ',' + cy) || []) near.add(e);
    let parts = [tri];
    for (const n of near) { const e = edges[n]; if (e.x0 <= bx && e.x1 >= ax && e.y0 <= by && e.y1 >= ay) parts = parts.flatMap((q) => split(q, e.side)); }
    let lost = false;
    for (const q of parts) {
      const cx = q.reduce((s, v) => s + v.p[0], 0) / q.length, cy = q.reduce((s, v) => s + v.p[1], 0) / q.length;
      if (local.some((r, k) => cx >= box[k][0] && cx <= box[k][2] && cy >= box[k][1] && cy <= box[k][3] && inRing(cx, cy, r)) !== !!whole) { lost = true; continue; }
      const ids = q.map(index);
      for (let m = 1; m + 1 < ids.length; m++) if (ids[0] !== ids[m] && ids[m] !== ids[m + 1] && ids[0] !== ids[m + 1]) out.push(ids[0], ids[m], ids[m + 1]);
    }
    if (lost) nClipped++;
  }
  const tris = stitch(X, Y, Z, out, [...made.values()], cell);
  const surface = tris.length ? new Surface(Float64Array.from(X), Float64Array.from(Y), Float64Array.from(Z), Int32Array.from(tris), eg.ox, eg.oy) : null;
  return { surface, nClipped };
}

export function designSplit(eg, fg, { tol = DESIGN_TOL, rings = null } = {}) {
  if (!eg || !fg) return { ok: false, why: 'nosurface' };
  if ((eg.tris.length + fg.tris.length) / 3 > DESIGN_MAX_TRIANGLES) return { ok: false, why: 'large' };
  const designed = differs(fg, eg, tol, true);          // fg triangles where the design differs from, or lies outside, the ground
  const replaced = differs(eg, fg, tol, false);         // eg triangles under the design
  const keepEg = replaced.map((v) => (v ? 0 : 1));
  const count = (a) => a.reduce((s, v) => s + v, 0);
  let proposed = pick(fg, designed);
  const outlines = (rings || []).filter((r) => r && r.length >= 3);
  if (outlines.length) {   // s-3212: cut at the design objects' outlines, not by whole triangles
    const c = cutOutside(eg, outlines);
    proposed = cutOutside(fg, outlines, designed).surface;   // all of the design inside the outlines, level with the old ground or not: no holes
    return { ok: true, proposed, clipped: c.surface, nProposed: count(designed), nClipped: c.nClipped, nKept: eg.tris.length / 3 - c.nClipped };
  }
  const clipped = pick(eg, keepEg);
  return { ok: true, proposed, clipped, nProposed: count(designed), nClipped: eg.tris.length / 3 - count(keepEg), nKept: count(keepEg) };
}
