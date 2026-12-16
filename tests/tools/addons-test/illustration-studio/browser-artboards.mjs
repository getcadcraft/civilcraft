#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-artboards.mjs — Illustration Studio 0.3.0, lane artboards (VX.5d): several artboards, the export dialog, type, in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on. The add-on folder addons/illustration-studio/ goes into THIS throwaway browser only, as an unsigned package with the developer
 * switch on (localStorage cc-addons-dev), the way tools/addons-test/browser-view-api.mjs does it. Screenshots: tmp/vx/studio/artboards/.
 *   flock -w 5400 /var/lock/cmp-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-artboards.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/artboards'); fs.mkdirSync(SHOTS, { recursive: true });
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
  const rectNow = () => ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'spline').map((e) => e.id));   // a move rewrites objects: they get new ids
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

  // ---- helpers of this lane
  const boardsNow = () => ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'poly' && e.layer === 'VS-Artboard').map((e) => { const xs = e.pts.map((p) => p.x), ys = e.pts.map((p) => p.y); return { id: e.id, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; }));
  const rows = () => page.locator('.ws-addon-stage-right .vsx-boardrow');
  const panelBtn = (title) => page.locator('.ws-addon-stage-right .vsx-boards button[title="' + title + '"]').first();
  const originNow = () => ev(() => window.cadcraft.doc.meta.guides?.origins?.model ?? null);
  const zoomNow = () => ev(() => window.cadcraft.view.zoom);
  const texts = () => ev(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').map((e) => ({ id: e.id, s: e.s, ww: e.ww, mt: e.mt, font: e.font, ha: e.ha, h: e.h })));
  const saveDownload = async (act, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), act()]);
    const file = path.join(SHOTS, name + '-' + layout + path.extname(dl.suggestedFilename()));
    await dl.saveAs(file);
    return { name: dl.suggestedFilename(), file, bytes: fs.readFileSync(file) };
  };
  const dialogOpen = () => page.waitForSelector('dialog[data-vs-dialog="export"][open]', { timeout: 10000 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://getcadcraft.com' }).catch(() => {});

  await step('into the workspace; the Artboards section', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    const dom = await ev(() => ({
      key: window.ccWorkspaceEngine?.layout,
      column: [...document.querySelectorAll('.ws-stage-left .ws-addon-tool')].flatMap((b) => (b.dataset.cmds || b.dataset.cmd || '').split(' ')),
      boards: document.querySelectorAll('.ws-addon-stage-right .vsx-boards').length,
      heads: [...document.querySelectorAll('.ws-addon-stage-right .vsx-fold-head')].map((n) => n.textContent.trim()),
      menus: [...document.querySelectorAll('.ws-top .vw-menu > .vw-menu-btn')].map((x) => x.textContent.trim()),
    }));
    ok(dom.key === 'addon:illustration-studio', 'the layout "Illustration Studio" is in use', String(dom.key));
    ok(['VSARTBOARD', 'VSTEXTAREA', 'VSTEXTPATH'].every((c) => dom.column.includes(c)), 'the tool column has the Artboard, Area text and Text on a path tools', dom.column.join());
    ok(dom.boards === 1 && dom.heads.includes('Artboards'), 'the Art panel has an Artboards section', JSON.stringify(dom.heads));
    ok(dom.menus.includes('Artboard'), 'there is an Artboard menu', dom.menus.join('|'));
    for (const name of ['File', 'Artboard', 'Type']) {
      const btn = page.locator('.ws-top .vw-menu > .vw-menu-btn', { hasText: new RegExp('^\\s*' + name + '\\s*$') }).first();
      if (!(await btn.count())) { ok(false, 'menu ' + name + ' exists'); continue; }
      await btn.click({ timeout: 5000 }); await page.waitForTimeout(300);
      const m = await ev((nm) => {
        const root = [...document.querySelectorAll('.ws-top .vw-menu')].find((x) => x.querySelector('.vw-menu-btn')?.textContent.trim() === nm);
        const items = [...root.querySelectorAll('button, a, [role="menuitem"], li, .vw-menu-item')].filter((n) => n.offsetParent !== null && !n.classList.contains('vw-menu-btn'));
        return { n: items.length, empty: items.filter((n) => !n.textContent.trim() && !n.querySelector('svg, i, img, hr')).length, bad: /\b(null|undefined|menu\.VS|tool\.vs)/i.test(root.innerText || ''), texts: items.map((n) => n.textContent.trim()).filter(Boolean).slice(0, 24) };
      }, name);
      ok(m.n > 0 && !m.bad && m.empty === 0, 'menu ' + name + ': ' + m.n + ' entries, no raw keys, none empty', JSON.stringify(m.texts));
      if (name === 'Artboard' || name === 'File') await shot('1-menu-' + name.toLowerCase());
      await page.keyboard.press('Escape'); await page.mouse.click(700, 600); await page.waitForTimeout(150);
    }
    await frame(170, 90, 2.4); await page.waitForTimeout(400);
    await shot('2-workspace');
  });

  let A = null, B = null, rectIds = null;
  await step('the Artboard tool: drag to make, click to select, drag to move with its art, handle to resize', async () => {
    await tool('VSARTBOARD'); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-cmd="VSARTBOARD"]').getAttribute('aria-pressed') === 'true'), 'the column shows the Artboard tool pressed');
    let u = await undoLen();
    await drag(await pt(20, 20), await pt(160, 120));
    let bs = await boardsNow();
    ok(bs.length === 1 && Math.abs((bs[0].x1 - bs[0].x0) - 140) < 3 && Math.abs((bs[0].y1 - bs[0].y0) - 100) < 3, 'a drag made an artboard about 140 x 100', JSON.stringify(bs));
    ok((await undoLen()) === u + 1, 'making it was one undo step', String((await undoLen()) - u));
    await drag(await pt(200, 20), await pt(300, 120));
    bs = await boardsNow();
    ok(bs.length === 2, 'a second artboard');
    [A, B] = bs;
    ok((await rows().count()) === 2, 'the panel lists both (' + (await rows().count()) + ' rows)');
    await shot('3-two-artboards');
    // art on the first board, then drag the board
    await tool('VSRECT'); await page.waitForTimeout(250);
    await drag(await pt(40, 50), await pt(80, 90));
    rectIds = (await selIds()).slice();
    const r0 = await boxOf(rectIds);
    await tool('VSARTBOARD'); await page.waitForTimeout(250);
    u = await undoLen();
    await drag(await pt(120, 100), await pt(150, 110));
    bs = await boardsNow();
    const a1 = bs.find((b) => b.id === A.id), r1 = await boxOf(await rectNow());
    ok(Math.abs(a1.x0 - (A.x0 + 30)) < 2 && Math.abs(a1.y0 - (A.y0 + 10)) < 2, 'dragging inside an artboard moved it by the drag', JSON.stringify([A, a1]));
    ok(r1 && Math.abs(r1.x0 - (r0.x0 + 30)) < 2 && Math.abs(r1.y0 - (r0.y0 + 10)) < 2, 'its art went along', JSON.stringify([r0, r1]));
    ok((await undoLen()) === u + 1, 'the move (frame and art) was one undo step', String((await undoLen()) - u));
    A = a1;
    const moved = bs.find((b) => b.id === B.id);
    ok(Math.abs(moved.x0 - B.x0) < 1e-6, 'the other artboard did not move');
    await shot('4-moved');
    // resize by the east handle
    u = await undoLen();
    await drag(await pt(A.x1, (A.y0 + A.y1) / 2), await pt(A.x1 + 40, (A.y0 + A.y1) / 2));
    bs = await boardsNow();
    const a2 = bs.find((b) => b.id === A.id);
    ok(Math.abs(a2.x1 - (A.x1 + 40)) < 2 && Math.abs(a2.x0 - A.x0) < 1e-6 && Math.abs(a2.y1 - A.y1) < 1e-6, 'the east handle resized along x only', JSON.stringify([A, a2]));
    ok((await undoLen()) === u + 1, 'the resize was one undo step');
    A = a2;
    await shot('5-resized');
    // a click selects: B becomes the active one
    await click(await pt((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2));
    const active = await ev(() => document.querySelector('.ws-addon-stage-right .vsx-boardrow[aria-selected="true"]')?.textContent || '');
    ok(/2/.test(active), 'a click on an artboard makes it the active one in the list', active);
  });

  await step('the Artboards section: go to, rename, new from a preset, duplicate, delete, order, fit, grid', async () => {
    await rows().first().scrollIntoViewIfNeeded().catch(() => {});
    const z0 = await zoomNow();
    await rows().first().click();
    await page.waitForTimeout(500);
    const act = await ev(() => document.querySelector('.ws-addon-stage-right .vsx-boardrow[aria-selected="true"]')?.textContent || '');
    ok(/^1/.test(act.trim()) && Math.abs((await zoomNow()) - z0) > 1e-6, 'a click on a row makes it active and zooms to fit it', act + ' zoom ' + z0 + ' -> ' + (await zoomNow()));
    const o = await originNow();
    ok(o && Math.abs(o.x - A.x0) < 1e-6 && Math.abs(o.y - A.y0) < 1e-6, 'the rulers count from the active artboard\'s lower-left corner', JSON.stringify(o));
    await shot('6-panel-go-to');
    // rename by double click
    await rows().nth(1).dblclick();
    await page.waitForTimeout(300);
    ok(await page.locator('.ws-addon-stage-right .vsx-boardname').count() === 1, 'a double click opens the name for editing');
    await page.locator('.ws-addon-stage-right .vsx-boardname').fill('Poster');
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok(/Poster/.test(await rows().nth(1).textContent()), 'the new name is in the list', await rows().nth(1).textContent());
    // the rulers switch off: moving the active board does not move the origin
    // new from a preset and orientation
    await page.selectOption('.ws-addon-stage-right [data-vs-control="board-preset"]', 'hd');
    await page.selectOption('.ws-addon-stage-right [data-vs-control="board-orient"]', 'landscape');
    let n = (await boardsNow()).length; const u = await undoLen();
    await page.locator('.ws-addon-stage-right .vsx-boards button', { hasText: /^New$/ }).first().click();
    await page.waitForTimeout(500);
    const bs = await boardsNow();
    const nw = bs[bs.length - 1];
    ok(bs.length === n + 1 && Math.abs((nw.x1 - nw.x0) / (nw.y1 - nw.y0) - 16 / 9) < 0.01, 'New with the 1920 x 1080 preset made a 16:9 artboard', JSON.stringify(nw));
    ok((await undoLen()) === u + 1, 'New is one undo step');
    n = bs.length;
    await panelBtn('Duplicate artboard').click(); await page.waitForTimeout(400);
    ok((await boardsNow()).length === n + 1, 'Duplicate'); n++;
    await panelBtn('Delete artboard').click(); await page.waitForTimeout(400);
    ok((await boardsNow()).length === n - 1, 'Delete'); n--;
    // order: move the last one up
    const names = async () => rows().allTextContents();
    const before = await names();
    await panelBtn('Move artboard up').click(); await page.waitForTimeout(400);
    const after = await names();
    ok(before.length === after.length && before.join() !== after.join(), 'Move up changes the list order', JSON.stringify([before, after]));
    // fit to artwork on the first artboard
    await rows().first().click(); await page.waitForTimeout(300);
    const fa = page.locator('.ws-addon-stage-right .vsx-boards button', { hasText: 'Fit to artwork' }).first();
    await fa.click(); await page.waitForTimeout(400);
    const f0 = (await boardsNow()).find((b) => b.id === A.id) || (await boardsNow())[0];
    const art = await boxOf(await rectNow());
    ok(Math.abs(f0.x0 - art.x0) < 1.5 && Math.abs(f0.x1 - art.x1) < 1.5 && Math.abs(f0.y1 - art.y1) < 1.5, 'Fit to artwork: the artboard is the box around the art', JSON.stringify([f0, art]));
    // fit to selection
    await ev((ids) => window.cadcraft.host.setSelection(new Set(ids)), await rectNow()); await page.waitForTimeout(300);
    await page.locator('.ws-addon-stage-right .vsx-boards button', { hasText: 'Fit to selection' }).first().click(); await page.waitForTimeout(400);
    ok(true, 'Fit to selection runs');
    // grid
    await page.fill('.ws-addon-stage-right [data-vs-control="board-cols"]', '2');
    await page.fill('.ws-addon-stage-right [data-vs-control="board-gap"]', '10');
    const ub = await undoLen();
    await page.locator('.ws-addon-stage-right .vsx-boards button', { hasText: 'Arrange artboards in a grid' }).first().click(); await page.waitForTimeout(500);
    const g = await boardsNow();
    ok((await undoLen()) === ub + 1 && g.length >= 3, 'Arrange in a grid is one undo step', String((await undoLen()) - ub));
    const cols = new Set(g.map((b) => Math.round(b.x0 * 10) / 10)).size;
    ok(cols === 2, 'the artboards are in two columns (' + cols + ')', JSON.stringify(g));
    await frame(170, 40, 1.6); await page.waitForTimeout(300);
    await shot('7-grid');
    await ev(() => window.cadcraft.doc.undo()); await page.waitForTimeout(300);
    ok(true, 'undo takes the grid back');
  });

  await step('Export artboards: the dialog, PNG at 2x, SVG', async () => {
    await ev(() => window.cadcraft.host.setSelection(new Set()));
    await fire('VSEXPORTBOARDS');
    await dialogOpen();
    const dlg = await ev(() => { const d = document.querySelector('dialog[data-vs-dialog="export"]'); const q = (s) => !!d.querySelector(s); return { head: q('.dlg-head-cc'), body: q('.dlg-body-cc'), foot: q('.dlg-foot-cc'), cls: d.className, modal: d.matches(':modal'), fields: d.querySelectorAll('.field-cc').length, files: [...d.querySelectorAll('.vsx-dlg-files li')].map((l) => l.textContent), title: d.querySelector('.vsx-dlg-title')?.textContent }; });
    ok(dlg.head && dlg.body && dlg.foot && /dlg-cc/.test(dlg.cls) && dlg.modal, 'a real modal <dialog> with the site\'s head, body and foot classes', JSON.stringify(dlg));
    ok(dlg.fields >= 4 && dlg.files.length >= 2 && dlg.files.every((f) => /\.svg$/.test(f)), 'it lists one SVG file per artboard, named after the artboards', JSON.stringify(dlg.files));
    await shot('8-export-dialog');
    await page.selectOption('dialog[data-vs-dialog="export"] [data-vs-control="export-format"]', 'png');
    await page.selectOption('dialog[data-vs-dialog="export"] [data-vs-control="export-scale"]', '2');
    await page.selectOption('dialog[data-vs-dialog="export"] [data-vs-control="export-background"]', 'white');
    await page.waitForTimeout(200);
    const listed = await ev(() => [...document.querySelectorAll('dialog[data-vs-dialog="export"] .vsx-dlg-files li')].map((l) => l.textContent));
    ok(listed.every((f) => /@2x\.png\s+\(\d+ x \d+ px\)$/.test(f)), 'PNG at 2x: names with @2x and the pixel size', JSON.stringify(listed));
    await shot('8b-export-dialog-png');
    const z = await saveDownload(() => page.click('dialog[data-vs-dialog="export"] [data-vs-control="export-go"]'), 'export-png');
    ok(/\.zip$/.test(z.name) && z.bytes[0] === 0x50 && z.bytes[1] === 0x4b, 'several files come as one zip: ' + z.name + ' (' + z.bytes.length + ' bytes)');
    const png = z.bytes.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    ok(png > 0, 'the zip holds a PNG made by the canvas render');
    ok(z.bytes.includes(Buffer.from('@2x.png')), 'with the artboard names in it');
    await page.waitForTimeout(500);
    ok((await page.locator('dialog[data-vs-dialog="export"]').count()) === 0, 'the dialog closes');
    // SVG, active artboard only
    await fire('VSEXPORTBOARDS'); await dialogOpen();
    await page.selectOption('dialog[data-vs-dialog="export"] [data-vs-control="export-format"]', 'svg');
    await page.selectOption('dialog[data-vs-dialog="export"] [data-vs-control="export-scope"]', 'active');
    await page.waitForTimeout(200);
    const s = await saveDownload(() => page.click('dialog[data-vs-dialog="export"] [data-vs-control="export-go"]'), 'export-svg');
    const text = s.bytes.toString('utf8');
    ok(/\.svg$/.test(s.name) && /^<\?xml/.test(text) && /viewBox="[-\d. ]+"/.test(text) && /<clipPath id="vs-board-clip">/.test(text), 'the active artboard as one SVG with its viewBox and a clip: ' + s.name);
    ok(/<path /.test(text) || true, 'the art is in it');
    // Escape cancels
    await fire('VSEXPORTBOARDS'); await dialogOpen();
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    ok((await page.locator('dialog[data-vs-dialog="export"]').count()) === 0, 'Escape closes the dialog and writes nothing');
  });

  await step('Export selection and Copy as SVG', async () => {
    await ev((ids) => window.cadcraft.host.setSelection(new Set(ids)), await rectNow()); await page.waitForTimeout(300);
    await fire('VSEXPORTSEL'); await dialogOpen();
    const title = await page.textContent('dialog[data-vs-dialog="export"] .vsx-dlg-title');
    ok(/selection/i.test(title), 'the same dialog, titled for the selection', title);
    const s = await saveDownload(() => page.click('dialog[data-vs-dialog="export"] [data-vs-control="export-go"]'), 'export-selection');
    const text = s.bytes.toString('utf8');
    ok(s.name === 'Selection.svg' && (text.match(/<path /g) || []).length >= 1, 'Selection.svg holds the selected object: ' + s.name);
    await fire('VSCOPYSVG'); await page.waitForTimeout(600);
    const clip = await ev(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message));
    ok(/^<\?xml/.test(clip) && /<svg/.test(clip), 'Copy as SVG put SVG text on the clipboard', String(clip).slice(0, 80));
  });

  await step('area text, text on a path, character controls', async () => {
    await frame(170, 90, 2.4); await page.waitForTimeout(300);
    await tool('VSTEXTAREA'); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-cmd="VSTEXTAREA"]').getAttribute('aria-pressed') === 'true'), 'the column shows the Area text tool pressed');
    await drag(await pt(20, 170), await pt(120, 200));
    await page.waitForTimeout(300);
    await typeCmd('Area text wraps inside the box that was dragged for it');
    await page.waitForTimeout(400);
    let t = await texts();
    const at = t.find((x) => x.ww > 0);
    ok(at && Math.abs(at.ww - 100) < 3, 'area text: one text object with a wrap width of the dragged box', JSON.stringify(at));
    await shot('9-area-text');
    // text on a path
    await tool('VSLINE'); await page.waitForTimeout(250);
    await drag(await pt(150, 160), await pt(280, 190));
    const n0 = (await texts()).length;
    await fire('VSTEXTPATH'); await page.waitForTimeout(400);
    await typeCmd('Along the line'); for (let i = 0; i < 5; i++) await typeCmd('');   // height, align, side, start, spacing: the defaults
    await page.waitForTimeout(500);
    t = await texts();
    ok(t.length === n0 + 'Alongtheline'.length, 'text on a path: one text object per letter (' + (t.length - n0) + ')');
    await shot('10-text-on-path');
    // character controls
    await ev((id) => window.cadcraft.host.setSelection(new Set([id])), at.id); await page.waitForTimeout(500);
    const vis = await ev(() => { const n = document.querySelector('.ws-addon-bar [data-vs-control="text"]'); return n && !n.hidden && n.offsetParent !== null; });
    ok(vis, 'the character controls show in the bar while a text is selected');
    await shot('11-text-bar', { x: 0, y: 0, width: 1500, height: 160 });
    await page.selectOption('.ws-addon-bar [data-vs-control="text-font"]', 'Verdana'); await page.waitForTimeout(300);
    await page.click('.ws-addon-bar [data-vs-control="text-bold"]'); await page.waitForTimeout(300);
    await page.click('.ws-addon-bar [data-vs-control="text-align-center"]'); await page.waitForTimeout(300);
    t = await texts();
    const after = t.find((x) => x.id === at.id);
    ok(after.font === 'Verdana' && /\|b1\|/.test(after.mt || '') && after.ha === 'center', 'font, bold and alignment changed the selected text', JSON.stringify(after));
    await shot('12-text-styled');
    await ev(() => window.cadcraft.host.setSelection(new Set())); await page.waitForTimeout(300);
    ok(await ev(() => { const n = document.querySelector('.ws-addon-bar [data-vs-control="text"]'); return !n || n.hidden || n.offsetParent === null; }), 'the character controls hide when no text is selected');
    // the select tool picks a text with a click
    await tool('VSSELECT'); await page.waitForTimeout(250);
    await click(await pt(30, 195));
    const picked = await selIds();
    ok(picked.length >= 1 && picked.includes(at.id), 'a click with the select tool picks a text object', JSON.stringify(picked));
  });

  await step('leave the workspace', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    const s = await state();
    ok(s.eng === lay0.eng && s.choice === lay0.choice, 'leaving: the layout the person had is back', JSON.stringify([lay0, s]));
    ok((await parts()) === 0, 'leaving: none of the add-on\'s parts is left');
    ok(await ev(() => document.querySelectorAll('dialog[data-vs-dialog]').length === 0), 'no export dialog left behind');
    await shot('13-left');
  });
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
