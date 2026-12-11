/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --planting` (0.14 MW.368): tree-mesh.js and planting.js (test-planting.mjs, run as a child) and the model side,
 * planting-model.js, on a real IFC: a tree on the terrain, a Planting over a building corner, the same seed, pinned trees kept, the plant list,
 * release, save and reopen.
 */
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export async function plantingMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  console.log('== MW.368 the numbers (test-planting.mjs)');
  try { const out = execFileSync('node', [path.join(ROOT, 'tools/bimcraft-test/test-planting.mjs')], { encoding: 'utf8' }); ok(/all ok/.test(out), 'tree mesh and placement tests: ' + out.trim().split('\n').pop()); } catch (e) { ok(false, 'tree mesh and placement tests', String(e.stdout || e.message)); }
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js');
  const TR = await imp('res-terrain.js'), PM = await imp('planting-model.js'), { ModelWriter } = await imp('model-write.js'), TM = await imp('tree-mesh.js');
  await TR.loadTin();
  const build = async (loops = []) => {
    const text = N.newBuilding({ name: 'Pl', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'pl.ifc', now: new Date('2026-12-10T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng), levels = OPS.snapshotModel(ed).levels;
    for (const P of loops) ed.modelChange(OPS.drawWalls({ storey: levels[0].guid, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % P.length] })), typeKey: 'ext-2x6', topLevel: levels[1].guid, height: 3000, extSide: 'right' }));
    return { ed, eng, levels };
  };
  const W = (ed) => new ModelWriter(ed.W, ed.api, ed.mid);
  const bld = [[20000, 10000], [40000, 10000], [40000, 30000], [20000, 30000]];
  const { ed } = await build([bld]);
  const sv = []; for (let x = -10000; x <= 60000; x += 2500) for (let y = -10000; y <= 40000; y += 2500) sv.push({ x, y, z: x / 20 });
  ed.modelChange(TR.placeTerrain({ points: sv, source: 'points', interval: 500 }));

  console.log('== MW.368 a tree');
  const r1 = ed.modelChange(PM.placeTree({ x: 5000, y: 5000, spec: { height: 8, crown: 5, shape: 'umbrella' }, name: 'Umbrella tree' }));
  let trees = PM.readTrees(W(ed));
  ok(trees.length === 1 && Math.abs(trees[0].spec.crown - 5) < 1e-9 && trees[0].spec.shape === 'umbrella' && Math.abs(trees[0].spec.height - 8) < 1e-9, 'one tree read back: 8 m, crown 5 m, umbrella', trees[0]?.spec);
  ok(Math.abs(trees[0].z - 250) < 5, 'it stands on the terrain (z ' + Math.round(trees[0].z) + ' mm, ground 250)');
  const txt = new TextDecoder().decode(ed.save());
  ok(/IFCGEOGRAPHICELEMENT\([^;]*'Tree'[^;]*\.USERDEFINED\.\)/.test(txt) && /IFCMAPPEDITEM/.test(txt) && /IFCGEOGRAPHICELEMENTTYPE/.test(txt), 'IfcGeographicElement "Tree", mapped item of a shared type');
  ed.modelChange(PM.placeTree({ x: 9000, y: 5000, spec: { height: 8, crown: 5, shape: 'umbrella' } }));
  ok((new TextDecoder().decode(ed.save()).match(/IFCGEOGRAPHICELEMENTTYPE\(/g) || []).length === 1, 'two trees with the same numbers share one type');
  ed.modelChange(PM.placeTree({ x: 9000, y: 9000, spec: { height: 6, crown: 3, shape: 'cone' }, species: 'pinus', speciesName: 'Pine' }));
  ok((new TextDecoder().decode(ed.save()).match(/IFCGEOGRAPHICELEMENTTYPE\(/g) || []).length === 2, 'another shape makes a second type');

  console.log('== MW.368 a Planting over a building corner');
  const area = [[10000, 0], [40000, 0], [40000, 20000], [10000, 20000]];
  const spec = { mode: 'area', points: area, spacing: 4000, regularity: 0.4, sizeVar: 0.3, seed: 7, margin: 500, mix: [{ key: 'tree', kind: 'tree', share: 70, minWidth: 3000, maxWidth: 4000, shape: 'oval' }, { key: 'shrub', kind: 'shrub', share: 30, minWidth: 1000, maxWidth: 1600 }] };
  const t0 = Date.now();
  ed.modelChange(PM.placePlanting(spec));
  const mine = () => PM.readTrees(W(ed)).filter((t) => t.planting);
  const A = mine();
  ok(A.length > 15, 'plants fill the area: ' + A.length + ' (' + (Date.now() - t0) + ' ms)');
  const inP = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  ok(A.every((t) => inP(t.x, t.y, area)) && A.every((t) => !inP(t.x, t.y, bld)), 'all inside the area, none inside the building');
  let over = 0; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (Math.hypot(A[i].x - A[j].x, A[i].y - A[j].y) < (A[i].spec.crown + A[j].spec.crown) * 500 - 1e-6) over++;
  ok(over === 0, 'no crowns overlap by mature width');
  const pl = PM.readPlantings(W(ed))[0];
  ok(pl && pl.count === A.length && pl.rec.seed === 7, 'the Planting owns them: count and numbers kept', pl?.count);
  const key = (L) => L.map((t) => Math.round(t.x) + ',' + Math.round(t.y) + ',' + t.species).sort().join(';');
  const first = key(A);
  ed.modelChange(PM.changePlanting(pl.guid, { seed: 8 }));
  const B = mine(); ok(key(B) !== first && B.length > 10, 'another seed: another layout (' + B.length + ')');
  ed.modelChange(PM.changePlanting(pl.guid, { seed: 7 }));
  ok(key(mine()) === first, 'seed back: the first layout again');

  console.log('== MW.368 a tree moved by hand is kept');
  const one = mine().find((t) => t.kind === 'tree');
  ed.modelChange(PM.changeTree(one.guid, { x: one.x + 1200, y: one.y + 700 }));
  const moved = PM.readTrees(W(ed)).find((t) => t.guid === one.guid);
  ok(moved.pinned && Math.abs(moved.x - one.x - 1200) < 1, 'moved: pinned, at the new place');
  ed.modelChange(PM.changePlanting(pl.guid, { spacing: 5000 }));
  const after = PM.readTrees(W(ed)).filter((t) => t.pinned && t.planting === pl.guid);
  ok(after.length === 1 && Math.abs(after[0].x - moved.x) < 1 && Math.abs(after[0].y - moved.y) < 1, 'spacing 5 m: the moved tree stays where it was put');
  const C = mine(); ok(C.every((t) => !inP(t.x, t.y, bld)) && C.length > 8, 'after regeneration still none in the building (' + C.length + ')');

  {
    const MM = await imp('model-modify.js'), tr0 = PM.readTrees(W(ed)).find((x) => x.planting === pl.guid && !x.pinned);
    ed.modelChange(MM.moveElements([{ guid: tr0.guid, dx: 800, dy: -600 }]));
    const m2 = PM.readTrees(W(ed)).find((x) => x.guid === tr0.guid);
    ok(m2 && Math.abs(m2.x - tr0.x - 800) < 1 && Math.abs(m2.y - tr0.y + 600) < 1 && m2.pinned, 'the Move tool moves a tree (model-modify.js) and pins it');
  }
  console.log('== MW.368 the plant list');
  const list = PM.plantList(W(ed));
  const tot = list.rows.reduce((s, r) => s + r.count, 0);
  ok(tot === list.total && list.total === PM.readTrees(W(ed)).length, 'counts add up: ' + list.total);
  ok(list.rows.find((r) => r.key === 'pinus')?.count === 1 && list.rows.find((r) => r.key === 'tree') && list.rows.find((r) => r.key === 'shrub'), 'by species: Pine 1, plain Tree and Shrub rows', list.rows.map((r) => r.key + ':' + r.count));

  console.log('== MW.368 save and reopen');
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  const pl2 = PM.readPlantings(W(ed2))[0], T2 = PM.readTrees(W(ed2));
  ok(pl2 && T2.length === PM.readTrees(W(ed)).length && key(T2.filter((t) => t.planting)) === key(mine()), 'reopened: same trees, same layout (' + T2.length + ')');
  ed2.modelChange(PM.changePlanting(pl2.guid, { seed: 7 }));
  ok(PM.readTrees(W(ed2)).filter((t) => t.planting).length > 8, 'and it can be changed again');

  console.log('== MW.368 release and remove');
  ed.modelChange(PM.releasePlanting(pl.guid));
  ok(PM.readPlantings(W(ed)).length === 0 && PM.readTrees(W(ed)).every((t) => !t.planting) && PM.readTrees(W(ed)).length === T2.length, 'released: single trees stay, the Planting goes');
  const dk = PM.readTrees(W(ed))[0].guid; ed.modelChange(PM.removeTrees([dk]));
  ok(PM.readTrees(W(ed)).length === T2.length - 1, 'a tree removed');
  ed.undo?.();

  console.log('== MW.368 line mode and a lot of trees');
  const { ed: e3 } = await build([]);
  e3.modelChange(PM.placePlanting({ mode: 'line', points: [[0, 0], [40000, 0]], spacing: 5000, regularity: 0.8, seed: 2, offset: 1000, mix: [{ key: 'tree', kind: 'tree', share: 1, minWidth: 3000, maxWidth: 4000 }] }));
  ok(PM.readTrees(W(e3)).length >= 5, 'line: ' + PM.readTrees(W(e3)).length + ' trees along it');
  const t1 = Date.now();
  e3.modelChange(PM.placePlanting({ mode: 'area', points: [[0, 5000], [220000, 5000], [220000, 145000], [0, 145000]], spacing: 3000, regularity: 0.5, seed: 3, mix: [{ key: 'tree', kind: 'tree', share: 1, minWidth: 2500, maxWidth: 3000 }] }));
  const big = PM.readTrees(W(e3)).length;
  ok(big >= 2000, 'a large planting: ' + big + ' trees written in ' + (Date.now() - t1) + ' ms');
  const types = (new TextDecoder().decode(e3.save()).match(/IFCGEOGRAPHICELEMENTTYPE\(/g) || []).length;
  ok(types < 40, 'instancing: ' + big + ' trees share ' + types + ' meshes');
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
