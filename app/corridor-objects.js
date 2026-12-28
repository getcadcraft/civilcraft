/* SPDX-License-Identifier: Apache-2.0 */
/**
 * corridor-objects.js — corridors as objects of their own, and alignments referenced from another project file
 * (0.13 FX.780, suggestion #2408 recommendation 5). DOM-free, no strings a person reads.
 *
 * How a corridor is stored (unchanged, so older builds open the file): `alignment.corridor` is the alignment's first corridor (its id
 * is the alignment's id, which is the key merge order and clips use) and `alignment.corridors` = [{ id cr<n>, name, … }] holds the others,
 * each with its own station range. This module is the object view over that: every corridor has a name (the main one may now carry an
 * optional `name`), the alignment it follows, a start and end station, a switch, and its own place in Merge and clip; it can be added,
 * renamed, re-linked to another alignment, ranged and removed without touching the alignment. An old project therefore already is
 * "one corridor per alignment" and looks exactly the same.
 *
 * Across files: `alignment.ref = { file, id, name, at }` marks an alignment that was copied from another project file. The copy
 * (its start, PIs and vertical curves) is kept in this file, so the project opens without the source; the corridors on it are this
 * file's own. Its geometry is read-only here (project.change puts it back, say so with refBlocked) and "Reload" reads the source
 * file again and replaces the copy. So one 10 mile alignment is drawn in one file and each person models a stretch of it in their own.
 *
 *   corridorObjects(state)                      → [{ key, alignment, alignmentName, name, main, on, from, to, c, ref }]
 *   addCorridor(state, aid, nextId, opts)       → key | null          opts { name, from, to, end (alignment end station) }
 *   removeCorridor(state, key) / renameCorridor / setCorridorOn / setCorridorRange(state, key, from, to) / moveCorridor(state, key, aid, nextId)
 *   orderedGeometry(a) / refSnapshot(state) / refRestore(state, snap) → names of the referenced alignments put back
 *   referenceAlignment(state, other, srcId, file, nextId, now) → new alignment id | null
 *   reloadReference(state, aid, other, now)     → { ok, changed, why? }
 *   alignmentsOf(other)                         → [{ id, name, length? }]
 *
 * 0.13 FX.803: a reference can bring more than the alignment. `ref.corridor` (corridors on it, copied with the templates they name) and
 * `ref.ground` (the source's ground surfaces, kept as extra surfaces with a `ref`, see extra-surfaces.js; they stand in for the ground
 * when this file has none of its own) are refreshed from the source with the alignment and are read-only like it. The file is saved as
 * version 2 (project.js usesRefs), so a build that does not know references refuses it.
 *   groundOfProject(project)                    → [{ name, pts, faces, role }] the source's ground, then its extra surfaces
 *   bundleNotes(other, srcId)                   → { targets, joins } what the source corridors use that is NOT brought (counts)
 */

import { t } from './i18n.js';

export const GEOM_KEYS = ['start', 'pis', 'pvis', 'minR', 'design', 'roadStd', 'rail', 'profName', 'superTable'];
export const MAX_CORRIDORS = 20;   // per alignment (the loader's own limit)

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** Every corridor of the project as an object, alignment by alignment: the alignment's own corridor first, then the others. */
export function corridorObjects(state) {
  const out = [];
  for (const a of state.alignments || []) {
    if (a.corridor) out.push({ key: a.id, alignment: a.id, alignmentName: a.name, name: a.corridor.name || a.name, main: true, on: !!a.corridor.on, from: a.corridor.from, to: a.corridor.to, c: a.corridor, ref: a.ref || null });
    for (const c of a.corridors || []) out.push({ key: c.id, alignment: a.id, alignmentName: a.name, name: c.name, main: false, on: !!c.on, from: c.from, to: c.to, c, ref: a.ref || null });
  }
  return out;
}
const find = (state, key) => {
  for (const a of state.alignments || []) {
    if (a.corridor && a.id === key) return { a, c: a.corridor, main: true };
    const i = (a.corridors || []).findIndex((c) => c.id === key);
    if (i >= 0) return { a, c: a.corridors[i], main: false, i };
  }
  return null;
};
export const findCorridor = find;

