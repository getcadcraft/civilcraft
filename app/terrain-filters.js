/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-filters.js — tags and filters for terrains (0.12 CV.6). No DOM; the Node test drives it (bin/test-civilcraft-cv.mjs).
 *
 * A feature line has a free-text `tag` ("Pond 1", features: featureline.js). A FILTER picks feature lines by what they are:
 *
 *   state.terrainFilters = [{ id 'tf<n>', name, match: { tag, tagExact, text, textExact, zMin, zMax, area } }]
 *     tag / text   words the line's tag / name must contain (any case); with tagExact / textExact the whole tag / name must be them
 *     zMin / zMax  the whole line lies within these elevations (every vertex; either may be null)
 *     area         null | { kind: 'box', x0, y0, x1, y1 } | { kind: 'line', id: closed feature line }: every vertex of the line is
 *                  inside the box / the closed line (the closed line itself is never picked)
 *   All the conditions a filter sets must hold (and); a filter that sets none picks nothing. Feature lines have no layers in
 *   CivilCraft, so there is no layer condition.
 *   terrain.filters = [filter id]   the filters that fed a terrain; Update uses them again
 *
 *   cleanFilter(o) → filter | null                           (untrusted: the project file, an imported file)
 *   hasConditions(match) → bool
 *   matchLine(match, f, byId) → bool
 *   matchingIds(match, features) → [feature line id]         in drawing order
 *   describeMatch(match, t, fmt) → words for a list row
 *   newMembers(tn, ids) → ids the terrain does not hold yet
 *   addByFilters(state, tnId, filterIds) → { ok, added: [ids], matched, perFilter: [{ id, matched, added }] }   adds into the state (call inside project.change); remembers the filters on the terrain
 *   updateTerrain(state, tnId) → the same, from the terrain's own remembered filters
 *   exportFilters(filters) → text · importFilters(text, existing) → { filters, notes }   the small JSON file that carries filters across projects
 */

import { pointInPoly } from './tin.js';

const OBJ_KEY = /^(pad|corridor|feature|group):[A-Za-z]{1,8}\d{1,16}$/;
export const FILTER_FORMAT = 'cadcraft-terrain-filters';
export const MAX_FILTERS = 200;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const num = (v) => (v === null || v === undefined || v === '' ? null : fin(Number(v)) && Math.abs(Number(v)) < 1e9 ? Number(v) : null);

export function cleanMatch(m) {
  const o = m && typeof m === 'object' ? m : {};
  let area = null;
  const a = o.area;
  if (a && typeof a === 'object') {
    if (a.kind === 'box' && [a.x0, a.y0, a.x1, a.y1].every((v) => fin(Number(v)) && Math.abs(Number(v)) < 1e9 && v !== null && v !== '')) {
      const x = [Number(a.x0), Number(a.x1)].sort((p, q) => p - q), y = [Number(a.y0), Number(a.y1)].sort((p, q) => p - q);
      area = { kind: 'box', x0: x[0], y0: y[0], x1: x[1], y1: y[1] };
    } else if (a.kind === 'line' && /^f\d{1,16}$/.test(String(a.id))) area = { kind: 'line', id: String(a.id) };
  }
  let object = null;   // 0.13 FX.778: picks design objects by name and kind (pad, corridor, feature group, closed design line)
  const ob = o.object;
  if (ob && typeof ob === 'object') {
    const kind = ['pad', 'corridor', 'feature', 'group'].includes(ob.kind) ? ob.kind : '', name = str(ob.name, 120), id = /^[A-Za-z]{1,8}\d{1,16}$/.test(String(ob.id)) ? String(ob.id) : null;
    const ids = [...new Set((Array.isArray(ob.ids) ? ob.ids : []).map(String).filter((k) => OBJ_KEY.test(k)))].slice(0, 200);   // 0.13 FX.799: the ticked objects, 'kind:id'
    if (kind || name || id || ids.length) object = { kind, name, exact: ob.exact === true, id, ...(ids.length ? { ids } : {}) };
  }
  return { object, tag: str(o.tag, 120), tagExact: o.tagExact === true, text: str(o.text, 120), textExact: o.textExact === true, zMin: num(o.zMin), zMax: num(o.zMax), area };
}
export function cleanFilter(o) {
  if (!o || typeof o !== 'object') return null;
  return { id: /^tf\d{1,16}$/.test(String(o.id)) ? String(o.id) : null, name: str(o.name, 120) || 'Filter', match: cleanMatch(o.match) };
}
export const hasLineConditions = (m) => !!(m && (m.tag || m.text || fin(m.zMin) || fin(m.zMax) || m.area));
export const hasConditions = (m) => !!(m && (hasLineConditions(m) || m.object));

