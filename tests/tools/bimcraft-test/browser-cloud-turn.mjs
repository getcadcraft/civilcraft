#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cloud-turn.mjs — "which way is up" for point clouds in /lab/bimcraft, and the Point clouds add-on placing a registered scan on a model
 * the 3D view re-centers. Run as root (minted test session, getcadcraft.com mapped to this server):
 *   nice timeout 900 node tools/bimcraft-test/browser-cloud-turn.mjs [--shots dir]
 * The scan is the known two-room building of lib/scanbim/test (floor 0, walls on x = 0 / 8000, y = 0 / 5000), written Y up as XYZ.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, counter, BASE, REPO } from '../pointcloud-engine/browser-common.mjs';
import { makeRoom } from '../../lib/scanbim/test/test.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(REPO, 'tmp/shots/cloud-turn'));
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-turn-'));
const R = makeRoom({ z0: 0, step: 40, sigma: 4, seed: 11 });
const YUPFILE = path.join(TMP, 'rooms-yup.xyz');
{ const L = []; for (let i = 0; i < R.n; i++) L.push((R.x[i] / 1000).toFixed(4) + ' ' + (R.z[i] / 1000).toFixed(4) + ' ' + (-R.y[i] / 1000).toFixed(4) + ' 180 180 180'); fs.writeFileSync(YUPFILE, L.join('\n') + '\n'); }
const IFC = path.join(REPO, 'fixtures/f01/house.ifc');

