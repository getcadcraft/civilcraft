#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
// time-limit: 30
/**
 * near-touch-1107-test.mjs — FX.1107: a partition that ends exactly on a curved wall closes its room. The wall's outline is a polygon of chords, a
 * few millimetres inside its true circle; the partition's end is cut on the circle, so its corners stood a hair off the outline and the loop did
 * not close (16 radial partitions on a ring: 1 room, not 17). model-rooms.js now welds such a corner to the nearest point of the other outline.
 *   node tools/bimcraft-test/near-touch-1107-test.mjs        (DOM-free, a second or two)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { wallOutlines } = await import(pathToFileURL(path.join(APP, 'model-walls.js')).href);
const { planLoops } = await import(pathToFileURL(path.join(APP, 'model-rooms.js')).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
const ring = (R, t, k, nm) => Array.from({ length: k }, (_, i) => { const a0 = 2 * Math.PI * i / k, a1 = 2 * Math.PI * (i + 1) / k; return { key: nm + i, a: [R * Math.cos(a0), R * Math.sin(a0)], b: [R * Math.cos(a1), R * Math.sin(a1)], t, bulge: Math.tan(Math.PI * 2 / k / 4) }; });
const spokes = (r0, r1, n = 16, t = 100) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * (i + .37) / n; return { key: 'p' + i, a: [r0 * Math.cos(a), r0 * Math.sin(a)], b: [r1 * Math.cos(a), r1 * Math.sin(a)], t, bulge: 0 }; });
const rooms = (walls, opt) => planLoops([...wallOutlines(walls).values()], opt).rooms.length;

console.log('== a ring of two semicircles (inner, 100 thick) and four quadrants (outer, 300 thick), 16 partitions between them');
for (const [r0, r1, what] of [[9900, 13900, 'crossing the inner ring (always worked)'], [9950, 13950, 'ending on the inner face'], [10000, 14000, 'ending on the centre line'], [10050, 14050, 'ending on the outer face'], [10000, 13900, 'ending on the centre line, 100 short of the outer centre line']]) {
  const walls = [...ring(10000, 100, 2, 'in'), ...ring(14000, 300, 4, 'out'), ...spokes(r0, r1)];
  ok(rooms(walls) === 17, what + ': 16 wedges and the disc', rooms(walls));
}
{
  const walls = [...ring(10000, 100, 2, 'in'), ...ring(14000, 300, 4, 'out'), ...spokes(10000, 14000)];
  ok(rooms(walls, { near: false }) < 17, 'with the weld off (near: false) the old result: the rooms do not close', rooms(walls, { near: false }));
}
console.log('== it does not close what is really open');
{
  const walls = [...ring(10000, 100, 2, 'in'), ...ring(14000, 300, 4, 'out'), ...spokes(9700, 13700)];
  ok(rooms(walls) === 2, 'partitions 150 mm short of the outer ring leave the ring-shaped room open (2 rooms: the disc and the ring)', rooms(walls));
  const straight = [{ key: 'a', a: [0, 0], b: [6000, 0], t: 200, bulge: 0 }, { key: 'b', a: [6000, 0], b: [6000, 4000], t: 200, bulge: 0 }, { key: 'c', a: [6000, 4000], b: [0, 4000], t: 200, bulge: 0 }, { key: 'd', a: [0, 4000], b: [0, 0], t: 200, bulge: 0 }, { key: 'e', a: [3000, 100], b: [3000, 3800], t: 100, bulge: 0 }];
  ok(rooms(straight) === 1, 'a partition 200 mm short of a straight wall closes nothing (one room)', rooms(straight));
  const tee = [...straight.slice(0, 4), { key: 'e', a: [3000, 0], b: [3000, 4000], t: 100, bulge: 0 }];
  ok(rooms(tee) === 2 && rooms(tee, { near: false }) === 2, 'a partition that reaches the wall makes two rooms, as before', rooms(tee));
}
console.log('== a bigger ring');
{
  const walls = [...ring(25000, 300, 2, 'in'), ...ring(40000, 300, 4, 'out'), ...spokes(25000, 40000)];
  ok(rooms(walls) === 17, 'radius 25 m and 40 m: 17 rooms', rooms(walls));
}
console.log(`\nnear-touch-1107: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
