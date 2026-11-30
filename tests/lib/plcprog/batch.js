/* SPDX-License-Identifier: Apache-2.0 */
/**
 * batch.js — process control pieces (0.12 EC.18.2): object engineering (a type written once, many instances made with their tags and screens), recipes with limits
 * and phases run against a controller, and a redundant pair of controllers modeled in software. A planning and learning aid: it is not a certified process control system.
 *
 * OBJECT ENGINEERING
 *   OBJECT_TYPES  { Motor, Valve }: each has the function block source in structured text (`decl`, `body`), its inputs / outputs / status members and the operator screen items.
 *   engineerObjects(instances: [{type, name}], {program = 'Plant'}) → { units, tags: [{name, path, writable}], screen: [...], problems, count }
 *        units: the function block unit of each type used and the program unit that declares every instance and calls it, ready to push into a model; names must be IEC
 *        identifiers and unique. The tags go straight into a Scada, the screen items into a Scada screen.
 *   Motor:  inputs Start, Stop, Feedback; outputs Run, Fault; fault when Feedback is not true within `FeedbackTime` of Run (default T#2s). Valve: Open, Close, ClosedFb, OpenFb;
 *   outputs OpenCmd, Fault when the end positions are not reached in `TravelTime`.
 * RECIPES
 *   recipe = { name, parameters: [{name, path, min, max, value, unit}], phases: [{name, set: {param: value}, until: {path, op, value} | {time: ms}, timeout: ms}] }
 *   checkRecipe(recipe) → problems       each parameter inside its limits, every `set` and `until` naming a known parameter or path
 *   applyRecipe(recipe, controller) → {ok, written, problems}      writes every parameter and reads it back
 *   runBatch(recipe, controller, {maxMs}) → {ok, log: [{t, phase, event}], time, problems}   runs the phases one after the other, stepping the controller; a phase ends when its
 *        condition holds, or fails when its timeout passes (the batch stops there)
 * REDUNDANCY
 *   new RedundantPair(project factory, {missLimit = 3}) — two controllers built the same way. Every cycle the ACTIVE one runs; the STANDBY gets a copy of every variable of
 *   the active one at the end of the cycle (so it is one cycle behind). Each cycle the active one beats; the standby counts missed beats and takes over when it has missed
 *   `missLimit` in a row. Outputs hold the last values while the standby counts. fail('A'|'B') stops one; revive(name) brings it back as standby, resyncing first.
 *   pair.step() · pair.read(path) (the active one) · pair.active · pair.log [{cycle, event}] · pair.switchover → {cycle, cycles} of the last takeover
 *   Switchover time = missLimit cycles + the cycle that does the takeover; the test checks that a counter does not go back to zero and loses at most one cycle of counting.
 */
import { start } from './model.js';
import { msg as say } from './messages.js';

const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const OBJECT_TYPES = {
  Motor: {
    fbName: 'MotorFb',
    decl: 'VAR_INPUT Start : BOOL; Stop : BOOL; Feedback : BOOL; FeedbackTime : TIME := T#2s; END_VAR\nVAR_OUTPUT Run : BOOL; Fault : BOOL; END_VAR\nVAR t : TON; END_VAR',
    body: `IF Stop OR Fault THEN Run := FALSE; END_IF;
IF Start AND NOT Fault AND NOT Stop THEN Run := TRUE; END_IF;
t(IN := Run AND NOT Feedback, PT := FeedbackTime);
IF t.Q THEN Fault := TRUE; Run := FALSE; END_IF;
IF Stop AND NOT Start THEN Fault := FALSE; END_IF;`,
    members: { in: ['Start', 'Stop', 'Feedback'], out: ['Run', 'Fault'] },
    screen: (n, y) => [{ type: 'lamp', tag: n + '.Run', label: n + ' running', x: 10, y }, { type: 'lamp', tag: n + '.Fault', label: 'fault', x: 150, y, color: '#dc2626' }, { type: 'button', tag: n + '.Start', label: 'Start', x: 230, y, w: 50, h: 22 }, { type: 'button', tag: n + '.Stop', label: 'Stop', x: 290, y, w: 50, h: 22 }],
  },
  Valve: {
    fbName: 'ValveFb',
    decl: 'VAR_INPUT Open : BOOL; Close : BOOL; OpenFb : BOOL; ClosedFb : BOOL; TravelTime : TIME := T#5s; END_VAR\nVAR_OUTPUT OpenCmd : BOOL; Fault : BOOL; END_VAR\nVAR t : TON; END_VAR',
    body: `IF Open AND NOT Close THEN OpenCmd := TRUE; END_IF;
IF Close THEN OpenCmd := FALSE; END_IF;
t(IN := (OpenCmd AND NOT OpenFb) OR (NOT OpenCmd AND NOT ClosedFb), PT := TravelTime);
IF t.Q THEN Fault := TRUE; END_IF;`,
    members: { in: ['Open', 'Close', 'OpenFb', 'ClosedFb'], out: ['OpenCmd', 'Fault'] },
    screen: (n, y) => [{ type: 'lamp', tag: n + '.OpenCmd', label: n + ' open', x: 10, y }, { type: 'lamp', tag: n + '.Fault', label: 'fault', x: 150, y, color: '#dc2626' }, { type: 'button', tag: n + '.Open', label: 'Open', x: 230, y, w: 50, h: 22 }, { type: 'button', tag: n + '.Close', label: 'Close', x: 290, y, w: 50, h: 22 }],
  },
};

