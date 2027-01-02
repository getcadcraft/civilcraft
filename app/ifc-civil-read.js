/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc-civil-read.js — 0.7.1 71.24: an IFC file into CivilCraft through cc-ifc (./ifc/, the shared reader BimCraft and DetailCraft use).
 * DOM-free; the Node test drives it exactly as the page does.
 *
 *   readCivilIfc(bytes, { units, foot, maxRefTriangles }) → {      (units, foot: the project's; foot = terrain.js projectZUnit, 'ft' = the international foot; 'file' = the file's own)
 *     schema, fileUnit (metres per file unit), units ('m' | 'ft': the project's, or the file's when none is given),
 *     georef: { crs, eastings, northings, height, rotation, scale } | null,
 *     alignments: [{ name, start, pis: [{x, y, r, ls1?, ls2?}], pvis: [{sta, z, L}], from, notes, design, gid (its GlobalId) }],
 *     surfaces: [{ id, name, kind 'eg' | 'design' | 'terrain', pts: [{x, y, z}], faces: [[a, b, c]] }],
 *     refs: [{ id, name, cls, positions: Float64Array (project coordinates), indices: Uint32Array }],
 *     counts, notes: [text] }
 *   layoutToPis(h) → { pis, notes } · layoutToPvis(v, start) → { pvis, notes }   (exported for the test)
 *   applyIfcImport(project, r, { eg, refs, file, label }) → { alignments, eg, refs }   one undo step (setTin when a TIN becomes the
 *     existing ground); `eg` = the index in r.surfaces to use as the existing ground, or -1 (none); the other surfaces and the
 *     elements become project.ifcRefs (shown in 3D as reference, kept while the project is open, not saved in the project file)
 *
 * Where the alignments come from, best first:
 *   IFC 4.3: IfcAlignment > IfcAlignmentHorizontal / IfcAlignmentVertical segments (the layout, "business logic"), the start station
 *     from the IfcReferent with Pset_Stationing at distance 0 (else 0). IFC 4x1: IfcAlignmentCurve with IfcAlignment2DHorizontal
 *     (line, circular arc, clothoid transition segments) and IfcAlignment2DVertical. CivilCraft's own IFC4 / IFC2x3 files: the PI and
 *     PVI tables of pset CadCraft_Alignment. A layout CivilCraft's PI model cannot hold (compound curves, spirals between two arcs,
 *     an alignment that starts or ends in a curve, spirals other than the clothoid) is not made into an alignment; it is said in the
 *     notes and its geometry stays a reference element.
 *   PIs come back as the crossing of the tangents before and after each curve (radius = the arc's, ls1 / ls2 = the spirals'); PVIs as
 *     the crossing of the grades (a parabolic arc's length = the vertical curve's L; a circular vertical arc is taken as a parabola of
 *     the same length and grades, noted).
 * Coordinates: the file's local coordinates through its IfcMapConversion (eastings, northings, rotation, scale) — the grid
 * coordinates of the file's map system — else, for a CivilCraft file without a coordinate system, plus its CadCraft_Site origin;
 * lengths converted from the file's unit to the project's.
 */

import { IfcFile } from './ifc/model.js';
import { Geometry } from './ifc/geometry.js';
import { t } from './i18n.js';
import { buildAlignment } from './alignment.js';   // 0.7.1 71.26 / B: rail transitions
import { railDefaults, cleanRail } from './rail.js';
import { buildProfile } from './profile.js';
import { readFrame, readAlignments, segEnd, KIND_OF, layoutToPis as layoutToPisX, layoutToPvis as layoutToPvisX } from './ifc/align-read.js';   // 2026-11: the alignment reader is shared (lib/ifc)

export { segEnd, KIND_OF };
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
/** CivilCraft's notes come through its translations. */
export const layoutToPis = (h) => layoutToPisX(h, t);
export const layoutToPvis = (v, start = 0) => layoutToPvisX(v, start, t);

// the rail arithmetic stays here (it needs alignment.js / rail.js): the hooks readAlignments calls for a railway
const HOOKS = {
  cant({ pis, start, cant, own, pu }) {
    // 0.7.1 71.26 / B: a railway — each curve's applied cant from the constant cant over its middle (the outer rail's height over the
    // inner one, mm), the rail settings CivilCraft wrote (CadCraft_Alignment.RailSettings), else the defaults with the file's rail head distance
    const al = buildAlignment({ pis, start });
    for (const c of al.curves || []) {
      const mid = (c.sc + c.cs) / 2 - start, sg = cant.segs.find((q) => q.type === 'CONSTANTCANT' && q.d0 <= mid + 1e-6 && mid <= q.d0 + q.len + 1e-6);
      if (sg) { const E = c.ccw ? sg.sr - sg.sl : sg.sl - sg.sr; if (Math.abs(E) > 1e-6) pis[c.piIndex].cant = Math.round(E * 1000) / 1000; }
    }
    return cleanRail(own || { ...railDefaults(pu), base: Math.round(cant.base * 1000) / 1000 }, pu);
  },
  rail: (raw, pu) => cleanRail(raw, pu),
};

