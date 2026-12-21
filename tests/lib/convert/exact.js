/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: this module gives codes and counts; each app words them. */
/**
 * exact.js — MW.1210: an IGES or STEP file as EXACT faces (planes, cylinders, cones, spheres, tori and B-spline surfaces, each with its trim, closed
 * bodies as solids) for the Surfaces workspace, instead of the triangles the Open route makes.
 *
 *   const r = await exactFromEngine(file, { cue, client, signal });
 *     -> { doc, solids, faces, items, left: [{ kind, n }], via: 'own' | 'engine', module }
 *
 * IGES goes through the conversion engine (lib/convert/host.js toStep: any file the engine reads comes out as STEP, in millimeters) and our own STEP
 * reader (lib/nurbs/step.js readStep, whose topology is cleaned by brep.cleanBrep) takes it from there. A STEP file is read by our own reader first
 * and goes through the engine only when that reader refuses it or finds no faces. Nothing here is a copy of another program's code: the route is the
 * two readers we already have, joined. `left` says what the file held that did not come in (a surface kind the reader does not know, a face that
 * would not read, the Surfaces panel's limits). The file's text is not kept: it is read, and only the document is returned.
 *
 *   exactKind(name) -> 'iges' | 'step' | null   (which files this route takes)
 */
import * as N from '../nurbs/index.js';
import { toStep, MAX_BYTES } from './host.js';

/** The Surfaces panel's limits (docs: nurbs-surfaces): curves and surfaces in one patch set, faces sewn into one solid. */
export const LIMITS = { items: 5000, solidFaces: 500 };
const KNOWN = new Set(['PLANE', 'CYLINDRICAL_SURFACE', 'CONICAL_SURFACE', 'SPHERICAL_SURFACE', 'TOROIDAL_SURFACE', 'B_SPLINE_SURFACE_WITH_KNOTS', 'RATIONAL_B_SPLINE_SURFACE', 'B_SPLINE_SURFACE']);

export const exactKind = (name) => { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); const e = m ? m[1].toLowerCase() : ''; return e === 'igs' || e === 'iges' ? 'iges' : e === 'step' || e === 'stp' ? 'step' : null; };

const fail = (code, vars) => { const e = new Error(code); e.code = code; if (vars) e.vars = vars; throw e; };

/** What the STEP text holds that the reader did not bring in: faces by the kind of surface they sit on, against the surfaces read. */
function leftOut(text, doc) {
  const E = N.step.parseP21(text);
  const faces = [];
  for (const e of E.values()) if (e.type === 'ADVANCED_FACE' || e.type === 'FACE_SURFACE') faces.push(e);
  const read = doc.items.filter((i) => i.kind === 'surface').length;
  const short = Math.max(0, faces.length - read);
  if (!short) return { total: faces.length, left: [] };
  const kinds = new Map();
  for (const f of faces) {
    const se = f.params && f.params[2] && typeof f.params[2].ref === 'number' ? E.get(f.params[2].ref) : null;
    const k = se ? (se.type || (se.parts && se.parts.some((p) => p.type === 'B_SPLINE_SURFACE') ? 'B_SPLINE_SURFACE' : (se.parts && se.parts[0] && se.parts[0].type) || '')) : '';
    if (!KNOWN.has(k)) kinds.set(k || 'UNKNOWN', (kinds.get(k || 'UNKNOWN') || 0) + 1);
  }
  const left = [...kinds].map(([kind, n]) => ({ kind: kind.toLowerCase(), n })).sort((a, b) => b.n - a.n);
  const named = left.reduce((n, x) => n + x.n, 0);
  if (named < short) left.push({ kind: 'unread', n: short - named });   // a face of a known kind that would not read (bad knots, loops that do not close)
  return { total: faces.length, left };
}

