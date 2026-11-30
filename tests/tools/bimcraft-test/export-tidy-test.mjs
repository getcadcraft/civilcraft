#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * export-tidy-test.mjs — BimCraft's IFC export, checked the way a strict reader checks it (0.12: suggestions #1984, #1986, #1987).
 * A small building made through BimCraft's own ops (IFC4, mm): two rooms, a door, a window, a 2550 mm ceiling on a 3300 mm level,
 * a floor, a flat roof drawn as a slab, a slab foundation, a boiler with a Tag and a water closet. Then:
 *   - the writer: Tag (IfcIdentifier) written as a plain string, not IFCLABEL('…') (#1986)
 *   - rooms: height under the ceiling, IfcRelSpaceBoundary to walls / floor / ceiling, INTERNAL / EXTERNAL (#1987)
 *   - a drawn floor with Use roof: IfcSlab .ROOF. "Flat roof", outside; back to a floor (#1987)
 *   - ifc-export-tidy.js: PredefinedType left to the type (OJT001), a 0.10-style typed Tag mended, an orphan shape dropped, a type's
 *     set moved to HasPropertySets (#1984, #1986); cc-ifc's conform(); IfcOpenShell's validator when a venv has it.
 *   node tools/bimcraft-test/export-tidy-test.mjs [--verbose] [--keep <out.ifc>] [--raw <before-tidy.ifc>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
const KEEP = process.argv.includes('--keep') ? path.resolve(process.argv[process.argv.indexOf('--keep') + 1]) : null;
const RAW = process.argv.includes('--raw') ? path.resolve(process.argv[process.argv.indexOf('--raw') + 1]) : null;   // the untidied 0.10-style file (browser-export-tidy.mjs opens it in the lab)
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcFile } = await imp('ifc/model.js');
const { conform } = await imp('ifc/conform.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { ModelWriter } = await imp('model-write.js');
const OPS = await imp('model-ops.js');
const N = await imp('new-model.js');
const FO = await imp('family-ops.js');
const EQ = await imp('mep/equipment.js');
const FD = await imp('res-foundation.js');
const DF = await imp('model-floors.js');
const SB = await imp('space-boundaries.js');
const { tidyForExport } = await imp('ifc-export-tidy.js');

let pass = 0, fail = 0;
const ok = (c, m, detail = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (detail ? ' (' + detail + ')' : '')); } };
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; } };
const dec = (b) => new TextDecoder().decode(b);
const enc = (s) => new TextEncoder().encode(s);

const text = N.newBuilding({ name: 'Export check', levels: N.stackLevels(2, 3300, (i) => 'Level ' + (i + 1)), fileName: 'x.ifc', now: new Date('2026-11-24T12:00:00Z') });
const eng = await quiet(IfcModel.create)(WebIFC, null);
await quiet((b) => eng.load(b))(enc(text));
const ed = new IfcEditor(WebIFC, eng);
const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const [L1, L2] = OPS.snapshotModel(ed).levels;
const ring = (pts) => pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));
ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: ring([[0, 0], [6000, 0], [6000, 4000], [0, 4000]]), height: 3300 }));
ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], height: 3300 }));
const south = OPS.snapshotModel(ed).walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1 && Math.min(w.a[0], w.b[0]) < 100);
ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'right' }));
ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'win-fixed', offset: 2200, face: 'right' }));
ed.modelChange(OPS.placeFloor({ storey: L1.guid, seed: [4500, 2000], mode: 'room', kind: 'concrete' }));
ed.modelChange(DF.placeDrawnFloor({ storey: L2.guid, points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], kind: 'concrete', use: 'roof', thickness: 200 }));
ed.modelChange(FD.placeFoundation({ kind: 'slab', level: L1.guid, seed: [1500, 2000] }));
ed.modelChange(EQ.placeEquipment({ storey: L1.guid, kind: 'boiler', x: 4500, y: 2000, tag: 'B-1' }));
ed.modelChange(FO.placeFamily({ storey: L1.guid, family: 'fam-wc', x: 1000, y: 3000 }), { label: 'Place' });

const rooms = () => { const D = OPS.snapshotModel(ed).derived; return D.spaces.filter((s) => s.storey === L1.id).sort((a, b) => a.seed[0] - b.seed[0]); };
const qto = (id, name) => { const w = W(); for (const d of w.defs(id)) { const l = ed.api.GetLine(ed.mid, d.def, false); for (const h of l.Quantities || []) { const q = ed.api.GetLine(ed.mid, h.value, false); if (q && q.Name?.value === name) return Number(q.LengthValue?.value ?? q.LengthValue ?? q.VolumeValue?.value ?? q.VolumeValue); } } return null; };

console.log('== rooms: height under the ceiling, space boundaries (#1987)');
let [r1, r2] = rooms();
ok(r1 && r2 && qto(r1.id, 'Height') === 3300 && qto(r2.id, 'Height') === 3300, 'no ceiling yet: both rooms are the level\'s 3300 mm', qto(r1?.id, 'Height'));
const b2 = SB.readBoundaries(W(), r2.id);
ok(b2.length === 5 && b2.filter((b) => b.io === 'EXTERNAL').length === 3 && b2.filter((b) => b.io === 'INTERNAL').length === 1 && b2.filter((b) => b.io === 'NOTDEFINED').length === 1 && b2.every((b) => b.geometry),
  'room 2: three outside walls EXTERNAL, the partition INTERNAL, its floor; each with a connection surface', JSON.stringify(b2.map((b) => b.io)));
