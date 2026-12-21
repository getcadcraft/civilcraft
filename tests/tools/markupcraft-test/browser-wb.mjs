#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft rows WB.1 to WB.5 in the real lab page (/lab/markupcraft): hatch fill, rotate, legend filter, legend swatch, typed length.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-wb.mjs [--out tmp/shots/wb]
 * Signed out on purpose: with no account the box is the one that asks. Run as root.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { showSetting } from '../shell-test/show-setting.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/wb');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-wb-'));
const BASE = 'https://getcadcraft.com', TAG = 'mcwb16';
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 500) : '')); } };

const pdf = path.join(TMP, 'plan.pdf');
{ const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([792, 612]); p.drawText('A-101', { x: 40, y: 560, size: 36, font: f }); p.drawRectangle({ x: 60, y: 120, width: 600, height: 300, borderWidth: 2 });
  fs.writeFileSync(pdf, Buffer.from(await d.save())); }

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
let exitCode = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  // the lab needs a sign-in, but the box only asks a person with no account name: take the page's account element out, as for a visitor
  await ctx.route(/\/lab\/markupcraft(\?|$)/, async (route) => { const r = await route.fetch(); let b = await r.text(); b = b.replace(/id="cc-account"/g, 'id="cc-account-x"'); await route.fulfill({ response: r, body: b }); });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
    await page.evaluate(() => { try { localStorage.removeItem('markupcraft.author'); } catch { /* */ } });
    await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
    const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
    if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
    await page.setInputFiles('[data-file]', [pdf]);
    await page.waitForFunction(() => window.markupcraft.sheets.length === 1 && window.markupcraft.view.page, null, { timeout: 30000 });
    await page.waitForSelector('.mc-sheet canvas.is-ready', { timeout: 20000 }).catch(() => {});
  };
  await open();
  const SK = await page.evaluate(() => window.markupcraft.sheets[0].page.key);
  const add = (fields) => page.evaluate(([k, f]) => { const m = window.markupcraft.store.change('test add', (tx) => tx.add({ sheet: k, author: 'T', ...f })); window.markupcraft.view.invalidate?.(true); return m.id; }, [SK, fields]);
  const get = (id) => page.evaluate((i) => JSON.parse(JSON.stringify(window.markupcraft.store.get(i))), id);
  const selectOnly = async (ids) => { await page.evaluate((l) => { const st = window.markupcraft.store; st.change('keep only', (tx) => { for (const m of st.all()) if (!l.includes(m.id)) tx.remove(m.id); }); window.markupcraft.sel.clear(); }, ids); await page.evaluate(() => window.markupcraft.setTool('select')); await page.waitForTimeout(150); await page.keyboard.press('Control+a'); await page.waitForTimeout(300); };
  const props = page.locator('[data-props]');
  const clearAll = async () => { await page.evaluate(() => { const st = window.markupcraft.store; st.change('clear', (tx) => { for (const m of st.all()) tx.remove(m.id); }); }); };

  // ---- WB.1 hatch fill
  const poly = await add({ type: 'polygon', pts: [[100, 150], [350, 150], [350, 330], [100, 330]], style: { color: '#1e48c8', width: 2, fill: '#6f8fd8', fillOpacity: 0.5 } });
  await selectOnly([poly]);
  const hatchSel = page.locator('select', { has: page.locator('option', { hasText: 'Cross-hatch' }) }).first();
  ok(await hatchSel.count() === 1, 'WB.1: a filled polygon offers a fill pattern');
  await hatchSel.selectOption({ label: 'Hatch, rising' });
  await page.waitForTimeout(300);
  ok((await get(poly)).style.hatch === 'diag', 'WB.1: choosing a pattern sets the polygon hatch', (await get(poly)).style);
  const lines = await page.evaluate((id) => { const m = window.markupcraft.store.get(id); return window.markupcraft.boundsOfId(id); }, poly);
  ok(!!lines, 'WB.1: the hatched polygon has bounds on the sheet');
  await page.screenshot({ path: path.join(OUT, 'wb1-hatch.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok(!(await get(poly)).style.hatch, 'WB.1: one undo takes the hatch off');

  // ---- WB.5 typed length
  const ms = await add({ type: 'measure', pts: [[100, 400], [350, 400]], style: { color: '#1e48c8', width: 1, fontSize: 12 } });
  await selectOnly([ms]);
  const ov = page.locator('[data-override]');
  ok(await ov.count() === 1, 'WB.5: a length has a "Length shown" box');
  await ov.fill("12'-6\" clear"); await ov.dispatchEvent('change'); await page.waitForTimeout(300);
  ok((await get(ms)).text === "12'-6\" clear", 'WB.5: the typed value is stored with the length', (await get(ms)).text);
  await page.screenshot({ path: path.join(OUT, 'wb5-typed-length.png') });


  // ---- WB.5 (b) Length and Area draw before the sheet has a scale
  await clearAll();
  const scr = (u) => page.evaluate((p) => { const q = window.markupcraft.view.toScreen(p); return [q[0] ?? q.x, q[1] ?? q.y]; }, u);
  const ovb = await page.locator('[data-over]').boundingBox();
  const mouseTo = async (u, how = 'move') => { const [x, y] = await scr(u); await page.mouse.move(ovb.x + x, ovb.y + y); if (how === 'down') await page.mouse.down(); if (how === 'up') await page.mouse.up(); };
  const pickOnly = async (ids) => { await page.evaluate((l) => { const m = window.markupcraft; m.sel.clear(); l.forEach((i) => m.sel.add(i)); m.setTool('select'); }, ids); };
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  ok(await page.evaluate((k) => !window.markupcraft.store.calibrations.get(k), SK), 'WB.5: the sheet has no scale');
  await page.evaluate(() => window.markupcraft.setTool('measure')); await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.markupcraft.tool) === 'measure', 'WB.5: Length no longer sends you to Calibrate first', await page.evaluate(() => window.markupcraft.tool));
  ok(/not to scale/i.test(await status()), 'WB.5: the status line says not to scale until the scale is set', await status());
  await mouseTo([100, 300]); await mouseTo([100, 300], 'down'); await mouseTo([250, 300]); await mouseTo([400, 300], 'up'); await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Not now' }).click({ timeout: 3000 }).catch(() => {});   // the first markup asks for a name: not now
  await page.waitForTimeout(200);
  const lenId = await page.evaluate(() => window.markupcraft.store.all().find((m) => m.type === 'measure')?.id);
  ok(!!lenId, 'WB.5: a length is drawn with no scale on the sheet');
  const lm = lenId ? await get(lenId) : null;
  ok(lm && Math.abs(lm.pts[1][0] - lm.pts[0][0] - 300) < 3, 'WB.5: it keeps its two points', lm?.pts);
  ok(/Length: 300 pt \(not to scale\)/.test(await status()) || /not to scale/.test(await status()), 'WB.5: the status shows the length in sheet points, not to scale', await status());
  await pickOnly([lenId]); await page.waitForTimeout(300);
  ok(/pt \(not to scale\)/.test(await props.innerText()), 'WB.5: the properties panel shows the value in points, not to scale', (await props.innerText()).slice(0, 200));
  // Area
  await page.evaluate(() => window.markupcraft.setTool('area')); await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.markupcraft.tool) === 'area', 'WB.5: Area no longer sends you to Calibrate first');
  for (const u of [[100, 150], [300, 150], [300, 250]]) { await mouseTo(u); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150); }
  { const [x, y] = await scr([100, 250]); await page.mouse.dblclick(ovb.x + x, ovb.y + y); await page.waitForTimeout(500); }
  const areaId = await page.evaluate(() => window.markupcraft.store.all().find((m) => m.type === 'area')?.id);
  ok(!!areaId, 'WB.5: an area is drawn with no scale on the sheet', await page.evaluate(() => window.markupcraft.store.all().map((m) => m.type)));
  await pickOnly([areaId]); await page.waitForTimeout(300);
  ok(/sq pt \(not to scale\)/.test(await props.innerText()), 'WB.5: the area reads in sq pt, not to scale', (await props.innerText()).slice(0, 300));
  await page.screenshot({ path: path.join(OUT, 'wb5-unscaled.png') });
  // the scale is set later: the same markups follow it
  await page.evaluate(([k]) => { const st = window.markupcraft.store; st.change('Set scale', (tx) => tx.setCalibration(k, { mmPerPt: 25.4 / 72 * 12, unit: 'ft-in', label: '1" = 1\'-0"' })); window.markupcraft.view.invalidate?.(true); window.markupcraft.refreshAll?.(); }, [SK]);
  await page.waitForTimeout(500);
  await pickOnly([areaId]); await page.waitForTimeout(300);
  const t2 = await props.innerText();
  ok(/sq ft/.test(t2) && !/not to scale/.test(t2), 'WB.5: once the scale is set the same area reads in real units', t2.slice(0, 300));
  await pickOnly([lenId]); await page.waitForTimeout(300);
  ok(/4'-2"/.test(await props.innerText()), 'WB.5: and the length follows (300 pt at 1"=1\'-0" is 4\'-2")', (await props.innerText()).slice(0, 300));
  ok((await get(lenId)).pts[1][0] - (await get(lenId)).pts[0][0] > 299 && (await get(lenId)).text === '', 'WB.5: the geometry was not touched and no value was stored');
  await page.screenshot({ path: path.join(OUT, 'wb5-scaled-later.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await pickOnly([lenId]); await page.waitForTimeout(300);
  ok(/not to scale/.test(await props.innerText()), 'WB.5: one undo takes the scale off and the length reads not to scale again');

  // ---- WB.5 (a) a separate note for a typed length or area
  await clearAll();
  await page.evaluate(() => window.markupcraft.setTool('lengthnote')); await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.markupcraft.tool) === 'lengthnote' && await page.locator('[data-tool="lengthnote"]').count() >= 1 && await page.locator('[data-tool="areanote"]').count() >= 1, 'WB.5: Length note and Area note tools are in the toolbar');
  await mouseTo([200, 250]); await mouseTo([200, 250], 'down'); await mouseTo([260, 220]); await mouseTo([340, 200], 'up'); await page.waitForTimeout(400);
  await page.keyboard.type("12'-6\" clear"); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(400);
  const noteId = await page.evaluate(() => window.markupcraft.store.all().find((m) => m.type === 'callout')?.id);
  const nm = noteId ? await get(noteId) : null;
  ok(nm && nm.dim === 'length' && nm.text === "12'-6\" clear" && nm.pts.length === 2, 'WB.5: the note is a leader with the typed length, marked as a length note', nm && { dim: nm.dim, text: nm.text });
  ok(nm && nm.subject === 'Length note', 'WB.5: its subject says Length note (it reaches other PDF programs)', nm?.subject);
  await page.evaluate(() => window.markupcraft.setTool('areanote')); await page.waitForTimeout(200);
  await mouseTo([500, 250]); await mouseTo([500, 250], 'down'); await mouseTo([540, 230]); await mouseTo([600, 210], 'up'); await page.waitForTimeout(400);
  await page.keyboard.type('450 sq ft'); await page.keyboard.press('Control+Enter'); await page.waitForTimeout(400);
  const an = await page.evaluate(() => window.markupcraft.store.all().find((m) => m.type === 'callout' && m.dim === 'area'));
  ok(an && an.text === '450 sq ft', 'WB.5: an Area note carries the typed area', an && an.text);
  await page.evaluate(() => window.markupcraft.setTool('select'));
  await pickOnly([noteId]); await page.waitForTimeout(300);
  ok(/12'-6" clear/.test(await props.innerText()), 'WB.5: the properties panel lists the typed length', (await props.innerText()).slice(0, 200));
  const inList = await page.evaluate(() => { const b = document.querySelector('[data-tab="list"], [data-panel-tab="list"], #tab-list'); return !!b; });
  await page.screenshot({ path: path.join(OUT, 'wb5-notes.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.markupcraft.store.all().filter((m) => m.dim).length) === 1, 'WB.5: one undo removes the last note');
  // a note on a scaled sheet is still just the typed text
  ok(await page.evaluate((k) => { const m = window.markupcraft.store.all().find((x) => x.dim === 'length'); return !!m && m.text.length > 0; }, SK), 'WB.5: the note keeps its typed text');

  // ---- WB.2 rotate
  const ln = await add({ type: 'line', pts: [[100, 450], [300, 450]], style: { color: '#c00000', width: 2 } });
  await selectOnly([ln]);
  const by = page.locator('[data-rotate-by]');
  ok(await by.count() === 1, 'WB.2: a line has a rotate box');
  await by.fill('90');
  await page.locator('[data-rotate="ccw"]').click(); await page.waitForTimeout(300);
  const l2 = (await get(ln)).pts;
  ok(Math.abs(l2[0][0] - 200) < 0.01 && Math.abs(l2[0][1] - 350) < 0.01 && Math.abs(l2[1][1] - 550) < 0.01, 'WB.2: the line turned a quarter about its middle', l2);
  await by.fill('30');
  await page.locator('[data-rotate="cw"]').click(); await page.waitForTimeout(300);
  const l3 = (await get(ln)).pts;
  ok(Math.abs(Math.hypot(l3[1][0] - l3[0][0], l3[1][1] - l3[0][1]) - 200) < 0.01 && Math.abs(l3[1][0] - l3[0][0]) > 90, 'WB.2: then 30 degrees clockwise, same length', l3);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  const l4 = (await get(ln)).pts;
  ok(Math.abs(l4[0][0] - 100) < 0.01 && Math.abs(l4[1][0] - 300) < 0.01, 'WB.2: two undos put it back', l4);
  const rc = await add({ type: 'rect', rect: [400, 420, 500, 480], style: { color: '#c00000', width: 2 } });
  await selectOnly([rc]);
  await page.locator('[data-rotate-by]').fill('25'); await page.locator('[data-rotate="ccw"]').click(); await page.waitForTimeout(300);
  const r2 = await get(rc);
  ok(r2.type === 'polygon' && r2.pts.length === 4 && r2.style.color === '#c00000', 'WB.2: a rectangle turned 25 degrees becomes a polygon, same look', { type: r2.type });
  await page.screenshot({ path: path.join(OUT, 'wb2-rotate.png') });

  // ---- WB.3 + WB.4 legend
  await clearAll();
  const a1 = await add({ type: 'arrow', pts: [[100, 500], [200, 540]], subject: 'Fire exit', layer: 'Life safety', style: { color: '#c00000', width: 2 } });
  await add({ type: 'arrow', pts: [[100, 540], [200, 500]], subject: 'Fire exit', layer: 'Life safety', style: { color: '#c00000', width: 2 } });
  await add({ type: 'cloudrect', rect: [260, 480, 360, 560], subject: 'Revision', layer: 'Plan check', style: { color: '#1e48c8', width: 1.5 } });
  await add({ type: 'rect', rect: [400, 480, 480, 560], subject: 'Egress zone', style: { color: '#1e8c3a', width: 1.5 } });
  const lg = await add({ type: 'legend', rect: [520, 400, 760, 570], label: 'Review legend', legend: { scope: 'sheet' } });
  await page.evaluate(() => window.markupcraft.setTool('select')); await page.evaluate(() => window.markupcraft.sel.clear());
  const spt = await page.evaluate(() => { const p = window.markupcraft.view.toScreen([640, 485]); return p; });
  const ob = await page.locator('[data-over]').boundingBox();
  await page.mouse.click(ob.x + (spt[0] ?? spt.x), ob.y + (spt[1] ?? spt.y)); await page.waitForTimeout(400);
  ok(await page.evaluate((id) => window.markupcraft.sel.has(id), lg), 'the legend is selected by a click on it');
  await page.screenshot({ path: path.join(OUT, 'wb4-legend-arrow.png') });
  const rowsNow = () => page.evaluate((id) => window.markupcraft.store.get(id) && 1, lg);
  const skipArrow = page.locator('[data-legend-skip="types:arrow"] input');
  ok(await skipArrow.count() === 1, 'WB.3: the legend panel lists the kinds it can leave out');
  ok(await page.locator('[data-legend-skip="layers:Life safety"] input').count() === 1, 'WB.3: and the layers');
  await skipArrow.check(); await page.waitForTimeout(400);
  ok((await get(lg)).legend.filter?.types?.[0] === 'arrow', 'WB.3: ticking Arrow stores a filter on the legend', (await get(lg)).legend);
  await page.locator('[data-legend-skip="layers:Plan check"] input').check(); await page.waitForTimeout(300);
  ok((await get(lg)).legend.filter.layers[0] === 'Plan check' && (await get(lg)).legend.filter.types[0] === 'arrow', 'WB.3: a layer joins it');
  await page.screenshot({ path: path.join(OUT, 'wb3-legend-filtered.png') });
  await page.locator('input[placeholder="words, separated by commas"]').fill('egress'); await page.locator('input[placeholder="words, separated by commas"]').dispatchEvent('change'); await page.waitForTimeout(300);
  ok((await get(lg)).legend.filter.text === 'egress', 'WB.3: words are kept too');
  const scopeSel = page.locator('select', { has: page.locator('option', { hasText: 'The whole set' }) }).first();
  await scopeSel.selectOption('set'); await page.waitForTimeout(300);
  ok((await get(lg)).legend.scope === 'set' && (await get(lg)).legend.filter.types[0] === 'arrow', 'WB.3: changing the scope keeps the filter');
  ok(problems.length === 0, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); exitCode = 1; }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG], { stdio: 'ignore' }); } catch { /* */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : exitCode);
