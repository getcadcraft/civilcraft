#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-ops.mjs — MW.38 in PartCraft (/lab/partcraft, mesh kernel): the shared Laser panel with several operations on one layer.
 * A DXF with a closed 40 x 20 rectangle and a circle inside on layer CUT: Fill 30 % 3000, Add operation Cut 80 % 300 (the hatch and the
 * outline are planned together, the time grows), the saved G-code has the two comment lines with S300 F3000 then S800 F300, and a
 * second layer is not needed: "Keep this layer together" is offered once there is an extra operation.
 *   node tools/partcraft-test/browser-laser-ops.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const P = (pairs) => pairs.map(([c, v]) => c + '\n' + v).join('\n');
const dxf = () => P([[0, 'SECTION'], [2, 'HEADER'], [9, '$INSUNITS'], [70, 4], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], [0, 'LWPOLYLINE'], [8, '0'], [90, 4], [70, 1], [10, 0], [20, 0], [10, 40], [20, 0], [10, 40], [20, 20], [10, 0], [20, 20], [0, 'CIRCLE'], [8, '0'], [10, 20], [20, 10], [40, 5], [0, 'ENDSEC'], [0, 'EOF']]) + '\n';
fs.mkdirSync(h.OUT, { recursive: true });
const file = path.join(h.OUT, 'Ops.dxf'); fs.writeFileSync(file, dxf());
const D = 'dialog ';
const T = (ms) => page.waitForTimeout(ms);
const setv = async (sel, v) => { await page.fill(D + sel, String(v)); await page.keyboard.press('Tab'); await T(250); };
const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
try {
  await h.built();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-laser"]');
  await page.waitForSelector(D + '[data-laser]');
  await page.setInputFiles(D + '[data-laser-file]', file);
  await page.waitForSelector(D + '[data-lp-layer="CUT"]');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'fill'); await T(250);
  await setv('[data-lp-layer="CUT"] [data-lp="power"]', 30); await setv('[data-lp-layer="CUT"] [data-lp="speed"]', 3000);
  const t1 = await page.textContent(D + '[data-lp-stats]');
  await page.click(D + '[data-lp="op-add"]'); await T(300);
  await setv('[data-lp-op="CUT#1"] [data-lp="op-power"]', 80); await setv('[data-lp-op="CUT#1"] [data-lp="op-speed"]', 300);
  const t2 = await page.textContent(D + '[data-lp-stats]');
  console.log('   fill only: ' + t1.trim().slice(0, 80) + ' | with cut: ' + t2.trim().slice(0, 80));
  ok(await page.locator(D + '[data-lp-op="CUT#1"] [data-lp="op-mode"]').inputValue() === 'cut' && t1 !== t2, 'Add operation: an indented Cut row; the numbers under the preview change');
  const g = await save();
  const lines = g.split('\n'), cm = lines.filter((l) => /^; layer /.test(l));
  ok(cm.length === 2 && /operation 1 of 2: fill power 30% speed 3000/.test(cm[0]) && /operation 2 of 2: cut power 80% speed 300/.test(cm[1]), 'the saved G-code has the two comment lines', cm.join(' | '));
  const iC = lines.findIndex((l) => /operation 2 of 2/.test(l));
  const modal = (ls, S) => { let f = 0; for (const l of ls) { const fm = l.match(/ F(\d+)/); if (fm) f = +fm[1]; if (new RegExp('^G1 .* S' + S + '( |$)').test(l)) return f; } return -1; };
  ok(modal(lines.slice(0, iC), 300) === 3000 && modal(lines.slice(iC), 800) === 300 && !lines.slice(iC).some((l) => /S300\b/.test(l)), 'S300 F3000 for the fill, then S800 F300 for the cut; the fill comes first', modal(lines.slice(0, iC), 300) + '/' + modal(lines.slice(iC), 800));
  ok(await page.locator(D + '[data-lp="op-together"]').count() === 1, '"Keep this layer together" is offered');
  await page.click(D + '[data-lp="op-add"]'); await page.click(D + '[data-lp-opadd="CUT"] [data-lp="op-add"]'); await T(250);
  ok(await page.locator(D + '[data-lp-opadd="CUT"] [data-lp="op-add"]').isDisabled() && await page.locator(D + '[data-lp-op]').count() === 3, 'a fourth extra operation cannot be added');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
