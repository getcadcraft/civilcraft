/* SPDX-License-Identifier: Apache-2.0 */
/**
 * extra-surfaces.js — more than one TIN surface in a project (civilcraft#6). No DOM; bin/test-civilcraft-extra-surfaces.mjs drives it.
 *
 * A project has one existing ground (state.surface: built from the points, or a TIN that came from a LandXML / IFC / grid) and may hold
 * any number of EXTRA named TIN surfaces beside it (a stripped surface, a stockpile, a survey of another date):
 *
 *   state.surfaces = [{ id 'sf<n>', name, from?: 'landxml' | 'ifc' | 'grid' | 'offset' | 'levels', show: bool, nPts, nTris }]   the list (this is what undo / history sees)
 *   project.xtins  = Map id → { pts: [{x, y, z}], faces: [[a, b, c]] }                                  the triangles (big: kept out of the history,
 *                    like state.surface.tin; replaced, never changed in place, so an undo step keeps the Map it came from)
 *   project file   `surfaces: [{ id, name, from?, show?, tin: { pts, faces } }]` (only when there are some: older files stay byte-identical;
 *                    older builds ignore the key)
 *
 *   MAX_EXTRA surfaces, MAX_EXTRA_POINTS points in one, MAX_TOTAL_POINTS in all (the file's own limits for the ground are 5 million / 10 million
 *   triangles; what is over is left out and said).
 *
 *   cleanExtraList(list, nextId) → { items: [{ meta, tin }], dropped }       (untrusted: the project file)
 *   installExtraSurfaces(Project) adds:
 *     p.extraList()                     the state's list (never null)
 *     p.addExtraSurfaces(label, items, fn?) → [ids]   items [{ name, pts, faces, from? }]; ONE undo step (fn(state) may change more in it)
 *     p.removeExtraSurface(id) · p.renameExtraSurface(id, name) · p.showExtraSurface(id, on)
 *     p.useExtraAsGround(id)            the extra becomes the existing ground; the old ground is kept as an extra (one undo step)
 *     p.extraBuilt(id) → { surface | null, report }     the Surface of a TIN (memoised on the TIN)
 *     p.extraViews3d() → [{ id, name, surface, contours }]      the ones shown in the 3D scene
 *     p.extraForExport() → [{ id, name, from, surface, pts, faces }]    for the LandXML / IFC writers (every extra with a good surface)
 *     p.extraJSON() → the file's `surfaces` array
 *     p.setExtraTins(map)               (used by the undo step and fromJSON)
 */

import { t } from './i18n.js';
import { surfaceFromFaces } from './tin.js';
import { cleanText } from './project-rows.js';

export const MAX_EXTRA = 24;
export const MAX_EXTRA_POINTS = 5e6;
export const MAX_TOTAL_POINTS = 1e7;
const FROMS = ['landxml', 'ifc', 'grid', 'offset', 'levels'];   // 'offset' = a copy raised or lowered (surface-offset.js); an older build drops the word and keeps the surface
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** A TIN from the file (untrusted) → { pts, faces } | null (needs 3 points and one triangle whose corners are all in the list). */
export function cleanTin(o, maxPts = MAX_EXTRA_POINTS) {
  if (!o || !Array.isArray(o.pts) || !Array.isArray(o.faces)) return null;
  const pts = [];
  for (const q of o.pts.slice(0, maxPts)) { if (!(q && fin(q.x) && fin(q.y) && fin(q.z))) return null; pts.push({ x: q.x, y: q.y, z: q.z }); }   // a hole in the list moves every index after it: refuse
  const faces = o.faces.slice(0, 1e7).filter((f) => Array.isArray(f) && f.length === 3 && f.every((i) => Number.isInteger(i) && i >= 0 && i < pts.length)).map((f) => [f[0], f[1], f[2]]);
  const edges = cleanEdges(o.edges, pts.length);
  return pts.length >= 3 && faces.length ? { pts, faces, ...(edges.length ? { edges } : {}) } : null;
}

/** The triangle sides a LandXML file marked as breaklines, as pairs of point numbers (untrusted). */
export function cleanEdges(list, nPts) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 3e7).filter((e) => Array.isArray(e) && e.length === 2 && e[0] !== e[1] && e.every((i) => Number.isInteger(i) && i >= 0 && i < nPts)).map((e) => [e[0], e[1]]);
}

/** A read surface (LandXML: points may be null = a point the file lists without a height) → { pts, faces } with no holes in the list. */
export function compactTin({ pts, faces, edges }) {
  const at = new Int32Array(pts.length).fill(-1), out = [];
  pts.forEach((q, i) => { if (q && fin(q.x) && fin(q.y) && fin(q.z)) { at[i] = out.length; out.push({ x: q.x, y: q.y, z: q.z }); } });
  const fs = [];
  for (const f of faces) { const a = at[f[0]], b = at[f[1]], c = at[f[2]]; if (a >= 0 && b >= 0 && c >= 0) fs.push([a, b, c]); }
  const es = (edges || []).map(([i, j]) => [at[i], at[j]]).filter(([a, b]) => a >= 0 && b >= 0);
  return { pts: out, faces: fs, ...(es.length ? { edges: es } : {}) };
}

