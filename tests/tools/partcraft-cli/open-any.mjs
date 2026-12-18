/* SPDX-License-Identifier: Apache-2.0 */
/**
 * open-any.mjs — `partcraft report` and `convert` (MW.950): any file PartCraft opens, read by the app's own readers in the order
 * files-ui.js tries them, with the Open report the app would make. Nothing here reads a format itself.
 *
 *   openAny(file, { DEV, VENDOR, t }) → { row, report, mesh?, stepBytes?, part?, noBody? }
 *     row        the format (dev/open-formats.js)
 *     mesh       { read, fixed }: triangles in the file's own axes and units, repaired as File > Open repairs them
 *     stepBytes  the exact surfaces as STEP, where the source is STEP or the conversion engine read it
 *     part       a PartCraft part, for the formats that open as one
 *     noBody     why there is nothing `convert` can write (a sketch, an assembly)
 *
 * The conversion engine's modules are read from tmp/convert-wasm/<version>/ (or PARTCRAFT_ENGINE_DIR); one that is missing is
 * fetched once from the CDN and kept there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const problem = (message) => Object.assign(new Error(message), { problem: true });

/** The engine client host.toStep() takes, over convert.js with the modules from disk. */
async function engineClient(DEV) {
  const { createConverter } = await import(DEV + 'convert/convert.js');
  const { ENGINE_VERSION, CONVERT_BASE } = await import(DEV + 'convert/host.js');
  const dir = process.env.PARTCRAFT_ENGINE_DIR || path.join(REPO, 'tmp/convert-wasm', ENGINE_VERSION);
  const fetchModule = async (url) => {
    const name = path.basename(String(url)), file = path.join(dir, name);
    if (!fs.existsSync(file)) {
      let r;
      try { r = await fetch(CONVERT_BASE + name); } catch (e) { throw problem(`The reader module ${name} is not in ${dir} and could not be downloaded (${e.message}).`); }
      if (!r.ok) return new Response('', { status: r.status });
      fs.mkdirSync(dir, { recursive: true });
      const part = `${file}.${process.pid}`;
      fs.writeFileSync(part, new Uint8Array(await r.arrayBuffer()));
      fs.renameSync(part, file);
    }
    const bytes = fs.readFileSync(file);
    return new Response(bytes, { headers: { 'content-length': String(bytes.length) } });
  };
  const cv = createConverter({ base: 'http://modules.invalid/', fetch: fetchModule });
  const docs = new Map();
  let n = 0;
  return {
    module: '',
    async open(bytes, name) { const d = await cv.open(bytes, { name }); this.module = d.module; docs.set(++n, d); return { doc: n, module: d.module, summary: d.summary }; },
    async measure(doc) { try { return await docs.get(doc).measure(); } catch { return null; } },
    async save(doc, format) { return docs.get(doc).save(format); },
    async close(doc) { docs.get(doc)?.close(); docs.delete(doc); },
  };
}

