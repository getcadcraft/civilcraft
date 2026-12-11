#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-variants.mjs — 0.7 W3.19 (the variant pack) in PartCraft, headless Chromium, mesh kernel: opens
 * fixtures/showcase/partcraft-configurator.partcraft.json, Parameters › Configurations › Variant pack…, unticks one configuration
 * and the IFC, makes the pack, and reads the downloaded zip: the files named by the configurations, variants.csv, the library
 * item. No console errors.
 *   node tools/partcraft-test/browser-variants.mjs [--state <file>] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
try {
  console.log('\n== variant pack dialog (0.7 W3.19)');
  const text = fs.readFileSync(path.join(REPO, 'fixtures/showcase/partcraft-configurator.partcraft.json'), 'utf8');
  await page.evaluate(async (txt) => { await window.partcraft.openText(txt, 'plate.partcraft.json'); await window.partcraft.built(); }, text);
  await page.click('#pc-tab-params');
  await page.waitForSelector('[data-configs] [data-config-name]');
  ok((await page.$$('[data-configs] [data-config-name]')).length === 4, 'the four configurations are listed');
  await page.click('[data-variant-pack-open]');
  await page.waitForSelector('dialog [data-variant-pack]');
  ok((await page.$$('dialog [data-variant-config]')).length === 4 && (await page.$$('dialog [data-variant-format]')).length === 4, 'the dialog lists the 4 configurations and the 4 file kinds');
  await h.shot('variants-dialog');
  await page.uncheck('dialog [data-variant-config="Large"]');
  await page.uncheck('dialog [data-variant-format="ifc"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="make"]')]);
  ok(/variants\.zip$/.test(dl.suggestedFilename()), 'one zip is downloaded: ' + dl.suggestedFilename());
  const zipPath = path.join(h.OUT, 'variants-test.zip');
  await dl.saveAs(zipPath);
  const names = (await import('node:child_process')).execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split('\n').sort();
  ok(!names.some((n) => n.endsWith('.ifc')) && !names.some((n) => /^Large\./.test(n)), 'no IFC and no Large in the zip: ' + names.join(', '));
  ok(['Small.step', 'Medium.step', 'Small.dwg', 'Medium.dwg', 'Small.svg', 'variants.csv', 'variants.json', 'README.txt', 'Mounting plate.item.json'].every((n) => names.includes(n)), 'the other files are there');
  const csv = (await import('node:child_process')).execFileSync('unzip', ['-p', zipPath, 'variants.csv'], { encoding: 'utf8' });
  ok(/Small,small,80,50,6/.test(csv) && /"Medium, no holes",medium-no-holes,120,60,8,Bolts/.test(csv) && !/Large/.test(csv), 'variants.csv holds the three chosen rows, with the feature the last one turns off');
  const item = JSON.parse((await import('node:child_process')).execFileSync('unzip', ['-p', zipPath, 'Mounting plate.item.json'], { encoding: 'utf8' }));
  ok(item.variants.rows.length === 3 && item.variants.default === 'medium', 'the library item has 3 variants, the active configuration as the default');
  await page.waitForFunction(() => /variants/.test(document.querySelector('[data-status]')?.textContent || ''));
  ok(/3 variants/.test(await h.statusText()), 'the status line says: ' + (await h.statusText()).trim());
  // 0.14 MW.145: a configuration a rule refuses is left out of the pack and named in its table
  console.log('\n== variant pack with a rule (0.14 MW.145)');
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const shelf = P.newPart('Shelf');
  const s1 = P.addFeature(shelf, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: h.F.blockSketch(100, 60).sk });
  P.addFeature(shelf, 'extrude', { sketch: s1.id, depth: 10 });
  shelf.params = { vars: [{ name: 'len', expr: '800' }, { name: 'finish', expr: '1' }], links: [] };
  shelf.configs = { rows: [{ name: 'Short', values: { len: 800, finish: 2 } }, { name: 'Long', values: { len: 1500, finish: 1 } }, { name: 'Black long', values: { len: 1500, finish: 2 } }], active: null };
  shelf.rules = [{ id: 'r1', when: 'finish == 2 and len > 1000', then: 'refuse', message: 'Black is not made longer than 1000 mm' }];
  await page.evaluate(async (txt) => { await window.partcraft.openText(txt, 'shelf.partcraft.json'); await window.partcraft.built(); }, P.toJSON(shelf));
  await page.click('#pc-tab-params');
  await page.waitForSelector('[data-config-breach="Black long"]');
  await page.click('[data-variant-pack-open]');
  await page.waitForSelector('dialog [data-variant-pack]');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="make"]')]);
  const zip2 = path.join(h.OUT, 'variants-rules.zip');
  await dl2.saveAs(zip2);
  const cp = await import('node:child_process');
  const names2 = cp.execFileSync('unzip', ['-Z1', zip2], { encoding: 'utf8' }).trim().split('\n');
  ok(names2.includes('Short.step') && names2.includes('Long.step') && !names2.some((n) => n.startsWith('Black long.')), 'the breaching configuration has no files: ' + names2.join(', '));
  const csv2 = cp.execFileSync('unzip', ['-p', zip2, 'variants.csv'], { encoding: 'utf8' });
  ok(/left_out/.test(csv2) && /Black long,black-long,1500,2,.*Black is not made longer than 1000 mm/.test(csv2), 'variants.csv names it with the reason');
  await page.waitForSelector('dialog[open] li');
  ok((await page.textContent('dialog[open]')).includes('Black is not made longer'), 'the app says what was left out');
  await h.shot('variants-rules');
  await page.click('dialog[open] button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.finish(); }
