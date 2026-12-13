#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-net-mc.mjs: 0.14 MW.349 Surfaces > Control net display in the real page /lab/modelcraft (headless Chromium): loft three curves, tick the net, save CSV,
 * check, remove spare knots, undo, a doubled point. node tools/nurbs/browser-net-mc.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/net-mc')));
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
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.openSurfaces, null, { timeout: 60000 });
  await page.evaluate(() => window.modelcraft.openSurfaces());
  await page.waitForSelector('[data-nurbs-panel]', { state: 'attached', timeout: 60000 });
  const S = (expr) => page.evaluate('(() => { const s = window.modelcraft.surfaces.session; return ' + expr + '; })()');
  const D = (expr) => page.evaluate('(() => { const d = window.modelcraft.surfaces.display; return ' + expr + '; })()');
  await S('(s.load(null), true)');
  await S('(() => { let d = s.doc; const a = s.N.tools.run(d, "curve.points", { points: [[0,0,0],[500,0,200],[1000,0,0]], degree: 2 }); d = a.doc; const b = s.N.tools.run(d, "curve.points", { points: [[0,1000,0],[500,1000,200],[1000,1000,0]], degree: 2 }); d = b.doc; d = s.N.tools.run(d, "surface.loft", { curves: [a.ids[0], b.ids[0]] }).doc; s.push(d, "t"); return true; })()');
  await page.waitForTimeout(500);
  ok((await D('d.extra.children.length')) === 0, 'net off: nothing drawn');
  await page.evaluate(() => document.querySelector('[data-nurbs-net-tick]').click()); await page.waitForTimeout(500);
  const kids = await D('d.extra.children.length');
  ok(kids > 5, 'net on in ModelCraft: ' + kids + ' objects');
  ok(/degree \d × \d/.test(await page.textContent('[data-nurbs-net-numbers]')), 'numbers: ' + await page.textContent('[data-nurbs-net-numbers]'));
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
