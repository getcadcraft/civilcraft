/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the loader's own words are developer errors, format names and report ids; what a person reads is worded by each app. */
/**
 * host.js — what every app that opens files through the conversion engine shares (CVT.1): where the modules are, the Worker client, which
 * file names the engine takes, "read this file and give me STEP" (each app already has a STEP import), the report of what was not carried,
 * and the identity lines of a written IGES file. DOM-free apart from the Worker; the words a person reads stay in each app.
 *
 *   const got = await toStep(file, { onProgress });   // { stepBytes, summary, measure, module, label }
 */
import { createConverter } from './convert.js';
import { MODULES, extOf, modulesFor } from './formats.js';
import { canRead } from './flags.js';

export const ENGINE_VERSION = '0.1.12';
/** The modules, on the CDN (published by tools/convert/publish-cdn.sh, ws11a -> CDN). One folder per engine version, never changed in place. */
export const CONVERT_BASE = 'https://cdn.getcadcraft.com/convert/' + ENGINE_VERSION + '/';
export const MAX_BYTES = 150 * 1024 * 1024;
/** Unpacked bytes per module of ENGINE_VERSION, for the download line (the CDN sends them gzipped, with no length). */
export const MODULE_BYTES = {
  alibre: 18189262, catia: 22657768, core: 17169578, creo: 22075755, edrawings: 17845459, f3d: 34164538, fcstd: 20599154, iges: 19744343,
  inventor: 22176642, ironcad: 19622074, nx: 21890344, onshape: 21026600, parasolid: 17783168, pvz: 18107865, rhino: 20334448, sat: 18111091, sldprt: 25158264,
  solidedge: 17795164, step: 17890937, tekla: 945802, usd: 18949124,
};

/** "part.prt.5" (a versioned save) is a .prt. */
export const plainName = (name) => String(name || '').replace(/\.(prt|asm)\.\d+$/i, '.$1');

/** The extensions the engine may read today (flags on), without those in `except` (the formats the app reads itself). */
export function engineExtensions(except = []) {
  const out = [];
  for (const [m, d] of Object.entries(MODULES)) if (m !== 'core' && canRead(m)) for (const e of d.ext) if (!except.includes(e) && !out.includes(e)) out.push(e);
  return out;
}

export const labelOf = (module) => (MODULES[module] || {}).label || module;
export const modulesOfName = (name, bytes) => modulesFor(plainName(name), bytes).filter((m) => canRead(m));
export const extensionOf = (name) => extOf(plainName(name));

let client = null;

/** What a stopped operation throws (`cancelled`, as the Tekla converter's). */
export const cancelledError = () => Object.assign(new Error('cancelled'), { cancelled: true });

