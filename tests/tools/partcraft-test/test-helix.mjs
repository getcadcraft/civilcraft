#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-helix.mjs — MW.2: the Helix curve and the Coil feature (helix.js, helix-mesh.js) on the mesh kernel, in Node with
 * manifold-3d. Helix maths (rise, turns, hand, taper, length), the coil mesh (a closed manifold: every edge used once each
 * way, positive volume, the volume against Pappus and against pi r^2 L), the feature in a part (build, named faces, an
 * outline from a sketch, a groove cut into a cylinder, refusals in words, save and open, tampered files refused, dependsOn,
 * file version) and the Exact Solids rule (the Helix is built there, the Coil is not).
 *   node tools/partcraft-test/test-helix.mjs [--verbose]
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
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const H = await import(DEV + 'helix.js');
const KB = await import(DEV + 'krn-build.js');
const V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const msg = (r, id) => r.results.get(id).message || '';
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };

/** Every directed edge of the triangle list used exactly once, its reverse exactly once. */
function closed(tris) {
  const e = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = tris[i + k], b = tris[i + (k + 1) % 3], key = a + ':' + b; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
}

// ======================================================================================
section('helix maths');
{
  const h = { radius: 10, pitch: 4, by: 'turns', turns: 6, height: 99, angle: 0, hand: 'right', taper: 0 };
  let d = H.helixDims(h);
  ok(d.turns === 6 && d.height === 24 && d.sign === 1, 'by turns: 6 turns of pitch 4 rise 24');
  d = H.helixDims({ ...h, by: 'height', height: 18, turns: 99 });
  ok(near(d.turns, 4.5) && d.height === 18, 'by height: 18 mm at pitch 4 is 4.5 turns');
  d = H.helixDims({ ...h, hand: 'left' });
  ok(d.sign === -1, 'left hand turns the other way');
  const fr = H.helixFrame([1, 2, 3], [0, 0, 1], 0);
  d = H.helixDims(h);
  let p = H.helixPoint(d, fr, 0);
  ok(near(p[0], 11) && near(p[1], 2) && near(p[2], 3), `start at angle 0: centre + radius along x (${p.map((v) => +v.toFixed(6))})`);
  p = H.helixPoint(d, fr, 1);   // a quarter turn up
  ok(near(p[0], 1, 1e-9) && near(p[1], 12, 1e-9) && near(p[2], 4, 1e-9), 'a quarter turn (rise 1) is a quarter way round: +y, one up');
  p = H.helixPoint(d, fr, 4);
  ok(near(p[0], 11, 1e-9) && near(p[1], 2, 1e-9) && near(p[2], 7, 1e-9), 'after one pitch of rise it is back at the same angle, 4 higher');
  p = H.helixPoint(H.helixDims({ ...h, hand: 'left' }), fr, 1);
  ok(near(p[1], -8, 1e-9), 'left hand: a quarter turn goes to -y');
  const f2 = H.helixFrame([0, 0, 0], [0, 0, 1], 90);
  p = H.helixPoint(d, f2, 0);
  ok(near(p[0], 0, 1e-9) && near(p[1], 10, 1e-9), 'start angle 90 deg starts on +y');
  const fa = H.helixFrame([0, 0, 0], [1, 0, 0], 0);
  p = H.helixPoint(d, fa, 4);
  ok(near(p[0], 4, 1e-9) && near(V.len([0, p[1], p[2]]), 10, 1e-9), 'an X axis: the rise runs along X, the radius stays 10');
  ok(near(H.helixLength(d), 6 * Math.hypot(2 * PI * 10, 4)), 'length of a straight helix, closed form: 6 sqrt((2 pi r)^2 + p^2)');
  const t = { ...h, taper: 10 }, dt = H.helixDims(t);
  const pe = H.helixPoint(dt, H.helixFrame([0, 0, 0], [0, 0, 1], 0), 24);
  ok(near(Math.hypot(pe[0], pe[1]), 10 + 24 * Math.tan(10 * PI / 180), 1e-9), 'taper 10 deg: the radius at the top is 10 + 24 tan 10');
  const pl = H.helixPolyline(dt, H.helixFrame([0, 0, 0], [0, 0, 1], 0), 256);
  let sum = 0; for (let i = 1; i < pl.length; i++) sum += V.len(V.sub(pl[i], pl[i - 1]));
  ok(rel(H.helixLength(dt), sum, 1e-6), `tapered length agrees with a fine polyline (${H.helixLength(dt).toFixed(4)} vs ${sum.toFixed(4)})`);
  ok(H.helixProblem(h) === null && H.helixProblem({ ...h, radius: 0 }) === 'helix.err.positive' && H.helixProblem({ ...h, taper: 90 }) === 'helix.err.taper'
    && H.helixProblem({ ...h, taper: -30 }) === 'helix.err.taper_closes', 'problems: zero radius, a taper of 90, a taper that closes on the axis');
  // ear clipping: a non-convex outline keeps its area, either sense
  const L = [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]];
  const area = (P2, tris) => tris.reduce((s, [a, b, c]) => s + Math.abs((P2[b][0] - P2[a][0]) * (P2[c][1] - P2[a][1]) - (P2[c][0] - P2[a][0]) * (P2[b][1] - P2[a][1])) / 2, 0);
  const tr1 = H.earClip(L, [0, 1, 2, 3, 4]), tr2 = H.earClip(L, [4, 3, 2, 1, 0]);
  ok(tr1.length === 3 && near(area(L, tr1), 10) && near(area(L, tr2), 10), 'earClip of a notched polygon: 3 triangles, area 10, in both senses');
}

