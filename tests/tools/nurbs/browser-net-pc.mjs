#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-net-pc.mjs: 0.14 MW.349 Surfaces > Control net in the real page /lab/partcraft (headless Chromium): loft three curves, tick the net, save CSV,
 * check, remove spare knots, undo, a doubled point. node tools/nurbs/browser-net-pc.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/net')));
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
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(5000); });
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => /surfaces-pc/.test(e.name)), null, { timeout: 60000 });
  await page.evaluate(async () => { const names = performance.getEntriesByType('resource').map((e) => e.name); const u = names.find((n) => /surfaces-pc/.test(n)); if (!u) throw new Error('no surfaces-pc in ' + names.filter((n) => /\.js/.test(n)).slice(0, 8).join(' ')); window.__pcS = (await import(u))._state; });
  const S = (expr) => page.evaluate('(() => { const s = window.__pcS.session; return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const curve = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await page.click('[data-nurbs-run]'); };
  await S('(s.load(null), true)');
  await curve('0, 0, 0\n500, 0, 200\n1000, 0, 0'); await curve('0, 500, 0\n500, 500, 300\n1000, 500, 0'); await curve('0, 1000, 0\n500, 1000, 200\n1000, 1000, 0');
  await page.waitForTimeout(300);
  await page.click('[data-nurbs-start="surface.loft"]'); for (const c of ['c1', 'c3']) await page.click(`[data-nurbs-pick="${c}"]`); await page.click('[data-nurbs-run]');
  await page.waitForTimeout(500);
  const sid = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const D = (expr) => page.evaluate('(() => { const d = window.__pcS.display; return ' + expr + '; })()');
  console.log('== 1. tick Control net');
  ok((await D('d.extra.children.length')) === 0, 'net off: nothing drawn');
  await page.check('[data-nurbs-net-tick]'); await page.waitForTimeout(400);
  const kids = await D('d.extra.children.length');
  ok(kids > 5, 'net on: lines and dots drawn (' + kids + ' objects)');
  const info = await D('JSON.stringify(d.netInfo)');
  const cnt = await S('s.doc.items.find((i) => i.kind === "surface").surface.cvs.length * s.doc.items.find((i) => i.kind === "surface").surface.cvs[0].length');
  ok(JSON.parse(info)[sid].points === cnt, 'display points = ' + cnt);
  const nums = await page.textContent('[data-nurbs-net-numbers]'), kn = await page.textContent('[data-nurbs-net-knots]');
  ok(/degree \d × \d/.test(nums) && new RegExp('\\(' + cnt + ' in all\\)').test(nums), 'panel numbers: ' + nums);
  ok(/Knots along u/.test(kn), 'panel knots: ' + kn);
  await page.screenshot({ path: path.join(OUT, '1-net.png') });
  console.log('== 2. Save as CSV');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('[data-nurbs-net-csv]')]);
  let csv = null;
  if (dl) { const fp = path.join(OUT, 'net.csv'); await dl.saveAs(fp); csv = fs.readFileSync(fp, 'utf8'); }
  ok(csv && csv.trim().split('\n').length === cnt + 1 && csv.startsWith('row,column,weight,x,y,z'), 'CSV: header + ' + cnt + ' lines', csv ? csv.split('\n').length + ' lines' : 'no download');
  console.log('== 3. spare knots');
  await S('(s.push(s.N.tools.run(s.doc, "surface.insertKnot", { surface: "' + sid + '", dir: "u", at: 0.37 }).doc, "ik"), s.push(s.N.tools.run(s.doc, "surface.insertKnot", { surface: "' + sid + '", dir: "v", at: 0.61 }).doc, "ik"), true)');
  await page.waitForTimeout(300);
  const nk = await S('s.doc.items.find((i) => i.kind === "surface").surface.knotsU.length');
  await page.click('[data-nurbs-net-check]'); await page.waitForTimeout(400);
  const sum = await page.textContent('[data-nurbs-net-summary]');
  ok(/2 spare knots/.test(sum), 'check: ' + sum);
  ok((await page.locator('[data-nurbs-net-spare] li').count()) === 2, 'two spare knot lines');
  await page.click('[data-nurbs-net-spare] li button'); await page.waitForTimeout(300);
  await page.click('[data-nurbs-net-remove]'); await page.waitForTimeout(500);
  console.log('   panel error: ' + await page.evaluate(() => document.querySelector('[data-nurbs-error]')?.textContent));
  ok(/Removed 2 spare knots; the surface moved at most/.test(await note()), 'remove: ' + await note());
  const nk2 = await S('s.doc.items.find((i) => i.kind === "surface").surface.knotsU.length');
  ok(nk2 === nk - 1, 'knots gone ' + nk + ' -> ' + nk2);
  await page.screenshot({ path: path.join(OUT, '3-removed.png') });
  console.log('== 5. undo');
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
  ok((await S('s.doc.items.find((i) => i.kind === "surface").surface.knotsU.length')) === nk, 'undo restores the knots');
  console.log('== 4. doubled point');
  await S('(() => { const it = s.doc.items.find((i) => i.kind === "surface"); const g = s.N.doc.add(s.N.doc.newDoc(), "surface", (() => { const sf = JSON.parse(JSON.stringify(it.surface)); sf.cvs[1][1] = sf.cvs[1][0].slice(); return sf; })(), { name: "Doubled" }); s.importDoc(g.doc, "imp"); return true; })()');
  await page.waitForTimeout(400);
  const dsel = await S('s.doc.items.filter((i) => i.kind === "surface").at(-1).id');
  await page.selectOption('[data-nurbs-net-sel]', dsel); await page.check('[data-nurbs-net-tick]'); await page.click('[data-nurbs-net-check]'); await page.waitForTimeout(400);
  ok((await page.locator('[data-nurbs-net-doubled] li').count()) === 1, 'doubled point listed: ' + await page.textContent('[data-nurbs-net-doubled]'));
  await page.click('[data-nurbs-net-doubled] li button'); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '4-doubled.png') });
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
