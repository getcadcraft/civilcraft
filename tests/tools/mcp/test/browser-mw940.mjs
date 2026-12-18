#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * browser-mw940.mjs — MW.940 in the real /lab page: the help topic "Use CadCraft with an AI assistant" opens in the Help panel and
 * holds the one-line connect section (the command itself runs in a terminal and is tested by connect.mjs).
 *   tools/gpu-remote/run.sh --session mw940 --lab -- tools/mcp/test/browser-mw940.mjs     (as root)
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.cadcraft?.view, null, { timeout: 90000 });
  await page.mouse.click(640, 450);
  await page.keyboard.press('F1');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden; }, null, { timeout: 30000 });
  const back = await page.$('.help-panel button[aria-label="All topics"]');
  if (back && await back.isVisible() && await back.isEnabled()) await back.click();
  await page.waitForTimeout(800);
  await page.keyboard.type('AI assistant');
  const link = page.locator('.help-panel a[href$="/use-with-ai-assistants"]').first();
  await link.waitFor({ timeout: 30000 });
  await link.click();
  const head = page.locator('.help-panel h2', { hasText: 'Connect every assistant app in one line' });
  await head.waitFor({ timeout: 30000 }).catch(async (e) => { console.log(await page.evaluate(() => [location.href, ...[...document.querySelectorAll('.help-panel h1,.help-panel h2,.help-panel h3')].map((h) => h.tagName + ' ' + h.textContent)].join('\n'))); throw e; });
  await head.scrollIntoViewIfNeeded();
  const text = await page.locator('.help-panel').innerText();
  ok(/setup --all/.test(text), 'the command is shown');
  for (const f of ['--dry-run', '--yes', '--update', '--skills', '--no-auto-update']) ok(text.includes(f), 'the table names ' + f);
  ok(/unsetup --all/.test(text) && /put back exactly as it was/.test(text), 'taking it out is explained');
  ok(/GitHub Copilot CLI, Cline, Goose, Kiro, Qwen Code and Factory Droid/.test(text), 'the new apps are listed');
  ok(!errors.length, 'no page errors', errors.join(' | '));
  fs.mkdirSync('tmp/mw940', { recursive: true });
  await page.screenshot({ path: 'tmp/mw940/help.png' });
} finally { await browser.close(); }
console.log('browser-mw940: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
