#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 300
/**
 * browser-workspace.mjs — api.workspace (VX.3) in the real page: the fixture add-on tools/addons-test/workspace/test.workspace registers a layout
 * with a tool column, a control bar, a menu, File entries and the Layers list on the right, served as /lab/cadcraft's addons/ folder by request
 * interception (as browser-cadcraft.mjs does). Checks: listed under "From add-ons and files", switch to it (column, bar, menu, Layers on the
 * right, left panel away), a command from the column and from the menu, a narrow window, PRO-cad1 / classic and back, switched off while in use
 * (the layout the person had returns, nothing of the add-on is left), BimCraft and MarkupCraft load without errors.
 *   node tools/addons-test/browser-workspace.mjs [--shots dir]     (root; takes the browser lock itself: run it under flock /var/lock/cmp-browser.lock)
 */
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = path.join(ROOT, 'tools/addons-test/workspace');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/vx/workspace');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const KEY = 'addon:test.workspace.test-workspace';
const ctxFor = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  return ctx;
};
try {
  const ctx = await ctxFor();
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('cadcraft: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('cadcraft: ' + e.message));
  const FIXED = new Set(['index.json', ...fs.readdirSync(FIX).filter((d) => fs.statSync(path.join(FIX, d)).isDirectory())]);
  await page.route(/\/assets\/apps\/cadcraft\/dev\/addons\/([^?]+)(\?.*)?$/, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^.*\/dev\/addons\//, ''));
    if (!FIXED.has(rel.split('/')[0])) return route.continue();
    const f = path.join(FIX, rel);
    if (!f.startsWith(FIX + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    await route.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'text/javascript', body: fs.readFileSync(f) });
  });
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'load', timeout: 30000 });
  await page.evaluate(() => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every']) localStorage.removeItem(k);localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); });
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'test.workspace' && a.state === 'active') && window.__wsHandle, null, { timeout: 25000 });
  const eng = (fn, arg) => page.evaluate(fn, arg);
  const layoutOf = () => eng(() => window.ccWorkspaceEngine?.layout || null);
  const wait = (fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms });

  console.log('— registered');
  const listed = await eng((k) => window.ccWorkspaceEngine.layouts().find((l) => l.key === k), KEY);
  ok(listed && listed.ok && listed.source === 'addon' && listed.name === 'Test workspace', 'the layout is listed as an add-on layout and is valid', JSON.stringify(listed));
  ok(await eng(() => !JSON.parse(localStorage.getItem('cc-workspace-files') || '{}')['test-workspace']), 'it is not stored among the imported files');
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await page.waitForTimeout(600);
  await page.evaluate(() => [...document.querySelectorAll('[data-settings-tab]')].find((b) => /global/i.test(b.dataset.settingsTab))?.click()); await page.waitForTimeout(400);
  const inSettings = await eng((k) => !!document.querySelector('[data-ws-extra-list] input[value="' + k + '"]'), KEY);
  ok(inSettings, 'Settings › Global › Interface style lists it under "From add-ons and files"');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  console.log('— in use');
  ok(await eng(() => window.__wsHandle.use() === true), 'handle.use() returns true');
  await wait((k) => window.ccWorkspaceEngine.layout === k, KEY);
  await page.waitForTimeout(800);
  const dom = await eng(() => ({
    tools: [...document.querySelectorAll('.ws-stage-left .ws-addon-tool')].map((b) => b.dataset.cmd || 'fn'),
    bar: !!document.querySelector('.ws-top .ws-addon-bar input'), barNote: document.querySelector('.ws-top .ws-addon-bar span')?.textContent || '',
    menus: [...document.querySelectorAll('.ws-top .vw-menu > .vw-menu-btn')].map((b) => b.textContent.trim()),
    layersRight: !!document.querySelector('.cc-right [data-layers-sec]'), leftHidden: !!document.querySelector('.cc-left.ws-hide, .ws-hide.cc-left'),
    stageLeft: document.querySelector('.ws-stage')?.style.getPropertyValue('--ws-sl'), notes: window.ccWorkspaceEngine.notes(),
    body: document.body.classList.contains('ws-layout-test-workspace'),
  }));
  ok(dom.body, 'the body carries the layout\'s class');
  ok(dom.tools.join() === 'WSPEN,WSBOX,fn', 'the tool column has the three tools', JSON.stringify(dom.tools));
  ok(dom.bar && /selected/.test(dom.barNote), 'the control bar is in the top region, and its onRefresh runs', dom.barNote);
  ok(dom.menus.join('|').includes('Edit|Object|View'), 'the Object menu sits right after Edit', dom.menus.join('|'));
  ok(dom.layersRight, 'the Layers list is in the right panel');
  ok(dom.leftHidden, 'the left panel is away');
  ok(parseFloat(dom.stageLeft) > 30, 'the drawing area is measured: the column takes its room (--ws-sl ' + dom.stageLeft + ')');
  await page.screenshot({ path: path.join(SHOTS, '1-workspace-wide.png') });
  // a command from the column, and its pressed state
  await page.click('.ws-addon-tool[data-cmd="WSBOX"]'); await page.waitForTimeout(300);
  ok(await eng(() => globalThis.__wsRan.includes('WSBOX')), 'a click in the column runs the add-on\'s command');
  await page.click('.ws-addon-tool:not([data-cmd])'); ok(await eng(() => globalThis.__wsRan.includes('run-tool')), 'a tool with run() runs it');
  // menus
  await page.click('.ws-top [data-vw-open^="addon-test-workspace-object"]'); await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '2-menu-object.png') });
  const items = await eng(() => [...document.querySelectorAll('.ws-top [data-vw-panel^="addon-test-workspace-object"] .vw-item')].map((b) => (b.querySelector('span')?.textContent || b.textContent).trim()));
  ok(items.join('|') === 'Pen|Box|Run a function', 'the Object menu items (command words from register(), run item)', items.join('|'));
  await page.click('.ws-top [data-vw-panel^="addon-test-workspace-object"] .vw-item >> nth=0'); await page.waitForTimeout(300);
  ok(await eng(() => globalThis.__wsRan.filter((x) => x === 'WSPEN').length >= 1), 'a menu entry runs the command');
  await page.click('.ws-top [data-vw-open^="addon-test-workspace-object"]'); await page.click('.ws-top [data-vw-panel^="addon-test-workspace-object"] .vw-item >> nth=2'); await page.waitForTimeout(200);
  ok(await eng(() => globalThis.__wsRan.includes('menu-run')), 'a run entry runs its function');
  await page.click('.ws-top [data-vw-open="file"]'); await page.waitForTimeout(200);
  const file = await eng(() => [...document.querySelectorAll('.ws-top [data-vw-panel="file"] .vw-item')].map((b) => b.textContent.trim()));
  ok(/^Import/.test(file[0]), 'File starts with the add-on\'s entry', file.slice(0, 3).join('|'));
  await page.keyboard.press('Escape');
  await page.screenshot({ path: path.join(SHOTS, '3-menu-file.png') });
  // the menus survive a redraw: the same layout laid out again
  await eng(() => { window.ccWorkspaceEngine.refresh(); });
  await eng(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(500);
  ok(await eng(() => document.querySelectorAll('.ws-top .vw-menu[data-vw-menu^="addon-"]').length === 1 && !!document.querySelector('.ws-top [data-vw-panel="file"] [data-vw-cmd="addon:WSIMPORT"]')), 'after a redraw the menu and the File entry are still there, once');
  // narrow window: CadCraft draws no layout in a phone-width window; wide again brings it back
  await page.setViewportSize({ width: 700, height: 800 }); await page.waitForTimeout(1200);
  ok(await eng(() => !document.querySelector('.ws-addon') && !document.querySelector('.ws-addon-tools')), 'phone width: no block of the add-on is drawn');
  await page.screenshot({ path: path.join(SHOTS, '4-narrow.png') });
  await page.setViewportSize({ width: 1100, height: 800 }); await page.waitForTimeout(1500);
  ok(await layoutOf() === KEY && await eng(() => !!document.querySelector('.ws-stage-left .ws-addon-tool')), 'back at a wider size the layout and its column return');
  await page.screenshot({ path: path.join(SHOTS, '5-medium.png') });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(800);

  console.log('— other layouts and back');
  for (const other of ['pro-cad1', 'standard']) {
    await eng((o) => window.ccShellWorkspace.set(o), other);
    await page.waitForTimeout(1200);
    const gone = await eng(() => ({ addon: document.querySelectorAll('.ws-addon, [data-ws-blk="addon"], [data-addon-gone]').length, menus: document.querySelectorAll('[data-vw-menu^="addon-"]').length, hide: document.querySelectorAll('.ws-hide').length && !window.ccWorkspaceEngine.layout ? 1 : 0, layers: !!document.querySelector('[data-layers-sec]') }));
    ok(gone.addon === 0 && gone.menus === 0 && gone.layers, other + ': none of the add-on\'s parts is left and the Layers list is in the page', JSON.stringify(gone));
    if (other === 'pro-cad1') await page.screenshot({ path: path.join(SHOTS, '6-pro-cad1.png') });
    await eng((k) => window.ccShellWorkspace.set(k), KEY); await wait((k) => window.ccWorkspaceEngine.layout === k, KEY); await page.waitForTimeout(600);
    ok(await eng(() => !!document.querySelector('.ws-stage-left .ws-addon-tool') && !!document.querySelector('.cc-right [data-layers-sec]')), 'back in the add-on\'s layout from ' + other + ': column and Layers are drawn again');
  }
  // every top menu of the vector layout: no entry says "null", "undefined" or nothing (a null given to append/replaceChildren prints "null")
  {
    const names = await eng(() => [...document.querySelectorAll('.ws-top [data-vw-open]')].map((b) => b.dataset.vwOpen));
    const bad = [];
    for (const id of names) {
      await page.click('.ws-top [data-vw-open="' + id + '"]'); await page.waitForTimeout(120);
      const texts = await eng((i) => [...document.querySelectorAll('.ws-top [data-vw-panel="' + i + '"] > *')].map((n) => n.matches('hr') ? 'rule' : (n.textContent || '').trim()), id);
      for (const t of texts) if (!t || /^(null|undefined)$/i.test(t) || /\bnull\b|\bundefined\b/.test(t)) bad.push(id + ': "' + t + '"');
      await page.keyboard.press('Escape');
    }
    ok(names.length >= 4 && bad.length === 0, 'every top menu (' + names.join(', ') + ') has real entry text: none says null, undefined or is empty', bad.join(' | '));
    const stray = await eng(() => [...document.querySelectorAll('.ws-top, .ws-stage-left, .cc-right')].filter((n) => [...n.querySelectorAll('*')].some((c) => c.childNodes.length === 1 && c.firstChild.nodeType === 3 && /^(null|undefined)$/.test(c.textContent.trim()))).length);
    ok(stray === 0, 'no element of the layout holds the bare word null or undefined', String(stray));
  }

  console.log('— the add-on\'s block above the palettes (right panel), enter and leave three times');
  const K2 = 'addon:test.workspace.panel-workspace';
  const fp = () => eng(() => {
    const walk = (n) => { let out = ''; for (const c of n.childNodes) { if (c.nodeType === 8) out += '#c;'; else if (c.nodeType === 1) out += c.tagName + '.' + (c.className || '') + (c.hidden ? '!' : '') + '{' + walk(c) + '}'; } return out; };
    const sig = (q) => { const n = document.querySelector(q); return n ? walk(n) : 'none'; };
    let h = 0; const str = sig('.cc-panel.cc-right') + '|' + sig('.cc-panel.cc-left');
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return { h, len: str.length, right: [...document.querySelectorAll('.cc-panel.cc-right > *')].map((c) => c.tagName + '.' + c.className).join(' | '), leftovers: document.querySelectorAll('.ws-addon').length };
  });
  await eng((k) => window.ccShellWorkspace.set(k), 'standard'); await page.waitForTimeout(1200);
  const base0 = await fp();
  for (let i = 1; i <= 3; i++) {
    ok(await eng(() => window.__wsHandle2.use() === true), 'visit ' + i + ': use() returns true');
    await wait((k) => window.ccWorkspaceEngine.layout === k, K2); await page.waitForTimeout(900);
    const st = await eng(() => {
      const box = document.querySelector('.cc-panel.cc-right > .ws-addon.ws-addon-right-panel'), pal = document.querySelector('.cc-panel.cc-right > .ws-palettes');
      const r = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { top: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
      return { box: r(box), pal: r(pal), swallowed: document.querySelectorAll('.ws-model-slot .ws-addon, .ws-model-slot [data-ws-blk="addon"]').length, text: box ? box.textContent : '', count: document.querySelectorAll('.ws-addon-right-panel').length };
    });
    ok(st.box && st.box.w > 50 && st.box.h > 40 && st.text.includes('Add-on panel content') && st.swallowed === 0 && st.count === 1, 'visit ' + i + ': the add-on block is visible in the right panel, not in "More panels"', JSON.stringify(st));
    ok(st.pal && st.box && st.box.top < st.pal.top && st.pal.h > 40, 'visit ' + i + ': the add-on block is above the palettes, which are visible too', JSON.stringify(st));
    if (i === 1) await page.screenshot({ path: path.join(SHOTS, '9-addon-block-and-palettes.png') });
    await eng((k) => window.ccShellWorkspace.set(k), 'standard'); await wait((k) => window.ccWorkspaceEngine.layout !== k, K2); await page.waitForTimeout(900);
    const now = await fp();
    ok(now.leftovers === 0 && now.h === base0.h && now.len === base0.len, 'visit ' + i + ' left: no leftover .ws-addon and the panels are structurally the same as before (' + now.len + ' / ' + base0.len + ')', JSON.stringify({ now: now.right, base: base0.right, h: [now.h, base0.h] }));
  }

  console.log('— a page that pins its layout (?workspace=) says so instead of ignoring a switch');
  {
    const p3 = await ctx.newPage(); const errs3 = [];
    p3.on('pageerror', (e) => errs3.push(e.message));
    await p3.route(/\/assets\/apps\/cadcraft\/dev\/addons\/([^?]+)(\?.*)?$/, async (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^.*\/dev\/addons\//, ''));
      if (!FIXED.has(rel.split('/')[0])) return route.continue();
      const f = path.join(FIX, rel);
      if (!f.startsWith(FIX + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
      await route.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'text/javascript', body: fs.readFileSync(f) });
    });
    await p3.goto('https://getcadcraft.com/lab/cadcraft?workspace=pro-cad1', { waitUntil: 'load', timeout: 30000 });
    await p3.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'test.workspace' && a.state === 'active') && window.__wsHandle, null, { timeout: 25000 });
    await p3.waitForTimeout(1500);
    const r = await p3.evaluate(() => ({ pinned: window.ccWorkspaceEngine.pinned(), used: window.__wsHandle.use(), why: window.__wsHandle.why(), layout: window.ccWorkspaceEngine.layout, ison: window.__wsHandle.isOn(), choice: window.ccShellWorkspace.get() }));
    ok(r.pinned === 'pro-cad1' && r.used === false && r.why === 'pinned' && r.layout === 'pro-cad1' && !r.ison, 'use() on a pinned page returns false and why() says "pinned"; the layout stays', JSON.stringify(r));
    await p3.evaluate((k) => window.ccShellWorkspace.set(k), KEY); await p3.waitForTimeout(1200);
    const say = await p3.evaluate(() => ({ layout: window.ccWorkspaceEngine.layout, text: document.body.innerText.includes('?workspace=pro-cad1') || [...document.querySelectorAll('[role="status"], [aria-live], .cc-status, [data-status]')].some((n) => /workspace=pro-cad1/.test(n.textContent)) }));
    ok(say.layout === 'pro-cad1', 'a pick in Settings on a pinned page does not change the page', JSON.stringify(say));
    await p3.evaluate(() => localStorage.removeItem('cc-workspace')); await p3.close();
    ok(errs3.length === 0, 'no page errors on the pinned page', errs3.join(' | '));
  }
  // the editor tools meet an addon layout without errors
  await eng(() => { try { window.ccWorkspaceEngine.arrange?.(); } catch (e) { window.__arrErr = String(e); } }); await page.waitForTimeout(800);
  ok(await eng(() => !window.__arrErr), 'opening Arrange with the layout in use does not throw', await eng(() => window.__arrErr || ''));
  await page.screenshot({ path: path.join(SHOTS, '7-arrange.png') });
  await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  if (await eng(() => window.ccWorkspaceEngine.layout !== 'addon:test.workspace.test-workspace')) await eng((k) => window.ccShellWorkspace.set(k), KEY);
  await wait((k) => window.ccWorkspaceEngine.layout === k, KEY).catch(() => {});

  console.log('— go back and switch off');
  ok(await eng(() => window.__wsHandle.leave() === true), 'handle.leave() returns true');
  await page.waitForTimeout(1200);
  ok(await layoutOf() !== KEY && !(await eng(() => document.querySelector('.ws-addon'))), 'it goes back to the layout the person had');
  await eng((k) => window.__wsHandle.use(), KEY); await wait((k) => window.ccWorkspaceEngine.layout === k, KEY);
  const before = await eng(() => window.ccShellWorkspace.get());
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await page.waitForSelector('dialog[open]');
  if (await page.$('[data-settings-tab="general"]')) await page.click('[data-settings-tab="general"]');
  await page.evaluate(() => document.querySelector('[data-addon-toggle="test.workspace"]').click());
  await page.waitForFunction(() => document.querySelector('[data-addon="test.workspace"]').dataset.state === 'off', null, { timeout: 8000 });
  await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await page.waitForTimeout(1500);
  const off = await eng(() => ({ layout: window.ccWorkspaceEngine.layout, choice: window.ccShellWorkspace.get(), store: Object.fromEntries(['layouts', 'blocks', 'items'].map((k) => [k, window.ccWorkspaceCode[k].size ?? window.ccWorkspaceCode[k].length])), menus: window.ccWorkspaceCode.menus.length,
    dom: document.querySelectorAll('.ws-addon, .ws-addon-tools, [data-vw-menu^="addon-"], [data-vw-cmd^="addon"], #cc-app-workspace-addon-css ~ .ws-addon').length, layers: !!document.querySelector('[data-layers-sec]'), listed: window.ccWorkspaceEngine.layouts().some((l) => l.key === 'addon:test.workspace.test-workspace') }));
  ok(off.choice !== KEY && off.layout !== KEY, 'switched off while in use: the layout the person had is back (' + off.choice + ')', JSON.stringify(off));
  ok(off.store.layouts === 0 && off.store.blocks === 0 && off.menus === 0 && off.store.items === 0 && off.dom === 0 && !off.listed && off.layers, 'nothing of the add-on is left in the store or the page', JSON.stringify(off));
  await page.screenshot({ path: path.join(SHOTS, '8-off.png') });
  await ctx.close();

  console.log('— other apps');
  for (const app of ['bimcraft', 'markupcraft']) {
    const c2 = await ctxFor(); const p2 = await c2.newPage(); const errs = [];
    p2.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p2.on('pageerror', (e) => errs.push(e.message));
    await p2.goto('https://getcadcraft.com/lab/' + app, { waitUntil: 'load', timeout: 45000 }); await p2.waitForTimeout(7000);
    const has = await p2.evaluate(() => !!window.ccWorkspaceEngine);
    await p2.evaluate(() => window.ccShellWorkspace?.set('pro-cad1')); await p2.waitForTimeout(2500);
    ok(has && errs.filter((e) => !/favicon|Failed to load resource/.test(e)).length === 0, app + ': the engine runs and the page has no console errors', errs.join(' | ').slice(0, 300));
    await c2.close();
  }
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
const real = problems.filter((p) => !/favicon|Failed to load resource|ERR_/.test(p));
ok(real.length === 0, 'no console errors in CadCraft', real.slice(0, 3).join(' | ').slice(0, 400));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
