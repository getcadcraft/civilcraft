/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d-templates.js — terrain templates in the 3D site scene (0.12, suggestion #2116). No DOM, no three.js.
 *
 * A terrain template (topsoil and the like, templates.js) is a stack of layers measured straight up and down from a surface,
 * inside a plan shape. In 3D it is drawn as a tinted area lying on that surface (the colour of its top layer) with an EDGE
 * BAND round the shape: one strip per layer from the layer's bottom to its top, at true thickness (times the view's vertical
 * exaggeration). A layer below the surface is under the ground: its strip is there but hidden by the terrain, as in life.
 *
 *   terrainTplInput(project, eg, fg) → [{ id, name, shape: [{x,y}], surf, layers, owner }]   (site3d.js siteInput)
 *   drapeOf(surf, shape, { maxPts }) → { pts: [{x,y,z}], tris: [i, j, k, …], ring: [{x,y,z}] } | null
 *       the surface inside the shape as triangles: its own vertices inside the shape plus the shape's outline (cut where it
 *       leaves the surface), triangulated again; over `maxPts` vertices inside → a grid of samples instead
 *   templateMesh(B, list, L, label) → number of templates drawn (B = site3d.js meshBuilder, L = its local coordinates)
 */

import { buildSurface, pointInPoly, polyArea } from './tin.js';
import { regionHas } from './terrain-regions.js';   // 0.13 FX.779
import { isGravel, COURSE_COLORS } from './site3d-corridor-body.js';   // s-3212: gravel gray, topsoil brown

/** A layer's color in 3D by what it is made of; anything else keeps the sections' color for its place from the top. */
export const layerColor = (Ly, i) => (isGravel(Ly) ? COURSE_COLORS.gravel : Ly?.kind === 'topsoil' ? COURSE_COLORS.topsoil : TPL_COLORS[i % TPL_COLORS.length]);

export const TPL_COLORS = ['#7a5a2e', '#9a9a9a', '#c2a35c', '#5a5a5a', '#a0704a', '#7f8c6b'];   // top down, as the sections (model-cut.js)
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];

export function terrainTplInput(project, eg, fg) {
  const out = [], s = project.state;
  for (const r of project.terrainResults?.() || []) {
    if (!r.q?.ok || !r.q.layers?.length) continue;
    const surf = project.ttSurface ? project.ttSurface(r, eg, fg) : r.surface === 'fg' ? fg || eg : eg;   // FX.845: a whole terrain's own surface too
    const R = project.ttRegion(r);   // 0.13 FX.779: several shapes, each outside or a hole
    if (!surf || R === undefined) continue;
    let shapes = R ? R.inc.map((q) => ({ shape: q.ext[0], holes: q.holes })) : [];
    const excl = R ? R.exc : [], holes = excl.flatMap((q) => [...q.ext, ...q.holes]);
    if (!shapes.length) { const b = surf.bounds; shapes = [{ shape: [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }], holes: [] }]; }
    const one = r.clip?.kind === 'pad' ? s.pads.find((x) => x.id === r.clip.id) : r.clip?.kind === 'feature' ? (s.features || []).find((x) => x.id === r.clip.id) : null;
    const src = shapes.length === 1 && !holes.length && !shapes[0].holes.length ? one : null;
    for (const [i, sh] of shapes.entries()) out.push({ id: r.id + (i ? ':' + i : ''), name: r.name, shape: sh.shape, holes: [...sh.holes, ...holes], skip: excl.length || sh.holes.length ? (x, y) => sh.holes.some((h) => pointInPoly(x, y, h)) || (excl.length > 0 && !regionHas({ inc: [], exc: excl }, x, y)) : null, surf, layers: r.q.layers, owner: src ? { kind: r.clip.kind, id: src.id, name: src.name } : { kind: 'terrain-template', id: r.id, name: r.name } });
  }
  return out;
}

