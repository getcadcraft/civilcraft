#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// BimCraft's side of DF.12 (session bim-interop): the Archicad signature check (a) and project bundles (b).
//   node tools/archicad-bundle/test/test-bimcraft-side.mjs [--build dev]
// Needs no Archicad. Uses fixtures/ (clean clone) and, when present, testfiles/archicad-bundle/FZK-Haus.ccbundle.zip
// (node tools/archicad-bundle/make-sample.mjs builds it once).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';
import { writeZip, fzkManifest } from './bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..');
const HOME = path.resolve(ROOT, '..');
const BUILD = process.argv.includes('--build') ? process.argv[process.argv.indexOf('--build') + 1] : 'dev';
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft', BUILD);
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const B = await import(pathToFileURL(path.join(APP, 'bundle-open.js')).href);
const WebIFC = await import(pathToFileURL(path.join(APP, 'ifc/api.js')).href);
const { IfcModel } = await import(pathToFileURL(path.join(APP, 'ifc-model.js')).href);

let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) pass++; else { fail++; console.log('  FAIL', what, extra ?? ''); } };
const quiet = async (fn) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; console.error = e; } };
const enc = (s) => new TextEncoder().encode(s);
const rejects = async (p, code, what) => { try { await p; ok(false, what, 'no error'); } catch (e) { ok(e.code === code, what, e.code + ' ' + e.message); } };

console.log('== (a) the Archicad signature');
ok(B.archicadSignature(enc('ROF FDB \u0001\u0002')), 'ROF FDB  at 0 is a project');
ok(!B.archicadSignature(enc('ROF FDB')), 'seven bytes are not enough');
ok(!B.archicadSignature(enc(' ROF FDB ')), 'only at offset 0');
ok(!B.archicadSignature(null), 'no head');
ok(B.archicadVerdict('Tower.pln', enc('ROF FDB xyz')) === 'project', 'Tower.pln with the signature → project');
ok(B.archicadVerdict('Tower.tpl', enc('ROF FDB xyz')) === 'project', '.tpl with the signature → project');
ok(B.archicadVerdict('Tower.pln', enc('not read')) === 'renamed', 'Tower.pln without it → renamed');
ok(B.archicadVerdict('TOWER.PLA', enc('PK\u0003\u0004')) === 'renamed', 'upper-case .PLA without it → renamed');
ok(B.archicadVerdict('Tower.dat', enc('ROF FDB ')) === 'project', 'any name with the signature → project');
ok(B.archicadVerdict('Tower.ifc', enc('ISO-10303-21;')) === null, 'an IFC is neither');
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
ok(/Archicad project: its first bytes say so/.test(en['open.pln.project']) && /does not start like one/.test(en['open.pln.renamed']), 'both messages in en.json');
ok(!('open.pln' in en), 'the old message key is gone');
const js = fs.readFileSync(path.join(APP, 'bimcraft.js'), 'utf8');
ok(/archicadVerdict\(file\.name, head\)/.test(js), 'bimcraft.js open() uses the verdict');

