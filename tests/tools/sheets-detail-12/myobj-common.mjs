// SPDX-License-Identifier: Apache-2.0
// Shared by the PO.3 real-page tests of sheets-detail-12 (My objects panels): one headless Chromium, one test account (session cookie + a one-hour
// Library token put in sessionStorage the way /library/connect would), the keep / list / remove steps that are the same in every app.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ITEM = path.join(ROOT, 'tools/sheets-detail-12/fixtures/sd12-test-sink.item.json');
const args = process.argv.slice(2);
export const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/sheets-detail-12/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
export const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? '  -> ' + JSON.stringify(d).slice(0, 300) : '')); } };
export async function run(app, body, { width = 1440, height = 950 } = {}) {
  const { chromium } = await import('playwright-core');
  const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1])).map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
  const S = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/sheets-detail-12/myobj-helper.php'), 'start'], { encoding: 'utf8' }).trim().split('\n').pop());
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
  const problems = [];
  try {
    const ctx = await browser.newContext({ viewport: { width, height }, ignoreHTTPSErrors: true, acceptDownloads: true });
    await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    await ctx.addInitScript(([k, tok]) => { try { if (location.pathname.startsWith('/lab/')) { sessionStorage.setItem(k, JSON.stringify({ token: tok, expires_at: null })); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-super-home', 'off'); } } catch {} }, [app + '.library.token', S.token]);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource|fetching the script/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => { if (!/fetching the script/.test(e.message)) problems.push('pageerror: ' + e.message); });
    await body(page, { shot: (n) => page.screenshot({ path: path.join(OUT, n + '.png') }) });
    ok(!problems.length, 'no page errors', problems);
  } catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().slice(0, 700)); }
  finally {
    await browser.close();
    try { console.log('  cleanup: ' + execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/sheets-detail-12/myobj-helper.php'), 'clean', String(S.tokenId), 'SD12'], { encoding: 'utf8' }).trim()); } catch (e) { console.log('  cleanup failed'); }
  }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
}
/** The steps every panel shares: open, keep the fixture, find it, (the app's own use), remove it, nothing left. `use` runs with the card's selector. */
export async function panelSteps(page, shot, { open, use, appName }) {
  const D = 'dialog[data-myobj][open]';
  await open();
  await page.waitForSelector(D, { timeout: 15000 });
  await page.waitForSelector(D + ' [data-myobj-keep]:not([hidden])', { timeout: 15000 });
  ok(!(await page.isVisible(D + ' [data-myobj-signin]')), appName + ': signed in to the library (token from the page)');
  await page.setInputFiles(D + ' [data-myobj-file]', ITEM);
  const card = D + ' [data-myobj-card]:has-text("SD12 test sink")';
  await page.waitForSelector(card, { timeout: 30000 });
  ok(true, appName + ': the file was kept and shows in My objects as Private');
  ok(/Private/.test(await page.textContent(card)) && /of \d+ objects/.test(await page.textContent(D + ' [data-myobj-count]')), appName + ': Private badge and the "N of 500" count', await page.textContent(D + ' [data-myobj-count]'));
  await page.waitForTimeout(1200);
  const img = await page.locator(card + ' img').first().evaluate((i) => ({ ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth })).catch(() => null);
  ok(img && img.ok, appName + ': the object\'s drawing shows on its card', img);
  await shot(appName.toLowerCase().replace(/\W+/g, '') + '-myobjects');
  await page.fill(D + ' [data-myobj-q]', 'zzzznothing'); await page.press(D + ' [data-myobj-q]', 'Enter');
  await page.waitForSelector(D + ' [data-myobj-empty]', { timeout: 15000 });
  ok(await page.locator(D + ' [data-myobj-card]').count() === 0, appName + ': a search that matches nothing lists nothing');
  await page.fill(D + ' [data-myobj-q]', 'SD12'); await page.press(D + ' [data-myobj-q]', 'Enter');
  await page.waitForSelector(card, { timeout: 15000 });
  if (use) await use(card, D);
  if (!(await page.isVisible(D))) await open();
  await page.waitForSelector(card, { timeout: 15000 });
  await page.click(card + ' [data-myobj-remove]'); await page.click(card + ' [data-myobj-remove-yes]');
  await page.waitForSelector(card, { state: 'detached', timeout: 15000 });
  ok(true, appName + ': Remove (asked first) takes it out of My objects');
}
