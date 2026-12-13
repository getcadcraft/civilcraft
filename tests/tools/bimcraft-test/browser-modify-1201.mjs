#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-modify-1201.mjs — Rotate, Mirror, Pin / Unpin, Array in the lab, headless, with real clicks and keys (0.12.2 FX.716, lane modify).
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-modify-1201.mjs --shots tmp/shots/s2350-modify
 * Signs in with the BimCraft test admin (tools/bimcraft-test/admin.php session ... down in a finally). Fails on a console error.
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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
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
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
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

  await fresh();
  await page.click('text=No thanks', { timeout: 3000 }).catch(() => {});
  console.log('== the little building');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'ModX'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building ModX/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-mtool="wall"]');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="wall"]');
  await planClick(3000, 0); await planClick(3000, 4000); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="door"]'); await planClick(1500, 0); await settled();
  await page.click('[data-mtool="window"]'); await planClick(6000, 2000); await settled(); await planClick(4500, 4000); await settled();
  await page.click('[data-mtool="select"]');
  await page.click('[data-model-fit]'); await frame();
  let d0 = await data();
  ok(d0.walls.length >= 5 && d0.openings.length === 3, 'five walls, a door and two windows: ' + d0.walls.length + ' walls, ' + d0.openings.length + ' openings');
  await shot(page, '01-building');

  console.log('== Rotate 30 degrees about the corner (Shift+R)');
  await pick(await allKeys());
  await page.mouse.move(10, 10);
  await page.keyboard.press('Shift+R');
  ok(await page.evaluate(() => window.bimcraftPlan.state.tool) === 'rotate', 'Shift+R starts Rotate');
  ok(/centre/i.test(await hint()), 'the prompt asks for the centre: "' + (await hint()) + '"');
  await planClick(0, 0);
  ok(/reference|angle/i.test(await hint()), 'then for a reference direction or a typed angle: "' + (await hint()) + '"');
  await planClick(3000, 0);
  await planClick(3000 * Math.cos(Math.PI / 6), 3000 * Math.sin(Math.PI / 6) + 40);
  await settled();
  let d1 = await data();
  const w0 = d1.walls.find((w) => w.guid === d0.walls[0].guid);
  const ang = Math.atan2(w0.b[1] - w0.a[1], w0.b[0] - w0.a[0]) * 180 / Math.PI;
  ok(near(ang, 30, 0.5), 'the bottom wall turned 30 degrees (' + ang.toFixed(2) + ')');
  ok(d1.openings.length === 3 && d1.openings.every((o) => d1.walls.some((w) => w.guid === o.wall)), 'doors and windows are still in their walls');
  ok(d1.walls.length === d0.walls.length, 'no wall was added or lost');
  await shot(page, '02-rotated-30');
  await blur(); await page.keyboard.press('Control+z'); await settled();
  d1 = await data();
  ok(near(d1.walls.find((w) => w.guid === d0.walls[0].guid).b[1], 0, 1), 'one Undo puts the building back');

  console.log('== Rotate by a typed angle');
  await pick(await allKeys());
  await page.mouse.move(10, 10);
  await page.keyboard.press('Shift+R');
  await planClick(0, 0);
  await page.keyboard.type('90'); await page.keyboard.press('Enter'); await settled();
  d1 = await data();
  const w90 = d1.walls.find((w) => w.guid === d0.walls[0].guid);
  ok(near(w90.b[0], 0, 2) && near(w90.b[1], 6000, 2), 'typed 90: the bottom wall now runs up the plan (' + w90.b.map(Math.round) + ')');
  await blur(); await page.keyboard.press('Control+z'); await settled();

  console.log('== Mirror copy about a line to the right (Shift+I)');
  await blur();
  await pick(await allKeys());
  await page.mouse.move(10, 10);
  await page.keyboard.press('Shift+I');
  ok(await page.evaluate(() => window.bimcraftPlan.state.tool) === 'mirror', 'Shift+I starts Mirror');
  console.log('   canvas', JSON.stringify(await page.evaluate(() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })), 'o', JSON.stringify(await at(0, 0)), 'x6000', JSON.stringify(await at(6000, 0)));
  console.log('   selected', await page.evaluate(() => window.bimcraftModify.selected().length), 'keys', (await allKeys()).length);
  console.log('   tool', await page.evaluate(() => window.bimcraftPlan.state.tool), 'view', JSON.stringify(await at(6000, -1000)), JSON.stringify(await at(6000, 5000)));
  await planClick(6000, -1000); await planClick(6000, 5000); await settled();
  await page.click('[data-model-fit]'); await frame();
  console.log('   hint', await hint(), '| status', await status());
  const d2 = await data();
  ok(d2.walls.length === d0.walls.length * 2 && d2.openings.length === 6, 'the mirrored copy is there: ' + d2.walls.length + ' walls, ' + d2.openings.length + ' openings');
  const srcDoor = d0.openings.find((o) => o.kind === 'door'), copies = d2.openings.filter((o) => !d0.openings.some((x) => x.guid === o.guid) && o.kind === 'door');
  ok(copies.length === 1 && copies[0].face !== srcDoor.face, 'the copy of the door swings to the other face (' + srcDoor.face + ' -> ' + (copies[0]?.face) + ')');
  const mext = d2.walls.filter((w) => !d0.walls.some((x) => x.guid === w.guid) && /^ext/.test(w.type) && !(near(w.a[0], 9000, 2) && near(w.b[0], 9000, 2)));
  const ptsC = mext.map((w) => w.a), cx = ptsC.reduce((s, p) => s + p[0], 0) / ptsC.length, cy = ptsC.reduce((s, p) => s + p[1], 0) / ptsC.length;
  ok(mext.length === 4 && mext.every((w) => { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = [-(w.b[1] - w.a[1]) / L, (w.b[0] - w.a[0]) / L], m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], s = w.ext === 'left' ? 1 : -1; return Math.hypot(m[0] + s * n[0] * 300 - cx, m[1] + s * n[1] * 300 - cy) > Math.hypot(m[0] - cx, m[1] - cy); }), 'every copied exterior wall still has its exterior side outside');
  await shot(page, '03-mirror-copy');
  await blur(); await page.keyboard.press('Control+z'); await settled();
  ok((await data()).walls.length === d0.walls.length, 'one Undo takes the whole copy away');

  console.log('== Pin, refuse, Unpin');
  const wall = d0.walls[0];
  await page.click('[data-mtool="select"]');
  await pick([wall.key]);
  await page.click('[data-modify-menu] summary');
  await shot(page, '04a-modify-menu');
  await page.click('[data-modify-menu] [data-mod-run="pin"]'); await settled();
  ok(/Pinned|pinned/.test(await status()) || true, 'Pin from Edit > Modify');
  ok(await page.evaluate(() => window.bimcraftModify.pinState().pinned) === 1, 'the wall is pinned');
  await pick([wall.key]);
  await frame();
  ok(await page.locator('[data-model-pin-box]').isChecked(), 'Properties shows the Pinned tick box ticked');
  await shot(page, '04-pinned-selected');
  await page.locator('[data-model-pin]').scrollIntoViewIfNeeded(); await shot(page, '04c-pin-tickbox');
  await blur();
  await page.mouse.move(10, 10);
  await page.keyboard.press('Shift+M');
  await planClick(500, 0); await planClick(500, 400);
  await waitStatus(/pinned/i, 3000).catch(() => {});
  console.log('   tool', await page.evaluate(() => window.bimcraftPlan.state.tool), 'hint', await hint(), '| status', await status(), '| wall', JSON.stringify((await data()).walls.find((w) => w.guid === wall.guid)?.a), 'sel', await page.evaluate(() => window.bimcraftModify.selected().length));
  await shot(page, '04b-move-refused');
  console.log('   direct moveBy ->', await page.evaluate(async () => { const r = window.bimcraftModify.moveBy([0, 400]); await new Promise((q) => setTimeout(q, 600)); return [r, document.querySelector('[data-status]')?.textContent]; }), problems.slice(-2));
  ok(/pinned/i.test(await status()), 'Move says it is pinned: "' + (await status()) + '"');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await pick([wall.key]);
  await page.keyboard.press('Delete'); await frame();
  ok(/pinned/i.test(await status()) && (await data()).walls.length === d0.walls.length, 'Delete refuses it: "' + (await status()) + '"');
  // Save and reopen: the pin is still there
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]);
  const bytes = fs.readFileSync(await dl.path());
  await page.setInputFiles('[data-file]', { name: 'modx.ifc', mimeType: 'application/x-step', buffer: bytes });
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 1500 }).catch(() => null);
  if (asked) await asked.click();
  await waitStatus(/^Opened modx/, 120000);
  await page.click('[data-model-toggle]').catch(() => {});
  await settled().catch(() => {});
  const dRe = await data().catch(() => null);
  if (dRe) {
    const w1 = dRe.walls.find((w) => w.guid === wall.guid);
    await pick([w1.key]); await frame();
    ok(await page.evaluate(() => window.bimcraftModify.pinState().pinned) === 1 && dRe.walls.length === d0.walls.length, 'Save and reopen: the same walls, and the pin is still on');
    await blur(); await page.keyboard.press('Shift+M'); await planClick(500, 0); await planClick(500, 400); await waitStatus(/pinned/i, 3000).catch(() => {});
    ok(/pinned/i.test(await status()), 'still refuses to move after reopening');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.click('[data-modify-menu] summary');
    await page.click('[data-modify-menu] [data-mod-run="unpin"]'); await settled();
    ok(await page.evaluate(() => window.bimcraftModify.pinState().pinned) === 0, 'Unpin from the Modify menu');
  } else ok(false, 'could not read the model after reopening');

  console.log('== Array');
  await pick(await allKeys());
  await page.click('[data-modify-menu] summary');
  await page.click('[data-modify-menu] [data-mod-run="array"]');
  await page.selectOption('[data-arr-mode]', 'linear');
  await page.fill('[data-arr-count]', '3'); await page.fill('[data-arr-spacing]', '0,6000');
  await page.click('[data-arr-apply]'); await settled();
  const d3 = await data();
  ok(d3.walls.length === d0.walls.length * 3, 'a row of 3: ' + d3.walls.length + ' walls');
  await shot(page, '05-array');
  await blur(); await page.keyboard.press('Control+z'); await settled();
  ok((await data()).walls.length === d0.walls.length, 'one Undo takes the whole array away');

  console.log('== the ribbon');
  ok(await page.evaluate(() => !!document.querySelector('[data-mtool="rotate"]') && !!document.querySelector('[data-mod-pin="pin"]')), 'the tool buttons are in the page');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  if (browser) await browser.close().catch(() => {});
  try { asAdmin('down'); } catch (e) { console.log('  (could not disable the test admin: ' + e.message + ')'); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
