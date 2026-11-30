#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-palette.mjs - 0.12 CL.9 (lane palettes): api.ui.palette, in the real /lab/cadcraft page, headless Chromium.
 *
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/shell-test/addon-palette.mjs [--shots dir]     (run as root)
 *
 * A tiny add-on is registered inside the page through the loader (window.ccAddons.loader: an entry whose module is a function in this file; the bundled
 * add-ons are not touched). It calls api.ui.palette({ id: 'parts', title: 'Parts bin', icon: 'bi-cpu', render }).
 *   pro-cad1:  the palette shows with its heading, in the Pro skin's text size; close, then show again from the Add-ons menu; dock to the other side;
 *              float; a window of its own and back; reload (it sits where it was left, per layout and app); switching the add-on off removes it
 *              (and on again brings it back); changing to a layout without palettes makes it a panel section, and back
 *   classic:   it is a panel section (what panelSection draws), none of the dock's markup is there
 *   always:    no console error, no page error
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' - ' + extra : '')); } };
const T0 = Date.now();

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });

const ID = 'zz-pal-test', KEY = ID + ':parts', UNIT = 'palette:' + KEY;
const errors = [];

/** Registers the test add-on in the page and switches it on. */
const register = (page) => page.evaluate(async ([ID]) => {
  const L = window.ccAddons.loader;
  const MOD = { activate(api) { window.__pal = api.ui.palette({ id: 'parts', title: 'Parts bin', icon: 'bi-cpu', render(el) { el.innerHTML = '<h3>Resistors</h3><p data-pal-text>Pick a part.</p><label>Value <input type="text" value="1k"></label><button type="button" class="btn btn-sm">Add</button>'; } }); } };
  if (!L.entries.has(ID)) {
    const raw = { id: ID, name: 'Palette test', version: '0.0.1', apps: ['cadcraft'], api: '1.5', license: 'Apache-2.0', entry: './main.js', permissions: ['panel'] };
    L.entries.set(ID, L.entryFor(raw, { source: 'bundled', root: location.origin + '/zz-pal-test/', key: ID }));
    const orig = L.importer.bind(L); L.importer = (u) => (String(u).includes('/zz-pal-test/') ? Promise.resolve(MOD) : orig(u));
  }
  await L.setEnabled(ID, true);
  return L.entries.get(ID).state;
}, [ID]);

const q = (page, sel) => page.evaluate((sel) => { const n = document.querySelector(sel); if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return { w: r.width, h: r.height, shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0, text: n.textContent.trim().slice(0, 80) }; }, sel);
const zone = (page) => page.evaluate((U) => document.querySelector('.ws-dock-palette[data-dock-palette="' + U + '"]')?.dataset.dockZone || null, UNIT);
const palSel = '.ws-dock-palette[data-dock-palette="' + UNIT + '"]';
const section = (page) => page.evaluate((K) => { const s = document.querySelector('.shell-addon-section[data-addon-section="' + K + '"]'); return s ? { has: !!s.querySelector('[data-addon-palette]'), shown: s.getClientRects().length > 0 } : null; }, KEY);

