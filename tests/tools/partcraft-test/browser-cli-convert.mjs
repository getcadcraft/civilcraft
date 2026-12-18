#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cli-convert.mjs — MW.950 in the real /lab/partcraft page: what `partcraft convert` wrote opens at the right size, and the
 * Open report still comes up for the formats whose report builder the command line now shares (.sldprt, .FCStd).
 * The folder named by --samples holds the converted files (made on the server with tools/partcraft-cli/partcraft.mjs convert from the
 * files of MW.949's browser test) and copies of fixtures/convert-14 plane_front_blind.SLDPRT and core_design_product.FCStd.
 *   tools/gpu-remote/run.sh --session <name> --lab --with tmp/mw950-samples -- tools/partcraft-test/browser-cli-convert.mjs --samples tmp/mw950-samples
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const SAMPLES = path.resolve(REPO, arg('--samples') || 'tmp/mw950-samples');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

// volume in mm3: the source part as MW.949 measured it
const CASES = [
  ['inventor.step', 14642820], ['creo.step', 14642818], ['nx.step', 331889], ['solidedge.step', 82639], ['f3d.step', 80], ['alibre.step', 6000],
  ['frommesh.step', 6000], ['frommesh.partcraft.json', 6000],
];

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const fresh = async () => {
  await page.goto('https://getcadcraft.com/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 });
  await page.waitForTimeout(600);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  if (await page.evaluate(() => window.partcraft.part.features.length > 0)) { await page.evaluate(() => { window.partcraft.run('file.new'); }); await page.waitForTimeout(800); if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]'); }
};
/** Opens the file and answers whatever box the import shows with its main button, until the part has a body. */
const open = async (file) => {
  await fresh();
  await page.setInputFiles('[data-file]', path.join(SAMPLES, file));
  for (let i = 0; i < 180; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => window.partcraft.part.features.length > 0 && !window.partcraft.inflight && window.partcraft.regen?.stats?.volume > 0)) return;
    const main = page.locator('dialog.pc-dialog button.is-primary');
    if (await main.count()) await main.first().click().catch(() => {});
  }
  throw new Error('no body after 180 s');
};

try {
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  await fresh();
  console.log(await machine(page));
  for (const [file, vol] of CASES) {
    if (!fs.existsSync(path.join(SAMPLES, file))) { ok(false, file + ' is missing'); continue; }
    try {
      await open(file);
      await page.waitForTimeout(1000);
      const v = await page.evaluate(() => window.partcraft.regen.stats.volume);
      ok(Math.abs(v / vol - 1) < 0.005, `${file} opens at the right size (${v.toFixed(1)} mm3, expected ${vol})`);
    } catch (e) { ok(false, file + ': ' + e.message.split('\n')[0]); }
  }
  for (const [file, format] of [['plane_front_blind.SLDPRT', 'SLDPRT'], ['core_design_product.FCStd', 'FCStd']]) {
    try {
      await open(file);
      await page.waitForFunction(() => !!window.partcraft.part.openReport, null, { timeout: 30000 });
      if (!(await page.locator('[data-open-report]').count())) await page.evaluate(() => { window.partcraft.run('open-report'); });
      await page.waitForSelector('[data-open-report]', { timeout: 15000 });
      const shown = (await page.textContent('[data-open-report]')).replace(/\s+/g, ' ');
      ok(shown.includes(format) && !/openreport\.|ccsw\.|ccfc\./.test(shown), `${file}: the Open report comes up`, shown.slice(0, 250));
    } catch (e) { ok(false, file + ': ' + e.message.split('\n')[0]); }
  }
  const bad = problems.filter((p) => !/\b429\b/.test(p));
  ok(!bad.length, 'no console errors', bad.slice(0, 5).join(' | '));
} catch (e) { ok(false, 'stopped: ' + e.message); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
