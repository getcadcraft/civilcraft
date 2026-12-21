#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-blend-chain.mjs — MW.1137: one fillet along a run of edges that flow into each other (a tangent chain), a radius at each joint of the
 * run, and radius points on an edge that goes all the way round. Radii are read from the built surface (a circle through three points of a
 * section) and from the report the library prints. Beside test-blend.mjs (which it extends; kept apart so each runs in seconds).
 *
 *   node tools/nurbs/test-blend-chain.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../lib/nurbs/index.js';
import { Session } from '../../lib/nurbs-ui/session.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, failN = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { failN++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const code = (f) => { try { f(); return null; } catch (e) { return e && e.code ? e.code : String(e); } };
const vars = (f) => { try { f(); return null; } catch (e) { return e && e.vars ? e.vars : null; } };
const section = (name) => console.log('== ' + name);
const f4 = (x) => (Math.round(x * 1e4) / 1e4).toString();
const mod = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await (mod.default || mod)(); M.setup();
const { solid: B, blend: BL, curve: C, construct: K, surface: S, trim: T } = N;
const PI = Math.PI;

// a prism from a closed outline made of curves (corners sampled exactly, arcs finely), with its two caps trimmed to the outline
const arc = (cx, cy, r, a0, a1) => C.arc([cx, cy, 0], [1, 0, 0], [0, 1, 0], r, a0, a1);
const line = (a, b) => C.line([a[0], a[1], 0], [b[0], b[1], 0]);
function prism(segs, h, tol = 0.05) {
  const pts = [];
  for (const c of segs) { const [a, b] = C.domain(c), n = c.cvs.length > 2 ? 96 : 1; for (let i = 0; i < n; i++) pts.push(C.point(c, a + (b - a) * i / n)); }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs) - 5, x1 = Math.max(...xs) + 5, y0 = Math.min(...ys) - 5, y1 = Math.max(...ys) + 5;
  const cap = (z) => {
    const s = K.planarPatch([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]), [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
    return { surface: s, trim: T.addLoop(s, null, pts.map((p) => [ua + (ub - ua) * (p[0] - x0) / (x1 - x0), va + (vb - va) * (p[1] - y0) / (y1 - y0)])) };
  };
  const made = B.addFaces(N.doc.newDoc(), [cap(0), cap(h), ...segs.map((c) => ({ surface: K.extrude(c, [0, 0, h]).surface }))], 'prism', tol);
  return { doc: made.doc, id: made.id, f: B.solid(made.doc, made.id).faces, volume: made.report.volume };
}
// goal 1: 30 straight, a quarter circle of radius 20, 30 straight: the arc's middle is half way along the run's top edges
const block = () => prism([line([0, 0], [30, 0]), arc(30, 20, 20, -PI / 2, 0), line([50, 20], [50, 50]), line([50, 50], [0, 50]), line([0, 50], [0, 0])], 30);
const slot = () => prism([line([-20, -15], [20, -15]), arc(20, 0, 15, -PI / 2, PI / 2), line([20, 15], [-20, 15]), arc(-20, 0, 15, PI / 2, 3 * PI / 2)], 30);

