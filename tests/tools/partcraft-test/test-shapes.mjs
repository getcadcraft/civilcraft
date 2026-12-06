#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-shapes.mjs — MW.17: the ready shapes (shape.js, shape-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Defaults, volumes against closed forms (with the percentage the facets leave), six named faces, a cylinder added on the box's top
 * face at a point, a sphere cut, a cone as the first body, a torus, edits and parameters, a fillet on a box edge surviving a size
 * change, suppress, save and open (version 8), tampered files, and the Exact Solids fallback rule.
 *   node tools/partcraft-test/test-shapes.mjs [--verbose]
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
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const pct = (a, b) => (100 * (a - b) / b);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), SH = await import(DEV + 'shape.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const cylTrue = (d, h) => Math.PI * (d / 2) ** 2 * h;

section('Defaults and names');
{
  const part = P.newPart('S');
  const b = shape(part, 'box'), c = shape(part, 'cylinder'), k = shape(part, 'cone'), s = shape(part, 'sphere'), t = shape(part, 'torus');
  ok(b.length === 40 && b.width === 30 && b.height === 20 && b.centred === true && b.op === 'add', 'a new Box is 40 x 30 x 20, centred, Add');
  ok(c.diameter === 20 && c.height === 30 && !('length' in c), 'a new Cylinder is d20 h30');
  ok(k.diameter === 20 && k.diameter2 === 10 && k.height === 15, 'a new Cone is 20 to 10, h15');
  ok(s.diameter === 10 && t.diameter === 30 && t.diameter2 === 6, 'Sphere d10, Torus 30 / 6');
  ok([b, c, k, s, t].map((f) => f.name).join() === 'Box1,Cylinder1,Cone1,Sphere1,Torus1', 'names: ' + [b, c, k, s, t].map((f) => f.name).join());
  ok(JSON.stringify(b.plane) === '{"kind":"base","name":"top"}', 'placed on the top plane by default');
}

section('Box on the top plane, no sketch');
let boxPart, box;
{
  boxPart = P.newPart('Box'); box = shape(boxPart, 'box');
  const r = build(boxPart);
  ok(okAll(r) && r.stats.volume === 24000, `Box 40 x 30 x 20: volume ${r.stats.volume} = 24000 exactly`);
  ok(closed(r.mesh), 'closed mesh');
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(r.stats.faces === 6 && ['start', 'end', 'side:x0', 'side:x1', 'side:y0', 'side:y1'].every((n) => names.has(`${box.id}.${n}`)), `6 named faces: ${[...names].join(' ')}`);
  const bb = (() => { const P3 = r.mesh.positions; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P3.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P3[i + k]); hi[k] = Math.max(hi[k], P3[i + k]); } return { lo, hi }; })();
  ok(near(bb.lo[1], 0, 1e-6) && near(bb.hi[1], 20, 1e-6) && near(bb.hi[0], 20, 1e-6) && near(bb.lo[0], -20, 1e-6), `rises 20 from the top plane, centred: x ${bb.lo[0]}..${bb.hi[0]}, y ${bb.lo[1]}..${bb.hi[1]}`);
  const corner = P.newPart('C'); shape(corner, 'box', { centred: false, at: [5, 5], angle: 90 });
  const rc = build(corner); ok(okAll(rc) && rc.stats.volume === 24000, 'a corner-placed, turned box has the same volume');
}

