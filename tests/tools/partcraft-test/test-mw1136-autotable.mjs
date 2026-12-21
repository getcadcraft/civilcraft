#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mw1136-autotable.mjs — MW.1136 lane 1: the configuration table a new drawing starts with. No kernel, no browser. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), CT = await import(DEV + 'drawing-config-table.js'), TP = await import(DEV + 'drawing-template.js'), DM = await import(DEV + 'drawing-model.js'), DI = await import(DEV + 'drawing-items.js');
const meas = (s, h) => String(s).length * h * 0.6;
const part = P.newPart('Plate');
part.params = { vars: [{ name: 'w', expr: '10' }, { name: 'h', expr: '5' }, { name: 'k', expr: '1' }] };
part.configs = { rows: [{ name: 'A', values: { w: 10, h: 5, k: 1 } }, { name: 'B', values: { w: 20, h: 5, k: 1 } }, { name: 'C', values: { w: 30, h: 7, k: 1 } }], active: 'A' };

const d = { section: null, detail: null, notes: [], autoTable: true };
const it = CT.autoTableItem(part, d, { measure: meas });
ok(it && it.kind === 'table' && it.sheet === 's1' && it.cfg, 'a table item is made');
ok(it && JSON.stringify(it.cfg.cols) === '["w","h"]', 'columns are the parameters that differ: ' + JSON.stringify(it?.cfg?.cols));
ok(it && it.table.cells.length === 4 || it?.table?.rows?.length === 4, 'a header and a row each configuration');
ok(it && it.at[0] < 420 - 10 && it.at[1] > 50, 'above the title block, inside the border: ' + JSON.stringify(it?.at));
const w = it.table.cols.reduce((a, b) => a + b, 0);
ok(Math.abs(it.at[0] + w - 410) < 1e-3, 'right edge on the border');
ok(JSON.stringify(CT.autoTableItem(part, { autoTable: { cols: ['k'] } }, { measure: meas }).cfg.cols) === '["k"]', 'named columns win');
ok(CT.autoTableItem(part, { sheet: 'a4', portrait: true, autoTable: true }, { measure: meas }).at[0] < 200, 'portrait A4 puts it by the narrow sheet');
ok(CT.autoTableItem(part, { section: null }, { measure: meas }) === null, 'setting off: nothing');
ok(CT.autoTableItem(P.newPart('Plain'), d, { measure: meas }) === null, 'no configurations: nothing');
ok(CT.autoTableItem(null, d, { bom: [], measure: meas }) === null, 'assembly with no parts: nothing');
const a = CT.autoTableItem(null, d, { bom: [{ name: 'P', qty: 2, cfg: 'A', fields: [], props: new Map() }], measure: meas });
ok(a && a.cfg.asm === true, 'assembly table is cfg.asm');
const dd = { section: null, detail: null, notes: [] }; const id = DI.addItem(dd, it);
ok(id && dd.items.length === 1, 'the item is added to the drawing');

// reader / template
const p2 = P.newPart('X'); p2.drawing = { section: null, detail: null, notes: [], autoTable: { cols: ['w', 7, 'bad name'], props: ['Finish'] } };
const back = P.readDrawing(JSON.parse(JSON.stringify(p2.drawing)));
ok(JSON.stringify(back.autoTable) === '{"cols":["w"],"props":["Finish"]}', 'reader keeps clean names: ' + JSON.stringify(back.autoTable));
ok(P.readDrawing({ section: null, detail: null, notes: [], autoTable: true }).autoTable === true, 'true kept');
ok(P.readDrawing({ section: null, detail: null, notes: [], autoTable: false }).autoTable === undefined, 'false = absent');
ok(P.readDrawing({ section: null, detail: null, notes: [] }).autoTable === undefined, 'an old drawing is unchanged');
ok(TP.SETTING_KEYS.includes('autoTable'), 'a template carries it');
const tpl = TP.fromDrawing({ section: null, detail: null, notes: [], autoTable: true }, 'T');
ok(tpl.settings.autoTable === true, 'template round trip: saved');
const back2 = TP.readTemplate(JSON.parse(JSON.stringify(tpl)));
const target = { section: null, detail: null, notes: [] }; TP.applyTemplate(target, back2);
ok(target.autoTable === true && !target.items, 'applied: the flag is set, no table added to an existing drawing');
const oldTpl = TP.fromDrawing({ section: null, detail: null, notes: [], projection: 'first' }, 'Old');
const on = { section: null, detail: null, notes: [], autoTable: true }; TP.applyTemplate(on, oldTpl);
ok(on.autoTable === true, 'a template without the key leaves the drawing\'s own on');
console.log(fail ? `FAIL ${fail}/${pass + fail}` : `ok ${pass} checks`);
process.exit(fail ? 1 : 0);
