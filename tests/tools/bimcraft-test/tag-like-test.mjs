#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85: tag-like.js (no DOM). */
import { tagExample, tagLikePlan, boxOf, clashes, nudge, tagLikeSpecs, wallHitsBox } from '../../public_html/assets/apps/bimcraft/dev/tag-like.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const room = (n, x, y, st = 'L1', kind = 'room') => ({ guid: 'g' + n, kind, storey: st, seed: [x, y], number: String(n), name: 'Room ' + n, area: '12 m2' });
const cands = [room(1, 0, 0), room(2, 5000, 0), room(3, 10000, 0), room(4, 0, 5000, 'L2'), room(5, 3000, 3000, 'L1', 'area')];
const tags = [{ guid: 't1', target: 'g1', storey: 'L1', kind: 'room', offset: [600, -400], paper: 3.5 }, { guid: 't2', target: 'g2', storey: 'L1', kind: 'room', offset: [0, 0], paper: 2.5 }];
const ex = tagExample(tags[0]);
ok(ex && ex.kind === 'room' && ex.offset[0] === 600 && ex.paper === 3.5, 'example copies offset and size');
ok(tagExample(null) === null && tagExample({ offset: 'x' }) === null, 'a bad example is refused');
const base = { example: ex, exampleGuid: 't1', candidates: cands, tags, storey: 'L1', defaultPaper: 2.5 };
let p = tagLikePlan(base);
ok(p.items.length === 1 && p.items[0].target === 'g3', 'view scope: only the untagged room of this kind on this level (not the example, not the tagged one, not the area, not level 2)', p.items.map((i) => i.target));
ok(p.left === 1, 'the tagged one is counted as left alone', p.left);
ok(p.items[0].offset[0] === 600 && p.items[0].offset[1] === -400 && p.items[0].paper === 3.5, 'the new tag has the example place and size');
p = tagLikePlan({ ...base, replace: true });
ok(p.items.length === 2 && p.items.find((i) => i.target === 'g2').existing === 't2', 'replace: the tagged one follows the example', p.items.map((i) => i.target));
ok(!p.items.some((i) => i.target === 'g1'), 'the example room is never in the result');
p = tagLikePlan({ ...base, scope: 'selection', selected: new Set(['g3', 'g4']) });
ok(p.items.length === 1 && p.items[0].target === 'g3', 'selection scope: the selected ones on this level only');
p = tagLikePlan({ ...base, parts: { place: false, size: true } });
ok(p.items[0].offset[0] === 0 && p.items[0].offset[1] === 0 && p.items[0].paper === 3.5, 'place unticked: centered; size kept');
p = tagLikePlan({ ...base, parts: { place: true, size: false } });
ok(p.items[0].offset[0] === 600 && p.items[0].paper === 2.5, 'size unticked: default height');
p = tagLikePlan({ example: tagExample({ kind: 'area', offset: [10, 20], paper: 2 }), candidates: cands, tags: [], storey: 'L1' });
ok(p.items.length === 1 && p.items[0].target === 'g5', 'an area example tags areas only', p.items.map((i) => i.target));
ok(tagLikePlan({ example: null }).items.length === 0, 'no example, nothing');
// geometry
const it = { target: 'a', seed: [0, 0], offset: [0, 0], paper: 2.5, lines: ['1', 'Kitchen'] };
const b = boxOf(it, 100);
ok(b[0] < 0 && b[2] > 0 && b[1] < 0 && b[3] > 0, 'box is centered on the place', b);
ok(wallHitsBox({ a: [-5000, 0], b: [5000, 0], t: 200 }, b), 'a wall through the box is a hit');
ok(!wallHitsBox({ a: [-5000, 2000], b: [5000, 2000], t: 200 }, b), 'a wall well clear is not');
ok(wallHitsBox({ a: [0, -5000], b: [0, 5000], t: 100 }, [-10, -10, 10, 10]), 'a wall crossing a small box');
ok(!wallHitsBox({ a: [100, 100], b: [200, 200], t: 0 }, [-10, -10, 10, 10]), 'a short wall elsewhere');
const two = [{ ...it, target: 'a' }, { ...it, target: 'b', seed: [100, 0] }];
ok(clashes(two, [], [], 100).size === 2, 'two tags on top of each other are both marked');
ok(clashes([it], [], [], 100).size === 0, 'a lone tag is clear');
ok(clashes([it], [b], [], 100).has('a'), 'a tag on an existing tag is marked');
ok(clashes([it], [], [{ a: [-500, 0], b: [500, 0], t: 200 }], 100).has('a'), 'a tag on a wall is marked');
const n = nudge(two, [], [], 100);
ok(n.moved === 1 && n.stuck === 0 && clashes(n.items, [], [], 100).size === 0, 'Nudge moves one apart', n);
const free = nudge([it], [], [], 100);
ok(free.moved === 0 && free.items[0].offset[0] === 0, 'a clear tag is not moved');
const boxed = nudge([it], [[-1e6, -1e6, 1e6, 1e6]], [], 100);
ok(boxed.stuck === 1, 'no free place at all: left marked');
const specs = tagLikeSpecs({ items: [{ target: 'g3', existing: null, offset: [1, 2], paper: 3 }, { target: 'g2', existing: 't2', offset: [4, 5], paper: 3 }] });
ok(specs.place.length === 1 && specs.move.length === 1 && specs.move[0].guid === 't2' && specs.place[0].target === 'g3', 'specs: new tags and moved ones');
// ---- MW.712: marks in a section (elev-marks.js): the same "like" rules with the view kind as an input
{
  const { frameOf } = await import('../../public_html/assets/apps/bimcraft/dev/elev-edit.js');
  const M = await import('../../public_html/assets/apps/bimcraft/dev/elev-marks.js');
  const key = 'section:0123456789abcdefghijkl';
  const snap = { levels: [{ id: 1, guid: 'lv', elevation: 0, height: 3000 }], openings: [], walls: [
    { id: 10, guid: 'back', storey: 1, a: [0, 4000], b: [8000, 4000], t: 200, height: 3000 },
    { id: 11, guid: 'hid', storey: 1, a: [0, 6000], b: [8000, 6000], t: 200, height: 3000 }] };   // behind the first one: not seen
  snap.openings = [['d1', 10, 'door', 1000, 900, 0, 2100], ['d2', 10, 'door', 3500, 900, 0, 2100], ['d3', 10, 'door', 6000, 900, 0, 2100], ['w1', 10, 'window', 2200, 1000, 900, 1200], ['dx', 11, 'door', 1000, 900, 0, 2100]]
    .map(([guid, wall, kind, offset, width, sill, height]) => ({ guid, wall, kind, offset, width, sill, height }));
  const F = frameOf(key, { levels: snap.levels, sections: [{ guid: key.slice(8), storey: 1, a: [-500, 1000], b: [8500, 1000], look: 'left', depth: 0 }] });
  const ctx = { walls: snap.walls, openings: snap.openings.map((o, i) => ({ ...o, mark: (o.kind === 'door' ? 'D' : 'W') + (i + 1), typeName: o.kind })), names: {}, services: [] };
  const seen = M.seenElements(F, snap, ctx);
  ok(['d1', 'd2', 'd3', 'w1', 'back'].every((g) => seen.some((e) => e.guid === g)) && !seen.some((e) => e.guid === 'dx' || e.guid === 'hid'), 'section: what is behind a nearer wall is not seen', seen.map((e) => e.guid));
  const example = { id: 'vmark-1', view: key, of: 'door', el: 'd1', src: 'mark', shape: 'box', leader: true, offset: [300, 1200] };
  let q = M.markLike({ seen, marks: [example], ctx, example, key, ratio: 100 });
  ok(q.specs.length === 2 && q.specs.every((x) => x.of === 'door' && x.offset[0] === 300 && x.offset[1] === 1200 && x.shape === 'box' && x.leader), 'section: Tag like copies place, shape and leader to the other doors seen', q.specs.map((x) => x.el));
  const d2 = { id: 'vmark-2', view: key, of: 'door', el: 'd2', src: 'mark', shape: 'circle', leader: false, offset: [0, 0] };
  q = M.markLike({ seen, marks: [example, d2], ctx, example, key });
  ok(q.specs.length === 1 && q.left === 1, 'section: a marked door is left alone');
  q = M.markLike({ seen, marks: [example, d2], ctx, example, key, replace: true });
  ok(q.specs.length === 2 && q.specs.some((x) => x.id === 'vmark-2' && x.offset[1] === 1200), 'section: Replace moves it too');
  const typed = { ...ctx, walls: snap.walls.map((w) => ({ ...w, typeName: 'Generic 200' })) }, seenT = M.seenElements(F, snap, typed);
  const all = M.markAll({ seen: seenT, marks: [], ctx: typed, key, kinds: ['window', 'wall', 'door'], ratio: 100 });
  const placed = M.placeMarks(all.specs.map((x, i) => ({ ...x, id: 'vmark-' + (i + 1) })), seenT, typed, 100);
  const boxes = placed.map(M.boxOfMark);
  ok(all.specs.length === 5 && all.stuck === 0 && boxes.every((a, i) => boxes.every((b, j) => i === j || !(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]))), 'section: Tag all gives each a mark, none on another', [all.specs.length, all.stuck]);
  // the mark follows its element
  const moved = M.seenElements(F, { ...snap, openings: snap.openings.map((o) => (o.guid === 'd1' ? { ...o, offset: 1200 } : o)) }, ctx);
  const [a0] = M.placeMarks([example], seen, ctx), [a1] = M.placeMarks([example], moved, ctx);
  ok(Math.abs(Math.abs(a1.x - a0.x) - 200) < 1e-9 && a1.y === a0.y, 'section: the mark moves with its door', [a0.x, a1.x]);
}
console.log(`tag-like: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
