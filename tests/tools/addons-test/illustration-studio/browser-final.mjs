#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-final.mjs — the last round (VX.5g) of Illustration Studio 0.3.0 in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on: (1) this drawing's swatches and the active artboard travel in the drawing file (a DXF save and open), (2) tool keys over the drawing (the bare letter,
 * ':' then a letter, after leaving the layout), (3) the app's text width against the real canvas. The add-on folder addons/illustration-studio/ goes into THIS throwaway browser only, as an unsigned package with the developer
 * switch on (localStorage cc-addons-dev), the way tools/addons-test/browser-view-api.mjs does it. Screenshots: tmp/vx/studio/polish/.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-final.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/polish'); fs.mkdirSync(SHOTS, { recursive: true });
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
  const runCmd = (name) => ev((n) => window.cadcraft.engine.run(n), name);
  const over = () => ev(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const pt = async (x, y) => { const o = await over(); const s = await ev(([a, c]) => window.cadcraft.view.toScreen(a, c), [x, y]); return { x: o.x + s.x, y: o.y + s.y }; };
  const drag = async (a, c, { steps = 10 } = {}) => {
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (c.x - a.x) * i / steps, a.y + (c.y - a.y) * i / steps); await page.waitForTimeout(15); }
    await page.mouse.up(); await page.waitForTimeout(200);
  };
  const tool = (cmd) => pickTool(page, cmd);
  const frame = (cx, cy, zoom) => ev(([a, b, z]) => { const { view } = window.cadcraft; view.cx = a; view.cy = b; view.zoom = z; view.invalidate?.(true); return true; }, [cx, cy, zoom]);
  const state = () => ev(() => ({ eng: window.ccWorkspaceEngine?.layout || null, choice: window.ccShellWorkspace?.get?.() ?? null, main: document.querySelector('main')?.dataset.wsLayout || null }));
  for (let w = 0; w < 80 && ((await state()).main || 'standard') !== layout; w++) await page.waitForTimeout(250);
  ok(((await state()).main || 'standard') === layout, 'interface style ' + layout + ' is on', JSON.stringify(await state()));
  await ev(() => { const { doc } = window.cadcraft; for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id)); return doc.all().length; });
  const lineValue = () => ev(() => document.querySelector('[data-cmd-input]')?.value ?? null);
  const clearLine = () => ev(() => { const l = document.querySelector('[data-cmd-input]'); if (l) { l.value = ''; l.blur(); } return true; });
  const pressed = (cmd) => ev((c) => document.querySelector('.ws-addon-tool[data-cmd="' + c + '"]')?.getAttribute('aria-pressed') === 'true', cmd);
  const hoverCanvas = async () => { const o = await over(); await page.mouse.move(o.x + o.w * 0.6, o.y + o.h * 0.5); await page.waitForTimeout(150); };

  // ================================================================ tool keys over the drawing
  await step('tool keys: in the layout', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    ok((await state()).eng === 'addon:illustration-studio', 'the layout "Illustration Studio" is on');
    const info = await ev(() => ({ n: document.querySelectorAll('.ws-addon-tool').length }));
    ok(info.n > 0, 'the tool column is there');
    await runCmd('VSSELECT'); await page.waitForTimeout(300);
    await clearLine(); await hoverCanvas();
    ok((await lineValue()) === '', 'the command line is empty');
    await page.keyboard.press('m'); await page.waitForTimeout(500);
    ok(await pressed('VSRECT'), 'M over the drawing selects the Rectangle tool');
    ok((await lineValue()) === '', 'and the letter did not land in the command line', String(await lineValue()));
    await page.keyboard.press('l'); await page.waitForTimeout(500);
    ok(await pressed('VSELLIPSE'), 'L selects the Ellipse tool');
    await page.keyboard.press('v'); await page.waitForTimeout(500);
    ok(await pressed('VSSELECT') && !(await pressed('VSELLIPSE')), 'V goes back to the Selection tool');
    await page.keyboard.press('m'); await page.waitForTimeout(300);
    await shot('k1-rect-by-key');
    // a colon then a letter belongs to the command line
    await runCmd('VSSELECT'); await page.waitForTimeout(300);
    await clearLine(); await hoverCanvas();
    await page.keyboard.press(':'); await page.waitForTimeout(250);
    ok(await ev(() => document.activeElement === document.querySelector('[data-cmd-input]')), "':' put the focus in the command line");
    await page.keyboard.press('l'); await page.waitForTimeout(300);
    ok((await lineValue()) === 'l' && !(await pressed('VSELLIPSE')) && (await pressed('VSSELECT')), "':' then L is a letter of the command line: no tool changed", JSON.stringify([await lineValue(), await pressed('VSELLIPSE')]));
    await shot('k2-colon-letter');
    await page.keyboard.press('Escape'); await clearLine(); await page.waitForTimeout(200);
    // a field has the letters
    await hoverCanvas(); await page.keyboard.press('v'); await page.waitForTimeout(300);
    ok(await pressed('VSSELECT'), 'the line left again: a tool key works again (V)');
  });
  await step('tool keys: after leaving the layout', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    ok((await state()).eng !== 'addon:illustration-studio', 'the layout is off');
    await clearLine(); await hoverCanvas();
    await page.keyboard.press('m'); await page.waitForTimeout(400);
    const got = await lineValue();
    ok(got === 'm', 'M over the drawing is a letter of the command line again', JSON.stringify(got));
    ok(!(await pressed('VSRECT')), 'and no tool started');
    await shot('k3-after-leaving');
    await page.keyboard.press('Escape'); await clearLine();
    await page.waitForTimeout(200);
  });

  // ================================================================ text widths: the app's measure against the real canvas
  await step('text widths', async () => {
    const r = await ev(async () => {
      const { textWidth } = await import('/assets/apps/cadcraft/dev/geom.js');
      const cv = document.createElement('canvas').getContext('2d');
      const out = {};
      for (const [name, font] of [['builtin', ''], ['Times New Roman', 'Times New Roman'], ['Courier New', 'Courier New'], ['Georgia', 'Georgia']]) {
        const face = font ? '"' + font + '"' : 'Helvetica, Arial, "Liberation Sans"';
        cv.font = '1000px ' + face + ', sans-serif';
        const cap = cv.measureText('H').actualBoundingBoxAscent / 1000, w = cv.measureText('Hamburgefons').width / 1000;
        out[name] = { app: textWidth('Hamburgefons', { h: 1, wf: 1, ...(font ? { font } : {}) }), canvasAtCapHeight1: w / cap, capRatio: cap };
      }
      return out;
    });
    console.log('   text width of one word at height 1, the app against the real canvas (width / capital height): ' + JSON.stringify(r));
    const b = r.builtin;
    ok(Math.abs(b.app / b.canvasAtCapHeight1 - 1) < 0.03, 'on the built-in face the app\'s width is within 3 percent of the canvas width (' + (b.app / b.canvasAtCapHeight1).toFixed(4) + ')');
  });

  // ================================================================ lettering in the exports (the badge had none)
  await step('lettering in the SVG export', async () => {
    const r = await ev(async () => {
      const { doc } = window.cadcraft; const out = {};
      let id = null;
      doc.change('diag text', () => { id = doc.add({ type: 'text', layer: '0', x: 5, y: 5, rot: 0, h: 6, s: 'HELLO', ha: 'left', va: 'baseline' }).id; });
      out.id = id;
      try {
        const { makeTextApi } = await import('/assets/apps/cadcraft/dev/addons/api-text.js');
        const o = await makeTextApi({ doc, redraw() {} }).outlines(id);
        out.outlines = o === null ? null : { n: o.length, pts: o[0]?.points?.length };
      } catch (e) { out.outlinesError = String(e.message || e).slice(0, 200); }
      const x = window.ccAddons.exporters().find((e) => /svg/i.test(e.extension || e.label || ''));
      const svg = x ? String(await x.write(doc)) : '';
      out.svgPaths = (svg.match(/<path /g) || []).length; out.svgHead = svg.slice(0, 300).replace(/\s+/g, ' ');
      out.drawingTexts = doc.all().filter((e) => e.type === 'text').length;
      out.entityKeys = Object.keys(doc.get(id) || {}).join();
      return out;
    });
    console.log('   lettering diagnostic: ' + JSON.stringify(r));
    ok(r.outlines && r.outlines.n >= 5, 'api.text.outlines gives the letters of HELLO here', JSON.stringify(r));
    ok(r.svgPaths >= 1, 'the add-on\'s SVG export writes the lettering as shapes', JSON.stringify(r));
    await ev(() => { const { doc } = window.cadcraft; for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id)); });
  });

  // ================================================================ this drawing's swatches and the active artboard live in the file
  await step('swatches and artboards in the file', async () => {
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2000);
    ok((await state()).eng === 'addon:illustration-studio', 'back in the layout');
    await frame(100, 60, 3.0); await page.waitForTimeout(300);
    await ev(() => { window.cadcraft.doc.meta.name = 'final-roundtrip'; });
    const sw = page.locator('.ws-addon-stage-right [data-vs-swatches="shared"] .vsx-swatch').nth(4);
    const col = await sw.getAttribute('title');
    await sw.click(); await page.waitForTimeout(250);
    await page.locator('.ws-addon-stage-right [data-vs-control="swatch-add"]').first().click(); await page.waitForTimeout(300);
    const rowColors = () => ev(() => [...document.querySelectorAll('.ws-addon-stage-right [data-vs-swatches="drawing"] .vsx-swatch')].map((b) => b.title.toLowerCase()));
    ok((await rowColors()).includes(String(col).toLowerCase()), 'a swatch is in "This drawing": ' + col, JSON.stringify(await rowColors()));
    // two artboards; the second one is the active one
    await tool('VSARTBOARD'); await page.waitForTimeout(250);
    await drag(await pt(10, 10), await pt(90, 70)); await drag(await pt(120, 10), await pt(210, 70));
    await runCmd('VSSELECT'); await page.waitForTimeout(250);
    const rows = page.locator('.ws-addon-stage-right .vsx-boardrow');
    ok((await rows.count()) === 2, 'two artboards in the panel');
    const activeRow = () => ev(() => [...document.querySelectorAll('.ws-addon-stage-right .vsx-boardrow')].findIndex((r) => r.getAttribute('aria-selected') === 'true'));
    await rows.nth(1).click(); await page.waitForTimeout(500);
    ok((await activeRow()) === 1, 'the second artboard is the active one');
    const inFile = await ev(() => { const d = window.cadcraft.doc.meta.addonData?.['illustration-studio']; return d ? { keys: Object.keys(d), swatches: d.swatches, active: d.activeBoard } : null; });
    ok(inFile && Array.isArray(inFile.swatches) && inFile.swatches.map((c) => c.toLowerCase()).includes(String(col).toLowerCase()) && inFile.active?.name, 'the drawing\'s own data holds the swatches and the active artboard', JSON.stringify(inFile));
    const onDevice = await ev(() => Object.keys(localStorage).filter((k) => /swatches\.d\./.test(k)));
    ok(onDevice.length === 0, 'and no per-drawing swatch list was written to the device', JSON.stringify(onDevice));
    await shot('f1-before-save');
    // save as DXF through the app's own writer, open it again through the app's own Open
    const dxf = await ev(async () => { const { writeDxf } = await import('/assets/apps/cadcraft/dev/dxf.js'); const o = writeDxf(window.cadcraft.doc); return typeof o === 'string' ? o : o.text ?? o.dxf; });
    ok(/CADCRAFT_ADDONDATA/.test(dxf), 'the DXF carries the add-on data block (' + dxf.length + ' characters)');
    const file = path.join(SHOTS, 'roundtrip-' + layout + '.dxf'); fs.writeFileSync(file, dxf);
    // forget the in-page state the way a person starting again would: a new, empty drawing, then Open
    await ev(() => { try { window.cadcraft.host.newDrawing?.(); } catch { /* the app's own */ } });
    await page.waitForTimeout(800); await dismissAutosave(); await dismissDialogs();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), ev(() => { delete window.showOpenFilePicker; window.cadcraft.host.openFile(); })]);
    await chooser.setFiles(file);
    const dlg = await page.waitForSelector('dialog[open] input[name="cc-reader"]', { timeout: 3000 }).catch(() => null);
    if (dlg) await page.locator('dialog[open] button[data-key="go"]').last().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(3500);
    const back = await ev(() => { const d = window.cadcraft.doc.meta.addonData?.['illustration-studio']; return { n: window.cadcraft.doc.all().length, boards: document.querySelectorAll('.ws-addon-stage-right .vsx-boardrow').length, data: d ? { swatches: d.swatches, active: d.activeBoard } : null }; });
    console.log('   reopened: ' + JSON.stringify(back));
    ok(back.boards === 2 && back.data && back.data.swatches?.length >= 1, 'the DXF opened again: two artboards and the data are in the drawing', JSON.stringify(back));
    ok((await rowColors()).includes(String(col).toLowerCase()), 'the swatch is back in "This drawing" after opening', JSON.stringify(await rowColors()));
    ok((await activeRow()) === 1, 'the second artboard is still the active one after opening (the first would be the fallback)', String(await activeRow()));
    await shot('f2-after-open');
  });
  await runCmd('VSWORKSPACE').catch(() => {}); await page.waitForTimeout(1200);
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