/** A new corridor on alignment `aid`: the same assembly as the alignment's first corridor, on `from`..`to` (default: from where the last one
 *  ends to the end of the alignment). Returns its key. An alignment with no corridor yet gets its first one (key = the alignment's id). */
export function addCorridor(state, aid, nextId, opts = {}) {
  const a = (state.alignments || []).find((x) => x.id === aid);
  if (!a) return null;
  const main = a.corridor || null;
  if (!main && !(a.corridors || []).length && !opts.assembly) return null;
  const all = [main, ...(a.corridors || [])].filter(Boolean);
  if (all.length >= MAX_CORRIDORS) return null;
  const end = fin(opts.end) ? opts.end : null;
  let from = opts.from, to = opts.to;
  if (!fin(from)) {
    const last = all.reduce((m, y) => Math.max(m, fin(y.to) ? y.to : -Infinity), -Infinity);
    from = Number.isFinite(last) && (end === null || last < end) ? last : fin(a.start) ? a.start : 0;
  }
  if (!fin(to) && end !== null) to = end;
  const base = main || opts.assembly || {};
  const regions = base.regions ? clone(base.regions.slice(-1)).map((r) => ({ ...r, from })) : undefined;
  const c = { on: true, lane: base.lane ?? 12, laneSlope: base.laneSlope ?? 0.02, shoulder: base.shoulder ?? 4, shoulderSlope: base.shoulderSlope ?? 0.04, cut: base.cut ?? 2, fill: base.fill ?? 3, step: base.step ?? 10, from, ...(fin(to) && to > from ? { to } : {}), ...(regions ? { regions } : {}) };
  c.name = opts.name || '';
  const id = 'cr' + String(nextId('cr')).replace(/^\D+/, '');
  (a.corridors ||= []).push({ id, ...c, name: String(c.name).slice(0, 80) });
  // a corridor with no end that is followed by one that starts inside it would overlap: close the one before at the new start
  if (main && !fin(main.to) && fin(from) && from > (fin(main.from) ? main.from : -Infinity)) main.to = from;
  return id;
}

/** Take a corridor away (the alignment stays). Its place in Merge and clip goes with it. */
export function removeCorridor(state, key) {
  const f = find(state, key);
  if (!f) return false;
  if (f.main) f.a.corridor = null; else { f.a.corridors.splice(f.i, 1); if (!f.a.corridors.length) delete f.a.corridors; }
  dropMerge(state, key);
  return true;
}
function dropMerge(state, key) {
  const m = state.merge;
  if (!m) return;
  if (m.order) delete m.order[key];
  for (const c of m.clips || []) if (c.targets) { c.targets = c.targets.filter((x) => x !== key); if (!c.targets.length) c.targets = null; }
}
export function renameCorridor(state, key, name) {
  const f = find(state, key), n = String(name || '').trim().slice(0, 80);
  if (!f) return false;
  if (f.main) { if (n && n !== f.a.name) f.c.name = n; else delete f.c.name; } else f.c.name = n || 'Corridor';   // i18n-ignore: stored fallback, the caller passes its own words
  return true;
}
export function setCorridorOn(state, key, on) { const f = find(state, key); if (!f) return false; f.c.on = !!on; return true; }
/** The station range (undefined = the alignment's start / end). Returns false for an empty or backwards range. */
export function setCorridorRange(state, key, from, to) {
  const f = find(state, key);
  if (!f) return false;
  if (fin(from) && fin(to) && to <= from) return false;
  if (fin(from)) f.c.from = from; else delete f.c.from;
  if (fin(to)) f.c.to = to; else delete f.c.to;
  return true;
}
/** Link a corridor to another alignment (its stations are kept: set the range again if the other alignment is numbered differently).
 *  The alignment's own corridor becomes a corridor of the other with a new id; its place in Merge and clip goes with it. */
export function moveCorridor(state, key, aid, nextId) {
  const f = find(state, key), to = (state.alignments || []).find((x) => x.id === aid);
  if (!f || !to || to.id === f.a.id) return null;
  if ([to.corridor, ...(to.corridors || [])].filter(Boolean).length >= MAX_CORRIDORS) return null;
  if (!f.main) {
    f.a.corridors.splice(f.i, 1); if (!f.a.corridors.length) delete f.a.corridors;
    (to.corridors ||= []).push(f.c);
    return key;
  }
  const id = 'cr' + String(nextId('cr')).replace(/^\D+/, ''), c = clone(f.c);
  c.name = f.c.name || f.a.name;
  f.a.corridor = null;
  (to.corridors ||= []).push({ id, ...c });
  const m = state.merge;
  if (m?.order && key in m.order) { m.order[id] = m.order[key]; delete m.order[key]; }
  for (const k of m?.clips || []) if (k.targets) k.targets = k.targets.map((x) => (x === key ? id : x));
  return id;
}

