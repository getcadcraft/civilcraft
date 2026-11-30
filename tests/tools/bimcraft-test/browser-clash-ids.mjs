#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-clash-ids.mjs — clash_check and ids_check (0.12 AC.22, lane bim-checks) in the lab: headless, the tools through window.bimcraftControl.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-clash-ids.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session sxtags), so the shared admin-login
 * throttle is never touched. Fails on any console error. Opens the showcase house (fixtures/showcase/bimcraft-house.ifc).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-clash.ifc');
const IDS_FILE = path.join(os.tmpdir(), 'clash-ids-test.ids');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimclashids'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };

const IDS_TEXT = `<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <info><title>Browser IDS</title><version>1</version></info>
  <specifications>
    <specification name="Walls have a name" ifcVersion="IFC4 IFC2X3 IFC4X3_ADD2" identifier="W-NAME">
      <applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability>
      <requirements><attribute><name><simpleValue>Name</simpleValue></name></attribute></requirements>
    </specification>
    <specification name="Walls carry a zone" ifcVersion="IFC4 IFC2X3 IFC4X3_ADD2" identifier="W-ZONE">
      <applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability>
      <requirements><property dataType="IFCLABEL"><propertySet><simpleValue>Nothing_Set</simpleValue></propertySet><baseName><simpleValue>Zone</simpleValue></baseName></property></requirements>
    </specification>
  </specifications>
</ids>`;
fs.writeFileSync(IDS_FILE, IDS_TEXT);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /, 90000);
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read'] }));
  const rpc = (method, params, id = 1) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'clash-session', { name: 'Test assistant', version: '1' }), [method, params, id]);
  const call = (name, args) => rpc('tools.call', { name, arguments: args });
  const names = ((await rpc('tools.list', {})).result?.tools || []).map((x) => x.name);
  ok(names.includes('clash_check') && names.includes('ids_check'), 'both tools are listed to an assistant');

  console.log('== clash_check');
  let t0 = Date.now();
  let r = await call('clash_check', { a: 'cls:IfcWall', b: 'all' });
  const v = r.result?.structuredContent;
  console.log('   ' + (Date.now() - t0) + ' ms, ' + JSON.stringify({ total: v?.total, byPair: v?.byPair, ms: v?.ms }));
  ok(!r.result?.isError && v?.total === 140 && v.truncated === false && v.byPair.length === 5, 'walls against everything in the showcase clash file: 140 clashes in 5 kinds of pair', JSON.stringify(r).slice(0, 300));
  ok(v?.clashes?.[0]?.a?.guid && v.clashes[0].a.name && v.clashes[0].pointMm?.length === 3, 'a row names both elements and gives a point');
  // the panel's own button gives the same clashes
  const panel = await page.evaluate(async () => { window.bimcraftClash.set('cls:IfcWall', 'all', 0.01, true); await window.bimcraftClash.run(); for (let i = 0; i < 200 && !window.bimcraftClash.results(); i++) await new Promise((r) => setTimeout(r, 100)); return window.bimcraftClash.results()?.length ?? -1; });
  ok(panel === v?.total, 'the Clash panel finds the same number (' + panel + ')');
  const before = await page.evaluate(() => window.bimcraftClash.results().length);
  await call('clash_check', { a: 'cls:IfcWall', b: 'cls:IfcSlab', toleranceMm: 50 });
  ok(await page.evaluate(() => window.bimcraftClash.results().length) === before, 'the tool leaves the panel\'s last result alone');
  r = await call('clash_check', { a: 'set:none', b: 'all' });
  ok(r.result?.isError && /Use one of/.test(r.result.content?.[0]?.text || ''), 'an unknown set is refused with the list');

  console.log('== ids_check');
  r = await call('ids_check', {});
  ok(r.result?.isError && /No IDS is loaded/.test(r.result.content?.[0]?.text || ''), 'no IDS loaded: says so');
  r = await call('ids_check', { idsText: IDS_TEXT });
  const w = r.result?.structuredContent;
  console.log('   ' + JSON.stringify({ specs: w?.specifications, passed: w?.passed, failed: w?.failed, total: w?.total, ms: w?.ms }));
  ok(!r.result?.isError && w?.specifications === 2 && w.passed === 1 && w.failed === 1 && w.total > 0 && w.failures[0].class === 'IfcWall', 'IDS text passed: one pass, one fail, failing walls listed', JSON.stringify(r).slice(0, 300));
  await page.evaluate(() => { document.querySelector('[data-ids-open]')?.click?.(); });
  await page.setInputFiles('[data-ids-input]', IDS_FILE).catch(() => {});
  await page.waitForFunction(() => window.bimcraftIds?.session?.state?.record, null, { timeout: 30000 }).catch(() => {});
  r = await call('ids_check', {});
  const w2 = r.result?.structuredContent;
  ok(w2?.source === 'loaded' && w2.failed === 1 && w2.total === w?.total, 'the IDS loaded in the dialog is checked the same way', JSON.stringify(r).slice(0, 300));
  await shot(page, 'clash-ids');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 600)); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
fs.rmSync(IDS_FILE, { force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
