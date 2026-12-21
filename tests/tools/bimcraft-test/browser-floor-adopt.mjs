#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-floor-adopt.mjs — MW.1097 in the lab: imported flat floors made editable, and the line offered when such a file opens.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1097 --lab --timeout 600 -- tools/bimcraft-test/browser-floor-adopt.mjs --shots tmp/shots
 * Headless, real clicks and drags, with floor-adopt-fixture.mjs (our own file: not files of other programs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
import { floorFixture, GUID } from './floor-adopt-fixture.mjs';

const BASE = 'https://getcadcraft.com';
const E = '/assets/apps/bimcraft/dev/';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
const LIMITED = /\/api\/(library\/connect-auto|account\/library-session)$/;
page.on('console', (m) => { if (m.type() === 'error' && !(/status of 429/.test(m.text()) && LIMITED.test(m.location().url))) problems.push('console: ' + m.text() + ' ' + m.location().url); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const status = () => page.textContent('[data-status]');
const settled = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 }); await page.waitForTimeout(700); };
const opened = (name) => page.waitForFunction((n) => (document.querySelector('[data-status]')?.textContent || '').startsWith('Opened ' + n), name, { timeout: 180000 });
const bytes = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftRes.api.ed().save()));
/** Volume (mm3) and bounds of an element, from the triangles the viewer draws, read in the page. */
const measure = (no) => page.evaluate(async ([g, e]) => {
  const U = await import(e + 'ifc-util.js'), M = await import(e + 'model-write.js'), ed = window.bimcraftRes.api.ed();
  const w = new M.ModelWriter(ed.W, ed.api, ed.mid), t = U.productTriangles(ed.api, ed.mid, w.productByGuid(g), w.unitMm), P = t.positions, I = t.indices;
  const p3 = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], lo = [1e12, 1e12, 1e12], hi = [-1e12, -1e12, -1e12];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  let v = 0; const n = I ? I.length : P.length / 3;
  for (let k = 0; k < n; k += 3) { const [a, b, c] = I ? [p3(I[k]), p3(I[k + 1]), p3(I[k + 2])] : [p3(k), p3(k + 1), p3(k + 2)]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return { vol: Math.abs(v / 6), box: [...lo, ...hi] };
}, [GUID(no), E]);
const same = (a, b) => Math.abs(a.vol - b.vol) <= Math.max(1, a.vol * 1e-6) && a.box.every((x, i) => Math.abs(x - b.box[i]) <= 1);
const drawn = () => page.evaluate(async (e) => {
  const F = await import(e + 'model-floors.js'), M = await import(e + 'model-write.js'), ed = window.bimcraftRes.api.ed();
  return F.readDrawnFloors(new M.ModelWriter(ed.W, ed.api, ed.mid)).map((f) => ({ guid: f.guid, points: f.points.map((p) => p.map((v) => Math.round(v * 10) / 10)), thickness: f.thickness, offset: f.offset, holes: f.openings.length }));
}, E);
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); await page.waitForTimeout(700); };
async function drag(from, to) {
  const [ax, ay] = await at(...from), [bx, by] = await at(...to);
  await page.mouse.move(ax, ay); await page.mouse.down();
  await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 }); await page.mouse.move(bx, by, { steps: 6 });
  await page.mouse.up(); await settled();
}
const start = async (name, text, { setting = null } = {}) => {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  if (setting !== null) await page.evaluate((v) => localStorage.setItem('bimcraft.settings', JSON.stringify({ offerAdopt: v })), setting);
  await page.evaluate((v) => { if (v === null) localStorage.removeItem('bimcraft.settings'); }, setting);
  if (setting !== null) { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 }); }
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/x-step', buffer: Buffer.from(text) });
  await opened(name);
};
const source = floorFixture();
const TAKEN = [51, 52, 54, 55], LEFT = [61, 62, 63, 65, 66, 67, 69, 70];

