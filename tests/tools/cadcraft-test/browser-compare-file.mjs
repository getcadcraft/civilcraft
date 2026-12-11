#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-compare-file.mjs — MW.230 in the real page (/lab/cadcraft): COMPAREFILE against a DXF copy of the drawing (totals,
 * colors, Previous / Next, Side by side with linked panes, Clouds round changes and one Undo, Close leaves the drawing as it
 * was), History's "Compare with a file…" and its clouds button, and REVCLOUD's Scale option kept through a DXF save.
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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cmpfile-'));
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
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon|\/api\/library\/connect-auto/.test(r.url())) problems.push(r.status() + ' ' + r.url()); });   // connect-auto rate-limits the test account when many runs follow each other
  await page.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; });   // the plain file input and download
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  console.log('\n== COMPAREFILE against a copy: a door moved, a line added');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.meta.units = 'millimeters';
    d.change('plan', () => {
      d.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 0, y2: 900 }, { type: 'arc', layer: '0', cx: 0, cy: 0, r: 900, a0: 0, a1: Math.PI / 2 }] });
      for (const [x1, y1, x2, y2] of [[0, 0, 8000, 0], [8000, 0, 8000, 5000], [8000, 5000, 0, 5000], [0, 5000, 0, 0], [4000, 0, 4000, 5000]]) d.add({ type: 'line', layer: '0', x1, y1, x2, y2 });
      d.add({ type: 'insert', layer: '0', block: 'DOOR', x: 1000, y: 0, sx: 1, sy: 1, rot: 0 });
    });
    window.cadcraft.view.fit();
  });
  const copy = await dxfOut(page, 'copy.dxf');
  await page.evaluate(() => {
    const d = window.cadcraft.doc, door = d.all().find((e) => e.type === 'insert');
    d.change('edit', () => { d.update(door.id, { ...door, x: 1500 }); d.add({ type: 'line', layer: '0', x1: 5000, y1: 2500, x2: 7000, y2: 2500 }); });
    window.cadcraft.view.fit();
  });
  await settle(page);
  const before = await state(page);
  const focused = await compare(page, copy, () => type(page, 'COMPAREFILE'));
  ok(focused === 'older', '"The picked file is older" is the default answer', String(focused));
  const tot = await totals(page);
  ok(tot.added === 1 && tot.removed === 0 && tot.changed === 1 && tot.same === 5, 'totals: 1 only here, 0 only there, 1 changed (the door), 5 unchanged', JSON.stringify(tot));
  let st = await state(page);
  ok(st.marks && /grayscale/.test(st.filter), 'the drawing is gray with the marks over it', JSON.stringify(st));
  const px = await markPixels(page);
  ok(px.green > 20 && px.orange > 20 && px.red < 5, 'the new line is green, the door orange, nothing red', JSON.stringify(px));
  ok(st.n === before.n && st.undo === before.undo && st.dirty === before.dirty, 'the compare adds nothing and is no undo step', JSON.stringify([before, st]));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'overlay.png') });
  const views = [];
  for (const b of ['next', 'next', 'next', 'prev']) {
    await page.click(`[data-cmpf="${b}"]`);
    await settle(page, 300);
    views.push(await page.evaluate(() => ({ x: Math.round(window.cadcraft.view.cx), y: Math.round(window.cadcraft.view.cy), where: document.querySelector('.cc-cmpbar-where').textContent })));
  }
  ok(views[0].where === '1 of 2' && views[1].where === '2 of 2' && views[2].where === '1 of 2' && views[3].where === '2 of 2' && (views[0].x !== views[1].x) && views[2].x === views[0].x, 'Next and Previous zoom to each change in turn', JSON.stringify(views));

  console.log('\n== Side by side');
  await page.evaluate(() => window.cadcraft.view.fit());
  await page.click('[data-cmpf="side"]');
  await settle(page);
  const panes = () => page.evaluate(() => { const v = window.cadcraft.view; v.syncPane(); return v.panes.list.map((p) => ({ cx: p.cx, cy: p.cy, z: p.zoom, other: !!p.cmp, n: p.cmp ? p.cmp.model.size : window.cadcraft.doc.count(), rect: p.rect })); });
  let pp = await panes();
  ok(pp.length === 2 && !pp[0].other && pp[1].other && pp[1].n === 6 && pp[0].n === 7, 'two panes: this drawing and the file, read from the file', JSON.stringify(pp));
  const box = await page.evaluate(() => { const r = window.cadcraft.view.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const drag = async (i) => {
    const r = pp[i].rect, x = box.x + r.x + r.w / 2, y = box.y + r.y + r.h * 0.75;
    await page.mouse.move(x, y); await page.mouse.down({ button: 'middle' }); await page.mouse.move(x + 60, y + 30, { steps: 5 }); await page.mouse.up({ button: 'middle' });
    await settle(page, 500);
  };
  for (const [i, name] of [[0, 'this pane'], [1, "the file's pane"]]) {
    const was = pp;
    await drag(i);
    pp = await panes();
    ok(Math.abs((pp[0].cx - was[0].cx) * was[0].z + 60) < 1 && pp[1].cx === pp[0].cx && pp[1].cy === pp[0].cy && pp[1].z === pp[0].z, 'a pan in ' + name + ' moves both by the drag', JSON.stringify([was.map((p) => p.cx), pp.map((p) => p.cx)]));
  }
  const r1 = pp[1].rect;
  await page.mouse.move(box.x + r1.x + r1.w / 2, box.y + r1.y + r1.h / 2);
  await page.mouse.wheel(0, -200);
  await settle(page, 600);
  const z = await panes();
  ok(z[0].z > pp[0].z && z[1].z === z[0].z && z[1].cx === z[0].cx, "the wheel over the file's pane zooms both", JSON.stringify([pp[0].z, z[0].z, z[1].z]));
  const sel0 = await page.evaluate(() => window.cadcraft.view.panes.active);
  await page.mouse.click(box.x + r1.x + r1.w / 2, box.y + r1.y + r1.h / 2);
  await settle(page, 300);
  ok(sel0 === 0 && (await page.evaluate(() => window.cadcraft.view.panes.active)) === 0 && (await page.evaluate(() => window.cadcraft.view.state.selection.size)) === 0, "a click in the file's pane picks nothing and it never becomes the active pane");
  await page.evaluate(() => window.cadcraft.view.fit());
  await settle(page, 600);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'side-by-side.png') });

  console.log('\n== Clouds round changes, then Close and Undo');
  await page.click('[data-cmpf="clouds"]');
  await settle(page);
  const clouds = () => page.evaluate(() => ({ n: window.cadcraft.doc.all().filter((e) => e.layer === 'REV-CLOUD').length, layer: window.cadcraft.doc.layers.get('REV-CLOUD')?.color ?? null }));
  let cl = await clouds();
  ok(cl.n === 2 && cl.layer === 6, 'two clouds on layer REV-CLOUD, made in its own color', JSON.stringify(cl));
  ok(/Revision clouds drawn round the changes: 2/.test(await history(page)), 'it says how many it drew');
  await page.click('[data-cmpf="words"]');
  await settle(page, 400);
  ok(/Changes|DOOR|line/i.test(await history(page)), 'List in words writes the changes at the command line');
  await page.click('[data-cmpf="close"]');
  await settle(page);
  st = await state(page);
  cl = await clouds();
  ok(!st.bar && !st.marks && st.filter === '' && st.panes === 1 && st.linked === before.linked && cl.n === 2, 'Close puts the panes and colors back; the clouds stay', JSON.stringify(st));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'clouds.png') });
  await type(page, 'U');
  await settle(page);
  cl = await clouds();
  ok(cl.n === 0 && cl.layer === null && (await state(page)).n === before.n, 'one Undo removes both clouds', JSON.stringify(cl));

  console.log('\n== History: Compare with a file…, the newer file');
  await type(page, 'HISTORY');
  await page.waitForSelector('dialog.cc-hist [data-hist-file]');
  await compare(page, copy, () => page.click('dialog.cc-hist [data-hist-file]'), 'newer');
  const tn = await totals(page);
  ok(tn.added === 1 && tn.removed === 0 && tn.changed === 1 && !(await page.$('dialog.cc-hist')), 'from History: the same totals seen from this drawing with the file taken as newer', JSON.stringify(tn));
  await page.click('[data-cmpf="close"]');

  console.log('\n== a split screen comes back; another drawing ends the compare');
  await page.evaluate(() => window.cadcraft.host.setPanes('2h'));
  await compare(page, copy, () => type(page, 'DWGCOMPARE'));
  await page.click('[data-cmpf="side"]');
  await settle(page);
  ok(await page.evaluate(() => window.cadcraft.view.panes.layout === '2v' && !!window.cadcraft.view.panes.list[1].cmp && window.cadcraft.view.paneState()?.layout === '2h'), 'DWGCOMPARE, Side by side: while it shows, a save would still keep the split you had');
  await page.click('[data-cmpf="close"]');
  await settle(page);
  ok(await page.evaluate(() => window.cadcraft.view.panes?.layout === '2h' && !window.cadcraft.view.panes.list.some((p) => p.cmp)), 'Close brings the earlier split back');
  await page.evaluate(() => window.cadcraft.host.setPanes('single'));
  await compare(page, copy, () => type(page, 'COMPAREFILE'));
  await page.click('[data-cmpf="side"]');
  await settle(page);
  await type(page, 'NEW');
  await settle(page, 800);
  const gone = await state(page);
  ok(!gone.bar && !gone.marks && gone.filter === '' && gone.panes === 1, 'a new drawing ends the compare: no bar, no colors, one pane', JSON.stringify(gone));
  await page.evaluate(() => window.cadcraft.host.tabs.switchTo(window.cadcraft.host.tabs.list[0].id));
  await settle(page);

  console.log('\n== REVCLOUD Scale');
  await type(page, 'ANNOSCALE', '1:50', 'REVCLOUD', 'S', 'AN', 'A', '5', '0,10000', '5000,12500');
  await settle(page);
  const chord = () => page.evaluate(() => { const e = window.cadcraft.doc.all().at(-1); return Math.hypot(e.pts[1].x - e.pts[0].x, e.pts[1].y - e.pts[0].y); });
  ok(Math.abs((await chord()) - 250) < 1e-6, 'Annotation, 5 mm: arcs of 250 at 1:50', String(await chord()));
  await type(page, 'ANNOSCALE', '1:100', 'REVCLOUD', '0,15000', '5000,17500');
  await settle(page);
  ok(Math.abs((await chord()) - 500) < 1e-6, 'arcs of 500 at 1:100', String(await chord()));
  ok(/5 mm on paper = 500 at 1:100\s+Type: Rectangular\s+Scale: Annotation/.test(await history(page)), 'the Arc length line says it');
  const annoCopy = await dxfOut(page, 'anno.dxf');
  await type(page, 'REVCLOUD', 'S', 'FI', 'A', '125', '0,20000', '5000,22500');
  await settle(page);
  ok(Math.abs((await chord()) - 125) < 1e-6, 'Fixed: the typed length as before', String(await chord()));
  await pick(page, () => type(page, 'OPEN'), annoCopy);
  await page.waitForFunction(() => window.cadcraft.doc.meta.name === 'anno', null, { timeout: 30000 });
  await settle(page);
  const kept = await page.evaluate(() => window.cadcraft.doc.current.revcloud);
  ok(kept?.scale === 'a' && kept?.paper === 5, 'saved as DXF and opened again: the choice is kept', JSON.stringify(kept));
  await ctx.close();
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
  fs.rmSync(TMP, { recursive: true, force: true });
}
const bad = problems.filter((p) => !/Failed to load resource/.test(p));   // each failed request is listed above with its address
ok(!bad.length, 'no page errors', [...new Set(bad)].slice(0, 6).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