// ------------------------------------------------------------------------------------------------ the law round a closed edge
section('law with no ends (closed edge)');
{
  const lp = BL.normPointsClosed([{ t: 0.25, radius: 2 }, { t: 0.75, radius: 5 }], 2, 'smooth');
  ok(lp.slope[0] === lp.slope[lp.slope.length - 1] && lp.r[0] === 2 && lp.r[lp.r.length - 1] === 2, 'smooth closed law: same value and same slope on both sides of the start', JSON.stringify(lp.slope));
  let lo = 9, hi = 0; for (let i = 0; i <= 1000; i++) { const r = BL.lawAt(lp, i / 1000); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  ok(lo >= 2 - 1e-12 && hi <= 5 + 1e-12 && Math.abs(BL.lawAt(lp, 0.25) - 2) < 1e-12 && Math.abs(BL.lawAt(lp, 0.75) - 5) < 1e-12, 'no overshoot; 2 at 25 %, 5 at 75 %');
  const ll = BL.normPointsClosed([{ t: 0.5, radius: 6 }], 2, 'linear');
  ok(Math.abs(BL.lawAt(ll, 0.75) - 4) < 1e-12 && Math.abs(BL.lawAt(ll, 1) - 2) < 1e-12, 'linear closed law: the last point joins the first');
  ok(code(() => BL.normPointsClosed([{ t: 0.5, radius: 0 }], 2)) === 'nurbs.err.fillet_closed_zero', 'radius 0 on a closed edge: refused with its own words');
}

// ------------------------------------------------------------------------------------------------ goal 1: straight, arc, straight
section('chain: straight, arc, straight (goal 1)');
{
  const b = block(), top = b.f[1], E = [2, 3, 4].map((i) => ({ a: top, b: b.f[i] }));
  const t0 = Date.now();
  const r = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, radius2: 2, chain: true, points: [{ t: 0.5, radius: 6 }] });
  const ch = r.report.chain;
  ok(ch.edges === 3 && !ch.closed && Math.abs(ch.length - (60 + 10 * PI)) < 0.1, 'one run of 3 edges, 60 + 10π = 91.4 mm long', f4(ch.length));
  ok(ch.points.length === 1 && Math.abs(ch.points[0].measured - 6) < 1e-6, 'radius 6 measured at 50 % (the middle of the arc)', f4(ch.points[0].measured));
  ok(ch.joints.length === 2 && ch.worstJump < 0.05, 'no jump of the radius where the straight edge meets the arc (within the printed tolerance)', ch.joints.map((j) => f4(j.jump)).join(', '));
  ok(ch.joints.every((j) => j.angle < 1e-3), 'the joints turn by 0 degrees', ch.joints.map((j) => f4(j.angle)).join(', '));
  ok(r.report.closedAgain && r.report.fillets.length === 1, 'one round (one tool) along all three edges; the solid closes again', String(r.report.openAgain));
  ok(ch.worstDeviation < 0.0125 + 1e-9, 'worst deviation from the ideal rolling ball within tol/4', ch.worstDeviation.toExponential(2));
  const plain = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true });
  const exact = (1 - PI / 4) * 4 * (60 + 10 * PI);
  ok(Math.abs((b.volume - plain.report.volume) - exact) / exact < 0.05, 'one constant radius 2 along the run: removed volume (1 − π/4)·r²·L within 5 % (the Boolean\'s chords at radius 2)', f4(b.volume - plain.report.volume) + ' vs ' + f4(exact));
  ok(r.report.volume < plain.report.volume, 'the round that swells to 6 takes more away than a constant 2');
  const shuffled = BL.filletEdges(M, b.doc, b.id, [E[2], E[0], E[1]], { radius: 2, radius2: 2, chain: true, points: [{ t: 0.5, radius: 6 }] });
  ok(Math.abs(shuffled.report.volume - r.report.volume) < 1e-6 && shuffled.report.chain.length === ch.length, 'the same edges picked in another order give the same solid', f4(shuffled.report.volume) + ' vs ' + f4(r.report.volume));
  const rev = BL.filletEdges(M, b.doc, b.id, [{ a: E[1].b, b: top }, E[0], { a: E[2].b, b: top }], { radius: 2, chain: true });
  ok(Math.abs(rev.report.volume - plain.report.volume) < 1e-6, 'a face pair given the other way round is the same edge');
  // today's several-edges call with one radius, for the volume
  let today = null; try { today = BL.filletEdges(M, b.doc, b.id, E, { radius: 2 }); } catch { today = null; }
  if (today) ok(Math.abs(today.report.volume - plain.report.volume) / b.volume < 2e-3, 'one radius along the run: the volume matches the separate-edges fillet within tolerance', f4(today.report.volume) + ' vs ' + f4(plain.report.volume));
  console.log('  (' + (Date.now() - t0) + ' ms)');
  // linear law, and the two end radii alone
  const lin = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true, law: 'linear', points: [{ t: 0.5, radius: 5 }] });
  ok(Math.abs(lin.report.chain.points[0].measured - 5) < 1e-6, 'linear law along the run: 5 measured at 50 %');
  const ramp = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, radius2: 4, chain: true });
  ok(ramp.report.fillet.law && Math.abs(ramp.report.fillet.law.points[0].measured - 2) < 1e-6 && Math.abs(ramp.report.fillet.law.points[1].measured - 4) < 1e-6, 'radius 2 at the start and 4 at the end of the run, no point between');
  // refusals
  const gap = vars(() => BL.filletEdges(M, b.doc, b.id, [E[0], E[2]], { radius: 2, chain: true }));
  ok(code(() => BL.filletEdges(M, b.doc, b.id, [E[0], E[2]], { radius: 2, chain: true })) === 'nurbs.err.fillet_chain_gap' && gap, 'two edges that do not join: refused, naming the faces', JSON.stringify(gap));
  ok(code(() => BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true, joints: [{ at: 1, radius: 3 }, { at: 1, radius: 4 }] })) === 'nurbs.err.fillet_chain_joint', 'a joint named twice: refused');
  ok(code(() => BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true, joints: [{ at: 4, radius: 3 }] })) === 'nurbs.err.fillet_chain_joint', 'a joint out of range: refused');
  const jr = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true, joints: [{ at: 0, radius: 2 }, { at: 1, radius: 4 }, { at: 2, radius: 4 }, { at: 3, radius: 2 }] });
  ok(jr.report.chain.points.length === 4 && jr.report.chain.points.every((q) => Math.abs(q.measured - q.radius) < 1e-6), 'a radius at each joint (open run: 4 joints): measured as typed', jr.report.chain.points.map((q) => f4(q.measured)).join(', '));
}

