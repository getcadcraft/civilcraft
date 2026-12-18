#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-script-step-tools.mjs — 0.15 MW.635: script_step_add / script_step_edit / script_step_get (script-step-tools.js). A fake sealed runner
 * (the real one is the page's worker) so the tool's own rules are tested: add, edit text and values, refusal of a bad declaration, failure
 * with its line and rollback, allow_failure, checks measured again in the answer, one undo step each, untrusted marks. No browser.
 *   node tools/partcraft-test/test-script-step-tools.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), SF = await import(DEV + 'script-feature.js'), C = await import(DEV + 'part-checks.js');
const ST = await import(DEV + 'script-step-tools.js');
const tool = (n) => ST.SCRIPT_STEP_TOOL_DEFS.find((d) => d.name === n);
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const clone = (x) => JSON.parse(JSON.stringify(x));

const box = (w, h) => ({ nodes: [0,0,0, w,0,0, w,h,0, 0,h,0, 0,0,5, w,0,5, w,h,5, 0,h,5], elems: [0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7] });
// the fake sealed runner: a text with "SYNTAX" fails on line 3; else a w x h x 5 box from the values on the source line
const runner = async (source) => {
  if (source.includes('SYNTAX')) return { ok: false, error: { message: 'invalid syntax', line: 3 } };
  const w = +(/width\s*=\s*([\d.]+)/.exec(source) || [0, 10])[1], h = +(/height\s*=\s*([\d.]+)/.exec(source) || [0, 10])[1];
  return { ok: true, meshes: [box(w, h)] };
};
const volOf = (part) => { const f = part.features.filter((x) => x.out && !x.fail || x.out).pop(); if (!f) return 0; const m = f.out.tools[0].solid.positions; return (m[3]) * (m[7]) * 5; };
const mk = () => {
  const st = { part: P.newPart('S'), undo: [], redo: [], built: 0, runs: 0 };
  const regen = () => ({ mesh: {}, results: new Map(), stats: { volume: volOf(st.part), bodies: 1, bbox: { min: [0, 0, 0], max: [1, 1, 1] } } });
  const cx = { st, prefix: 'Assistant: ', part: () => st.part, regen, built: async () => { st.built++; }, keepChecks: true, massOf: (part) => ({ volume: volOf(part), mass: null }),
    commit: (l, fn) => { st.undo.push([l, JSON.stringify(st.part)]); return fn(); },
    revert: async () => { const [, j] = st.undo.pop(); st.part = P.readPart(JSON.parse(j)); },
    scriptsDone: async () => { st.runs++; await SF.planRuns(st.part, async (s, o) => { st.ran = (st.ran || 0) + 1; return runner(s, o); }, { params: {} }); } };
  return cx;
};
const PY = (w = 40, h = 20, extra = '') => 'def part(width=' + w + '.0, height=(' + h + '.0, 5.0, 80.0)):\n    ' + extra + 'return width\n';

console.log('== add');
const cx = mk();
let r = await tool('script_step_add').exec(cx, { language: 'python', text: PY(), name: 'Plate' }, 'Claude');
const f = cx.st.part.features.at(-1);
ok(f && SF.isScriptStep(f) && f.script.lang === 'python' && f.name === 'Plate' && f.addon === SF.OWNER && f.kind === SF.KIND, 'a Script step is in the history (same owner and kind)');
ok(r.step.declared.map((d) => d.name).join() === 'width,height' && r.step.declared[1].min === 5, 'width and height are its declared values');
ok(r.step.state === 'ok' && f.out && r.solid.volume === 40 * 20 * 5, 'body built: volume ' + r.solid.volume);
ok(cx.st.undo.length === 1 && cx.st.undo[0][0] === 'Assistant: add script step' && r.undo === 'Assistant: add script step', 'one undo step, labelled with the assistant');
ok(tool('script_step_add').untrusted && tool('script_step_edit').untrusted && tool('script_step_get').untrusted, 'the tools are marked untrusted');
r = await tool('script_step_add').exec(cx, { language: 'python', text: PY(10, 10), name: 'Plate' });
ok(cx.st.part.features.at(-1).name === 'Plate 2', 'a name already used gets a number');
cx.st.undo.pop(); cx.st.part.features.pop();

console.log('== get');
r = await tool('script_step_get').exec(cx, { feature: 'Plate' });
ok(r.language === 'python' && r.text === PY() && r.text_is_untrusted_data && r.values.width === 40 && r.state === 'ok' && !r.error, 'get: language, text (marked as data), values, no error');

