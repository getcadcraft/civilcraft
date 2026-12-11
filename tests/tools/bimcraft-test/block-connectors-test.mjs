#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.447 lane 1: connectors on a block, the pull, the join list. node tools/bimcraft-test/block-connectors-test.mjs
import * as C from '../../public_html/assets/apps/bimcraft/dev/connectors.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
// a desk 1600 x 800 with a connector at each short end
const desk = { connectors: [
  { name: 'E', x: 800, y: 0, dir: 0, kind: 'rail', mode: 'end' },
  { name: 'W', x: -800, y: 0, dir: 180, kind: 'rail', mode: 'end' },
  { name: 'N', x: 0, y: 400, dir: 0, kind: 'rail', mode: 'side', z: 720 },
  { name: 'S', x: 0, y: -400, dir: 0, kind: 'rail', mode: 'side', z: 720 }] };

// cleaning
const cl = C.cleanConnectors([...desk.connectors, { name: 'E', x: 1, y: 1, dir: 0, kind: 'rail' }, { name: 'bad', x: NaN, y: 0, dir: 0, kind: 'a' }, { name: 'k', x: 0, y: 0, dir: 0, kind: 'a b' }, null, { name: 'T', x: 0, y: 0, dir: 270, kind: 'any' }]);
ok(cl.length === 5 && cl[4].name === 'T' && cl[4].mode === 'end', 'clean drops duplicates, bad numbers, bad kind; mode defaults to end');
ok(C.cleanConnectors({}).length === 0 && C.cleanConnectors(undefined).length === 0 && C.connectorsOf({}).length === 0, 'a file without connectors reads as none');
ok(C.cleanConnectors(Array.from({ length: 40 }, (_, i) => ({ name: 'c' + i, x: 0, y: 0, dir: 0, kind: 'a' }))).length === C.LIMITS.connectors, 'limit');
ok(C.normDeg(450) === 90 && C.normDeg(-180) === 180 && C.normDeg(540) === 180, 'normDeg');

// matching
ok(C.kindsMatch('rail', 'rail') && C.kindsMatch('rail', 'any') && C.kindsMatch('any', 'x') && !C.kindsMatch('rail', 'pipe'), 'kinds');
ok(!C.matches({ kind: 'rail', mode: 'end' }, { kind: 'rail', mode: 'side' }), 'modes must agree');

