#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-looks3d.mjs — MW.353 (0.14): looks and moods of the 3D view, in the lab. Screenshot per look on the sample house, each different
 * from Shaded and equal to itself on a second run; moods and the time slider; a saved view keeps look and time. Run as root, one at a time.
 * (Same set-up as browser-3d.mjs, which this file is cut from.)
 * Before: browser-3d.mjs — BimCraft's 3D additions (docs/3D-SPEC.md §D) in the lab, headless, with real pointer events.
 *   node tools/bimcraft-test/browser-3d.mjs [--shots <dir>]      (default shots: tmp/shots/bimcraft-looks3d)
 * Run as root: signs in with BimCraft's own test admin (tools/bimcraft-test/admin.php up|down, disabled again at the
 * end) and drives the cached Playwright Chromium. Clear the shared admin-login throttle first when other checks ran.
 *   1. DWG in 3D: opens tools/bimcraft-test/fixtures/dwg3d-acad2000.dwg (every 3D type), switches to 3D, checks what
 *      is drawn and listed (Not drawn yet / 2D only), orbits with the middle button, pans with the right, zooms at the
 *      cursor with the wheel, a trackpad swipe orbits and a pinch zooms, standard views, parallel/perspective, extents,
 *      a layer off, paper and model screenshots, back to 2D (key 3 and a sheet tab); the public kitchen fixture in 3D.
 *   2. IFC section plane on Ifc4_SampleHouse.ifc: Top/Front/Side, typed and dragged offset, flip, picking respects the
 *      cut, off; paper and model screenshots.
 * Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const DWG = path.join(REPO, 'tools/bimcraft-test/fixtures/dwg3d-acad2000.dwg');
const KITCHEN = path.join(REPO, 'fixtures/dwg/kitchen-equipment.dwg');   // public fixture (fixtures/README.md)
const IFC = '/var/www/CADCRAFT/testfiles/samples/Ifc4_SampleHouse.ifc';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bimcraft-looks3d');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = async (page, name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); console.log('         shot ' + path.join(SHOTS, name + '.png')); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/bimcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// BimCraft opens drawings in 3D by default (Settings › BimCraft › Drawings open in); these checks are written for the 2D view,
// so every page starts with "2D" unless the test itself sets bimcraft.settings.dwgStart.
{
  const pin2d = () => { try { const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch { /* another origin */ } };
  const nc = browser.newContext.bind(browser), np = browser.newPage.bind(browser);
  browser.newContext = async (...a) => { const c = await nc(...a); await c.addInitScript(pin2d); return c; };
  browser.newPage = async (...a) => { const p = await np(...a); await p.addInitScript(pin2d); return p; };
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const statusOf = () => page.textContent('[data-status]');
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const cam = () => page.evaluate(() => { const c = document.querySelector('[data-dwg3d-canvas]').view.cam; return { eye: c.eye, target: c.target, persp: c.persp, d: Math.hypot(...c.eye.map((v, i) => v - c.target[i])) }; });
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a, b) => { const v = a.map((x, i) => x - b[i]), l = Math.hypot(...v); return v.map((x) => x / l); };
/** Share of the 3D canvas's pixels that differ from its background (what is drawn). */
const inked = (sel) => page.evaluate((s) => {
  const c = document.querySelector(s), v = c.view || c.viewer;
  if (v.draw) v.draw(); else v.renderer.render(v.scene, v.camera);
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
  const g = o.getContext('2d'); g.drawImage(c, 0, 0);
  const d = g.getImageData(0, 0, o.width, o.height).data, bg = [d[0], d[1], d[2]];
  let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 30) n++;
  return n / (d.length / 4);
}, sel);
const box = async (sel) => { const b = await page.locator(sel).boundingBox(); return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; };
const setSpace = async (space) => {
  await page.click(`.space-toggle button[value="${space}"]`);
  await page.waitForFunction((s) => document.documentElement.dataset.space === s, space);
  await page.waitForTimeout(150);
};


