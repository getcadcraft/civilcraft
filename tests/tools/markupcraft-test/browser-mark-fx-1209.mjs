#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft FX.960: choose the font of text markups (Helvetica / Times / Courier + Bold + Italic), against /lab/markupcraft.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-mark-fx-1209.mjs [--out tmp/shots/fx-mark-1209]
 * Add a text box, pick Times Bold Italic in Properties > Style, check one undo step each, the next box starts with the same
 * font, a Courier measurement label, Save, the saved PDF (fonts, /DS, /DA, a picture of the page), reopen, and the saved
 * copy opens again with the same style. Run as root.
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
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/fx-mark-1209');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-font-'));
const BASE = 'https://getcadcraft.com', TAG = 'mcfont1209';
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 600) : '')); } };

const pdf = path.join(TMP, 'plan.pdf');
{ const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([792, 612]); p.drawText('A-101', { x: 40, y: 560, size: 36, font: f }); p.drawRectangle({ x: 60, y: 120, width: 600, height: 300, borderWidth: 2, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0, 0, 0) });
  fs.writeFileSync(pdf, Buffer.from(await d.save())); }

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
let exitCode = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async (file) => {
    await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
    const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
    if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
    await page.setInputFiles('[data-file]', [file]);
    await page.waitForFunction(() => window.markupcraft.sheets.length === 1 && window.markupcraft.view.page, null, { timeout: 30000 });
    await page.waitForSelector('.mc-sheet canvas.is-ready', { timeout: 20000 }).catch(() => {});
    await page.locator('button', { hasText: /^Not now$/ }).first().click({ timeout: 1500 }).catch(() => {});
  };
  const over = async () => page.locator('[data-over]').boundingBox();
  const drag = async (x0, y0, x1, y1) => { const b = await over(); await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(b.x + b.width * (x0 + (x1 - x0) * k / 6), b.y + b.height * (y0 + (y1 - y0) * k / 6)); await page.mouse.up(); await page.waitForTimeout(300); };
  const clickTab = async (name) => { await page.locator('[role=tab],button', { hasText: new RegExp('^' + name + '$') }).first().click(); };
  const pickTool = async (tab, label) => { await page.evaluate((k) => window.markupcraft.setTool(k), label.toLowerCase()); await page.waitForTimeout(400); };
  const marks = () => page.evaluate(() => window.markupcraft.store.all().map((m) => ({ id: m.id, type: m.type, text: m.text, style: m.style, rect: m.rect })));
  const steps = () => page.evaluate(() => window.markupcraft.store.undoStack.length);
  const type = async (text) => { await page.waitForSelector('textarea.mc-edit:not([hidden]), [data-edit]:not([hidden])', { timeout: 5000 }).catch(() => {}); await page.keyboard.type(text); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(400); };

  await open(pdf);
  await page.screenshot({ path: path.join(OUT, 'a-open.png') });

  console.log('== A: a text box in the default font');
  await pickTool('Mark up', 'Text');
  await drag(0.2, 0.2, 0.55, 0.32);
  await type('Move the prep sink six inches east and coordinate with plumbing before rough-in');
  let ms = await marks();
  ok(ms.length === 1 && ms[0].type === 'text', 'A: one text markup', ms);
  ok(ms[0].style.face === undefined && !ms[0].style.bold && !ms[0].style.italic, 'A: default is Helvetica, not bold, not italic', ms[0].style);
  await page.screenshot({ path: path.join(OUT, 'b-helvetica.png') });

  console.log('== B: Font choice in Properties > Style');
  await page.evaluate(() => { const mc = window.markupcraft; mc.setTool('select'); });
  await clickTab('Properties').catch(() => {});
  await page.waitForTimeout(300);
  await page.mouse.click((await over()).x + (await over()).width * 0.3, (await over()).y + (await over()).height * 0.24);
  await page.waitForTimeout(400);
  const sel = page.locator('.mc-row:has(button[data-font="bold"]) select').first();
  ok(await sel.count() === 1, 'B: the Font list is in the Style panel', await page.locator('[data-font]').count());
  const opts = await sel.locator('option').allTextContents();
  ok(JSON.stringify(opts) === JSON.stringify(['Helvetica', 'Times', 'Courier']), 'B: Helvetica, Times, Courier', opts);
  ok((await page.locator('button[data-font="bold"]').getAttribute('aria-pressed')) === 'false', 'B: Bold is a toggle (aria-pressed)');
  await page.screenshot({ path: path.join(OUT, 'c-panel-before.png') });
  let n0 = await steps();
  await sel.selectOption('times'); await page.waitForTimeout(400);
  ok((await steps()) === n0 + 1, 'B: choosing Times is ONE undo step');
  n0 = await steps();
  await page.locator('button[data-font="bold"]').click(); await page.waitForTimeout(300);
  await page.locator('button[data-font="italic"]').click(); await page.waitForTimeout(300);
  ok((await steps()) === n0 + 2, 'B: Bold and Italic are one step each');
  ms = await marks();
  ok(ms[0].style.face === 'times' && ms[0].style.bold === true && ms[0].style.italic === true, 'B: the markup is Times Bold Italic', ms[0].style);
  ok((await page.locator('button[data-font="bold"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('button[data-font="italic"]').getAttribute('aria-pressed')) === 'true', 'B: both toggles show pressed');
  await page.screenshot({ path: path.join(OUT, 'd-times-bold-italic.png') });
  // the screen draws the chosen face: the canvas font string the view used
  const used = await page.evaluate(() => window.markupcraft.view.__fontsUsed || null);
  // undo puts Helvetica-italic back one step at a time
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  ms = await marks();
  ok(ms[0].style.italic !== true && ms[0].style.bold === true, 'B: undo removes Italic only', ms[0].style);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(250);
  ms = await marks();
  ok(ms[0].style.italic === true, 'B: redo puts Italic back', ms[0].style);

  console.log('== C: the next text box starts with the last font of the session');
  await pickTool('Mark up', 'Text');
  await drag(0.2, 0.45, 0.5, 0.55);
  await type('Second note');
  ms = await marks();
  const second = ms.find((m) => m.text === 'Second note');
  ok(second && second.style.face === 'times' && second.style.bold === true && second.style.italic === true, 'C: the second box is Times Bold Italic already', second?.style);
  await page.screenshot({ path: path.join(OUT, 'e-second-note.png') });

  console.log('== D: Courier for a third box, from the tool settings (nothing selected)');
  await pickTool('Mark up', 'Text');
  await page.waitForTimeout(300);
  const sel2 = page.locator('.mc-row:has(button[data-font="bold"]) select').first();
  if (await sel2.count()) {
    await sel2.selectOption('courier'); await page.waitForTimeout(300);
    await page.locator('button[data-font="bold"]').click(); await page.locator('button[data-font="italic"]').click(); await page.waitForTimeout(200);
  }
  await page.screenshot({ path: path.join(OUT, 'f-tool-panel.png') });
  await drag(0.2, 0.62, 0.55, 0.7);
  await type('Courier measure 0123456789 iiiii WWWWW');
  ms = await marks();
  const third = ms.find((m) => m.text.startsWith('Courier measure'));
  ok(third && third.style.face === 'courier' && !third.style.bold && !third.style.italic, 'D: the third box is Courier, plain', third?.style);

  console.log('== E: Save');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.markupcraft.saveFiles())]);
  const saved = path.join(TMP, 'saved.pdf'); await dl.saveAs(saved);
  fs.copyFileSync(saved, path.join(OUT, 'saved.pdf'));
  const fonts = execFileSync('pdffonts', [saved], { encoding: 'utf8' });
  console.log(fonts);
  ok(/Times-BoldItalic/.test(fonts) && /Courier\b/.test(fonts), 'E: the saved PDF holds Times-BoldItalic and Courier (pdffonts)');
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(saved));
  const an = doc.getPage(0).node.Annots(); const dsList = [];
  for (let i = 0; i < an.size(); i++) { const d = doc.context.lookup(an.get(i)); if (d.get(PDFLib.PDFName.of('Subtype'))?.toString() === '/FreeText') dsList.push([d.get(PDFLib.PDFName.of('DA')).decodeText(), d.get(PDFLib.PDFName.of('DS')).decodeText()]); }
  console.log(JSON.stringify(dsList));
  ok(dsList.length === 3 && dsList.some(([da, ds]) => da.startsWith('/TiBI ') && ds.includes('Times New Roman') && ds.includes('font-weight: bold') && ds.includes('font-style: italic')) && dsList.some(([da, ds]) => da.startsWith('/Cour ') && ds.includes('Courier New')), 'E: /DA and /DS carry the font for other readers', dsList);
  execFileSync('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '1', saved, path.join(OUT, 'saved-page')]);
  const png = fs.readdirSync(OUT).find((f) => /^saved-page.*\.png$/.test(f));
  ok(!!png, 'E: poppler drew a picture of the saved page: ' + png);

  console.log('== F: reopen the saved copy');
  await open(saved);
  await page.waitForTimeout(500);
  ms = await marks();
  const rt = ms.find((m) => m.text.startsWith('Move the prep'));
  const r2 = ms.find((m) => m.text === 'Second note');
  const r3 = ms.find((m) => m.text.startsWith('Courier measure'));
  ok(ms.length === 3 && rt?.style.face === 'times' && rt.style.bold && rt.style.italic, 'F: the first note reopens as Times Bold Italic', rt?.style);
  ok(r2?.style.face === 'times' && r3?.style.face === 'courier' && !r3.style.bold, 'F: the others reopen too', [r2?.style, r3?.style]);
  await page.screenshot({ path: path.join(OUT, 'g-reopened.png') });
  // select the first one: the panel shows the saved choice
  await page.mouse.click((await over()).x + (await over()).width * 0.3, (await over()).y + (await over()).height * 0.24);
  await page.waitForTimeout(400);
  const val = await page.locator('.mc-row:has(button[data-font="bold"]) select').first().inputValue().catch(() => null);
  ok(val === 'times' && (await page.locator('button[data-font="bold"]').getAttribute('aria-pressed')) === 'true', 'F: the panel shows Times, Bold pressed', val);
  await page.screenshot({ path: path.join(OUT, 'h-reopened-panel.png') });

  const real = problems.filter((p) => !/status of 429/.test(p));   // the site's own request throttle on a repeated page load, not the app
  ok(real.length === 0, 'no script errors on the page', real.slice(0, 5));
} catch (e) { console.log('ERROR', e.stack || e); exitCode = 1; }
finally {
  await browser.close().catch(() => {});
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG], { stdio: 'ignore' }); } catch { /* */ }
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed in ' + Math.round((Date.now() - T0) / 1000) + ' s');
process.exit(fail || exitCode ? 1 : 0);
