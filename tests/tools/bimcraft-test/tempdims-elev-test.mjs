#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tempdims-elev-test.mjs — MW.276: the figures of an elevation, a section and the 3D view (tempdims-elev.js): their values on a small
 * model, and that each apply sends the right setter (spies in place of the model operations).
 *   node tools/bimcraft-test/tempdims-elev-test.mjs
 */
import { elevFigures, OPS } from '../../public_html/assets/apps/bimcraft/dev/tempdims-elev.js';
import { frameOf } from '../../public_html/assets/apps/bimcraft/dev/elev-edit.js';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const levels = [{ id: 1, guid: 'L1', name: 'Level 1', elevation: 0, height: 3000 }, { id: 2, guid: 'L2', name: 'Level 2', elevation: 3000, height: 3000 }, { id: 3, guid: 'L3', name: 'Roof', elevation: 6200, height: 3000 }];
const wall = { id: 10, guid: 'W', storey: 1, a: [0, 0], b: [6000, 0], t: 200, len: 6000, height: 3000, topLevel: 'L2', topOffset: 0, baseOffset: 0, holes: [] };
const win = { id: 20, guid: 'WIN', wall: 10, kind: 'window', offset: 2000, width: 1200, height: 1200, sill: 900, face: 'left' };
const door = { id: 21, guid: 'DOOR', wall: 10, kind: 'door', offset: 4500, width: 900, height: 2100, sill: 0, face: 'left' };
const model = { levels, walls: [wall], openings: [win, door], floors: [{ guid: 'F1', storey: 1, offset: 0, thickness: 250, x0: 0, x1: 6000 }, { guid: 'F2', storey: 2, offset: 0, thickness: 300, x0: 0, x1: 6000 }] };
const south = frameOf('elevation:south', { levels });   // looks north: x to the east
const north = frameOf('elevation:north', { levels });   // looks south: x to the west

let sent = [];
const spy = Object.fromEntries(Object.keys(OPS).map((k) => [k, (...a) => (k === 'setLengthGrow' ? (sent.push([k, ...a]), new Map()) : { op: k, args: a })]));
const ctx = { fmt: (mm) => String(Math.round(mm)), t: (k, v) => k + (v ? ':' + v.name : ''), run: (op, what) => sent.push([op.op, what, ...op.args]), from: 'center', grow: 'end', sizeName: (v) => v.Width + 'x' + v.Height, ops: spy };
const figs = (sel, view = south, m = model) => Object.fromEntries(elevFigures(sel, view, m, ctx).map((d) => [d.id, d]));
const apply = (d, mm) => { sent = []; d.apply(mm); return sent[0]; };
const is = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const check = (d, mm, want, m) => { const got = apply(d, mm); ok(is(got, want), m, JSON.stringify(got)); };

console.log('== window');
let F = figs({ opening: 'WIN' });
ok(near(F.sill.value, 900) && near(F.head.value, 2100) && near(F.width.value, 1200) && near(F.height.value, 1200), 'sill 900, head 2100, width and height 1200', JSON.stringify(Object.values(F).map((d) => [d.id, d.value])));
ok(near(F.fromstart.value, 2000) && near(F.fromend.value, 6000 - 3200), 'to both wall ends: 2000 and 2800', F.fromstart.value + ' ' + F.fromend.value);
ok(near(F.next.value, 4500 - 3200) && !F.prev, 'to the next opening: 1300, none on the other side');
ok(F.sill.a[1] === 0 && F.sill.b[1] === 900 && F.sill.a[0] === 2600, 'the sill figure stands under the window');
check(F.sill, 1050, ['changeOpening', 'opening', 'WIN', { sill: 1050 }], 'sill: the Sill field\'s change');
check(F.head, 2400, ['changeOpening', 'opening', 'WIN', { sill: 1200 }], 'head: the sill moves, the height stays');
check(F.width, 1500, ['changeOpening', 'opening', 'WIN', { width: 1500, sizeName: '1500x1200' }], 'width with its size name');
check(F.height, 1000, ['changeOpening', 'opening', 'WIN', { height: 1000, sizeName: '1200x1000' }], 'height with its size name');
check(F.fromstart, 500, ['changeOpening', 'opening', 'WIN', { offset: 500 }], 'from the start');
check(F.fromend, 500, ['changeOpening', 'opening', 'WIN', { offset: 6000 - 500 - 1200 }], 'from the end');
check(F.next, 100, ['changeOpening', 'opening', 'WIN', { offset: 4500 - 100 - 1200 }], 'to the next opening');
// seen from the other side, the start is on the right and the values do not change
F = figs({ opening: 'WIN' }, north);
ok(near(F.fromstart.value, 2000) && F.fromstart.a[0] > F.fromend.a[0], 'from the north the start end is drawn on the right');

console.log('== door');
F = figs({ opening: 'DOOR' });
ok(!F.sill && F.head.apply === null && near(F.head.value, 2100), 'a door: no sill figure; its head only reads');
ok(near(F.prev.value, 1300) && !F.next, 'to the window before it');
check(F.prev, 200, ['changeOpening', 'opening', 'DOOR', { offset: 3400 }], 'moves the door, not the window');

