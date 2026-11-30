/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Motion blocks on simulated axes (0.12 EC.18): a subset of the PLCopen motion function blocks (power, home, move absolute, move relative,
 * move velocity, stop, plus read position / velocity and reset), executed by the soft-PLC runtime as native function blocks.
 *
 * NOT CHECKED AGAINST THE SPECIFICATION: the block names, pin names and the axis states (Disabled, Standstill, Homing, DiscreteMotion,
 * ContinuousMotion, Stopping, ErrorStop) follow "PLCopen Function Blocks for Motion Control, Part 1" as it is commonly documented; we did
 * not hold the specification text while writing this, so treat pin-level behaviour as ours. Differences we know of: the axis is an INT
 * number (AXIS := 1), not an AXIS_REF structure; there is no jerk limit, no buffer mode (a new move aborts the running one), no direction
 * input; error numbers (MOTION_ERRORS) are ours.
 *
 * The profile is the trapezoid (linear velocity ramps): for a move of length D from rest to rest with speed limit V, acceleration a and
 * deceleration d (Biagiotti and Melchiorri, Trajectory Planning for Automatic Machines and Robots, 2008, section 3.2):
 *     D >= V²/2a + V²/2d :  T = V/a + V/d + (D − V²/2a − V²/2d)/V          (the speed limit is reached)
 *     otherwise          :  peak speed vp = sqrt(2·D·a·d/(a+d)),  T = vp/a + vp/d     (triangle)
 * Positions are evaluated from the closed form at each sample time, never summed step by step, so a sample is exact to rounding.
 * Units are whatever the person uses (u, u/s, u/s²); time in the blocks' world is milliseconds like the rest of the runtime.
 * DOM-free; imports nothing.
 */
export const MOTION_ERRORS = { 1: 'the axis is not powered', 2: 'the axis state does not allow this command', 3: 'velocity, acceleration and deceleration must be greater than zero', 4: 'the target is outside the software limits', 5: 'there is no axis with that number', 6: 'the axis ran into a software limit' };

/** A constant-acceleration piece: from (x0, v0) with acceleration a for T seconds. */
const seg = (x0, v0, a, T) => ({ x0, v0, a, T });
const segEnd = (s) => ({ x: s.x0 + s.v0 * s.T + 0.5 * s.a * s.T * s.T, v: s.v0 + s.a * s.T });
function profile(segs, hold = null) {
  const T = segs.reduce((t, s) => t + s.T, 0);
  return { segs, T, endless: hold !== null, at(t) {
    if (t <= 0) return { x: segs[0].x0, v: segs[0].v0, a: segs[0].a };
    let u = t;
    for (const s of segs) { if (u <= s.T) return { x: s.x0 + s.v0 * u + 0.5 * s.a * u * u, v: s.v0 + s.a * u, a: s.a }; u -= s.T; }
    const e = segEnd(segs[segs.length - 1]);
    return hold !== null ? { x: e.x + hold * u, v: hold, a: 0 } : { x: e.x, v: 0, a: 0 };
  } };
}

/** Rest-to-rest or moving-start move to x1 (ends at rest). → profile {T, at(t) → {x, v, a}, segs, peak} */
export function planMove(x0, v0, x1, vmax, acc, dec) {
  const segs = []; let x = x0, v = v0;
  const dir = Math.sign(x1 - x0) || Math.sign(v0) || 1;
  // moving the wrong way, faster than the limit, or too fast to stop in the distance left: brake first
  const stopDist = (v * v) / (2 * dec);
  if (v * dir < 0 || Math.abs(v) > vmax + 1e-12 || (v * dir > 0 && stopDist > Math.abs(x1 - x) + 1e-12)) {
    const target = v * dir < 0 || stopDist > Math.abs(x1 - x) + 1e-12 ? 0 : vmax * Math.sign(v), T = Math.abs(Math.abs(v) - Math.abs(target)) / dec;
    const s = seg(x, v, -Math.sign(v) * dec, T); segs.push(s); const e = segEnd(s); x = e.x; v = target;
  }
  const D = Math.abs(x1 - x), d2 = Math.sign(x1 - x) || 1, u = Math.abs(v);
  if (D < 1e-15 && u < 1e-15) return Object.assign(profile(segs.length ? segs : [seg(x, 0, 0, 0)]), { peak: Math.abs(v0) });
  // peak speed from  (vp² − u²)/2a + vp²/2d = D
  let vp = Math.sqrt((2 * acc * dec * D + dec * u * u) / (acc + dec));
  if (vp > vmax) vp = vmax;
  const ta = (vp - u) / acc, td = vp / dec, da = (vp * vp - u * u) / (2 * acc), dd = (vp * vp) / (2 * dec), tc = Math.max(0, (D - da - dd) / vp);
  let s = seg(x, u * d2, acc * d2, ta); if (ta > 0) { segs.push(s); x = segEnd(s).x; }
  if (tc > 0) { s = seg(x, vp * d2, 0, tc); segs.push(s); x = segEnd(s).x; }
  segs.push(seg(x, vp * d2, -dec * d2, td));
  return Object.assign(profile(segs), { peak: vp });
}
/** Ramp from v0 to the velocity v1 and hold it. */
export function planVelocity(x0, v0, v1, acc, dec) {
  const up = Math.abs(v1) > Math.abs(v0) && v0 * v1 >= 0, rate = up ? acc : dec, T = Math.abs(v1 - v0) / rate;
  return Object.assign(profile([seg(x0, v0, Math.sign(v1 - v0) * rate, T)], v1), { peak: Math.max(Math.abs(v0), Math.abs(v1)) });
}
/** Brake to rest. Distance v0²/2d, time |v0|/d. */
export function planStop(x0, v0, dec) { return Object.assign(profile([seg(x0, v0, -Math.sign(v0) * dec, Math.abs(v0) / dec)]), { peak: Math.abs(v0) }); }