/** One client per page: a Worker when the browser has them, else the converter in this thread. */
export function engineClient(base = CONVERT_BASE) {
  if (client) return client;
  const url = typeof location !== 'undefined' ? new URL(base, location.href).href : base;
  let w = null;
  // a stub that imports the worker: the app pages are cross-origin isolated, and a worker script fetched by URL would need a
  // Cross-Origin-Resource-Policy header; a blob stub does not
  let stub = null;
  try {
    stub = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./worker.js', import.meta.url).href)};`], { type: 'text/javascript' }));
    w = new Worker(stub, { type: 'module', name: 'conversion engine' });   // i18n-ignore: shown only in developer tools
  } catch { w = null; } finally { if (stub) setTimeout(() => URL.revokeObjectURL(stub), 60000); }
  if (w) {
    let seq = 0;
    const waiting = new Map();
    let dead = null;   // set once the worker is gone: a later call on this client says so at once
    let mine = null;
    const end = (error) => { dead = error; for (const p of waiting.values()) p.reject(error()); waiting.clear(); w.terminate(); if (client === mine) client = null; };
    const fail = (msg) => end(() => new Error(msg));
    w.onmessage = (ev) => {
      const m = ev.data || {};
      const p = waiting.get(m.id);
      if (!p) return;
      if (m.progress) { p.onProgress && p.onProgress(m.progress); return; }
      waiting.delete(m.id);
      m.ok ? p.resolve(m) : p.reject(new Error(m.error || 'engine error'));
    };
    w.onerror = () => fail('the conversion worker did not start');
    const call = (msg, onProgress, transfer) => new Promise((resolve, reject) => { if (dead) { reject(dead()); return; } const id = ++seq; waiting.set(id, { resolve, reject, onProgress }); w.postMessage({ id, ...msg }, transfer || []); });
    const ready = call({ op: 'init', base: url });
    ready.catch(() => { /* open() says it */ });
    client = mine = {
      /** Really stops: the worker (and a download it is doing) is ended; the next file starts a new one. */
      cancel() { end(cancelledError); },
      async open(bytes, name, onProgress) { await ready; const r = await call({ op: 'open', bytes, name }, onProgress, [bytes.buffer]); return { doc: r.doc, module: r.module, summary: r.summary }; },
      async measure(doc) { try { return (await call({ op: 'measure', doc })).measure; } catch { return null; } },   // a model the engine cannot measure still opens
      async save(doc, format, onProgress) { return (await call({ op: 'save', doc, format }, onProgress)).bytes; },
      async close(doc) { try { await call({ op: 'close', doc }); } catch { /* gone */ } },
    };
  } else {
    const cv = createConverter({ base: url });
    const docs = new Map();
    let n = 0;
    client = {
      async open(bytes, name, onProgress) { const d = await cv.open(bytes, { name, onProgress }); docs.set(++n, d); return { doc: n, module: d.module, summary: d.summary }; },
      async measure(doc) { try { return await docs.get(doc).measure(); } catch { return null; } },
      async save(doc, format, onProgress) { return docs.get(doc).save(format, { onProgress }); },
      async close(doc) { docs.get(doc)?.close(); docs.delete(doc); },
    };
  }
  return client;
}

/** Progress events with the real module size put in (`total`), for "12.3 of 19.7 MB". */
export const sized = (onProgress) => onProgress && ((p) => onProgress(p.phase === 'download' ? { ...p, total: MODULE_BYTES[p.module] || p.total } : p));

export class EngineHostError extends Error {
  constructor(code, vars = {}) { super(code === 'refused' ? vars.why : code); this.code = code; this.vars = vars; }
}

/**
 * Reads a file (a File, or the host adapter's file) through the engine and returns it as STEP.
 * Throws EngineHostError 'too_big' { mb }, 'unknown_asm' { file } or 'refused' { name, why }; an aborted `signal` gives cancelledError().
 */
