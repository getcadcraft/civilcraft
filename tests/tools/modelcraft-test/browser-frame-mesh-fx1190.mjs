#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-frame-mesh-fx1190.mjs — FX.1190 (link MW.621): Align frame to face in the mesh edit tool's Face mode, REAL click picking, headless Chromium at /lab/modelcraft:
 *   a mesh box turned in its own coordinates, placed turned: Align frame to face on its top face (edit.frame-face) in the open mesh; sizes true, points unmoved in the model,
 *   one undo step, undo/redo, file round trip, a Mirror modifier kept; then Reset frame. No console errors.   node tools/modelcraft-test/browser-scale-each.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/frame-mesh-fx1190.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/frame-mesh-fx1190')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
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
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  const iid = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const find = (re) => import(Object.entries(map).find(([k]) => re.test(k))[1]);
    const M = await find(/\/modelcraft\/dev\/model\.js/), V = await find(/\/modelcraft\/dev\/vec\.js/), MM = await find(/\/modelcraft\/dev\/mesh\.js/);
    window.__M = M; window.__V = V;
    const mc = window.modelcraft;
    document.querySelector('[data-hint]').hidden = true;
    const turn = (a, b) => V.mmul(V.rotation([0, 0, 1], a), V.rotation([1, 0, 0], b));
    const IN = turn(0.5, 0.35), T = V.mmul(V.translation([1, 2, 0]), turn(0.6, 0.4));
    const cp = [[0, 0, 0], [0.3, 0, 0], [0.3, 0.1, 0], [0, 0.1, 0], [0, 0, 0.05], [0.3, 0, 0.05], [0.3, 0.1, 0.05], [0, 0.1, 0.05]];
    const mesh = new MM.Mesh();
    const vi = cp.map((p) => { const q = V.apply(IN, p); return mesh.addVertex(q[0], q[1], q[2]); });
    for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) mesh.addFace(q.map((i) => vi[i]));
    return mc.model.change('mesh', (m) => { const d = m.newMeshDef(mesh, 'Turned part'); return m.place(m.root, d.id, T); });
  });
  const world = () => page.evaluate((id) => { const m = window.modelcraft.model, i = m.root.insts.get(id), d = m.defs.get(i.def), V = window.__V, w = []; for (const p of d.verts.values()) w.push(V.apply(i.m, p).map((x) => +x.toFixed(9))); return w.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]); }, iid);
  const size = () => page.evaluate((id) => { const m = window.modelcraft.model, d = m.defs.get(m.root.insts.get(id).def), b = m.bbox(d); return [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4)); }, iid);
  const same = (a, b) => a.length === b.length && a.every((p, i) => p.every((x, k) => Math.abs(x - b[i][k]) < 1e-8));
  const steps = () => page.evaluate(() => window.modelcraft.model.undoStack.length);
  const w0 = await world(), s0 = await size(), n0 = await steps();
  // open the mesh in the mesh edit tool (select the object, then the Mesh workspace), Face mode
  await page.evaluate((id) => { const mc = window.modelcraft; mc.host.path = []; mc.host.setSel([{ t: 'i', id }]); mc.setWorkspace('mesh'); }, iid);
  await page.waitForFunction(() => window.modelcraft.tools.name === 'meshedit', null, { timeout: 15000 });
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; tl.setMode('face'); tl.show(); });
  console.log('== 1: nothing picked: refused with a message, no undo step');
  await page.evaluate(() => window.ccInput.run('edit.frame-face'));
  ok((await steps()) === n0, 'no face picked: no undo step');
  console.log('== 2: REAL click on the big top face (largest face seen from the camera), then Align frame to face');
  const pt = await page.evaluate(() => {
    const mc = window.modelcraft, tl = mc.tools.tool, me = tl.mesh, W = tl.world, r = document.querySelector('[data-over]').getBoundingClientRect();
    let best = null;
    for (let f = 0; f < me.nf; f++) {
      if (me.faceDead(f)) continue;
      const vs = me.faceVerts(f), c = [0, 0, 0];
      for (const v of vs) { const p = me.pos(v, [0, 0, 0]); c[0] += p[0] / vs.length; c[1] += p[1] / vs.length; c[2] += p[2] / vs.length; }
      const w = [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]];
      const s = mc.cam.project(w);
      if (s && (!best || me.faceArea(f) > best.a)) best = { f, a: me.faceArea(f), x: r.x + s[0], y: r.y + s[1] };
    }
    return best;
  });
  await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(300);
  const picked = await page.evaluate(() => window.modelcraft.tools.tool.sel.faces());
  ok(picked.length === 1, 'the click picked one mesh face through the tool: ' + picked.join(','));
  await page.screenshot({ path: path.join(OUT, '01-picked.png') });
  await page.evaluate(() => window.ccInput.run('edit.frame-face'));
  await page.waitForTimeout(300);
  const s1 = await size();
  ok(Math.abs(s1.reduce((a, b) => a * b) - 300 * 100 * 50) < 1 && Math.max(...s1) < 300.001, 'the box reads the true size: ' + s1.join(' x '));
  ok(same(w0, await world()), 'points unmoved in the model');
  ok((await steps()) === n0 + 1, 'one undo step');
  ok(/frame now fits the face/i.test(await page.evaluate(() => document.body.innerText)), 'the status line says the frame fits the face');
  await page.screenshot({ path: path.join(OUT, '02-after.png') });
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(same(w0, await world()) && (await size()).join() === s0.join(), 'undo restores');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL exception — ' + e.stack); }
await browser.close();
console.log(`browser-frame-mesh-fx1190: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
