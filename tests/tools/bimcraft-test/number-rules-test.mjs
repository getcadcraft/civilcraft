#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.291: number-rules.js (no DOM, no IFC). */
import { parsePattern, orderElements, planNumbers, cleanRule, cleanRules, nearestRooms, gridLabel, letterOf, counterOf, render } from '../../public_html/assets/apps/bimcraft/dev/number-rules.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const el = (g, x, y, o = {}) => ({ guid: g, id: 1, cls: 'IFCDOOR', levelId: 'L1', levelName: 'Level 1', elevation: 0, x, y, typeName: 'Single', sizeKey: '900x2100', tag: '', room: '', roomTo: '', grid: '', props: {}, ...o });
// pattern
let p = parsePattern('W-{counter 1 1 3}');
ok(!p.errors.length && p.pieces.length === 2 && p.pieces[1].digits === 3, 'counter with start step digits', p);
ok(parsePattern('{room}{letter}').pieces.map((x) => x.kind).join() === 'room,letter', 'room + letter pieces');
ok(parsePattern('{LETTER}').pieces[0].upper === true, 'upper-case letters');
ok(parsePattern('').errors[0].key === 'nr.err.empty', 'empty is refused');
ok(parsePattern('abc').errors[0].key === 'nr.err.nopiece', 'text only is refused (every element would clash)');
ok(parsePattern('{nope}').errors[0].key === 'nr.err.piece', 'unknown piece is refused');
ok(parsePattern('{counter 1 0 3}').errors[0].key === 'nr.err.counter', 'step 0 is refused');
ok(parsePattern('{counter 1 1 9}').errors[0].key === 'nr.err.counter', 'digits over 8 are refused');
ok(parsePattern('{prop Pset_DoorCommon.FireRating}').pieces[0].field === 'Pset_DoorCommon.FireRating', 'property piece');
ok(parsePattern('{prop bad}').errors[0].key === 'nr.err.prop', 'bad property name');
ok(parsePattern('{{x}}{counter}').pieces[0].text === '{x}', 'doubled braces are literal');
ok(parsePattern('{counter').errors.length === 1, 'an open brace is refused');
ok(parsePattern('x'.repeat(200) + '{counter}').errors[0].key === 'nr.err.long', 'a very long pattern is refused');
ok(letterOf(1) === 'a' && letterOf(26) === 'z' && letterOf(27) === 'aa' && letterOf(52) === 'az' && letterOf(53) === 'ba' && letterOf(0) === '', 'letters count a..z, aa, ab …');
ok(counterOf('aa') === 27 && counterOf('b') === 2 && counterOf('A1') === 0, 'letters back to numbers');
ok(render(parsePattern('D{counter 5 5 3}').pieces, el('a', 0, 0), 2) === 'D015', 'counter start 5 step 5 index 2 = 015');
// order
const l2 = (g, x, y) => el(g, x, y, { levelId: 'L2', levelName: 'Level 2', elevation: 3000 });
const set = [l2('e', 100, 100), el('b', 5000, 100), el('a', 100, 150), el('c', 200, 4000), el('d', 100, 4100)];
const ro = orderElements(set, { by: 'reading' }).map((x) => x.guid).join('');
ok(ro === 'abdce', 'reading: lowest level first; a (y 150) and b (y 100) are one row, left to right: a b; the next row d (x 100) then c (x 200); level 2 last: e', ro);
ok(orderElements(set, { by: 'across' }).map((x) => x.guid).join('') === 'acdbe', 'across: columns left to right, each bottom to top', orderElements(set, { by: 'across' }).map((x) => x.guid).join(''));
const pr = [el('a', 0, 0, { props: { 'P.N': 'B' } }), el('b', 1, 0, { props: { 'P.N': 'A' } })];
ok(orderElements(pr, { by: 'prop', prop: 'P.N' }).map((x) => x.guid).join('') === 'ba', 'by property');
// plan
const doors = [el('d1', 0, 0, { room: '101' }), el('d2', 1000, 0, { room: '101' }), el('d3', 2000, 0, { room: '102' })];
let r = planNumbers({ pattern: '{room}{letter}', restart: 'text' }, doors);
ok(r.rows.map((x) => x.mark).join() === '101a,101b,102a', 'room + letter, restarting for each room', r.rows.map((x) => x.mark));
r = planNumbers({ pattern: 'D-{counter 1 1 3}' }, doors);
ok(r.rows.map((x) => x.mark).join() === 'D-001,D-002,D-003' && r.counts.changed === 3 && !r.dups.length, 'plain counter', r.rows.map((x) => x.mark));
r = planNumbers({ pattern: 'D-{counter}', restart: 'level' }, [...doors, l2('x', 0, 0)]);
ok(r.rows.map((x) => x.mark).join() === 'D-1,D-2,D-3,D-1', 'restart per level', r.rows.map((x) => x.mark));
// no counter: a plain piece gives two the same mark
r = planNumbers({ pattern: '{room}' }, doors);
ok(r.dups.join() === '101' && r.rows.filter((x) => x.dup).length === 2, 'two doors of one room would get the same mark: both marked', r.dups);
r = planNumbers({ pattern: '{room}', sameForLike: true }, doors);
ok(r.dups.length === 0 || r.dups.join() === '101', 'sameForLike: equal doors may share', r.dups);
// keep existing
const have = [el('d1', 0, 0, { tag: 'D-001' }), el('d2', 1000, 0, { tag: 'D-002' }), el('d3', 2000, 0, { tag: 'D-004' }), el('d4', 3000, 0, { tag: 'old' }), el('d5', 4000, 0, { tag: '' })];
r = planNumbers({ pattern: 'D-{counter 1 1 3}', keepExisting: true }, have);
ok(r.rows.slice(0, 3).every((x) => x.kept && !x.changed), 'keep existing: fitting marks stay', r.rows);
ok(r.rows[3].mark === 'D-003' && r.rows[4].mark === 'D-005', 'the others take the next free numbers (003, then 005; 004 is in use)', r.rows.map((x) => x.mark));
ok(r.dups.length === 0 && r.counts.kept === 3, 'no clash', r.counts);
r = planNumbers({ pattern: 'D-{counter 1 1 3}', keepExisting: false }, have);
ok(r.rows.map((x) => x.mark).join() === 'D-001,D-002,D-003,D-004,D-005' && r.counts.changed === 3, 'without keep existing everything is numbered again', r.rows.map((x) => x.mark));
// taken marks outside the scope
r = planNumbers({ pattern: 'D-{counter}' }, [el('a', 0, 0)], { taken: new Set(['D-1']) });
ok(r.dups.join() === 'D-1', 'a mark held by an element outside the scope is a clash');
r = planNumbers({ pattern: 'D-{counter}' }, [el('a', 0, 0, { tag: 'D-1' })], { taken: new Set(['D-1']) });
ok(r.dups.length === 0, 'its own old mark is not a clash with itself');
// like
const wins = [el('w1', 0, 0, { cls: 'IFCWINDOW', typeName: 'A', sizeKey: '1x1' }), el('w2', 1, 0, { cls: 'IFCWINDOW', typeName: 'B', sizeKey: '1x1' }), el('w3', 2, 0, { cls: 'IFCWINDOW', typeName: 'A', sizeKey: '1x1' })];
r = planNumbers({ pattern: 'W{counter 1 1 2}', sameForLike: true }, wins);
ok(r.rows.map((x) => x.mark).join() === 'W01,W02,W01' && r.dups.length === 0 && r.rows[2].like, 'like things share one number', r.rows.map((x) => x.mark));
// errors
ok(planNumbers({ pattern: '{x}' }, doors).errors.length === 1 && planNumbers({ pattern: '{x}' }, doors).rows.length === 0, 'a bad pattern gives no rows');
ok(planNumbers({ pattern: 'D{counter}' }, []).rows.length === 0, 'no elements, no rows');
// type / grid / prop / level pieces
r = planNumbers({ pattern: '{level}-{type}-{grid}-{prop P.N}-{counter}' }, [el('a', 0, 0, { grid: 'B-3', props: { 'P.N': 'X' } })]);
ok(r.rows[0].mark === 'Level 1-Single-B-3-X-1', 'level, type, grid and property pieces', r.rows[0].mark);
ok(render(parsePattern('{counter}').pieces, el('a', 0, 0), 0).length <= 60, 'marks are capped');
// clean
ok(cleanRule({ cls: 'ifc door!', order: 'zzz', restart: 'x', keepExisting: 'yes' }).keepExisting === false && cleanRule({ order: 'zzz' }).order === 'reading', 'a rule from a file is cleaned');
ok(cleanRules(JSON.stringify([{ name: 'A', pattern: 'x{counter}' }, { name: 'a' }, { name: '' }, 5, { name: 'B' }])).length === 2, 'saved rules: duplicates, nameless and junk dropped');
ok(cleanRules('not json').length === 0 && cleanRules(null).length === 0, 'junk is nothing');
ok(cleanRules({ rules: [{ name: 'Z' }] }).length === 1, 'the saved form { rules } is read');
// rooms and grids
const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const rooms = [{ number: '101', poly: sq(0, 0, 3000) }, { number: '102', poly: sq(3200, 0, 3000) }];
ok(nearestRooms([1500, 1500], rooms)[0].number === '101', 'a point inside a room');
const dn = nearestRooms([3100, 1500], rooms);
ok(dn.length === 2 && dn.map((x) => x.number).sort().join() === '101,102', 'a door in the wall between two rooms: both', dn);
ok(nearestRooms([20000, 20000], rooms).length === 0, 'far from every room: none');
const axes = [{ tag: 'A', fam: 'v', a: [0, 0], b: [0, 9000] }, { tag: 'B', fam: 'v', a: [4000, 0], b: [4000, 9000] }, { tag: '1', fam: 'u', a: [0, 0], b: [9000, 0] }, { tag: '3', fam: 'u', a: [0, 6000], b: [9000, 6000] }];
ok(gridLabel([4100, 5800], axes) === 'B-3', 'column near grid B and 3 is B-3', gridLabel([4100, 5800], axes));
ok(gridLabel([4100, 5800], []) === '', 'no grid, no label');
console.log(`number-rules: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
