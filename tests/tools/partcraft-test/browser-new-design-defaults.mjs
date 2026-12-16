#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-new-design-defaults.mjs — 0.15 MW.675 at https://getcadcraft.com/lab/partcraft: the open design's settings as the
 * default for new designs. Inches in eighths, a PETG card, Print clearance 0.3, the sketch grid on and a Sketching tick off are
 * set with the app's own controls; Use as default; New has them. An older millimeter file stays millimeters. Reset; New is
 * millimeters. Saved again, kept in a profile, exported; a browser with no site data imports and applies it; New has them.
 * 0.15 MW.392: New asks part, assembly or both (section 4).
 * 0.15 MW.864 (section 0, run first): a sketch grid spacing of one's own is part of the default: New has it and a sketch snaps
 * to it, Apply to this design and Undo, a profile file carries it, an older profile file loads. --only-spacing runs just that.
 *   tools/gpu-remote/run.sh --session mw675 --lab -- tools/partcraft-test/browser-new-design-defaults.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw675'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [], limited = [];

async function visit() {   // a context of its own: no site data but the sign-in and "not new here"
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addCookies([{ name: 'cc_lang', value: 'en', url: BASE }]);   // the checks read English words; the test account may be set to another language
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
  await load(page, 'goto');
  return { ctx, page };
}
const step = (m) => console.log(`  .. ${Math.round(process.uptime())} s ${m}`);
async function load(page, how) {
  if (how === 'goto') await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); else await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
}
// account sync: twice, since a sync already running may have looked before the last change
const push = (p) => p.evaluate(async () => { await window.ccAccountSync?.syncAll(); await window.ccAccountSync?.syncAll(); });
const settle = async (p) => { await p.evaluate(() => window.partcraft.built()); await p.waitForTimeout(300); };
const state = (p) => p.evaluate(() => {
  const q = window.partcraft.part;
  return { unit: q.sizeUnits || null, material: q.material?.name || null, density: q.material?.density ?? null, card: !!q.material?.card, gap: q.printClearance ?? null, features: q.features.length,
    switch: document.querySelector('[data-unit-switch]').value, grid: window.partcraft.editor.grid, dimDraw: window.partcraft.settings.dimDraw, saved: window.partcraft.settings.newDesignDefaults ?? null };
});
const panelLine = (p) => p.evaluate(() => { const n = document.querySelector('[data-props] [data-new-design-saved]'); return n ? { has: n.dataset.newDesignSaved, text: n.textContent } : null; });
async function newDesign(p) {
  await p.click('.pc-tools [data-cmd="new"]');
  const d = p.locator('dialog[open] button[data-key="discard"]');
  if (await d.count()) await d.click();
  await settle(p);
}
/** A pick in the part's Properties: the grid draws its own box for the control. */
async function pickProp(p, attr, value) {
  const sel = p.locator(`[data-props] [data-${attr}] select, [data-props] select[data-${attr}]`).first();
  await sel.selectOption(value);
  await settle(p);
}
async function settings(p, sel) {
  if (!(await p.locator('dialog[data-app-settings][open]').count())) { await p.click('[data-settings-open]'); await p.waitForSelector('dialog[data-app-settings][open]'); await p.click('[data-settings-tab="app"]'); }
  const legend = await p.evaluate((q) => document.querySelector(q).closest('fieldset').querySelector('legend').textContent.trim(), sel);
  await p.locator('dialog[data-app-settings] .shell-sec-nav button', { hasText: new RegExp('^' + legend + '$') }).click();
}
const closeSettings = async (p) => { await p.click('dialog[data-app-settings] button[type="submit"].btn-plot'); await p.waitForTimeout(150); };
const shot = async (p, n) => { await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, n + '.png') }); };
const metricFile = JSON.stringify({ format: 'partcraft', version: 2, name: 'Old', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] });

