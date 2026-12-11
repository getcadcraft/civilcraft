#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// FX.882 point 1 probe: the real clash click in BimCraft PRO-cad1, then where the layout name sits.
//   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/probe-ex-shell-clash-1207.mjs [lab|use] [width] [shot]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const where = process.argv[2] || 'lab', W = Number(process.argv[3] || 1440), shot = process.argv[4];
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'exshell'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: 900 } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com/' + (where === 'lab' ? 'lab/' : 'use/') + 'bimcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', path.join(REPO, 'tmp/mw-clash/small.ifc'));
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-view="iso"]').catch(() => {});
  await page.waitForSelector('[data-clash-details]', { state: 'attached', timeout: 20000 });
  await page.$eval('[data-clash-details]', (d) => { d.open = true; });
  await page.waitForSelector('[data-clash-rules]', { state: 'attached', timeout: 20000 });
  await page.click('[data-rs-details] > summary'); await page.click('[data-rs-new]'); await page.fill('[data-rs-name]', 'Walls test');
  await page.click('[data-rs-addpair]'); await page.selectOption('[data-rs-a]', 'cls:IfcWall'); await page.selectOption('[data-rs-b]', 'cls:IfcWall');
  await page.fill('[data-rs-tol]', '0.01'); await page.fill('[data-rs-clear]', '0'); await page.click('[data-rs-save]'); await page.waitForSelector('[data-rs-row="Walls test"]');
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; document.querySelector('[data-clash-run]').click(); });
  for (let k = 0; k < 40 && !(await page.locator('[data-clash-row]').count()); k++) await page.waitForTimeout(2000);
  console.log('status after run:', await page.evaluate(() => document.querySelector('[data-status]')?.textContent), 'rows', await page.locator('[data-clash-row]').count());
  await page.waitForSelector('[data-clash-row]', { timeout: 120000, state: 'attached' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.evaluate(() => document.querySelector('[data-clash-row]').click());
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const bar = document.querySelector('.ws-statusbar'), lab = bar.querySelector('[data-ws-layout-label]'), st = document.querySelector('[data-status]');
    const b = (e) => { const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.right)]; };
    return { vw: innerWidth, text: st.textContent, status: b(st), statusParent: st.parentElement.className, lab: b(lab), kids: [...bar.children].map((c) => c.className.toString().slice(0, 24) + ':' + b(c).join('-')), over: st.scrollWidth > st.clientWidth };
  });
  console.log(JSON.stringify(r));
  if (shot) await page.screenshot({ path: shot, clip: { x: 0, y: 780, width: W, height: 120 } });
} finally { await browser.close(); execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'exshell']); }
