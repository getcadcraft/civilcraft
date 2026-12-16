#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-appearance.mjs — the appearance lane of Illustration Studio 0.3.0 (gradient editor and tool, blend, clipping masks, stroke options, swatches, appearance copy and paste) in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on. The add-on folder addons/illustration-studio/ goes into THIS throwaway browser only, as an unsigned package with the developer
 * switch on (localStorage cc-addons-dev), the way tools/addons-test/browser-view-api.mjs does it. Screenshots: tmp/vx/studio/appearance/.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-appearance.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/appearance'); fs.mkdirSync(SHOTS, { recursive: true });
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
  const step = async (name, fn) => { console.log('— ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL step "' + name + '" threw: ' + String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 700)); await shot('x-' + name.replace(/\W+/g, '-').slice(0, 24)).catch(() => {}); } };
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

  let A, B, C;
  await step('three rectangles', async () => {
    A = await drawRect('A', 10, 70, 70, 120);
    B = await drawRect('B', 50, 40, 120, 100);
    C = await drawRect('C', 30, 55, 90, 95);
    ok(A.length === 2 && B.length === 2 && C.length === 2, 'three rectangles drawn with the tool (two entities each)', JSON.stringify([A.length, B.length, C.length]));
    await shot('1-start');
  });
  const clickOn = async (x, y, shift = false) => { await tool('VSSELECT'); await page.mouse.move(5, 5); if (shift) await page.keyboard.down('Shift'); await click(await pt(x, y)); if (shift) await page.keyboard.up('Shift'); };

  await step('the panel has the new sections and the bar a Blend field', async () => {
    const heads = await ev(() => [...document.querySelectorAll('.ws-addon-stage-right .vsx-fold-head')].map((n) => n.textContent.trim()));
    ok(['Appearance', 'Gradient', 'Stroke options', 'Swatches'].every((h) => heads.includes(h)), 'Art panel sections: ' + heads.join(', '));
    await ev(() => document.querySelectorAll('details[data-vs-section]').forEach((d) => { d.open = true; }));   // the sections are folds (VX.5e): the test works in all of them
    await page.waitForTimeout(200);
    ok((await barSel('blend').count()) === 1, 'the control bar has a Blend field');
    const cls = await ev(() => [...document.querySelectorAll('.ws-addon-stage-right .vsx-panel')].filter((p) => ['Appearance', 'Gradient', 'Stroke options', 'Swatches'].includes(p.closest('details')?.querySelector(':scope > summary')?.textContent.trim())).flatMap((p) => [...p.querySelectorAll('select, input, button')]).filter((n) => /vsx|field-cc|btn-/.test(n.className) === false).map((n) => n.tagName + '.' + n.className).slice(0, 5));
    ok(cls.length === 0, 'every control in the panel carries a site or add-on layout class', cls.join());
  });

  await step('blend mode and opacity', async () => {
    await clickOn(15, 115);   // only A is under this point
    A = (await selIds()).slice();
    let u = await undoLen();
    await barSel('blend').selectOption('multiply'); await page.waitForTimeout(300);
    ok((await undoLen()) === u + 1, 'choosing a blend mode is one undo step');
    const ids = await selIds();
    const keys = await ev((l) => l.map((i) => Object.keys(window.cadcraft.doc.get(i)?.xd || {}).filter((k) => /BLEND/.test(k)).length), ids);
    ok(ids.length === 2 && keys.every((n) => n === 1), 'both entities of the object carry the mode (CADCRAFT_BLEND)', JSON.stringify(keys));
    ok((await panelSel('blend').inputValue()) === 'multiply', 'the panel field shows Multiply too');
    u = await undoLen();
    const op = page.locator('.ws-addon-stage-right [data-vs-control="panel-opacity"]').first();
    await op.fill('60'); await op.press('Enter'); await op.blur(); await page.waitForTimeout(300);
    ok((await undoLen()) === u + 1, 'opacity is one undo step');
    ok((await objectOf((await selIds())[0])).tr === 40, 'opacity 60 percent = 40 percent transparent');
    // a mixed selection says Mixed
    await clickOn(115, 95, true); await page.waitForTimeout(300);   // B (only B is there, shift adds it)
    const mixed = await ev(() => ({ blend: document.querySelector('.ws-addon-bar [data-vs-control="blend"]').selectedOptions[0]?.textContent, ph: document.querySelector('.ws-addon-stage-right [data-vs-control="panel-opacity"]').placeholder }));
    ok(mixed.blend === 'Mixed' && mixed.ph === 'Mixed', 'a mixed selection shows Mixed in the blend field and the opacity field', JSON.stringify(mixed));
    await shot('2-blend-mixed');
    await clickOn(15, 115);
    await barSel('blend').selectOption('normal'); await page.waitForTimeout(250);
    const op2 = page.locator('.ws-addon-stage-right [data-vs-control="panel-opacity"]').first();
    await op2.fill('100'); await op2.press('Enter'); await op2.blur(); await page.waitForTimeout(250);
    ok((await objectOf((await selIds())[0])).tr === 0 || (await objectOf((await selIds())[0])).tr === undefined, 'and back to normal, fully opaque');
  });

  await step('gradient editor', async () => {
    await clickOn(15, 115);
    let u = await undoLen();
    await panelSel('gradient-type').selectOption('linear'); await page.waitForTimeout(350);
    ok((await undoLen()) === u + 1, 'choosing Linear is one undo step');
    let g = await gradOf();
    ok(g && !g.raw, 'the object now has a gradient (CADCRAFT_GRAD)', JSON.stringify(g));
    const track = page.locator('.ws-addon-stage-right .vsx-stoptrack').first();
    await track.scrollIntoViewIfNeeded();
    await shot('3-gradient-panel');
    const box = await track.boundingBox();
    ok(await page.locator('.ws-addon-stage-right .vsx-stop').count() === 2, 'the stop bar shows two stops');
    u = await undoLen();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2); await page.waitForTimeout(350);
    ok(await page.locator('.ws-addon-stage-right .vsx-stop').count() === 3, 'a click on the bar adds a stop');
    ok((await undoLen()) === u + 1, 'adding a stop is one undo step');
    // the new stop's color and opacity and position
    await page.locator('.ws-addon-stage-right [data-vs-control="stop-color"]').first().fill('#ff8800'); await page.waitForTimeout(300);
    await page.locator('.ws-addon-stage-right [data-vs-control="stop-opacity"]').first().fill('70'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await page.locator('.ws-addon-stage-right [data-vs-control="stop-position"]').first().fill('30'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    g = await gradOf();
    const raw = JSON.stringify(g);
    ok(/ff8800/i.test(raw) && /0\.3/.test(raw) && /0\.7/.test(raw), 'the stop has the color, position 30 percent and opacity 70 percent', raw);
    // drag a marker along the bar
    const m = page.locator('.ws-addon-stage-right .vsx-stop').nth(1);
    const mb = await m.boundingBox();
    u = await undoLen();
    await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, mb.y + mb.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(350);
    ok((await undoLen()) === u + 1, 'dragging a stop is one undo step');
    ok(/0\.[56]\d*/.test(JSON.stringify(await gradOf())), 'the stop moved to about 60 percent', JSON.stringify(await gradOf()));
    // drag a marker off the bar: removed
    const m2 = page.locator('.ws-addon-stage-right .vsx-stop').nth(1);
    const mb2 = await m2.boundingBox();
    await page.mouse.move(mb2.x + mb2.width / 2, mb2.y + mb2.height / 2); await page.mouse.down();
    await page.mouse.move(mb2.x + mb2.width / 2, mb2.y + 80, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(350);
    ok(await page.locator('.ws-addon-stage-right .vsx-stop').count() === 2, 'a stop dragged off the bar is removed (two are left)');
    // angle, reverse, radial
    const ang = page.locator('.ws-addon-stage-right [data-vs-control="gradient-angle"]').first();
    await ang.fill('45'); await ang.press('Enter'); await page.waitForTimeout(300);
    ok(/0\.78/.test(JSON.stringify(await gradOf())), 'angle 45 degrees is stored in radians', JSON.stringify(await gradOf()));
    const c0 = await ev(() => document.querySelector('.ws-addon-stage-right .vsx-stoptrack').style.background);
    await page.locator('.ws-addon-stage-right [data-vs-control="gradient-reverse"]').first().click(); await page.waitForTimeout(300);
    const c1 = await ev(() => document.querySelector('.ws-addon-stage-right .vsx-stoptrack').style.background);
    ok(c0 !== c1, 'Reverse turns the colors around');
    await panelSel('gradient-type').selectOption('radial'); await page.waitForTimeout(350);
    ok((await page.locator('.ws-addon-stage-right [data-vs-control="radial-cx"]').first().isVisible()), 'Radial shows center and focus fields');
    await page.locator('.ws-addon-stage-right [data-vs-control="radial-cx"]').first().fill('30'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    ok(/radial|SPHERICAL/i.test(JSON.stringify(await gradOf())) && /0\.3/.test(JSON.stringify(await gradOf())), 'a radial gradient with its center set', JSON.stringify(await gradOf()));
    await shot('4-gradient-radial');
    await panelSel('gradient-type').selectOption('linear'); await page.waitForTimeout(300);
    await shot('4b-gradient-linear');
    const gp = await ev(() => { const t = document.querySelector('.ws-addon-stage-right .vsx-stoptrack'); return t.style.background; });
    ok(/linear-gradient/.test(gp), 'the stop bar paints the gradient');
  });

  await step('gradient tool: handles on the canvas', async () => {
    await clickOn(15, 115);
    await tool('VSGRADIENTTOOL'); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-cmd="VSGRADIENTTOOL"]').getAttribute('aria-pressed') === 'true'), 'the column shows the gradient tool pressed');
    const u = await undoLen();
    await drag(await pt(15, 80), await pt(65, 110));
    ok((await undoLen()) === u + 1, 'one drag across the object is one undo step');
    const g = await gradOf();
    ok(g && /"s"|start|\[/.test(JSON.stringify(g)), 'the gradient has its placed axis', JSON.stringify(g));
    await page.waitForTimeout(250);
    await shot('5-gradient-tool', { x: 120, y: 140, width: 900, height: 600 });
    // drag the end handle
    const u2 = await undoLen();
    await drag(await pt(65, 110), await pt(65, 75));
    ok((await undoLen()) === u2 + 1, 'dragging an end handle is one undo step');
    await shot('5b-gradient-tool-moved', { x: 120, y: 140, width: 900, height: 600 });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  });

  await step('stroke options and arrowheads', async () => {
    await clickOn(100, 45);   // C is the topmost under (100,45)? use B's lower part
    let ids = await selIds();
    ok(ids.length === 2, 'an object is selected for stroke options');
    const u = await undoLen();
    await panelSel('dash').selectOption('dashed'); await page.waitForTimeout(350);
    ok((await undoLen()) === u + 1, 'choosing Dashed is one undo step');
    ids = await selIds();
    const lts = await ev((l) => l.map((i) => window.cadcraft.doc.get(i)).filter((e) => e?.type === 'spline').map((e) => e.lt), ids);
    ok(lts.length > 0 && lts.every((x) => x === 'DASHED'), 'the stroke uses the app linetype DASHED', JSON.stringify(lts));
    await panelSel('cap').selectOption('square'); await page.waitForTimeout(250);
    await panelSel('join').selectOption('bevel'); await page.waitForTimeout(250);
    ok((await panelSel('cap').inputValue()) === 'square' && (await panelSel('join').inputValue()) === 'bevel', 'cap and join show what was set');
    await page.locator('.ws-addon-stage-right [data-vs-control="dash-length"]').first().fill('8'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    await page.locator('.ws-addon-stage-right [data-vs-control="dash-gap"]').first().fill('3'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok((await panelSel('dash').inputValue()) === 'custom', 'a custom dash and gap switches the list to Custom');
    await shot('6-stroke-options');
    const svg = await ev(async () => { const x = window.ccAddons.exporters().find((e) => /svg/i.test(e.extension || e.label || '')); return x ? String(await x.write(window.cadcraft.doc)) : ''; });
    ok(/stroke-linecap="square"/.test(svg) && /stroke-linejoin="bevel"/.test(svg) && /stroke-dasharray="8 3"/.test(svg), 'the SVG export writes cap, join and the exact dash and gap');
    // VX.5g: the app draws it too (api.strokes.set): the stroke members carry the app's own stroke style
    const sty = await ev(async (l) => { const { strokeOf } = await import('/assets/apps/cadcraft/dev/vectorfx/stroke.js'); return l.map((i) => window.cadcraft.doc.get(i)).filter((e) => e?.type === 'spline').map((e) => strokeOf(e)); }, await selIds());
    ok(sty.length > 0 && sty.every((x) => x && x.cap === 'square' && x.join === 'bevel' && x.dash?.join() === '8,3'), 'the screen style (api.strokes) holds square, bevel and the exact dash 8 and 3', JSON.stringify(sty));
    const z0 = await ev(() => { const { view } = window.cadcraft; const z = view.zoom; view.zoom = z * 1.6; view.invalidate?.(true); return z; }); await page.waitForTimeout(500);
    await shot('6b-stroke-on-screen');
    await ev((z) => { const { view } = window.cadcraft; view.zoom = z; view.invalidate?.(true); return true; }, z0); await page.waitForTimeout(300);
    // an open line with arrowheads
    await tool('VSLINE'); await page.waitForTimeout(150);
    await drag(await pt(20, 20), await pt(110, 20));
    ids = await selIds();
    const n0 = (await ents()).length;
    await panelSel('arrow-end').selectOption('arrow'); await page.waitForTimeout(350);
    await panelSel('arrow-start').selectOption('circle'); await page.waitForTimeout(350);
    const n1 = (await ents()).length;
    ok(n1 > n0, 'arrowheads are made as objects (' + (n1 - n0) + ' more entities)');
    await shot('7-arrowheads');
    await panelSel('arrow-end').selectOption('none'); await panelSel('arrow-start').selectOption('none'); await page.waitForTimeout(350);
    ok((await ents()).length === n0, 'setting both ends to none takes the heads away again');
    await panelSel('arrow-end').selectOption('open'); await page.waitForTimeout(350);
  });

  await step('swatches, fill and stroke keys', async () => {
    await clickOn(15, 115);
    await page.locator('.ws-addon-stage-right [data-vs-control="swatch-add"]').first().click(); await page.waitForTimeout(250);
    const have = await ev(() => document.querySelectorAll('.ws-addon-stage-right [data-vs-swatches="drawing"] .vsx-swatch').length);
    ok(have >= 1, 'Add current color put a swatch in this drawing\'s row (' + have + ')');
    const u = await undoLen();
    const sw = page.locator('.ws-addon-stage-right [data-vs-swatches="shared"] .vsx-swatch').nth(3);
    const col = await sw.getAttribute('title');
    await sw.click(); await page.waitForTimeout(300);
    ok((await undoLen()) === u + 1 && (await objectOf((await selIds())[0])).color !== undefined, 'a click on a swatch sets the fill (one undo step)');
    const fillNow = await ev(() => { const h = window.cadcraft.doc.all().filter((e) => e.type === 'hatch'); return h.map((e) => e.color); });
    ok(fillNow.some((c) => String(c).toLowerCase() === col.toLowerCase()), 'the fill color is the swatch color ' + col, JSON.stringify(fillNow));
    const sw2 = page.locator('.ws-addon-stage-right [data-vs-swatches="shared"] .vsx-swatch').nth(5);
    const col2 = await sw2.getAttribute('title');
    await page.keyboard.down('Shift'); await sw2.click(); await page.keyboard.up('Shift'); await page.waitForTimeout(300);
    const strokeNow = await ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'spline').map((e) => e.color));
    ok(strokeNow.some((c) => String(c).toLowerCase() === col2.toLowerCase()), 'Shift+click sets the stroke to ' + col2);
    ok((await page.locator('.ws-addon-stage-right [data-vs-swatches="recent"] .vsx-swatch').count()) >= 2, 'the recent colors row has the colors just used');
    await tool('VSSELECT'); await page.mouse.move(700, 400); await ev(() => document.activeElement?.blur?.());
    const before = await ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').map((e) => e.color).join());
    await page.keyboard.press('Shift+X'); await page.waitForTimeout(350);
    const after = await ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').map((e) => e.color).join());
    ok(before !== after, 'Shift+X swapped fill and stroke colors of the selection', before + ' -> ' + after);
    await tool('VSSELECT'); await page.mouse.move(700, 400); await ev(() => document.activeElement?.blur?.());
    console.log('   waiting before D:', await ev(() => window.cadcraft.engine.waiting?.kind));
    await page.keyboard.press('d'); await page.waitForTimeout(350);
    const dflt = await ev(() => { const l = window.cadcraft.doc.all(); return { fill: l.filter((e) => e.type === 'hatch').map((e) => e.color), stroke: l.filter((e) => e.type === 'spline').map((e) => e.color) }; });
    ok(dflt.fill.some((c) => /^#ffffff$/i.test(c)), 'D set a white fill', JSON.stringify(dflt.fill));
    await tool('VSSELECT'); await page.mouse.move(700, 400); await ev(() => document.activeElement?.blur?.());
    await page.keyboard.press('x'); await page.waitForTimeout(200);
    ok((await page.locator('.ws-addon-stage-right [data-vs-control="focus-stroke"]').first().getAttribute('aria-pressed')) === 'true', 'X moved the focus to the stroke');
    await shot('8-swatches');
  });

  await step('appearance copy and paste (Edit menu)', async () => {
    const edit = await menuTexts('Edit');
    ok(edit.some((x) => /^Copy appearance/.test(x)) && edit.some((x) => /^Paste appearance/.test(x)), 'the Edit menu lists Copy appearance and Paste appearance', edit.join('|'));
    await clickOn(15, 115);
    ok(await menuClick('Edit', 'Copy appearance'), 'Copy appearance from the menu');
    await clickOn(115, 45);
    const u = await undoLen();
    ok(await menuClick('Edit', 'Paste appearance'), 'Paste appearance from the menu');
    ok((await undoLen()) === u + 1, 'pasting is one undo step');
    await shot('9-paste-appearance');
  });

  await step('clipping masks (Object menu)', async () => {
    const obj = await menuTexts('Object');
    ok(['Make clipping mask', 'Release clipping mask', 'Edit mask contents'].every((x) => obj.some((o) => o.startsWith(x))), 'the Object menu has the three mask commands', obj.join('|'));
    // select the three rectangles: A, B and C (C is topmost: the shape)
    await clickOn(15, 115); await clickOn(115, 45, true); await clickOn(60, 75, true);
    const sel = await selIds();
    console.log('   selected entities: ' + sel.length);
    const u = await undoLen();
    ok(await menuClick('Object', 'Make clipping mask'), 'Make clipping mask from the menu');
    const masked = await hatchesWith('CADCRAFT_CLIP');
    ok(masked >= 3 && (await undoLen()) === u + 1, 'objects are in a mask (' + masked + ' entities carry CADCRAFT_CLIP), one undo step');
    await shot('10-clip-made');
    const svg = await ev(async () => { const x = window.ccAddons.exporters().find((e) => /svg/i.test(e.extension || e.label || '')); return x ? String(await x.write(window.cadcraft.doc)) : ''; });
    ok(/<clipPath/.test(svg) && /clip-path="url\(#cp/.test(svg), 'the SVG export writes a clipPath');
    fs.writeFileSync(path.join(SHOTS, `clip-${layout}.svg`), svg);
    ok(await menuClick('Object', 'Edit mask contents'), 'Edit mask contents from the menu');
    await page.waitForTimeout(300);
    await shot('10b-clip-edit');
    await menuClick('Object', 'Edit mask contents');
    const u2 = await undoLen();
    ok(await menuClick('Object', 'Release clipping mask'), 'Release clipping mask from the menu');
    ok((await hatchesWith('CADCRAFT_CLIP')) === 0 && (await undoLen()) === u2 + 1, 'released: no entity is in a mask, one undo step');
    await shot('10c-clip-released');
  });

  await step('SVG export keeps blend', async () => {
    await clickOn(115, 45); await barSel('blend').selectOption('screen'); await page.waitForTimeout(300);
    const svg = await ev(async () => { const x = window.ccAddons.exporters().find((e) => /svg/i.test(e.extension || e.label || '')); return x ? String(await x.write(window.cadcraft.doc)) : ''; });
    ok(/mix-blend-mode:screen/.test(svg), 'the add-on\'s SVG export writes mix-blend-mode');
  });

  await step('typed commands exist', async () => {
    await tool('VSSELECT');
    const fillOn = () => page.locator('.ws-addon-stage-right [data-vs-control="focus-fill"]').first().getAttribute('aria-pressed');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);   // a running pointer tool takes typed text itself (commands.js, grab): end it, then type the command
    const f0 = await fillOn();
    await typeCmd('VSSWAPFOCUS'); await page.waitForTimeout(400);
    const f1 = await fillOn();
    ok(f0 !== f1, 'VSSWAPFOCUS typed at the command line swaps the focus', f0 + ' -> ' + f1);
  });

  await shot('11-final');
  await runCmd('VSWORKSPACE'); await page.waitForTimeout(1800);
  ok((await parts()) === 0, 'leaving: none of the add-on\'s parts is left');
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
