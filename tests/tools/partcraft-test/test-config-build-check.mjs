#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-config-build-check.mjs — 0.16 MW.1123 (config-build-check.js): a configuration row is built off to the side and judged;
 * a stub build fails one feature for one value. The failing feature is named, an empty mesh is "no solid", the row's own off
 * list is honored, `outside` is a note, the stamp changes when a value or a feature changes, the open part is not touched, and
 * the assistant's config_save refuses a row that breaks a rule and says whether the row builds.
 *   node tools/partcraft-test/test-config-build-check.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holedPlate } from './param-sweep-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function runConfigBuildCheckTests({ ok, section }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const CB = await import(DEV + 'config-build-check.js');
  const FE = await import(DEV + 'feature-edit.js');
  const { part, ids } = await holedPlate();
  const feat = (p, id) => p.features.find((f) => f.id === id);

  section('config-build-check: a row that builds, and one that does not');
  const calls = [];
  // the extrude "fails" at a thickness of 10 or more; the hole fails when 5 holes or more are asked for and it is on
  const build = async (p) => {
    calls.push(structuredClone(p.params.vars.map((v) => [v.name, v.expr])));
    const depth = feat(p, ids.extrude).depth, results = new Map(p.features.map((f) => [f.id, { status: 'ok' }]));
    if (depth >= 10) results.set(ids.extrude, { status: 'error', message: 'The depth is too large for the walls.' });
    const holes = feat(p, ids.row).count;
    if (holes >= 5 && !feat(p, ids.hole).suppressed) results.set(ids.hole, { status: 'error', message: 'No room for the holes.' });
    return { results, mesh: { positions: new Float32Array(9), indices: new Uint32Array(3) } };
  };
  const before = JSON.stringify(part);
  const good = await CB.rowBuilds(part, { name: 'Thin', values: { thickness: 6 } }, { build });
  ok(good.ok === true && good.feature === '' && good.outside.length === 0, 'a row with good sizes builds');
  const bad = await CB.rowBuilds(part, { name: 'Fat', values: { thickness: 12 } }, { build });
  ok(bad.ok === false && bad.feature === feat(part, ids.extrude).name && /too large/.test(bad.message), 'a failing feature is named with its reason: ' + bad.feature + ': ' + bad.message);
  ok(JSON.stringify(part) === before, 'the open part is not changed');

  section('config-build-check: no solid, rules, off list');
  const empty = await CB.rowBuilds(part, { name: 'Empty', values: { thickness: 6 } }, { build: async (p) => ({ results: new Map(p.features.map((f) => [f.id, { status: 'ok' }])), mesh: { positions: new Float32Array(0), indices: new Uint32Array(0) } }) });
  ok(empty.ok === false && empty.feature === '' && empty.message === I18N.t('variants.err.no_solid'), 'an empty mesh is "no solid"');
  const crowded = await CB.rowBuilds(part, { name: 'Crowd', values: { holes: 6 } }, { build });
  ok(crowded.ok === false && crowded.feature === feat(part, ids.hole).name, 'a row that asks for 6 holes fails at the hole');
  const off = await CB.rowBuilds(part, { name: 'Crowd off', values: { holes: 6 }, off: [ids.hole] }, { build });
  ok(off.ok === true, 'the same values build when the row turns the hole off');
  const ruled = structuredClone(part);
  ruled.rules = [{ id: 'r1', when: 'thickness > 8', then: 'refuse', message: 'Too thick.' }];
  const refused = await CB.rowBuilds(ruled, { name: 'Fat', values: { thickness: 9 } }, { build });
  ok(refused.ok === false && /Too thick/.test(refused.message), 'a row a rule refuses is not built: ' + refused.message);
  const thrower = await CB.rowBuilds(part, { name: 'T', values: { thickness: 6 } }, { build: async () => { throw new Error('kernel stopped'); } });
  ok(thrower.ok === false && thrower.message === 'kernel stopped', 'a build that throws is a failed row');

  section('config-build-check: outside the slider, the queue, the stamp');
  const slid = structuredClone(part);
  slid.params.vars.find((v) => v.name === 'thickness').slider = { min: 2, max: 8 };
  const wide = await CB.rowBuilds(slid, { name: 'Wide', values: { thickness: 7.5 } }, { build });
  const out = await CB.rowBuilds(slid, { name: 'Out', values: { thickness: 9 } }, { build });
  ok(wide.outside.length === 0 && out.ok === true && out.outside.length === 1 && out.outside[0].name === 'thickness' && out.outside[0].min === 2 && out.outside[0].max === 8, 'a value outside the slider is a note, not a failure');
  calls.length = 0;
  const seen = [];
  const all = await CB.rowsBuild(part, [{ name: 'A', values: { thickness: 4 } }, { name: 'B', values: { thickness: 11 } }, { name: 'C', values: { thickness: 5 } }], { build, progress: (i, n, name) => seen.push(i + '/' + n + name) });
  ok(all.length === 3 && all.map((r) => r.ok).join() === 'true,false,true' && all[1].name === 'B' && calls.length === 3, 'rowsBuild gives a result per row, one build each');
  ok(seen.join() === '0/3A,1/3B,2/3C', 'progress is told before each row');
  let n = 0;
  const some = await CB.rowsBuild(part, [{ name: 'A', values: { thickness: 4 } }, { name: 'B', values: { thickness: 5 } }], { build, shouldStop: () => n++ >= 1 });
  ok(some.length === 1, 'Stop ends the run after the row in hand');
  const row = { name: 'R', values: { thickness: 6 } }, s0 = CB.stampOf(part, row);
  ok(s0 === CB.stampOf(structuredClone(part), { name: 'R', values: { thickness: 6 } }), 'the stamp is the same for the same row and part');
  ok(s0 !== CB.stampOf(part, { name: 'R', values: { thickness: 7 } }), 'the stamp changes with a value');
  ok(s0 !== CB.stampOf(part, { name: 'R', values: { thickness: 6 }, off: [ids.hole] }), 'the stamp changes with the off list');
  const moved = structuredClone(part); feat(moved, ids.hole).d = 7;
  ok(s0 !== CB.stampOf(moved, row), 'the stamp changes when a feature changes');
  const fewer = structuredClone(part); fewer.features.pop();
  ok(s0 !== CB.stampOf(fewer, row), 'the stamp changes when a feature is removed');

  section('config_save: rules first, then the build');
  const tool = FE.TOOL_DEFS.find((d) => d.name === 'config_save');
  ok(/builds: true or false/.test(tool.description), 'the tool description says what it answers');
  const mk = (p, withBuild) => {
    const state = { part: p, commits: 0 };
    return { state, ctx: { prefix: 'a: ', part: () => state.part, regen: () => ({ results: new Map(), mesh: null }), built: async () => {}, commit: (l, fn) => { state.commits++; fn(); }, revert: async () => {}, check() {}, buildPart: withBuild ? build : null } };
  };
  const m1 = mk(structuredClone(ruled), true);
  let refusedTool = '';
  try { await tool.exec(m1.ctx, { name: 'Thick', values: { thickness: 9 } }); } catch (e) { refusedTool = e.message; }
  ok(/Too thick/.test(refusedTool) && m1.state.commits === 0 && !m1.state.part.configs, 'a row that breaks a rule is refused with the rule\'s message, nothing saved: ' + refusedTool);
  const m2 = mk(structuredClone(part), true);
  const a2 = await tool.exec(m2.ctx, { name: 'Fat', values: { thickness: 12 } });
  ok(a2.builds === false && a2.fails?.feature === feat(part, ids.extrude).name && m2.state.part.configs.rows.some((r) => r.name === 'Fat'), 'a row that does not build is saved and the answer says which feature fails');
  const a3 = await tool.exec(m2.ctx, { name: 'Thin', values: { thickness: 5 } });
  ok(a3.builds === true && !a3.fails, 'a row that builds answers builds: true');
  const m4 = mk(structuredClone(part), false);
  const a4 = await tool.exec(m4.ctx, { name: 'Any', values: { thickness: 5 } });
  ok(a4.builds === null && /could not be tried/.test(a4.note), 'no builder: builds null with a note');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runConfigBuildCheckTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
