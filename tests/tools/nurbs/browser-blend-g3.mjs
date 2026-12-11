#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-blend-g3.mjs — MW.421: Surfaces › Blend curve with G3 / G4 at each end, in the real lab pages (run on ws11a):
 *   tools/gpu-remote/run.sh --session mw421 --lab -- tools/nurbs/browser-blend-g3.mjs [modelcraft|partcraft]
 * Two arcs of different radius with a gap: G3 at both ends (report says G3 each end, degree 7), G2 on the same pair (report G2 only),
 * G4 at one end and G1 at the other, the bulge note, Undo. No console errors.
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const apps = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a)); if (!apps.length) apps.push('partcraft');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
for (const app of apps) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 4\d\d/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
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
    await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => /\/surfaces-pc\.js/.test(e.name)), null, { timeout: 90000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    session = 'window.__pcS.session';
  }
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
  const E = (expr) => page.evaluate('(() => { const s = ' + session + ', N = s.N; return ' + expr + '; })()');
  await E('(s.load(null), true)');
  console.log('  machine: ' + await machine(page));
  await page.evaluate((sess) => {
    const s = () => eval(sess);
    window.__arc = (c, r, a0, a1, name) => { const S = s(), N = S.N; const g = N.curve.arc([c[0], c[1], 0], [Math.cos(a0), Math.sin(a0), 0], [-Math.sin(a0), Math.cos(a0), 0], r, 0, a1 - a0); const r2 = N.doc.add(S.doc, 'curve', g, { name }); S.push(r2.doc, 'test'); return r2.id; };
  }, session);
  // arc 1: radius 20 ending at (20, 0) heading +y ; arc 2: radius 35, starting 25 mm further out
  const a = await page.evaluate(() => window.__arc([0, 0], 20, -Math.PI / 2, 0, 'arc small'));
  const b = await page.evaluate(() => window.__arc([60, 0], 35, Math.PI, Math.PI * 1.25, 'arc large'));
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const setOpt = (name, v) => page.selectOption(`[data-nurbs-opt="${name}"]`, v, { timeout: 8000 });
  const blend = async (c1, c2, bulge) => {
    await E("(s.start('curve.blend'), true)");
    await page.waitForSelector('[data-nurbs-need]');
    console.log('  items: ' + await E('JSON.stringify(s.doc.items.map((i) => [i.id, i.kind]))'));
    console.log('  picks on page: ' + (await page.$$eval('[data-nurbs-pick]', (e) => e.map((x) => x.dataset.nurbsPick))).join(' '));
    await page.click(`[data-nurbs-pick="${a}.end"]`); await page.click(`[data-nurbs-pick="${b}.start"]`);
    await page.evaluate(() => { for (const e of document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')) e.textContent = ''; });
    await setOpt('continuity', c1); await setOpt('continuityB', c2);
    if (bulge) { await page.fill('[data-nurbs-opt="bulge"]', bulge); await page.dispatchEvent('[data-nurbs-opt="bulge"]', 'change'); }
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => /First end/.test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), null, { timeout: 30000 });
    return note();
  };
  const choices = await page.evaluate(() => null); void choices;
  await page.click('[data-nurbs-start="curve.blend"]');
  const lst = await page.$$eval('[data-nurbs-opt="continuity"] option', (o) => o.map((x) => x.value));
  const lstB = await page.$$eval('[data-nurbs-opt="continuityB"] option', (o) => o.map((x) => x.value));
  ok(lst.join() === 'G0,G1,G2,G3,G4' && lstB.join() === 'same,G0,G1,G2,G3,G4', app + ': Blend curve offers G0 to G4 for each end — ' + lst + ' | ' + lstB);
  const deg = () => E('N.doc.item(s.doc, s.doc.items.filter((i) => i.kind === "curve").at(-1).id).curve.deg');
  let line = await blend('G3', 'same');
  ok(/First end: reached G3/.test(line) && /Second end: reached G3/.test(line) && /Change of curvature along the arc/.test(line), app + ': G3 both ends — ' + line.slice(0, 420));
  ok(/held between 0\.4 and 1\.6/.test(line), app + ': the panel says the bulge is held for G3');
  ok((await deg()) === 7, app + ': the blend is degree 7');
  await page.screenshot({ path: 'tmp/blend-g3-' + app + '.png' });
  line = await blend('G2', 'same');
  ok(/First end: reached G2/.test(line) && /Second end: reached G2/.test(line) && !/Change of curvature along the arc/.test(line), app + ': G2 on the same pair reports G2, no G3 — ' + line.slice(0, 300));
  line = await blend('G4', 'G1');
  ok(/First end: reached G4/.test(line) && /Second end: reached G1/.test(line), app + ': G4 at one end and G1 at the other, each reported — ' + line.slice(0, 420));
  ok((await deg()) === 6, app + ': degree 6');
  const n = await E('s.doc.items.filter((i) => i.kind === "curve").length');
  await page.click('[data-nurbs-undo]');
  ok((await E('s.doc.items.filter((i) => i.kind === "curve").length')) === n - 1, app + ': Undo removes the blend');
  await ctx.close();
}
await browser.close();
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(fail ? 'FAILED — ' + pass + ' passed, ' + fail + ' failed' : 'ok — ' + pass + ' passed, 0 failed');
process.exit(fail ? 1 : 0);
