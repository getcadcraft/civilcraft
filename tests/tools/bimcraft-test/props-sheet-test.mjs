/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --props-sheet` (MW.218): element properties out to a spreadsheet and back (props-sheet.js).
 * Known answers: a drawn house (8000 × 5000, two inner walls → three rooms) with four doors.
 */
import path from 'node:path';

export async function propsSheetMode({ APP, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const P = await import(path.join(APP, 'props-sheet.js'));
  const T = await import(path.join(APP, 'tags.js'));
  const { writeXlsx } = await import(path.join(APP, 'tables/xlsx.js'));
  let bad = 0, good = 0;
  const ok = (cond, label, d) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && d !== undefined ? ' ' + JSON.stringify(d) : '')); };

  const text = N.newBuilding({ name: 'Sheet', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const [A, B] = snap.levels.map((l) => l.guid);
  const C = [[0, 0], [12000, 0], [12000, 5000], [0, 5000]];
  ed.modelChange(OPS.drawWalls({ storey: A, segs: C.map((p, i) => ({ a: p, b: C[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: B, extSide: 'right' }));
  ed.modelChange(OPS.drawWalls({ storey: A, segs: [{ a: [4000, 0], b: [4000, 5000] }, { a: [8000, 0], b: [8000, 5000] }], typeKey: 'int-2x4', topLevel: B }));
  snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((w) => w.a[1] === 0 && w.b[1] === 0 && w.typeKey === 'ext-2x6');
  for (const offset of [900, 3000, 5500, 9500]) ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const doors = snap.openings.filter((o) => o.kind === 'door').map((o) => o.guid);
  ok(doors.length === 4, 'drawn: four doors', doors.length);
  const kinds = P.kindsOf(ed);
  ok(kinds.find((k) => k.cls === 'IfcDoor')?.guids.length === 4 && kinds.find((k) => k.cls === 'IfcSpace')?.guids.length === 3 && !kinds.some((k) => k.cls === 'IfcOpeningElement'), 'kinds: 4 doors, 3 rooms, no openings', kinds.map((k) => [k.cls, k.guids.length]));

  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const idOf = (g) => W().productByGuid(g);
  const tableOf = (guids = doors) => P.propsTable(ed, guids);
  const cell = (t, r, name) => t.rows[r][t.head.indexOf(name)];

  console.log('== Table out');
  let t = tableOf();
  ok(t.rows.length === 4 && t.head.slice(0, 6).join() === 'GlobalId,Kind,Name,Mark,Type,Storey', 'four rows, the six fixed columns first', t.head);
  ok(t.head.includes('Pset_DoorCommon.FireRating') && t.head.includes('Pset_DoorCommon.IsExternal'), 'FireRating offered though no door has it; IsExternal there');
  ok(t.kinds[t.head.indexOf('Pset_DoorCommon.IsExternal')] === 'yes-no' && t.kinds[2] === 'text' && t.kinds[0] === 'read only', 'second header row says the kind');
  ok(cell(t, 0, 'Storey') === 'Level 1' && cell(t, 0, 'Kind') === 'IfcDoor' && /^D\d/.test(cell(t, 0, 'Mark')), 'storey, kind and mark filled', t.rows[0].slice(0, 6));
  const q = t.head.find((h) => h.startsWith('Qto_'));
  ok(q && t.kinds[t.head.indexOf(q)] === 'read only', 'quantities written, marked read only', q);
  ok(t.head.filter((h) => h.startsWith('CadCraft_')).every((h) => t.kinds[t.head.indexOf(h)] === 'read only'), 'the building tools\' own sets are read only');
  const few = P.propsTable(ed, doors, { maxColumns: 2 });
  ok(few.head.length === 8 && few.left.length === t.head.length - 8, 'past the column limit: left out and named', few.left.length);

  console.log('== Round trip, nothing edited');
  const csv = P.tableToCsv(t);
  ok(csv.charCodeAt(0) === 0xfeff, 'CSV has a BOM');
  const xlsx = await P.tableToXlsx(t);
  for (const [label, input] of [['CSV', new TextEncoder().encode(csv)], ['workbook', xlsx]]) {
    const plan = P.planChanges(ed, await P.readPropsTable(input));
    ok(plan.changes.length === 0 && plan.skipped.length === 0 && plan.same > 0, label + ': read back, no change, nothing skipped', { c: plan.changes, s: plan.skipped });
  }

  /** The table as a person would edit it → bytes. */
  const edit = async (base, fn, as) => {
    const copy = { head: [...base.head], kinds: [...base.kinds], rows: base.rows.map((r) => [...r]) };
    const set = (r, name, v) => { let i = copy.head.indexOf(name); if (i < 0) { i = copy.head.push(name) - 1; copy.kinds.push('text'); for (const row of copy.rows) row.push(''); } copy.rows[r][i] = v; };
    fn(copy, set);
    return as === 'xlsx' ? P.tableToXlsx(copy) : new TextEncoder().encode(P.tableToCsv(copy));
  };

  for (const as of ['xlsx', 'csv']) {
    console.log('== Edit and bring back (' + as + ')');
    t = tableOf();
    const mark0 = cell(t, 2, 'Mark');
    const bytes = await edit(t, (c, set) => { set(0, 'Pset_DoorCommon.FireRating', 'EI30'); set(1, 'Pset_DoorCommon.FireRating', 'EI30'); set(2, 'Mark', 'D-77'); set(0, 'Colour', 'red'); c.rows.pop(); }, as);
    const plan = P.planChanges(ed, await P.readPropsTable(bytes));
    ok(plan.changes.length === 3 && plan.elements === 3, '3 values on 3 elements will change', plan.changes);
    ok(plan.skipped.length === 1 && plan.skipped[0].reason === 'column' && plan.skipped[0].column === 'Colour', 'the made-up column is skipped once, with its reason', plan.skipped);
    ok(plan.changes.some((c) => c.attr === 'Tag' && c.old === mark0 && c.value === 'D-77') && plan.changes.filter((c) => c.note === 'added').length === 2, 'old → new; FireRating is added');
    const n = ed.changes.length;
    const done = P.applyChanges(ed, plan);
    ok(done.values === 3 && done.elements === 3 && ed.changes.length === n + 1, 'applied as ONE undo step', { done, n: ed.changes.length - n });
    t = tableOf();
    ok(cell(t, 0, 'Pset_DoorCommon.FireRating') === 'EI30' && cell(t, 1, 'Pset_DoorCommon.FireRating') === 'EI30' && cell(t, 2, 'Pset_DoorCommon.FireRating') === '' && cell(t, 2, 'Mark') === 'D-77', 'the model has them');
    ok(OPS.snapshotModel(ed).openings.find((o) => o.guid === doors[2]).mark === 'D-77', 'the plan reads the new mark');
    ed.undo();
    t = tableOf();
    ok(cell(t, 0, 'Pset_DoorCommon.FireRating') === '' && cell(t, 1, 'Pset_DoorCommon.FireRating') === '' && cell(t, 2, 'Mark') === mark0, 'one Undo takes all three back');
    ed.redo();
    ok(cell(tableOf(), 0, 'Pset_DoorCommon.FireRating') === 'EI30', 'Redo brings them again');
    ed.undo();
  }

  console.log('== Every skip reason');
  t = tableOf();
  const ghost = '0000000000000000000000';
  const skips = P.planChanges(ed, await P.readPropsTable(await edit(t, (c, set) => {
    set(0, 'Kind', 'IfcWall'); set(0, q, '999'); set(0, 'Pset_DoorCommon.IsExternal', 'perhaps'); set(0, 'Name', '');
    set(0, 'Pset_WallCommon.FireRating', 'EI60'); set(0, 'Note', 'x');
    set(1, 'Pset_DoorCommon.Reference', 'x'.repeat(300));
    c.rows.push([ghost, 'IfcDoor', 'Ghost door', ...c.head.slice(3).map(() => '')]);
    c.rows.push([...c.rows[2]]);
  })));
  const why = (r) => skips.skipped.filter((s) => s.reason === r);
  ok(why('readonly').length === 1 && why('quantity').length === 1 && why('yesno').length === 1 && why('empty').length === 1, 'read-only column, quantity, yes-no, empty cell', skips.skipped.map((s) => s.reason));
  ok(why('set').length === 1 && why('column').length === 1 && why('toolong').length === 1, 'a set of another kind of element, no Set.Property, too long', skips.skipped.map((s) => s.reason));
  ok(why('nomodel').length === 1 && why('nomodel')[0].guid === ghost && why('nomodel')[0].name === 'Ghost door' && why('duprow').length === 1, 'a GlobalId not in the model is named; a row twice');
  ok(skips.changes.length === 0, 'and nothing would change', skips.changes);

  console.log('== Numbers, yes-no and the type\'s value');
  // give the door type a set of its own, as another program would
  const typeId = (() => { const v = ed.api.GetLineIDsWithType(ed.mid, ed.W.IFCRELDEFINESBYTYPE); for (let i = 0; i < v.size(); i++) { const r = ed.api.GetLine(ed.mid, v.get(i), false); if (r.RelatedObjects.some((h) => h.value === idOf(doors[0]))) return r.RelatingType.value; } return null; })();
  ed.modelChange(() => { const w = W(); return w.run(() => { const ps = w.pset('Maker', [['Supplier', 'IFCLABEL', 'Acme'], ['LeadWeeks', 'IFCINTEGER', 4], ['U', 'IFCREAL', 0.1 + 0.2]]); const ty = w.touch(typeId); ty.HasPropertySets = [...(ty.HasPropertySets || []), w.H(ps)]; w.write(ty); return { id: typeId }; }); });
  t = tableOf();
  ok(cell(t, 0, 'Maker.Supplier') === 'Acme' && cell(t, 0, 'Maker.U') === 0.30000000000000004 && t.kinds[t.head.indexOf('Maker.LeadWeeks')] === 'number', 'type values read, numbers unrounded');
  const bytes = await edit(t, (c, set) => { set(0, 'Maker.Supplier', '007'); set(0, 'Maker.U', '0.3'); set(1, 'Maker.LeadWeeks', '2.5'); set(2, 'Maker.LeadWeeks', 'soon'); set(3, 'Maker.LeadWeeks', '6'); set(0, 'Pset_DoorCommon.IsExternal', 'no'); set(0, 'Hardware.Set', '=H1'); }, 'csv');
  const plan = P.planChanges(ed, await P.readPropsTable(bytes));
  ok(plan.skipped.map((s) => s.reason).sort().join() === 'number,whole', 'text in a number, a fraction in a whole number', plan.skipped);
  ok(plan.changes.length === 4 && !plan.changes.some((c) => c.column === 'Maker.U'), 'four changes; 0.3 against 0.30000000000000004 is the same (15 digits)', plan.changes);
  ok(plan.changes.find((c) => c.column === 'Maker.Supplier').note === 'type' && plan.changes.find((c) => c.column === 'Hardware.Set').value === '=H1', '"was the type\'s value"; a leading = comes back as text');
  P.applyChanges(ed, plan);
  t = tableOf();
  ok(cell(t, 0, 'Maker.Supplier') === '007' && cell(t, 1, 'Maker.Supplier') === 'Acme' && cell(t, 3, 'Maker.LeadWeeks') === 6 && cell(t, 0, 'Pset_DoorCommon.IsExternal') === false && cell(t, 0, 'Hardware.Set') === '=H1', 'written to the element alone; the type and the other doors keep theirs', t.rows.map((r) => r.slice(6)));
  ed.undo();
  ok(cell(tableOf(), 0, 'Maker.Supplier') === 'Acme' && !tableOf().head.includes('Hardware.Set'), 'undo');

  console.log('== A set several elements share');
  ed.modelChange(() => { const w = W(); return w.run(() => { const ps = w.pset('Shared', [['Code', 'IFCLABEL', 'A']]); w.make('IFCRELDEFINESBYPROPERTIES', w.guid(), w.ownerHistory(), null, null, doors.map((g) => w.H(idOf(g))), w.H(ps)); return { id: ps }; }); });
  t = tableOf();
  P.applyChanges(ed, P.planChanges(ed, await P.readPropsTable(await edit(t, (c, set) => { set(0, 'Shared.Code', 'B'); set(1, 'Shared.Code', 'C'); }))));
  ok(tableOf().rows.map((r) => r[tableOf().head.indexOf('Shared.Code')]).join() === 'B,C,A,A', 'only the named elements change', tableOf().rows.map((r) => r.at(-1)));
  ed.undo();
  ok(tableOf().rows.map((r) => r[tableOf().head.indexOf('Shared.Code')]).join() === 'A,A,A,A', 'undo');

  console.log('== Tags keep their rules; rooms; semicolon file; no GlobalId');
  ed.modelChange(T.saveDefsOp([{ name: 'Finish', kind: 'text', values: ['Oak', 'Paint'], classes: ['IfcDoor'] }]));
  const tags = P.planChanges(ed, await P.readPropsTable('GlobalId,CadCraft_Tags.Finish\r\n' + doors[0] + ',oak\r\n' + doors[1] + ',Gold\r\n'));
  ok(tags.changes.length === 1 && tags.changes[0].value === 'Oak' && tags.skipped[0]?.reason === 'tag', 'a tag takes its list\'s spelling and refuses the rest', tags);
  const rooms = kinds.find((k) => k.cls === 'IfcSpace').guids;
  const rt = P.propsTable(ed, rooms);
  ok(rt.rows.length === 3, 'rooms give three rows');
  const rp = P.planChanges(ed, await P.readPropsTable('Mark;GlobalId;Maker.U\n9;' + rooms[0] + ';1,5\n'));
  ok(rp.skipped.some((s) => s.reason === 'nomark'), 'a room has no Mark', rp);
  const semi = P.planChanges(ed, await P.readPropsTable('GlobalId;Maker.U\n' + doors[0] + ';1,5\n'));
  ok(semi.changes[0]?.value === 1.5, 'a semicolon file with a decimal comma', semi);
  let code = '';
  try { await P.readPropsTable('Name,Mark\nx,y\n'); } catch (e) { code = e.code; }
  ok(code === 'noguid', 'a file with no GlobalId column is refused');
  const other = await writeXlsx([{ name: 'Notes', rows: [['hello']] }, { name: 'P', rows: [['Name', 'GlobalId'], ['Front', doors[0]]] }]);
  ok(P.planChanges(ed, await P.readPropsTable(other)).changes[0]?.value === 'Front', 'the GlobalId column is found in any sheet and any place');

  console.log('== Saved and opened again');
  P.applyChanges(ed, P.planChanges(ed, await P.readPropsTable('GlobalId,Pset_DoorCommon.FireRating\n' + doors[0] + ',EI60\n')));
  const saved = ed.save();
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(saved);
  const again = P.propsTable(new IfcEditor(WebIFC, e2), [doors[0]]);
  ok(cell(again, 0, 'Pset_DoorCommon.FireRating') === 'EI60', 'the value is in the saved IFC');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
