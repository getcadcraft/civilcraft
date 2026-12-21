#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/** node lib/quantities/test/pieces.test.mjs — skirting pieces, bags, wet rooms, lintels; a document without the new fields reads as before. */
import { skirtingPieces, roomFinishes, cleanFinishes, bagsOf, emptyFinishes, offcutPool } from '../finishes.js';
import { lintelsOf } from '../masonry.js';
import { setOut, bestStart } from '../../finishes/tiles.js';
let pass = 0, fail = 0;
const ok = (c, label, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== '' ? ' (' + JSON.stringify(detail) + ')' : '')); };
const E = (a, b, wall, openings = [], ring = 0) => ({ a, b, wall, ring, length: Math.hypot(b[0] - a[0], b[1] - a[1]), openings });
const poly = (pts, doors = {}, ring = 0) => pts.map((p, i) => E(p, pts[(i + 1) % pts.length], 'w' + i + (ring ? 'r' + ring : ''), doors[i] || [], ring));
const door = (offset, width = 900) => ({ id: 'd' + offset, offset, width, sill: 0, height: 2100, door: true });
const rectPts = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]];
const L = [[0, 0], [4000, 0], [4000, 2000], [2000, 2000], [2000, 3000], [0, 3000]];
const U = [[0, 0], [5000, 0], [5000, 3000], [3500, 3000], [3500, 1000], [1500, 1000], [1500, 3000], [0, 3000]];
const rev = (pts) => pts.slice().reverse();

console.log('== skirting corners');
let p = skirtingPieces(poly(rectPts), {});
ok(p.inside === 4 && p.outside === 0 && p.caps === 0, 'a rectangle: 4 inside, 0 outside, no caps', p);
p = skirtingPieces(poly(L), {});
ok(p.inside === 5 && p.outside === 1, 'an L: 5 inside, 1 outside', p);
p = skirtingPieces(poly(U), {});
ok(p.inside === 6 && p.outside === 2, 'a U: 6 inside, 2 outside', p);
p = skirtingPieces(poly(rev(L)), {});
ok(p.inside === 5 && p.outside === 1, 'the same L given clockwise: the same', p);
p = skirtingPieces(poly(rev(rectPts)), {});
ok(p.inside === 4 && p.outside === 0, 'a rectangle given clockwise: the same', p);
p = skirtingPieces(poly([[0, 0], [2000, 0], [4000, 0], [4000, 3000], [0, 3000]]), {});
ok(p.inside === 4, 'two edges in line are no corner', p);
// a curve of short chords (10 degrees each) is no corner
const arc = [], n = 9;
for (let i = 0; i <= n; i++) { const a = Math.PI / 2 * i / n; arc.push([2000 + 1000 * Math.sin(a), 1000 * (1 - Math.cos(a))]); }
p = skirtingPieces(poly([[0, 0], ...arc, [3000, 3000], [0, 3000]]), {});
ok(p.inside + p.outside <= 5 && p.outside === 0, 'a run of short chords on a curve is not counted as corners', p);
// an island (a column) gives outside corners
const island = poly([[1000, 1000], [1500, 1000], [1500, 1500], [1000, 1500]], {}, 1);
p = skirtingPieces([...poly(rectPts), ...island], {});
ok(p.inside === 4 && p.outside === 4, 'an island gives 4 outside corners', p);
// a separator (null wall) gives no corner at its ends
const sep = poly(rectPts); sep[1].wall = null;
p = skirtingPieces(sep, {});
ok(p.inside === 2, 'a separator\'s ends give no corner piece', p);

console.log('== caps and joiners');
p = skirtingPieces(poly(rectPts, { 0: [door(1000)] }), { stock: 2400 });
ok(p.caps === 2 && p.inside === 4, 'a door: 2 end caps', p);
p = skirtingPieces(poly(rectPts, { 0: [door(1000)] }), { stock: 2400, caps: 'none' });
ok(p.caps === 0, 'caps none: no caps', p);
p = skirtingPieces(poly(rectPts, { 0: [door(0)] }), {});
ok(p.caps === 1, 'a door at the very end of an edge: one cap, none where no skirting is left', p);
p = skirtingPieces(poly([[0, 0], [5000, 0], [5000, 3000], [0, 3000]]), { stock: 2400 });
ok(p.joiners === 6 && p.lengths === 7, '5000 run on stock 2400: 2 joiners (6 round the room)', p);
p = skirtingPieces(poly([[0, 0], [5000, 0], [5000, 3000], [0, 3000]]), {});
ok(p.joiners === null && p.lengths === null, 'no stock typed: no joiner figure', p);
ok(skirtingPieces([{ length: 100, openings: [] }], {}) === null, 'edges without points: no pieces');