export const AXIS_STATES = ['Disabled', 'Standstill', 'Homing', 'DiscreteMotion', 'ContinuousMotion', 'Stopping', 'ErrorStop'];

export class Axis {
  /** @param o {name, vmax, softMin, softMax, homeAt (where the reference switch sits in machine units), homeVelocity, start (machine position at power-up)} */
  constructor(o = {}) {
    this.name = o.name || 'Axis'; this.vmax = o.vmax ?? Infinity; this.softMin = o.softMin ?? -Infinity; this.softMax = o.softMax ?? Infinity;
    this.homeAt = o.homeAt ?? 0; this.homeVelocity = o.homeVelocity ?? 10; this.machine = o.start ?? 0; this.offset = 0;
    this.vel = 0; this.acc = 0; this.state = 'Disabled'; this.homed = false; this.errorId = 0;
    this.job = null;   // {prof, t0 (ms), owner, kind, onEnd}
  }
  get pos() { return this.machine - this.offset; }
  start(prof, now, owner, kind, state, onEnd = null) {
    if (this.job && this.job.owner && this.job.owner !== owner) this.job.owner.aborted = true;
    this.job = { prof, t0: now, owner, kind, onEnd }; this.state = state;
  }
  /** Bring the axis to time `now` (ms). */
  update(now) {
    const j = this.job; if (!j) { this.vel = 0; this.acc = 0; return; }
    const t = (now - j.t0) / 1000, s = j.prof.at(t);
    this.machine = s.x; this.vel = s.v; this.acc = s.a;
    if (this.state !== 'Homing' && (this.pos < this.softMin - 1e-9 || this.pos > this.softMax + 1e-9)) {
      this.machine = Math.min(Math.max(this.pos, this.softMin), this.softMax) + this.offset; this.vel = 0; this.acc = 0;
      if (j.owner) j.owner.failed = 6; this.job = null; this.state = 'ErrorStop'; this.errorId = 6; return;
    }
    if (!j.prof.endless && t >= j.prof.T - 1e-12) {
      this.job = null; this.vel = 0; this.acc = 0;
      if (j.owner) j.owner.finished = true;
      if (j.onEnd) j.onEnd(); else if (this.state !== 'Stopping') this.state = 'Standstill';
    }
  }
}

export class MotionWorld {
  constructor(axes = []) { this.axes = axes.map((a) => (a instanceof Axis ? a : new Axis(a))); this.now = 0; }
  axis(n) { return this.axes[Math.trunc(n) - 1] || null; }
  /** Called once per controller tick with the time (ms) the tick ends at. */
  step(now) { this.now = now; for (const a of this.axes) a.update(now); }
  snapshot() { return this.axes.map((a) => ({ name: a.name, position: a.pos, velocity: a.vel, acceleration: a.acc, state: a.state, homed: a.homed, errorId: a.errorId })); }
}

const MOVE_IN = { AXIS: 'INT', EXECUTE: 'BOOL', VELOCITY: 'LREAL', ACCELERATION: 'LREAL', DECELERATION: 'LREAL' };
const MOVE_OUT = { DONE: 'BOOL', BUSY: 'BOOL', ACTIVE: 'BOOL', COMMANDABORTED: 'BOOL', ERROR: 'BOOL', ERRORID: 'INT' };

