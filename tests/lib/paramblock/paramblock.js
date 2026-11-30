/* SPDX-License-Identifier: Apache-2.0 */
/**
 * paramblock.js — parametric blocks: a block whose shape follows its parameters (0.12 PB.1). DOM-free. CANONICAL COPY in lib/paramblock/;
 * the apps carry byte-identical copies (node tools/paramblock/sync.mjs <host>). It imports only ./expr.js (the shared expression language:
 * never eval), so any host that has expr.js can run it. The host gives the geometry operations (`ops`), so this file knows nothing about how
 * a host stores a line or an arc. First host: CadCraft (blockparams.js). Written for SuperCad Studio and BimCraft as later hosts.
 *
 * A parametric block adds four lists to a block's parameters (blockparams.js `bp`; a Library item carries the same lists as `dynamic`):
 *
 *   params[i] gains a value set:  min?, max?, step? (an increment counted from min, else from 0), list? ([numbers]: the only values allowed)
 *
 *   acts    what the parameters do to the block's objects, applied in order. Every text value is a formula over the parameters.
 *           Every action may carry `keys` ([object keys]; absent = every object) and `when` (a formula: skipped when it gives 0).
 *     { t: 'stretch', x0, y0, x1, y1, dx, dy }   the points of the objects inside the frame x0,y0 – x1,y1 move by dx, dy (like STRETCH)
 *     { t: 'move', dx, dy }                      the objects move whole
 *     { t: 'rotate', a, cx, cy }                 turned by a degrees about cx, cy
 *     { t: 'scale', s, cx, cy }                  scaled by s about cx, cy
 *     { t: 'mirror', x0, y0, x1, y1 }            mirrored across the line (use `when` to make it a flip)
 *     { t: 'array', n, dx, dy, rows?, rdx?, rdy? }   n of them in all, each dx, dy from the one before; rows more rows, each rdx, rdy further
 *     { t: 'polar', n, cx, cy, a }               n of them in all, each turned a degrees more about cx, cy
 *     { t: 'set', key, f: { field: formula } }   one object's own numbers (the host says which fields an object has)
 *     { t: 'label', key, text }                  a text object's words: 'W {W} x {D:1}' puts the values in (':1' = decimals)
 *     { t: 'show' }                              with `when`: the objects are there only while it gives a number other than 0
 *
 *   grips   handles on a placed block
 *     { t: 'linear', name, param, x, y, ax, ay, m? }   dragging along the direction ax, ay changes param by m (default 1; a number or a formula,
 *                                                      '1 / Pitch' for a count) times the distance
 *     { t: 'angle', name, param, x, y, cx, cy, a0?, s? }   dragging round cx, cy sets param to s × (the direction's angle in degrees − a0);
 *                                                      a0 and s (1 or −1) are numbers or formulas, so a mirrored block still reads the right way
 *     { t: 'flip', name, param, x, y }                 a click switches a yes/no parameter
 *     { t: 'list', name, x, y, param | table | vis }   a click lists the parameter's allowed values, a size table's rows, or a visibility parameter's states
 *
 *   tables  size tables: [{ name, cols: [parameter names], rows: [{ name, vals: [a formula per column] }] }]. Choosing a row sets those parameters.
 *
 *   k       drawing units per parameter unit, for lengths (a Library item is in millimetres; a drawing in inches places it with k = 1 / 25.4).
 *           Parameters keep their own unit; every length an action or a grip works out is multiplied by k. Angles and counts are not.
 *
 * ops (the host's geometry): move(e, dx, dy) → e · rotate(e, radians, cx, cy, degrees) → e · scale(e, s, cx, cy) → e · mirror(e, x0, y0, x1, y1) → e ·
 *   stretch(e, inside(p) → bool, dx, dy) → e | null (null = nothing in it moved) · set(e, { field: number }, k) → e | null · label(e, text) → e | null ·
 *   key(e) → the object's key (an integer) or undefined
 */
import { parse, evaluate, formatNumber, literal } from './expr.js';