// ------------------------------------------------------------------------------------------------ alignments from another file
/** The part of an alignment that comes from the other file (the rest is this project's: name, corridors, sample lines). */
export const CORR_KEYS = ['corridor', 'corridors'];
/** The keys that come from the source for this alignment: the geometry, and the corridors when they were brought along. */
export const keysOf = (a) => (a?.ref?.corridor ? [...GEOM_KEYS, ...CORR_KEYS] : GEOM_KEYS);
export function orderedGeometry(a) { return JSON.stringify(keysOf(a).map((k) => a[k] === undefined ? null : a[k])); }
/** Before an edit: the geometry of every referenced alignment. */
export function refSnapshot(state) {
  const m = new Map();
  for (const a of state.alignments || []) if (a.ref) m.set(a.id, { sig: orderedGeometry(a), geom: JSON.stringify(Object.fromEntries(keysOf(a).filter((k) => a[k] !== undefined).map((k) => [k, a[k]]))), keys: keysOf(a) });
  return m;
}
/** After an edit: put back any referenced alignment whose geometry an edit changed. Returns the names that were put back. */
export function refRestore(state, snap) {
  const back = [];
  if (!snap?.size) return back;
  for (const a of state.alignments || []) {
    const s = snap.get(a.id);
    if (!s || !a.ref || orderedGeometry(a) === s.sig) continue;
    for (const k of s.keys) delete a[k];
    Object.assign(a, JSON.parse(s.geom));
    back.push(a.name);
  }
  return back;
}
export function alignmentsOf(other) {
  return (other?.alignments || []).map((a) => ({ id: a.id, name: a.name, pis: a.pis.length }));
}
/** The corridors of the source alignment, ready to sit on a new alignment: ids that are free here, and the templates they name copied
 *  into this file (the same id when this file has it with the same content, else a new one). */
function bringCorridors(state, other, src, nextId) {
  const corridor = src.corridor ? clone(src.corridor) : null;
  const more = (src.corridors || []).map((c) => ({ ...clone(c), id: 'cr' + String(nextId('cr')).replace(/^\D+/, '') }));
  const tpls = new Map((other?.templates || []).map((x) => [x.id, x]));
  const mine = (state.templates ||= []), remap = new Map();
  const take = (c) => {
    for (const r of c?.regions || []) for (const side of [r.L, r.R]) for (const u of [...(side?.uses || []), side?.end]) {
      if (!u || !u.tpl) continue;
      if (!remap.has(u.tpl)) {
        const t0 = tpls.get(u.tpl);
        if (!t0) remap.set(u.tpl, u.tpl);
        else {
          const same = mine.find((x) => x.id === t0.id);
          if (!same) { mine.push(clone(t0)); remap.set(u.tpl, t0.id); }
          else if (JSON.stringify({ ...same, id: 0, source: 0 }) === JSON.stringify({ ...t0, id: 0, source: 0 })) remap.set(u.tpl, t0.id);
          else { const id = 'tp' + String(nextId('tp')).replace(/^\D+/, ''); mine.push({ ...clone(t0), id }); remap.set(u.tpl, id); }
        }
      }
      u.tpl = remap.get(u.tpl);
    }
  };
  take(corridor); more.forEach(take);
  if (!mine.length) delete state.templates;
  return { corridor, more };
}
/** What the source's corridors on this alignment use that stays in the source file: targets (feature lines, other alignments) and their joins to pads/roads. */
export function bundleNotes(other, srcId) {
  const src = (other?.alignments || []).find((a) => a.id === srcId);
  const cs = src ? [src.corridor, ...(src.corridors || [])].filter(Boolean) : [];
  let targets = 0;
  for (const c of cs) { targets += (c.targets || []).length; for (const r of c.regions || []) for (const side of [r.L, r.R]) for (const u of [...(side?.uses || []), side?.end]) targets += Object.keys(u?.targets || {}).length; }
  const clips = (other?.merge?.clips || []).filter((k) => (k.targets || []).some((x) => cs.some((c) => c === src.corridor ? x === src.id : x === c.id))).length;
  return { targets, clips };
}
/** The source project's ground, as TINs: its existing ground first (role 'ground'), then its extra surfaces (role 'extra'). `project` = a Project read from the source file. */
export function groundOfProject(project) {
  const out = [];
  try {
    const g = project.eg().surface;
    if (g) { const f = g.toFaces(); if (f?.pts?.length >= 3 && f.faces?.length) out.push({ name: project.state.surface.name || t('surface.eg'), pts: f.pts, faces: f.faces, role: 'ground' }); }
    for (const m of project.extraList()) { const tin = project.xtins.get(m.id); if (tin) out.push({ name: m.name, pts: tin.pts, faces: tin.faces, role: 'extra' }); }
  } catch { /* a source whose ground cannot be worked out brings none */ }
  return out;
}
/** Copy alignment `srcId` of the other project's state into this one as a read-only reference. Returns the new alignment's id.
 *  opts.corridor: also the corridors on it (and the templates they name); opts.ground is recorded here, the surfaces are put in by the caller (project.replaceRefSurfaces). */
