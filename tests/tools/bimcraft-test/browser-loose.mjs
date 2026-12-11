#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-loose.mjs — MW.533 in the real /lab/bimcraft page (run as root; it mints the test admin's session with sudo -u www-data).
 *   node tools/bimcraft-test/browser-loose.mjs [--shots <dir>]
 * Case 1: the made-for-it IFC (loose-fixture.mjs) opened: Check connections shows "Loose fittings: 3"; a click selects the three;
 *         Remove loose fittings… asks, OK removes them (the linked, touching, valve and manifold stay); one Undo brings all three back.
 * Case 2: the same file without port links, every fitting touching: no loose line.
 * Case 3: a building drawn here with two runs, one deleted: no loose line.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/shots/loose');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString().trim().split('\n').pop());
const { looseFixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/loose-fixture.mjs')).href);
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const fresh = async () => { await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' }); await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } }); await page.reload({ waitUntil: 'load' }); };
  const openIfc = async (text) => { await fresh(); await page.setInputFiles('[data-file]', { name: 'loose.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(text) }); await waitStatus(/^Opened /); await page.waitForFunction(() => window.bimcraftMepEq && window.bimcraftLive?.editor, null, { timeout: 60000 }); await page.waitForTimeout(1500); await page.click('[data-model-layout="plan"]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 }); await page.waitForTimeout(1500); };
  const check = async () => { if (!(await page.isVisible('[data-mtool="equip"]'))) await page.click('[data-res-tools] summary'); if (await page.getAttribute('[data-mtool="equip"]', 'aria-pressed') !== 'true') await page.click('[data-mtool="equip"]'); await page.evaluate(() => document.querySelector('[data-mep-check]').click()); await page.waitForFunction(() => { const b = document.querySelector('[data-mep-issues]'); return b && !b.hidden && b.textContent; }, null, { timeout: 20000 }); };
  const looseLine = () => page.$('[data-mep-issue="loose"]');

  console.log('\nCase 1: three loose bends in an opened IFC');
  await openIfc(await looseFixtureIfc());
  await check();
  const ln = await looseLine();
  const txt = ln ? await ln.textContent() : '';
  ok(ln && /Loose fittings: 3/.test(txt), 'Check connections shows "Loose fittings: 3"', txt);
  await page.screenshot({ path: path.join(SHOTS, 'loose-01-line.png') });
  await ln.click();
  ok(await page.evaluate(() => window.bimcraftMep.api.host.viewer().selection.size === 3), 'a click on the line selects the three');
  const count = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const n0 = await count();
  await page.click('[data-mep-loose-remove]');
  ok(/Remove 3 loose fittings/.test(await page.textContent('[data-mep-loose-ask]')), 'Remove loose fittings… shows the count and the kinds', await page.textContent('[data-mep-loose-ask]'));
  await page.screenshot({ path: path.join(SHOTS, 'loose-02-ask.png') });
  await page.click('[data-mep-loose-ok]');
  await settled();
  ok(await count() === n0 + 1, 'OK: one undo step');
  await check();
  ok(!(await looseLine()), 'the loose line is gone after removing');
  await page.screenshot({ path: path.join(SHOTS, 'loose-03-removed.png') });
  await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await page.waitForTimeout(2000);
  await check();
  const back = await looseLine();
  ok(back && /Loose fittings: 3/.test(await back.textContent()) && await count() === n0, 'one Undo brings all three back');

  console.log('\nCase 2: no port links, every fitting touching');
  await openIfc(await looseFixtureIfc({ nolinks: true }));
  await check();
  ok(!(await looseLine()), 'the line is not shown');

  console.log('\nCase 3: drawn here, a run deleted');
  await fresh();
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Drawn');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Drawn/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  const placed = await page.evaluate(async () => {
    const A = window.bimcraftMep.api;
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const lv = A.S.data.levels[0].guid;
    A.commit(M.placeRun({ storey: lv, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1/2', points: [[0, 0, 550], [2000, 0, 550], [2000, 2000, 550]] }), { label: 'Pipe run' });
    A.commit(M.placeRun({ storey: lv, kind: 'pipe', system: 'hw', mat: 'copper', cls: 'L', size: '1/2', points: [[0, 500, 550], [2500, 500, 550], [2500, 2500, 550]] }), { label: 'Pipe run' });
    return true;
  }).catch((e) => String(e));
  await settled();
  const runs = await page.evaluate(() => window.bimcraftMep.state.runs.map((r) => r.guid));
  ok(placed === true && runs.length === 2, 'two runs drawn', String(placed) + JSON.stringify(runs));
  await page.evaluate(async (g) => { const M = await import('/assets/apps/bimcraft/dev/mep-model.js'); window.bimcraftMep.api.commit(M.removeRuns([g]), { label: 'Delete' }); }, runs[0]);
  await settled();
  await check();
  ok(!(await looseLine()), 'a run deleted: the line is not shown');
  await page.screenshot({ path: path.join(SHOTS, 'loose-04-drawn.png') });
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
