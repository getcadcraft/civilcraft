#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-isocurve-pc.mjs: 0.13 MW.118 Surfaces > Isocurve in the real page /lab/partcraft (headless Chromium): a loft, one curve at 0.5,
 * five curves with the edges off and on (steps 1 and 3 of the brief's acceptance). node tools/nurbs/browser-isocurve-pc.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/isocurve')));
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
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
  const S = (expr) => page.evaluate('(() => { const s = window.__pcS.session; return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const curve = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await page.click('[data-nurbs-run]'); };
  await S('(s.load(null), true)');
  await curve('0, 0, 0\n500, 0, 200\n1000, 0, 0'); await curve('0, 1000, 0\n500, 1000, 200\n1000, 1000, 0');
  await page.waitForTimeout(300);
  await page.click('[data-nurbs-start="surface.loft"]'); await page.click('[data-nurbs-pick="c1"]'); await page.click('[data-nurbs-pick="c2"]'); await page.click('[data-nurbs-run]');
  await page.waitForTimeout(300);
  const sid = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const n0 = await S('s.doc.items.length');
  const setOpt = async (name, v) => { const sel = `[data-nurbs-opt="${name}"]`; if (await page.evaluate((q) => document.querySelector(q).tagName === 'SELECT', sel)) await page.selectOption(sel, v); else if (typeof v === 'boolean') await (v ? page.check(sel) : page.uncheck(sel)); else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); } };
  const runIso = async (o) => { await page.click('[data-nurbs-start="surface.isocurve"]'); for (const [k, v] of Object.entries(o)) await setOpt(k, v); await page.click(`[data-nurbs-pick="${sid}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(300); };
  const label = await page.textContent('[data-nurbs-start="surface.isocurve"]');
  ok(label.trim() === 'Isocurve', 'the button reads "Isocurve"', label);
  console.log('== 1. one curve, along u, at 0.5');
  await runIso({ dir: 'u', at: 0.5 });
  ok((await S('s.doc.items.length')) === n0 + 1 && /1 curves made\./.test(await note()), 'one new curve; the panel says: ' + await note());
  const gap = await S(`(() => { const N = s.N, sf = s.doc.items.find((i) => i.kind === 'surface').surface, it = s.doc.items.at(-1).curve; const [ua, ub] = N.surface.domainU(sf), [va, vb] = N.surface.domainV(sf); let worst = 0; for (let k = 0; k <= 10; k++) { const p = N.curve.point(it, it.knots[0] + (it.knots.at(-1) - it.knots[0]) * k / 10), q = N.surface.point(sf, ua + (ub - ua) * k / 10, va + (vb - va) * 0.5); worst = Math.max(worst, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); } return worst; })()`);
  ok(gap < 1e-9, 'the curve lies on the surface at the typed place (gap ' + gap + ')');
  await page.screenshot({ path: path.join(OUT, '1-one.png') });
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
  ok((await S('s.doc.items.length')) === n0, 'undo: the curve is gone');
  console.log('== 3. five curves, edges off and on');
  await runIso({ dir: 'u', count: 5, ends: false });
  ok((await S('s.doc.items.length')) === n0 + 5, 'five curves, edges off: ' + await note());
  const ys = await S(`s.doc.items.slice(${n0}).map((i) => s.N.curve.point(i.curve, i.curve.knots[0])[1])`);
  ok(ys.every((y, i) => Math.abs(y - 1000 * (i + 1) / 6) < 1e-9), 'none on an edge: y = ' + ys.map((y) => y.toFixed(2)));
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
  await runIso({ dir: 'u', count: 5, ends: true });
  const ye = await S(`s.doc.items.slice(${n0}).map((i) => s.N.curve.point(i.curve, i.curve.knots[0])[1])`);
  ok(ye.length === 5 && Math.abs(ye[0]) < 1e-9 && Math.abs(ye[4] - 1000) < 1e-9, 'edges on: first and last on the two edges: y = ' + ye.map((y) => y.toFixed(2)));
  await page.screenshot({ path: path.join(OUT, '3-five.png') });
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
