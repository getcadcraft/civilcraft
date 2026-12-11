#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.302: Measure › Run ends in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-302-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim302', 'mw302');
const { page, ok, shot } = T;
try {
  await T.load();
  console.log('== MW.302: two pipes with a gap, a round and a rect duct');
  const placed = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const ed = window.bimcraftLive.editor, st = OPS.snapshotModel(ed).levels[0].guid;
    const run = (spec) => ed.modelChange(M.placeRun({ storey: st, ...spec }), { label: 'run' });
    run({ kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[500, 500, 800], [2500, 500, 800]] });
    run({ kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[3500, 500, 1500], [5500, 500, 1500]] });
    run({ kind: 'duct', system: 'supply', shape: 'round', w: 300, points: [[500, 2500, 2500], [2000, 2500, 2500]] });
    run({ kind: 'duct', system: 'supply', shape: 'rect', w: 200, h: 100, points: [[2800, 2500, 2800], [4500, 2500, 2800]] });
    window.bimcraftLive.refresh(true);
    return true;
  });
  ok(placed, 'four runs placed');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.view?.('iso'); v.extents?.(); });
  await page.waitForTimeout(800);
  console.log('== the command and the mode are there');
  ok(await page.evaluate(() => { const c = window.ccInput.commands.find((x) => x.id === 'tools.runends'); return !!c && c.sel === '[data-measure-runends-open]'; }), 'the command tools.runends is registered');
  ok(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/input-bimcraft.js'), 'utf8').includes("'tools.runends': ['RUNENDS'"), 'the typed entry RUNENDS is in the command registry');
  await page.evaluate(() => document.querySelector('[data-measure-runends-open]').click());
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.bimcraftMeasure.state()?.mode === 'runends'), 'the command puts Measure in Run ends');
  ok(await page.evaluate(() => document.querySelector('[data-measure-mode="runends"]').getAttribute('aria-pressed') === 'true'), 'the Run ends button of the measure bar is pressed');
  const ends = await page.evaluate(() => window.bimcraftRunEnds());
  ok(ends.length >= 8 && ends.every((e) => e.open || e.kind === 'equipment'), 'the model has run ends (' + ends.length + ')', ends.length);
  const E = (x, y, kind) => ends.find((e) => Math.abs(e.point[0] - x) < 2 && Math.abs(e.point[1] - y) < 2 && e.kind === kind);
  const pa = E(2500, 500, 'pipe'), pb = E(3500, 500, 'pipe');
  ok(pa?.screen && pb?.screen, 'the two pipe ends facing each other are on screen', [pa?.screen, pb?.screen]);
  await shot('01-ends');
  // hover near an end: the pointer snaps to it
  await page.mouse.move(pa.screen[0] + 5, pa.screen[1] + 4);
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => /run end/.test(document.querySelector('[data-measure-labels]').textContent)), 'the label at the pointer says "run end"');
  await shot('02-snap');
  console.log('== two clicks give the measurement');
  await page.mouse.click(pa.screen[0] + 5, pa.screen[1] + 4);
  await page.waitForTimeout(200);
  ok(/second end/i.test(await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '')), 'the first click asks for the second end');
  await page.mouse.move(pb.screen[0] - 3, pb.screen[1] + 3);
  await page.mouse.click(pb.screen[0] - 3, pb.screen[1] + 3);
  await page.waitForTimeout(400);
  const out = await page.textContent('[data-measure-out]');
  console.log('   bar:', out.replace(/\n/g, ' | '));
  ok(/^4'-0 1\/16"/.test(out) && /ΔX 3'-3 3\/8"/.test(out) && /ΔY 0"/.test(out) && /ΔZ 2'-3 9\/16"/.test(out), 'distance 4\'-0 1/16" (1221 mm), dX 3\'-3 3/8" (1000), dY 0, dZ 2\'-3 9/16" (700): by hand sqrt(1000^2 + 700^2)', out);
  ok(/Height difference: .*the second end is higher/.test(out), 'the height difference is on its own line, with which end is higher', out);
  ok(/Pipe/.test(out) && /From .* to /.test(out), 'the two ends are named', out);
  ok(!/differ in/.test(out), 'two pipes of one size: no note');
  await shot('03-pipes');
  console.log('== a round duct end against a rect one');
  const dr = E(2000, 2500, 'duct'), dq = E(2800, 2500, 'duct');
  ok(dr?.screen && dq?.screen, 'the two duct ends are on screen');
  await page.mouse.click(dr.screen[0] + 4, dr.screen[1] + 3);
  await page.mouse.click(dq.screen[0] - 3, dq.screen[1] + 3);
  await page.waitForTimeout(400);
  const out2 = await page.textContent('[data-measure-out]');
  ok(/differ in shape/.test(out2) && /round/.test(out2) && /200/.test(out2) && /100/.test(out2), 'the note says round against rectangular, with the sizes', out2);
  await shot('04-ducts');
  console.log('== Distance still works as before');
  await page.click('[data-measure-mode="distance"]');
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.bimcraftMeasure.state().mode === 'distance'), 'Distance mode is back');
  await page.evaluate(() => document.querySelector('dialog[open]')?.close());
  const wk = await T.keyOf('W-101');
  let sp = await T.spotOf(wk);
  if (sp && sp.y > 640) sp = await T.spotOf(await T.keyOf('W-102'));
  ok(!!sp, 'a wall is there to measure');
  await page.mouse.click(sp.x, sp.y);
  await page.mouse.click(sp.x + 40, sp.y + 10);
  await page.waitForTimeout(400);
  ok(/ΔX/.test(await page.textContent('[data-measure-out]')) && !/Run end|run end/.test(await page.textContent('[data-measure-out]')), 'a Distance measurement reads as before', await page.textContent('[data-measure-out]'));
  await page.click('[data-measure-mode="area"]');
  ok(await page.evaluate(() => window.bimcraftMeasure.state().mode === 'area'), 'Face area mode is still there');
  await page.evaluate(() => document.querySelector('[data-measure-clear]').click());
  ok(await page.evaluate(() => window.bimcraftMeasure.state().items.length === 0), 'Clear empties the list');
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); }
await T.finish();
