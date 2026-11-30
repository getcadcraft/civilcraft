/* SPDX-License-Identifier: Apache-2.0 */
/**
 * variants.js — a vehicle or machine electrical system with variants (0.12 EC.3.2). DOM-free.
 *
 * One system holds every component and wire that any variant may have; each carries a condition ("when") over the system's options, and a variant is a choice for
 * each option. Resolving a variant keeps what its conditions allow, then checks that nothing is left hanging and the loads fit their supply.
 *   system = { format 'cadcraft-variants', version 1, name,
 *     options:  [{ id, name, choices: ['none', 'electric', …] }]                 a yes / no option has choices ['no', 'yes']
 *     variants: [{ id, name, select: { optionId: choice } }]
 *     components: [{ id, name, kind ('source' | 'load' | 'fuse' | 'ecu' | 'connector' | 'other'), when, amps (a load's current / a source's rating / a fuse's rating, A), via (fuse id feeding a load), weight (kg), part }]
 *     wires:      [{ id, from, to (component ids), mm2, len (mm), color, when }] }
 * Conditions: option names, = and !=, ! (or NOT), && (or AND), || (or OR), parentheses. "engine=electric && !trailer=no". A bare option name is true when its choice is
 * anything but 'no', 'none', 'off', 'false' or empty. An empty condition is always true. No eval: an own small parser.
 *
 *   parse(text) → { ok, ast, error } · evaluate(ast, select) → bool · cleanSystem(obj) · readSystem(text) · toText(system)
 *   resolve(system, variantId, { fuseLimit (share of a fuse's rating a load may use, 1), ampacity ({ mm2: A } the person's own table) }) → { components, wires, problems, loads, copperKg, wireMm }
 *   compare(system, idA, idB) → { onlyA: [{ type, id }], onlyB: [...] } · matrix(system) → { columns, rows } (X where a variant has it)
 *   COPPER_DENSITY (8960 kg/m³)
 */
export const FORMAT = 'cadcraft-variants';
export const VERSION = 1;
export const COPPER_DENSITY = 8960;   // kg/m3, a physical constant of copper at room temperature

const OFF = new Set(['no', 'none', 'off', 'false', '']);
function tokens(s) {
  const out = [], re = /\s*(&&|\|\||!=|=|!|\(|\)|[A-Za-z_][A-Za-z0-9_.\-]*|\S)/gy;
  let m; re.lastIndex = 0;
  while (re.lastIndex < s.length && (m = re.exec(s))) out.push(m[1]);
  return out.map((t) => (/^and$/i.test(t) ? '&&' : /^or$/i.test(t) ? '||' : /^not$/i.test(t) ? '!' : t));
}
export function parse(text) {
  const src = String(text ?? '').trim();
  if (!src) return { ok: true, ast: { t: 'true' }, error: '' };
  const tk = tokens(src);
  let i = 0;
  const err = (m) => { throw Object.assign(new Error(m), { at: i }); };
  const atom = () => {
    const t = tk[i];
    if (t === '(') { i++; const e = or(); if (tk[i] !== ')') err('close'); i++; return e; }
    if (t === '!') { i++; return { t: 'not', e: atom() }; }
    if (t === undefined || !/^[A-Za-z_]/.test(t)) err('atom');
    i++;
    if (tk[i] === '=' || tk[i] === '!=') { const op = tk[i++]; const v = tk[i]; if (v === undefined || !/^[A-Za-z0-9_.\-]+$/.test(v)) err('value'); i++; return { t: 'cmp', opt: t, op, v }; }
    return { t: 'opt', opt: t };
  };
  const and = () => { let l = atom(); while (tk[i] === '&&') { i++; l = { t: 'and', l, r: atom() }; } return l; };
  const or = () => { let l = and(); while (tk[i] === '||') { i++; l = { t: 'or', l, r: and() }; } return l; };
  try { const ast = or(); if (i < tk.length) err('extra'); return { ok: true, ast, error: '' }; } catch (e) { return { ok: false, ast: null, error: e.message }; }
}
export function evaluate(a, sel) {
  switch (a.t) {
    case 'true': return true;
    case 'not': return !evaluate(a.e, sel);
    case 'and': return evaluate(a.l, sel) && evaluate(a.r, sel);
    case 'or': return evaluate(a.l, sel) || evaluate(a.r, sel);
    case 'cmp': return a.op === '=' ? String(sel[a.opt] ?? '') === a.v : String(sel[a.opt] ?? '') !== a.v;
    case 'opt': return !OFF.has(String(sel[a.opt] ?? '').toLowerCase());
    default: return false;
  }
}
const optionsIn = (a, s = new Set()) => { if (a.t === 'opt' || a.t === 'cmp') s.add(a.opt); for (const k of ['e', 'l', 'r']) if (a[k]) optionsIn(a[k], s); return s; };

