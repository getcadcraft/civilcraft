/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-filters-test.mjs: view filters (rules that colour or hide elements per view, carried by view templates), on a real IFC model.
 * DOM-free. Run by node bin/test-bimcraft.mjs --viewtemplates (after the template checks).
 */
import path from 'node:path';

export async function viewFiltersPart({ APP, WebIFC, IfcModel, quiet, ok, eq }) {
  const load = (m) => import(path.join(APP, m));
  const { ModelWriter } = await load('model-write.js'), { IfcEditor } = await load('ifc-edit.js'), OPS = await load('model-ops.js'), N = await load('new-model.js');
  const F = await load('view-filters.js'), PR = await load('ifc-props.js');
  console.log('== view filters: two walls, rules, first match wins');
  const src = N.newBuilding({ name: 'Filters', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-15T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const model = await quiet((b) => eng.load(b))(new TextEncoder().encode(src));
  const ed = new IfcEditor(WebIFC, eng);
  const w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const [L1] = OPS.snapshotModel(ed).levels;
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 3000], b: [4000, 3000] }], typeKey: 'int-2x4', height: 2700 }));
  const e3 = await quiet(IfcModel.create)(WebIFC, null);
  const m3 = await quiet((b) => e3.load(b))(ed.save());   // the saved model, read as a fresh one
  const ix = PR.propertyIndex(WebIFC, e3.api, e3.modelID, m3);
  const walls = ix.ids.filter((id) => ix.value('cls', id) === 'IfcWall');
  eq(walls.length, 2, 'two walls in the index');
  const vals = walls.map((id) => ix.value('type', id));
  ok(vals[0] !== vals[1], 'the walls differ in Type', vals.join(' | '));
  const k = (id) => ix.keyBase + id;

  const rule = (o) => ({ name: 'r', field: 'type', test: 'is', value: vals[0], color: '#ff0000', hidden: false, on: true, ...o });
  let r = F.resolveFilters(ix, F.cleanRules([rule()]));
  eq([r.colorOf.get(k(walls[0])), r.colorOf.has(k(walls[1])), r.hits], ['#ff0000', false, [1]], 'is: only the matching wall is colored');
  r = F.resolveFilters(ix, F.cleanRules([rule({ test: 'isnot' })]));
  eq([r.colorOf.has(k(walls[0])), r.colorOf.get(k(walls[1]))], [false, '#ff0000'], 'is not');
  r = F.resolveFilters(ix, F.cleanRules([rule({ test: 'contains', value: String(vals[1]).slice(1, 4).toUpperCase() })]));
  eq([r.colorOf.has(k(walls[0])), r.colorOf.has(k(walls[1]))], [false, true], 'contains ignores case');
  r = F.resolveFilters(ix, F.cleanRules([rule({ field: 'name', test: 'empty', value: 'x' })]));
  eq(r.hits[0] >= 0, true, 'has no value runs');
  r = F.resolveFilters(ix, F.cleanRules([rule({ name: 'first', color: '#00ff00' }), rule({ name: 'second', test: 'contains', value: '', color: '#0000ff' }), rule({ test: 'isnot', color: '#123456' })]));
  eq(r.colorOf.get(k(walls[0])), '#00ff00', 'first match wins');
  r = F.resolveFilters(ix, F.cleanRules([rule({ on: false }), rule({ test: 'isnot', color: '#123456' })]));
  eq([r.colorOf.has(k(walls[0])), r.colorOf.get(k(walls[1]))], [false, '#123456'], 'a rule that is off is skipped');
  r = F.resolveFilters(ix, F.cleanRules([rule({ hidden: true, color: '#ff0000' })]));
  eq([r.hidden.has(k(walls[0])), r.hidden.has(k(walls[1])), r.colorOf.size], [true, false, 0], 'Hidden rule');
  const nf = ix.fields.find((f) => f.kind === 'number');
  if (nf) {
    const vs = [...ix.values(nf.id).values()].sort((a, b) => a - b), mid = (vs[0] + vs[vs.length - 1]) / 2;
    r = F.resolveFilters(ix, F.cleanRules([{ field: nf.id, test: 'gt', value: String(mid), color: '#ff0000', on: true }]));
    eq([...ix.values(nf.id)].filter(([, v]) => v > mid).length, r.colorOf.size, 'greater compares numbers');
  }
  eq(F.cleanRules([{ field: 'x', test: 'bogus', color: '#fff' }, { field: 'x', test: 'is', color: 'red' }, { field: 'x', test: 'is' }, null, { field: 'x', test: 'is', value: 1, color: '#ABCDEF' }]).map((x) => x.color), ['#abcdef'], 'untrusted rules are held to their shape');

  console.log('== stored per view, undo, duplicate, template, reopen');
  const key = 'plan:' + L1.guid, rules = [rule(), rule({ name: 'Hide', test: 'isnot', hidden: true, color: null })];
  ed.modelChange(F.setViewFilters(key, rules));
  eq(F.readViewFilters(w()).get(key).map((x) => x.name), ['r', 'Hide'], 'saved with the view key');
  eq(F.readViewFilters(w()).has('3d'), false, 'other views have none');
  ed.undo();
  eq(F.readViewFilters(w()).size, 0, 'one Undo removes it');
  ed.redo();
  eq(F.readViewFilters(w()).size, 1, 'Redo');
  ed.modelChange((e) => { const x = new ModelWriter(e.W, e.api, e.mid); return x.run(() => { F.copyFiltersIn(x, key, 'callout:callout-1'); return { id: 0, ids: [] }; }); });
  eq(F.readViewFilters(w()).get('callout:callout-1')?.length, 2, 'a duplicated view takes them');
  ed.modelChange(F.setViewFilters(F.tplKey('Colors'), [rule({ color: '#00aa00' })]));
  const m = F.readViewFilters(w());
  eq([F.effectiveFilters(m, key, 'Colors').by, F.effectiveFilters(m, key, 'Colors').rules[0].color, F.effectiveFilters(m, key, '').rules.length], ['Colors', '#00aa00', 2], 'a following view uses the template rules; its own stay stored');
  eq(F.effectiveFilters(m, key, 'Gone').rules.length, 2, 'a template without rules leaves the view its own');
  ed.modelChange(F.setViewFilters(key, null));
  eq(F.readViewFilters(w()).has(key), false, 'removing clears');
  const V = await load('views-model.js'), K = await load('kind-templates.js');
  ed.modelChange(V.saveTemplate({ name: 'Plan colors', cut: 1200, top: 0, bottom: 0, depth: 50 }));
  ed.modelChange(V.setPlanView(L1.guid, { template: 'Plan colors' }));
  ed.modelChange(F.setViewFilters(F.tplKey('Plan colors'), [rule({ color: '#0000ff' })]));
  ed.modelChange(V.saveTemplate({ name: 'Plan hues', cut: 1200, top: 0, bottom: 0, depth: 50 }, 'Plan colors'));
  eq([F.followedTemplate(w(), key), F.readViewFilters(w()).has(F.tplKey('Plan colors')), F.readViewFilters(w()).get(F.tplKey('Plan hues'))?.[0].color], ['Plan hues', false, '#0000ff'], 'a plan template renamed keeps its filters and followers');
  ed.modelChange(V.deleteTemplate('Plan hues'));
  eq([F.followedTemplate(w(), key), F.readViewFilters(w()).get(key)?.[0].color, F.readViewFilters(w()).has(F.tplKey('Plan hues'))], ['', '#0000ff', false], 'deleting it leaves the plan the filters as its own');
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  eq([...F.readViewFilters(new ModelWriter(WebIFC, ed2.api, ed2.mid)).keys()].sort(), ['callout:callout-1', key, 'tpl:Colors'].sort(), 'kept after save and reopen');
  try { ed.modelChange(F.setViewFilters('bad key', rules)); ok(false, 'a bad key is refused'); } catch (e) { eq(e.key, 'model.err.filter.view', 'a bad key is refused'); }
}
