#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-export-tidy.mjs — BimCraft's Save as IFC in the lab, headless, with real clicks (0.12: suggestions #1984, #1986, #1987).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-export-tidy.mjs [--shots <dir>] [--keep <saved.ifc>]
 * Mints a session for its own test admin (tools/cadcraft-test/admin.php session bimtidy). Fails on any console error.
 *   1. opens a model written the 0.10 way (export-tidy-test.mjs --raw): a boiler whose Tag is IFCLABEL('B-1'), an orphan shape, rooms under
 *      a 2550 mm ceiling on a 3300 mm level
 *   2. Build › Floor by outline offers Use "Flat roof"; four clicks draw one
 *   3. Save as IFC downloads a file; read back: Tag 'B-1', no PredefinedType repeated from a type, no orphan shape, the flat roof .ROOF.,
 *      space boundaries, the room 2550 mm tall; IfcOpenShell (a venv's, outside checker) reads it and validates it with no error
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k) => (process.argv.indexOf(k) > 0 ? process.argv[process.argv.indexOf(k) + 1] : null);
const SHOTS = arg('--shots'), KEEP = arg('--keep');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const TMP = path.join(REPO, 'tmp/export-tidy-' + process.pid);
fs.mkdirSync(TMP, { recursive: true });
const RAW = path.join(TMP, 'export-check.ifc');
execFileSync('node', [path.join(REPO, 'tools/bimcraft-test/export-tidy-test.mjs'), '--raw', RAW], { stdio: 'ignore', timeout: 120000 });
const rawText = fs.readFileSync(RAW, 'utf8');
ok(/=IFCBOILER\([^;]*IFCLABEL\('B-1'\)/.test(rawText), "the model to open has the 0.10 Tag IFCLABEL('B-1')");

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimtidy'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (!v.dwgStart) { v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); } } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.render'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };

  console.log('== open a model written the 0.10 way');
  await page.setInputFiles('[data-file]', { name: 'export-check.ifc', mimeType: 'application/x-step', buffer: fs.readFileSync(RAW) });
  await waitStatus(/^Opened export-check/, 120000);
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await settled();
  await shot(page, 'tidy-00-opened');
  ok(true, 'opened export-check.ifc in /lab/bimcraft');

  console.log('== Build › Floor by outline, Use: Flat roof (#1987)');
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="drawfloor"]');
  const uses = await page.$$eval('[data-fl-use] option', (os) => os.map((o) => o.value + '=' + o.textContent.trim()));
  ok(uses.includes('roof=Flat roof'), 'the Use list offers Flat roof', uses.join(', '));
  await page.selectOption('[data-fl-use]', 'roof');
  for (const q of [[1000, 1000], [2600, 1000], [2600, 2600], [1000, 2600]]) await planClick(q[0], q[1]);
  await planClick(1000, 1000);
  await settled();
  const floors = await page.evaluate(() => window.bimcraftFloors.state.floors.map((f) => ({ use: f.use, area: Math.round(f.area) })));
  ok(floors.some((f) => f.use === 'roof' && Math.abs(f.area - 2560000) < 1000), 'four clicks drew a 1.6 × 1.6 m flat roof', JSON.stringify(floors));
  await shot(page, 'tidy-01-flat-roof');

  console.log('== Save as IFC (#1984, #1986, #1987)');
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 30000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
  const saved = path.join(TMP, 'saved.ifc');
  await dl.saveAs(saved);
  const txt = fs.readFileSync(saved, 'utf8');
  if (KEEP) fs.copyFileSync(saved, path.resolve(KEEP));
  const lines = txt.split('\n');
  const boiler = lines.find((l) => /=IFCBOILER\(/.test(l)) || '';
  ok(/,'B-1',\$\);$/.test(boiler), "IfcBoiler: Tag 'B-1' (was IFCLABEL('B-1')), PredefinedType left to its IfcBoilerType", boiler.slice(-50));
  const pdsIds = lines.filter((l) => /=IFCPRODUCTDEFINITIONSHAPE\(/.test(l)).map((l) => l.match(/^#(\d+)=/)[1]);
  const orphans = pdsIds.filter((id) => !lines.some((l) => !l.startsWith('#' + id + '=') && new RegExp('#' + id + '[,)]').test(l)));
  ok(pdsIds.length > 10 && orphans.length === 0, 'no IfcProductDefinitionShape without a product (' + pdsIds.length + ' shapes)', orphans.join());
  ok(lines.filter((l) => /=IFCSLAB\([^;]*'Flat roof'[^;]*\.ROOF\.\);/.test(l)).length === 2, 'both flat roofs are IfcSlab "Flat roof" .ROOF.');
  ok(lines.filter((l) => /=IFCRELSPACEBOUNDARY\(/.test(l)).length >= 8, 'IfcRelSpaceBoundary lines written', String(lines.filter((l) => /=IFCRELSPACEBOUNDARY\(/.test(l)).length));
  ok(/IFCQUANTITYLENGTH\('Height',\$,\$,2550\.?,\$\)/.test(txt), 'a room under the 2550 mm ceiling has Height 2550');
  ok(!lines.some((l) => /=IFC(DOOR|WINDOW|WALL|SANITARYTERMINAL)\(.*\.(DOOR|WINDOW|STANDARD|SOLIDWALL|NOTDEFINED)\.\);$/.test(l) && !/=IFC\w+TYPE\(/.test(l)),
    'doors, windows, walls and fixtures leave PredefinedType to their types');
  const py = [path.join(REPO, 'tools/detailcraft-test/venv/bin/python'), path.join(REPO, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
  if (py) {
    const out = execFileSync(py, ['-I', '-c', [
      'import sys, ifcopenshell, ifcopenshell.validate as v',
      'f = ifcopenshell.open(sys.argv[1]); lg = v.json_logger(); v.validate(f, lg, express_rules=True)',
      'bad = 0', 'for e in f:', '    try: e.get_info()', '    except Exception: bad += 1',
      'print(sum(1 for s in lg.statements if str(s.get("level")).upper().endswith("ERROR")), bad)'].join('\n'), saved], { encoding: 'utf8', timeout: 120000 }).trim();
    ok(out === '0 0', 'IfcOpenShell reads every line of the saved file and its validator (schema + rules) finds no error', out);
  } else console.log('  --   no venv with ifcopenshell: skipped');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
