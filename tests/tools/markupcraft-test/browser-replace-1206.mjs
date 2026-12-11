#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft: Replace pages from a PDF (FX.848) in a real (headless) browser, against /lab/markupcraft.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-replace-1206.mjs [--out tmp/shots/msg1206-markup-replace]
 * Right-click a thumbnail, the dialog (thumbnails, page box, keep markups), one undo step, Save, the saved PDF read back (page count,
 * sizes, text of every page), several thumbnails picked together, other-size pages, the Pages menu.
 * Test admin: tools/cadcraft-test/admin.php up|session|down mcrep1206. Run as root.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const pdfjs = await import(pathToFileURL(path.join(HERE, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
const STD = path.join(HERE, 'node_modules/pdfjs-dist/standard_fonts/') ;
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/msg1206-markup-replace');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-replace-'));
const BASE = 'https://getcadcraft.com', TAG = 'mcrep1206';
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 500) : '')); } };

const make = async (tag, sizes) => {
  const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  sizes.forEach(([w, h], i) => { const p = d.addPage([w, h]); p.drawText(tag + '-' + (i + 1), { x: 40, y: h - 90, size: 48, font: f }); p.drawRectangle({ x: 30, y: 30, width: w - 60, height: h - 60, borderWidth: 2, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0, 0, 0) }); });
  return Buffer.from(await d.save());
};
const textOf = async (bytes) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: STD, isEvalSupported: false }).promise;
  const text = [], sizes = [];
  for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); text.push((await pg.getTextContent()).items.map((x) => x.str).join('').trim()); sizes.push((pg.view[2] - pg.view[0]) + 'x' + (pg.view[3] - pg.view[1])); }
  await doc.loadingTask.destroy();
  return { text: text.join(), sizes: sizes.join() };
};
const BIG = [612, 792], ORIGP = path.join(TMP, 'orig-set.pdf'), REVP = path.join(TMP, 'rev-sheets.pdf');
fs.writeFileSync(ORIGP, await make('ORIG', [BIG, BIG, BIG, [792, 612]]));
fs.writeFileSync(REVP, await make('REV', [BIG, BIG, [1224, 792]]));

