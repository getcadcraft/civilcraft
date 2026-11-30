/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Controller: a whole project on the soft PLC (0.12 EC.18). Several tasks, each running one PROGRAM on its own interval, sharing the global
 * variables and the process image; watch and force on any variable or address; motion axes and plants stepped with the clock.
 *
 *   tasks       project.tasks [{name, interval (ms), priority, program}]; with none, one task runs the first PROGRAM every cycleMs.
 *               The clock ticks by the greatest common divisor of the intervals. A task runs on the ticks its interval divides; tasks due
 *               on the same tick run in priority order (0 first, the way PLCopen XML numbers them), then by name. No pre-emption: a tick
 *               is instantaneous in simulated time.
 *   paths       'Program.Var', 'Program.Instance.Member', 'GlobalVar', or an address '%QX0.0'. Names are case-insensitive.
 *   force       a forced path is written before and after every scan, so the program reads the forced value and the world sees it.
 * It only composes Runtime (runtime.js): one Runtime per task, their `globals`, `globalDecl` and `io` maps made the same objects.
 */
import { Runtime } from './runtime.js';
import { problem } from './st.js';
import { makeMsg } from './words.js';
/* i18n-ignore-start: the English source of the keys below */
export const MESSAGES = {
  'ccplc.controller.task_names_missing_program': 'Task {task} names the program {program}, which the project does not have',
  'ccplc.controller.program_in_two_tasks': 'The program {program} is run by more than one task; they share nothing but the globals',
};
/* i18n-ignore-end */
const msg = makeMsg(MESSAGES);

const gcd = (a, b) => { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) [a, b] = [b, a % b]; return a || 1; };