export function drapeOf(surf, shape, { maxPts = 20000, holes = [], skip = null } = {}) {   // holes (0.13 FX.779): polygons whose outline is a cut edge too; skip(x, y) = true where the template does not lie
  const poly = polyArea(shape) < 0 ? shape.slice().reverse() : shape.slice();
  if (poly.length < 3) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, per = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; per += Math.hypot(q.x - p.x, q.y - p.y); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
  const zAt = (x, y) => { const z = surf.elevationAt(x, y, 1e-6); return fin(z) ? z : null; };
  // the outline (and each hole's), a point at least every 1/200 of its length, on the surface; a hole is walked clockwise so the band faces into it
  const rings = [poly, ...holes.filter((h) => h.length >= 3).map((h) => (polyArea(h) > 0 ? h.slice().reverse() : h.slice()))];
  const step = Math.max(per / 200, 1e-6), runs = [], edge = [];
  for (const pl of rings) {
    const ring = [];
    pl.forEach((p, i) => { const q = pl[(i + 1) % pl.length], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step)); for (let k = 0; k < n; k++) { const x = p.x + ((q.x - p.x) * k) / n, y = p.y + ((q.y - p.y) * k) / n, z = zAt(x, y); ring.push(z === null ? null : { x, y, z }); } });
    let run = [];
    for (const p of [...ring, ring[0]]) { if (p) run.push(p); else { if (run.length >= 2) runs.push(run); run = []; } }
    if (run.length >= 2) runs.push(run);
    edge.push(...ring.filter(Boolean));
  }
  // inside: the surface's own vertices (exact), or samples when there are too many
  const inner = [], { X, Y, Z, ox, oy } = surf;
  let n = 0;
  if (X && Z) for (let i = 0; i < X.length && n <= maxPts; i++) { const x = X[i] + ox, y = Y[i] + oy; if (x > x0 && x < x1 && y > y0 && y < y1 && pointInPoly(x, y, poly) && !(skip && skip(x, y))) { n++; inner.push({ x, y, z: Z[i] }); } }
  if (!X || !Z || n > maxPts) {
    inner.length = 0;
    const c = Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000) || 1;
    for (let y = y0 + c / 2; y < y1; y += c) for (let x = x0 + c / 2; x < x1; x += c) if (pointInPoly(x, y, poly) && !(skip && skip(x, y))) { const z = zAt(x, y); if (z !== null) inner.push({ x, y, z }); }
  }
  if (edge.length + inner.length < 3) return null;
  const tol = step / 1e3, far = (p) => !edge.some((q) => Math.abs(q.x - p.x) < tol && Math.abs(q.y - p.y) < tol);
  const built = buildSurface({ points: [...edge, ...inner.filter(far)], breaklines: runs.map((pts) => ({ name: 'edge', pts })) }).surface;
  if (!built) return null;
  const pts = [], tris = [], { X: BX, Y: BY, Z: BZ, tris: T, ox: bx, oy: by } = built;
  for (let i = 0; i < BX.length; i++) pts.push({ x: BX[i] + bx, y: BY[i] + by, z: BZ[i] });
  for (let k = 0; k < T.length; k += 3) { const a = pts[T[k]], b = pts[T[k + 1]], c = pts[T[k + 2]]; if (pointInPoly((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, poly) && !(skip && skip((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3))) tris.push(T[k], T[k + 1], T[k + 2]); }
  return tris.length ? { pts, tris, ring: runs } : null;
}

export function templateMesh(B, list, L, label = null) {
  let n = 0;
  for (const T of list || []) {
    const d = drapeOf(T.surf, T.shape, { holes: T.holes || [], skip: T.skip || null });
    if (!d) continue;
    const topMax = Math.max(0, ...T.layers.map((x) => x.top));
    B.owner(T.owner);
    const topColor = layerColor(T.layers[0], 0), colTop = rgb(topColor);
    const vi = d.pts.map((p) => B.vert(L(p.x, p.y, p.z + topMax), [0, 0, 1], colTop));
    for (let k = 0; k < d.tris.length; k += 3) B.tri(vi[d.tris[k]], vi[d.tris[k + 1]], vi[d.tris[k + 2]]);
    // the edge band: one strip per layer, bottom to top, facing out
    T.layers.forEach((Ly, li) => {
      const col = rgb(layerColor(Ly, li));
      for (const run of d.ring) for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i], ex = b.x - a.x, ey = b.y - a.y, el = Math.hypot(ex, ey);
        if (!(el > 0)) continue;
        const nrm = [ey / el, -ex / el, 0];   // the outline runs counter-clockwise: out is to the right
        const v0 = B.vert(L(a.x, a.y, a.z + Ly.bottom), nrm, col), v1 = B.vert(L(b.x, b.y, b.z + Ly.bottom), nrm, col), v2 = B.vert(L(b.x, b.y, b.z + Ly.top), nrm, col), v3 = B.vert(L(a.x, a.y, a.z + Ly.top), nrm, col);
        B.tri(v0, v1, v2); B.tri(v0, v2, v3);
      }
    });
    if (label) { const c = T.shape.reduce((s, p) => ({ x: s.x + p.x / T.shape.length, y: s.y + p.y / T.shape.length }), { x: 0, y: 0 }), z = T.surf.elevationAt(c.x, c.y, 1e-6); if (fin(z)) label('feature', T.name, c.x, c.y, z + topMax, topColor); }
    n++;
  }
  return n;
}