const t = counter(), ok = t.ok, problems = [];
const L = await launch('cloudturn');
const ctx = await L.browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: L.sess.name, value: L.sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const pclick = async (sel) => { await page.evaluate((q) => document.querySelector(q)?.scrollIntoView({ block: 'center' }), sel); await page.waitForTimeout(100); await page.click(sel, { timeout: 5000 }); };
/** The viewer box the room (metres, model coordinates, Z up) should fill, and how far the view's re-centering moves it. */
const expected = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer;
  const YUP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const Q = mul(mul(v.modelMatrix(0), v.refC), YUP);
  const ap = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const box = (m) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < 8; i++) { const p = ap(m, [i & 1 ? 8 : 0, i & 2 ? 5 : 0, i & 4 ? 2.7 : 0]); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } } return [lo, hi]; };
  return { box: box(Q), unshifted: box(YUP) };
});
const off = (a, b) => Math.max(...[0, 1].flatMap((i) => [0, 1, 2].map((k) => Math.abs(a[i][k] - b[i][k]))));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(async () => { try { const r = await navigator.storage.getDirectory(); await r.removeEntry('cadcraft-clouds', { recursive: true }); } catch { /* none */ } try { Object.keys(localStorage).filter((k) => /scanbim|cc-addons|cloudturn/.test(k)).forEach((k) => localStorage.removeItem(k)); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* */ } });
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  await page.setInputFiles('[data-file]', IFC);
  await page.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 60000 });
  const E = await expected();
  console.log('  info the view re-centers this model by ' + off(E.box, E.unshifted).toFixed(2) + ' m');

  console.log('== the point cloud bar');
  await page.evaluate(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm', text: '' }); });
  await page.setInputFiles('[data-cloud-input]', YUPFILE);
  await page.waitForFunction(() => window.bimcraftCloud?.state?.()?.kept > 0, null, { timeout: 90000 });
  const st = () => page.evaluate(() => window.bimcraftCloud.state());
  let s = await st();
  ok(s.box[1][1] - s.box[0][1] > 4, 'before the turn the Y-up scan lies on its side (' + (s.box[1][1] - s.box[0][1]).toFixed(2) + ' m tall)');
  await shot('01-bar-before');
  await page.selectOption('[data-cloudbar] [data-cloud-up]', 'y');
  s = await st();
  ok(s.turn.up === 'y' && s.place === 'model', 'Up in the file: Y; placed in model coordinates', [s.turn, s.place]);
  ok(off(s.box, E.box) < 0.05, 'the turned scan stands exactly where the building is in the view (worst ' + off(s.box, E.box).toFixed(3) + ' m)', [s.box, E.box]);
  await page.click('[data-cloudbar] [data-cloud-turn="90"]');
  s = await st();
  const sx = s.box[1][0] - s.box[0][0], sz = s.box[1][2] - s.box[0][2];
  ok(s.turn.angle === 90 && Math.abs(s.box[1][1] - s.box[0][1] - 2.7) < 0.1, 'Turn 90° left: still 2.7 m tall, plan ' + sx.toFixed(2) + ' x ' + sz.toFixed(2), s.turn);
  await page.click('[data-cloudbar] [data-cloud-turn="-90"]');
  await page.click('[data-cloudbar] [data-cloud-turn-more] summary');
  await page.fill('[data-cloudbar] [data-cloud-angle]', '12.5'); await page.dispatchEvent('[data-cloudbar] [data-cloud-angle]', 'change');
  ok((await st()).turn.angle === 12.5, 'a typed angle turns it');
  await page.fill('[data-cloudbar] [data-cloud-angle]', '0'); await page.dispatchEvent('[data-cloudbar] [data-cloud-angle]', 'change');
  s = await st();
  ok(off(s.box, E.box) < 0.05, 'back at 0° it is on the building again');
  await shot('02-bar-turned');
  // the cut in the 3D view and picking
  await page.click('[data-cloud-slice="top"]');
  ok((await st()).slice?.axis === 'top', 'the top slice cuts the turned scan');
  await page.waitForTimeout(600);
  await shot('03-bar-slice');
  const hit = await page.evaluate(() => { const c = document.querySelector('[data-canvas]'), r = c.getBoundingClientRect(); for (let y = 0.2; y < 0.9; y += 0.02) for (let x = 0.2; x < 0.85; x += 0.02) { const h = window.bimcraftCloud.snap(r.left + r.width * x, r.top + r.height * y); if (h) return { p: h.point, file: window.bimcraftCloud.toCloud(h.point) }; } return null; });
  ok(hit && hit.file[1] > 0.9 && hit.file[1] < 1.6, 'snapping finds a point of the slice, and its file coordinates are still the file\'s own (height in Y: ' + (hit && hit.file[1].toFixed(2)) + ')', hit);
  await page.click('[data-cloud-slice="off"]');
  // the plan's slice (what Draw snaps to and "Propose walls" reads)
  await page.click('[data-model-toggle]').catch(() => {});
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftScan.api.changed());
  const plan = await page.evaluate(() => { const sl = window.bimcraftScan.state.slice; if (!sl) return null; let on = 0; for (let i = 0; i < sl.n; i++) { const x = sl.xy[2 * i], y = sl.xy[2 * i + 1]; if (Math.min(Math.abs(x), Math.abs(x - 8000), Math.abs(x - 3950), Math.abs(x - 4050), Math.abs(y), Math.abs(y - 5000)) < 25) on++; } return { n: sl.n, share: on / sl.n }; });
  ok(plan && plan.n > 500 && plan.share > 0.9, 'the plan shows the walls from above: ' + (plan && plan.n) + ' slice points, ' + (plan && (plan.share * 100).toFixed(1)) + ' % within 25 mm of the real walls', plan);
  await shot('04-plan-slice');
  await page.evaluate(() => window.bimcraftCloud.remove());

  console.log('== the Point clouds add-on and Scan to BIM');
  for (const id of ['pointcloud', 'scanbim']) {
    await page.evaluate((x) => window.ccAddons.loader.setEnabled(x, true), id);
    await page.waitForFunction((x) => window.ccAddons.list().find((a) => a.id === x)?.state === 'active', id, { timeout: 30000 });
  }
  await page.locator('.bc-rtab', { hasText: 'Point clouds' }).first().click();
  await page.waitForSelector('[data-pc-panel]', { state: 'visible', timeout: 10000 });
  await page.evaluate(() => { localStorage.removeItem('cadcraft.cloudturn'); });
  await page.setInputFiles('[data-pc-file]', YUPFILE);
  await page.waitForSelector('[data-pc-info] table', { timeout: 60000 });
  await pclick('[data-pc-build]');
  await page.waitForFunction(() => window.ccPointCloud.cloud, null, { timeout: 180000 });
  await page.waitForSelector('[data-pcx-turn]', { state: 'visible', timeout: 10000 });
  ok(true, 'the panel has "Which way is up"');
  await page.selectOption('[data-pcx-turn] [data-cloud-up]', 'y');
  await page.waitForTimeout(1500);
  /** Where the add-on draws the cloud: its box through the matrix of the group the tiles hang in. */
  const drawn = () => page.evaluate(() => {
    const x = window.ccPointCloud, p = x.placement(), c = x.cloud, o = c.origin, b = c.bounds;
    const v = document.querySelector('[data-canvas]').viewer;
    let wrap = null; v.scene.traverse((n) => { if (n.name === 'pointcloud-zup') wrap = n; });
    const m = wrap.matrix.elements, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < 8; i++) { const e = [0, 1, 2].map((k) => (i & (1 << k) ? b.max : b.min)[k] - o[k] + p.T[k]); for (let r = 0; r < 3; r++) { const w = m[r] * e[0] + m[4 + r] * e[1] + m[8 + r] * e[2] + m[12 + r]; lo[r] = Math.min(lo[r], w); hi[r] = Math.max(hi[r], w); } }
    return { how: p.how, box: [lo, hi] };
  });
  let d = await drawn();
  ok(d.how === 'model' && off(d.box, E.box) < 0.05, 'the add-on draws the turned scan on the building, re-centering included (worst ' + off(d.box, E.box).toFixed(3) + ' m)', [d, E.box]);
  await page.evaluate(() => window.ccPointCloud.view.fit());
  await page.waitForTimeout(1500);
  await shot('05-addon-turned');
  await page.locator('.bc-rtab', { hasText: 'Scan to BIM' }).first().click();
  await page.waitForSelector('[data-sb-cloud]', { timeout: 10000 });
  await pclick('[data-sb="floors"]');
  await page.waitForSelector('[data-sb-storeys] tr:nth-child(2)', { timeout: 120000 });
  const fl = await page.evaluate(() => window.ccScanBim.state.storeys.map((q) => [q.floor, q.ceiling]));
  ok(fl.length === 1 && Math.abs(fl[0][0]) < 20 && Math.abs(fl[0][1] - 2700) < 20, 'Scan to BIM finds the floor at 0 and the ceiling at 2700 in the turned scan', fl);
  await pclick('[data-sb="propose"]');
  await page.waitForSelector('[data-sb-walls] tr[data-sb-wall]', { timeout: 120000 });
  const S = await page.evaluate(() => window.ccScanBim.state.S.walls.map((w) => ({ a: w.a, b: w.b })));
  let worst = 0;
  for (const tw of R.truth.walls) {
    let best = Infinity;
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    for (const w of S) best = Math.min(best, Math.min(dist(w.a, tw.a) + dist(w.b, tw.b), dist(w.a, tw.b) + dist(w.b, tw.a)) / 2);
    worst = Math.max(worst, best);
  }
  ok(S.length === 5 && worst <= 60, '5 walls proposed where the building really is (worst ' + worst.toFixed(1) + ' mm)', S);
  await shot('06-scanbim');

  ok(problems.length === 0, 'no console errors', problems.slice(0, 6));
} catch (e) {
  ok(false, 'ran to the end', String(e.stack || e).slice(0, 800));
  await shot('99-failed').catch(() => {});
} finally {
  await L.browser.close();
  L.down();
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${t.pass} passed, ${t.fail} failed. Shots: ${SHOTS}`);
process.exit(t.fail ? 1 : 0);
