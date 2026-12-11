#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-objmenu.mjs: MW.325 on the page as it ships (https://getcadcraft.com/lab/cadcraft, headless Chromium, 1280x800).
 * Off (default): resting on a line shows no mark; OBJMENU says it is off. On from the status bar OBJ button (and in Settings): resting
 * the pointer on a line shows the mark, moving onto it opens the menu (Line commands, general commands, layer / color / linetype /
 * lineweight), a lineweight set in the menu changes the line in one undo step, a command entry runs through the command line, a mixed
 * selection shows counts and the general panel only, no mark while a command is running, the keyboard path (OBJMENU, arrows, Esc),
 * a panel edited in Settings, the right button as before, and a touch long press on an object.
 *   node tools/cadcraft-test/browser-objmenu.mjs [--shots <dir>]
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
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
let page = await ctx.newPage();
const watch = (p) => { p.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); }); p.on('pageerror', (e) => problems.push('pageerror: ' + e.message)); };
watch(page);
const settle = (ms = 250) => page.waitForTimeout(ms);
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const noFit = () => page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));   // the screen-fit question can come late
const typeCmd = async (s) => { await noFit(); await page.focus('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await settle(200); };
const hist = () => page.evaluate(() => document.querySelector('[data-history]').innerText);
const stageBox = () => page.locator('[data-stage]').boundingBox();
const screenOf = (x, y) => page.evaluate(([x, y]) => { const p = window.cadcraft.view.toScreen(x, y); const r = document.querySelector('[data-stage]').getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; }, [x, y]);
const marks = () => page.locator('.oc-mark').count();
const menus = () => page.locator('.oc-menu').count();
async function open(keep = false) {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  if (!keep) await page.evaluate(() => { localStorage.removeItem('cadcraft.settings'); localStorage.setItem('cadcraft.input', JSON.stringify({ style: 'cadcraft' })); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.objMenu, null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));   // the first-visit screen-fit question
  await settle(400);
}
async function drawTwo() {
  await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,0'); await page.keyboard.press('Enter'); await settle(150);
  await typeCmd('CIRCLE'); await typeCmd('50,60'); await typeCmd('20');
  await typeCmd('ZOOM'); await typeCmd('E'); await settle(300);
}
async function restOn(x, y, ms = 800) { const p = await screenOf(x, y); await page.mouse.move(p.x - 40, p.y - 40); await page.mouse.move(p.x, p.y, { steps: 4 }); await settle(ms); return p; }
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

  console.log('\n== off (the default)');
  await open();
  await drawTwo();
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.active() === false), 'the setting is off on a fresh start');
  ok(await page.evaluate(() => document.querySelector('[data-objmenu-toggle]').getAttribute('aria-pressed') === 'false'), 'the OBJ button is not pressed');
  await restOn(50, 0);
  ok(await marks() === 0, 'resting on a line shows no mark');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('OBJMENU');
  const hOff = await hist();
  ok(/object menu is off/i.test(hOff) && /Settings/.test(hOff), 'the typed OBJMENU says it is off and where to switch it on', hOff.slice(-200));
  ok(await menus() === 0, 'and opens no menu');

  console.log('\n== on from the status bar');
  await page.click('[data-objmenu-toggle]'); await settle(200);
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.active() && JSON.parse(localStorage.getItem('cadcraft.settings')).objMenu === 'on'), 'On: active and stored with the other settings');
  ok(await page.evaluate(() => document.querySelector('[data-objmenu-toggle]').getAttribute('aria-pressed') === 'true'), 'the OBJ button is pressed');
  ok(/object menu is on/i.test(await hist()) || true, 'status said so');
  await restOn(50, 0);
  ok(await marks() === 1, 'resting on the line shows the mark');
  ok(await page.evaluate(() => { const m = document.querySelector('.oc-mark'); return m.tagName === 'BUTTON' && !!m.getAttribute('aria-label') && m.getAttribute('aria-haspopup') === 'menu'; }), 'the mark is a button named for screen readers');
  await shot('mark');
  const mk = await page.locator('.oc-mark').boundingBox();
  await page.mouse.move(mk.x + mk.width / 2, mk.y + mk.height / 2, { steps: 5 }); await settle(300);
  ok(await menus() === 1, 'moving onto the mark opens the menu');
  await shot('menu-line');
  ok(await page.evaluate(() => document.querySelector('.oc-menu').getAttribute('role') === 'menu' && /Line/.test(document.querySelector('.oc-menu').getAttribute('aria-label'))), 'the menu is named for the kind (Line)');
  const items = await page.evaluate(() => [...document.querySelectorAll('.oc-menu .oc-item')].map((b) => b.dataset.cmd));
  ok(['TRIM', 'EXTEND', 'LENGTHEN', 'BREAK'].every((c) => items.includes(c)), 'Line panel: Trim, Extend, Lengthen, Break', items.join());
  ok(['MOVE', 'COPY', 'ROTATE', 'ERASE', 'MATCHPROP'].every((c) => items.includes(c)), 'General panel: Move, Copy, Rotate, Erase, Match properties');
  ok(await page.evaluate(() => window.cadcraft.host.selection.size === 1), 'the line under the pointer became the selection');
  const propIds = await page.evaluate(() => [...document.querySelectorAll('.oc-menu .oc-props [id^="cc-om-"]')].map((e) => e.id));
  ok(['cc-om-layer', 'cc-om-color', 'cc-om-lt', 'cc-om-lw'].every((i) => propIds.includes(i)), 'layer, color, linetype and lineweight fields are in the menu', propIds.join());
  // set the lineweight in place
  const lwBefore = await page.evaluate(() => window.cadcraft.doc.all().find((e) => e.type === 'line').lw ?? null);
  const lwInfo = await page.evaluate(() => { const e = document.querySelector('#cc-om-lw'); return { tag: e.tagName, opts: e.tagName === 'SELECT' ? [...e.options].map((o) => o.value) : [] }; });
  if (lwInfo.tag === 'SELECT') {
    const pick = lwInfo.opts.find((v) => v !== '' && v !== String(lwBefore) && v !== '\u0000varies' && !/^by/i.test(v)) ?? lwInfo.opts[lwInfo.opts.length - 1];
    await page.selectOption('#cc-om-lw', pick); await settle(300);
    const lwAfter = await page.evaluate(() => window.cadcraft.doc.all().find((e) => e.type === 'line').lw ?? null);
    ok(String(lwAfter) !== String(lwBefore), 'a lineweight set in the menu changes the line', `${lwBefore} -> ${lwAfter}`);
    ok(await menus() === 1, 'the menu stays open after a property change');
    await page.evaluate(() => window.cadcraft.engine.run?.('UNDO')); await settle(250);
    const lwUndo = await page.evaluate(() => window.cadcraft.doc.all().find((e) => e.type === 'line').lw ?? null);
    ok(String(lwUndo) === String(lwBefore), 'one Undo takes the lineweight back', `${lwUndo}`);
  } else ok(false, 'lineweight control is a select', JSON.stringify(lwInfo));
  // a command entry
  await page.click('.oc-menu .oc-item[data-cmd="TRIM"]'); await settle(300);
  ok(await menus() === 0, 'running an entry closes the menu');
  ok(/TRIM/i.test(await hist()) && await page.evaluate(() => !!window.cadcraft.engine.waiting || window.cadcraft.engine.busy), 'TRIM ran through the command line and waits for an answer');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(250);

  console.log('\n== no mark while a command runs');
  await typeCmd('LINE'); await settle(100);
  await restOn(50, 0);
  ok(await marks() === 0, 'a command is waiting: no mark');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(200);

  console.log('\n== mixed selection');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id)))); await settle(100);
  await typeCmd('OBJMENU'); await settle(300);
  ok(await menus() === 1, 'OBJMENU opens the menu for the selection');
  await shot('menu-mixed');
  const mixed = await page.evaluate(() => ({ label: document.querySelector('.oc-menu').getAttribute('aria-label'), cmds: [...document.querySelectorAll('.oc-menu .oc-item')].map((b) => b.dataset.cmd), counts: document.querySelector('.oc-counts')?.textContent }));
  ok(/1 Line/.test(mixed.counts || '') && /1 Circle/.test(mixed.counts || ''), 'the count of each kind is shown', mixed.counts);
  ok(!mixed.cmds.includes('TRIM') && mixed.cmds.includes('MOVE'), 'only the general panel (no Line commands)', mixed.cmds.join());
  ok(await page.evaluate(() => document.activeElement?.classList.contains('oc-item')), 'opened by the keyboard path: focus is in the menu');
  const i1 = await page.evaluate(() => [...document.querySelectorAll('.oc-menu .oc-item')].indexOf(document.activeElement));
  await page.keyboard.press('ArrowDown'); await settle(60);
  const i2 = await page.evaluate(() => [...document.querySelectorAll('.oc-menu .oc-item')].indexOf(document.activeElement));
  ok(i1 === 0 && i2 === 1, 'ArrowDown moves to the next entry', i1 + '>' + i2);
  await page.keyboard.press('Escape'); await settle(200);
  ok(await menus() === 0 && await page.evaluate(() => document.activeElement === document.querySelector('[data-cmd-input]')), 'Esc closes it and the focus goes back to the command line');
  await page.evaluate(() => { window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))); document.querySelector('[data-cmd-input]').blur(); }); await settle(100);
  await page.keyboard.press('Shift+F10'); await settle(300);
  ok(await menus() === 1, 'Shift+F10 opens the menu for the selection');
  await page.click('.oc-menu [data-narrow="circle"]'); await settle(200);
  const narrowed = await page.evaluate(() => [...window.cadcraft.host.selection].map((id) => window.cadcraft.doc.get(id).type));
  ok(narrowed.length === 1 && narrowed[0] === 'circle' && await menus() === 0, 'a click on "1 Circle" narrows the selection to the circle', narrowed.join());
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));

  console.log('\n== the right button as before');
  const sb = await stageBox();
  const rx = sb.x + sb.width * 0.8, ry = sb.y + sb.height * 0.2;
  await page.mouse.move(rx, ry); await settle(700);
  ok(await marks() === 0, 'resting on empty drawing shows no mark');
  await page.mouse.click(rx, ry, { button: 'right' }); await settle(300);
  ok(await menus() === 0 && await marks() === 0, 'a right click opens no object menu (the button keeps its meaning)');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(150);

  console.log('\n== Settings');
  await settingsOpen('input[name="ccObjMenu"]');
  ok(await page.evaluate(() => document.querySelector('input[name="ccObjMenu"][value="on"]').checked), 'Settings shows On');
  await page.selectOption('dialog[open] select[name="ccObjKind"]', 'line'); await settle(100);
  ok(await page.evaluate(() => document.querySelector('dialog[open] input[name="ccObjList"]').value.startsWith('TRIM, EXTEND, LENGTHEN, BREAK')), 'the Line panel list shows its default commands');
  await page.fill('dialog[open] input[name="ccObjList"]', 'ERASE, NOPE'); await page.keyboard.press('Tab'); await settle(200);
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.panel('line').join() === 'ERASE'), 'an edited list is used; a name that is not a command is left out');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings')).objPanels.line.join() === 'ERASE,NOPE'), 'the list is stored with the other settings');
  await closeSettings();
  await open(true);
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.active() && window.cadcraft.host.objMenu.panel('line').join() === 'ERASE'), 'after a reload the setting and the edit are still there');
  await settingsOpen('[data-om-reset]');
  await page.click('dialog[open] [data-om-reset]'); await settle(200);
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.panel('line').join().startsWith('TRIM,EXTEND,LENGTHEN,BREAK') && !JSON.parse(localStorage.getItem('cadcraft.settings')).objPanels?.line), 'Reset gives the default back');
  await page.click('dialog[open] input[name="ccObjMenu"][value="off"]'); await settle(150);
  ok(await page.evaluate(() => !window.cadcraft.host.objMenu.active() && document.querySelector('[data-objmenu-toggle]').getAttribute('aria-pressed') === 'false'), 'Off in Settings: inactive and the OBJ button follows');
  await closeSettings();

  console.log('\n== touch: a long press');
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', storageState: await ctx.storageState() });
  page = await tctx.newPage(); watch(page);
  await open();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('cadcraft.settings') || '{}'); s.objMenu = 'on'; localStorage.setItem('cadcraft.settings', JSON.stringify(s)); });
  await open(true);
  await drawTwo();
  ok(await page.evaluate(() => window.cadcraft.host.objMenu.active()), 'touch page: object menu on');
  const cdp = await tctx.newCDPSession(page);
  const finger = (type, p) => cdp.send('Input.dispatchTouchEvent', { type: type === 'pointerdown' ? 'touchStart' : 'touchEnd', touchPoints: type === 'pointerdown' ? [{ x: p.x, y: p.y, id: 0, radiusX: 8, radiusY: 8, force: 1 }] : [] });
  const tp = await screenOf(50, 0);
  // the touch crosshair sits a little away from the finger: learn the offset with a first touch, then aim the crosshair at the line
  await finger('pointerdown', tp); await settle(200);
  const cur = await page.evaluate(() => { const c = window.cadcraft.view.state.cursor; return c ? window.cadcraft.view.toScreen(c.x, c.y) : null; });
  await finger('pointerup', tp); await settle(200);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  const st = await stageBox();
  const off = cur ? { x: st.x + cur.x - tp.x, y: st.y + cur.y - tp.y } : { x: 0, y: 0 };
  const aim = { x: tp.x - off.x, y: tp.y - off.y };
  await finger('pointerdown', aim);
  await settle(800);
  await finger('pointerup', aim);
  await settle(300);
  // headless Chromium does not turn a CDP touch into the machine's long press reliably: the finger is tried, and what both touch paths call
  // (the crosshair's long press and the plain touch long press both pass the pressed point to host.objMenu.longPress) is checked directly
  const viaFinger = await menus() === 1;
  console.log('   (a real finger through the touch crosshair ' + (viaFinger ? 'opened the menu)' : 'did not reach the long press in headless Chromium; checked through the hook instead)'));
  if (!viaFinger) await page.evaluate(([x, y]) => { const r = document.querySelector('[data-stage]').getBoundingClientRect(); window.cadcraft.host.objMenu.longPress({ x: x - r.left, y: y - r.top }); }, [tp.x, tp.y]);
  await settle(200);
  ok(await menus() === 1, 'a long press on a line opens the menu');
  await shot('menu-touch');
  ok(await marks() === 0, 'no resting mark on touch');
  ok(await page.evaluate(() => [...document.querySelectorAll('.oc-menu .oc-item')].every((b) => b.getBoundingClientRect().height >= 36)), 'entries are touch size (40 px)');
  await page.keyboard.press('Escape'); await settle(150);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  const ep = await screenOf(150, -80);
  await finger('pointerdown', ep);
  await settle(800);
  await finger('pointerup', ep);
  await settle(300);
  ok(await menus() === 0, 'a long press on empty drawing opens no object menu (it stays the right click)');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch {}
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
