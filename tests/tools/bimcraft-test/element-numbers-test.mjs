/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --elemnum` (MW.492 lane 1): element-numbers.js against a real model: numbers 100001 up in file order, never reused after a delete,
 * Undo of a delete brings the number back, a copy gets its own, save and reopen keep them, a file with none (another program) is numbered,
 * the numbers sit in their own property set, one set per element.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function elemNumMode({ APP, WebIFC, IfcModel, quiet }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js');
  const E = await imp('element-numbers.js'), { ModelWriter } = await imp('model-write.js'), C = await imp('copy-to-levels.js');
  let bad = 0, good = 0;
  const fi = process.argv.indexOf('--file');
  if (fi > 0) {   // timing on a large file: node bin/test-bimcraft.mjs --elemnum --file <ifc>  (ws11a for the big ones; the VPS only for a few MB)
    const fs = await import('node:fs');
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    let t0 = Date.now(); await quiet((b) => eng.load(b))(new Uint8Array(fs.readFileSync(process.argv[fi + 1]))); const tLoad = Date.now() - t0;
    const e = new IfcEditor(WebIFC, eng), w = new ModelWriter(e.W, e.api, e.mid);
    t0 = Date.now(); const list = E.numberable(w).length, need = E.needsNumbers(w); const tCheck = Date.now() - t0;
    t0 = Date.now(); const n = E.numberOnOpen(e); const tNum = Date.now() - t0;
    console.log(`elements ${list}; needed numbers ${need}; numbered ${n}; load ${tLoad} ms, check ${tCheck} ms, numbering ${tNum} ms; dirty ${e.dirty}`);
    t0 = Date.now(); const again = E.numberOnOpen(e); console.log(`second call: ${again} numbered, ${Date.now() - t0} ms`);
    return 0;
  }
  const ok = (c, label, d) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== undefined ? ' ' + JSON.stringify(d) : '')); };
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const text = N.newBuilding({ name: 'Num', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'n.ifc', now: new Date('2026-12-09T12:00:00Z') });
  let ed = await open(new TextEncoder().encode(text));
  const wr = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const snap = () => OPS.snapshotModel(ed);
  const nums = () => { const w = wr(); return E.numberable(w).map((id) => [id, E.numberOf(w, id)]); };
  const [L1, L2] = snap().levels.map((l) => l.guid);
  const wall = (y) => ({ storey: L1, segs: [{ a: [0, y], b: [6000, y] }], typeKey: 'int-2x4', height: 2700 });

  console.log('== Numbers in order');
  for (const y of [0, 4000, 8000]) ed.modelChange(OPS.drawWalls(wall(y)));
  let n = nums();
  ok(n.length === 3 && n.map((x) => x[1]).join() === '100001,100002,100003', 'three walls: 100001, 100002, 100003', n);
  ok(wr().readPset(E.numberable(wr())[0], 'CadCraft_ElementNumber')?.Number === '100001', 'the number is in the set CadCraft_ElementNumber');
  const proj = wr().readPset(quietIds(ed, 'IFCPROJECT')[0], 'CadCraft_ElementNumbers');
  ok(Number(proj?.Next) === 100004, 'the project counter is 100004', proj);

  console.log('== Never reused; undo brings it back');
  const second = snap().walls.find((w) => Math.abs(w.a[1] - 4000) < 1);
  ed.modelChange(OPS.removeElements({ walls: [second.guid], openings: [], derived: [] }));
  ok(nums().map((x) => x[1]).join() === '100001,100003', 'second deleted: 100001, 100003 remain', nums());
  ed.modelChange(OPS.drawWalls(wall(12000)));
  ok(nums().map((x) => x[1]).join() === '100001,100003,100004', 'a new wall is 100004, not 100002', nums());
  ed.undo(); ed.undo();
  ok(nums().map((x) => x[1]).join() === '100001,100002,100003', 'undo the new wall and the delete: the second is back with 100002', nums());
  ed.redo(); ed.redo();
  ok(nums().map((x) => x[1]).join() === '100001,100003,100004', 'redo both: same numbers again', nums());

  console.log('== A copy has its own number');
  const first = snap().walls.find((w) => Math.abs(w.a[1]) < 1);
  ed.modelChange(C.copyToLevels({ walls: [first.guid], openings: [], columns: [], beams: [], floors: [], ceilings: [], levels: [L2] }));
  n = nums();
  ok(n.length === 4 && new Set(n.map((x) => x[1])).size === 4 && n.map((x) => x[1]).includes('100005'), 'copy to Level 2: four distinct numbers, the copy 100005', n);
  // a duplicate (as a copy made by pasting a set) is renumbered, the earlier element keeps its own
  const w0 = wr(), ids0 = E.numberable(w0);
  w0.run((w) => { w.upsertPset(ids0[1], 'CadCraft_ElementNumber', [['Number', 'IFCIDENTIFIER', E.numberOf(w, ids0[0])]]); return {}; });
  const r = wr().run((w) => E.ensureNumbers(w));
  ok(r.assigned.length === 1 && r.assigned[0][0] === ids0[1] && E.numberOf(wr(), ids0[0]) === '100001', 'a repeated number: the later element gets a new one, the first keeps it', r.assigned);
  let sets = 0; { const w = wr(); for (const id of E.numberable(w)) sets += w.defs(id).filter((d) => w.api.GetLine(w.mid, d.def, false)?.Name?.value === 'CadCraft_ElementNumber').length; }
  ok(sets === 4, 'one set per element, never shared', sets);
  const find = E.findByNumber(wr(), '#100001');
  ok(find === ids0[0] && E.findByNumber(wr(), '100001') === ids0[0] && E.findByNumber(wr(), '999999') === null && E.findByNumber(wr(), 'abc') === null, 'find by number, with or without #');

  console.log('== Save and reopen');
  const before = nums().map((x) => x[1]).join();
  const bytes = ed.save();
  ok(new TextDecoder().decode(bytes).includes('CadCraft_ElementNumber'), 'the saved text has the property set');
  const ed2 = await open(bytes);
  ed = ed2;
  ok(nums().map((x) => x[1]).join() === before, 'reopened: the same numbers', nums());
  ok(!E.needsNumbers(wr()), 'nothing left to number (opening alone changes nothing)');

  console.log('== A file from another program');
  const plain = text.replace(/CadCraft_ElementNumbers?/g, 'Foreign');
  const ed3 = await open(new TextEncoder().encode(N.newBuilding({ name: 'Plain', levels: N.stackLevels(1, 3000, (i) => 'L' + (i + 1)), fileName: 'p.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  ed = ed3;
  const L = snap().levels[0].guid;
  // strip: build walls, then write a copy without numbers by opening a fresh editor on bytes saved before ensure ran is not possible, so remove the sets
  ed.modelChange(OPS.drawWalls({ storey: L, segs: [{ a: [0, 0], b: [3000, 0] }, { a: [0, 3000], b: [3000, 3000] }], typeKey: 'int-2x4', height: 2700 }));
  const wx = wr();
  wx.run((w) => { for (const id of E.numberable(w)) { const d = w.defNamed(id, 'CadCraft_ElementNumber'); if (d) { const rel = w.touch(d.rel); rel.RelatedObjects = []; w.write(rel); } } return {}; });
  ed = await open(ed.save());
  ok(E.numberable(wr()).every((id) => E.numberOf(wr(), id) === ''), 'no element carries a number now');
  ok(E.needsNumbers(wr()), 'it needs numbers');
  const wasDirty = ed.dirty, nChanges = ed.changes.length;
  const ra = { assigned: new Array(E.numberOnOpen(ed)) };   // the on-open call: no recorded change
  ok(ra.assigned.length >= 2 && !wasDirty && !ed.dirty && ed.changes.length === nChanges, 'numbered on open: the file is not marked changed, nothing to undo', { n: ra.assigned.length, dirty: ed.dirty });
  ok(!E.needsNumbers(wr()) && E.numberOnOpen(ed) === 0, 'a second open-call does nothing');
  const got = nums().map((x) => x[1]);
  ok(got.length >= 2 && got.every((v) => /^\d{6}$/.test(v)) && new Set(got).size === got.length, 'every element is numbered, all different', got);
  ed = await open(ed.save());
  ok(nums().map((x) => x[1]).join() === got.join(), 'saved and reopened: unchanged');
  console.log('== Where it shows');
  {
    const S = await imp('model-schedule.js'), PS = await imp('props-sheet.js');
    const sn = snap(), numMap = E.numbersOf(wr(), sn.walls.map((x) => x.id));
    const sc = S.schedules(sn, new Map(), { fmtLen: String, fmtArea: String, t: (k) => k, numbers: numMap }).walls;
    ok(sc.head[sc.head.length - 1] === 'schedule.col.elnum' && sc.rows.every((r) => r.length === sc.head.length) && sc.total.length === sc.head.length, 'the wall schedule has the Element number column');
    ok(sc.rows.map((r) => r[r.length - 1]).join(', ').split(', ').sort().join() === got.slice().sort().join(), 'its cells hold the numbers of the walls of each row', sc.rows);
    const none = S.schedules(sn, new Map(), { fmtLen: String, fmtArea: String, t: (k) => k }).walls;
    ok(none.head.length === sc.head.length - 1, 'with no numbers given the schedule is as before');
    const tb = PS.propsTable(ed, sn.walls.map((x) => x.guid));
    const ci = tb.head.indexOf('CadCraft_ElementNumber.Number');
    ok(ci > 0 && tb.kinds[ci] === 'read only' && tb.rows.every((r) => /^\d{6}$/.test(r[ci])), 'the spreadsheet export has the number, read only', tb.head);
  }
  void plain; void ra;
  return bad ? 1 : (console.log('elemnum: ' + good + ' passed'), 0);

  function quietIds(e, cls) { const w = new ModelWriter(e.W, e.api, e.mid); const v = e.api.GetLineIDsWithType(e.mid, e.api.GetTypeCodeFromName(cls)); const o = []; for (let i = 0; i < v.size(); i++) o.push(v.get(i)); void w; return o; }
}
