// SPDX-License-Identifier: Apache-2.0
/** MW.495 lane 1: node tools/bimcraft-test/section-cut-priority-test.mjs — the order, subtraction, equal priority, a weaker face split in two. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const { cutPriority, resolveCuts, resolveViewCuts, CATEGORY_PRIORITY } = await import(path.join(APP, 'section-cut-priority.js'));
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const area = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
const sum = (f) => f.loops.reduce((s, l) => s + area(l), 0);

ok(cutPriority({ category: 'column' }) > cutPriority({ category: 'beam' }) && cutPriority({ category: 'beam' }) > cutPriority({ category: 'structuralFloor' })
  && cutPriority({ category: 'structuralFloor' }) > cutPriority({ category: 'wall' }) && cutPriority({ category: 'wall' }) > cutPriority({ category: 'floor' })
  && cutPriority({ category: 'floor' }) > cutPriority({ category: 'finish' }), 'start order: columns, beams, structural floors, walls, floors, finishes');
ok(cutPriority({ category: 'wall', typeKey: 't1', priority: 5 }, { t1: 900 }) === 5, 'own value first');
ok(cutPriority({ category: 'wall', typeKey: 't1' }, { t1: 900 }) === 900, 'then the type');
ok(cutPriority({ category: 'wall', typeKey: 't2' }, { t1: 900 }, { wall: 123 }) === 123, 'then the project category table');
ok(cutPriority({ category: 'wall' }) === CATEGORY_PRIORITY.wall && cutPriority({ category: 'zzz' }) === CATEGORY_PRIORITY.other, 'start values; unknown category');
ok(cutPriority({ priority: 5000 }) === 999 && cutPriority({ priority: -4 }) === 0, 'clamped 0..999');

// a wall (300 wide) through a floor (full width, 200 thick): floor whole, wall above and below
const wall = { element: 'w', category: 'wall', loops: [rect(0, 0, 300, 3000)] };
const floor = { element: 'f', category: 'structuralFloor', loops: [rect(-1000, 1000, 1000, 1200)] };
let r = resolveCuts([wall, floor]);
ok(Math.abs(sum(r[1]) - 2000 * 200) < 1e-3, 'floor whole');
ok(r[0].loops.length === 2 && Math.abs(sum(r[0]) - 300 * 2800) < 1e-3, 'wall split in two, 300 × 2800 left');
ok(r[0].element === 'w', 'both pieces keep the element');
ok(wall.loops.length === 1 && wall.loops[0].length === 4, 'input not changed');
// wall priority raised: the floor stops at the wall
r = resolveCuts([{ ...wall, priority: 950 }, floor]);
ok(Math.abs(sum(r[0]) - 300 * 3000) < 1e-3 && r[1].loops.length === 2 && Math.abs(sum(r[1]) - 1700 * 200) < 1e-3, 'higher wall priority: wall whole, floor in two pieces');
// column through floor
r = resolveCuts([floor, { element: 'c', category: 'column', loops: [rect(0, 0, 400, 3000)] }]);
ok(Math.abs(sum(r[1]) - 400 * 3000) < 1e-3 && Math.abs(sum(r[0]) - (2000 - 400) * 200) < 1e-3, 'column whole, floor cut back');
// equal priority: both stay as drawn
r = resolveCuts([{ ...wall, priority: 500 }, { ...floor, priority: 500 }]);
ok(sum(r[0]) === 300 * 3000 && sum(r[1]) === 2000 * 200, 'equal priority leaves both');
// switched off
r = resolveCuts([wall, floor], { use: false });
ok(sum(r[0]) === 300 * 3000, 'use=false draws as before');
// no overlap, touching edge: unchanged
r = resolveCuts([wall, { element: 'x', category: 'structuralFloor', loops: [rect(300, 1000, 900, 1200)] }]);
ok(r[0].loops.length === 1 && sum(r[0]) === 300 * 3000, 'touching only: unchanged');
// type value
r = resolveCuts([{ ...wall, typeKey: 'T' }, floor], { types: { T: 990 } });
ok(Math.abs(sum(r[0]) - 900000) < 1e-3, 'type value used');
// view level: an element with no value of its own takes its type's (typeOf: key -> type id), then the category's
{
  const cuts = [{ key: 1, cls: 'IfcWall', loops: [rect(0, 0, 300, 3000)] }, { key: 2, cls: 'IfcSlab', loops: [rect(-1000, 1000, 1300, 1200)] }];
  const area = (c) => c.loops.reduce((a, l) => a + Math.abs(l.reduce((q, p, i) => { const n = l[(i + 1) % l.length]; return q + p[0] * n[1] - n[0] * p[1]; }, 0) / 2), 0);
  let v = resolveViewCuts(cuts, { types: { 77: 950 }, typeOf: { 1: 77 }, own: {}, cats: null });
  ok(Math.abs(area(v[0]) - 900000) < 1e-3 && v[1].loops.length === 2, 'type value (via typeOf) makes the wall whole');
  v = resolveViewCuts(cuts, { types: { 77: 950 }, typeOf: { 1: 77 }, own: { 1: 100 }, cats: null });
  ok(Math.abs(area(v[1]) - 2300 * 200) < 1e-3, 'own value wins over the type value');
}
// non-convex stronger loop is left alone
const L = [[0, 0], [100, 0], [100, 100], [50, 100], [50, 50], [0, 50]];
r = resolveCuts([{ element: 'a', category: 'column', loops: [L] }, { element: 'b', category: 'wall', loops: [rect(0, 0, 100, 100)] }]);
ok(sum(r[1]) === 10000, 'concave stronger loop not used');
// speed: 400 faces
const many = Array.from({ length: 400 }, (_, i) => ({ element: i, category: i % 2 ? 'wall' : 'floor', loops: [rect(i * 1000, 0, i * 1000 + 500, 500)] }));
const t0 = Date.now(); resolveCuts(many); ok(Date.now() - t0 < 1500, '400 separate faces fast');
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
