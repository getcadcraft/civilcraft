#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-swap.mjs — 0.14 MW.545 (built on the MW.410 test) in the real pages /lab/modelcraft and /lab/partcraft, headless Chromium (run on the workstation:
 *   tools/gpu-remote/run.sh --session mw545 --lab -- tools/nurbs/browser-swap.mjs [modelcraft|partcraft] ):
 * Surfaces › Solids › Box solid, Fillet top/front, Conic, radius 4 and second distance 10: focus on each box tints its face and shows
 * the number; Swap sides makes the boxes 10 and 4 (the picked faces keep their order), the round then reaches 10 on the first face.
 *   node tools/nurbs/browser-swap.mjs [modelcraft|partcraft] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a));
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/swap')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];

async function run(app) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  let session, display;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    session = 'window.modelcraft.surfaces.session'; display = 'window.modelcraft.surfaces.display';
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    session = 'window.__pcS.session'; display = 'window.__pcS.display';
  }
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
  console.log('  machine: ' + await machine(page).catch(() => '?'));
  const S = (expr) => page.evaluate('(() => { const s = ' + session + '; return ' + expr + '; })()');
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const sel = (v) => page.selectOption('[data-nurbs-opt="section"]', v);
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const volume = () => S('s.N.solid.mesh(s.doc, s.doc.solids[0].id).report.volume');
  await S('(s.load(null), true)');
  await page.click('[data-nurbs-start="solid.box"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid="b1"]');
  const f = await S('s.doc.solids[0].faces');   // z0, z1 (top), y0 (front), y1, x0, x1
  const pickAll = async (ids) => { for (const id of ids) await page.click(`[data-nurbs-pick="${id}"]`); };
  const nSeen = async () => (await note()).length;
  // one fillet: choose, fill, run, wait for a new result line; returns { line, vol, curv, ang }
  const fillet = async (label, o, { cmd = 'solid.fillet', picks = [f[1], f[2]], wait = /Section:/ } = {}) => {
    await page.click(`[data-nurbs-start="${cmd}"]`);
    await pickAll(picks);
    if (o.distance2 !== undefined) await opt('distance2', String(o.distance2));
    if (o.section) await sel(o.section);
    if (o.rho !== undefined) await opt('rho', String(o.rho));
    await opt('radius', String(o.radius));
    if (o.radius2 !== undefined) await opt('radius2', String(o.radius2));
    await page.click('[data-nurbs-run]');
    await page.waitForFunction((w) => new RegExp(w).test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), wait.source, { timeout: 120000 });
    const line = await note(), vol = await volume();
    const curv = parseFloat((line.match(/Curvature difference across the touch lines: ([0-9.eE+-]+)/) || [])[1]);
    const ang = parseFloat((line.match(/within ([0-9.eE+-]+)°/) || [])[1]);
    console.log('  ' + label + ': volume ' + vol.toFixed(2) + ', curvature difference ' + curv + ', angle ' + ang + ' — ' + line.slice(0, 420));
    await page.screenshot({ path: path.join(OUT, app + '-' + label.replace(/\W+/g, '-') + '.png') });
    ok(/close again/.test(line) && (await S('s.doc.solids.length')) === 1, app + ': ' + label + ': the solid closes again (the card says so), one solid');
    return { line, vol, curv, ang };
  };
  const undo = async () => { await page.click('[data-nurbs-undo]'); };

  const extra = () => page.evaluate('(() => { const e = ' + display + '.extra.children; return { tints: e.filter((o) => o.userData.nurbsSide).map((o) => o.userData.nurbsSide), labels: e.filter((o) => o.userData.nurbsSideLabel).length }; })()');
  await page.click('[data-nurbs-start="solid.fillet"]');
  for (const id of [f[1], f[2]]) await page.click(`[data-nurbs-pick="${id}"]`);
  ok(await page.isDisabled('[data-nurbs-swap-sides]'), app + ': Swap sides is greyed while the second distance is 0');
  await opt('section', 'conic').catch(() => {}); await page.selectOption('[data-nurbs-opt="section"]', 'conic');
  await opt('radius', '4'); await opt('distance2', '10');
  ok(!(await page.isDisabled('[data-nurbs-swap-sides]')), app + ': Swap sides is enabled with a second distance of 10');
  // focus: the face of each number is tinted, the number drawn on it
  await page.focus('[data-nurbs-opt="radius"]');
  let e1 = await extra();
  ok(e1.tints.length === 1 && e1.tints[0] === f[1] && e1.labels === 1, app + ': focus on the radius box: the first face is tinted with its number', JSON.stringify(e1));
  await page.focus('[data-nurbs-opt="distance2"]');
  let e2 = await extra();
  ok(e2.tints.length === 1 && e2.tints[0] === f[2] && e2.labels === 1, app + ': focus on the second distance: the second face is tinted with its number', JSON.stringify(e2));
  await page.screenshot({ path: path.join(OUT, app + '-focus-second.png') });
  await page.evaluate(() => document.activeElement.blur());
  ok((await extra()).tints.length === 0, app + ': nothing tinted once no box has focus');
  const run1 = async (label) => {
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => /Section:/.test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
    const line = await note(), vol = await volume();
    console.log('  ' + label + ': volume ' + vol.toFixed(2) + ' — ' + line.slice(0, 300));
    await page.screenshot({ path: path.join(OUT, app + '-' + label + '.png') });
    return { line, vol };
  };
  const before = await run1('before-swap');
  ok(/reaching 4 mm on the first face and 10 mm on the second/.test(before.line), app + ': before: the round reaches 4 on the first face and 10 on the second');
  await page.click('[data-nurbs-undo]');
  await page.click('[data-nurbs-start="solid.fillet"]');
  for (const id of [f[1], f[2]]) await page.click(`[data-nurbs-pick="${id}"]`);
  await page.selectOption('[data-nurbs-opt="section"]', 'conic');
  await opt('radius', '4'); await opt('distance2', '10');
  await page.click('[data-nurbs-swap-sides]');
  const vals = await page.evaluate(() => [document.querySelector('[data-nurbs-opt="radius"]').value, document.querySelector('[data-nurbs-opt="distance2"]').value]);
  ok(vals[0] === '10' && vals[1] === '4', app + ': Swap sides: the boxes read 10 and 4', JSON.stringify(vals));
  ok((await S('[s.picks[0].id, s.picks[1].id]')).join() === [f[1], f[2]].join(), app + ': the picked faces keep their order');
  const after = await run1('after-swap');
  ok(/reaching 10 mm on the first face and 4 mm on the second/.test(after.line), app + ': after: the round reaches 10 on the first face and 4 on the second');
  ok(Math.abs(after.vol - before.vol) / before.vol < 1e-3 && /close again/.test(after.line), app + ': the solid closes again; volume equals the mirrored round', after.vol + ' vs ' + before.vol);
  await page.click('[data-nurbs-undo]');
  ok((await S('s.doc.solids[0].faces.length')) === 6, app + ': Undo brings the sharp box back');
  await ctx.close();
}

try {
  for (const app of APPS.length ? APPS : ['partcraft', 'modelcraft']) await run(app);
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
