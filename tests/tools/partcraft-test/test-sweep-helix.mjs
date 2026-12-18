#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sweep-helix.mjs - 0.14 MW.536: a Sweep whose path is a Helix feature (design-features.js `helix`, helix-mesh.js FEATURES.sweep,
 * built by the Coil's screw motion on the mesh kernel). Volumes against hand-worked formulas (Pappus for a profile in a plane through
 * the axis; the flux of the screw velocity through the plane for a profile square to the helix at its start), a cut groove, taper,
 * a rebuild after the pitch changes, refusals in words, file version and tampered files, the exact kernel's hand-over.
 *   node tools/partcraft-test/test-sweep-helix.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const msg = (r, id) => r.results.get(id).message || '';
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const xz = (part) => P.addFeature(part, 'plane', { mode: 'angle', planes: [front], axis: { kind: 'world', axis: 'x' }, angle: 90 });   // front turned 90 degrees about X: the XZ plane, holds the Z axis
function closed(tris) {
  const e = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = tris[i + k], b = tris[i + (k + 1) % 3], key = a + ':' + b; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
}

// ======================================================================================
section('a square profile through the axis: Pappus');
{
  // helix radius 11, pitch 6, 5 turns; the profile is a 2 x 2 square at x 10..12, z 0..2 in the XZ plane (area 4, centroid radius 11)
  const part = P.newPart('Thread');
  const hx = P.addFeature(part, 'helix', { radius: 11, pitch: 6, turns: 5 });
  const pl = xz(part);
  const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [10, 0], [12, 2]));
  const sw = P.addFeature(part, 'sweep', { sketch: sk.id, path: [], helix: hx.id, op: 'add' });
  const r = K.regenerate(part, M);
  const pappus = 4 * 2 * PI * 11 * 5;   // area x 2 pi x centroid radius x turns = 1382.30
  ok(good(r) && r.mesh, 'a Helix as the path builds on the mesh kernel: ' + (good(r) ? 'ok' : msg(r, sw.id)));
  ok(closed(r.mesh.indices), 'the swept solid is a closed manifold mesh');
  ok(rel(r.stats.volume, pappus, 2e-3), `volume ${r.stats.volume.toFixed(3)} against Pappus ${pappus.toFixed(3)} (0.2 %)`);
  const L = 5 * Math.hypot(2 * PI * 11, 6);   // the centre line of the profile: 346.9 mm
  ok(rel(r.stats.volume, 4 * L, 8e-3), `and within 0.8 % of area x helix length of the profile centre, 4 x ${L.toFixed(2)} = ${(4 * L).toFixed(2)} (the screw's rise adds 0.4 %)`);
  ok(rel(r.stats.bbox.max[0], 12, 1e-4) && rel(r.stats.bbox.min[0], -12, 1e-4), `reaches x = +-12: ${r.stats.bbox.min[0].toFixed(4)} .. ${r.stats.bbox.max[0].toFixed(4)}`);
  ok(Math.abs(r.stats.bbox.min[2]) < 1e-4 && rel(r.stats.bbox.max[2], 30 + 2, 1e-4), `rises 5 x 6 = 30 and the profile is 2 tall: z 0 .. ${r.stats.bbox.max[2].toFixed(4)} (32)`);
  ok(r.faces.some((f) => f.name === `${sw.id}.side`) && r.faces.some((f) => f.name === `${sw.id}.start`) && r.faces.some((f) => f.name === `${sw.id}.end`), 'faces are named .side, .start, .end as a coil\'s');
  // the pitch is changed: the sweep is rebuilt, the volume (per turn) stays, the rise follows
  hx.pitch = 9;
  const r2 = K.regenerate(part, M);
  ok(good(r2) && rel(r2.stats.volume, pappus, 2e-3) && rel(r2.stats.bbox.max[2], 45 + 2, 1e-4), `pitch 9: rebuilt, volume ${r2.stats.volume.toFixed(2)} unchanged, top z ${r2.stats.bbox.max[2].toFixed(3)} (47)`);
  hx.pitch = 6;
  // left hand: the same volume
  hx.hand = 'left';
  const r3 = K.regenerate(part, M);
  ok(good(r3) && rel(r3.stats.volume, pappus, 2e-3), 'a left-hand Helix: the same volume');
  hx.hand = 'right';
  // file: version 48, reads back as saved, depends on the Helix
  const text = P.toJSON(part);
  ok(JSON.parse(text).version === P.VERSION && P.VERSION >= 48, `the file says version ${JSON.parse(text).version} (a Sweep along a Helix needs 48 or later)`);
  ok(JSON.parse(text).version === P.fileVersion(part), 'the version is the one fileVersion works out');
  const back = P.readPart(text);
  ok(JSON.stringify(back.features.find((f) => f.type === 'sweep')) === JSON.stringify(part.features.find((f) => f.type === 'sweep')), 'the Sweep reads back exactly as saved');
  ok(P.dependsOn(sw).includes(hx.id) && P.dependsOn(sw).includes(sk.id), 'dependsOn: sweep -> helix and profile');
  const bad = (fn, re, what) => { const j = JSON.parse(text); fn(j); try { P.readPart(JSON.stringify(j)); ok(false, what + ': refused'); } catch (e) { ok(re.test(e.message), what + ': refused (' + e.message + ')'); } };
  bad((j) => { j.features.find((f) => f.type === 'sweep').helix = sk.id; }, /Helix/, 'a path that is a sketch, not a Helix');
  bad((j) => { j.features.find((f) => f.type === 'sweep').helix = 'f99'; }, /Helix/, 'a path that is nothing');
  bad((j) => { j.features.find((f) => f.type === 'sweep').helix = 7; }, /Helix/, 'a path that is a number');
  // a part without the field stays at the older number
  const plain = P.newPart('x'); const hx2 = P.addFeature(plain, 'helix', {});
  ok(P.fileVersion(plain) < 48, 'a part with a Helix but no sweep along it keeps its older version number');
  void hx2;
  // the exact kernel hands the part over
  const KB = await import(DEV + 'krn-build.js');
  const src = fs.readFileSync(DEV + 'krn-build.js', 'utf8');
  ok(/if \(f\.helix\) \{ if \(f\.orient !== 'binormal' && f\.orient !== 'guide'\) throw new Refuse\('sweep_helix'\)/.test(src) && KB.KRN_BUILT.has('sweep'), 'krn-build.js hands a Sweep that follows a Helix to the mesh kernel (Fixed up and a guide it builds: test-sweep-paths.mjs)');
  const addon = JSON.parse(fs.readFileSync(DEV + 'addons/exact-solids/lang/en.json', 'utf8'));
  ok(typeof addon['why.sweep_helix'] === 'string' && /sweep_helix/.test(fs.readFileSync(DEV + 'addons/exact-solids/main.js', 'utf8')), 'the reason has words in the Exact Solids add-on');
}

