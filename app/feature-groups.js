/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-groups.js — Feature groups (0.13 FX.777, suggestion #2408 recommendation 1). No DOM; the Node test drives it
 * (bin/test-civilcraft-groups-1203.mjs).
 *
 * A feature group is a design object made of feature lines (and survey points) that grades as ONE object, like a pad:
 *
 *   state.featureGroups = [{ id 'fg<n>', name, on, members: [{ kind: 'line', id: feature line id } | { kind: 'point', id: point number }],
 *                            boundary: feature line id | null }]
 *
 *   members    what the group is made of. `kind` is the open end of the list: a later kind (a feature template, lane
 *              `templates`) is one more entry in KINDS and one more case in membersOf(); older builds ignore the key.
 *              A feature line may be a member of any number of groups.
 *   boundary   the closed feature line the group's surface ends on. Without one the surface ends at the outline round its
 *              lines and points (their convex hull).
 *   on         laid into the project's proposed surface (project.gradeItems: a grading item of kind 'group' with the group's
 *              id), so merge order and clip boundaries apply to it as to a pad or a corridor.
 *
 * How a group relates to a terrain: a group IS a terrain made of design lines. Its own surface is built by the same code
 * (terrains.js buildTerrain: its lines are breaklines, its points are spot elevations, the boundary or the hull is its edge)
 * and lies into the proposed surface by the same item (terrains.js terrainItem), as ONE merge item. A terrain is a plain surface
 * you fill by hand; a group is a design object that shows up in Merge and clip, in the terrain-template shapes and in the
 * Project browser, and its members are shared with other groups and terrains.
 *
 *   cleanGroup(obj) → group | null                          (untrusted: the project file)
 *   membersOf(g) → { lines: [id], points: [number] }
 *   groupAsTerrain(g) → the terrain-shaped record terrains.js builds from
 *   groupDeps(state, pointsVersion) → string               what the groups depend on (for the project's memo keys)
 *   installFeatureGroups(Project)                          adds p.groupBuilt(g), p.groupItems(), p.groupDeps(), p.groupOutline(id)
 */

import { t } from './i18n.js';
import { buildTerrain, terrainItem } from './terrains.js';
import { cleanLimits } from './line-limits.js';

export const MAX_GROUPS = 200;
/** An add-on's definition of an intersection corridor: plain data, kept word for word (at most 400,000 characters), never read here. */
function keepDef(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || !/^[a-z][a-z0-9-]{1,63}$/.test(String(d.by))) return null;
  try { const s = JSON.stringify(d); return s.length <= 400000 ? JSON.parse(s) : null; } catch { return null; }
}
export const KINDS = ['line', 'point', 'template', 'offset', 'curve'];   // the kinds a member can be; 'template' = a feature template (0.13 FX.779, feature-templates.js)
const MAX_MEMBERS = 5000;
const lineId = (v) => (/^f\d{1,16}$/.test(String(v)) ? String(v) : null);

export function cleanGroup(o) {
  if (!o || typeof o !== 'object') return null;
  const seen = new Set(), members = [];
  for (const m of (Array.isArray(o.members) ? o.members : []).slice(0, MAX_MEMBERS * 2)) {
    if (!m || typeof m !== 'object' || !KINDS.includes(m.kind)) continue;
    const id = m.kind === 'line' ? lineId(m.id) : m.kind === 'template' ? (/^ft\d{1,16}$/.test(String(m.id)) ? String(m.id) : null) : m.kind === 'offset' ? (o.ix === true && /^(?!rt|f\d)[a-z]+\d{1,16}$/.test(String(m.id)) ? String(m.id) : null) : m.kind === 'curve' ? (o.ix === true && /^rt\d{1,16}$/.test(String(m.id)) ? String(m.id) : null) : (typeof m.id === 'string' || typeof m.id === 'number') && String(m.id).trim() ? String(m.id).slice(0, 60) : null;
    if (!id || seen.has(m.kind + ':' + id)) continue;
    seen.add(m.kind + ':' + id);
    members.push({ kind: m.kind, id, ...(m.kind === 'offset' ? { ...(cleanLimits(m) || {}), ...(/^[a-z]+\d{1,16}$/.test(String(m.meet)) ? { meet: String(m.meet) } : {}) } : {}), ...(o.ix === true && m.plan === true ? { plan: true } : {}) });   // offset, curve: an intersection corridor's (intersection-corridor.js)
    if (members.length >= MAX_MEMBERS) break;
  }
  return {
    id: /^fg\d{1,16}$/.test(String(o.id)) ? String(o.id) : null,
    name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || t('fg.name.default'),
    on: o.on !== false,
    members, boundary: lineId(o.boundary),
    ...(o.ix === true ? { ix: true } : {}),   // s-3311: an intersection corridor (intersection-corridor.js)
    ...(o.ix !== true && o.ixg === true ? { ixg: true } : {}),   // s-3311 round 2: a plain feature group that the Intersection grading panel also lists (feature lines only)
    ...((o.ix === true || o.ixg === true) && Array.isArray(o.holes) && o.holes.some(lineId) ? { holes: [...new Set(o.holes.slice(0, 200).map(lineId).filter(Boolean))] } : {}),
    ...(o.ix === true && o.plan === true ? { plan: true } : {}), ...(o.ix === true && keepDef(o.def) ? { def: keepDef(o.def) } : {}),
    ...(o.ix === true && o.about && typeof o.about === 'object' ? { about: Object.fromEntries(Object.entries(o.about).slice(0, 20).filter(([k, v]) => /^[a-z]{1,20}$/.test(k) && (typeof v === 'string' || Number.isFinite(v))).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 80) : v])) } : {}),
  };
}

