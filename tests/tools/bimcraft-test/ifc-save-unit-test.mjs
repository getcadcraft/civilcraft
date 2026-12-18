#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc-save-unit-test.mjs — Save as IFC's length unit (ifc-save-unit.js) and its room and area check (ifc-save-rooms.js).
 *   node tools/bimcraft-test/ifc-save-unit-test.mjs [--keep <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const KEEP = process.argv.includes('--keep') ? path.resolve(process.argv[process.argv.indexOf('--keep') + 1]) : null;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { ModelWriter } = await imp('model-write.js');
const OPS = await imp('model-ops.js');
const SP = await imp('spaces-ops.js');
const N = await imp('new-model.js');
const U = await imp('ifc-save-unit.js');
const { roomWarnings } = await imp('ifc-save-rooms.js');
const { lengthUnitOf } = await imp('ifc-util.js');
const { Doc } = await imp('ifc/fixups.js');

let pass = 0, fail = 0;
const ok = (c, m, detail = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (detail ? ' (' + detail + ')' : '')); } };
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; } };
const dec = (b) => new TextDecoder().decode(b);
const enc = (s) => new TextEncoder().encode(s);
async function open(bytes) {
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(bytes);
  return new IfcEditor(WebIFC, eng);
}
const building = (name) => enc(N.newBuilding({ name, levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'x.ifc', now: new Date('2026-12-17T12:00:00Z') }));
const ring = (pts) => pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));

