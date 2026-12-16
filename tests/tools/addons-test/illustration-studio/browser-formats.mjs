#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-formats.mjs (VX.7) — Illustration Studio 0.3.0 file types: open EPS / PDF, drop a picture, export with options in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on. The add-on folder addons/illustration-studio/ goes into THIS throwaway browser only, as an unsigned package with the developer
 * switch on (localStorage cc-addons-dev), the way tools/addons-test/browser-view-api.mjs does it. Screenshots: tmp/vx/studio/formats/.
 *   flock -w 5400 /var/lock/cmp-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-formats.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/formats'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
const ID = 'illustration-studio';
let pass = 0, fail = 0;
const T0 = Date.now(), ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   [' + Math.round((Date.now() - T0) / 1000) + 's] ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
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

  const FX = path.join(ROOT, 'tools/addons-test/illustration-studio/fixtures-formats');
  const count = () => ev(() => window.cadcraft.doc.all().length);
  const openFixture = async (name) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), ev(() => { delete window.showOpenFilePicker; window.cadcraft.host.openFile(); })]);
    await chooser.setFiles(path.join(FX, name));
    await confirmPick(name);
    await page.waitForTimeout(3500);
  };
  // CadCraft has readers of its own for these types, so the first time the person is asked which one; the add-on's is the first choice
  const confirmPick = async (name) => {
    const dlg = await page.waitForSelector('dialog[open] input[name="cc-reader"]', { timeout: 3000 }).catch(() => null);
    if (!dlg) return false;
    await page.locator('dialog[open] button[data-key="go"]').last().click({ timeout: 5000 });
    console.log('  (asked which reader for ' + name + ': chose the add-on)');
    return true;
  };
  const history = () => ev(() => document.body.textContent);

  await step('File > Open an EPS file', async () => {
    const fx = await ev(() => window.ccAddons.files.acceptTypes().flatMap((t) => t.extensions));
    ok(['.eps', '.ps', '.pdf', '.ai', '.jpg', '.png'].every((e) => fx.includes(e)), 'the open dialog accepts .eps .ps .pdf .ai .jpg .png from the add-on', fx.join());
    await openFixture('03-hard.eps');
    const n = await count();
    ok(n >= 9, 'the EPS opens as a new drawing with its art (' + n + ' entities)', String(n));
    const info = await ev(() => { const { doc } = window.cadcraft; const all = doc.all(); const groups = new Set(); for (const e of all) for (const r of (e.xd?.CADCRAFT_GROUP || [])) if (r[0] === 1000 && r[1] !== '=') groups.add(r[1]); return { groups: [...groups], types: [...new Set(all.map((e) => e.type))] }; });
    ok(info.groups.some((g) => /03-hard/.test(g)), 'everything is grouped under the file name', JSON.stringify(info));
    ok(info.types.includes('text') && info.types.includes('hatch'), 'it holds text and filled shapes of the add-on', info.types.join());
    ok(/Imported \d+ paths/.test(await history()), 'the command history says what was read');
    await ev(() => window.cadcraft.view.fit?.()); await page.waitForTimeout(500);
    await shot('1-eps-opened');
  });

  await step('File > Open a two-page PDF', async () => {
    await openFixture('15-pages-form-image.pdf');
    const boards = await ev(() => window.cadcraft.doc.all().filter((e) => e.layer === 'VS-Artboard' && e.type === 'poly').length);
    ok(boards === 2, 'each PDF page is an artboard (2)', String(boards));
    await ev(() => window.cadcraft.view.fit?.()); await page.waitForTimeout(500);
    await shot('2-pdf-opened');
    await openFixture('12-encrypted.pdf');
    ok(/encrypted/i.test(await history()), 'an encrypted PDF says so in plain words');
  });

  await step('drop a picture on the open drawing', async () => {
    await openFixture('02-prolog.eps');
    const n0 = await count();
    const made = await ev(async () => {
      const mk = (type, name) => new Promise((ok) => { const c = document.createElement('canvas'); c.width = 96; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 96, 48); g.fillStyle = '#fff'; g.fillRect(10, 10, 40, 20); c.toBlob((b) => ok(new File([b], name, { type })), type); });
      const dt = new DataTransfer(); dt.items.add(await mk('image/jpeg', 'photo.jpg'));
      const stage = document.querySelector('[data-stage]'), r = stage.getBoundingClientRect();
      const e = new DragEvent('drop', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5, dataTransfer: dt });
      stage.dispatchEvent(e); return true;
    });
    // a picture type (JPEG, PNG, WebP, GIF) is never asked about (the app, VX.8): the reader of the add-on whose layout is on is used
    const asked = await page.waitForSelector('dialog[open] input[name="cc-reader"]', { timeout: 4000 }).catch(() => null);
    ok(!asked, 'a picture is not asked about: the add-on whose layout is on reads it');
    await page.waitForTimeout(2500);
    const n1 = await count();
    ok(made && n1 === n0 + 1, 'the dropped JPEG is one picture in the drawing', n0 + ' -> ' + n1);
    await ev(() => window.cadcraft.view.fit?.()); await page.waitForTimeout(400);
    await shot('4-picture-placed');
  });

  await step('export with options', async () => {
    const dl = async (id, set) => {
      const run = ev((i) => window.ccAddons.files.exportWith(i), id);
      await page.waitForSelector('dialog[open] [data-opt]', { timeout: 8000 });
      await shot('5-export-' + id.split(':').pop());
      await set();
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('dialog[open] button[data-key="go"]')]);
      const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c);
      await run; return { name: d.suggestedFilename(), bytes: Buffer.concat(chunks) };
    };
    const pdf = await dl('illustration-studio:vs-pdf-out', async () => { await page.selectOption('dialog[open] [data-opt="boards"]', 'all'); });
    ok(pdf.name.endsWith('.pdf') && pdf.bytes.subarray(0, 5).toString() === '%PDF-', 'PDF export writes a PDF (' + pdf.bytes.length + ' bytes)');
    fs.writeFileSync(path.join(SHOTS, 'export-' + layout + '.pdf'), pdf.bytes);
    const eps = await dl('illustration-studio:vs-eps-out', async () => {});
    ok(eps.name.endsWith('.eps') && eps.bytes.subarray(0, 21).toString() === '%!PS-Adobe-3.0 EPSF-3', 'EPS export writes EPS');
    const sizeOf = (b) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
    const p1 = await dl('illustration-studio:vs-png-out', async () => { await page.selectOption('dialog[open] [data-opt="scale"]', '1'); });
    const p3 = await dl('illustration-studio:vs-png-out', async () => { await page.selectOption('dialog[open] [data-opt="scale"]', '3'); });
    ok(p1.bytes[1] === 0x50 && Math.abs(sizeOf(p3.bytes).w - 3 * sizeOf(p1.bytes).w) <= 3, 'PNG export: 3x is three times 1x', JSON.stringify([sizeOf(p1.bytes), sizeOf(p3.bytes)]));
    const j = await dl('illustration-studio:vs-jpg-out', async () => { await page.fill('dialog[open] [data-opt="quality"]', '40'); });
    ok(j.bytes[0] === 0xff && j.bytes[1] === 0xd8, 'JPEG export writes a JPEG at quality 40 (' + j.bytes.length + ' bytes)');
  });

  await step('Save as lists the file types', async () => {
    await fire('SAVEAS');
    await page.waitForSelector('dialog[open] input[name="cc-format"]', { timeout: 8000 });
    const formats = await page.$$eval('dialog[open] input[name="cc-format"]', (l) => l.map((r) => r.value));
    ok(['pdf', 'eps', 'png', 'jpg'].every((k) => formats.some((f) => f.includes('vs-' + k + '-out'))), 'Save as offers PDF, EPS, PNG and JPEG', formats.join());
    await shot('6-saveas');
    await page.click('dialog[open] [data-key="cancel"]');
  });
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
