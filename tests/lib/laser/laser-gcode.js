/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-gcode.js — GRBL laser-mode G-code from a plan (0.7 SU.772, session `make-07`). DOM-free; imports laser-model.js only.
 *
 * What it writes, for GRBL 1.1 in laser mode ($32=1):
 *   ; comment header (counts, bounds, an estimate)         G21 G90 G17 · optional $32=1 · M5 · optional M8 (air)
 *   per operation (a comment line names the layer and mode), `passes` times:
 *     G0 X Y                       a rapid to the start of a path (GRBL turns the laser off for G0 in laser mode)
 *     G1 X Y S<n> F<speed>         a move that burns at S n (S and F only when they change); G1 … S0 is a move with the laser off
 *   MW.50: a move with `note` writes only a comment line (`; depth step k of n`); a dwell with s 0 is a pause with the laser off.
 *   MW.34 pierce delay: `M3 S<n>`, `G4 P<seconds>`, then M4 (or M3) S0 again: in dynamic mode a standing head would burn at zero power. Moves
 *   tagged `pass: 'first'` (leads, the dwell) are written on the first pass only.
 *   M4 (dynamic power: GRBL scales S with the speed through corners) or M3 (constant power) is set once, with S0, before the
 *   first move; M5 · optional M9 · G0 X0 Y0 at the end. Lines are short (GRBL's input line is 80 characters).
 * MW.425: machine.controller 'marlin' | 'smoothie' | 'plain' writes through the form table of laser-controllers.js (power range and word, inline S on the move or
 *   its own M3 S line, M5 before every travel for plain, pierce as M3 S · G4 P ms · M5); machine.startLines / endLines are written verbatim after our header / before our M5.
 *   With the controller GRBL (absent) and no own lines the output is the old one byte for byte.
 * Coordinates are mm with three decimals; arcs were flattened by the plan, so only G0 and G1 are used.
 *
 *   gcode(job, plan, { comments = true, returnToOrigin = true }) → string (LF line ends)
 *   gcodeLines(job, plan, opts) → [line]          the same, one string per line (what the serial sender streams)
 *   frameLines(job, plan, { speed }) → [line]     "frame the job": the head traces the box of everything that burns, once, with
 *       the laser off (M5) — or at machine.framePower percent (M4 S<n>) for a machine with a visible pointer at low power
 *   MW.103: with machine.rotary every X / Y goes through rotaryMove (the turning axis × k, the feed corrected per move; rapids and the frame too); off, the output is the old one byte for byte
 *   MW.104: a plan lined up with two marks (plan.register) is already in machine millimetres; the header says the angle, the scale and the two places
 *   fmt(v) → the number as written
 */
import { sValue, rotaryScale } from './laser-model.js';
import { formOf, powerWord } from './laser-controllers.js';             // MW.425: Marlin, Smoothieware and plain M3/M5 forms beside GRBL
import { rotaryMove } from './laser-rotary.js';                              // MW.103: a rotary attachment scales the turning axis
import { registerComments } from './laser-register.js';                       // MW.104: a lined-up job says so in the header
import { plasmaLines, plasmaFrameLines } from './laser-plasma.js';          // MW.99: kind 'plasma' hands over

export const fmt = (v) => { const s = (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3); return s.replace(/\.?0+$/, '') || '0'; };

export function gcodeLines(job, plan, { comments = true, returnToOrigin = true, header = true } = {}) {
  if (job.machine.kind === 'plasma') return plasmaLines(job, plan, { comments, returnToOrigin, header });
  const m = job.machine, L = [];
  const form = formOf(m), grbl = form.id === 'grbl', plain = form.power === 'line', dyn = m.dynamic && !!form.dynamic;
  const pw = (s) => powerWord(m, s);
  let lit = false;                                          // plain form: the laser is lit by its own M3 S line
  const c = (t) => { if (comments) L.push('; ' + String(t).replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 70)); };
  if (header) {
    /* i18n-ignore-start: comment lines inside the G-code file, always English (a controller and a machinist read them) */
    c('CadCraft laser job');
    if (plan.bounds) c('size ' + fmt(plan.bounds.x1 - plan.bounds.x0) + ' x ' + fmt(plan.bounds.y1 - plan.bounds.y0) + ' mm, ' + plan.ops.length + ' operation(s), about ' + Math.max(1, Math.round(plan.stats.time / 60)) + ' min without acceleration');
    if (plan.register) registerComments(plan.register).forEach(c);
    else c(job.place ? 'job placed on the bed: X0 Y0 is the bed corner, set the work zero there' : job.origin === 'drawing' ? 'X0 Y0 is the drawing origin' : 'X0 Y0 is the job lower left corner: set the work zero there');
    if (!grbl) c('controller form ' + form.id + ', power ' + pw(0) + ' to ' + (form.fraction ? '1' : m.sMax));
    if (plan.batch) plan.batch.comments.forEach(c);            // MW.383: how many pieces, the first and last serial number
    c('start values are for testing on scrap first');
    /* i18n-ignore-end */
    L.push('G21', 'G90', 'G17');
    if (m.setLaserMode && grbl) L.push('$32=1');
    L.push('M5');
    if (m.air) L.push('M8');
    if (m.startLines) L.push(...m.startLines.split('\n'));      // MW.425: own start lines, verbatim, after ours
  }
  let started = false, S = -1, F = -1, Z = 0;
  const rot = m.rotary ? m.rotary : null;
  if (header && rot) {
    /* i18n-ignore-start: comment lines inside the G-code file, always English */
    c('rotary ' + rot.kind + ' on axis ' + rot.axis.toUpperCase() + ': ' + fmt(rot.mmPerTurn) + ' mm per turn, ' + (rot.kind === 'chuck' ? 'workpiece' : 'roller') + ' diameter ' + fmt(rot.kind === 'chuck' ? rot.objectDia : rot.rollerDia) + ' mm');
    c('scale on axis ' + rot.axis.toUpperCase() + ' is ' + (Math.round(rotaryScale(m) * 1e6) / 1e6) + ' (sizes below are on the surface)');
    /* i18n-ignore-end */
  }
  let pos = { x: 0, y: 0 };                               // where the head is on the surface (drawing mm, job corner = 0), for the feed correction
  /* ONE place where X and Y are written: out(mv, speed) → ' X.. Y..' and the feed the move runs at (the surface speed with rotary off) */
  const out = (mv, speed) => {
    const r = rot ? rotaryMove(m, pos, mv, speed) : { x: mv.x, y: mv.y, feed: speed };
    pos = { x: mv.x, y: mv.y };
    return { xy: ' X' + fmt(r.x) + ' Y' + fmt(r.y), feed: rot ? Number(fmt(r.feed)) : r.feed };
  };
  const zOn = m.zAxis === true;
  /* MW.98: laser off, then the head to z at the Z feed; the S and F caches are reset so the next burn writes both again (never a Z move with power on) */
  const goZ = (z) => {
    if (Math.abs(z - Z) < 5e-4) return;
    L.push('M5', 'G1 Z' + fmt(z) + ' F' + fmt(m.zFeed)); Z = z; started = false; S = -1; F = -1; lit = false;
  };
  for (const op of plan.ops) {
    c('layer ' + op.layer + (op.opNo ? ', operation ' + op.opNo + ' of ' + op.opCount : '') + ': ' + op.mode + ' power ' + fmt(op.power) + '% speed ' + fmt(op.speed) + ' x' + op.passes);
    if (op.pause) { L.push('M5'); lit = false; c(op.bed ? 'bed ' + op.bed + ' of ' + op.beds + ': change the pieces, then press resume' : 'pause: move the head by hand, then press resume'); L.push('M0'); started = false; S = -1; F = -1; }   // i18n-ignore: comment text written into the G-code file
    for (let pass = 0; pass < op.passes; pass++) {
      if (zOn && op.zs) { c('pass ' + (pass + 1) + ' of ' + op.passes + ' at Z ' + fmt(op.zs[pass])); goZ(op.zs[pass]); }
      else if (op.passes > 1) c('pass ' + (pass + 1));
      for (const mv of op.moves) {
        if (mv.pass === 'first' && pass > 0) continue;
        if (mv.pass === 'rest' && pass === 0) continue;
        if (zOn && mv.z !== undefined && mv.note) { c(mv.note + ' at Z ' + fmt(mv.z)); goZ(mv.z); continue; }
        if (!started) {
          if (grbl) L.push((m.dynamic ? 'M4' : 'M3') + ' S0');
          else if (!plain) L.push(dyn ? form.dynamic : form.constant);
          started = true; S = 0;
        }
        if (mv.note) { c(mv.note); continue; }
        if (mv.dwell) {                                  // MW.34 pierce: M3 holds the laser on while standing (M4 would burn at zero power), then the mode again
          if (grbl) L.push('M3 S' + mv.s, 'G4 P' + fmt(mv.dwell), (m.dynamic ? 'M4' : 'M3') + ' S0');
          else {                                         // the other forms: lit on its own line, held, put out; the mode line is written again by the next move
            L.push('M3 S' + pw(mv.s), 'G4 P' + Math.round(mv.dwell * 1000), 'M5'); started = plain; lit = false;
          }
          S = grbl ? 0 : -1; continue;
        }
        const rapid = (mv.start && !mv.link) || mv.rapid;
        if (rapid) {
          if (plain && lit) { L.push('M5'); lit = false; }       // plain: never a lit travel
          L.push('G0' + out(mv, op.speed).xy);
          if (!grbl) S = -1;                                      // the next burn writes its own power again
          continue;
        }
        const o = out(mv, op.speed);
        let line = 'G1' + o.xy;
        if (plain) {
          if (mv.s <= 0) { if (lit) { L.push('M5'); lit = false; } S = -1; }
          else if (!lit || mv.s !== S) { L.push('M3 S' + pw(mv.s)); lit = true; S = mv.s; }
        } else if (mv.s !== S) { line += ' S' + (grbl ? mv.s : pw(mv.s)); S = mv.s; }
        if (o.feed !== F) { line += ' F' + fmt(o.feed); F = o.feed; }
        L.push(line);
      }
    }
  }
  if (header) {
    if (m.endLines) L.push(...m.endLines.split('\n'));       // MW.425: own end lines, verbatim, before ours
    if (form.id === 'marlin') L.push('M5 I');
    L.push('M5');
    if (m.air) L.push('M9');
    if (zOn) L.push('G0 Z0');
    if (returnToOrigin) L.push('G0 X0 Y0');
  }
  return L;
}

