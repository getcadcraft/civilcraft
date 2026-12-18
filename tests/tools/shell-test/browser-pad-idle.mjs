#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
/**
 * browser-pad-idle.mjs — FX.1341: a device that reports itself as a game controller with a stick held to one side cannot move the
 * view; a real controller works as before. navigator.getGamepads is faked; the moves are counted on the app's own registered view.
 *   flock /var/lock/cmp-browser.lock node tools/shell-test/browser-pad-idle.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1217-pad');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' }));
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const pw = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, pw, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

try {
  for (const [slug, query] of [['cadcraft', ''], ['cadcraft', '&workspace=pro-cad1'], ['modelcraft', '']]) {
    console.log(`\n== ${slug}${query}`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    const [cn, cv] = minted.cookie.split('=');
    await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    await ctx.addInitScript(() => {
      window.__pads = [];
      navigator.getGamepads = () => window.__pads;
      try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ }
    });
    const page = await ctx.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto(`${BASE}/lab/${slug}?space=paper${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.ccShellDevices && window.ccShellDevices.views().length, null, { timeout: 45000 });
    await sleep(1500);
    await page.evaluate(() => {
      window.__moves = [];
      for (const v of window.ccShellDevices.views()) for (const k of ['pan', 'zoom', 'orbit', 'fit']) if (v[k]) { const f = v[k].bind(v); v[k] = (...a) => { window.__moves.push([k, ...a]); return f(...a); }; }
      window.__plug = (id, mapping, axes) => {
        const pad = { index: 0, id, mapping, axes, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        window.__pads = [pad];
        const e = new Event('gamepadconnected'); e.gamepad = pad; window.dispatchEvent(e);
      };
      window.__unplug = () => { const e = new Event('gamepaddisconnected'); e.gamepad = window.__pads[0]; window.__pads = []; window.dispatchEvent(e); };
    });
    const moves = () => page.evaluate(() => window.__moves.splice(0));
    const set = (fn, arg) => page.evaluate(fn, arg);
    const press = async (i) => { await set((n) => { window.__pads[0].buttons[n] = { pressed: true, value: 1 }; }, i); await sleep(150); await set((n) => { window.__pads[0].buttons[n] = { pressed: false, value: 0 }; }, i); await sleep(150); };

    // the reported case: something with a stick held down-right, never touched
    for (const mapping of ['', 'standard']) {
      await set((m) => window.__plug('1a2c-4094-USB Device', m, [1, 1, 0, 0]), mapping);
      await sleep(800);
      ok(!(await moves()).length, `stuck axes, ${mapping || 'no standard'} mapping: the view does not move`);
      await press(2);
      ok(!(await moves()).length, '… not after a button press either');
      if (mapping === '') {
        await page.keyboard.press('Control+,');
        await page.waitForSelector('dialog[open] [data-settings-pane]', { timeout: 10000 });
        await set(() => document.querySelector('[data-settings-tab="general"]')?.click());
        await page.waitForSelector('[data-dev-card="gamepad"] [data-dev-pad="held"]', { state: 'attached', timeout: 10000 });
        await page.getByRole('dialog').getByText('Input devices', { exact: true }).first().click();   // the Settings section
        await sleep(400);
        await page.locator('[data-dev-card="gamepad"] summary').click();
        await set(() => document.querySelector('[data-dev-card="gamepad"]').scrollIntoView({ block: 'start' }));
        ok(await page.locator('[data-dev-card="gamepad"] [data-dev-pad]').isVisible(), 'the card is on screen');
        await sleep(500);
        const text = await set(() => document.querySelector('[data-dev-card="gamepad"]').innerText);
        ok(/Idle: 1a2c-4094-USB Device/.test(text) && /game controller named 1a2c/.test(text) && /not been at rest/.test(text), 'the card says what it is and why it is idle');
        await page.screenshot({ path: path.join(SHOTS, `${slug}${query ? '-pro' : ''}-card.png`) });
        await page.keyboard.press('Escape');
        await sleep(400);
        await moves();
      }
      await set(() => window.__unplug());
    }

    // no standard layout: rest is not enough, a button is
    await set(() => window.__plug('Flight stick', '', [0, 0, 0, 0]));
    await sleep(300);
    await set(() => { window.__pads[0].axes = [1, 1, 0, 0]; });
    await sleep(400);
    ok(!(await moves()).length, 'non-standard, nothing pressed: its stick moves nothing');
    await set(() => { window.__pads[0].axes = [0, 0, 0, 0]; });
    await press(5);
    await moves();
    await set(() => { window.__pads[0].axes = [0.9, 0, 0, 0]; });
    await sleep(300);
    ok((await moves()).some((c) => c[0] === 'pan' && c[1] < 0), 'non-standard, after a button press: the stick pans');
    await set(() => window.__unplug());

    // a real controller, as before
    await set(() => window.__plug('Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'standard', [0.02, -0.03, 0.01, 0]));
    await set(() => { window.__pads[0].buttons[0] = { pressed: true, value: 1 }; });
    await sleep(250);
    ok((await moves()).some((c) => c[0] === 'fit'), 'standard controller: the waking A press fits');
    await set(() => { window.__pads[0].buttons[0] = { pressed: false, value: 0 }; window.__pads[0].axes = [0.9, 0.9, 0, 0]; });
    await sleep(300);
    ok((await moves()).some((c) => c[0] === 'pan' && c[1] < 0 && c[2] < 0), 'standard controller: the left stick pans at once');
    await set(() => { window.__pads[0].axes = [0, 0, 0, 0]; });
    await sleep(200);
    await moves();
    await set(() => { window.__pads[0].buttons[7] = { pressed: true, value: 0.8 }; });
    await sleep(300);
    ok((await moves()).some((c) => c[0] === 'zoom' && c[1] > 1), 'standard controller: the right trigger zooms in');
    ok(!problems.length, 'no page errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
