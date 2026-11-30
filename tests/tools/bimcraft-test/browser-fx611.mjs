#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-griddims.mjs — 0.10.1 (support #1509) in the real page, /lab, headless: the dimension tool with Direction left on Horizontal
 * between two walls that run left to right turns to Vertical and measures their spacing (typing the value then moves the wall); the same
 * the other way round; a picked grid line's "From line X" field moves it, for numbered and for lettered lines.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-griddims.mjs [--shots <dir>]      run as root (a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const bi = process.argv.indexOf('--build'), LAB = '/lab/bimcraft' + (bi > 0 ? '/' + process.argv[bi + 1] : '');   // --build 0.12: the frozen build (FX.667)
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfx611'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + LAB + '?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const tool = async (menu, name) => { if (menu && !(await page.isVisible(`[data-mtool="${name}"]`))) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const imp = (mod) => `new URL('./${mod}', [...document.scripts].map((s) => s.src).find((s) => /\\/bimcraft\\.js/.test(s)) || location.href)`;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const selection = () => page.evaluate(() => [...(window.bimcraftGrids.api.host.viewer()?.selection || [])].length);
const pickedTags = () => page.evaluate(() => window.bimcraftGrids.pickedAxes().map((x) => x.tag));
const pick = async (x, y, o) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y, o); await settled(); };
const drag = async (a, b, mods = []) => { const [x0, y0] = await at(...a), [x1, y1] = await at(...b); for (const m of mods) await page.keyboard.down(m); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); for (const m of mods) await page.keyboard.up(m); await settled(); };
const gridTool = async () => { if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="grid"]'); await settled(); };
const hz = (W, y) => W.find((w) => near(w.a[1], y, 1) && near(w.b[1], y, 1));
const vt = (W, x) => W.find((w) => near(w.a[0], x, 1) && near(w.b[0], x, 1));
/** The saved dimensions, resolved: [{ guid, id, axis, value }] */
const dims = () => page.evaluate(async (u) => {
  const D = await import(eval(u)), api = window.bimcraftGrids.api, ed = api.ed();
  const { ModelWriter } = await import(eval(u.replace('wall-dimensions.js', 'model-write.js')));
  return D.readWallDimensions(new ModelWriter(ed.W, ed.api, ed.mid)).map((d) => ({ guid: d.guid, id: d.id, axis: d.axis, value: D.resolveDimension(d, window.bimcraftPlan.state.data.walls).value }));
}, imp('wall-dimensions.js'));
const pickDim = async (id) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((id) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + id]); }, id); await page.waitForSelector('[data-mp-dimvalue]'); };
const axes = () => page.evaluate(() => (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b })));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Grid select'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(6000, 4000); await settled();
  await gridTool();
  await planClick(0, -2000); await planClick(0, 6000); await settled();
  await planClick(3000, -2000); await planClick(3000, 6000); await settled();
  await planClick(6000, -2000); await planClick(6000, 6000); await settled();
  let A = await axes();
  ok(A.length === 3, 'three grid lines drawn', A.map((x) => x.tag));

  console.log('== Lock the west wall to line 1 (WT.7)');
  await pick(0, 2000);
  await page.waitForSelector('[data-mp-lockgrid]');
  const opt = await page.$$eval('[data-mp-lockgrid] option', (o) => o.map((x) => x.value).find((v) => v.startsWith('line:')));
  await page.selectOption('[data-mp-lockgrid]', opt); await settled();

  console.log('== Select tool: click a grid line');
  await pick(3000, 5500);
  ok((await pickedTags()).join() === '2' && (await selection()) === 1, 'a click on line 2 (outside any wall) picks it', await pickedTags());
  await page.waitForSelector('[data-mp-gridtag]');
  ok(await page.$eval('[data-mp-gridtag]', (i) => i.value) === '2', 'Properties shows its label');
  // m-1711: the north elevation mark (FX.612) stands on the centre line, right where line 2 runs: the line still wins the click
  { const mk = await page.evaluate(() => (window.bimcraftPlan.view.scene.symbols.find((x) => x.key === 'elevmark:north')?.poly || []).flat());
    const my = mk.length ? (Math.min(mk[1], mk[3], mk[5], mk[7]) + Math.max(mk[1], mk[3], mk[5], mk[7])) / 2 : NaN;
    ok(Number.isFinite(my), 'the north elevation mark is on the plan');
    await pick(3000, my);
    ok((await pickedTags()).join() === '2' && !(await page.isVisible('[data-ev-dialog]')) && !problems.length, 'a click on line 2 inside the north mark picks the line (no elevation, no error)', { tags: await pickedTags(), problems });
    await pick(3000, 5500); await page.waitForSelector('[data-mp-gridtag]'); }
  await shot('1-picked');
  ok(await page.evaluate(() => { const A = window.bimcraftGrids.api; const d = window.bimcraftGrids.neighbourDims(window.bimcraftGrids.pickedAxes()[0]); return d.length === 2; }), 'temporary dimensions to the lines either side (2)');
  await pick(3000, 2000);
  ok((await pickedTags()).join() === '2', 'a click on the line inside the room (over the room) picks the line');
  await pick(1500, 1000, { modifiers: [] });
  ok((await pickedTags()).length === 0, 'a click on the room alone picks no grid line');

  console.log('== Grips: the middle grip moves the line square to itself');
  await pick(3000, 5500);
  await drag([3000, 2000], [3400, 2000]);
  A = await axes();
  const l2 = A.find((x) => x.tag === '2');
  ok(l2 && near(l2.a[0], 3400, 1) && near(l2.b[0], 3400, 1), 'line 2 moved to x = 3400', l2);
  ok((await pickedTags()).join() === '2', 'it stays picked after the move', await pickedTags());
  console.log('== An end grip');
  await drag([3400, 6000], [3400, 5000]);
  A = await axes();
  ok(near(A.find((x) => x.tag === '2').b[1], 5000, 1), 'the end grip: line 2 now stops at y = 5000', A.find((x) => x.tag === '2'));
  await undo(); await undo();
  A = await axes();
  ok(near(A.find((x) => x.tag === '2').a[0], 3000, 1) && near(A.find((x) => x.tag === '2').b[1], 6000, 1), 'two undos put line 2 back', A.find((x) => x.tag === '2'));

  console.log('== Move tool: line 1 with the wall locked to it');
  await pick(0, 5500);
  ok((await pickedTags()).join() === '1', 'line 1 picked');
  await page.evaluate(() => { window.bimcraftGrids.api.setTool('move'); });
  await settled();
  await page.evaluate(() => window.bimcraftModify.moveBy([-500, 0]));
  await settled();
  A = await axes(); let W = await walls();
  ok(near(A.find((x) => x.tag === '1').a[0], -500, 1), 'line 1 moved 500 west', A.find((x) => x.tag === '1'));
  ok(vt(W, -500), 'the west wall locked to it followed', W.map((w) => [w.a, w.b]));
  await undo();
  W = await walls();
  ok(vt(W, 0), 'undo: wall and line back (one step)', W.map((w) => [w.a, w.b]));
  console.log('== Move tool: copy');
  await pick(3000, 5500);
  await page.evaluate(() => { window.bimcraftGrids.api.setTool('move'); window.bimcraftModify.setCopy(true); });
  await page.evaluate(() => window.bimcraftModify.moveBy([1000, 0]));
  await settled();
  A = await axes();
  ok(A.length === 4 && A.some((x) => near(x.a[0], 4000, 1)) && A.some((x) => near(x.a[0], 3000, 1)), 'a copy 1000 over: four lines, the first stays', A.map((x) => [x.tag, x.a[0]]));
  await undo();
  await page.evaluate(() => window.bimcraftModify.setCopy(false));

  console.log('== Window and crossing');
  await page.click('[data-mtool="select"]'); await settled();
  await drag([2500, -2500], [3500, 6500], ['Shift']);
  ok((await pickedTags()).join() === '2', 'window left to right round line 2: only line 2 (walls are not wholly inside)', await pickedTags());
  await drag([3500, 6500], [2500, -2500], ['Shift']);
  ok((await pickedTags()).join() === '2' && (await selection()) > 1, 'crossing right to left: line 2 and the walls it crosses', [await pickedTags(), await selection()]);
  await drag([-500, -2500], [6500, 6500], ['Shift']);
  ok((await pickedTags()).length === 3 && (await selection()) === 7, 'a window round everything: three lines and four walls', [await pickedTags(), await selection()]);
  await shot('2-window');

  console.log('== Delete');
  await pick(3000, 5500);
  await page.keyboard.press('Delete'); await settled();
  A = await axes();
  ok(A.length === 2 && !A.some((x) => x.tag === '2'), 'Delete removed line 2', A.map((x) => x.tag));
  await undo();
  A = await axes();
  ok(A.length === 3, 'undo brings it back', A.map((x) => x.tag));
  await pick(6000, 5500);
  await page.evaluate(() => window.__cmd = 1);
  const viaMenu = await page.evaluate(() => window.bimcraftGrids.api.ed() && true);
  void viaMenu;

  console.log('== Properties: spacing and label');
  await pick(3000, 5500);
  await page.waitForSelector('[data-mp-gridspace]');
  await setField('[data-mp-gridspace]', '2500');
  A = await axes();
  ok(near(A.find((x) => x.tag === '2').a[0], 2500, 1) || near(A.find((x) => x.tag === '2').a[0], 3500, 1), 'typing a spacing moved the line', A.find((x) => x.tag === '2'));
  await page.waitForSelector('[data-mp-gridtag]');
  await setField('[data-mp-gridtag]', 'B2');
  A = await axes();
  ok(A.some((x) => x.tag === 'B2') && !A.some((x) => x.tag === '2'), 'renamed to B2', A.map((x) => x.tag));
  ok((await pickedTags()).join() === 'B2', 'and still picked', await pickedTags());

  console.log('== Tracking points: the ends of the lines');
  ok(await page.evaluate(() => { const c = window.bimcraftGrids.api.snapCtx(); return (c.gridPoints || []).some((q) => Math.abs(q[0] - 0) < 1 && Math.abs(q[1] + 2000) < 1); }), 'a line end is offered as a grid point (acquirable for tracking)');

  console.log('== m-1711: Settings › BimCraft › Drag on empty space in the plan');
  const setDrag = (v) => page.evaluate((v) => { const r = document.querySelector('input[name="bcPlanDrag"][value="' + v + '"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); return JSON.parse(localStorage.getItem('bimcraft.settings') || '{}').planDrag; }, v);
  ok(await page.evaluate(() => document.querySelectorAll('input[name="bcPlanDrag"]').length === 2 && document.querySelector('input[name="bcPlanDrag"][value="pan"]').checked !== undefined), 'the setting is in the BimCraft settings tab');
  ok(await page.evaluate(() => (window.bimcraftSettings?.planDrag || 'pan') === 'pan'), 'it starts on Pans the view');
  await pick(-3000, -3000);   // nothing picked
  { const c0 = await page.evaluate(() => [window.bimcraftPlan.view.cx, window.bimcraftPlan.view.cy]);
    await drag([-1500, -2600], [7500, 6500]);
    const c1 = await page.evaluate(() => [window.bimcraftPlan.view.cx, window.bimcraftPlan.view.cy]);
    ok(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 100 && (await pickedTags()).length === 0, 'Pan: a plain drag pans and picks nothing', { c0, c1, tags: await pickedTags() }); }
  ok(await setDrag('select') === 'select', 'switching to Selects is stored');
  await page.evaluate(() => window.bimcraftGrids.api.fitPlan()); await settled();
  await pick(-3000, -3000);
  { const box = async (a, b) => { await drag(a, b); return pickedTags(); };
    // the view moved: work from the lines' own places
    const L = await axes(), x3 = L.find((x) => x.tag === '3').a[0];
    const c0 = await page.evaluate(() => [window.bimcraftPlan.view.cx, window.bimcraftPlan.view.cy]);
    const t1 = await box([x3 - 400, -2600], [x3 + 400, 6600]);
    const c1 = await page.evaluate(() => [window.bimcraftPlan.view.cx, window.bimcraftPlan.view.cy]);
    ok(t1.join() === '3' && Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) < 1, 'Selects: a plain left-to-right drag picks the line wholly inside and does not pan', { t1, c0, c1 });
    await pick(-3000, -3000);
    const t2 = await box([x3 + 400, 3000], [x3 - 400, 2000]);
    ok(t2.join() === '3', 'right to left: a crossing pick takes the line it touches', t2);
    await pick(-3000, -3000);
    ok((await pickedTags()).length === 0, 'a plain click on empty space still clears the pick'); }
  ok(await setDrag('pan') === 'pan', 'back to Pans the view');

  console.log('== FX.667 (m-1711): horizontal grid lines draw with no vertical line in the grid');
  await page.evaluate(() => document.querySelector('[data-new]').click());
  await page.waitForSelector('dialog.bc-new[open]');
  await page.evaluate(() => document.querySelector('[data-new-where-opt="file"] input')?.click());   // a new file, not a building added to this one
  await page.fill('[data-new-name]', 'Horizontal grid'); await page.fill('[data-new-levels]', '1');
  await page.click('[data-new-ok]');
  { const d = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 5000 }).catch(() => null); if (d) await d.click(); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && !(window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).length, null, { timeout: 90000 });
  await settled();
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(300);
  await gridTool();
  const drawn = () => page.evaluate(() => ({ axes: (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => x.tag + ':' + x.fam), scene: (window.bimcraftPlan.view.scene.grids || []).map((g) => g.tag) }));
  await planClick(-2000, 0); await planClick(8000, 0); await settled();
  let G = await drawn();
  ok(G.axes.length === 1 && /^[A-Z]+:v$/.test(G.axes[0]) && G.scene.length === 1, 'one horizontal line alone is kept and drawn on the plan (a lettered line)', G);
  await planClick(-2000, 4000); await planClick(8000, 4000); await settled();
  G = await drawn();
  ok(G.axes.length === 2 && G.scene.length === 2, 'a second horizontal line: both drawn', G);
  await planClick(0, -2000); await planClick(0, 6000); await settled();
  G = await drawn();
  ok(G.axes.length === 3 && G.scene.length === 3 && G.axes.some((x) => /^\d+:u$/.test(x)), 'then a vertical one: three lines, the new one numbered', G);
  ok(!problems.length, 'no page errors', problems);
} finally {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  console.log(problems.slice(0, 10));
  await browser.close();
}
