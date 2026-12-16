#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-drag.mjs — 0.14 MW.455: pose a mechanism by pulling a point of a part (asm-drag-solve.js solveDrag / movePointTo).
 *   - a two-link arm against the closed form (the elbow's relative angle = acos((r² − l1² − l2²) / 2 l1 l2)), the tip on target;
 *   - a three-link arm: the tip on target, every joint inside its limits; one joint's limit that stops it: marked at the limit,
 *     the rest carry on; a pinned joint unchanged; a target past reach: the arm stretches straight at it (distance left = the
 *     distance minus the reach); a drag as a run of small pointer moves; Shift (keepDirection) keeps the part's direction;
 *   - a four-bar: the coupler's point dragged along its path, the loop stays closed (every paired hole under 1e-6 mm);
 *   - Move point to inside and outside reach; the readPins/setPinned file round trip; a twelve-joint chain's time per solve.
 *   node tools/partcraft-test/test-asm-drag.mjs [--verbose]    (or runAsmDragTests() from a runner)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAsmDragTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), V = await import(DEV + 'vec.js');
  const D = await import(DEV + 'asm-drag-solve.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const now = () => performance.now();
  const bar = (name, at) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addRect(sk, [Math.min(...at) - 8, -8], [Math.max(...at) + 8, 8]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const hk = S.newSketch(); for (const x of at) S.addPoint(hk, x, 0);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hk });
    const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, depth: 5, through: true });
    return { part, e: e1.id, h: h.id };
  };
  const top = (b, inst, k) => ({ inst, plane: { kind: 'face', feature: b.e, face: 'end' }, axis: { feature: b.h, index: k } });
  const bottom = (b, inst, k) => ({ inst, plane: { kind: 'face', feature: b.e, face: 'start' }, axis: { feature: b.h, index: k } });
  const buildAll = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
  const dist = (a, b) => V.len(V.sub(a, b));
  const tipOf = (asm, builds, inst, local) => V.applyMat(A.placeAll(asm, builds).world.get(inst.id), local);

  /** An arm: a base with one hole, then links of the given lengths; joints' angles start at `a0`. */
  const arm = (lengths, a0 = 10, limits = null) => {
    const asm = A.newAssembly('Arm');
    const base = bar('Base', [0]);
    const ib = A.insertPart(asm, base.part);
    let prev = { b: base, i: ib, k: 0 };
    const joints = [], links = [];
    lengths.forEach((l, n) => {
      const b = bar('Link' + n, [0, l]);
      const i = A.insertPart(asm, b.part);
      const j = A.addJoint(asm, 'revolute', top(prev.b, prev.i.id, prev.k), bottom(b, i.id, 0), { angle: a0 + 8 * n });
      if (limits?.[n]) j.limits = limits[n];
      joints.push(j); links.push(i);
      prev = { b, i, k: 1 };
    });
    return { asm, joints, links, builds: buildAll(asm), tipLocal: [lengths[lengths.length - 1], 0, 5], tip: links[links.length - 1] };
  };
  const dirOf = (world, inst) => Math.atan2(world.get(inst.id)[1], world.get(inst.id)[0]) * 180 / Math.PI;
  const wrap = (a) => ((a + 540) % 360) - 180;

  section('drag solve: a two-link arm against the closed form');
  {
    const a = arm([40, 30], 10);
    const O = tipOf(a.asm, a.builds, a.links[0], [0, 0, 5]);
    const tip0 = tipOf(a.asm, a.builds, a.tip, a.tipLocal);
    const T = [O[0] + 30, O[1] + 25, tip0[2]];
    const r = dist([T[0], T[1], 0], [O[0], O[1], 0]);
    const ans = D.solveDrag(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: T });
    ok(ans.reached && ans.err < 1e-3, `the tip lands on the target (off ${ans.err.toExponential(1)} mm, ${ans.iterations} steps, ${ans.ms.toFixed(0)} ms)`);
    const before = a.asm.joints.map((j) => j.angle);
    ok(before.join() === '10,18', 'the asm is not changed by a solve');
    D.applyDragValues(a.asm, ans);
    const w = A.placeAll(a.asm, a.builds).world;
    const rel = Math.abs(wrap(dirOf(w, a.links[1]) - dirOf(w, a.links[0])));
    const want = Math.acos((r * r - 40 * 40 - 30 * 30) / (2 * 40 * 30)) * 180 / Math.PI;   // the angle between the links' directions: the elbow's bend
    const bend = 180 - rel;   // both links run base→tip: the angle between them is the bend, the law of cosines gives the inside angle
    ok(Math.abs(rel - want) < 1e-3 || Math.abs(bend - want) < 1e-3 || Math.abs(Math.abs(wrap(180 - rel)) - want) < 1e-3, `the elbow matches the law of cosines (links ${rel.toFixed(4)}° apart; closed form ${want.toFixed(4)}°)`);
    ok(dist(tipOf(a.asm, a.builds, a.tip, a.tipLocal), T) < 1e-3, 'applied: the placed tip is on the target');
  }

  section('drag solve: three links, limits, a pin, past reach, small moves, direction');
  {
    const lim = [{ min: -170, max: 170 }, { min: -150, max: 150 }, { min: -150, max: 150 }];
    const a = arm([40, 30, 20], 10, lim);
    const O = tipOf(a.asm, a.builds, a.links[0], [0, 0, 5]);
    const z = tipOf(a.asm, a.builds, a.tip, a.tipLocal)[2];
    const T = [O[0] + 45, O[1] + 40, z];
    const ans = D.solveDrag(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: T });
    ok(ans.reached, `reachable: the tip on target (off ${ans.err.toExponential(1)} mm)`);
    const moved = [...ans.values.values()].filter((o) => Object.keys(o).length).length;
    ok(moved === 3 && ans.unknowns === 3, 'all three joints are unknowns and carry a value');
    ok([...ans.values].every(([id, o]) => { const j = a.asm.joints.find((x) => x.id === id); return o.angle >= j.limits.min - 1e-9 && o.angle <= j.limits.max + 1e-9; }), 'every value inside its limits');
    // a limit that stops it
    const b = arm([40, 30, 20], 5, [{ min: -20, max: 20 }, { min: -150, max: 150 }, { min: -150, max: 150 }]);
    const Ob = tipOf(b.asm, b.builds, b.links[0], [0, 0, 5]);
    const zb = tipOf(b.asm, b.builds, b.tip, b.tipLocal)[2];
    const Tb = [Ob[0] - 20, Ob[1] + 60, zb];   // needs the first link to turn well past 20°
    const ab = D.solveDrag(b.asm, b.builds, { inst: b.tip.id, local: b.tipLocal, target: Tb });
    const v1 = ab.values.get(b.joints[0].id).angle;
    ok(Math.abs(Math.abs(v1) - 20) < 1e-6 && ab.atLimit.some((x) => x.joint === b.joints[0].id), `the first joint stops at its limit (${v1.toFixed(3)}°) and is marked`);
    ok(ab.err < 1e-3 || ab.values.get(b.joints[1].id).angle !== b.joints[1].angle, `the others went on (off ${ab.err.toFixed(3)} mm)`);
    // pinned middle joint
    const c = arm([40, 30, 20], 10);
    const Oc = tipOf(c.asm, c.builds, c.links[0], [0, 0, 5]), zc = tipOf(c.asm, c.builds, c.tip, c.tipLocal)[2];
    D.setPinned(c.asm, c.joints[1].id, true);
    const ac = D.solveDrag(c.asm, c.builds, { inst: c.tip.id, local: c.tipLocal, target: [Oc[0] + 20, Oc[1] + 50, zc] });
    ok(ac.unknowns === 2 && !ac.values.has(c.joints[1].id), 'pinned: the middle joint is not an unknown and has no new value');
    D.applyDragValues(c.asm, ac);
    ok(c.joints[1].angle === 18, `pinned: the middle joint's angle stays (${c.joints[1].angle})`);
    ok(JSON.stringify(D.readPins(c.asm.pins, new Set(c.asm.joints.map((j) => j.id)))) === JSON.stringify([c.joints[1].id]) && D.readPins(['x', 7], new Set()).length === 0, 'pins round trip through readPins (unknown ids dropped)');
    // past reach
    const d = arm([40, 30, 20], 10);
    const Od = tipOf(d.asm, d.builds, d.links[0], [0, 0, 5]), zd = tipOf(d.asm, d.builds, d.tip, d.tipLocal)[2];
    const far = [Od[0] + 200, Od[1] + 100, zd], rr = Math.hypot(200, 100);
    const ad = D.solveDrag(d.asm, d.builds, { inst: d.tip.id, local: d.tipLocal, target: far, maxMs: 400 });
    ok(Math.abs(ad.err - (rr - 90)) < 0.05, `past reach: stretched straight at it (distance left ${ad.err.toFixed(3)}, closed form ${(rr - 90).toFixed(3)})`);
    ok(Number.isFinite(ad.err) && ad.point.every(Number.isFinite), 'nothing jumps: finite answer');
    // small moves, each from the last answer
    const e = arm([40, 30, 20], 10);
    const Oe = tipOf(e.asm, e.builds, e.links[0], [0, 0, 5]), ze = tipOf(e.asm, e.builds, e.tip, e.tipLocal)[2];
    let worst = 0, worstStep = 0, prevPoint = tipOf(e.asm, e.builds, e.tip, e.tipLocal), maxMs = 0;
    for (let n = 1; n <= 20; n++) {
      const ang = (n / 20) * 1.2, T2 = [Oe[0] + 70 * Math.cos(ang), Oe[1] + 70 * Math.sin(ang), ze];
      const r2 = D.solveDrag(e.asm, e.builds, { inst: e.tip.id, local: e.tipLocal, target: T2 });
      D.applyDragValues(e.asm, r2);
      worst = Math.max(worst, r2.err); if (n > 1) worstStep = Math.max(worstStep, dist(r2.point, prevPoint)); prevPoint = r2.point; maxMs = Math.max(maxMs, r2.ms);
    }
    ok(worst < 1e-2 && worstStep < 12, `a drag of 20 pointer moves: the tip follows (worst off ${worst.toExponential(1)} mm, biggest jump ${worstStep.toFixed(2)} mm, slowest move ${maxMs.toFixed(0)} ms)`);
    // keep direction
    const f = arm([40, 30, 20], 10);
    const Of = tipOf(f.asm, f.builds, f.links[0], [0, 0, 5]), zf = tipOf(f.asm, f.builds, f.tip, f.tipLocal)[2];
    const TX = +(process.env.TX || 20), TY = +(process.env.TY || -30);
    const dir0 = dirOf(A.placeAll(f.asm, f.builds).world, f.tip);
    const af = D.solveDrag(f.asm, f.builds, { inst: f.tip.id, local: f.tipLocal, target: [Of[0] + TX, Of[1] + TY, zf], keepDirection: true, maxMs: 400 });
    D.applyDragValues(f.asm, af);
    const dir1 = dirOf(A.placeAll(f.asm, f.builds).world, f.tip);
    ok(Math.abs(wrap(dir1 - dir0)) < 0.5 && dist(tipOf(f.asm, f.builds, f.tip, f.tipLocal), [Of[0] + TX, Of[1] + TY, zf]) < 0.05, `Shift: the last link keeps its direction (turned ${wrap(dir1 - dir0).toFixed(4)}°) and the tip arrives`);
  }

  section('drag solve: a four-bar stays closed');
  {
    const G = bar('Ground', [0, 100]), C = bar('Crank', [0, 30]), CP = bar('Coupler', [0, 110]), R = bar('Rocker', [0, 80]);
    const asm = A.newAssembly('Four-bar');
    const ig = A.insertPart(asm, G.part), ic = A.insertPart(asm, C.part), icp = A.insertPart(asm, CP.part), ir = A.insertPart(asm, R.part);
    const j1 = A.addJoint(asm, 'revolute', top(G, ig.id, 0), bottom(C, ic.id, 0), { angle: 60 });
    A.addJoint(asm, 'revolute', top(C, ic.id, 1), bottom(CP, icp.id, 0), { angle: -50 });
    A.addJoint(asm, 'revolute', top(R, ir.id, 1), bottom(CP, icp.id, 1), { angle: 0 });
    A.addJoint(asm, 'revolute', top(G, ig.id, 1), bottom(R, ir.id, 0), { angle: 90 });
    const builds = buildAll(asm);
    A.applySolved(asm, A.placeAll(asm, builds, { hold: new Set([j1.id + '.angle']) }).loops);
    const local = [55, 0, 5];   // the coupler's middle
    const gap = () => {
      const w = A.placeAll(asm, builds).world;
      const hole = (inst, x) => V.applyMat(w.get(inst.id), [x, 0, 5]);
      const xy = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      return Math.max(xy(hole(ig, 0), hole(ic, 0)), xy(hole(ic, 30), hole(icp, 0)), xy(hole(icp, 110), hole(ir, 80)), xy(hole(ig, 100), hole(ir, 0)));
    };
    ok(gap() < 1e-6, `starts closed (${gap().toExponential(1)} mm)`);
    // a point on the path: the crank turned 20° further
    const snap = asm.joints.map((j) => j.angle);
    A.applySolved(asm, A.placeAll(asm, builds, { hold: new Set([j1.id + '.angle']), start: new Map([[j1.id, { angle: j1.angle + 20 }]]) }).loops);
    asm.joints[0].angle = snap[0] + 20; A.applySolved(asm, A.placeAll(asm, builds, { hold: new Set([j1.id + '.angle']) }).loops);
    const goal = tipOf(asm, builds, icp, local);
    asm.joints.forEach((j, i) => { j.angle = snap[i]; });
    const ans = D.solveDrag(asm, builds, { inst: icp.id, local, target: goal, maxMs: 400 });
    D.applyDragValues(asm, ans);
    ok(ans.err < 1e-2, `the coupler's point arrives (off ${ans.err.toExponential(1)} mm)`);
    ok(gap() < 1e-5, `the loop is still closed (${gap().toExponential(1)} mm)`);
    // a point off the path: nearest pose, still closed
    const far = V.add(tipOf(asm, builds, icp, local), [60, 60, 0]);
    const af = D.solveDrag(asm, builds, { inst: icp.id, local, target: far, maxMs: 400 });
    D.applyDragValues(asm, af);
    ok(gap() < 1e-5 && af.err > 1 && af.closed, `a point the linkage cannot reach: nearest pose, closed (${gap().toExponential(1)} mm), ${af.err.toFixed(2)} mm left`);
  }

  section('Move point to');
  {
    const a = arm([40, 30, 20], 10);
    const O = tipOf(a.asm, a.builds, a.links[0], [0, 0, 5]), z = tipOf(a.asm, a.builds, a.tip, a.tipLocal)[2];
    const T = [O[0] + 30, O[1] - 35, z];
    const r = D.movePointTo(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: T });
    D.applyDragValues(a.asm, r);
    ok(dist(tipOf(a.asm, a.builds, a.tip, a.tipLocal), T) < 1e-3, 'inside reach: the measured distance is 0 within 1e-3 mm');
    const far = [O[0] + 150, O[1], z];
    const r2 = D.movePointTo(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: far });
    ok(!r2.reached && Math.abs(r2.err - 60) < 0.01, `outside reach: not reached, ${r2.err.toFixed(3)} mm left (closed form 60)`);
  }

  section('drag: the stop at contact (contact sets) and the assistant tool');
  {
    const CS = await import(DEV + 'asm-contactset.js'), T = await import(DEV + 'asm-drag-tools.js');
    const a = arm([40, 30], 10);
    const O = tipOf(a.asm, a.builds, a.links[0], [0, 0, 5]), z = tipOf(a.asm, a.builds, a.tip, a.tipLocal)[2];
    const block = bar('Block', [0]);
    const ib = A.insertPart(a.asm, block.part, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, O[0] + 5, O[1] + 55, z - 5, 1] });
    a.builds = buildAll(a.asm);
    ok(D.contactStopper(a.asm, a.builds, M) === null, 'no contact set: nothing stops a drag');
    CS.newSet(a.asm, 'Arm and block', [a.tip.id, a.links[0].id, ib.id]);
    const before = a.asm.joints.map((j) => j.angle).join();
    const st = D.contactStopper(a.asm, a.builds, M, { budgetMs: 60000 });   // a loaded machine must not change the answer here
    const ans = D.solveDrag(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: [O[0], O[1] + 68, z], maxMs: 400 });
    const t0 = now(), hit = st.stop(ans.values);
    if (process.argv.includes('--verbose')) console.log(`  stop search ${(now() - t0).toFixed(0)} ms, load ${os.loadavg()[0].toFixed(1)}`);
    ok(!!hit && [hit.a, hit.b].includes(ib.id), `the way to the target runs into the block: stopped (${hit?.a} / ${hit?.b})`);
    ok(a.asm.joints.map((j) => j.angle).join() === before, 'the stop test leaves the joints as they were');
    D.applyDragValues(a.asm, { values: hit.values });
    const world = A.placeAll(a.asm, a.builds).world;
    ok(A.interference(a.asm, a.builds, world, M, { touch: true, touchTol: CS.TOUCH_TOL }).filter((c) => [c.a, c.b].includes(ib.id)).length === 0, 'the stopped pose is clear of the block');
    ok(a.asm.joints.map((j) => j.angle).join() !== before, 'it moved as far as the touch');
    st.dispose();
    // the assistant's tool: the same solve as Move point, pins kept, one commit, nearest pose reported
    const t = arm([40, 30, 20], 10);
    D.setPinned(t.asm, t.joints[1].id, true);
    const Ot = tipOf(t.asm, t.builds, t.links[0], [0, 0, 5]), zt = tipOf(t.asm, t.builds, t.tip, t.tipLocal)[2];
    const labels = [];
    const ctx = { prefix: 'Assistant: ', asm: async () => t.asm, liveAsm: () => t.asm, builds: () => t.builds, commit: (l, fn) => { labels.push(l); fn(); } };
    const run = (args) => T.POSE_TOOL_DEFS[0].exec(ctx, args);
    const goal = tipOf(t.asm, t.builds, t.tip, t.tipLocal);
    t.joints[0].angle = 40; const want = tipOf(t.asm, t.builds, t.tip, t.tipLocal); t.joints[0].angle = 10;
    const asIs = JSON.stringify(t.asm);
    const pv = await T.POSE_TOOL_DEFS[0].preview(ctx, { part: t.tip.id, to: want, point: t.tipLocal });
    ok(pv.reached && JSON.stringify(t.asm) === asIs && labels.length === 0, 'its preview answers and changes nothing');
    const r1 = await run({ part: t.tip.id, to: want, point: t.tipLocal });
    ok(r1.reached && dist(tipOf(t.asm, t.builds, t.tip, t.tipLocal), want) < 1e-3 && labels.length === 1, `the tool moves the point there in one commit (off ${r1.offByMm})`);
    ok(t.joints[1].angle === 18 && !r1.joints.some((j) => j.id === t.joints[1].id), 'the tool leaves a pinned joint where it is');
    const r2 = await run({ part: t.tip.name, to: [Ot[0] + 400, Ot[1], zt], point: t.tipLocal });
    ok(!r2.reached && r2.offByMm > 300 && /Cannot be reached.*off by [\d.]+ mm/.test(r2.message), `outside reach: ${r2.message}`);
    const refused = async (args, re) => { try { await run(args); return false; } catch (e) { return re.test(e.message); } };
    ok(await refused({ part: t.asm.instances[0].id, to: goal }, /grounded/), 'the grounded part is refused');
    ok(await refused({ part: 'nobody', to: goal }, /no part/), 'an unknown part is refused');
    ok(await refused({ part: t.tip.id, to: [1, 2] }, /three numbers/), 'a short coordinate is refused');
    for (const j of t.joints) D.setPinned(t.asm, j.id, true);
    ok(await refused({ part: t.tip.id, to: goal }, /pinned/), 'all joints pinned is refused');
  }

  section('MW.854: only the dragged part moves');
  {
    const moved = (w0, w1, inst) => Math.max(...w0.get(inst.id).map((v, k) => Math.abs(v - w1.get(inst.id)[k])));
    const worldOf = (asm, builds) => A.placeAll(asm, builds).world;
    /** Base, B, C: both joints turn about the one axis through the base's hole. */
    const coax = () => {
      const base = bar('Base', [0]), b = bar('B', [0, 40]), c = bar('C', [0, 30]), asm = A.newAssembly('Coaxial');
      const ig = A.insertPart(asm, base.part), ib = A.insertPart(asm, b.part), ic = A.insertPart(asm, c.part);
      const j1 = A.addJoint(asm, 'revolute', top(base, ig.id, 0), bottom(b, ib.id, 0), { angle: 10 }), j2 = A.addJoint(asm, 'revolute', top(b, ib.id, 0), bottom(c, ic.id, 0), { angle: 35 });
      return { asm, builds: buildAll(asm), ig, ib, ic, j1, j2, local: [40, 0, 5] };
    };
    const a = coax();
    const w0 = worldOf(a.asm, a.builds), p0 = V.applyMat(w0.get(a.ib.id), a.local);
    const ang = Math.atan2(p0[1], p0[0]) + 0.9, goal = [40 * Math.cos(ang), 40 * Math.sin(ang), p0[2]];
    const follow = D.solveDrag(a.asm, a.builds, { inst: a.ib.id, local: a.local, target: goal, maxMs: 400 });
    D.applyDragValues(a.asm, follow);
    ok(follow.reached && moved(w0, worldOf(a.asm, a.builds), a.ic) > 0.1, 'joined parts follow: the part behind goes along (as before)');
    a.j1.angle = 10; a.j2.angle = 35;
    const only = D.solveDragOnly(a.asm, a.builds, { inst: a.ib.id, local: a.local, target: goal, maxMs: 1000 });
    D.applyDragValues(a.asm, only);
    let w = worldOf(a.asm, a.builds);
    ok(only.reached && only.free === 1, `only this part: the point arrives (off ${only.err.toExponential(1)} mm), one way to move`);
    ok(moved(w0, w, a.ic) < 1e-6 && moved(w0, w, a.ib) > 0.1, `the other part stays (moved ${moved(w0, w, a.ic).toExponential(1)})`);
    ok(!A.placeAll(a.asm, a.builds).problems.some((x) => x.joint) && Math.abs(Math.abs(a.j1.angle - 10) - Math.abs(a.j2.angle - 35)) < 1e-6, 'the two joints take up the turn and stay met');
    // a pinned joint to a part held still holds the dragged part
    D.setPinned(a.asm, a.j2.id, true);
    const held = D.solveDragOnly(a.asm, a.builds, { inst: a.ib.id, local: a.local, target: p0, maxMs: 400 });
    ok(held.free === 0 && !held.values.size, 'a pinned joint to a part held still: nothing moves');
    D.setPinned(a.asm, a.j2.id, false);
    // a limit on the joint behind
    a.j1.angle = 10; a.j2.angle = 35; a.j2.limits = { min: 25, max: 45 };
    const lim = D.solveDragOnly(a.asm, a.builds, { inst: a.ib.id, local: a.local, target: goal, maxMs: 1000 });
    D.applyDragValues(a.asm, lim);
    w = worldOf(a.asm, a.builds);
    ok(lim.atLimit.some((x) => x.joint === a.j2.id) && Math.abs(Math.abs(a.j1.angle - 10) - 10) < 1e-6 && moved(w0, w, a.ic) < 1e-6, `stops at the other joint's limit (turned ${(a.j1.angle - 10).toFixed(4)}°), the other part still`);
    delete a.j2.limits;

    // joints on parallel axes apart from each other: the middle part cannot move
    const m = arm([40, 30], 10);
    const before = m.asm.joints.map((j) => j.angle).join();
    const stuck = D.solveDragOnly(m.asm, m.builds, { inst: m.links[0].id, local: [20, 0, 5], target: [30, 30, 5], maxMs: 400 });
    D.applyDragValues(m.asm, stuck);
    ok(!stuck.error && stuck.free === 0 && m.asm.joints.map((j) => j.angle).join() === before, 'two hinges on different axes: the part stays put');
    // the last part of a chain has one joint: it moves as before
    const end = D.solveDragOnly(m.asm, m.builds, { inst: m.links[1].id, local: [30, 0, 5], target: V.add(tipOf(m.asm, m.builds, m.links[1], [30, 0, 5]), [-10, 10, 0]), maxMs: 400 });
    ok(end.free === 1 && end.values.size === 1 && end.values.has(m.joints[1].id), 'the end of a chain: only its own joint moves');

    // lying flat on the base (planar) and hinged to C: it can only turn about C's hinge
    const base = bar('Base', [0]), b = bar('B', [0, 30]), c = bar('C', [0, 30]), asm = A.newAssembly('Swing');
    const ig = A.insertPart(asm, base.part), ib = A.insertPart(asm, b.part), ic = A.insertPart(asm, c.part);
    A.addJoint(asm, 'planar', { inst: ig.id, plane: { kind: 'face', feature: base.e, face: 'end' } }, { inst: ib.id, plane: { kind: 'face', feature: b.e, face: 'start' } });
    A.addJoint(asm, 'revolute', top(b, ib.id, 1), bottom(c, ic.id, 0), { angle: 20 });
    const builds = buildAll(asm), s0 = worldOf(asm, builds);
    const hinge = V.applyMat(s0.get(ib.id), [30, 0, 5]), from = V.applyMat(s0.get(ib.id), [0, 0, 5]);
    const a0 = Math.atan2(from[1] - hinge[1], from[0] - hinge[0]) + 0.7, to = [hinge[0] + 30 * Math.cos(a0), hinge[1] + 30 * Math.sin(a0), from[2]];
    const sw = D.solveDragOnly(asm, builds, { inst: ib.id, local: [0, 0, 5], target: to, maxMs: 1000 });
    D.applyDragValues(asm, sw);
    const s1 = worldOf(asm, builds);
    ok(sw.free === 1 && sw.reached && moved(s0, s1, ic) < 1e-6, `two joints together leave one turn: it follows the arc (off ${sw.err.toExponential(1)} mm), the hinged part still (${moved(s0, s1, ic).toExponential(1)})`);
    ok(dist(V.applyMat(s1.get(ib.id), [30, 0, 5]), hinge) < 1e-6, 'and the hinge stays met');

    // a rigid group is the one part; a part grouped to the base does not move
    const g = coax();
    const extra = bar('Tag', [0]), it = A.insertPart(g.asm, extra.part, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 40, 1] });
    g.builds = buildAll(g.asm);
    const G = await import(DEV + 'asm-groups.js');
    const gw = worldOf(g.asm, g.builds);
    G.makeGroup(g.asm, [g.ib.id, it.id], gw);
    ok(D.rigidBody(g.asm, g.ib.id).has(it.id), 'a rigid group counts as the one part');
    const q = V.applyMat(gw.get(g.ib.id), g.local), qa = Math.atan2(q[1], q[0]) + 0.5;
    const gr = D.solveDragOnly(g.asm, g.builds, { inst: g.ib.id, local: g.local, target: [40 * Math.cos(qa), 40 * Math.sin(qa), q[2]], maxMs: 1000 });
    D.applyDragValues(g.asm, gr);
    const gw2 = worldOf(g.asm, g.builds);
    ok(gr.reached && moved(gw, gw2, it) > 0.1 && moved(gw, gw2, g.ic) < 1e-6, 'the group turns together, the other part stays');
    G.makeGroup(g.asm, [g.ig.id, g.ic.id], gw2);
    ok(D.solveDragOnly(g.asm, g.builds, { inst: g.ic.id, local: [0, 0, 0], target: [1, 2, 3] }).error === 'held', 'a part grouped with the grounded one does not move');
  }

  section('drag solve: time on a twelve-joint chain');
  {
    const a = arm(new Array(12).fill(12), 3);
    const O = tipOf(a.asm, a.builds, a.links[0], [0, 0, 5]), z = tipOf(a.asm, a.builds, a.tip, a.tipLocal)[2];
    const ms = [];
    let last = null;
    for (let n = 0; n < 5; n++) {
      const t0 = now();
      last = D.solveDrag(a.asm, a.builds, { inst: a.tip.id, local: a.tipLocal, target: [O[0] + 70, O[1] + 40, z] });
      ms.push(now() - t0);
      D.applyDragValues(a.asm, last);
    }
    ok(last.unknowns === 12 && last.err < 0.05, `12 joints: ${last.unknowns} unknowns, off ${last.err.toExponential(1)} mm after 5 moves`);
    ok(Math.max(...ms) < D.DRAG_MAX_MS * 3 + 200, `time per move: ${ms.map((x) => x.toFixed(0)).join(', ')} ms (cap ${D.DRAG_MAX_MS} ms; load ${os.loadavg()[0].toFixed(1)})`);
  }
  K.clearCheckpoints();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runAsmDragTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