async function open(layout, { clearDock = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(layout + ' console: ' + m.text()); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(([l, clear]) => { try {
    if (clear) for (const k of Object.keys(localStorage)) if (/^cc-ws-dock:|^cc-ws-windows:|^cc-addons:/.test(k)) localStorage.removeItem(k);
    if (l) localStorage.setItem('cc-workspace', l); else localStorage.removeItem('cc-workspace');
    localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* this page only */ } }, [layout, clearDock]);
  await reload(page, layout);
  return { ctx, page };
}
async function reload(page, layout) {
  await page.reload({ waitUntil: 'networkidle' });
  for (let i = 0; i < 10; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  if (layout) await page.waitForFunction((l) => document.querySelector('main')?.dataset.wsLayout === l, layout, { timeout: 20000 });
  await page.waitForFunction(() => window.ccAddons?.loader && window.ccWorkspaceEngine, null, { timeout: 30000 });
  await page.waitForTimeout(1500);   // the dock manager loads after the layout mounts
}

// ------------------------------------------------------------------ pro-cad1
console.log('\n# pro-cad1');
{
  const { ctx, page } = await open('pro-cad1');
  const sw = await page.evaluate(() => ({ ws: document.documentElement.getAttribute('data-cc-ws-edit'), lab: document.body.classList.contains('shell-lab'), dock: !!window.ccWorkspaceEngine.dock, api: window.ccAddons.loader.apiVersion }));
  ok(sw.lab && sw.ws === '1' && sw.dock, 'the lab page has the layout engine\'s dock manager on pro-cad1', JSON.stringify(sw));
  ok(await register(page) === 'active', 'the test add-on (api 1.5) is switched on through the loader');
  await page.waitForTimeout(600);

  // 1. appears, with its heading, a real palette of the layout
  const box = await q(page, palSel);
  ok(box && box.shown, 'the palette shows in pro-cad1 as a palette of the layout (.ws-dock-palette)', JSON.stringify(box));
  const head = await page.evaluate((s) => { const n = document.querySelector(s + ' > .ws-head'); return n ? { name: n.querySelector('.ws-head-name')?.textContent, grip: !!n.querySelector('.ws-head-grip'), close: !!n.querySelector('.ws-head-close'), collapse: !!n.querySelector('.ws-head-collapse') } : null; }, palSel);
  ok(head && head.name === 'Parts bin' && head.grip && head.close && head.collapse, 'it has the one head: grip, name "Parts bin", collapse, close', JSON.stringify(head));
  ok(!(await section(page)), 'no panel section is drawn beside it');
  const body = await q(page, palSel + ' [data-addon-palette] [data-pal-text]');
  ok(body && body.shown && body.text === 'Pick a part.', 'the add-on\'s own content is inside it');
  const first = await zone(page);
  ok(first === 'right-panel' || first === 'left-panel', 'it was placed in a side panel', String(first));
  // text size from the Pro skin rules, same as the Properties palette's own controls
  const measure = (sel) => page.evaluate((s) => {
    // what the eye gets: the computed size times every ancestor's zoom (the skin draws an app's side panel at .82 and divides its sizes by it)
    const eff = (n) => { let z = 1; for (let e = n; e; e = e.parentElement) z *= parseFloat(getComputedStyle(e).zoom) || 1; return parseFloat(getComputedStyle(n).fontSize) * z; };
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), q = (x) => document.querySelector(s + ' ' + x);
    return { rem, p: eff(q('[data-pal-text]')), label: eff(q('label')), input: eff(q('input')), btn: eff(q('button.btn')), h3: eff(q('h3')) };
  }, sel);
  const sizes = await measure(palSel);
  const fs11 = sizes.rem * 0.6875, fs12 = sizes.rem * 0.75;
  const skinOk = (z) => ['p', 'label', 'input', 'btn'].every((k) => Math.abs(z[k] - fs11) < 0.3) && Math.abs(z.h3 - fs12) < 0.3;
  ok(skinOk(sizes), 'text 11 px / headings 12 px (as the eye gets them) come from the Pro skin block, in ' + first, JSON.stringify(sizes));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'palette-pro-cad1.png') });

  // 2. close, then show it again from the Add-ons menu
  await page.click(palSel + ' .ws-head-close'); await page.waitForTimeout(300);
  ok(!(await q(page, palSel)) && !(await section(page)), 'closing it (head close) takes it off the screen');
  await page.click('[data-ws-addons]'); await page.waitForSelector('.ws-addons-menu', { timeout: 5000 });
  const rows = await page.evaluate((K) => [...document.querySelectorAll('.ws-addons-menu [data-ws-addon="' + K.split(':')[0] + '"], .ws-addons-menu [data-ws-addon-pal]')].map((r) => (r.dataset.wsAddonPal ? 'pal:' : 'addon:') + r.querySelector('.ws-file-label').textContent + '|' + r.querySelector('.ws-addons-hint')?.textContent), KEY);
  ok(rows.join(',') === 'addon:Palette test|Show panel,pal:Parts bin|Show', 'the Add-ons menu lists the palette under its add-on that is on', JSON.stringify(rows));
  await page.click('.ws-addons-menu [data-ws-addon-pal="' + KEY + '"]'); await page.waitForTimeout(500);
  const back = await q(page, palSel);
  ok(back && back.shown, 'a pick in the Add-ons menu shows it again (re-opened)');
  ok((await zone(page)) === first, 'it comes back to the place it had', await zone(page));

  // 2b. collapsed, then brought forward by the add-on's own handle
  await page.click(palSel + ' .ws-head-collapse'); await page.waitForTimeout(250);
  const collapsedBody = await q(page, palSel + ' > .ws-dock-body');
  ok(!collapsedBody || !collapsedBody.shown, 'collapse folds the body away');
  await page.evaluate(() => window.__pal.show()); await page.waitForTimeout(300);
  ok((await q(page, palSel + ' > .ws-dock-body'))?.shown === true, 'handle.show() opens it again');
  await page.evaluate(() => window.__pal.hide()); await page.waitForTimeout(250);
  ok(!(await q(page, palSel)), 'handle.hide() closes it');
  await page.click('[data-ws-addons]'); await page.click('.ws-addons-menu [data-ws-addon="' + ID + '"]'); await page.waitForTimeout(400);
  ok((await q(page, palSel))?.shown === true, 'the add-on\'s own row in the menu shows its first palette');

  // 3. dock to the other side
  const other = first === 'right-panel' ? 'left-panel' : 'right-panel';
  await page.click(palSel + ' .ws-head-grip'); await page.waitForSelector('.shell-panel-menu');
  const items = await page.evaluate(() => [...document.querySelectorAll('.shell-panel-menu [role="menuitem"]')].map((b) => b.textContent.trim()));
  ok(items.some((t) => /^Dock to (Left|Right) panel$/.test(t)) && items.includes('Float on the drawing') && items.some((t) => /^Close/.test(t)) && items.includes('Open in a window') && items.includes('Pin'), 'its menu offers dock, float, close, window and pin', JSON.stringify(items));
  await page.click('.shell-panel-menu [role="menuitem"]:has-text("Dock to ' + (other === 'right-panel' ? 'Right' : 'Left') + ' panel")'); await page.waitForTimeout(400);
  ok((await zone(page)) === other, 'docked to the other side: ' + other, String(await zone(page)));
  ok(skinOk(await measure(palSel)), 'and the skin sizes are the same on that side (' + other + ')', JSON.stringify(await measure(palSel)));
  const mem = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('cc-ws-dock:')).map((k) => [k, localStorage.getItem(k)])));
  ok(Object.keys(mem).length === 1 && Object.keys(mem)[0] === 'cc-ws-dock:cadcraft:pro-cad1' && mem['cc-ws-dock:cadcraft:pro-cad1'].includes(UNIT), 'remembered per app and layout under cc-ws-dock:cadcraft:pro-cad1', Object.keys(mem).join(','));

  // 4. float, and a window of its own
  await page.evaluate((U) => window.ccWorkspaceEngine.dock.float(U, 120, 90), UNIT); await page.waitForTimeout(300);
  ok((await zone(page)) === 'float', 'floats on the drawing');
  await page.evaluate((U) => window.ccWorkspaceEngine.dock.dock(U, 'left-panel'), UNIT); await page.waitForTimeout(300);
  await page.click(palSel + ' .ws-head-grip'); await page.waitForSelector('.shell-panel-menu');
  const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), page.click('.shell-panel-menu [role="menuitem"]:has-text("Open in a window")')]);
  await page.waitForTimeout(700);
  if (pop) {
    const inWin = await pop.evaluate(() => ({ pal: !!document.querySelector('.ws-dock-palette [data-addon-palette] [data-pal-text]'), size: parseFloat(getComputedStyle(document.querySelector('[data-pal-text]')).fontSize) })).catch(() => null);
    ok(inWin && inWin.pal, 'in a window of its own the palette is moved there (content inside)', JSON.stringify(inWin));
    ok(inWin && Math.abs(inWin.size - sizes.rem * 0.6875) < 0.2, 'and keeps the skin\'s text size there', JSON.stringify(inWin));
    ok(!(await q(page, palSel)), 'it left the page while its window is out');
    await pop.close(); await page.waitForTimeout(700);
    ok((await q(page, palSel))?.shown === true, 'closing the window brings it back to its panel');
  } else ok(false, 'the pop-up window opened');

  // 5. reload: remembered place
  await page.evaluate((U) => window.ccWorkspaceEngine.dock.dock(U, 'right-panel'), UNIT); await page.waitForTimeout(300);
  const placed = await zone(page);
  // 4b. (2026-11-28, owner: "allow height adjustments on panels") the handle under it: drag, arrow keys, kept after a reload (below), double-click resets
  const bodyH = () => page.evaluate((s) => { const b = document.querySelector(s + ' > .ws-dock-addon'); return b ? b.offsetHeight : -1; }, palSel);   // CSS px (the skin zooms the side panel)
  const zoomOf = () => page.evaluate((s) => { const b = document.querySelector(s + ' > .ws-dock-addon'); return b.getBoundingClientRect().height / b.offsetHeight; }, palSel);
  const grab = page.locator(palSel + ' > .ws-dock-resize');
  ok(await grab.count() === 1 && (await grab.getAttribute('role')) === 'separator', 'a docked add-on palette has one height handle (role separator)');
  const h0 = await bodyH(), zm = await zoomOf(), gr = await grab.boundingBox();
  await page.mouse.move(gr.x + gr.width / 2, gr.y + 2); await page.mouse.down(); await page.mouse.move(gr.x + gr.width / 2, gr.y + 2 + (260 - h0) * zm, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150);
  ok(Math.abs(await bodyH() - 260) <= 2, 'dragging the handle sets its height (' + h0 + ' → 260)', String(await bodyH()));
  await grab.focus(); await page.keyboard.press('ArrowDown'); ok(Math.abs(await bodyH() - 284) <= 2, 'Arrow Down adds 24 px', String(await bodyH()));
  await page.keyboard.press('ArrowUp'); ok(Math.abs(await bodyH() - 260) <= 2, 'Arrow Up takes 24 px', String(await bodyH()));
  await reload(page, 'pro-cad1');
  ok(!(await q(page, palSel)), 'after a reload, before the add-on starts, nothing of it is drawn');
  await register(page); await page.waitForTimeout(700);
  ok((await q(page, palSel))?.shown === true && (await zone(page)) === placed, 'after a reload it sits where it was left: ' + placed, String(await zone(page)));
  ok(Math.abs(await bodyH() - 260) <= 2, 'after a reload it keeps the height it was dragged to', String(await bodyH()));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'palette-resized.png') });
  await page.locator(palSel + ' > .ws-dock-resize').dblclick(); await page.waitForTimeout(200);
  const hz = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-ws-dock:cadcraft:pro-cad1') || '{}').zones?.['right-panel']?.h ?? null);
  ok(Math.abs(await bodyH() - 260) > 2 && hz === null, 'a double-click gives back the default height and forgets the stored one', (await bodyH()) + ' / ' + hz);
  await page.evaluate(() => window.__pal.hide()); await page.waitForTimeout(250);
  await reload(page, 'pro-cad1'); await register(page); await page.waitForTimeout(700);
  ok(!(await q(page, palSel)), 'a palette that was closed stays closed after a reload');
  await page.evaluate(() => window.__pal.show()); await page.waitForTimeout(300);

  // 6a. another layout WITH palettes (toolbox): the same dock, same place rules
  await page.evaluate(() => window.ccShellWorkspace.set('toolbox')); await page.waitForFunction(() => document.querySelector('main')?.dataset.wsLayout === 'toolbox', null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1500);
  ok((await q(page, palSel))?.shown === true && !(await section(page)), 'in the toolbox layout (it has palettes) it is a palette too');
  await page.evaluate(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForFunction(() => document.querySelector('main')?.dataset.wsLayout === 'pro-cad1', null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1200);
  // 6. change layout: classic (no palettes) draws a panel section; back to pro-cad1: the dock again
  await page.evaluate(() => window.ccShellWorkspace.set('standard')); await page.waitForFunction(() => !document.querySelector('main')?.dataset.wsLayout, null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1200);
  const tb = await section(page);
  ok(tb && tb.has && tb.shown && !(await q(page, palSel)), 'with the layout switched to classic it becomes a panel section', JSON.stringify(tb) + ' ' + JSON.stringify(await page.evaluate(() => ({ layout: document.querySelector('main')?.dataset.wsLayout || null, secs: [...document.querySelectorAll('[data-addon-section]')].map((x) => x.dataset.addonSection + ':' + x.querySelectorAll('[data-addon-palette]').length), el: [...document.querySelectorAll('[data-addon-palette]')].map((x) => x.parentElement?.className) }))));
  await page.evaluate(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForFunction(() => document.querySelector('main')?.dataset.wsLayout === 'pro-cad1', null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1500);
  ok((await q(page, palSel))?.shown === true && !(await section(page)), 'and back in pro-cad1 it is a palette again');

  // 7. switching the add-on off removes it
  await page.evaluate(async (ID) => { await window.ccAddons.loader.setEnabled(ID, false); }, ID); await page.waitForTimeout(500);
  ok(!(await q(page, palSel)) && !(await section(page)) && !(await page.evaluate(() => !!document.querySelector('[data-addon-palette]'))), 'switching the add-on off removes the palette');
  const listed = await page.evaluate((ID) => window.ccWorkspaceEngine.addonPalette.list(ID).length, ID);
  ok(listed === 0, 'and the engine no longer lists it');
  await page.click('[data-ws-addons]'); await page.waitForSelector('.ws-addons-menu');
  const offRows = await page.evaluate(() => [...document.querySelectorAll('.ws-addons-menu [data-ws-addon-pal]')].length);
  ok(offRows === 0, 'the Add-ons menu lists no palette for an add-on that is off'); await page.keyboard.press('Escape');
  await register(page); await page.waitForTimeout(600);
  ok((await q(page, palSel))?.shown === true, 'switching it on again brings the palette back');
  await ctx.close();
}

// ------------------------------------------------------------------ classic
console.log('\n# classic layout');
{
  const { ctx, page } = await open(null);
  const lay = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || null);
  ok(lay === null, 'no layout of the engine is mounted (classic)', String(lay));
  ok(await register(page) === 'active', 'the test add-on is switched on');
  await page.waitForTimeout(500);
  const sec = await section(page);
  ok(sec && sec.has && sec.shown, 'api.ui.palette falls back to a panel section holding the palette element', JSON.stringify(sec));
  ok(!(await q(page, '.ws-dock-palette')), 'none of the dock\'s palettes is there');
  const heading = await page.evaluate((K) => document.querySelector('.shell-addon-section[data-addon-section="' + K + '"] .shell-addon-section-h')?.textContent.trim(), KEY);
  ok(heading === 'Parts bin', 'the section carries the palette\'s title', String(heading));
  const sh = await page.evaluate(() => window.__pal.show()); ok(sh === true, 'handle.show() reaches the section');
  await page.evaluate(() => window.__pal.hide()); await page.waitForTimeout(150);
  ok(!(await section(page))?.shown, 'handle.hide() hides it');
  await page.evaluate(async (ID) => { await window.ccAddons.loader.setEnabled(ID, false); }, ID); await page.waitForTimeout(400);
  ok(!(await section(page)), 'switching the add-on off removes the section');
  await ctx.close();
}

ok(errors.length === 0, 'no console errors, no page errors', errors.slice(0, 4).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed, ${((Date.now() - T0) / 1000).toFixed(1)} s`);
process.exit(fail ? 1 : 0);
