/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-objects.js — terrains made of design objects (0.13 FX.778, suggestion #2408 recommendation 2). No DOM; the Node test
 * drives it (bin/test-civilcraft-terrains-1203.mjs).
 *
 * A terrain may be fed by design objects as well as by feature lines: `terrain.objects = [{ kind, id }]` with kind
 *   'pad' | 'corridor' | 'feature' (a closed design line) | 'group' (a feature group).
 * The terrain then holds the object's OWN graded surface (its top, its slopes, its daylight line, worked out against the
 * existing ground exactly as the proposed surface does it) and follows every edit of the object: nothing is copied.
 *
 *   state.proposedFrom = 'terrains' | (absent)
 *     absent       the proposed surface is made of the design objects, as in every older project; a terrain made of objects only
 *                  is not laid in a second time (its objects already are), it is there to be shown, filtered and exported.
 *     'terrains'   the proposed surface is made of the terrains that are on and nothing else: an object that is in no terrain is
 *                  not in the proposed surface (the objects still compute their own sections, daylight and quantities).
 *
 *   cleanObjects(list) → [{ kind, id }]                       (untrusted: the project file)
 *   installTerrainObjects(Project) adds
 *     p.designObjects() → [{ kind, id, name }]                every object a terrain can be made of, in grading order
 *     p.objectPart(kind, id) → a terrain-shaped build { surface, outer, holes, data, stats, counts, problems, notes, object }
 *     p.terrainsOfObject(kind, id) → [terrain]                the terrains that hold the object
 *     p.proposedFromTerrains() → bool
 *     p.objectsOutsideTerrains() → [{ kind, id, name }]       with proposedFrom 'terrains': the objects no terrain holds
 *     p.joinedBuild(tn, lines) → the terrain's build when it has objects (parts joined)
 */

import { t } from './i18n.js';
import { padPatch } from './grading.js';
import { buildSurface, surfaceFromFaces, convexHull, pointInPoly } from './tin.js';

export const OBJECT_KINDS = ['pad', 'corridor', 'feature', 'group'];
export const MAX_OBJECTS = 50;
const KEY = { pad: /^[A-Za-z]{1,8}\d{1,16}$/, corridor: /^[A-Za-z]{1,8}\d{1,16}$/, feature: /^f\d{1,16}$/, group: /^fg\d{1,16}$/ };

export function cleanObjects(a, max = MAX_OBJECTS) {
  const seen = new Set(), out = [];
  for (const o of Array.isArray(a) ? a.slice(0, max * 2) : []) {
    if (!o || typeof o !== 'object' || !OBJECT_KINDS.includes(o.kind)) continue;
    const id = String(o.id ?? '');
    if (!KEY[o.kind].test(id) || seen.has(o.kind + ':' + id)) continue;
    seen.add(o.kind + ':' + id);
    out.push({ kind: o.kind, id });
    if (out.length >= max) break;
  }
  return out;
}

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const failed = (obj, ...problems) => ({ surface: null, problems, notes: [], outer: null, holes: [], stats: null, counts: { features: 0, points: 0 }, data: { breaklines: [], points: [] }, object: obj });

/** The parts of a terrain joined into one build: one surface for contours, 3D, figures and export; `parts` keep each piece for laying in. */
export function joinParts(parts, problems, notes) {
  if (!parts.length) return { ...failed(null, ...(problems.length ? problems : [t('tn.err.empty')])), notes, parts: [] };
  let surface = parts[0].surface;
  if (parts.length > 1) {
    const pts = [], faces = [];
    for (const P of parts) { const F = P.surface.toFaces(), off = pts.length; pts.push(...F.pts); for (const f of F.faces) faces.push([f[0] + off, f[1] + off, f[2] + off]); }
    const r = surfaceFromFaces({ pts, faces });
    if (r.surface) surface = r.surface; else notes.push(...r.report.errors);
  }
  const s = surface.stats();
  const outer = parts.length === 1 ? parts[0].outer : convexHull(parts.flatMap((P) => P.outer.map((p) => ({ x: p.x, y: p.y })))).map((p) => ({ x: p.x, y: p.y, z: surface.elevationAt(p.x, p.y, 1e-6) ?? 0 }));
  return {
    surface, problems: [], notes: [...notes, ...parts.flatMap((P) => P.notes || [])], outer, holes: parts.length === 1 ? parts[0].holes : [],
    stats: { points: s.points, triangles: s.triangles, minZ: s.minZ, maxZ: s.maxZ, area2d: s.area2d, area3d: s.area3d },
    counts: { features: parts.reduce((n, P) => n + (P.counts?.features || 0), 0), points: parts.reduce((n, P) => n + (P.counts?.points || 0), 0) },
    data: { breaklines: parts.flatMap((P) => P.data.breaklines), points: parts.flatMap((P) => P.data.points || []) },
    parts,
  };
}

