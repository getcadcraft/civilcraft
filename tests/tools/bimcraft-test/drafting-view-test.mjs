/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drafting-view-test.mjs — BimCraft drafting views (MW.236), DOM-free, run by
 *   node bin/test-bimcraft.mjs --drafting-views
 * drafting-views.js (the views kept in the IFC, duplicate, delete, insert from another file, copy), drafting.js (masking regions,
 * their order, what they hide), and the view on a sheet, in its PDF and in DXF.
 */
import path from 'node:path';

export async function draftingViewMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const [N, OPS, DR, DV, PA, RS, CAD, PDF, VM, F] = await Promise.all(['new-model.js', 'model-ops.js', 'drafting.js', 'drafting-views.js', 'plan-annos.js', 'res-sheets.js', 'plan-cad.js', 'model-pdf.js', 'views-model.js', 'view-folders.js'].map(load));
  const { IfcEditor } = await load('ifc-edit.js');
  const { ModelWriter } = await load('model-write.js');
  const dec = (b) => new TextDecoder().decode(b);
  async function open(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const fresh = (name) => open(new TextEncoder().encode(N.newBuilding({ name, levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-12-08T12:00:00Z') })));
  const refusal = (ed, o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

  console.log('== MW.236 drafting views');
  const A = await fresh('A'), L = A.levels[0].guid;
  ok(!DV.readDraftingViews(A.w()).length && !/CadCraft_DraftingViews/.test(dec(A.ed.save())), 'a project with no drafting view carries nothing of them');
  const before = dec(A.ed.save());
  const again = await open(new TextEncoder().encode(before));
  const strip = (s) => s.replace(/FILE_NAME\([\s\S]*?\);/, '');
  ok(strip(dec(again.ed.save())) === strip(before), 'a file saved before this row opens and saves without change');

  let n0 = A.ed.changes.length;
  const made = A.ed.modelChange(DV.saveDraftingView({ name: '  Eaves\u0001 detail ', scale: 5, level: L }));
  const view = made.view, key = DV.draftingKey(view);
  ok(A.ed.changes.length === n0 + 1 && view === 'drafting-1' && DV.readDraftingViews(A.w())[0].name === 'Eaves detail' && DV.readDraftingViews(A.w())[0].scale === 5, 'a new drafting view at 1:5: one undo step, its name cleaned');
  ok(refusal(A.ed, DV.saveDraftingView({ name: '', scale: 5, level: L })) === 'model.err.dv.name' && refusal(A.ed, DV.saveDraftingView({ name: 'x', scale: 0, level: L })) === 'model.err.dv.scale' && refusal(A.ed, DV.saveDraftingView({ name: 'x', scale: 5, level: 'gone' })) === 'model.err.nolevel', 'no name, no scale, no level: refused');
  const second = A.ed.modelChange(DV.saveDraftingView({ name: 'eaves detail', scale: 10, level: L }));
  ok(second.name === 'eaves detail 2', 'a name already taken gets a number', second.name);

  const line = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'lines', pts: [[0, 0], [6, 0]] }));
  ok(!!line.guid && refusal(A.ed, DR.addDrafting({ level: L, view: 'plan:' + L, kind: 'lines', pts: [[0, 0], [6, 0]] })) === 'model.err.dr.short', 'a 6 mm line: drawn in a drafting view, still refused in a plan');
  const hatch = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'hatch', pts: square(0, 0, 600), pattern: 'diagonal', scale: 0.1 }));
  const mask = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'mask', pts: square(200, 200, 200) }));
  A.ed.modelChange(PA.savePlanAnno({ level: L, view: key, kind: 'dim', refs: [{ k: 'p', p: [0, 0] }, { k: 'p', p: [600, 0] }], axis: 'x', offset: -80 }));
  A.ed.modelChange(PA.savePlanAnno({ level: L, view: key, kind: 'text', p: [0, 700], text: 'FASCIA BOARD' }));
  const mine = () => DR.readDrafting(A.w()).filter((d) => d.view === key);
  const kinds = () => mine().map((d) => d.kind).join();
  ok(kinds() === 'lines,hatch,mask' && mine()[2].edge === true && !/'Order'/.test(dec(A.ed.save())), 'line, hatch, masking region in the order drawn; no Order written for it', kinds());

  const items = () => mine().map((d, i) => DR.draftingItem(d, i));
  const crossing = (its) => { const h = DR.outsideMasks(its, 1); let c = 0; for (let j = 0; j + 3 < h.segs.length; j += 4) { const x = (h.segs[j] + h.segs[j + 2]) / 2, y = (h.segs[j + 1] + h.segs[j + 3]) / 2; if (x > 200.01 && x < 399.99 && y > 200.01 && y < 399.99) c++; } return c; };
  let its = items();
  ok(its[2].mask && !its[2].noEdge && DR.outsideMasks(its, 1).segs.length > 0 && crossing(its) === 0, 'the masking region cuts the hatch under it out of what is written');
  A.ed.modelChange(DR.orderDrafting([mask.guid], 'back'));
  ok(kinds() === 'mask,lines,hatch', 'send to back: the mask is first, so the hatch is whole again', kinds());
  its = items(); ok(DR.outsideMasks(its, 2) === its[2], 'nothing after the hatch to cut it');
  A.ed.modelChange(DR.orderDrafting([mask.guid], 'front'));
  ok(kinds() === 'lines,hatch,mask', 'bring to front: on top again', kinds());
  const late = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'lines', pts: [[100, 300], [500, 300]] }));
  ok(mine().at(-1).guid === late.guid, 'what is drawn after is above the mask');
  A.ed.modelChange(DR.removeDrafting([late.guid]));
  A.ed.modelChange(DR.changeDrafting([mask.guid], { edge: false }));
  ok(mine().find((d) => d.guid === mask.guid).edge === false && items().find((d) => d.mask).noEdge, 'the edge can be switched off and reads back');

  // round trip
  const bytes = A.ed.save(), B = await open(bytes);
  const back = DR.readDrafting(B.w()).filter((d) => d.view === key);
  ok(DV.readDraftingViews(B.w()).map((v) => v.id + ':' + v.name + ':' + v.scale).join() === 'drafting-1:Eaves detail:5,drafting-2:eaves detail 2:10' && back.map((d) => d.kind).join() === 'lines,hatch,mask' && back[2].edge === false && PA.readPlanAnnos(B.w()).filter((a) => a.view === key).length === 2, 'saved and opened again: views, drawing, order, edge, dimension and text');

  // from another project file
  const C = await fresh('C'), LC = C.levels[0].guid;
  C.ed.modelChange(DV.saveDraftingView({ name: 'Eaves detail', scale: 20, level: LC }));
  const packs = DV.packViews(B.w(), [view]);
  n0 = C.ed.changes.length;
  const ins = C.ed.modelChange(DV.addPackedViews(packs, { level: LC }));
  const got = DV.readDraftingViews(C.w()).find((v) => v.id === ins.views[0].id);
  const gk = DV.draftingKey(got.id);
  ok(C.ed.changes.length === n0 + 1 && got.name === 'Eaves detail 2' && got.scale === 5, 'inserted from another file in one step, with its scale; the name that was taken gets a number', got.name);
  ok(DR.readDrafting(C.w()).filter((d) => d.view === gk).map((d) => d.kind).join() === 'lines,hatch,mask' && PA.readPlanAnnos(C.w()).filter((a) => a.view === gk).map((a) => a.kind).sort().join() === 'dim,text', 'its lines, hatch, mask, dimension and text came with it');
  C.ed.undo();
  ok(DV.readDraftingViews(C.w()).length === 1 && !DR.readDrafting(C.w()).length, 'undo takes the inserted view out');

  // copy a selection of a plan into a drafting view
  const pl = A.ed.modelChange(DR.addDrafting({ level: L, view: 'plan:' + L, kind: 'lines', pts: [[0, 0], [1000, 0]] }));
  const cp = A.ed.modelChange(DV.copyToDraftingView({ guids: [pl.guid], name: 'From the plan', scale: 20, level: L }));
  ok(cp.copied === 1 && DR.readDrafting(A.w()).filter((d) => d.view === DV.draftingKey(cp.view)).length === 1 && DR.readDrafting(A.w()).filter((d) => d.view === 'plan:' + L).length === 1, 'copy to a drafting view: a copy there, the original stays');
  ok(refusal(A.ed, DV.copyToDraftingView({ guids: [], name: 'x', level: L })) === 'model.err.dv.nothing', 'nothing picked: refused');

  // duplicate, folders, delete
  const dup = A.ed.modelChange(DV.duplicateDraftingView(view, 'Eaves, north'));
  ok(DR.readDrafting(A.w()).filter((d) => d.view === DV.draftingKey(dup.view)).length === 3 && PA.readPlanAnnos(A.w()).filter((a) => a.view === DV.draftingKey(dup.view)).length === 2, 'duplicate: all it holds, in a view of its own');
  ok(F.isFolderViewKey(key) && VM.SHEET_KINDS.includes('drafting'), 'it can go in a view folder and on a sheet');
  A.ed.modelChange(DV.deleteDraftingView(dup.view));
  const next = A.ed.modelChange(DV.saveDraftingView({ name: 'New', scale: 5, level: L }));
  ok(!DR.readDrafting(A.w()).some((d) => d.view === DV.draftingKey(dup.view)) && next.view !== dup.view, 'delete takes its drawing with it; its id is not handed out again', next.view);

  // sheet, PDF, DXF
  A.ed.modelChange(DR.changeDrafting([mask.guid], { edge: true }));
  const scene = { draftingView: true, walls: [], symbols: [], rooms: [], dims: [], scale: 5, drafting: items() };
  const input = { plans: [], draftings: [{ ref: view, title: 'Eaves detail', scene }] };
  const sh = RS.composeSheet({ number: 'A-501', views: [{ kind: 'drafting', ref: view, x: 200, y: 140, ratio: 0 }] }, input, { paper: 'tabloid', units: 'mm' });
  const width = sh.views[0] ? sh.views[0].box[2] - sh.views[0].box[0] : 0;
  ok(sh.views.length === 1 && sh.views[0].ratio === 5 && width > 120 && width < 140 && sh.items.some((it) => it.t === 'text' && it.s === 'Eaves detail') && sh.items.some((it) => it.t === 'text' && it.s === '1:5'), 'on a sheet: at 1:5, framed on the 600 mm drawing, title and scale under it', String(width));
  const pdf = dec(RS.setPdf([sh], { paper: 'tabloid' }));
  ok(pdf.startsWith('%PDF') && /1 g\b/.test(pdf), 'the sheet PDF fills the mask white');
  ok(dec(PDF.planPdf(scene, { title: 'Eaves detail', units: 'mm' }).bytes).startsWith('%PDF'), 'the view prints to its own PDF');
  const dxf = CAD.cadFile(CAD.planCad(scene, { units: 'mm', ratio: 5 }), 'dxf');
  const txt = dec(dxf.bytes);
  ok(/A-DETL/.test(txt) && (dxf.report.counts.LINE || dxf.report.counts.LWPOLYLINE || 0) > 0, 'the view saves as DXF', JSON.stringify(dxf.report.counts));
  const dwg = CAD.cadFile(CAD.planCad(scene, { units: 'mm', ratio: 5 }), 'dwg');
  ok(dwg.bytes.length > 1000 && !Object.keys(dwg.report.skipped || {}).length, 'and as DWG', JSON.stringify(dwg.report));

  // MW.562 lane 1: arcs and circles
  console.log('== MW.562 arcs and circles');
  const near = (x, y, e = 0.01) => Math.abs(x - y) < e;
  const t3 = DR.arcThrough([100, 0], [0, 100], [-100, 0]);
  ok(t3 && near(t3.r, 100) && near(t3.c[0], 0) && near(t3.c[1], 0) && near(t3.a0, 0) && near(t3.a1, 180), 'three points over the top: centre 0,0, radius 100, 0° to 180°', JSON.stringify(t3));
  const t4 = DR.arcThrough([100, 0], [0, -100], [-100, 0]);
  ok(t4 && near(t4.a0, 180) && near(t4.a1, 360), 'three points under: the arc is kept counter-clockwise (180° to 360°)', JSON.stringify(t4));
  ok(DR.arcThrough([0, 0], [10, 0], [20, 0]) === null, 'three points in a line: no arc');
  const r2 = DR.arcFromRadius([0, 0], [100, 0], 100, [50, 80]);
  ok(r2 && near(r2.r, 100) && near(r2.c[1], -Math.sqrt(7500), 0.05) && DR.arcFromRadius([0, 0], [100, 0], 40, [50, 5]) === null, 'two points and a radius: the side of the pointer, a radius under half the chord refused');
  const arc = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'arc', center: [300, 300], radius: 150, a0: 30, a1: 200 }));
  const circ = A.ed.modelChange(DR.addDrafting({ level: L, view: key, kind: 'circle', center: [100, 100], radius: 20 }));
  const cur = () => DR.readDrafting(A.w()).filter((d) => d.view === key);
  let ga = cur().find((d) => d.guid === arc.guid), gc = cur().find((d) => d.guid === circ.guid);
  ok(ga?.kind === 'arc' && near(ga.radius, 150) && near(ga.center[0], 300) && near(ga.a0, 30, 0.001) && near(ga.a1, 200, 0.001) && !ga.closed, 'an arc reads back as kind arc with centre, radius, angles', JSON.stringify(ga && { k: ga.kind, c: ga.center, r: ga.radius, a0: ga.a0, a1: ga.a1 }));
  ok(gc?.kind === 'circle' && near(gc.radius, 20) && gc.closed && gc.pts.length >= 12, 'a circle reads back as kind circle, closed', JSON.stringify(gc && { k: gc.kind, r: gc.radius, n: gc.pts.length }));
  const maxOff = Math.max(...ga.pts.map((p) => Math.abs(Math.hypot(p[0] - 300, p[1] - 300) - 150)));
  ok(ga.pts.every((p) => Number.isFinite(p[0])) && maxOff < 0.01 && near(Math.atan2(ga.pts[0][1] - 300, ga.pts[0][0] - 300) * 180 / Math.PI, 30, 0.01), 'its chords lie on the curve and start at the first angle', String(maxOff));
  const ifcText = dec(A.ed.save());
  ok(/IFCTRIMMEDCURVE\(#\d+,\(#\d+\),\(#\d+\),\.T\.,\.CARTESIAN\.\)/.test(ifcText) && /IFCCIRCLE\(#\d+,150\.\)/.test(ifcText) && /IFCCIRCLE\(#\d+,20\.\)/.test(ifcText) && /IFCGEOMETRICCURVESET/.test(ifcText), 'in the file: an IfcTrimmedCurve on an IfcCircle, and an IfcCircle, in the curve set');
  const re = await open(new TextEncoder().encode(ifcText));
  const reArcs = DR.readDrafting(re.w()).filter((d) => d.view === key && (d.kind === 'arc' || d.kind === 'circle'));
  ok(reArcs.length === 2 && reArcs.some((d) => d.kind === 'arc' && near(d.a1, 200, 0.001)), 'saved and opened again: both are there');
  ok(refusal(A.ed, DR.addDrafting({ level: L, view: key, kind: 'circle', center: [0, 0], radius: 0 })) === 'model.err.dr.short' && refusal(A.ed, DR.addDrafting({ level: L, view: 'plan:' + L, kind: 'circle', center: [0, 0], radius: 0.4 })) === 'model.err.dr.short', 'a radius of 0 (or under 1 mm in a plan) is refused');
  A.ed.modelChange(DR.moveDrafting([arc.guid, circ.guid], 50, -20));
  ga = cur().find((d) => d.guid === arc.guid); gc = cur().find((d) => d.guid === circ.guid);
  ok(near(ga.center[0], 350) && near(ga.center[1], 280) && near(gc.center[0], 150), 'move carries centres along');
  const n1 = A.ed.changes.length;
  A.ed.modelChange(DR.removeDrafting([circ.guid]));
  ok(A.ed.changes.length === n1 + 1 && !cur().some((d) => d.guid === circ.guid), 'delete is one undo step');
  const item = DR.draftingItem(ga, 'k');
  ok(item.kind === 'lines' && item.arc && near(item.arc.a1, 200 * Math.PI / 180, 1e-6) && item.lines[0].length === ga.pts.length, 'the plan scene gets chords plus the true arc');
  const sc2 = { draftingView: true, walls: [], symbols: [], rooms: [], dims: [], scale: 5, drafting: [item, DR.draftingItem({ ...gc, guid: 'x' }, 'k2')] };
  const dxf2 = CAD.cadFile(CAD.planCad(sc2, { units: 'mm', ratio: 5 }), 'dxf');
  ok((dxf2.report.counts.ARC || 0) === 1 && (dxf2.report.counts.CIRCLE || 0) === 1, 'DXF: one ARC and one CIRCLE', JSON.stringify(dxf2.report.counts));
  ok(dec(PDF.planPdf(sc2, { title: 'Arcs', units: 'mm' }).bytes).startsWith('%PDF'), 'the PDF prints them');
  const TURN = await load('plan-turn.js');
  const tc = TURN.turnScene({ ...sc2, turn: 90 });
  { const a = tc.drafting[0].arc; ok(near(a.a0, item.arc.a0 + Math.PI / 2, 1e-9) && near(a.a1 - a.a0, item.arc.a1 - item.arc.a0, 1e-9), 'a view turned 90°: the arc keeps its sweep'); }
  const specs = DV.packViews(A.w(), [view]);
  ok(JSON.stringify(specs).includes('"radius":150'), 'copied with the view: centre, radius and angles go along');

  // MW.562 lane 2: detail pieces
  console.log('== MW.562 detail pieces');
  const PC = await load('drafting-pieces.js');
  const pv = 'plan:' + L;
  const rect = (x0, y0, x1, y1) => ({ kind: 'lines', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true });
  const stud = [rect(0, 0, 45, 90), { kind: 'lines', pts: [[0, 0], [45, 90]] }, { kind: 'lines', pts: [[0, 90], [45, 0]] }, { kind: 'arc', center: [22.5, 45], radius: 10, a0: 0, a1: 90 }];
  const sv = A.ed.modelChange(PC.savePiece({ name: 'Stud', base: [0, 0], items: stud }));
  ok(sv.piece === 'piece-1' && sv.replaced === false && PC.readPieces(A.w()).length === 1, 'a piece is saved on the project', JSON.stringify(sv));
  ok(refusal(A.ed, PC.savePiece({ name: ' ', base: [0, 0], items: stud })) === 'model.err.dr.pname' && refusal(A.ed, PC.savePiece({ name: 'x', base: [0, 0], items: [] })) === 'model.err.dr.pempty', 'no name, no items: refused');
  const nB = A.ed.changes.length;
  const p1 = A.ed.modelChange(PC.placePiece({ piece: 'piece-1', view: pv, level: L, at: [1000, 1000], angle: 0, mirror: false }));
  ok(A.ed.changes.length === nB + 1, 'placing is one undo step');
  const p2 = A.ed.modelChange(PC.placePiece({ piece: 'piece-1', view: pv, level: L, at: [2000, 1000], angle: 90, mirror: false }));
  const p3 = A.ed.modelChange(PC.placePiece({ piece: 'piece-1', view: pv, level: L, at: [3000, 1000], angle: 0, mirror: true }));
  const placed = () => DR.readDrafting(A.w()).filter((d) => d.kind === 'piece');
  ok(placed().length === 3 && placed().every((d) => d.view === pv), 'three places, each one item of its view', String(placed().length));
  const pcs = PC.readPieces(A.w())[0];
  const e1 = PC.expandPiece(pcs, placed().find((d) => d.guid === p1.guid)), e2 = PC.expandPiece(pcs, placed().find((d) => d.guid === p2.guid)), e3 = PC.expandPiece(pcs, placed().find((d) => d.guid === p3.guid));
  ok(near(e1[0].pts[2][0], 1045) && near(e1[0].pts[2][1], 1090), 'placed as drawn: the far corner stands where it was');
  ok(near(e2[0].pts[2][0], 2000 - 90) && near(e2[0].pts[2][1], 1045), 'turned 90° about the base point', JSON.stringify(e2[0].pts[2]));
  ok(near(e3[0].pts[2][0], 3000 - 45) && near(e3[0].pts[2][1], 1090), 'mirrored about the vertical through the base', JSON.stringify(e3[0].pts[2]));
  ok(near(e1[3].a0, 0) && near(e1[3].a1, 90) && near(e3[3].a0, 90) && near(e3[3].a1, 180) && near(e2[3].a0, 90) && near(e2[3].a1, 180), 'an arc keeps its sense when turned or mirrored', JSON.stringify([e1[3], e2[3], e3[3]].map((a) => [a.a0, a.a1])));
  A.ed.modelChange(DR.changeDrafting([p1.guid], { angle: 180, mirror: true }));
  { const d = placed().find((x) => x.guid === p1.guid); ok(near(d.angle, 180) && d.mirror === true, 'Properties: angle and mirror change'); }
  A.ed.modelChange(DR.moveDrafting([p1.guid], 10, 20));
  { const d = placed().find((x) => x.guid === p1.guid); ok(near(d.x, 1010) && near(d.y, 1020), 'move carries the place'); }
  const itxt = dec(A.ed.save());
  ok((itxt.match(/Detail piece/g) || []).length === 3 && /IFCGEOMETRICCURVESET\(\(#\d+(,#\d+){3}\)\)/.test(itxt), 'in the file: each place is an annotation with the piece\'s curves');
  // edit: the same name replaces, every place follows
  const ed1 = A.ed.modelChange(PC.savePiece({ name: 'stud', base: [0, 0], items: [...stud, { kind: 'lines', pts: [[0, 45], [45, 45]] }] }));
  ok(ed1.replaced && ed1.piece === 'piece-1' && PC.readPieces(A.w()).length === 1 && PC.readPieces(A.w())[0].items.length === 5, 'saving under the same name replaces the piece');
  ok(PC.expandPiece(PC.readPieces(A.w())[0], placed()[1]).length === 5, 'every place now has the extra line');
  // explode one
  const ex = A.ed.changes.length;
  A.ed.modelChange(PC.explodePiece([p2.guid]));
  ok(A.ed.changes.length === ex + 1 && placed().length === 2, 'explode is one undo step and leaves two places');
  const plain = DR.readDrafting(A.w()).filter((d) => d.view === pv && d.kind !== 'piece' && d.storey !== undefined);
  ok(plain.filter((d) => d.kind === 'lines').length === 5 && plain.filter((d) => d.kind === 'arc').length === 1, 'the exploded one is plain lines and an arc', plain.map((d) => d.kind).join());
  A.ed.modelChange(PC.savePiece({ name: 'Stud', base: [0, 0], items: [...stud, rect(5, 5, 6, 6)] }));
  ok(placed().length === 2 && PC.expandPiece(PC.readPieces(A.w())[0], placed()[0]).length === 5, 'others still follow after another edit');
  // order: a hatch and a mask keep theirs
  A.ed.modelChange(PC.savePiece({ name: 'Brick', base: [0, 0], items: [{ kind: 'hatch', pts: [[0, 0], [100, 0], [100, 50], [0, 50]], pattern: 'diagonal', scale: 1 }, { kind: 'mask', pts: [[10, 10], [40, 10], [40, 40], [10, 40]], edge: true }, rect(0, 0, 100, 50)] }));
  const brick = PC.readPieces(A.w()).find((p) => p.name === 'Brick');
  ok(brick.items.map((i) => i.kind).join() === 'hatch,mask,lines', 'hatch and mask keep their order in the piece');
  const bp = A.ed.modelChange(PC.placePiece({ piece: brick.id, view: pv, level: L, at: [0, 0], angle: 0, mirror: false }));
  const ge = PC.plainItems(A.w(), [bp.guid, p1.guid]);
  ok(ge.length === 3 + 5, 'plainItems expands a placed piece for saving again');
  // reload
  const re2 = await open(new TextEncoder().encode(dec(A.ed.save())));
  ok(PC.readPieces(re2.w()).length === 2 && DR.readDrafting(re2.w()).filter((d) => d.kind === 'piece').length === 3, 'saved and opened again: pieces and places are there');
  // an older reader: a piece item has a curve set it can draw as lines only, the list is ignored (checked by reading the file without the pieces module)
  ok(refusal(A.ed, PC.placePiece({ piece: 'piece-99', view: pv, level: L, at: [0, 0] })) === 'model.err.dr.pgone', 'a piece that is not there cannot be placed');
  ok(JSON.stringify(DV.packViews(A.w(), [view])).includes('"piece"') === false, 'views packed for another file carry no placed piece');

  // MW.562 lane 3: the stretch line and the length of a place
  console.log('== MW.562 stretch');
  {
    const X = (p) => PC.readPieces(A.w()).find((x) => x.id === p);
    const post = [rect(0, 0, 45, 90), { kind: 'lines', pts: [[0, 0], [45, 90]] }, { kind: 'lines', pts: [[0, 90], [45, 0]] }, { kind: 'hatch', pts: [[0, 0], [45, 0], [45, 90], [0, 90]], pattern: 'diagonal', scale: 1 }];
    ok(refusal(A.ed, PC.savePiece({ name: 'Post', base: [0, 0], items: post, stretch: { line: [[-10, 200], [60, 200]] } })) === 'model.err.dr.pstretch', 'a stretch line that does not cross the piece is refused');
    const id = A.ed.modelChange(PC.savePiece({ name: 'Post', base: [0, 0], items: post, stretch: { line: [[-10, 45], [60, 45]] } })).piece;
    const s0 = PC.stretchOf(X(id));
    ok(near(s0.length, 90) && near(s0.n[1], 1) && s0.min <= 1.001, 'saved length 90, the direction away from the base', JSON.stringify(s0));
    const nU = A.ed.changes.length;
    const made = [90, 140, 190].map((plen, i) => A.ed.modelChange(PC.placePiece({ piece: id, view: pv, level: L, at: [5000 + i * 100, 0], angle: 0, mirror: false, plen })).guid);
    ok(A.ed.changes.length === nU + 3, 'each place is one undo step');
    const rd = (g) => DR.readDrafting(A.w()).find((d) => d.guid === g);
    const top = (g) => PC.expandPiece(X(id), rd(g));
    ok([90, 140, 190].every((len, i) => { const it = top(made[i]); return near(it[0].pts[2][1], len) && near(it[1].pts[1][1], len) && near(it[1].pts[1][0], 5000 + i * 100 + 45) && near(it[2].pts[0][1], len); }), 'at 90, 140, 190 the crosses reach the corners');
    ok(top(made[2])[3].pts.length === 4 && near(top(made[2])[3].pts[2][1], 190) && near(top(made[2])[3].pts[1][1], 0), 'a hatch across the line keeps its closed boundary');
    A.ed.modelChange(PC.setPieceLength([made[1]], 60));
    ok(near(rd(made[1]).plen, 60) && near(top(made[1])[0].pts[2][1], 60) && near(top(made[1])[0].pts[0][1], 0) && near(top(made[2])[0].pts[2][1], 190), 'shorter: that place only');
    ok(refusal(A.ed, PC.setPieceLength([made[1]], 0.1)) === 'model.err.dr.plen' && refusal(A.ed, PC.placePiece({ piece: id, view: pv, level: L, at: [0, 0], plen: -5 })) === 'model.err.dr.plen', 'too short is refused');
    A.ed.modelChange(DR.changeDrafting([made[2]], { angle: 90 }));
    A.ed.modelChange(DR.moveDrafting([made[2]], 10, 0));
    ok(near(rd(made[2]).plen, 190) && near(top(made[2])[0].pts[2][0], 5210 - 190), 'turned and moved, it keeps its length', JSON.stringify(top(made[2])[0].pts[2]));
    ok(near(PC.lengthTo(X(id), { x: 100, y: 100, angle: 90, mirror: false }, [-40, 100]), 140), 'a second click gives the length, also turned');
    A.ed.modelChange(PC.savePiece({ name: 'post', base: [0, 0], items: [...post, { kind: 'lines', pts: [[0, 45], [45, 45]] }] }));
    ok(!!X(id).stretch && near(rd(made[2]).plen, 190) && near(top(made[2])[0].pts[2][0], 5210 - 190), 'saved again without a line: the stretch line and the lengths stay');
    const re3 = await open(new TextEncoder().encode(dec(A.ed.save())));
    const back = PC.readPieces(re3.w()).find((x) => x.id === id), lens = DR.readDrafting(re3.w()).filter((d) => d.piece === id).map((d) => d.plen).sort((a, b) => a - b);
    ok(!!back?.stretch && lens.join() === '60,90,190', 'saved and opened again: the line and each length', lens.join());
    A.ed.modelChange(PC.explodePiece([made[2]]));
    ok(DR.readDrafting(A.w()).some((d) => d.kind === 'hatch' && near(Math.min(...d.pts.map((q) => q[0])), 5210 - 190)), 'Explode keeps the stretched length');
  }

  // MW.657: insulation along a path, a repeating detail, a drawing exploded
  console.log('== MW.657 insulation, repeating detail, explode');
  {
  const DP = await load('drafting-path.js'), EX = await load('drafting-explode.js'), UL = await load('model-underlay.js'), MT = await load('model-trace.js'), DXF = await load('dxf-model.js');
  { // loops on a quarter circle: every point stays in the band round the arc, and the loops reach both faces all the way along
    const path = DR.arcPoints([0, 0], 500, 0, 90), line = DP.insulationLoops(path, false, { width: 100, ratio: 0.4 });
    const rr = line.map((p) => Math.hypot(p[0], p[1]));
    ok(rr.every((r) => r > 449.5 && r < 550.5), 'loops on an arc stay within half the width of it', Math.min(...rr).toFixed(2) + ' ' + Math.max(...rr).toFixed(2));
    let both = true;
    for (let d = 0; d < 90; d += 15) { const here = line.filter((p) => { const g = Math.atan2(p[1], p[0]) * 180 / Math.PI; return g >= d && g < d + 15; }).map((p) => Math.hypot(p[0], p[1])); if (!(Math.min(...here) < 453 && Math.max(...here) > 547)) both = false; }
    ok(both, 'they touch both faces in every part of the arc');
    const el = DP.insulationLoops([[0, 0], [1000, 0], [1000, 800]], false, { width: 100 });
    ok(el.every((p) => Math.min(Math.abs(p[1]) + Math.max(0, p[0] - 1000), Math.abs(p[0] - 1000) + Math.max(0, -p[1])) <= 50.5 || Math.hypot(p[0] - 950, p[1] - 50) <= 100.5), 'round an L the loops follow the bend');
    ok(DP.insulationLoops([[0, 0], [1000, 0]], false, { width: 50 }).every((p) => Math.abs(p[1]) <= 25.001), 'at width 50 they are 50 wide');
    ok(DP.insulationLoops([[0, 0], [1e7, 0]], false, { width: 1 }).length < DP.MAX_LOOPS * 14, 'a very long path is capped');
    ok(DP.repeatPlaces([[0, 0], [2000, 0]], false, { spacing: 225 }).length === 9, '2 m at 225 mm: 9 copies');
    const fit = DP.repeatPlaces([[0, 0], [2000, 0]], false, { spacing: 225, fit: true });
    ok(fit.length === 10 && near(fit[9].x, 2000), 'fit: the last stands on the end');
    ok(DP.repeatPlaces([[0, 0], [1000, 0], [1000, 1000], [0, 1000]], true, { spacing: 1000 }).length === 4, 'a closed path does not double its start');
  }
  const M7 = await fresh('M7'), BL = M7.levels[0].guid, bv = 'plan:' + BL;
  const read = () => DR.readDrafting(M7.w());
  const n1 = M7.ed.changes.length;
  const ins = M7.ed.modelChange(DR.addDrafting({ level: BL, view: bv, kind: 'insul', path: [[0, 0], [1000, 0], [1000, 800]], width: 100, ratio: 0.4 }));
  let d = read().find((x) => x.guid === ins.guid);
  ok(M7.ed.changes.length === n1 + 1 && d.kind === 'insul' && d.width === 100 && d.path.length === 3 && d.pts.length > 100, 'an insulation line: one undo step, its path and width kept');
  M7.ed.modelChange(DR.changeDrafting([ins.guid], { width: 50 }));
  d = read().find((x) => x.guid === ins.guid);
  ok(d.width === 50 && d.pts.every((p) => p[1] >= -25.01) && d.pts.filter((p) => p[0] < 900).every((p) => Math.abs(p[1]) <= 25.01), 'width 100 to 50: drawn again');
  M7.ed.modelChange(PC.savePiece({ name: 'Brick', base: [0, 0], items: [rect(0, 0, 215, 65)] }));
  const rp = M7.ed.modelChange(DR.addDrafting({ level: BL, view: bv, kind: 'repeat', path: [[0, 2000], [2000, 2000]], piece: 'piece-1', spacing: 225 }));
  const copies = () => { const r = read().find((x) => x.guid === rp.guid); return PC.expandPiece(PC.readPieces(M7.w())[0], r).length; };
  ok(copies() === 9, 'repeating detail: 9 bricks', String(copies()));
  M7.ed.modelChange(DR.changeDrafting([rp.guid], { length: 2500 }));
  ok(copies() === 12, 'a longer path: more copies', String(copies()));
  M7.ed.modelChange(DR.changeDrafting([rp.guid], { end: [0, 3000] }));
  { const r = read().find((x) => x.guid === rp.guid); ok(r.path[1][0] === 0 && r.path[1][1] === 3000 && copies() === 5, 'the end moved: the copies follow the path', String(copies())); }
  M7.ed.modelChange(DR.moveDrafting([rp.guid, ins.guid], 10, 0));
  ok(read().find((x) => x.guid === rp.guid).path[0][0] === 10 && read().find((x) => x.guid === ins.guid).path[0][0] === 10, 'move carries the paths');
  const re3 = await open(new TextEncoder().encode(dec(M7.ed.save())));
  ok(DR.readDrafting(re3.w()).map((x) => x.kind).join() === 'insul,repeat', 'saved and opened again: both are what they were');
  // a drawing, placed under the plan and exploded
  const g = (...p) => p.join('\n') + '\n';
  const dxfText = g(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS',
    0, 'BLOCK', 8, '0', 2, 'POST', 70, 0, 10, 0, 20, 0, 0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 40, 50, 0, 'ENDBLK', 8, '0', 0, 'ENDSEC',
    0, 'SECTION', 2, 'ENTITIES',
    0, 'LINE', 8, 'WALLS', 10, 0, 20, 0, 11, 3000, 21, 0,
    0, 'LWPOLYLINE', 8, 'WALLS', 90, 3, 70, 1, 10, 0, 20, 500, 10, 1000, 20, 500, 10, 1000, 20, 1500,
    0, 'ARC', 8, 'DOORS', 10, 2000, 20, 1000, 40, 900, 50, 0, 51, 90,
    0, 'INSERT', 8, 'POSTS', 2, 'POST', 10, 4000, 20, 0,
    0, 'TEXT', 8, 'NOTES', 10, 100, 20, 2000, 40, 200, 1, 'KITCHEN',
    0, 'HATCH', 8, 'FILL', 10, 0, 20, 0, 30, 0, 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 7, 72, 0, 73, 1, 93, 4, 10, 5000, 20, 0, 10, 5500, 20, 0, 10, 5500, 20, 500, 10, 5000, 20, 500, 97, 0, 75, 0, 76, 1, 98, 0,
    0, 'ENDSEC', 0, 'EOF');
  const under = UL.underlayParts(DXF.readDxfModel(dxfText), { unitMm: 1 });
  ok(under.detail.texts.length === 1 && under.detail.hatches.length === 1 && under.detail.circular.length === 2 && under.detail.lineLayers[0] === 'WALLS', 'the drawing read: words, a hatch, two true curves, layers', JSON.stringify([under.detail.texts.length, under.detail.hatches.length, under.detail.circular.length]));
  const same = (q) => q, flatSame = (f) => f;
  M7.ed.modelChange(MT.traceDrawing({ storey: BL, walls: [], underlay: { name: 'plan.dxf', units: 'mm', lines: under.lines, curves: under.curves, points: under.points, detail: EX.packDetail(under, same, flatSame) } }));
  const u = MT.readUnderlays(M7.w())[0];
  ok(/"v":1/.test(u.detail), 'what Explode needs is kept on the drawing');
  const before3 = read().length, n2 = M7.ed.changes.length;
  const res = M7.ed.modelChange(EX.explodeUnderlay({ guid: u.guid, view: bv, level: BL }));
  const made2 = read().slice(before3);
  const by = (k) => made2.filter((x) => x.kind === k);
  ok(M7.ed.changes.length === n2 + 1 && res.items === made2.length && res.texts === 1, 'explode is one undo step', JSON.stringify([res.items, res.texts, made2.length]));
  ok(by('lines').length === 2 && by('arc').length === 1 && by('circle').length === 1 && by('hatch').length === 1, 'plain lines, an arc, the block\'s circle, a hatch', made2.map((x) => x.kind).join());
  ok(by('arc')[0].style === 'DOORS' && by('circle')[0].style === 'POSTS' && by('lines').every((x) => x.style === 'WALLS') && by('hatch')[0].pattern === 'solid', 'each carries its layer as its line style (a block\'s 0 takes the insert\'s layer)', made2.map((x) => x.style).join());
  ok(near(by('arc')[0].radius, 900, 0.5) && near(by('circle')[0].center[0], 4000, 0.5), 'the arc and circle are true ones', String(by('arc')[0].radius));
  ok(PA.readPlanAnnos(M7.w()).some((x) => x.kind === 'text' && x.text === 'KITCHEN'), 'the words are a text note');
  ok(MT.readUnderlays(M7.w()).length === 1, 'the placed drawing stays');
  M7.ed.undo();
  ok(read().length === before3 && !PA.readPlanAnnos(M7.w()).some((x) => x.text === 'KITCHEN'), 'Undo takes it all away');
  ok(EX.explodeItems({ lines: [[0, 0, 100, 0]], place: { x: 0, y: 0, angle: 0 }, detail: '' }).specs.length === 1, 'a drawing placed by an earlier version: its lines');
  { const t0 = Date.now(), many = EX.explodeItems({ lines: Array.from({ length: 5000 }, (_, i) => [0, i * 20, 100, i * 20]), place: { x: 0, y: 0, angle: 0 }, detail: '' }); ok(many.specs.length === EX.MAX_ITEMS && many.cut === 2000, 'at most 3,000 objects, the rest counted'); }
  { M7.ed.modelChange(MT.traceDrawing({ storey: BL, walls: [], underlay: { name: 'big.dxf', units: 'mm', lines: Array.from({ length: 3000 }, (_, i) => [0, -100 - i * 20, 100, -100 - i * 20]), curves: [], points: [] } }));
    const big = MT.readUnderlays(M7.w()).find((x) => x.name === 'big.dxf'), t0 = Date.now(), r = M7.ed.modelChange(EX.explodeUnderlay({ guid: big.guid, view: bv, level: BL }));
    console.log('       3,000 objects exploded in ' + (Date.now() - t0) + ' ms');
    ok(r.items === 3000, '3,000 lines explode'); }
  }

  console.log('== MW.562 (0.15): an arc as an edge of a hatch or masking region');
  {
    const R = await fresh('R'), RL = R.levels[0].guid;
    const rkey = DV.draftingKey(R.ed.modelChange(DV.saveDraftingView({ name: 'Round', scale: 5, level: RL })).view);
    // known answers: the edge (400,0) -> (400,300) with a bulge point 70.3 mm to its right: bulge = sagitta / half chord = 70.3 / 150 = 0.4687, counter-clockwise (positive)
    const b = DR.bulgeThrough([400, 0], [400 + 70.30, 150], [400, 300]);
    ok(b !== null && Math.abs(b - 0.4687) < 0.001, 'bulgeThrough: an arc from (400,0) through (470.3,150) to (400,300) has bulge 70.3 / 150 = 0.4687: ' + (b && b.toFixed(4)));
    ok(Math.abs(DR.bulgeThrough([400, 300], [400 + 70.30, 150], [400, 0]) + 0.4687) < 0.001 && DR.bulgeThrough([0, 0], [1, 1], [2, 2]) === null, 'run the other way it is negative; three points in a line have none');
    const sag = (bulge, L) => bulge * L / 2;
    const ring = DR.bulgePoints([[0, 0], [400, 0], [400, 300], [0, 300]], [0, 0.5, 0, 0]);
    const far = Math.max(...ring.map((q) => q[0]));
    ok(Math.abs(far - (400 + sag(0.5, 300))) < 0.2, 'bulgePoints: a bulge of 0.5 on a 300 mm edge bulges out by 0.5 x 150 = 75 mm (' + far.toFixed(2) + ')');
    ok(ring.length > 8 && ring[0][0] === 0 && ring.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])), 'the ring is the corners with the chords of the arc between them (' + ring.length + ' points)');
    const ccw = DR.bulgePoints([[0, 0], [400, 0], [400, 300], [0, 300]], [0.5, 0, 0, 0]), cw = DR.bulgePoints([[0, 0], [400, 0], [400, 300], [0, 300]], [-0.5, 0, 0, 0]);
    ok(Math.abs(Math.min(...ccw.map((q) => q[1])) + 100) < 0.2 && Math.abs(Math.max(...cw.filter((q) => q[1] < 250 && q[0] > 0 && q[0] < 400).map((q) => q[1])) - 100) < 0.2, 'a positive bulge bulges to the right of the edge (down on an edge that runs east: -100 mm), a negative one to the left (into the square: +100 mm)');
    ok(DR.cleanBulges([[0, 0], [1, 0], [1, 1]], [0, 0, 0]) === null && DR.cleanBulges([[0, 0], [1, 0], [1, 1]], [0, 99, 0]) === null && DR.cleanBulges([[0, 0], [1, 0], [1, 1]], [0, 2, 0])[1] === 2 && DR.cleanBulges([[0, 0], [1, 0], [1, 1]], [0, 1]) === null, 'read data: no arc, too big a bulge and a wrong length are not kept');
    const h = R.ed.modelChange(DR.addDrafting({ level: RL, view: rkey, kind: 'hatch', pts: [[0, 0], [400, 0], [400, 300], [0, 300]], bulges: [0, 0.5, 0, 0], pattern: 'diagonal', scale: 0.1 }));
    const m = R.ed.modelChange(DR.addDrafting({ level: RL, view: rkey, kind: 'mask', pts: [[1000, 0], [1400, 0], [1400, 300], [1000, 300]], bulges: [0, 0, 0.4, 0] }));
    const get = (g) => DR.readDrafting(R.w()).find((d) => d.guid === g);
    ok(get(h.guid).bulges?.join() === '0,0.5,0,0' && get(h.guid).corners.length === 4 && get(h.guid).pts.length > 8, 'a hatch region with an arc edge reads back with its corners and bulges, and the ring');
    ok(get(m.guid).bulges?.[2] === 0.4, 'a masking region too');
    ok(R.ed.changes.length > 0 && /Bulges/.test(dec(R.ed.save())), 'the bulges are in the property set (the shape is the polygon for other programs)');
    const area = (pts) => Math.abs(pts.reduce((a, q, i) => a + (q[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * q[1]), 0) / 2);
    ok(Math.abs(area(get(h.guid).pts) - (400 * 300 + 15725)) < 150, 'the region holds the arc: its area is the rectangle plus the segment r2/2 (theta - sin theta) = 15725 mm2 (' + Math.round(area(get(h.guid).pts)) + ')');
    // the file as saved and opened again
    const back = await open(new TextEncoder().encode(dec(R.ed.save())));
    const g2 = DR.readDrafting(back.w()).find((d) => d.guid === h.guid);
    ok(g2?.bulges?.[1] === 0.5 && g2.corners[2][0] === 400, 'Save as IFC and open again: the arc edge is still an arc');
    // move: the corners follow
    R.ed.modelChange(DR.moveDrafting([h.guid], 100, 50));
    const mv = get(h.guid);
    ok(mv.corners[0][0] === 100 && mv.corners[0][1] === 50 && mv.bulges[1] === 0.5, 'Move: the corners move with the region and keep their bulges');
    ok(Math.abs(Math.max(...mv.pts.map((q) => q[0])) - (500 + 75)) < 0.3, 'and the ring moved with them');
    // an older reader / a change that does not know the bulges: the polygon is still right
    const stale = dec(R.ed.save()).replace(/IFCTEXT\('\{"c":\[\[100,50\]/, "IFCTEXT('{\"c\":[[101,50]");
    const old = await open(new TextEncoder().encode(stale));
    ok(!DR.readDrafting(old.w()).find((d) => d.guid === h.guid).bulges, 'bulges that no longer describe the ring (edited elsewhere) are dropped: the polygon stays');
    // refused
    ok(refusal(R.ed, DR.addDrafting({ level: RL, view: rkey, kind: 'hatch', pts: [[0, 0], [400, 0], [400, 300]], bulges: [0, 0.5], pattern: 'diagonal', scale: 1 })) === '' && !DR.readDrafting(R.w()).find((d) => d.kind === 'hatch' && d.pts.length === 3 && d.bulges), 'a list of bulges of the wrong length is ignored, not an error');
    // the item for the plan, PDF and DXF
    const it = DR.draftingItem(get(m.guid), 'k');
    ok(it.arcEdge?.bulges[2] === 0.4 && it.rings[0].length > 4, 'the plan item carries the true arc edge and the chorded ring');
    const cad = CAD.planCad({ drafting: [DR.draftingItem(get(h.guid), 'a')], scale: 5 }, { units: 'mm', ratio: 5 });
    const ents = cad.blocks.flatMap((x) => x.entities);
    ok(ents.some((e) => e.type === 'LWPOLYLINE' && e.vertices.length === 4 && e.vertices.some((v) => v.bulge && Math.abs(v.bulge - 0.5) < 1e-6)), 'DWG / DXF: the region edge is a polyline of four corners with a true arc bulge (not a hundred chords)');
    ok(ents.filter((e) => e.layer === 'A-DETL-PATT' && e.type === 'LINE').length > 5, 'the hatching lines inside the arc edge are still written');
  }

  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
