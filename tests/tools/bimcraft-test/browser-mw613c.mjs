#!/usr/bin/env node
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
// lane: browser
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.613 (lane 2026-12-13): in the real /lab/bimcraft page, on the SAMPLE HOUSE glazing on several ticked planes of its hip roof and
 * gutters together with it, then a new plan: a roof over a skewed outline (70 / 110 degree corners) with gutters, and a glazed barrel roof with an eave overhang.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw613c --lab --timeout 900 -- tools/bimcraft-test/browser-mw613c.mjs */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mw613c', 'mw613c');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const HOUSE = fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', import.meta.url));
const facts = () => page.evaluate(async () => {
  const U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid), roofs = S.readDerived(w).roofs, r = roofs[0];
  const n = (c) => U.ids(e.api, e.mid, c).length, k = (id) => e.api.GetLine(e.mid, id, false).PredefinedType?.value;
  const segs = U.ids(e.api, e.mid, 'IFCPIPESEGMENT');
  const slabs = r ? r.parts.filter((id) => e.api.GetLine(e.mid, id, false).constructor.name === 'IfcSlab').length : 0;
  return { roofs: roofs.length, glazing: r?.glazing || null, shape: r?.shape?.kind || '', overhang: r?.overhang, plates: n('IFCPLATE'), slabs, members: r ? r.parts.filter((id) => w.defNamed(id, 'CadCraft_GlazingBars')).length : 0, nG: segs.filter((id) => k(id) === 'GUTTER').length, nP: segs.filter((id) => k(id) === 'RIGIDSEGMENT').length };
});
const pickRoof = async () => {
  await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const r = S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs[0];
    window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]);
  });
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.waitForSelector('[data-mp-rfgutters]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(400);
};
const act = async (fn, ms = 2500) => { await pickRoof(); await fn(); await T.settled().catch(() => {}); await page.waitForTimeout(ms); };
try {
  console.log('== 1. the sample house: glazing on several ticked planes of its hip roof');
  await T.load(HOUSE, 'sample-house.ifc');
  let f0 = await facts();
  ok(f0.roofs === 1 && f0.plates === 0, 'the sample house has one roof and no panes', f0);
  await act(() => page.check('[data-mp-rfglz]'));
  await act(() => page.selectOption('[data-mp-rfglzplanes]', 'pick'));
  await pickRoof();
  const tick = await page.$$eval('[data-mp-rfglzplane]', (xs) => xs.map((x) => [x.getAttribute('data-mp-rfglzplane'), x.checked]));
  console.log('   ticks ' + JSON.stringify(tick));
  ok(tick.length >= 3 && tick.filter(([, c]) => c).length === 1, 'Planes I tick: one tick per pitched plane, the first ticked', tick);
  const f1 = await facts();
  ok(f1.plates > 0 && f1.members === 1, 'one plane is glazed (' + f1.plates + ' panes, one bar member)', f1);
  await act(() => page.check('[data-mp-rfglzplane="' + tick[1][0] + '"]'));
  const f2 = await facts();
  ok(f2.plates > f1.plates && f2.members === 2 && f2.glazing && f2.glazing.edges.length === 2, 'a second ticked plane is glazed too: ' + f2.plates + ' panes, two bar members', f2);
  await act(() => page.uncheck('[data-mp-rfglzplane="' + tick[1][0] + '"]'));
  await pickRoof();
  const f3 = await facts();
  ok(f3.plates === f1.plates && f3.members === 1, 'unticking it takes its panes away again', f3);
  await act(() => page.click('[data-mp-rfglzplane="' + tick[0][0] + '"]'));
  const keep = await facts();
  ok(keep.glazing && keep.plates === f1.plates, 'the last tick cannot be taken away (a message tells to choose All planes)', keep);
  await act(() => page.check('[data-mp-rfglzplane="' + tick[1][0] + '"]'));
  await act(() => page.check('[data-mp-rfgutters]'), 4000);
  const f4 = await facts();
  ok(f4.nG >= 4 && f4.nP >= 4 && f4.plates > 0, 'gutters and downpipes on the same sample house roof as the glazing: ' + f4.nG + ' gutters, ' + f4.nP + ' downpipes, ' + f4.plates + ' panes', f4);
  await page.evaluate(() => window.bimcraftVis?.pick?.([]));
  await page.evaluate(() => document.querySelector('[data-model-layout="3d"]')?.click()); await page.waitForTimeout(3000);
  await shot('01-house-glazed-gutters');
  const wholeRoof = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return !!v; });
  ok(wholeRoof, 'the 3D view is up with the glazed, guttered roof');

  console.log('== 2. a roof over a skewed outline (70 and 110 degree corners), gutters on');
  await T.newPlan();
  await T.tool('wall');
  const pts = [[0, 0], [9000, 0], [11200, 6000], [2200, 6000], [0, 0]];
  for (const [x, y] of pts) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
    e.modelChange(O.placeRoof({ storey: st, seed: [5600, 3000], pitch: 30, overhang: 600, fascia: 150 }), { label: 'Roof' });
  });
  await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(800);
  await T.tool('select');
  await act(() => page.check('[data-mp-rfgutters]'), 3500);
  const k1 = await facts();
  ok(k1.roofs === 1 && k1.nG === 4 && k1.nP === 4, 'the skewed hip roof: four gutters and four downpipes', k1);
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2500); await shot('02-skew-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);
  await shot('03-skew-plan');

  console.log('== 3. a glazed barrel roof with an eave overhang');
  await T.newPlan();
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
    e.modelChange(O.placeRoof({ storey: st, seed: [4500, 3000], pitch: 30, overhang: 600, fascia: 150 }), { label: 'Roof' });
  });
  await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(800);
  await T.tool('select');
  await act(() => page.selectOption('[data-mp-rfshape]', 'barrel'), 3000);
  const b0 = await facts();
  ok(b0.shape === 'barrel', 'the roof is a barrel now', b0);
  await act(async () => { await page.fill('[data-mp-rfover]', '0 mm'); await page.press('[data-mp-rfover]', 'Enter'); }, 3000);
  await act(() => page.check('[data-mp-rfglazed]'), 3500);
  const b1 = await facts();
  ok(b1.plates > 10, 'glazed: panes between bars (' + b1.plates + ')', b1);
  await act(async () => { await page.fill('[data-mp-rfover]', '500 mm'); await page.press('[data-mp-rfover]', 'Enter'); }, 3500);
  const b2 = await facts();
  ok(Math.abs(b2.overhang - 500) < 1e-6 && (b2.plates - b1.plates) % 2 === 0 && b2.plates > b1.plates, 'overhang 500 mm: an extra pane row each side (' + b1.plates + ' -> ' + b2.plates + ')', [b1.plates, b2.plates, b2.overhang]);
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2500); await shot('04-barrel-glazed-overhang-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);
} catch (e) { ok(false, 'script error: ' + (e.stack || e.message).slice(0, 600)); await shot('99-error').catch(() => {}); }
await T.finish();
