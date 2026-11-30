/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gcode.js — G-code for machine control (0.12 EC.18.2): a reader for the common subset, a time and path estimate, and a SIMULATED controller you can send lines to or
 * stream a whole program to, with the line-by-line acknowledgements and a small receive buffer like a simple machine controller. A real machine is reached through Studio's
 * serial or network pipe in a later round (needs a device; not built here).
 *
 * The subset (RS-274 style, as machine controllers commonly read it; the NIST report RS274NGC is the long form and was not read): N numbers, comments in (parentheses) and after ;
 *   G0 rapid · G1 linear at feed F · G2 / G3 arc clockwise / counter-clockwise in the XY plane (centre offsets I J, or radius R) · G4 P<seconds> dwell · G17 XY plane (the only one)
 *   G20 inches · G21 millimetres · G90 absolute · G91 relative · M3 / M4 spindle on (S speed) · M5 spindle off · M2 / M30 end · F feed (per minute) · S spindle speed
 * Anything else is an error with its line number (never skipped silently).
 *
 *   parseGcode(text) → { blocks: [{line, n, type: 'rapid'|'linear'|'arc'|'dwell'|'spindle'|'end', from, to, feed, length, ...}], problems, bounds }
 *   estimate(parsed, { rapid = 5000 (mm/min), accel = 500 (mm/s^2), arcTolerance? }) → { time, length, cutLength, bounds }
 *        a move of length d at speed v with acceleration a, stopping at both ends: d >= v^2/a: t = d/v + v/a; else a triangle: t = 2 sqrt(d/a). Arc length = r times the angle.
 *   class SimController({ buffer = 128, accel = 500, rapid = 5000 })    .receive(line) → 'ok' | 'error:<code>'; .advance(ms); .status(); queued blocks, position, spindle
 *   streamProgram(text, controller, { onTick }) → { sent, acked, errors, maxPending, time }   character counting: a line is sent only when the lines not yet acknowledged
 *        (with their end-of-line characters) fit in buffer - 1 characters
 */