export const gcode = (job, plan, opts) => gcodeLines(job, plan, opts).join('\n') + '\n';

export function frameLines(job, plan, { speed = 3000 } = {}) {
  const b = plan.bounds, m = job.machine;
  if (!b) return [];
  if (m.kind === 'plasma') return plasmaFrameLines(job, plan, { speed });
  const L = ['G21', 'G90', 'G17', 'M5'];
  const lit = m.framePower > 0;
  const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]];
  let pos = { x: pts[0][0], y: pts[0][1] }, F = -1;
  const at = (p) => { const r = m.rotary ? rotaryMove(m, pos, { x: p[0], y: p[1] }, speed) : { x: p[0], y: p[1], feed: speed }; pos = { x: p[0], y: p[1] }; return r; };
  const first = at(pts[0]);
  L.push('G0 X' + fmt(first.x) + ' Y' + fmt(first.y));
  if (lit) L.push((m.dynamic ? 'M4' : 'M3') + ' S' + sValue(m, m.framePower));
  for (let i = 1; i < pts.length; i++) {
    const r = at(pts[i]), fv = Number(fmt(r.feed));
    L.push('G1 X' + fmt(r.x) + ' Y' + fmt(r.y) + (fv !== F ? ' F' + fmt(fv) : '')); F = fv;
  }
  L.push('M5', 'G0 X0 Y0');
  return L;
}
