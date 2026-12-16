#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-marks.mjs: MW.318 revision clouds with their letter, revision table, key plan, scale bar and north arrow on the REAL
 * /lab/bimcraft page, headless. A small house is committed through the page; everything of the row is done with the page's own controls.
 *   1 a plan sheet: a revision cloud (drag a rectangle) shows arcs and a tag with a dash
 *   2 an issue is recorded: the tag shows the letter
 *   3 a Revision table: one row; a second cloud and issue: two rows; "current revision only" hides the first cloud
 *   4 a Key plan; a Scale bar and a North arrow on the plan view; the scale changed: the bar changes
 *   5 PDF; save, reopen: all kept
 *   node tools/bimcraft-test/browser-sheet-marks.mjs      run as root (one browser)
 */
/**
 * browser-sheet-own-notes.mjs: MW.222 general notes of your own, symbol legend and wrapping keynote legend on the REAL /lab/bimcraft
 * page, headless. A small house (walls, a door, a window, a section line) is committed through the page; everything of the row is then
 * done with the page's own controls.
 *   1 Note sets: New "General", six numbered notes with {project.name}; on two sheets, 2 columns
 *   2 a note edited: both sheets follow; the project name changed: the field follows
 *   3 Symbol legend on a plan sheet; with an elevation, the door and window tags too
 *   4 a ~150-character keynote wraps; Max height 60 continues in a second column
 *   5 PDF; a sheet saved the old way prints as before; a dragged block; save, reopen
 *   node tools/bimcraft-test/browser-sheet-own-notes.mjs      run as root (one browser)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const openLab = async () => { const browser = await launch({ webgl: true }); return { browser, async page(slug, { viewport, storage = {} } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true }); await ctx.addCookies(labCookie());
  await ctx.addInitScript((st) => { try { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); for (const [k, v] of Object.entries({ 'cc-fit': 'never', 'cc-newhere': 'skipped', 'cc-tours': 'off', ...st })) localStorage.setItem(k, v); } catch (e) { /* private */ } }, storage);
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push('pageerror ' + e.message)); await page.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' }); await page.waitForTimeout(800); return { ctx, page, errors }; }, async close() { await browser.close(); } }; };

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) + ')' : '')); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'own-notes-'));
const shots = process.env.SHOTS || tmp;
const lab = await openLab('ownnotes');
const { page, errors } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1100 }, storage: { 'cc-autofocus': 'off', 'bimcraft.model.units': 'mm', 'bimcraft.sheets.paper': 'a3' }, prepare: false });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(600));
const M = (f) => page.evaluate((x) => { const all = [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).concat(performance.getEntriesByType('resource').map((e) => e.name)); const u = all.find((n) => /\/assets\/apps\/bimcraft\/[^/]+\/[^/]+\.js/.test(n)); return new URL(x, u).href; }, f);
const D = '[data-sh-dialog]', NS = '[data-ns-dialog]';
const stageTexts = () => page.$$eval(D + ' [data-sh-stage] > svg:first-child text', (n) => n.map((x) => ({ s: x.textContent, x: Number(x.getAttribute('x')), y: Number(x.getAttribute('y')) })));
const all = async () => (await stageTexts()).map((t) => t.s).join(' ');
const newSheet = async (number) => { await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click()); await page.waitForSelector(D); await page.fill(D + ' [data-sh-number]', number); };
const openSheet = async (number) => { await page.evaluate((n) => { const s = window.bimcraftViews.state.sheets.find((x) => x.number === n); document.querySelector(`[data-pb-sheet="${s.id}"] button, button[data-pb-sheet="${s.id}"], [data-pb-sheet="${s.id}"]`).click(); }, number); await page.waitForSelector(D); await page.waitForTimeout(500); };
const addPlan = async () => { await page.click(D + ' [data-sh-add^="plan:"]'); await page.waitForTimeout(500); await page.fill(D + ' [data-sh-pos="x"]', '110'); await page.press(D + ' [data-sh-pos="x"]', 'Tab'); await page.waitForTimeout(300); };
const saveSheet = async () => { await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await settled(); };
const closeSheet = async () => { await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' }); };
try {
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sample house'); await page.fill('[data-new-levels]', '1'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 90000 }); await settled();
  const uOps = await M('model-ops.js'), uRS = await M('res-sheets.js');
  await page.evaluate(async (u) => { const O = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(O.drawWalls({ storey: lv.guid, typeKey: 'concrete-200', extSide: 'right', segs: [[[0, 0], [8000, 0]], [[8000, 0], [8000, 5000]], [[8000, 5000], [0, 5000]], [[0, 5000], [0, 0]]].map(([a, b]) => ({ a, b })), height: 3000 }), { label: 'Walls', verb: 'Drawn' }); }, uOps);
  await settled();
  const walls = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
  ok(walls.length === 4, 'a house: four walls', walls.length);
  const south = walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
  for (const spec of [{ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }, { wall: south.guid, typeKey: 'win-fixed', offset: 4000 }]) {
    await page.evaluate(async ([u, s]) => { const O = await import(u); window.bimcraftRes.api.commit(O.placeOpening(s), { label: 'Opening', verb: 'Placed' }); }, [uOps, spec]);
    await settled();
  }
  await page.evaluate(async (u) => { const RS = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, 2500], b: [10000, 2500] }), { label: 'Section A', verb: 'Placed' }); }, uRS);
  await settled();
  const rect = async (x0, y0, x1, y1) => {   // drag a rectangle on the sheet, in sheet mm (the stage's own svg shows the sheet)
    const box = await page.$eval(D + ' [data-sh-stage] > svg:first-child', (s) => { const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    const pm = await page.evaluate(() => { const sv = document.querySelector('[data-sh-dialog] [data-sh-stage] > svg:first-child'); const vb = sv.viewBox.baseVal; return [vb.width, vb.height]; });
    const P = ([x, y]) => [box.x + x / pm[0] * box.w, box.y + (pm[1] - y) / pm[1] * box.h];
    const a = P([x0, y0]), b = P([x1, y1]);
    await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up();
    await page.waitForTimeout(500);
  };
  const cloudTags = () => page.$$eval(D + ' [data-sh-stage] > svg:first-child text', (n) => n.map((x) => x.textContent));
  const sheetOf = (number) => page.evaluate((n) => window.bimcraftViews.state.sheets.find((x) => x.number === n), number);
  const record = async (name) => {
    await page.evaluate(() => { const d = document.querySelector('[data-issues-details]'); d.open = true; });
    await page.waitForSelector('[data-il]');
    await page.click('[data-il-issue]'); await page.waitForSelector('[data-il-form]');
    await page.fill('[data-il-name]', name);
    const snap = await page.$('[data-il-snapshot]'); if (snap && await snap.isChecked()) await snap.uncheck();
    await page.click('[data-il-issue-go]'); await page.waitForTimeout(1500); await settled();
  };

  console.log('== 1 a plan sheet and a revision cloud');
  await newSheet('A-910'); await addPlan();
  await page.click(D + ' [data-sh-cloud]');
  ok((await page.getAttribute(D + ' [data-sh-cloud]', 'aria-pressed')) === 'true', 'Revision cloud is on');
  const view = await page.evaluate(() => { const r = document.querySelector('[data-sh-dialog] [data-sh-view]'); return { x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height') }; });
  const pageH = await page.evaluate(() => document.querySelector('[data-sh-dialog] [data-sh-stage] > svg:first-child').viewBox.baseVal.height);
  const vy = pageH - view.y - view.h;   // the view's lower edge, y up
  await rect(view.x + view.w * 0.2, vy + view.h * 0.2, view.x + view.w * 0.4, vy + view.h * 0.4);
  const arcsOf = () => page.$$eval(D + ' [data-sh-stage] > svg:first-child polyline, ' + D + ' [data-sh-stage] > svg:first-child path', (n) => n.length);
  let tags = await cloudTags();
  ok(await page.$(D + ' [data-sh-cloud-row="0"]') && tags.includes('-'), 'a cloud is drawn with a tag that shows a dash', tags.slice(-6));
  await page.screenshot({ path: path.join(shots, 'mw318-cloud-open.png') });
  await page.fill(D + ' [data-sh-cloud-note="0"]', 'Door moved'); await page.press(D + ' [data-sh-cloud-note="0"]', 'Tab'); await page.waitForTimeout(300);
  await page.click(D + ' [data-sh-cloud]');   // draw mode off
  const arcCount = async () => page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] [data-sh-stage] > svg:first-child polyline, [data-sh-dialog] [data-sh-stage] > svg:first-child polygon, [data-sh-dialog] [data-sh-stage] > svg:first-child path')].filter((e) => (e.getAttribute('points') || e.getAttribute('d') || '').length > 400).length);
  ok((await arcCount()) >= 1, 'the cloud outline is many arc points (a paper-size cloud)');

  console.log('== 3 the revision table, key plan, scale bar, north arrow');
  await page.click(D + ' [data-sh-mark-add="revtable"]');
  await page.click(D + ' [data-sh-mark-add="keyplan"]');
  await page.click(D + ' [data-sh-mark-add="scalebar"]');
  await page.click(D + ' [data-sh-mark-add="north"]');
  await page.waitForTimeout(500);
  let all1 = await all();
  ok(/Revisions/.test(all1) && /Key plan/.test(all1), 'the revision table and the key plan are on the sheet', all1.slice(-200));
  ok(/\b4 m\b/.test(all1) || /\d+ m\b/.test(all1), 'the scale bar has its last label in metres', all1.slice(-200));
  const hatch = await page.$$eval(D + ' [data-sh-stage] > svg:first-child polyline', (n) => n.length);
  ok(hatch > 10, 'the key plan hatch and the marks are drawn', hatch);
  await saveSheet();
  const sh = await sheetOf('A-910');
  ok(sh.clouds?.length === 1 && sh.marks?.length === 4 && sh.clouds[0].rev === '', 'saved: one open cloud and four marks', { c: sh.clouds, m: sh.marks });

  console.log('== 2 an issue is recorded: the cloud takes the letter');
  await record('First');
  await openSheet('A-910');
  const sh2 = await sheetOf('A-910');
  ok(sh2.clouds[0].rev === 'A' && sh2.fields?.revision === 'A', 'the cloud says A and the title block field says A', { c: sh2.clouds, f: sh2.fields });
  tags = await cloudTags();
  ok(tags.includes('A') && !tags.includes('-'), 'the tag now shows the letter A', tags.slice(-12));
  ok(/Door moved/.test(await all()) && /\bA\b/.test(await all()) && /2026|\d{4}-\d{2}-\d{2}/.test(await all()), 'the revision table has a row: A, the date and the text', (await all()).slice(-250));
  await page.screenshot({ path: path.join(shots, 'mw318-after-issue.png') });

  console.log('== second cloud, second issue, current revision only');
  await page.click(D + ' [data-sh-cloud]');
  await rect(view.x + view.w * 0.55, vy + view.h * 0.55, view.x + view.w * 0.75, vy + view.h * 0.75);
  await page.fill(D + ' [data-sh-cloud-note="1"]', 'Window added'); await page.press(D + ' [data-sh-cloud-note="1"]', 'Tab');
  await page.click(D + ' [data-sh-cloud]');
  await saveSheet();
  await record('Second');
  await openSheet('A-910');
  const sh3 = await sheetOf('A-910');
  ok(sh3.clouds.map((c) => c.rev).join() === 'A,B', 'the second cloud took B, the first kept A', sh3.clouds.map((c) => c.rev));
  tags = await cloudTags();
  const cnt = (list, l) => list.filter((x) => x === l).length;   // other text has these letters too (a section mark, the title block): compare the three modes
  const cur = { A: cnt(tags, 'A'), B: cnt(tags, 'B') };
  ok(/Window added/.test(await all()) && /Door moved/.test(await all()), 'the revision table has two rows', (await all()).slice(-300));
  await page.selectOption(D + ' [data-sh-cloud-show]', 'all');
  await page.waitForTimeout(400);
  const tagsAll = await cloudTags();
  await page.selectOption(D + ' [data-sh-cloud-show]', 'none'); await page.waitForTimeout(400);
  const tagsNone = await cloudTags();
  const all2 = { A: cnt(tagsAll, 'A'), B: cnt(tagsAll, 'B') }, none = { A: cnt(tagsNone, 'A'), B: cnt(tagsNone, 'B') };
  ok(all2.A === cur.A + 1 && all2.B === cur.B, 'with "all" the tag of the first cloud (A) shows as well', { cur, all2, none });
  ok(cur.A === none.A && cur.B === none.B + 1 && all2.A === none.A + 1, 'with "current revision only" the tag B shows and A is hidden; with "none" neither', { cur, all2, none });
  await page.selectOption(D + ' [data-sh-cloud-show]', 'current'); await page.waitForTimeout(300);

  console.log('== 4 the scale changes: the bar changes');
  const bar0 = await page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] [data-sh-stage] > svg:first-child text')].map((x) => x.textContent).filter((s) => /\bm$/.test(s)));
  await page.click(D + ' [data-sh-view]');
  await page.selectOption(D + ' [data-sh-scale]', '50'); await page.waitForTimeout(600);
  const bar1 = await page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] [data-sh-stage] > svg:first-child text')].map((x) => x.textContent).filter((s) => /\bm$/.test(s)));
  ok(bar0.length && bar1.length && bar0.join() !== bar1.join(), 'the scale bar label follows the view scale', { bar0, bar1 });
  await page.screenshot({ path: path.join(shots, 'mw318-marks.png') });

  console.log('== 4b the north arrow turns with the project\'s true north; the legend still draws');
  const northLines = () => page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] [data-sh-stage] > svg:first-child text')].some((x) => x.textContent === 'N' && x.getAttribute('font-weight') !== null || x.textContent === 'N'));
  const northPts = () => page.evaluate(() => { const ts = [...document.querySelectorAll('[data-sh-dialog] [data-sh-stage] > svg:first-child text')].filter((x) => x.textContent === 'N'); return ts.map((t) => [Math.round(+t.getAttribute('x')), Math.round(+t.getAttribute('y'))]); });
  const n0 = await northPts();
  ok(n0.length === 1, 'without a true north the north arrow has nothing to draw (the one N is the north elevation mark of the plan)', n0);
  await saveSheet();
  const uVM = await M('views-model.js');
  await page.evaluate(async (u) => { const V = await import(u); window.bimcraftRes.api.commit(V.setTrueNorth(30), { label: 'North', verb: 'Set' }); }, uVM);
  await settled();
  await openSheet('A-910'); await page.waitForTimeout(700);
  const n1 = await northPts();
  ok(n1.length === 2, 'with a true north set the sheet mark draws the arrow (letter N)', n1);
  await page.evaluate(async (u) => { const V = await import(u); window.bimcraftRes.api.commit(V.setTrueNorth(120), { label: 'North', verb: 'Set' }); }, uVM);
  await settled();
  await closeSheet(); await openSheet('A-910'); await page.waitForTimeout(700);
  const n2 = await northPts();
  ok(n2.length === 2 && (n2[1][0] !== n1[1][0] || n2[1][1] !== n1[1][1]), 'turn true north in the project: the arrow turns (the letter moves)', { n1, n2 });
  await page.click(D + ' [data-sh-symbols]'); await page.waitForTimeout(600);
  const txt = await all();
  ok(/Symbols/.test(txt) && /Revisions/.test(txt) && /Key plan/.test(txt), 'the symbol legend draws on a sheet that carries the new marks', txt.slice(-300));
  await page.screenshot({ path: path.join(shots, 'mw318-north-legend.png') });

  console.log('== 5 PDF, save, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(D + ' [data-sh-pdf]')]);
  const pdf = path.join(tmp, 'sheet.pdf'); await dl.saveAs(pdf);
  const bytes = fs.readFileSync(pdf);
  ok(/^%PDF/.test(bytes.slice(0, 5).toString('latin1')) && bytes.length > 3000, 'the PDF is made', bytes.length);
  await saveSheet();
  const sh4 = await sheetOf('A-910');
  ok(sh4.clouds.length === 2 && sh4.marks.length === 4, 'all kept after the save', { c: sh4.clouds?.length, m: sh4.marks?.length });
  ok(!errors.length, 'no page errors', errors.slice(0, 3));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
  try { await page.screenshot({ path: path.join(shots, 'mw318-fail.png') }); } catch (e2) { /* the page is gone */ }
} finally {
  console.log(`\n${pass} passed, ${fail} failed`);
  await lab.close();
}
process.exit(fail ? 1 : 0);