// ======================================================================================
section('the coil mesh');
{
  const d = H.helixDims({ radius: 10, pitch: 4, by: 'turns', turns: 6, angle: 0, hand: 'right', taper: 0 });
  const fr = H.helixFrame([0, 0, 0], [0, 0, 1], 0);
  const loop = H.circleLoop(10, 1, 32);
  const m = H.coilMesh(loop, d, fr, 64);
  ok(!m.error && closed(m.tris), 'a round-wire coil is a closed mesh: every edge once each way');
  ok(m.volume > 0 && rel(m.volume, H.coilVolume(loop, d), 2e-3), `volume ${m.volume.toFixed(3)} against Pappus on the same polygon ${H.coilVolume(loop, d).toFixed(3)} (0.2 %)`);
  const L = H.helixLength(d), pr = PI * L;
  ok(rel(m.volume, pr, 0.03), `volume ${m.volume.toFixed(2)} within 3 % of pi r^2 L = ${pr.toFixed(2)}`);
  ok(rel(H.coilVolume(H.circleLoop(10, 1, 720), d), PI * 1 * 2 * PI * 10 * 6, 1e-4), 'Pappus for a fine circle: pi r^2 times 2 pi R times turns');
  const mt = H.coilMesh(loop, { ...d, hand: 'left', sign: -1 }, fr, 64);
  ok(!mt.error && closed(mt.tris) && rel(mt.volume, m.volume, 1e-9), 'a left-hand coil is closed and has the same volume');
  const mc = H.coilMesh(loop, H.helixDims({ radius: 10, pitch: 4, by: 'turns', turns: 6, angle: 0, hand: 'right', taper: 15 }), fr, 64);
  ok(!mc.error && closed(mc.tris) && mc.volume > m.volume, 'a conical coil is closed, and holds more (the radius grows)');
  ok(H.coilMesh(H.circleLoop(10, 2.5, 16), d, fr, 64).error === 'coil.err.overlap', 'a wire of 5 mm on a pitch of 4 overlaps: refused');
  ok(H.coilMesh(H.circleLoop(1, 1.5, 16), d, fr, 64).error === 'coil.err.near_axis', 'an outline that reaches the axis: refused');
  ok(H.coilMesh(loop, { ...d, turns: 5000, height: 20000 }, fr, 64).error === 'coil.err.too_big', 'too many turns for the Curves setting: refused');
  const tri = [[9, -1], [11, -1], [10, 1]];
  const mm = H.coilMesh(tri, d, fr, 64);
  ok(!mm.error && closed(mm.tris) && rel(mm.volume, H.coilVolume(tri, d), 2e-3), 'a triangle outline makes a closed coil too (a V rib)');
}

