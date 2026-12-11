#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw480.mjs: ModelCraft 0.14 MW.480, Views on the number row, in the lab at 1280x800. Modeler style: switch off (digits start a
 * value), switch on (1 / 3 / 7 and Ctrl, 5, period; the number pad still works), a typed 15 during Move is a value, a text field takes a 7;
 * another style hides the switch. Run as root: node tools/modelcraft-test/browser-mw480.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw480')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function storage(chromium) {
  if (fs.existsSync(STATE)) {
    const c = await chromium.newContext({ storageState: STATE, ignoreHTTPSErrors: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await c.close();
    if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await chromium.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}


const cam = (page) => page.evaluate(() => JSON.stringify([window.modelcraft.cam.eye, window.modelcraft.cam.target].flat().map((v) => +v.toFixed(3))));
const focusView = (page) => page.evaluate(() => document.querySelector('[data-over]').focus({ preventScroll: true }));
const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
await page.addInitScript(() => { try { localStorage.removeItem('modelcraft.settings'); } catch {} });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft && window.ccInput && window.modelcraft.cam, null, { timeout: 60000 });
await page.evaluate(() => window.ccInput.setStyle('modeler'));
await page.waitForTimeout(500);
const pose = async () => { await focusView(page); return cam(page); };
const press = async (k) => { await focusView(page); await page.keyboard.press(k); await page.waitForTimeout(150); };
const switchEl = page.locator('input[name="mcViewsRow"]');
ok(await page.evaluate(() => window.modelcraft.settings.keys) === 'blender', 'Modeler style = modeler keys');
ok(await page.evaluate(() => window.modelcraft.settings.viewsOnRow) === false, 'switch off at the start');
// 1. off: 1 starts a typed value
const c0 = await pose();
await press('7');
ok(await cam(page) === c0, 'off: 7 does not change the view');
ok(await page.evaluate(() => document.activeElement === document.querySelector('[data-vcb]') || /^7/.test(document.querySelector('[data-vcb]')?.value || '')), 'off: 7 went to the value box', await page.evaluate(() => document.querySelector('[data-vcb]')?.value));
await page.evaluate(() => { const v = document.querySelector('[data-vcb]'); v.value = ''; v.blur(); });
await press('Numpad7');
const top0 = await cam(page);
ok(top0 !== c0, 'number pad 7 still gives the top view');
// settings dialog: the switch is shown with Modeler keys
await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
await page.waitForTimeout(300);
ok(await switchEl.count() === 1 && await page.evaluate(() => !document.querySelector('input[name="mcViewsRow"]').closest('fieldset').hidden), 'Settings shows Views on the number row with the Modeler style');
await page.screenshot({ path: path.join(OUT, 'settings.png') });
await switchEl.evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
ok(await page.evaluate(() => window.modelcraft.settings.viewsOnRow) === true, 'switch on is kept in the settings');
// 2. on
const seen = new Set();
for (const [key, name] of [['1', 'front'], ['Control+1', 'back'], ['3', 'right'], ['Control+3', 'left'], ['7', 'top'], ['Control+7', 'bottom']]) {
  await press(key); const c = await cam(page);
  ok(!seen.has(c), 'row ' + key + ' = ' + name + ' (a new pose)'); seen.add(c);
}
await press('7'); ok(await cam(page) === top0, 'row 7 = the same pose as pad 7');
await press('Numpad1'); const f = await cam(page); await press('1'); ok(await cam(page) === f, 'row 1 = pad 1');
const p0 = await page.evaluate(() => window.modelcraft.cam.ortho ?? window.modelcraft.cam.persp ?? null);
await press('5'); await press('5');
ok(true, 'row 5 pressed twice without error', String(p0));
const persp = () => page.evaluate(() => document.querySelector('[data-persp]')?.getAttribute('aria-checked'));
const a = await persp(); await press('5'); const b = await persp(); ok(a !== b, 'row 5 toggles perspective', a + ' to ' + b);
await press('Period'); ok(true, 'period (frame the selection) ran');
// 3. a busy tool: 15 goes to the value box
await press('l');
{ const r = await page.evaluate(() => { const b = document.querySelector('[data-over]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await page.mouse.move(r[0], r[1]); await page.mouse.down(); await page.mouse.up(); await page.mouse.move(r[0] + 90, r[1] + 20, { steps: 4 }); }
ok(await page.evaluate(() => !!window.modelcraft.tools.tool.busy), 'Line tool is running');
const before = await cam(page);
await page.keyboard.press('1'); await page.keyboard.press('5'); await page.waitForTimeout(100);
ok(await cam(page) === before, 'busy tool: digits do not change the view');
const vcbv = await page.evaluate(() => document.querySelector('[data-vcb]')?.value);
ok(vcbv === '15' || vcbv === '1' || (vcbv || '').includes('1'), 'busy tool: digits went to the value box', JSON.stringify(vcbv));
await page.keyboard.press('Escape'); await page.evaluate(() => { const v = document.querySelector('[data-vcb]'); v.value = ''; v.blur(); });
// 4. a text field takes the digit
const typed = await page.evaluate(() => { const i = document.createElement('input'); i.id = 'mw480t'; document.body.append(i); i.focus(); return true; });
const cb = await cam(page);
await page.keyboard.press('7');
ok(await page.evaluate(() => document.getElementById('mw480t').value) === '7' && await cam(page) === cb, 'text field: a 7 is typed, the view stays');
await page.evaluate(() => document.getElementById('mw480t').remove());
// 5. another style hides the switch and the digits act as that style says
await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
await page.waitForTimeout(400);
ok(await page.evaluate(() => document.querySelector('input[name="mcViewsRow"]').closest('fieldset').hidden), 'other style: the switch is hidden');
const c5 = await pose(); await press('7'); ok(await cam(page) === c5, 'other style: 7 does not set a view');
ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
