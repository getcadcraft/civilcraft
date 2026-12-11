#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mep-zone.mjs — in /lab/bimcraft: radiator valve symbols built by Build 3D, the manifold's "Connect radiators", and the flexible duct length warning.
 * Run as root (minted test session):  nice timeout 600 node tools/bimcraft-test/browser-mep-zone.mjs [--shots dir]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, counter, BASE, REPO } from '../pointcloud-engine/browser-common.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(REPO, 'tmp/shots/mep-zone'));
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mep-zone-'));
const eq = (k, x, y, p, uid) => ({ type: 'insert', x, y, rot: 0, mep: { role: 'equip', eq: k, p, svc: 'HF', size: '', uid } });
const FILE = path.join(TMP, 'zone.json');
fs.writeFileSync(FILE, JSON.stringify([
  eq('boiler_wall', 0, 0, { a: 400, b: 300 }, 'B'),
  eq('manifold', 1500, 0, { a: 2, b: 0 }, 'M'),
  eq('radiator', 3500, 2500, { a: 1000, b: 100 }, 'R1'),
  eq('radiator', -2500, 3000, { a: 1000, b: 100 }, 'R2'),
  eq('radiator', 5000, -2500, { a: 1000, b: 100 }, 'R3'),
  // a pipe with a TRV and a lockshield, and a 3 m flexible duct
  { type: 'poly', pts: [[0, 6000], [900, 6000]], mep: { role: 'cl', r: 'v', k: 'pipe', mode: 'single', svc: 'HF', size: '3/4"' } },
  { type: 'poly', pts: [[1100, 6000], [3000, 6000]], mep: { role: 'cl', r: 'v', k: 'pipe', mode: 'single', svc: 'HF', size: '3/4"' } },
  { type: 'insert', x: 1000, y: 6000, rot: 0, mep: { role: 'sym', sym: 'trv', r: 'v', gap: 200 } },
  { type: 'insert', x: 2400, y: 6000, rot: 0, mep: { role: 'sym', sym: 'lockshield', r: 'v', gap: 200 } },
  { type: 'poly', pts: [[0, 8000], [3000, 8000]], mep: { role: 'cl', r: 'f', k: 'duct', mode: 'flex', kind: 'flex', svc: 'SA', size: 'Ø160' } },
]));

const t = counter(), ok = t.ok, problems = [];
const L = await launch('mepzone');
const ctx = await L.browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: L.sess.name, value: L.sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const status = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const planClick = async (x, y) => { const [px, py] = await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]); await page.mouse.click(px, py); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Zone');
  await page.click('[data-new-ok]');
  await status(/^New building Zone/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-res-tools] summary');
  await page.click('[data-f2d-open]');
  await page.setInputFiles('[data-f2d-file]', FILE);
  await page.waitForSelector('[data-f2d-count]');
  ok((await page.getAttribute('[data-f2d-valves]', 'data-f2d-valves')) === '2', 'Build 3D says it will place the 2 radiator valves: ' + await page.textContent('[data-f2d-valves]'));
  await page.click('[data-f2d-build]');
  await status(/^Placed 5 equipment/);
  await settled();
  await page.waitForTimeout(500);
  const v = await page.evaluate(() => window.bimcraftMep.state.runs.flatMap((r) => r.valves.map((x) => x.kind)));
  ok(v.join() === 'trv,lockshield', 'the model has the TRV and the lockshield on the pipe', v);
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  await page.waitForTimeout(500);
  await shot('01-built');

  console.log('== flexible duct length');
  await planClick(1500, 8000);
  await page.waitForSelector('[data-mp-mepflexlong]', { state: 'attached', timeout: 10000 });
  ok(true, 'Properties of the 3 m flexible duct warns: ' + await page.textContent('[data-mp-mepflexlong]'));
  await page.locator('[data-mp-mepflexlong]').scrollIntoViewIfNeeded();
  await shot('02-flex');
  await page.evaluate(() => { const b = document.querySelector('[data-mep-check]'); const d = b.closest('details'); if (d) d.open = true; });
  await page.click('[data-mep-check]');
  await page.waitForSelector('[data-mep-issue="flex-long"]', { timeout: 20000 });
  ok(true, 'Check connections lists it: ' + await page.textContent('[data-mep-issue="flex-long"]'));
  await page.fill('[data-mp-mepflexmax]', '4000'); await page.press('[data-mp-mepflexmax]', 'Enter');
  await settled();
  await page.waitForFunction(() => !document.querySelector('[data-mp-mepflexlong]'), null, { timeout: 10000 });
  ok(true, 'raising the limit to 4000 mm clears the warning');
  await page.click('[data-mep-issues-close]').catch(() => {});

  console.log('== connect radiators');
  await page.keyboard.press('Escape');
  await planClick(1500, 100);
  await page.waitForSelector('[data-mp-mfgo]', { state: 'attached', timeout: 10000 });
  ok((await page.locator('[data-mp-mfrad]').count()) === 3, 'the manifold offers the 3 radiators of the level');
  ok((await page.locator('[data-mp-mfgen] option:checked').textContent()).includes('boiler'), 'and the boiler as generator');
  await page.locator('[data-mp-mfgo]').scrollIntoViewIfNeeded();
  await shot('03-manifold-props');
  const before = await page.evaluate(() => window.bimcraftMep.state.runs.length);
  await page.click('[data-mp-mfgo]');
  await status(/Connected radiators: 3/);
  await settled();
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => ({ runs: window.bimcraftMep.state.runs.length, joined: window.bimcraftMep.state.runs.filter((r) => r.ends[0] && r.ends[1]).length, mf: window.bimcraftMepEq.state.eqs.find((e) => e.kind === 'manifold').values.outlets }));
  ok(after.runs === before + 8 && after.joined === 8 && after.mf === '3', '8 pipes drawn, each fixed to a port at both ends; the manifold has 3 outlet pairs', [before, after]);
  const shown = await page.locator('[data-mp-eq-outlets] option:checked').textContent();
  ok(shown === '3', 'Properties shows the outlet count as a number', shown);
  await shot('04-connected');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
} catch (e) {
  ok(false, 'ran to the end', String(e.stack || e).slice(0, 600));
  await shot('99-failed').catch(() => {});
} finally {
  await L.browser.close(); L.down(); fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${t.pass} passed, ${t.fail} failed. Shots: ${SHOTS}`);
process.exit(t.fail ? 1 : 0);
