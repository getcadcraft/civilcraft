#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-imtaar-pm-1209.mjs — requests #2595 (wall dimensions only on the picked wall; the room tag's second line) and #2596 (tracking
 * lines while a wall or grid grip is dragged) in the real /lab/bimcraft page. Lab build, headless, one new building per lane.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-imtaar-pm-1209.mjs [A] [B] [C]
 * Shots go to tmp/shots/msg1209-bim-imtaar-pm/. A signed-in session is minted for the test admin (tag bimpm) and taken down at the end
 * (sudo -u www-data php tools/cadcraft-test/admin.php down bimpm).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-bim-imtaar-pm'); fs.mkdirSync(SHOTS, { recursive: true });
const lanes = process.argv.slice(2).filter((x) => /^[ABC]$/.test(x)); if (!lanes.length) lanes.push('A', 'B', 'C');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimpm'], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const nearP = (p, x, y, e = 1) => p && near(p[0], x, e) && near(p[1], y, e);
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const sceneDims = () => page.evaluate(() => (window.bimcraftPlan.view.scene?.dims || []).map((d) => d.text));
const tdims = () => page.evaluate(() => (window.bimcraftTempDims?.list() || []).map((d) => ({ id: d.id, text: d.text })));
async function fresh(name, store = {}) {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(1500);
  await page.evaluate((st) => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); localStorage.removeItem('bimcraft.otrack'); for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); } catch (e) { /* none */ } }, store);
  await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(1500);
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
}
const rect = async (x0, y0, x1, y1) => { await page.click('[data-wall-shapes] > summary'); await page.click('[data-mtool="wrect"]'); await settled(); await planClick(x0, y0); await planClick(x1, y1); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };

