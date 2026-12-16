#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-params.mjs — 0.15 MW.690 on the page as it ships (https://getcadcraft.com/lab/partcraft): a plate with an
 * Emboss from picture parameter `logo` holding two SVGs, built through the UI (Parameters tab, file chooser, the Source row);
 * the choice switched in the table and put back by one Undo; save and reopen; a sweep over `logo`; a Follows formula; a cut;
 * a sketch insert that swaps; a picture name in a formula refused; the same cut with Exact Solids. No console errors.
 *   tools/gpu-remote/run.sh --session mw690 --lab -- tools/partcraft-test/browser-picture-params.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw690');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

const SVG = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10">${body}</svg>`;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mw690-'));
const file = (name, text) => { const p = path.join(DIR, name); fs.writeFileSync(p, text); return p; };
const SQUARE = file('square.svg', SVG('<rect x="0" y="0" width="10" height="10"/>'));
const TRIANGLE = file('triangle.svg', SVG('<path d="M0 10 L10 10 L0 0 Z"/>'));

const browser = await launch({ webgl: true });
const problems = [];
async function newPage({ exact = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((on) => { try {
    localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off');
    const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; localStorage.setItem(k, JSON.stringify(p));
    if (on) localStorage.setItem('partcraft.exactKernel', '/assets/vendor/replicad-opencascadejs/current/replicad_single.js'); else localStorage.removeItem('partcraft.exactKernel');
  } catch { /* no storage */ } }, exact);
  const page = await ctx.newPage();
  // the site's library sign-in calls can be rate-limited (429) when many test pages load from one address: not this feature
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) { const p = new URL(r.url()).pathname; console.log('       (http ' + r.status() + ' ' + p + ')'); if (r.status() !== 429 || !p.startsWith('/api/')) problems.push('http ' + r.status() + ' ' + p); } });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate((e) => (e ? window.partcraft.exactReady() : window.partcraft.built()), exact);
  return page;
}

let page = await newPage();
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(350); await pc(() => window.partcraft.built()); };
const vol = async () => { await settle(); return pc(() => window.partcraft.regen.stats.volume); };
const status = () => page.textContent('[data-status]');
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.message).join(' | '));
const tab = async (n) => { await page.click('#pc-tab-' + n); await page.waitForTimeout(150); };
const choose = async (label) => { await page.selectOption('[data-pic-choose="logo"]', { label }); await settle(); };
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const depth = () => pc(() => window.partcraft.undoDepth);
const pickFile = async (click, p) => { const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click(click)]); await ch.setFiles(p); await settle(); };

const plate = () => pc(async () => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Plate'), front = { kind: 'base', name: 'front' };
  const a = S.newSketch(); S.addRect(a, [-40, -20], [40, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 6 });
  const b = S.newSketch(); S.addRect(b, [-30, -8], [-10, 8]);
  P.addFeature(part, 'sketch', { plane: front, sketch: b });
  return P.toJSON(part);
});

