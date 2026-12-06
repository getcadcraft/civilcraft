/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bridge.js — the host side of the `cadcraft` Python module (PY.1). DOM-free, no app imports.
 *
 *   describeTools(defs) → [{ name, py, group, title, summary, doc, args: [{ name, py, required, type, description }] }]
 *       defs = what an app offers: [{ name, title?, description, group, inputSchema? }]. `py` is the tool's name made a valid
 *       Python identifier; each argument likewise (a Python keyword gets a trailing underscore). The module is generated from
 *       this list at run time, so a tool the app adds later shows up with no change here.
 *   makeToolHost({ list, call, app, step? }) → { job(), handler(name, args), run(label, fn) }
 *       list() → the app's tool definitions; call(name, args) → the tool's result (plain data, or an MCP-style
 *       { content, structuredContent, isError } which is unwrapped); step(label, fn) groups every edit made while fn runs into
 *       one undo step (the app's own hook: host.control.step). handler(name, args) answers the calls Python makes.
 */
import { checkSchema } from './schema.js';
import { say } from './words.js';

const PY_KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'match', 'case', 'type']);

/** Any text → a valid Python identifier (letters, digits, _; not a keyword; not starting with a digit). */
export function pyName(text) {
  let s = String(text).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) s = 'x';
  if (/^[0-9]/.test(s)) s = '_' + s;
  if (PY_KEYWORDS.has(s) && s !== 'type') s += '_';
  return s;
}
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const firstSentence = (s) => { const t = oneLine(s); const m = t.match(/^(.+?[.!?])(\s|$)/); return (m ? m[1] : t).slice(0, 160); };
// i18n-ignore: the type code is data the panel parses (callTemplate); the doc line below shows it through docType
const typeText = (p) => { if (!p || typeof p !== 'object') return 'any'; if (p.enum) return 'one of ' + p.enum.map((x) => JSON.stringify(x)).join(', '); const t = Array.isArray(p.type) ? p.type.join(' or ') : p.type; return ({ integer: 'int', number: 'float', string: 'str', boolean: 'bool', array: 'list', object: 'dict' })[t] || t || 'any'; };

/** The type code as a person reads it in the tool's doc (the code itself stays machine-readable). */
// i18n-ignore: reads the machine type code made by typeText above
const docType = (t) => (t.startsWith('one of ') ? say('pyhost.tool.type.oneof', { values: t.slice(7) }) : t);

export function describeTools(defs) {
  const used = new Set(['tools', 'app', 'ToolError']);
  const out = [];
  for (const d of defs) {
    if (!d || typeof d.name !== 'string') continue;
    let py = pyName(d.name);
    if (used.has(py)) { let i = 2; while (used.has(py + '_' + i)) i++; py = py + '_' + i; }
    used.add(py);
    const sc = d.inputSchema && typeof d.inputSchema === 'object' ? d.inputSchema : {};
    const props = sc.properties && typeof sc.properties === 'object' ? sc.properties : {};
    const req = new Set(Array.isArray(sc.required) ? sc.required : []);
    const taken = new Set();
    const args = Object.keys(props).filter((k) => k !== 'preview').map((k) => {
      let a = pyName(k);
      if (taken.has(a)) { let i = 2; while (taken.has(a + '_' + i)) i++; a += '_' + i; }
      taken.add(a);
      return { name: k, py: a, required: req.has(k), type: typeText(props[k]), description: oneLine(props[k] && props[k].description) };
    });
    // required arguments first (a Python signature of keyword-only parameters may list them in any order, but this reads best)
    args.sort((a, b) => Number(b.required) - Number(a.required));
    const lines = [oneLine(d.description || d.title || d.name), '', say('pyhost.tool.group', { group: d.group })];
    if (args.length) { lines.push('', say('pyhost.tool.args')); for (const a of args) lines.push('  ' + say(a.required ? 'pyhost.tool.arg.required' : 'pyhost.tool.arg.optional', { name: a.py, type: docType(a.type) }) + (a.description ? ': ' + a.description : '')); }
    lines.push('', say('pyhost.tool.returns'));
    out.push({ name: d.name, py, group: d.group, title: String(d.title || d.name), summary: firstSentence(d.description || d.title || d.name), doc: lines.join('\n'), args });
  }
  return out;
}

/** An MCP-style result → plain data, or an Error with the tool's message. */
export function unwrapResult(r) {
  if (r && typeof r === 'object' && Array.isArray(r.content)) {
    const text = r.content.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n');
    if (r.isError) throw new Error(text || say('pyhost.tool.failed'));
    if (r.structuredContent !== undefined) return r.structuredContent;
    try { return JSON.parse(text); } catch { return text; }
  }
  return r === undefined ? null : r;
}

export function makeToolHost({ list, call, app = '', step = null, groups = ['read', 'edit', 'save', 'export'], extras = [] } = {}) {
  const defs = () => (list() || []).filter((d) => groups.includes(d.group));
  const find = (name) => defs().find((d) => d.name === name) || null;
  return {
    /** The job's tool list: sent to Python when a run starts. */
    job() { return { app, tools: describeTools(defs()), ...(extras.length ? { extras } : {}) }; },   // PY.2: extras = Python source run after the cadcraft module (an app's comfort layer)
    /** Python called the tool `name` with these arguments (an object). */
    async handler(name, args) {
      if (name !== 'tool') throw new Error(say('pyhost.tool.unknown-call', { name: String(name).slice(0, 40) }));
      const [tool, given] = args;
      const d = find(String(tool));
      if (!d) throw new Error(say(app ? 'pyhost.tool.missing' : 'pyhost.tool.missing-here', { tool: String(tool).slice(0, 60), app }));
      const a = given && typeof given === 'object' && !Array.isArray(given) ? JSON.parse(JSON.stringify(given)) : {};
      const problems = checkSchema(d.inputSchema, a);
      if (problems.length) throw new Error(say('pyhost.tool.invalid', { problems: problems.slice(0, 8).join(' ') }));
      return unwrapResult(await call(d.name, a));
    },
    /** fn runs the script; every edit it makes is one undo step. */
    run(label, fn) { return step ? step(label, fn) : fn(); },
  };
}
