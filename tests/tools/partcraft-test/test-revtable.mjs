#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-revtable.mjs — 0.16 MW.1016: the revision table's own columns (drawing-revtable.js): the layout, the composed sheet,
 * the file checks of a part and an assembly, templates.
 *   node tools/partcraft-test/test-revtable.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await pc('part.js'), A = await pc('assembly.js'), D = await pc('drawing.js'), R = await pc('drawing-revtable.js'), T = await pc('drawing-template.js');
const { sheetSvg } = await pc('drawing-svg.js');
const { sheetDxf } = await pc('drawing-dxf.js');
const { sheetDwgModel } = await pc('drawing-dwg.js');
const widths = (l) => l.cols.map((c) => c.k + ':' + +c.w.toFixed(3)).join(' ');

// ---- the layout
ok(widths(R.revColumns(undefined, 420, 10)) === 'rev:12 desc:98 date:22 by:18' && R.revColumns(undefined, 420, 10).width === 150, 'no key: today\'s table');
ok(widths(R.revColumns(undefined, 210, 10)) === 'rev:12 desc:98 date:22 by:18', 'no key on A4 upright');
const mine = { cols: [{ k: 'rev', head: 'Mod', w: 10 }, { k: 'date', head: 'Dated', w: 25 }, { k: 'desc', head: 'Change', w: 80 }] };
const l = R.revColumns(mine, 420, 10);
ok(l.width === 115 && l.cols.map((c) => c.head).join() === 'Mod,Dated,Change' && !l.cramped, 'typed headings, widths and order: 115 mm');
ok(widths(R.revColumns({ cols: [{ k: 'rev' }, { k: 'desc' }] }, 420, 10)) === 'rev:12 desc:138', 'the description takes what is left');
ok(widths(R.revColumns({ cols: [{ k: 'rev' }, { k: 'date', w: 120 }, { k: 'desc' }, { k: 'by', w: 40 }] }, 420, 10)) === 'rev:12 date:120 desc:20 by:40', 'the description is at least 20 mm');
const n = R.revColumns({ cols: [{ k: 'rev', w: 30 }, { k: 'desc', w: 100 }, { k: 'date', w: 30 }] }, 210, 10);
ok(n.cramped && n.width === 150 && widths(n) === 'rev:30 desc:90 date:30', 'A4 upright: the description gives way first: ' + widths(n));
const v = R.revColumns({ cols: [{ k: 'rev', w: 120 }, { k: 'desc', w: 100 }, { k: 'date', w: 120 }, { k: 'by', w: 120 }] }, 210, 10);
ok(v.cramped && Math.abs(v.width - 150) < 1e-9 && Math.abs(v.cols.reduce((s, c) => s + c.w, 0) - 150) < 1e-9, 'then every column shrinks alike');

// ---- the file
ok(JSON.stringify(R.readRevTable(mine)) === JSON.stringify({ cols: mine.cols.map((c) => ({ k: c.k, head: c.head, w: c.w })) }), 'a good record reads as written');
const bad = { repeated: [{ k: 'rev' }, { k: 'date' }, { k: 'date' }], 'no rev': [{ k: 'desc' }], 'w -3': [{ k: 'rev', w: -3 }], 'w 121': [{ k: 'rev', w: 121 }], 'w text': [{ k: 'rev', w: '10' }], unknown: [{ k: 'rev' }, { k: 'zz' }], control: [{ k: 'rev', head: 'a\u0007' }], long: [{ k: 'rev', head: 'x'.repeat(25) }], empty: [], none: null };
for (const [name, cols] of Object.entries(bad)) ok(R.readRevTable({ cols }) === null, 'refused: ' + name);
const rows = [{ rev: 'A', desc: 'First', date: '2026-12-01', by: 'RK' }, { rev: 'B', desc: 'Second', date: '2026-12-02', by: 'RK', rid: 'r1', issued: true }];
const part = P.newPart('t');
part.drawing = { section: null, detail: null, notes: [], revisions: rows, revTable: mine };
const json = P.toJSON(part);
ok(P.fileVersion(part) === P.VERSION && JSON.stringify(P.readPart(json).drawing.revTable) === JSON.stringify(R.readRevTable(mine)), 'a part keeps it, under the newest file number');
ok(P.readPart(json).drawing.revisions[1].rid === 'r1', 'rid and issued stay');
for (const [name, cols] of Object.entries(bad)) { let why = ''; const j = JSON.parse(json); j.drawing.revTable = { cols }; try { P.readPart(JSON.stringify(j)); } catch (e) { why = e.message; } ok(why === I18N.t('file.drawing.revtable_bad'), 'file refused with words: ' + name + ' ' + why); }
delete part.drawing.revTable;
ok(!('revTable' in JSON.parse(P.toJSON(part)).drawing) && P.fileVersion(part) < P.VERSION, 'no key: not written, the old file number');
const asm = A.newAssembly ? A.newAssembly('a') : null;
if (asm) {
  asm.drawing = { section: null, detail: null, notes: [], revisions: rows, revTable: mine };
  ok(A.fileVersion(asm) === A.VERSION && JSON.stringify(A.readAssembly(A.toJSON(asm)).drawing.revTable) === JSON.stringify(R.readRevTable(mine)), 'an assembly keeps it');
}

