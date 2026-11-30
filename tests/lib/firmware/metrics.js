/* SPDX-License-Identifier: Apache-2.0 */
/**
 * metrics.js — figures per function and the call graph (0.12 EC.17; DOM-free). Reads the tree of cparse.js.
 *
 * Cyclomatic complexity: McCabe, "A Complexity Measure", IEEE Trans. Software Engineering SE-2(4), 1976: v(G) = decisions + 1 for one
 * function. What counts as one decision HERE (tools differ, so it is said): each `if`, `while`, `do … while`, `for`, each `case` label
 * (not `default`), each `?:`, and each `&&` and `||` (the "extended" count that treats a short-circuit operator as a branch).
 * `switch` itself, `else`, `goto`, `break` and `return` add nothing.
 * Nesting depth: the deepest stack of `if`, loops and `switch` inside the function; an `else if` stays at the depth of its `if`.
 * Length: lines from the first line of the definition to its closing brace, both counted (comments and blank lines included).
 *
 *   functionFigures(fn) → { complexity, nesting, length, statements, returns }
 *   callsOf(fn) → { direct: [{ name, line }], indirect: [{ line }] }   indirect = a call through anything but a plain name (a pointer, a table)
 *   callGraph(functions) → { nodes: [{ name, file, line, defined, callers: [], callees: [] }], edges: [{ from, to, count }], cycles: [[names]],
 *                            external: [names called but not defined in the files], indirect: n, roots: [defined, never called] }
 *     cycles: Tarjan's strongly connected components (SIAM J. Computing 1(2), 1972) with more than one function, or one that calls itself.
 *     A call through a pointer is not followed: the graph says how many there are and stays silent about where they go.
 */
import { walk, bare } from './cparse.js';

export function functionFigures(fn) {
  let decisions = 0, statements = 0, returns = 0;
  walk(fn.body, (n) => {
    if (n.t === 'if' || n.t === 'while' || n.t === 'do' || n.t === 'for' || n.t === 'case' || n.t === 'cond') decisions++;
    else if (n.t === 'bin' && (n.op === '&&' || n.op === '||')) decisions++;
    if (n.t === 'return') returns++;
    if (['if', 'while', 'do', 'for', 'switch', 'goto', 'break', 'continue', 'return', 'expr', 'decl', 'asm'].includes(n.t)) statements++;
  });
  const depth = (s, d) => {
    if (!s) return d;
    switch (s.t) {
      case 'block': return Math.max(d, ...s.items.map((x) => depth(x, d)));
      case 'if': return Math.max(depth(s.then, d + 1), s.else ? (s.else.t === 'if' ? depth(s.else, d) : depth(s.else, d + 1)) : d + 1);
      case 'while': case 'do': case 'for': case 'switch': return depth(s.body, d + 1);
      case 'label': return depth(s.stmt, d);
      default: return d;
    }
  };
  return { complexity: decisions + 1, nesting: depth(fn.body, 0), length: fn.endLine - fn.line + 1, statements, returns };
}

export function callsOf(fn) {
  const direct = [], indirect = [];
  // a plain name that is a parameter or a variable of this function holds a pointer: a call through it is indirect
  const local = new Set((fn.params || []).map((p) => p.name).filter(Boolean));
  walk(fn.body, (n) => { if (n.t === 'decl') for (const it of n.items) if (it.name && !it.func) local.add(it.name); if (n.t === 'for' && n.init && n.init.t === 'decl') for (const it of n.init.items) if (it.name) local.add(it.name); });
  walk(fn.body, (n) => {
    if (n.t !== 'call' || n.builtinType) return;
    const f = bare(n.fn);
    if (f && f.t === 'id' && !local.has(f.v)) direct.push({ name: f.v, line: n.line }); else indirect.push({ line: n.line });
  });
  return { direct, indirect };
}

export function callGraph(functions) {
  const byName = new Map();
  for (const f of functions) if (!byName.has(f.name)) byName.set(f.name, f);
  const edges = new Map(), external = new Set(); let indirect = 0;
  const adj = new Map([...byName.keys()].map((k) => [k, new Set()]));
  const callers = new Map([...byName.keys()].map((k) => [k, new Set()]));
  for (const f of functions) {
    indirect += f.indirect || 0;
    for (const c of f.calls || []) {
      const k = f.name + '\u0000' + c;
      edges.set(k, (edges.get(k) || 0) + 1);
      if (byName.has(c)) { adj.get(f.name).add(c); callers.get(c).add(f.name); } else external.add(c);
    }
  }
  // Tarjan
  const index = new Map(), low = new Map(), on = new Set(), stack = [], comps = []; let idx = 0;
  const strong = (v) => {
    index.set(v, idx); low.set(v, idx); idx++; stack.push(v); on.add(v);
    for (const w of adj.get(v)) { if (!index.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); } else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w))); }
    if (low.get(v) === index.get(v)) { const c = []; let w; do { w = stack.pop(); on.delete(w); c.push(w); } while (w !== v); comps.push(c); }
  };
  for (const v of adj.keys()) if (!index.has(v)) strong(v);
  const cycles = comps.filter((c) => c.length > 1 || adj.get(c[0]).has(c[0])).map((c) => c.slice().sort());
  const nodes = [...byName.values()].map((f) => ({ name: f.name, file: f.file, line: f.line, defined: true, callees: [...new Set(f.calls || [])], callers: [...callers.get(f.name)].sort() }));
  return {
    nodes, cycles, external: [...external].sort(), indirect,
    edges: [...edges].map(([k, count]) => { const [from, to] = k.split('\u0000'); return { from, to, count }; }),
    roots: nodes.filter((n) => !n.callers.filter((c) => c !== n.name).length).map((n) => n.name),
  };
}
