#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-presets.mjs — MW.28 in PartCraft (/lab/partcraft, mesh kernel): the shared Laser panel's "My settings": a DXF outline
 * gives the CUT layer; set Cut 80 % 300 mm/min 2 passes; Save as… "Birch 3 mm cut"; the list offers it; a second drawing layer is
 * not needed: the entry is applied after the layer is switched off (one undo step puts it back); the entry is in this browser
 * (cc-laser-settings) and not in the part file; rename, export, delete, import. No console errors.
 *   node tools/partcraft-test/browser-laser-presets.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const P = (pairs) => pairs.map(([c, v]) => c + '\n' + v).join('\n');
const rectDxf = (w, hh) => P([[0, 'SECTION'], [2, 'HEADER'], [9, '$INSUNITS'], [70, 4], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], [0, 'LWPOLYLINE'], [8, '0'], [90, 4], [70, 1], [10, 0], [20, 0], [10, w], [20, 0], [10, w], [20, hh], [10, 0], [20, hh], [0, 'ENDSEC'], [0, 'EOF']]) + '\n';
fs.mkdirSync(h.OUT, { recursive: true });
const big = path.join(h.OUT, 'Big.dxf'); fs.writeFileSync(big, rectDxf(100, 60));
const D = 'dialog ';
const T = (ms) => page.waitForTimeout(ms);
const setNum = async (k, v) => { await page.fill(`${D}[data-lp-layer="CUT"] [data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(250); };
const layer = () => page.evaluate(() => window.partcraft.part.laser?.layers?.find((l) => l.name === 'CUT'));
try {
  await h.built();
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-laser"]');
  await page.waitForSelector(D + '[data-laser]');
  await page.setInputFiles(D + '[data-laser-file]', big);
  await page.waitForSelector(D + '[data-lp-layer="CUT"]');
  ok(await page.locator(D + '[data-lp="preset"]').count() === 1, 'the Laser panel in PartCraft shows the My settings list on the layer row');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'cut'); await T(250);
  await setNum('power', 80); await setNum('speed', 300); await setNum('passes', 2);
  await page.click(D + '[data-lp="save-as"]'); await T(150);
  await page.fill(D + '[data-lp="pname"]', 'Birch 3 mm cut'); await page.fill(D + '[data-lp="pnote"]', 'found on scrap');
  await page.click(D + '[data-lp="save-it"]'); await T(300);
  ok(/Birch 3 mm cut/.test(await page.evaluate(() => localStorage.getItem('cc-laser-settings') || '')), 'Save as… keeps the entry in this browser');
  ok((await page.locator(D + '[data-lp="preset"] option').allTextContents()).some((x) => /Birch 3 mm cut/.test(x)), 'the list offers it');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'score'); await T(250);
  await page.selectOption(D + '[data-lp="preset"]', 'Birch 3 mm cut'); await T(300);
  const a = await layer();
  ok(a.mode === 'cut' && a.power === 80 && a.speed === 300 && a.passes === 2, 'choosing it applies mode, power, speed and passes', JSON.stringify(a));
  ok(!/Birch/.test(await page.evaluate(() => JSON.stringify(window.partcraft.part.laser))), 'the part file’s laser data has the numbers and not the list');
  await page.locator(D + '[data-lp-presets] summary').click(); await T(150);
  await page.fill(D + '[data-lp-preset="Birch 3 mm cut"] [data-lp="p-name"]', 'Birch cut'); await page.keyboard.press('Tab'); await T(300);
  ok(await page.locator(D + '[data-lp-preset="Birch cut"]').count() === 1, 'rename: the list follows');
  const [exp] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-lp="p-export"]')]);
  const txt = fs.readFileSync(await exp.path(), 'utf8');
  ok(/cadcraft-laser-settings/.test(txt) && /Birch cut/.test(txt), 'Export gives a settings file');
  await page.click(D + '[data-lp-preset="Birch cut"] [data-lp="p-delete"]'); await T(250);
  ok(await page.locator(D + '[data-lp-preset]').count() === 0, 'delete empties the list');
  const f = path.join(h.OUT, 'settings.json'); fs.writeFileSync(f, txt);
  await page.setInputFiles(D + '[data-lp="p-file"]', f); await T(400);
  ok(await page.locator(D + '[data-lp-preset="Birch cut"]').count() === 1, 'Import brings it back');
  await page.setInputFiles(D + '[data-lp="p-file"]', f); await T(400);
  ok(await page.locator(D + '[data-lp-pconflict]').count() === 1, 'importing it again asks about the same name');
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.click('dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
