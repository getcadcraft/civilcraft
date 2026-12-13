#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-snap-1201.mjs: the one snap list in the lab, headless, real pointer (0.12.2 FX.718, lane snap).
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-snap-1201.mjs --shots tmp/shots/s2350-snap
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) { await page.evaluate(() => document.querySelector('[data-model-fit]')?.click()); await page.waitForTimeout(300); const el = await page.$('[data-plan-wrap]'); await (el || page).screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const adminPhp = path.join(REPO, 'tools/bimcraft-test/admin.php');
const asAdmin = (cmd) => execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, cmd], { encoding: 'utf8' });

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const problems = [];
let browser = null;
try {
  const minted = JSON.parse(asAdmin('session'));
  const [cname, cvalue] = minted.cookie.split('=');
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let ctx = null, page = null;
  async function fresh() {
    if (ctx) await ctx.close();
    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch (e) { /* none */ } });
    page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('response', (r) => { if (r.status() === 429) problems.push('429 ' + r.url()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(0, 16).join(' <- ').replace(/https:\/\/getcadcraft.com\/assets\/apps\/bimcraft\/dev\//g, '')));
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
    await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
    await page.reload({ waitUntil: 'networkidle', timeout: 90000 });
  }
  const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
  const status = () => page.textContent('[data-status]');
  const hint = () => page.textContent('[data-model-hint]');
  const blur = () => page.evaluate(() => document.activeElement?.blur());
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
  const pick = (keys) => page.evaluate((k) => window.bimcraftVis.pick(k), keys);
  const data = () => page.evaluate(() => { const d = window.bimcraftPlan.state.data, kb = window.bimcraftRes.api.kb(); return { walls: d.walls.map((w) => ({ guid: w.guid, key: kb + w.id, a: w.a, b: w.b, ext: w.extSide, type: w.typeKey })), openings: d.openings.map((o) => ({ guid: o.guid, wall: o.wallGuid, face: o.face, hand: o.hand, kind: o.kind })) }; });
  const allKeys = () => page.evaluate(() => { const kb = window.bimcraftRes.api.kb(), d = window.bimcraftPlan.state.data; return [...d.walls.map((w) => kb + w.id), ...(d.columns || []).map((c) => kb + c.id)]; });
  const near = (a, b, e = 2) => Math.abs(a - b) <= e;
  const frame = () => page.waitForTimeout(250);

  const snapNow = () => page.evaluate(() => { const s = window.bimcraftPlan.view.overlay?.snap; return s ? { kind: s.kind, p: s.p } : null; });
  const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); await frame(); return snapNow(); };
  const clickTool = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel);
  const planShot = async (name) => { if (SHOTS) { const el = await page.$('[data-plan-wrap]'); await (el || page).screenshot({ path: path.join(SHOTS, name + '.png') }); } };

  await fresh();
  await page.click('text=No thanks', { timeout: 3000 }).catch(() => {});
  console.log('== the building: two crossing walls, a door');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'SnapX'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building SnapX/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-mtool="wall"]');
  await planClick(0, 0); await planClick(6000, 0); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="wall"]');
  await planClick(3000, -3000); await planClick(3000, 3000); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="wall"]');
  await planClick(-3000, 2000); await planClick(-500, 4000); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="door"]'); await planClick(1500, 0); await settled();
  await page.click('[data-mtool="wall"]');
  await page.click('[data-model-fit]'); await frame();
  const walls0 = (await data()).walls.length;
  ok(walls0 === 3, '3 walls drawn (ordinary wall drawing still works)', String(walls0));
  ok(await page.evaluate(() => !!window.bimcraftSnap), 'the snap module is mounted');
  ok(await page.evaluate(() => ['snap', 'ortho', 'osnap', 'otrack'].every((n) => document.querySelector('[data-model-' + n + ']'))), 'the plan bar has SNAP, ORTHO, OBJ and TRACK');

  console.log('== markers: each kind');
  let s = await hover(3000, 15);
  ok(s?.kind === 'int' && near(s.p[0], 3000, 1) && near(s.p[1], 0, 1), 'two walls crossing → intersection', JSON.stringify(s));
  await planShot('01-intersection');
  s = await hover(-10, 12);
  ok(s?.kind === 'end', 'a wall end → endpoint', JSON.stringify(s));
  s = await hover(4500, 20);
  ok(s?.kind === 'mid' || s?.kind === 'on', 'along a wall without a last point → middle or nearest (no perpendicular)', JSON.stringify(s));
  s = await hover(1500, 18);
  ok(s?.kind === 'centre' && near(s.p[0], 1500, 60), 'the centre of the door → centre', JSON.stringify(s));
  await planShot('02-door-centre');
  const dpts = await page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ off: o.offset, w: o.width })));
  const edgeX = dpts[0] ? dpts[0].off : 1000;
  s = await hover(edgeX, 100);
  ok(s?.kind === 'edge', 'the door edge on the wall face → edge', JSON.stringify(s) + ' x=' + edgeX);
  await planShot('03-door-edge');
  // perpendicular: a first point, then the foot on the horizontal wall
  await planClick(4500, 2500);
  s = await hover(4500, 30);
  ok(s?.kind === 'perp' && near(s.p[0], 4500, 2) && near(s.p[1], 0, 2), 'a wall started at (4500, 2500): the pointer near the foot on the wall → perpendicular', JSON.stringify(s));
  await planShot('04-perpendicular');
  const lab = await page.evaluate(() => !!window.bimcraftPlan.view.snapLabels?.perp);
  ok(lab, 'the plan has the kind names for the labels');
  // an angle at 5 degrees, from the first point
  await page.evaluate(() => window.bimcraftSnap.setApp({ angle: 5 }));
  s = await hover(4500 + 1500 * Math.cos(35.5 * Math.PI / 180) * 0.0 + 1228, 2500 + 860);
  const ang5 = s ? Math.atan2(s.p[1] - 2500, s.p[0] - 4500) * 180 / Math.PI : 0;
  ok((s?.kind === 'angle' || s?.kind === 'align') && Math.abs(ang5 - 35) < 0.05, 'angle step 5: 35 degrees snaps (' + ang5.toFixed(3) + ')', JSON.stringify(s));
  await page.evaluate(() => window.bimcraftSnap.setApp({ angle: 'studio' }));
  console.log('== settings turn kinds off');
  await page.evaluate(() => window.bimcraftSnap.setApp({ kinds: { perp: false } }));
  s = await hover(4500, 30);
  ok(s?.kind !== 'perp', 'perpendicular off in the settings: the marker never appears', JSON.stringify(s));
  await page.evaluate(() => window.bimcraftSnap.setApp({ kinds: { perp: 'studio' } }));
  s = await hover(4500, 30);
  ok(s?.kind === 'perp', 'back to the Studio setting: it appears again');
  await page.keyboard.press('Escape');
  console.log('== OBJ toggle in the plan bar');
  await clickTool('[data-model-osnap]'); await frame();
  s = await hover(3000, 15);
  ok(!s || (s.kind !== 'int' && s.kind !== 'end'), 'OBJ off: no snap to the crossing', JSON.stringify(s));
  ok(await page.evaluate(() => document.querySelector('[data-model-osnap]').getAttribute('aria-pressed')) === 'false', 'the OBJ button shows off');
  await clickTool('[data-model-osnap]'); await frame();
  s = await hover(3000, 15);
  ok(s?.kind === 'int', 'OBJ on again: it snaps');
  await page.keyboard.press('F3'); await frame();
  console.log('  dbg', await page.evaluate(() => JSON.stringify({ keys: Object.keys(window.ccInput || {}), cmd: !!window.ccInput?.commands?.find((c) => c.id === 'osnap'), st: window.ccInput?.style?.id || window.ccInput?.activeStyle?.() })));
  ok(await page.evaluate(() => window.bimcraftSnap.get().obj) === false, 'F3 turns object snaps off');
  await page.keyboard.press('F3'); await frame();
  ok(await page.evaluate(() => window.bimcraftSnap.get().obj) === true, 'F3 again: on');
  await clickTool('[data-model-ortho]'); await frame();
  ok(await page.evaluate(() => window.bimcraftSnap.get().ortho) === true, 'the ORTHO button turns ortho on');
  await clickTool('[data-model-ortho]');
  await page.click('[data-model-osnap-menu]'); await frame();
  ok(await page.evaluate(() => document.querySelectorAll('[data-snap-menu] input[data-snap-menu-kind]').length) === 9, 'the OBJ list shows the nine kinds');
  await planShot('05-obj-menu');
  await page.keyboard.press('Escape');
  console.log('== other tools use the same list');
  await pick(await allKeys());
  await clickTool('[data-mtool="move"]'); await frame();
  s = await hover(3000, 15);
  ok(s?.kind === 'int', 'Move: the same crossing, the same marker', JSON.stringify(s));
  await clickTool('[data-mtool="dimPts"]'); await frame();
  s = await hover(3000, 15);
  ok(s && s.kind !== 'free', 'Dimension: a marker of the app\'s own kind at the crossing', JSON.stringify(s));
  await page.evaluate(() => window.bimcraftSnap.setApp({ kinds: { end: false, int: false, mid: false, on: false, edge: false, centre: false } }));
  s = await hover(-10, 12);
  ok(!s || s.kind === 'free', 'Dimension with the kinds off: no marker', JSON.stringify(s));
  await page.evaluate(() => window.bimcraftSnap.setApp({ kinds: { end: 'studio', int: 'studio', mid: 'studio', on: 'studio', edge: 'studio', centre: 'studio' } }));
  await clickTool('[data-mtool="select"]');
  console.log('== Settings: the section');
  await page.click('[data-settings-open]'); await page.waitForSelector('dialog[open][data-app-settings]');
  await page.evaluate(() => { const d = document.querySelector('[data-app-settings]'); const f = document.querySelector('[data-snap-settings]'); d.ccShowSetting?.(f); });
  await frame();
  ok(await page.evaluate(() => document.querySelectorAll('[data-snap-settings] [data-snap-kind]').length) === 9, 'Settings › BimCraft › Snapping has a row for each of the nine kinds');
  ok(await page.evaluate(() => /Use the Studio setting \(on\)/.test(document.querySelector('[data-snap-kind="perp"] option[value="studio"]').textContent)), 'each row says what the Studio setting is');
  await page.selectOption('[data-snap-kind="perp"]', 'off'); await frame();
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.snap')).kinds.perp) === false, 'choosing Off in the row is stored');
  await page.selectOption('[data-snap-angle]', '30'); await frame();
  ok(await page.evaluate(() => window.bimcraftSnap.get().angle) === 30, 'angle step 30 from the Settings row');
  await page.selectOption('[data-snap-angle]', 'custom'); await page.fill('[data-snap-angle-custom]', '22.5'); await page.evaluate(() => document.querySelector('[data-snap-angle-custom]').dispatchEvent(new Event('change'))); await frame();
  ok(await page.evaluate(() => window.bimcraftSnap.get().angle) === 22.5, 'a typed angle step (22.5)');
  await page.selectOption('[data-snap-length]', 'custom'); await page.fill('[data-snap-length-custom]', '50'); await page.evaluate(() => document.querySelector('[data-snap-length-custom]').dispatchEvent(new Event('change'))); await frame();
  ok(await page.evaluate(() => window.bimcraftSnap.get().length) === 50, 'a typed length step (50 mm)');
  await planShotDialog();
  async function planShotDialog() { if (SHOTS) await (await page.$('dialog[open][data-app-settings]')).screenshot({ path: path.join(SHOTS, '10-settings-app.png') }); }
  // the Global section
  await page.evaluate(() => { document.querySelector('[data-settings-tab="general"]')?.click(); });
  await frame();
  await page.evaluate(() => { const d = document.querySelector('[data-app-settings]'); d.ccShowSetting?.(document.querySelector('[data-snap-studio]')); });
  await frame();
  ok(await page.evaluate(() => !!document.querySelector('[data-snap-studio] [data-snap-studio-kind="perp"]')), 'Settings › Global › Snapping exists');
  await page.evaluate(() => { const c = document.querySelector('[data-snap-studio-kind="int"]'); c.checked = false; c.dispatchEvent(new Event('change')); });
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('cc-snap-studio')).kinds.int) === false, 'the Studio record is stored under cc-snap-studio');
  if (SHOTS) await (await page.$('dialog[open][data-app-settings]')).screenshot({ path: path.join(SHOTS, '11-settings-global.png') });
  await page.keyboard.press('Escape');
  console.log('== the Studio default reaches a fresh app; the app override wins');
  await page.evaluate(() => { localStorage.removeItem('bimcraft.snap'); localStorage.setItem('cc-snap-studio', JSON.stringify({ v: 1, kinds: { perp: false }, angle: 30, track: true })); });
  await page.reload({ waitUntil: 'networkidle', timeout: 90000 });
  const e1 = await page.evaluate(() => window.bimcraftSnap?.get());
  ok(e1 && e1.kinds.perp === false && e1.angle === 30 && e1.track === true, 'a fresh BimCraft follows the Studio setting', JSON.stringify(e1));
  await page.evaluate(() => window.bimcraftSnap.setApp({ kinds: { perp: true }, angle: 45 }));
  const e2 = await page.evaluate(() => window.bimcraftSnap.get());
  ok(e2.kinds.perp === true && e2.angle === 45, 'the app\'s own value wins over the Studio\'s');
  await page.evaluate(() => { localStorage.removeItem('bimcraft.snap'); localStorage.removeItem('cc-snap-studio'); });
  const real = problems.filter((m) => !/lumberSchedule|connect-auto|status of 429/.test(m));
  ok(real.length === 0, 'no console errors', real.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  if (browser) await browser.close().catch(() => {});
  try { asAdmin('down'); } catch (e) { console.log('  (could not disable the test admin: ' + e.message + ')'); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
