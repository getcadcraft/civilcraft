#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// 0.6 DF.12 (c) (session bim-interop): the property mapping files and the round-trip report, BimCraft's side.
//   node tools/bim-interop-test/test-two-programs.mjs
// Uses the public fixture always; testfiles/samples (IFC4 SampleHouse) and the hand-built bundle when present.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOME = path.resolve(ROOT, '..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const M = await imp('prop-map.js'), R = await imp('roundtrip.js'), P = await imp('ifc-props.js'), B = await imp('bundle-open.js');
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);

let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) pass++; else { fail++; console.log('  FAIL', what, extra === undefined ? '' : JSON.stringify(extra)); } };
const quiet = async (fn) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; console.error = e; } };
const engine = await quiet(() => IfcModel.create(WebIFC, null));
async function open(bytes) {
  const ifc = IfcModel.sharing(engine);
  const model = await quiet(() => ifc.load(bytes));
  return { ifc, model, ix: P.propertyIndex(WebIFC, ifc.api, ifc.modelID, model), cls: R.classificationIndex(ifc.api, ifc.modelID) };
}

console.log('== the mapping table, on the fixture');
const fx = await open(new TextEncoder().encode(fixtureIfc()));
const map = M.buildMap(fx.ix);
ok(map.format === 'cadcraft-property-map' && map.rows.length > 0, 'rows from the model\'s property sets (' + map.rows.length + ')');
ok(map.rows.every((r) => !/^Qto_/.test(r.pset)), 'quantity sets left out');
ok(map.rows.some((r) => r.classes.length) && map.rows.every((r) => r.classes.every((c) => /^Ifc/.test(c))), 'each row knows the classes that carry it');
const zone = map.rows.find((r) => r.pset === 'Fixture_Data' && r.name === 'Zone');
ok(zone && zone.type === 'text' && !zone.standard && zone.revit.datatype === 'TEXT', 'a custom text property', zone);
const sp = await M.revitSharedParams(structuredClone(map));
ok(sp.startsWith('# This is a Revit shared parameter file.\r\n') && /\r\n\*META\tVERSION\tMINVERSION\r\nMETA\t2\t1\r\n\*GROUP\tID\tNAME\r\n/.test(sp), 'shared parameter file header');
const back = M.readRevitSharedParams(sp);
const custom = map.rows.filter((r) => !r.standard);
ok(back.params.length === custom.length && back.params.every((p) => /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(p.guid)), 'one PARAM per custom property, UUID v5 GUIDs; standard sets left out', [back.params.length, custom.length]);
ok(back.params.find((p) => p.name === 'Zone')?.group === 'Fixture_Data', 'grouped by property set');
ok(sp === await M.revitSharedParams(structuredClone(map)), 'the same table gives the same file (stable GUIDs)');
ok((await M.paramGuid('A', 'b')) !== (await M.paramGuid('A', 'c')), 'different properties, different GUIDs');
const psBack = M.readRevitIfcPsets(M.revitIfcPsets(map));
ok(psBack.length === new Set(map.rows.map((r) => r.pset)).size && psBack.every((s) => s.kind === 'I' && s.classes.length), 'IFC-export property set file: every set, instance, with classes');
ok(psBack.flatMap((s) => s.props).length === map.rows.length, 'every property line read back');
const evil = M.buildMap({ fields: [{ id: 'p:Bad\tSet.Na\nme', group: 'Bad\tSet', label: 'Na\nme' }], values: () => new Map([[1, '=cmd']]), value: () => 'IfcWall' });
const ev = M.readRevitIfcPsets(M.revitIfcPsets(evil));
ok(ev.length === 1 && ev[0].pset === 'Bad Set' && ev[0].props.length === 1 && ev[0].props[0].name === 'Na me', 'tabs and line breaks in names cannot break the files', ev);
const csv = M.archicadMapCsv(evil, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
ok(csv.startsWith('﻿') && !/(^|,|\n)=/.test(csv), 'the Archicad CSV: BOM, no formula cells');
const rm = M.readMap(JSON.stringify(map));
ok(rm.ok && rm.map.rows.length === map.rows.length, 'our own map file reads back');
for (const [bad, code] of [['{', 'json'], [{ format: 'x' }, 'format'], [{ format: 'cadcraft-property-map', version: 9 }, 'version'], [{ format: 'cadcraft-property-map', version: 1, rows: 'x' }, 'rows']])
  ok(M.readMap(typeof bad === 'string' ? bad : JSON.stringify(bad)).error === code, 'refused: ' + code);
const tamper = M.readMap({ format: 'cadcraft-property-map', version: 1, rows: [{ pset: 'S', name: 'N', type: 'weird', classes: ['IfcWall', '<script>'], revit: { guid: 'not-a-guid' } }, { pset: '', name: 'x' }] });
ok(tamper.map.rows.length === 1 && tamper.map.rows[0].type === 'text' && tamper.map.rows[0].classes.join() === 'IfcWall' && tamper.map.rows[0].revit.guid === null, 'untrusted rows cleaned');

console.log('== a bundle\'s Archicad definitions in the table');
const bundleFile = path.join(HOME, 'testfiles/archicad-bundle/FZK-Haus.ccbundle.zip');
if (fs.existsSync(bundleFile)) {
  const ob = await B.openBundle(new Blob([fs.readFileSync(bundleFile)]));
  const fzk = await open(await ob.index.read(ob.manifest.model.file));
  const m2 = M.buildMap(fzk.ix, ob.manifest);
  const lb = m2.rows.find((r) => r.pset === 'Pset_WallCommon' && r.name === 'LoadBearing');
  ok(lb && lb.archicad.name === 'Tragende Funktion' && lb.archicad.group === 'Allgemein' && lb.type === 'boolean', 'a definition with an IFC name: Archicad name and group, its type', lb);
  ok(m2.rows.find((r) => r.name === 'Raumnummer')?.archicad.group === 'Raum', 'room properties in the room group');
  ok(m2.rows.filter((r) => r.fromBundle).every((r) => r.classes.length === 0), 'definitions the model lacks are kept, with no classes');
} else console.log('  (skipped: no hand-built bundle)');

console.log('== the round trip report');
const sample = path.join(HOME, 'testfiles/samples/Ifc4_SampleHouse.ifc');
const hasSample = fs.existsSync(sample);
const srcBytes = hasSample ? fs.readFileSync(sample) : Buffer.from(fixtureIfc());
const A = await open(new Uint8Array(srcBytes));
if (hasSample) ok(A.cls.size > 0, 'classifications read (' + A.cls.size + ' elements)');
// 1. through BimCraft with no edit: everything comes back
const ed = new IfcEditor(WebIFC, A.ifc);
const same = await open(ed.save());
const r0 = R.roundTrip(A, same);
ok(r0.elements.kept === r0.elements.before && r0.elements.lost === 0 && r0.elements.added === 0 && r0.elements.classChanged === 0, 'saved by BimCraft unchanged: every element, by GlobalId', r0.elements);
ok(r0.props.every((p) => p.changed === 0 && p.lost === 0), 'every property kept');
ok(r0.classifications.kept === r0.classifications.before && r0.classifications.lost === 0, 'every classification kept', r0.classifications);
// 2. one property edited in BimCraft: exactly that one changes
let edited = false;
for (const id of A.ix.values('guid').keys()) {
  const p = await A.ifc.properties(id);
  const row = p.sets.flatMap((s) => s.rows).find((x) => x.edit && /LABEL|TEXT|IDENTIFIER/i.test(x.edit.valueType || ''));
  if (!row) continue;
  ed.setProperty(id, row.edit, 'CHANGED IN BIMCRAFT');
  const r1 = R.roundTrip(A, await open(ed.save()));
  const ch = r1.props.reduce((n, x) => n + x.changed, 0);
  ok(ch >= 1 && r1.changes.some((c) => c.after === 'CHANGED IN BIMCRAFT'), 'an edited value shows as changed, with both values', ch);
  ok(r1.elements.kept === r1.elements.before, 'and no element lost');
  edited = true;
  break;
}
if (!edited) console.log('  (skipped: no editable text property found)');
// 3. what another program might do, written into the text: a new GlobalId, a dropped classification relation
let text = Buffer.from(srcBytes).toString('latin1');
const guidLine = text.match(/#\d+\s?=\s?IFC(WALL|SLAB|DOOR|WINDOW)[A-Z]*\('([0-9A-Za-z_$]{22})'/);
const elementIds = new Set(A.ix.values('guid').keys());
const relLine = [...text.matchAll(/#\d+\s?=\s?IFCRELASSOCIATESCLASSIFICATION\([^;]*;\r?\n/g)]
  .find((m) => [...m[0].matchAll(/#(\d+)/g)].slice(1).some((r) => elementIds.has(Number(r[1]))));
text = text.replace("'" + guidLine[2] + "'", "'" + '0'.repeat(21) + 'Z' + "'");
if (relLine) text = text.replace(relLine[0], '');
const C = await open(new Uint8Array(Buffer.from(text, 'latin1')));
const r2 = R.roundTrip(A, C);
ok(r2.elements.lost === 1 && r2.elements.added === 1 && r2.lost[0] === guidLine[2], 'a new GlobalId = one lost and one added', r2.elements);
if (relLine) ok(r2.classifications.lost > 0 && r2.classifications.lost <= r2.classifications.before, 'a dropped classification relation is counted as lost', r2.classifications);
const csvR = R.roundTripCsv(r2, ['Set', 'Property', 'Before', 'Kept', 'Changed', 'Lost', 'Added']);
ok(csvR.split('\r\n').length === r2.props.length + 2 && csvR.startsWith('﻿'), 'report CSV: one row per property');
ok(R.keptShare({ before: 8, kept: 6 }) === 75 && R.keptShare({ before: 0, kept: 0 }) === null, 'keptShare');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
