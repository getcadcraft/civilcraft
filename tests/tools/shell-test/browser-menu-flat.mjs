#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-menu-flat.mjs: FX.1326 added separators to the shell's menu part (app-workspace-popout.js openMenu). Every other caller passes a flat
 * list; this proves it still builds the same menu in CadCraft (a different app from BimCraft): the classic layout's toolbar "…" menu has
 * its entries, no separator, arrow keys and Home / End walk them, Esc closes it. Also the part itself: a list with null / '-' entries
 * builds separators that are never first, last or doubled, and arrow keys skip them.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session fx1326m --lab -- tools/shell-test/browser-menu-flat.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(BASE + '/lab/cadcraft?workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('.shell-tb-tear .ws-popout-menu', { timeout: 60000 });
  console.log('== the classic toolbar "…" menu (a flat list)');
  await page.locator('.shell-tb-tear .ws-popout-menu').first().click();
  await page.waitForSelector('ul.shell-panel-menu');
  const flat = await page.$$eval('ul.shell-panel-menu > li', (ls) => ls.map((l) => l.getAttribute('role')));
  ok(flat.length >= 1 && flat.every((r) => r === 'none'), 'every child is a plain item, no separator', flat);
  const n = flat.length;
  ok(await page.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem'), 'the first entry has the focus');
  await page.keyboard.press('End');
  const last = await page.evaluate(() => [...document.querySelectorAll('ul.shell-panel-menu [role=menuitem]')].indexOf(document.activeElement));
  ok(last === n - 1, 'End goes to the last entry', last);
  await page.keyboard.press('ArrowDown');
  ok(await page.evaluate(() => [...document.querySelectorAll('ul.shell-panel-menu [role=menuitem]')].indexOf(document.activeElement)) === 0, 'ArrowDown wraps to the first');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('ul.shell-panel-menu'));
  ok(true, 'Esc closes it');

  console.log('== the part itself, with separators');
  const r = await page.evaluate(async () => {
    const openMenu = window.ccWindows.menu;
    const btn = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'x' }));
    const mk = (n) => [n, 'bi-dot', () => {}];
    const m = openMenu(btn, 'test', [null, mk('A'), null, null, mk('B'), '-', mk('C'), null]);
    const shape = [...m.ul.children].map((l) => (l.getAttribute('role') === 'separator' ? '-' : l.textContent.trim()));
    const seen = [];
    m.ul.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    seen.push(document.activeElement.textContent.trim());
    m.ul.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    seen.push(document.activeElement.textContent.trim());
    m.close(); btn.remove();
    return { shape, seen };
  });
  ok(r.shape.join('|') === 'A|-|B|-|C', 'null and "-" build separators: never first, last or doubled', r.shape);
  ok(r.seen.join() === 'B,C', 'arrow keys skip the separators', r.seen);
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
ok(problems.length === 0, 'no page errors', problems.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