export function engineerObjects(instances, { program = 'Plant' } = {}) {
  const problems = [], seen = new Set(), decls = [], calls = [], tags = [], screen = []; let y = 10;
  for (const inst of instances) {
    if (!OBJECT_TYPES[inst.type]) { problems.push({ code: 'batch.type', severity: 'error', text: say('plcprog.m.batch.no_object_type', { type: inst.type }) }); continue; }
    if (!ID.test(inst.name || '')) { problems.push({ code: 'batch.name', severity: 'error', text: say('plcprog.m.batch.is_not_a_name_a', { name: inst.name }) }); continue; }
    if (seen.has(inst.name.toUpperCase())) { problems.push({ code: 'batch.twice', severity: 'error', text: say('plcprog.m.batch.the_name_is_used_twice', { name: inst.name }) }); continue; }
    seen.add(inst.name.toUpperCase());
    const T = OBJECT_TYPES[inst.type]; decls.push('  ' + inst.name + ' : ' + T.fbName + ';'); calls.push(inst.name + '();');
    for (const m of [...T.members.in, ...T.members.out]) tags.push({ name: inst.name + '.' + m, path: program + '.' + inst.name + '.' + m, writable: T.members.in.includes(m) });
    screen.push(...T.screen(inst.name, y)); y += 30;
  }
  const types = [...new Set(instances.filter((i) => OBJECT_TYPES[i.type]).map((i) => i.type))];
  const units = [...types.map((t) => ({ name: OBJECT_TYPES[t].fbName, type: 'functionBlock', lang: 'ST', ret: '', decl: OBJECT_TYPES[t].decl, body: OBJECT_TYPES[t].body })), { name: program, type: 'program', lang: 'ST', ret: '', decl: 'VAR\n' + decls.join('\n') + '\nEND_VAR', body: calls.join('\n') }];
  return { units, tags, screen, problems, count: seen.size };
}

