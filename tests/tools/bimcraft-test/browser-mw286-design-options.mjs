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
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, locale: 'en-US' });
const problems = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) problems.push('console: ' + m.text()); });
// a 404 on an add-on's language or help file for the site's language (zh has no print3d / electrical file) is a gap of that add-on, not of this page: any other 404 still fails
page.on('response', (r) => { if (r.status() === 404 && !/\/(lang\/[\w-]+\.json|help\/help\.[\w-]+\.js)(\?|$)/.test(r.url())) problems.push('404: ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)); });
page.on('pageerror', (e) => { if (e.message !== 'Unexpected end of input') problems.push('pageerror: ' + e.message); });
const E = '/assets/apps/bimcraft/dev/';
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = async () => { await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 }); await page.waitForTimeout(500); };
const planWalls = () => page.evaluate(() => (window.bimcraftPlan.view.scene.walls || []).length);
const planSyms = () => page.evaluate(() => (window.bimcraftPlan.view.scene.symbols || []).length);
const sets = () => page.evaluate(() => window.bimcraftDesignOptions.sets().map((s) => ({ set: s.set, primary: s.primary, count: s.count, options: s.options.map((o) => [o.name, o.count, o.primary]) })));
const panel = async () => { if (!(await page.evaluate(() => document.querySelector('[data-mw286-details]').open))) await page.click('[data-mw286-details] > summary'); };
/** Duplicate option (--duplicate): the four acceptance steps, on the house with four main-model walls. */
async function duplicateFlow() {
  console.log('== D1. Canopy: two walls, a door, a slab and a dimension; Duplicate to Porch');
  const canvas = () => page.evaluate(() => document.querySelector('[data-canvas]').viewer.selection.size);
  const status = () => page.evaluate(() => document.querySelector('[data-status]').textContent);
  await panel();
  await page.fill('[data-dopt-newset]', 'Entrance'); await page.fill('[data-dopt-newfirst]', 'Canopy');
  await page.click('[data-dopt-addset]'); await settled();
  await page.click('[data-dopt-row="Entrance/Canopy"] [data-dopt-edit]'); await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels[0];
    A.commit(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [2000, -2000], b: [6000, -2000] }, { a: [6000, -2000], b: [6000, -400] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Canopy walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    const front = A.S.data.walls.find((w) => Math.abs(w.a[1] + 2000) < 1 && Math.abs(w.b[1] + 2000) < 1);
    A.commit(OPS.placeOpening({ wall: front.guid, typeKey: 'door-single', offset: 1500, width: 900, height: 2100 }), { label: 'Door', verb: 'Placed' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), SL = await import(E + 'model-slabs.js'), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0];
    A.commit(OPS.op((w) => { const r = SL.addFloor(w, { storey: w.byGuid(lv.guid), seed: [4000, 3000] }); return { id: r.id, ids: [r.id] }; }), { label: 'Slab', verb: 'Placed' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const WD = await import(E + 'wall-dimensions.js'), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0];
    const front = A.S.data.walls.find((w) => Math.abs(w.a[1] + 2000) < 1 && Math.abs(w.b[1] + 2000) < 1);
    A.commit(WD.saveWallDimension({ refs: [{ wall: front.guid, reference: 'exterior', station: 0.1 }, { wall: front.guid, reference: 'interior', station: 0.1 }], axis: 'aligned', view: 'plan:' + lv.guid, level: lv.guid }), { label: 'Dimension', verb: 'Placed' });
  }, E);
  await settled();
  await page.click('[data-dopt-row="Entrance/Canopy"] [data-dopt-edit]'); await settled();
  const count = async (o) => (await sets())[0].options.find((x) => x[0] === o)?.[1];
  const n1 = await count('Canopy');
  ok(n1 === 6, 'Canopy holds 6 (two walls, door, opening, slab, dimension)', n1);
  const walls = (o) => page.evaluate(async ([E, o]) => {
    const DO = await import(E + 'design-options.js'), MW = await import(E + 'model-walls.js'), { ModelWriter } = await import(E + 'model-write.js');
    const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), mine = new Set(DO.guidsOf(w, 'Entrance', o));
    return MW.readWalls(w).filter((x) => mine.has(x.guid)).map((x) => ({ guid: x.guid, a: x.a.map(Math.round), b: x.b.map(Math.round) }));
  }, [E, o]);
  await panel();
  await page.click('[data-dopt-row="Entrance/Canopy"] [data-dopt-dup]');
  await page.waitForSelector('[data-dopt-dupname]');
  ok(await page.inputValue('[data-dopt-dupname]') === 'Canopy 2', 'the name offered is Canopy 2', await page.inputValue('[data-dopt-dupname]'));
  await page.fill('[data-dopt-dupname]', 'Porch');
  await shot('d1-name');
  const changes0 = await page.evaluate(() => window.bimcraftPicture.ext.ed().changes.length);
  await page.press('[data-dopt-dupname]', 'Enter'); await settled();
  console.log('   status:', await status());
  ok(/Duplicated Canopy as Porch: 6 element/.test(await status()) && !/Not copied/.test(await status()), 'the status says 6 elements, nothing left out', await status());
  ok(await page.evaluate((n) => window.bimcraftPicture.ext.ed().changes.length === n + 1, changes0), 'one undo step');
  ok(await count('Porch') === 6 && await count('Canopy') === 6, 'Porch and Canopy hold 6 each', JSON.stringify(await sets()));
  await shot('d1-duplicated');

  console.log('== D2. Select shows the same count; a wall moved in Porch leaves Canopy unchanged');
  const pick = async (o) => { await panel(); await page.click(`[data-dopt-row="Entrance/${o}"] [data-dopt-edit]`); await settled(); await panel(); await page.click(`[data-dopt-row="Entrance/${o}"] [data-dopt-select]`); await settled(); const n = await canvas(); await panel(); await page.click(`[data-dopt-row="Entrance/${o}"] [data-dopt-edit]`); await settled(); return n; };
  const sc = await pick('Canopy'), sp = await pick('Porch');
  ok(sp === sc && sp > 0, 'Select picks as many in Porch as in Canopy', sc + ' / ' + sp);
  const c0 = JSON.stringify(await walls('Canopy'));
  await panel(); await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-edit]'); await settled();
  const moved = await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), SQ = await import(E + 'wall-square.js'), A = window.bimcraftPicture.ext;
    const DO = await import(E + 'design-options.js'), { ModelWriter } = await import(E + 'model-write.js');
    const ed = A.ed(), mine = new Set(DO.guidsOf(new ModelWriter(ed.W, ed.api, ed.mid), 'Entrance', 'Porch'));
    const front = A.S.data.walls.find((w) => mine.has(w.guid) && Math.abs(w.a[1] + 2000) < 1 && Math.abs(w.b[1] + 2000) < 1);
    A.commit(OPS.changeWallsBy(front.guid, (walls) => SQ.squareMove(walls, front.guid, -800)), { label: 'Move', verb: 'Moved' });
    return front.guid;
  }, E);
  await settled();
  const porchNow = (await walls('Porch')).find((x) => x.guid === moved);
  ok(porchNow && Math.abs(Math.abs(porchNow.a[1] + 2000) - 800) < 2, 'the Porch wall moved 800', JSON.stringify(porchNow));
  ok(JSON.stringify(await walls('Canopy')) === c0, 'the Canopy walls are unchanged', JSON.stringify([c0, await walls('Canopy')]));
  await panel(); await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-edit]'); await settled();

  console.log('== D3. two plan copies, Canopy and Porch, on one sheet');
  const lvl = await page.evaluate(() => window.bimcraftPicture.ext.S.data.levels[0].guid);
  await page.evaluate(async ([E, lvl]) => {
    const VC = await import(E + 'view-copies.js'), A = window.bimcraftPicture.ext;
    for (const name of ['A Plan Canopy', 'B Plan Porch']) A.commit(VC.duplicateView({ of: 'plan:' + lvl, mode: 'own', name }), { label: name, verb: 'Made' });
  }, [E, lvl]);
  await settled();
  await page.waitForSelector('[data-pb-cpedit]', { timeout: 20000 });
  await page.locator('[data-pb-cpedit]').nth(1).click();
  await page.waitForSelector('[data-cp-dialog] [data-cp-range]');
  await page.click('[data-cp-dialog] [data-cp-range]');
  await page.waitForSelector('[data-pv-dialog] [data-pv-design="Entrance"]');
  await page.selectOption('[data-pv-dialog] [data-pv-design="Entrance"]', 'Porch');
  await page.click('[data-pv-ok]'); await settled();
  await page.evaluate(async ([E]) => {
    const VM = await import(E + 'views-model.js'), VC = await import(E + 'view-copies.js'), { ModelWriter } = await import(E + 'model-write.js');
    const A = window.bimcraftPicture.ext, ed = A.ed(), list = VC.readCopies(new ModelWriter(ed.W, ed.api, ed.mid)).sort((a, b) => a.name.localeCompare(b.name));
    A.commit(VM.saveSheet({ number: 'A201', title: 'Entrance options', paper: 'a3', views: list.map((c, i) => ({ kind: 'callout', ref: c.id, x: 70 + i * 185, y: 150, ratio: 100 })) }), { label: 'Sheet', verb: 'Made' });
  }, [E]);
  await settled();
  await page.locator('[data-pb-sheet]', { hasText: 'Entrance options' }).click();
  await page.waitForSelector('[data-sh-view="1"]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(2000);
  // what each view draws: the shapes lying inside its frame, placed from the frame's corner (screen pixels)
  const drawn = await page.evaluate(() => {
    const frames = [0, 1].map((i) => document.querySelector(`[data-sh-view="${i}"]`)), stage = frames[0].closest('svg.bc-sh-ov').parentElement;
    const shapes = [...stage.querySelectorAll('svg:not(.bc-sh-ov) :is(path, polygon, polyline, line, rect)')].map((n) => n.getBoundingClientRect());
    return frames.map((f) => { const F = f.getBoundingClientRect(); return shapes.filter((r) => r.left >= F.left - 1 && r.right <= F.right + 1 && r.top >= F.top - 1 && r.bottom <= F.bottom + 1).map((r) => [r.left - F.left, r.top - F.top, r.width, r.height].map((v) => Math.round(v)).join()).sort(); });
  });
  console.log('   shapes per view:', drawn[0].length, drawn[1].length);
  await shot('d3-sheet');
  ok(drawn[0].length > 4 && drawn[1].length > 4 && JSON.stringify(drawn[0]) !== JSON.stringify(drawn[1]), 'the two views on the sheet differ', drawn[0].length + ' / ' + drawn[1].length);
  await page.keyboard.press('Escape'); await settled();

  console.log('== D4. one Undo removes Porch; Redo; save the IFC and reopen');
  await page.evaluate(() => { document.querySelector('[data-sh-close]')?.click(); });
  const names = async () => (await sets())[0].options.map((o) => o[0] + ':' + o[1]).join();
  // back to just after the duplicate: take back the sheet, the view choice, the two copies and the wall move, then the duplicate itself
  await page.evaluate(async (n) => { const ed = window.bimcraftPicture.ext.ed(); while (ed.changes.length > n + 1) { document.querySelector('[data-act="undo"]').click(); await new Promise((r) => setTimeout(r, 1500)); } }, changes0);
  await settled();
  ok(await names() === 'Canopy:6,Porch:6', 'before the last Undo both options are there', await names());
  await page.click('[data-act="undo"]'); await settled();
  ok(await names() === 'Canopy:6', 'one Undo removes Porch and its copies', await names());
  await page.click('[data-act="redo"]'); await settled();
  ok(await names() === 'Canopy:6,Porch:6', 'Redo brings Porch back', await names());
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]);
  const file = path.join('tmp', 'mw286-saved.ifc'); fs.mkdirSync('tmp', { recursive: true }); await dl.saveAs(file);
  await page.waitForFunction(() => /Saved|saved/.test(document.querySelector('[data-status]')?.textContent || '') || !!window.bimcraftPicture?.ext, null, { timeout: 60000 });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => (window.bimcraftDesignOptions?.sets().length || 0) === 1, null, { timeout: 90000 });
  await settled();
  ok(await names() === 'Canopy:6,Porch:6', 'Save, then open the saved IFC: both options with their members', await names());
  await panel();
  await shot('d4-reopened');
}