const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
let exitCode = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('markupcraft.author', JSON.stringify('Replace Tester')); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/markupcraft?space=paper', { waitUntil: 'networkidle' });
    const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
    if (orph) { await page.click('[data-autosave-discard-all]').catch(() => {}); }
    await page.setInputFiles('[data-file]', [ORIGP]);
    await page.waitForFunction(() => window.markupcraft.sheets.length === 4 && window.markupcraft.view.page, null, { timeout: 30000 });
    await page.evaluate(() => { const mc = window.markupcraft; mc.store.change('test', (tx) => { tx.add({ sheet: mc.sheets[1].page.key, type: 'rect', rect: [100, 100, 300, 200], author: 'T', comment: 'on old sheet 2' }); }); });
  };
  const settle = () => page.waitForFunction(() => document.querySelector('[data-busy]').hidden && window.markupcraft.view.page, null, { timeout: 30000 });
  const state = () => page.evaluate(() => { const mc = window.markupcraft; return { n: mc.sheets.length, cur: mc.cur, marks: mc.store.all().map((m) => [m.comment, mc.sheets.findIndex((s) => s.page.key === m.sheet)]), undo: mc.store.undoStack.length, redo: mc.store.redoStack.length, status: document.querySelector('[data-status]').textContent }; });
  const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-over]').focus().then(() => page.keyboard.press('Control+s'))]); const f = path.join(TMP, 'saved-' + Date.now() + '.pdf'); await d.saveAs(f); return fs.readFileSync(f); };
  const chooseAndReplace = async (triggerFn, files) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), triggerFn()]);
    await fc.setFiles(files);
    await page.waitForSelector('dialog.mc-dialog .mc-rep-grid');
  };

  console.log('== right-click a thumbnail');
  await open();
  await page.waitForSelector('.mc-sheet[data-i="1"] canvas.is-ready', { timeout: 20000 });
  await page.locator('.mc-sheet[data-i="1"]').click({ button: 'right' });
  await page.waitForSelector('[data-sheet-menu]');
  const items = await page.locator('[data-sheet-menu] button').allInnerTexts();
  ok(items[0] === 'Replace page from a PDF…', 'the thumbnail menu has Replace page from a PDF… first', items);
  ok((await state()).cur === 1, 'right-click opened that page');
  const mb = await page.locator('[data-sheet-menu]').boundingBox();
  ok(mb.x >= 0 && mb.y >= 0 && mb.x + mb.width <= 1440 && mb.y + mb.height <= 900, 'the menu stays inside the window', mb);
  await page.screenshot({ path: path.join(OUT, '01-thumb-menu.png') });

  console.log('== the dialog');
  await chooseAndReplace(() => page.click('[data-sheet-menu] [data-ctx="page-replace"]'), REVP);
  await page.waitForFunction(() => document.querySelectorAll('.mc-rep-cell canvas.is-ready').length >= 2, null, { timeout: 20000 });
  const dlgW = (await page.locator('dialog.mc-dialog').boundingBox()).width;
  ok(dlgW <= 460, 'the dialog has the app compact size', dlgW);
  ok(await page.locator('.mc-rep-cell').count() === 3 && await page.inputValue('#mc-dlg-replace-pages') === '1', 'three page thumbnails, page 1 chosen to start', await page.inputValue('#mc-dlg-replace-pages'));
  await page.waitForFunction(() => document.querySelector('#mc-dlg-replace-keep').checked, null, { timeout: 5000 }).catch(() => {});
  ok(await page.isChecked('#mc-dlg-replace-keep'), 'keep markups is ON when the sizes match');
  await page.click('.mc-rep-cell[data-i="2"]');
  await page.waitForFunction(() => !document.querySelector('#mc-dlg-replace-keep').checked, null, { timeout: 5000 }).catch(() => {});
  ok(!await page.isChecked('#mc-dlg-replace-keep') && /sizes differ/.test(await page.locator('.mc-rep-note').innerText()), 'a page of another size: keep markups OFF and the box says why', await page.locator('.mc-rep-note').innerText());
  await page.screenshot({ path: path.join(OUT, '02-dialog-other-size.png') });
  await page.fill('#mc-dlg-replace-pages', 'all');
  await page.waitForFunction(() => document.querySelectorAll('.mc-rep-cell[aria-pressed="true"]').length === 3);
  await page.fill('#mc-dlg-replace-pages', '7');
  await page.click('dialog.mc-dialog button[data-key="ok"]');
  ok(/outside/.test(await page.locator('.mc-dlg-err').innerText()), 'a page that is not there is refused in the dialog');
  await page.click('.mc-rep-row button');   // All pages
  await page.waitForFunction(() => document.querySelector('#mc-dlg-replace-keep').checked, null, { timeout: 5000 });
  await page.screenshot({ path: path.join(OUT, '03-dialog-all.png') });

  console.log('== one page out, three in, one undo step');
  await page.click('dialog.mc-dialog button[data-key="ok"]');
  await page.waitForSelector('dialog.mc-dialog', { state: 'detached' }); await settle();
  let s = await state();
  ok(s.n === 6 && s.cur === 1 && s.marks.length === 1 && s.marks[0][1] === 1, 'six pages; the markup is on the first new page', s);
  ok(s.undo === 1 && /Replaced/.test(s.status), 'one undo step, said in the status', s);
  await page.screenshot({ path: path.join(OUT, '04-replaced.png') });
  const saved = await save();
  const st = await textOf(saved);
  ok(st.text === 'ORIG-1,REV-1,REV-2,REV-3,ORIG-3,ORIG-4' && st.sizes === '612x792,612x792,612x792,1224x792,612x792,792x612', 'saved PDF read back: page count, sizes and the text of each page', st);
  const sdoc = await PDFLib.PDFDocument.load(saved);
  ok(sdoc.getPageCount() === 6, 'page count of the saved PDF is 6');

  await page.locator('[data-over]').focus();
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.markupcraft.sheets.length === 4, null, { timeout: 30000 }); await settle();
  s = await state();
  ok(s.n === 4 && s.marks.length === 1 && s.marks[0][1] === 1 && s.redo === 1 && s.undo === 0, 'Undo (one press) puts all four old pages and the markup back', s);
  const back = await save();
  ok((await textOf(back)).text === 'ORIG-1,ORIG-2,ORIG-3,ORIG-4', 'saved after undo: the original pages');
  await page.locator('[data-over]').focus();
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => window.markupcraft.sheets.length === 6, null, { timeout: 30000 }); await settle();
  s = await state();
  ok(s.n === 6 && s.marks[0][1] === 1 && s.undo === 1, 'Redo replaces them again', s);

  console.log('== several thumbnails picked, page for page');
  await page.evaluate(() => window.markupcraft.store.undo());
  await page.waitForFunction(() => window.markupcraft.sheets.length === 4, null, { timeout: 30000 }); await settle();
  await page.waitForSelector('.mc-sheet[data-i="2"]');
  await page.locator('.mc-sheet[data-i="1"]').click();
  await page.locator('.mc-sheet[data-i="2"]').click({ modifiers: ['Control'] });
  ok(await page.locator('.mc-sheet.is-picked').count() === 2, 'Ctrl+click picks a second thumbnail');
  await page.locator('.mc-sheet[data-i="2"]').click({ button: 'right' });
  const t2 = await page.locator('[data-sheet-menu] button').first().innerText();
  ok(/Replace 2 pages/.test(t2), 'the menu says it replaces the 2 picked pages', t2);
  await page.screenshot({ path: path.join(OUT, '05-two-picked.png') });
  await chooseAndReplace(() => page.click('[data-sheet-menu] [data-ctx="page-replace"]'), REVP);
  await page.fill('#mc-dlg-replace-pages', '1-2');
  await page.waitForFunction(() => document.querySelectorAll('.mc-rep-cell[aria-pressed="true"]').length === 2);
  await page.click('dialog.mc-dialog button[data-key="ok"]');
  await page.waitForSelector('dialog.mc-dialog', { state: 'detached' }); await settle();
  s = await state();
  ok(s.n === 4 && s.marks.length === 1 && s.marks[0][1] === 1, 'two pages for two: still four pages, the markup on the page that took its place', s);
  const st2 = await textOf(await save());
  ok(st2.text === 'ORIG-1,REV-1,REV-2,ORIG-4', 'saved: the two picked pages are the two chosen ones', st2);

  console.log('== the Pages menu');
  await page.click('[data-pages-menu] > summary');
  ok(await page.locator('[data-pages-menu] [data-act="page-replace"]').isEnabled(), 'Pages menu has Replace pages from a PDF…');
  await page.screenshot({ path: path.join(OUT, '06-pages-menu.png') });
  await page.keyboard.press('Escape');
  ok(problems.length === 0, 'no console errors', problems);
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e.stack || e)); exitCode = 1;
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG]); } catch { /* */ }
}
console.log(`${pass} passed, ${fail} failed, ${Math.round((Date.now() - T0) / 1000)} s`);
process.exit(fail || exitCode ? 1 : 0);