try {
  console.log('\n== MW.690 picture parameter — ' + await machine(page));
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), await plate()); await settle();
  const base = await vol();
  ok(near(base, 19200), 'the plate: 80 x 40 x 6 = 19200 (' + base + ')');

  console.log('== 1. the parameter, in the table');
  await tab('params');
  await page.fill('[data-pic-new]', 'logo');
  await pickFile('[data-pic-new-add]', SQUARE);
  await pickFile('[data-pic-add="logo"]', TRIANGLE);
  const pp = await pc(() => window.partcraft.part.picParams?.[0]);
  ok(pp && pp.name === 'logo' && pp.items.map((x) => x.name).join() === 'square,triangle' && pp.chosen === 1, 'logo holds square and triangle; the one just added is chosen');
  ok(await page.locator('[data-pic-thumb="logo"]').count() === 1, 'its thumbnail is shown');
  ok(await pc(() => { const i = document.querySelector('[data-pic-thumb="logo"]'); return i.complete && i.naturalWidth > 0; }), 'and the picture loads');
  await choose('square');

  console.log('== 1. emboss from it');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(500);
  const [x, y] = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(20, 10, 6).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; });
  await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="emboss"]'); await settle();
  await tab('props');
  const eid = await pc(() => window.partcraft.part.features.at(-1).id);
  ok(await pc(() => window.partcraft.part.features.at(-1).type === 'emboss'), 'Emboss added on the plate\'s front face');
  await page.selectOption(`[data-pic-source="${eid}"]`, 'logo'); await settle();
  ok((await pc(() => window.partcraft.part.features.at(-1).picture)) === 'logo' && !(await bad()), 'Source: Picture: logo ' + await bad());
  const sq = await vol();
  ok(near(sq - base, 256), `the square is fitted into the 20 x 16 box, proportions kept: +256 (${sq - base})`);
  ok(await page.locator(`[data-pic-source-note="${eid}"]`).count() === 1, 'the panel says how the drawing is fitted');
  await pc(() => window.partcraft.view.view('iso')); await shot('01-emboss-square');

  console.log('== 1. switch the choice, one Undo');
  await tab('params');
  const d0 = await depth();
  await choose('triangle');
  const tri = await vol();
  ok(near(tri - base, 128), `choosing triangle in the table changes the emboss: +128 (${tri - base})`);
  ok(await depth() === d0 + 1, 'one undo step');
  await shot('02-emboss-triangle');
  await undo();
  ok(near(await vol(), sq) && (await pc(() => window.partcraft.part.picParams[0].chosen)) === 0, 'one Undo puts the square back');
  ok((await page.locator('[data-pic-choose="logo"] option:checked').textContent()) === 'square', 'and the chooser shows it');

  console.log('== 2. save, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), pc(() => { window.showSaveFilePicker = undefined; return window.partcraft.savePart(); })]);
  const saved = fs.readFileSync(await dl.path(), 'utf8'), j = JSON.parse(saved);
  ok(j.picParams?.[0].items.length === 2 && j.version >= 76, `saved: both drawings, file version ${j.version}`);
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved); await settle();
  await tab('params');
  ok((await page.locator('[data-pic-choose="logo"] option').allTextContents()).join() === 'square,triangle' && near(await vol(), sq), 'reopened: both drawings, same part');

  console.log('== 2. a sweep over logo');
  await page.click('[data-sweep-open]'); await page.waitForSelector('[data-psweep][open]');
  await page.selectOption('[data-psw-param="0"]', 'logo');
  ok(/square, triangle/.test(await page.textContent('[data-psw-pictures="0"]')) && /2/.test(await page.textContent('[data-psw-count]')), 'the dialog says every drawing is built: ' + await page.textContent('[data-psw-count]'));
  await page.click('[data-psw-run]');
  await page.waitForFunction(() => document.querySelectorAll('[data-psw-row]').length === 2 && !document.querySelector('[data-psw-run]').disabled, null, { timeout: 60000 });
  const rows = await pc(() => [...document.querySelectorAll('[data-psw-row]')].map((tr) => [tr.querySelector('[data-psw-value="logo"]').textContent, tr.querySelector('[data-psw-col="volume"]')?.textContent, !!tr.querySelector('img')]));
  ok(rows.map((r) => r[0]).join() === 'square,triangle' && near(+rows[0][1].replace(/[^\d.]/g, ''), sq) && near(+rows[1][1].replace(/[^\d.]/g, ''), tri) && rows.every((r) => r[2]), 'one result per picture: ' + JSON.stringify(rows));
  await shot('03-sweep');
  await page.check('[data-psw-pick="1"]');
  ok(await page.isDisabled('[data-psw-config]') && /drawing/.test(await page.getAttribute('[data-psw-config]', 'title')), 'Save as configuration is off, with why');
  await page.click('[data-psw-apply]'); await settle();
  await page.click('[data-psw-close]');
  ok(near(await vol(), tri) && (await pc(() => window.partcraft.part.picParams[0].chosen)) === 1, 'Apply chooses that drawing');
  await undo();

  console.log('== a condition');
  await tab('params');
  await page.fill('[data-new-name]', 'wide'); await page.fill('[data-new-expr]', '40'); await page.press('[data-new-expr]', 'Enter'); await settle();
  await page.fill('[data-pic-follow="logo"]', 'if(wide > 50, 2, 1)'); await page.press('[data-pic-follow="logo"]', 'Enter'); await settle();
  ok(near(await vol(), sq) && await page.isDisabled('[data-pic-choose="logo"]'), 'wide 40: the first; the chooser shows the formula\'s pick');
  await page.fill('[data-var="wide"] td:nth-child(2) input', '60'); await page.press('[data-var="wide"] td:nth-child(2) input', 'Enter'); await settle();
  ok(near(await vol(), tri) && (await page.locator('[data-pic-choose="logo"] option:checked').textContent()) === 'triangle', 'wide 60: the triangle, and the part rebuilds');
  await page.fill('[data-pic-follow="logo"]', ''); await page.press('[data-pic-follow="logo"]', 'Enter'); await settle();
  ok(near(await vol(), tri) && !(await page.isDisabled('[data-pic-choose="logo"]')), 'formula cleared: the drawing in use stays, the chooser is free');

  console.log('== not a number');
  await page.fill('[data-new-name]', 'n2'); await page.fill('[data-new-expr]', 'logo + 1'); await page.press('[data-new-expr]', 'Enter'); await settle();
  ok(/picture parameter/.test(await status()) && !(await pc(() => window.partcraft.part.params.vars.some((v) => v.name === 'n2'))), 'a variable using it is refused: ' + (await status()).trim());
  await page.click('.pc-tree [data-id="f2"]'); await tab('props');
  await page.fill('[data-param-key="f2.depth"]', '=logo'); await page.press('[data-param-key="f2.depth"]', 'Enter'); await settle();
  ok(/picture parameter/.test(await status()) && !(await pc(() => (window.partcraft.part.params.links || []).length)), 'and as a depth');
  await tab('params');
  await page.click('[data-pic-delete="logo"]'); await settle();
  ok(/used by/i.test(await status()) && (await pc(() => window.partcraft.part.picParams.length)) === 1, 'a used parameter is not deleted: ' + (await status()).trim());

  console.log('== a cut');
  await pc((t) => window.partcraft.openText(t, 'Cut.partcraft.json'), await plate()); await settle();
  await tab('params'); await page.fill('[data-pic-new]', 'logo'); await pickFile('[data-pic-new-add]', SQUARE); await pickFile('[data-pic-add="logo"]', TRIANGLE); await choose('square');
  const cutJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const part = P.readPart(P.toJSON(window.partcraft.part));
    P.addFeature(part, 'extrude', { sketch: 'f3', op: 'cut', end: 'blind', depth: 2, reverse: true });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Cut.partcraft.json'), cutJson); await settle();
  const before = await vol();
  const cid = await pc(() => window.partcraft.part.features.at(-1).id);
  await page.click(`.pc-tree [data-id="${cid}"]`); await tab('props');
  await page.selectOption(`[data-pic-source="${cid}"]`, 'logo'); await settle();
  const cutSq = await vol();
  ok(near(base - cutSq, 512) && !(await bad()), `the cut takes the square drawing: 256 x 2 (${base - cutSq}; before ${base - before}) ${await bad()}`);
  await tab('params'); await choose('triangle');
  ok(near(base - await vol(), 256), 'and the triangle: 128 x 2');
  await shot('04-cut');

  console.log('== sketch insert');
  await pc((t) => window.partcraft.openText(t, 'Ins.partcraft.json'), await plate()); await settle();
  await tab('params'); await page.fill('[data-pic-new]', 'logo'); await pickFile('[data-pic-new-add]', SQUARE); await pickFile('[data-pic-add="logo"]', TRIANGLE); await choose('square');
  await pc(() => window.partcraft.editSketch('f3')); await page.waitForTimeout(500);
  await tab('props');
  const n0 = await pc(() => window.partcraft.part.features[2].sketch.entities.filter((e) => e.type === 'line').length);
  await page.click('[data-pic-insert]'); await page.waitForTimeout(300);
  const at = await pc(() => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), p = e.toScreen([-25, -5]); return [r.left + p[0], r.top + p[1]]; });
  await page.mouse.move(at[0], at[1]); await page.waitForTimeout(150); await page.mouse.click(at[0], at[1]); await settle();
  const ins = await pc(() => { const sk = window.partcraft.part.features[2].sketch; return { lines: sk.entities.filter((e) => e.type === 'line').length, slot: sk.pictures?.[0] }; });
  ok(ins.slot?.param === 'logo' && ins.lines === n0 + 4, `the square's curves are in the sketch and linked (${ins.lines - n0} lines)`);
  ok(await page.locator('[data-pic-unlink]').count() === 1, 'the panel says the curves follow logo');
  await shot('05-sketch-insert');
  await pc(() => window.partcraft.exitSketch()); await settle();
  await tab('params'); await choose('triangle');
  const sw = await pc(() => { const sk = window.partcraft.part.features[2].sketch; return { lines: sk.entities.filter((e) => e.type === 'line').length, slot: sk.pictures?.[0] }; });
  ok(sw.lines === n0 + 3 && Math.abs(sw.slot.cx - ins.slot.cx) < 1e-9 && sw.slot.w === ins.slot.w, 'choosing the triangle swaps the curves in the same place: ' + (sw.lines - n0) + ' lines');
  await undo();
  ok((await pc(() => window.partcraft.part.features[2].sketch.entities.filter((e) => e.type === 'line').length)) === n0 + 4, 'one Undo: the square again');
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));

  console.log('== Exact Solids: the cut');
  problems.length = 0;
  page = await newPage({ exact: true });
  await pc((t) => window.partcraft.openText(t, 'Cut.partcraft.json'), cutJson.replace('"reverse": true', '"reverse": true, "picture": "logo"')); await settle();
  const ex = await vol();
  ok(await pc(() => window.partcraft.useExact) && near(base - ex, 512) && !(await bad()), `Exact Solids builds the pictured cut: ${base - ex} ${await bad()}`);
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL (stopped) ' + e.stack); try { await shot('failed'); } catch { /* no page */ } }
await browser.close();
fs.rmSync(DIR, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
