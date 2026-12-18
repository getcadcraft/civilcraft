#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-sets.mjs — MW.643: Tile Views with chosen tiles and named view sets, in the lab.
 *   node tools/bimcraft-test/browser-view-sets.mjs [--path /lab/bimcraft] [--shots <dir>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IFC = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const PATH = arg('--path', '/lab/bimcraft'), SHOTS = arg('--shots', null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const wait = (ms) => page.waitForTimeout(ms);
const state = () => page.evaluate(() => window.bimcraftTiles?.state);
const statusText = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const click = (sel) => page.$eval(sel, (b) => b.click());
async function open(file) {
  await page.goto(BASE + PATH, { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await wait(1500);
}
const picture = (i) => page.evaluate((n) => { const b = document.querySelector('[data-tile="' + n + '"] .bc-tile-body'); const s = b?.querySelector('svg'); const c = b?.querySelector('canvas'); return s ? s.innerHTML.length + ':' + s.innerHTML : c ? c.toDataURL() : ''; }, i);
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
const boxes = () => page.evaluate(() => { const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, shown: b.width > 0 && getComputedStyle(e).visibility !== 'hidden' }; }; return { plan: r('[data-plan-wrap]'), view: r('[data-canvas-wrap]'), tiles: [...document.querySelectorAll('[data-tile]')].map((e, i) => r('[data-tile="' + i + '"]')) }; });
const inside = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;

await open(IFC);
// a section "A" across the house (the sample has none)
await click('[data-model-layout="plan"]');
await wait(900);
const ext = await page.evaluate(() => { const w = window.bimcraftPlan.state.data.walls, p = w.flatMap((q) => [q.a, q.b]); const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
const midY = (ext.y0 + ext.y1) / 2;
await click('[data-mtool="section"]');
await page.evaluate(([a, b]) => { window.bimcraftPlan.click(a); window.bimcraftPlan.click(b); }, [[ext.x0 - 1000, midY], [ext.x1 + 1000, midY]]);
await wait(3000);
await click('[data-mtool="select"]').catch(() => {});
// a sheet
await page.evaluate(() => window.bimcraftViews.api.openSheet(null, { view: 'elevation:north' }));
await wait(800);
await click('[data-sh-save]');
await wait(2500);
const names = await page.evaluate(() => ({ sheets: window.bimcraftViews.state.sheets.length, views: window.bimcraftViews.api.elevationViews().filter((v) => v.kind === 'section').map((v) => v.name) }));
ok(names.sheets === 1 && names.views.length === 1, 'set up: one section and one sheet', JSON.stringify(names));

console.log('== 1. three tiles, a wall drawn in the plan tile shows in the others');
await page.selectOption('[data-tiles-count]', '3');
await wait(2500);
let s = await state();
ok(s?.on && s.n === 3 && s.tiles.map((x) => x.kind).join() === 'plan,3d,section', 'tiles: Level plan, 3D view, section', JSON.stringify(s?.tiles.map((x) => x.kind)));
let b = await boxes();
ok(b.tiles.length === 3 && b.plan.shown && inside(b.plan, b.tiles[0]) && b.view.shown && inside(b.view, b.tiles[1]), 'the plan pane sits in tile 1 and the 3D view in tile 2', JSON.stringify(b));
await shot('1-three-tiles');
const pic0 = await picture(2), w0 = await walls(), k0 = await page.evaluate(() => window.bimcraftViews && document.querySelectorAll('[data-tile]').length);
ok(pic0.length > 500 && k0 === 3, 'the section tile has its drawing', String(pic0.length));
// click the plan tile, draw a wall across the section line with real clicks
await click('[data-mtool="wall"]');
const pts = await page.evaluate(([x, y0, y1]) => { const v = window.bimcraftPlan.view, r = v.canvas.getBoundingClientRect(); return [y0, y1].map((y) => { const q = v.toScreen([x, y]); return [r.x + q.x, r.y + q.y]; }); }, [ext.x0 + (ext.x1 - ext.x0) * 0.37, midY - 1200, midY + 1200]);
for (const [x, y] of pts) { await page.mouse.click(x, y); await wait(300); }
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await wait(3500);
ok((await walls()) === w0 + 1, 'a wall was drawn in the plan tile', `${w0} -> ${await walls()}`);
ok((await picture(2)) !== pic0, 'the section tile was drawn again after the wall');
ok((await state()).active === 0, 'the plan tile is the active one');
await shot('1-after-wall');

console.log('== 6. a second 3D tile');
const opt = await page.$eval('[data-tile-pick="2"] option[value="3d"]', (o) => ({ off: o.disabled, text: o.textContent }));
ok(opt.off && /already in tile 2/.test(opt.text), '3D view is greyed out in tile 3 with the reason', JSON.stringify(opt));

console.log('== 2. third tile: a sheet');
const sheetId = await page.evaluate(() => window.bimcraftViews.state.sheets[0].id);
await page.selectOption('[data-tile-pick="2"]', 'sheet|' + sheetId);
await wait(1500);
ok((await picture(2)).length > 500, 'the sheet shows in tile 3');
await page.click('[data-tile="0"] .bc-tile-head', { position: { x: 400, y: 10 } });
await page.click('[data-tile="2"] .bc-tile-body');
await wait(500);
s = await state();
ok(s.active === 2 && await page.$eval('[data-tile="2"]', (e) => e.classList.contains('is-active')) && await page.isVisible('[data-tile-editsheet="2"]'), 'a click makes the sheet tile active, with Edit sheet');
await page.click('[data-tile-editsheet="2"]');
await wait(800);
ok(await page.isVisible('[data-sh-dialog]'), 'Edit sheet opens the sheet view');
await click('[data-sh-dialog] button[value="cancel"]');
await wait(500);
await shot('2-sheet-tile');

console.log('== 3. save as "Check", one view, bring it back');
await page.selectOption('[data-tile-pick="2"]', (await page.$eval('[data-tile-pick="2"] optgroup[label="Sections"] option', (o) => o.value)));
await wait(1200);
// zoom the plan tile and turn the 3D view so the zoom can be checked
const pc = await page.evaluate(() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.75]; });
await page.mouse.move(pc[0], pc[1]); await page.mouse.wheel(0, -500); await wait(600);
const before = await state();
await click('[data-viewsets-open]');
await page.fill('[data-vs-name]', 'Check');
await click('[data-vs-save]');
await wait(2000);
ok(await page.$$eval('[data-vs]', (l) => l.map((e) => e.dataset.vsSetname)).then((l) => l.join() === 'Check'), 'the set "Check" is listed');
await click('[data-viewsets-dialog] button[value="close"]');
await click('[data-model-layout="3d"]');
await wait(1000);
b = await boxes();
ok(!(await state()).on && !b.plan.shown && b.view.shown && b.view.w > 700, 'one view again: the 3D view alone', JSON.stringify(b.view));
await click('[data-viewsets-open]');
await click('[data-vs-apply]');
await wait(3000);
const after = await state();
const near = (a, c) => Math.abs(a - c) <= Math.max(1e-6, Math.abs(a) * 0.02);
ok(after.on && after.n === 3 && after.tiles.map((x) => x.kind + x.ref).join() === before.tiles.map((x) => x.kind + x.ref).join(), 'three tiles come back with their contents', JSON.stringify(after.tiles.map((x) => x.kind)));
const c0 = before.tiles[0].cam, c1 = after.tiles[0].cam, d0 = before.tiles[1].cam, d1 = after.tiles[1].cam;
ok(!!c0 && !!c1 && near(c0.scale, c1.scale) && near(c0.cx, c1.cx) && near(c0.cy, c1.cy), 'the plan zoom comes back', JSON.stringify([c0, c1]));
ok(!!d0 && !!d1 && d0.pos.every((v, i) => Math.abs(v - d1.pos[i]) < 0.05 * Math.max(1, Math.hypot(...d0.pos))), 'the 3D camera comes back', JSON.stringify([d0, d1]));
await shot('3-brought-back');

console.log('== 4. Open with: a sheet');
await click('[data-viewsets-open]');
await page.selectOption('[data-vs-openwith]', 'sheet');
await wait(1500);
await click('[data-viewsets-dialog] button[value="close"]');
await click('[data-model-layout="3d"]');
await wait(800);
// the set has no sheet tile: it comes up and the sheet opens as before
await page.$eval('[data-pb-sheet]', (e) => e.click());
await wait(3000);
ok((await state()).on && await page.isVisible('[data-sh-dialog]'), 'opening a sheet from the list brings the set up (and the sheet view, the set having no sheet tile)');
await click('[data-sh-dialog] button[value="cancel"]');
await wait(500);
// with a sheet tile in the set, the sheet shows in it
await page.selectOption('[data-tile-pick="2"]', 'sheet|' + sheetId);
await wait(800);
await click('[data-viewsets-open]');
await page.fill('[data-vs-name]', 'Check');
await click('[data-vs-save]');
await wait(2000);
await click('[data-viewsets-dialog] button[value="close"]');
await click('[data-model-layout="3d"]');
await wait(800);
await page.$eval('[data-pb-sheet]', (e) => e.click());
await wait(3000);
s = await state();
ok(s.on && s.tiles[2].kind === 'sheet' && s.active === 2 && !(await page.isVisible('[data-sh-dialog]')), 'the set comes up with the sheet in its sheet tile', JSON.stringify(s));
await shot('4-open-with-sheet');

console.log('== 5. save the project, reload, open it');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), (async () => {
  await page.evaluate(() => { window.showSaveFilePicker = undefined; });
  await page.keyboard.press('Control+s');
})()]);
const saved = path.join(os.tmpdir(), 'mw643-saved.ifc');
await dl.saveAs(saved);
ok(fs.readFileSync(saved, 'utf8').includes('CadCraft_ViewSets'), 'the saved file holds the view sets');
await ctx.clearCookies(); await ctx.addCookies(labCookie());
await open(saved);
await click('[data-model-layout="split"]');
await wait(1200);
await click('[data-viewsets-open]');
ok(await page.$$eval('[data-vs]', (l) => l.map((e) => e.dataset.vsSetname)).then((l) => l.join() === 'Check'), 'the set is listed after a reload');
await click('[data-vs-apply]');
await wait(3000);
s = await state();
ok(s.on && s.n === 3 && s.tiles.map((x) => x.kind).join() === 'plan,3d,sheet', 'and brings its tiles back', JSON.stringify(s.tiles?.map((x) => x.kind)));
await shot('5-after-reload');

