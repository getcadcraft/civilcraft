/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-sets-test.mjs — MW.643 named tile arrangements (view-sets.js), DOM-free:
 *   node bin/test-bimcraft.mjs --view-sets
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function viewSetsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const V = await import(path.join(APP, 'view-sets.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  async function load(text) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  console.log('== MW.643 view sets (view-sets.js)');
  const M = await load(N.newBuilding({ name: 'Sets', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-17T12:00:00Z') }));
  const run = (op) => M.ed.modelChange(op, {});
  const tiles = [{ kind: '3d', ref: '', cam: { pos: [1, 2, 3], target: [0, 0, 0] } }, { kind: 'plan', ref: 'g1', cam: { cx: 10, cy: 20, scale: 0.05 } }, { kind: 'section', ref: 'section:abc' }];
  ok(V.readViewSets(M.w()).length === 0, 'a file without sets opens with none');
  run(V.saveViewSet({ name: ' Check ', n: 3, active: 1, tiles }));
  let s = V.readViewSets(M.w());
  ok(s.length === 1 && s[0].name === 'Check' && s[0].n === 3 && s[0].active === 1 && s[0].tiles[1].cam.scale === 0.05 && s[0].tiles[0].cam.pos[2] === 3, 'saved and read back with tiles and zoom', JSON.stringify(s));
  run(V.saveViewSet({ name: 'check', n: 2, tiles: tiles.slice(0, 2) }));
  ok(V.readViewSets(M.w()).length === 1 && V.readViewSets(M.w())[0].n === 2, 'the same name replaces the set');
  run(V.saveViewSet({ name: 'Other', n: 3, tiles }));
  const [a, b] = V.readViewSets(M.w());
  run(V.setOpenWith(a.id, 'sheet')); run(V.setOpenWith(b.id, 'sheet'));
  ok(V.readViewSets(M.w()).map((x) => x.openWith).join() === ',sheet', 'one set opens with sheets');
  run(V.renameViewSet(a.id, 'Renamed'));
  ok(V.readViewSets(M.w())[0].name === 'Renamed', 'rename');
  let why = null; try { run(V.renameViewSet(a.id, 'other')); } catch (e) { why = e.key; }
  ok(why === 'model.err.vset.name', 'a taken name is refused', String(why));
  // saved file, opened again
  const out = M.ed.save();
  const M2 = await load(new TextDecoder().decode(out));
  ok(V.readViewSets(M2.w()).map((x) => x.name).join() === 'Renamed,Other', 'the sets are in the saved file', JSON.stringify(V.readViewSets(M2.w())));
  const r = V.resolveSet(V.readViewSets(M2.w())[1], (kind) => kind === 'plan');
  ok(r.skipped === 1 && r.set.tiles.map((x) => x.kind).join() === '3d,plan,empty', 'an unknown view in a set is skipped and counted', JSON.stringify(r));
  run(V.deleteViewSet(a.id));
  ok(V.readViewSets(M.w()).length === 1, 'delete');
  const c = V.cleanSets([{ id: 'set-1', name: 'x', n: 9, active: 7, openWith: 'boom', tiles: [{ kind: '3d' }, { kind: '3d' }, { kind: 'nope', ref: 'z' }] }, { id: 'bad', name: 'y' }, { id: 'set-2', name: '  ' }]);
  ok(c.length === 1 && c[0].n === 2 && c[0].active === 0 && c[0].openWith === '' && c[0].tiles.map((x) => x.kind).join() === '3d,empty', 'untrusted sets are cleaned; one 3D tile only', JSON.stringify(c));

  console.log('== MW.1100 ready-made sets that follow the view');
  ok(V.OPEN_WITH.includes('plan') && V.OPEN_WITH.includes('section'), 'Open with gains plan and section');
  const two = V.cleanSets([{ id: 'set-1', name: 'a', openWith: 'section', tiles: [] }, { id: 'set-2', name: 'b', openWith: 'section', tiles: [] }, { id: 'set-3', name: 'c', openWith: 'plan', tiles: [] }]);
  ok(two.map((x) => x.openWith).join() === 'section,,plan', 'one set for each of the new values', two.map((x) => x.openWith).join());
  ok(V.READY_SETS.map((x) => x.id).join() === 'ready-plan,ready-section,ready-sheet,ready-3d' && V.READY_SETS.map((x) => x.openWith).join() === 'plan,section,sheet,3d', 'four ready sets with fixed ids');
  ok(V.READY_SETS.every((x) => x.tiles.length === x.n && x.tiles.filter((t) => t.kind === '3d').length === 1), 'each has its tiles and exactly one 3D tile');
  const ctx = { level: 'L-use', levelOf: (o) => (o.ref === 'section:s1' ? 'L-line' : null), name: (k) => 'N:' + k };
  const fp = V.fillReady(V.READY_SETS[0], { kind: 'plan', ref: 'L2' }, ctx);
  ok(fp.n === 2 && fp.tiles.map((x) => x.kind + ':' + x.ref).join() === 'plan:L2,3d:' && fp.active === 0 && fp.name === 'N:tiles.vs.ready.plan', 'plan set: the plan opened beside 3D', JSON.stringify(fp));
  ok(V.fillReady(V.READY_SETS[0], { kind: 'rcp', ref: 'L2' }, ctx).tiles[0].kind === 'rcp', 'a ceiling plan stays a ceiling plan');
  const fs1 = V.fillReady(V.READY_SETS[1], { kind: 'section', ref: 'section:s1' }, ctx);
  ok(fs1.n === 3 && fs1.tiles.map((x) => x.kind + ':' + x.ref).join() === 'section:section:s1,plan:L-line,3d:', 'section set: the section, the plan of the level its line is on, 3D', JSON.stringify(fs1));
  const fs2 = V.fillReady(V.READY_SETS[1], { kind: 'elevation', ref: 'elevation:north' }, ctx);
  ok(fs2.tiles[0].kind === 'elevation' && fs2.tiles[1].ref === 'L-use', 'an elevation: the level in use when no line says');
  const fh = V.fillReady(V.READY_SETS[2], { kind: 'sheet', ref: 'sheet-1' }, ctx);
  ok(fh.tiles.map((x) => x.kind + ':' + x.ref).join() === 'sheet:sheet-1,3d:', 'sheet set: the sheet beside 3D');
  const f3 = V.fillReady(V.READY_SETS[3], null, ctx);
  ok(f3.tiles.map((x) => x.kind + ':' + x.ref).join() === '3d:,plan:L-use' && f3.active === 0, '3D set: 3D with the plan of the level in use');
  ok(V.fillReady(V.READY_SETS[1], null, { level: '' }).tiles.every((x) => x.kind === '3d' || x.kind === 'empty'), 'nothing to fill: empty tiles, no failure');
  const own = [{ id: 'set-1', name: 'Mine', openWith: 'section', n: 2, active: 0, tiles: [] }];
  ok(V.followFor('section', [], false) === null && V.followFor('plan', own, false) === null && V.followFor('sheet', [], false) === null && V.followFor('3d', [], false) === null, 'switch off, no own set: none for every kind');
  ok(V.followFor('plan', [], true).id === 'ready-plan' && V.followFor('rcp', [], true).id === 'ready-plan' && V.followFor('section', [], true).id === 'ready-section' && V.followFor('elevation', [], true).id === 'ready-section' && V.followFor('sheet', [], true).id === 'ready-sheet' && V.followFor('3d', [], true).id === 'ready-3d', 'switch on: the ready set for every kind');
  ok(V.followFor('section', own, true).id === 'set-1' && V.followFor('elevation', own, false).id === 'set-1', 'an own set marked for sections wins, with the switch on or off');
  ok(V.followFor('plan', own, true).id === 'ready-plan' && V.followFor('nonsense', own, true) === null, 'the other kinds still follow; an unknown kind gives none');
  ok(V.readFollow(M.w()) === false, 'an older file has the switch off');
  run(V.setFollow(true));
  ok(V.readFollow(M.w()) === true, 'the switch is on');
  ok(V.readViewSets(M.w()).every((x) => /^set-\d+$/.test(x.id)), 'the switch is not a set');
  run(V.saveViewSet({ name: 'After', n: 2, tiles: tiles.slice(0, 2) }));
  ok(V.readViewSets(M.w()).some((x) => x.name === 'After') && V.readFollow(M.w()), 'saving a set keeps the switch');
  run(V.setOpenWith(V.readViewSets(M.w()).find((x) => x.name === 'After').id, 'section'));
  ok(V.readViewSets(M.w()).find((x) => x.name === 'After').openWith === 'section', 'a set can open with sections');
  const M3 = await load(new TextDecoder().decode(M.ed.save()));
  ok(V.readFollow(M3.w()) === true && V.readViewSets(M3.w()).find((x) => x.name === 'After')?.openWith === 'section', 'the switch and the choice are in the saved file');
  run(V.setFollow(false));
  ok(V.readFollow(M.w()) === false, 'the switch can go off again');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad;
}
