#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-extrude-taper-thin.mjs — 0.14 MW.168: taper on the default (mesh) kernel and Thin wall on Extrude and Revolve, on the mesh
 * kernel and on Exact Solids' engine (krn-build.js). Volumes are checked against arithmetic worked out beside each check; every
 * mesh is checked closed with print3d.js printCheck.
 *   node tools/partcraft-test/test-extrude-taper-thin.mjs [--verbose]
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
const TR = await import(DEV + 'thin-region.js'), PR = await import(DEV + 'print3d.js');
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' };
const make = (draw, props = {}, plane = front) => {
  const part = P.newPart(), sk = S.newSketch();
  draw(sk);
  const s = P.addFeature(part, 'sketch', { plane, sketch: sk });
  const f = P.addFeature(part, props.angle ? 'revolve' : 'extrude', { sketch: s.id, depth: 20, ...props });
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
  ok(r.results.get(m.f.id).status === 'ok' && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume?.toFixed(6)} expected ${volume.toFixed(6)} ${msg(r, m.f)}`);
  if (r.mesh) closed(r, label);
  return r;
};
const rect = (sk) => S.addRect(sk, [0, 0], [40, 30]);
/** The prismatoid rule, exact for a rectangle tapered all round: h/6 · (A0 + 4·Amid + A1). */
const frustum = (a, b, h, deg) => { const d = h * Math.tan(deg * PI / 180); return h / 6 * (a * b + 4 * (a - d) * (b - d) + (a - 2 * d) * (b - 2 * d)); };
const NGON = 32 * Math.sin(2 * PI / 64);   // the area of the 64-gon of radius 1

console.log('== taper on the mesh kernel');
{
  const m = make(rect, { taper: 5 });
  const r = good(m, frustum(40, 30, 20, 5), 1e-9, 'rectangle 40 × 30, 20 deep, taper 5');
  const zs = [], pos = r.mesh.positions;
  let w = [Infinity, -Infinity], h = [Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 2] - 20) < 1e-4) { w = [Math.min(w[0], pos[i]), Math.max(w[1], pos[i])]; h = [Math.min(h[0], pos[i + 1]), Math.max(h[1], pos[i + 1])]; zs.push(i); }
  const d = 40 * Math.tan(5 * PI / 180);
  ok(zs.length && Math.abs((w[1] - w[0]) - (40 - d)) < 1e-4 && Math.abs((h[1] - h[0]) - (30 - d)) < 1e-4, `the top measures ${(w[1] - w[0]).toFixed(4)} × ${(h[1] - h[0]).toFixed(4)} (40 − 2·20·tan 5° = ${(40 - d).toFixed(4)})`);
  m.f.taper = -5; good(m, frustum(40, 30, 20, -5), 1e-9, 'taper −5: the top is larger');
  m.f.taper = 5; m.f.reverse = true; good(m, frustum(40, 30, 20, 5), 1e-9, 'taper 5 reversed');
  m.f.reverse = false; m.f.taper = 60;
  let rr = run(m);
  ok(rr.results.get(m.f.id).status === 'error' && /taper is too large/.test(msg(rr, m.f)), 'taper 60 at 20 deep is refused: ' + msg(rr, m.f));
  // 0.14 MW.341: Mid-plane and a second direction go with a taper: two tapered halves from the sketch plane
  m.f.taper = 5; m.f.two = false; m.f.end = 'mid'; m.f.depth = 20;
  const rm = good(m, 2 * frustum(40, 30, 10, 5), 1e-9, 'mid-plane 20, taper 5: two frustums of 10');
  { const pos = rm.mesh.positions; let lo = Infinity, hi = -Infinity, w0 = [Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) { if (Math.abs(Math.abs(pos[i + 2]) - 10) < 1e-4) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); } if (Math.abs(pos[i + 2]) < 1e-4) { w0[0] = Math.min(w0[0], pos[i]); w0[1] = Math.max(w0[1], pos[i]); } }
    const e = 40 - 2 * 10 * Math.tan(5 * PI / 180);
    ok(Math.abs((hi - lo) - e) < 1e-4 && Math.abs((w0[1] - w0[0]) - 40) < 1e-4, `mid-plane: ${(hi - lo).toFixed(4)} wide at each end (${e.toFixed(4)}), ${(w0[1] - w0[0]).toFixed(4)} at the sketch plane`); }
  m.f.reverse = true; good(m, 2 * frustum(40, 30, 10, 5), 1e-9, 'mid-plane taper, reversed'); m.f.reverse = false;
  m.f.taper = -5; good(m, 2 * frustum(40, 30, 10, -5), 1e-9, 'mid-plane taper −5: wider at the ends'); m.f.taper = 5;
  m.f.end = 'blind'; m.f.depth = 10; m.f.two = true; m.f.depth2 = 20;
  good(m, frustum(40, 30, 10, 5) + frustum(40, 30, 20, 5), 1e-9, 'second direction 20, taper 2 = the first taper');
  m.f.taper2 = 10; good(m, frustum(40, 30, 10, 5) + frustum(40, 30, 20, 10), 1e-9, 'second direction 20 with Taper 2 of 10°');
  m.f.reverse = true; good(m, frustum(40, 30, 10, 5) + frustum(40, 30, 20, 10), 1e-9, 'two angles, reversed'); m.f.reverse = false;
  m.f.taper = 0; good(m, 40 * 30 * 10 + frustum(40, 30, 20, 10), 1e-9, 'no taper on the first side, 10° on the second');
  m.f.taper = 60; m.f.taper2 = 5; m.f.depth = 60; m.f.depth2 = 5;
  { const rr2 = run(m); ok(rr2.results.get(m.f.id).status === 'error' && /taper is too large/.test(msg(rr2, m.f)), 'taper 60 at depth 60 on one side is refused: ' + msg(rr2, m.f)); }
  m.f.end = 'mid'; m.f.two = false; m.f.depth = 60; m.f.taper = 60; delete m.f.taper2;
  { const rr3 = run(m); ok(rr3.results.get(m.f.id).status === 'error' && /taper is too large/.test(msg(rr3, m.f)), 'mid-plane taper 60 at depth 60 is refused (each half 30): ' + msg(rr3, m.f)); }
  // a twist goes with a mid-plane taper: the two halves lean in, the turn does not change the volume of the pair much
  { const t2 = make(rect, { end: 'mid', depth: 20, taper: 5, twist: 30 }); const rt = run(t2);
    ok(rt.results.get(t2.f.id).status === 'ok' && rel(rt.stats.volume, 2 * frustum(40, 30, 10, 5), 0.02), `twist 30 with a mid-plane taper: ${rt.stats.volume?.toFixed(3)} ${msg(rt, t2.f)}`); if (rt.mesh) closed(rt, 'twist + mid-plane taper'); }
  // file round trip: Taper 2 and mid + taper are kept; an old one-way taper is the same as before
  { m.f.end = 'blind'; m.f.two = true; m.f.depth = 10; m.f.depth2 = 20; m.f.taper = 5; m.f.taper2 = 10;
    const back = P.readPart(P.toJSON(m.part));
    const g = back.features.find((x) => x.id === m.f.id);
    ok(g && g.taper2 === 10 && g.taper === 5 && g.two === true, 'Taper 2 survives a save and reload');
    const old = make(rect, { taper: 5 }); const og = P.readPart(P.toJSON(old.part));
    ok(!('taper2' in og.features.find((x) => x.id === old.f.id)), 'a one-way taper writes no Taper 2'); }
}
{
  // a pocket cut into a block: the block less the frustum
  const part = P.newPart();
  const a = S.newSketch(); S.addRect(a, [-10, -10], [50, 40]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const b = S.newSketch(); rect(b);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
  const f = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, taper: 5 });
  good({ part, f }, 60 * 50 * 20 - frustum(40, 30, 10, 5), 1e-9, 'a tapered pocket 10 deep');
  const cand = K.regenerate(part, M);
  ok(cand.candidates.get(f.id).map((c) => c.ref.face).join() === 'start,end', 'a tapered feature offers its two ends to sketch on, no leaning side');
  // 0.14 MW.341: the same pocket as a mid-plane cut: the sketch sits on the block's top (z = 20), so half the cut is in the air
  f.end = 'mid'; f.depth = 20; f.taper = 5; good({ part, f }, 60 * 50 * 20 - frustum(40, 30, 10, 5), 1e-9, 'a mid-plane tapered cut: the half below the face');
  f.end = 'blind'; f.two = true; f.depth = 10; f.depth2 = 5; f.taper2 = 10; good({ part, f }, 60 * 50 * 20 - frustum(40, 30, 10, 5), 1e-9, 'a cut with a second direction (it points up, out of the block)');
  delete f.two; delete f.depth2; delete f.taper2; f.depth = 10;
  f.end = 'through'; f.taper = 3; good({ part, f }, 60 * 50 * 20 - frustum(40, 30, 20, 3) , 1e-9, 'a tapered cut through all');
}
{
  // a hole in the profile leans the other way: outer 40 × 30 less a Ø10 circle that grows
  const m = make((sk) => { rect(sk); S.addCircle(sk, [20, 15], 5); }, { taper: 5 });
  const d = 20 * Math.tan(5 * PI / 180), cone = NGON * 20 / 3 * (25 + (5 + d) ** 2 + 5 * (5 + d));
  good(m, frustum(40, 30, 20, 5) - cone, 1e-9, 'a hole grows as the outline shrinks');
  const c = make((sk) => S.addCircle(sk, [0, 0], 10), { taper: 10 });
  const r1 = 10 - 20 * Math.tan(10 * PI / 180);
  const r = good(c, NGON * 20 / 3 * (100 + r1 * r1 + 10 * r1), 1e-9, 'a tapered circle (cone)');
  ok(r.faces.some((x) => x.type === 'cone'), 'its side is named as a cone');
}
{
  // a slot: lines and arcs that meet tangent: the section at w is the slot with radius 5 − w·tan
  const slot = (sk) => { S.addLine(sk, [0, -5], [20, -5]); S.addArc(sk, [20, 0], [20, -5], [20, 5]); S.addLine(sk, [20, 5], [0, 5]); S.addArc(sk, [0, 0], [0, 5], [0, -5]); };
  const tn = Math.tan(5 * PI / 180), half = 32 * Math.sin(PI / 32 / 1);
  const A = (r) => 20 * 2 * r + (64 / 2) * Math.sin(2 * PI / 64) * r * r;
  good(make(slot, { taper: 5, depth: 10 }), 10 / 6 * (A(5) + 4 * A(5 - 5 * tn) + A(5 - 10 * tn)), 1e-9, 'a tapered slot (tangent arcs)');
  void half;
  // a D shape: the arc meets the line at a sharp corner, made in slices
  const D = (sk) => { S.addLine(sk, [0, 5], [0, -5]); S.addArc(sk, [-3, 0], [0, -5], [0, 5]); };
  const r = run(make(D, { taper: 5, depth: 10 }));
  ok(r.stats.volume > 0, 'a sharp line-to-arc corner tapers: ' + r.stats.volume.toFixed(4));
  closed(r, 'sharp arc corner');
  // a narrow neck may not fold through itself
  const neck = (sk) => { const q = [[0, 0], [20, 0], [20, 9], [30, 9], [30, 0], [50, 0], [50, 20], [30, 20], [30, 11], [20, 11], [20, 20], [0, 20]]; q.forEach((p, i) => S.addLine(sk, p, q[(i + 1) % q.length])); };
  const n = make(neck, { taper: 10, depth: 10 });
  ok(/taper is too large/.test(msg(run(n), n.f)), 'a neck 2 wide drawn in by 1.8 each side is refused');
}
{
  // up to a slanted face and a vertex
  const m = make(rect, { taper: 5, end: 'vertex', vertex: { kind: 'fixed', p: [0, 0, 20] } });
  good(m, frustum(40, 30, 20, 5), 1e-9, 'taper up to a vertex');
  m.f.end = 'upto'; m.f.upto = { kind: 'fixed', o: [0, 0, 20], n: [0, 0.2, 1] };
  const r = run(m);
  ok(r.results.get(m.f.id).status === 'ok', 'taper up to a slanted face ' + msg(r, m.f));
  if (r.mesh) closed(r, 'slanted end');
  m.f.taper = -5; const r2 = run(m);
  ok(r2.results.get(m.f.id).status === 'ok', 'negative taper up to a slanted face ' + msg(r2, m.f));
  if (r2.mesh) closed(r2, 'slanted end, outward');
  const sp = make((sk) => S.addSpline(sk, [[0, 0], [10, 2], [12, 12], [1, 9]], { closed: true }), { taper: 3, depth: 5 });
  const r3 = run(sp);
  ok(r3.results.get(sp.f.id).status === 'ok', 'a closed spline tapers ' + msg(r3, sp.f));
  if (r3.mesh) closed(r3, 'spline taper');
}

console.log('== thinRegion');
const loopsOf = (w) => { const p = S.profile(w.sketch); return p.error ? p.error : p.loops.length; };
{
  const c = S.newSketch(); rect(c);
  for (const side of ['in', 'out', 'mid']) {
    const w = TR.thinSketch(c, { t: 2, side });
    ok(!w.error && loopsOf(w) === 2, `closed loop, ${side}: two loops ${w.error || ''}`);
    const a = S.profile(w.sketch).loops.map((l) => Math.abs(S.loopArea(l))).sort((x, y) => y - x);
    const want = { in: 1200 - 36 * 26, out: 44 * 34 - 1200, mid: 42 * 32 - 38 * 28 }[side];
    ok(rel(a[0] - a[1], want), `closed loop, ${side}: wall area ${a[0] - a[1]} = ${want}`);
  }
  const o = S.newSketch(); S.addLine(o, [0, 0], [30, 0]); S.addLine(o, [30, 0], [30, 20]);
  const w = TR.thinSketch(o, { t: 3, side: 'mid' });
  ok(!w.error && loopsOf(w) === 1 && rel(Math.abs(S.loopArea(S.profile(w.sketch).loops[0])), 150), 'open L, both sides: one loop, area 50 × 3 = 150');
  const wi = TR.thinSketch(o, { t: 3, side: 'in' });
  ok(rel(Math.abs(S.loopArea(S.profile(wi.sketch).loops[0])), 141), 'open L, inside the corner: 30·3 + 17·3 = 141');
  const h = S.newSketch(); rect(h); S.addCircle(h, [20, 15], 5);
  const wh = TR.thinSketch(h, { t: 2, side: 'in' });
  ok(!wh.error && loopsOf(wh) === 4, 'a loop with a hole: each gets its own wall (4 loops)');
  ok(/too thick/.test(TR.thinSketch(h, { t: 6, side: 'in' }).error || ''), 'thicker than the circle: refused');
  ok(/run into/.test(TR.thinSketch(h, { t: 11, side: 'out' }).error || ''), 'walls that meet: refused');
  const b = S.newSketch(); S.addLine(b, [0, 0], [10, 0]); S.addLine(b, [10, 0], [20, 0]); S.addLine(b, [10, 0], [10, 10]);
  ok(!!TR.thinSketch(b, { t: 1, side: 'in' }).error, 'branching lines: refused');
}

console.log('== thin wall on the mesh kernel');
const circle = (sk) => S.addCircle(sk, [0, 0], 10);
const L = (sk) => { S.addLine(sk, [0, 0], [30, 0]); S.addLine(sk, [30, 0], [30, 20]); };
const bowl = (sk) => { S.addLine(sk, [0, -25], [0, 10], { construction: true }); S.addArc(sk, [0, 0], [0, -20], [20, 0]); };
{
  const tube = NGON * (100 - 64) * 30;
  good(make(circle, { depth: 30, thin: { t: 2, side: 'in' } }), tube, 1e-9, 'a tube Ø20 × 30, wall 2');
  ok(rel(tube, PI * 36 * 30, 2e-3), `the tube is within the mesh tolerance of 3392.9 (${tube.toFixed(2)})`);
  const m = make(L, { depth: 10, thin: { t: 3, side: 'mid' } });
  good(m, 1500, 1e-9, 'an open L, wall 3 both sides, 10 deep');
  delete m.f.thin; ok(/open/i.test(msg(run(m), m.f)), 'with Thin wall off the open L says what it said before');
  good(make(rect, { thin: { t: 2, side: 'out' } }), (44 * 34 - 1200) * 20, 1e-9, 'a frame outside the rectangle');
  const tp = make(rect, { thin: { t: 4, side: 'in' }, taper: 3 });
  const d = 20 * Math.tan(3 * PI / 180);
  good(tp, frustum(40, 30, 20, 3) - 20 / 6 * (32 * 22 + 4 * (32 + d) * (22 + d) + (32 + 2 * d) * (22 + 2 * d)), 1e-9, 'Thin wall with taper: both faces lean into the wall');
  const rv = make(bowl, { angle: 360, thin: { t: 2, side: 'in' } });
  const r = run(rv);
  const shell = 2 / 3 * PI * (8000 - 18 ** 3);
  ok(r.results.get(rv.f.id).status === 'ok' && rel(r.stats.volume, shell, 5e-3), `revolve an open arc, wall 2: a bowl ${r.stats.volume.toFixed(3)} near 2π/3·(20³ − 18³) = ${shell.toFixed(3)} ${msg(r, rv.f)}`);
  if (r.mesh) closed(r, 'bowl');
}

{
  // curves: a closed and an open spline and an ellipse get walls; the wall's area is about its middle line × thickness
  for (const [name, draw, thin] of [
    ['closed spline', (sk) => S.addSpline(sk, [[0, 0], [20, 2], [22, 18], [1, 15]], { closed: true }), { t: 1, side: 'in' }],
    ['open spline', (sk) => S.addSpline(sk, [[0, 0], [10, 6], [20, -3], [30, 2]]), { t: 1, side: 'mid' }],
    ['ellipse', (sk) => S.addEllipse(sk, [0, 0], [20, 0], 10), { t: 2, side: 'in' }],
  ]) {
    const m = make(draw, { depth: 5, thin }), r = run(m);
    ok(r.results.get(m.f.id).status === 'ok' && r.stats.volume > 0, `thin wall along a ${name}: ${r.stats?.volume?.toFixed(3)} ${msg(r, m.f)}`);
    if (r.mesh) closed(r, name);
  }
  const m = make((sk) => S.addSpline(sk, [[0, 0], [10, 6], [20, -3], [30, 2]]), { depth: 5, thin: { t: 1, side: 'mid' } });
  const len = (() => { const p = S.profile(TR.thinSketch(m.s.sketch, { t: 1, side: 'mid' }).sketch, 256).loops[0]; return Math.abs(S.loopArea(p)); })();
  ok(len > 30 && len < 40, `open spline wall 1 wide: area ${len.toFixed(3)} is the spline's length × 1`);
}
console.log('== Exact Solids engine');
{
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const KK = { N, reg, async smlib() { throw new Error('not needed'); } };
  const exact = async (m, volume, tol, label) => {
    try {
      const r = await buildExact(m.part, KK, { checkpoints: false });
      ok(r.results.get(m.f.id).status === 'ok' && rel(r.stats.volume, volume, tol), `exact, ${label}: ${r.stats.volume.toFixed(6)} expected ${volume.toFixed(6)} ${r.results.get(m.f.id).message || ''}`);
      freeBuild(KK, r);
    } catch (e) { ok(false, `exact, ${label}: ${e.message}`); }
  };
  await exact(make(rect, { taper: 5 }), frustum(40, 30, 20, 5), 1e-9, 'taper 5 agrees');
  await exact(make(rect, { taper: 5, end: 'mid' }), 2 * frustum(40, 30, 10, 5), 1e-9, 'mid-plane taper 5 agrees (MW.341)');
  await exact(make(rect, { taper: 5, depth: 10, two: true, depth2: 20, taper2: 10 }), frustum(40, 30, 10, 5) + frustum(40, 30, 20, 10), 1e-9, 'second direction with two angles agrees (MW.341)');
  await exact(make((sk) => { rect(sk); S.addCircle(sk, [20, 15], 5); }, { taper: 5 }), frustum(40, 30, 20, 5) - PI * 20 / 3 * (25 + (5 + 20 * Math.tan(5 * PI / 180)) ** 2 + 5 * (5 + 20 * Math.tan(5 * PI / 180))), 1e-9, 'a hole leans the other way, as on the mesh kernel');
  await exact(make(circle, { depth: 30, thin: { t: 2, side: 'in' } }), PI * 36 * 30, 1e-9, 'tube');
  await exact(make(L, { depth: 10, thin: { t: 3, side: 'mid' } }), 1500, 1e-9, 'open L');
  await exact(make(bowl, { angle: 360, thin: { t: 2, side: 'in' } }), 2 / 3 * PI * (8000 - 18 ** 3), 1e-9, 'bowl');
  clearCheckpoints();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