console.log('== wall');
F = figs({ wall: 'W' });
ok(near(F.height.value, 3000) && near(F.length.value, 6000) && F.baseoffset.value === 0, 'height 3000, length 6000, base offset 0');
ok(F.toplevel.text === 'tag.top:Level 2' && F.toplevel.apply === null && F.baselevel.text === 'tag.base:Level 1', 'base and top level are named, not typed');
check(F.height, 2800, ['changeWall', 'wall', 'W', { topOffset: -200 }], 'a wall that runs to a level keeps it and takes an offset');
check(F.baseoffset, 100, ['changeWall', 'wall', 'W', { baseOffset: 100 }], 'base offset');
const loose = { ...model, walls: [{ ...wall, topLevel: null }] };
check(figs({ wall: 'W' }, south, loose).height, 2800, ['changeWall', 'wall', 'W', { height: 2800 }], 'a wall of its own height takes the height');
sent = []; F.length.apply(7000);
ok(sent[0][0] === 'changeWallsBy' && sent[0][2] === 'W', 'length: changeWallsBy');
sent[0][3]([wall]);
ok(is(sent[1].slice(2), ['W', 7000, 'center', 'end']), 'with the Properties choices (measured from, which side moves)', JSON.stringify(sent[1]));

console.log('== not square to the view; end-on');
const skew = { ...model, walls: [{ ...wall, b: [6000, 400] }] };
F = figs({ opening: 'WIN' }, south, skew);
ok(!F.width && !F.fromstart && !F.next && F.sill && F.height, 'over a degree off: heights only');
F = figs({ wall: 'W' }, south, skew);
ok(F.height && !F.length, 'no length figure either');
ok(figs({ wall: 'W' }, south, { ...model, walls: [{ ...wall, b: [6000, 60] }] }).length, 'within a degree: lengths show');
F = figs({ cross: 'W' }, frameOf('elevation:west', { levels }));
ok(F.height && !F.length, 'a wall seen end-on: its heights');

console.log('== wall opening (a hole)');
const holed = { ...model, openings: [], walls: [{ ...wall, holes: [{ guid: 'H', offset: 1000, width: 800, height: 900, sill: 1000 }] }] };
F = figs({ hole: 'H' }, south, holed);
ok(near(F.sill.value, 1000) && near(F.fromend.value, 6000 - 1800), 'sill and distances on the wall\'s own axis');
check(F.width, 900, ['changeWallOpening', 'opening', 'H', { width: 900 }], 'the wall opening\'s own change');

console.log('== floor and level');
F = figs({ floor: 'F1' });
ok(near(F.thickness.value, 250) && near(F.toabove.value, 3000), 'thickness, and 3000 to the floor above');
check(F.thickness, 200, ['changeDerived', 'floor', ['F1'], { thickness: 200 }], 'thickness');
check(F.toabove, 3100, ['changeDerived', 'floor', ['F2'], { offset: 100 }], 'to the floor above: the floor above takes an offset');
F = figs({ level: 'L2' });
ok(near(F.below.value, 3000) && near(F.above.value, 3200), 'a level line: 3000 below, 3200 above');
check(F.below, 2900, ['changeLevel', 'level', 'L2', { elevation: 2900, shiftAbove: true }], 'below moves this level');
check(F.above, 3000, ['changeLevel', 'level', 'L3', { elevation: 6000, shiftAbove: true }], 'above moves the upper one');
ok(elevFigures({ wall: 'gone' }, south, model, ctx).length === 0 && elevFigures(null, south, model, ctx).length === 0, 'nothing picked, nothing shown');


console.log('== MW.515 floor offset, column, beam');
F = figs({ floor: 'F2' });
ok(near(F.offset.value, 0) && F.offset.a[1] === 3000 && F.offset.b[1] === 3000, 'a floor\'s offset from its level: 0, between the level and its top');
check(F.offset, -200, ['changeDerived', 'floor', ['F2'], { offset: -200 }], 'a floor\'s offset typed: the Offset field\'s change');
const kmodel = { ...model, columns: [{ guid: 'C1', storey: 1, at: [1000, 0], width: 300, depth: 300, baseOffset: 100, h: 3000, topLevel: 'L2', topOffset: 0 }, { guid: 'C2', storey: 1, at: [4000, 0], width: 300, depth: 300, baseOffset: 0, h: 2800, topLevel: '', topOffset: 0 }],
  beams: [{ guid: 'B1', storey: 1, a: [1000, 0], b: [4000, 0], width: 200, depth: 400, top: 2900, topOffset: -100 }] };
F = figs({ column: 'C1' }, south, kmodel);
ok(near(F.height.value, 2900) && F.height.a[1] === 100 && F.height.b[1] === 3000, 'a column\'s height: base to top (2900)');
check(F.height, 2700, ['changeColumn', 'column', 'C1', { topOffset: -200 }], 'a column that runs to a level keeps it and takes an offset');
F = figs({ column: 'C2' }, south, kmodel);
check(F.height, 2500, ['changeColumn', 'column', 'C2', { height: 2500 }], 'a free column takes the height');
F = figs({ beam: 'B1' }, south, kmodel);
ok(near(F.beamtop.value, 2900), 'a beam\'s top above its level: 2900');
check(F.beamtop, 3000, ['changeBeam', 'beam', 'B1', { topOffset: 0 }], 'a beam: its top offset moves by the difference');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
