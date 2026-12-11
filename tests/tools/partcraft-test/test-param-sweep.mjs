#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-param-sweep.mjs — 0.14 MW.263 (parameter sweep; param-sweep.js): the plan (one and two parameters, lists, the cap, what is
 * not offered), a run on a small plate against known volumes, masses, areas, sizes and centers, failing rows (a refused value,
 * a feature that fails, a rule), Stop, the open part left alone, tinting and sorting, CSV, the configuration of a row and the
 * settings kept with the part. Mesh kernel; a few seconds.
 *   node tools/partcraft-test/test-param-sweep.mjs [--verbose]    (or runParamSweepTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holedPlate } from './param-sweep-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runParamSweepTests({ ok, section }) {
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const CF = await import(DEV + 'configs.js');
  const SW = await import(DEV + 'param-sweep.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const build = async (p) => K.regenerate(p, M, { checkpoints: false });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const rel = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const { part } = await holedPlate();
  const range = (name, start, end, steps) => ({ name, mode: 'range', start: String(start), end: String(end), steps: String(steps) });

  section('parameter sweep: the plan (param-sweep.js)');
  ok(same(SW.sweepable(part.params).map((v) => v.name), ['thickness', 'holes']), 'plain numbers are offered; a formula (weight_note) is not');
  const one = SW.sweepPlan(part.params, [range('thickness', 2, 10, 5)]);
  ok(one.ok && same(one.rows.map((r) => r.thickness), [2, 4, 6, 8, 10]) && one.total === 5 && !one.capped, 'thickness 2 to 10 in 5 steps: 2, 4, 6, 8, 10');
  const two = SW.sweepPlan(part.params, [range('thickness', 2, 10, 5), range('holes', 2, 6, 3)]);
  ok(two.ok && two.rows.length === 15 && same(two.rows.slice(0, 4), [{ thickness: 2, holes: 2 }, { thickness: 2, holes: 4 }, { thickness: 2, holes: 6 }, { thickness: 4, holes: 2 }]), 'with holes 2 to 6 in 3: 15 rows, the first parameter slowest');
  const list = SW.sweepPlan(part.params, [{ name: 'thickness', mode: 'list', list: '3, 5; 8 3' }]);
  ok(list.ok && same(list.rows.map((r) => r.thickness), [3, 5, 8]), 'a list: commas, semicolons or spaces, a repeat once');
  ok(same(SW.specValues(range('thickness', 1, 2, 4)).values, [1, 1.33333333333, 1.66666666667, 2]) && same(SW.specValues(range('thickness', 5, 1, 3)).values, [5, 3, 1]), '12 significant digits; a range may run down');
  const big = SW.sweepPlan(part.params, [range('thickness', 1, 50, 50), range('holes', 1, 6, 6)]);
  ok(big.ok && big.capped && big.total === 300 && big.rows.length === 200, 'more than 200 combinations: 200 rows, and the total is said');
  ok(SW.sweepPlan(part.params, [range('thickness', 2, 10, 100000)]).rows.length === 200, 'a huge step count is cut without making a huge list');
  const bad = [[], [range('weight_note', 1, 2, 2)], [range('nope', 1, 2, 2)], [range('holes', 1, 2, 2), range('holes', 1, 2, 2)], [range('holes', 1, 2, 1)], [range('holes', 3, 3, 2)], [range('holes', 'x', 3, 2)], [{ name: 'holes', mode: 'list', list: '2, two' }], [{ name: 'holes', mode: 'list', list: ' ' }]];
  ok(bad.every((s) => { const r = SW.sweepPlan(part.params, s); return !r.ok && r.errors.length >= 1 && !r.rows.length; }), 'nothing picked, a formula, an unknown name, a name twice, one step, no range, words: refused in words');

  section('parameter sweep: the run and its measures');
  const before = P.toJSON(part);
  const run = await SW.runSweep(part, one.rows, { build });
  ok(run.results.length === 5 && run.results.every((r) => r.ok) && !run.stopped, 'five rows built: ' + run.results.map((r) => r.message).join(''));
  ok(P.toJSON(part) === before, 'the open part is unchanged');
  const hole = 0.5 * 64 * 9 * Math.sin((2 * Math.PI) / 64);   // a Ø6 hole at 64 segments
  const vol = (t, n) => (6000 - n * hole) * t;
  ok(run.results.every((r) => rel(r.volume, vol(r.values.thickness, 2), 2e-4)), 'volumes: (100·60 − 2 holes) × thickness: ' + run.results.map((r) => r.volume.toFixed(1)).join(', '));
  const steps = run.results.slice(1).map((r, i) => r.volume - run.results[i].volume);
  ok(steps.every((d) => d > 0 && rel(d, steps[0], 1e-6)), 'volume rises in equal steps');
  ok(run.results.every((r) => rel(r.mass, r.volume * 2.7 / 1000, 1e-12)), 'mass from the part\'s material (2.7 g/cm³)');
  const r10 = run.results[4];
  const sizes = [r10.sizeX, r10.sizeY, r10.sizeZ].sort((a, b) => a - b);
  ok(rel(sizes[0], 10) && rel(sizes[1], 60) && rel(sizes[2], 100), 'size of the thickest: 100 × 60 × 10');
  const perim = 2 * 64 * 3 * Math.sin(Math.PI / 64);
  ok(rel(r10.area, 2 * (6000 - 2 * hole) + 2 * 160 * 10 + 2 * perim * 10, 2e-4), 'surface area of the thickest: ' + r10.area.toFixed(2));
  const com = [r10.comX, r10.comY, r10.comZ];
  ok(com.every(Number.isFinite) && com.some((c) => rel(c, 5, 1e-3)), 'center of mass is half the thickness up: ' + com.map((c) => c.toFixed(3)).join(', '));
  ok(run.results.every((r) => r.svg?.startsWith('<svg') && r.conditions === null), 'a picture each; no conditions column without conditions');
  const bare = structuredClone(part); delete bare.material;
  ok((await SW.runSweep(bare, one.rows.slice(0, 1), { build, pictures: false })).results[0].mass === null, 'without a material there is no mass');

  const fifteen = (await SW.runSweep(part, two.rows, { build, pictures: false })).results;
  ok(fifteen.length === 15 && fifteen.every((r) => r.ok && rel(r.volume, vol(r.values.thickness, r.values.holes), 2e-4)), 'fifteen rows, each with its own holes and thickness');
  const sorted = SW.sortResults(fifteen, 'mass', 1);
  const ext = SW.extremes(fifteen);
  ok(sorted[0].values.thickness === 2 && sorted[0].values.holes === 6 && SW.isExtreme(ext, 'mass', sorted[0].mass) === 'min' && SW.isExtreme(ext, 'mass', sorted[14].mass) === 'max' && SW.isExtreme(ext, 'mass', sorted[7].mass) === null, 'sorted by mass: 2 thick with 6 holes is the lightest and tinted as such');
  ok(!ext.sizeX || !ext.sizeZ || !ext.sizeY, 'a column where every row is equal is not tinted');
  ok(same(SW.sortResults(fifteen, 'p:holes', -1).slice(0, 2).map((r) => r.values.holes), [6, 6]), 'sorting by a parameter');

  section('parameter sweep: rows that fail, Stop, conditions');
  const half = (await SW.runSweep(part, [{ thickness: 2 }, { thickness: -1 }, { thickness: 3 }], { build, pictures: false })).results;
  ok(half[0].ok && !half[1].ok && half[2].ok && half[1].message && half[1].volume === null, 'a value a feature cannot take fails that row only: ' + half[1].message);
  ok(SW.sortResults(half, 'volume', 1)[2] === half[1], 'a failed row sorts last');
  const rounded = (await SW.runSweep(part, [{ holes: 2.5 }], { build, pictures: false })).results[0];
  ok(rounded.ok && /2\.5/.test(rounded.adjusted) && /3/.test(rounded.adjusted) && rel(rounded.volume, vol(4, 3), 2e-4), 'a count that is not whole is built rounded, and the row says so: ' + rounded.adjusted);
  const stub = async (p) => { const r = await build(p); const f = p.features.find((x) => x.type === 'lpattern'); if (f.count === 3) r.results.set(f.id, { status: 'error', message: 'cannot do three' }); return r; };
  const failing = (await SW.runSweep(part, [{ holes: 2 }, { holes: 3 }, { holes: 4 }], { build: stub, pictures: false })).results;
  ok(failing[0].ok && !failing[1].ok && failing[1].feature === part.features.at(-1).name && failing[1].message === 'cannot do three' && failing[2].ok, 'a feature that fails is named: ' + failing[1].feature);
  const thrown = (await SW.runSweep(part, [{ holes: 2 }], { build: async () => { throw new Error('kernel gone'); } })).results;
  ok(!thrown[0].ok && thrown[0].message === 'kernel gone', 'a build that throws fails the row');
  const ruled = structuredClone(part); ruled.rules = [{ id: 'r1', when: 'thickness > 6 and holes > 2', then: 'refuse', message: 'No more holes in thick plate' }];
  const rr = (await SW.runSweep(ruled, [{ thickness: 8, holes: 4 }, { thickness: 4, holes: 4 }], { build, pictures: false })).results;
  ok(!rr[0].ok && rr[0].message.includes('No more holes') && rr[1].ok, 'a rule refuses a row in its own words');
  const signal = { aborted: false };
  const stopped = await SW.runSweep(part, two.rows, { build, pictures: false, signal, onRow: (r, i) => { if (i === 3) signal.aborted = true; } });
  ok(stopped.stopped && stopped.results.length === 4, 'Stop keeps the finished rows');
  const cond = structuredClone(part); cond.expects = [{ id: 'e1', kind: 'volume', op: '<', value: 30000 }];
  const cr = (await SW.runSweep(cond, [{ thickness: 4 }, { thickness: 8 }], { build, pictures: false })).results;
  ok(cr[0].conditions.ok && !cr[1].conditions.ok && cr[1].conditions.failed.length === 1, 'a "must stay true" condition is checked on each row');
  let exact = 0;
  const er = (await SW.runSweep(part, [{ thickness: 4 }], { build, pictures: false, massProps: async () => { exact++; return { volume: 123, area: 45, centre: [1, 2, 3] }; } })).results[0];
  ok(exact === 1 && er.volume === 123 && er.area === 45 && same([er.comX, er.comY, er.comZ], [1, 2, 3]), 'the exact kernel\'s mass properties are used when handed in');

  section('parameter sweep: CSV, configurations, settings kept with the part');
  const csv = SW.sweepCsv(['thickness'], half);
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
  ok(lines[0].startsWith('thickness,built,volume_mm3,mass_g,area_mm2,size_x_mm') && lines.length === 4 && lines[1].startsWith('2,yes,') && /^-1,no,,/.test(lines[2]), 'CSV: a line per finished row, the failed one with no numbers');
  const quoted = SW.sweepCsv(['thickness'], [{ ...half[1], feature: '=HYPERLINK(1)', message: 'a, "b"' }]);
  ok(quoted.includes("'=HYPERLINK(1)") && quoted.includes('"a, ""b"""'), 'CSV quotes commas and quotes and defuses a formula');
  const name = SW.configName(part, { thickness: 6, holes: 4 });
  const row = SW.configRow(part, { thickness: 6, holes: 4 }, name);
  ok(name === 'thickness 6, holes 4' && same(row.values, { thickness: 6, holes: 4 }) && P.toJSON(part) === before, 'a configuration of a row: ' + name);
  const taken = structuredClone(part); taken.configs = CF.saveRow(null, { name, values: { thickness: 1, holes: 1 } });
  ok(SW.configName(taken, { thickness: 6, holes: 4 }) === name + ' (2)', 'a name already used for other values gets (2)');
  const kept = structuredClone(part);
  kept.paramSweep = { specs: [{ name: 'thickness', mode: 'range', start: '2', end: '10', steps: '5', list: '' }] };
  const back = P.readPart(P.toJSON(kept));
  ok(same(back.paramSweep, kept.paramSweep) && P.readPart(before).paramSweep === undefined, 'the settings are saved with the part; a part without them reads as before');
  const hostile = JSON.parse(P.toJSON(kept)); hostile.paramSweep = { specs: [null, { name: 5 }, { name: 'x'.repeat(500), mode: 'evil', list: {} }] };
  const h = P.readPart(JSON.stringify(hostile)).paramSweep;
  ok(h.specs.length === 1 && h.specs[0].name.length === 40 && h.specs[0].mode === 'range', 'damaged settings are cleaned');
  const controlled = structuredClone(part);
  controlled.configs = CF.saveRow(null, { name: 'No holes', values: {}, off: [controlled.features.at(-1).id] });
  controlled.features.at(-1).suppressed = true;
  const off = (await SW.runSweep(controlled, [{ thickness: 4 }], { build, pictures: false })).results[0];
  ok(off.ok && rel(off.volume, vol(4, 1), 2e-4), 'a feature that is off stays off in a part whose configurations control features');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runParamSweepTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
