#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture-pins.mjs — MW.476 lane 2 in headless Chromium at /lab/partcraft, by clicks: a part with a boss on top, Manufacture →
 * Setup → Two sides → Add pins (two proposed on the turning line), the pins shown in the view and in the turned view, a pin off the line
 * brings a twin (moved and removed together), a pin put on the part is refused with the reason, Post gives a -side-a file that starts with the
 * pin drilling and a -side-b file without it, and the pins are kept in the saved study.
 *   node tools/partcraft-test/browser-manufacture-pins.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const part = P.newPart('Pins block');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [80, 50]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 16 });
  const s2 = S.newSketch(); S.addRect(s2, [20, 10], [60, 40]);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'add', end: 'blind', depth: 6 });

  console.log('\n== MW.476 lane 2: dowel pins');
  await pc((t) => window.partcraft.openText(t, 'Pins.partcraft.json'), JSON.stringify(part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  // 
  await page.click('[data-mtab="setup"]');
  await page.fill('[data-mstockside]', '28'); await page.press('[data-mstockside]', 'Enter');   // 28 mm of stock round the part: room for the pins
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.stock.side === 28);
  await page.check('[data-msides="on"]');
  await page.waitForFunction(() => !!window.partcraft.part.studies.manufacture.setup.sides);
  ok(await page.isVisible('[data-mpinadd]') && !(await page.isVisible('[data-mpin]')), 'Two sides on: pins section with an Add pins button and no pin yet');
  await page.click('[data-mpinadd]');
  await page.waitForFunction(() => (window.partcraft.part.studies.manufacture.setup.sides.pins || []).length === 2);
  const pins = await pc(() => window.partcraft.part.studies.manufacture.setup.sides.pins);
  ok(pins.length === 2 && Math.abs(pins[0][1] - pins[1][1]) < 1e-6, 'two pins proposed on the turning line: ' + JSON.stringify(pins));
  ok((await page.locator('[data-mpin]').count()) === 2, 'the two pins are listed in the setup sheet');
  ok((await page.locator('[data-mpinwhy]').count()) === 0, 'neither pin is refused');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-parallel');
  await page.waitForSelector('[data-mop]');
  await tool('manufacture-parallel');
  await page.waitForFunction(() => window.partcraft.manufactureOps?.length >= 0 || window.partcraft.part.studies.manufacture.ops.length === 2);
  await page.selectOption('[data-mopside]', 'b');
  await waitResult();
  const hasPins = () => page.evaluate(() => !!window.partcraft.view.overlays?.get?.('manufacture-pins'));
  ok(await hasPins(), 'the pins are shown in the view (side B selected: turned view)');
  await page.click('[data-mop]:first-of-type');
  await page.waitForTimeout(500);
  ok(await hasPins(), 'the pins are shown in the side A view too');
  await shot('pins-a');
  // twin: add a pin off the line by editing the setup list: add a pair, then move one
  await page.click('[data-mtab="setup"]');
  await page.click('[data-mpinadd]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.sides.pins.length === 4);
  const p4 = await pc(() => window.partcraft.part.studies.manufacture.setup.sides.pins);
  const line = p4[0][1];
  ok(Math.abs(p4[2][1] + p4[3][1] - 2 * line) < 1e-6 && Math.abs(p4[2][0] - p4[3][0]) < 1e-6 && Math.abs(p4[2][1] - line) > 1, 'a pin off the line has a twin mirrored across it: ' + JSON.stringify(p4.slice(2)));
  await page.fill('[data-mpiny="2"]', String(p4[2][1] + 2)); await page.press('[data-mpiny="2"]', 'Enter');
  await page.waitForFunction((y) => Math.abs(window.partcraft.part.studies.manufacture.setup.sides.pins[2][1] - y) < 1e-6, p4[2][1] + 2);
  const p5 = await pc(() => window.partcraft.part.studies.manufacture.setup.sides.pins);
  ok(Math.abs(p5[2][1] + p5[3][1] - 2 * line) < 1e-6, 'moving one pin moves its twin: ' + JSON.stringify(p5.slice(2)));
  await page.click('[data-mpindel="2"]');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.sides.pins.length === 2);
  ok(true, 'removing one removes both');
  // a pin put on the part is refused with the reason
  await page.fill('[data-mpinx="0"]', '40'); await page.press('[data-mpinx="0"]', 'Enter');
  await page.waitForSelector('[data-mpinwhy="0"]');
  ok(true, 'a pin on the part is refused: ' + (await page.textContent('[data-mpinwhy="0"]')));
  await shot('pins-refused');
  await page.fill('[data-mpinx="0"]', String(pins[0][0])); await page.press('[data-mpinx="0"]', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('[data-mpinwhy]').length === 0);
  await page.click('[data-mtab="ops"]');
  await waitResult();
  const files = [];
  page.on('download', (d) => files.push(d));
  await page.click('[data-mpost]');
  const t0 = Date.now(); while (files.length < 2 && Date.now() - t0 < 15000) await page.waitForTimeout(200);
  ok(files.length === 2, 'Post: two files: ' + files.map((d) => d.suggestedFilename()).join(', '));
  if (files.length === 2) {
    await files[0].saveAs(path.join(h.OUT, 'pins-a.nc')); await files[1].saveAs(path.join(h.OUT, 'pins-b.nc'));
    const ta = fs.readFileSync(path.join(h.OUT, 'pins-a.nc'), 'utf8'), tb = fs.readFileSync(path.join(h.OUT, 'pins-b.nc'), 'utf8');
    const first = (txt) => txt.split('\n').findIndex((l) => /G8[13]|G73|G1 .*Z|G01/.test(l));
    ok(/Pin holes/.test(ta), 'side A file has the pin drilling');
    ok(!/G8[13]|G73/.test(tb) && !/Pin holes/.test(tb), 'side B file has none');
    const ia = ta.search(/Pin holes/), ib = ta.search(/Parallel/i);
    ok(ia >= 0 && (ib < 0 || ia < ib), 'the pin holes come first in the side A file');
  }
  const j = JSON.parse(await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture)));
  ok(j.setup.sides.pins.length === 2 && j.setup.sides.pinDepth === undefined || j.setup.sides.pins.length === 2, 'the study keeps the pins');
  await choose('design');
  ok(h.problems.length === 0, 'MW.476: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
