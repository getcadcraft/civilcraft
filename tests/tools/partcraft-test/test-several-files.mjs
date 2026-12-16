#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-several-files.mjs — MW.382: one parts list and one export run over several designs (several-files.js): summing by part
 * number and by the part itself, the levels of an assembly, the file name pattern and clashes, a skipped drawing, a failed file,
 * cancel. Needs manifold-3d (vendored). Runs in a few seconds.
 *   node tools/partcraft-test/test-several-files.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const S = await import(DEV + 'several-files.js');
const A = await import(DEV + 'assembly.js');
const P = await import(DEV + 'part.js');
const K = await import(DEV + 'kernel.js');
const X = await import(DEV + 'export.js');
const { severalFiles } = await import('./fixtures-several.mjs');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const build = async (part) => K.regenerate(part, M, { checkpoints: false });
const place = (asm, builds) => A.placeAll(asm, builds).world;
const enc = new TextEncoder();
const inputs = (files) => files.map(([name, text]) => ({ name, bytes: async () => enc.encode(text) }));

const fx = severalFiles();

section('which files are designs');
const got = await S.expandDesigns(inputs([...fx.files, ['notes.json', '{"a":1}'], ['broken.partcraft.json', '{"format":"partcraft", oops'], ['readme.txt', 'x']]));
ok(got.files.map((f) => f.kind).join() === 'part,part,part,assembly,part', 'kinds: ' + got.files.map((f) => f.kind).join());
ok(got.others === 2, 'other files are counted, not listed');
const zipped = await S.expandDesigns([{ name: 'set.zip', bytes: async () => X.zipStored([...fx.files.map(([name, data]) => ({ name: 'd/' + name, data })), { name: 'd/x.txt', data: 'x' }]) }]);
ok(zipped.files.length === 4 && zipped.files[3].kind === 'assembly', 'a zip gives the same four');

section('the parts list: summed, used in, levels');
const designs = [];
for (const f of got.files.slice(0, 4)) designs.push(await S.loadDesign(new TextDecoder().decode(await f.bytes()), f.name, { build, place }));
const lists = designs.map((d) => ({ label: d.name, items: S.partsOf(d) }));
const table = S.combineParts(lists);
const row = (n) => table.rows.find((r) => r.name === n);
ok(table.rows.length === 3, 'three parts: ' + table.rows.map((r) => r.name).join());
ok(row('Plate').qty === 3 && row('Pin').qty === 3 && row('Bracket').qty === 1, 'quantities: ' + table.rows.map((r) => r.qty).join());
ok(row('Plate').usedIn.join() === 'Plate,Stand' && row('Plate').per.join() === '1,0,0,2', 'used in: ' + row('Plate').usedIn);
ok(near(row('Plate').massEach, 80 * 50 * 6 * 2.7 / 1000), 'mass each of the plate ' + row('Plate').massEach);
ok(near(row('Pin').massTotal, 3 * 8 * 8 * 20 * 7.85 / 1000), 'mass total of the pins');
ok(near(table.mass, row('Plate').massTotal + row('Pin').massTotal + row('Bracket').massTotal), 'total mass');

// a sub-assembly: the assembly's parts are counted at every level
const sub = A.readAssembly(A.toJSON(fx.asm));
sub.subs = [{ id: 'g90', name: 'inner' }, { id: 'g91', name: 'deeper', parent: 'g90' }];
sub.instances[2].sub = 'g90'; sub.instances[3].sub = 'g91';
const subDesign = { kind: 'assembly', name: 'Nested', asm: sub, builds: designs[3].builds };
ok(S.partsOf(subDesign).map((r) => r.qty).join() === '2,2', 'levels of an assembly');
sub.parts[sub.instances[0].part].bomOut = true;
ok(S.partsOf(subDesign).length === 1 && S.leftOutOf(subDesign) === 2, 'a part marked left out is not listed, and counted');

section('by part number');
const numbered = S.combineParts([{ label: 'a', items: [{ key: 'n:x1', number: 'X1', name: 'Left', material: '', massEach: 1, volume: 1, density: 1, qty: 1 }] },
  { label: 'a', items: [{ key: 'n:x1', number: 'X1', name: 'Lefty', material: 'Steel', massEach: 2, volume: 1, density: 2, qty: 4 }] }]);
