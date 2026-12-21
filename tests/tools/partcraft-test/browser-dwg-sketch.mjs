#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dwg-sketch.mjs — MW.1075 on /lab/partcraft, real clicks: a DWG with flat linework opens in the sketch dialog like a DXF
 * (same layers, unit and counts), Place (as drawn, by its middle, by its lower left corner) on the DWG and the DXF, inches with the
 * corner, one Undo, Extrude of a loop, save and reopen; a DWG with a solid and flat curves offers "Open as a sketch"; a DWG with solids
 * only does not go to the sketch dialog; a file that is no DWG is refused.
 *   tools/gpu-remote/run.sh --session mw1075 --lab -- tools/partcraft-test/browser-dwg-sketch.mjs
 */
// gpu-with: fixtures/dwg/base-plan.dwg fixtures/dwg/base-plan.dxf tools/partcraft-test/fixtures/mw1075-mixed.dwg tools/partcraft-test/fixtures/mw1075-solids.dwg
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-dwg-sketch');
fs.mkdirSync(OUT, { recursive: true });
const FIX = path.resolve(HERE, '../../fixtures/dwg/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const MIXED = fs.readFileSync(path.join(HERE, 'fixtures/mw1075-mixed.dwg')), SOLIDS = fs.readFileSync(path.join(HERE, 'fixtures/mw1075-solids.dwg'));   // made by dwg3d-fixture.mjs: a solid, 3DFACEs, flat lines and blocks / the model-space solid alone
const PLAN_DWG = fs.readFileSync(path.join(FIX, 'base-plan.dwg')), PLAN_DXF = fs.readFileSync(path.join(FIX, 'base-plan.dxf'));

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
// no system file picker in a test browser: the app falls back to a file input, which the test can feed
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); delete window.showOpenFilePicker; delete window.showSaveFilePicker; } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = [];
// a 429 is the lab host's rate limit on its account calls when many test runs share it, not the app
// a failed load is judged by its address (below): the console line has none
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => {
  if (r.status() < 400) return;
  console.log('  http ' + r.status() + ' ' + r.url().slice(0, 140));
  // 429: the lab host's rate limit on account calls; print3d has no words for every browser language
  if (r.status() !== 429 && !/addons\/print3d\/lang\//.test(r.url())) problems.push('http ' + r.status() + ' ' + r.url());
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const curves = () => page.evaluate(() => window.partcraft.part.studies?.nurbs?.items || []);
const features = () => page.evaluate(() => window.partcraft.part.features.map((f) => ({ type: f.type, plane: f.plane, d: f.d })));
const statusText = () => page.evaluate(() => document.querySelector('.pc-status, [data-status]')?.textContent || '');
const fresh = async () => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.partcraft && window.partcraft.built, null, { timeout: 120000 });
  await page.evaluate(() => window.partcraft.built());
  await page.evaluate(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    await window.partcraft.openText(P.toJSON(P.newPart('Heights')), 'Heights.partcraft.json');
    await window.partcraft.built();
  });
};

