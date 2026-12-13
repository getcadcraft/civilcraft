/* SPDX-License-Identifier: Apache-2.0 */
/**
 * design-options-test.mjs: design options (sets of alternatives for part of a model), DOM-free (0.14 MW.286):
 *   node bin/test-bimcraft.mjs --designoptions
 * A new two-level building, walls and a door made, sets Entrance (Canopy primary, Porch) and Kitchen (A, B).
 */
import path from 'node:path';

export async function designOptionsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const DO = await import(path.join(APP, 'design-options.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Do', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'do.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = () => OPS.snapshotModel(ed).levels[0];
  const mk = (a, b) => { let g; ed.modelChange(OPS.op((w) => { g = MW.addWall(w, { storey: L1().id, a, b, typeKey: 'int-2x4', height: 2700 }).guid; return { id: 0, ids: [] }; })); return g; };
  const sets = () => DO.readSets(W());
  const throws = (fn) => { try { ed.modelChange(fn); return false; } catch (e) { return true; } };

  console.log('== a file with no options');
  ok(sets().length === 0 && DO.hiddenFor(W(), {}).size === 0 && DO.countNotPrimary(W()) === 0, 'reads as none, hides nothing');
  const gMain = mk([0, 0], [4000, 0]);
  const gP1 = mk([0, 3000], [4000, 3000]), gP2 = mk([0, 5000], [4000, 5000]), gK = mk([6000, 0], [6000, 4000]);

  console.log('== sets and options');
  let n0 = ed.changes.length;
  ed.modelChange(DO.addSet('Entrance', 'Canopy'));
  ok(ed.changes.length === n0 + 1, 'a set is one undo step');
  ed.modelChange(DO.addOption('Entrance', 'Porch'));
  ed.modelChange(DO.addSet('Kitchen', 'A')); ed.modelChange(DO.addOption('Kitchen', 'B'));
  let S = sets();
  ok(S.length === 2 && S[0].set === 'Entrance' && S[0].primary === 'Canopy' && S[0].options.map((o) => o.name).join() === 'Canopy,Porch', 'Entrance: Canopy (primary), Porch', S);
  ok(throws(DO.addSet('Entrance')) && throws(DO.addOption('Entrance', 'Porch')) && throws(DO.addOption('Nope', 'x')) && throws(DO.addSet('  ')), 'duplicates, unknown set and empty names are refused');

  console.log('== membership and visibility');
  ed.modelChange(DO.assign([gP1, gP2], 'Entrance', 'Porch'));
  ed.modelChange(DO.assign([gK], 'Kitchen', 'B'));
  S = sets();
  ok(S[0].options[1].count === 2 && S[0].options[0].count === 0 && S[0].count === 2 && S[1].options[1].count === 1, 'counts per option', S);
  ok(throws(DO.assign([gP1], 'Entrance', 'Nope')), 'an option that is not in the set is refused');
  let hid = DO.hiddenFor(W(), {});
  ok(hid.has(gP1) && hid.has(gP2) && hid.has(gK), 'default view: primary shown; Porch walls and Kitchen B wall hidden', [...hid]);
  ok(hid.size === 3 && !hid.has(gMain), 'main model wall is never hidden', [...hid]);
  hid = DO.hiddenFor(W(), { Entrance: 'Porch' });
  ok(hid.size === 1 && hid.has(gK), 'view choice Entrance=Porch: Porch walls shown, Kitchen B still hidden', [...hid]);
  hid = DO.hiddenFor(W(), { Entrance: 'Porch', Kitchen: 'B' });
  ok(hid.size === 0, 'both options chosen: nothing hidden');
  hid = DO.hiddenFor(W(), { Entrance: 'Gone' });
  ok(hid.size === 3, 'a choice naming an option that is gone falls back to the primary');
  const c1 = DO.hiddenFor(W(), {}, { rev: 7 }), c2 = DO.hiddenFor(W(), {}, { rev: 7 });
  ok(c1 === c2, 'same revision and choice: the cached set');

  console.log('== primary swap');
  ed.modelChange(DO.setPrimary('Entrance', 'Porch'));
  hid = DO.hiddenFor(W(), {});
  ok(sets()[0].primary === 'Porch' && !hid.has(gP1) && hid.size === 1, 'Make primary on Porch: its walls show in the default view', [...hid]);
  ok(DO.countNotPrimary(W()) === 1, 'not-primary count for the export report (1)', DO.countNotPrimary(W()));

  console.log('== to main model');
  ed.modelChange(DO.toMain([gP2]));
  ok(sets()[0].options[1].count === 1 && DO.hiddenFor(W(), { Entrance: 'Canopy' }).has(gP1) && !DO.hiddenFor(W(), { Entrance: 'Canopy' }).has(gP2), 'Move to main: out of the option, never hidden', [...DO.hiddenFor(W(), { Entrance: 'Canopy' })]);
  ed.undo();
  ok(sets()[0].options[1].count === 2, 'one Undo puts it back in the option');

  console.log('== save, reopen');
  const bytes = ed.save();
  ed = await boot(bytes);
  S = sets();
  ok(S.length === 2 && S[0].primary === 'Porch' && S[0].options[1].count === 2 && S[1].options[1].count === 1, 'sets, options, primary and membership as before', S);

  console.log('== accept primary');
  n0 = ed.changes.length;
  ed.modelChange(DO.addOption('Entrance', 'Third'));
  let g3 = mk([0, 7000], [3000, 7000]);
  ed.modelChange(DO.assign([g3], 'Entrance', 'Third'));
  n0 = ed.changes.length;
  ed.modelChange(DO.acceptPrimary('Entrance'));
  ok(ed.changes.length === n0 + 1, 'accept is one undo step');
  S = sets();
  ok(S.length === 1 && S[0].set === 'Kitchen', 'the set is gone, Kitchen stays', S);
  const mem = DO.membership(W());
  ok(!mem.has(W().productByGuid(gP1)) && W().productByGuid(gP1) !== null, 'primary elements are ordinary and still there');
  ok(W().productByGuid(g3) === null, 'the other option\'s element is deleted');
  ed.undo();
  ok(sets().length === 2 && sets()[0].options.length === 3 && W().productByGuid(g3) !== null && DO.membership(W()).size === 4, 'one Undo brings everything back', [sets().length, DO.membership(W()).size]);

  console.log('== edit mode, rename, remove (MW.286 lane 3)');
  ed.modelChange(DO.addSet('Roof', 'Flat')); ed.modelChange(DO.addOption('Roof', 'Pitched'));
  DO.setEditing('Roof', 'Pitched');
  const gE = mk([0, 8000], [4000, 8000]);
  DO.setEditing();
  const mE = DO.membership(W()).get(W().productByGuid(gE));
  ok(mE && mE.set === 'Roof' && mE.option === 'Pitched', 'a wall drawn while Pitched is edited belongs to it', mE);
  ok(DO.membership(W()).size === DO.readSets(W()).reduce((a, x) => a + x.count, 0), 'only the wall was marked (no storey, no property set)');
  const gAfter = mk([0, 9000], [4000, 9000]);
  ok(!DO.membership(W()).has(W().productByGuid(gAfter)), 'after Stop editing, new walls are ordinary');
  ed.modelChange(DO.renameOption('Roof', 'Pitched', 'Gable'));
  ok(DO.readSets(W()).find((x) => x.set === 'Roof').options.some((o) => o.name === 'Gable' && o.count === 1), 'rename keeps the elements');
  ok(throws(DO.removeOption('Roof', 'Nope')), 'remove of an unknown option is refused');
  ed.modelChange(DO.removeOption('Roof', 'Gable'));
  ok(!DO.membership(W()).has(W().productByGuid(gE)) && W().productByGuid(gE) !== null && DO.readSets(W()).find((x) => x.set === 'Roof').options.length === 1, 'remove: the element goes to the main model');
  ed.modelChange(DO.removeSet('Roof'));
  ok(!DO.readSets(W()).some((x) => x.set === 'Roof'), 'delete set');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
