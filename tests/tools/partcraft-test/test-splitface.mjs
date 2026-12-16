#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-splitface.mjs — MW.820: the Split face feature (splitface.js, splitface-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * A 60 x 40 x 10 box: the top cut by the middle plane, a slanted sketch line, a two-line chain and a flat face; the refusals; a later
 * cut, a sketch on a half, Move face and Offset face on a half, a changed width, suppress, save and open.
 *   node tools/partcraft-test/test-splitface.mjs [--verbose]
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
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), S = await import(DEV + 'sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const why = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.status + ': ' + x.message).join(' | ') || 'ok';
const named = (r, name) => r.faces.filter((f) => f.name === name);
const face = (r, name) => named(r, name)[0];
const refOf = (r, name) => B.faceRef(face(r, name));
const tops = (r) => r.faces.filter((f) => f.type === 'plane' && f.n[1] > 0.999);
const box = () => { const part = P.newPart('Box'); const b = P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 40, height: 10 }); return { part, b, r: build(part) }; };
const split = (part, r, name, props = {}) => P.addFeature(part, 'splitface', { faces: [refOf(r, name)], ...props });
/** A sketch on the box's top holding the chain through the points (sketch coordinates). */
const lines = (part, b, pts) => {
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  const ids = pts.map(([x, y]) => S.addPoint(sk.sketch, x, y));
  for (let i = 1; i < ids.length; i++) S.addLine(sk.sketch, ids[i - 1], ids[i]);
  return sk;
};
const t0 = Date.now();

section('1. The top cut by the middle plane');
{
  const { part, b, r: r0 } = box();
  ok(near(r0.stats.volume, 24000), 'the box is 24000 mm³');
  const sf = split(part, r0, `${b.id}.end`);
  ok(sf.name === "SplitFace1" && sf.tool.name === "right", 'a new step is SplitFace1, cut by the Right plane');
  let r = build(part);
  ok(okAll(r), why(r));
  ok(near(r.stats.volume, 24000) && closed(r.mesh), 'the volume is unchanged and the body closed: ' + r.stats.volume);
  const two = tops(r);
  ok(two.length === 2 && two.every((f) => near(f.area, 1200)) && r.faces.length === r0.faces.length + 1, 'two top faces of 30 x 40, one face more: ' + two.map((f) => f.name + ' ' + f.area));
  ok(two.map((f) => f.name).sort().join() === [`${b.id}.end`, `${sf.id}.flat:1`].sort().join(), 'with their own names');
  ok(face(r, `${sf.id}.flat:1`).at[0] > 0, 'the new name is the side the plane looks at');
  ok(r.edges.some((e) => e.type === 'line' && e.faces.includes(`${sf.id}.flat:1`) && e.faces.includes(`${b.id}.end`) && near(e.len, 40)), 'a 40 long edge between them');

  // a later cut keeps the two apart
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
  S.addCircle(sk.sketch, S.addPoint(sk.sketch, 0, 0), 5);
  P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', through: true, symmetric: true, distance: 100 });
  r = build(part);
  ok(okAll(r) && tops(r).length === 2 && closed(r.mesh), 'a hole drilled across the cut later: still two top faces: ' + why(r) + ' ' + tops(r).map((f) => f.name + ' ' + f.area.toFixed(1)));
  ok(near(tops(r)[0].area, tops(r)[1].area, 0.5), 'the hole takes the same from each');

  // a sketch on the new half
  const on = P.addFeature(part, 'sketch', { plane: K.faceRefAt(r, sf.id, [0, 1, 0], face(r, `${sf.id}.flat:1`).at) });
  r = build(part);
  ok(on.plane.kind === 'face' && on.plane.feature === sf.id && r.results.get(on.id).status === 'ok' && near(r.frames.get(on.id).o[1], face(r, `${sf.id}.flat:1`).at[1], 1e-6), 'a sketch sits on the new half: ' + JSON.stringify(on.plane));

  const back = P.readPart(JSON.stringify(part));
  const r2 = build(back);
  ok(okAll(r2) && named(r2, `${sf.id}.flat:1`).length === 1 && named(r2, `${b.id}.end`).length === 1, 'save and open keeps both names: ' + why(r2));
  ok(P.fileVersion(part) === 117 && P.VERSION >= 117, `the file says version ${P.fileVersion(part)} (117: a Split face)`);
}

section('2. A wider box: the split follows; suppress');
{
  const { part, b, r: r0 } = box();
  const sf = split(part, r0, `${b.id}.end`);
  b.length = 90; let r = build(part);
  ok(okAll(r) && tops(r).length === 2 && tops(r).every((f) => near(f.area, 1800)), 'two of 45 x 40: ' + why(r));
  sf.suppressed = true; r = build(part); ok(tops(r).length === 1 && near(tops(r)[0].area, 3600), 'suppressed: one top again');
}

