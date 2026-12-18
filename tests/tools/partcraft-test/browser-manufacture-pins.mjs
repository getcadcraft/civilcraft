#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture-pins.mjs — MW.476 lane 2 in Chromium at /lab/partcraft, by clicks (pins dragged, clicked and deleted in the view too): a part with a boss on top, Manufacture →
 * Setup → Two sides (two pins proposed on the turning line), the pins shown in the view and in the turned view, a pin off the line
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
  await page.waitForFunction(() => (window.partcraft.part.studies.manufacture.setup.sides.pins || []).length === 2);
  ok(await page.isVisible('[data-mpinadd]'), 'Two sides on: the pins section, with two pins already proposed');
  const pins = await pc(() => window.partcraft.part.studies.manufacture.setup.sides.pins);
  ok(pins.length === 2 && Math.abs(pins[0][1] - pins[1][1]) < 1e-6, 'two pins proposed on the turning line: ' + JSON.stringify(pins));
  ok((await page.locator('[data-mpin]').count()) === 2, 'the two pins are listed in the setup sheet');
  ok((await page.locator('[data-mpinwhy]').count()) === 0, 'neither pin is refused');
  // ---- pins in the view (side A, seen from above): drag, twins, Delete, click to add, refusals
  const pinsNow = () => pc(() => window.partcraft.part.studies.manufacture.setup.sides.pins || []);
  const settle = async () => { await page.waitForTimeout(700); await page.waitForFunction(() => window.partcraft.view.overlays.has('manufacture-pins') && !/Generating/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 }); await page.waitForTimeout(500); };
  await settle();
  const first = await h.statusText();
  ok(/drill was added|Pins added/.test(first), 'what switching on did is still said when the paths are ready: ' + first);
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); });
  await page.waitForTimeout(800);
  // the two proposed pins' handles on screen give the work → screen mapping (top view: no foreshortening, x and y square)
  const h01 = await pc(() => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), pts = [];
    v.overlays.get('manufacture-pins').traverse((o) => { if (o.isPoints) { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const p = o.position.clone().set(a.getX(i), a.getY(i), a.getZ(i)).project(v.camera); pts.push([r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]); } } });
    return pts;
  });
  const [w0, w1] = pins, mm = w1[0] - w0[0], ex = [(h01[1][0] - h01[0][0]) / mm, (h01[1][1] - h01[0][1]) / mm];
  const scr = (q) => [h01[0][0] + (q[0] - w0[0]) * ex[0] + (q[1] - w0[1]) * ex[1], h01[0][1] + (q[0] - w0[0]) * ex[1] - (q[1] - w0[1]) * ex[0]];
  const line0 = w0[1], mid = (w0[0] + w1[0]) / 2;
  const drag = async (from, to) => { const a = scr(from), b = scr(to); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await settle(); };
  const click = async (q) => { const a = scr(q); await page.mouse.click(a[0], a[1]); await settle(); };
  const close = (a, b) => Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1;
  const mirrored = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] + b[1] - 2 * line0) < 1e-6;
  const off = [w0[0] + 3, line0 + 30];
  await drag(w0, off);
  let v = await pinsNow();
  ok(v.length === 3 && close(v[0], off) && mirrored(v[0], v[2]), 'view: a pin dragged off the line gets a twin across it: ' + JSON.stringify(v));
  await shot('pins-drag-twin');
  const off2 = [off[0] + 6, line0 - 38];
  await drag(v[2], off2);
  v = await pinsNow();
  ok(v.length === 3 && v.some((q) => close(q, off2)) && v.some((q) => close(q, [off2[0], 2 * line0 - off2[1]])) && mirrored(v[0], v[2]), 'view: dragging one of the pair moves both: ' + JSON.stringify(v));
  const before = JSON.stringify(v);
  await drag(w1, [mid, line0]);
  ok(JSON.stringify(await pinsNow()) === before, 'view: a pin dragged onto the part stays where it was');
  const said = await h.statusText();
  ok(/on the part/i.test(said), 'view: and the reason is said: ' + said);
  await click([mid, line0 + 5]);
  ok(JSON.stringify(await pinsNow()) === before && /on the part/i.test(await h.statusText()), 'view: a click on the part adds no pin and says why');
  await click(v[0]);
  await page.keyboard.press('Delete');
  await settle();
  v = await pinsNow();
  ok(v.length === 1 && close(v[0], w1), 'view: a selected pin and Delete removes it and its twin: ' + JSON.stringify(v));
  const spot = [w0[0] + 2, line0 + 28];
  await click(spot);
  v = await pinsNow();
  ok(v.length === 3 && close(v[1], spot) && mirrored(v[1], v[2]), 'view: a click on the stock adds a pin and its twin: ' + JSON.stringify(v));
  await click(w0);
  v = await pinsNow();
  ok(v.length === 4 && close(v[3], w0), 'view: a click on the turning line adds one pin: ' + JSON.stringify(v));
  await shot('pins-clicked');
  // back to the two proposed pins for the rest
  for (let n = 0; n < 6 && (await pinsNow()).length; n++) { await page.click('[data-mpindel="0"]'); await page.waitForTimeout(1500); }
  await page.click('[data-mpinadd]');
  await page.waitForFunction(() => (window.partcraft.part.studies.manufacture.setup.sides.pins || []).length === 2);
  ok(JSON.stringify(await pinsNow()) === JSON.stringify(pins), 'all removed and added again: the same two pins');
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
  // 0.16 MW.901: when the check has open findings Post holds the program: say what, and post anyway
  await page.waitForTimeout(900);
  const held = page.locator('dialog [data-mhold]');
  if (await held.count()) { console.log('  note held: ' + (await held.textContent())); await page.click('dialog button[data-key="anyway"]'); }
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
  const rate = h.problems.filter((p) => /status of 429/.test(p)), rest = h.problems.filter((p) => !/status of 429/.test(p));
  if (rate.length) console.log('  note ' + rate.length + ' rate-limit (429) console line(s) set aside');
  ok(rest.length === 0, 'MW.476: no other console errors' + (rest.length ? ':\n    ' + rest.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
