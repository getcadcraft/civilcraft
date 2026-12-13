/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --scale` (MW.612): Scale about a base point (scaling() in xform.js, xformElements in model-xform.js), DOM-free.
 * Known answers: a 6000 x 4000 room of four walls with a door and a window, a column, a placed item, a drawn floor.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function scaleMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const nearP = (p, q, e = 0.5) => near(p[0], q[0], e) && near(p[1], q[1], e);
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const MC = await import(path.join(APP, 'model-columns.js'));
  const MM = await import(path.join(APP, 'model-modify.js'));
  const MV = await import(path.join(APP, 'model-move.js'));
  const MF = await import(path.join(APP, 'model-floors.js'));
  const X = await import(path.join(APP, 'model-xform.js'));
  const XF = await import(path.join(APP, 'xform.js'));
  const PIN = await import(path.join(APP, 'pin.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const text = N.newBuilding({ name: 'Scale', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 's.ifc', now: new Date('2026-12-12T12:00:00Z') });
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];

  console.log('== The transform');
  const f = XF.scaling([1000, 1000], 2);
  ok(nearP(f.pt([2000, 1000]), [3000, 1000]) && nearP(f.pt([1000, 1000]), [1000, 1000]) && f.ang(30) === 30 && !f.flip && f.kind === 'scale', 'a point goes to base + k (p - base); an angle stays');
  const bad1 = [0, -1, NaN, Infinity, 1].map((k) => { try { XF.scaling([0, 0], k); return null; } catch (e) { return e.key; } });
  ok(bad1.slice(0, 4).every((k) => k === 'model.scale.err.factor') && bad1[4] === 'model.scale.err.same', 'zero, negative, not-a-number, infinite and 1 are refused with their reasons', bad1);

  console.log('== Walls, openings, column, floor, item');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }));
  const walls = () => MW.readWalls(W());
  const [e0, e1] = walls();
  ed.modelChange(OPS.placeOpening({ wall: e0.guid, typeKey: 'door-single', offset: 1000, width: 900 }));
  ed.modelChange(OPS.placeOpening({ wall: e1.guid, typeKey: 'win-casement', offset: 1000, width: 1200 }));
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[1500, 2000]], width: 300, depth: 300 }));
  ed.modelChange(MF.drawFloor ? MF.drawFloor({ storey: L1.guid, points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], kind: 'floor', thickness: 200 }) : OPS.drawWalls({ storey: L1.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }));
  const item = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/library/seed/range.item.json'), 'utf8'));
  ed.placeItem(item, { storey: L1.id, x: 4500, y: 2000, rot: 0, itemNumber: '1', quantity: 1 });
  const all = () => MM.movables(W()).map((e) => e.guid);
  const before = { walls: walls().map((x) => ({ g: x.guid, a: x.a, b: x.b, t: x.t })), ops: MO.readOpenings(W()).map((o) => ({ g: o.guid, off: o.offset, w: o.width })), col: MC.readColumns(W())[0], it: MV.placedItems(W())[0] };
  const n0 = ed.changes.length, base = [0, 0];
  ed.modelChange(X.xformElements(all(), XF.scaling(base, 2)), { label: 'Scale' });
  ok(ed.changes.length === n0 + 1, 'Scale: ONE undo step');
  const w2 = walls();
  const wa = w2.find((x) => x.guid === before.walls[0].g);
  ok(nearP(wa.b, [12000, 0]) && nearP(wa.a, [0, 0]) && near(wa.t, before.walls[0].t, 0.01), 'a wall is twice as long, its thickness stays', { b: wa.b, t: wa.t });
  const wb = w2.find((x) => x.guid === before.walls[1].g);
  ok(nearP(wb.a, [12000, 0]) && nearP(wb.b, [12000, 8000]), 'the joined wall follows: the room stays closed', [wb.a, wb.b]);
  const o2 = MO.readOpenings(W());
  const d0 = o2.find((o) => o.guid === before.ops[0].g);
  ok(d0 && near(d0.width, before.ops[0].w, 0.5) && near(d0.offset + d0.width / 2, (before.ops[0].off + before.ops[0].w / 2) * 2, 2), 'a door keeps its size and sits at the same share of the longer wall', { off: d0?.offset, w: d0?.width });
  const c2 = MC.readColumns(W())[0];
  ok(nearP(c2.at, [3000, 4000]) && near(c2.width, 300, 0.01), 'a column moves to its scaled place and keeps its size', c2.at);
  const i2 = MV.placedItems(W())[0];
  ok(i2 && nearP([i2.x, i2.y], [9000, 4000]) && near(i2.rot, before.it.rot, 0.01), 'a placed item moves to its scaled place, size and turn kept', i2 && [i2.x, i2.y, i2.rot]);
  ed.undo();
  const w3 = walls().find((x) => x.guid === before.walls[0].g);
  ok(nearP(w3.b, [6000, 0]) && near(MO.readOpenings(W()).find((o) => o.guid === before.ops[0].g).offset, before.ops[0].off, 0.5), 'one Undo puts everything back (walls and the door)');
  ed.redo(); ed.undo();

  console.log('== About another point, smaller, Copy');
  ed.modelChange(X.xformElements(all(), XF.scaling([3000, 2000], 0.5)), { label: 'Scale' });
  const wc = walls().find((x) => x.guid === before.walls[0].g);
  ok(nearP(wc.a, [1500, 1000]) && nearP(wc.b, [4500, 1000]), 'about the middle, half size: the wall shrinks toward the base point', [wc.a, wc.b]);
  ed.undo();
  const nw = walls().length;
  ed.modelChange(X.xformElements([e0.guid], XF.scaling([0, 0], 3), { copy: true }), { label: 'Scale copy' });
  const wl = walls();
  ok(wl.length === nw + 1 && wl.find((x) => x.guid === e0.guid).b[0] === 6000 && wl.some((x) => nearP(x.b, [18000, 0])), 'Copy: the original stays, a wall three times as long is made', wl.map((x) => x.b));
  ok(MO.readOpenings(W()).filter((o) => o.kind === 'door').length === 2, 'its door comes with the copy');
  ed.undo();

  console.log('== Refusals');
  ed.modelChange(PIN.setPinned([e0.guid], true));
  let key = null;
  try { X.xformElements([e0.guid], XF.scaling([0, 0], 2)).run ? null : ed.modelChange(X.xformElements([e0.guid], XF.scaling([0, 0], 2)), { label: 'Scale' }); } catch (e) { key = e.key || e.message; }
  ok(key && /pin/.test(String(key)), 'a pinned wall is not scaled', key);
  ed.modelChange(PIN.setPinned([e0.guid], false));

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