export async function openAny(file, { DEV, VENDOR, t }) {
  const F = await import(DEV + 'open-formats.js');
  const OR = await import(DEV + 'open-report.js');
  const MI = await import(DEV + 'meshimport.js');
  const name = path.basename(file);
  let bytes;
  try { bytes = new Uint8Array(fs.readFileSync(file)); } catch (e) { throw Object.assign(new Error(`Cannot read ${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`), { usage: true }); }
  const info = { name, size: bytes.length };
  const words = (e) => (e && e.code && String(e.code).includes('.') ? t(e.code, e.vars || e.params) : String((e && e.message) || e));
  const fileLike = { name, size: bytes.length, bytes: async () => bytes.slice() };   // the engine takes the bytes it is given
  const done = (row, report, more = {}) => {
    if (!report.level && row.level) { report.level = row.level; report.tested = row.tested; }
    return { row, report, ...more };
  };

  /** What the app does for this name through the conversion engine (engine-import.js, then importMesh in drawing-export-ui.js). */
  async function viaEngine(fallback = false) {
    const { readViaEngine } = await import(DEV + 'engine-import.js');
    const client = await engineClient(DEV);
    let got, module, stepBytes = null;
    const save = client.save.bind(client);
    client.save = async (doc, format) => { const out = await save(doc, format); if (format === 'step') stepBytes = out.slice(); return out; };
    try { got = await readViaEngine(fileLike, { fallback, client }); } catch (e) { throw problem(words(e)); }
    module = client.module || F.formatByName(name)?.module || '';
    const read = MI.meshFromStep({ ...got.partcraft, notes: [] });
    if (got.source) read.source = got.source;
    if (got.format) read.format = got.format;
    const fixed = got.repair ? MI.repairMesh(read) : MI.sealedMesh(read);
    const rep = fixed.report, scale = MI.UNITS[read.unit || 'mm'] || 1;
    const report = OR.reportFromImport({ ...info, read, rep, lines: MI.reportLines(rep, read.notes).filter((l) => l.key !== 'mesh.rep.welded'), extraTexts: got.noteTexts || [], box: boxOf(fixed.positions), mmPerUnit: scale, t });
    const row = F.formatByModule(module) || F.formatByName(name);
    return done(row, report, { mesh: { read, fixed }, stepBytes });
  }

  const boxOf = (P) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < lo[k]) lo[k] = P[i + k]; if (P[i + k] > hi[k]) hi[k] = P[i + k]; }
    return [0, 1, 2].map((k) => hi[k] - lo[k]);
  };

  /** STL, OBJ, PLY, 3MF, STEP, B-rep, .3dm, NASTRAN: the Open report window's reader. */
  async function ownMesh(row) {
    const R = await import(DEV + 'open-report-read.js');
    let report, mesh;
    try { report = await R.reportOfFile(bytes, name.replace(/\.p21$/i, '.step'), { t }); mesh = await R.meshOf(bytes, name.replace(/\.p21$/i, '.step')); } catch (e) {
      // as the app does: a STEP or .3dm its own reader refuses is tried by the conversion engine
      if ((row.id === 'step' || row.id === '3dm') && e.code !== 'step.err.not_step') { try { return await viaEngine(true); } catch { /* the own reader's words are the better ones */ } }
      throw problem(words(e));
    }
    report.name = name;
    return done(row, report, { mesh, stepBytes: row.id === 'step' ? bytes : null });
  }

  const meshKernel = async () => {
    const { default: Module } = await import(pathToFileURL(path.join(VENDOR, 'manifold-3d/current/manifold.js')).href);
    const M = await Module(); M.setup();
    return M;
  };

  async function fcstd(row) {
    const X = await import(DEV + 'fcstd-part.js'), UI = await import(DEV + 'fcstd-ui.js');
    let plan;
    try { plan = await X.planImport(await X.readFcstdBytes(bytes), { M: await meshKernel(), name: name.replace(/\.fcstd$/i, ''), history: true }); } catch (e) {
      try { return await viaEngine(true); } catch { throw problem(words(e)); }
    }
    return done(row, UI.fcstdOpenReport(info, plan.report), { part: plan.part });
  }

  async function sldprt(row) {
    const X = await import(DEV + 'sldprt-part.js'), UI = await import(DEV + 'sldprt-ui.js');
    let plan, doc;
    try {
      doc = await X.readSwBytes(bytes);
      const M = await meshKernel(), stem = X.stem(name), files = new Map();
      if (doc.kind === 'assembly') {   // the part files beside the assembly, as if chosen in the dialog
        const dir = path.dirname(path.resolve(file));
        let total = 0;
        for (const f of fs.readdirSync(dir)) {
          if (!/\.(sldprt|sldasm)$/i.test(f) || f === name || files.size >= 1000) continue;
          total += fs.statSync(path.join(dir, f)).size;
          if (total > 2 * UI.MAX_FILE) break;
          files.set(f.toLowerCase(), new Uint8Array(fs.readFileSync(path.join(dir, f))));
        }
        plan = await X.planAssembly(doc, { M, name: stem, files });
      } else plan = await X.planPart(doc, { M, name: stem });
    } catch (e) {
      if (/\.sldprt$/i.test(name)) { try { return await viaEngine(true); } catch { /* own words below */ } }
      throw problem(UI.errorText(e));
    }
    return done(row, UI.swOpenReport(info, plan.report), doc.kind === 'assembly' ? { noBody: 'it is an assembly; convert its part files one by one' } : { part: plan.part });
  }

  async function sc(row) {
    const X = await import(DEV + 'sc-part.js'), UI = await import(DEV + 'sc-ui.js');
    try {
      const design = await X.readScBytes(bytes);
      if (!design.bodies.length) throw problem(`${name}: no saved solids, so there is nothing to read without the screen.`);
      const results = await X.buildAll(design);
      const plan = X.planOnePart(design, results, design.name || name.replace(/\.(sc|solidcraft)$/i, ''), name);
      return done(row, UI.scOpenReport(info, design, X.summary(design, results), plan.left || []), { part: plan.part });
    } catch (e) { throw e.problem ? e : problem(words(e)); }
  }

  async function kicad(row) {
    const K = await import(DEV + 'kicad.js');
    let got;
    try { got = K.importKicad(new TextDecoder().decode(bytes), name); } catch (e) { throw problem(words(e)); }
    const report = OR.reportFromLists({ format: 'KiCad board', name, size: bytes.length, unit: 'mm' }, { counts: { bodies: 1, parts: got.board.parts.length }, notes: got.report });
    return done(row, report, { part: got.part });
  }

  async function drawing(row) {
    const isDxf = row.id === 'dxf';
    const UI = await import(DEV + 'dwg3d-ui.js'), D = await import(DEV + 'dwg3d.js');
    let model, extra = null;
    try {
      if (isDxf) {
        const DS = await import(DEV + 'dxf-sketch.js');
        const r = DS.dxfModelOf(bytes);
        model = r.model; extra = r.binary ? null : D.scan3dDxf(r.text);
      } else {
        if (!/^AC\d{4}$/.test(new TextDecoder().decode(bytes.subarray(0, 6)))) throw new Error(t('ccd3.err.not_dwg'));
        model = await (await import(DEV + 'dwg/read-async.js')).readDwgAsync(bytes);
        if (!model.blocks || !model.blocks.length) throw new Error(t('ccd3.err.unreadable', { why: model.report?.notes?.[0] || '' }));
      }
    } catch (e) { throw problem(words(e)); }
    if (isDxf && !UI.has3d(model, extra)) {   // a 2D drawing opens as a sketch
      const R = await import(DEV + 'open-report-read.js');
      try { return done(row, await R.reportOfFile(bytes, name, { t }), { noBody: 'a 2D drawing opens as a sketch, not as a body' }); } catch (e) { throw problem(words(e)); }
    }
    let plan;
    try {
      const read = D.gather(model, { acis: await import(DEV + 'acis/index.js'), extra });
      const unit = D.unitOf(model);
      plan = { ...D.plan(read, { name: name.replace(/\.(dwg|dxf)$/i, ''), unit: unit ? unit.mm : 1 }), unit: unit ? unit.key : 'mm' };
    } catch (e) { throw problem(words(e)); }
    const report = UI.dwgOpenReport(info, model, plan.report, plan.unit);
    const shown = isDxf ? { ...row, level: 'bodies', tested: 'partial' } : row;
    return done(shown, report, plan.part ? { part: plan.part } : { noBody: plan.assembly ? 'a drawing with parts in blocks opens as an assembly, and convert writes one part' : 'no 3D body was read from it' });
  }

  const byName = F.formatByName(name);
  const { engineKind } = await import(DEV + 'engine-map.js');
  if (byName && !/\.stpz$/i.test(name)) {   // compressed STEP: the engine's, as in the app
    switch (byName.id) {
      case 'fcstd': return fcstd(byName);
      case 'sldprt': return sldprt(byName);
      case 'sc': return sc(byName);
      case 'kicad': return kicad(byName);
      case 'dwg': case 'dxf': return drawing(byName);
      case 'step': case '3dm': case 'stl': case '3mf': case 'obj': case 'ply': case 'brep': case 'nas': return ownMesh(byName);
      default:
    }
  }
  if (engineKind(name) === 'primary') return viaEngine();
  throw Object.assign(new Error(`${name}: not a format PartCraft opens. \`partcraft formats\` lists them.`), { usage: true });
}