export const PB_LIMITS = Object.freeze({ acts: 400, grips: 40, tables: 12, cols: 24, rows: 400, keys: 100000, list: 200, expr: 400, label: 64, text: 200, copies: 2000, out: 200000, fields: 24 });
export const ACT_TYPES = ['stretch', 'move', 'rotate', 'scale', 'mirror', 'array', 'polar', 'set', 'label', 'show'];
export const GRIP_TYPES = ['linear', 'angle', 'flip', 'list'];
/** The formula fields each action needs (and may have). */
const ACT_FIELDS = {
  stretch: [['x0', 'y0', 'x1', 'y1', 'dx', 'dy'], []], move: [['dx', 'dy'], []], rotate: [['a', 'cx', 'cy'], []], scale: [['s', 'cx', 'cy'], []],
  mirror: [['x0', 'y0', 'x1', 'y1'], []], array: [['n', 'dx', 'dy'], ['rows', 'rdx', 'rdy']], polar: [['n', 'cx', 'cy', 'a'], []], set: [[], []], label: [[], []], show: [[], []],
};
const FIELD_RE = /^[a-z][a-z0-9]{0,11}$/;

const txt = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const isKey = (k) => Number.isInteger(k) && k >= 0 && k <= 1e9;
const fin = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12;

// -------------------------------------------------------------------------------------------------------- the same bits everywhere (review P8)

/*
 * Math.sin, Math.cos and Math.atan2 may differ in the last bit between JavaScript engines (Node and Chromium did for the doors and the flange).
 * A parametric block must draw the same numbers wherever it is placed, so its turns and mirrors use these: fdlibm's polynomials (Sun's
 * freely distributable libm, the source of most engines' own) written with + − × ÷ only, which IEEE 754 makes exact-to-the-bit everywhere.
 * Good to about 1 ulp for |x| up to 1e5 radians (Cody–Waite reduction); NaN for anything else.
 */
const PIO2_1 = 1.57079632673412561417e+00, PIO2_1T = 6.07710050650619224932e-11, INV_PIO2 = 6.36619772367581382433e-01;
function kSin(x, y) {
  const z = x * x, v = z * x, r = 8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)));
  return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-01);
}
function kCos(x, y) {
  const z = x * x, r = z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))));
  return 1 - (0.5 * z - (z * r - x * y));
}
/** [sin x, cos x], the same bits in every engine. */
export function sinCos(x) {
  if (typeof x !== 'number' || !(Math.abs(x) <= 1e5)) return [NaN, NaN];
  const n = Math.round(x * INV_PIO2), r = x - n * PIO2_1, w = n * PIO2_1T, y0 = r - w, y1 = (r - y0) - w;
  const s = kSin(y0, y1), c = kCos(y0, y1);
  switch (((n % 4) + 4) % 4) { case 0: return [s, c]; case 1: return [c, 0 - s]; case 2: return [0 - s, 0 - c]; default: return [0 - c, s]; }   // 0 − x: never −0
}
/** [sin, cos] of an angle in degrees: exact at every multiple of 90. */
export function sinCosDeg(d) {
  if (typeof d !== 'number' || !(Math.abs(d) <= 5.7e6)) return [NaN, NaN];
  const n = Math.round(d / 90), r = (d - n * 90) * (Math.PI / 180);   // d − 90n is exact for these sizes
  const s = r === 0 ? 0 : kSin(r, 0), c = r === 0 ? 1 : kCos(r, 0);
  switch (((n % 4) + 4) % 4) { case 0: return [s, c]; case 1: return [c, 0 - s]; case 2: return [0 - s, 0 - c]; default: return [0 - c, s]; }   // 0 − x: never −0
}
const ATAN_HI = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00];
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const AT = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02,
  -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
