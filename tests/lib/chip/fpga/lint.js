/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lint.js — a lint of Verilog modules as the reader sees them (0.12 EC.16). DOM-free. Our own rules, in plain words; a help while
 * writing, not a replacement for a synthesis tool's own messages. VHDL is not linted this round.
 *
 *   lintModules(modules) → rows [{ code, severity, vars, file, line }]
 *   lint.latch        a block with no clock assigns a signal on some paths only: a latch is inferred
 *   lint.case         a case with no default in a block with no clock
 *   lint.sens         a block with a written sensitivity list reads a signal that is not in the list
 *   lint.blocking     a clocked block assigns with = (use <=)
 *   lint.nonblocking  a block with no clock assigns with <= (use =)
 *   lint.mixed        one signal is assigned with = in one place and <= in another
 *   lint.multi        a signal is assigned in more than one always block, or in a block and an assign
 *   lint.undriven     a signal is read but nothing assigns it
 *   lint.unused       a signal is assigned but nothing reads it
 *   lint.loop         continuous assignments form a loop
 *   lint.width        an assign joins two whole signals of different widths
 *   lint.clockdata    a signal is used as a clock and also as data
 */
import { collectIds, rangeBits, paramEnv } from '../hdl/verilog.js';

const idsOf = (e, lvalue = false) => { const o = []; if (e) collectIds(e, o, lvalue); return [...new Set(o.map((n) => n.name))]; };

