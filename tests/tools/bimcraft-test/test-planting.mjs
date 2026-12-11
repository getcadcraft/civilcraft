/* SPDX-License-Identifier: Apache-2.0 */
// MW.368: tree mesh limits and planting placement. node tools/bimcraft-test/test-planting.mjs
import * as T from '../../public_html/assets/apps/bimcraft/dev/tree-mesh.js';
import * as P from '../../public_html/assets/apps/bimcraft/dev/planting.js';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
for (const shape of T.SHAPES) for (const leaf of [true, false]) {
  const m = T.treeMesh({ height: 8, crown: 5, shape, leaf }, 3);
  ok(m.crownTris <= T.CROWN_MAX && m.crownTris > 0, `${shape} leaf=${leaf} crown tris ${m.crownTris}`);
  ok(m.idx.length / 3 <= T.TREE_MAX, `${shape} total`);
  let max = 0, zmax = 0; for (let i = 0; i < m.pos.length; i += 3) { max = Math.max(max, Math.hypot(m.pos[i], m.pos[i + 1])); zmax = Math.max(zmax, m.pos[i + 2]); }
  ok(max <= 2.5 + 1e-4, `${shape} width within crown ${max}`); ok(Math.abs(zmax - 8) < 0.9 || !leaf, `${shape} height ${zmax}`);
  ok([...m.idx].every((v) => v < m.pos.length / 3), `${shape} index range`);
}
ok(JSON.stringify([...T.treeMesh({ shape: 'oval', leaf: false }, 5).pos]) === JSON.stringify([...T.treeMesh({ shape: 'oval', leaf: false }, 5).pos]), 'bare mesh same seed');
ok(T.treeKey({ height: 8, crown: 5, shape: 'round' }, 1) === T.treeKey({ height: 8, crown: 5, shape: 'round' }, 9), 'leaf trees share a key regardless of seed');
ok(Math.abs(T.treePlan({ crown: 5 }).r - 2.5) < 1e-9, 'plan symbol is the crown width');
ok(T.treeOutline({ shape: 'umbrella' }).crown.length > 4, 'outline');
const area = [[0, 0], [30, 0], [30, 20], [0, 20]], bldg = [[20, 10], [40, 10], [40, 30], [20, 30]];
const mix = [{ key: 'tree', kind: 'tree', share: 70, minWidth: 3, maxWidth: 4 }, { key: 'shrub', kind: 'shrub', share: 30, minWidth: 1, maxWidth: 1.6 }];
const base = { area, mix, spacing: 4, regularity: 0.4, sizeVar: 0.3, seed: 7, keepOut: [bldg], margin: 0.5 };
const a = P.plantArea(base), b = P.plantArea(base), c = P.plantArea({ ...base, seed: 8 });
ok(a.plants.length > 15, `fills the area: ${a.plants.length}`);
ok(JSON.stringify(a) === JSON.stringify(b), 'same seed same layout'); ok(JSON.stringify(a) !== JSON.stringify(c), 'other seed other layout');
ok(a.plants.every((p) => P.inPoly(p.x, p.y, area) && !P.inPoly(p.x, p.y, bldg)), 'inside area, outside building');
ok(a.plants.every((p) => P.distPoly(p.x, p.y, bldg) >= 0.5 - 1e-9), 'margin from building');
let min = Infinity, over = 0; for (let i = 0; i < a.plants.length; i++) for (let j = i + 1; j < a.plants.length; j++) { const p = a.plants[i], q = a.plants[j], d = Math.hypot(p.x - q.x, p.y - q.y); min = Math.min(min, d - (p.width + q.width) / 2); if (d < (p.width + q.width) / 2 - 1e-9) over++; }
ok(over === 0, `no crowns overlap (${min})`);
const cnt = P.countBy(a.plants); ok(cnt.tree > cnt.shrub, `counts by species ${JSON.stringify(cnt)}`);
const k = P.plantArea({ ...base, spacing: undefined, count: 12, keepOut: [] }); ok(k.plants.length <= 12 && k.plants.length >= 8, `count mode ${k.plants.length}`);
const pin = { x: 5, y: 5, key: 'tree', width: 3, height: 6 };
const d1 = P.plantArea({ ...base, pinned: [pin] }), d2 = P.plantArea({ ...base, spacing: 5, pinned: [pin] });
ok([d1, d2].every((r) => r.plants.filter((p) => p.pinned).length === 1 && r.plants.find((p) => p.pinned).x === 5), 'pinned kept through regeneration');
ok(d2.plants.filter((p) => !p.pinned).every((p) => Math.hypot(p.x - 5, p.y - 5) >= (p.width + 3) / 2 - 1e-9), 'others clear the pinned one');
const g = P.plantArea({ ...base, ground: (x, y) => x * 0.1 }); ok(g.plants.every((p) => Math.abs(p.z - p.x * 0.1) < 1e-9), 'stands on the ground');
const l = P.plantLine({ line: [[0, 0], [40, 0]], mix, spacing: 5, regularity: 0.8, seed: 2, offset: 1 });
ok(l.plants.length >= 5 && l.plants.length <= 9, `line mode ${l.plants.length}`); ok(JSON.stringify(l) === JSON.stringify(P.plantLine({ line: [[0, 0], [40, 0]], mix, spacing: 5, regularity: 0.8, seed: 2, offset: 1 })), 'line same seed');
console.log(fails ? `${fails} FAILED` : 'planting: all ok');
process.exit(fails ? 1 : 0);
