#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-ors439.mjs — 0.16 ORS4.38 + ORS4.39 in PartCraft's page, headless Chromium, mesh kernel, PRO-cad1 layout (?workspace=pro-cad1):
 *   Parameters › Configurations › Preview on a row (the card with its picture, size, volume, mass; the part and its Undo stack stay as
 *   they were), a configuration a rule refuses, and the OBJ export of a part with its own properties (header lines in the downloaded file).
 *   node tools/partcraft-test/browser-ors439.mjs [--state <file>] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const DEV = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public_html/assets/apps/partcraft/dev/');
try {
  await h.open('/lab/partcraft?workspace=pro-cad1');
  const { holedPlate } = await import('./param-sweep-fixture.mjs');
  const P = await import(DEV + '/part.js');
  const PP = await import(DEV + '/part-props.js');
  const I18N = await import(DEV + '/i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
  const { part, ids } = await holedPlate();
  part.configs = { rows: [{ name: 'Thin', values: { thickness: 2, holes: 2 } }, { name: 'Thick', values: { thickness: 10, holes: 2 } }, { name: 'No holes', values: { thickness: 4, holes: 2 }, off: [ids.hole, ids.row] }, { name: 'Too thick', values: { thickness: 12, holes: 2 } }], active: null };
  part.rules = [{ id: 'r1', when: 'thickness > 11', then: 'refuse', message: 'Too thick for the press.' }];
  const a = PP.addField(part, { name: 'Part number' }); PP.setValue(part, a.id, '1042-B');
  const b = PP.addField(part, { name: 'Description' }); PP.setValue(part, b.id, 'Holed mounting plate');
  const text = P.toJSON(part);
  await page.evaluate(async (txt) => { await window.partcraft.openText(txt, 'plate.partcraft.json'); await window.partcraft.built(); }, text);
  console.log('layout: ' + (await page.evaluate(() => document.body.dataset.workspace || document.documentElement.dataset.workspace || document.body.className)));
  await page.click('#pc-tab-params').catch(async () => { await page.evaluate(() => document.querySelector('[data-tab="params"]')?.click()); });
  await page.waitForSelector('[data-configs] [data-config-name]');
  const undo0 = await page.evaluate(() => window.partcraft.undoDepth);
  const json0 = await page.evaluate(() => JSON.stringify(window.partcraft.part));
  ok((await page.$$('[data-config-preview-btn]')).length === 4, 'every configuration row has a Preview button');
  await page.click('[data-config-preview-btn="Thick"]');
  await page.waitForSelector('[data-config-preview="Thick"] [data-preview-line="size"]', { timeout: 30000 });
  const card = await page.textContent('[data-config-preview="Thick"]');
  ok(/Size\s*100 × 60 × 10 mm\s*\(now 100 × 60 × 4 mm\)/.test(card), 'the card gives the size beside the size now: ' + card.replace(/\s+/g, ' ').slice(0, 160));
  ok(/Mass/.test(card) && /Volume/.test(card), 'it gives volume and mass too');
  ok(await page.$('[data-config-preview="Thick"] [data-preview-picture] svg path'), 'it draws the picture');
  ok((await page.getAttribute('[data-config-preview-btn="Thick"]', 'aria-pressed')) === 'true', 'the button is shown pressed');
  ok(await page.evaluate(() => !document.querySelector('[data-config-state]')), 'no configuration became active');
  await h.shot('ors439-preview-thick');
  await page.click('[data-config-preview-btn="No holes"]');
  await page.waitForSelector('[data-config-preview="No holes"] [data-preview-off]', { timeout: 30000 });
  ok(/Turned off: Hole1, LPattern1/.test(await page.textContent('[data-config-preview="No holes"] [data-preview-off]')), 'a configuration that turns features off names them');
  await page.click('[data-config-preview-btn="Too thick"]');
  await page.waitForSelector('[data-preview-fail="Too thick"]', { timeout: 30000 });
  ok(/Too thick for the press/.test(await page.textContent('[data-preview-fail="Too thick"]')), 'a configuration a rule refuses says why instead of a picture');
  await h.shot('ors439-preview-three');
  const undo1 = await page.evaluate(() => window.partcraft.undoDepth);
  const json1 = await page.evaluate(() => JSON.stringify(window.partcraft.part));
  ok(undo0 === undo1 && json0 === json1, `three previews left Undo (${undo0} -> ${undo1}) and the part's file text as they were`);
  const h4 = await page.evaluate(() => { const s = window.partcraft.regen?.stats; return s ? Math.round(s.volume) : null; });
  ok(h4 !== null && Math.abs(h4 - Math.round(100 * 60 * 4 - 2 * Math.PI * 9 * 4)) <= 5, 'the part in the view is still the 4 mm plate (volume ' + h4 + ')');
  await page.click('[data-config-preview-btn="Thick"]');
  ok(!(await page.$('[data-config-preview="Thick"]')), 'pressing Preview again closes the card');
  // the OBJ export, by the real command (the Export menu's button), read back from the download
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-cmd="export-obj"]').click())]);
  const objPath = path.join(h.OUT, 'ors439-export.obj'); await dl.saveAs(objPath);
  const head = fs.readFileSync(objPath, 'utf8').split('\n').slice(0, 6);
  console.log('OBJ head: ' + JSON.stringify(head));
  ok(head.includes('# property Part number: 1042-B') && head.includes('# property Description: Holed mounting plate'), 'the OBJ the Export button downloads carries both properties in its header');
  ok(/^o /.test(head.find((l) => l.startsWith('o ')) || '') , 'and still has its object and points');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.finish(); }
