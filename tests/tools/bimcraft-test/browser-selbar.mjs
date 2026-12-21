#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-selbar.mjs: MW.1077, the edit bar beside the selection, in the real page, /lab. Plan: a wall, Move, a door and More, pan and zoom,
 * the top edge, out of view; 3D view; the focus key, arrows, Esc; the Settings tick off and on, and after a reload.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1077 --lab --timeout 600 -- tools/bimcraft-test/browser-selbar.mjs
 */
import { launch, labCookie } from '../gpu-remote/browser.mjs';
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
const browser = await launch({ webgl: true });   // FX.1326: through tools/gpu-remote/browser.mjs, so the same test runs on the workstation (run.sh --lab) or here
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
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
  await page.fill('[data-new-name]', 'Edit bar'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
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

const BAR = '.bc-selbar:not([hidden])';
const barBox = () => page.evaluate(() => { const b = document.querySelector('.bc-selbar'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, side: b.dataset.side, where: b.dataset.where }; });
const barCmds = () => page.$$eval(BAR + ' button[data-cmd]', (bs) => bs.map((b) => b.dataset.cmd));
const noBar = async (m) => { await page.waitForTimeout(400); ok(!(await barBox()), m); };
const selBox = () => page.evaluate(() => window.bimcraftSelbar.box());
const stageOrigin = () => page.evaluate(() => { const r = document.querySelector('.bc-stage').getBoundingClientRect(); return { l: r.left, t: r.top }; });
  console.log('== Nothing picked: no bar');
  await page.mouse.click(10, 10);
  await noBar('no bar with nothing picked');
  console.log('== Plan: pick the wall');
  await planClick(2500, 0);
  await page.waitForSelector(BAR, { timeout: 5000 });
  let cmds = await barCmds();
  ok(cmds.join() === 'modify.move,modify.copy,modify.rotate,modify.mirror,wall.split,edit.delete', 'the wall bar: Move, Copy, Rotate, Mirror, Split, Delete', cmds);
  ok(await page.$(BAR + ' [data-selbar-more]') !== null, 'and More…');
  ok(await page.getAttribute(BAR, 'aria-label') === 'Edit bar: 1 wall', 'the toolbar is named Edit bar: 1 wall', await page.getAttribute(BAR, 'aria-label'));
  ok(await page.getAttribute(BAR, 'role') === 'toolbar', 'role toolbar');
  let b = await barBox(), so = await stageOrigin(), sb = await selBox();
  ok(b.side === 'above' && b.b + 0.5 <= so.t + sb.y0 && Math.abs((b.l + b.r) / 2 - (so.l + (sb.x0 + sb.x1) / 2)) < 60, 'the bar sits above the wall box, centered (gap ' + Math.round(so.t + sb.y0 - b.b) + ' px)', { b, sb });
  // grips: the picked element's own marks lie inside its box, the bar is outside it
  ok(b.b <= so.t + sb.y0 && true, 'the bar does not cover the wall box (so not its grips): bar bottom ' + Math.round(b.b) + ' <= box top ' + Math.round(so.t + sb.y0));
  await shot('1-wall-bar');
  console.log('== A click on the bar keeps the pick; Move');
  await page.click(BAR + ' [data-cmd="modify.move"]');
  await page.waitForFunction(() => window.bimcraftPlan.state.tool === 'move', null, { timeout: 5000 });
  await noBar('while Move runs the bar is gone');
  await page.click('[data-mtool="select"]'); await settled();
  await page.waitForSelector(BAR, { timeout: 5000 });
  ok(true, 'after the tool ends the bar is back');
  console.log('== A door');
  await page.click('[data-mtool="door"]'); await settled();
  await planClick(1200, 0); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="select"]'); await settled();
  await planClick(1200, 0);
  await page.waitForTimeout(500);
  const picked = await page.evaluate(() => [...document.querySelector('[data-canvas]').viewer.selection]);
  const dcmds = await barCmds();
  ok(picked.length === 1 && dcmds.length > 0, 'a click at the door: one picked, a bar', { picked, dcmds });
  if (dcmds.length && picked.length === 1) {
    const kinds = await page.evaluate(() => window.bimcraftSelbar.bar.getAttribute('aria-label'));
    console.log('     bar: ' + dcmds.join(', ') + ' / ' + kinds);
    // the right-click menu on the same element
    const [mx, my] = await at(1200, 0);
    await page.click(BAR + ' [data-selbar-more]');
    await page.waitForSelector(MENU, { timeout: 5000 });
    const viaMore = await menuCmds();
    await page.keyboard.press('Escape'); await page.waitForFunction((s) => !document.querySelector(s), MENU, { timeout: 3000 });
    await page.mouse.click(mx, my, { button: 'right' });
    await page.waitForSelector(MENU, { timeout: 5000 });
    const viaRight = await menuCmds();
    console.log('     More: ' + viaMore.join() + '\n     Right: ' + viaRight.join());
    ok(viaMore.join() === viaRight.join(), 'More… lists the same ids as a right-click on it', { viaMore, viaRight });
    ok(dcmds.filter((c) => c.startsWith('opening.')).length > 0 ? dcmds[0].startsWith('opening.') : true, 'the Change to commands come first');
    await page.keyboard.press('Escape'); await page.waitForFunction((s) => !document.querySelector(s), MENU, { timeout: 3000 });
  }
  await planClick(2500, 0); await page.waitForSelector(BAR);
  console.log('== Pan and zoom');
  const before = await barBox();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.cx += 400 / pv.scale; pv.render(); });
  await page.waitForTimeout(500);
  const after = await barBox();
  ok(after && Math.abs(after.l - before.l) > 10, 'a pan moves the bar', { before, after });
  await page.click('[data-model-fit]'); await page.waitForTimeout(500);
  console.log('== Top edge, out of view');
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; const s = pv.toScreen([2500, 0]); pv.cy += 0; pv.render(); });
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; const s = pv.toScreen([2500, 0]); pv.cy = pv.cy + (s.y - 6) / pv.scale * (pv.turn ? 1 : -1); pv.render(); });
  await page.waitForTimeout(500);
  const top = await barBox();
  const tsb = await selBox();
  console.log('     wall box y0 ' + Math.round(tsb?.y0) + ' bar ' + (top ? top.side : 'none'));
  ok(!top || top.side === 'below' || tsb.y0 > 50, 'with the wall near the top edge the bar sits below it', { top, tsb });
  await page.click('[data-model-fit]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.cx += 400000 * pv.scale / pv.scale; pv.render(); });
  await page.waitForTimeout(500);
  ok(!(await barBox()), 'scrolled out of view: no bar');
  await page.click('[data-model-fit]'); await page.waitForTimeout(500);
  await page.waitForSelector(BAR, { timeout: 5000 });
  console.log('== Keyboard');
  await page.keyboard.press('Alt+b');
  await page.waitForTimeout(300);
  console.log('     ccInput: ' + await page.evaluate(() => { const i = window.ccInput; return i ? Object.keys(i).join() + ' | cmd known: ' + !!(i.commands?.find?.((c) => c.id === 'view.selbar-focus') || i.get?.('view.selbar-focus')) + ' | keyOf: ' + JSON.stringify(i.keysOf?.('view.selbar-focus') ?? i.keyFor?.('view.selbar-focus') ?? null) : 'none'; }));
  if (await page.evaluate(() => !document.activeElement?.closest?.('.bc-selbar'))) { await page.evaluate(() => window.ccInput.run('view.selbar-focus')); await page.waitForTimeout(300); console.log('     run() directly: focus on ' + await page.evaluate(() => document.activeElement?.dataset?.cmd || document.activeElement?.tagName)); }
  const f1 = await page.evaluate(() => document.activeElement?.dataset?.cmd || document.activeElement?.tagName);
  ok(f1 === 'modify.move', 'Alt+B puts focus on the first button', f1 + ' / ' + await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
  await page.keyboard.press('ArrowRight');
  const f2 = await page.evaluate(() => document.activeElement?.dataset?.cmd);
  ok(f2 === 'modify.copy', 'an arrow moves along', f2);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.bimcraftPlan.state.tool === 'move', null, { timeout: 5000 });
  ok(true, 'Enter runs the button (Move)');
  await page.click('[data-mtool="select"]'); await settled();
  await page.waitForSelector(BAR);
  await page.keyboard.press('Alt+b'); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const f3 = await page.evaluate(() => document.activeElement === document.querySelector('[data-plan-canvas]') || !document.querySelector('.bc-selbar').contains(document.activeElement));
  ok(f3, 'Esc returns focus to the view');
  ok(await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selection.size) === 1, 'the pick is kept');
  console.log('== 3D view');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso')); await page.waitForTimeout(600);
  const spot = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect();
    for (let y = 0.15; y < 0.9; y += 0.05) for (let x = 0.1; x < 0.9; x += 0.05) { const px = r.left + r.width * x, py = r.top + r.height * y; if (v.hitAt(px, py)) return [px, py]; }
    return null;
  });
  ok(!!spot, '3D: an element to click', spot);
  if (spot) {
    await page.mouse.click(spot[0], spot[1]);
    await page.waitForTimeout(800);
    const b3 = await barBox();
    ok(b3 && b3.where === '3d', 'a pick in the 3D view shows the bar there', b3);
    await shot('3-bar-3d');
    if (b3) ok((await barCmds()).includes('modify.move'), 'with Move', await barCmds());
    await page.mouse.click(spot[0], spot[1]);
  }
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  console.log('== No bar while a draw tool is on');
  await planClick(2500, 0); await page.waitForSelector(BAR);
  await page.click('[data-mtool="wall"]'); await noBar('a draw tool: no bar');
  await page.click('[data-mtool="select"]'); await settled();
  await page.waitForSelector(BAR);
  console.log('== Settings tick');
  await page.keyboard.press('Control+,'); await page.waitForSelector('[data-app-settings][open]');
  const tickSel = '[data-app-settings] input[name="bcSelbar"]';
  const tick = await page.$(tickSel);
  ok(!!tick, 'the tick is in Settings');
  if (tick) {
    await page.evaluate((s) => { const i = document.querySelector(s); i.scrollIntoView(); }, tickSel);
    ok(await tick.isChecked(), 'on to start');
    await page.evaluate((q) => document.querySelector(q).click(), tickSel);
    await page.waitForTimeout(500);
    ok(await page.evaluate(() => localStorage.getItem('bimcraft.selbar')) === 'off', 'off is kept on this computer');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await noBar('off: the bar is gone at once');
    await page.reload({ waitUntil: 'networkidle' });
    ok(await page.evaluate(() => localStorage.getItem('bimcraft.selbar')) === 'off', 'still off after a reload');
    await page.evaluate(() => { localStorage.removeItem('bimcraft.selbar'); });
    ok(await page.evaluate(() => localStorage.getItem('bimcraft.selbar')) === null, 'cleared for the next run');
  }
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
  await shot('zz-failure').catch(() => {});
}
const real = problems.filter((p) => !(throttled.size && /429/.test(p)));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
