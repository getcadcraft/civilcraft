#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sweep-paths.mjs — 0.16 MW.943: Sweep along splines, closed paths and paths in space (sweep-frames.js, krn-build.js
 * sweepAlong) on the Exact Solids engines. Volumes are held to Pappus: the profile's area times the length its centre travels.
 *   node tools/partcraft-test/test-sweep-paths.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI, VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), SF = await import(DEV + 'sweep-frames.js'), CRV = await import(DEV + 'nurbs/curve.js'), V = await import(DEV + 'vec.js');

console.log('== frames, no kernel');
{
  const helix = { kind: 'param', lo: 0, hi: 4 * PI, d: (u) => [[30 * Math.cos(u), 30 * Math.sin(u), 4 * u], [-30 * Math.sin(u), 30 * Math.cos(u), 4]] };
  ok(rel(SF.walker(helix).len, 4 * PI * Math.hypot(30, 4), 1e-9), 'the length of a spiral');
  const up = SF.sweepFrames([helix], { mode: 'up', up: [0, 0, 1] });
  ok(up.runs[0].pieces[0].stations.every((s) => Math.abs(s.u[2]) < 1e-12 && Math.abs(V.dot(s.u, s.t)) < 1e-9), 'Fixed up: the sideways axis stays level');
  const axis = Array.from({ length: 2 }, (_, i) => [0, 0, -100 + 300 * i]);
  const g = SF.sweepFrames([helix], { mode: 'guide', guide: axis });
  ok(g.runs[0].pieces[0].stations.every((s) => V.dot(s.u, V.norm([-s.p[0], -s.p[1], 0])) > 0.99), 'Guide: the profile leans toward the guide all the way');
  const loop = { kind: 'param', lo: 0, hi: 2 * PI, d: (u) => [[50 * Math.cos(u), 50 * Math.sin(u), 10 * Math.sin(2 * u)], [-50 * Math.sin(u), 50 * Math.cos(u), 20 * Math.cos(2 * u)]] };
  const c = SF.sweepFrames([loop], { closed: true }), st = c.runs.flatMap((r) => r.pieces).flatMap((p) => p.stations);
  ok(V.len(V.sub(st[0].u, st[st.length - 1].u)) < 1e-9, 'a closed loop in space: the frame meets itself (no seam)');
  const q = SF.asNurbs({ kind: 'circle', c: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], r: 5 });
  ok(q.cps.length === 9 && q.knots.length === 12, 'a circle as a rational curve');
}

const { buildExact } = await import(DEV + 'krn-build.js');
const NB = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(NB));
const KK = { N: NB, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: NB, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };

const front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' }, right = { kind: 'base', name: 'right' };
/** profile: [plane, draw]; paths: [[plane, draw]] or a { curve } */
const make = (profile, paths, props = {}, curve = null) => {
  const part = P.newPart('Sweeps');
  const add = ([plane, draw]) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }).id; };
  const pf = add(profile), ids = paths.map(add);
  const guide = props.guide ? [{ sketch: add(props.guide) }] : null;
  if (curve) part.studies = { nurbs: { format: 'cadcraft-nurbs', version: 1, items: [{ id: 'c1', kind: 'curve', curve }] } };
  const f = P.addFeature(part, 'sweep', { sketch: pf, path: [...ids.map((sketch) => ({ sketch })), ...(curve ? [{ curve: 'c1' }] : [])], ...props, guide });
  return { part, f };
};
const run = async (m) => { const r = await buildExact(m.part, KK, { checkpoints: false }); return { r, x: r.results.get(m.f.id) }; };
const good = async (label, m, volume, tol = 1e-6) => {
  const t0 = Date.now();
  try {
    const { r, x } = await run(m);
    ok(x.status === 'ok' && r.stats && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume} expected ${volume} (${x.message || x.status})`);
    if (VERBOSE) console.log(`       ${Date.now() - t0} ms, bodies ${r.bodies?.length}`);
    return { r, x };
  } catch (e) { ok(false, `${label}: ${e.why || e.stack}`); return null; }
};
const refused = async (label, m, words) => { try { const { x } = await run(m); ok(x.status === 'error' && words.test(x.message), `${label}: ${x.message || x.status}`); return x; } catch (e) { ok(false, `${label}: ${e.why || e.stack}`); return null; } };

console.log('== along the path (Exact Solids)');
const circle = (c, r) => (sk) => S.addCircle(sk, c, r);
const rect = (a, b) => (sk) => S.addRect(sk, a, b);
const A = 25 * PI;

// planar, as before
await good('an earlier sweep (lines in one plane)', make([right, circle([0, 0], 5)], [[front, (sk) => S.addLine(sk, [0, 0], [100, 0])]]), A * 100);

// closed rounded rectangle in the XY plane (top), profile on the right plane crossing it mid-edge
const rounded = (sk) => {
  const R = 20, W = 100, H = 60;
  S.addLine(sk, [-W + R, -H], [W - R, -H]); S.addArc(sk, [W - R, -H + R], [W - R, -H], [W, -H + R]);
  S.addLine(sk, [W, -H + R], [W, H - R]); S.addArc(sk, [W - R, H - R], [W, H - R], [W - R, H]);
  S.addLine(sk, [W - R, H], [-W + R, H]); S.addArc(sk, [-W + R, H - R], [-W + R, H], [-W, H - R]);
  S.addLine(sk, [-W, H - R], [-W, -H + R]); S.addArc(sk, [-W + R, -H + R], [-W, -H + R], [-W + R, -H]);
};
const ring = 2 * 160 + 2 * 80 + 40 * PI;
// the right plane is x = 0: it crosses the two long sides; the circle sits round (0, ±60, 0)
await good('closed rounded rectangle, one ring', make([right, circle([60, 0], 5)], [[top, rounded]]), A * ring);
await good('closed rounded rectangle, a tube (two circles)', make([right, (sk) => { S.addCircle(sk, [60, 0], 5); S.addCircle(sk, [60, 0], 3); }], [[top, rounded]]), 16 * PI * ring);
await good('closed circle path', make([right, circle([50, 0], 5)], [[top, circle([0, 0], 50)]]), A * 100 * PI);

// sharp corners, mitered
const square = (sk) => { S.addLine(sk, [-60, -60], [60, -60]); S.addLine(sk, [60, -60], [60, 60]); S.addLine(sk, [60, 60], [-60, 60]); S.addLine(sk, [-60, 60], [-60, -60]); };
await good('closed sharp square (mitered)', make([right, rect([55, -5], [65, 5])], [[top, square]]), 100 * 480);
await good('closed sharp square, circle', make([right, circle([60, 0], 5)], [[top, square]]), A * 480);
// lines in three planes, sharp
const space = [[front, (sk) => S.addLine(sk, [0, 0], [100, 0])], [top, (sk) => S.addLine(sk, [100, 0], [100, 80])]];
await good('two legs in space, mitered', make([right, circle([0, 0], 5)], space), A * 180);
const tw = await good('mitered legs with twist and end scale', make([right, rect([-4, -3], [4, 3])], space, { twist: 90, scale: 1.5 }), 48 * 180 * (1 + 0.5 + 0.25 / 3), 0.02);

// a spline in a sketch, and a 3D spline from Surfaces
{
  // a fit spline that starts at a slant: the profile is carried as drawn, so the area across the path is A·cos of the slant
  const SP = await import(DEV + 'sketch-spline.js'), pts = [[0, 0], [40, 0], [80, 25], [120, 25]];
  const s = S.newSketch(); S.addSpline(s, pts);
  const bs = S.curveBS(s, s.entities.find((e) => e.type === 'spline')), d = SP.derivsAt(bs, 0, 1)[1];
  await good('a sketched spline', make([right, circle([0, 0], 3)], [[front, (sk) => S.addSpline(sk, pts)]]), 9 * PI * SP.arcLength(bs) * d[0] / Math.hypot(d[0], d[1]), 2e-3);
}
const c3 = { deg: 3, knots: [0, 0, 0, 0, 1, 2, 2, 2, 2], cvs: [[0, 0, 0], [40, 0, 0], [70, 40, 10], [90, 60, 50], [110, 60, 90]] };
const L3 = CRV.arcLength(CRV.cleanCurve(c3));
await good('a 3D spline: a smooth tube', make([right, circle([0, 0], 5)], [], {}, c3), A * L3, 1e-3);

// orientations
const flat = rect([-6, -2], [6, 2]);
await good('Fixed up on a 3D spline', make([right, flat], [], { orient: 'binormal', binormal: { kind: 'world', axis: 'z' } }, c3), 48 * L3, 0.02);
await good('Guide on a straight line', make([right, flat], [[front, (sk) => S.addLine(sk, [0, 0], [100, 0])]], { orient: 'guide', guide: [front, (sk) => S.addLine(sk, [0, 20], [100, 60])] }), 4800, 1e-6);
await good('Fixed (parallel) along a bent path', make([right, flat], [[front, (sk) => { S.addLine(sk, [0, 0], [60, 0]); S.addArc(sk, [60, 40], [60, 0], [95, 20.635083268962915]); }]], { orient: 'fixed' }), 48 * 60 + 48 * 35, 0.02);

// a rising spiral (a Helix feature)
for (const [label, props] of [['Fixed up', { orient: 'binormal', binormal: { kind: 'world', axis: 'z' } }], ['a guide up the axis', { orient: 'guide' }]]) {
  const part = P.newPart('Spiral');
  const add = (plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }).id; };
  const hx = P.addFeature(part, 'helix', { radius: 30, pitch: 20, turns: 2, by: 'turns' });
  const pf = add(top, rect([24, -2], [36, 2]));
  const guide = props.orient === 'guide' ? [{ sketch: add(top, (sk) => S.addLine(sk, [0, -100], [0, 100])) }] : null;
  const f = P.addFeature(part, 'sweep', { sketch: pf, path: [], helix: hx.id, ...props, guide });
  const { r, x } = await run({ part, f });
  ok(x.status === 'ok' && r.stats && r.stats.volume > 0.9 * 48 * 2 * PI * 30 * 2 && r.stats.volume < 1.1 * 48 * 2 * PI * 30 * 2, `${label} on a Helix: ${r.stats?.volume} (${x.message || x.status})`);
}

// the file keeps a Surfaces curve in the path and says it is newer
{
  const m = make([right, circle([0, 0], 5)], [], {}, c3);
  m.part.studies.nurbs.items[0].curve = CRV.cleanCurve(c3);
  const DF = await import(DEV + 'design-features.js');
  ok(DF.usesSweepCurve(m.part) && P.fileVersion(m.part) === 133, `file version ${P.fileVersion(m.part)}`);
}

// self hits
const x = await refused('a tight bend is named with its place', make([right, circle([0, 0], 8)], [[top, (sk) => { S.addLine(sk, [0, 0], [50, 0]); S.addArc(sk, [50, 5], [50, 0], [55, 5]); S.addLine(sk, [55, 5], [55, 60]); }]]), /runs into itself.*mm along the path at/);
ok(x?.at && x.at.r > 0, 'and a ring marks the place');
await refused('a tight corner', make([right, circle([0, 0], 8)], [[top, (sk) => { S.addLine(sk, [0, 0], [50, 0]); S.addLine(sk, [50, 0], [50, 3]); S.addLine(sk, [50, 3], [0, 3]); }]]), /runs into itself|run into each other/);
await refused('a closed path takes no end scale', make([right, circle([50, 0], 5)], [[top, circle([0, 0], 50)]], { scale: 2 }), /closed path takes no End scale/);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