/** The native function blocks for a world: put the result on `project.natives` (runtime.js looks there). */
export function motionNatives(world) {
  const fail = (v, id) => { v.set('ERROR', true); v.set('ERRORID', id); v.set('BUSY', false); if (v.has('ACTIVE')) v.set('ACTIVE', false); if (v.has('DONE')) v.set('DONE', false); if (v.has('INVELOCITY')) v.set('INVELOCITY', false); };
  /** An edge-started command: `begin(axis, v, st, now)` returns an error number or 0 after starting a job owned by `st`. */
  const command = (doneName, begin, hold = null) => (v, st, now) => {
    const ex = !!v.get('EXECUTE'), rising = ex && !st.was; st.was = ex;
    const ax = world.axis(v.get('AXIS'));
    if (rising) {
      st.aborted = false; st.finished = false; st.failed = 0; st.live = false;
      for (const k of [doneName, 'BUSY', 'ACTIVE', 'COMMANDABORTED', 'ERROR']) if (v.has(k)) v.set(k, false);
      v.set('ERRORID', 0);
      const err = !ax ? 5 : begin(ax, v, st, now);
      if (err) { fail(v, err); return; }
      st.live = true; v.set('BUSY', true); if (v.has('ACTIVE')) v.set('ACTIVE', true);
    }
    if (st.live) {
      if (st.failed) { st.live = false; fail(v, st.failed); }
      else if (st.aborted) { st.live = false; v.set('BUSY', false); if (v.has('ACTIVE')) v.set('ACTIVE', false); v.set(doneName, false); v.set('COMMANDABORTED', true); }
      else if (hold) hold(ax, v, st, now);
      else if (st.finished) { st.live = false; v.set('BUSY', false); if (v.has('ACTIVE')) v.set('ACTIVE', false); v.set(doneName, true); }
    }
    if (!ex && !st.live) { for (const k of [doneName, 'COMMANDABORTED', 'ERROR']) if (v.has(k)) v.set(k, false); v.set('ERRORID', 0); }
  };
  const rates = (v) => (v.get('VELOCITY') > 0 && v.get('ACCELERATION') > 0 && v.get('DECELERATION') > 0);
  const canMove = (ax) => (ax.state === 'Disabled' ? 1 : ['Standstill', 'DiscreteMotion', 'ContinuousMotion'].includes(ax.state) ? 0 : 2);
  const moveTo = (target) => (ax, v, st, now) => {
    const e = canMove(ax); if (e) return e; if (!rates(v)) return 3;
    const x1 = target(ax, v); if (x1 < ax.softMin - 1e-9 || x1 > ax.softMax + 1e-9) return 4;
    ax.update(now);
    ax.start(planMove(ax.machine, ax.vel, x1 + ax.offset, Math.min(v.get('VELOCITY'), ax.vmax), v.get('ACCELERATION'), v.get('DECELERATION')), now, st, 'move', 'DiscreteMotion'); return 0;
  };
  return {
    MC_POWER: { in: { AXIS: 'INT', ENABLE: 'BOOL' }, out: { STATUS: 'BOOL', VALID: 'BOOL', ERROR: 'BOOL', ERRORID: 'INT' }, run(v) {
      const ax = world.axis(v.get('AXIS')); if (!ax) { v.set('ERROR', true); v.set('ERRORID', 5); v.set('STATUS', false); v.set('VALID', false); return; }
      if (v.get('ENABLE')) { if (ax.state === 'Disabled') ax.state = 'Standstill'; }
      else if (ax.state !== 'Disabled') { if (ax.job && ax.job.owner) ax.job.owner.aborted = true; ax.job = null; ax.vel = 0; ax.acc = 0; ax.state = 'Disabled'; }   // power off: the simulated axis stops dead
      v.set('STATUS', ax.state !== 'Disabled'); v.set('VALID', true); v.set('ERROR', false); v.set('ERRORID', 0);
    } },
    MC_HOME: { in: { AXIS: 'INT', EXECUTE: 'BOOL', POSITION: 'LREAL' }, out: { ...MOVE_OUT }, run: command('DONE', (ax, v, st, now) => {
      if (ax.state === 'Disabled') return 1; if (ax.state !== 'Standstill') return 2;
      const p = v.get('POSITION'), hv = Math.min(ax.homeVelocity, ax.vmax), ha = hv * 4;   // runs to the reference switch, then that point becomes POSITION
      ax.start(planMove(ax.machine, 0, ax.homeAt, hv, ha, ha), now, st, 'home', 'Homing', () => { ax.offset = ax.homeAt - p; ax.homed = true; ax.state = 'Standstill'; }); return 0;
    }) },
    MC_MOVEABSOLUTE: { in: { ...MOVE_IN, POSITION: 'LREAL' }, out: { ...MOVE_OUT }, run: command('DONE', moveTo((ax, v) => v.get('POSITION'))) },
    MC_MOVERELATIVE: { in: { ...MOVE_IN, DISTANCE: 'LREAL' }, out: { ...MOVE_OUT }, run: command('DONE', moveTo((ax, v) => ax.pos + v.get('DISTANCE'))) },
    MC_MOVEVELOCITY: { in: { ...MOVE_IN }, out: { INVELOCITY: 'BOOL', BUSY: 'BOOL', ACTIVE: 'BOOL', COMMANDABORTED: 'BOOL', ERROR: 'BOOL', ERRORID: 'INT' }, run: command('INVELOCITY', (ax, v, st, now) => {
      const e = canMove(ax); if (e) return e; if (!(v.get('ACCELERATION') > 0 && v.get('DECELERATION') > 0)) return 3;
      const tv = Math.max(-ax.vmax, Math.min(ax.vmax, v.get('VELOCITY')));
      ax.update(now); st.tv = tv;
      ax.start(planVelocity(ax.machine, ax.vel, tv, v.get('ACCELERATION'), v.get('DECELERATION')), now, st, 'velocity', 'ContinuousMotion'); return 0;
    }, (ax, v, st) => { v.set('INVELOCITY', Math.abs(ax.vel - st.tv) < 1e-9); }) },
    MC_STOP: { in: { AXIS: 'INT', EXECUTE: 'BOOL', DECELERATION: 'LREAL' }, out: { DONE: 'BOOL', BUSY: 'BOOL', COMMANDABORTED: 'BOOL', ERROR: 'BOOL', ERRORID: 'INT' }, run(v, st, now) {
      const ex = !!v.get('EXECUTE'), ax = world.axis(v.get('AXIS'));
      if (ex && !st.was) {
        st.finished = false; st.aborted = false; v.set('ERROR', false); v.set('ERRORID', 0); v.set('DONE', false);
        if (!ax) fail(v, 5); else if (ax.state === 'Disabled') fail(v, 1); else if (ax.state === 'ErrorStop') fail(v, 2); else if (!(v.get('DECELERATION') > 0)) fail(v, 3);
        else { ax.update(now); st.live = true; v.set('BUSY', true); if (Math.abs(ax.vel) > 0) ax.start(planStop(ax.machine, ax.vel, v.get('DECELERATION')), now, st, 'stop', 'Stopping'); else { if (ax.job && ax.job.owner) ax.job.owner.aborted = true; ax.job = null; ax.state = 'Stopping'; st.finished = true; } }
      }
      if (st.live && st.finished) { v.set('DONE', true); v.set('BUSY', false); }
      if (!ex && st.was && st.live) { st.live = false; if (ax && ax.state === 'Stopping' && !ax.job) ax.state = 'Standstill'; else if (ax && ax.state === 'Stopping') ax.job.onEnd = () => { ax.state = 'Standstill'; }; }
      if (!ex) { v.set('DONE', false); v.set('BUSY', !!(ax && ax.state === 'Stopping')); if (!st.live) { v.set('ERROR', false); v.set('ERRORID', 0); } }
      st.was = ex;
    } },
    MC_RESET: { in: { AXIS: 'INT', EXECUTE: 'BOOL' }, out: { DONE: 'BOOL', ERROR: 'BOOL', ERRORID: 'INT' }, run(v, st) {
      const ex = !!v.get('EXECUTE'), ax = world.axis(v.get('AXIS'));
      if (ex && !st.was) { if (!ax) { v.set('ERROR', true); v.set('ERRORID', 5); } else { if (ax.state === 'ErrorStop') { ax.state = 'Standstill'; ax.errorId = 0; } v.set('DONE', true); } }
      if (!ex) { v.set('DONE', false); v.set('ERROR', false); v.set('ERRORID', 0); }
      st.was = ex;
    } },
    MC_READACTUALPOSITION: { in: { AXIS: 'INT', ENABLE: 'BOOL' }, out: { VALID: 'BOOL', POSITION: 'LREAL' }, run(v, st, now) { const ax = world.axis(v.get('AXIS')); const ok = !!ax && !!v.get('ENABLE'); if (ok) ax.update(now); v.set('VALID', ok); v.set('POSITION', ok ? ax.pos : 0); } },
    MC_READACTUALVELOCITY: { in: { AXIS: 'INT', ENABLE: 'BOOL' }, out: { VALID: 'BOOL', VELOCITY: 'LREAL' }, run(v, st, now) { const ax = world.axis(v.get('AXIS')); const ok = !!ax && !!v.get('ENABLE'); if (ok) ax.update(now); v.set('VALID', ok); v.set('VELOCITY', ok ? ax.vel : 0); } },
  };
}
