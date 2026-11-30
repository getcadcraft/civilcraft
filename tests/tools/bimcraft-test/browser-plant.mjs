#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plant.mjs — FX.614 in the real /lab/bimcraft page. Run as root (it mints the add-on test admin's session with
 * sudo -u www-data, as browser-hvac.mjs does).
 *
 *   node tools/bimcraft-test/browser-plant.mjs [--shots <dir>]
 *
 * A new building: Build › Equipment lists the chillers and the heat pump; a water-cooled chiller (300 kW) is placed; picked, Properties
 * shows its chilled water port (4 in, open) and its typical input and clearances; a pipe started on the chilled-water-out port takes
 * Chilled water, steel, 4 in, and is fixed to the port when drawn; the port reads connected and Check connections lists the other
 * ports open; the VRF unit offers its type (heat recovery adds a port). Undo takes the pipe back. No console errors.
 */
/**
 * browser-plant.mjs — FX.614 (message fixes 2026-11-28, lane mep) in the real /lab/bimcraft page. Run as root (it mints the add-on test admin's
 * session with sudo -u www-data, as browser-mep07.mjs does).
 *
 *   node tools/bimcraft-test/browser-hvac.mjs [--shots <dir>]
 *
 * A new building: Build › Equipment lists the pack's kinds; a split outdoor unit and a wall indoor unit are placed (3.5 kW: the
 * wall unit's gas port reads 1/2 in Properties); both picked → Build › Line set draws the liquid and gas runs in ACR, fixed to both,
 * as ONE undo step; Undo / Redo; Check connections lists only the open condensate; Line set sizes opens the table, a changed row
 * is saved into the model; a pipe started on a refrigerant port takes ACR and its size. No console errors. Shots in
 * tmp/shots/hvac (removed with --clean-shots).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/shots/hvac');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const php = (script, cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', script, cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
const { cookie } = php('tools/addons-test/admin.php', 'session');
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
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
  const build = async () => { await page.click('[data-res-tools] summary'); };

  await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'HVAC');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building HVAC/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  await build();
  await page.click('[data-mtool="equip"]');
  const kinds = await page.$$eval('[data-eq-kind] option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(['chiller-air=Chiller, air-cooled', 'chiller-water=Chiller, water-cooled', 'heatpump-aw=Heat pump, air-to-water (monobloc)'].every((k) => kinds.includes(k)), 'Build › Equipment lists the two chillers and the heat pump by name', kinds.join('|'));
  await page.selectOption('[data-eq-kind]', 'chiller-water');
  ok(await page.$eval('[data-eq-f="size"]', (s) => s.selectedOptions[0].textContent) === 'From the table' && await page.$eval('[data-eq-f="capacity"]', (s) => s.selectedOptions[0].textContent) === '300 kW (about 85 refrigeration tons)', 'water pipe size starts on "From the table"; capacity reads in kW and tons');
  await page.fill('[data-eq-tag]', 'CH-1'); await page.press('[data-eq-tag]', 'Enter');
  await planClick(0, 0);
  await settled();
  const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ guid: e.guid, id: e.id, kind: e.kind, tag: e.tag, ports: e.ports.map((p) => ({ name: p.name, at: p.at, system: p.system, nominal: p.nominal })) })));
  const E = await eqs();
  ok(E.length === 1 && E[0].kind === 'chiller-water' && E[0].ports.map((p) => p.name).join() === 'chw-out,chw-in,cdw-in,cdw-out', 'the chiller is placed with its four water ports', JSON.stringify(E.map((e) => e.ports.map((p) => p.name))));
  const kb = await page.evaluate(() => window.bimcraftMep.api.kb());
  // pick it on the plan, as a person does
  await page.keyboard.press('Escape');
  await build();
  await page.click('[data-mtool="select"]').catch(() => {});
  await planClick(0, 0);
  await page.waitForSelector('[data-mp-eqport="chw-out"]', { timeout: 10000 }).catch(() => {});
  const portText = await page.$eval('[data-mp-eqport="chw-out"]', (x) => x.textContent).catch(() => '');
  const cdwText = await page.$eval('[data-mp-eqport="cdw-in"]', (x) => x.textContent).catch(() => '');
  ok(/(4"|DN100)/.test(portText) && /Chilled water/.test(portText) && /open/.test(portText) && /Condenser water/.test(cdwText) && /(4"|DN100)/.test(cdwText), 'Properties: chilled water 4 in (DN100), condenser water 4 in, open', portText + ' / ' + cdwText);
  const info = await page.$eval('[data-mp-eqplant]', (x) => x.textContent).catch(() => '');
  ok(/electrical input about 60 kW/.test(info) && /Keep clear/.test(info) && /unit maker's drawing/.test(info), 'Properties: typical input and the clearances, said to be starting values', info);
  await page.screenshot({ path: path.join(SHOTS, 'plant-01-chiller.png') });
  // a chilled water pipe from the supply port
  const out = E[0].ports.find((p) => p.name === 'chw-out').at;
  const n0 = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  await build();
  await page.click('[data-mtool="pipe"]');
  await planClick(out[0], out[1]);
  const took = await page.evaluate(() => { const P = window.bimcraftMep.state.pipe; return { size: P.size, system: P.system, mat: P.mat, ends: window.bimcraftMep.state.ends }; });
  ok(took.size === '4' && took.system === 'chw' && took.mat === 'steel' && took.ends[0]?.port === 'chw-out', 'a pipe started on the chilled-water-out port takes chilled water, steel, 4 in, and fixes its start to the port', JSON.stringify(took));
  await planClick(out[0] + 3000, out[1]);
  await planClick(out[0] + 3000, out[1] + 2000);
  await page.keyboard.press('Enter');
  await settled();
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ points: r.points, ends: r.ends, size: r.size, system: r.system })));
  let R = await runs();
  ok(R.length === 1 && R[0].system === 'chw' && R[0].size === '4' && R[0].ends[0]?.eq === E[0].guid && Math.abs(R[0].points[0][2] - out[2]) < 0.5, 'the run is drawn at the port\'s height, chilled water 4 in, fixed to the chiller', JSON.stringify(R));
  ok(await page.evaluate((id) => !window.bimcraftMepEq.state.free.has(id + '#chw-out') && window.bimcraftMepEq.state.free.has(id + '#chw-in') && window.bimcraftMepEq.state.free.has(id + '#cdw-in'), E[0].id), 'the chilled-water-out port is connected; the return and the condenser ports are still open');
  await page.screenshot({ path: path.join(SHOTS, 'plant-02-pipe.png') });
  await build();
  await page.click('[data-mep-check]');
  await page.waitForSelector('[data-mep-issues]:not([hidden])', { timeout: 10000 }).catch(() => {});
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-mep-issue]')].map((b) => b.dataset.mepIssue + ':' + b.textContent));
  ok(issues.filter((i) => /^open-port/.test(i)).length === 3 && !issues.some((i) => /^(size|kind|system)/.test(i)), 'Check connections: the three other ports are open, nothing else is wrong', JSON.stringify(issues));
  await page.keyboard.press('Escape');
  await page.click('[data-act="undo"]');
  await settled();
  ok((await runs()).length === 0, 'Undo takes the pipe back');
  // the VRF unit's type
  await build();
  await page.click('[data-mtool="equip"]');
  await page.selectOption('[data-eq-kind]', 'vrf-outdoor');
  const modes = await page.$$eval('[data-eq-f="mode"] option', (o) => o.map((x) => x.textContent));
  ok(modes.join('|') === 'Cooling only (2-pipe)|Heat pump (2-pipe)|Heat recovery (3-pipe)', 'VRF outdoor unit offers cooling only, heat pump and heat recovery', modes.join('|'));
  await page.keyboard.press('Escape');
  const missing = await page.evaluate(() => (window.ccI18n?.missing?.() || []).filter((k) => /^(mep|sx\.su888)\./.test(k)));
  ok(!missing.length, 'no language key of the pack missing', missing.join(', '));
  ok(!problems.filter((p) => !/unsigned|status of 429/.test(p)).length, 'no console errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  php('tools/addons-test/admin.php', 'down');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
