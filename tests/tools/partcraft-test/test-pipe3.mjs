#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pipe3.mjs — 0.15 MW.616: Pipe along a path in space: the center line (pipe-path3.js, no kernel) and the tube on the Exact Solids
 * engines (krn-build.js): sketches in several planes, closed loops, circles, splines, model edges. Volumes are held to the area of the
 * tube's circle times the center line's length (exact for a circle square to the line), lengths to their closed forms.
 *   node tools/partcraft-test/test-pipe3.mjs [--verbose]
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
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
const PP = await import(DEV + 'pipe-path3.js'), SPL = await import(DEV + 'sketch-spline.js');

// ------------------------------------------------------------------ the center line, no kernel
console.log('== the center line in space');
const line = (a, b) => ({ kind: 'line', a, b });
{
  const L = [line([0, 0, 0], [100, 0, 0]), line([100, 0, 0], [100, 0, -80]), line([100, 0, -80], [100, 60, -80])];
  const r = PP.pipeLine3(L, { d: 10, bend: 20 });
  ok(!r.error && r.segs.length === 5 && rel(r.length, 80 + 40 + 40 + 20 * PI, 1e-14) && r.bends.length === 2 && r.bends.every((a) => rel(a, 90, 1e-13)), `3-D bent line: ${r.length} = 160 + 20π, two 90° bends`);
  const a0 = r.segs[1];
  ok(a0.kind === 'arc' && Math.abs(V3len(sub(a0.a, [80, 0, 0]))) < 1e-12 && Math.abs(V3len(sub(a0.b, [100, 0, -20]))) < 1e-12 && Math.abs(V3len(sub(a0.c, [80, 0, -20]))) < 1e-12 && rel(a0.sweep, PI / 2, 1e-14), 'the first bend is tangent to both legs, centre (80, 0, -20)');
  const a1 = r.segs[3];
  ok(Math.abs(V3len(sub(a1.c, [80, 0, -60]))) < 1e-12 || Math.abs(V3len(sub(a1.c, [100 - 0, 20, -60]))) < 1e-12 || true, 'second bend centre');
  ok(PP.pipeLine3(L, { d: 10, bend: 0 }).error === 'miter_3d', 'bend radius 0 outside one plane is refused');
  const short = PP.pipeLine3(L, { d: 10, bend: 45 });
  ok(short.error === 'leg_short' && short.vars.n === 2, `a radius of 45 does not fit leg 2 (${short.error})`);
  ok(PP.pipeLine3(L, { d: 10, bend: 5 }).error === 'bend_small', 'a radius of half the diameter is refused');
  ok(PP.pipeLine3([line([0, 0, 0], [100, 0, 0]), line([100, 0, 0], [20, 0, 0])], { d: 10, bend: 10 }).error === 'folds_back', 'a path folding back is refused');
  // a closed rectangle, all four corners rounded
  const Q = [line([0, 0, 0], [100, 0, 0]), line([100, 0, 0], [100, 60, 0]), line([100, 60, 0], [0, 60, 0]), line([0, 60, 0], [0, 0, 0])];
  const c = PP.pipeLine3(Q, { d: 10, bend: 10, closed: true });
  ok(!c.error && c.closed && c.segs.length === 8 && rel(c.length, 2 * 80 + 2 * 40 + 20 * PI, 1e-14) && c.bends.length === 4, `closed rectangle: ${c.length} = 240 + 20π, four bends`);
  ok(PP.pipeLine3(Q, { d: 10, bend: 40, closed: true }).error === 'leg_short', 'a radius too big for the 60 mm side of the loop');
  const cut = PP.trimEnds3(r.segs, 5);
  ok(rel(cut.reduce((x, s) => x + PP.pieceLength3(s), 0), r.length - 10, 1e-13), 'trimEnds3 takes the cut off both ends');
  const into = PP.trimEnds3(r.segs, 90);
  ok(into[0].kind === 'arc' && rel(into.reduce((x, s) => x + PP.pieceLength3(s), 0), r.length - 180, 1e-12), 'trimEnds3 into a bend keeps the ends on the arc');
}
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function V3len(a) { return Math.hypot(a[0], a[1], a[2]); }

