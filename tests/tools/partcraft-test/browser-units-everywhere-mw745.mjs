#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-units-everywhere-mw745.mjs — 0.15 MW.745: the places that ignored the part unit. Equations read mixed numbers and
 * feet-inches; an empty part opens on its grid; Manufacture and assembly boxes show and take the unit with the G-code
 * unchanged; drawings offer decimal feet and a named unit. Real clicks and keys at /lab/partcraft, on the GPU workstation:
 *   tools/gpu-remote/run.sh --session mw745 --lab -- tools/partcraft-test/browser-units-everywhere-mw745.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw745');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const built = () => pc(() => window.partcraft.built());
const shot = async (name) => { await wait(200); await page.screenshot({ path: path.join(out, name + '.png') }); };
const unit = async (v) => { await page.selectOption('[data-unit-switch]', v); await wait(400); };
const fresh = async () => { await page.click('[data-cmd="new"]'); if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]'); await wait(500); await built(); };
// not awaited in the page: opening over unsaved work waits on a question this script must answer
const openText = async (json, name) => { await pc(([t, n]) => { window.partcraft.openText(t, n); }, [json, name]); await wait(800); while (await page.$('dialog[open] button[data-key="discard"]')) { await page.click('dialog[open] button[data-key="discard"]'); await wait(800); } await built(); await wait(400); };
// a "New designs" setting left on the shared lab account would win over the unit picked last (MW.675)
const noSavedDesign = async () => { const had = await pc(() => document.querySelector('[data-new-design-saved]')?.dataset.newDesignSaved || 'no block'); if (had === 'yes') { await pc(() => document.querySelector('[data-new-design-reset]').click()); await wait(1500); } console.log('  saved "New designs" setting before this: ' + had); };
const floor = () => pc(() => window.partcraft.view.canvas.dataset.floorGrid || '');

