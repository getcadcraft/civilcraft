#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.879 reproduction on the RELEASED 0.13 build (/use/markupcraft, signed out): pick Length (scale already set), click the start point
 * at once. Before the fix the name box is open by then and the click lands on it: no point is taken.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-markup-name-repro-1207.mjs [path, default /use/markupcraft]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const URLPATH = process.argv[2] || '/use/markupcraft';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-name-repro-'));
const pdf = path.join(TMP, 'plan.pdf');
{ const d = await PDFLib.PDFDocument.create(); const p = d.addPage([792, 612]); p.drawRectangle({ x: 60, y: 120, width: 600, height: 300, borderWidth: 2 }); fs.writeFileSync(pdf, Buffer.from(await d.save())); }
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com' + URLPATH + '?workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', [pdf]);
  await page.waitForFunction(() => window.markupcraft.sheets.length === 1 && window.markupcraft.view.page, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { const mc = window.markupcraft; mc.store.change('Scale', (tx) => tx.setCalibration(mc.sheets[0].page.key, { mmPerPt: 1, label: '1:1', unit: 'mm', mmPerUnit: 1 })); });
  const author = await page.evaluate(() => window.markupcraft.author);
  await page.locator('[role=tab],button', { hasText: /^Measure$/ }).first().click();
  await page.locator('button', { hasText: /^Length$/ }).first().click();
  const b = await page.locator('[data-over]').boundingBox();
  const open = await page.locator('dialog[open]').count();
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.5);   // the first point, at once
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => window.markupcraft.store.all().length);
  console.log(JSON.stringify({ url: URLPATH, authorKnown: !!author, boxOpenAfterPick: open, boxStillOpen: await page.locator('dialog[open]').count(), markupsAfterTwoClicks: n }));
} finally { await browser.close(); }
