/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; problem codes are words in the host's strings (wnh.* keys) */
/**
 * hostnet.js — a WaterWorks network from a HOST's own objects (0.12 WN.16). DOM-free, no imports, no solver: the host adapters (BimCraft's pipe
 * runs, CadCraft's lines and blocks, SuperCad Studio's typed network) hand in plain geometry in metres and this builds the `water` model
 * that the one solver (solver/water.js, CivilCraft's) and the engine (lib/waternet) work on. Everything the three hosts share is here, so the
 * adapters stay thin.
 *
 *   buildNetwork({ lines, marks }, { units, tol, snap, c }) → { water, report }
 *     lines  [{ id, name, pts: [[x, y, z]] metres, d (diameter in the network's small unit: in for 'ft', mm for 'm'), c, minor, status 'open' | 'closed',
 *               valves: [{ s (metres along the line), kind, status }] }]
 *     marks  [{ id, name, x, y, z?, kind: 'junction' | 'hydrant' | 'reservoir' | 'tank' | 'valve' | 'tee', demand (network flow unit), head, level, minLevel,
 *               maxLevel, diameter (metres, tank), status, hydrant }]   head / z / levels in metres
 *     opts.inheritZ: a node with no height takes the nearest marked node's (drawings: lines carry no height).
 *     units 'ft' (ft, in, gpm, psi) | 'm' (m, mm, L/s, kPa);  tol = metres within which two ends are one node (0.05);  snap = metres within which a mark
 *     finds its node or pipe (1.0);  c = default Hazen-Williams C.
 *     report { lines, skipped, nodes, pipes, joined, split, marks, warnings: [{ code, id?, n? }] } — the codes are words in the panel (wnh.warn.*).
 *   paint(water, result, { mode, units, minP, maxP, vMax }) → { pipes: [{ id, a, b, color, text, value }], nodes: [{ id, x, y, z, color, text, value }], legend, mode }
 *     mode 'pressure' (nodes, a pipe takes its two ends' mean) | 'velocity' | 'headloss'; x, y, z in the network's length unit.
 *   toMetres(v, units) · fromMetres(v, units) · rampColor(t)
 *
 * A valve on a pipe is a short link in the model (the solver has no throttle valve): open = a short pipe with a minor loss K, closed = the same pipe closed.
 * K by kind is a generic STARTING figure (VALVE_K), not a maker's: the panel says so.
 */
