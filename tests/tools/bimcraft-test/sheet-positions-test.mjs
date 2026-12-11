/* SPDX-License-Identifier: Apache-2.0 */
/** MW.298: saved view positions on sheets.  node bin/test-bimcraft.mjs --sheetpos */
import path from 'node:path';

export async function sheetPositionsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d ? ' (' + d + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const SP = await import(path.join(APP, 'sheet-positions.js'));
  const a3 = SP.areaOf([420, 297], 10), a1 = SP.areaOf([841, 594], 10), a4 = SP.areaOf([297, 210], 10);
  ok(a3.join() === '10,10,410,287', 'drawing area is inside the border');
  const box = (cx, cy, w, h) => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  const sheetA = [{ i: 0, box: box(150, 120, 100, 60) }, { i: 1, box: box(300, 200, 60, 40) }];
  for (const anchor of SP.ANCHORS) {
    const p = SP.makePosition({ name: 'Plans', anchor, views: sheetA, area: a3 });
    ok(p.slots.length === 2 && p.anchor === anchor, 'save ' + anchor + ': one slot per view');
    const [ax, ay] = SP.anchorPoint(sheetA[0].box, anchor);
    ok(near(p.slots[0].x, ax - 10) && near(p.slots[0].y, ay - 10), 'slot is from the drawing area corner: ' + anchor);
    // another sheet with differently sized views at other spots
    const other = [{ i: 0, box: box(80, 90, 40, 30) }, { i: 1, box: box(200, 60, 30, 30) }];
    const r = SP.applyPosition(p, other, a3);
    ok(r.moves.length === 2 && r.skipped === 0 && r.kept === 0, 'apply ' + anchor + ': both views move');
    for (const m of r.moves) {
      const b = other[m.i].box, [nx, ny] = SP.anchorPoint([b[0] + m.dx, b[1] + m.dy, b[2] + m.dx, b[3] + m.dy], anchor);
      ok(near(nx - 10, p.slots[m.i].x) && near(ny - 10, p.slots[m.i].y), 'anchor sits on slot ' + m.i + ' (' + anchor + ')');
    }
  }
  // same plan, same spot: two sheets with the same view size end up in the same place
  const p = SP.makePosition({ name: 'P', anchor: 'center', views: sheetA, area: a3 });
  const s2 = [{ i: 0, box: box(50, 50, 100, 60) }], s3 = [{ i: 0, box: box(310, 210, 100, 60) }];
  const r2 = SP.applyPosition(p, s2, a3), r3 = SP.applyPosition(p, s3, a3);
  ok(near(50 + r2.moves[0].dx, 310 + r3.moves[0].dx) && near(50 + r2.moves[0].dy, 210 + r3.moves[0].dy), 'two sheets: the view ends at the same spot');
  // more views than slots: extras stay; fewer: fine
  const three = [...sheetA, { i: 2, box: box(100, 100, 20, 20) }];
  const rm = SP.applyPosition(p, three, a3);
  ok(rm.moves.length === 2 && rm.kept === 1, 'views beyond the slots stay', JSON.stringify(rm));
  const rf = SP.applyPosition(p, [sheetA[0]], a3);
  ok(rf.moves.length === 1 && rf.kept === 0, 'fewer views than slots is fine');
  // locked views skipped but keep their slot
  const lk = [{ ...sheetA[0], locked: true }, sheetA[1]];
  const rl = SP.applyPosition(p, lk, a3);
  ok(rl.skipped === 1 && rl.moves.length === 1 && rl.moves[0].i === 1, 'locked view skipped and counted');
  // sizes: A1 position on A3 reports off-sheet
  const big = SP.makePosition({ name: 'Big', anchor: 'center', views: [{ i: 0, box: box(700, 500, 100, 60) }], area: a1 });
  const ro = SP.applyPosition(big, [{ i: 0, box: box(100, 100, 100, 60) }], a3);
  ok(ro.off.length === 1 && ro.moves.length === 1, 'A1 position on A3: the view is moved and reported off the sheet');
  ok(SP.applyPosition(p, [{ i: 0, box: box(100, 100, 100, 60) }], a4).off.length === 0, 'a view that fits is not reported');
  ok(SP.applyPosition({ anchor: 'center', slots: [] }, [{ i: 0, box: box(1, 1, 1, 1) }], a3).kept === 1, 'no slots: nothing moves');
  ok(SP.cleanPositions([{ id: 'pos-1', name: ' A ', anchor: 'zz', slots: [{ x: 'q', y: 2.456 }] }, { id: 'bad', name: 'x' }, { id: 'pos-1', name: 'dup' }]).length === 1, 'clean: bad and duplicate rows dropped');

  // the model: round trip, one undo, older projects open
  const N = await import(path.join(APP, 'new-model.js')), OPS = await import(path.join(APP, 'model-ops.js')), V = await import(path.join(APP, 'views-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js')), { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const text = N.newBuilding({ name: 'SP', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'v.ifc', now: new Date('2026-12-09T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  ok(V.readSheetPositions(W()).length === 0 && V.readSheets(W()).length === 0, 'older project: no positions, opens as before');
  ed.modelChange(V.saveSheet({ number: 'A-1', title: 'One', paper: 'a3', views: [{ kind: 'plan', ref: 'g1', x: 100, y: 100, ratio: 100 }, { kind: 'plan', ref: 'g2', x: 200, y: 150, ratio: 100, locked: true }] }));
  ed.modelChange(V.saveSheet({ number: 'A-2', title: 'Two', paper: 'a3', views: [{ kind: 'plan', ref: 'g3', x: 50, y: 60, ratio: 100 }] }));
  ed.modelChange(V.saveSheetPositions([{ name: 'Plans', anchor: 'top-left', slots: [{ x: 5, y: 6 }, { x: 70, y: 80 }] }]));
  let pos = V.readSheetPositions(W());
  ok(pos.length === 1 && pos[0].id === 'pos-1' && pos[0].anchor === 'top-left' && pos[0].slots.length === 2, 'positions saved and read back', JSON.stringify(pos));
  const sh = V.readSheets(W());
  ok(sh.length === 2 && sh[0].views[1].locked === true && !sh[0].views[0].locked && !sh[1].views[0].locked, 'lock round trip; unlocked views carry no key');
  ed.modelChange(V.moveSheetViews([{ sheet: sh[0].id, i: 0, dx: 5, dy: -5 }, { sheet: sh[1].id, i: 0, dx: 10, dy: 10 }], [{ sheet: sh[1].id, i: 0, locked: true }]));
  const after = V.readSheets(W());
  ok(near(after[0].views[0].x, 105) && near(after[0].views[0].y, 95) && near(after[1].views[0].x, 60) && after[1].views[0].locked === true && after[0].views[1].locked === true, 'moves on two sheets together; locks kept');
  ed.undo?.();
  const back = V.readSheets(W());
  ok(near(back[0].views[0].x, 100) && near(back[1].views[0].x, 50) && !back[1].views[0].locked, 'one undo puts both sheets back', JSON.stringify(back.map((s) => s.views)));
  ed.modelChange(V.saveSheetPositions([...pos, { name: 'Second', anchor: 'center', slots: [] }]));
  ed.modelChange(V.saveSheetPositions(V.readSheetPositions(W()).filter((x) => x.name !== 'Plans').map((x) => ({ ...x, name: 'Renamed' }))));
  pos = V.readSheetPositions(W());
  ok(pos.length === 1 && pos[0].name === 'Renamed' && pos[0].id === 'pos-2', 'rename and delete', JSON.stringify(pos));
  const bytes = ed.save ? ed.save() : null;
  if (bytes) {
    const e2 = await quiet(IfcModel.create)(WebIFC, null), m2 = await quiet((b) => e2.load(b))(bytes), w2 = new ModelWriter(WebIFC, e2.api, m2.modelID);
    ok(V.readSheetPositions(w2).length === 1 && V.readSheets(w2)[0].views[1].locked === true, 'saved file reopened: positions and lock are kept');
  } else ok(true, '(file round trip is in the browser run)');
  console.log(`sheet positions: ${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
