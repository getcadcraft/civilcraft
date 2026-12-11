#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.320: sun-shadows.js — lengths, direction, union, footprint hole, sun down, southern place, lower roof as receiver.
import { sunAtLocal, shadowOf, inShadow } from '../../public_html/assets/apps/bimcraft/dev/sun-shadows.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e) => Math.abs(a - b) <= e;
const box = (x, y, w, d, z0, z1) => ({ poly: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z0, z1 });
const maxX = (r) => Math.max(...r.pieces.flat().map((p) => p[0])), minX = (r) => Math.min(...r.pieces.flat().map((p) => p[0]));
const maxY = (r) => Math.max(...r.pieces.flat().map((p) => p[1])), minY = (r) => Math.min(...r.pieces.flat().map((p) => p[1]));
const fakeSun = (altDeg, azDeg) => { const a = altDeg * Math.PI / 180, z = azDeg * Math.PI / 180; return { up: true, alt: altDeg, az: azDeg, dir: [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)] }; };
// 3 m box 1 x 1 m at 30 deg, sun in the west (az 270): shadow runs east by 3/tan30 = 5.196 m
let r = shadowOf([box(0, 0, 1000, 1000, 0, 3000)], fakeSun(30, 270));
ok(near(maxX(r) - 1000, 3000 / Math.tan(Math.PI / 6), 0.5), 'length east ' + (maxX(r) - 1000));
ok(near(minX(r), 0, 0.5) && near(minY(r), 0, 0.5) && near(maxY(r), 1000, 0.5), 'no spread sideways');
ok(inShadow(r, [3000, 500]) && !inShadow(r, [6500, 500]) && !inShadow(r, [-500, 500]), 'points east in, beyond and west out');
// sun in the south (az 180): shadow runs north
r = shadowOf([box(0, 0, 1000, 1000, 0, 3000)], fakeSun(45, 180));
ok(near(maxY(r), 1000 + 3000, 0.5) && near(minX(r), 0, 0.5), 'south sun, shadow north 3 m at 45');
// union of two boxes: a point in the gap that only the second casts
r = shadowOf([box(0, 0, 1000, 1000, 0, 3000), box(0, 3000, 1000, 1000, 0, 6000)], fakeSun(45, 270));
ok(inShadow(r, [3500, 500]) && !inShadow(r, [5000, 500]) && inShadow(r, [5000, 3500]) && !inShadow(r, [8000, 3500]), 'two boxes');
// footprint taken out
const foot = box(0, 0, 1000, 1000, 0, 3000).poly;
r = shadowOf([box(0, 0, 1000, 1000, 0, 3000)], fakeSun(45, 270), { holes: [foot] });
ok(!inShadow(r, [500, 500]) && inShadow(r, [2000, 500]), 'footprint is not shadow');
// sun down
let s = sunAtLocal({ lat: 47, lon: 8, tz: 2, north: [0, 1] }, '2026-06-21', 23 * 60);
ok(!s.up && s.status && s.status.sunrise > 200 && s.status.sunset > 1200, 'night: status has times');
r = shadowOf([box(0, 0, 1000, 1000, 0, 3000)], s);
ok(r.down && r.pieces.length === 0, 'no shadow when down');
// northern place, 21 June 15:00: shadow lies east, slightly north of east
s = sunAtLocal({ lat: 47, lon: 8, tz: 2, north: [0, 1] }, '2026-06-21', 15 * 60);
ok(s.up && s.az > 215 && s.az < 280 && s.dir[0] < 0, 'afternoon sun is in the west: az ' + s.az);
r = shadowOf([box(0, 0, 10000, 10000, 0, 6000)], s);
ok(maxX(r) > 10000 + 2000 && inShadow(r, [12000, 5000]), 'shadow east of the house');
// turned north: north points to model +X, so a noon sun (south) throws toward model -X
s = sunAtLocal({ lat: 47, lon: 8, tz: 2, north: [1, 0] }, '2026-06-21', 13 * 60 + 40);
ok(s.up && s.dir[0] < -0.2, 'turned north: noon sun toward -X ' + s.dir);
// southern place: noon sun in the north, shadow toward the south
s = sunAtLocal({ lat: -34, lon: 151, tz: 10, north: [0, 1] }, '2026-12-21', 12 * 60 + 15);
ok(s.up && s.dir[1] > 0.1, 'southern: sun north of the house');
r = shadowOf([box(0, 0, 1000, 1000, 0, 3000)], s);
ok(minY(r) < -500, 'southern: shadow toward the south');
// lower flat roof as receiver: a 6 m part beside a 3 m roof (level 3000), clipped to that roof
const roof = [[1000, 0], [9000, 0], [9000, 4000], [1000, 4000]];
r = shadowOf([box(0, 0, 1000, 4000, 0, 6000)], fakeSun(45, 270), { level: 3000, clip: roof });
ok(inShadow(r, [2500, 2000]) && !inShadow(r, [4500, 2000]) && !inShadow(r, [500, 2000]), 'higher part casts 3 m onto the lower roof');
ok(shadowOf([box(0, 0, 1000, 1000, 0, 3000)], fakeSun(45, 270), { level: 3000 }).pieces.length === 0, 'nothing above the receiver casts');
console.log(`sun-shadows: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