export function membersOf(g) {
  const lines = [], points = [], templates = [];
  for (const m of g.members || []) { if (m.kind === 'line') lines.push(m.id); else if (m.kind === 'point') points.push(m.id); else if (m.kind === 'template') templates.push(m.id); }
  return { lines, points, templates };
}

/** The group as the terrain-shaped record terrains.js builds and lays in. */
export function groupAsTerrain(g) {
  const m = membersOf(g);
  return { id: g.id, name: g.name, on: g.on !== false, features: m.lines, points: m.points, boundary: g.boundary || null, holes: g.holes || [] };
}

const used = (g) => new Set([...membersOf(g).lines, ...(g.holes || []), ...(g.boundary ? [g.boundary] : [])]);
export function groupDeps(state, pointsVersion) {
  const G = state.featureGroups || [];
  if (!G.length) return '';
  const ids = new Set(G.flatMap((g) => [...used(g)]));
  return JSON.stringify(['fg', G.map(({ name, ...r }) => r), (state.features || []).filter((f) => ids.has(f.id)).map((f) => [f.id, f.pts, f.closed, f.stroke]), state.units, G.some((g) => membersOf(g).points.length) ? pointsVersion : 0]);
}
const oneDeps = (g, state, pointsVersion) => { const u = used(g), m = membersOf(g); return JSON.stringify([g.members, g.boundary, g.ix || g.ixg ? [g.holes, g.name, g.plan] : 0, (state.features || []).filter((f) => u.has(f.id)).map((f) => [f.id, f.pts, f.closed, f.name, f.stroke]), state.units, m.points.length ? pointsVersion : 0]); };

export function installFeatureGroups(Project) {
  /** A group's own surface and figures (the same shape as a terrain's; kept until its members change). */
  Project.prototype.groupBuilt = function (g) {
    const tn = groupAsTerrain(g), tpls = membersOf(g).templates;
    return this.memo('group:' + g.id, oneDeps(g, this.state, this.pointsVersion) + (tpls.length ? this.surfaceDeps() + '|' + this.featureTemplateDeps() : '') + (g.ix ? this.ixDeps() : ''), () => {
      // 0.13 FX.779: a feature template in the group adds the design lines it makes (flow line, top of curb, daylight line …) as breaklines of the group's surface
      const extra = [];
      for (const id of tpls) { const ft = this.ftApplied().find((x) => x.id === id); if (ft) this.featureTemplateLines(ft).forEach((b, k) => extra.push({ id: 'f' + (900000000 + extra.length), name: b.name, pts: b.pts, closed: false, use: 'off', __ft: id + ':' + k })); }
      if (extra.length) tn.features = [...tn.features, ...extra.map((x) => x.id)];
      if (g.ix || g.ixg) {   // s-3311: (an intersection grading's edge is traced from its own lines, holes are islands) its offset alignments and curve returns as breaklines, its edge traced from its own lines
        const X = this.ixParts(g);
        tn.features = [...X.lines, ...tn.features.slice(membersOf(g).lines.length)];
        if (X.edge) tn.boundary = X.edge;
        const B = buildTerrain(tn, [...(this.state.features || []), ...extra, ...X.extra], tn.points.length ? this.points : [], this.state.units);
        return { ...B, ...(X.problems.length ? { surface: null, stats: null, problems: X.problems } : {}), notes: [...X.notes, ...B.notes] };
      }
      return buildTerrain(tn, [...(this.state.features || []), ...extra], tn.points.length ? this.points : [], this.state.units);
    });
  };
  Project.prototype.groupDeps = function () { return groupDeps(this.state, this.pointsVersion) + ((this.state.featureGroups || []).some((g) => membersOf(g).templates.length) ? this.featureTemplateDeps() : '') + ((this.state.featureGroups || []).some((g) => g.ix) ? this.ixDeps() : ''); };
  /** The groups that are on, as grading items for the proposed surface (one merge item each). */
  Project.prototype.groupItems = function () {
    return (this.state.featureGroups || []).filter((g) => g.on !== false).map((g) => ({
      ...terrainItem(groupAsTerrain(g), () => this.groupBuilt(g)), kind: 'group', about: { kind: 'group', id: g.id },
    }));
  };
  /** The outline of a group in plan: its boundary line, else the outline round its lines and points; null when it has no surface. */
  Project.prototype.groupOutline = function (id) {
    const g = (this.state.featureGroups || []).find((x) => x.id === id);
    if (!g) return null;
    const B = this.groupBuilt(g);
    return B.outer && B.outer.length >= 3 ? B.outer.map((p) => ({ x: p.x, y: p.y })) : null;
  };
}
