/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --addbuilding` (0.12 FX.573, lane wizard): a second building in the model that is open. building-add.js against a real model (cc-ifc):
 * the new IfcBuilding under the same site with its own levels, names made different, the placement, ONE undo step, redo, save and reopen, the first building
 * untouched; and the footprint check (convex outlines, "inside another building" only).
 */
import path from 'node:path';

export async function addBuildingMode({ APP, quiet, WebIFC, IfcModel }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const B = await import(path.join(APP, 'building-add.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const ML = await import(path.join(APP, 'model-levels.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  let bad = 0, good = 0;
  const ok = (c, label) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label); };
  const lv = (n, h) => N.stackLevels(n, h, (i) => 'Level ' + (i + 1));

  console.log('== Pure: outlines and the check');
  {
    const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    const H = B.hull([...sq(0, 0, 10000), [5000, 5000], [5000, 0]]);
    ok(H.length === 4 && B.inside([5000, 5000], H) && !B.inside([10000, 5000], H) && !B.inside([20000, 0], H), 'hull of a square with inner points is the square; a point on its edge is not inside');
    ok(B.hull([[0, 0], [1, 1]]).length === 2 && !B.inside([0, 0], B.hull([[0, 0], [1, 1]])), 'fewer than three points hold nothing');
    const A = B.hull(sq(0, 0, 10000)), C = B.hull(sq(5000, 5000, 10000)), D = B.hull(sq(10000, 0, 5000)), E = B.hull(sq(20000, 0, 5000));
    ok(B.overlaps(A, C) && !B.overlaps(A, D) && !B.overlaps(A, E), 'overlap: sharing ground counts, touching along an edge and standing apart do not');
    ok(B.overlaps(B.hull(sq(2000, 2000, 2000)), A) && B.overlaps(A, A), 'a small building wholly inside another, and the same outline twice, overlap');
    const cross = B.hull([[-5000, 4000], [15000, 4000], [15000, 6000], [-5000, 6000]]);
    ok(B.overlaps(A, cross) && B.overlaps(cross, A), 'two outlines whose edges cross with no corner inside the other overlap (a long bar through a square)');
    const fp = new Map([[1, { name: 'House', hull: A }]]);
    ok(B.refusal(fp, { points: [[5000, 5000]] })?.building === 'House', 'a point inside a building is refused, naming it');
    ok(B.refusal(fp, { points: [[15000, 5000]] }) === null && B.refusal(fp, { points: [[10000, 5000]] }) === null, 'a point beside it, or on its edge, is allowed');
    ok(B.refusal(fp, { circle: [12000, 5000, 4000] })?.id === 1 && B.refusal(fp, { circle: [20000, 5000, 4000] }) === null, 'a round footprint reaching into it is refused, one standing clear is not');
    ok(B.refusal(fp, { circle: [5000, 5000, 1000], skip: new Set([1]) }) === null, 'a building can be left out (the dome being moved is not "another building")');
    const o = B.suggestOffset(fp, { gap: 6000 });
    ok(o[0] === 16000 && o[1] === 5000 && B.refusal(fp, { points: [o] }) === null, 'the suggested start is east of the outline with the gap clear: ' + o.join(','));
    ok(B.suggestOffset(new Map(), { count: 2 })[0] === 60000 && B.suggestOffset(new Map(), { count: 0 })[0] === 0, 'with nothing drawn yet, each building already there moves the start 30 m');
    ok(B.uniqueBuildingName(['My building'], 'My building') === 'My building 2' && B.uniqueBuildingName(['A', 'a 2'], 'a') === 'a 3' && B.uniqueBuildingName(['x'], 'y') === 'y', 'a building name taken gets the next number (case ignored)');
    const nm = B.storeyNames(['Level 1', 'Level 2'], 'Barn', lv(3, 3000));
    ok(nm.join('|') === 'Level 1 (Barn)|Level 2 (Barn)|Level 3', 'a level name already used gets the building behind it: ' + nm.join('|'));
  }

  console.log('== Footprints from the triangles');
  {
    const batches = [{ storey: 10, positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 0, -10, 0, 0, -10]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }, { storey: 99, positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, -1]), indices: new Uint32Array([0, 1, 2]) }, { storey: 10, space: true, positions: new Float32Array([100, 0, 0, 200, 0, 0, 200, 0, -100]), indices: new Uint32Array([0, 1, 2]) }];
    // viewer: Y up, metres; model mm Z up: x -> x, viewer z -> -y. identity coordination matrix.
    const toPlan = (await import(path.join(APP, 'model-plan.js'))).viewerToPlan;
    const fp = B.footprintsFrom({ batches, coord: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], buildingOfStorey: new Map([[10, 1]]), names: new Map([[1, 'One']]), toPlan });
    const h = fp.get(1)?.hull || [];
    ok(fp.size === 1 && h.length === 4 && Math.max(...h.map((p) => p[0])) === 10000 && Math.max(...h.map((p) => p[1])) === 10000 && !fp.has(2), 'a 10 m square of triangles on a storey of building 1 gives its 10 m outline; a storey of no building and a space are left out');
  }

  console.log('== Add to the open model');
  const text = N.newBuilding({ name: 'First', levels: lv(2, 3000), fileName: 'f.ifc', now: new Date('2026-11-27T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const w0 = () => new ModelWriter(ed.W, ed.api, ed.mid);
  let list = B.buildingsOf(w0());
  ok(list.length === 1 && list[0].name === 'First' && list[0].storeys.length === 2, 'the model has one building with two levels');
  const before = ML.readLevels(w0()).map((l) => l.guid).join(',');
  const op1 = B.newBuildingOp({ name: 'First', levels: lv(3, 3200), at: [30000, 5000] });
  const r1 = ed.modelChange(op1, { label: 'Add building', verb: '' });
  const made = op1.result();
  list = B.buildingsOf(w0());
  ok(list.length === 2 && list[0].name === 'First' && list[0].storeys.length === 2, 'now two buildings; the first keeps its name and its two levels');
  ok(made.name === 'First 2' && list[1].name === 'First 2' && list[1].storeys.length === 3, 'the second is "First 2" (the name was taken) with three levels of its own');
  const lvls = ML.readLevels(w0());
  ok(lvls.length === 5 && new Set(lvls.map((l) => l.name)).size === 5 && lvls.filter((l) => /\(First 2\)|Level 3/.test(l.name)).length >= 3, 'five levels in the model, five different names: ' + lvls.map((l) => l.name).join(', '));
  { const mine = lvls.filter((l) => /\(First 2\)|^Level 3$/.test(l.name)).map((l) => l.elevation).sort((x, y) => x - y); ok(mine.length === 3 && mine.join(',') === '0,3200,6400', 'the new levels stand at 0, 3200 and 6400 mm: ' + mine.join(',')); }
  ok(lvls.slice(0, 5).map((l) => l.guid).join(',').includes(before.split(',')[0]), 'the first levels are still there');
  const w = w0(), nb = list[1], st = w.api.GetLine(w.mid, nb.storeys[0], false);
  const bw = w.api.GetWorldTransformMatrix(w.mid, w.api.GetLine(w.mid, nb.id, false).ObjectPlacement.value);
  ok(Math.abs(bw[12] * w.unitMm - 30000) < 0.01 && Math.abs(bw[13] * w.unitMm - 5000) < 0.01, 'a plain building\'s placement is the offset typed: 30000, 5000 mm');
  const sw = w.storeyWorld(nb.storeys[0]);
  ok(Math.abs(sw[12] - 30000) < 0.01 && Math.abs(sw[13] - 5000) < 0.01, 'its levels stand there');
  const site = w.api.GetLine(w.mid, B.buildingsOf(w).length ? w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCSITE')).get(0) : 0, false);
  let under = 0; for (const rid of (() => { const o = []; const s = w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCRELAGGREGATES')); for (let i = 0; i < s.size(); i++) o.push(s.get(i)); return o; })()) { const r = w.api.GetLine(w.mid, rid, false); if (r.RelatingObject?.value === w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCSITE')).get(0)) under += (r.RelatedObjects || []).length; }
  ok(under === 2, 'both buildings hang under the one site');

  console.log('== Content-made building (a method places its own parts)');
  const op2 = B.newBuildingOp({ name: 'Domed', levels: lv(1, 3000), at: [60000, 0], content: true });
  ed.modelChange(op2, { label: 'Add building', verb: '' });
  { const w2 = w0(), b3 = B.buildingsOf(w2)[2], M = w2.api.GetWorldTransformMatrix(w2.mid, w2.api.GetLine(w2.mid, b3.id, false).ObjectPlacement.value);
    ok(b3.name === 'Domed' && Math.abs(M[12]) < 1e-9 && Math.abs(M[13]) < 1e-9, 'a building a method fills keeps its placement at the site origin (the method puts its own position on its parts)'); }

  console.log('== Undo, redo, save');
  ed.undo();
  ok(B.buildingsOf(w0()).length === 2, 'undo takes the last added building away in one step');
  ed.undo();
  list = B.buildingsOf(w0());
  ok(list.length === 1 && list[0].name === 'First' && ML.readLevels(w0()).length === 2, 'one more undo: only the first building and its two levels');
  const rd = ed.redo();
  ok(B.buildingsOf(w0()).length === 2 && rd && [...rd.made.keys()].length === 4, 'redo brings back the same building with its levels (4 GlobalIds)');
  const bytes = ed.save();
  const again = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => again.load(b))(bytes);
  const w3 = new ModelWriter(WebIFC, again.api, again.modelID ?? again.mid), l3 = B.buildingsOf(w3);
  ok(l3.length === 2 && l3.map((b) => b.name).join('|') === 'First|First 2' && ML.readLevels(w3).length === 5, 'saved and opened again: two buildings, five levels');
  return bad ? 1 : (console.log('addbuilding: ' + good + ' passed'), 0);
}