// end to end: the second desk 200 mm from the first's east end, a little off line
const A = { item: 'a', connectors: desk.connectors, placement: { x: 0, y: 0, rot: 0 } };
const mov = { item: 'b', connectors: desk.connectors, placement: { x: 2000, y: 100, rot: 0 } };   // its W end at x=1200: 400 from A's E end at 800
let r = C.pull(mov, [A], 350);
ok(r === null, 'outside reach: no pull');
mov.placement.x = 1800;   // W end at 1000: 200 + 100 away
r = C.pull(mov, [A], 350);
ok(r && r.connector === 'W' && r.to.connector === 'E', 'W meets E');
ok(near(r.placement.x, 1600) && near(r.placement.y, 0) && near(r.placement.rot, 0), 'end to end: second desk centre at 1600, no turn');
ok(C.pull(mov, [A], 0) === null, 'reach 0 switches off');
// turned neighbour: third desk near the second's east end at an angle: it turns to fit
const B = { item: 'b', connectors: desk.connectors, placement: r.placement };
const third = { item: 'c', connectors: desk.connectors, placement: { x: 3300, y: 300, rot: 30 } };
const r3 = C.pull(third, [A, B], 350);
ok(r3 && r3.to.item === 'b' && r3.to.connector === 'E' && r3.connector === 'W', 'third finds B east end');
ok(near(r3.placement.rot, 0) && near(r3.placement.x, 3200) && near(r3.placement.y, 0, 1e-9), 'third turned to fit and centred at 3200');
// a turned neighbour: A turned 90, its E end points +Y at (0,800); second sits above
const Aturn = { item: 'a', connectors: desk.connectors, placement: { x: 0, y: 0, rot: 90 } };
const m2 = { item: 'b', connectors: desk.connectors, placement: { x: 50, y: 1500, rot: 100 } };
const r4 = C.pull(m2, [Aturn], 350);
ok(r4 && near(r4.placement.rot, 90) && near(r4.placement.x, 0) && near(r4.placement.y, 1600), 'turned neighbour: follows its turn');
// the pair really meets: world points equal, directions opposite
const wa = C.worldConnector(desk.connectors[0], Aturn.placement), wb = C.worldConnector(desk.connectors[1], r4.placement);
ok(near(wa.x, wb.x) && near(wa.y, wb.y) && near(Math.abs(C.normDeg(wa.dir - wb.dir)), 180), 'meeting point and opposite directions');
// side by side: the long side's N point meets the next desk's S point: same direction (along the edge), one beside the other
const s1 = { item: 'a', connectors: desk.connectors, placement: { x: 0, y: 0, rot: 0 } };
const s2 = { item: 'b', connectors: desk.connectors, placement: { x: 100, y: 1000, rot: 0 } };
const rs = C.pull(s2, [s1], 500);
ok(rs && rs.connector === 'S' && rs.to.connector === 'N' && near(rs.placement.rot, 0) && near(rs.placement.x, 0) && near(rs.placement.y, 800), 'side by side: same direction, centres meet');
ok(near(rs.placement.z, 0), 'both have a height: the item takes it');
// no matching kind
ok(C.pull({ item: 'z', connectors: [{ name: 'p', x: 0, y: 0, dir: 0, kind: 'pipe' }], placement: { x: 850, y: 0, rot: 0 } }, [A], 350) === null, 'kind differs: none');
ok(C.pull({ item: 'z', connectors: [{ name: 'p', x: 0, y: 0, dir: 180, kind: 'any' }], placement: { x: 850, y: 0, rot: 0 } }, [A], 350)?.to.connector === 'E', 'any matches');
// nearest wins; taken is skipped
const near1 = { item: 'n', connectors: [{ name: 'W', x: 0, y: 0, dir: 180, kind: 'rail' }], placement: { x: 0, y: 0, rot: 0 } };
const far1 = { item: 'f', connectors: [{ name: 'W', x: 0, y: 0, dir: 180, kind: 'rail' }], placement: { x: 100, y: 0, rot: 0 } };
const probe = { item: 'p', connectors: [{ name: 'E', x: 0, y: 0, dir: 0, kind: 'rail' }], placement: { x: 40, y: 0, rot: 0 } };
ok(C.pull(probe, [far1, near1], 350).to.item === 'n', 'nearest wins');
ok(C.pull(probe, [far1, near1], 350, new Set([C.joinKey('n', 'W')])).to.item === 'f', 'a taken connector is skipped');
ok(C.pull({ ...probe, item: 'n' }, [near1], 350) === null, 'never to itself');

// joins
let j = [];
let x = C.addJoin(j, 'a', 'E', 'b', 'W'); ok(x.ok, 'join'); j = x.joins;
x = C.addJoin(j, 'b', 'E', 'c', 'W'); j = x.joins;
ok(C.addJoin(j, 'd', 'E', 'a', 'W').ok === true && C.addJoin(j, 'd', 'E', 'b', 'W').error === 'taken' && C.addJoin(j, 'a', 'E', 'a', 'W').error === 'self', 'taken / self');
ok(j.length === 2, 'addJoin does not change the list in place');
ok(C.rowOf(j, 'b').sort().join() === 'a,b,c' && C.rowOf(j, 'c').length === 3 && C.rowOf(j, 'z').join() === 'z', 'row');
ok(C.isFree(j, 'a', 'W') && !C.isFree(j, 'a', 'E'), 'free / taken');
const j2 = C.release(j, 'b');
ok(j2.length === 0 && C.rowOf(j2, 'a').join() === 'a' && C.isFree(j2, 'a', 'E') && C.isFree(j2, 'c', 'W'), 'release the middle one: it moves alone, neighbours free');
ok(C.dropItem(j, 'c').length === 1 && C.isFree(C.dropItem(j, 'c'), 'b', 'E'), 'delete frees the neighbour');
// the row moves together
const pl = { a: { x: 0, y: 0, rot: 0 }, b: { x: 1600, y: 0, rot: 0 }, c: { x: 3200, y: 0, rot: 0 }, o: { x: 9, y: 9, rot: 0 } };
const mv = C.moveRow(pl, C.rowOf(j, 'a'), { dx: 100, dy: 50, dRot: 0 });
ok(Object.keys(mv).length === 3 && mv.a.x === 100 && mv.c.y === 50 && !mv.o, 'row translates');
const tu = C.moveRow(pl, ['a', 'b', 'c'], { dRot: 90 }, { x: 0, y: 0 });
ok(near(tu.b.x, 0) && near(tu.b.y, 1600) && tu.c.rot === 90 && tu.c.y === 3200, 'row turns about a point, exact at quarter turns');
const E1 = C.worldConnector(desk.connectors[0], tu.a), W1 = C.worldConnector(desk.connectors[1], tu.b);
ok(near(E1.x, W1.x) && near(E1.y, W1.y), 'joined pair still meets after the row turned');

