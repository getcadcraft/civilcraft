#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-engine-open.mjs — 0.13 CVT.1 wiring (convert-wire-13): the mapping from the conversion engine's answer to PartCraft's import shape.
 * One real file per format family (fixtures/convert-wire-13, public files) through convert.js with the lab modules, STEP out, step/read.js in,
 * and the triangles' volume against the engine's own measurement (wasm = native, proven by the engine's regression run).
 *   node tools/partcraft-test/test-engine-open.mjs [--wasm <folder>]
 * Needs the lab modules (public_html/assets/convert-lab/0.1.0/cvt-*.wasm); a missing module is a FAIL, not a skip.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev');
const a = process.argv.slice(2);
const WASM = a.includes('--wasm') ? a[a.indexOf('--wasm') + 1] : path.join(REPO, 'public_html/assets/convert-lab/0.1.0');
const FIX = path.join(REPO, 'fixtures/convert-wire-13');
const { createConverter } = await import(pathToFileURL(path.join(DEV, 'convert/convert.js')).href);
const MI = await import(pathToFileURL(path.join(DEV, 'meshimport.js')).href);
const EM = await import(pathToFileURL(path.join(DEV, 'engine-map.js')).href);
const { readStep } = await import(pathToFileURL(path.join(DEV, 'step/read.js')).href);
const en = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

const cv = createConverter({ base: 'http://x/', fetch: async (u) => { const p = path.join(WASM, path.basename(u)); if (!fs.existsSync(p)) return new Response('', { status: 404 }); const b = fs.readFileSync(p); return new Response(b, { headers: { 'content-length': String(b.length) } }); } });

// routing: which files go to the engine
ok(EM.engineKind('part.IGS') === 'primary' && EM.engineKind('a.f3d') === 'primary' && EM.engineKind('x.CATPart') === 'primary' && EM.engineKind('x.ad_prt') === 'primary', 'engineKind: IGES, Fusion, CATIA, Alibre go to the engine');
ok(EM.engineKind('a.step') === 'fallback' && EM.engineKind('a.3dm') === 'fallback', 'engineKind: STEP and .3dm are only a fallback');
ok(EM.engineKind('a.stl') === null && EM.engineKind('a.sldprt') === null && EM.engineKind('a.fcstd') === null && EM.engineKind('a.json') === null, 'engineKind: files PartCraft opens itself stay where they are');
ok(EM.modulesOf('a.prt', Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0)).join() === 'nx,creo', '.prt with an OLE header: NX first, then Creo');

// every language key the mapping can name exists in en.json
const keys = new Set();
for (const m of Object.keys(EM.CAPS)) for (const n of EM.capabilityNotes(m)) keys.add(n.key);
for (const k of ['open.convert.cap.untested', 'open.convert.note.some_bodies', 'open.convert.note.losses', 'open.convert.note.volume', 'open.convert.note.fallback', 'open.convert.err.no_solids']) keys.add(k);
ok([...keys].every((k) => k in en), 'every note key is in lang/en.json (' + keys.size + ' keys)');
ok([...keys].every((k) => k === k.toLowerCase()), 'all key names are lower case');