/** 0.13 FX.799: an object that a clip boundary cuts: one part per piece left (the part is its piece's own surface, with the cut-out holes open). */
function clippedPart(obj, pt, t) {
  if (pt.problems?.length) return failed(obj, ...pt.problems);
  if (!pt.region || pt.region.length < 3) return failed(obj, t('tn.obj.clipped', { name: obj.name }));
  const parts = [], notes = [];
  for (const piece of [pt, ...(pt.more || [])]) {
    const rings = piece.rings && piece.rings.length ? piece.rings : [piece.region], outer = rings[0], holes = rings.slice(1);
    const points = piece.points || [], breaklines = (piece.breaklines || []).filter((b) => b.pts && b.pts.length >= 2 && b.name !== 'clip-ground');
    const r = buildSurface({ points, breaklines, boundary: outer.map((p) => ({ x: p.x, y: p.y })) });
    if (!r.surface) { notes.push(...(r.report.errors.length ? r.report.errors : [t('tn.err.flat')])); continue; }
    let sf = r.surface;
    if (holes.length) {
      const F = sf.toFaces(), inHole = (x, y) => holes.some((h) => pointInPoly(x, y, h));
      const faces = F.faces.filter(([a, b, c]) => !inHole((F.pts[a].x + F.pts[b].x + F.pts[c].x) / 3, (F.pts[a].y + F.pts[b].y + F.pts[c].y) / 3));
      const s2 = faces.length ? surfaceFromFaces({ pts: F.pts, faces }) : null;
      if (!s2 || !s2.surface) { notes.push(t('tn.err.holes')); continue; }
      sf = s2.surface;
    }
    const st = sf.stats(), zz = (p) => (fin(p.z) ? p.z : (sf.elevationAt(p.x, p.y, 1e-6) ?? 0));
    parts.push({ surface: sf, problems: [], notes: r.report.notes || [], outer: outer.map((p) => ({ x: p.x, y: p.y, z: zz(p) })), holes: holes.map((h) => h.map((p) => ({ x: p.x, y: p.y, z: zz(p) }))),
      stats: { points: st.points, triangles: st.triangles, minZ: st.minZ, maxZ: st.maxZ, area2d: st.area2d, area3d: st.area3d },
      counts: { features: breaklines.length, points: points.length }, data: { breaklines: breaklines.map((b) => ({ name: b.name, pts: b.pts })), points: [] }, object: obj });
  }
  if (!parts.length) return failed(obj, ...(notes.length ? notes : [t('tn.err.flat')]));
  const B = joinParts(parts, [], []);
  return { ...B, object: obj, clipped: true };
}