const textOk = (pat, val, exact) => { const p = pat.toLowerCase(), v = String(val ?? '').toLowerCase(); return exact ? v === p : v.includes(p); };

export function matchLine(m, f, byId) {
  if (!hasLineConditions(m) || !f || !Array.isArray(f.pts) || !f.pts.length || f.construction) return false;   // 0.13 FX.800: construction lines are never picked by a filter
  if (m.tag && !textOk(m.tag, f.tag, m.tagExact)) return false;
  if (m.text && !textOk(m.text, f.name, m.textExact)) return false;
  if (fin(m.zMin) && f.pts.some((p) => !(p.z >= m.zMin - 1e-9))) return false;
  if (fin(m.zMax) && f.pts.some((p) => !(p.z <= m.zMax + 1e-9))) return false;
  if (m.area) {
    if (m.area.kind === 'box') { if (f.pts.some((p) => p.x < m.area.x0 || p.x > m.area.x1 || p.y < m.area.y0 || p.y > m.area.y1)) return false; }
    else {
      const r = byId?.get(m.area.id);
      if (!r || !r.closed || r.pts.length < 3 || r.id === f.id) return false;
      if (f.pts.some((p) => !pointInPoly(p.x, p.y, r.pts))) return false;
    }
  }
  return true;
}

export function matchingIds(m, features) {
  if (!hasLineConditions(m)) return [];
  const byId = new Map((features || []).map((f) => [f.id, f]));
  const out = [];
  for (const f of features || []) if (matchLine(m, f, byId)) out.push(f.id);
  return out;
}

/** 0.13 FX.778: the design objects a filter picks: [{ kind, id, name }] from the project's list (p.designObjects()). */
export function matchingObjects(m, objects) {
  const o = m && m.object;
  if (!o) return [];
  const want = o.name.toLowerCase(), ticked = new Set(o.ids || []);   // 0.13 FX.799: ticked objects (by id, so a rename follows) and/or kind + name
  const byName = !!(o.kind || o.name || o.id);
  return (objects || []).filter((x) => {
    if (ticked.has(x.kind + ':' + x.id)) return true;
    if (!byName) return false;
    if (o.kind && x.kind !== o.kind) return false;
    if (o.id) return x.id === o.id;
    if (!want) return true;
    const n = String(x.name ?? '').toLowerCase();
    return o.exact ? n === want : n.includes(want);
  });
}

/** The terrain's own members (lines, boundary, interior boundaries). */
const held = (tn) => new Set([...(tn.features || []), ...(tn.holes || []), ...(tn.boundary ? [tn.boundary] : [])]);
export const newMembers = (tn, ids) => { const h = held(tn); return ids.filter((id) => !h.has(id)); };

export function describeMatch(m, t, fmt = (v) => String(v), objects = null) {
  const out = [];
  if (m.tag) out.push(t(m.tagExact ? 'tf.d.tag.is' : 'tf.d.tag', { v: m.tag }));
  if (m.text) out.push(t(m.textExact ? 'tf.d.name.is' : 'tf.d.name', { v: m.text }));
  if (fin(m.zMin) && fin(m.zMax)) out.push(t('tf.d.z.both', { a: fmt(m.zMin), b: fmt(m.zMax) }));
  else if (fin(m.zMin)) out.push(t('tf.d.z.min', { a: fmt(m.zMin) }));
  else if (fin(m.zMax)) out.push(t('tf.d.z.max', { b: fmt(m.zMax) }));
  if (m.object?.ids?.length) {   // 0.13 FX.799
    const names = m.object.ids.map((k) => (objects || []).find((x) => x.kind + ':' + x.id === k)?.name).filter((v) => v !== undefined);
    out.push(t('tf.d.objs', { n: m.object.ids.length, count: m.object.ids.length, v: names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '') }));
  }
  if (m.object && (m.object.kind || m.object.name || m.object.id)) out.push(t(m.object.exact || m.object.id ? 'tf.d.obj.is' : 'tf.d.obj', { v: m.object.name || '*', kind: m.object.kind ? t('tf.obj.kind.' + m.object.kind) : t('tf.obj.kind.any') }));
  if (m.area) out.push(m.area.kind === 'box' ? t('tf.d.box', { x0: fmt(m.area.x0), y0: fmt(m.area.y0), x1: fmt(m.area.x1), y1: fmt(m.area.y1) }) : t('tf.d.line', { id: m.area.id }));
  return out.length ? out.join(' · ') : t('tf.d.none');
}

