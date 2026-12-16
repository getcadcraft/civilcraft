#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-draw-inches.mjs — 0.14 MW.256 in the lab page https://getcadcraft.com/lab/partcraft (the shipped mesh kernel):
 * a drawing in inches (decimal, fractions, feet and inches), one dimension back in millimeters with both units, the PDF,
 * Measure in the same unit, and the choices kept in the file.
 * Run as:  flock /var/lock/cmp-browser.lock timeout 600 nice -n 10 node tools/partcraft-test/browser-draw-inches.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw256/shots');

/** Every string a PDF shows. */
function pdfStrings(bytes) {
  const s = bytes.toString('latin1'), out = [];
  for (const m of s.matchAll(/<<([^>]*)>>\s*stream\r?\n/g)) {
    const len = Number(/\/Length (\d+)/.exec(m[1])?.[1] || 0), from = m.index + m[0].length;
    let body = bytes.subarray(from, from + len);
    if (/FlateDecode/.test(m[1])) body = zlib.inflateSync(body);
    for (const q of body.toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) out.push(q[1].replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1'));
  }
  return out;
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(250); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(200); };
  const dims = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, text: q.text, view: q.view, box: q.box })));
  const figures = async () => (await dims()).map((q) => q.text);
  const texts = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));
  const has = (list, want) => want.every((v) => list.includes(v));
  const blockJson = (w, d, t) => pc(([w, d, t]) => {
    const { P, S } = window.partcraft; const part = P.newPart('Block');
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [w, d]); const bottom = r.lines[0], right = r.lines[1];
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: t });
    return P.toJSON(part);
  }, [w, d, t]);
  const open = async (json) => { await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json); await built(); await wait(300); };
  const saved = () => pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const sheetSelect = async (name, value) => { await page.selectOption(`[data-draw="${name}"]`, value); await settled(); };

  await open(await blockJson(50.8, 25.4, 9.525));
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }

  console.log('\n== 1 inches, decimal');
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.part.drawing, null, { timeout: 20000 }); await settled();
  let f = await figures();
  ok(f.length === 3 && has(f, ['50.8', '25.4']), 'a drawing with three dimensions in millimeters: ' + f.join(' | '));
  ok(await page.isVisible('[data-draw="units"]'), 'the sheet settings have a Units choice');
  await sheetSelect('units', 'in');
  f = await figures();
  ok(has(f, ['2.000', '1.000', '0.375']), 'inches, decimal: ' + f.join(' | '));
  ok((await texts()).some((t) => t.startsWith('Units: inches ·')), 'the title block says inches');
  ok(/opens only in this PartCraft/.test(await page.textContent('[data-units-note]')), 'the panel says what the choice does to the file');
  await shot('1-decimal');

  console.log('\n== 2 fractions');
  await sheetSelect('units', 'infrac');
  ok(await page.inputValue('[data-draw="units-step"]') === '16', 'fractions start at 1/16');
  f = await figures();
  ok(has(f, ['2"', '1"', '3/8"']), 'fractions to 1/16: ' + f.join(' | '));
  await shot('2-fractions');
  const thick = JSON.parse(await saved());
  thick.features.find((x) => x.type === 'extrude').depth = 10;
  await open(JSON.stringify(thick));
  await tool('drawing'); await settled();
  await sheetSelect('units-step', '32');
  f = await figures();
  ok(f.includes('13/32"'), '10 mm thick at 1/32: ' + f.join(' | '));
  const rounded = (await dims()).find((q) => q.text === '13/32"');
  const at = await pc((box) => {
    const svg = document.querySelector('[data-sheet] svg'), g = svg.querySelector('text.pc-sheet-text').parentNode, m = g.getScreenCTM();
    const x = (box[0] + box[2]) / 2, y = (box[1] + box[3]) / 2;
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  }, rounded.box);
  await page.mouse.move(at[0] - 3, at[1]); await page.mouse.move(at[0], at[1]); await wait(900);
  const tip = await pc(() => window.ccTooltips.rollover());
  ok(tip && /0\.3937 in \(10 mm\)/.test(tip.lines.join(' ')), 'resting on 13/32" shows the exact size: ' + JSON.stringify(tip));
  await shot('2b-1-32-tooltip');
  await page.mouse.move(5, 5);
  await sheetSelect('units-step', '8');
  f = await figures();
  ok(f.includes('3/8"') && !f.includes('13/32"'), 'and 3/8" at 1/8: ' + f.join(' | '));

  console.log('\n== 3 feet and inches');
  await open(await blockJson(700, 25.4, 9.525));
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.part.drawing, null, { timeout: 20000 }); await settled();
  await sheetSelect('units', 'ftin');
  f = await figures();
  ok(f.includes(`2'-3 9/16"`), '700 mm as feet and inches: ' + f.join(' | '));
  await shot('3-feet');

  console.log('\n== 4 one dimension back in millimeters, both units');
  await open(await blockJson(50.8, 25.4, 9.525));
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.part.drawing, null, { timeout: 20000 }); await settled();
  await sheetSelect('units', 'in');
  await page.click('[data-units="dual"] input'); await settled();
  f = await figures();
  ok(has(f, ['2.000 [50.8]', '1.000 [25.4]', '0.375 [9.52]']) || has(f, ['2.000 [50.8]', '1.000 [25.4]', '0.375 [9.53]']), 'both units: ' + f.join(' | '));
  const wide = (await dims()).find((q) => q.text.startsWith('2.000'));
  await page.click(`[data-dim-row="${wide.id}"] button`); await wait(400);
  await page.selectOption('[data-dim="units"]', 'mm'); await settled();
  f = await figures();
  ok(f.includes('50.8 mm [2.000]'), 'that one dimension is millimeters, with inches in brackets: ' + f.join(' | '));
  await shot('4-one-dim-mm');
  await page.click('[data-dim="units-dual"] input'); await settled();
  f = await figures();
  ok(f.includes('50.8 mm') && f.includes('1.000 [25.4]'), 'its brackets off, the others kept: ' + f.join(' | '));
  await page.click('[data-dim="done"]'); await wait(300);

  console.log('\n== 5 the PDF, Measure, and the file');
  await page.click('[data-units="dual"] input'); await settled();
  await page.click(`[data-dim-row="${wide.id}"] button`); await wait(400);
  await page.selectOption('[data-dim="units"]', ''); await settled();
  await page.click('[data-dim="done"]'); await wait(300);
  await sheetSelect('units', 'infrac');
  f = await figures();
  ok(has(f, ['2"', '1"', '3/8"']), 'the dimension follows the drawing again, in fractions: ' + f.join(' | '));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /PDF/ }).last().click()]);
  const file = path.join(OUT, 'block-inches.pdf'); await dl.saveAs(file);
  const strings = pdfStrings(fs.readFileSync(file));
  ok(has(strings, f), 'the PDF shows the figures on screen (' + f.join(' | ') + ')' + (has(strings, f) ? '' : ': ' + strings.join(' | ')));
  const file1 = await saved(), j = JSON.parse(file1);
  ok(j.version >= 16 && j.drawing.units.unit === 'in' && j.drawing.units.style === 'fraction', 'the file (version ' + j.version + ') keeps ' + JSON.stringify(j.drawing.units));
  await pc(() => window.partcraft.leaveDrawing()); await built(); await wait(600);
  await tool('view-measure').catch(async () => { await page.keyboard.press('m'); });
  await page.waitForSelector('[data-measure]', { timeout: 10000 });
  await page.uncheck('[data-measure-both]');   // MW.736: this test reads one unit system
  await page.selectOption('[data-measure-units]', 'infrac'); await wait(300);
  // a taller window and a view from the front, so that the Measure card covers none of the corners to be picked
  await page.setViewportSize({ width: 1700, height: 1300 }); await wait(500);
  await pc(() => window.partcraft.view.view('iso')); await wait(600);
  const screen = (p) => pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), V = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera); return [r.left + (V.x + 1) / 2 * r.width, r.top + (1 - V.y) / 2 * r.height]; }, p);
  const measure = async (a, b) => {
    await page.click('[data-measure-clear]').catch(() => {});
    for (const p of [a, b]) { const s = await screen(p); await page.mouse.move(s[0], s[1]); await wait(150); await page.mouse.click(s[0], s[1]); await wait(500); }
    return pc(() => { const dts = [...document.querySelectorAll('.pc-measure-dl dt')], dds = [...document.querySelectorAll('.pc-measure-dl dd')]; return dts.map((d, i) => d.textContent + ': ' + dds[i].textContent); });
  };
  let rows = await measure([0, 0, 0], [50.8, 0, 0]);
  ok(rows.some((r) => /distance: 2"$/i.test(r)), 'Measure along the width: ' + rows.join(' · '));
  await shot('5-measure');
  rows = await measure([50.8, 9.525, 0], [50.8, 9.525, -25.4]);
  ok(rows.some((r) => /distance: 1"$/i.test(r)), 'along the depth: ' + rows.join(' · '));
  rows = await measure([50.8, 0, 0], [50.8, 9.525, 0]);
  ok(rows.some((r) => /distance: 3\/8"$/i.test(r)), 'up the thickness: ' + rows.join(' · '));
  const file2 = await saved();
  await open(await blockJson(10, 10, 10));
  await open(file2);
  const kept = await pc(() => ({ u: window.partcraft.part.drawing.units, m: window.partcraft.part.measureUnits }));
  ok(kept.u?.unit === 'in' && kept.u.style === 'fraction' && kept.m?.style === 'fraction', 'reopened: the choices are kept ' + JSON.stringify(kept));
  await tool('drawing'); await settled();
  ok((await figures()).join() === f.join() && await page.inputValue('[data-draw="units"]') === 'infrac', 'and the sheet reads the same: ' + (await figures()).join(' | '));
  await shot('6-reopened');
  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...(cliArgs ? cliArgs() : {}), out: OUT, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
