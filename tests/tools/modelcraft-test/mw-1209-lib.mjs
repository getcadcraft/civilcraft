/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mw-1209-lib.mjs: what the 2026-12-09 ModelCraft browser checks (browser-mw-<row>-1209.mjs) share: one headless Chromium
 * signed in as a minted test admin (tools/cadcraft-test/admin.php session mwmodel), the lab page opened, the model's own
 * modules reachable as window.__M / __V, a box helper, counted checks, console errors collected, shots in tmp/shots/mw-model-1209.
 *   run:  flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-<row>-1209.mjs      (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BASE = 'https://getcadcraft.com';
export const OUT = path.join(REPO, 'tmp/shots/mw-model-1209');
fs.mkdirSync(OUT, { recursive: true });
export const TAG = 'mwmodel';
export const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');

let pass = 0, fail = 0;
export const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
export const results = () => ({ pass, fail });
export const problems = [];

export async function start({ viewport = { width: 1440, height: 900 }, url = '/lab/modelcraft?space=model', extra = {} } = {}) {
  const t0 = Date.now();
  // On the workstation (tools/gpu-remote/run.sh --lab sets CC_GPU_REMOTE): the shared launcher and the lab cookie run.sh minted; here: as before.
  const remote = process.env.CC_GPU_REMOTE === '1';
  let browser, cookies;
  if (remote) {
    const G = await import('../gpu-remote/browser.mjs');
    browser = await G.launch({ webgl: true, args: extra.args || [] }); cookies = G.labCookie();
  } else {
    const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
    const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
    const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
    const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
    browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(extra.args || [])] });
    const sess = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', TAG], { encoding: 'utf8' }));
    cookies = [{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }];
  }
  const ctx = await browser.newContext({ viewport, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true, ...(extra.context || {}) });
  await ctx.addCookies(cookies);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 from ' + r.url()); });
  await page.goto(BASE + url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(async () => {
    window.ccInput.setStyle('modelcraft');
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    window.__M = await load('model\\.js');
    window.__V = await load('vec\\.js');
    window.__load = load;
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    /** A box lo..hi as a group at the root; paint optional; returns the placement id. */
    window.__box = (lo, hi, kind = 'group', paint = null) => window.modelcraft.model.change('box', (m) => {
      const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys()), i0 = new Set(m.root.insts.keys());
      M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), hi[2] - lo[2]);
      const fs = [...m.root.faces.keys()].filter((k) => !f0.has(k));
      if (paint) for (const f of fs) m.root.faces.get(f).color = paint;
      m.makeGroup(m.root, fs.map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), kind);
      return [...m.root.insts.keys()].find((k) => !i0.has(k));
    });
  });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const finish = async (name) => {
    ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
    console.log(`${name}: ${pass} ok, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    await browser.close();
    process.exit(fail ? 1 : 0);
  };
  return { browser, ctx, page, ev, frame, shot, finish };
}
