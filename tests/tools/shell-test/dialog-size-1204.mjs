#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dialog-size-1204.mjs — the universal dialog size (app-shell.css § Dialogs, one size; owner 2026-12-03 FX.820, 2026-12-04 "Match the app --
 * allow it to be affected by the sizing/zooming setting"): in each of the eight apps in /lab, the Settings dialog's text, buttons and fields
 * are .75rem (12 px at 100 %) and 1.5rem high on a mouse, its title .875rem bold, and Settings › Interface size 110 % scales them.
 *   node tools/shell-test/dialog-size-1204.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = ['cadcraft', 'bimcraft', 'modelcraft', 'markupcraft', 'takeoffcraft', 'civilcraft', 'detailcraft', 'partcraft'];
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'dlgsize'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

for (const app of APPS) {
  for (const ui of [1, 1.1]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(([app, ui]) => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-app-settings:' + app, JSON.stringify({ ui })); } catch (e) { /* none */ } }, [app, ui]);
    await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    try {
      await page.goto('https://getcadcraft.com/lab/' + app + '?space=paper', { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(800);
      const opened = await page.evaluate(() => { const b = document.querySelector('[data-app-settings-open], [data-shell-settings], .app-bar [aria-label*="ettings"], button[title*="ettings"]'); if (b) { b.click(); return 'button'; } document.dispatchEvent(new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true })); return 'key'; });
      await page.waitForSelector('dialog[open]', { timeout: 8000 });
      const r = await page.evaluate(() => {
        const d = document.querySelector('dialog[open]'), root = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const vis = (n) => n && n.getBoundingClientRect().height > 0;
        const cs = (n) => n && { fs: parseFloat(getComputedStyle(n).fontSize), h: n.getBoundingClientRect().height };
        const btn = [...d.querySelectorAll('.btn-line, .btn-sm-cc')].find(vis), sel = [...d.querySelectorAll('select')].find(vis), h2 = d.querySelector('h2');
        return { root, compact: document.body.classList.contains('shell-dlg-compact'), btn: cs(btn), sel: cs(sel), h2: cs(h2) };
      });
      const tag = app + ' at ' + Math.round(ui * 100) + ' %';
      const near = (a, b) => a && Math.abs(a - b) < 0.6;
      ok(r.compact, tag + ': the lab build has the universal dialog rule on');
      ok(near(r.btn?.fs, r.root * 0.75) && near(r.btn?.h, r.root * 1.5), tag + ': a button is .75rem text, 1.5rem high (' + JSON.stringify({ root: r.root, ...r.btn }) + ')');
      if (r.sel) ok(near(r.sel.fs, r.root * 0.75) && r.sel.h <= r.root * 1.5 + 1, tag + ': a dropdown is .75rem, 1.5rem high (' + JSON.stringify(r.sel) + ')');
      if (r.h2) ok(near(r.h2.fs, r.root * 0.875), tag + ': the title is .875rem (' + r.h2.fs + ' px)');
      ok(!errs.length, tag + ': no page errors', errs.join(' | '));
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, app + '-' + Math.round(ui * 100) + '.png') });
      void opened;
    } catch (e) { fail++; console.log('  FAIL ' + app + ' at ' + ui + ': ' + e.message.split('\n')[0]); }
    await ctx.close();
  }
}
await browser.close();
console.log(`dialog-size-1204: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
