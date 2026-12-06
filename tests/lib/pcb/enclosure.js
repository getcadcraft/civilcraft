/* SPDX-License-Identifier: Apache-2.0 */
/**
 * enclosure.js (0.12 EC.4) — a board as neutral 3-D bodies for a mechanical program: the slab with its outline, cut-outs and drilled holes,
 * one box per component, and the keep-outs as see-through prisms. DOM-free. Millimetres.
 *
 * Board coordinates: x, y in the board plane, z up; the board's top face is z = 0 and its bottom face z = -thickness. A top-side part stands on
 * z = 0, a bottom-side part hangs below z = -thickness. axes 'zup' gives [x, y, z]; axes 'yup' (PartCraft's world, its Top plane) gives
 * [x, z, -y], a proper rotation, so triangles keep their winding.
 *
 * Heights: a part's own `height` (mm) is used when it is set; otherwise PLACEHOLDER_HEIGHT, a stand-in that comes from no standard and no data
 * sheet: such bodies carry `placeholder: true` and the notes name them. A component is its courtyard rectangle pulled up to that height, not the
 * real body. Round holes are prisms with `segments` sides (the volume of an n-gon hole is n/(2π)·sin(2π/n) of the round one; 32 sides: 99.36 %).
 *
 * Triangulation: holes are joined to the outline by bridges (the rightmost hole vertex to a visible outline vertex), then ears are clipped
 * (Meisters 1975, "Polygons have ears"; the bridge step as in Eberly, "Triangulation by ear clipping", Geometric Tools 2002).
 */
import { polyArea, pointInPoly, segsIntersect } from './geom.js';
import { Board } from './board.js';
import { standardLibrary } from './footlib.js';

export const PLACEHOLDER_HEIGHT = 2;          // mm; a stand-in, said wherever it is used
export const KEEPOUT_SHOW = 10;               // mm of forbidden space drawn above a place keep-out's height limit (display only)
const EPS = 1e-9;

