/* SPDX-License-Identifier: Apache-2.0 */
/**
 * board3d.js (0.12 CL.4) — a board as a coloured 3-D scene for the Board design panel: the board slab with its drilled holes, copper (pads, tracks, vias) as thin
 * prisms on both faces, silk-screen outlines, and a simple body for every part. DOM-free. Millimetres, z up, the board's top face at z = 0, its bottom face at z = -thickness
 * (the conventions of enclosure.js, whose slab mesh and hole triangulation this reuses; nothing is triangulated twice).
 *
 * Every mesh is { name, kind: 'board' | 'copper' | 'silk' | 'part', color, positions: [x y z …], indices: [i j k …], ref?, placeholder? } and CLOSED (each edge shared by two
 * triangles, outward faces), so the volume and bounding box can be checked (meshVolume, sceneBounds).
 *
 * Copper is 35 µm thick: one ounce per square foot is 305 g/ft² of copper at 8.96 g/cm³ = 34.8 µm (a unit conversion, not a fab value; your stackup replaces it).
 * Bodies come from partmap.js: typical outlines of the package family, a look-alike for fit and clearance, never a model of a maker's part. A part with no body of its own
 * is a labelled grey box of its courtyard and is listed in notes.placeholders. Not drawn: solder mask openings, reference text, plating inside holes (they show as dark bores).
 */
import { polyArea } from './geom.js';
import { boardBodies, prismMesh, ringPoints, meshVolume } from './enclosure.js';
import { PART_TABLE, bodyPrims } from './partmap.js';
import { rotPt } from './geom.js';

export { meshVolume };
export const COPPER_MM = 0.035, SILK_MM = 0.03;
export const COLORS = { board: '#1f7a3a', track: '#2f9a50', pad: '#d9b24c', silk: '#f2f2ee', hole: '#10151a' };

const ccw = (p) => (polyArea(p) >= 0 ? p : p.slice().reverse());
/** A closed prism over a CONVEX polygon between z0 < z1 (fans for the caps). */
export function convexPrism(poly, z0, z1) {
  const P = ccw(poly), n = P.length, positions = [], indices = [];
  for (const p of P) positions.push(p[0], p[1], z1);
  for (const p of P) positions.push(p[0], p[1], z0);
  for (let i = 1; i < n - 1; i++) { indices.push(0, i, i + 1); indices.push(n, n + i + 1, n + i); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(n + i, n + j, j, n + i, j, i); }
  return { positions, indices };
}
/** A stadium (a track segment with round ends) as a convex polygon. */
export function stadium(a, b, w, seg = 6) {
  const r = w / 2, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), out = [];
  for (let i = 0; i <= seg; i++) { const t = ang - Math.PI / 2 + (Math.PI * i) / seg; out.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); }
  for (let i = 0; i <= seg; i++) { const t = ang + Math.PI / 2 + (Math.PI * i) / seg; out.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); }
  return out;
}
const rectPoly = (x, y, w, h, rot) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map((p) => { const r = rotPt(p, rot); return [x + r[0], y + r[1]]; });
const padPoly = (w, seg) => {
  if (w.shape === 'circle') return ringPoints(w.x, w.y, w.w / 2, seg);
  if (w.shape === 'oval') { const L = Math.max(w.w, w.h), W = Math.min(w.w, w.h), ang = (w.w >= w.h ? w.rot : w.rot + 90) * Math.PI / 180, d = (L - W) / 2; return stadium([w.x - d * Math.cos(ang), w.y - d * Math.sin(ang)], [w.x + d * Math.cos(ang), w.y + d * Math.sin(ang)], W, 6); }
  return rectPoly(w.x, w.y, w.w, w.h, w.rot);
};

/**
 * board → { meshes, notes: { placeholders: [refs], heights: 'family' | … }, stats: { bounds, boardBounds, parts, copperPrisms, holes, volume } }.
 * opts: segments (sides of a round hole, 24), parts (true), copper (true), silk (true).
 */