ok(SB.readBoundaries(W(), r1.id).length === 4, 'room 1: its four walls (no floor drawn in it)');
ed.modelChange(OPS.placeCeiling({ storey: L1.guid, seed: [1500, 2000], mode: 'room', height: 2550 }));
[r1, r2] = rooms();
ok(qto(r1.id, 'Height') === 2550 && qto(r1.id, 'FinishCeilingHeight') === 2550 && qto(r2.id, 'Height') === 3300,
  'a 2550 mm ceiling in room 1: its Height and FinishCeilingHeight 2550; room 2 stays 3300', [qto(r1.id, 'Height'), qto(r2.id, 'Height')].join());
const vol1 = qto(r1.id, 'NetVolume'), area1 = (() => { const w = W(); for (const d of w.defs(r1.id)) { const l = ed.api.GetLine(ed.mid, d.def, false); for (const h of l.Quantities || []) { const q = ed.api.GetLine(ed.mid, h.value, false); if (q?.Name?.value === 'NetFloorArea') return Number(q.AreaValue?.value ?? q.AreaValue); } } return 0; })();
ok(area1 > 0 && Math.abs(vol1 - area1 * 2.55) < 1e-6, 'room 1 NetVolume = NetFloorArea × 2.55 m (' + vol1.toFixed(3) + ' m³), not × 3.3', String(area1));
const b1 = SB.readBoundaries(W(), r1.id);
ok(b1.length === 5 && b1.some((b) => b.io === 'NOTDEFINED'), 'room 1 is bounded by its ceiling too');
const ceil = OPS.snapshotModel(ed).derived.ceilings[0];
ed.modelChange(OPS.removeElements({ derived: [ceil.guid] }));
[r1] = rooms();
ok(qto(r1.id, 'Height') === 3300 && SB.readBoundaries(W(), r1.id).length === 4, 'ceiling deleted: room 1 is 3300 mm again, four boundaries');
ed.undo();
[r1] = rooms();
ok(qto(r1.id, 'Height') === 2550 && SB.readBoundaries(W(), r1.id).length === 5, 'undo: the ceiling and the 2550 mm room are back');
const wallGone = OPS.snapshotModel(ed).walls.find((w) => Math.abs(w.a[0] - 3000) < 1 && Math.abs(w.b[0] - 3000) < 1);
ed.modelChange(OPS.removeElements({ walls: [wallGone.guid] }));
const one = rooms();
ok(one.length === 1 && SB.readBoundaries(W(), one[0].id).every((b) => b.element && ed.api.GetLine(ed.mid, b.element, false)), 'partition deleted: one room, every boundary names an element that exists');
ed.undo();

