#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheetviews.mjs — MW.338 in the lab, headless: sheet views of a set, Place label, Place callout, Refresh (renumber, delete),
 * and one page setup for the whole set's PDF. The fixture is built here from CadCraft's own modules and copied into the browser's
 * private file system; window.showDirectoryPicker hands it to the panel (as browser-sheetset.mjs does).
 *   node tools/cadcraft-test/browser-sheetviews.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-sheetviews');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const APP = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(path.join(APP, f));
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js'), { saveDwg } = await load('dwg-save.js'), PSU = await load('pagesetup.js');

/** a.dwg: sheet "A-101 Plan" (A1) with one viewport at 1:50 on the model; b.dwg: sheet "A-102 Other" (A1); t.dwg: the template with two page setups. */
function drawing(layoutName) {
  const d = new Doc();
  d.meta.units = 'millimeters';
  d.change('m', () => { d.add({ type: 'circle', layer: '0', x: 0, y: 0, r: 1000 }); d.add({ type: 'line', layer: '0', x1: -1500, y1: 0, x2: 1500, y2: 0 }); });
  d.layouts = [{ name: layoutName, paper: { w: 841, h: 594, unit: 'mm', x0: 0, y0: 0, key: 'iso-a1' }, entities: new Map() }];
  d.change('vp', () => d.add({ type: 'viewport', layer: '0', color: null, x: 420, y: 300, w: 400, h: 300, cx: 0, cy: 0, s: 0.02 }, d.layouts[0].entities));
  return d;
}
const b64 = (d) => Buffer.from(saveDwg(d, { version: '2018' }).bytes).toString('base64');
const tpl = drawing('A3 template');
tpl.change('ps', () => tpl.setMeta({ pageSetups: PSU.cleanPageSetups({ setups: [{ name: 'A3 sheet', paper: 'iso-a3', orient: 'landscape', area: 'layout', center: true }, { name: 'A4 portrait', paper: 'iso-a4', orient: 'portrait', area: 'layout' }] }) }));
const setFile = { format: 'cadcraft-sheetset', version: 1, name: 'Views set', properties: {}, layoutNames: 'keep', template: { file: 't.dwg', layout: 'A3 template' },
  sheets: [{ id: 'a1', file: 'a.dwg', layout: 'A-101 Plan', number: 'A-101', title: 'Plan' }, { id: 'b1', file: 'b.dwg', layout: 'A-102 Other', number: 'A-102', title: 'Other' }], subsets: [] };