import { msg as say } from './messages.js';
const err = (line, text) => ({ code: 'gcode.syntax', severity: 'error', line, text: 'Line ' + line + ': ' + text });
const arcAngles = (from, to, c, cw) => {
  const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]); let a1 = Math.atan2(to[1] - c[1], to[0] - c[0]), d = a1 - a0;
  if (cw) { while (d >= -1e-12) d -= 2 * Math.PI; } else { while (d <= 1e-12) d += 2 * Math.PI; }
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-9) d = cw ? -2 * Math.PI : 2 * Math.PI;   // a full circle
  return { a0, d };
};
export function parseGcode(text, init = {}) {
  const blocks = [], problems = []; let pos = (init.pos || [0, 0, 0]).slice(), abs = init.abs ?? true, inch = init.inch ?? false, feed = init.feed ?? 0, spindle = init.spindle ?? 0, lastMotion = init.motion ?? null;
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const take = (p) => { for (let k = 0; k < 3; k++) { bounds.min[k] = Math.min(bounds.min[k], p[k]); bounds.max[k] = Math.max(bounds.max[k], p[k]); } };
  take(pos);
  String(text).split(/\r?\n/).forEach((raw, idx) => {
    const line = idx + 1, s = raw.replace(/\([^)]*\)/g, ' ').replace(/;.*/, '').trim().toUpperCase(); if (!s) return;
    const words = s.match(/[A-Z][-+]?[0-9]*\.?[0-9]*/g) || [], joined = words.join('');
    if (joined.replace(/\s/g, '') !== s.replace(/\s/g, '')) { problems.push(err(line, say('plcprog.m.gcode.could_not_read', { raw: raw.trim() }))); return; }
    const w = {}, gs = [], ms = []; let ok = true;
    for (const x of words) { const l = x[0], v = Number(x.slice(1)); if (x.length < 2 || !Number.isFinite(v)) { problems.push(err(line, say('plcprog.m.gcode.the_word_has_no_number', { x }))); ok = false; break; } if (l === 'G') gs.push(v); else if (l === 'M') ms.push(v); else if (l !== 'N') w[l] = v; else w.N = v; }
    if (!ok) return;
    let motion = null, dwell = null;
    for (const g of gs) {
      if (g === 0 || g === 1 || g === 2 || g === 3) motion = g; else if (g === 4) dwell = true; else if (g === 17) { /* the only plane */ } else if (g === 20) inch = true; else if (g === 21) inch = false; else if (g === 90) abs = true; else if (g === 91) abs = false;
      else { problems.push(err(line, say('plcprog.m.gcode.g_is_not_supported', { g }))); ok = false; }
    }
    for (const m of ms) { if (m === 3 || m === 4) { spindle = w.S ?? spindle; blocks.push({ line, n: w.N, type: 'spindle', on: true, speed: spindle, dir: m === 3 ? 'cw' : 'ccw' }); } else if (m === 5) blocks.push({ line, n: w.N, type: 'spindle', on: false, speed: 0 }); else if (m === 2 || m === 30) blocks.push({ line, n: w.N, type: 'end' }); else { problems.push(err(line, say('plcprog.m.gcode.m_is_not_supported', { m }))); ok = false; } }
    if (!ok) return;
    const k = inch ? 25.4 : 1;
    if (w.F !== undefined) { if (!(w.F > 0)) { problems.push(err(line, say('plcprog.m.gcode.f_needs_a_feed_above'))); return; } feed = w.F * k; }
    if (w.S !== undefined && !ms.length) spindle = w.S;
    if (dwell) { if (!(w.P >= 0)) { problems.push(err(line, say('plcprog.m.gcode.g4_needs_p_the_seconds'))); return; } blocks.push({ line, n: w.N, type: 'dwell', seconds: w.P }); return; }
    const hasAxis = 'XYZ'.split('').some((a) => w[a] !== undefined);
    if (motion === null && hasAxis) motion = lastMotion ?? 1;
    if (motion === null) return;
    lastMotion = motion;
    const to = pos.slice(); 'XYZ'.split('').forEach((a, i) => { if (w[a] !== undefined) to[i] = abs ? w[a] * k : pos[i] + w[a] * k; });
    if (motion === 0) { const length = Math.hypot(to[0] - pos[0], to[1] - pos[1], to[2] - pos[2]); blocks.push({ line, n: w.N, type: 'rapid', g: 0, from: pos.slice(), to, length }); }
    else if (motion === 1) { if (!(feed > 0)) { problems.push(err(line, say('plcprog.m.gcode.a_cutting_move_needs_a'))); return; } const length = Math.hypot(to[0] - pos[0], to[1] - pos[1], to[2] - pos[2]); blocks.push({ line, n: w.N, type: 'linear', g: 1, from: pos.slice(), to, feed, length }); }
    else {
      if (!(feed > 0)) { problems.push(err(line, say('plcprog.m.gcode.an_arc_needs_a_feed'))); return; }
      let c;
      if (w.I !== undefined || w.J !== undefined) c = [pos[0] + (w.I || 0) * k, pos[1] + (w.J || 0) * k];
      else if (w.R !== undefined) {
        const r = Math.abs(w.R) * k, dx = to[0] - pos[0], dy = to[1] - pos[1], d = Math.hypot(dx, dy);
        if (d < 1e-12 || d > 2 * r + 1e-9) { problems.push(err(line, say('plcprog.m.gcode.the_radius_does_not_reach', { R: w.R }))); return; }
        const h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2)), mx = (pos[0] + to[0]) / 2, my = (pos[1] + to[1]) / 2, sgn = (motion === 2) === (w.R > 0) ? 1 : -1;   // centre on the right of the chord for a clockwise short arc
        c = [mx + sgn * h * dy / d, my - sgn * h * dx / d];
      } else { problems.push(err(line, say('plcprog.m.gcode.an_arc_needs_i_and'))); return; }
      const r1 = Math.hypot(pos[0] - c[0], pos[1] - c[1]), r2 = Math.hypot(to[0] - c[0], to[1] - c[1]);
      if (Math.abs(r1 - r2) > 1e-3 * Math.max(1, r1)) { problems.push(err(line, say('plcprog.m.gcode.the_arc_does_not_end', { r1: r1.toFixed(4), r2: r2.toFixed(4) }))); return; }
      const { a0, d } = arcAngles(pos, to, c, motion === 2), length = Math.abs(d) * r1;
      blocks.push({ line, n: w.N, type: 'arc', g: motion, from: pos.slice(), to, centre: c, radius: r1, clockwise: motion === 2, a0, sweep: d, feed, length: Math.hypot(length, to[2] - pos[2]) });
      for (let q = 0; q <= 8; q++) take([c[0] + r1 * Math.cos(a0 + d * q / 8), c[1] + r1 * Math.sin(a0 + d * q / 8), pos[2]]);
    }
    take(to); pos = to;
  });
  return { blocks, problems, bounds, state: { pos, abs, inch, feed, spindle, motion: lastMotion } };
}
export const moveTime = (d, vMmMin, accel) => { const v = vMmMin / 60; if (!(d > 0)) return 0; return d >= v * v / accel ? d / v + v / accel : 2 * Math.sqrt(d / accel); };
export function estimate(parsed, { rapid = 5000, accel = 500 } = {}) {
  let time = 0, length = 0, cut = 0;
  for (const b of parsed.blocks) {
    if (b.type === 'dwell') time += b.seconds;
    else if (b.type === 'rapid') { time += moveTime(b.length, rapid, accel); length += b.length; }
    else if (b.type === 'linear' || b.type === 'arc') { time += moveTime(b.length, b.feed, accel); length += b.length; cut += b.length; }
  }
  return { time, length, cutLength: cut, bounds: parsed.bounds };
}