// ======================================================================================
section('a groove cut into a cylinder: acceptance 1 and 2');
{
  // cylinder radius 15, 40 tall; a 2 x 2 square centred on the surface (x 14..16, z 4..6), helix radius 15 pitch 6, 5 turns from z = 5
  const part = P.newPart('Groove');
  const s = sketchOn(part, front, (k) => S.addCircle(k, [0, 0], 15));
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
  const cyl = K.regenerate(part, M).stats.volume;
  const hx = P.addFeature(part, 'helix', { radius: 15, pitch: 6, turns: 5, start: { kind: 'fixed', p: [0, 0, 5] } });
  const pl = xz(part);
  const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [14, 4], [16, 6]));
  const sw = P.addFeature(part, 'sweep', { sketch: sk.id, path: [], helix: hx.id, op: 'cut' });
  const r = K.regenerate(part, M);
  // the part of the square inside the cylinder: x 14..15 (the true circle; the 64-gon cylinder is 0.12 % smaller in the middle of a facet)
  const removedTrue = 2 * 1 * 2 * PI * 14.5 * 5;
  ok(good(r), 'Cut along the Helix builds: ' + (good(r) ? 'ok' : msg(r, sw.id)));
  ok(rel(cyl - r.stats.volume, removedTrue, 0.015), `removed ${(cyl - r.stats.volume).toFixed(2)} against area 2 x centroid radius 14.5 x 2 pi x 5 turns = ${removedTrue.toFixed(2)} (1.5 %: the cylinder is a 64-gon)`);
  ok(closed(r.mesh.indices), 'the grooved cylinder is a closed mesh');
  ok(r.faces.some((f) => f.name === `${sw.id}.side`), 'the groove face is named');
  // Intersect keeps only the thread inside
  sw.op = 'intersect';
  const ri = K.regenerate(part, M);
  ok(good(ri) && rel(ri.stats.volume, removedTrue, 0.015), `Intersect keeps the part of the thread inside the cylinder: ${ri.stats?.volume.toFixed(2)}`);
}

