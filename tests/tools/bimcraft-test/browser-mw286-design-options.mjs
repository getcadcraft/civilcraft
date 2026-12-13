#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw286-design-options.mjs — MW.286 design options in the real /lab page, headless (acceptance 1, 2, 4 and the view choice):
 *   1. set Entrance with Canopy (primary) and Porch; edit Porch, draw two walls and a door; stop editing: the plan no longer shows them
 *   2. duplicate the plan, set Entrance to Porch in the copy's properties: the copy shows the walls, the first plan does not
 *   3. a door schedule counts the door only after Make primary on Porch
 *   4. Accept primary: the elements are ordinary, the set is gone, one Undo brings everything back
 *   5. Save as IFC, reopen: sets, options and membership as before
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw286-design-options.mjs [--shots <dir>]   (as root; ws11a: tools/gpu-remote/run.sh --lab)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message !== 'Unexpected end of input') problems.push('pageerror: ' + e.message); });
const E = '/assets/apps/bimcraft/dev/';
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = async () => { await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 }); await page.waitForTimeout(500); };
const planWalls = () => page.evaluate(() => (window.bimcraftPlan.view.scene.walls || []).length);
const planSyms = () => page.evaluate(() => (window.bimcraftPlan.view.scene.symbols || []).length);
const sets = () => page.evaluate(() => window.bimcraftDesignOptions.sets().map((s) => ({ set: s.set, primary: s.primary, count: s.count, options: s.options.map((o) => [o.name, o.count, o.primary]) })));
const panel = async () => { if (!(await page.evaluate(() => document.querySelector('[data-mw286-details]').open))) await page.click('[data-mw286-details] > summary'); };
try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'House'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building House/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  // a small house: four main-model walls
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [8000, 0] }, { a: [8000, 0], b: [8000, 6000] }, { a: [8000, 6000], b: [0, 6000] }, { a: [0, 6000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  const w0 = await planWalls();
  ok(w0 === 4, 'the house has 4 walls in the plan', w0);

  console.log('== 1. set Entrance: Canopy (primary), Porch; edit Porch, two walls and a door');
  await panel();
  await page.fill('[data-dopt-newset]', 'Entrance'); await page.fill('[data-dopt-newfirst]', 'Canopy');
  await page.click('[data-dopt-addset]'); await settled();
  await page.fill('[data-dopt-newopt="Entrance"]', 'Porch'); await page.click('[data-dopt-addopt="Entrance"]'); await settled();
  let S = await sets();
  ok(S.length === 1 && S[0].primary === 'Canopy' && S[0].options.map((o) => o[0]).join() === 'Canopy,Porch', 'Entrance: Canopy (primary), Porch', JSON.stringify(S));
  await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-edit]'); await settled();
  ok(await page.evaluate(() => !document.querySelector('[data-dopt-chip]').hidden && /Entrance/.test(document.querySelector('[data-dopt-chip]').textContent) && /Porch/.test(document.querySelector('[data-dopt-chip]').textContent)), 'the chip beside the status line names the option', await page.evaluate(() => document.querySelector('[data-dopt-chip]').textContent));
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [2000, -2000], b: [6000, -2000] }, { a: [6000, -2000], b: [6000, -400] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Porch walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    const porch = A.S.data.walls.filter((w) => Math.abs(w.a[1] + 2000) < 1 && Math.abs(w.b[1] + 2000) < 1)[0] || A.S.data.walls[A.S.data.walls.length - 2];
    A.commit(OPS.placeOpening({ wall: porch.guid, typeKey: 'door-single', offset: 1500, width: 900, height: 2100 }), { label: 'Porch door', verb: 'Placed' });
  }, E);
  await settled();
  S = await sets();
  ok(S[0].options.find((o) => o[0] === 'Porch')[1] === 5, 'Porch holds the 2 walls, the door and what goes with it (5)', JSON.stringify(S));
  ok(await planWalls() === 6, 'while editing, the plan shows them (6 walls)', await planWalls());
  await shot('1-editing');
  await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-edit]'); await settled();
  ok(await page.evaluate(() => document.querySelector('[data-dopt-chip]').hidden), 'Stop editing: the chip is gone');
  console.log('   debug:', JSON.stringify(await page.evaluate(async (E) => { const A = window.bimcraftPicture.ext, DO = await import(E + 'design-options.js'); const vr = A.viewRange(); return { editing: DO.editOption(), hidden: [...(vr.hiddenGuids || [])].length, choice: vr.designChoice, viewWalls: window.bimcraftPlan.view.scene.walls.length }; }, E)));
  ok(await planWalls() === 4, 'the plan no longer shows them (primary is Canopy, empty): 4 walls', await planWalls());
  await shot('2-primary-canopy');

  console.log('== 2. duplicate the plan, set Entrance to Porch in the copy');
  const lvl = await page.evaluate(() => window.bimcraftPicture.ext.S.data.levels[0].guid);
  const copyId = await page.evaluate(async ([E, lvl]) => {
    const VC = await import(E + 'view-copies.js'), A = window.bimcraftPicture.ext;
    A.commit(VC.duplicateView({ of: 'plan:' + lvl, mode: 'own', name: 'Plan Porch' }), { label: 'Plan Porch', verb: 'Made' });
    return null;
  }, [E, lvl]);
  await settled();
  await page.waitForSelector('[data-pb-cpedit]', { timeout: 20000 }).catch(() => {});
  const cpHas = await page.locator('[data-pb-cpedit]').count();
  ok(cpHas >= 1, 'the copy is listed in the project browser', cpHas);
  await page.locator('[data-pb-cpedit]').first().click();
  await page.waitForSelector('[data-cp-dialog] [data-cp-range]');
  await page.click('[data-cp-dialog] [data-cp-range]');
  await page.waitForSelector('[data-pv-dialog] [data-pv-design="Entrance"]');
  ok(await page.evaluate(() => /Canopy/.test(document.querySelector('[data-pv-design="Entrance"] option').textContent)), 'the view properties offer Primary (Canopy) and Porch for Entrance');
  await page.selectOption('[data-pv-design="Entrance"]', 'Porch');
  await shot('3-view-properties');
  await page.click('[data-pv-ok]'); await settled();
  await page.locator('[data-pb-copy]').first().click(); await settled();
  const copyWalls = await planWalls();
  ok(copyWalls === 6, 'the copy set to Porch shows the walls (6)', copyWalls);
  await shot('4-copy-porch');
  // back to the first plan
  await page.evaluate(() => { const b = document.querySelector('[data-pb-plan]') || document.querySelector('[data-cp-back]'); b?.click(); });
  await settled();
  const back = await page.evaluate(() => window.bimcraftPicture.ext.S.callout || null);
  if (back) { await page.evaluate(() => window.bimcraftPicture.ext.backToParent?.()); await settled(); }
  const firstWalls = await planWalls();
  ok(firstWalls === 4, 'the first plan still shows 4 walls (the two differ)', firstWalls);

  console.log('== 3. door schedule counts the door only after Make primary on Porch');
  const doors = () => page.evaluate(async (E) => { const SD = await import(E + 'schedule-data.js'); const ed = window.bimcraftPicture.ext.ed(); const r = SD.modelSchedules(ed, { t: (k) => k }).all.doors; return (r.rows || []).reduce((a, row) => a + (Number(row.count ?? row.qty ?? row[row.length - 1]) || 1), 0); }, E).catch((e) => 'err ' + e.message);
  const d0 = await doors();
  await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-makeprimary]'); await settled();
  const d1 = await doors();
  console.log('   door schedule rows before / after:', d0, d1);
  ok(d0 === 0 && d1 === 1, 'the door schedule gains the door after Make primary', d0 + ' -> ' + d1);
  S = await sets();
  ok(S[0].primary === 'Porch', 'Porch is primary', JSON.stringify(S));

  console.log('== 4. Accept primary, one Undo');
  const changesBefore = await page.evaluate(() => window.bimcraftPicture.ext.ed().changes.length);
  await page.click('[data-dopt-accept="Entrance"]'); await settled();
  S = await sets();
  ok(S.length === 0, 'the set is gone', JSON.stringify(S));
  ok(await page.evaluate(() => /Accepted: 5 element\(s\) kept, 0 deleted/.test(document.querySelector('[data-status]').textContent)), 'status says 5 kept, 0 deleted', await page.evaluate(() => document.querySelector('[data-status]').textContent));
  ok(await page.evaluate((n) => window.bimcraftPicture.ext.ed().changes.length === n + 1, changesBefore), 'accept is one undo step');
  await page.click('[data-act="undo"]'); await settled();
  S = await sets();
  ok(S.length === 1 && S[0].options.find((o) => o[0] === 'Porch')[1] === 5, 'one Undo brings the set and the 5 elements back', JSON.stringify(S));

  console.log('== 5. Save as IFC, reopen');
  const bytes = await page.evaluate(async () => { const ed = window.bimcraftPicture.ext.ed(); const u = ed.api.SaveModel(ed.mid); return Array.from(u); });
  ok(bytes.length > 1000, 'the file saved', bytes.length);
  const text = Buffer.from(bytes).toString('latin1');
  ok(/CadCraft_DesignOptions/.test(text) && (text.match(/CadCraft_DesignOption'/g) || []).length >= 1, 'the IFC text carries the two property sets');
  const kept = await page.evaluate(async (arr) => {
    const E = '/assets/apps/bimcraft/dev/';
    const { ModelWriter } = await import(E + 'model-write.js'); const DO = await import(E + 'design-options.js');
    const ed = window.bimcraftPicture.ext.ed();
    const mid = ed.api.OpenModel(new Uint8Array(arr), { COORDINATE_TO_ORIGIN: false });
    try { const w = new ModelWriter(ed.W, ed.api, mid); return DO.readSets(w).map((s) => ({ set: s.set, primary: s.primary, options: s.options.map((o) => [o.name, o.count]) })); } finally { ed.api.CloseModel(mid); }
  }, bytes);
  ok(kept.length === 1 && kept[0].primary === 'Porch' && kept[0].options.find((o) => o[0] === 'Porch')[1] === 5, 'reopened file: set, options, primary and membership as before', JSON.stringify(kept));
} catch (e) {
  fail++; console.log('  FAIL exception: ' + e.message);
  await shot('error').catch(() => {});
}
const real = problems.filter((x) => !/status of 429/.test(x));
ok(real.length === 0, 'no console errors (a 429 on a resource is the site rate limit)', real.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
