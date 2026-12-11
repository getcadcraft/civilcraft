#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-script-feature.mjs — MW.434 core: declared values per language, stamp and skip, add/cut/new, failure and time-out, bounds, file round trip. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function runScriptFeatureTests({ ok, section }) {
  const S = await import(DEV + 'script-feature.js');
  const cube = (s) => ({ nodes: [0,0,0, s,0,0, s,s,0, 0,s,0, 0,0,s, s,0,s, s,s,s, 0,s,s], elems: [0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7] });
  section('script feature: declared values');
  const PY = "# x\ndef part(count=5, hole=4.0, pitch=(12, 6, 30), side=['left','right'], on=True, label='a, b', n=(3,1,9,2)):\n  return 1\n";
  const py = S.parseDeclared('python', PY);
  ok(py.ok && py.inputs.map((i) => i.key).join() === 'count,hole,pitch,side,on,label,n', 'python: seven names in order');
  const by = Object.fromEntries(py.inputs.map((i) => [i.key, i]));
  ok(by.count.type === 'integer' && by.count.value === 5 && by.hole.type === 'number' && by.hole.value === 4, 'python: integer and number defaults');
  ok(by.pitch.min === 6 && by.pitch.max === 30 && by.pitch.value === 12 && by.n.step === 2, 'python: tuple gives range and step');
  ok(by.side.type === 'select' && by.side.options.join() === 'left,right' && by.on.type === 'boolean' && by.label.value === 'a, b', 'python: choice, bool, text with a comma');
  ok(S.parseDeclared('python', 'x = 1').code === 'no_part', 'python: no part() is refused with a code');
  ok(S.parseDeclared('python', 'def part(a=(5,6,30)):\n pass').code === 'bad_range', 'python: default outside its range refused');
  ok(S.parseDeclared('python', 'def part(a):\n pass').code === 'bad_default' && S.parseDeclared('python', 'def part(a=1, a=2):\n pass').code === 'dup', 'python: no default, duplicate refused');
  ok(S.parseDeclared('python', 'def part(a=foo()):\n pass').code === 'bad_default', 'python: a call as default refused');
  const cr = S.parseDeclared('craft', '% input pitch = 12 in 6..30 step 2\n% input name = "ab"\n%input on = true\nx = 1');
  ok(cr.ok && cr.inputs.length === 3 && cr.inputs[0].step === 2 && cr.inputs[0].min === 6 && cr.inputs[1].type === 'text' && cr.inputs[2].value === true, 'craft: leading comment block with range, text, bool');
  const lu = S.parseDeclared('lua', '-- input mode = a in a|b|c\n-- input k = 2.5\nprint(1)');
  ok(lu.ok && lu.inputs[0].options.join() === 'a,b,c' && lu.inputs[1].type === 'number', 'lua: choice and number');
  ok(S.parseDeclared('craft', 'x=1\n% input a = 1').ok && S.parseDeclared('craft', 'x=1\n% input a = 1').inputs.length === 0, 'craft: an input line after code is not a declaration');
  const bad = S.parseDeclared('craft', '% input a = 1\n% input a = 2');
  ok(bad.code === 'dup' && bad.line === 2, 'craft: duplicate refused with its line');
  ok(S.parseDeclared('lua', '-- input a = 9 in 1..5').code === 'bad_range' && S.parseDeclared('lua', '-- input = 1').code === 'bad_line', 'lua: bad range, bad line');
  ok(S.valuesFor(py.inputs, { count: 7, pitch: 99, side: 'right', on: 'x' }).count === 7 && S.valuesFor(py.inputs, { pitch: 99 }).pitch === 12 && S.valuesFor(py.inputs, { side: 'right' }).side === 'right' && S.valuesFor(py.inputs, { on: 'x' }).on === true, 'values: a fitting stored value stays, others fall to the default');

  section('script feature: source, stamp');
  const pysrc = S.sourceFor('python', PY, { count: 5, on: true, label: 'q' });
  ok(pysrc.includes("__result__ = part(count=5, on=True, label=\"q\")\n") && pysrc.trimEnd().endsWith('cs.show(__m)'), 'python source: part() called with keywords after the text, what it returns is shown');
  ok(S.sourceFor('craft', 'x = 1', { a: 2, s: 'z' }) === 'a = 2; s = "z"; x = 1', 'craft source: assignments on the first line (line numbers stay)');
  ok(S.paramsRead("w = param('width'); h = param(\"h\"); param('width')").join() === 'h,width', 'params the text reads');

  section('script feature: build, skip, cut/add/new');
  const mk = (op = 'cut', extra = {}) => ({ features: [S.makeStep({ id: 'f1', lang: 'python', text: PY, op, values: extra })] });
  let calls = 0, mode = 'ok';
  const runner = async (src) => { calls++; if (mode === 'throw') return { ok: false, error: { message: 'bad', line: 4 } }; if (mode === 'hang') return new Promise(() => {}); if (mode === 'big') return { ok: true, meshes: Array.from({ length: 600 }, () => cube(1)) }; return { ok: true, meshes: [cube(2), cube(3)] }; };
  const part = mk('cut');
  ok(part.features[0].inputs.pitch === 12 && part.features[0].addon === S.OWNER, 'makeStep: defaults filled, owner id built in');
  let r = await S.planRuns(part, runner);
  ok(r.ran === 1 && part.features[0].out.tools.length === 2 && part.features[0].out.tools.every((t) => t.op === 'cut') && part.features[0].stamp, 'first rebuild runs once; Cut makes cut tools');
  r = await S.planRuns(part, runner);
  ok(r.ran === 0 && r.skipped === 1 && calls === 1, 'nothing changed: no run');
  part.features[0].inputs.pitch = 20;
  r = await S.planRuns(part, runner);
  ok(r.ran === 1 && calls === 2, 'an input changed: runs again');
  const p2 = { features: [S.makeStep({ id: 'g', lang: 'craft', text: "% input a = 1\nw = param('width')", op: 'add' })] };
  await S.planRuns(p2, runner, { params: { width: 100 } }); await S.planRuns(p2, runner, { params: { width: 100 } }); const c1 = calls;
  await S.planRuns(p2, runner, { params: { width: 120 } });
  ok(c1 === calls - 1 && p2.features[0].out.tools[0].op === 'add', 'a part parameter the text reads changes the stamp; Add makes add tools');
  const p3 = mk('new'); await S.planRuns(p3, runner);
  ok(p3.features[0].out.tools.every((t) => t.op === 'add'), 'New bodies: tools');
  const good = JSON.stringify(part.features[0].out);
  mode = 'throw'; part.features[0].inputs.pitch = 22;
  await S.planRuns(part, runner);
  ok(part.features[0].fail.code === 'error' && part.features[0].fail.line === 4 && JSON.stringify(part.features[0].out) === good, 'failure: line and reason, last good shape kept');
  const cc = calls; await S.planRuns(part, runner);
  ok(calls === cc, 'a failed step is not run again until something changes');
  mode = 'hang'; part.features[0].inputs.pitch = 24;
  await S.planRuns(part, runner, { timeoutMs: 60 });
  ok(part.features[0].fail.code === 'timeout' && JSON.stringify(part.features[0].out) === good, 'time-out: marked, last shape kept');
  mode = 'ok'; part.features[0].inputs.pitch = 25; await S.planRuns(part, runner);
  ok(!part.features[0].fail, 'a good run clears the mark');
  mode = 'big'; const p4 = mk('add'); await S.planRuns(p4, runner);
  ok(p4.features[0].fail.code === 'too_much' && !p4.features[0].out, 'too many tools: cleanOut bounds hold, step marked');
  mode = 'ok'; const p5 = mk('add'); p5.features[0].suppressed = true; r = await S.planRuns(p5, runner);
  ok(r.ran === 0, 'a suppressed step is not run');
  const p6 = { features: [S.makeStep({ id: 's', lang: 'python', text: PY })] }; p6.features[0].script.text = 'x = ('; r = await S.planRuns(p6, runner);
  ok(p6.features[0].fail.code === 'no_part', 'a text that declares nothing is marked, not run');

  section('script feature: files');
  const f = part.features[0];
  const file = S.toFile(f, { name: 'Row of holes', description: 'd' });
  const back = S.fromFile(file);
  ok(back.name === 'Row of holes' && back.lang === 'python' && back.inputs.length === 7 && back.op === 'cut', 'feature file round trip');
  ok(S.fromFile('{"kind":"pcfeature","v":1,"lang":"cobol","text":"x"}').error === 'bad_file' && S.fromFile('nope').error === 'bad_json', 'bad feature files refused with codes');
  ok(S.fromFile(JSON.stringify({ kind: 'pcfeature', v: 1, lang: 'python', text: 'x=1' })).error === 'no_part', 'declared values are read again from the text, not trusted from the file');
  const P = await import(DEV + 'part.js');
  const json = JSON.stringify(f);
  const g = {}; let needFail = null;
  const A = await import(DEV + 'addon-features.js');
  A.readAddonFeature(JSON.parse(json), g, new Set(), new Map(), (c, k) => { if (!c) needFail = k; });
  S.readScriptFeature(JSON.parse(json), g, (c, k) => { if (!c) needFail = k; });
  ok(!needFail && g.script.text === f.script.text && g.out.tools.length === 2 && g.stamp === f.stamp, 'part file read: script, stored shape and stamp kept');
  const calls0 = calls; await S.planRuns({ features: [g] }, runner);
  ok(calls === calls0 + 0 || calls === calls0, 'open: reading a file runs nothing (planRuns is only called by a rebuild)');

  section('script feature: due, shown meshes, runner, parameter ties');
  const q = { features: [S.makeStep({ id: 'q', lang: 'python', text: PY, op: 'cut' })] };
  ok(S.needsRun(q) === true, 'needsRun: a new step is due');
  await S.planRuns(q, runner);
  ok(S.needsRun(q) === false, 'needsRun: after a run nothing is due');
  q.features[0].inputs.count = 6; ok(S.needsRun(q) === true, 'needsRun: an input changed');
  const hold = { features: [{ ...q.features[0], suppressed: true, stamp: undefined }] }; ok(S.needsRun(hold) === false, 'needsRun: a suppressed step is not due');
  const m1 = { t: 'mesh', kind: 'tri', nodes: Float64Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), elems: Int32Array.from([0, 1, 2]) };
  const sh = S.meshesFromDisplays([{ show: 'mesh', value: m1 }, { plot: {} }, { show: 'model', value: { t: 'model', mesh: m1 } }, { show: 'mesh', value: { t: 'mesh', kind: 'hex8', nodes: [], elems: [] } }]);
  ok(sh.length === 2, 'shown meshes: triangle meshes and models are taken, plots and volume meshes are not');
  const Lm = await import(DEV + 'cs-lib-mesh.js');
  const mv = Lm.moveMesh(Lm.cylinderSurface(2, 5, 8), 10, 0, 1);
  ok(Math.abs(mv.nodes[3] - 10) < 1e-12 && Math.abs(mv.nodes[5] - 6) < 1e-12 && mv.kind === 'tri' && mv.triFace, 'meshMove: nodes moved, faces kept');
  const R = await import(DEV + 'script-feature-run.js');
  const rr = R.makeRunner({ engineFor: () => ({ run: async () => ({ ok: true }), clear: async () => {}, stop() {} }) });
  const rr2 = R.makeRunner({ makeWorker: null, engineFor: null, paramsOf: () => ({}) });
  ok(typeof rr.run === 'function' && typeof rr2.ensure === 'function' && rr.needed(q, null) === true, 'runner: made without a worker; asks whether a part is due');
  // a part with a script step ties its numbers to parameters
  const PP = await import(DEV + 'params-part.js');
  const tp = { features: [S.makeStep({ id: 'f9', lang: 'python', text: PY, op: 'cut' })], params: undefined };
  const tg = PP.partAdapter.targets(tp);
  ok(tg.has('f9.pitch') && tg.get('f9.pitch').min === 6 && tg.get('f9.pitch').max === 30 && tg.get('f9.count').integer === true && !tg.has('f9.side'), 'params: a script step offers its number values (not its lists) to =expressions');
  tg.get('f9.pitch').set(18); ok(tp.features[0].inputs.pitch === 18, 'params: a tied value is written into the step');
}

if (import.meta.url === 'file://' + process.argv[1]) {
  let pass = 0, fail = 0;
  await runScriptFeatureTests({ ok: (c, m) => { c ? pass++ : fail++; if (!c || process.argv.includes('--verbose')) console.log((c ? 'ok   ' : 'FAIL ') + m); }, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