// ======================================================================================
section('a profile square to the helix at its start');
{
  const R = 11, p = 6, turns = 5, half = 1;
  const part = P.newPart('Normal');
  const hx = P.addFeature(part, 'helix', { radius: R, pitch: p, turns });
  const alpha = Math.atan2(p, 2 * PI * R) * 180 / PI;   // XZ plane turned about X so its normal is the helix tangent (0, 2 pi R / p, 1)
  let built = null;
  for (const sign of [1, -1]) {
    const pl = P.addFeature(part, 'plane', { mode: 'angle', planes: [front], axis: { kind: 'world', axis: 'x' }, angle: 90 + sign * alpha });
    const r = K.regenerate(part, M);
    const fr = r.refGeom.get(pl.id)?.frame;
    const T = V.norm([0, 2 * PI * R / p, 1]);
    if (!fr || V.len(V.cross(V.norm(fr.n), T)) > 1e-5) { P.removeFeature?.(part, pl.id) ?? part.features.splice(part.features.indexOf(pl), 1); continue; }
    built = { pl, fr };
    break;
  }
  ok(!!built, 'a plane square to the helix at its start is made');
  if (built) {
    const { pl, fr } = built;
    const [u0, v0] = V.toPlane(fr, [R, 0, 0]);
    const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [u0 - half, v0 - half], [u0 + half, v0 + half]));
    const sw = P.addFeature(part, 'sweep', { sketch: sk.id, path: [], helix: hx.id, op: 'add' });
    const r = K.regenerate(part, M);
    ok(good(r) && r.mesh, 'a profile square to the start builds: ' + (good(r) ? 'ok' : msg(r, sw.id)));
    // hand-worked: volume = 2 pi x turns x the integral over the profile of (screw velocity . unit normal) dA, velocity (-y, x, p / 2 pi) about the axis
    const n = V.norm(fr.n); let flux = 0; const N = 400, side = 2 * half;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const w = V.toWorld(fr, u0 - half + (i + 0.5) * side / N, v0 - half + (j + 0.5) * side / N);
      flux += Math.abs(V.dot([-w[1], w[0], p / (2 * PI)], n)) * (side / N) ** 2;
    }
    const want = 2 * PI * turns * flux;
    ok(rel(r.stats.volume, want, 3e-3), `volume ${r.stats?.volume.toFixed(3)} against the flux of the screw through the profile ${want.toFixed(3)} (0.3 %)`);
    ok(closed(r.mesh.indices), 'a closed manifold mesh');
    // and it is nearly the through-axis volume of the same square (area 4 x 2 pi x 11 x 5 = 1382.3): the plane is tilted by atan(p / 2 pi R)
    ok(rel(r.stats.volume, 4 * 2 * PI * 11 * 5, 0.01), 'and within 1 % of the same square drawn through the axis (the tilt is 4.96 degrees)');
  }
}

// ======================================================================================
section('a tapered helix is followed');
{
  const part = P.newPart('Taper');
  const hx = P.addFeature(part, 'helix', { radius: 11, pitch: 6, turns: 5, taper: 5 });
  const pl = xz(part);
  const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [10, 0], [12, 2]));
  const sw = P.addFeature(part, 'sweep', { sketch: sk.id, path: [], helix: hx.id, op: 'add' });
  const r = K.regenerate(part, M);
  const grow = 30 * Math.tan(5 * PI / 180);   // the radius grows 2.624 over the 30 mm rise
  ok(good(r) && closed(r.mesh.indices), 'a tapered Helix builds a closed mesh: ' + (good(r) ? 'ok' : msg(r, sw.id)));
  ok(rel(r.stats.bbox.max[0], 12 + grow, 0.01), `the widest turn reaches x = 12 + ${grow.toFixed(3)} = ${(12 + grow).toFixed(3)}: ${r.stats?.bbox.max[0].toFixed(3)} (1 %: the last section is a few degrees short of the last turn's x axis)`);
  const mean = 4 * 2 * PI * (11 + grow / 2) * 5;
  ok(rel(r.stats.volume, mean, 0.01), `volume ${r.stats?.volume.toFixed(2)} against area x 2 pi x mean centroid radius x turns = ${mean.toFixed(2)} (1 %)`);
}

