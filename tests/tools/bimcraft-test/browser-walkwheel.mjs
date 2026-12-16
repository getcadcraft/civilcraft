#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
/**
 * browser-walkwheel.mjs: GH.3, the mouse wheel in Walk, in the lab with real clicks and wheel turns. Opens the generated IFC
 * fixture (ifc-fixture.mjs: no client files), in Chromium and Firefox (if cached), with motion on and reduced.
 *   node tools/bimcraft-test/browser-walkwheel.mjs [--shots <dir>] [--only chromium|firefox]
 * Headless Firefox has no WebGL on a server without a GPU: run it under `xvfb-run -a` (a visible window on a virtual screen).
 * Signs in with a minted session of BimCraft's test admin (admin.php session|down). Fails on any page error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
const SHOTS = arg('--shots') || path.join(REPO, 'tmp/shots/walkwheel');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

const pw = await import('playwright-core');
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/bimcraft-test/admin.php'), cmd], { encoding: 'utf8' }));
const [cname, cvalue] = admin('session').cookie.split('=');

async function launch(name) {
  if (name === 'chromium') return pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: chromiumExe() });
  return pw.firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'network.dns.forceResolve': '127.0.0.1', 'webgl.force-enabled': true } });
}
function chromiumExe() {
  const dir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  return ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(dir, build, s)).find((p) => fs.existsSync(p));
}

async function run(browser, tag, reducedMotion) {
  console.log('== ' + tag + ', motion ' + reducedMotion);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion, ignoreHTTPSErrors: true });
  await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const waitStatus = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source);
  const V = "document.querySelector('[data-canvas]').viewer";
  const state = () => page.evaluate(() => window.bimcraftWalk.state());
  /** Wait until the glide is over. */
  const rest = () => page.waitForFunction(`!${V}.walk || (!${V}.walk.roll && !${V}._walkRaf)`, null, { polling: 100 });
  const wheel = async (dy, n = 1) => { for (let i = 0; i < n; i++) await page.mouse.wheel(0, dy); await page.waitForTimeout(250); await rest(); };
  const face = (yaw) => page.evaluate(`(() => { const v = ${V}; v.walk.yaw = ${yaw}; v.walk.pitch = 0; v.applyWalk(); })()`);

  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { localStorage.removeItem('bimcraft.walkWheel'); localStorage.removeItem('bimcraft.settings'); });
  await page.reload({ waitUntil: 'load' });
  let navAt = Date.now();
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navAt = Date.now(); });
  /** The lab page can reload itself once after loading (new files in the dev build): wait until it has stayed put. */
  const settled = async () => { do { await page.waitForTimeout(2000); } while (Date.now() - navAt < 20000); await page.waitForFunction(() => !!window.bimcraftWalk); };
  const file = { name: 'walkwheel.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({})) };
  const open = async () => {
    await page.setInputFiles('[data-file]', file);
    await waitStatus(/^Opened /);
    await page.waitForFunction(`!!${V}`);
    await page.waitForTimeout(1500);   // the opening receipt and the tour card come after the file: put both away
    for (const b of [page.locator('[data-rcpt-close]'), page.getByRole('button', { name: 'No thanks', exact: true })]) if (await b.first().isVisible()) await b.first().click();   // never File > Close: that starts the page again
  };
  /** The pointer on a part of the 3D view that nothing covers. */
  const overView = async () => {
    const p = await page.evaluate(`(() => { const c = ${V}.canvas, R = c.getBoundingClientRect(); for (const fy of [0.3, 0.45, 0.2, 0.6]) for (const fx of [0.5, 0.35, 0.65, 0.2, 0.8]) { const x = R.left + R.width * fx, y = R.top + R.height * fy; if (document.elementFromPoint(x, y) === c) return { x, y }; } return null; })()`);
    if (!p) throw new Error('the 3D view is covered');
    await page.mouse.move(p.x, p.y);
  };
  const keyOf = (n) => page.evaluate((x) => window.bimcraftKeys(x), n);
  const startWalk = async () => {
    await page.evaluate(() => window.bimcraftWalk.on());
    await waitStatus(/^Walk: click the floor/);
    await page.evaluate(`${V}.view('iso')`);
    const spot = await page.evaluate(`((k) => { const v = ${V}, s = v.keyBounds([k]); for (let dz = -3; dz >= -5; dz -= 0.25) { const p = v.project([(s.min[0] + s.max[0]) / 2, s.max[1], s.max[2] + dz]); if (p && v.hitAt(p.x, p.y)?.id === k) return p; } return null; })(${await keyOf('S-201')})`);
    if (!spot) throw new Error('no spot on the slab');
    await page.mouse.click(spot.x, spot.y);
    await waitStatus(/^Walking:/);
    await overView();
  };
  try {
    await settled();
    await open();
    const fov0 = await page.evaluate(`${V}.camera.fov`);
    await startWalk();
    const w201 = await page.evaluate(`${V}.keyBounds([${await keyOf('W-201')}])`);
    const pressed = () => page.$$eval('[data-walk-wheel]', (bs) => bs.map((b) => b.dataset.walkWheel + ':' + b.getAttribute('aria-pressed')).join(' '));
    ok(await page.isVisible('[data-walk-wheel="move"]') && await pressed() === 'move:true zoom:false', 'the Walk bar has Wheel Move / Zoom, Move to start', await pressed());
    await page.screenshot({ path: path.join(SHOTS, tag + '-' + reducedMotion + '-bar.png') });

    await face(Math.PI);   // south, toward W-201
    let a = await state();
    await wheel(-100);
    let b = await state();
    ok(Math.abs((b.pos[2] - a.pos[2]) - 0.5) < 0.03, 'one notch away from you walks 0.5 m forward', (b.pos[2] - a.pos[2]).toFixed(3));
    await wheel(100);
    let c = await state();
    ok(Math.abs(c.pos[2] - a.pos[2]) < 0.03, 'one notch toward you walks back', (c.pos[2] - a.pos[2]).toFixed(3));
    ok(Math.abs(c.pos[1] - a.pos[1]) < 1e-2 && c.fov === fov0, 'the eye stays at its height, the view is not zoomed');

    a = await state();
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -5);
    await page.waitForTimeout(250); await rest();
    b = await state();
    ok(Math.abs((b.pos[2] - a.pos[2]) - 0.5) < 0.05, '20 small trackpad deltas of 5 px walk 0.5 m', (b.pos[2] - a.pos[2]).toFixed(3));

    if (reducedMotion === 'reduce') {
      a = await state();
      const now = await page.evaluate(`(() => { const v = ${V}; v.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); return { z: v.walk.pos.z, roll: v.walk.roll }; })()`);
      ok(Math.abs((now.z - a.pos[2]) + 0.5) < 0.03 && !now.roll, 'reduced motion: the step is taken at once, no glide', JSON.stringify(now));
    } else {
      a = await state();
      const now = await page.evaluate(`(() => { const v = ${V}; v.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); return { z: v.walk.pos.z, roll: v.walk.roll }; })()`);
      ok(Math.abs(now.z - a.pos[2]) < 1e-6 && now.roll < 0, 'motion on: the step glides', JSON.stringify(now));
      await rest();
    }
    const lines = await page.evaluate(`(() => { const v = ${V}, z = v.walk.pos.z, e = new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, bubbles: true, cancelable: true }); v.canvas.dispatchEvent(e); return { z, stopped: e.defaultPrevented }; })()`);
    await rest();
    b = await state();
    ok(lines.stopped && Math.abs((b.pos[2] - lines.z) - 0.495) < 0.03, 'a wheel that counts in lines walks the same, and the page does not scroll', (b.pos[2] - lines.z).toFixed(3));

    await wheel(-150, 12);
    b = await state();
    ok(b.pos[2] < w201.min[2] - 0.1 && b.pos[2] > w201.min[2] - 0.5, 'a long spin stops short of W-201', 'eye ' + b.pos[2].toFixed(2) + ', wall ' + w201.min[2].toFixed(2));
    ok(await page.evaluate(`!${V}.walk.roll`), 'nothing is left waiting at the wall');
    await page.uncheck('[data-walk-collide]');
    await overView();
    await wheel(-150, 2);
    c = await state();
    ok(c.pos[2] > b.pos[2] + 0.5, 'with Stop at walls off the wheel goes on, as the keys do', (c.pos[2] - b.pos[2]).toFixed(2));
    await page.check('[data-walk-collide]');

    await face(0);
    await wheel(-150, 4);
    await page.click('[data-walk-wheel="zoom"]');
    ok(await pressed() === 'move:false zoom:true', 'Zoom is chosen', await pressed());
    await overView();
    a = await state();
    await wheel(-100, 4);
    b = await state();
    ok(b.fov < a.fov - 5 && b.pos.every((x, i) => Math.abs(x - a.pos[i]) < 1e-3), 'Zoom: the view narrows, you do not move', a.fov.toFixed(1) + ' to ' + b.fov.toFixed(1));
    await page.screenshot({ path: path.join(SHOTS, tag + '-' + reducedMotion + '-zoomed.png') });
    const pinch = await page.evaluate(`(() => { const v = ${V}, e = new WheelEvent('wheel', { deltaY: 6, ctrlKey: true, bubbles: true, cancelable: true }); v.canvas.dispatchEvent(e); return { fov: v.camera.fov, stopped: e.defaultPrevented }; })()`);
    ok(pinch.stopped && pinch.fov > b.fov, 'a pinch zooms the view, not the page', JSON.stringify(pinch));
    await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w');
    ok(Math.abs((await state()).pos[2] - b.pos[2]) > 0.1, 'the walking keys still work after choosing a wheel mode');
    await page.keyboard.press('Escape');
    ok((await state()) == null && Math.abs(await page.evaluate(`${V}.camera.fov`) - fov0) < 1e-9, 'leaving Walk restores the normal field of view', await page.evaluate(`${V}.camera.fov`));

    // outside Walk the wheel is the 3D view's own again
    await overView();
    const dist = () => page.evaluate(`${V}.camera.position.distanceTo(${V}.controls.target)`);
    const d0 = await dist(); await page.mouse.wheel(0, -100); await page.waitForTimeout(400);
    ok((await dist()) < d0, 'after Walk the wheel zooms the model as before');

    await page.reload({ waitUntil: 'load' });
    await settled();
    await open();
    await startWalk();
    ok(await pressed() === 'move:false zoom:true', 'the choice is remembered after a reload', await pressed());
    await page.click('[data-walk-wheel="move"]');
    ok(await page.evaluate(() => localStorage.getItem('bimcraft.walkWheel')) === 'move', 'Move is stored');
    await page.click('[data-walk-done]');
  } catch (e) {
    ok(false, 'stopped: ' + e.message.split('\n')[0]);
    await page.screenshot({ path: path.join(SHOTS, tag + '-' + reducedMotion + '-failed.png') }).catch(() => {});
  }
  ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));
  await ctx.close();
}

try {
  for (const name of (arg('--only') ? [arg('--only')] : ['chromium', 'firefox'])) {
    let browser;
    try { browser = await launch(name); } catch (e) { console.log('  skip ' + name + ': ' + e.message.split('\n')[0]); continue; }
    for (const motion of ['no-preference', 'reduce']) await run(browser, name, motion);
    await browser.close();
  }
} finally {
  admin('down');
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
