#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-frame-face.mjs — an object's own frame (0.14 MW.473), headless Chromium at /lab/modelcraft:
 *   1  a box 300 x 100 x 50 turned 30 about blue and 20 about red, grouped: slanted box; Align frame to face on its top face: true sizes, nothing moved
 *   2  Scale along the red axis stretches along its own length
 *   3  a component with three copies at different angles: align one, all three stay put
 *   4  Reset frame, undo and redo both steps
 *   5 to 8 (0.15 MW.621) a turned STL-like mesh object: aligned, nothing moved; stretch along red, undo, redo; a Mirror modifier carried, an Array refused; save text reopened; Reset frame
 * No console errors.   node tools/modelcraft-test/browser-scale-each.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/frame-face.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/frame-face')));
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
  const setup = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const V = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/vec\.js/.test(k))[1]);
    window.__M = M; window.__V = V;
    const mc = window.modelcraft;
    document.querySelector('[data-hint]').hidden = true;
    const turn = V.mmul(V.rotation([0, 0, 1], 30 * Math.PI / 180), V.rotation([1, 0, 0], 20 * Math.PI / 180));
    // a box 300 x 100 x 50 mm (metres), turned, then grouped
    const gid = mc.model.change('box', (m) => {
      M.addPolygon(m.root, [[0, 0, 0], [0.3, 0, 0], [0.3, 0.1, 0], [0, 0.1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.05);
      const all = [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f }));
      M.transformSel(m.root, all, turn);
      return m.makeGroup(m.root, all, 'group');
    });
    // a component with three copies at different angles
    const cid = mc.model.change('comp', (m) => {
      M.addPolygon(m.root, [[3, 0, 0], [3.3, 0, 0], [3.3, 0.1, 0], [3, 0.1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.05);
      const fs = [...m.root.faces.keys()].filter((f) => m.root.faces.get(f).loops[0].every((v) => m.root.verts.get(v)[0] >= 3 - 1e-9)).map((f) => ({ t: 'f', id: f }));
      const iid = m.makeGroup(m.root, fs, 'component');
      const d = m.root.insts.get(iid).def;
      m.root.insts.get(iid).m = V.mmul(V.translation([3, 0, 0]), V.rotation([0, 0, 1], 0.4));
      m.place(m.root, d, V.mmul(V.translation([4, 1, 0]), turn));
      m.place(m.root, d, V.mmul(V.translation([5, 2, 0]), V.rotation([0, 1, 0], -0.7)));
      return iid;
    });
    return { gid, cid };
  });
  const state = (id) => page.evaluate((id) => { const m = window.modelcraft.model, i = m.root.insts.get(id), d = m.defs.get(i.def), b = m.bbox(d); const V = window.__V; const w = []; for (const p of d.verts.values()) w.push(V.apply(i.m, p).map((x) => +x.toFixed(9))); return { size: [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4)), w: w.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]) }; }, id);
  const allWorld = () => page.evaluate(() => { const m = window.modelcraft.model, V = window.__V, w = []; m.walk((d, wm, p) => { if (p.length) for (const v of d.verts.values()) w.push(V.apply(wm, v).map((x) => +x.toFixed(9))); }); return w.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]); });
  const sameW = (a, b) => a.length === b.length && a.every((p, i) => p.every((x, k) => Math.abs(x - b[i][k]) < 1e-8));
  const status = () => page.evaluate(() => (document.querySelector('[data-status], .mc-status, #status') || {}).textContent || '');
  const steps0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);

  console.log('== 1: the slanted box, Align frame to face');
  const g0 = await state(setup.gid);
  ok(g0.size[0] > 300.5 || g0.size[1] > 100.5 || g0.size[2] > 50.5, 'the grouped turned box has a big slanted box: ' + g0.size.join(' x '));
  await page.screenshot({ path: path.join(OUT, '01-before.png') });
  // no face selected: the prompt asks for one
  await page.evaluate((id) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id }]); window.ccInput.run('edit.frame-face'); }, setup.gid);
  ok((await state(setup.gid)).size.join() === g0.size.join() && await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0, 'no face selected: nothing changes, no undo step');
  // open the group, select its top face (the one with the highest mean z in the group's own frame, normal along +n of the turned block)
  const w0 = await allWorld();
  await page.evaluate((id) => {
    const mc = window.modelcraft, h = mc.host, M = window.__M;
    h.path = [id]; h.setSel([]);
    const d = mc.ctxDef ? mc.ctxDef() : mc.model.context([id]).def;
    let best = null;
    for (const [fid, f] of d.faces) { const n = M.faceNormal(d, f); const c = f.loops[0].map((v) => d.verts.get(v)); const mz = c.reduce((s, p) => s + p[2], 0) / c.length; const al = Math.abs(n[2]); if (!best || al + mz * 1e-3 > best.k) best = { fid, k: al + mz * 1e-3, mz }; }
    h.setSel([{ t: 'f', id: best.fid }]);
    window.ccInput.run('edit.frame-face');
  }, setup.gid);
  const g1 = await state(setup.gid);
  ok(g1.size.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'Entity info sizes read 300, 100, 50: ' + g1.size.join(' x '));
  ok(sameW(w0, await allWorld()), 'the block has not moved (every vertex the same, 1e-8)');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0 + 1, 'one undo step');
  await page.evaluate(() => (window.modelcraft.host.path = []));
  await page.screenshot({ path: path.join(OUT, '02-after.png') });

  console.log('== 2: Scale along red');
  const gS = await page.evaluate((id) => {
    const mc = window.modelcraft, m = mc.model, V = window.__V, i = m.root.insts.get(id), d = m.defs.get(i.def);
    const b0 = m.bbox(d), L0 = b0.max[0] - b0.min[0];
    m.change('scale', () => { i.m = V.mmul(i.m, V.scaling([1, 1, 1], [0, 0, 0])); });
    return L0;
  }, setup.gid);
  void gS;
  const sc = await page.evaluate((id) => {
    const m = window.modelcraft.model, M = window.__M, i = m.root.insts.get(id), d = m.defs.get(i.def);
    const b = m.bbox(d);
    m.change('stretch', () => M.stretch(d, [1, 0, 0], b.max[0], 0.3, { boxOf: (x) => m.bbox(m.defs.get(x)) }));
    const a = m.bbox(d);
    return [0, 1, 2].map((k) => +((a.max[k] - b.min[k] * 0 - a.min[k]) * 1000).toFixed(3));
  }, setup.gid);
  ok(Math.abs(sc[0] - 600) < 1e-2 && Math.abs(sc[1] - 100) < 1e-2 && Math.abs(sc[2] - 50) < 1e-2, 'stretching along red: 600 x 100 x 50, the width and height untouched: ' + sc.join(' x '));
  await page.evaluate(() => window.modelcraft.model.undo());
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 3: a component with three copies');
  const wC = await allWorld();
  const cdef = await page.evaluate((id) => window.modelcraft.model.root.insts.get(id).def, setup.cid);
  await page.evaluate((id) => {
    const mc = window.modelcraft, h = mc.host, M = window.__M;
    h.path = [id]; h.setSel([]);
    const d = mc.model.context([id]).def;
    let best = null;
    for (const [fid, f] of d.faces) { const n = M.faceNormal(d, f); if (!best || Math.abs(n[2]) > best.k) best = { fid, k: Math.abs(n[2]) }; }
    h.setSel([{ t: 'f', id: best.fid }]);
    window.ccInput.run('edit.frame-face');
    h.path = [];
  }, setup.cid);
  ok(sameW(wC, await allWorld()), 'all three copies stay in place');
  const sizes3 = await page.evaluate((cdef) => { const m = window.modelcraft.model, d = m.defs.get(cdef), b = m.bbox(d); return [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4)); }, cdef);
  ok(sizes3.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'the shared definition reads 300 x 100 x 50 for every copy: ' + sizes3.join(' x '));

  console.log('== 4: Reset frame, undo, redo');
  const wB = await allWorld();
  await page.evaluate((id) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id }]); window.ccInput.run('edit.frame-reset'); }, setup.gid);
  ok(sameW(wB, await allWorld()), 'Reset frame: nothing moved');
  const g2 = await state(setup.gid);
  ok(g2.size[0] > 300.5 || g2.size[1] > 100.5 || g2.size[2] > 50.5, 'the slanted box is back: ' + g2.size.join(' x '));
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await state(setup.gid)).size.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'undo: true sizes again');
  await page.evaluate(() => window.modelcraft.model.redo());
  ok((await state(setup.gid)).size.join() === g2.size.join(), 'redo: slanted again');
  ok(sameW(wB, await allWorld()), 'nothing moved through undo and redo');
  void status;
  await page.screenshot({ path: path.join(OUT, '03-reset.png') });

  console.log('== 5: a turned STL box (a mesh object): Align frame to face, nothing moves');
  const mk = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const MM = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/mesh\.js/.test(k))[1]);
    const M = window.__M, V = window.__V, mc = window.modelcraft;
    const cp = [[0, 0, 0], [0.3, 0, 0], [0.3, 0.1, 0], [0, 0.1, 0], [0, 0, 0.05], [0.3, 0, 0.05], [0.3, 0.1, 0.05], [0, 0.1, 0.05]];
    const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const build = (IN) => { const me = new MM.Mesh(); const vi = cp.map((p) => { const q = V.apply(IN, p); return me.addVertex(q[0], q[1], q[2]); }); for (const q of quads) me.addFace(q.map((i) => vi[i])); return me; };
    const turnB = V.mmul(V.rotation([0, 0, 1], 30 * Math.PI / 180), V.rotation([1, 0, 0], 30 * Math.PI / 180));
    const out = {};
    mc.model.change('stl', (m) => { const d = m.newMeshDef(build(turnB), 'Turned STL'); out.mid = m.place(m.root, d.id, V.translation([0, 3, 0])); out.did = d.id; });
    // a second mesh with a Mirror modifier: half a box turned about red only, so the mirror plane is square to its long edge
    mc.model.change('half', (m) => { const d = m.newMeshDef(build(V.rotation([1, 0, 0], 0.35)), 'Half'); d.mods = [{ type: 'mirror', on: true, view: true, render: true, params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }]; out.hid = m.place(m.root, d.id, V.translation([0, 6, 0])); out.hdid = d.id; });
    return out;
  });
  const meshState = (id) => page.evaluate((id) => {
    const m = window.modelcraft.model, V = window.__V, i = m.root.insts.get(id), d = m.defs.get(i.def), S = d.shown, w = [];
    for (let v = 0; v < S.nv; v++) if (!S.vertDead(v)) w.push(V.apply(i.m, S.pos(v)).map((x) => +x.toFixed(9)));
    const b = m.bbox(d);
    return { size: [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4)), w: w.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]), mods: JSON.stringify(d.mods) };
  }, id);
  const pickTop = (id) => page.evaluate(async (id) => {
    const mc = window.modelcraft, h = mc.host, M = window.__M, m = mc.model, i = m.root.insts.get(id), d = m.defs.get(i.def);
    h.path = [id]; h.setSel([]);
    let best = null;
    for (const [fid, f] of d.faces) { const n = M.faceNormal(d, f); const c = f.loops[0].map((v) => d.verts.get(v)); const mz = c.reduce((s, p) => s + p[2], 0) / c.length; const k = Math.abs(n[2]) + mz * 1e-3; if (!best || k > best.k) best = { fid, k }; }
    h.setSel([{ t: 'f', id: best.fid }]);
    await window.ccInput.run('edit.frame-face');
    h.path = [];
  }, id);
  const stepsM = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const m0 = await meshState(mk.mid);
  ok(m0.size[0] > 300.5 || m0.size[1] > 100.5 || m0.size[2] > 50.5, 'the turned STL has a big slanted box: ' + m0.size.join(' x '));
  await pickTop(mk.mid);
  const m1 = await meshState(mk.mid);
  ok(m1.size.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'the size box hugs the box: ' + m1.size.join(' x '));
  ok(sameW(m0.w, m1.w), 'no vertex moved in the model (every point, 1e-8)');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === stepsM + 1, 'one undo step');
  await page.screenshot({ path: path.join(OUT, '04-mesh-after.png') });

  console.log('== 6: stretch along red, undo, redo');
  const worldLen = () => page.evaluate((id) => { const m = window.modelcraft.model, i = m.root.insts.get(id), b = m.bbox(m.defs.get(i.def)); return [0, 1, 2].map((k) => +(Math.hypot(i.m[4 * k], i.m[4 * k + 1], i.m[4 * k + 2]) * (b.max[k] - b.min[k]) * 1000).toFixed(3)); }, mk.mid);
  await page.evaluate((id) => {
    const m = window.modelcraft.model, V = window.__V, i = m.root.insts.get(id), d = m.defs.get(i.def);
    m.change('stretch', (mm) => { const j = mm.root.insts.get(id); j.m = V.mmul(j.m, [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });   // what the red scale grip does to a mesh object: its placement grows along its own red
    return null;
  }, mk.mid);
  const st = await worldLen();
  ok(Math.abs(st[0] - 600) < 1e-2 && Math.abs(st[1] - 100) < 1e-2 && Math.abs(st[2] - 50) < 1e-2, 'it grows along its own edge: 600 x 100 x 50: ' + st.join(' x '));
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(sameW(m1.w, (await meshState(mk.mid)).w), 'undo: back to 300 long, nothing moved');
  await page.evaluate(() => window.modelcraft.model.redo());
  ok(Math.abs((await worldLen())[0] - 600) < 1e-2, 'redo: 600 long again');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 7: a mesh with a Mirror modifier: the mirrored half stays');
  const h0 = await meshState(mk.hid);
  ok(h0.w.length > 8, 'the mirrored result has both halves: ' + h0.w.length + ' points');
  await pickTop(mk.hid);
  const h1 = await meshState(mk.hid);
  ok(sameW(h0.w, h1.w), 'every point of the mirrored result is where it was');
  ok(h1.size.every((v, i) => Math.abs(v - [600, 100, 50][i]) < 1e-3), 'the box hugs both halves: ' + h1.size.join(' x '));
  // an Array is refused with the reason, nothing changes
  await page.evaluate((did) => { const m = window.modelcraft.model; m.change('arr', () => { m.defs.get(did).mods = [{ type: 'array', on: true, view: true, render: true, params: { count: 2, mode: 'linear', rel: [1, 0, 0], abs: [0, 0, 0] } }]; }); }, mk.hdid);
  const stepsR = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const hArr = await meshState(mk.hid);
  await pickTop(mk.hid);
  ok(sameW(hArr.w, (await meshState(mk.hid)).w) && await page.evaluate(() => window.modelcraft.model.undoStack.length) === stepsR, 'an Array modifier: refused, no point moved, no undo step');
  await page.evaluate((did) => { const m = window.modelcraft.model; m.change('arr', () => { m.defs.get(did).mods = []; }); }, mk.hdid);

  console.log('== 8: save, reopen, Reset frame');
  const re = await page.evaluate((id) => {
    const mc = window.modelcraft, M = window.__M, V = window.__V, j = JSON.parse(mc.model.snapshot());
    const m2 = new M.Model(); m2.load(j);
    const i = m2.root.insts.get(id), d = m2.defs.get(i.def), b = m2.bbox(d);
    return [0, 1, 2].map((k) => +((b.max[k] - b.min[k]) * 1000).toFixed(4));
  }, mk.mid);
  ok(re.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'reopened from the saved text: still 300 x 100 x 50 ' + re.join(' x '));
  const wR = (await meshState(mk.mid)).w;
  await page.evaluate((id) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id }]); window.ccInput.run('edit.frame-reset'); }, mk.mid);
  const r1 = await meshState(mk.mid);
  ok(sameW(wR, r1.w), 'Reset frame: no vertex moved');
  ok(r1.size[0] > 300.5 || r1.size[1] > 100.5 || r1.size[2] > 50.5, 'the box is level with the model again: ' + r1.size.join(' x '));
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await meshState(mk.mid)).size.every((v, i) => Math.abs(v - [300, 100, 50][i]) < 1e-3), 'undo: the true sizes again');
  await page.screenshot({ path: path.join(OUT, '05-mesh-reset.png') });
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL exception — ' + e.stack); }
await browser.close();
console.log(`browser-frame-face: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
