#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.269: engineer scales, ANSI sheet sizes, and the project's sheet order.  node tools/bimcraft-test/sheet-order-test.mjs */
import fs from 'node:fs';
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
(await import(APP + '/i18n.js')).init({ strings: JSON.parse(fs.readFileSync(APP + '/lang/en.json', 'utf8')) });
const O = await import(APP + '/sheet-order.js'), RS = await import(APP + '/res-sheets.js'), SF = await import(APP + '/sheet-formats.js'), DU = await import(APP + '/display-units.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const names = (l) => l.map((s) => s.number).join(' ');
const five = ['A-101', 'S-201', 'M-401', 'G-001', 'E-501'].map((number) => ({ number }));
ok(names(O.sheetOrder(five, null)) === 'A-101 S-201 M-401 G-001 E-501', 'a file with no setting: as made, nothing moves');
ok(names(O.sheetOrder(five, { by: 'number' })) === 'A-101 E-501 G-001 M-401 S-201', 'by number');
ok(names(O.sheetOrder(five, { by: 'discipline' })) === 'G-001 S-201 A-101 M-401 E-501', 'by discipline: G, S, A, M, E');
ok(names(O.sheetOrder(five, { by: 'discipline', list: 'G, C, L, S, M, A, I, F, P, E' })) === 'G-001 S-201 M-401 A-101 E-501', 'M moved before A');
const more = ['X-1', '101', 'A-10', 'A-2', 'FP-1', 'AD-101', 'C-1', 'Q-3', 'P-1'].map((number) => ({ number }));
ok(names(O.sheetOrder(more, { by: 'discipline' })) === 'C-1 A-2 A-10 AD-101 FP-1 P-1 Q-3 X-1 101', 'two letters by their first, other letters after, no letters last', names(O.sheetOrder(more, { by: 'discipline' })));
ok(names(five) === 'A-101 S-201 M-401 G-001 E-501', 'the list given is not changed');
ok(O.cleanSheetOrder({ by: 'zzz', list: '1, ??' }).by === 'made' && O.cleanSheetOrder({ list: '' }).list.join('') === 'GCLSAIFPME', 'bad settings fall back');

const ft = RS.scalesFor('ftin'), mm = RS.scalesFor('mm');
ok(ft.map((s) => s.ratio).join(',') === '16,24,32,48,64,96,192,384,120,240,360,480,600,720,1200', 'an inch project: architect scales, then engineer', ft.map((s) => s.ratio).join(','));
ok(ft.find((s) => s.ratio === 240).label === '1" = 20\'', 'the label of 1 in = 20 ft');
ok(!mm.some((s) => s.ratio === 240) && mm.length === 7, 'a metric project is unchanged');
for (const [text, r] of [['1" = 20\'', 240], ['1 in = 20 ft', 240], ['1 in = 100 ft', 1200], ['1"=50\'-0"', 600], ['1″ = 30′', 360]]) ok(RS.parseScale(text) === r, 'typed scale ' + text, String(RS.parseScale(text)));
for (const s of ft) ok(RS.parseScale(s.label) === s.ratio, 'every offered scale reads back: ' + s.label);
ok(30480 / 240 === 127 && 127 / 25.4 === 5, 'a 100 ft wall is 5 inches at 1 in = 20 ft');
ok(RS.scaleFor(30000, 20000, [400, 250], 'ftin').ratio === 96, 'automatic fitting keeps to the building scales');

for (const [k, w, h] of [['ansic', 22, 17], ['ansid', 34, 22], ['ansie', 44, 34]]) {
  const f = SF.BUILTIN_FORMATS.find((x) => x.id === k);
  ok(f && Math.abs(f.w - w * 25.4) < 1e-9 && Math.abs(f.h - h * 25.4) < 1e-9 && Math.abs(RS.PAPERS[k][0] - w * 25.4) < 1e-9 && Math.abs(DU.PAPER_MM[k][1] - w * 25.4) < 1e-9, k + ' is ' + h + ' × ' + w + ' in everywhere');
}
const pdf = new TextDecoder('latin1').decode(RS.setPdf([{ number: 'A', items: [], paper: 'ansid' }, { number: 'B', items: [] }], { paper: 'letter' }));
ok(/MediaBox \[0 0 2448 1584\]/.test(pdf) && /MediaBox \[0 0 792 612\]/.test(pdf), 'a set prints each sheet on its own paper', (pdf.match(/MediaBox \[[^\]]*\]/g) || []).join(' '));
console.log(`sheet order and scales: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
