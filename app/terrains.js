/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrains.js — proposed terrains built from feature lines (0.12 SU.2115, suggestion #2115). No DOM; the Node test drives it
 * (bin/test-civilcraft-terrains.mjs).
 *
 * A proposed surface is a collection of linear features triangulated into a terrain. A project holds any number of them:
 *
 *   state.terrains = [{ id 'tn<n>', name, on, features: [feature line id], points: [survey point number],
 *                       boundary: feature line id | null, holes: [feature line id] }]
 *
 *   features   the feature lines the terrain is made of: each is a breakline of it (arcs in pieces within 0.01), whatever the
 *              line's own "use" says. A line may be in more than one terrain.
 *   points     survey points that belong to it (spot elevations).
 *   boundary   its exterior boundary: a CLOSED feature line. The terrain ends exactly on it, at the line's elevations.
 *              Without one the terrain ends at the outline round its lines and points (their convex hull).
 *   holes      interior boundaries: closed feature lines; the terrain has no triangles inside them.
 *   on         laid into the project's proposed surface (project.gradeItems: a grading item of kind 'terrain' with the
 *              terrain's id, so merge order and clip boundaries apply to it as to a pad). Several terrains that are on
 *              combine into the one proposed surface; each still has its own surface and figures here.
 *
 *   cleanTerrain(obj) → terrain | null                    (untrusted: the project file)
 *   terrainData(tn, features, points) → { breaklines, points, outer, holes, missing: { features, points }, open: [name] }
 *   buildTerrain(tn, features, points) → { surface | null, problems: [words], notes: [words], outer: [{x,y,z}] | null,
 *       holes: [[{x,y,z}]], stats: null | { points, triangles, minZ, maxZ, area2d, area3d }, counts: { features, points } }
 *   terrainItem(tn, built) → a grading item (grading.js gradedSurface): the terrain replaces the surface inside its outer
 *       edge (the ground inside an interior boundary stays as it was)
 *   clipRuns(pts, rings, keep) → [[{x,y,z}]]              a 3D polyline cut exactly where it crosses the rings; the stretches
 *       whose middle `keep(x, y)` accepts are kept
 *   terrainDeps(state, pointsVersion) → string           what the terrains depend on (for the project's memo keys)
 *   installTerrains(Project)                              adds p.terrainBuilt(tn), p.terrainItems(), p.terrainDeps()
 */

import { cleanPartStyles } from './element-styles.js';
import { t } from './i18n.js';
import { flatten, stroked, strokeOf } from './featureline.js';
import { buildSurface, surfaceFromFaces, pointInPoly } from './tin.js';
import { gradedSurface } from './grading.js';
import { cleanObjects } from './terrain-objects.js';   // 0.13 FX.778
import { bboxOf, boxesMeet, STEP } from './surface-merge.js';
import { surfaceSection } from './sections.js';

export const MAX_TERRAINS = 200;
/** 0.13 FX.845: what a terrain is FOR. design = laid into the proposed surface (the default and every older file); existing = merged into the existing ground
 *  (as-built areas, earlier phases); independent = in neither surface (still exported, sectioned, contoured, given a terrain template). */
export const TERRAIN_USES = ['design', 'existing', 'independent'];
export const useOf = (tn) => (tn && tn.use === 'existing' ? 'existing' : tn && tn.use === 'independent' ? 'independent' : 'design');
const MAX_MEMBERS = 5000, MAX_POINTS = 200000, GAP = 0.05;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const fid = (v) => (/^f\d{1,16}$/.test(String(v)) ? String(v) : null);

export function cleanTerrain(o) {
  if (!o || typeof o !== 'object') return null;
  const ids = (a, max) => [...new Set((Array.isArray(a) ? a : []).slice(0, max * 2).map(fid).filter(Boolean))].slice(0, max);
  const pts = [...new Set((Array.isArray(o.points) ? o.points : []).slice(0, MAX_POINTS).map((n) => (typeof n === 'string' || typeof n === 'number' ? String(n).slice(0, 60) : '')).filter(Boolean))];
  return {
    id: /^tn\d{1,16}$/.test(String(o.id)) ? String(o.id) : null,
    name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || t('tn.name.default'),
    on: o.on !== false,
    ...(o.use === 'existing' || o.use === 'independent' ? { use: o.use } : {}),   // 0.13 FX.845: absent = graded into the design (older files, older builds)
    features: ids(o.features, MAX_MEMBERS), points: pts,
    boundary: fid(o.boundary), holes: ids(o.holes, 500),
    ...(Array.isArray(o.filters) && o.filters.length ? { filters: [...new Set(o.filters.slice(0, 100).map((x) => (/^tf\d{1,16}$/.test(String(x)) ? String(x) : null)).filter(Boolean))].slice(0, 50) } : {}),   // 0.12 CV.6: the filters that fed it (Update)
    ...(cleanObjects(o.objects).length ? { objects: cleanObjects(o.objects) } : {}),   // 0.13 FX.778: design objects it is made of (pad, corridor, closed design line, feature group)
    ...(o.contours === true ? { contours: true } : {}), ...(o.view3d === true ? { view3d: true } : {}),   // 0.12 CV.10: shown on its own: its contours on the plan, its surface in the 3D view
    // element styles: what else it shows on its own, its own contour spacing, and a style for each shown item
    ...(typeof o.labels === 'boolean' ? { labels: o.labels } : {}),
    ...Object.fromEntries(['triangles', 'edge', 'points', 'breaklines', 'slopes'].filter((k) => o[k] === true).map((k) => [k, true])),
    ...(Number.isFinite(o.interval) && o.interval > 0 && o.interval <= 1000 ? { interval: o.interval } : {}),
    ...(Number.isInteger(o.major) && o.major >= 2 && o.major <= 20 ? { major: o.major } : {}),
    ...(cleanPartStyles(o.es) ? { es: cleanPartStyles(o.es) } : {}), ...(o.existing === true ? { existing: true } : {}),
  };
}

const ring = (f) => { const p = flatten(f).map((q) => ({ x: q.x, y: q.y, z: q.z })); if (p.length > 1) p.pop(); return p; };   // a closed line's pieces, the start not repeated

/** What a terrain is made of, read from the project's feature lines and points. */
export function terrainData(tn, features, points, units = 'ft') {
  const byId = new Map((features || []).map((f) => [f.id, f]));
  const breaklines = [], open = [];
  let missF = 0;
  const seen = new Set();
  const add = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const f = byId.get(id);
    if (!f || f.pts.length < 2) { missF++; return; }
    if (f.construction) return;   // 0.13 FX.800: a construction line is never a breakline of a terrain (its ring still works as a boundary or a hole)
    breaklines.push({ name: f.name, feature: f.id, pts: stroked(f, strokeOf(f, units)).map((q) => ({ x: q.x, y: q.y, z: q.z })) });
  };
  const closedRing = (id) => { const f = byId.get(id); if (!f) return null; if (!f.closed) { open.push(f.name); return null; } const r = ring(f); return r.length >= 3 ? r : null; };
  const outer = tn.boundary ? closedRing(tn.boundary) : null;
  if (tn.boundary && outer) add(tn.boundary);
  const holes = [];
  for (const h of tn.holes || []) { const r = closedRing(h); if (r) { holes.push(r); add(h); } }
  for (const id of tn.features || []) add(id);
  const want = new Set(tn.points || []), pts = [];
  if (want.size) for (const p of points || []) if (want.has(String(p.n)) && fin(p.z)) { pts.push({ x: p.x, y: p.y, z: p.z }); want.delete(String(p.n)); }
  return { breaklines, points: pts, outer, holes, missing: { features: missF, points: want.size }, open };
}

/** A terrain's own surface: its lines and points triangulated, ending on its exterior boundary, open inside its interior ones. */
export function buildTerrain(tn, features, points, units = 'ft') {
  const d = terrainData(tn, features, points, units), problems = [], notes = [];
  const out = { surface: null, problems, notes, outer: d.outer, holes: d.holes, stats: null, counts: { features: d.breaklines.length, points: d.points.length }, data: d };
  if (d.missing.features) notes.push(t('tn.note.missing.features', { n: d.missing.features }));
  if (d.missing.points) notes.push(t('tn.note.missing.points', { n: d.missing.points }));
  for (const name of d.open) notes.push(t('tn.note.open', { name }));
  const n = d.points.length + d.breaklines.reduce((s, b) => s + b.pts.length, 0);
  if (n < 3) { problems.push(t('tn.err.empty')); return out; }
  const r = buildSurface({ points: d.points, breaklines: d.breaklines, boundary: d.outer ? d.outer.map((p) => ({ x: p.x, y: p.y })) : null });
  if (!r.surface) { problems.push(...(r.report.errors.length ? r.report.errors : [t('tn.err.flat')])); return out; }
  notes.push(...r.report.notes);
  let surface = r.surface;
  if (d.holes.length) {
    const F = surface.toFaces(), inHole = (x, y) => d.holes.some((h) => pointInPoly(x, y, h));
    const faces = F.faces.filter(([a, b, c]) => !inHole((F.pts[a].x + F.pts[b].x + F.pts[c].x) / 3, (F.pts[a].y + F.pts[b].y + F.pts[c].y) / 3));
    if (!faces.length) { problems.push(t('tn.err.holes')); return out; }
    const s2 = surfaceFromFaces({ pts: F.pts, faces });
    if (!s2.surface) { problems.push(...s2.report.errors); return out; }
    surface = s2.surface;
  }
  out.surface = surface;
  if (!out.outer) out.outer = surface.hull().map((p) => ({ x: p.x, y: p.y, z: surface.elevationAt(p.x, p.y, 1e-6) ?? 0 }));
  const s = surface.stats();
  out.stats = { points: s.points, triangles: s.triangles, minZ: s.minZ, maxZ: s.maxZ, area2d: s.area2d, area3d: s.area3d };
  return out;
}

const nearRing = (p, poly, tol) => {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    if (Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u) <= tol) return true;
  }
  return false;
};

