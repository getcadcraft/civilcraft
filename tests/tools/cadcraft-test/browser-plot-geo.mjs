#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plot-geo.mjs (MW.793): the drawing's location in a plotted PDF and PDFATTACH placing it again, on /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw793 --lab -- tools/cadcraft-test/browser-plot-geo.mjs --shots tmp
 */
// gpu-with: public_html/assets/apps/cadcraft/dev public_html/assets/vendor/proj4/current
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launch, labCookie, machine, remote, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
const imports = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8')).imports || {};
registerHooks({ resolve(spec, ctx, next) { return spec === 'proj4' && imports[spec] ? { url: pathToFileURL(path.join(REPO, 'public_html', imports[spec])).href, shortCircuit: true } : next(spec, ctx); } });
const proj4 = (await import('proj4')).default;
const { readPdfLocation } = await import(pathToFileURL(path.join(APP, 'pdf-geo-read.js')).href);
const a = process.argv.slice(2), si = a.indexOf('--shots'), SHOTS = si >= 0 ? a[si + 1] : null;
const UTM33 = '+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs';
const E0 = 500100, N0 = 6651000;   // drawing 0,0 is here on the grid
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'plotgeo-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {   // a reload after unsaved work offers "Recover your work?": discard it
  new MutationObserver(() => { const b = document.querySelector('[data-autosave-dialog][open] [data-autosave-discard]'); if (b) b.click(); })
    .observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
});
const open = async () => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  p.setDefaultTimeout(30000);
  await p.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await p.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 90000 }).catch(async (e) => {
    console.log('  the app did not start: ' + p.url() + ' · ' + await p.title() + ' · ' + problems.join(' | ').slice(0, 600) + ' · ' + (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 300));
    throw e;
  });
  await p.waitForTimeout(1500);
  return p;
};
let page = await open();
console.log('== machine: ' + await machine(page));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
const enter = async () => { await page.click('[data-cmd-input]'); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
const text = () => page.evaluate(() => document.body.innerText);
const geoBox = () => page.evaluate(() => { const b = document.querySelector('[data-plot-geobox]'); return { shown: !!b && !b.hidden && b.getBoundingClientRect().height > 0, checked: !!b?.querySelector('input').checked }; });
const setSel = (sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const openPlot = async () => { await typeCmd('ZOOM'); await typeCmd('E'); await typeCmd('PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' }); await page.waitForTimeout(1200); };
const closePlot = async () => { await page.click('[data-plot-close]'); await page.waitForTimeout(300); };
let nPdf = 0;
const savePdf = async () => {
  await page.waitForFunction(() => !document.querySelector('[data-plot-save]').disabled);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-plot-save]')]);
  const f = path.join(TMP, 'plot' + (++nPdf) + '.pdf'); await dl.saveAs(f); await page.waitForTimeout(300);
  return { file: f, bytes: fs.readFileSync(f) };
};
const lineEnds = () => page.evaluate(() => [...window.cadcraft.doc.model.values()].filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2]));
const drawLines = async () => { await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('0,50'); await enter(); };   // typed points after the first are relative
const setLocation = async () => {
  await typeCmd('GEOGRAPHICLOCATION'); await typeCmd('32633'); await page.waitForTimeout(800);
  await typeCmd('GEOGRAPHICLOCATION'); await enter();
  await page.waitForSelector('[data-map-dialog]');
  for (const [k, v] of [['x', 0], ['y', 0], ['e', E0], ['n', N0], ['rot', 0]]) await page.fill('[data-map-place="' + k + '"]', String(v));
  await page.click('[data-map-crs-apply]'); await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelectorAll('[data-map-dialog]').forEach((d) => d.close?.()));
};
const metres = (p, [lon, lat]) => Math.hypot((p.lat - lat) * 111412, (p.lon - lon) * 111412 * Math.cos(lat * Math.PI / 180));

