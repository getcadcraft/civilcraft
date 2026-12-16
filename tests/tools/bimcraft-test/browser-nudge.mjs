#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-nudge.mjs — the arrow keys nudge the selection (MW.651) in /lab/bimcraft, on the sample house, with real keys.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-nudge.mjs     (or: node … here)
 * Fails on any console error.
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import fs from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const t0 = Date.now();
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (n) => { fs.mkdirSync('tmp/nudge', { recursive: true }); await page.screenshot({ path: 'tmp/nudge/' + n + '.png' }); };

await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 120000 });
await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.nudge'); });
await page.reload({ waitUntil: 'load', timeout: 120000 });
const opened = async () => {
  await page.waitForTimeout(2000);
  await page.click('[data-empty] [data-sample-open]', { timeout: 60000 });
  return page.waitForFunction(() => window.bimcraftViews?.state && /Opened sample/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 }).then(() => true, () => false);
};
if (!(await opened().catch(() => false))) {
  console.log('  the sample did not open; ' + problems.join(' | ').slice(0, 600));
  await page.waitForTimeout(60000);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  if (!(await opened())) { await shot('no-open'); console.log('  no open twice; ' + problems.join(' | ').slice(0, 900)); process.exit(1); }
  problems.length = 0;
}
await page.waitForTimeout(2000);
console.log('status after open: ' + await page.textContent('[data-status]'));
// show the ground floor's plan (the browser list fills a moment after the model opens)
for (let i = 0; i < 30 && !(await page.evaluate(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length)); i++) {
  if (!(await page.evaluate(() => window.bimcraftPlan?.state?.on))) await page.getByRole('button', { name: 'Split', exact: true }).first().click({ timeout: 4000 }).catch((e) => console.log('  Split: ' + e.message.split('\n')[0]));
  await page.waitForTimeout(2000);
}
if (!(await page.evaluate(() => window.bimcraftPlan?.state?.data?.walls?.length))) { await shot('no-plan'); console.log('no plan: ' + await page.textContent('[data-status]')); process.exit(1); }
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
await settled();
// the level with the most walls
const ground = await page.evaluate(() => { const S = window.bimcraftPlan.state, n = (l) => S.data.walls.filter((w) => w.storey === l.id).length; return [...S.data.levels].sort((a, b) => n(b) - n(a))[0]; });
if (await page.evaluate((id) => window.bimcraftPlan.state.level !== id, ground.id)) {
  await page.evaluate((g) => document.querySelector('[data-pb-plan="' + g + '"]')?.click(), ground.guid);
  await page.waitForFunction((id) => window.bimcraftPlan.state.level === id, ground.id, { timeout: 30000 });
  await settled(); await page.waitForTimeout(1000);
}
const status = () => page.textContent('[data-status]');
const at = (p) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, p);
const wall = (guid) => page.evaluate((g) => { const w = window.bimcraftPlan.state.data.walls.find((x) => x.guid === g); return w && { a: w.a, b: w.b, id: w.id, guid: w.guid }; }, guid);
/** A straight wall of the shown level, clicked on the plan away from its doors and windows. */
/** want: 'up' = a wall running up the screen (Right moves it), 'across' = one running across. */
async function pickWall(want = 'up') {
  const list = await page.evaluate((want) => { const S = window.bimcraftPlan.state, T = window.bimcraftPlan.view.turn * Math.PI / 180; const upright = (w) => { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1]; return Math.abs(dx * Math.sin(T) + dy * Math.cos(T)) > Math.abs(dx * Math.cos(T) - dy * Math.sin(T)); }; return S.data.walls.filter((w) => w.storey === S.level && !w.bulge && (want === 'any' || upright(w) === (want === 'up'))).map((w) => ({ guid: w.guid, a: w.a, b: w.b })).sort((p, q) => Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) - Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1])); }, want);
  for (const w of list) for (const f of [0.08, 0.92, 0.5, 0.3, 0.7]) {
    const [x, y] = await at([w.a[0] + (w.b[0] - w.a[0]) * f, w.a[1] + (w.b[1] - w.a[1]) * f]);
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    const got = await page.evaluate(() => window.bimcraftModify.selected().map((e) => e.guid));
    if (got.length === 1 && got[0] === w.guid) return w;
  }
  await shot('pick-failed');
  console.log('  debug ' + JSON.stringify(await page.evaluate(([x, y]) => { const S = window.bimcraftPlan.state, pv = window.bimcraftPlan.view; return { on: S.on, layout: S.layout, tool: S.tool, level: S.level, walls: S.data.walls.filter((w) => w.storey === S.level).length, w: pv.w, at: document.elementFromPoint(x, y)?.outerHTML.slice(0, 160), sel: window.bimcraftModify.selected().map((e) => e.kind) }; }, list.length ? await at(list[0].a) : [700, 450])));
  process.exit(1);
}
const shift = (w, o) => [w.a[0] - o.a[0], w.a[1] - o.a[1]];
/** How far the wall moved, in page (screen) axes and in the plan. */
const pageShift = async (w, o) => { const T = await page.evaluate(() => window.bimcraftPlan.view.turn), r = T * Math.PI / 180, d = shift(w, o); return [d[0] * Math.cos(r) - d[1] * Math.sin(r), d[0] * Math.sin(r) + d[1] * Math.cos(r)]; };
const press = async (key, times = 1) => { for (let i = 0; i < times; i++) { await page.keyboard.press(key); await page.waitForTimeout(120); } await page.waitForTimeout(300); await settled(); await page.waitForTimeout(500); };
const undo = async () => { await page.keyboard.press('Control+z'); await page.waitForTimeout(800); await settled(); await page.waitForTimeout(500); };
const changes = () => page.textContent('[data-changes]').catch(() => '');