/** A polyline cut where it crosses the rings; the stretches `keep` accepts (asked at each one's middle). `back` > 0 pulls an
 *  end made by a cut that far back from the ring (the old ground's lines stop short of a terrain's edge). */
export function clipRuns(pts, rings, keep, back = 0) {
  const runs = [];
  let run = [], runCut = false;
  const flush = (cutEnd) => {
    if (run.length >= 2) {
      let r = run;
      if (back > 0) r = pull(pull(r, runCut ? back : 0, false), cutEnd ? back : 0, true);
      if (r && r.length >= 2) runs.push(r);
    }
    run = []; runCut = false;
  };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y;
    if (!(Math.hypot(dx, dy) > 1e-12)) continue;
    const us = [0, 1];
    for (const R of rings) for (let j = 0; j < R.length; j++) {
      const c = R[j], d = R[(j + 1) % R.length], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-15) continue;
      const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
      if (u > 1e-12 && u < 1 - 1e-12 && v >= -1e-12 && v <= 1 + 1e-12) us.push(u);
    }
    us.sort((m, n) => m - n);
    for (let k = 1; k < us.length; k++) {
      const u0 = us[k - 1], u1 = us[k];
      if (u1 - u0 < 1e-12) continue;
      const um = (u0 + u1) / 2, at = (u) => ({ x: a.x + dx * u, y: a.y + dy * u, z: a.z + (b.z - a.z) * u });
      if (!keep(a.x + dx * um, a.y + dy * um)) { flush(true); continue; }
      if (!run.length) { run.push(u0 === 0 ? { x: a.x, y: a.y, z: a.z } : at(u0)); runCut = u0 !== 0; }
      run.push(u1 === 1 ? { x: b.x, y: b.y, z: b.z } : at(u1));
      if (u1 !== 1) { /* the next piece decides whether the run goes on */ }
    }
  }
  flush(false);
  return runs;
}
/** A run shortened by `d` at its end (end = true) or its start. */
function pull(r, d, end) {
  if (!r || !(d > 0)) return r;
  const p = end ? r.slice().reverse() : r.slice();
  let left = d;
  while (p.length >= 2) {
    const a = p[0], b = p[1], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > left) { const u = left / L; p[0] = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u }; return end ? p.reverse() : p; }
    left -= L; p.shift();
  }
  return null;
}

