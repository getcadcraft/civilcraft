#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-slow.mjs — 0.13 MW.119: "What makes it slow?" (asm-slow.js). Hand-made assemblies and build results with known counts: shares add
 * to 1, the order, the heavy marks with one, two and five parts, each advice rule just under and just over its threshold, a missing
 * triangle count stays null, the CSV for a worked example, an empty assembly.
 *
 * Worked example (the CSV test): parts Bolt (2 features, 40 tris, 30 ms, 3 copies) and Plate (1 feature, 100 tris, 10 ms, 1 copy):
 *   triangles in all: Bolt 120, Plate 100 = 220; build 40 ms; shares: Bolt 30/40 = 75 % build, 120/220 = 54.5 % tris -> 75 %; Plate 25 % / 45.5 % -> 45.5 %.
 *   Rows sort by the larger figure: Bolt (75), Plate (45.5). CSV:
 *     Part,Features,Build time (ms),Triangles each,Copies,Triangles in all,Share
 *     Bolt,2,30,40,3,120,75 %
 *     Plate,1,10,100,1,100,45.5 %
 *     Total,,40,,4,220,
 *   node tools/partcraft-test/test-asm-slow.mjs   (or runAsmSlowTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(path.resolve(HERE, '../..'), 'public_html/assets/apps/partcraft/dev/');

export async function runAsmSlowTests({ ok, section }) {
  section('MW.119: What makes it slow? (asm-slow.js)');
  const X = await import(DEV + 'asm-slow.js');
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  // spec: [[pid, name, featureTypes[], copies, tris | null, ms | null], ...]
  const make = (spec, { patterns } = {}) => {
    const asm = { parts: {}, instances: [], patterns }, builds = new Map();
    let n = 0;
    for (const [pid, name, types, copies, tris, ms] of spec) {
      asm.parts[pid] = { name, part: { features: types.map((type, k) => ({ id: 'f' + k, type })) } };
      for (let c = 0; c < copies; c++) asm.instances.push({ id: 'i' + (++n), part: pid });
      builds.set(pid, { ms, ...(tris === null ? {} : { stats: { tris } }) });
    }
    return { asm, builds };
  };
  const words = { head: ['Part', 'Features', 'Build time (ms)', 'Triangles each', 'Copies', 'Triangles in all', 'Share'], total: 'Total', dash: '-' };
  const run = (spec, o = {}, mo) => { const { asm, builds } = make(spec, mo); return X.slowReport(asm, builds, o); };
  const codes = (r) => r.advice.map((a) => a.code).sort().join(',');

  // the worked example
  const ex = run([['p1', 'Bolt', ['extrude', 'fillet'], 3, 40, 30], ['p2', 'Plate', ['extrude'], 1, 100, 10]]);
  ok(ex.rows.map((r) => r.name).join() === 'Bolt,Plate', 'worked example: Bolt first');
  ok(ex.totals.parts === 2 && ex.totals.copies === 4 && ex.totals.triangles === 220 && ex.totals.buildMs === 40, 'worked example: totals add up');
  ok(ex.rows[0].trisAll === 120 && ex.rows[0].trisEach === 40 && ex.rows[0].features === 2, 'worked example: triangles in all = each x copies');
  ok(near(ex.rows[0].shareBuild + ex.rows[1].shareBuild, 1) && near(ex.rows[0].shareTris + ex.rows[1].shareTris, 1), 'shares add to 1');
  ok(X.csv(ex, words) === 'Part,Features,Build time (ms),Triangles each,Copies,Triangles in all,Share\nBolt,2,30,40,3,120,75 %\nPlate,1,10,100,1,100,45.5 %\nTotal,,40,,4,220,\n', 'CSV text of the worked example');
  ok(X.table(ex, words).length === 4 && X.table(ex, words)[1].join() === 'Bolt,2,30,40,3,120,75 %', 'the table and the CSV are the same rows');
  ok(X.csv(run([['p1', 'A,"B"', [], 1, 1, 1]]), words).split('\n')[1].startsWith('"A,""B""",'), 'CSV quotes a name with a comma and a quote');

  // order and ties
  const ord = run([['a', 'Zed', [], 1, 10, 10], ['b', 'Amy', [], 1, 10, 10], ['c', 'Big', [], 1, 500, 500]]);
  ok(ord.rows.map((r) => r.name).join() === 'Big,Amy,Zed', 'largest figure first, ties by name');

  // heavy marks
  const many = (k) => run(Array.from({ length: k }, (_, i) => ['p' + i, 'P' + i, [], 1, 10 * (i + 1), 10 * (i + 1)]));
  ok(many(1).rows.filter((r) => r.heavy).length === 1, 'heavy: one part, one mark');
  ok(many(2).rows.filter((r) => r.heavy).length === 2, 'heavy: two parts, two marks');
  const five = many(5);
  ok(five.rows.filter((r) => r.heavy).length === 3 && five.rows.slice(0, 3).every((r) => r.heavy) && !five.rows[3].heavy, 'heavy: five parts, the three largest');

  // missing counts stay null
  const miss = run([['a', 'NoMesh', [], 4, null, null], ['b', 'Known', [], 1, 50, 5]]);
  const nm = miss.rows.find((r) => r.id === 'a');
  ok(nm.trisEach === null && nm.trisAll === null && nm.buildMs === null && nm.shareTris === null && nm.shareBuild === null, 'a missing count stays null, never 0');
  ok(miss.totals.triangles === 50 && miss.totals.buildMs === 5, 'totals leave the unknown out');
  ok(X.table(miss, words).find((r) => r[0] === 'NoMesh').join() === 'NoMesh,0,-,-,4,-,-', 'null shows as a dash');
  ok(run([['a', 'X', [], 1, null, null]]).totals.triangles === null, 'no count at all: the total is null');
  const meshOnly = X.slowReport({ parts: { a: { name: 'A', part: { features: [] } } }, instances: [{ id: 'i1', part: 'a' }] }, new Map([['a', { mesh: { indices: new Uint32Array(30) } }]]));
  ok(meshOnly.rows[0].trisEach === 10, 'triangles read from the mesh when there are no stats (exact kernel result)');

  // advice rules, each just under and just over
  // many-tris-many-copies: share over 30 % and more than 10 copies. Rest has 100 tris: Many 11 x 43 = 473 of 573 (82 %)
  ok(codes(run([['m', 'Many', [], 11, 43, 1], ['x', 'Rest', [], 1, 100, 1000]])).includes('many-tris-many-copies'), 'many-tris: over both');
  ok(!codes(run([['m', 'Many', [], 10, 43, 1], ['x', 'Rest', [], 1, 100, 1000]])).includes('many-tris-many-copies'), 'many-tris: 10 copies is not more than 10');
  // share exactly 30 %: Many 3 copies... use 11 copies x 3 = 33, Rest 77 -> 33 % over; 11 x 2 = 22 + 78 = 100 -> 22 % under
  ok(!codes(run([['m', 'Many', [], 11, 2, 1], ['x', 'Rest', [], 1, 78, 1000]])).includes('many-tris-many-copies'), 'many-tris: 22 % is under');
  ok(codes(run([['m', 'Many', [], 11, 3, 1], ['x', 'Rest', [], 1, 67, 1000]])).includes('many-tris-many-copies') === true, 'many-tris: 33 % is over');
  // slow-build: over 40 % of the build time and more than 200 ms (300 of 750 is exactly 40 %)
  const sb = (ms, rest) => run([['s', 'Slow', [], 1, 1, ms], ['x', 'Rest', [], 1, 1, rest]]).advice.filter((a) => a.part === 's').map((a) => a.code).join();   // the rule for the part Slow only
  ok(sb(201, 100).includes('slow-build'), 'slow-build: 201 ms and 67 %');
  ok(!sb(200, 100).includes('slow-build'), 'slow-build: 200 ms is not more than 200');
  ok(!sb(150, 10).includes('slow-build'), 'slow-build: 94 % but under 200 ms');
  ok(!sb(300, 500).includes('slow-build'), 'slow-build: over 200 ms but 37.5 % is under 40 %');
  ok(sb(300, 440).includes('slow-build'), 'slow-build: 40.5 % and over 200 ms');
  ok(!sb(300, 450).includes('slow-build'), 'slow-build: exactly 40 % is not over');
  // detail-in-copies: more than 10 copies and a fillet, chamfer, thread or pattern
  const dc = (copies, types) => codes(run([['d', 'Det', types, copies, 1, 1], ['x', 'R', [], 1, 10000, 1]]));
  ok(dc(11, ['extrude', 'fillet']).includes('detail-in-copies'), 'detail: 11 copies with a fillet');
  ok(!dc(10, ['extrude', 'fillet']).includes('detail-in-copies'), 'detail: 10 copies is not more');
  ok(!dc(30, ['extrude', 'hole']).includes('detail-in-copies'), 'detail: no detail feature');
  for (const k of ['chamfer', 'thread', 'lpattern', 'cpattern']) ok(dc(11, [k]).includes('detail-in-copies'), 'detail: ' + k);
  ok(run([['d', 'Det', ['fillet', 'chamfer', 'fillet'], 11, 1, 1]]).advice.find((a) => a.code === 'detail-in-copies').values.kinds === 'fillet, chamfer', 'detail: the matched type names, each once');
  // loose-copies: more than 20 copies, none in a pattern
  const lc = (copies, patterns, mark) => { const { asm, builds } = make([['l', 'Loose', [], copies, 1, 1]], { patterns }); if (mark) asm.instances[mark].pat = 'a1'; return X.slowReport(asm, builds).advice.map((a) => a.code); };
  ok(lc(21).includes('loose-copies'), 'loose: 21 copies, none held');
  ok(!lc(20).includes('loose-copies'), 'loose: 20 copies is not more');
  ok(!lc(21, [{ id: 'a1', source: 'i1', copies: ['i2'] }]).includes('loose-copies'), 'loose: held by a pattern (source and copy)');
  ok(!lc(21, undefined, 5).includes('loose-copies'), 'loose: one copy marked as a pattern copy');
  // joints-open: problems not marked free
  const jo = run([['a', 'A', [], 1, 1, 1]], { problems: [{ joint: 'j1' }, { joint: 'j2' }, { inst: 'i1', free: true }] });
  ok(jo.advice.find((a) => a.code === 'joints-open')?.values.n === 2, 'joints-open: counts the problems that are not free');
  ok(!codes(run([['a', 'A', [], 1, 1, 1]], { problems: [{ free: true }] })).includes('joints-open'), 'joints-open: free ones are not counted');
  // lightweight-off: more than 200,000 triangles in all and Lightweight off
  const lw = (tris, light) => codes(run([['a', 'A', [], 1, tris, 1]], { lightweight: light }));
  ok(lw(200001, false).includes('lightweight-off'), 'lightweight: 200,001 and off');
  ok(!lw(200000, false).includes('lightweight-off'), 'lightweight: 200,000 is not more');
  ok(!lw(900000, true).includes('lightweight-off'), 'lightweight: already on');
  // nothing
  const none = run([['a', 'Cap', ['extrude'], 1, 100, 5], ['b', 'Nut', ['extrude'], 2, 80, 4]]);
  ok(none.advice.length === 1 && none.advice[0].code === 'nothing', 'two plain parts: nothing stands out');
  ok(!codes(ex).includes('nothing') || codes(ex) === 'nothing', 'nothing only stands alone');

  // empty assembly and a part with no instance
  const empty = X.slowReport({ parts: {}, instances: [] }, new Map());
  ok(empty.rows.length === 0 && empty.totals.parts === 0 && empty.totals.triangles === null && empty.advice[0].code === 'nothing', 'empty assembly');
  ok(X.csv(empty, words) === words.head.join(',') + '\nTotal,,-,,0,-,\n', 'empty assembly: heading and totals row');
  ok(X.slowReport(null, null).rows.length === 0, 'no assembly at all');
  ok(run([['a', 'A', [], 0, 5, 5]]).rows[0].trisAll === 0, 'a part with no copy: 0 triangles in all (a known count)');
  ok(run([['a', 'A', [], 1, 1, 1]], { placeMs: 12.5 }).totals.placeMs === 12.5 && run([['a', 'A', [], 1, 1, 1]]).totals.placeMs === null, 'placing time kept, null when unknown');
  ok(X.slowReport({ parts: { a: { name: 'A', part: { features: [{ type: 'import' }] } } }, instances: [] }, new Map()).rows[0].imported === true, 'imported body flagged');
}

if (import.meta.url === 'file://' + process.argv[1]) {
  let pass = 0, fail = 0;
  await runAsmSlowTests({ ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } }, section: (t) => console.log('== ' + t) });
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
}
