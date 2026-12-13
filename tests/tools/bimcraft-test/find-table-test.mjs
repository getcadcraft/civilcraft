/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --find-table` (MW.610): what Find found, as a table you can type in (find-table.js).
 * Known answers: a drawn house with four doors on level 1.
 */
import path from 'node:path';

export async function findTableMode({ APP, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const P = await import(path.join(APP, 'props-sheet.js'));
  const F = await import(path.join(APP, 'find-table.js'));
  let bad = 0, good = 0;
  const ok = (cond, label, d) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && d !== undefined ? ' ' + JSON.stringify(d) : '')); };

  const text = N.newBuilding({ name: 'FT', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-11T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const [A, B] = snap.levels.map((l) => l.guid);
  const C = [[0, 0], [12000, 0], [12000, 5000], [0, 5000]];
  ed.modelChange(OPS.drawWalls({ storey: A, segs: C.map((p, i) => ({ a: p, b: C[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: B, extSide: 'right' }));
  snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((w) => w.a[1] === 0 && w.b[1] === 0 && w.typeKey === 'ext-2x6');
  for (const offset of [900, 3000, 5500, 9500]) ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const doors = snap.openings.filter((o) => o.kind === 'door').map((o) => o.guid);

  console.log('== Columns from the index');
  let t = F.buildTable(ed, doors);
  ok(t.count === 4 && t.rows.length === 4, 'one row per element', t.count);
  ok(F.pickColumns(t, null).join() === 'Name,Type,Storey,Mark', 'default columns', F.pickColumns(t, null));
  ok(t.cols.some((c) => c.id === 'Pset_DoorCommon.FireRating') && t.cols.some((c) => c.id === 'Kind'), 'property columns and Class offered');
  ok(F.pickColumns(t, ['Mark', 'Nope', 'Mark', 'Name']).join() === 'Mark,Name', 'chosen columns: unknown and doubled dropped, order kept');
  console.log('== Which cells can be written');
  ok(F.cellState(t, 'Kind').ok === false && F.cellState(t, 'Kind').why === 'readonly' && !F.cellState(t, 'Storey').ok && !F.cellState(t, 'Type').ok, 'class, level, type: gray');
  ok(F.cellState(t, 'Mark').ok && F.cellState(t, 'Name').ok && F.cellState(t, 'Pset_DoorCommon.FireRating').ok, 'name, mark, fire rating: writable');
  const q = t.cols.find((c) => c.id.startsWith('Qto_'));
  ok(q && !F.cellState(t, q.id).ok, 'a computed quantity is gray', q?.id);

  console.log('== Edits through the writer');
  const FR = 'Pset_DoorCommon.FireRating';
  const g = t.rows.map((r) => r.guid), n0 = ed.changes.length;
  let r = F.applyEdits(ed, t, [{ guid: g[0], colId: FR, value: 'EI30' }], { label: 'one', verb: 'changed' });
  ok(r.changed === 1 && ed.changes.length === n0 + 1, 'one typed cell: one operation', { r: r.changed, n: ed.changes.length - n0 });
  t = F.buildTable(ed, doors);
  ok(t.rows[0].v[FR] === 'EI30', 'the model has it');
  r = F.applyEdits(ed, t, F.pasteEdits(t.rows, [FR], [1, 0], 'EI60\nEI60\nEI90'), { label: 'paste' });
  ok(r.changed === 3 && ed.changes.length === n0 + 2, 'a pasted block of three: one operation', { r: r.changed, n: ed.changes.length - n0 });
  ed.undo();
  t = F.buildTable(ed, doors);
  ok(t.rows[0].v[FR] === 'EI30' && t.rows[1].v[FR] === '' && t.rows[3].v[FR] === '', 'Undo takes the paste back, the first edit stays');
  r = F.applyEdits(ed, t, F.fillDown(t.rows, FR, 0, 3), { label: 'fill' });
  ok(r.changed === 3 && ed.changes.length === n0 + 2, 'fill down: three changed, one operation', { r: r.changed });
  ed.undo(); ed.undo();
  t = F.buildTable(ed, doors);
  ok(t.rows.every((x) => x.v[FR] === ''), 'two Undos: all back as before');
  const guid0 = t.rows[0].guid, id0 = ed.api.GetLine(ed.mid, 0, false) && null;
  r = F.applyEdits(ed, t, [{ guid: g[0], colId: 'Mark', value: 'ZZ9' }], { label: 'mark' });
  const t2 = F.buildTable(ed, doors);
  ok(t2.rows.find((x) => x.guid === guid0).v.Mark === 'ZZ9', 'Mark written, same GlobalId (ids kept)');
  ed.undo();
  r = F.applyEdits(ed, F.buildTable(ed, doors), [{ guid: g[0], colId: 'Kind', value: 'IfcWall' }, { guid: g[0], colId: 'Storey', value: 'x' }], {});
  ok(r.changed === 0 && r.skipped.length === 2 && r.skipped[0].reason === 'readonly', 'a Class cell is refused with the reason', r.skipped);

  console.log('== Sort, filter');
  t = F.buildTable(ed, doors);
  const marks = F.sortRows(t.rows, 'Mark', -1).map((x) => x.v.Mark);
  ok(marks.join() === [...marks].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).join(), 'sort descending by Mark', marks);
  ok(F.filterRows(t.rows, { Mark: 'D1' }).every((x) => /d1/i.test(x.v.Mark)) && F.filterRows(t.rows, { Mark: 'zzz' }).length === 0, 'filter contains');
  ok(F.matches('12', '>10') && !F.matches('12', '<10') && F.matches('12', '=12.0') && F.matches('12', '>=12') && F.matches('A1', '!B1') && !F.matches('abc', '>1'), 'filter =, <, >, !');

  console.log('== Out and in');
  const ex = F.exportTable(t, t.rows, ['Name', 'Mark', FR]);
  ok(ex.head.join() === 'GlobalId,Name,Mark,' + FR && ex.rows.length === 4, 'export: same columns and rows');
  const back = await P.readPropsTable(new TextEncoder().encode(P.tableToCsv(ex)));
  const plan = P.planChanges(ed, back);
  ok(plan.changes.length === 0 && plan.skipped.length === 0, 'its file reads back with no change', { c: plan.changes.length, s: plan.skipped });
  ex.rows[2][3] = 'EI120';
  const plan2 = P.planChanges(ed, await P.readPropsTable(await P.tableToXlsx(ex)));
  ok(plan2.changes.length === 1 && plan2.changes[0].value === 'EI120', 'an edited workbook is one change', plan2.changes.length);

  console.log('== Material column, pinned rows, elements of another model');
  const PIN = await import(path.join(APP, 'pin.js'));
  const walls = snap.walls.map((w) => w.guid);
  const tw = F.buildTable(ed, walls);
  const mcol = tw.cols.find((c) => c.id === 'Material');
  ok(mcol && tw.cols.findIndex((c) => c.id === 'Material') <= 5 && !F.cellState(tw, 'Material').ok && F.cellState(tw, 'Material').why === 'material', 'a Material column, gray with its own reason', mcol);
  ok(tw.rows.every((r) => typeof r.v.Material === 'string') && tw.rows.some((r) => r.v.Material.length > 0), 'walls carry their material names', tw.rows.map((r) => r.v.Material));
  ok(F.pickColumns(tw, ['Name', 'Material']).join() === 'Name,Material', 'Material can be chosen');
  const rm = F.applyEdits(ed, tw, [{ guid: tw.rows[0].guid, colId: 'Material', value: 'Gold' }]);
  ok(rm.changed === 0 && rm.skipped[0]?.reason === 'material', 'a typed Material is refused with its reason', rm.skipped);
  ed.modelChange(PIN.setPinned([walls[0]], true));
  const tp = F.buildTable(ed, walls);
  ok(tp.rows.find((r) => r.guid === walls[0]).pinned === true && tp.rows.filter((r) => r.pinned).length === 1, 'a pinned element\'s row says pinned');
  const rp = F.applyEdits(ed, tp, [{ guid: walls[0], colId: 'Name', value: 'Pinned wall renamed' }]);
  ok(rp.changed === 1, 'a pinned element\'s properties are still typed in (only moving and deleting are blocked)', rp.skipped);
  const text2 = N.newBuilding({ name: 'FT2', levels: N.stackLevels(1, 3000, () => 'L'), fileName: 'u.ifc', now: new Date('2026-12-11T12:00:00Z') });
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(new TextEncoder().encode(text2));
  const ed2 = new IfcEditor(WebIFC, eng2);
  let snap2 = OPS.snapshotModel(ed2);
  ed2.modelChange(OPS.drawWalls({ storey: snap2.levels[0].guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: 'ext-2x6', height: 3000 }));
  snap2 = OPS.snapshotModel(ed2);
  const lw = snap2.walls[0].guid;
  const tf = F.buildTable(ed, doors, { foreign: [{ ed: ed2, guids: [lw], name: 'Site.ifc', linked: true }, { ed: ed2, guids: [lw], name: 'Other.ifc', linked: false }] });
  const lr = tf.rows.filter((r) => r.lock);
  ok(tf.rows.length === 6 && lr.length === 2 && lr[0].lock === 'linked' && lr[1].lock === 'model', 'elements of other models are rows, locked', lr.map((r) => r.lock));
  ok(!F.cellState(tf, 'Name', lr[0]).ok && F.cellState(tf, 'Name', lr[0]).why === 'linked' && F.cellState(tf, 'Name', lr[1]).why === 'model' && F.cellState(tf, 'Name', tf.rows[0]).ok, 'their cells are gray, each with its reason');
  ok(new Set(tf.rows.map((r) => r.guid)).size === 6, 'a linked copy of the same element does not share the row');
  const rl = F.applyEdits(ed, tf, [{ guid: lr[0].guid, colId: 'Name', value: 'X' }, { guid: tf.rows[0].guid, colId: 'Name', value: 'Door typed' }]);
  ok(rl.changed === 1 && rl.skipped.length === 1 && rl.skipped[0].reason === 'linked', 'a cell of a linked element is not written; the others are', rl.skipped);
  ok(F.exportTable(tf, tf.rows, ['Name']).rows.filter((r) => r[0] === '').length === 2, 'the file keeps no GlobalId for elements of other models');

  console.log('== Remembered columns');
  const m = F.withColumns({}, 'Doors L2', ['Name', FR]);
  ok(JSON.stringify(F.readColumns(JSON.stringify(m))) === JSON.stringify({ 'Doors L2': ['Name', FR] }), 'saved and read back');
  ok(JSON.stringify(F.readColumns('{bad')) === '{}' && JSON.stringify(F.readColumns({ a: [1, 'x'], b: 5 })) === '{"a":["x"]}', 'read like a file: bad dropped');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