/** A closed ring offset by d toward its inside. Bevel sharp exterior offsets and limit sharp inward mitres to the adjoining edges. */
function offsetRing(R, d) {
  let A = 0;
  for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; A += p.x * q.y - q.x * p.y; }
  const sg = A >= 0 ? 1 : -1, n = R.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = R[(i - 1 + n) % n], p = R[i], b = R[(i + 1) % n];
    const l1 = Math.hypot(p.x - a.x, p.y - a.y), l2 = Math.hypot(b.x - p.x, b.y - p.y);
    if (!(l1 > 1e-12) || !(l2 > 1e-12)) continue;
    const n1 = { x: (-(p.y - a.y) / l1) * sg, y: ((p.x - a.x) / l1) * sg }, n2 = { x: (-(b.y - p.y) / l2) * sg, y: ((b.x - p.x) / l2) * sg };   // inward normals
    const bx = n1.x + n2.x, by = n1.y + n2.y, bl = Math.hypot(bx, by);
    if (bl < 1e-12) continue;
    if (d < 0 && bl < 0.2) {
      out.push({ x: p.x + n1.x * d, y: p.y + n1.y * d }, { x: p.x + n2.x * d, y: p.y + n2.y * d });
      continue;
    }
    const mitre = d / (bl / 2);
    const reach = bl < 0.2 ? Math.min(mitre, l1 / 2, l2 / 2) : mitre;
    out.push({ x: p.x + (bx / bl) * reach, y: p.y + (by / bl) * reach });
  }
  return out;
}

