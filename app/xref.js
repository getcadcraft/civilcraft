/* SPDX-License-Identifier: Apache-2.0 */
/**
 * xref.js — external references between project files (0.16 FX.981). DOM-free, no strings a person reads (the panel owns those).
 *
 * A large job is split across files (survey, alignments, one corridor file per zone, a site model, ...). A file can reference
 * surfaces and alignments of another project file: they are read in place (a copy kept up to date from the source), can be snapped
 * to, used as a corridor's alignment, as the ground, as a volume surface, and merged into a finish grade; they cannot be edited
 * from the file that references them (alignments: corridor-objects.js refRestore; surfaces: read-only extra surfaces with a `ref`),
 * and they follow the source: checkSources() says which changed, refreshFile() reads them again in ONE undo step.
 * A "container" file holds only references (containerInfo), for viewing the whole job.
 * It builds on FX.780 / FX.803 (corridor-objects.js, ref-bundle.js, extra-surfaces.js): the same `ref` marks, no second kind.
 *
 *   surfacesOf(sourceProject)    → [{ name, pts, faces, role, kind: 'ground'|'extra'|'finish' }]  what a file offers: its ground, its extra surfaces,
 *                                   and its finish grade (the proposed surface its pads and corridors make)
 *   listSource(sourceProject)    → { units, surfaces: [{ name, kind, nPts, nTris }], alignments: [{ id, name, pis, corridors }] }
 *   referenceFile(p, source, file, { surfaces: [name] | '*', alignments: [id] | '*', corridor, adoptUnits, now })
 *                                → { ok, why?, surfaces: n, alignments: [id], skipped: [name], unitsAdopted }   ONE undo step
 *   refsOf(p)                    → [{ file, at, alignments: [{ id, name, corridor }], surfaces: [{ id, name, role, nPts, nTris }] }]  grouped by source file
 *   checkSources(p, sources)     sources = Map(file name → source Project) → [{ file, found, items: [{ kind, name, state: 'same'|'changed'|'missing' }] }]
 *   refreshFile(p, source, file, { now })  → { ok, why?, changed, alignments: n, surfaces: n, missing: [name] }   ONE undo step; names no longer in the source stay as they were
 *   unreference(p, file)         the file's references taken out (one undo step) → n removed
 *   containerInfo(p)             → { container: bool, files: n, own: bool }   container = it has references and nothing of its own
 */
import * as CO from './corridor-objects.js';
import { emptyFile } from './ref-bundle.js';
import { t } from './i18n.js';

const MAX_FILES = 40;

/** A fingerprint of a surface's triangles (sizes and corner values). */
export function tinSig(pts, faces) {
  let h = 2166136261 >>> 0;
  const mix = (v) => { const x = Math.round(v * 1e6); h = Math.imul(h ^ (x & 0xffffffff), 16777619) >>> 0; h = Math.imul(h ^ Math.floor(x / 4294967296), 16777619) >>> 0; };
  mix(pts.length); mix(faces.length);
  for (const q of pts) { mix(q.x); mix(q.y); mix(q.z); }
  for (const f of faces) { mix(f[0]); mix(f[1]); mix(f[2]); }
  return h.toString(16);
}

export function surfacesOf(source) {
  const out = [];
  for (const g of CO.groundOfProject(source)) out.push({ ...g, kind: g.role === 'ground' ? 'ground' : 'extra' });
  try {
    const fg = source.graded().surface;
    const f = fg?.toFaces?.();
    if (f?.pts?.length >= 3 && f.faces?.length) out.push({ name: (source.state.name || t('xref.finish.base')).slice(0, 80) + ' — ' + t('xref.finish'), pts: f.pts, faces: f.faces, role: 'extra', kind: 'finish' });
  } catch { /* a file whose finish grade cannot be worked out offers none */ }
  return out;
}

export function listSource(source) {
  const s = source.state;
  return {
    units: s.units,
    surfaces: surfacesOf(source).map((g) => ({ name: g.name, kind: g.kind, nPts: g.pts.length, nTris: g.faces.length })),
    alignments: CO.alignmentsOf(s).map((a) => ({ id: a.id, name: a.name, pis: a.pis, corridors: CO.corridorObjects(s).filter((c) => c.alignment === a.id).length })),
  };
}

