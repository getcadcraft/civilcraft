#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wall-stack.mjs — MW.823: stacked walls on /lab/bimcraft (the brief's six checks).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw823 --lab --timeout 900 -- tools/bimcraft-test/browser-wall-stack.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.resolve('tmp/mw823');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(45000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const status = () => page.textContent('[data-status]');
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const move = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const planClick = async (x, y) => { await move(x, y); const [px, py] = await at(x, y); await page.mouse.click(px, py); };
const settled = async () => { await page.waitForTimeout(400); await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 }); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a.map(Math.round), b: w.b.map(Math.round), t: Math.round(w.t), h: Math.round(w.height), base: Math.round(w.baseOffset), type: w.typeKey, k: w.stack?.k ?? null, id: w.stack?.id || null })).sort((p, q) => (p.k ?? 9) - (q.k ?? 9) || p.a[0] - q.a[0]));
const openings = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ wall: o.wallGuid, sill: Math.round(o.sill), height: Math.round(o.height), kind: o.kind })));
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); };
const face = (w) => w.a[1] + w.t / 2;

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.addInitScript(() => { delete window.showSaveFilePicker; });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Stack test');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1500);
  await page.click('[data-mtool="wall"]');

  console.log('== 1. make a stack type and draw 6 m');
  ok(await page.locator('[data-model-wallstack]').isVisible(), 'the Wall row has the Stacked wall list');
  await page.selectOption('[data-model-wallstack]', '+');
  await page.waitForSelector('dialog[data-stack-dialog][open]');
  await page.fill('[data-stack-name]', 'Thick base');
  await page.selectOption('[data-stack-align]', 'exterior');
  await page.selectOption('[data-stack-type="0"]', 'ext-300');
  await page.fill('[data-stack-height="0"]', '900');
  await page.selectOption('[data-stack-type="1"]', 'concrete-200');
  await shot('1-dialog');
  await page.click('[data-stack-save]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-stack-dialog]'));
  await settled();
  ok(await page.evaluate(() => document.querySelector('[data-model-wallstack]').selectedOptions[0].textContent) === 'Stack: Thick base', 'saved and chosen: ' + await status());
  await planClick(0, 0);
  await planClick(6000, 0);
  await settled();
  await page.keyboard.press('Escape');
  let W = await walls();
  ok(W.length === 2 && W[0].t === 300 && W[0].h === 900 && W[1].t === 200 && W[1].base === 900 && W[1].h === 2100, 'two walls one above the other: ' + JSON.stringify(W.map((w) => [w.t, w.base, w.h])));
  ok(W.length === 2 && face(W[0]) === face(W[1]), 'outside faces flush: ' + W.map(face).join(' / '));
  await shot('1-drawn');

  console.log('== 2. drag an end; delete');
  await page.click('[data-mtool="select"]');
  await planClick(3000, -100);
  await page.waitForTimeout(600);
  const props = await page.locator('[data-mp-stack]').count();
  ok(props === 1, 'Properties shows the stacked wall block: ' + (props ? (await page.textContent('[data-mp-stack] p')) : 'none'));
  await shot('2-picked');
  W = await walls();
  { const [x0, y0] = await at(W[0].b[0], W[0].b[1]); const [x1, y1] = await at(7000, W[0].b[1]); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); }
  await settled();
  W = await walls();
  ok(W.length === 2 && W.every((w) => Math.abs(w.b[0] - 7000) < 60), 'drag one end: both follow: ' + W.map((w) => w.b[0]).join(' / '));
  await undo();
  W = await walls();
  ok(W.every((w) => w.b[0] === 6000), 'one Undo');
  await page.evaluate(() => document.activeElement?.blur());
  await planClick(3000, -100);
  await page.waitForTimeout(400);
  await page.keyboard.press('Delete');
  await settled();
  ok((await walls()).length === 0, 'Delete: both go');
  await undo();
  ok((await walls()).length === 2, 'one Undo brings both back');

  console.log('== 3. base step 1200 in the type');
  await page.click('[data-mtool="wall"]');
  const editType = async (h) => {
    const id = await page.evaluate(() => window.bimcraftWallStack.types()[0].id);
    await page.evaluate((id) => window.bimcraftWallStack.edit(id), id);
    await page.waitForSelector('dialog[data-stack-dialog][open]');
    await page.fill('[data-stack-height="0"]', h);
    await page.click('[data-stack-save]');
    await page.waitForFunction(() => !document.querySelector('dialog[data-stack-dialog]'));
    await settled();
  };
  await editType('1200');
  W = await walls();
  ok(W[0].h === 1200 && W[1].base === 1200 && W[1].h === 1800, 'the placed stack updated: ' + JSON.stringify(W.map((w) => [w.base, w.h])));
  await editType('900');

  console.log('== 4. a window in the upper step; a door across the joint');
  await page.keyboard.press('Escape');
  await page.click('[data-mtool="window"]');
  await planClick(2000, 0);
  await settled();
  let O = await openings();
  ok(O.length === 0 && /cannot cross the joint/.test(await status()), 'the default window (sill 813, under the 900 joint) is refused: ' + await status());
  await page.locator('[data-model-osill]').first().fill('1200 mm');
  await page.keyboard.press('Tab');
  await planClick(2000, 0);
  await settled();
  O = await openings();
  W = await walls();
  ok(O.length === 1 && O[0].wall === W[1].guid && O[0].sill >= 900, 'the window is in the upper step, sill measured from the level: ' + JSON.stringify(O) + ' ' + await status());
  await page.click('[data-mtool="door"]');
  await planClick(4500, 0);
  await settled();
  O = await openings();
  const said = await status();
  ok(O.length === 1 && /cannot cross the joint/.test(said), 'a door across the joint is refused: ' + said);
  await shot('4-refused');

  console.log('== 5. join a second stack to the end');
  await page.click('[data-mtool="wall"]');
  await planClick(6000, 0);
  await planClick(6000, 4000);
  await settled();
  await page.keyboard.press('Escape');
  W = await walls();
  const near = (p, q) => Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
  const meets = (k) => { const l = W.filter((w) => w.k === k); return l.length === 2 && [l[0].a, l[0].b].some((p) => [l[1].a, l[1].b].some((q) => near(p, q))); };
  ok(W.length === 4 && meets(0) && meets(1), 'step meets step at the corner: ' + JSON.stringify(W.map((w) => [w.k, w.a, w.b])));
  await shot('5-corner');

  console.log('== 6. save IFC and reopen');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tbfile="save"]')]);
  const saved = path.join(os.tmpdir(), 'mw823-stack.ifc');
  await dl.saveAs(saved);
  const text = fs.readFileSync(saved, 'utf8');
  ok((text.match(/IFCWALL\(/g) || []).length === 4 && /CadCraft_WallStackTypes/.test(text) && /CadCraft_WallStack'/.test(text), 'the file holds four ordinary walls and our two property sets');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', saved);
  // a reopened file shows in 3D first: wait until it is read, then turn editing on
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="select"]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length === 4, null, { timeout: 60000 });
  await settled();
  W = await walls();
  ok(W.length === 4 && W.every((w) => w.id), 'reopened: four walls, still two stacks');
  const types = new Set(W.map((w) => w.type));
  ok(types.has('ext-300') && types.has('concrete-200'), 'each wall keeps its own type (quantities per wall type): ' + [...types].join(', '));
  await planClick(3000, -100);
  await page.waitForTimeout(500);
  await page.keyboard.press('Delete');
  await settled();
  ok((await walls()).length === 2, 'and still act as a stack: Delete takes both steps');
  await undo();
  await planClick(3000, -100);
  await page.waitForTimeout(500);
  await page.click('[data-mp-unstack]');
  await settled();
  W = await walls();
  ok(W.length === 4 && W.filter((w) => w.id).length === 2, 'Unstack leaves plain walls');
  await shot('6-reopened');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  try { await shot('fail'); console.log('  status: ' + await status()); } catch (x) { /* gone */ }
} finally {
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 4).join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
