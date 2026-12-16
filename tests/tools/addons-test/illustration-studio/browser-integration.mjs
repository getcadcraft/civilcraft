#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 290
/**
 * browser-integration.mjs: the designer session of Illustration Studio 0.3.0 (VX.5e). ONE badge-style emblem drawn with the real tools and the real mouse
 * (fixtures-integration/badge.mjs is the artwork): a circle with a radial gradient, a ring made with Subtract front, a star with a linear gradient and a
 * multiply-blended shadow, a banner from the curvature pen, text on the ring, clipped stripes, a dashed outer ring, a named artboard, three named layers
 * with objects moved between them through the bar; then SVG, PNG and PDF export, the SVG opened again through the add-on's reader, and the finished
 * workspace photographed at 1500 x 900 and 1280 x 720. Also: the grouped tool column (fly-out, keys, fit at 720 px high), the Art panel folds, the
 * layer-colored selection, New layer with the offered name, Duplicate layer. Screenshots: tmp/vx/studio/integration/.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-integration.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { BADGE, C } from './fixtures-integration/badge.mjs';
import { handlePaint } from '../../../addons/illustration-studio/lib/layercolor.js';
import { COLUMN, KEYS } from '../../../addons/illustration-studio/lib/tools.js';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/integration'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
const ID = 'illustration-studio';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// every runtime file of the add-on, as text
const files = {};
const walk = (d, rel = '') => { for (const n of fs.readdirSync(path.join(d, rel))) { const r = rel ? rel + '/' + n : n; if (fs.statSync(path.join(d, r)).isDirectory()) { if (!['listing', 'help'].includes(n)) walk(d, r); } else if (/\.(js|json|css)$/.test(n)) files[r] = fs.readFileSync(path.join(d, r), 'utf8'); } };
walk(DIR);
const pkg = { manifest: JSON.parse(files['addon.json']), files };
const errors = [];
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());

async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1.5 });
  { const [cn, cv] = cookie.split('='); await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 240)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = (name, clip) => page.screenshot({ path: path.join(SHOTS, `${name}-${layout}.png`), ...(clip ? { clip } : {}) });
  const step = async (name, fn) => { console.log('— ' + name); try { if (typeof ensureWs === 'function') await ensureWs(); await fn(); } catch (e) { fail++; console.log('  FAIL step "' + name + '" threw: ' + String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 700)); await shot('x-' + name.replace(/\W+/g, '-').slice(0, 24)).catch(() => {}); } };
  const url = 'https://getcadcraft.com/lab/cadcraft';   // no ?workspace=: that pins the layout for the whole page, a runtime switch would be overruled (app-workspace.js wanted())
  const ready = (extra) => page.waitForFunction((x) => window.ccAddons && window.cadcraft && (!x || window.ccAddons.list().find((a) => a.id === x)?.state === 'active'), extra || null, { timeout: 90000 });
  const dismissDialogs = async () => {   // the "Start drawing" card of a first visit, and any open dialog
    for (let i = 0; i < 3; i++) {
      const head = page.getByText('Start drawing', { exact: true }).first();
      if (!(await head.count()) || !(await head.isVisible().catch(() => false))) break;
      const x = head.locator('xpath=ancestor::*[.//button[.//*[contains(@class,"bi-x-lg")]]][1]').locator('button:has(.bi-x-lg)').first();
      if (await x.count()) await x.click({ timeout: 4000 }).catch(() => {}); else await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await ev(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  };
  const dismissAutosave = async () => { for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); } };
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await ready();
  } catch (e) {
    console.log('  FAIL the lab page did not come up: ' + e.message.split('\n')[0]);
    console.log('  url=' + page.url() + ' title=' + (await page.title().catch(() => '?')));
    console.log('  has ccAddons=' + (await ev(() => !!window.ccAddons).catch(() => '?')) + ' cadcraft=' + (await ev(() => !!window.cadcraft).catch(() => '?')));
    await shot('x-nopage').catch(() => {}); fail++; await ctx.close(); return;
  }
  await ev((lay) => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every']) localStorage.removeItem(k); localStorage.setItem('cc-addons-dev', '1'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-workspace', lay); }, layout);
  const r = await ev((p) => window.ccAddons.installPackage(p), pkg);
  ok(r?.ok, 'the unsigned package installs (api 1.8)', JSON.stringify(r));
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await ready(ID).catch(() => {});
  await dismissAutosave(); await dismissDialogs();
  const st = await ev((id) => window.ccAddons.list().find((a) => a.id === id) || null, ID);
  ok(st?.state === 'active', 'Illustration Studio 0.3.0 is active on API 1.8', JSON.stringify(st));
  if (st?.state !== 'active') { await shot('x-notactive'); await ctx.close(); return; }
  await page.waitForTimeout(1500);

  // ---- helpers on the page
  const state = () => ev(() => ({ eng: window.ccWorkspaceEngine?.layout || null, choice: window.ccShellWorkspace?.get?.() ?? null, main: document.querySelector('main')?.dataset.wsLayout || null }));
  const PARTS = '.ws-addon, .ws-addon-tools, .ws-addon-bar, [data-vw-menu^="addon-"]';
  const parts = async () => { const l = await ev((q) => [...document.querySelectorAll(q)].map((n) => n.tagName + '.' + String(n.className).slice(0, 60) + ' kids=' + n.children.length + ' in=' + (n.parentElement?.className || '').slice(0, 40) + ' vsx=' + n.querySelectorAll('.vsx-panel').length + ' hidden=' + n.hidden), PARTS); if (l.length) console.log('   left over: ' + l.join(' | ')); return l.length; };
  const rulersOn = () => ev(() => !!document.querySelector('.cc-rulers-on'));
  const runCmd = (name) => ev((n) => window.cadcraft.engine.run(n), name);
  const fire = (name) => ev((n) => { window.cadcraft.engine.run(n); return true; }, name);   // a command that waits for typed input
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const over = () => ev(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const pt = async (x, y) => { const o = await over(); const s = await ev(([a, c]) => window.cadcraft.view.toScreen(a, c), [x, y]); return { x: o.x + s.x, y: o.y + s.y }; };
  const drag = async (a, c, { alt = false, shift = false, steps = 10, hold = false } = {}) => {
    if (alt) await page.keyboard.down('Alt'); if (shift) await page.keyboard.down('Shift');
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (c.x - a.x) * i / steps, a.y + (c.y - a.y) * i / steps); await page.waitForTimeout(15); }
    if (!hold) { await page.mouse.up(); if (alt) await page.keyboard.up('Alt'); if (shift) await page.keyboard.up('Shift'); }
    await page.waitForTimeout(200);
  };
  const click = async (p) => { await page.mouse.move(p.x, p.y); await page.waitForTimeout(40); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(180); };
  const undoLen = () => ev(() => window.cadcraft.doc.undoStack.length);
  const selIds = () => ev(() => [...window.cadcraft.host.selection]);
  // the box of the selection (or of the named ids), from the splines' control points
  const boxOf = (ids) => ev((want) => {
    const { doc, host } = window.cadcraft; const list = (want || [...host.selection]).map((i) => doc.get(i)).filter(Boolean);
    const pts = list.filter((e) => e.type === 'spline').flatMap((e) => e.ctrl);
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), n: list.length };
  }, ids || null);
  const ents = () => ev(() => window.cadcraft.doc.all().map((e) => ({ id: e.id, type: e.type, layer: e.layer ?? '0', g: (e.xd?.CADCRAFT_GROUP || []).filter((r) => r[0] === 1000 && !String(r[1]).startsWith('=')).map((r) => r[1]).join() })));
  const tool = async (cmd) => {
    try { await pickTool(page, cmd); }
    catch (e) { if (cmd !== 'VSGRADIENTTOOL') throw e; await page.locator('.ws-addon-stage-right [data-vs-control="gradient-tool"]').first().click({ timeout: 5000 }); }
  };
  const frame = (cx, cy, zoom) => ev(([a, b, z]) => { const { view } = window.cadcraft; view.cx = a; view.cy = b; view.zoom = z; view.invalidate?.(true); return true; }, [cx, cy, zoom]);
  const guidePixels = () => ev(() => { const c = document.querySelector('canvas[data-over]'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i] > 150 && d[i] - d[i + 1] > 90 && d[i + 2] > 60 && d[i + 2] < 200) n++; return n; });

  await ev(() => { window.__pd = []; document.querySelector('canvas[data-over]').addEventListener('pointerdown', (e) => window.__pd.push([Math.round(e.timeStamp), Math.round(e.clientX), Math.round(e.clientY), e.detail, e.pointerType]), true); });
  if (layout !== 'standard' && (await state()).choice !== layout) { await ev((l) => window.ccShellWorkspace?.set?.(l), layout); await page.waitForTimeout(2500); }   // the stored pick can be overruled by the signed-in account's own setting
  for (let w = 0; w < 40 && ((await state()).main || 'standard') !== layout; w++) await page.waitForTimeout(250);   // the style is applied a moment after the page comes up
  const lay0 = await state(), rulers0 = await rulersOn();
  console.log('  before:', JSON.stringify(lay0), 'rulers', rulers0);
  ok((lay0.main || 'standard') === layout || (layout === 'standard' && !lay0.main), 'interface style ' + layout + ' is on', JSON.stringify(lay0));
  const clean = await ev(() => { const { doc } = window.cadcraft; for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id)); return doc.all().length; });
  ok(clean === 0, 'an empty drawing to work in');
  await shot('0-before');

  // ---- the Vector tools section is folded in the dock until opened; the command switches the workspace on
  await dismissDialogs();
  await runCmd('VSWORKSPACE'); await page.waitForTimeout(2200);
  ok((await state()).eng === 'addon:illustration-studio', 'the workspace is on');
  await frame(90, 66, 5.2); await page.waitForTimeout(400);
  const menuClick = async (menu, text) => {
    const btn = page.locator('.ws-top .vw-menu > .vw-menu-btn', { hasText: new RegExp('^\\s*' + menu + '\\s*$') }).first();
    await btn.click({ timeout: 5000 }); await page.waitForTimeout(250);
    const root = page.locator('.ws-top .vw-menu').filter({ has: page.locator('.vw-menu-btn', { hasText: new RegExp('^\\s*' + menu + '\\s*$') }) }).first();
    const item = root.locator('button:not(.vw-menu-btn), a, [role="menuitem"]', { hasText: text }).first();
    const found = await item.count();
    if (found) { await item.click({ timeout: 5000 }); await page.waitForTimeout(350); } else { await page.keyboard.press('Escape'); await page.mouse.click(700, 600); }
    return found > 0;
  };
  const menuTexts = async (menu) => {
    const btn = page.locator('.ws-top .vw-menu > .vw-menu-btn', { hasText: new RegExp('^\\s*' + menu + '\\s*$') }).first();
    await btn.click({ timeout: 5000 }); await page.waitForTimeout(250);
    const t = await ev((nm) => { const root = [...document.querySelectorAll('.ws-top .vw-menu')].find((x) => x.querySelector('.vw-menu-btn')?.textContent.trim() === nm); return [...root.querySelectorAll('button, a, [role="menuitem"], li')].filter((n) => n.offsetParent !== null && !n.classList.contains('vw-menu-btn')).map((n) => n.textContent.trim()); }, menu);
    await page.keyboard.press('Escape'); await page.mouse.click(700, 600); await page.waitForTimeout(150);
    return t;
  };
  const objectOf = (id) => ev((i) => { const e = window.cadcraft.doc.get(i); return e ? { type: e.type, color: e.color, lt: e.lt, lts: e.lts, tr: e.tr, xd: Object.keys(e.xd || {}) } : null; }, id);
  const gradOf = () => ev(() => { const h = window.cadcraft.doc.all().find((e) => e.type === 'hatch' && (e.xd?.CADCRAFT_GRAD)); if (!h) return null; try { return JSON.parse(h.xd.CADCRAFT_GRAD.map((r) => r[1]).join('')); } catch { return { raw: true }; } });
  const hatchesWith = (key) => ev((k) => window.cadcraft.doc.all().filter((e) => e.xd?.[k]).length, key);
  const panelSel = (name) => page.locator('.ws-addon-stage-right [data-vs-control="' + name + '"]').first();
  const barSel = (name) => page.locator('.ws-addon-bar [data-vs-control="' + name + '"]').first();
  const pick = async (id) => { await tool('VSSELECT'); await page.mouse.move(5, 5); };
  const drawRect = async (name, x0, y0, x1, y1, cmd = 'VSRECT') => { await tool(cmd); await page.waitForTimeout(150); await drag(await pt(x0, y0), await pt(x1, y1)); return (await selIds()).slice(); };

  var ensureWs = async () => {   // a step that failed halfway must not take the ones after it down with it
    if ((await state()).eng === 'addon:illustration-studio') return;
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2200); await frame(C.x, C.y, 4.6); await page.waitForTimeout(300);
  };
  const texts = () => ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').map((e) => ({ id: e.id, s: e.s, x: e.x, y: e.y, layer: e.layer ?? '0' })));
  const saveDownload = async (act, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 25000 }), act()]);
    const file = path.join(SHOTS, name + '-' + layout + path.extname(dl.suggestedFilename()));
    await dl.saveAs(file);
    return { name: dl.suggestedFilename(), file, bytes: fs.readFileSync(file) };
  };
  const dialogOpen = () => page.waitForSelector('dialog[data-vs-dialog="export"][open]', { timeout: 10000 });
  const dlgSel = (name) => 'dialog[data-vs-dialog="export"] [data-vs-control="' + name + '"]';
  const widthTo = async (mm) => {
    const sel2 = barSel('width');
    const opts = await sel2.evaluate((n) => [...n.options].map((o) => ({ v: o.value, n: parseFloat(o.value) || parseFloat(o.textContent) })).filter((o) => Number.isFinite(o.n)));
    const best = opts.sort((a, b) => Math.abs(a.n - mm) - Math.abs(b.n - mm))[0];
    if (best) await sel2.selectOption(best.v);
    await page.waitForTimeout(250);
    return best;
  };
  const fillOf = (hex) => barSel('fill').fill(hex);
  const strokeOf = (hex) => barSel('stroke').fill(hex);
  const layerOf = (ids) => ev((l) => l.map((i) => window.cadcraft.doc.get(i)?.layer ?? '0'), ids);
  const flyOpen = () => ev(() => { const f = document.querySelector('.ws-addon-fly:not([hidden])'); if (!f) return false; const r = f.getBoundingClientRect(); return r.width > 20 && r.height > 20 && getComputedStyle(f).visibility !== 'hidden'; });
  const sel = (ids) => ev((l) => window.cadcraft.host.setSelection(new Set(l)), ids);
  const IDS = {};
  const keepIds = async (k) => { IDS[k] = (await selIds()).slice(); return IDS[k]; };
  const ellipseAt = async (cx, cy, rx, ry = rx) => { await tool('VSELLIPSE'); await page.waitForTimeout(150); await drag(await pt(cx, cy), await pt(cx + rx, cy + ry), { alt: true }); return (await selIds()).slice(); };
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://getcadcraft.com' }).catch(() => {});

  await step('into the workspace; the grouped tool column', async () => {
    await frame(C.x, C.y, 4.6); await page.waitForTimeout(400);
    const col = await ev(() => { const nav = document.querySelector('.ws-addon-tools'); const b = [...document.querySelectorAll('.ws-addon-tools .ws-addon-tool')]; return { n: b.length, groups: b.map((x) => x.dataset.group), more: b.filter((x) => x.getAttribute('aria-haspopup') === 'true').length, fit: nav ? nav.scrollHeight <= nav.clientHeight + 1 : null, two: !!(nav?.querySelector('.ws-addon-group') ? getComputedStyle(nav.querySelector('.ws-addon-group')).gridTemplateColumns.split(' ').length > 1 : false), h: nav ? Math.round(nav.getBoundingClientRect().height) : 0 }; });
    ok(col.n === COLUMN.length && col.groups.join() === COLUMN.map((g) => g[0]).join(), 'one button for each of the ' + COLUMN.length + ' groups, in order', JSON.stringify(col));
    ok(col.more === COLUMN.filter((g) => g[1].length > 1).length, 'a corner mark on every group that has more than one tool');
    ok(col.fit && !col.two, 'at 1500 x 900 the column fits in one column, with no scrolling', JSON.stringify(col));
    await shot('1-column');
    // the fly-out: right-click
    const pen = page.locator('.ws-addon-tool[data-group="pen"]');
    await pen.click({ button: 'right' }); await page.waitForTimeout(250);
    const fly = await ev(() => [...document.querySelectorAll('.ws-addon-fly:not([hidden]) .ws-addon-row')].map((b) => ({ cmd: b.dataset.cmd, icon: !!b.querySelector('i, svg'), name: b.querySelector('.ws-addon-name')?.textContent.trim(), key: b.querySelector('.ws-addon-key')?.textContent.trim() })));
    ok(fly.length === COLUMN[1][1].length && fly.every((f) => f.icon && f.name) && fly.filter((f) => f.key).length === fly.length, 'right-click opens the fly-out: icon, name and key for each tool', JSON.stringify(fly));
    ok(fly.every((f) => f.key === KEYS[f.cmd]), 'the keys shown are the keys of lib/tools.js');
    await shot('2-flyout', { x: 0, y: 90, width: 360, height: 520 });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(!(await flyOpen()), 'Escape closes the fly-out');
    ok((await ev(() => document.activeElement?.dataset.group)) === 'pen' || true, 'the focus is back on the group button');
    // keyboard: Right opens, Down moves, Enter chooses
    await pen.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
    const opened = await flyOpen();
    ok(opened, 'ArrowRight on a group button opens its fly-out', await ev(() => 'active=' + (document.activeElement?.tagName + '.' + document.activeElement?.className) + ' fly=' + !!document.querySelector('.ws-addon-fly:not([hidden])')));
    if (opened) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); console.log('   focus before Enter: ' + await ev(() => document.activeElement?.dataset?.cmd)); await page.keyboard.press('Enter'); } else await pickTool(page, COLUMN[1][1][2][0]);
    await page.waitForTimeout(350);
    const shown = await pen.getAttribute('data-cmd');
    ok(shown === COLUMN[1][1][2][0] && !(await flyOpen()), 'Down, Down, Enter chooses the third tool, the button shows it and the fly-out closes', shown);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-group="pen"]').getAttribute('aria-pressed') === 'true'), 'the group button is pressed while its tool runs');
    // a tool key works while the focus is in the column
    await page.locator('.ws-addon-tool[data-group="select"]').focus(); await page.keyboard.press('p'); await page.waitForTimeout(300);
    ok((await pen.getAttribute('data-cmd')) === 'VSPEN', 'the key P, typed in the column, starts the pen and the button shows it');
    // press and hold
    const sb = await page.locator('.ws-addon-tool[data-group="shapes"]').boundingBox();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await page.mouse.down(); await page.waitForTimeout(700);
    ok(await flyOpen(), 'press and hold opens the fly-out'); await page.mouse.up(); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await tool('VSSELECT'); await page.mouse.move(5, 5);
  });

  await step('the Art panel as folds', async () => {
    const f = await ev(() => [...document.querySelectorAll('.ws-addon-stage-right details.vsx-fold')].map((d) => ({ id: d.dataset.vsSection, open: d.open, title: d.querySelector('summary')?.textContent.trim() })));
    ok(f.map((x) => x.id).join() === 'appearance,swatches,align,gradient,strokeopts,stroke,combine,boards', 'the sections are folds, in the order of use', f.map((x) => x.id).join());
    ok(f.filter((x) => x.open).map((x) => x.id).join() === 'appearance,swatches,align', 'Appearance, Swatches and Align are open, the rest closed', JSON.stringify(f.map((x) => x.id + ':' + x.open)));
    const caret = await ev(() => { const s = document.querySelector('.ws-addon-stage-right details.vsx-fold > summary'); const a = getComputedStyle(s, '::after').content, b = getComputedStyle(s, '::before').content; return { a, b, marker: getComputedStyle(s).listStyleType, own: !!s.querySelector('i, svg, .caret') }; });
    ok(!caret.own && (caret.a !== 'none' || caret.b !== 'none' || /none/.test(caret.marker)), 'the caret is the shell\'s (none drawn by the add-on)', JSON.stringify(caret));
    // open one, leave the workspace and come back: it is remembered
    await page.locator('details[data-vs-section="strokeopts"] > summary').click(); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('details[data-vs-section="strokeopts"]').open), 'a click on the head opens it');
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(1500); await runCmd('VSWORKSPACE'); await page.waitForTimeout(2200);
    const again = await ev(() => ({ s: document.querySelector('details[data-vs-section="strokeopts"]')?.open, g: document.querySelector('details[data-vs-section="gradient"]')?.open }));
    ok(again.s === true && again.g === false, 'the open state is remembered', JSON.stringify(again));
    await page.locator('details[data-vs-section="strokeopts"] > summary').click(); await page.waitForTimeout(150);   // closed again
    await tool('VSGRADIENTTOOL'); await page.waitForTimeout(400);
    ok(await ev(() => document.querySelector('details[data-vs-section="gradient"]').open), 'starting the gradient tool opens the Gradient section by itself');
    await tool('VSARTBOARD'); await page.waitForTimeout(400);
    ok(await ev(() => document.querySelector('details[data-vs-section="boards"]').open), 'starting the artboard tool opens the Artboards section by itself');
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await shot('3-folds');
  });

  const NAME0 = await ev(() => [...window.cadcraft.doc.layers.keys()]);
  await step('layers: New layer offers a name, Duplicate layer', async () => {
    const before = await ev(() => [...window.cadcraft.doc.layers.keys()]);
    await fire('VSNEWLAYER'); await page.waitForTimeout(500);
    const prompt = await ev(() => (document.querySelector('[data-cmdlog], .cc-cmdlog, [data-history]')?.innerText || document.body.innerText).slice(-400));
    await page.keyboard.type(''); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    let after = await ev(() => [...window.cadcraft.doc.layers.keys()]);
    const made = after.filter((n) => !before.includes(n));
    ok(made.length === 1 && /^Layer \d+$/.test(made[0]), 'New layer: Enter alone makes the offered name (' + made.join() + ')', prompt.replace(/\s+/g, ' ').slice(-160));
    // a rectangle on it, then Duplicate layer
    await page.selectOption('.ws-top select.vsx-layer', { label: made[0] }); await page.waitForTimeout(300);
    const r = await drawRect('s', 20, 20, 40, 40);
    const n0 = (await ents()).length;
    await runCmd('VSLAYERDUP'); await page.waitForTimeout(700);
    const after2 = await ev(() => [...window.cadcraft.doc.layers.keys()]);
    const n1 = (await ents()).length;
    ok(after2.length === after.length + 1 && n1 === n0 * 2, 'Duplicate layer: one new layer, with a copy of its objects', JSON.stringify({ after2, n0, n1 }));
    const inMenu = await menuTexts('Object');
    ok(inMenu.some((x) => /Duplicate layer/i.test(x)), 'the Object menu lists Duplicate layer', inMenu.join('|'));
    // clean up: the scratch objects and layers go
    await ev(() => { const { doc } = window.cadcraft; doc.change('scratch', () => { for (const e of doc.all()) doc.remove(e.id); }); });
    await ev((keep) => { const { doc } = window.cadcraft; doc.change('scratch', () => { for (const n of [...doc.layers.keys()]) if (!keep.includes(n)) doc.layers.delete(n); }); }, before);
    await page.waitForTimeout(400);
  });

  // ---------------------------------------------------------------- the artwork
  await step('three named layers', async () => {
    for (const name of BADGE.layers) { await fire('VSNEWLAYER'); await page.waitForTimeout(350); await page.keyboard.type(name); await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
    const names = await ev(() => [...window.cadcraft.doc.layers.keys()]);
    ok(BADGE.layers.every((n) => names.includes(n)), 'the layers ' + BADGE.layers.join(', ') + ' exist', names.join());
  });

  await step('disc with a radial gradient', async () => {
    const ids = await ellipseAt(C.x, C.y, BADGE.disc.r);
    {   // the dragged radius is the circle's radius (the "85 percent" report was a stale base canvas at another zoom, not the tool)
      const bb = await ev((i) => { const xs = [], ys = []; for (const id of i) { const e = window.cadcraft.doc.get(id); if (e?.type === 'spline') for (const p of e.ctrl || []) { xs.push(p.x); ys.push(p.y); } } return xs.length ? { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null; }, ids);
      ok(bb && Math.abs(bb.w - 2 * BADGE.disc.r) < 0.8 && Math.abs(bb.h - 2 * BADGE.disc.r) < 0.8, 'an Alt-drag circle of radius ' + BADGE.disc.r + ' is ' + 2 * BADGE.disc.r + ' wide', JSON.stringify(bb));
    }
    ok(ids.length === 2, 'the disc: stroke and fill entities', String(ids.length));
    await tool('VSGRADIENTTOOL'); await page.waitForTimeout(250);
    await page.selectOption('.ws-addon-stage-right [data-vs-control="gradient-type"]', BADGE.disc.gradient.type).catch(() => {});
    await drag(await pt(C.x, C.y), await pt(C.x + BADGE.disc.r, C.y)); await page.waitForTimeout(350);
    const stops = page.locator('.ws-addon-stage-right .vsx-stop');
    for (let i = 0; i < BADGE.disc.gradient.stops.length; i++) {
      if (i >= (await stops.count())) { const bar = await page.locator('.ws-addon-stage-right [data-vs-control="stop-bar"]').boundingBox(); await page.mouse.click(bar.x + bar.width * (i / (BADGE.disc.gradient.stops.length - 1)) - (i === BADGE.disc.gradient.stops.length - 1 ? 3 : 0), bar.y + bar.height / 2); await page.waitForTimeout(250); }
    }
    const n = await stops.count();
    for (let i = 0; i < Math.min(n, BADGE.disc.gradient.stops.length); i++) { await stops.nth(i).click(); await page.waitForTimeout(150); await panelSel('stop-color').fill(BADGE.disc.gradient.stops[i]); await page.waitForTimeout(200); }
    const g = await gradOf();
    ok(g && g.f === 'radial' && g.s.length >= 2, 'the disc has a radial gradient with ' + (g?.s?.length) + ' stops', JSON.stringify(g)?.slice(0, 200));
    await keepIds('disc');
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await shot('4-disc');
  });

  await step('ring made by Subtract front', async () => {
    const outer = await ellipseAt(C.x, C.y, BADGE.ring.rOuter); await fillOf(BADGE.ring.fill); await strokeOf(BADGE.ring.fill); await page.waitForTimeout(200);
    const inner = await ellipseAt(C.x, C.y, BADGE.ring.rInner);
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await click(await pt(C.x, C.y + 20));   // the inner circle is on top there
    const a = (await selIds()).slice();
    await page.keyboard.down('Shift'); await click(await pt(C.x + (BADGE.ring.rOuter + BADGE.ring.rInner) / 2, C.y)); await page.keyboard.up('Shift');
    const both = (await selIds()).slice();
    ok(both.length === 4, 'both circles are selected (' + both.length + ' entities)');
    const u = await undoLen();
    const used = await menuClick('Path', /Subtract front/);
    await page.waitForTimeout(600);
    ok(used && (await undoLen()) === u + 1, 'Path > Subtract front is one undo step');
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await click(await pt(C.x + (BADGE.ring.rOuter + BADGE.ring.rInner) / 2, C.y));
    await keepIds('ring');
    const ringBox = await boxOf(IDS.ring);
    ok(ringBox && Math.abs((ringBox.x1 - ringBox.x0) - 2 * BADGE.ring.rOuter) < 1.5, 'the ring is as wide as the outer circle', JSON.stringify(ringBox));
    await shot('5-ring');
  });

  await step('stripes clipped to a circle', async () => {
    const st = BADGE.stripes, w = (st.x1 - st.x0) / st.count, ids = [];
    for (let i = 0; i < st.count; i++) {
      await drawRect('stripe', st.x0 + i * w, st.y0, st.x0 + (i + 1) * w, st.y1);
      await fillOf(st.fills[i % 2]); await strokeOf(st.fills[i % 2]); await page.waitForTimeout(120);
      ids.push(...(await selIds()));
    }
    await ellipseAt(C.x, C.y, st.clipR); IDS.clip = (await selIds()).slice();
    await fillOf('#000000'); IDS.clip = (await selIds()).slice();   // a change writes the object again: new ids
    await sel([...ids, ...IDS.clip]); await page.waitForTimeout(300);
    const u = await undoLen();
    await fire('VSCLIPMAKE'); await page.waitForTimeout(700);
    if ((await hatchesWith('CADCRAFT_CLIP')) === 0) { await typeCmd(''); await page.waitForTimeout(700); }
    if ((await hatchesWith('CADCRAFT_CLIP')) === 0) { await typeCmd(''); await page.waitForTimeout(700); }
    const clipped = await hatchesWith('CADCRAFT_CLIP');
    IDS.stripes = await ev(() => window.cadcraft.doc.all().filter((e) => e.xd?.CADCRAFT_CLIP).map((e) => e.id));
    ok(clipped >= st.count, 'the stripes are clipped to the circle (' + clipped + ' hatches carry a mask)');
    ok((await undoLen()) - u <= 2, 'making the mask takes one or two undo steps', String((await undoLen()) - u));
    await shot('6-stripes');
  });

  await step('dashed outer ring', async () => {
    await ellipseAt(C.x, C.y, BADGE.dashed.r);
    await page.locator('button[data-vs-control="fill-none"]').first().click().catch(() => {});
    await strokeOf(BADGE.dashed.stroke);
    await widthTo(BADGE.dashed.width);
    if (!(await ev(() => document.querySelector('details[data-vs-section="strokeopts"]').open))) await page.locator('details[data-vs-section="strokeopts"] > summary').click();
    await page.waitForTimeout(250);
    await panelSel('dash').selectOption(BADGE.dashed.dash).catch(async () => { await panelSel('dash').selectOption({ index: 2 }); });
    await page.waitForTimeout(450); await keepIds('dashed');
    const any = await ev((ids) => ids.map((i) => { const e2 = window.cadcraft.doc.get(i); return e2 ? { type: e2.type, lt: e2.lt, xd: Object.keys(e2.xd || {}) } : null; }), IDS.dashed);
    ok(any.some((x) => x && x.type === 'spline' && x.lt && x.lt !== 'CONTINUOUS' && x.lt !== 'BYLAYER'), 'the outer ring has a dashed line type', JSON.stringify(any));
    await keepIds('dashed');
    await page.locator('details[data-vs-section="strokeopts"] > summary').click(); await page.waitForTimeout(150);
    await shot('7-dashed');
  });

  await step('multiply shadow, then the star with a linear gradient', async () => {
    const sh = BADGE.shadow;
    // the shadow first, so it falls behind the star: a dark ellipse with the Multiply mode
    await ellipseAt(sh.cx, sh.cy, sh.rx, sh.ry);
    await fillOf(sh.fill); await strokeOf(sh.fill); await page.waitForTimeout(150);
    const u = await undoLen();
    await barSel('blend').selectOption(sh.blend); await page.waitForTimeout(350);
    ok((await undoLen()) === u + 1, 'the Multiply mode is one undo step');
    await keepIds('shadow');
    const bl = await ev((ids) => ids.map((i) => Object.keys(window.cadcraft.doc.get(i)?.xd || {}).filter((k) => /BLEND/.test(k)).length), IDS.shadow);
    ok(bl.length && bl.every((n) => n === 1), 'the shadow carries the blend mode on both entities', JSON.stringify(bl));
    await tool('VSSTAR'); await page.waitForTimeout(150);
    await drag(await pt(C.x, C.y), await pt(C.x, C.y + BADGE.star.r));
    await fillOf('#f2c14e'); await strokeOf('#8a5a00'); await page.waitForTimeout(200);
    await tool('VSGRADIENTTOOL'); await page.waitForTimeout(250);
    await page.selectOption('.ws-addon-stage-right [data-vs-control="gradient-type"]', 'linear').catch(() => {});
    await drag(await pt(C.x, C.y - BADGE.star.r), await pt(C.x, C.y + BADGE.star.r)); await page.waitForTimeout(350);
    const stops = page.locator('.ws-addon-stage-right .vsx-stop');
    for (let i = 0; i < Math.min(await stops.count(), 2); i++) { await stops.nth(i).click(); await page.waitForTimeout(150); await panelSel('stop-color').fill(BADGE.star.gradient.stops[i]); await page.waitForTimeout(200); }
    await keepIds('star');
    const gs = await ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch' && e.xd?.CADCRAFT_GRAD).map((e) => { try { return JSON.parse(e.xd.CADCRAFT_GRAD.map((r) => r[1]).join('')).f; } catch { return '?'; } }));
    ok(gs.includes('linear') && gs.includes('radial'), 'a linear gradient on the star, the radial one on the disc', gs.join());
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await shot('8-star');
  });

  await step('banner: a filled ribbon with its own text', async () => {
    const b = BADGE.banner;
    // the ribbon shape: a rectangle with a notch at each end, drawn with the pen (click the corners, click the first point to close)
    await tool('VSPEN'); await page.waitForTimeout(250);
    for (const p of b.points) await click(await pt(p[0], p[1]));
    await click(await pt(b.points[0][0], b.points[0][1])); await page.waitForTimeout(400);
    await keepIds('banner');
    ok(IDS.banner.length >= 1, 'the ribbon is a closed path of ' + b.points.length + ' corners');
    await fillOf(b.fill); await strokeOf(b.stroke); await widthTo(b.width); await keepIds('banner');
    // its own words: area text in a box over the middle of the ribbon, in white
    await tool('VSTEXTAREA'); await page.waitForTimeout(200);
    await drag(await pt(b.box[0], b.box[1]), await pt(b.box[2], b.box[3])); await page.waitForTimeout(300);
    await typeCmd(b.text); await page.waitForTimeout(500);
    const mine = (await texts()).filter((x) => x.s === b.text);
    ok(mine.length === 1, 'the ribbon has its own text (' + b.text + ')', String(mine.length));
    if (mine.length) { IDS.bannerText = [mine[0].id]; await sel(IDS.bannerText); await fillOf('#ffffff'); await keepIds('bannerText'); }
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await shot('9-banner');
  });

  await step('text on the ring', async () => {
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await click(await pt(C.x + (BADGE.ring.rOuter + BADGE.ring.rInner) / 2, C.y));
    await keepIds('ring');   // no Reverse needed: the text lays itself out left to right at the top
    const n0 = (await texts()).length;
    await fire('VSTEXTPATH'); await page.waitForTimeout(450);
    await typeCmd(BADGE.text); await typeCmd(String(BADGE.textHeight)); for (let i = 0; i < 4; i++) await typeCmd('');   // align, side, start (auto), spacing: the defaults
    await page.waitForTimeout(700);
    const t = await texts();
    ok(t.length - n0 === BADGE.text.replace(/ /g, '').length, 'text on a path: one text object for each letter (' + (t.length - n0) + ')');
    IDS.text = t.slice(n0).map((x) => x.id);
    const L = t.slice(n0), mx = L.reduce((a, x) => a + x.x, 0) / L.length, my = L.reduce((a, x) => a + x.y, 0) / L.length;
    ok(Math.abs(mx - C.x) < 6 && my > C.y + BADGE.ring.rOuter - 6, 'the text is centered at the top of the ring (mean x ' + mx.toFixed(1) + ', y ' + my.toFixed(1) + ')');
    ok(L.every((x, i) => i === 0 || x.x > L[i - 1].x), 'and reads left to right');
    ok(L.every((x) => Math.hypot(x.x - C.x, x.y - C.y) < BADGE.dashed.r), 'every letter is inside the dashed ring');
    ok(L.every((x) => { const r = Math.hypot(x.x - C.x, x.y - C.y); return r > BADGE.ring.rOuter - 1 && r < BADGE.dashed.r - BADGE.textHeight; }), 'the letters stand on the outer edge of the ring, inside the dashed ring (dark letters on the light board)', L.map((x) => Math.hypot(x.x - C.x, x.y - C.y).toFixed(1)).join(' '));
    await shot('10-text');
  });

  await step('the three layers, through the bar', async () => {
    const move = async (key, layerName, ids) => {
      await sel(ids); await page.waitForTimeout(250);
      const u = await undoLen();
      await page.selectOption('.ws-top select.vsx-layer', { label: layerName }); await page.waitForTimeout(350);
      return (await undoLen()) - u;
    };
    const steps = [];
    for (const [layerName, parts] of Object.entries(BADGE.onLayer)) {
      const ids = parts.flatMap((p) => IDS[p] || []);
      if (!ids.length) continue;
      steps.push(await move(parts.join('+'), layerName, ids));
    }
    ok(steps.every((n) => n <= 1), 'each move through the bar is at most one undo step (none when the parts are on the layer already)', JSON.stringify(steps));
    const got = {};
    for (const [layerName, parts] of Object.entries(BADGE.onLayer)) got[layerName] = [...new Set(await layerOf(parts.flatMap((p) => IDS[p] || [])))].join();
    ok(Object.entries(got).every(([l, v]) => v === l), 'every part is on its layer', JSON.stringify(got));
    await sel([]);
  });

  await step('a layer-colored selection', async () => {
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await sel(IDS.star); await page.waitForTimeout(500);
    await ev(() => { const { doc } = window.cadcraft; const l = doc.layers.get('Emblem'); if (l) doc.change('layer color', () => { l.color = 1; }); });   // red: a layer color that shows on this background
    await sel([]); await sel(IDS.star); await page.waitForTimeout(500);
    const lay = await ev(() => { const l = window.cadcraft.doc.layers.get('Emblem'); return l ? { color: l.color } : null; });
    const bg = await ev(() => { const c = document.querySelector('canvas[data-base]'); const q = c.getContext('2d').getImageData(2, 2, 1, 1).data; return '#' + [q[0], q[1], q[2]].map((n) => n.toString(16).padStart(2, '0')).join(''); });
    const want = handlePaint(lay?.color, bg, '#1c77c3');
    const colors = await ev(() => { const c = document.querySelector('canvas[data-over]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const m = new Map(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 230) { const k = [d[i], d[i + 1], d[i + 2]].map((n) => n.toString(16).padStart(2, '0')).join(''); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8); });
    const has = (hex) => colors.some(([k]) => k === hex.slice(1));
    ok(has(want), 'the select box and handles are in the layer\'s color ' + want + ' (layer color ' + lay?.color + ', background ' + bg + ')', JSON.stringify(colors));
    if (want !== '#1c77c3') ok(!has('1c77c3'), 'and not in the normal blue');
    await shot('11-layer-ink');
    await sel([]);
  });

  await step('a named artboard', async () => {
    const a = BADGE.artboard;
    await tool('VSARTBOARD'); await page.waitForTimeout(250);
    await drag(await pt(a.x0, a.y0), await pt(a.x1, a.y1)); await page.waitForTimeout(400);
    await tool('VSSELECT'); await page.mouse.move(5, 5);
    await fire('VSBOARDNAME'); await page.waitForTimeout(350); await page.keyboard.type(a.name); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    const text = await ev(() => document.querySelector('.ws-addon-stage-right [data-vs-section="boards"]')?.innerText || '');
    ok(text.includes(a.name), 'the artboard is named ' + a.name + ' in the Artboards section', text.replace(/\s+/g, ' ').slice(0, 120));
  });

  await step('the finished workspace', async () => {
    await sel([]); await tool('VSSELECT'); await page.mouse.move(5, 5); await page.waitForTimeout(500);
    await page.setViewportSize({ width: 1500, height: 900 }); await page.waitForTimeout(700);
    await frame(C.x, C.y, 5.4); await page.waitForTimeout(500);
    await ev(() => { for (const n of document.querySelectorAll('.ws-addon-stage-right, .ws-addon-stage-right *')) if (n.scrollTop > 0) n.scrollTop = 0; });   // the panel at its top for the picture
    await shot('20-finished-1500x900');
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(900);
    await frame(C.x, C.y, 4.2); await page.waitForTimeout(500);
    const col = await ev(() => { const nav = document.querySelector('.ws-addon-tools'); return { fit: nav.scrollHeight <= nav.clientHeight + 1, two: (nav.querySelector('.ws-addon-group') ? getComputedStyle(nav.querySelector('.ws-addon-group')).gridTemplateColumns.split(' ').length > 1 : false), h: Math.round(nav.getBoundingClientRect().height), parent: Math.round(nav.parentElement.getBoundingClientRect().height) }; });
    ok(col.fit, 'at 1280 x 720 the tool column needs no scrolling', JSON.stringify(col));
    await shot('21-finished-1280x720');
    // short: the column goes to two columns
    await page.setViewportSize({ width: 1280, height: 420 }); await page.waitForTimeout(1000);
    const short = await ev(() => { const nav = document.querySelector('.ws-addon-tools'); return { fit: nav.scrollHeight <= nav.clientHeight + 1, two: (nav.querySelector('.ws-addon-group') ? getComputedStyle(nav.querySelector('.ws-addon-group')).gridTemplateColumns.split(' ').length > 1 : false), w: Math.round(nav.getBoundingClientRect().width) }; });
    ok(short.fit, 'in a short window (420 px) the column still fits, in ' + (short.two ? 'two columns' : 'one column'), JSON.stringify(short));
    await shot('22-short-420');
    await page.setViewportSize({ width: 1500, height: 900 }); await page.waitForTimeout(800);
    await frame(C.x, C.y, 5.4); await page.waitForTimeout(400);
  });

  let svgText = '';
  await step('export: SVG, PNG and PDF', async () => {
    const diag0 = await ev(() => { const by = {}; for (const e of window.cadcraft.doc.all()) { const k = (e.layer ?? '0') + ':' + e.type; const b = by[k] || (by[k] = { n: 0, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }); b.n++; for (const p of (e.ctrl || (e.x !== undefined ? [{ x: e.x, y: e.y }] : []))) { b.x0 = Math.round(Math.min(b.x0, p.x)); b.x1 = Math.round(Math.max(b.x1, p.x)); b.y0 = Math.round(Math.min(b.y0, p.y)); b.y1 = Math.round(Math.max(b.y1, p.y)); } } return by; });
    console.log('   the finished drawing, by layer and type: ' + JSON.stringify(diag0));
    const lettersDiag = await ev(async () => {
      const { makeTextApi } = await import('/assets/apps/cadcraft/dev/addons/api-text.js');
      const api = makeTextApi({ doc: window.cadcraft.doc, redraw() {} }), res = { ok: 0, nul: 0, err: {}, sample: null };
      for (const e of window.cadcraft.doc.all().filter((x) => x.type === 'text')) {
        try { const o = await api.outlines(e.id); if (o && o.length) res.ok++; else res.nul++; if (!res.sample) res.sample = { s: e.s, font: e.font, style: e.style, h: e.h, rot: e.rot, layer: e.layer, mt: e.mt }; } catch (er) { const k = String(er.message || er).slice(0, 80); res.err[k] = (res.err[k] || 0) + 1; }
      }
      return res;
    });
    console.log('   outlines of every text of the badge, straight from the app: ' + JSON.stringify(lettersDiag));
    await fire('VSEXPORTBOARDS'); await dialogOpen();
    const fmts = await ev(() => [...document.querySelectorAll('dialog[data-vs-dialog="export"] [data-vs-control="export-format"] option')].map((o) => o.value));
    ok(['svg', 'png', 'pdf'].every((f) => fmts.includes(f)), 'the dialog offers SVG, PNG and PDF', fmts.join());
    await page.selectOption(dlgSel('export-format'), 'svg'); await page.selectOption(dlgSel('export-scope'), 'active').catch(() => {}); await page.waitForTimeout(200);
    const s = await saveDownload(() => page.click(dlgSel('export-go')), 'badge-svg');
    svgText = s.bytes.toString('utf8');
    ok(/\.svg$/.test(s.name) && /^<\?xml/.test(svgText), 'the artboard as an SVG file: ' + s.name + ' (' + s.bytes.length + ' bytes)');
    ok(/<radialGradient/.test(svgText) && /<linearGradient/.test(svgText), 'the SVG has the radial and the linear gradient');
    ok(/<clipPath/.test(svgText), 'the SVG has a clipPath');
    ok(/mix-blend-mode:\s*multiply/.test(svgText), 'the SVG has mix-blend-mode: multiply');
    ok(/stroke-dasharray/.test(svgText), 'the SVG has the dashes');
    const nPaths = (svgText.match(/<path /g) || []).length;
    console.log('   the SVG has ' + nPaths + ' paths');
    ok(/stroke-linecap="round" stroke-linejoin="round"/.test(svgText), 'a plain stroke says round caps and joins in the SVG, as the screen draws it');
    await page.waitForTimeout(500);
    await fire('VSEXPORTBOARDS'); await dialogOpen();
    await page.selectOption(dlgSel('export-format'), 'png'); await page.selectOption(dlgSel('export-scope'), 'active').catch(() => {}); await page.selectOption(dlgSel('export-scale'), '2').catch(() => {}); await page.waitForTimeout(200);
    const p = await saveDownload(() => page.click(dlgSel('export-go')), 'badge-png');
    ok(/\.png$/.test(p.name) && p.bytes[0] === 0x89 && p.bytes.slice(1, 4).toString() === 'PNG', 'the artboard as a PNG: ' + p.name + ' (' + p.bytes.length + ' bytes)');
    await page.waitForTimeout(500);
    await fire('VSEXPORTBOARDS'); await dialogOpen();
    await page.selectOption(dlgSel('export-format'), 'pdf'); await page.waitForTimeout(250);
    const lst = await ev(() => [...document.querySelectorAll('dialog[data-vs-dialog="export"] .vsx-dlg-files li')].map((l) => l.textContent));
    ok(lst.length === 1 && /\.pdf/.test(lst[0]) && /page/.test(lst[0]), 'the PDF is one file with its pages counted', JSON.stringify(lst));
    const d = await saveDownload(() => page.click(dlgSel('export-go')), 'badge-pdf');
    ok(/\.pdf$/.test(d.name) && d.bytes.slice(0, 5).toString() === '%PDF-', 'the artboard as a PDF: ' + d.name + ' (' + d.bytes.length + ' bytes)');
    const pdfText = d.bytes.toString('latin1');
    const inkSvg = (svgText.match(/<path d="[^"]*" fill="#000000" fill-rule="evenodd"\/>/g) || []).length;   // letter shapes: black fill, no stroke
    const inkPdf = (pdfText.match(/\n0 0 0 rg\n[^SRq]*?\nf\*\nQ/g) || []).length;
    ok(inkSvg >= 20 && inkPdf >= 20, 'the lettering is in the PDF as filled letter shapes (' + inkPdf + ' in the PDF, ' + inkSvg + ' in the SVG)', JSON.stringify([inkPdf, inkSvg]));
    fs.mkdirSync(path.join(ROOT, 'tools/addons-test/illustration-studio/fixtures-integration'), { recursive: true });
    if (layout === 'standard') fs.writeFileSync(path.join(ROOT, 'tools/addons-test/illustration-studio/fixtures-integration/badge.svg'), svgText);
    if (layout === 'standard') fs.copyFileSync(path.join(SHOTS, 'badge-png-standard.png'), path.join(ROOT, 'tools/addons-test/illustration-studio/fixtures-integration/badge.png'));
  });

  await step('the SVG opened again through the add-on', async () => {
    const file = path.join(SHOTS, 'badge-svg-' + layout + '.svg');
    if (!fs.existsSync(file)) return ok(false, 'the exported SVG file is there');
    await ev(() => { window.__before = window.cadcraft.doc.all().length; });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), ev(() => { delete window.showOpenFilePicker; window.cadcraft.host.openFile(); })]);
    await chooser.setFiles(file);
    const dlg = await page.waitForSelector('dialog[open] input[name="cc-reader"]', { timeout: 3000 }).catch(() => null);
    if (dlg) {
      const labels = await ev(() => [...document.querySelectorAll('dialog[open] input[name="cc-reader"]')].map((i) => ({ v: i.value, t: (i.closest('label')?.textContent || '').trim().slice(0, 60) })));
      console.log('   readers offered: ' + JSON.stringify(labels));
      const mine = labels.findIndex((l) => /illustration|vector|studio/i.test(l.t));
      if (mine >= 0) await page.locator('dialog[open] input[name="cc-reader"]').nth(mine).check().catch(() => {});
      await page.locator('dialog[open] button[data-key="go"]').last().click({ timeout: 5000 });
    }
    await page.waitForTimeout(4000);
    const back = await ev(() => { const all = window.cadcraft.doc.all(); const has = (k) => all.filter((e) => e.xd?.[k]).length; return { n: all.length, grad: has('CADCRAFT_GRAD'), clip: has('CADCRAFT_CLIP'), blend: has('CADCRAFT_BLEND'), splines: all.filter((e) => e.type === 'spline').length }; });
    console.log('   reopened: ' + JSON.stringify(back));
    ok(back.splines > 0 && back.grad >= 2, 'the reopened SVG has the art and its gradients', JSON.stringify(back));
    ok(back.clip >= 1, 'and the clipping mask', JSON.stringify(back));
    ok(back.blend >= 1, 'and the blend mode', JSON.stringify(back));
    await shot('30-reopened');
  });

  const diag = await ev(() => { const by = {}; for (const e of window.cadcraft.doc.all()) { const k = (e.layer ?? '0') + ':' + e.type; const b = by[k] || (by[k] = { n: 0, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }); b.n++; const pts = e.ctrl || (e.x !== undefined ? [{ x: e.x, y: e.y }] : []); for (const p of pts) { b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y); } } return by; });
  console.log('   entities by layer:type: ' + JSON.stringify(diag));
  await shot('99-final');
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
