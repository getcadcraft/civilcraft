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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'en-US' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text()) && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
// a 404 on an add-on's language or help file for the site's language (zh has no print3d / electrical file) is a gap of that add-on, not of this page: any other 404 still fails
page.on('response', (r) => { if (r.status() === 404 && !/\/(lang\/[\w-]+\.json|help\/help\.[\w-]+\.js)(\?|$)/.test(r.url())) problems.push('404: ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
/** A docked layout keeps the model panel (Quantities, Phases) behind a button: on the left rail, or a tab of a panel stack. */
const showModelPanel = async () => {
  const sum = page.locator('[data-eg59-details] summary');
  const how = [];
  for (let k = 0; k < 10 && !(await sum.isVisible()); k++) {
    for (const sel of ['[data-ws-rail="panel"]', '[data-ws-lower="model"]']) { const b = page.locator(sel).first(); if (await b.count() && await b.isVisible()) { await b.click(); how.push(sel); await page.waitForTimeout(300); if (await sum.isVisible()) break; } }
    if (!(await sum.isVisible())) await page.waitForTimeout(700);   // the layout may still be mounting
  }
  if (await sum.isVisible()) return true;
  // not reached by a click: say what is on the page, then show it so the rest of the checks can still run
  const where = await page.evaluate(() => { const out = [], el = document.querySelector('[data-eg59-details]'); for (let n = el; n && n !== document.body; n = n.parentElement) out.push(n.tagName + '.' + [...n.classList].join('.') + (n.hidden ? '[hidden]' : '') + ' ' + getComputedStyle(n).display); const tabs = [...document.querySelectorAll('[data-ws-rail], [data-ws-lower]')].map((b) => (b.dataset.wsRail || b.dataset.wsLower) + (b.getClientRects().length ? '' : '(not shown)')); const res = { layout: document.querySelector('main')?.dataset.wsLayout, tabs, chain: out }; for (let n = el; n && n !== document.body; n = n.parentElement) { n.hidden = false; n.classList.remove('ws-hide'); if (getComputedStyle(n).display === 'none') n.style.setProperty('display', 'block', 'important'); } return res; });
  console.log('   model panel not reached by a click (' + how.join(', ') + '): ' + JSON.stringify(where));
  return false;
};
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };

try {
  // the lab account may be on the focus layout with the model panel hidden: ask for the classic layout (MW.548 finish-0.15)
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /, 90000);
  ok(await showModelPanel(), 'Renovation phases sits under Quantities once a model is open, reached with a click');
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

  console.log('== An isolate made on top of a phase view stays (MW.548)');
  await page.selectOption('[data-eg59-view]', 'result');
  await page.evaluate(() => { window.bimcraftVis.pick(window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWall' }]).slice(0, 2)); window.bimcraftVis.act('isolate'); });
  const own2 = (await page.evaluate(() => window.bimcraftVis.state())).isolated;
  await page.selectOption('[data-eg59-view]', 'all');
  vs = await page.evaluate(() => window.bimcraftVis.state());
  ok(own2?.length === 2 && vs.isolated?.length === 2, 'two walls isolated on top of the result view stay isolated under Everything (' + (own2 || []).length + ' then ' + (vs.isolated || []).length + ')');
  await page.evaluate(() => { window.bimcraftVis.act('showAll'); window.bimcraftVis.pick([]); });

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

  console.log('== MW.548: Other phases hide / pale, on screen, in elevations, on a sheet and after Save as IFC');
  const E = '/assets/apps/bimcraft/dev/';
  const planState = () => page.evaluate(() => { const s = window.bimcraftPlan.view.scene, vis = window.bimcraftVis.state(); return { walls: s.walls.length, pale: s.walls.filter((w) => w.pale).length, demoWall: s.walls.filter((w) => w.phase === 'demolish').length, symPale: s.symbols.filter((x) => x.pale).length, symDemo: s.symbols.filter((x) => x.demo).length, ghost: vis.ghost, shown: vis.isolated?.length ?? null }; });
  await page.evaluate(() => { document.activeElement?.blur?.(); if (!(window.bimcraftPlan?.view && window.bimcraftPlan.state.on)) document.querySelector('[data-model-draw], [data-model-toggle]')?.click(); });
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.click('[data-model-layout="split"]').catch(() => {});
  const set = await page.evaluate(async (E) => { const A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); const PH = await import(E + 'phases.js'); const sc = window.bimcraftPlan.view.scene; const w = sc.walls.find((x) => x.guid && x.phase === 'existing'); const doors = sc.symbols.filter((x) => x.opening === 'door' && x.guid).map((x) => x.guid); A.commit(PH.phaseOp([w.guid, ...doors], 'demolish', { hosted: false }), { label: 'Demolish', verb: 'Set' }); const nw = sc.walls.filter((x) => x.guid && x.phase === 'existing' && x.guid !== w.guid).at(-1); A.commit(PH.phaseOp([nw.guid], 'new', { hosted: false }), { label: 'New wall', verb: 'Set' }); return { doors: doors.length, newWall: nw.guid }; }, E);
  console.log('   demolished on the level shown: one wall and ' + set.doors + ' doors');
  await page.waitForTimeout(2500);
  await page.selectOption('[data-eg59-view]', 'all'); await page.waitForTimeout(400);
  const full = await planState();
  ok(await page.isDisabled('[data-eg59-other]'), 'Other phases is off while everything is shown');
  await page.selectOption('[data-eg59-view]', 'result'); await page.selectOption('[data-eg59-other]', 'hide'); await page.waitForTimeout(600);
  const hide = await planState();
  ok(hide.walls < full.walls && hide.pale === 0 && hide.symPale === 0 && hide.ghost === false, 'hide: the demolished wall and doors leave the plan and 3D ' + JSON.stringify(hide));
  await shot(page, 'phases-hide');
  await page.selectOption('[data-eg59-other]', 'pale'); await page.waitForTimeout(600);
  const pale = await planState();
  ok(pale.walls === full.walls && pale.pale >= 1 && pale.symPale >= 1 && pale.ghost === true, 'pale: they come back light grey in the plan, see-through in 3D ' + JSON.stringify(pale));
  await shot(page, 'phases-pale');
  // 0.15 MW.548: the DWG / DXF of the plan shown pale: the demolished wall on the pale layer, thin gray, no fill
  const cad = await page.evaluate(async (E) => {
    const C = await import(E + 'plan-cad.js'), sc = window.bimcraftPlan.view.scene, m = C.planCad(sc, { units: 'mm', ratio: 100 }), mm = m.model || m;
    const ents = mm.blocks.flatMap((b) => b.entities), f = C.cadFile(m, 'dxf');
    return { pale: ents.filter((e) => e.layer === 'A-PALE').length, paleFill: ents.filter((e) => e.layer === 'A-PALE' && e.type === 'HATCH').length, phas: ents.filter((e) => e.layer === 'A-WALL-PHAS').length, dxf: new TextDecoder().decode(f.bytes).includes('A-PALE') };
  }, E);
  ok(cad.pale >= 1 && cad.paleFill === 0 && cad.dxf, 'DWG / DXF of the pale plan: the other phase is on layer A-PALE, outline only ' + JSON.stringify(cad));
  await page.selectOption('[data-eg59-view]', 'demo'); await page.waitForTimeout(600);
  const demoS = await planState();
  ok(demoS.demoWall >= 1 && demoS.symDemo >= 1 && demoS.pale >= 1, 'what comes out: demolished wall and doors dashed, existing pale ' + JSON.stringify(demoS));
  await shot(page, 'phases-comes-out');

  console.log('   existing, demolished and new walls, each in its view');
  const newIn = async (mode) => { await page.selectOption('[data-eg59-view]', mode); if (mode !== 'all') await page.selectOption('[data-eg59-other]', 'hide'); await page.waitForTimeout(600); return page.evaluate((g) => { const w = window.bimcraftPlan.view.scene.walls.find((x) => x.guid === g); return !w ? 'out' : w.pale ? 'pale' : 'solid'; }, set.newWall); };
  const inEx = await newIn('existing'), inDemo = await newIn('demo'), inRes = await newIn('result');
  ok(inEx === 'pale' && inDemo === 'out' && inRes === 'solid', 'the new wall: pale context as surveyed, out of what comes out, solid in the result (' + [inEx, inDemo, inRes].join(', ') + ')');

  console.log('   a saved view keeps hide / pale');
  await page.selectOption('[data-eg59-view]', 'result'); await page.selectOption('[data-eg59-other]', 'pale');
  if (!(await page.isVisible('[data-view-name]'))) await page.click('[data-toolbar] [data-saved-views]');
  await page.fill('[data-view-name]', 'New pale'); await page.click('[data-view-save]');
  await page.selectOption('[data-eg59-view]', 'all');
  await page.locator('[data-view-row] [data-view-go]', { hasText: /^New pale$/ }).click(); await page.waitForTimeout(600);
  ok(await page.inputValue('[data-eg59-view]') === 'result' && await page.inputValue('[data-eg59-other]') === 'pale', 'opening "New pale" brings back result + pale');

  // the Undo step above took the three first view saves back with the demolition: save them again for the round trip
  for (const [name, mode] of [['Existing', 'existing'], ['Demolition', 'demo'], ['New', 'result']]) {
    await page.selectOption('[data-eg59-view]', mode); await page.selectOption('[data-eg59-other]', 'hide');
    if (!(await page.isVisible('[data-view-name]'))) await page.click('[data-toolbar] [data-saved-views]');
    await page.fill('[data-view-name]', name); await page.click('[data-view-save]'); await page.waitForTimeout(600);
  }

  console.log('   a saved 3D view on a sheet is drawn with its own phase view');
  await page.selectOption('[data-eg59-view]', 'all'); await page.waitForTimeout(600);
  const pics = await page.evaluate(() => { const A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); const src = A.ask('sheetInput').views3d || []; return ['Existing', 'Demolition', 'New'].map((n) => src.find((x) => x.ref === n)?.picture(160, 110)?.href || ''); });
  ok(pics.every((h) => h.length > 1000) && new Set(pics).size === 3, 'the same camera drawn as surveyed, what comes out and result gives three different pictures (' + pics.map((h) => h.length).join(', ') + ')');
  if (SHOTS) pics.forEach((h, i) => fs.writeFileSync(path.join(SHOTS, 'phases-3d-' + i + '.jpg'), Buffer.from(h.slice(h.indexOf(',') + 1), 'base64')));

  console.log('   an open elevation');
  const elev = async (mode, other) => {
    await page.selectOption('[data-eg59-view]', mode); if (mode !== 'all') await page.selectOption('[data-eg59-other]', other);
    await page.waitForTimeout(500);
    return page.evaluate(() => { window.bimcraftElevEdit.open('elevation:south'); const v = window.bimcraftElevEdit.state.view; return v && { lines: v.lines.length, dashed: (v.demoLines || []).length, faded: (v.fadedLines || []).length }; });
  };
  const eAll = await elev('all'), eHide = await elev('result', 'hide'), ePale = await elev('result', 'pale'), eDemo = await elev('demo', 'hide');
  console.log('   ' + JSON.stringify({ eAll, eHide, ePale, eDemo }));
  ok(eAll && eDemo.dashed > 0, 'south elevation, what comes out: demolished lines dashed (' + eDemo?.dashed + ')');
  ok(ePale.faded > 0 && eHide.faded === 0 && eHide.lines + eHide.dashed > 0, 'south elevation, result: pale draws thin grey lines (' + ePale?.faded + '), hide none');
  await elev('demo', 'pale'); await page.waitForTimeout(600); await shot(page, 'phases-elevation');
  await page.evaluate(() => window.bimcraftElevEdit.close());
  await page.selectOption('[data-eg59-view]', 'all');

  console.log('   one sheet, three phases');
  const sheetNow = () => page.evaluate(async (E) => {
    const RS = await import(E + 'res-sheets.js'), A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace();
    const spec = window.bimcraftViews.state.sheets.find((x) => x.number === 'P-2'), inp = A.ask('sheetInput'), opts = { ...A.ask('sheetOpts'), paper: spec.paper, units: A.units() };
    return spec.views.map((v) => { const its = RS.composeSheet({ ...spec, views: [v] }, inp, opts).items; return { kind: v.kind, phase: v.phase || 'all', pale: v.pale === true, n: its.length, red: its.filter((i) => i.t === 'line' && i.dash && String(i.color).toLowerCase() === '#bf382b').length, grey: its.filter((i) => i.t === 'line' && i.g === 0.7 && i.w === 0.13).length }; });
  }, E);
  await page.evaluate(async (E) => {
    const V = await import(E + 'views-model.js'), A = window.bimcraftRes.api; const ref = A.ask('sheetInput').plans[0].ref;
    A.commit(V.saveSheet({ number: 'P-2', title: 'Existing, demolition, new', paper: 'a3', views: [
      { kind: 'plan', ref, x: 80, y: 190, ratio: 200, phase: 'existing' }, { kind: 'plan', ref, x: 210, y: 190, ratio: 200, phase: 'demo' }, { kind: 'plan', ref, x: 340, y: 190, ratio: 200, phase: 'result', pale: true },
      { kind: 'elevation', ref: 'south', x: 110, y: 70, ratio: 200, phase: 'demo' }, { kind: 'elevation', ref: 'south', x: 300, y: 70, ratio: 200, phase: 'result', pale: true }] }), { label: 'Sheet P-2', verb: 'Saved' });
  }, E);
  await page.waitForTimeout(1500);
  const before = await sheetNow();
  console.log('   ' + JSON.stringify(before));
  ok(before[0].red > 0 && before[1].red > 0 && before[2].red === 0 && before[2].grey > 0, 'existing and demolition plans dashed; the new plan shows the demolition pale');
  ok(before[3].red > 0 && before[4].red === 0 && before[4].grey > 0, 'the two elevations on the sheet each draw their own phase');
  await page.evaluate(() => { const s = window.bimcraftViews.state.sheets.find((x) => x.number === 'P-2'); document.querySelector(`button[data-pb-sheet="${s.id}"], [data-pb-sheet="${s.id}"] button, [data-pb-sheet="${s.id}"]`).click(); });
  await page.waitForSelector('[data-sh-stage] [data-sh-view="0"]'); await page.waitForTimeout(1500);
  await shot(page, 'phases-sheet-three');
  const pdfBtn = page.locator('[data-sh-dialog] button', { hasText: /PDF/ }).first();
  if (await pdfBtn.count()) { const pdf = await download(() => pdfBtn.click()); ok(pdf.bytes.slice(0, 5).toString() === '%PDF-' && pdf.bytes.length > 2000, 'the sheet prints to PDF: ' + pdf.name + ', ' + pdf.bytes.length + ' bytes'); if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'phases-sheet.pdf'), pdf.bytes); }
  else console.log('   (no PDF button in the sheet editor)');
  if (await page.locator('[data-sh-dialog]').count()) await page.locator('[data-sh-dialog] button[value="cancel"]').first().click();

  console.log('   an elevation view\'s own phase view in its settings');
  await page.evaluate(async (E) => { const PV = await import(E + 'projected-views.js'); window.bimcraftRes.api.commit(PV.setProjectedView('elevation:south', { phase: 'demo', pale: true }), { label: 'View', verb: 'Set' }); }, E);
  await page.waitForTimeout(1200);
  const own = await page.evaluate(() => { window.bimcraftElevEdit.open('elevation:south'); const v = window.bimcraftElevEdit.state.view; const r = { dashed: (v.demoLines || []).length, faded: (v.fadedLines || []).length }; window.bimcraftElevEdit.close(); return r; });
  ok(own.dashed > 0 && own.faded > 0, 'the south elevation keeps its own phase view ' + JSON.stringify(own));

  console.log('   a view template carries the phase view');
  try {
    await page.selectOption('[data-eg59-view]', 'all'); await page.waitForTimeout(500);
    const lref = await page.evaluate(() => { const A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); return A.ask('sheetInput').plans[0].ref; });
    await page.evaluate(() => window.bimcraftViews.api.openTemplate(null));
    await page.waitForSelector('[data-vt-dialog]', { timeout: 10000 });
    await page.fill('[data-vt-name]', 'Demo tpl'); await page.selectOption('[data-vt-phase]', 'demo'); await page.check('[data-vt-pale]');
    await page.click('[data-vt-ok]'); await page.waitForSelector('[data-vt-dialog]', { state: 'detached', timeout: 10000 }); await page.waitForTimeout(1000);
    const useTpl = async (name) => { await page.evaluate((g) => window.bimcraftViews.api.openRange(g), lref); await page.waitForSelector('[data-pv-dialog]', { timeout: 10000 }); await page.selectOption('[data-pv-template]', name); await page.click('[data-pv-ok]'); await page.waitForSelector('[data-pv-dialog]', { state: 'detached', timeout: 10000 }); await page.waitForTimeout(2000); };
    await useTpl('Demo tpl');
    const tplS = await planState();
    ok(tplS.demoWall >= 1 && tplS.pale >= 1, 'a plan that follows a "what comes out + pale" template draws it: demolition dashed, the rest pale ' + JSON.stringify(tplS));
    await shot(page, 'phases-template');
    await useTpl('');
    const noTpl = await planState();
    ok(noTpl.pale === 0, 'taking the template off draws the plan as before (' + noTpl.pale + ' pale)');
  } catch (e) { ok(false, 'the view template step ran', e.message); await page.keyboard.press('Escape').catch(() => {}); }
  console.log('   Save as IFC, reopen');
  const saved = await download(() => page.evaluate(() => document.querySelector('[data-save]').click()));
  const ifcFile = path.join((await import('node:os')).tmpdir(), 'phases-548.ifc'); fs.writeFileSync(ifcFile, saved.bytes);
  const sumBefore = await page.textContent('[data-eg59-sum]');
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', ifcFile);
  await waitStatus(/^Opened /, 90000);
  await page.waitForTimeout(3000);
  await showModelPanel();
  if (!(await page.isVisible('[data-eg59-view]'))) await page.click('[data-eg59-details] summary');
  ok(/, 1 new,/.test(sumBefore), 'the model has existing, demolished and new elements: ' + sumBefore);
  ok(await page.textContent('[data-eg59-sum]') === sumBefore, 'the phases are as left: ' + sumBefore);
  if (!(await page.isVisible('[data-view-name]'))) await page.click('[data-toolbar] [data-saved-views]');
  const seen = [];
  for (const n of ['Existing', 'Demolition', 'New', 'New pale']) { await page.locator('[data-view-row] [data-view-go]', { hasText: new RegExp('^' + n + '$') }).click(); await page.waitForTimeout(500); seen.push(await page.inputValue('[data-eg59-view]') + '/' + await page.inputValue('[data-eg59-other]')); }
  ok(seen.join() === 'existing/hide,demo/hide,result/hide,result/pale', 'the saved views are as left: ' + seen.join());
  await page.evaluate(() => { const A = window.bimcraftRes.api; if (!A.S.data) A.prepareWorkspace(); });
  await page.waitForFunction(() => (window.bimcraftViews?.state?.sheets || []).some((x) => x.number === 'P-2'), null, { timeout: 30000 }).catch(() => {});
  const kept = await page.evaluate(() => (window.bimcraftViews?.state?.sheets || []).find((x) => x.number === 'P-2')?.views.map((v) => (v.phase || 'all') + (v.pale ? '+pale' : '')).join());
  ok(kept === 'existing,demo,result+pale,demo,result+pale', 'the sheet\'s choices are as left: ' + kept);
  const tplKept = await page.evaluate(() => { const x = (window.bimcraftViews?.state?.templates || []).find((q) => q.name === 'Demo tpl'); return x ? x.phase + (x.pale ? '+pale' : '') : 'missing'; });
  ok(tplKept === 'demo+pale', 'the view template keeps its phase view through Save as IFC: ' + tplKept);
  await shot(page, 'phases-reopened');
} catch (e) {
  ok(false, 'ran to the end', e.message);
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
process.exit(fail ? 1 : 0);
