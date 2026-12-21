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

  console.log('== Replace (MW.1022)');
  {
    const n1 = ed.changes.length;
    const cols = ['Name', 'Type', 'Storey', 'Mark', FR, 'Material'];
    t = F.buildTable(ed, doors);
    ok(F.textColumns(t, [...cols, 'Kind', ...t.cols.filter((c) => c.size || c.id.startsWith('Qto_')).map((c) => c.id)]).join() === ['Name', 'Mark', FR, 'Material'].join(), 'text columns only: no type, level, class, size or quantity', F.textColumns(t, cols));
    ok(F.replaceText('a.a.a', '.', '-') === 'a-a-a' && F.replaceText('x (1) .* $', '.*', '$&') === 'x (1) $& $' && F.replaceText('f(1)(1)', '(1)', '2') === 'f22', 'plain text, every match, no pattern');
    ok(F.replaceText('D-01', 'd-', 'x') === 'x01' && F.replaceText('D-01', 'd-', 'x', { matchCase: true }) === null && F.replaceText('İD-1', 'd-', 'x') === 'İx1', 'match case, and places kept in any script');
    ok(F.replaceText('Door 2', 'Door', 'x', { whole: true }) === null && F.replaceText('Door', 'door', 'x', { whole: true }) === 'x' && F.replaceText('abc', '', 'x') === null, 'whole cell; an empty find finds nothing');
    const marks = t.rows.map((x) => x.v.Mark), pre = marks[0].replace(/[0-9]+$/, '');
    let q = F.replaceEdits(t, t.rows, cols, { find: pre, replace: 'ZZ-', colIds: ['Mark'] });
    ok(q.cells === 4 && q.elements === 4 && !q.skipped.length, 'four marks in four elements', q);
    ok(!F.replaceEdits(t, t.rows, cols, { find: '', replace: 'x' }).cells && !F.replaceEdits(t, t.rows, cols, { find: pre, replace: pre, matchCase: true }).cells, 'an empty find, or no change: no edit');
    ok(F.replaceEdits(t, t.rows.slice(0, 2), cols, { find: pre, replace: 'ZZ-', colIds: ['Mark'] }).cells === 2, 'only the rows given (a filter narrows it)');
    const chk = F.checkEdits(ed, t, q.edits);
    ok(chk.cells === 4 && chk.elements === 4 && ed.changes.length === n1, 'the check counts and writes nothing', chk);
    const long = F.replaceEdits(t, t.rows, cols, { find: pre, replace: 'y'.repeat(300), colIds: ['Mark'] }), lc = F.checkEdits(ed, t, long.edits);
    ok(lc.cells === 0 && lc.skipped.length === 4 && lc.skipped[0].reason === 'toolong', 'longer than a cell takes: left out, not changed', lc.skipped[0]);
    const locked = t.rows.map((x, i) => (i === 0 ? { ...x, pinned: true } : i === 1 ? { ...x, lock: 'linked' } : x));
    q = F.replaceEdits(t, locked, cols, { find: pre, replace: 'ZZ-', colIds: ['Mark'] });
    ok(q.cells === 2 && q.skipped.map((x) => x.why + x.n).sort().join() === 'linked1,pinned1', 'pinned and linked rows counted by reason', q.skipped);
    q = F.replaceEdits(t, t.rows, cols, { find: pre, replace: 'ZZ-', colIds: ['Mark'] });
    r = F.applyEdits(ed, t, q.edits, { label: 'replace' });
    ok(r.changed === 4 && r.same === 0 && ed.changes.length === n1 + 1, 'replace all is one operation', r);
    ok(F.buildTable(ed, doors).rows.every((x) => x.v.Mark.startsWith('ZZ-')), 'the model has the new marks');
    ed.undo();
    ok(F.buildTable(ed, doors).rows.map((x) => x.v.Mark).join() === marks.join(), 'one Undo puts them all back');
    F.applyEdits(ed, t, [{ guid: g[0], colId: FR, value: pre + 'x' }]);
    t = F.buildTable(ed, doors);
    q = F.replaceEdits(t, t.rows, cols, { find: pre, replace: 'ZZ-', matchCase: true });   // every text column shown
    ok(q.cells === 5 && q.elements === 4, 'two columns: cells and elements counted apart', q);
    r = F.applyEdits(ed, t, q.edits);
    ok(r.changed === 5 && r.same === 0 && !r.skipped.length, 'both columns written, nothing else counted', r);
    ed.undo(); ed.undo();
  }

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
  ok(mcol && tw.cols.findIndex((c) => c.id === 'Material') <= 5 && !F.cellState(tw, 'Material', tw.rows[0]).ok && F.cellState(tw, 'Material', tw.rows[0]).why === 'layers', 'a Material column, gray for a layered wall with its own reason', mcol);
  ok(tw.rows.every((r) => typeof r.v.Material === 'string') && tw.rows.some((r) => r.v.Material.length > 0), 'walls carry their material names', tw.rows.map((r) => r.v.Material));
  ok(F.pickColumns(tw, ['Name', 'Material']).join() === 'Name,Material', 'Material can be chosen');
  const rm = F.applyEdits(ed, tw, [{ guid: tw.rows[0].guid, colId: 'Material', value: 'Gold' }]);
  ok(rm.changed === 0 && rm.skipped[0]?.reason === 'layers', 'a typed Material on a layered wall is refused with its reason', rm.skipped);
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

  await sizesAndMaterial({ APP, N, OPS, F, P, IfcModel, IfcEditor, WebIFC, quiet, ok });

  console.log('== Remembered columns');
  const m = F.withColumns({}, 'Doors L2', ['Name', FR]);
  ok(JSON.stringify(F.readColumns(JSON.stringify(m))) === JSON.stringify({ 'Doors L2': ['Name', FR] }), 'saved and read back');
  ok(JSON.stringify(F.readColumns('{bad')) === '{}' && JSON.stringify(F.readColumns({ a: [1, 'x'], b: 5 })) === '{"a":["x"]}', 'read like a file: bad dropped');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}