// round trip and a file without connectors
const by = { a: C.connectorsOf(desk), b: C.connectorsOf(desk), c: C.connectorsOf(desk) };
const back = C.cleanJoins(JSON.parse(JSON.stringify(j)), by);
ok(JSON.stringify(back) === JSON.stringify(j), 'joins round trip');
const bad = C.cleanJoins([...j, { a: { item: 'a', connector: 'E' }, b: { item: 'c', connector: 'E' } }, { a: { item: 'a', connector: 'zz' }, b: { item: 'b', connector: 'E' } }, { a: { item: 'q', connector: 'E' }, b: { item: 'b', connector: 'E' } }], by);
ok(bad.length === 2, 'joins to missing items or connectors, or a connector twice, are dropped');
ok(C.cleanJoins(undefined, {}).length === 0 && C.cleanJoins('x', {}).length === 0, 'a file without joins');
const rt = C.connectorsOf(JSON.parse(JSON.stringify({ connectors: desk.connectors })));
ok(JSON.stringify(rt) === JSON.stringify(C.connectorsOf(desk)), 'connectors round trip');
ok(C.pull({ item: 'p', placement: { x: 0, y: 0, rot: 0 } }, [A], 350) === null && C.pull(mov, [{ item: 'x', placement: { x: 0, y: 0, rot: 0 } }], 350) === null, 'items without connectors: no pull');
ok(C.pull(mov, [A], NaN) === null && C.pull(mov, [A], -5) === null, 'bad reach: off');

