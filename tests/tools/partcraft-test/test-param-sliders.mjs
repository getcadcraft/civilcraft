#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-param-sliders.mjs — parameter sliders (0.14 MW.177; params.js): what a slider may hold, the stops for a step, a
 * typed list and nozzle widths, a new nozzle width, and the part file and script both ways (an older file unchanged).
 *   node tools/partcraft-test/test-param-sliders.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const PR = await import(DEV + 'params.js');
const P = await import(DEV + 'part.js');
const SC = await import(DEV + 'script.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);

// what a slider may hold
same(PR.cleanSlider({ min: 20, max: 80, step: 5 }), { min: 20, max: 80, step: 5 }, 'a range with a step');
same(PR.cleanSlider({ min: 0.4, max: 3.2, stops: 'nozzle', step: 9 }), { min: 0.4, max: 3.2, stops: 'nozzle' }, 'nozzle stops win over a step');
same(PR.cleanSlider({ min: 0, max: 10, stops: [7, 2, 2] }), { min: 0, max: 10, stops: [2, 7] }, 'a typed list is sorted, without doubles');
same(PR.cleanSlider({ min: 1, max: 2, extra: 'x' }), { min: 1, max: 2 }, 'unknown keys are left out');
for (const [bad, why] of [[null, 'nothing'], [{ min: 2, max: 2 }, 'min = max'], [{ min: 3, max: 2 }, 'min > max'], [{ min: '1', max: 2 }, 'text'], [{ min: 0, max: Infinity }, 'not finite'], [{ min: -1e308, max: 1e308 }, 'a range wider than a number'],
  [{ min: 0, max: 1, step: 0 }, 'step 0'], [{ min: 0, max: 1, step: -1 }, 'step < 0'], [{ min: 0, max: 1e6, step: 1e-6 }, 'too many positions'], [{ min: 0, max: 1, stops: [] }, 'empty list'], [{ min: 0, max: 1, stops: [2] }, 'stop outside'],
  [{ min: 0, max: 100, stops: Array.from({ length: 51 }, (_, i) => i) }, '51 stops'], [{ min: 0, max: 1, stops: 'x' }, 'unknown kind']]) ok(PR.cleanSlider(bad) === null, 'refused: ' + why);
ok(PR.cleanSlider({ min: 0, max: 100, stops: Array.from({ length: 50 }, (_, i) => i) }).stops.length === 50, '50 stops are allowed');

// the three kinds of stops
const v = (slider) => ({ name: 'w', expr: '1.2', slider });
same(PR.sliderStops(v({ min: 20, max: 80, step: 5 })), [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80], 'every step from min');
same(PR.sliderStops(v({ min: 0, max: 1, step: 0.1 })), [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], 'no floating-point tails');
same(PR.sliderStops(v({ min: 0, max: 10, step: 4 })), [0, 4, 8], 'the last step that fits');
same(PR.sliderStops(v({ min: 0, max: 10, stops: [1, 9] })), [1, 9], 'the typed list');
same(PR.sliderStops(v({ min: 0.4, max: 3.2, stops: 'nozzle' }), {}), [0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2], 'nozzle stops at 0.4 when the part says nothing');
same(PR.sliderStops(v({ min: 0.4, max: 3.2, stops: 'nozzle' }), { nozzle: 0.6 }), [0.6, 1.2, 1.8, 2.4, 3], 'nozzle stops at 0.6');
same(PR.sliderStops(v({ min: 0.5, max: 0.7, stops: 'nozzle' }), {}), [], 'no multiple in the range');
same(PR.sliderStops(v(undefined)), [], 'no slider, no stops');
ok(PR.sliderStops(v({ min: 0, max: 1 })).length === 101 && PR.plainStep(0, 1) === 0.01 && PR.plainStep(20, 80) === 0.5, 'neither: about a hundredth of the range');
ok(PR.nearestStop([0.4, 0.8, 1.2], 1.3) === 2 && PR.nearestStop([1, 2], 1.5) === 0 && PR.nearestStop([], 1) === -1 && !PR.onStop([0.4, 0.8, 1.2], 1.3) && PR.onStop([0.4, 0.8, 1.2], 1.2), 'the nearest stop');
ok(PR.nozzleOf({ nozzle: 0.25 }) === 0.25 && PR.nozzleOf({ nozzle: 5 }) === 0.4 && PR.nozzleOf(null) === 0.4, 'the nozzle width of a part');

// a nozzle change moves the values on nozzle stops only
const p = PR.readParams({ vars: [{ name: 'wall', expr: '1.6', slider: { min: 0.4, max: 3.2, stops: 'nozzle' } }, { name: 'width', expr: '40', slider: { min: 20, max: 80, step: 5 } }, { name: 'f', expr: 'wall * 2', slider: { min: 0.4, max: 8, stops: 'nozzle' } }] });
same(PR.snapToNozzle(p, { nozzle: 0.6 }), [{ name: 'wall', from: 1.6, to: 1.8 }], 'wall moves to the nearest stop');
same(p.vars.map((x) => x.expr), ['1.8', '40', 'wall * 2'], 'the others stay');

// set, formula and back, rename
ok(PR.setVar(p, 'width', 'wall * 30').ok && p.vars[1].slider && !PR.isDriving(p.vars[1]) && PR.setVar(p, 'width', '40').ok && p.vars[1].slider.step === 5, 'a formula keeps the slider for later');
ok(PR.setVar(p, 'w2', '40', { rename: 'width' }).ok && p.vars[1].slider.step === 5, 'renaming keeps it');
ok(PR.setVar(p, 'w2', '40', { slider: null }).ok && !('slider' in p.vars[1]), 'null removes it');
ok(PR.setVar(p, 'w2', '40', { slider: { min: 5, max: 1 } }).ok && !('slider' in p.vars[1]), 'a wrong one is not kept');

// the part file and the script
const part = P.newPart('Clip');
part.params = PR.readParams({ vars: [{ name: 'wall', expr: '1.2' }, { name: 'width', expr: '40' }] });
const plain = P.toJSON(part);
ok(!/"slider"|"nozzle"/.test(plain) && P.toJSON(P.readPart(plain)) === plain && !/#@slider|#@nozzle/.test(SC.partToScript(part).text), 'a part without sliders is read and written as before');
part.nozzle = 0.6;
part.params.vars[0].slider = { min: 0.4, max: 3.2, stops: 'nozzle' };
part.params.vars[1].slider = { min: 20, max: 80, step: 5 };
const back = P.readPart(P.toJSON(part));
ok(back.nozzle === 0.6, 'the nozzle is saved');
same(back.params.vars, part.params.vars, 'the sliders are saved');
ok(P.fileVersion(back) === P.fileVersion(P.readPart(plain)), 'no new file version');
const j = JSON.parse(P.toJSON(part)); j.nozzle = 9; j.params.vars[1].slider = { min: 9, max: 1 };
const bad = P.readPart(JSON.stringify(j));
ok(!('nozzle' in bad) && !('slider' in bad.params.vars[1]) && bad.params.vars[1].expr === '40' && bad.params.vars[0].slider, 'a wrong nozzle or slider is dropped, the parameter kept');
const script = SC.partToScript(part).text;
const s = SC.scriptToPart(script).part;
ok(s.nozzle === 0.6, 'the script carries the nozzle');
same(s.params.vars, part.params.vars, 'the script carries the sliders');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
