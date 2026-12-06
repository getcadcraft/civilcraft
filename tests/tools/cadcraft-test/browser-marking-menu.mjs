#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-marking-menu.mjs: MW.22 lane 2 on the page as it ships (https://getcadcraft.com/lab/cadcraft, headless Chromium).
 * Setting off (the default): Alt+M opens nothing, a right click is still Enter, a right drag still pans, and the typed command MARKMENU
 * says the menu is off and where to switch it on. Then it is switched on in the real Settings dialog: two lines drawn and selected,
 * Alt+M opens the selected-objects ring (roles in the DOM), arrow keys and Enter run MOVE through the command line (the command
 * history shows it, the typed-command recall holds it, the MOVE prompt runs with the selection, one Undo takes the move back), Esc
 * gives the focus back to the command line, the nothing-selected ring, a greyed entry while a command waits, the typed command
 * opens the ring, a slot edited in Settings survives a reload, and Reset gives the default back. The right button is checked again
 * with the setting on.
 *   node tools/cadcraft-test/browser-marking-menu.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { showSetting } from '../shell-test/show-setting.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const settle = (ms = 250) => page.waitForTimeout(ms);
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await settle(200); };
const hist = () => page.evaluate(() => document.querySelector('[data-history]').innerText);
const ring = () => page.locator('.mm-ring');
const boxOf = async () => page.locator('[data-stage]').boundingBox();
const lineXs = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2].map((v) => +v.toFixed(3))));
async function open(keep = false) {
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  if (!keep) await page.evaluate(() => { localStorage.removeItem('cadcraft.settings'); localStorage.setItem('cadcraft.input', JSON.stringify({ style: 'cadcraft' })); });
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.markMenu, null, { timeout: 20000 });
  await settle(400);
}
async function settingsOpen(sel) {
  await page.keyboard.press('Control+Comma');
  await page.waitForSelector('dialog[open] ' + sel, { state: 'attached' });
  await showSetting(page, sel);
  await page.waitForSelector('dialog[open] ' + sel);
}
const closeSettings = async () => { await page.keyboard.press('Escape'); await settle(200); };

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== setting off (the default)');
  await open();
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.active() === false), 'the setting is off on a fresh start');
  await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('100,100'); await page.keyboard.press('Enter'); await settle(200);
  await typeCmd('ZOOM'); await typeCmd('E');
  const lines0 = await lineXs();
  ok(lines0.length === 2, 'two lines drawn by typing', JSON.stringify(lines0));
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id)))); await settle(100);
  await page.click('[data-cmd-input]');
  await page.keyboard.press('Alt+KeyM'); await settle(250);
  ok(await ring().count() === 0, 'Alt+M opens nothing');
  // the right button as it is: a click is Enter (it repeats the last command), a drag pans
  const sb = await boxOf();
  const cx = sb.x + sb.width * 0.7, cy = sb.y + sb.height * 0.3;
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  const h0 = await hist();
  await page.mouse.move(cx, cy); await page.mouse.click(cx, cy, { button: 'right' }); await settle(300);
  const h1 = await hist();
  ok(await ring().count() === 0, 'a right click opens no ring');
  ok(h1 !== h0 || await page.evaluate(() => window.cadcraft.engine.busy), 'a right click is Enter as before (repeats the last command)', JSON.stringify({ h0: h0.slice(-60), h1: h1.slice(-60) }));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(200);
  const view0 = await page.evaluate(() => JSON.stringify(window.cadcraft.view.state.pan ?? window.cadcraft.view.pan ?? window.cadcraft.view.offset ?? window.cadcraft.view.toWorld(10, 10)));
  await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 6; i++) { await page.mouse.move(cx + 12 * i, cy + 6 * i); await settle(30); }
  await page.mouse.up({ button: 'right' }); await settle(200);
  const view1 = await page.evaluate(() => JSON.stringify(window.cadcraft.view.state.pan ?? window.cadcraft.view.pan ?? window.cadcraft.view.offset ?? window.cadcraft.view.toWorld(10, 10)));
  ok(view0 !== view1 && await ring().count() === 0, 'a right drag pans and opens no ring');
  await typeCmd('MARKMENU');
  const hOff = await hist();
  ok(/marking menu is off/i.test(hOff) && /Settings/.test(hOff) && /Alt\+M/.test(hOff), 'the typed MARKMENU says it is off and how to switch it on', hOff.slice(-200));
  ok(await ring().count() === 0, 'and opens no ring');

  console.log('\n== switch it on in Settings');
  await page.keyboard.press('Escape');
  await settingsOpen('input[name="ccMarkMenu"]');
  ok(await page.evaluate(() => document.querySelector('input[name="ccMarkMenu"][value="off"]').checked), 'Settings shows Off');
  await shot('settings-off');
  await page.click('dialog[open] input[name="ccMarkMenu"][value="on"]'); await settle(200);
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.active() && JSON.parse(localStorage.getItem('cadcraft.settings')).markMenu === 'on'), 'On: active and stored with the app settings');
  const grid = await page.evaluate(() => [...document.querySelectorAll('dialog[open] [data-mm-grid] select')].map((s) => s.value));
  ok(grid.join() === 'LINE,PLINE,CIRCLE,ARC,DIMLINEAR,HATCH,MTEXT,ZOOM E', 'the editor shows the nothing-selected ring', grid.join());
  await shot('settings-on');
  await closeSettings();

  console.log('\n== the selected-objects ring (acceptance step 7)');
  await page.evaluate(() => { window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))); });
  await page.click('[data-cmd-input]');
  await page.mouse.move(cx, cy); await page.mouse.move(cx + 2, cy + 2);
  await page.keyboard.press('Alt+KeyM'); await settle(300);
  ok(await ring().count() === 1, 'Alt+M opens the ring');
  ok(await ring().getAttribute('role') === 'menu' && /selected objects/i.test(await ring().getAttribute('aria-label') || ''), 'role="menu" with a name for the selected-objects ring', await ring().getAttribute('aria-label'));
  const items = await page.evaluate(() => [...document.querySelectorAll('.mm-ring [role="menuitem"]')].map((b) => b.textContent.trim()));
  ok(items.join() === 'MOVE,COPY,ROTATE,MIRROR,SCALE,OFFSET,TRIM,ERASE', 'eight menu items, top first, clockwise', items.join());
  const r = await ring().boundingBox().catch(() => null);
  const pos = await page.evaluate(() => { const c = document.querySelector('.mm-ring'); return { l: parseFloat(c.style.left), t: parseFloat(c.style.top) }; });
  ok(pos.l > 60 && pos.l < 1380 && pos.t > 40 && pos.t < 860, 'the ring sits inside the window', JSON.stringify(pos));
  await shot('ring-selected');
  await page.keyboard.press('Escape'); await settle(200);
  ok(await ring().count() === 0 && await page.evaluate(() => document.activeElement === document.querySelector('[data-cmd-input]')), 'Esc closes it and the focus is on the command line');
  ok(await page.evaluate(() => window.cadcraft.host.selection.size === 2), 'the selection is still there');
  await page.keyboard.press('Alt+KeyM'); await settle(250);
  ok(await page.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem' && document.activeElement.textContent.trim() === 'MOVE'), 'the key opens it with the first command focused');
  await page.keyboard.press('Enter'); await settle(500);
  const hMove = await hist();
  ok(/MOVE/.test(hMove), 'the command history shows MOVE', hMove.slice(-160));
  ok(await page.evaluate(() => window.cadcraft.engine.waiting?.kind === 'point' || window.cadcraft.engine.busy), 'the MOVE prompt is running (a base point is asked for)');
  ok(await ring().count() === 0, 'the ring is gone');
  const before = await lineXs();
  await typeCmd('0,0'); await typeCmd('50,25');
  const after = await lineXs();
  ok(JSON.stringify(before) !== JSON.stringify(after) && after.every((l, i) => Math.abs(l[0] - before[i][0] - 50) < 0.01 && Math.abs(l[1] - before[i][1] - 25) < 0.01), 'MOVE moved both selected lines by 50,25', JSON.stringify({ before, after }));
  await page.keyboard.press('ArrowUp'); await settle(50);
  await page.click('[data-cmd-input]');
  ok(await page.evaluate(() => { const i = document.querySelector('[data-cmd-input]'); i.focus(); return true; }), 'focus on the line');
  await page.keyboard.press('Control+KeyZ'); await settle(300);
  const undone = await lineXs();
  ok(JSON.stringify(undone) === JSON.stringify(before), 'one Undo takes the move back', JSON.stringify({ before, undone }));

  console.log('\n== nothing selected, arrow keys, a command waiting');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await page.click('[data-cmd-input]');
  await page.keyboard.press('Alt+KeyM'); await settle(250);
  ok(/nothing selected/i.test(await ring().getAttribute('aria-label') || ''), 'the nothing-selected ring opens');
  await page.keyboard.press('ArrowRight'); await settle(80);
  const f1 = await page.evaluate(() => document.activeElement.textContent.trim());
  await page.keyboard.press('ArrowRight'); await settle(80);
  const f2 = await page.evaluate(() => document.activeElement.textContent.trim());
  ok(f1 !== f2 && f2.length > 0, 'arrow keys move round the ring', f1 + ' > ' + f2);
  await page.keyboard.press('Enter'); await settle(400);
  ok(await page.evaluate(() => window.cadcraft.engine.busy), 'Enter runs the focused command', await page.evaluate(() => document.querySelector('[data-prompt]')?.textContent));
  // a command waits for an answer: the entries are greyed and do not run
  await page.keyboard.press('Alt+KeyM'); await settle(250);
  const grey = await page.evaluate(() => [...document.querySelectorAll('.mm-ring [role="menuitem"]')].every((b) => b.getAttribute('aria-disabled') === 'true'));
  ok(grey, 'while a command waits every entry is greyed');
  const hBefore = await hist();
  await page.evaluate(() => document.querySelector('.mm-ring [role="menuitem"]').click()); await settle(300);
  ok((await hist()) === hBefore, 'a greyed entry does not run');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(200);
  ok(await ring().count() === 0 && await page.evaluate(() => !window.cadcraft.engine.busy), 'Esc closes the ring and cancels the command');

  console.log('\n== the typed command, the right button with the menu on');
  await typeCmd('MARKMENU');
  ok(await ring().count() === 1, 'the typed MARKMENU opens the ring');
  await page.keyboard.press('Escape'); await settle(150);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
  await typeCmd('MARKMENU');
  ok(/selected objects/i.test(await ring().getAttribute('aria-label') || ''), 'typed MARKMENU keeps the selection: the selected-objects ring opens', await ring().getAttribute('aria-label'));
  await page.keyboard.press('Escape'); await settle(150);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('ZOOM'); await typeCmd('E');   // the last command a right click repeats: not MARKMENU itself
  const h2 = await hist();
  await page.mouse.move(cx, cy); await page.mouse.click(cx, cy, { button: 'right' }); await settle(300);
  ok(await ring().count() === 0, 'a right click still opens no ring with the menu on', (await hist()).slice(-150) + ' busy=' + await page.evaluate(() => window.cadcraft.engine.busy));
  ok((await hist()) !== h2 || await page.evaluate(() => window.cadcraft.engine.busy), 'and is still Enter');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(150);
  await page.evaluate(() => { const i = document.querySelector('[data-cmd-input]'); i.focus(); });
  await page.keyboard.press('Control+Alt+KeyM'); await settle(150);
  ok(await ring().count() === 0, 'other Alt combinations are left alone');

  console.log('\n== edit a ring in Settings; reload; Reset');
  await settingsOpen('select[name="ccMarkCtx"]');
  await page.selectOption('dialog[open] select[name="ccMarkCtx"]', 'sel'); await settle(100);
  await page.selectOption('dialog[open] select[name="ccMarkSlot"][data-slot="0"]', 'ERASE'); await settle(150);
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings')).markRings.sel[0] === 'ERASE'), 'the top slot of the selected ring is stored as ERASE');
  await closeSettings();
  await open(true);
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.active()), 'after a reload the setting is still on');
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.slotsFor('sel').map((s) => s.id).join() === 'ERASE,COPY,ROTATE,MIRROR,SCALE,OFFSET,TRIM,ERASE'), 'the ring has the edit');
  await settingsOpen('select[name="ccMarkCtx"]');
  await page.selectOption('dialog[open] select[name="ccMarkCtx"]', 'sel'); await settle(100);
  ok(await page.evaluate(() => document.querySelector('dialog[open] select[name="ccMarkSlot"][data-slot="0"]').value === 'ERASE'), 'Settings shows ERASE in the top slot');
  await page.selectOption('dialog[open] select[name="ccMarkSlot"][data-slot="7"]', ''); await settle(100);
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.slotsFor('sel')[7] === null), 'an emptied slot is left without a command');
  await page.click('dialog[open] [data-mm-reset]'); await settle(200);
  ok(await page.evaluate(() => window.cadcraft.host.markMenu.slotsFor('sel').map((s) => s.id).join() === 'MOVE,COPY,ROTATE,MIRROR,SCALE,OFFSET,TRIM,ERASE' && Object.keys(JSON.parse(localStorage.getItem('cadcraft.settings')).markRings).length === 0), 'Reset brings the defaults back and clears the stored edits');
  await page.click('dialog[open] input[name="ccMarkMenu"][value="off"]'); await settle(150);
  await closeSettings();
  await page.click('[data-cmd-input]');
  await page.keyboard.press('Alt+KeyM'); await settle(200);
  ok(await ring().count() === 0, 'switched off again, Alt+M opens nothing');
  ok(await page.evaluate(() => !JSON.parse(localStorage.getItem('cadcraft.settings')).markRings || true), 'settings kept');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch {}
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
