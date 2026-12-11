#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part-checks.mjs — 0.14 MW.397: checks an assistant records about the part (part-checks.js, check-tools.js): every kind with a known
 * answer on a real mesh build (a 40 x 30 x 10 block with a Ø8 hole), the three states, out of date after an edit, a lost name, refusal
 * texts, the 200 limit, save and open again, an older reader. No browser.
 *   node tools/partcraft-test/test-part-checks.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const C = await import(DEV + 'part-checks.js'), CT = await import(DEV + 'check-tools.js'), AG = await import(DEV + 'agents.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const mk = (w, hole = true) => {
  const part = P.newPart('B'), a = S.newSketch(); S.addRect(a, [0, 0], [w, 30]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }), e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  if (hole) { const b = S.newSketch(); S.addPoint(b, 20, 15); const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true }); }
  return part;
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const LK = await import(DEV + 'look-tools.js');
const fns = { massOf: AG.massOf, measureOf: LK.measureOf };
const t0 = Date.now();
const p40 = mk(40), r40 = K.regenerate(p40, M);
const face = (r, name) => r.faces.findIndex((f) => f.name === name);
const W = ['F' + face(r40, 'f2.side:l12'), 'F' + face(r40, 'f2.side:l6')];
ok(W.every((h) => h !== 'F-1'), 'the block has its two width faces: ' + W);

// a ctx like the headless one: a part, a rebuild, an undo stack; counts rebuilds
const ctxOf = (part, regen) => { const st = { part, regen, undo: [], built: 0 }; return { st, prefix: 'Assistant: ', part: () => st.part, regen: () => st.regen, built: async () => { st.built++; }, massOf: AG.massOf,
  change: (label, fn) => { st.undo.push([label, JSON.stringify(st.part)]); return fn(); } }; };

console.log('== the tools, acceptance steps 1 to 4');
const cx = ctxOf(p40, r40);
const tool = (n) => CT.CHECK_TOOL_DEFS.find((d) => d.name === n);
let r = await tool('check_add').exec(cx, { text: 'the block is 40 mm wide', kind: 'distance', a: W[0], b: W[1], value: 40, tol: 0.1 }, 'Claude');
ok(r.check.state === 'holds' && near(r.check.found, 40) && /^Holds/.test(r.result) && r.check.by === 'Claude', 'width 40: holds, found 40: ' + r.result);
ok(cx.st.undo.length === 1 && cx.st.undo[0][0] === 'Assistant: add check', 'one undo step, labelled with the assistant (the ctx has no rebuild to call)');
ok(r.check.a.features.length > 0 && r.check.a.name === 'f2.side:l12', 'what it is on is named: ' + JSON.stringify(r.check.a));
r = await tool('check_add').exec(cx, { text: 'the block is 41 mm wide', kind: 'distance', a: W[0], b: W[1], value: 41, tol: 0.1 });
ok(r.check.state === 'broken' && /^Broken: Found 40/.test(r.result) && /41 ± 0.1/.test(r.check.reason), 'a limit the part does not meet is stored broken and the result says so: ' + r.result);
let l = await tool('checks_list').exec(cx, {});
ok(l.counts.holds === 1 && l.counts.broken === 1 && l.checks.length === 2, 'list: ' + JSON.stringify(l.counts));
r = await tool('check_remove').exec(cx, { id: 'c2' });
ok(r.counts.all === 1, 'removed c2');

console.log('== a change: out of date, broken, undo, holds');
const p42 = mk(42); p42.checks = clone(cx.st.part.checks);
const cx42 = ctxOf(p42, K.regenerate(p42, M));
l = await tool('checks_list').exec(cx42, {});
ok(l.checks[0].state === 'stale' && l.checks[0].out_of_date && l.counts.stale === 1, 'after the width change: stale (Out of date) before any check');
ok(p42.checks[0].state === 'holds', 'listing wrote nothing');
r = await tool('checks_verify').exec(cx42, {});
ok(r.checks[0].state === 'broken' && near(r.checks[0].found, 42) && /Found 42/.test(r.checks[0].reason) && /40 ± 0.1/.test(r.checks[0].reason), 'check again: broken, found 42, limit 40 ± 0.1: ' + r.checks[0].reason);
const back = mk(40); back.checks = clone(p42.checks);
const cxb = ctxOf(back, K.regenerate(back, M));
ok((await tool('checks_list').exec(cxb, {})).checks[0].state === 'broken', 'a broken check stays broken until measured again');
back.checks[0].state = 'holds'; back.checks[0].basis = 'x';   // as an undo brings back a holds of another print
ok((await tool('checks_list').exec(cxb, {})).checks[0].state === 'stale', 'a holds of another print reads stale');
r = await tool('checks_verify').exec(cxb, { id: 'c1' });
ok(r.checks[0].state === 'holds' && near(r.checks[0].found, 40) && /^Holds/.test(r.checks[0].result), 'check again: holds');
ok(C.counts(back).holds === 1, 'counts: one holds');

