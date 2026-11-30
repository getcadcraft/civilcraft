#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * track-test.mjs — BimCraft's object snap tracking logic (bim-track.js, 0.12, suggestion #1976), in Node: rays through acquired
 * points, where two cross, a line from the last point drawn, the rest timer that acquires and drops points, typed lengths.
 *   node tools/bimcraft-test/track-test.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { trackAt, makeTracker, TRACK_FROM } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/bim-track.js')).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const nearP = (p, x, y, e = 1e-6) => p && near(p[0], x, e) && near(p[1], y, e);

console.log('== trackAt');
const acq = [[0, 0], [5000, 3000]];
let h = trackAt(acq, [4990, 40], { tol: 100 });
ok(h && h.kind === 'two' && nearP(h.p, 5000, 0), 'where the horizontal from (0, 0) meets the vertical from (5000, 3000)', h);
h = trackAt(acq, [2000, 3050], { tol: 100 });
ok(h && h.kind === 'one' && nearP(h.p, 2000, 3000) && near(h.d, 3000) && nearP(h.from, 5000, 3000) && near(h.ang, Math.PI), 'one line: level with (5000, 3000), 3000 to its left', h);
ok(trackAt(acq, [2000, 1500], { tol: 100 }) === null, 'off every line: nothing');
h = trackAt([[0, 0]], [3000, 4020], { tol: 100, base: [3000, 6000] });
ok(h === null, 'on the line down from the last point alone: nothing (that is the angle step\'s job)', h);
h = trackAt([[0, 0]], [2980, 30], { tol: 100, base: [3000, 6000] });
ok(h && h.kind === 'two' && nearP(h.p, 3000, 0), 'a line down from the last point drawn crosses the acquired point\'s horizontal', h);
ok(trackAt([], [0, 0], { tol: 100 }) === null && trackAt(null, [0, 0]) === null, 'nothing acquired: nothing');
ok(TRACK_FROM.includes('end') && TRACK_FROM.includes('mid') && !TRACK_FROM.includes('free'), 'ends and middles can be acquired, a free point cannot');

console.log('== makeTracker: rest to acquire, rest again to drop');
const timers = [];
const timer = { set: (f) => { timers.push(f); return timers.length; }, clear: (i) => { timers[i - 1] = null; } };
const fire = () => { const f = timers.filter(Boolean); timers.length = 0; for (const x of f) x(); };
let redraws = 0;
const T = makeTracker({ on: true, timer, redraw: () => redraws++ });
const endSnap = { p: [5000, 3000], kind: 'end' };
ok(T.snap([5005, 2995], endSnap, { tol: 100 }) === endSnap, 'a snap point is returned as it is');
T.snap([5004, 2996], endSnap, { tol: 100 });
ok(timers.filter(Boolean).length === 1, 'resting on the same point keeps one timer');
fire();
ok(T.acquired.length === 1 && nearP(T.acquired[0], 5000, 3000) && redraws === 1, 'after the rest the point is acquired and the plan redrawn', T.acquired);
const free = { p: [2000, 3050], kind: 'angle' };
let r = T.snap([2000, 3050], free, { tol: 100, from: null });
ok(r.kind === 'track' && nearP(r.p, 2000, 3000), 'the pointer is pulled onto the tracking line', r);
ok(nearP(T.along(1200), 3800, 3000), 'a typed 1200 goes along the line from the acquired point (toward the pointer)', T.along(1200));
r = T.snap([2000, 3050], free, { tol: 100, shift: true });
ok(r === free && T.along(100) === null, 'Shift (square from the last point) wins over tracking');
r = T.snap([2000, 1000], free, { tol: 100 });
ok(r === free && T.hit === null, 'off the lines the snap is as before');
T.snap([5000, 3000], endSnap, { tol: 100 }); fire();
ok(T.acquired.length === 0, 'resting on it again drops it');
for (let i = 0; i < 9; i++) { T.snap([i * 1000, 0], { p: [i * 1000, 0], kind: 'end' }, { tol: 100 }); fire(); }
ok(T.acquired.length === 7 && nearP(T.acquired[0], 2000, 0), 'up to 7 points: the oldest goes first', T.acquired);
T.snap([1, 1], { p: [0, 0], kind: 'end' }, { tol: 100 });
T.snap([500, 500], { p: [500, 500], kind: 'free' }, { tol: 100 });
ok(timers.filter(Boolean).length === 0, 'moving off a snap point before the rest acquires nothing');
T.clear();
ok(T.acquired.length === 0 && T.hit === null, 'clear() (the tool changed) forgets them');
T.set(false);
T.snap([0, 0], endSnap, { tol: 100 });
ok(timers.filter(Boolean).length === 0 && T.snap([1, 1], free) === free, 'off: nothing is acquired or tracked');

console.log('== overlay');
const T2 = makeTracker({ on: true, timer });
T2.snap([0, 0], { p: [0, 0], kind: 'mid' }, { tol: 100 }); fire();
T2.snap([3000, 40], { p: [3000, 40], kind: 'free' }, { tol: 100 });
const o = { dashed: [], symbols: [], hud: { p: [3000, 0], text: '3000' } };
T2.overlay(o, (px) => px * 10, (v) => String(Math.round(v)), (d, a) => `Track: ${d} < ${a}°`);
ok(o.symbols.length === 1 && o.dashed.length === 1 && o.dashed[0][0] === 0 && o.dashed[0][2] > 3000, 'a cross on the acquired point and a dotted line through the pointer and past it', o);
ok(o.hud.text === '3000\nTrack: 3000 < 0°', 'the tracking distance is added under the wall length', o.hud.text);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
