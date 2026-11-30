#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx612-rcp.mjs — 0.12 FX.612 lane B in the real page, /lab, headless: a ceiling plan shows the ceiling tools, Fill the rooms, a 600 x 600
 * suspended grid laid by an origin click draws its panels on the ceiling plan (cut panels marked), undo, custom size and angle, and the
 * floor plan keeps its own tools.
 *   nice -n 10 timeout 600 flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-fx612-rcp.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfx612r'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const tool = async (menu, name) => { if (menu && !(await page.isVisible(`[data-mtool="${name}"]`))) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };

const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const ceilings = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.ceilings.map((c) => ({ id: c.id, guid: c.guid, pattern: c.pattern, gridX: c.gridX, gridY: c.gridY, gridAngle: c.gridAngle, gridU: c.gridU, gridV: c.gridV })));
const thin = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.reduce((n, s) => n + (s.thin ? s.thin.length : 0), 0));
const kindShown = async (k) => { await page.selectOption('[data-model-viewkind]', k); await settled(); await page.waitForTimeout(300); };
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Ceiling work'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(6000, 4000); await settled();

  console.log('== Floor plan: no ceiling group');
  ok(!(await page.isVisible('[data-rcp-group]')), 'the Ceiling group is hidden on the floor plan');
  ok(await page.isVisible('[data-mtool="select"]'), 'the Draw tools are shown on the floor plan');

  console.log('== Ceiling plan: the tools are at hand');
  await kindShown('rcp');
  ok(await page.isVisible('[data-rcp-group]'), 'the Ceiling group shows on the ceiling plan');
  for (const sel of ['[data-rcp-tool="ceiling"]', '[data-rcp-tool="drawceiling"]', '[data-rcp-fill]', '[data-mtool="cegrid"]']) ok(await page.isVisible(sel), 'visible: ' + sel);
  await shot('rcp-group');

  console.log('== Fill the rooms from the group');
  await page.click('[data-rcp-fill]'); await settled();
  let C = await ceilings();
  ok(C.length === 1, 'one ceiling made', C.length);
  ok(await thin() === 0, 'no grid drawn on a plain ceiling');

  console.log('== 600 x 600 grid with an origin click');
  await page.click('[data-mtool="cegrid"]'); await settled();
  ok(await page.isVisible('[data-cegrid-preset]'), 'the grid options row shows');
  await page.selectOption('[data-cegrid-preset]', '600x600');
  await planClick(300, 300); await settled();
  C = await ceilings();
  ok(C[0].pattern === '600x600', 'pattern 600x600 saved', C[0].pattern);
  ok(near(C[0].gridX, 300, 1) && near(C[0].gridY, 300, 1), 'origin saved at the click', [C[0].gridX, C[0].gridY]);
  const n600 = await thin();
  ok(n600 > 20, 'panel grid lines and cut marks drawn on the ceiling plan', n600);
  await shot('rcp-600');
  // the picked ceiling's Properties: panel count
  await page.click('[data-mtool="select"]'); await settled();
  await page.evaluate((id) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + id]); }, C[0].id);
  await page.waitForSelector('[data-mp-cepanels]', { timeout: 15000 }).catch(() => {});
  const txt = await page.evaluate(() => document.querySelector('[data-mp-cepanels]')?.textContent || '');
  ok(/\d+ whole, \d+ cut/.test(txt) && !/^0 whole/.test(txt), 'Properties shows the panel count', txt);
  ok(/[1-9]\d* cut/.test(txt), 'some panels are cut at the edges', txt);

  console.log('== Undo is one step');
  await undo();
  C = await ceilings();
  ok(C[0].pattern === '' && C[0].gridX === null, 'one undo takes the grid and origin away', [C[0].pattern, C[0].gridX]);
  ok(await thin() === 0, 'grid no longer drawn');

  console.log('== Custom size and angle');
  await page.click('[data-mtool="cegrid"]'); await settled();
  await page.selectOption('[data-cegrid-preset]', 'custom');
  await page.fill('[data-cegrid-w]', '500'); await page.fill('[data-cegrid-l]', '1000'); await page.fill('[data-cegrid-angle]', '30');
  await planClick(1000, 1000); await settled();
  C = await ceilings();
  ok(C[0].pattern === 'custom' && near(C[0].gridU, 500, 0.5) && near(C[0].gridV, 1000, 0.5) && near(C[0].gridAngle, 30, 0.01), 'custom 500 x 1000 at 30 degrees saved', C[0]);
  ok(await thin() > 8, 'angled custom panels drawn', await thin());

  console.log('== The grid is in the model data (the ceiling own properties)');
  const saved = await page.evaluate(async () => { const c = window.bimcraftPlan.state.data.derived.ceilings[0]; return [c.pattern, c.gridU, c.gridAngle]; });
  ok(saved[0] === 'custom', 'grid is in the model data', saved);

  console.log('== Floor plan again');
  await kindShown('plan');
  ok(!(await page.isVisible('[data-rcp-group]')), 'the Ceiling group hides again');
  ok(await page.isVisible('[data-mtool="ceiling"]'), 'the Ceiling tool is in the Draw row as before');
  ok(await thin() === 0, 'no ceiling grid on the floor plan');
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); await shot('error'); }
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
