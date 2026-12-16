/* SPDX-License-Identifier: Apache-2.0 */
/**
 * type-values-test.mjs: values a library type works out for each element (MW.809), DOM-free:
 *   node tools/bimcraft-test/type-values-test.mjs
 * A door type keeps "clear area = width * height"; two doors of different size give their own results in a schedule column and in a
 * tag line; bad formulas, unit mismatches and self-references are refused; save, reopen, type pack and IFC pack keep it; one undo a change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const NM = path.join(ROOT, 'tools/bimcraft-test/node_modules/web-ifc');
const WebIFC = await import(path.join(NM, 'web-ifc-api-node.js'));
let bad = 0, n = 0;
const ok = (cond, label, detail = '') => { n++; if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 600) + ')' : '')); };
const { setDictionaries, t } = await import(path.join(APP, 'i18n.js'));
if (setDictionaries) setDictionaries({ en: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { IfcModel } = await import(path.join(APP, 'ifc-model.js'));
const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
const N = await import(path.join(APP, 'new-model.js'));
const OPS = await import(path.join(APP, 'model-ops.js'));
const TV = await import(path.join(APP, 'type-values.js'));
const TS = await import(path.join(APP, 'tag-style.js'));
const TSS = await import(path.join(APP, 'tag-style-store.js'));
const SL = await import(path.join(APP, 'schedule-layouts.js'));
const SD = await import(path.join(APP, 'schedule-data.js'));
const TP = await import(path.join(APP, 'type-pack.js'));
const TPI = await import(path.join(APP, 'type-pack-ifc.js'));

const boot = async (bytes) => { const eng = await IfcModel.create(WebIFC, null); await eng.load(bytes); return new IfcEditor(WebIFC, eng); };
const blank = () => boot(new TextEncoder().encode(N.newBuilding({ name: 'P', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 't.ifc', now: new Date('2026-12-14T12:00:00Z') })));
const W = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);

console.log('== the rules');
const one = TV.withValue('door', [], { name: 'clear area', expr: 'width * height', unit: 'mm' });
ok(one.values?.length === 1, 'a good value is kept', one);
const r = TV.workOut('door', one.values, { width: 900, height: 2100, sill: 0 });
ok(r[0].kind === 'area' && r[0].n === 1890000, 'width * height is an area of 1 890 000 mm²', r);
const code = (v, list = one.values, kind = 'door') => TV.withValue(kind, list, v).error?.code;
ok(code({ name: 'x', expr: 'width *' }) === 'syntax', 'a bad formula is refused');
ok(code({ name: 'x', expr: 'wdith * 2' }) === 'unknown', 'an unknown name is refused');
ok(code({ name: 'x', expr: 'width + width * height' }) === 'units', 'a length added to an area is refused');
ok(code({ name: 'x', expr: 'x * 2' }) === 'loop', 'a self-reference is refused', TV.withValue('door', [], { name: 'x', expr: 'x * 2' }));
ok(code({ name: 'clear area', expr: '[clear area] * 2' }) === 'loop', 'changing a value into a self-reference is refused');
ok(code({ name: 'width', expr: 'height' }) === 'reserved' && code({ name: '', expr: '1' }) === 'noname' && code({ name: 'a.b', expr: '1' }) === 'badname', 'reserved, empty and dotted names are refused');
const two = TV.withValue('door', one.values, { name: 'half', expr: '[clear area] / 2' });
ok(two.values?.length === 2, 'a value can use the one above it', two);
ok(TV.withoutValue('door', two.values, 'clear area').error?.code === 'used', 'a value another one uses is not removed');
ok(code({ name: 'clear area', expr: 'half * 2' }, two.values) !== undefined, 'a circle through two values is refused');
ok(TV.cleanTypeValues('{"types":[{"kind":"__proto__","key":"a","values":[]},{"kind":"door","key":"d","values":[{"name":"width","expr":"1"}]}]}').size === 0 && TV.cleanTypeValues('nonsense').size === 0, 'junk from a file is dropped');

console.log('== in a model');
const ed = await blank();
const L1 = OPS.snapshotModel(ed).levels[0];
ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [8000, 0] }], typeKey: 'int-2x4', height: 2700 }));
const wall = OPS.snapshotModel(ed).walls[0];
ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'door-single', offset: 500, width: 900, height: 2100, sill: 0, hand: 'a', face: 'left' }));
ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'door-single', offset: 2500, width: 1000, height: 2400, sill: 0, hand: 'a', face: 'left' }));
const doors = OPS.snapshotModel(ed).openings;
const key = doors[0].family || doors[0].typeKey;
const before = ed.changes.length;
ed.modelChange(TV.saveTypeValues('door', key, one.values));
ok(ed.changes.length === before + 1, 'saving is one change');
ed.modelChange(TV.saveTypeValues('wall', wall.typeKey, TV.withValue('wall', [], { name: 'face area', expr: 'length * height', unit: 'mm' }).values));
const read = SL.propReader(W(ed));
ok(read(doors[0].id, 'Clear Area')?.calc.n === 1890000 && read(doors[1].id, 'clear area')?.calc.n === 2400000, 'each door reads its own result by the name', [read(doors[0].id, 'clear area'), read(doors[1].id, 'clear area')]);
ok(read(OPS.snapshotModel(ed).walls[0].id, 'face area')?.calc.n === 8000 * 2700, 'a wall reads its own');
ok(read(doors[0].id, 'no such') === null, 'an unknown name reads nothing');

console.log('== schedule column');
const { all, w, snap } = SD.modelSchedules(ed, { units: 'mm', t });
SD.withTables(all, snap);
const filled = SD.fillSetup(all, { id: 's', name: 'Doors', source: 'doors', layout: {}, props: [{ name: 'clear area' }], formulas: [{ id: 'twice', label: 'twice', expr: '[clear area] * 2' }] }, { w, units: 'mm', t });
const col = filled.table.head.indexOf('clear area'), tw = filled.table.head.indexOf('twice');
ok(filled.table.cols[col].kind === 'area' && filled.table.rows.map((x) => x[col]).join(' | ').includes('1.89') && filled.table.rows.map((x) => x[col]).join(' ').includes('2.4'), 'the column shows 1.89 m² and 2.4 m²', filled.table.rows);
ok(filled.table.vals.map((v) => v[tw]).sort().join() === [3780000, 4800000].join(), 'a formula column can use it as an area', [filled.table.rows, filled.formulaErrors]);

console.log('== tag line');
ed.modelChange(TSS.saveTagStyle({ door: { shape: 'box', second: 'f:[clear area]' }, window: { shape: 'hex', second: '' } }));
const style = TSS.readTagStyleW(W(ed));
ok(style.door.second === 'f:[clear area]', 'the tag style is kept', style);
const props = TSS.propsFor(W(ed), style);
const line = (d) => TS.secondText({ width: d.width, height: d.height, sill: d.sill, mark: d.mark, props: props.get(d.guid) }, style.door, 'mm');
ok(line(doors[0]).startsWith('1.89') && line(doors[1]).startsWith('2.4'), 'each door tag shows its own area', [line(doors[0]), line(doors[1])]);
ok(TS.validSecond('f:[clear area] + width * height') && !TS.validSecond('f:[clear area] + width'), 'a type value keeps its unit in a tag formula');

console.log('== reopen, packs, undo');
const ed2 = await boot(ed.save());
ok(TV.readTypeValues(W(ed2)).get('door:' + key)?.[0]?.expr === 'width * height', 'save and reopen keep it');
const pack = TP.makeTypePack(W(ed), { keys: [], values: ['door:' + key], now: new Date('2026-12-14') });
ok(pack.typeValues?.length === 1 && TP.readTypePack(JSON.stringify(pack)).ok, 'a pack of the door values reads back', TP.readTypePack(JSON.stringify(pack)));
const bent = structuredClone(pack); bent.typeValues[0].values[0].expr = 'clear + ';
ok(!TP.readTypePack(bent).ok, 'a pack with a formula that cannot be used is refused');
const e3 = await blank();
const c0 = e3.changes.length;
e3.modelChange(TP.importTypePack(pack));
ok(TV.readTypeValues(W(e3)).get('door:' + key)?.[0]?.name === 'clear area' && e3.changes.length === c0 + 1, 'import adds it in one change');
e3.undo();
ok(!TV.readTypeValues(W(e3)).size, 'one Undo takes it away');
const ws = TP.makeTypePack(W(ed), { keys: [wall.typeKey], now: new Date('2026-12-14') });
ok(ws.typeValues?.[0]?.kind === 'wall' && ws.typeValues[0].key === ws.types[0].recipe.key, 'a wall type takes its values along, under the key the pack gives it', ws.typeValues);
const e4 = await blank(); e4.modelChange(TP.importTypePack(ws));
ok(TV.readTypeValues(W(e4)).get('wall:' + ws.types[0].recipe.key)?.[0]?.name === 'face area', 'and import keeps them');
const sc = await TPI.typePackScratch(WebIFC, IfcModel);
const viaIfc = await sc.fromIfc(await sc.toIfc(TP.makeTypePack(W(ed), { keys: [wall.typeKey], values: 'all' }), { name: 'x' }));
ok(viaIfc.pack.typeValues?.length === 2, 'the IFC form of a pack keeps both', viaIfc.pack.typeValues);
sc.close();
ed.undo(); ed.undo(); ed.undo();
ok(!TV.readTypeValues(W(ed)).size, 'undo removes the two saves one by one');

console.log(bad ? `FAILED ${bad} of ${n}` : `all ${n} passed`);
process.exit(bad ? 1 : 0);