const str = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));
const arr = (a, max) => (Array.isArray(a) ? a.slice(0, max).filter((x) => x && typeof x === 'object') : []);
export function cleanSystem(o) {
  o = o && typeof o === 'object' ? o : {};
  const options = arr(o.options, 100).map((x, i) => ({ id: str(x.id, 30) || 'opt' + (i + 1), name: str(x.name), choices: (Array.isArray(x.choices) ? x.choices : ['no', 'yes']).slice(0, 30).map((c) => str(c, 30)).filter(Boolean) }));
  return { format: FORMAT, version: VERSION, name: str(o.name, 120), options,
    variants: arr(o.variants, 500).map((v, i) => ({ id: str(v.id, 30) || 'v' + (i + 1), name: str(v.name), select: Object.fromEntries(Object.entries(v.select && typeof v.select === 'object' ? v.select : {}).slice(0, 100).map(([k, c]) => [str(k, 30), str(c, 30)])) })),
    components: arr(o.components, 5000).map((c, i) => ({ id: str(c.id, 40) || 'c' + (i + 1), name: str(c.name), kind: ['source', 'load', 'fuse', 'ecu', 'connector', 'other'].includes(c.kind) ? c.kind : 'other', when: str(c.when, 200), amps: nb(c.amps), via: str(c.via, 40), weight: nb(c.weight), part: str(c.part, 60) })),
    wires: arr(o.wires, 20000).map((w, i) => ({ id: str(w.id, 40) || 'w' + (i + 1), from: str(w.from, 40), to: str(w.to, 40), mm2: nb(w.mm2), len: nb(w.len), color: str(w.color, 20), when: str(w.when, 200) })) };
}
export function readSystem(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', system: null }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', system: null };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', system: null };
  return { ok: true, error: '', system: cleanSystem(o) };
}
export const toText = (s) => JSON.stringify(s, null, 1);

/** Problems in the system itself (not in one variant): conditions that do not parse, options that do not exist, a choice that is not offered, duplicate ids. */
export function validate(sys) {
  const out = [], opt = new Map(sys.options.map((o) => [o.id, o]));
  const seen = new Set();
  for (const [kind, list] of [['component', sys.components], ['wire', sys.wires], ['variant', sys.variants], ['option', sys.options]]) { const ids = new Set(); for (const x of list) { if (ids.has(x.id)) out.push({ code: 'dup', kind, id: x.id }); ids.add(x.id); } }
  const cond = (kind, id, text) => {
    const p = parse(text);
    if (!p.ok) { out.push({ code: 'syntax', kind, id, text, why: p.error }); return; }
    for (const name of optionsIn(p.ast)) if (!opt.has(name)) out.push({ code: 'unknown.option', kind, id, option: name });
    const walk = (a) => { if (a.t === 'cmp' && opt.has(a.opt) && !opt.get(a.opt).choices.includes(a.v)) out.push({ code: 'unknown.choice', kind, id, option: a.opt, choice: a.v }); for (const k of ['e', 'l', 'r']) if (a[k]) walk(a[k]); };
    walk(p.ast);
  };
  for (const c of sys.components) cond('component', c.id, c.when);
  for (const w of sys.wires) cond('wire', w.id, w.when);
  for (const v of sys.variants) for (const [k, c] of Object.entries(v.select)) { const o = opt.get(k); if (!o) out.push({ code: 'unknown.option', kind: 'variant', id: v.id, option: k }); else if (!o.choices.includes(c)) out.push({ code: 'unknown.choice', kind: 'variant', id: v.id, option: k, choice: c }); }
  void seen;
  return out;
}

