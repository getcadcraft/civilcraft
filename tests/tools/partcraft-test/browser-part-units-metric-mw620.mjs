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
  ok(choices.join() === 'mm=Millimeters,cm=Centimeters,m=Meters,ft=Decimal feet,in=Inches (decimal),infrac=Inches (fractions),ftin=Feet and inches,own-new=Your own unit…', 'eight choices: ' + choices.join(' | '));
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
  await page.uncheck('[data-measure-both]');   // MW.736: this test reads one unit system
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
  await page.uncheck('[data-measure-both]');   // MW.736: this test reads one unit system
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
  console.log('\n== 7. decimal feet (batch 10): box, history, sketch grid');
  const fresh = async () => { await page.click('[data-cmd="new"]'); if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]'); await wait(300); };
  const openPart = async (json, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [json, name]); await built(); await wait(300); };
  const depthBox = async () => { const f = await partFeature('extrude'); await page.click(`.pc-tree [data-id="${f.id}"]`); await wait(300); return page.inputValue(`[data-param-key="${f.id}.depth"]`).catch(() => 'missing'); };
  const rowOf = async () => { const f = await partFeature('extrude'); return pc((id) => document.querySelector(`.pc-tree [data-id="${id}"]`)?.textContent.replace(/\s+/g, ' ').trim(), f.id); };
  const toSketch = async () => { await page.click('[data-plane="top"]'); await tool('sketch'); await page.waitForFunction(() => window.partcraft.mode === 'sketch'); await wait(200); };
  const leaveSketch = async () => { await page.keyboard.press('Escape'); await tool('exit-sketch'); await built(); await wait(200); };
  await openPart(await blockJson(100, 40, 304.8), 'Feet.partcraft.json');
  await page.selectOption('[data-unit-places]', ''); await page.selectOption('[data-unit-switch]', 'ft'); await wait(300);
  ok((await units())?.unit === 'ft' && (await depthBox()) === '1', 'ft: a 304.8 mm extrude reads 1 ' + JSON.stringify(await units()));
  ok(/1 ft/.test(await rowOf()), 'the history row reads 1 ft: ' + await rowOf());
  await fresh(); await toSketch();
  if ((await page.getAttribute('[data-sketch-grid]', 'aria-pressed')) === 'false') await page.click('[data-sketch-grid]');
  await pc(() => { const e = window.partcraft.editor; e.setView({ cx: 0, cy: 0, s: 0.04 }); e.draw(); }); await wait(150);
  ok((await pc(() => window.partcraft.editor.gridStep())) === 304.8, 'zoomed to a room, the grid steps 1 ft: ' + await pc(() => window.partcraft.editor.gridStep()));
  await shot('mw620-07-feet');
  await leaveSketch();

  console.log('\n== 8. a grid spacing of your own: 1/16 in');
  await fresh(); await page.selectOption('[data-unit-switch]', 'infrac'); await wait(200); await toSketch();
  await page.click('[data-sketch-grid-spacing]'); await page.waitForSelector('dialog[open] [data-grid-spacing]');
  await page.fill('dialog[open] [data-grid-spacing]', '1/16'); await page.fill('dialog[open] [data-grid-every]', '16');
  await shot('mw620-08-spacing-dialog');
  await page.click('dialog[open] button[data-key="ok"]'); await wait(300);
  ok((await pc(() => window.partcraft.part.sketchGrid?.step)) === 1.5875, 'kept with the part: 1.5875 mm ' + JSON.stringify(await pc(() => window.partcraft.part.sketchGrid)));
  const gbtn = (await page.textContent('[data-sketch-grid]')).trim();
  ok(/1\/16 in/.test(gbtn) && (await page.getAttribute('[data-sketch-grid]', 'aria-pressed')) === 'true', 'Grid on, the button says 1/16 in: ' + gbtn);
  await pc(() => { const e = window.partcraft.editor; e.setView({ cx: 10, cy: 10, s: 12 }); e.draw(); }); await wait(100);
  await page.keyboard.press('l'); await clickSk([4.9, 3.3]); await clickSk([20.7, 12.9]); await page.keyboard.press('Escape'); await wait(100);
  const pts = await pc(() => window.partcraft.editor.sk.entities.filter((e) => e.type === 'point' && e.id !== 'O').map((e) => [e.x, e.y]));
  const sixteenth = (v) => Math.abs(v / 1.5875 - Math.round(v / 1.5875)) < 1e-9;
  ok(pts.length >= 2 && pts.every(([x, y]) => sixteenth(x) && sixteenth(y)) && pts.some(([x, y]) => x === 4.7625 && y === 3.175), 'the points landed on sixteenths: ' + JSON.stringify(pts));
  await shot('mw620-08-sixteenths');
  const withGrid = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(withGrid).sketchGrid?.step === 1.5875, 'the saved file carries the spacing');
  await page.click('[data-sketch-grid-spacing]'); await page.waitForSelector('dialog[open]'); await page.click('dialog[open] button[data-key="auto"]'); await wait(200);
  ok((await pc(() => window.partcraft.part.sketchGrid ?? null)) === null, 'Automatic: the spacing is gone');
  await leaveSketch();
  await fresh(); await openPart(withGrid, 'Grid.partcraft.json');
  ok((await pc(() => window.partcraft.part.sketchGrid?.step)) === 1.5875, 'reopened: the spacing is kept');

  console.log('\n== 9. Compare, curvature and hairs in the part unit');
  const rodJson = (r, h, unit) => pc(([r, h, unit]) => {
    const { P, S } = window.partcraft; const part = P.newPart('Rod');
    const a = S.newSketch(); S.addCircle(a, [0, 0], r);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: h });
    if (unit) part.sizeUnits = { unit };
    return P.toJSON(part);
  }, [r, h, unit]);
  const menu = (cmd) => pc((c) => document.querySelector(`[data-cmd="${c}"]`).click(), cmd);
  await fresh(); await openPart(await rodJson(10, 25.4, 'cm'), 'Rod.partcraft.json');
  await menu('view-hairs'); await page.waitForSelector('[data-hairs-note]');
  let note = await page.textContent('[data-hairs-note]');
  ok(/radius of [\d.]+ cm/.test(note), 'Hairs reads in cm: ' + note);
  await page.selectOption('[data-unit-switch]', 'in'); await wait(400);
  note = await page.textContent('[data-hairs-note]');
  ok(/radius of [\d.]+ in/.test(note), 'the switch changes the open Hairs card: ' + note);
  await shot('mw620-09-hairs');
  await menu('view-hairs'); await page.selectOption('[data-unit-switch]', 'cm'); await wait(200);
  await menu('view-curvature'); await page.waitForSelector('[data-draft] .pc-note'); await wait(300);
  const cnote = await page.textContent('[data-draft] .pc-note');
  ok(/1\/cm/.test(cnote) && !/1\/mm/.test(cnote), 'the curvature map reads in cm: ' + cnote);
  await shot('mw620-09-curvature');
  await menu('view-curvature'); await wait(200);
  const other = await rodJson(10, 27.94, 'mm');
  await menu('view-compare'); await page.waitForSelector('[data-compare]');
  await page.setInputFiles('[data-compare-file]', { name: 'Longer.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(other) });
  await page.waitForFunction(() => !document.querySelector('[data-compare-run]').disabled, null, { timeout: 30000 });
  ok((await page.textContent('[data-compare-unit]')) === 'cm' && (await page.inputValue('[data-compare-tol]')) === '0.005', 'the tolerance box is in cm: ' + await page.inputValue('[data-compare-tol]'));
  await page.click('[data-compare-run]'); await page.waitForSelector('[data-compare-verdict]', { timeout: 60000 }); await wait(400);
  const card = await page.textContent('[data-compare]');
  ok(/within 0\.005 cm/.test(card) && /Size Y, cm|Size Z, cm/.test(card) && /Volume, cm³/.test(card) && /0\.25\d* cm/.test(card) && !/ mm\b/.test(card), 'Compare reads in cm: ' + card.replace(/\s+/g, ' ').slice(0, 600));
  await shot('mw620-09-compare');
  await page.selectOption('[data-unit-switch]', 'mm'); await wait(400);
  const card2 = await page.textContent('[data-compare]');
  ok(/within 0\.05 mm/.test(card2) && /Volume, mm³/.test(card2), 'back in mm the card reads as before');
  await page.click('[data-compare-close]');

  console.log('\n== 9b. the part facts panel in the part unit');
  await openPart(await blockJson(100, 40, 25.4), 'Facts.partcraft.json');
  const facts = () => pc(() => [...document.querySelectorAll('dl')].map((d) => d.textContent).find((s) => /Volume/.test(s)) || '');
  ok(/101\.6 cm³/.test(await facts()) && /cm²/.test(await facts()) && /10 × [\d.]+ × [\d.]+ cm/.test(await facts()), 'volume, area and size in cm: ' + await facts());
  await page.selectOption('[data-unit-switch]', 'mm'); await wait(300);
  ok(/101600 mm³/.test(await facts()), 'in mm as before: ' + await facts());

  console.log('\n== 10. a drawing in centimeters');
  await fresh(); await openPart(await blockJson(100, 40, 25.4), 'Draw.partcraft.json');
  await tool('drawing-onestep'); await page.waitForSelector('[data-sheet] svg text', { timeout: 60000 }); await built(); await wait(1200);
  const sheetText = () => pc(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent));
  if (!(await page.$('[data-draw="units"]'))) { await page.keyboard.press('Escape'); await wait(300); }
  await page.selectOption('[data-draw="units"]', 'cm'); await wait(1500);
  const tx = await sheetText();
  ok(tx.includes('2.54') && tx.includes('10') && !tx.includes('25.4'), 'the 25.4 mm dimension reads 2.54: ' + tx.filter((s) => /^[\d.ØR ]+$/.test(s)).join(' | '));
  ok(tx.some((s) => /Units: centimeters/.test(s)), 'the title block says centimeters: ' + tx.filter((s) => /Units/.test(s)).join(' | '));
  await shot('mw620-10-drawing-cm');
  const drawn = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(drawn).drawing?.units?.unit === 'cm' && JSON.parse(drawn).version === (await pc(() => window.partcraft.P.VERSION)), 'saved with the newer file version: ' + JSON.parse(drawn).version);
  await page.selectOption('[data-workspace]', 'design').catch(() => {}); await fresh(); await openPart(drawn, 'Drawn.partcraft.json');
  ok((await pc(() => window.partcraft.part.drawing?.units?.unit)) === 'cm', 'reopened: the drawing is still in cm');

  console.log('\n== 11. a unit of your own: hand = 101.6 mm');
  await fresh(); await openPart(await blockJson(100, 40, 203.2), 'Hand.partcraft.json');
  await page.selectOption('[data-unit-switch]', 'own-new'); await page.waitForSelector('dialog[open] [data-own-name]');
  await page.fill('dialog[open] [data-own-name]', 'Hand'); await page.fill('dialog[open] [data-own-mark]', 'hand'); await page.fill('dialog[open] [data-own-mm]', '4in');
  await shot('mw620-11-own-dialog');
  await page.click('dialog[open] button[data-key="ok"]'); await wait(400);
  ok((await units())?.unit === 'own' && (await units())?.mm === 101.6 && (await page.inputValue('[data-unit-switch]')) === 'own', 'the part is in hands ' + JSON.stringify(await units()));
  ok((await depthBox()) === '2' && /2 hand/.test(await rowOf()), 'box 2, history 2 hand: ' + await rowOf());
  const f = await partFeature('extrude'); const hb = page.locator(`[data-param-key="${f.id}.depth"]`);
  await hb.fill('3'); await hb.press('Enter'); await built(); await wait(200);
  ok((await partFeature('extrude')).depth === 304.8, '3 typed is 304.8 mm');
  await hb.fill('2 hand'); await hb.press('Enter'); await built(); await wait(200);
  ok((await partFeature('extrude')).depth === 203.2, '"2 hand" typed is 203.2 mm');
  await page.selectOption('[data-unit-switch]', 'mm'); await wait(200);
  ok((await depthBox()) === '203.2' && (await page.$$eval('[data-unit-switch] option', (o) => o.map((x) => x.textContent))).includes('Hand'), 'in mm 203.2, and Hand stays in the list');
  await page.selectOption('[data-unit-switch]', 'own'); await wait(200);
  ok((await units())?.unit === 'own' && (await depthBox()) === '2', 'back to Hand in one click');
  const handSaved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await fresh(); await openPart(handSaved, 'HandAgain.partcraft.json');
  ok((await units())?.name === 'Hand' && (await depthBox()) === '2', 'reopened: still Hand, box 2');
  await openPart(JSON.stringify({ ...JSON.parse(handSaved), sizeUnits: undefined, ownUnit: undefined }), 'Old2.partcraft.json');
  ok((await units()) === null && (await depthBox()) === '203.2' && !(await page.$('[data-unit-switch] option[value="own"]')), 'an old file opens as before: mm, no Hand');
  await shot('mw620-11-end');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'metric units: no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
}

/* On the GPU workstation (tools/gpu-remote/run.sh --lab): the same run() with the Windows Chrome and the lab cookie. */
async function remoteHarness() {
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const fs = await import('node:fs');
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw620');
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
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  console.log(await machine(page));
  return { page, ok, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    tool: (cmd) => page.click(`.pc-tools [data-cmd="${cmd}"]`), shot: async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(out, name + '.png') }); },
    failed: async (err) => { ok(false, 'stopped: ' + err.message); await page.screenshot({ path: path.join(out, 'mw620-failed.png') }).catch(() => {}); },
    finish: async () => { console.log(`${pass} passed, ${fail} failed`); await browser.close(); process.exitCode = fail ? 1 : 0; } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let h;
  if (process.env.CC_GPU_REMOTE === '1') h = await remoteHarness();
  else { const { startHarness, cliArgs } = await import('./browser-harness.mjs'); h = await startHarness(cliArgs()); }
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
