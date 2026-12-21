#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scad-export.mjs — PartCraft saves a .scad script (0.16 MW.1195) on /lab/partcraft, real clicks: a part with two bodies of
 * different colors (one module each, in its color, Z up, millimeters), an assembly of three placed parts (one module, three calls), the file
 * opened in /lab/modelcraft (size, volume against the part's own volume).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1195pc --lab --timeout 600 -- tools/partcraft-test/browser-scad-export.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-mw1195');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = () => page.textContent('[data-status]');
const open = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen); await page.evaluate(() => window.partcraft.built()); };
const menu = async (cmd) => { await page.evaluate(() => { document.querySelector('[data-export-menu]').open = false; }); await page.click('[data-export-menu] summary'); await page.click(`[data-export-menu] [data-cmd="${cmd}"]`); };
const got = async (act) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), act()]); const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), text: fs.readFileSync(f, 'utf8') }; };
/** The shared readers, from ModelCraft's copy, in the page: the scene's mesh count, triangles, size and per-mesh first face color. */
const readBack = (name, text) => page.evaluate(async ([n, t]) => {
  const M = await import('/assets/apps/modelcraft/dev/io/meshfmt/index.js');
  const s = await M.readMeshFormat(n, new TextEncoder().encode(t)), m = M.measure(s);
  return { meshes: s.meshes.length, tris: m.tris, min: m.min, max: m.max, unit: s.unit, colors: s.meshes.map((k) => Array.from(k.faceColors.subarray(0, 3)).map((v) => Math.round(v * 255))) };
}, [name, text]);
const sizeOf = (r) => r.max.map((v, i) => Math.round((v - r.min[i]) * 1e6) / 1e6);
const exactSolids = () => page.evaluate(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
const load = (spec) => page.evaluate(async (s) => {
  const dev = '/assets/apps/partcraft/dev/';
  const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js'), A = await import(dev + 'assembly.js');
  const front = { kind: 'base', name: 'front' };
  const box = (p, a, b, depth, op) => { const sk = S.newSketch(); S.addRect(sk, a, b); const f = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); P.addFeature(p, 'extrude', { sketch: f.id, op, end: 'blind', depth }); };
  if (s.kind === 'asm') {
    const asm = A.newAssembly('Trio');
    ['Base', 'Lid', 'Knob'].forEach((nm, i) => { const p = P.newPart(nm); box(p, [0, 0], [40, 30], 10, 'add'); p.studies = { render: { finish: 'paint-gloss', color: ['#c0392b', '#2b5fbd', '#00aa00'][i] } }; const inst = A.insertPart(asm, p); inst.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 60, 0, 0, 1]; });
    await window.partcraft.openText(JSON.stringify(asm), 'Trio.partcraft-asm.json');
  } else {
    const p = P.newPart('Pair'); box(p, [0, 0], [40, 30], 10, 'add'); box(p, [60, 0], [80, 20], 15, 'new');
    p.studies = { render: { finish: 'paint-gloss', color: '#c0392b' } };
    await window.partcraft.openText(JSON.stringify(p), 'Pair.partcraft.json');
  }
}, spec);