const FT = 0.3048;
export const toMetres = (v, units) => (units === 'm' ? v : v * FT);
export const fromMetres = (v, units) => (units === 'm' ? v : v / FT);
export const VALVE_K = { gate: 0.2, isolating: 0.2, ball: 0.1, globe: 10, regulating: 10, butterfly: 0.5, check: 2, default: 0.5 };
const LINK_LEN_M = 0.3;   // the short link a valve becomes, metres
const fin = Number.isFinite;
const num = (v, d = null) => { const x = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return fin(x) ? x : d; };
const pos = (v, d = null) => { const x = num(v); return x != null && x > 0 ? x : d; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
const idOf = (s, d) => (String(s ?? '').replace(/[^A-Za-z0-9_.\-]/g, '_').slice(0, 40) || d);
const MAX = { lines: 20000, pts: 200000, marks: 20000 };

export function buildNetwork(input, opts = {}) {
  const units = opts.units === 'm' ? 'm' : 'ft';
  const tol = pos(opts.tol, 0.05), snap = pos(opts.snap, 1.0), cDef = pos(opts.c, 130);
  const warnings = [];
  const warn = (code, extra = {}) => warnings.push({ code, ...extra });
  const report = { lines: 0, skipped: 0, nodes: 0, pipes: 0, joined: 0, split: 0, marks: { junction: 0, hydrant: 0, reservoir: 0, tank: 0, valve: 0, tee: 0, unsnapped: 0 }, warnings };

  // ---- lines, cleaned
  const lines = [];
  let npts = 0;
  for (const raw of (Array.isArray(input?.lines) ? input.lines : []).slice(0, MAX.lines)) {
    const pts = (Array.isArray(raw?.pts) ? raw.pts : []).map((p) => [num(p?.[0]), num(p?.[1]), num(p?.[2], 0)]).filter((p) => p[0] != null && p[1] != null);
    const d = pos(raw?.d);
    if (pts.length < 2 || npts + pts.length > MAX.pts) { report.skipped++; continue; }
    if (!d) { report.skipped++; warn('nodia', { id: String(raw?.name || raw?.id || '') }); continue; }
    npts += pts.length;
    lines.push({ id: idOf(raw.id, 'L' + (lines.length + 1)), name: String(raw.name || '').slice(0, 120), pts, d, c: pos(raw.c, null), minor: Math.max(0, num(raw.minor, 0)), status: raw.status === 'closed' ? 'closed' : 'open',
      valves: (Array.isArray(raw.valves) ? raw.valves : []).filter((v) => v && fin(v.s) && v.s >= 0).slice(0, 200) });
  }
  report.lines = lines.length;

  // ---- T joins: an end that lies on the inside of another line splits that line there
  const segs = [];   // { li, i }
  lines.forEach((L, li) => { for (let i = 0; i + 1 < L.pts.length; i++) segs.push({ li, i }); });
  const near = (p, a, b) => {   // → { t, q } the closest point of segment a-b to p (3D), or null
    const ab = [b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)], ap = [p[0] - a[0], p[1] - a[1], (p[2] || 0) - (a[2] || 0)];
    const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    if (L2 < 1e-12) return null;
    const t = (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / L2;
    const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, (a[2] || 0) + ab[2] * t];
    return { t, q };
  };
  const addVertex = (li, i, q) => { lines[li].pts.splice(i + 1, 0, q); for (const s of segs) if (s.li === li && s.i > i) s.i++; segs.push({ li, i: i + 1 }); };
  const joinEnd = (li, p, limit) => {
    let best = null;
    for (const s of segs) {
      if (s.li === li && limit === tol) continue;
      const a = lines[s.li].pts[s.i], b = lines[s.li].pts[s.i + 1];
      const n = near(p, a, b);
      if (!n || n.t <= 0 || n.t >= 1) continue;
      const dd = dist(p, n.q);
      if (dd <= limit && (!best || dd < best.dd) && dist(a, n.q) > tol && dist(b, n.q) > tol) best = { s, q: n.q, dd };
    }
    return best;
  };
  for (let li = 0; li < lines.length; li++) {
    for (const end of [0, lines[li].pts.length - 1]) {
      const p = lines[li].pts[end];
      const hit = joinEnd(li, p, tol);
      if (hit) { addVertex(hit.s.li, hit.s.i, [p[0], p[1], p[2]]); report.split++; }
    }
  }

  // ---- nodes from vertices (one node per tol cell cluster)
  const cell = tol, key = (x, y, z) => Math.round(x / cell) + '|' + Math.round(y / cell) + '|' + Math.round(z / cell);
  const nodes = [], grid = new Map();
  const nodeAt = (p, create = true) => {
    const cx = Math.round(p[0] / cell), cy = Math.round(p[1] / cell), cz = Math.round(p[2] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const n of grid.get((cx + dx) + '|' + (cy + dy) + '|' + (cz + dz)) || []) if (dist([n.x, n.y, n.z], p) <= tol) return n;
    }
    if (!create) return null;
    const n = { i: nodes.length, x: p[0], y: p[1], z: p[2], deg: 0, pipes: [], valve: null };
    nodes.push(n);
    const k = key(p[0], p[1], p[2]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(n);
    return n;
  };
  const links = [];   // { a, b, line, len }
  for (const L of lines) {
    // valves become vertices of their own
    if (L.valves.length) {
      const cum = [0]; for (let i = 1; i < L.pts.length; i++) cum.push(cum[i - 1] + dist(L.pts[i - 1], L.pts[i]));
      const tot = cum[cum.length - 1], ins = [];
      for (const v of L.valves) {
        if (v.s <= tol || v.s >= tot - tol) continue;
        let i = 1; while (i < cum.length - 1 && cum[i] < v.s) i++;
        const f = (v.s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), a = L.pts[i - 1], b = L.pts[i];
        ins.push({ i, s: v.s, p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * f], v });
      }
      ins.sort((x, y) => y.s - x.s);
      L.valvePts = [];
      for (const x of ins) { L.pts.splice(x.i, 0, x.p); L.valvePts.push({ p: x.p, v: x.v }); }
    }
    let prev = null;
    for (const p of L.pts) {
      const n = nodeAt(p);
      if (prev && prev !== n) {
        const len = dist([prev.x, prev.y, prev.z], [n.x, n.y, n.z]);
        links.push({ a: prev, b: n, line: L, len });
      }
      prev = n;
    }
    for (const vp of L.valvePts || []) { const n = nodeAt(vp.p, false); if (n && !n.valve) n.valve = vp.v; }
  }
  // merged points: vertices of different lines that fell in one node
  report.joined = Math.max(0, npts - nodes.length - links.length * 0 - 0) && 0;
  const seenKey = new Map(); let jn = 0;
  for (const L of lines) for (const p of L.pts) { const n = nodeAt(p, false); if (n) { const c = (seenKey.get(n.i) || 0) + 1; seenKey.set(n.i, c); if (c === 2) jn++; } }
  report.joined = jn;
  for (const k of links) { k.a.deg++; k.b.deg++; k.a.pipes.push(k); k.b.pipes.push(k); }
  // z of a node = the mean of what met there (the first vertex fixed it; refine with a mean over merged vertices)
  const sum = new Map();
  for (const L of lines) for (const p of L.pts) { const n = nodeAt(p, false); if (!n) continue; const s = sum.get(n.i) || [0, 0]; s[0] += p[2] || 0; s[1]++; sum.set(n.i, s); }
  for (const [i, s] of sum) nodes[i].z = s[0] / s[1];

  // ---- marks
  const marks = [];
  const nodeFor = (m, creating) => {
    // nearest node within snap
    let best = null;
    for (const n of nodes) { const dd = Math.hypot(n.x - m.x, n.y - m.y); if (dd <= snap && (!best || dd < best.dd)) best = { n, dd }; }
    if (best) return best.n;
    // on a pipe: split the link there
    let sb = null;
    for (const k of links) {
      const a = [k.a.x, k.a.y, k.a.z], b = [k.b.x, k.b.y, k.b.z], p = [m.x, m.y, a[2]];
      const nr = near([m.x, m.y, 0], [a[0], a[1], 0], [b[0], b[1], 0]);
      if (!nr || nr.t <= 0 || nr.t >= 1) continue;
      const dd = Math.hypot(m.x - nr.q[0], m.y - nr.q[1]);
      if (dd <= snap && (!sb || dd < sb.dd)) sb = { k, t: nr.t, dd, q: nr.q };
    }
    if (sb && creating) {
      const k = sb.k, z = k.a.z + (k.b.z - k.a.z) * sb.t;
      const n = { i: nodes.length, x: sb.q[0], y: sb.q[1], z, deg: 2, pipes: [], valve: null };
      nodes.push(n);
      const k2 = { a: n, b: k.b, line: k.line, len: k.len * (1 - sb.t) };
      k.b.pipes = k.b.pipes.map((q) => (q === k ? k2 : q));
      k.b = n; k.len *= sb.t;
      n.pipes.push(k, k2); links.push(k2);
      return n;
    }
    return null;
  };
  const extraFit = [];
  for (const raw of (Array.isArray(input?.marks) ? input.marks : []).slice(0, MAX.marks)) {
    const x = num(raw?.x), y = num(raw?.y);
    if (x == null || y == null) continue;
    const kind = ['junction', 'hydrant', 'reservoir', 'tank', 'valve', 'tee'].includes(raw.kind) ? raw.kind : 'junction';
    const m = { ...raw, x, y, kind };
    let n = nodeFor(m, true);
    if (!n) {
      report.marks.unsnapped++;
      warn('unsnapped', { id: String(raw.name || raw.id || kind) });
      n = { i: nodes.length, x, y, z: num(raw.z, 0), deg: 0, pipes: [], valve: null }; nodes.push(n);   // an isolated node: the solver names it
    }
    report.marks[kind]++;
    n.mark = { ...(n.mark || {}), ...m };
    if (kind === 'valve') n.valve = { kind: raw.vkind || 'gate', status: raw.status === 'closed' ? 'closed' : 'open' };
    if (num(raw.z) != null && kind !== 'valve') { n.z = num(raw.z); n.zFixed = true; }
  }
  // a drawing's lines carry no height: a node with none takes the one of the nearest node that has (by pipes), when any mark gave one
  if (opts.inheritZ && nodes.some((n) => n.zFixed)) {
    let front = nodes.filter((n) => n.zFixed); const done = new Set(front);
    while (front.length) {
      const next = [];
      for (const n of front) for (const k of n.pipes) { const o = k.a === n ? k.b : k.a; if (!done.has(o)) { o.z = n.z; done.add(o); next.push(o); } }
      front = next;
    }
  }

  // ---- the water model
  const K = (m) => fromMetres(m, units), D = (mm) => mm;
  const W = { nodes: [], pipes: [], settings: units === 'm' ? { minP: 140, maxP: 700, vMax: 3, c: cDef, step: 3600, duration: 24, pattern: [] } : { minP: 20, maxP: 100, vMax: 10, c: cDef, step: 3600, duration: 24, pattern: [] }, fittings: [] };
  const used = new Set();
  const nid = new Map();
  const uniq = (base) => { let id = base, i = 2; while (used.has(id)) id = base + '_' + i++; used.add(id); return id; };
  nodes.forEach((n) => {
    const mk = n.mark;
    let id;
    const named = mk && (mk.name || mk.id) ? idOf(mk.name || mk.id, '') : '';
    id = uniq(named || ('N' + (n.i + 1)));
    nid.set(n, id);
    const base = { id, name: mk?.name ? String(mk.name).slice(0, 120) : '', x: K(n.x), y: K(n.y), z: K(n.z), demand: 0, kind: 'junction' };
    if (mk && mk.kind === 'reservoir') { base.kind = 'reservoir'; const h = num(mk.head); base.head = K(h != null ? h : n.z); }
    else if (mk && mk.kind === 'tank') {
      base.kind = 'tank';
      const lv = (v, d) => { const q = num(v); return q == null ? d : K(q); };
      base.level = lv(mk.level, K(1)); base.minLevel = lv(mk.minLevel, 0); base.maxLevel = lv(mk.maxLevel, base.level + K(1)); base.diameter = lv(mk.diameter, K(10));
    } else if (mk) base.demand = Math.max(0, num(mk.demand, 0));
    W.nodes.push(base);
    if (mk && mk.kind === 'hydrant') W.fittings.push({ id: 'wf' + (W.fittings.length + 1), kind: 'hydrant', host: { node: id } });
  });
  const pid = new Set(); let pn = 0;
  const addPipe = (k) => {
    let id = idOf(k.line.id.startsWith('L') && lines.length > 1 ? 'P' + (++pn) : k.line.name || ('P' + (++pn)), 'P' + (++pn));
    while (pid.has(id)) id = 'P' + (++pn);
    pid.add(id);
    const o = { id, name: k.line.name, a: nid.get(k.a), b: nid.get(k.b), kind: 'pipe', length: K(k.len) > 0 ? K(k.len) : null, d: D(k.line.d), c: k.line.c ?? cDef, minor: k.line.minor, status: k.line.status };
    W.pipes.push(o); return o;
  };
  for (const k of links) addPipe(k);
  // valve nodes between exactly two pipes: split into two nodes joined by the short link
  for (const n of nodes) {
    if (!n.valve) continue;
    const mine = W.pipes.filter((p) => p.a === nid.get(n) || p.b === nid.get(n));
    if (mine.length !== 2) { warn('valveends', { id: nid.get(n) }); continue; }
    const kind = String(n.valve.kind || 'gate');
    const base = W.nodes.find((q) => q.id === nid.get(n));
    const id2 = uniq(base.id + 'v');
    W.nodes.push({ ...base, id: id2, name: '', demand: 0, kind: 'junction' });
    const mv = mine[1]; if (mv.a === base.id) mv.a = id2; else mv.b = id2;
    const closed = n.valve.status === 'closed';
    let id = 'V' + (W.pipes.length + 1); while (pid.has(id)) id += '_';
    pid.add(id);
    W.pipes.push({ id, name: 'valve ' + kind, a: base.id, b: id2, kind: 'pipe', length: K(LINK_LEN_M), d: mine[0].d, c: cDef, minor: VALVE_K[kind] ?? VALVE_K.default, status: closed ? 'closed' : 'open' });
  }
  report.nodes = W.nodes.length; report.pipes = W.pipes.length;
  if (!W.nodes.some((n) => n.kind === 'reservoir' || n.kind === 'tank')) warn('nosource');
  if (!W.pipes.length) warn('nopipes');
  const dem = W.nodes.reduce((s, n) => s + (n.demand || 0), 0);
  if (W.pipes.length && !dem) warn('nodemand');
  // components that reach no source
  if (W.pipes.length) {
    const adj = new Map(W.nodes.map((n) => [n.id, []]));
    for (const p of W.pipes) { adj.get(p.a)?.push(p.b); adj.get(p.b)?.push(p.a); }
    const seen = new Set(), stack = W.nodes.filter((n) => n.kind !== 'junction').map((n) => n.id);
    while (stack.length) { const id = stack.pop(); if (seen.has(id)) continue; seen.add(id); for (const o of adj.get(id) || []) if (!seen.has(o)) stack.push(o); }
    const lost = W.nodes.filter((n) => n.kind === 'junction' && !seen.has(n.id)).length;
    if (lost && W.nodes.some((n) => n.kind !== 'junction')) warn('unreached', { n: lost });
  }
  if (!W.fittings.length) delete W.fittings;
  return { water: W, report };
}