/** Preserve the planes of the terrain's triangles without constraining coplanar diagonals. */
function faceCreases(surface, { pts, faces }, name) {
  const firstFace = new Map(), lines = [];
  for (let i = 0; i < faces.length; i++) {
    const face = faces[i], grade = surface.slopeOf(i);
    for (let e = 0; e < 3; e++) {
      const a = face[e], b = face[(e + 1) % 3], key = Math.min(a, b) * pts.length + Math.max(a, b);
      const other = firstFace.get(key);
      if (other === undefined) {
        firstFace.set(key, grade);
      } else {
        firstFace.delete(key);
        if (Math.abs(grade.gx - other.gx) > 1e-9 || Math.abs(grade.gy - other.gy) > 1e-9) lines.push({ name, pts: [pts[a], pts[b]], terrainSupport: true });
      }
    }
  }
  return lines;
}

/** Hold the elevations on the old side of the join, including any holes in the part being laid in. */
function preservedTerrainEdges(surf, { rings: [outer, ...holes], sourceSurface }, hasEarlier) {
  const edgeDiffers = (a, b) => surfaceSection(surf, a, b, 0, 1).some((section) => section.some(({ o, z }) => {
    const x = a.x + (b.x - a.x) * o, y = a.y + (b.y - a.y) * o;
    const design = sourceSurface.elevationAt(x, y, 1e-6);
    return design !== null && Math.abs(z - design) > 1e-6;
  }));
  const lines = [];
  const hold = (ring, inside) => {
    const offset = offsetRing(ring, inside ? GAP : -STEP);
    const keep = (x, y) => pointInPoly(x, y, ring) === inside && surf.elevationAt(x, y, 1e-6) !== null;
    for (let i = 0; i < offset.length; i++) {
      const a = offset[i], b = offset[(i + 1) % offset.length];
      for (const section of surfaceSection(surf, a, b, 0, 1)) {
        const line = section.map(({ o, z }) => ({ x: a.x + (b.x - a.x) * o, y: a.y + (b.y - a.y) * o, z }));
        for (const pts of clipRuns(line, [ring], keep)) {
          // i18n-ignore: internal name of a derived support line, never listed
          lines.push({ name: 'terrain edge', pts, terrainSupport: true });
        }
      }
    }
  };
  if (hasEarlier && outer.some((a, i) => edgeDiffers(a, outer[(i + 1) % outer.length]))) hold(outer, false);
  for (const hole of holes) hold(hole, true);
  return lines;
}

/** One part of a terrain laid in: the piece of the proposed surface it replaces (0.13 FX.778: a terrain of objects has one part each). */
function piecePatch(tn, B) {
  if (!B.surface || !B.outer || B.outer.length < 3) return null;
  const outer = B.outer, holes = B.holes, rings = [outer, ...holes], box = bboxOf(rings);
  const inOuter = (x, y) => pointInPoly(x, y, outer), inHole = (x, y) => holes.some((h) => pointInPoly(x, y, h));
  // old ground goes: inside the outer edge (and on it), except strictly inside an interior boundary
  const inside = (p) => {
    const margin = GAP * 1.5;
    if (p.x < box.minX - margin || p.x > box.maxX + margin || p.y < box.minY - margin || p.y > box.maxY + margin) return false;
    if (holes.some((h) => nearRing(p, h, margin))) return true;   // on the edge, or in the strip the inner ring takes
    if (inHole(p.x, p.y)) return false;
    return inOuter(p.x, p.y) || nearRing(p, outer, 1e-6);
  };
  const keepT = (x, y) => inOuter(x, y) && !inHole(x, y);
  const F = B.surface.toFaces();
  const points = F.pts.filter((p) => (inOuter(p.x, p.y) || nearRing(p, outer, 1e-6)) && (!inHole(p.x, p.y) || holes.some((h) => nearRing(p, h, 1e-6))));
  const breaklines = faceCreases(B.surface, F, tn.name);
  breaklines.push({ name: tn.name, pts: [...outer, outer[0]] }, ...holes.map((h) => ({ name: tn.name, pts: [...h, h[0]] })));
  for (const b of B.data.breaklines) {
    if (b.feature && (b.feature === tn.boundary || (tn.holes || []).includes(b.feature))) continue;
    for (const r of clipRuns(b.pts, rings, keepT)) breaklines.push({ name: b.name, feature: b.feature, pts: r });
  }
  return { region: outer.map((p) => ({ x: p.x, y: p.y })), rings, sourceSurface: B.surface, points, breaklines, inside,
    baseRuns: (b) => boxesMeet(bboxOf([b.pts]), box, GAP)
      ? clipRuns(b.pts, rings, (x, y) => !inOuter(x, y) || inHole(x, y), GAP).map((pts) => ({ ...b, pts }))
      : [b] };
}

