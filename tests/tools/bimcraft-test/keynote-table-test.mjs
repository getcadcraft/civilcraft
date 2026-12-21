/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --keynotes` (MW.1093): the project's keynote table, an element's keynote, the picker's search, the
 * keynotes marked on a sheet. Made-up keynote lines only: no text of any standard is used. Known answers: a drawn box of walls, a door, a window.
 */
import path from 'node:path';

export async function keynotesMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { propertyIndex } = await import(path.join(APP, 'ifc-props.js'));
  const K = await import(path.join(APP, 'keynote-table.js'));
  const KN = await import(path.join(APP, 'keynotes.js'));
  let bad = 0, good = 0;
  const ok = (c, l) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
  const throwsKey = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };

  const text = N.newBuilding({ name: 'Keynotes', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'k.ifc', now: new Date('2026-12-18T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const [A, B] = snap.levels.map((l) => l.guid);
  const P = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
  ed.modelChange(OPS.drawWalls({ storey: A, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: B, extSide: 'right' }));
  snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((w) => w.a[1] === 0 && w.b[1] === 0);
  ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const walls = snap.walls.map((w) => w.guid), door = snap.openings.find((o) => o.kind === 'door');
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);

  console.log('== The file (parseKeynoteFile keeps the written form)');
  const file = ['Keynote,Text', '04 21 13.A1, Face brick, running bond', 'x-02\tMade-up sealant joint', '"Q-9","Quoted, with a comma"', 'Z.1;Zinc cap flashing', '04 21 13.a1,Same key again', 'broken', ',no key'].join('\n');
  const parsed = KN.parseKeynoteFile(file);
  ok(parsed.list.length === 4 && parsed.list[0].key === '04 21 13.A1' && parsed.list[0].text === 'Same key again', 'rows keep the key as written, in file order; a repeat (case-blind) takes the last text in the first place');
  ok(parsed.bad === 2 && parsed.notes.size === 4, 'two bad lines counted, four notes');

  console.log('== The table in the model');
  ok(K.readKeynoteTable(W()).rows.length === 0, 'a model with no table reads as empty');
  ed.modelChange(K.saveKeynoteTableOp(parsed, 'office.csv'));
  let t = K.readKeynoteTable(W());
  ok(t.rows.length === 4 && t.source === 'office.csv' && t.rows[1].key === 'x-02' && t.rows[2].text === 'Quoted, with a comma', 'saved and read back (rows, order, source)');
  ed.undo();
  ok(K.readKeynoteTable(W()).rows.length === 0, 'one undo takes the table away');
  ed.redo();
  ok(K.readKeynoteTable(W()).rows.length === 4, 'redo brings it back');
  const bigList = Array.from({ length: 6000 }, (_, i) => ({ key: 'K' + String(i).padStart(4, '0'), text: 'Made-up line number ' + i }));
  ed.modelChange(K.saveKeynoteTableOp({ list: bigList }, 'big.csv'));
  ok(K.readKeynoteTable(W()).rows.length === KN.MAX_NOTES, 'a table is cut at the most rows (' + KN.MAX_NOTES + ') and the writer takes it');
  ed.modelChange(K.saveKeynoteTableOp(parsed, 'office.csv'));
  t = K.readKeynoteTable(W());
  ok(t.rows.length === 4 && t.source === 'office.csv', 'a new file replaces the table');
  // untrusted: a table written with bad rows
  const bytes0 = ed.save();
  ok(K.cleanRows([['a', 'b'], ['', 'x'], ['c'], null, { key: 'D', text: 'd\u0001 e' }, ['A', 'dup']]).map((r) => r.key + '=' + r.text).join() === 'a=b,D=d e', 'untrusted rows: empty ones, missing text, repeats dropped; control characters cleaned');

  console.log('== A keynote on elements');
  const [w1, w2, w3] = walls;
  ed.modelChange(K.keynoteOp([w1, w2, w3], '04 21 13.a1'));
  ok(walls.slice(0, 3).every((g) => K.keynoteOf(W(), W().byGuid(g)) === '04 21 13.A1'), 'three walls, the table\'s own spelling of the key');
  ed.undo();
  ok(walls.slice(0, 3).every((g) => K.keynoteOf(W(), W().byGuid(g)) === ''), 'ONE undo takes all three back');
  ed.redo();
  ed.modelChange(K.keynoteOp([w1], 'x-02'));
  ed.modelChange(K.keynoteOp([door.guid], 'Z.1'));
  ok(K.keynoteOf(W(), W().byGuid(w1)) === 'x-02' && K.keynoteOf(W(), W().byGuid(door.guid)) === 'Z.1', 'a wall and a door');
  ok(throwsKey(() => ed.modelChange(K.keynoteOp([w2], 'nope'))) === 'model.err.keynote.notin', 'a key not in the table is refused');
  const ix = K.keynotesIn(W());
  ok(ix.get('04 21 13.A1') === 2 && ix.get('x-02') === 1 && ix.get('Z.1') === 1, 'keynotesIn counts by key: ' + JSON.stringify([...ix]));
  ed.modelChange(K.keynoteOp([w1, w2], null));
  ok(K.keynoteOf(W(), W().byGuid(w1)) === '' && K.keynoteOf(W(), W().byGuid(w2)) === '' && K.keynoteOf(W(), W().byGuid(w3)) === '04 21 13.A1', 'null clears; others keep theirs');
  ok(throwsKey(() => K.keynoteOp([], 'Z.1')) === 'model.err.keynote.nosel', 'nothing selected is refused');

  console.log('== Saved and reopened; Find sees the property');
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  const m2 = await quiet((x) => e2.load(x))(ed.save());
  const ed2 = new IfcEditor(WebIFC, e2), w2r = new ModelWriter(ed2.W, ed2.api, ed2.mid);
  ok(K.readKeynoteTable(w2r).rows.length === 4 && K.keynoteOf(w2r, w2r.byGuid(w3)) === '04 21 13.A1', 'the table and the keynote are there after reopening');
  const px = propertyIndex(WebIFC, ed2.api, ed2.mid, m2);
  ok(px.fields.some((f) => f.id === 'p:CadCraft_Keynote.Key'), 'the property index lists CadCraft_Keynote.Key');
  // a table with no rows removes the set
  ed.modelChange(K.saveKeynoteTableOp({ list: [] }, ''));
  ok(K.readKeynoteTable(W()).rows.length === 0, 'an empty table removes the set');
  ed.undo();
  ok(K.readKeynoteTable(W()).rows.length === 4, '… and one undo brings it back');
  void bytes0;

  console.log('== findKeynotes');
  const rows = t.rows;
  ok(K.findKeynotes(rows, '').length === 4, 'nothing typed: the first lines');
  ok(K.findKeynotes(rows, '04 21').map((r) => r.key).join() === '04 21 13.A1', 'starts with the typed text');
  ok(K.findKeynotes(rows, 'zinc flash').map((r) => r.key).join() === 'Z.1', 'two words in the text, any order, case-blind');
  ok(K.findKeynotes(rows, 'flash zinc').length === 1 && K.findKeynotes(rows, 'zinc brick').length === 0, 'every word must be there');
  ok(K.findKeynotes([{ key: 'ab', text: 'x' }, { key: 'b', text: 'ab thing' }, { key: 'a', text: 'q' }], 'a').map((r) => r.key).join() === 'ab,a,b', 'key-first lines come before text hits');
  const big = bigList.map((r) => ({ ...r }));
  const t0 = Date.now();
  const hit = K.findKeynotes(big, 'line number 4999');
  ok(hit.length >= 1 && K.findKeynotes(big, 'made-up', 30).length === 30 && Date.now() - t0 < 500, 'a table of 6,000 rows: capped at 30, quick');

  console.log('== usedOnSheet');
  const sheet = { views: [{ kind: 'plan', ref: 'LV1' }, { kind: 'elevation', ref: 'north' }] };
  const keyOf = (g) => ({ a: 'Z.1', b: 'x-02', c: '04 21 13.A1', d: 'Q-9' })[g] || '';
  const planMarks = [
    { kind: 'mark', view: 'plan:LV1', src: 'keynote', ref: { k: 'w', wall: 'a' } },
    { kind: 'mark', view: 'plan:LV1', src: 'keynote', ref: { k: 'w', wall: 'a' } },
    { kind: 'mark', view: 'plan:LV1', src: 'mark', ref: { k: 'w', wall: 'b' } },
    { kind: 'mark', view: 'plan:LV2', src: 'keynote', ref: { k: 'w', wall: 'd' } },
    { kind: 'mark', view: 'plan:LV1', src: 'keynote', ref: { k: 'o', open: 'zz' } },
  ];
  const viewMarks = [{ view: 'elevation:north', of: 'wall', src: 'keynote', el: 'c' }, { view: 'elevation:south', of: 'wall', src: 'keynote', el: 'b' }, { view: 'elevation:north', of: 'step', el: 'c' }];
  ok(K.usedOnSheet({ sheet, planMarks, viewMarks, keyOf }).join() === 'Z.1,04 21 13.A1', 'only keynote marks in the sheet\'s views, each once, as met');
  ok(K.usedOnSheet({ sheet, planMarks, viewMarks, keyOf, rows }).join() === '04 21 13.A1,Z.1', 'in table order when the table is given');
  ok(K.usedOnSheet({ sheet: { views: [] }, planMarks, viewMarks, keyOf }).length === 0, 'a sheet with no such views lists nothing');
  const lg = KN.buildLegend(K.keynoteEntries(['04 21 13.A1', 'Z.1'], rows));
  ok(lg.map((e) => e.n + '|' + e.text).join('/') === '04 21 13.A1|Same key again/Z.1|Zinc cap flashing', 'the legend: each line under its own key with the table\'s words');
  ok(KN.legendNumberWidth(lg) > 7 && KN.legendNumberWidth(KN.buildLegend([{ kind: 'layer', key: 'L' }])) === 7, 'the number column is wider for keys, 7 for numbers');
  console.log(bad ? `\n${good} ok, ${bad} FAILED` : `\nall ok (${good})`);
  return bad ? 1 : 0;
}
