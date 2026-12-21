#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-extrude-dir.mjs — 0.14 MW.549: Extrude and Cut along a line (Direction: Along a line). Closed forms: the solid is the straight
 * prism sheared about the sketch plane, so its volume is area × height; the height is depth × cos(angle between the line and the
 * sketch normal) when the depth is along the line, the depth itself when "Depth square to the sketch" is ticked. A level z above the
 * sketch is the outline moved sideways by z · tan(angle). Tolerances: a flat-sided solid is exact (1e-9 relative); a round one is a
 * triangle mesh at the part's resolution (0.6 %). Mesh kernel and Exact Solids (both build it).
 *   node tools/partcraft-test/test-extrude-dir.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI, D = PI / 180;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js');
const PR = await import(DEV + 'print3d.js'), ED = await import(DEV + 'extrude-dir.js');
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();

const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' };
const square = (sk) => S.addRect(sk, [-10, -10], [10, 10]);   // 20 x 20, area 400
// an earlier sketch on the front plane holds the line; its x is the model's x and its y the model's up (the top sketch's normal)
const lineSketch = (deg) => { const sk = S.newSketch(); const l = S.addLine(sk, [0, 0], [50 * Math.sin(deg * D), 50 * Math.cos(deg * D)], { construction: true }); return { sk, l }; };
const make = (draw, props = {}, deg = 30) => {
  const part = P.newPart(), { sk: ls, l } = lineSketch(deg);
  const lf = P.addFeature(part, 'sketch', { plane: front, sketch: ls });
  const sk = S.newSketch(); draw(sk);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const f = P.addFeature(part, 'extrude', { sketch: s.id, depth: 40, dir: { kind: 'line', sketch: lf.id, entity: l.id }, ...props });
  return { part, lf, l, s, f };
};
const run = (m) => K.regenerate(m.part, M);
const msg = (r, f) => r.results.get(f.id).message || '';
const verts = (r) => { const p = r.mesh.positions, out = []; for (let i = 0; i < p.length; i += 3) out.push([p[i], -p[i + 2], p[i + 1]]); return out; };   // sketch x, sketch y, height
const hasAt = (r, xy, z, tol = 1e-4) => verts(r).some((v) => Math.hypot(v[0] - xy[0], v[1] - xy[1]) < tol && Math.abs(v[2] - z) < tol);
const hi = (r) => Math.max(...verts(r).map((v) => v[2])), lo = (r) => Math.min(...verts(r).map((v) => v[2]));
const closed = (r, label) => {
  const c = PR.printCheck({ positions: r.mesh.positions, indices: r.mesh.indices });
  ok(!c.open && !c.nonManifold && !c.flipped && !c.inverted && !c.selfIntersections, `${label}: closed mesh`);
};
const good = (m, volume, tol, label) => {
  const r = run(m);
  ok(r.results.get(m.f.id).status === 'ok' && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume?.toFixed(6)} expected ${volume.toFixed(6)} ${msg(r, m.f)}`);
  if (r.mesh) closed(r, label);
  return r;
};

console.log('== the lean');
{
  const f = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
  const a = ED.leanOf([Math.sin(30 * D), Math.cos(30 * D), 0], f.n);
  ok(rel(a.cos, Math.cos(30 * D), 1e-15) && rel(a.s[0], Math.tan(30 * D), 1e-14) && Math.abs(a.s[1]) < 1e-15, 'cos 30 and the sideways move per unit height tan 30');
  const b = ED.leanOf([-Math.sin(30 * D), -Math.cos(30 * D), 0], f.n);
  ok(b.cos > 0 && rel(b.s[0], Math.tan(30 * D), 1e-14), 'a line drawn the other way is turned to the sketch normal\'s side: the same lean');
  ok(ED.leanOf([1, 0, 0], f.n).why && ED.leanOf([1, 0.017, 0], f.n).why && !ED.leanOf([1, 0.0175, 0], f.n).why, 'within 1 degree of the plane is refused (sin 1° = 0.017452)');
  ok(ED.leanOf([0, 0, 0], f.n).why, 'a zero line is refused');
}

console.log('== extrude along a line (blind)');
{
  const c = Math.cos(30 * D), t30 = Math.tan(30 * D);
  const r = good(make(square), 400 * 40 * c, 1e-9, '20 x 20 boss, 40 along a line at 30°: 400 · 40 · cos 30');
  ok(rel(hi(r), 40 * c, 1e-6) && Math.abs(lo(r)) < 1e-6, `the boss is ${hi(r).toFixed(6)} high (40 cos 30 = ${(40 * c).toFixed(6)})`);
  ok([[-10, -10], [10, -10], [10, 10], [-10, 10]].every((p) => hasAt(r, p, 0) && hasAt(r, [p[0] + 40 * c * t30, p[1]], 40 * c)), 'the top is the sketch moved 40 sin 30 = 20 along x, every corner');
  // the same boss with the line at 45°: the boss follows the line when it moves (rebuilt from the same part)
  const m = make(square);
  const before = run(m);
  const pt = m.part.features.find((f) => f.id === m.lf.id).sketch.entities.find((e) => e.id === m.l.p2);
  pt.x = 50 * Math.sin(45 * D); pt.y = 50 * Math.cos(45 * D);
  const after = run(m);
  ok(rel(after.stats.volume, 400 * 40 * Math.cos(45 * D), 1e-9) && hasAt(after, [10 + 40 * Math.sin(45 * D), 10], 40 * Math.cos(45 * D)) && !hasAt(after, [10 + 20, 10], 40 * c), 'moving the line to 45°: the boss follows after the rebuild');
  ok(Math.abs(before.stats.volume - after.stats.volume) > 100, 'and the volume changed');
  // a line square to the sketch is a square extrude, to the last bit
  const sq = make(square, {}, 0), plain = make(square, { dir: undefined }), a = run(sq), b = run(plain);
  ok(a.stats.volume === b.stats.volume && rel(a.stats.volume, 400 * 40, 1e-12), 'a line square to the sketch builds the plain extrude');
  // the sign of the line does not matter
  const fl = good(make(square, {}, 210), 400 * 40 * c, 1e-9, 'a line drawn downward (210°)');
  ok(hasAt(fl, [10 + 40 * c * t30, 10], 40 * c), 'the same line the other way gives the same boss: the direction is turned to the sketch normal\'s side');
  // Reverse goes the other way
  const rv = good(make(square, { reverse: true }), 400 * 40 * c, 1e-9, 'Reverse');
  ok(rel(lo(rv), -40 * c, 1e-6) && hasAt(rv, [10 - 40 * c * t30, 10], -40 * c), 'Reverse: down and back along the line');
  // depth square to the sketch
  const sqd = good(make(square, { depthSq: true }), 400 * 40, 1e-9, 'Depth square to the sketch: area · 40');
  ok(rel(hi(sqd), 40, 1e-6) && hasAt(sqd, [10 + 40 * t30, 10], 40), 'the top of the boss is 40 above the plate, moved 40 tan 30 across');
  // mid-plane goes both ways along the line
  const mid = good(make(square, { end: 'mid' }), 400 * 40 * c, 1e-9, 'Mid-plane');
  ok(rel(hi(mid), 20 * c, 1e-6) && rel(lo(mid), -20 * c, 1e-6) && hasAt(mid, [10 + 20 * c * t30, 10], 20 * c) && hasAt(mid, [10 - 20 * c * t30, 10], -20 * c), 'Mid-plane: half each way along the line, the sketch in the middle');
  // two directions
  good(make(square, { two: true, depth2: 10 }), 400 * 50 * c, 1e-9, 'a second direction (40 + 10 along the line)');
  // a circle (mesh at the part's resolution)
  good(make((sk) => S.addCircle(sk, [0, 0], 8), {}), PI * 64 * 40 * c, 6e-3, 'a round boss: pi r2 · 40 cos 30');
  // a hole in the outline leans with it
  good(make((sk) => { square(sk); S.addRect(sk, [-3, -3], [3, 3]); }), (400 - 36) * 40 * c, 1e-9, 'an outline with a hole');
  // a start offset and Thin wall still lean
  good(make(square, { start: 'offset', startOffset: 5 }), 400 * 40 * c, 1e-9, 'start 5 above the sketch');
  good(make(square, { thin: { t: 2, side: 'in' } }), (400 - 256) * 40 * c, 1e-9, 'Thin wall');
}

console.log('== a cut along a line');
{
  const c = Math.cos(30 * D);
  const block = (props, deg = 30) => {
    const part = P.newPart(), sk0 = S.newSketch(); S.addRect(sk0, [-25, -25], [25, 25]);
    const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: sk0 });
    const base = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 30 });
    const { sk: ls, l } = lineSketch(deg), lf = P.addFeature(part, 'sketch', { plane: front, sketch: ls });
    const sk = S.newSketch(); S.addRect(sk, [-3, -3], [3, 3]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: base.id, face: 'end' }, sketch: sk });
    const f = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, dir: { kind: 'line', sketch: lf.id, entity: l.id }, ...props });
    return { part, f };
  };
  // through all: the sheared prism crosses every level once, so the plate loses area · thickness
  const t = good(block({ end: 'through' }), 2500 * 30 - 36 * 30, 1e-9, 'Through all along the line: 36 · 30 removed, an angled hole right through');
  ok(hasAt(t, [3 - 30 * Math.tan(30 * D), 3], 0) || verts(t).some((v) => Math.abs(v[2]) < 1e-6 && v[0] > -3 - 30 * Math.tan(30 * D) - 0.01 && v[0] < 3 + 30 * Math.tan(30 * D) + 0.01), 'the hole comes out at the bottom, moved 30 tan 30 along the line');
  ok(hasAt(t, [-3 - 30 * Math.tan(30 * D), 3], 0) && hasAt(t, [3 - 30 * Math.tan(30 * D), -3], 0), 'the bottom corners of the hole are the top ones moved back along the line');
  // blind, along the line: 10 along it is 10 cos 30 deep
  good(block({}), 2500 * 30 - 36 * 10 * c, 1e-9, 'Blind 10 along the line: 36 · 10 cos 30');
  good(block({ depthSq: true }), 2500 * 30 - 36 * 10, 1e-9, 'Blind 10 square to the sketch: 36 · 10');
}

console.log('== refused in words');
for (const [props, re, label, deg] of [
  [{}, /sketch plane/, 'a line in the sketch plane', 90],
  [{}, /sketch plane/, 'a line within 1 degree of the sketch plane', 89.5],
  [{ twist: 30 }, /twist/, 'with a twist'],
  [{ taper: 3 }, /taper/, 'with a taper'],
]) {
  const m = make(square, props, deg ?? 30), r = run(m);
  ok(r.results.get(m.f.id).status === 'error' && re.test(msg(r, m.f)), `${label}: ${msg(r, m.f)}`);
}
{
  const m = make(square, { end: 'through' }), r = run(m);   // Through all on an add
  ok(r.results.get(m.f.id).status === 'error', 'Through all is for cuts only, as before: ' + msg(r, m.f));
}

console.log('== Up to a vertex, a face, an offset, the next face along a line (0.16 MW.1073)');
{
  const c = Math.cos(30 * D), t30 = Math.tan(30 * D);
  const plane = (h, tilt = 0) => ({ kind: 'fixed', n: [Math.sin(tilt * D), Math.cos(tilt * D), 0], o: [0, h, 0] });
  const corners = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  // a vertex 40 over the sketch: the height is the vertex's, whatever the line's length; the top is the square moved 40 tan 30
  let m = make(square, { end: 'vertex', vertex: { kind: 'fixed', p: [3, 40, 7] } });
  let r = good(m, 16000, 1e-9, 'Up to a vertex 40 up: 400 · 40');
  ok(corners.every((p) => hasAt(r, p, 0) && hasAt(r, [p[0] + 40 * t30, p[1]], 40)), `the top cap is the square moved 40 tan 30 = ${(40 * t30).toFixed(3)} along x`);
  ok(r.results.get(m.f.id).message === undefined || !r.results.get(m.f.id).message, 'no note');
  good(make(square, { end: 'vertex', vertex: { kind: 'fixed', p: [0, 55, 0] } }), 22000, 1e-9, 'the vertex moved to 55: 400 · 55');
  // Reverse and a cut use the opposite side: a vertex below the sketch plane for a reversed boss
  good(make(square, { end: 'vertex', reverse: true, vertex: { kind: 'fixed', p: [0, -12, 0] } }), 4800, 1e-9, 'Reverse, the vertex 12 below: 400 · 12');
  // a face parallel to the sketch and an offset short of it
  good(make(square, { end: 'upto', upto: plane(25) }), 10000, 1e-9, 'Up to a plane parallel to the sketch at 25: 400 · 25');
  good(make(square, { end: 'offset', offset: 5, upto: plane(25) }), 8000, 1e-9, 'Offset 5 short of it: 400 · 20');
  // a plane tilted 20°: the volume is the area times the height at which the line through the square's center meets the plane
  {
    const a = 20 * D, h = 25 * Math.cos(a) / (t30 * Math.sin(a) + Math.cos(a));   // (h tan30, h, 0) · (sin a, cos a, 0) = 25 cos a
    m = make(square, { end: 'upto', upto: plane(25, 20) });
    r = good(m, 400 * h, 1e-9, `Up to a plane tilted 20°: 400 · ${h.toFixed(6)}`);
    const tops = verts(r).filter((v) => v[2] > 5);
    ok(tops.length >= 4 && tops.every((v) => Math.abs(v[0] * Math.sin(a) + v[2] * Math.cos(a) - 25 * Math.cos(a)) < 1e-6), 'the top face lies in the tilted plane');
    ok(rel(hi(r), Math.max(...corners.map((p) => (25 * Math.cos(a) - p[0] * Math.sin(a)) / (Math.cos(a) + t30 * Math.sin(a)))), 1e-6), 'the highest corner is where its own line meets the plane');
  }
  // up to the next face: a block above, the boss stops on its underside
  const blockAbove = (draw, props = {}, at = 50, thick = 10) => {
    const part = P.newPart(), { sk: ls, l } = lineSketch(30), lf = P.addFeature(part, 'sketch', { plane: front, sketch: ls });
    const sk0 = S.newSketch(); draw(sk0);
    const s0 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', n: [0, 1, 0], o: [0, at, 0] }, sketch: sk0 });
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: thick });
    const sk = S.newSketch(); square(sk);
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    const f = P.addFeature(part, 'extrude', { sketch: s.id, depth: 40, end: 'next', dir: { kind: 'line', sketch: lf.id, entity: l.id }, ...props });
    return { part, f, lf, l };
  };
  const wide = (sk) => S.addRect(sk, [-60, -60], [60, 60]);
  m = blockAbove(wide);
  r = run(m);
  ok(r.results.get(m.f.id).status === 'ok' && rel(r.stats.volume, 120 * 120 * 10 + 400 * 50, 1e-9), `Up to the next face: the boss stops on the block's underside: ${r.stats?.volume?.toFixed(6)} ${msg(r, m.f)}`);
  // a cut along the line, Up to a face, from a block
  {
    const part = P.newPart(), sk0 = S.newSketch(); S.addRect(sk0, [-25, -25], [25, 25]);
    const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: sk0 }), base = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 30 });
    const { sk: ls, l } = lineSketch(30), lf = P.addFeature(part, 'sketch', { plane: front, sketch: ls });
    const sk = S.newSketch(); S.addRect(sk, [-5, -5], [5, 5]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: base.id, face: 'end' }, sketch: sk });
    const f = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'upto', upto: plane(10), depth: 1, dir: { kind: 'line', sketch: lf.id, entity: l.id } });
    const rr = run({ part, f });
    ok(rr.results.get(f.id).status === 'ok' && rel(rr.stats.volume, 2500 * 30 - 100 * 20, 1e-9), `a Cut Up to a face: 100 · 20 removed: ${rr.stats?.volume?.toFixed(6)} ${msg(rr, f)}`);
    const rt = run({ part: (() => { f.upto = plane(10, 20); return part; })(), f });
    ok(rt.results.get(f.id).status === 'ok' && rt.stats.volume < 2500 * 30 && rt.stats.volume > 2500 * 30 - 100 * 30, `a Cut Up to a tilted face: ${rt.stats?.volume?.toFixed(6)} ${msg(rt, f)}`);
  }
  // refusals in words
  const refuse = (mm, re, label) => { const x = run(mm); ok(x.results.get(mm.f.id).status === 'error' && re.test(msg(x, mm.f)), `${label}: ${msg(x, mm.f)}`); };
  refuse(make(square, { end: 'upto', upto: { kind: 'fixed', n: [Math.cos(30 * D), -Math.sin(30 * D), 0], o: [80, 0, 0] } }), /parallel/i, 'a line parallel to the target plane');
  refuse(make(square, { end: 'upto', upto: plane(-5) }), /behind/i, 'a target behind the sketch');
  refuse(make(square, { end: 'vertex', vertex: { kind: 'fixed', p: [0, -5, 0] } }), /behind/i, 'a vertex behind the sketch');
  refuse(make(square, { end: 'upto', two: true, upto: plane(25) }), /./, 'two directions');
  {
    const ring = (sk) => S.addCircle(sk, [15, 0], 12);   // a round post through the sketch plane, in the leaning boss's way
    const x = blockAbove(ring, {}, -5, 65), rr = run(x);
    ok(rr.results.get(x.f.id).status === 'error' && /curved|flat/i.test(msg(rr, x.f)), `the next face is curved: ${msg(rr, x.f)}`);
  }
  // the old words stay in the file for the other languages
  ok(JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8'))['model.extrude_dir.end'], 'the old key stays');
}