console.log('== the length unit');
const ed = await open(building('Units'));
const L = OPS.snapshotModel(ed).levels;
ed.modelChange(OPS.drawWalls({ storey: L[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }], height: 3000 }));
const mm = ed.save();
ok(U.unitOfBytes(mm) === 'mm', 'a new building states millimeters', U.unitOfBytes(mm));
ok(U.inUnit(mm, '').bytes === mm && U.inUnit(mm, '').changed === false, 'As the file: the very same bytes');
ok(U.inUnit(mm, 'mm').bytes === mm && U.inUnit(mm, 'mm').changed === false, 'the file\'s own unit: the same bytes');
/** The length the wall's body and axis state, in file units. */
const wallLen = (b) => { const d = new Doc(b); const xs = d.ofType('IFCCARTESIANPOINT').flatMap((i) => d.params(i)[0]).map(Number); const prof = d.ofType('IFCCARTESIANPOINTLIST2D').flatMap((i) => d.params(i)[0].flat()).map(Number); return Math.max(...xs, ...prof); };
ok(Math.abs(wallLen(mm) - 6000) < 1e-6, 'the wall reads 6000 in millimeters', wallLen(mm));
const EXPECT = { cm: 600, m: 6, in: 6 / 0.0254, ft: 6 / 0.3048 };
for (const [u, len] of Object.entries(EXPECT)) {
  const r = U.inUnit(mm, u, 'house.ifc');
  ok(!r.error && r.changed && r.from === 'mm' && r.to === u && U.unitOfBytes(r.bytes) === u, u + ': the file states it', JSON.stringify({ error: r.error, from: r.from }));
  ok(Math.abs(wallLen(r.bytes) - len) < 1e-6, u + ': the wall reads ' + len.toFixed(3), wallLen(r.bytes));
  const back = U.inUnit(r.bytes, 'mm');
  ok(!back.error && U.unitOfBytes(back.bytes) === 'mm' && Math.abs(wallLen(back.bytes) - 6000) < 1e-6, u + ' and back to millimeters', wallLen(back.bytes));
  const e2 = await open(r.bytes);
  const w = OPS.snapshotModel(e2).walls[0];
  ok(w && Math.abs(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) - 6000) < 1e-3, u + ': opened again, the wall measures 6 m', w && Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]));
  ok(Math.abs(lengthUnitOf(e2.api, e2.mid).mm - { cm: 10, m: 1000, in: 25.4, ft: 304.8 }[u]) < 1e-9, u + ': read as that unit');
  if (KEEP && u === 'ft') fs.writeFileSync(path.join(KEEP, 'wall-ft.ifc'), r.bytes);
}
ok(/IFCCONVERSIONBASEDUNIT\([^)]*\.LENGTHUNIT\.,'FOOT'/.test(dec(U.inUnit(mm, 'ft').bytes)), 'feet is a conversion-based FOOT unit');
ok(dec(ed.save()) === dec(mm), 'the open model is unchanged');
const noUnit = enc(dec(mm).replace(/IFCSIUNIT\(\*,\.LENGTHUNIT\./, 'IFCSIUNIT(*,.PLANEANGLEUNIT.'));
ok(U.inUnit(noUnit, 'ft').error === 'fixup.unit.nounit' && !U.inUnit(noUnit, 'ft').bytes, 'a file with no length unit: an error code', JSON.stringify(U.inUnit(noUnit, 'ft').error));
ok(U.inUnit(enc('not a model'), 'ft').error, 'unreadable bytes: an error code, no throw');
ok(U.inUnit(mm, 'yd').error === 'fixup.unit.badunit', 'yards are refused');

console.log('== rooms and areas not enclosed');
const e = await open(building('Rooms'));
const [A, B, C] = OPS.snapshotModel(e).levels;
const check = () => roomWarnings(e.api, e.mid, e.W);
e.modelChange(OPS.drawWalls({ storey: A.guid, segs: ring([[0, 0], [6000, 0], [6000, 4000], [0, 4000]]), height: 3000 }));
ok(check().length === 0, 'a drawn room is never listed', JSON.stringify(check()));
// spaces from another program: plain IfcSpaces with a 1 m x 1 m body, written into the file's text
let nextId = 900000;
/** → the file with a space of another program at (x, y) mm on the named level (body: false = a placement only). */
function foreign(bytes, level, x, y, name, body = true) {
  const t = dec(bytes), st = new RegExp("#(\\d+)=IFCBUILDINGSTOREY\\('[^']{22}',[^,]+,'" + level + "'[^;]*?,(#\\d+),").exec(t);
  const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(t)[1];
  const n = () => '#' + nextId++;
  const id = n(), at = n(), ax = n(), p = n(), pl = n(), prof = n(), dir = n(), solid = n(), rep = n(), def = n(), rel = n();
  const rows = [`${p}=IFCCARTESIANPOINT((${x}.,${y}.,0.));`, `${ax}=IFCAXIS2PLACEMENT3D(${p},$,$);`, `${at}=IFCLOCALPLACEMENT(${st[2]},${ax});`,
    `${pl}=IFCAXIS2PLACEMENT2D(#${nextId},$);`, `#${nextId++}=IFCCARTESIANPOINT((0.,0.));`, `${prof}=IFCRECTANGLEPROFILEDEF(.AREA.,$,${pl},1000.,1000.);`,
    `${dir}=IFCDIRECTION((0.,0.,1.));`, `${solid}=IFCEXTRUDEDAREASOLID(${prof},$,${dir},2500.);`, `${rep}=IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(${solid}));`, `${def}=IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}));`,
    `${id}=IFCSPACE('${('3MW1008space' + name.replace(/\W/g, '') + '0000000000000000000000').slice(0, 22)}',$,'${name}',$,$,${at},${body ? def : '$'},'${name}',.ELEMENT.,$,$);`,
    `${rel}=IFCRELAGGREGATES('${('3MW1008rel' + nextId + '0000000000000000000000').slice(0, 22)}',$,$,$,#${st[1]},(${id}));`];
  const i = t.lastIndexOf('ENDSEC;');
  return enc(t.slice(0, i) + rows.join('\n') + '\n' + t.slice(i));
}
const listOf = async (bytes) => { const x = await open(bytes); return roomWarnings(x.api, x.mid, x.W); };
let file = e.save();
file = foreign(file, 'Level 1', 3000, 2000, 'Inside');
file = foreign(file, 'Level 1', 9000, 2000, 'Out');
file = foreign(file, 'Level 3', 3000, 2000, 'No walls here');
let list = await listOf(file);
ok(list.length === 1 && list[0].kind === 'room-outside' && list[0].name === 'Out' && list[0].storey === 'Level 1', 'a space outside the walls is listed; one inside and one on a level with no walls are not', JSON.stringify(list));
list = await listOf(foreign(file, 'Level 1', -5000, 2000, 'Bare', false));
ok(list.some((x) => x.name === 'Bare' && x.kind === 'room-outside'), 'a space with a placement and no body is judged at its placement', JSON.stringify(list));
// a level whose three walls do not close: the space among them is not enclosed
e.modelChange(OPS.drawWalls({ storey: B.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }], height: 3000 }));
file = e.save();
list = await listOf(foreign(file, 'Level 2', 3000, 2000, 'Open'));
ok(list.length === 1 && list[0].kind === 'room-open' && list[0].name === 'Open', 'a space among walls that do not close', JSON.stringify(list));
list = await listOf(foreign(file, 'Level 2', 30000, 2000, 'Far'));
ok(list.length === 1 && list[0].kind === 'room-outside', 'far from those walls: outside', JSON.stringify(list));
// an area with a gap in its boundary
const lines = (pts) => pts.slice(1).map((p, i) => ({ a: pts[i], b: p }));
e.modelChange(SP.drawBounds({ storey: A.guid, kind: 'area', scheme: 'gross', lines: lines([[0, 10000], [4000, 10000], [4000, 13000], [0, 13000]]) }));
e.modelChange(SP.placeArea({ storey: A.guid, scheme: 'gross', seed: [2000, 11500] }));
let areas = check();
ok(areas.some((x) => x.kind === 'area-open' && x.storey === 'Level 1'), 'an area with a gap is listed with its level', JSON.stringify(areas));
e.modelChange(SP.drawBounds({ storey: A.guid, kind: 'area', scheme: 'gross', lines: [{ a: [0, 13000], b: [0, 10000] }] }));
ok(!check().some((x) => x.kind === 'area-open'), 'gap closed: not listed');
// in feet the same answers
const mixed = foreign(foreign(e.save(), 'Level 1', 9000, 2000, 'Out'), 'Level 1', 3000, 2000, 'Inside');
const names = async (bytes) => (await listOf(bytes)).map((x) => x.kind + ':' + x.name).sort().join();
ok((await names(U.inUnit(mixed, 'ft').bytes)) === 'room-outside:Out' && (await names(mixed)) === 'room-outside:Out', 'the file saved in feet warns about the same things', await names(U.inUnit(mixed, 'ft').bytes));
if (KEEP) { fs.writeFileSync(path.join(KEEP, 'outside.ifc'), mixed); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