section('3. A slanted sketch line, a chain of two lines, a flat face');
{
  for (const [label, pts, want] of [['slanted', [[-20, -25], [15, 25]], null], ['chain', [[0, -30], [0, 0], [40, 0]], 600], ['short line, carried on', [[10, -2], [10, 2]], null]]) {
    const { part, b, r: r0 } = box();
    const sk = lines(part, b, pts);
    const sf = split(part, r0, `${b.id}.end`, { tool: { kind: 'sketch' }, sketch: sk.id });
    const r = build(part), two = tops(r);
    ok(okAll(r) && two.length === 2 && near(two[0].area + two[1].area, 2400) && near(r.stats.volume, 24000) && closed(r.mesh), `${label}: two pieces adding up to the whole: ${why(r)} ${two.map((f) => f.area.toFixed(3))}`);
    if (want) ok(two.some((f) => near(f.area, want)), `${label}: one piece is ${want}`);
    ok([...P.dependsOn(sf)].includes(sk.id), label + ': the step needs its sketch');
  }
  const { part, b, r: r0 } = box();
  const side = r0.faces.find((f) => f.type === 'plane' && f.n[0] > 0.999);
  const cube = P.addFeature(part, 'splitface', { faces: [refOf(r0, `${b.id}.end`), B.faceRef(r0.faces.find((f) => f.n[2] > 0.999))], tool: { kind: 'face', face: B.faceRef(side) } });
  let r = build(part);
  ok(/does not cross/i.test(r.results.get(cube.id).message || ''), 'a face that only touches the edge misses: ' + why(r));
  cube.tool = { kind: 'base', name: 'right' }; r = build(part);
  ok(okAll(r) && r.faces.length === r0.faces.length + 2 && closed(r.mesh), 'two faces picked, each cut in two: ' + why(r));
}

section('4. Refusals');
{
  const { part, b, r: r0 } = box();
  const sf = split(part, r0, `${b.id}.end`, { tool: { kind: 'base', name: 'top' } });
  let r = build(part);
  ok(/does not cross/i.test(r.results.get(sf.id).message || '') && tops(r).length === 1, 'a parallel plane: ' + why(r));
  const sk = lines(part, b, [[50, -5], [50, 5]]);
  sf.tool = { kind: 'sketch' }; sf.sketch = sk.id;
  part.features.splice(part.features.indexOf(sk), 1); part.features.splice(part.features.indexOf(sf), 0, sk);
  r = build(part); ok(/does not cross/i.test(r.results.get(sf.id).message || ''), 'a line that misses the face: ' + why(r));
  const cyl = P.newPart('Cyl'); const c = P.addFeature(cyl, 'shape', { kind: 'cylinder', diameter: 30, height: 20 });
  let q = build(cyl); const round = q.faces.find((f) => f.type === 'cylinder');
  const bad = P.addFeature(cyl, 'splitface', { faces: [B.faceRef(round)] });
  q = build(cyl); ok(/not flat/i.test(q.results.get(bad.id).message || ''), 'a curved face: ' + why(q));
}

section('5. Move face, Scale face and Offset face on a half');
{
  for (const [type, props] of [['moveface', { distance: 5 }], ['scaleface', { factor: 0.5 }], ['offsetface', { distance: 5 }]]) {
    const { part, b, r: r0 } = box();
    const sf = split(part, r0, `${b.id}.end`);
    let r = build(part);
    for (const name of [`${sf.id}.flat:1`, `${b.id}.end`]) {
      const step = P.addFeature(part, type, { faces: [refOf(r, name)], ...props });
      const q = build(part), res = q.results.get(step.id);
      ok(res.status === 'error' && /same plane/i.test(res.message) && near(q.stats.volume, 24000), `${type} on ${name} refuses in words: ${res.status} ${res.message}`);
      part.features.splice(part.features.indexOf(step), 1);
    }
    r = build(part);
    const wall = r.faces.find((f) => f.n?.[0] > 0.999);
    const mv = P.addFeature(part, 'moveface', { faces: [B.faceRef(wall)], distance: 10 });
    r = build(part);
    ok(r.results.get(mv.id).status === 'ok' && near(r.stats.volume, 28000) && tops(r).length === 2, 'an end wall beside the cut still moves: ' + why(r));
  }
}

section('6. Both halves together: Offset face moves them; Shell');
{
  const { part, b, r: r0 } = box();
  const sf = split(part, r0, `${b.id}.end`);
  let r = build(part);
  const both = [refOf(r, `${b.id}.end`), refOf(r, `${sf.id}.flat:1`)];
  const off = P.addFeature(part, 'offsetface', { faces: both, distance: 5 });
  r = build(part);
  ok(r.results.get(off.id).status === 'ok' && near(r.stats.volume, 36000) && tops(r).length === 2, 'Offset face on both halves: 36000, still two: ' + why(r) + ' ' + r.stats.volume);
  part.features.splice(part.features.indexOf(off), 1);
  const one = P.addFeature(part, 'shell', { faces: [both[1]], t: 2 });
  r = build(part);
  ok(/one half/.test(r.results.get(one.id).message || '') && near(r.stats.volume, 24000), 'Shell of one half is refused: ' + why(r));
  one.faces = both; r = build(part);
  ok(r.results.get(one.id).status === 'ok' && r.stats.volume < 9000, 'Shell of both halves builds: ' + why(r) + ' ' + r.stats.volume);
}

section('7. A sketch on a half through the ref the page builds (by name)');
{
  const { part, b, r: r0 } = box();
  const sf = split(part, r0, `${b.id}.end`);
  let r = build(part);
  const half = face(r, `${sf.id}.flat:1`);
  const on = P.addFeature(part, 'sketch', { plane: B.refForName(half.name) });
  r = build(part);
  ok(on.plane.face === 'named' && r.results.get(on.id).status === 'ok' && near(r.frames.get(on.id)?.o?.[1], half.at[1], 1e-6), 'the sketch sits on the new half: ' + why(r));
  const saved = build(P.readPart(JSON.stringify(part)));
  ok(saved.results.get(on.id).status === 'ok', 'and after save and open: ' + why(saved));
}

console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
