/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * read.js — cc-sc (0.12 ORS4.46): a .sc or .solidcraft design file read into plain objects. DOM-free and host-neutral:
 * the caller passes its zip reader and a SHA-256.
 *
 * A package (.sc) is a zip: container.json, document.json (the feature list and what the design says about its bodies),
 * blobs/ (imported files), and usually a saved model: cache/model.json + cache/bodies.bin, every finished body exactly
 * (body.js). A .solidcraft file can be the same package or the plain JSON document, which holds no solids.
 * The format is that of the program that writes these files, as its open (MIT or Apache-2.0) format notes and code
 * describe it; this reader is our own. We are not affiliated with its makers.
 *
 *   openDesign(bytes, { unzip, sha256 }) → Promise<design>
 *     unzip(bytes) → Map(name → () => Promise<Uint8Array>); sha256(bytes) → Promise<hex> | null
 *   design = { form: 'package' | 'json', name, units, format: { number, newer }, program, features: [{ id, name, type,
 *       suppressed }], bodies: [Body], cache: { present, used, why, format }, imports: [{ kind: 'step' | 'mesh' |
 *       'inline-step' | 'inline-mesh', name, feature, bytes | text | mesh }], notes: [{ key, vars }] }
 *   Body = { name, feature, featureName, component, componentName, bytes (the stored body: decodeBody),
 *       matrix: 16 numbers column by column | null, color: [r,g,b] 0–255 | null, opacity, look (its name),
 *       faceColors: [{ face, color, opacity }], faceNames: [string], hidden }
 *
 * The file is untrusted: sizes and counts are capped, nothing in it is run, no path in it is ever written to disk.
 */
import { ScError, fail } from './eval.js';

export { ScError } from './eval.js';
export { decodeBody, decodeMeshBlob, checkBrep } from './body.js';
export { tessellate, tolerancesFor, ANGLE, CHORD_MAX, CHORD_MIN, CHORD_REL } from './tess.js';
export { measureMesh, watertight } from './measure.js';

export const KNOWN_FORMAT = 69;                 // the newest document number this reader was written against
export const KNOWN_CACHE = 10;                  // and the saved-model layout
export const MAX_FILE = 600 * 1024 * 1024;
const MAX_DOC = 96 * 1024 * 1024, MAX_MODEL = 96 * 1024 * 1024, MAX_BODIES_BIN = 768 * 1024 * 1024;
export const MAX_BODIES = 20000, MAX_PLACEMENTS = 5000, MAX_FEATURES = 100000;
const BODY_FORMS = ['SCBREP05', 'SCMESH01', 'SCMESH02'];

const text = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
const arr = (a) => (Array.isArray(a) ? a : []);
const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
const own = (o, k) => (Object.prototype.hasOwnProperty.call(obj(o), k) ? o[k] : undefined);
const isZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

/** Whether these bytes look like a design file of this kind (a package with document.json, or its JSON). */
export function looksLikeDesign(bytes) {
  if (isZip(bytes)) return true;
  const head = new TextDecoder().decode(bytes.subarray(0, 4096));
  return /"format"\s*:\s*"(solid|solve)craft\/\d+"/.test(head);
}

function parseJson(bytes, what) {
  try { return JSON.parse(new TextDecoder('utf-8').decode(bytes)); } catch { return fail('ccsc.err.bad_json', { part: what }); }
}

