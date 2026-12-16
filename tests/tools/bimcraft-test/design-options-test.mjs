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

  console.log('== tags, dimensions, notes and detail lines made while editing (MW.286 lane 4, part 3)');
  const PA = await import(path.join(APP, 'plan-annos.js'));
  const WD = await import(path.join(APP, 'wall-dimensions.js'));
  const DR = await import(path.join(APP, 'drafting.js'));
  ed.modelChange(DO.addSet('View', 'Plain')); ed.modelChange(DO.addOption('View', 'Noted'));
  const lv = L1(), vkey = 'plan:' + lv.guid;
  const note = (text) => PA.savePlanAnno({ kind: 'text', p: [0, 0], text, view: vkey, level: lv.guid });
  ed.modelChange(note('before'));
  DO.setEditing('View', 'Noted');
  const wv = mk([0, 13000], [4000, 13000]), wv2 = mk([0, 15000], [4000, 15000]);
  ed.modelChange(note('during'));
  ed.modelChange(WD.saveWallDimension({ refs: [{ wall: wv, reference: 'center', station: 0.5 }, { wall: wv2, reference: 'center', station: 0.5 }], axis: 'aligned', view: vkey, level: lv.guid }));
  ed.modelChange(DR.addDrafting({ kind: 'lines', pts: [[0, 0], [1000, 0]], view: vkey, level: lv.guid }));
  const before = PA.readPlanAnnos(W()).find((a) => a.text === 'before');
  ed.modelChange(PA.savePlanAnno({ ...before, kind: 'text', p: before.p, text: 'before, edited', view: vkey, level: lv.guid }));
  DO.setEditing();
  const annos = PA.readPlanAnnos(W()), dims = WD.readWallDimensions(W()), drafts = DR.readDrafting(W());
  const optOfG = (g) => DO.membership(W()).get(W().productByGuid(g))?.option || '';
  ok(optOfG(annos.find((a) => a.text === 'during')?.guid) === 'Noted', 'a note written while editing belongs to the option');
  ok(dims.length === 1 && optOfG(dims[0].guid) === 'Noted', 'a wall dimension does too', dims.length);
  ok(drafts.length === 1 && optOfG(drafts[0].guid) === 'Noted', 'a detail line does too', drafts.length);
  ok(optOfG(before.guid) === '', 'an older note edited meanwhile stays in the main model');
  const gone = DO.hiddenFor(W(), {});
  ok(DO.itemHidden(annos.find((a) => a.text === 'during'), gone) && DO.itemHidden(dims[0], gone) && DO.itemHidden(drafts[0], gone), 'the primary view leaves all three out');
  ok(!DO.itemHidden(annos.find((a) => a.text === 'before, edited'), gone), 'and keeps the main one');
  ok(DO.itemHidden({ guid: 'x', refs: [{ k: 'w', wall: wv }] }, gone) && DO.itemHidden({ guid: 'y', ref: { k: 'w', wall: wv } }, gone), 'a tag or dimension on a hidden element is left out');
  const shown = DO.hiddenFor(W(), { View: 'Noted' });
  ok(!DO.itemHidden(dims[0], shown) && !DO.itemHidden(drafts[0], shown), 'the view set to the option draws them');
  ed.modelChange(DO.removeSet('View'));

  console.log('== rooms, joins and picking beside a hidden option (MW.286 lane 4, part 4)');
  const SL = await import(path.join(APP, 'model-slabs.js'));
  ed.modelChange(DO.addSet('Plan', 'Open')); ed.modelChange(DO.addOption('Plan', 'Split'));
  for (const [a, b] of [[[20000, 0], [28000, 0]], [[28000, 0], [28000, 5000]], [[28000, 5000], [20000, 5000]], [[20000, 5000], [20000, 0]]]) mk(a, b);
  const roomsNow = () => SL.storeyLoops(W(), W().byGuid(L1().guid)).rooms.filter((r) => r.centroid[0] > 19000).length;
  ok(roomsNow() === 1, 'one room in the four main walls', roomsNow());
  const mid = mk([24000, 0], [24000, 5000]);
  ok(roomsNow() === 2, 'a main-model wall across makes two', roomsNow());
  ed.modelChange(DO.assign([mid], 'Plan', 'Split'));
  ok(roomsNow() === 1, 'the same wall in an option that is not primary bounds no room', roomsNow());
  ed.modelChange(DO.setPrimary('Plan', 'Split'));
  ok(roomsNow() === 2, 'made primary, it does', roomsNow());
  ed.modelChange(DO.removeSet('Plan'));

  console.log('== sections and elevations: each view keeps its own choice (MW.286 lane 4, part 1)');
  const PV = await import(path.join(APP, 'projected-views.js'));
  const VC = await import(path.join(APP, 'view-copies.js'));
  ed.modelChange(DO.addSet('Side', 'None')); ed.modelChange(DO.addOption('Side', 'Lean-to'));
  const gS = mk([0, 11000], [4000, 11000]);
  ed.modelChange(DO.assign([gS], 'Side', 'Lean-to'));
  ok(!('designChoice' in PV.readProjectedView(W(), 'elevation:north')), 'a view with no choice carries none');
  ed.modelChange(PV.setProjectedView('elevation:north', { designChoice: { Side: 'Lean-to' } }));
  ok(PV.readProjectedView(W(), 'elevation:north').designChoice?.Side === 'Lean-to' && !PV.readProjectedView(W(), 'elevation:south').designChoice, 'north keeps Side = Lean-to, south keeps the primary');
  ed.modelChange(PV.setProjectedView('elevation:north', { scale: 100 }));
  ok(PV.readProjectedView(W(), 'elevation:north').designChoice?.Side === 'Lean-to', 'another change to the view keeps the choice');
  const hidS = (key) => DO.viewHidden(W(), PV.readProjectedView(W(), key).designChoice);
  ok(!hidS('elevation:north').has(gS) && hidS('elevation:south').has(gS), 'the wall is in the north elevation and left out of the south one');
  const id = W().productByGuid(gS), model = DO.withoutHidden({ walls: [{ id, guid: gS }, { id: -1, guid: 'm' }], openings: [{ guid: 'o', wall: id }, { guid: 'p', wall: -1 }] }, hidS('elevation:south'));
  ok(model.walls.length === 1 && model.openings.length === 1 && model.openings[0].guid === 'p', 'a hidden wall goes with what it carries', model);
  ok(DO.hiddenInModel(W(), hidS('elevation:south'), 1000).has(1000 + id), 'element keys of the hidden set');
  DO.setEditing('Side', 'Lean-to');
  ok(!hidS('elevation:south').has(gS), 'the option being edited is shown');
  DO.setEditing();
  ed.modelChange(VC.duplicateView({ of: 'elevation:north', mode: 'own', name: 'North lean-to' }));
  const cp = VC.readCopies(W()).find((c) => c.name === 'North lean-to');
  ok(cp?.range?.designChoice?.Side === 'Lean-to', 'an own copy starts with its source\'s choice and keeps it', cp?.range);
  ed.modelChange(PV.setProjectedView('elevation:north', { designChoice: {} }));
  ok(!PV.readProjectedView(W(), 'elevation:north').designChoice, 'back to the primary: no field');
  console.log('== the 3D view: saved views keep the choice, hidden elements leave the viewer (MW.286 lane 4, part 2)');
  const VB = await import(path.join(APP, 'views-bim.js'));
  const { Visibility, HIDDEN, SOLID } = await import(path.join(APP, 'ifc-vis.js'));
  const cam = { pos: [1, 2, 3], dir: [0, 1, 0], fov: 45 };
  ed.modelChange(VB.writeViewsOp({ views: [{ name: 'Porch side', ...cam, designChoice: { Side: 'Lean-to' } }, { name: 'As primary', ...cam }] }));
  const sv = VB.readViews(ed.api, ed.mid).views;
  ok(sv.find((v) => v.name === 'Porch side')?.designChoice?.Side === 'Lean-to' && !sv.find((v) => v.name === 'As primary')?.designChoice, 'a saved 3D view keeps its choice, another keeps none', sv);
  const vis = new Visibility();
  ok(vis.setOptions([5]) === true && vis.setOptions([5]) === false && !vis.plain && vis.state(5) === HIDDEN && vis.state(6) === SOLID, 'viewer: the option elements are hidden');
  vis.isolate([5]);
  ok(vis.state(5) === HIDDEN, 'Isolate does not bring back an option that is not shown');
  vis.showAll();
  ok(vis.state(5) === HIDDEN, 'Show all does not either');
  vis.setOptions([]);
  ok(vis.plain && vis.state(5) === SOLID, 'no options hidden: plain again');

  ed.modelChange(DO.removeSet('Side'));

  console.log('== duplicate an option');
  {
    const DC = await import(path.join(APP, 'design-option-copy.js'));
    const MO = await import(path.join(APP, 'model-openings.js'));
    ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Dup', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'dup.ifc', now: new Date('2026-12-14T12:00:00Z') })));
    // a room of main walls, so a floor can stand in it
    for (const [a, b] of [[[0, 0], [8000, 0]], [[8000, 0], [8000, 6000]], [[8000, 6000], [0, 6000]], [[0, 6000], [0, 0]]]) mk(a, b);
    ed.modelChange(DO.addSet('Entrance', 'Canopy'));
    DO.setEditing('Entrance', 'Canopy');
    const c1 = mk([2000, -2000], [6000, -2000]), c2 = mk([6000, -2000], [6000, -400]);
    let door; ed.modelChange(OPS.placeOpening({ wall: c1, typeKey: 'door-single', offset: 1500, width: 900, height: 2100 }));
    door = MO.readOpenings(W()).find((o) => o.wallGuid === c1)?.guid;
    let slab; ed.modelChange(OPS.op((w) => { slab = SL.addFloor(w, { storey: w.byGuid(L1().guid), seed: [4000, 3000] }).guid; return { id: 0, ids: [] }; }));
    const lv = L1(), vkey = 'plan:' + lv.guid;
    ed.modelChange(WD.saveWallDimension({ refs: [{ wall: c1, reference: 'center', station: 0.5 }, { wall: door ? c1 : c2, reference: 'exterior', station: 0.2 }], axis: 'aligned', view: vkey, level: lv.guid }));
    ed.modelChange(PA.savePlanAnno({ kind: 'text', p: [3000, -3000], text: 'canopy', view: vkey, level: lv.guid }));
    DO.setEditing();
    const geom = () => JSON.stringify(MW.readWalls(W()).filter((x) => x.guid === c1 || x.guid === c2).map((x) => [x.guid, x.a, x.b]).sort());
    const inOpt = (o) => DO.guidsOf(W(), 'Entrance', o);
    const n1 = inOpt('Canopy').length, before = geom(), total = () => W().api.GetLineIDsWithType(W().mid, WebIFC.IFCWALL).size();
    ok(n1 >= 7 && !!door && !!slab, 'Canopy holds walls, door, slab, dimension and note', n1);
    ok(DC.copyName(['Canopy'], 'Canopy') === 'Canopy 2' && DC.copyName(['Canopy', 'Canopy 2'], 'Canopy') === 'Canopy 3', 'the offered name is the source with a number');
    const walls0 = total(), ch = ed.changes.length;
    const r = ed.modelChange(DC.duplicateOption('Entrance', 'Canopy', 'Porch'));
    ok(ed.changes.length === ch + 1, 'duplicate is one undo step');
    ok(inOpt('Porch').length === n1 && r.copied === n1 && r.left.length === 0, 'Porch holds as many elements as Canopy', { porch: inOpt('Porch').length, canopy: n1, left: r.left });
    ok(inOpt('Canopy').length === n1 && geom() === before, 'Canopy is as it was');
    ok(inOpt('Porch').every((g) => !inOpt('Canopy').includes(g)), 'every copy has a new GlobalId');
    const pw = MW.readWalls(W()).filter((x) => inOpt('Porch').includes(x.guid));
    ok(pw.length === 2 && pw.every((x) => MW.readWalls(W()).some((y) => y.guid !== x.guid && inOpt('Canopy').includes(y.guid) && Math.hypot(y.a[0] - x.a[0], y.a[1] - x.a[1]) < 0.01 && Math.hypot(y.b[0] - x.b[0], y.b[1] - x.b[1]) < 0.01)), 'the copied walls stand where the originals do');
    ok(MO.readOpenings(W()).filter((o) => pw.some((x) => x.guid === o.wallGuid)).length === 1, 'the door went with its copied wall');
    ok(SL.readDerived(W()).floors.filter((x) => inOpt('Porch').includes(x.guid)).length === 1, 'the slab was copied');
    const dims = WD.readWallDimensions(W());
    ok(dims.length === 2 && dims.some((d) => inOpt('Porch').includes(d.guid) && d.refs.every((x) => inOpt('Porch').includes(x.wall)) && !d.issue), 'the copied dimension measures the copied walls', dims.map((d) => d.refs));
    ok(PA.readPlanAnnos(W()).filter((a) => a.text === 'canopy').length === 2, 'the note was copied');
    const porchC1 = pw.find((x) => Math.abs(x.a[1] - x.b[1]) < 1).guid;
    ed.modelChange(OPS.changeWall(porchC1, { a: [2000, -3000], b: [6000, -3000] }));
    ok(geom() === before, 'a wall moved in Porch: the Canopy walls are unchanged', geom());
    ed.modelChange(OPS.changeWall(c1, { a: [2000, -1500], b: [6000, -1500] }));
    ok(MW.readWalls(W()).find((x) => x.guid === porchC1).a[1] === -3000, 'and the other way round');
    ed.undo(); ed.undo(); ed.undo();
    ok(inOpt('Porch').length === 0 && DO.readSets(W())[0].options.length === 1 && total() === walls0 && geom() === before, 'one Undo removes Porch and its copies', [inOpt('Porch').length, total(), walls0]);
    ed.redo();
    ok(inOpt('Porch').length === n1, 'Redo makes them again');
    const again = await boot(ed.save()); ed = again;
    const S2 = DO.readSets(W())[0];
    ok(S2.options.map((o) => o.name + ':' + o.count).join() === 'Canopy:' + n1 + ',Porch:' + n1, 'saved and reopened: both options with their members', S2);
    // a source that is not primary, with a slab; and an element of another program (the element paste)
    let chair; ed.modelChange(OPS.op((w) => { const sl = w.api.GetLine(w.mid, w.byGuid(L1().guid), false); const g = w.guid(); chair = g.value ?? g; const id = w.make('IFCFURNISHINGELEMENT', g, w.ownerHistory(), w.L('Chair'), null, null, w.H(w.placeAt(sl.ObjectPlacement.value, 3000, -1000, 0, 0)), null, null); w.contain(id, w.byGuid(L1().guid)); return { id, ids: [id] }; }));
    ed.modelChange(DO.assign([chair], 'Entrance', 'Porch'));
    const nP = inOpt('Porch').length, r2 = ed.modelChange(DC.duplicateOption('Entrance', 'Porch', 'Porch 2'));
    ok(r2.copied === nP && inOpt('Porch').length === nP && r2.left.length === 0, 'a non-primary option duplicates whole, its slab and another program\'s element too', [r2.copied, nP, r2.left]);
    ok(inOpt('Porch 2').filter((g) => g !== chair && W().api.GetLine(W().mid, W().productByGuid(g)).Name?.value === 'Chair').length === 1, 'the element paste made the other element again');
    ed.undo(); ed.undo(); ed.undo();
    ed.modelChange(DO.addOption('Entrance', 'Empty'));
    const rE = ed.modelChange(DC.duplicateOption('Entrance', 'Empty', 'Empty 2'));
    ok(rE.copied === 0 && DO.readSets(W())[0].options.some((o) => o.name === 'Empty 2' && o.count === 0), 'an empty option duplicates as an empty option');
    ok(throws(DC.duplicateOption('Entrance', 'Canopy', 'Porch')) && throws(DC.duplicateOption('Entrance', 'Canopy', ' ')) && throws(DC.duplicateOption('Entrance', 'Nope', 'x')), 'a used name, no name and an unknown option are refused');
    for (let i = 0; DO.readSets(W())[0].options.length < DO.LIMITS.options; i++) ed.modelChange(DO.addOption('Entrance', 'o' + i));
    let key = ''; try { ed.modelChange(DC.duplicateOption('Entrance', 'Canopy', 'One more')); } catch (e) { key = e.key; }
    ok(key === 'model.err.do.maxoptions', 'past the option limit: refused in words', key);
  }

  // MW.286: the floor quantities leave out a drawn floor held by an option that is not primary
  console.log('== quantities: the floors schedule follows the primary option');
  {
    const SD = await import(path.join(APP, 'schedule-data.js')), FL = await import(path.join(APP, 'model-floors.js'));
    ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Do2', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'do2.ifc', now: new Date('2026-12-09T12:00:00Z') })));
    const lv = L1();
    const floorAt = (x0) => { let g; ed.modelChange(OPS.op((w) => { const r = FL.writeDrawnFloor(w, { storey: lv.guid, points: [[x0, 0], [x0 + 3000, 0], [x0 + 3000, 3000], [x0, 3000]], kind: 'concrete' }); g = [...r.made.keys()][0]; return r; })); return g; };
    const gMainFloor = floorAt(0), gPorchFloor = floorAt(5000);
    const count = () => (SD.modelSchedules(ed, { units: 'mm', t: (k) => k }).all.floors?.nums || []).length;
    ok(count() === 2, 'with no options both drawn floors are listed', count());
    ed.modelChange(DO.addSet('Entrance', 'Canopy')); ed.modelChange(DO.addOption('Entrance', 'Porch'));
    ed.modelChange(DO.assign([gPorchFloor], 'Entrance', 'Porch'));
    ok(count() === 1, 'the floor held by Porch is left out while Canopy is primary', count());
    ed.modelChange(DO.setPrimary('Entrance', 'Porch'));
    ok(count() === 2, 'with Porch primary the floor is back beside the main one', count());
    ed.modelChange(DO.toMain([gPorchFloor]));
    ok(count() === 2, 'Move to main model lists it again', count());
    void gMainFloor;
  }

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