// ---------------------------------------------------------------------------- reading

/**
 * civilcraft#7: an IFC 4.3 alignment's vertical layout is clipped to the stretch the horizontal alignment covers, so a design profile
 * that runs before the start or past the end would come back clipped. CivilCraft also writes the whole PVI table in pset CadCraft_Alignment
 * (as IFC4 / IFC2x3 do); when that table gives the same profile as the layout over the stretch the layout covers (within 1 cm), the table
 * is the profile that comes back. An edited file (the layout and the table disagree) keeps what the layout says.
 */
function fullProfiles(fr, list) {
  const { g, P, k } = fr, byGid = new Map();
  for (const [id, sets] of P) if (typeof sets.CadCraft_Alignment?.PVIs === 'string') byGid.set(g.str(g.a(id, 'GlobalId')), sets.CadCraft_Alignment.PVIs);
  for (const a of list) {
    const txt = a.from === 'layout' && a.gid ? byGid.get(a.gid) : null;
    if (!txt) continue;
    const num = (q) => q.split(',').map(Number);
    const tab = txt.split(';').filter(Boolean).map(num).map(([sta, z, L]) => ({ sta: sta * k, z: z * k, L: (L || 0) * k }));
    if (tab.length < 2 || tab.some((q) => !fin(q.sta) || !fin(q.z) || !fin(q.L))) continue;
    const full = buildProfile(tab);
    if (!full.ok) continue;
    if (a.pvis.length >= 2) {
      const lay = buildProfile(a.pvis);
      if (!lay.ok) continue;
      const lo = Math.max(lay.start, full.start), hi = Math.min(lay.end, full.end);
      if (!(hi - lo > 1e-9)) continue;
      let worst = 0;
      for (let i = 0; i <= 64; i++) { const s = lo + (hi - lo) * i / 64, u = lay.elevationAt(s), v = full.elevationAt(s); worst = Math.max(worst, u === null || v === null ? Infinity : Math.abs(u - v)); }
      if (!(worst <= 0.01)) continue;
    }
    a.pvis = tab;
  }
}

export function readCivilIfc(bytes, { units = null, foot = 'ftUS', maxRefTriangles = 2_000_000 } = {}) {
  const f = IfcFile.open(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const fr = readFrame(f, units, foot), { g, geo, rot, sc, fileUnit, pu, toProject, raw } = fr;
  const out = { schema: raw.startsWith('IFC4X1') ? 'IFC4X1' : f.schemaName, fileUnit, units: pu, georef: geo ? { crs: geo.crs?.name || '', eastings: geo.eastings, northings: geo.northings, height: geo.height, rotation: rot, scale: sc } : null, alignments: [], surfaces: [], refs: [], counts: { alignments: 0, surfaces: 0, refs: 0, triangles: 0 }, notes: [] };
  const notes = out.notes;
  // ---- alignments: IFC 4.3 layouts, IFC 4x1 curves, CivilCraft's PI / PVI tables (the shared reader)
  const al = readAlignments(f, { t, frame: fr, hooks: HOOKS });
  out.alignments = al.alignments; notes.push(...al.notes);
  fullProfiles(al.frame, out.alignments);
  const used = al.used;   // products read as alignments or surfaces (not repeated as reference elements)
  out.counts.alignments = out.alignments.length;

  // ---- surfaces and reference elements (geometry through cc-ifc)
  const geom = new Geometry(f);
  // no openings are cut: a terrain keeps every triangle (IFC 4.3 earthworks cuts void the ground they are cut from) and reference
  // elements are for looking at; cutting needs manifold-3d, which CivilCraft does not load
  geom.voids = new Map();
  const skipTypes = new Set(['IFCALIGNMENT', 'IFCALIGNMENTSEGMENT', 'IFCALIGNMENTHORIZONTAL', 'IFCALIGNMENTVERTICAL', 'IFCALIGNMENTCANT', 'IFCREFERENT', 'IFCANNOTATION', 'IFCGRID']);
  let tris = 0, cut = 0;
  for (const pid of geom.products()) {
    const tp = f.type(pid);
    if (used.has(pid) || skipTypes.has(tp) || f.schema.isA(tp, 'IFCSPATIALSTRUCTUREELEMENT') && tp !== 'IFCSITE') continue;
    const name = g.str(g.a(pid, 'Name')) || f.schema.pretty(tp), ot = String(g.str(g.a(pid, 'ObjectType')) || ''), pre = g.enm(g.a(pid, 'PredefinedType'));
    let pieces;
    try { pieces = geom.pieces(pid); } catch { notes.push(t('ifc.in.geom', { name })); continue; }
    const pos = [], idx = [];
    for (const pc of pieces) {
      const m = geom.mesh(pc.geomId), T = pc.matrix;
      if (!m || m.isEmpty) continue;
      const base = pos.length / 3;
      for (let i = 0; i < m.pos.length; i += 3) {
        const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2];
        const w = [T[0] * x + T[4] * y + T[8] * z + T[12], T[1] * x + T[5] * y + T[9] * z + T[13], T[2] * x + T[6] * y + T[10] * z + T[14]];
        pos.push(...toProject(w[0], w[1], w[2]));
      }
      for (const i of m.idx) idx.push(base + i);
    }
    if (!idx.length) continue;
    const terrain = (tp === 'IFCGEOGRAPHICELEMENT' && pre === 'TERRAIN' && !/pad/i.test(ot)) || (tp === 'IFCSITE') || (tp === 'IFCBUILDINGELEMENTPROXY' && /terrain|ground|surface|\btin\b/i.test(ot) && !/pad/i.test(ot));
    if (terrain) {
      // weld the triangles' corners into one point list (a TIN keeps its shape exactly)
      const at = new Map(), pts = [], faces = [];
      const vid = (i) => { const key = pos[i * 3].toFixed(6) + ',' + pos[i * 3 + 1].toFixed(6) + ',' + pos[i * 3 + 2].toFixed(6); let j = at.get(key); if (j === undefined) { j = pts.length; pts.push({ x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2] }); at.set(key, j); } return j; };
      for (let i = 0; i < idx.length; i += 3) { const a = vid(idx[i]), b = vid(idx[i + 1]), c = vid(idx[i + 2]); if (a !== b && b !== c && a !== c) faces.push([a, b, c]); }
      const kind = ot === 'Extra surface' ? 'terrain' : /exist/i.test(ot) || /exist|eg\b|ground/i.test(name) ? 'eg' : /design|graded|proposed/i.test(ot + ' ' + name) ? 'design' : 'terrain';   // i18n-ignore: IFC object type read from the file
      out.surfaces.push({ id: pid, name, kind, pts, faces });
      continue;
    }
    if (tris + idx.length / 3 > maxRefTriangles) { cut++; continue; }
    tris += idx.length / 3;
    out.refs.push({ id: pid, name, cls: f.schema.pretty(tp), positions: Float64Array.from(pos), indices: Uint32Array.from(idx) });
  }
  if (cut) notes.push(t('ifc.in.refs.cut', { n: cut }));
  out.counts.surfaces = out.surfaces.length; out.counts.refs = out.refs.length; out.counts.triangles = tris;
  for (const [text] of geom.notes) notes.push(text);
  return out;
}

