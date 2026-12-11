#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-section.mjs — 0.14 MW.410 in the real pages /lab/modelcraft and /lab/partcraft, headless Chromium (run on the workstation:
 *   tools/gpu-remote/run.sh --session mw410 --lab -- tools/nurbs/browser-section.mjs [modelcraft|partcraft] ):
 * Surfaces › Solids › Box solid (100 × 60 × 40), Fillet between the top and the front face, radius 10:
 *   Circular (as before: curvature difference 0.1), Conic rho 0.5 / 0.3 / 0.7 (flatter and sharper, tangent angle under 0.1°),
 *   Curvature (curvature difference ~ 0), Two distances 10 / 20 with Conic (Circular greyed, the touch lines 10 and 20 from the edge),
 *   a radius changing 10 → 5 with Conic, four top edges with Conic, closed after each, Undo takes each back. No console errors.
 *   node tools/nurbs/browser-section.mjs [modelcraft|partcraft] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a));
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/section')));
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
  let session;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    session = 'window.modelcraft.surfaces.session';
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    session = 'window.__pcS.session';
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

  // the Section choice is in the form, with its rho box only for Conic
  await page.click('[data-nurbs-start="solid.fillet"]');
  ok(await page.isVisible('[data-nurbs-opt="section"]') && await page.isVisible('[data-nurbs-opt="distance2"]'), app + ': the form has Section and Second distance');
  ok(!(await page.isVisible('[data-nurbs-opt="rho"]')), app + ': no Rho box while the section is Circular');
  await sel('conic');
  ok(await page.isVisible('[data-nurbs-opt="rho"]'), app + ': the Rho box shows for Conic');
  await opt('distance2', '20');
  ok(await page.$eval('[data-nurbs-opt="section"] option[value="circular"]', (o) => o.disabled && !!o.title), app + ': with a second distance Circular is greyed, and says why');
  await S('(s.cancel(), true)');

  const circ = await fillet('circular r10', { radius: 10, section: 'circular' });
  ok(Math.abs(circ.curv - 0.1) < 0.002 && /circular/.test(circ.line), app + ': Circular: as before, curvature difference 0.1 (1 / radius)', String(circ.curv));
  ok(Math.abs((240000 - circ.vol) - 2146.0) / 2146.0 < 0.03, app + ': Circular removes about (1 − π/4)·100·100 = 2146 mm³', String(240000 - circ.vol));
  await undo();
  const v = {};
  for (const rho of [0.5, 0.3, 0.7]) {
    const r = await fillet('conic rho ' + rho, { radius: 10, section: 'conic', rho });
    v[rho] = r.vol;
    ok(/conic/.test(r.line) && r.line.includes('rho ' + rho) && r.ang < 0.1, app + ': Conic rho ' + rho + ': the card names the section and rho, tangent angle under 0.1°', String(r.ang));
    await undo();
  }
  ok(v[0.3] < v[0.5] && v[0.5] < v[0.7], app + ': flatter at 0.3 (more removed), sharper at 0.7: volumes ' + [0.3, 0.5, 0.7].map((x) => v[x].toFixed(1)).join(' < '));
  const cu = await fillet('curvature r10', { radius: 10, section: 'curvature' });
  ok(cu.curv < 1e-4 && /curvature/.test(cu.line), app + ': Curvature: curvature difference near 0 (Circular shows 0.1)', String(cu.curv));
  await undo();
  const tw = await fillet('two distances 10 and 20 conic', { radius: 10, distance2: 20, section: 'conic' });
  ok(/reaching 10 mm on the first face and 20 mm on the second/.test(tw.line), app + ': Two distances: the card says it reaches 10 and 20');
  // closed form: the parabola (rho 0.5) between the faces and the corner leaves one third of the triangle 10 · 20 / 2 = 100 mm², times 100 mm
  ok(Math.abs((240000 - tw.vol) - 100 * 100 / 3) / (100 * 100 / 3) < 0.03, app + ': Two distances 10 and 20 with rho 0.5 remove 100·100/3 = 3333 mm³ (the round reaches 10 and 20)', String(240000 - tw.vol));
  await undo();
  const va = await fillet('radius 10 to 5 conic', { radius: 10, radius2: 5, section: 'conic', rho: 0.5 }, { wait: /Section:/ });
  ok(/10 to 5 mm/.test(va.line), app + ': a radius changing 10 → 5 with Conic: built, the card says both', va.line.slice(0, 120));
  await undo();
  const four = await fillet('four top edges conic', { radius: 8, section: 'conic', rho: 0.5 }, { cmd: 'solid.fillet_edges', picks: [f[1], f[2], f[1], f[3], f[1], f[4], f[1], f[5]], wait: /edges rounded in one step/ });
  ok(/4 edges rounded in one step/.test(four.line), app + ': four top edges with Conic: built — ' + four.line.slice(0, 200));
  ok((await S('s.doc.solids[0].faces.length')) === 10, app + ': one solid of 10 faces');
  await undo();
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