try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'House'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  // (the status words follow the page's language: wait for the plan itself)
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

  if (process.argv.includes('--duplicate')) { await duplicateFlow(); throw new Error('@done'); }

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
  ok(S[0].options.find((o) => o[0] === 'Porch')[1] === 4, 'Porch holds the 2 walls, the door and its opening (4)', JSON.stringify(S));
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

  console.log('== 6. sections and elevations follow the view\'s own choice');
  await page.evaluate(async (E) => {
    const RS = await import(E + 'res-sheets.js'), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0];
    A.commit(RS.placeSectionLine({ level: lv.guid, a: [3000, -3000], b: [3000, 7000], depth: 0 }), { label: 'Section', verb: 'Placed' });
  }, E);
  await settled();
  const evItems = () => page.evaluate(() => ({ walls: document.querySelectorAll('[data-ev-svg] [data-ev-wall]').length, lines: [...document.querySelectorAll('[data-ev-svg] .ev-ln')].reduce((a, n) => a + (n.getAttribute('d') || n.outerHTML).length, 0), cuts: document.querySelectorAll('[data-ev-svg] .ev-cut').length }));
  const openView = async (sel) => { await page.evaluate((s) => document.querySelector(s).click(), sel); await page.waitForSelector('[data-ev-svg]'); await settled(); };
  const closeView = async () => { await page.click('[data-ev-close]'); await settled(); };
  const choose = async (key, value) => {
    await page.evaluate((k) => document.querySelector(`[data-pb-projected="${k}"]`).click(), key);
    await page.waitForSelector('[data-pj-dialog] [data-pv-design="Entrance"]');
    await page.selectOption('[data-pj-dialog] [data-pv-design="Entrance"]', value);
    await page.click('[data-pj-save]'); await settled();
  };
  const secKey = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-pb-projected]')].find((n) => n.getAttribute('data-pb-projected').startsWith('section:')); return b?.getAttribute('data-pb-projected') || ''; });
  ok(!!secKey, 'the section is listed with its view settings', secKey);
  for (const [key, sel] of [['elevation:south', '[data-pb-elev="south"]'], [secKey, `[data-pb-section="${secKey.slice(8)}"]`]]) {
    const name = key.split(':')[0];
    await openView(sel); const a = await evItems(); await shot('6-' + name + '-primary'); await closeView();
    await choose(key, 'Porch');
    await openView(sel); const b = await evItems(); await shot('6-' + name + '-porch'); await closeView();
    console.log('   ' + name + ' primary / Porch:', JSON.stringify(a), JSON.stringify(b));
    ok(b.lines + b.cuts > a.lines + a.cuts, name + ': the Porch choice draws the porch, the primary does not', JSON.stringify([a, b]));
    if (name === 'elevation') ok(b.walls > a.walls, 'elevation: the porch walls can be picked only when shown', JSON.stringify([a, b]));
    await choose(key, '');
    await openView(sel); const c = await evItems(); await closeView();
    ok(c.lines === a.lines && c.cuts === a.cuts && c.walls === a.walls, name + ': back to Primary, as before', JSON.stringify([a, c]));
  }

  console.log('== 7. the 3D view follows its own choice; a saved 3D view keeps it');
  const hidden3d = () => page.evaluate(() => document.querySelector('[data-canvas]').viewer?.vis.options.size ?? -1);
  await panel();
  const h0 = await hidden3d();
  ok(h0 > 0, '3D, primary: the porch elements are left out', h0);
  await page.selectOption('[data-dopt-view3d="Entrance"]', 'Porch'); await settled();
  const h1 = await hidden3d();
  ok(h1 === 0, '3D set to Porch: nothing left out', h1);
  ok(await page.evaluate(() => window.bimcraftDesignOptions.get3d()?.Entrance === 'Porch'), 'the 3D choice is what a saved view takes');
  await shot('7-3d-porch');
  await page.evaluate(() => window.bimcraftDesignOptions.set3d(null)); await settled();
  ok(await hidden3d() === h0, 'back to the primary: left out again', await hidden3d());

  // 0.15: a saved 3D view keeps its choice, through Save as IFC and open (checked in step 5 below)
  await page.selectOption('[data-dopt-view3d=\"Entrance\"]', 'Porch'); await settled();
  if (!(await page.isVisible('[data-view-name]'))) await page.click('[data-toolbar] [data-saved-views]');
  await page.fill('[data-view-name]', 'Porch 3D'); await page.click('[data-view-save]'); await page.waitForTimeout(700); await settled();
  // Save as IFC and open the bytes again, while the set still exists (Accept primary later deletes it, and its choice with it)
  const reopened = await page.evaluate(async () => {
    const E = '/assets/apps/bimcraft/dev/', V = await import(E + 'views-bim.js'), ed = window.bimcraftPicture.ext.ed(), bytes = ed.api.SaveModel(ed.mid);
    const mid = ed.api.OpenModel(new Uint8Array(bytes), { COORDINATE_TO_ORIGIN: false });
    try { return V.readViews(ed.api, mid).views.map((v) => [v.name, JSON.stringify(v.designChoice || null)]); } finally { ed.api.CloseModel(mid); }
  });
  ok(reopened.some((v) => v[0] === 'Porch 3D' && v[1] === '{"Entrance":"Porch"}'), 'Save as IFC and open the bytes: the saved 3D view "Porch 3D" still has its Porch choice', JSON.stringify(reopened));
  await page.evaluate(() => window.bimcraftDesignOptions.set3d(null)); await settled();
  await page.locator('[data-view-row] [data-view-go]', { hasText: /^Porch 3D$/ }).click(); await page.waitForTimeout(700); await settled();
  ok(await page.evaluate(() => window.bimcraftDesignOptions.get3d()?.Entrance === 'Porch') && await hidden3d() === 0, 'a saved 3D view "Porch 3D": opening it brings the Porch choice back (nothing left out)');
  await page.evaluate(() => window.bimcraftDesignOptions.set3d(null)); await settled();

  console.log('== 8. a note written while Porch is edited shows only where Porch shows');
  const notes = () => page.evaluate(() => (window.bimcraftPlan.view.scene.annos || []).length);
  const editPorch = async () => { await panel(); await page.click('[data-dopt-row="Entrance/Porch"] [data-dopt-edit]'); await settled(); };
  const n0 = await notes();
  await editPorch();
  await page.evaluate(async (E) => {
    const PA = await import(E + 'plan-annos.js'), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0];
    A.commit(PA.savePlanAnno({ kind: 'text', p: [3000, -3000], text: 'Porch step', view: 'plan:' + lv.guid, level: lv.guid }), { label: 'Note', verb: 'Placed' });
  }, E);
  await settled();
  const n1 = await notes();
  await shot('8-note-editing');
  await editPorch(); // stop
  const n2 = await notes();
  ok(n1 === n0 + 1 && n2 === n0, 'the note is drawn while Porch shows and not in the primary plan', [n0, n1, n2].join());
  await editPorch(); const n3 = await notes(); await editPorch();
  ok(n3 === n0 + 1, 'and is drawn again when Porch shows', n3);

  console.log('== 9. quantities and the export report follow the primary option (finish-0.15)');
  {
    const E9 = '/assets/apps/bimcraft/dev/';
    // a floor drawn through the model writer, held by Porch (not primary): the floors schedule leaves it out; moved to the main model it is listed
    const q = await page.evaluate(async (E) => {
      const SD = await import(E + 'schedule-data.js'), FL = await import(E + 'model-floors.js'), OPS = await import(E + 'model-ops.js'), DO = await import(E + 'design-options.js'), { ModelWriter } = await import(E + 'model-write.js');
      const ed = window.bimcraftPicture.ext.ed(), listed = () => { const f = SD.modelSchedules(ed, { t: (k) => k }).all.floors; return f ? f.nums.length : 0; };
      const out = { before: listed() };
      let g = null;
      ed.modelChange(OPS.op((w) => { const r = FL.writeDrawnFloor(w, { storey: OPS.snapshotModel(ed).levels[0].guid, points: [[9000, 9000], [12000, 9000], [12000, 12000], [9000, 12000]], kind: 'concrete' }); g = [...r.made.keys()][0]; return r; }));
      out.main = listed();
      ed.modelChange(DO.assign([g], 'Entrance', 'Porch'));
      out.inPorch = listed();
      ed.modelChange(DO.toMain([g]));
      out.backInMain = listed();
      return out;
    }, E9).catch((e) => ({ err: e.message }));
    console.log('   floors listed: before / floor in main model / held by Porch / moved to main:', JSON.stringify(q));
    ok(!q.err && q.main === q.before + 1 && q.inPorch === q.before && q.backInMain === q.main, 'the floors schedule leaves out a floor held by an option that is not primary', JSON.stringify(q));
    await page.evaluate(() => window.bimcraftDesignOptions.set3d({}));
    await page.waitForTimeout(800);
    const nOpt = await page.evaluate(() => document.querySelector('[data-canvas]')?.viewer?.vis?.options?.size ?? -1);
    console.log('   elements of options the 3D view does not show:', nOpt);
    await page.evaluate(() => document.querySelector('[data-glb-export]').click());
    await page.waitForSelector('[data-xrev][open]', { timeout: 120000 }); await page.waitForSelector('[data-xrev-sha]');
    const left = (await page.textContent('[data-xrev-leftlist]')).replace(/\s+/g, ' ');
    ok(nOpt > 0 && /design options? the 3D view does not show/.test(left), 'the export report names the elements of options the view does not show', left.slice(0, 260));
    await shot('9-export-report');
    await page.click('[data-xrev-cancel]');
    await page.waitForTimeout(300);
  }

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
    try { const w = new ModelWriter(ed.W, ed.api, mid); const sets = DO.readSets(w).map((s) => ({ set: s.set, primary: s.primary, options: s.options.map((o) => [o.name, o.count]) })); return sets; } finally { ed.api.CloseModel(mid); }
  }, bytes);
  ok(kept.length === 1 && kept[0].primary === 'Porch' && kept[0].options.find((o) => o[0] === 'Porch')[1] === 5, 'reopened file: set, options, primary and membership as before', JSON.stringify(kept));
} catch (e) {
  if (e.message !== '@done') {
    fail++; console.log('  FAIL exception: ' + e.message);
    await shot('error').catch(() => {});
  }
}
const real = problems.filter((x) => !/status of 429/.test(x));
console.log('   429 lines set aside: ' + (problems.length - real.length));
ok(real.length === 0, 'no console errors (a 429 on a resource is the site rate limit)', real.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