const files = { 'Views.ccsheets': Buffer.from(JSON.stringify(setFile)).toString('base64'), 'a.dwg': b64(drawing('A-101 Plan')), 'b.dwg': b64(drawing('A-102 Other')), 't.dwg': b64(tpl) };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1600 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const log = () => page.textContent('[data-history]').catch(() => '');
const menu = async (key) => { await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="' + key + '"]'); };
const dlg = 'dialog.cc-ss-dialog[open]';
const setState = () => page.evaluate(() => JSON.parse(JSON.stringify(window.cadcraft.host.sheetSet.state.set)));
/** the drawing on screen, written into the browser's folder as the person's Save would */
const saveOpen = (name) => page.evaluate(async (name) => {
  const { saveDwg } = await import('/assets/apps/cadcraft/dev/dwg-save.js');
  const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('Views');
  const w = await (await top.getFileHandle(name, { create: true })).createWritable();
  await w.write(saveDwg(window.cadcraft.doc, { version: '2018' }).bytes); await w.close();
}, name);
const inserts = () => page.evaluate(() => { const d = window.cadcraft.doc; return d.layouts.flatMap((l) => [...l.entities.values()].filter((e) => e.type === 'insert').map((e) => ({ sheet: l.name, block: e.block, attrs: e.attrs, y: e.y }))); });
const fileHash = (name) => page.evaluate(async (name) => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('Views'); const b = await (await (await top.getFileHandle(name)).getFile()).arrayBuffer(); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16); }, name);

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet);
  for (const name of ['No thanks', "Don't show this again"]) { const b = page.getByText(name, { exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.keyboard.press('Escape');
  if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Views', { recursive: true }); } catch { /* first run */ }
    const top = await root.getDirectoryHandle('Views', { create: true });
    for (const [p, b] of Object.entries(files)) { const w = await (await top.getFileHandle(p, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); await w.close(); }
    window.showDirectoryPicker = async () => top;
  }, files);
  const menuItems = await page.evaluate(() => [...document.querySelectorAll('[data-sheetset-menu] [data-ss]')].map((b) => b.dataset.ss));
  ok(['views', 'viewblocks', 'placelabel', 'placecallout', 'refreshviews', 'pageset'].every((k) => menuItems.includes(k)), 'the Sheet Set menu has the six new items');
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);

  console.log('\n== 1. the starter blocks');
  await menu('viewblocks');
  await page.waitForSelector(dlg);
  ok((await page.inputValue(dlg + ' [data-key="label"]')) === 'CC_VIEWLABEL' && (await page.inputValue(dlg + ' [data-key="callouts"]')).includes('CC_CALLOUT_ARROW'), 'the dialog offers the starter label and the two starter callouts');
  await page.screenshot({ path: path.join(SHOTS, '01-blocks.png') });
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(300);
  ok((await setState()).viewBlocks?.label?.name === 'CC_VIEWLABEL' && (await setState()).viewBlocks.callouts.length === 2, 'chosen and kept with the set');

  console.log('\n== 2. number a view on A-101: the label goes under the viewport');
  await page.click('[data-sheetset-tree] [data-id="a1"]');
  await menu('views');
  await page.waitForSelector(dlg);
  await page.click(dlg + ' [data-key="ok"]');   // the first (new) viewport
  await page.waitForSelector(dlg + ' [data-key="number"]');
  await page.fill(dlg + ' [data-key="number"]', '3');
  await page.fill(dlg + ' [data-key="title"]', 'Stair detail');
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(800);
  const ins1 = await inserts();
  const lab = ins1.find((x) => x.block === 'CC_VIEWLABEL');
  ok(lab && lab.attrs.VIEWNUMBER === '3' && lab.attrs.VIEWTITLE === 'Stair detail' && lab.attrs.VIEWSCALE === '1:50' && lab.sheet === 'A-101 Plan', 'the label reads 3, Stair detail, 1:50', JSON.stringify(ins1));
  ok(lab && lab.y < 300 - 150, 'it sits under the viewport');
  await page.screenshot({ path: path.join(SHOTS, '02-label.png') });
  await saveOpen('a.dwg');

  console.log('\n== 3. a callout in the other sheet\'s drawing');
  await page.dblclick('[data-sheetset-tree] [data-id="b1"]');
  await page.waitForFunction(() => window.cadcraft.doc.layout?.name === 'A-102 Other', null, { timeout: 15000 });
  await menu('placecallout');
  await page.waitForSelector(dlg);
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(500);
  const call = (await inserts()).find((x) => x.block === 'CC_CALLOUT');
  ok(call && call.attrs.VIEWNUMBER === '3' && call.attrs.SHEETNUMBER === 'A-101', 'the callout reads 3 over A-101', JSON.stringify(call));
  await page.screenshot({ path: path.join(SHOTS, '03-callout.png') });
  await saveOpen('b.dwg');

  console.log('\n== 4. renumber the sheet to A-201, Refresh');
  await page.click('[data-sheetset-tree] [data-id="a1"]');
  await page.keyboard.press('F2');
  await page.waitForSelector(dlg);
  await page.fill(dlg + ' [data-key="number"]', 'A-201');
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(300);
  await menu('refreshviews');
  await page.waitForTimeout(1500);
  const call2 = (await inserts()).find((x) => x.block === 'CC_CALLOUT');
  ok(call2 && call2.attrs.SHEETNUMBER === 'A-201' && call2.attrs.VIEWNUMBER === '3', 'the callout now reads 3 over A-201', JSON.stringify(call2));
  ok(/0 labels and 1 callouts updated/.test(await log()), 'the report says 0 labels and 1 callouts updated', (await log()).slice(-300));
  await page.screenshot({ path: path.join(SHOTS, '04-refresh.png') });

  console.log('\n== 5. delete the view, Refresh');
  await page.click('[data-sheetset-tree] [data-id="a1"]');
  await menu('views');
  await page.waitForSelector(dlg);
  await page.click(dlg + ' [data-key="ok"]');   // the existing view is listed first
  await page.waitForSelector(dlg + ' [data-key="remove"]');
  await page.selectOption(dlg + ' [data-key="remove"]', 'yes');
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(300);
  await menu('refreshviews');
  await page.waitForTimeout(1500);
  // the Views dialog opened A-101's drawing; the other sheet's file was refreshed through the set's file access: open it to see
  await page.dblclick('[data-sheetset-tree] [data-id="b1"]');
  await page.waitForFunction(() => window.cadcraft.doc.layout?.name === 'A-102 Other', null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const call3 = (await inserts()).find((x) => x.block === 'CC_CALLOUT');
  ok(call3 && call3.attrs.VIEWNUMBER === '####', 'the callout shows ####', JSON.stringify(call3));
  ok(/Broken: a callout or label of block CC_CALLOUT/.test(await log()), 'it is listed as broken');
  await page.screenshot({ path: path.join(SHOTS, '05-broken.png') });

  console.log('\n== 6. publish the set with one page setup (A3)');
  const before = [await fileHash('a.dwg'), await fileHash('b.dwg')];
  await menu('pageset');
  await page.waitForSelector(dlg);
  const opts = await page.$$eval(dlg + ' input[type=radio]', (r) => r.map((x) => x.value));
  ok(opts.includes('A3 sheet') && opts.includes('A4 portrait'), 'the template\'s named page setups are listed', JSON.stringify(opts));
  await page.check(dlg + ' input[value="A3 sheet"]');
  await page.click(dlg + ' [data-key="ok"]');
  await page.waitForTimeout(300);
  ok((await setState()).pageSetup?.name === 'A3 sheet', 'the choice is kept with the set');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), menu('publish')]);
  const pdf = fs.readFileSync(await dl.path());
  const boxes = [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Math.round(+m[1] / 72 * 25.4), Math.round(+m[2] / 72 * 25.4)]);
  ok(boxes.length === 2 && boxes.every(([w, h]) => w === 420 && h === 297), 'both pages come out A3 landscape (420 x 297)', JSON.stringify(boxes));
  ok(JSON.stringify(before) === JSON.stringify([await fileHash('a.dwg'), await fileHash('b.dwg')]), 'the sheets\' files are unchanged by the plot');
  ok(!(await page.evaluate(() => window.cadcraft.doc.layouts.some((l) => l.pageSetup))), 'no sheet got a page setup');
  fs.writeFileSync(path.join(SHOTS, 'set.pdf'), pdf);
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} catch (err) {
  fail++; console.log('  FAIL ' + (err.stack || err));
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
  console.log((await log()).slice(-600));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down'], { stdio: 'ignore' }); } catch { /* */ }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
