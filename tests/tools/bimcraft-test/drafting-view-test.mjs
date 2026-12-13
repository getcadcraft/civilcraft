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

  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
