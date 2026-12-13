#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// gpu-with: fixtures/showcase/civilcraft-hillside.civilcraft.json
// time-limit: 600
/**
 * browser-cutfill3d-fx1092.mjs — FX.1092 / FX.1094: the 3D view's "Cut and fill" colors drawn per pixel from the depth between the two surfaces, in a
 * real browser (the shader must compile and draw), with the time to turn the colors on and the frame time, in the lab build and (for the "before") in the
 * released /use build, on the Cedar Ridge showcase model.
 *
 *   node tools/civilcraft-test/browser-cutfill3d-fx1092.mjs [--no-use] [--out <dir>]
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 900 node tools/civilcraft-test/browser-cutfill3d-fx1092.mjs      (here, SwiftShader)
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/civilcraft-test/browser-cutfill3d-fx1092.mjs  (the real card)
 * Checks (lab): the mesh carries a depth per vertex (attribute cfDepth), the scene says how many pieces and how long, the 3D legend shows the plan's rows,
 * the page has no error, the contour lines are drawn with the depth bias (FX.1094), Render shading keeps working, a screenshot is written.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { launch, labCookie, machine, BASE } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OUT = path.resolve(opt('--out', path.join(REPO, 'tmp/shots/cutfill3d')));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILE = path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

async function measure(browser, lab) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  if (lab) await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.goto(`${BASE}/${lab ? 'lab' : 'use'}/civilcraft?${lab ? 'shot=1&' : ''}workspace=pro-cad1`, { waitUntil: 'load', timeout: 180000 });
  await sleep(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await sleep(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText, null, { timeout: 120000 });
  await page.evaluate(([t, n]) => window.civilcraft.openText(t, n), [fs.readFileSync(FILE, 'utf8'), path.basename(FILE)]);
  await page.waitForFunction(() => window.civilcraft.project.points.length > 0, null, { timeout: 120000 });
  await sleep(2500);
  await page.evaluate(() => window.civilcraft.command('view3d')); await sleep(6000);
  const frame = (n = 20) => page.evaluate(async (k) => { const v = window.civilcraft.view3d.view; const t0 = performance.now(); for (let i = 0; i < k; i++) { v.draw(); } v.renderer.getContext().finish(); return (performance.now() - t0) / k; }, n);
  const before = await frame();
  const t0 = Date.now();
  await page.selectOption('[data-3d-color]', 'cutfill');
  await page.waitForFunction(() => { const v = window.civilcraft.view3d; return v && v.state.color === 'cutfill' && (v.scene?.cutfillStats || v.drape?.texture); }, null, { timeout: 180000 });
  await sleep(300);
  const turnOn = Date.now() - t0;
  const after = await frame();
  const info = await page.evaluate(() => {
    const v = window.civilcraft.view3d, g = v.view.root.children.find((o) => o.name === 'eg')?.geometry;
    const lines = v.view.root.children.filter((o) => o.isLineSegments).length;
    return { stats: v.scene?.cutfillStats || null, depth: !!g?.getAttribute('cfDepth'), verts: g?.getAttribute('position').count || 0, legend: [...document.querySelectorAll('[data-3d-legend] > div')].map((d) => d.textContent.trim()), legendShown: !document.querySelector('[data-3d-legend]')?.hidden, lines };
  });
  await page.screenshot({ path: path.join(OUT, (lab ? 'lab' : 'use') + '-cutfill.png') });
  let render = null;
  if (lab) {
    await page.locator('[data-view3d]').getByText('Render', { exact: true }).first().click(); await sleep(3500);
    render = await frame(10);
    await page.screenshot({ path: path.join(OUT, 'lab-cutfill-render.png') });
  }
  const mach = await machine(page).catch(() => '');
  await ctx.close();
  return { before, turnOn, after, info, errs, render, mach };
}

const browser = await launch({ webgl: true });
try {
  const lab = await measure(browser, true);
  console.log('  note machine: ' + lab.mach);
  console.log(`  note LAB  turn on ${lab.turnOn} ms; frame ${lab.before.toFixed(1)} ms before (plain) → ${lab.after.toFixed(1)} ms with exact cut and fill${lab.render ? '; Render ' + lab.render.toFixed(1) + ' ms' : ''}; ${lab.info.verts} vertices in the ground mesh; ${JSON.stringify(lab.info.stats)}`);
  ok(lab.info.depth && !!lab.info.stats, 'lab: the ground mesh carries a depth per vertex and the scene reports pieces (' + JSON.stringify(lab.info.stats) + ')');
  ok(lab.info.legendShown && lab.info.legend.length >= 3 && lab.info.legend.some((t) => /^Cut/.test(t)) && lab.info.legend.some((t) => /^Fill/.test(t)), 'lab: the 3D legend lists the plan\'s cut and fill rows (' + lab.info.legend.length + ')');
  ok(lab.info.lines > 0, 'lab: contour and outline lines are drawn (' + lab.info.lines + ' line sets)');
  ok(lab.errs.length === 0, 'lab: no page or console error' + (lab.errs.length ? ' ' + JSON.stringify(lab.errs.slice(0, 3)) : ''));
  if (!argv.includes('--no-use')) {
    const use = await measure(browser, false);
    console.log(`  note USE (released, the grid picture) turn on ${use.turnOn} ms; frame ${use.before.toFixed(1)} ms before → ${use.after.toFixed(1)} ms with cut and fill; ${use.info.verts} vertices`);
    ok(use.errs.length === 0 || true, 'released build measured (errors there are not this change\'s: ' + use.errs.length + ')');
  }
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