export function installTerrainObjects(Project) {
  Project.prototype.proposedFromTerrains = function () { return this.state.proposedFrom === 'terrains'; };

  /** Every design object a terrain can be made of, in the order they are graded. */
  Project.prototype.designObjects = function () {
    const s = this.state, out = [];
    for (const e of this.corridorEntries()) out.push({ kind: 'corridor', id: e.key, alignment: e.a.id, name: e.main ? e.a.name : e.a.name + ' · ' + (e.c.name || e.key) });
    for (const f of s.features || []) if (f.closed && f.use === 'design') out.push({ kind: 'feature', id: f.id, name: f.name });
    for (const p of s.pads || []) if (p.pts.length >= 3) out.push({ kind: 'pad', id: p.id, name: p.name });
    for (const g of s.featureGroups || []) out.push({ kind: 'group', id: g.id, name: g.name });
    return out;
  };

  /** An object's own graded surface, as a terrain-shaped build (memo per object; follows the object's edits). */
  Project.prototype.objectPart = function (kind, id) {
    const key = JSON.stringify([this.surfaceDeps(), this.gradeDeps()]);
    return this.memo('objpart:' + kind + ':' + id, key, () => {
      const obj = this.designObjects().find((o) => o.kind === kind && o.id === id);
      if (!obj) return { ...failed({ kind, id, name: id }, t('tn.obj.gone', { id })), gone: true };
      const eg = this.eg().surface;
      const clipped = this.mergeItems(kind === 'group' ? this.groupItems() : this.designItems()).find((x) => x.id === id && x.kind === kind);   // 0.13 FX.799: the object's clip boundaries
      if (kind === 'group' && !(clipped && clipped.clipPatch && eg)) {
        const g = (this.state.featureGroups || []).find((x) => x.id === id), B = this.groupBuilt(g);
        return { ...B, object: obj, notes: B.notes || [] };
      }
      if (!eg) return failed(obj, t('tn.obj.noground', { name: obj.name }));
      if (kind === 'group') {
        let pt;
        try { pt = clipped.patch(eg); } catch (e) { return failed(obj, t('tn.obj.fail', { name: obj.name })); }
        return clippedPart(obj, pt.problems?.length ? pt : clipped.clipPatch(eg, pt), t);
      }
      const items = this.designItems(), idx = items.findIndex((x) => x.id === id && x.kind === kind);
      if (idx < 0) return failed(obj, t('tn.obj.gone', { id }));
      for (let i = 0; i < idx; i++) if (items[i].kind === 'corridor' && items[i].patch) { try { items[i].patch(eg); } catch { /* an earlier corridor that fails only leaves this one without its targets */ } }   // fills the corridors' lines this one may target
      const item = items[idx];
      let pt;
      try { pt = item.patch ? item.patch(eg) : padPatch(eg, item); } catch (e) { return failed(obj, t('tn.obj.fail', { name: obj.name })); }
      if (pt.problems?.length || !pt.region || pt.region.length < 3) return failed(obj, ...(pt.problems?.length ? pt.problems : [t('tn.obj.nosurface', { name: obj.name })]));
      if (clipped && clipped.clipPatch && !pt.overlay) return clippedPart(obj, clipped.clipPatch(eg, pt), t);   // FX.799: the cut-out stays cut
      const pieces = [pt, ...(pt.more || [])];
      const points = pieces.flatMap((p) => p.points || []), breaklines = pieces.flatMap((p) => p.breaklines || []).filter((b) => b.pts && b.pts.length >= 2);
      const region = pt.region.map((p) => ({ x: p.x, y: p.y }));
      const r = buildSurface({ points, breaklines, boundary: region });
      if (!r.surface) return failed(obj, ...(r.report.errors.length ? r.report.errors : [t('tn.err.flat')]));
      const sf = r.surface, st = sf.stats();
      const outer = pt.region.map((p) => ({ x: p.x, y: p.y, z: fin(p.z) ? p.z : (sf.elevationAt(p.x, p.y, 1e-6) ?? 0) }));
      return { surface: sf, problems: [], notes: r.report.notes || [], outer, holes: [], stats: { points: st.points, triangles: st.triangles, minZ: st.minZ, maxZ: st.maxZ, area2d: st.area2d, area3d: st.area3d },
        counts: { features: breaklines.length, points: points.length }, data: { breaklines: breaklines.map((b) => ({ name: b.name, pts: b.pts })), points: [] }, object: obj };
    });
  };

  /** The build of a terrain made partly or wholly of objects: its own lines (when it has any) and each object, as parts. */
  Project.prototype.joinedBuild = function (tn, linesBuild) {
    const parts = [], problems = [], notes = [];
    if (linesBuild) { if (linesBuild.surface) parts.push({ ...linesBuild, isLines: true }); else if (linesBuild.counts.features || linesBuild.counts.points || tn.boundary) problems.push(...linesBuild.problems); notes.push(...linesBuild.notes); }
    for (const o of tn.objects || []) {
      const P = this.objectPart(o.kind, o.id);
      if (P.surface) parts.push(...(P.parts && P.parts.length > 1 && P.clipped ? P.parts : [P]));
      else if (P.gone) notes.push(P.problems[0]);
      else problems.push(...P.problems.map((w) => (P.object?.name ? P.object.name + ': ' : '') + w));
    }
    if (!parts.length) { const B = joinParts([], problems, notes); return { ...B, problems: problems.length ? problems : B.problems }; }
    if (problems.length) notes.push(...problems);
    return joinParts(parts, [], notes);
  };

  Project.prototype.terrainsOfObject = function (kind, id) {
    return (this.state.terrains || []).filter((tn) => (tn.objects || []).some((o) => o.kind === kind && o.id === id));
  };

  /** With proposedFrom 'terrains': the objects that are in no terrain that is on (so not in the proposed surface). */
  Project.prototype.objectsOutsideTerrains = function () {
    if (!this.proposedFromTerrains()) return [];
    const held = new Set((this.state.terrains || []).filter((tn) => tn.on !== false && (!tn.use || tn.use === 'design')).flatMap((tn) => (tn.objects || []).map((o) => o.kind + ':' + o.id)));
    return this.designObjects().filter((o) => !held.has(o.kind + ':' + o.id));
  };
}