console.log('== a lost name');
const hole = ['F' + face(r40, 'f4.wall:p1')];
const cxh = ctxOf(mk(40), r40);
r = await tool('check_add').exec(cxh, { text: 'the hole is 4 mm in radius', kind: 'size', a: hole[0], which: 'radius', value: 4, tol: 0.05 });
ok(r.check.state === 'holds' && near(r.check.found, 4, 0.05), 'hole radius 4 holds (found ' + r.check.found + ')');
const solid = mk(40, false); solid.checks = clone(cxh.st.part.checks);
const cxs = ctxOf(solid, K.regenerate(solid, M));
r = await tool('checks_verify').exec(cxs, {});
ok(r.checks[0].state === 'broken' && r.checks[0].reason === 'The face is not there any more.' && r.checks[0].found === null, 'hole deleted: broken, "the face is not there any more"');

console.log('== every kind with a known answer');
const add = (part, regen, o) => C.addCheck(part, regen, fns, o);
const ref = (v, w) => { const c = clone(cx.st.part); return v; };
const on = (h, kind = 'face') => CT.CHECK_TOOL_DEFS && null;
const pk = clone(p40); delete pk.checks; pk.material = { name: 'Steel', density: 7.85 };
const rk = K.regenerate(pk, M);
const addT = async (o) => { const c = ctxOf(pk, rk); const x = await tool('check_add').exec(c, o); return x.check; };
let c = await addT({ text: 'angle', kind: 'angle', a: W[0], b: W[1], value: 180, tol: 0.01 });
ok(c.state === 'holds' && near(c.found, 180, 0.01), 'angle between opposite faces 180: ' + c.found);
c = await addT({ text: 'area', kind: 'size', a: 'F' + face(r40, 'f2.start'), which: 'area', min: 1140, max: 1200 });
ok(c.state === 'holds' && near(c.found, 1200 - Math.PI * 16, 1), 'area of the start face 1200 − 16π (found ' + c.found + ')');
c = await addT({ text: 'volume', kind: 'volume', value: 11497.3, tol: 60 });
ok(c.state === 'holds' && near(c.found, (1200 - Math.PI * 16) * 10, 60), 'volume (found ' + c.found + ')');
c = await addT({ text: 'mass', kind: 'mass', value: 90.25, tol: 0.6 });
ok(c.state === 'holds' && near(c.found, (1200 - Math.PI * 16) * 10 * 7.85e-3, 0.6) && c.unit === 'g', 'mass in grams (found ' + c.found + ')');
c = await addT({ text: 'box x', kind: 'box', which: 'x', value: 40 });
ok(c.state === 'holds' && near(c.found, 40, 1e-4), 'box x 40');
c = await addT({ text: 'box z', kind: 'box', which: 'z', max: 9 });
ok(c.state === 'broken' && near(c.found, 10, 1e-4) && /at most 9/.test(c.reason), 'box z 10 against at most 9: broken: ' + c.reason);
const pn = clone(p40); delete pn.checks;
c = (await tool('check_add').exec(ctxOf(clone(pn), r40), { text: 'mass', kind: 'mass', value: 90 })).check;
ok(c.state === 'broken' && /no material/.test(c.reason), 'no material: the mass check is broken, not holds: ' + c.reason);
c = (await tool('check_add').exec(ctxOf(clone(pn), r40), { text: 'clash', kind: 'no_clashes' })).check;
ok(c.state === 'broken' && /assembly/.test(c.reason), 'no_clashes with no assembly: broken');
let q = clone(pn); let n0 = C.addCheck(q, r40, { ...fns, clashes: () => 0 }, { text: 'no clashes', kind: 'no_clashes' });
ok(n0.state === 'holds' && n0.found === 0, 'no_clashes with 0 clashes holds');
q = clone(pn); n0 = C.addCheck(q, r40, { clashes: () => 2 }, { text: 'no clashes', kind: 'no_clashes' });
ok(n0.state === 'broken' && n0.found === 2, 'no_clashes with 2 clashes: broken');
c = (await tool('check_add').exec(ctxOf(clone(pn), { mesh: null }), { text: 'x', kind: 'volume', value: 1 }).catch((e) => ({ err: e.message })));
ok(c.check?.state === 'broken' && /no solid/.test(c.check.reason), 'no build: a volume check is broken with the reason');

