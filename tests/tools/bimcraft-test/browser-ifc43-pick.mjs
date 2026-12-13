#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-ifc43-pick.mjs — IFC43.1 / IFC43.2: the "IFC version" pick beside Save as IFC, in the lab, headless, real clicks. ONE app, one pass.
 *   nice node tools/bimcraft-test/browser-ifc43-pick.mjs [--shots <dir>]
 * Opens the showcase house (IFC4): the pick shows IFC4 + IFC 4.3; picks 4.3, Save as IFC downloads a file whose FILE_SCHEMA is IFC4X3_ADD2;
 * picks IFC4 again and the download is IFC4. Then the Revit IFC2X3 sample (when present): the pick offers IFC2x3, IFC4 and IFC 4.3, and 4.3 saves as 4.3.
 * Each save follows an assistant edit (element_set): Save as IFC must come on from that alone. Fails on any console error.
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const DUPLEX = '/var/www/CADCRAFT/testfiles/samples/Ifc2x3_Duplex_Architecture.ifc';

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimifc43'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', '1'); } catch (e) { /* none */ } });   // folded sections hide Save as IFC (page-tests-folded-panels)
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const openFile = async (file) => {
  await page.setInputFiles('[data-file]', file);
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 1500 }).catch(() => null);
  if (asked) await asked.click();
  await waitStatus(/^Opened /, 180000);
  await page.waitForSelector('[data-ifc-schema]', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => { const d = document.querySelector('[data-save]')?.closest('details'); if (d) d.open = true; });
  await page.waitForSelector('[data-ifc-schema]', { timeout: 15000 });
};
const options = () => page.$$eval('[data-ifc-schema] option', (o) => o.map((x) => x.value + '=' + x.textContent));
// Save as IFC is off until the model has an edit: rename one wall through the page's own scripting bridge (element_set, one undo step)
const editOne = async (file, n) => {
  const guid = (fs.readFileSync(file, 'latin1').match(/IFCWALL(?:STANDARDCASE)?\('([^']+)'/) || [])[1];
  if (!guid) throw new Error('no wall in ' + file);
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'edit'] }));
  const r = await page.evaluate(([g, v]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'element_set', arguments: { guid: g, attribute: 'Name', value: v } } }, 'ifc43-pick', { name: 'IFC43 pick test', version: '1' }), [guid, 'IFC43 pick ' + n]);
  if (r?.error || r?.result?.isError) throw new Error('element_set: ' + JSON.stringify(r).slice(0, 300));
  // the assistant's edit alone must turn Save as IFC on (FX 2026-12-02: the bridge's refresh only re-selected)
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 15000 });
};
const saveAs = async () => {
  const dl = page.waitForEvent('download', { timeout: 120000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  const go = await page.waitForSelector('dialog[data-ifc-schema-dialog][open] button[value="go"], dialog[data-ifc-schema-dialog][open] button[value="keep"]', { timeout: 15000 }).catch(() => null);
  if (go) await go.click();
  const d = await dl;
  const head = fs.readFileSync(await d.path(), 'latin1').slice(0, 2000);
  return { name: d.suggestedFilename(), schema: (head.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/) || [])[1] || '' };
};

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('cc-bim:ifc-schema'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });

  console.log('== IFC4 file (showcase house)');
  await openFile(HOUSE);
  let o = await options();
  ok(o.length === 2 && o.some((x) => x.startsWith('IFC4X3_ADD2=')) && o.some((x) => x.startsWith('IFC4=')), 'the pick beside Save as IFC offers IFC4 and IFC 4.3', o.join(' | '));
  ok(await page.$eval('[data-ifc-schema]', (s) => s.previousElementSibling?.matches('[data-save]')), 'the pick sits right after Save as IFC');
  await page.selectOption('[data-ifc-schema]', 'IFC4X3_ADD2');
  await shot(page, 'ifc43-01-pick');
  await editOne(HOUSE, 1);
  let r = await saveAs();
  ok(r.schema === 'IFC4X3_ADD2', 'IFC 4.3 picked: Save as IFC writes FILE_SCHEMA IFC4X3_ADD2', r.name + ' ' + r.schema);
  await page.selectOption('[data-ifc-schema]', 'IFC4');
  await editOne(HOUSE, 2);
  r = await saveAs();
  ok(r.schema === 'IFC4', 'IFC4 picked: Save as IFC writes FILE_SCHEMA IFC4', r.name + ' ' + r.schema);

  if (fs.existsSync(DUPLEX)) {
    console.log('== IFC2X3 file (Revit duplex)');
    await openFile(DUPLEX);
    o = await options();
    ok(o.length === 3 && ['IFC2X3=', 'IFC4=', 'IFC4X3_ADD2='].every((k) => o.some((x) => x.startsWith(k))), 'a 2x3 file offers IFC2x3, IFC4 and IFC 4.3', o.join(' | '));
    await page.selectOption('[data-ifc-schema]', 'IFC4X3_ADD2');
    await editOne(DUPLEX, 3);
    r = await saveAs();
    ok(r.schema === 'IFC4X3_ADD2', 'the 2x3 file saved as IFC 4.3', r.name + ' ' + r.schema);
    await shot(page, 'ifc43-02-2x3');
  } else console.log('  (no Revit 2x3 sample: skipped)');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'ifc43-error').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' / '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
