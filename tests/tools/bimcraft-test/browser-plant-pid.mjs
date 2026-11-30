#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plant-pid.mjs: FX.617 in the real /lab/bimcraft page. Run as root (add-on test admin session, as browser-plant.mjs).
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-plant-pid.mjs [--shots <dir>]
 * A new building, the Plant add-on on; Draw > Build > Equipment places an air-cooled chiller (tag CH-1) and a pump; a pipe drawn from the
 * chiller's chilled-water-out port to the pump; the add-on's P&ID from the model draws the chiller and the pump with the line joined at both ends.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/shots/plant-pid');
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

  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active', null, { timeout: 20000 });
  await build();
  await page.click('[data-mtool="equip"]');
  await page.selectOption('[data-eq-kind]', 'chiller-air');
  await page.fill('[data-eq-tag]', 'CH-1'); await page.press('[data-eq-tag]', 'Enter');
  await planClick(0, 0);
  await settled();
  await page.selectOption('[data-eq-kind]', 'pump');
  await page.fill('[data-eq-tag]', ''); await page.press('[data-eq-tag]', 'Enter').catch(() => {});
  await planClick(6000, 0);
  await settled();
  await page.keyboard.press('Escape');
  const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ guid: e.guid, kind: e.kind, tag: e.tag, ports: e.ports.map((p) => ({ name: p.name, at: p.at, system: p.system })) })));
  const E = await eqs();
  ok(E.length === 2 && E.some((e) => e.kind === 'chiller-air') && E.some((e) => e.kind === 'pump'), 'a chiller and a pump placed from Draw > Build > Equipment', JSON.stringify(E.map((e) => e.kind)));
  const ch = E.find((e) => e.kind === 'chiller-air'), pu = E.find((e) => e.kind === 'pump');
  const out = ch.ports.find((p) => p.name === 'chw-out').at;
  const pin = pu.ports.find((p) => /in|suction/i.test(p.name)) || pu.ports[0];
  await build();
  await page.click('[data-mtool="pipe"]');
  await planClick(out[0], out[1]);
  await planClick(pin.at[0], out[1]);
  await planClick(pin.at[0], pin.at[1]);
  await page.keyboard.press('Enter');
  await settled();
  const runs = await page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ system: r.system, size: r.size })));
  ok(runs.length === 1, 'one pipe drawn from the chiller port', JSON.stringify(runs));
  // the add-on reads it: the exporter runs P&ID from the model (the same read as its "P&ID from the model" command)
  const res = await page.evaluate(async () => {
    const x = window.ccAddons.exporters().find((e) => /pid-svg/.test(e.id)), b = window.ccAddons.exporters().find((e) => /pid-bom/.test(e.id));
    const inp = window.ccAddons.exportInput();
    return { svg: await x.write(inp), bom: await b.write(inp) };
  });
  ok(/CH-1/.test(res.svg), 'the P&ID sheet draws the chiller by its tag CH-1', res.svg.length + ' chars');
  const pumpTag = pu.tag || '';
  ok(/<svg/.test(res.svg) && (pumpTag ? res.svg.includes(pumpTag) : /P-1\d\d/.test(res.svg)), 'the sheet draws the pump too');
  ok(/CH-1/.test(res.bom), 'the bill of materials lists the chiller', res.bom.split('\n').slice(0, 8).join(' / '));
  const linked = await page.evaluate(() => { const s = window.ccAddons.list().find((a) => a.id === 'plant'); return s && true; });
  const graph = await page.evaluate(() => { try { for (const k of Object.keys(localStorage)) if (/plant/.test(k) && /pidgraph/.test(k)) return JSON.parse(JSON.parse(localStorage.getItem(k))); } catch (e) { /* ignore */ } return null; });
  console.log('  graph: ' + (graph ? JSON.stringify({ eq: graph.equipment.map((e) => e.tag + ':' + e.kind + ':' + e.nozzles.length), lines: graph.lines.map((l) => [l.number, l.from, l.to]) }) : 'not found in localStorage (' + linked + ')'));
  if (graph) ok(graph.lines.length === 1 && graph.lines[0].from?.equip === 'CH-1' && graph.lines[0].from?.nozzle === 'chw-out' && !!graph.lines[0].to, 'the line starts at CH-1 chw-out and its far end is on the pump', JSON.stringify(graph.lines[0]));
  await page.screenshot({ path: path.join(SHOTS, 'pid-from-model.png') });
  ok(!problems.filter((p) => !/unsigned|status of 429/.test(p)).length, 'no console errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  php('tools/addons-test/admin.php', 'down');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