try {
  console.log('== 4. no location: not offered');
  await page.evaluate(() => window.cadcraft.doc.change('t', () => window.cadcraft.doc.setMeta({ units: 'meters' })));
  await drawLines();
  ok(JSON.stringify(await lineEnds()) === '[[0,0,100,0],[100,0,100,50]]', 'two lines of 100 m and 50 m', JSON.stringify(await lineEnds()));
  await openPlot();
  ok(!(await geoBox()).shown, 'no location: no tick box', JSON.stringify(await geoBox()));
  await closePlot();

  console.log('== 1. EPSG 32633 with a point set');
  await setLocation();
  const g = await page.evaluate(() => window.cadcraft.doc.meta.geo?.crs);
  ok(g?.code === 32633 && g.place.e === E0 && g.place.n === N0, 'the drawing has the location', JSON.stringify(g));
  await openPlot();
  await setSel('[data-plot-paper]', 'iso-a4'); await setSel('[data-plot-area]', 'extents'); await setSel('[data-plot-scale]', ''); await page.waitForTimeout(600);
  let box = await geoBox();
  ok(box.shown && !box.checked, 'the tick box is offered and off', JSON.stringify(box));
  console.log('    label: ' + (await page.textContent('[data-plot-geobox]')).replace(/\s+/g, ' ').trim());

  console.log('== 3. box off: no location in the PDF');
  const off = await savePdf();
  ok(!/\/VP|\/GPTS/.test(off.bytes.toString('latin1')) && off.bytes.subarray(0, 8).toString() === '%PDF-1.4', 'box off: PDF 1.4 without a location block');

  console.log('== 2. box on');
  await openPlot();
  await page.check('[data-plot-geo]');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'geo-1-dialog.png') });
  const on = await savePdf();
  ok(/carries the drawing's location/.test(await text()), 'the history says so');
  const loc = readPdfLocation(on.bytes, 1);
  ok(loc?.epsg === 32633 && loc.points?.length === 4, 'EPSG 32633 and four corners', JSON.stringify(loc));
  const corners = [[0, 0], [0, 50], [100, 50], [100, 0]].map(([x, y]) => proj4(UTM33, 'WGS84', [E0 + x, N0 + y]));
  const err = loc.points.map((p, i) => metres(p, corners[i]));
  ok(Math.max(...err) < 0.01, 'corners are the plotted area\'s latitude / longitude (worst ' + Math.max(...err).toExponential(2) + ' m)', JSON.stringify([loc.points, corners]));
  if (SHOTS) fs.copyFileSync(on.file, path.join(SHOTS, 'located.pdf'));
  await openPlot();
  ok((await geoBox()).checked, 'the tick is remembered');
  await setSel('[data-plot-area]', 'windows'); await page.waitForTimeout(400);
  ok(!(await geoBox()).shown, 'several windows: not offered');
  await setSel('[data-plot-area]', 'extents'); await setSel('[data-plot-scale]', '1000'); await page.waitForTimeout(400);
  await page.check('[data-plot-tile]'); await page.waitForTimeout(500);
  ok(!(await geoBox()).shown, 'tiled over pages: not offered');
  await page.uncheck('[data-plot-tile]'); await page.waitForTimeout(500);
  ok((await geoBox()).shown && (await geoBox()).checked, 'back to one page: offered again');
  const fixed = await savePdf();   // 1:1000: the block follows the scale
  const loc2 = readPdfLocation(fixed.bytes, 1);
  const span = loc2.points[2].px - loc2.points[0].px;
  ok(Math.abs(span - 100 * 72 / 25.4) < 0.01 && Math.abs(metres(loc2.points[2], corners[2])) < 0.01, 'at 1:1000 the area is 100 mm wide on the page, same ground', span);
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('sheet', () => d.setLayouts([{ name: 'S1', paper: { key: 'iso-a4', unit: 'mm', w: 297, h: 210, x0: 0, y0: 0 }, entities: new Map() }])); });
  const tab = page.getByRole('tab', { name: 'S1' });
  if (await tab.count()) {
    await tab.first().click(); await page.waitForTimeout(600);
    await typeCmd('PLOT'); await page.waitForSelector('[data-plot-canvas]', { state: 'visible' }); await page.waitForTimeout(800);
    ok(!(await geoBox()).shown, 'a sheet: not offered');
    await closePlot();
    await page.getByRole('tab', { name: 'Model' }).first().click(); await page.waitForTimeout(400);
  } else console.log('    (no sheet tab found: sheet case not run)');

  console.log('== 5. a second drawing with the same system: PDFATTACH and accept');
  const attach = async (file) => {
    const chooser = page.waitForEvent('filechooser');
    await typeCmd('PDFATTACH');
    await (await chooser).setFiles(file);
    await page.waitForTimeout(2500);
  };
  const inserts = () => page.evaluate(() => [...window.cadcraft.doc.model.values()].filter((e) => e.type === 'insert'));
  await page.close();
  page = await open();
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of [...d.model.values()]) d.remove(e.id); d.setMeta({ units: 'meters' }); }); });
  await setLocation();
  await attach(on.file);
  ok(/Place by the PDF's location\?/.test(await text()), 'the offer is asked');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'geo-2-offer.png') });
  await enter();   // the default: yes
  await page.waitForTimeout(600);
  let ins = await inserts();
  ok(ins.length === 1 && /Placed by the PDF's location/.test(await text()), 'attached and placed, one reference', JSON.stringify(ins));
  await typeCmd('ZOOM'); await typeCmd('E'); await page.waitForTimeout(2500);
  const snap = () => page.evaluate(() => [[0, 0], [100, 0], [100, 50]].map(([x, y]) => (window.cadcraft.view.snapUnder({ x, y }, 1, new Set(['end'])) || [])[0] || null));
  const pts = await snap();
  console.log('    snapped on the PDF\'s own lines: ' + JSON.stringify(pts));
  ok(pts.every(Boolean) && [[0, 0], [100, 0], [100, 50]].every(([x, y], i) => Math.hypot(pts[i].x - x, pts[i].y - y) < 0.01), 'the PDF\'s line ends lie on 0,0 · 100,0 · 100,50 (within 1 cm)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'geo-3-placed.png') });
  await typeCmd('U'); await page.waitForTimeout(400);
  ok((await inserts()).length === 0, 'one Undo takes the attach back');

  console.log('== declined, no location in the drawing, a plain PDF');
  await attach(on.file);
  await typeCmd('N'); await page.waitForTimeout(400);
  ok(/Specify the insertion point/.test(await text()), 'No: the usual questions follow');
  await typeCmd('10,10'); await enter(); await enter(); await page.waitForTimeout(500);
  ins = await inserts();
  ok(ins.length === 1 && ins[0].x === 10 && ins[0].y === 10, 'attached at the point given', JSON.stringify(ins));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => d.setMeta({ geo: null })); });
  await attach(on.file);
  ok(/this drawing has none/.test(await text()) && /Specify the insertion point/.test(await text()), 'no location in the drawing: one line, then by point');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await setLocation();
  await attach(off.file);
  const tail = (await text()).split('PDFATTACH').pop();
  ok(!/location/i.test(tail) && /Specify the insertion point/.test(tail), 'a PDF without a location: as before', tail.slice(0, 200));
  await page.keyboard.press('Escape');
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 4).join(' / ')); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'geo-fail.png') }).catch(() => {}); }
fs.rmSync(TMP, { recursive: true, force: true });
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
if (!remote) { try { (await import('node:child_process')).execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'down']); } catch { /* already down */ } }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