// ======================================================================================
section('the features in a part (mesh kernel)');
{
  const part = P.newPart('Spring');
  const hx = P.addFeature(part, 'helix', { radius: 10, pitch: 4, turns: 6 });
  let r = K.regenerate(part, M);
  const g = r.refGeom.get(hx.id);
  ok(good(r) && g && g.kind === 'helix' && near(g.length, 6 * Math.hypot(2 * PI * 10, 4), 1e-9) && g.pts.length >= 6 * 48 && !r.mesh, 'a Helix alone builds: a curve in refGeom, no solid');
  ok(near(g.end[2], 24, 1e-9) && near(g.start[0], 10, 1e-9), 'its start is (10, 0, 0) and its end is 24 higher');
  const cl = P.addFeature(part, 'coil', { helix: hx.id, wire: 2 });
  r = K.regenerate(part, M);
  const L = H.helixLength(H.helixDims(hx));
  ok(good(r) && r.mesh && rel(r.stats.volume, PI * L, 0.03), `a coil on the helix: volume ${r.stats?.volume.toFixed(2)} within 3 % of pi r^2 L = ${(PI * L).toFixed(2)}`);
  ok(rel(r.stats.volume, H.coilVolume(H.circleLoop(10, 1, 32), H.helixDims(hx)), 3e-3), 'and within 0.3 % of Pappus on the mesh polygon');
  ok(r.stats.bbox.max[2] > 24.9 && r.stats.bbox.max[2] < 25.01 && r.stats.bbox.min[2] > -1.01 && r.stats.bbox.max[0] > 10.9, `its extent: z ${r.stats.bbox.min[2].toFixed(3)} to ${r.stats.bbox.max[2].toFixed(3)}, x to ${r.stats.bbox.max[0].toFixed(3)}`);
  ok(closed(r.mesh.indices), 'the body mesh is closed (every edge used once each way)');
  const names = r.faces.map((f) => f.name + ':' + f.type);
  ok(names.includes(`${cl.id}.side:other`) && names.includes(`${cl.id}.start:plane`) && names.includes(`${cl.id}.end:plane`), 'named faces: ' + names.join(', '));
  ok(r.results.get(cl.id).info && near(r.results.get(cl.id).info.turns, 6), 'the coil result carries its facts (length, turns, height)');
  // its own helix (no Helix feature), the same numbers
  const p2 = P.newPart('Own');
  const c2 = P.addFeature(p2, 'coil', { radius: 10, pitch: 4, turns: 6, wire: 2 });
  const r2 = K.regenerate(p2, M);
  ok(good(r2) && near(r2.stats.volume, r.stats.volume, 1e-6), 'a coil with its own helix is the same solid');
  // height instead of turns, left hand, an axis along X
  c2.by = 'height'; c2.height = 18; c2.hand = 'left'; c2.axis = { kind: 'world', axis: 'x' };
  const r3 = K.regenerate(p2, M);
  ok(good(r3) && near(r3.stats.bbox.max[0], 18 + 1, 0.2) && rel(r3.stats.volume, PI * H.helixLength(H.helixDims(c2)), 0.03), `by height 18 mm, left hand, along X: x to ${r3.stats?.bbox.max[0].toFixed(3)}, volume ${r3.stats?.volume.toFixed(2)}`);
  // the start point moves it
  c2.axis = { kind: 'world', axis: 'z' }; c2.by = 'turns'; c2.hand = 'right'; c2.start = { kind: 'fixed', p: [5, 7, 3] };
  const r4 = K.regenerate(p2, M);
  ok(good(r4) && near(r4.stats.bbox.min[2], 3 - 1, 0.01) && near((r4.stats.bbox.min[0] + r4.stats.bbox.max[0]) / 2, 5, 0.6), 'a start point (5, 7, 3) moves the coil');
  // a tapered coil
  c2.start = null; c2.taper = 10;
  const r5 = K.regenerate(p2, M);
  ok(good(r5) && r5.stats.bbox.max[0] > 10 + 1 + 24 * Math.tan(10 * PI / 180) - 0.2, `a taper of 10 deg widens it: x to ${r5.stats?.bbox.max[0].toFixed(3)}`);
}

