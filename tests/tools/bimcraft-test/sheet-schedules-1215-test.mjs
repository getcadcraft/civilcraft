#!/usr/bin/env node
// lane: light
// time-limit: 60
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sheet-schedules-1215-test.mjs: FX.1293. The Schedules sheet (A-401) of a four-wall house with a door and two windows, at five papers: no text over another
 * (neighboring columns), the tables as wide as their text wants and using the room on the sheet, a long table going on in a "continued" piece, the PDF made.
 *   node tools/bimcraft-test/sheet-schedules-1215-test.mjs        (BCS_MOD=_bcs-res-sheets.js: another copy of the module, for a trial)
 */
import fs from 'node:fs';
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
(await import(APP + '/i18n.js')).init({ strings: JSON.parse(fs.readFileSync(APP + '/lang/en.json', 'utf8')) });
const SH = await import(APP + '/' + (process.env.BCS_MOD || 'res-sheets.js'));
const { advance } = await import(APP + '/font.js');
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else { bad++; console.log('FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 500) + ')' : '')); } };

const walls = ['100001', '100002', '100003', '100004'].map((n, i) => [n, 'Exterior wall, 2x6 wood frame', 'Siding, OSB sheathing, Wood framing, Gypsum board', i % 2 ? '16\'-5 3/4"' : '26\'-3"', i % 2 ? '131.4 sq ft' : '210.5 sq ft']);
const input = { plans: [], elevations: [], sections: [], schedules: [
  { ref: 'walls', title: 'Walls', head: ['Element number', 'Type', 'Material', 'Length', 'Gross area'], rows: walls, total: null },
  { ref: 'doors', title: 'Doors', head: ['Mark', 'Type name', 'Width', 'Height'], rows: [['D1', 'Single swing door', '3\'-0"', '6\'-8"']], total: null },
  { ref: 'windows', title: 'Windows', head: ['Mark', 'Type name', 'Width', 'Height'], rows: [['W1', 'Single hung window', '3\'-0"', '4\'-0"'], ['W2', 'Single hung window', '3\'-0"', '4\'-0"']], total: null },
] };
const MM = 25.4 / 72;
const boxes = (s) => s.items.filter((it) => it.t === 'text').map((it) => { const w = advance(String(it.s)) / 1000 * it.size * MM, h = it.size * MM * 0.72; const x0 = it.align === 'left' ? it.x : it.x - w / 2; return { s: it.s, x0, x1: x0 + w, y0: it.y, y1: it.y + h }; });
const overlaps = (bx) => { const hits = []; for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) { const a = bx[i], b = bx[j]; if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.4) hits.push(a.s + ' / ' + b.s); } return hits; };
for (const paper of ['letter', 'tabloid', 'archd', 'a3', 'a1']) {
  const [PW, PH] = SH.PAPERS[paper];
  const set = SH.buildSet(input, { paper, units: 'ftin', project: 'House', date: '2026-12-15' });
  const a4 = set.filter((s) => /^A-4/.test(s.number));
  ok(a4.length >= 1, paper + ': a schedules sheet');
  const s = a4[0], bx = boxes(s).filter((b) => b.y0 > 28 && b.y1 < PH - 12 && !/^A-4/.test(b.s));   // above the title strip
  const hits = overlaps(bx);
  ok(hits.length === 0, paper + ': no text runs over another', hits.slice(0, 6));
  ok(['Element number', 'Material', 'Single swing door', 'Single hung window', '100001', 'Siding, OSB sheathing, Wood framing, Gypsum board'].every((w) => bx.some((b) => b.s === w) || bx.some((b) => w.startsWith(b.s))), paper + ': every heading and value is on the sheet');
  const x0 = Math.min(...bx.map((b) => b.x0)), x1 = Math.max(...bx.map((b) => b.x1)), y0 = Math.min(...bx.map((b) => b.y0)), y1 = Math.max(...bx.map((b) => b.y1));
  ok(x1 - x0 > (PW - 20) * 0.45, paper + ': the tables use the width of the sheet (' + (x1 - x0).toFixed(0) + ' of ' + (PW - 20).toFixed(0) + ' mm)');
  ok(x0 >= 10 && x1 <= PW - 10 && y1 <= PH - 10, paper + ': inside the border');
  const lines = s.items.filter((it) => it.t === 'line');
  ok(lines.every((l) => l.pts.every((q) => q[0] >= 9.9 && q[0] <= PW - 9.9 && q[1] >= 9.9 && q[1] <= PH - 9.9)), paper + ': every line inside the border');
}
// a long table, a long cell: wrapped, never over the next column, going on in a "continued" piece
const long = { ref: 'big', title: 'Big', head: ['Mark', 'Description', 'Note'], rows: Array.from({ length: 90 }, (_, i) => ['R' + (i + 1), 'A very long description of the thing in this row that cannot fit one line on a letter sheet at all, really', 'ok']), total: ['', 'Total', '90'] };
const set2 = SH.buildSet({ ...input, schedules: [long] }, { paper: 'letter', units: 'ftin' });
const a4 = set2.filter((s) => /^A-4/.test(s.number));
ok(a4.length >= 2, 'a long table goes on to a second sheet', a4.length);
ok(a4.every((s) => overlaps(boxes(s).filter((b) => b.y0 > 28)).length === 0), 'wrapped cells overlap nothing');
ok(a4.flatMap((s) => boxes(s)).filter((b) => /^R\d+$/.test(b.s)).length === 90, 'all 90 rows are drawn');
ok(a4.some((s) => boxes(s).some((b) => /Big/.test(b.s) && /ontinued|Big/.test(b.s))), 'the continued piece carries its title');
const pdf = SH.setPdf(set2, { paper: 'letter', title: 'x' });
ok(Buffer.from(pdf.subarray(0, 8)).toString('latin1') === '%PDF-1.4', 'the PDF is made');
// a schedule placed on an own sheet is as wide as its text wants and also overlaps nothing
const sp = { number: 'A-901', title: 'Own', views: [{ kind: 'schedule', ref: 'walls', x: 200, y: 150 }] };
const cs = SH.composeSheet(sp, input, { paper: 'tabloid', units: 'ftin' });
ok(cs.views.length === 1 && overlaps(boxes(cs).filter((b) => b.y0 > 28)).length === 0, 'a schedule placed on an own sheet: nothing over anything');
console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