section('Cylinder on the box top face, at a point, Add');
{
  const top = { kind: 'face', feature: box.id, face: 'end' };
  const cyl = shape(boxPart, 'cylinder', { plane: top, at: [3, -4] });
  const r = build(boxPart);
  const want = 24000 + cylTrue(20, 30);
  ok(okAll(r) && closed(r.mesh), 'the cylinder builds on the box face; closed');
  ok(near(r.stats.volume, want, want * 0.002), `volume ${r.stats.volume.toFixed(2)} vs 24000 + pi*100*30 = ${want.toFixed(2)}: ${pct(r.stats.volume, want).toFixed(3)} % (64 facets)`);
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(names.has(`${cyl.id}.side`) && names.has(`${cyl.id}.end`) && names.has(`${box.id}.end`), 'faces of both stay named: ' + [...names].join(' '));
  // a fillet-free check of references: a second shape on the cylinder's end face
  const cap = shape(boxPart, 'sphere', { plane: { kind: 'face', feature: cyl.id, face: 'end' }, op: 'add' });
  ok(okAll(build(boxPart)), 'a shape can sit on the end face of another shape');
  P.deleteFeature?.(boxPart, cap.id);
  boxPart.features = boxPart.features.filter((f) => f.id !== cap.id);
  // deps: the cylinder depends on the box
  ok(P.dependsOn(cyl).includes(box.id), 'dependsOn names the box the face belongs to');
}

