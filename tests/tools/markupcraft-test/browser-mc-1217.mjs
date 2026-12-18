#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft FX.1338: several selected markups have a Layer list, against /lab/markupcraft, PRO-cad1 Ribbon.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-fx1121.mjs [--out tmp/shots/msg1217-mc]
 * Signed out on purpose: with no account the box is the one that asks. Run as root.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { showSetting } from '../shell-test/show-setting.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/msg1217-mc');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-layer-'));
const BASE = 'https://getcadcraft.com', TAG = 'mclayer1217';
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
  await open();
  const clickTab = async (name) => { await page.locator('[role=tab],button', { hasText: new RegExp('^' + name + '$') }).first().click(); };
  const over = async () => (await page.locator('[data-over]').boundingBox());
  const status = () => page.locator('[data-status]').innerText();
  await page.keyboard.press('Control+,');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  const show = (sel) => showSetting(page, sel);
  await show('[name="mcUnit"]'); await page.selectOption('[name="mcUnit"]', 'm');
  ok(await page.locator('[name="mcDec"]').count() === 1, 'Settings has the Decimals on measurements field');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[data-app-settings]', { state: 'hidden' });
  await page.locator('[data-scale]').click();
  await page.waitForSelector('dialog[open]');
  await page.locator('dialog[open] select').first().selectOption({ label: '1:200' });
  await page.locator('dialog[open] button', { hasText: /Set scale/ }).click();
  await page.waitForTimeout(400);
  const nn = page.locator('dialog[open] button', { hasText: /Not now/ }); if (await nn.count()) await nn.click();
  const measureOnce = async (y) => {
    await clickTab('Measure'); await page.locator('button', { hasText: /^Length$/ }).first().click(); await page.waitForTimeout(300);
    const b = await over();
    await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * y); await page.waitForTimeout(150);
    await page.mouse.move(b.x + b.width * 0.55, b.y + b.height * y); await page.mouse.click(b.x + b.width * 0.55, b.y + b.height * y); await page.waitForTimeout(400);
    const nm = page.locator('dialog[open] button', { hasText: /Not now/ }); if (await nm.count()) await nm.click();
    return status();
  };
  await measureOnce(0.4); await measureOnce(0.6);
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.waitForTimeout(600);
  const layer = page.locator('.pg-row, .mc-props').getByLabel('Layer', { exact: true }).first();
  ok(await layer.count() === 1, 'two selected: the panel has a Layer list', await page.locator('[data-props], .mc-props').first().innerText().catch(() => ''));
  await layer.selectOption({ label: await layer.locator('option').last().innerText() });
  await page.waitForSelector('#mc-dlg-layer'); await page.fill('#mc-dlg-layer', 'Walls'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  const now = () => page.locator('.pg-row, .mc-props').getByLabel('Layer', { exact: true }).first().inputValue();
  ok(await now() === 'Walls', 'both moved: the list reads the new layer, not Mixed', await now());
  await page.screenshot({ path: path.join(OUT, 'multi.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(700);
  ok(await now() === '', 'one Undo puts both back', await now());
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); exitCode = 1; }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG], { stdio: 'ignore' }); } catch { /* */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : exitCode);
