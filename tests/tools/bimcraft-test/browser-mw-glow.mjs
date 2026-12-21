#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/bimcraft-test/ifc-fixture.mjs
/**
 * browser-mw-glow.mjs — MW.1127 in /lab/bimcraft: the fixture model, Render window › Materials: Glowing is in a color's look list with a
 * brightness (Soft / Bright / Very bright / a number); a color a cove light strip is drawn in is not offered it; a fast picture is made with
 * the color glowing (bright, no errors); then Model for rendering (.glb) is saved and read: that color's material has an emissive color and
 * KHR_materials_emissive_strength = brightness ÷ 100, and the extension is in extensionsUsed.
 *   tools/gpu-remote/run.sh --session mw1127b --lab --timeout 600 -- tools/bimcraft-test/browser-mw-glow.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc } from './ifc-fixture.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = path.resolve(arg('--shots', path.join(REPO, 'tmp/shots/mw-glow-bim')));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.removeItem('bimcraft.render'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|Too Many/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.setInputFiles('[data-file]', { name: 'glow-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  console.log('  machine: ' + await machine(page));
  await page.click('[data-toolbar] [data-render-open]');
  await page.waitForSelector('[data-render-dialog][open]');
  const keys = await page.$$eval('[data-render-look]', (s) => s.map((x) => x.dataset.renderLook));
  ok(keys.length > 0, 'the Materials list has colors', keys.join(' '));
  const key = keys.find((k) => k !== 'default') || keys[0];
  const look = `[data-render-look="${key}"]`, row = `[data-render-glow-row="${key}"]`, num = `[data-render-glow="${key}"]`, step = `[data-render-glow-step="${key}"]`;
  ok((await page.locator(`${look} option`).allTextContents()).includes('Glowing'), 'Glowing is in the look list of ' + key);
  ok(await page.locator(row).isHidden(), 'no brightness control while the look is not Glowing');
  await page.selectOption(look, 'glow');
  ok(await page.locator(row).isVisible() && await page.inputValue(num) === '1500', 'Glowing shows the brightness control at 1,500 cd/m²');
  ok((await page.locator(`${step} option`).allTextContents()).join('|') === 'Soft · 300|Bright · 1500|Very bright · 10000|Own number', 'three named steps and an own number');
  await page.selectOption(step, '10000');
  ok(await page.inputValue(num) === '10000', 'the Very bright step sets 10,000');
  await page.fill(num, '3000'); await page.dispatchEvent(num, 'input');
  ok(await page.inputValue(step) === 'own', 'a typed number that is not a step selects Own number');
  ok(/high-quality render only/.test(await page.textContent(`[data-render-glow-note="${key}"]`)), 'fast mode: the line says glowing surfaces light the scene in high quality only');
  await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 300000 });
  const say = await page.textContent('[data-render-status]');
  ok(/^Done/.test(say), 'a fast picture is made with the color glowing', say);
  await page.screenshot({ path: path.join(SHOTS, 'fast-glow.png') });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-render-dialog][open]'));
  // .glb: the settings are saved by the render; export with the review window
  await page.evaluate(() => document.querySelector('[data-glb-export]').click());
  await page.waitForSelector('[data-xrev][open]', { timeout: 120000 }); await page.waitForSelector('[data-xrev-sha]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-xrev-download]')]);
  const f = path.join(SHOTS, 'glow.glb'); await dl.saveAs(f);
  const b = fs.readFileSync(f), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const json = JSON.parse(b.subarray(20, 20 + dv.getUint32(12, true)).toString('utf8'));
  const g = (json.materials || []).filter((m) => m.emissiveFactor);
  ok(g.length >= 1, 'the .glb has a material with an emissive color', JSON.stringify(g.map((m) => m.name)));
  ok(g.some((m) => m.extensions?.KHR_materials_emissive_strength?.emissiveStrength === 30), 'its emissive strength is 30 (3000 cd/m² ÷ 100)', JSON.stringify(g.map((m) => m.extensions)));
  ok((json.extensionsUsed || []).includes('KHR_materials_emissive_strength'), 'KHR_materials_emissive_strength is in extensionsUsed');
  ok(!problems.length, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL error: ' + e.message); try { await page.screenshot({ path: path.join(SHOTS, 'error.png') }); } catch { /* */ } }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
