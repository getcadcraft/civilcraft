/* SPDX-License-Identifier: Apache-2.0 */
/**
 * queue-make.mjs — what `cadcraft queue` writes for one PartCraft part or assembly file (MW.1511), with no window.
 * Every writer here is the app's own module (headless/apps.mjs): the queue holds no second copy of an export.
 *
 *   await openDocument(bytes, fileName) → { kind: 'part'|'assembly', cfg, name, status, notes, produce(format, cfg) }
 *     cfg: the file's cleaned `exportOnSave` (null: no rules) · status: statusSnapshot · produce → [{bytes, ext, sheet, perSheet?}]
 */
import { load } from './headless/apps.mjs';
import { partModules } from './headless/part.mjs';

const enc = (b) => (typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b));
const baseOf = (name, fallback) => String(name || fallback).replace(/[^A-Za-z0-9 _.-]+/g, '_').trim().slice(0, 80) || fallback;

async function modules() {
  const m = await partModules();
  const names = ['i18n.js', 'export-on-save.js', 'bodies.js', 'export.js', 'export-mesh.js', 'drawing.js', 'drawing-files.js'];
  const [I, E, B, X, XM, D, DF] = await Promise.all(names.map((f) => load('partcraft', f)));
  return { ...m, I, E, B, X, XM, D, DF };
}

/** STEP of one part as File › Export STEP writes it: exact surfaces, the body names, the face colors, tolerances as data. */
async function partStep(m, part, regen, name, notes) {
  const t = m.I.t;
  const [SE, SN] = await Promise.all([load('partcraft', 'step-exact.js'), load('partcraft', 'step-names.js')]);
  const built = m.B.exportRegen(part, regen, { includeReference: false });
  let out;
  try { out = SE.stepExact(built, part.name || name, { schema: 'AP242', segments: part.resolution || 64, material: part.material || null }); }
  catch (e) { throw new Error(e.code === 'open' ? t('app.export.step_open') : e.code === 'no_solid' ? t('app.export.no_solid') : e.message); }
  let text = SN.nameStepSolids(out.text, part, regen);
  if (part.faceColors?.length || Object.keys(part.featureColors || {}).length) {
    const [{ triangleColors }, { colorByPlace }] = await Promise.all([load('partcraft', 'face-colors.js'), load('partcraft', 'step-face-names.js')]);
    const M = built.mesh, per = M?.triFace && triangleColors(part.faceColors, built.faces, M, part.featureColors);
    if (per) { const labels = []; per.forEach((c, i) => { if (c) labels[M.triFace[i]] = c; }); text = colorByPlace(text, built, Array.from(labels, (c) => c || null)).text; }
  }
  if (part.annotations?.length) {
    try {
      const PO = await load('partcraft', 'part-pmi-out.js');
      const got = PO.writePmi(text, { part, regen: built, faceIds: out.faceIds, edgeIds: out.edgeIds });
      if (got.text) text = got.text;
    } catch (e) { notes.push(t('mw1365.why.failed') + ' ' + e.message); }
  }
  return enc(text);
}

async function openPart(m, raw, fileName) {
  const { P, K, man, B, X, XM, D, DF, E, I } = m, t = I.t;
  const part = P.readPart(raw);
  const AF = await load('partcraft', 'addon-features.js');
  if (AF.usesAddonFeature(part)) throw new Error(t('queue.err.addon'));
  const name = baseOf(part.name, 'part');
  const notes = [];
  let built = null;
  const regen = () => {
    if (!built) {
      built = K.regenerate(part, man);
      const bad = [...(built.results?.values() || [])].filter((r) => r.status === 'error').length;
      if (bad) notes.push(t('queue.note.steps_failed', { n: bad }));
    }
    if (!built.mesh) throw new Error(t('app.export.no_solid'));
    return built;
  };
  let sheets = null;
  const composed = async () => (sheets ||= await DF.partSheets({ part, regen: regen(), M: man }));
  /** The part the mesh and STEP files are written from: cosmetic threads cut in a copy when the rules say so. */
  const source = async (cfg) => {
    const r = regen();
    if (!cfg?.cutThreads) return { part, regen: r };
    const TH = await load('partcraft', 'export-threads.js');
    if (!TH.cosmeticThreads(part, r).count) return { part, regen: r };
    const made = await TH.buildThreaded({ part, regen: r, clearance: cfg.threadClearance ?? TH.startClearance(part), build: async (copy) => K.regenerate(copy, man) });
    if (made.refused.length) notes.push(t('thread.export.refused', { list: made.refused.map((x) => x.name).join(', ') }));
    return { part: made.part, regen: made.regen };
  };

  async function produce(format, cfg) {
    if (format === 'step') { const s = await source(cfg); return [{ bytes: await partStep(m, s.part, s.regen, name, notes), ext: 'step' }]; }
    if (format === 'stl' || format === '3mf') {
      const s = await source(cfg);
      const out = B.exportBodies(s.part, s.regen, { includeReference: false });
      if (out.none) throw new Error(t('refbody.nothing'));
      if (format === 'stl') return [{ bytes: enc(X.stlBinary(out.mesh, name)), ext: 'stl' }];
      const [TP, PO, EM] = await Promise.all([load('partcraft', 'threemf-part.js'), load('partcraft', 'print-objects.js'), load('partcraft', 'emboss.js')]);
      const own = TP.part3mf(s.part, s.regen, out.mesh);
      const objects = PO.autoEntries(XM.threeMfObjects(s.part, s.regen, own.mesh, name, EM.inlaysOf(s.part, s.regen)), s.part.printObjects);
      return [{ bytes: enc(X.threeMf(own.mesh, name, { objects, props: XM.propsOf(s.part), ...own.options() })), ext: '3mf' }];
    }
    if (format === 'dxf' && !part.drawing && !part.drawingSet) {   // no drawing: the first sketch, as Export on every save writes it
      const sk = part.features.find((f) => f.type === 'sketch');
      if (!sk) throw new Error(t('eos.no_sketch'));
      return [{ bytes: enc(X.dxfSketch(sk.sketch).text), ext: 'dxf' }];
    }
    const s = await composed();
    for (const n of s.notes) if (!notes.includes(n)) notes.push(n);
    const list = DF.stampSheets(s.sheets, { name: part.name, drawing: s.drawing, data: s.data, format });
    if (format === 'pdf') { const pdf = await D.toPdf(list); return [{ bytes: pdf.bytes, ext: 'pdf', sheet: 'Sheet1' }]; }
    const write = format === 'dxf' ? DF.sheetDxfFiles : DF.sheetDwgFiles;
    return (await write(list, { title: part.name || '', stem: name + ' - drawing', drawing: s.drawing })).map((f) => ({ bytes: f.bytes, ext: format, sheet: f.sheet, perSheet: true }));
  }
  return { kind: 'part', doc: part, cfg: E.cleanExportOnSave(part.exportOnSave), name, status: E.statusSnapshot(part), notes, produce };
}

/** An open document from a file's bytes. Throws with the reason in words. */
export async function openDocument(bytes, fileName) {
  const m = await modules(), t = m.I.t;
  let raw;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new Error(t('queue.err.unreadable')); }
  if (raw?.format === 'partcraft-assembly') {
    const A = await load('partcraft', 'asm-files.js');
    return A.openAssembly({ raw, M: m.man });
  }
  if (raw?.format === 'partcraft-drawing') throw new Error(t('queue.err.drawing_file'));
  return openPart(m, raw, fileName);
}