export function board3d(board, opts = {}) {
  const seg = Math.max(8, opts.segments | 0 || 24), t = board.thickness, meshes = [], placeholders = [];
  const be = boardBodies(board, { segments: seg, keepouts: false }), slab = be.bodies.find((b) => b.kind === 'board');
  meshes.push({ name: board.name || 'Board', kind: 'board', color: COLORS.board, positions: slab.mesh.positions, indices: slab.mesh.indices });
  const top = board.layers[0], bot = board.layers[board.layers.length - 1];
  const zOf = (layer) => (layer === bot && board.layers.length > 1 ? [-t - COPPER_MM, -t] : [0, COPPER_MM]);
  let copper = 0;
  if (opts.copper !== false) {
    for (const part of board.parts) for (const pad of part.pads) {
      const w = board.padWorld(part, pad), outer = padPoly(w, seg), holes = w.drill > 0 ? [ringPoints(w.x, w.y, w.drill / 2, seg, true)] : [];
      const faces = w.drill > 0 ? [top, ...(board.layers.length > 1 ? [bot] : [])] : w.layers;
      for (const L of faces) { const [z0, z1] = zOf(L); meshes.push({ name: part.ref + '.' + pad.num, kind: 'copper', color: COLORS.pad, ref: part.ref, ...(holes.length ? prismMesh(outer, holes, z0, z1) : convexPrism(outer, z0, z1)) }); copper++; }
    }
    for (const [ti, tr] of board.tracks.entries()) { const [z0, z1] = zOf(tr.layer); if (tr.layer !== top && tr.layer !== bot) continue; for (let i = 1; i < tr.pts.length; i++) { meshes.push({ name: 'track' + ti, kind: 'copper', color: COLORS.track, ...convexPrism(stadium(tr.pts[i - 1], tr.pts[i], tr.width, 5), z0 + 0.0005, z1) }); copper++; } }
    for (const v of board.vias) for (const L of [top, bot]) { const [z0, z1] = zOf(L); meshes.push({ name: 'via', kind: 'copper', color: COLORS.pad, ...prismMesh(ringPoints(v.x, v.y, v.dia / 2, seg), [ringPoints(v.x, v.y, v.drill / 2, seg, true)], z0, z1) }); copper++; }
  }
  if (opts.parts !== false) for (const p of board.parts) {
    const info = PART_TABLE[p.kind] || {}, { prims, placeholder } = bodyPrims(p, { body: info.body, color: info.color, cap: info.cap, h: info.h }), bottom = p.side === 'bottom';
    if (placeholder) placeholders.push(p.ref);
    for (const pr of prims) {
      const poly = pr.poly.map((q) => { const lx = bottom ? [-q[0], q[1]] : q, r = rotPt(lx, p.rot); return [p.x + r[0], p.y + r[1]]; });
      const z0 = bottom ? -t - pr.z1 : pr.z0, z1 = bottom ? -t - pr.z0 : pr.z1;
      meshes.push({ name: p.ref + (pr.name ? ' ' + pr.name : ''), kind: 'part', color: pr.color, ref: p.ref, placeholder, ...convexPrism(poly, Math.min(z0, z1), Math.max(z0, z1)) });
    }
  }
  if (opts.silk !== false) for (const p of board.parts) {
    const bottom = p.side === 'bottom', c = board.courtyardWorld(p), z0 = bottom ? -t - COPPER_MM - SILK_MM : COPPER_MM, z1 = bottom ? -t - COPPER_MM : COPPER_MM + SILK_MM, w = 0.12;
    // the courtyard drawn as four thin bars (an outline on the silk layer), and a dot beside pad 1
    for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; meshes.push({ name: p.ref + ' silk', kind: 'silk', color: COLORS.silk, ref: p.ref, ...convexPrism(stadium(a, b, w, 3), z0, z1) }); }
    const p1 = p.pads[0]; if (p1) { const wp = board.padWorld(p, p1), dx = wp.x - p.x, dy = wp.y - p.y, d = Math.hypot(dx, dy) || 1; meshes.push({ name: p.ref + ' pin 1', kind: 'silk', color: COLORS.silk, ref: p.ref, ...convexPrism(ringPoints(wp.x - (dx / d) * (Math.max(p1.w, p1.h) / 2 + 0.45), wp.y - (dy / d) * (Math.max(p1.w, p1.h) / 2 + 0.45), 0.2, 10), z0, z1) }); }
  }
  const bounds = sceneBounds(meshes), boardBounds = sceneBounds([meshes[0]]);
  return { meshes, notes: { placeholders }, stats: { bounds, boardBounds, parts: board.parts.length, copperPrisms: copper, holes: board.drills().length, volume: meshVolume(slab.mesh) } };
}
/** [x0, y0, z0, x1, y1, z1] of a list of meshes. */
export function sceneBounds(meshes) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const m of meshes) for (let i = 0; i < m.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = m.positions[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
  return b;
}
/** True when every undirected edge (compared by position, so a mesh built from separate vertex copies still counts) is used by exactly two triangles, once in each direction. */
export function isClosed(mesh) {
  const key = (i) => { const p = mesh.positions; return Math.round(p[3 * i] * 1e6) + ',' + Math.round(p[3 * i + 1] * 1e6) + ',' + Math.round(p[3 * i + 2] * 1e6); };
  const dir = new Map();
  for (let i = 0; i < mesh.indices.length; i += 3) for (let k = 0; k < 3; k++) { const a = key(mesh.indices[i + k]), b = key(mesh.indices[i + (k + 1) % 3]); if (a === b) continue; const e = a + '>' + b; dir.set(e, (dir.get(e) || 0) + 1); }
  for (const [e, n] of dir) { const [a, b] = e.split('>'); if (n !== 1 || dir.get(b + '>' + a) !== 1) return false; }
  return dir.size > 0;
}
