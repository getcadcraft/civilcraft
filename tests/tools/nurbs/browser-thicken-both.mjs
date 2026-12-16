#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-thicken-both.mjs — MW.771 in the real pages /lab/partcraft and /lab/modelcraft: Surfaces › Thicken into a solid with a
 * second thickness, with Symmetric, the refusal on a tight cylinder, and the old one-sided result. Boxes are typed and ticked as a
 * person does; volumes and the two extents are read from the panel's own session. No console errors.
 *   node tools/nurbs/browser-thicken-both.mjs [modelcraft] [partcraft] [--out <dir>]      (root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a));
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/thicken-both')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const Q = 1 - Math.PI / 4;
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

async function run(app) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  let session;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
    // the right panel folds its sections (one open at a time, app-settings.js): open the Surfaces section by its heading, as a person does
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    session = 'window.modelcraft.surfaces.session';
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
    // PartCraft's adapter keeps its session in the module (surfaces-pc.js _state, for tests): the same module the page loaded
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    session = 'window.__pcS.session';
  }
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  const S = (expr) => page.evaluate('(() => { const s = ' + session + '; return ' + expr + '; })()');
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const volume = () => S('s.N.solid.mesh(s.doc, s.doc.solids[0].id).report.volume');
  await S('(s.load(null), true)');

  const flat = "{ format: 'cadcraft-nurbs', version: 1, unit: 'mm', items: [{ id: 's1', name: 'plate', kind: 'surface', surface: s.N.construct.planarPatch([[0, 0, 0], [40, 0, 0], [40, 30, 0], [0, 30, 0]]) }], links: [] }";
  const load = (doc) => S('(s.load(' + doc + '), true)');
  const tick = (name, on) => page.setChecked(`[data-nurbs-opt="${name}"]`, on);
  const has = async (name) => (await page.$(`[data-nurbs-opt="${name}"]`)) !== null;
  const lineAfter = async (re) => { await page.waitForFunction((r) => new RegExp(r).test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), re, { timeout: 60000 }); return note(); };
  // the lowest and highest z of every face's control points
  const span = () => S('(() => { const z = s.N.solid.solids(s.doc)[0].faces.flatMap((id) => s.N.doc.item(s.doc, id).surface.cvs.flat().map((p) => Math.round(p[2] * 1e6) / 1e6)); return [Math.min(...z), Math.max(...z)]; })()');
  const pickThicken = async () => { await page.click('[data-nurbs-start="solid.thicken"]'); await page.click('[data-nurbs-pick="s1"]'); };

  await load(flat);
  await pickThicken();
  ok(await has('second') && await has('symmetric') && await has('flip'), app + ': the boxes Second thickness and Symmetric are there');
  const labels = await page.$$eval('[data-nurbs-panel] .nui-field label', (l) => l.map((x) => x.textContent));
  ok(labels.includes('Second thickness, other side (mm)') && labels.includes('Symmetric (half the thickness each side)'), app + ': labels in words — ' + labels.join(' | '));
  await opt('thickness', '2'); await opt('second', '3');
  await page.screenshot({ path: path.join(OUT, app + '-boxes.png') });
  await page.click('[data-nurbs-run]');
  let line = await lineAfter('on one side');
  let v = await volume(), z = await span();
  ok(Math.abs(v - 6000) < 1e-6 && Math.abs(z[1] - z[0] - 5) < 1e-6 && [Math.abs(z[0]), Math.abs(z[1])].sort().join() === '2,3', app + ': 2 and 3: volume ' + v + ' mm³, z ' + z.join(' to '));
  ok(/2 mm on one side and 3 mm on the other, volume 6000 mm³/.test(line), app + ': the line — ' + line.slice(0, 220));
  await page.screenshot({ path: path.join(OUT, app + '-two.png') });

  await load(flat);
  await pickThicken();
  await tick('symmetric', true);
  ok(!(await has('second')) && !(await has('flip')), app + ': Symmetric hides Second thickness and Other side');
  await opt('thickness', '4');
  await page.click('[data-nurbs-run]');
  line = await lineAfter('on one side');
  v = await volume(); z = await span();
  ok(Math.abs(v - 4800) < 1e-6 && z.join() === '-2,2', app + ': Symmetric 4: volume ' + v + ' mm³, z ' + z.join(' to '));

  // a half cylinder of radius 3: 4 mm inwards is refused by name, and the set is as it was
  const pipe = "(() => { const c = s.N.construct.extrude(s.N.curve.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 3, 0, Math.PI), [0, 0, 20]).surface; return { format: 'cadcraft-nurbs', version: 1, unit: 'mm', items: [{ id: 's1', name: 'pipe', kind: 'surface', surface: c }], links: [] }; })()";
  const inward = await (async () => { await load(pipe); return S("(() => { const c = s.doc.items[0].surface, n = s.N.surface.normal(c, 0.5, 0.5), p = s.N.surface.point(c, 0.5, 0.5); return n[0] * p[0] + n[1] * p[1] > 0; })()"); })();   // true: the normal points out, so inwards is Other side
  for (const way of ['thickness', 'second', 'symmetric']) {
    await load(pipe);
    const before = await S('JSON.stringify(s.doc)');
    await pickThicken();
    if (way === 'symmetric') { await tick('symmetric', true); await opt('thickness', '8'); }
    else if (way === 'thickness') { await opt('thickness', '4'); await tick('flip', inward); }
    else { await opt('thickness', '1'); await opt('second', '4'); await tick('flip', !inward); }
    await page.click('[data-nurbs-run]');
    await page.waitForSelector('[data-nurbs-error]', { timeout: 30000 });
    const msg = await page.textContent('[data-nurbs-error]');
    ok((await page.getAttribute('[data-nurbs-error]', 'data-nurbs-error')) === 'nurbs.err.thicken_fold' && /pipe/.test(msg) && /4 mm/.test(msg), app + ': radius 3, 4 mm inwards (' + way + ') refused — ' + msg);
    ok((await S('JSON.stringify(s.doc)')) === before, app + ': nothing changed (' + way + ')');
  }
  await page.screenshot({ path: path.join(OUT, app + '-refused.png') });

  await load(flat);
  await pickThicken();
  ok((await page.inputValue('[data-nurbs-opt="second"]')) === '0' && !(await page.isChecked('[data-nurbs-opt="symmetric"]')), app + ': second starts at 0, Symmetric off');
  await opt('thickness', '2');
  await page.click('[data-nurbs-run]');
  line = await lineAfter('mm thick, volume');
  v = await volume(); z = await span();
  ok(Math.abs(v - 2400) < 1e-6 && Math.abs(z[1] - z[0] - 2) < 1e-6 && (z[0] === 0 || z[1] === 0) && /2 mm thick, volume 2400 mm³/.test(line), app + ': second 0, as before: volume ' + v + ', z ' + z.join(' to '));
  await page.click('[data-nurbs-undo]');
  ok((await S('s.doc.solids?.length || 0')) === 0 && (await S('s.doc.items.length')) === 1, app + ': Undo brings the surface back');
  await ctx.close();
}

try {
  for (const app of APPS.length ? APPS : ['modelcraft']) await run(app);
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
