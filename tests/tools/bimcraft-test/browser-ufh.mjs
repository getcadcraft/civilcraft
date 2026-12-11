#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ufh.mjs — FX.889 in the real /lab/bimcraft page: underfloor heating loops from a wall manifold. Walls, doors and the manifold are
 * made through the model's own ops; the loops from the manifold's Properties; then pick, schedule, 3D, undo / redo, remove, a drawn outline.
 * Run as root (minted test session):  nice timeout 600 node tools/bimcraft-test/browser-ufh.mjs [--shots dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, counter, BASE, REPO } from '../pointcloud-engine/browser-common.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(REPO, 'tmp/shots/ufh'));
fs.mkdirSync(SHOTS, { recursive: true });

const t = counter(), ok = t.ok, problems = [];
const L = await launch('ufh');
const ctx = await L.browser.newContext({ viewport: { width: 1600, height: 950 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: L.sess.name, value: L.sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const status = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 90000 });
const statusText = () => page.textContent('[data-status]');
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const screenOf = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await screenOf(x, y); await page.mouse.click(px, py); };
const loops = () => page.evaluate(() => window.bimcraftUfh.state.loops.map((l) => ({ id: l.id, outlet: l.outlet, room: l.roomName, length: l.length, covered: l.covered, path: l.path.map((p) => [p[0], p[1]]) })));
const fit = async () => { await page.evaluate(() => window.bimcraftPlan.view.fit?.()); await page.waitForTimeout(400); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.ufh'); });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Underfloor');
  await page.click('[data-new-ok]');
  await status(/^New building Underfloor/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  // the house: 9 x 8 m, a hall across the south with two rooms behind it, each with a door; the manifold on the hall's south wall
  const base = '/assets/apps/bimcraft/dev/';
  const step = async (fn, arg) => { await page.evaluate(fn, arg); await settled(); await page.waitForTimeout(250); };
  await step(async (base) => {
    const OPS = await import(base + 'model-ops.js');
    const A = window.bimcraftMep.api, lv = A.S.data.levels;
    const ring = [[0, 0], [9000, 0], [9000, 8000], [0, 8000]];
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: ring.map((p, i) => ({ a: p, b: ring[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 2700, extSide: 'right' }), { label: 'walls' });
  }, base);
  await step(async (base) => {
    const OPS = await import(base + 'model-ops.js'), A = window.bimcraftMep.api;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 3000], b: [9000, 3000] }, { a: [4500, 3000], b: [4500, 8000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'partitions' });
  }, base);
  for (const offset of [1800, 6300]) await step(async ([base, offset]) => {
    const OPS = await import(base + 'model-ops.js'), A = window.bimcraftMep.api;
    const w = A.S.data.walls.find((x) => Math.abs(x.a[1] - 3000) < 1 && Math.abs(x.b[1] - 3000) < 1);
    A.commit(OPS.placeOpening({ wall: w.guid, typeKey: 'door-single', offset, width: 900, face: 'left' }), { label: 'door' });
  }, [base, offset]);
  const t0 = await page.evaluate(() => window.bimcraftMep.api.S.data.walls[0].t);
  await step(async ([base, t0]) => {
    const EQ = await import(base + 'mep/equipment.js'); await import(base + 'mep/equip-more.js');
    const A = window.bimcraftMep.api;
    A.commit(EQ.placeEquipment({ storey: A.S.data.levels[0].guid, kind: 'manifold', values: { outlets: '2' }, x: 4500, y: t0 / 2, z: 500, tag: 'UFH1' }), { label: 'manifold' });
  }, [base, t0]);
  const layout = async (name) => { await page.getByRole('button', { name, exact: true }).first().click(); await page.waitForTimeout(700); };
  await page.click('text=No thanks').catch(() => {});
  await layout('Plan');
  await fit();

  console.log('== the manifold\'s Properties');
  await planClick(4500, t0 / 2 + 100);
  await page.waitForSelector('[data-mp-ufhgo]', { state: 'attached', timeout: 15000 });
  ok((await page.locator('[data-mp-ufharea]').count()) === 3, 'Underfloor heating offers the 3 rooms of the level');
  const vals = await page.evaluate(() => ['size', 'spacing', 'clear', 'radius', 'max', 'z', 'pattern'].map((k) => document.querySelector('[data-mp-ufh' + k + ']')?.value));
  ok(vals[0] === '16x2' && /200/.test(vals[1]) && /80/.test(vals[3]), 'the defaults are filled in: ' + vals.join(' | '));
  await page.locator('[data-mp-ufhgo]').scrollIntoViewIfNeeded();
  await shot('01-properties');

  console.log('== generate');
  const before = await page.evaluate(() => window.bimcraftMep.api.ed().changes.length);
  const started = Date.now();
  await page.click('[data-mp-ufhgo]');
  await status(/^Underfloor heating loops|No loop|cannot|needs/);
  await settled(); await page.waitForTimeout(600);
  const said = await statusText();
  let ls = await loops();
  ok(/^Underfloor heating loops/.test(said) && ls.length >= 4, `${ls.length} loops in ${((Date.now() - started) / 1000).toFixed(1)} s: ${said}`, said);
  ok((await page.evaluate(() => window.bimcraftMep.api.ed().changes.length)) === before + 1, 'one undo step');
  await page.evaluate(() => window.bimcraftMep.api.host.select([]));
  await fit();
  await shot('02-plan');

  console.log('== pick a loop');
  // a point in the middle of the longest straight piece of the first loop of a back room
  const l = ls.find((x) => x.path.some((p) => p[1] > 4000));
  let seg = null;
  const inner = (m) => Math.min(Math.abs(m[0]), Math.abs(m[0] - 4500), Math.abs(m[0] - 9000)) > 700 && m[1] > 3600 && m[1] < 7400;
  for (let i = 1; i < l.path.length; i++) { const a = l.path[i - 1], b = l.path[i], n = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3]; if (inner(m) && (!seg || n > seg.n)) seg = { n, m }; }
  await planClick(seg.m[0], seg.m[1]);
  await page.waitForSelector('[data-mp-ufhllength]', { state: 'attached', timeout: 15000 }).catch(() => {});
  const props = await page.evaluate(() => [...document.querySelectorAll('[data-mp-ufhoutlet], [data-mp-ufhroom], [data-mp-ufhlarea], [data-mp-ufhlspacing], [data-mp-ufhlsize], [data-mp-ufhllength], [data-mp-ufhlcovered]')].map((e) => e.textContent));
  ok(props.length === 7 && /UFH1/.test(props[0]), 'a click on the pipe picks the whole loop: ' + props.join(' | '), props);
  await shot('03-loop');

  console.log('== schedule and Check connections');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'ufh'; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(500);
  const sched = await page.evaluate(() => document.querySelector('[data-msched]')?.innerText || '');
  ok(/UFH1/.test(sched) && /Loop length/i.test(sched) && /m²/.test(sched), 'Schedules › Underfloor heating loops lists them', sched.slice(0, 300));
  await page.locator('[data-msched-sec]').getByText('Schedules', { exact: true }).click().catch(() => {});
  await page.waitForTimeout(600);
  await page.locator('[data-msched]').scrollIntoViewIfNeeded().catch(() => {});
  await page.locator('[data-msched-sec]').screenshot({ path: path.join(SHOTS, '04-schedule.png') }).catch((e) => console.log('  --   no picture of the schedule: ' + e.message.split('\n')[0]));
  await page.evaluate(() => { const b = document.querySelector('[data-mep-check]'); const d = b.closest('details'); if (d) d.open = true; });
  await page.click('[data-mep-check]');
  await page.waitForSelector('[data-mep-issues]:not([hidden])', { timeout: 20000 });
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-mep-issue]')].map((b) => b.getAttribute('data-mep-issue')));
  ok(!issues.includes('ufh-loose') && !issues.includes('size') && !issues.includes('system'), 'Check connections: no loose loop, no size or system mismatch', issues);
  await page.click('[data-mep-issues-close]').catch(() => {});

  console.log('== 3D');
  const keys = await page.evaluate(() => window.bimcraftUfh.state.loops.map((x) => window.bimcraftUfh.api.kb() + x.id));
  await page.waitForFunction((ks) => ks.every((k) => window.bimcraftMep.api.host.viewer()?.allKeys?.().has(k)), keys, { timeout: 60000 }).catch(() => {});
  ok(await page.evaluate((ks) => ks.every((k) => window.bimcraftMep.api.host.viewer().allKeys().has(k)), keys), 'every loop is in the 3D view');

  console.log('== undo, redo, remove');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(600);
  ok((await loops()).length === 0, 'one undo takes all the loops away');
  await page.keyboard.press('Control+y'); await settled(); await page.waitForTimeout(600);
  if (!(await loops()).length) { await page.keyboard.press('Control+Shift+Z'); await settled(); await page.waitForTimeout(600); }
  ok((await loops()).length === ls.length, 'redo brings them back');
  await planClick(4500, t0 / 2 + 100);
  await page.waitForSelector('[data-mp-ufhremove]', { state: 'attached', timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-mp-ufhremove]').click());
  await settled(); await page.waitForTimeout(600);
  ok((await loops()).length === 0, 'Remove this manifold\'s loops removes them');

  console.log('== a drawn outline, spiral');
  await planClick(4500, t0 / 2 + 100);
  await page.waitForSelector('[data-mp-ufhdraw]', { state: 'attached', timeout: 15000 });
  for (const cb of await page.$$('[data-mp-ufharea]')) if (await cb.isChecked()) await cb.evaluate((x) => x.click());
  await page.selectOption('[data-mp-ufhpattern]', 'spiral');
  await page.evaluate(() => document.querySelector('[data-mp-ufhdraw]').click());
  await fit();
  for (const [x, y] of [[300, 300], [8700, 300], [8700, 2800], [300, 2800]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-mp-ufhoutline]', { state: 'attached', timeout: 15000 });
  ok(true, 'the outline is listed in the manifold\'s Properties');
  await page.evaluate(() => document.querySelector('[data-mp-ufhgo]').click());
  await status(/^Underfloor heating loops|No loop|cannot|needs|free floor/);
  await settled(); await page.waitForTimeout(600);
  const said2 = await statusText();
  ok((await loops()).length >= 1 && /^Underfloor heating loops/.test(said2), 'loops in the drawn outline: ' + said2, said2);
  await page.evaluate(() => window.bimcraftMep.api.host.select([]));
  await fit();
  await shot('05-outline-spiral');

  console.log('== 3D picture');
  await page.keyboard.press('Control+z'); await settled();
  await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(800);   // the outline's loops, then the removal
  ok((await loops()).length === ls.length, 'undone back to the first loops');
  await layout('3D');
  // from above: the pipes themselves, one loop picked
  await layout('Top');
  await page.evaluate(() => window.bimcraftMep.api.host.select([window.bimcraftUfh.api.kb() + window.bimcraftUfh.state.loops[1].id]));
  await page.waitForTimeout(1500);
  await shot('06-3d');
  ok(!problems.length, 'no console or page errors', problems.slice(0, 6));
} catch (e) {
  ok(false, 'the run finished', e.message);
  await shot('99-failed').catch(() => {});
  console.log(problems.slice(0, 8));
} finally {
  await L.browser.close();
  L.down();
}
console.log(`\n${t.pass} passed, ${t.fail} failed · shots in ${SHOTS}`);
process.exit(t.fail ? 1 : 0);