console.log('== zip index');
const pdf = fs.readFileSync(path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf'));
const ifcBytes = fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc'));
const small = (manifest, extra = []) => writeZip([{ name: 'manifest.json', data: JSON.stringify(manifest) }, { name: 'model/house.ifc', data: ifcBytes }, { name: 'layouts/A-101.pdf', data: pdf, deflate: false }, ...extra]);
const base = () => ({ format: 'cadcraft-project-bundle', version: 1, model: { file: 'model/house.ifc' }, layouts: [{ id: 'l1', name: 'Plan', number: 'A-101', pdf: 'layouts/A-101.pdf', dwg: 'layouts/A-101.dwg' }] });
const zipBytes = small(base(), [{ name: '../evil.txt', data: 'x' }, { name: '/abs.txt', data: 'x' }, { name: 'dir/', data: '' }]);
const ix = await B.ZipIndex.open(zipBytes);
ok(ix.has('manifest.json') && ix.has('model/house.ifc'), 'entries listed');
ok(!ix.has('../evil.txt') && !ix.has('/abs.txt') && ix.skipped.length === 2, 'unsafe names skipped', ix.skipped);
ok((await ix.read('model/house.ifc')).length === ifcBytes.length, 'deflated entry read back whole');
ok(Buffer.from(await ix.read('layouts/A-101.pdf')).equals(pdf), 'stored entry byte for byte');
await rejects(ix.read('model/house.ifc', { max: 10 }), 'toolarge', 'max refuses a larger entry');
await rejects(ix.read('nope'), 'missing', 'unknown entry');
const asBlob = await B.ZipIndex.open(new Blob([zipBytes]));
ok((await asBlob.text('manifest.json')).includes('cadcraft-project-bundle'), 'a Blob is read by ranges');
await rejects(B.ZipIndex.open(enc('hello world, not a zip at all')), 'notzip', 'not a zip');
const enc1 = writeZip([{ name: 'manifest.json', data: '{}', flags: 1 }]);
await rejects((await B.ZipIndex.open(enc1)).read('manifest.json'), 'encrypted', 'encrypted entry refused');
const z64 = Uint8Array.from(zipBytes); { const dv = new DataView(z64.buffer); dv.setUint16(z64.length - 22 + 10, 0xffff, true); }
await rejects(B.ZipIndex.open(z64), 'zip64', 'zip64 refused');

console.log('== manifest');
const r0 = B.readManifest(JSON.stringify(fzkManifest()));
ok(r0.ok && r0.notes.length === 0, 'FZK manifest reads clean', r0.notes);
ok(r0.manifest.views.length === 4 && r0.manifest.layouts.length === 2 && r0.manifest.standards.layers.length === 11, 'counts kept');
ok(r0.manifest.standards.layer_combinations[1].layers['Grundstück & Umgebung'].hidden === true, 'layer combination states kept');
for (const [bad, code] of [['{', 'json'], ['[]', 'json'], [{ format: 'x', version: 1, model: { file: 'a.ifc' } }, 'format'], [{ format: 'cadcraft-project-bundle', version: 2, model: { file: 'a.ifc' } }, 'version'], [{ format: 'cadcraft-project-bundle', version: 1 }, 'model'], [{ format: 'cadcraft-project-bundle', version: 1, model: { file: '../a.ifc' } }, 'model']]) {
  const r = B.readManifest(typeof bad === 'string' ? bad : JSON.stringify(bad));
  ok(!r.ok && r.error === code, 'refused: ' + code);
}
let deep = {}; const top = deep; for (let i = 0; i < 40; i++) { deep.x = {}; deep = deep.x; }
ok(B.readManifest({ ...base(), deep: top }).error === 'depth', 'too deep refused');
const messy = B.readManifest({ ...base(), views: [
  { name: 'Ok', kind: 'plan', scale: 50, story: 0 },
  { name: 'Bad scale', scale: 'big', kind: 'weird', file: '../x.dwg' },
  { kind: 'plan' },
  { name: 'A\u0000B', story: 9, layer_combination: 'Nope', zoom: { x0: 0, y0: 0, x1: 'a', y1: 1 } },
], stories: [{ index: 0, name: 'EG' }], standards: { layer_combinations: [{ name: 'Real', layers: { W: { hidden: 'yes' } } }], pen_sets: [{ name: 'P', pens: [{ index: 1, color: 'red', weight: 0.1 }, { index: 300 }] }] }, layouts: [{ name: 'L', drawings: [{ name: 'd', view: 'ghost' }] }] });
const mv = messy.manifest.views;
ok(messy.ok && mv.length === 3, 'a view without a name is dropped, others kept');
ok(mv[1].scale === undefined && mv[1].kind === 'other' && mv[1].file === undefined, 'bad fields dropped, the row kept');
ok(mv[2].name === 'AB' && mv[2].zoom === undefined, 'control characters stripped; half a zoom dropped');
const where = messy.notes.map((n) => n.where + ':' + n.what);
for (const w of ['views[1].scale:number', 'views[1].kind:kind', 'views[1].file:path', 'views[2].name:missing', 'views[3].story:unknown', 'views[3].layer_combination:unknown', 'layouts[0].drawings[0].view:unknown', 'standards.pen_sets[0].pens[0].color:color', 'standards.layer_combinations[0].layers.W.hidden:yesno'])
  ok(where.includes(w), 'noted ' + w, where);
ok(messy.manifest.standards.pen_sets[0].pens.length === 1, 'pen index out of range dropped');

console.log('== openBundle');
const ob = await B.openBundle(zipBytes);
ok(ob.manifest.model.file === 'model/house.ifc', 'model named');
ok(ob.missing.length === 1 && ob.missing[0] === 'layouts/A-101.dwg', 'missing layout DWG reported', ob.missing);
await rejects(B.openBundle(writeZip([{ name: 'x.txt', data: 'x' }])), 'nomanifest', 'a zip without manifest.json');
await rejects(B.openBundle(writeZip([{ name: 'manifest.json', data: JSON.stringify(base()) }])), 'nomodel', 'manifest naming a model the zip lacks');

console.log('== the model side (cc-ifc): layers and views');
const sample = path.join(HOME, 'testfiles/archicad-bundle/FZK-Haus.ccbundle.zip');
if (!fs.existsSync(sample)) console.log('  (skipped: no', sample, '— run node tools/archicad-bundle/make-sample.mjs)');
else {
  const fb = await B.openBundle(new Blob([fs.readFileSync(sample)]));
  ok(fb.notes.length === 0 && fb.missing.length === 0, 'sample bundle clean', [fb.notes, fb.missing]);
  const ifc = await quiet(() => IfcModel.create(WebIFC, null));
  const m = await quiet(async () => ifc.load(await fb.index.read(fb.manifest.model.file)));
  const layers = B.layerIndex(ifc.api, ifc.modelID, m);
  ok(layers.size === 11, '11 presentation layers', [...layers.keys()]);
  ok(layers.get('Außenwände')?.size > 0 && layers.get('Grundstück & Umgebung')?.size > 0, 'escaped names decoded and filled', [...layers].map(([k, v]) => k + ' ' + v.size).join(', '));
  const site = layers.get('Grundstück & Umgebung');
  ok([...site].every((id) => m.classOf.has(id)), 'layer members are elements');
  const guids = B.storeyGuids(ifc.api, ifc.modelID, m);
  const eg = m.storeys.find((s) => guids.get(s.id) === '2eyxpyOx95m90jmsXLOuR0');
  ok(!!eg, 'storey GlobalIds read', [...guids.values()]);
  const vp = B.viewPlan(fb.manifest, fb.manifest.views[0], m, layers, guids);
  ok(vp.mode === 'plan' && vp.storeyIds?.[0] === eg.id && vp.scale === 100, 'plan view → its storey and scale');
  ok(vp.hidden.size === site.size && [...site].every((id) => vp.hidden.has(id)), '"Entwurf ohne Umgebung" hides the site layer only');
  const rb = B.viewPlan(fb.manifest, fb.manifest.views[2], m, layers, guids);
  ok(rb.hidden.size > site.size && rb.scale === 50, 'Rohbau hides more, at 1:50');
  const v3 = B.viewPlan(fb.manifest, fb.manifest.views[3], m, layers, guids);
  ok(v3.mode === '3d' && v3.storeyIds === null && v3.hidden.size === 0, '3D view: every storey, nothing hidden');
  const byName = B.viewPlan({ ...fb.manifest, stories: [{ index: 1, name: 'Dachgeschoss' }] }, { ...fb.manifest.views[1] }, m, layers, null);
  ok(byName.storeyIds?.[0] === m.storeys.find((s) => s.name === 'Dachgeschoss')?.id, 'story matched by name without GUIDs');
  const tree = B.viewTree(fb.manifest.views);
  ok(tree.length === 3 && tree[0].path.join('/') === 'Grundrisse' && tree[0].items.length === 2, 'views grouped by folder');
  ifc.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