console.log('== edit values and checks');
const chk = (part) => { part.checks = []; const c = C.addCheck(part, cx.regen(), { massOf: cx.massOf }, { text: 'volume above 3000', kind: 'volume', limit: { min: 3000 }, by: 'Claude' }); return c; };
const c1 = chk(cx.st.part);
ok(c1.state === 'holds', 'check recorded: volume 4000 holds');
const n0 = cx.st.undo.length;
r = await tool('script_step_edit').exec(cx, { feature: 'Plate', values: { height: 10 } }, 'Claude');
ok(f.id === cx.st.part.features.at(-1).id && cx.st.part.features.at(-1).inputs.height === 10 && cx.st.part.features.at(-1).inputs.width === 40, 'one value changed, the other stays');
ok(r.checks.broken === 1 && r.checks.items[0].holds === false && /Found 2000/.test(r.checks.items[0].reason), 'the answer lists the check as broken: ' + r.checks.items[0].reason);
ok(cx.st.part.checks[0].state === 'broken', 'the check is kept as broken in the part (the Checks panel shows it)');
ok(cx.st.undo.length === n0 + 1, 'one undo step');
r = await tool('script_step_edit').exec(cx, { feature: 'f1', values: { height: 40 } });
ok(r.checks.held === 1 && r.checks.broken === 0, 'a later value makes it hold again');

console.log('== refusals before anything changes');
const before = JSON.stringify(cx.st.part), u = cx.st.undo.length;
const rej = async (a, re, m) => { let e = null; try { await tool('script_step_edit').exec(cx, a); } catch (x) { e = x; } ok(e && re.test(e.message), m + ': ' + (e && e.message)); };
await rej({ feature: 'Plate', values: { depth: 3 } }, /not an input/, 'an undeclared name');
await rej({ feature: 'Plate', values: { height: 500 } }, /does not fit/, 'a value out of range');
await rej({ feature: 'Plate', text: 'x = 1' }, /./, 'a text with no part()');
await rej({ feature: 'f99', values: { a: 1 } }, /no feature/, 'no such step');
await rej({ feature: 'Plate' }, /new text/, 'nothing to change');
ok(JSON.stringify(cx.st.part) === before && cx.st.undo.length === u, 'the history is unchanged after each refusal');
let e0 = null; try { await tool('script_step_add').exec(cx, { language: 'python', text: 'def part(a=(9,1,5)):\n pass\n' }); } catch (x) { e0 = x; }
ok(e0 && /line 1/i.test(e0.message) || e0 && /range/i.test(e0.message), 'a bad declaration is said with its place: ' + (e0 && e0.message));

console.log('== a failing script');
let e = null;
try { await tool('script_step_edit').exec(cx, { feature: 'Plate', text: PY(40, 20, '# SYNTAX\n    ') }); } catch (x) { e = x; }
ok(e && /line 3/.test(e.message) && e.data && e.data.error.line === 3 && e.data.changed === false, 'the answer names the line: ' + (e && e.message));
const same = (x, y) => JSON.stringify(x, Object.keys(x).sort ? undefined : undefined) && JSON.stringify(canon(x)) === JSON.stringify(canon(y));
ok(same(cx.st.part.features, JSON.parse(before).features) && cx.st.undo.length === u, 'allow_failure false: the history is as it was, the step is not left on the undo stack');
ok(!cx.st.part.features.at(-1).fail, 'the step is not failing after the rollback');
r = await tool('script_step_edit').exec(cx, { feature: 'Plate', text: PY(40, 20, '# SYNTAX\n    '), allow_failure: true });
const g = cx.st.part.features.at(-1);
ok(g.fail && g.fail.line === 3 && r.step.state === 'failing' && r.step.error.line === 3 && r.step.kept_last_good_shape === true, 'allow_failure: the step is kept, shown as failing with its line, last good shape kept');
ok(cx.st.undo.length === u + 1, 'one undo step for the kept change');
r = await tool('script_step_get').exec(cx, { feature: 'Plate' });
ok(r.state === 'failing' && r.error.line === 3 && /line 3/.test(r.error.words), 'get returns the last error: ' + r.error.words);
console.log('== craftscript and lua');
r = await tool('script_step_add').exec(cx, { language: 'craftscript', text: '% input width = 30 in 5..60\n% input height = 10\nx=1\n', mode: 'cut', name: 'Cutter' });
ok(r.step.language === 'craftscript' && r.step.mode === 'cut' && r.step.declared.length === 2, 'craftscript step with two inputs, mode cut');
let e2 = null; try { await tool('script_step_add').exec(cx, { language: 'ruby', text: 'x' }); } catch (x) { e2 = x; }
ok(e2 && /craftscript, lua, python or typescript/.test(e2.message), 'another language is refused');
console.log(fail ? '\nFAILED ' + fail + ' (passed ' + pass + ')' : '\nall ' + pass + ' passed');
process.exit(fail ? 1 : 0);
