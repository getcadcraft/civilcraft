#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.618: change a run's slope and its end heights in Properties in the real /lab/bimcraft page: the runs joined at the end and at a tee move with it, keeping their slope; one Undo;
 * a refusal says why. Shots in tmp/shots/mw-bim-1209/.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mep-slope618.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim618', 'mw618');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const mod = (f) => `await import('/assets/apps/bimcraft/dev/${f}')`;
const runs = () => page.evaluate(async () => {
  const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid);
  return M.readRuns(w).map((r) => ({ g: r.guid, slope: r.slope, v: M.runVertices(r).map((q) => q.map((n) => Math.round(n))), len: Math.round(M.runLength(r)), parts: r.parts }));
});
const pickRun = (g) => page.evaluate(async (g) => {
  const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const r = M.readRuns(new W.ModelWriter(e.W, e.api, e.mid)).find((x) => x.guid === g), kb = window.bimcraftRes.api.kb();
  window.bimcraftVis.pick([kb + r.parts[0]]);
}, g);
try {
  await T.newPlan();
  await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
    const put = (points) => e.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '2', points }), { label: 'run' });
    put([[0, 0, 3000], [8000, 0, 3000]]);
    put([[8000, 0, 3000], [12000, 0, 3000]]);
    put([[4000, 3000, 3000], [4000, 0, 3000]]);
  });
  await T.settled(); await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(500);
  let r0 = await runs();
  const A = r0.find((r) => r.v[0][0] === 0 && r.v[0][1] === 0 && r.v[r.v.length - 1][0] === 8000), B = r0.find((r) => r.v[0][0] === 8000), C = r0.find((r) => r.v[0][1] === 3000);
  ok(r0.length === 3 && A && B && C, 'three pipe runs: a main, a run joined at its end and a branch on its middle', r0.map((r) => r.v));
  await pickRun(A.g); await page.waitForTimeout(800);
  ok(await page.locator('[data-mp-mepslope]').count() === 1, 'Properties shows the slope of the run');
  await shot('01-props');
  console.log('== 1. type a slope: the joined runs go with it');
  await page.fill('[data-mp-mepslope]', '1%');
  await page.press('[data-mp-mepslope]', 'Enter'); await T.settled(); await page.waitForTimeout(900);
  const r1 = await runs();
  const a1 = r1.find((r) => r.g === A.g), b1 = r1.find((r) => r.g === B.g), c1 = r1.find((r) => r.g === C.g);
  console.log('   A ' + JSON.stringify(a1.v) + ' B ' + JSON.stringify(b1.v) + ' C ' + JSON.stringify(c1.v) + ' ' + await status());
  ok(Math.abs(a1.slope - 0.01) < 1e-9 && a1.v[0][2] === 3000 && Math.abs(a1.v[a1.v.length - 1][2] - 2920) <= 1, 'the main falls 1 % (80 mm over 8 m) from its first end', a1.v);
  ok(Math.abs(b1.v[0][2] - 2920) <= 1 && b1.slope === 0, 'the run joined at its end starts at the new height (2920), no slope of its own', b1.v);
  ok(Math.abs(c1.v[c1.v.length - 1][2] - 2960) <= 1, 'the branch on the middle follows the main there (2960)', c1.v);
  await shot('02-sloped');
  console.log('== 2. one Undo');
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(700);
  const r2 = await runs();
  ok(r2.every((r) => r.v.every((q) => q[2] === 3000)), 'one Undo puts all three runs back level', r2.map((r) => r.v));
  console.log('== 3. the heights of the two ends');
  await pickRun(A.g); await page.waitForTimeout(700);
  ok(await page.locator('[data-mp-mepzlast]').count() === 1, 'Properties has the end heights');
  const mm = await page.evaluate(() => document.querySelector('[data-mp-mepzlast]').value);
  console.log('   last end shows ' + mm);
  await page.fill('[data-mp-mepzlast]', /'|"|ft|in/.test(mm) ? "9'-6\"" : '2900'); await page.press('[data-mp-mepzlast]', 'Enter'); await T.settled(); await page.waitForTimeout(900);
  const r3 = await runs(), a3 = r3.find((r) => r.g === A.g), b3 = r3.find((r) => r.g === B.g);
  console.log('   A ' + JSON.stringify(a3.v) + ' B ' + JSON.stringify(b3.v));
  ok(a3.slope > 0.01 && b3.v[0][2] < 3000 - 50, 'the last end went down and the joined run went with it', { a: a3.v, b: b3.v });
  ok(a3.len > 8000, 'the run measures along its slope (' + a3.len + ' mm, more than the 8000 mm plan length)', a3.len);
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(500);
  console.log('== 4. a rising run is refused');
  await pickRun(A.g); await page.waitForTimeout(700);
  await page.fill('[data-mp-mepzlast]', /'|"|ft|in/.test(mm) ? "10'-6\"" : '3200'); await page.press('[data-mp-mepzlast]', 'Enter'); await page.waitForTimeout(700);
  ok(/cannot be higher|fall must be/i.test(await status()), 'the status line says why', await status());
  ok((await runs()).every((r) => r.v.every((q) => q[2] === 3000)), 'nothing changed');
  await page.keyboard.press('Escape');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
