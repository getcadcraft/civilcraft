/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — the errors and reasons here are read by the person's script (tools and tests), not shown as an app's own words. */
/**
 * episode.js — a jointed tree driven one small time step at a time: start, push, read, repeat. For a balance controller or a training
 * program. DOM-free. The physics is dynamics.js forwardDynamics with one fixed RK4 step per step; link poses are Robot.fk. SI units.
 *
 *   const e = episode(robot, { dt = 0.002, gravity, limits = true });
 *   e.reset({ q: { joint: value }, qd: { joint: speed }, noise = 0, seed = 1 }) → obs
 *   e.step({ joint: effort }, { steps = 1 }) → { obs, time, limited: [joint names], ok, reason? }
 *   e.observe() → obs = { time, q, qd (by joint name), links: { name: { R, p } }, energy: { kinetic, potential, total } }
 *
 * q of a joint not named in reset is 0; an effort not named is 0 (N·m for a turning joint, N for a sliding one). noise is the largest
 * random offset on each start value (a number, or { joint: number }), from a generator seeded with `seed`: the same seed, the same start.
 * A joint that passes a limit is put on the limit with speed 0 (a dead stop) and named in `limited`. A step whose result is not finite
 * ends the episode (ok: false, the last good state is kept) until the next reset. No contact, no friction, no closed loops.
 */
import { forwardDynamics, energy } from './dynamics.js';

export const MAX_JOINTS = 60;

/** A small seeded generator (32-bit mix of a counter), numbers in [0, 1). */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = Math.imul(s ^ (s >>> 15), 1 | s);
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

export function episode(robot, { dt = 0.002, gravity, limits = true } = {}) {
  if (!robot.ok) throw new Error('The robot description has errors: ' + robot.problems.map((p) => p.text || p.message).join(' '));
  if (robot.dof > MAX_JOINTS) throw new Error('This has ' + robot.dof + ' moving joint values; an episode takes at most ' + MAX_JOINTS + '.');
  if (!(Number.isFinite(dt) && dt > 0)) throw new Error('dt must be a time step above 0 seconds.');
  const names = robot.names, n = robot.dof, opts = { gravity }, lim = robot.limits();
  let q = null, qd = null, count = 0, stopped = null;

  /** { name: value } → an array in the robot's order; a name it does not know or a value that is no finite number is refused. */
  const byName = (map, what) => {
    const out = new Array(n).fill(0);
    for (const [k, v] of Object.entries(map || {})) {
      const i = robot.index.get(k);
      if (i === undefined) throw new Error('There is no moving joint "' + k + '" (' + what + ').');
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('The ' + what + ' of "' + k + '" must be a number.');
      out[i] = v;
    }
    return out;
  };
  const named = (a) => Object.fromEntries(names.map((nm, i) => [nm, a[i]]));
  const need = () => { if (!q) throw new Error('Reset the episode before this.'); };

  function observe() {
    need();
    const T = robot.fk(q);
    return { time: count * dt, q: named(q), qd: named(qd), links: Object.fromEntries(T), energy: energy(robot, q, qd, opts) };
  }

  function reset({ q: q0, qd: qd0, noise = 0, seed = 1 } = {}) {
    const start = byName(q0, 'start value'), speed = byName(qd0, 'start speed');
    const amp = typeof noise === 'number' ? new Array(n).fill(noise) : byName(noise, 'noise');
    if (amp.some((a) => !(a >= 0))) throw new Error('noise must be 0 or more.');
    const rnd = seeded(seed);
    for (let i = 0; i < n; i++) {
      const u = rnd();   // one draw per joint, also when its noise is 0, so a joint's offset does not depend on the others' amounts
      start[i] += (2 * u - 1) * amp[i];
      if (limits) start[i] = Math.min(lim[i].upper, Math.max(lim[i].lower, start[i]));
    }
    q = start; qd = speed; count = 0; stopped = null;
    return observe();
  }

  const accel = (x, v, tau) => (x.every(Number.isFinite) && v.every(Number.isFinite) ? forwardDynamics(robot, x, v, tau, opts) : null) || new Array(n).fill(NaN);
  const add = (a, b, k) => a.map((v, i) => v + k * b[i]);
  function rk4(tau) {
    const k1v = accel(q, qd, tau);
    const q2 = add(q, qd, dt / 2), v2 = add(qd, k1v, dt / 2), k2v = accel(q2, v2, tau);
    const q3 = add(q, v2, dt / 2), v3 = add(qd, k2v, dt / 2), k3v = accel(q3, v3, tau);
    const q4 = add(q, v3, dt), v4 = add(qd, k3v, dt), k4v = accel(q4, v4, tau);
    return {
      q: q.map((x, i) => x + dt / 6 * (qd[i] + 2 * v2[i] + 2 * v3[i] + v4[i])),
      qd: qd.map((x, i) => x + dt / 6 * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i])),
    };
  }

  function step(efforts, { steps = 1 } = {}) {
    need();
    const tau = byName(efforts, 'effort'), hit = new Set();
    for (let s = 0; s < steps && !stopped; s++) {
      const next = rk4(tau);
      if (!next.q.every(Number.isFinite) || !next.qd.every(Number.isFinite)) {
        stopped = 'The step at ' + (count * dt).toFixed(4) + ' s gave no finite result (too large an effort or time step for this mass, or a joint that moves no mass). Reset to go on.';
        break;
      }
      if (limits) for (let i = 0; i < n; i++) {
        if (next.q[i] > lim[i].upper) { next.q[i] = lim[i].upper; next.qd[i] = 0; hit.add(names[i]); } else if (next.q[i] < lim[i].lower) { next.q[i] = lim[i].lower; next.qd[i] = 0; hit.add(names[i]); }
      }
      q = next.q; qd = next.qd; count++;
    }
    const obs = observe();
    return { obs, time: obs.time, limited: [...hit], ok: !stopped, ...(stopped ? { reason: stopped } : {}) };
  }

  return { reset, step, observe };
}