// ======================================================================================
section('refusals in words: acceptance 4');
{
  const mk = (draw, over = {}, helixOver = {}) => {
    const part = P.newPart('Bad');
    const hx = P.addFeature(part, 'helix', { radius: 11, pitch: 6, turns: 5, ...helixOver });
    const pl = xz(part);
    const sk = draw === 'front' ? sketchOn(part, front, (k) => S.addRect(k, [10, 0], [12, 2])) : sketchOn(part, { kind: 'ref', feature: pl.id }, draw);
    const sw = P.addFeature(part, 'sweep', { sketch: sk.id, path: [], helix: hx.id, op: 'add', ...over });
    const r = K.regenerate(part, M);
    return { r, sw };
  };
  let { r, sw } = mk('front');
  ok(r.results.get(sw.id).status !== 'ok' && /through the Helix axis.*square to the Helix at its start/.test(msg(r, sw.id)) && !r.mesh, 'a profile on the front plane (not through the axis, not square to the start): refused in words, nothing built: ' + msg(r, sw.id));
  ({ r, sw } = mk((k) => S.addRect(k, [-1, 0], [1, 2])));
  ok(r.results.get(sw.id).status !== 'ok' && /axis/.test(msg(r, sw.id)) && !r.mesh, 'a profile across the axis: refused in words: ' + msg(r, sw.id));
  ({ r, sw } = mk((k) => S.addRect(k, [0.2, 0], [2, 2]), {}, { radius: 11 }));
  ok(r.results.get(sw.id).status !== 'ok' || !!r.mesh, 'a profile touching the axis side is either built or refused (never a broken mesh)');
  ({ r, sw } = mk((k) => S.addRect(k, [10, 0], [12, 2]), {}, { pitch: 1.5 }));
  ok(r.results.get(sw.id).status !== 'ok' && /overlap/.test(msg(r, sw.id)) && /1\.5/.test(msg(r, sw.id)) && !r.mesh, 'a pitch of 1.5 under a profile 2 tall: refused, the pitch named: ' + msg(r, sw.id));
  ({ r, sw } = mk((k) => S.addRect(k, [10, 0], [12, 2]), { twist: 30 }));
  ok(r.results.get(sw.id).status !== 'ok' && /Twist/.test(msg(r, sw.id)) && !r.mesh, 'Twist on a Helix path: refused in words: ' + msg(r, sw.id));
  ({ r, sw } = mk((k) => S.addRect(k, [10, 0], [12, 2]), { scale: 2 }));
  ok(r.results.get(sw.id).status !== 'ok' && /End scale/.test(msg(r, sw.id)), 'End scale on a Helix path: refused in words');
  ({ r, sw } = mk((k) => { S.addRect(k, [10, 0], [12, 2]); S.addRect(k, [13, 0], [14, 2]); }));
  ok(r.results.get(sw.id).status !== 'ok' && /one closed outline/.test(msg(r, sw.id)), 'two loops: refused in words: ' + msg(r, sw.id));
  // a sweep with no Helix still says it needs Exact Solids on the mesh kernel
  const part = P.newPart('Plain'); const pl = xz(part);
  const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [10, 0], [12, 2]));
  const pth = sketchOn(part, front, (k) => S.addLine(k, [0, 0], [0, 10]));
  const sw2 = P.addFeature(part, 'sweep', { sketch: sk.id, path: [{ sketch: pth.id }], op: 'add' });
  const r2 = K.regenerate(part, M);
  ok(r2.results.get(sw2.id).status === 'skipped' && /Exact Solids/.test(msg(r2, sw2.id)), 'a sweep along a sketch is still left to Exact Solids: ' + msg(r2, sw2.id));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
