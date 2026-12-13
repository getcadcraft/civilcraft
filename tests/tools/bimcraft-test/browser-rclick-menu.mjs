#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-rclick-menu.mjs — 0.13 FX.767: BimCraft's right-click menu on the model, in the real page, /lab, headless.
 * A wall is drawn; a right-click on it in the plan opens the shell's menu with Move ... Pin and Split (a wall); Move starts the move
 * tool; a right-click on empty space shows Paste, Paste in place, Select all, Fit; a right-click while a wall chain is being drawn
 * ends the chain and shows no menu; a right-button drag opens nothing; a right-click on an element in the 3D view shows the menu;
 * Esc closes it.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-rclick-menu.mjs [--shots <dir>]      run as root (a test admin session)
 * Wrap in:  flock /var/lock/cmp-browser.lock ...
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimrclick'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });   // the anonymous hardware report is throttled per network: not this test's
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const MENU = 'ul.shell-panel-menu[data-bc-rclick]';
const menuKind = () => page.evaluate((s) => document.querySelector(s)?.dataset.bcRclick || null, MENU);
const menuCmds = () => page.$$eval(MENU + ' [role="menuitem"]', (bs) => bs.map((b) => b.dataset.cmd));
const menuTexts = () => page.$$eval(MENU + ' [role="menuitem"]', (bs) => bs.map((b) => b.textContent.trim()));
const tool = () => page.evaluate(() => window.bimcraftPlan.state.tool);
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Right click'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => typeof window.ccWindows?.menu === 'function'), 'the shell\'s menu part (window.ccWindows.menu) is on the page');

  console.log('== A wall to click on');
  await page.click('[data-mtool="wall"]'); await settled();
  await planClick(0, 0); await planClick(5000, 0); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-model-fit]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="select"]'); await settled();
  const nWalls = await page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
  ok(nWalls === 1, 'one wall drawn', nWalls);

  console.log('== Right-click the wall in the plan');
  await planClick(2500, 0, { button: 'right' });
  await page.waitForSelector(MENU, { timeout: 5000 });
  ok(await menuKind() === 'object', 'a menu opens at the pointer on a right-click on the wall');
  const cmds = await menuCmds();
  ok(cmds.join() === 'modify.move,modify.copy,modify.rotate,modify.mirror,modify.align,modify.array,wall.split,edit.delete,edit.duplicate,edit.create-similar,edit.match-props,edit.copy-levels,modify.pin', 'Move, Copy, Rotate, Mirror, Align, Array, Split, Delete, Duplicate, Create similar, Match properties, Copy to levels, Pin (' + cmds.join(', ') + ')');
  const texts = await menuTexts();
  ok(texts[0] === 'Move' && texts.includes('Split wall') && texts.includes('Delete'), 'the labels are the commands\' own (' + texts.join(', ') + ')');
  ok(await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selection.size) === 1, 'the wall under the pointer was picked first');
  const box = await page.$eval(MENU, (u) => { const r = u.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  ok(box.l >= 0 && box.t >= 0 && box.l + box.w <= 1440 && box.t + box.h <= 900, 'the menu is inside the window', box);
  await shot('1-wall-menu');

  console.log('== Pick Move');
  await page.click(MENU + ' [data-cmd="modify.move"]');
  await page.waitForFunction(() => window.bimcraftPlan.state.tool === 'move', null, { timeout: 5000 });
  ok(await tool() === 'move' && !(await page.$(MENU)), 'the move tool started and the menu closed');
  await page.click('[data-mtool="select"]'); await settled();

  console.log('== Right-click empty space');
  await planClick(2500, 6000, { button: 'right' });
  await page.waitForSelector(MENU, { timeout: 5000 });
  ok(await menuKind() === 'empty', 'empty space opens the other menu');
  ok((await menuCmds()).join() === 'edit.paste,edit.paste-in-place,edit.select-all,view.planfit', 'Paste, Paste in place, Select all, Fit (' + (await menuCmds()).join(', ') + ')');
  await shot('2-empty-menu');
  await page.keyboard.press('Escape');
  await page.waitForFunction((s) => !document.querySelector(s), MENU, { timeout: 3000 });
  ok(true, 'Esc closes it');
  await planClick(2500, 6000, { button: 'right' });
  await page.waitForSelector(MENU);
  await page.click(MENU + ' [data-cmd="edit.select-all"]'); await page.waitForTimeout(300);
  ok(!(await page.$(MENU)), 'Select all runs and closes the menu');
  await page.click('[data-mtool="select"]'); await settled();

  console.log('== A right-button drag opens nothing');
  { const [x, y] = await at(2500, 6000); await page.mouse.move(x, y); await page.mouse.down({ button: 'right' }); await page.mouse.move(x + 40, y + 30, { steps: 5 }); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(300); }
  ok(!(await page.$(MENU)), 'no menu after a right-button drag');

  console.log('== Right-click while a wall chain is being drawn');
  await page.click('[data-mtool="wall"]'); await settled();
  await planClick(0, 3000);
  ok(await page.evaluate(() => !!window.bimcraftPlan.state.chain), 'the chain has started');
  await planClick(2000, 3000, { button: 'right' });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => !window.bimcraftPlan.state.chain), 'the right-click ended the chain');
  ok(!(await page.$(MENU)), 'and no menu shows');
  await page.click('[data-mtool="select"]'); await settled();

  console.log('== Right-click in the 3D view');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso')); await page.waitForTimeout(500);
  const spot = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect();
    for (let y = 0.15; y < 0.9; y += 0.05) for (let x = 0.1; x < 0.9; x += 0.05) { const px = r.left + r.width * x, py = r.top + r.height * y; if (v.hitAt(px, py)) return [px, py]; }
    return null;
  });
  ok(!!spot, '3D view: an element to click on', spot);
  if (spot) {
    await page.mouse.move(spot[0], spot[1]);
    await page.mouse.click(spot[0], spot[1], { button: 'right' });
    await page.waitForSelector(MENU, { timeout: 5000 });
    ok(await menuKind() === 'object', 'a right-click on an element in the 3D view shows the menu');
    ok((await menuCmds()).includes('modify.move') && (await menuCmds()).includes('wall.split'), 'with Move and Split (the element is the wall)', await menuCmds());
    await shot('3-menu-3d');
    await page.keyboard.press('Escape');
    await page.waitForFunction((s) => !document.querySelector(s), MENU, { timeout: 3000 });
    ok(true, 'Esc closes it');
  }
  const off = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect(); return [r.left + 6, r.bottom - 6]; });
  await page.mouse.click(off[0], off[1], { button: 'right' });
  await page.waitForSelector(MENU, { timeout: 5000 });
  ok(await menuKind() === 'empty' && (await menuCmds()).includes('view.fit'), '3D view, empty space: Paste, Paste in place, Select all, Fit', await menuCmds());
  await page.keyboard.press('Escape');
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
  await shot('zz-failure').catch(() => {});
}
const real = problems.filter((p) => !(throttled.size && /429/.test(p)));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimrclick'], { encoding: 'utf8' }); } catch (e) { /* none */ }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