console.log('== four tiles, then back to Plan and 3D');
await page.selectOption('[data-tiles-count]', '4');
await wait(2500);
b = await boxes();
ok((await state()).n === 4 && b.tiles.length === 4, 'four tiles');
await shot('6-four-tiles');
await page.selectOption('[data-tiles-count]', '');
await wait(1000);
b = await boxes();
ok(!(await state()).on && b.plan.shown && b.view.shown && b.view.x >= b.plan.x + b.plan.w - 3 && !(await page.isVisible('[data-tiles]')), 'Plan and 3D is as before', JSON.stringify([b.plan, b.view]));
console.log('== a ribbon layout: the View menu commands');
{
  const c2 = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await c2.addCookies(labCookie());
  await c2.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'duncan'); } catch { /* none */ } });
  const p2 = await c2.newPage();
  p2.on('pageerror', (e) => problems.push(e.message));
  await p2.goto(BASE + PATH, { waitUntil: 'networkidle' });
  await p2.setInputFiles('[data-file]', IFC);
  await p2.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await p2.waitForTimeout(1500);
  await p2.evaluate(() => window.ccInput.run('view.tiles4'));
  await p2.waitForTimeout(3000);
  const g = await p2.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const inn = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.right <= b.right + 2 && a.bottom <= b.bottom + 2; return { ws: document.querySelector('.bc-stage').className, n: window.bimcraftTiles.state.n, plan: inn(r('[data-plan-wrap]'), r('[data-tile="0"]')), view: inn(r('[data-canvas-wrap]'), r('[data-tile="1"]')), bar: getComputedStyle(document.querySelector('[data-modelbar]')).display }; });
  ok(g.n === 4 && g.plan && g.view, 'View menu: four tiles, the panes inside their tiles', JSON.stringify(g));
  if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, '7-ribbon-four.png') });
  await p2.evaluate(() => window.ccInput.run('view.viewsets'));
  ok(await p2.isVisible('[data-viewsets-dialog]'), 'View menu: View sets opens');
  await p2.$eval('[data-viewsets-dialog] button[value="close"]', (b) => b.click());
  await p2.evaluate(() => window.ccInput.run('view.split'));
  await p2.waitForTimeout(800);
  ok(await p2.evaluate(() => !window.bimcraftTiles.state.on && !document.querySelector('[data-plan-wrap]').style.left), 'Split leaves the tiles');
  await c2.close();
}
ok(!problems.filter((p) => !/status of 429/.test(p)).length, 'no page errors', problems.slice(0, 5).join(' | '));
console.log(`${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
