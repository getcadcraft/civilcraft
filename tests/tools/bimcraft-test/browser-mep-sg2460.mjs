#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mep-sg2460.mjs — sg-2460 / sg-2461 in the real /lab/bimcraft page: a flexible duct drawn from a diffuser, the wall-hung boiler and the manifold placed and piped, Build 3D from a CadCraft MEP drawing (one undo step). Run as root (it mints the add-on test admin's
 * session with sudo -u www-data; the admin-login throttle is never touched).
 *
 *   node tools/bimcraft-test/browser-mep-sg2460.mjs [--shots <dir>]
 *
 *   Run as root (it mints the add-on test admin's session with sudo -u www-data). Steps: the equipment bar lists the two new kinds; a
 *   diffuser; the Duct tool's shape list offers Flexible round and a run drawn from the neck is a flexible duct fixed to it (3D view); the
 *   wall-hung boiler (1200 mm) and a 6-outlet manifold placed, a pipe fixed to a boiler port and a manifold port; Schedules offers MEP
 *   equipment; Build 3D from drawing reads a JSON of records, says what it places and leaves out, builds in ONE undo step, undo.
 * No console errors. Shots in tmp/shots/sg2460.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(ROOT, 'tmp/shots/sg2460');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const want = (k) => !ONLY || ONLY === k;
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const php = (script, cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', script, cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
const pkgOf = (dir) => {
  const files = {};
  const walk = (d) => { for (const n of fs.readdirSync(path.join(dir, d))) { const p = d ? d + '/' + n : n; if (fs.statSync(path.join(dir, p)).isDirectory()) walk(p); else files[p] = fs.readFileSync(path.join(dir, p), 'utf8'); } };
  walk('');
  return { manifest: JSON.parse(files['addon.json']), files };
};
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);
const { cookie } = php('tools/addons-test/admin.php', 'session');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const ready = () => page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 60000 });
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });

  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
  async function newBuilding(name) {
    await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' });
    await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
    await page.reload({ waitUntil: 'load' });
    await page.click('[data-empty] [data-new]');
    await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', name);
    await page.fill('[data-new-levels]', '2');
    await page.fill('[data-new-height]', '3000 mm');
    await page.click('[data-new-ok]');
    await waitStatus(new RegExp('^New building ' + name));
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await settled();
  }

  console.log('\nsg-2460 / sg-2461: flexible duct, wall-hung boiler, manifold, Build 3D from drawing');
  await newBuilding('MEP sg2460');
  const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ guid: e.guid, id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z, ports: e.ports.map((p) => ({ name: p.name, at: p.at })) })));
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, points: r.points, ends: r.ends, shape: r.shape, flex: r.flex, w: r.w, parts: r.parts.length })));
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="equip"]');
  const kinds = await page.$$eval('[data-eq-kind] option', (o) => o.map((x) => x.value));
  ok(kinds.includes('boiler_wall') && kinds.includes('manifold'), 'Build > Equipment lists the wall-hung boiler and the manifold', kinds.join());
  await page.selectOption('[data-eq-kind]', 'diffuser');
  await page.selectOption('[data-eq-f="system"]', 'supply');
  await planClick(0, 0);
  await settled();
  let E = await eqs();
  ok(E.length === 1 && E[0].kind === 'diffuser', 'a diffuser is placed');
  // the flexible duct from its neck
  const neck = E[0].ports.find((p) => p.name === 'neck').at;
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="duct"]');
  const shapes = await page.$$eval('[data-mep-shape] option', (o) => o.map((x) => x.value + ':' + x.textContent.trim()));
  ok(shapes.some((s) => s.startsWith('flex:') && /flex/i.test(s)), 'the duct bar\'s shape list offers Flexible round (choose the type of duct while you draw)', shapes.join());
  await page.selectOption('[data-mep-shape]', 'flex');
  await planClick(neck[0], neck[1]);
  await planClick(neck[0] + 1500, neck[1]);
  await planClick(neck[0] + 1500, neck[1] + 1200);
  await page.keyboard.press('Enter');
  await settled();
  let R = await runs();
  ok(R.length === 1 && R[0].flex === true && R[0].shape === 'round' && R[0].ends[0]?.eq === E[0].guid && R[0].parts >= 3, 'drawn from the neck: a flexible round duct fixed to the diffuser, in several parts (segments and curved pieces)', JSON.stringify(R));
  const rkey = await page.evaluate((id) => window.bimcraftMep.api.kb() + id, await page.evaluate(() => window.bimcraftMep.state.runs[0].parts[0]));
  await page.waitForFunction((k) => window.bimcraftMep.api.host.viewer()?.allKeys?.().has(k), rkey, { timeout: 60000 }).catch(() => {});
  ok(await page.evaluate((k) => window.bimcraftMep.api.host.viewer().allKeys().has(k), rkey), 'the flexible duct is in the 3D view');
  await page.screenshot({ path: path.join(SHOTS, 'sg2460-01-flex.png') });
  // Properties of the run: type shows Flexible round
  const sel = await page.evaluate(() => window.bimcraftMep.state.runs[0].guid);
  ok(!!sel, 'the run exists for Properties');
  // the two families
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="equip"]');
  await page.selectOption('[data-eq-kind]', 'boiler_wall');
  ok(await page.$eval('[data-eq-z]', (x) => /1200|1\.2|3\.9|47/.test(x.value)), 'wall-hung boiler: height starts at 1200 mm (field says ' + await page.$eval('[data-eq-z]', (x) => x.value) + ')');
  await planClick(4000, 0);
  await settled();
  await page.selectOption('[data-eq-kind]', 'manifold');
  await page.selectOption('[data-eq-f="outlets"]', '6');
  await planClick(7000, 0);
  await settled();
  E = await eqs();
  const wb = E.find((e) => e.kind === 'boiler_wall'), mf = E.find((e) => e.kind === 'manifold');
  ok(wb && mf && wb.ports.length === 6 && mf.ports.length === 14, 'both placed: boiler with 6 ports, manifold of 6 outlets with 14 ports', E.map((e) => e.kind + ':' + e.ports.length).join());
  await page.screenshot({ path: path.join(SHOTS, 'sg2460-02-families.png') });
  // a pipe from the boiler flow port to a manifold outlet
  const fp = wb.ports.find((p) => p.name === 'flow').at, mp = mf.ports.find((p) => p.name === 'main-flow').at;
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="pipe"]');
  await planClick(fp[0], fp[1]);
  const took = await page.evaluate(() => ({ sys: window.bimcraftMep.state.pipe.system, end: window.bimcraftMep.state.ends[0] }));
  ok(took.sys === 'hhw' && took.end?.port === 'flow', 'a pipe started on the boiler\'s flow port takes heating water and fixes to it', JSON.stringify(took));
  await planClick(fp[0], fp[1] + 1500);
  await planClick(mp[0], fp[1] + 1500);
  await planClick(mp[0], mp[1]);
  await page.keyboard.press('Enter');
  await settled();
  R = await runs();
  ok(R.length === 2 && R[1].ends[0]?.eq === wb.guid && R[1].ends[1]?.eq === mf.guid, 'the pipe is fixed to the boiler at one end and to the manifold at the other', JSON.stringify(R[1]?.ends));
  ok(await page.$$eval('[data-msched-kind] option', (o) => o.some((x) => x.value === 'mepeq')), 'Schedules offers MEP equipment');
  // Build 3D from a drawing
  await page.click('[data-res-tools] summary');
  await page.click('[data-f2d-open]');
  await page.waitForSelector('[data-f2d-dialog]');
  const recs = { entities: [
    { type: 'insert', x: 0, y: 3000, rot: 0, mep: { role: 'equip', eq: 'radiator', p: { a: 1000, b: 100 }, svc: 'HF', size: '1000x100', uid: 'R1' } },
    { type: 'insert', x: 3000, y: 3000, rot: 0, mep: { role: 'equip', eq: 'boiler_wall', p: { a: 400, b: 300 }, svc: 'HF', size: '400x300', uid: 'B1' } },
    { type: 'insert', x: 1000, y: 5000, rot: 0, mep: { role: 'equip', eq: 'exchanger', p: { a: 600, b: 300 } } },
    { type: 'poly', pts: [[600, 3000], [2800, 3000]], mep: { role: 'cl', r: 'p1', k: 'pipe', mode: 'single', svc: 'HF', size: '3/4"', ends: [{ eq: 'R1', port: 'return' }, { eq: 'B1', port: 'flow' }] } },
    { type: 'poly', pts: [[0, 6000], [2000, 6000]], mep: { role: 'cl', r: 'd1', k: 'duct', mode: 'flex', svc: 'SA', size: 'Ø160', kind: 'flex' } },
  ] };
  await page.setInputFiles('[data-f2d-file]', { name: 'mep.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(recs)) });
  await page.waitForFunction(() => document.querySelector('[data-f2d-count]'), null, { timeout: 20000 });
  const sumText = await page.textContent('[data-f2d-dialog]');
  ok(/2 equipment/.test(sumText) && /2 runs/.test(sumText) && /1 flexible/.test(sumText) && /exchanger/.test(sumText), 'the dialog says what it will place (2 equipment, 2 runs, 1 flexible) and what it leaves out (the heat exchanger)', sumText.replace(/\s+/g, ' ').slice(0, 400));
  const n0 = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  await page.screenshot({ path: path.join(SHOTS, 'sg2460-03-dialog.png') });
  await page.click('[data-f2d-build]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, n0, { timeout: 30000 }).catch(() => {});
  await settled();
  const last = await page.evaluate((n) => { const c = window.bimcraftLive.editor.changes; return { n: c.length - n }; }, n0);
  E = await eqs(); R = await runs();
  ok(last.n === 1 && E.length === 5 && R.length === 4 && R.filter((r) => r.flex).length === 2, 'built in ONE undo step: 5 pieces of equipment and 4 runs in all (2 flexible)', JSON.stringify({ last, eq: E.length, runs: R.length }));
  await page.screenshot({ path: path.join(SHOTS, 'sg2460-04-built.png') });
  await page.keyboard.press('Control+z');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length === n, n0, { timeout: 30000 }).catch(() => {});
  await settled();
  E = await eqs(); R = await runs();
  ok(E.length === 3 && R.length === 2, 'one undo takes the whole drawing away again (3 equipment, 2 runs left)', E.length + ' / ' + R.length);

  const unexpected = problems.filter((p) => !/unsigned|status of 429/.test(p));
  ok(!unexpected.length, 'no console errors', unexpected.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  php('tools/addons-test/admin.php', 'down');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
