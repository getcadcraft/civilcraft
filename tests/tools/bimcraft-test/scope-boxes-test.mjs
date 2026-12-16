/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scope-boxes-test.mjs — BimCraft scope boxes and dependent views (MW.656), DOM-free, run by
 *   node bin/test-bimcraft.mjs --scope-boxes
 * scope-boxes.js (boxes kept in the IFC, what follows them, crop and clip geometry, match lines) and the dependent kind of
 * view-copies.js (own crop, everything else the parent's; detach; split).
 */
import path from 'node:path';

export async function scopeBoxesMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const [N, OPS, SB, C, VM, G] = await Promise.all(['new-model.js', 'model-ops.js', 'scope-boxes.js', 'view-copies.js', 'views-model.js', 'model-grids.js'].map(load));
  const { IfcEditor } = await load('ifc-edit.js');
  const { ModelWriter } = await load('model-write.js');
  async function open(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const refusal = (ed, o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  const close = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.01);

  console.log('== MW.656 scope boxes and dependent views');
  const A = await open(new TextEncoder().encode(N.newBuilding({ name: 'A', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const [L1, L2, L3] = A.levels.map((l) => l.guid);
  let n0 = A.ed.changes.length;
  const made = A.ed.modelChange(SB.saveScopeBox({ name: 'Wing A', at: [5000, 4000], w: 10000, h: 8000, angle: 0, bottom: L1, top: L2 }));
  ok(A.ed.changes.length === n0 + 1 && made.box === 'box-1' && SB.readScopeBoxes(A.w())[0].name === 'Wing A', 'a box: one undo step');
  ok(refusal(A.ed, SB.saveScopeBox({ name: 'Wing A', at: [0, 0], w: 500, h: 500 })) === 'model.err.sb.name' && refusal(A.ed, SB.saveScopeBox({ name: 'B', at: [0, 0], w: 50, h: 500 })) === 'model.err.sb.small', 'a name twice, a side under 100 mm: refused');
  const box = () => SB.readScopeBoxes(A.w())[0];
  const plan = SB.boxInPlan(box(), A.w().storeyWorld(A.levels[1].id));
  ok(close(SB.boxCrop(plan, 0), [0, 0, 10000, 8000]), 'its crop on an upright plan is the box');
  ok(close(SB.boxCrop(plan, 90), [1000, -1000, 9000, 9000]), 'on a plan turned a quarter, width and depth swap on the page', SB.boxCrop(plan, 90).join());
  const turned = SB.boxCrop({ c: [0, 0], w: 1000, h: 1000, angle: 45 }, 0);
  ok(close(turned, [-707.107, -707.107, 707.107, 707.107]), 'a box turned to the page takes the upright rectangle round it', turned.join());
  ok(close(SB.clipToBox([-3000, 2000], [20000, 2000], plan).flat(), [0, 2000, 10000, 2000]) && SB.clipToBox([-3000, 20000], [20000, 20000], plan) === null, 'a line is cut to the box; one outside is gone');
  const levels = A.levels;
  ok(SB.levelInRange(box(), levels, L1) && SB.levelInRange(box(), levels, L2) && !SB.levelInRange(box(), levels, L3), 'level range: bottom to top');
  ok(close(SB.boxSpan(plan, [1, 0]), [0, 10000]), 'its span along an elevation');

  A.ed.modelChange(G.placeGrid({ storey: L1, axes: [{ tag: '1', a: [2000, -5000], b: [2000, 20000], fam: 'u' }] }));
  A.ed.modelChange(SB.setShowIn([['grid:1', 'box-1'], ['crop:plan:' + L1, 'box-1'], ['crop:plan:' + L2, 'box-1'], ['level:' + L3, 'box-1']]));
  A.ed.modelChange(G.changeGridAxis('1', { tag: '7' }));
  ok(SB.readShowIn(A.w()).get('grid:7') === 'box-1' && !SB.readShowIn(A.w()).has('grid:1'), 'a grid line renamed keeps the box it shows in');
  ok(refusal(A.ed, SB.setShowIn([['grid:7', 'box-9']])) === 'model.err.sb.gone', 'a box that is not there: refused');

  console.log('== dependent views');
  const of = 'plan:' + L1;
  A.ed.modelChange(VM.setPlanView(L1, { scale: 100, crop: [0, 0, 6000, 6000] }));
  A.ed.modelChange(SB.setShowIn([['crop:' + of, '']]));
  const dep = A.ed.modelChange(C.duplicateView({ of, mode: 'dependent', name: 'L1 part' }));
  const get = (id) => C.readCopies(A.w()).find((c) => c.id === id);
  ok(get(dep.copy).mode === 'dependent' && close(get(dep.copy).range.crop, [0, 0, 6000, 6000]), 'it starts with its parent\'s crop');
  ok(C.annotationKey(C.readCopies(A.w()), dep.copy) === of, 'it shows its parent\'s drafting and dimensions');
  A.ed.modelChange(C.saveCopy(dep.copy, { range: { crop: [0, 0, 3000, 3000] } }));
  ok(close(get(dep.copy).range.crop, [0, 0, 3000, 3000]) && refusal(A.ed, C.saveCopy(dep.copy, { range: { scale: 20 } })) === 'model.err.copy.linked', 'its crop is its own; its scale is not');
  ok(refusal(A.ed, C.duplicateView({ of: 'callout:' + dep.copy, mode: 'dependent', name: 'x' })) === 'model.err.copy.dep', 'no dependent of a dependent');
  A.ed.modelChange(VM.setPlanView(L1, { scale: 50 }));
  A.ed.modelChange(C.makeOwn(dep.copy));
  ok(get(dep.copy).mode === 'own' && get(dep.copy).range.scale === 50 && close(get(dep.copy).range.crop, [0, 0, 3000, 3000]), 'detached: a normal view with the parent\'s scale of now and its own crop', JSON.stringify(get(dep.copy).range));

  n0 = A.ed.changes.length;
  const split = A.ed.modelChange(C.splitDependents({ of, parts: SB.gridCells([0, 0, 10000, 8000], 2, 1).map((crop, i) => ({ name: 'Half ' + (i + 1), crop })).concat([{ name: 'Wing', crop: [0, 0, 10000, 8000], box: 'box-1' }]) }));
  ok(A.ed.changes.length === n0 + 1 && split.copies.length === 3 && SB.readShowIn(A.w()).get('crop:callout:' + split.copies[2]) === 'box-1', 'split: three dependent views in one undo step, one following a box', JSON.stringify(split.copies));
  const m = SB.matchLines(split.copies.slice(0, 2).map((id) => ({ id, rect: get(id).range.crop })));
  ok(m.length === 1 && close([...m[0].p0, ...m[0].p1], [5000, 0, 5000, 8000]) && m[0].a === split.copies[0], 'two halves meet in one match line at the middle', JSON.stringify(m));
  ok(SB.matchLines([{ id: 1, rect: [0, 0, 1000, 1000] }, { id: 2, rect: [3000, 0, 4000, 1000] }]).length === 0, 'parts apart: no match line');
  ok(SB.gridCells([0, 0, 9000, 6000], 3, 2).length === 6 && close(SB.gridCells([0, 0, 9000, 6000], 3, 2)[0], [0, 3000, 3000, 6000]), 'a grid of parts, from the top left');

  const B = await open(A.ed.save());
  ok(SB.readScopeBoxes(B.w()).length === 1 && SB.readShowIn(B.w()).get('crop:plan:' + L2) === 'box-1' && C.readCopies(B.w()).filter((c) => c.mode === 'dependent').length === 3, 'saved and opened again');
  A.ed.modelChange(SB.deleteScopeBox('box-1'));
  ok(!SB.readScopeBoxes(A.w()).length && !SB.readShowIn(A.w()).size, 'a box deleted takes what followed it with it');

  console.log('== MW.701 sections and elevations');
  {
    const [SV, RS, PV] = await Promise.all(['scope-views.js', 'res-sheets.js', 'projected-views.js'].map(load));
    const E = await open(new TextEncoder().encode(N.newBuilding({ name: 'E', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'e.ifc', now: new Date('2026-12-13T12:00:00Z') })));
    const [g1, g2, g3] = E.levels.map((l) => l.guid);
    E.ed.modelChange(SB.saveScopeBox({ name: 'Wing A', at: [5000, 4000], w: 10000, h: 8000, angle: 0, bottom: g1, top: g2 }));
    E.ed.modelChange(RS.placeSectionLine({ level: g1, a: [-2000, 3000], b: [30000, 3000], name: 'A', depth: 5000 }));
    E.ed.modelChange(RS.placeSectionLine({ level: g1, a: [-2000, 30000], b: [30000, 30000], name: 'B', depth: 5000 }));
    const [sa, sb] = ['A', 'B'].map((n) => 'section:' + RS.readSectionLines(E.w()).find((s) => s.name === n).guid);
    const set = (k) => SV.viewSettings(E.w(), k);
    const xs = (k) => [Math.min(set(k).crop[0], set(k).crop[2]), Math.max(set(k).crop[0], set(k).crop[2])];
    ok(set(sa).crop === null && !set(sa).box, 'a section starts with its own crop (none)');
    E.ed.modelChange(SB.setShowIn([['crop:' + sa, 'box-1'], ['crop:' + sb, 'box-1'], ['crop:elevation:south', 'box-1']]));
    const span = set(sa).crop;
    ok(set(sa).box === 'box-1' && !set(sa).miss && Math.abs(span[2] - span[0] - 10000) < 0.1 && close([span[1], span[3]], [0, 3000]), 'a section takes its sides and levels from the box', JSON.stringify(span));
    ok(set(sb).miss === true && set(sb).crop === null, 'a section line that misses the box keeps its own crop and says so');
    const el = set('elevation:south').crop;
    ok(Math.abs(el[2] - el[0] - 10000) < 0.1 && close([el[1], el[3]], [0, 3000]), 'an elevation too', JSON.stringify(el));
    E.ed.modelChange(SB.saveScopeBox({ id: 'box-1', w: 6000 }));
    ok(Math.abs(xs(sa)[1] - xs(sa)[0] - 6000) < 0.1, 'a box resized: the section follows');
    E.ed.modelChange(SB.saveScopeBox({ id: 'box-1', top: g1 }));
    ok(close([set(sa).crop[1], set(sa).crop[3]], [0, 3000]), 'lowest and highest on one level: that storey', JSON.stringify(set(sa).crop));
    E.ed.modelChange(SB.saveScopeBox({ id: 'box-1', top: '', bottom: '' }));
    ok(set(sa).crop[1] === -SV.OPEN && set(sa).crop[3] === SV.OPEN, 'no limit: open above and below');
    E.ed.modelChange(SB.saveScopeBox({ id: 'box-1', w: 10000, bottom: g1, top: g2 }));

    // grids and level marks that show only in the box
    E.ed.modelChange(SB.setShowIn([['grid:1', 'box-1'], ['grid:2', 'box-1'], ['level:' + g1, 'box-1']]));
    const ctx = SV.viewContext(E.w()), r = set(sa).crop;
    const view = SV.limitView(E.w(), ctx, { grids: [{ tag: '1', x: (r[0] + r[2]) / 2 }, { tag: '2', x: r[2] + 5000 }, { tag: '3', x: r[2] + 5000 }], notes: [{ t: 'level', y: 0, x0: r[0] - 300, x1: r[2] + 600 }, { t: 'level', y: 3000, x0: r[0] - 300, x1: r[2] + 600 }] }, sa);
    ok(view.grids.map((g) => g.tag).join() === '1,3' && view.grids[0].y0 === 0 && view.grids[0].y1 === 3000 && view.grids[1].y0 === undefined, 'a grid shown in the box stops at it; outside it is gone; another is as it was', JSON.stringify(view.grids));
    ok(close([view.notes[0].x0, view.notes[0].x1], [r[0], r[2]]) && view.notes[1].x1 === r[2] + 600, 'a level mark shown in the box stops at its sides', JSON.stringify(view.notes));

    // dependents
    for (const of of [sa, 'elevation:south']) {
      E.ed.modelChange(PV.setProjectedView(of, { scale: 100 }));
      const d = E.ed.modelChange(C.duplicateView({ of, mode: 'dependent', name: 'part of ' + of.slice(0, 3) }));
      const c = () => C.readCopies(E.w()).find((x) => x.id === d.copy);
      ok(c().mode === 'dependent' && SB.readShowIn(E.w()).get('crop:callout:' + d.copy) === 'box-1' && set('callout:' + d.copy).scale === 100, 'a dependent of ' + of.slice(0, 7) + ' follows its parent\'s box and scale');
      E.ed.modelChange(SB.setShowIn([['crop:callout:' + d.copy, '']]));
      E.ed.modelChange(C.saveCopy(d.copy, { range: { crop: [0, 0, 2000, 2000] } }));
      E.ed.modelChange(PV.setProjectedView(of, { scale: 50 }));
      ok(set('callout:' + d.copy).scale === 50 && close(set('callout:' + d.copy).crop, [0, 0, 2000, 2000]), 'the parent\'s scale changes it; its crop is its own', JSON.stringify(set('callout:' + d.copy)));
      ok(C.annotationKey(C.readCopies(E.w()), d.copy) === of, 'it shows its parent\'s drafting');
      E.ed.modelChange(C.makeOwn(d.copy));
      ok(c().mode === 'own' && c().range.scale === 50 && close(c().range.crop, [0, 0, 2000, 2000]), 'detached: its own view', JSON.stringify(c().range));
      E.ed.modelChange(C.deleteCopy(d.copy));
    }
    const cells = SB.gridCells([0, -500, 20000, 6500], 2, 1);
    const sp = E.ed.modelChange(C.splitDependents({ of: sa, parts: cells.map((crop, i) => ({ name: 'S ' + (i + 1), crop })) }));
    const m = SV.matchNotes(E.w(), SV.viewContext(E.w()), sa, { bounds: { x0: 0, y0: 0, x1: 20000, y1: 6000 }, ref: (id) => id, text: (kind, f) => kind + ':' + Object.values(f).join('/') });
    ok(m.length === 1 && close([...m[0].a, ...m[0].b], [10000, 0, 10000, 6000]) && m[0].text === 'both:' + sp.copies.join('/'), 'split in two: one match line on the parent', JSON.stringify(m));
    const mine = SV.matchNotes(E.w(), SV.viewContext(E.w()), 'callout:' + sp.copies[0], { bounds: { x0: 0, y0: 0, x1: 10000, y1: 6000 }, ref: (id) => id, text: (kind, f) => kind + ':' + f.ref });
    ok(mine.length === 1 && mine[0].side === -1 && mine[0].text === 'see:' + sp.copies[1], 'on a part, the line names the other part', JSON.stringify(mine));
    const F = await open(E.ed.save());
    ok(SB.readShowIn(F.w()).get('crop:' + sa) === 'box-1' && C.readCopies(F.w()).filter((c) => c.mode === 'dependent').length === 2 && Math.abs(SV.viewSettings(F.w(), sa).crop[2] - SV.viewSettings(F.w(), sa).crop[0] - 10000) < 0.1, 'saved and opened again');
    E.ed.modelChange(SB.deleteScopeBox('box-1'));
    ok(set(sa).crop === null && !set(sa).box, 'the box deleted: the section has its own crop again');
  }

  console.log('== CAD cut to a crop');
  const CL = await load('cad-clip.js');
  const P = (x, y) => ({ x, y, z: 0 });
  const cut = CL.clipCadEntities([{ type: 'LINE', start: P(-5, 5), end: P(15, 5) }, { type: 'LINE', start: P(20, 20), end: P(30, 30) }, { type: 'TEXT', insert: P(50, 5) }, { type: 'LWPOLYLINE', closed: true, vertices: [P(5, 5), P(15, 5), P(15, 8), P(5, 8)] },
    { type: 'HATCH', loops: [{ polyline: { vertices: [P(-5, -5), P(5, -5), P(5, 5), P(-5, 5)] } }] }, { type: 'CIRCLE', center: P(10, 5), radius: 2 }], [0, 0, 10, 10]);
  ok(close([cut[0].start.x, cut[0].end.x], [0, 10]) && !cut.some((e) => e.type === 'TEXT') && cut.every((e) => e.type === 'HATCH' || [e.start, e.end].every((p) => p.x <= 10.001 && p.x >= -0.001)), 'lines, polylines and circles end at the edge; what is outside is gone');
  const h = cut.find((e) => e.type === 'HATCH').loops[0].polyline.vertices;
  ok(Math.min(...h.map((p) => p.x)) === 0 && Math.min(...h.map((p) => p.y)) === 0 && Math.max(...h.map((p) => p.x)) === 5, 'a fill is cut as an area');

  console.log(`\nscope boxes: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