function atanP(x) {   // x ≥ 0, finite
  let id = -1;
  if (x < 0.4375) { if (x < 3.725290298461914e-9) return x; }
  else if (x < 1.1875) { if (x < 0.6875) { id = 0; x = (2 * x - 1) / (2 + x); } else { id = 1; x = (x - 1) / (x + 1); } }
  else if (x < 2.4375) { id = 2; x = (x - 1.5) / (1 + 1.5 * x); }
  else { id = 3; x = -1 / x; }
  const z = x * x, w = z * z;
  const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10]))))), s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  return id < 0 ? x - x * (s1 + s2) : ATAN_HI[id] - ((x * (s1 + s2) - ATAN_LO[id]) - x);
}
const PI_LO = 1.2246467991473531772e-16;
/** atan2(y, x), the same bits in every engine (finite arguments; NaN otherwise). */
export function atan2(y, x) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return NaN;
  if (y === 0) return x >= 0 && !Object.is(x, -0) ? y : (Object.is(y, -0) ? -Math.PI : Math.PI);
  if (x === 0) return y > 0 ? Math.PI / 2 : -Math.PI / 2;
  const q = Math.abs(y / x), z = q > 1e300 ? Math.PI / 2 : atanP(q);
  if (x > 0) return y > 0 ? z : -z;
  return y > 0 ? Math.PI - (z - PI_LO) : (z - PI_LO) - Math.PI;
}

// -------------------------------------------------------------------------------------------------------- formulas

const asts = new Map();   // formula text → parsed (bounded: a block has a few dozen)
function ast(src) {
  let a = asts.get(src);
  if (a === undefined) { if (asts.size > 4000) asts.clear(); const r = parse(src); a = r.ok ? r : null; asts.set(src, a); }
  return a;
}
/** A formula's value, or NaN when it has none (an unknown name, a division by zero). Never throws. */
export function valueOf(src, values) {
  if (typeof src === 'number') return src;
  const a = ast(String(src ?? ''));
  if (!a) return NaN;
  try { return evaluate(a.ast, values); } catch { return NaN; }
}
/** Is this text a formula over these names (null = any names)? */
export function formulaOk(src, names = null) {
  if (typeof src !== 'string' || !src.trim() || src.length > PB_LIMITS.expr) return false;
  const r = parse(src, names ? [...names] : null);
  return !!r.ok;
}
const usesOf = (src) => ast(String(src ?? ''))?.uses || [];

// -------------------------------------------------------------------------------------------------------- cleaning (untrusted data)

/** A parameter's value set, cleaned: { min?, max?, step?, list? } (empty when it has none). */
export function cleanValueSet(p) {
  const o = {};
  if (!p || typeof p !== 'object') return o;
  if (fin(p.min)) o.min = p.min;
  if (fin(p.max) && (o.min === undefined || p.max >= o.min)) o.max = p.max;
  if (fin(p.step) && p.step > 0) o.step = p.step;
  if (Array.isArray(p.list)) { const l = [...new Set(p.list.filter(fin))].slice(0, PB_LIMITS.list); if (l.length) o.list = l; }
  return o;
}

/**
 * Untrusted lists → { acts, grips, tables, k? } holding only what is sound (never throws). `names`: the block's parameter names;
 * `visNames`: its visibility parameters' names. A formula that names something else is dropped with its action.
 */