// ---------------------------------------------------------------------------- into the project

export function applyIfcImport(project, r, { eg = -1, refs = true, surfaces = true, file = 'file.ifc', label = t('ifc.in.undo') } = {}) {
  const s = project.state, added = [];
  const addAlignments = (st) => {
    for (const a of r.alignments) {
      const id = project.nextId('a');
      st.alignments.push({ id, name: a.name.slice(0, 120), start: a.start, pis: a.pis, pvis: a.pvis, ...(a.design ? { design: a.design } : {}), ...(a.rail ? { rail: a.rail } : {}) });
      added.push(id);
    }
    if (!s.alignments.length && !project.points.length && st.name === t('project.untitled')) st.name = file.replace(/\.[^.]+$/, '').slice(0, 120);
  };
  const surf = eg >= 0 ? r.surfaces[eg] : null;
  // civilcraft#6: the terrain surfaces that are not the existing ground stay in the project as extra TIN surfaces (saved, shown, exported), in the
  // SAME undo step as the rest; the graded ("design") ones, those over the limits and the elements are reference only
  const wantIdx = surfaces ? r.surfaces.map((x, i) => i).filter((i) => i !== eg && r.surfaces[i].kind !== 'design' && r.surfaces[i].faces.length) : [];
  const wantItems = wantIdx.map((i) => ({ name: r.surfaces[i].name, from: 'ifc', pts: r.surfaces[i].pts, faces: r.surfaces[i].faces })), keepIdx = new Set();
  let nExtra = 0;
  const takeExtras = (st) => { const x = project.stageExtras(st, wantItems); nExtra = x.ids.length; x.taken.forEach((it) => keepIdx.add(wantIdx[wantItems.indexOf(it)])); };
  if (surf) project.setTin(label, { pts: surf.pts, faces: surf.faces, from: 'ifc' }, (st) => { st.surface.name = surf.name.slice(0, 120); addAlignments(st); takeExtras(st); });
  else if (wantItems.length) project.addExtraSurfaces(label, [], (st) => { addAlignments(st); takeExtras(st); });
  else if (r.alignments.length) project.change(label, addAlignments);
  const list = [];
  if (refs) {
    r.surfaces.forEach((x, i) => {
      if (i === eg || keepIdx.has(i)) return;
      const pos = new Float64Array(x.pts.length * 3);
      x.pts.forEach((q, j) => { pos[j * 3] = q.x; pos[j * 3 + 1] = q.y; pos[j * 3 + 2] = q.z; });
      list.push({ id: 'ifc' + x.id, name: x.name, cls: 'surface', positions: pos, indices: Uint32Array.from(x.faces.flat()), file });
    });
    for (const x of r.refs) list.push({ ...x, id: 'ifc' + x.id, file });
  }
  project.ifcRefs = [...(project.ifcRefs || []).filter((x) => x.file !== file), ...list];
  if (list.length) project.touch('change');
  return { alignments: added, eg: !!surf, refs: list.length, extra: nExtra };
}