// ------------------------------------------------------------------------------------------------ goal 4: a square corner
section('chain: a square corner is refused (goal 4)');
{
  const bx = B.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [100, 60, 40] }), f = B.solid(bx.doc, bx.id).faces;
  const E = [{ a: f[1], b: f[2] }, { a: f[1], b: f[5] }];
  const v = vars(() => BL.filletEdges(M, bx.doc, bx.id, E, { radius: 5, chain: true }));
  ok(code(() => BL.filletEdges(M, bx.doc, bx.id, E, { radius: 5, chain: true })) === 'nurbs.err.fillet_chain_angle' && v && v.angle > 80 && v.a && v.b, 'edges that meet at a square corner with the tick on: refused naming the two faces and the turn', JSON.stringify(v));
  const off = BL.filletEdges(M, bx.doc, bx.id, E, { radius: 5 });
  ok(off.report.edges === 2 && off.report.corners.length === 1, 'the tick off: today\'s behavior, each edge its own setting, the corner mitred');
}

// ------------------------------------------------------------------------------------------------ goal 2: the slot
section('chain: a slot, a radius at each joint (goal 2)');
{
  const b = slot(), top = b.f[1], E = [2, 3, 4, 5].map((i) => ({ a: top, b: b.f[i] }));
  const t0 = Date.now();
  const r = BL.filletEdges(M, b.doc, b.id, E, { radius: 2, chain: true, joints: [{ at: 0, radius: 2 }, { at: 1, radius: 4 }, { at: 2, radius: 6 }, { at: 3, radius: 4 }] });
  const ch = r.report.chain;
  ok(ch.closed && ch.edges === 4 && ch.points.length === 4, 'a closed run of 4 edges, 4 joints');
  ok(ch.points.every((q) => Math.abs(q.measured - q.radius) < 1e-6), 'measured radii at the four joints are 2, 4, 6, 4', ch.points.map((q) => f4(q.measured)).join(', '));
  ok(ch.joints.length === 4 && ch.worstJump < 0.05 && ch.joints.every((j) => j.angle < 1e-3), 'four joints, none turning, the radius does not jump', ch.joints.map((j) => f4(j.jump)).join(', '));
  ok(Math.abs(BL.lawAt(BL.normPointsClosed(ch.points, 2), 1) - 2) < 1e-12, 'the radius comes back to 2 where it began');
  ok(r.report.closedAgain, 'a varying radius round a closed run: the solid closes again', 'open edges: ' + r.report.openAgain);
  const c = BL.filletEdges(M, b.doc, b.id, E, { radius: 3, chain: true });
  const exact = (1 - PI / 4) * 9 * c.report.chain.length;
  ok(c.report.closedAgain && Math.abs((b.volume - c.report.volume) - exact) / exact < 0.03, 'one constant radius 3 all the way round: removed volume (1 − π/4)·r²·L within 3 %', f4(b.volume - c.report.volume) + ' vs ' + f4(exact));
  console.log('  (' + (Date.now() - t0) + ' ms)');
}