export function cleanDyn(raw, names = [], visNames = []) {
  const out = { acts: [], grips: [], tables: [] };
  if (!raw || typeof raw !== 'object') return out;
  const nm = new Set(names), vn = new Set(visNames);
  const f = (v) => (typeof v === 'number' && fin(v) ? formatNumber(v) : typeof v === 'string' && formulaOk(v, nm) ? v.trim() : null);
  for (const a of (Array.isArray(raw.acts) ? raw.acts : []).slice(0, PB_LIMITS.acts)) {
    if (!a || !ACT_TYPES.includes(a.t)) continue;
    const q = { t: a.t };
    if (Array.isArray(a.keys)) q.keys = [...new Set(a.keys.filter(isKey))].slice(0, PB_LIMITS.keys);
    if (a.when !== undefined) { const w = f(a.when); if (w === null) continue; q.when = w; }
    const [need, may] = ACT_FIELDS[a.t];
    let ok = true;
    for (const k of need) { const v = f(a[k]); if (v === null) { ok = false; break; } q[k] = v; }
    if (!ok) continue;
    for (const k of may) if (a[k] !== undefined) { const v = f(a[k]); if (v !== null) q[k] = v; }
    if (a.t === 'set' || a.t === 'label') { if (!isKey(a.key)) continue; q.key = a.key; delete q.keys; }
    if (a.t === 'set') {
      if (!a.f || typeof a.f !== 'object' || Array.isArray(a.f)) continue;
      q.f = {};
      for (const [k, v] of Object.entries(a.f).slice(0, PB_LIMITS.fields)) { const x = f(v); if (FIELD_RE.test(k) && x !== null) q.f[k] = x; }
      if (!Object.keys(q.f).length) continue;
    }
    if (a.t === 'label') {
      const s = txt(a.text, PB_LIMITS.text);
      if (!s || labelNames(s).some((n) => !nm.has(n))) continue;
      q.text = s;
    }
    if (a.t === 'show' && q.when === undefined) continue;
    out.acts.push(q);
  }
  const tables = [];
  for (const tb of (Array.isArray(raw.tables) ? raw.tables : []).slice(0, PB_LIMITS.tables)) {
    const name = txt(tb?.name, PB_LIMITS.label);
    if (!name || tables.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
    const cols = [...new Set((Array.isArray(tb.cols) ? tb.cols : []).filter((c) => nm.has(c)))].slice(0, PB_LIMITS.cols);
    if (!cols.length) continue;
    const rows = [], seen = new Set();
    for (const r of (Array.isArray(tb.rows) ? tb.rows : []).slice(0, PB_LIMITS.rows)) {
      const rn = txt(r?.name, PB_LIMITS.label);
      if (!rn || seen.has(rn.toLowerCase()) || !Array.isArray(r.vals)) continue;
      const vals = (Array.isArray(tb.cols) ? tb.cols : []).map((c, i) => [c, f(r.vals[i])]).filter(([c]) => cols.includes(c));
      const byCol = new Map(vals);
      if (cols.some((c) => byCol.get(c) === null || byCol.get(c) === undefined)) continue;
      seen.add(rn.toLowerCase());
      rows.push({ name: rn, vals: cols.map((c) => byCol.get(c)) });
    }
    if (rows.length) tables.push({ name, cols, rows });
  }
  out.tables = tables;
  for (const g of (Array.isArray(raw.grips) ? raw.grips : []).slice(0, PB_LIMITS.grips)) {
    if (!g || !GRIP_TYPES.includes(g.t)) continue;
    const x = f(g.x), y = f(g.y);
    if (x === null || y === null) continue;
    const q = { t: g.t, x, y };
    const name = txt(g.name, PB_LIMITS.label);
    if (name) q.name = name;
    if (g.t === 'list') {
      if (typeof g.table === 'string' && tables.some((tb) => tb.name === g.table)) q.table = g.table;
      else if (typeof g.vis === 'string' && vn.has(g.vis)) q.vis = g.vis;
      else if (typeof g.param === 'string' && nm.has(g.param)) q.param = g.param;
      else continue;
    } else {
      if (typeof g.param !== 'string' || !nm.has(g.param)) continue;
      q.param = g.param;
    }
    if (g.t === 'linear') {
      const ax = fin(g.ax) ? g.ax : 1, ay = fin(g.ay) ? g.ay : 0, L = Math.hypot(ax, ay);
      if (!(L > 1e-9)) continue;
      q.ax = ax / L; q.ay = ay / L;
      if (fin(g.m) && g.m !== 0 && g.m !== 1) q.m = g.m;
      else if (typeof g.m === 'string' && formulaOk(g.m, nm)) q.m = g.m.trim();
    }
    if (g.t === 'angle') {
      const cx = f(g.cx), cy = f(g.cy);
      if (cx === null || cy === null) continue;
      q.cx = cx; q.cy = cy;
      for (const k of ['a0', 's']) if (g[k] !== undefined) { const v = f(g[k]); if (v !== null) q[k] = v; }
    }
    out.grips.push(q);
  }
  if (fin(raw.k) && raw.k > 0 && raw.k !== 1) out.k = raw.k;
  return out;
}
export const hasDyn = (d) => !!d && ((d.acts?.length || 0) + (d.grips?.length || 0) + (d.tables?.length || 0)) > 0;

/** Where each parameter is used by the actions, grips and tables: Map(name → count). */
export function dynUses(d) {
  const m = new Map(), add = (n) => m.set(n, (m.get(n) || 0) + 1);
  for (const a of d?.acts || []) {
    for (const [k, v] of Object.entries(a)) if (typeof v === 'string' && k !== 't' && k !== 'text') for (const n of usesOf(v)) add(n);
    for (const v of Object.values(a.f || {})) for (const n of usesOf(v)) add(n);
    if (a.text) for (const n of labelNames(a.text)) add(n);
  }
  for (const g of d?.grips || []) { if (g.param) add(g.param); for (const k of ['x', 'y', 'cx', 'cy', 'm', 'a0', 's']) if (typeof g[k] === 'string') for (const n of usesOf(g[k])) add(n); }
  for (const tb of d?.tables || []) { for (const c of tb.cols) add(c); for (const r of tb.rows) for (const v of r.vals) for (const n of usesOf(v)) add(n); }
  return m;
}
/** Rename a parameter everywhere the lists name it directly (grips, table columns). Formulas are the host's to rename (expr.js renameIn). */
export function renameParamRefs(d, from, to) {
  for (const g of d?.grips || []) if (g.param === from) g.param = to;
  for (const tb of d?.tables || []) tb.cols = tb.cols.map((c) => (c === from ? to : c));
}

// -------------------------------------------------------------------------------------------------------- values

/** The nearest value a parameter's value set allows. */
export function fitValue(p, v) {
  if (!fin(v)) return v;
  if (Array.isArray(p?.list) && p.list.length) { let best = p.list[0]; for (const x of p.list) if (Math.abs(x - v) < Math.abs(best - v)) best = x; return best; }
  if (fin(p?.step) && p.step > 0) { const o = fin(p.min) ? p.min : 0; v = o + Math.round((v - o) / p.step) * p.step; v = Number(v.toPrecision(12)); }
  if (fin(p?.min) && v < p.min) v = p.min;
  if (fin(p?.max) && v > p.max) {
    v = p.max;
    if (fin(p.step) && p.step > 0) { const o = fin(p.min) ? p.min : 0; v = Number((o + Math.floor((p.max - o) / p.step + 1e-9) * p.step).toPrecision(12)); }
  }
  if (p?.kind === 'count') v = Math.max(0, Math.round(v));
  if (p?.kind === 'yesno') v = v ? 1 : 0;
  return v;
}
/** Why a value is outside a parameter's value set, or null: 'min' | 'max' | 'step' | 'list'. */
export function valueSetProblem(p, v) {
  if (!fin(v) || !p) return null;
  const tol = 1e-9 * Math.max(1, Math.abs(v));
  if (Array.isArray(p.list) && p.list.length) return p.list.some((x) => Math.abs(x - v) <= tol) ? null : 'list';
  if (fin(p.min) && v < p.min - tol) return 'min';
  if (fin(p.max) && v > p.max + tol) return 'max';
  if (fin(p.step) && p.step > 0) { const o = fin(p.min) ? p.min : 0, q = (v - o) / p.step; if (Math.abs(q - Math.round(q)) > 1e-6) return 'step'; }
  return null;
}

// -------------------------------------------------------------------------------------------------------- labels

const LABEL_RE = /\{([A-Za-z_][A-Za-z0-9_]{0,39})(?::(\d))?\}/g;
export const labelNames = (s) => [...String(s).matchAll(LABEL_RE)].map((m) => m[1]);
/** 'W {W} x {D:1}' with the values put in. A name with no value stays as it is written. */
export function labelText(s, values) {
  return String(s).replace(LABEL_RE, (all, name, d) => {
    const v = values.get(name);
    if (!fin(v)) return all;
    return d !== undefined ? v.toFixed(+d) : formatNumber(Number(v.toPrecision(10)));
  });
}

// -------------------------------------------------------------------------------------------------------- the actions

/**
 * The objects one set of values gives. `entities`: the block's objects (never changed; unchanged objects come back as they are).
 * → { parts, problems: [{ i, error }] } ; an action whose formula has no value is skipped and listed.
 */
export function applyActs(d, entities, values, ops) {
  const acts = d?.acts || [];
  if (!acts.length) return { parts: entities, problems: [] };
  const k = fin(d.k) && d.k > 0 ? d.k : 1;
  let parts = entities;
  const problems = [];
  const V = (src) => valueOf(src, values);
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.when !== undefined) { const w = V(a.when); if (!fin(w)) { problems.push({ i, error: 'when' }); continue; } if (w === 0 && a.t !== 'show') continue; if (a.t === 'show' && w !== 0) continue; }
    const keys = a.t === 'set' || a.t === 'label' ? new Set([a.key]) : a.keys ? new Set(a.keys) : null;
    const hit = (e) => !keys || keys.has(ops.key(e));
    const each = (fn) => { let any = false; const out = parts.map((e) => { if (!hit(e)) return e; const r = fn(e); if (r && r !== e) { any = true; return r; } return e; }); if (any) parts = out; };
    const num = {};
    let bad = false;
    for (const f of [...ACT_FIELDS[a.t][0], ...ACT_FIELDS[a.t][1]]) if (a[f] !== undefined) { num[f] = V(a[f]); if (!fin(num[f])) bad = true; }
    if (bad) { problems.push({ i, error: 'value' }); continue; }
    switch (a.t) {
      case 'show': parts = parts.filter((e) => !hit(e)); break;
      case 'move': { const dx = num.dx * k, dy = num.dy * k; if (dx || dy) each((e) => ops.move(e, dx, dy)); break; }
      case 'stretch': {
        const dx = num.dx * k, dy = num.dy * k;
        if (!dx && !dy) break;
        const x0 = Math.min(num.x0, num.x1) * k, x1 = Math.max(num.x0, num.x1) * k, y0 = Math.min(num.y0, num.y1) * k, y1 = Math.max(num.y0, num.y1) * k;
        const tol = 1e-9 * Math.max(1, Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1));
        const inside = (p) => p.x >= x0 - tol && p.x <= x1 + tol && p.y >= y0 - tol && p.y <= y1 + tol;
        each((e) => ops.stretch(e, inside, dx, dy));
        break;
      }
      case 'rotate': { if (num.a) { const r = num.a * Math.PI / 180, cx = num.cx * k, cy = num.cy * k; each((e) => ops.rotate(e, r, cx, cy, num.a)); } break; }
      case 'scale': { if (!(num.s > 0)) { problems.push({ i, error: 'scale' }); break; } if (num.s !== 1) { const cx = num.cx * k, cy = num.cy * k; each((e) => ops.scale(e, num.s, cx, cy)); } break; }
      case 'mirror': {
        if (Math.hypot(num.x1 - num.x0, num.y1 - num.y0) < 1e-12) { problems.push({ i, error: 'line' }); break; }
        each((e) => ops.mirror(e, num.x0 * k, num.y0 * k, num.x1 * k, num.y1 * k));
        break;
      }
      case 'array': case 'polar': {
        const n = Math.round(num.n), rows = a.t === 'array' && num.rows !== undefined ? Math.round(num.rows) : 1;
        if (!(n >= 0) || !(rows >= 0) || n * rows > PB_LIMITS.copies) { problems.push({ i, error: 'count' }); break; }
        const out = [];
        for (const e of parts) {
          if (!hit(e)) { out.push(e); continue; }
          for (let r = 0; r < rows; r++) for (let c = 0; c < n; c++) {
            if (!r && !c) { out.push(e); continue; }
            out.push(a.t === 'array'
              ? ops.move(e, (c * num.dx + r * (num.rdx ?? 0)) * k, (c * num.dy + r * (num.rdy ?? 0)) * k)
              : ops.rotate(e, c * num.a * Math.PI / 180, num.cx * k, num.cy * k, c * num.a));
            if (out.length > PB_LIMITS.out) break;
          }
          if (out.length > PB_LIMITS.out) break;
        }
        if (out.length > PB_LIMITS.out) { problems.push({ i, error: 'count' }); break; }
        parts = out;
        break;
      }
      case 'set': {
        const f = {};
        let ok = true;
        for (const [name, src] of Object.entries(a.f)) { f[name] = V(src); if (!fin(f[name])) ok = false; }
        if (!ok) { problems.push({ i, error: 'value' }); break; }
        each((e) => ops.set(e, f, k));
        break;
      }
      case 'label': { const s = labelText(a.text, values); each((e) => ops.label(e, s)); break; }
      default: break;
    }
  }
  return { parts, problems };
}

