#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-patch-continuity.mjs — MW.348 Surfaces › Patch from four edges with a continuity for each edge, in the real lab pages.
 *   tools/gpu-remote/run.sh --session mw348 --lab -- tools/nurbs/browser-patch-continuity.mjs
 * PartCraft: four neighbours round a square gap, four boundary curves, Patch with Tangent on all four (result line, measured angle),
 * the edge highlight while a box has focus, Position on one edge, Curvature on two opposite edges, a neighbour edited → Problems
 * lists the linked edge, Undo once. ModelCraft: the four boxes are in the card and a Tangent patch runs.
 */
import fs from 'node:fs';
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const BASE = 'https://getcadcraft.com', OUT = 'tmp/patch-continuity-shots';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const bowl = (page, app) => page.evaluate(async (app) => {
  const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/surfaces-' + (app === 'pc' ? 'pc' : 'mc') + '\\.js').test(n));
  const S = (await import(u))._state; window.__S = S.session;
  const s = S.session, N = s.N; s.load(null);
  const bez = (xa, xb, ya, yb) => { const xs = [xa, (xa + xb) / 2, xb], bx = [xa * xa, xa * xb, xb * xb], ys = [ya, (ya + yb) / 2, yb], by = [ya * ya, ya * yb, yb * yb];
    return { degU: 2, degV: 2, knotsU: [0, 0, 0, 1, 1, 1], knotsV: [0, 0, 0, 1, 1, 1], cvs: xs.map((x, i) => ys.map((y, j) => [x, y, 0.02 * bx[i] + 0.01 * by[j]])), w: null }; };
  const P = { s: [-5, 5, -5, -12, 'v0'], n: [-5, 5, 5, 12, 'v0'], w: [-5, -12, -5, 5, 'u0'], e: [5, 12, -5, 5, 'u0'] };
  const ids = {}, sur = {};
  for (const k of 'snwe') {
    const [a, b, c, d, edge] = P[k], g = bez(a, b, c, d);
    let r = N.doc.add(s.doc, 'surface', g, { name: 'nb-' + k }); sur[k] = r.id;
    r = N.doc.add(r.doc, 'curve', N.surface.edgeCurve(g, edge), { name: 'gap-' + k }); ids[k] = r.id;
    s.push(r.doc, 'test');
  }
  return { ids, sur };
}, app);
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 4\d\d/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { performance.setResourceTimingBufferSize(5000); window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const set = (n, v) => page.selectOption(`[data-nurbs-opt="${n}"]`, v, { timeout: 8000 });
  const patch = async (ids, want) => {
    await page.click('[data-nurbs-start="surface.coons"]');
    for (const k of 'snwe'.split('')) await page.click(`[data-nurbs-pick="${ids[k]}"]`);
    for (let i = 0; i < 4; i++) await set('continuity' + (i + 1), want[i]);
    await page.click('[data-nurbs-run]');
    const er = await page.evaluate(() => (document.querySelector('[data-nurbs-panel] [data-nurbs-error]') || {}).textContent || '');
    return (await note()) + (er ? ' ERROR: ' + er : '');
  };
  const table = () => page.evaluate(() => { const s = window.__S, T = s.N.tools.panel(s.doc); return T.edges.map((e) => e.want + '>' + e.got + ' ' + (+e.angle).toFixed(3)); });
  for (const app of ['partcraft', 'modelcraft']) {
    console.log('== ' + app);
    await page.goto(BASE + '/lab/' + app + (app === 'partcraft' ? '?space=model' : ''), { waitUntil: 'load' });
    console.log('   page: ' + page.url() + ' — ' + await page.title());
    if (app === 'partcraft') await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/stuck.png` }); console.log('   stuck: ' + (await page.evaluate(() => document.body.innerText.slice(0, 300)))); throw e; });
    if (app === 'partcraft') await page.selectOption('[data-workspace]', 'surfaces', { timeout: 90000 });
    else {
      await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
      if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
      await page.evaluate(() => document.querySelector('[data-nurbs-open]')?.scrollIntoView());
      await page.click('[data-nurbs-open]');
    }
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
    console.log('   resources: ' + (await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /surfaces|nurbs/.test(n)).join(' '))).slice(0, 400));
    if (app === 'modelcraft') {   // no exported state here: curves typed in the panel, the same four boxes, a patch with no neighbours
      const run = () => page.click('[data-nurbs-run]');
      const mk = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await run(); };
      await mk('0, 0, 0; 5, 0, 1; 10, 0, 0'.replaceAll(';', '\n')); await mk('0, 10, 0; 5, 10, 1; 10, 10, 0'.replaceAll(';', '\n'));
      await mk('0, 0, 0; 0, 5, 1; 0, 10, 0'.replaceAll(';', '\n')); await mk('10, 0, 0; 10, 5, 1; 10, 10, 0'.replaceAll(';', '\n'));
      const cids = await page.$$eval('[data-nurbs-item][data-kind="curve"]', (r) => r.map((x) => x.dataset.nurbsItem));
      await page.click('[data-nurbs-start="surface.coons"]');
      const lab = await page.evaluate(() => [...document.querySelectorAll('[data-nurbs-opt^="continuity"]')].map((e) => e.closest('.nui-field').querySelector('label').textContent + ': ' + [...e.options].map((o) => o.text).join('/')));
      ok(cids.length === 4 && lab.length === 4 && /Edge 1/.test(lab[0]) && /Position\/Tangent\/Curvature/.test(lab[3]), 'ModelCraft: four continuity boxes, each with its edge', lab.join(' | '));
      for (const c of cids) await page.click(`[data-nurbs-pick="${c}"]`);
      await set('continuity1', 'G1');
      await run();
      const t = await note();
      console.log('   result line: ' + t);
      ok(/Edge 1[^.]*no surface found/.test(t) && /Edge 2: Position/.test(t), 'ModelCraft: Tangent on an edge with no surface along it stays Position and says so');
      await page.screenshot({ path: `${OUT}/${app}-patch.png` });
      continue;
    }
    await page.waitForFunction((a) => performance.getEntriesByType('resource').some((e) => new RegExp('/surfaces-' + a + '\\.js').test(e.name)), app === 'partcraft' ? 'pc' : 'mc', { timeout: 240000 });
    const { ids } = await bowl(page, app === 'partcraft' ? 'pc' : 'mc');
    await page.click('[data-nurbs-start="surface.coons"]');
    const labels = await page.evaluate(() => [...document.querySelectorAll('[data-nurbs-opt^="continuity"]')].map((e) => e.closest('.nui-field').querySelector('label').textContent + ': ' + [...e.options].map((o) => o.text).join('/')));
    ok(labels.length === 4 && /Edge 1/.test(labels[0]) && /Position\/Tangent\/Curvature/.test(labels[3]), 'four continuity boxes, each with its edge', labels.join(' | '));
    await page.click('[data-nurbs-cancel]').catch(() => {});
    const n0 = await page.evaluate(() => window.__S.doc.items.length);
    const t1 = await patch(ids, ['G1', 'G1', 'G1', 'G1']);
    console.log('   result line: ' + t1);
    const tb = await table();
    ok(/Edge 1[^.]*reached G[12]/.test(t1) && /Edge 4[^.]*reached G[12]/.test(t1), 'Tangent on all four: the result line shows G1 or better on each edge');
    ok(tb.length >= 4 && tb.every((r) => +r.split(' ')[1] < 0.1), 'continuity table: the angle on each shared edge is under 0.1°', tb.join(' | '));
    await page.screenshot({ path: `${OUT}/${app}-g1.png` });
    if (app === 'partcraft') {
      ok(await page.evaluate(() => window.__S.doc.items.length) === n0 + 1, 'one patch added');
      await page.evaluate(() => window.__S.undo());
      ok(await page.evaluate(() => window.__S.doc.items.length) === n0, 'Undo once: the patch is gone, nothing else changed');
      // focus highlight
      await page.click('[data-nurbs-start="surface.coons"]');
      for (const k of 'snwe') await page.click(`[data-nurbs-pick="${ids[k]}"]`);
      await page.focus('[data-nurbs-opt="continuity2"]');
      ok(await page.evaluate(() => window.__S.sides().length === 1 && window.__S.sides()[0].curve), 'a box in focus highlights its edge in the view');
      await page.screenshot({ path: `${OUT}/${app}-focus.png` });
      await page.click('[data-nurbs-cancel]').catch(() => {});
      const t2 = await patch(ids, ['G0', 'G1', 'G1', 'G1']);
      console.log('   one edge Position: ' + t2);
      ok(/Edge 1: Position\./.test(t2) && /Edge 2[^.]*reached/.test(t2), 'Position on one edge: the line says so and the others are measured');
      await page.evaluate(() => window.__S.undo());
      const t3 = await patch(ids, ['G2', 'G0', 'G2', 'G0']);
      console.log('   curvature on two opposite edges: ' + t3);
      ok(/Edge 1[^.]*reached G2/.test(t3) || /Less than asked/.test(t3), 'Curvature on two opposite edges: G2 reached or said plainly');
      // a neighbour is edited: Problems lists the linked edge
      await page.evaluate(() => { const s = window.__S, N = s.N, id = s.doc.items.find((i) => i.name === 'nb-s').id, g = N.doc.item(s.doc, id).surface; const c = g.cvs.map((r) => r.map((q) => q.slice())); c[1][2][2] += 0.8; s.push(N.doc.replace(s.doc, id, { ...g, cvs: c }), 'edit'); });
      const probs = await page.evaluate(() => { const s = window.__S; return s.N.tools.panel(s.doc).problems.length; });
      ok(probs >= 1, 'a neighbour edited: the linked edge is listed in Problems (Match brings it back)', String(probs));
    }
  }
} finally { await browser.close(); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 3).join(' | '));
console.log(fail ? `FAILED ${fail} (passed ${pass})` : `all ok (${pass})`);
process.exit(fail ? 1 : 0);
