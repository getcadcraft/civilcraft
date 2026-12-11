#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pipespecs-starters.mjs (MW.519): the starter list by region and the new tables in the manager. Run: tools/gpu-remote/run.sh --session mw519 --lab -- tools/bimcraft-test/browser-pipespecs-starters.mjs
 * (was browser-pipespecs.mjs — 0.9.1 pipe specs, in-line components, manufacturers' families and radiators (suggestions #1499, #1493)
 * in the real /lab/bimcraft page. Run as root (it mints the add-on test admin's session with sudo -u www-data, as
 * browser-hvac.mjs does).
 *
 *   node tools/bimcraft-test/browser-pipespecs.mjs [--shots <dir>]
 *
 * A new building: Build › Pipe specs opens the manager; a starter spec is added (marked to be checked, with its source pages); a
 * size table is pasted from a spreadsheet, named, given a roughness and the chilled-water service; Save keeps both in the model
 * (one change). The Pipe tool on chilled water then starts in that spec and its size list holds only the spec's sizes; a run is
 * drawn. The Valve tool lists the new kinds: a butterfly valve goes on the run, a fire damper on a pipe is refused. A radiator is
 * placed and a pipe drawn from its port. A manufacturer's model (an OBJ) is imported as a family, its two ports given sizes,
 * saved, and placed on the run. No console errors, no missing language keys. Shots in tmp/shots/pipespecs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/shots/pipespecs');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const browser = await launch({ webgl: true });
const problems = [];
// a 100 × 40 × 40 mm box along X (a stand-in for a maker's valve body), in millimetres, Z up
const OBJ = ['v 0 -20 -20', 'v 100 -20 -20', 'v 100 20 -20', 'v 0 20 -20', 'v 0 -20 20', 'v 100 -20 20', 'v 100 20 20', 'v 0 20 20', 'f 1 4 3 2', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8'].join('\n') + '\n';
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
  const buildMenu = async () => { await page.click('[data-res-tools] summary'); };
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, kind: r.kind, mat: r.mat, size: r.size, system: r.system, parts: r.parts.length, valves: r.valves, ends: r.ends })));

  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'SPECS');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building SPECS/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log(await machine(page));
  // ---- the manager ----
  await buildMenu();
  await page.click('[data-res-tools] [data-pspec-open]');
  await page.waitForSelector('[data-pspec-dialog][open]');
  const groups = await page.$$eval('[data-pspec-starter] optgroup', (g) => g.map((x) => x.label + ': ' + x.querySelectorAll('option').length));
  console.log('groups', groups.join(' | '));
  ok(groups.length === 2 && await page.$$eval('[data-pspec-starter] option', (o) => o.length) === 14, 'the starter list: two region groups, thirteen starters');
  await page.selectOption('[data-pspec-starter]', 'steel-sch40-nps');
  await page.waitForSelector('[data-pspec-row]');
  const rowsT = await page.$$eval('[data-pspec-row]', (r) => r.map((x) => ['name', 'od', 'wall', 'id'].map((c) => x.querySelector('[data-pspec-c="' + c + '"]')?.value).join(' / ')));
  console.log(rowsT.join('\n'));
  ok(rowsT.length === 13 && rowsT[9].startsWith('4" / 114.3 / 6.02 / 102.26'), 'steel schedule 40: 13 sizes; 4" reads 114.3 x 6.02, inside 102.26 (114.3 - 2 x 6.02 = 102.26)');
  await page.screenshot({ path: path.join(SHOTS, 'steel40.png') });
  await page.selectOption('[data-pspec-starter]', 'pe100-sdr11');
  await page.waitForFunction(() => document.querySelectorAll('[data-pspec-row]').length === 12);
  ok(true, 'PE 100 SDR 11 added: 12 sizes');
  await page.selectOption('[data-pspec-starter]', 'copper-k-b88');
  await page.waitForFunction(() => document.querySelectorAll('[data-pspec-row]').length === 10);
  const cu = await page.$eval('[data-pspec-row]:first-child [data-pspec-c="od"]', (i) => i.value);
  ok(cu === '15.875', 'copper type K 1/2" outside diameter reads ' + cu);
  ok(!problems.length, 'no console errors', problems.join(' | '));
} finally { await browser.close(); }
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