// ---- 0 (0.15 MW.864): the own sketch grid spacing
async function spacing() {
  const a = await visit(); page = a.page;
  console.log('machine: ' + await machine(page));
  const forget = async (p) => { if ((await state(p)).saved !== null) { await p.click('[data-props] [data-new-design-reset]'); await push(p); } };
  await forget(page);
  const grid = (p) => p.evaluate(() => ({ own: window.partcraft.part.sketchGrid ?? null, has: 'sketchGrid' in window.partcraft.part, step: window.partcraft.editor.gridStep(), saved: window.partcraft.settings.newDesignDefaults?.sketchGrid ?? null }));
  const withSketch = () => page.evaluate(async () => {
    const P = window.partcraft.P, S = window.partcraft.S, q = P.newPart('Plate'), sketch = S.newSketch();
    S.addRect(sketch, [-20, -20], [20, 20]);
    P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch });
    await window.partcraft.openText(P.toJSON(q), 'Plate.partcraft.json');
  });
  const partPanel = async () => { await page.evaluate(() => window.partcraft.selectFeature(null)); await settle(page); };
  await withSketch(); await settle(page);
  await page.evaluate(() => window.partcraft.editSketch(window.partcraft.part.features[0].id)); await page.waitForTimeout(500);
  await page.click('[data-sketch-grid-spacing]');
  await page.fill('dialog[open] [data-grid-spacing]', '2.5'); await page.fill('dialog[open] [data-grid-every]', '4');
  await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(300);
  await page.evaluate(() => window.partcraft.exitSketch()); await settle(page); await partPanel();
  await page.click('[data-props] [data-new-design-use]'); await page.waitForTimeout(300);
  const line = await panelLine(page);
  let g = await grid(page);
  ok(g.saved?.step === 2.5 && g.saved.every === 4 && /grid on, grid spacing 2\.5 mm\./.test(line?.text || ''), '0.1: Use as default keeps 2.5 mm and says it: ' + line?.text);
  await page.locator('[data-props] [data-new-design-block]').scrollIntoViewIfNeeded();
  await shot(page, '0a-saved');

  await newDesign(page);
  await page.waitForTimeout(300);
  if (await page.locator('[data-kind-choice="part"]').count()) await page.click('[data-kind-choice="part"]');
  g = await grid(page);
  ok(g.own?.step === 2.5 && g.own.every === 4, '0.1: New has the 2.5 mm spacing: ' + JSON.stringify(g));
  await page.click('.pc-tools [data-cmd="sketch"]'); await page.waitForTimeout(200);
  await page.click('[data-tree] [data-plane="top"]'); await page.waitForTimeout(800);
  const where = await page.evaluate(() => ({ mode: window.partcraft.mode, on: window.partcraft.editor.grid, step: window.partcraft.editor.gridStep(), button: document.querySelector('[data-sketch-grid]').textContent.trim() }));
  ok(where.mode === 'sketch' && where.on && where.step === 2.5 && /2\.5 mm/.test(where.button), '0.1: a sketch on the new design has the grid at 2.5 mm: ' + JSON.stringify(where));
  const clickSk = async (q) => {
    const [x, y] = await page.evaluate((v) => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [px, py] = e.toScreen(v); return [r.left + px, r.top + py]; }, q);
    await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(150);
  };
  await page.evaluate(() => window.partcraft.editor.setTool('line'));
  await clickSk([11.6, 6.6]); await clickSk([23.3, 14.3]); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const pts = await page.evaluate(() => window.partcraft.part.features.find((x) => x.id === window.partcraft.editing).sketch.entities.filter((e) => e.type === 'point').map((e) => [e.x, e.y]));
  ok(pts.length === 2 && JSON.stringify(pts) === '[[12.5,7.5],[22.5,15]]', '0.1: clicks at (11.6, 6.6) and (23.3, 14.3) snap to (12.5, 7.5) and (22.5, 15): ' + JSON.stringify(pts));
  await shot(page, '0b-snap');
  await page.evaluate(() => window.partcraft.exitSketch()); await settle(page);

  // 2: Apply to this design, on an open one with another spacing; Undo
  const own = JSON.stringify({ format: 'partcraft', version: 2, name: 'Own', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [], sketchGrid: { step: 7, every: 5 } });
  await page.evaluate((t) => window.partcraft.openText(t, 'Own.partcraft.json'), own); await settle(page); await partPanel();
  g = await grid(page);
  ok(g.own?.step === 7 && g.step === 7, '0.2: an open design keeps its own 7 mm: ' + JSON.stringify(g));
  await page.click('[data-props] [data-new-design-apply]'); await settle(page);
  g = await grid(page);
  ok(g.own?.step === 2.5 && g.own.every === 4 && g.step === 2.5, '0.2: Apply to this design sets 2.5 mm: ' + await page.textContent('[data-status]'));
  await page.click('[data-cmd="undo"]'); await settle(page);
  g = await grid(page);
  ok(g.own?.step === 7 && g.own.every === 5 && g.step === 7, '0.2: Undo returns 7 mm: ' + JSON.stringify(g));

  // 3: profile file, and an older one
  await settings(page, '[data-pc-prof-name]');
  await page.fill('[data-pc-prof-name]', 'Grid'); await page.click('[data-pc-prof-save]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pc-prof-exportall]')]);
  const file = path.join(OUT, 'grid.partcraft-settings.json'); await dl.saveAs(file);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(json.profiles[0].values.newDesignDefaults?.sketchGrid?.step === 2.5, '0.3: the exported settings file carries 2.5 mm');
  delete json.profiles[0].values.newDesignDefaults.sketchGrid; json.profiles[0].name = 'Older';
  const older = path.join(OUT, 'older.partcraft-settings.json'); fs.writeFileSync(older, JSON.stringify(json));
  await closeSettings(page); await forget(page); await a.ctx.close();
  for (const [f, name, want] of [[file, 'new', 2.5], [older, 'older', null]]) {
    const b = await visit(); page = b.page;
    await forget(page);
    await settings(page, '[data-pc-prof-name]');
    await page.setInputFiles('[data-pc-prof-file]', f); await page.waitForTimeout(400);
    await page.click('[data-pc-prof-list] > li [data-pc-prof-act="apply"]');
    await page.click('[data-pc-prof-go]'); await page.waitForTimeout(300);
    await closeSettings(page);
    await newDesign(page);
    if (await page.locator('[data-kind-choice="part"]').count()) await page.click('[data-kind-choice="part"]');
    await settle(page);
    g = await grid(page);
    const said = (await panelLine(page))?.text || '';
    if (want) ok(g.own?.step === want && /grid spacing 2\.5 mm/.test(said), `0.3: imported ${name} profile in a browser with no site data: New has ${want} mm: ` + JSON.stringify(g));
    else ok(!g.has && g.saved === null && /sketch grid on\./.test(said), `0.3: an ${name} profile loads; New has no spacing of its own: ` + JSON.stringify(g) + ' ' + said);
    await forget(page); await b.ctx.close();
  }
}

