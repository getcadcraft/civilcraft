/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --phases` (0.8 EG.59, session bim_PART_2): renovation phases kept in the IFC.
 * Known answers: a drawn box of walls (8000 × 5000, 3000 high, 4 exterior + 1 interior) with one door and one window in the south wall.
 */
import path from 'node:path';

export async function phasesMode({ APP, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { propertyIndex } = await import(path.join(APP, 'ifc-props.js'));
  const P = await import(path.join(APP, 'phases.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const throwsKey = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };

  const text = N.newBuilding({ name: 'Phases', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'p.ifc', now: new Date('2026-10-27T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const [A, B] = snap.levels.map((l) => l.guid);
  const pts = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
  ed.modelChange(OPS.drawWalls({ storey: A, segs: pts.map((p, i) => ({ a: p, b: pts[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: B, extSide: 'right' }));
  ed.modelChange(OPS.drawWalls({ storey: A, segs: [{ a: [4000, 0], b: [4000, 5000] }], typeKey: 'int-2x4', topLevel: B }));
  snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((w) => w.a[1] === 0 && w.b[1] === 0 && w.typeKey === 'ext-2x6');
  ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }));
  ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'win-double-hung', offset: 5500, face: 'right' }));
  snap = OPS.snapshotModel(ed);
  const inner = snap.walls.find((w) => w.typeKey === 'int-2x4'), door = snap.openings.find((o) => o.kind === 'door'), win = snap.openings.find((o) => o.kind === 'window');
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  ok(snap.walls.length === 5 && door && win, 'drawn: five walls, a door, a window');

  console.log('== Set a phase');
  ok(throwsKey(() => P.phaseOp([inner.guid], 'later')) === 'eg59.err.phase', 'an unknown phase is refused');
  ok(throwsKey(() => P.phaseOp([], 'new')) === 'eg59.err.nosel', 'no element is refused');
  const before = ed.undoDepth ?? null;
  let r = ed.modelChange(P.phaseOp([inner.guid], 'demolish'), { label: 'Phase' });
  ok(r.counts.elements === 1 && r.counts.hosted === 0, 'the inner wall is demolition (no openings on it)');
  ok(P.readPhase(W(), W().byGuid(inner.guid)) === 'demolish', 'read back: demolish');
  r = ed.modelChange(P.phaseOp([south.guid], 'existing'), { label: 'Phase' });
  ok(r.counts.elements === 1 && r.counts.hosted === 2, 'south wall existing; its door and window follow (hosted 2)');
  ok(P.readPhase(W(), W().byGuid(door.guid)) === 'existing' && P.readPhase(W(), W().byGuid(win.guid)) === 'existing', 'the door and window read existing');
  r = ed.modelChange(P.phaseOp([door.guid], 'demolish'), { label: 'Phase' });
  ok(P.readPhase(W(), W().byGuid(door.guid)) === 'demolish' && P.readPhase(W(), W().byGuid(win.guid)) === 'existing', 'a door alone can change: door demolish, window still existing');
  const w = W();
  const rest = snap.walls.filter((x) => x.guid !== inner.guid && x.guid !== south.guid).map((x) => x.guid);
  ed.modelChange(P.phaseOp(rest, 'existing', { hosted: false }), { label: 'Phase' });
  ok(rest.every((g) => P.readPhase(W(), W().byGuid(g)) === 'existing'), 'three more walls existing');
  r = ed.modelChange(P.phaseOp(rest, 'existing'), { label: 'Phase' }).counts;
  ok(r.elements === 0, 'setting the same phase again changes nothing');

  console.log('== Undo / redo');
  ed.modelChange(P.phaseOp([inner.guid], 'new'), { label: 'Phase' });
  ok(P.readPhase(W(), W().byGuid(inner.guid)) === 'new', 'inner wall changed demolish → new');
  ed.undo();
  ok(P.readPhase(W(), W().byGuid(inner.guid)) === 'demolish', 'one undo puts demolish back');
  ed.redo();
  ok(P.readPhase(W(), W().byGuid(inner.guid)) === 'new', 'redo makes it new again');
  ed.undo();

  console.log('== Property index, summary, views');
  let bytes = ed.save();
  let e2 = await quiet(IfcModel.create)(WebIFC, null);
  let m2 = await quiet((x) => e2.load(x))(bytes);
  let ed2 = new IfcEditor(WebIFC, e2);
  let ix = propertyIndex(WebIFC, ed2.api, ed2.mid, m2);
  ok(ix.fields.some((f) => f.id === P.STATUS_FIELD && f.group === 'CadCraft_Phase'), 'the index lists CadCraft_Phase.Status (Find / Color by property work with no change)');
  const s = P.summary(ix);
  console.log('   summary', JSON.stringify(s));
  ok(s.demolish === 2 && s.existing === 5, 'summary: demolish 2 (inner wall, door), existing 5 (four walls, window)');
  ok(P.phaseKeys(ix, 'demolish').length === 2 && P.phaseKeys(ix, 'existing').length === 5, 'phaseKeys agree');
  const un = P.phaseKeys(ix, 'unassigned').length;
  ok(un >= 0 && P.summary(ix).unassigned === un, 'unassigned count agrees (' + un + ')');
  const vNew = P.phaseView(ix, 'result'), vDemo = P.phaseView(ix, 'demo'), vAll = P.phaseView(ix, 'all');
  ok(vNew.show.length === 5 + un && vNew.ghost.length === 0, 'result view: existing + new + unassigned, demolition left out');
  ok(vDemo.show.length === 2 && vDemo.ghost.length === 5, 'demolition view: two solid, existing ghosted');
  ok(vAll.show.length === 7 + un, 'all view shows everything');
  const sched = P.demolitionSchedule(ix);
  ok(sched.count === 2, 'demolition schedule lists two elements');

  console.log('== Plan graphics (phase pens, plan view and printed plan)');
  {
    const PEN = await import(path.join(APP, 'phase-pens.js')), PDF = await import(path.join(APP, 'model-pdf.js'));
    ok(P.PHASE_PLAN === PEN.PHASE_PLAN && ['existing', 'demolish', 'new'].every((k) => PEN.PHASE_PLAN[k]?.token && PEN.PHASE_PLAN[k].rgb.length === 3), 'one pen per phase, shared by phases.js and the plan');
    ok(PEN.PHASE_PLAN.demolish.dash && !PEN.PHASE_PLAN.existing.dash && PEN.PHASE_PLAN.new.w > PEN.PHASE_PLAN.existing.w, 'demolish dashed, new heavier than existing');
    const sq = (x) => [[x, 0], [x + 3000, 0], [x + 3000, 200], [x, 200]];
    const mk = (phase) => PDF.planPdf({ walls: [{ key: 1, guid: 'g', poly: sq(0), pieces: [sq(0)], phase }], symbols: [], cut: [], below: [], rooms: [], dims: [] }, { units: 'mm', paper: 'a4' });
    const txt = (r) => new TextDecoder('latin1').decode(r.bytes);
    const none = txt(mk(null)), dem = txt(mk('demolish')), nw = txt(mk('new'));
    ok(/0\.75 0\.22 0\.17 RG/.test(dem) && !/0\.75 0\.22 0\.17 RG/.test(none), 'printed plan: a demolished wall is red');
    ok(/\[[\d. ]+\] 0 d/.test(dem) && dem !== none && nw !== none && nw !== dem, 'printed plan: demolish dashed; each phase prints differently from no phase');
  }

  console.log('== MW.548: the phase view kept with a saved view, and the IFC round trip');
  {
    const V = await import(path.join(APP, 'views-bim.js'));
    const cam = (name, phase) => ({ name, pos: [1, 2, 3], dir: [0, 1, 0], fov: 50, ...(phase ? { phase } : {}) });
    ed.modelChange(V.writeViewsOp({ views: [cam('Existing', 'existing'), cam('Demolition', 'demo'), cam('New', 'result'), cam('Plain'), cam('Odd', 'bogus')], walks: [] }), { label: 'views' });
    const rd = (edr) => V.readViews(edr.api, edr.mid).views;
    const by = (l, n) => l.find((v) => v.name === n);
    let vs = rd(ed);
    ok(vs.length === 5 && by(vs, 'Existing').phase === 'existing' && by(vs, 'Demolition').phase === 'demo' && by(vs, 'New').phase === 'result', 'write and read: three views keep their phase view');
    ok(by(vs, 'Plain').phase === undefined && by(vs, 'Odd').phase === undefined, 'no phase, or an unknown mode, reads as Everything (no field)');
    ok(V.cleanPhase('demolish; DROP') === 'all' && V.cleanPhase(null) === 'all' && V.cleanPhase('result') === 'result', 'cleanPhase: unknown is all');
    ok(V.decodeView(V.encodeView(cam('x', 'demo'))) !== null && V.encodeView(cam('x', 'demo')).split(' ').length === 7, 'the View row stays seven numbers: an older reader reads the view');
    const rows = ed.api.GetLineIDsWithType(ed.mid, WebIFC.IFCPROPERTYSINGLEVALUE);
    const names = []; for (let i = 0; i < rows.size(); i++) names.push(ed.api.GetLine(ed.mid, rows.get(i), false).Name.value);
    ok(names.filter((n) => n.startsWith('Phase: ')).length === 3 && names.filter((n) => n.startsWith('View: ')).length === 5, 'stored as separate Phase: rows beside View: rows');
    ok(names.filter((n) => /^(View|Crop|Narr|Walk): /.test(n)).length === 5, 'an older reader (knows View/Crop/Narr/Walk only) sees exactly the five View rows');
    const bytes2 = ed.save();
    const e3 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((x) => e3.load(x))(bytes2);
    const ed3 = new IfcEditor(WebIFC, e3);
    vs = rd(ed3);
    ok(vs.length === 5 && by(vs, 'Existing').phase === 'existing' && by(vs, 'Demolition').phase === 'demo' && by(vs, 'New').phase === 'result' && !by(vs, 'Plain').phase, 'Save as IFC and open: the views keep their phase view');
    const W3 = () => new ModelWriter(ed3.W, ed3.api, ed3.mid);
    ok(P.readPhase(W3(), W3().byGuid(inner.guid)) === P.readPhase(W(), W().byGuid(inner.guid)), 'Save as IFC and open: an element keeps its phase');
  }

  console.log('== A placed view and a template keep the phase view (0.14 MW.548)');
  {
    const PS = await import(path.join(APP, 'phase-scene.js'));
    const VM = await import(path.join(APP, 'views-model.js'));
    ok(PS.cleanPhaseView('demo') === 'demo' && PS.cleanPhaseView('__proto__') === 'all' && PS.cleanPhaseView(7) === 'all' && PS.cleanPhaseView(undefined) === 'all', 'cleanPhaseView: unknown modes are Everything');
    const sc = { walls: [{ guid: 'e', phase: 'existing' }, { guid: 'd', phase: 'demolish' }, { guid: 'n', phase: 'new' }, { guid: 'u' }], symbols: [{ guid: 's', phase: 'demolish', lines: [] }] };
    const ids = (m, pale) => { const r = PS.phaseSceneOf(sc, m, { pale }); return r.walls.map((w) => w.guid + (w.pale ? '~' : '')).join(',') + '|' + r.symbols.map((w) => w.guid + (w.pale ? '~' : '')).join(','); };
    ok(ids('all') === 'e,d,n,u|s', 'Everything: all drawn');
    ok(ids('result') === 'e,n,u|', 'result: demolition left out (unassigned counts as new)');
    ok(ids('result', true) === 'e,d~,n,u|s~', 'result + pale: the demolished walls and their doors drawn pale');
    ok(ids('demo') === 'e~,d|s', 'what comes out: demolition solid, existing pale, new out');
    ok(ids('existing') === 'e,d,n~,u~|s', 'as surveyed: demolition drawn, new pale');
    ok(PS.phaseSceneOf(sc, 'demo').walls[0] !== sc.walls[0] && sc.walls[0].pale === undefined, 'the model scene is never edited');
    const none = { walls: [{ guid: 'a' }], symbols: [] };
    ok(PS.phaseSceneOf(none, 'result') === none, 'a model with no phase set is drawn as it is');
    // the sheet record
    const w = W();
    ed.modelChange(VM.saveSheet({ id: 'sheet-1', number: 'A-1', title: 'Three', paper: 'a3', views: [
      { kind: 'plan', ref: A, x: 100, y: 100, ratio: 100, phase: 'existing' }, { kind: 'plan', ref: A, x: 200, y: 100, ratio: 100, phase: 'demo', pale: true },
      { kind: 'plan', ref: A, x: 300, y: 100, ratio: 100, phase: 'drop table' }, { kind: 'plan', ref: A, x: 400, y: 100, ratio: 100 }] }), { label: 'Sheet' });
    let sh = VM.readSheets(W()).find((x) => x.id === 'sheet-1');
    ok(sh.views[0].phase === 'existing' && !sh.views[0].pale, 'a placed view keeps its phase view');
    ok(sh.views[1].phase === 'demo' && sh.views[1].pale === true, 'a placed view keeps Other phases pale');
    ok(sh.views[2].phase === undefined && sh.views[3].phase === undefined, 'an unknown or missing phase reads as Everything (no field)');
    const raw = JSON.stringify(sh.views.map((v) => Object.keys(v).sort().join()));
    ok(!raw.includes('drop'), 'nothing of an unknown phase is stored');
    ed.modelChange(VM.saveTemplate({ name: 'Demo plan', cut: 1200, top: 0, bottom: 0, depth: 50, hidden: [], scale: 0, phase: 'result', pale: true }), { label: 'Template' });
    const tp = VM.readTemplates(W()).find((x) => x.name === 'Demo plan');
    ok(tp.phase === 'result' && tp.pale === true, 'a view template carries the phase view');
    const eff = VM.effectiveView({ template: 'Demo plan', kind: 'plan' }, VM.readTemplates(W()), 3000, 'plan');
    ok(eff.phase === 'result' && eff.pale === true, 'a plan using the template gets it');
    const plain = VM.effectiveView({ template: '', kind: 'plan' }, VM.readTemplates(W()), 3000, 'plan');
    ok(plain.phase === undefined, 'a plan with no template has none');
    // round trip: Save as IFC and open
    const bytes = ed.save();
    const e4 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((x) => e4.load(x))(bytes);
    const ed4 = new IfcEditor(WebIFC, e4), w4 = new ModelWriter(ed4.W, ed4.api, ed4.mid);
    const sh4 = VM.readSheets(w4).find((x) => x.id === 'sheet-1');
    ok(sh4.views[0].phase === 'existing' && sh4.views[1].phase === 'demo' && sh4.views[1].pale === true && !sh4.views[3].phase, 'Save as IFC and open: the sheet views\' phase choices are as left');
    const t4 = VM.readTemplates(w4).find((x) => x.name === 'Demo plan');
    ok(t4 && t4.phase === 'result' && t4.pale === true, 'Save as IFC and open: the template keeps it');
    // an older reader: the view entries still have kind, ref, x, y, ratio
    ok(sh4.views.every((v) => v.kind === 'plan' && v.ref === A && Number.isFinite(v.x) && v.ratio === 100), 'an older reader (kind, ref, x, y, ratio) reads every placed view');
    // the sheet drawing
    const RS = await import(path.join(APP, 'res-sheets.js'));
    const scene = { scale: 100, walls: [
      { key: 1, guid: 'e', phase: 'existing', poly: [[0, 0], [3000, 0], [3000, 200], [0, 200]] },
      { key: 2, guid: 'd', phase: 'demolish', poly: [[0, 1000], [3000, 1000], [3000, 1200], [0, 1200]] },
      { key: 3, guid: 'n', phase: 'new', poly: [[0, 2000], [3000, 2000], [3000, 2200], [0, 2200]] }], symbols: [], cut: [], below: [], rooms: [], dims: [] };
    const draw = (v) => RS.composeSheet({ number: 'A', title: 'T', views: [{ kind: 'plan', ref: 'p', x: 200, y: 150, ratio: 100, ...v }] }, { plans: [{ ref: 'p', title: 'P', scene }] }, { paper: 'a3' }).items;
    const red = (it) => it.t === 'line' && it.dash && /^#[bc]/i.test(it.color || '');
    const fills = (its) => its.filter((i) => i.t === 'fill' && i.g === 0.55).length;
    ok(fills(draw({})) === 3 && draw({}).some(red), 'no phase view: three walls, the demolition dashed red');
    ok(fills(draw({ phase: 'result' })) === 2 && !draw({ phase: 'result' }).some(red), 'result: two walls, none dashed');
    ok(fills(draw({ phase: 'demo' })) === 1 && draw({ phase: 'demo' }).some(red), 'what comes out: one solid wall, dashed');
    ok(fills(draw({ phase: 'result', pale: true })) === 2 && draw({ phase: 'result', pale: true }).filter((i) => i.t === 'line' && i.g === 0.7 && i.w === 0.13).length === 1, 'result + pale: the demolished wall as a thin grey outline');
  }

  console.log('== Clear');
  ed.modelChange(P.phaseOp([inner.guid], null), { label: 'Phase' });
  ok(P.readPhase(W(), W().byGuid(inner.guid)) === null, 'cleared: back to no phase');
  ok(ed.modelChange(P.phaseOp([inner.guid], null), { label: 'Phase' }).counts.cleared === 0, 'clearing an element with no phase changes nothing');

  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
