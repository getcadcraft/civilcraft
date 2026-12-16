#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/partcraft-test/several-data
/**
 * browser-several-files.mjs — MW.382 in the real /lab/partcraft page: File > Several files on a folder of three parts and one
 * assembly (fixtures-several.mjs writes it into several-data/ beforehand), the parts list and its CSV, Export all to a zip and
 * into a folder, a broken file, Cancel, and the open part unchanged.
 *   node tools/partcraft-test/fixtures-several.mjs tools/partcraft-test/several-data
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw382 --lab -- tools/partcraft-test/browser-several-files.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, 'several-data');
const SHOTS = path.resolve(HERE, '../../tmp/shots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

/** A folder with the four design files, and a second one with a broken file in it. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mw382-'));
const four = path.join(tmp, 'four'), bad = path.join(tmp, 'bad');
for (const dir of [four, bad]) { fs.mkdirSync(dir); for (const n of fs.readdirSync(DATA).filter((x) => x.endsWith('.json'))) fs.copyFileSync(path.join(DATA, n), path.join(dir, n)); }
fs.writeFileSync(path.join(bad, 'broken.partcraft.json'), '{"format":"partcraft","version":1, oops');

/** The entries of a stored zip → Map(name → Buffer). */
function unzip(buf) {
  const out = new Map();
  for (let at = 0; buf.readUInt32LE(at) === 0x04034b50;) {
    const method = buf.readUInt16LE(at + 8), size = buf.readUInt32LE(at + 18), n = buf.readUInt16LE(at + 26), x = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + n).toString(), from = at + 30 + n + x, data = buf.subarray(from, from + size);
    out.set(name, method === 8 ? zlib.inflateRawSync(data) : data);
    at = from + size;
  }
  return out;
}

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
// no native folder dialog (nobody can answer it): the page's own folder input is used, as in a browser without one
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); } catch { /* none */ } delete window.showDirectoryPicker; window.showDirectoryPicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const openDialog = async () => {
  await page.evaluate(() => document.querySelector('[data-cmd="several-files"]').click());
  await page.waitForSelector('dialog[data-several-files][open]');
};
const pickFolder = async (dir) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-sv-pick-folder]')]);
  await chooser.setFiles(dir);
  await page.waitForFunction(() => document.querySelectorAll('[data-sv-row]').length >= 4);
};
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-sv-row]')].map((r) => ({ name: r.dataset.svRow.split('/').pop(), kind: r.dataset.kind, state: r.dataset.state, text: r.textContent })));
const idle = () => page.waitForFunction(() => !document.querySelector('[data-sv-close]').hidden && !document.querySelector('[data-sv-report]').hidden, null, { timeout: 180000 });
const save = async (sel, file) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click(sel)]);
  const to = path.join(tmp, file); await dl.saveAs(to);
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(to) };
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  const before = await page.evaluate(() => JSON.stringify(window.partcraft.part));

  console.log('\n== 1. several files, the folder');
  await openDialog();
  await pickFolder(four);
  let r = await rows();
  ok(r.length === 4, 'four rows: ' + r.map((x) => x.name).join(', '));
  ok(r.filter((x) => x.kind === 'part').length === 3 && r.find((x) => x.name === 'stand.partcraft-asm.json')?.kind === 'assembly', 'kinds: ' + r.map((x) => x.kind).join());

  console.log('\n== 2. parts list and CSV');
  await page.click('[data-sv-list]');
  await idle();
  const table = await page.evaluate(() => [...document.querySelectorAll('[data-sv-table] tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim())));
  console.log('  table: ' + JSON.stringify(table));
  const col = (name) => table[0].indexOf(name), row = (n) => table.find((x) => x[1] === n);
  ok(row('Plate')?.[col('Total')] === '3' && row('Pin')?.[col('Total')] === '3' && row('Bracket')?.[col('Total')] === '1', 'the shared parts are summed over the assembly and their own files');
  ok(/Plate/.test(row('Plate')?.[col('Used in')]) && /Stand/.test(row('Plate')?.[col('Used in')]), '"used in" names the designs: ' + row('Plate')?.[col('Used in')]);
  await page.screenshot({ path: path.join(SHOTS, 'several-list.png') });
  await page.click('[data-sv-sort="qty"]');
  ok((await text('[data-sv-table] tbody tr td:nth-child(2)')) === 'Bracket', 'sorting by total puts the single bracket first');
  const csv = await save('[data-sv-csv]', 'list.csv');
  const lines = csv.bytes.toString('utf8').replace(/^﻿/, '').trim().split('\r\n');
  console.log('  ' + lines.join('\n  '));
  const q = (n) => lines.find((l) => l.split(',')[3] === n)?.split(',')[1];
  ok(q('Plate') === '3' && q('Pin') === '3' && q('Bracket') === '1' && /Used in,/.test(lines[0]), 'the CSV has the same numbers');

  console.log('\n== 3. export all: STEP, 3MF, drawing PDF to a zip');
  const zip = await save('[data-sv-export]', 'out.zip');
  await idle();
  const files = unzip(zip.bytes);
  console.log('  zip: ' + [...files.keys()].join(', '));
  for (const n of ['Plate.step', 'Plate.3mf', 'Plate.pdf', 'Pin.step', 'Pin.3mf', 'Bracket.step', 'Bracket.3mf', 'Stand.step', 'Stand.3mf']) ok(files.has(n), 'the zip holds ' + n);
  ok(!files.has('Pin.pdf') && !files.has('Bracket.pdf') && files.get('Plate.pdf')?.subarray(0, 4).toString() === '%PDF', 'a PDF only where there is a drawing');
  r = await rows();
  ok(/Skipped: Drawing PDF: this design has no drawing/.test(r.find((x) => x.name === 'pin.partcraft.json').text), 'the part with no drawing is listed as skipped for PDF');
  console.log('  ' + r.map((x) => x.name + ' [' + x.state + '] ' + x.text.slice(-200)).join('\n  '));
  await page.screenshot({ path: path.join(SHOTS, 'several-export.png') });
  ok(before === await page.evaluate(() => JSON.stringify(window.partcraft.part)), 'the open part is unchanged after the runs');

  console.log('\n== 4. a broken file');
  await page.click('[data-sv-close]');
  await openDialog();
  await pickFolder(bad);
  const zip2 = await save('[data-sv-export]', 'bad.zip');
  await idle();
  r = await rows();
  const b = r.find((x) => x.name === 'broken.partcraft.json');
  ok(b?.state === 'failed', 'the broken file is failed: ' + b?.text);
  ok(r.filter((x) => x.state !== 'failed').length === 4 && unzip(zip2.bytes).size === 9, 'the others are written: ' + unzip(zip2.bytes).size + ' files');
  const report = await save('[data-sv-report]', 'report.txt');
  ok(/broken\.partcraft\.json: failed/.test(report.bytes.toString('utf8')), 'the report names it');

  console.log('\n== 5. Cancel');
  await page.evaluate(() => {
    const dlg = document.querySelector('[data-several-files]');
    new MutationObserver((_, o) => { if (dlg.querySelector('[data-sv-row][data-state="done"], [data-sv-row][data-state="warning"]')) { o.disconnect(); dlg.querySelector('[data-sv-stop]').click(); } }).observe(dlg, { subtree: true, childList: true, attributes: true });
  });
  const zip3 = await save('[data-sv-export]', 'cancel.zip');
  await idle();
  r = await rows();
  const summary = await text('[data-sv-summary]');
  console.log('  ' + summary);
  ok(r.some((x) => x.state === 'notrun') && /Cancelled/.test(summary) && r.every((x) => x.state !== 'waiting') && unzip(zip3.bytes).size < 9 && unzip(zip3.bytes).size > 0, 'cancel stops after the current file and keeps what was written: ' + unzip(zip3.bytes).size);
  const report3 = (await save('[data-sv-report]', 'report3.txt')).bytes.toString('utf8');
  ok(/not run/.test(report3) && /Written: /.test(report3), 'the report says what was done');
  ok(before === await page.evaluate(() => JSON.stringify(window.partcraft.part)), 'the open part is unchanged');
  await page.click('[data-sv-close]');

  console.log('\n== into a folder (the page\'s own private folder stands in for the picked one)');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('mw382', { recursive: true }).catch(() => {});
    const dir = await root.getDirectoryHandle('mw382', { create: true });
    const h = await dir.getFileHandle('Plate.stl', { create: true }); const w = await h.createWritable(); await w.write('mine'); await w.close();
    window.showDirectoryPicker = async () => dir;
  });
  await openDialog();
  // picking the input files by the files button, since the folder button now opens the stand-in folder
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-sv-pick-files]')]);
  await chooser.setFiles([path.join(four, 'plate.partcraft.json')]);
  await page.waitForSelector('[data-sv-row]');
  for (const k of ['3mf', 'pdf', 'step']) await page.uncheck(`[data-sv-format="${k}"]`);
  for (const k of ['stl', 'dxf', 'flat']) await page.check(`[data-sv-format="${k}"]`);
  await page.check('[data-sv-out="folder"]');
  await page.click('[data-sv-export]');
  await idle();
  const inDir = await page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('mw382'); const out = {}; for await (const [n, h] of d.entries()) out[n] = (await h.getFile()).size; return out; });
  console.log('  folder: ' + JSON.stringify(inDir));
  ok(inDir['Plate.stl'] === 4 && inDir['Plate (2).stl'] > 100 && inDir['Plate.dxf'] > 100, 'written into the folder; what was there is not written over');
  ok(/not a sheet metal part/.test((await rows())[0].text), 'flat outline is skipped for a part that is not sheet metal');
  await page.click('[data-sv-close]');

  console.log('\n== flat outline of a sheet metal part, and an assembly drawing');
  await page.evaluate(() => { window.showDirectoryPicker = undefined; });
  await openDialog();
  const [more] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-sv-pick-files]')]);
  await more.setFiles(['tray.partcraft.json', 'drawn.partcraft-asm.json'].map((n) => path.join(DATA, 'more', n)));
  await page.waitForFunction(() => document.querySelectorAll('[data-sv-row]').length === 2);
  for (const k of ['3mf', 'step']) await page.uncheck(`[data-sv-format="${k}"]`);
  for (const k of ['pdf', 'dxf', 'flat']) await page.check(`[data-sv-format="${k}"]`);
  const zip4 = unzip((await save('[data-sv-export]', 'more.zip')).bytes);
  await idle();
  console.log('  zip: ' + [...zip4.keys()].join(', '));
  console.log('  ' + (await rows()).map((x) => x.name + ' [' + x.state + '] ' + x.text.slice(-260)).join('\n  '));
  ok(zip4.get('Tray.flat.dxf')?.toString().includes('SECTION') && zip4.has('Drawn.pdf') && zip4.get('Drawn.dxf')?.length > 1000 && !zip4.has('Drawn.flat.dxf'), 'flat outline of the sheet part; PDF and DXF of the assembly drawing');
  await page.screenshot({ path: path.join(SHOTS, 'several-more.png') });
  await page.click('[data-sv-close]');

  console.log('\n== the STEP opens again');
  fs.writeFileSync(path.join(tmp, 'Plate.step'), files.get('Plate.step'));
  await page.setInputFiles('input[data-file]', path.join(tmp, 'Plate.step'));
  const made = await page.waitForSelector('dialog[open] button[data-key="new"]', { timeout: 30000 }).then((x) => x.click()).then(() => true, () => false);
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'import') && window.partcraft.regen?.stats, null, { timeout: 30000 });
  await page.evaluate(() => window.partcraft.built());
  const vol = await page.evaluate(() => window.partcraft.regen.stats.volume);
  ok(Math.abs(vol - 80 * 50 * 6) < 1, 'the STEP from the run opens in PartCraft with the plate\'s volume: ' + vol + (made ? '' : ' (no dialog)'));
  ok(!problems.length, 'no console errors', problems.join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message)); console.log('  ' + problems.join('\n  '));
  await page.screenshot({ path: path.join(SHOTS, 'several-fail.png') }).catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