// ---- 1: five presses, 50 mm, one undo
const w0 = await pickWall();
ok(!!w0, '1: a wall of the sample house picked on the plan');
await page.waitForTimeout(900);
await press('ArrowRight', 5);
let w = await wall(w0.guid), d = shift(w, w0);
console.log('  wall ' + JSON.stringify(w0.a) + ' → ' + JSON.stringify(w0.b) + ', moved ' + JSON.stringify(d) + '; status: ' + await status());
ok(near(d[0], 50) && near(d[1], 0), '1: Right x5 moved it 50 mm', JSON.stringify(d));
await shot('1-nudged');
await undo();
w = await wall(w0.guid);
ok(near(w.a[0], w0.a[0]) && near(w.a[1], w0.a[1]) && near(w.b[0], w0.b[0]) && near(w.b[1], w0.b[1]), '1: one Undo puts it back', JSON.stringify(shift(w, w0)));

// ---- a joined wall pushed along its own line: nothing changes, and it says so
const w5 = await pickWall('across');
await press('ArrowRight');
d = shift(await wall(w5.guid), w5);
ok(near(d[0], 0) && near(d[1], 0) && /only square to itself/.test(await status()), 'along a joined wall: said, not moved', await status());

// ---- 2: Shift = 100 mm; a turned plan
await page.waitForTimeout(900);
await press('Shift+ArrowUp');
d = shift(await wall(w5.guid), w5);
ok(near(d[0], 0) && near(d[1], 100), '2: Shift+Up moved it 100 mm', JSON.stringify(d));
await undo();
const lv = await page.evaluate(() => { const S = window.bimcraftPlan.state; return S.data.levels.find((l) => l.id === S.level).guid; });
await page.evaluate((g) => window.bimcraftViews.api.openRange(g), lv);
await page.selectOption('[data-pv-turn]', 'angle');
await page.fill('[data-pv-turn-deg]', '30');
await page.click('[data-pv-ok]');
await page.waitForFunction(() => Math.abs(window.bimcraftPlan.view.turn - 30) < 1e-9, null, { timeout: 30000 });
await settled(); await page.waitForTimeout(1200);
const w1 = await pickWall('any');
ok(!!w1, '2: a wall picked on the plan turned 30 degrees');
await page.waitForTimeout(900);
const before = await wall(w1.guid);
await press('ArrowRight', 5);
w = await wall(w1.guid);
const q = await pageShift(w, before);
console.log('  on screen it moved ' + q.map((v) => v.toFixed(3)).join(', ') + ' mm; plan ' + shift(w, before).map((v) => v.toFixed(3)).join(', '));
// joined walls move square to themselves: on a turned plan the wall takes the part of the 50 mm square to its line
const L = Math.hypot(before.b[0] - before.a[0], before.b[1] - before.a[1]), n = [-(before.b[1] - before.a[1]) / L, (before.b[0] - before.a[0]) / L];
const asked = [50 * Math.cos(Math.PI / 6), -50 * Math.sin(Math.PI / 6)], got = shift(w, before);
const square = (asked[0] * n[0] + asked[1] * n[1]);
ok(near(got[0] * n[0] + got[1] * n[1], square, 0.05), '2: Right x5 on the turned plan moves along the screen (square part of a joined wall)', JSON.stringify({ got, asked }));
await shot('2-turned');
await undo();
// back to the plan as modeled
await page.evaluate((g) => window.bimcraftViews.api.openRange(g), lv);
await page.selectOption('[data-pv-turn]', '');
await page.click('[data-pv-ok]');
await settled(); await page.waitForTimeout(1200);