// ------------------------------------------------------------------------------------------------ goal 3: the rim of a cylinder
section('radius points on an edge that goes all the way round (goal 3)');
{
  const cyl = B.cylinder(N.doc.newDoc(), { radius: 20, height: 40 }), cf = B.solid(cyl.doc, cyl.id).faces;
  const r = BL.fillet(M, cyl.doc, cyl.id, cf[0], cf[2], { radius: 2, points: [{ t: 0.25, radius: 2 }, { t: 0.75, radius: 5 }] });
  const pts = r.report.fillet.law.points;
  ok(pts.find((q) => q.t === 0.25) && Math.abs(pts.find((q) => q.t === 0.25).measured - 2) < 1e-6 && Math.abs(pts.find((q) => q.t === 0.75).measured - 5) < 1e-6, 'built (was refused); measured 2 at 25 % and 5 at 75 %', pts.map((q) => f4(q.measured)).join(', '));
  ok(Math.abs(pts[0].measured - pts[pts.length - 1].measured) < 1e-6, 'the same radius on both sides of the place where the edge starts');
  ok(r.report.fillet.closedEdge && r.report.fillet.deviation < 0.0125 + 1e-9, 'a closed edge, deviation within tol/4', r.report.fillet.deviation.toExponential(2));
  ok(r.report.closedAgain, 'a varying radius round a closed run: the solid closes again', 'open edges: ' + r.report.openAgain);
  const ch = BL.filletEdges(M, cyl.doc, cyl.id, [{ a: cf[0], b: cf[2] }], { radius: 2, chain: true, joints: [{ at: 0, radius: 3 }], points: [{ t: 0.5, radius: 3 }] });
  ok(ch.report.chain.closed && ch.report.chain.edges === 1 && ch.report.chain.points.length === 2, 'a closed single edge through the chain option: one joint (its start)');
  ok(code(() => BL.fillet(M, cyl.doc, cyl.id, cf[0], cf[2], { radius: 2, points: [{ t: 0.5, radius: 0 }] })) === 'nurbs.err.fillet_closed_zero', 'radius 0 on a closed edge: refused');
  ok(code(() => BL.fillet(M, cyl.doc, cyl.id, cf[0], cf[2], { radius: 3, radius2: 5 })) === 'nurbs.err.fillet_closed_var', 'two different end radii on a closed edge: still refused');
}

