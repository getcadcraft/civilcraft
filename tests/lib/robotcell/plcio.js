/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plcio.js — the cell's signals wired to the soft PLC of lib/plc (0.12 EC.19), and the whole program run against it on one clock.
 *
 * Signals are numbered bits. `out N` is a robot output (the PLC reads it); `waitin N` is a robot input (the PLC writes it).
 *   robot output N → PLC input  %IX<N div 8>.<N mod 8>      robot input N ← PLC output  %QX<N div 8>.<N mod 8>
 *   signalWiring(steps) → { sense, command, st, table }   the SoftPLC.bind tables, the ST declarations to paste into the PLC program
 *        (VAR … END_VAR with Cell_DO<N> and Cell_DI<N>), and a table [{signal, direction, iec, bit}] (also as csv: signalCsv)
 *   makePlc(src, {cycleMs = 10, program = 'Main'}) → {plc, problems}    a SoftPLC on structured text source (lib/plc projectFromST)
 *   runWithPlc(cell, prog, analysis, {plc, seconds = 600, timeout = 60, trace = false}) → { ok, finished, time, steps, events, timeouts, trace, problems }
 *        The robot and the PLC share a clock of one PLC cycle: each tick the PLC reads the robot's outputs and scans, then the robot moves on for the
 *        cycle. A signal therefore reaches the other side one cycle later. A move uses its planned time from the analysis (the path is not
 *        re-solved), a `waitin` waits until the PLC output has the wanted value or its timeout ends (default 60 s: reported as a stall,
 *        with the step and the signal), and the run ends when the program ends or after `seconds`.
 *        Time inside a tick is exact for moves and waits (the remainder carries into the next step); only the moment a `waitin` sees its signal is
 *        rounded to a cycle.
 * The real-PLC path (the same bits over Modbus through CadCraft Studio) is NOT built in this add-on: this file wires the soft PLC only.
 */
import { projectFromST } from '../plc/runtime.js';
import { SoftPLC } from '../plc/sim.js';
import { callbackPlant } from '../plc/bind.js';
import { problem } from '../motion/math.js';
import { msg } from './msgs.js';

const addr = (n, kind) => '%' + kind + 'X' + (n >> 3) + '.' + (n & 7);

export function signalWiring(steps) {
  const outs = [...new Set(steps.filter((s) => s.op === 'out').map((s) => s.n))].sort((a, b) => a - b), ins = [...new Set(steps.filter((s) => s.op === 'waitin').map((s) => s.n))].sort((a, b) => a - b);
  const sense = {}, command = {}, lines = [], table = [];
  for (const n of outs) { sense[addr(n, 'I')] = 'do' + n; lines.push('  Cell_DO' + n + ' AT ' + addr(n, 'I') + ' : BOOL;'); table.push({ signal: 'Cell_DO' + n, direction: msg('rcell.dir.out'), iec: addr(n, 'I'), bit: n }); }
  for (const n of ins) { command[addr(n, 'Q')] = 'di' + n; lines.push('  Cell_DI' + n + ' AT ' + addr(n, 'Q') + ' : BOOL;'); table.push({ signal: 'Cell_DI' + n, direction: msg('rcell.dir.in'), iec: addr(n, 'Q'), bit: n }); }
  return { sense, command, st: lines.length ? 'VAR\n' + lines.join('\n') + '\nEND_VAR' : '', table };
}
export const signalCsv = (table) => ['signal,direction,iec address,bit', ...table.map((r) => [r.signal, r.direction, r.iec, r.bit].join(','))].join('\n') + '\n';

export function makePlc(src, { cycleMs = 10, program = 'Main' } = {}) {
  const project = projectFromST(src), problems = project.problems.filter((p) => p.severity === 'error');
  if (problems.length) return { plc: null, problems };
  const plc = new SoftPLC(project, { program, cycleMs });
  return { plc, problems: plc.problems.filter((p) => p.severity === 'error') };
}

export function runWithPlc(cell, prog, analysis, { plc, seconds = 600, timeout = 60, trace = false } = {}) {
  const problems = [], wiring = signalWiring(prog.steps), dout = {}, din = {}, events = [], steps = [], tr = [];
  const segs = analysis.segments.filter((s) => s.op !== 'start');
  const plant = callbackPlant({ sense: () => ({ ...dout }), command: (name, v) => { const b = !!v; if ((din[name] || false) !== b) { din[name] = b; events.push({ t: now, signal: name, value: b, by: 'plc' }); } } });
  plc.bind(plant, { sense: wiring.sense, command: wiring.command });
  const dt = plc.cycleMs / 1000;
  let now = 0, idx = 0, elapsed = 0, waited = 0, finished = false, timeouts = 0, q = analysis.segments[0] ? analysis.segments[0].qs[0] : null, segStart = null;
  const maxTicks = Math.round(seconds / dt);
  for (let tick = 0; tick < maxTicks && !finished; tick++) {
    plc.cycle();
    let rem = dt;
    while (rem > 1e-12) {
      if (idx >= segs.length) { finished = true; break; }
      const seg = segs[idx], tNow = now + (dt - rem);
      if (segStart === null) segStart = tNow;
      const done = (end) => { steps.push({ line: seg.line, label: seg.label, t0: segStart, t1: end, waited }); idx++; elapsed = 0; waited = 0; segStart = null; };
      if (seg.op === 'out') { dout['do' + seg.n] = seg.on; events.push({ t: tNow, signal: 'do' + seg.n, value: seg.on, by: 'robot' }); done(tNow); continue; }
      if (seg.op === 'waitin') {
        if ((din['di' + seg.n] || false) === seg.on) { done(tNow); continue; }
        waited += rem; const limit = seg.timeout || timeout;
        if (tNow + rem - segStart > limit) {
          timeouts++; problems.push(problem('robotcell.plc.stall', 'error', msg(seg.on ? 'rcell.plc.stall.on' : 'rcell.plc.stall.off', { line: seg.line, limit, n: seg.n }), [], { line: seg.line, t: tNow }));
          steps.push({ line: seg.line, label: seg.label, t0: segStart, t1: tNow + rem, waited, stalled: true }); finished = true;
        }
        rem = 0; break;
      }
      const need = seg.T, use = Math.min(rem, need - elapsed);
      elapsed += use; rem -= use;
      if (seg.at) q = seg.at(elapsed);
      if (elapsed >= need - 1e-12) { if (seg.at) q = seg.at(need); done(now + (dt - rem)); }
    }
    if (trace) tr.push({ t: now + dt, q: q ? q.slice() : null });
    now += dt;
    if (idx >= segs.length) finished = true;
  }
  const last = steps.length ? steps[steps.length - 1].t1 : 0;
  if (!finished) problems.push(problem('robotcell.plc.time', 'error', msg('rcell.plc.time', { seconds })));
  return { ok: !problems.length && !timeouts, finished: finished && !timeouts && steps.length === segs.length, time: last, steps, events, timeouts, trace: tr, problems, wiring };
}
