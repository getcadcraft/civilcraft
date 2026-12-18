// SPDX-License-Identifier: Apache-2.0
// gpu-with: fixtures/pdf/scan-filters.pdf
/**
 * browser-ocr-loader.mjs — File › Pages › Read text (OCR) still reads a scanned page after the engine loader moved to
 * assets/js/ocr-engine.js (MW.958), on the lab build, from the workstation:
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw958mc --lab --timeout 300 -- tools/markupcraft-test/browser-ocr-loader.mjs
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const SCANS = fileURLToPath(new URL('../../fixtures/pdf/scan-filters.pdf', import.meta.url));
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [], outside = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(e.message));
ctx.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).host !== new URL(BASE).host) outside.push(r.url()); });
try {
  await page.goto(BASE + '/lab/markupcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));
  await page.setInputFiles('[data-file]', SCANS);
  await page.waitForFunction(() => window.markupcraft?.sheets.length === 8 && window.markupcraft.view.page, null, { timeout: 60000 });
  await page.evaluate(() => window.markupcraft.goTo(7));
  const extra = await page.evaluate(() => window.ccOfflineExtra());
  ok(extra.length === 1 && /\/tessdata\/4\.1\.0\/eng\.traineddata\.gz$/.test(extra[0]), 'the offline list still names the English data', JSON.stringify(extra));
  await page.click('[data-pages-menu] > summary');
  await page.click('[data-pages-menu] [data-act="ocr"]');
  await page.waitForSelector('dialog.mc-dialog #mc-ocr-scope');
  await page.selectOption('#mc-ocr-scope', 'sheet');
  await page.click('dialog.mc-dialog button[data-key="go"]');
  await page.waitForSelector('dialog[data-ocr-progress]', { timeout: 10000 }).catch(() => {});
  await page.waitForSelector('dialog[data-ocr-progress]', { state: 'detached', timeout: 120000 });
  await page.waitForTimeout(800);
  const got = await page.evaluate(() => { const loaded = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /tesseract|tessdata|ocr-engine/.test(n)); return { loaded, text: document.body.innerText }; });
  ok(got.loaded.some((n) => /ocr-engine\.js/.test(n)), 'the shared loader is what loaded the engine', got.loaded.join(' '));
  ok(/\b\d+ words?\b/i.test(got.text), 'words were read on the scanned page', (got.text.match(/.{0,60}word.{0,40}/i) || [''])[0]);
  console.log('  status: ' + (got.text.match(/.{0,60}\b\d+ words?\b.{0,60}/i) || [''])[0]);
  ok(!outside.length, 'no request to any other host', outside.slice(0, 3).join(' '));
  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).slice(0, 700));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