console.log('== the file');
{
  const plain = make(square, { dir: undefined });
  ok(JSON.parse(P.toJSON(plain.part)).version < P.VERSION && !/"dir"/.test(P.toJSON(plain.part)) && !/"depthSq"/.test(P.toJSON(plain.part)), 'a part with no direction saves as before (no dir, no depthSq, an older version)');
  const m = make(square), s = P.toJSON(m.part), j = JSON.parse(s);
  ok(j.version === 46 && P.VERSION >= 46, `a part that uses a direction says version ${j.version} (this build reads ${P.VERSION})`);
  const back = P.readPart(JSON.parse(s)), fb = back.features.at(-1);
  ok(fb.dir.kind === 'line' && fb.dir.sketch === m.lf.id && !fb.depthSq, 'the direction reads back, depthSq stays off and is not written');
  ok(run({ part: back }).stats.volume === run(m).stats.volume, 'and builds the same solid');
  const d = make(square, { depthSq: true }), dj = JSON.parse(P.toJSON(d.part));
  ok(dj.features.at(-1).depthSq === true && P.readPart(dj).features.at(-1).depthSq === true, 'Depth square to the sketch is written and read back');
  const withAxis = JSON.parse(s); withAxis.features.at(-1).dir = { kind: 'world', axis: 'x' };
  ok(P.readPart(withAxis).features.at(-1).dir.axis === 'x', 'an axis is a direction');
  for (const [label, edit] of [['a made-up kind', (f) => { f.dir = { kind: 'banana' }; }], ['a sketch that is not there', (f) => { f.dir = { kind: 'line', sketch: 'f999', entity: 'l1' }; }], ['depthSq not a switch', (f) => { f.depthSq = 'yes'; }]]) {
    let threw = false;
    try { const x = JSON.parse(s); edit(x.features.at(-1)); P.readPart(x); } catch { threw = true; }
    ok(threw, `reading ${label} is refused`);
  }
  const older = JSON.parse(s); older.version = P.VERSION + 1;
  let newer = false; try { P.readPart(older); } catch { newer = true; }
  ok(newer, 'a file newer than this build is refused (so an older build refuses a version-46 part rather than build it square)');
  // the line's sketch is a dependency: deleting it is not silent
  ok(P.dependsOn(m.f).includes(m.lf.id), 'the feature depends on the sketch that holds its line');
}

