/* SPDX-License-Identifier: Apache-2.0 */
/** anno-symbols-test.mjs — MW.748: own door / window tag heads and annotation symbols (anno-symbols.js): the families, the tag style,
 * symbols in plans and in elevations / sections, save and reopen, sheets, PDF and DXF.   node bin/test-bimcraft.mjs --annosymbols */
import path from 'node:path';

let APP = '';
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
const imp = (f) => import(path.join(APP, f));

export async function annoSymbolsMode({ APP: dir, WebIFC, IfcModel, quiet }) {
  APP = dir;
  const S = await imp('anno-symbols.js'), FM = await imp('family-model.js'), FO = await imp('family-ops.js'), TS = await imp('tag-style.js'), TSS = await imp('tag-style-store.js');
  const PA = await imp('plan-annos.js'), PM = await imp('plan-marks.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js'), { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js');
  const PDF = await imp('model-pdf.js'), SH = await imp('res-sheets.js'), CAD = await imp('plan-cad.js'), CV = await imp('comforts-views.js');
  const load = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); const model = await quiet((b) => eng.load(b))(bytes); return { eng, model, ed: new IfcEditor(WebIFC, eng) }; };
  let { ed } = await load(new TextEncoder().encode(N.newBuilding({ name: 'Symbols', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const W = () => { const w = new ModelWriter(WebIFC, ed.api, ed.mid); FO.familyWriter(w); return w; };
  const run = (o) => ed.modelChange(o);
  const storey = OPS.snapshotModel(ed).levels[0];

  console.log('== the two families');
  run(FO.newFamily({ name: 'Tag box', category: 'annotation_tag', key: 'fam-tag' }));
  run(FO.newFamily({ name: 'North', category: 'annotation_symbol', key: 'fam-north' }));
  ok(S.tagHeadFamilies(W()).length === 1 && S.symbolFamilies(W()).length === 1, 'a tag head and a symbol in the project');
  ok(!FO.unhostedFamilies(W()).some((f) => f.key === 'fam-tag' || f.key === 'fam-north'), 'neither is offered as a component');
  ok(![...FM.familyIndex(W()).sizes.values()].some((s) => s.family === 'fam-tag' || s.family === 'fam-north'), 'and neither has size types');
  const look = S.symbolLookup(W());
  ok(look('fam-tag').some((i) => i.text === '{Mark}') && look('fam-north').some((i) => i.kind === 'ring' && i.fill === 'solid') && look('none') === null, 'their drawings');
  const turned = S.turnGeometry(look('fam-north'), 90).find((i) => i.fill === 'solid').pts[0];
  ok(Math.abs(turned[0] + 5) < 1e-9 && Math.abs(turned[1]) < 1e-9, 'a quarter turn puts the arrow tip to the left', turned.join());

  console.log('== the tag style');
  ok(TS.cleanTagStyle({ door: { head: 'fam-tag' } }).door.head === 'fam-tag' && !('head' in TS.cleanTagStyle(null).door) && !('head' in TS.cleanTagStyle({ door: { head: '<x>' } }).door), 'head key kept, absent by default, a bad one dropped');
  run(TSS.saveTagStyle({ door: { shape: 'box', second: 'size', head: 'fam-tag' }, window: { shape: 'hex', second: '' } }));
  const st = TSS.readTagStyleW(W()), heads = TSS.headsFor(W(), st);
  ok(st.door.head === 'fam-tag' && heads.door && !heads.window, 'saved in the file; doors have a head, windows none');
  TS.setTagHeads(heads); TS.setTagStyle(st);
  const view = { bounds: { x0: -1000, y0: 0, x1: 9000, y1: 3000 } };
  const openings = [1, 2].map((n) => ({ guid: 'g' + n, mark: 'D' + n, kind: 'door', at: [n * 2000, 0], face: [0, -1], z0: 0, z1: 2100, width: 900, height: 2100, typeName: 'Single' })).concat([{ guid: 'w1', mark: 'W1', kind: 'window', at: [6000, 0], face: [0, -1], z0: 900, z1: 2100, width: 1200, height: 1200 }]);
  const tags = CV.viewNotes(view, { kind: 'elevation', dir: [0, 1], openings, unit: 'mm' }).filter((n) => n.t === 'tag');
  ok(tags.filter((n) => n.of === 'door').every((n) => n.head && n.head.some((i) => i.text === n.s)) && tags.filter((n) => n.of === 'door').length === 2, 'every door tag uses the head, with its own mark');
  ok(!tags.find((n) => n.of === 'window').head, 'the window keeps its shape');
  const P = (q) => [q[0] / 50, q[1] / 50];
  const its = CV.tagItems(tags[0], P);
  ok(its.some((i) => i.t === 'text' && i.s === 'D1') && its.some((i) => i.t === 'line' && i.pts.length === 5), 'as lines and text');

  console.log('== symbols in plans');
  const view1 = 'plan:' + storey.guid;
  run(PA.savePlanAnno({ kind: 'symbol', view: view1, level: storey.guid, p: [1000, 2000], rot: 0, family: 'fam-north' }));
  let rec = PA.readPlanAnnos(W())[0];
  ok(rec && rec.kind === 'symbol' && rec.family === 'fam-north' && !rec.issue, 'kept as an annotation');
  const geo = (ratio, turn = 0) => PA.annoGeometry(rec, PA.planContext(W(), rec.storey), { ratio, units: 'mm', turn });
  const size = (ratio, div) => { const items = PA.annoItems(geo(ratio).prims, (p) => [p[0] / div, p[1] / div], 1 / div); const xs = items.flatMap((i) => (i.pts || i.polys?.[0] || []).map((q) => q[0])); return Math.max(...xs) - Math.min(...xs); };
  ok(Math.abs(size(50, 50) - 10) < 0.01 && Math.abs(size(100, 100) - 10) < 0.01, 'the same 10 mm on paper at 1:50 and 1:100', size(50, 50) + ' ' + size(100, 100));
  ok(Math.abs(geo(50).box[1][0] - geo(50).box[0][0] - 500) < 1 && Math.abs(geo(100).box[1][0] - geo(100).box[0][0] - 1000) < 1, 'its pick box follows the scale');
  const scene = (ratio) => ({ walls: [], symbols: [{ key: 9, lines: [[0, 0, 5000, 0]], poly: [[0, -100], [5000, -100], [5000, 3000], [0, 3000]] }], rooms: [], dims: [], cut: [], above: [], below: [], annoRatio: ratio, annos: [{ key: 1, kind: 'symbol', prims: geo(ratio).prims, pick: [] }] });
  const sheetItems = SH.planSheet('A-101', 'Plan', scene(50), { paper: 'a3', units: 'mm' }).items;
  ok(sheetItems.some((i) => i.t === 'fill' && i.polys[0].length === 3), 'on a sheet: its arrow');
  const dxf = CAD.planCad(scene(50), { units: 'mm' });
  ok(dxf.blocks[0].entities.some((e) => e.layer === 'A-ANNO-DIMS'), 'in the plan DXF', [...new Set(dxf.blocks[0].entities.map((e) => e.layer))].join());
  const pdf = new TextDecoder('latin1').decode(PDF.planPdf(scene(50), { units: 'mm', paper: 'a4' }).bytes);
  ok(/h\nf\n0 g|h f 0 g/.test(pdf.replace(/\r/g, '')), 'in the plan PDF');
  run(PA.savePlanAnno({ ...rec, level: storey.guid, p: [3000, 2000], rot: 450 }));
  rec = PA.readPlanAnnos(W())[0];
  ok(rec.p[0] === 3000 && rec.rot === 90, 'moved and turned', rec.p.join() + ' ' + rec.rot);

  console.log('== a door mark in the plan uses the head');
  run(OPS.drawWalls({ storey: storey.guid, segs: [{ a: [0, 0], b: [8000, 0] }], height: 3000 }));
  let snap = OPS.snapshotModel(ed);
  run(OPS.placeOpening({ wall: snap.walls[0].guid, typeKey: 'door-single', offset: 1000 }));
  snap = OPS.snapshotModel(ed);
  const door = snap.openings[0];
  const ctx = PA.planContext(W(), storey.id);
  const mark = PM.markGeometry({ kind: 'mark', of: 'door', ref: PM.markRef('door', door.guid), src: 'mark', shape: 'circle', offset: [0, 800], leader: true, storey: storey.id }, ctx, { ratio: 50, units: 'mm' });
  ok(mark && mark.prims[0].t === 'paper' && mark.prims[0].geom.some((i) => i.text === door.mark), 'the head with the door mark', JSON.stringify(mark?.prims?.[0]));
  ok(mark && !mark.prims.some((p) => p.t === 'arc'), 'not the circle it was given');

  console.log('== elevations and sections');
  run(S.addViewSymbol({ view: 'elevation:south', x: 2000, y: 1500, rot: 0, family: 'fam-north' }));
  let vs = S.readViewSymbols(W(), 'elevation:south');
  ok(vs.length === 1 && vs[0].x === 2000, 'kept with the view');
  run(S.changeViewSymbol(vs[0].id, { x: 2500, rot: 90 }));
  vs = S.readViewSymbols(W());
  ok(vs[0].x === 2500 && vs[0].rot === 90, 'moved and turned');
  const items = CV.noteItems([{ t: 'symbol', x: 0, y: 0, head: look('fam-north') }], (q) => [q[0] / 100, q[1] / 100], 0.01);
  const ys = items.flatMap((i) => (i.pts || i.polys?.[0] || []).map((q) => q[1]));
  ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 10) < 0.01, '10 mm on a 1:100 section too');
  let why = null; try { run(S.addViewSymbol({ view: 'plan:x', x: 0, y: 0, family: 'fam-north' })); } catch (e) { why = e.key; }
  ok(why === 'annos.err.invalid', 'a plan view is refused here');

  console.log('== save and reopen');
  const bytes = ed.api.SaveModel(ed.mid);
  ({ ed } = await load(bytes));
  ok(PA.readPlanAnnos(W()).some((a) => a.kind === 'symbol' && a.rot === 90) && S.readViewSymbols(W()).length === 1 && TSS.readTagStyleW(W()).door.head === 'fam-tag' && S.symbolFamilies(W()).length === 1, 'symbol, view symbol, tag style and families come back');
  run(S.removeViewSymbol('symbol-1'));
  run(PA.removePlanAnnos(PA.readPlanAnnos(W()).map((a) => a.guid)));
  ok(!S.readViewSymbols(W()).length && !PA.readPlanAnnos(W()).length, 'deleted');
  run(FO.removeFamily('fam-tag'));
  ok(!TSS.headsFor(W(), TSS.readTagStyleW(W())).door, 'the tag head family removed: the shape stands');
  TS.setTagHeads(null); TS.setTagStyle(null);

  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
