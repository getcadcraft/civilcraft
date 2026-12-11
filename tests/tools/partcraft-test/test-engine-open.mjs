#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-engine-open.mjs — 0.13 CVT.1 wiring (convert-wire-13): the mapping from the conversion engine's answer to PartCraft's import shape.
 * One real file per format family (fixtures/convert-wire-13, public files) through convert.js with the lab modules, STEP out, step/read.js in,
 * and the triangles' volume against the engine's own measurement (wasm = native, proven by the engine's regression run).
 *   node tools/partcraft-test/test-engine-open.mjs [--wasm <folder>]
 * Reads the modules of the loader's ENGINE_VERSION: from --wasm <folder>, else from tmp/convert-wasm/<version>/ (fetched from the CDN when
 * missing). A module that cannot be had is a FAIL, not a skip.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev');
const a = process.argv.slice(2);
const { ENGINE_VERSION, CONVERT_BASE } = await import(pathToFileURL(path.join(REPO, 'lib/convert/host.js')).href);
const OWN = !a.includes('--wasm');
const WASM = OWN ? path.join(REPO, 'tmp/convert-wasm', ENGINE_VERSION) : a[a.indexOf('--wasm') + 1];
const FIX = path.join(REPO, 'fixtures/convert-wire-13');
const { createConverter } = await import(pathToFileURL(path.join(DEV, 'convert/convert.js')).href);
const MI = await import(pathToFileURL(path.join(DEV, 'meshimport.js')).href);
const EM = await import(pathToFileURL(path.join(DEV, 'engine-map.js')).href);
const { readStep } = await import(pathToFileURL(path.join(DEV, 'step/read.js')).href);
const en = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

const cv = createConverter({ base: 'http://x/', fetch: async (u) => { const p = path.join(WASM, path.basename(u)); if (OWN && !fs.existsSync(p)) { const r = await fetch(CONVERT_BASE + path.basename(u)); if (r.ok) { fs.mkdirSync(WASM, { recursive: true }); fs.writeFileSync(p, new Uint8Array(await r.arrayBuffer())); } } if (!fs.existsSync(p)) return new Response('', { status: 404 }); const b = fs.readFileSync(p); return new Response(b, { headers: { 'content-length': String(b.length) } }); } });

// routing: which files go to the engine
ok(EM.engineKind('part.IGS') === 'primary' && EM.engineKind('a.f3d') === 'primary' && EM.engineKind('x.CATPart') === 'primary' && EM.engineKind('x.ad_prt') === 'primary', 'engineKind: IGES, Fusion, CATIA, Alibre go to the engine');
ok(EM.engineKind('a.step') === 'fallback' && EM.engineKind('a.3dm') === 'fallback', 'engineKind: STEP and .3dm are only a fallback');
ok(EM.engineKind('a.stl') === null && EM.engineKind('a.json') === null, 'engineKind: files PartCraft opens itself stay where they are');
ok(EM.engineKind('a.sldprt') === 'fallback' && EM.engineKind('a.fcstd') === 'fallback', 'engineKind: SolidWorks and FreeCAD are only a fallback behind the own readers');
ok(['a.par', 'a.psm', 'a.asm', 'a.pvz', 'a.eprt', 'a.easm'].every((n) => EM.engineKind(n) === 'primary'), 'switched on in convert/flags.js (owner 2026-12-07): Solid Edge, Creo View, eDrawings go to the engine');
ok(EM.capabilityNotes('edrawings').some((n) => n.key === 'open.convert.cap.made') && !EM.capabilityNotes('solidedge').some((n) => /cap\.(made|partial_none)$/.test(n.key)) && EM.capabilityNotes('solidedge').some((n) => n.key === 'open.convert.cap.tested' && n.vars.files === 94), 'the notes say the eDrawings files tried were made for testing; Solid Edge was tried on 94 real parts (2026-12-09) and no longer says made-up or no solid');
ok(EM.engineKind('a.onshape-bundle') === null, 'switched off in convert/flags.js: an Onshape bundle is not offered');
ok(EM.engineKind('a.prt.5') === 'primary' && EM.modulesOf('a.prt.5').includes('creo'), 'a versioned .prt.5 is a .prt');
{ const d = await cv.open(new Uint8Array(fs.readFileSync(path.join(FIX, 'box.igs'))), { name: 'box.igs' });
  let why = ''; try { await d.save('onshape'); } catch (e) { why = e.message; }
  ok(/switched off/.test(why), 'the loader refuses a pair that is off: ' + why); d.close();
  why = ''; try { await cv.open(Uint8Array.of(1, 2, 3), { name: 'a.onshape-bundle' }); } catch (e) { why = e.message; }
  ok(/switched off/.test(why), 'the loader refuses a reader that is off: ' + why); }
{ const H = await import(pathToFileURL(path.join(DEV, 'convert/host.js')).href);
  const d = await cv.open(new Uint8Array(fs.readFileSync(path.join(FIX, 'box.stp'))), { name: 'box.stp' });
  const text = H.restampIges(new TextDecoder().decode(await d.save('iges')), { app: 'PartCraft', file: 'box.igs' }); d.close();
  const b = await cv.open(new TextEncoder().encode(text), { name: 'box.igs' }); const m = await b.measure();
  ok(!/cadmpeg/i.test(text) && /PartCraft/.test(text) && text.trimEnd().split('\n').every((l) => l.length === 80) && b.summary.counts.faces === 6 && Math.abs(m.volume - 6000) < 1e-6, 'STEP -> IGES: signed by PartCraft, 80-column records, reads back 6 faces, ' + m.volume + ' mm3'); b.close(); }
