#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-krn-outlines.mjs — 0.15 MW.387: Solid from outlines built by Exact Solids (krn-build.js: exact prisms intersected on the nurbs engine), in Node.
 * Checks the wedge (a circle of radius 10 on top, a triangle 20 wide and 15 high on the front) against its closed-form volume, a third outline,
 * a plane turned 45 degrees (7626 mm3), Cut and New body, the refusals (open sketch, parallel planes), a sketch of two separate regions (the mesh kernel's, a fallback),
 * and that the mesh kernel gives the same volume.
 *   node tools/partcraft-test/test-krn-outlines.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (n) => console.log('\n== ' + n);
await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
const held = [];
const xb = async (part) => { try { const r = await buildExact(part, K, { checkpoints: false }); held.push(r); return r; } catch (e) { if (e && e.why) return { fellBack: e, krn: { fallback: { feature: e.feature, why: e.why } }, results: new Map(), bodies: [], faces: [] }; throw e; } };
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' }, right = { kind: 'base', name: 'right' };
const R = 10, H = 15;
const area = (x) => 2 * (x * Math.sqrt(Math.max(0, R * R - x * x)) + R * R * Math.asin(Math.min(1, x / R)));
let WEDGE = 0; { const n = 20000; for (let k = 0; k < n; k++) WEDGE += area(R * (1 - (k + 0.5) / n)) * (H / n); }
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
const wedgePart = (op = 'add') => {
  const part = P.newPart('Wedge'); part.resolution = 256;
  const a = sketchOn(part, top, (sk) => S.addCircle(sk, [0, 0], R));
  const b = sketchOn(part, front, (sk) => { S.addLine(sk, [-R, 0], [R, 0]); S.addLine(sk, [R, 0], [0, H]); S.addLine(sk, [0, H], [-R, 0]); });
  const o = P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op });
  return { part, a, b, o };
};
try {
  section('outlines on the exact kernel: the wedge');
  {
    const { part, o } = wedgePart();
    const r = await xb(part);
    ok(!r.krn.fallback && r.krn.method === 'exact', 'built by Exact Solids, no fallback: ' + JSON.stringify(r.krn.fallback || r.krn.method));
    ok(r.results.get(o.id)?.status === 'ok', 'the step is ok: ' + why(r));
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, WEDGE, 0.002), `volume ${r.bodies[0]?.volume} within 0.2 % of the closed form ${WEDGE.toFixed(1)}`);
    ok(r.faces.length >= 4 && r.faces.every((f) => /\.o[01]\./.test(f.name)), 'faces are named by their outline: ' + r.faces.map((f) => f.name).slice(0, 4).join(' '));
  }
  section('a third outline');
  {
    const { part, a, b, o: o1 } = wedgePart();
    o1.sketches = [a.id, b.id]; part.features.splice(part.features.indexOf(o1), 1);
    const c = sketchOn(part, right, (sk) => S.addRect(sk, [-3.3, 2.1], [3.7, 6.2]));   // right plane, no edge shared with the other two
    const o2 = P.addFeature(part, 'outlines', { sketches: [a.id, b.id, c.id], op: 'add' });
    const r = await xb(part);
    ok(!r.krn.fallback && r.results.get(o2.id)?.status === 'ok', 'three outlines build exactly: ' + why(r));
    ok(r.bodies.length === 1 && r.bodies[0].volume > 0 && r.bodies[0].volume < 0.8 * WEDGE, `smaller than the wedge: ${r.bodies[0]?.volume}`);
    // the mesh kernel on the same part agrees
    const { regenerate } = await import(DEV + 'kernel.js');
    const M = await (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default(); M.setup();
    const rm = regenerate(part, M);
    ok(rel(r.bodies[0].volume, rm.stats.volume, 0.01), `mesh kernel volume ${rm.stats.volume.toFixed(1)} within 1 % of ${r.bodies[0].volume.toFixed(1)}`);
  }
  section('a plane turned 45 degrees');
  {
    const part = P.newPart('Turned'); part.resolution = 256;
    const c = sketchOn(part, top, (sk) => S.addCircle(sk, [0, 0], 10));
    const pl = P.addFeature(part, 'plane', { mode: 'angle', planes: [front], axis: { kind: 'world', axis: 'x' }, angle: 45, flip: false });
    const d = sketchOn(part, { kind: 'ref', feature: pl.id }, (sk) => S.addRect(sk, [-6, -12], [6, 12]));
    const o = P.addFeature(part, 'outlines', { sketches: [c.id, d.id], op: 'add' });
    const r = await xb(part);
    ok(!r.krn.fallback && r.results.get(o.id)?.status === 'ok', 'builds exactly: ' + why(r) + ' ' + JSON.stringify(r.krn.fallback || ''));
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, 7626, 0.01), `volume ${r.bodies[0]?.volume} within 1 % of 7626`);
  }
  section('Cut and New body');
  {
    const part = P.newPart('Block'); part.resolution = 256;
    const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [-20, -20], [20, 20]));
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: 40, end: 'mid' });
    const a = sketchOn(part, top, (sk) => S.addCircle(sk, [0, 0], R));
    const b = sketchOn(part, front, (sk) => { S.addLine(sk, [-R, 0], [R, 0]); S.addLine(sk, [R, 0], [0, H]); S.addLine(sk, [0, H], [-R, 0]); });
    const o = P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op: 'cut' });
    const r = await xb(part);
    ok(!r.krn.fallback && r.results.get(o.id)?.status === 'ok', 'cut builds: ' + why(r));
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, 40 * 40 * 40 - WEDGE, 0.005), `block minus wedge ${r.bodies[0]?.volume} vs ${(64000 - WEDGE).toFixed(1)}`);
    o.op = 'new';
    const r2 = await xb(part);
    ok(r2.bodies.length === 2 && r2.bodies.some((x) => rel(x.volume, WEDGE, 0.002)), 'New body: the wedge is a body of its own');
  }
  section('refusals and the fallback');
  {
    const part = P.newPart('Bad'); part.resolution = 256;
    const a = sketchOn(part, top, (sk) => S.addCircle(sk, [0, 0], 5));
    const b = sketchOn(part, top, (sk) => S.addRect(sk, [-3, -3], [3, 3]));
    const o = P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op: 'add' });
    const r = await xb(part);
    ok(r.results.get(o.id)?.status === 'error' && /parallel|same|Error|plane/i.test(r.results.get(o.id).message || ''), 'parallel planes are refused in words: ' + r.results.get(o.id)?.message);
    const p2 = P.newPart('Two regions'); p2.resolution = 256;
    const c = sketchOn(p2, top, (sk) => { S.addCircle(sk, [-12, 0], 4); S.addCircle(sk, [12, 0], 4); });
    const d = sketchOn(p2, front, (sk) => S.addRect(sk, [-20, 0], [20, 10]));
    const o2 = P.addFeature(p2, 'outlines', { sketches: [c.id, d.id], op: 'add' });
    const r2 = await xb(p2);
    ok(r2.krn.fallback && r2.krn.fallback.feature === o2.id, 'a sketch of two separate regions falls back to the mesh kernel: ' + JSON.stringify(r2.krn.fallback || r2.krn.method));
  }
} finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
