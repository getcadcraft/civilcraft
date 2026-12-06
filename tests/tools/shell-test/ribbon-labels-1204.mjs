#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ribbon-labels-1204.mjs — every app's ribbon layout in /lab shows words, never a string key (2026-12-04: MarkupCraft's ribbon read
 * "tool.select", "tool.pan" …: the lab ships only the start-up strings (0.13 PERF.55) and the shell's ccShellT, which the ribbon reads,
 * never loaded the deferred groups; app-shell.js now asks the app's i18n for a key it lacks).
 *   node tools/shell-test/ribbon-labels-1204.mjs [--area lab|use]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = ['cadcraft', 'bimcraft', 'modelcraft', 'markupcraft', 'takeoffcraft', 'civilcraft', 'detailcraft', 'partcraft'];
const ai = process.argv.indexOf('--area'), AREA = ai > 0 ? process.argv[ai + 1] : 'lab';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'ribbonlabels'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const KEY = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
for (const app of APPS) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'docked'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  try {
    await page.goto('https://getcadcraft.com/' + AREA + '/' + app + '?space=paper', { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(2500);
    const r = await page.evaluate((src) => {
      const re = new RegExp(src);
      const root = document.querySelector('.ws-ribbon, [data-ws-ribbon]');
      if (!root) return { ribbon: false };
      const words = [...root.querySelectorAll('button, [role=tab], .ws-group-label, [class*="label"]')].map((n) => n.textContent.trim()).filter(Boolean);
      return { ribbon: true, n: words.length, keys: [...new Set(words.filter((w) => re.test(w)))] };
    }, KEY.source);
    if (!r.ribbon) { console.log('  --   ' + app + ': no ribbon in this layout (skipped)'); }
    else ok(r.keys.length === 0, app + ': ' + r.n + ' ribbon labels, none a raw key', r.keys.slice(0, 8).join(', '));
  } catch (e) { fail++; console.log('  FAIL ' + app + ': ' + e.message.split('\n')[0]); }
  await ctx.close();
}
await browser.close();
console.log(`ribbon-labels-1204 (${AREA}): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