/** n points on a circle, counter-clockwise (or clockwise). */
export function ringPoints(x, y, r, n = 32, cw = false) { const out = []; for (let i = 0; i < n; i++) { const a = (cw ? -1 : 1) * 2 * Math.PI * i / n; out.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return out; }
const ccw = (p) => (polyArea(p) >= 0 ? p.map((q) => [q[0], q[1]]) : p.map((q) => [q[0], q[1]]).reverse());
const cw_ = (p) => (polyArea(p) <= 0 ? p.map((q) => [q[0], q[1]]) : p.map((q) => [q[0], q[1]]).reverse());

/** The board's loops: { outer (counter-clockwise), cutouts [clockwise polygons] (board.cutouts, when a reader set them), rounds [{ x, y, r, id, plated }] (every drilled hole) }. */
export function boardLoops(board) {
  const rounds = board.drills().map((h) => ({ x: h.x, y: h.y, r: h.drill / 2, id: h.id, plated: !!h.plated })).filter((h) => h.r > 0 && pointInPoly([h.x, h.y], board.outline));
  return { outer: ccw(board.outline), cutouts: (Array.isArray(board.cutouts) ? board.cutouts : []).filter((c) => Array.isArray(c) && c.length >= 3).map(cw_), rounds };
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const same = (a, b) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
function inTri(p, a, b, c) { const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p); return d1 >= -EPS && d2 >= -EPS && d3 >= -EPS; }

/** A polygon with holes as triangles: → { pts: [[x, y]], tris: [i, j, k, …] } (counter-clockwise triangles; pts = outer then holes, bridges reuse them). */
export function triangulate(outer, holes = []) {
  const pts = [], ring = [];
  for (const p of ccw(outer)) { ring.push(pts.length); pts.push([p[0], p[1]]); }
  const hs = holes.map((h) => { const idx = []; for (const p of cw_(h)) { idx.push(pts.length); pts.push([p[0], p[1]]); } return idx; });
  hs.sort((a, b) => Math.max(...b.map((i) => pts[i][0])) - Math.max(...a.map((i) => pts[i][0])));
  const blockers = () => { const e = []; for (let i = 0; i < ring.length; i++) e.push([ring[i], ring[(i + 1) % ring.length]]); return e; };
  hs.forEach((h, hi) => {
    let m = 0; for (let i = 1; i < h.length; i++) if (pts[h[i]][0] > pts[h[m]][0]) m = i;
    const M = pts[h[m]], edges = blockers();
    for (const o of hs.slice(hi)) for (let i = 0; i < o.length; i++) edges.push([o[i], o[(i + 1) % o.length]]);
    let best = -1, bd = Infinity;
    for (let k = 0; k < ring.length; k++) {
      const P = pts[ring[k]], d = Math.hypot(P[0] - M[0], P[1] - M[1]); if (d >= bd) continue;
      let clear = true;
      for (const [a, b] of edges) { if (a === ring[k] || b === ring[k] || a === h[m] || b === h[m] || same(pts[a], P) || same(pts[b], P) || same(pts[a], M) || same(pts[b], M)) continue; if (segsIntersect(M, P, pts[a], pts[b])) { clear = false; break; } }
      if (clear) { best = k; bd = d; }
    }
    if (best < 0) best = 0;
    const turn = []; for (let i = 0; i <= h.length; i++) turn.push(h[(m + i) % h.length]);
    ring.splice(best + 1, 0, ...turn, ring[best]);
  });
  const tris = [], v = ring.slice();
  let guard = v.length * v.length + 100;
  while (v.length > 3 && guard-- > 0) {
    let cut = -1, fallback = -1;
    for (let i = 0; i < v.length; i++) {
      const a = pts[v[(i + v.length - 1) % v.length]], b = pts[v[i]], c = pts[v[(i + 1) % v.length]], area = cross(a, b, c);
      if (area <= EPS) { if (Math.abs(area) <= EPS && fallback < 0) fallback = i; continue; }
      let ear = true;
      for (let j = 0; j < v.length && ear; j++) { const p = pts[v[j]]; if (same(p, a) || same(p, b) || same(p, c)) continue; if (inTri(p, a, b, c)) ear = false; }
      if (ear) { cut = i; break; }
    }
    if (cut < 0) { if (fallback < 0) break; v.splice(fallback, 1); continue; }   // a flat corner (a bridge end) carries no area
    tris.push(v[(cut + v.length - 1) % v.length], v[cut], v[(cut + 1) % v.length]); v.splice(cut, 1);
  }
  if (v.length === 3 && Math.abs(cross(pts[v[0]], pts[v[1]], pts[v[2]])) > EPS) tris.push(v[0], v[1], v[2]);
  return { pts, tris };
}
export function trisArea(t) { let s = 0; for (let i = 0; i < t.tris.length; i += 3) s += cross(t.pts[t.tris[i]], t.pts[t.tris[i + 1]], t.pts[t.tris[i + 2]]) / 2; return s; }

const AX = { zup: (x, y, z) => [x, y, z], yup: (x, y, z) => [x, z, -y] };
/** A straight prism between z0 and z1 (z0 < z1) from an outline and holes → { positions: [x y z …], indices: [i j k …] }, outward triangles. */
export function prismMesh(outer, holes, z0, z1, axes = 'zup') {
  const T = triangulate(outer, holes), n = T.pts.length, f = AX[axes] || AX.zup, positions = [], indices = [];
  for (const p of T.pts) positions.push(...f(p[0], p[1], z1));
  for (const p of T.pts) positions.push(...f(p[0], p[1], z0));
  for (let i = 0; i < T.tris.length; i += 3) { indices.push(T.tris[i], T.tris[i + 1], T.tris[i + 2]); indices.push(n + T.tris[i], n + T.tris[i + 2], n + T.tris[i + 1]); }
  let at = 0;
  for (const loop of [ccw(outer), ...holes.map(cw_)]) { const m = loop.length; for (let i = 0; i < m; i++) { const a = at + i, b = at + (i + 1) % m; indices.push(n + a, n + b, b, n + a, b, a); } at += m; }
  return { positions, indices };
}
/** Volume enclosed by a closed triangle mesh (divergence theorem: the sum of signed tetrahedra to the origin). */
export function meshVolume(mesh) {
  const P = mesh.positions, I = mesh.indices; let v = 0;
  for (let i = 0; i < I.length; i += 3) { const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
  return v / 6;
}

/** A part's height and whether it is the stand-in. */
export const partHeight = (part) => (part.height > 0 ? { h: part.height, placeholder: false } : { h: PLACEHOLDER_HEIGHT, placeholder: true });

/**
 * board → { bodies, notes, stats }. body = { name, kind 'board' | 'part' | 'keepout', color, opacity?, mesh { positions, indices }, ref?, id?, placeholder?,
 * prism { outer, holes, z0, z1 } (board coordinates, z up) }. opts: axes ('zup' | 'yup'), segments (sides of a round hole, 32), keepouts (true).
 * notes = [{ code, vars }] for the panel to put into words.
 */
export function boardBodies(board, opts = {}) {
  const axes = opts.axes || 'zup', seg = Math.max(8, opts.segments | 0 || 32), t = board.thickness, L = boardLoops(board), bodies = [], notes = [];
  const holes = [...L.cutouts, ...L.rounds.map((h) => ringPoints(h.x, h.y, h.r, seg, true))];
  const body = (name, kind, color, outer, hs, z0, z1, extra = {}) => bodies.push({ name, kind, color, mesh: prismMesh(outer, hs, z0, z1, axes), prism: { outer, holes: hs, z0, z1 }, ...extra });
  body(board.name || 'Board', 'board', '#2e7d32', L.outer, holes, -t, 0);
  const stand = [];
  for (const p of board.parts) {
    const { h, placeholder } = partHeight(p), box = board.courtyardWorld(p); if (Math.abs(polyArea(box)) < 1e-9) continue;
    if (placeholder) stand.push(p.ref);
    if (p.side === 'bottom') body(p.ref, 'part', '#8a8f98', ccw(box), [], -t - h, -t, { ref: p.ref, placeholder }); else body(p.ref, 'part', '#8a8f98', ccw(box), [], 0, h, { ref: p.ref, placeholder });
  }
  if (stand.length) notes.push({ code: 'placeholder', vars: { n: stand.length, h: PLACEHOLDER_HEIGHT, refs: stand.slice(0, 12).join(', ') } });
  if (opts.keepouts !== false) for (const k of board.keepouts || []) {
    const sides = k.side === 'both' ? ['top', 'bottom'] : [k.side];
    for (const s of sides) {
      const lo = k.kind === 'place' ? k.height : 0, hi = k.kind === 'place' ? k.height + KEEPOUT_SHOW : 0.2;
      const z0 = s === 'top' ? lo : -t - hi, z1 = s === 'top' ? hi : -t - lo;
      body(k.id + (sides.length > 1 ? ' ' + s : ''), 'keepout', k.kind === 'place' ? '#d9534f' : k.kind === 'route' ? '#f0ad4e' : '#9b59b6', ccw(k.poly), [], z0, z1, { id: k.id, opacity: 0.35, keepout: k.kind, side: s });
    }
  }
  if (L.rounds.length) notes.push({ code: 'facets', vars: { n: seg } });
  const area = Math.abs(polyArea(L.outer)) - L.cutouts.reduce((s, c) => s + Math.abs(polyArea(c)), 0) - L.rounds.reduce((s, h) => s + Math.PI * h.r * h.r, 0);
  return { bodies, notes, stats: { parts: bodies.filter((b) => b.kind === 'part').length, keepouts: bodies.filter((b) => b.kind === 'keepout').length, holes: L.rounds.length, cutouts: L.cutouts.length, area, volume: area * t } };
}

/** A small made-up board to try things on (0.12 EC.4): 60 × 40 mm, four mounting holes, a slot, a keep-out and five parts, three with heights. Made-up values. */
export function exampleEnclosureBoard() {
  // i18n-ignore: stored name of the made-up example board, written into the saved board (shown as stored)
  const b = new Board({ name: 'Example board', outline: [[0, 0], [60, 0], [60, 40], [0, 40]], thickness: 1.6 }), lib = standardLibrary();
  b.addHole(3.5, 3.5, 3.2, false, 'M1'); b.addHole(56.5, 3.5, 3.2, false, 'M2'); b.addHole(56.5, 36.5, 3.2, false, 'M3'); b.addHole(3.5, 36.5, 3.2, false, 'M4');
  b.cutouts = [[[24, 3], [24, 7], [36, 7], [36, 3]]];
  b.addPart('U1', lib['SOIC-8'], { x: 22, y: 22, height: 1.75, part: 'Amplifier' }); b.addPart('U2', lib['QFP-32'], { x: 40, y: 20, rot: 45, height: 1.2, part: 'Controller' });
  b.addPart('J1', lib['HDR-1x6'], { x: 8, y: 20, height: 8.5, part: 'Header 6' }); b.addPart('C1', lib.C0805, { x: 30, y: 33 }); b.addPart('R1', lib.R0805, { x: 30, y: 12, side: 'bottom' });
  b.addKeepout('place', [[46, 29], [54, 29], [54, 35], [46, 35]], { side: 'top', height: 3, id: 'K1' });
  return b;
}