try {
  await page.goto(BASE + '/lab/partcraft?workspace=standard', { waitUntil: 'networkidle' });   // the shared account may have another layout picked
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await built();
  console.log(await machine(page));
  await pc(() => { try { localStorage.removeItem('partcraft.lastUnits'); localStorage.removeItem('partcraft.sketchGrid'); } catch {} });
  await fresh();

  console.log('\n== 1. equations: mixed numbers and feet-inches, unit in');
  await unit('in');
  await page.click('#pc-tab-params'); await wait();
  const add = async (name, expr) => { await page.fill('[data-new-name]', name); await page.fill('[data-new-expr]', expr); await page.click('[data-add-var]'); await wait(500); };
  await add('a', '1 1/2in'); await add('b', 'a + 1/2in'); await add('c', '3\' 6"'); await add('d', '3ft 6 1/2in');
  const shownV = (n) => page.inputValue(`tr[data-var="${n}"] .pc-pval`).catch(() => 'missing');
  ok(await shownV('a') === '1.5', 'a = 1 1/2in shows 1.5: ' + await shownV('a'));
  ok(await shownV('b') === '2', 'b = a + 1/2in shows 2: ' + await shownV('b'));
  ok(await shownV('c') === '42', 'c = 3\' 6" shows 42: ' + await shownV('c'));
  ok(await shownV('d') === '42.5', 'd = 3ft 6 1/2in shows 42.5: ' + await shownV('d'));
  await shot('01-params');

  console.log('\n== 2. an empty part opens on a grid of its unit');
  await noSavedDesign(); await unit('ftin'); await fresh();
  const made = await pc(() => [window.partcraft.mode, window.partcraft.part.sizeUnits?.unit || 'mm', window.partcraft.part.features.length].join());
  ok(made === 'model,ftin,0', 'a new part in ft-in, no sketch open: ' + made);
  ok(await floor() === '25.4/12', 'the grid under it: 1 in lines, 1 ft heavy lines: ' + await floor());
  await shot('02-grid-ftin');
  await unit('mm'); ok(await floor() === '10/10', 'a millimeter part: 10 mm lines: ' + await floor());
  await unit('in'); ok(await floor() === '6.35/4', 'an inch part: 1/4 in lines: ' + await floor());
  // a reset "New designs" default is not "Grid turned off"; the Grid button is
  await unit('mm'); await fresh();
  ok(await floor() === '10/10' && await pc(() => localStorage.getItem('partcraft.sketchGrid')) !== '0', 'after Reset of New designs, a new part still has its grid');
  await unit('in');
  const plate = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [101.6, 50.8]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 25.4 });
    return P.toJSON(part);
  });
  await openText(plate, 'Plate.partcraft.json');
  ok(await floor() === '', 'a part with a solid has no grid');
  ok((await pc(() => window.partcraft.part.sizeUnits || null)) === null, 'the opened file has no unit: millimeters');

  console.log('\n== 3. Manufacture follows the switch; the G-code does not');
  await page.selectOption('[data-workspace]', 'manufacture'); await page.waitForFunction(() => window.partcraft.workspace === 'manufacture');
  await page.click('[data-mnew]'); await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('.pc-tools [data-cmd="manufacture-face"]'); await page.waitForSelector('[data-mop]');
  const study = () => pc(() => JSON.stringify(window.partcraft.part.studies.manufacture));
  const result = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]'), null, { timeout: 180000 });
  const post = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]); const f = path.join(out, 'p.nc'); await dl.saveAs(f); return fs.readFileSync(f, 'utf8'); };
  const panel = () => pc(() => document.querySelector('[data-mop-panel], [data-partcraft]') && [...document.querySelectorAll('.pc-props label')].map((l) => l.textContent + '=' + (document.getElementById(l.htmlFor)?.value ?? '')));
  const readouts = () => pc(() => [...document.querySelectorAll('.pc-dl')].map((d) => d.textContent).join(' | '));
  const tab = async (k) => { await page.click(`[data-mtab="${k}"]`); await wait(400); };
  await wait(1500); await result();
  await tab('ops'); const gmm = await post(); const before = await study();
  await tab('setup'); const setupMm = await panel(), roMm = await readouts();
  await tab('ops'); await page.click('[data-mop]'); await wait(400); const opMm = await panel(), opRoMm = await readouts();
  ok(/ mm/.test(roMm) && /mm\/min/.test(opRoMm), 'millimeters: stock in mm, feeds in mm/min');
  await shot('03-mfg-mm');
  await unit('in'); await wait(800);
  const opIn = await panel(), opRoIn = await readouts();
  await shot('03-mfg-in-ops');
  ok(opIn.join() !== opMm.join() && opIn.some((x) => /step-down \(in\)=0\.0787/i.test(x)), 'the operation boxes are in inches: ' + opIn.join('; '));
  ok(/in\/min/.test(opRoIn) && !/mm/.test(opRoIn), 'the operation readouts are in inches: ' + opRoIn.slice(0, 220));
  await tab('setup'); const setupIn = await panel(), roIn = await readouts();
  await shot('03-mfg-in-setup');
  ok(setupIn.join() !== setupMm.join() && setupIn.some((x) => /\(in\)/.test(x)), 'the stock boxes are in inches: ' + setupIn.join('; '));
  ok(/ in(?![a-z])/.test(roIn) && !/\d mm/.test(roIn), 'the stock readout is in inches: ' + roIn.slice(0, 200));
  ok(await page.isVisible('[data-munitnote]'), 'Setup says the G-code stays in millimeters');
  await tab('tools'); await page.locator('[data-mtool]').first().click().catch(() => {}); await wait(300);
  const toolIn = await panel(), toolRo = await readouts();
  await shot('03-mfg-in-tools');
  ok(toolIn.some((x) => /Diameter \(in\)=/i.test(x)) && /ft\/min/.test(toolRo) && !/\dm\/min| mm/.test(toolRo), 'tool boxes and speeds in inches: ' + toolIn.slice(0, 8).join('; ') + ' || ' + toolRo.slice(0, 160));
  ok(await study() === before, 'switching the unit changed nothing stored in Manufacture');
  await tab('ops'); await result(); const gin = await post();
  ok(gin === gmm && gmm.length > 100, `the G-code is byte-identical (${gmm.length} and ${gin.length} characters)`);
  await page.click('[data-mop]'); await wait(300);
  const sd = page.locator('[data-mparam="stepdown"]');
  await sd.fill('1/4'); await sd.press('Tab'); await wait(600);
  ok(await pc(() => window.partcraft.part.studies.manufacture.ops[0].params.stepdown) === 6.35, '1/4 typed in the step-down box is 6.35 mm');
  await unit('mm');
  ok(await page.inputValue('[data-mparam="stepdown"]') === '6.35', 'back in millimeters the box reads 6.35');
  ok((await panel()).every((x) => !/\(in\)/.test(x)), 'no inch label is left');
  await unit('cm');
  ok(await page.inputValue('[data-mparam="stepdown"]') === '0.635', 'in centimeters 0.635: ' + await page.inputValue('[data-mparam="stepdown"]'));
  await unit('mm');
  await page.selectOption('[data-workspace]', 'design'); await wait(500);

  console.log('\n== 4. an assembly keeps its own unit');
  await unit('in');
  await pc(() => document.querySelector('[data-cmd="asm-new"]').click()); await wait(2000);
  ok(await pc(() => window.partcraft.mode) === 'assembly', 'assembly open');
  ok(await page.inputValue('[data-unit-switch]') === 'in', 'the new assembly is in the part\'s unit');
  await pc(() => document.querySelector('[data-cmd="asm-insert-copy"]').click()); await wait(2000);
  await shot('04-asm-first');
  const rows = await pc(() => window.partcraft.asm.instances.map((i) => i.id));
  await pc((id) => document.querySelector(`[data-inst="${id}"]`).click(), rows.at(-1)); await wait(800);
  const move = await pc(() => [...document.querySelectorAll('[data-move]')].map((i) => (document.querySelector(`label[for="${i.id}"]`)?.textContent || '') + '=' + i.value));
  await shot('04-asm-move');
  ok(move.length === 3 && move.every((x) => /\(in\)/.test(x)), 'the move boxes are in inches: ' + move.join('; '));
  if (move.length === 3) {
    const at = () => pc((id) => window.partcraft.asm.instances.find((i) => i.id === id).place.slice(), rows.at(-1));
    const a0 = await at();
    await page.fill('[data-move="x"]', '2'); await page.press('[data-move="x"]', 'Tab'); await page.click('[data-move-go]'); await wait(800);
    const a1 = await at(), d = a1.map((v, i) => v - a0[i]).filter((v) => Math.abs(v) > 1e-9);
    ok(d.length === 1 && Math.abs(d[0] - 50.8) < 1e-9, '2 typed moves it 50.8 mm: ' + d.join());
    const facts = await readouts();
    ok(/in³/.test(facts) && !/mm³/.test(facts), 'the volume reads in in³: ' + facts.slice(0, 160));
  }
  await unit('mm');
  ok(await pc(() => window.partcraft.asm.sizeUnits) === undefined, 'the switch in the assembly sets the assembly\'s unit (mm)');
  ok(await pc(() => window.partcraft.part.sizeUnits?.unit) === 'in', 'the part keeps inches');
  await unit('ft');
  const saved = await pc(() => { const a = window.partcraft.asm; return JSON.stringify({ ...a }); });
  ok(/"sizeUnits":\{"unit":"ft"\}/.test(saved), 'the unit is kept in the assembly');

  console.log('\n== 5. a drawing in decimal feet and in a named unit');
  await openText(JSON.stringify({ ...JSON.parse(plate), sizeUnits: undefined, ownUnit: { name: 'Hand', mark: 'hand', mm: 101.6 } }), 'Hand.partcraft.json');
  await page.click('.pc-tools [data-cmd="drawing"]');
  await page.waitForSelector('[data-draw="units"]', { state: 'attached', timeout: 60000 }); await page.waitForSelector('[data-sheet] svg text', { timeout: 60000 }); await wait(2500);
  const opts = await page.$$eval('[data-draw="units"] option', (o) => o.map((x) => x.value));
  ok(opts.includes('ft') && opts.includes('own'), 'the sheet offers decimal feet and Hand: ' + opts.join());
  const sheetText = () => pc(() => [...document.querySelectorAll('[data-sheet] svg text, [data-sheet] text')].map((e) => e.textContent).join(' | '));
  await page.selectOption('[data-draw="units"]', 'ft'); await wait(1500);
  let st = await sheetText();
  await shot('05-drawing-ft');
  ok(/decimal feet/.test(st), 'the title block names decimal feet');
  await page.selectOption('[data-draw="units"]', 'own'); await wait(1500);
  st = await sheetText();
  await shot('05-drawing-own');
  ok(/Hand \(1 hand = 101\.6 mm\)/.test(st), 'the title block names the unit: ' + (st.match(/Units:[^|]*/) || [st.slice(0, 200)])[0]);
  const fileText = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const ver = JSON.parse(fileText).version;
  ok(ver >= 99, 'the file is written as the newer version: ' + ver);
  await openText(fileText, 'Again.partcraft.json');
  ok(await pc(() => window.partcraft.part.drawing?.units?.name) === 'Hand', 'reopened: the drawing is still in Hand');

  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
} catch (err) {
  ok(false, 'stopped: ' + err.message);
  await page.screenshot({ path: path.join(out, 'failed.png') }).catch(() => {});
  console.log(problems.join('\n'));
}
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exitCode = fail ? 1 : 0;