ok(EM.modulesOf('a.prt', Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0)).join() === 'nx,creo', '.prt with an OLE header: NX first, then Creo');

// every language key the mapping can name exists in en.json
const keys = new Set();
for (const m of Object.keys(EM.CAPS)) for (const n of EM.capabilityNotes(m)) keys.add(n.key);
for (const k of ['open.convert.cap.untested', 'open.convert.note.some_bodies', ...['history', 'dims', 'looks', 'geometry', 'records', 'other'].map((g) => 'open.convert.lost.' + g), 'open.convert.note.volume', 'open.convert.note.fallback', 'open.convert.err.no_solids']) keys.add(k);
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
    { const rp = MI.repairMesh(MI.meshFromStep({ ...s, notes: [] }));
      ok(rp.report.closed, `${what}: the solids close after the importer's join (${rp.report.triangles} triangles, ${rp.report.openEdges} open edges)`);
      // the CATIA part against its referee (OpenCascade on NIST's STEP, the closed solid only): 1,726,244.134 mm3
      if (name.endsWith('.CATPart')) ok(Math.abs(c.volumeShown / 1726244.134 - 1) < 1e-4, `${what}: ${c.volumeShown.toFixed(1)} mm3 as shown, the referee's closed solid 1,726,244.1`); }
    ok(s.schema && s.schema !== 'other', `${what}: the dialog names the reader (${s.schema})`);
    if (c.ratio !== null) ok(Math.abs(c.ratio - 1) < 0.01 || said('open.convert.note.volume'), `${what}: volume ${c.volumeShown.toFixed(1)} vs engine ${c.volumeEngine.toFixed(1)} (ratio ${c.ratio.toFixed(5)})${Math.abs(c.ratio - 1) < 0.01 ? '' : ' differs: the dialog says so'}`);
    else console.log(`note ${what}: the engine could not measure this model (measure failed); volume not compared; opened anyway`);
    ok(r.notes.every((n) => n.key in en), `${what}: notes name real keys`);
    doc.close();
  } catch (e) { ok(false, `${what}: ${name}: ${e.message}`); }
}

// ACIS: the engine's measure, and its written STEP read by PartCraft's reader, against IronCAD's own STEP of the same parts (OpenCascade: 368,920.178 mm3)
{
  const d = await cv.open(new Uint8Array(fs.readFileSync(path.join(FIX, 'Ironcad_2025_simple_test_parts.sat'))), { name: 'x.sat' });
  const vEng = (await d.measure()).volume;
  const vShown = readStep(await d.save('step')).solids.reduce((n, x) => n + EM.meshVolume(x.positions, x.indices), 0);
  ok(Math.abs(vEng / 368920.178 - 1) < 1e-6 && Math.abs(vShown / 368920.178 - 1) < 0.005, `ACIS: the engine measures ${vEng.toFixed(0)} mm3, its STEP shows ${vShown.toFixed(0)} (referee 368,920)`);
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
