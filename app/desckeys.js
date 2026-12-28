/* SPDX-License-Identifier: Apache-2.0 */
/**
 * desckeys.js — description keys and line codes (0.4 V16). No DOM; the Node test drives it (bin/test-civilcraft-codes.mjs).
 *
 * A survey point's description starts with its field code ("EP", "EP1", "TOPO"); after it may come a line code and words.
 *   description key   { code: 'EP*', group: 'EP', use: 'points'|'breakline'|'off'|'', label: 'Edge of pavement', layer? }
 *     `code` is matched against the point's code, case-blind, * = any run of characters, ? = one; the first key that
 *     matches wins. `group` names the point group the point joins (empty = the code itself), `use` sets that group's use
 *     the first time the group appears (empty = leave it to the user), `label` is the long description shown for it.
 *   line codes        { on, begin: ['B', …], end: ['E', …], close: ['C', …] }: a token right after the code (or any token,
 *     see `anywhere`) that is one of these makes the point begin a new line, end the line after it, or close the line back
 *     to its first point. Points of one code join in point-number order; EP1 and EP2 are separate lines, both in group EP.
 *
 *   DEFAULT_LINE_CODES · cleanDescKeys(list) · cleanLineCodes(obj)   (untrusted: the project file and the dialog)
 *   parseDesc(desc, lineCodes) → { code, ctrl: 'begin'|'end'|'close'|null, rest }
 *   compileKeys(keys) → (code) → key | null           wildcards turned into anchored regexes (special characters escaped)
 *   grouper(keys) → (point) → group name               what project.groups() and the surface use
 *   figures(points, { keys, lineCodes, only }) → [{ code, group, pts: [point], closed, coded }]   (coded: the code used a line code)
 *       every line made by line codes (codes that use no line code join all their points, as before); `only` = a set
 *       of group names to keep
 *   figureLine(figure) → [{x,y,z}]                     the figure with its PC → PT runs as curves
 *   pointStyler(keys) → (point) → element style | null
 *   keyStats(points, keys) → [{ key index, n }]        how many points each key catches (the dialog's live count)
 */

export const DEFAULT_LINE_CODES = { on: true, begin: ['B', 'BEG', 'START'], end: ['E', 'END'], close: ['C', 'CLO', 'CLOSE'] };
export const USES = ['points', 'breakline', 'off'];
import { cleanName as cleanStyleName } from './element-styles.js';
/** point → { type: 'Point node', name, existing } from the first key its code matches; null when no key styles anything. */
export function pointStyler(keys) {
  if (!(keys || []).some((k) => k.es || k.existing)) return null;
  const match = compileKeys(keys), cache = new Map();
  return (p) => {
    const d = String(p?.d ?? '').trim(), sp = d.search(/\s/), code = (sp < 0 ? d : d.slice(0, sp)).toUpperCase();
    if (!code) return null;
    let st = cache.get(code);
    if (st === undefined) { const k = match(code); cache.set(code, (st = k && (k.es || k.existing) ? { type: 'Point node', name: k.es || '', existing: !!k.existing } : null)); }
    return st;
  };
}
const CTRL = /[\u0000-\u001f\u007f]/g;
const tok = (s, max) => String(s ?? '').replace(CTRL, '').trim().toUpperCase().slice(0, max);