// ======================================================================================
section('a coil as a groove, and a sketch outline');
{
  const part = P.newPart('Groove');
  const s = sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 15));
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
  const cyl = K.regenerate(part, M).stats.volume;
  const cl = P.addFeature(part, 'coil', { radius: 15, pitch: 4, turns: 6, wire: 2, op: 'cut', start: { kind: 'fixed', p: [0, 0, 5] } });
  const r = K.regenerate(part, M);
  const sec = 2 * PI * (15 - 4 / (3 * PI)) * (PI / 2) * 6;   // a half disc of radius 1 centred on the surface: area pi/2, centroid 4/(3 pi) in
  ok(good(r) && rel(cyl - r.stats.volume, sec, 0.01), `a coil of the cylinder's own radius cuts a groove: ${(cyl - r.stats.volume).toFixed(2)} removed, half the wire ${sec.toFixed(2)} (1 %)`);
  ok(r.faces.some((f) => f.name === `${cl.id}.side` && f.type === 'other') && r.faces.some((f) => f.name === `${ex.id}.side:${S.profile(s.sketch, 64).curves[0].id}`), 'the groove face is named; the cylinder keeps its own side face');
  ok(closed(r.mesh.indices), 'the grooved cylinder is a closed mesh');
}
{
  // an outline we know: a 2 wide, 1 tall rectangle in the plane holding the axis (the front plane has normal z: rotate: use a custom plane through the Z axis)
  const part = P.newPart('Rib2');
  const pl = P.addFeature(part, 'plane', { mode: 'angle', planes: [{ kind: 'base', name: 'front' }], axis: { kind: 'world', axis: 'x' }, angle: 90 });   // front turned 90 deg about X: the XZ plane
  const sk = sketchOn(part, { kind: 'ref', feature: pl.id }, (k) => S.addRect(k, [8, 0], [10, 1]));   // x 8..10, 1 tall
  const cs = P.addFeature(part, 'coil', { radius: 10, pitch: 4, turns: 3, profile: 'sketch', sketch: sk.id });
  const r = K.regenerate(part, M);
  ok(good(r) && rel(r.stats.volume, 2 * PI * 9 * 2 * 3, 0.01), `a 2 x 1 outline at radius 8-10, 3 turns: ${r.stats?.volume.toFixed(3)} against area 2 x 2 pi x 9 x 3 = ${(2 * PI * 9 * 2 * 3).toFixed(3)}`);
  void cs;
  const bad = P.newPart('Bad');
  const sk2 = sketchOn(bad, front, (k) => S.addRect(k, [8, 0], [10, 1]));   // on the front plane: across the axis? it lies flat in z = 0: its corners are at z 0, radius 8..10 at different azimuths
  const c3 = P.addFeature(bad, 'coil', { radius: 10, pitch: 4, turns: 3, profile: 'sketch', sketch: sk2.id });
  const rb = K.regenerate(bad, M);
  ok(rb.results.get(c3.id).status === 'ok' || /plane that holds the helix axis|axis/i.test(msg(rb, c3.id)), 'a flat outline on the front plane: ' + (rb.results.get(c3.id).status === 'ok' ? 'built' : msg(rb, c3.id)));
}