const hash = () => page.evaluate(() => { const u = document.querySelector('[data-canvas]').viewer.snapshot(); let h = 5381; for (let i = 0; i < u.length; i += 7) h = ((h * 33) ^ u.charCodeAt(i)) >>> 0; return h + ':' + u.length; });
const setLook = async (v) => { await page.selectOption('[data-look-set]', v); await page.waitForTimeout(700); };
try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);
  await page.waitForSelector('[data-look-set]', { state: 'visible' });
  await page.waitForTimeout(1500);
  const looks = ['shaded', 'hidden', 'clay', 'toon', 'sketch', 'wash', 'water'];
  const first = {}, second = {};
  console.log('== Looks');
  await page.click('[data-display-set="shaded"]'); await page.waitForTimeout(500);
  for (const l of looks) { await setLook(l); first[l] = await hash(); await page.locator('[data-canvas-wrap]').screenshot({ path: path.join(SHOTS, 'look-' + l + '.png') }); }
  for (const l of looks) { await setLook(l); second[l] = await hash(); }
  ok(await page.evaluate(() => document.querySelector('[data-canvas]').viewer.lookDrawn) !== undefined, 'the view reports what it drew');
  for (const l of looks.slice(1)) ok(first[l] !== first.shaded, l + ' differs from Shaded');
  for (const l of looks) ok(first[l] === second[l], l + ' is equal to itself on a second run (no shimmer)');
  ok(new Set(looks.map((l) => first[l])).size === looks.length, 'every look differs from every other');
  console.log('== Moods');
  await setLook('shaded');
  const m0 = await hash();
  await page.selectOption('[data-mood-set]', 'evening'); await page.waitForTimeout(800); const ev = await hash(); await shot(page, 'mood-evening');
  await page.selectOption('[data-mood-set]', 'night'); await page.waitForTimeout(800); const ni = await hash(); await shot(page, 'mood-night');
  ok(ev !== m0 && ni !== ev, 'Evening and Night differ from Day and from each other');
  const t1 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return { time: v.time, mood: v.mood, sun: v.sun.position.toArray(), shadows: v.renderer.shadowMap.enabled, bg: v.scene.background.getHexString() }; });
  ok(t1.time === 23 && t1.mood === 'night' && t1.shadows, 'Night: time 23, shadows on', JSON.stringify(t1));
  await page.fill('[data-time-set]', '9'); await page.dispatchEvent('[data-time-set]', 'input'); await page.waitForTimeout(800);
  const t2 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return { time: v.time, sun: v.sun.position.toArray() }; });
  ok(t2.time === 9 && Math.abs(t2.sun[0] - t1.sun[0]) > 0.1, 'the Time slider moves the sun', JSON.stringify([t1.sun, t2.sun]));
  ok(await page.inputValue('[data-mood-set]') === 'day', 'the Mood list follows the slider (9:00 is Day)');
  await page.selectOption('[data-mood-set]', 'day'); await page.waitForTimeout(800);
  ok(await hash() === m0, 'Look Shaded and Mood Day give the view as before');
  console.log('== The project place and date');
  const card = () => page.evaluate(() => ({ out: document.querySelector('[data-sun-out]').textContent, v: (() => { const s = document.querySelector('[data-canvas]').viewer.sunInfo(); return { el: s.elevation, placed: s.placed, lat: s.lat }; })() }));
  await page.selectOption('[data-mood-set]', 'day'); await page.waitForTimeout(400);
  const c0 = await card(); console.log('         card: ' + c0.out);
  ok(/^Sun [\d.]+° high/.test(c0.out) && /(project place|no place)/.test(c0.out), 'the card shows the sun height and where the place comes from');
  ok(c0.v.placed && Math.abs(c0.v.lat - 51.5) < 1, 'the sample house gives its own place (IfcSite latitude) to the sun', JSON.stringify(c0.v));
  await page.fill('[data-sun-date]', '2026-06-21'); await page.dispatchEvent('[data-sun-date]', 'change'); await page.waitForTimeout(500);
  const cj = await card(); console.log('         card: ' + cj.out);
  await page.fill('[data-sun-date]', '2026-03-21'); await page.dispatchEvent('[data-sun-date]', 'change'); await page.waitForTimeout(500);
  const c2 = await card(); console.log('         card: ' + c2.out);
  ok(cj.v.el > c2.v.el + 15, 'the date moves the sun: a June noon is much higher than a March noon', cj.v.el.toFixed(1) + ' vs ' + c2.v.el.toFixed(1));
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.setSun({ lat: 60, turn: 0 }, 172)); await page.waitForTimeout(400);
  const c1 = await card(); console.log('         card: ' + c1.out);
  ok(c1.v.el > 50 && c1.v.el < 56 && c1.v.el > c2.v.el - 0 && /60\.0° N/.test(c1.out), '60 N in June: noon sun about 53 degrees, higher than 48 N in March', JSON.stringify(c1));
  const jun = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.setSun({ lat: 60, turn: 0 }, 172); return v.sun.position.toArray().map((x) => Math.round(x * 100) / 100).join(); });
  const mar = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.setSun({ lat: 48, turn: 0 }, 80); return v.sun.position.toArray().map((x) => Math.round(x * 100) / 100).join(); });
  ok(jun !== mar, 'the light follows the place and date (sun position differs)');
  await page.fill('[data-sun-date]', ''); await page.dispatchEvent('[data-sun-date]', 'change'); await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.setSun(null, null); }); await page.waitForTimeout(500);
  ok(await hash() === m0, 'no date: the view as before');
  console.log('== Save picture');
  await setLook('toon'); const snapToon = await hash(); await setLook('shaded'); const snapShaded = await hash();
  const png = await page.evaluate(() => { const u = document.querySelector('[data-canvas]').viewer.snapshot(); return u.slice(0, 22); });
  ok(png === 'data:image/png;base64,' && snapToon !== snapShaded, 'the picture of the view (snapshot) is a PNG and carries the look: Toon is not Shaded');
  console.log('== Saved view');
  await setLook('sketch'); await page.selectOption('[data-mood-set]', 'evening'); await page.waitForTimeout(500);
  await page.click('[data-saved-views]'); await page.waitForSelector('[data-view-name]');
  await page.fill('[data-view-name]', 'Sketch at dusk'); await page.click('[data-view-save]'); await page.waitForTimeout(800);
  await setLook('shaded'); await page.selectOption('[data-mood-set]', 'day'); await page.waitForTimeout(500);
  await page.click('[data-view-row="0"] button >> nth=0'); await page.waitForTimeout(900);
  const back = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return { look: v.look, time: v.time }; });
  ok(back.look === 'sketch' && back.time === 17, 'opening the saved view brings the look and the time back', JSON.stringify(back));
  const row = await page.evaluate(async () => { const m = await import('/assets/apps/bimcraft/dev/views-bim.js'); return typeof m.readViews; });
  ok(row === 'function', 'views-bim.js loads in the page');
  await shot(page, 'saved-sketch-dusk');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-failure').catch(() => {});
} finally {
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
  console.log(`\n${pass} passed, ${fail} failed (screenshots in ${SHOTS})`);
  process.exit(fail ? 1 : 0);
}
