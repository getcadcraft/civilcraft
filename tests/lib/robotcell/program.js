/* SPDX-License-Identifier: Apache-2.0 */
/**
 * program.js — taught points, a robot program in text and its analysis (0.12 EC.19): the path is sampled and every sample is checked for
 * collisions (robot against cell, tool and itself: cell.js), joint limits and singularities; every move gets a time; the program gets a cycle time.
 *
 * The text (one statement a line, `#` starts a comment, names are case-insensitive):
 *   point NAME joints a1 a2 …        a taught point as joint values: degrees for turning joints, metres for slides, in the robot's joint order
 *   point NAME pose x y z [r p y]    a taught tool point in the cell: metres, and roll pitch yaw in degrees (R = Rz(yaw) Ry(pitch) Rx(roll), the
 *                                    URDF convention); without r p y the orientation is left free. The joint values come from inverse kinematics.
 *   movej NAME [speed N]             joint move, every joint starts and stops together; N percent of the limits (default 100)
 *   movel NAME [speed N]             straight move of the tool point, orientation turning evenly (held when the point has none)
 *   movep NAME [speed N]             a planned move: a collision-free path found by the planner (planner.js), flown as joint moves
 *   out N on|off · waitin N on|off [timeout S] · wait S      cell signals (see plcio.js) and a pause
 *
 *   parseProgram(text, cell) → { points: Map(name → {name, kind, q?, p?, R?, line}), steps: [{op, point?, pct, n, on, s, timeout, line}], problems }
 *   analyzeProgram(cell, prog, opts) → { ok, segments, problems, cycleTime, motionTime, waitTime, finalQ, signalsAssumed }
 *        opts: q0 (start, default all zero), stepRad 0.02 (largest joint step between samples, rad or m), stepM 0.01 (largest tool step on a
 *        straight move), singularBelow 0.01 (smallest singular value of the Jacobian that is still called clear of a singularity), plan {…}
 *        a segment: { line, op, label, t0, T, q0, q1, qs[], ts[], minSigma, collisions[{pair, kind, t, until, samples}], limits[{joint, t, value, lower, upper}],
 *                     singular {t, until, min} | null, reached, at(τ) → q }   (op out / waitin / wait carry n, on, timeout instead)
 * What it does NOT do: it checks SAMPLES, so a piece thinner than the step between samples can be missed (the step is stated in the result and
 * the panel); no distances (clearance), no joint acceleration limit (a URDF has none; cell.jointAccel is a setting), no payload, no controller
 * blending or zones. Joint speeds come from the URDF <limit velocity> (1 rad/s or m/s where it is missing, and that is said).
 * Time model: a move along a path of unit length with the trapezoid profile of Siciliano et al., "Robotics: Modelling, Planning and Control" (2009), §4.2
 * (lib/motion traj.js trapezoid); the speed and acceleration of the path parameter are the smallest the joints and the tool point allow.
 */
import * as M from '../motion/math.js';
import { trapezoid } from '../motion/traj.js';
import { ik } from '../motion/ik.js';
import { planPath } from './planner.js';
import { msg } from './msgs.js';

const D2R = Math.PI / 180;
const isSlide = (j) => j.type === 'prismatic';