export function cleanDescKeys(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const k of list.slice(0, 500)) {
    if (!k || typeof k !== 'object') continue;
    const code = tok(k.code, 40).replace(/\s+/g, '');
    if (!code || !/^[A-Z0-9*?_.\-/#]+$/.test(code)) continue;
    // element styles: es = the point's style name; existing = the key's points take the style's Existing look
    const es = cleanStyleName(k.es);
    const layer = String(k.layer ?? '').replace(CTRL, ' ').trim().slice(0, 80);   // MW.1324: the layer a feature code library names
    out.push({ code, group: tok(k.group, 40).replace(/\s+/g, ''), use: USES.includes(k.use) ? k.use : '', label: String(k.label ?? '').replace(CTRL, ' ').trim().slice(0, 120), ...(layer ? { layer } : {}), ...(es ? { es } : {}), ...(k.existing === true ? { existing: true } : {}) });
  }
  return out;
}
export function cleanLineCodes(o) {
  if (!o || typeof o !== 'object') return { ...DEFAULT_LINE_CODES, begin: [...DEFAULT_LINE_CODES.begin], end: [...DEFAULT_LINE_CODES.end], close: [...DEFAULT_LINE_CODES.close] };
  const list = (v, d) => {
    const a = (Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((x) => tok(x, 12)).filter((x) => /^[A-Z0-9_.\-]+$/.test(x));
    return a.length ? [...new Set(a)].slice(0, 10) : [...d];
  };
  const r = { on: o.on !== false, begin: list(o.begin, DEFAULT_LINE_CODES.begin), end: list(o.end, DEFAULT_LINE_CODES.end), close: list(o.close, DEFAULT_LINE_CODES.close) };
  // one token cannot mean two things: begin wins over end, end over close
  r.end = r.end.filter((x) => !r.begin.includes(x));
  r.close = r.close.filter((x) => !r.begin.includes(x) && !r.end.includes(x));
  // curve codes (s-3037): the points from a `pc` code to a `pt` code lie on a curve. No default: absent until given.
  const taken = new Set([...r.begin, ...r.end, ...r.close]);
  for (const k of ['pc', 'pt']) { const a = list(o[k], []).filter((x) => !taken.has(x)); if (a.length) { r[k] = a; for (const x of a) taken.add(x); } }
  return r;
}

export function parseDesc(desc, lc = DEFAULT_LINE_CODES) {
  const words = String(desc ?? '').trim().split(/\s+/).filter(Boolean);
  const code = words.length ? words[0].toUpperCase() : '';
  let ctrl = null, at = -1;
  if (lc?.on !== false && words.length > 1) {
    const w = words[1].toUpperCase();
    if (lc.begin.includes(w)) ctrl = 'begin'; else if (lc.end.includes(w)) ctrl = 'end'; else if (lc.close.includes(w)) ctrl = 'close';
    if (ctrl) at = 1;
  }
  let curve = null, cat = -1;   // the curve code is the word after the code, or after the line code
  if (lc?.on !== false) for (let i = 1; i < Math.min(3, words.length); i++) {
    const w = words[i].toUpperCase();
    if (lc.pc?.includes(w)) curve = 'pc'; else if (lc.pt?.includes(w)) curve = 'pt';
    if (curve) { cat = i; break; }
  }
  // a line code written after the curve code ("EP PC C")
  if (!ctrl && cat === 1 && words.length > 2) {
    const w = words[2].toUpperCase();
    if (lc.begin.includes(w)) ctrl = 'begin'; else if (lc.end.includes(w)) ctrl = 'end'; else if (lc.close.includes(w)) ctrl = 'close';
    if (ctrl) at = 2;
  }
  return { code, ctrl, ...(curve ? { curve } : {}), rest: words.filter((_, i) => i > 0 && i !== at && i !== cat).join(' ') };
}

export function compileKeys(keys) {
  const rx = (keys || []).map((k) => ({ k, re: new RegExp('^' + k.code.replace(/[.+^${}()|[\]\\\/#-]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') }));
  return (code) => { for (const { k, re } of rx) if (re.test(code)) return k; return null; };
}

const WS = /\s/;
export function grouper(keys) {
  const match = compileKeys(keys);
  const cache = new Map();
  return (p) => {
    const d = String(p?.d ?? '').trim(), sp = d.search(WS), code = (sp < 0 ? d : d.slice(0, sp)).toUpperCase();   // = trim().split(/\s+/)[0] without the array (0.11 PERF.33: 500,000 points at every open)
    if (!code) return '(no description)';   // i18n-ignore (a stored group key: the same as points.js groupKey)
    let g = cache.get(code);
    if (g === undefined) { const k = match(code); g = k && k.group ? k.group : code; cache.set(code, g); }
    return g;
  };
}

const byNumber = (a, b) => {
  const na = Number(a.n), nb = Number(b.n);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a.n).localeCompare(String(b.n), 'en', { numeric: true });
};

export function figures(points, { keys = [], lineCodes = DEFAULT_LINE_CODES, only = null } = {}) {
  const groupOf = grouper(keys);
  const byCode = new Map();
  for (const p of points) {
    const d = parseDesc(p.d, lineCodes);
    if (!d.code || (p.z === null && !d.ctrl)) continue;
    const g = groupOf(p);
    if (only && !only.has(g)) continue;
    let e = byCode.get(d.code);
    if (!e) byCode.set(d.code, (e = { group: g, list: [] }));
    e.list.push({ p, ctrl: d.ctrl, curve: d.curve });
  }
  const out = [];
  for (const [code, { group, list }] of byCode) {
    list.sort((a, b) => byNumber(a.p, b.p));
    let cur = null, curves = [], pc = -1;
    const coded = list.some((x) => x.ctrl || x.curve);
    const flush = (closed = false) => { if (cur && cur.length >= 2) out.push({ code, group, pts: cur, closed: closed && cur.length >= 3, coded, ...(curves.length ? { curves } : {}) }); cur = null; curves = []; pc = -1; };
    const curveAt = (c) => { if (c === 'pc') pc = cur.length - 1; else if (c === 'pt' && pc >= 0) { if (cur.length - 1 - pc >= 2) curves.push([pc, cur.length - 1]); pc = -1; } };
    for (const { p, ctrl, curve } of list) {
      // A heightless B/E/C separates runs in point-number order. It cannot supply a vertex or a closing edge.
      if (p.z === null) { flush(); continue; }
      if (ctrl === 'begin') { flush(); cur = [p]; curveAt(curve); continue; }
      if (!cur) cur = [];
      cur.push(p);
      curveAt(curve);
      if (ctrl === 'end') flush();
      else if (ctrl === 'close') flush(true);
    }
    flush();
  }
  return out;
}

/** A figure's line as it is drawn: its points, with each PC → PT run as a curve through its points (straight when the run
 *  is in a straight line, or has no point between its ends to say which way it bends). */
export function figureLine(f) {
  const P = f.pts.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  if (!f.curves?.length) return P;
  const out = [];
  let at = 0;
  for (const [i0, i1] of f.curves) {
    if (i0 < at || i1 >= P.length || i1 - i0 < 2) continue;
    const a = P[i0], m = P[(i0 + i1) >> 1], b = P[i1];
    const bx = m.x - a.x, by = m.y - a.y, cx = b.x - a.x, cy = b.y - a.y, d = 2 * (bx * cy - by * cx);
    if (!(Math.abs(d) > 1e-9 * Math.hypot(bx, by) * Math.hypot(cx, cy))) continue;
    const ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
    const o = { x: a.x + ux, y: a.y + uy }, ccw = d > 0, TAU = Math.PI * 2;
    out.push(...P.slice(at, i0 + 1));
    for (let i = i0; i < i1; i++) {
      const p = P[i], q = P[i + 1], t0 = Math.atan2(p.y - o.y, p.x - o.x);
      let sweep = Math.atan2(q.y - o.y, q.x - o.x) - t0;
      sweep = ccw ? ((sweep % TAU) + TAU) % TAU : -(((-sweep % TAU) + TAU) % TAU);
      const r0 = Math.hypot(p.x - o.x, p.y - o.y), r1 = Math.hypot(q.x - o.x, q.y - o.y), n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 36)));
      for (let k = 1; k < n; k++) {
        const u = k / n, t = t0 + sweep * u, r = r0 + (r1 - r0) * u;
        out.push({ x: o.x + r * Math.cos(t), y: o.y + r * Math.sin(t), z: p.z + (q.z - p.z) * u });
      }
      out.push(q);
    }
    at = i1 + 1;
  }
  out.push(...P.slice(at));
  return out;
}

export function keyStats(points, keys) {
  const match = compileKeys(keys), n = new Array((keys || []).length).fill(0), idx = new Map((keys || []).map((k, i) => [k, i]));
  for (const p of points) { const code = String(p?.d ?? '').trim().split(/\s+/)[0]; if (!code) continue; const k = match(code.toUpperCase()); if (k) n[idx.get(k)]++; }
  return n;
}