export function resolve(sys, variantId, { fuseLimit = 1, ampacity = null } = {}) {
  const v = sys.variants.find((x) => x.id === variantId);
  if (!v) return null;
  const on = (text) => { const p = parse(text); return p.ok ? evaluate(p.ast, v.select) : false; };
  const components = sys.components.filter((c) => on(c.when));
  const have = new Set(components.map((c) => c.id)), all = new Set(sys.components.map((c) => c.id));
  const problems = [], wires = [];
  for (const w of sys.wires) {
    if (!on(w.when)) continue;
    const miss = [w.from, w.to].filter((e) => !have.has(e));
    if (miss.length) { problems.push({ code: all.has(miss[0]) ? 'dangling' : 'unknown', wire: w.id, component: miss[0] }); continue; }
    wires.push(w);
  }
  const loads = new Map();
  for (const c of components) if (c.kind === 'load' && c.amps !== '') { const key = c.via || ''; loads.set(key, (loads.get(key) || 0) + c.amps); }
  for (const c of components) {
    if (c.kind === 'load' && c.via && !have.has(c.via)) problems.push({ code: 'nofuse', component: c.id, via: c.via });
    if (c.kind === 'fuse' && c.amps !== '') { const sum = loads.get(c.id) || 0; if (sum > c.amps * fuseLimit + 1e-9) problems.push({ code: 'fuse', component: c.id, load: Math.round(sum * 1000) / 1000, limit: Math.round(c.amps * fuseLimit * 1000) / 1000 }); }
  }
  const supply = components.filter((c) => c.kind === 'source' && c.amps !== '').reduce((s, c) => s + c.amps, 0), total = [...loads.values()].reduce((s, x) => s + x, 0);
  if (components.some((c) => c.kind === 'source') && total > supply + 1e-9) problems.push({ code: 'supply', load: Math.round(total * 1000) / 1000, supply });
  if (ampacity) for (const w of wires) {
    const dest = components.find((c) => c.id === w.to), src = components.find((c) => c.id === w.from);
    const a = [dest, src].filter((c) => c && c.kind === 'load' && c.amps !== '').map((c) => c.amps)[0];
    if (a !== undefined && w.mm2 !== '' && ampacity[w.mm2] !== undefined && a > ampacity[w.mm2] + 1e-9) problems.push({ code: 'ampacity', wire: w.id, amps: a, limit: ampacity[w.mm2], mm2: w.mm2 });
  }
  const wireMm = wires.reduce((s, w) => s + (w.len === '' ? 0 : w.len), 0);
  const copperKg = wires.reduce((s, w) => s + (w.len === '' || w.mm2 === '' ? 0 : COPPER_DENSITY * (w.mm2 * 1e-6) * (w.len / 1000)), 0);
  return { variant: v, components, wires, problems, loads: { total, supply, byFuse: Object.fromEntries(loads) }, copperKg: Math.round(copperKg * 1e6) / 1e6, wireMm, weight: Math.round(components.reduce((s, c) => s + (c.weight === '' ? 0 : c.weight), 0) * 1000) / 1000,
    unlengthed: wires.filter((w) => w.len === '').map((w) => w.id) };
}

export function compare(sys, a, b) {
  const A = resolve(sys, a), B = resolve(sys, b);
  if (!A || !B) return null;
  const ids = (r) => new Set([...r.components.map((c) => 'component:' + c.id), ...r.wires.map((w) => 'wire:' + w.id)]);
  const sa = ids(A), sb = ids(B);
  const list = (x, y) => [...x].filter((k) => !y.has(k)).map((k) => ({ type: k.split(':')[0], id: k.slice(k.indexOf(':') + 1) }));
  return { onlyA: list(sa, sb), onlyB: list(sb, sa) };
}
export function matrix(sys) {
  const res = sys.variants.map((v) => resolve(sys, v.id));
  const has = (r, type, id) => (type === 'component' ? r.components.some((c) => c.id === id) : r.wires.some((w) => w.id === id));
  const rows = [...sys.components.map((c) => ['component', c.id, c.name]), ...sys.wires.map((w) => ['wire', w.id, w.from + ' - ' + w.to])].map(([type, id, name]) => [type, id, name, ...res.map((r) => (has(r, type, id) ? 'X' : ''))]);
  return { columns: ['type', 'id', 'name', ...sys.variants.map((v) => v.name || v.id)], rows };
}
