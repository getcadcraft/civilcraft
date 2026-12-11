#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft: the "Your name on markups" box must never cost a click (FX.879), against /lab/markupcraft, PRO-cad1 Ribbon.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-markup-name-1207.mjs [--out tmp/shots/msg1207-ex-markup-name]
 * Signed out on purpose: with no account the box is the one that asks. Run as root.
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
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/msg1207-ex-markup-name');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-name-'));
const BASE = 'https://getcadcraft.com', TAG = 'mcname1207';
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 500) : '')); } };

const pdf = path.join(TMP, 'plan.pdf');
{ const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([792, 612]); p.drawText('A-101', { x: 40, y: 560, size: 36, font: f }); p.drawRectangle({ x: 60, y: 120, width: 600, height: 300, borderWidth: 2 });
  fs.writeFileSync(pdf, Buffer.from(await d.save())); }

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
let exitCode = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  // the lab needs a sign-in, but the box only asks a person with no account name: take the page's account element out, as for a visitor
  await ctx.route(/\/lab\/markupcraft(\?|$)/, async (route) => { const r = await route.fetch(); let b = await r.text(); b = b.replace(/id="cc-account"/g, 'id="cc-account-x"'); await route.fulfill({ response: r, body: b }); });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
    await page.evaluate(() => { try { localStorage.removeItem('markupcraft.author'); } catch { /* */ } });
    await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
    const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
    if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
    await page.setInputFiles('[data-file]', [pdf]);
    await page.waitForFunction(() => window.markupcraft.sheets.length === 1 && window.markupcraft.view.page, null, { timeout: 30000 });
    await page.waitForSelector('.mc-sheet canvas.is-ready', { timeout: 20000 }).catch(() => {});
  };
  const st = () => page.evaluate(() => { const mc = window.markupcraft; return { tool: mc.tool, n: mc.store.all().length, pending: !!mc.pending, dlg: !!document.querySelector('dialog[open]'), status: document.querySelector('[data-status]')?.textContent, author: mc.author }; });
  await open();
  console.log('state', JSON.stringify(await st()));
  await page.screenshot({ path: path.join(OUT, 'a-open.png') });
  const clickTab = async (name) => { await page.locator('[role=tab],button', { hasText: new RegExp('^' + name + '$') }).first().click(); };
  const over = async () => (await page.locator('[data-over]').boundingBox());
  const setScale = async () => {
    await page.locator('[data-scale]').click();
    await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] select').first().selectOption({ index: 6 });
    await page.locator('dialog[open] button', { hasText: /Set scale/ }).click();
    await page.waitForTimeout(400);
  };
  const notNow = async () => { const b = page.locator('dialog[open] button', { hasText: /Not now/ }); if (await b.count()) { await b.click(); await page.waitForTimeout(300); return true; } return false; };
  const nMarks = () => page.evaluate(() => window.markupcraft.store.all().length);
  const pickTool = async (tab, label) => { await clickTab(tab); await page.locator('button', { hasText: new RegExp('^' + label + '$') }).first().click(); await page.waitForTimeout(400); };
  const twoClicks = async (dx = 0) => {
    const b = await over();
    await page.mouse.click(b.x + b.width * 0.3 + dx, b.y + b.height * 0.5);
    await page.waitForTimeout(150);
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
    await page.mouse.click(b.x + b.width * 0.5 + dx, b.y + b.height * 0.5);
    await page.waitForTimeout(300);
  };
  const fresh = async () => { await open(); await page.waitForTimeout(300); };

  const dlgOpen = () => page.locator('dialog[open]').count().then((n) => n > 0);
  const authors = () => page.evaluate(() => window.markupcraft.store.all().map((m) => m.author));
  const keepScale = async () => { window_cal = await page.evaluate(() => { const mc = window.markupcraft; return JSON.parse(JSON.stringify(mc.store.calibrations.get(mc.sheets[0].page.key))); }); };
  let window_cal = null;
  const applyScale = () => page.evaluate((cal) => { const mc = window.markupcraft; mc.store.change('Scale', (tx) => tx.setCalibration(mc.sheets[0].page.key, cal)); }, window_cal);
  const drag = async (x0, y0, x1, y1, steps = 6) => { const b = await over(); await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0); await page.mouse.down(); for (let k = 1; k <= steps; k++) await page.mouse.move(b.x + b.width * (x0 + (x1 - x0) * k / steps), b.y + b.height * (y0 + (y1 - y0) * k / steps)); await page.mouse.up(); await page.waitForTimeout(250); };
  const clickAt = async (x, y, opts) => { const b = await over(); await page.mouse.click(b.x + b.width * x, b.y + b.height * y, opts); await page.waitForTimeout(200); };

  console.log('== A: scale set first, then Length (the example flow)');
  await setScale();
  await keepScale();
  await pickTool('Measure', 'Length');
  ok(!(await dlgOpen()), 'A: picking Length opens no box');
  await twoClicks();
  ok((await nMarks()) === 1, 'A: the first two clicks made the measurement', await st());
  ok(await dlgOpen(), 'A: the name box opens once the measurement is finished');
  await page.screenshot({ path: path.join(OUT, 'a1-box-after-first-measure.png') });
  ok((await authors())[0] === '', 'A: the measurement is kept while the box is open, no name yet');
  ok(await notNow(), 'A: Not now closes it');
  ok((await nMarks()) === 1 && !(await dlgOpen()), 'A: the measurement is still there');
  await twoClicks(0);
  const b2 = await over();
  await page.mouse.click(b2.x + b2.width * 0.3, b2.y + b2.height * 0.6); await page.waitForTimeout(100);
  await page.mouse.move(b2.x + b2.width * 0.6, b2.y + b2.height * 0.6); await page.mouse.click(b2.x + b2.width * 0.6, b2.y + b2.height * 0.6); await page.waitForTimeout(300);
  ok((await nMarks()) >= 3 && !(await dlgOpen()), 'A: Not now is not asked again this session (3 measurements, no box)', await st());
  await page.screenshot({ path: path.join(OUT, 'a2-after-not-now.png') });
  console.log('status bar word:', await page.locator('[data-author]').textContent());
  await page.locator('[data-author]').click().catch(() => {});
  await page.waitForTimeout(300);
  ok(await dlgOpen() || await page.locator('[data-settings], .mc-settings').count() > 0, 'A: the status bar Set your name still opens the box', await st());
  await page.screenshot({ path: path.join(OUT, 'a3-set-your-name.png') });
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('== B: a cloud, then Save the name; the name goes on it, one undo step');
  await fresh(); await applyScale();
  const stepsBefore = await page.evaluate(() => window.markupcraft.store.undoStack.length);
  await pickTool('Mark up', 'Cloud');
  ok(!(await dlgOpen()), 'B: picking Cloud opens no box');
  await drag(0.25, 0.3, 0.55, 0.55);
  const nB = await nMarks();
  ok(nB === 1, 'B: the cloud was drawn by the first drag', await st());
  ok(await dlgOpen(), 'B: box opens after the cloud');
  await page.locator('#mc-dlg-author').fill('Dana Test');
  await page.locator('dialog[open] button', { hasText: /^Save$/ }).click();
  await page.waitForTimeout(300);
  ok((await authors())[0] === 'Dana Test', 'B: the name is on the cloud', await authors());
  const steps = await page.evaluate(() => window.markupcraft.store.undoStack.length);
  ok(steps - stepsBefore === 1, 'B: the cloud and its name are ONE undo step', { steps, stepsBefore });
  await page.screenshot({ path: path.join(OUT, 'b1-named.png') });
  await page.evaluate(() => window.markupcraft.store.undo());
  ok((await nMarks()) === 0, 'B: one Undo removes the cloud');
  await page.evaluate(() => window.markupcraft.store.redo());
  ok((await authors())[0] === 'Dana Test', 'B: Redo brings it back with the name', await authors());
  ok(await page.evaluate(() => window.markupcraft.author) === 'Dana Test' && (await page.locator('[data-author]').textContent()).includes('Dana'), 'B: the status bar shows the name');
  await drag(0.3, 0.7, 0.5, 0.8);
  ok(!(await dlgOpen()) && (await nMarks()) === 2, 'B: a second markup asks nothing');

  console.log('== C: every markup and measure tool: no box at the pick, none before the first markup is done');
  const tools = ['pen', 'highlight', 'line', 'arrow', 'arc', 'angle', 'rect', 'ellipse', 'polyline', 'polygon', 'cloudrect', 'cloud', 'callout', 'text', 'note', 'stamp', 'measure', 'area', 'count'];
  await fresh(); await applyScale();
  const picked = [];
  for (const tname of tools) { await page.evaluate((n) => window.markupcraft.setTool(n), tname); await page.waitForTimeout(120); if (await dlgOpen()) picked.push(tname); }
  ok(picked.length === 0, 'C: picking any of the ' + tools.length + ' tools opens no box', picked);
  const gestures = {
    pen: () => drag(0.2, 0.2, 0.4, 0.3), highlight: () => drag(0.2, 0.25, 0.5, 0.25), line: () => drag(0.2, 0.2, 0.5, 0.3), arrow: () => drag(0.2, 0.2, 0.5, 0.3),
    rect: () => drag(0.2, 0.2, 0.4, 0.4), ellipse: () => drag(0.2, 0.2, 0.4, 0.4), cloudrect: () => drag(0.2, 0.2, 0.4, 0.4),
    cloud: async () => { await clickAt(0.2, 0.2); await clickAt(0.4, 0.25); await clickAt(0.35, 0.45); await clickAt(0.2, 0.4, { clickCount: 2 }); },
    measure: () => drag(0.2, 0.5, 0.5, 0.5), stamp: () => clickAt(0.4, 0.4), count: () => clickAt(0.4, 0.4), note: () => clickAt(0.4, 0.4),
    polyline: async () => { await clickAt(0.2, 0.2); await clickAt(0.4, 0.25); await clickAt(0.5, 0.4, { clickCount: 2 }); },
    polygon: async () => { await clickAt(0.2, 0.2); await clickAt(0.4, 0.25); await clickAt(0.35, 0.45); await clickAt(0.2, 0.4, { clickCount: 2 }); },
    area: async () => { await clickAt(0.2, 0.2); await clickAt(0.4, 0.25); await clickAt(0.35, 0.45); await clickAt(0.2, 0.4, { clickCount: 2 }); },
    angle: async () => { await clickAt(0.2, 0.3); await clickAt(0.35, 0.4); await clickAt(0.5, 0.3); },
    text: async () => { await drag(0.2, 0.2, 0.45, 0.3); await page.keyboard.type('hello'); await page.locator('[data-over]').click({ position: { x: 5, y: 5 } }); await page.waitForTimeout(250); },
    callout: async () => { await drag(0.2, 0.2, 0.45, 0.3); await page.keyboard.type('hello'); await page.locator('[data-over]').click({ position: { x: 5, y: 5 } }); await page.waitForTimeout(250); },
    arc: async () => { await clickAt(0.2, 0.3); await clickAt(0.35, 0.4); await clickAt(0.5, 0.3); },
  };
  const result = {};
  for (const tname of tools) {
    await fresh(); await applyScale();
    await page.evaluate((n) => window.markupcraft.setTool(n), tname); await page.waitForTimeout(150);
    const dAtPick = await dlgOpen();
    const before = await nMarks();
    await gestures[tname]();
    await page.waitForTimeout(200);
    const after = await nMarks();
    const dAfter = await dlgOpen();
    result[tname] = { dAtPick, made: after - before, boxAfter: dAfter };
    if (dAfter) await notNow();
    console.log('  ' + tname.padEnd(10), JSON.stringify(result[tname]));
  }
  const bad = Object.entries(result).filter(([, r]) => r.dAtPick || r.made < 1 || !r.boxAfter);
  ok(bad.length === 0, 'C: each tool made its markup from the first gesture, with the box after it, never at the pick', bad);
} catch (e) { console.log('ERR', e); exitCode = 1; }
finally { await browser.close(); try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG]); } catch { /* */ } }
console.log(`pass ${pass} fail ${fail} ${((Date.now() - T0) / 1000).toFixed(1)}s`, problems.slice(0, 5));
process.exit(exitCode || (fail ? 1 : 0));
