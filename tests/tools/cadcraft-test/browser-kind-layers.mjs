#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-kind-layers.mjs — "A layer for each kind of new object" (MW.71) in the lab, headless: Settings › Drawing › Layer by kind
 * typed with the real fields, a line, a dimension, a hatch, a viewport in a layout and a revision cloud on the layers set, the
 * current layer unchanged, a copy keeps its layer, back to Current layer, undo, saved as DWG and DXF and opened again (the table
 * is kept and a dimension still goes to its layer), a drawing with no table. Tables are covered by the Node test only.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-kind-layers.mjs [--shots <dir>]
 * Run as root (test admin via tools/cadcraft-test/admin.php up|down).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-kind-layers');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const typeCmd = async (s) => { await page.focus('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(120); };
const ents = (type) => page.evaluate((type) => window.cadcraft.doc.all().filter((e) => e.type === type).map((e) => e.layer), type);
const cur = () => page.evaluate(() => window.cadcraft.doc.current.layer);
const hasLayer = (n) => page.evaluate((n) => window.cadcraft.doc.layers.has(n), n);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const setRow = async (kind, name, noPrint = false) => {
  await page.fill('#ccKL_' + kind, name);
  await page.dispatchEvent('#ccKL_' + kind, 'change');
  if (noPrint) await page.check('#ccKLnp_' + kind);
  await page.waitForTimeout(80);
};

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  ok(await cur() === '0', 'a new drawing, current layer 0');

  console.log('\n== 6. no table: everything on the current layer');
  await typeCmd('L'); await typeCmd('0,0'); await typeCmd('10,0'); await typeCmd('');
  await typeCmd('DIMALIGNED'); await typeCmd('0,0'); await typeCmd('10,0'); await typeCmd('5,5');
  ok((await ents('dim')).join() === '0' && (await ents('line')).join() === '0', 'no table: a line and a dimension are on 0');

  console.log('\n== 1. Settings › Drawing › Layer by kind (typed names)');
  await page.click('[data-settings-open] >> visible=true');
  await page.waitForSelector('dialog[data-app-settings][open]');
  const tab = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab) await tab.click();
  await page.waitForSelector('#ccKL_dimension', { state: 'attached' });
  const nav = await page.$('dialog[data-app-settings] .shell-sec-nav button:text-is("Layer by kind") >> visible=true'); if (nav) await nav.click();
  await page.waitForSelector('#ccKL_dimension', { state: 'visible' });
  ok(await page.inputValue('#ccKL_dimension') === '' && await page.getAttribute('#ccKL_dimension', 'placeholder') === 'Current layer', 'every row starts on Current layer');
  await shot('01-settings');
  await setRow('dimension', 'A-DIMS'); await setRow('hatch', 'A-HATCH'); await setRow('viewport', 'VP-NOPRINT', true); await setRow('cloud', 'A-CLOUD');
  console.log('  table: ' + await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.kindLayers)));
  ok(!(await hasLayer('A-DIMS')), 'the typed layer does not exist yet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  console.log('\n== 2. line, dimension, hatch');
  await typeCmd('L'); await typeCmd('0,20'); await typeCmd('10,20'); await typeCmd('');
  ok((await ents('line')).pop() === '0', 'a line is on 0');
  const nDim = (await ents('dim')).length;
  await typeCmd('DIMALIGNED'); await typeCmd('0,0'); await typeCmd('20,0'); await typeCmd('5,5');
  ok((await ents('dim')).length === nDim + 1 && (await ents('dim')).pop() === 'A-DIMS' && await hasLayer('A-DIMS') && await cur() === '0', 'a dimension is on A-DIMS, the layer now exists, current layer is still 0');
  await typeCmd('REC'); await typeCmd('50,0'); await typeCmd('60,10');
  await typeCmd('H'); await typeCmd('55,5'); await typeCmd('');
  ok((await ents('hatch')).pop() === 'A-HATCH', 'a hatch of a closed shape is on A-HATCH', (await ents('hatch')).join());
  await shot('02-drawn');

  console.log('\n== 3. a viewport in a layout, a revision cloud');
  await typeCmd('RC'); await typeCmd('A'); await typeCmd('5'); await typeCmd('0,40'); await typeCmd('20,50');
  ok((await ents('poly')).pop() === 'A-CLOUD', 'a revision cloud is on A-CLOUD', (await ents('poly')).join());
  await page.evaluate(() => window.cadcraft.doc.change('t', () => window.cadcraft.doc.setMeta({ kindLayers: { ...window.cadcraft.doc.meta.kindLayers } })));
  await page.click('[data-cmd="LAYOUT"] >> visible=true', { force: true }); await page.waitForTimeout(800);
  const inSheet = await page.evaluate(() => !!window.cadcraft.doc.layout);
  ok(inSheet, 'a layout is open');
  await typeCmd('MVIEW'); await typeCmd('20,20'); await typeCmd('120,100');
  const vp = await page.evaluate(() => { const d = window.cadcraft.doc; return { n: d.layout ? d.layout.entities && [...d.layout.entities.values()].filter((e) => e.type === 'viewport').map((e) => e.layer) : null, plot: d.layers.get('VP-NOPRINT')?.plot }; });
  ok(vp.n && vp.n[vp.n.length - 1] === 'VP-NOPRINT' && vp.plot === false, 'a viewport is on the layer that does not print', JSON.stringify(vp));
  await shot('03-layout');
  await page.evaluate(() => window.cadcraft.doc.setSpace(null));

  console.log('\n== 4. copy keeps the layer; back to Current layer');
  const idD = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'dim' && e.layer === 'A-DIMS').pop().id);
  await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), idD);
  await typeCmd('CO'); await typeCmd('0,0'); await typeCmd('0,100'); await typeCmd('');
  const dl = await ents('dim');
  ok(dl.filter((l) => l === 'A-DIMS').length === 2 && dl.filter((l) => l === '0').length === 1, 'the copy of the dimension is on A-DIMS (kept, not re-ruled)', dl.join());
  await page.click('[data-settings-open] >> visible=true');
  await page.waitForSelector('dialog[data-app-settings][open]');
  const tab2 = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab2) await tab2.click();
  const nav2 = await page.$('dialog[data-app-settings] .shell-sec-nav button:text-is("Drawing") >> visible=true'); if (nav2) await nav2.click();
  await page.waitForSelector('#ccKL_dimension', { state: 'visible' });
  await setRow('dimension', '');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await typeCmd('DIMALIGNED'); await typeCmd('0,0'); await typeCmd('30,0'); await typeCmd('5,5');
  ok((await ents('dim')).pop() === '0' && !(await page.evaluate(() => window.cadcraft.doc.meta.kindLayers?.dimension)), 'Dimensions back to Current layer: the next dimension is on 0');

  console.log('\n== 7. undo');
  await page.evaluate(() => window.cadcraft.doc.change('t', () => window.cadcraft.doc.setMeta({ kindLayers: { dimension: { layer: 'A-D2' } } })));
  const n1 = (await ents('dim')).length;
  await typeCmd('DIMALIGNED'); await typeCmd('0,0'); await typeCmd('40,0'); await typeCmd('5,5');
  await page.evaluate(() => window.cadcraft.doc.undo());
  ok((await ents('dim')).length === n1 && await hasLayer('A-D2'), 'undo removes the dimension; the layer made for it stays (chosen)');
  await page.evaluate(() => window.cadcraft.doc.change('t', () => window.cadcraft.doc.setMeta({ kindLayers: { dimension: { layer: 'A-DIMS', color: 3 }, viewport: { layer: 'VP-NOPRINT', plot: false } } })));

  console.log('\n== 5. save as DWG and as DXF, open again, step 2 still works');
  for (const fmt of ['DWG', 'DXF']) {
    const back = await page.evaluate(async (fmt) => {
      const D = await import('/assets/apps/cadcraft/dev/doc.js');
      let imported;
      if (fmt === 'DWG') {
        const S = await import('/assets/apps/cadcraft/dev/dwg-save.js'), R = await import('/assets/apps/cadcraft/dev/dwg/read.js'), I = await import('/assets/apps/cadcraft/dev/dwg-import.js');
        imported = I.importDwg(R.readDwg(S.saveDwg(window.cadcraft.doc, { version: '2018' }).bytes), { versionTag: 'AC1032' });
      } else {
        const X = await import('/assets/apps/cadcraft/dev/dxf.js'), X2 = await import('/assets/apps/cadcraft/dev/dxf2000.js');
        imported = X.readDxf(X2.writeDxf2000(window.cadcraft.doc).text);
      }
      const d = window.cadcraft.doc;
      d.load(imported);
      return JSON.stringify(d.meta.kindLayers);
    }, fmt);
    ok(back === '{"dimension":{"layer":"A-DIMS","color":3},"viewport":{"layer":"VP-NOPRINT","plot":false}}', fmt + ': the table is as set after reopening', back);
    const before = (await ents('dim')).length;
    await page.evaluate(() => window.cadcraft.doc.layers.delete('A-DIMS'));
    await typeCmd('DIMALIGNED'); await typeCmd('0,0'); await typeCmd('20,0'); await typeCmd('5,5');
    const lay = await page.evaluate(() => window.cadcraft.doc.layers.get('A-DIMS'));
    ok((await ents('dim')).length === before + 1 && (await ents('dim')).pop() === 'A-DIMS' && lay && lay.color === 3, fmt + ': a new dimension goes on A-DIMS (made again with its colour)');
  }
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  console.log('  problems: ' + problems.join(' | ').slice(0, 800));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
