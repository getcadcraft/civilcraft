#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheetset.mjs — the Sheet Set panel in the lab (0.4 part 2, track Z), headless, on the public fixture
 * (tools/cadcraft-test/fixtures/sheetset, made by make-sheetset.mjs): open the set, the tree with its subsets, double-click
 * opens a drawing at its sheet, rename (F2), drag a sheet into another subset, renumber, set fields, publish (a 6-page PDF
 * with bookmarks), update the drawings (tabs renamed and title blocks filled in the files), a new sheet from a template,
 * undo, the SHEETSET command; both themes; no console errors.
 *
 *   node tools/cadcraft-test/browser-sheetset.mjs [--shots <dir>]
 *
 * The folder: the fixture is copied into the browser's own private file system (navigator.storage.getDirectory()), and
 * window.showDirectoryPicker is replaced to hand that folder to the panel, so the real File System Access reading and
 * writing runs. Run as root (test admin cctest+cadcraft@projectz.xyz via tools/cadcraft-test/admin.php up|down).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const FX = path.join(REPO, 'tools/cadcraft-test/fixtures/sheetset');
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-sheetset');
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 2000 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const log = () => page.textContent('[data-history]').catch(() => '');
const menu = async (key) => { await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="' + key + '"]'); };
const tree = () => page.evaluate(() => [...document.querySelectorAll('[data-sheetset-tree] [role=treeitem]')].map((li) => [li.dataset.kind, li.querySelector('.cc-ss-label').textContent, li.getAttribute('aria-level')]));
const state = () => page.evaluate(() => { const s = window.cadcraft.host.sheetSet.state; return { set: s.set && JSON.parse(JSON.stringify(s.set)), writable: s.writable, file: s.setFile }; });
const opfs = (p) => page.evaluate(async (p) => {   // a file from the browser's folder, as text (or the layouts of a drawing)
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic');
  const parts = p.split('/');
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  return await (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).text();
}, p);

/** MW.72: one drawing with two A3 sheets, each with a title block of CHECKEDBY (CHECKED_BY on the second), DRAWNBY, REVISION
 *  and DATE attributes, and a set listing both sheets. Drawn here by CadCraft's own modules; the shared fixture has no such tags. */