let page;
try {
  await spacing();
  if (!process.argv.includes('--only-spacing')) {
  const a = await visit(); page = a.page;
  console.log('machine: ' + await machine(page));
  // Account sync (public 2026-12-13) carries partcraft.settings, so a defaults record saved by an earlier run follows this lab account into
  // a browser with no site data: that is the row's own promise. Start from the standard defaults by resetting it first.
  if ((await state(page)).saved !== null) { console.log('  (the account carried a saved default from an earlier run: Reset first)'); await page.click('[data-props] [data-new-design-reset]'); await push(page); }
  let s = await state(page);
  ok(s.saved === null && s.switch === 'mm' && s.material === null && s.gap === null, 'a browser with no site data starts with the standard defaults');
  ok((await panelLine(page))?.has === 'no' && await page.locator('[data-props] [data-new-design-reset]').isDisabled(), 'the Part panel has New designs: nothing saved, Reset is off');

  // ---- 1: set up a design with the app's controls
  await page.evaluate(async () => {
    const M = await import('/assets/apps/partcraft/dev/own-materials.js');
    M.saveCards(M.putCard(M.loadCards(), M.readCard({ name: 'PETG', density: 1270, E: 2100, nu: 0.38, yield: 50 })));
  });
  await load(page, 'reload'); step('reloaded with the card');
  // a block to set the design up on (the 3D print check, where the clearance is typed, needs a solid)
  await page.evaluate(async () => {
    const P = window.partcraft.P, S = window.partcraft.S, q = P.newPart('Block'), sketch = S.newSketch();
    S.addRect(sketch, [-20, -20], [20, 20]);
    const sk = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch });
    P.addFeature(q, 'extrude', { sketch: sk.id, depth: 6 });
    await window.partcraft.openText(P.toJSON(q), 'Block.partcraft.json');
  });
  await settle(page); step('block open');
  await page.evaluate(() => window.partcraft.editSketch(window.partcraft.part.features[0].id)); await page.waitForTimeout(400);
  await page.click('[data-sketch-grid]'); await page.waitForTimeout(200);
  await page.evaluate(() => window.partcraft.exitSketch()); await settle(page);
  await page.evaluate(() => window.partcraft.selectFeature(null)); await settle(page); step('grid on');   // nothing picked: Properties shows the part
  await settings(page, 'input[name="pcDimDraw"]'); await page.uncheck('input[name="pcDimDraw"]'); await closeSettings(page);
  await page.selectOption('[data-unit-switch]', 'infrac'); await settle(page);
  await pickProp(page, 'part-unit-step', '8');
  await pickProp(page, 'part-material', 'c0');
  await page.evaluate(() => { window.partcraft.run('export-print'); });   // the print check window stays open
  const gap = page.locator('input[data-print-clearance]');
  await gap.fill('0.3'); await gap.press('Tab'); await settle(page); step('print clearance typed');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  s = await state(page);
  ok(s.unit?.unit === 'in' && s.unit.step === 8 && s.material === 'PETG' && s.gap === 0.3 && s.grid === true && s.dimDraw === false, 'the design is set up: ' + JSON.stringify(s));
  await page.click('[data-props] [data-new-design-use]'); await page.waitForTimeout(300);
  const line = await panelLine(page);
  ok(line?.has === 'yes' && /PETG/.test(line.text) && /0\.3/.test(line.text) && /grid on/.test(line.text), 'the panel says what is saved: ' + line?.text);
  await page.locator('[data-props] [data-new-design-block]').scrollIntoViewIfNeeded();
  await shot(page, '1-saved');
  // change what New should set again
  await settings(page, 'input[name="pcDimDraw"]'); await page.check('input[name="pcDimDraw"]'); await closeSettings(page);
  await page.selectOption('[data-unit-switch]', 'cm'); await settle(page);
  await newDesign(page);
  s = await state(page);
  ok(s.features === 0 && s.unit?.unit === 'in' && s.unit.style === 'fraction' && s.unit.step === 8 && s.switch === 'infrac', '1: New is in inches, eighths, though cm was picked last: ' + JSON.stringify(s.unit));
  ok(s.material === 'PETG' && Math.abs(s.density - 1.27) < 1e-12 && s.card && s.gap === 0.3, '1: New has PETG (its card too) and Print clearance 0.3');
  ok(s.grid === true && s.dimDraw === false, '1: New has the sketch grid on and Dimension as you draw off');
  await shot(page, '2-new-design');
  await load(page, 'reload');
  s = await state(page);
  ok(s.unit?.step === 8 && s.material === 'PETG' && s.gap === 0.3, 'the first design after a reload has them too');

  // ---- 1b (0.15 MW.796): Apply to this design, on another open part
  const own = JSON.stringify({ format: 'partcraft', version: 2, name: 'Own', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [], material: { name: 'Steel', density: 7.85 }, printClearance: 0.1 });
  await page.evaluate(() => window.partcraft.editor.setGrid(false));
  await settings(page, 'input[name="pcDimDraw"]'); await page.check('input[name="pcDimDraw"]'); await closeSettings(page);
  await page.evaluate((t) => window.partcraft.openText(t, 'Own.partcraft.json'), own); await settle(page);
  s = await state(page);
  ok(s.unit === null && s.material === 'Steel' && s.gap === 0.1 && s.grid === false && s.dimDraw === true, '1b: another part is open with its own settings: ' + JSON.stringify(s));
  await page.locator('[data-props] [data-new-design-apply]').scrollIntoViewIfNeeded();
  await page.click('[data-props] [data-new-design-apply]'); await settle(page);
  s = await state(page);
  ok(s.unit?.unit === 'in' && s.unit.step === 8 && s.switch === 'infrac' && s.material === 'PETG' && s.card && s.gap === 0.3, '1b: Apply to this design: units, material and clearance changed: ' + JSON.stringify(s));
  ok(s.grid === true && s.dimDraw === false, '1b: the sketch grid and the Sketching tick changed too: ' + await page.textContent('[data-status]'));
  await shot(page, '2b-applied');
  await page.click('[data-cmd="undo"]'); await settle(page);
  s = await state(page);
  ok(s.unit === null && s.switch === 'mm' && s.material === 'Steel' && s.density === 7.85 && s.gap === 0.1, '1b: one Undo returns the part\u2019s own units, material and clearance: ' + JSON.stringify(s));
  ok(s.grid === true && s.dimDraw === false, '1b: Undo leaves the grid and ticks (settings)');
  // a default with no material leaves the open part's material as it is
  const kept = s.saved;
  await page.evaluate(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Bare', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Bare.partcraft.json')); await settle(page);
  await page.click('[data-props] [data-new-design-use]'); await page.waitForTimeout(300);
  await page.evaluate((t) => window.partcraft.openText(t, 'Own.partcraft.json'), own); await settle(page);
  await page.click('[data-props] [data-new-design-apply]'); await settle(page);
  s = await state(page);
  ok(s.saved.material === undefined && s.material === 'Steel' && s.gap === 0.1 && s.unit === null, '1b: a saved default with no material (and no clearance) leaves the part\u2019s own: ' + JSON.stringify(s));
  // back to the PETG default for the checks below
  await page.evaluate((r) => { window.partcraft.settings.newDesignDefaults = r; }, kept);
  await settings(page, 'input[name="pcDimDraw"]'); await page.uncheck('input[name="pcDimDraw"]'); await closeSettings(page);

  // ---- 2: an older millimeter file keeps its own settings; Reset
  await page.evaluate((t) => window.partcraft.openText(t, 'Old.partcraft.json'), metricFile); await settle(page);
  s = await state(page);
  ok(s.unit === null && s.switch === 'mm' && s.material === null && s.gap === null, '2: an older metric file stays metric, with no material and no clearance');
  await page.click('[data-props] [data-new-design-reset]'); await page.waitForTimeout(300);
  ok((await panelLine(page))?.has === 'no' && (await state(page)).saved === null, '2: Reset to standard defaults forgets it: ' + await page.textContent('[data-status]'));
  ok(await page.locator('[data-props] [data-new-design-apply]').isDisabled(), '2: Apply to this design is off with nothing saved');
  await newDesign(page);
  s = await state(page);
  ok(s.unit === null && s.switch === 'mm' && s.material === null && s.gap === null && s.grid === false, '2: New is millimeters again, no material, no clearance, grid off: ' + JSON.stringify(s));
  ok(s.dimDraw === false, '2: the Sketching ticks stay as they were');

  // ---- 3: save again, keep it in a profile, export, a browser with no site data imports it
  await page.selectOption('[data-unit-switch]', 'in'); await settle(page);
  await pickProp(page, 'part-material', 'c0');
  await page.click('[data-props] [data-new-design-use]'); await page.waitForTimeout(300);
  await settings(page, '[data-pc-prof-name]');
  await page.fill('[data-pc-prof-name]', 'Shop'); await page.click('[data-pc-prof-save]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pc-prof-exportall]')]);
  const file = path.join(OUT, 'shop.partcraft-settings.json'); await dl.saveAs(file);
  ok(JSON.parse(fs.readFileSync(file, 'utf8')).profiles[0].values.newDesignDefaults?.material?.name === 'PETG', '3: the exported settings file carries the default');
  await closeSettings(page);
  await page.click('[data-props] [data-new-design-reset]'); await push(page);   // forget it here and in the account copy, so the second browser starts with none
  await a.ctx.close();
  const b = await visit(); page = b.page;
  ok((await state(page)).saved === null, '3: the second browser starts with none');
  await settings(page, '[data-pc-prof-name]');
  await page.setInputFiles('[data-pc-prof-file]', file); await page.waitForTimeout(400);
  await page.click('[data-pc-prof-list] > li [data-pc-prof-act="apply"]');
  const lines = await page.textContent('[data-pc-prof-pending]');
  ok(/Default for new designs: not set → saved settings/.test(lines), '3: Apply lists the default for new designs: ' + lines);
  await page.click('[data-pc-prof-go]'); await page.waitForTimeout(300);
  await closeSettings(page);
  ok((await panelLine(page))?.has === 'yes', '3: the Part panel shows it as saved, with no reload');
  await newDesign(page);
  s = await state(page);
  ok(s.unit?.unit === 'in' && s.material === 'PETG' && s.card && s.dimDraw === false, '3: New has the imported defaults: ' + JSON.stringify(s));
  await shot(page, '3-imported');
  // leave the lab account as it was found: other checks sign in as it
  await settings(page, 'input[name="pcDimDraw"]'); await page.check('input[name="pcDimDraw"]'); await closeSettings(page);
  await page.click('[data-props] [data-new-design-reset]'); await push(page);
  await b.ctx.close();

  // ---- 4 (0.15 MW.392): New asks part, assembly or both
  const c = await visit(); page = c.page;
  const kind = () => page.evaluate(() => ({ mode: window.partcraft.mode, features: window.partcraft.part.features.length, designKind: window.partcraft.part.designKind ?? null,
    card: document.querySelectorAll('[data-kind-ask]').length, pressed: document.querySelector('[data-kind-choice][aria-pressed="true"]')?.dataset.kindChoice ?? null,
    focus: document.activeElement?.dataset?.kindChoice ?? null, tree: document.querySelector('[data-tree]').textContent.replace(/\s+/g, ' ').trim().slice(0, 160), status: document.querySelector('[data-status]').textContent }));
  const press = async () => { await newDesign(page); await page.waitForTimeout(300); return kind(); };
  await page.evaluate(() => { localStorage.removeItem('partcraft.newKind'); localStorage.removeItem('partcraft.docKinds'); });
  let k = await kind();
  ok(k.card === 0, '4: opening the page does not ask');
  k = await press();
  ok(k.card === 1 && k.pressed === 'part' && k.focus === 'part' && k.features === 0 && k.mode === 'model', '4: New asks, Part preselected, the empty part is there at once: ' + JSON.stringify(k));
  await shot(page, '4a-ask');
  await page.click('[data-kind-choice="assembly"]'); await page.waitForTimeout(800);
  k = await kind();
  ok(k.card === 0 && k.mode === 'assembly' && /Parts/.test(k.tree), '4: Assembly opens with the assembly tree: ' + JSON.stringify(k));
  ok(await page.locator('[data-cmd="asm-insert-file"]').first().isEnabled(), '4: the assembly Insert tool is on');
  await shot(page, '4b-assembly');
  k = await press();
  ok(k.card === 1 && k.pressed === 'assembly' && k.focus === 'assembly', '4: the next New has Assembly preselected: ' + JSON.stringify(k));
  await page.keyboard.press('Enter'); await page.waitForTimeout(800);
  ok((await kind()).mode === 'assembly', '4: Enter accepts it');
  k = await press();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  k = await kind();
  ok(k.card === 0 && k.mode === 'model', '4: Escape leaves a part');

  // a part with work in it: the kind changes from File, nothing is lost
  const oldPart = await page.evaluate(() => { const P = window.partcraft.P, S = window.partcraft.S, q = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [-20, -20], [20, 20]);
    const f = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(q, 'extrude', { sketch: f.id, depth: 6 }); return P.toJSON(q); });
  await page.evaluate((t) => window.partcraft.openText(t, 'Old.partcraft.json'), oldPart); await settle(page);
  k = await kind();
  ok(k.card === 0 && k.features === 2 && k.designKind === null && k.mode === 'model', '4: an older part file opens unchanged, with no question');
  const setKind = async (v) => { await page.evaluate(() => { window.partcraft.run('design-kind'); }); await page.waitForSelector('dialog[open] [data-kind-dialog]'); await page.check(`dialog[open] input[value="${v}"]`); await page.click('dialog[open] button[data-key="ok"]'); await settle(page); await page.waitForTimeout(400); };
  await setKind('both');
  k = await kind();
  ok(k.designKind === 'both' && k.features === 2 && k.mode === 'model' && await page.locator('[data-cmd="asm-new"]').first().isEnabled(), '4: Part and assembly keeps the features; Assembly is offered: ' + JSON.stringify(k));
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.evaluate(() => { delete window.showSaveFilePicker; window.partcraft.run('save'); })]);
  if (dl2) { const f = path.join(OUT, 'both.partcraft.json'); await dl2.saveAs(f); ok(JSON.parse(fs.readFileSync(f, 'utf8')).designKind === 'both', '4: the saved part file holds the kind'); }
  else ok(false, '4: Save gave a download');
  await setKind('assembly');
  const asm = await page.evaluate(() => ({ mode: window.partcraft.mode, tree: document.querySelector('[data-tree]').textContent }));
  ok(asm.mode === 'assembly' && /Block/.test(asm.tree), '4: Assembly puts the part into a new assembly');
  await page.evaluate(() => { window.partcraft.run('design-kind'); }); await page.waitForSelector('dialog[open] [data-kind-dialog]');
  ok(await page.locator('dialog[open] input[value="part"]').isDisabled(), '4: with a part placed, Part cannot be picked, and the dialog says why');
  await shot(page, '4c-dialog');
  await page.click('dialog[open] button[data-key="cancel"]');
  const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.evaluate(() => { window.partcraft.run('save'); })]);
  let oldAsm = null;
  if (dl3) { const f = path.join(OUT, 'x.partcraft-asm.json'); await dl3.saveAs(f); const j = JSON.parse(fs.readFileSync(f, 'utf8')); ok(!('designKind' in j), '4: an assembly kind needs no field'); oldAsm = JSON.stringify(j); }
  else ok(false, '4: Save gave the assembly');
  await page.evaluate(() => window.partcraft.run('asm-close')); await page.waitForTimeout(500);
  k = await kind();
  ok(k.mode === 'model' && k.features === 2, '4: closing the assembly returns to the part, all features there');
  await page.evaluate((t) => window.partcraft.openText(t, 'Old.partcraft-asm.json'), oldAsm); await settle(page); await page.waitForTimeout(500);
  ok((await kind()).mode === 'assembly' && (await kind()).card === 0, '4: an older assembly file opens, with no question');

  // recent files: three kinds, three icons with spoken names; opening one never asks
  await load(page, 'reload');
  await page.evaluate(async ([p, a]) => {
    const { getHost } = await import('/assets/apps/partcraft/dev/host.js');
    const host = getHost({ app: 'partcraft' }), root = await navigator.storage.getDirectory();
    for (const [name, text] of [['Old.partcraft.json', p], ['Old.partcraft-asm.json', a], ['Pair.partcraft.json', JSON.stringify({ ...JSON.parse(p), designKind: 'both' })]]) {
      const handle = await root.getFileHandle(name, { create: true }), w = await handle.createWritable(); await w.write(text); await w.close();
      await host.recent.add({ name, size: text.length, path: null, handle }, 'open');
    }
  }, [oldPart, oldAsm]);
  const icons = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-recent-files] [data-recent]')].map((r) => { const i = r.querySelector('.shell-recent-open i.bi'); return [r.querySelector('.shell-recent-name').textContent, i.getAttribute('aria-label') + ' ' + i.classList[1]]; })));
  await page.waitForTimeout(800);
  let ic = await icons();
  ok(ic['Old.partcraft.json'] === 'Part bi-box' && ic['Old.partcraft-asm.json'] === 'Assembly bi-boxes', '4: recent files show a part and an assembly icon with names: ' + JSON.stringify(ic));
  await page.click('[data-recent-files] [data-recent-open] >> text=Pair.partcraft.json'); await page.waitForTimeout(1500); await settle(page);
  k = await kind();
  ok(k.card === 0 && k.designKind === 'both' && k.features === 2, '4: a file opened from the list does not ask: ' + JSON.stringify(k));
  await load(page, 'reload'); await page.waitForTimeout(800);
  ic = await icons();
  ok(ic['Pair.partcraft.json'] === 'Part and assembly bi-box-seam', '4: after opening, the pair shows its own icon: ' + JSON.stringify(ic));
  await shot(page, '4d-recent');

  // dropped file
  await page.evaluate((t) => { const d = new DataTransfer(); d.items.add(new File([t], 'Drop.partcraft.json')); document.querySelector('[data-stage]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); }, oldPart);
  await page.waitForTimeout(1500); await settle(page);
  k = await kind();
  ok(k.card === 0 && k.features === 2, '4: a dropped file does not ask');

  // do not ask
  await press();
  await page.check('[data-kind-skip]'); await page.click('[data-kind-choice="both"]'); await page.waitForTimeout(300);
  ok((await kind()).designKind === 'both', '4: Part and assembly picked for a new design');
  k = await press();
  ok(k.card === 0 && k.designKind === 'both', '4: with "do not ask", New takes the last choice: ' + JSON.stringify(k));
  await settings(page, 'input[name="pcNewAsk"]'); ok(!(await page.isChecked('input[name="pcNewAsk"]')), '4: Settings shows asking off');
  await page.check('input[name="pcNewAsk"]'); await closeSettings(page);
  ok((await press()).card === 1, '4: Settings turns the question back on');
  await page.click('[data-kind-choice="part"]');
  // the start hint turned off: New still asks, in a box of its own
  await page.evaluate(() => document.querySelector('[data-hint]').setAttribute('data-hint-dismissed', ''));
  k = await press();
  ok(k.card === 1 && await page.locator('[data-kind-alone] [data-kind-ask]').isVisible(), '4: with the start hint turned off, New still asks');
  await shot(page, '4f-alone');
  await page.click('[data-kind-choice="part"]');
  ok(await page.locator('[data-kind-alone]').count() === 0, '4: answering takes the box away');
  await page.evaluate(() => document.querySelector('[data-hint]').removeAttribute('data-hint-dismissed'));

  // Documents list: a folder with a part, an assembly and the pair (the browser's own private folder stands in for a picked one)
  await page.evaluate(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); window.partcraft.run('documents'); });
  await page.waitForSelector('[data-vault-pick]', { timeout: 20000 }); await page.click('[data-vault-pick]'); await page.waitForTimeout(1500);
  // loose files are listed once the folder is a documents folder: your name (asked once), then the folder's name
  if (await page.locator('[data-vault-init]').count()) await page.click('[data-vault-init]');
  for (let n = 0; n < 3 && await page.locator('[data-vault-prompt] input').count(); n++) {
    const i = page.locator('[data-vault-prompt] input').first(); await i.fill('mw392'); await i.press('Enter'); await page.waitForTimeout(1200);
    if (!(await page.locator('[data-vault-prompt]').count()) && await page.locator('[data-vault-init]').count()) await page.click('[data-vault-init]');
  }
  const docs = await page.evaluate(() => [...document.querySelectorAll('.cc-vault-untracked li, .cc-vault-row')].map((li) => (li.querySelector('.pc-kind-icon')?.getAttribute('aria-label') || '-') + ' ' + li.textContent.trim().slice(0, 30)));
  ok(['Part Old.partcraft.json', 'Assembly Old.partcraft-asm.json', 'Part and assembly Pair.'].every((w) => docs.some((d) => d.startsWith(w))), '4: the Documents list shows the icons: ' + JSON.stringify(docs));
  await page.evaluate(() => { const d = document.querySelector('.cc-vault-untracked'); if (d) d.open = true; }); await shot(page, '4e-documents');
  await c.ctx.close();
  }
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await page?.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {});
}
// the site's rate limit (429) is named apart: many checks run against it at once
const real = problems.filter((x) => !/status of 429/.test(x));
ok(real.length === 0, 'no console or page errors' + (real.length ? ': ' + real.slice(0, 5).join(' | ') : ''));
if (limited.length) console.log('  note: ' + limited.length + ' requests were rate limited (429): ' + [...new Set(limited)].slice(0, 8).join(' '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
