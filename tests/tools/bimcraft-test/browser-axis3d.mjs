#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-axis3d.mjs — MW.819 in /lab/bimcraft with real clicks and keys, in the 3D view: after Move's base point the arrows hold
 * an axis (typed distance, height, copy), what has no height setting stays and is named, the tracking guides, and the arrows still
 * nudge with no command running.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw819 --lab -- tools/bimcraft-test/browser-axis3d.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const SHOTS = path.join('tmp', 'mw819');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 6).join(' <- ')));

const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
const tool = async (name) => { await page.evaluate((n) => document.querySelector('[data-mtool="' + n + '"]').click(), name); await settled(); };
const state = () => page.evaluate(() => { const s = window.bimcraftModify.state; return { hover: s.hover, base: s.base, axis: s.axis, hs: s.hs, snap: s.snapRes && s.snapRes.kind, tool: window.bimcraftPlan.state.tool, on3d: s.on3d }; });
const status = () => page.textContent('[data-status]');
const tag = () => page.evaluate(() => { const t = document.querySelector('[data-pick3d-tag]'); return t && !t.hidden ? t.textContent : ''; });
const read = () => page.evaluate(async () => {
  const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, '');
  const [{ ModelWriter }, C, W, R] = await Promise.all(['model-write.js', 'model-columns.js', 'model-walls.js', 'model-ramps.js'].map((f) => import(base + f)));
  const ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), kb = window.bimcraftRes.api.kb();
  return {
    cols: C.readColumns(w).map((c) => ({ key: kb + c.id, at: c.at, base: c.baseOffset, len: c.height - c.baseOffset })),
    walls: W.readWalls(w).map((x) => ({ key: kb + x.id, a: x.a, b: x.b, base: x.baseOffset })),
    ramps: R.readRamps(w).map((r) => ({ key: kb + r.id, start: r.start })),
  };
});
const pick = async (keys) => { await page.evaluate((k) => window.bimcraftVis.pick(k), keys); await page.waitForTimeout(150); };
const undo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await settled(); };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.render'); localStorage.removeItem('bimcraft.otrack'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Axis3d');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('  machine: ' + await machine(page));
  // the model is made through the app's own changes (the panel layout's plan pane is too small to draw on), then worked in the 3D view
  await page.evaluate(async () => {
    const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, '');
    const [O, C] = await Promise.all([import(base + 'model-ops.js'), import(base + 'model-columns.js')]);
    const A = window.bimcraftRes.api, L = A.level();
    A.commit(O.drawWalls({ storey: L.guid, segs: [{ a: [1000, 1000], b: [5000, 1000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'wall', verb: 'added' });
    A.commit(C.placeColumns({ storey: L.guid, points: [[2500, 3000]], width: 300, depth: 300 }), { label: 'column', verb: 'added' });
  });
  await settled();
  // Draw on (the commands' keys work with it, as after drawing by hand)
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.bimcraftPlan.state.on), 'Draw is on');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(700);
  await page.click('[data-view="top"]'); await page.waitForTimeout(900);
  // switching to the 3D layout can leave Draw off (the plan is hidden): the 3D commands and their keys need it on
  await page.evaluate(() => { if (!window.bimcraftPlan.state.on) document.querySelector('[data-model-toggle]')?.click(); });
  await page.waitForTimeout(700);
  console.log('  Draw after the 3D layout: ' + await page.evaluate(() => window.bimcraftPlan.state.on));
  console.log('  layout: ' + await page.evaluate(() => (document.querySelector('.bc.ws-active') ? 'panel layout (lab default)' : 'classic')));
  const cv = await page.evaluate(() => { const r = document.querySelector('[data-canvas]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  // the Top view is a straight map from pixels to plan mm: read it from two hover points while a command picks points there
  const mid = [cv[0] + cv[2] / 2, cv[1] + cv[3] / 2];
  let m0, kx, ky;
  // measured again where the model has grown since: the view may have been refitted
  const calibrate = async () => {
    await tool('rotate');
    await page.mouse.move(mid[0], mid[1]); const a = (await state()).hover;
    await page.mouse.move(mid[0] + 100, mid[1] + 100); const b = (await state()).hover;
    if (!a || !b) throw new Error('no 3D point under the pointer: ' + JSON.stringify([cv, await state(), await status(), await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 200), mid), problems.slice(0, 4)]));
    m0 = a; kx = 100 / (b[0] - a[0]); ky = 100 / (b[1] - a[1]);
  };
  await calibrate();
  const px = (x, y) => [mid[0] + (x - m0[0]) * kx, mid[1] + (y - m0[1]) * ky];
  await tool('select');
  let d = await read();
  const col = d.cols[0], colKey = col.key;
  ok(d.cols.length === 1 && d.walls.length === 1, 'a wall and a column are drawn', JSON.stringify(d));

  // start a command by its button (keys depend on the input style) and say at once when it did not start
  const startTool = async (name) => { await tool(name); const t = (await state()).tool; ok(t === name, name + ' is the running command', t); };
  const startMove = async (keys, x, y) => {
    await tool('select'); await pick(keys); await page.mouse.move(5, 5);
    await startTool('move');
    const p = px(x, y);
    await page.mouse.move(p[0], p[1], { steps: 3 }); await page.mouse.click(p[0], p[1]);
    return p;
  };

  console.log('  -- 1: Right and 1200');
  let p = await startMove([colKey], 2500, 3000);
  ok((await state()).base, 'the first point is set in 3D', JSON.stringify(await state()));
  await page.mouse.move(p[0] + 60, p[1] - 40, { steps: 3 });
  await page.keyboard.press('ArrowRight');
  let s = await state();
  ok(s.axis === 'x' && /red \(X\) axis/.test(await status()), 'Right holds the X axis and the status line says so', JSON.stringify([s, await status()]));
  await page.mouse.move(p[0] + 80, p[1] - 50, { steps: 3 });
  s = await state();
  ok(s.hover && near(s.hover[1], s.base[1]) && s.hs > 0, 'the point stays on the X axis through the first point', JSON.stringify(s));
  ok(/red axis/i.test(await tag()), 'the tip at the pointer names the axis', await tag());
  await page.screenshot({ path: path.join(SHOTS, '1-axis-x.png') });
  await page.keyboard.type('1200'); await page.keyboard.press('Enter'); await settled();
  d = await read();
  ok(near(d.cols[0].at[0], col.at[0] + 1200) && near(d.cols[0].at[1], col.at[1]), 'typed 1200: exactly 1200 mm along X', JSON.stringify([col.at, d.cols[0].at]));
  await undo();
  ok(near((await read()).cols[0].at[0], col.at[0]), 'one Undo puts it back');

  console.log('  -- 2: Up and 500');
  await startMove([colKey], 2500, 3000);
  await page.keyboard.press('ArrowUp');
  ok((await state()).axis === 'z', 'Up holds the Z axis', JSON.stringify(await state()));
  await page.keyboard.type('500'); await page.keyboard.press('Enter'); await settled();
  d = await read();
  ok(near(d.cols[0].base, col.base + 500) && near(d.cols[0].len, col.len) && near(d.cols[0].at[0], col.at[0]) && near(d.cols[0].at[1], col.at[1]), 'the base offset rose 500 mm, same length, same plan place', JSON.stringify([col, d.cols[0]]));
  await undo();
  ok(near((await read()).cols[0].base, col.base), 'one Undo takes it back', JSON.stringify((await read()).cols[0]));

  console.log('  -- 3: Copy, Up');
  await tool('select'); await pick([colKey]); await page.mouse.move(5, 5); await startTool('move');
  await page.evaluate(() => window.bimcraftModify.setCopy(true));
  p = px(2500, 3000);
  await page.mouse.move(p[0], p[1], { steps: 3 }); await page.mouse.click(p[0], p[1]);
  await page.keyboard.press('ArrowUp'); await page.keyboard.type('3000'); await page.keyboard.press('Enter'); await settled();
  d = await read();
  ok(d.cols.length === 2 && d.cols.some((c) => near(c.base, col.base)) && d.cols.some((c) => near(c.base, col.base + 3000) && near(c.at[0], col.at[0])), 'the copy is 3000 mm higher and the original stays', JSON.stringify(d.cols));
  await page.click('[data-view="iso"]'); await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOTS, '3-copy-up.png') });
  await tool('select'); await page.evaluate(() => window.bimcraftModify.setCopy(false)); await undo();
  ok((await read()).cols.length === 1, 'one Undo takes the copy away');

  console.log('  -- 2b: Up with the pointer, seen at an angle');
  await pick([colKey]); await page.mouse.move(5, 5); await startTool('move');
  const mc = [cv[0] + cv[2] / 2, cv[1] + cv[3] / 2];
  await page.mouse.move(mc[0], mc[1], { steps: 3 }); await page.mouse.click(mc[0], mc[1]);
  await page.keyboard.press('ArrowUp');
  await page.mouse.move(mc[0], mc[1] - 60, { steps: 4 });
  s = await state();
  ok(s.axis === 'z' && s.hs > 0 && /blue axis/i.test(await tag()), 'the pointer above the first point reads a height on the blue axis', JSON.stringify([s, await tag()]));
  ok((await tag()).replace(/[^0-9]/g, '').endsWith(String(Math.abs(s.hs))), 'the tip gives the height, not the plan length', JSON.stringify([s.hs, await tag()]));
  await page.screenshot({ path: path.join(SHOTS, '2-axis-z.png') });
  await page.mouse.click(mc[0], mc[1] - 60); await settled();
  d = await read();
  ok(s.hs > 0 && near(d.cols[0].base, col.base + s.hs) && near(d.cols[0].at[0], col.at[0]), 'a click moves it up to there', JSON.stringify([s.hs, d.cols[0]]));
  await undo();
  await tool('select');
  await page.click('[data-view="top"]'); await page.waitForTimeout(600);

  console.log('  -- 4: a ramp has no height setting');
  await page.evaluate(async () => {
    const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, '');
    const R = await import(base + 'model-ramps.js');
    const A = window.bimcraftRes.api, L = A.level();
    A.commit(R.placeRamp({ storey: L.guid, start: [6000, 3000], angle: 90, rise: 600, width: 1200 }), { label: 'ramp', verb: 'added' });
  });
  await settled();
  d = await read();
  ok(d.ramps.length === 1, 'a ramp is in the model', JSON.stringify(d.ramps));
  await startMove([colKey, d.ramps[0].key], 2500, 3000);
  await page.keyboard.press('ArrowUp'); await page.keyboard.type('500'); await page.keyboard.press('Enter'); await settled();
  const d4 = await read();
  ok(near(d4.cols[0].base, col.base + 500) && near(d4.ramps[0].start[0], 6000) && near(d4.ramps[0].start[1], 3000), 'the column rose, the ramp did not', JSON.stringify(d4));
  ok(/Not moved up or down.*ramp/i.test(await status()), 'the status line names the ramp', await status());
  await undo();

  console.log('  -- 5: tracking guides from a wall end');
  await calibrate();
  await tool('select'); await pick([colKey]); await page.mouse.move(5, 5); await startTool('move');
  const end = px(5000, 1000);
  await page.mouse.move(end[0], end[1], { steps: 4 });
  s = await state();
  ok(s.snap && s.snap !== 'free' && near(s.hover[0], 5000, 2) && near(s.hover[1], 1000, 2), 'the pointer snaps to the wall end', JSON.stringify(s));
  await page.waitForTimeout(900);   // rest: the point is remembered
  const off = px(5900, 1000);
  await page.mouse.move(off[0], off[1] - 5, { steps: 6 });
  s = await state();
  ok(s.snap === 'track' && near(s.hover[1], 1000, 0.5) && near(s.hover[0], 5900, 100), 'near the line along X the point lands on it', JSON.stringify(s));
  ok(/Track/.test(await tag()), 'the tag at the pointer gives the distance along the guide', await tag());
  await page.screenshot({ path: path.join(SHOTS, '5-guide.png') });
  await tool('select'); await tool('rotate');
  await pick([colKey]);
  await page.mouse.move(end[0], end[1], { steps: 4 }); await page.waitForTimeout(900);
  await page.mouse.move(off[0], off[1] - 5, { steps: 6 });
  s = await state();
  ok(s.snap === 'track' && near(s.hover[1], 1000, 0.5), 'Rotate, which shares the pick, has the guide too', JSON.stringify(s));

  console.log('  -- 6: the arrows still nudge with nothing started');
  await tool('select'); await pick([colKey]);
  await page.evaluate(() => document.activeElement?.blur?.());
  const before = (await read()).cols[0].at;
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); await settled();
  const after = (await read()).cols[0].at;
  ok(Math.hypot(after[0] - before[0], after[1] - before[1]) > 9 && Math.hypot(after[0] - before[0], after[1] - before[1]) < 11, 'one press nudges the picked column 10 mm', JSON.stringify([before, after]));
  await undo();
  // plan Move as before
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(900);
  await tool('select'); await pick([colKey]); await page.mouse.move(5, 5); await startTool('move');
  await page.evaluate(() => window.bimcraftPlan.view.fit?.()); await page.waitForTimeout(300);
  await planClick(1000, 1000); await planClick(5000, 1000);
  const moved = (await read()).cols[0].at;
  ok(near(moved[0], before[0] + 4000, 2) && near(moved[1], before[1], 2), 'Move by two plan clicks works as before', JSON.stringify([before, moved]));
  await undo();
  const limited = problems.filter((x) => /status of 429/.test(x)).length, errors = problems.filter((x) => !/status of 429/.test(x));
  console.log('  429 lines set aside: ' + limited);
  ok(!errors.length, 'no console or page errors', errors.slice(0, 5).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
}
await browser.close();
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
