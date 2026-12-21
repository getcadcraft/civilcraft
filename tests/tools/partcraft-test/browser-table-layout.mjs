#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-table-layout.mjs — 0.16 MW.1016 in the lab page /lab/partcraft: a drawing table's columns moved, row height,
 * alignment and header row; the revision table's own headings, widths and order; save and reopen, PDF, SVG, an assembly
 * drawing, a template, the keyboard.
 *   [--out dir]     Run ONLY on the workstation (tools/gpu-remote/run.sh --lab).
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/table-layout/browser');
fs.mkdirSync(TMP, { recursive: true });

/** The words of a PDF the app wrote: its content streams, inflated where they are packed. */
function pdfWords(file) {
  const raw = fs.readFileSync(file), s = raw.toString('latin1');
  let out = s;
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const from = m.index + m[0].length, to = s.indexOf('endstream', from);
    try { out += zlib.inflateSync(raw.subarray(from, to)).toString('latin1'); } catch { /* not packed */ }
  }
  return out;
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const settled = async () => { await wait(120); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(60); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await wait(180); };
  const esc = async () => { if (!(await pc(() => !!(window.partcraft.drawing?.sel || window.partcraft.drawing?.tool)))) return; await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(200); await settled(); };   // with nothing selected Escape would close the sheet
  const menu = async (cmd) => { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); await wait(200); };
  const drawing = (asm = false) => pc((a) => JSON.parse(JSON.stringify((a ? window.partcraft.asm.drawing : window.partcraft.part.drawing) || {})), asm);
  const sheetTexts = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => ({ t: q.text, x: q.x, y: q.y, a: q.anchor, b: !!q.bold })));
  const table = async () => (await drawing()).items.find((q) => q.kind === 'table').table;
  const cell = (r, c) => page.locator(`[data-props] [data-table-grid] [data-cell="${r},${c}"]`);
  const typeIn = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await settled(); };
  const size = (name) => page.locator(`[data-props] [data-table-${name}]`);
  const row = (t, r) => t.cells[r].map((c) => (typeof c === 'string' ? c : c.s)).join('|');
  const op = async (name) => { await page.click(`[data-props] [data-table-op="${name}"]`); await settled(); };
  const undo = async () => { await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(250); await settled(); };
  const reopen = async (text, name) => {
    await pc(() => window.partcraft.leaveDrawing()); await wait(300);
    await pc(([t, n]) => { window.partcraft.openText(t, n); }, [text, name]); await wait(600);
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) { await page.click('dialog[open] button[data-key="discard"]'); await wait(300); }
    await built();
  };
  const toSheet = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled(); };
  const pickTable = async () => {
    const q = await pc(() => window.partcraft.drawing.sheet.items.find((x) => x.kind === 'table'));
    await clickSheet((q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2); await cell(1, 0).waitFor({ timeout: 5000 });
  };

  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built(); await toSheet();

  console.log('\n== 1 move a column');
  await menu('table'); await clickSheet(250, 200);
  await page.fill('#pc-table-rows', '3'); await page.fill('#pc-table-cols', '3');
  await page.click('dialog[open] button[data-key="make"]'); await wait(300); await settled();
  if (!(await cell(1, 0).isVisible())) await pickTable();
  await typeIn(cell(1, 0), '4'); await typeIn(cell(1, 1), '6'); await typeIn(cell(1, 2), '=A2+B2');
  for (const [c, w] of [[0, 20], [1, 30], [2, 40]]) { await cell(1, c).click(); await typeIn(size('width'), w); }
  await cell(1, 0).click(); ok(await page.isDisabled('[data-props] [data-table-op="col-left"]') && !(await page.isDisabled('[data-props] [data-table-op="col-right"]')), 'in the first column Move left is off');
  await cell(1, 2).click(); ok(await page.isDisabled('[data-props] [data-table-op="col-right"]'), 'in the last column Move right is off');
  await cell(1, 1).click(); ok((await size('width').inputValue()).startsWith('30'), 'the width box follows the cell: ' + await size('width').inputValue());
  const before = JSON.stringify(await table());
  await op('col-left');
  let tb = await table();
  ok(row(tb, 1) === '6|4|=B2+A2' && tb.cols.join() === '30,20,40', 'cells 6, 4, 10; widths 30, 20, 40; formula =B2+A2: ' + row(tb, 1) + ' ' + tb.cols.join());
  ok((await sheetTexts()).some((q) => q.t === '10'), 'the sheet shows 10');
  await undo();
  ok(JSON.stringify(await table()) === before, 'one Undo puts all back');
  await pickTable();

  console.log('\n== 2 a range that would be split');
  await typeIn(cell(2, 2), '=SUM(A2:B2)');
  const kept = JSON.stringify(await drawing());
  await cell(1, 2).click(); await op('col-left');
  ok(/range would be split/.test(await h.statusText()), 'refused with words: ' + await h.statusText());
  ok(JSON.stringify(await drawing()) === kept, 'nothing changed');
  await undo(); ok(row(await table(), 2) !== '||=SUM(A2:B2)', 'no undo step for the refusal: Undo takes back the typed formula');
  await pickTable();

  console.log('\n== 3 row height, alignment, header row');
  await cell(1, 1).click(); await typeIn(size('height'), 12);
  await cell(1, 1).click(); await size('align').selectOption('MC'); await settled();
  await cell(1, 1).click(); await page.check('[data-props] [data-table-header] input'); await settled();
  tb = await table();
  ok(tb.rows[1] === 12 && tb.cells[1][1].a === 'MC' && tb.kinds[1] === 'h', 'kept: height 12, Middle center, header row');
  ok((await size('height').inputValue()).startsWith('12') && (await size('align').inputValue()) === 'MC' && await page.isChecked('[data-props] [data-table-header] input'), 'the panel shows them');
  let texts = await sheetTexts();
  const b2 = texts.find((q) => q.t === '6'), a2 = texts.find((q) => q.t === '4');
  ok(b2.a === 'middle' && b2.b && a2.b, 'on the sheet B2 is centered and row 2 looks like a header');
  const look = JSON.stringify(texts.filter((q) => ['4', '6', '10'].includes(q.t)));
  await shot('table');
  await esc();
  const svg = fs.readFileSync(await download(() => page.click('[data-props] [data-sheet-format="svg"]')), 'utf8');
  ok(/text-anchor="middle"[^>]*>6</.test(svg), 'the SVG has the centered text');
  const pdf = await download(() => tool('dr-pdf'));
  ok(pdfWords(pdf).includes('(6)'), 'the PDF was written with the cell');
  let saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await reopen(saved, 'Plate-a.partcraft.json'); await toSheet();
  ok(JSON.stringify((await sheetTexts()).filter((q) => ['4', '6', '10'].includes(q.t))) === look, 'saved and reopened: the same');

  console.log('\n== 4 revision table columns');
  for (const desc of ['First issue', 'Holes moved']) {
    await page.click('[data-props] [data-rev-add]'); await settled();
    await typeIn(page.locator('[data-props] [data-rev-field="desc"]').last(), desc);
  }
  const plain = JSON.stringify(await sheetTexts());
  const fold = '[data-props] [data-rev-columns]';
  await page.focus(fold + ' > summary'); await page.keyboard.press('Enter'); await wait(150);
  ok(await page.isVisible(fold + ' [data-revcol-head="rev"]'), 'the Columns block opens with the keyboard');
  const box = (k, what) => page.locator(`${fold} [data-revcol-${what}="${k}"]`);
  ok(await box('rev', 'show').isDisabled(), 'the letter column cannot be unticked');
  ok(await box('desc', 'width').getAttribute('placeholder') === '98', 'the width in use is shown: ' + await box('desc', 'width').getAttribute('placeholder'));
  for (const [k, head] of [['rev', 'Mod'], ['desc', 'Change'], ['date', 'Dated'], ['by', 'Chk']]) await typeIn(box(k, 'head'), head);
  for (const [k, w] of [['rev', 10], ['desc', 80], ['date', 25]]) await typeIn(box(k, 'width'), w);
  await box('date', 'up').click(); await settled();
  await box('by', 'show').click(); await settled();
  ok(await page.getAttribute(fold, 'open') !== null, 'the block stays open');
  const rt = (await drawing()).revTable;
  ok(rt && rt.cols.map((c) => c.k + ':' + c.head + ':' + c.w).join() === 'rev:Mod:10,date:Dated:25,desc:Change:80', 'kept: ' + JSON.stringify(rt));
  texts = await sheetTexts();
  const W = await pc(() => window.partcraft.drawing.sheet.w), x = (s) => texts.find((q) => q.t === s && q.b)?.x;
  ok(x('Mod') === W - 125 + 1.5 && x('Dated') === x('Mod') + 10 && x('Change') === x('Dated') + 25, 'three columns Mod, Dated, Change, 115 mm: ' + [x('Mod'), x('Dated'), x('Change'), W]);
  ok(!x('Chk') && !x('Description') && !x('Rev.'), 'no fourth column and none of the old words');
  const clash = await pc(() => { const s = window.partcraft.drawing.sheet; const bx = [s.w - 125, s.h - 10 - 17, s.w - 10, s.h - 10]; return Object.entries(s.maps).filter(([id]) => s.views?.[id]).map(([id]) => [id, s.views[id]]).filter(([, v]) => v.x < bx[2] && v.x + v.w > bx[0] && v.y < bx[3] && v.y + v.h > bx[1]).map(([id]) => id).concat(s.views ? [] : ['no view boxes']); });
  ok(clash.length === 0, 'no view overlaps the table: ' + clash);
  await shot('revtable');
  await esc();
  const svg2 = fs.readFileSync(await download(() => page.click('[data-props] [data-sheet-format="svg"]')), 'utf8');
  ok(['>Mod<', '>Change<', '>Dated<'].every((s) => svg2.includes(s)) && !svg2.includes('>Description<'), 'the SVG carries the three headings');
  const words = pdfWords(await download(() => tool('dr-pdf')));
  ok(['(Mod)', '(Change)', '(Dated)'].every((s) => words.includes(s)) && !words.includes('(Description)'), 'the PDF too');

  console.log('\n== 5 save, reopen, reset');
  saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const shown = JSON.stringify(await sheetTexts());
  await reopen(saved, 'Plate-b.partcraft.json'); await toSheet();
  ok(JSON.stringify(await sheetTexts()) === shown, 'saved and reopened: the same');
  await page.click(fold + ' > summary').catch(() => {});
  if (await page.getAttribute(fold, 'open') === null) await page.click(fold + ' > summary');
  await page.click(fold + ' [data-revcol-reset]'); await settled();
  ok(!(await drawing()).revTable && JSON.stringify(await sheetTexts()) === plain, 'Reset columns: today\'s table again');
  await undo(); ok(!!(await drawing()).revTable, 'Reset is one undo step');

  console.log('\n== 8 keyboard, tags, names');
  if (await page.getAttribute(fold, 'open') === null) await page.click(fold + ' > summary');
  await page.focus(fold + ' > summary');
  const reached = new Set();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const n = await page.evaluate(() => { const a = document.activeElement; if (!a?.closest('[data-rev-columns]')) return null; return [Object.keys(a.dataset)[0], a.getAttribute('aria-label') || a.textContent.trim()]; });
    if (!n) break;
    reached.add(n[0]); ok(!!n[1], 'a name for ' + n[0]);
  }
  ok(['revcolShow', 'revcolHead', 'revcolWidth', 'revcolUp', 'revcolDown', 'revcolReset'].every((k) => reached.has(k)), 'Tab reaches every control: ' + [...reached]);
  await box('desc', 'up').focus(); await page.keyboard.press('Enter'); await settled();
  ok(await page.evaluate(() => !!document.activeElement?.closest('[data-revcol-row="desc"]')), 'after moving with the keyboard the focus stays on that column');
  await menu('revtag'); await clickSheet(60, 250); await settled();
  await page.click('[data-props] [data-rev-issue]').catch(async () => { await esc(); await page.click('[data-props] [data-rev-issue]'); });
  await page.fill('#pc-issue-rev', 'C'); await page.fill('#pc-issue-desc', 'Tagged'); await page.click('dialog[open] button[data-key="issue"]'); await wait(300); await settled();
  const tag = await pc(() => window.partcraft.drawing.sheet.items.find((q) => q.kind === 'revtag')?.text);
  const d8 = await drawing();
  ok(d8.revisions.at(-1).rev === 'C' && d8.revisions.at(-1).issued && tag === 'C' && (await sheetTexts()).some((q) => q.t === 'Tagged'), 'Issue revision writes the row and the tag shows its letter: ' + tag);

  console.log('\n== 6 bad files');
  saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  for (const [name, cols] of [['date twice', [{ k: 'rev' }, { k: 'date' }, { k: 'date' }]], ['no rev', [{ k: 'desc' }]], ['w -3', [{ k: 'rev', w: -3 }]]]) {
    const j = JSON.parse(saved); j.drawing.revTable = { cols };
    const was = h.problems.length;
    await pc(([t]) => { window.partcraft.openText(t, 'Bad.partcraft.json'); }, [JSON.stringify(j)]); await wait(700);
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) { await page.click('dialog[open] button[data-key="discard"]'); await wait(500); }
    const said = await page.evaluate(() => [...document.querySelectorAll('[data-status], dialog[open]')].map((e) => e.textContent).join(' '));
    ok(/revision table columns in this file are bad/.test(said) && h.problems.length === was, name + ' is refused with words: ' + said.slice(0, 120));
    if (await page.isVisible('dialog[open]')) await page.keyboard.press('Escape');
  }

  console.log('\n== 7 assembly and template');
  await toSheet();
  await page.fill('[data-props] [data-template-name]', 'Ours'); await page.click('[data-props] [data-template-save]'); await settled();
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  const asm = await pc(async () => {
    const { P, S } = window.partcraft, base = new URL('.', document.querySelector('script[src*="partcraft.js"]').src);
    const A = await import(new URL('assembly.js', base).href);
    const part = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 20]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    const a = A.newAssembly('Pair'); A.insertPart(a, part);
    return A.toJSON(a);
  });
  await pc((t) => { window.partcraft.openText(t, 'Pair.partcraft-asm.json'); }, asm); await wait(800);
  if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await pc(() => window.partcraft.asmBuilt()); await wait(500);
  await tool('drawing'); await settled();
  ok(await page.isVisible(fold + ' > summary'), 'an assembly drawing has the Columns block');
  await page.selectOption('[data-props] [data-template-pick]', 'Ours'); await page.click('[data-props] [data-template-apply]'); await settled();
  ok((await drawing(true)).revTable?.cols.length === 3, 'the template gives the columns to a new drawing');
  await page.click('[data-props] [data-rev-add]'); await settled();
  texts = await sheetTexts();
  ok(texts.some((q) => q.t === 'Mod') && texts.some((q) => q.t === 'Dated') && !texts.some((q) => q.t === 'Description'), 'and the assembly sheet shows them');
  if (await page.getAttribute(fold, 'open') === null) await page.click(fold + ' > summary');
  await page.click(fold + ' [data-revcol-reset]'); await settled();
  ok((await sheetTexts()).some((q) => q.t === 'Description'), 'Reset on the assembly drawing');
  await shot('assembly');

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/table-layout/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