export class SimController {
  constructor({ buffer = 128, accel = 500, rapid = 5000, planner = 16 } = {}) { this.buffer = buffer; this.accel = accel; this.rapid = rapid; this.plannerSize = planner; this.queue = []; this.rx = []; this.acks = []; this.pos = [0, 0, 0]; this.spindle = { on: false, speed: 0 }; this.time = 0; this.cur = null; this.curLeft = 0; this.state = 'idle'; this.ended = false; this.errors = 0; this.overflows = 0; this.modal = { abs: true, inch: false, feed: 0, spindle: 0, motion: null }; }
  /** One line straight into the planner (the answer at once). A full planner answers 'busy' and takes nothing. */
  receive(line) {
    if (this.queue.length >= this.plannerSize) return 'busy';
    const p = parseGcode(line.replace(/\r?\n$/, ''), { ...this.modal, pos: this._tail });   // modal state (units, absolute or relative, feed, motion) lives in the controller between lines
    if (p.problems.length) { this.errors++; return 'error:' + (/not supported/.test(p.problems[0].text) ? 20 : 25); }
    this.modal = { ...p.state, pos: undefined };
    for (const b of p.blocks) this.queue.push(b);
    return 'ok';
  }
  /** A line into the receive buffer, as on a serial line: it must fit in buffer - 1 characters with the lines already waiting (else it is lost, as a real buffer overrun loses it). */
  send(line) {
    const n = line.length + 1;
    if (this.rx.reduce((s, l) => s + l.length + 1, 0) + n > this.buffer - 1) { this.overflows++; return false; }
    this.rx.push(line); return true;
  }
  takeAcks() { const a = this.acks; this.acks = []; return a; }
  get _tail() { for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].to) return this.queue[i].to; return this.cur && this.cur.to ? this.cur.to : this.pos; }
  _dur(b) { return b.type === 'dwell' ? b.seconds : b.type === 'rapid' ? moveTime(b.length, this.rapid, this.accel) : b.type === 'linear' || b.type === 'arc' ? moveTime(b.length, b.feed, this.accel) : 0; }
  advance(ms) {
    let left = ms / 1000;
    while (this.rx.length && this.queue.length < this.plannerSize) { const r = this.receive(this.rx.shift()); this.acks.push(r); }   // the parser takes lines while the planner has room
    while (left > 1e-12) {
      if (!this.cur) {
        this.cur = this.queue.shift();
        if (!this.cur) { this.state = this.ended ? 'done' : 'idle'; break; }
        this.curLeft = this._dur(this.cur); this.curTotal = this.curLeft; this.state = 'run';
        if (this.cur.type === 'spindle') this.spindle = { on: this.cur.on, speed: this.cur.speed }; if (this.cur.type === 'end') this.ended = true;
        while (this.rx.length && this.queue.length < this.plannerSize) this.acks.push(this.receive(this.rx.shift()));
      }
      const use = Math.min(left, this.curLeft); this.curLeft -= use; left -= use; this.time += use;
      if (this.cur.to && this.curTotal > 0) { const u = 1 - this.curLeft / this.curTotal; this.pos = this.cur.type === 'arc' ? [this.cur.centre[0] + this.cur.radius * Math.cos(this.cur.a0 + this.cur.sweep * u), this.cur.centre[1] + this.cur.radius * Math.sin(this.cur.a0 + this.cur.sweep * u), this.cur.from[2] + (this.cur.to[2] - this.cur.from[2]) * u] : this.cur.from.map((v, i) => v + (this.cur.to[i] - v) * u); }
      if (this.curLeft <= 1e-12) { if (this.cur.to) this.pos = this.cur.to.slice(); this.cur = null; }
    }
    return this.state;
  }
  status() { return { state: this.state, pos: this.pos.slice(), spindle: { ...this.spindle }, queued: this.queue.length + (this.cur ? 1 : 0), time: this.time }; }
  idle() { return !this.cur && !this.queue.length && !this.rx.length; }
}
export function streamProgram(text, ctl, { stepMs = 10, maxMs = 3600000 } = {}) {
  const lines = String(text).split(/\r?\n/).map((l) => l.replace(/\([^)]*\)/g, '').replace(/;.*/, '').trim()).filter(Boolean);
  const pending = []; let sent = 0, acked = 0, errors = 0, maxPending = 0, i = 0, t = 0; const results = [];
  const pendingChars = () => pending.reduce((s, n) => s + n, 0);
  while ((i < lines.length || pending.length || !ctl.idle()) && t < maxMs) {
    while (i < lines.length && pendingChars() + lines[i].length + 1 <= ctl.buffer - 1) {
      if (!ctl.send(lines[i])) break;
      pending.push(lines[i].length + 1); sent++; maxPending = Math.max(maxPending, pendingChars()); results.push({ line: lines[i], reply: null }); i++;
    }
    ctl.advance(stepMs); t += stepMs;
    for (const r of ctl.takeAcks()) { pending.shift(); const row = results[acked]; row.reply = r; acked++; if (r.startsWith('error')) errors++; }
  }
  return { sent, acked, errors, maxPending, time: ctl.time, results, finished: i >= lines.length && ctl.idle() };
}