// -------------------------------------------------------------------------------------------------------- grips

/**
 * The grips for one set of values, in the block's own coordinates (drawing units):
 *   [{ i, t, name, x, y, ux?, uy?, drag (true: it is dragged; false: it is clicked), param?, table?, vis? }]
 */
export function gripList(d, values) {
  const k = fin(d?.k) && d.k > 0 ? d.k : 1, out = [];
  (d?.grips || []).forEach((g, i) => {
    const x = valueOf(g.x, values), y = valueOf(g.y, values);
    if (!fin(x) || !fin(y)) return;
    const o = { i, t: g.t, name: g.name || g.param || g.table || g.vis || '', x: x * k, y: y * k, drag: g.t === 'linear' || g.t === 'angle' };
    for (const f of ['param', 'table', 'vis']) if (g[f]) o[f] = g[f];
    if (g.t === 'linear') { o.ux = g.ax; o.uy = g.ay; }
    out.push(o);
  });
  return out;
}

/**
 * A dragged grip put at `to` (the block's own coordinates) → { param, value } (the value fitted to the parameter's value set), or null.
 * `params`: the block's parameter list (for the value sets).
 */
export function gripDrag(d, i, values, to, params = []) {
  const g = d?.grips?.[i];
  if (!g || !to || !fin(to.x) || !fin(to.y)) return null;
  const k = fin(d.k) && d.k > 0 ? d.k : 1;
  const p = params.find((q) => q.name === g.param), cur = values.get(g.param);
  if (!p || !fin(cur)) return null;
  if (g.t === 'linear') {
    const x = valueOf(g.x, values) * k, y = valueOf(g.y, values) * k;
    if (!fin(x) || !fin(y)) return null;
    const along = ((to.x - x) * g.ax + (to.y - y) * g.ay) / k, m = g.m === undefined ? 1 : valueOf(g.m, values);
    if (!fin(m)) return null;
    return { param: g.param, value: fitValue(p, Number((cur + m * along).toPrecision(12))) };
  }
  if (g.t === 'angle') {
    const cx = valueOf(g.cx, values) * k, cy = valueOf(g.cy, values) * k;
    if (!fin(cx) || !fin(cy) || Math.hypot(to.x - cx, to.y - cy) < 1e-12) return null;
    const a0 = g.a0 === undefined ? 0 : valueOf(g.a0, values), sg = g.s === undefined ? 1 : valueOf(g.s, values);
    if (!fin(a0) || !fin(sg)) return null;
    let a = (sg < 0 ? -1 : 1) * (Math.atan2(to.y - cy, to.x - cx) * 180 / Math.PI - a0);
    a = ((a % 360) + 360) % 360;
    if (fin(p.min) && p.min < 0 && a > 180) a -= 360;
    return { param: g.param, value: fitValue(p, Number(a.toPrecision(12))) };
  }
  return null;
}

// -------------------------------------------------------------------------------------------------------- size tables

/** The row of a table the values match (every column equal), or null ("custom"). */
export function tableRow(tb, values) {
  for (const r of tb?.rows || []) {
    let ok = true;
    for (let c = 0; c < tb.cols.length && ok; c++) {
      const want = valueOf(r.vals[c], values), have = values.get(tb.cols[c]);
      if (!fin(want) || !fin(have) || Math.abs(want - have) > 1e-9 * Math.max(1, Math.abs(want), Math.abs(have))) ok = false;
    }
    if (ok) return r;
  }
  return null;
}
/** What choosing a row sets: { [parameter]: formula text } , or null for an unknown row. */
export function tableValues(tb, rowName) {
  const r = (tb?.rows || []).find((x) => x.name === rowName);
  if (!r) return null;
  const o = {};
  tb.cols.forEach((c, i) => { o[c] = r.vals[i]; });
  return o;
}
/** A parameter's allowed values as menu rows (a list value set), or [] . */
export const listChoices = (p) => (Array.isArray(p?.list) ? p.list.map((v) => ({ name: formatNumber(v), value: v })) : []);
export { literal as plainNumber };
