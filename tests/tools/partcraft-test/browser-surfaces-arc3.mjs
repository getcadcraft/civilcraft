#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-surfaces-arc3.mjs — 0.16 MW.1089 on /lab/partcraft, real clicks: Surfaces › Arc through three points and Line between two points.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1089 --lab --timeout 600 -- tools/partcraft-test/browser-surfaces-arc3.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-surfaces-arc3');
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
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const note = () => page.$$eval('[data-nurbs-panel] .nui-note[aria-live], [data-nurbs-panel] .nui-error', (n) => n.map((x) => x.textContent).join(' | '));
const items = () => page.evaluate(() => window.partcraft.part.studies?.nurbs?.items || []);
const start = async (id) => { await page.click(`[data-nurbs-start="${id}"]`); await page.waitForSelector(`[data-nurbs-cmd="${id}"]`); };
const pts = async (list) => { await page.fill('[data-nurbs-points]', list.join('\n')); await page.dispatchEvent('[data-nurbs-points]', 'change'); };
const make = async () => { await page.click('[data-nurbs-run]'); await page.waitForTimeout(500); };
const measure = (i) => page.evaluate(async (i) => {
  const C = await import('/assets/apps/partcraft/dev/nurbs/curve.js'), it = window.partcraft.part.studies.nurbs.items[i];
  return { len: C.arcLength(it.curve), closed: C.point(it.curve, 0).every((v, k) => Math.abs(v - C.point(it.curve, 1)[k]) < 1e-9) };
}, i);
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.built);
  await page.evaluate(() => window.partcraft.built());
  console.log(await machine(page));
  await page.evaluate(async () => {
    const dev = '/assets/apps/partcraft/dev/';
    const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js');
    const p = P.newPart('Arcs'), a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const f1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(p, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 10 });
    P.addFeature(p, 'point', { mode: 'xyz', p: [60, 0, 30] });
    await window.partcraft.openText(P.toJSON(p), 'Arcs.partcraft.json');
    await window.partcraft.built();
  });
  await page.evaluate(() => window.partcraft.setWorkspace('surfaces'));
  await page.waitForSelector('[data-nurbs-panel]');
  await page.waitForTimeout(800);
  const order = await page.$$eval('[data-nurbs-group="nurbs.ui.g.curves"] [data-nurbs-start]', (b) => b.map((x) => x.dataset.nurbsStart));
  ok(order.indexOf('curve.arc3') === order.indexOf('curve.path') + 1 && order.indexOf('curve.line') === order.indexOf('curve.arc3') + 1, 'both commands sit after Path: ' + order.slice(0, 5).join(', '));

  console.log('\n== 1. the half circle');
  await start('curve.arc3');
  ok(!(await page.$('[data-nurbs-opt="radius"]')), 'no radius box on the arc');
  ok(!!(await page.$('[data-nurbs-opt="whole"]')), 'Whole circle tick is there');
  ok((await page.$$eval('[data-nurbs-ref-point] option', (o) => o.length)) > 1, 'the reference point list is offered');
  await pts(['0, 0, 0', '10, 0, 10', '20, 0, 0']);
  await make();
  let said = await note();
  ok(/Radius 10 mm, center 10, 0, 0, angle 180°, length 31\.4159 mm/.test(said), 'result line: ' + said);
  let m = await measure(0);
  ok(Math.abs(m.len - 31.4159265) < 0.001 && !m.closed, 'measured length ' + m.len);
  await shot('01-half-circle');

  console.log('\n== 2. whole circle');
  await start('curve.arc3');
  await pts(['0, 0, 0', '10, 0, 10', '20, 0, 0']);
  await page.check('[data-nurbs-opt="whole"]');
  await make();
  said = await note();
  m = await measure(1);
  ok(/closed/.test(said) && Math.abs(m.len - 62.8318531) < 0.001 && m.closed, 'whole circle: ' + said + ' length ' + m.len);

  console.log('\n== 3. refusals');
  const n0 = (await items()).length;
  await start('curve.arc3');
  await pts(['0, 0, 0', '5, 5, 5', '10, 10, 10']);
  await make();
  said = await note();
  ok(/do not make an arc/.test(said) && (await items()).length === n0, 'one line refused: ' + said);
  await pts(['0, 0, 0', '0, 0, 0', '10, 0, 0']);
  await make();
  ok(/do not make an arc/.test(await note()) && (await items()).length === n0, 'equal points refused');
  await pts(['0, 0, 0', '1, 0, 1', '2, 0, 0', '3, 0, 0']);
  await make();
  said = await note();
  ok(/exactly three points/.test(said) && (await items()).length === n0, 'four points refused: ' + said);

  console.log('\n== 4. the long way round');
  await pts(['10, 0, 0', '-10, 0, 0', '0, -10, 0']);
  await make();
  said = await note();
  m = await measure(n0);
  ok(/angle 270°/.test(said) && Math.abs(m.len - 47.1238898) < 0.001, '270°: ' + said + ' length ' + m.len);

  console.log('\n== 5. picked points land on the reference point');
  await start('curve.arc3');
  const idx = await page.evaluate(() => [...window.partcraft.regen.refGeom].filter(([, g]) => g.kind === 'point').findIndex(([, g]) => g.p.join() === [60, 0, 30].join()));
  await page.selectOption('[data-nurbs-ref-point]', String(idx));
  const typed = await page.inputValue('[data-nurbs-points]');
  ok(typed.trim() === '60, 0, 30', 'the reference point was added exactly: ' + typed);
  await pts([typed.trim(), '70, 0, 40', '80, 0, 30']);
  await make();
  const all = await items();
  const st = await page.evaluate(async () => { const C = await import('/assets/apps/partcraft/dev/nurbs/curve.js'); const it = window.partcraft.part.studies.nurbs.items.at(-1); return C.point(it.curve, 0); });
  ok(Math.abs(st[0] - 60) < 1e-9 && Math.abs(st[2] - 30) < 1e-9, 'the arc starts on the reference point: ' + st.join(', '));

  console.log('\n== 6. line and sweep');
  await start('curve.line');
  ok(!(await page.$('[data-nurbs-opt="radius"]')) && !(await page.$('[data-nurbs-opt="whole"]')), 'no options on the line');
  await pts(['0, 0, 0', '10, 20, 30']);
  const nb = (await items()).length;
  await make();
  said = await note();
  ok(/Length 37\.4166 mm/.test(said), 'line: ' + said);
  // a small circle across the half circle's start (the first curve), swept along it
  await start('curve.formula');
  await page.fill('[data-nurbs-opt="x"]', '0'); await page.dispatchEvent('[data-nurbs-opt="x"]', 'change');
  await page.fill('[data-nurbs-opt="y"]', '2*cos(t)'); await page.dispatchEvent('[data-nurbs-opt="y"]', 'change');
  await page.fill('[data-nurbs-opt="z"]', '2*sin(t)'); await page.dispatchEvent('[data-nurbs-opt="z"]', 'change');
  await page.fill('[data-nurbs-opt="t0"]', '0'); await page.dispatchEvent('[data-nurbs-opt="t0"]', 'change');
  await page.fill('[data-nurbs-opt="t1"]', '2*pi'); await page.dispatchEvent('[data-nurbs-opt="t1"]', 'change');
  await make();
  let it = await items();
  const arcId = it[0].id, circId = it.at(-1).id;
  await start('surface.sweep1');
  await page.click(`[data-nurbs-pick="${circId}"]`);
  await page.click(`[data-nurbs-pick="${arcId}"]`);
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => window.partcraft.part.studies.nurbs.items.some((i) => i.kind === 'surface'), null, { timeout: 90000 });
  ok(true, 'sweep along the arc made a surface: ' + (await note()));
  await shot('02-swept');
  // line as a rail too
  it = await items();
  const before = it.length;

  console.log('\n== 7. undo and reopen');
  await start('curve.arc3');
  await pts(['0, 0, 0', '10, 0, 10', '20, 0, 0']);
  const c0 = (await items()).length;
  await make();
  ok((await items()).length === c0 + 1, 'arc added');
  await page.click('[data-nurbs-undo]');
  await page.waitForTimeout(300);
  ok((await items()).length === c0, 'one Undo removed the arc');
  await start('curve.arc3');
  await pts(['0, 0, 0', '10, 0, 10', '20, 0, 0']);
  await make();
  const saved = await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  const nSaved = (await items()).length;
  await page.evaluate(async (t) => { await window.partcraft.openText(t, 'Arcs2.partcraft.json'); await window.partcraft.built(); }, saved);
  await page.waitForTimeout(500);
  const re = await items();
  ok(re.length === nSaved && re.filter((i) => i.kind === 'curve').length >= 4, 'save and reopen kept the curves: ' + re.length + ' of ' + nSaved);
  ok(!problems.length, 'no console errors: ' + problems.slice(0, 4).join(' / '));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await shot('99-stopped').catch(() => {});
  console.log('  note: ' + (await note().catch(() => '')) + ' problems: ' + problems.slice(0, 6).join(' / '));
}
await browser.close();
console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
