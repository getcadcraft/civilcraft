#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.613: Gutters and downpipes in a roof's Properties in the real /lab/bimcraft page: switch on, change the shape, the size and where the downpipes end,
 * they are IfcPipeSegment parts of the roof, drawn on the plan, one Undo takes each change back, off removes them. Shots in tmp/shots/mw-bim-1209/.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-gutters613.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim613', 'mw613');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const facts = () => page.evaluate(async () => {
  const U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid), r = S.readDerived(w).roofs[0];
  const segs = U.ids(e.api, e.mid, 'IFCPIPESEGMENT').map((id) => e.api.GetLine(e.mid, id, false));
  const k = (x) => x.PredefinedType?.value;
  return { guid: r.guid, parts: r.parts, gutters: r.gutters, nG: segs.filter((x) => k(x) === 'GUTTER').length, nP: segs.filter((x) => k(x) === 'RIGIDSEGMENT').length, set: w.readPset(r.id, 'CadCraft_RoofGutters') };
});
const pickRoof = () => page.evaluate(async () => {
  const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const r = S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs[0];
  window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]);
});
try {
  await T.newPlan();
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [8000, 0], [8000, 6000], [0, 6000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
    e.modelChange(O.placeRoof({ storey: st, seed: [4000, 3000], pitch: 30, overhang: 600, fascia: 150 }), { label: 'Roof' });
  });
  await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(800);
  let f0 = await facts();
  ok(!!f0.guid && f0.gutters === null && f0.nG === 0, 'a hip roof with no gutters');
  await pickRoof(); await page.waitForTimeout(800);
  ok(await page.locator('[data-mp-rfgutters]').count() === 1, 'the roof\'s Properties has Gutters and downpipes');
  await shot('01-props');
  console.log('== 1. switch on');
  await page.check('[data-mp-rfgutters]'); await T.settled(); await page.waitForTimeout(1200);
  let f1 = await facts();
  console.log('   ' + JSON.stringify({ nG: f1.nG, nP: f1.nP, set: f1.set }) + ' ' + await status());
  ok(f1.nG === 4 && f1.nP === 4 && f1.gutters?.on, 'four gutters and four downpipes are made, parts of the roof', { nG: f1.nG, nP: f1.nP });
  ok(f1.set && f1.set.Outlets === 4 && f1.set.GutterLength > 28000, 'the roof carries the totals (outlets, lengths) for schedules', f1.set);
  await pickRoof(); await page.waitForTimeout(800);
  ok(await page.locator('[data-mp-rfgutprofile]').count() === 1 && await page.locator('[data-mp-rfgutto]').count() === 1, 'the fields for the shape, width, fall, downpipe and where it ends appear');
  await page.evaluate(() => window.bimcraftVis?.clear?.());
  await shot('02-on');
  console.log('== 2. change the shape and the downpipe');
  await page.selectOption('[data-mp-rfgutprofile]', 'box'); await T.settled(); await page.waitForTimeout(1000);
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-rfgutpipe]', 'square'); await T.settled(); await page.waitForTimeout(1000);
  const f2 = await facts();
  ok(f2.gutters.profile === 'box' && f2.gutters.pipe === 'square' && f2.nG === 4 && f2.nP === 4, 'box gutters and square downpipes, none doubled', f2.gutters);
  console.log('== 3. where the downpipes end');
  await pickRoof(); await page.waitForTimeout(700);
  const opts = await page.$$eval('[data-mp-rfgutto] option', (o) => o.map((x) => [x.value, x.textContent]));
  console.log('   ' + JSON.stringify(opts));
  ok(opts.length >= 3 && opts[0][0] === 'ground', 'the ground and each level are offered', opts);
  const before = await page.evaluate(async () => { const U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(); return U.ids(e.api, e.mid, 'IFCPIPESEGMENT').length; });
  await page.selectOption('[data-mp-rfgutto]', opts[2][0]); await T.settled(); await page.waitForTimeout(1000);
  const f3 = await facts();
  ok(f3.gutters.to === opts[2][0] && f3.nG === 4 && f3.nP === 0 && f3.set.Downpipes === 0, 'a level above the eaves: nothing to drop to, so the four gutters stay and no downpipe is made', [f3.nG, f3.nP, f3.set]);
  console.log('== 4. Undo, then off');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(900);
  const f4 = await facts();
  ok(f4.gutters.to === 'ground', 'one Undo puts the end level back', f4.gutters.to);
  await pickRoof(); await page.waitForTimeout(700);
  await page.uncheck('[data-mp-rfgutters]'); await T.settled(); await page.waitForTimeout(1000);
  const f5 = await facts();
  ok(f5.gutters === null && f5.nG === 0 && f5.nP === 0, 'off: the gutters and downpipes are gone', f5);
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(900);
  ok((await facts()).nG === 4, 'Undo brings them back');
  await shot('03-final');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
