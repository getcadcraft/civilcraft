#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: testfiles/pmi-native
/**
 * browser-mw953-native-pmi.mjs — the toleranced dimensions Inventor and Creo parts store (NIST test models), in the real /lab/partcraft page.
 *   tools/gpu-remote/run.sh --session mw953 --lab -- tools/partcraft-test/browser-mw953-native-pmi.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLES = path.join(REPO, 'testfiles/pmi-native');
const SHOTS = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw953/shots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

const browser = await launch({});
let ctx, page;
const problems = [];
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const wait = (ms) => page.waitForTimeout(ms);
const built = () => page.waitForFunction(() => window.partcraft && !window.partcraft.inflight, null, { timeout: 90000 }).catch(() => {});

async function fresh() {
  if (ctx) { await ctx.close(); await new Promise((r) => setTimeout(r, 8000)); }
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-newhere', 'skipped'], ['cc-fit', 'never'], ['cc-tours', 'off']]) localStorage.setItem(k, v); } catch { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (/tolerances were not read/.test(m.text())) problems.push('console: ' + m.text()); });
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 });
  await built();
}
const closeDialogs = async () => { for (let i = 0; i < 3; i++) { const b = page.locator('dialog[open] button[data-key="cancel"], dialog[open] button[data-key="ok"], dialog[open] button[data-key="close"]').first(); if (!(await b.count())) return; await b.click().catch(() => {}); await wait(400); } };

async function openPart(file) {
  await fresh();
  await page.setInputFiles('[data-file]', path.join(SAMPLES, file));
  await page.waitForSelector('dialog[open] button[data-key="new"], dialog[open] button[data-key="cancel"]', { timeout: 150000 });
}
const said = async () => (await page.locator('dialog[open]').first().innerText()).replace(/\s+/g, ' ');
async function take() {
  await page.click('dialog[open] button[data-key="new"]');
  await wait(1000);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.pmi, null, { timeout: 90000 });
  await built(); await wait(1500);
}
const state = () => page.evaluate(() => {
  const w = window.partcraft, faces = w.regen.faces;
  const type = (ref) => faces.find((f) => f.name === ref.name)?.type;
  return {
    notes: (w.part.annotations || []).map((a) => ({ kind: a.kind, mode: a.mode, val: a.val, plus: a.plus, minus: a.minus, from: a.from, lost: !!a.lost, faces: (a.refs || []).map((r) => type(r.ref || r)) })),
    pmi: w.part.pmi,
    tree: [...document.querySelectorAll('.pc-node[data-annot-item] .pc-node-name')].map((x) => x.textContent),
    rows: [...document.querySelectorAll('.pc-node[data-pmi-callout] .pc-node-name')].map((x) => x.textContent),
    left: document.querySelector('[data-pmi-left]')?.textContent || '',
    symbols: document.querySelectorAll('.pc-annot-layer [data-annot-id]').length,
    report: (w.part.openReport?.items || []).map((i) => i.text || i.message || '').filter((s) => /Toleranced|Not read/.test(s)),
    status: document.querySelector('[data-status]')?.textContent || '',
  };
});
const kept = () => page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const w = window.partcraft, b = P.readPart(P.toJSON(w.part)); return { n: (b.annotations || []).filter((a) => a.from === 'file').length, all: (w.part.annotations || []).length, list: (b.pmi?.list || []).length, left: (b.pmi?.left || []).length }; }).catch((e) => ({ e: e.message }));
/** Add the part's annotations to each main view of the drawing → { notes, dims }. */
async function place() {
  await page.evaluate(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await wait(1500);
  await closeDialogs();
  const said = [];
  for (const view of ['front', 'top', 'right']) {
    // a click just inside the view's own box selects it, as a person does
    const box = await page.locator(`rect.pc-sheet-view[data-view="${view}"]`).first().boundingBox();
    if (!box) { said.push(view + ': no view'); continue; }
    await page.mouse.click(box.x + 4, box.y + 4); await wait(800);
    if (await page.evaluate(() => window.partcraft.drawing.view) !== view) { said.push(view + ': not selected'); continue; }
    const btn = page.locator('[data-props] [data-draw="view-annotations"]');
    if (!(await btn.count())) { said.push(view + ': no button'); continue; }
    await btn.click(); await wait(1500);
    said.push(view + ': ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent || ''));
  }
  const d = await page.evaluate(() => { const x = window.partcraft.part.drawing || {}; return { notes: (x.notes || []).map((n) => ({ kind: n.kind, char: n.char, tol: n.tol, view: n.view, src: n.src })), dims: (x.dims || []).map((q) => ({ type: q.type, tol: q.tol, view: q.view, src: q.src })) }; });
  return { ...d, said };
}

try {
  if (!process.env.MW953_INV_SKIP && process.argv.includes('inv')) {
  console.log('== Inventor CTC-01');
  await openPart('INV_nist_ctc_01_asme1_2021.ipt');
  console.log('       box: ' + (await said()));
  await take();
  const s = await state();
  console.log('       report: ' + s.report.join(' | '));
  console.log('       status: ' + s.status);
  console.log('       tree: ' + s.tree.join('; '));
  console.log('       listed: ' + s.rows.join(' | '));
  console.log('       notes: ' + JSON.stringify(s.notes));
  ok(s.notes.length === 1 && s.notes[0].from === 'file' && !s.notes[0].lost && Math.abs(s.notes[0].val - 25) < 0.01 && s.notes[0].plus === 0.15 && s.notes[0].minus === -0.15 && s.notes[0].faces[0] === 'cylinder', '⌀25 ±0.15 is on its hole', JSON.stringify(s.notes));
  ok(s.symbols === 1 && s.tree.length === 1, `drawn on the model and listed in the tree (${s.symbols}, ${s.tree.length})`);
  ok(s.rows.length === 6 && ['⌀35 34.8 … 35.2', '⌀35 +0.2/-0', '⌀35 +0/-0.2', '⌀20 +0.05/-0.1', '⌀20 +0.1/-0.05', '60° ±0.5'].every((x) => s.rows.includes(x)), 'the other six are listed with their numbers', s.rows.join(' | '));
  ok(/does not say which face: 6/.test(s.left), 'the tree says why', s.left);
  ok(s.report.some((r) => /read from the file: 7\. On faces: 1\. Listed only: 6/.test(r)) && s.report.some((r) => /tolerance frames: 4; datum flags: 2/.test(r)), 'the Open report states what was read and not read', s.report.join(' | '));
  await shot('inv01-model');
  const k = await kept();
  ok(k.n === 1 && k.list === 6 && k.left === 3, 'saved and read again', JSON.stringify(k));
  const p = await place();
  console.log('       ' + p.said.join(' | '));
  ok(p.dims.some((d) => d.type === 'diameter' && d.tol && d.src), 'the drawing has the toleranced diameter', JSON.stringify(p.dims));
  await shot('inv01-drawing');

  }
  for (const [file, label] of [['nist_ctc_01_creo10.prt', 'CTC-01'], ['nist_ctc_03_creo10.prt', 'CTC-03'], ['nist_ftc_10_creo10.prt', 'FTC-10']]) {
    console.log('== Creo ' + label);
    await openPart(file);
    if (!(await page.locator('dialog[open] button[data-key="new"]').count())) { const w = await said(); console.log('       refused: ' + w.slice(-900)); if (label === 'CTC-01') ok(false, 'the Creo part opens'); continue; }
    await take();
    const s = await state();
    console.log('       report: ' + s.report.join(' | '));
    console.log('       listed: ' + s.rows.join(' | '));
    console.log('       notes: ' + JSON.stringify(s.notes));
    await shot('creo-' + label);
    if (label !== 'CTC-01') continue;
    ok(s.notes.length === 1 && s.notes[0].from === 'file' && !s.notes[0].lost && Math.abs(s.notes[0].val - 25) < 0.01 && s.notes[0].plus === 0.15 && s.notes[0].faces[0] === 'cylinder', 'Creo: ⌀25 ±0.15 is on its hole', JSON.stringify(s.notes));
    ok(s.rows.length === 7 && s.rows.filter((r) => r === '⌀35 34.8 … 35.2').length === 2 && s.rows.includes('⌀20 +0.05/-0.1') && s.rows.includes('60° ±0.5'), 'Creo: the other seven are listed with their numbers', s.rows.join(' | '));
    ok(s.report.some((r) => /read from the file: 8\. On faces: 1\. Listed only: 7/.test(r)), 'Creo: the Open report states the counts', s.report.join(' | '));
  }
} catch (err) {
  fail++; console.log('  FAIL ' + (err.stack || err.message));
  if (page) await shot('failed').catch(() => {});
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 6).join(' | '));
console.log(`browser-mw953: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