async function titleBlockFixture() {
  const APP = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
  const load = (f) => import(path.join(APP, f));
  (await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const { Doc } = await load('doc.js'), { attdef } = await load('attrs.js'), { saveDwg } = await load('dwg-save.js');
  const d = new Doc();
  d.meta.units = 'millimeters';
  const held = { DRAWNBY: 'JK', REVISION: 'A', DATE: '2026-11-01' };
  const block = (name, checkedTag) => d.defineBlock({
    name, base: { x: 0, y: 0 },
    entities: [{ type: 'poly', layer: '0', color: 0, closed: true, pts: [{ x: 0, y: 0, b: 0 }, { x: 180, y: 0, b: 0 }, { x: 180, y: 40, b: 0 }, { x: 0, y: 40, b: 0 }] }],
    attdefs: [checkedTag, 'DRAWNBY', 'REVISION', 'DATE'].map((tag, i) => attdef({ x: 5 + (i % 2) * 90, y: i < 2 ? 24 : 6, h: 8 }, { tag, prompt: tag, def: '' })),
  });
  d.change('fixture', () => { block('TB_A', 'CHECKEDBY'); block('TB_B', 'CHECKED_BY'); d.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 100 }); });
  d.layouts = [['Ground', 'TB_A', 'CHECKEDBY'], ['First', 'TB_B', 'CHECKED_BY']].map(([name, blk, tag], i) => ({
    name, paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0, key: 'iso-a3' },
    entities: new Map([['t' + i, { id: 't' + i, type: 'insert', layer: '0', color: null, block: blk, x: 230, y: 10, sx: 1, sy: 1, rot: 0, attrs: { [tag]: 'AB', ...held } }]]),
  }));
  const sheet = (id, layout, number) => ({ id, file: 'Checked.dwg', layout, number, title: layout + ' floor', properties: { CHECKEDBY: 'AB', ...held } });
  const set = { format: 'cadcraft-sheetset', version: 1, name: 'Checked set', properties: {}, layoutNames: 'keep', sheets: [sheet('k1', 'Ground', 'T-1'), sheet('k2', 'First', 'T-2')], subsets: [] };
  return { 'Checked.ccsheets': Buffer.from(JSON.stringify(set)).toString('base64'), 'Checked.dwg': Buffer.from(saveDwg(d, { version: '2018' }).bytes).toString('base64') };
}

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet);
  for (const name of ['No thanks', "Don't show this again"]) { const b = page.getByText(name, { exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }   // the welcome box and the tour offer (the shell's, not the panel's)
  await page.keyboard.press('Escape');
  if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');   // the shell keeps panel sections folded until opened

  console.log('\n== the folder: the fixture in the browser\'s own file system');
  const files = {};
  const walk = (dir, pre = '') => { for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n); if (fs.statSync(f).isDirectory()) walk(f, pre + n + '/'); else files[pre + n] = fs.readFileSync(f).toString('base64'); } };
  walk(FX);
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Clinic', { recursive: true }); } catch { /* first run */ }
    const top = await root.getDirectoryHandle('Clinic', { create: true });
    for (const [p, b64] of Object.entries(files)) {
      let d = top;
      const parts = p.split('/');
      for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true });
      const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
    window.showDirectoryPicker = async () => top;   // the "folder the person picks"
  }, files);
  ok(true, 'fixture copied: ' + Object.keys(files).length + ' files');

  console.log('\n== open the set');
  ok(await page.isVisible('[data-sheetset-sec]') && await page.isVisible('[data-sheetset-empty]'), 'the left panel has a Sheet set section, empty at first');
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  const t0 = await tree();
  ok(t0.length === 11 && t0[0][1] === 'Riverside Clinic' && t0.filter((x) => x[0] === 'sheet').length === 6 && t0.some((x) => x[0] === 'subset' && x[1] === 'Plans' && x[2] === '3'), 'the tree: the set, Architectural › Plans / Details, Structural, six sheets', JSON.stringify(t0));
  ok(/Opened the sheet set Riverside Clinic: 6 sheets/.test(await log()), 'the history says what opened');
  await page.screenshot({ path: path.join(SHOTS, '01-set-paper.png') });

  console.log('\n== double-click opens a drawing at its sheet');
  await page.dblclick('[data-sheetset-tree] [data-id="c1"]');
  await page.waitForFunction(() => window.cadcraft.doc.layout?.name === 'Ceiling 1', null, { timeout: 15000 });
  ok(await page.evaluate(() => window.cadcraft.doc.meta.name === 'Level 1' && window.cadcraft.doc.layouts.length === 2), 'A-201 opens Level 1.dwg on its sheet "Ceiling 1"');

  console.log('\n== rename (F2), drag into another subset, renumber, set fields');
  await page.click('[data-sheetset-tree] [data-id="p1"]');
  await page.keyboard.press('F2');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="title"]', 'Ground floor plan');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForTimeout(300);
  const saved1 = JSON.parse(await opfs('Clinic.ccsheets'));
  ok(saved1.subsets[0].subsets[0].sheets[0].title === 'Ground floor plan', 'F2 renames the sheet, and the set file in the folder is saved at once');
  const drag = async (from, to) => { await page.dragAndDrop('[data-sheetset-tree] [data-id="' + from + '"]', '[data-sheetset-tree] [data-id="' + to + '"] > .cc-ss-label'); await page.waitForTimeout(250); };
  await drag('rf', 'str');
  let st = await state();
  ok(st.set.subsets[1].sheets.some((s) => s.id === 'rf') && !st.set.subsets[0].subsets[0].sheets.some((s) => s.id === 'rf'), 'dragging "Roof" onto Structural moves it there');
  await page.click('[data-sheetset-tree] [data-id="rf"]');
  await page.keyboard.press('Alt+ArrowUp');
  await page.waitForTimeout(200);
  st = await state();
  ok(st.set.subsets[1].sheets[0].id === 'rf', 'Alt+↑ moves it up within its subset');
  await menu('undo'); await menu('undo');
  await page.waitForTimeout(200);
  st = await state();
  ok(st.set.subsets[0].subsets[0].sheets.some((s) => s.id === 'rf'), 'Undo set change (twice) puts it back');
  await menu('renumber');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.selectOption('dialog.cc-ss-dialog [data-key="which"]', 'all');
  await page.fill('dialog.cc-ss-dialog [data-key="prefix"]', 'B-');
  await page.fill('dialog.cc-ss-dialog [data-key="start"]', '1');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForTimeout(200);
  st = await state();
  const nums = [...st.set.subsets[0].subsets[0].sheets, ...st.set.subsets[0].subsets[1].sheets, ...st.set.subsets[1].sheets].map((s) => s.number);
  ok(nums.join() === 'B-1,B-2,B-3,B-4,B-5,B-6', 'Renumber sheets: B-1 … B-6 in set order', nums.join());
  await menu('props');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="PROJECTNUMBER"]', '2026-099');
  await page.fill('dialog.cc-ss-dialog [data-key="custom"]', 'CLIENT = Example Health Co.\nPHASE = Permit');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForTimeout(200);
  st = await state();
  ok(st.set.properties.PROJECTNUMBER === '2026-099' && st.set.properties.PHASE === 'Permit', 'Set fields: project number and your own fields', JSON.stringify(st.set.properties));

  console.log('\n== publish the set');
  await page.click('[data-sheetset-tree] [data-id="set"] > .cc-ss-label');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), menu('publish')]);
  const pdf = path.join(os.tmpdir(), 'cc-sheetset-' + process.pid + '.pdf');
  fs.writeFileSync(pdf, fs.readFileSync(await dl.path()));
  let pages = '';
  try { pages = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }); } catch { pages = ''; }
  const text = (() => { try { return execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }); } catch { return ''; } })();
  ok(dl.suggestedFilename() === 'Riverside Clinic.pdf' && /Pages:\s+6/.test(pages) && /B-1/.test(text.split('\f')[0]) && /Ground floor plan/.test(text.split('\f')[0]) && /2026-099/.test(text.split('\f')[4]),
    'Publish downloads Riverside Clinic.pdf: 6 pages, title blocks from the set (B-1 Ground floor plan; 2026-099 in the alias block)', dl.suggestedFilename() + ' ' + (pages.match(/Pages:\s+\d+/) || [''])[0]);
  fs.rmSync(pdf, { force: true });
  ok(/Published 6 pages as Riverside Clinic\.pdf/.test(await log()), 'the history says so');

  console.log('\n== update the drawings (title blocks and tabs written into the files)');
  await menu('update');
  await page.waitForSelector('dialog.cc-ask[open]');
  await page.click('dialog.cc-ask[open] button[data-key="ok"]');
  await page.waitForFunction(() => /Updated 3 drawings/.test(document.querySelector('[data-history]').textContent), null, { timeout: 60000 });
  st = await state();
  ok(st.set.subsets[0].subsets[0].sheets[0].layout === 'B-1 Ground floor plan', 'the set points at the renamed tab', st.set.subsets[0].subsets[0].sheets[0].layout);
  await page.dblclick('[data-sheetset-tree] [data-id="p1"]');
  await page.waitForFunction(() => window.cadcraft.doc.layout?.name === 'B-1 Ground floor plan', null, { timeout: 15000 });
  const tb = await page.evaluate(() => [...window.cadcraft.doc.layout.entities.values()].find((e) => e.type === 'insert')?.attrs);
  ok(tb?.SHEETNUMBER === 'B-1' && tb.SHEETTITLE === 'Ground floor plan' && tb.PROJECTNAME === 'Riverside Clinic', 'Level 1.dwg reopened from the folder: tab "B-1 Ground floor plan", its title block filled', JSON.stringify(tb));
  await page.screenshot({ path: path.join(SHOTS, '02-updated-sheet-paper.png') });

  console.log('\n== a new sheet from a template, the SHEETSET command');
  await page.click('[data-sheetset-tree] [data-id="det"] > .cc-ss-label');
  await menu('newsheet');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="number"]', 'B-7');
  await page.fill('dialog.cc-ss-dialog [data-key="title"]', 'Stair details');
  await page.selectOption('dialog.cc-ss-dialog [data-key="template"]', 'details/Details.dwg|');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForFunction(() => /Made details\/B-7 Stair details\.dwg/.test(document.querySelector('[data-history]').textContent), null, { timeout: 30000 });
  st = await state();
  const nw = st.set.subsets[0].subsets[1].sheets.find((s) => s.number === 'B-7');
  ok(nw && nw.file === 'details/B-7 Stair details.dwg' && nw.layout === 'B-7 Stair details' && st.set.template?.file === 'details/Details.dwg', 'New sheet: a new drawing from the template\'s sheet, in the Details subset; the set remembers the template', JSON.stringify([nw, st.set.template]));
  await page.click('[data-cmd-input]'); await page.keyboard.type('SSM'); await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok(/The sheet set Riverside Clinic is in the left panel/.test(await log()), 'SSM (SHEETSET) points at the panel');
  await page.goto(BASE + '/lab/cadcraft?space=model', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host.sheetSet);
  await page.evaluate(async () => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic'); window.showDirectoryPicker = async () => top; });
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  ok((await tree()).filter((x) => x[0] === 'sheet').length === 7, 'reopened after a reload (model theme): seven sheets, the new one kept');
  await page.screenshot({ path: path.join(SHOTS, '03-set-model.png') });
  console.log('\n== several sheets at once (MW.72)');
  const D = 'dialog.cc-ss-dialog[open]';
  const sheetIds = async () => (await state()).set && (await page.evaluate(() => [...document.querySelectorAll('[data-sheetset-tree] [data-kind=sheet]')].map((li) => li.dataset.id)));
  const picked = () => page.evaluate(() => [...document.querySelectorAll('[data-sheetset-tree] [data-kind=sheet][aria-selected=true]')].map((li) => li.dataset.id));
  const foot = () => page.evaluate(() => { const f = document.querySelector('[data-sheetset-foot]'); return f.hidden ? '' : f.textContent; });
  const sh = (id) => `[data-sheetset-tree] [data-id="${id}"]`;
  const sheetOf = async (id) => (await state()).set && page.evaluate((id) => { const find = (o) => { for (const x of o.sheets) if (x.id === id) return x; for (const g of o.subsets || []) { const r = find(g); if (r) return r; } return null; }; return JSON.parse(JSON.stringify(find(window.cadcraft.host.sheetSet.state.set))); }, id);
  const ids = await sheetIds();
  const [i1, i2, i3, i4] = ids;
  ok(await page.getAttribute('[data-sheetset-tree] [role=tree]', 'aria-multiselectable') === 'true', 'the tree is aria-multiselectable');
  await page.click(sh(i1));
  await page.click(sh(i4), { modifiers: ['Shift'] });
  ok((await picked()).join() === ids.slice(0, 4).join() && (await foot()) === '4 selected', 'click sheet 1, Shift+click sheet 4: four selected, the foot says 4 selected', (await picked()).join() + ' / ' + await foot());
  await page.click(sh(i2), { modifiers: ['Control'] });
  ok((await picked()).join() === [i1, i3, i4].join() && (await foot()) === '3 selected', 'Ctrl+click sheet 2: three selected', (await picked()).join());
  await page.keyboard.press('F2');
  await page.waitForSelector(D);
  ok((await page.textContent(D + ' h2')) === '3 sheets' && await page.getAttribute(D + ' [data-key="title"]', 'placeholder') === 'Varies' && (await page.inputValue(D + ' [data-key="title"]')) === '', 'the properties window says 3 sheets and Title shows Varies');
  await page.fill(D + ' [data-key="DRAWNBY"]', 'JK');
  await page.click(D + ' [data-key="ok"]');
  await page.waitForTimeout(250);
  const titles0 = await Promise.all([i1, i3, i4].map(async (i) => (await sheetOf(i)).title));
  await page.focus(sh(i1)); await page.keyboard.press('F2');   // the selection is still the three
  await page.waitForSelector(D);
  ok((await page.inputValue(D + ' [data-key="DRAWNBY"]')) === 'JK' && (await page.inputValue(D + ' [data-key="title"]')) === '', 'Drawn by shows the shared value JK, Title still Varies');
  await page.fill(D + ' [data-key="CHECKEDBY"]', 'RM');
  await page.click(D + ' [data-key="ok"]');
  await page.waitForTimeout(250);
  const three = await Promise.all([i1, i3, i4].map(sheetOf));
  ok(three.every((x) => x.properties.CHECKEDBY === 'RM' && x.properties.DRAWNBY === 'JK') && !(await sheetOf(i2)).properties?.CHECKEDBY && three.map((x) => x.title).join('|') === titles0.join('|'), 'Checked by = RM is on all three, their titles are untouched, sheet 2 is not changed');
  await menu('undo');
  await page.waitForTimeout(200);
  const afterUndo = await Promise.all([i1, i3, i4].map(sheetOf));
  ok(afterUndo.every((x) => !x.properties.CHECKEDBY && x.properties.DRAWNBY === 'JK'), 'Undo once: all three are back (Checked by gone)');
  await page.click(sh(i1)); await page.click(sh(i4), { modifiers: ['Shift'] });
  await page.keyboard.press('F2'); await page.waitForSelector(D);
  await page.fill(D + ' [data-key="fields"]', 'PHASE = Tender');
  await page.click(D + ' [data-key="ok"]');
  await page.waitForTimeout(250);
  ok((await Promise.all(ids.slice(0, 4).map(sheetOf))).every((x) => x.properties.PHASE === 'Tender'), 'a field of your own "PHASE = Tender" on four sheets at once');
  await page.click(sh(i1)); await page.click(sh(i2), { modifiers: ['Shift'] });
  await page.keyboard.press('F2'); await page.waitForSelector(D);
  ok((await page.inputValue(D + ' [data-key="fields"]')).includes('PHASE = Tender'), 'the window shows the shared own field');
  await page.fill(D + ' [data-key="fields"]', 'PHASE =');
  await page.click(D + ' [data-key="ok"]');
  await page.waitForTimeout(250);
  const ph = await Promise.all(ids.slice(0, 4).map(sheetOf));
  ok(!('PHASE' in ph[0].properties) && !('PHASE' in ph[1].properties) && ph[2].properties.PHASE === 'Tender' && ph[3].properties.PHASE === 'Tender', 'removed from two of them');
  const numsBefore = (await Promise.all(ids.map(sheetOf))).map((x) => x.number).join();
  await page.click(sh(i1)); await page.click(sh(i2), { modifiers: ['Shift'] });
  await menu('renumber'); await page.waitForSelector(D);
  ok(await page.inputValue(D + ' [data-key="which"]') === 'sel', 'Renumber offers the selected sheets first');
  await page.fill(D + ' [data-key="prefix"]', 'B-'); await page.fill(D + ' [data-key="start"]', '3');
  await page.click(D + ' [data-key="ok"]'); await page.waitForTimeout(250);
  ok((await Promise.all(ids.map(sheetOf))).map((x) => x.number).join() === numsBefore && /already has the number B-3/.test(await log()), 'a number in the way is refused, the sheet named, nothing changed');
  await menu('renumber'); await page.waitForSelector(D);
  await page.fill(D + ' [data-key="prefix"]', 'A-'); await page.fill(D + ' [data-key="start"]', '201');
  await page.click(D + ' [data-key="ok"]'); await page.waitForTimeout(250);
  ok((await sheetOf(i1)).number === 'A-201' && (await sheetOf(i2)).number === 'A-202' && (await sheetOf(i3)).number === (numsBefore.split(',')[2]), 'Renumber from A-201: the two selected are numbered in tree order, the others untouched');
  await menu('move'); await page.waitForSelector(D);
  await page.check(D + ' input[value="str"]');
  await page.click(D + ' [data-key="ok"]'); await page.waitForTimeout(250);
  st = await state();
  ok(st.set.subsets[1].sheets.slice(-2).map((x) => x.id).join() === i1 + ',' + i2, 'Move to subset: both sheets are in Structural');
  const [dlSel] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), menu('publishsel')]);
  const pdf2 = path.join(os.tmpdir(), 'cc-sheetset-sel-' + process.pid + '.pdf');
  fs.writeFileSync(pdf2, fs.readFileSync(await dlSel.path()));
  let pg2 = ''; let tx2 = '';
  try { pg2 = execFileSync('pdfinfo', [pdf2], { encoding: 'utf8' }); tx2 = execFileSync('pdftotext', ['-layout', pdf2, '-'], { encoding: 'utf8' }); } catch { /* no poppler */ }
  ok(/Pages:\s+2/.test(pg2) && /A-201/.test(tx2.split('\f')[0] + tx2.split('\f')[1]), 'Publish only these: a PDF with just the two pages', dlSel.suggestedFilename() + ' ' + (pg2.match(/Pages:\s+\d+/) || [''])[0]);
  fs.rmSync(pdf2, { force: true });
  await page.click(sh(i3));
  ok((await picked()).join() === i3 && (await foot()) === '', 'a plain click goes back to one sheet (no foot)');
  await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
  const kb = await picked();
  ok(kb.length === 3 && kb[0] === i3 && (await foot()) === '3 selected', 'keyboard alone: Shift+Arrow takes three sheets', kb.join());
  await page.keyboard.press('F2'); await page.waitForSelector(D);
  await page.fill(D + ' [data-key="CHECKEDBY"]', 'RM');
  await page.click(D + ' [data-key="ok"]'); await page.waitForTimeout(250);
  ok((await Promise.all(kb.map(sheetOf))).every((x) => x.properties.CHECKEDBY === 'RM'), 'keyboard alone: Checked by = RM typed once reaches all three');
  await page.keyboard.press('Escape');
  ok((await picked()).length === 1 && (await foot()) === '', 'Esc goes back to one sheet');
  await page.keyboard.press('Control+a');
  ok((await picked()).length >= 2 && /selected/.test(await foot()), 'Ctrl+A takes the sheets of the subset in focus', await foot());
  await page.screenshot({ path: path.join(SHOTS, '04-multi-select.png') });
  await page.keyboard.press('Escape');

  console.log('\n== the title blocks of a real drawing after a change to two sheets at once (MW.72)');
  const tbFx = await titleBlockFixture();
  await page.evaluate(async (fx) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Checked', { recursive: true }); } catch { /* first run */ }
    const top = await root.getDirectoryHandle('Checked', { create: true });
    for (const [name, b64] of Object.entries(fx)) {
      const w = await (await top.getFileHandle(name, { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
    window.showDirectoryPicker = async () => top;
  }, tbFx);
  await menu('open');
  await page.waitForFunction(() => window.cadcraft.host.sheetSet.state.set?.name === 'Checked set');
  // what the open drawing draws in the title block of one sheet: the attribute texts the renderer itself builds (geom.js attrTexts)
  const drawn = async (id, layout) => {
    await page.evaluate(() => { window.cadcraft.doc.meta.ccSeen = true; });
    await page.dblclick(sh(id));
    await page.waitForFunction((n) => !window.cadcraft.doc.meta.ccSeen && window.cadcraft.doc.layout?.name === n, layout, { timeout: 15000 });
    return page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/cadcraft\/dev\/geom\.js(\?|$)/.test(n));
      const { attrTexts } = await import(url);
      const d = window.cadcraft.doc;
      const e = [...d.layout.entities.values()].find((x) => x.type === 'insert');
      return Object.fromEntries(attrTexts(e, d.blocks.get(e.block)).map((x) => [x.tag, x.s]));
    });
  };
  const both = async (tag) => { const a = await drawn('k1', 'Ground'), b = await drawn('k2', 'First'); await page.screenshot({ path: path.join(SHOTS, tag + '.png') }); return [a, b]; };
  const reads = ([a, b], checked, rev) => a.CHECKEDBY === checked && b.CHECKED_BY === checked && a.REVISION === rev && b.REVISION === rev && a.DRAWNBY === 'JK' && b.DRAWNBY === 'JK' && a.DATE === '2026-11-01' && b.DATE === '2026-11-01';
  const updateAll = async () => {
    const was = (await log()).split('Updated 1 drawing').length;
    await menu('update'); await page.waitForSelector('dialog.cc-ask[open]');
    await page.click('dialog.cc-ask[open] button[data-key="ok"]');
    await page.waitForFunction((was) => document.querySelector('[data-history]').textContent.split('Updated 1 drawing').length > was, was, { timeout: 60000 });
  };
  const start = await both('05-titleblock-before');
  ok(reads(start, 'AB', 'A'), 'before: both title blocks read Checked by AB, Revision A (the second through the tag CHECKED_BY)', JSON.stringify(start));
  await page.click(sh('k1')); await page.click(sh('k2'), { modifiers: ['Shift'] });
  await page.keyboard.press('F2'); await page.waitForSelector(D);
  await page.fill(D + ' [data-key="CHECKEDBY"]', 'RM');
  await page.fill(D + ' [data-key="REVISION"]', 'B');
  await page.click(D + ' [data-key="ok"]'); await page.waitForTimeout(250);
  const [dlTb] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), menu('publishsel')]);
  const pdf3 = path.join(os.tmpdir(), 'cc-sheetset-tb-' + process.pid + '.pdf');
  fs.writeFileSync(pdf3, fs.readFileSync(await dlTb.path()));
  let tx3 = [];
  try { tx3 = execFileSync('pdftotext', ['-layout', pdf3, '-'], { encoding: 'utf8' }).split('\f'); } catch { /* no poppler */ }
  ok(/\bRM\b/.test(tx3[0] || '') && /\bRM\b/.test(tx3[1] || '') && !/\bAB\b/.test(tx3.join(' ')), 'the PDF of the two sheets prints RM on both pages, before the drawing is updated', JSON.stringify(tx3.slice(0, 2)));
  fs.rmSync(pdf3, { force: true });
  await updateAll();
  const after = await both('06-titleblock-after');
  ok(reads(after, 'RM', 'B'), 'Update drawings, then each sheet opened: Checked by RM and Revision B drawn on both, Drawn by and Date as before', JSON.stringify(after));
  await menu('undo'); await page.waitForTimeout(250);
  const back = (await Promise.all(['k1', 'k2'].map(sheetOf))).map((x) => x.properties.CHECKEDBY + '/' + x.properties.REVISION);
  ok(back.join() === 'AB/A,AB/A', 'Undo once: both sheets of the set are back to AB / A', back.join());
  await updateAll();
  const undone = await both('07-titleblock-undone');
  ok(reads(undone, 'AB', 'A'), 'Update drawings again: both title blocks read AB / A as drawn', JSON.stringify(undone));

  console.log('\n== opening an Archicad project or a set file through Open (N.4)');
  await page.setInputFiles('[data-file]', { name: 'Office.pln', mimeType: 'application/octet-stream', buffer: Buffer.from('not a drawing') });
  await page.waitForSelector('dialog.cc-ask[open]');
  const msg = (await page.textContent('dialog.cc-ask[open]')).replace(/\s+/g, ' ');
  ok(/Office\.pln is an Archicad project/.test(msg) && /DWG/.test(msg) && /IFC for BimCraft/.test(msg), 'a .pln says what it is and how to get a drawing or a model out of it', msg.slice(0, 200));
  await page.click('dialog.cc-ask[open] button[data-key="ok"]');
  await page.setInputFiles('[data-file]', { name: 'Clinic.ccsheets', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.waitForTimeout(300);
  ok(/Clinic\.ccsheets is a sheet set/.test(await log()), 'a .ccsheets opened through Open points to the Sheet set panel');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('Clinic', { recursive: true }); } catch { /* gone */ } }).catch(() => {});
  await page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('Checked', { recursive: true }); } catch { /* gone */ } }).catch(() => {});
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
