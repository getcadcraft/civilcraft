#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-coord-grid.mjs — the coordinate grid over the CivilCraft plan, against /lab/civilcraft (the dev build); the DXF is then
 * opened in /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1223 --lab --timeout 600 -- tools/civilcraft-test/browser-coord-grid.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-coord-grid');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const boot = async () => {
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const load = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'grid.civilcraft.json'); }, typeof text === 'string' ? text : JSON.stringify(text));
    await wait(1000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  };
  const items = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.layer === 'V-GRID-COOR'));
  const texts = async () => (await items()).filter((i) => i.kind === 'text');
  const segs = async () => (await items()).find((i) => i.kind === 'segs')?.segs || [];
  const rec = () => E(() => window.civilcraft.project.state.coordGrid || null);
  const cmd = async (c) => { await E((c) => window.civilcraft.command(c), c); await wait(); };
  const openDlg = async () => { await cmd('coord-grid'); await page.waitForSelector('[data-cg-dialog][open]'); };
  const okDlg = async () => { await page.click('[data-cg-ok]'); await wait(500); };
  const view = () => E(() => { const v = window.civilcraft.view; return { z: v.zoom, o: v.viewBounds() }; });

  await boot();
  // large coordinates, a little ground: state plane sized
  const pts = [['1', 6150012, 2080040, 10, 'GRD'], ['2', 6150720, 2080060, 14, 'GRD'], ['3', 6150700, 2080440, 18, 'GRD'], ['4', 6150030, 2080420, 12, 'GRD'], ['5', 6150360, 2080250, 20, 'GRD']];
  await load({ format: 'civilcraft-project', version: 1, name: 'grid', units: 'ft', seq: 900, points: pts });
  await cmd('fit'); await wait(600);
  const before = await view();

  console.log('\n1. the menu and the dialog');
  ok(await page.$$eval('[data-cmd="coord-grid"]', (l) => l.length) > 0 && await page.$$eval('[data-cmd="table-points"]', (l) => l.length) > 0, 'Coordinate grid… is in the menu that holds the plan tables');
  const tab = page.locator('[data-rib-tab="geometry"], [role="tab"]:has-text("Geometry")').first();
  if (await tab.count()) { await tab.click(); await wait(); }
  const rib = await E(() => [...document.querySelectorAll('button')].filter((b) => /Coordinate grid/.test(b.textContent + b.title + (b.getAttribute('aria-label') || '')) && b.offsetParent).length);
  await shot('01-ribbon');
  ok(rib > 0, 'a visible Coordinate grid button on the Geometry tab', rib);
  ok(!(await items()).length, 'off at first');
  await openDlg();
  const d = await E(() => ({ show: document.querySelector('[data-cg-show]').checked, auto: document.querySelector('[data-cg-auto]').checked, sp: document.querySelector('[data-cg-spacing]').value, dis: document.querySelector('[data-cg-spacing]').disabled, mm: document.querySelector('[data-cg-mm]').value }));
  ok(!d.show && d.auto && d.dis && d.sp === '100' && d.mm === '2.5', 'the dialog: Show off, automatic spacing 100 for 708 ft, text 2.5 mm', d);
  await shot('02-dialog');
  await page.check('[data-cg-show]'); await okDlg();

  console.log('\n2. lines and labels');
  let tx = await texts(), sg = await segs();
  const t = tx.map((i) => i.text);
  ok(sg.length === 7 + 4 && sg.every((s) => (s[0] === s[2] && s[0] % 100 === 0) || (s[1] === s[3] && s[1] % 100 === 0)), '7 easting and 4 northing lines on multiples of 100', sg.length);
  ok(t.length === 22 && t.includes('E 6150100') && t.includes('N 2080400') && t.every((s) => /^[NE] \d{7}$/.test(s)), 'labeled at both ends in whole numbers', t.slice(0, 6));
  const south = tx.filter((i) => i.text === 'E 6150100');
  ok(south.length === 2 && Math.min(...south.map((i) => i.y)) < 2080040 && Math.max(...south.map((i) => i.y)) > 2080440 && south.every((i) => Math.abs(i.rot - Math.PI / 2) < 1e-9), 'easting labels outside the box, read from the right', south);
  await cmd('fit'); await wait(600);
  const after = await view();
  ok(Math.abs(after.z - before.z) / before.z < 1e-6, 'zoom extents is not made larger by the labels', [before.z, after.z]);
  await E(() => window.civilcraft.view.zoomBy?.(0.8)); await wait(300);
  await page.mouse.move(800, 500); await page.mouse.wheel(0, 300); await wait(700);
  await shot('03-lines');
  const z0 = (await texts())[0].mm;
  ok(z0 === 2.5, 'text keeps its paper size when zoomed', z0);
  await cmd('fit'); await wait(400);

  console.log('\n3. crosses, typed spacing, refusal, window');
  await openDlg(); await page.check('[data-cg-style="crosses"]'); await okDlg();
  sg = await segs();
  ok(sg.length === 7 * 4 * 2 && (await texts()).length === 22, 'a cross at each of the 28 meeting points, labels stay at the edge', sg.length);
  await page.mouse.wheel(0, 200); await wait(700); await shot('04-crosses');
  await openDlg(); await page.check('[data-cg-style="lines"]'); await page.uncheck('[data-cg-auto]'); await page.fill('[data-cg-spacing]', '50'); await okDlg();
  ok((await rec()).spacing === 50 && !(await rec()).auto && (await texts()).some((i) => i.text === 'E 6150050'), 'spacing 50 replaces Automatic');
  await openDlg(); await page.fill('[data-cg-spacing]', '1'); await okDlg();
  const err = await E(() => document.querySelector('[data-cg-error]')?.textContent || '');
  ok(/more than 400 lines/.test(err) && /1\.78 ft/.test(err) && (await rec()).spacing === 50, 'spacing 1 is refused in words with the smallest spacing, nothing changed', err);
  await shot('05-refused');
  await page.click('[data-cg-cancel]'); await wait(200);
  await openDlg(); await page.check('[data-cg-cover="window"]');
  for (const [k, v] of [['minn', 2080000], ['maxn', 2080200], ['mine', 6150000], ['maxe', 6150300]]) await page.fill('[data-cg-' + k + ']', String(v));
  await page.check('[data-cg-labels="bare"]'); await okDlg();
  const wt = (await texts()).map((i) => i.text);
  ok((await segs()).length === 7 + 5 && wt.includes('6150300') && wt.includes('2080000') && !wt.some((s) => /[NE]/.test(s)), 'a typed window covers, numbers only', [wt.length, wt.slice(0, 4)]);
  await openDlg(); await page.check('[data-cg-cover="extents"]'); await page.check('[data-cg-labels="ne"]'); await page.check('[data-cg-auto]'); await okDlg();

  console.log('\n4. undo, the Show switch, plan text off');
  await openDlg(); await page.check('[data-cg-style="crosses"]'); await okDlg();
  await cmd('undo');
  ok((await rec()).style === 'lines' && (await segs()).length === 11, 'Undo takes a change of the grid back');
  ok(await page.isChecked('[data-cg-check]'), 'the Show list has Coordinate grid, ticked');
  await page.click('[data-cg-check]'); await wait(500);
  ok(!(await items()).length, 'unticked: lines and labels are gone');
  await page.click('[data-cg-check]'); await wait(500);
  ok((await items()).length > 20, 'ticked: back');
  await page.click('[data-show="textLabels"]'); await wait(500);
  ok(!(await texts()).length && (await segs()).length === 11, 'Text and labels off hides the labels, the lines stay');
  await page.click('[data-show="textLabels"]'); await wait(500);
  ok(await E(() => window.civilcraft.view.scene().layers.some((l) => l.name === 'V-GRID-COOR' && l.label === 'Coordinate grid')), 'the layer is named Coordinate grid');

  console.log('\n5. save and reload');
  const want = await rec();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), E(() => window.civilcraft.command('save'))]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  await boot(); await load(saved); await cmd('fit'); await wait(800);
  ok(JSON.stringify(await rec()) === JSON.stringify(want) && (await segs()).length === 11, 'the grid is back as set', await rec());

  console.log('\n6. PDF and DXF');
  await cmd('pdf'); await page.waitForSelector('[data-plot-go]');
  const [pdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-plot-go]')]);
  const pdf = fs.readFileSync(await pdl.path());
  let text = pdf.toString('latin1');
  for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { text += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { /* not packed */ } }
  ok(text.includes('(E 6150100)') && text.includes('(N 2080400)'), 'the PDF holds the labels', [pdf.length]);
  fs.writeFileSync(path.join(SHOTS, 'plot.pdf'), pdf);
  await cmd('dwg'); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-dwg] [data-dwg-go], [data-dwg] button[value="ok"], [data-dwg] .btn-plot')]);
  const dxfPath = path.join(SHOTS, 'grid.dxf');
  fs.copyFileSync(await xdl.path(), dxfPath);
  const dxf = fs.readFileSync(dxfPath, 'utf8');
  ok(dxf.includes('V-GRID-COOR') && dxf.includes('E 6150100'), 'the DXF holds the grid layer');

  console.log('\n7. the DXF in /lab/cadcraft');
  const cad = await ctx.newPage();
  cad.on('pageerror', (e) => problems.push('cad pageerror: ' + e.message));
  await cad.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await cad.waitForFunction(() => !!window.cadcraft);
  while (await cad.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await cad.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await cad.waitForTimeout(150); }
  const [fc] = await Promise.all([cad.waitForEvent('filechooser', { timeout: 20000 }), cad.evaluate(() => { window.cadcraft.engine.text('OPEN'); })]);
  await fc.setFiles(dxfPath);
  await cad.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.layer === 'V-GRID-COOR'), null, { timeout: 30000 });
  const got = await cad.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'V-GRID-COOR').map((e) => ({ ...e })));
  const lines = got.filter((e) => e.type === 'line'), words = got.filter((e) => e.type === 'text').map((e) => e.s);
  ok(lines.length === 11 && words.length === 22, 'LINE and TEXT on the grid layer', [lines.length, words.length, got[0]]);
  ok(lines.some((l) => l.x1 === 6150100 && l.x2 === 6150100) && lines.some((l) => l.y1 === 2080200 && l.y2 === 2080200), 'at true coordinates', lines.slice(0, 3));
  await cad.evaluate(() => { window.cadcraft.view.fit({ minX: 6150085, minY: 2080185, maxX: 6150115, maxY: 2080215 }); });
  await cad.waitForTimeout(600);
  await cad.evaluate(() => { const e = window.cadcraft.engine; e.text('ID'); e.text('INT'); });
  const p = await cad.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(6150100, 2080200); return { x: r.left + s.x + 3, y: r.top + s.y - 2 }; });
  await cad.mouse.move(p.x, p.y); await cad.waitForTimeout(300); await cad.mouse.click(p.x, p.y); await cad.waitForTimeout(500);
  const log = await cad.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
  ok(/X\s*=\s*6150100(\.0+)?\b/.test(log) && /Y\s*=\s*2080200(\.0+)?\b/.test(log), 'ID on a meeting point gives the label values', log.slice(-200));
  await cad.screenshot({ path: path.join(SHOTS, '06-cadcraft-id.png') });

  const errs = problems.filter((p) => !/status of 429/.test(p));   // the lab's rate limit after repeated runs
  ok(!errs.length, 'no page errors', errs.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL crashed: ' + (e.stack || e.message));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