console.log('== Exact Solids builds it (0.16)');
{
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  let loaded = 0;
  const KK = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) { loaded++; await e.ready(); } return e; } };
  const c = Math.cos(30 * D), t30 = Math.tan(30 * D);
  const errs = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const exact = async (m, volume, tol, engine, label) => {
    let r;
    try { r = await buildExact(m.part, KK, { checkpoints: false }); } catch (e) { ok(false, `${label}: fell back (${e.why || e.message})`); return null; }
    const got = r.stats?.volume;
    ok(r.results.get(m.f.id).status === 'ok' && rel(got, volume, tol) && r.krn.engine === engine, `${label}: ${got?.toFixed(6)} expected ${volume.toFixed(6)} on ${r.krn.engine} ${errs(r)}`);
    return r;
  };
  const types = (r) => r.faces.map((x) => x.type).sort().join(' ');
  const names = (r, m) => r.faces.map((x) => x.name.replace(m.f.id + '.', '')).sort().join(' ');
  let m = make(square), r = await exact(m, 400 * 40 * c, 1e-12, 'nurbs', 'rectangle boss at 30°');
  if (r) {
    ok(r.faces.length === 6 && r.faces.every((x) => x.type === 'plane'), 'six flat faces: ' + types(r));
    ok(/^end side:\w+ side:\w+ side:\w+ side:\w+ start$/.test(names(r, m)), 'named as the straight extrude names them: ' + names(r, m));
    ok(rel(r.stats.area, 800 + 2 * 20 * 40 * c + 2 * 20 * 40, 1e-12), `area ${r.stats.area.toFixed(6)}: two caps, two leaning parallelograms of height 40 cos 30, two of slant 40`);
    freeBuild(KK, r);
  }
  ok(loaded === 0, 'flat-sided outlines do not load the second engine');
  await exact(make(square, {}, 45), 400 * 40 * Math.cos(45 * D), 1e-12, 'nurbs', 'the line at 45°');
  await exact(make(square, { depthSq: true }), 400 * 40, 1e-12, 'nurbs', 'Depth square to the sketch');
  await exact(make(square, { end: 'mid' }), 400 * 40 * c, 1e-12, 'nurbs', 'Mid-plane');
  await exact(make(square, { two: true, depth2: 10 }), 400 * 50 * c, 1e-12, 'nurbs', 'two directions');
  await exact(make(square, { reverse: true }), 400 * 40 * c, 1e-12, 'nurbs', 'Reverse');
  await exact(make((sk) => { square(sk); S.addRect(sk, [-3, -3], [3, 3]); }), 364 * 40 * c, 1e-12, 'nurbs', 'a square hole in the outline');
  // the angled hole: a round Cut through all along the line
  const hole = (draw) => {
    const part = P.newPart(), sk0 = S.newSketch(); S.addRect(sk0, [-25, -25], [25, 25]);
    const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: sk0 });
    const base = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 30 });
    const { sk: ls, l } = lineSketch(30), lf = P.addFeature(part, 'sketch', { plane: front, sketch: ls });
    const sk = S.newSketch(); draw(sk);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: base.id, face: 'end' }, sketch: sk });
    const f = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, end: 'through', dir: { kind: 'line', sketch: lf.id, entity: l.id } });
    return { part, f };
  };
  await exact(hole((sk) => S.addRect(sk, [-3, -3], [3, 3])), 2500 * 30 - 36 * 30, 1e-12, 'nurbs', 'square Cut through all');
  r = await exact(hole((sk) => S.addCircle(sk, [0, 0], 4)), 2500 * 30 - PI * 16 * 30, 1e-6, 'smlib', 'round Cut through all: an angled hole');
  if (r) freeBuild(KK, r);
  r = await exact(make((sk) => S.addCircle(sk, [0, 0], 8)), PI * 64 * 40 * c, 1e-6, 'smlib', 'a round leaning boss');
  if (r) { ok(r.faces.length === 3 && /^end side:\w+ start$/.test(names(r, make(square))), 'its faces: ' + r.faces.map((x) => x.name).join(' ')); freeBuild(KK, r); }
  await exact(make((sk) => { S.addCircle(sk, [0, 0], 8); S.addCircle(sk, [0, 0], 5); }), PI * 39 * 40 * c, 1e-6, 'smlib', 'a leaning tube (a hole in a round outline)');
  // every face of a round outline carries its own segment's name (two arcs and two lines; two holes in a square)
  const perSeg = (x, mm) => { const ids = mm.part.features.find((g) => g.id === mm.s.id).sketch.entities.filter((e) => ['line', 'arc', 'circle'].includes(e.type)).map((e) => `side:${e.id}`); return names(x, mm) === ['start', 'end', ...ids].sort().join(' '); };
  const slot = make((sk) => { S.addLine(sk, [-6, -4], [6, -4]); S.addArc(sk, [6, 0], [6, -4], [6, 4]); S.addLine(sk, [6, 4], [-6, 4]); S.addArc(sk, [-6, 0], [-6, 4], [-6, -4]); });
  r = await exact(slot, (96 + PI * 16) * 40 * c, 1e-4, 'smlib', 'a leaning slot (lines and arcs)');
  if (r) { ok(perSeg(r, slot), 'one face per segment, each named after it: ' + names(r, slot)); freeBuild(KK, r); }
  const two = make((sk) => { S.addRect(sk, [-20, -10], [20, 10]); S.addCircle(sk, [-10, 0], 4); S.addCircle(sk, [10, 0], 4); });
  r = await exact(two, (800 - 32 * PI) * 40 * c, 1e-4, 'smlib', 'two holes in a square outline');
  if (r) { ok(perSeg(r, two), 'one face per segment: ' + names(r, two)); freeBuild(KK, r); }
  // a round leaning boss that stands clear of the body is a body of its own, as a flat-sided one is
  const apart = make((sk) => S.addCircle(sk, [0, 0], 8));
  const psk = S.newSketch(); S.addRect(psk, [60, 60], [80, 80]);
  const ps = P.addFeature(apart.part, 'sketch', { plane: top, sketch: psk });
  P.addFeature(apart.part, 'extrude', { sketch: ps.id, depth: 5 });
  apart.part.features.unshift(...apart.part.features.splice(-2, 2));
  const ar = await buildExact(apart.part, KK, { checkpoints: false });
  ok(ar.bodies.length === 2 && rel(ar.stats.volume, 2000 + PI * 64 * 40 * c, 1e-6), `a round leaning boss apart from the plate: ${ar.bodies.length} bodies ${errs(ar)}`);
  freeBuild(KK, ar);
  for (const [props, re, label] of [[{ twist: 30 }, /twist/, 'twist'], [{ taper: 3 }, /taper/, 'taper']]) {
    const x = make(square, props), res = await buildExact(x.part, KK, { checkpoints: false });
    ok(res.results.get(x.f.id).status === 'error' && re.test(res.results.get(x.f.id).message), `${label} stays refused: ${res.results.get(x.f.id).message}`);
  }
  // 0.16 MW.1073: Up to a vertex and Up to a face parallel to the sketch are a plain height on the exact kernel; a slanted face and the next face are the mesh kernel's
  const T30 = Math.tan(30 * D);
  r = await exact(make(square, { end: 'vertex', vertex: { kind: 'fixed', p: [0, 40, 0] } }), 400 * 40, 1e-12, 'nurbs', 'Up to a vertex 40 up: exact');
  if (r) { ok(r.faces.length === 6 && r.faces.every((x) => x.type === 'plane'), 'its faces are flat: ' + types(r)); freeBuild(KK, r); }
  await exact(make(square, { end: 'upto', upto: { kind: 'fixed', n: [0, 1, 0], o: [0, 25, 0] } }), 10000, 1e-12, 'nurbs', 'Up to a plane parallel to the sketch: exact');
  await exact(make(square, { end: 'offset', offset: 5, upto: { kind: 'fixed', n: [0, 1, 0], o: [0, 25, 0] } }), 8000, 1e-12, 'nurbs', 'Offset 5 short of it: exact');
  for (const [props, label] of [[{ end: 'upto', upto: { kind: 'fixed', n: [Math.sin(20 * D), Math.cos(20 * D), 0], o: [0, 25, 0] } }, 'Up to a tilted plane'], [{ end: 'next' }, 'Up to the next face']]) {
    const x = make(square, props);
    let why = null; try { await buildExact(x.part, KK, { checkpoints: false }); } catch (e) { why = e.why || e.message; }
    ok(why === 'extrude_to', `${label}: handed to the default kernel in words (${why})`);
  }
  clearCheckpoints(KK);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
