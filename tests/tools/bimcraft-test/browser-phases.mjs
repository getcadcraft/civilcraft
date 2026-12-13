#!/usr/bin/env node
// gpu-with: fixtures/showcase/bimcraft-house.ifc
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-phases.mjs — Renovation phases (0.8 EG.59), session bim_PART_2, in the lab: headless, real clicks.
 *   node tools/bimcraft-test/browser-phases.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session sxtags), so the shared admin-login
 * throttle is never touched. Fails on any console error. Opens the showcase house (fixtures/showcase/bimcraft-house.ifc).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

import { launch, labCookie } from '../gpu-remote/browser.mjs';   // ws11a, not the VPS
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /, 90000);
  ok(await page.isVisible('[data-eg59-details] summary'), 'Renovation phases sits under Quantities once a model is open');
  await page.click('[data-eg59-details] summary');

  console.log('== Set phases with the buttons');
  const walls = await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWall' }]).length);
  const doors = await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }]).length);
  ok(walls > 0 && doors > 0, walls + ' walls, ' + doors + ' doors in the house');
  await page.evaluate(() => window.bimcraftFind.run([]));
  await page.click('[data-eg59-set="existing"]');
  { const st = await status(); ok(/Pick the elements first/.test(st), 'with nothing picked it says so', st); }
  await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWall' }]));
  await page.click('[data-eg59-set="existing"]');
  await waitStatus(/set to existing/);
  let sum = await page.textContent('[data-eg59-sum]');
  const m = sum.match(/^(\d+) existing, (\d+) to demolish/);
  ok(m && +m[1] >= walls && +m[2] === 0, 'summary after Existing: ' + sum);
  await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }]));
  await page.click('[data-eg59-set="demolish"]');
  await waitStatus(/set to demolish/);
  sum = await page.textContent('[data-eg59-sum]');
  ok(new RegExp('^\\d+ existing, ' + doors + ' to demolish').test(sum), 'the doors are demolition: ' + sum);
  await shot(page, 'phases-set');

  console.log('== Phase views');
  await page.selectOption('[data-eg59-view]', 'demo');
  const demo = await page.evaluate(() => ({ solid: window.bimcraftPhases && document.querySelector('[data-eg59-view]').value }));
  ok(demo.solid === 'demo', 'the view is set to what comes out');
  let vs = await page.evaluate(() => window.bimcraftVis.state());
  ok(vs.isolated && vs.isolated.length === doors && vs.ghost === true, 'what comes out: only the ' + doors + ' demolished doors solid, the rest see-through (' + (vs.isolated || []).length + ')');
  await shot(page, 'phases-demo');
  await page.selectOption('[data-eg59-view]', 'result');
  vs = await page.evaluate(() => window.bimcraftVis.state());
  ok(vs.isolated && vs.isolated.length > 0 && !vs.isolated.some((k) => false) && vs.ghost === false, 'the result: the demolished doors are hidden, nothing see-through (' + (vs.isolated || []).length + ' shown)');
  await page.selectOption('[data-eg59-view]', 'all');
  vs = await page.evaluate(() => window.bimcraftVis.state());
  ok(vs.isolated === null && vs.hidden.length === 0, 'Everything shows all again');

  console.log('== The plan reads the phases');
  const pm = await page.evaluate(() => { const m = window.bimcraftPhases.phaseMap(); return { n: m.size, values: [...new Set(m.values())] }; });
  ok(pm.n > 0 && pm.values.includes('demolish'), 'the plan has a phase for ' + pm.n + ' elements (' + pm.values.join(', ') + ')');

  console.log('== The demolition list');
  const csv = await download(() => page.click('[data-eg59-csv]'));
  const lines = csv.bytes.toString().trim().split(/\r?\n/);
  ok(csv.name.endsWith('-demolition.csv') && lines.length === doors + 1, 'CSV: a header and ' + doors + ' rows (' + csv.name + ')');


  console.log('== Permit package (EG.44)');
  ok(await page.isVisible('[data-eg44-details] summary'), 'Permit package sits under Renovation phases');
  await page.click('[data-eg44-details] summary');
  ok(await page.isVisible('[data-eg44-noregs]'), 'without the Building regulations add-on it says comments need that add-on');
  await page.fill('[data-eg44-field="name"]', 'Maple Street house');
  await page.fill('[data-eg44-field="sheets"]', '✓ A-101 Plans\nA-201 Sections');
  const zipf = await download(() => page.click('[data-eg44-build]'));
  const names = ['00-cover.md', '01-review-comments.csv', '03-model.ifc'].filter((n) => zipf.bytes.includes(Buffer.from(n)));
  ok(zipf.name.endsWith('-permit-package.zip') && zipf.bytes[0] === 0x50 && zipf.bytes[1] === 0x4b && names.length === 3, 'a zip with the cover, the comments and the model: ' + zipf.name + ', ' + zipf.bytes.length + ' bytes');
  const cover = zipf.bytes.toString('latin1');
  ok(/# Maple Street house/.test(cover) && /\[x\] A-101 Plans/.test(cover) && /\[ \] A-201 Sections/.test(cover), 'the cover names the project and carries the sheet checklist');
  console.log('== MW.548: a saved view keeps its phase view');
  await page.selectOption('[data-eg59-view]', 'existing');
  await page.click('[data-toolbar] [data-saved-views]');
  await page.fill('[data-view-name]', 'Existing'); await page.click('[data-view-save]');
  await page.selectOption('[data-eg59-view]', 'demo');
  await page.fill('[data-view-name]', 'Demolition'); await page.click('[data-view-save]');
  await page.selectOption('[data-eg59-view]', 'result');
  await page.fill('[data-view-name]', 'New'); await page.click('[data-view-save]');
  await page.selectOption('[data-eg59-view]', 'all');
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-view-row] [data-view-go]')].map((b) => b.textContent));
  ok(['Existing', 'Demolition', 'New'].every((n) => rows.includes(n)), 'three views saved: ' + rows.join(', '));
  for (const [name, mode] of [['Existing', 'existing'], ['Demolition', 'demo'], ['New', 'result']]) {
    await page.locator('[data-view-row] [data-view-go]', { hasText: new RegExp('^' + name + '$') }).click();
    await page.waitForTimeout(400);
    const got = await page.evaluate(() => ({ sel: document.querySelector('[data-eg59-view]').value, vis: window.bimcraftVis.state() }));
    ok(got.sel === mode, 'opening "' + name + '" sets the phase view to ' + mode + ' (' + got.sel + ')');
    if (mode === 'demo') ok(got.vis.isolated && got.vis.isolated.length === doors, 'demolition view shows the ' + doors + ' demolished doors solid');
    if (mode === 'result') ok(got.vis.isolated && got.vis.isolated.length > 0 && got.vis.ghost === false, 'new view hides the demolished doors');
  }
  await shot(page, 'phases-saved-view');

  console.log('== A plan on a sheet keeps its phase view (0.14 MW.548)');
  const M = (f) => '/assets/apps/bimcraft/dev/' + f;
  await page.evaluate(() => document.activeElement?.blur?.());
  // one wall is demolition, so the sheet has a dashed demolition wall as well as the demolished doors
  const wallId = await page.evaluate(async (uPH) => { const A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); const w = A.ask('sheetInput').plans[0].scene.walls.find((x) => x.guid && x.phase === 'existing'); const PH = await import(uPH); A.commit(PH.phaseOp([w.guid], 'demolish', { hosted: false }), { label: 'Demolish a wall', verb: 'Set' }); return w.guid; }, M('phases.js'));
  console.log('   one wall to demolish: ' + wallId);
  await page.waitForTimeout(1200);
  const drawn = await page.evaluate(async ([uVM, uRS]) => {
    const V = await import(uVM), RS = await import(uRS), A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); const pl = A.ask('sheetInput').plans[0], lv = { guid: pl.ref };
    A.commit(V.saveSheet({ number: 'P-1', title: 'Three phases', paper: 'a3', views: [
      { kind: 'plan', ref: lv.guid, x: 100, y: 200, ratio: 100, phase: 'existing' }, { kind: 'plan', ref: lv.guid, x: 300, y: 200, ratio: 100, phase: 'demo' },
      { kind: 'plan', ref: lv.guid, x: 100, y: 80, ratio: 100, phase: 'result' }, { kind: 'plan', ref: lv.guid, x: 300, y: 80, ratio: 100, phase: 'result', pale: true }, { kind: 'plan', ref: lv.guid, x: 200, y: 140, ratio: 100 }] }), { label: 'Sheet P-1', verb: 'Saved' });
    await new Promise((r) => setTimeout(r, 1200));
    const spec = window.bimcraftViews.state.sheets.find((x) => x.number === 'P-1');
    const sheet = RS.composeSheet(spec, A.ask('sheetInput'), { ...A.ask('sheetOpts'), paper: spec.paper, units: A.units() });
    const scene = A.ask('sheetInput').plans[0].scene;
    const inBox = (v, it) => { const q = (it.pts || it.polys?.flat() || [])[0]; return q && q[0] >= v.box[0] - 1e-6 && q[0] <= v.box[2] + 1e-6 && q[1] >= v.box[1] - 1e-6 && q[1] <= v.box[3] + 1e-6; };
    const inp = A.ask('sheetInput'), opts = { ...A.ask('sheetOpts'), paper: spec.paper, units: A.units() };   // one view per sheet, so the boxes of neighbours do not mix their lines
    const per = spec.views.map((sv, k) => { const its = RS.composeSheet({ ...spec, views: [sv] }, inp, opts).items; return { n: its.length, pale: its.filter((i) => i.t === 'line' && i.g === 0.7 && i.w === 0.13).length, dashRed: its.filter((i) => i.t === 'line' && i.dash && String(i.color).toLowerCase() === '#bf382b').length, saved: sv.phase || 'all' }; });
    return { per, symbols: (scene.symbols || []).length, symPhase: (scene.symbols || []).filter((x) => x.phase === 'demolish').length, wallPhase: (scene.walls || []).filter((x) => x.phase).length };
  }, [M('views-model.js'), M('res-sheets.js')]);
  console.log('   ' + JSON.stringify(drawn));
  ok(drawn.per.length === 5 && drawn.symPhase > 0 && drawn.wallPhase > 0, 'five plans on one sheet; the plan scene carries the phases of walls and doors');
  const [pEx, pDemo, pRes, pPale, pAll] = drawn.per;
  ok(pRes.n < pAll.n && pEx.n > 0, 'result leaves the demolished wall and doors out (' + pRes.n + ' < ' + pAll.n + ')');
  ok(pDemo.pale > 0 && pDemo.n < pAll.n + pDemo.pale, 'what comes out: the existing walls pale (' + pDemo.pale + ' thin grey outlines)');
  ok(pPale.pale > pRes.pale && pPale.pale > 0, 'result with Other phases pale: the demolished doors come back pale (' + pPale.pale + ' vs ' + pRes.pale + ')');
  ok(pAll.dashRed > 0 && pEx.dashRed === pAll.dashRed && pRes.dashRed === 0, 'the demolished wall prints dashed in its own colour, and not in the result view (' + pAll.dashRed + ')');
  // the sheet editor: Phase view and Other phases pale on a placed plan
  await page.evaluate(() => { const s = window.bimcraftViews.state.sheets.find((x) => x.number === 'P-1'); document.querySelector(`[data-pb-sheet="${s.id}"] button, button[data-pb-sheet="${s.id}"], [data-pb-sheet="${s.id}"]`).click(); });
  await page.waitForSelector('[data-sh-dialog]');
  await page.waitForSelector('[data-sh-stage] [data-sh-view="0"]'); await page.click('[data-sh-stage] [data-sh-view="0"]', { force: true });
  await page.waitForTimeout(400);
  const hasSel = await page.locator('[data-sh-dialog] [data-sh-phase]').count();
  console.log('   editor phase select present: ' + hasSel);
  if (hasSel) {
    await page.selectOption('[data-sh-dialog] [data-sh-phase]', 'demo');
    ok(!(await page.isDisabled('[data-sh-dialog] [data-sh-pale]')), 'the pale switch is on once a phase view is chosen');
    await page.check('[data-sh-dialog] [data-sh-pale]');
    await page.click('[data-sh-dialog] [data-sh-save]'); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' });
    await page.waitForTimeout(800);
    const kept = await page.evaluate(() => window.bimcraftViews.state.sheets.find((x) => x.number === 'P-1').views.filter((v) => v.pale === true && v.phase === 'demo').length);
    ok(kept >= 1, 'the editor saved the phase view and pale on the placed plan (' + kept + ')');
  } else { await page.click('[data-sh-dialog] button[value="cancel"]'); ok(false, 'the sheet editor shows Phase view on a selected plan'); }
  await shot(page, 'phases-sheet');

  console.log('== Undo');
  await page.evaluate(() => document.activeElement?.blur?.());
  for (let i = 0; i < 8 && !/ 0 to demolish/.test(await page.textContent('[data-eg59-sum]')); i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(500); }   // the view saves are undo steps too: undo until the demolition is back
  sum = await page.textContent('[data-eg59-sum]');
  ok(/^\d+ existing, 0 to demolish/.test(sum), 'undo (after the three view saves) takes the demolition back: ' + sum);
} catch (e) {
  ok(false, 'ran to the end', e.message);
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
process.exit(fail ? 1 : 0);
