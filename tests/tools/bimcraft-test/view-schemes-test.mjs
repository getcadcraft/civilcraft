/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-schemes-test.mjs — MW.299 schemes that group and sort the Project browser's views (view-schemes.js), DOM-free:
 *   node bin/test-bimcraft.mjs --view-schemes
 */
import path from 'node:path';

export async function viewSchemesMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const S = await import(path.join(APP, 'view-schemes.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  async function building() {
    const text = N.newBuilding({ name: 'Schemes', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-09T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  // a project: plans on three levels, two sections and an elevation
  const lv = (n, e) => ({ level: 'L' + n, levelName: 'Level ' + n, elevation: e });
  const rec = (key, name, kind, o = {}) => ({ key, name, kind, kindName: { plan: 'Plans', section: 'Sections', elevation: 'Elevations' }[kind], discipline: '', stage: '', tag: '', sheet: '', number: '', scale: 0, ...o });
  const recs = [
    rec('plan:g3', 'Level 3', 'plan', { ...lv(3, 6000), scale: 100 }), rec('plan:g1', 'Level 1', 'plan', { ...lv(1, 0), scale: 50, sheet: 'A-101', number: 'A-101' }), rec('plan:g2', 'Level 2', 'plan', { ...lv(2, 3000), scale: 100, discipline: 'Structure' }),
    rec('section:s1', 'Section 2', 'section', { discipline: 'Structure', tag: 'permit' }), rec('section:s2', 'Section 10', 'section'), rec('elevation:north', 'North', 'elevation', { scale: 200 }),
  ];
  const sch = (o) => S.cleanScheme({ id: 'scheme-1', name: 'X', groupBy: [], sort: { by: 'name', dir: 'asc' }, filter: 'all', ...o });
  const names = (n) => n.map((x) => (x.label ?? '(none)') + ':' + x.count).join();

  console.log('== MW.299 view schemes (view-schemes.js)');
  let g = S.groupViews(recs, sch({ groupBy: ['level'] }));
  ok(names(g.nodes) === 'Level 1:1,Level 2:1,Level 3:1,(none):3', 'one property: levels in elevation order, "(none)" last with the sections and the elevation', names(g.nodes));
  ok(g.nodes[3].views.map((v) => v.name).join() === 'North,Section 2,Section 10', '"(none)" lists its views: names in natural order', g.nodes[3].views.map((v) => v.name).join());
  g = S.groupViews(recs, sch({ groupBy: ['discipline', 'kind'] }));
  ok(names(g.nodes) === 'Structure:2,(none):4' && names(g.nodes[0].children) === 'Plans:1,Sections:1' && g.nodes[0].children[0].views[0].name === 'Level 2', 'two properties: Structure › Plans holds Level 2', names(g.nodes));
  g = S.groupViews(recs, sch({ groupBy: ['kind', 'scale', 'level'] }));
  const plans = g.nodes.find((n) => n.label === 'Plans');
  ok(names(plans.children) === '1:50:1,1:100:2' && names(plans.children[1].children) === 'Level 2:1,Level 3:1', 'three properties: scales by size, then levels by elevation', names(plans.children));
  ok(S.groupViews(recs, sch({ groupBy: ['kind', 'scale', 'level', 'tag'] })).nodes[0].children[0].children[0].children.length === 0, 'at most three group-by properties');
  g = S.groupViews(recs, sch({ groupBy: ['scale'] }));
  ok(names(g.nodes) === '1:50:1,1:100:2,1:200:1,(none):2', 'scales sort by size (50, 100, 200) not as text; no scale last', names(g.nodes));
  g = S.groupViews([rec('a', 'x', 'plan', { tag: 'b10' }), rec('b', 'y', 'plan', { tag: 'b9' }), rec('c', 'z', 'plan', { tag: 'B2' })], sch({ groupBy: ['tag'] }));
  ok(names(g.nodes) === 'B2:1,b9:1,b10:1', 'text headings in natural order', names(g.nodes));
  g = S.groupViews(recs, sch({ groupBy: [], sort: { by: 'name', dir: 'desc' } }));
  ok(g.views.map((v) => v.name).join() === 'Section 10,Section 2,North,Level 3,Level 2,Level 1', 'no group-by: one list, sorted by name descending (natural)', g.views.map((v) => v.name).join());
  g = S.groupViews(recs, sch({ groupBy: [], sort: { by: 'level', dir: 'asc' } }));
  ok(g.views.slice(0, 3).map((v) => v.name).join() === 'Level 1,Level 2,Level 3', 'sort by level: elevation order');
  g = S.groupViews(recs, sch({ groupBy: [], sort: { by: 'scale', dir: 'asc' } }));
  ok(g.views.slice(0, 2).map((v) => v.name).join() === 'Level 1,Level 2', 'sort by scale: 1:50 first');
  // filters
  ok(S.groupViews(recs, sch({ filter: 'on-sheet' })).total === 1 && S.groupViews(recs, sch({ filter: 'not-on-sheet' })).total === 5, 'filters: on a sheet, not on a sheet');
  g = S.groupViews(recs, sch({ groupBy: ['kind'], filter: 'not-on-sheet' }));
  ok(names(g.nodes) === 'Plans:2,Sections:2,Elevations:1' || names(g.nodes) === 'Elevations:1,Plans:2,Sections:2', 'a scheme "To place": views on no sheet only, by kind', names(g.nodes));
  ok(S.groupViews(recs, sch({ filter: { prop: 'discipline', equals: 'structure' } })).total === 2 && S.groupViews(recs, sch({ filter: { prop: 'tag', equals: 'permit' } })).total === 1, 'filter on a property value (case does not matter)');
  ok(S.countMatching(recs, sch({ filter: 'on-sheet' })) === 1, 'countMatching for the live preview');
  // sheets with missing properties
  const sheets = [{ isSheet: true, key: 'sheet:sheet-1', name: 'A-101 Plans', number: 'A-101', prefix: 'A', discipline: 'Architecture', tag: '', stage: '' }, { isSheet: true, key: 'sheet:sheet-2', name: 'S-201 Frames', number: 'S-201', prefix: 'S', discipline: '', tag: '', stage: '' }];
  g = S.groupViews(sheets, sch({ groupBy: ['level', 'prefix'] }));
  ok(names(g.nodes) === 'A:1,S:1', 'sheets: level is skipped (a sheet has none), the prefix groups', names(g.nodes));
  g = S.groupViews(sheets, sch({ groupBy: ['level', 'scale'] }));
  ok(g.nodes.length === 0 && g.views.length === 2, 'sheets: nothing left to group by gives one flat list');
  // cleaning
  const c = S.cleanScheme({ id: 'scheme-3', name: '  A\n B ', groupBy: ['kind', 'kind', 'bogus', 'level', 'tag', 'stage'], sort: { by: 'zzz', dir: 'up' }, filter: { prop: 'nope', equals: 1 } });
  ok(c.name === 'A B' && c.groupBy.join() === 'kind,level,tag' && c.sort.by === 'name' && c.sort.dir === 'asc' && c.filter === 'all', 'untrusted scheme cleaned: name, three distinct known properties, sort, filter');
  ok(S.cleanScheme({ id: 'x', name: 'n' }) === null && S.cleanScheme({ id: 'scheme-1', name: '  ' }) === null, 'a scheme with no valid id or no name is dropped');
  ok(Object.keys(S.cleanProps({ 'plan:abc': { discipline: 'Site', tag: '' }, 'bogus': { tag: 'x' }, 'sheet:sheet-1': 5 })).join() === 'plan:abc', 'view properties: bad keys and empty fields dropped');
  // project round trip
  const B = await building(), { ed, w } = B;
  const refusal = (o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  let r = S.readSchemes(w());
  ok(r.schemes.length === 0 && Object.keys(r.props).length === 0 && r.offered === false, 'an older project opens with no schemes and the offer open');
  ed.modelChange(S.addReadyMade());
  r = S.readSchemes(w());
  ok(r.schemes.map((s) => s.name).join('|') === 'By level|By discipline, then kind' && r.offered === true && r.schemes[1].groupBy.join() === 'discipline,kind', 'the two ready-made schemes are added once; the offer is closed');
  ed.modelChange(S.addReadyMade());
  ok(S.readSchemes(w()).schemes.length === 2, 'added again: no duplicates');
  const n0 = ed.changes.length, sv = ed.modelChange(S.saveScheme({ name: 'To place', groupBy: ['kind'], filter: 'not-on-sheet' }));
  ok(ed.changes.length === n0 + 1 && S.readSchemes(w()).schemes.find((s) => s.id === sv.scheme).filter === 'not-on-sheet', 'save a scheme: one undo step');
  ok(refusal(S.saveScheme({ name: 'to place' })) === 'model.err.vs.dup' && refusal(S.saveScheme({ name: ' ' })) === 'model.err.vs.name', 'refused: the same name twice, no name');
  ed.modelChange(S.saveScheme({ id: sv.scheme, name: 'To place now', groupBy: ['kind', 'level'], filter: { prop: 'tag', equals: 'x' }, sort: { by: 'level', dir: 'desc' } }));
  ed.modelChange(S.setViewProps(['plan:AAAAAAAAAAAAAAAAAAAAAA', 'section:s1'], { discipline: 'Structure' }));
  ed.modelChange(S.setViewProps(['section:s1'], { tag: 'permit' }));
  const p = S.readSchemes(w()).props;
  ok(p['plan:AAAAAAAAAAAAAAAAAAAAAA'].discipline === 'Structure' && p['section:s1'].discipline === 'Structure' && p['section:s1'].tag === 'permit', 'discipline set on two views at once; a tag added without losing it');
  ed.modelChange(S.setViewProps(['section:s1'], { tag: '' }));
  ok(!('tag' in S.readSchemes(w()).props['section:s1']), 'an empty value clears the field');
  ok(refusal(S.setViewProps(['bogus'], { tag: 'x' })) === 'model.err.vs.view', 'refused: not a view key');
  const bytes = ed.save();
  const eng = await quiet(IfcModel.create)(WebIFC, null), m = await quiet((b) => eng.load(b))(bytes);
  const back = S.readSchemes(new ModelWriter(WebIFC, eng.api, m.modelID));
  const t = back.schemes.find((s) => s.name === 'To place now');
  ok(back.schemes.length === 3 && t.groupBy.join() === 'kind,level' && t.sort.by === 'level' && t.sort.dir === 'desc' && t.filter.equals === 'x' && back.props['section:s1'].discipline === 'Structure' && back.offered, 'saved and opened again: schemes, filter, sort, disciplines and the offer are back');
  ed.modelChange(S.deleteScheme(sv.scheme));
  ok(S.readSchemes(w()).schemes.length === 2 && refusal(S.deleteScheme('scheme-99')) === 'model.err.vs.gone', 'delete a scheme; one that is not there is refused');
  const B2 = await building();
  B2.ed.modelChange(S.declineReadyMade());
  ok(S.readSchemes(B2.w()).schemes.length === 0 && S.readSchemes(B2.w()).offered, 'declining the offer adds nothing and closes it');
  // FX.1110: the Project browser remembers "No thanks" by the project's id outside the file, so the file is not changed by it
  { const B3 = await building(), k = S.projectKey(B3.w()), n0 = B3.ed.changes.length;
    ok(/^[\w$]{22}$/.test(k) && k === S.projectKey(B3.w()) && !S.readSchemes(B3.w()).offered && B3.ed.changes.length === n0, 'the project has a stable 22-character id to remember an answer by, and asking for it changes nothing', k); }
  // MW.630: sheets take discipline, tag and stage; three sheets set together; one undo step; a new project has the ready-made schemes
  { const B4 = await building(), n0 = B4.ed.changes.length;
    B4.ed.modelChange(S.setViewProps(['sheet:sa1', 'sheet:sa2', 'sheet:sb1'], { discipline: 'Structural' }));
    const pr = S.readSchemes(B4.w()).props;
    ok(['sheet:sa1', 'sheet:sa2', 'sheet:sb1'].every((k) => pr[k]?.discipline === 'Structural') && B4.ed.changes.length === n0 + 1, 'three sheets get a discipline in one step', B4.ed.changes.length - n0);
    const sh = (id, n, d) => ({ isSheet: true, key: 'sheet:' + id, id, name: n, number: n, prefix: n.split('-')[0], discipline: d || '', stage: '', tag: '', sheet: '' });
    const rows = ['sa1', 'sa2', 'sb1', 'sc1'].map((id) => sh(id, id.toUpperCase() + '-1', pr['sheet:' + id]?.discipline));
    const g4 = S.groupViews(rows, sch({ groupBy: ['discipline'] }));
    ok(names(g4.nodes) === 'Structural:3,(none):1', 'a scheme grouped by discipline lists the three sheets under Structural', names(g4.nodes));
    B4.ed.undo?.();
    ok(S.readSchemes(B4.w()).props['sheet:sa1'] === undefined || !B4.ed.undo, 'undo takes the three values off together (when the editor has undo here)');
    B4.ed.modelChange(S.addReadyMade());
    const rd = S.readSchemes(B4.w());
    ok(rd.schemes.map((x) => x.name).join() === 'By level,By discipline, then kind' && rd.offered, 'the two ready-made schemes can be written into a new project'); }
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
