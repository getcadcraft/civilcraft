/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --cityjson-mass` (MW.966): a CityJSON file with two buildings comes in as masses with their attributes; Develop builds them. */
import fs from 'node:fs';
import path from 'node:path';

export async function cityjsonMassMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const C = await import(path.join(APP, 'cityjson-mass.js'));
  const M = await import(path.join(APP, 'model-site-mass.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const S = await import(path.join(APP, 'model-slabs.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const text = fs.readFileSync(path.join(ROOT, 'tools/bimcraft-test/fixtures/two-buildings.city.json'), 'utf8');
  console.log('== read');
  ok(C.roofKindOf('3100') === 'gable' && C.roofKindOf(1000) === 'flat' && C.roofKindOf('hipped') === 'hip' && C.roofKindOf('Pultdach') === 'shed' && C.roofKindOf('zzz') === '', 'roof types: code list numbers and words');
  const r = C.cityjsonToModel(text, { title: 'two' });
  ok(r.masses === 2 && r.facts.objects === 2, 'two buildings, two masses');
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(r.text));
  const ed = new IfcEditor(WebIFC, engine), W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const masses = M.readMasses(W());
  const a = masses.find((m) => m.name.includes('gabled')), b = masses.find((m) => m.name.includes('plain'));
  ok(masses.length === 2 && a && b, 'both are read as masses');
  ok(a.floors === 2 && Math.abs(a.floorHeight - 3000) < 1 && a.roofKind === 'gable' && a.pitch === 35, 'the gabled one: 2 floors of 3 m to the eaves, gable at 35 degrees (' + a.floors + ', ' + a.floorHeight + ', ' + a.pitch + ')');
  ok(a.attrs?.roofType === '3100' && a.attrs?.function === 'dwelling' && a.attrs?.yearOfConstruction === '1987' && a.attrs?.id === 'gabled', 'attributes kept on the mass');
  ok(b.floors === 3 && b.roofKind === '' && b.pts.length === 4, 'the plain one: 3 floors from storeysAboveGround, no roof stated');
  console.log('== develop');
  ed.modelChange(M.developMass({ guid: a.guid, roof: true }), { label: 'a' });
  let D = S.readDerived(W()), s = OPS.snapshotModel(ed);
  ok(s.walls.length === 8 && D.floors.length === 2 && D.roofs.length === 1 && D.roofs[0].pitch === 35, 'gabled: 8 walls, 2 slabs, the gable roof (' + s.walls.length + ', ' + D.floors.length + ', ' + D.roofs.length + ')');
  ed.modelChange(M.developMass({ guid: b.guid, roof: false }), { label: 'b' });
  D = S.readDerived(W()); s = OPS.snapshotModel(ed);
  ok(s.walls.length === 20 && D.floors.length === 5 && M.readMasses(W()).length === 0, 'plain: 12 more walls and 3 slabs, no masses left (' + s.walls.length + ', ' + D.floors.length + ')');
  ed.undo(); ed.undo();
  ok(M.readMasses(W()).length === 2 && OPS.snapshotModel(ed).walls.length === 0, 'two undos bring both masses back');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
