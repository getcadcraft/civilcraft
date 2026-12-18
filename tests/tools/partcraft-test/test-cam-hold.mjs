#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-hold.mjs — what holds back posting a program (cam-hold.js, 0.16 MW.901): the list made from made-up results, stale,
 * unchecked, suppressed operations, the switch in the setup, and the one comment line a program posted anyway begins with.
 *   node tools/partcraft-test/test-cam-hold.mjs
 */
import fs from 'node:fs';
import './fixtures.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL(DEV + 'lang/en.json'), 'utf8')) });
const H = await import(DEV + 'cam-hold.js');
const C = await import(DEV + 'cam.js');
const PO = await import(DEV + 'cam-post.js');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };

const study = () => ({ setup: C.newSetup(), tools: [{ id: 't1', d: 6 }], ops: [{ id: 'p', name: 'Pocket 1', params: { stepdown: 2 } }, { id: 'c', name: 'Contour 2', params: {} }, { id: 'x', name: 'Off', suppressed: true, params: {} }] });
const sim = (gouges = 0, rapidCuts = 0, deepest = 0) => ({ gouges, rapidCuts, deepest });
const result = (paths, report = { gouges: 0, deepest: 0 }) => ({ paths, report });
const clean = result([{ op: 'p', sim: sim() }, { op: 'c', sim: sim(), holder: { status: 'clear' } }]);

let r = H.postProblems(clean, study());
ok(!r.list.length && !r.stale && !r.unchecked, 'a clean program: nothing');

r = H.postProblems(result([{ op: 'p', sim: sim(14, 0, 0.31) }, { op: 'c', sim: sim(0, 3), holder: { status: 'hit', against: 'stock' } }, { op: 'x', sim: sim(9, 9, 1) }], { gouges: 14, deepest: 0.31 }), study());
ok(JSON.stringify(r.list.map((f) => [f.op, f.name, f.kind, f.n])) === JSON.stringify([['p', 'Pocket 1', 'gouge', 14], ['c', 'Contour 2', 'holder', 1], ['c', 'Contour 2', 'rapid', 3]]), 'gouge, holder and rapid findings in program order');
ok(r.list[0].depth === 0.31 && r.list[1].against === 'stock' && r.list[1].holder === 'hit', 'depth and what the holder touches');

// the same operation at two places adds up; the deepest is kept
r = H.postProblems(result([{ op: 'p', sim: sim(2, 0, 0.1) }, { op: 'p', sim: sim(3, 0, 0.4) }]), study());
ok(r.list.length === 1 && r.list[0].n === 5 && r.list[0].depth === 0.4, 'places add up');

r = H.postProblems(result([{ op: 'p', sim: sim() }, { op: 'c', sim: sim(), holder: { status: 'shank' } }]), study(), { travel: [{ kind: 'travel', op: 'p', axis: 'X' }, { kind: 'rpm', op: 'p' }, { kind: 'travel', op: 'x', axis: 'X' }] });
ok(r.list.map((f) => f.kind + ':' + f.op).join() === 'holder:c,travel:p', 'travel counts, speed notes and switched off operations do not');

r = H.postProblems(result([{ op: 'p', sim: sim() }], { gouges: 2, deepest: 0.2 }), study());
ok(r.list.length === 1 && r.list[0].op === null && r.list[0].n === 2, 'a gouge only the whole program reports');

const off = study(); off.ops[0].suppressed = true;
ok(!H.postProblems(result([{ op: 'p', sim: sim(5, 1, 1), suppressed: true }]), off).list.length, 'a suppressed operation never counts');

// stale
const made = study(), now = study(); now.ops[0].params.stepdown = 1;
ok(H.postProblems(clean, now, { madeFrom: made }).stale, 'a changed stepdown is stale');
const tool = study(); tool.tools[0].d = 8;
ok(H.postProblems(clean, tool, { madeFrom: made }).stale, 'a changed tool is stale');
const live = study(); live.setup.holdPost = false; live.setup.machine.post = 'fanuc';
ok(!H.postProblems(clean, live, { madeFrom: made }).stale, 'the control and the switch are not');
ok(H.postProblems(clean, study(), { madeFrom: made, partChanged: true }).stale, 'a changed part is stale');

// unchecked
ok(H.postProblems({ sheet: true, paths: [{ op: 'p' }], report: { gouges: 0 } }, study()).unchecked, 'a sheet program is unchecked');
ok(H.postProblems(result([{ op: 'p' }]), study()).unchecked && H.postProblems(null, study()).unchecked, 'no simulation is unchecked');

// the switch in the saved setup
const sv = C.newStudy();
ok(!('holdPost' in C.readStudy(sv).setup), 'on: not written');
sv.setup.holdPost = false;
ok(C.readStudy(JSON.parse(JSON.stringify(sv))).setup.holdPost === false, 'off: saved and read back');

// the comment line
ok(H.holdNote({ list: [], stale: false }) === null, 'nothing open: no comment');
ok(H.holdNote({ list: [1, 2], stale: false }) === 'posted with 2 open findings of the check', 'comment words');
const tools = [{ id: 'a', number: 1, kind: 'flat', d: 6, flutes: 3, fluteLen: 20, name: '' }];
const prog = { setup: { program: 1001, coolant: 'off', axis: '+y', origin: 'stock-top-min' }, model: { stock: { kind: 'box', min: [0, 0, -20], max: [100, 60, 0], c: null, r: null } }, paths: [{ op: { id: 'p', name: 'Pocket', type: 'pocket' }, tool: tools[0], speeds: { rpm: 9000 }, moves: [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [0, 0, -3], f: 300 }] }] };
for (const kind of ['grbl', 'fanuc', 'linuxcnc', 'heidenhain']) {
  const plain = PO.post(prog, { post: kind, name: 'Part' }).text.split('\n'), noted = PO.post(prog, { post: kind, name: 'Part', note: 'posted with 1 open finding of the check' }).text.split('\n');
  const at = noted.findIndex((l) => /open finding/.test(l));
  ok(noted.length === plain.length + 1 && at >= 0 && at <= 2, `${kind}: one line more, at the top (line ${at})`);
  if (kind === 'heidenhain') ok(noted.slice(0, -1).every((l, i) => l.startsWith(i + ' ')), 'heidenhain: the block numbers stay in step');
  else ok(noted.filter((_, i) => i !== at).join('\n') === plain.join('\n'), `${kind}: otherwise identical`);
}

console.log(`${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
