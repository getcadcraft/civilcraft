#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sketch-blend.mjs — MW.421: the PartCraft sketch Blend curve (assets/apps/partcraft/dev/sketch-blend.js, with solver.js and
 * the blend record in sketch.js): G1 to G4 per end between a line, an arc and a spline; the blend follows a moved curve and still
 * measures what was asked; no unknowns of its own; the file round trip; a parent taken away leaves a plain spline; the profile
 * through the blend is closed by the curves' own end points.
 *   node tools/partcraft-test/test-sketch-blend.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.resolve(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const S = await import(DEV + '/sketch.js');
const BL = await import(DEV + '/sketch-blend.js');
const { solveSketch } = await import(DEV + '/solver.js');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function lineArc() {
  const sk = S.newSketch();
  const a = [0, 0], b = [10, 0];
  const L = S.addLine(sk, a, b);
  const c = [25, 5], s = [30, 5], e = [25, 10];
  const A = S.addArc(sk, c, s, e);
  return { sk, L, A, a: L.p1, b: L.p2, c: A.c, s: A.s, e: A.e };
}

console.log('== sketch Blend curve (MW.421)');
{
  const { sk, L, A, b, s } = lineArc();
  const r = BL.addBlend(sk, { id: L.id, end: 'e' }, { id: A.id, end: 's' }, { ca: 'G2', cb: 'G2' });
  const sp = S.byId(sk, r.id);
  ok(sp.type === 'spline' && sp.kind === 'control' && sp.deg === 5 && sp.pts.length === 6, 'line to arc G2: a degree 5 control spline of six points', JSON.stringify([sp.deg, sp.pts.length]));
  ok(sp.pts[0] === b && sp.pts[5] === s, 'the blend starts and ends on the two curves\' own end points');
  const st = BL.blendStatus(sk, sp);
  ok(st && st.start === 'G2' && st.end === 'G2' && BL.metAsked(st), 'reports G2 at both ends', JSON.stringify([st && st.start, st && st.end]));
  const vars0 = solveSketch(sk);
  const bare = lineArc();
  ok(vars0.ok && solveSketch(bare.sk).dof === vars0.dof, 'the sketch solves with the blend in it, and the blend adds no degrees of freedom', vars0.dof + ' vs ' + solveSketch(bare.sk).dof);
  // move the arc centre (its end points stay), then the line end: the blend follows and still measures G2
  const before = S.pointXY(sk, sp.pts[2]);
  const mv = solveSketch(sk, { pin: new Map([[b, [11, 2]]]) });
  const after = S.pointXY(sk, sp.pts[2]);
  ok(mv.ok && dist(before, after) > 1e-6, 'moving the line end moves the blend\'s control points', dist(before, after) + '');
  const st2 = BL.blendStatus(sk, sp);
  ok(st2 && st2.start === 'G2' && st2.end === 'G2', 'after the move it still reports G2', JSON.stringify([st2 && st2.start, st2 && st2.end]));
  ok(dist(S.pointXY(sk, sp.pts[0]), [11, 2]) < 1e-9, 'its first point is the moved end');
}
for (const [ca, cb, deg] of [['G1', 'G1', 3], ['G3', 'G3', 7], ['G4', 'G4', 9], ['G4', 'G1', 6], ['G3', 'G2', 6]]) {
  const { sk, L, A } = lineArc();
  const r = BL.addBlend(sk, { id: L.id, end: 'e' }, { id: A.id, end: 's' }, { ca, cb });
  const st = BL.blendStatus(sk, S.byId(sk, r.id));
  ok(r.deg === deg && BL.metAsked(st) && st.report.start.gap < 1e-9 && st.report.end.gap < 1e-9, `line to arc ${ca}/${cb}: degree ${r.deg}, measured ${st.start}/${st.end}`);
}
{
  // arc to arc, spline to line
  const sk = S.newSketch();
  const A1 = S.addArc(sk, [0, 0], [5, 0], [0, 5]);
  const A2 = S.addArc(sk, [20, 3], [24, 3], [20, 7]);
  const r = BL.addBlend(sk, { id: A1.id, end: 'e' }, { id: A2.id, end: 's' }, { ca: 'G3', cb: 'G3' });
  ok(BL.metAsked(BL.blendStatus(sk, S.byId(sk, r.id))), 'arc to arc G3 met at both ends');
  const sp = S.addSpline(sk, [[30, 10], [34, 14], [38, 12], [42, 16]], { kind: 'fit' });
  const L = S.addLine(sk, [50, 30], [60, 30]);
  const r2 = BL.addBlend(sk, { id: sp.id, end: 'e' }, { id: L.id, end: 's' }, { ca: 'G3', cb: 'G2' });
  ok(BL.metAsked(BL.blendStatus(sk, S.byId(sk, r2.id))), 'spline to line G3/G2 met at both ends');
  const ln = S.addLine(sk, [-9, 0], [-3, 0]);
  const lnB = S.addLine(sk, [3, 2], [9, 2]);
  const r3 = BL.addBlend(sk, { id: ln.id, end: 'e' }, { id: lnB.id, end: 's' }, { ca: 'G4', cb: 'G4' });
  const s3 = S.byId(sk, r3.id);
  ok(s3.pts.every((p) => Number.isFinite(S.byId(sk, p).x)) && BL.metAsked(BL.blendStatus(sk, s3)), 'line to line G4: zero curvature everywhere, no division by curvature');
}
{
  // bulge clamp, errors, file round trip, parent removed, profile
  const { sk, L, A } = lineArc();
  const r = BL.addBlend(sk, { id: L.id, end: 'e' }, { id: A.id, end: 's' }, { ca: 'G3', cb: 'G3', bulge: [9, 0.01] });
  const e = S.byId(sk, r.id);
  ok(e.blend.bulge[0] === BL.BLEND_HI_BULGE.max && e.blend.bulge[1] === BL.BLEND_HI_BULGE.min, 'G3 bulge held between 0.4 and 1.6');
  let threw = false; try { BL.addBlend(sk, { id: L.id, end: 'e' }, { id: L.id, end: 's' }, { ca: 'G2' }); } catch { threw = true; }
  ok(threw, 'the same curve twice is refused');
  const back = S.readSketch(JSON.parse(JSON.stringify(sk)));
  const eb = S.byId(back, r.id);
  ok(eb.blend && eb.blend.ca === 'G3' && eb.blend.a.id === L.id && eb.blend.b.end === 's' && eb.deg === 7, 'file round trip keeps the blend tied to its ends');
  solveSketch(back, { pin: new Map([[S.byId(back, L.id).p2, [12, 1]]]) });
  ok(BL.metAsked(BL.blendStatus(back, S.byId(back, r.id))) && dist(S.pointXY(back, eb.pts[0]), [12, 1]) < 1e-9, 'a reopened sketch still follows the moved end');
  const old = JSON.parse(JSON.stringify(sk)); old.entities.forEach((x) => { delete x.blend; });
  const plain = S.readSketch(old);
  ok(!S.byId(plain, r.id).blend, 'a file with no blend record reads as a plain spline (older files unchanged)');
  // profile: line + blend + arc + closing lines make one loop
  const cl = lineArc(), rr = BL.addBlend(cl.sk, { id: cl.L.id, end: 'e' }, { id: cl.A.id, end: 's' }, { ca: 'G2' });
  const top = S.addLine(cl.sk, cl.A.e, [0, 10]), down = S.addLine(cl.sk, top.p2, cl.L.p1);
  solveSketch(cl.sk);
  const pr = S.profile(cl.sk);
  ok(!pr.error && pr.loops.length === 1 && rr.id, 'line, blend, arc and two closing lines make one closed loop', JSON.stringify(pr.error || pr.loops.length));
  void down;
  S.removeEntities(sk, [L.id]);
  const left = S.byId(sk, r.id);
  ok(left && left.type === 'spline' && !left.blend && left.pts.length === 8, 'deleting a parent leaves a plain spline with its points', JSON.stringify([left && left.blend, left && left.pts.length]));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