export async function openDesign(bytes, { unzip, sha256 = null } = {}) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (bytes.length > MAX_FILE) fail('ccsc.err.too_big', { mb: Math.round(MAX_FILE / 1048576) });
  let zip = null;
  if (isZip(bytes)) {
    try { zip = unzip(bytes); } catch { fail('ccsc.err.bad_zip'); }
  }
  const part = async (name, max, required = false) => {
    const get = zip && zip.get(name);
    if (!get) { if (required) fail('ccsc.err.no_part', { part: name }); return null; }
    let b;
    try { b = await get(); } catch { fail('ccsc.err.damaged', { part: text(name, 80) }); }
    if (b.length > max) fail('ccsc.err.too_big', { mb: Math.round(max / 1048576) });
    return b;
  };
  let docBytes = bytes;
  if (zip) {
    const container = parseJson(await part('container.json', 4096, true), 'container.json');
    if (!/^(solid|solve)craft-container\/1$/.test(container?.format)) fail('ccsc.err.container_version', { version: text(container?.format, 40) });
    docBytes = await part('document.json', MAX_DOC, true);
  } else if (bytes.length > MAX_DOC) fail('ccsc.err.too_big', { mb: Math.round(MAX_DOC / 1048576) });
  const doc = parseJson(docBytes, 'document.json');
  const fm = /^(?:solid|solve)craft\/(\d{1,9})$/.exec(doc?.format || '');
  if (!fm) fail('ccsc.err.not_design');
  const design = {
    form: zip ? 'package' : 'json', name: text(doc.name || '', 120), units: text(doc.units || 'mm', 12),
    format: { number: +fm[1], newer: +fm[1] > KNOWN_FORMAT }, program: '', features: [], bodies: [],
    cache: { present: false, used: false, why: null, format: '' }, imports: [], notes: [],
  };
  const note = (key, vars = {}) => design.notes.push({ key, vars });
  if (design.format.newer) note('ccsc.note.newer', { n: design.format.number, known: KNOWN_FORMAT });
  if (arr(doc.features).length > MAX_FEATURES) fail('ccsc.err.budget');
  design.features = arr(doc.features).map((f) => ({ id: Number(f?.id) || 0, name: text(f?.name, 120), type: text(f?.type, 60), suppressed: f?.suppressed === true }));

  if (zip) await readModel(design, doc, docBytes, { part, sha256, note });
  else design.cache.why = { key: 'ccsc.cache.plain_json' };
  await readImports(design, doc, { part, sha256, note });
  return design;
}

async function readModel(design, doc, docBytes, { part, sha256, note }) {
  const cache = design.cache;
  const miss = (key, vars = {}) => { cache.why = { key, vars }; };
  let manifestBytes, data;
  try {
    manifestBytes = await part('cache/model.json', MAX_MODEL);
    if (!manifestBytes) return miss('ccsc.cache.none');
    cache.present = true;
    data = await part('cache/bodies.bin', MAX_BODIES_BIN);
    if (!data) return miss('ccsc.cache.no_bodies');
    const man = parseJson(manifestBytes, 'cache/model.json');
    cache.format = text(man.format, 60);
    design.program = text(man.app, 20);
    const ver = /^(?:solid|solve)craft-model-cache\/(\d{1,6})$/.exec(man.format || '');
    if (!ver) return miss('ccsc.cache.unknown', { format: cache.format });
    if (sha256) {
      if (typeof man.document === 'string' && (await sha256(docBytes)) !== man.document) return miss('ccsc.cache.other_document');
      if (typeof man.payload === 'string' && (await sha256(data)) !== man.payload) return miss('ccsc.cache.bad_payload');
    } else note('ccsc.note.no_hash');
    // the stored bodies, back to back
    const slices = [];
    let end = 0;
    if (!Array.isArray(man.slices) || !man.slices.length || man.slices.length > MAX_BODIES) return miss('ccsc.cache.bad');
    for (const s of man.slices) {
      const off = s?.[0], n = s?.[1];
      if (off !== end || !Number.isInteger(n) || n < 12 || off + n > data.length) return miss('ccsc.cache.bad');
      end = off + n;
      slices.push(data.subarray(off, end));
    }
    for (const s of slices) {
      const magic = String.fromCharCode(...s.subarray(0, 8));
      if (!BODY_FORMS.includes(magic)) return miss('ccsc.cache.body_version', { format: cache.format, version: /^SC[A-Z]+\d\d$/.test(magic) ? magic : '?' });
    }
    const model = obj(man.model);
    const states = arr(model.states), mbs = arr(model.model_bodies), table = arr(man.bodies), names = arr(model.names);
    // the design as it stands: the state after the last feature that kept one
    let state = null;
    for (const f of arr(model.features)) if (Number.isInteger(f?.state) && states[f.state]) state = states[f.state];
    if (!state) return miss('ccsc.cache.bad');
    const list = [];
    for (const run of arr(state.bodies)) {
      const a = run?.[0], n = run?.[1];
      if (!Number.isInteger(a) || !Number.isInteger(n) || a < 0 || n < 0 || a + n > mbs.length || list.length + n > MAX_BODIES) return miss('ccsc.cache.bad');
      for (let i = a; i < a + n; i++) list.push(mbs[i]);
    }
    const bodies = [];
    for (const mb of list) {
      const entry = table[mb?.body], slice = entry ? slices[entry[0]] : null;
      if (!slice) return miss('ccsc.cache.bad');
      bodies.push({ mb, slice, faceNames: arr(names[mb.names]?.faces).map((x) => text(x, 160)) });
    }
    if (+ver[1] !== KNOWN_CACHE) note('ccsc.note.cache_version', { format: cache.format });
    design.bodies = place(design, doc, bodies, note);
    cache.used = true;
  } catch (e) {
    if (e instanceof ScError && e.code !== 'ccsc.err.damaged') throw e;
    return miss('ccsc.cache.damaged');
  }
}