/** The terrain as a grading item: laid into the proposed surface inside its outer edge. */
export function terrainItem(tn, getBuilt) {
  return {
    id: tn.id, kind: 'terrain', name: tn.name, about: { kind: 'terrain', id: tn.id },
    priorBreaklines: preservedTerrainEdges,
    patch: () => {
      const B = getBuilt();
      const pieces = (B.parts && B.parts.length ? B.parts : [B]).map((P) => piecePatch(tn, P)).filter(Boolean);
      if (!pieces.length) return { problems: B.problems.length ? B.problems : [t('tn.err.empty')], region: null, points: [], breaklines: [], info: { terrain: true } };
      const [main, ...rest] = pieces;
      return { problems: [], ...main, ...(rest.length ? { more: rest } : {}),
        info: { poly: B.outer, terrain: true, holes: B.holes.length, stats: B.stats } };
    },
  };
}

const members = (tn) => new Set([...(tn.features || []), ...(tn.holes || []), ...(tn.boundary ? [tn.boundary] : [])]);
export function terrainDeps(state, pointsVersion) {
  const T = state.terrains || [];
  if (!T.length) return '';
  const used = new Set(T.flatMap((tn) => [...members(tn)]));
  return JSON.stringify([T.map(({ contours, view3d, filters, ...r }) => r), (state.features || []).filter((f) => used.has(f.id)).map((f) => [f.id, f.pts, f.closed, f.stroke]), state.units, T.some((tn) => tn.points.length) ? pointsVersion : 0]);
}
const oneDeps = (tn, state, pointsVersion) => { const m = members(tn); return JSON.stringify([tn.features, tn.points, tn.boundary, tn.holes, (state.features || []).filter((f) => m.has(f.id)).map((f) => [f.id, f.pts, f.closed, f.name, f.stroke]), state.units, tn.points.length ? pointsVersion : 0]); };

