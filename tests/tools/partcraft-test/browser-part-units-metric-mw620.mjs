#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-units-metric-mw620.mjs — 0.15 MW.620: centimeters and meters, the unit switch on the status bar, the sketch grid
 * in the part's unit with snap, Measure in the part's unit. Real clicks and keys at /lab/partcraft.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-units-metric-mw620.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const BOX = '[data-dim-input]';
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await wait(60); };
  const units = () => pc(() => window.partcraft.part.sizeUnits || null);
  const partFeature = (type) => pc((type) => JSON.parse(JSON.stringify(window.partcraft.part.features.filter((f) => f.type === type).at(-1) || null)), type);

  console.log('\n== 1. the unit switch on the status bar');
  await pc(() => { try { localStorage.removeItem('partcraft.lastUnits'); localStorage.removeItem('partcraft.sketchGrid'); } catch {} });
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  ok(await page.isVisible('[data-unit-switch]'), 'the status bar has a unit switch');
  ok((await page.inputValue('[data-unit-switch]')) === 'mm' && (await units()) === null, 'a new part is in millimeters, the switch says so');
  const choices = await page.$$eval('[data-unit-switch] option', (o) => o.map((x) => x.value + '=' + x.textContent.trim()));
  ok(choices.join() === 'mm=Millimeters,cm=Centimeters,m=Meters,in=Inches (decimal),infrac=Inches (fractions),ftin=Feet and inches', 'six choices: ' + choices.join(' | '));
  await page.selectOption('[data-unit-switch]', 'cm'); await wait();
  ok((await units())?.unit === 'cm', 'one click on the switch: the part is in centimeters ' + JSON.stringify(await units()));
  ok((await page.inputValue('[data-part-units]')) === 'cm', 'the Part panel follows: ' + await page.inputValue('[data-part-units]'));
  await shot('mw620-01-switch');

  console.log('\n== 2. a rectangle in a centimeter part, with the grid');
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 6 }));
  ok(await page.isVisible('[data-sketch-grid]') && (await page.getAttribute('[data-sketch-grid]', 'aria-pressed')) === 'false', 'the sketch bar has a Grid button, off');
  await page.click('[data-sketch-grid]'); await wait(150);
  ok((await page.getAttribute('[data-sketch-grid]', 'aria-pressed')) === 'true', 'Grid on');
  const gtxt = await page.textContent('[data-sketch-grid]');
  const gstep = await pc(() => window.partcraft.editor.gridStep());
  ok(/Grid · .* cm$/.test(gtxt.trim()) && gstep === 2, 'at 6 px/mm the spacing is a whole step of the unit, 0.2 cm: "' + gtxt.trim() + '" ' + gstep);
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 2 }));
  const g2 = await pc(() => window.partcraft.editor.gridStep());
  ok(g2 === 5 || g2 === 10, 'zoomed out the step grows by whole steps: ' + g2);
  await pc(() => window.partcraft.editor.setView({ cx: 60, cy: 30, s: 1.2 }));
  const g3 = await pc(() => window.partcraft.editor.gridStep());
  ok(g3 === 10, 'at 1.2 px/mm: 1 cm: ' + g3);
  const px = await pc(() => { const e = window.partcraft.editor; const c = e.canvas; const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return { n, total: c.width * c.height, w: r.width }; });
  ok(px.n > 2000, 'the grid is drawn on the canvas (' + px.n + ' painted pixels)');
  await shot('mw620-02-grid');
  // draw a rectangle by two clicks at off-grid places: the corners land on grid lines
  await page.keyboard.press('r');
  const near = (p, off) => [p[0] + off[0], p[1] + off[1]];
  await clickSk(near([20, 10], [3.1, 2.9])); await clickSk(near([80, 50], [-3.2, 3.3]));
  const corners = await pc(() => { const sk = window.partcraft.editor.sk; return sk.entities.filter((e) => e.type === 'point').map((e) => [e.x, e.y]); });
  const onGrid = corners.length >= 4 && corners.every(([x, y]) => Math.abs(x / 10 - Math.round(x / 10)) < 1e-9 && Math.abs(y / 10 - Math.round(y / 10)) < 1e-9);
  ok(onGrid, 'the corners snapped to the 1 cm grid: ' + JSON.stringify(corners));
  const rectOk = corners.some(([x, y]) => x === 20 && y === 10) && corners.some(([x, y]) => x === 80 && y === 50);
  ok(rectOk, 'a click 3 mm off the line lands on the line (20, 10) and (80, 50) mm');
  await page.keyboard.press('Escape'); await wait();
  // grid off: a click lands where it was made
  await page.click('[data-sketch-grid]'); await wait(100);
  ok((await page.getAttribute('[data-sketch-grid]', 'aria-pressed')) === 'false', 'Grid off');
  const offSnap = await pc(() => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [x, y] = e.toScreen([33.3, 17.7]); return e.snap(x, y).xy; });
  ok(Math.abs(offSnap[0] - 33.3) < 0.01 && Math.abs(offSnap[1] - 17.7) < 0.01, 'with the grid off nothing snaps: ' + JSON.stringify(offSnap));
  // a dimension typed in cm
  await page.keyboard.press('d');
  await clickSk([80, 30]); await clickSk([95, 30]);
  await page.waitForSelector(BOX + ':not([hidden])'); await wait(40);
  ok((await page.inputValue(BOX)).replace(/\s/g, '') === '4', 'the dimension box reads 4 (cm): ' + await page.inputValue(BOX));
  await page.keyboard.press('Control+a'); await page.keyboard.type('4.5'); await page.keyboard.press('Enter'); await wait();
  const d1 = await pc(() => window.partcraft.editor.sk.constraints.filter((c) => /distance/.test(c.type)).map((c) => c.value).at(-1));
  ok(Math.abs(d1 - 45) < 1e-9, '4.5 in a centimeter part is 45 mm exactly: ' + d1);
  const label = await pc(() => { const e = window.partcraft.editor; e.draw(); return e.dimBoxes.map((b) => b.text ?? null); });
  console.log('   dim boxes:', JSON.stringify(label));
  await page.keyboard.press('s'); await wait();
  await tool('exit-sketch'); await built();

  console.log('\n== 3. Extrude in cm, then the switch to m and mm: nothing moves');
  await tool('extrude'); await built(); await wait(200);
  const ex = await partFeature('extrude');
  const sel = `[data-param-key="${ex.id}.depth"]`;
  await page.waitForSelector(sel).catch(() => {});
  const box = page.locator(sel);
  await box.fill('1.5'); await box.press('Enter'); await built(); await wait(200);
  ok((await partFeature('extrude')).depth === 15, '1.5 cm is 15 mm exactly: ' + (await partFeature('extrude')).depth);
  await box.fill('7mm'); await box.press('Enter'); await built(); await wait(200);
  ok((await partFeature('extrude')).depth === 7 && (await box.inputValue()) === '0.7', '7mm typed is 7 mm; the box shows 0.7: ' + await box.inputValue());
  await box.fill('1.5'); await box.press('Enter'); await built(); await wait(200);
  const snapshot = () => pc(() => JSON.stringify(window.partcraft.part.features.map((f) => [f.type, f.depth ?? null])) + '|' + (window.partcraft.regen?.mesh ? 'built' : ''));
  const before = await snapshot();
  const boxText = async (u) => { await page.selectOption('[data-unit-switch]', u); await wait(250); await page.click(`.pc-tree [data-id="${ex.id}"]`); await wait(300); return page.inputValue(sel).catch(() => 'missing'); };
  ok((await boxText('m')) === '0.015', 'in meters the depth box reads 0.015');
  ok((await units())?.unit === 'm', 'the part is in meters');
  ok((await boxText('mm')) === '15' && (await units()) === null, 'in millimeters 15');
  ok((await boxText('cm')) === '1.5', 'back in centimeters 1.5');
  ok((await snapshot()) === before, 'nothing in the part moved through all the switches');
  await shot('mw620-03-extrude');

  console.log('\n== 4. Measure follows the part unit');
  const blockJson = (w, d, t) => pc(([w, d, t]) => {
    const { P, S } = window.partcraft; const part = P.newPart('Block');
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [w, d]); const bottom = r.lines[0], right = r.lines[1];
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: t });
    part.sizeUnits = { unit: 'cm' };
    return P.toJSON(part);
  }, [w, d, t]);
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), await blockJson(100, 40, 20));
  await built(); await wait(300);
  ok((await units())?.unit === 'cm' && (await page.inputValue('[data-unit-switch]')) === 'cm', 'a file in centimeters opens in centimeters, the switch follows');
  await tool('view-measure').catch(async () => { await page.keyboard.press('m'); });
  await page.waitForSelector('[data-measure]', { timeout: 10000 });
  ok((await page.inputValue('[data-measure-units]')) === 'cm', 'Measure\'s unit choice says Centimeters until one is made');
  await page.setViewportSize({ width: 1700, height: 1300 }); await wait(500);
  await pc(() => window.partcraft.view.view('iso')); await wait(600);
  const screen = (p) => pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), V = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera); return [r.left + (V.x + 1) / 2 * r.width, r.top + (1 - V.y) / 2 * r.height]; }, p);
  const measure = async (a, b) => {
    await page.click('[data-measure-clear]').catch(() => {});
    for (const p of [a, b]) { const s = await screen(p); await page.mouse.move(s[0], s[1]); await wait(150); await page.mouse.click(s[0], s[1]); await wait(500); }
    return pc(() => { const dts = [...document.querySelectorAll('.pc-measure-dl dt')], dds = [...document.querySelectorAll('.pc-measure-dl dd')]; return dts.map((d, i) => d.textContent + ': ' + dds[i].textContent); });
  };
  let rows = await measure([0, 0, 0], [100, 0, 0]);
  ok(rows.some((r) => /distance: 10 cm$/i.test(r)), 'Measure along the length: 100 mm is 10 cm: ' + rows.join(' · '));
  await shot('mw620-04-measure');
  await page.selectOption('[data-measure-units]', 'm'); await wait(300);
  rows = await pc(() => { const dts = [...document.querySelectorAll('.pc-measure-dl dt')], dds = [...document.querySelectorAll('.pc-measure-dl dd')]; return dts.map((d, i) => d.textContent + ': ' + dds[i].textContent); });
  ok(rows.some((r) => /distance: 0\.1 m$/i.test(r)), 'its own choice: meters, 0.1 m: ' + rows.join(' · '));
  await page.selectOption('[data-measure-units]', 'mm'); await wait(300);
  rows = await pc(() => { const dts = [...document.querySelectorAll('.pc-measure-dl dt')], dds = [...document.querySelectorAll('.pc-measure-dl dd')]; return dts.map((d, i) => d.textContent + ': ' + dds[i].textContent); });
  ok(rows.some((r) => /distance: 100 mm$/i.test(r)), 'millimeters: 100 mm: ' + rows.join(' · '));
  await pc(() => document.querySelector('[data-measure-close]')?.click());

  console.log('\n== 5. save, reopen, new part');
  const saved = await pc(() => JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)));
  ok(saved.sizeUnits?.unit === 'cm' && saved.measureUnits?.unit === 'mm', 'the file carries the unit and Measure\'s own choice: ' + JSON.stringify([saved.sizeUnits, saved.measureUnits]));
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await wait(300);
  ok((await units())?.unit === 'cm' && (await page.inputValue('[data-unit-switch]')) === 'cm', 'a new part starts in the unit picked last (cm)');
  await shot('mw620-05-new');
  console.log('\n== 6. decimal places, the switch in Manufacture, history value, save and reopen (resume)');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), await blockJson(100, 40, 25.4));
  await built(); await wait(300);
  const exf = await partFeature('extrude'); const dsel = `[data-param-key="${exf.id}.depth"]`;
  const showBox = async () => { await page.click(`.pc-tree [data-id="${exf.id}"]`); await wait(300); return page.inputValue(dsel).catch(() => 'missing'); };
  ok(await page.isVisible('[data-unit-places]') && (await page.inputValue('[data-unit-places]')) === '', 'the status bar has a decimal places choice, as needed to start');
  ok((await showBox()) === '2.54', 'no places set: 25.4 mm reads 2.54 cm as before');
  await page.selectOption('[data-unit-places]', '1'); await wait(250);
  ok((await units())?.places === 1 && (await showBox()) === '2.5', 'one place: the box reads 2.5 ' + JSON.stringify(await units()));
  await page.click('.pc-tree [data-id="part"], [data-part-root]').catch(() => {}); await pc(() => window.partcraft.ccState?.select?.([])); await wait(200);
  if (await page.$('[data-part-unit-places]')) ok((await page.inputValue('[data-part-unit-places]')) === '1', 'Properties > Units follows: places 1');
  const tipOf = () => pc((id) => document.querySelector(`.pc-tree [data-id="${id}"]`)?.textContent.replace(/\s+/g, ' ').trim(), exf.id);
  ok(/2\.5 cm/.test(await tipOf()), 'the history row reads 2.5 cm: ' + await tipOf());
  await page.selectOption('[data-unit-places]', '3'); await wait(250);
  ok((await showBox()) === '2.540', 'three places: 2.540');
  ok(/2\.540 cm/.test(await tipOf()), 'the history row reads 2.540 cm: ' + await tipOf());
  ok((await partFeature('extrude')).depth === 25.4, 'the depth stored is still 25.4 mm');
  await shot('mw620-06-places');
  // Measure
  await tool('view-measure').catch(async () => { await page.keyboard.press('m'); });
  await page.waitForSelector('[data-measure]', { timeout: 10000 });
  await page.setViewportSize({ width: 1700, height: 1300 }); await wait(500);
  await pc(() => window.partcraft.view.view('iso')); await wait(600);
  const rows6 = await measure([0, 0, 0], [100, 0, 0]);
  ok(rows6.some((r) => /distance: 10\.000 cm$/i.test(r)), 'Measure follows the places: 10.000 cm: ' + rows6.join(' · '));
  await pc(() => document.querySelector('[data-measure-close]')?.click());
  // Manufacture: the shared status bar
  await page.selectOption('[data-workspace]', 'manufacture'); await page.waitForFunction(() => window.partcraft.workspace === 'manufacture'); await wait(400);
  ok(await page.isVisible('[data-unit-switch]') && await page.isVisible('[data-unit-places]'), 'in Manufacture the unit switch and places are on the status bar');
  await page.selectOption('[data-unit-switch]', 'in'); await wait(300);
  ok((await units())?.unit === 'in' && (await units())?.places === 3 && (await page.inputValue('[data-unit-switch]')) === 'in', 'in Manufacture: switched to in, places kept ' + JSON.stringify(await units()));
  await page.selectOption('[data-unit-switch]', 'mm'); await wait(300);
  ok((await page.inputValue('[data-unit-switch]')) === 'mm' && (await pc(() => window.partcraft.workspace)) === 'manufacture', 'in Manufacture: back to mm, still in Manufacture ' + JSON.stringify(await units()));
  await pc(() => window.partcraft.undo?.());
  await page.selectOption('[data-workspace]', 'design'); await page.waitForFunction(() => window.partcraft.workspace === 'design'); await wait(300);
  await page.selectOption('[data-unit-switch]', 'cm'); await wait(200);
  ok((await units())?.unit === 'cm' && (await units())?.places === 3, 'back in Design, cm with 3 places');
  // the assistant tool
  // save and reopen
  const saved6 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await page.click('[data-cmd="new"]'); if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]'); await wait(300);
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), saved6); await built(); await wait(300);
  ok((await units())?.places === 3 && (await page.inputValue('[data-unit-places]')) === '3' && (await showBox()) === '2.540', 'reopened: unit cm, places 3, box 2.540');
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft.json'), JSON.stringify({ ...JSON.parse(saved6), sizeUnits: undefined })); await built(); await wait(300);
  ok((await units()) === null && (await page.inputValue('[data-unit-places]')) === '' && (await showBox()) === '25.4', 'an old file (no unit) opens as before: mm, 25.4');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'metric units: no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
