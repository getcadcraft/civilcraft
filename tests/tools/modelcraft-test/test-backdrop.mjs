#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node test, no browser
/** test-backdrop.mjs — 0.16 ORS4.44: the arithmetic of the background picture (render/backdrop-math.js). */
import { coverRect, composeInto, STRENGTH_DEFAULT } from '../../public_html/assets/apps/modelcraft/dev/render/backdrop-math.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
// cover: a wide picture into a square crops the sides, centered; a tall one crops top and bottom
let r = coverRect(400, 200, 100, 100); ok(near(r.sw, 200) && near(r.sh, 200) && near(r.sx, 100) && near(r.sy, 0), 'wide into square');
r = coverRect(200, 400, 100, 100); ok(near(r.sw, 200) && near(r.sh, 200) && near(r.sx, 0) && near(r.sy, 100), 'tall into square');
r = coverRect(300, 200, 150, 100); ok(near(r.sw, 300) && near(r.sh, 200) && r.sx === 0 && r.sy === 0, 'same shape: all of it');
r = coverRect(0, 0, 10, 10); ok(r.sw === 0, 'empty picture');
// the pixel mix: model pixel keeps the render, empty pixel is the picture, shadow darkens the picture by strength
const pic = new Uint8ClampedArray([10, 20, 30, 255, 10, 20, 30, 255, 10, 20, 30, 255, 10, 20, 30, 255]);
const back = new Uint8ClampedArray([200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255]);
const m = [1, 0, 0, 0.5], s = [0, 0, 1, 0];
const o = composeInto(pic, back, m, s, 0.6);
ok(o[0] === 10 && o[1] === 20 && o[2] === 30 && o[3] === 255, 'model pixel = the render');
ok(o[4] === 200 && o[5] === 100 && o[6] === 50, 'empty pixel = the picture');
ok(Math.abs(o[8] - 200 * 0.4) <= 1 && Math.abs(o[9] - 100 * 0.4) <= 1 && Math.abs(o[10] - 50 * 0.4) <= 1, 'full shadow at 60 percent = 40 percent of the picture');
ok(Math.abs(o[12] - (0.5 * 10 + 0.5 * 200)) <= 1, 'half-covered edge pixel is half and half');
ok(composeInto(pic, back, [0, 0, 0, 0], null, 0.6)[0] === 200, 'no shadow plane = the picture as it is');
ok(composeInto(pic, back, [0, 0, 0, 0], [1, 1, 1, 1], 2)[0] === 0 && composeInto(pic, back, [0, 0, 0, 0], [1, 1, 1, 1], -3)[0] === 200, 'strength is held to 0..1');
ok(STRENGTH_DEFAULT === 0.6, 'default strength');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
