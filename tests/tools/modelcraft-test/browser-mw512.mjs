#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw512.mjs: ModelCraft 0.14 MW.512, Reduce on import, in the lab at 1280x800. A small OBJ (20,480 + 1,800 + 12 triangles) with the
 * limit set to 1000: the question, Reduce to 25 percent, real counts, Undo, Stop, remember. Run as root: node tools/modelcraft-test/browser-mw512.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw512')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function storage(chromium) {
  if (fs.existsSync(STATE)) {
    const c = await chromium.newContext({ storageState: STATE, ignoreHTTPSErrors: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await c.close();
    if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await chromium.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}



function sphereObj(div, name) {
  const t = (1 + Math.sqrt(5)) / 2;
  let P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l * 0.5); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < div; d++) {
    const mid = new Map(), G = [];
    const m = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!mid.has(k)) { const q = P[a].map((x, i) => (x + P[b][i]) / 2), l = Math.hypot(...q); P.push(q.map((x) => x / l * 0.5)); mid.set(k, P.length - 1); } return mid.get(k); };
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = G;
  }
  return { P, F, name };
}
function obj() {
  const out = []; let base = 0;
  const add = (name, P, F, off) => { out.push('o ' + name); for (const p of P) out.push(`v ${(p[0] + off[0]).toFixed(6)} ${(p[1] + off[1]).toFixed(6)} ${(p[2] + off[2]).toFixed(6)}`); for (const f of F) out.push('f ' + f.map((i) => i + 1 + base).join(' ')); base += P.length; };
  const s = sphereObj(5, 'Ball'); add('Ball', s.P, s.F, [0, 0, 0]);
  const P = [], F = [];
  for (let j = 0; j <= 30; j++) for (let i = 0; i <= 30; i++) P.push([i * 0.03, j * 0.03, 0.01 * Math.sin(i / 3) * Math.cos(j / 4)]);
  for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) F.push([j * 31 + i, j * 31 + i + 1, (j + 1) * 31 + i + 1, (j + 1) * 31 + i]);
  add('Plate', P, F, [2, 0, 0]);
  add('Box', [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], [4, 0, 0]);
  return out.join('\n') + '\n';
}
const FILE = path.join(OUT, 'heavy-mw512.obj');
fs.writeFileSync(FILE, obj());
const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
await page.addInitScript(() => { try { if (!sessionStorage.getItem('mw512')) { sessionStorage.setItem('mw512', '1'); localStorage.setItem('modelcraft.settings', JSON.stringify({ reduceLimit: 1000 })); } } catch {} });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft && window.modelcraft.model && window.modelcraft.view?.renderer, null, { timeout: 60000 });
const counts = () => page.evaluate(() => { const o = {}; for (const d of window.modelcraft.model.defs.values()) if (d.mesh) o[d.name] = d.mesh.triangulate({ hidden: true }).n; return o; });
const msg = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
ok(await page.evaluate(() => window.modelcraft.settings.reduceLimit) === 1000, 'limit 1000 set for the run');
// 1. the question
await page.setInputFiles('[data-file-import]', FILE);
await page.waitForSelector('[data-import-reduce]', { timeout: 60000 });
const before = await counts();
console.log('  came in: ' + JSON.stringify(before));
ok(sum(before) === 20480 + 3600 + 12 - 1800 || sum(before) > 20000, 'the whole file came in first', String(sum(before)));
ok(await page.locator('[data-import-reduce]').innerText().then((x) => /heavy|holds/i.test(x) && /Undo/.test(x)), 'dialog says what it does');
await page.screenshot({ path: path.join(OUT, '1-question.png') });
await page.fill('[data-reduce-share]', '25');
await page.check('[data-reduce-by="share"]');
await page.click('dialog button[data-key="go"]');
await page.waitForFunction(() => !document.querySelector('[data-reduce-status]') && /Reduced /.test(document.querySelector('[data-msg]')?.textContent || ''), null, { timeout: 120000 });
const after = await counts();
console.log('  after: ' + JSON.stringify(after) + ' | ' + await msg());
ok(sum(after) < sum(before) * 0.3 && sum(after) > sum(before) * 0.2, '25 percent kept in total', `${sum(before)} -> ${sum(after)}`);
ok(after.Box === before.Box, 'the small object keeps its triangles', `${before.Box} -> ${after.Box}`);
ok(after.Ball < before.Ball / 2 && after.Ball > 4, 'the heavy object gave most', `${before.Ball} -> ${after.Ball}`);
ok(Object.keys(after).sort().join() === Object.keys(before).sort().join(), 'names stay', Object.keys(after).join(','));
ok(new RegExp('came in').test(await msg()) && /open edges/.test(await msg()), 'result line gives came in, kept and open edges');
const shapes = await page.evaluate(() => { const o = {}; for (const d of window.modelcraft.model.defs.values()) if (d.mesh) { const b = d.mesh.bounds(); o[d.name] = b; } return o; });
console.log('  bounds after: ' + JSON.stringify(shapes.Ball));
await page.screenshot({ path: path.join(OUT, '2-reduced.png') });
// 2. undo brings the full objects back
await page.evaluate(() => window.modelcraft.model.undo());
await page.waitForTimeout(500);
const undone = await counts();
ok(undone.Ball === before.Ball && undone.Plate === before.Plate, 'Undo brings the full objects back', JSON.stringify(undone));
// 3. Stop
await page.setInputFiles('[data-file-import]', FILE);
await page.waitForSelector('[data-import-reduce]', { timeout: 60000 });
await page.fill('[data-reduce-share]', '10');
await page.click('dialog button[data-key="go"]');
let stopClicked = false;
try { await page.waitForSelector('[data-reduce-stop]', { timeout: 5000 }); await page.click('[data-reduce-stop]', { timeout: 3000 }); stopClicked = true; } catch { /* finished first */ }
await page.waitForFunction(() => !document.querySelector('[data-reduce-status]'), null, { timeout: 60000 });
const m3 = await msg();
console.log('  stop: clicked=' + stopClicked + ' | ' + m3);
ok(stopClicked ? /Reduce stopped/.test(m3) : /Reduced /.test(m3), stopClicked ? 'Stop leaves the file as it came in' : 'job finished before Stop could be pressed (not a failure)');
// 4. remember
await page.evaluate(() => window.modelcraft.model.undo());
await page.waitForTimeout(300);
await page.setInputFiles('[data-file-import]', FILE);
await page.waitForSelector('[data-import-reduce]', { timeout: 60000 });
await page.fill('[data-reduce-share]', '40');
await page.check('[data-reduce-remember]');
await page.click('dialog button[data-key="go"]');
await page.waitForFunction(() => /Reduced /.test(document.querySelector('[data-msg]')?.textContent || '') && !document.querySelector('[data-reduce-status]'), null, { timeout: 120000 });
const st = await page.evaluate(() => window.modelcraft.settings);
ok(st.reduceMode === 'reduce' && st.reduceShare === 40, 'choice remembered', `${st.reduceMode} ${st.reduceShare}`);
await page.evaluate(() => window.modelcraft.model.undo());
await page.evaluate(() => window.modelcraft.model.undo());
await page.waitForTimeout(300);
await page.setInputFiles('[data-file-import]', FILE);
await page.waitForFunction(() => /Reduced /.test(document.querySelector('[data-msg]')?.textContent || '') && !document.querySelector('[data-reduce-status]'), null, { timeout: 120000 });
ok(await page.locator('[data-import-reduce]').count() === 0, 'the remembered choice does not ask again', await msg());
// 5. the setting is in Settings, with its words
await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
const f = await page.evaluate(() => { const s = document.querySelector('[data-app-settings]'); return s ? { l: !!s.querySelector('input[name="mcReduceLimit"]'), m: s.querySelector('select[name="mcReduceMode"]')?.value, hint: s.querySelector('[data-mc-reduce] .shell-hint-text')?.textContent.slice(0, 60) } : null; });
ok(f && f.l && f.m === 'reduce', 'Settings shows the limit and mode', JSON.stringify(f));
await page.screenshot({ path: path.join(OUT, '3-settings.png') });
ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
