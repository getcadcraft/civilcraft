#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-overview.mjs: MW.758 on the page as it ships (https://getcadcraft.com/lab/partcraft): Export › Print overview.
 * An assembly of a spacer placed four times and a base once, then with a rail longer than the bed; printer, material and quality
 * changed; the CSV read back; Cancel; the add-on offered when it is off; the bodies of a part. The real slicer on its worker.
 *   tools/gpu-remote/run.sh --session mw758 --lab -- tools/partcraft-test/browser-print-overview.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const F = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-print-overview.json'), 'utf8'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw758-'));
const workers = [];
page.on('worker', (w) => workers.push(w.url()));
const refused = [];
page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + r.url()); });
// the slicing thread answers back: count what the page's own workers report as finished
await ctx.addInitScript(() => { const W = window.Worker; window.__sliced = 0; window.Worker = class extends W { constructor(u, o) { super(u, o); this.addEventListener('message', (e) => { if (e.data?.type === 'done' && e.data.result?.stats) window.__sliced++; }); } }; });

const openAsm = async (text) => { await pc((t) => window.partcraft.openText(t, 'Shelf.partcraft-asm.json'), text); await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const command = async () => { await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-print-overview"]'); };
const done = () => page.waitForFunction(() => { const w = document.querySelector('[data-po-work]'); return w && !w.disabled && document.querySelector('[data-po-table]') && !document.querySelector('[data-po-out]').dataset.poStale; }, null, { timeout: 180000 });
const table = () => pc(() => ({
  rows: [...document.querySelectorAll('[data-po-row]')].map((r) => ({ state: r.dataset.poState, seconds: +r.dataset.poSeconds, grams: +r.dataset.poGrams, count: +r.dataset.poCount, cells: [...r.children].slice(1).map((c) => c.textContent) })),
  total: (() => { const r = document.querySelector('[data-po-total]'); return r && { seconds: +r.dataset.poSeconds, grams: +r.dataset.poGrams, cells: [...r.children].slice(1).map((c) => c.textContent) }; })(),
  head: [...document.querySelectorAll('[data-po-table] thead th')].slice(1).map((c) => c.textContent),
  left: [...document.querySelectorAll('[data-po-left]')].map((e) => e.textContent).join(' '),
}));
const sum = (t, k) => t.rows.filter((r) => r.state === 'ok').reduce((a, r) => a + r[k] * r.count, 0);
const rowOf = (t, name) => t.rows.find((r) => r.cells[0] === name);
const rework = async () => { await page.click('[data-po-work]'); await done(); return table(); };
const close = async () => { await page.click('dialog button[data-key="cancel"]'); await page.waitForSelector('[data-po-window]', { state: 'detached' }); };

try {
  await ctx.addInitScript(() => {
    localStorage.setItem('cc-autofocus', 'off');
    localStorage.setItem('partcraft.printlists', JSON.stringify({ printers: [{ name: 'Shop mini', bed: [120, 120, 120], nozzles: [0.4], kind: 'filament' }], materials: [{ name: 'Shop PETG', kind: 'PETG', density: 1270, price: 25 }] }));
  });
  await h.open();
  await openAsm(F.two);

  // the add-on is off (the harness turns it off): the command offers to add it
  await command();
  await page.waitForSelector('dialog button[data-key="add"]', { timeout: 15000 });
  ok(/Add the 3D Print add-on/.test(await page.locator('dialog[open]').last().textContent()), 'with the add-on off the command offers to add it');
  await page.click('dialog button[data-key="add"]');
  await page.waitForSelector('[data-po-window]', { timeout: 60000 });
  await done();
  let t = await table();
  console.log('  head: ' + t.head.join(' | '));
  for (const r of [...t.rows, t.total]) console.log('  row: ' + r.cells.join(' | '));
  ok(t.rows.length === 2 && rowOf(t, 'Spacer').count === 4 && rowOf(t, 'Base').count === 1, 'two lines, quantities 4 and 1');
  ok(t.rows.every((r) => r.state === 'ok' && r.seconds > 0 && r.grams > 0), 'time and grams on each line');
  ok(t.total.seconds === sum(t, 'seconds') && Math.abs(t.total.grams - sum(t, 'grams')) < 0.05, 'totals are each times quantity: ' + t.total.seconds + ' s, ' + t.total.grams + ' g');
  ok(await pc(() => [...document.querySelectorAll('[data-po-row] canvas')].every((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v))), 'every line has a picture');
  const sliced = await pc(() => window.__sliced);
  ok(sliced === 2, 'each different part sliced once, on a worker: ' + sliced);
  await shot('mw758-overview');
  const first = t;

  // material and printer change: stale until worked out again
  await page.selectOption('[data-po-material]', 'list:Shop PETG');
  ok(await page.locator('[data-po-csv]').isDisabled() && /settings changed/i.test(await page.locator('[data-po-status]').textContent()), 'a changed setting marks the figures old');
  t = await rework();
  ok(rowOf(t, 'Base').cells[2] === 'Shop PETG' && rowOf(t, 'Base').grams > rowOf(first, 'Base').grams && /^\d+\.\d\d$/.test(t.total.cells[9]), 'another material: grams ' + rowOf(first, 'Base').grams + ' → ' + rowOf(t, 'Base').grams + ', cost total ' + t.total.cells[9]);
  await page.selectOption('[data-po-quality]', 'fine');
  t = await rework();
  ok(rowOf(t, 'Base').seconds > rowOf(first, 'Base').seconds, 'finer layers take longer: ' + rowOf(first, 'Base').seconds + ' → ' + rowOf(t, 'Base').seconds);
  const petg = t;
  // a printer of the person's whose 120 mm bed takes both; then the CSV
  await page.selectOption('[data-po-printer]', 'list:Shop mini');
  t = await rework();
  ok(t.rows.every((r) => r.state === 'ok') && t.rows.length === petg.rows.length, 'another printer: worked out again');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-po-csv]')]);
  const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f);
  const csv = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').trim().split('\r\n').map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '')));
  console.log('  csv: ' + dl.suggestedFilename() + '\n    ' + csv.map((l) => l.join(' | ')).join('\n    '));
  const want = [t.head, ...t.rows.map((r) => r.cells), t.total.cells];
  ok(JSON.stringify(csv.slice(0, want.length)) === JSON.stringify(want), 'the CSV holds the same texts as the table');
  await close();

  // a part larger than the bed
  await openAsm(F.rail);
  await command(); await page.waitForSelector('[data-po-window]'); await page.selectOption('[data-po-printer]', 'slicer:medium'); t = await rework();
  const rail = rowOf(t, 'Rail');
  ok(rail.state === 'too_big' && /Does not fit the bed/.test(rail.cells[10]) && /Rail/.test(t.left), 'the rail is marked: ' + rail.cells[10] + ' / ' + t.left);
  ok(t.total.seconds === sum(t, 'seconds') && t.total.cells[1] === '5', 'totals leave it out: ' + t.total.cells.join(' | '));
  await shot('mw758-too-big');
  await close();

  // Cancel, with the page answering while it slices
  await openAsm(F.tower);
  await command(); await page.waitForSelector('[data-po-window]');
  // Fine is still chosen from before
  await page.waitForFunction(() => /Slicing part/.test(document.querySelector('[data-po-status]')?.textContent || '') || !document.querySelector('[data-po-cancel]')?.hidden, null, { timeout: 30000 });
  await page.waitForFunction(() => /Tower/.test(document.querySelector('[data-po-status]')?.textContent || ''), null, { timeout: 60000 });
  const t0 = Date.now(); await pc(() => new Promise((r) => requestAnimationFrame(() => r()))); const lag = Date.now() - t0;
  ok(!(await page.locator('[data-po-cancel]').isHidden()) && lag < 2000, 'progress and Cancel show, the page answers (' + lag + ' ms)');
  await page.click('[data-po-cancel]');
  await page.waitForFunction(() => !document.querySelector('[data-po-work]').disabled, null, { timeout: 10000 });
  ok(/cancelled/i.test(await page.locator('[data-po-status]').textContent()), 'Cancel stops it');
  await close();

  // the bodies of a part (Exact Solids keeps them apart): two equal blocks and a different one
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true, print3d: true }; p.off = { ...(p.off || {}) }; delete p.off.print3d; delete p.off['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  await ctx.addInitScript(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); if (p.off) delete p.off.print3d; p.on = { ...(p.on || {}), 'exact-solids': true, print3d: true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await pc((x) => window.partcraft.openText(x, 'Trio.partcraft.json'), F.trio);
  await page.waitForFunction(() => window.partcraft.regen?.bodies?.length === 3 && window.partcraft.regen.faceBody, null, { timeout: 90000 });
  await command(); await page.waitForSelector('[data-po-window="part"]'); await done();
  t = await table();
  for (const r of [...t.rows, t.total]) console.log('  row: ' + r.cells.join(' | '));
  ok(t.rows.length === 2 && t.rows.map((r) => r.count).sort().join() === '1,2' && t.total.cells[1] === '3' && t.total.seconds === sum(t, 'seconds'), 'a multi-body part: identical bodies share a line');
  await close();
} catch (e) { ok(false, 'threw: ' + e.stack); await shot('mw758-fail').catch(() => {}); }
const bad = h.problems.filter((p) => !/favicon/.test(p));
console.log('  refused: ' + (refused.join('\n') || 'none'));
console.log('  console errors: ' + (bad.length ? bad.join('\n') : 'none'));
await h.finish();