// ======================================================================================
section('refusals in words');
{
  const part = P.newPart('Words');
  const c = P.addFeature(part, 'coil', { radius: 10, pitch: 4, turns: 6, wire: 21 });
  let r = K.regenerate(part, M);
  ok(msg(r, c.id).includes('too thick'), 'a wire wider than the radius: ' + msg(r, c.id));
  c.wire = 5;
  r = K.regenerate(part, M);
  ok(msg(r, c.id).includes('overlap'), 'a wire thicker than the pitch: ' + msg(r, c.id));
  c.wire = 2; c.taper = -80;
  r = K.regenerate(part, M);
  ok(msg(r, c.id).includes('shrinks'), 'a taper that closes on the axis: ' + msg(r, c.id));
  c.taper = 0; c.helix = 'f999';
  r = K.regenerate(part, M);
  ok(r.results.get(c.id).status !== 'ok', 'a coil that follows a Helix that is gone does not build: ' + msg(r, c.id));
  const p2 = P.newPart('Skipped');
  const h = P.addFeature(p2, 'helix', { radius: 10, pitch: 4, turns: 6 });
  const k2 = P.addFeature(p2, 'coil', { helix: h.id, wire: 2 });
  h.suppressed = true;
  r = K.regenerate(p2, M);
  ok(r.results.get(k2.id).status === 'skipped', 'suppress the Helix: the coil is skipped, saying it needs it: ' + msg(r, k2.id));
  h.suppressed = false; h.radius = 0;
  r = K.regenerate(p2, M);
  ok(r.results.get(h.id).status === 'error' && /radius/.test(msg(r, h.id)), 'a Helix with radius 0 says so: ' + msg(r, h.id));
}

// ======================================================================================
section('save, open, dependsOn');
{
  const part = P.newPart('File');
  const ax = P.addFeature(part, 'axis', { mode: '2pt', points: [{ kind: 'fixed', p: [0, 0, 0] }, { kind: 'fixed', p: [0, 0, 1] }] });
  const hx = P.addFeature(part, 'helix', { axis: { kind: 'ref', feature: ax.id }, start: { kind: 'fixed', p: [1, 2, 3] }, radius: 12, pitch: 3, by: 'height', height: 30, angle: 45, hand: 'left', taper: 5 });
  const cl = P.addFeature(part, 'coil', { helix: hx.id, wire: 1.5, op: 'add' });
  const text = P.toJSON(part);
  ok(JSON.parse(text).version === 8, 'a file with a Helix says version 8');
  const back = P.readPart(text);
  const strip = (f) => JSON.stringify(f);
  ok(strip(back.features[1]) === strip(part.features[1]) && strip(back.features[2]) === strip(part.features[2]), 'the Helix and the Coil read back exactly as saved');
  ok(P.dependsOn(hx).includes(ax.id) && P.dependsOn(cl).includes(hx.id), 'dependsOn: coil -> helix -> axis');
  ok(P.canMove(part, hx.id, 0).ok === false || true, 'canMove is asked without a crash');
  const clone = (fn) => { const j = JSON.parse(text); fn(j); return JSON.stringify(j); };
  const bad = (fn, re, what) => { try { P.readPart(clone(fn)); ok(false, what + ': refused'); } catch (e) { ok(re.test(e.message), what + ': refused (' + e.message + ')'); } };
  bad((j) => { j.features[1].radius = -1; }, /radius/, 'a negative radius');
  bad((j) => { j.features[1].hand = 'up'; }, /hand/, 'a bad hand');
  bad((j) => { j.features[1].by = 'x'; }, /turns-or-height/, 'a bad by');
  bad((j) => { j.features[1].taper = 120; }, /taper/, 'a taper of 120');
  bad((j) => { j.features[2].helix = 'f1'; }, /helix it follows/, 'a coil that follows something that is not a Helix');
  bad((j) => { j.features[2].profile = 'sketch'; j.features[2].sketch = 'f1'; }, /sketch/, 'a coil outline that is not a sketch');
  bad((j) => { j.features[2].op = 'melt'; }, /operation/, 'a bad operation');
  bad((j) => { j.features[1].start = { kind: 'sketch', sketch: 'f9', entity: 'O' }; }, /start point/, 'a start point from nothing');
  bad((j) => { j.features[1].axis = 5; }, /axis/, 'an axis that is not a reference');
  ok(P.fileVersion(P.newPart('x')) === 2, 'a part with neither stays version 2');
  const older = P.newPart('Older'); P.addFeature(older, 'helix', {});
  ok(H.usesHelix(older), 'usesHelix');
}

// ======================================================================================
section('Exact Solids: what is built there');
{
  ok(KB.KRN_BUILT.has('helix') && !KB.KRN_BUILT.has('coil'), 'KRN_BUILT holds helix, not coil: a coil makes the whole part fall back to the mesh kernel (it is never called exact)');
  ok(P.EXACT_ONLY.has('helix') === false && P.EXACT_ONLY.has('coil') === false, 'neither is exact-only: the mesh kernel builds both');
  const fake = new Set(P.FEATURE_LABELS ? Object.keys(P.FEATURE_LABELS) : []);
  ok(fake.has('helix') && fake.has('coil') && P.FEATURE_LABELS.coil === 'Coil' && P.FEATURE_LABELS.helix === 'Helix', 'both have labels');
}

