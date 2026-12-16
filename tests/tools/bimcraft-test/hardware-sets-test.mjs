/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --hardware-sets` (MW.756): door hardware sets. Sets on IfcProject, the assignment as the door's
 * "Hardware set" tag, the hardware schedule's item totals, the two checks, one undo step per change, the saved IFC reopened,
 * the sets file. Known answers: two drawn doors, set "Office" = 3 hinges + 1 lock → 6 hinges, 2 locks.
 */
import path from 'node:path';

export async function hardwareSetsMode({ APP, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const H = await import(path.join(APP, 'hardware-sets.js'));
  const T = await import(path.join(APP, 'tags.js'));
  const { schedules } = await import(path.join(APP, 'model-schedule.js'));
  const { describeSchedule } = await import(path.join(APP, 'schedule-layouts.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const throwsKey = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  const t = (k, v) => k + (v ? ' ' + JSON.stringify(v) : '');

  const load = async (text) => { const engine = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => engine.load(b))(new TextEncoder().encode(text)); return new IfcEditor(WebIFC, engine); };
  const ed = await load(N.newBuilding({ name: 'Hardware', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'h.ifc', now: new Date('2026-12-13T12:00:00Z') }));
  let snap = OPS.snapshotModel(ed);
  ed.modelChange(OPS.drawWalls({ storey: snap.levels[0].guid, segs: [{ a: [0, 0], b: [8000, 0] }], typeKey: 'int-2x4', topLevel: null }));
  snap = OPS.snapshotModel(ed);
  const wall = snap.walls[0];
  for (const offset of [1000, 4000]) ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'door-single', offset, face: 'left' }));
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const doors = () => H.readDoors(W());
  const sets = () => H.readSets(W());
  ok(doors().length === 2 && doors().every((d) => !d.set && !d.fire), 'drawn: two doors, no set, not rated: ' + doors().map((d) => d.mark).join(', '));
  const [d1, d2] = doors();

  console.log('== Sets (untrusted in)');
  const c = H.cleanSets([{ name: ' Office\n ', items: [{ kind: 'hinge', qty: 3 }, { kind: 'rocket', qty: 1 }, { kind: 'lock', qty: 1.5 }] }, { name: 'office', items: [] }, { items: [] }]);
  ok(c.sets.length === 1 && c.sets[0].name === 'Office' && c.sets[0].items.length === 2 && c.sets[0].items[1].kind === 'other', 'name tidied, unknown kind → other, a fraction of a lock refused, duplicate and nameless sets dropped');
  ok(c.errors.map((e) => e.key).join() === 'hw.err.qty,hw.err.dup,hw.err.name', 'and each is said');
  ok(throwsKey(() => H.saveSetOp({ name: '', items: [] })) === 'hw.err.name', 'a set needs a name');

  console.log('== Make, assign: one undo step each');
  const office = { name: 'Office', items: [{ kind: 'hinge', qty: 3, description: 'Butt 100 mm', finish: 'SSS' }, { kind: 'lock', qty: 1, description: '', finish: 'SSS' }] };
  const undos = () => ed.changes.length;
  let n = undos();
  ed.modelChange(H.saveSetOp(office));
  ok(sets().length === 1 && undos() === n + 1, 'the set is on the project, one step');
  ed.modelChange(H.assignOp([d1.guid, d2.guid], 'Office'));
  ok(doors().every((d) => d.set === 'Office') && undos() === n + 2, 'both doors, one step');
  ok(T.readProjectDefs(W()).some((d) => d.name === 'Hardware set' && d.classes.includes('IfcDoor')), 'the "Hardware set" tag is defined, so documents and tag schedules read it');
  ed.undo();
  ok(doors().every((d) => !d.set), 'undo takes the set off both');
  ed.redo();
  ok(doors().every((d) => d.set === 'Office'), 'redo puts it back');
  ok(throwsKey(() => ed.modelChange(H.assignOp([d1.guid], 'Nope'))) === 'hw.err.gone', 'a set that is not there is refused');

  console.log('== Hardware schedule and door schedule');
  const sc = H.hardwareSchedule(doors(), sets(), { t });
  const q = Object.fromEntries(sc.rows.map((r) => [r[0], r[3]]));
  ok(sc.rows.length === 2 && q['hw.kind.hinge'] === '6' && q['hw.kind.lock'] === '2' && sc.total[3] === '8', '2 doors × (3 hinges + 1 lock) = 6 hinges, 2 locks, 8 in all');
  const table = describeSchedule('hardware', sc);
  ok(table && table.cols.find((x) => x.id === 'quantity')?.kind === 'count' && table.vals[0][3] === 6 && table.ids[0].length === 2, 'the schedule layouts and workbook export take it, quantities as numbers');
  snap = OPS.snapshotModel(ed);
  const all = schedules(snap, new Map(), { fmtLen: String, fmtArea: String, t });
  H.addSetColumn(all, doors(), 'Hardware set');
  ok(all.doors.head.at(-1) === 'Hardware set' && all.doors.rows.every((r) => r.at(-1) === 'Office'), 'the door schedule shows Office');

  console.log('== Checks');
  let k = H.checkDoors(doors(), sets());
  ok(!k.noSet.length && !k.unknown.length && !k.noCloser.length, 'no rating: nothing to say');
  ed.modelChange(T.saveDefsOp([...T.readProjectDefs(W()), { name: 'Fire rating', kind: 'integer', classes: ['IfcDoor'] }]));
  ed.modelChange(T.tagOp([d2.guid], { 'Fire rating': 30 }));
  k = H.checkDoors(doors(), sets());
  ok(doors().find((d) => d.guid === d2.guid).fire === '30' && k.noCloser.map((d) => d.mark).join() === d2.mark, 'the 30 minute door is named: its set has no closer');
  ok(H.fireText('0') === '' && H.fireText('None') === '' && H.fireText(false) === '' && H.fireText('EI 30') === 'EI 30', '0, None and false are not rated; "EI 30" is');
  ed.modelChange(H.assignOp([d1.guid], null));
  k = H.checkDoors(doors(), sets());
  ok(k.noSet.map((d) => d.mark).join() === d1.mark, 'a door with its set taken off is named');
  ed.undo();
  n = undos();
  ed.modelChange(H.saveSetOp({ name: 'Office fire', items: [...office.items, { kind: 'closer', qty: 1 }] }, { previous: 'Office' }));
  ok(undos() === n + 1 && sets().length === 1 && doors().every((d) => d.set === 'Office fire') && !H.checkDoors(doors(), sets()).noCloser.length, 'renamed with a closer: the doors follow in the same step, the check is clear');
  ed.undo();
  ok(sets()[0].name === 'Office' && doors().every((d) => d.set === 'Office'), 'undo');

  console.log('== Saved IFC reopened');
  const back = await load(new TextDecoder().decode(ed.save()));
  const w2 = new ModelWriter(back.W, back.api, back.mid);
  const s2 = H.readSets(w2), r2 = H.readDoors(w2);
  ok(s2.length === 1 && s2[0].name === 'Office' && s2[0].items.length === 2 && s2[0].items[0].description === 'Butt 100 mm' && r2.every((d) => d.set === 'Office') && r2.filter((d) => d.fire === '30').length === 1, 'sets, items, assignments and the rating are there');

  console.log('== Sets file, delete');
  const got = H.readSetsFile(H.setsFile(sets()));
  ok(!got.errors.length && got.sets[0].items.length === 2, 'the file reads back');
  ok(H.readSetsFile('{"sets":[]}').errors[0].key === 'hw.err.file', 'another JSON file is refused');
  n = undos();
  ed.modelChange(H.loadSetsOp([{ name: 'OFFICE', items: [{ kind: 'closer', qty: 1 }] }, { name: 'Store', items: [] }]));
  ok(undos() === n + 1 && sets().map((s) => s.name).join() === 'Office,Store' && sets()[0].items.length === 1, 'load: same name replaced, new one added, one step');
  ed.undo();
  n = undos();
  ed.modelChange(H.deleteSetOp('Office'));
  ok(undos() === n + 1 && !sets().length && doors().every((d) => !d.set), 'delete: the doors lose the name, one step');
  ed.undo();
  ok(sets().length === 1 && doors().every((d) => d.set === 'Office'), 'undo brings both back');

  console.log(`hardware sets: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