const t0 = Date.now();
try {
  console.log('== 1. the file opens: the line offers the walls and floors');
  await start('floors.ifc', source);
  console.log('  (' + await machine(page) + ')');
  await page.waitForSelector('[data-rcpt]:not([hidden])', { timeout: 30000 });
  await page.waitForSelector('[data-adopt-offer]', { timeout: 60000 });
  const line = await page.textContent('[data-adopt-offer]');
  ok(/2 walls and 4 floors of this file can be made editable/.test(line), 'the line says 2 walls and 4 floors', line);
  const clear = await page.evaluate(() => { const a = document.querySelector('[data-rcpt]').getBoundingClientRect(), b = document.querySelector('[data-adopt-offer]').getBoundingClientRect(); return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top; });
  ok(clear, 'the line does not cover the opening receipt');
  ok(await page.evaluate(() => !document.activeElement?.closest?.('[data-adopt-offer]')), 'the line did not take the keyboard');
  await shot('mw1097-1-offer');
  await page.click('[data-rcpt-close]');
  const before = Object.fromEntries(await Promise.all([...TAKEN, 61, 62].map(async (n) => [n, await measure(n)])));
  ok((await drawn()).length === 0, 'no slab is a floor of ours yet');

  console.log('== 2. Make editable on the line');
  await page.click('[data-adopt-offer-run]');
  await settled();
  ok(/Made editable: 2 walls and 4 floors\. Left as they were: 9\./.test(await status()), 'status: 2 walls and 4 floors made editable, 9 left', await status());
  ok(await page.locator('[data-adopt-offer]').count() === 0, 'the line is gone');
  const why = await page.$$eval('[data-adopt-why]', (l) => l.map((x) => x.getAttribute('data-adopt-why') + ' | ' + x.textContent));
  ok(why.some((x) => /^sloped \|.*not flat/.test(x)) && why.some((x) => /^curved \|.*curved/.test(x)) && why.length === 9, 'the sloped slab and the one with an arc edge are listed with their reasons', why);
  await shot('mw1097-2-converted');
  let fl = await drawn();
  ok(fl.length === 4 && fl.find((f) => f.guid === GUID(52))?.holes === 1 && fl.find((f) => f.guid === GUID(54))?.holes === 1, 'four floors; the L-shaped one and the one with a void keep their hole', fl);
  const now = Object.fromEntries(await Promise.all([...TAKEN, 61, 62].map(async (n) => [n, await measure(n)])));
  ok([...TAKEN, 61, 62].every((n) => same(now[n], before[n])), 'every slab is the same solid as before within 1 mm (volume and bounds)', [now[52], before[52]]);
  await page.click('[data-adopt-close]');

  console.log('== 3. one Undo, Redo');
  await page.click('[data-toolbar] [data-act="undo"]');
  await settled();
  const back = Object.fromEntries(await Promise.all([...TAKEN].map(async (n) => [n, await measure(n)])));
  ok((await drawn()).length === 0 && TAKEN.every((n) => same(back[n], before[n])), 'one Undo: no floor of ours, every slab as it opened');
  await page.click('[data-toolbar] [data-act="redo"]');
  await settled();
  ok((await drawn()).length === 4, 'Redo: four floors');

  console.log('== 4. the L-shaped floor: Properties, grips, a corner dragged 500 mm');
  await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 });
  await settled();
  await page.click('[data-mtool="select"]');
  await page.evaluate(() => window.bimcraftPlan.view.fitPage({ x0: 12000, y0: -2000, x1: 22500, y1: 8000 }));
  await page.waitForTimeout(400);
  await planClick(15000, 2500);
  await page.waitForTimeout(500);
  console.log('  (debug) ' + JSON.stringify(await page.evaluate(() => ({ floors: window.bimcraftFloors.state.floors.map((f) => [f.guid.slice(-3), f.storey]), level: window.bimcraftPlan.state.level, sel: window.bimcraftPlan.state.selected || null, hook: typeof window.bimcraftFloorGrips }))));
  const sel = await page.evaluate(() => window.bimcraftFloorGrips?.gripsOf?.().map((g) => g.kind) || []);
  ok(sel.filter((k) => k === 'corner').length === 6, 'the picked floor shows a grip at each of its six corners', sel);
  const props = await page.evaluate(() => document.body.innerText);
  ok(/250/.test(props) && !(await page.locator('[data-adopt-block]').count()), 'Properties shows it as a floor (thickness 250) and no longer offers Make editable');
  await shot('mw1097-3-grips');
  const L0 = (await drawn()).find((f) => f.guid === GUID(52));
  await drag([20000, 6000], [20500, 6000]);
  const L1 = (await drawn()).find((f) => f.guid === GUID(52));
  ok(L1.points.some((p) => Math.abs(p[0] - 20500) <= 1 && Math.abs(p[1] - 6000) <= 1) && L1.holes === 1 && L1.points.length === L0.points.length, 'one corner dragged 500 mm: the floor follows, the hole is still there', L1.points);
  await shot('mw1097-4-dragged');
  await page.click('[data-toolbar] [data-act="undo"]');
  await settled();
  ok(JSON.stringify((await drawn()).find((f) => f.guid === GUID(52)).points) === JSON.stringify(L0.points), 'Undo puts the corner back');

  console.log('== 5. save, open again: floors of ours, no offer');
  const saved = await bytes();
  ok((saved.match(/'CadCraft_DrawnFloor'/g) || []).length === 4 && [51, 52, 54, 55].every((n) => saved.includes("'" + GUID(n) + "'")) && saved.includes("'Maker_Data'") && saved.includes("'S-L'"), 'saved IFC: four floors of ours, with their GlobalIds, names and property sets');
  await start('floors-saved.ifc', saved);
  await page.waitForTimeout(6000);
  ok(await page.locator('[data-adopt-offer]').count() === 0 && await page.evaluate(() => window.bimcraftAdopt.offerState() === null), 'a file BimCraft saved: no offer');
  ok((await drawn()).length === 4, 'the converted floors are floors of ours after opening again');

  console.log('== 6. the setting turned off');
  await start('floors-off.ifc', source, { setting: false });
  await page.waitForTimeout(6000);
  ok(await page.locator('[data-adopt-offer]').count() === 0, 'the file opens with no offer');
  ok(await page.locator('input[name="bcOfferAdopt"]').count() === 1, 'the setting is in Settings');
  if (await page.locator('[data-rcpt-close]:visible').count()) await page.click('[data-rcpt-close]');
  if (await page.locator('button:has-text("Not now"):visible').count()) await page.click('button:has-text("Not now")');
  await page.evaluate((g) => window.bimcraftAdopt.pick(g), GUID(51));   // an element that is not ours is not on the plan: picked in the model, as the list of what was left does
  await page.waitForSelector('[data-adopt-block]', { timeout: 15000 });
  ok(/floor is a fixed shape/.test(await page.textContent('[data-adopt-block]')), 'Properties says the picked floor is a fixed shape', await page.textContent('[data-adopt-block]'));
  await page.click('[data-adopt="picked"]');
  await settled();
  fl = await drawn();
  ok(fl.length === 1 && fl[0].guid === GUID(51) && /Made editable: 0 walls and 1 floors\./.test(await status()), 'Make editable in Properties still works: the rectangle floor', [fl.length, await status()]);

  ok(!problems.length, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('zz-error');
  try { console.log('  (debug) ' + JSON.stringify(await page.evaluate(() => ({ hook: Object.keys(window.bimcraftAdopt || {}), offer: window.bimcraftAdopt?.offerState?.(), ls: localStorage.getItem('bimcraft.settings') })))); } catch (x) { /* none */ }
  if (problems.length) console.log('  console: ' + problems.slice(0, 6).join('\n  '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fail ? 1 : 0);