console.log('== the document');
const T = { id: 't', name: 'T', kind: 'tile', thickness: 10, tile: { length: 600, width: 600, joint: 0, waste: 0 }, substrate: { name: 'Screed', thickness: 50 } };
const docOf = (extra = {}, finish = T) => ({ ...emptyFinishes(), finishes: [finish], rooms: { r: { floor: 't', skirting: { name: 'Oak 70', height: 70 }, ...extra } } });
const room = { key: 'r', floor: { outer: rectPts, holes: [] }, ceiling: null, height: 2400, edges: poly(rectPts, { 0: [door(1000)] }) };
const base = roomFinishes(docOf(), [room], { setOut });
ok(!base.rows.some((r) => r.pieces || r.wet || r.surface === 'waterproofing') && base.rows.every((r) => !r.substrate || r.substrate.bags === undefined), 'no new field typed: no new row, piece or bag figure', base.rows.map((r) => r.surface));
const withP = roomFinishes(docOf({ skirting: { name: 'Oak 70', height: 70, stock: 2400, caps: 'door' } }), [room], { setOut });
ok(withP.rows.find((r) => r.surface === 'skirting').pieces.inside === 4, 'a stock length typed: pieces counted');
const cl = cleanFinishes({ ...docOf({ skirting: { name: 'S', height: 70, stock: 2400, caps: 'door' }, wet: { height: 2000, cover: 1, coats: 2, band: 120 }, floorStart: 'centre' }) });
ok(!cl.errors.length && cl.doc.rooms.r.skirting.stock === 2400 && cl.doc.rooms.r.wet.band === 120 && cl.doc.rooms.r.floorStart === 'centre', 'the new fields are kept', cl.errors);
ok(cleanFinishes(docOf({ skirting: { name: 'S', height: 70, caps: 'sometimes' } })).errors[0]?.code === 'room_skirting' && cleanFinishes(docOf({ wet: { height: -1 } })).errors[0]?.code === 'room_wet' && cleanFinishes(docOf({ floorStart: 'x' })).errors[0]?.code === 'room_floorstart', 'wrong values are named');
ok(!('floorStart' in cleanFinishes(docOf({ floorStart: 'bl' })).doc.rooms.r), 'the corner start is not written');

console.log('== bags');
const S = { ...T, substrate: { name: 'Screed', thickness: 50, bagYield: 12.5 } };
const bag = roomFinishes(docOf({}, S), [room], { setOut }).rows.find((r) => r.surface === 'floor');
ok(Math.abs(bag.substrate.volume - 6e8) < 1 && bag.substrate.bags === 48, '12 m2 x 50 mm = 0.6 m3 = 48 bags of 12.5 liters', bag.substrate);
ok(bagsOf(6e8, { bagYield: 12.5, waste: 10 }) === 53 && bagsOf(6e8, {}) === null && bagsOf(6e8, { bagYield: 11 }) === 55, 'rounded up; no yield: none', [bagsOf(6e8, { bagYield: 12.5, waste: 10 }), bagsOf(6e8, { bagYield: 11 })]);
ok(cleanFinishes({ finishes: [{ id: 'c', name: 'Paint', kind: 'coat', thickness: 0, substrate: { name: 'Plaster', thickness: 10, bagYield: 12.5 } }] }).doc.finishes[0].substrate.bagYield === undefined, 'a coat finish is left alone');
ok(cleanFinishes({ finishes: [{ ...T, substrate: { name: 'S', thickness: 10, bagYield: -2 } }] }).errors[0]?.code === 'finish_bags', 'a wrong yield is named');

console.log('== wet room');
const winRoom = { ...room, edges: poly(rectPts, { 0: [door(1000)] }) };
winRoom.edges[1].openings = [{ id: 'w', offset: 500, width: 1000, sill: 900, height: 1200, door: false }];
const wet = roomFinishes(docOf({ wet: { height: 2000, cover: 1, coats: 2, band: 120 } }), [winRoom], { setOut }).rows.find((r) => r.surface === 'waterproofing').wet;
// floor 12 m2; walls (14 m - 0.9 m) x 2 m = 26.2 m2 less the window inside 2000: 1000 x (2000-900) = 1.1 m2 -> 25.1; area 37.1 m2
ok(Math.abs(wet.floor - 12e6) < 1 && Math.abs(wet.walls - 25.1e6) < 1 && Math.abs(wet.area - 37.1e6) < 1 && Math.abs(wet.litres - 74.2) < 1e-6, 'floor + walls less door and window: area and liters', wet);
// band: 14 m - 0.9 m + 4 corners x 2 m = 21.1 m
ok(Math.abs(wet.bandLength - 21100) < 1e-6 && wet.inside === 4, 'band: floor edge less the door plus 4 inside corners x 2 m', wet);
ok(roomFinishes(docOf({ wet: { height: 2000 } }), [winRoom], { setOut }).rows.find((r) => r.surface === 'waterproofing').wet.litres === null, 'no coverage typed: no liters');