export function checkRecipe(r) {
  const out = [], bad = (code, text) => out.push({ code, severity: 'error', text }), names = new Set((r.parameters || []).map((p) => p.name));
  for (const p of r.parameters || []) { if (typeof p.value !== 'number' || !Number.isFinite(p.value)) bad('recipe.value', say('plcprog.m.batch.needs_a_number', { name: p.name })); else if ((p.min !== undefined && p.value < p.min) || (p.max !== undefined && p.value > p.max)) bad('recipe.range', say('plcprog.m.batch.is_outside_to', { name: p.name, value: p.value, min: p.min, max: p.max, unit: (p.unit ? ' ' + p.unit : '') })); }
  for (const ph of r.phases || []) {
    for (const k of Object.keys(ph.set || {})) if (!names.has(k)) bad('recipe.unknown', say('plcprog.m.batch.phase_sets_which_is_not', { name: ph.name, k }));
    if (!ph.until || (!ph.until.path && ph.until.time === undefined)) bad('recipe.until', say('plcprog.m.batch.phase_needs_an_end_condition', { name: ph.name }));
  }
  return out;
}
export function applyRecipe(r, ctl) {
  const problems = checkRecipe(r); if (problems.length) return { ok: false, written: [], problems };
  const written = [];
  for (const p of r.parameters) { if (!ctl.write(p.path, p.value)) { problems.push({ code: 'recipe.write', severity: 'error', text: say('plcprog.m.batch.the_controller_did_not_take', { name: p.name, path: p.path }) }); continue; } const back = ctl.read(p.path); if (back !== p.value) problems.push({ code: 'recipe.readback', severity: 'error', text: say('plcprog.m.batch.reads_back_not', { name: p.name, back, value: p.value }) }); else written.push(p.name); }
  return { ok: !problems.length, written, problems };
}
const OPS = { '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b };
export function runBatch(r, ctl, { maxMs = 600000 } = {}) {
  const problems = checkRecipe(r), log = []; if (problems.length) return { ok: false, log, time: 0, problems };
  const byName = new Map(r.parameters.map((p) => [p.name, p])), t0 = ctl.now; let ok = true;
  for (const ph of r.phases || []) {
    const start0 = ctl.now; log.push({ t: ctl.now - t0, phase: ph.name, event: 'start' });
    for (const [k, v] of Object.entries(ph.set || {})) { const p = byName.get(k); if (!ctl.write(p.path, v)) { problems.push({ code: 'recipe.write', severity: 'error', text: say('plcprog.m.batch.the_controller_did_not_take_2', { k }) }); ok = false; break; } }
    if (!ok) break;
    const limit = ph.timeout ?? maxMs; let done = false;
    while (ctl.now - start0 <= limit && ctl.now - t0 <= maxMs) {
      ctl.step();
      if (ph.until.time !== undefined ? ctl.now - start0 >= ph.until.time : OPS[ph.until.op || '=='](ctl.read(ph.until.path), ph.until.value)) { done = true; break; }
    }
    if (!done) { problems.push({ code: 'recipe.timeout', severity: 'error', text: say('plcprog.m.batch.phase_did_not_finish_in', { name: ph.name, limit }) }); log.push({ t: ctl.now - t0, phase: ph.name, event: 'timeout' }); ok = false; break; }
    log.push({ t: ctl.now - t0, phase: ph.name, event: 'done' });
  }
  return { ok: ok && !problems.length, log, time: ctl.now - t0, problems };
}

export class RedundantPair {
  constructor(model, { missLimit = 3 } = {}) {
    this.model = model; this.missLimit = missLimit; this.units = { A: this._make('A'), B: this._make('B') };
    this.active = 'A'; this.cycle = 0; this.log = []; this.switchover = null; this.held = new Map();
  }
  _make(name) { const s = start(this.model); return { name, ctl: s.controller, alive: true, missed: 0, role: name === 'A' ? 'active' : 'standby' }; }
  get standby() { return this.active === 'A' ? 'B' : 'A'; }
  _tags(ctl) { return ctl.tags().filter((t) => t.kind !== 'member' || true); }
  _sync(from, to) { for (const t of this._tags(from.ctl)) { const v = from.ctl.read(t.path); if (v !== undefined && v !== null) to.ctl.write(t.path, v); } to.ctl.now = from.ctl.now; }
  step() {
    const a = this.units[this.active], b = this.units[this.standby];
    this.cycle++;
    if (a.alive) {
      a.ctl.step(); b.missed = 0;
      for (const [addr, v] of a.ctl.io) this.held.set(addr, v);
      if (b.alive) this._sync(a, b);
    } else if (b.alive) {
      b.missed++;
      for (const [addr, v] of this.held) b.ctl.io.set(addr, v);   // outputs hold while the standby counts
      if (b.missed >= this.missLimit) {
        this.active = b.name; a.role = 'failed'; b.role = 'active'; b.missed = 0; this.switchover = { cycle: this.cycle, cycles: this.cycle - (this.failedAt || this.cycle) };
        this.log.push({ cycle: this.cycle, event: say('plcprog.m.batch.takeover_by', { name: b.name }) }); b.ctl.step();
      }
    }
    return this.active;
  }
  fail(name) { this.units[name].alive = false; this.units[name].role = 'failed'; if (name === this.active) this.failedAt = this.cycle; this.log.push({ cycle: this.cycle, event: name + ' failed' }); }
  revive(name) { const u = this.units[name], o = this.units[name === 'A' ? 'B' : 'A']; if (!o.alive) return false; u.alive = true; u.role = 'standby'; this._sync(o, u); this.log.push({ cycle: this.cycle, event: say('plcprog.m.batch.back_as_standby', { name }) }); return true; }
  read(path) { return this.units[this.active].ctl.read(path); }
  write(path, v) { return this.units[this.active].ctl.write(path, v); }
}
