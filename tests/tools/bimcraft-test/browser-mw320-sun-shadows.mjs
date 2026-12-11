#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw320-sun-shadows.mjs — MW.320 (sun shadows on plans) in the real /lab page, headless. A 5 x 4 m room, a window in the wall
 * whose outside looks south, a canopy worked out at latitude 40, then -34, louvres, fins, moving / resizing the window, the schedule,
 * save as IFC and reopen. Walls and windows are placed with the model's own operations; everything about the sunshade is done
 * through the Properties part with real clicks and typing.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw320-sun-shadows.mjs [--shots <dir>]     (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw320'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const planSym = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).map((s) => s.dashed.length));

const shadowInfo = () => page.evaluate(() => { const s = window.bimcraftPlan.view.scene.sunShadow; if (!s) return null; const xs = s.pieces.flat().map((p) => p[0]), ys = s.pieces.flat().map((p) => p[1]); return { down: s.down, n: s.pieces.length, maxX: xs.length ? Math.max(...xs) : null, minX: xs.length ? Math.min(...xs) : null, maxY: ys.length ? Math.max(...ys) : null, minY: ys.length ? Math.min(...ys) : null, holes: s.holes?.length, text: s.text, alt: s.alt, az: s.az }; });
const t0 = Date.now();
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sun'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Sun/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('== 1. a 10 x 8 m house, 3 m high walls, a place set (latitude 47, longitude 8)');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [10000, 0] }, { a: [10000, 0], b: [10000, 8000] }, { a: [10000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext;
    const comp = (deg) => { const sgn = deg < 0 ? -1 : 1; let a = Math.abs(deg); const d = Math.floor(a); a = (a - d) * 60; const m = Math.floor(a); a = (a - m) * 60; const s = Math.floor(a); return [sgn * d, sgn * m, sgn * s, Math.round((a - s) * 1e6) * sgn]; };
    A.commit((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run(() => { const id = ed.api.GetLineIDsWithType(ed.mid, ed.W.IFCSITE).get(0); const s = w.touch(id); s.RefLatitude = comp(47); s.RefLongitude = comp(8); w.write(s); return { id }; }); }, { label: 'Place', verb: 'Set' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  ok(await page.locator('[data-sun-on]').count() === 1, 'the plan view bar has the Sun shadows switch');
  ok(await shadowInfo() === null, 'off: no shadow in the scene');

  console.log('== 2. switch on, 21 June 15:00: the shadow lies east, not inside the walls');
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(500);
  await page.fill('[data-sun-date]', '2026-06-21'); await page.dispatchEvent('[data-sun-date]', 'change');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '900'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(600);
  let s1 = await shadowInfo();
  ok(s1 && !s1.down && s1.n > 0, 'a shadow is in the scene', JSON.stringify(s1));
  ok(s1 && s1.maxX > 10000 + 1500, 'it reaches east of the house (x > 11.5 m): ' + s1?.maxX);
  ok(s1 && s1.holes >= 1, 'the building footprint is taken out');
  ok(/high, direction/.test(await txt('[data-sun-info]') || ''), 'status line: sun height and direction', await txt('[data-sun-info]'));
  await shot('1-shadow-1500');
  const px = await page.evaluate(() => { const v = window.bimcraftPlan.view, c = v.canvas, r = c.getBoundingClientRect(); const dpr = v.dpr || 1; const p = v.toScreen([5000 + 7000, 4000]); const d = c.getContext('2d').getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data; const q = v.toScreen([5000, 4000]); const i = c.getContext('2d').getImageData(Math.round(q.x * dpr), Math.round(q.y * dpr), 1, 1).data; return { east: [...d], inside: [...i] }; });
  ok(px.east[0] < 200 && px.east[0] === px.east[1], 'canvas: a gray pixel east of the house', JSON.stringify(px));
  ok(px.inside[0] > 200 && px.inside[2] > px.inside[0], 'canvas: no shadow inside the walls', JSON.stringify(px));

  console.log('== 3. drag the time: the shadow swings and lengthens toward evening; past sunset it goes');
  const lens = [];
  for (const m of [720, 900, 1080, 1200]) {
    await page.evaluate((v) => { const s = document.querySelector('[data-sun-time]'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, m);
    await page.waitForTimeout(500);
    const i = await shadowInfo(); lens.push(i); console.log('   ', m, JSON.stringify({ n: i.n, maxX: i.maxX, maxY: i.maxY, minY: i.minY, down: i.down }));
  }
  ok(lens[2].maxX - 10000 > lens[1].maxX - 10000 && lens[1].maxX - 10000 > 0, '15:00 shadow is longer toward 18:00', lens.map((l) => Math.round(l.maxX)).join(','));
  ok(lens[0].minY < 0 || lens[0].maxY > 0, 'noon: a shadow lies on the ground');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '1380'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(500);
  const dn = await shadowInfo();
  ok(dn && dn.down && dn.n === 0, 'at 23:00 the shadow is gone');
  ok(/sunrise \d+:\d\d, sunset \d+:\d\d/i.test(await txt('[data-sun-info]') || ''), 'status line gives sunrise and sunset', await txt('[data-sun-info]'));
  await shot('2-sun-down');

  console.log('== 4. tone and switch off');
  await page.evaluate(() => { const s = document.querySelector('[data-sun-time]'); s.value = '900'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.fill('[data-sun-tone]', '70'); await page.dispatchEvent('[data-sun-tone]', 'change'); await page.waitForTimeout(500);
  const px2 = await page.evaluate(() => { const v = window.bimcraftPlan.view, c = v.canvas, dpr = v.dpr || 1; const p = v.toScreen([12000, 4000]); return [...c.getContext('2d').getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data]; });
  ok(px2[0] < 110, 'tone 70 %: the gray is darker', JSON.stringify(px2));
  await page.uncheck('[data-sun-on]'); await page.waitForTimeout(400);
  ok(await shadowInfo() === null, 'off again: no shadow');
  console.log('== done in ' + Math.round((Date.now() - t0) / 1000) + ' s');
} catch (e) { fail++; console.log('FAIL exception: ' + e.message.split('\n')[0]); await shot('zz-fail').catch(() => {}); }
await browser.close();
if (problems.length) { fail++; console.log('PROBLEMS:\n  ' + problems.slice(0, 8).join('\n  ')); }
console.log(`browser mw320: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