console.log('== refusals and limits');
const refuse = async (o, re, what, part = clone(pn)) => { try { await tool('check_add').exec(ctxOf(part, r40), o); ok(false, what + ': not refused'); } catch (e) { ok(re.test(e.message), what + ': ' + e.message); } };
await refuse({ text: '  ', kind: 'volume', value: 1 }, /needs some text/, 'empty text');
await refuse({ text: 'x', kind: 'volume' }, /Give the limit/, 'no limit');
await refuse({ text: 'x', kind: 'volume', min: 5, max: 2 }, /Give the limit/, 'min above max');
await refuse({ text: 'x', kind: 'distance', a: W[0], value: 1 }, /^b: /, 'distance without b');
await refuse({ text: 'x', kind: 'distance', a: 'F99', b: W[1], value: 1 }, /there is no such face/, 'a face that is not there');
await refuse({ text: 'x', kind: 'size', a: W[0], value: 1 }, /which/, 'size without which');
await refuse({ text: 'x', kind: 'box', value: 1 }, /which/, 'box without which');
const full = clone(pn); for (let i = 0; i < 200; i++) C.addCheck(full, r40, fns, { text: 'v' + i, kind: 'volume', limit: { value: 1 } });
ok(full.checks.length === 200, '200 checks kept');
await refuse({ text: 'one more', kind: 'volume', value: 1 }, /at most 200/, 'the 201st', full);
ok(full.checks.length === 200, 'refusal changed nothing');
const u = ctxOf(clone(pn), r40);
try { await tool('checks_verify').exec(u, { id: 'c9' }); ok(false, 'verify of an unknown id'); } catch (e) { ok(/no check "c9"/.test(e.message), 'unknown id: ' + e.message); }
ok((await tool('checks_verify').exec(u, {})).note === 'The part has no checks.', 'verify with none says so');

console.log('== markStale, save and open again, an older reader');
const sv = clone(p40); delete sv.checks;
C.addCheck(sv, r40, fns, { text: 'width', kind: 'distance', a: CT && C.cleanOn({ kind: 'face', ref: { name: 'f2.side:l12', at: [0, 15, 5] } }), b: C.cleanOn({ kind: 'face', ref: { name: 'f2.side:l6', at: [40, 15, 5] } }), limit: { value: 40, tol: 0.1 }, by: 'Ana' });
ok(sv.checks[0].state === 'holds', 'recorded by ref: holds');
sv.checksAuto = true;
const back2 = P.readPart(P.toJSON(sv));
ok(back2.checks?.length === 1 && back2.checks[0].state === 'holds' && back2.checks[0].found === sv.checks[0].found && back2.checks[0].by === 'Ana' && back2.checksAuto === true, 'save and open: the check, its state and the tick are there');
ok(C.stateOf(back2, back2.checks[0]) === 'holds', 'opened unchanged: still holds (same print)');
ok(C.markStale(back2) === 1 && back2.checks[0].state === 'stale' && C.markStale(back2) === 0, 'markStale: holds → stale, once');
ok(C.verify(back2, r40, fns, {})[0].state === 'holds', 'check again: holds');
const plain = P.readPart(P.toJSON(mk(40)));
ok(!plain.checks && !plain.checksAuto, 'a file without checks opens as before');
const raw = JSON.parse(P.toJSON(sv)); raw.checks.push({ text: 'junk', kind: 'volume' }, { text: 'bad kind', kind: 'zap', limit: { value: 1 } }, 'x');
ok(P.readPart(JSON.stringify(raw)).checks.length === 1, 'broken checks in a file are dropped, the good one kept');
ok(P.toJSON(sv).includes('"checks"') && C.printOf(sv) === C.printOf({ ...sv, checks: [], notes: [{}] }), 'the print ignores the checks and the notes');
const edited = clone(sv); edited.features[0].name = 'x';
ok(C.printOf(edited) !== C.printOf(sv), 'the print changes with an edit');
// the old reader: a reader that does not know the keys builds the part from the rest
const old = JSON.parse(P.toJSON(sv)); delete old.checks; delete old.checksAuto;
ok(P.readPart(JSON.stringify(old)).features.length === sv.features.length, 'the file minus the keys is a part');

const PR = await import(DEV + 'problems-partcraft.js');
const pb = clone(sv); pb.checks[0].state = 'broken';
const probs = PR.pcProblems(pb, null).filter((x) => x.code === 'checks.broken');
ok(probs.length === 1 && probs[0].msg.vars.n === 1 && probs[0].severity === 'warning', 'a broken check is one problem in the problems list');
ok(PR.pcProblems(sv, null).every((x) => x.code !== 'checks.broken') && PR.pcProblems((C.markStale(pb), pb), null).every((x) => x.code !== 'checks.broken') === false, 'holds is none; broken stays one after the part changed');

console.log(`\n${pass} passed, ${fail} failed (${Date.now() - t0} ms)`);
process.exit(fail ? 1 : 0);
