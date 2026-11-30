#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sg2173.mjs — in /lab/cadcraft (suggestion 2173): DIMSTYLE, D, DDIM and DST typed bare open the Dimension Style
 * Manager; a typed dimension setting marks the drawing unsaved; no command typed bare answers with a program error.
 *   node tools/cadcraft-test/browser-sg2173.mjs      (run as root; test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('filechooser', () => {});
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const load = async () => { await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft?.commands); await page.waitForTimeout(500); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  await load();
  for (const name of ['DIMSTYLE', 'D', 'DDIM', 'DST', 'dimstyle']) {
    await page.click('[data-cmd-input]'); await page.keyboard.type(name); await page.keyboard.press('Enter');
    const shown = await page.waitForSelector('dialog[data-dimstyle][open]', { timeout: 5000 }).then(() => true, () => false);
    ok(shown, name + ' + Enter opens the Dimension Style Manager');
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await page.waitForTimeout(150);
  }
  await page.evaluate(() => window.cadcraft.doc.markSaved());
  for (const s of ['DIMTXT', '6']) { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); }
  ok(await page.evaluate(() => window.cadcraft.doc.dirty && window.cadcraft.doc.current.dim.txt === 6), 'DIMTXT 6 marks the drawing unsaved');
  ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));

  // every command typed bare, then Escape
  const skip = /^(QUIT|EXIT|CLOSE|CLOSEALL|NEW|OPEN|QNEW|SIGNIN|SIGNOUT|RECOVER|HELP|TUTORIAL|TOUR|RELOAD|UPDATE|ACCOUNT|LIBRARY|WEB|BROWSER)$/;
  const names = await page.evaluate(async () => (await import('/assets/apps/cadcraft/dev/commands.js')).commandList().map((c) => c.name));   // the same module the page runs (import map)
  const bad = []; let n = 0;
  const t0 = Date.now();
  for (const name of names) {
    if (skip.test(name)) continue;
    if (Date.now() - t0 > 240000) { console.log('  (time box reached)'); break; }
    errors.length = 0;
    let said = '';
    try {
      said = await page.evaluate(async (name) => {
        const h = () => document.querySelector('.cc-history')?.textContent || '';
        const before = h().length;
        window.cadcraft.engine.text(name);
        await new Promise((r) => setTimeout(r, 90));
        const s = h().slice(Math.max(0, before - 20));
        window.cadcraft.engine.escape?.(); window.cadcraft.engine.cancel?.();
        document.querySelectorAll('dialog[open]').forEach((d) => d.close());
        return s;
      }, name);
    } catch (e) { said = ''; await load(); }
    n++;
    const m = said.match(/[^\n]{0,80}(is required|invalid param|TypeError|ReferenceError|Cannot read propert|is not a function|is not defined)[^\n]{0,80}/i);
    if (m || errors.length) bad.push(name + ': ' + (m ? m[0] : errors[0]));
  }
  ok(n > 200, 'commands swept bare: ' + n);
  ok(!bad.length, 'none answers with a program error', bad.slice(0, 30).join('\n    '));
  await ctx.close();
} finally { await browser.close(); }
console.log(`browser-sg2173: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