// real files, one per family
const files = [
  ['box.igs', 'IGES (exchange)'],
  ['box.usda', 'OpenUSD (exchange)'],
  ['Ironcad_2025_simple_test_parts.sat', 'ACIS (exchange), 5 bodies'],
  ['region_B.f3d', 'Fusion (Autodesk)'],
  ['INV_nist_ctc_01_asme1_2021.ipt', 'Inventor (Autodesk, NIST)'],
  ['nist_ftc_07_asme1_rd_ct5290_ra.CATPart', 'CATIA (NIST)'],
  ['box.AD_PRT', 'Alibre'],
  ['Block_ACIS_100x50x20.ics', 'IronCAD'],
  ['box.stp', 'STEP (the fallback path)'],
];
for (const [name, what] of files) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(FIX, name)));
  try {
    const doc = await cv.open(bytes, { name });
    let measure = null;
    try { measure = await doc.measure(); } catch { /* the engine could not measure it: the volume line is then skipped, and said */ }
    const step = await doc.save('step');
    const r = EM.mapEngineResult({ stepBytes: step, readStep, summary: doc.summary, measure, module: doc.module });
    const c = r.check, s = r.partcraft;
    const said = (k) => r.notes.some((n) => n.key === k);
    ok(s.solids.length === doc.summary.counts.bodies || (s.solids.length < doc.summary.counts.bodies && said('open.convert.note.some_bodies')), `${what}: ${name} -> ${doc.module}: ${doc.summary.counts.bodies} bodies in, ${s.solids.length} solids out${s.solids.length < doc.summary.counts.bodies ? ' (said in the dialog)' : ''}`);
    ok(s.solids.every((x) => x.indices.length >= 12 && x.positions.length >= 12), `${what}: every solid has triangles`);
    { const rp = MI.repairMesh(MI.meshFromStep({ ...s, notes: [] })); const openOk = name.endsWith('.CATPart');   // 36 dense faces hit the STEP tessellator's per-face point cap (step.face_points_cap): 24 open edges; the dialog says "stays open" and nothing is added
      ok(rp.report.closed !== openOk, `${what}: the solids ${openOk ? 'stay open (the importer says so, a known limit of its tessellator on dense faces)' : 'close'} after the importer's join (${rp.report.triangles} triangles, ${rp.report.openEdges} open edges)`); }
    ok(s.schema && s.schema !== 'other', `${what}: the dialog names the reader (${s.schema})`);
    if (c.ratio !== null) ok(Math.abs(c.ratio - 1) < 0.01 || said('open.convert.note.volume'), `${what}: volume ${c.volumeShown.toFixed(1)} vs engine ${c.volumeEngine.toFixed(1)} (ratio ${c.ratio.toFixed(5)})${Math.abs(c.ratio - 1) < 0.01 ? '' : ' differs: the dialog says so'}`);
    else console.log(`note ${what}: the engine could not measure this model (measure failed); volume not compared; opened anyway`);
    ok(r.notes.every((n) => n.key in en), `${what}: notes name real keys`);
    doc.close();
  } catch (e) { ok(false, `${what}: ${name}: ${e.message}`); }
}

// the SAT's volume gap is the engine's STEP writer, not the mapping: IronCAD's own STEP of the same parts reads (through PartCraft's reader) to the engine's measurement
{
  const ref = readStep(fs.readFileSync(path.join(FIX, 'Ironcad_2025_simple_test_parts.stp')));
  const vRef = ref.solids.reduce((n, x) => n + EM.meshVolume(x.positions, x.indices), 0);
  const d = await cv.open(new Uint8Array(fs.readFileSync(path.join(FIX, 'Ironcad_2025_simple_test_parts.sat'))), { name: 'x.sat' });
  const vEng = (await d.measure()).volume;
  ok(Math.abs(vRef / vEng - 1) < 0.01, `ACIS: IronCAD's own STEP gives ${vRef.toFixed(0)} mm3, the engine measures ${vEng.toFixed(0)} (the neutral model is right; the engine's written STEP loses cylinder volume: see the log)`);
  d.close();
}

// a model with no solid: the honest error, never an empty part
try { EM.mapEngineResult({ stepBytes: new TextEncoder().encode('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n'), readStep, summary: { counts: { bodies: 2, faces: 0 } }, module: 'iges' }); ok(false, 'a STEP with no solid is refused'); }
catch (e) { ok(e instanceof EM.EngineError && e.code === 'open.convert.err.no_solids' && e.vars.bodies === 2, 'no solids: open.convert.err.no_solids with the file\'s counts'); }
// a file the engine refuses
try { await cv.open(new Uint8Array(fs.readFileSync(path.join(FIX, 'README.txt'))), { name: 'notes.igs' }); ok(false, 'a text file named .igs is refused'); }
catch (e) { ok(/./.test(e.message), 'a file that is not IGES is refused by the engine: ' + e.message.slice(0, 80)); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
