/* SPDX-License-Identifier: Apache-2.0 */
/**
 * template-summary-test.mjs — MW.303: what a template holds, read before a building is made from it. DOM-free.
 *   node bin/test-bimcraft.mjs --tplsummary
 */
import path from 'node:path';

export async function tplSummaryMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, l, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c && d ? ' (' + d + ')' : '')); };
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const V = await import(path.join(APP, 'views-model.js'));
  const WA = await import(path.join(APP, 'wall-assemblies.js'));
  const AF = await import(path.join(APP, 'addons-file.js'));
  const PT = await import(path.join(APP, 'project-template.js'));
  const TP = await import(path.join(APP, 'template-preview.js'));
  async function building(n, h) {
    const src = N.newBuilding({ name: 'Sum', levels: N.stackLevels(n, h, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-01T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(src));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  console.log('== MW.303 template summary');
  const B = await building(2, 3000);
  B.ed.modelChange(V.saveSheet({ number: 'A-101', title: 'Ground floor', paper: 'a1', views: [] }));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const lv0 = OPS.snapshotModel(B.ed).levels[0];
  B.ed.modelChange(V.saveCallout({ name: 'Core', parent: 'plan:' + lv0.guid, crop: [0, 0, 4000, 4000], scale: 20 }));
  B.ed.modelChange(OPS.saveWallAssembly({ version: 1, key: 'wall-brick300', name: 'Brick 300', layers: [{ mat: 'Brick', t: 300, function: 'structure', core: true }] }));
  B.ed.modelChange(OPS.op((w) => { AF.recordUse(w, 'dome-generator', '1.0.0'); return { id: 0, ids: [] }; }));
  const tpl = await PT.templateBytes(B.ed.save(), { WebIFC, IfcModel, name: 'Sum tpl', now: new Date('2026-12-01T12:00:00Z') });
  const S = await TP.templatePreview(tpl, { WebIFC, IfcModel });
  ok(S.ok === true, 'a template reads', JSON.stringify(S).slice(0, 200));
  ok(S.levels.length === 2 && S.levels[0].name === 'Level 1' && S.levels[0].height === 3000 && S.levels[1].elevation === 3000, 'two levels with heights and elevations', JSON.stringify(S.levels));
  ok(S.sheets.length === 1 && S.sheets[0].number === 'A-101' && S.sheets[0].paper === 'a1', 'the sheet', JSON.stringify(S.sheets));
  ok(S.views.filter((v) => v.kind === 'plan').length === 2 && S.views.some((v) => v.kind === 'callout' && v.name === 'Core'), 'the callout is a view', JSON.stringify(S.views));
  ok(S.units === 'mm' || S.units === 'm', 'units read', S.units);
  ok(S.elements === 0, 'no elements in a template');
  ok(S.types.walls.includes('Brick 300') && Array.isArray(S.types.doors), 'the wall type of its own', JSON.stringify(S.types));
  ok(S.addons.some((a) => a.id === 'dome-generator'), 'the add-on record is listed', JSON.stringify(S.addons));
  // an old template with no picture still summarizes (the summary never needs a picture)
  ok(S.picture === undefined, 'no picture field from the file reader (the store keeps it)');
  // cap
  const w = B.w();
  for (let i = 0; i < 60; i++) { try { B.ed.modelChange(V.saveSheet({ number: 'B-' + String(i).padStart(3, '0'), title: 'S' + i, paper: 'a1', views: [] })); } catch (e) { break; } }
  const big = await TP.templatePreview(await PT.templateBytes(B.ed.save(), { WebIFC, IfcModel, name: 'Big', now: new Date() }), { WebIFC, IfcModel });
  ok(big.ok && big.sheets.length === 50 && big.more.sheets >= 1, 'a list is capped at 50 with a count of the rest', big.sheets.length + ' ' + JSON.stringify(big.more));
  // unreadable
  const junk = await TP.templatePreview(new TextEncoder().encode('not an ifc file'), { WebIFC, IfcModel });
  ok(junk.ok === false && typeof junk.error === 'string', 'an unreadable file gives an error value, not a throw', JSON.stringify(junk));
  const empty = await TP.templatePreview(new Uint8Array(0), { WebIFC, IfcModel });
  ok(empty.ok === false, 'an empty file gives an error value');
  // diagram
  const d = TP.levelDiagram(S.levels);
  ok(d.startsWith('data:image/svg+xml') && decodeURIComponent(d).includes('Level 2'), 'the level diagram draws the names');
  ok(TP.levelDiagram([]).startsWith('data:image/svg+xml'), 'a diagram of no levels is still a picture');
  // old function unchanged
  ok(PT.templateSummary(B.w()).levels === 2, 'templateSummary(w) still gives counts');
  void w;
  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