export function parseProgram(text, cell) {
  const robot = cell.robot, points = new Map(), steps = [], problems = [];
  const bad = (line, text) => problems.push(M.problem('robotcell.syntax', 'error', msg('rcell.program.syntax', { line, text }), [], { line }));
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1, s = raw.replace(/#.*/, '').trim(); if (!s) return;
    const w = s.split(/\s+/), op = w[0].toLowerCase(), num = (v) => (v !== undefined && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN);
    if (op === 'point') {
      const name = w[1], kind = (w[2] || '').toLowerCase(), v = w.slice(3).map(num);
      if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return bad(line, msg('rcell.program.point.name'));
      if (points.has(name.toLowerCase())) return bad(line, msg('rcell.program.point.dup', { name }));
      if (v.some((x) => Number.isNaN(x))) return bad(line, msg('rcell.program.point.numbers', { name }));
      if (kind === 'joints') {
        if (v.length !== robot.dof) return bad(line, msg('rcell.program.point.jointcount', { name, dof: robot.dof, names: robot.names.join(', '), found: v.length }));
        points.set(name.toLowerCase(), { name, kind, q: v.map((x, k) => (isSlide(robot.dofJoints[k]) ? x : x * D2R)), line });
      } else if (kind === 'pose') {
        if (v.length !== 3 && v.length !== 6) return bad(line, msg('rcell.program.point.pose', { name }));
        points.set(name.toLowerCase(), { name, kind, p: v.slice(0, 3), R: v.length === 6 ? M.rpy(v[3] * D2R, v[4] * D2R, v[5] * D2R) : null, line });
      } else bad(line, msg('rcell.program.point.kind'));
      return;
    }
    if (op === 'movej' || op === 'movel' || op === 'movep') {
      let pct = 100;
      const k = w.findIndex((x, j) => j >= 2 && x.toLowerCase() === 'speed');
      if (k > 0) { pct = num(w[k + 1]); if (!(pct > 0 && pct <= 100)) return bad(line, msg('rcell.program.speed')); }
      if (!w[1]) return bad(line, msg('rcell.program.move.point', { op }));
      steps.push({ op, point: w[1], pct, line }); return;
    }
    if (op === 'out' || op === 'waitin') {
      const n = num(w[1]), on = (w[2] || '').toLowerCase();
      if (!(Number.isInteger(n) && n >= 0 && n < 64)) return bad(line, msg('rcell.program.signal.number', { op }));
      if (on !== 'on' && on !== 'off') return bad(line, msg('rcell.program.signal.state', { op, n }));
      const st = { op, n, on: on === 'on', line };
      if (op === 'waitin') { const t = w.findIndex((x) => x.toLowerCase() === 'timeout'); if (t > 0) { st.timeout = num(w[t + 1]); if (!(st.timeout > 0)) return bad(line, msg('rcell.program.timeout')); } }
      steps.push(st); return;
    }
    if (op === 'wait') { const t = num(w[1]); if (!(t >= 0)) return bad(line, msg('rcell.program.wait')); steps.push({ op, s: t, line }); return; }
    bad(line, msg('rcell.program.unknown', { word: w[0] }));
  });
  for (const st of steps) if (st.point && !points.has(st.point.toLowerCase())) problems.push(M.problem('robotcell.point', 'error', msg('rcell.program.point.undefined', { line: st.line, name: st.point }), [], { line: st.line }));
  return { points, steps, problems };
}

/** Smallest singular value of the Jacobian of the tool point (position rows only for an arm with fewer than six joints, as lib/motion checkConfig). */
export function sigmaMin(cell, q) {
  const robot = cell.robot, Jf = robot.jacobian(q, cell.toolLink, cell.toolOffset, cell.base), J = robot.dof >= 6 ? Jf : Jf.slice(0, 3);
  const sv = M.singularValues(J), s = sv.slice(0, Math.min(J.length, robot.dof));
  return s.length ? s[s.length - 1] : Infinity;
}
const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);

/** Inverse of the monotone path parameter: the first time at which it reaches u. */
function timeOf(uAt, T, u) {
  if (u <= 0) return 0; if (u >= 1) return T;
  let lo = 0, hi = T; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (uAt(m) < u) lo = m; else hi = m; }
  return hi;
}

