#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-marks.mjs — MW.104 in PartCraft (/lab/partcraft): the shared Laser panel's "Line up with a print" on a DXF outline:
 * two corners picked on the preview, two places typed, the saved file is moved there; the marks are kept with the part.
 *   node tools/partcraft-test/browser-laser-marks.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const P = (pairs) => pairs.map(([c, v]) => c + '\n' + v).join('\n');
const rectDxf = (w, hh) => P([[0, 'SECTION'], [2, 'HEADER'], [9, '$INSUNITS'], [70, 4], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], [0, 'LWPOLYLINE'], [8, '0'], [90, 4], [70, 1], [10, 0], [20, 0], [10, w], [20, 0], [10, w], [20, hh], [10, 0], [20, hh], [0, 'ENDSEC'], [0, 'EOF']]) + '\n';
fs.mkdirSync(h.OUT, { recursive: true });
const dxf = path.join(h.OUT, 'Marks.dxf'); fs.writeFileSync(dxf, rectDxf(100, 50));
const D = 'dialog ';
const T = (ms) => page.waitForTimeout(ms);
const type = async (k, v) => { await page.fill(`${D}[data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(250); };
const press = async (x, y) => {
  const c = page.locator(D + '[data-lp-canvas]');
  await c.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const b = await c.boundingBox(), sc = Math.min(620 / 100, 340 / 50);
  await page.mouse.click(b.x + 1 + (10 + x * sc) / 640 * (b.width - 2), b.y + 1 + (350 - y * sc) / 360 * (b.height - 2));
  await T(300);
};
try {
  await h.built();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-laser"]');
  await page.waitForSelector(D + '[data-laser]');
  await page.setInputFiles(D + '[data-laser-file]', dxf);
  await page.waitForSelector(D + '[data-lp-layer="CUT"]');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'cut'); await T(250);
  ok(await page.locator(D + '[data-lp-register]').count() === 1, 'MW.104: "Line up with a print" is in the PartCraft panel');
  await page.click(D + '[data-lp-register] > summary'); await T(200);
  await page.click(D + '[data-lp="reg-pick1"]'); await T(250); await press(0.5, 0.5);
  await page.click(D + '[data-lp="reg-pick2"]'); await T(250); await press(99.5, 49.5);
  const reg = await page.evaluate(() => window.partcraft.part.laser.register);
  ok(JSON.stringify(reg) === JSON.stringify({ a1: [0, 0], a2: [100, 50], scale: false }), 'two corners picked on the preview are kept with the part', JSON.stringify(reg));
  for (const [k, v] of [['reg-b1x', 20], ['reg-b1y', 30], ['reg-b2x', 120], ['reg-b2y', 80]]) await type(k, v);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-lp-save]')]);
  const g = fs.readFileSync(await d.path(), 'utf8');
  ok(/lined up with two marks: turned 0 deg/.test(g) && /G0 X20 Y30/.test(g) && /X120 Y80/.test(g), 'the file runs from X20 Y30 to X120 Y80');
  await page.screenshot({ path: path.join(h.OUT, 'laser-marks-partcraft.png') });
  await page.click(D + '[data-lp="reg-clear"]'); await T(300);
  ok(await page.evaluate(() => !('register' in window.partcraft.part.laser)), 'Clear takes the marks out of the part');
  await page.click('dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