export function referenceAlignment(state, other, srcId, file, nextId, now = new Date().toISOString(), opts = {}) {
  const src = (other?.alignments || []).find((a) => a.id === srcId);
  if (!src) return null;
  const id = 'a' + String(nextId('a')).replace(/^\D+/, '');
  const a = { id, name: src.name, ...clone(Object.fromEntries(GEOM_KEYS.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]))), corridor: null, sampling: clone(src.sampling), ref: { file: String(file || '').slice(0, 200), id: src.id, name: src.name, at: now, ...(opts.corridor ? { corridor: true } : {}), ...(opts.ground ? { ground: true } : {}) } };
  if (a.start === undefined) a.start = 0;
  if (opts.corridor) { const b = bringCorridors(state, other, src, nextId); a.corridor = b.corridor; if (b.more.length) a.corridors = b.more; }
  (state.alignments ||= []).push(a);
  return id;
}
/** The alignment of the other file that a reference points at (same id and name, else the same name, else the same id), or null. */
export function sourceOf(a, other) {
  const list = other?.alignments || [];
  return list.find((x) => x.id === a.ref.id && x.name === a.ref.name) || list.find((x) => x.name === a.ref.name) || list.find((x) => x.id === a.ref.id) || null;
}
/** Read the source again: the copy is replaced by the other file's alignment with the same id (else the same name). The corridors
 *  on it stay (or, when they were brought along, are replaced too). `changed` is false when the source is the same as the copy. */
export function reloadReference(state, aid, other, now = new Date().toISOString(), nextId = null) {
  const a = (state.alignments || []).find((x) => x.id === aid);
  if (!a?.ref) return { ok: false, why: 'notref' };
  const src = sourceOf(a, other);
  if (!src) return { ok: false, why: 'missing' };
  const before = orderedGeometry(a), oldIds = (a.corridors || []).map((c) => c.id);   // (the ids stay, so merge order and clips keep pointing at them)
  for (const k of keysOf(a)) delete a[k];
  Object.assign(a, clone(Object.fromEntries(GEOM_KEYS.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]))));
  if (a.start === undefined) a.start = 0;
  if (a.ref.corridor) { const b = bringCorridors(state, other, src, nextId || (() => 9000 + Math.floor(Math.random() * 9e6))); a.corridor = b.corridor; b.more.forEach((c, i) => { if (oldIds[i]) c.id = oldIds[i]; }); if (b.more.length) a.corridors = b.more; }
  a.ref = { ...a.ref, id: src.id, name: src.name, at: now };
  return { ok: true, changed: before !== orderedGeometry(a), srcId: src.id };
}
/** The reference as read from a project file (untrusted). */
export function cleanRef(r) {
  if (!r || typeof r !== 'object') return null;
  const s = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');
  const id = s(r.id, 40), name = s(r.name, 120);
  if (!id && !name) return null;
  return { file: s(r.file, 200), id, name, at: s(r.at, 40), ...(r.corridor === true ? { corridor: true } : {}), ...(r.ground === true ? { ground: true } : {}) };
}
