#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-mc-1213.mjs — FX.1148 (a Circle whose arrow key was pressed before the first click gave a radius of 0) and
 * FX.1149 (arrow keys choose the plane of Rectangle, Circle and Polygon before the first click), in the lab, real mouse and keys.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mc-1213.mjs [--layout pro-cad1] [--out dir]
 * Acceptance a to g of the request, the status line text, the preview shape and its color. Shots in tmp/shots/msg1213-mc.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const AREA = arg('--area', 'lab');   // 'use' reproduces the report on the released build
const LAYOUT = arg('--layout', '');
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/msg1213-mc')));
fs.mkdirSync(OUT, { recursive: true });
const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const t0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' - ' + detail : '')); } };

const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'mc1213'], { encoding: 'utf8' }));
const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

const screenOf = (w) => page.evaluate((w) => { const mc = window.modelcraft, r = document.querySelector('[data-over]').getBoundingClientRect(); const s = mc.cam.project(w, mc.cam.viewProj()); return s ? [r.left + s[0], r.top + s[1]] : null; }, w);
const msg = () => page.textContent('[data-msg]');
const planeSel = () => page.evaluate(() => window.modelcraft.tools.planeSel?.kind || null);
const overlay = () => page.evaluate(() => { const o = window.modelcraft.host.overlayState; return o ? { polyKind: o.polyKind || null, n: o.poly ? o.poly.length : 0, poly: o.poly || null } : null; });
const camKey = () => page.evaluate(() => JSON.stringify([window.modelcraft.cam.eye, window.modelcraft.cam.target].flat().map((v) => +v.toFixed(4))));
const nv = () => page.evaluate(() => window.modelcraft.model.context([]).def.verts.size);
/** The vertices added since the count `from`: {n, center, radius spread, normal, size}. */
const shape = (from) => page.evaluate((from) => {
  const d = window.modelcraft.model.context([]).def, vs = [...d.verts.values()].slice(from).map((v) => v.p || v);
  if (vs.length < 3) return { n: vs.length };
  const c = [0, 1, 2].map((i) => vs.reduce((a, p) => a + p[i], 0) / vs.length);
  const rs = vs.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let n = cr(sub(vs[1], vs[0]), sub(vs[2], vs[1])); const l = Math.hypot(...n) || 1; n = n.map((x) => Math.abs(x / l));
  return { n: vs.length, c, rmin: Math.min(...rs), rmax: Math.max(...rs), normal: n.map((x) => +x.toFixed(3)), vs };
}, from);
const key = (k) => page.keyboard.press(k);
const clickAt = async (w) => { const s = await screenOf(w); await page.mouse.move(s[0], s[1], { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(60); return s; };
const hoverAt = async (w) => { const s = await screenOf(w); await page.mouse.move(s[0], s[1], { steps: 3 }); await page.waitForTimeout(60); return s; };
const tool = async (k) => { await page.evaluate(() => document.querySelector('[data-over]').focus({ preventScroll: true })); await key(k); await page.waitForTimeout(40); };
const resetAll = () => page.evaluate(() => { const mc = window.modelcraft; mc.tools.escape(); mc.tools.set('select'); mc.model.change('clear', (m) => { const d = m.root; for (const id of [...d.faces.keys()]) d.faces.delete(id); d.edges.clear(); d.verts.clear(); }); mc.host.setSel([]); mc.view.invalidate(); });
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;

try {
  const url = BASE + '/' + AREA + '/modelcraft' + (LAYOUT ? '?workspace=' + LAYOUT : '');
  console.log('layout: ' + (LAYOUT || 'classic') + '  ' + url);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  await page.waitForTimeout(500);
  // a camera looking at the origin from a corner, so upright and level shapes both read
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.eye = [6, -7, 5]; mc.cam.target = [0, 0, 0.5]; mc.view.invalidate(); });
  await page.waitForTimeout(150);
  ok(!!(await screenOf([0, 0, 0])), 'the origin is on screen');

  console.log('== FX.1148 / acceptance d: C, click, Up, move, click = a level circle with a radius');
  await tool('c');
  await clickAt([0, 0, 0]);
  await key('ArrowUp');
  ok((await planeSel()) === 'axis-z', 'Up after the first click chooses the blue plane');
  ok(/facing blue/.test(await msg()), 'status line names it', await msg());
  let v0 = await nv();
  await hoverAt([1.2, 0.3, 0]);
  const ov = await overlay();
  ok(ov && ov.n >= 8 && ov.polyKind === 'axis-z', 'the preview circle shows in the blue axis color', JSON.stringify({ n: ov?.n, k: ov?.polyKind }));
  const radTxt = await page.inputValue('[data-vcb]').catch(() => '');
  await page.screenshot({ path: path.join(OUT, `d-${LAYOUT || 'classic'}.png`) });
  await clickAt([1.2, 0.3, 0]);
  let s = await shape(v0);
  ok(s.n >= 8 && s.rmin > 0.5 && near(s.rmin, s.rmax, 1e-3), 'a circle with a non-zero radius', JSON.stringify({ n: s.n, r: s.rmin, v: radTxt }));
  ok(s.normal && s.normal[2] > 0.99, 'a level circle (normal along blue)', JSON.stringify(s.normal));
  await resetAll();

  if (process.argv.includes('--repro')) { console.log('status line: ' + (await msg()) + '  | radius box: ' + (await page.inputValue('[data-vcb]').catch(() => '?'))); throw new Error('repro run: stopped after the report steps'); }
  console.log('== FX.1148: a lock left on cannot block the next circle');
  await tool('c');
  await page.evaluate(() => { window.modelcraft.tools.lock = { kind: 'axis-z', dir: [0, 0, 1] }; });
  await clickAt([0, 0, 0]);
  v0 = await nv();
  await clickAt([1, 0, 0]);
  s = await shape(v0);
  ok(s.n >= 8 && s.rmin > 0.5, 'a stale blue lock does not zero the radius', JSON.stringify({ n: s.n, r: s.rmin }));
  ok((await page.evaluate(() => window.modelcraft.tools.lock)) === null, 'the lock is cleared when the circle is made');
  await tool('c'); await tool('c');
  await clickAt([0, 0, 0]);
  await page.evaluate(() => { window.modelcraft.tools.lock = { kind: 'axis-z', dir: [0, 0, 1] }; });
  await key('Escape');
  ok((await page.evaluate(() => window.modelcraft.tools.lock)) === null, 'Escape clears a lock left on while a circle was in progress');
  await resetAll();

  const press = { red: 'ArrowRight', green: 'ArrowLeft', blue: 'ArrowUp' };
  const axisIdx = { red: 0, green: 1, blue: 2 };
  for (const [toolKey, label] of [['c', 'Circle'], ['n', 'Polygon']]) {
    console.log(`== acceptance a, b${toolKey === 'n' ? ', e' : ''}: ${label}, an arrow key, a click in empty space, a typed radius`);
    for (const col of ['red', 'green', 'blue']) {
      await tool(toolKey);
      const c0 = await camKey();
      await key(press[col]);
      ok((await camKey()) === c0, `${label}: ${press[col]} before the first click does not orbit`);
      ok((await planeSel()) === { red: 'axis-x', green: 'axis-y', blue: 'axis-z' }[col], `${label}: ${col} plane chosen`);
      const m = await msg();
      ok(new RegExp('Plane: facing ' + col + '.*Press ' + press[col].replace('Arrow', '') + ' again to release').test(m), `${label}: status line says it`, m);
      await hoverAt([0.5, 0.5, 0]);
      const o = await overlay();
      ok(o && o.polyKind === { red: 'axis-x', green: 'axis-y', blue: 'axis-z' }[col] && o.n >= 3, `${label}: the preview at the cursor is drawn in the ${col} color`, JSON.stringify({ k: o?.polyKind, n: o?.n }));
      if (col === 'red' && toolKey === 'c') await page.screenshot({ path: path.join(OUT, `a-preview-${LAYOUT || 'classic'}.png`) });
      v0 = await nv();
      await clickAt([0.5, 0.5, 0]);
      await page.keyboard.type("2'");
      await key('Enter');
      await page.waitForTimeout(100);
      s = await shape(v0);
      const want = axisIdx[col];
      ok(s.n >= 3 && near(s.rmin, 0.6096, 1e-3) && near(s.rmax, 0.6096, 1e-3), `${label}: ${col}: a 2 ft radius (0.6096 m)`, JSON.stringify({ n: s.n, r: s.rmin }));
      ok(s.normal && s.normal[want] > 0.99, `${label}: ${col}: normal along ${col}${col === 'blue' ? ' (level)' : ' (standing upright)'}`, JSON.stringify(s.normal));
      if (col === 'red' && toolKey === 'c') await page.screenshot({ path: path.join(OUT, `a-circle-${LAYOUT || 'classic'}.png`) });
      ok((await planeSel()) === { red: 'axis-x', green: 'axis-y', blue: 'axis-z' }[col], `${label}: the plane stays for the next shape`);
      await page.evaluate(() => window.modelcraft.tools.set(window.modelcraft.tools.name));   // as a fresh tool for the next color
      await resetAll();
    }
  }

  console.log('== release, replace, Escape, tool change (f), Select orbits (g)');
  await tool('c');
  await key('ArrowRight');
  await key('ArrowRight');
  ok((await planeSel()) === null, 'the same arrow again releases the plane');
  ok(/released/.test(await msg()), 'status line says so', await msg());
  await key('ArrowRight'); await key('ArrowLeft');
  ok((await planeSel()) === 'axis-y', 'a different arrow replaces it');
  let c1 = await camKey();
  await key('ArrowDown');
  ok((await camKey()) !== c1 && (await planeSel()) === 'axis-y', 'Down with nothing started still orbits the camera');
  await key('Escape');
  ok((await planeSel()) === null, 'Escape with nothing in progress clears the plane');
  await tool('c'); await key('ArrowRight');
  await tool(' ');
  await tool('c');
  ok((await planeSel()) === null, 'f: Select and back to Circle: no plane chosen');
  await tool(' ');
  c1 = await camKey();
  await key('ArrowRight');
  ok((await camKey()) !== c1, 'g: arrow keys with Select active still orbit');
  await tool('l');
  await clickAt([0, 0, 0]);
  await key('ArrowRight');
  ok((await page.evaluate(() => window.modelcraft.tools.lock?.kind)) === 'axis-x' && (await planeSel()) === null, 'Line: the arrow still locks the red axis (kept as is)');
  await key('Escape'); await key('Escape');

  console.log('== acceptance c: Rectangle, Left arrow, two corners above the ground');
  await resetAll();
  await tool('r');
  c1 = await camKey();
  await key('ArrowLeft');
  ok((await camKey()) === c1 && (await planeSel()) === 'axis-y', 'Rectangle: Left before the first click chooses green, no orbit');
  ok(/facing green/.test(await msg()), 'status line', await msg());
  await hoverAt([0, 0, 1]);
  const ro = await overlay();
  ok(ro && ro.polyKind === 'axis-y' && ro.n === 4, 'a small square in the green color follows the cursor', JSON.stringify({ k: ro?.polyKind, n: ro?.n }));
  v0 = await nv();
  await clickAt([0, 0, 1]);
  await hoverAt([1.5, 0, 2.2]);
  await page.screenshot({ path: path.join(OUT, `c-rect-${LAYOUT || 'classic'}.png`) });
  await clickAt([1.5, 0, 2.2]);
  s = await shape(v0);
  ok(s.n === 4 && s.normal[1] > 0.99, 'a vertical rectangle whose normal is green (push/pull goes along green)', JSON.stringify(s.normal));
  ok(s.n === 4 && Math.max(...s.vs.map((p) => p[2])) - Math.min(...s.vs.map((p) => p[2])) > 0.5, 'it stands above the ground (spans height)');
  console.log('== a chosen plane beats the face under the cursor; push/pull on it');
  await resetAll();
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    window.modelcraft.model.change('b', (m) => { M.addPolygon(m.root, [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 1.5); });
    window.modelcraft.view.invalidate();
  });
  await tool('c');
  await key('ArrowRight');
  v0 = await nv();
  await clickAt([0, 0, 1.5]);   // the middle of the top face
  await hoverAt([0.5, 0.2, 1.5]);
  await clickAt([0.5, 0.2, 1.5]);
  s = await shape(v0);
  ok(s.n >= 8 && s.normal[0] > 0.99, 'on the top of a box with red chosen: the circle stands square to red, not flat on the face', JSON.stringify(s.normal));
  await page.screenshot({ path: path.join(OUT, `face-${LAYOUT || 'classic'}.png`) });
} catch (e) {
  ok(false, 'the run', e.stack?.split('\n').slice(0, 3).join(' '));
}
ok(!errors.length, 'no console errors', errors.slice(0, 3).join(' | '));
await browser.close();
execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'mc1213']);
console.log(`\n${pass} passed, ${fail} failed  (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
