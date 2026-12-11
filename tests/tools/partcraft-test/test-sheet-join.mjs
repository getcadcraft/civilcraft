#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-sheet-join.mjs — Join by bend geometry (0.14 MW.484 lane 1; sheet-join.js), exact numbers worked by hand. DOM-free, light.
 *   node tools/partcraft-test/test-sheet-join.mjs [--verbose] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { joinByBend } = await import(DEV + 'sheet-join.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const S = Math.SQRT1_2, sheet = { t: 2, r: 2, k: 0.44, table: null };
const z = [0, 0, 1];
const flat1 = (o = {}) => ({ p: [0, 0, 0], dir: [1, 0, 0], nB: [0, -1, 0], edge: z, t: 2, ...o });
// wall 2: its edge at p, growing along dir; nB away from the bend's centre
const wall2 = (p, dir, nB, o = {}) => ({ p, dir, nB, edge: z, t: 2, ...o });
const run = (a, b, s = sheet) => joinByBend(a, b, s);

console.log('\n== 90°, a gap to bridge (both walls extend)');
let j = run(flat1(), wall2([20, 5, 0], [0, -1, 0], [1, 0, 0]));
ok(j.ok && near(j.angle, 90), '90° found');
ok(near(j.setback, 2) && j.up, 'A inside, setback = r·tan45 = 2');
ok(near(j.walls[0].change, 18) && near(j.walls[1].change, 3), 'extend 18 and 3 (X at 20 / 5 away, minus 2)');
ok(near(j.tangents[0][0], 18) && near(j.tangents[1][1], 2), 'tangent points (18,0) and (20,2)');
ok(near(j.flat, Math.PI / 2 * (2 + 0.44 * 2)) && near(j.flat, 4.523893421169302, 1e-9), 'bend allowance 4.5239 (hand: π/2·2.88)');
ok(near(j.rA, 2) && near(j.rB, 4), 'inner 2, outer 4');

console.log('\n== 90°, walls overlap past the corner (trim)');
j = run(flat1({ len: 10 }), wall2([1, 5, 0], [0, -1, 0], [1, 0, 0], { len: 10 }));
ok(j.ok && near(j.walls[0].change, -1) && near(j.walls[1].change, 3), 'trim 1 off wall 1, extend 3 on wall 2');
j = run(flat1({ len: 10 }), wall2([20, -1, 0], [0, -1, 0], [1, 0, 0], { len: 10 }));
ok(j.ok && near(j.walls[1].change, -3) && near(j.walls[0].change, 18), 'trim 3 off wall 2');
ok(!run(flat1({ len: 0.5 }), wall2([1, 5, 0], [0, -1, 0], [1, 0, 0])).ok && run(flat1({ len: 0.5 }), wall2([1, 5, 0], [0, -1, 0], [1, 0, 0])).code === 'too_short', 'wall too short for the bend: refused');

console.log('\n== 45° and 135°');
j = run(flat1(), wall2([20, 5, 0], [-S, -S, 0], [S, -S, 0]));
ok(j.ok && near(j.angle, 45), '45° found');
const T45 = 2 * Math.tan(Math.PI / 8);
ok(near(j.setback, T45) && near(j.walls[0].change, 15 - T45, 1e-9) && near(j.walls[1].change, 5 / S * 1 - T45, 1e-9), '45°: setback 0.8284, wall 1 extends 14.1716, wall 2 7.0711 − 0.8284');
ok(near(j.flat, Math.PI / 4 * 2.88, 1e-9), '45° allowance 2.2619');
j = run(flat1(), wall2([20, 5, 0], [S, -S, 0], [S, S, 0]));
ok(j.ok && near(j.angle, 135), '135° found');
const T135 = 2 * Math.tan(3 * Math.PI / 8);
ok(near(j.setback, T135) && near(j.walls[0].change, 25 - T135, 1e-9), '135°: setback 4.8284, wall 1 extends 20.1716');

console.log('\n== outside radius and a bend that turns the other way');
j = run(flat1({ nB: [0, 1, 0] }), wall2([20, 5, 0], [0, -1, 0], [-1, 0, 0]));
ok(j.ok && !j.up && near(j.setback, 4) && near(j.rA, 4), 'A outside: setback (r + t)·tan45 = 4');
j = run(flat1(), wall2([20, -5, 0], [0, 1, 0], [-1, 0, 0]));   // turns right, A outside
ok(j.ok && near(j.angle, 90) && !j.up && near(j.walls[0].change, 16), 'a right turn: 90°, A outside, setback 4');

console.log('\n== refusals');
const code = (a, b, s) => { const x = run(a, b, s); return x.ok ? 'ok' : x.code; };
ok(code(flat1(), wall2([20, 5, 0], [0, -1, 0], [1, 0, 0], { edge: [0.1, 0, 1] })) === 'parallel_edges', 'edges not parallel');
ok(code(flat1(), wall2([20, 5, 0], [0, -1, 0], [1, 0, 0], { t: 3 })) === 'thickness', 'different thickness');
ok(code(flat1(), wall2([5, 5, 0], [-1, 0, 0], [0, 1, 0])) === 'parallel_walls', 'parallel walls');
ok(code(flat1(), wall2([20, 5, 0], [0, -1, 0], [-1, 0, 0])) === 'sides', 'thickness flips: refused');
ok(code(flat1(), wall2([0, 0, 0], [0, -1, 0], [1, 0, 0])) === 'touching', 'edges already touching');
ok(code(flat1(), wall2([20, 5, 0], [0, -1, 0.3], [1, 0, 0])) === 'section', 'a wall not square to the edges');
ok(code(flat1(), wall2([20, 5, 0], [0, -1, 0], [1, 0, 0]), { ...sheet, r: -1 }) === 'bad_radius', 'bad radius');
ok(near(run(flat1(), wall2([20, 5, 7], [0, -1, 0], [1, 0, 0])).tangents[1][2], 7), 'walls offset along the edge: tangent keeps its place');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