// ---------------------------------------------------------------- results painted back
/** A colour for t in 0..1: blue (low) → cyan → green → yellow → red (high). */
export function rampColor(t) {
  const x = Math.max(0, Math.min(1, fin(t) ? t : 0)), stops = [[0, [43, 89, 195]], [0.25, [0, 170, 210]], [0.5, [60, 175, 80]], [0.75, [240, 200, 40]], [1, [210, 50, 40]]];
  let i = 0; while (i < stops.length - 2 && x > stops[i + 1][0]) i++;
  const [t0, c0] = stops[i], [t1, c1] = stops[i + 1], f = (x - t0) / (t1 - t0);
  const h = (v) => Math.round(v).toString(16).padStart(2, '0');
  return '#' + c0.map((v, j) => h(v + (c1[j] - v) * f)).join('');
}
const r1 = (v, d = 1) => (fin(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : '–');

export function paint(water, result, o = {}) {
  const units = o.units === 'm' ? 'm' : 'ft', mode = ['pressure', 'velocity', 'headloss'].includes(o.mode) ? o.mode : 'pressure';
  const S = water?.settings || {}, pu = units === 'm' ? 'kPa' : 'psi', vu = units === 'm' ? 'm/s' : 'ft/s', hu = units === 'm' ? 'm/km' : 'ft/kft';
  const by = new Map((water?.nodes || []).map((n) => [n.id, n]));
  const nodeP = (id) => result?.nodes?.get(id)?.pressure;
  const vals = [];
  const pipes = [], nodes = [];
  const lo = mode === 'pressure' ? (num(o.minP) ?? S.minP ?? 0) * 0.5 : 0;
  const hi = mode === 'pressure' ? (num(o.maxP) ?? S.maxP ?? 100) : mode === 'velocity' ? (num(o.vMax) ?? S.vMax ?? 10) * 1.2 : (num(o.hMax) ?? (units === 'm' ? 10 : 10));
  const color = (v) => (fin(v) ? rampColor((v - lo) / ((hi - lo) || 1)) : '#808080');
  for (const p of water?.pipes || []) {
    const a = by.get(p.a), b = by.get(p.b), r = result?.pipes?.get(p.id);
    if (!a || !b) continue;
    let v = null, text = '';
    if (mode === 'pressure') { const pa = nodeP(p.a), pb = nodeP(p.b); const ok = [pa, pb].filter(fin); v = ok.length ? ok.reduce((s, q) => s + q, 0) / ok.length : null; text = fin(v) ? r1(v) + ' ' + pu : ''; }
    else if (mode === 'velocity') { v = r?.v ?? null; text = fin(v) ? r1(v, 2) + ' ' + vu : ''; }
    else { v = r?.hl1000 ?? null; text = fin(v) ? r1(v, 2) + ' ' + hu : ''; }
    if (r && fin(r.q)) text = (text ? text + ', ' : '') + r1(Math.abs(r.q), 1) + (units === 'm' ? ' L/s' : ' gpm');
    pipes.push({ id: p.id, a: { x: a.x, y: a.y, z: a.z ?? 0 }, b: { x: b.x, y: b.y, z: b.z ?? 0 }, d: p.d, color: p.status === 'closed' ? '#606060' : color(v), text, value: v, closed: p.status === 'closed' });
    if (fin(v)) vals.push(v);
  }
  for (const n of water?.nodes || []) {
    const rn = result?.nodes?.get(n.id);
    let v = null, text = '';
    if (n.kind !== 'junction') { text = n.name || n.id; if (n.kind === 'reservoir') text += ' ' + r1(n.head ?? n.z, 0) + (units === 'm' ? ' m' : ' ft'); }
    else if (mode === 'pressure') { v = rn?.pressure ?? null; text = fin(v) ? r1(v) + ' ' + pu : (n.name || n.id); }
    else text = n.name || n.id;
    nodes.push({ id: n.id, kind: n.kind, x: n.x, y: n.y, z: n.z ?? 0, color: n.kind === 'junction' ? (mode === 'pressure' ? color(v) : '#8a96a3') : '#2a6f9e', text, value: v });
  }
  const legend = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ color: rampColor(t), text: r1(lo + (hi - lo) * t, mode === 'velocity' ? 2 : 0) + ' ' + (mode === 'pressure' ? pu : mode === 'velocity' ? vu : hu) }));
  return { pipes, nodes, legend, mode, lo, hi };
}

// ---------------------------------------------------------------- the mapping box (a host's way to say which objects are what)
/** Lines of `word  a  b  key=value …` (# starts a comment) → [{ head, args: [word…], kv: { key: value } }]. */
export function parseMap(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s+/), head = parts.shift().toLowerCase(), args = [], kv = {};
    for (const p of parts) { const i = p.indexOf('='); if (i > 0) kv[p.slice(0, i).toLowerCase()] = p.slice(i + 1); else args.push(p); }
    out.push({ head, args, kv });
  }
  return out;
}
/** A glob with * and ? → a case-insensitive RegExp. */
export const globRe = (g) => new RegExp('^' + String(g).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