section('Sphere as Cut, Cone as New body, Torus');
{
  const part = P.newPart('Cut'); const b = shape(part, 'box');
  const s = shape(part, 'sphere', { op: 'cut', diameter: 10, plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r = build(part); const half = 4 / 3 * Math.PI * 125 / 2;
  ok(okAll(r) && closed(r.mesh), 'sphere cut builds, closed');
  ok(near(r.stats.volume, 24000 - half, 80), `volume ${r.stats.volume.toFixed(2)}: the top face dents by a hemisphere (${half.toFixed(2)})`);
  const cutBox = shape(P.newPart('x'), 'box');
  const p2 = P.newPart('New'); const k = shape(p2, 'cone', { op: 'new' });
  const r2 = build(p2); const cv = SH.shapeVolume(k);
  ok(okAll(r2) && closed(r2.mesh) && near(r2.stats.volume, cv, cv * 0.003), `Cone 20 to 10 h15 as the first (new) body: ${r2.stats.volume.toFixed(2)} vs ${cv.toFixed(2)} = ${pct(r2.stats.volume, cv).toFixed(3)} %`);
  const p3 = P.newPart('New2'); shape(p3, 'box'); const k2 = shape(p3, 'cone', { op: 'new', at: [100, 0] });
  const r3 = build(p3); ok(r3.results.get(k2.id).status === 'error' && /exact kernel/.test(r3.results.get(k2.id).message), 'New body next to a body on the mesh kernel says it needs Exact Solids: ' + r3.results.get(k2.id).message);
  const p4 = P.newPart('Tor'); const t = shape(p4, 'torus');
  const r4 = build(p4); const tv = SH.shapeVolume(t);
  ok(okAll(r4) && closed(r4.mesh) && near(r4.stats.volume, tv, tv * 0.01), `Torus 30 / 6: ${r4.stats.volume.toFixed(2)} vs 2 pi^2 R r^2 = ${tv.toFixed(2)}: ${pct(r4.stats.volume, tv).toFixed(3)} %`);
  const p5 = P.newPart('Sph'); const s5 = shape(p5, 'sphere'); const r5 = build(p5), sv = SH.shapeVolume(s5);
  ok(okAll(r5) && closed(r5.mesh) && near(r5.stats.volume, sv, sv * 0.01), `Sphere d10: ${r5.stats.volume.toFixed(2)} vs ${sv.toFixed(2)}: ${pct(r5.stats.volume, sv).toFixed(3)} %`);
  const p6 = P.newPart('Cut2'); shape(p6, 'box'); shape(p6, 'cylinder', { op: 'intersect', diameter: 10, height: 100, reverse: false });
  const r6 = build(p6); ok(okAll(r6) && r6.stats.volume > 0 && r6.stats.volume < 24000, 'Intersect keeps the overlap: ' + r6.stats.volume.toFixed(1));
  const p7 = P.newPart('Cut3'); const b7 = shape(p7, 'box'); shape(p7, 'cylinder', { op: 'cut', plane: { kind: 'face', feature: b7.id, face: 'end' }, diameter: 10, height: 5 });
  const r7 = build(p7), cut7 = cylTrue(10, 5);
  ok(okAll(r7) && near(r7.stats.volume, 24000 - cut7, cut7 * 0.003), `a Cut goes into the part: ${r7.stats.volume.toFixed(2)} vs ${(24000 - cut7).toFixed(2)}`);
}

section('Edits, parameters, fillet survives');
{
  const part = P.newPart('E'); const b = shape(part, 'box');
  let r = build(part);
  const ed = r.edges.find((e) => e.faces.includes(`${b.id}.end`) && e.faces.includes(`${b.id}.side:x1`));
  ok(!!ed, 'the edge between the top and the x1 side is listed');
  const fl = P.addFeature(part, 'fillet', { edges: [{ faces: [...ed.faces], at: ed.at }], r: 2 });
  r = build(part);
  const v0 = 24000 - (4 - Math.PI) * 30;
  ok(r.results.get(fl.id).status === 'ok' && near(r.stats.volume, v0, 2), `fillet r2 on a box edge: ${r.stats.volume.toFixed(2)} vs ${v0.toFixed(2)}`);
  b.height = 25; r = build(part);
  ok(r.results.get(fl.id).status === 'ok' && near(r.stats.volume, 30000 - (4 - Math.PI) * 30, 2), `the fillet survives height 25: ${r.stats.volume.toFixed(2)}`);
  b.height = 20; b.length = 50; r = build(part);
  ok(r.results.get(fl.id).status === 'ok', 'the fillet survives length 50 (' + r.stats.volume.toFixed(2) + ')');
  b.length = 40;
  part.features = part.features.filter((f) => f.id !== fl.id);
  b.height = 25; r = build(part); ok(r.stats.volume === 30000, 'height 25: volume 30000');
  b.height = 25; r = build(part); ok(r.stats.volume === 30000, 'height 25: volume 30000');
  b.length = 50; r = build(part); ok(r.stats.volume === 37500, 'length 50: 37500');
  b.width = 0; r = build(part); ok(r.results.get(b.id).status === 'error', 'width 0 is refused in words: ' + r.results.get(b.id).message);
  b.width = 30; b.length = 40; b.height = 20;
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'h', expr: '35' }], links: [{ target: `${b.id}.height`, expr: 'h' }] };
  const ap = PP.applyPartParams(part);
  ok(ap.ok !== false && b.height === 35 && build(part).stats.volume === 42000, `a parameter drives the height: ${b.height}, volume ${build(part).stats.volume}`);
  ok(!!PP.PARAM_FIELDS.shape.length && !!PP.PARAM_FIELDS.shape.diameter, 'the sizes take parameters and equations (registered fields)');
  ok(PP.PARAM_FIELDS.shape.length.when(b) === true && PP.PARAM_FIELDS.shape.diameter.when(b) === false, 'a box shows length, not diameter');
}

section('Suppress, undo order, save and open (version 8)');
{
  const part = P.newPart('F'); const b = shape(part, 'box'); const c = shape(part, 'cylinder', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  c.suppressed = true; let r = build(part); ok(r.stats.volume === 24000 && r.results.get(c.id).status === 'suppressed', 'suppressed: the cylinder is out');
  c.suppressed = false;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a shape makes the file version 8');
  const back = P.readPart(JSON.stringify(j));
  const r2 = build(back); ok(okAll(r2) && near(r2.stats.volume, build(part).stats.volume, 1e-6), 'reopened: same volume');
  ok(back.features[1].plane.feature === b.id && back.features[1].kind === 'cylinder', 'the face reference and kind survive');
  for (const [what, edit] of [['kind', (f) => { f.kind = 'pyramid'; }], ['size', (f) => { f.height = -1; }], ['at', (f) => { f.at = [1]; }], ['plane', (f) => { f.plane = { kind: 'face', feature: 'f99', face: 'end' }; }], ['op', (f) => { f.op = 'melt'; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features[1]);
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
}

section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('shape'), 'shape is not in KRN_BUILT: with Exact Solids on, the part falls back to the mesh kernel and says so');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
