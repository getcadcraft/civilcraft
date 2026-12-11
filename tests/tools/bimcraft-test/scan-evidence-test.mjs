/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --scan-evidence` (MW.591): evidence figures on a synthetic slice, the out-of-date rule, the property set round trip through a saved IFC. */
import path from 'node:path';
export async function scanEvidenceMode({ APP, WebIFC, IfcModel, quiet }) {
  const EV = await import(path.join(APP, 'scan-evidence.js'));
  const SB = await import(path.join(APP, 'scan-build.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  let good = 0, bad = 0;
  const ok = (c, l) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
  // a 4000 mm wall along x, 150 thick, centre y=0; faces at y=+-75; points on the south face for the first 3000 mm, 10 mm off
  const pts = []; for (let x = 0; x <= 3000; x += 20) pts.push(x, -75 + 10);
  for (let x = 3000; x < 4000; x += 20) pts.push(x, 500);   // far from the wall: not evidence
  const xy = Float64Array.from(pts), n = pts.length / 2;
  const wall = { a: [0, 0], b: [4000, 0], thickness: 150 };
  const e = EV.evidenceFor(xy, n, wall, { tol: 50, source: { kind: 'scan', file: 't.las' }, at: '2026-12-10' });
  ok(e.points === 151, 'points within tolerance: ' + e.points);
  ok(Math.abs(e.coverage - 0.75) < 0.03, 'coverage ' + e.coverage + ' (3000 of 4000 mm)');
  ok(Math.abs(e.meanMm - 10) < 0.2 && Math.abs(e.maxMm - 10) < 0.2, 'mean ' + e.meanMm + ' max ' + e.maxMm + ' mm (10 made)');
  ok(EV.band(e, wall) === 'weak', 'coverage below 0.8: weak');
  ok(EV.band(e, { ...wall, a: [0, 100], b: [4000, 100] }) === 'stale', 'wall moved 100 mm: out of date');
  ok(EV.band(null) === 'none' && EV.band(EV.evidenceFor(xy, 0, wall)) === 'none', 'no figures or no points: none');
  const rep = EV.report([{ guid: 'g1', name: 'good', rec: { ...e, coverage: 1, maxMm: 5 }, wall }, { guid: 'g2', name: 'weak', rec: e, wall }, { guid: 'g3', name: 'none', rec: null }]);
  ok(rep.map((x) => x.guid).join() === 'g3,g2,g1', 'report weakest first: ' + rep.map((x) => x.band));
  ok(EV.csv([{ guid: 'g2', name: '=cmd', rec: e, wall }]).split('\r\n')[1].startsWith("g2,'=cmd,weak,151,"), 'CSV carries the figures, a formula start is neutralised');
  const back = EV.fromRows(Object.fromEntries(EV.rows(e).map(([k, , v]) => [k, v])));
  ok(back.coverage === e.coverage && back.maxMm === e.maxMm && back.geom === e.geom && back.source.file === 't.las', 'rows → fromRows keeps the figures');
  // through BimCraft and a saved IFC
  const text = N.newBuilding({ name: 'E', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'e.ifc', now: new Date('2026-12-10T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const [A, B] = OPS.snapshotModel(ed).levels.map((l) => l.guid);
  const res = ed.modelChange(SB.scanChange([{ kind: 'wall', id: 'w1', a: [0, 0], b: [4000, 0], evidence: e }, { kind: 'wall', id: 'w2', a: [0, 3000], b: [4000, 3000] }], { storey: A, topLevel: B }));
  const ids = (res?.ids) || [];
  const bytes = ed.save();
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
  let found = 0, rec = null;
  for (let id = 1; id < 3000; id++) { try { const ps = w2.readPset(id, EV.EVIDENCE_PSET); if (ps) { found++; rec = EV.fromRows(ps); } } catch (x) { /* not an element */ } }
  ok(found === 1 && rec && rec.coverage === e.coverage && rec.maxMm === 10 && rec.points === 151, 'saved and reopened: CadCraft_Evidence is on the wall (' + (rec ? rec.coverage + ' / ' + rec.points : 'missing') + ')');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
