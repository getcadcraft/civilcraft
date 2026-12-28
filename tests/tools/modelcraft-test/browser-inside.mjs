#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-inside.mjs — materials with an inside (dev/shading/inside.js) in the path tracer on a real graphics card, at
 * /lab/modelcraft: the same tinted glass 10 mm and 100 mm thick, fog with a lamp behind, wax against plain on a thin fin with
 * a lamp behind, an open body, the Shading panel's presets, the help guides.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1470 --lab --timeout 600 -- tools/modelcraft-test/browser-inside.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/inside');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true, webgpu: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => window.modelcraft?.view);
  await page.evaluate(() => {
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__mod = (f) => import(Object.entries(map).find(([k]) => k.split('?')[0].endsWith('/modelcraft/dev/' + f))?.[1] || '/assets/apps/modelcraft/dev/' + f);
  });
  console.log(await machine(page));

  /**
   * A scene of boxes [{at (lowest corner), size, inside, color, open}] and lamps, path traced 400 × 300 from the front.
   * → {engine, stats: per box {mean, sd} of the pixels in the given part of its face, png}
   */
  const shot = (name, boxes, { lamps = [], night = false, parts = null, exposure = 0, denoise = false, seconds = 25 } = {}) => page.evaluate(async ({ name, boxes, lamps, night, parts, exposure, denoise, seconds }) => {
    const mc = window.modelcraft, m = mc.model;
    const [{ Mesh, FL_SHARP }, W, MC, RP, L, G, C] = await Promise.all(['mesh.js', 'ws-shading.js', 'render-mc.js', 'render/render-pt.js', 'render/looks.js', 'shading/graph.js', 'camera.js'].map((f) => window.__mod(f)));
    m.change('scene', (mm) => {
      for (const iid of [...mm.root.insts.keys()]) mm.root.insts.delete(iid);
      mm.lights.clear();
      for (const b of boxes) {
        const g = G.newGraph(b.id), out = G.outputNode(g);
        Object.assign(out.values, { base_color: b.color || '#ffffff', specular_roughness: b.rough ?? 0.02 });
        const id = W.materials.create(b.id, g);
        W.materials.setInside(id, b.inside || null);
        const [sx, sy, sz] = b.size, p = [];
        for (let i = 0; i < 8; i++) p.push(i & 1 ? sx : 0, i & 2 ? sy : 0, i & 4 ? sz : 0);
        const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
        if (b.open) faces.splice(1, 1);
        const mesh = Mesh.fromArrays({ nv: 8, nf: faces.length, p: Float64Array.from(p), fc: Int32Array.from(faces, () => 4), fi: Int32Array.from(faces.flat()) });
        for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= FL_SHARP;   // a box's edges are sharp: smoothed normals would bend light like a lens
        const d = mm.newMeshDef(mesh, b.id);
        const iid = mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...b.at, 1]);
        mm.root.insts.get(iid).color = 'mat:' + id;
      }
      for (const l of lamps) mm.addLight(l);
    });
    mc.view.builtFor = null; mc.view.invalidate();
    mc.cam.persp = false; mc.cam.standard('front', { min: [-1.3, -0.2, -0.2], max: [1.3, 0.2, 1.4] });
    mc.view.invalidate();
    const settings = L.cleanSettings({ ...L.DEFAULTS, mode: 'hq', quality: 'good', sky: night ? 'clear' : 'white', ground: false, denoise, exposure, sun: night ? { month: 12, day: 21, hour: 0 } : null });
    const scene = MC.mcScene(m, mc.cam, undefined, settings);
    const w = 400, h = 300;
    const res = await RP.pathTraceStill(scene, settings, { w, h, engine: 'webgpu', seconds });
    res.release?.(); scene.dispose?.();
    const bmp = await createImageBitmap(res.blob), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
    const px = x.getImageData(0, 0, w, h).data;
    const at = (world) => { const s = mc.cam.project(world); return [w / 2 + (s[0] - mc.cam.w / 2) * h / mc.cam.h, s[1] * h / mc.cam.h]; };
    const stats = (parts || boxes.map((b) => ({ x: [b.at[0] + b.size[0] * 0.15, b.at[0] + b.size[0] * 0.85], z: [b.at[2] + b.size[2] * 0.15, b.at[2] + b.size[2] * 0.85] }))).map((part) => {
      const [u0, v1] = at([part.x[0], 0, part.z[0]]), [u1, v0] = at([part.x[1], 0, part.z[1]]);
      const values = [];
      for (let v = Math.round(v0); v < v1; v++) for (let u = Math.round(u0); u < u1; u++) { const i = (v * w + u) * 4; values.push(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]); }
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return { mean, sd: Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length), n: values.length };
    });
    return { engine: res.engine, fallback: String(res.fallback || ''), passes: res.passes, stats, png: c.toDataURL('image/png') };
  }, { name, boxes, lamps, night, parts, exposure, denoise, seconds }).then((r) => { fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; console.log('  ' + name + ': ' + r.engine + ' ' + r.fallback + ' ' + r.passes + ' passes ' + r.stats.map((s) => s.mean.toFixed(1) + '±' + s.sd.toFixed(1)).join(' | ')); return r; });

  // ---- tint by thickness ----
  const glass = { tint: '#4f9c7e', tintDepth: 0.05 };
  const t = await shot('1-tint', [{ id: 'thin', at: [-1.1, 0, 0], size: [1, 0.01, 1], inside: glass }, { id: 'thick', at: [0.1, 0, 0], size: [1, 0.1, 1], inside: glass }]);
  ok(t.engine === 'webgpu', 'the graphics card path tracer compiled and ran', t.engine + ' ' + t.fallback);
  ok(t.stats[1].mean < t.stats[0].mean - 25, 'the same glass is darker 100 mm thick than 10 mm', t.stats[0].mean.toFixed(1) + ' vs ' + t.stats[1].mean.toFixed(1));

  // ---- an open body renders as without an inside ----
  const o = await shot('2-open', [{ id: 'open', at: [-1.1, 0, 0], size: [1, 0.1, 1], inside: glass, open: true }, { id: 'plain', at: [0.1, 0, 0], size: [1, 0.1, 1], inside: null, open: true }]);
  ok(Math.abs(o.stats[0].mean - o.stats[1].mean) < 6, 'an open body looks as without the inside', o.stats[0].mean.toFixed(1) + ' vs ' + o.stats[1].mean.toFixed(1));
  const note = await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); return new Promise((r) => setTimeout(() => r(document.querySelector('[data-inside-open]')?.textContent || ''), 700)); });
  ok(/open/.test(note), 'Entity info says the body is open', note);

  // ---- fog with a lamp behind ----
  const lamp = { kind: 'area', p: [0, 1.2, 0.5], dir: [0, -1, 0], size: [0.25, 0.25], lumens: 60, color: '#ffffff' };
  const cube = (inside) => [{ id: 'c', at: [-0.5, 0, 0], size: [1, 0.6, 1], inside }];
  const ring = [{ x: [-0.4, -0.2], z: [0.2, 0.8] }, { x: [-0.45, 0.45], z: [0.05, 0.95] }];
  await shot('3-lamp-alone', [], { lamps: [lamp], night: true, parts: ring, exposure: -3 });
  const clear = await shot('3-clear', cube({ tint: '#ffffff', tintDepth: 1 }), { lamps: [lamp], night: true, parts: ring, exposure: -3 });
  const fog = await shot('4-fog', cube({ tint: '#ffffff', tintDepth: 1, fog: 0.4, fogColor: '#f0f0f0' }), { lamps: [lamp], night: true, parts: ring, exposure: -3 });
  ok(fog.stats[0].mean > clear.stats[0].mean + 3, 'fog: a soft halo beside the lamp behind', clear.stats[0].mean.toFixed(1) + ' → ' + fog.stats[0].mean.toFixed(1));
  ok(fog.stats[0].sd > clear.stats[0].sd, 'the variance there rises', clear.stats[0].sd.toFixed(1) + ' → ' + fog.stats[0].sd.toFixed(1));

  // the same as a person renders it (denoised): the picture for the log, and the halo stays after denoising
  const soft = await shot('4b-fog-denoised', cube({ tint: '#ffffff', tintDepth: 1, fog: 0.4, fogColor: '#f0f0f0' }), { lamps: [{ ...lamp, lumens: 600 }], night: true, parts: ring, exposure: -3, denoise: true });
  ok(soft.stats[0].mean > 8, 'fog: the halo shows in the denoised picture', soft.stats[0].mean.toFixed(1) + '±' + soft.stats[0].sd.toFixed(1));

  // ---- a thin fin with a lamp behind: wax against the same color without an inside ----
  const fin = (inside) => [{ id: 'f', at: [-0.5, 0, 0], size: [1, 0.005, 1], color: '#efe0bd', rough: 0.45, inside }];
  const big = { ...lamp, p: [0, 0.4, 0.5], size: [0.8, 0.8], lumens: 600 };
  const plain = await shot('5-plain-fin', fin(null), { lamps: [big], night: true });
  const wax = await shot('6-wax-fin', fin({ glow: 0.8, glowDepth: 0.012 }), { lamps: [big], night: true });
  ok(wax.stats[0].mean > plain.stats[0].mean + 15, 'wax: the fin is brighter with a light behind than a plain material', plain.stats[0].mean.toFixed(1) + ' → ' + wax.stats[0].mean.toFixed(1));

  // ---- the Shading panel ----
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.modelcraft.setWorkspace('shading'); });
  await page.waitForSelector('[data-shading-inside-preset]', { timeout: 30000 });
  await page.selectOption('[data-shading-inside-preset]', 'jade'); await page.waitForTimeout(800);
  ok(await page.locator('[data-shading-inside]').count() === 1 && (await page.locator('#mc-inside-glow').inputValue()) === '0.5', 'a ready material with an inside, its settings in the panel');
  await page.selectOption('[data-shading-inside-preset]', 'smoke'); await page.waitForTimeout(800);
  await page.locator('#mc-inside-fog').fill('120 mm'); await page.locator('#mc-inside-fog').press('Enter'); await page.waitForTimeout(500);
  const fogSet = await page.evaluate(async () => { const W = await window.__mod('ws-shading.js'); return W.materials.list().at(-1).inside; });
  ok(Math.abs(fogSet.fog - 0.12) < 1e-9 && fogSet.tint === '#ffffff', 'the fog distance is typed with a unit', JSON.stringify(fogSet));
  await page.locator('[data-shading-inside]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, '7-panel.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);
