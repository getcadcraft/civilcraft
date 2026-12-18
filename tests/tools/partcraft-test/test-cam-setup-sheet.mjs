#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-setup-sheet.mjs — the operator's setup sheet (cam-setup-sheet.js, 0.16 MW.902): the data from a made-up study and
 * result (tools in order of first use, operations, times that add up, Z and extents from the moves), escaping, inches, a two-sided
 * job with its pins, no pictures, and the notes field of the setup.
 *   node tools/partcraft-test/test-cam-setup-sheet.mjs
 */
import fs from 'node:fs';
import './fixtures.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL(DEV + 'lang/en.json'), 'utf8')) });
const S = await import(DEV + 'cam-setup-sheet.js');
const C = await import(DEV + 'cam.js');
const H = await import(DEV + 'cam-hold.js');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };

const tool = (id, number, d, more = {}) => ({ id, number, name: 'T ' + id, kind: 'flat', d, flutes: 3, fluteLen: 20, cornerR: 0, ...more });
const t1 = tool('t1', 1, 12), t2 = tool('t2', 2, 6, { holder: { name: 'ER16 <short>', stickout: 25, segments: [] } }), t3 = tool('t3', 7, 4, { kind: 'drill' });
const sp = (rpm, feed) => ({ rpm, feed, plunge: feed / 3 });
const moves = (z, f) => [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [0, 0, z], f }, { k: 'feed', p: [20, 10, z], f }, { k: 'rapid', p: [20, 10, 5] }];
const op = (id, name, type, t, z, more = {}) => ({ op: { id, name, type, params: { stepdown: 2, stepover: 0.4 }, ...more }, tool: t, speeds: sp(10000, 600), moves: moves(z, 600), warnings: [] });

const setup = { ...C.newSetup(), note: 'Clamp on <the> & long side' };
const study = { setup, tools: [t1, t2, t3], ops: [] };
const paths = [op('a', 'Face <b>&', 'face', t1, -1), op('b', 'Pocket 1', 'pocket', t2, -6.5), op('c', 'Drill 1', 'drill', t3, -12), op('d', 'Again', 'contour', t1, -3),
  { op: { id: 'e', name: 'Lines', type: 'manual', lines: ['M0', 'G4 P1'] }, kind: 'manual', lines: ['M0', 'G4 P1'], moves: [], tool: null, warnings: [] },
  { op: { id: 'x', name: 'Broken', type: 'pocket', params: {} }, tool: t1, moves: [], error: 'no', warnings: [] }];
const result = { paths, stock: { kind: 'box', min: [0, 0, -15], max: [64, 44, 0] }, partBox: { min: [2, 2, -15], max: [62, 42, -1] }, time: { seconds: 100.2 + 3 * 15, perOp: { a: 10.4, b: 30.4, c: 39.4, d: 20, e: 0 } } };

let d = S.sheetData(study, result, { partName: 'Block <b>&', date: '2026-01-02', findings: ['Pocket 1: cuts 0.3 mm into the part'], flagged: ['b'], stale: true, note: setup.note });
const sd = d.sides[0];
ok(d.sides.length === 1 && sd.ops.length === 5, 'one side, five rows (the failed operation is left out, as Post does)');
ok(JSON.stringify(sd.tools.map((x) => [x.number, x.d, x.ops])) === JSON.stringify([[1, 12, [1, 4]], [2, 6, [2]], [7, 4, [3]]]), 'tools in order of first use with their operations');
ok(sd.tools[1].stickout === 25 && sd.tools[0].stickout === null, 'stick-out from the holder');
ok(sd.totals.toolChanges === 3 && sd.ops.reduce((a, o) => a + o.seconds, 0) === sd.totals.seconds && sd.totals.seconds === 145, 'times with tool changes add up to the total');
ok(sd.ops[1].deepest === -6.5 && sd.ops[1].stepover === 0.4 * 6 && sd.ops[1].stepdown === 2 && sd.ops[1].warn, 'deepest Z, stepover as a length, warning mark');
ok(sd.ops[4].manual === 2 && sd.totals.extents.min[2] === -12 && sd.totals.extents.max[2] === 5, 'manual lines, extents from the moves');
ok(d.stock.size.join() === '64,44,15' && d.stock.margins.above === 1 && d.stock.margins.xLo === 2 && d.offset === 'G54', 'stock size and margins');
ok(d.leftOut.join() === 'Broken', 'left-out operation named');

