#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-script-feature.mjs — MW.434 core: declared values per language, stamp and skip, add/cut/new, failure and time-out, bounds, file round trip. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function runScriptFeatureTests({ ok, section }) {
  const S = await import(DEV + 'script-feature.js');
  const cube = (s) => ({ nodes: [0,0,0, s,0,0, s,s,0, 0,s,0, 0,0,s, s,0,s, s,s,s, 0,s,s], elems: [0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7] });
  section('script feature: TypeScript (MW.582)');
  {
    const CS = await import(DEV + 'cs-all.js');
    const TS = '// input width = 40 in 10..100 step 1\n// handle width at (width, 10, 4) along (1, 0, 0)\ndeclare const width: number;\nshow(extrude([[0,0],[width,0],[width,10],[0,10]], 8));\n';
    const d = S.parseDeclared('ts', TS);
    ok(d.ok && d.inputs[0].key === 'width' && d.inputs[0].max === 100 && d.handles.length === 1, 'ts: // input and // handle lines');
    ok(S.parseDeclared('ts', '// input width 4\n').code === 'bad_line', 'ts: a bad input line is refused');
    const shows = [];
    const rt = CS.makeRuntime({ onDisplay: (c) => shows.push(c) });
    const runner = async (src, { lang }) => { shows.length = 0; const r = await rt.run(src, { lang }); return r.ok ? { ok: true, meshes: S.meshesFromDisplays(shows) } : { ok: false, error: r.error }; };
    const step = S.makeStep({ id: 'f1', lang: 'ts', text: TS, op: 'new' });
    const width = () => { const P = step.out.tools[0].solid.positions; let hi = 0; for (let i = 0; i < P.length; i += 3) hi = Math.max(hi, P[i]); return hi; };
    await S.planRuns({ features: [step] }, runner, {});
    ok(!step.fail && width() === 40, 'ts: the step builds at the declared value ' + JSON.stringify(step.fail || ''));
    step.inputs.width = 70;
    await S.planRuns({ features: [step] }, runner, {});
    ok(width() === 70, 'ts: a changed value builds again');
    step.script.text = TS + 'const x = (;\n';
    await S.planRuns({ features: [step] }, runner, {});
    ok(step.fail && step.fail.line === 5 && width() === 70, 'ts: a syntax error keeps the last shape and names line 5 (' + JSON.stringify(step.fail) + ')');
    ok(S.fromFile(S.toFile(S.makeStep({ id: 'f2', lang: 'ts', text: TS }), { name: 'w' })).lang === 'ts', 'ts: saved as a feature file and read back');
  }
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
  ok(S.sourceFor('craft', 'x = 1', { a: 2, s: 'z' }) === 'preview = false; a = 2; s = "z"; x = 1', 'craft source: the preview flag and the assignments on the first line (line numbers stay)');
  ok(S.sourceFor('craft', 'x = 1', { a: 2 }, { preview: true }).startsWith('preview = true; a = 2;') && S.sourceFor('lua', 'x', { preview: 3 }) === 'x'.replace('x', 'preview = 3; x'), 'preview flag true on a preview run; a declared value named preview wins');
  ok(S.sourceFor('python', PY, { count: 5 }, { preview: true }).includes('\npreview = True\n__result__ = part(count=5)') && S.sourceFor('python', PY, { count: 5 }).includes('preview = False'), 'python source: the flag is a global set before part() is called');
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

  // ---- 0.15 MW.605: live preview
  section('script feature: live preview (limit, flag, newest wins, nothing written)');
  const pcalls = [];
  const fakeEng = (delay = 0) => ({ run: async (src) => { if (src !== 'x = 1\n') pcalls.push(src); await new Promise((r) => setTimeout(r, delay)); return { ok: true }; }, clear: async () => {}, stop() { pcalls.push('stop'); } });
  const mkRun = (delay) => R.makeRunner({ engineFor: () => fakeEng(delay) });
  ok(R.PREVIEW_MS === 400, 'preview limit starts at 400 ms');
  // the runner's engine hands shown meshes through onDisplay; the injected engine cannot, so a preview of "no shape" is the answer here
  const rp = mkRun(0);
  const stepP = S.makeStep({ id: 'p1', lang: 'python', text: PY, op: 'cut' });
  const stampBefore = stepP.stamp, inBefore = JSON.stringify(stepP.inputs);
  const r0 = await rp.preview(stepP, { ...stepP.inputs, count: 9 });
  ok(r0.skipped === 'no_shape' && /preview = True/.test(pcalls[0]) && /part\(count=9,/.test(pcalls[0]), 'preview run: flag true, the dragged value is the one run');
  ok(stepP.stamp === stampBefore && JSON.stringify(stepP.inputs) === inBefore && !stepP.out, 'preview never writes the step (stamp, inputs, out)');
  const rslow = mkRun(120);
  pcalls.length = 0;
  const ps = [1, 2, 3, 4].map((n) => rslow.preview(stepP, { ...stepP.inputs, count: n }));
  const outs = await Promise.all(ps);
  ok(outs.slice(0, 3).every((o) => o.stale) && !outs[3].stale && pcalls.length === 1 && /part\(count=4,/.test(pcalls[0]), 'newest wins while the worker starts: only the last value runs');
  pcalls.length = 0;
  const ps2 = [1, 2, 3, 4].map((n, i) => new Promise((go) => setTimeout(go, i * 20)).then(() => rslow.preview(stepP, { ...stepP.inputs, count: n })));
  const outs2 = await Promise.all(ps2);
  ok(outs2.slice(0, 3).every((o) => o.stale) && !outs2[3].stale && pcalls.length >= 1 && /part\(count=4,/.test(pcalls[pcalls.length - 1]) && pcalls.length <= 2, 'newest wins when warm: older values are dropped, the last runs (' + pcalls.length + ' run(s))');
  const rtime = mkRun(300);
  pcalls.length = 0;
  const rt = await rtime.preview(stepP, { ...stepP.inputs, count: 2 }, { timeoutMs: 30 });
  ok(rt.skipped === 'timeout' && pcalls.includes('stop'), 'a preview over its limit is dropped (skipped: timeout) and the worker stopped');
  const badPv = await rp.preview({ script: { lang: 'python', text: 'x = 1', op: 'cut' } }, {});
  ok(badPv.error && badPv.error.code === 'no_part', 'a script with no part() gives an error code, nothing runs');
  // the page's control: shows the preview's shape as the step's body, puts the step's own back
  const own = { tools: [{ op: 'cut', solid: { type: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] } }] };
  const stepC = { ...S.makeStep({ id: 'c1', lang: 'python', text: PY, op: 'cut' }), out: own, stamp: 'keepme' };
  let rebuilds = 0;
  const fakeRunner = { preview: async (f, v) => (v.count === 99 ? { skipped: 'timeout' } : { ok: true, out: { tools: [{ op: 'cut', solid: { type: 'mesh', positions: [0, 0, 0, 2, 0, 0, 0, 2, 0], indices: [0, 1, 2] } }] } }) };
  const pc = R.makePreviewControl({ runner: fakeRunner, live: (id) => (id === 'c1' ? stepC : null), rebuild: () => { rebuilds++; } });
  const sh1 = await pc.show('c1', { count: 3 });
  ok(sh1.ok && stepC.out !== own && stepC.stamp === 'keepme' && rebuilds === 1 && pc.showing, 'control: the preview is the step body, the stamp stays, the part is rebuilt');
  const sh2 = await pc.show('c1', { count: 99 });
  ok(sh2.skipped === 'timeout' && rebuilds === 1, 'control: a skipped preview leaves the last shown body');
  ok(pc.end({ again: false }) === true && stepC.out === own && !pc.showing && rebuilds === 1, 'control: let go: the step\'s own result is back');
  ok(pc.end({ again: true }) === false, 'control: nothing to put back the second time');
  const slowFr = { preview: () => new Promise((ok2) => setTimeout(() => ok2({ ok: true, out: { tools: [] } }), 40)) };
  const pc2 = R.makePreviewControl({ runner: slowFr, live: () => stepC, rebuild: () => {} });
  const pend = pc2.show('c1', {}); pc2.end(); const lateR = await pend;
  ok(lateR.stale && stepC.out === own, 'control: a preview that lands after the value was let go is ignored');

  // ---- 0.15 MW.605: saved script features
  section('script feature: saved list (add, rename, remove, export, import, bad file)');
  const SV = await import(DEV + 'script-feature-saved.js');
  const mem = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }; })();
  const st = SV.makeSavedStore({ storage: mem });
  ok(st.list().length === 0, 'saved: empty at first');
  const a1 = st.add({ name: 'Hole row', letters: 'hr', lang: 'python', text: PY, op: 'cut' });
  ok(a1.ok && a1.item.letters === 'HR' && a1.item.name === 'Hole row', 'saved: added, letters upper-cased');
  ok(st.add({ name: '', letters: 'A', lang: 'python', text: PY }).error === 'bad_name' && st.add({ name: 'x', letters: '!!', lang: 'python', text: PY }).error === 'bad_letters' && st.add({ name: 'x', letters: 'abc', lang: 'python', text: PY }).item.letters === 'AB', 'saved: no name, no letters refused; letters cut to two');
  ok(st.add({ name: 'x', letters: 'Q', lang: 'python', text: 'x = 1' }).error === 'no_part' && st.add({ name: 'x', letters: 'Q', lang: 'cobol', text: 'x' }).error === 'bad_file', 'saved: a script that declares nothing usable, an unknown language: refused');
  const again = SV.makeSavedStore({ storage: mem });
  ok(again.list().length === 2 && again.list()[0].name === 'Hole row', 'saved: a second store on the same storage (a reload) has them');
  ok(st.rename(a1.item.id, 'Holes', 'h2').item.letters === 'H2' && st.rename('nope', 'a', 'b').error === 'not_found' && st.rename(a1.item.id, ' ', 'A').error === 'bad_name', 'saved: rename, unknown id, empty name');
  ok(st.update(a1.item.id, { text: PY + '# changed\n' }).item.text.endsWith('# changed\n') && st.update(a1.item.id, { text: 'nonsense' }).error === 'no_part', 'saved: change the script; a bad one is refused and the old stays');
  const exp = st.exportText();
  const ej = JSON.parse(exp);
  ok(ej.kind === 'pcfeatures' && ej.items.length === 2 && ej.items[0].id === undefined, 'saved: export is one JSON file of the entries');
  ok(st.remove(a1.item.id).ok && st.list().length === 1 && st.remove(a1.item.id).error === 'not_found', 'saved: remove');
  const im = st.importText(exp);
  ok(im.ok && im.added === 1 && im.skipped === 1 && st.list().length === 2, 'saved: import brings the removed one back, the one already there is skipped');
  ok(st.importText('{not json').error === 'bad_file' && st.importText(JSON.stringify({ kind: 'other', v: 1, items: [] })).error === 'bad_file' && st.importText(JSON.stringify({ kind: 'pcfeatures', v: 2, items: [] })).error === 'bad_file', 'saved: a bad file is refused with a code');
  const mixed = st.importText(JSON.stringify({ kind: 'pcfeatures', v: 1, items: [{ name: 'a', letters: 'Z', lang: 'lua', text: '-- input k = 2\nx = k' }, { name: 'b', letters: '', lang: 'lua', text: '' }, 7, { name: '<b>c', letters: 'Y', lang: 'craft', text: '% input a = 9 in 1..5' }] }));
  ok(mixed.ok && mixed.added === 1 && mixed.skipped === 3, 'saved: an import keeps the good entries and counts the bad ones');
  mem.setItem(SV.STORE_KEY, '{"kind":"pcfeatures","v":1,"items":[{"name":"z","letters":"Z","lang":"python","text":"evil()"}]}');
  ok(SV.makeSavedStore({ storage: mem }).list().length === 0, 'saved: a damaged stored list reads as empty (checked on read, nothing runs)');
  ok(SV.makeSavedStore({ storage: null }).add({ name: 'm', letters: 'M', lang: 'python', text: PY }).ok, 'saved: with no storage it still works for this visit');

  // ---- 0.15 MW.605: completion
  section('script feature: completion words');
  ok(SV.declaredNames('python', PY).join() === 'count,hole,pitch,side,on,label,n', 'completion: the declared values of a python script');
  ok(SV.declaredNames('craft', '% input pitch = 12 in 6..30\nx = 1').join() === 'pitch' && SV.declaredNames('python', 'def part(a=', ['count']).join() === 'count', 'completion: craft comment values; a half-typed declaration keeps the last list');
  const Ed = await import(DEV + 'cs-edit-tools.js');
  const cp = Ed.completions('mesh', { keywords: ['def'], builtins: [{ name: 'meshCylinder', args: 'r, h, n' }, { name: 'meshMove', args: 'm, x, y, z' }, { name: 'show', args: 'v' }], vars: SV.declaredNames('python', PY), text: PY });
  ok(cp.filter((c) => c.kind === 'builtin').map((c) => c.label).join() === 'meshMove,meshCylinder' || cp.filter((c) => c.kind === 'builtin').length === 2, 'completion: "mesh" offers the mesh tools with their arguments');
  ok(cp.find((c) => c.label === 'meshMove').detail.startsWith('meshMove(m, x, y, z)'), 'completion: the arguments are shown');
  const cv = Ed.completions('co', { vars: SV.declaredNames('python', PY), text: PY });
  ok(cv[0].label === 'count' && cv[0].kind === 'var', 'completion: the first letters of a declared value offer it first');

  // ---- MW.764: handles a script declares
  section('script feature: handles');
  const HT = {
    python: '# handle width at (width, 0, 0) along (1, 0, 0)\ndef part(width=(40, 10, 100, 1)):\n  return 1\n',
    craft: '% input width = 40 in 10..100 step 1\n% handle width at (width, 0, 0) along (1, 0, 0)\nx = 1',
    lua: '-- input width = 40 in 10..100 step 1\n-- handle width at (width, 0, 0) along (1, 0, 0)\nx = 1',
  };
  for (const [lang, text] of Object.entries(HT)) {
    const p = S.parseDeclared(lang, text);
    ok(p.ok && p.inputs.length === 1 && p.handles.length === 1 && p.handles[0].name === 'width', lang + ': one input, one handle');
    const [h] = S.scriptHandles({ id: 'f1', script: { lang, text }, inputs: { width: 40 } });
    ok(h && h.base.join() === '40,0,0' && h.dir.join() === '1,0,0' && h.gain === 1 && h.min === 10 && h.max === 100 && h.step === 1, lang + ': the arrow sits at the face, 1 mm = 1 unit');
    ok(S.dragScript(h, 40, 0, 12.4) === 52 && S.dragScript(h, 40, 0, 500) === 100 && S.dragScript(h, 40, 0, -500) === 10, lang + ': a drag adds the movement, on the step, stops at 10 and 100');
  }
  ok(S.parseDeclared('craft', '% handle w at (w, 0, 0) along (1, 0, 0)\n% input w = 5 in 1..9\nx = 1').inputs.length === 1, 'a handle line above the input lines does not end them');
  const half = S.scriptHandles({ id: 'f', script: { lang: 'lua', text: '-- input w = 40 in 10..100\n-- handle w at (-w/2, 0, (w+2)*0) along (2, 0, 0)\n' }, inputs: { w: 40 } })[0];
  ok(half.base.join() === '-20,0,0' && half.dir.join() === '1,0,0' && half.gain === -2 && S.dragScript(half, 40, 0, -5) === 50, 'an arrow that moves half as fast (other way) stays under the pointer');
  const still = S.scriptHandles({ id: 'f', script: { lang: 'lua', text: '-- input w = 3\n-- handle w at (0, 0, 0) along (0, 0, 1)\n' }, inputs: {} })[0];
  ok(still.gain === 1 && still.integer && still.min === undefined && S.dragScript(still, 3, 0, 4.6) === 8, 'an arrow that does not move: 1 mm = 1; whole numbers stay whole');
  const badAt = (line, code, n = 2) => { const p = S.parseDeclared('lua', '-- input w = 3 in 1..9\n' + line); ok(!p.ok && p.code === code && p.line === n, 'refused ' + code + ' at line ' + n + ': ' + line + ' -> ' + p.code + ' ' + p.line); };
  badAt('-- handle w at (w, 0) along (1, 0, 0)', 'bad_handle');
  badAt('-- handle w at (w, 0, 0)', 'bad_handle');
  badAt('-- handle w (w, 0, 0) along (1, 0, 0)', 'bad_handle');
  badAt('-- handle w at (os.exit(), 0, 0) along (1, 0, 0)', 'bad_handle');
  badAt('-- handle w at (z, 0, 0) along (1, 0, 0)', 'bad_handle');
  badAt('-- handle w at (1/0, 0, 0) along (1, 0, 0)', 'bad_handle');
  badAt('-- handle q at (0, 0, 0) along (1, 0, 0)', 'handle_name');
  badAt('-- handle w at (0, 0, 0) along (0, 0, 0)', 'handle_dir');
  const pyBad = S.parseDeclared('python', 'def part(a=1.0):\n  return 1\n# handle a at (a, 0, 0) along x\n');
  ok(!pyBad.ok && pyBad.code === 'bad_handle' && pyBad.line === 3, 'python: a bad handle line with its line number');
  ok(S.parseDeclared('python', '# handle the edge case below\ndef part(a=1.0):\n  return 1\n').handles.length === 0, 'a plain comment that starts with "handle" is left alone');
  ok(S.parseDeclared('craft', '% input a = 1\n' + '% handle a at (a,0,0) along (1,0,0)\n'.repeat(21)).code === 'too_many_handles', 'at most 20 handles');
  ok(S.fromFile(JSON.stringify({ kind: 'pcfeature', v: 1, lang: 'lua', text: '-- input w = 1\n-- handle w at (w) along (1,0,0)' })).error === 'bad_handle', 'a feature file with a bad handle line is refused');
  const step = { id: 's1', type: 'addonfeature', addon: 'cadcraft.script', kind: 'script', v: 1, inputs: {}, script: { lang: 'lua', text: 'x = 1', op: 'add' } };
  ok(A.stateOf({ features: [step] }, step) === null, 'a script step is not a missing add-on');

  // 0.15 MW.435: the field version of the bracket on the "Coming from other code CAD" page, taken from the page itself
  section('script feature: the bracket on the code CAD page, and the words it names');
  {
    const fs = await import('node:fs');
    const page = fs.readFileSync(DEV + 'help/coming-from-code-cad.md', 'utf8');
    const blocks = [...page.matchAll(/^```\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
    const text = blocks.find((b) => b.startsWith('def part(length'));
    ok(!!text && S.parseDeclared('python', text).ok, 'the page holds a script step in Python that declares its values');
    // a new text keeps the step's stored numbers by name, so the page's script must share no name with the starter
    const starter = /'(def part\([^\n]*\):)'/.exec(fs.readFileSync(DEV + 'script-feature-ui.js', 'utf8'))?.[1];
    const held = new Set(S.parseDeclared('python', starter + '\n    pass\n').inputs.map((d) => d.key));
    const shared = S.parseDeclared('python', text).inputs.map((d) => d.key).filter((k) => held.has(k));
    ok(held.has('hole') && !shared.length, 'the page script shares no value name with the starter step: ' + shared);
    const { OPS } = await import(DEV + 'worker-ops.js');
    if (!OPS.csRun) await import(DEV + 'cs-worker.js');
    const makeWorker = () => ({ call: async (op, args, { onProgress } = {}) => OPS[op](structuredClone(args), { progress: (v) => onProgress && onProgress(structuredClone(v)), transfer() {} }), terminate() {} });
    const step = S.makeStep({ id: 'br', lang: 'python', text, op: 'new' });
    await S.planRuns({ features: [step] }, R.makeRunner({ makeWorker, timeoutMs: 120000 }).run, { timeoutMs: 120000 });
    let v = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const tl of step.out?.tools || []) {
      const P = tl.solid.positions, I = tl.solid.indices;
      for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
      for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
    }
    const want = (60 * 40 - (4 - Math.PI) * 36) * 5 - 4 * Math.PI * 6.25 * 5;
    ok(Math.abs(v - want) / want < 0.005, 'field bracket volume within 0.5 %: ' + v.toFixed(1) + ' against ' + want.toFixed(1) + (step.fail ? ' ' + JSON.stringify(step.fail) : ''));
    ok(hi.map((x, i) => (x - lo[i]).toFixed(2)).join() === '60.00,5.00,40.00', 'field bracket size 60 x 5 x 40');
    const RT = await import(DEV + 'script-ref-tools.js');
    const names = new Set((await RT.referenceEntries()).map((e) => e.name));
    const table = page.slice(page.indexOf('## Words that differ'), page.indexOf('## A file you already have'));
    const fieldWords = [...table.matchAll(/`((?:field_|mesh)[A-Za-z_]+)/g)].map((m) => m[1]);
    ok(fieldWords.length > 10 && fieldWords.every((n) => names.has(n)), 'every field and mesh function the table names exists: ' + fieldWords.filter((n) => !names.has(n)));
    const FEATURE_KINDS = new Set((await import(DEV + 'script-grammar.js')).GRAMMAR_FEATURES);
    const kinds = [...table.matchAll(/add\("([a-z]+)"/g)].map((m) => m[1]);
    ok(kinds.length > 6 && kinds.every((k) => FEATURE_KINDS.has(k)), 'every feature kind the table adds exists: ' + kinds.filter((k) => !FEATURE_KINDS.has(k)));
  }
}

if (import.meta.url === 'file://' + process.argv[1]) {
  let pass = 0, fail = 0;
  await runScriptFeatureTests({ ok: (c, m) => { c ? pass++ : fail++; if (!c || process.argv.includes('--verbose')) console.log((c ? 'ok   ' : 'FAIL ') + m); }, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