// ---------------------------------------------------------------- where bodies sit, what they look like, what shows

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** a 4×4 matrix of the file (a list of columns) as 16 numbers, or null. */
function matrix(m) {
  if (!Array.isArray(m) || m.length !== 4) return null;
  const out = [];
  for (const c of m) { if (!Array.isArray(c) || c.length !== 4) return null; for (const x of c) { if (!(typeof x === 'number' && Math.abs(x) <= 1e12)) return null; out.push(x); } }
  return out;
}
function mul(a, b) {
  const r = new Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] + a[12 + row] * b[c * 4 + 3];
  return r;
}
const isIdentity = (m) => m.every((x, i) => x === IDENTITY[i]);

/** Every placement of every component, from the design itself. */
function placements(doc, note) {
  const kids = new Map();
  for (const o of arr(doc.occurrences).filter((x) => x && typeof x === 'object')) {
    const p = Number(o?.parent) || 0;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(o);
  }
  const out = [{ comp: 0, path: [], names: [], m: IDENTITY }], stack = [out[0]];
  while (stack.length) {
    const at = stack.pop();
    for (const o of kids.get(at.comp) || []) {
      if (out.length > MAX_PLACEMENTS || at.path.length >= 32) { note('ccsc.note.placements_cut', { n: MAX_PLACEMENTS }); return out; }
      const t = matrix(o.transform);
      if (o.transform !== undefined && !t) { note('ccsc.note.bad_placement', { name: text(o.name, 60) }); continue; }
      const next = { comp: Number(o.component) || 0, path: [...at.path, Number(o.id)], names: [...at.names, text(o.name, 60)], m: mul(at.m, t || IDENTITY) };
      out.push(next); stack.push(next);
    }
  }
  return out;
}

function place(design, doc, list, note) {
  const features = new Map(arr(doc.features).map((f) => [f?.id, f]));
  const components = new Map(arr(doc.components).map((c) => [c?.id, c]));
  const ownerOf = (mb) => {
    if (mb.transferred || mb.source_name !== undefined) return Number(mb.component) || 0;
    const moved = own(doc.body_components, mb.name);
    return moved !== undefined ? Number(moved) || 0 : Number(features.get(mb.feature)?.component) || 0;
  };
  const firstOf = new Map();
  for (const o of arr(doc.occurrences)) if (o && !firstOf.has(o.component)) firstOf.set(o.component, o);
  const paths = new Map();
  const firstPath = (comp) => {
    if (!paths.has(comp)) {
      const path = [];
      for (let c = comp, k = 0; c && k < 64; k++) { const o = firstOf.get(c); if (!o) break; path.unshift(Number(o.id)); c = Number(o.parent) || 0; }
      paths.set(comp, path.join('/'));
    }
    return paths.get(comp);
  };
  const vis = obj(doc.visibility), hiddenBodies = new Set(arr(vis.hidden_bodies)), hiddenPaths = arr(vis.hidden_occurrences).map(arr), folders = new Set(arr(vis.hidden_folders));
  const groups = arr(doc.browser_groups), groupById = new Map(groups.map((g) => [g?.id, g]));
  const folderHidden = (scope, comp, name) => {
    if (folders.has(scope + '/bodies')) return true;
    return groups.some((g) => {
      if (!g || (Number(g.component) || 0) !== comp || g.folder !== 'bodies' || !arr(g.items).includes(name)) return false;
      for (let at = g, k = 0; at && k < 32; at = groupById.get(at.parent), k++) if (folders.has(scope + '/g' + at.id)) return true;
      return false;
    });
  };
  // grouped once: asking every body its component at every placement would cost bodies times placements
  const byOwner = new Map();
  for (const b of list) { const c = ownerOf(b.mb); if (!byOwner.has(c)) byOwner.set(c, []); byOwner.get(c).push(b); }
  const places = arr(doc.occurrences).length ? placements(doc, note) : [{ comp: null, path: [], names: [], m: IDENTITY }];
  const out = [], placed = new Set();
  for (const where of places) {
    for (const b of where.comp === null ? list : byOwner.get(where.comp) || []) {
      const comp = ownerOf(b.mb);
      if (out.length >= MAX_BODIES) { note('ccsc.note.placements_cut', { n: MAX_BODIES }); return out; }
      placed.add(b);
      const source = text(b.mb.name, 160);
      const name = where.comp === null || where.path.join('/') === firstPath(comp) ? source : `${source} (${where.names.join('/')})`;
      const offset = !b.mb.transferred ? matrix(own(doc.body_offsets, b.mb.name)) : null;
      const m = offset ? mul(where.m, offset) : where.m;
      const hidden = hiddenBodies.has(name) || hiddenPaths.some((h) => h.length && h.every((x, i) => where.path[i] === x))
        || folderHidden(where.path.length ? 'o:' + where.path.join('/') : 'c0', comp, b.mb.name);
      const f = features.get(b.mb.feature);
      out.push({
        name, feature: Number(b.mb.feature) || 0, featureName: text(f?.name, 120), component: comp, componentName: text(components.get(comp)?.name, 120),
        bytes: b.slice, matrix: isIdentity(m) ? null : m, hidden, faceNames: b.faceNames, ...lookOf(doc, b.mb, source, name, comp, b.faceNames),
      });
    }
  }
  const lost = list.filter((b) => !placed.has(b));
  if (lost.length) note('ccsc.note.unplaced', { n: lost.length, names: lost.slice(0, 5).map((b) => text(b.mb.name, 60)).join(', ') });
  if (Object.keys(obj(doc.materials)).length) note('ccsc.note.materials', { n: Object.keys(doc.materials).length });
  return out;
}

