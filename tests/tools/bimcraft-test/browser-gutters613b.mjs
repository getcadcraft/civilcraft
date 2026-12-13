#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.613 (lane of 2026-12-12) in the real /lab/bimcraft page: two picked eaves, an outlet clicked on a gutter with a real pointer click,
 * the Gutters and downpipes schedule, gutters on a barrel and a mansard roof. Shots in tmp/shots/mw-bim-1209/.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-gutters613b.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim613b', 'mw613b');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const facts = () => page.evaluate(async () => {
  const U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid), roofs = S.readDerived(w).roofs;
  const segs = U.ids(e.api, e.mid, 'IFCPIPESEGMENT').map((id) => e.api.GetLine(e.mid, id, false)), k = (x) => x.PredefinedType?.value;
  return { n: roofs.length, guid: roofs[0]?.guid, gutters: roofs[0]?.gutters, nG: segs.filter((x) => k(x) === 'GUTTER').length, nP: segs.filter((x) => k(x) === 'RIGIDSEGMENT').length, set: roofs[0] ? w.readPset(roofs[0].id, 'CadCraft_RoofGutters') : null, shape: roofs[0]?.shape?.kind || '' };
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
  await T.tool('select');
  await pickRoof(); await page.waitForTimeout(800);
  console.log('== 1. a hip roof, gutters on, then only two eaves');
  await page.check('[data-mp-rfgutters]'); await T.settled(); await page.waitForTimeout(1200);
  let f = await facts();
  ok(f.nG === 4 && f.nP === 4, 'four gutters and four downpipes', [f.nG, f.nP]);
  await pickRoof(); await page.waitForTimeout(700);
  const eaveIds = await page.$$eval('[data-mp-rfguteave]', (xs) => xs.map((x) => x.getAttribute('data-mp-rfguteave')));
  ok(eaveIds.length === 4, 'the panel lists the four eaves with a tick each', eaveIds.length);
  for (const id of eaveIds.slice(2)) { await page.uncheck('[data-mp-rfguteave="' + id + '"]'); await T.settled(); await page.waitForTimeout(900); await pickRoof(); await page.waitForTimeout(600); }
  f = await facts();
  ok(f.nG === 2 && f.nP === 2 && Array.isArray(f.gutters.edges) && f.gutters.edges.length === 2, 'two picked eaves: two gutters and two downpipes', [f.nG, f.nP, f.gutters?.edges]);
  console.log('== 2. place an outlet by clicking on a gutter');
  const aim = await page.evaluate(async () => {
    const R = await import('/assets/apps/bimcraft/dev/res-roof.js'), G = await import('/assets/apps/bimcraft/dev/res-gutters.js'), MO = await import('/assets/apps/bimcraft/dev/model-ops.js'), L = await import('/assets/apps/bimcraft/dev/model-rooms.js');
    const e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), snap = MO.snapshotModel(e), r = snap.derived.roofs[0], wl = snap.levels.find((l) => l.guid === r.walls);
    const o = L.loopAt(MO.loopsOf(e, wl.id).outlines, r.seed), plan = R.roofGeometry(o.poly, R.edgeKinds(o.poly, snap.walls.filter((w) => w.storey === wl.id), r), { thickness: r.thickness, fascia: r.fascia, soffit: r.soffit });
    const run = G.gutterRuns(plan, r.gutters)[0], off = 38.1 + r.gutters.width / 2;
    return { edge: run.edge, x: run.a[0] + run.u[0] * run.len * 0.25 + run.out[0] * off, y: run.a[1] + run.u[1] * run.len * 0.25 + run.out[1] * off };
  });
  await pickRoof(); await page.waitForTimeout(700);
  await page.click('[data-mp-rfgutoutlet]'); await page.waitForTimeout(300);
  await T.planClick(aim.x, aim.y); await T.settled(); await page.waitForTimeout(1200);
  f = await facts();
  console.log('   ' + JSON.stringify({ aim, outlets: f.gutters?.outlets, nG: f.nG, nP: f.nP }));
  ok(f.gutters.outlets.length === 1 && f.gutters.outlets[0].edge === aim.edge && Math.abs(f.gutters.outlets[0].t - 0.25) < 0.03, 'the click put one outlet a quarter along its gutter', f.gutters.outlets);
  ok(f.nP === 1 && f.nG === 3, 'one downpipe; that gutter is in two pieces and the other picked eave is one level piece', [f.nG, f.nP]);
  await shot('10-outlet');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(900);
  f = await facts();
  ok(f.gutters.outlets.length === 0 && f.nP === 2, 'one Undo takes the outlet back', [f.gutters.outlets, f.nP]);
  console.log('== 3. the schedule');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); if (s) { s.value = 'gutters'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.waitForTimeout(800);
  const rows = await page.$$eval('[data-msched] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
  const foot = await page.$$eval('[data-msched] tfoot td', (c) => c.map((x) => x.textContent));
  console.log('   ' + JSON.stringify(rows) + ' ' + JSON.stringify(foot));
  ok(rows.length === 1 && rows[0][5] === '2' && foot[5] === '2', 'the Gutters and downpipes schedule: one roof, two downpipes, the same in the total row', rows);
  await shot('11-schedule');
  console.log('== 4. a barrel roof');
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-rfshape]', 'barrel'); await T.settled(); await page.waitForTimeout(1500);
  f = await facts();
  console.log('   ' + JSON.stringify({ shape: f.shape, nG: f.nG, nP: f.nP, set: f.set }));
  ok(f.shape === 'barrel' && f.nG >= 1 && f.nP >= 1, 'a barrel roof carries gutters on its eaves', f);
  await pickRoof(); await page.waitForTimeout(700);
  ok(await page.locator('[data-mp-rfgutters]').count() === 1, 'the Rainwater rows are in the panel of a barrel roof');
  await shot('12-barrel');
  console.log('== 5. a mansard roof');
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await T.settled(); await page.waitForTimeout(1500);
  f = await facts();
  ok(f.shape === 'mansard' && f.nG >= 1 && f.nP >= 1, 'a mansard roof keeps gutters on its eaves', [f.shape, f.nG, f.nP]);
  await shot('13-mansard');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
