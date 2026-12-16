#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-fx1156-make.mjs: FX.1156 / FX.1193, ModelCraft Make tab order and reach at several widths, PRO-cad1 and classic.
 *   node tools/modelcraft-test/browser-fx1156-make.mjs [--probe]   (as root; shots in tmp/shots/fx1156) */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/fx1156'); fs.mkdirSync(OUT, { recursive: true });
const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, c) => parseInt(c.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, w, d = '') => { c ? pass++ : fail++; console.log((c ? '  ok    ' : '  FAIL  ') + w + (d ? ' (' + d + ')' : '')); };
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'fx1156'], { encoding: 'utf8' }));
const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const sizes = (process.argv[3] ? (x) => x.filter((z) => z[0] === process.argv[3]) : (x) => x)([['desktop', 1440, 900, false], ['922', 922, 700, false], ['tablet', 820, 1180, true], ['phone', 390, 844, true]]);
for (const layout of ['', 'pro-cad1'].filter((l) => !process.argv[2] || l === process.argv[2].replace('classic',''))) for (const [nm, w, h, touch] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ignoreHTTPSErrors: true, serviceWorkers: 'block', hasTouch: touch, isMobile: touch && w < 500 });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { for (const k of ['cc-newhere', 'cc-tours', 'modelcraft.tour']) localStorage.setItem(k, k === 'cc-newhere' ? 'skipped' : k === 'cc-tours' ? 'off' : 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) {} });
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com/lab/modelcraft' + (layout ? '?workspace=' + layout : ''), { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  if (!layout) { await page.evaluate(() => window.ccInput.setStyle('beginner')); await page.waitForTimeout(1500); }
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.evaluate(() => { const t = [...document.querySelectorAll('[role=tab], .ws-tab, [data-tab], .ws-ribbon-tabs button, button')].find((e) => /^\s*Make\s*$/.test(e.textContent) && e.offsetParent); t?.click(); });
  await page.waitForTimeout(700);
  if (w < 500) { const has = await page.evaluate(() => [...document.querySelectorAll('button')].some((e) => /^Line$/.test(e.textContent.trim()) && e.offsetParent)); if (!has) { await page.evaluate(() => { const t = [...document.querySelectorAll('button, [role=tab]')].find((e) => /^\s*Make\s*$/.test(e.textContent) && e.offsetParent); t?.click(); }); await page.waitForTimeout(700); } }
  const r = await page.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const find = (re) => [...document.querySelectorAll('button, a, [role=button]')].filter(vis).find((e) => re.test((e.textContent || '').trim()) && e.closest('.ws-ribbon, .ws-ribbon-panel, [class*=ribbon]'));
    const out = {};
    for (const [k, re] of [['draw', /^Line$/], ['push', /^Push\/pull$/]]) {
      const e = find(re); if (!e) { out[k] = null; continue; }
      const b = e.getBoundingClientRect(); let p = e.parentElement, clipped = false;
      while (p && p !== document.body) { const cs = getComputedStyle(p); const pb = p.getBoundingClientRect(); if (/(auto|scroll|hidden)/.test(cs.overflowX) && (b.right > pb.right + 1 || b.left < pb.left - 1)) clipped = true; p = p.parentElement; }
      out[k] = { x: Math.round(b.left), r: Math.round(b.right), inWin: b.left >= 0 && b.right <= innerWidth + 1, clipped };
    }
    const rb = document.querySelector('.ws-ribbon'); out.ribbon = rb ? { sw: rb.scrollWidth, cw: rb.clientWidth, ovx: getComputedStyle(rb).overflowX } : null;
    out.order = [...document.querySelectorAll('.ws-ribbon [class*=group], .ws-ribbon [class*=panel]')].filter(vis).map((e) => (e.getAttribute('aria-label') || e.firstElementChild?.textContent || '').trim().slice(0, 12)).filter(Boolean).slice(0, 10);
    out.docW = document.documentElement.scrollWidth; out.win = innerWidth;
    return out;
  });
  console.log(`${layout || 'classic'} ${nm} ${w}: ` + JSON.stringify(r));
  await page.screenshot({ path: path.join(OUT, (layout || 'classic') + '-' + nm + '.png') });
  await ctx.close();
}
await browser.close();
