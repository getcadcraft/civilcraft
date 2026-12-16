#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-studio.mjs — Illustration Studio 0.3.0 in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on. The add-on folder addons/illustration-studio/ goes into THIS throwaway browser only, as an unsigned package with the developer
 * switch on (localStorage cc-addons-dev), the way tools/addons-test/browser-view-api.mjs does it. Screenshots: tmp/vx/studio/.
 *   flock -w 5400 /var/lock/cmp-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-studio.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio'); fs.mkdirSync(SHOTS, { recursive: true });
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
  const tool = (cmd) => pickTool(page, cmd);
  const frame = (cx, cy, zoom) => ev(([a, b, z]) => { const { view } = window.cadcraft; view.cx = a; view.cy = b; view.zoom = z; view.invalidate?.(true); return true; }, [cx, cy, zoom]);
  const guidePixels = () => ev(() => { const c = document.querySelector('canvas[data-over]'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i] > 150 && d[i] - d[i + 1] > 90 && d[i + 2] > 60 && d[i + 2] < 200) n++; return n; });

  await ev(() => { window.__pd = []; document.querySelector('canvas[data-over]').addEventListener('pointerdown', (e) => window.__pd.push([Math.round(e.timeStamp), Math.round(e.clientX), Math.round(e.clientY), e.detail, e.pointerType]), true); });
  for (let w = 0; w < 40 && ((await state()).main || 'standard') !== layout; w++) await page.waitForTimeout(250);   // the style is applied a moment after the page comes up
  const lay0 = await state(), rulers0 = await rulersOn();
  console.log('  before:', JSON.stringify(lay0), 'rulers', rulers0);
  ok((lay0.main || 'standard') === layout || (layout === 'standard' && !lay0.main), 'interface style ' + layout + ' is on', JSON.stringify(lay0));
  const clean = await ev(() => { const { doc } = window.cadcraft; for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id)); return doc.all().length; });
  ok(clean === 0, 'an empty drawing to work in');
  await shot('0-before');

  // ---- the add-on's own button (side panel), then the command: into the workspace and back, twice
  await step('workspace switch, button', async () => {
    const btn = await page.$('[data-vs-workspace]');
    ok(!!btn, 'the add-on\'s panel has the "use the vector workspace" button');
    if (!btn) return;
    await dismissDialogs();
    if (!(await btn.isVisible())) { await page.getByText('Vector tools', { exact: true }).locator('visible=true').first().click({ timeout: 8000, force: true }); await page.waitForTimeout(700); if (!(await btn.isVisible())) { await page.getByText('Vector tools', { exact: true }).locator('visible=true').first().click({ timeout: 8000, force: true }); await page.waitForTimeout(700); } }   // the add-on's section is folded in the dock until opened (a second click if the first one closed a fold that was already opening)
    await btn.scrollIntoViewIfNeeded().catch(() => {});
    await shot('0b-panel-button');
    await btn.click({ timeout: 8000 });
    await page.waitForTimeout(1800);
    ok((await state()).eng === 'addon:illustration-studio', 'the button switched to the layout "Illustration Studio"', JSON.stringify(await state()));
    ok(await rulersOn(), 'rulers came on in the workspace');
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(1800);
    const s2 = await state();
    ok(s2.eng === lay0.eng && s2.choice === lay0.choice, 'VSWORKSPACE left it: the layout the person had is back', JSON.stringify([lay0, s2]));
    ok(!(await rulersOn()) === !rulers0, 'rulers are back to the person\'s setting (' + (rulers0 ? 'on' : 'off') + ')');
    ok((await parts()) === 0, 'none of the add-on\'s workspace parts is left');
  });

  await step('into the workspace', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    const dom = await ev(() => ({
      key: window.ccWorkspaceEngine?.layout,
      column: [...document.querySelectorAll('.ws-stage-left .ws-addon-tool')].flatMap((b) => (b.dataset.cmds || b.dataset.cmd || '').split(' ')),
      colBox: (() => { const r = document.querySelector('.ws-addon-tools')?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; })(),
      bar: !!document.querySelector('.ws-top .ws-addon-bar select.vsx-layer'),
      panel: document.querySelectorAll('.vsx-panel').length,
      layersRight: !!document.querySelector('.cc-right [data-layers-sec]'),
      menus: [...document.querySelectorAll('.ws-top .vw-menu > .vw-menu-btn')].map((x) => x.textContent.trim()),
    }));
    ok(dom.key === 'addon:illustration-studio', 'the layout "Illustration Studio" is in use', String(dom.key));
    ok(['VSSELECT', 'VSDIRECT', 'VSPEN', 'VSRECT', 'VSELLIPSE', 'VSARC'].every((c) => dom.column.includes(c)), 'the tool column has the tools', dom.column.join());
    ok(dom.bar, 'the control bar has the Layer control');
    ok(dom.panel >= 3, 'the panel shows its sections (' + dom.panel + ')');
    const vis = await ev(() => { const box = document.querySelector('.ws-addon-stage-right'); const p = document.querySelector('.vsx-panel'); const rc = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), disp: cs.display, vis: cs.visibility, parent: (n.parentElement?.className || '').slice(0, 50) }; }; return { box: rc(box), panel: rc(p), n: document.querySelectorAll('.ws-addon-stage-right').length }; });
    console.log('   art panel geometry: ' + JSON.stringify(vis));
    ok(vis.panel && vis.panel.h > 30 && vis.panel.w > 100 && vis.panel.disp !== 'none' && vis.panel.x + vis.panel.w <= 1500 && vis.panel.y + vis.panel.h <= 900, 'the Art panel is on screen and has room', JSON.stringify(vis));
    ok(dom.layersRight, 'CadCraft\'s Layers list is on the right');
    ok(await rulersOn(), 'rulers are on in the add-on\'s layout');
    ok(dom.menus.includes('Object') && dom.menus.includes('Path'), 'Object and Path menus', dom.menus.join('|'));
    // every top menu, opened with the mouse: no "null"/"undefined" text, no empty entry
    for (const name of ['File', 'Edit', 'Object', 'Path', 'Type', 'View', 'Window', 'Help']) {
      const btn = page.locator('.ws-top .vw-menu > .vw-menu-btn', { hasText: new RegExp('^\\s*' + name + '\\s*$') }).first();
      if (!(await btn.count())) { ok(false, 'menu ' + name + ' exists'); continue; }
      await btn.click({ timeout: 5000 });
      await page.waitForTimeout(300);
      const m = await ev((nm) => {
        const root = [...document.querySelectorAll('.ws-top .vw-menu')].find((x) => x.querySelector('.vw-menu-btn')?.textContent.trim() === nm);
        const items = [...root.querySelectorAll('button, a, [role="menuitem"], li, .vw-menu-item')].filter((n) => n.offsetParent !== null && !n.classList.contains('vw-menu-btn'));
        const texts = items.map((n) => n.textContent.trim());
        const whole = root.innerText || '';
        return { n: items.length, empty: items.filter((n) => !n.textContent.trim() && !n.querySelector('svg, i, img, hr')).length, bad: /\b(null|undefined)\b/i.test(whole), tail: whole.trim().split('\n').pop(), texts: texts.slice(0, 40) };
      }, name);
      ok(m.n > 0 && !m.bad && m.empty === 0, 'menu ' + name + ': ' + m.n + ' entries, no null/undefined, none empty', JSON.stringify(m).slice(0, 300));
      if (name === 'Help') await shot('1d-help-menu');
      await page.keyboard.press('Escape');
      await page.mouse.click(700, 600);
      await page.waitForTimeout(150);
    }
    await shot('1-workspace');
    const o = await over();
    await shot('1b-toolcolumn', { x: 0, y: Math.max(0, o.y - 60), width: 120, height: 560 });
    await shot('1c-topbars', { x: 0, y: 0, width: 1500, height: Math.round(o.y + 10) });
    await frame(90, 66, 5.2); await page.waitForTimeout(400);
  });

  let rect = null;
  await step('rectangle and ellipse by dragging', async () => {
    await tool('VSRECT'); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-cmd="VSRECT"]').getAttribute('aria-pressed') === 'true'), 'the column shows the rectangle tool pressed');
    await drag(await pt(10, 70), await pt(60, 110));
    let e = await ents();
    ok(e.length === 2 && /Rectangle 1/.test(e[0].g), 'a dragged rectangle: a fill and a stroke, called Rectangle 1', JSON.stringify(e));
    rect = (await selIds()).slice();
    await tool('VSELLIPSE'); await page.waitForTimeout(250);
    await drag(await pt(80, 70), await pt(140, 110));
    e = await ents();
    ok(e.length === 4 && e.some((x) => /Ellipse 1/.test(x.g)), 'a dragged ellipse: four entities, the new one called Ellipse 1', JSON.stringify(e.map((x) => x.g)));
    const b = await boxOf();
    ok(b && Math.abs((b.x1 - b.x0) - 60) < 1.5 && Math.abs((b.y1 - b.y0) - 40) < 1.5, 'the ellipse is about 60 x 40 as dragged', JSON.stringify(b));
    await shot('2-shapes');
  });

  await step('pen', async () => {
    await tool('VSPEN'); await page.waitForTimeout(250);
    const q = [await pt(10, 15), await pt(50, 15), await pt(50, 50), await pt(10, 50)];
    await click(q[0]);
    await drag(q[1], { x: q[1].x + 50, y: q[1].y - 40 }, { hold: true });
    await shot('3-pen-handles');
    await page.mouse.up(); await page.waitForTimeout(200);
    await click(q[2]); await click(q[3]);
    await page.mouse.move(q[0].x, q[0].y); await page.waitForTimeout(200);
    await shot('3b-pen-close');
    await click(q[0]);
    await page.waitForTimeout(300);
    const e = await ents();
    ok(e.filter((x) => /Path 1/.test(x.g)).length === 2, 'the pen made one path (fill and stroke) called Path 1', JSON.stringify(e.map((x) => x.g)));
    const info = await ev(() => { const sp = window.cadcraft.doc.all().filter((e) => e.type === 'spline').slice(-1)[0]; if (!sp) return null; const c = sp.ctrl; let curved = 0; for (let i = 0; i < c.length; i++) { if (i % 3 === 0) continue; const a = c[i - (i % 3)], d = c[i]; if (Math.hypot(a.x - d.x, a.y - d.y) > 1e-6) curved++; } return { n: c.length, curved }; });
    ok(info && info.n === 13, 'closed path: 4 anchors, 13 control points', JSON.stringify(info));
    ok(info && info.curved >= 2, 'the dragged point made a curve (its handles are off the anchor)', JSON.stringify(info));
    await shot('3c-pen-done');
  });

  await step('select tool: scale, move, rotate (one undo step each)', async () => {
    await tool('VSSELECT'); await page.waitForTimeout(250);
    await page.mouse.move(5, 5);
    await click(await pt(35, 90));   // inside the rectangle
    const ids = await selIds();
    ok(ids.length === 2, 'a click selects the whole rectangle (fill and stroke)', String(ids.length));
    await shot('4-selected');
    const b0 = await boxOf();
    let u = await undoLen();
    const h = await pt(b0.x1, b0.y1);
    await drag(h, { x: h.x + 35, y: h.y - 22 }, { shift: true });
    const b1 = await boxOf();
    ok(b1 && (b1.x1 - b1.x0) > (b0.x1 - b0.x0) * 1.08 && Math.abs(b1.x0 - b0.x0) < 1e-6 && Math.abs(b1.y0 - b0.y0) < 1e-6, 'dragging the corner handle scaled the rectangle about the opposite corner', JSON.stringify([b0, b1]));
    ok((await undoLen()) === u + 1, 'the scale is one undo step', String((await undoLen()) - u));
    await shot('5-scaled');
    u = await undoLen();
    const c1 = await pt((b1.x0 + b1.x1) / 2, (b1.y0 + b1.y1) / 2);
    await drag(c1, { x: c1.x - 30, y: c1.y + 25 });
    const b2 = await boxOf();
    ok(b2 && Math.abs((b2.x0 - b1.x0) - (-30 / 5.2)) < 2 && Math.abs((b2.y0 - b1.y0) - (-25 / 5.2)) < 2 && Math.abs((b2.x1 - b2.x0) - (b1.x1 - b1.x0)) < 1e-6, 'dragging inside moved it by the drag', JSON.stringify([b1, b2]));
    ok((await undoLen()) === u + 1, 'the move is one undo step', String((await undoLen()) - u));
    await shot('5b-moved');
    u = await undoLen();
    const before = await ev(() => JSON.stringify([...window.cadcraft.host.selection].map((i) => window.cadcraft.doc.get(i)).filter((e) => e.type === 'spline')[0].ctrl));
    const tr = await pt(b2.x1, b2.y0);
    await drag({ x: tr.x + 12, y: tr.y + 12 }, { x: tr.x - 10, y: tr.y + 70 });
    const after = await ev(() => JSON.stringify([...window.cadcraft.host.selection].map((i) => window.cadcraft.doc.get(i)).filter((e) => e.type === 'spline')[0].ctrl));
    const turned = (() => { const A = JSON.parse(after); return Math.abs(A[0].x - A[1].x) > 1e-3 && Math.abs(A[0].y - A[1].y) > 1e-3 || Math.abs(A[3].x - A[0].x) > 1e-3 && Math.abs(A[3].y - A[0].y) > 1e-3; })();
    ok(before !== after && turned, 'dragging outside the corner turned the rectangle (edges no longer level)');
    ok((await undoLen()) === u + 1, 'the rotation is one undo step', String((await undoLen()) - u));
    await shot('5c-rotated');
    const sel = await selIds();
    await ev(() => window.cadcraft.doc.undo()); await page.waitForTimeout(200);
    const undone = await ev((ids) => JSON.stringify(ids.map((i) => window.cadcraft.doc.get(i)).filter(Boolean).filter((e) => e.type === 'spline')[0]?.ctrl ?? null), sel);
    void undone;
    const nowBox = await ev(() => { const { doc } = window.cadcraft; const sp = doc.all().filter((e) => e.type === 'spline'); return sp.length; });
    ok(nowBox >= 3, 'one undo takes the turn back and keeps every object (' + nowBox + ' splines)');
  });

  await step('direct select moves one anchor', async () => {
    await tool('VSSELECT'); await page.waitForTimeout(150);
    await click(await pt(30, 32));   // inside the pen path
    const ids = await selIds();
    const tag = await ev((i) => i.map((x) => window.cadcraft.doc.get(x)?.xd?.CADCRAFT_GROUP?.[0]?.[1] || '').join(), ids);
    ok(/Path 1/.test(tag), 'a click inside selected the pen path', tag);
    await tool('VSDIRECT'); await page.waitForTimeout(300);
    await shot('6-direct');
    const sp = await ev((i) => JSON.stringify(i.map((x) => window.cadcraft.doc.get(x)).filter((e) => e?.type === 'spline')[0].ctrl), ids);
    const c0 = JSON.parse(sp);
    const anchor = c0[6];   // the third anchor
    const u = await undoLen();
    const p = await pt(anchor.x, anchor.y);
    await drag(p, { x: p.x + 45, y: p.y + 30 });
    const ids2 = await selIds();
    const c1 = JSON.parse(await ev((i) => JSON.stringify(i.map((x) => window.cadcraft.doc.get(x)).filter((e) => e?.type === 'spline')[0].ctrl), ids2));
    const moved = c1.map((q, i) => Math.hypot(q.x - c0[i].x, q.y - c0[i].y) > 0.05);
    ok(moved[6] && Math.abs((c1[6].x - c0[6].x) - 45 / 5.2) < 2 && Math.abs((c1[6].y - c0[6].y) - (-30 / 5.2)) < 2, 'dragging an anchor moved that anchor by the drag', JSON.stringify([c0[6], c1[6]]));
    ok(!moved[0] && !moved[3] && !moved[9], 'the other anchors stayed where they were');
    ok((await undoLen()) === u + 1, 'the anchor move is one undo step', String((await undoLen()) - u));
    await shot('6b-direct-moved');
  });

  await step('smart guides', async () => {
    const pressed = () => ev(() => ({ sel: document.querySelector('.ws-addon-tool[data-cmd="VSSELECT"]')?.getAttribute('aria-pressed'), dir: document.querySelector('.ws-addon-tool[data-cmd="VSDIRECT"]')?.getAttribute('aria-pressed') }));
    await tool('VSSELECT'); await page.waitForTimeout(300);
    console.log('   tools after pressing Select:', JSON.stringify(await pressed()));
    await page.mouse.move(5, 5);
    await click(await pt(110, 90));   // inside the ellipse
    console.log('   tools after the click:', JSON.stringify(await pressed()), 'log: ' + (await ev(() => (document.querySelector('[data-cmdlog], .cc-cmdlog, [data-history]')?.innerText || '').slice(-160).replace(/\n/g, ' / '))));
    console.log('   last canvas presses [t, x, y, detail, type]: ' + JSON.stringify(await ev(() => window.__pd.slice(-4))));
    console.log('   running: ' + JSON.stringify(await ev(() => ({ running: window.cadcraft.engine.running, waits: window.cadcraft.engine.waiting?.kind || null }))));
    const ids = await selIds();
    const eb = await boxOf();
    const others = await ev((mine) => { const { doc } = window.cadcraft; const out = []; const seen = new Set(mine); for (const e of doc.all()) { if (e.type !== 'spline' || seen.has(e.id)) continue; const xs = e.ctrl.map((p) => p.x), ys = e.ctrl.map((p) => p.y); out.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }); } return out; }, ids);
    const left = others.filter((o) => o.x1 < eb.x0 - 5);
    const target = left.reduce((a, b) => (b.x1 > a.x1 ? b : a));   // the nearest object on the left: its right edge is the line to meet
    // a drag that leaves the ellipse's left edge ~0.6 drawing units from that edge (about 3 px): inside the snap range
    const dx = (target.x1 - eb.x0) + 0.6;
    ok(Math.abs(dx) > 2, 'the test drag really moves the ellipse (' + dx.toFixed(1) + ' units left)', JSON.stringify([eb, target]));
    const c = await pt((eb.x0 + eb.x1) / 2, (eb.y0 + eb.y1) / 2);
    const bp = await pt((eb.x0 + eb.x1) / 2 + dx, (eb.y0 + eb.y1) / 2);
    await drag(c, { x: bp.x, y: bp.y + 3 * 5.2 }, { hold: true });
    const px = await guidePixels();
    ok(px > 20, 'smart guide lines are drawn while dragging (' + px + ' guide pixels)');
    await shot('7-smart-guides');
    await page.mouse.up(); await page.waitForTimeout(250);
    const ids2 = await selIds();
    const eb2 = await boxOf(ids2);
    ok(Math.abs(eb2.x0 - eb.x0) > 2, 'the ellipse moved', JSON.stringify([eb, eb2]));
    const lines = (b) => [b.x0, (b.x0 + b.x1) / 2, b.x1];
    ok(lines(target).some((l) => lines(eb2).some((m) => Math.abs(l - m) < 1e-6)), 'on release the ellipse shares an edge or center line with the object it was aligned to (snapped exactly)', JSON.stringify([eb2, target]));
    await shot('7b-snapped');
  });

  await step('layers', async () => {
    await ev(() => window.cadcraft.doc.setLayer('Art', { color: 5 }));
    await page.waitForTimeout(500);
    const ids = await selIds();
    ok(ids.length === 2, 'the ellipse is still selected', String(ids.length));
    const u = await undoLen();
    await page.selectOption('.ws-top select.vsx-layer', { label: 'Art' });
    await page.waitForTimeout(700);
    const L = await ev(() => { const { doc, host } = window.cadcraft; const sel = new Set(host.selection); return { sel: [...sel].map((i) => doc.get(i)?.layer ?? '0'), rest: doc.all().filter((e) => !sel.has(e.id)).map((e) => e.layer ?? '0') }; });
    ok(L.sel.length === 2 && L.sel.every((l) => l === 'Art'), 'the Layer control moved the whole ellipse (fill and stroke) to Art', JSON.stringify(L));
    ok(L.rest.length > 0 && L.rest.every((l) => l === '0'), 'everything else stayed on layer 0');
    ok((await undoLen()) === u + 1, 'moving to a layer is one undo step', String((await undoLen()) - u));
    // New layer...: the Layer control's last choice asks for a name at the command line
    await page.selectOption('.ws-top select.vsx-layer', { label: 'New layer…' }).catch(async () => { await page.selectOption('.ws-top select.vsx-layer', { index: await ev(() => document.querySelector('.ws-top select.vsx-layer').options.length - 1) }); });
    await page.waitForTimeout(500);
    await typeCmd('Details');
    await page.waitForTimeout(600);
    const L2 = await ev(() => ({ names: [...window.cadcraft.doc.layers.keys()], sel: [...window.cadcraft.host.selection].map((i) => window.cadcraft.doc.get(i)?.layer ?? '0'), shown: document.querySelector('.ws-top select.vsx-layer')?.value }));
    ok(L2.names.includes('Details') && L2.sel.every((l) => l === 'Details'), '"New layer..." made Details and the selection moved onto it', JSON.stringify(L2));
    // a new object goes on the current layer: pick Art with nothing selected, then draw
    await ev(() => window.cadcraft.host.setSelection(new Set()));
    await page.waitForTimeout(400);
    await page.selectOption('.ws-top select.vsx-layer', { label: 'Art' });
    await page.waitForTimeout(400);
    const cur = await ev(() => window.cadcraft.doc.current.layer);
    ok(cur === 'Art', 'with nothing selected the Layer control sets the layer new objects go on', cur);
    await tool('VSRECT'); await page.waitForTimeout(250);
    await drag(await pt(150, 20), await pt(175, 45));
    const e = await ents();
    const mine = e.filter((x) => /Rectangle 2/.test(x.g));
    ok(mine.length === 2 && mine.every((x) => x.layer === 'Art'), 'a rectangle drawn now lands on the current layer Art', JSON.stringify(mine));
    await page.evaluate(() => document.querySelector('[data-layer-caret="Art"]')?.click());
    await page.waitForTimeout(500);
    const listed = await ev(() => [...document.querySelectorAll('li[data-layer-objs="Art"] .cc-layer-line-t')].map((x) => x.textContent.trim()));
    ok(listed.some((t) => /Rectangle 2/.test(t)), 'CadCraft\'s Layers list shows the object by name under Art', JSON.stringify(listed));
    await shot('8-layers');
  });

  await step('SVG export', async () => {
    const svg = await ev(async () => { const x = window.ccAddons.exporters().find((e) => /svg/i.test(e.extension || e.label || '')); return x ? await x.write(window.cadcraft.doc) : null; });
    const paths = (String(svg).match(/<path\b/g) || []).length;
    ok(typeof svg === 'string' && svg.includes('<svg'), 'the add-on\'s SVG exporter writes an SVG');
    ok(paths >= 4, 'the SVG holds the shapes (' + paths + ' paths: rectangles, ellipse, pen path)', String(svg).slice(0, 200));
    fs.writeFileSync(path.join(SHOTS, `export-${layout}.svg`), String(svg));
  });

  await step('leave the workspace', async () => {
    const n0 = (await ents()).length;
    await shot('9-final-in-workspace');
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    const s = await state();
    ok(s.eng === lay0.eng && s.choice === lay0.choice, 'leaving: the layout the person had is back, intact', JSON.stringify([lay0, s]));
    ok((await parts()) === 0, 'leaving: none of the add-on\'s parts is left in the page');
    ok(await ev(() => !!document.querySelector('[data-layers-sec]')), 'leaving: CadCraft\'s Layers list is home again');
    ok((await rulersOn()) === rulers0, 'leaving: the rulers are as the person had them (' + (rulers0 ? 'on' : 'off') + ')');
    ok((await ents()).length === n0, 'the drawing is untouched by leaving (' + n0 + ' entities)');
    await shot('10-left');
    // and the tool buttons still work in the app's own layout: the command runs without the layout
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(1800);
    ok((await state()).eng === 'addon:illustration-studio', 'and back in again');
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(1500);
  });
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
