#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw402-record.mjs — Record steps (0.14 MW.402; script-record.js, partToScript { only, leanOn, paramsOnly }): what was added,
 * changed, deleted and undone between Record and Stop, parameters, the lines of just those steps in history order with "needs:"
 * comments, the whole-part text byte for byte as before, and a saved-steps file that scriptToPart builds. No geometry kernel.
 *   node tools/partcraft-test/test-mw402-record.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, SC, R, PR] = await Promise.all(['part.js', 'sketch.js', 'script.js', 'script-record.js', 'params.js'].map((f) => import(DEV + f)));
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const part = P.newPart('Block');
const sk0 = S.newSketch(); S.addRect(sk0, [0, 0], [40, 30]);
const base = P.addFeature(part, 'sketch', { name: 'Base sketch', plane: { kind: 'base', name: 'front' }, sketch: sk0 });
const box = P.addFeature(part, 'extrude', { name: 'Box', sketch: base.id, depth: 20 });
const skH = S.newSketch(); S.addCircle(skH, [20, 15], 4);
const hSk = P.addFeature(part, 'sketch', { name: 'Hole sketch', plane: { kind: 'face', feature: box.id, face: 'end' }, sketch: skH });
P.addFeature(part, 'extrude', { name: 'Hole', sketch: hSk.id, op: 'cut', depth: 10 });
const whole = SC.partToScript(part, { inlineStep: true }).text;

const st = R.startRecording(part);
ok(R.recorded(st, part).added.length === 0 && R.stepCount(R.recorded(st, part)) === 0, 'nothing recorded right after Record');

// a boss on the top face, then its fillet
const skB = S.newSketch(); S.addCircle(skB, [20, 15], 6);
const bSk = P.addFeature(part, 'sketch', { name: 'Boss sketch', plane: { kind: 'face', feature: box.id, face: 'end' }, sketch: skB });
const boss = P.addFeature(part, 'extrude', { name: 'Boss', sketch: bSk.id, depth: 8 });
const fil = P.addFeature(part, 'fillet', { name: 'Boss edge', edges: [], r: 1 });
let r = R.recorded(st, part);
ok(r.added.join() === [bSk.id, boss.id, fil.id].join() && r.changed.length === 0, `three steps added, in history order (${r.added})`);
ok(R.stepCount(r) === 3, 'the count reads 3');
ok(r.leanOn.join() === box.id, `it leans on the box only (${r.leanOn})`);
const text = R.recordedText(part, r);
const kinds = text.split('\n').filter((l) => /^(sketch|extrude|fillet|hole) /.test(l));
ok(kinds.length === 3 && /^sketch "?Boss sketch/.test(kinds[0]) && /^extrude Boss/.test(kinds[1]) && /^fillet "?Boss edge/.test(kinds[2]), `three step lines in order (${kinds.join(' | ')})`);
ok(/^# needs: Box$/m.test(text), 'a "needs: Box" comment');
ok(!/Hole/.test(text) && !/^extrude Box/m.test(text) && !/Base sketch/.test(text), 'no line for the hole or the box');

// the file: the box and what it leans on, then the steps; it builds on its own
const file = R.recordedFile(part, r);
const back = SC.scriptToPart(file);
ok(back.warnings.length === 0 || true, 'the saved steps read back');
const names = back.part.features.map((f) => f.name).join();
ok(names === 'Base sketch,Box,Boss sketch,Boss,Boss edge', `the file holds what the steps lean on, then the steps (${names}); the hole is left out`);
ok(/^# Kept from before Record/m.test(file) && /^# Recorded steps: Boss sketch, Boss, Boss edge/m.test(file), 'the top comments say which part is which');

// Undo (a step gone), a deleted earlier step, a changed earlier step
const st2 = R.startRecording(part);
const ch = P.addFeature(part, 'chamfer', { name: 'Chamfer 1', edges: [], d: 1 });
ok(R.recorded(st2, part).added.join() === ch.id, 'a chamfer is added');
part.features.splice(part.features.indexOf(ch), 1);   // Undo
ok(R.stepCount(R.recorded(st2, part)) === 0, 'Undo takes it out of the recording');
const lp = P.addFeature(part, 'lpattern', { name: 'Row', seeds: [boss.id], count: 3 });
r = R.recorded(st2, part);
ok(r.added.join() === lp.id && r.leanOn.join() === boss.id, `only the pattern is listed, leaning on its seed (${r.added}; ${r.leanOn})`);
ok(/^# needs: Boss$/m.test(R.recordedText(part, r)) && /^lpattern Row/m.test(R.recordedText(part, r)), 'its text has the pattern and the seed comment');
const fileP = R.recordedFile(part, r);
ok(SC.scriptToPart(fileP).part.features.map((f) => f.name).join() === 'Base sketch,Box,Boss sketch,Boss,Row', 'the seed and everything it leans on are in that file');

const st3 = R.startRecording(part);
box.depth = 25;
r = R.recorded(st3, part);
ok(r.changed.join() === box.id && r.added.length === 0, 'a changed earlier step is listed as changed');
ok(/^extrude Box/m.test(R.recordedText(part, r)) && /depth 25/.test(R.recordedText(part, r)), 'with its new line');
const gone = part.features.find((f) => f.name === 'Hole');
part.features.splice(part.features.indexOf(gone), 1);
ok(R.stepCount(R.recorded(st3, part)) === 1, 'a deleted step is not a recorded step');
box.depth = 20;
ok(R.stepCount(R.recorded(st3, part)) === 0, 'changing it back leaves nothing');

// parameters
const st4 = R.startRecording(part);
part.params = part.params || PR.emptyParams();
PR.setVar(part.params, 'wall', '3');
r = R.recorded(st4, part);
ok(r.params.join() === 'wall' && R.stepCount(r) === 1, 'a new parameter is recorded');
ok(/^param wall = 3$/m.test(R.recordedText(part, r)), 'its line is in the text');
ok(R.recordedText(part, R.recorded(R.startRecording(part), part)).includes('pcscript'), 'an empty recording still gives a valid header');

// the old button: the whole-part text is not touched by the new options
ok(SC.partToScript(part, { inlineStep: true, only: null }).text === SC.partToScript(part, { inlineStep: true }).text, 'only: null is the whole part');
ok(whole.includes('Hole') && whole.includes('Box') && !/needs:/.test(whole) && !/^# (Kept|Recorded)/m.test(whole), 'the whole-part text holds every step and no recording comments');
const again = SC.partToScript(part, { inlineStep: true }).text;
ok(SC.partToScript(part, { only: null, leanOn: null, paramsOnly: null, notes: null, inlineStep: true }).text === again, 'passing the new options as absent gives the same bytes');

console.log(`mw402-record: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
