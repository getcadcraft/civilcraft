#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-overview.mjs — 0.15 MW.758: Print overview (print-overview.js): one line per different part, identical bodies together,
 * the bed, what one copy takes, totals that leave out what failed, and the CSV. The slicer is a stand-in here (browser-print-overview.mjs
 * runs the real one).   node tools/partcraft-test/test-print-overview.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const O = await import(DEV + 'print-overview.js'), A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

const box = (x, y, z, o = [0, 0, 0]) => {
  const v = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) v.push(o[0] + a * x, o[1] + b * y, o[2] + c * z);
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
};
// a stand-in slicer: seconds = triangles × 100, 1000 mm of filament
const calls = [];
const slice = async (tris, job) => { calls.push({ tris, job }); return { job: { ...job, filament: 1.75 }, result: { ok: true, stats: { seconds: tris.length * 100, filament: 1000 }, warnings: [] } }; };
const printer = { name: 'P', bed: [220, 220, 250], shape: 'rect' };
const pla = { id: 'pla', name: 'PLA', density: 1240 }, priced = { name: 'Mine', kind: 'PETG', density: 1270, price: 20 };
const settings = { quality: 'normal', infill: 15, supports: false };

// ---- an assembly: one part placed four times, another once, one too big
const asm = A.newAssembly('a'), part = (n) => P.newPart(n);
const u = A.insertPart(asm, part('Spacer')), w = A.insertPart(asm, part('Base')), big = A.insertPart(asm, part('Huge'));
for (let i = 0; i < 3; i++) A.insertPart(asm, null, { pid: u.part });
const meshes = { [u.part]: box(20, 5, 20), [w.part]: box(100, 8, 60), [big.part]: box(400, 10, 30) };
let entries = O.assemblyEntries(asm, { buildPart: (pid) => meshes[pid] });
ok(entries.length === 3 && entries.map((e) => e.count).join() === '4,1,1', 'one line per different part, with the copies: ' + entries.map((e) => e.name + ' ' + e.count));
let rows = await O.workOut(entries, { printer, material: pla, settings, slice });
ok(rows.map((r) => r.status).join() === 'ok,ok,too_big' && calls.length === 2, 'each different part sliced once, the one off the bed not: ' + rows.map((r) => r.status) + ' ' + calls.length);
ok(calls[0].tris.length === 12 && calls[0].tris.flat().every(([x, y, z]) => x >= 0 && x <= 220 && y >= 0 && y <= 220 && z >= -1e-6 && z <= 5 + 1e-4), 'the part lies flat, on the bed');
const g = Math.round(1000 * Math.PI * 0.875 ** 2 * 1240e-6 * 10) / 10;
let s = O.totals(rows);
ok(rows[0].grams === g && rows[0].seconds === 1200 && s.seconds === 1200 * 5 && s.grams === Math.round(g * 5 * 10) / 10 && s.copies === 5 && s.left.length === 1 && s.left[0].name === rows[2].name && s.cost === null, 'totals times quantity, the big part left out: ' + JSON.stringify([s.seconds, s.grams, s.copies, s.left.length]));
ok(Math.abs(g - 3.0) < 0.05, '1 m of 1.75 mm PLA is about 3 g: ' + g);
rows = await O.workOut(entries, { printer: { ...printer, bed: [500, 500, 500] }, material: priced, settings, slice });
s = O.totals(rows);
ok(rows[2].status === 'ok' && rows[0].material === 'Mine' && rows[0].cost === Math.round(rows[0].grams / 1000 * 20 * 100) / 100 && Math.abs(s.cost - (rows[0].cost * 4 + rows[1].cost + rows[2].cost)) < 1e-9 && calls.at(-1).job.material === 'petg', 'another printer and material: everything fits, costs come from the price');
// a part's own material, resin, an unticked part, a failing slice and one with a shell left out
asm.print = { parts: { [u.part]: { material: priced }, [w.part]: { skip: true }, [big.part]: { material: { name: 'R', kind: 'resin', density: 1100 } } } };
entries = O.assemblyEntries(asm, { buildPart: (pid) => meshes[pid] });
rows = await O.workOut(entries, { printer: { ...printer, bed: [500, 500, 500] }, material: pla, settings, slice });
ok(rows[0].material === 'Mine' && rows[1].status === 'skipped' && rows[2].why === 'resin', 'own material, unticked, resin: ' + rows.map((r) => r.status + ':' + r.why));
asm.print = null; entries = O.assemblyEntries(asm, { buildPart: (pid) => (pid === w.part ? null : meshes[pid]) });
let n = 0;
rows = await O.workOut(entries, { printer, material: pla, settings, slice: async () => (++n === 1 ? { job: { filament: 1.75 }, result: { ok: true, stats: { seconds: 1, filament: 1 }, warnings: [{ kind: 'skipped' }] } } : { result: { ok: false, error: 'bed' } }) });
ok(rows[0].why === 'open' && rows[1].why === 'nomesh' && rows[2].status === 'too_big', 'failures are marked: ' + rows.map((r) => r.status + ':' + r.why));
ok(O.totals(rows).copies === 0 && O.totals(rows).left.length === 3, 'none of them totalled');
// Cancel
const ctl = new AbortController(); let threw = null;
await O.workOut(entries, { printer, material: pla, settings, signal: ctl.signal, slice: async () => { ctl.abort(); throw new DOMException('aborted', 'AbortError'); } }).catch((e) => { threw = e.name; });
ok(threw === 'AbortError', 'Cancel stops the run');
// a round bed takes the footprint's diagonal
ok(O.lay({ mesh: box(150, 5, 150), turns: 0 }, { bed: [200, 200, 200], shape: 'round' }).fits === false && O.lay({ mesh: box(150, 5, 150), turns: 0 }, printer).fits, 'round bed');
const turned = O.lay({ mesh: box(100, 5, 200), turns: 0 }, { bed: [250, 120, 200], shape: 'rect' });
ok(turned.fits && turned.size[0] > turned.size[1] && turned.tris.flat().every(([x, y]) => x >= -1e-6 && x <= 250 && y >= -1e-6 && y <= 120), 'turned a quarter turn when it only fits so: ' + turned.size);

// ---- bodies: identical ones share a line wherever they are
const bodies = [{ id: 'a', name: 'B1', mesh: box(10, 10, 10) }, { id: 'b', name: 'B2', mesh: box(10, 10, 10, [50, 0, 7]) }, { id: 'c', name: 'B3', mesh: box(10, 12, 10) }, { id: 'd', name: 'B4', mesh: box(10, 10, 10, [0, 0, 40]) }];
let be = O.bodyEntries(bodies);
ok(be.length === 2 && be[0].count === 3 && be[1].count === 1, 'identical bodies grouped: ' + be.map((e) => e.name + ' ' + e.count));
be = O.bodyEntries(bodies, { bodies: { b: priced } });
ok(be.length === 3 && be[1].material === priced, 'a body with its own material has its own line');

// ---- texts
ok(O.clock(0) === '0:00:00' && O.clock(3725.4) === '1:02:05' && O.clock(36000) === '10:00:00', 'clock');
const csv = O.csvText([['Part', 'Qty'], ['=HYPERLINK(1)', '4'], ['a, "b"', '-3.5']]);
ok(csv === '﻿Part,Qty\r\n\'=HYPERLINK(1),4\r\n"a, ""b""",-3.5\r\n', 'CSV quoting, no formulas: ' + JSON.stringify(csv));

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
