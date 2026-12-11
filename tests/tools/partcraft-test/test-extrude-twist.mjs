#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-extrude-twist.mjs — 0.14 MW.226: Twist on Extrude (mesh kernel, twist-mesh.js) and on Sweep (Exact Solids, krn-build.js
 * with the SMLib engine). Closed forms: a twisted prism with no taper keeps the volume of the straight one (every level is the
 * same outline, turned); a sweep of a profile centred on its path keeps area × length, with an end scale ∫ (1 + (k−1)u)².
 *   node tools/partcraft-test/test-extrude-twist.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js');
const PR = await import(DEV + 'print3d.js'), TW = await import(DEV + 'twist-mesh.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();

const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' };
const square = (sk) => S.addRect(sk, [-10, -10], [10, 10]);
const make = (draw, props = {}) => {
  const part = P.newPart(), sk = S.newSketch();
  draw(sk);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const f = P.addFeature(part, 'extrude', { sketch: s.id, depth: 60, ...props });
  return { part, s, f };
};
const run = (m) => K.regenerate(m.part, M);
const msg = (r, f) => r.results.get(f.id).message || '';
const closed = (r, label) => {
  const c = PR.printCheck({ positions: r.mesh.positions, indices: r.mesh.indices });
  ok(!c.open && !c.nonManifold && !c.flipped && !c.inverted && !c.selfIntersections, `${label}: closed mesh (open ${c.open}, non-manifold ${c.nonManifold}, flipped ${c.flipped}, inverted ${c.inverted}, crossing ${c.selfIntersections})`);
};
const good = (m, volume, tol, label) => {
  const r = run(m);
  ok(r.results.get(m.f.id).status === 'ok' && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume?.toFixed(4)} expected ${volume.toFixed(4)} ${msg(r, m.f)}`);
  if (r.mesh) closed(r, label);
  return r;
};
// the top plane's sketch (x, y) is the model's (x, −z) and the extrude rises along +Y
const verts = (r) => { const p = r.mesh.positions, out = []; for (let i = 0; i < p.length; i += 3) out.push([p[i], -p[i + 2], p[i + 1]]); return out; };
const turned = (p, deg) => { const a = deg * PI / 180; return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]; };
const hasAt = (r, xy, z, tol = 1e-4) => verts(r).some((v) => Math.hypot(v[0] - xy[0], v[1] - xy[1]) < tol && Math.abs(v[2] - z) < tol);

console.log('== the steps');
ok(TW.twistSteps(1, 64) === 8 && TW.twistSteps(90, 64) === 18 && TW.twistSteps(-180, 72) === 36 && TW.twistSteps(3600, 64) === 720 && TW.twistSteps(3600, 400) === 720, 'at least 8, 5° or less each, never above 720');

console.log('== extrude');
{
  const r = good(make(square, { twist: 90 }), 24000, 3e-3, '20 square × 60, twist 90');
  const corners = [[10, 10], [-10, 10], [-10, -10], [10, -10]];
  ok(corners.every((c) => hasAt(r, turned(c, 90), 60) && hasAt(r, c, 0)), 'the top is the sketch turned a quarter turn, the bottom is the sketch');
  ok(corners.every((c) => hasAt(r, turned(c, 45), 30)), 'half way up it is turned 45°');
  const h = good(make(square, { twist: 30 }), 24000, 3e-3, 'twist 30');
  ok(hasAt(h, turned([10, 10], 30), 60) && !hasAt(h, turned([10, 10], -30), 60), 'a positive twist turns counter-clockwise seen from above');
  const fine = run(make(square, { twist: 90 }));
  ok(rel(fine.stats.volume, 24000, 1.5e-3), `volume against the straight prism within 0.15 %: ${fine.stats.volume.toFixed(3)}`);
  const mid = good(make(square, { twist: 90, end: 'mid' }), 24000, 3e-3, 'mid-plane');
  ok(hasAt(mid, turned([10, 10], 45), 30) && hasAt(mid, turned([10, 10], -45), -30), 'mid-plane: −45° below, +45° above, the sketch unturned');
  good(make(square, { twist: -3600 }), 24000, 3e-3, 'ten turns the other way');
  good(make((sk) => S.addRect(sk, [20, 5], [40, 25]), { twist: 90 }), 24000, 3e-3, 'a square away from the origin turns about its own centre');
  const off = run(make((sk) => S.addRect(sk, [20, 5], [40, 25]), { twist: 90 }));
  ok(hasAt(off, [20, 25], 60) && hasAt(off, [40, 5], 60), '… its corners stay on the same four places a quarter turn on');
  good(make((sk) => S.addCircle(sk, [0, 0], 8), { twist: 200 }), PI * 64 * 60, 4e-3, 'a circle');
  good(make((sk) => { square(sk); S.addRect(sk, [3, -2], [7, 2]); }, { twist: 45 }), 384 * 60, 3e-3, 'a hole off centre');
  const holed = run(make((sk) => { square(sk); S.addRect(sk, [3, -2], [7, 2]); }, { twist: 45 }));
  ok(hasAt(holed, turned([7, 2], 45), 60), 'the hole turns with the outline, about the outline\'s centre');
  good(make((sk) => { square(sk); S.addRect(sk, [30, 0], [40, 10]); }, { twist: 90 }), 30000, 3e-3, 'two outlines, each about its own centre');
  good(make(square, { twist: 90, thin: { t: 2, side: 'in' } }), (400 - 256) * 60, 4e-3, 'with Thin wall');
  // cut on a block
  const c = make((sk) => S.addRect(sk, [-20, -20], [20, 20]), { depth: 30 });
  const sk = S.newSketch(); S.addRect(sk, [-5, -5], [5, 5]);
  const s2 = P.addFeature(c.part, 'sketch', { plane: { kind: 'face', feature: c.f.id, face: 'end' }, sketch: sk });
  c.f = P.addFeature(c.part, 'extrude', { sketch: s2.id, depth: 10, op: 'cut', twist: 45 });
  good(c, 1600 * 30 - 1000, 2e-3, 'a twisted cut in a block');
}
console.log('== taper with twist');
{
  const tn = Math.tan(5 * PI / 180), d = 60 * tn, a = 20, b = 20 - 2 * d, want = 60 / 3 * (a * a + b * b + a * b);
  const r = good(make(square, { twist: 90, taper: 5 }), want, 4e-3, 'taper 5 and twist 90');
  ok(hasAt(r, turned([10 - d, 10 - d], 90), 60), 'the top is smaller and still turned');
  good(make((sk) => { square(sk); S.addCircle(sk, [0, 0], 3); }, { twist: 45, taper: 2 }), 60 / 3 * (400 + (20 - 120 * Math.tan(2 * PI / 180)) ** 2 + 20 * (20 - 120 * Math.tan(2 * PI / 180))) - PI * 60 / 3 * (9 + (3 + 60 * Math.tan(2 * PI / 180)) ** 2 + 3 * (3 + 60 * Math.tan(2 * PI / 180))), 5e-3, 'a round hole, tapered and twisted');
  const bad = make(square, { twist: 90, taper: 20 }), rb = run(bad);
  ok(rb.results.get(bad.f.id).status === 'error', 'a taper that closes the outline is still refused: ' + msg(rb, bad.f));
}
console.log('== twist 0 and the file');
{
  const a = run(make(square, {})), b = run(make(square, { twist: 0 }));
  ok(a.mesh.positions.length === b.mesh.positions.length && a.mesh.positions.every((v, i) => v === b.mesh.positions[i]) && a.mesh.indices.every((v, i) => v === b.mesh.indices[i]), 'twist 0 builds the same mesh, number for number');
  const plain = make(square, {}), zero = make(square, { twist: 0 });
  const sp = P.toJSON(plain.part), sz = P.toJSON(zero.part);
  ok(!/"twist"/.test(sp) && JSON.parse(sp).version === 2, 'a part without a twist saves as before (version 2)');
  const reread = P.toJSON(P.readPart(JSON.parse(sz)));
  ok(!/"twist"/.test(reread) && JSON.parse(reread).version === 2, 'a twist of 0 is not written back');
  const m = make(square, { twist: 90 }), s = P.toJSON(m.part), j = JSON.parse(s);
  ok(j.version === 29 && P.VERSION >= 29, `a twisted part says version ${j.version}`);
  const back = P.readPart(j);
  ok(back.features.at(-1).twist === 90, 'the twist reads back');
  ok(run({ part: back }).stats.volume === run(m).stats.volume, 'and builds the same solid');
  for (const v of [3601, 'x', null]) {
    let threw = false;
    try { const x = JSON.parse(s); x.features.at(-1).twist = v; if (v === null) delete x.features.at(-1).twist; P.readPart(x); } catch { threw = true; }
    ok(v === null ? !threw : threw, `reading twist ${v}`);
  }
  const out = SC.partToScript(m.part), text = typeof out === 'string' ? out : out.text, read = SC.scriptToPart(text);
  ok(/twist 90/.test(text) && (read.part || read).features.at(-1).twist === 90, 'the script writes the twist and reads it back');
  const linked = SC.scriptToPart(text.replace('twist 90', 'twist =turn').replace(/\n(sketch )/, '\nparam turn = 180\n\n$1'));
  ok((linked.part || linked).features.at(-1).twist === 180, 'a script may link the twist to a parameter');
}
console.log('== refused');
for (const [props, re, label] of [[{ twist: 90, two: true, depth2: 5 }, /one direction/, 'a second direction'], [{ twist: 90, end: 'next' }, /blind or a mid-plane/, 'up to next'], [{ twist: 90, end: 'through', op: 'cut' }, /blind or a mid-plane/, 'through all']]) {
  const m = make(square, props), r = run(m);
  ok(r.results.get(m.f.id).status === 'error' && re.test(msg(r, m.f)), `${label}: ${msg(r, m.f)}`);
}

console.log('== Exact Solids: extrude and sweep');
{
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const KK = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };

  try { await buildExact(make(square, { twist: 90 }).part, KK, { checkpoints: false }); ok(false, 'a twisted extrude leaves the exact kernel'); } catch (e) { ok(e.why === 'twist_facets', `a twisted extrude falls back to the mesh kernel (${e.why || e.message})`); }

  const sweep = (profile, pathDraw, props = {}) => {
    const part = P.newPart(), a = S.newSketch(), b = S.newSketch();
    profile(a); pathDraw(b);
    const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: a }), s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const f = P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }], ...props });
    return { part, f };
  };
  const rectP = (sk) => S.addRect(sk, [-4, -2], [4, 2]);
  const up = (sk) => S.addLine(sk, [0, 0], [0, 60]);
  const bend = (sk) => { S.addLine(sk, [0, 0], [0, 20]); S.addArc(sk, [20, 20], [20, 40], [0, 20]); };   // up 20, a quarter bend R 20
  const check = async (m, volume, tol, label) => {
    try {
      const r = await buildExact(m.part, KK, { checkpoints: false });
      const res = r.results.get(m.f.id);
      ok(res.status === 'ok' && rel(r.stats.volume, volume, tol), `${label}: ${r.stats.volume.toFixed(5)} expected ${volume.toFixed(5)} ${res.message || ''}`);
      closed(r, label);
      const p = r.mesh.positions, out = [];
      for (let i = 0; i < p.length; i += 3) out.push([p[i], p[i + 1], p[i + 2]]);
      freeBuild(KK, r);
      return out;
    } catch (e) { ok(false, `${label}: ${e.why || e.message}`); return []; }
  };
  const at = (v, q) => v.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-3);
  // model: the path rises along +Y; the profile's sketch (x, y) is the model's (x, −z)
  let v = await check(sweep(rectP, up, { twist: 180 }), 32 * 60, 1e-4, 'sweep, a rectangle up a line, twist 180');
  ok(at(v, [4, 60, -2]) && at(v, [-4, 60, 2]) && at(v, [4, 0, -2]), '… the end is the start turned half a turn');
  ok(at(v, [-2, 30, -4]) && at(v, [2, 30, 4]), '… half way it is turned a quarter turn');
  v = await check(sweep(rectP, up, { twist: 90 }), 32 * 60, 1e-4, 'sweep, twist 90');
  ok(at(v, [-2, 60, -4]), '… counter-clockwise about the way the path runs');
  await check(sweep(rectP, up, { twist: 180, scale: 0.5 }), 32 * 60 * (1 + 0.5 + 0.25) / 3, 1e-4, 'sweep, twist 180 and end scale 0.5');
  await check(sweep(rectP, up, { scale: 2 }), 32 * 60 * (1 + 2 + 4) / 3, 1e-6, 'sweep, end scale 2 alone');
  await check(sweep(rectP, bend, { twist: 180 }), 32 * (20 + 10 * PI), 2e-3, 'sweep, line and arc, twist 180');
  await check(sweep((sk) => { rectP(sk); S.addCircle(sk, [0, 0], 1); }, up, { twist: 180 }), (32 - PI) * 60, 1e-4, 'sweep with a hole, twist 180');
  await check(sweep(rectP, up, { twist: 1080 }), 32 * 60, 1e-3, 'sweep, three turns');
  const corner = sweep(rectP, (sk) => { S.addLine(sk, [0, 0], [0, 20]); S.addLine(sk, [0, 20], [30, 20]); }, { twist: 90 });
  try { await buildExact(corner.part, KK, { checkpoints: false }); ok(false, 'a sharp corner'); } catch (e) { ok(e.why === 'sweep_twist_corner', `a path with a sharp corner is refused (${e.why || e.message})`); }
  const st = P.toJSON(sweep(rectP, up, { twist: 180 }).part), st0 = P.toJSON(sweep(rectP, up, { twist: 0 }).part);
  ok(JSON.parse(st).version === 29 && P.readPart(JSON.parse(st)).features.at(-1).twist === 180, 'a twisted sweep saves and reads back');
  ok(!/"twist"/.test(P.toJSON(P.readPart(JSON.parse(st0)))) && JSON.parse(st0).version === 3, 'a sweep without a twist is saved as before (version 3)');
  clearCheckpoints();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
