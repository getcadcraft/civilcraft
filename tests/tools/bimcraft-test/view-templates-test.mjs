/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-templates-test.mjs — MW.289: view templates for ceiling plans, elevations, sections and 3D views, on a real IFC model.
 * DOM-free: node bin/test-bimcraft.mjs --viewtemplates
 */
import path from 'node:path';

export async function viewTemplatesMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, JSON.stringify(a) + ' != ' + JSON.stringify(b));
  const load = (m) => import(path.join(APP, m));
  const { ModelWriter } = await load('model-write.js'), { IfcEditor } = await load('ifc-edit.js'), OPS = await load('model-ops.js'), N = await load('new-model.js');
  const V = await load('views-model.js'), P = await load('projected-views.js'), K = await load('kind-templates.js'), S = await load('kind-template-store.js');
  const RS = await load('res-sheets.js'), B3 = await load('views-bim.js'), LK = await load('view-looks.js'), PEN = await load('pens.js'), HV = await load('hand-views.js'), PT = await load('project-template.js');
  const open = async (bytes) => {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  };
  const src = N.newBuilding({ name: 'Templates', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-14T12:00:00Z') });
  const B = await open(new TextEncoder().encode(src));
  const { ed, w } = B;
  const levels = OPS.snapshotModel(ed).levels, [L1, L2, L3] = levels;
  const refusal = (o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  ed.modelChange(RS.placeSectionLine({ level: L1.guid, a: [0, 0], b: [5000, 0] }));
  ed.modelChange(RS.placeSectionLine({ level: L1.guid, a: [0, 2000], b: [5000, 2000] }));
  ed.modelChange(RS.placeSectionLine({ level: L1.guid, a: [0, 4000], b: [5000, 4000] }));
  const [s1, s2, s3] = RS.readSectionLines(w()).map((s) => 'section:' + s.guid);

  console.log('== an old record is a floor plan template');
  ed.modelChange((e) => { const x = new ModelWriter(e.W, e.api, e.mid); return x.run(() => { const pj = x.api.GetLineIDsWithType(x.mid, WebIFC.IFCPROJECT).get(0); x.upsertPset(pj, V.TEMPLATES_PSET, [['Old plan', 'IFCTEXT', JSON.stringify({ cut: 1100, top: 0, bottom: 0, depth: 60, hidden: ['IfcSpace'], scale: 75 })]]); return { id: pj, ids: [] }; }); });
  eq(V.readTemplates(w()).map((t) => [t.name, t.cut, t.scale]), [['Old plan', 1100, 75]], 'a record without a kind reads as a plan template');
  eq(K.readKindTemplates(w()), [], 'and is no template of another kind');

  console.log('== section: make, follow, change, copy once');
  ed.modelChange(P.setProjectedView(s1, { scale: 50, detail: 'fine', display: { byCategory: { IfcWall: { halftone: true, seeThrough: 0 } } } }));
  ed.modelChange(PEN.setViewHand(s1, { hand: 'pencil', strength: 0.6 }));
  const hand1 = PEN.readViewHands(w()).get(s1);
  ed.modelChange(K.newTemplateFrom('Working section', s1));
  eq(K.readKindTemplates(w()).map((t) => [t.name, t.kind, t.settings.scale, t.settings.detail]), [['Working section', 'section', 50, 'fine']], 'the template holds what the view showed');
  eq(K.followersOf(w(), 'Working section'), [s1], 'the view it was made from follows it');
  ed.modelChange(P.setProjectedView(s2, { scale: 200 }));
  ed.modelChange(K.applyTemplate('Working section', [s2], 'follow'));
  const r2 = () => P.readProjectedView(w(), s2);
  eq([r2().scale, r2().detail, r2().display?.byCategory?.IfcWall?.halftone], [50, 'fine', true], 'a follower shows the template');
  eq(P.readOwnProjectedView(w(), s2).scale, 200, 'its own scale stays stored');
  eq(HV.handForView(HV.handContext(w()), s2)?.hand, hand1?.hand, 'and is drawn with the template line style');
  ed.modelChange(K.applyTemplate('Working section', [s3], 'copy'));
  eq([P.readProjectedView(w(), s3).scale, K.templateOfView(w(), s3)], [50, ''], 'copy once writes the values and keeps no tie');
  const t = K.readKindTemplates(w())[0];
  ed.modelChange(K.saveKindTemplate({ name: t.name, kind: t.kind, settings: { ...t.settings, scale: 20 } }, t.name));
  eq([P.readProjectedView(w(), s1).scale, r2().scale, P.readProjectedView(w(), s3).scale], [20, 20, 50], 'changing the template changes both followers, not the copy');
  ed.modelChange(P.setProjectedView(s3, { scale: 100 }));
  eq(P.readProjectedView(w(), s3).scale, 100, 'the copy is changed freely');
  ed.undo(); ed.undo();
  eq([r2().scale, P.readProjectedView(w(), s3).scale], [50, 50], 'one Undo each');
  ed.redo(); ed.redo();
  eq([r2().scale, P.readProjectedView(w(), s3).scale], [20, 100], 'Redo');
  eq(refusal(K.applyTemplate('Working section', ['elevation:north'])), 'model.err.vr.template', 'a section template does not go onto an elevation');
  eq(refusal(K.newTemplateFrom('Working section', s2)), 'model.err.vr.name', 'a name in use is refused');
  eq(refusal(K.newTemplateFrom('Old plan', s2)), 'model.err.vr.name', 'a plan template name is in use too');
  eq(refusal(V.saveTemplate({ name: 'Working section', cut: 1200, top: 0, bottom: 0, depth: 50 })), 'model.err.vr.name', 'and the other way round');
  ed.modelChange(K.saveKindTemplate({ ...K.readKindTemplates(w())[0], name: 'Sections' }, 'Working section'));
  eq([K.followersOf(w(), 'Sections'), r2().scale], [[s1, s2], 20], 'a renamed template keeps its followers');

  console.log('== elevation and ceiling plan');
  ed.modelChange(P.setProjectedView('elevation:north', { scale: 100, crop: [0, 0, 4000, 3000] }));
  ed.modelChange(K.newTemplateFrom('Presentation', 'elevation:north'));
  ed.modelChange(K.applyTemplate('Presentation', ['elevation:south'], 'follow'));
  eq([P.readProjectedView(w(), 'elevation:south').scale, P.readProjectedView(w(), 'elevation:south').crop], [100, [0, 0, 4000, 3000]], 'elevation: scale and crop');
  const rcp = (L) => V.effectiveView(V.readPlanViews(w(), 'rcp').get(L.id), [], L.height, 'rcp');
  ed.modelChange(V.setPlanView(L1.guid, { scale: 50, cut: 2000, underlay: L3.guid, hiddenClasses: ['IfcFurniture'] }, 'rcp'));
  ed.modelChange(LK.setViewLook('rcp:' + L1.guid, { look: 'white' }));
  ed.modelChange(K.newTemplateFrom('Fire ceiling', 'rcp:' + L1.guid));
  ed.modelChange(K.applyTemplate('Fire ceiling', ['rcp:' + L2.guid, 'rcp:' + L3.guid], 'follow'));
  eq([rcp(L2).scale, rcp(L2).cut, rcp(L2).underlay, [...rcp(L2).hiddenClasses], rcp(L2).template], [50, 2000, L3.guid, ['IfcFurniture'], 'Fire ceiling'], 'ceiling plan: applied to two in one step, with its underlay');
  eq(rcp(L3).underlay, '', 'a level is never its own underlay');
  eq(LK.readViewLooks(w()).get('rcp:' + L2.guid)?.look, 'white', 'and its look');
  ed.undo();
  eq([K.followersOf(w(), 'Fire ceiling'), rcp(L2)?.template || ''], [['rcp:' + L1.guid], ''], 'one Undo takes both off');
  ed.redo();

  console.log('== 3D view');
  const cam = { pos: [1, 2, 3], dir: [0, 1, 0], fov: 45 };
  ed.modelChange(B3.writeViewsOp({ views: [{ name: 'A', ...cam, look: 'sketch', time: 17, phase: 'result' }, { name: 'B', ...cam, pos: [9, 9, 9] }, { name: 'C', ...cam }], walks: [] }));
  const view = (n) => S.overlayView3d(B3.readViews(ed.api, ed.mid).views.find((v) => v.name === n), K.readKindTemplates(w()));
  ed.modelChange(K.newTemplateFrom('Presentation 3D', '3d:A'));
  ed.modelChange(K.applyTemplate('Presentation 3D', ['3d:B'], 'follow'));
  eq([view('B').look, view('B').time, view('B').phase, view('B').pos], ['sketch', 17, 'result', [9, 9, 9]], '3D: look, sun and phase follow; the camera does not');
  ed.modelChange(K.applyTemplate('Presentation 3D', ['3d:C'], 'copy'));
  eq([view('C').look, view('C').time, view('C').template], ['sketch', 17, undefined], '3D: copy once');
  const p3 = K.readKindTemplates(w()).find((x) => x.kind === '3d');
  ed.modelChange(K.saveKindTemplate({ ...p3, settings: { ...p3.settings, look: { look: 'toon', time: 23 } } }, p3.name));
  eq([view('A').look, view('B').look, view('C').look], ['toon', 'toon', 'sketch'], '3D: changing the template changes followers only');

  console.log('== save, reopen, save as a project template');
  const R = await open(ed.save());
  eq(K.readKindTemplates(R.w()).map((x) => x.name), ['Fire ceiling', 'Presentation', 'Presentation 3D', 'Sections'], 'templates come back');
  eq([P.readProjectedView(R.w(), s2).scale, K.templateOfView(R.w(), '3d:B'), K.templateOfView(R.w(), 'rcp:' + L2.guid)], [20, 'Presentation 3D', 'Fire ceiling'], 'and who follows them');
  const tb = await PT.templateBytes(ed.save(), { WebIFC, IfcModel, name: 'Office' });
  const T = await open(tb.bytes || tb);
  eq(K.readKindTemplates(T.w()).map((x) => x.name), ['Fire ceiling', 'Presentation', 'Presentation 3D', 'Sections'], 'a project template keeps them');

  console.log('== delete: keep the settings, or go back to the views own');
  ed.modelChange(K.deleteKindTemplate('Sections', true));
  eq([r2().scale, K.templateOfView(w(), s2), K.readKindTemplates(w()).some((x) => x.name === 'Sections')], [20, '', false], 'keep: the views look as before and follow nothing');
  eq(HV.handForView(HV.handContext(w()), s2)?.hand, hand1?.hand, 'keep: the line style too');
  ed.undo();
  eq([r2().scale, K.templateOfView(w(), s2)], [20, 'Sections'], 'one Undo brings it back');
  ed.modelChange(K.deleteKindTemplate('Sections', false));
  eq([r2().scale, K.templateOfView(w(), s2)], [200, ''], 'reset: the view shows its own settings again');
  ed.modelChange(K.deleteKindTemplate('Presentation 3D', true));
  eq([view('B').look, view('B').template], ['toon', undefined], '3D keep');
  ed.modelChange(K.deleteKindTemplate('Fire ceiling', true));
  eq([rcp(L2).scale, rcp(L2).template, V.readPlanViews(w(), 'rcp').get(L2.id).scale], [50, '', 50], 'ceiling plan keep');
  eq(V.readTemplates(w()).map((x) => x.name), ['Old plan'], 'the plan template was not touched');

  await (await import('./view-filters-test.mjs')).viewFiltersPart({ APP, WebIFC, IfcModel, quiet, ok, eq });   // view filters
  console.log('view-templates: ' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
