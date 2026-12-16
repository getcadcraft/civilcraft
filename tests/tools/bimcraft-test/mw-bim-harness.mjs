/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. Shared set-up of the browser-mw-<row>-1209.mjs runs (lane mw-bim, 2026-12-09): own test admin, the lab page, a model open. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BASE = 'https://getcadcraft.com';

export async function start(tag, shotName, opts = {}) {
  const SHOTS = path.join(ROOT, 'tmp/shots/mw-bim-1209'); fs.mkdirSync(SHOTS, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
  const t0 = Date.now();
  const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);
  // on the GPU workstation (tools/gpu-remote/run.sh --lab) the browser, the sign-in and the way to the site are browser.mjs's own
  const R = process.env.CC_GPU_REMOTE === '1' ? await import('../gpu-remote/browser.mjs') : null;
  const { chromium } = R ? {} : await import('playwright-core');
  let browser, cookies;
  if (R) { browser = await R.launch({ webgl: true }); cookies = R.labCookie(); }
  else {
    const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
    const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
    const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
    const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'session', tag], { encoding: 'utf8' }).trim().split('\n').pop());
    browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    cookies = [{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }];
  }
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(cookies);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });
  const problems = [];
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, shotName + '-' + n + '.png') });
  const load = async (bytes = fixtureIfc(), name = 'fixture.ifc') => {
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
    await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
    await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());   // the opening receipt panel lies over the canvas
  };
  /** A new, empty model in the plan view (the way the plan-tool tests start). */
  const newPlan = async () => {
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
    await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 }).catch(() => {});
    if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
    await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
    await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
    await page.waitForTimeout(400);
  };
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(150));
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); await page.waitForTimeout(60); };
  const tool = (name) => page.evaluate((n) => { const b = document.querySelector('[data-mtool="' + n + '"]'); b.click(); }, name).then(() => page.waitForTimeout(250));
  const keyOf = (n) => page.evaluate((x) => (window.bimcraftKeys ? window.bimcraftKeys(x) : null), n);
  const spotOf = (key) => page.evaluate((k) => {
    const v = document.querySelector('[data-canvas]').viewer, c = v.screenOf(k), R = v.canvas.getBoundingClientRect();
    if (!c) return null;
    const inside = (x, y) => x > R.left + 2 && x < R.right - 2 && y > R.top + 2 && y < R.bottom - 2;
    for (let r = 0; r <= 240; r += 6) for (let a = 0; a < 360; a += r ? 15 : 360) {
      const x = c.x + r * Math.cos(a * Math.PI / 180), y = c.y + r * Math.sin(a * Math.PI / 180);
      if (inside(x, y) && v.hitAt(x, y)?.id === k) return { x, y };
    }
    return null;
  }, key);
  const pick = async (name, re) => {
    const want = (re || new RegExp(name)).source;
    for (let i = 0; i < 3; i++) {
      const key = await keyOf(name); const p = key != null ? await spotOf(key) : null;
      if (!p) { await page.waitForTimeout(600); continue; }
      await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y);
      const hit = await page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-props]')?.textContent || ''), want, { timeout: 5000 }).then(() => true, () => false);
      if (hit) return true;
    }
    return false;
  };
  const finish = async () => {
    const secs = Math.round((Date.now() - t0) / 1000);
    ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
    console.log(`\n${pass} ok, ${fail} failed, ${secs} s`);
    await browser.close();
    try { if (!R) execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'down', tag]); } catch { /* already gone */ }
    process.exit(fail ? 1 : 0);
  };
  return { page, ok, shot, load, newPlan, settled, at, planClick, tool, pick, keyOf, spotOf, finish, fixtureIfc, problems, ctx, browser };
}
