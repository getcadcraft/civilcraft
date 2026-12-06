/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ref-bundle.js — an alignment referenced from another project file, with that file's ground and the corridors on it brought along
 * (0.13 FX.803). DOM-free, no strings a person reads. The same reference as corridor-objects.js (`alignment.ref`), not a second one:
 * `ref.corridor` / `ref.ground` say what else came with it, so Reload refreshes all of it from the source file.
 *
 * What is brought and where it lives in this file:
 *  - the alignment (plan, profile): the copy FX.780 made;
 *  - its corridors (and the templates they name): on the copy, read-only like the geometry (corridor-objects.js keysOf);
 *  - the source's existing ground and its extra surfaces: extra surfaces here, each with `ref` { file, name, at, role }; the first one with
 *    role 'ground' stands in for the ground while this file has no points, breaklines or surface of its own (project.js eg()).
 * Sample lines and section views then cut it like the file's own ground and corridor. One undo step each way.
 *
 *   referenceWithBundle(project, sourceProject, srcId, file, { ground, corridor, adoptUnits, now }) → { id, ground: n surfaces, notes, unitsAdopted } | null
 *     adoptUnits: an EMPTY file takes the source's units in the same undo step (else the units must already match)
 *   reloadWithBundle(project, aid, sourceProject, file, { now })  → { ok, why?, changed, groundChanged, ground: n }
 *     why 'missing': the source has no such alignment; nothing was changed
 *   describeRef(project, a) → { file, at, corridors: n, ground: [{ name, role, nPts, nTris }], notes }  what a reference holds (for the panel)
 */
import * as CO from './corridor-objects.js';
import { t } from './i18n.js';

const items = (sourceProject, file, now) => CO.groundOfProject(sourceProject).map((g) => ({ ...g, ref: { file, name: g.name, at: now, role: g.role } }));

/** A file with nothing in it yet (a new file): the units of the first thing referenced may be taken over. */
export function emptyFile(p) {
  const s = p.state;
  return !p.points.length && !s.surface.tin && !p.extraList().length && !(s.alignments || []).length && !(s.pads || []).length && !(s.features || []).length && !(s.parcels || []).length && !s.network && !(s.surface.breaklines || []).length;
}

export function referenceWithBundle(p, sourceProject, srcId, file, opts = {}) {
  const now = opts.now || new Date().toISOString(), other = sourceProject.state;
  if (!(other.alignments || []).some((a) => a.id === srcId)) return null;
  const grounds = opts.ground ? items(sourceProject, file, now) : [];
  const o = { corridor: !!opts.corridor, ground: grounds.length > 0 };
  let id = null;
  const adopt = !!opts.adoptUnits && emptyFile(p) && other.units !== p.state.units;
  const fn = (st) => { if (adopt) st.units = other.units; id = CO.referenceAlignment(st, other, srcId, file, (x) => p.nextId(x), now, o); };
  if (grounds.length) p.replaceRefSurfaces(t('co.undo.ref'), file, grounds, fn);
  else p.change(t('co.undo.ref'), fn, { refOk: true });
  return id ? { id, ground: grounds.length, notes: CO.bundleNotes(other, srcId), unitsAdopted: adopt ? other.units : null } : null;
}

export function reloadWithBundle(p, aid, sourceProject, file, opts = {}) {
  const now = opts.now || new Date().toISOString(), other = sourceProject.state;
  const a = (p.state.alignments || []).find((x) => x.id === aid);
  if (!a?.ref) return { ok: false, why: 'notref' };
  if (!CO.sourceOf(a, other)) return { ok: false, why: 'missing' };
  const oldFile = a.ref.file, hadGround = !!a.ref.ground;
  const grounds = hadGround ? items(sourceProject, file, now) : [];
  let r = null;
  const fn = (st) => {
    r = CO.reloadReference(st, aid, other, now, (x) => p.nextId(x));
    const b = st.alignments.find((x) => x.id === aid);
    if (r.ok && b) { b.ref.file = String(file || b.ref.file).slice(0, 200); if (hadGround && !grounds.length) delete b.ref.ground; }
  };
  const before = groundSig(p);
  if (hadGround) p.replaceRefSurfaces(t('co.undo.reload'), oldFile, grounds, fn);
  else p.change(t('co.undo.reload'), fn, { refOk: true });
  return { ...r, groundChanged: hadGround && grounds.length > 0 && before !== groundSig(p), ground: grounds.length };
}

/** A fingerprint of the referenced surfaces' triangles (names, sizes and the corner values): equal when a reload brought the same ground. */
export function groundSig(p) {
  let h = 2166136261 >>> 0;
  const mix = (v) => { const x = Math.round(v * 1e6); h = Math.imul(h ^ (x & 0xffffffff), 16777619) >>> 0; h = Math.imul(h ^ Math.floor(x / 4294967296), 16777619) >>> 0; };
  for (const m of p.refSurfaces()) { const tin = p.xtins.get(m.id); if (!tin) continue; mix(tin.pts.length); mix(tin.faces.length); for (const q of tin.pts) { mix(q.x); mix(q.y); mix(q.z); } for (const f of tin.faces) { mix(f[0]); mix(f[1]); mix(f[2]); } }
  return h.toString(16);
}

/** What a reference holds, for the panel: the corridors on it, the referenced surfaces and what the source's corridors use that was not brought. */
export function describeRef(p, a, sourceNotes = null) {
  const ref = a?.ref;
  if (!ref) return null;
  return {
    file: ref.file, at: ref.at, name: ref.name,
    corridor: !!ref.corridor, ground: !!ref.ground,
    corridors: ref.corridor ? CO.corridorObjects(p.state).filter((c) => c.alignment === a.id).length : 0,
    surfaces: p.refSurfaces().filter((m) => m.ref.file === ref.file).map((m) => ({ id: m.id, name: m.name, role: m.ref.role, nPts: m.nPts, nTris: m.nTris })),
    ownGround: p.egHasOwn?.() || false,
    notes: sourceNotes,
  };
}
