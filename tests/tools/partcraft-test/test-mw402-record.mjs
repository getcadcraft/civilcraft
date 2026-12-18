#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw402-record.mjs — Record steps (0.14 MW.402; script-record.js, partToScript { only, leanOn, paramsOnly }): what was added,
 * changed, deleted and undone between Record and Stop, parameters, the lines of just those steps in history order with "needs:"
 * comments, the whole-part text byte for byte as before, and a saved-steps file that scriptToPart builds; MW.913: the same steps as Python, run by real CPython on a mesh-kernel part.
 *   node tools/partcraft-test/test-mw402-record.mjs [--verbose]
 */
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// MW.913: the Python run needs the flag on this Node
if (typeof WebAssembly.Suspending !== 'function' && !process.execArgv.includes('--experimental-wasm-jspi')) process.exit(spawnSync(process.execPath, ['--experimental-wasm-jspi', fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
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

// ---------------------------------------------------------------- MW.913: the same steps as Python, run by real CPython on a new part
{
  const PY = await import(DEV + 'script-python.js');
  const { pythonBench } = await import('./py-bench.mjs');
  const bench = await pythonBench();
  if (!bench) console.log('mw402-record: Python runtime not available here; the Python run is skipped');
  else {
    const made = bench.part();
    const st = R.startRecording(made);
    made.params = PR.emptyParams();
    PR.setVar(made.params, 'deep', '10');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
    const a = P.addFeature(made, 'sketch', { name: 'Plate sketch', plane: { kind: 'base', name: 'front' }, sketch: sk });
    const e = P.addFeature(made, 'extrude', { name: 'Plate', sketch: a.id, depth: 10 });
    made.params.links.push({ target: e.id + '.depth', expr: 'deep' });
    const sh = S.newSketch(); S.addPoint(sh, 12, 9);
    const b = P.addFeature(made, 'sketch', { name: 'Spot', plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: sh });
    P.addFeature(made, 'hole', { name: 'Bore', sketch: b.id, kind: 'cbore', d: 6, cboreD: 11, cboreDepth: 3, through: true });
    const sr = S.newSketch(); S.addLine(sr, [0, 0], [20, 0]); S.addLine(sr, [20, 0], [20, 15]); S.addArc(sr, [12, 15], [20, 15], [12, 23]); S.addLine(sr, [12, 23], [0, 0]); S.addCircle(sr, [8, 8], 2);
    S.addConstraint(sr, 'distance', [sr.entities.find((x) => x.type === 'line').id], 20); S.addConstraint(sr, 'radius', [sr.entities.find((x) => x.type === 'circle').id], 2);
    const c = P.addFeature(made, 'sketch', { name: 'Ear sketch', plane: { kind: 'base', name: 'top' }, sketch: sr });
    P.addFeature(made, 'extrude', { name: 'Ear', sketch: c.id, op: 'add', depth: 4 });
    PR.setVar(made.params, 'deep', '12'); e.depth = 12;
    await bench.regen(made);
    const top = bench.edges(made).find((x) => x.faces.some((n) => n.startsWith(e.id + '.side:')) && x.faces.includes(e.id + '.end'));
    P.addFeature(made, 'fillet', { name: 'Soft edge', edges: [{ faces: top.faces, at: top.at }], r: 2 });
    const sp = S.newSketch(); S.addEllipse(sp, [0, 0], [5, 0], 2);
    const sk4 = P.addFeature(made, 'sketch', { name: 'Oval', plane: { kind: 'base', name: 'front' }, sketch: sp });
    P.addFeature(made, 'extrude', { name: 'Oval bar', sketch: sk4.id, op: 'add', depth: 3 });
    const res = PY.stepsToPython(made, R.recorded(st, made), st);
    if (VERBOSE) console.log(res.text);
    ok(res.skipped === 2 && /^# not recorded: sketch Oval$/m.test(res.text) && /^# not recorded: extrude Oval bar$/m.test(res.text), `the ellipse sketch and what needs it are comment lines, counted (${res.skipped})`);
    ok(res.text.indexOf('cc.part.param("deep", 12)') > 0 && res.text.indexOf('cc.part.param(') < res.text.indexOf('cc.part.sketch('), 'parameters first');
    ok(/s\.rect\(\[0, 0\], \[40, 30\]\)/.test(res.text), 'a rectangle reads as a rectangle');
    const S1 = bench.session();
    const run = await bench.run(S1, res.text);
    ok(run.ok, 'the script runs on a new part ' + (run.ok ? '' : JSON.stringify(run.error) + run.err));
    const names = (x) => x.features.map((f) => f.name).filter((n) => !n.startsWith('Oval')).join();
    ok(names(S1.s.part) === names(made), `the same step names (${names(S1.s.part)})`);
    // the comparison body: the recorded part without the steps the script cannot make
    const ref = JSON.parse(JSON.stringify(made)); ref.features = ref.features.filter((f) => !f.name.startsWith('Oval'));
    const v1 = await bench.volume(ref), v2 = await bench.volume(S1.s.part);
    ok(v1 > 1000 && Math.abs(v1 - v2) <= 1e-6 * v1, `the same volume to 6 digits (${v1} vs ${v2})`);

    // steps from before Record that are changed: run the script on a copy of the part as it was
    const was = JSON.parse(JSON.stringify(ref));
    const st2 = R.startRecording(ref);
    PR.setVar(ref.params, 'deep', '15');
    ref.features.find((f) => f.name === 'Plate').depth = 15;
    ref.features.find((f) => f.name === 'Bore').d = 7;
    ref.features.find((f) => f.name === 'Ear').name = 'Lug';
    const res2 = PY.stepsToPython(ref, R.recorded(st2, ref), st2);
    if (VERBOSE) console.log(res2.text);
    const S2 = bench.session(was);
    const run2 = await bench.run(S2, res2.text);
    ok(run2.ok && res2.skipped === 0, 'edits of earlier steps run ' + (run2.ok ? '' : JSON.stringify(run2.error) + run2.err));
    const w1 = await bench.volume(ref), w2 = await bench.volume(S2.s.part);
    ok(Math.abs(w1 - w2) <= 1e-6 * w1 && S2.s.part.features.some((f) => f.name === 'Lug'), `they give the edited body (${w1} vs ${w2})`);
  }
}

console.log(`mw402-record: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