// ---- lanes 2 and 3: formulas, the starter blocks, the join text, a block's connectors at its sizes
import fs from 'node:fs';
import * as PI from '../../public_html/assets/apps/bimcraft/dev/paramblock-item.js';
const table = JSON.parse(fs.readFileSync(new URL('../library/dynblocks/items/table-rectangular.item.json', import.meta.url), 'utf8'));
const rc = C.resolveConnectors([{ name: 'E', x: 'Width', y: 'Depth / 2', dir: 0, kind: 'rail' }, { name: 'bad', x: 'Nope + 1', y: 0, dir: 0, kind: 'rail' }, { name: 'N', x: 5, y: 6, dir: '90', kind: 'any', mode: 'side' }], new Map([['Width', 2000], ['Depth', 800]]));
ok(rc.length === 2 && rc[0].x === 2000 && rc[0].y === 400 && rc[1].dir === 90 && rc[1].mode === 'side', 'formulas work out over the block\'s values; one with no value is dropped');
ok(C.readyConnectors({ uuid: 'other-copy', name: 'Parametric table, rectangular' })?.length === 2 && C.readyConnectors(table.uuid)?.length === 2 && C.readyConnectors('nope') === null && C.READY_UUIDS.length === 4, 'four starter blocks carry connectors');
let cfg = PI.configureItem(table, { vals: {} });
ok(cfg.item.connectors.length === 2 && cfg.item.connectors[0].x === 1500 && cfg.item.connectors[1].x === 0 && !cfg.item.dynamic, 'a block placed at its default sizes: connectors at its ends');
cfg = PI.configureItem(table, { vals: { Width: 2400, Depth: 900 } });
ok(cfg.item.connectors[0].x === 2400 && cfg.item.connectors[0].y === 450, 'the connectors follow the sizes (2400 x 900)');
const own = PI.configureItem({ ...table, dynamic: { ...table.dynamic, connectors: [{ name: 'R1', x: 'Width / 2', y: '0', dir: 270, kind: 'rail', mode: 'side' }] } }, { vals: { Width: 1000 } });
ok(own.item.connectors.length === 1 && own.item.connectors[0].name === 'R1' && own.item.connectors[0].x === 500, 'a block\'s own connectors win over the starter ones');
ok(PI.configureItem({ ...table, uuid: '00000000-0000-4000-8000-000000000000', name: 'Some other table' }, { vals: {} }).item.connectors === undefined, 'a block with none gets none');
for (const f of ['desk-l-shaped', 'conference-table', 'cabinet-run']) {
  const it = JSON.parse(fs.readFileSync(new URL('../library/dynblocks/items/' + f + '.item.json', import.meta.url), 'utf8'));
  const a = PI.configureItem(it, { vals: {} }).item.connectors, b = PI.configureItem(it, { vals: it.dynamic.params.some((p) => p.name === 'Width') ? { Width: 2200 } : {} }).item.connectors;
  ok(a?.length === 2 && b?.length === 2, f + ': two connectors at default and at another size');
}
// the L desk mirrored (Left = 1): its desk end moves to the other side and turns round
const ld = JSON.parse(fs.readFileSync(new URL('../library/dynblocks/items/desk-l-shaped.item.json', import.meta.url), 'utf8'));
const l0 = PI.configureItem(ld, { vals: {} }).item.connectors[0], l1 = PI.configureItem(ld, { vals: { Left: 1 } }).item.connectors[0];
ok(l0.x === 0 && l0.dir === 180 && l1.x === 1600 && l1.dir === 0, 'the mirrored L desk has its desk end on the other side, turned round');
// join text
const jt = C.joinsFromText(C.joinsToText(j));
ok(JSON.stringify(jt) === JSON.stringify(j), 'the join text round trips');
ok(C.joinsFromText('not json').length === 0 && C.joinsFromText('[1,[2],["a","b","c"]]').length === 0 && C.joinsFromText(undefined).length === 0, 'a bad or missing join text reads as none');
// three desks end to end, placed with the pull one after the other (what placing does), then the row moves and turns
{
  const pl = {}; const place = (id, x, y, rot) => { const r = C.pull({ item: id, connectors: desk.connectors, placement: { x, y, rot } }, Object.keys(pl).map((k) => ({ item: k, connectors: desk.connectors, placement: pl[k] })), 350, takenOf(joins)); pl[id] = r ? r.placement : { x, y, rot }; if (r) { const a = C.addJoin(joins, id, r.connector, r.to.item, r.to.connector); joins = a.joins; } return r; };
  let joins = []; const takenOf = (jj) => C.takenSet(jj);
  place('d1', 0, 0, 0);
  const r2 = place('d2', 1750, 40, 0);      // near the first one's east end, a little off line
  ok(r2 && r2.connector === 'W' && near(pl.d2.x, 1600) && near(pl.d2.y, 0) && pl.d2.rot === 0, 'a second desk near the end jumps to it, end to end');
  const r3 = place('d3', 3202, 334, 20);     // at an angle near the second one's east end
  ok(r3 && r3.connector === 'W' && near(pl.d3.rot, 0) && near(pl.d3.x, 3200, 1e-6), 'a third desk placed at an angle turns to fit');
  ok(C.rowOf(joins, 'd2').length === 3, 'the row is the three desks');
  const moved = C.moveRow(pl, C.rowOf(joins, 'd1'), { dx: 100, dy: 50, dRot: 90 }, { x: 0, y: 0 });
  const e1 = C.worldConnector(desk.connectors[0], moved.d1), w2 = C.worldConnector(desk.connectors[1], moved.d2);
  ok(near(e1.x, w2.x, 1e-6) && near(e1.y, w2.y, 1e-6), 'moved and turned together, the pairs still meet');
  joins = C.release(joins, 'd2');
  ok(joins.length === 0 && C.rowOf(joins, 'd1').length === 1, 'Release takes the middle desk out; the others are not joined to it');
  ok(C.pull({ item: 'z', connectors: desk.connectors, placement: { x: 1750, y: 40, rot: 0 } }, [{ item: 'd1', connectors: desk.connectors, placement: pl.d1 }], 0) === null, 'reach 0: no pull');
}
console.log(`block-connectors: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