console.log('== lintels');
let li = lintelsOf([{ id: 1, width: 900 }, { id: 2, width: 1200 }]);
ok(li.count === 2 && li.length === 900 + 300 + 1200 + 300, 'width + 2 x 150 bearing for each', li);
li = lintelsOf([{ id: 1, width: 900 }, { id: 2, width: 1000, lintel: { bearing: 100, height: 140 } }, { id: 3, width: 600, round: true }]);
ok(li.count === 2 && li.length === 1200 + 1200 && li.rows[1].own, 'a set lintel uses its own length once; a round opening gets none', li);
ok(lintelsOf([{ id: 1, width: 900 }], { bearing: 200 }).length === 1300 && lintelsOf([]).count === 0, 'bearing is a method value');

console.log('== best start');
const tile = { length: 600, width: 600, joint: 0, waste: 0 };
const b = bestStart({ shape: { outer: [[0, 0], [1800, 0], [1800, 3000], [0, 3000]], holes: [] }, tile });
ok(b.ok && b.kept === 'bl' && b.order === 15, 'a tie keeps the corner start', b);
const b2 = bestStart({ shape: { outer: [[0, 0], [2400, 0], [2400, 600], [0, 600]], holes: [] }, tile: { length: 500, width: 600, joint: 0, waste: 0 } });
ok(b2.ok && b2.tried.length === 6 && b2.order <= b2.corner.order, 'never worse than the corner', b2);
// with offcuts a joint on the middle of a 4000 x 3000 floor saves 14 cut pieces of the 24: 34 tiles against 35
const b3 = bestStart({ shape: { outer: rectPts, holes: [] }, tile: { ...tile, offcuts: true }, offcutPool });
ok(b3.ok && b3.kept === 'joint' && b3.order === 34 && b3.corner.order === 35, 'with offcuts a start on the middle joint needs fewer tiles', b3);
ok(bestStart({ shape: { outer: rectPts, holes: [] }, tile, offcutPool }).kept === 'bl', 'without offcuts the corner start stays');
console.log('== offcuts on wall-face zones');
{
  const { cleanDoc } = await import('../../finishes/model.js');
  const { surfaces } = await import('../../finishes/schedule.js');
  const { offcutPool } = await import('../finishes.js');
  const mk = (offcuts) => cleanDoc({ format: 'cadcraft-wall-finishes', version: 1, types: [{ id: 't', name: 'T', kind: 'tile', tile: { length: 400, width: 300, joint: 0, waste: 0, ...(offcuts ? { offcuts: true } : {}) }, layers: [{ role: 'finish', material: 'x', thickness: 8 }] }],
    faces: ['w1', 'w2'].map((w) => ({ wall: w, face: 'left', zones: [{ id: 'z' + w, kind: 'full', type: 't', anchor: 'fill', d0: 0, d1: 0, v0: 0, v1: 0, top: true }] })) }).doc;
  const walls = ['w1', 'w2'].map((g) => ({ guid: g, len: 1000, height: 1500, t: 100, openings: [] }));
  const on = surfaces(mk(true), walls, { offcutPool }).rows, off = surfaces(mk(false), walls, { offcutPool }).rows;
  // 5 rows, one 200 x 300 cut each: the first zone saves 2 of its own (3 new tiles, one leftover over); the second takes that leftover too and saves 3
  ok(on[0].tiles.saved === 2 && on[1].tiles.saved === 3 && on[1].tiles.order === on[1].tiles.whole + on[1].tiles.cut - 3 && off[1].tiles.order === on[1].tiles.order + 3, 'the second zone also takes cut pieces from the first one\'s leftover', on.map((r) => r.tiles));
  ok(off.every((r) => r.tiles.saved === undefined) && surfaces(mk(true), walls).rows.every((r) => r.tiles.saved === undefined), 'no offcuts ticked (or no pool handed in): no Saved figure');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
