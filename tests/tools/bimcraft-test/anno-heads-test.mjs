/* SPDX-License-Identifier: Apache-2.0 */
/** anno-heads-test.mjs — MW.698: own grid, level and section heads (anno-heads.js): the head family, grid / level / section types in the
 * file, and what sheets, PDF and DXF draw.   node bin/test-bimcraft.mjs --annoheads */
import path from 'node:path';

export async function annoHeadsMode({ APP, WebIFC, IfcModel, quiet }) {
  let good = 0, bad = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const H = await imp('anno-heads.js'), FM = await imp('family-model.js'), FO = await imp('family-ops.js'), FE = await imp('family-edit.js');
  const G = await imp('model-grids.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js'), { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js');
  const PDF = await imp('model-pdf.js'), SH = await imp('res-sheets.js'), CAD = await imp('plan-cad.js'), CV = await imp('comforts-views.js');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Heads', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'h.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => { const w = new ModelWriter(WebIFC, ed.api, ed.mid); FO.familyWriter(w); return w; };
  const run = (o) => ed.modelChange(o);
  const storey = OPS.snapshotModel(ed).levels[0].guid;

  console.log('== a head family');
  run(FO.newFamily({ name: 'Hex', category: 'annotation_head', key: 'fam-hex' }));
  let fam = FM.familyFor(W(), 'fam-hex');
  ok(fam && fam.category === 'annotation_head' && !fam.solids.length, 'a new head has no solids and is a family');
  fam = FE.removeSymbolPart(fam, 'p1').fam;
  fam = FE.addHexagon(fam).fam;
  run(FO.saveFamily(fam));
  const geom = H.headGeometry(FM.familyFor(W(), 'fam-hex'));
  ok(geom.length === 2 && geom.some((x) => x.kind === 'ring' && x.pts.length === 6) && geom.some((x) => x.text === '{Label}'), 'saved: a hexagon and a label field', JSON.stringify(geom));
  ok(!FO.unhostedFamilies(W()).some((f) => f.key === 'fam-hex') && H.headFamilies(W()).length === 1, 'a head is not offered for placing');
  ok(![...FM.familyIndex(W()).sizes.values()].some((s) => s.family === 'fam-hex'), 'and has no size types');

  console.log('== grid types');
  run(G.placeGrid({ storey, axes: G.gridLayout({ u: { count: 2, spacing: 6000, first: '1' }, v: { count: 2, spacing: 5000, first: 'A' } }) }));
  ok(H.headBook(W()).grid('1') === null, 'no type: the built-in bubbles, as before');
  run(H.saveHeadType({ kind: 'grid', name: 'Hex', start: 'fam-hex', end: 'fam-hex', pattern: 'solid', color: '#cc0000', gap: 10 }));
  const id = H.headBook(W()).types[0].id;
  run(H.setHeadUse('grid', ['1', 'A'], id));
  let book = H.headBook(W());
  ok(book.grid('1').start.length === 2 && book.grid('A').end.length === 2 && book.grid('2') === null, 'two lines use it');
  const sceneOf = () => { const b = H.headBook(W()); return { walls: [], symbols: [], rooms: [], dims: [], cut: [], above: [], below: [], grids: G.toPlan(W(), W().byGuid(storey), G.readGrids(W()))[0].axes.map((x) => ({ tag: x.tag, a: x.a, b: x.b, bubbles: 'both', style: b.grid(x.tag) || undefined })) }; };
  const sheet = () => SH.planSheet('A-101', 'Plan', sceneOf(), { paper: 'a3', units: 'mm' }).items;
  const hexes = (items) => items.filter((i) => i.t === 'line' && i.pts.length === 7 && i.color === '#cc0000').length;
  let items = sheet();
  ok(hexes(items) === 4, 'sheet: a hexagon at both ends of 1 and A', String(hexes(items)));
  ok(items.filter((i) => i.t === 'text' && i.s === '1').length === 2 && items.filter((i) => i.t === 'text' && i.s === 'A').length === 2, 'sheet: their labels');
  ok(items.filter((i) => i.t === 'line' && i.color === '#cc0000' && i.pts.length === 2 && !i.dash).length === 4, 'sheet: solid red lines broken in the middle');
  const pdf = () => new TextDecoder('latin1').decode(PDF.planPdf(sceneOf(), { units: 'mm', paper: 'a4' }).bytes);
  ok(/0\.8 0 0 RG/.test(pdf()), 'PDF: in the type color');
  const dxf = () => CAD.planCad(sceneOf(), { units: 'mm' });
  const polys = (m) => m.blocks[0].entities.filter((e) => e.type === 'LWPOLYLINE' && e.layer === 'A-GRID-IDEN' && e.vertices.length === 6).length;
  ok(polys(dxf()) === 4, 'DXF: four hexagons', String(polys(dxf())));

  console.log('== one end only, every line of the type');
  run(H.saveHeadType({ ...book.types[0], end: 'none' }));
  ok(hexes(sheet()) === 2 && polys(dxf()) === 2, 'sheet and DXF: one hexagon a line', hexes(sheet()) + ' ' + polys(dxf()));

  console.log('== the type follows its line');
  run(G.changeGridAxis('1', { tag: '7' }));
  book = H.headBook(W());
  ok(book.grid('7') && !book.use.grid['1'], 'renamed');
  run(G.moveGridAxes([{ tag: '7', d: [1000, 0] }], { storey, copy: true }));
  ok(Object.keys(H.headBook(W()).use.grid).length === 3, 'a copy of a line takes its type');
  run(G.removeGridAxes(['7']));
  ok(!H.headBook(W()).use.grid['7'], 'a deleted line leaves none');
  run(H.removeHeadType(id));
  ok(H.headBook(W()).grid('A') === null && !Object.keys(H.headBook(W()).use.grid).length, 'a deleted type: built-in again');
  let why = null; try { run(H.saveHeadType({ kind: 'grid', name: ' ' })); } catch (e) { why = e.key; }
  ok(why === 'heads.err.name', 'a type needs a name');

  console.log('== level and section heads');
  run(H.saveHeadType({ kind: 'level', name: 'L', start: 'none', end: 'fam-hex' }));
  book = H.headBook(W());
  run(H.setHeadUse('level', [storey], book.types[0].id));
  const style = H.headBook(W()).level(storey);
  const P = (q) => [q[0] / 100, q[1] / 100];
  const lv = CV.noteItems([{ t: 'level', y: 0, x0: 0, x1: 10000, name: 'Level 1', text: '0', head: style }], P, 0.01);
  ok(lv.some((i) => i.t === 'text' && i.s === 'Level 1') && lv.filter((i) => i.t === 'line' && i.pts.length === 7).length === 1 && !lv.some((i) => i.t === 'fill' && i.polys[0].length === 3), 'a level mark draws its head, not the triangle');
  const sec = SH.planSheet('A-101', 'Plan', { walls: [], symbols: [{ key: 1, lines: [[0, 0, 5000, 0]], poly: [[0, -100], [5000, -100], [5000, 100], [0, 100]] }], rooms: [], dims: [], cut: [], above: [], below: [], heads: [{ at: [0, 0], dir: [1, 0], head: style.end, fields: { Label: 'S' } }, { at: [5000, 0], dir: [-1, 0], head: style.end, fields: { Label: 'S' } }] }, { paper: 'a3', units: 'mm' }).items;
  ok(sec.filter((i) => i.t === 'text' && i.s === 'S').length === 2, 'section heads on a sheet');
  const geomText = H.headGeometry(FM.familyFor(W(), 'fam-hex'));
  const at = H.headItems(geomText, [10, 0], [1, 0], { Label: 'A' });
  ok(at.findIndex((i) => i.t === 'text') > at.findLastIndex((i) => i.t === 'fill'), 'the label is drawn over the shape, whichever part came first', at.map((i) => i.t).join());
  const xs = at.find((i) => i.t === 'fill').polys[0].map((p) => p[0]);
  ok(Math.abs(Math.min(...xs) - 10) < 1e-9 && Math.abs(Math.max(...xs) - 18) < 1e-9, 'the head stands just past the line end', Math.min(...xs) + ' ' + Math.max(...xs));
  ed.modelChange(FO.removeFamily('fam-hex'));
  ok(H.headBook(W()).level(storey).end === 'builtin', 'its family removed: the built-in mark');

  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
