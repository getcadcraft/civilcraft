#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-surfaces-arc3.mjs — 0.16 MW.1089 on /lab/modelcraft: Surfaces › Arc through three points and Line between two points, typed points.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1089b --lab --timeout 600 -- tools/modelcraft-test/browser-surfaces-arc3.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const note = () => page.$$eval('[data-nurbs-panel] .nui-note[aria-live], [data-nurbs-panel] .nui-error', (n) => n.map((x) => x.textContent).join(' | '));
const pts = async (list) => { await page.fill('[data-nurbs-points]', list.join('\n')); await page.dispatchEvent('[data-nurbs-points]', 'change'); };
try {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
  await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await page.click('[data-nurbs-open]');
  await page.waitForSelector('[data-nurbs-panel]');
  await page.click('[data-nurbs-start="curve.arc3"]');
  await pts(['0, 0, 0', '10, 0, 10', '20, 0, 0']);
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  let said = await note();
  ok(/Radius 10 mm, center 10, 0, 0, angle 180°, length 31\.4159 mm/.test(said), 'arc: ' + said);
  await page.click('[data-nurbs-start="curve.line"]');
  await pts(['0, 0, 0', '10, 20, 30']);
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  said = await note();
  ok(/Length 37\.4166 mm/.test(said), 'line: ' + said);
  const n = await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.filter((i) => i.kind === 'curve').length);
  ok(n === 2, 'two curves in the document');
  await page.click('[data-nurbs-start="curve.arc3"]');
  await pts(['0, 0, 0', '5, 5, 5', '10, 10, 10']);
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  ok(/do not make an arc/.test(await note()), 'three points on a line refused');
  ok(!problems.length, 'no console errors: ' + problems.slice(0, 3).join(' / '));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); console.log(problems.join(' / ')); }
await browser.close();
console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