// ---- 3: 3D arrows along the ground; a focused Properties box keeps its arrows
const w2 = await pickWall();

ok(!!w2, '3: a wall picked');
await page.evaluate(() => { window.bimcraftPlan.state.layout = 'split'; });
const b3 = await wall(w2.guid);
await page.evaluate(() => window.bimcraftPlan.refresh(true));
const canvas3d = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].filter((x) => x !== window.bimcraftPlan.view.canvas && x.getBoundingClientRect().width > 200)[0]; if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + 12, r.top + r.height - 12]; });
ok(!!canvas3d, '3: the 3D view is shown', JSON.stringify(canvas3d));
if (canvas3d) {
  await page.mouse.click(...canvas3d);   // an empty corner: the 3D view takes the arrows
  await page.evaluate((id) => window.bimcraftVis.pick([id]), b3.id);
  await page.waitForTimeout(900);
  const view = await page.evaluate(() => window.bimcraftNudge.view());
  ok(view === '3d', '3: the arrows now mean the 3D view', view);
  await press('ArrowUp', 3);
  const up3 = shift(await wall(w2.guid), b3);
  if (Math.hypot(...up3) < 1) await press('ArrowRight', 3);
  const d3 = shift(await wall(w2.guid), b3);
  ok(near(Math.hypot(d3[0], d3[1]), 30) && (near(d3[0], 0) || near(d3[1], 0)), '3: in 3D the wall moved 30 mm along a ground axis', JSON.stringify(d3) + ' ' + await status());
  await shot('3-3d');
  await undo();
  await page.evaluate((id) => window.bimcraftVis.pick([id]), b3.id);
  await page.waitForTimeout(600);
}
await page.evaluate(() => { for (const i of document.querySelectorAll('[data-props] input')) if ((i.type === 'text' || !i.getAttribute('type')) && i.value && i.offsetParent) { i.setAttribute('data-nudge-box', ''); break; } });
const box = page.locator('[data-nudge-box]');
if (await box.count()) {
  await box.click();
  const pre = await wall(w2.guid), caret = () => page.evaluate(() => document.activeElement.selectionStart);
  await page.keyboard.press('End'); const c0 = await caret();
  await page.keyboard.press('ArrowLeft'); const c1 = await caret();
  await page.waitForTimeout(800);
  const post = await wall(w2.guid);
  ok(c1 === c0 - 1 && near(post.a[0], pre.a[0]) && near(post.a[1], pre.a[1]), '3: in a Properties box the arrow moves the caret only', c0 + ' → ' + c1);
  await page.evaluate(() => document.activeElement.blur());
} else ok(false, '3: a text box in Properties', 'none found');

// ---- 4: a pinned element is named and stays
const w3 = await pickWall();
await page.evaluate(() => window.bimcraftModify.pinPicked(true));
await page.waitForTimeout(800); await settled(); await page.waitForTimeout(800);
const b4 = await wall(w3.guid);
await page.evaluate((id) => window.bimcraftVis.pick([id]), b4.id);
console.log('  before the press: ' + JSON.stringify(await page.evaluate(() => ({ sel: window.bimcraftModify.selected().map((e) => e.kind), active: document.activeElement?.outerHTML.slice(0, 120), view: window.bimcraftNudge.view(), tool: window.bimcraftPlan.state.tool }))) + ' ' + await status());
await press('ArrowRight', 2);
w = await wall(w3.guid);
ok(near(w.a[0], b4.a[0]) && near(w.a[1], b4.a[1]), '4: the pinned wall stayed', JSON.stringify(shift(w, b4)));
ok(/Pinned, not moved: .*(wall|Wall)/i.test(await status()), '4: the status line names it', await status());
await shot('4-pinned');

// ---- Settings: the step
await page.evaluate(() => { const i = document.querySelector('[data-nudge-step]'); i.value = '25 mm'; i.dispatchEvent(new Event('change', { bubbles: true })); });
ok(await page.evaluate(() => window.bimcraftNudge.step() === 25 && JSON.parse(localStorage.getItem('bimcraft.nudge')).step === 25 && !!document.querySelector('[data-app-settings] [data-nudge-settings]')), 'Settings: the step is kept');
await page.evaluate(() => localStorage.removeItem('bimcraft.nudge'));

console.log(await machine(page));
ok(!problems.filter((p) => !/status of 429/.test(p)).length, 'no console errors', problems.filter((p) => !/status of 429/.test(p)).slice(0, 5).join(' | '));
console.log(pass + ' passed, ' + fail + ' failed; ' + Math.round((Date.now() - t0) / 1000) + ' s');
await browser.close();
process.exit(fail ? 1 : 0);
