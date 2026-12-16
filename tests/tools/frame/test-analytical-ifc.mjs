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

  // ---- 0.15 MW.634: load cases, combinations, springs, slabs and walls ----
  const { cleanFrame } = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/frame/frame-model.js')).href);
  const mat = { id: 'g1', name: 'Steel', E: 200000, G: 77000, rho: 7850 }, con = { id: 'g2', name: 'Concrete', E: 30000, G: 12500, rho: 2400 };
  const sec = { id: 's1', name: 'S', A: 1e4, Iy: 1e8, Iz: 1e8, J: 1e6 };
  const rigid = [false, false, false, false, false, false];
  const nodes = [['a', 0, 0, 0], ['b', 6000, 0, 0], ['c', 6000, 4000, 0], ['d', 0, 4000, 0], ['e', 0, 0, 3000], ['f', 6000, 0, 3000], ['g', 6000, 4000, 3000]].map(([id, x, y, z]) => ({ id, x, y, z }));
  const fm2 = cleanFrame({ format: 'cadcraft-frame', version: 1, name: 'T', nodes, materials: [mat, con], sections: [sec],
    members: [{ id: 'B1', i: 'e', j: 'f', section: 's1', material: 'g1', rel: { i: rigid, j: rigid } }, { id: 'B2', i: 'f', j: 'g', section: 's1', material: 'g1', rel: { i: rigid, j: rigid } }, { id: 'C1', i: 'a', j: 'e', section: 's1', material: 'g1', rel: { i: rigid, j: rigid } }, { id: 'C2', i: 'b', j: 'f', section: 's1', material: 'g1', rel: { i: rigid, j: rigid } }],
    supports: [{ node: 'a', fix: [true, true, true, true, true, true] }, { node: 'b', fix: [true, true, false, false, false, false], k: [0, 0, 5000, 0, 2e9, 0] }, { node: 'g', fix: [false, false, true, false, false, false] }],
    plates: [{ id: 'P1', nodes: ['a', 'b', 'c', 'd'], t: 200, material: 'g2', from: { app: 'ifc', ref: 'slabguid' } }, { id: 'P2', nodes: ['a', 'b', 'f', 'e'], t: 150, material: 'g2' }],
    cases: [{ id: 'D', name: 'Dead', kind: 'dead', selfWeight: 1, loads: [{ type: 'node', node: 'e', F: [1000, 0, -2000, 0, 3e6, 0] }, { type: 'udl', member: 'B1', dir: 'Z', w: -5 }] },
      { id: 'L', name: 'Live', kind: 'live', selfWeight: 0, loads: [{ type: 'udl', member: 'B1', dir: 'Z', w: -3, w2: -6, a: 1000, b: 4000 }, { type: 'point', member: 'B1', dir: 'Z', P: -12000, a: 2500 }, { type: 'udl', member: 'B2', dir: 'y', w: 2 }, { type: 'area', plate: 'P1', dir: 'Z', p: -0.003 }, { type: 'area', plate: 'P2', dir: 'n', p: 0.001 }, { type: 'area', plate: 'P2', dir: 'X', p: 0.0005 }] }],
    combos: [{ id: 'C1', name: '1.2D + 1.6L', factors: [{ case: 'D', f: 1.2 }, { case: 'L', f: 1.6 }] }] }).model;
  const frame1 = { model: fm2 };
  const wop = AI.writeAnalyticalIfc(frame1);
  ed.modelChange(wop, { label: 'analytical full' });
  ok(wop.leftOut.length === 0, 'IFC: every load is written, area loads on plates too', JSON.stringify(wop.leftOut));
  const b2 = AI.readAnalyticalIfc(W, ed.api, ed.mid);
  const near2 = (x, y) => Math.abs(x - y) <= 1e-6 * (1 + Math.abs(x));
  const cs = (m, id) => m.cases.find((c) => c.id === id);
  ok(b2.model.cases.length === 2 && cs(b2.model, 'D').selfWeight === 1 && cs(b2.model, 'L').kind === 'live' && cs(b2.model, 'L').name === 'Live', 'IFC: two cases come back with name, kind and self weight');
  const nl = cs(b2.model, 'D').loads.find((l) => l.type === 'node');
  ok(nl && nl.node === 'e' && [1000, 0, -2000, 0, 3e6, 0].every((v, k) => near2(nl.F[k], v)), 'IFC: a node force and moment come back');
  const u1 = cs(b2.model, 'D').loads.find((l) => l.type === 'udl');
  ok(u1 && u1.member === 'B1' && u1.dir === 'Z' && near2(u1.w, -5) && u1.a === undefined, 'IFC: a full constant line load comes back');
  const u2 = cs(b2.model, 'L').loads.find((l) => l.type === 'udl' && l.member === 'B1');
  ok(u2 && near2(u2.w, -3) && near2(u2.w2, -6) && near2(u2.a, 1000) && near2(u2.b, 4000), 'IFC: a partial linear line load keeps start, end values and span');
  const pt = cs(b2.model, 'L').loads.find((l) => l.type === 'point');
  ok(pt && pt.member === 'B1' && near2(pt.P, -12000) && near2(pt.a, 2500), 'IFC: a point load on a member comes back at its distance');
  const lu = cs(b2.model, 'L').loads.find((l) => l.member === 'B2');
  ok(lu && lu.dir === 'y' && near2(lu.w, 2), 'IFC: a local-axis line load stays local');
  ok(b2.model.combos.length === 1 && b2.model.combos[0].factors.length === 2 && near2(b2.model.combos[0].factors.find((x) => x.case === 'L').f, 1.6) && b2.model.combos[0].name === '1.2D + 1.6L', 'IFC: the combination comes back with its factors');
  const sp = b2.model.supports.find((x) => x.node === 'b');
  ok(sp && sp.fix.join() === 'true,true,false,false,false,false' && near2(sp.k[2], 5000) && near2(sp.k[4], 2e9) && sp.k[0] === 0, 'IFC: a spring keeps its stiffness on the free dofs');
  ok(b2.surfaceMembers === 2 && b2.model.plates.length === 2 && near2(b2.model.plates.find((p) => p.id === 'P1').t, 200) && b2.model.plates.find((p) => p.id === 'P2').nodes.join() === 'a,b,f,e' && b2.model.plates.find((p) => p.id === 'P1').from.ref === 'slabguid', 'IFC: two plates come back with thickness, corners and element');
  ok(AI.analyticalIfcInfo(W, ed.api, ed.mid).plates === 2, 'IFC: the info counts the surface members');
  const areas = (m) => cs(m, 'L').loads.filter((l) => l.type === 'area').map((l) => l.plate + ' ' + l.dir + ' ' + Number(l.p.toPrecision(9))).sort().join(';');
  ok(areas(b2.model) === 'P1 Z -0.003;P2 X 0.0005;P2 n 0.001', 'IFC: area loads come back on their plate, global or the plate\'s own z', areas(b2.model));
  const sA = solveFrame(fm2), sB = solveFrame(b2.model);
  const Rk = (sol, c) => [...sol.results['case:' + c].reactions];
  ok(sA.ok && sB.ok && ['D', 'L'].every((c) => Rk(sA, c).every((v, i) => Math.abs(v - Rk(sB, c)[i]) <= 1e-6 * (1 + Math.abs(v)))), 'IFC: the model read back runs to the same reactions in both cases, area loads included');
  // a surface action from elsewhere with a projected value keeps the total force; a varying one is left out
  const variant = async (from, to) => {
    const t = new TextDecoder().decode(ed.save()).replace(from, to);
    const mm = new IfcModel(W, new W.IfcAPI());
    await mm.load(new TextEncoder().encode(t));
    const e2 = new IfcEditor(W, mm);
    return AI.readAnalyticalIfc(W, e2.api, e2.mid);
  };
  // a slab listed clockwise: the file's own z points down, so the written value turns round and comes back as it was
  const turned = { ...fm2, plates: fm2.plates.map((p) => (p.id === 'P1' ? { ...p, nodes: ['a', 'd', 'c', 'b'] } : p)), cases: fm2.cases.map((c) => (c.id === 'L' ? { ...c, loads: [{ type: 'area', plate: 'P1', dir: 'n', p: -0.002 }] } : { ...c, loads: [] })) };
  ed.modelChange(AI.writeAnalyticalIfc({ model: turned }), { label: 'turned' });
  ok(areas(AI.readAnalyticalIfc(W, ed.api, ed.mid).model) === 'P1 n -0.002' && /IFCSTRUCTURALLOADPLANARFORCE\('L P1',\$?[^)]*0\.002/.test(new TextDecoder().decode(ed.save()).replace(/-0\.002/g, 'NEG')), 'IFC: a slab listed clockwise writes its own-z load turned round and reads it back');
  ed.undo();
  const bil = await variant(/\.TRUE_LENGTH\.,\.CONST\./g, '.TRUE_LENGTH.,.BILINEAR.');
  ok(bil.leftOut.filter((x) => x.kind === 'surface action').length === 3 && areas(bil.model) === '', 'IFC: a surface load that is not uniform is left out');
  const prj = await variant(/\.TRUE_LENGTH\./g, '.PROJECTED_LENGTH.');
  ok(areas(prj.model) === 'P1 Z -0.003' && prj.leftOut.filter((x) => x.kind === 'surface action').length === 1, 'IFC: a projected value on a flat slab is the same load; along a wall it is none, and projected in own axes is left out', areas(prj.model));
  const saved2 = ed.save(), m3 = new IfcModel(W, new W.IfcAPI());
  await m3.load(saved2);
  const ed3 = new IfcEditor(W, m3), b3 = AI.readAnalyticalIfc(W, ed3.api, ed3.mid), txt2 = new TextDecoder().decode(saved2);
  ok(['IFCSTRUCTURALLOADCASE(', 'IFCSTRUCTURALLOADGROUP(', 'IFCRELASSIGNSTOGROUPBYFACTOR(', 'IFCSTRUCTURALCURVEACTION(', 'IFCSTRUCTURALPOINTACTION(', 'IFCSTRUCTURALSURFACEMEMBER(', 'IFCRELCONNECTSSTRUCTURALACTIVITY('].every((k) => txt2.includes(k)), 'IFC: the saved file has the load, combination and surface records');
  ok(b3.model.cases.length === 2 && b3.model.plates.length === 2 && b3.model.combos.length === 1 && b3.model.supports.find((x) => x.node === 'b').k[2] === 5000, 'IFC: the saved file opened fresh gives the same cases, plates, combination and spring');
  // writing again replaces: no doubled loads or cases
  ed.modelChange(AI.writeAnalyticalIfc(frame1), { label: 'again' });
  const b4 = AI.readAnalyticalIfc(W, ed.api, ed.mid);
  ok(b4.model.cases.length === 2 && cs(b4.model, 'L').loads.length === 6 && b4.model.plates.length === 2, 'IFC: writing again replaces the cases and loads');
  const after = new TextDecoder().decode(ed.save());
  ok((after.match(/IFCSTRUCTURALLOADLINEARFORCE\(/g) || []).length === (txt2.match(/IFCSTRUCTURALLOADLINEARFORCE\(/g) || []).length, 'IFC: no load records are left behind by a second write');
  // a temperature load from elsewhere is reported as left out, nothing breaks
  const foreign = txt2.replace(/\nENDSEC;\s*END-ISO[\s\S]*$/, '').replace(/ENDSEC;\s*$/, '');
  const caseId = (txt2.match(/#(\d+)=IFCSTRUCTURALLOADCASE\(/) || [])[1], bnode = (txt2.match(/#(\d+)=IFCSTRUCTURALPOINTCONNECTION\('[^']*',[^,]*,'a'/) || [])[1];
  ok(!!caseId && !!bnode, 'IFC: fixture anchors found');
  const hand = txt2.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, `#990001=IFCSTRUCTURALLOADTEMPERATURE('Temp',20.,$,$);\n#990002=IFCSTRUCTURALPOINTACTION('3vB2YO$MX4xv5uCqZZG05x',$,'T1',$,$,$,$,#990001,.GLOBAL_COORDS.,$);\n#990003=IFCRELCONNECTSSTRUCTURALACTIVITY('3vB2YO$MX4xv5uCqZZG05y',$,$,$,#${bnode},#990002);\n#990004=IFCRELASSIGNSTOGROUP('3vB2YO$MX4xv5uCqZZG05z',$,$,$,(#990002),$,#${caseId});\nENDSEC;\nEND-ISO-10303-21;\n`);
  void foreign;
  const m5 = new IfcModel(W, new W.IfcAPI());
  await m5.load(new TextEncoder().encode(hand));
  const ed5 = new IfcEditor(W, m5);
  let b5 = null, thrown = null;
  try { b5 = AI.readAnalyticalIfc(W, ed5.api, ed5.mid); } catch (e) { thrown = e; }
  ok(!thrown && b5 && b5.leftOut.some((x) => /temperature/.test(x.kind)) && b5.model.members.length === 4, 'IFC: a temperature load is listed as left out and the rest reads', thrown ? String(thrown.message) : JSON.stringify(b5?.leftOut));
  // beams of its own and records: the choice is kept on the project, writing or removing the records clears it
  const { op } = await bl('model-ops.js');
  const choose = (source, settings = '') => ed.modelChange(op((w) => { AI.putRecordsChoice(w, { source, settings }); return { id: 0, ids: [], made: new Map() }; }), { label: 'choice' });
  ok(AI.readRecordsChoice(W, ed.api, ed.mid).source === '', 'choice: none asked yet (the records are the default)');
  choose('beams', '{"cases":[],"combos":[]}');
  const kept = AI.readRecordsChoice(W, ed.api, ed.mid);
  ok(kept.source === 'beams' && kept.settings.includes('cases'), 'choice: kept with the file');
  ed.modelChange(AI.writeAnalyticalIfc(frame1), { label: 'written again' });
  ok(AI.readRecordsChoice(W, ed.api, ed.mid).source === '' && AI.readRecordsChoice(W, ed.api, ed.mid).settings === '', 'choice: writing the records again clears it');
  // the frame made from the records: area loads follow their case, a load that names a beam goes onto its pieces, a floor pressure onto record slabs
  const file = AI.readAnalyticalIfc(W, ed.api, ed.mid);
  const fromFile = AI.frameFromFile(file, AI.settingsFromFile(file, A0));
  ok(areas(fromFile.model) === areas(file.model) && fromFile.notes.some((n) => n.key === 'frame.note.file-area' && n.n === 3) && !AI.settingsFromFile(file, A0).cases.some((c) => c.loads.some((l) => l.type === 'area')), 'choice: from the records, the area loads are applied and are not panel loads', areas(fromFile.model));
  const s2 = solveFrame(fromFile.model);
  ok(s2.ok && ['D', 'L'].every((c) => Rk(sA, c).every((v, i) => Math.abs(v - Rk(s2, c)[i]) <= 1e-6 * (1 + Math.abs(v)))), 'choice: the frame from the records runs to the same reactions');
  const split = { ...file, hasCases: false, members: file.members.map((b) => (b.id === 'B1' || b.id === 'B2' ? { ...b, gid: 'BEAM' } : b)) };
  split.members = split.members.map((b) => (b.id === 'B1' ? { ...b, id: 'B1' } : b));
  const onBeam = AI.frameFromFile(split, { ...A0, cases: [{ id: 'D', name: 'D', kind: 'dead', selfWeight: 0, loads: [{ type: 'udl', member: 'BEAM', dir: 'Z', w: -2 }, { type: 'point', member: 'BEAM', dir: 'Z', P: -7, a: 6500 }] }], combos: [] });
  const ld = onBeam.model.cases[0].loads;
  ok(ld.filter((l) => l.type === 'udl').map((l) => l.member).join() === 'B1,B2' && ld.find((l) => l.type === 'point').member === 'B2' && near2(ld.find((l) => l.type === 'point').a, 500), 'choice: records without loads take a beam\'s loads onto the members that came from it', JSON.stringify(ld));

  // a file with only the earlier records opens unchanged
  ed.modelChange(AI.writeAnalyticalIfc({ model: { ...fm2, cases: [], combos: [], plates: [] } }), { label: 'old style' });
  const b6 = AI.readAnalyticalIfc(W, ed.api, ed.mid);
  ok(b6.hasCases === false && b6.model.cases.length === 1 && b6.model.plates === undefined && b6.surfaceMembers === 0, 'IFC: records without loads read as before (one dead case, no plates)');
}
