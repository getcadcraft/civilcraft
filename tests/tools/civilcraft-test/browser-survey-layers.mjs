#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-survey-layers.mjs — MW.1316 at https://getcadcraft.com/lab/civilcraft: levels of the ticked layers only, and levels kept as a
 * surface of their own. The DXF files are written here.
 *   tools/gpu-remote/run.sh --session mw1316 --lab -- tools/civilcraft-test/browser-survey-layers.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/civilcraft-survey-layers'));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };

// our own drawing: 12 levels on SURVEY-LEVELS and 9 on DESIGN-LEVELS (about 1 m higher) over 60 x 40 m, and one line
const pairs = (...a) => a.reduce((s, v, i) => s + (i % 2 ? v : '  ' + v) + '\n', '');
const text = (layer, x, y, z) => pairs(0, 'TEXT', 8, layer, 10, x, 20, y, 30, 0, 40, 1, 1, z.toFixed(2));
const dxf = (ents) => pairs(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES') + ents + pairs(0, 'ENDSEC', 0, 'EOF');
let ents = pairs(0, 'LINE', 8, 'LINES', 10, 0, 20, 0, 30, 0, 11, 60, 21, 40, 31, 0);
for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) ents += text('SURVEY-LEVELS', i * 20, j * 20, 104 + i * 0.1 + j * 0.2 + 0.07);
for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) ents += text('DESIGN-LEVELS', i * 30, j * 20, 105.3 + i * 0.15 + j * 0.2);
const main = path.join(OUT, 'two-layers.dxf'); fs.writeFileSync(main, dxf(ents));
const lineEnts = (n) => Array.from({ length: n }, (_, i) => text('SPOTS', i * 10, i * 10, 101.5 + i)).join('') + pairs(0, 'LINE', 8, 'LINES', 10, 0, 20, 0, 30, 0, 11, 60, 21, 40, 31, 0);
const two = path.join(OUT, 'two-levels.dxf'); fs.writeFileSync(two, dxf(lineEnts(2)));
const row = path.join(OUT, 'one-line-levels.dxf'); fs.writeFileSync(row, dxf(lineEnts(5)));

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    new MutationObserver(() => { const b = document.querySelector('[data-autosave-dialog][open] [data-autosave-discard]'); if (b) b.click(); })
      .observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 20000 });
  const open = async (file) => {
    await page.setInputFiles('[data-file]', file);
    await page.waitForSelector('dialog[data-cad-dialog][open] [data-sv-sec]', { timeout: 30000 });
  };
  const linesOff = async () => { for (const box of await page.$$('dialog[data-cad-dialog] [data-cad-layer] input[type="checkbox"]')) await box.uncheck(); };
  const txt = (sel) => page.$eval(sel, (e) => e.textContent.trim());
  const state = () => page.evaluate(() => { const p = window.civilcraft.project; return { n: p.points.length, extras: p.extraList().map((m) => ({ id: m.id, name: m.name, nPts: m.nPts, from: m.from })), ground: JSON.stringify(p.state.surface), undo: p.undoStack.length }; });
  const layers = () => page.$$eval('[data-sv-layers] label', (l) => l.map((x) => x.textContent.trim() + (x.querySelector('input').checked ? ' [x]' : ' [ ]')));

  console.log('== 1 the layers with levels');
  await open(main);
  const l1 = await layers();
  ok(l1.join('|') === 'SURVEY-LEVELS (12) [x]|DESIGN-LEVELS (9) [x]', 'both layers, counts, ticked', l1);
  ok(/^Take 21 levels/.test(await txt('[data-sv-take-label]')), 'the sentence counts 21');
  ok(await page.isChecked('[data-sv-as="points"]') && await page.isHidden('[data-sv-name]'), 'starts on Add to the survey points');

  console.log('== 2 untick DESIGN-LEVELS, import points');
  await page.uncheck('[data-sv-layer="DESIGN-LEVELS"]');
  ok(/^Take 12 levels/.test(await txt('[data-sv-take-label]')), 'the sentence follows the tick');
  await page.check('[data-sv-take]');
  ok(/^12 survey points/.test(await txt('[data-sv-what]')), 'what will come in', await txt('[data-sv-what]'));
  const rep = await txt('[data-sv-report]');
  ok(!/on top of another/.test(rep), 'the check is on the ticked layer only (no doubled points)', rep);
  await page.check('[data-sv-layer="DESIGN-LEVELS"]');
  ok(/on top of another/.test(await txt('[data-sv-report]')), 'with both layers the check finds the doubled places');
  await page.uncheck('[data-sv-layer="DESIGN-LEVELS"]');
  await page.screenshot({ path: path.join(OUT, '1-ticks.png') });
  await linesOff();
  await page.click('dialog[data-cad-dialog] [data-cad-go]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 12);
  const zs = await page.evaluate(() => window.civilcraft.project.points.map((p) => ({ z: p.z, d: p.d })));
  ok(zs.every((p) => p.d === 'SURVEY-LEVELS'), '12 points, none from the other layer', zs.slice(0, 3));
  // a ground from those 12 points (in the units the project is in)
  await page.waitForFunction(() => !!window.civilcraft.project.eg().surface);
  const before = await state();

  console.log('== 3 DESIGN-LEVELS as a surface of its own');
  await open(main);
  ok((await layers()).join('|') === 'SURVEY-LEVELS (12) [x]|DESIGN-LEVELS (9) [ ]', 'the tick is remembered for the file name', await layers());
  await page.check('[data-sv-layer="DESIGN-LEVELS"]');
  await page.uncheck('[data-sv-layer="SURVEY-LEVELS"]');
  await page.check('[data-sv-take]');
  await page.check('[data-sv-as="own"]');
  ok(await page.inputValue('[data-sv-name]') === 'DESIGN-LEVELS', 'the name box is filled with the layer name', await page.inputValue('[data-sv-name]'));
  await page.fill('[data-sv-name]', 'Design levels');
  ok(/^Take 9 levels \(9 from text/.test(await txt('[data-sv-take-label]')), 'the take box no longer says survey points', await txt('[data-sv-take-label]'));
  await linesOff();
  await page.screenshot({ path: path.join(OUT, '2-own.png') });
  await page.click('dialog[data-cad-dialog] [data-cad-go]');
  await page.waitForFunction(() => window.civilcraft.project.extraList().length === 1);
  const after = await state();
  ok(after.n === 12 && after.ground === before.ground, 'ground and survey points unchanged', [after.n]);
  ok(after.extras[0].name === 'Design levels' && after.extras[0].nPts === 9 && after.extras[0].from === 'levels', 'the surfaces list has Design levels, 9 points', after.extras);
  ok(after.undo === before.undo + 1, 'one undo step', [before.undo, after.undo]);
  ok(/Design levels/.test(await txt('[data-xsurfaces]')) && /9 points/.test(await txt('[data-xsurfaces]')), 'listed in the Surface panel');
  const scene = await page.evaluate(async () => { const m = await import('/assets/apps/civilcraft/dev/site3d.js'); return m.buildSite3D(m.siteInput(window.civilcraft.project), {}).meshes.map((x) => x.key).filter((k) => /^xs:/.test(k)); });
  ok(scene.length === 1 && (await page.evaluate(() => window.civilcraft.project.extraViews3d().length)) === 1, 'it has a 3D mesh and contours like the other extra surfaces', scene);
  await page.screenshot({ path: path.join(OUT, '3-plan.png') });
  await page.evaluate(() => window.civilcraft.command('undo'));
  ok((await state()).extras.length === 0, 'Undo takes it away');
  await page.evaluate(() => window.civilcraft.command('redo'));
  ok((await state()).extras.length === 1, 'Redo brings it back');

  console.log('== 4 volume between surfaces and LandXML');
  await page.evaluate(() => window.civilcraft.command('surface-volume'));
  await page.waitForSelector('[data-sv-base]');
  await page.selectOption('[data-sv-base]', 'eg');
  await page.selectOption('[data-sv-comp]', (await state()).extras[0].id);
  await page.waitForSelector('dd[data-sv-fill]');
  const fill = await txt('dd[data-sv-fill]'), cut = await txt('dd[data-sv-cut]');
  ok(parseFloat(fill.replace(/,/g, '')) > 1000 && /^0(\.0)?\s/.test(cut), 'a fill figure between Ground and Design levels', { fill, cut });
  await page.screenshot({ path: path.join(OUT, '4-volume.png') });
  await page.click('[data-sv-close]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.cv-tools [aria-label="Export"] [data-cmd="landxml"]')]);
  const lx = path.join(OUT, 'export.xml'); await dl.saveAs(lx);
  const names = [...fs.readFileSync(lx, 'utf8').matchAll(/<Surface name="([^"]*)"/g)].map((m) => m[1]);
  ok(names.length === 2 && names[1] === 'Design levels', 'LandXML writes it as a further surface', names);

  console.log('== 6 the ticks and the choice are remembered');
  await open(main);
  ok((await layers()).join('|') === 'SURVEY-LEVELS (12) [ ]|DESIGN-LEVELS (9) [x]' && await page.isChecked('[data-sv-as="own"]') && await page.inputValue('[data-sv-name]') === 'Design levels', 'ticks, choice and name come back', await layers());
  await page.uncheck('[data-sv-layer="DESIGN-LEVELS"]');
  ok((await txt('[data-sv-take-label]')) === 'No layer with levels is ticked.' && await page.isDisabled('[data-sv-take]'), 'nothing ticked is said');
  await page.click('dialog[data-cad-dialog] .cv-dlg-foot .btn-line');

  console.log('== 5 refusals');
  for (const [file, what] of [[two, 'two levels'], [row, 'levels on one line']]) {
    const was = await state();
    await open(file);
    ok(await page.isChecked('[data-sv-as="points"]'), what + ': another file starts on its own choice');
    await page.check('[data-sv-take]');
    await page.check('[data-sv-as="own"]');
    await page.click('dialog[data-cad-dialog] [data-cad-go]');
    const why = await txt('[data-sv-why]');
    const now = await state();
    ok(/at least three levels/.test(why) && await page.isVisible('[data-sv-why]') && await page.isVisible('dialog[data-cad-dialog][open]'), what + ': refused in words', why);
    ok(now.n === was.n && now.extras.length === was.extras.length && now.undo === was.undo, what + ': nothing added', [was.undo, now.undo]);
    if (what === 'levels on one line') await page.screenshot({ path: path.join(OUT, '5-refused.png') });
    await page.click('dialog[data-cad-dialog] .cv-dlg-foot .btn-line');
  }
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3));
} catch (e) { fail++; console.log('  FAIL ' + (e?.stack || e)); }
finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
