/* SPDX-License-Identifier: Apache-2.0 */
/**
 * nudge-test.mjs — the arrow keys' direction maths and undo-step sums (MW.651, nudge.js), DOM-free:
 *   node tools/bimcraft-test/nudge-test.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const N = await import(path.join(APP, 'nudge.js'));
const { turnPt } = await import(path.join(APP, 'plan-turn.js'));
let bad = 0;
const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
const is = (a, b) => !!a && Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const PAGE = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] };

for (const k of KEYS) ok(is(N.planStep(k, 0, 10), PAGE[k]), 'plan, not turned: ' + k);
for (const T of [30, 90, 180, -90, 137.5]) ok(KEYS.every((k) => is(turnPt(N.planStep(k, T, 10), T), PAGE[k])), 'plan turned ' + T + ': every arrow goes its way on the page');
ok(is(N.planStep('ArrowRight', 30, 10), [10 * Math.cos(Math.PI / 6), -5]), 'turned 30: right is 8.66, -5 in the plan');
ok(N.planStep('a', 0, 10) === null, 'another key is nothing');

// 3D: the camera's right on the ground → the nearer level axis; up is a quarter turn from it
const G = (k, right, below = false, M = null) => N.groundStep(k, right, below, 10, M);
ok(KEYS.every((k) => is(G(k, [1, 0]), PAGE[k])), '3D, looking along +Y: the arrows are the plan axes');
ok(is(G('ArrowRight', [0.3, 0.95]), [0, 10]) && is(G('ArrowUp', [0.3, 0.95]), [-10, 0]), '3D, camera turned: right is +Y, up is -X');
ok(is(G('ArrowRight', [-0.9, -0.4]), [-10, 0]) && is(G('ArrowUp', [-0.9, -0.4]), [0, -10]), '3D, from the other side');
ok(is(G('ArrowUp', [1, 0], true), [0, -10]) && is(G('ArrowRight', [1, 0], true), [10, 0]), '3D from underneath: up goes the other way, right stays');
const c = Math.cos(Math.PI / 4 + 0.2), s = Math.sin(Math.PI / 4 + 0.2);   // a level turned 56.5 degrees in the model
const M = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
ok(is(G('ArrowRight', [1, 0], false, M), [0, -10]), '3D, a turned level: its own axis nearest the screen');

// the undo step: the presses of one burst add up, redo applies the sum
const burst = { key: 'nudge:1', done: [0, 0] }, applied = [], ed = { changes: [], undone: [] };
const make = (v) => () => { applied.push(v); return {}; };
const press = (step) => {
  const run = N.nudgeRun(burst, step, make);
  run(ed);
  const last = ed.changes[ed.changes.length - 1];
  if (last && last.coalesce === burst.key) last.run = run; else ed.changes.push({ kind: 'model', coalesce: burst.key, run });
};
for (let i = 0; i < 5; i++) press([10, 0]);
press([0, 100]);
ok(ed.changes.length === 1 && applied.length === 6 && is(applied[5], [0, 100]), 'each press moves by its own step');
ed.changes[0].run(ed);
ok(is(applied[6], [50, 100]), 'redo moves by everything the burst moved', String(applied[6]));
ed.changes.push({ kind: 'model' });   // something else came between: the next press is a step of its own
const run = N.nudgeRun(burst, [10, 0], make); run(ed); run(ed);
ok(is(applied[applied.length - 1], [10, 0]), 'after another change, redo holds only the new press');

ok(N.okStep(10) && N.okStep(0.1) && !N.okStep(0) && !N.okStep(-5) && !N.okStep(NaN) && !N.okStep(20000), 'the step is between 0.1 mm and 10 m');
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
