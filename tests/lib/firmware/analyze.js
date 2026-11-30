/* SPDX-License-Identifier: Apache-2.0 */
/**
 * analyze.js — one call that reads a set of C files and gives the checks, the figures and the call graph (0.12 EC.17; DOM-free).
 *
 *   analyze(files, { defines, limits }) → {
 *     units      [{ file, notHandled, assumed, problems }]                 one per .c file (headers are read where they are included)
 *     functions  [{ name, file, line, endLine, static, complexity, nesting, length, statements, returns, params, calls: [names], indirect }]
 *     graph      callGraph(functions)
 *     findings   [{ rule, category, file, line, vars }]                    sorted by file, line, rule; the same finding from two units once
 *     problems   [{ code, severity, file, line, vars }]                    what could not be read (syntax, #error, a missing file)
 *     notHandled [{ code, file, line, detail }]                            what the preprocessor passed over, once each
 *     assumed    [type names taken as types because no opened file defines them]
 *     over       [{ fn, file, line, what: 'complexity' | 'nesting' | 'length', value, limit }]   figures over the person's limits
 *     counts     { files, units, functions, findings, byRule: { '15.6': n }, byCategory }
 *   }
 * Limits (defaults are common house figures, not from any standard: complexity 10 is McCabe's own suggestion in the 1976 paper).
 */
import { tokenize } from './ctoken.js';
import { preprocess } from './cpp.js';
import { parse } from './cparse.js';
import { functionFigures, callsOf, callGraph } from './metrics.js';
import { RULES, checkTokens, checkDirectives, checkTree, checkProject } from './misra.js';

export const DEFAULT_LIMITS = Object.freeze({ complexity: 10, nesting: 4, length: 60 });
const isUnit = (n) => /\.c$/i.test(n);
export const isSource = (n) => /\.(c|h|inc)$/i.test(n);

export function analyze(files, { defines = {}, limits = DEFAULT_LIMITS } = {}) {
  const names = Object.keys(files).filter(isSource).sort(), cache = new Map();
  const units = [], problems = [], notHandled = [], assumed = new Set(), raw = [], functions = [], seenFn = new Set(), parsedUnits = [];
  const nhSeen = new Set();
  for (const name of names) { const lx = tokenize(files[name], name); cache.set(name, lx); raw.push(...checkTokens(name, lx)); for (const n of lx.notes) if (n.code === 'open_comment' || n.code === 'open_literal' || n.code === 'stray') problems.push({ code: 'lex.' + n.code, severity: 'error', file: name, line: n.line, vars: { what: n.detail } }); }
  const included = new Set();
  for (const name of names.filter(isUnit)) {
    const pp = preprocess(files, name, { defines, cache });
    for (const i of pp.includes) included.add(i.file);
    const parsed = parse(pp.tokens);
    const u = { file: name, notHandled: pp.notHandled, assumed: parsed.assumed, problems: [...pp.problems, ...parsed.problems] };
    units.push(u); parsedUnits.push({ name, pp, parsed });
    for (const n of pp.notHandled) { const k = n.code + '|' + n.detail; if (!nhSeen.has(k)) { nhSeen.add(k); notHandled.push(n); } }
    for (const a of parsed.assumed) assumed.add(a);
    for (const m of parsed.macroCalls) { const k = 'macro_call|' + m.name; if (!nhSeen.has(k)) { nhSeen.add(k); notHandled.push({ code: 'macro_call', file: m.file, line: m.line, detail: m.name }); } }
    for (const pr of u.problems) problems.push({ ...pr, severity: 'error' });
    raw.push(...checkDirectives(pp));
    for (const ext of parsed.unit) {
      if (ext.t !== 'func') continue;
      const k = ext.name + '|' + ext.file + '|' + ext.line; if (seenFn.has(k)) continue; seenFn.add(k);
      const c = callsOf(ext);
      functions.push({ name: ext.name, file: ext.file, line: ext.line, endLine: ext.endLine, static: ext.storage === 'static', params: ext.params.length, ...functionFigures(ext), calls: c.direct.map((x) => x.name), indirect: c.indirect.length });
    }
  }
  for (const name of names) if (!isUnit(name) && !included.has(name)) problems.push({ code: 'unit.header_alone', severity: 'info', file: name, line: 0, vars: {} });
  // what each known function gives back (for the unused-value check) and which names the project defines
  const returnsValue = new Map(), defined = new Set(functions.map((f) => f.name));
  for (const { parsed } of parsedUnits) for (const ext of parsed.unit) {
    if (ext.t === 'func') returnsValue.set(ext.name, !ext.retVoid);
    else if (!ext.typedef) for (const it of ext.items) if (it.func && !returnsValue.has(it.name)) returnsValue.set(it.name, !it.retVoid);
  }
  for (const { parsed } of parsedUnits) raw.push(...checkTree(parsed, { returnsValue, defined }));
  const graph = callGraph(functions);
  raw.push(...checkProject(graph));
  const seen = new Set(), findings = [];
  for (const f of raw) { const k = f.rule + '|' + f.file + '|' + f.line + '|' + (f.vars.name || f.vars.what || f.vars.fn || ''); if (seen.has(k)) continue; seen.add(k); findings.push(f); }
  const num = (r) => r.split('.').map(Number);
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || num(a.rule)[0] - num(b.rule)[0] || num(a.rule)[1] - num(b.rule)[1]);
  const over = [];
  for (const f of functions) for (const what of ['complexity', 'nesting', 'length']) if (limits[what] > 0 && f[what] > limits[what]) over.push({ fn: f.name, file: f.file, line: f.line, what, value: f[what], limit: limits[what] });
  const byRule = {}, byCategory = { mandatory: 0, required: 0, advisory: 0 };
  for (const f of findings) { byRule[f.rule] = (byRule[f.rule] || 0) + 1; byCategory[f.category]++; }
  const pseen = new Set(), uniqProblems = problems.filter((p) => { const k = p.code + '|' + p.file + '|' + p.line; if (pseen.has(k)) return false; pseen.add(k); return true; });
  return { units, functions, graph, findings, problems: uniqProblems, notHandled, assumed: [...assumed].sort(), over, rules: RULES, counts: { files: names.length, units: units.length, functions: functions.length, findings: findings.length, byRule, byCategory } };
}
