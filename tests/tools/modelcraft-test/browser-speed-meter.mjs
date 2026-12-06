#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-speed-meter.mjs — Speed meter (0.13 MW.117), headless Chromium at /lab/modelcraft. The test machine draws in software, so it asserts
 * that a number appears and that Resting comes back, never a particular frame rate:
 *   1  View > Speed meter: the box says Resting; orbit: a number appears, the graph moves; stop: Resting again (not 0)
 *   2  200 copies of a box: Triangles and Draw calls go up; the memory estimate goes up and still says estimate
 *   3  with the meter off the hook is unset
 *   4  Copy: the clipboard holds the lines as text
 *   5  reload: on stays on, off stays off
 *   6  the box does not take the pointer: a drag that starts under it orbits
 * No console errors.   node tools/modelcraft-test/browser-speed-meter.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/speed-meter.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/speed-meter')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}


const problems = [];
const txt = (page, k) => page.textContent(`[data-speed="${k}"]`);
const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
const orbitFor = (page, ms) => page.evaluate((ms) => new Promise((res) => { const mc = window.modelcraft, t0 = performance.now(); const step = () => { mc.cam.orbit(6, 2); mc.view.invalidate(); if (performance.now() - t0 < ms) requestAnimationFrame(step); else res(); }; step(); }), ms);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  };
  await open();
  await page.evaluate(() => { const k = 'modelcraft.settings'; const v = JSON.parse(localStorage.getItem(k) || '{}'); delete v.speedMeter; localStorage.setItem(k, JSON.stringify(v)); });
  await open();
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  ok(await page.evaluate(() => !window.modelcraft.view.onFrame), 'off to start: the hook is unset');
  ok(!(await page.$('[data-speed-meter-box]:not([hidden])')), 'off to start: no box');

  console.log('== 1: the box, orbit, rest');
  await page.click('[data-view-menu] summary');
  await page.click('[data-speed-meter]');
  await page.waitForSelector('[data-speed-meter-box]:not([hidden])');
  await page.waitForTimeout(700);
  ok(/Resting/.test(await txt(page, 'fps')), 'the box says Resting: ' + await txt(page, 'fps'));
  ok(await page.getAttribute('[data-speed-meter]', 'aria-checked') === 'true', 'the menu item is ticked');
  ok(/estimate/.test(await txt(page, 'mem')), 'memory line says estimate: ' + await txt(page, 'mem'));
  const seen = [];
  const p = orbitFor(page, 1800);
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(500); seen.push(await txt(page, 'fps')); }
  await p;
  await page.waitForTimeout(600);
  seen.push(await txt(page, 'fps'));
  const gpath = await page.getAttribute('[data-speed-meter-box] svg path', 'd');
  await page.screenshot({ path: path.join(OUT, '01-orbit.png') });
  ok(seen.some((s) => /^\d+$/.test(s.trim())), 'a frame rate number appeared while orbiting: ' + seen.join(' | '));
  ok(!!gpath && gpath.length > 10, 'the graph has a line');
  await page.waitForTimeout(1200);
  const after = await txt(page, 'fps');
  ok(/Resting/.test(after), 'stopped: Resting again, not 0: ' + after);
  ok((await page.getAttribute('[data-speed="fps"]', 'title')).length > 0, 'the rate has a title in words');
  await page.screenshot({ path: path.join(OUT, '01-resting.png') });

  console.log('== 2: 200 copies');
  const t1 = num(await txt(page, 'tris')), c1 = num(await txt(page, 'calls')), m1 = await txt(page, 'mem');
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    const g = m.change('box', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2); return mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'component'); });
    const defId = m.root.insts.get(g).def;
    m.change('copies', (mm) => { for (let k = 1; k <= 200; k++) mm.place(mm.root, defId, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (k % 20) * 3, Math.floor(k / 20) * 3, 0, 1]); });
    mc.cam.fit(m.bbox()); mc.view.invalidate();
  });
  await page.waitForTimeout(3200);
  const t2 = num(await txt(page, 'tris')), c2 = num(await txt(page, 'calls')), m2 = await txt(page, 'mem');
  await page.screenshot({ path: path.join(OUT, '02-copies.png') });
  ok(t2 > t1, `triangles went up: ${t1} -> ${t2}`);
  ok(c2 > c1, `draw calls went up: ${c1} -> ${c2}`);
  ok(/estimate/.test(m2) && m2 !== m1, `memory estimate changed and says estimate: ${m1} -> ${m2}`);

  console.log('== 4: Copy');
  await page.click('[data-speed-copy]');
  await page.waitForTimeout(500);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(/Speed meter/.test(clip) && /Triangles: [\d,]+/.test(clip) && /Draw calls:/.test(clip) && /Graphics memory: about .*estimate/.test(clip) && /ModelCraft/.test(clip), 'clipboard holds the lines:\n' + clip.split('\n').map((l) => '      ' + l).join('\n'));

  console.log('== 6: the box does not block');
  const spot = await page.evaluate(() => { const r = document.querySelector('[data-speed-meter-box]').getBoundingClientRect(); const x = r.left + 20, y = r.top + r.height / 2 + 10; const top = document.elementFromPoint(x, y); return { x, y, cls: top.className, over: top.matches('[data-over]') }; });
  ok(spot.over, 'under the box the pointer reaches the view: ' + spot.cls);
  const yaw0 = await page.evaluate(() => JSON.stringify(window.modelcraft.cam.eye));
  await page.evaluate(() => window.ccInput.run('camera.orbit'));
  await page.mouse.move(spot.x, spot.y); await page.mouse.down(); await page.mouse.move(spot.x + 150, spot.y - 60, { steps: 8 }); await page.mouse.up();
  const yaw1 = await page.evaluate(() => JSON.stringify(window.modelcraft.cam.eye));
  ok(yaw0 !== yaw1, 'a drag starting under the box turned the view');

  console.log('== 5: reload keeps it on');
  await open();
  await page.waitForSelector('[data-speed-meter-box]:not([hidden])', { timeout: 10000 });
  ok(await page.getAttribute('[data-speed-meter]', 'aria-checked') === 'true', 'after reload: on, ticked');
  console.log('== 3: off');
  await page.click('[data-speed-meter-box] [data-speed-close]');
  ok(await page.evaluate(() => !window.modelcraft.view.onFrame), 'closed: the hook is unset');
  ok(!(await page.$('[data-speed-meter-box]:not([hidden])')), 'closed: the box is gone');
  await orbitFor(page, 300);
  await open();
  ok(!(await page.$('[data-speed-meter-box]:not([hidden])')) && await page.evaluate(() => !window.modelcraft.view.onFrame), 'after reload: still off');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