// ---- templates
const dr = { section: null, detail: null, notes: [], revTable: mine };
const tpl = T.fromDrawing(dr, 'Ours');
ok(tpl && tpl.revTable.cols.length === 3, 'a template keeps the columns');
const fresh = { section: null, detail: null, notes: [] };
T.applyTemplate(fresh, tpl);
ok(JSON.stringify(fresh.revTable) === JSON.stringify(tpl.revTable), 'and gives them to a new drawing');
const own = { section: null, detail: null, notes: [], revTable: mine, revisions: rows };
T.newFromTemplate(own, T.fromDrawing({ section: null, detail: null, notes: [] }, 'Plain'));
ok(own.revTable && own.revisions.length === 2, 'starting again from a plain template keeps the drawing\'s own');
ok(JSON.stringify(T.readFileText(T.toFileText([tpl]))[0].revTable) === JSON.stringify(tpl.revTable), 'template file round trip');

// ---- the sheet
const data = { views: Object.fromEntries(['front', 'top', 'right', 'iso'].map((k) => [k, { visible: [[0, 0, 50, 0], [0, 0, 0, 30]], hidden: [], box: { u0: 0, v0: 0, u1: 50, v1: 30 } }])) };
let sheet = null;
try {
  const compose = (d, paper = 'a3') => D.composeSheet(data, { name: 't', date: new Date('2026-12-17'), drawing: { section: null, detail: null, notes: [], sheet: paper, ...d } });
  sheet = compose({ revisions: rows, revTable: mine });
  const texts = sheet.texts.map((q) => q.text);
  ok(['Mod', 'Dated', 'Change'].every((s) => texts.includes(s)) && !texts.includes('Description') && !texts.includes('By') && !texts.includes('RK'), 'the sheet carries the typed headings and no fourth column');
  const at = (s) => sheet.texts.find((q) => q.text === s).x;
  ok(Math.abs(at('Mod') - (420 - 10 - 115 + 1.5)) < 1e-9 && Math.abs(at('Dated') - at('Mod') - 10) < 1e-9 && Math.abs(at('Change') - at('Dated') - 25) < 1e-9, 'where the columns stand');
  ok(sheetSvg(sheet).includes('Dated'), 'the SVG too');
  const dxf = String(sheetDxf(sheet)), dwg = JSON.stringify(sheetDwgModel(sheet), (k, x) => (typeof x === 'bigint' ? String(x) : x));
  ok(['Mod', 'Dated', 'Change'].every((w) => dxf.includes(w) && dwg.includes(w)) && !dxf.includes('Description'), 'DXF and the DWG model carry the headings');
  // a sheet table with a tall row, a centered cell and a header row
  const TB = await pc('draftkit/tables.js');
  let tb = TB.newTable({ rows: 2, cols: 2, title: false, header: false });
  tb = TB.setRowKind(TB.setRowHeight(TB.setCell(tb, 1, 1, 'MIDDLE', { a: 'MC' }), 1, 12), 1, 'h');
  const ts = compose({ items: [{ id: 'i1', kind: 'table', sheet: 's1', at: [50, 200], table: tb }] });
  const q = ts.texts.find((w) => w.text === 'MIDDLE');
  ok(q && q.anchor === 'middle' && q.bold && Math.abs(q.x - (50 + tb.cols[0] + tb.cols[1] / 2)) < 1e-9, 'a sheet table: centered header cell');
  ok(String(sheetDxf(ts)).includes('MIDDLE') && sheetSvg(ts).includes('MIDDLE'), 'and in DXF and SVG');
  const old = compose({ revisions: rows }), oat = (s) => old.texts.find((q) => q.text === s && q.y === 282)?.x;
  ok(oat('Rev.') === 261.5 && oat('Description') === 273.5 && oat('Date') === 371.5 && oat('By') === 393.5, 'no key: today\'s columns stand where they did');
} catch (e) { ok(false, 'composing: ' + e.stack); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