/** MW.558: material and element sizes typed in the table, each through the operation Properties uses. */
async function sizesAndMaterial({ APP, N, OPS, F, P, IfcModel, IfcEditor, WebIFC, quiet, ok }) {
  const mod = (f) => import(path.join(APP, f));
  const COL = await mod('model-columns.js'), FL = await mod('model-floors.js'), FO = await mod('family-ops.js'), MW = await mod('model-write.js');
  const open = async (bytes) => { const m = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => m.load(b))(bytes); return new IfcEditor(WebIFC, m); };
  const text = N.newBuilding({ name: 'CE', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-12-14T12:00:00Z') });
  const ed = await open(new TextEncoder().encode(text));
  const lv = OPS.snapshotModel(ed).levels;
  const C = [[0, 0], [12000, 0], [12000, 8000], [0, 8000]];
  ed.modelChange(OPS.drawWalls({ storey: lv[0].guid, segs: C.map((p, i) => ({ a: p, b: C[(i + 1) % 4] })), typeKey: 'concrete-200', height: 3000, extSide: 'right' }));
  ed.modelChange(FL.placeDrawnFloor({ storey: lv[0].guid, points: C }));
  ed.modelChange(COL.placeColumns({ storey: lv[0].guid, points: [[3000, 3000], [6000, 3000]] }));
  for (const x of [2000, 4000]) ed.modelChange(FO.placeFamily({ storey: lv[0].guid, family: 'fam-chair', x, y: 5000 }));
  const w = () => new MW.ModelWriter(ed.W, ed.api, ed.mid);
  const walls = OPS.snapshotModel(ed).walls.map((x) => x.guid);
  const slab = FL.readDrawnFloors(w())[0].guid, cols = COL.readColumns(w()).map((x) => x.guid), chairs = FO.readFamilyElements(w()).map((x) => x.guid);
  const all = [...walls, slab, ...cols, ...chairs];
  let t = F.buildTable(ed, all, { units: 'mm' });
  const row = (g) => t.rows.find((r) => r.guid === g);
  const again = () => { t = F.buildTable(ed, all, { units: 'mm' }); };
  const edit = (list, opts = {}) => F.applyEdits(ed, t, list.map(([guid, colId, value]) => ({ guid, colId, value })), opts);
  const n = () => ed.changes.length;

  console.log('== Size columns');
  ok(['Size.Height', 'Size.Thickness', 'Size.Width', 'Size.Depth'].every((id) => t.cols.some((c) => c.id === id)), 'Height, Thickness, Width, Depth offered', t.cols.filter((c) => c.size).map((c) => c.id));
  ok(row(walls[0]).v['Size.Height'] === '3000' && row(walls[0]).v['Size.Thickness'] === '200' && row(cols[0]).v['Size.Width'] === '305' && row(chairs[0]).v['Size.Width'] === '450', 'the sizes are shown in the project units', [row(walls[0]).v, row(cols[0]).v['Size.Width']]);
  ok(F.cellState(t, 'Size.Height', row(walls[0])).ok && !F.cellState(t, 'Size.Width', row(walls[0])).ok && F.cellState(t, 'Size.Width', row(walls[0])).why === 'nosize' && F.cellState(t, 'Size.Thickness', row(slab)).ok, 'a cell that has no such size is gray', F.cellState(t, 'Size.Width', row(walls[0])));

  console.log('== Refusals');
  let base = n();
  let r = edit([[walls[0], 'Size.Height', '0'], [walls[1], 'Size.Height', 'tall'], [walls[2], 'Size.Height', '-5']]);
  ok(r.changed === 0 && n() === base && r.skipped.map((s) => s.reason).join() === 'zero,length,zero', '0, text and a negative are refused, no undo step', r.skipped);
  r = edit([[walls[0], 'Size.Height', '3000'], [walls[0], 'Size.Height', '3 m']]);
  ok(r.changed === 0 && r.same === 1 && n() === base, 'the same length in another unit is no change', r);

  console.log('== Heights: a pasted block is one step');
  r = edit([[walls[0], 'Size.Height', '3200'], [walls[1], 'Size.Height', '3.3 m'], [walls[2], 'Size.Height', '3400'], [walls[3], 'Size.Height', '0']]);
  ok(r.changed === 3 && r.skipped.length === 1 && n() === base + 1, 'three written, the bad one named, one operation', r.skipped);
  again();
  ok([0, 1, 2, 3].map((i) => row(walls[i]).v['Size.Height']).join() === '3200,3300,3400,3000', 'the model has the heights', walls.map((g) => row(g).v['Size.Height']));
  ed.undo(); again();
  ok(walls.every((g) => row(g).v['Size.Height'] === '3000'), 'one Undo takes the paste back');

  console.log('== Thickness of a shared type asks');
  base = n();
  r = edit([[walls[0], 'Size.Thickness', '250']]);
  ok(r.ask?.n === 4 && r.ask.what === 'thickness' && n() === base, 'asked, nothing written', r.ask);
  r = edit([[walls[0], 'Size.Thickness', '250'], [walls[0], 'Size.Height', '3100']], { scope: 'element' });
  again();
  ok(r.changed === 2 && n() === base + 1 && row(walls[0]).v['Size.Thickness'] === '250' && row(walls[1]).v['Size.Thickness'] === '200', 'this element only: one wall thicker', walls.map((g) => row(g).v['Size.Thickness']));
  ed.undo(); again();
  r = edit([[walls[0], 'Size.Thickness', '250']], { scope: 'type' });
  again();
  ok(walls.every((g) => row(g).v['Size.Thickness'] === '250') && n() === base + 1, 'the type: all four', walls.map((g) => row(g).v['Size.Thickness']));
  ed.undo(); again();
  r = edit([[walls[0], 'Size.Thickness', '250'], [walls[1], 'Size.Thickness', '300']], { scope: 'type' });
  ok(r.changed === 0 && r.skipped.every((s) => s.reason === 'conflict') && r.skipped.length === 2, 'two values for one type: both refused', r.skipped);

  console.log('== Sections, slab, furniture');
  again(); base = n();
  r = edit([[cols[0], 'Size.Width', '400'], [cols[0], 'Size.Depth', '500'], [slab, 'Size.Thickness', '250']]);
  again();
  const c0 = COL.readColumns(w()).find((x) => x.guid === cols[0]);
  ok(r.changed === 3 && n() === base + 1 && Math.abs(c0.width - 400) < 0.1 && Math.abs(c0.depth - 500) < 0.1 && row(slab).v['Size.Thickness'] === '250', 'column section and slab thickness, one step', { r: r.skipped, c0 });
  ed.undo(); again(); base = n();
  r = edit([[chairs[0], 'Size.Width', '600']]);
  ok(r.ask?.n === 2 && r.ask.what === 'size' && n() === base, 'a chair size shared by two asks', r.ask);
  r = edit([[chairs[0], 'Size.Width', '600'], [chairs[0], 'Size.Height', '950']], { scope: 'element' });
  again();
  ok(r.changed === 2 && row(chairs[0]).v['Size.Width'] === '600' && row(chairs[0]).v['Size.Height'] === '950' && row(chairs[1]).v['Size.Width'] === '450', 'this chair only', [row(chairs[0]).v['Size.Width'], row(chairs[1]).v['Size.Width'], r.skipped]);
  ed.undo(); again();
  r = edit([[chairs[0], 'Size.Depth', '550']], { scope: 'type' });
  again();
  ok(row(chairs[0]).v['Size.Depth'] === '550' && row(chairs[1]).v['Size.Depth'] === '550', 'all of the size', [r.skipped, row(chairs[1]).v['Size.Depth']]);
  ed.undo(); again();

  console.log('== Material');
  base = n();
  const mcell = (g) => row(g).v.Material;
  const before = mcell(cols[0]);
  r = edit([[cols[0], 'Material', 'Oak glulam']]);
  if (r.ask) r = edit([[cols[0], 'Material', 'Oak glulam']], { scope: 'element' });
  again();
  ok(r.changed === 1 && mcell(cols[0]) === 'Oak glulam' && mcell(cols[1]) === before && n() === base + 1, 'a new name makes a material, this column only, one step', [mcell(cols[0]), mcell(cols[1]), r.skipped]);
  const MT = await mod('project-materials.js');
  ok(MT.readMaterials(w()).some((m) => m.name === 'Oak glulam'), 'it is in the project materials');
  base = n();
  r = edit(F.fillDown([row(cols[0]), row(cols[1])], 'Material', 0, 1).map((e) => [e.guid, e.colId, e.value]), { scope: 'element' });
  again();
  ok(r.changed === 1 && mcell(cols[1]) === 'Oak glulam' && n() === base + 1, 'filled down', [mcell(cols[1]), r.skipped]);
  r = edit([[cols[0], 'Size.Width', '450']]);
  again();
  ok(mcell(cols[0]) === 'Oak glulam', 'a section typed afterwards keeps the material', mcell(cols[0]));
  ed.undo(); ed.undo(); again();
  ok(mcell(cols[1]) === before, 'Undo takes the fill back', mcell(cols[1]));
  ed.undo(); again();
  ok(mcell(cols[0]) === before, 'and the first', mcell(cols[0]));
  r = edit([[cols[0], 'Material', 'brick veneer']], { scope: 'type' });
  again();
  ok(mcell(cols[0]) === 'Brick veneer' && mcell(cols[1]) === 'Brick veneer', 'all of the type, an existing name in any case', [mcell(cols[0]), mcell(cols[1]), r.skipped]);
  ed.undo(); again();
  r = edit([[walls[0], 'Material', 'Brick veneer']]);
  ok(r.ask?.n === 4 && r.ask.what === 'material', 'a wall material comes from its type: asked', r.ask);
  base = n();
  r = edit([[walls[0], 'Material', 'Brick veneer']], { scope: 'element' });
  again();
  ok(r.changed === 1 && mcell(walls[0]) === 'Brick veneer' && mcell(walls[1]) !== 'Brick veneer' && n() === base + 1, 'this wall only', [mcell(walls[0]), mcell(walls[1]), r.skipped]);
  ed.undo(); again();
  r = edit([[walls[0], 'Material', 'Brick veneer'], [walls[1], 'Material', 'Brick veneer']], { scope: 'type' });
  again();
  ok(walls.every((g) => mcell(g) === 'Brick veneer'), 'the type: every wall of it', [walls.map(mcell), r.skipped]);
  r = edit([[walls[0], 'Size.Height', '3150'], [chairs[0], 'Material', 'Steel'], [slab, 'Material', 'Timber deck']]);
  again();
  ok(r.changed === 3 && mcell(chairs[0]) === 'Steel' && mcell(slab) === 'Timber deck', 'chair and slab take a material too', [r.changed, r.skipped, mcell(chairs[0]), mcell(slab)]);

  console.log('== Out and in');
  const ex = F.exportTable(t, t.rows, ['Name', 'Material', 'Size.Height', 'Size.Thickness', 'Size.Width', 'Size.Depth']);
  let plan = P.planChanges(ed, await P.readPropsTable(new TextEncoder().encode(P.tableToCsv(ex))), { units: 'mm' });
  ok(plan.changes.length === 0 && plan.skipped.length === 0, 'the exported file reads back with no change', [plan.changes, plan.skipped]);
  const at = (g) => ex.rows.find((x) => x[0] === g);
  at(walls[1])[3] = '3600'; at(cols[0])[2] = 'Render'; at(cols[1])[5] = '0';
  plan = P.planChanges(ed, await P.readPropsTable(await P.tableToXlsx(ex)), { units: 'mm' });
  ok(plan.changes.length === 2 && plan.skipped.length === 1 && plan.skipped[0].reason === 'zero', 'a height and a material changed in the file, a 0 skipped', [plan.changes.map((c) => c.column), plan.skipped]);
  base = n();
  const done = P.applyChanges(ed, plan, { label: 'in' });
  again();
  ok(done.values === 2 && n() === base + 1 && row(walls[1]).v['Size.Height'] === '3600' && mcell(cols[0]) === 'Render', 'written in one step', [done, row(walls[1]).v['Size.Height'], mcell(cols[0])]);

  console.log('== Beams, doors and windows');
  {
    const BM = await mod('model-beams.js');
    const wallGuid = walls[0];
    ed.modelChange(BM.placeBeams({ storey: lv[0].guid, segs: [{ a: [1000, 2000], b: [7000, 2000] }], shape: 'rect', width: 300, depth: 500, material: 'concrete', topLevel: lv[1].guid }));
    const beam = BM.readBeams(w())[0].guid;
    ed.modelChange(OPS.placeOpening({ wall: wallGuid, typeKey: 'door-single', offset: 1000, face: 'left' }));
    ed.modelChange(OPS.placeOpening({ wall: wallGuid, typeKey: 'win-fixed', offset: 5000, face: 'left' }));
    const [door, win] = OPS.snapshotModel(ed).openings.map((o) => o.guid);
    const more = [beam, door, win];
    let tb = F.buildTable(ed, more, { units: 'mm' });
    const rw = (g) => tb.rows.find((x) => x.guid === g);
    const gray = (g, c) => F.cellState(tb, c, rw(g)).why || '';
    console.log('   ', JSON.stringify(more.map((g) => [rw(g).v['Size.Width'], rw(g).v['Size.Height'], rw(g).v['Size.Depth'], gray(g, 'Size.Width'), gray(g, 'Size.Height')])));
    const k = n();
    let res = F.applyEdits(ed, tb, [{ guid: beam, colId: 'Size.Width', value: '350' }, { guid: beam, colId: 'Size.Depth', value: '600' }, { guid: door, colId: 'Size.Width', value: '1000' }, { guid: win, colId: 'Size.Height', value: '900' }], { scope: 'element' });
    tb = F.buildTable(ed, more, { units: 'mm' });
    const got = [rw(beam).v['Size.Width'], rw(beam).v['Size.Depth'], rw(door).v['Size.Width'], rw(win).v['Size.Height']];
    ok(res.changed === 4 && res.skipped.length === 0 && n() === k + 1 && got.join() === '350,600,1000,900', 'beam section, door width and window height typed, one step', [got, res.skipped]);
    ed.undo(); ed.undo(); ed.undo(); ed.undo();
    again();
  }

  console.log('== Save and reopen');
  const ed2 = await open(ed.api.SaveModel(ed.mid));
  const t2 = F.buildTable(ed2, all, { units: 'mm' });
  const pick = (tt) => JSON.stringify(all.map((g) => { const v = tt.rows.find((x) => x.guid === g).v; return [v.Material, v['Size.Height'], v['Size.Thickness'], v['Size.Width'], v['Size.Depth']]; }));
  ok(pick(t2) === pick(t), 'the saved IFC reopens with the same sizes and materials', [pick(t2), pick(t)]);
}
