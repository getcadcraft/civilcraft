#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-walltools.mjs — 0.9 WT.2, WT.3, WT.4, WT.7, FX.67, D3 (session walls-09) in the real page, /lab, headless: a rectangle of walls from the
 * Shapes menu (one undo step), a polygon, Split and the left part moved (spec test 6), Offset with a typed distance, Box stretch, edit by
 * dimension and Lock dimension in Properties, lock a wall to a grid line and move the line, Measure from on the model bar, the Wall row's
 * Shape list, placement offset and Join off on the Wall tool, Grow from in Properties.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-walltools.mjs [--shots <dir>]      run as root (a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimwtools'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the anonymous hardware report is throttled per network (30 an hour): after many runs from this machine it answers 429; not this test's
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };   // a Redo's rebuild starts a moment after the click
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len, joins: (w.joins || []).length, joinOff: w.joinOff })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
// Undo / Redo rebuild the model from bimcraft.js (not the plan's own queue): wait until the 3D view has the model back
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const setFieldQuiet = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); await settled(); };
const pick = async (x, y) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y); await settled(); };
const imp = (mod) => `new URL('./${mod}', [...document.scripts].map((s) => s.src).find((s) => /\\/bimcraft\\.js/.test(s)) || location.href)`;
const gridTool = async () => { if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="grid"]'); await settled(); };
const hz = (W, y) => W.find((w) => near(w.a[1], y, 1) && near(w.b[1], y, 1));
const vt = (W, x) => W.find((w) => near(w.a[0], x, 1) && near(w.b[0], x, 1));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Wall tools'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  existing: {   // --divide: only the MW.272 steps further down
  if (process.argv.includes('--divide')) break existing;

  console.log('== WT.2 Rectangle from the Shapes menu');
  await tool('data-wall-shapes', 'wrect');
  ok(await page.evaluate(() => !document.querySelector('[data-mopts="wall"]').hidden), 'the Wall row (type, reference, outside, top, offset, join) shows with the Rectangle tool');
  ok(await page.$eval('[data-model-wallshape]', (s) => s.value) === 'rect', 'the Wall row\'s Shape list says Rectangle');
  await planClick(0, 0); await planClick(5000, 4000); await settled();
  let W = await walls();
  ok(W.length === 4 && W.every((w) => w.joins === 2), 'two clicks: four walls, each joined at both ends', W);
  await shot('1-rectangle');
  await undo();
  ok((await walls()).length === 0, 'one Undo takes the four walls away');
  await page.click('[data-act="redo"]'); await page.waitForTimeout(400); await rebuilt(); await settled();
  ok((await walls()).length === 4, 'Redo brings them back');

  console.log('== WT.2 Polygon (5 sides), then undo');
  await tool('data-wall-shapes', 'wpoly');
  await page.fill('[data-wall-sides]', '5'); await page.press('[data-wall-sides]', 'Tab');
  await planClick(2500, 2000); await planClick(3500, 2000); await settled();   // inside the room, in view
  W = await walls();
  ok(W.length === 9 && W.slice(4).every((w) => near(w.len, 2 * 1000 * Math.sin(Math.PI / 5), 0.5)), 'five walls of 1175.6 (2 R sin 36 deg, R 1000)', W.slice(4).map((w) => w.len));
  await shot('2-polygon');
  await undo();

  console.log('== WT.4 Split, then move the left part down 200 (spec test 6)');
  await tool('data-wall-tools', 'wsplit');
  await planClick(2500, 0); await settled();
  W = await walls();
  const left = W.find((w) => near(Math.max(w.a[0], w.b[0]), 2500, 1) && near(w.a[1], 0, 1)), right = W.find((w) => near(Math.min(w.a[0], w.b[0]), 2500, 1) && near(w.a[1], 0, 1));
  ok(W.length === 5 && left && right, 'two walls where the bottom wall was, meeting at 2500', W);
  await pick(1250, 0);
  const [gx, gy] = await at(1250, 0), [hx, hy] = await at(1250, -200);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move((gx + hx) / 2, (gy + hy) / 2, { steps: 4 }); await page.mouse.move(hx, hy, { steps: 4 }); await page.mouse.up(); await settled();
  W = await walls();
  const L2 = W.find((w) => w.guid === left.guid), west = vt(W, 0);
  ok(L2 && near(Math.min(L2.a[1], L2.b[1]), -200, 11) && west && near(Math.min(west.a[1], west.b[1]), Math.min(L2.a[1], L2.b[1]), 0.5), 'the left part moved down and still joins the left wall at its corner', { L2, west });
  await shot('3-split-moved');
  await undo(); await undo();
  ok((await walls()).length === 4, 'two Undos: the move, then the split');

  console.log('== WT.3 Offset: the east wall 500 out, typed');
  await tool('data-wall-tools', 'woffset');
  await planClick(5000, 2000); await hover(5600, 2000);
  await typed('500');
  W = await walls();
  ok(vt(W, 5500) && hz(W, 0) && near(Math.max(hz(W, 0).a[0], hz(W, 0).b[0]), 5500), 'the east wall moved 500 out, the walls joined to it stretched', W);
  await undo();

  console.log('== WT.3 Box stretch: the north wall and the ends inside the box go 600 up');
  await tool('data-wall-tools', 'wbox');
  await planClick(-1000, 3500); await planClick(7000, 4500); await planClick(0, 4000); await planClick(0, 4600); await settled();
  W = await walls();
  ok(hz(W, 4600) && vt(W, 0) && near(Math.max(vt(W, 0).a[1], vt(W, 0).b[1]), 4600), 'the north wall moved 600, the side walls stretched 600', W);
  await shot('4-box');
  await undo();

  console.log('== WT.3 Edit by dimension and Lock dimension (spec test 4)');
  W = await walls();
  await page.evaluate(async ([u, west, east, lv]) => {
    const D = await import(eval(u));
    const api = window.bimcraftGrids.api;
    api.commit(D.saveWallDimension({ level: lv, view: 'plan:' + lv, axis: 'x', offset: 600, refs: [{ wall: west, reference: 'center', station: 0.5 }, { wall: east, reference: 'center', station: 0.5 }] }), { label: 'Dimension', verb: 'Drew' });
  }, [imp('wall-dimensions.js'), vt(W, 0).guid, vt(W, 5000).guid, await page.evaluate(() => window.bimcraftPlan.state.data.levels[0].guid)]);
  await settled();
  // pick the dimension (its key) and type a new value
  await page.evaluate(async (u) => { const D = await import(eval(u)), api = window.bimcraftGrids.api, ed = api.ed(); const { ModelWriter } = await import(eval(u.replace('wall-dimensions.js', 'model-write.js'))); const d = D.readWallDimensions(new ModelWriter(ed.W, ed.api, ed.mid))[0]; api.host.select([api.kb() + d.id]); }, imp('wall-dimensions.js'));
  await page.waitForSelector('[data-mp-dimvalue]');
  await setField('[data-mp-dimvalue]', '6000');
  W = await walls();
  ok(vt(W, 0) && vt(W, 6000) && near(hz(W, 0).len, 6000, 0.5), 'typing 6000: the east wall moves, the west wall holds, the walls between stretch', W);
  await page.evaluate(async (u) => { const D = await import(eval(u)), api = window.bimcraftGrids.api, ed = api.ed(); const { ModelWriter } = await import(eval(u.replace('wall-dimensions.js', 'model-write.js'))); const d = D.readWallDimensions(new ModelWriter(ed.W, ed.api, ed.mid))[0]; api.host.select([api.kb() + d.id]); }, imp('wall-dimensions.js'));
  await page.waitForSelector('[data-mp-dimlock]');
  await page.click('[data-mp-dimlock]'); await settled();
  await pick(0, 2000);
  await page.waitForSelector('[data-mp-move]');
  await setField('[data-mp-move]', '400');   // the west wall 400 out (west)
  W = await walls();
  ok(vt(W, -400) && vt(W, 5600), 'the dimension is locked: move the west wall 400 out, the east wall follows (still 6000)', W);
  await shot('5-dim-locked');
  await undo(); await undo(); await undo(); await undo();

  console.log('== WT.7 Lock a wall to a grid line, move the line');
  await gridTool();
  await planClick(0, -2000); await planClick(0, 6000); await settled();
  W = await walls();
  await pick(0, 2000);
  await page.waitForSelector('[data-mp-lockgrid]');
  const opt = await page.$$eval('[data-mp-lockgrid] option', (o) => o.map((x) => x.value).find((v) => v.startsWith('line:')));
  await page.selectOption('[data-mp-lockgrid]', opt); await settled();
  await pick(0, 2000);
  ok(await page.$('[data-mp-holds]') !== null, 'Properties lists the lock (with Unlock)');
  await gridTool();
  await planClick(0, 5600); await settled();
  await page.waitForSelector('[data-grid-move]', { state: 'visible' });
  await setField('[data-grid-move]', '800');   // drawn south to north: + is west
  W = await walls();
  ok(vt(W, -800) && near(hz(W, 0).len, 5800, 0.5), 'grid line moved 800 west: the wall locked to it followed, the room is 5800 wide', W);
  await shot('6-grid-lock');
  await pick(-800, 2000);
  let refusedMsg = '';
  await setField('[data-mp-move]', '300');
  refusedMsg = await page.evaluate(() => document.body.innerText.includes('A lock holds that wall'));
  ok(refusedMsg && vt(await walls(), -800), 'moving the locked wall itself is refused, and the plan says why');
  await undo(); await undo(); await undo();   // the move of the line, the lock, the line

  console.log('== D3 Measure from on the model bar; FX.67 Grow from');
  await page.selectOption('[data-model-from]', 'outside'); await settled();
  const dims = await page.evaluate(() => (window.bimcraftPlan.view.scene.dims || []).map((d) => d.from));
  ok(dims.length && dims.every((f) => f === 'outside' || f === undefined), 'the plan\'s wall dimensions now read the outside face', dims.slice(0, 4));
  await pick(2500, 0);
  ok(await page.$eval('[data-mp-from]', (s) => s.value) === 'outside', 'and Properties\' Measure from follows (one setting)');
  await page.selectOption('[data-model-from]', 'center'); await settled();
  await pick(2500, 0);
  await page.selectOption('[data-mp-grow]', 'end'); await settled();
  await page.focus('[data-mp-len]');
  ok(await page.evaluate(() => !!window.bimcraftPlan.state.fixedMark), 'with the Length field in use, the plan marks the side that holds');
  await setField('[data-mp-len]', '6000');
  W = await walls();
  ok(vt(W, -1000) && vt(W, 5000), 'Grow from: End holds: the start goes 1000 back, the west wall moves square with it', W);
  await undo();

  console.log('== WT.2 Arc by centre, tangent arc');
  await tool('data-wall-shapes', 'warcc');
  await planClick(2500, 6500); await planClick(4500, 6500); await planClick(2500, 8500); await settled();
  W = await walls();
  const arc = W.find((w) => near(w.a[0], 4500, 1) && near(w.a[1], 6500, 1));
  ok(arc && near(arc.len, Math.PI * 1000, 1), 'centre, start, end: a quarter circle of radius 2000 (3141.6 long)', arc);
  await tool('data-wall-shapes', 'wtan');
  await planClick(2500, 8500);
  await planClick(500, 6500); await settled();
  W = await walls();
  const tanW = W.find((w) => near(w.a[0], 2500, 1) && near(w.a[1], 8500, 1));
  ok(tanW && near(tanW.len, Math.PI * 1000, 1), 'tangent arc from its end to (500, 6500): the next quarter of the same circle', W.slice(-3));
  await shot('7-arcs');
  await undo(); await undo();

  console.log('== WT.2 Pick lines (Tab: the chain) and Trace outline, on drafting lines');
  await page.click('[data-annot-tools] > summary'); await page.click('[data-mtool="drect"]'); await settled();
  await planClick(-3500, -3000); await planClick(-1500, -1000); await settled();
  const n0 = (await walls()).length;
  await tool('data-wall-shapes', 'wpick');
  await hover(-2500, -3000); await page.keyboard.press('Tab'); await planClick(-2500, -3000); await settled();
  W = await walls();
  ok(W.length === n0 + 4 && W.slice(n0).every((w) => near(w.len, 2000, 5)), 'Tab then a click on the drafted rectangle: four walls on its four lines', W.slice(n0));
  await undo();
  await tool('data-wall-shapes', 'wtrace');
  await planClick(-2500, -2000); await settled();
  W = await walls();
  ok(W.length === n0 + 4, 'Trace outline: a click inside the drafted rectangle walls it', W.length - n0);
  await undo();

  console.log('== WT.4 Delete segment, Rejoin');
  await tool('data-wall-tools', 'wdelseg');
  await planClick(1000, 0); await planClick(2000, 0); await settled();
  W = await walls();
  ok(W.length === 5 && W.some((w) => near(Math.max(w.a[0], w.b[0]), 1000, 1) && near(w.a[1], 0, 1)) && W.some((w) => near(Math.min(w.a[0], w.b[0]), 2000, 1) && near(w.a[1], 0, 1)), 'two clicks on the bottom wall: the piece 1000-2000 is gone, two walls left', W);
  await tool('data-wall-tools', 'wrejoin');
  await planClick(500, 0); await planClick(3500, 0); await settled();
  W = await walls();
  ok(W.length === 4 && hz(W, 0) && near(hz(W, 0).len, 5000, 1), 'Rejoin: the bottom wall is one 5000 wall again', W);
  await shot('8-rejoin');
  await undo(); await undo();

  console.log('== WT.3 Align and lock to a grid line, then move the line');
  await page.click('[data-model-fit]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]'); await settled();
  await planClick(-800, 500); await planClick(-800, 3500); await page.keyboard.press('Escape'); await settled();
  await gridTool();
  await planClick(-2000, 0); await planClick(-2000, 4000); await settled();
  await tool('data-wall-tools', 'walign');
  await page.check('[data-wall-lock]');
  await planClick(-2000, 3800); await planClick(-800, 2000); await settled();
  W = await walls();
  ok(vt(W, -2000), 'Align and lock: the wall moved onto the grid line', W.slice(-1));
  await shot('9-aligned');
  await gridTool();
  await planClick(-2000, 3800); await settled();
  await page.waitForSelector('[data-grid-move]', { state: 'visible' });
  await setField('[data-grid-move]', '500');   // drawn south to north: + is west
  W = await walls();
  ok(vt(W, -2500), 'the grid line moved 500 west: the locked wall followed', W.slice(-1));
  await undo(); await undo(); await undo(); await undo();

  console.log('== FX.65 in Properties: outside face holds, the wall gets thicker, the corners follow');
  await pick(2500, 0);
  await page.selectOption('[data-mp-just]', 'exterior'); await settled();
  await pick(2500, 0);
  W = await walls();
  const S0 = hz(W, 0), out0 = S0.a[1] + (S0.t / 2) * -1;   // drawn anticlockwise: its outside is on the right (south), face y = -t/2
  await setField('[data-mp-thick]', '300');
  W = await walls();
  const S1 = W.find((w) => w.guid === S0.guid);
  ok(S1 && near(S1.t, 300, 0.5) && near(S1.a[1] - S1.t / 2, out0, 0.5) && near(vt(W, 0)?.b[1] ?? vt(W, 0)?.a[1], S1.a[1], 0.5), 'thickness 300: the outside face stays at ' + out0.toFixed(1) + ', the wall grows inward and both corners follow', { S1, west: vt(W, 0) });
  await undo(); await undo();

  console.log('== FX.67 Alt-drag: a move that breaks the joins');
  await pick(2500, 4000);
  const [ax, ay] = await at(2500, 4000), [bx, by] = await at(2500, 4800);
  await page.mouse.move(ax, ay); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 }); await page.mouse.move(bx, by, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Alt'); await settled();
  W = await walls();
  const moved = W.find((w) => near(w.a[1], 4800, 12) && near(w.b[1], 4800, 12));
  ok(moved && moved.joins === 0 && vt(W, 0) && near(Math.max(vt(W, 0).a[1], vt(W, 0).b[1]), 4000, 0.5), 'Alt + drag the middle grip: the wall moves alone, its joins break, the side walls stay', { moved, west: vt(W, 0) });
  await undo();

  console.log('== WT.3 Set on the Wall tool: placement offset 300 and Join off');
  await page.click('[data-mtool="wall"]'); await settled();
  await page.selectOption('[data-model-wallshape]', 'straight');
  await setField('[data-wall-offset]', '300');
  await page.uncheck('[data-wall-join]');
  await planClick(1000, 1500); await planClick(3000, 1500); await page.keyboard.press('Escape'); await settled();
  W = await walls();
  const off = W.find((w) => near(w.a[1], 1800, 1));
  ok(off && off.joinOff?.a && off.joinOff?.b, 'the wall is drawn 300 to the left of the line clicked, with Join off at both ends', W.slice(-1));
  await page.selectOption('[data-model-wallshape]', 'rect');
  ok(await page.$eval('[data-mtool="wrect"]', (b) => b.getAttribute('aria-pressed')) === 'true', 'picking Rectangle in the Wall row\'s Shape list switches to the Rectangle tool');
  console.log('== MW.264 walls on a circle, an ellipse and a curve through points');
  await page.addInitScript(() => { delete window.showSaveFilePicker; });   // headless: Save downloads instead of asking the system
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  // the reload offers the unsaved work of the part above: the app takes no tool keys while a dialog is open, so answer it
  const notNow = async () => { const b = page.locator('dialog[open] button', { hasText: 'Discard all' }); if (await b.count()) await b.first().click(); await page.waitForTimeout(300); };
  await page.waitForTimeout(1200); await notNow();
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Curved walls'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const arcs = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len, bulge: w.bulge, ext: w.extSide, joins: (w.joins || []).length })));
  const sum = (L) => L.reduce((s, w) => s + w.len, 0);
  const tanOf = (w, end) => { const f = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) + (end ? 2 : -2) * Math.atan(w.bulge || 0); return [Math.cos(f), Math.sin(f)]; };
  /** The largest turn where one wall's end meets the next one's start (radians), and how many such joints. */
  const kinks = (L) => { let worst = 0, n = 0; for (const u of L) for (const v of L) if (u !== v && Math.hypot(u.b[0] - v.a[0], u.b[1] - v.a[1]) < 1) { const a = tanOf(u, true), b = tanOf(v, false); n++; worst = Math.max(worst, Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))); } return { worst, n }; };
  const said = (re) => page.waitForFunction((src) => new RegExp(src).test(document.body.innerText), re.source, { timeout: 8000 }).then(() => true).catch(() => false);
  const draw = async (name) => { await tool('data-wall-shapes', name); };

  await draw('wcircle');
  ok(await page.$eval('[data-model-wallshape]', (x) => x.value) === 'circle', 'the Wall row\'s Shape list says Circle');
  await typed('2000,2000'); await hover(5000, 2000); await shot('6-circle-preview');
  await typed('3000');
  let K = await arcs();
  ok(K.length === 2 && K.every((w) => Math.abs(Math.abs(w.bulge) - 1) < 1e-6 && w.joins === 2) && near(sum(K), 2 * Math.PI * 3000, 1), 'Circle, radius 3000: a closed ring of two curved walls, 2 pi r long', K);
  ok(K.every((w) => w.ext === 'right'), 'the outside of the ring is outward', K.map((w) => w.ext));
  await shot('7-circle');
  await undo();
  ok((await arcs()).length === 0, 'one Undo removes the whole ring');

  await draw('wellipse');
  ok(await page.isVisible('[data-wall-tol]') && /10 ?mm|^10$/.test(await page.inputValue('[data-wall-tol]')) && !(await page.isVisible('[data-wall-curveend]')), 'Ellipse shows Tolerance, 10 mm', await page.inputValue('[data-wall-tol]'));
  await typed('2000,2000'); await typed('5000,2000'); await hover(2000, 4000); await shot('8-ellipse-preview');
  await typed('2000');
  K = await arcs();
  let k = kinks(K);
  ok(K.length === 12 && k.n === 12 && k.worst < 1e-4, 'Ellipse 6 x 4 m: 12 curved walls, closed, no kink at any joint', { n: K.length, ...k });
  const midOf = (w) => { const c = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), h = w.bulge * c / 2; return [(w.a[0] + w.b[0]) / 2 + (w.b[1] - w.a[1]) / c * h, (w.a[1] + w.b[1]) / 2 - (w.b[0] - w.a[0]) / c * h]; };
  const on = K.flatMap((w) => [w.a, midOf(w)]), xs = on.map((q) => q[0]), ys = on.map((q) => q[1]);
  ok(near(Math.max(...xs), 5000, 1) && near(Math.min(...xs), -1000, 1) && near(Math.max(...ys), 4000, 1) && near(Math.min(...ys), 0, 1), 'it is 6 m by 4 m about the center', [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
  await shot('9-ellipse');
  await page.click('[data-mtool="door"]'); await settled();
  const mid = (w) => { const c = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), h = w.bulge * c / 2; return [(w.a[0] + w.b[0]) / 2 + (w.b[1] - w.a[1]) / c * h, (w.a[1] + w.b[1]) / 2 - (w.b[0] - w.a[0]) / c * h]; };
  const host = [...K].sort((x, y) => y.len - x.len)[0];
  await hover(...mid(host)); await planClick(...mid(host)); await settled();
  const doors = await page.evaluate(() => (window.bimcraftPlan.state.data.openings || []).map((o) => ({ wall: o.wallGuid, kind: o.kind, width: o.width })));
  ok(doors.length === 1 && K.some((w) => w.guid === doors[0].wall), 'a door placed on one piece is hosted in it', { doors, host: host.guid, len: host.len });
  await shot('10-ellipse-door');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(1500); await shot('11-ellipse-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  await undo(); await undo();
  ok((await arcs()).length === 0, 'two Undos: the door, then the whole ellipse');

  const P = [[0, 1000], [1500, 3000], [3000, 1500], [4500, 3200], [6000, 1000]];
  const through = (L, p) => L.some((w) => Math.hypot(w.a[0] - p[0], w.a[1] - p[1]) < 11 || Math.hypot(w.b[0] - p[0], w.b[1] - p[1]) < 11);
  await draw('wcurve');
  ok(await page.isVisible('[data-wall-curveend]') && await page.isVisible('[data-wall-curveclose]'), 'Curve through points shows Tolerance, Finish and Close');
  for (const p of P) await typed(p.join(','));
  await hover(6000, 1000); await shot('12-curve-preview');
  await typed('');   // Enter in the length field
  K = await arcs(); k = kinks(K);
  ok(K.length > 4 && k.n === K.length - 1 && k.worst < 1e-4 && P.every((p) => through(K, p)), 'five points then Enter: one smooth open run through each point', { n: K.length, ...k });
  const open = K.length;
  await undo();
  ok((await arcs()).length === 0, 'one Undo removes the curve');
  await draw('wcurve');
  for (const p of P) await planClick(...p);
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('c'); await settled();
  K = await arcs(); k = kinks(K);
  ok(K.length > open && k.n === K.length && k.worst < 1e-4 && P.every((p) => K.some((w) => Math.hypot(w.a[0] - p[0], w.a[1] - p[1]) < 60 || Math.hypot(w.b[0] - p[0], w.b[1] - p[1]) < 60)), 'five clicks then C: a closed smooth run', { n: K.length, ...k });
  await shot('13-curve-closed');
  const target = [...K].sort((x, y) => y.len - x.len)[0], tm = mid(target), nCurve = K.length;
  await page.click('[data-mtool="wall"]'); await settled();
  await page.selectOption('[data-model-wallshape]', 'straight');
  await typed(`${tm[0]},${tm[1] - 2500}`); await typed(`${tm[0]},${tm[1]}`); await page.keyboard.press('Escape'); await settled();
  K = await arcs();
  const stem = K.find((w) => !w.bulge && Math.abs(w.a[0] - tm[0]) < 1 && Math.abs(w.b[0] - tm[0]) < 1 && near(w.len, 2500, 1));
  // in the middle of a piece the stem is cut at the curve's face (as on any arc wall, no join record there: records on a side are for straight walls)
  const cutAt = await page.evaluate(([g, p]) => Math.min(...window.bimcraftPlan.state.outlines.get(g).map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))), [stem?.guid, tm]);
  ok(K.length === nCurve + 1 && stem && cutAt > stem.t / 2 && cutAt < stem.t * 1.5, 'a straight wall drawn to the middle of a piece is cut back to the curve\'s face', { cutAt, t: stem?.t });
  await undo();
  const jp = target.a;
  await page.click('[data-mtool="wall"]'); await settled();
  await typed(`${jp[0]},${jp[1] - 2500}`); await typed(`${jp[0]},${jp[1]}`); await page.keyboard.press('Escape'); await settled();
  K = await arcs();
  const stem2 = K.find((w) => !w.bulge && near(w.len, 2500, 1) && Math.abs(w.b[0] - jp[0]) < 1);
  ok(K.length === nCurve + 1 && stem2 && stem2.joins >= 1, 'a straight wall drawn to where two pieces meet is joined to the curve', { joins: stem2?.joins });
  await shot('14-curve-tee');
  console.log('   problems badge: ' + await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /problem|warning|diagnos|health/i.test((b.getAttribute('aria-label') || b.getAttribute('data-bs-original-title') || b.title || '')) && b.offsetParent).map((b) => (b.getAttribute('aria-label') || b.getAttribute('data-bs-original-title') || b.title) + ' = ' + b.innerText).join(' | ')));

  console.log('== MW.264 refusals');
  const before = K.length;
  await draw('wcircle'); await typed('9000,1000'); await typed('60');
  ok((await arcs()).length === before && await said(/Too tight for this wall: radius 60/), 'a circle of radius 60 mm is refused with the radius');
  await draw('wcurve');
  for (const p of [[0, 6000], [2000, 6000], [2060, 6060], [2000, 6120], [0, 6120]]) await typed(p.join(','));
  await typed('');
  ok((await arcs()).length === before && await said(/Too tight for this wall: radius \d/), 'a hairpin curve is refused with the radius');
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();

  console.log('== MW.264 save as IFC and open again');
  const was = await arcs();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tbfile="save"]')]);
  const saved = path.join(fs.mkdtempSync('/tmp/mw264-ifc-'), 'curved-walls.ifc');
  await dl.saveAs(saved);
  const text = fs.readFileSync(saved, 'utf8');
  ok(/IFCTRIMMEDCURVE\(/.test(text) && /IFCCIRCLE\(/.test(text), 'the saved IFC holds the walls as arcs (IfcTrimmedCurve on IfcCircle)');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200); await notNow();
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => document.body.innerText.includes('Opened '), null, { timeout: 60000 }).catch(() => {});
  if (!(await page.isVisible('[data-plan-wrap]'))) await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 60000 }); await settled();
  await page.waitForFunction((n) => window.bimcraftPlan.state.data?.walls?.length === n, was.length, { timeout: 60000 }).catch(() => {});
  const back = await arcs();
  ok(back.length === was.length && was.every((w) => back.some((x) => x.guid === w.guid && near(x.len, w.len, 0.01) && near(x.bulge, w.bulge, 1e-6))), 'opened again: the same walls, curved, of the same lengths', { was: was.length, back: back.length });
  await shot('15-reopened');
  fs.rmSync(path.dirname(saved), { recursive: true, force: true });
  }   // end of `existing`

  console.log('== MW.272 Divide');
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  const fresh272 = async () => {
    await page.evaluate(() => localStorage.removeItem('bimcraft.walls'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const later = page.getByRole('button', { name: 'Not now' }); if (await later.count() && await later.first().isVisible()) await later.first().click();
    await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', 'Divide'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
    await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  };
  const oneWall = async (len) => {
    await page.click('[data-mtool="wall"]'); await settled();
    await page.selectOption('[data-model-walltop]', 'fixed');
    await setField('[data-model-wallh]', '3000');
    await typed('0,0'); await typed(`${len},0`); await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  };
  const list = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, x: Math.min(w.a[0], w.b[0]), len: w.len, base: w.baseOffset, h: w.height, mark: w.mark || '', joins: (w.joins || []).length })).sort((p, q) => p.x - q.x || p.base - q.base));
  const marks = () => page.evaluate(() => { const p = window.bimcraftDivide.plan(); const o = window.bimcraftPlan.view.overlay; return { cuts: p?.cuts, moved: p?.moved, error: p?.error, dims: (o?.dims || []).map((d) => d.text), rings: (o?.symbols || []).filter((s) => s.arcs?.some((a) => a.a1 > 6)).length, info: document.querySelector('[data-divide-info]')?.textContent }; });
  const status272 = () => page.evaluate(() => document.querySelector('[data-model-status], [data-status]')?.textContent || '');

  await fresh272(); await oneWall(6000);
  await tool('data-wall-tools', 'wdivide');
  ok(await page.isVisible('[data-mopts="wdivide"]'), 'Walls › Divide shows its options row');
  await planClick(2800, 0); await settled();
  await setFieldQuiet('[data-divide-n]', '4');
  let M = await marks();
  ok(JSON.stringify(M.cuts) === '[1500,3000,4500]' && M.dims.length === 4 && M.dims.every((d) => /^1[ ,]?500/.test(d)), 'step 1: marks at 1500, 3000, 4500 with 1500 on each piece', M);
  await shot('d1-marks');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Enter'); await settled();
  let P = await list();
  ok(P.length === 4 && P.every((w) => near(w.len, 1500) && w.joins >= 1) && P.map((w) => w.mark).join() === 'P1,P2,P3,P4', 'step 1: Enter makes four joined walls of 1500 marked P1-P4', P);
  await shot('d1-done');
  await undo();
  ok((await list()).length === 1, 'step 1: one Undo gives the one wall back', await list());
  await page.click('[data-act="redo"]'); await page.waitForTimeout(400); await rebuilt(); await settled();

  console.log('   step 5: pick the four, Rejoin');
  await page.click('[data-mtool="select"]'); await settled();
  await planClick(750, 0);
  for (const x of [2250, 3750, 5250]) { await page.keyboard.down('Control'); await planClick(x, 0); await page.keyboard.up('Control'); await page.waitForTimeout(150); }
  await settled();
  ok(await page.evaluate(() => window.bimcraftPlan.view.selection.size) === 4, 'step 5: four pieces picked', await page.evaluate(() => window.bimcraftPlan.view.selection.size));
  await tool('data-wall-tools', 'wrejoin');
  P = await list();
  ok(P.length === 1 && near(P[0].len, 6000) && !P[0].mark, 'step 5: one wall of 6000 again', P);
  await shot('d5-rejoined');
  await undo(); ok((await list()).length === 4, 'step 5: one Undo gives the four back');

  await fresh272(); await oneWall(7300);
  await page.click('[data-mtool="select"]'); await planClick(3000, 0); await settled();
  await tool('data-wall-tools', 'wdivide');
  ok(await page.evaluate(() => !!window.bimcraftDivide.state.guid), 'a wall picked first is the one Divide takes');
  await page.selectOption('[data-divide-mode]', 'length'); await setFieldQuiet('[data-divide-size]', '1200'); await page.selectOption('[data-divide-remainder]', 'end'); await setFieldQuiet('[data-divide-gap]', '10');
  await hover(3000, 1500); M = await marks();
  ok(M.cuts?.length === 6 && M.dims.length === 7 && /^95/.test(M.dims[6]), 'step 2: six cuts, seven pieces, the last the short one (95)', M);
  await shot('d2-panels');
  await page.click('[data-divide-go]'); await settled();
  P = await list();
  ok(P.length === 7 && near(P[6].len, 95) && near(P[0].len, 1195) && near(P[3].len, 1190), 'step 2: seven walls, 1195, 1190 ×5, 95', P.map((w) => w.len));
  await shot('d2-done');

  await fresh272(); await oneWall(6000);
  await page.click('[data-mtool="door"]'); await settled(); await planClick(1650, 0); await settled(); await page.click('[data-mtool="select"]'); await settled();
  const door = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ offset: o.offset, width: o.width, wall: o.wallGuid }))[0]);
  const d0 = await door();
  ok(d0 && d0.offset < 1500 && d0.offset + d0.width > 1500, 'step 3: a door stands where the first cut would fall', d0);
  await tool('data-wall-tools', 'wdivide'); await planClick(4000, 0); await settled();
  await page.selectOption('[data-divide-mode]', 'count'); await setFieldQuiet('[data-divide-n]', '4'); await setFieldQuiet('[data-divide-gap]', '0');
  await hover(3000, 1500); M = await marks();
  ok(M.moved?.length === 1 && M.rings === 1 && /moved/.test(M.info) && (near(M.cuts[0], d0.offset - 50) || near(M.cuts[0], d0.offset + d0.width + 50)), 'step 3: the cut is shown moved to the door\'s side and ringed', M);
  await shot('d3-moved');
  await page.click('[data-divide-go]'); await settled();
  P = await list(); const d1 = await door(), host = P.find((w) => w.guid === d1.wall);
  ok(P.length === 4 && near(d1.width, d0.width) && host && d1.offset >= 0 && d1.offset + d1.width <= host.len + 0.5 && near(host.x + d1.offset, d0.offset), 'step 3: the door stays whole and where it was', { d1, host });
  await shot('d3-done');

  await fresh272(); await oneWall(6000);
  await tool('data-wall-tools', 'wdivide'); await planClick(3000, 0); await settled();
  await page.selectOption('[data-divide-mode]', 'courses'); await setFieldQuiet('[data-divide-size]', '1200'); await page.selectOption('[data-divide-stack]', 'top');
  ok(await page.isHidden('[data-divide-gap]') && /3 courses/.test((await marks()).info), 'step 4: courses of 1200, remainder at the top, said before accepting', await marks());
  await page.click('[data-divide-go]'); await settled();
  P = await list();
  ok(P.length === 3 && JSON.stringify(P.map((w) => [w.base, w.h])) === '[[0,1200],[1200,1200],[2400,600]]', 'step 4: three stacked walls 1200, 1200, 600', P.map((w) => [w.base, w.h]));
  await shot('d4-plan');
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south')); await page.waitForTimeout(2500);
  await shot('d4-elevation');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(400);

  console.log('   the docked ribbon');
  await fresh272(); await oneWall(6000);
  const ribbon = await page.evaluate(async () => { const m = await import(new URL('./workspace/catalog.js', [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)))); return m.catalog.ribbon.filter((r) => /^modify/.test(r.tab)).map((r) => r.groups.find((g) => g.group === 'modify').stacks[2][0]); });
  ok(ribbon.join() === 'divide,divide', 'Divide Element is on both Modify tabs', ribbon);
  await page.evaluate(() => localStorage.setItem('cc-workspace', 'docked'));
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(1200);
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Rib'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-ws-tab="modify"]'); await page.waitForTimeout(300);
  await page.click('.ws-tool[data-ws-command="divide"]'); await page.waitForTimeout(600); await settled();
  ok(await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout === 'docked' && window.bimcraftPlan.state.tool === 'wdivide') && await page.isVisible('[data-divide-mode]'), 'docked ribbon: Modify › Divide Element starts Divide and its options show');
  await shot('d6-ribbon');
  await page.evaluate(() => localStorage.removeItem('cc-workspace'));

  console.log('   MW.272 Divide on a beam (other line elements)');
  await fresh272();
  await page.click('[data-mtool="beam"]').catch(async () => { await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="beam"]'); }); await settled();
  await planClick(0, 0); await planClick(6000, 0); await settled(); await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  const beamsNow = () => page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ ax: b.a[0], bx: b.b[0] })).sort((p, q) => p.ax - q.ax));
  ok((await beamsNow()).length === 1, 'a beam of 6000 is drawn', await beamsNow());
  await tool('data-wall-tools', 'wdivide');
  await planClick(2800, 0); await settled();
  await setFieldQuiet('[data-divide-n]', '4');
  M = await marks();
  ok(JSON.stringify(M.cuts) === '[1500,3000,4500]' && M.dims.length === 4, 'beam: marks at 1500, 3000, 4500 with a length on each piece', M);
  await shot('d7-beam-marks');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Enter'); await settled();
  let BM = await beamsNow();
  ok(BM.length === 4 && [0, 1500, 3000, 4500].every((x, i) => near(BM[i].ax, x)), 'beam: Enter divides it into four of 1500', BM);
  await undo();
  ok((await beamsNow()).length === 1, 'beam: one Undo gives the beam back');

  console.log('   page problems: ' + JSON.stringify(problems.slice(0, 6)));

  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  if (throttled.size) console.log('   (429 from: ' + [...throttled].join(', ') + ')');
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('zz-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
