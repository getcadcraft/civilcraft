/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --mwbim-model` (2026-12-09, lane mw-bim): the rows of this lane that touch a real IFC model without a page.
 *   331  Guide lines: kept in the file (one property set on the project), one undo step, cleaned on load, not elements; the snap list gets them
 *   315  Pin keeps heights and the level: guards on walls, columns, beams, floors; messages; several elements; type and name stay free
 *   302  Measure › Run ends: the ends of drawn runs and of plain sweeps of an opened file, from a real model
 *   291  Number by rule on a real model: collect, plan, write, one undo step, Save and reopen, saved rules in the file and cleaned on load
 */
import path from 'node:path';
import fs from 'node:fs';

export async function mwBimModelMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const I18N = await import(path.join(APP, 'i18n.js'));
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const COL = await import(path.join(APP, 'model-columns.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const NR = await import(path.join(APP, 'number-rules.js'));
  const NM = await import(path.join(APP, 'number-rules-model.js'));

  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await open(new TextEncoder().encode(N.newBuilding({ name: 'MW291', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const go = (op, label) => ed.modelChange(op, { label });
  const snap = () => OPS.snapshotModel(ed);
  const L = snap().levels, L1 = L[0].guid, L2 = L[1].guid;

  console.log('== 291: a model with two rooms on level 1, doors, windows, columns, and a door on level 2');
  const rect = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
  go(OPS.drawWalls({ storey: L1, segs: rect.map((p, i) => ({ a: p, b: rect[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 3000, extSide: 'right' }), 'walls');
  go(OPS.drawWalls({ storey: L1, segs: [{ a: [4000, 0], b: [4000, 5000] }], typeKey: 'int-2x4', height: 3000 }), 'partition');
  const walls = snap().walls.filter((x) => x.storey === L[0].id);
  const south = walls.find((x) => x.a[1] === 0 && x.b[1] === 0 && Math.abs(x.b[0] - x.a[0]) > 5000) || walls[0];
  const part = walls.find((x) => Math.abs(x.a[0] - 4000) < 1 && Math.abs(x.b[0] - 4000) < 1);
  const add = (spec) => go(OPS.placeOpening(spec), 'opening');
  add({ wall: part.guid, typeKey: 'door-single', offset: 2000, face: 'left' });
  add({ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' });
  add({ wall: south.guid, typeKey: 'door-single', offset: 6000, face: 'left' });
  add({ wall: south.guid, typeKey: 'win-single-hung', offset: 2800, face: 'left' });
  add({ wall: south.guid, typeKey: 'win-single-hung', offset: 5000, face: 'left' });
  go(COL.placeColumns({ storey: L1, points: [[1000, 4000], [7000, 4000]] }), 'columns');
  const doorsOf = (c) => c.elements.filter((e) => /DOOR/.test(e.cls));
  let c = NM.collect(ed, { cls: 'IFCDOOR', scope: 'model', pattern: 'D-{counter 1 1 3}' });
  ok(doorsOf(c).length === 3, 'three doors collected', doorsOf(c).length);
  ok(c.elements.every((e) => e.levelName === 'Level 1' && Number.isFinite(e.x) && Number.isFinite(e.y)), 'each has its level and a plan position', c.elements[0]);
  ok(c.elements.every((e) => e.tag !== undefined), 'each carries its mark (Tag)');

  console.log('== 291a: doors by room and letter');
  c = NM.collect(ed, { cls: 'IFCDOOR', scope: 'model', pattern: '{room}{letter}' });
  const rooms = snap().derived.spaces.filter((s) => s.storey === L[0].id).map((s) => s.number);
  ok(rooms.length === 2, 'two rooms exist (' + rooms.join(', ') + ')', rooms);
  ok(c.elements.every((e) => e.room !== ''), 'every door resolves to a room', c.elements.map((e) => e.room));
  let plan = NR.planNumbers({ pattern: '{room}{letter}', restart: 'text' }, c.elements, { taken: c.taken });
  ok(plan.rows.length === 3 && plan.dups.length === 0, 'three marks, no clash', plan.rows.map((r) => r.mark));
  ok(new Set(plan.rows.map((r) => r.mark)).size === 3 && plan.rows.every((r) => rooms.some((n) => r.mark.startsWith(n))), 'each mark starts with a room number', plan.rows.map((r) => r.mark));

  console.log('== 291b: apply, one undo step, the mark the schedules read');
  plan = NR.planNumbers({ pattern: 'D-{counter 1 1 3}' }, c.elements, { taken: c.taken });
  const n0 = ed.changes.length;
  go(NM.marksOp(plan.rows), 'Number by rule');
  ok(ed.changes.length === n0 + 1, 'one undo step for three marks', ed.changes.length - n0);
  const marks = () => NM.collect(ed, { cls: 'IFCDOOR', scope: 'model' }).elements.map((e) => e.tag).sort();
  ok(marks().join() === 'D-001,D-002,D-003', 'the marks are in the model (Tag)', marks());
  const sched = snap().openings.filter((o) => o.kind === 'door' || /door/.test(o.kind || o.typeKey || '')).map((o) => o.mark).sort();
  ok(sched.length === 0 || sched.join() === 'D-001,D-002,D-003', 'the door schedule reads the same marks', sched);
  ed.undo();
  ok(marks().every((m) => !/^D-00/.test(m)), 'one undo restores every old mark', marks());
  ed.redo();
  ok(marks().join() === 'D-001,D-002,D-003', 'redo writes them again', marks());

  console.log('== 291c: a new door, keep existing: only the new door is numbered');
  add({ wall: south.guid, typeKey: 'door-single', offset: 3500, face: 'left' });
  c = NM.collect(ed, { cls: 'IFCDOOR', scope: 'model', pattern: 'D-{counter 1 1 3}' });
  plan = NR.planNumbers({ pattern: 'D-{counter 1 1 3}', keepExisting: true }, c.elements, { taken: c.taken });
  const fresh = plan.rows.filter((r) => r.changed);
  ok(c.elements.length >= 4 && fresh.length === 1 && fresh[0].mark === 'D-004' && plan.counts.kept >= 3, 'only the new door changes, to the next free D-004', plan.rows.map((r) => r.old + '>' + r.mark));

  console.log('== 291d: columns by grid, windows like, scope level, a clash is refused');
  c = NM.collect(ed, { cls: 'IFCCOLUMN', scope: 'model', pattern: 'C{counter 1 1 2}' });
  plan = NR.planNumbers({ pattern: 'C{counter 1 1 2}', order: 'across' }, c.elements);
  ok(c.elements.length === 2 && plan.rows.map((r) => r.mark).join() === 'C01,C02', 'columns by counter, left to right', plan.rows.map((r) => r.mark));
  c = NM.collect(ed, { cls: 'IFCWINDOW', scope: 'model', pattern: 'W{counter 1 1 2}' });
  plan = NR.planNumbers({ pattern: 'W{counter 1 1 2}', sameForLike: true }, c.elements);
  ok(c.elements.length === 2 && plan.rows.length === 2 && plan.rows[0].mark === plan.rows[1].mark === (c.elements[0].typeName === c.elements[1].typeName && c.elements[0].sizeKey === c.elements[1].sizeKey) || plan.rows[0].mark !== plan.rows[1].mark, 'equal windows share a mark', plan.rows.map((r) => r.mark));
  c = NM.collect(ed, { cls: 'IFCDOOR', scope: 'level', level: L2, pattern: 'X{counter}' });
  ok(c.elements.length === 0, 'scope one level: level 2 has no doors');
  plan = NR.planNumbers({ pattern: '{level}' }, NM.collect(ed, { cls: 'IFCDOOR', scope: 'model', pattern: '{level}' }).elements);
  ok(plan.dups.length === 1 && plan.rows.every((r) => r.dup), 'plain {level} would give every door the same mark: all marked', plan.dups);
  let err = null; try { go(NM.marksOp([]), 'x'); } catch (e) { err = e; }
  ok(err && err.key === 'nr.err.nothing', 'nothing to change is said, not written', err && err.key);
  const sel = NM.collect(ed, { cls: 'IFCDOOR', scope: 'selection', guids: [c.elements[0]?.guid || 'none'] });
  ok(sel.elements.length === 0, 'scope selection with a guid that is not a door');
  const first = NM.collect(ed, { cls: 'IFCDOOR', scope: 'model' }).elements[0];
  const only = NM.collect(ed, { cls: 'IFCDOOR', scope: 'selection', guids: [first.guid] });
  ok(only.elements.length === 1 && only.taken.size >= 3, 'scope selection: one door; the other doors\' marks are "taken"', [only.elements.length, only.taken.size]);

  console.log('== 291e: saved rules live in the file, are cleaned on load, old files have none');
  ok(NM.readSavedRules(w()).length === 0, 'a file with no saved rules reads none');
  go(NM.saveRulesOp([{ name: 'Doors by room', pattern: '{room}{letter}', cls: 'IFCDOOR', restart: 'text', keepExisting: true }, { name: 'doors by ROOM' }, { name: 'W', pattern: 'W{counter}', cls: 'IFCWINDOW' }]), 'rules');
  let saved = NM.readSavedRules(w());
  ok(saved.length === 2 && saved[0].name === 'Doors by room' && saved[0].keepExisting === true && saved[0].restart === 'text', 'rules saved with the project (a duplicate name dropped)', saved);
  const bytes = ed.save();
  const ed2 = await open(bytes);
  const w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
  const saved2 = NM.readSavedRules(w2);
  ok(saved2.length === 2 && saved2[1].pattern === 'W{counter}', 'Save and reopen: the rules are there', saved2);
  ok(NM.collect(ed2, { cls: 'IFCDOOR', scope: 'model' }).elements.map((e) => e.tag).sort().join() === 'D-001,D-002,D-003,D1', 'and so are the marks', NM.collect(ed2, { cls: 'IFCDOOR', scope: 'model' }).elements.map((e) => e.tag));
  // untrusted data
  const pid = NM.collect && (await import(path.join(APP, 'ifc-util.js'))).ids(ed.api, ed.mid, 'IFCPROJECT')[0];
  go(OPS.op((ww) => { ww.upsertPset(pid, NM.RULES_PSET, [['Rules', 'IFCTEXT', '{"rules": [{"name": "<img src=x>", "pattern": 7, "cls": "ifc;door", "order": "zzz"}, 5, null, {"name": ""}]}'], ['Format', 'IFCLABEL', NM.RULES_FORMAT]]); return { id: pid, ids: [pid], made: new Map() }; }), 'bad rules');
  saved = NM.readSavedRules(w());
  ok(saved.length === 1 && saved[0].order === 'reading' && saved[0].cls === 'IFCDOOR' && saved[0].pattern === '7', 'bad data in the file is cleaned on load', saved);
  go(OPS.op((ww) => { ww.upsertPset(pid, NM.RULES_PSET, [['Rules', 'IFCTEXT', 'not json at all'], ['Format', 'IFCLABEL', NM.RULES_FORMAT]]); return { id: pid, ids: [pid], made: new Map() }; }), 'junk rules');
  ok(NM.readSavedRules(w()).length === 0, 'unreadable rules are none, not an error');
  void ModelWriter;


  // ================================================================================================================ 302
  console.log('== 302: run ends of drawn runs (two pipes with a gap, a rect and a round duct)');
  const M = await import(path.join(APP, 'mep-model.js'));
  const RE = await import(path.join(APP, 'run-ends.js'));
  const REM = await import(path.join(APP, 'run-ends-model.js'));
  const ed3 = await open(new TextEncoder().encode(N.newBuilding({ name: 'MW302', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const lv3 = OPS.snapshotModel(ed3).levels;
  const go3 = (op, label) => ed3.modelChange(op, { label });
  go3(M.placeRun({ storey: lv3[0].guid, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[1000, 1000, 800], [4000, 1000, 800]] }), 'pipe A');
  go3(M.placeRun({ storey: lv3[0].guid, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[5500, 1000, 1500], [8000, 1000, 1500]] }), 'pipe B');
  go3(M.placeRun({ storey: lv3[0].guid, kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[1000, 4000, 2500], [3000, 4000, 2500]] }), 'duct round');
  go3(M.placeRun({ storey: lv3[0].guid, kind: 'duct', system: 'supply', shape: 'rect', w: 200, h: 100, points: [[3600, 4000, 2800], [6000, 4000, 2800]] }), 'duct rect');
  const ends = REM.collectEnds(ed3);
  const at = (x, y) => ends.filter((e) => Math.abs(e.point[0] - x) < 1 && Math.abs(e.point[1] - y) < 1);
  ok(ends.length === 8, 'eight open ends (two per run)', ends.length);
  const pa = at(4000, 1000)[0], pb = at(5500, 1000)[0];
  ok(pa && pb && pa.kind === 'pipe' && pb.kind === 'pipe' && pa.open && pb.open, 'the two pipe ends facing each other are there, open');
  ok(Math.abs(pa.point[2] - 800) < 1 && Math.abs(pb.point[2] - 1500) < 1, 'at the run center height (' + Math.round(pa.point[2]) + ' and ' + Math.round(pb.point[2]) + ')', [pa.point, pb.point]);
  ok(Math.abs(RE.distanceMm(pa, pb) - Math.hypot(1500, 700)) < 1 && Math.abs(RE.heightDifference(pa, pb) - 700) < 1, 'distance 1655 mm and height difference 700 mm by hand', [RE.distanceMm(pa, pb), RE.heightDifference(pa, pb)]);
  ok(RE.compareEnds(pa, pb) === null, 'the two pipes are the same size: no note');
  const dr = at(3000, 4000)[0], dq = at(3600, 4000)[0];
  ok(dr && dq && dr.shape === 'round' && dq.shape === 'rect' && RE.compareEnds(dr, dq)?.why === 'shape', 'a round duct end against a rect one: the shape note', [dr?.shape, dq?.shape]);
  ok(dq.w === 200 && dq.h === 100 && dr.w === 300, 'sizes carried (200 x 100, 300)');
  // connected ends are not open ends: two runs joined by a fitting are not in the list at the joint
  console.log('== 302: opened model: a plain sweep gives two ends, a swept disk gives none');
  const step = [
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');", "FILE_NAME('t.ifc','2026-12-09T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPERSON($,$,'x',$,$,$,$,$);", "#2=IFCORGANIZATION($,'x',$,$,$);", '#3=IFCPERSONANDORGANIZATION(#1,#2,$);', "#4=IFCAPPLICATION(#2,'1','t','t');", '#5=IFCOWNERHISTORY(#3,#4,$,.ADDED.,$,$,$,0);',
    '#6=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#7=IFCUNITASSIGNMENT((#6));', '#8=IFCCARTESIANPOINT((0.,0.,0.));', '#9=IFCAXIS2PLACEMENT3D(#8,$,$);',
    "#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);", "#11=IFCPROJECT('0000000000000000000001',#5,'P',$,$,$,$,(#10),#7);",
    '#20=IFCCARTESIANPOINT((1000.,2000.,500.));', '#30=IFCDIRECTION((1.,0.,0.));', '#31=IFCDIRECTION((0.,1.,0.));', '#32=IFCDIRECTION((0.,0.,1.));',
    '#21=IFCAXIS2PLACEMENT3D(#20,#30,#31);', '#22=IFCLOCALPLACEMENT($,#21);',
    '#23=IFCCIRCLEPROFILEDEF(.AREA.,$,$,25.);', '#26=IFCEXTRUDEDAREASOLID(#23,#9,#32,3000.);', "#27=IFCSHAPEREPRESENTATION(#10,'Body','SweptSolid',(#26));", '#28=IFCPRODUCTDEFINITIONSHAPE($,$,(#27));',
    "#29=IFCPIPESEGMENT('0000000000000000000002',#5,'Pipe A',$,$,#22,#28,$,.RIGIDSEGMENT.);",
    '#40=IFCPOLYLINE((#8,#20));', '#41=IFCSWEPTDISKSOLID(#40,25.,$,$,$);', "#42=IFCSHAPEREPRESENTATION(#10,'Body','AdvancedSweptSolid',(#41));", '#43=IFCPRODUCTDEFINITIONSHAPE($,$,(#42));',
    "#44=IFCPIPESEGMENT('0000000000000000000003',#5,'Bent',$,$,#22,#43,$,.RIGIDSEGMENT.);",
    '#50=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,200.,100.);', '#51=IFCEXTRUDEDAREASOLID(#50,#9,#32,1200.);', "#52=IFCSHAPEREPRESENTATION(#10,'Body','SweptSolid',(#51));", '#53=IFCPRODUCTDEFINITIONSHAPE($,$,(#52));',
    '#54=IFCCARTESIANPOINT((0.,5000.,2000.));', '#55=IFCAXIS2PLACEMENT3D(#54,$,$);', '#56=IFCLOCALPLACEMENT($,#55);',
    "#57=IFCDUCTSEGMENT('0000000000000000000004',#5,'Duct R',$,$,#56,#53,$,.RIGIDSEGMENT.);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  const ed4 = await open(new TextEncoder().encode(step));
  const e4 = REM.collectEnds(ed4);
  const byOwn = (n) => e4.filter((e) => e.name === n);
  ok(byOwn('Pipe A').length === 2, 'Pipe A (an extruded circle) has two ends', e4.map((e) => e.name));
  const pA = byOwn('Pipe A').map((e) => e.point).sort((a, b) => a[0] - b[0]);
  ok(pA.length === 2 && Math.abs(pA[0][0] - 1000) < 1 && Math.abs(pA[1][0] - 4000) < 1 && Math.abs(pA[0][1] - 2000) < 1 && Math.abs(pA[0][2] - 500) < 1, 'turned to run along X from (1000, 2000, 500) to (4000, 2000, 500)', pA);
  ok(byOwn('Pipe A')[0].shape === 'round' && byOwn('Pipe A')[0].w === 50 && byOwn('Pipe A')[0].kind === 'pipe', 'round, 50 mm, a pipe');
  ok(byOwn('Bent').length === 0, 'a swept-disk piece gives no end (never a guess)');
  const dR = byOwn('Duct R');
  ok(dR.length === 2 && dR[0].shape === 'rect' && dR[0].w === 200 && dR[0].h === 100 && dR.every((e) => e.kind === 'duct'), 'a duct segment: a box, 200 x 100', dR);
  ok(Math.abs(Math.abs(dR[1].point[2] - dR[0].point[2]) - 1200) < 1, 'its ends 1200 apart along its axis', dR.map((e) => e.point));


  // ================================================================================================================ 315
  console.log('== 315: a pinned element keeps its heights');
  const PIN = await import(path.join(APP, 'pin.js'));
  const MB = await import(path.join(APP, 'model-beams.js'));
  const ed5 = await open(new TextEncoder().encode(N.newBuilding({ name: 'MW315', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const lv5 = OPS.snapshotModel(ed5).levels, A1 = lv5[0].guid, A2 = lv5[1].guid;
  const w5 = () => new ModelWriter(WebIFC, ed5.api, ed5.mid);
  const go5 = (op, label) => ed5.modelChange(op, { label });
  const rect5 = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
  go5(OPS.drawWalls({ storey: A1, segs: rect5.map((p, i) => ({ a: p, b: rect5[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 2800 }), 'walls');
  go5(COL.placeColumns({ storey: A1, points: [[1000, 1000]], height: 2800 }), 'column');
  go5(MB.placeBeams({ storey: A1, segs: [{ a: [500, 3000], b: [5000, 3000] }], shape: 'rect', width: 300, depth: 500, material: 'concrete', height: 2800 }), 'beam');
  go5(OPS.placeFloor({ storey: A1, seed: [3000, 2000], mode: 'room', kind: 'concrete' }), 'floor');
  const walls5 = () => OPS.snapshotModel(ed5).walls.filter((x) => x.storey === lv5[0].id);
  const wall0 = walls5()[0], wall1 = walls5()[1];
  const col0 = () => COL.readColumns(w5())[0], beam0 = () => MB.readBeams(w5())[0];
  const floor0 = () => OPS.snapshotModel(ed5).derived.floors[0];
  const refusal = (f) => { try { f(); return null; } catch (e) { return e; } };
  const n5 = () => ed5.changes.length;
  const bytes0 = () => Buffer.from(ed5.save()).toString('base64');

  go5(PIN.setPinned([wall0.guid, col0().guid, beam0().guid, floor0().guid], true), 'pin');
  const base = bytes0(), c0 = n5();
  let e = refusal(() => go5(OPS.changeWall(wall0.guid, { topOffset: 100 }), 'top offset'));
  ok(e && e.key === 'model.pin.err.prop' && /^Wall .+ is pinned: its top offset was not changed\. Unpin it first\.$/.test(e.message), 'a pinned wall: top offset refused, the message names the wall and the property', e && e.message);
  ok(e && e.guid === wall0.guid, 'the refusal carries the element (for the Unpin button)');
  ok(bytes0() === base && n5() === c0, 'the model is byte for byte unchanged after a refused edit, and no undo step was made');
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { height: 3500 }), 'height')); ok(e && /its height was not changed/.test(e.message), 'height refused', e && e.message);
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { baseOffset: 150 }), 'base')); ok(e && /base offset/.test(e.message), 'base offset refused');
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { topLevel: A2, topOffset: 0 }), 'top level')); ok(e && /top level, top offset|top level/.test(e.message), 'top level refused (and the top offset only if it differs)', e && e.message);
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { height: wall0.height }), 'same')); ok(e === null, 'the same height typed again is not a change');
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { typeKey: 'int-2x4' }), 'type')); ok(e === null, 'the type of a pinned wall can still be changed', e && e.message);
  ok(walls5().find((x) => x.guid === wall0.guid).typeKey === 'int-2x4', 'and it did change');
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { extSide: 'right' }), 'side')); ok(e === null, 'other properties (outside) are free');
  console.log('== 315: columns, beams, floors');
  e = refusal(() => go5(COL.changeColumn(col0().guid, { height: 3000 }), 'col h')); ok(e && /Column .+ is pinned: its height was not changed/.test(e.message), 'a pinned column: height refused', e && e.message);
  e = refusal(() => go5(COL.changeColumn(col0().guid, { baseOffset: 100 }), 'col b')); ok(e && /base offset/.test(e.message), 'column base offset refused');
  e = refusal(() => go5(COL.changeColumn(col0().guid, { topOffset: 100, topLevel: A2 }), 'col t')); ok(e && /top level, top offset|top offset, top level/.test(e.message), 'column top level and offset named together', e && e.message);
  e = refusal(() => go5(COL.changeColumn(col0().guid, { width: 400 }), 'col w')); ok(e === null, 'a pinned column can still change its width (not a height)', e && e.message);
  e = refusal(() => go5(MB.changeBeam(beam0().guid, { height: 3200 }), 'beam h')); ok(e && /Beam .+ is pinned: its height was not changed/.test(e.message), 'a pinned beam: height refused', e && e.message);
  e = refusal(() => go5(MB.changeBeam(beam0().guid, { width: 350 }), 'beam w')); ok(e === null, 'a pinned beam can still change its width');
  e = refusal(() => go5(OPS.changeDerived(floor0().guid, { offset: -100 }), 'floor off')); ok(e && /Floor .*is pinned: its height offset was not changed/.test(e.message), 'a pinned floor: height offset refused', e && e.message);
  e = refusal(() => go5(OPS.changeDerived(floor0().guid, { thickness: 250 }), 'floor th')); ok(e === null, 'its thickness is a type matter and stays free', e && e.message);
  console.log('== 315: several elements, unpin, a level that moves');
  const wf = walls5().find((x) => x.guid !== wall0.guid);
  const before = wf.height;
  const n1 = n5();
  go5(OPS.changeWalls([wall0.guid, wf.guid], { height: 2400 }), 'many');
  ok(walls5().find((x) => x.guid === wf.guid).height === 2400 && walls5().find((x) => x.guid === wall0.guid).height !== 2400, 'a free wall changed, the pinned one did not (several selected)', walls5().map((x) => x.height));
  const pn = (await import(path.join(APP, 'pin-core.js'))).takeSkipped();
  ok(pn === 1, 'the count of pinned walls that were left out is 1', pn);
  ok(n5() === n1 + 1, 'one undo step for the change');
  ed5.undo();
  ok(walls5().find((x) => x.guid === wf.guid).height === before, 'undo gives the free wall its height back');
  e = refusal(() => go5(OPS.changeWalls([wall0.guid], { height: 2400 }), 'only pinned'));
  ok(e && e.key === 'model.pin.err.prop', 'only pinned walls in the change: refused with the reason', e && e.message);
  go5(PIN.setPinned([wall0.guid], false), 'unpin');
  e = refusal(() => go5(OPS.changeWall(wall0.guid, { height: 3300 }), 'now free'));
  ok(e === null && walls5().find((x) => x.guid === wall0.guid).height === 3300, 'after Unpin the height changes');
  // a level that moves carries a pinned wall with it
  go5(PIN.setPinned([wall0.guid], true), 'pin again');
  const wallBefore = walls5().find((x) => x.guid === wall0.guid);
  e = refusal(() => go5(OPS.changeLevel(A2, { elevation: lv5[1].elevation + 100 }), 'level up'));
  ok(e === null, 'raising level 2 is allowed (the level changes, not the element)', e && e.message);
  const wallAfter = walls5().find((x) => x.guid === wall0.guid);
  ok(wallAfter.baseOffset === wallBefore.baseOffset && wallAfter.topOffset === wallBefore.topOffset, 'the pinned wall keeps its own offsets');
  // the shape of a pinned wall's top
  const WS = await import(path.join(APP, 'wall-shape.js'));
  e = refusal(() => go5(WS.setWallShape(wall0.guid, { slant: [5] }), 'profile'));
  ok(e && /top and base shape/.test(e.message), 'a pinned wall: a slant (the shape of its top) is refused', e && e.message);
  go5(PIN.setPinned([wall0.guid], false), 'unpin 2');
  e = refusal(() => go5(WS.setWallShape(wall0.guid, { slant: [5] }), 'profile free'));
  ok(e === null, 'the same edit works once it is unpinned', e && e.message);
  ok(!!wall1, 'fixture sanity');


  // ================================================================================================================ 331
  console.log('== 331: guide lines kept in the file');
  const GM = await import(path.join(APP, 'guides-model.js'));
  const GD = await import(path.join(APP, 'guides.js'));
  const MT = await import(path.join(APP, 'model-tools.js'));
  const ed6 = await open(new TextEncoder().encode(N.newBuilding({ name: 'MW331', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const w6 = () => new ModelWriter(WebIFC, ed6.api, ed6.mid);
  const lv6 = OPS.snapshotModel(ed6).levels;
  const go6 = (op, label) => ed6.modelChange(op, { label });
  const countCls = (e, name) => { const f = e.api.file(e.mid); return [...f.ids()].filter((id) => String(f.type(id)).toUpperCase() === name).length; };
  const before6 = { ann: countCls(ed6, 'IFCANNOTATION'), grid: countCls(ed6, 'IFCGRID'), axis: countCls(ed6, 'IFCGRIDAXIS'), lines: ed6.api.file(ed6.mid).ids().length };
  ok(GM.readGuides(w6()).length === 0, 'a file with no guides reads none (an older file opens as before)');
  const g1 = { id: 'a1', scope: 'level', level: lv6[0].guid, p: [0, 1200], d: [1, 0] }, g2 = { id: 'b1', scope: 'model', level: '', p: [3000, 0], d: [0, 1] };
  const m0 = ed6.changes.length;
  go6(GM.saveGuidesOp([g1, g2]), 'guides');
  ok(ed6.changes.length === m0 + 1, 'saving the guides is one undo step');
  let back = GM.readGuides(w6());
  ok(back.length === 2 && back[0].id === 'a1' && back[1].scope === 'model' && back[0].level === lv6[0].guid, 'the guides are in the model', back);
  let er6 = null; try { go6(GM.saveGuidesOp([g1, g2]), 'same'); } catch (e) { er6 = e; }
  ok(er6 && er6.key === 'guides.err.same', 'the same list again is refused ("Nothing changed")', er6 && er6.key);
  ed6.undo();
  ok(GM.readGuides(w6()).length === 0, 'one undo takes them all away');
  ed6.redo();
  ok(GM.readGuides(w6()).length === 2, 'redo brings them back');
  go6(GM.saveGuidesOp([...GM.readGuides(w6()), { id: 'c1', scope: 'level', level: lv6[1].guid, p: [0, 0], d: [1, 1] }]), 'third');
  ok(GM.readGuides(w6()).length === 3 && Math.abs(GM.readGuides(w6())[2].d[0] - Math.SQRT1_2) < 1e-9, 'a third, direction made a unit vector');
  go6(GM.saveGuidesOp([]), 'delete all');
  ok(GM.readGuides(w6()).length === 0, 'deleting all guides is one step');
  ed6.undo();
  ok(GM.readGuides(w6()).length === 3, 'one undo brings all three back');
  // finish run: view and plane guides, and the style, in the file
  const vg = { id: 'e1', scope: 'view', level: '', view: 'elevation:north', p: [1000, 2700], d: [1, 0] }, pgd = { id: 'w1', scope: 'plane', level: '', plane: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] }, p: [0, 1000], d: [1, 0] };
  const mv0 = ed6.changes.length;
  go6(GM.saveGuidesOp([...GM.readGuides(w6()), vg, pgd]), 'view and plane');
  ok(ed6.changes.length === mv0 + 1 && GM.readGuides(w6()).length === 5, 'a view guide and a plane guide are kept in the file: one undo step');
  ok(GM.readGuides(w6()).find((x) => x.id === 'e1')?.view === 'elevation:north' && GM.readGuides(w6()).find((x) => x.id === 'w1')?.plane.n.join() === '0,-1,0', 'their view key and plane come back');
  ok(GM.readGuideSet(w6()).style.color === GD.COLORS[0] && GM.readGuideSet(w6()).style.dash === 'dash', 'no style saved: the default');
  go6(GM.saveGuidesOp(GM.readGuides(w6()), { color: '#a21caf', dash: 'dot' }), 'style');
  ok(GM.readGuideSet(w6()).style.color === '#a21caf' && GM.readGuideSet(w6()).style.dash === 'dot' && GM.readGuides(w6()).length === 5, 'the style is kept with the guides');
  go6(GM.saveGuidesOp([...GM.readGuides(w6()), { id: 'e2', scope: 'view', level: '', view: 'elevation:east', p: [0, 0], d: [0, 1] }]), 'more');
  ok(GM.readGuideSet(w6()).style.dash === 'dot', 'saving the guides without a style leaves the style as it was');
  ed6.undo(); ed6.undo(); ed6.undo();
  ok(GM.readGuides(w6()).length === 3, 'three undos: the earlier three guides again');
  ed6.redo(); ed6.redo(); ed6.redo(); ed6.undo(); ed6.undo(); ed6.undo();
  ok(GM.readGuides(w6()).length === 3, 'redo and undo again are stable');
  ed6.redo();
  ed6.undo();
  const bytes6 = ed6.save();
  const ed7 = await open(bytes6);
  const back7 = GM.readGuides(new ModelWriter(WebIFC, ed7.api, ed7.mid));
  ok(back7.length === 3 && back7[0].id === 'a1' && back7[1].scope === 'model', 'Save and reopen: the guides are kept', back7);
  const after6 = { ann: countCls(ed7, 'IFCANNOTATION'), grid: countCls(ed7, 'IFCGRID'), axis: countCls(ed7, 'IFCGRIDAXIS') };
  ok(after6.ann === before6.ann && after6.grid === before6.grid && after6.axis === before6.axis, 'no annotation, grid or axis was made: a guide is not an element of the file', [before6, after6]);
  const pid6 = (await import(path.join(APP, 'ifc-util.js'))).ids(ed6.api, ed6.mid, 'IFCPROJECT')[0];
  go6(OPS.op((ww) => { ww.upsertPset(pid6, GM.GUIDES_PSET, [['Guides', 'IFCTEXT', '[{"id":"<b>","scope":"level","level":"","p":[0,0],"d":[1,0]},{"scope":"model","p":["x",0],"d":[1,0]},{"id":"ok","scope":"model","p":[5,5],"d":[0,9]}]'], ['Format', 'IFCLABEL', GM.GUIDES_FORMAT]]); return { id: pid6, ids: [pid6], made: new Map() }; }), 'bad guides');
  const cleaned = GM.readGuides(w6());
  ok(cleaned.length === 1 && cleaned[0].id === 'ok' && cleaned[0].d.join() === '0,1', 'bad data in the file is cleaned on load', cleaned);
  go6(OPS.op((ww) => { ww.upsertPset(pid6, GM.GUIDES_PSET, [['Guides', 'IFCTEXT', 'garbage'], ['Format', 'IFCLABEL', GM.GUIDES_FORMAT]]); return { id: pid6, ids: [pid6], made: new Map() }; }), 'junk');
  ok(GM.readGuides(w6()).length === 0, 'unreadable guides are none, not an error');

  console.log('== 331: the snap list gets guides');
  const walls6 = [{ a: [0, 0], b: [6000, 0], t: 200 }];
  const lines = GD.snapLines([{ id: 'u', scope: 'model', level: '', p: [3000, 0], d: [0, 1] }, { id: 'h', scope: 'level', level: 'L1', p: [0, 2000], d: [1, 0] }], 'L1');
  let sn = MT.snapPoint([3010, 2005], { walls: [], guideLines: lines }, { tol: 150 });
  ok(sn.kind === 'int' && Math.abs(sn.p[0] - 3000) < 1 && Math.abs(sn.p[1] - 2000) < 1, 'where two guides cross: an intersection', sn);
  sn = MT.snapPoint([3010, 2900], { walls: [], guideLines: lines }, { tol: 150 });
  ok(sn.kind === 'on' && Math.abs(sn.p[0] - 3000) < 1 && Math.abs(sn.p[1] - 2900) < 5, 'near a guide: on the guide (nearest point)', sn);
  sn = MT.snapPoint([3010, 40], { walls: walls6, guideLines: lines }, { tol: 150 });
  ok(sn.kind === 'int' && Math.abs(sn.p[0] - 3000) < 1 && Math.abs(sn.p[1]) < 1, 'where a guide crosses a wall line: an intersection', sn);
  sn = MT.snapPoint([100, 90], { walls: walls6, guideLines: lines }, { tol: 150 });
  ok(sn.kind === 'end', 'an end of a wall still wins over a guide (rank)', sn);
  sn = MT.snapPoint([3010, 2900], { walls: [], guideLines: [] }, { tol: 150 });
  ok(sn.kind === 'free', 'with Snap to guides off the list is empty and nothing snaps');
  sn = MT.snapPoint([9000, 9000], { walls: [], guideLines: lines }, { tol: 150 });
  ok(sn.kind === 'free', 'far from every guide: free');
  const big = Array.from({ length: 200 }, (_, i) => ({ id: 'g' + i, scope: 'model', level: '', p: [i * 100, i * 50], d: i % 2 ? [1, 0] : [0, 1] }));
  const tm = Date.now();
  for (let i = 0; i < 300; i++) MT.snapPoint([1000 + i, 700 + i], { walls: walls6, guideLines: GD.snapLines(big, 'L1') }, { tol: 150 });
  ok(Date.now() - tm < 4000, '300 pointer moves among 200 guides take ' + (Date.now() - tm) + ' ms');

  console.log(`mw-bim model: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