/** Within the panel's limits: more than LIMITS.items surfaces are cut (counted in `left`), a solid of more than LIMITS.solidFaces faces stays as loose faces. */
function withinLimits(doc, left) {
  let d = doc;
  if (d.items.length > LIMITS.items) {
    const keep = new Set(d.items.slice(0, LIMITS.items).map((i) => i.id));
    left.push({ kind: 'limit_items', n: d.items.length - LIMITS.items });
    d = N.doc.cleanDoc({ ...d, items: d.items.filter((i) => keep.has(i.id)), links: (d.links || []).filter((l) => keep.has(l.a) && keep.has(l.b)), solids: N.solid.solids(d).filter((b) => b.faces.every((f) => keep.has(f))) });
  }
  const big = N.solid.solids(d).filter((b) => b.faces.length > LIMITS.solidFaces);
  if (big.length) {
    left.push({ kind: 'limit_solid', n: big.length });
    d = { ...d, solids: N.solid.solids(d).filter((b) => b.faces.length <= LIMITS.solidFaces) };
  }
  return d;
}

/** @param {{ name: string, size?: number, bytes?: Function, arrayBuffer?: Function }} file  a File or a host file */
export async function exactFromEngine(file, { cue = null, client = null, signal = null } = {}) {
  // `cue` may be a function that makes the busy cue: it is called only when the engine is needed (a STEP our own reader takes shows none), and closed here
  const made = typeof cue === 'function' ? { c: null, open() { return this.c || (this.c = cue()); }, close() { if (this.c) this.c.close(); } } : null;
  try { return await exactRun(file, { cue: made ? null : cue, getCue: made ? () => made.open() : null, client, signal }); } finally { made?.close(); }
}

async function exactRun(file, { cue, getCue, client, signal }) {
  const kind = exactKind(file && file.name);
  if (!kind) fail('nurbs.ui.exact.err.kind');
  if ((file.size || 0) > MAX_BYTES) fail('nurbs.ui.exact.err.too_big', { mb: Math.round(MAX_BYTES / 1048576) });
  const bytes = file.bytes ? await file.bytes() : file.arrayBuffer ? new Uint8Array(await file.arrayBuffer()) : new TextEncoder().encode(String(file.text || ''));   // a host's picked file may hold only its text
  let text = null, via = 'own', module = kind;
  if (kind === 'step') text = new TextDecoder().decode(bytes);
  let doc = null;
  if (text !== null) { try { doc = N.step.readStep(text); } catch (e) { if (e && e.code === 'nurbs.err.step_not') fail('nurbs.ui.exact.err.read', { why: e.code }); doc = null; } if (doc && !doc.items.length) doc = null; }
  if (!doc) {
    let got;
    const c = cue || (getCue && getCue());
    try { got = await toStep(file, { bytes, client, onProgress: c && c.progress, signal: signal || (c && c.signal) }); } catch (e) {
      if (e && e.cancelled) throw e;
      if (e && e.code === 'too_big') fail('nurbs.ui.exact.err.too_big', e.vars);
      fail('nurbs.ui.exact.err.read', { why: String((e && (e.vars && e.vars.why || e.message)) || e).slice(0, 200) });
    }
    via = 'engine'; module = got.module;
    await (c && c.paint && c.paint());
    text = new TextDecoder().decode(got.stepBytes);
    try { doc = N.step.readStep(text); } catch (e) { fail('nurbs.ui.exact.err.read', { why: String((e && e.code) || e).slice(0, 200) }); }
  }
  if (!doc.items.length) fail('nurbs.ui.exact.err.none');
  const lo = leftOut(text, doc);
  text = null;   // the file's text is not kept
  const left = lo.left.slice();
  doc = withinLimits(doc, left);
  // a group of faces the reader could not give exact topology (a face of it was left out, or the faces do not close) is not called a solid: its faces stay loose
  const closes = (b) => { try { return !!N.solid.sew(N.solid.facesOf(doc, b.id).map((i) => ({ surface: i.surface, trim: i.trim || null }))).closed; } catch { return false; } };
  const loose = N.solid.solids(doc).filter((b) => !b.brep && !closes(b));
  if (loose.length) doc = { ...doc, solids: N.solid.solids(doc).filter((b) => !loose.includes(b)) };
  const faces = doc.items.filter((i) => i.kind === 'surface').length;
  return { doc, open: loose.length, solids: N.solid.solids(doc).length, faces, items: doc.items.length, left, via, module, fileFaces: lo.total };
}
