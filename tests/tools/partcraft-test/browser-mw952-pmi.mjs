#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tmp/mw952/samples
/**
 * browser-mw952-pmi.mjs — tolerances stored in STEP AP242 files (public NIST test models) on the model, in the real /lab/partcraft page:
 * the flatness frame and toleranced diameters on the right faces with the file's numbers, the tree lists them, the drawn callouts,
 * placing into a drawing view gives editable symbols, save and reopen keeps them.
 *   tools/gpu-remote/run.sh --session mw952 --lab -- tools/partcraft-test/browser-mw952-pmi.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLES = path.join(REPO, 'tmp/mw952/samples');
const SHOTS = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw952/shots');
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

async function open(file) {
  await fresh();
  await page.setInputFiles('[data-file]', path.join(SAMPLES, file));
  await page.waitForSelector('dialog [data-mesh-import]', { timeout: 150000 });
  await page.click('dialog[open] button[data-key="new"]');
  await wait(1000);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.pmi, null, { timeout: 90000 });
  await built(); await wait(1200);
}
const state = () => page.evaluate(() => {
  const w = window.partcraft, faces = w.regen.faces;
  const kindOf = (ref) => { const r = faces.filter((f) => f.name === ref.name); return r.map((f) => f.type)[0]; };
  return {
    notes: (w.part.annotations || []).map((a) => ({ id: a.id, kind: a.kind, char: a.char, tol: a.tol, mode: a.mode, val: a.val, plus: a.plus, minus: a.minus, from: a.from, lost: !!a.lost, face: a.on ? kindOf(a.on.ref) : a.refs && kindOf(a.refs[0].ref) })),
    drawn: w.part.pmi.drawn.length, left: w.part.pmi.left,
    tree: [...document.querySelectorAll('.pc-node[data-annot-item] .pc-node-name')].map((x) => x.textContent),
    symbols: document.querySelectorAll('.pc-annot-layer [data-annot-id]').length,
    lines: [...document.querySelectorAll('.pc-pmi-line')].filter((p) => (p.getAttribute('d') || '').length > 5).length,
    report: (w.part.openReport?.items || []).map((i) => i.text || i.message || '').filter((s) => /From the file|Not read/.test(s)),
  };
});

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
  for (const file of ['nist_ftc_11_asme1_ap242-e2.stp', 'nist_ctc_03_asme1_ap242-e2.stp']) {
    console.log('== ' + file);
    await open(file);
    const s = await state();
    console.log('       status/report: ' + s.report.join(' | '));
    console.log('       tree: ' + s.tree.join('; '));
    const flat = s.notes.find((n) => n.char === 'flatness');
    const want = file.includes('ftc_11') ? { flat: 0.3, dia: 32, pm: 0.3 } : { flat: 0.127, dia: 38.1, pm: 0.127 };
    ok(flat && flat.tol === want.flat && flat.face === 'plane' && !flat.lost, `the flatness frame ${want.flat} is on a flat face`, JSON.stringify(flat));
    const dia = s.notes.find((n) => n.kind === 'dim' && n.mode === 'diameter' && Math.abs(n.val - want.dia) < 0.01);
    ok(dia && Math.abs(dia.plus - want.pm) < 1e-6 && Math.abs(Math.abs(dia.minus) - want.pm) < 1e-6 && dia.face === 'cylinder', `diameter ${want.dia} ±${want.pm} is on a round face`, JSON.stringify(dia));
    ok(s.tree.length === s.notes.length && s.notes.every((n) => n.from === 'file'), `the tree lists all ${s.notes.length}`);
    ok(s.symbols === s.notes.length, `every one is drawn on the model (${s.symbols})`);
    ok(s.drawn > 0 && await page.locator('.pc-node[data-pmi-item]').count() === s.drawn, `the ${s.drawn} drawn callouts are listed`);
    await shot(file.slice(0, 11) + '-model');
    await page.click('[data-pmi-act="all"]'); await wait(900);
    const all = await state();
    ok(all.lines === all.drawn, `Also draw shows every drawn callout (${all.lines} of ${all.drawn})`);
    await shot(file.slice(0, 11) + '-lines');
    await page.click('[data-pmi-act="show"]'); await wait(600);
    ok((await state()).lines === 0, 'the eye hides the drawn callouts');
    await page.click('[data-pmi-act="show"]'); await wait(300); await page.click('[data-pmi-act="all"]'); await wait(300);
    const kept = await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const w = window.partcraft, b = P.readPart(P.toJSON(w.part)); return { n: (b.annotations || []).filter((a) => a.from === 'file').length, all: w.part.annotations.length, drawn: b.pmi?.drawn.length }; }).catch((e) => ({ e: e.message }));
    ok(kept.n === kept.all && kept.drawn === s.drawn, 'saved and read again: the same annotations and callouts', JSON.stringify(kept));
    const p = await place();
    console.log('       ' + p.said.join(' | '));
    ok(p.notes.some((n) => n.char === 'flatness' && n.tol === want.flat), 'the drawing has the flatness frame as a symbol', JSON.stringify(p.notes.slice(0, 8)));
    ok(p.dims.some((d) => d.type === 'diameter' && d.tol && d.src), 'the drawing has a toleranced diameter dimension', JSON.stringify(p.dims));
    await shot(file.slice(0, 11) + '-drawing');
  }
  console.log('== datum-19000.sldprt');
  await fresh();
  await page.setInputFiles('[data-file]', path.join(SAMPLES, 'datum-19000.sldprt'));
  await page.waitForSelector('dialog [data-sw-report]', { timeout: 150000 });
  const report = await page.textContent('dialog [data-sw-report]');
  ok(/Stored callouts read: 2/.test(report) && /not listed as callouts: 10/.test(report), 'the Open report says how many callouts were read and what was not', report.slice(0, 600));
  await shot('sldprt-report');
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await wait(1000);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.pmi, null, { timeout: 90000 });
  await built(); await wait(1500); await closeDialogs();
  const rows = await page.$$eval('.pc-node[data-pmi-callout] .pc-node-name', (l) => l.map((x) => x.textContent));
  ok(rows.length === 2 && rows[0].startsWith('⌀5 (5.03') && /Ra 1\.6/.test(rows[1]), 'the tree lists them: ' + rows.join(' | '));
  await shot('sldprt-tree');
} catch (err) {
  fail++; console.log('  FAIL ' + (err.stack || err.message));
  if (page) await shot('failed').catch(() => {});
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 6).join(' | '));
console.log(`browser-mw952: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