try {
  await open();
  console.log(await machine(page));
  console.log('\n== a part with two bodies of different colors');
  await exactSolids(); await open();
  await load({ kind: 'two' });
  await page.waitForFunction(() => window.partcraft.regen?.bodies?.length === 2 && window.partcraft.regen.faceBody);
  await page.evaluate(async () => {
    const FC = await import('/assets/apps/partcraft/dev/face-colors.js'), r = window.partcraft.regen, ids = [...new Set(r.faceBody)];
    const idx = r.faces.map((_, i) => i).filter((i) => r.faceBody[i] === ids[1]);
    window.partcraft.part.faceColors = FC.withFaceColor([], r.faces, idx, '#00aa00');
    await window.partcraft.built();
  });
  const shown = await page.evaluate(() => { const b = document.querySelector('[data-export-menu] [data-cmd="export-scad"]'); const o = document.querySelector('[data-export-menu] [data-cmd="export-amf"]'); return [b && b.textContent.trim(), !!(b && o && o.compareDocumentPosition(b) & 4)]; });
  await page.click('[data-export-menu] summary'); await page.screenshot({ path: path.join(OUT, '1-menu.png') }); await page.evaluate(() => { document.querySelector('[data-export-menu]').open = false; });
  ok(/SCAD/.test(shown[0] || '') && shown[1], 'the Export menu lists the script item after VRML and AMF: ' + shown[0]);
  ok(await page.locator('[data-mesh-unit]').count() === 1, 'the chord tolerance / unit fields are in the part properties');
  const w = await got(() => menu('export-scad')), sw = await status();
  ok(w.name === 'Pair.scad' && /^\/\/ Pair\n\/\/ millimeters, Z up\n/.test(w.text), 'a .scad text file: first lines name and "millimeters, Z up" — ' + w.name);
  ok((w.text.match(/^module /gm) || []).length === 2 && (w.text.match(/polyhedron\(/g) || []).length === 2, 'one module for each body');
  ok(/color\(\[0\.7529, 0\.2235, 0\.1686\]\)/.test(w.text) && /color\(\[0, 0\.6667, 0\]\)/.test(w.text), 'each module in its body color (red and green)');
  ok(/Saved Pair\.scad: 24 triangles in 2 shapes, millimeters\./.test(sw), 'status: ' + sw);
  const rd = await page.evaluate(async (text) => {
    const M = await import('/assets/apps/modelcraft/dev/io/meshfmt/index.js'), mf = await (await import('/assets/vendor/manifold-3d/current/manifold.js')).default();
    mf.setup();
    const s = await M.readMeshFormat('Pair.scad', new TextEncoder().encode(text), { manifold: mf }), m = M.measure(s);
    let vol = 0; for (const k of s.meshes) { let o = 0; for (let f = 0; f < k.counts.length; f++) { const a = k.idx[o] * 3; for (let j = 1; j + 1 < k.counts[f]; j++) { const b = k.idx[o + j] * 3, c = k.idx[o + j + 1] * 3, P = k.P; vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } o += k.counts[f]; } }
    const r = window.partcraft.regen, mesh = r.mesh || null;
    return { min: m.min, max: m.max, vol, tris: m.tris };
  }, w.text).catch((e) => ({ err: e.message }));
  console.log('  read back: ' + JSON.stringify(rd));
  ok(!rd.err && rd.vol > 0 && Math.abs(rd.vol - 18000) < 1, 'read back: Z up, volume 18000 mm3 (40x30x10 + 20x20x15), the box shapes exact so the chord tolerance changes nothing: ' + (rd.vol || rd.err));
  ok(!rd.err && Math.abs((rd.max[0] - rd.min[0]) - 80) < 1e-3 && Math.abs((rd.max[2] - rd.min[2]) - 30) < 1e-3 && Math.abs((rd.max[1] - rd.min[1]) - 15) < 1e-3, 'read back: 80 wide, 15 deep, 30 high (the part stands up Z)');
  await page.locator('[data-mesh-unit]').selectOption('in');
  const w2 = await got(() => menu('export-scad')); ok(w2.text === w.text, 'the unit choice of VRML and AMF files does not change the script');
  await page.locator('[data-mesh-unit]').selectOption('mm');
  await page.screenshot({ path: path.join(OUT, '2-two-bodies.png') });

  console.log('\n== an assembly of three placed parts');
  await open(); await load({ kind: 'asm' });
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await page.waitForTimeout(2000);
  const aw = await got(() => menu('export-scad')), saw = await status();
  console.log('  ' + saw);
  ok((aw.text.match(/^module /gm) || []).length === 3 && (aw.text.match(/^(color\(.*\) )?multmatrix|^[A-Za-z_0-9]+\(\);/gm) || []).length >= 3, 'assembly: modules and calls (each part its own module, placed once)');
  ok(/Saved Trio\.scad: 36 triangles in 3 shapes/.test(saw), 'assembly status: ' + saw);
  await page.screenshot({ path: path.join(OUT, '3-assembly.png') });

  console.log('\n== the script opened in /lab/modelcraft');
  const mc = await ctx.newPage(), mcProblems = [];
  mc.on('pageerror', (e) => mcProblems.push(e.message));
  await mc.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model);
  await mc.setInputFiles('[data-file-import]', path.join(OUT, 'Pair.scad'));
  await mc.waitForFunction(() => /Pair\.scad/.test(window.modelcraft.ui.msg.textContent), null, { timeout: 90000 });
  await mc.waitForTimeout(600);
  const sz = await mc.evaluate(() => { const b = window.modelcraft.model.bbox(); return [0, 1, 2].map((k) => Math.round((b.max[k] - b.min[k]) * 1e6) / 1e6); });
  ok(Math.abs(sz[0] - 0.08) < 1e-6 && Math.abs(sz[1] - 0.015) < 1e-6 && Math.abs(sz[2] - 0.03) < 1e-6, 'ModelCraft: 80 x 15 x 30 mm, Z up: ' + sz.join(' x '));
  await mc.screenshot({ path: path.join(OUT, '4-modelcraft.png') });
  ok(mcProblems.length === 0, 'ModelCraft: no page errors ' + mcProblems.join(' '));
  await mc.close();

  console.log('\n== a part with no solid');
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); await window.partcraft.openText(JSON.stringify(P.newPart('Empty')), 'Empty.partcraft.json'); });
  await page.waitForTimeout(800);
  let file = null; const onDl = (d) => { file = d.suggestedFilename(); }; page.on('download', onDl);
  await menu('export-scad'); await page.waitForTimeout(1200); const se = await status();
  ok(!file && se.trim().length > 0, 'no file for a part with no solid; status: ' + se);
  page.off('download', onDl);
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors or page errors' + (real.length ? ': ' + real.slice(0, 3).join(' / ') : ''));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => {});
}
await browser.close();
console.log(`\nmw1195 partcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
