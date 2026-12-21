#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1087.mjs — PartCraft saves VRML and AMF (0.16 MW.1087) on /lab/partcraft, real clicks, the downloads read back by the
 * shared readers (loaded in the page from ModelCraft's copy): a part with two bodies of different colors (Exact Solids on), VRML in
 * millimeters, AMF in inches (the unit choice beside the chord tolerance), an assembly of three placed parts as one VRML, a part
 * with no solid refused, and both files opened in /lab/modelcraft.
 *   tools/gpu-remote/run.sh --session mw1087 --lab -- tools/partcraft-test/browser-mw1087.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-mw1087');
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
  await page.evaluate(async () => {   // the second body painted green, face by face (what the Render workspace's face colors store)
    const FC = await import('/assets/apps/partcraft/dev/face-colors.js'), r = window.partcraft.regen, ids = [...new Set(r.faceBody)];
    const idx = r.faces.map((_, i) => i).filter((i) => r.faceBody[i] === ids[1]);
    window.partcraft.part.faceColors = FC.withFaceColor([], r.faces, idx, '#00aa00');
    await window.partcraft.built();
  });
  const shown = await page.evaluate(() => ['export-wrl', 'export-amf'].map((c) => { const b = document.querySelector(`[data-export-menu] [data-cmd="${c}"]`); return b ? b.textContent.trim() : null; }));
  await page.click('[data-export-menu] summary'); await page.screenshot({ path: path.join(OUT, '1-menu.png') }); await page.evaluate(() => { document.querySelector('[data-export-menu]').open = false; });
  ok(shown.every(Boolean) && /VRML/.test(shown[0]) && /AMF/.test(shown[1]), 'the Export menu lists: ' + shown.join(' | '));
  const unitSel = page.locator('[data-mesh-unit]');
  ok(await unitSel.count() === 1 && await unitSel.inputValue() === 'mm', 'the unit choice is in the part properties, millimeters by default');
  const w = await got(() => menu('export-wrl')), sw = await status();
  const rw = await readBack('Pair.wrl', w.text);
  ok(w.name === 'Pair.wrl' && w.text.startsWith('#VRML V2.0 utf8') && (w.text.match(/\bDEF /g) || []).length === 2, 'VRML: header, two DEF shapes — ' + w.name);
  ok(rw.meshes === 2 && rw.tris === 24 && rw.unit === 0.001, 'readVrml: two shapes, 24 triangles, unit millimeter — ' + JSON.stringify([rw.meshes, rw.tris, rw.unit]));
  console.log('  size ' + sizeOf(rw).join(' x ') + ' (Y up), colors ' + JSON.stringify(rw.colors));
  ok(sizeOf(rw).slice().sort((a, b) => a - b).join() === '15,30,80', 'VRML: the part\'s box, 80 x 30 x 15 mm (millimeters)');
  ok(new Set(rw.colors.map((c) => c.join())).size === 2 && rw.colors.some((c) => c.join() === '0,170,0'), 'VRML: the two bodies have two colors (one green) — ' + JSON.stringify(rw.colors));
  ok(/Saved Pair\.wrl: 24 triangles in 2 shapes, numbers in millimeters \(Y up\)\./.test(sw), 'status: ' + sw);
  // AMF in inches
  await unitSel.selectOption('in');
  ok((await unitSel.inputValue()) === 'in', 'the unit choice now says inches');
  const a = await got(() => menu('export-amf')), sa = await status(), ra = await readBack('Pair.amf', a.text);
  ok(/<amf unit="inch"/.test(a.text) && (a.text.match(/<object /g) || []).length === 2 && ra.meshes === 2 && ra.unit === 0.0254, 'AMF: unit="inch", two objects — ' + sa);
  ok(Math.abs(Math.max(...sizeOf(ra)) * 25.4 - Math.max(...sizeOf(rw))) < 1e-4, 'AMF: numbers 25.4 times smaller than the VRML in millimeters (' + Math.max(...sizeOf(ra)) + ' in)');
  await unitSel.selectOption('mm');
  const a2 = await got(() => menu('export-amf')); ok(/<amf unit="millimeter"/.test(a2.text), 'AMF in millimeters again');
  await page.screenshot({ path: path.join(OUT, '2-two-bodies.png') });

  console.log('\n== an assembly of three placed parts');
  await open(); await load({ kind: 'asm' });
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await page.waitForTimeout(2000);
  const aw = await got(() => menu('export-wrl')), saw = await status(), raw = await readBack('Trio.wrl', aw.text);
  console.log('  ' + saw);
  ok((aw.text.match(/\bDEF /g) || []).length === 3 && raw.meshes === 3 && raw.tris === 36 && Math.abs(raw.max[0] - 160) < 1e-6 && Math.abs(raw.min[0]) < 1e-6, 'assembly VRML: three shapes, each at its place (0 to 160 mm across) — ' + JSON.stringify([raw.meshes, raw.min[0], raw.max[0]]));
  ok(raw.colors.map((c) => c.join()).join('|') === '192,57,43|43,95,189|0,170,0', 'assembly VRML: each shape in its part color — ' + JSON.stringify(raw.colors));
  await page.screenshot({ path: path.join(OUT, '3-assembly.png') });

  console.log('\n== both files opened in /lab/modelcraft');
  const mc = await ctx.newPage(), mcProblems = [];
  mc.on('pageerror', (e) => mcProblems.push(e.message));
  const openIn = async (file, name) => {
    await mc.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model);
    await mc.evaluate(() => { window.modelcraft.ui.msg.textContent = ''; });
    await mc.setInputFiles('[data-file-import]', file);
    await mc.waitForFunction((n) => window.modelcraft.ui.msg.textContent.includes(n), name, { timeout: 90000 });
    await mc.waitForTimeout(500);
    return mc.evaluate(() => { const m = window.modelcraft.model, defs = [...m.defs.values()].filter((d) => d.mesh && d.mesh.faceCount); const b = m.bbox(); return { n: defs.length, size: [0, 1, 2].map((k) => Math.round((b.max[k] - b.min[k]) * 1e6) / 1e6) }; });
  };
  const mw = await openIn(path.join(OUT, 'Pair.wrl'), 'Pair.wrl'), ma = await openIn(path.join(OUT, 'Pair.amf'), 'Pair.amf');
  console.log('  Pair.wrl in ModelCraft: ' + JSON.stringify(mw) + '; Pair.amf: ' + JSON.stringify(ma));
  ok(mw.n === 2 && ma.n === 2 && Math.abs(Math.max(...mw.size) - 0.08) < 1e-6 && Math.abs(Math.max(...ma.size) - 0.08) < 1e-6, 'ModelCraft: two shapes, 80 mm across (0.08 m), VRML and AMF alike');
  await mc.screenshot({ path: path.join(OUT, '4-modelcraft.png') });
  ok(mcProblems.length === 0, 'ModelCraft: no page errors ' + mcProblems.join(' '));
  await mc.close();

  console.log('\n== a part with no solid');
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); await window.partcraft.openText(JSON.stringify(P.newPart('Empty')), 'Empty.partcraft.json'); });
  await page.waitForTimeout(800);
  let file = null; const onDl = (d) => { file = d.suggestedFilename(); }; page.on('download', onDl);
  await menu('export-wrl'); await page.waitForTimeout(1200); const se = await status();
  ok(!file && se.trim().length > 0, 'no file for a part with no solid; status: ' + se);
  page.off('download', onDl);
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors or page errors (a 429 from the busy test server is not counted)' + (real.length ? ': ' + real.slice(0, 3).join(' / ') : ''));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => {});
}
await browser.close();
console.log(`\nmw1087 partcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
