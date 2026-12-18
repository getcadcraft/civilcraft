/* SPDX-License-Identifier: Apache-2.0 */
/** Shared headless pattern for the 2026-12-06 message-fix tests of CadCraft (lab build). Run under flock /var/lock/cmp-browser.lock. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, remote } from '../gpu-remote/browser.mjs';
export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BASE = 'https://getcadcraft.com';
export const results = { pass: 0, fail: 0 };
export const ok = (c, m, extra = '') => { if (c) { results.pass++; console.log('  ok   ' + m); } else { results.fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
export const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
export const problems = [];
export async function start(tag, lane) {
  // on the workstation (tools/gpu-remote/run.sh --lab): its own Chrome and the session run.sh minted
  let admin, browser;
  if (remote) { admin = labCookie()[0]; browser = await launch({}); }
  else {
    const { chromium } = await import('playwright-core');
    const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
    const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
    const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
    admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', tag], { encoding: 'utf8' }));
    browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
  }
  const SHOTS = path.join(REPO, 'tmp/shots/msg1206-' + lane); fs.mkdirSync(SHOTS, { recursive: true });
  async function open({ lunits = 2, ctx: sharedCtx = null, storage = null, url = '/lab/cadcraft', fresh = true } = {}) {
    const ctx = sharedCtx || await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    if (!sharedCtx) await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
    if (!sharedCtx) await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline'); } catch {} });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const cc = (fn, arg) => page.evaluate(fn, arg);
    if (lunits) await cc((lu) => { window.cadcraft.host.zoomWindow({ x: -80, y: -80 }, { x: 420, y: 380 }); }, lunits);
    await page.waitForTimeout(300);
    const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(120); };
    const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await key('Enter'); await page.waitForTimeout(100); };
    const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
    const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); await page.mouse.click(p.x, p.y); await page.waitForTimeout(200); };
    const prompt = () => cc(() => document.querySelector('[data-prompt], .cc-prompt')?.textContent || '');
    const history = () => cc(() => document.querySelector('.cc-history')?.textContent || '');
    const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
    return { ctx, page, cc, key, typeCmd, screen, clickAt, prompt, history, shot };
  }
  return { browser, open, SHOTS, done: async () => { await browser.close(); } };
}
export function finish() {
  const real = problems.filter((p) => !/429|favicon|ERR_|Failed to load resource/.test(p));
  ok(real.length === 0, 'no page errors', real.slice(0, 5).join(' | '));
  console.log(`\n${results.pass} passed, ${results.fail} failed`);
  process.exit(results.fail ? 1 : 0);
}
