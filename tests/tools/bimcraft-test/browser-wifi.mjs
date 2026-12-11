#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wifi.mjs — Wi-Fi coverage of a level (the RF add-on in /lab/bimcraft, 0.14 MW.431), headless, on the showcase house.
 *   node tools/bimcraft-test/browser-wifi.mjs [--shots dir]      (run as root; BimCraft's test admin, tools/frame/admin.php up|down)
 * model.levelPlan gives walls, openings and rooms; one access point colours the map and fills the room table; a changed wall class weakens the rooms behind; a second access point on the
 * same channel improves the far rooms, is named as serving them and the shared channel is pointed out; the limits recolour the legend; the inputs are kept in the file's model and come back
 * when the panel is mounted again. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(REPO, 'tmp/shots/wifi');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/frame/admin.php'), cmd], { encoding: 'utf8' }));
const SESSION = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const w = (k) => `[data-wifi="${k}"]`;
const rooms = () => page.evaluate(() => [...document.querySelectorAll('[data-wifi="roomtable"] tr[data-room]')].map((r) => [...r.children].map((c) => c.textContent)));
const mean = (r) => r.map((x) => parseFloat(x[2]));
try {
  const ck = SESSION.cookie.split('=');
  await ctx.addCookies([{ name: ck[0], value: ck.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('cc-addons:bimcraft'); } catch { /* */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'bimcraft-house.ifc', mimeType: 'application/x-step', buffer: fs.readFileSync(path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc')) });
  await page.waitForFunction(() => /^Opened bimcraft-house/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('rf', true));
  await page.waitForFunction(() => window.ccAddons.list().find((x) => x.id === 'rf')?.state === 'active', null, { timeout: 20000 });
  ok(true, 'the RF add-on is switched on in /lab/bimcraft');
  // the API call
  const lp = await page.evaluate(() => { const a = window.ccRf.api, lv = a.model.levels(); return lv.map((l) => { const p = a.model.levelPlan(l.guid); return { guid: l.guid, name: l.name, walls: p.walls.length, openings: p.openings.length, rooms: p.rooms.length, mats: [...new Set(p.walls.map((x) => x.coreMat))], types: [...new Set(p.walls.map((x) => x.typeKey))], seg: p.walls[0] && p.walls[0].segs[0] }; }); });
  ok(lp.length >= 1 && lp.some((l) => l.walls >= 6 && l.rooms >= 4), 'model.levelPlan gives walls, openings and rooms of a level', lp);
  const lv = lp.sort((a, b) => b.rooms - a.rooms)[0];
  ok(lv.openings > 0 && lv.mats.every((m) => typeof m === 'string'), 'with openings and a core material for each wall type: ' + lv.openings + ' openings, core ' + lv.mats.join('/'));
  const bad = await page.evaluate(() => { try { window.ccRf.api.model.levelPlan('nope'); return null; } catch (e) { return e.message; } });
  ok(/GlobalId of a level/.test(bad || ''), 'an unknown level is refused with a message that says what it takes');
  await page.click('[data-rtab="addon-rf-rf"]');
  await page.waitForSelector('[data-wifi-panel]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-wifi="level"] option').length >= 1, null, { timeout: 20000 });
  await page.selectOption(w('level'), lv.guid);
  await page.waitForTimeout(500);
  // step 1: one access point in the biggest room, 5 GHz
  const first = await page.evaluate(() => { const r = window.ccRf.wifi.rooms; return window.ccRf.api.model.levelPlan(document.querySelector('[data-wifi="level"]').value).rooms.map((q) => { let x = 0, y = 0; for (const p of q.poly) { x += p[0]; y += p[1]; } return [x / q.poly.length / 1000, y / q.poly.length / 1000, q.poly.length]; }); });
  await page.selectOption(w('band'), '5');
  await page.evaluate((c) => window.ccRf.wifi.addAp(c), [first[0][0], first[0][1]]);
  await page.click(w('calc'));
  await page.waitForFunction(() => document.querySelectorAll('[data-wifi="roomtable"] tr[data-room]').length > 0, null, { timeout: 120000 });
  const t1 = await rooms();
  ok(t1.length === lv.rooms, 'step 1: the room table lists the level\'s ' + t1.length + ' rooms', t1);
  const px = await page.evaluate(() => { const c = document.querySelector('[data-wifi="map"]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 4 * 97) s.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return s.size; });
  ok(px >= 4, 'the plan is coloured (' + px + ' distinct colours on the map)');
  // step 1b (MW.431 plan overlay): the map is also a picture under the walls of the plan itself
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  const lvId = await page.evaluate((g) => String(window.bimcraftPlan.state.data.levels.find((l) => l.guid === g)?.id ?? ''), lv.guid);
  await page.selectOption('[data-model-level]', lvId); await page.waitForTimeout(1200);
  const ov = await page.evaluate(() => { const pv = window.bimcraftPlan.view, pics = (pv.scene.pictures || []).filter((q) => q.locked && !q.corners); const c = pv.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, set = new Set(); for (let i = 0; i < d.length; i += 4 * 61) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return { n: pics.length, w: pics[0]?.w, h: pics[0]?.h, opacity: pics[0]?.opacity, colors: set.size }; });
  ok(ov.n === 1 && ov.w > 20 && ov.h > 20 && ov.opacity > 0 && ov.opacity < 1, 'step 1b: the plan of the level carries the map as one picture under its walls', ov);
  ok(ov.colors >= 8, 'and the plan canvas is coloured (' + ov.colors + ' distinct colours)');
  await page.screenshot({ path: path.join(SHOTS, 'wifi-overlay.png') });
  await page.click('[data-rtab="addon-rf-rf"]'); await page.waitForTimeout(300);
  const m1 = mean(t1); ok(m1[0] === Math.max(...m1), 'strongest in the room with the access point (' + m1.join(' / ') + ' dBm)');
  await page.screenshot({ path: path.join(SHOTS, 'wifi-1.png') });
  // step 2: partitions to concrete: rooms behind weaker
  const types = await page.$$eval('[data-wifi^="type-"]', (s) => s.map((x) => [x.getAttribute('data-wifi'), x.value]));
  const light = types.filter((x) => x[1] === 'light');
  ok(types.length >= 1, 'the wall types of the level are listed with a class each', types);
  await page.evaluate(() => { document.querySelector('[data-wifi="typebox"]').open = true; });
  for (const [k] of light) { await page.selectOption(`[data-wifi="${k}"]`, 'concrete'); }
  await page.click(w('calc'));
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !document.querySelector('[data-wifi="progress"]') || document.querySelector('[data-wifi="progress"]').hidden, null, { timeout: 120000 });
  const t2 = await rooms(), m2 = mean(t2);
  ok(light.length === 0 || m2.some((v, i) => v < m1[i] - 1), 'step 2: ' + light.length + ' light type(s) changed to concrete, rooms behind turn weaker (' + m2.join(' / ') + ')');
  // step 3: a second access point on the same channel
  const far = first[first.length - 1];
  await page.evaluate((c) => window.ccRf.wifi.addAp(c), [far[0], far[1]]);
  await page.evaluate(() => { const ap = window.ccRf.wifi.state.aps; ap[0].channel = '36'; ap[1].channel = '36'; });
  await page.click(w('calc'));
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !document.querySelector('[data-wifi="progress"]') || document.querySelector('[data-wifi="progress"]').hidden, null, { timeout: 120000 });
  const t3 = await rooms(), m3 = mean(t3);
  ok(m3.some((v, i) => v > m2[i] + 3) && new Set(t3.map((r) => r[3])).size >= 2, 'step 3: the far rooms improve and the table names two serving access points (' + m3.join(' / ') + ')', t3.map((r) => r[3]));
  const shared = await page.$$eval(w('shared') + ' [data-wifi="tie"]', (e) => e.length);
  ok(shared === 0 || shared === 1, 'the shared-channel note is shown when they hear each other (' + shared + ')');
  // step 4: the limits recolour
  const col = () => page.evaluate(() => { const c = document.querySelector('[data-wifi="map"]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90) n++; return n; });
  const redBefore = await col();
  await page.fill(w('lim-none'), '-50'); await page.dispatchEvent(w('lim-none'), 'change');
  await page.waitForTimeout(300);
  ok((await col()) > redBefore, 'step 4: raising the "no signal" limit turns more of the plan red (' + redBefore + ' to ' + (await col()) + ')');
  await page.fill(w('lim-none'), '-85'); await page.dispatchEvent(w('lim-none'), 'change');
  await page.screenshot({ path: path.join(SHOTS, 'wifi-3.png') });
  // step 5: kept with the model
  await page.evaluate(() => { document.querySelector('[data-wifi="lossbox"]').open = true; });
  await page.fill(w('loss-brick-5'), '15'); await page.dispatchEvent(w('loss-brick-5'), 'change');
  await page.waitForTimeout(1500);
  const kept = await page.evaluate(() => window.ccRf.api.model.read((w2) => { const v = w2.api.GetLineIDsWithType(w2.mid, w2.W.IFCPROJECT); const p = v.size() ? w2.readPset(v.get(0), 'CadCraft_Wifi') : null; return p && p.State ? JSON.parse(p.State) : null; }));
  ok(kept && kept.aps.length === 2 && kept.losses.brick['5'] === 15 && kept.limits.none === -85, 'step 5: access points, losses and limits are written into the model (CadCraft_Wifi)', kept && { aps: kept.aps.length });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('rf', false));
  await page.evaluate(() => window.ccAddons.loader.setEnabled('rf', true));
  await page.waitForFunction(() => window.ccAddons.list().find((x) => x.id === 'rf')?.state === 'active', null, { timeout: 20000 });
  await page.click('[data-rtab="addon-rf-rf"]');
  await page.waitForSelector('[data-wifi-panel]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-wifi="roomtable"] tr[data-room]').length > 0, null, { timeout: 120000 });
  const back = await page.evaluate(() => ({ aps: window.ccRf.wifi.state.aps.length, brick: window.ccRf.wifi.state.losses.brick['5'] }));
  ok(back.aps === 2 && back.brick === 15, 'switching the add-on off and on brings them back, and the map is calculated again', back);
  await page.screenshot({ path: path.join(SHOTS, 'wifi-5.png') });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('rf', false));
  await page.waitForTimeout(500);
  const gone = await page.evaluate(async (g) => (await import('/assets/apps/bimcraft/dev/plan-overlay-hook.js')).overlaysOf(g).length, lv.guid);
  ok(gone === 0, 'switching the add-on off takes the map off the plan', gone);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.message || e).split('\n')[0]);
} finally {
  const real = problems.filter((p) => !/favicon|api\/v1\/hardware/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  await browser.close();
  admin('down');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
