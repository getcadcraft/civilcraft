/* SPDX-License-Identifier: Apache-2.0 */
/**
 * standards-test.mjs: MW.697, the project standards file: save from one real IFC model, read into another, compare, keep / replace /
 * rename, one undo step, and a file that is wrong, hostile or from a newer version.   DOM-free: node bin/test-bimcraft.mjs --standards
 */
import path from 'node:path';

export async function standardsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, JSON.stringify(a) + ' != ' + JSON.stringify(b));
  const load = (m) => import(path.join(APP, m));
  const { ModelWriter } = await load('model-write.js'), { IfcEditor } = await load('ifc-edit.js'), N = await load('new-model.js');
  const S = await load('standards-file.js'), H = await load('hatch-patterns.js'), M = await load('project-materials.js'), PH = await load('photo-materials.js'), V = await load('views-model.js');
  const KS = await load('kind-template-store.js'), OS = await load('opening-styles.js'), OPS = await load('model-ops.js'), TG = await load('tags.js'), TS = await load('tag-style-store.js');
  const AS = await load('anno-standard.js'), PS = await load('print-style.js'), OT = await load('opening-types.js');
  const open = async (name) => {
    const src = N.newBuilding({ name, levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: name + '.ifc', now: new Date('2026-12-14T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(src));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  };
  const set = (P, fn) => P.ed.modelChange((e) => { const w = new ModelWriter(e.W, e.api, e.mid); return w.run(() => { fn(w); return { id: null, ids: [] }; }); });
  const refusal = (P, o) => { try { P.ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  const LINES = [{ angle: 45, x: 0, y: 0, dx: 0, dy: 4, dashes: [] }];
  const A = await open('A'), B = await open('B');

  console.log('== project A: one of each kind');
  set(A, (w) => H.writePatterns(w, [{ name: 'FENCE', description: 'posts', lines: LINES }]));
  set(A, (w) => M.saveMaterial(w, { id: 'material-oak', name: 'Oak', category: 'Wood', defaultThickness: 20, color: '#aa7744', fill: 'diagonal', fillColor: '#333333', notes: '', pattern: 'FENCE' }));
  set(A, (w) => PH.writeRecords(w, [{ id: 'photo-0000000a', name: 'Stone', size: 1.2, rough: 0.5, bump: 1, color: '#808080', png: 'iVBORw0KGgo=' }]));
  A.ed.modelChange(V.saveTemplate({ name: 'Working plan', cut: 1100, top: 0, bottom: 0, depth: 60, hidden: ['IfcSpace'], scale: 75 }));
  set(A, (w) => w.upsertPset(w.api.GetLineIDsWithType(w.mid, WebIFC.IFCPROJECT).get(0), KS.KIND_PSET, [['Sections', 'IFCTEXT', JSON.stringify({ kind: 'section', settings: { scale: 50, detail: 'fine', crop: [0, 0, 100, 100], designChoice: { x: 'y' } } })]]));
  set(A, (w) => OS.writeStyles(w, [OS.cleanStyle({ id: 'ostyle-a1', name: 'W3', typeKey: OT.WINDOW_TYPES[0].key, width: 1200, height: 1100, sill: 900 })]));
  A.ed.modelChange(TG.saveDefsOp([{ name: 'Acoustic', kind: 'text', values: [], classes: ['IfcWall'] }]));
  A.ed.modelChange(TS.saveTagStyle({ door: { shape: 'circle', second: 'p:CadCraft_Tags.Acoustic' } }));
  A.ed.modelChange(AS.saveAnnoStandard({ text: 3.5 }));
  A.ed.modelChange(PS.setPrintStyle({ mode: 'table', table: 'monochrome' }));
  const saved = S.fileText(A.w(), 'A');
  eq(saved.leftOut, [], 'nothing unreadable in A');
  const doc = JSON.parse(saved.text);
  eq([doc.format, doc.version, doc.unit, doc.from.project], ['cadcraft-standards', 1, 'mm', 'A'], 'format and version');
  eq(Object.keys(doc.sections).sort(), ['annotationSizes', 'hatchPatterns', 'materials', 'openingStyles', 'penTable', 'photoMaterials', 'tagDefs', 'tagStyle', 'viewTemplates'], 'every kind is in the file');
  ok(doc.sections.photoMaterials[0].png === 'iVBORw0KGgo=', 'the picture is inside the file');
  eq(doc.sections.viewTemplates.find((t) => t.name === 'Sections').settings.crop, undefined, 'a crop box stays with its building');

  console.log('== read into project B');
  const p = S.parseStandards(saved.text);
  ok(p.ok && !p.newer && !p.leftOut.length, 'the file reads back whole', JSON.stringify(p.leftOut));
  let c = S.compare(B.w(), p);
  const of = (cmp, section, name) => cmp.items.find((i) => i.section === section && i.name === name);
  eq(['hatchPatterns:FENCE', 'viewTemplates:Working plan', 'viewTemplates:Sections', 'materials:Oak', 'materials:Gypsum board', 'photoMaterials:Stone', 'openingStyles:W3', 'tagDefs:Acoustic', 'annotationSizes:text', 'penTable:monochrome', 'tagStyle:door', 'tagStyle:window'].map((k) => of(c, ...k.split(':'))?.status),
    ['new', 'new', 'new', 'new', 'same', 'new', 'new', 'new', 'new', 'new', 'new', 'same'], 'new and same are told apart');
  const pick = (cmp, action = 'add') => Object.fromEntries(cmp.items.filter((i) => i.status !== 'same').map((i) => [i.id, { action }]));
  const before = S.fileText(B.w()).text, depth = B.ed.changes.length, rep = {};
  B.ed.modelChange(S.applyOp(p, pick(c), rep));
  eq(B.ed.changes.length - depth, 1, 'one change in the list');
  eq([rep.renamed, rep.also.length], [0, 0], 'nothing renamed');
  eq(H.readPatterns(B.w()).map((x) => x.name), ['FENCE'], 'the hatch pattern is in B');
  eq(V.readTemplates(B.w()).map((t) => [t.name, t.cut, t.scale, t.hidden]), [['Working plan', 1100, 75, ['IfcSpace']]], 'the plan template is in B');
  eq(KS.readKindTemplates(B.w()).map((t) => [t.name, t.kind, t.settings.scale]), [['Sections', 'section', 50]], 'the section template is in B');
  eq(M.readMaterials(B.w()).filter((m) => m.name === 'Oak').map((m) => [m.id, m.pattern, m.patternLines?.length]), [['material-oak', 'FENCE', 1]], 'the material draws with the pattern');
  eq(PH.readRecords(B.ed.api, B.ed.mid).records.map((r) => r.name), ['Stone'], 'the photo material is in B');
  eq(OS.readStyles(B.w()).map((s) => s.name), ['W3'], 'the window style is in B');
  eq([TG.readProjectDefs(B.w()).map((d) => d.name), TS.readTagStyleW(B.w()).door.shape, AS.readAnnoStandard(B.w()).heights, PS.readPrintStyle(B.w()).name, PS.readPrintStyle(B.w()).mode], [['Acoustic'], 'circle', { text: 3.5 }, 'monochrome', 'table'], 'tags, tag style, sizes and pen table');
  ok(S.compare(B.w(), p).items.every((i) => i.status === 'same'), 'read again: everything is the same', JSON.stringify(S.compare(B.w(), p).items.filter((i) => i.status !== 'same')));
  B.ed.undo();
  eq(S.fileText(B.w()).text, before, 'one Undo takes all of it back');
  B.ed.redo();
  ok(S.compare(B.w(), p).items.every((i) => i.status === 'same'), 'Redo brings it back');

  console.log('== changed in A: differs, replace, rename, keep');
  set(A, (w) => H.writePatterns(w, [{ name: 'FENCE', description: 'rails', lines: [{ ...LINES[0], angle: 30 }] }]));
  A.ed.modelChange(V.saveTemplate({ name: 'Working plan', cut: 1500, top: 0, bottom: 0, depth: 60, hidden: [], scale: 100 }, 'Working plan'));
  const p2 = S.parseStandards(S.fileText(A.w(), 'A').text);
  c = S.compare(B.w(), p2);
  eq([of(c, 'hatchPatterns', 'FENCE').status, of(c, 'viewTemplates', 'Working plan').status, of(c, 'materials', 'Oak').status], ['differs', 'differs', 'same'], 'what changed is shown as differing');
  eq(refusal(B, S.applyOp(p2, {}, {})), 'stdfile.err.nothing', 'keep everything: nothing to do');
  eq(refusal(B, S.applyOp(p2, pick(c, 'add'), {})), 'stdfile.err.nothing', 'a tick alone never replaces what differs');
  B.ed.modelChange(S.applyOp(p2, { [of(c, 'viewTemplates', 'Working plan').id]: { action: 'replace' }, [of(c, 'hatchPatterns', 'FENCE').id]: { action: 'rename', name: 'fence new' } }, rep));
  eq([rep.replaced, rep.renamed], [1, 1], 'one replaced, one added under a new name');
  eq(V.readTemplates(B.w()).map((t) => [t.name, t.cut, t.scale]), [['Working plan', 1500, 100]], 'Replace takes the file’s template');
  eq(H.readPatterns(B.w()).map((x) => [x.name, x.lines[0].angle]), [['FENCE', 45], ['FENCE_NEW', 30]], 'the renamed pattern sits beside mine');
  B.ed.undo();
  eq(V.readTemplates(B.w()).map((t) => t.cut), [1100], 'and one Undo again');

  console.log('== a chosen item brings what it needs; a renamed need is followed');
  const C = await open('C');
  c = S.compare(C.w(), p);
  C.ed.modelChange(S.applyOp(p, { [of(c, 'materials', 'Oak').id]: { action: 'add' }, [of(c, 'tagStyle', 'door').id]: { action: 'add' } }, rep));
  eq(rep.also.map((x) => x.name), ['FENCE', 'Acoustic'], 'the pattern and the tag came along, and are said');
  const D = await open('D');
  set(D, (w) => H.writePatterns(w, [{ name: 'FENCE', description: 'mine', lines: [{ ...LINES[0], angle: 10 }] }]));
  c = S.compare(D.w(), p);
  D.ed.modelChange(S.applyOp(p, { [of(c, 'materials', 'Oak').id]: { action: 'add' }, [of(c, 'hatchPatterns', 'FENCE').id]: { action: 'rename' } }, rep));
  eq([H.readPatterns(D.w()).map((x) => x.name), M.readMaterials(D.w()).find((m) => m.name === 'Oak').pattern], [['FENCE', 'FENCE_2'], 'FENCE_2'], 'the material names the renamed pattern');

  console.log('== wrong, hostile and newer files');
  eq(['nonsense', '{"format":"x"}', JSON.stringify({ format: 'cadcraft-standards', version: 1, unit: 'in', sections: {} })].map((t) => S.parseStandards(t).reason), ['stdfile.err.json', 'stdfile.err.format', 'stdfile.err.unit'], 'refused with the reason');
  const newer = S.parseStandards(JSON.stringify({ format: 'cadcraft-standards', version: 7, sections: { lineStyles: [{ name: 'x' }], hatchPatterns: [{ name: 'OK', lines: LINES }, { name: 'BAD NAME,', lines: [] }, { name: 'OK', lines: LINES }],
    viewTemplates: [{ name: '__proto__', kind: 'plan', settings: {} }, { name: 'T', kind: 'unrolled', settings: {} }, { name: 'Upside', kind: 'plan', settings: { cut: 10, bottom: 500 } }], materials: 'no' } }));
  ok(newer.ok && newer.newer, 'a newer version is read');
  eq(newer.sections.hatchPatterns.map((x) => x.name), ['OK'], 'what this version knows');
  eq(newer.sections.viewTemplates, [], 'no hostile or unknown template');
  eq(newer.leftOut.map((x) => x.why), ['stdfile.why.unknown', 'stdfile.why.newer', 'stdfile.why.dup', 'stdfile.why.bad', 'stdfile.why.newer', 'stdfile.why.newer', 'stdfile.why.newer'], 'each part left out is listed');
  ok(({}).polluted === undefined, 'no prototype pollution');
  console.log(`standards: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
