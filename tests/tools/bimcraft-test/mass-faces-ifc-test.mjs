/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mass-faces-ifc-test.mjs: pushed and pulled faces written to IFC and read back (0.14 MW.594 lane 2), DOM-free:
 *   node bin/test-bimcraft.mjs --massfaces
 * A 20 x 10 m bar of 3 floors of 3 m on a site with building lines; the brief's four steps as model calls.
 */
import path from 'node:path';

export async function massFacesMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MS = await import(path.join(APP, 'model-site.js'));
  const SC = await import(path.join(APP, 'model-site-constraints.js'));
  const MO = await import(path.join(APP, 'mass-options.js'));
  const F = await import(path.join(APP, 'mass-faces.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { t } = await import(path.join(APP, 'i18n.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Faces', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'mf.ifc', now: new Date('2026-11-11T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const bar = () => MO.readOptionSets(W())[0].options[0];
  const probs = () => SC.siteProblems(W(), { t, levelName: () => '', extra: MO.optionFootprints(W(), (o) => 'Massing option ' + o.option) });
  ed.modelChange(MS.setSiteOutline({ storey: L1.guid, points: [[0, 0], [40000, 0], [40000, 30000], [0, 30000]] }));
  ed.modelChange(SC.setSetbacks({ setbacks: [5000, 2000, 2000, 2000] }));
  ed.modelChange(MO.addMassOption({ set: 'A', name: 'Bar', pts: [[5000, 6000], [25000, 6000], [25000, 16000], [5000, 16000]], floors: 3, floorHeight: 3000 }));
  const guid = bar().guid;
  ok(near(bar().gross_m2, 600) && near(bar().volume_m3, 1800), 'start: 600 m2 gross, 1800 m3');

  console.log('== 1. roof up 3 m');
  ed.modelChange(MO.reshapeOption(guid, F.moveFace(MO.solidOf(bar()), 'top', 3000)));
  let b = bar();
  ok(near(b.height, 12000) && b.floors === 4 && near(b.gross_m2, 800) && near(b.volume_m3, 2400) && b.spaces === 4, 'height 12000, 4 floors, 800 m2, 2400 m3, 4 floor spaces', [b.height, b.floors, b.gross_m2, b.volume_m3, b.spaces]);

  console.log('== 2. side face out 2 m');
  ed.modelChange(MO.reshapeOption(guid, F.moveFace(MO.solidOf(bar()), 1, 2000)));
  b = bar();
  ok(near(b.footprint_m2, 220) && near(Math.max(...b.pts.map((p) => p[0])), 27000, 1) && near(b.volume_m3, 2640), 'footprint 220 m2, east wall at x 27000, 2640 m3', [b.footprint_m2, b.volume_m3]);
  ok(probs().length === 0, 'inside the building line: no warning');
  const far = F.moveFace(MO.solidOf(bar()), 1, 12000);
  ed.modelChange(MO.reshapeOption(guid, far));
  ok(probs().length >= 1, 'pushed past the building line (x 39000 > 38000): the check warns at once', probs().map((p) => p.code));
  ed.undo();

  console.log('== 3. a bay: 5 m wide, 6 m high, 4 m out of the north face');
  ed.modelChange(MO.reshapeOption(guid, F.pullBlock(MO.solidOf(bar()), 2, { u0: 5000, u1: 10000, v0: 0, v1: 6000 }, 4000)));
  b = bar();
  ok(b.solid && b.solid.length === 2 && near(b.volume_m3, 2640 + 5 * 4 * 6), 'two bodies; volume adds 120 m3', [b.solid?.length, b.volume_m3]);
  ok(b.floors === 4 && near(b.height, 12000), 'floors and height stay');
  const bytes = ed.save();

  console.log('== 4. undo, and the file read again');
  const ed2 = await boot(bytes);
  const r = MO.readOptionSets(new ModelWriter(WebIFC, ed2.api, ed2.mid))[0].options[0];
  ok(r.solid && r.solid.length === 2 && near(r.volume_m3, b.volume_m3) && near(r.gross_m2, b.gross_m2), 'saved and reopened: the same two bodies and numbers', [r.solid?.length, r.volume_m3]);
  const out = new TextDecoder().decode(bytes);
  ok(/IFCFACETEDBREP/i.test(out), 'the IFC carries a faceted BREP for the pulled block');
  ed.undo(); ed.undo(); ed.undo();   // bay, side, roof: one step each
  b = bar();
  ok(!b.solid && near(b.height, 9000) && near(b.footprint_m2, 200) && near(b.volume_m3, 1800) && b.floors === 3 && b.spaces === 3, 'three undos: 9000 high, 200 m2, 1800 m3, 3 floors', [b.height, b.footprint_m2, b.volume_m3, b.floors]);
  ok(/IFCEXTRUDEDAREASOLID/i.test(new TextDecoder().decode(ed.save())), 'back to a swept solid');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