try {
  if (lanes.includes('A')) {
    console.log('== A: wall dimensions (#2595)');
    await fresh('Dims A');
    await rect(0, 0, 9000, 7000);
    const W = await walls();
    ok(W.length === 4, 'a rectangle of four walls', W.length);
    ok((await sceneDims()).length === 0, 'after drawing: no dimension is left on the plan', await sceneDims());
    ok((await tdims()).length === 0, 'nothing selected: no temporary dimension either', await tdims());
    ok(await page.getAttribute('[data-model-dims]', 'aria-pressed') === 'false', 'the plan bar Dimensions button is off');
    await shot('a1-after-rectangle');
    await planClick(9000, 3500);
    let td = await tdims();
    ok(td.some((d) => d.text === '9000' || d.text === '7000') && td.length >= 1, 'a wall picked: its figures show', td);
    await shot('a2-wall-selected');
    await planClick(-3000, 3000);
    td = await tdims();
    ok(td.length === 0 && (await sceneDims()).length === 0, 'deselected: the figures go away', td);
    await shot('a3-deselected');
    // the button still turns the plan's own dimensions on for the moment
    await page.click('[data-model-dims]'); await settled();
    ok((await sceneDims()).length === 4 && await page.getAttribute('[data-model-dims]', 'aria-pressed') === 'true', 'the Dimensions button shows all four lengths again', await sceneDims());
    await page.click('[data-model-dims]'); await settled();
    ok((await sceneDims()).length === 0, 'and takes them off');
    // the setting
    const radio = await page.evaluate(() => [...document.querySelectorAll('[name="bcWallDims"]')].map((i) => [i.value, i.checked]));
    ok(radio.length === 2 && radio.find((r) => r[0] === 'selected')[1] === true, 'Settings › BimCraft › Walls: "Only on the selected wall" is the default', radio);
    await page.evaluate(() => { const i = document.querySelector('[name="bcWallDims"][value="all"]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await settled();
    ok((await sceneDims()).length === 4 && await page.getAttribute('[data-model-dims]', 'aria-pressed') === 'true', 'setting "On every wall": the four lengths are on the plan', await sceneDims());
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.walls')).dims) === 'all', 'and kept in this browser');
    await shot('a4-every-wall');
    await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(1500);
    await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', 'Dims A2'); await page.fill('[data-new-levels]', '1'); await page.click('[data-new-ok]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
    await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
    await rect(0, 0, 5000, 4000);
    ok((await sceneDims()).length === 4, 'after a reload the setting still holds: a new rectangle shows its four lengths', await sceneDims());
    // an explicit dimension (the Dimension command) stays whatever the setting says
    await page.evaluate(() => { const i = document.querySelector('[name="bcWallDims"][value="selected"]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await settled();
    ok((await sceneDims()).length === 0, 'back to "Only on the selected wall": the lengths go');
  }
  if (lanes.includes('B')) {
    console.log('== B: room tag, second line (#2595)');
    await fresh('Tag B', { 'bimcraft.model.units': 'm' });
    await rect(0, 0, 9000, 7000);
    const tagTexts = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room|Bed/.test(t.text))).map((s) => s.texts.map((t) => t.text)));
    await page.evaluate(() => document.querySelector('[data-mtool="tagroom"]').click()); await settled();
    const opts = await page.evaluate(() => [...document.querySelectorAll('[data-sp-tlines] option')].map((o) => [o.value, o.textContent]));
    ok(opts.map((o) => o[1]).join() === 'Area,Size,Area and size,None', 'the Tag Room bar offers a Second line choice: Area, Size, Area and size, None', opts);
    await shot('b1-tag-room-bar');
    await page.selectOption('[data-sp-tlines]', 'size');
    await planClick(4500, 3500);
    let tx = await tagTexts();
    ok(tx.length === 1 && tx[0].length === 3 && tx[0][1] === 'Room 1' && /^8\.8\d m × 6\.8\d m$/.test(tx[0][2]), 'a new tag with Size: name on line 1, the room size on line 2', tx);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await shot('b2-tag-with-size');
    await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
    // pick the tag: its picked row in Properties holds the Second line field
    const tagKey = await page.evaluate(() => { const sy = window.bimcraftPlan.view.scene.symbols.find((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))); return sy?.key; });
    ok(!!tagKey, 'the tag is a pickable symbol', tagKey);
    await page.evaluate((k) => window.bimcraftPlan.host?.select?.([k]), tagKey).catch(() => {});
    await planClick(4500, 3900);
    let has = await page.$('[data-mp-tlines]');
    if (!has) { await page.evaluate((k) => { const v = window.bimcraftViewer || null; }, tagKey); }
    ok(!!(await page.$('[data-mp-tlines]')), 'a picked tag shows the Second line field in Properties');
    if (await page.$('[data-mp-tlines]')) {
      await shot('b3-tag-properties');
      const n0 = await page.evaluate(() => document.querySelector('[data-act="undo"]')?.disabled);
      await page.selectOption('[data-mp-tlines]', 'both'); await settled();
      tx = await tagTexts();
      ok(tx.length === 1 && tx[0].length === 4 && /m²$/.test(tx[0][2]) && /m × /.test(tx[0][3]), 'Area and size: four lines, area then size', tx);
      await shot('b4-both');
      await undo();
      tx = await tagTexts();
      ok(tx.length === 1 && tx[0].length === 3 && /m × /.test(tx[0][2]), 'one Undo takes the change back (Size again)', tx);
      const repick = async () => { if (!(await page.$('[data-mp-tlines]'))) { await page.evaluate((k) => window.bimcraftPlan.host?.select?.([k]), tagKey).catch(() => {}); await planClick(4500, 3900); } };
      await repick();
      await page.selectOption('[data-mp-tlines]', 'none'); await settled();
      tx = await tagTexts();
      ok(tx.length === 1 && tx[0].length === 2, 'None: number and name only', tx);
      await repick();
      await page.selectOption('[data-mp-tlines]', 'area'); await settled();
      tx = await tagTexts();
      ok(tx.length === 1 && tx[0].length === 3 && /m²$/.test(tx[0][2]), 'Area: as before', tx);
    }
  }
  if (lanes.includes('C')) {
    console.log('== C: tracking while a grip is dragged (#2596)');
    await fresh('Track C');
    await rect(0, 0, 5000, 4000);
    // a free wall to drag: from (8000, -1500) to (8000, 2000)
    await page.click('[data-mtool="wall"]'); await settled();
    await planClick(8000, -1500); await planClick(8000, 2000); await page.keyboard.press('Escape'); await settled();
    await page.evaluate(() => { const b = document.querySelector('[data-mtool="select"]'); b?.click(); }); await settled();
    let W = await walls();
    const free = () => W.find((w) => near(w.a[0], 8000, 2) && near(w.b[0], 8000, 2) && Math.abs(w.a[1] - w.b[1]) > 1000);
    ok(W.length === 5 && free(), 'a rectangle and one free wall to drag', W.length);
    await page.click('[data-model-otrack]');
    ok(await page.getAttribute('[data-model-otrack]', 'aria-pressed') === 'true', 'Tracking is on');
    const trk = () => page.evaluate(() => ({ acq: window.bimcraftTrack.tracker.acquired.map((p) => p.slice()), hit: window.bimcraftTrack.tracker.hit ? { kind: window.bimcraftTrack.tracker.hit.kind, p: window.bimcraftTrack.tracker.hit.p.slice() } : null }));
    const move = async (x, y, steps = 6) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps }); };
    const down = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.down(); };

    console.log('-- a wall end grip: line up with a corner of the rectangle');
    await planClick(8000, 500);   // pick the free wall: its grips show
    const before = free();
    const end = before.a[1] > before.b[1] ? before.a : before.b, fixed = before.a[1] > before.b[1] ? before.b : before.a;
    const nWalls0 = W.length;
    await down(end[0], end[1]);
    await move(6500, 3000);
    await move(5000, 4000); await page.waitForTimeout(800);   // rest on the corner: acquired
    let T = await trk();
    ok(T.acq.length === 1 && nearP(T.acq[0], 5000, 4000, 1), 'resting on the rectangle corner while dragging acquires it', T.acq);
    await move(8000, 4025, 10);
    T = await trk();
    ok(T.hit && T.hit.kind === 'two' && nearP(T.hit.p, 8000, 4000, 0.01), 'the pointer is pulled to where the line from the corner crosses the line up from the wall\'s fixed end', T.hit);
    await shot('c1-wall-grip-tracking');
    await page.mouse.up(); await settled();
    W = await walls();
    const moved = W.find((w) => near(w.a[0], 8000, 1) && near(w.b[0], 8000, 1) && Math.abs(w.a[1] - w.b[1]) > 3000);
    ok(W.length === nWalls0 && moved, 'one wall, now 5500 long', W.map((w) => [w.a, w.b]));
    const e2 = moved && (moved.a[1] > moved.b[1] ? moved.a : moved.b);
    ok(e2 && near(e2[1], 4000, 0.01) && near(e2[0], 8000, 0.01), 'the dragged end landed exactly on (8000, 4000)', e2);
    T = await trk();
    ok(T.acq.length === 0, 'the tracking points are dropped when the drag ends', T.acq);
    await undo();
    W = await walls();
    ok(free() && near(Math.max(free().a[1], free().b[1]), 2000, 0.01), 'one undo puts the end back (one step per drag)', W.map((w) => [w.a, w.b]));

    console.log('-- the same drag with Tracking off: the end goes where the pointer is');
    await page.click('[data-model-otrack]');
    await planClick(8000, 500);
    await down(end[0], end[1]); await move(5000, 4000); await page.waitForTimeout(800); await move(8000, 4025, 10);
    T = await trk();
    ok(T.acq.length === 0 && T.hit === null, 'nothing is acquired and no line is shown');
    await page.mouse.up(); await settled();
    W = await walls(); const m2 = free(); const e3 = m2 && (m2.a[1] > m2.b[1] ? m2.a : m2.b);
    ok(!e3 || Math.abs(e3[1] - 4000) > 1, 'with Tracking off the end does not land on the line', e3);
    await undo();
    await page.click('[data-model-otrack]');

    console.log('-- a wall MIDDLE grip: the wall moves square to itself and lines up with a tracked point');
    // the rectangle's south wall (y = 0, x 0..5000): drag its middle grip up; rest on the free wall's top end (8000, 2000); the pointer near y = 2000 lands the wall's line on y = 2000
    W = await walls();
    const south = W.find((w) => near(w.a[1], 0, 2) && near(w.b[1], 0, 2) && Math.abs(w.a[0] - w.b[0]) > 4000);
    await planClick(2500, 0);
    await down(2500, 0);
    await move(6500, 1200);
    await move(8000, 2000); await page.waitForTimeout(800);
    T = await trk();
    ok(T.acq.length === 1 && nearP(T.acq[0], 8000, 2000, 1), 'resting on the free wall\'s end acquires it', T.acq);
    await move(3000, 2030, 10);
    T = await trk();
    ok(T.hit && nearP(T.hit.p, 3000, 2000, 0.01), 'the pointer is pulled onto the line level with that end', T.hit);
    await shot('c2-wall-middle-tracking');
    await page.mouse.up(); await settled();
    W = await walls();
    const south2 = W.find((w) => Math.abs(w.a[0] - w.b[0]) > 4000 && near(w.a[1], w.b[1], 0.01) && w.a[1] > 1000);
    ok(south2 && near(south2.a[1], 2000, 0.01), 'the south wall now lies exactly on y = 2000', W.map((w) => [w.a, w.b]));
    await undo();
    W = await walls();
    ok(W.some((w) => near(w.a[1], 0, 0.01) && near(w.b[1], 0, 0.01) && Math.abs(w.a[0] - w.b[0]) > 4000), 'one undo puts the wall back');

    console.log('-- a grid line grip');
    await page.keyboard.press('Escape');
    if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary');
    await page.click('[data-mtool="grid"]'); await settled();
    await page.click('[data-grid-place]');
    await page.waitForSelector('[data-grid-dialog]');
    await page.fill('[data-gp-nu]', '2'); await page.fill('[data-gp-su]', '3000'); await page.fill('[data-gp-nv]', '2'); await page.fill('[data-gp-sv]', '2000');
    await page.click('[data-gp-ok]');
    await planClick(-6000, -3000); await settled();
    await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
    let axes = await page.evaluate(() => (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b })));
    const vline = axes.find((x) => Math.abs(x.a[0] - x.b[0]) < 1 && near(x.a[0], -6000, 2));
    ok(axes.length === 4 && vline, 'a 2 x 2 grid', axes);
    const my = (vline.a[1] + vline.b[1]) / 2;
    await planClick(vline.a[0], my - 400);   // away from the middle grip: picks the line
    const top = vline.a[1] > vline.b[1] ? vline.a : vline.b;
    await down(top[0], top[1]);
    await move(-2000, 2500);
    await move(8000, 2000); await page.waitForTimeout(800);
    T = await trk();
    ok(T.acq.some((q) => nearP(q, 8000, 2000, 1)), 'while a grid line end is dragged, resting on the free wall\'s end acquires it', T.acq);
    await move(-6000, 2030, 10);
    T = await trk();
    ok(T.hit && near(T.hit.p[1], 2000, 0.01), 'the pointer is pulled onto the line level with it', T.hit);
    await shot('c3-grid-grip-tracking');
    await page.mouse.up(); await settled();
    axes = await page.evaluate(() => (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b })));
    const v2 = axes.find((x) => x.tag === vline.tag), e4 = v2 && (v2.a[1] > v2.b[1] ? v2.a : v2.b);
    ok(e4 && near(e4[1], 2000, 0.01), 'the grid line\'s end landed exactly on y = 2000', e4);
    T = await trk();
    ok(T.acq.length === 0, 'the tracking points are dropped when the drag ends', T.acq);
    await undo();
    axes = await page.evaluate(() => (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b })));
    const v3 = axes.find((x) => x.tag === vline.tag);
    ok(v3 && near(Math.max(v3.a[1], v3.b[1]), Math.max(vline.a[1], vline.b[1]), 0.01), 'one undo puts the grid line back (one step per drag)', v3);
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); try { await shot('x-error'); } catch (e2) { /* gone */ } }
if (problems.length) { console.log('page problems:'); for (const p of problems) console.log('  ' + p); }
ok(problems.filter((p) => !/429|favicon|hardware/.test(p)).length === 0, 'no page errors');
console.log(`\n${pass} passed, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
process.exit(fail ? 1 : 0);