export async function toStep(file, { onProgress, client: c = null, bytes = null, signal = null } = {}) {
  if (file.size > MAX_BYTES) throw new EngineHostError('too_big', { mb: Math.round(MAX_BYTES / 1048576) });
  const data = bytes || (file.bytes ? await file.bytes() : new Uint8Array(await file.arrayBuffer()));
  const stopped = () => { if (signal && signal.aborted) throw cancelledError(); };
  stopped();
  if (extensionOf(file.name) === 'asm' && !modulesFor(plainName(file.name), data).length) throw new EngineHostError('unknown_asm', { file: file.name });
  const found = modulesOfName(file.name, data);
  // 3D XML and eDrawings are read in the page (threedxml.js, edrawings.js), not by an engine module
  if (found[0] === 'threedxml' || found[0] === 'edrawings') {
    const local = found[0];
    onProgress && onProgress({ phase: 'start', module: local });
    let r, stepText;
    try {
      r = local === 'edrawings' ? await (await import('./edrawings.js')).readEdrawings(data) : await (await import('./threedxml.js')).read3dxml(data);
      stopped();
      const F = await import('./faceted.js');
      stepText = F.facetedStep(F.shellsOf(r.parts.map((p) => ({ name: p.name, faces: p.faces }))), { name: plainName(file.name).replace(/\.[^.]*$/, '') });
    } catch (e) { if (e && e.cancelled) throw e; stopped(); throw new EngineHostError('refused', { name: labelOf(local), why: String((e && (e.code || e.message)) || e) }); }
    onProgress && onProgress({ phase: 'convert', module: local });
    const summary = { format: local === 'edrawings' ? 'edrawings' : '3dxml', counts: { bodies: r.counts.parts, faces: r.counts.triangles }, notes: [...new Set(r.notes)].slice(0, 20), losses: {}, input_bytes: data.length };
    return { stepBytes: new TextEncoder().encode(stepText), summary, measure: null, module: local, label: labelOf(local) };
  }
  const cv = c || engineClient();
  const names = found.map(labelOf).join(' / ') || extensionOf(file.name);
  if (found[0]) onProgress && onProgress({ phase: 'start', module: found[0] });
  const progress = sized(onProgress);
  let opened;
  try { opened = await cv.open(data, plainName(file.name), progress); } catch (e) { if (e && e.cancelled) throw e; stopped(); throw new EngineHostError('refused', { name: names, why: String((e && e.message) || e) }); }
  try {
    onProgress && onProgress({ phase: 'measure', module: opened.module });
    const measure = await cv.measure(opened.doc);
    stopped();
    let stepBytes;
    try { stepBytes = await cv.save(opened.doc, 'step', progress); } catch (e) { if (e && e.cancelled) throw e; throw new EngineHostError('refused', { name: labelOf(opened.module), why: String((e && e.message) || e) }); }
    stopped();
    onProgress && onProgress({ phase: 'convert', module: opened.module });   // what follows is the app building the shapes
    return { stepBytes, summary: opened.summary, measure, module: opened.module, label: labelOf(opened.module) };
  } finally { cv.close(opened.doc); }
}

/**
 * Reads a file through the engine again and writes the engine's OWN model of it as IFC 4 (not the app's triangles).
 * Returns { ifcBytes, parts, module, label }; `parts` is what the file itself says about each element (ifcParts).
 * Throws as toStep does.
 */
export async function toIfc(file, { onProgress, client: c = null, signal = null } = {}) {
  if (file.size > MAX_BYTES) throw new EngineHostError('too_big', { mb: Math.round(MAX_BYTES / 1048576) });
  const data = file.bytes ? await file.bytes() : new Uint8Array(await file.arrayBuffer());
  const stopped = () => { if (signal && signal.aborted) throw cancelledError(); };
  stopped();
  const cv = c || engineClient();
  const progress = sized(onProgress);
  const names = modulesOfName(file.name, data).map(labelOf).join(' / ') || extensionOf(file.name);
  const refused = (name, e) => { if (e && e.cancelled) throw e; stopped(); throw new EngineHostError('refused', { name, why: String((e && e.message) || e) }); };
  let opened;
  try { opened = await cv.open(data, plainName(file.name), progress); } catch (e) { refused(names, e); }
  try {
    let ifcBytes;
    try { ifcBytes = await cv.save(opened.doc, 'ifc', progress); } catch (e) { refused(labelOf(opened.module), e); }
    stopped();
    return { ifcBytes, parts: ifcParts(new TextDecoder().decode(ifcBytes)), module: opened.module, label: labelOf(opened.module) };
  } finally { cv.close(opened.doc); }
}

/** A STEP string as written in the file ('' is one quote, \X2\...\X0\ is UTF-16). */
const stepString = (s) => s.replace(/''/g, "'").replace(/\\X2\\([0-9A-F]*)\\X0\\/g, (_, h) => String.fromCharCode(...(h.match(/.{4}/g) || []).map((x) => parseInt(x, 16))));

/**
 * What the engine's IFC says about each element in its property set CadCraft_Convert: [{ name, sheet, how }], how = 'exact'
 * (IfcAdvancedBrep) | 'closed' | 'open' (triangles). Reads the engine writer's own one-entity-per-line files only.
 */
