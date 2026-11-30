/* SPDX-License-Identifier: Apache-2.0 */
/**
 * planner.js — a collision-free joint-space path between two configurations (0.12 EC.19).
 * RRT-Connect: two trees grown from start and goal, each step toward a random configuration, then greedily toward the other tree's newest node
 * (Kuffner and LaValle, "RRT-Connect: an efficient approach to single-query path planning", ICRA 2000), then random shortcutting of the path.
 * Joint limits bound the random samples (a turning joint without limits samples [-pi, pi]; a slide without limits samples 1 m either side of the start and goal).
 * Edges are checked at `res` (default 0.03 rad) steps, so, as in program.js, a piece thinner than the step can be missed; the result carries `res`.
 *
 *   planPath(cell, qa, qb, {seed = 1, maxIter = 4000, step = 0.2, res = 0.03, shortcut = 200}) → {ok, path: [q, …], iterations, direct, res, problems}
 * The random numbers come from a seeded generator (mulberry32), so the same cell, ends and seed give the same path. DOM-free.
 */
import { problem } from '../motion/math.js';
import { msg } from './msgs.js';

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

export function planPath(cell, qa, qb, { seed = 1, maxIter = 4000, step = 0.2, res = 0.03, shortcut = 200 } = {}) {
  const robot = cell.robot, n = robot.dof, lim = robot.limits(), rand = rng(seed), problems = [];
  const lo = lim.map((l, i) => (Number.isFinite(l.lower) ? l.lower : robot.dofJoints[i].type === 'prismatic' ? Math.min(qa[i], qb[i]) - 1 : -Math.PI));
  const hi = lim.map((l, i) => (Number.isFinite(l.upper) ? l.upper : robot.dofJoints[i].type === 'prismatic' ? Math.max(qa[i], qb[i]) + 1 : Math.PI));
  const fail = (code, text) => { problems.push(problem(code, 'error', text)); return { ok: false, path: [], iterations: 0, direct: false, res, problems }; };
  if (cell.collides(qa)) return fail('robotcell.plan.start', msg('rcell.plan.start'));
  if (cell.collides(qb)) return fail('robotcell.plan.goal', msg('rcell.plan.goal'));
  const outside = (q) => q.findIndex((v, i) => v < lo[i] - 1e-9 || v > hi[i] + 1e-9);
  if (outside(qa) >= 0 || outside(qb) >= 0) return fail('robotcell.plan.limit', msg('rcell.plan.limit'));
  const free = (a, b) => {   // the interior of the straight joint-space edge a to b, then b itself
    const big = Math.max(...a.map((v, i) => Math.abs(b[i] - v))), k = Math.max(1, Math.ceil(big / res));
    for (let s = 1; s <= k; s++) if (cell.collides(a.map((v, i) => v + (b[i] - v) * s / k))) return false;
    return true;
  };
  if (free(qa, qb)) return { ok: true, path: [qa.slice(), qb.slice()], iterations: 0, direct: true, res, problems };
  const S = [{ q: qa.slice(), p: -1 }], G = [{ q: qb.slice(), p: -1 }];
  const nearest = (T, q) => { let b = 0, bd = Infinity; for (let i = 0; i < T.length; i++) { const d = dist(T[i].q, q); if (d < bd) { bd = d; b = i; } } return b; };
  const toward = (from, to) => { const d = dist(from, to); if (d <= step) return to.slice(); return from.map((v, i) => v + (to[i] - v) * step / d); };
  const extend = (T, q) => { const i = nearest(T, q), qn = toward(T[i].q, q); if (!free(T[i].q, qn)) return null; T.push({ q: qn, p: i }); return T.length - 1; };
  let it = 0, meet = null;
  for (; it < maxIter && !meet; it++) {
    const flip = it % 2 === 1, grow = flip ? G : S, other = flip ? S : G, qr = lo.map((l, i) => l + (hi[i] - l) * rand()), ia = extend(grow, qr);
    if (ia === null) continue;
    let prev = nearest(other, grow[ia].q);
    for (;;) {   // connect: keep stepping the other tree toward the new node until blocked or reached
      const qn = toward(other[prev].q, grow[ia].q); if (!free(other[prev].q, qn)) break;
      other.push({ q: qn, p: prev }); prev = other.length - 1;
      if (dist(qn, grow[ia].q) < 1e-12) { meet = flip ? { s: prev, g: ia } : { s: ia, g: prev }; break; }
    }
  }
  if (!meet) return fail('robotcell.plan.none', msg('rcell.plan.none', { tries: maxIter }));
  const chain = (T, i) => { const out = []; for (let k = i; k >= 0; k = T[k].p) out.push(T[k].q); return out; };
  let path = [...chain(S, meet.s).reverse(), ...chain(G, meet.g).slice(1)];
  if (dist(path[path.length - 1], qb) > 1e-9) path.push(qb.slice());
  for (let s = 0; s < shortcut && path.length > 2; s++) {
    let i = Math.floor(rand() * (path.length - 1)), j = Math.floor(rand() * (path.length - 1)) + 1; if (i > j) [i, j] = [j, i];
    if (j - i < 2) continue;
    if (free(path[i], path[j])) path = [...path.slice(0, i + 1), ...path.slice(j)];
  }
  return { ok: true, path, iterations: it, direct: false, res, problems };
}
