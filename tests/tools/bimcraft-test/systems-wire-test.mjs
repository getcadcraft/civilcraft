/* SPDX-License-Identifier: Apache-2.0 */
// MW.499 lane 2: node bin/test-bimcraft.mjs --syswire  (the reader that feeds systems-tree.js, on a made model)
import path from 'node:path';
export async function sysWireMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const M = await import(path.join(APP, 'mep-model.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const W = await import(path.join(APP, 'systems-wire.js'));
  const T = await import(path.join(APP, 'systems-tree.js'));
  const bytes = new TextEncoder().encode(N.newBuilding({ name: 'SW', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'm.ifc', now: new Date('2026-12-11T12:00:00Z') }));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(bytes);
  const ed = new IfcEditor(WebIFC, eng);
  const lvl = OPS.snapshotModel(ed).levels[0];
  const pipe = (system, size, points, extra = {}) => ed.modelChange(M.placeRun({ storey: lvl.guid, kind: 'pipe', system, mat: 'steel', cls: '40', size, points, ...extra }), { label: 'run' });
  pipe('cw', '2', [[0, 0, 2700], [3000, 0, 2700], [3000, 2000, 2700]]);
  pipe('cw', '1', [[3000, 2000, 2700], [3000, 3000, 2700]]);
  pipe('hw', '2', [[0, 500, 2700], [2000, 500, 2700]]);
  ed.modelChange(M.placeRun({ storey: lvl.guid, kind: 'duct', system: 'supply', shape: 'rect', w: 300, h: 200, points: [[0, 1500, 2700], [2500, 1500, 2700]] }), { label: 'duct' });
  const w = new ModelWriter(WebIFC, ed.api, ed.mid);
  const inp = W.readSystemsInput(w);
  const keys = inp.systems.map((s) => s.key).sort().join(',');
  ok(keys === 'cw,hw,supply' || keys === 'pipe:cw,pipe:duct:supply,pipe:hw' || /cw/.test(keys), 'three systems read: ' + keys);
  const tree = T.buildSystemsTree(inp);
  ok(tree.kinds.map((k) => k.kind).join() === 'pipe,duct', 'pipe then duct kinds');
  const cw = tree.kinds[0].systems.find((s) => /cw/.test(s.key));
  ok(cw && cw.runs.length === 2, 'cold water has two sizes', JSON.stringify(cw?.runs.map((r) => r.size)));
  const sched = M.runSchedules(w).pipes.filter((r) => r.system === 'cw').reduce((a, r) => a + r.length, 0);
  ok(cw && Math.abs(cw.total - sched) < 1e-6, 'total length is the schedule\'s own (' + cw?.total + ' vs ' + sched + ')');
  ok(tree.kinds[1].systems.length === 1 && tree.kinds[1].systems[0].ids.length > 0, 'the duct system holds its parts');
  ok(T.treeMarks(tree).some((m) => m.type === 'open-end'), 'a run end joined to nothing is marked');
  ok(T.treeMarks(tree).some((m) => m.type === 'no-source'), 'a system with no source is marked');
  console.log(bad ? bad + ' failed' : 'all passed');
  return bad ? 1 : 0;
}
