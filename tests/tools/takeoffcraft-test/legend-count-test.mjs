#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * legend-count-test.mjs — FX.1124: Count blocks leaves out the symbols drawn in a drawing's legend (the box under the text LEGEND).
 * DOM-free, like bin/test-takeoffcraft-cad.mjs. Run: node tools/takeoffcraft-test/legend-count-test.mjs
 * Fixture: fixtures/showcase/cadcraft-substation-rev-C.dwg (two real transformers and one in the legend; eight legend symbols in all).
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/takeoffcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + ' ' + x); } };
const I18N = await load('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const Set_ = await load('cadset.js'), Cc = await load('cadcount.js'), Pdfset = await load('pdfset.js');
const { readDwg } = await load('dwg/read.js');
const readers = { dwg: async (b) => readDwg(b) };
const b = new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/cadcraft-substation-rev-C.dwg')));
const set = await Set_.openCad(b, 'rev-C.dwg', { hash: await Pdfset.sha256Hex(b), readers });
const ix = set.cad.index();
const refs = ix.all;

const trf = Cc.countBlocks(ix, refs, { names: ['TRF'] });
ok(trf.total === 2, 'Count blocks TRF: the two real transformers, not the legend symbol', String(trf.total));
ok(trf.legendSkipped === 1, 'the count says one legend symbol was left out', String(trf.legendSkipped));
ok(Cc.countBlocks(ix, refs, { names: ['TRF'], legend: 'include' }).total === 3, 'legend: include counts it too (3)');
const ds = Cc.countBlocks(ix, refs, { names: ['DS3'] });
ok(ds.legendSkipped === 1 && ds.found.every((r) => !r.legend), 'a disconnector: its legend symbol is left out too');
const cat = Cc.catalog(ix, refs).blocks.find((x) => x.key === 'trf');
ok(cat && cat.count === 2, 'the block list says 2 for TRF', String(cat?.count));
ok(ix.legend && ix.legend.length === 1, 'one legend box found', JSON.stringify(ix.legend));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
