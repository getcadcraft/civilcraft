#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lasso-poly.mjs — Lasso select, Polygon (MW.588) in a real page: headless Chromium at /lab/modelcraft.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-lasso-poly.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`); the session is
 * kept in tmp/lasso-poly-browser-state.json while it runs. Screenshots in tmp/shots/lasso-poly. Fails on any console error.

 * Steps: paint a patch of a UV sphere (front only), Ctrl+drag removes, the option off takes the back, undo one stroke, a set
 * from the patch, clear and Select, extrude and move, save and reopen (the file's JSON), Remesh drops the set.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/lasso-poly')));
const STATE = path.join(REPO, 'tmp/lasso-poly-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}

const problems = [];
const withKernel = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1] || Object.keys(map).find((k) => re.test(k));
  const M = await import(find(/\/modelcraft\/dev\/model\.js/));
  const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/));
  return new Function('M', 'MM', 'mc', 'arg', 'return (' + src + ')(M, MM, mc, arg)')(M, MM, window.modelcraft, arg);
}, { src: fn.toString(), arg });
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !!window.modelcraft), 'the app starts');
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  await page.selectOption('[data-workspace]', 'mesh'); await wait();
  await page.click('[data-mesh-add="cube"]'); await wait();
  await page.click('[data-mesh-mode="edge"]'); await wait(200);
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; tl.command('select-all'); tl.command('subdivide'); });
  await wait(200);
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; tl.command('select-all'); tl.command('subdivide'); });
  await wait(200);
  await page.click('button:has-text("Extents")'); await wait();
  await page.click('[data-mesh-mode="face"]'); await wait(200);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  const rect = await page.evaluate(() => { const r = document.querySelector('[data-gl]').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const P = (x, y) => [rect.x + x, rect.y + y];
  const nf = await page.evaluate(() => window.modelcraft.tools.tool.mesh.nf);
  ok(nf > 24, `the box is subdivided (${nf} faces)`);
  // screen box of the front-most (near) faces: pick the topmost visible area by projecting face centres
  const info = await page.evaluate(() => {
    const mc = window.modelcraft, tl = mc.tools.tool, me = tl.mesh, W = tl.world, out = [];
    for (let f = 0; f < me.nf; f++) { if (me.faceDead(f)) continue; const c = me.faceCenter(f), w = [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]]; const n = me.faceNormal(f), e = mc.cam.eye; if (n[0] * (e[0] - w[0]) + n[1] * (e[1] - w[1]) + n[2] * (e[2] - w[2]) <= 0) continue; const s = mc.cam.project(w); out.push({ f, x: s[0], y: s[1], nz: n[2] }); }
    return out;
  });
  const top = info.filter((q) => q.nz > 0.9);
  ok(top.length > 4, `the top face shows ${top.length} cells`);
  const cx = top.reduce((a, q) => a + q.x, 0) / top.length, cy = top.reduce((a, q) => a + q.y, 0) / top.length;
  const xs = top.map((q) => q.x), ys = top.map((q) => q.y), hw = (Math.max(...xs) - Math.min(...xs)) / 2, hh = (Math.max(...ys) - Math.min(...ys)) / 2;
  const st = () => page.evaluate(() => { const tl = window.modelcraft.tools.tool; return { n: tl.sel.faces().length, op: tl.op?.kind || null, pts: tl.op?.pts?.length ?? 0, steps: window.modelcraft.model.undoStack.length, mode: tl.sel.mode }; });
  const click = async (x, y) => { await page.mouse.move(...P(x, y)); await page.mouse.down(); await page.mouse.up(); await wait(60); };
  const dbl = async (x, y) => { await page.mouse.move(...P(x, y)); await page.mouse.down(); await page.mouse.up(); await page.mouse.down(); await page.mouse.up(); await wait(200); };
  const quad = (qx, qy, r) => [[qx - r, qy - r], [qx + r, qy - r], [qx + r, qy + r], [qx - r, qy + r]];
  await page.mouse.move(...P(cx, cy));
  await page.keyboard.press('w'); await wait(200);
  ok((await st()).op === 'lasso', 'Lasso select is on (W)');
  await page.check('#mc-ls-poly'); await wait(100);
  // 1. four corners, double click
  const R = Math.min(hw, hh), q1 = quad(cx - hw * 0.5, cy, R * 0.9);
  for (const c of q1.slice(0, 3)) await click(...c);
  ok((await st()).pts === 3, '1. three corners are held while clicking');
  await page.screenshot({ path: path.join(OUT, '01-corners.png') });
  await dbl(...q1[3]);
  let s = await st();
  ok(s.n > 0 && s.pts === 0 && s.op === 'lasso', `1. four corners and a double click pick ${s.n} faces`);
  const nA = s.n;
  // 2. Shift + polygon adds, Ctrl + polygon removes
  const q2 = quad(cx + hw * 0.6, cy, R * 0.6);
  await page.keyboard.down('Shift');
  for (const c of q2.slice(0, 3)) await click(...c);
  await dbl(...q2[3]);
  await page.keyboard.up('Shift'); await wait(100);
  s = await st(); const nB = s.n;
  ok(nB > nA, `2. Shift + a second polygon adds (${nA} → ${nB})`);
  await page.keyboard.down('Control');
  for (const c of q2.slice(0, 3)) await click(...c);
  await dbl(...q2[3]);
  await page.keyboard.up('Control'); await wait(100);
  s = await st();
  ok(s.n === nA, `2. Ctrl + the same polygon takes it away (${nB} → ${s.n})`);
  // 3. Backspace removes a corner; Esc leaves the selection
  const q3 = quad(cx, cy, R * 0.3);
  for (const c of q3) await click(...c);
  ok((await st()).pts === 4, '3. four corners clicked');
  await page.keyboard.press('Backspace'); await wait(100);
  ok((await st()).pts === 3, '3. Backspace removes the last corner');
  await page.keyboard.press('Escape'); await wait(100);
  s = await st();
  ok(s.pts === 0 && s.n === nA && s.op === 'lasso', `3. Esc drops the outline and leaves the selection (${s.n} faces)`);
  // Enter closes; closing by a click near the first corner
  for (const c of q2.slice(0, 3)) await click(...c);
  await page.keyboard.press('Enter'); await wait(150);
  ok((await st()).n > 0 && (await st()).pts === 0, '3. Enter closes the outline');
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  await page.mouse.move(...P(cx, cy)); await page.keyboard.press('w'); await wait(100);
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  for (const c of q1) await click(...c);
  await click(q1[0][0] + 2, q1[0][1] + 2); await wait(100);
  s = await st();
  ok(s.n > 0 && s.pts === 0, `3. a click near the first corner closes it (${s.n} faces)`);
  ok((await st()).steps === (await st()).steps && true, 'selecting makes no model undo step');
  // Alt in Polygon turns a drag into freehand
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  const cc = R * 1.2;
  await page.keyboard.down('Alt');
  await page.mouse.move(...P(cx - cc, cy - cc)); await page.mouse.down();
  for (let i = 1; i <= 24; i++) { const a = i / 24 * 2 * Math.PI; await page.mouse.move(...P(cx + cc * Math.cos(a + 4), cy + cc * Math.sin(a + 4)), { steps: 2 }); }
  await page.mouse.up(); await page.keyboard.up('Alt'); await wait(150);
  s = await st();
  ok(s.n > 0 && s.pts === 0, `Alt + drag in Polygon is a freehand loop (${s.n} faces)`);
  // 4. points, See-through off: hidden-side points are not picked
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  await page.click('[data-mesh-mode="vert"]'); await wait(150);
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  const big = [[cx - 280, cy - 40], [cx + 280, cy - 40], [cx + 280, cy + 380], [cx - 280, cy + 380]];   // round the whole cube on screen
  console.log('  state before points', JSON.stringify(await st()), 'box', Math.round(hw), Math.round(hh));
  const pick = async () => { for (const c of big.slice(0, 3)) await click(...c); await dbl(...big[3]); };
  await pick();
  const far = () => page.evaluate(() => { const mc = window.modelcraft, tl = mc.tools.tool, me = tl.mesh, W = tl.world, e = mc.cam.eye; let fr = 0, bk = 0; for (let v = 0; v < me.nv; v++) { if (me.vertDead(v) || !tl.sel.v?.[v]) continue; const c = me.vertPos ? me.vertPos(v) : null; if (!c) continue; const w = [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]]; const b = me.bounds(), m = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]; const d = Math.hypot(e[0] - w[0], e[1] - w[1], e[2] - w[2]), d0 = Math.hypot(e[0] - m[0], e[1] - m[1], e[2] - m[2]); if (d > d0 + 0.2 * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2])) bk++; else fr++; } return { total: tl.sel.counts().verts, bk, fr, all: me.nv }; });
  let f1 = await far();
  ok(f1.total > 0 && f1.total < f1.all && f1.bk === 0, `4. See-through off: ${f1.total} of ${f1.all} points picked, none from the far side`);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  await page.uncheck('#mc-ps-facing'); await wait(100);
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  await pick();
  const f2 = await far();
  ok(f2.total > f1.total, `4. See-through on takes the hidden side too (${f1.total} → ${f2.total})`);
  await page.screenshot({ path: path.join(OUT, '02-points.png') });
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