console.log('== flat roof drawn as a slab (#1987)');
const roofTxt = dec(ed.save());
ok(/IFCSLAB\('[^']{22}',#\d+,'Flat roof',\$,'Flat roof',#\d+,#\d+,\$,\.ROOF\.\);/.test(roofTxt), 'IfcSlab "Flat roof" .ROOF.');
const df = DF.readDrawnFloors(W())[0];
ok(df.use === 'roof' && W().readPset(df.id, 'Pset_SlabCommon')?.IsExternal === true, 'read back as Use roof; Pset_SlabCommon IsExternal true');
ed.modelChange(DF.changeDrawnFloor(df.guid, { use: 'floor' }));
const df2 = DF.readDrawnFloors(W())[0], l2 = ed.api.GetLine(ed.mid, df2.id, false);
ok(df2.use === 'floor' && l2.PredefinedType?.value === 'FLOOR' && l2.Name?.value === 'Floor' && W().readPset(df2.id, 'Pset_SlabCommon')?.IsExternal === false, 'changed to a floor: .FLOOR., "Floor", inside');
ed.undo();

console.log('== the writer: Tag is a plain string (#1986)');
const raw = dec(ed.save());
const boiler = raw.split('\n').find((l) => /=IFCBOILER\(/.test(l)) || '';
ok(/,'B-1',\.WATER\.\);$/.test(boiler) && !/IFCLABEL\('B-1'\)/.test(boiler), "IfcBoiler Tag written 'B-1'", boiler.slice(-60));
ok(!raw.split('\n').some((l) => /^#\d+=IFC(?!PROPERTY|QUANTITY|MEASUREWITHUNIT|PROPERTYSINGLEVALUE)\w+\(.*,IFC(LABEL|IDENTIFIER|TEXT)\('/.test(l) && !/^#\d+=IFC(PROPERTYSINGLEVALUE|PROPERTYENUMERATEDVALUE|PROPERTYLISTVALUE|PROPERTYBOUNDEDVALUE)\(/.test(l)),
  'no line outside property values carries IFCLABEL / IFCIDENTIFIER / IFCTEXT');

console.log('== ifc-export-tidy.js (#1984, #1986, #1987)');
// a 0.10-style file: the boiler's Tag typed, an orphan IfcProductDefinitionShape, a type in an IfcRelDefinesByProperties
let old = raw.replace(/,'B-1',\.WATER\.\);/, ",IFCLABEL('B-1'),.WATER.);");
const maxId = Math.max(...[...old.matchAll(/^#(\d+)=/gm)].map((m) => Number(m[1])));
const ctx = /^#(\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/m.exec(old)[1];
old = old.replace('ENDSEC;\nEND-ISO', `#${maxId + 1}=IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',());\n#${maxId + 2}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${maxId + 1}));\nENDSEC;\nEND-ISO`);
if (RAW) fs.writeFileSync(RAW, old);
const T = tidyForExport(enc(old));
if (VERBOSE) console.log('  tidy', JSON.stringify(T.changed));
const out = dec(T.bytes);
ok(T.changed.typed >= 1 && /=IFCBOILER\([^;]*,'B-1',\$\);/.test(out), "0.10's IFCLABEL('B-1') Tag mended to 'B-1' (and its WATER left to its IfcBoilerType)");
ok(T.changed.orphans === 1 && !out.includes('#' + (maxId + 2) + '=') && !out.includes('#' + (maxId + 1) + '='), 'the orphan IfcProductDefinitionShape and its representation dropped');
const f = IfcFile.open(T.bytes), s = f.schema;
let repeat = 0, keptOwn = 0;
for (const rid of f.ofType('IFCRELDEFINESBYTYPE')) {
  const tp = f.attr(f.attr(rid, 'RelatingType').ref, 'PredefinedType')?.enum;
  for (const o of f.attr(rid, 'RelatedObjects')) { const v = f.attr(o.ref, 'PredefinedType')?.enum; if (v && tp && tp !== 'NOTDEFINED') { if (v === tp || v === 'NOTDEFINED') repeat++; else keptOwn++; } }
}
ok(T.changed.predefined >= 6 && repeat === 0, 'OJT001: no occurrence repeats its type\'s PredefinedType (' + T.changed.predefined + ' left to the type: walls, door, window, water closet, boiler)');
const wc = f.ofType('IFCSANITARYTERMINAL')[0], wcType = [...f.ofType('IFCRELDEFINESBYTYPE')].map((r) => [f.attr(r, 'RelatingType').ref, f.attr(r, 'RelatedObjects').map((o) => o.ref)]).find(([, objs]) => objs.includes(wc))?.[0];
ok(f.attr(wc, 'PredefinedType') === null && f.attr(wcType, 'PredefinedType')?.enum === 'TOILETPAN', 'the water closet: occurrence empty, its type TOILETPAN');
ok(f.ofType('IFCRELDEFINESBYPROPERTIES').every((r) => f.attr(r, 'RelatedObjects').every((o) => !s.isA(f.type(o.ref), 'IFCTYPEOBJECT'))), 'no type object in an IfcRelDefinesByProperties (its sets are in HasPropertySets)', String(T.changed.typeSets));
ok(f.ofType('IFCRELSPACEBOUNDARY').length === 10, 'ten IfcRelSpaceBoundary in the file (each room: four walls and its floor or ceiling)', String(f.ofType('IFCRELSPACEBOUNDARY').length));
const c = conform(T.bytes);
ok(c.ok, 'cc-ifc conform(): the tidied file matches IFC4', JSON.stringify(c.errors.slice(0, 3)));
ok(tidyForExport(T.bytes).bytes === T.bytes || tidyForExport(T.bytes).changed.predefined === 0, 'tidying again changes nothing');
const eng2 = await quiet(IfcModel.create)(WebIFC, null);
const m2 = await quiet((b) => eng2.load(b))(T.bytes);
ok(m2.elements >= 8, 'the tidied file opens again in BimCraft', String(m2.elements));
if (KEEP) { fs.writeFileSync(KEEP, T.bytes); console.log('  kept ' + KEEP); }

const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
if (py) {
  console.log('== IfcOpenShell (outside checker)');
  const tmp = path.join(ROOT, 'tmp', 'export-tidy-' + process.pid + '.ifc');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, T.bytes);
  try {
    const n = Number(execFileSync(py, ['-I', '-c', [
      'import sys, ifcopenshell, ifcopenshell.validate as v',
      'f = ifcopenshell.open(sys.argv[1]); lg = v.json_logger(); v.validate(f, lg, express_rules=True)',
      'bad = 0', 'for e in f:', '    try: e.get_info()', '    except Exception: bad += 1',
      'print(sum(1 for s in lg.statements if str(s.get("level")).upper().endswith("ERROR")) + bad)'].join('\n'), tmp], { encoding: 'utf8', timeout: 120000 }).trim());
    ok(n === 0, 'IfcOpenShell reads every line and its validator (schema + rules) finds no error', String(n));
  } finally { fs.rmSync(tmp, { force: true }); }
} else console.log('  --   no venv with ifcopenshell: IfcOpenShell check skipped');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