const refItem = (g, file, now) => ({ name: g.name, pts: g.pts, faces: g.faces, ref: { file, name: g.name, at: now, role: g.role, sig: tinSig(g.pts, g.faces) } });

export function referenceFile(p, source, file, opts = {}) {
  const now = opts.now || new Date().toISOString(), other = source.state, f = String(file || '').slice(0, 200);
  if (!f) return { ok: false, why: 'nofile' };
  if (other.units !== p.state.units && !emptyFile(p)) return { ok: false, why: 'units', units: other.units };
  const have = new Set((p.state.alignments || []).filter((a) => a.ref?.file === f).map((a) => a.ref.name));
  const alist = CO.alignmentsOf(other).filter((a) => opts.alignments === '*' || (opts.alignments || []).includes(a.id));
  const offered = surfacesOf(source), want = opts.surfaces === '*' ? offered : offered.filter((g) => (opts.surfaces || []).includes(g.name));
  const skipped = (opts.surfaces && opts.surfaces !== '*' ? opts.surfaces : []).filter((n) => !offered.some((g) => g.name === n));
  const fresh = alist.filter((a) => !have.has(a.name));
  if (!want.length && !fresh.length) return { ok: false, why: alist.length ? 'already' : 'nothing', skipped };
  const adopt = !!opts.adoptUnits && emptyFile(p) && other.units !== p.state.units;
  const ids = [];
  const fn = (st) => {
    if (adopt) st.units = other.units;
    for (const a of fresh) { const id = CO.referenceAlignment(st, other, a.id, f, (x) => p.nextId(x), now, { corridor: !!opts.corridor, ground: want.length > 0 }); if (id) ids.push(id); }
  };
  // the surfaces of this file already referenced and not asked for again stay: only the asked-for names are replaced
  const keep = p.refSurfaces().filter((m) => m.ref.file === f && !want.some((g) => g.name === m.name)).map((m) => ({ m, tin: p.xtins.get(m.id) })).filter((x) => x.tin)
    .map(({ m, tin }) => ({ name: m.name, pts: tin.pts, faces: tin.faces, ref: m.ref }));
  const items = [...keep, ...want.map((g) => refItem(g, f, now))];
  if (items.length) p.replaceRefSurfaces(t('xref.undo.add'), f, items, fn);
  else p.change(t('xref.undo.add'), fn, { refOk: true });
  return { ok: true, surfaces: want.length, alignments: ids, skipped, unitsAdopted: adopt ? other.units : null };
}

export function refsOf(p) {
  const by = new Map();
  const slot = (file, at) => { let e = by.get(file); if (!e) by.set(file, (e = { file, at: at || '', alignments: [], surfaces: [] })); if (at && at > e.at) e.at = at; return e; };
  for (const a of p.state.alignments || []) if (a.ref) slot(a.ref.file || '', a.ref.at).alignments.push({ id: a.id, name: a.name, corridor: !!a.ref.corridor });
  for (const m of p.refSurfaces()) slot(m.ref.file || '', m.ref.at).surfaces.push({ id: m.id, name: m.name, role: m.ref.role, nPts: m.nPts, nTris: m.nTris });
  return [...by.values()].slice(0, MAX_FILES);
}

/** The corridors of an alignment without their ids (a copy gets ids of its own). */
const corrSig = (a) => JSON.stringify([a.corridor, a.corridors || []], (k, v) => (k === 'id' ? undefined : v));

