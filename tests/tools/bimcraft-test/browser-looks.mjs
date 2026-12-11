#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-looks.mjs — MW.63 ready looks on the Color tab, in 3D (brief steps 1, 3, 7, 8) and in the open plan (resume 2026-12-09 steps 1 to 5), then a look per view, the elevation on screen, a view copy, the sheet and its PDF, save and reopen (finish run).
 * Opens the generated fixture in /lab/bimcraft, picks White model, Pastel by kind, Off, switches the theme; fails on any console error.
 *   node tools/bimcraft-test/browser-looks.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimlooks'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const viewerState = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer;
  return { painted: v.meshes.every((m) => m.geometry.getAttribute('color') && m.material[0].vertexColors), clear: v.meshes.every((m) => !m.geometry.getAttribute('color') && !m.material[0].vertexColors) };
});
const rows = () => page.$$eval('[data-legend] button', (bs) => bs.map((b) => b.querySelector('.bc-lv').textContent + ' ' + b.querySelector('.n').textContent));

try {
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'looks-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({})) });
  await waitStatus(/^Opened /);
  await page.click('[data-view="iso"]');
  await page.click('[data-rtab="color"]');
  await page.waitForSelector('[data-color-field]');
  const opts = await page.$$eval('[data-color-field] option', (os) => os.map((o) => o.value).filter(Boolean));
  ok(opts[0] === 'look:white' && opts[1] === 'look:pastel' && opts.includes('cls'), 'the list starts with the two looks, then the properties (' + opts.slice(0, 3).join(', ') + ')');
  const before = await viewerState();
  ok(before.clear, 'before: the model has its own colours');

  console.log('== 1 White model');
  await page.selectOption('[data-color-field]', 'look:white');
  await waitStatus(/^Look: White model/);
  ok((await viewerState()).painted, 'the model is painted');
  ok((await rows()).join() === 'White model 11', 'legend: one row, ' + (await rows()).join());
  ok(await page.isVisible('[data-look-glass]'), 'a Keep glass box is shown');
  const col = await page.$eval('[data-legend-color="0"]', (e) => e.value);
  ok(col === '#ffffff', 'white on Paper (' + col + ')');
  await shot(page, 'looks-01-white');

  console.log('== 3 Pastel by kind');
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  const r = await rows();
  ok(r.join() === 'Walls 6,Floors and slabs 1,Doors 1,Stairs and railings 2,Furniture 1', 'legend with counts: ' + r.join(', '));
  ok(!(await page.isVisible('[data-look-glass]')), 'no Keep glass box for pastel');
  await shot(page, 'looks-02-pastel');
  await page.click('[data-legend-row="0"]');
  await waitStatus(/^Showing the 6 elements with Walls/);
  ok((await page.evaluate(() => window.bimcraftVis.state().isolated.length)) === 6, 'a click on Walls shows only the 6 walls');
  await page.keyboard.press('Shift+H');
  await waitStatus(/^Showing every element again/);
  ok((await page.evaluate(() => (window.bimcraftVis.state().isolated || []).length)) === 0, 'Shift+H brings all back');

  console.log('== 8 themes');
  const paper = await page.$eval('[data-legend-color="0"]', (e) => e.value);
  await page.evaluate(() => { document.documentElement.dataset.space = 'model'; });
  await page.waitForFunction((b) => document.querySelector('[data-legend-color="0"]').value !== b, paper);
  ok(true, 'Model theme repaints with its own soft colours');
  await shot(page, 'looks-03-pastel-model');
  await page.selectOption('[data-color-field]', 'look:white');
  await waitStatus(/^Look: White model/);
  ok((await page.$eval('[data-legend-color="0"]', (e) => e.value)) === '#d8dde3', 'white on Model is a light grey');
  await page.evaluate(() => { document.documentElement.dataset.space = 'paper'; });

  console.log('== change a colour, save as a scheme');
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  await page.$eval('[data-legend-color="0"]', (e) => { e.value = '#112233'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitStatus(/^Color changed/);
  const sc = await page.evaluate(() => window.bimcraftColor.scheme());
  ok(sc?.look === 'pastel' && sc.kinds[0].color === '#112233', 'the changed wall colour is in the look scheme');
  await page.evaluate(() => window.bimcraftColor.apply('look:pastel'));

  console.log('== 7 Off');
  await page.click('[data-color-off]');
  await waitStatus(/^Colors are back/);
  ok((await viewerState()).clear, 'Off: the model\'s own colours again');

  console.log('== plan: the small house, the look in the plan (resume steps 1-5)');
  const house = fs.readFileSync(path.join(REPO, 'fixtures/bimcraft/small-house.ifc'));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'small-house.ifc', mimeType: 'application/x-step', buffer: house });
  await waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  await page.click('[data-rtab="color"]');
  await page.waitForSelector('[data-color-field]');
  // a point well inside the biggest wall piece, and the plan's pixel there (canvas pixels, after a frame)
  const spot = () => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const pv = window.bimcraftPlan.view, w = pv.scene.walls.find((x) => (x.pieces || []).length) || pv.scene.walls[0];
    const p = (w.pieces || [w.poly]).slice().sort((a, b) => b.length - a.length)[0];
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const c = pv.toScreen([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]), d = pv.dpr || 1;
    const px = pv.ctx.getImageData(Math.round(c.x * d), Math.round(c.y * d), 1, 1).data;
    res({ key: w.key, hex: '#' + [...px].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('') });
  }))));
  const hexOf = (a) => a;
  const planBefore = await spot();
  const sheetHex = await page.evaluate(() => { const pv = window.bimcraftPlan.view; const c = pv.colors()['--sheet'] || '#ffffff'; return c; });
  ok(!!planBefore.hex, 'plan before any look: wall pixel ' + planBefore.hex);
  await page.selectOption('[data-color-field]', 'look:white');
  await waitStatus(/^Look: White model/);
  const w1 = await spot();
  ok(w1.hex === '#ffffff', 'plan 1 White model: the wall fill is white (' + w1.hex + ')');
  await shot(page, 'looks-04-plan-white');
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  const wall = await page.evaluate(() => window.bimcraftColor.legend().legend.find((l) => l.kind === 'wall').color.toLowerCase());
  const w2 = await spot();
  ok(w2.hex === wall, 'plan 2 Pastel: the wall takes its legend colour (' + w2.hex + ' = ' + wall + ')');
  const all3d = await page.evaluate((k) => window.bimcraftColor.legend().colorOf.get(k), w2.key);
  ok(String(all3d).toLowerCase() === w2.hex, 'the 3D colour of that wall and the plan agree (' + all3d + ')');
  await shot(page, 'looks-05-plan-pastel');
  const kinds = await page.evaluate(() => { const pv = window.bimcraftPlan.view, lg = window.bimcraftColor.legend(), seen = new Set(); for (const g of [...pv.scene.walls, ...pv.scene.cut, ...pv.scene.symbols]) if (g.key !== undefined && lg.colorOf.has(g.key)) seen.add(lg.colorOf.get(g.key)); return seen.size; });
  ok(kinds >= 1, 'plan elements found with a look colour: ' + kinds + ' distinct');
  console.log('== 3 change the Walls colour, theme');
  await page.$eval('[data-legend-color="0"]', (e) => { e.value = '#112233'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitStatus(/^Color changed/);
  await page.waitForTimeout(1500);   // the colour is kept in the model: the model is rebuilt, the changed colour must survive that
  const w3 = await spot();
  ok(w3.hex === '#112233', 'the plan repaints with the changed Walls colour (' + w3.hex + ')');
  await page.evaluate(() => window.bimcraftColor.apply('look:pastel'));
  await page.evaluate(() => { document.documentElement.dataset.space = 'model'; });
  await page.waitForTimeout(600);
  const w3b = await spot(), wallDark = await page.evaluate(() => window.bimcraftColor.legend().legend.find((l) => l.kind === 'wall').color.toLowerCase());
  ok(w3b.hex === wallDark && wallDark !== wall, 'Model theme: the plan follows (' + w3b.hex + ')');
  await page.evaluate(() => { document.documentElement.dataset.space = 'paper'; });
  await page.waitForTimeout(600);
  console.log('== 5 selection colour over a look');
  await page.evaluate((k) => window.bimcraftPlan.view.setSelection([k]), w2.key);
  const w5 = await spot();
  ok(w5.hex !== wall && w5.hex !== planBefore.hex, 'a selected wall keeps the selection colour (' + w5.hex + ')');
  await page.evaluate(() => window.bimcraftPlan.view.setSelection([]));
  console.log('== 4 Off: the plan as before');
  await page.click('[data-color-off]');
  await waitStatus(/^Colors are back/);
  const w4 = await spot();
  ok(w4.hex === planBefore.hex, 'Off: the wall fill is as before (' + w4.hex + ')');

  console.log('== finish: a look per view, elevation and sheet, view copy, save and reopen');
  const settle = async () => { await page.waitForTimeout(900); };
  const openGroups = () => page.evaluate(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
  const g1 = await page.evaluate(() => window.bimcraftPlan.state.data.levels.find((l) => l.id === window.bimcraftPlan.state.level)?.guid || window.bimcraftPlan.state.data.levels[0].guid);
  const planKey = 'plan:' + g1;
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  const sel = '[data-color-view] [data-view-look]';
  await page.waitForSelector(sel + '[data-view-look="' + planKey + '"]');
  ok(await page.$eval(sel, (e) => e.value) === '', 'view: the open plan follows 3D by default (Same as 3D)');
  await page.selectOption(sel, 'white');
  await page.waitForFunction((k) => window.bimcraftViewLooks.get(k)?.look === 'white', planKey, { timeout: 30000 });
  const v1 = await spot();
  ok(v1.hex === '#ffffff' && (await page.evaluate(() => window.bimcraftColor.legend().look)) === 'pastel', 'view: this plan is white while 3D stays Pastel (' + v1.hex + ')');
  ok(await page.evaluate(() => window.bimcraftViewLooks.get(window.bimcraftViews.api.viewKey()).look) === 'white', 'view: the look is kept in the model under the plan\'s key');
  await shot(page, 'looks-06-plan-white-3d-pastel');
  // a view copy takes it along
  await page.evaluate((k) => window.bimcraftViews.api.askDuplicate(k), planKey);
  await page.waitForSelector('[data-dup-dialog]');
  await page.click('[data-dup-mode="own"]');
  await page.click('[data-dup-ok]'); await settle();
  const copy = await page.evaluate(() => (window.bimcraftViews.api.copies().slice(-1)[0] || {}).id);
  ok(!!copy && (await page.evaluate((c) => window.bimcraftViewLooks.get('callout:' + c)?.look, copy)) === 'white', 'view copy: the duplicate of the plan is white too (' + copy + ')');
  // the elevation on screen follows 3D (Pastel): faces painted under the lines
  await openGroups();
  await page.evaluate(() => document.querySelector('[data-pb-elev="south"]').click());
  await page.waitForSelector('[data-ev-svg]'); await settle();
  const ev = await page.$$eval('[data-ev-look]', (ns) => ({ n: ns.length, fills: [...new Set(ns.map((x) => x.getAttribute('fill')))] }));
  const wallCol = await page.evaluate(() => window.bimcraftColor.legend().legend.find((l) => l.kind === 'wall').color.toLowerCase());
  ok(ev.n > 0 && ev.fills.map((f) => f.toLowerCase()).includes(wallCol), 'elevation on screen: faces painted in the look (' + ev.n + ' runs, ' + ev.fills.join(',') + ')');
  await shot(page, 'looks-07-elevation-pastel');
  await page.selectOption('[data-ev-dialog] [data-view-look]', 'white'); await settle();
  const ev2 = await page.$$eval('[data-ev-look]', (ns) => [...new Set(ns.map((x) => x.getAttribute('fill').toLowerCase()))]);
  ok(ev2.length === 1 && ev2[0] === '#ffffff', 'elevation: its own chooser set to White model: white faces while 3D stays Pastel (' + ev2.join(',') + ')');
  await page.selectOption('[data-ev-dialog] [data-view-look]', ''); await settle();
  // a sheet with the plan (white) and the south elevation (follows 3D): preview and PDF
  await page.evaluate(() => document.querySelector('[data-ev-close]')?.click()); await settle();
  await openGroups();
  await page.click('[data-pb-newsheet]');
  await page.waitForSelector('[data-sh-dialog]');
  await page.click('[data-sh-add="' + planKey + '"]');
  await page.click('[data-sh-add="elevation:south"]'); await page.waitForTimeout(1500);
  const svg = await page.$eval('[data-sh-stage] svg', (n) => n.outerHTML);
  ok(svg.includes('fill="#ffffff"') && svg.toLowerCase().includes('fill="' + wallCol + '"'), 'sheet preview: the plan is white and the elevation is painted in the Pastel colours');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-sh-pdf]')]);
  const pdf = fs.readFileSync(await dl.path()).toString('latin1');
  const rgb = wallCol.slice(1).match(/../g).map((h) => (parseInt(h, 16) / 255));
  const near = (a) => [...a.matchAll(/(\S+) (\S+) (\S+) rg\n/g)].some((m) => [m[1], m[2], m[3]].every((x, i) => Math.abs(Number(x) - rgb[i]) < 0.004));
  ok(pdf.startsWith('%PDF') && / rg\n/.test(pdf) && near(pdf), 'PDF: the sheet carries the look\'s colour (' + wallCol + ')');
  await page.evaluate(() => document.querySelector('[data-sh-dialog]').close());
  // save, reopen: the 3D look and the plan's look are kept
  const [sv] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-save]')]);
  const savedPath = '/tmp/claude-0/s/692051381243/scratchpad/looks-saved.ifc'; await sv.saveAs(savedPath);
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', savedPath);
  await waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length, null, { timeout: 120000 });
  await page.waitForFunction(() => window.bimcraftColor.legend()?.look === 'pastel', null, { timeout: 60000 }).catch(() => {});
  ok(await page.evaluate(() => window.bimcraftColor.legend()?.look) === 'pastel', 'reopened: the 3D look (Pastel by kind) is back');
  ok(await page.evaluate((k) => window.bimcraftViewLooks.get(k)?.look, planKey) === 'white', 'reopened: the plan\'s own look (White model) is back');
  const v2 = await spot();
  ok(v2.hex === '#ffffff', 'reopened: the plan draws white while 3D is Pastel (' + v2.hex + ')');
  await shot(page, 'looks-08-reopened');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-failure').catch(() => {});
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log(`browser-looks: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