function run(state, tnId, filterIds, remember, objects = []) {
  const tn = (state.terrains || []).find((x) => x.id === tnId);
  if (!tn) return { ok: false, added: [], matched: 0, perFilter: [] };
  const all = new Map((state.terrainFilters || []).map((f) => [f.id, f]));
  const feats = state.features || [], byId = new Map(feats.map((f) => [f.id, f]));
  const have = held(tn), added = [], addedObjects = [], perFilter = [], matchedSet = new Set(), haveObj = new Set((tn.objects || []).map((o) => o.kind + ':' + o.id));
  for (const id of filterIds) {
    const flt = all.get(id);
    if (!flt) continue;
    const ids = matchingIds(flt.match, feats);
    let n = 0;
    for (const lid of ids) {
      matchedSet.add(lid);
      if (have.has(lid)) continue;   // already in the terrain: not added twice
      have.add(lid); tn.features.push(lid); added.push(lid); n++;
      const f = byId.get(lid);
      if (f && f.use === 'eg') f.use = 'off';   // the terrain carries the line now (as adding by hand does)
    }
    for (const o of matchingObjects(flt.match, objects)) {   // 0.13 FX.778
      matchedSet.add(o.kind + ':' + o.id);
      ids.push(o.kind + ':' + o.id);
      if (haveObj.has(o.kind + ':' + o.id)) continue;
      haveObj.add(o.kind + ':' + o.id); (tn.objects ||= []).push({ kind: o.kind, id: o.id }); addedObjects.push(o); n++;
    }
    perFilter.push({ id, matched: ids.length, added: n });
    if (remember) { tn.filters = tn.filters || []; if (!tn.filters.includes(id)) tn.filters.push(id); }
  }
  return { ok: true, added: [...added, ...addedObjects.map((o) => o.kind + ':' + o.id)], addedObjects, matched: matchedSet.size, perFilter };
}
export const addByFilters = (state, tnId, filterIds, objects = []) => run(state, tnId, [...new Set(filterIds)], true, objects);
export function updateTerrain(state, tnId, objects = []) {
  const tn = (state.terrains || []).find((x) => x.id === tnId);
  return run(state, tnId, tn ? [...(tn.filters || [])] : [], false, objects);
}

export function exportFilters(filters) {
  return JSON.stringify({ format: FILTER_FORMAT, version: 1, filters: (filters || []).map((f) => ({ name: f.name, match: f.match })) }, null, 1);
}
/** An imported file's filters, cleaned, given new ids by the caller (id = null) and names kept unique against `existing`. */
export function importFilters(text, existing = []) {
  const notes = [];
  let o;
  try { o = JSON.parse(text); } catch { return { filters: [], notes: ['not-json'] }; }
  const list = Array.isArray(o) ? o : o && o.format === FILTER_FORMAT && Array.isArray(o.filters) ? o.filters : null;
  if (!list) return { filters: [], notes: ['not-filters'] };
  const names = new Set((existing || []).map((f) => f.name.toLowerCase()));
  const out = [];
  for (const raw of list.slice(0, MAX_FILTERS)) {
    const c = cleanFilter(raw);
    if (!c) { notes.push('skipped'); continue; }
    if (c.match.object) { c.match.object.id = null; delete c.match.object.ids; const o = c.match.object; if (!o.kind && !o.name) c.match.object = null; }   // an object of another project: by name only (ticked ids mean nothing here)
    if (c.match.area?.kind === 'line') { c.match.area = null; notes.push('area-line-dropped'); }   // a line of another project means nothing here
    if (!hasConditions(c.match)) { notes.push('skipped'); continue; }   // nothing left of it
    let name = c.name, k = 2;
    while (names.has(name.toLowerCase())) name = c.name + ' ' + k++;
    names.add(name.toLowerCase());
    out.push({ id: null, name, match: c.match });
  }
  return { filters: out, notes };
}