export function installTerrains(Project) {
  /** A terrain's own surface and figures (kept until its lines or points change). */
  Project.prototype.terrainBuilt = function (tn) {
    if ((tn.objects || []).length) {   // 0.13 FX.778: made of design objects too (follows every edit of them)
      return this.memo('terrain:' + tn.id, oneDeps(tn, this.state, this.pointsVersion) + JSON.stringify(tn.objects) + '|' + this.surfaceDeps() + '|' + this.gradeDeps(), () => {
        const own = tn.features.length || tn.points.length || tn.boundary || tn.holes.length;
        return this.joinedBuild(tn, own ? buildTerrain(tn, this.state.features || [], tn.points.length ? this.points : [], this.state.units) : null);
      });
    }
    return this.memo('terrain:' + tn.id, oneDeps(tn, this.state, this.pointsVersion), () => buildTerrain(tn, this.state.features || [], tn.points.length ? this.points : [], this.state.units));
  };
  /** 0.12 CV.10: a terrain's own contours at the display interval, by the same code as every other surface's (project.contoursOf). */
  Project.prototype.terrainContours = function (tn) {
    const B = this.terrainBuilt(tn), d = this.state.display;
    if (!B.surface) return [];
    const interval = tn.interval || d.interval;   // element styles: a terrain may have its own contour spacing
    return this.memo('tncontours:' + tn.id, oneDeps(tn, this.state, this.pointsVersion) + ((tn.objects || []).length ? JSON.stringify(tn.objects) + this.surfaceDeps() + this.gradeDeps() : '') + '|' + interval + '|' + (d.smooth || ''), () => this.contoursOf(B.surface, interval));
  };
  /** The terrains shown in the 3D view on their own (surface + contours), whether or not there is an existing ground. */
  Project.prototype.terrainViews3d = function () {
    return (this.state.terrains || []).filter((tn) => tn.view3d).map((tn) => ({ id: tn.id, name: tn.name, surface: this.terrainBuilt(tn).surface })).filter((x) => x.surface).map((x) => ({ ...x, contours: this.terrainContours(this.state.terrains.find((q) => q.id === x.id)) }));
  };
  Project.prototype.terrainDeps = function () { return terrainDeps(this.state, this.pointsVersion); };
  /** The terrains that are on, as grading items for the proposed surface. */
  Project.prototype.terrainItems = function () {
    // 0.13 FX.778: in the design-objects mode a terrain made of objects only is not laid in a second time: its objects already are
    const redundant = (tn) => !this.proposedFromTerrains() && (tn.objects || []).length && !tn.features.length && !tn.points.length && !tn.boundary && !tn.holes.length;
    return (this.state.terrains || []).filter((tn) => tn.on !== false && useOf(tn) === 'design' && !redundant(tn)).map((tn) => terrainItem(tn, () => this.terrainBuilt(tn)));   // 0.13 FX.845: only the terrains graded into the design
  };
  /** 0.13 FX.845: the triangle edges (plan items) of the terrains that are on and NOT already inside the surface the plan shows: with the existing ground shown,
   *  the terrains graded into the design and the independent ones (those added to the existing ground are in it); with the proposed surface shown, the
   *  independent ones. Drawn on the layer of the surface's own triangles. */
  Project.prototype.terrainTriangleItems = function (tag) {
    const out = [];
    for (const tn of this.state.terrains || []) {
      const u = useOf(tn);
      if (tn.on === false || u === 'existing' || (tag === 'fg' && u === 'design')) continue;
      const sf = this.terrainBuilt(tn).surface;
      if (!sf) continue;
      const E = sf.edges(), { X, Y, ox, oy } = sf;
      const st = { type: 'Terrain triangles', name: tn.es?.triangles || tn.es?.surface || '', existing: !!tn.existing };
      for (let i = 0; i < E.length; i += 2) out.push({ layer: 'C-TOPO-TINN', kind: 'poly', pts: [{ x: X[E[i]] + ox, y: Y[E[i]] + oy }, { x: X[E[i + 1]] + ox, y: Y[E[i + 1]] + oy }], st });
    }
    return out;
  };
  /** 0.13 FX.845: the terrains that are on with the use "Added to existing ground" and something of their own (lines or points) to add. */
  Project.prototype.existingTerrains = function () {
    return (this.state.terrains || []).filter((tn) => tn.on !== false && useOf(tn) === 'existing' && (tn.features.length || tn.points.length || tn.boundary));
  };
  /** A terrain's own surface from its lines and points only (never its design objects: they are graded against the ground this one joins). */
  Project.prototype.terrainOwnBuilt = function (tn) {
    return this.memo('terrainown:' + tn.id, oneDeps(tn, this.state, this.pointsVersion), () => buildTerrain({ ...tn, objects: [] }, this.state.features || [], tn.points.length ? this.points : [], this.state.units));
  };
  /** What the existing-ground surface depends on besides the ground's own points: the terrains added to it. */
  Project.prototype.existingTerrainDeps = function () {
    const T = this.existingTerrains();
    return T.length ? '|ex:' + T.map((tn) => oneDeps(tn, this.state, this.pointsVersion)).join('') : '';
  };
  /** The existing ground with the "added to existing ground" terrains laid into it, each inside its outer edge (as a design terrain is laid into the proposed
   *  surface). `base` = { surface, report }; `build` makes the triangulation. Returns the same shape plus the points and breaklines it ended with. */
  Project.prototype.layExistingTerrains = function (base, basePts, baseBl, build) {
    const T = this.existingTerrains();
    if (!T.length) return base;
    const items = T.map((tn) => terrainItem(tn, () => this.terrainOwnBuilt(tn)));
    const r = gradedSurface(base.surface, basePts, baseBl, items, build);
    if (!r.surface) return base;
    return { surface: r.surface, report: { notes: [...(base.report?.notes || []), ...r.report.notes], errors: base.report?.errors || [] }, layerPts: r.final.points, layerBl: r.final.breaklines, terrainsIn: T.map((tn) => tn.id) };
  };
}