const rgb255 = (c) => (Array.isArray(c) && c.length === 3 && c.every((x) => Number.isFinite(x) && x >= 0 && x <= 255) ? c.map(Math.round) : null);
const rgbUnit = (c) => (Array.isArray(c) && c.length === 3 && c.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ? c.map((x) => Math.round(x * 255)) : null);
const alpha = (x) => (Number.isFinite(x) && x >= 0 && x <= 1 ? x : 1);

/** A body's own color (face over body over component over what an import carried), and its faces' colors by number. */
function lookOf(doc, mb, source, world, comp, faceNames) {
  const a = obj(doc.appearances);
  const look = own(a.bodies, source) || own(a.bodies, world) || own(a.components, String(comp)) || null;
  let color = look ? rgb255(look.color) : null, opacity = look ? alpha(look.opacity) : 1, lookName = look ? text(look.name, 80) : '';
  const faces = new Map();
  const imported = mb.imported;
  if (!color && imported) {
    color = rgbUnit(imported.color); opacity = alpha(imported.opacity); lookName = text(imported.name, 80);
    for (const f of arr(imported.faces)) { const k = faceNames.indexOf(f?.[0]); const c = rgbUnit(f?.[1]); if (k >= 0 && c) faces.set(k, { face: k, color: c, opacity: alpha(f[2]) }); }
  }
  let unmatched = 0;
  for (const f of arr(a.faces)) {
    if (f?.body !== source && f?.body !== world) continue;
    const c = rgb255(f.look?.color), k = faceNames.indexOf(f.name);
    if (c && k >= 0) faces.set(k, { face: k, color: c, opacity: alpha(f.look.opacity) });
    else unmatched++;
  }
  return { color, opacity, look: lookName, faceColors: [...faces.values()], unmatchedFaceColors: unmatched };
}

// ---------------------------------------------------------------- the files that were imported into the design

async function readImports(design, doc, { part, sha256, note }) {
  const seen = new Set();
  for (const f of arr(doc.features)) {
    if (f?.type !== 'import' || design.imports.length >= 2000) continue;
    const name = text(f.name, 120), feature = Number(f.id) || 0, suppressed = f.suppressed === true;
    const blob = async (ref, kind) => {
      if (!/^blobs\/[0-9a-f]{64}\.(step|mesh)$/.test(ref) || seen.has(ref)) return;
      seen.add(ref);
      let bytes = null;
      try { bytes = await part(ref, 512 * 1024 * 1024); } catch { /* said below */ }
      if (!bytes || (sha256 && (await sha256(bytes)) !== ref.slice(6, 70))) { note('ccsc.note.blob_bad', { name }); return; }
      design.imports.push({ kind, name, feature, suppressed, bytes });
    };
    if (typeof f.step_blob === 'string') await blob(f.step_blob, 'step');
    else if (typeof f.step === 'string' && /^\s*ISO-10303-21;/.test(f.step)) design.imports.push({ kind: 'inline-step', name, feature, suppressed, text: f.step });
    for (const m of arr(f.meshes).slice(0, 2000)) {
      if (typeof m?.mesh_blob === 'string') await blob(m.mesh_blob, 'mesh');
      else if (arr(m?.positions).length && arr(m?.triangles).length) design.imports.push({ kind: 'inline-mesh', name: text(m.name || name, 120), feature, suppressed, mesh: { positions: m.positions, triangles: m.triangles } });
    }
  }
}