/** 0.13 FX.803: a surface that came from another project file along with a referenced alignment: { file, name, at, role: 'ground' | 'extra' } (untrusted). */
export function cleanSurfaceRef(r) {
  if (!r || typeof r !== 'object') return null;
  const s = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');
  const file = s(r.file, 200), name = s(r.name, 120);
  if (!file && !name) return null;
  const sig = s(r.sig, 16);
  return { file, name, at: s(r.at, 40), role: r.role === 'extra' ? 'extra' : 'ground', ...(/^[0-9a-f]{1,16}$/.test(sig) ? { sig } : {}) };
}

/** The project file's `surfaces` → the list and the Map's entries. `nextId()` hands out an id when one is missing or repeated. */
export function cleanExtraList(list, nextId) {
  const items = [], seen = new Set();
  let dropped = 0, total = 0;
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    if (items.length >= MAX_EXTRA) { dropped++; continue; }
    const tin = cleanTin(x.tin);
    if (!tin) { dropped++; continue; }
    if (total + tin.pts.length > MAX_TOTAL_POINTS) { dropped++; continue; }
    total += tin.pts.length;
    let id = /^sf\d{1,16}$/.test(String(x.id)) ? String(x.id) : '';
    if (!id || seen.has(id)) { do id = nextId(); while (seen.has(id)); }
    seen.add(id);
    const name = cleanText(x.name, 120).trim() || t('xs.name.default');
    const ref = cleanSurfaceRef(x.ref);
    items.push({ meta: { id, name, ...(FROMS.includes(x.from) ? { from: x.from } : {}), ...(ref ? { ref } : {}), show: x.show !== false, nPts: tin.pts.length, nTris: tin.faces.length }, tin });
  }
  return { items, dropped };
}

