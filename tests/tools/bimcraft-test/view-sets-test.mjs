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
  console.log(good + ' ok, ' + bad + ' failed');
  return bad;
}
