#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-surfaces-path.mjs — 0.15 MW.739 on /lab/partcraft, real clicks: Surfaces › Path with corner radii through reference points
 * (clicked in the view and added from the list), the refusal of a radius that does not fit, a pipe swept along the path, Join curves of
 * a sketch line, a part edge and a spline picked out of order, and Smooth the corners.
 *   tools/gpu-remote/run.sh --session mw739 --lab -- tools/partcraft-test/browser-surfaces-path.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-surfaces-path');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = [];
// a 429 is the lab host's rate limit on its account calls when many test runs share it, not the app
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().slice(0, 140)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const note = () => page.$$eval('[data-nurbs-panel] .nui-note[aria-live], [data-nurbs-panel] .nui-error', (n) => n.map((x) => x.textContent).join(' | '));
const curves = () => page.evaluate(() => window.partcraft.part.studies?.nurbs?.items || []);
const start = async (id) => { await page.click(`[data-nurbs-start="${id}"]`); await page.waitForSelector(`[data-nurbs-cmd="${id}"]`); };
const setOpt = async (name, value) => { await page.fill(`[data-nurbs-opt="${name}"]`, value); await page.press(`[data-nurbs-opt="${name}"]`, 'Tab'); };
/** Click the model point p (mm) in the view, with the real mouse. */
const clickModel = async (p) => {
  const at = await page.evaluate((q) => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect();
    const s = new T.Vector3(...q).project(v.camera);
    return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height];
  }, p);
  await page.mouse.click(at[0], at[1]);
  await page.waitForTimeout(350);
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.built);
  await page.evaluate(() => window.partcraft.built());
  console.log(await machine(page));
  // the part: a block, a sketch line that ends on a corner of it, and three reference points in an L
  const geo = await page.evaluate(async () => {
    const dev = '/assets/apps/partcraft/dev/';
    const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js'), V = await import(dev + 'vec.js');
    const p = P.newPart('Paths');
    const front = { kind: 'base', name: 'front' };
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const f1 = P.addFeature(p, 'sketch', { plane: front, sketch: a });
    P.addFeature(p, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 10 });
    const b = S.newSketch(); S.addLine(b, [70, 0], [40, 0]);
    P.addFeature(p, 'sketch', { plane: front, sketch: b });
    const L = [[60, 0, 30], [80, 0, 30], [80, 0, 50]];
    for (const q of L) P.addFeature(p, 'point', { mode: 'xyz', p: q });
    await window.partcraft.openText(P.toJSON(p), 'Paths.partcraft.json');
    await window.partcraft.built();
    const fr = window.partcraft.regen.frames.get(f1.id);
    return { L, W: { s70: V.toWorld(fr, 70, 0), s40: V.toWorld(fr, 40, 0), n: fr.n }, named: !!(window.partcraft.regen.named || window.partcraft.regen.exact), points: window.partcraft.regen.refGeom.size };
  });
  ok(geo.points >= 3 && geo.named, 'the part is built: ' + geo.points + ' reference points, edges named: ' + geo.named);
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  await page.waitForTimeout(800);

  // zoom out with the wheel until the whole part and its points are on the canvas
  const inView = () => page.evaluate((pts) => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE;
    return pts.every((q) => { const s = new T.Vector3(...q).project(v.camera); return Math.abs(s.x) < 0.8 && Math.abs(s.y) < 0.8; });
  }, [...geo.L, geo.W.s70, geo.W.s40]);
  const box = await page.evaluate(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  for (let i = 0; i < 30 && !(await inView()); i++) { await page.mouse.move(box[0], box[1]); await page.mouse.wheel(0, 240); await page.waitForTimeout(250); }
  ok(await inView(), 'the points are on the canvas');
  console.log('\n== 1. path through three reference points, radius 5');
  await start('curve.path');
  const refOptions = await page.$$eval('[data-nurbs-ref-point] option', (o) => o.map((x) => x.textContent));
  ok(refOptions.length > 3, 'the list offers the reference and sketch points: ' + refOptions.slice(1, 5).join('; '));
  await page.click('[data-nurbs-pick-points]');
  await page.waitForTimeout(400);
  await shot('01-picking');
  for (const q of geo.L) await clickModel(q);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const typed = (await page.inputValue('[data-nurbs-points]')).split('\n').map((l) => l.split(',').map(Number));
  ok(JSON.stringify(typed) === JSON.stringify(geo.L), 'three clicks near the points took them exactly: ' + JSON.stringify(typed));
  await setOpt('radius', '5');
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(500);
  const said = await note();
  ok(/Straight runs: 2\. Exact arcs: 1, radius 5 mm\./.test(said), 'the result says: ' + said);
  let items = await curves();
  const pathCurve = items.at(-1)?.curve;
  ok(items.length === 1 && pathCurve.deg === 2 && pathCurve.w, 'one rational curve of degree 2 is in the part file');
  const radius = await page.evaluate(() => import('/assets/apps/partcraft/dev/nurbs/curve.js').then((C) => {
    const c = window.partcraft.part.studies.nurbs.items[0].curve, [a, b] = C.domain(c), found = [];
    for (let i = 1; i < 600; i++) { const k = C.curvature(c, a + (b - a) * i / 600); if (k > 1e-6) found.push(1 / k); }
    return [found.length, Math.min(...found), Math.max(...found)];
  }));
  ok(radius[0] > 0 && Math.abs(radius[1] - 5) < 1e-9 && Math.abs(radius[2] - 5) < 1e-9, 'the stored curve\'s bend measures radius 5 wherever it bends: ' + JSON.stringify(radius));
  await shot('02-path');

  // a pipe along it: a circle of radius 2 across the first straight, swept
  await start('curve.formula');
  await setOpt('x', '60'); await setOpt('y', '2*cos(t)'); await setOpt('z', '30 + 2*sin(t)'); await setOpt('t0', '0'); await setOpt('t1', '2*pi');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies.nurbs.items.length === 2);
  items = await curves();
  await start('surface.sweep1');
  await page.click(`[data-nurbs-pick="${items[1].id}"]`);
  await page.click(`[data-nurbs-pick="${items[0].id}"]`);
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies.nurbs.items.some((i) => i.kind === 'surface'), null, { timeout: 90000 });
  const swept = await note();
  ok(true, 'the pipe: ' + swept);
  await shot('03-pipe');

  console.log('\n== 2. radius 100 on a 20 mm leg');
  await start('curve.path');
  for (const q of geo.L) {
    const value = await page.evaluate((w) => {
      const pc = window.partcraft, list = [...pc.regen.refGeom].filter(([, g]) => g.kind === 'point');
      return String(list.findIndex(([, g]) => g.p.join() === w.join()));
    }, q);
    await page.selectOption('[data-nurbs-ref-point]', value);
  }
  await setOpt('radius', '100');
  const before = (await curves()).length;
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(400);
  const refused = await note();
  ok(/does not fit at corner 2/.test(refused) && (await curves()).length === before, 'refused, naming the corner: ' + refused);
  await shot('04-refused');
  await page.click('[data-nurbs-cancel]');

  console.log('\n== 3. Join: a sketch line, a part edge and a spline, out of order');
  // the block's edge that runs from the sketch line's end along the extrude direction, and a spline from its far end
  const end = geo.W.s40.map((v, i) => v + 10 * geo.W.n[i]);
  await start('curve.points');
  const spline = [end, [end[0] + 8, end[1] + 2, end[2] + 4], [end[0] + 18, end[1] + 2, end[2] + 14]];
  await page.fill('[data-nurbs-points]', spline.map((q) => q.join(', ')).join('\n'));
  await page.press('[data-nurbs-points]', 'Tab');
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(500);
  const n0 = (await curves()).length;
  const splineId = (await curves()).at(-1).id;
  await start('curve.join');
  await page.click(`[data-nurbs-pick="${splineId}"]`);
  await page.waitForTimeout(300);
  await clickModel(geo.W.s70.map((v, i) => (v + geo.W.s40[i]) / 2));   // the sketch line
  let listed = await page.$$eval('[data-nurbs-edge-picks] li', (n) => n.map((x) => x.textContent.trim()));
  ok(listed.length === 1 && /line/.test(listed[0]), 'a click on the sketch line takes it: ' + listed.join('; '));
  await clickModel(geo.W.s40.map((v, i) => (v + end[i]) / 2));   // the part edge
  listed = await page.$$eval('[data-nurbs-edge-picks] li', (n) => n.map((x) => x.textContent.trim()));
  ok(listed.length === 2, 'a click on the part edge takes it: ' + listed.join('; '));
  await shot('05-picked');
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(600);
  const joined = await note();
  items = await curves();
  const chain = items.at(-1);
  ok(/Joined 3 curves into one/.test(joined) && items.length === n0 + 1 && items.some((i) => i.id === splineId), 'one curve, the originals stay: ' + joined);
  await shot('06-joined');

  // Sweep takes it
  const at = await page.evaluate((id) => import('/assets/apps/partcraft/dev/nurbs/curve.js').then((C) => {
    const c = window.partcraft.part.studies.nurbs.items.find((i) => i.id === id).curve;
    return { ends: C.endsOf(c), dir: C.tangent(c, c.knots[0]) };
  }), chain.id);
  const o = at.ends.start;
  const d = at.dir.map((v) => Math.round(v));
  const ax = Math.abs(d[0]) ? [1, 2] : Math.abs(d[1]) ? [0, 2] : [0, 1];
  const f = o.map(String);
  f[ax[0]] += ' + 2*cos(t)'; f[ax[1]] += ' + 2*sin(t)';
  await start('curve.formula');
  await setOpt('x', f[0]); await setOpt('y', f[1]); await setOpt('z', f[2]); await setOpt('t0', '0'); await setOpt('t1', '2*pi');
  const n1 = (await curves()).length;
  await page.click('[data-nurbs-run]');
  await page.waitForFunction((n) => window.partcraft.part.studies.nurbs.items.length > n, n1);
  const circle = (await curves()).at(-1).id;
  const surfaces = (await curves()).filter((i) => i.kind === 'surface').length;
  await start('surface.sweep1');
  await page.click(`[data-nurbs-pick="${circle}"]`);
  await page.click(`[data-nurbs-pick="${chain.id}"]`);
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(2500);
  ok((await curves()).filter((i) => i.kind === 'surface').length === surfaces + 1, 'Sweep takes the joined curve: ' + (await note()));

  console.log('\n== 4. Smooth the corners');
  await start('curve.join');
  await page.click(`[data-nurbs-pick="${splineId}"]`);
  const opts = await page.$$eval('[data-nurbs-sketch-curve] option', (o) => o.map((x) => x.textContent));
  const k = opts.findIndex((x) => /Sketch 2, line/i.test(x));
  await page.selectOption('[data-nurbs-sketch-curve]', { index: k < 0 ? opts.length - 1 : k });
  await clickModel(geo.W.s40.map((v, i) => (v + end[i]) / 2));
  ok(!(await page.$('[data-nurbs-opt="smoothTol"]')), 'Smooth is off to start with, its distance box hidden');
  await page.check('[data-nurbs-opt="smooth"]');
  await setOpt('smoothTol', '1');
  await page.click('[data-nurbs-run]');
  await page.waitForTimeout(800);
  const smoothed = await note();
  const m = smoothed.match(/Corners rounded: (\d+)\. The greatest distance moved is ([\d.]+) mm/);
  ok(m && Number(m[1]) >= 1 && Number(m[2]) <= 1 && Number(m[2]) > 0, 'the corners round off and the line states the distance: ' + smoothed);
  await shot('07-smoothed');
  ok(!problems.length, 'no console errors: ' + problems.slice(0, 4).join(' / '));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await shot('99-stopped').catch(() => {});
  console.log('  note: ' + (await note().catch(() => '')));
  console.log('  state: ' + JSON.stringify(await page.evaluate(() => ({ app: !!window.partcraft, regen: !!window.partcraft?.regen })).catch(() => null)) + ' problems: ' + problems.slice(0, 6).join(' / '));
}
await browser.close();
console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