let html = S.sheetHtml(d, { pictures: [] });
ok(!/<script|https?:|<link|@import/i.test(html), 'no script, no link, no outside font');
ok(html.includes('Face &lt;b&gt;&amp;') && html.includes('Block &lt;b&gt;&amp;') && html.includes('ER16 &lt;short&gt;') && html.includes('&lt;the&gt; &amp;') && !html.includes('<b>&'), 'names, holder and note are escaped');
ok(html.includes('data-s="findings"') && html.indexOf('data-s="findings"') < html.indexOf('data-s="tools"') && html.includes('data-s="stale"'), 'findings and the stale line at the top');
ok(!html.includes('<img') && !html.includes('undefined') && !html.includes('NaN') && !/mfg\.[a-z]/.test(html), 'no pictures, no missing words');
ok(html.includes('64 × 44 × 15 mm') && html.includes('(G54)') && html.includes('(mm/min)') && html.includes('Your own lines (2)'), 'words on the page');
ok(S.sheetHtml(d, { pictures: [{ src: 'javascript:alert(1)', caption: 'x' }] }).includes('<img') === false, 'only PNG data pictures');
ok(S.sheetHtml(d, { pictures: [{ src: 'data:image/png;base64,AAAA', caption: 'Top' }] }).includes('<img alt="Top" src="data:image/png;base64,AAAA">'), 'a picture goes in');

d = S.sheetData(study, result, { partName: 'p', units: { unit: 'in' } });
html = S.sheetHtml(d);
ok(html.includes('2.51969 × 1.73228 × 0.590551 in') && html.includes('(in/min)') && html.includes('data-s="feed">23.622<'), 'inches as the panel rounds them');

const two = { setup: { ...C.newSetup(), sides: { about: 'x', overlap: 0.5, split: null, pins: [[3, 22], [61, 22]], pinDia: 6, pinDepth: 8 } }, tools: [t1, t2], ops: [] };
const r2 = { ...result, paths: [{ ...op('p', 'Pins', 'drill', t2, -20), }, op('a', 'Top side', 'face', t1, -1), op('b', 'Under side', 'face', t1, -2, { side: 'b' })], time: { seconds: 90, perOp: { p: 20, a: 30, b: 25 }, sides: { a: 65, b: 25 } } };
d = S.sheetData(two, r2, { partName: 'two' });
html = S.sheetHtml(d);
ok(d.sides.length === 2 && d.sides[0].ops.length === 2 && d.sides[1].ops.length === 1 && (html.match(/class="page"/g) || []).length === 2, 'two sides, a page each');
ok(d.pins.at.length === 2 && d.pins.d === 6 && d.pins.depth === 8 && html.indexOf('data-s="pins"') > html.indexOf('data-s="turn"') && html.includes('about the X axis'), 'the turn instruction and the pins on side B');
ok(d.sides[0].totals.seconds === 65 && d.sides[1].totals.seconds === 25, 'each side\'s time');

ok(C.readSetup({ ...C.newSetup(), note: ' a\nb ' + 'x'.repeat(500) }).note.length === 400 && !('note' in C.readSetup(C.newSetup())) && !('note' in C.readSetup({ ...C.newSetup(), note: 7 })), 'the setup keeps a note of up to 400 characters, only when typed');
ok(H.holdKey({ setup: { ...C.newSetup(), note: 'a' }, ops: [], tools: [] }) === H.holdKey({ setup: C.newSetup(), ops: [], tools: [] }), 'a note does not make toolpaths stale');

console.log(`test-cam-setup-sheet: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