export function analyzeProgram(cell, prog, opts = {}) {
  const robot = cell.robot, n = robot.dof, lim = robot.limits(), problems = [...(prog.problems || [])];
  const stepRad = opts.stepRad ?? 0.02, stepM = opts.stepM ?? 0.01, singularBelow = opts.singularBelow ?? 0.01;
  const vlim = robot.dofJoints.map((j) => (j.limit && j.limit.velocity > 0 ? j.limit.velocity : 1));
  const noVel = robot.dofJoints.filter((j) => !(j.limit && j.limit.velocity > 0)).map((j) => j.name);
  if (noVel.length) problems.push(M.problem('robotcell.velocity', 'note', msg('rcell.program.velocity', { names: noVel.join(', ') }), noVel.map((id) => ({ id }))));
  const segments = [];
  let q = (opts.q0 || new Array(n).fill(0)).slice(), t = 0, motionTime = 0, waitTime = 0, signals = false;
  const hasOut = prog.steps.some((s) => s.op === 'waitin'); if (hasOut) signals = true;

  // the start itself
  const checkSample = (seg, qq, tt) => {
    for (const c of cell.collisions(qq)) {
      const key = c.pair.join(' | '); let e = seg._c.get(key);
      if (!e) { e = { pair: c.pair, kind: c.kind, t: tt, until: tt, samples: 0 }; seg._c.set(key, e); seg.collisions.push(e); }
      e.until = tt; e.samples++;
    }
    qq.forEach((v, i) => { if (v < lim[i].lower - 1e-9 || v > lim[i].upper + 1e-9) { let e = seg._l.get(i); if (!e) { e = { joint: robot.names[i], t: tt, value: v, lower: lim[i].lower, upper: lim[i].upper }; seg._l.set(i, e); seg.limits.push(e); } } });
    const s = sigmaMin(cell, qq); if (s < seg.minSigma) seg.minSigma = s;
    if (s < singularBelow) { if (!seg.singular) seg.singular = { t: tt, until: tt, min: s }; seg.singular.until = tt; seg.singular.min = Math.min(seg.singular.min, s); }
  };
  const newSeg = (step, op, label) => ({ line: step.line, op, label, t0: t, T: 0, q0: q.slice(), q1: q.slice(), qs: [], ts: [], minSigma: Infinity, collisions: [], limits: [], singular: null, reached: true, _c: new Map(), _l: new Map() });
  const finish = (seg) => {
    delete seg._c; delete seg._l;
    for (const c of seg.collisions) problems.push(M.problem('robotcell.collision', 'error', msg(c.samples > 1 ? 'rcell.program.collision.samples' : 'rcell.program.collision', { line: seg.line, label: seg.label, a: c.pair[0], b: c.pair[1], kind: c.kind, t: c.t.toFixed(2), samples: c.samples }), c.pair.map((id) => ({ id })), { line: seg.line, t: seg.t0 + c.t }));
    for (const l of seg.limits) problems.push(M.problem('robotcell.limit', 'warning', msg('rcell.program.limit', { line: seg.line, label: seg.label, joint: l.joint, value: l.value.toFixed(4), lower: l.lower, upper: l.upper }), [{ id: l.joint }], { line: seg.line, t: seg.t0 + l.t }));
    if (seg.singular) problems.push(M.problem('robotcell.singular', 'warning', msg('rcell.program.singular', { line: seg.line, label: seg.label, min: seg.singular.min.toExponential(2), limit: singularBelow, from: seg.singular.t.toFixed(2), to: seg.singular.until.toFixed(2) }), [], { line: seg.line, t: seg.t0 + seg.singular.t }));
    segments.push(seg);
  };
  const motion = (seg, qs, uAt, T) => {
    seg.T = T; seg.qs = qs; seg.ts = qs.map((_, k) => timeOf(uAt, T, qs.length > 1 ? k / (qs.length - 1) : 1));
    seg.at = (tau) => { if (qs.length === 1) return qs[0].slice(); const u = Math.min(1, Math.max(0, uAt(Math.min(Math.max(tau, 0), T)))), f = u * (qs.length - 1), k = Math.min(qs.length - 2, Math.floor(f)); return lerp(qs[k], qs[k + 1], f - k); };
    seg.q1 = qs[qs.length - 1].slice(); qs.forEach((qq, k) => checkSample(seg, qq, seg.ts[k]));
    t += T; motionTime += T; q = seg.q1.slice();
  };
  const joint = (step, label, qa, qb, pct, planned) => {
    const seg = newSeg(step, 'movej', label), d = qa.map((v, i) => Math.abs(qb[i] - v)), big = Math.max(0, ...d), k = pct / 100;
    seg.planned = !!planned;
    if (big < 1e-12) { motion(seg, [qa.slice()], () => 1, 0); finish(seg); return; }
    const ns = Math.max(1, Math.ceil(big / stepRad)), qs = []; for (let i = 0; i <= ns; i++) qs.push(lerp(qa, qb, i / ns));
    let vs = Infinity, as = Infinity; d.forEach((x, i) => { if (x > 1e-12) { vs = Math.min(vs, vlim[i] * k / x); as = Math.min(as, cell.jointAccel * k / x); } });
    const prof = trapezoid(1, vs, as); motion(seg, qs, (tau) => prof.at(tau).x, prof.T); finish(seg);
  };
  const pointQ = (step, p, seed) => {
    if (p.kind === 'joints') return p.q.slice();
    const r = ik(robot, cell.toolLink, robot.dof >= 6 && p.R ? { p: p.p, R: p.R } : { p: p.p }, seed, { local: cell.toolOffset, base: cell.base });
    if (!r.ok) { problems.push(M.problem('robotcell.unreachable', 'error', msg('rcell.program.unreachable', { line: step.line, name: p.name, short: r.error.pos.toExponential(2) }), [], { line: step.line })); return null; }
    return r.q;
  };
  const start = { line: 0, label: 'start' }; { const seg = newSeg(start, 'start', 'start'); seg.qs = [q.slice()]; seg.ts = [0]; checkSample(seg, q, 0); finish(seg); }

  for (const st of prog.steps) {
    if (st.op === 'out' || st.op === 'waitin') { const seg = newSeg(st, st.op, st.op + ' ' + st.n + ' ' + (st.on ? 'on' : 'off')); seg.n = st.n; seg.on = st.on; seg.timeout = st.timeout; delete seg._c; delete seg._l; segments.push(seg); continue; }
    if (st.op === 'wait') { const seg = newSeg(st, 'wait', 'wait ' + st.s + ' s'); seg.T = st.s; seg.at = () => q.slice(); delete seg._c; delete seg._l; segments.push(seg); t += st.s; waitTime += st.s; continue; }
    const p = prog.points.get(st.point.toLowerCase()); if (!p) continue;
    const label = st.op + ' ' + p.name, qt = pointQ(st, p, q); if (!qt) continue;
    if (st.op === 'movej') joint(st, label, q, qt, st.pct, false);
    else if (st.op === 'movep') {
      const r = planPath(cell, q, qt, opts.plan || {});
      if (!r.ok) { problems.push(M.problem('robotcell.plan', 'error', msg('rcell.program.plan', { line: st.line, name: p.name, reason: r.problems.map((x) => x.text).join(' ') }), [], { line: st.line })); continue; }
      for (let i = 1; i < r.path.length; i++) joint(st, msg('rcell.program.leg', { label, i, n: r.path.length - 1 }), r.path[i - 1], r.path[i], st.pct, true);
    } else linear(st, label, p, qt);
  }
  function linear(st, label, p, qt) {
    const seg = newSeg(st, 'movel', label), T0 = robot.pose(q, cell.toolLink, cell.base), pA = M.T_apply(T0, cell.toolOffset), RA = T0.R;
    let pB, RB;
    if (p.kind === 'pose') { pB = p.p; RB = p.R && robot.dof >= 6 ? p.R : RA; }
    else { const T1 = robot.pose(qt, cell.toolLink, cell.base); pB = M.T_apply(T1, cell.toolOffset); RB = robot.dof >= 6 ? T1.R : RA; }
    const L = Math.hypot(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]), rv = M.rotvec(M.mmul(RB, M.mT(RA))), ang = Math.hypot(rv[0], rv[1], rv[2]);
    const ns = Math.max(2, Math.ceil(L / stepM), Math.ceil(ang / 0.05)), qs = [q.slice()], ax = ang > 1e-12 ? rv.map((x) => x / ang) : [0, 0, 1];
    let cur = q.slice(), maxRate = new Array(n).fill(0), ok = true;
    for (let k = 1; k <= ns; k++) {
      const u = k / ns, pk = [pA[0] + (pB[0] - pA[0]) * u, pA[1] + (pB[1] - pA[1]) * u, pA[2] + (pB[2] - pA[2]) * u], target = robot.dof >= 6 ? { p: pk, R: M.mmul(M.axisAngle(ax, ang * u), RA) } : { p: pk };
      let r = ik(robot, cell.toolLink, target, cur, { local: cell.toolOffset, base: cell.base });
      if (!r.ok) r = ik(robot, cell.toolLink, target, cur, { local: cell.toolOffset, base: cell.base, limits: false });   // reached only past a joint limit: keep going and report it
      if (!r.ok) { problems.push(M.problem('robotcell.unreachable', 'error', msg('rcell.program.straight', { line: st.line, label, pct: (u * 100).toFixed(0) }), [], { line: st.line })); ok = false; break; }
      const dq = r.q.map((v, i) => Math.abs(v - cur[i])); dq.forEach((x, i) => { maxRate[i] = Math.max(maxRate[i], x * ns); });
      if (Math.max(...dq) > 0.5) problems.push(M.problem('robotcell.jump', 'warning', msg('rcell.program.jump', { line: st.line, label, turn: Math.max(...dq).toFixed(2) }), [], { line: st.line }));
      cur = r.q; qs.push(cur);
    }
    if (!ok) { seg.reached = false; seg.qs = [q.slice()]; seg.ts = [0]; seg.at = () => q.slice(); checkSample(seg, q, 0); finish(seg); return; }
    const k = st.pct / 100; let vs = Infinity, as = Infinity;
    if (L > 1e-9) { vs = Math.min(vs, cell.tcp.v * k / L); as = Math.min(as, cell.tcp.a * k / L); }
    if (ang > 1e-9) { vs = Math.min(vs, cell.tcp.w * k / ang); as = Math.min(as, cell.tcp.wa * k / ang); }
    let vj = Infinity; maxRate.forEach((x, i) => { if (x > 1e-12) vj = Math.min(vj, vlim[i] * k / x); });
    if (vj < vs) vs = vj;   // slowed by a joint speed limit
    if (!Number.isFinite(vs)) { motion(seg, [q.slice()], () => 1, 0); finish(seg); return; }
    const prof = trapezoid(1, vs, Number.isFinite(as) ? as : vs * 4); motion(seg, qs, (tau) => prof.at(tau).x, prof.T); finish(seg);
  }
  const ok = !problems.some((p) => p.severity === 'error');
  return { ok, segments, problems, cycleTime: t, motionTime, waitTime, finalQ: q, signalsAssumed: signals, stepRad, stepM, singularBelow, pairs: cell.pairCount };
}

/** The analysis without functions, for JSON. */
export function summary(a) {
  return { ok: a.ok, cycleTime: a.cycleTime, motionTime: a.motionTime, waitTime: a.waitTime, signalsAssumed: a.signalsAssumed, stepRad: a.stepRad, stepM: a.stepM, singularBelow: a.singularBelow,
    segments: a.segments.map(({ at, ...s }) => ({ ...s, qs: undefined, ts: undefined, samples: s.qs ? s.qs.length : 0 })), problems: a.problems };
}
