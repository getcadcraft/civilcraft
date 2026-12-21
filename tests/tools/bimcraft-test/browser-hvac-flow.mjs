#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. FX.1354: the HVAC workflow fold in the real /lab/bimcraft page on the showcase house: loads, zones from the rooms, the Modelica text
 * (three libraries), the quick check and its result on the model, alternatives side by side.
 *   tools/gpu-remote/run.sh --session w5-fx1354 --lab --timeout 600 -- tools/bimcraft-test/browser-hvac-flow.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('hvacflow', 'fx1354');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
try {
  await T.load(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc')), 'house.ifc');
  await page.click('[data-rtab="daylight"]');
  await page.click('[data-day-run]');
  await page.waitForSelector('[data-energy]');
  await page.evaluate(() => { document.querySelector('[data-energy]').open = true; });
  await page.click('[data-energy-run]');
  await page.waitForSelector('[data-energy-row]');
  const n = await page.$$eval('[data-energy-row]', (r) => r.length);
  ok(n >= 2, 'loads worked out for the rooms', n);
  ok(await page.locator('[data-hvac-flow]').count() === 1, 'the HVAC workflow fold is there');
  await page.evaluate(() => { document.querySelector('[data-hvac-flow]').open = true; document.querySelector('[data-hvac-flow]').scrollIntoView(); });
  const zones = await page.$$eval('[data-hvac-zone]', (r) => r.map((x) => x.textContent));
  console.log('   zones: ' + JSON.stringify(zones));
  ok(zones.length >= 1 && zones.length <= n, 'zones made from the rooms: ' + zones.length + ' from ' + n);
  const heatOf = (sel) => page.evaluate((q) => { const m = /Heating (\d+) W/.exec(document.querySelector(q)?.textContent || ''); return m ? Number(m[1]) : null; }, sel);
  const roomsHeat = await page.evaluate(() => { const m = /heat loss (\d+) W/.exec((document.querySelector('[data-energy-total]')?.textContent || '').replace(/[\s\u00a0\u202f]+(?=\d)/g, '')); return m ? Number(m[1]) : null; });
  const zoneHeat = await heatOf('[data-hvac-total]');
  console.log('   rooms ' + roomsHeat + ' W, zones ' + zoneHeat + ' W: ' + await page.textContent('[data-energy-total]'));
  ok(zoneHeat !== null && roomsHeat !== null && Math.abs(zoneHeat - roomsHeat) <= 2, 'zone heat equals room heat (' + roomsHeat + ' vs ' + zoneHeat + ')');
  await shot('01-zones');
  const texts = {};
  for (const lib of ['buildings', 'ibpsa', 'aixlib']) {
    await page.selectOption('[data-hvac="lib"]', lib);
    await page.waitForSelector('[data-hvac-modelica]');
    await page.click('[data-hvac-modelica]');
    await page.waitForSelector('[data-hvac-text]');
    texts[lib] = await page.inputValue('[data-hvac-text]');
    const st = await page.textContent('[data-hvac-status]');
    ok(/structure checks out/.test(st) && /connect\(/.test(texts[lib]), lib + ': Modelica text made and its structure checks out', st);
  }
  ok(/Buildings\.Fluid\.Movers/.test(texts.buildings) && /IBPSA\.Fluid\.Movers/.test(texts.ibpsa) && /AixLib\.Fluid\.Movers/.test(texts.aixlib), 'each library names its own classes');
  ok(await page.locator('[data-hvac-notrun]').count() === 1, 'the page says the text was not run through OpenModelica');
  await shot('02-modelica');
  await page.click('[data-hvac-run]');
  await page.waitForSelector('[data-hvac-sim]');
  const res = await page.$$eval('[data-hvac-result]', (r) => r.map((x) => x.textContent));
  console.log('   results: ' + JSON.stringify(res));
  ok(res.length === zones.length && res.every((x) => /\u00b0C at the end/.test(x)), 'each zone shows its quick-check result');
  const opts = await page.$$eval('[data-energy-show-what] option', (o) => o.map((x) => x.value));
  ok(opts.includes('hvac-q'), 'the result is offered under Show on the model', opts);
  await page.selectOption('[data-energy-show-what]', 'hvac-q');
  await page.waitForTimeout(1500);
  await shot('03-result-on-model');
  for (const [k, v] of [['energy', '0.2'], ['sourcePerKw', '100'], ['pipePerM', '50'], ['radiatorPerKw', '80']]) {
    const b = page.locator('[data-hvac-price="' + k + '"]'); await b.fill(v); await b.press('Tab'); await page.waitForTimeout(500);
  }
  const alts = await page.$$eval('[data-hvac-alt]', (r) => r.map((x) => x.textContent));
  console.log('   alternatives: ' + JSON.stringify(alts));
  ok(alts.length === 2 && alts.every((a) => /\d/.test(a)), 'two alternatives side by side');
  ok(await page.locator('[data-hvac-alt].is-on').count() === 1, 'the lowest total is marked');
  await shot('04-alternatives');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
