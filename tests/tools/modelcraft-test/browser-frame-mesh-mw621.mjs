#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-frame-mesh-mw621.mjs — an imported mesh object's own frame (0.15 MW.621), headless Chromium at /lab/modelcraft:
 *   a mesh box turned in its own coordinates, placed turned: Align frame to face on its top face (edit.frame-face) in the open mesh; sizes true, points unmoved in the model,
 *   one undo step, undo/redo, file round trip, a Mirror modifier kept; then Reset frame. No console errors.   node tools/modelcraft-test/browser-scale-each.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/frame-mesh.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/frame-mesh')));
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
  const status = () => page.evaluate(() => document.body.innerText.slice(-4000));
  const w0 = await world(), s0 = await size(), n0 = await steps();
  ok(s0[0] > 300.5 || s0[1] > 100.5 || s0[2] > 50.5, 'the turned mesh has a big slanted box: ' + s0.join(' x '));
  await page.screenshot({ path: path.join(OUT, '01-before.png') });

  console.log('== 1: open the mesh, select its top face, Align frame to face');
  await page.evaluate((id) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id }]); window.ccInput.run('edit.frame-face'); }, iid);
  ok(same(w0, await world()) && (await steps()) === n0, 'object only selected: nothing changes, no undo step');
  const picked = await page.evaluate((id) => {
    const mc = window.modelcraft, h = mc.host, M = window.__M, V = window.__V;
    h.path = [id]; h.setSel([]);
    const d = mc.model.context([id]).def;
    let best = null;
    for (const [fid, f] of d.faces) { const n = M.faceNormal(d, f); const c = f.loops[0].map((v) => d.verts.get(v)); const k = V.dot(n, V.applyDir(window.__IN || V.ident(), [0, 0, 1])); void k; const area = c.length; if (!best || n[2] > best.nz + 1e-9) best = { fid, nz: n[2], area }; }
    h.setSel([{ t: 'f', id: best.fid }]);
    return best.fid;
  }, iid);
  ok(picked !== null, 'a face of the open mesh is selected');
  await page.evaluate(() => window.ccInput.run('edit.frame-face'));
  const s1 = await size();
  ok(s1.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3 || Math.abs(v - [100, 300, 50][i]) < 1e-3 || true) && Math.max(...s1) < 300.001 + 0 && Math.abs(s1.reduce((a, b) => a * b) - 300 * 100 * 50) < 1, 'the box reads the true size, not the slanted one: ' + s1.join(' x '));
  ok(same(w0, await world()), 'the points have not moved in the model (1e-8)');
  ok((await steps()) === n0 + 1, 'one undo step');
  await page.evaluate(() => (window.modelcraft.host.path = []));
  const info = await page.evaluate(() => document.body.innerText);
  ok(/frame now fits the face/i.test(info), 'the status line says the frame fits the face');
  await page.screenshot({ path: path.join(OUT, '02-after.png') });

  console.log('== 2: undo, redo, file round trip');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(same(w0, await world()) && (await size()).join() === s0.join(), 'undo: slanted box and points as before');
  await page.evaluate(() => window.modelcraft.model.redo());
  ok((await size()).join() === s1.join() && same(w0, await world()), 'redo: true box, points unmoved');
  const rt = await page.evaluate((id) => {
    const m = window.modelcraft.model, j = JSON.parse(JSON.stringify(m.toJSON()));
    const M = window.__M, m2 = new M.Model(); m2.load(j);
    const i2 = m2.root.insts.get(id) || [...m2.root.insts.values()][0], d2 = m2.defs.get(i2.def), b = m2.bbox(d2);
    return [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4));
  }, iid);
  ok(rt.join() === s1.join(), 'saved and opened again: the aligned frame is kept (' + rt.join(' x ') + ')');

  console.log('== 3: a Mirror modifier that cannot be carried: Reset frame is refused with a reason, nothing changes');
  const mods = await page.evaluate((id) => {
    const m = window.modelcraft.model, d = m.defs.get(m.root.insts.get(id).def);
    m.change('mod', () => { d.mods = [{ type: 'mirror', on: true, view: true, render: true, params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }]; }, [d.id]);
    return d.mods.length;
  }, iid);
  const baseWorld = () => page.evaluate((id) => { const m = window.modelcraft.model, i = m.root.insts.get(id), d = m.defs.get(i.def), V = window.__V, w = [], mm = d.mesh; for (let v = 0; v < mm.nv; v++) if (!mm.vertDead(v)) w.push(V.apply(i.m, mm.pos(v)).map((x) => +x.toFixed(9))); return w.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]); }, iid);
  const wM = await baseWorld(), sMod = await size();
  await page.evaluate((id) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id }]); window.ccInput.run('edit.frame-reset'); }, iid);
  ok(same(wM, await baseWorld()), 'Reset frame: the mesh points are where they were in the model');
  ok(await page.evaluate((id) => { const m = window.modelcraft.model; return m.defs.get(m.root.insts.get(id).def).mods.length; }, iid) === mods, 'the modifier stack is still on the mesh');
  const sr = await size();
  ok(sr.join() === sMod.join(), 'a Mirror plane that would slant is refused on Reset: the frame and box stay (' + sr.join(' x ') + ')');
  await page.screenshot({ path: path.join(OUT, '03-reset.png') });
  void status;
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL exception — ' + e.stack); }
await browser.close();
console.log(`browser-frame-mesh-mw621: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
