/* SPDX-License-Identifier: Apache-2.0 */
/** test-analytical-ifc.mjs — the analytical model in the IFC file (0.14 MW.388, lane 3); run by test-analytical.mjs. */
import { pathToFileURL } from 'node:url';
import path from 'node:path';

export async function run({ ok, ROOT, W, AB, FA, FP, r, f0, A0, bl, dl, solveFrame }) {
  const { IfcEditor } = await bl('ifc-edit.js');
  const { IfcModel } = await bl('ifc-model.js');
  const AI = await bl('analytical-ifc.js');
  const { writeIfc } = await dl('ifc.js');
  const { build } = await dl('build.js');
  const { markParts, markFootings } = await dl('marks.js');
  const { bendingSchedule } = await dl('rebar.js');
  const { sampleModel } = await dl('sample.js');
  const st = JSON.parse(JSON.stringify(sampleModel().state || sampleModel()));
  const built = build(st), marks = markParts(built, { perPhase: false });
  marks.footingMark = markFootings(st.footings, { perPhase: false });
  const bytes = new TextEncoder().encode(writeIfc(st, built, marks, bendingSchedule(st.footings), { now: new Date('2026-10-16T00:00:00Z') }));
  const model = new IfcModel(W, new W.IfcAPI());
  await model.load(bytes);
  const ed = new IfcEditor(W, model);
  ok(AI.readAnalyticalIfc(W, ed.api, ed.mid) === null && AI.analyticalIfcInfo(W, ed.api, ed.mid) === null, 'IFC: a file without the records reads none');
  const rr = AB.readFrameElements(W, ed.api, ed.mid);
  const f = AB.frameOfElements(rr.elements, A0);
  ed.modelChange(AI.writeAnalyticalIfc(f), { label: 'analytical' });
  const back = AI.readAnalyticalIfc(W, ed.api, ed.mid);
  ok(!!back && back.model.nodes.length === f.model.nodes.length && back.model.members.length === f.model.members.length && back.model.supports.length === f.model.supports.length, `IFC: written then read gives the same counts (${back?.model.nodes.length} nodes, ${back?.model.members.length} members, ${back?.model.supports.length} supports)`);
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  ok(f.model.nodes.every((n) => { const q = back.model.nodes.find((x) => x.id === n.id); return q && near(q.x, n.x) && near(q.y, n.y) && near(q.z, n.z); }), 'IFC: node positions come back (within 0.001 mm)');
  ok(f.model.members.every((b) => { const q = back.model.members.find((x) => x.id === b.id); return q && q.i === b.i && q.j === b.j && q.rel.i.every((v, k) => v === b.rel.i[k]) && q.rel.j.every((v, k) => v === b.rel.j[k]); }), 'IFC: members keep their ends and releases');
  ok(f.model.supports.every((s) => back.model.supports.some((q) => q.node === s.node && q.fix.every((v, k) => v === s.fix[k]))), 'IFC: supports keep their held degrees of freedom');
  // the same model solves to the same reactions (the loads are the file's own: self weight)
  const fm = { ...f.model, cases: back.model.cases, combos: back.model.combos };
  const s0 = solveFrame(fm), s1 = solveFrame(back.model);
  const R = (sol) => [...sol.results['case:D'].reactions];
  ok(s0.ok && s1.ok && R(s0).every((v, i) => Math.abs(v - R(s1)[i]) <= 1e-6 * (1 + Math.abs(v))), 'IFC: the model read back gives the same reactions');
  // saved, opened fresh
  const saved = ed.save();
  const m2 = new IfcModel(W, new W.IfcAPI());
  await m2.load(saved);
  const ed2 = new IfcEditor(W, m2);
  const txt = new TextDecoder().decode(saved);
  ok(['IFCSTRUCTURALANALYSISMODEL(', 'IFCSTRUCTURALCURVEMEMBER(', 'IFCSTRUCTURALPOINTCONNECTION(', 'IFCBOUNDARYNODECONDITION(', 'IFCRELCONNECTSSTRUCTURALMEMBER(', 'IFCRELASSIGNSTOPRODUCT('].every((k) => txt.includes(k)) && !txt.includes('\n#0='), 'IFC: the saved file has the structural records, boundary conditions and the assignment to the physical elements');
  const again = AI.analyticalIfcInfo(W, ed2.api, ed2.mid);
  ok(again && again.members === f.model.members.length && again.supports === f.model.supports.length, 'IFC: the saved file, opened again, holds the records');
  // writing again replaces, never doubles
  ed.modelChange(AI.writeAnalyticalIfc(f), { label: 'analytical 2' });
  ok(AI.readAnalyticalIfc(W, ed.api, ed.mid).model.members.length === f.model.members.length, 'IFC: writing again replaces the earlier records');
  ed.modelChange(AI.removeAnalyticalIfc(), { label: 'remove' });
  ok(AI.readAnalyticalIfc(W, ed.api, ed.mid) === null, 'IFC: removed, the file holds none');
  ed.undo();
  ok(AI.readAnalyticalIfc(W, ed.api, ed.mid)?.model.members.length === f.model.members.length, 'IFC: Undo brings them back');
}