export function lintModules(modules) {
  const rows = [];
  for (const m of modules) {
    if (m.lang !== 'verilog') continue;
    const R = (code, severity, vars, line) => rows.push({ code, severity, vars: { module: m.name, ...vars }, file: m.file, line: line || m.line, source: 'fpga-lint' });
    const isSig = (n) => !!m.nets[n];
    const writers = new Map(), kinds = new Map(), read = new Set(), clocks = new Set();
    const noteWrite = (n, where, line) => { if (!isSig(n)) return; (writers.get(n) || writers.set(n, []).get(n)).push({ where, line }); };
    (m.assigns || []).forEach((a, i) => { for (const n of idsOf(a.lhs, true)) noteWrite(n, 'assign' + i, a.line); for (const n of idsOf(a.rhs)) read.add(n); });
    (m.blocks || []).forEach((b, bi) => {
      if (b.kind === 'initial' || !b.body) { for (const n of b.reads || []) read.add(n); return; }
      const clocked = (b.edges || []).length > 0;
      for (const e of b.edges || []) clocks.add(e.name);
      const edgeNames = new Set((b.edges || []).map((e) => e.name));
      const seen = new Set(), bodyReads = new Set();
      /** Signals assigned on every path through a list of statements. */
      const always = (list) => {
        const all = new Set();
        for (const s of list) {
          if (s.k === 'asg') { for (const n of s.lhs) { if (!isSig(n)) continue; all.add(n); if (!seen.has(n)) { seen.add(n); noteWrite(n, 'block' + bi, s.line); }
            const k = s.nb ? 'nb' : 'b'; if (!kinds.has(n)) kinds.set(n, new Map()); if (!kinds.get(n).has(k)) kinds.get(n).set(k, s.line);
            if (clocked && !s.nb) R('lint.blocking', 'warning', { name: n }, s.line);
            if (!clocked && s.nb) R('lint.nonblocking', 'warning', { name: n }, s.line); }
            for (const n of s.rhs) { read.add(n); bodyReads.add(n); } }
          else if (s.k === 'if') { for (const n of s.cond) { read.add(n); bodyReads.add(n); } const a = always(s.then), b2 = s.else ? always(s.else) : new Set(); for (const n of a) if (b2.has(n)) all.add(n); }
          else if (s.k === 'case') { for (const n of s.sel) { read.add(n); bodyReads.add(n); } const sets = s.items.map(always); if (!clocked && !s.def) R('lint.case', 'warning', {}, s.line); if (s.def && sets.length) for (const n of sets[0]) if (sets.every((x) => x.has(n))) all.add(n); }
        }
        return all;
      };
      const full = always(b.body);
      if (!clocked) {
        for (const n of seen) if (!full.has(n)) R('lint.latch', 'warning', { name: n }, b.line);
        if (!b.star && b.kind === 'always' && (b.sens || []).length) { const listed = new Set(b.sens); for (const n of bodyReads) if (isSig(n) && !listed.has(n) && !seen.has(n)) R('lint.sens', 'warning', { name: n }, b.line); }
      }
      for (const n of b.reads || []) if (!edgeNames.has(n)) read.add(n);
    });
    const onInst = new Set(); for (const inst of m.instances || []) for (const c of inst.conns) for (const n of idsOf(c.expr)) onInst.add(n);
    for (const [n, k] of kinds) if (k.size > 1) R('lint.mixed', 'warning', { name: n }, Math.max(...k.values()));
    for (const [n, w] of writers) { const places = new Set(w.map((x) => x.where)); if (places.size > 1 && [...places].some((p) => p.startsWith('block'))) R('lint.multi', 'error', { name: n, n: places.size }, w[w.length - 1].line); }
    const ports = new Map(m.ports.map((p) => [p.name, p.dir]));
    for (const n of Object.keys(m.nets)) {
      if (onInst.has(n)) continue;
      const w = writers.has(n), r = read.has(n) || clocks.has(n), dir = ports.get(n);
      if (!w && r && dir !== 'input' && dir !== 'inout') R('lint.undriven', 'warning', { name: n }, m.nets[n].line);
      if (!w && !r && dir === 'output') R('lint.undriven', 'warning', { name: n }, m.nets[n].line);
      if (w && !r && !dir) R('lint.unused', 'note', { name: n }, m.nets[n].line);
      if (!w && !r && !dir) R('lint.unused', 'note', { name: n }, m.nets[n].line);
    }
    for (const n of clocks) if (isSig(n) && [...(m.assigns || [])].some((a) => idsOf(a.rhs).includes(n))) R('lint.clockdata', 'warning', { name: n }, m.nets[n].line);
    // loops through continuous assignments
    const g = new Map(); for (const a of m.assigns || []) for (const l of idsOf(a.lhs, true)) for (const r of idsOf(a.rhs)) if (isSig(l) && isSig(r)) (g.get(l) || g.set(l, new Set()).get(l)).add(r);
    const state = new Map(), told = new Set();
    const dfs = (n, path) => { state.set(n, 1); for (const x of g.get(n) || []) { if (state.get(x) === 1) { const loop = [...path.slice(path.indexOf(x)), x], key = loop.slice(0, -1).sort().join(); if (!told.has(key)) { told.add(key); R('lint.loop', 'error', { path: loop.join(' → ') }, (m.assigns.find((a) => idsOf(a.lhs, true).includes(x)) || {}).line); } } else if (!state.get(x)) dfs(x, [...path, x]); } state.set(n, 2); };
    for (const n of g.keys()) if (!state.get(n)) dfs(n, [n]);
    // widths of whole-signal assigns
    let env = null; const width = (n) => { try { env = env || paramEnv(m); const b = rangeBits(m.nets[n].width, env); return b ? b.width : null; } catch { return null; } };
    for (const a of m.assigns || []) if (a.lhs.k === 'id' && a.rhs.k === 'id' && isSig(a.lhs.name) && isSig(a.rhs.name)) { const wl = width(a.lhs.name), wr = width(a.rhs.name); if (wl && wr && wl !== wr) R('lint.width', 'warning', { to: a.lhs.name, from: a.rhs.name, tobits: wl, frombits: wr }, a.line); }
  }
  const sev = { error: 0, warning: 1, note: 2 };
  return rows.sort((a, b) => sev[a.severity] - sev[b.severity] || a.file.localeCompare(b.file) || a.line - b.line || a.code.localeCompare(b.code));
}

// i18n-ignore-start: English wording of the rows for tests and logs; the panel shows its own keys (chip.fpga.row.*)
export const LINT_TEXT = Object.freeze({
  'lint.latch': '{name} is not assigned on every path of a block with no clock: a latch is inferred',
  'lint.case': 'A case with no default in a block with no clock',
  'lint.sens': '{name} is read in the block but is not in its sensitivity list',
  'lint.blocking': '{name} is assigned with = in a clocked block (use <=)',
  'lint.nonblocking': '{name} is assigned with <= in a block with no clock (use =)',
  'lint.mixed': '{name} is assigned with = in one place and <= in another',
  'lint.multi': '{name} is assigned in {n} places (more than one always block, or a block and an assign)',
  'lint.undriven': '{name} is used but nothing assigns it',
  'lint.unused': '{name} is never read',
  'lint.loop': 'Continuous assignments form a loop: {path}',
  'lint.width': '{to} is {tobits} bits but is assigned from {from}, which is {frombits} bits',
  'lint.clockdata': '{name} is used as a clock and also as data',
});
// i18n-ignore-end
