/* SPDX-License-Identifier: Apache-2.0 */
/**
 * elev-draft-test.mjs — MW.689, drafting in elevations and sections, DOM-free, run by
 *   node bin/test-bimcraft.mjs --elevdraft
 * elev-draft.js (snaps, picking, trim / extend, crop), the view keys in drafting.js, one undo step each, saved and opened again,
 * the section's line deleted, the plan's line tools not seeing them, the sheet items and the DXF.
 */
import path from 'node:path';

export async function elevDraftMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const [N, OPS, DR, ED, RS, CAD, DXF, LE] = await Promise.all(['new-model.js', 'model-ops.js', 'drafting.js', 'elev-draft.js', 'res-sheets.js', 'plan-cad.js', 'plan-dxf.js', 'line-elements.js'].map(load));
  const { IfcEditor } = await load('ifc-edit.js');
  const { ModelWriter } = await load('model-write.js');
  const dec = (b) => new TextDecoder().decode(b);
  async function open(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const refusal = (ed, o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const same = (a, b) => a.length === b.length && a.every((p, i) => near(p[0], b[i][0]) && near(p[1], b[i][1]));

  console.log('== MW.689 drafting in elevations and sections: geometry');
  const floor = [[0, 0], [1000, 0]];
  ok(same(ED.trimExtend([[500, -300], [500, 800]], floor, [500, 600]), [[500, 0], [500, 800]]), 'trim: a line across a floor edge keeps the clicked side (above)');
  ok(same(ED.trimExtend([[500, -300], [500, 800]], floor, [500, -200]), [[500, -300], [500, 0]]), 'trim: clicked below, the part below stays');
  ok(same(ED.trimExtend([[500, 900], [500, 200]], floor, [500, 500]), [[500, 900], [500, 0]]), 'extend: a line short of the edge is carried on to it');
  ok(same(ED.trimExtend([[0, 500], [200, 300], [300, 100]], floor, [200, 300]), [[0, 500], [200, 300], [350, 0]]), 'extend: a polyline along its last leg');
  ok(ED.trimExtend([[0, 100], [900, 100]], floor, [10, 100]) === null, 'a line beside the edge (parallel) cannot reach it');
  const items = [{ guid: 'a', lines: [[[0, 0], [100, 0]]] }, { guid: 'h', closed: true, lines: [[[0, 100], [100, 100], [100, 200], [0, 200]]], rings: [[[0, 100], [100, 100], [100, 200], [0, 200]]] }];
  ok(ED.hitItem(items, [50, 3], 5)?.guid === 'a' && ED.hitItem(items, [50, 150], 5)?.guid === 'h' && ED.hitItem(items, [500, 500], 5) === null, 'pick: on a line, inside a hatch, nowhere');
  const sp = (p, o) => ED.snapPoint(p, { edges: [floor], levels: [3000], tol: 50, ...o });
  ok(sp([990, 20]).kind === 'end' && sp([510, 20]).kind === 'mid' && sp([300, 20]).kind === 'on' && near(sp([300, 20]).p[1], 0) && sp([4000, 2980]).kind === 'level' && sp([4000, 1500]) === null, 'snaps: end, middle, on the edge, a level line, nothing');
  ok(sp([990, 20], { kinds: (k) => k !== 'end' }).kind === 'on', 'a snap kind switched off does not catch');
  const cut = ED.cropItem({ guid: 'c', lines: [[[0, 0], [200, 0]]], segs: [], rings: null, arc: {} }, { x0: 50, y0: -10, x1: 100, y1: 10 });
  ok(cut && same(cut.lines[0], [[50, 0], [100, 0]]) && !cut.arc && ED.cropItem({ lines: [[[0, 500], [1, 500]]] }, { x0: 0, y0: 0, x1: 10, y1: 10 }) === null, 'a view crop cuts an item and drops one outside it');

  console.log('== in the file');
  const A = await open(new TextEncoder().encode(N.newBuilding({ name: 'S', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const L = A.levels[0].guid, frame = { o: [0, 2000], right: [1, 0] };
  const sec = A.ed.modelChange(RS.placeSectionLine({ level: L, a: [-1000, 2000], b: [7000, 2000] }));
  const sguid = RS.readSectionLines(A.w())[0].guid, key = 'section:' + sguid;
  ok(!!sec && DR.isViewKey(key) && DR.isViewKey('elevation:south') && !DR.isViewKey('elevation:up') && DR.isUpright(key) && !DR.isUpright('plan:' + L), 'sections and the four elevations are views of drafting');
  const mine = () => DR.readDrafting(A.w()).filter((d) => d.view === key);
  const n0 = A.ed.changes.length;
  A.ed.modelChange(ED.addItem({ kind: 'lines', pts: [[1000, -500], [1000, 2000]], view: key, level: L, frame }));
  A.ed.modelChange(ED.addItem({ kind: 'hatch', pts: [[2000, 0], [3000, 0], [3000, 800], [2000, 800]], pattern: 'diagonal', view: key, level: L, frame }, { weight: 4, dash: 'dash' }));
  A.ed.modelChange(ED.addItem({ kind: 'mask', pts: [[4000, 0], [4500, 0], [4500, 500]], view: key, level: L, frame }));
  A.ed.modelChange(ED.addItem({ kind: 'arc', center: [5000, 1000], radius: 300, a0: 0, a1: 180, view: key, level: L, frame }));
  ok(A.ed.changes.length === n0 + 4 && mine().map((d) => d.kind).join() === 'lines,hatch,mask,arc', 'line, hatch with its own pen, mask, arc: one undo step each', mine().map((d) => d.kind).join());
  const file = dec(A.ed.save());
  ok(/IFCDIRECTION\(\(0\.,-1\.,0\.\)\)/.test(file), 'written standing in the view\'s plane (axis toward the viewer)');
  const [line, hatch] = mine();
  A.ed.modelChange(ED.trimItem(line.guid, ED.trimExtend(line.pts, floor, [1000, 1000])));
  ok(same(mine()[0].pts, [[1000, 0], [1000, 2000]]), 'trimmed to the floor edge');
  A.ed.modelChange(DR.moveDrafting([hatch.guid], 100, 200));
  ok(same(mine()[1].pts.slice(0, 1), [[2100, 200]]), 'hatch moved');
  A.ed.modelChange(ED.copyItems([hatch.guid], 1500, 0, { level: L, frame }));
  ok(mine().length === 5 && same(mine()[4].pts.slice(0, 1), [[3600, 200]]), 'copied');
  const drawn = () => ED.viewItemsDrafting(A.w(), key);
  ok(drawn()[1].pen?.w === 4 && drawn()[4].pen?.w === 4 && drawn()[4].pen.dash === 'dash' && !drawn()[0].pen, 'the pen goes with the item and its copy');
  A.ed.modelChange(ED.penItems(key, [hatch.guid], { weight: null, dash: 'solid' }));
  ok(!drawn()[1].pen && drawn()[4].pen, 'and is taken off again');
  ok(refusal(A.ed, ED.trimItem('gone', [[0, 0], [1, 1]])) === 'model.err.gone', 'a gone item: refused');
  ok(!LE.readLineElements(A.w(), A.levels[0].id).some((e) => e.kind === 'drawn' || e.kind === 'draftline'), 'the plan\'s Trim / extend does not see a section\'s lines');

  console.log('== saved, opened again, drawn');
  const B = await open(A.ed.save());
  const back = DR.readDrafting(B.w()).filter((d) => d.view === key);
  ok(back.map((d) => d.kind).join() === 'lines,hatch,mask,arc,hatch' && same(back[0].pts, [[1000, 0], [1000, 2000]]), 'saved and opened again');
  const its = ED.viewItemsDrafting(B.w(), key);
  const sheet = RS.viewItems({ drafting: its, lines: [], cuts: [] }, ([x, y]) => [x / 50, y / 50], 1 / 50);
  ok(sheet.some((i) => i.t === 'line' && i.pts.length === 2 && near(i.pts[0][0], 20) && near(i.pts[1][1], 40)) && sheet.some((i) => i.t === 'fill' && i.g === 1) && sheet.filter((i) => i.t === 'line').length > 8, 'the sheet (and its PDF) draws line, hatch strokes and mask');
  const model = CAD.setCad({ sections: [{ title: 'Section A', view: { drafting: its, lines: [], cuts: [], bounds: { x0: 0, y0: -500, x1: 6000, y1: 3000 }, scale: 50, notes: [] } }] }, { units: 'mm' });
  const dxf = DXF.modelDxf(model).text;
  const lines = new Set(dxf.split(/\r?\n/).map((x) => x.trim()));
  ok(['A-DETL', 'A-DETL-PATT', 'A-DETL-MASK', 'LINE', 'ARC', 'HATCH'].every((x) => lines.has(x)), 'the DXF holds the lines, the arc, the hatch strokes and the mask');

  A.ed.modelChange(DR.removeDrafting([hatch.guid]));
  ok(mine().length === 4, 'deleted');
  A.ed.modelChange(RS.removeSectionLines([sguid]));
  ok(!DR.readDrafting(A.w()).some((d) => d.view === key), 'the section line deleted takes its drafting with it');
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
