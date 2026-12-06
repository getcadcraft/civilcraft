#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-load.mjs — KRN.1 phase 4: does the `smlib` engine load ON DEMAND in a real browser? Headless Chromium opens an empty page
 * on the site's origin (the page and the engine's JS are answered from this repo by the test; nothing is added to the site), the
 * page imports lib/kernel-smlib and hands it a loader for the SERVED module (/assets/vendor/smlib/current/smlib.mjs + .wasm), and
 * only then is the WebAssembly fetched. Checks: nothing of the module is requested before ready(); a box, a fillet with its
 * closed-form volume, a watertight tessellation, the face names, dispose; no console errors.
 *   node tools/kernel-smlib/browser-load.mjs        (root: it drives the Playwright Chromium the other browser tests use)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext()).newPage();
const errors = [], asked = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('request', (r) => { if (r.url().includes('/assets/vendor/smlib/')) asked.push({ url: r.url(), at: Date.now() }); });
await page.route(BASE + '/__krn-smlib-test/**', (route) => {
  const rel = new URL(route.request().url()).pathname.replace('/__krn-smlib-test/', '');
  if (rel === 'page.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>krn smlib</title>' });
  const file = path.join(REPO, 'lib/kernel-smlib', path.basename(rel));
  return fs.existsSync(file) ? route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
});
await page.goto(BASE + '/__krn-smlib-test/page.html');
const t0 = Date.now();
const r = await page.evaluate(async () => {
  const { createSmlibEngine } = await import('/__krn-smlib-test/index.js');
  const eng = createSmlibEngine({ load: () => import('/assets/vendor/smlib/current/smlib.mjs').then((m) => m.default()) });
  const before = { loaded: eng.loaded, t: Date.now() };
  await new Promise((res) => setTimeout(res, 300));            // nothing may be fetched while the engine only exists
  const tReady = performance.now(); await eng.ready(); const loadMs = performance.now() - tReady;
  const b = eng.primitive('box', { corner: [0, 0, 0], size: [50, 50, 50], name: 'b' });
  const f = eng.feature('fillet', b.solid, { edges: ['b.ymin|b.zmin'], radius: 5, name: 'r' });
  const m = eng.tessellate(f.solid);
  const names = eng.faces(f.solid).faces.map((x) => x.name);
  const live = eng.live(); eng.dispose();
  return { before, readyAt: Date.now(), loadMs, box: b.volume, fillet: f.volume, method: f.method, closed: m.closed, triangles: m.triangles, names, live, after: eng.live() };
});
const expect = 125000 - 50 * 25 * (1 - Math.PI / 4);
ok(r.before.loaded === false, 'the engine exists without being loaded');
ok(asked.length > 0 && asked.every((a) => a.at >= r.before.t + 250), 'nothing of the module was requested before ready()', JSON.stringify(asked.map((a) => a.at - t0)));
ok(asked.some((a) => a.url.endsWith('smlib.wasm')) && asked.some((a) => a.url.endsWith('smlib.mjs')), 'ready() fetched smlib.mjs and smlib.wasm from the vendor folder', asked.map((a) => a.url).join(' '));
ok(Math.abs(r.box - 125000) / 125000 < 1e-12, 'box volume (to 1e-12)', String(r.box));
ok(Math.abs(r.fillet - expect) / expect < 1e-9 && r.method === 'exact', 'fillet r5 on one edge: closed-form volume, method exact', r.fillet + ' ' + r.method);
ok(r.closed && r.triangles > 0, 'tessellation watertight (' + r.triangles + ' triangles)');
ok(r.names.includes('r.fillet:b.ymin|b.zmin') && r.names.includes('b.zmax'), 'face names carried', r.names.join(' '));
ok(r.live.native === 2 && r.after.native === 0, 'dispose frees the module\'s solids', JSON.stringify([r.live, r.after]));
ok(errors.length === 0, 'no console errors', errors.join(' | '));
console.log('  load (import + compile + instantiate): ' + r.loadMs.toFixed(0) + ' ms');
await browser.close();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
