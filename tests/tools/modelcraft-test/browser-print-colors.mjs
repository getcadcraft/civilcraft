#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-colors.mjs — Check for 3D printing, 3MF colors (0.14 MW.319): two groups, a painted face, keep / merge / one color, headless Chromium at
 * /lab/modelcraft.
 *   tools/gpu-remote/run.sh --session mw1446 --lab -- tools/modelcraft-test/browser-print-colors.mjs
 * 0.16 MW.1446 (after the older checks, which run with no spools): My spools, the nearest spool, the snap, undo, the grid, CSV and reload.
 * Fails on any console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, remote, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/print-colors');
const DL = path.resolve(HERE, '../../tmp/modelcraft-test');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(DL, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
// the lines go to a file too: it comes back with the results even when the console is cut short
const LOG = path.join(DL, 'mw1446-colors.log');
fs.writeFileSync(LOG, '');
for (const k of ['log']) { const was = console[k].bind(console); console[k] = (...a) => { fs.appendFileSync(LOG, a.join(' ') + '\n'); was(...a); }; }
process.on('exit', (c) => fs.appendFileSync(LOG, 'exit ' + c + '\n'));
const browser = await launch({ webgl: true });

/** The model part of a stored zip (the app's writer stores). */
const unzipModel = (f) => { const b = fs.readFileSync(f); let o = 0; while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) { const cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28); if (b.subarray(o + 30, o + 30 + nl).toString() === '3D/3dmodel.model') return b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs).toString('utf8'); o += 30 + nl + xl + cs; } return ''; };
const count = (s, re) => (s.match(re) || []).length;
const buildTwo = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k));
  const M = await import(url);
  const mc = window.modelcraft, m = mc.model;
  m.change('two groups', (mm) => {
    const box = (x) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, M.rectPts([x, 0, 0], [1, 0, 0], [0, 1, 0], 0.02, 0.02)); const f0 = [...mm.root.faces.keys()].find((k) => !before.has(k)); M.pushPull(mm.root, f0, 0.02); return [...mm.root.faces.keys()].filter((k) => !before.has(k)); };
    const a = box(0), b = box(0.05);
    const ga = mm.makeGroup(mm.root, a.map((id) => ({ t: 'f', id })), 'group', 'Red box'), gb = mm.makeGroup(mm.root, b.map((id) => ({ t: 'f', id })), 'group', 'Blue box');
    M.paintInstance(mm.root, ga, '#c0392b'); M.paintInstance(mm.root, gb, '#2b5fbd');
    const inner = mm.defs.get(mm.root.insts.get(gb).def); M.paintFaces(inner, [[...inner.faces.keys()][0]], '#f4f4f1');   // a painted patch
  });
  mc.host.changed?.();
});
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await buildTwo(page);
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-color-box]', { timeout: 120000 });
  const list = () => page.$$eval('dialog.mc-dialog [data-color]', (n) => n.map((x) => x.dataset.color));
  const three = await list();
  ok(three.length === 3, 'the dialog lists three colors: ' + three);
  await page.screenshot({ path: path.join(OUT, '01-colors.png') });
  await page.fill('dialog.mc-dialog [data-color-name="#c0392b"]', 'Filament <1>');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f = path.join(DL, 'colors-keep.3mf'); await dl.saveAs(f);
  const m = unzipModel(f);
  ok(count(m, /<object /g) === 2 && count(m, /<base /g) === 3 && count(m, /<basematerials/g) === 1 && m.includes('name="Red box"') && m.includes('name="Blue box"') && m.includes('name="Filament &lt;1&gt;"'), '3MF keep: two named objects, three bases in one group, the typed name — objects ' + count(m, /<object /g) + ', bases ' + count(m, /<base /g));
  ok(count(m, /<triangle [^>]*p1=/g) > 0 && count(m, /<triangle [^>]*p1=/g) < count(m, /<triangle /g), 'the painted patch has its own per-triangle property, the rest of the object has none');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-merge]', { timeout: 120000 });
  await page.selectOption('dialog.mc-dialog [data-print-merge]', '2');
  ok((await list()).length === 2, 'merge down to 2 lists two colors');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f2 = path.join(DL, 'colors-merge2.3mf'); await dl2.saveAs(f2);
  const m2 = unzipModel(f2);
  ok(count(m2, /<base /g) === 2 && count(m2, /<object /g) === 2, '3MF merged: two bases, two objects');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-merge]', { timeout: 120000 });
  ok(await page.$eval('dialog.mc-dialog [data-print-merge]', (s) => s.value) === '2', 'the choice is remembered');
  await page.click('dialog.mc-dialog [data-print-color-mode="one"]');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f3 = path.join(DL, 'colors-one.3mf'); await dl3.saveAs(f3);
  const m3 = unzipModel(f3);
  ok(!m3.includes('basematerials') && count(m3, /<object /g) === 2, '3MF one color: no color records, objects kept');
  await page.evaluate(() => { localStorage.removeItem('mc.print3mf.colors'); localStorage.removeItem('cc.print.spools'); });

  // ---- MW.1446: My spools
  console.log('\n== My spools (' + await machine(page) + ')');
  const D = 'dialog.mc-dialog ';
  const openWin = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector(D + '[data-print-color-box]', { timeout: 120000 }); };
  const bases = (x) => [...x.matchAll(/<base name="([^"]*)" displaycolor="(#[0-9A-F]{6})FF"/g)].map((q) => q[1] + '=' + q[2]).sort();
  const down = async (name) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(D + 'button[data-key="3mf"]')]); const f = path.join(DL, name); await d.saveAs(f); return bases(unzipModel(f)); };
  const near = () => page.$$eval(D + 'li[data-color]', (n) => Object.fromEntries(n.map((x) => [x.dataset.color, (x.querySelector('[data-spool-near]')?.dataset.spoolNear || '') + ' ' + (x.querySelector('[data-spool-near]')?.textContent.trim() || '')])));
  const addSpool = async (name, color) => { await page.fill(D + '[data-spool-add] [data-spool-field="name"]', name); await page.fill(D + '[data-spool-add] [data-spool-field="color"]', color); await page.click(D + '[data-spool-add-go]'); };
  await openWin();
  ok((await page.$$(D + '[data-spool-near]')).length === 0 && (await page.$$(D + '[data-spool-grid]')).length === 0 && await page.$eval(D + '[data-spool-body]', (e) => e.hidden), 'no spools: the fold is closed and nothing else is new');
  const before = await list();
  await page.click(D + '[data-spool-fold]');
  await addSpool('Signal red', '#d0302a'); await addSpool('Jet black', '#101010');
  let n = await near();
  ok(n['#c0392b'].startsWith('close') && n['#c0392b'].includes('Signal red') && n['#2b5fbd'].startsWith('far'), 'nearest spool beside each color: ' + JSON.stringify(n));
  await addSpool('Chalk white', '#f4f4f1');
  n = await near();
  ok(n['#f4f4f1'].startsWith('same') && n['#f4f4f1'].includes('Chalk white'), 'a color equal to a spool says same');
  const snapN = await page.$eval(D + '[data-spool-snap]', (e) => e.dataset.spoolSnap);
  ok(snapN === '1', 'the snap button counts the one color it will change: ' + snapN);
  await page.screenshot({ path: path.join(OUT, '10-spools.png') });
  await page.click(D + '[data-spool-snap]');
  ok((await list()).includes('#d0302a') && !(await list()).includes('#c0392b') && (await list()).includes('#2b5fbd'), 'after the snap the list shows the spool color, the far one stays: ' + await list());
  ok(await page.$eval(D + '[data-color-name="#d0302a"]', (e) => e.value) === 'Signal red' && await page.$eval(D + '[data-spool-left]', (e) => e.dataset.spoolLeft) === '#2b5fbd', 'the name box holds the spool name; the line lists the color left alone');
  await page.screenshot({ path: path.join(OUT, '11-snapped.png') });
  const snapped = await down('spools-snap.3mf');
  ok(snapped.join() === '#2b5fbd=#2B5FBD,Chalk white=#F4F4F1,Signal red=#D0302A', '3MF holds the spool colors and names: ' + snapped);
  await openWin();
  ok((await list()).includes('#d0302a'), 'the snap is remembered');
  await page.click(D + '[data-spool-undo]');
  ok(JSON.stringify((await list()).sort()) === JSON.stringify([...before].sort()), 'undo puts the colors of the file back: ' + await list());
  const undone = await down('spools-undo.3mf');
  ok(undone.join() === '#2b5fbd=#2B5FBD,#c0392b=#C0392B,#f4f4f1=#F4F4F1', 'the download has the first colors: ' + undone);

  console.log('\n== the grid, filament numbers');
  await openWin();
  await page.click(D + '[data-spool-pick] >> nth=0');
  ok((await page.textContent(D + '[data-spool-said]')).includes('Click a color'), 'a square with no color chosen says what to do');
  await page.click(D + '[data-color-name="#2b5fbd"]');
  await page.click(D + '[data-spool-grid] button[aria-label="Jet black"]');
  ok((await list()).includes('#101010') && !(await list()).includes('#2b5fbd') && (await list()).includes('#c0392b'), 'a square gives that one color the spool: ' + await list());
  await page.hover(D + '[data-spool-grid] button[aria-label="Jet black"]');
  await page.waitForTimeout(600);
  console.log('  tip: ' + await page.evaluate(() => document.querySelector('.tooltip')?.textContent || '(native title: ' + document.querySelector('[data-spool-pick]').title + ')'));
  await page.screenshot({ path: path.join(OUT, '12-grid.png') });
  await page.click(D + '[data-spool-undo]');
  ok((await list()).includes('#2b5fbd'), 'undo takes the hand pick back');

  console.log('\n== two colors to one spool');
  await page.click(D + 'button[data-key="cancel"]');
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(map[Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k))]);
    window.modelcraft.model.change('second red', (mm) => { const insts = [...mm.root.insts.values()]; const d = mm.defs.get(insts[0].def); M.paintFaces(d, [[...d.faces.keys()][0]], '#cb3329'); });
    window.modelcraft.host.changed?.();
  });
  await openWin();
  await page.fill(D + '[data-color-filament="#c0392b"]', '3'); await page.fill(D + '[data-color-filament="#cb3329"]', '2');
  const four = (await list()).length;
  await page.click(D + '[data-spool-snap]');
  ok(four === 4 && (await list()).length === 3 && (await page.textContent(D + '[data-spool-joined="#d0302a"]')).includes('print as one'), 'two reds become one: ' + await list());
  ok(await page.$eval(D + '[data-color-filament="#d0302a"]', (e) => e.value) === '2', 'the joined color keeps the lower filament number');
  await page.screenshot({ path: path.join(OUT, '13-joined.png') });
  const [dj] = await Promise.all([page.waitForEvent('download'), page.click(D + 'button[data-key="3mf"]')]);
  const fj = path.join(DL, 'spools-joined.3mf'); await dj.saveAs(fj);
  const order = [...unzipModel(fj).matchAll(/<base name="([^"]*)"/g)].map((q) => q[1]);
  ok(order.length === 3 && order[1] === 'Signal red', 'one base for both reds, in filament place 2: ' + order);
  await openWin();
  await page.click(D + '[data-spool-undo]');
  const back = await page.$$eval(D + '[data-color-filament]', (q) => Object.fromEntries(q.map((x) => [x.dataset.colorFilament, x.value])));
  ok(back['#c0392b'] === '3' && back['#cb3329'] === '2', 'undo: the numbers are still on the colors of the file ' + JSON.stringify(back));

  console.log('\n== CSV and reload');
  await page.click(D + '[data-spool-fold]');
  const [dc] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-spool-save]')]);
  const csv = fs.readFileSync(await dc.path(), 'utf8');
  ok(csv.startsWith('\ufeffName,Color,Maker,Material\r\n') && csv.includes('Signal red,#d0302a'), 'Save as CSV: ' + JSON.stringify(csv));
  while (await page.locator(D + '[data-spool-delete]').count()) await page.locator(D + '[data-spool-delete]').first().click();
  ok((await page.$$(D + '[data-spool-near]')).length === 0 && (await page.$$(D + '[data-spool-grid]')).length === 0, 'the list deleted: the window is as with no spools');
  await page.setInputFiles(D + '[data-spool-file]', { name: 'my-spools.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector(D + '[data-spool]');
  ok((await page.$$(D + '[data-spool]')).length === 3, 'Read a CSV: the list is back');
  await page.fill(D + '[data-spool] >> nth=0 >> [data-spool-field="name"]', 'Signal red 2'); await page.press(D + '[data-spool] >> nth=0 >> [data-spool-field="name"]', 'Tab');
  ok((await near())['#c0392b'].includes('Signal red 2'), 'a changed name shows beside the color');
  await page.screenshot({ path: path.join(OUT, '14-list.png') });
  await page.reload({ waitUntil: 'networkidle' });
  await buildTwo(page);
  await openWin();
  ok((await page.textContent(D + '[data-spool-fold]')).includes('(3)') && (await near())['#c0392b'].includes('Signal red 2'), 'after a reload the list is still there');
  await page.click(D + 'button[data-key="cancel"]');
  await page.evaluate(() => { localStorage.removeItem('mc.print3mf.colors'); localStorage.removeItem('cc.print.spools'); });
  const bad = problems.filter((p) => !/status of 429/.test(p));
  if (bad.length !== problems.length) console.log('  note: ' + (problems.length - bad.length) + ' rate-limit (429) console lines set aside');
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  console.log(problems.join('\n'));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed${remote ? '' : ' (VPS)'} — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
