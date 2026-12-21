#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sizes-on-click.mjs: MW.1069 "Show sizes on click", the DOM-free side (sizes-on-click.js): the maker of a face and of an edge,
 * the sketch a feature stands on, the label places of horizontal, vertical, radius and angle dimensions on a tilted plane, driven ones marked,
 * and the refusals the panel makes.   node tools/partcraft-test/test-sizes-on-click.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), SV = await import(DEV + 'sketchview.js'), Z = await import(DEV + 'sizes-on-click.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < e);

const part = P.newPart('T'), sk = S.newSketch();
S.addRect(sk, [0, 0], [40, 25]);
const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10 });
const fl = P.addFeature(part, 'fillet', { edges: [], r: 2 });
const regen = { faces: [{ name: `${e.id}.side:0` }, { name: `${fl.id}.fillet:0` }, { name: `${e.id}.cap:end` }], edges: [{ faces: [`${e.id}.side:0`, `${e.id}.cap:end`] }, { faces: [`${e.id}.side:0`, `${fl.id}.fillet:0`] }, { faces: ['import.x'] }] };

console.log('maker');
ok(Z.makerOfFace(part, regen, { face: 0 }) === e.id, 'a side face: its extrude');
ok(Z.makerOfFace(part, regen, { face: 1 }) === fl.id, 'a fillet face: the fillet');
ok(Z.makerOfFace(part, regen, { feature: s.id }) === s.id, 'a mesh hit that carries its feature');
ok(Z.makerOfFace(part, regen, { feature: 'f99', face: 99 }) === null, 'an unknown feature: none');
ok(Z.makerOfFace(part, { faces: [{ name: 'import:0' }] }, { face: 0 }) === null, 'an imported body with no maker: none');
ok(Z.makerOfEdge(part, regen, 0) === e.id, 'an edge of two faces of one feature: that feature');
ok(Z.makerOfEdge(part, regen, 1) === fl.id, 'an edge between the extrude and the fillet: the later one');
ok(Z.makerOfEdge(part, regen, 2) === null, 'an edge of an imported body: none');
ok(Z.sketchOf(part, e)?.id === s.id && Z.sketchOf(part, s)?.id === s.id && Z.sketchOf(part, fl) === null, 'the sketch of an extrude, of a sketch, and none for a fillet');

console.log('label places');
const k = S.newSketch();
const l1 = S.addLine(k, [0, 0], [40, 0]), l2 = S.addLine(k, [0, 0], [0, 25]), c1 = S.addCircle(k, [20, 12], 5);
S.addConstraint(k, 'hdistance', [l1.p1, l1.p2], 40);
S.addConstraint(k, 'vdistance', [l2.p1, l2.p2], 25);
S.addConstraint(k, 'radius', [c1.id], 5);
S.addConstraint(k, 'angle', [l1.id, l2.id], 90);
S.addConstraint(k, 'distance', [l1.id], 40, { driven: true });
// a tilted plane: u along (1,0,0), v along (0,0.6,0.8), origin (10,20,30)
const frame = { o: [10, 20, 30], x: [1, 0, 0], y: [0, 0.6, 0.8] };
const labs = Z.dimLabels(k, frame, SV.dimGeometry);
ok(labs.length === 5, 'one label for each of the 5 dimensions (' + labs.length + ')');
const by = Object.fromEntries(labs.map((q) => [q.type + (q.driven ? '*' : ''), q]));
ok(by.hdistance && by.vdistance && by.radius && by.angle && by['distance*'], 'horizontal, vertical, radius, angle and a driven one');
ok(by['distance*']?.driven === true && by.hdistance.driven === false, 'the driven one is marked');
ok(/^\(.*\)$/.test(by['distance*'].text), 'a driven label is in brackets: ' + by['distance*']?.text);
for (const q of labs) ok(near(q.pos, [10 + q.uv[0], 20 + 0.6 * q.uv[1], 30 + 0.8 * q.uv[1]]), `${q.type} label carried by the plane frame (uv ${q.uv.map((v) => +v.toFixed(2))})`);
ok(Math.abs(by.hdistance.uv[0] - 20) < 1e-6, 'the horizontal 40 stands over the middle of its line (u 20)');
ok(by.radius.text.startsWith('R') && by.angle.text.endsWith('°'), 'text: ' + by.radius.text + ' ' + by.angle.text);
ok(Z.dimLabels(null, frame, SV.dimGeometry).length === 0 && Z.dimLabels(k, null, SV.dimGeometry).length === 0, 'no sketch or no frame: none');
ok(Z.dimLabels(k, frame, () => { throw new Error('x'); }).length === 0, 'a dimension that cannot be placed is left out');

console.log('refusals');
ok(Z.dimRefusal({ type: 'radius' }, 0) === 'app.dims.radius_positive', 'a radius of 0 is refused');
ok(Z.dimRefusal({ type: 'angle' }, 181) === 'app.dims.angle_range', 'an angle over 180 is refused');
ok(Z.dimRefusal({ type: 'hdistance' }, 55) === null, '55 is fine');
console.log('sketch line hit (MW.1154)');
{
  const R = (st) => ({ results: new Map([[s.id, { status: st }]]) });
  ok(Z.sketchHitMaker(part, R('ok'), { kind: 'sketchline', sketch: s.id }) === s.id, 'a sketch line gives the sketch');
  ok(Z.sketchHitMaker(part, R('ok'), s.id) === s.id, 'the id itself too');
  ok(Z.sketchHitMaker(part, R('error'), s.id) === null, 'not ok in the rebuild: none');
  ok(Z.sketchHitMaker(part, R('ok'), e.id) === null && Z.sketchHitMaker(part, R('ok'), null) === null && Z.sketchHitMaker(part, R('ok'), { kind: 'face' }) === null, 'a non-sketch, nothing, a face: none');
  s.nopick = true; ok(Z.sketchHitMaker(part, R('ok'), s.id) === null, 'nopick: none'); delete s.nopick;
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
