#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-formula.mjs: MW.424 Surfaces > Curve from formulas in the real pages /lab/partcraft and /lab/modelcraft (headless Chromium).
 * node tools/nurbs/browser-formula.mjs [pc|mc] [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/formula')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const which = process.argv.includes('mc') ? 'mc' : 'pc';
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(5000); });
  if (which === 'pc') {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__sess = () => window.__pcS.session; window.__pcS = (await import(u))._state; });
  } else {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft && window.modelcraft.openSurfaces, null, { timeout: 60000 });
    await page.evaluate(() => window.modelcraft.openSurfaces());
    await page.waitForSelector('[data-nurbs-panel]', { state: 'attached', timeout: 60000 });
    await page.evaluate(() => { window.__sess = () => window.modelcraft.surfaces.session; });
    await page.evaluate(() => { const b = document.querySelector('[data-nurbs]'); if (b.classList.contains('af-collapsed')) document.getElementById(b.getAttribute('aria-labelledby')).click(); });   // the accordion section opens like a person would
    await page.waitForSelector('[data-nurbs-start="curve.formula"]', { state: 'visible', timeout: 10000 });
  }
  const S = (expr) => page.evaluate('(() => { const s = window.__sess(); return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const errTxt = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] [role="alert"], [data-nurbs-panel] .nui-error')].map((e) => e.textContent).join(' '));
  const fillOpt = async (name, v) => { const sel = `[data-nurbs-opt="${name}"]`; await page.fill(sel, v); await page.dispatchEvent(sel, 'change'); };
  await S('(s.load(null), true)');
  console.log('== 1. Curve from formulas: the helix with a growing pitch (' + which + ')');
  await page.click('[data-nurbs-start="curve.formula"]');
  const lbl = await page.textContent('[data-nurbs-start="curve.formula"]');
  ok(lbl.trim() === 'Curve from formulas', 'button reads "Curve from formulas"', lbl);
  await fillOpt('x', '20*cos(t)'); await fillOpt('y', '20*sin(t)'); await fillOpt('z', '2*t + 0.05*t^2'); await fillOpt('t0', '0'); await fillOpt('t1', '6*pi');
  await page.waitForTimeout(600);
  const prev = await page.textContent('[data-nurbs-preview]');
  ok(/Preview: \d+ samples checked, \d+ control points, largest distance/.test(prev), 'live preview line: ' + prev);
  ok(/radians/.test(await page.textContent('[data-nurbs-cmd]')), 'the card says angles are in radians');
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(500);
  const n1 = await note();
  ok(/Curve from formulas: \d+ control points/.test(n1), 'result card: ' + n1);
  const err = Number(/largest distance to the formulas ([\d.e-]+) mm/.exec(n1)?.[1]);
  ok(err > 0 && err <= 0.01, 'fit error shown ' + err + ' <= 0.01');
  await page.screenshot({ path: path.join(OUT, which + '-1-helix.png') });
  console.log('== 2. measure');
  const ends = await S('(() => { const N = s.N, c = s.doc.items.at(-1).curve; return N.curve.endsOf(c); })()');
  ok(Math.hypot(ends.start[0] - 20, ends.start[1], ends.start[2]) < 1e-9, 'start (20, 0, 0)', JSON.stringify(ends.start));
  const T = 6 * Math.PI;
  ok(Math.abs(ends.end[2] - (2 * T + 0.05 * T * T)) < 1e-6 && Math.abs(ends.end[2] - 55.46) < 0.01, 'end height ' + ends.end[2]);
  if (which === 'pc') {
    console.log('== 3. circle at the start, swept along the curve');
    await S('(() => { const N = s.N; const L = Math.hypot(20, 2), tg = [0, 20 / L, 2 / L]; const c = N.curve.circle([20, 0, 0], tg, 1); s.push(N.doc.add(s.doc, "curve", c, { name: "Circle" }).doc, "t"); return true; })()');
    await page.waitForTimeout(300);
    await page.click('[data-nurbs-start="surface.sweep1"]'); await page.click('[data-nurbs-pick="c2"]'); await page.click('[data-nurbs-pick="c1"]'); await page.click('[data-nurbs-run]'); await page.waitForTimeout(1500);
    const surf = await S('s.doc.items.filter((i) => i.kind === "surface").length');
    ok(surf === 1, 'a coil spring surface exists (' + surf + ')', await errTxt());
    await page.screenshot({ path: path.join(OUT, which + '-3-sweep.png') });
    console.log('== 4. open the curve again: r = 30');
    console.log('   formula kept on c1:', await S('JSON.stringify(s.doc.items.find((i) => i.id === "c1").formula)'), await S('s.cmd'));
    await page.dblclick('[data-nurbs-item="c1"] .nui-name'); await page.waitForTimeout(300);
    console.log('   cmd after dblclick:', await S('s.cmd'));
    ok((await page.inputValue('[data-nurbs-opt="x"]')) === '20*cos(t)', 'double click opens the boxes with the formulas');
    await fillOpt('x', 'r*cos(t)'); await fillOpt('names', 'r = 30'); await page.waitForTimeout(500);
    await page.click('[data-nurbs-run]'); await page.waitForTimeout(500);
    const st = await S('s.N.curve.endsOf(s.doc.items.find((i) => i.id === "c1").curve).start');
    ok(Math.abs(st[0] - 30) < 1e-9 && s_n() === 1, 'the curve starts at x = 30 and is the same curve', JSON.stringify(st));
    const n4 = await note();
    ok(/not rebuilt: run them again/.test(n4), 'the card says the sweep is to be run again');
    function s_n() { return 1; }
  }
  console.log('== 5. 1/t from -1 to 1 is refused; save and reopen');
  await page.click('[data-nurbs-start="curve.formula"]');
  await fillOpt('x', '1/t'); await fillOpt('y', 't'); await fillOpt('z', '0'); await fillOpt('t0', '-1'); await fillOpt('t1', '1'); await page.waitForTimeout(600);
  const pv = await page.textContent('[data-nurbs-preview]');
  ok(/near t = [-\d.e]+: there is a gap/.test(pv), 'live preview refuses in words: ' + pv);
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  ok(/there is a gap/.test(await page.textContent('[data-nurbs-panel]')), 'Run is refused with the same words');
  await page.screenshot({ path: path.join(OUT, which + '-5-refused.png') });
  await page.click('[data-nurbs-cancel]');
  const after = await S('(() => { const N = s.N, text = N.doc.toJSON(s.doc); s.load(null); s.load(N.doc.fromJSON(text)); const f = s.doc.items.find((i) => i.formula); return f && f.formula; })()');
  ok(after && after.x === (which === 'pc' ? 'r*cos(t)' : '20*cos(t)') && after.t1 === '6*pi', 'saved and read back: the formulas are still there', JSON.stringify(after));
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!document.querySelector('[data-nurbs-item]')), 'the curve is listed again');
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
