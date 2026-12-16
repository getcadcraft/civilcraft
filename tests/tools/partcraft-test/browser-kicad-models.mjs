#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-kicad-models.mjs — 0.15 on /lab/partcraft, real clicks: Open a .kicad_pcb, the part-models offer (Skip is the default and keeps the boxes);
 * a folder with two STEP files of ours: two parts become models (top side turned, back side hanging under the board), two stay boxes and are listed;
 * save and reopen keeps the models; one Undo puts the boxes back. Default (mesh) kernel; the Exact Solids add-on is not used by this reader.
 *   tools/gpu-remote/run.sh --session mw879 --lab -- tools/partcraft-test/browser-kicad-models.mjs
 */
// gpu-with: tools/partcraft-test/kicad-step-fixture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { boxStep, MODEL_BOARD } from './kicad-step-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-kicad-models');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); delete window.showOpenFilePicker; delete window.showSaveFilePicker; } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = []; let n429 = 0;
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() < 400) return; if (r.status() === 429) { n429++; return; } if (!/addons\/print3d\/lang\//.test(r.url())) problems.push('http ' + r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const fresh = async () => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.partcraft && window.partcraft.built, null, { timeout: 120000 });
  await page.evaluate(() => window.partcraft.built());
};
const summary = () => page.evaluate(() => { const p = window.partcraft; return { types: p.part.features.map((f) => f.type + ':' + f.name), vol: p.regen.stats?.volume, bbox: p.regen.stats?.bbox, bad: [...p.regen.results.values()].filter((r) => r.status !== 'ok').length }; });
const imports = (s) => s.types.filter((x) => x.startsWith('import:')).map((x) => x.slice(7));
const head = () => page.$eval('dialog[open] #pc-ask-h', (e) => e.textContent);
const okBtn = () => page.click('dialog[open] button[data-key="cancel"]');
const openBoard = async () => {
  await page.setInputFiles('[data-file]', { name: 'demo.kicad_pcb', mimeType: 'text/plain', buffer: Buffer.from(MODEL_BOARD) });
  await page.waitForSelector('dialog[open] #pc-ask-h');
  ok(/demo\.kicad_pcb as a part/.test(await head()), 'the board report opens: ' + (await head()));
  await okBtn();
  await page.waitForSelector('dialog[open] [data-kicad-models]');
};

// a folder of ours on disk: the folder input takes a directory path
const dir = path.join(OUT, 'models');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
for (const [name, body] of [['r_0805.step', boxStep('r', [-1, -0.5, 0], [1, 0.5, 0.6])], ['JACK.stp', boxStep('jack', [0, -1, 0], [4, 1, 3])], ['soic8.wrl', '#VRML V2.0 utf8\n'], ['readme.txt', 'x']]) fs.writeFileSync(path.join(dir, name), body);
try {
  await fresh();
  console.log(await machine(page));
  // ---- 1: Skip (the default) keeps the boxes
  await openBoard();
  ok(/Part models for demo/.test(await head()) && (await page.isVisible('dialog[open] [data-kicad-folder]')) && (await page.isVisible('dialog[open] [data-kicad-files]')), 'the offer: ' + (await head()) + ', with Choose part models folder / Choose model files');
  ok((await page.evaluate(() => document.activeElement?.textContent)) === 'Skip', 'Skip is the focused default');
  await shot('01-offer');
  await okBtn();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.partcraft.built());
  const boxes = await summary();
  ok(imports(boxes).length === 0 && boxes.bad === 0 && boxes.types.filter((x) => x.startsWith('extrude:')).length === 5, 'Skip: the board and a box per part (no models): ' + boxes.types.length + ' features');

  // ---- 2: the folder
  await fresh();
  await openBoard();
    await page.setInputFiles('dialog[open] [data-kicad-folder-input]', dir);
  await page.waitForFunction(() => /Part models for/.test(document.querySelector('dialog[open] #pc-ask-h')?.textContent || '') && /Placed/.test(document.querySelector('dialog[open] .pc-dialog-text')?.textContent || ''), null, { timeout: 90000 });
  const rep = await page.$eval('dialog[open] .pc-dialog-text', (e) => e.textContent);
  ok(/Placed 2 parts as models from 2 STEP files/.test(rep) && /Left as boxes \(2\)/.test(rep) && /U1 \(only a \.wrl/.test(rep) && /X1 \(the footprint names no model\)/.test(rep), 'the report: ' + rep.slice(0, 260));
  await shot('02-report');
  await okBtn();
  await page.evaluate(() => window.partcraft.built());
  const s1 = await summary();
  ok(imports(s1).join() === 'R1,J1' && s1.bad === 0, 'R1 and J1 are imported solids, every feature rebuilds: ' + s1.types.join(' '));
  const want = 50 * 30 * 1.6 + 1.2 + 24 + 6 * 4 * 2 + 2 * 2 * 2.5;
  ok(s1.vol && Math.abs(s1.vol / want - 1) < 0.01, `volume ${s1.vol && s1.vol.toFixed(1)} (expect about ${want.toFixed(1)}: board + two models + two boxes)`);
  ok(s1.bbox && near(s1.bbox.min[1], -4.6) && near(s1.bbox.max[1], 2.5), 'the back-side model hangs 4.6 mm under the top face: ' + JSON.stringify(s1.bbox));
  // the model sits where it should: R1 on the top face at x 19.5..20.5 (a vertical slice would need the mesh; the volume above and the bbox are the check, and the sketch of its box is gone)
  ok(!(s1.types.includes('extrude:R1') || s1.types.includes('extrude:J1')), 'the boxes of R1 and J1 are replaced');
  const status = await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  ok(/2 parts placed as models, 2 stay boxes/.test(status), 'status: ' + status.trim());
  await shot('03-models');

  // ---- 3: save and reopen
  await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.__saved = P.toJSON(window.partcraft.part); await window.partcraft.openText(P.toJSON(P.newPart('Other')), 'Other.partcraft.json'); await window.partcraft.built(); });
  await page.evaluate(async () => { await window.partcraft.openText(window.__saved, 'demo.partcraft.json'); await window.partcraft.built(); });
  const s2 = await summary();
  ok(imports(s2).join() === 'R1,J1' && s2.bad === 0 && near(s2.vol, s1.vol, 0.5), 'saved and reopened: the models are still there, volume ' + (s2.vol && s2.vol.toFixed(1)));

  // ---- 4: one Undo, right after placing
  await fresh();
  await openBoard();
  await page.setInputFiles('dialog[open] [data-kicad-folder-input]', dir);
  await page.waitForFunction(() => /Placed/.test(document.querySelector('dialog[open] .pc-dialog-text')?.textContent || ''), null, { timeout: 90000 });
  await okBtn();
  await page.evaluate(() => window.partcraft.built());
  ok(imports(await summary()).length === 2, 'placed again');
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.partcraft.built());
  const s4 = await summary();
  ok(imports(s4).length === 0 && s4.types.filter((x) => x.startsWith('extrude:')).length === 5 && s4.bad === 0, 'one Undo: the boxes are back, no models: ' + s4.types.length + ' features');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
  if (n429) console.log('  (' + n429 + ' lines with status 429 set aside)');
} catch (e) { fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); try { await shot('failed'); } catch { /* page gone */ } }
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