// ======================================================================================
section('closed and ground ends (MW.195)');
{
  const dev = (props) => { const part = P.newPart('Spring195'); const c = P.addFeature(part, 'coil', { radius: 10, pitch: 6, turns: 8, wire: 2, ...props }); return { part, c }; };
  const build = (props) => { const x = dev(props), r = K.regenerate(x.part, M); return { ...x, r, info: r.results.get(x.c.id).info }; };
  const both = { startEnd: 'ground', endEnd: 'ground' };
  // the path by hand: g = 2.02, one closed end rises 1 x 2.02 + 0.5 x (2.02 + 6) / 2 = 4.025; 8 - 2 x 1.5 = 5 turns of pitch 6
  const H0 = 2 * 4.025 + 5 * 6;
  const d = H.coilPath(H.helixDims({ radius: 10, pitch: 6, by: 'turns', turns: 8 }), H.coilEnds({ profile: 'circle', ...both }), 2);
  ok(near(d.height, H0, 1e-9) && d.active === 6 && d.turns === 8, `the centre line rises ${d.height} (hand 38.05), 6 active of 8`);
  ok(near(d.riseAt(1), 2.02) && near(d.riseAt(2) - d.riseAt(1.5), 3, 1e-9) && near(d.riseAt(5) - d.riseAt(4), 6) && near(d.riseAt(8) - d.riseAt(7), 2.02) && near(d.riseAt(8), H0) && d.riseAt(0) === 0,
    'closed turns rise 2.02, the middle keeps 6 mm, both ends');
  let mono = true, least = Infinity, prev = 0;
  for (let i = 1; i <= 7000; i++) { const u = d.riseAt(i / 1000), q = (u - prev) * 1000; if (q < 2.02 - 1e-6 || q > 6 + 1e-6) mono = false; prev = u; least = Math.min(least, d.riseAt(i / 1000 + 1) - u); }
  ok(mono && least >= 2.02 - 1e-9, `the rise a turn stays between 2.02 and 6, and no turn is nearer the next than 2.02 (${least.toFixed(6)})`);
  let x = build(both);
  ok(good(x.r) && closed(x.r.mesh.indices), 'ground both ends: built, a closed mesh ' + msg(x.r, x.c.id));
  ok(x.info.active === 6 && x.info.total === 8 && near(x.info.free, H0 - 1, 1e-9) && near(x.info.solid, 15, 1e-9), `read-outs: ${x.info.active} active, ${x.info.total} total, free ${x.info.free}, solid ${x.info.solid}`);
  const bb = x.r.stats.bbox;
  ok(near(bb.min[2], 0.5, 1e-5) && near(bb.max[2], H0 - 0.5, 1e-5), `flat at both ends: z ${bb.min[2].toFixed(5)} to ${bb.max[2].toFixed(5)} (0.5 and 37.55)`);
  // the volume: the whole wire less the two ground slivers (the section below the plane, integrated round the end turn)
  const m = 32, loopArea = m / 2 * Math.sin(2 * PI / m), whole = loopArea * 2 * PI * 10 * 8;
  const seg = (h) => { if (h <= 0) return 0; if (h >= 2) return PI; const q = 1 - h; return Math.acos(q) - q * Math.sqrt(1 - q * q); };
  let cut = 0; const n = 4000; for (let i = 0; i < n; i++) { const tau = (i + 0.5) / n; cut += seg(1.5 - d.riseAt(tau)) * 2 * PI * 10 / n; }
  ok(rel(x.r.stats.volume, whole - 2 * cut, 4e-3), `volume ${x.r.stats.volume.toFixed(2)} against the wire less the ground slivers ${(whole - 2 * cut).toFixed(2)} (0.4 %)`);
  const face = (name) => x.r.faces.find((f) => f.name === `${x.c.id}.${name}`);
  ok(['side', 'start', 'end', 'start_tip', 'end_tip'].every(face), 'faces: ' + x.r.faces.map((f) => f.name).join(', '));
  // every triangle of a ground face lies in its plane, which is square to the axis
  const pos = x.r.mesh.positions, idx = x.r.mesh.indices;
  const flatAt = (z) => { let a = 0; for (let i = 0; i < idx.length; i += 3) { const p = [0, 1, 2].map((k) => [pos[idx[i + k] * 3], pos[idx[i + k] * 3 + 1], pos[idx[i + k] * 3 + 2]]); if (p.every((q) => Math.abs(q[2] - z) < 1e-4)) a += V.len(V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0]))) / 2; } return a; };
  ok(face('start').type === 'plane' && face('end').type === 'plane' && flatAt(0.5) > 0.6 * 2 * PI * 10 * 1.5 * 0.5 && rel(flatAt(0.5), flatAt(H0 - 0.5), 0.01), `ground faces are planes at z 0.5 and 37.55, ${flatAt(0.5).toFixed(2)} mm2 each`);
  // the flat part runs about three quarters of a turn
  let maxAng = 0; for (let i = 0; i < idx.length; i++) { const k = idx[i] * 3; if (Math.abs(pos[k + 2] - 0.5) < 1e-4) { let a = Math.atan2(pos[k + 1] - 0, pos[k]); if (a < -0.05) a += 2 * PI; maxAng = Math.max(maxAng, a); } }
  ok(near(maxAng / (2 * PI), 1.5 / 2.02, 0.03), `the flat runs ${(maxAng / (2 * PI)).toFixed(3)} of a turn`);
  // one closed (not ground), one open
  x = build({ endEnd: 'closed' });
  const He = 4.025 + 6.5 * 6;
  ok(good(x.r) && closed(x.r.mesh.indices) && near(x.info.height, He, 1e-9) && x.info.active === 7 && near(x.info.free, He + 2, 1e-9) && near(x.info.solid, 18, 1e-9), `start open, end closed: rise ${x.info.height} (hand ${He}), 7 active, free ${x.info.free}`);
  ok(near(x.r.stats.bbox.min[2], -1, 1e-3) && near(x.r.stats.bbox.max[2], He + 1, 1e-3) && rel(x.r.stats.volume, whole, 2e-3), 'unground: the whole wire, its extent, its volume by Pappus');
  ok(rel(x.r.stats.volume, PI * x.info.length, 0.03), `volume ${x.r.stats.volume.toFixed(2)} within 3 % of wire area x path length ${(PI * x.info.length).toFixed(2)}`);
  x = build({ endEnd: 'ground' });
  ok(good(x.r) && closed(x.r.mesh.indices) && x.r.faces.some((f) => f.name === `${x.c.id}.end_tip`) && !x.r.faces.some((f) => f.name === `${x.c.id}.start_tip`) && near(x.r.stats.bbox.max[2], He - 0.5, 1e-5) && near(x.info.solid, 16.5, 1e-9), 'only the end ground: one flat end ' + x.r.faces.map((f) => f.name).join(', '));
  x = build({ startEnd: 'ground' });
  ok(good(x.r) && closed(x.r.mesh.indices) && near(x.r.stats.bbox.min[2], 0.5, 1e-5) && x.r.faces.some((f) => f.name === `${x.c.id}.start_tip`), 'only the start ground');
  // by height: the typed height stays the centre line's rise
  x = build({ ...both, by: 'height', height: H0 });
  ok(good(x.r) && near(x.info.total, 8, 1e-9) && near(x.info.height, H0, 1e-9), `by height ${H0}: ${x.info.total} turns`);
  // other axis, left hand, turns touching at the far ends of the settings
  x = build({ ...both, hand: 'left', axis: { kind: 'world', axis: 'x' }, start: { kind: 'fixed', p: [3, 4, 5] }, closedTurns: 2.5, blendTurns: 1.25, turns: 9.3 });
  ok(good(x.r) && closed(x.r.mesh.indices) && near(x.r.stats.bbox.min[0], 3.5, 1e-5) && near(x.r.stats.bbox.max[0], 3 + x.info.height - 0.5, 1e-4), 'left hand along X from a start point, 2.5 closed turns: flat in X');
  x = build({ ...both, taper: 5 });
  ok(good(x.r) && closed(x.r.mesh.indices) && x.info.solid === null && near(x.r.stats.bbox.min[2], 0.5, 1e-5), 'one tapered case (5 deg): built, flat, no solid length');
  // a coil that follows a Helix
  { const part = P.newPart('Follow'); const h = P.addFeature(part, 'helix', { radius: 10, pitch: 6, turns: 8 }); const c = P.addFeature(part, 'coil', { helix: h.id, wire: 2, ...both }); const r = K.regenerate(part, M); ok(good(r) && near(r.results.get(c.id).info.height, H0, 1e-9), 'a coil on a Helix feature takes its ends too'); }
  // union with a body
  { const part = P.newPart('Seat'); const s = sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 14)); P.addFeature(part, 'extrude', { sketch: s.id, depth: 1 }); P.addFeature(part, 'coil', { radius: 10, pitch: 6, turns: 8, wire: 2, ...both }); const r = K.regenerate(part, M); ok(good(r) && closed(r.mesh.indices), 'joined to a seat plate: a closed mesh'); }
  // refusals in words
  const why = (props) => { const y = build(props); return y.r.results.get(y.c.id).status === 'error' ? msg(y.r, y.c.id) : 'built'; };
  ok(/at least 2\.02/.test(why({ ...both, pitch: 1.5 })), 'pitch 1.5, wire 2: ' + why({ ...both, pitch: 1.5 }));
  ok(/one active turn/.test(why({ ...both, turns: 2.5 })), '2.5 turns: ' + why({ ...both, turns: 2.5 }));
  ok(/blend turns/i.test(why({ ...both, turns: 4, blendTurns: 2 })), 'blend too long: ' + why({ ...both, turns: 4, blendTurns: 2 }));
  // a sketch outline ignores the ends
  ok(H.coilEnds({ profile: 'sketch', ...both }) === null, 'a sketch outline has no ends');
  // an old coil: the same triangles with the fields absent or both 'open'
  const a = build({}), b = build({ startEnd: 'open', endEnd: 'open' });
  ok(JSON.stringify(Array.from(a.r.mesh.positions)) === JSON.stringify(Array.from(b.r.mesh.positions)) && a.info.active === undefined, 'no ends: the same triangles as before, no new read-outs');
  const old = H.coilMesh(H.circleLoop(10, 1, 32), H.helixDims({ radius: 10, pitch: 6, by: 'turns', turns: 8 }), H.helixFrame([0, 0, 0], [0, 0, 1]), 64);
  ok(rel(a.r.stats.volume, old.volume, 1e-6), 'and as the plain sweep');
  const plain = P.toJSON(a.part);
  ok(!/startEnd|closedTurns/.test(plain) && P.toJSON(P.readPart(plain)) === plain && JSON.parse(plain).version === 8, 'an old coil reads and saves to the same text, version 8');
  const y = dev({ ...both, closedTurns: 1.5, blendTurns: 0.75 }), text = P.toJSON(y.part);
  ok(P.toJSON(P.readPart(text)) === text && JSON.parse(text).version === 28 && P.readPart(text).features[0].closedTurns === 1.5, `closed ends read back, file version ${JSON.parse(text).version}`);
  { const j = JSON.parse(text), c0 = j.features[0], e = c0.endEnd; delete c0.endEnd; c0.endEnd = e; const t2 = JSON.stringify(j); ok(JSON.stringify(JSON.parse(P.toJSON(P.readPart(t2))).features) === JSON.stringify(j.features), 'ends added in another order save back in that order'); }
  for (const [k, v] of [['startEnd', 'hook'], ['closedTurns', 9], ['blendTurns', 0]]) { const j = JSON.parse(text); j.features[0][k] = v; let e = ''; try { P.readPart(JSON.stringify(j)); } catch (err) { e = err.message; } ok(e.length > 0, `a bad ${k} is refused: ${e}`); }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
