/* SPDX-License-Identifier: Apache-2.0 */
/** view-display-test.mjs: MW.486 halftone / see-through per view, DOM-free: node bin/test-bimcraft.mjs --viewdisplay */
import path from 'node:path';

export async function viewDisplayMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, l, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c && d ? ' (' + d + ')' : '')); };
  const D = await import(path.join(APP, 'view-display.js'));
  const V = await import(path.join(APP, 'views-model.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  console.log('== MW.486 rules');
  let d = D.setCategory(null, 'IfcFurniture', { seeThrough: 30 });
  ok(D.displayOf(d, 'c1', 'IfcFurniture')?.seeThrough === 30, 'category setting applies');
  ok(D.displayOf(d, 'c1', 'IfcWall') === null, 'other category untouched');
  d = D.setElements(d, ['c1'], null);
  ok(D.displayOf(d, 'c1', 'IfcFurniture') === null, 'Back to normal on a chair beats its category');
  ok(D.displayOf(d, 'c2', 'IfcFurniture')?.seeThrough === 30, 'the other chair stays see-through');
  d = D.setElements(d, ['w1', 'w2', 'w3'], { halftone: true });
  ok(D.displayOf(d, 'w1', 'IfcWall').halftone === true && D.countElements(d) === 3, 'three walls halftone; count 3 (a Back to normal entry is not counted)');
  ok(D.displayOf(D.clearElements(d, ['c1']), 'c1', 'IfcFurniture')?.seeThrough === 30, 'clearing the own setting gives the category back');
  ok(D.countElements(d, new Set(['w1', 'w2'])) === 2, 'deleted elements are not counted');
  ok(Object.keys(D.pruneDisplay(d, new Set(['w1'])).byElement).join() === 'w1', 'prune keeps live elements only');
  const T = D.templateDisplay(d);
  ok(!Object.keys(T.byElement).length && T.byCategory.IfcFurniture.seeThrough === 30, 'a template carries categories, not elements');
  ok(D.cleanSetting({ seeThrough: 400 }).seeThrough === 100 && D.cleanSetting({ seeThrough: -5 }).seeThrough === 0, 'strength clamped 0..100');
  ok(Object.keys(D.parseDisplay('{"byElement":{"__proto__":{"halftone":true}}}').byElement).length === 0, 'odd keys refused');
  ok(D.serializeDisplay(null) === '' && D.parseDisplay('nonsense').byElement && D.fillAlpha({ seeThrough: 30 }) === 0.7, 'empty is empty; bad text safe; alpha 0.7');
  ok(D.halftoneColor({ halftone: true }, '#000') === '#c9cdd2' && D.halftoneColor(null, '#000') === '#000', 'halftone uses the Model faded gray');

  console.log('== MW.486 in the file');
  const src = N.newBuilding({ name: 'Disp', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-12-09T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(src));
  const ed = new IfcEditor(WebIFC, eng);
  const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const levels = OPS.snapshotModel(ed).levels, L1 = levels[0], L2 = levels[1];
  const disp = D.setElements(D.setCategory(null, 'IfcFurniture', { seeThrough: 30 }), ['w1', 'w2', 'w3'], { halftone: true });
  ed.modelChange(V.setPlanView(L1.guid, { display: disp }));
  let v = [...V.readPlanViews(w()).values()].find((x) => x.level === L1.guid);
  ok(D.countElements(v.display) === 3 && D.displayOf(v.display, 'zz', 'IfcFurniture')?.seeThrough === 30, 'plan view keeps the display');
  const v2 = [...V.readPlanViews(w()).values()].find((x) => x.level === L2.guid);
  ok(!v2 || D.isEmptyDisplay(v2.display), 'the other level\'s plan has none');
  ok(!(V.readPlanViews(w(), 'rcp').size) || D.isEmptyDisplay([...V.readPlanViews(w(), 'rcp').values()][0]?.display), 'its ceiling plan has none');
  ed.modelChange(V.saveTemplate({ name: 'T1', cut: 1200, depth: 50, hidden: [], scale: 100, display: disp }));
  const tpl = V.readTemplates(w()).find((t) => t.name === 'T1');
  ok(!D.countElements(tpl.display) && tpl.display.byCategory.IfcFurniture.seeThrough === 30, 'template saved with categories only');
  ed.modelChange(V.setPlanView(L2.guid, { template: 'T1' }));
  const v3 = [...V.readPlanViews(w()).values()].find((x) => x.level === L2.guid);
  const eff = V.effectiveView(v3, V.readTemplates(w()));
  ok(eff.display.byCategory.IfcFurniture.seeThrough === 30 && !D.countElements(eff.display), 'another plan with the template: category arrives, walls do not');
  const R = new TextDecoder().decode(ed.save());
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(new TextEncoder().encode(R));
  const ed2 = new IfcEditor(WebIFC, eng2);
  const v4 = [...V.readPlanViews(new ModelWriter(WebIFC, ed2.api, ed2.mid)).values()].find((x) => x.level === L1.guid);
  ok(v4 && D.countElements(v4.display) === 3, 'save and reopen: kept');
  console.log(`\nview-display: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