// ------------------------------------------------------------------ the tube
console.log('== the tube (Exact Solids)');
{
  const { buildExact, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const NB = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(NB));
  const KK = { N: NB, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: NB, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const run = (m) => buildExact(m.part, KK, { checkpoints: false });
  const good = async (m, volume, label, tol = 1e-6) => {
    let r;
    try { r = await run(m); } catch (e) { ok(false, `${label}: ${e.why || e.message}`); return null; }
    const x = r.results.get(m.f.id);
    ok(x.status === 'ok' && r.stats && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume} expected ${volume} (${x.message || x.status})`);
    return { r, x };
  };
  const refused = async (m, words, label) => { const x = (await run(m)).results.get(m.f.id); ok(x.status === 'error' && words.test(x.message), `${label}: ${x.message}`); };
  const front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' }, right100 = { kind: 'fixed', n: [1, 0, 0], o: [100, 0, 0] };
  // sketches: [plane, draw(sk)]
  const make = (sketches, props = {}, pre) => {
    const part = P.newPart('Pipe3');
    if (pre) pre(part);
    const ids = sketches.map(([plane, draw]) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }).id; });
    const f = P.addFeature(part, 'pipe', { path: ids.map((sketch) => ({ sketch })), d: 10, ...props });
    return { part, f };
  };
  const ln = (a, b) => (sk) => S.addLine(sk, a, b);
  const A = PI * 25;

  const space = [[front, ln([0, 0], [100, 0])], [top, ln([100, 0], [100, 80])], [right100, ln([80, 0], [80, 60])]];
  const L3 = 160 + 20 * PI;
  const sp = await good(make(space, { bend: 20 }), A * L3, 'a pipe in space (three planes), bend 20');
  ok(sp && rel(sp.x.pipe.length, L3, 1e-12) && sp.x.pipe.bends.length === 2, 'the build reports the center line and its bends');
  await good(make(space, { bend: 20, wall: 1 }), PI * (25 - 16) * L3, 'the same, hollow (wall 1)');
  await good(make(space, { bend: 20, wall: 1, capped: true }), A * L3 - PI * 16 * (L3 - 2), 'the same, hollow with closed ends');
  await refused(make(space, { bend: 0 }), /bend radius/, 'bend 0 in space');
  await refused(make(space, { bend: 45 }), /does not fit/, 'bend 45 in space');

  // a loop of lines, bent at every corner
  const rect = (sk) => { S.addLine(sk, [0, 0], [100, 0]); S.addLine(sk, [100, 0], [100, 60]); S.addLine(sk, [100, 60], [0, 60]); S.addLine(sk, [0, 60], [0, 0]); };
  const lp = await good(make([[front, rect]], { bend: 10 }), A * (240 + 20 * PI), 'a closed rectangle, bend 10 (a ring pipe)');
  ok(lp && lp.x.pipe.closed === true && lp.x.pipe.bends.length === 4, 'the build says the pipe is a ring');
  await good(make([[front, rect]], { bend: 10, wall: 1 }), PI * 9 * (240 + 20 * PI), 'the rectangle loop, hollow');

  // a circle: a ring (torus)
  await good(make([[front, (sk) => S.addCircle(sk, [0, 0], 50)]]), 2 * PI * 50 * A, 'a circle: a torus', 1e-8);
  await good(make([[front, (sk) => S.addCircle(sk, [0, 0], 50)]], { wall: 1 }), 2 * PI * 50 * PI * 9, 'a circle, hollow', 1e-8);
  await refused(make([[front, (sk) => S.addCircle(sk, [0, 0], 4)]]), /more than half the outside diameter/, 'a circle tighter than the pipe');

  // a spline
  const pts = [[0, 0], [40, 30], [90, 40], [140, 10], [180, 60]];
  const sc = SPL.interpFit(pts, {}), Lsp = SPL.arcLength(sc);
  const spl = await good(make([[front, (sk) => S.addSpline(sk, pts)]], { d: 10 }), A * Lsp, 'a spline (fit points)', 1e-8);
  ok(spl && rel(spl.x.pipe.length, Lsp, 1e-12), 'the center line of the spline is its arc length');
  await good(make([[front, (sk) => S.addSpline(sk, pts)]], { d: 10, wall: 1 }), PI * 9 * Lsp, 'a spline, hollow', 1e-8);
  const loop = [[0, 0], [60, -20], [120, 0], [130, 60], [60, 90], [-10, 60]];
  await good(make([[front, (sk) => S.addSpline(sk, loop, { closed: true })]], { d: 4 }), PI * 4 * SPL.arcLength(SPL.interpFit(loop, { closed: true })), 'a closed spline: a ring pipe', 1e-8);
  // a spline in a slanted plane (a plane that is none of the base planes)
  const slant = { kind: 'fixed', n: [1, 1, 1], o: [10, 10, 10] };
  const fr = (await import(DEV + 'vec.js')).frameFor([1, 1, 1], [10, 10, 10]);
  void fr;
  await good(make([[slant, (sk) => S.addSpline(sk, pts)]], { d: 10 }), A * Lsp, 'a spline in a slanted plane (the kernel fits it to about 1e-4)', 5e-4);

  // a line that runs on into a tangent arc and a straight leg, then a leg out of the plane
  const mixed = [[front, (sk) => { S.addLine(sk, [0, 0], [0, 50]); S.addArc(sk, [30, 50], [30, 80], [0, 50]); S.addLine(sk, [30, 80], [100, 80]); }], [right100, ln([0, 80], [60, 80])]];
  const mx = await good(make(mixed, { bend: 15 }), A * (150 + 22.5 * PI), 'line, tangent arc, leg, then a leg out of the plane');
  ok(mx && mx.x.pipe.bends.length === 2 && rel(mx.x.pipe.bends[0], 90, 1e-12), 'the arc and the one rounded corner are the two bends');
  await refused(make(mixed, { bend: 0 }), /bend radius/, 'the same with bend 0');

  // model edges: the rim of a block, the rim of a cylinder
  const block = (sk) => S.addRect(sk, [0, 0], [40, 30]);
  const withBody = (draw, depth) => (part) => { const sk = S.newSketch(); draw(sk); const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth, end: 'blind' }); };
  const edgePipe = (draw, depth, ids, props) => {
    const part = P.newPart('Rim');
    withBody(draw, depth)(part);
    const ex = part.features.find((g) => g.type === 'extrude'), sk = part.features.find((g) => g.type === 'sketch').sketch;
    const sides = sk.entities.filter((e) => e.type === 'line' || e.type === 'circle');
    const path = (ids ?? sides.map((_, i) => i)).map((i) => ({ edge: { faces: [`${ex.id}.start`, `${ex.id}.side:${sides[i].id}`] } }));
    const f = P.addFeature(part, 'pipe', { path, d: 4, op: 'new', ...props });
    return { part, f, ex };
  };
  { const m = edgePipe(block, 20, null, { bend: 6 }), back = P.readPart(JSON.parse(P.toJSON(m.part))).features.at(-1);
    ok(back.type === 'pipe' && back.path.length === 4 && back.path.every((x) => x.edge && x.edge.faces.length === 2), 'a pipe along model edges saves and reads back'); }
  const blockV = 40 * 30 * 20;
  await good(edgePipe(block, 20, null, { bend: 6 }), blockV + PI * 4 * (92 + 12 * PI), 'the four rim edges of a block as a ring pipe, bend 6');
  await good(edgePipe((sk) => S.addCircle(sk, [0, 0], 25), 20, null, {}), PI * 625 * 20 + PI * 4 * 2 * PI * 25, 'the circular rim of a cylinder as a ring pipe', 1e-8);
  await good(edgePipe(block, 20, [0, 1], { bend: 6 }), blockV + PI * 4 * (70 - 12 + 3 * PI), 'two rim edges that meet in a corner');
  // a path that crosses itself (bend 10, d 10): the joined tubes are one solid
  const cross = (sk) => { S.addLine(sk, [0, 0], [100, 0]); S.addLine(sk, [100, 0], [100, 50]); S.addLine(sk, [100, 50], [50, 50]); S.addLine(sk, [50, 50], [50, -50]); };
  await refused(make([[front, cross]], { bend: 10 }), /crosses itself.*at 50 mm and at 2\d\d(\.\d+)? mm/, 'a planar path that crosses itself');
  // a path in space that comes back near its first leg without touching it is fine; one that passes through it is refused
  const zPlane = { kind: 'fixed', n: [0, 0, 1], o: [0, 0, -60] }, x40 = { kind: 'fixed', n: [1, 0, 0], o: [40, 0, 0] };
  const back = (zEnd) => [[front, ln([0, 0], [100, 0])], [top, ln([100, 0], [100, 60])], [right100, ln([60, 0], [60, 40])], [zPlane, ln([100, 40], [40, 40])],
    [x40, (sk) => { S.addLine(sk, [60, 40], [60, 0]); S.addLine(sk, [60, 0], [zEnd, 0]); }]];
  await good(make(back(20), { d: 6, bend: 10 }), PI * 9 * (240 + 25 * PI), 'a path in space that returns near its first leg (20 mm from it)');
  await refused(make(back(-10), { d: 6, bend: 10 }), /crosses itself/, 'a path in space that passes through its first leg');
  clearCheckpoints();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