ok(numbered.rows.length === 1 && numbered.rows[0].qty === 5 && numbered.rows[0].massEach === null && numbered.rows[0].massTotal === 9, 'one row; differing mass each is left empty, the total is still right');
ok(numbered.labels.join() === 'a,a (2)', 'two designs of one name are told apart');
const numberedPin = P.readPart(P.toJSON(fx.parts.pin));
numberedPin.props = { fields: [{ id: 'f1', name: 'Part number', kind: 'text', value: 'P-7' }] };
ok(S.partsOf({ kind: 'part', name: 'n', part: numberedPin, regen: designs[1].regen })[0].key === 'n:p-7', 'a part number keys the row');

section('CSV');
const csv = S.combinedCsv(table);
const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
ok(lines[0].startsWith('Item,Quantity,Part number,Name,') && lines[0].endsWith('Used in,Quantity: Plate,Quantity: Pin,Quantity: Bracket,Quantity: Stand'), 'header: ' + lines[0]);
ok(lines.length === 5 && /^1,3,,Plate,.*,Plate; Stand,1,0,0,2$/.test(lines[1]), 'plate row: ' + lines[1]);
ok(/^,7,,Total,/.test(lines[4]) && lines[4].endsWith(',1,1,1,4'), 'total row: ' + lines[4]);

section('names and clashes');
ok(S.fileName('{name}.{format}', { name: 'a/b', format: 'step' }) === 'a_b.step', 'no path characters');
ok(S.fileName('{name}-{config}-{rev}.{format}', { name: 'Pin', config: '', rev: 'B', format: 'pdf' }) === 'Pin-B.pdf', 'an empty token takes its separator');
ok(S.fileName('{name}_{rev}', { name: 'Pin', rev: '', format: 'flat' }) === 'Pin.flat.dxf', 'the ending is always there');
ok(S.fileName('{rev}.{format}', { name: 'Pin', rev: '', format: 'stl' }) === 'Pin.stl', 'an empty name falls back to the design');
const used = new Set();
ok([1, 2, 3].map(() => S.unused('a.flat.dxf', used, 'flat.dxf')).join() === 'a.flat.dxf,a (2).flat.dxf,a (3).flat.dxf', 'clashes are numbered before the ending');

section('one design exported: skipped drawing, a failing writer');
const out = [], put = async (name) => { out.push(name); };
const writers = { step: async () => ({ files: [{ data: 'x' }], note: 'n' }), pdf: async (d) => (d.part?.drawing || d.asm?.drawing ? { files: [{ data: 'x' }] } : { skip: 'no drawing' }), stl: async () => { throw new Error('boom'); } };
const names = new Set();
const r1 = await S.exportDesign(designs[1], { formats: ['pdf', 'step', 'stl'], used: names, writers, put });
const r2 = await S.exportDesign(designs[1], { formats: ['step'], used: names, writers, put });
ok(r1.written.join() === 'Pin.step' && r2.written.join() === 'Pin (2).step', 'written: ' + r1.written + ' ' + r2.written);
ok(r1.skipped.length === 1 && /PDF|pdf|Drawing/.test(r1.skipped[0]) && r1.failed.length === 1 && /boom/.test(r1.failed[0]), 'skipped and failed are said');

section('a failed file, cancel, report');
const files = [...got.files.slice(0, 2), got.files[4], got.files[2], got.files[3]];
const work = async (f) => { const d = await S.loadDesign(new TextDecoder().decode(await f.bytes()), f.name, { build, place }); return { lines: [d.name] }; };
const pause = async () => {};
const res = await S.runFiles(files, work, { pause });
ok(res.map((r) => r.state).join() === 'done,done,failed,done,done', 'the broken one fails, the run goes on: ' + res.map((r) => r.state).join());
ok(res[2].lines[0].length > 5, 'with the reason: ' + res[2].lines[0]);
let n = 0;
const cut = await S.runFiles(files, work, { pause, shouldStop: () => n >= 2, onState: (i, s) => { if (s !== 'working') n++; } });
ok(cut.map((r) => r.state).join() === 'done,done,notrun,notrun,notrun', 'cancel stops after the current file');
ok(/pin\.partcraft\.json/.test(S.reportText('T', cut)) && /not run|notrun/.test(S.reportText('T', cut)), 'the report says what was done');
const empty = P.newPart('Empty');
ok(await S.loadDesign(P.toJSON(empty), 'e.partcraft.json', { build, place }).then(() => false, (e) => e.message.length > 0), 'a part with no solid fails');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