export class Controller {
  /** @param project the lib/plc project  @param opts {cycleMs = 10, world (motion.js MotionWorld), plants: [{plant, sense, command}]} */
  constructor(project, opts = {}) {
    this.project = project; this.world = opts.world || null; this.plants = opts.plants || []; this.problems = [];
    const programs = [...project.pous.values()].filter((p) => p.type === 'program');
    let tasks = (project.tasks || []).filter((t) => t && t.program);
    if (!tasks.length && programs.length) tasks = [{ name: 'Main', interval: opts.cycleMs ?? 10, priority: 1, program: programs[0].name }];
    this.tasks = [];
    for (const t of tasks) {
      const interval = Math.max(1, Math.round(Number(t.interval) || (opts.cycleMs ?? 10)));
      const pou = project.pous.get(String(t.program).toUpperCase());
      if (!pou || pou.type !== 'program') { this.problems.push(problem('task-program', 'error', msg('ccplc.controller.task_names_missing_program', { task: t.name, program: t.program }), { task: t.name })); continue; }
      const rt = new Runtime(project, { program: pou.name, cycleMs: interval });
      if (this.tasks.length) { rt.globals = this.tasks[0].rt.globals; rt.globalDecl = this.tasks[0].rt.globalDecl; rt.io = this.tasks[0].rt.io; }
      this.tasks.push({ name: t.name, interval, priority: Number(t.priority) || 0, program: pou.name, key: pou.name.toUpperCase(), rt, runs: 0 });
    }
    const seen = new Set();
    for (const t of this.tasks) { if (seen.has(t.key)) this.problems.push(problem('task-twice', 'warning', msg('ccplc.controller.program_in_two_tasks', { program: t.program }), { task: t.name })); seen.add(t.key); }
    this.tasks.sort((a, b) => a.priority - b.priority || (a.name < b.name ? -1 : 1));
    this.tick = this.tasks.reduce((g, t) => gcd(g, t.interval), this.tasks[0] ? this.tasks[0].interval : (opts.cycleMs ?? 10));
    this.now = 0; this.ticks = 0; this.forces = new Map(); this.trace = []; this.watching = [];
    this.io = this.tasks[0] ? this.tasks[0].rt.io : new Map();
    this.globals = this.tasks[0] ? this.tasks[0].rt.globals : new Map();
    this.globalDecl = this.tasks[0] ? this.tasks[0].rt.globalDecl : new Map();
  }
  get allProblems() { const out = [...this.problems]; for (const t of this.tasks) for (const p of t.rt.problems) if (!out.includes(p)) out.push(p); return out; }
  taskOf(program) { return this.tasks.find((t) => t.key === String(program).toUpperCase()) || null; }
  resolve(path) {
    const s = String(path).trim();
    if (s.startsWith('%')) return { kind: 'io', key: s.toUpperCase() };
    const parts = s.toUpperCase().split('.');
    const t = parts.length > 1 ? this.taskOf(parts[0]) : null;
    if (t) return t.rt.get(parts.slice(1).join('.')) === undefined ? null : { kind: 'var', rt: t.rt, name: parts.slice(1).join('.'), task: t };
    if (this.globals.has(parts[0])) return { kind: 'var', rt: this.tasks[0].rt, name: parts.join('.'), global: true };
    if (this.tasks.length === 1 && this.tasks[0].rt.main && this.tasks[0].rt.main.vars.has(parts[0])) return { kind: 'var', rt: this.tasks[0].rt, name: parts.join('.') };
    return null;
  }
  read(path) { const r = this.resolve(path); if (!r) return undefined; if (r.kind === 'io') return this.io.get(r.key); const v = r.rt.get(r.name); return v !== null && typeof v === 'object' ? undefined : v; }
  write(path, value) { const r = this.resolve(path); if (!r) return false; if (r.kind === 'io') { this.io.set(r.key, value); return true; } return r.rt.set(r.name, value); }
  force(path, value) { if (!this.resolve(path)) return false; this.forces.set(String(path).trim().toUpperCase(), value); this.write(path, value); return true; }
  unforce(path) { return this.forces.delete(String(path).trim().toUpperCase()); }
  applyForces() { for (const [p, v] of this.forces) this.write(p, v); }
  /** Every variable a person can watch: [{path, type, kind, address?}] (program variables, one level of function block members, globals). */
  tags() {
    const out = [], std = (inst) => inst && typeof inst === 'object' && inst.vars instanceof Map;
    for (const [k, d] of this.globalDecl) if (!std(this.globals.get(k))) out.push({ path: d.name || k, type: d.type, kind: 'global', address: d.addr || null });
    for (const t of this.tasks) {
      if (!t.rt.main) continue;
      for (const [k, d] of t.rt.main.decl) {
        const v = t.rt.main.vars.get(k), base = t.program + '.' + (d.name || k);
        if (std(v)) { for (const [mk, md] of v.decl) if (!std(v.vars.get(mk))) out.push({ path: base + '.' + mk, type: md.type, kind: 'member', of: d.type }); }
        else out.push({ path: base, type: d.type, kind: d.kind || 'local', address: d.addr || null });
      }
    }
    return out;
  }
  record(...paths) { this.watching = paths.map(String); return this; }
  /** One tick of the clock. */
  step() {
    const io = this.io;
    for (const b of this.plants) { const s = b.plant.sense(); for (const [addr, name] of Object.entries(b.sense || {})) if (name in s) io.set(addr.toUpperCase(), s[name]); }
    for (const [k, d] of this.globalDecl) if (d.addr && /^%[IM]/.test(d.addr) && io.has(d.addr)) this.globals.set(k, io.get(d.addr));
    for (const t of this.tasks) {
      if (this.now % t.interval !== 0) continue;
      this.applyForces();
      t.rt.now = this.now; t.rt.scan(0); t.runs++;
      if (this.forces.size) { this.applyForces(); for (const [k, d] of t.rt.main.decl) if (d.addr && /^%[QM]/.test(d.addr)) io.set(d.addr, t.rt.main.vars.get(k)); }   // a forced output variable reaches its address too
    }
    for (const [k, d] of this.globalDecl) if (d.addr && /^%[QM]/.test(d.addr)) io.set(d.addr, this.globals.get(k));
    this.applyForces();
    for (const b of this.plants) { for (const [addr, name] of Object.entries(b.command || {})) if (io.has(addr.toUpperCase())) b.plant.command(name, io.get(addr.toUpperCase())); b.plant.step(this.tick); }
    this.now += this.tick; this.ticks++;
    if (this.world) this.world.step(this.now);
    if (this.watching.length) this.trace.push({ t: this.now, v: Object.fromEntries(this.watching.map((p) => [p, this.read(p)])) });
  }
  /** Run for `ms` of simulated time, or until `until(this)` is true (checked after each tick). → ticks run */
  run(ms, until) { const n = Math.round(ms / this.tick); let i = 0; for (; i < n; i++) { this.step(); if (until && until(this)) { i++; break; } } return i; }
}