export function installExtraSurfaces(Project) {
  const P = Project.prototype;
  const tinOf = new WeakMap();   // a TIN → its built Surface (the TIN is replaced, never changed, so this never goes stale)

  Object.defineProperty(P, 'xtins', { configurable: true, get() { return this._xtins || (this._xtins = new Map()); } });
  P.setExtraTins = function (map) { this._xtins = map; this.cache.clear(); };
  P.extraList = function () { return this.state.surfaces || []; };   // FX.672: a read never writes the state (it did, outside any undo step, and the next step's history hint missed o:surfaces)
  const total = (p) => p.extraList().reduce((n, m) => n + m.nPts, 0);

  /** One undo step over the list (state) and the Map (kept as it was). `fn(state, map)` edits the list and returns the Map that replaces it. */
  function step(p, label, fn) {
    const xt0 = p.xtins;
    fn(p.state, p.xtins);
    p.pushStep(p.stepOf(label, p.h.capture(p.state), { xt: xt0 }));
    p.touch('change');
  }

  /** Inside an edit of the state (`st`): add the items that fit (MAX_EXTRA, the point limits, a TIN with a valid triangle). → { ids, taken: [the items kept] }. The caller records the step (setTin / addExtraSurfaces do). */
  P.stageExtras = function (st, items) {
    const list = st.surfaces || (st.surfaces = []), ids = [], taken = [], map = new Map(this.xtins);
    let pts = total(this);
    for (const it of items || []) {
      if (list.length >= MAX_EXTRA) break;
      const tin = cleanTin({ pts: it.pts, faces: it.faces, edges: it.edges });
      if (!tin || pts + tin.pts.length > MAX_TOTAL_POINTS) continue;
      pts += tin.pts.length;
      const id = this.nextId('sf');
      const ref = cleanSurfaceRef(it.ref);
      list.push({ id, name: cleanText(it.name, 120).trim() || t('xs.name.default'), ...(FROMS.includes(it.from) ? { from: it.from } : {}), ...(ref ? { ref } : {}), show: true, nPts: tin.pts.length, nTris: tin.faces.length });
      map.set(id, tin); ids.push(id); taken.push(it);
    }
    if (!list.length) delete st.surfaces;
    this.setExtraTins(map);
    return { ids, taken };
  };

  /** items [{ name, pts, faces, from? }] → the ids added; ONE undo step (fn(state) may change more in it). `ids.taken` = the items that were kept. */
  P.addExtraSurfaces = function (label, items, fn = null) {
    let r = { ids: [], taken: [] };
    step(this, label, (st) => { if (fn) fn(st); r = this.stageExtras(st, items); });
    const ids = r.ids; ids.taken = r.taken;
    return ids;
  };

  /** 0.13 FX.803: the surfaces brought along from a source file (`ref.file` = `file`) are replaced by `items` (each with a `ref`), in ONE undo step
   *  with whatever `fn(state)` changes (the alignment copy). Returns the ids added. */
  P.replaceRefSurfaces = function (label, file, items, fn = null) {
    let r = { ids: [], taken: [] };
    step(this, label, (st) => {
      if (fn) fn(st);
      const drop = new Set((st.surfaces || []).filter((m) => m.ref && m.ref.file === file).map((m) => m.id));
      if (drop.size) { st.surfaces = st.surfaces.filter((m) => !drop.has(m.id)); const map = new Map(this.xtins); for (const id of drop) map.delete(id); this.setExtraTins(map); }
      r = this.stageExtras(st, items);
    });
    return r.ids;
  };
  /** 0.13 FX.803: the id of the surface that stands in for this file's own ground (a referenced ground), or null. */
  P.refGroundId = function () { return (this.state.surfaces || []).find((m) => m.ref?.role === 'ground' && this.xtins.has(m.id))?.id || null; };
  P.refSurfaces = function () { return (this.state.surfaces || []).filter((m) => m.ref); };

  P.removeExtraSurface = function (id) {
    if (!this.xtins.has(id)) return false;
    const name = this.extraList().find((m) => m.id === id)?.name || '';
    step(this, t('xs.undo.remove', { name }), (st) => { st.surfaces = (st.surfaces || []).filter((m) => m.id !== id); if (!st.surfaces.length) delete st.surfaces; const map = new Map(this.xtins); map.delete(id); this.setExtraTins(map); });
    return true;
  };
  P.renameExtraSurface = function (id, name) {
    const nm = cleanText(name, 120).trim();
    if (!nm || !this.extraList().some((m) => m.id === id)) return false;
    return this.change(t('xs.undo.rename'), (st) => { st.surfaces.find((m) => m.id === id).name = nm; });
  };
  P.showExtraSurface = function (id, on) {
    if (!this.extraList().some((m) => m.id === id)) return false;
    return this.change(t('xs.undo.show'), (st) => { st.surfaces.find((m) => m.id === id).show = !!on; });
  };

  P.useExtraAsGround = function (id) {
    const tin = this.xtins.get(id), meta = this.extraList().find((m) => m.id === id);
    if (!tin || !meta) return false;
    // the ground now: its TIN, or the surface built from its points (a TIN of that one, kept as an extra; the points stay in the project)
    const was = this.state.surface.tin, wasName = this.state.surface.name || t('surface.eg');
    let old = was ? { pts: was.pts, faces: was.faces, edges: was.edges, from: was.from } : null;
    if (!old) { const g = this.eg().surface; if (g) old = { ...g.toFaces(), from: undefined }; }
    const xt0 = this.xtins;
    const next = { pts: tin.pts, faces: tin.faces, ...(tin.edges ? { edges: tin.edges } : {}), ...(meta.from === 'grid' || meta.from === 'ifc' ? { from: meta.from } : {}) };
    this.setTin(t('xs.undo.ground', { name: meta.name }), next, (st) => {
      const map = new Map(xt0);
      map.delete(id);
      let list = (st.surfaces || []).filter((m) => m.id !== id);
      if (old && cleanTin(old)) {
        const nid = this.nextId('sf');
        list.push({ id: nid, name: wasName, ...(FROMS.includes(old.from) ? { from: old.from } : {}), show: true, nPts: old.pts.length, nTris: old.faces.length });
        map.set(nid, { pts: old.pts, faces: old.faces, ...(old.edges ? { edges: old.edges } : {}) });
      }
      if (list.length) st.surfaces = list; else delete st.surfaces;
      st.surface.name = meta.name;
      this.setExtraTins(map);
    });
    return true;
  };

  P.extraBuilt = function (id) {
    const tin = this.xtins.get(id);
    if (!tin) return { surface: null, report: { notes: [], errors: [] } };
    let b = tinOf.get(tin);
    if (!b) { b = surfaceFromFaces(tin); tinOf.set(tin, b); }
    return b;
  };
  P.extraViews3d = function () {
    const d = this.state.display;
    return this.extraList().filter((m) => m.show !== false).map((m) => ({ id: m.id, name: m.name, surface: this.extraBuilt(m.id).surface })).filter((x) => x.surface)
      .map((x) => ({ ...x, contours: this.memo('xscontours:' + x.id, this.xtins.get(x.id).pts.length + '|' + d.interval + '|' + (d.smooth || ''), () => this.contoursOf(x.surface)) }));
  };
  P.extraForExport = function () {
    return this.extraList().map((m) => ({ id: m.id, name: m.name, from: m.from, surface: this.extraBuilt(m.id).surface })).filter((x) => x.surface).map((x) => ({ ...x, ...x.surface.toFaces(), marked: this.xtins.get(x.id) }));
  };
  P.extraJSON = function () {
    return this.extraList().filter((m) => this.xtins.has(m.id)).map((m) => ({ id: m.id, name: m.name, ...(m.from ? { from: m.from } : {}), ...(m.ref ? { ref: m.ref } : {}), ...(m.show === false ? { show: false } : {}), tin: this.xtins.get(m.id) }));
  };
}