/** Does the source still match what was read? Surfaces by the fingerprint taken at reading (older references: by the copy), alignments by their geometry. */
export function checkSources(p, sources) {
  return refsOf(p).map((g) => {
    const source = sources instanceof Map ? sources.get(g.file) : sources?.[g.file];
    if (!source) return { file: g.file, found: false, items: [] };
    const offered = new Map(surfacesOf(source).map((x) => [x.name, x]));
    const items = [];
    for (const s of g.surfaces) {
      const m = p.state.surfaces.find((x) => x.id === s.id), src = offered.get(s.name);
      if (!src) { items.push({ kind: 'surface', name: s.name, state: 'missing' }); continue; }
      const was = m?.ref?.sig, tin = p.xtins.get(s.id);
      const now = tinSig(src.pts, src.faces);
      items.push({ kind: 'surface', name: s.name, state: (was ? was === now : tin && tinSig(tin.pts, tin.faces) === now) ? 'same' : 'changed' });
    }
    for (const a of g.alignments) {
      const mine = p.state.alignments.find((x) => x.id === a.id), src = mine && CO.sourceOf(mine, source.state);
      if (!src) { items.push({ kind: 'alignment', name: a.name, state: 'missing' }); continue; }
      const same = CO.orderedGeometry({ ...mine, ref: undefined }) === CO.orderedGeometry({ ...src }) && (!mine.ref.corridor || corrSig(mine) === corrSig(src));
      items.push({ kind: 'alignment', name: a.name, state: same ? 'same' : 'changed' });
    }
    return { file: g.file, found: true, items };
  });
}

export function refreshFile(p, source, file, opts = {}) {
  const now = opts.now || new Date().toISOString(), other = source.state, f = String(file || '');
  const aligns = (p.state.alignments || []).filter((a) => a.ref?.file === f);
  const mine = p.refSurfaces().filter((m) => m.ref.file === f);
  if (!aligns.length && !mine.length) return { ok: false, why: 'none' };
  const offered = new Map(surfacesOf(source).map((x) => [x.name, x]));
  const missing = [];
  const items = mine.map((m) => {
    const src = offered.get(m.name), tin = p.xtins.get(m.id);
    if (!src) { missing.push(m.name); return tin ? { name: m.name, pts: tin.pts, faces: tin.faces, ref: m.ref } : null; }
    return refItem(src, f, now);
  }).filter(Boolean);
  const before = refsSig(p, f);
  let nAl = 0;
  const fn = (st) => {
    for (const a of aligns) {
      const r = CO.reloadReference(st, a.id, other, now, (x) => p.nextId(x));
      if (r.ok) nAl++; else missing.push(a.ref.name);
    }
  };
  if (items.length) p.replaceRefSurfaces(t('xref.undo.refresh'), f, items, fn);
  else p.change(t('xref.undo.refresh'), fn, { refOk: true });
  return { ok: true, changed: before !== refsSig(p, f), alignments: nAl, surfaces: items.length - missing.filter((n) => mine.some((m) => m.name === n)).length, missing };
}
function refsSig(p, f) {
  const al = (p.state.alignments || []).filter((a) => a.ref?.file === f).map((a) => CO.orderedGeometry(a)).join('|');
  const sf = p.refSurfaces().filter((m) => m.ref.file === f).map((m) => { const tin = p.xtins.get(m.id); return m.name + ':' + (tin ? tinSig(tin.pts, tin.faces) : ''); }).join('|');
  return al + '#' + sf;
}

export function unreference(p, file) {
  const f = String(file || '');
  const ids = (p.state.alignments || []).filter((a) => a.ref?.file === f).map((a) => a.id), sids = p.refSurfaces().filter((m) => m.ref.file === f);
  if (!ids.length && !sids.length) return 0;
  const drop = new Set(ids);
  p.replaceRefSurfaces(t('xref.undo.remove'), f, [], (st) => { st.alignments = (st.alignments || []).filter((a) => !drop.has(a.id)); });
  return ids.length + sids.length;
}

export function containerInfo(p) {
  const refs = refsOf(p), own = !emptyFileIgnoringRefs(p);
  return { container: refs.length > 0 && !own, files: refs.length, own };
}
function emptyFileIgnoringRefs(p) {
  const s = p.state;
  return !p.points.length && !s.surface.tin && !p.extraList().some((m) => !m.ref) && !(s.alignments || []).some((a) => !a.ref) && !(s.pads || []).length && !(s.features || []).length && !(s.parcels || []).length && !s.network && !(s.surface.breaklines || []).length;
}
