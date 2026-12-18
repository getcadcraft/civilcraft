#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-face-sketch.mjs — 0.16 MW.1017: from a face to the sketch that made it (face-sketch.js), on the face names the mesh
 * kernel gives (a loft's, which only Exact Solids builds, are written out). Extrude, cut, loft, fillet, a pattern copy, an opened file and a face with no name.
 *   node tools/partcraft-test/test-face-sketch.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const [P, S, K] = await Promise.all(['part.js', 'sketch.js', 'kernel.js'].map((f) => import(DEV + f)));
const { sketchOfFace } = await import(DEV + 'face-sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const sketch = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); const f = P.addFeature(part, 'sketch', { plane }); f.sketch = sk; return f; };
const top = { kind: 'base', name: 'top' };

const part = P.newPart('Faces');
const s1 = sketch(part, top, (sk) => S.addRect(sk, [0, 0], [60, 40]));
const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
const s2 = sketch(part, top, (sk) => S.addCircle(sk, [20, 20], 8));
const e2 = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20 });
const s3 = sketch(part, top, (sk) => S.addCircle(sk, [45, 20], 4));
const cut = P.addFeature(part, 'extrude', { sketch: s3.id, op: 'cut', end: 'mid', depth: 30 });
let regen = K.regenerate(part, M);
const facesOf = (r, id) => r.faces.filter((f) => f?.name?.startsWith(id + '.'));
const of = (f) => sketchOfFace(part, f);
for (const [feat, sk, what] of [[e1, s1, 'extrude'], [e2, s2, 'boss'], [cut, s3, 'cut']]) {
  const list = facesOf(regen, feat.id);
  ok(list.length > 0, what + ': the kernel names faces after it');
  ok(list.every((f) => of(f).feature === feat && of(f).sketches.join() === sk.id), what + ': its faces give its one sketch (' + list.map((f) => f.name).join(' ') + ')');
}
ok(sketchOfFace(part, { name: e2.id + '.side:c1@f99#2' }).sketches.join() === s2.id, 'a pattern copy of a face gives the seed\'s sketch');
ok(sketchOfFace(part, null).feature === null && sketchOfFace(part, { name: undefined }).sketches.length === 0, 'a face with no name is not guessed');

const edge = regen.edges.find((e) => e.faces.every((n) => n.startsWith(e1.id + '.')) && e.type === 'line');
const fil = P.addFeature(part, 'fillet', { edges: [{ faces: [...edge.faces], at: edge.at }], r: 2 });
regen = K.regenerate(part, M);
const blend = facesOf(regen, fil.id);
ok(blend.length > 0 && blend.every((f) => of(f).feature === fil && of(f).sketches.length === 0), 'a fillet face names the fillet, which has no sketch (' + blend.map((f) => f.name).join(' ') + ')');

const lp = P.newPart('Loft');
const a = sketch(lp, top, (sk) => S.addRect(sk, [-10, -10], [10, 10]));
const pl = P.addFeature(lp, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 25 });
const b = sketch(lp, { kind: 'ref', feature: pl.id }, (sk) => S.addRect(sk, [-5, -5], [5, 5]));
const loft = P.addFeature(lp, 'loft', { sections: [{ sketch: a.id }, { sketch: b.id }], op: 'add' });
// a loft is built by Exact Solids only, so its face names are given here in that kernel's form (the browser test uses the real ones)
for (const name of [loft.id + '.side:1', loft.id + '.start', loft.id + '.end', loft.id + '.surf:0~f99']) ok(sketchOfFace(lp, { name }).sketches.join() === a.id + ',' + b.id, 'loft: both section sketches in order (' + name + ')');

const imp = { features: [{ id: 'f1', type: 'import', name: 'Opened' }] };
ok(sketchOfFace(imp, { name: 'f1.surf:3' }).feature.id === 'f1' && sketchOfFace(imp, { name: 'f1.surf:3' }).sketches.length === 0, 'an opened file has no sketch');
ok(sketchOfFace({ features: [{ id: 'f1', type: 'sketch' }, { id: 'f2', type: 'sweep', sketch: 'f1', path: [{ sketch: 'f3' }, { edge: {} }] }, { id: 'f3', type: 'sketch' }] }, { name: 'f2.side:l1' }).sketches.join() === 'f1,f3', 'a sweep: profile then path');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