export function ifcParts(text) {
  const elements = new Map(), values = new Map(), sets = new Map(), links = [];
  for (const line of text.split('\n')) {
    let m;
    if ((m = /^#(\d+)=IFCBUILDINGELEMENTPROXY\('(?:[^']|'')*',#\d+,'((?:[^']|'')*)',(?:\$|'(?:[^']|'')*'),'((?:[^']|'')*)'/.exec(line))) elements.set(m[1], { name: stepString(m[2]), sheet: m[3] === 'sheet', how: '' });
    else if ((m = /^#(\d+)=IFCPROPERTYSINGLEVALUE\('Geometry',\$,IFCLABEL\('((?:[^']|'')*)'\)/.exec(line))) values.set(m[1], /^exact/.test(m[2]) ? 'exact' : /^triangulated, closed/.test(m[2]) ? 'closed' : 'open');
    else if ((m = /^#(\d+)=IFCPROPERTYSET\('[^']*',#\d+,'CadCraft_Convert',\$,\(([^)]*)\)/.exec(line))) sets.set(m[1], m[2].split(',').map((x) => x.slice(1)));
    else if ((m = /^#\d+=IFCRELDEFINESBYPROPERTIES\('[^']*',#\d+,\$,\$,\(([^)]*)\),#(\d+)\)/.exec(line))) links.push([m[1].split(',').map((x) => x.slice(1)), m[2]]);
  }
  for (const [targets, set] of links) {
    const how = (sets.get(set) || []).map((id) => values.get(id)).find(Boolean);
    if (how) for (const id of targets) { const e = elements.get(id); if (e) e.how = how; }
  }
  return [...elements.values()];
}

/**
 * What the engine's own regression corpus says about each reader (ws11a docs/capabilities.json, 2026-12-04): public files tried and files
 * that hold solid faces, for the line an app shows. `partial` = a word for what a reader leaves out. Our own count, no outside check.
 */
export const CAPS = {
  step: { files: 40, opened: 40, faces: 40 },
  iges: { files: 81, opened: 81, faces: 13, partial: 'surface' },
  fcstd: { files: 54, opened: 54, faces: 50 },
  sldprt: { files: 22, opened: 22, faces: 22 },
  rhino: { files: 28, opened: 26, faces: 4, partial: 'mesh' },
  usd: { files: 39, opened: 39, faces: 9, partial: 'mesh' },
  f3d: { files: 89, opened: 89, faces: 89 },
  inventor: { files: 1, opened: 1, faces: 1 },
  catia: { files: 1, opened: 1, faces: 1 },
  creo: { files: 1, opened: 1, faces: 1 },
  nx: { files: 2, opened: 2, faces: 1 },
  ironcad: { files: 11, opened: 11, faces: 11 },
  sat: { files: 2, opened: 2, faces: 2 },
  alibre: { files: 7, opened: 7, faces: 7 },
  // 2026-12-09 (engine 0.1.9): 94 real parts from public repositories, kept private on the workstation; 86 hold faces (69 come out as valid
  // solids, 17 with faces missing: blend surfaces are not read), 1 holds curves only, 7 hold no body (sketch-only or empty parts)
  solidedge: { files: 94, opened: 94, faces: 86 },
  // 2026-12-09 (engine 0.1.10): two real parts of a free CAD-library download, each as text and as binary, kept private on the workstation; all four hold faces
  parasolid: { files: 4, opened: 4, faces: 4 },
  // `made` = every file tried was made for testing; none was saved by the program the format belongs to (owner switched these on 2026-12-07)
  // 2026-12-07: three real Creo View files (PTC's free viewer samples) beside the two made-up ones; real ones hold triangles, no exact faces
  pvz: { files: 5, opened: 5, faces: 1 },
  // 2026-12-09: nine real files (four NIST parts with STEP files to compare with, five assemblies), read in the page as triangle meshes; kept private on the workstation
  edrawings: { files: 9, opened: 9, faces: 9 },
};

// ---- what was not carried over ----

const GROUP = {
  design: 'history', history: 'history', feature: 'history', sketch: 'history', deltas: 'history', pmi: 'dims', appearance: 'looks',
  topology: 'geometry', geometry: 'geometry', carrier: 'geometry', record: 'records', container: 'records', source: 'records',
};

/** The engine's loss ids ("sldprt/design.operand-unread": 1) as { history, dims, looks, geometry, records, other } counts. */
export function lossGroups(summary) {
  const out = {};
  for (const [id, n] of Object.entries((summary && summary.losses) || {})) {
    const head = id.slice(id.indexOf('/') + 1).split('.')[0];
    const g = GROUP[head] || 'other';
    out[g] = (out[g] || 0) + (Number(n) || 1);
  }
  return out;
}

/** The full list as a text file a person can keep: every engine id with its count. */
export function lossReport(fileName, module, summary, lines = []) {
  const c = (summary && summary.counts) || {};
  const losses = Object.entries((summary && summary.losses) || {});
  return [
    'Conversion report: ' + fileName,
    'Reader: ' + labelOf(module) + ' (conversion engine ' + ENGINE_VERSION + ')',
    'In the file: ' + Object.entries(c).map(([k, v]) => k + ' ' + v).join(', '),
    ...lines,
    '',
    losses.length ? 'Not carried over or not read (engine id: count)' : 'The reader noted nothing left out.',
    ...losses.map(([id, n]) => '  ' + id + ': ' + n),
    ...(((summary && summary.notes) || []).length ? ['', 'Notes', ...summary.notes.map((n) => '  ' + (typeof n === 'string' ? n : JSON.stringify(n)))] : []),
    '',
  ].join('\n');
}

// ---- the report an app that shows STEP as triangles gives after opening (ModelCraft, BimCraft) ----

/** Signed volume of a closed triangle mesh, as a positive number. */
export function meshVolume(positions, indices) {
  let v = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    v += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
      - positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
      + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  }
  return Math.abs(v) / 6;
}

/**
 * Does the triangle mesh close (no edge left with a triangle on one side only) once corners closer than `q` are one, as the apps' STEP imports weld
 * them? Tried with every triangle and again without those that have no area (ModelCraft drops them): either way closed counts.
 */
export function closes(positions, indices, q = 1e-6) {
  const id = new Map(), map = new Int32Array(positions.length / 3);
  for (let v = 0; v < map.length; v++) {
    const k = Math.round(positions[v * 3] / q) + ',' + Math.round(positions[v * 3 + 1] / q) + ',' + Math.round(positions[v * 3 + 2] / q);
    let w = id.get(k);
    if (w === undefined) { w = id.size; id.set(k, w); }
    map[v] = w;
  }
  const flat = (i) => {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]), w = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) <= q * Math.max(Math.hypot(...u), Math.hypot(...w));
  };
  const test = (dropFlat) => {
    const edges = new Map();
    for (let i = 0; i < indices.length; i += 3) {
      const a = map[indices[i]], b = map[indices[i + 1]], c = map[indices[i + 2]];
      if (a === b || b === c || a === c || (dropFlat && flat(i))) continue;
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? x + ':' + y : y + ':' + x; edges.set(k, (edges.get(k) || 0) + 1); }
    }
    for (const n of edges.values()) if (n % 2) return false;   // an edge used an odd number of times is a gap
    return edges.size > 0;
  };
  return test(false) || test(true);
}

/**
 * What to say after `got` (toStep) was read by the app's STEP reader into `read` ({ solids[{ positions, indices, instance?, kind? }] }):
 * a list of [key, vars]; the app puts its own prefix in front of each key and words it.
 */
export function reportNotes(got, read) {
  const counts = (got.summary && got.summary.counts) || {};
  const bodies = counts.bodies || 0;
  const solids = (read && read.solids) || [];
  const out = [['opened', { label: got.label }]];
  if (bodies > solids.length) out.push(['bodies', { bodies, shown: solids.length }]);
  const q = Math.max(((read && read.tol) || 0) * 0.05, 1e-9);
  const open = solids.filter((s) => s.kind !== 'surface' && !closes(s.positions, s.indices, q)).length;
  if (open) out.push(['open', { n: open }]);   // a shape that does not close has no volume to compare
  const engine = got.measure && Number.isFinite(got.measure.volume) ? got.measure.volume : null;
  if (!open && engine && solids.length === bodies && !solids.some((s) => s.kind === 'surface')) {
    const shown = solids.reduce((n, s) => n + meshVolume(s.positions, s.indices) * (s.instance || 1), 0);
    if (Math.abs(shown / engine - 1) > 0.01) out.push(['volume', { shown: Math.round(shown), engine: Math.round(engine) }]);
  }
  for (const [group, n] of Object.entries(lossGroups(got.summary))) out.push(['lost.' + group, { n }]);
  const c = CAPS[got.module];
  if (c) {
    out.push(['tested', { files: c.files, faces: c.faces }]);
    if (c.files <= 2) out.push(['early', {}]);
    if (c.made) out.push(['made', { label: got.label }]);
    if (c.partial === 'surface' || c.partial === 'none') out.push(['partial_' + c.partial, { label: got.label }]);
  }
  return out;
}

// ---- a written IGES file names its writer ----

/**
 * The engine's IGES writer still signs files with the name of the project it was copied from, "generated.igs" and "author". This puts
 * the app and the real file name in the Start and Global sections (nothing else is touched; the geometry sections keep their bytes).
 */
export function restampIges(text, { app, file }) {
  const lines = text.split('\n');
  const sec = (l) => l.charAt(72);
  const g = lines.filter((l) => sec(l) === 'G').map((l) => l.slice(0, 72)).join('');
  if (!g.startsWith('1H')) return text;
  const pd = g.charAt(2), rd = g.charAt(6);   // "1H,,1H;," : the two delimiters the file declares
  const fields = [];
  for (let i = 0; i < g.length;) {
    const h = /^\s*(\d+)H/.exec(g.slice(i));
    let end = i;
    if (h) end = i + h[0].length + Number(h[1]);
    while (end < g.length && g[end] !== pd && g[end] !== rd) end++;
    fields.push(g.slice(i, end).trim());
    if (g[end] === rd || end >= g.length) break;
    i = end + 1;
  }
  if (fields.length < 20) return text;
  const hs = (s) => { const a = String(s).replace(/[^\x20-\x7e]/g, '_').slice(0, 60); return a.length + 'H' + a; };
  fields[2] = hs(app); fields[3] = hs(file); fields[4] = hs(app); fields[5] = hs(app + ' conversion engine ' + ENGINE_VERSION);
  if (fields.length > 20) fields[20] = '';
  if (fields.length > 21) fields[21] = '';
  const out = [];
  let line = '';
  fields.forEach((f, i) => {
    let piece = f + (i === fields.length - 1 ? rd : pd);
    if (line.length + piece.length > 72 && piece.length <= 72) { out.push(line); line = ''; }
    while (line.length + piece.length > 72) { const take = 72 - line.length; out.push(line + piece.slice(0, take)); line = ''; piece = piece.slice(take); }
    line += piece;
  });
  if (line) out.push(line);
  const cr = lines[0].endsWith('\r') ? '\r' : '';
  const rec = (body, s, n) => body.padEnd(72) + s + String(n).padStart(7) + cr;
  const S = [rec('Written by ' + app + ' through the CadCraft conversion engine ' + ENGINE_VERSION, 'S', 1)];
  const G = out.map((b, i) => rec(b, 'G', i + 1));
  const rest = lines.filter((l) => sec(l) !== 'S' && sec(l) !== 'G' && sec(l) !== 'T' && l !== '');
  const count = (s) => rest.filter((l) => sec(l) === s).length;
  const T = rec('S' + String(S.length).padStart(7) + 'G' + String(G.length).padStart(7) + 'D' + String(count('D')).padStart(7) + 'P' + String(count('P')).padStart(7), 'T', 1);
  return [...S, ...G, ...rest, T].join('\n') + '\n';
}