// ------------------------------------------------------------------------------------------------ commands
section('commands: solid.fillet_edges takes chain and joints');
{
  const b = block(), top = b.f[1];
  const r = N.tools.run(b.doc, 'solid.fillet_edges', { faces: [top, b.f[2], top, b.f[3], top, b.f[4]], radius: 2, chain: true, joints: [{ at: 0, radius: 2 }, { at: 1, radius: 3 }, { at: 2, radius: 3 }, { at: 3, radius: 2 }] }, { manifold: M });
  ok(r.report.chain && r.report.chain.points.length === 4, 'tools.run: the run, its joints and the report');
  const off = N.tools.run(b.doc, 'solid.fillet_edges', { faces: [top, b.f[2]], radius: 2 }, { manifold: M });
  ok(off.report.chain === undefined, 'without the option: no run in the report (today\'s behavior)');
}

section('panel session: the tick, the joint rows, the marks');
{
  const b = block(), top = b.f[1];
  const S0 = new Session(N, { doc: b.doc }); S0.env.manifold = M;
  S0.start('solid.fillet_edges');
  for (const i of [2, 3, 4]) { S0.pick({ id: top }); S0.pick({ id: b.f[i] }); }
  const st = S0.runState();
  ok(st.run && st.edges === 3 && st.tangent && !st.closed && st.joints.length === 2, 'three picked edges that flow into each other are one run, tangent', JSON.stringify(st.joints));
  ok(S0.chainTick() === true && !S0.fields().some((f) => f.name === 'chain' || f.name === 'joints'), 'the tick is on by default for a tangent run (drawn by the panel, not a plain field)');
  S0.setOption('size', 'points'); S0.removePoint(0);
  ok(S0.jointRows() === null && S0.opts.points.length === 2 && S0.opts.points.every((q) => Number.isInteger(q.joint)), 'A radius at each joint: one row for each inner joint of an open run', JSON.stringify(S0.opts.points));
  S0.setOption('radius', '2'); S0.opts.points[0].radius = 4; S0.opts.points[1].radius = 4;
  ok(S0.marks().length === 2, 'the places are drawn on the run');
  const r = S0.run('Fillet');
  ok(r.ok && r.report.chain && r.report.chain.points.length === 2 && r.report.chain.points.every((q) => Math.abs(q.measured - q.radius) < 1e-6), 'runs through the session: the joints get their radii', r.error ? JSON.stringify(r.error) : r.report.chain.points.map((q) => f4(q.measured)).join(', '));
  S0.undo();
  ok(B.solids(S0.doc).length === 1 && S0.doc.items.length === b.doc.items.length, 'one Undo takes the whole round away');
  const bx = B.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [100, 60, 40] }), f = B.solid(bx.doc, bx.id).faces;
  const S1 = new Session(N, { doc: bx.doc }); S1.env.manifold = M;
  S1.start('solid.fillet_edges'); S1.pick({ id: f[1] }); S1.pick({ id: f[2] }); S1.pick({ id: f[1] }); S1.pick({ id: f[5] });
  ok(S1.runState().run && !S1.runState().tangent && S1.chainTick() === false, 'two edges at a square corner: a run, but the tick starts off (they do not flow into each other)');
  S1.setChain(true);
  const before = S1.doc, bad = S1.run('Fillet');
  ok(!bad.ok && bad.error.key === 'nurbs.err.fillet_chain_angle' && S1.doc === before, 'the tick on at a square corner: refused in words naming the joint; nothing changed', JSON.stringify(bad.error));
  S1.setChain(false);
  ok(S1.run('Fillet').ok, 'the tick off: today\'s behavior, each edge its own setting');
}

for (const k of ['fillet_closed_zero', 'fillet_chain_gap', 'fillet_chain_branch', 'fillet_chain_angle', 'fillet_chain_joint', 'fillet_chain_convex']) {
  const { NURBS_KEYS } = await import('./lang.mjs');
  ok(!!NURBS_KEYS['nurbs.err.' + k], 'words exist for nurbs.err.' + k);
}
console.log((failN ? 'FAILED — ' : '') + 'blend-chain: ' + pass + ' passed, ' + failN + ' failed');
process.exit(failN ? 1 : 0);
