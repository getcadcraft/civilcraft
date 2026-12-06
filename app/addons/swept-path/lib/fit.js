/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fit.js — Fit mode (SW.3): from one pose to another, a sequence of forward and reverse pieces (arcs at the vehicle's tightest steering, and straights).
 *
 *   fit(vehicle, from, to, { units, lock, step, cuspCost, envelope }) → { ok, legs, cusps, length, error: { position, heading }, notes, ...run-shaped result }
 *     vehicle  a clean road or aircraft vehicle (pack units, metres); no trailers (a trailer's state cannot be carried from one leg to the next, so it is refused, said)
 *     from, to {x, y, heading} in project units, heading in DEGREES, anticlockwise from +x; the pose is the REAR axle centre (an aircraft: the main gear)
 *     lock     the share of the steering lock the plan uses (default 0.95: the plan keeps a margin inside the limit)
 *
 * The plan (a geometric search, no randomness): a turn at the tightest radius rho = wheelbase / tan(lock x maxSteer) is a circle; the two turning circles at the start
 * pose and the two at the goal give every "arc, straight, arc" path (the four common tangents, a straight forward or backward) and, where the circles are within 4 rho of each
 * other, every "arc, arc, arc" path (a middle circle touching both); each arc is driven forward or in reverse (all eight gear choices); the shortest that arrives
 * is kept. That is the family of Reeds and Shepp (1990) restricted to the words CSC and CCC; their optimum sometimes needs four or five pieces (CCSC, CCCC, CCSCC),
 * which this does not search: the answer is then a valid sequence that can be a little longer than the optimum, never a wrong one. Every candidate is walked from the
 * start pose by the plain bicycle step before it is kept, so a formula slip cannot give a path that misses the goal.
 *
 * The check: each leg (a run of pieces in one gear) is then driven through the ONE swept path solver (run(): the front axle follows the path forward, the rear axle in reverse)
 * and the pose the solver ends on is compared to the goal. error is what the SOLVER reached, not what the plan intended; a step too coarse shows there.
 * The pieces joining legs are cusps: the vehicle stops there and changes gear; nothing in this file knows the ground, so the plan is geometry only (clearance is checked after, like any run).
 */
import { toUnits } from './vehicle.js';
import { msg } from './messages.js';
import { run } from './run.js';
import { sweptEnvelope } from './envelope.js';

const D2R = Math.PI / 180, TAU = 2 * Math.PI, EPS = 1e-9;
const mod2pi = (a) => { let v = a % TAU; if (v < 0) v += TAU; return v > TAU - 1e-9 ? 0 : v; };
const wrap = (a) => { let v = a % TAU; if (v > Math.PI) v -= TAU; if (v < -Math.PI) v += TAU; return v; };
const nrm = (th) => ({ x: -Math.sin(th), y: Math.cos(th) });   // the left normal of a heading

/** A vehicle's own tightest radius of the rear axle, from its lock (a bicycle: rho = wheelbase / tan(steer)). */
export function turningRadius(wheelbase, maxSteerDeg, lock = 0.95) { return wheelbase / Math.tan(maxSteerDeg * D2R * lock); }

/** Walk the pieces from a pose with the plain bicycle step. A piece: { kind 'arc'|'line', gear ±1, side ±1 (arc), len }. */
export function walk(pose, pieces, rho) {
  let p = { x: pose.x, y: pose.y, th: pose.th };
  for (const q of pieces) {
    if (q.kind === 'line') p = { x: p.x + q.gear * q.len * Math.cos(p.th), y: p.y + q.gear * q.len * Math.sin(p.th), th: p.th };
    else {
      const n = nrm(p.th), c = { x: p.x + rho * q.side * n.x, y: p.y + rho * q.side * n.y };
      const th = p.th + (q.gear * q.side * q.len) / rho, m = nrm(th);
      p = { x: c.x - rho * q.side * m.x, y: c.y - rho * q.side * m.y, th };
    }
  }
  return p;
}

/** Every valid CSC / CCC plan, as pieces. */
export function plans(from, to, rho) {
  const out = [];
  const keep = (list) => {
    const pcs = list.filter((q) => q.len > 1e-9);
    const end = walk(from, pcs, rho);
    if (Math.hypot(end.x - to.x, end.y - to.y) > 1e-6 * Math.max(1, rho) || Math.abs(wrap(end.th - to.th)) > 1e-6) return;
    let cusps = 0; for (let i = 1; i < pcs.length; i++) if (pcs[i].gear !== pcs[i - 1].gear) cusps++;
    out.push({ pieces: pcs, length: pcs.reduce((m, q) => m + q.len, 0), cusps });
  };
  const centre = (p, side) => ({ x: p.x + rho * side * nrm(p.th).x, y: p.y + rho * side * nrm(p.th).y });
  const arc = (side, g, a0, a1) => ({ kind: 'arc', side, gear: g, len: rho * mod2pi(g * side * (a1 - a0)) });
  // arc, straight, arc
  for (const s1 of [1, -1]) for (const s3 of [1, -1]) {
    const c1 = centre(from, s1), c3 = centre(to, s3), dx = c3.x - c1.x, dy = c3.y - c1.y, d = Math.hypot(dx, dy), al = Math.atan2(dy, dx);
    const heads = [];   // [heading on the straight, signed straight length]
    if (s1 === s3) {
      if (d < EPS) heads.push([from.th, 0]); else { heads.push([al, d]); heads.push([al + Math.PI, -d]); }
    } else if (d >= 2 * rho - EPS) {
      const l = Math.sqrt(Math.max(0, d * d - 4 * rho * rho));
      for (const sg of [1, -1]) heads.push([al - Math.atan2(-2 * s1 * rho, sg * l), sg * l]);
    }
    for (const [h, sl] of heads) for (const g1 of [1, -1]) for (const g3 of [1, -1]) {
      keep([arc(s1, g1, from.th, h), { kind: 'line', gear: sl >= 0 ? 1 : -1, len: Math.abs(sl) }, arc(s3, g3, h, to.th)]);
    }
  }
  // arc, arc, arc: the middle circle touches both
  for (const s1 of [1, -1]) {
    const c1 = centre(from, s1), c3 = centre(to, s1), dx = c3.x - c1.x, dy = c3.y - c1.y, d = Math.hypot(dx, dy);
    if (d < EPS || d > 4 * rho + EPS) continue;
    const hgt = Math.sqrt(Math.max(0, 4 * rho * rho - (d / 2) * (d / 2))), mx = (c1.x + c3.x) / 2, my = (c1.y + c3.y) / 2;
    for (const sg of [1, -1]) {
      const c2 = { x: mx - sg * hgt * dy / d, y: my + sg * hgt * dx / d };
      const t12 = { x: (c1.x + c2.x) / 2, y: (c1.y + c2.y) / 2 }, t23 = { x: (c2.x + c3.x) / 2, y: (c2.y + c3.y) / 2 };
      const head = (side, c, t) => { const n = { x: side * (c.x - t.x) / rho, y: side * (c.y - t.y) / rho }; return Math.atan2(-n.x, n.y); };
      const h12 = head(s1, c1, t12), h23 = head(-s1, c2, t23);
      for (const g1 of [1, -1]) for (const g2 of [1, -1]) for (const g3 of [1, -1]) keep([arc(s1, g1, from.th, h12), arc(-s1, g2, h12, h23), arc(s1, g3, h23, to.th)]);
    }
  }
  return out;
}

/** The shortest plan (a cusp costs cuspCost x rho more, default a hair, so equal lengths prefer fewer gear changes). */
export function plan(from, to, rho, { cuspCost = 1e-6 } = {}) {
  const all = plans(from, to, rho);
  if (!all.length) return null;
  const cost = (p) => p.length + cuspCost * rho * p.cusps;
  return all.reduce((a, b) => (cost(b) < cost(a) - 1e-12 ? b : a));
}

/** The pieces of a plan grouped by gear: [{ gear, pieces, length }]. */
export function legsOf(pieces) {
  const legs = [];
  for (const q of pieces) { const l = legs[legs.length - 1]; if (l && l.gear === q.gear) { l.pieces.push(q); l.length += q.len; } else legs.push({ gear: q.gear, pieces: [q], length: q.len }); }
  return legs;
}

const fail = (m) => ({ ok: false, error: m, legs: [], cusps: 0, length: 0, notes: [m], frames: [], traces: [], steer: [], maxSteer: 0, maxArt: [], problems: [], envelope: null });

/** The path a leg is handed to the solver as: reverse = the rear axle's own travel; forward = the front axle's, with a short straight lead-in so the solver's straight start is the true pose. */
function legPath(pose, leg, rho, wheelbase, eps) {
  const rear = [{ x: pose.x, y: pose.y, th: pose.th }];
  let p = rear[0];
  const pts = [];
  const at = (q, off) => ({ x: q.x + off * Math.cos(q.th), y: q.y + off * Math.sin(q.th) });
  const off = leg.gear > 0 ? wheelbase : 0;
  const place = (q) => at(q, off);
  if (leg.gear > 0) { const a = place(p); pts.push({ x: a.x - eps * Math.cos(p.th), y: a.y - eps * Math.sin(p.th) }); }
  pts.push(place(p));
  for (const q of leg.pieces) {
    const next = walk(p, [q], rho);
    const sweep = q.kind === 'arc' ? (q.gear * q.side * q.len) / rho : 0;
    if (q.kind === 'arc' && Math.abs(sweep) > 1e-12) pts[pts.length - 1].b = Math.tan(sweep / 4);
    pts.push(place(next));
    p = next;
  }
  return { pts, end: p };
}

export function fit(vehicle, from, to, opts = {}) {
  const units = opts.units === 'ft' ? 'ft' : 'm';
  if (!vehicle || (vehicle.kind !== 'road' && vehicle.kind !== 'aircraft')) return fail(msg('sp.lib.fit.kind'));
  if (vehicle.kind === 'road' && vehicle.trailers && vehicle.trailers.length) return fail(msg('sp.lib.fit.trailers'));
  const ok = (p) => p && [p.x, p.y, p.heading].every(Number.isFinite);
  if (!ok(from) || !ok(to)) return fail(msg('sp.lib.fit.poses'));
  const u = toUnits(vehicle, units);
  const wb = u.kind === 'road' ? u.wheelbase : u.noseToMain, lockDeg = u.kind === 'road' ? u.maxSteer : u.maxNoseSteer;
  if (!(wb > 0) || !(lockDeg > 0)) return fail(msg('sp.lib.fit.lock'));
  const lock = opts.lock > 0 && opts.lock <= 1 ? opts.lock : 0.95;
  const rho = turningRadius(wb, lockDeg, lock);
  const a = { x: from.x, y: from.y, th: from.heading * D2R }, b = { x: to.x, y: to.y, th: to.heading * D2R };
  const best = plan(a, b, rho, { cuspCost: opts.cuspCost });
  if (!best) return fail(msg('sp.lib.fit.none'));
  const legs = legsOf(best.pieces);
  const step = opts.step > 0 ? opts.step : Math.max(1e-3, wb / 40), eps = step / 2;
  const frames = [], traces = new Map(), steer = [], problems = [];
  let pose = a, off = 0, maxSteer = 0;
  const bodyPose = (f, i = 0) => { const B = f.bodies[i], t = Math.atan2(B[1].y - B[0].y, B[1].x - B[0].x), bx = (B[0].x + B[3].x) / 2, by = (B[0].y + B[3].y) / 2; return { x: bx + (u.kind === 'road' ? u.rear : Math.max(0, u.length - u.noseToNose - u.noseToMain)) * Math.cos(t), y: by + (u.kind === 'road' ? u.rear : Math.max(0, u.length - u.noseToNose - u.noseToMain)) * Math.sin(t), th: t }; };
  let last = a;
  const rep = [];
  for (const leg of legs) {
    const lp = legPath(pose, leg, rho, wb, eps);
    const res = run(vehicle, lp.pts, { units, mode: leg.gear > 0 ? 'forward' : 'reverse', step, envelope: false });
    if (!res.ok) return fail(res.error || msg('sp.lib.run.too_short'));
    const skip = leg.gear > 0 ? 1 : 0;   // the forward lead-in's start frame sits one half step behind the pose
    // the solver counts the FRONT axle's path going forward (longer than the rear axle's on a curve): s is rescaled to the rear axle's planned length so it reads as the distance driven
    const sEnd = Math.max(1e-12, res.frames[res.frames.length - 1].s - (skip ? eps : 0)), k = leg.length / sEnd, sOf = (x) => off + Math.max(0, x - (skip ? eps : 0)) * k;
    res.frames.slice(skip).forEach((f) => frames.push({ ...f, s: sOf(f.s), gear: leg.gear }));
    res.steer.slice(skip).forEach((x) => steer.push(x));
    for (const tr of res.traces) { const list = traces.get(tr.name) || []; list.push(...tr.pts.slice(skip)); traces.set(tr.name, list); }
    for (const pr of res.problems) problems.push({ ...pr, s: sOf(pr.s), leg: rep.length + 1 });
    maxSteer = Math.max(maxSteer, res.maxSteer);
    const lf = res.frames[res.frames.length - 1];
    last = bodyPose(lf);
    rep.push({ gear: leg.gear, length: leg.length, planned: lp.end, reached: last });
    off += leg.length;
    pose = lp.end;   // the next leg starts from the PLANNED pose: the solver's own end is reported, not chained (a tiny solver step error would otherwise pile up)
  }
  const error = { position: Math.hypot(last.x - b.x, last.y - b.y), heading: Math.abs(wrap(last.th - b.th)) / D2R };
  const env = opts.envelope === false ? null : sweptEnvelope(frames.flatMap((f) => f.bodies), { cell: opts.cell || null, tol: opts.tol || null });
  const notes = [];
  if (best.pieces.length === 0) notes.push(msg('sp.lib.fit.same'));
  return {
    kind: vehicle.kind === 'road' ? 'road' : 'aircraft', ok: true, fit: true, rho, lock, legs: legs.map((l, i) => ({ gear: l.gear, length: l.length, pieces: l.pieces, reached: rep[i].reached })), cusps: legs.length - 1,
    from: a, to: b, error, frames, traces: [...traces].map(([name, pts]) => ({ name, pts })), steer, maxSteer, maxArt: [], problems, length: best.length, envelope: env,
    limit: { steer: lockDeg, art: [] }, notes,
    path: frames.map((f) => { const p = bodyPose(f); return { x: p.x, y: p.y }; }),
  };
}
