/* SPDX-License-Identifier: Apache-2.0 */
/** sheet-sets-test.mjs: MW.301 sheet sets, names, receipts, matching to an issue. DOM-free: node tools/bimcraft-test/sheet-sets-test.mjs */
import path from 'node:path';
const APP = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public_html/assets/apps/bimcraft/dev');
const S = await import(path.join(APP, 'sheet-sets.js'));
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
const sheets = ['sheet-1', 'sheet-2', 'sheet-3', 'sheet-4', 'sheet-5', 'sheet-6'].map((id, i) => ({ id, number: 'A-10' + (i + 1), title: 'Plan ' + (i + 1) }));
let r = S.addSet([], 'Permit set', ['sheet-4', 'sheet-1', 'sheet-3', 'sheet-2']), sets = r.sets;
ok(sets.length === 1 && sets[0].name === 'Permit set' && sets[0].sheets.join() === 'sheet-4,sheet-1,sheet-3,sheet-2' && sets[0].out === 'pdf-one', 'add: name, order kept');
ok(S.sheetsOf(sets[0], sheets).map((s) => s.number).join() === 'A-104,A-101,A-103,A-102', 'sheetsOf follows the set order');
ok(S.sheetsOf(null, sheets).length === 6, 'All sheets: every sheet');
sets = S.orderSet(sets, r.id, ['sheet-1', 'sheet-2', 'sheet-3', 'sheet-4']);
ok(sets[0].sheets.join() === 'sheet-1,sheet-2,sheet-3,sheet-4', 'order');
sets = S.renameSet(sets, r.id, '  Tender  ');
ok(sets[0].name === 'Tender', 'rename trims');
const d = S.duplicateSet(sets, r.id);
ok(d.sets.length === 2 && d.id === 'set-2' && d.sets[1].sheets.join() === sets[0].sheets.join() && d.sets[1].sheets !== sets[0].sheets, 'duplicate is a separate copy');
sets = S.tickSheet(S.tickSheet(d.sets, 'set-2', 'sheet-6', true), 'set-2', 'sheet-1', false);
ok(sets[1].sheets.join() === 'sheet-2,sheet-3,sheet-4,sheet-6', 'tick on and off');
sets = S.dropGoneSheets(sets, ['sheet-1', 'sheet-2', 'sheet-4', 'sheet-6']);
ok(sets[0].sheets.length === 3 && sets[1].sheets.join() === 'sheet-2,sheet-4,sheet-6', 'a deleted sheet drops out of every set');
ok(S.deleteSet(sets, 'set-1').length === 1, 'delete');
ok(S.cleanSets([{ id: 'x', name: '', out: 'bad', sheets: ['a', 'a', ''] }, null, { name: 'no id' }])[0].out === 'pdf-one' && S.cleanSets([{ id: 'x', sheets: ['a', 'a'] }])[0].sheets.length === 1, 'clean: bad out, doubles, no id');
// names
ok(S.fileName(null, { number: 'A-101', title: 'Level 1 plan', revision: 'B' }) === 'A-101 - Level 1 plan - B', 'default pattern');
ok(S.fileName(null, { number: 'A-101', title: 'Level 1 plan', revision: '' }) === 'A-101 - Level 1 plan', 'no revision: no dangling dash');
ok(S.fileName('{set}_{number}_{date}', { number: 'A/1', set: 'Permit: set', date: '2026-12-09' }) === 'Permit- set_A-1_2026-12-09', 'fields and cleaning');
ok(S.cleanName('  ..a<b>c?.  ') === 'a-b-c' && S.cleanName('???') === 'sheet' && S.cleanName('x'.repeat(300)).length === 120, 'cleaning');
ok(S.uniqueNames(['a.pdf', 'A.pdf', 'b.pdf', 'a.pdf']).join() === 'a.pdf,A (2).pdf,b.pdf,a (3).pdf', 'unique names', S.uniqueNames(['a.pdf', 'A.pdf', 'b.pdf', 'a.pdf']));
// receipts
ok(S.bytePrint(new Uint8Array([1, 2, 3])) === S.bytePrint(new Uint8Array([1, 2, 3])) && S.bytePrint(new Uint8Array([1, 2, 3])) !== S.bytePrint(new Uint8Array([1, 2, 4])), 'print: same bytes same print');
let list = [];
for (let i = 0; i < 205; i++) list = S.addReceipt(list, S.makeReceipt({ id: S.nextReceiptId(list), set: 'S', when: '2026-12-09', out: 'pdf-one', files: [{ name: 'f.pdf', sheet: 'sheet-1', revision: 'A', pages: 1, bytes: 10, print: 'x' }] }));
ok(list.length === 200 && list[0].id === 'rc-205', 'receipts: newest first, capped at 200', [list.length, list[0].id]);
const rc = S.makeReceipt({ id: 'rc-1', set: 'Permit', when: '2026-12-07', by: 'Ann', out: 'pdf-one', files: ['sheet-1', 'sheet-2'].map((s) => ({ name: s + '.pdf', sheet: s, revision: 'A', pages: 6, bytes: 1234.4, print: 'abc' })) });
ok(S.pagesOf(rc) === 12 && rc.files[0].bytes === 1234 && rc.by === 'Ann', 'receipt shape');
ok(S.removeReceipt([rc], 'rc-1').length === 0, 'receipt removed');
ok(S.receiptsForIssue([rc], { sheets: [{ id: 'sheet-2', rev: 'A' }, { id: 'sheet-1', rev: 'A' }] }).length === 1, 'issue with the same sheets and revisions lists the receipt');
ok(S.receiptsForIssue([rc], { sheets: [{ id: 'sheet-1', rev: 'B' }, { id: 'sheet-2', rev: 'A' }] }).length === 0 && S.receiptsForIssue([rc], { sheets: [{ id: 'sheet-1', rev: 'A' }] }).length === 0, 'other revision or other sheets: none');
const one = S.makeReceipt({ id: 'rc-2', set: 'Permit', when: '2026-12-07', out: 'pdf-one', files: [{ name: 'p.pdf', sheet: '', revision: '', pages: 2, bytes: 5, print: 'x', of: [{ sheet: 'sheet-1', revision: '' }, { sheet: 'sheet-2', revision: '' }] }] });
ok(S.receiptSheets(one).length === 2 && S.pagesOf(one) === 2, 'one PDF lists its sheets (of)');
ok(S.receiptsForIssue([one], { sheets: [{ id: 'sheet-1', rev: 'A' }, { id: 'sheet-2', rev: 'A' }] }).length === 1, 'a publish made before the issue (no revision yet) is listed by the issue');
ok(S.receiptsForIssue([one], { sheets: [{ id: 'sheet-1', rev: 'A' }] }).length === 0 && S.receiptsForIssue([one], { sheets: [] }).length === 0, 'other sheets: none');
ok(S.fileNames([{ number: 'A-1', title: 'Plan', revision: 'B' }, { number: 'A-1', title: 'Plan', revision: 'B' }], { ext: 'dxf' }).join() === 'A-1 - Plan - B.dxf,A-1 - Plan - B (2).dxf', 'fileNames: pattern, extension, unique');
ok(S.advice([{ id: 's1', number: '1', views: [], missing: [0] }]).map((a) => a.kind).join() === 'gone', 'advice: a placed view that is gone (missing)');
ok(S.advice([{ id: 's1', number: '1', views: [{ ref: 'plan:x' }] }, { id: 's2', number: '2', views: [], revision: 'A' }], { issued: true, gone: (v) => v.ref === 'plan:x', empty: (s) => !s.views.length }).map((a) => a.kind).join() === 'gone,empty,norev', 'advice');
// project round trip with a stand-in writer (the IFC round trip is the browser check)
const store = new Map();
const w = { api: { GetTypeCodeFromName: () => 1, GetLineIDsWithType: () => ({ size: () => 1, get: () => 7 }) }, mid: 0, readPset: (id, n) => store.get(n) || null, upsertPset: (id, n, rows) => { const o = store.get(n) || {}; for (const [k, , v] of rows) o[k] = v; store.set(n, o); } };
ok(S.readSets(w).length === 0 && S.readReceipts(w).length === 0, 'an older project: no sets, no receipts');
const pj = 7; w.upsertPset(pj, S.SETS_PSET, [['Sets', 'IFCTEXT', JSON.stringify(sets)], ['Receipts', 'IFCTEXT', JSON.stringify([rc])]]);
ok(JSON.stringify(S.readSets(w)) === JSON.stringify(S.cleanSets(sets)) && S.readReceipts(w)[0].files.length === 2, 'round trip');
// the PDF writer's bookmarks
const RS = await import(path.join(APP, 'res-sheets.js'));
const pdf = Buffer.from(RS.setPdf([RS.blankSheet('A-1', 'One'), RS.blankSheet('A-2', 'Two'), RS.blankSheet('A-3', 'Three'), RS.blankSheet('A-4', 'Four')], { paper: 'a3', outline: true })).toString('latin1');
ok((pdf.match(/\/Type \/Page /g) || []).length === 4 && (pdf.match(/\/Dest \[/g) || []).length === 4 && /\/Title \(A-3 Three\)/.test(pdf) && pdf.indexOf('(A-1 One)') < pdf.indexOf('(A-4 Four)'), 'PDF: four pages, four bookmarks in order');
ok(!Buffer.from(RS.setPdf([RS.blankSheet('A-1', 'One')], { paper: 'a3' })).toString('latin1').includes('/Outlines'), 'PDF without outline option is as before');
// MW.1029: views that overlap or leave the drawing area, title block words that did not fit
{
  const v = (i, box) => ({ i, ref: 'v' + i, title: 'View ' + i, box });
  const sh = (id, views, extra = {}) => ({ id, number: id.toUpperCase(), views, area: [10, 28, 410, 287], ...extra });
  const kinds = (s, k) => S.advice([s]).filter((a) => a.kind === k);
  ok(S.advice([sh('a', [v(0, [20, 40, 100, 100]), v(1, [120, 40, 200, 100])])]).length === 0, 'apart: nothing listed');
  ok(kinds(sh('a', [v(0, [20, 40, 100, 100]), v(1, [99, 40, 200, 100])]), 'overlap').length === 0, 'overlap: exactly 1 mm is fine');
  ok(kinds(sh('a', [v(0, [20, 40, 100, 100]), v(1, [98.9, 40, 200, 100])]), 'overlap').length === 1, 'overlap: just over 1 mm');
  ok(kinds(sh('a', [v(0, [20, 40, 100, 100]), v(1, [50, 99, 200, 150])]), 'overlap').length === 0 && kinds(sh('a', [v(0, [20, 40, 100, 100]), v(1, [50, 98.9, 200, 150])]), 'overlap').length === 1, 'overlap: both directions are measured');
  const three = kinds(sh('a', [v(0, [20, 40, 100, 100]), v(1, [300, 40, 380, 100]), v(2, [60, 60, 140, 120])]), 'overlap');
  ok(three.length === 1 && three[0].views.map((x) => x.title).join() === 'View 0,View 2' && three[0].sheet === 'a', 'three views, two overlap: one line naming both', three);
  ok(kinds(sh('a', [v(0, [11, 29, 410, 287])]), 'offpage').length === 0 && kinds(sh('a', [v(0, [8.9, 40, 100, 100])]), 'offpage').length === 1, 'offpage: left edge, 1 mm');
  ok(kinds(sh('a', [v(0, [20, 40, 411.1, 100])]), 'offpage').length === 1 && kinds(sh('a', [v(0, [20, 40, 100, 288.1])]), 'offpage').length === 1 && kinds(sh('a', [v(0, [20, 26.9, 100, 100])]), 'offpage').length === 1 && kinds(sh('a', [v(0, [20, 27.5, 100, 100])]), 'offpage').length === 0, 'offpage: each side');
  ok(S.advice([{ id: 'a', number: 'A', views: [v(0, [-50, 0, 10, 10])] }]).length === 0, 'no drawing area known: no off-page line');
  ok(S.advice([sh('a', [])]).length === 0 && S.advice([{ id: 'a', number: 'A' }]).length === 0, 'no views: nothing');
  ok(kinds(sh('a', [], { titleCut: ['client', 'title'] }), 'titlefit')[0]?.cut.join() === 'client,title' && kinds(sh('a', [], { titleCut: [] }), 'titlefit').length === 0, 'titlefit follows titleCut');
  ok(S.advice(sheets).length === 0 && S.advice(sheets, { issued: true }).length === 6, 'callers with no options or old sheets: as before');
}
console.log(good + ' ok, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
