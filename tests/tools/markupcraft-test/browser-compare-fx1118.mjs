#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft FX.1118 / FX.1119 / FX.1120 in the real page (/lab/markupcraft, PRO-cad1 Ribbon), signed out of any name on purpose:
 *   1118  the sheet number read from the substation title block is NPT-E-GA-001, not the transformer vector group YND11
 *   1119  Compare in lines mode, Cloud the changes: a cloud round every group of changed lines (the old cap cut the sheet off: 5 clouds)
 *   1120  the first press of Cloud the changes makes the clouds first; "Your name on markups" opens after them, and the name goes on them
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-compare-fx1118.mjs [--out tmp/shots/fx1118]
 * Run as root. The lines compare of two A0 sheets takes about a minute.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/fx1118');
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'https://getcadcraft.com', TAG = 'mcfx1118';
const B = path.join(REPO, 'fixtures/showcase/cadcraft-substation-rev-B.pdf'), C = path.join(REPO, 'fixtures/showcase/cadcraft-substation-rev-C.pdf');
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 500) : '')); } };

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  // a visitor: no account name, so the name box is the one that asks
  await ctx.route(/\/lab\/markupcraft(\?|$)/, async (route) => { const r = await route.fetch(); let b = await r.text(); b = b.replace(/id="cc-account"/g, 'id="cc-account-x"'); await route.fulfill({ response: r, body: b }); });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('markupcraft.author'); } catch { /* */ } });
  await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
  if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
  await page.setInputFiles('[data-file]', [B, C]);
  await page.waitForFunction(() => window.markupcraft.sheets.length === 2, null, { timeout: 120000 });
  await page.waitForTimeout(1500);

  console.log('== FX.1118: the sheet number');
  const names = await page.evaluate(() => window.markupcraft.sheets.map((s) => s.page.title));
  console.log('   sheets:', JSON.stringify(names));
  ok(names.length === 2 && names.every((n) => /NPT-E-GA-001/.test(n) && !/YND11/i.test(n)), 'both sheets are named from NPT-E-GA-001, never YND11', names);

  console.log('== FX.1119 + FX.1120: Compare in lines mode, Cloud the changes in a fresh session');
  const keys = await page.evaluate(() => window.markupcraft.sheets.map((s) => ({ key: s.page.key, file: s.file.name })));
  const oldKey = keys.find((k) => /rev-B/.test(k.file)).key, newKey = keys.find((k) => /rev-C/.test(k.file)).key;
  await page.click('[data-tab="compare"]');
  await page.selectOption('[data-cmp="old"]', oldKey);
  await page.selectOption('[data-cmp="new"]', newKey);
  await page.click('[data-act="compare"]');
  await page.waitForFunction(() => window.markupcraft.cmp.on, null, { timeout: 60000 });
  await page.check('input[data-cmp-mode][value="lines"]');
  await page.waitForFunction(() => window.markupcraft.cmp.vec, null, { timeout: 240000 });
  console.log('   status:', await page.locator('[data-cmp-status]').innerText());
  await page.screenshot({ path: path.join(OUT, 'a-lines.png') });
  const n0 = await page.evaluate(() => window.markupcraft.store.all().length);
  ok(!(await page.locator('dialog[open]').count()), 'no box is open before the press');
  await page.click('[data-act="compare-cloud"]');
  await page.waitForSelector('dialog[open]', { timeout: 30000 });
  const atBox = await page.evaluate((n) => ({ clouds: window.markupcraft.store.all().length - n, authors: [...new Set(window.markupcraft.store.all().map((m) => m.author))] }), n0);
  ok(atBox.clouds >= 15, 'FX.1119: a cloud round every group of changes (was 5)', atBox);
  ok(atBox.clouds > 0, 'FX.1120: the clouds exist when the name box opens (they are not held back by it)', atBox);
  await page.screenshot({ path: path.join(OUT, 'b-name-after-clouds.png') });
  await page.locator('#mc-dlg-author').fill('Dana Test');
  await page.locator('dialog[open] button', { hasText: /^Save$/ }).click();
  await page.waitForTimeout(500);
  const after = await page.evaluate((n) => { const all = window.markupcraft.store.all().slice(n); return { n: all.length, named: all.filter((m) => m.author === 'Dana Test').length, steps: window.markupcraft.store.undoStack.length }; }, n0);
  ok(after.n === atBox.clouds && after.named === after.n, 'FX.1120: the name went onto every cloud', after);
  await page.screenshot({ path: path.join(OUT, 'c-clouded.png') });
  await page.evaluate(() => window.markupcraft.store.undo());
  ok((await page.evaluate(() => window.markupcraft.store.all().length)) === n0, 'one Undo takes all the clouds away');
  ok(problems.length === 0, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG], { stdio: 'ignore' }); } catch { /* */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
