#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-review.mjs — MW.449 in the real page (/lab/cadcraft): COMPAREFILE against the older version, then Review changes with the default
 * set: findings, Zoom, Accept with a reason, the rule editor and a saved rule set, CSV and report, and the findings kept through save and reopen.
 *
 *   node tools/cadcraft-test/browser-compare-file.mjs [--shots <dir>]
 *
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php, disabled at the end).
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
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-review-'));
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

const settle = (page, ms = 600) => page.waitForTimeout(ms);
const type = async (page, ...lines) => { for (const l of lines) { await page.evaluate((t) => { window.cadcraft.engine.text(t); }, l); await page.waitForTimeout(80); } };
const history = (page) => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
const state = (page) => page.evaluate(() => { const c = window.cadcraft, d = c.doc; return { n: d.count(), undo: d.undoStack.length, dirty: d.dirty, panes: c.view.panes ? c.view.panes.list.length : 1, linked: !!c.view.linked, filter: c.view.base.style.filter, marks: !!c.view.compareMarks, bar: !!document.querySelector('.cc-cmpbar') }; });
const markPixels = (page) => page.evaluate(() => {
  const c = window.cadcraft.view.over, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
  let green = 0, red = 0, orange = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const [r, gg, b] = [d[i], d[i + 1], d[i + 2]]; if (gg > 120 && r < 60 && b < 110) green++; else if (r > 190 && gg < 80 && b < 70) red++; else if (r > 200 && gg > 110 && gg < 160 && b < 30) orange++; }
  return { green, red, orange };
});
async function dxfOut(page, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), type(page, 'DXFOUT')]);
  const to = path.join(TMP, name);
  await dl.saveAs(to);
  return to;
}
async function pick(page, run, file) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), run()]);
  await fc.setFiles(file);
}
async function compare(page, file, run, which = null) {
  await pick(page, run, file);
  await page.waitForSelector('dialog.cc-ask[open] [data-key="older"]');
  const focused = await page.evaluate(() => document.activeElement?.dataset?.key);
  if (which) await page.click(`dialog.cc-ask [data-key="${which}"]`); else await page.keyboard.press('Enter');
  await page.waitForSelector('.cc-cmpbar', { timeout: 30000 });
  await settle(page);
  return focused;
}
const totals = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-cmpf-total]')].map((li) => [li.dataset.cmpfTotal, Number(li.textContent.replace(/^\D+/, ''))])));

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon|\/api\/library\/connect-auto/.test(r.url())) problems.push(r.status() + ' ' + r.url()); });
  await page.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; });
  page.on('console', (m) => console.log('   [console]', m.type(), m.text().slice(0, 200)));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  console.log('\n== the older version: a plan with a dimension, two walls, a title text, two STRUCT lines');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.meta.units = 'millimeters';
    d.change('plan', () => {
      for (const n of ['STRUCT', 'WALL', 'DIM', 'TEXT']) d.addLayer({ name: n });
      d.add({ type: 'line', layer: 'WALL', x1: 0, y1: 0, x2: 8000, y2: 0 });
      d.add({ type: 'line', layer: 'WALL', x1: 0, y1: 2000, x2: 8000, y2: 2000 });
      d.add({ type: 'line', layer: 'STRUCT', x1: 0, y1: 4000, x2: 8000, y2: 4000 });
      d.add({ type: 'line', layer: 'STRUCT', x1: 0, y1: 4500, x2: 8000, y2: 4500 });
      d.add({ type: 'dim', kind: 'linear', layer: 'DIM', p1: { x: 0, y: 0 }, p2: { x: 8000, y: 0 }, loc: { x: 0, y: -600 }, rot: 0, text: '', st: { ...d.current.dim } });
      d.add({ type: 'text', layer: 'TEXT', x: 9300, y: 150, h: 250, s: 'REV A', rot: 0 });
    });
    window.cadcraft.view.fit();
  });
  const older = await dxfOut(page, 'older.dxf');

  console.log('\n== the newer version: dimension changed (no cloud), a wall moved 300, title text changed, one STRUCT object deleted');
  await page.evaluate(() => {
    const d = window.cadcraft.doc, all = d.all();
    const wall2 = all.find((e) => e.type === 'line' && e.layer === 'WALL' && e.y1 === 2000), dim = all.find((e) => e.type === 'dim'), txt = all.find((e) => e.type === 'text');
    const struct = all.find((e) => e.type === 'line' && e.layer === 'STRUCT' && e.y1 === 4500);
    d.change('edit', () => { d.update(wall2.id, { ...wall2, y1: 2300, y2: 2300 }); d.update(dim.id, { ...dim, p2: { x: 8500, y: 0 } }); d.update(txt.id, { ...txt, s: 'REV B' }); d.remove(struct.id); });
    window.cadcraft.view.fit();
  });
  await settle(page);

  console.log('\n== 1. compare, Run review with the default set');
  await compare(page, older, () => type(page, 'COMPAREFILE'));
  await page.click('[data-cmpf="review"]');
  await page.waitForSelector('dialog[data-rev-panel][open]');
  await page.click('[data-rev-run]');
  await settle(page, 800);
  const list = () => page.evaluate(() => [...document.querySelectorAll('[data-rev-finding]')].map((li) => ({ key: li.dataset.revFinding, weight: li.dataset.revWeight, accepted: li.hasAttribute('data-rev-accepted'), text: li.textContent })));
  const counts = () => page.evaluate(() => document.querySelector('[data-rev-counts]')?.dataset.revCounts);
  let L = await list();
  const has = (re) => L.some((f) => re.test(f.text));
  ok(L.length >= 4, 'findings listed', String(L.length));
  ok(has(/revision cloud.*dimension/i) && has(/Moved 300|300/) && has(/REV A.*REV B|“REV A”/) && has(/STRUCT/), 'findings for the dimension with no cloud, the move, the title block text and the deletion', JSON.stringify(L.map((f) => f.text.slice(0, 80))));
  const order = L.map((f) => f.weight);
  ok(order.every((w, i) => i === 0 || ['stop', 'warn', 'note'].indexOf(order[i - 1]) <= ['stop', 'warn', 'note'].indexOf(w)), 'stops first', order.join());
  const c0 = await counts();
  ok(/^\d+,\d+,\d+$/.test(c0 || '') && Number(c0.split(',')[0]) >= 3, 'counts per weight on top', String(c0));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'review-list.png') });

  console.log('\n== 2. Zoom on each: the view goes there and the objects are lit');
  const viewAt = () => page.evaluate(() => ({ x: Math.round(window.cadcraft.view.cx), y: Math.round(window.cadcraft.view.cy), z: window.cadcraft.view.zoom }));
  const lit = () => page.evaluate(() => { const m = window.cadcraft.view.compareMarks?.get(''); return m?.lit?.length || 0; });
  const spots = [];
  for (const f of L) {
    await page.click(`[data-rev-finding="${f.key.replace(/"/g, '\\"')}"] [data-rev-go]`);
    await settle(page, 250);
    spots.push({ at: await viewAt(), lit: await lit() });
  }
  ok(spots.every((s) => s.lit > 0), 'each Zoom lights its objects', JSON.stringify(spots.map((s) => s.lit)));
  ok(new Set(spots.map((s) => s.at.x + ',' + s.at.y)).size >= 3, 'the view goes to a different place for different findings', JSON.stringify(spots.map((s) => s.at)));
  const px = await page.evaluate(() => { const c = window.cadcraft.view.over, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && d[i] > 230 && d[i + 1] > 170 && d[i + 1] < 220 && d[i + 2] < 40) n++; return n; });
  ok(px > 20, 'yellow marks are on the drawing', String(px));

  console.log('\n== 3. Accept the title block finding with a reason');
  const tf = L.find((f) => /REV A/.test(f.text));
  const sel = `[data-rev-finding="${tf.key.replace(/"/g, '\\"')}"]`;
  await page.click(sel + ' [data-rev-accept]');
  await page.click(sel + ' [data-rev-accept-ok]');
  ok(/./.test(await page.evaluate(() => document.querySelector('[data-rev-status]').textContent)) && (await list()).find((f) => f.key === tf.key && !f.accepted), 'accepting without a reason does nothing');
  await page.fill(sel + ' [data-rev-reason]', 'Revision letter bumped by the checker');
  await page.click(sel + ' [data-rev-accept-ok]');
  await settle(page, 300);
  L = await list();
  const c1 = await counts();
  const acc = L.find((f) => f.key === tf.key);
  ok(acc && acc.accepted && /Revision letter bumped/.test(acc.text), 'the finding stays in the list, accepted, with the reason');
  ok(Number(c1.split(',')[0]) === Number(c0.split(',')[0]) - 1, 'the stop count falls by one', c0 + ' -> ' + c1);
  const grey = await page.evaluate((s) => Number(getComputedStyle(document.querySelector(s)).opacity), sel);
  ok(grey < 0.9, 'it is greyed', String(grey));

  console.log('\n== 4. Move rule off, layer rule STRUCT only, save the set, run again');
  await page.click('[data-rev-rules]');
  await page.waitForSelector('dialog[data-rev-rules-dlg][open]');
  await page.evaluate(() => { const li = document.querySelector('[data-rev-rule="moveFar"] [data-rev-on]'); li.click(); });
  const lay = '[data-rev-rule="layerChange"]';
  await page.fill(lay + ' [data-rev-set="layers"]', 'STRUCT'); await page.dispatchEvent(lay + ' [data-rev-set="layers"]', 'change');
  await page.evaluate(() => { document.querySelector('[data-rev-rule="layerChange"] input[data-rev-set="locked"]').click(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rev-save]')]);
  const setFile = path.join(TMP, 'rules.json'); await dl.saveAs(setFile);
  const setJson = JSON.parse(fs.readFileSync(setFile, 'utf8'));
  ok(setJson.format === 'cadcraft-review-rules' && setJson.rules.find((r) => r.kind === 'moveFar').on === false && setJson.rules.find((r) => r.kind === 'layerChange').settings.layers[0] === 'STRUCT' && setJson.rules.find((r) => r.kind === 'layerChange').settings.locked === false, 'the saved set file holds the changes', JSON.stringify(setJson.rules.slice(0, 2)));
  await page.click('dialog[data-rev-rules-dlg] .btn-plot');
  await page.click('[data-rev-run]');
  await settle(page, 800);
  L = await list();
  ok(!L.some((f) => /Moved/.test(f.text)), 'no move finding any more', JSON.stringify(L.map((f) => f.text.slice(0, 50))));
  ok(L.some((f) => /STRUCT/.test(f.text) && /Changed|Added|Removed|layer/i.test(f.text)) && L.some((f) => f.key === tf.key && f.accepted), 'the layer rule follows (STRUCT) and the accepted finding is still accepted');

  console.log('\n== 4b. open a rule set file; a wrong file is refused');
  await page.click('[data-rev-rules]');
  await page.waitForSelector('dialog[data-rev-rules-dlg][open]');
  await page.click('[data-rev-reset]');
  ok(await page.evaluate(() => document.querySelector('[data-rev-rule="moveFar"] [data-rev-on]').checked), 'Default set switches the move rule on again');
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-rev-open]')]);
  await fc.setFiles(setFile); await settle(page, 400);
  ok(!(await page.evaluate(() => document.querySelector('[data-rev-rule="moveFar"] [data-rev-on]').checked)), 'Open set reads the file back: move rule off');
  const bad = path.join(TMP, 'bad.json'); fs.writeFileSync(bad, '{"format":"nope"}');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-rev-open]')]);
  await fc.setFiles(bad); await settle(page, 400);
  ok(/bad\.json/.test(await page.evaluate(() => document.querySelector('dialog[data-rev-rules-dlg] [data-rev-status]').textContent)), 'a file that is not a rule set is refused with its name');
  await page.click('dialog[data-rev-rules-dlg] .btn-plot');

  console.log('\n== 5. CSV, report, save, reopen');
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rev-csv]')]);
  const csvFile = path.join(TMP, 'f.csv'); await csvDl.saveAs(csvFile);
  const csv = fs.readFileSync(csvFile, 'utf8');
  ok(csv.split('\r\n').filter(Boolean).length === L.length + 1 && /Revision letter bumped/.test(csv), 'CSV: a header, one row per finding, the accepted reason', csv.split('\r\n').length + '');
  const [repDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rev-report]')]);
  const repFile = path.join(TMP, 'r.html'); await repDl.saveAs(repFile);
  const rep = fs.readFileSync(repFile, 'utf8');
  ok(/<table>/.test(rep) && /older\.dxf/.test(rep) && !/<script/i.test(rep) && /Revision letter bumped/.test(rep), 'report page: the table, the file compared against, no script');
  const kept = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.standards.review.findings.map((f) => [f.key, !!f.accepted])));
  await page.click('dialog[data-rev-panel] [aria-label="Close"]');
  await page.click('[data-cmpf="close"]');
  const newer = await dxfOut(page, 'newer.dxf');
  // the file as a person would reopen it: open it through the file input
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), type(page, 'OPEN')]);
  await fc2.setFiles(newer);
  await settle(page, 1500);
  await type(page, 'REVIEWCHANGES');
  await page.waitForSelector('dialog[data-rev-panel][open]');
  await settle(page, 400);
  L = await list();
  const again = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.standards?.review?.findings.map((f) => [f.key, !!f.accepted]) || null));
  ok(again === kept && L.length > 0, 'saved and reopened: the findings are kept', again.slice(0, 120));
  ok(L.filter((f) => f.accepted).length === 1 && /Revision letter bumped/.test(L.find((f) => f.accepted).text), 'the accepted finding is kept, with its reason');
  ok(/older\.dxf/.test(await page.evaluate(() => document.querySelector('[data-rev-other]')?.textContent || '')), 'the name of the file it was run against is shown');
  const nr = await page.evaluate(() => document.querySelector('[data-rev-run]').disabled);
  ok(nr === true, 'Run review waits for a compare (nothing to compare with)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'review-reopened.png') });
  console.log('\n== problems from the page');
  ok(problems.length === 0, 'no console errors, page errors or failed requests', problems.join(' | ').slice(0, 400));
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch { /* the session ends anyway */ }
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
