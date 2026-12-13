#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-outlines.mjs — MW.387: Solid from outlines (outlines.js, outlines-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * The length rule, the feature data (save and open, damaged files, dependsOn), the cone-like wedge of a circle and a triangle
 * against its closed-form volume, a third outline that trims it, the body following a changed sketch, the refusals
 * (open sketch, parallel planes, no overlap, the same sketch twice) and the operations.
 *   node tools/partcraft-test/test-outlines.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), O = await import(DEV + 'outlines.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk }); };
const circle = (r) => (sk) => S.addCircle(sk, [0, 0], r);
const tri = (w, h) => (sk) => { S.addLine(sk, [-w, 0], [w, 0]); S.addLine(sk, [w, 0], [0, h]); S.addLine(sk, [0, h], [-w, 0]); };
const rect = (a, b) => (sk) => S.addRect(sk, a, b);
const R = 10, H = 15;

section('the length rule');
{
  const fr = [{ o: [0, 0, 0], n: [0, 0, 1] }, { o: [0, 0, 0], n: [0, 1, 0] }];
  const h = O.outlineHalf(fr, [[[10, 0, 0], [0, 0, 0]], [[0, 0, 0], [0, 0, 15]]]);
  ok(Math.abs(h[0] - (15 * 1.01 + 1)) < 1e-9, 'the first reaches the farthest corner of any outline, +1 % and 1 mm: ' + h[0]);
  ok(Math.abs(h[1] - 1) < 1e-9, 'the second plane holds every corner, so only the 1 mm margin');
  ok(O.outlinesProblem([{ id: 'a', name: 'A', frame: fr[0], closed: true }, { id: 'b', name: 'B', frame: { o: [0, 0, 5], n: [0, 0, -1] }, closed: true }])?.key === 'outlines.err.parallel', 'parallel planes (opposite normals too) are refused');
  ok(O.outlinesProblem([{ id: 'a', name: 'A', frame: fr[0], closed: false }, { id: 'b', name: 'B', frame: fr[1], closed: true }])?.vars.sketch === 'A', 'an open sketch is named');
  ok(O.outlinesProblem([{ id: 'a', name: 'A', frame: fr[0], closed: true }]).key === 'outlines.err.count', 'one sketch is too few');
  ok(O.outlinesProblem([{ id: 'a', name: 'A', frame: fr[0], closed: true }, { id: 'b', name: 'B', frame: fr[1], closed: true }]) === null, 'two crossing planes are fine');
}

section('a circle on top and a triangle on the front: the cone-like wedge');
const part = P.newPart('T');
part.resolution = 256;
const c1 = sketchOn(part, 'top', circle(R)), t1 = sketchOn(part, 'front', tri(R, H));
const o1 = P.addFeature(part, 'outlines', { sketches: [c1.id, t1.id] });
let res = build(part);
ok(res.results.get(o1.id).status === 'ok', 'builds: ' + res.results.get(o1.id).message);
// closed form: at height z the circle's disc is cut to |x| <= a, a = R (1 - z/H): area = 2 (a sqrt(R²-a²) + R² asin(a/R)); integrate z over 0..H
const area = (a) => 2 * (a * Math.sqrt(Math.max(0, R * R - a * a)) + R * R * Math.asin(Math.min(1, a / R)));
let want = 0; const N = 20000;
for (let i = 0; i < N; i++) want += area(R * (1 - (i + 0.5) / N * 1)) * (H / N);
const vol = res.stats.volume;
ok(Math.abs(vol - want) / want < 0.01, `volume ${vol.toFixed(1)} within 1 % of the closed form ${want.toFixed(1)}`);
ok(Math.abs(res.results.get(o1.id).info.volume - vol) < 1e-6, 'the info volume is the body volume');
const bb = res.stats.bbox;
ok(Math.abs(bb.max[0] - bb.min[0] - 2 * R) < 0.2, 'round from above: as wide as the circle');
ok(res.stats.bodies === 1 && res.stats.genus === 0, 'one solid, no holes');

section('a third outline trims it');
const r1 = sketchOn(part, 'right', rect([-4, 0], [4, 8]));
const o2 = P.addFeature(part, 'outlines', { sketches: [c1.id, t1.id, r1.id], op: 'new' });
P.deleteFeatures(part, [o1.id]);
res = build(part);
ok(res.results.get(o2.id).status === 'ok' || /new body/i.test(res.results.get(o2.id).message || ''), 'three outlines build (or "new" says the mesh kernel keeps one solid)');
P.featureById(part, o2.id).op = 'add';
res = build(part);
ok(res.results.get(o2.id).status === 'ok', 'Join, three outlines: ' + res.results.get(o2.id).message);
ok(res.stats.volume < vol * 0.7, 'the body is trimmed: ' + res.stats.volume.toFixed(1) + ' < ' + vol.toFixed(1));
const bx = res.stats.bbox;   // the app is Y-up: the right plane's rectangle (4 either side, 0 to 8 up) trims the depth to 8 and the height to 8
ok(Math.abs(bx.max[1] - 8) < 0.05 && Math.abs(bx.max[2] - bx.min[2] - 8) < 0.05, 'cut to the rectangle: ' + JSON.stringify(bx));

section('it follows a changed sketch');
{
  const p = P.newPart('F'); p.resolution = 256;
  const a = sketchOn(p, 'top', circle(R)), b = sketchOn(p, 'front', tri(R, H));
  const o = P.addFeature(p, 'outlines', { sketches: [a.id, b.id] });
  const v0 = build(p).stats.volume;
  P.featureById(p, a.id).sketch.entities.find((e) => e.type === 'circle').r = 6;
  const v1 = build(p).stats.volume;
  ok(v1 < v0 * 0.6 && v1 > 0, `a smaller circle, a smaller body: ${v0.toFixed(0)} → ${v1.toFixed(0)}`);
  ok(P.dependsOn(P.featureById(p, o.id)).sort().join() === [a.id, b.id].sort().join(), 'depends on its two sketches');
}

section('refusals in words');
{
  const p = P.newPart('R'); p.resolution = 64;
  const a = sketchOn(p, 'top', circle(R)), a2 = sketchOn(p, 'top', circle(5)), b = sketchOn(p, 'front', tri(R, H));
  const open = sketchOn(p, 'right', (sk) => { S.addLine(sk, [0, 0], [5, 0]); S.addLine(sk, [5, 0], [5, 5]); });
  const far = sketchOn(p, 'right', rect([100, 100], [110, 110]));
  const f1 = P.addFeature(p, 'outlines', { sketches: [a.id, a2.id] });
  const f2 = P.addFeature(p, 'outlines', { sketches: [a.id, open.id] });
  const f3 = P.addFeature(p, 'outlines', { sketches: [a.id, b.id, far.id] });
  const f4 = P.addFeature(p, 'outlines', { sketches: [a.id, a.id] });
  const rs = build(p).results;
  ok(rs.get(f1.id).status === 'error' && rs.get(f1.id).message.includes(a.name) && rs.get(f1.id).message.includes(a2.name) && /parallel/.test(rs.get(f1.id).message), 'parallel: ' + rs.get(f1.id).message);
  ok(rs.get(f2.id).status === 'error' && rs.get(f2.id).message.includes(open.name), 'open: ' + rs.get(f2.id).message);
  ok(rs.get(f3.id).status === 'error' && /do not overlap/.test(rs.get(f3.id).message), 'no overlap: ' + rs.get(f3.id).message);
  ok(rs.get(f4.id).status === 'error', 'the same sketch twice: ' + rs.get(f4.id).message);
}

section('operations: cut and intersect with a part');
{
  const p = P.newPart('O'); p.resolution = 128;
  const base = sketchOn(p, 'top', rect([-20, -20], [20, 20]));
  P.addFeature(p, 'extrude', { sketch: base.id, op: 'add', end: 'blind', depth: 10 });
  const a = sketchOn(p, 'top', circle(8)), b = sketchOn(p, 'front', rect([-8, 0], [8, 10]));
  const o = P.addFeature(p, 'outlines', { sketches: [a.id, b.id], op: 'cut' });
  const rs = build(p);
  ok(rs.results.get(o.id).status === 'ok', 'cut builds: ' + rs.results.get(o.id).message);
  const cutV = 40 * 40 * 10 - Math.PI * 64 * 10;
  ok(Math.abs(rs.stats.volume - cutV) / cutV < 0.01, `a round pocket 10 deep: ${rs.stats.volume.toFixed(0)} ≈ ${cutV.toFixed(0)}`);
  P.featureById(p, o.id).op = 'intersect';
  const rs2 = build(p);
  const intV = Math.PI * 64 * 10;
  ok(Math.abs(rs2.stats.volume - intV) / intV < 0.01, `intersect keeps the round post: ${rs2.stats.volume.toFixed(0)} ≈ ${intV.toFixed(0)}`);
}

section('save, open, damaged files');
{
  const p = P.newPart('S');
  const a = sketchOn(p, 'top', circle(R)), b = sketchOn(p, 'front', tri(R, H));
  P.addFeature(p, 'outlines', { sketches: [a.id, b.id], op: 'intersect' });
  const json = P.toJSON(p);
  const q = P.readPart(json);
  const g = q.features.find((f) => f.type === 'outlines');
  ok(g && g.sketches.join() === [a.id, b.id].join() && g.op === 'intersect', 'saved and opened');
  ok(JSON.parse(json).version >= 8, 'the file version is 8 or more: ' + JSON.parse(json).version);
  const bad = JSON.parse(json); bad.features.find((f) => f.type === 'outlines').sketches = ['nope'];
  let msg = ''; try { P.readPart(bad); } catch (e) { msg = e.message; }
  ok(/outlines are bad/.test(msg), 'a missing sketch is refused: ' + msg);
  const bad2 = JSON.parse(json); bad2.features.find((f) => f.type === 'outlines').op = 'x';
  msg = ''; try { P.readPart(bad2); } catch (e) { msg = e.message; }
  ok(/outlines are bad/.test(msg), 'a bad operation is refused');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