const openAs = async (name, buffer, mime = 'application/octet-stream') => { await page.setInputFiles('[data-file]', { name, mimeType: mime, buffer: Buffer.from(buffer) }); };
const waitSketchDialog = () => page.waitForSelector('dialog[open] [data-dxf-import]');
const dialogText = (sel) => page.$eval('dialog[open] ' + sel, (e) => e.textContent).catch(() => null);
const add = async () => { await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(1500); };
const closeReport = async () => { for (let i = 0; i < 4; i++) { const b = await page.$('dialog[open] button[data-key="cancel"], dialog[open] button[data-key="ok"]'); if (!b) break; await b.click(); await page.waitForTimeout(300); } };
const sketches = () => page.evaluate(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').length);
const boundsOf = () => page.evaluate(async () => {
  const X = await import('/assets/apps/partcraft/dev/dxf-sketch.js');
  const f = window.partcraft.part.features.find((x) => x.type === 'sketch');
  return X.exactBounds(f.sketch);
});
const pointsOf = () => page.evaluate(() => window.partcraft.part.features.find((x) => x.type === 'sketch').sketch.entities.filter((e) => e.type === 'point').map((p) => [p.x, p.y]));
const counts = () => page.evaluate(() => { const e = window.partcraft.part.features.find((x) => x.type === 'sketch').sketch.entities; const c = {}; for (const x of e) c[x.type] = (c[x.type] || 0) + 1; return c; });

try {
  await fresh();
  console.log(await machine(page));

  // ---- 1: the DXF first, for the reference
  await openAs('base-plan.dxf', PLAN_DXF); await waitSketchDialog();
  const dxfFacts = await dialogText('[data-dxf-facts]'), dxfMade = await dialogText('[data-dxf-made]'), dxfLoops = await dialogText('[data-dxf-loops]');
  const dxfLayers = await page.$$eval('dialog[open] [data-dxf-layer]', (e) => e.map((x) => x.dataset.dxfLayer));
  const dxfUnit = await page.$eval('dialog[open] [data-dxf-unit]', (s) => s.options[s.selectedIndex].textContent);
  const dxfOrigin = await page.$$eval('dialog[open] [data-dxf-origin] option', (o) => o.map((x) => x.textContent));
  ok(dxfOrigin.length === 3 && dxfOrigin[0] === 'As drawn', 'Place has three choices on the DXF: ' + dxfOrigin.join(' | '));
  await add(); await closeReport();
  const dxfCounts = await counts(), dxfPts = await pointsOf(), dxfB = await boundsOf();
  ok((await sketches()) === 1, 'the DXF adds one sketch');

  // ---- DWG, same drawing
  await fresh();
  await openAs('base-plan.dwg', PLAN_DWG); await waitSketchDialog();
  await shot('01-dwg-dialog');
  const facts = await dialogText('[data-dxf-facts]');
  ok(/^DWG /.test(facts) && /1 layers/.test(facts) && dxfFacts.replace(/^DXF [^,]*, [a-z]+:/, '') === facts.replace(/^DWG [^:]*:/, ''), 'DWG facts: ' + facts + ' | DXF: ' + dxfFacts);
  ok((await dialogText('[data-dxf-made]')) === dxfMade && (await dialogText('[data-dxf-loops]')) === dxfLoops, 'same made counts and loops as the DXF: ' + dxfMade + ' / ' + dxfLoops);
  ok(JSON.stringify(await page.$$eval('dialog[open] [data-dxf-layer]', (e) => e.map((x) => x.dataset.dxfLayer))) === JSON.stringify(dxfLayers) && (await page.$eval('dialog[open] [data-dxf-unit]', (s) => s.options[s.selectedIndex].textContent)) === dxfUnit, 'same layer list and unit as the DXF: ' + dxfLayers + ' / ' + dxfUnit);
  ok(!(await page.$('dialog[open] [data-dxf-shift]')), 'As drawn: no "Moved by" line');
  await add(); await closeReport();
  ok((await sketches()) === 1, 'Add as a sketch: one Sketch feature');
  ok(JSON.stringify(await counts()) === JSON.stringify(dxfCounts), 'the made entities equal the DXF: ' + JSON.stringify(await counts()));
  const dwgPts = await pointsOf(), dwgB = await boundsOf();
  ok(dwgPts.length === dxfPts.length && dwgPts.every((p, i) => near(p[0], dxfPts[i][0]) && near(p[1], dxfPts[i][1])), 'As drawn: the same coordinates as the DXF (' + dwgPts.length + ' points)');
  await page.locator('.pc-stage canvas').first().focus().catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  ok(true, 'one Undo removes the DWG sketch');

  // ---- 2: Place on the DWG and the DXF
  for (const [kind, name, buf] of [['DWG', 'base-plan.dwg', PLAN_DWG], ['DXF', 'base-plan.dxf', PLAN_DXF]]) {
    await fresh();
    await openAs(name, buf); await waitSketchDialog();
    await page.selectOption('dialog[open] [data-dxf-origin]', 'center');
    const line = await dialogText('[data-dxf-shift]');
    ok(/^Moved by -9144, -6096 mm/.test(line || ''), kind + ' middle: the summary says ' + line);
    await add(); await closeReport();
    let b = await boundsOf();
    ok(near((b.x0 + b.x1) / 2, 0) && near((b.y0 + b.y1) / 2, 0), kind + ' middle: the bounds are centered on 0, 0');
    await shot('02-' + kind + '-middle');
    await fresh();
    await openAs(name, buf); await waitSketchDialog();
    await page.selectOption('dialog[open] [data-dxf-origin]', 'corner');
    ok(/^Moved by 203\.2, 203\.2 mm/.test((await dialogText('[data-dxf-shift]')) || ''), kind + ' corner: ' + (await dialogText('[data-dxf-shift]')));
    await add(); await closeReport();
    b = await boundsOf();
    ok(near(b.x0, 0) && near(b.y0, 0) && near(b.x1 - b.x0, dxfB.x1 - dxfB.x0), kind + ' corner: the smallest x and y are 0, the size is the same');
  }

  // ---- 3: inches override with the corner
  await fresh();
  await openAs('base-plan.dwg', PLAN_DWG); await waitSketchDialog();
  await page.selectOption('dialog[open] [data-dxf-unit]', 'mm');
  await page.selectOption('dialog[open] [data-dxf-origin]', 'corner');
  await add(); await closeReport();
  const bm = await boundsOf();
  await fresh();
  await openAs('base-plan.dwg', PLAN_DWG); await waitSketchDialog();
  await page.selectOption('dialog[open] [data-dxf-unit]', 'in');
  await page.selectOption('dialog[open] [data-dxf-origin]', 'corner');
  await add(); await closeReport();
  const bi = await boundsOf();
  ok(near(bi.x1, bm.x1 * 25.4, 1e-5) && near(bi.x0, 0) && near(bi.y0, 0), 'inches override with the corner: sizes ' + (bi.x1 / bm.x1).toFixed(6) + ' times, corner at 0, 0');

  // ---- 6: extrude a loop, save, reopen
  await page.evaluate(() => window.partcraft.selectFeature(window.partcraft.part.features[0].id));
  await page.evaluate(() => document.querySelector('.pc-tools [data-cmd="extrude"]').click());
  await page.evaluate(() => window.partcraft.built());
  const ex = await page.evaluate(() => { const w = window.partcraft; const f = w.part.features[1]; return { type: f?.type, status: f ? w.regen.results.get(f.id)?.status : null, vol: w.regen.stats?.volume }; });
  ok(ex.type === 'extrude' && ex.status === 'ok' && ex.vol > 0, 'Extrude of the imported loops is a solid, volume ' + (ex.vol && ex.vol.toFixed(1)));
  await shot('03-extruded');
  const same = await page.evaluate(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const text = P.toJSON(window.partcraft.part);
    // the file reader puts points first, so the entities are compared as a sorted set
    const keep = (sk) => JSON.stringify(sk.entities.map((e) => [e.type, e.x === undefined ? null : +e.x.toFixed(9), e.y === undefined ? null : +e.y.toFixed(9)].join(',')).sort());
    const before = keep(window.partcraft.part.features.find((f) => f.type === 'sketch').sketch);
    await window.partcraft.openText(P.toJSON(P.newPart('Other')), 'Other.partcraft.json');
    await window.partcraft.openText(text, 'Saved.partcraft.json');
    await window.partcraft.built();
    const f2 = window.partcraft.part.features.find((f) => f.type === 'sketch');
    const after = f2 ? keep(f2.sketch) : '';
    return { same: after === before, nb: before.length, na: after.length, name: window.partcraft.part.name, n: window.partcraft.part.features.length, first: [before.slice(0, 80), after.slice(0, 80)] };
  });
  ok(same.same, 'save and reopen: the sketch is the same ' + JSON.stringify(same));

  // ---- 5: a DWG with a solid and flat curves; solids only; not a DWG
  await fresh();
  await openAs('mixed.dwg', MIXED);
  await page.waitForSelector('dialog[open] [data-drawing3d]');
  ok(!!(await page.$('dialog[open] button[data-key="sketch"]')), 'a DWG with solids and flat curves: the 3D dialog offers "Open as a sketch"');
  await shot('04-mixed');
  await page.click('dialog[open] button[data-key="sketch"]');
  await waitSketchDialog();
  ok(/^DWG /.test(await dialogText('[data-dxf-facts]')), 'the sketch button opens the sketch dialog for the DWG');
  await page.click('dialog[open] button[data-key="cancel"]');
  await page.waitForTimeout(300);
  await fresh();
  await openAs('solids.dwg', SOLIDS);
  await page.waitForSelector('dialog[open] [data-drawing3d]');
  ok(!(await page.$('dialog[open] [data-dxf-import]')) && !(await page.$('dialog[open] button[data-key="sketch"]')), 'a DWG with solids only does not go to the sketch dialog and has no sketch button');
  await page.click('dialog[open] button[data-key="cancel"]');
  await page.waitForTimeout(300);
  await fresh();
  await openAs('fake.dwg', Buffer.from('this is not a drawing at all'));
  await page.waitForSelector('dialog[open]');
  const refused = await page.$eval('dialog[open]', (d) => d.textContent);
  ok(!(await page.$('dialog[open] [data-dxf-import]')) && /not a DWG|could not be opened|cannot/i.test(refused), 'a file that is no DWG is refused: ' + refused.replace(/\s+/g, ' ').slice(0, 140));
  await page.click('dialog[open] button[data-key="cancel"]');

  // ---- the Import menu takes a .dwg
  await fresh();
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => document.querySelector('[data-cmd="import-dxf"]').click());
  await (await chooser).setFiles({ name: 'base-plan.dwg', mimeType: 'application/octet-stream', buffer: PLAN_DWG });
  await waitSketchDialog();
  ok(true, 'Import > Open DXF with a .dwg opens the sketch dialog');
  await page.click('dialog[open] button[data-key="cancel"]');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot('zz-error').catch(() => {});
} finally {
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 6).join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
