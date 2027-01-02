/* SPDX-License-Identifier: Apache-2.0 */
/**
 * erosion.js — erosion and sediment control measures (0.14 MW.139): the kinds, the records in a project, their quantities and how
 * they are drawn. No DOM; the Node test drives it (bin/test-civilcraft-erosion.mjs). The panel is erosion-ui.js.
 *
 *   state.erosion      = [{ id 'ec<n>', kind, name, note, phase 'before' | 'during' | 'after', on, geom }]
 *     geom (line and area kinds) { line: object id, of: 'feature' | 'alignment' | 'parcel' | 'pad' }  or  { pts: [[x, y]…], closed? }
 *     geom (point kinds)         { at: [x, y], angle (degrees, counter-clockwise from east) }
 *     on false = neither drawn nor counted
 *   state.erosionKinds = [{ id 'ek<n>', name, type 'line' | 'point' | 'area', color '#rrggbb', pattern }]   the person's own kinds
 *   state.erosionPlace = { legend?: {x, y}, schedule?: {x, y} }   the top left corner of each table on the plan
 *
 *   cleanErosion(o) → record | null            cleanErosionKind(o) → kind | null        cleanErosionPlace(o) → places | null   (untrusted: the project file)
 *   kindsOf(state) → [kind]                    kindById(state, id) → kind | null
 *   resolveGeom(project, rec) → { pts, closed, own3d?, ownPlan?, ownArea?, name } | null   (null: the line it follows is gone)
 *   measureErosion(project, rec, kind, { zAt }) → { length, basis 'line' | 'ground' | 'plan', area, closed, problem: null | 'gone' | 'open' }
 *   erosionSchedule(project, { zAt }) → { rows: [{ phase, kind, name, type, count, length, area, basis, problems }],
 *                                         disturbed: { state 'none' | 'closed' | 'open', area, open }, items: Map id → measure }
 *     length is along the ground: a feature line's own 3D length when the measure follows one, else the line draped on the ground
 *     surface (sampled every 0.25 m or 1 ft), else the plan length when any of it is off the surface. Areas are plan areas.
 *   erosionItems(project, { mm, phase, words }) → plan scene items (plain lines and text, so PDF, DXF and DWG get the same)
 *   tableItems(…), scheduleCsv(sched, words)
 */
import { flatten, segments, arcOf } from './featureline.js';
import { csvCell } from './util.js';
import { halvedCurves } from './parcels.js';

// ids: a session numbers from its own tag, up to 2^53 (history/ids.js), so up to 16 digits
export const PHASES = Object.freeze(['before', 'during', 'after']);
export const TYPES = Object.freeze(['line', 'point', 'area']);
export const PATTERNS = Object.freeze({ line: ['solid', 'dash', 'ticks', 'circles', 'thick', 'longdash'], point: ['circle', 'box'], area: ['dots', 'dashes', 'lines', 'cross'] });
export const MAX_MEASURES = 5000, MAX_KINDS = 100, MAX_PTS = 2000;
const K = (id, type, color, aci, pattern, extra = {}) => Object.freeze({ id, type, color, aci, pattern, ...extra });
/** The built-in kinds; their names and two or three letter tags are language keys ec.k.<id> and ec.tag.<id>. */
export const KINDS = Object.freeze([
  K('silt-fence', 'line', '#d9540a', 30, 'ticks', { letters: true }),
  K('fibre-roll', 'line', '#8a6d1d', 34, 'circles'),
  K('berm', 'line', '#9a3fb0', 6, 'thick'),
  K('limit', 'line', '#c4213a', 1, 'longdash', { letters: true }),
  K('inlet', 'point', '#1668c7', 5, 'box'),
  K('entrance', 'point', '#6b6f76', 8, 'box', { long: true }),
  K('check-dam', 'point', '#0b7f88', 4, 'circle'),
  K('trap', 'point', '#1668c7', 5, 'circle'),
  K('washout', 'point', '#6b6f76', 8, 'box'),
  K('matting', 'area', '#8a6d1d', 34, 'cross'),
  K('seeding', 'area', '#2e8b3e', 3, 'dots'),
  K('mulch', 'area', '#a5622a', 34, 'dashes'),
  K('stockpile', 'area', '#6b6f76', 8, 'lines'),
]);

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const BIG = 1e9;
const coord = (v) => fin(v) && Math.abs(v) <= BIG;
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const refId = (v) => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(v);
const OF = ['feature', 'alignment', 'parcel', 'pad'];

export function cleanErosion(o) {
  if (!o || typeof o !== 'object') return null;
  const kind = typeof o.kind === 'string' && /^([a-z-]{2,20}|ek\d{1,16})$/.test(o.kind) ? o.kind : null;
  const g = o.geom;
  if (!kind || !g || typeof g !== 'object') return null;
  let geom = null;
  if (refId(g.line) && OF.includes(g.of)) geom = { line: g.line, of: g.of };
  else if (Array.isArray(g.pts)) {
    const pts = g.pts.slice(0, MAX_PTS).filter((q) => Array.isArray(q) && coord(q[0]) && coord(q[1])).map((q) => [q[0], q[1]]);
    if (pts.length >= 2) geom = g.closed === true && pts.length >= 3 ? { pts, closed: true } : { pts };
  } else if (Array.isArray(g.at) && coord(g.at[0]) && coord(g.at[1])) geom = { at: [g.at[0], g.at[1]], angle: fin(g.angle) ? ((g.angle % 360) + 360) % 360 : 0 };
  if (!geom) return null;
  return { id: /^ec\d{1,16}$/.test(String(o.id)) ? String(o.id) : '', kind, name: text(o.name, 80), note: text(o.note, 400), phase: PHASES.includes(o.phase) ? o.phase : 'during', on: o.on !== false, geom };
}
export function cleanErosionKind(o) {
  if (!o || typeof o !== 'object' || !TYPES.includes(o.type)) return null;
  const name = text(o.name, 60);
  if (!name) return null;
  const color = /^#[0-9a-f]{6}$/i.test(String(o.color)) ? String(o.color).toLowerCase() : '#6b6f76';
  return { id: /^ek\d{1,16}$/.test(String(o.id)) ? String(o.id) : '', name, type: o.type, color, pattern: PATTERNS[o.type].includes(o.pattern) ? o.pattern : PATTERNS[o.type][0] };
}
export function cleanErosionPlace(o) {
  if (!o || typeof o !== 'object') return null;
  const out = {};
  for (const k of ['legend', 'schedule']) if (o[k] && coord(o[k].x) && coord(o[k].y)) out[k] = { x: o[k].x, y: o[k].y };
  return Object.keys(out).length ? out : null;
}

export const kindsOf = (state) => [...KINDS, ...(state.erosionKinds || [])];
export const kindById = (state, id) => KINDS.find((k) => k.id === id) || (state.erosionKinds || []).find((k) => k.id === id) || null;
/** A kind's name: the language's for a built-in one (words.kind(id)), the person's own words for theirs. */
export const kindName = (kind, words) => kind.name || words.kind(kind.id);
export function kindTag(kind, words) {
  if (!kind.name) return words.tag(kind.id);
  const parts = kind.name.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? [...parts[0]][0] + [...parts[1]][0] : [...parts[0]].slice(0, 2).join('')).toUpperCase();
}
/** The DXF / DWG layer of a kind: EC-<KIND>; an own kind uses its name where it can be written in A–Z 0–9, else its id. */
export function layerOf(state, kind) {
  const clean = (s) => ('EC-' + s.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 31);
  if (!kind.name) return clean(kind.id);
  const name = clean(kind.name);
  const taken = [...KINDS.map((k) => clean(k.id)), 'EC-LEGEND', 'EC-SCHEDULE', ...(state.erosionKinds || []).slice(0, (state.erosionKinds || []).findIndex((k) => k.id === kind.id)).map((k) => clean(k.name))];
  return name === 'EC-' || /[^\x20-\x7e]/.test(kind.name) || taken.includes(name) ? clean(kind.id) : name;
}
/** The nearest of a few DXF colour numbers to a #rrggbb. */
export function aciOf(color) {
  const T = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 200, 0], [4, 0, 200, 200], [5, 0, 0, 255], [6, 255, 0, 255], [30, 255, 127, 0], [34, 150, 100, 30], [8, 128, 128, 128]];
  const n = parseInt(color.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  let best = 7, d = Infinity;
  for (const [i, R, G, B] of T) { const e = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (e < d) { d = e; best = i; } }
  return best;
}

// ------------------------------------------------------------------ geometry
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export function planLength(pts, closed) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) L += dist(pts[pts.length - 1], pts[0]);
  return L;
}
/** Plan area of the closed shape (relative to its first point, so large grid coordinates lose nothing). */
export function planArea(pts) {
  if (pts.length < 3) return 0;
  const o = pts[0];
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y); }
  return Math.abs(a) / 2;
}
/** The area of a closed outline whose vertices may carry a bulge: the shoelace plus each arc's segment, exact. */
function curvedArea(pts) {
  const o = pts[0], n = pts.length;
  let a = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], arc = arcOf(p, q, p.b);
    a += ((p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y)) / 2;
    if (arc) a += (arc.r * arc.r * (arc.sweep - Math.sin(arc.sweep))) / 2;
  }
  return Math.abs(a);
}

const LISTS = { feature: (s) => s.features, alignment: (s) => s.alignments, parcel: (s) => s.parcels, pad: (s) => s.pads };
export function resolveGeom(project, rec) {
  const g = rec.geom;
  if (g.at) return { pts: [{ x: g.at[0], y: g.at[1] }], closed: false, name: '' };
  if (g.pts) return { pts: g.pts.map(([x, y]) => ({ x, y })), closed: g.closed === true, name: '' };
  const src = (LISTS[g.of]?.(project.state) || []).find((q) => q.id === g.line);
  if (!src) return null;
  const name = src.name || '';
  if (g.of === 'alignment') {
    const al = project.alignment(src);
    if (!al?.ok) return null;
    const unit = project.state.units === 'm' ? 1 : 3;
    return { pts: al.polyline(Math.max(al.length / 2000, unit), Math.PI / 360).map((q) => ({ x: q.x, y: q.y })), closed: false, ownPlan: al.length, name };
  }
  if (!src.pts || src.pts.length < 2) return null;
  const closed = g.of === 'parcel' || g.of === 'pad' || src.closed === true;
  const line = { pts: (g.of === 'parcel' ? halvedCurves(src.pts) : src.pts).map((p) => ({ x: p.x, y: p.y, z: fin(p.z) ? p.z : 0, ...(p.b ? { b: p.b } : {}) })), closed: closed && (src.pts.length >= 3 || src.pts.some((p) => p.b)) };   // two arcs close a shape too
  const flat = flatten(line);
  if (line.closed) flat.pop();   // flatten ends back at the start
  const segs = segments(line);
  const out = { pts: flat.map((p) => ({ x: p.x, y: p.y, ...(g.of === 'feature' ? { z: p.z } : {}) })), closed: line.closed, ownPlan: segs.reduce((s, x) => s + x.len, 0), name };
  if (line.closed) out.ownArea = curvedArea(line.pts);
  if (g.of === 'feature' && src.pts.every((p) => fin(p.z))) out.own3d = segs.reduce((s, x) => s + x.len3d, 0);
  return out;
}

const MAX_SAMPLES = 200000;
/** The length along the ground of a polyline: sampled every `step`; null when any sample is off the surface. */
export function drapedLength(pts, closed, zAt, step) {
  if (!zAt || pts.length < 2) return null;
  const P = closed ? [...pts, pts[0]] : pts;
  const s = Math.max(step, planLength(pts, closed) / MAX_SAMPLES);
  let total = 0, z0 = zAt(P[0].x, P[0].y);
  if (!fin(z0)) return null;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], L = dist(a, b), n = Math.max(1, Math.ceil(L / s));
    for (let k = 1; k <= n; k++) {
      const z = zAt(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
      if (!fin(z)) return null;
      total += Math.hypot(L / n, z - z0);
      z0 = z;
    }
  }
  return total;
}
/** The ground the quantities lie on: the proposed surface when there is one, else the existing ground. */
export function groundOf(project) {
  const s = project.graded?.().surface || project.eg?.().surface;
  return s ? (x, y) => { const z = s.elevationAt(x, y); return fin(z) ? z : null; } : null;
}

export function measureErosion(project, rec, kind, { zAt = groundOf(project) } = {}) {
  const out = { length: null, basis: null, area: null, closed: false, problem: null };
  if (kind.type === 'point') return out;
  const g = resolveGeom(project, rec);
  if (!g) { out.problem = 'gone'; return out; }
  if (kind.type === 'area') {
    out.closed = g.closed || (!!rec.geom.pts && g.pts.length >= 3);   // a drawn area is closed by being an area
    if (!out.closed) { out.problem = 'open'; return out; }
    out.area = g.ownArea ?? planArea(g.pts);
    return out;
  }
  const P = g.pts, shut = g.closed || (P.length > 3 && dist(P[0], P[P.length - 1]) < 1e-6);
  out.closed = shut;
  if (fin(g.own3d)) { out.length = g.own3d; out.basis = 'line'; }
  else {
    const drape = drapedLength(P, g.closed, zAt, project.state.units === 'm' ? 0.25 : 1);
    if (drape !== null) { out.length = drape; out.basis = 'ground'; }
    else { out.length = g.ownPlan ?? planLength(P, g.closed); out.basis = 'plan'; }
  }
  if (shut) out.area = g.ownArea ?? planArea(P);   // used by the limit of disturbance
  return out;
}

export function erosionSchedule(project, { zAt = groundOf(project) } = {}) {
  const state = project.state, kinds = kindsOf(state), items = new Map(), rows = new Map();
  let area = 0, closed = 0, open = 0;
  for (const rec of state.erosion || []) {
    const kind = kindById(state, rec.kind);
    if (!kind) continue;
    const m = measureErosion(project, rec, kind, { zAt });
    items.set(rec.id, m);
    if (!rec.on) continue;
    const key = rec.phase + '|' + rec.kind;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { phase: rec.phase, kind: rec.kind, name: kind.name || '', type: kind.type, count: 0, length: kind.type === 'line' ? 0 : null, area: kind.type === 'area' ? 0 : null, basis: null, problems: 0 }));
    if (m.problem) { r.problems++; continue; }
    r.count++;
    if (kind.type === 'line') { r.length += m.length; r.basis = r.basis === null || r.basis === m.basis ? m.basis : 'mixed'; }
    if (kind.type === 'area') r.area += m.area;
    if (rec.kind === 'limit') { if (m.closed) { closed++; area += m.area; } else open++; }
  }
  const at = (r) => PHASES.indexOf(r.phase) * 1000 + kinds.findIndex((k) => k.id === r.kind);
  return {
    rows: [...rows.values()].sort((a, b) => at(a) - at(b)),
    disturbed: open ? { state: 'open', area: null, open } : closed ? { state: 'closed', area, open: 0 } : { state: 'none', area: null, open: 0 },
    items,
  };
}

// ------------------------------------------------------------------ the schedule as text
export const NUM = 2;   // decimals of every length and area: the panel, the plan and the CSV show the same numbers
const n2 = (v) => (fin(v) ? v.toFixed(NUM) : '');
/** words: { kind(id), phase(p), basis(b), head: [phase, measure, count, length, area, basis], disturbed, notClosed, lenUnit, areaUnit } */
export function scheduleRows(sched, words) {
  return sched.rows.map((r) => [words.phase(r.phase), r.name || words.kind(r.kind), String(r.count), n2(r.length), n2(r.area), r.basis ? words.basis(r.basis) : '']);
}
export const disturbedText = (sched, words) => (sched.disturbed.state === 'closed' ? n2(sched.disturbed.area) : sched.disturbed.state === 'open' ? words.notClosed : '');
export function scheduleCsv(sched, words) {
  const lines = [words.head, ...scheduleRows(sched, words)];
  if (sched.disturbed.state !== 'none') lines.push(['', words.disturbed, '', '', disturbedText(sched, words), '']);
  return lines.map((r) => r.map((c) => (/^\d+(\.\d+)?$/.test(c) ? c : csvCell(c))).join(',')).join('\r\n') + '\r\n';
}

// ------------------------------------------------------------------ drawing: plain lines and text
const MAX_MARKS = 4000;
const poly = (layer, pts, closed = false) => ({ layer, kind: 'poly', pts: pts.map((p) => ({ x: p.x, y: p.y })), ...(closed ? { closed: true } : {}) });
const word = (layer, x, y, mm, s, extra = {}) => ({ layer, kind: 'text', x, y, mm, rot: 0, text: s, align: 'center', middle: true, ...extra });
const ring = (layer, c, r, n = 10) => poly(layer, Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) })), true);

/** A walker along a polyline: at(s) → { x, y, dx, dy (unit), i }; part(s0, s1) → the points of that piece. */
function walker(P) {
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1], P[i]));
  const L = S[S.length - 1];
  const at = (s) => {
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
    const a = P[lo], b = P[hi], l = S[hi] - S[lo], t = l > 0 ? (s - S[lo]) / l : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: l > 0 ? (b.x - a.x) / l : 1, dy: l > 0 ? (b.y - a.y) / l : 0, i: hi };
  };
  const part = (s0, s1) => {
    const a = at(s0), b = at(Math.min(s1, L)), out = [{ x: a.x, y: a.y }];
    for (let i = a.i; i < b.i; i++) out.push(P[i]);
    out.push({ x: b.x, y: b.y });
    return out;
  };
  return { L, at, part };
}
const upright = (dx, dy) => { let r = Math.atan2(dy, dx); if (r > Math.PI / 2) r -= Math.PI; else if (r < -Math.PI / 2) r += Math.PI; return r; };

/** A line measure's look along `pts`; u = model units for one paper millimetre. */
export function linePattern(layer, pts, closed, pattern, tag, u) {
  const P = closed ? [...pts, pts[0]] : pts, W = walker(P), out = [];
  if (!(W.L > 0)) return out;
  const every = (step) => Math.max(step * u, W.L / MAX_MARKS);
  const letters = (spacing, half) => {
    if (!tag) return;
    const n = Math.max(1, Math.min(200, Math.round(W.L / (spacing * u))));
    for (let i = 0; i < n; i++) { const q = W.at(((i + 0.5) * W.L) / n); out.push(word(layer, q.x - q.dy * half * u, q.y + q.dx * half * u, 1.8, tag, { rot: upright(q.dx, q.dy), mask: true })); }
  };
  if (pattern === 'ticks') {
    out.push(poly(layer, P));
    const step = every(2.5);
    for (let s = step / 2; s < W.L; s += step) { const q = W.at(s); out.push(poly(layer, [q, { x: q.x + q.dy * 1.2 * u, y: q.y - q.dx * 1.2 * u }])); }
    letters(30, 2);
  } else if (pattern === 'circles') {
    const step = every(2);
    for (let s = Math.min(step / 2, W.L / 2); s < W.L; s += step) out.push(ring(layer, W.at(s), 0.9 * u, 8));
    out.push(poly(layer, P));
  } else if (pattern === 'thick' || pattern === 'dash' || pattern === 'longdash') {
    const [on, off] = pattern === 'longdash' ? [7, 2.5] : [3, 1.5];
    const cycle = every(on + off), len = (cycle * on) / (on + off);
    for (let s = 0; s < W.L - 1e-9; s += cycle) {
      const piece = W.part(s, s + len);
      if (pattern !== 'thick') { out.push(poly(layer, piece)); continue; }
      for (let i = 1; i < piece.length; i++) {   // a bar 0.9 mm wide for each straight bit of the dash
        const a = piece[i - 1], b = piece[i], l = dist(a, b);
        if (!(l > 0)) continue;
        const nx = (-(b.y - a.y) / l) * 0.45 * u, ny = ((b.x - a.x) / l) * 0.45 * u;
        out.push(poly(layer, [{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }], true), poly(layer, [a, b]));
      }
    }
    if (pattern === 'longdash') letters(45, 0);
  } else out.push(poly(layer, P));
  return out;
}

/** A point measure: a circle or box (the entrance: a long box) turned by `angle` degrees, with its tag upright in the middle. */
export function pointSymbol(layer, at, angle, kind, tag, u) {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), r = 2.6 * u;
  const T = (x, y) => ({ x: at.x + x * c - y * s, y: at.y + x * s + y * c });
  const out = [];
  if (kind.pattern === 'circle') out.push(ring(layer, at, r, 24));
  else { const w = kind.long ? r * 2.4 : r; out.push(poly(layer, [T(-w, -r), T(w, -r), T(w, r), T(-w, r)], true)); }
  out.push(word(layer, at.x, at.y, 1.8, tag));
  return out;
}

/** The pieces of the line y' = k (in a frame turned by `a`) inside the polygon. */
function scan(P, k) {
  const xs = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length];
    if ((p.y <= k && q.y > k) || (q.y <= k && p.y > k)) xs.push(p.x + ((k - p.y) / (q.y - p.y)) * (q.x - p.x));
  }
  return xs.sort((a, b) => a - b);
}
/** An area's fill as short plain lines: dots, staggered dashes, slanted lines or a cross hatch. */
export function areaFill(layer, pts, pattern, u) {
  if (pts.length < 3) return [];
  const o = pts[0], out = [];
  const families = pattern === 'cross' ? [45, -45] : pattern === 'lines' ? [45] : [0];
  let spacing = (pattern === 'dots' ? 3 : pattern === 'dashes' ? 3.5 : 4) * u;
  const A = planArea(pts), step = pattern === 'dots' ? 3 : pattern === 'dashes' ? 5 : 0;
  const marks = step ? A / (spacing * step * u) : (Math.sqrt(A) / spacing) * families.length * 2;
  const wider = marks > MAX_MARKS ? (step ? Math.sqrt(marks / MAX_MARKS) : marks / MAX_MARKS) : 1;
  spacing *= wider;
  for (const deg of families) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const P = pts.map((p) => ({ x: (p.x - o.x) * c + (p.y - o.y) * s, y: -(p.x - o.x) * s + (p.y - o.y) * c }));
    const back = (x, y) => ({ x: o.x + x * c - y * s, y: o.y + x * s + y * c });
    let lo = Infinity, hi = -Infinity;
    for (const p of P) { if (p.y < lo) lo = p.y; if (p.y > hi) hi = p.y; }
    for (let k = Math.floor(lo / spacing) + 0.5, row = 0; k * spacing < hi && row < MAX_MARKS; k++, row++) {
      const y = k * spacing, xs = scan(P, y);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = xs[i], x1 = xs[i + 1];
        if (!step) { out.push(poly(layer, [back(x0, y), back(x1, y)])); continue; }
        const cyc = step * u * wider, len = (pattern === 'dots' ? 0.35 : 2) * u, shift = Math.abs(Math.round(k)) % 2 ? cyc / 2 : 0;
        for (let x = Math.ceil((x0 - shift) / cyc) * cyc + shift; x + len <= x1 && out.length < MAX_MARKS * 2; x += cyc) out.push(poly(layer, [back(x, y), back(x + len, y)]));
      }
    }
  }
  return out;
}

function centroidOf(pts) {
  const o = pts[0];
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], px = p.x - o.x, py = p.y - o.y, qx = q.x - o.x, qy = q.y - o.y, f = px * qy - qx * py;
    a += f; x += (px + qx) * f; y += (py + qy) * f;
  }
  return Math.abs(a) > 1e-12 ? { x: o.x + x / (3 * a), y: o.y + y / (3 * a) } : o;
}

/** One measure on the plan. g = resolveGeom's answer. */
export function drawMeasure(layer, rec, kind, g, tag, u) {
  if (kind.type === 'point') return pointSymbol(layer, g.pts[0], rec.geom.angle || 0, kind, tag, u);
  if (kind.type === 'line') return linePattern(layer, g.pts, g.closed, kind.pattern, kind.letters || kind.name ? tag : '', u);
  if (g.pts.length < 3 || !(g.closed || rec.geom.pts)) return [];
  const c = centroidOf(g.pts);
  return [poly(layer, g.pts, true), ...areaFill(layer, g.pts, kind.pattern, u), word(layer, c.x, c.y, 2, tag, { mask: true })];
}

/** The measures drawn: those that are on and of `phase` ('' = every phase). mm = paper millimetres per model unit. */
export function erosionItems(project, { mm, phase = '', words }) {
  const state = project.state, u = 1 / mm, out = [];
  for (const rec of state.erosion || []) {
    if (!rec.on || (phase && rec.phase !== phase)) continue;
    const kind = kindById(state, rec.kind), g = kind && resolveGeom(project, rec);
    if (!g) continue;
    out.push(...drawMeasure(layerOf(state, kind), rec, kind, g, kindTag(kind, words), u));
  }
  return out;
}

// ------------------------------------------------------------------ the legend and the schedule on the plan
const CH = 0.85;   // a letter's width in the label font, as a share of its height (generous, so nothing runs into the next column)
/** The legend at `at` (its top left): a sample of each kind in `ids` with its name. → { items, box } */
export function legendItems(state, ids, at, { mm, words }) {
  const u = 1 / mm, layer = 'EC-LEGEND', rowH = 8 * u, sample = 20 * u, h = 2, items = [];
  const kinds = kindsOf(state).filter((k) => ids.has(k.id));
  const width = sample + 6 * u + Math.max(words.legend.length * 2.5, ...kinds.map((k) => kindName(k, words).length * h)) * CH * u;
  items.push(word(layer, at.x + 2 * u, at.y - 4 * u, 2.5, words.legend, { align: 'left' }));
  kinds.forEach((k, i) => {
    const y = at.y - rowH * (i + 1.5), lay = layerOf(state, k), tag = kindTag(k, words), x0 = at.x + 2 * u, x1 = x0 + sample;
    if (k.type === 'line') items.push(...linePattern(lay, [{ x: x0, y }, { x: x1, y }], false, k.pattern, k.letters || k.name ? tag : '', u));
    else if (k.type === 'point') items.push(...pointSymbol(lay, { x: (x0 + x1) / 2, y }, 0, k, tag, u));
    else {
      const box = [{ x: x0, y: y - 3 * u }, { x: x1, y: y - 3 * u }, { x: x1, y: y + 3 * u }, { x: x0, y: y + 3 * u }];
      items.push(poly(lay, box, true), ...areaFill(lay, box, k.pattern, u));
    }
    items.push(word(layer, x1 + 3 * u, y, h, kindName(k, words), { align: 'left' }));
  });
  const height = rowH * (kinds.length + 1.5);
  items.push(poly(layer, [{ x: at.x, y: at.y }, { x: at.x + width, y: at.y }, { x: at.x + width, y: at.y - height }, { x: at.x, y: at.y - height }], true));
  return { items, box: { minX: at.x, maxX: at.x + width, minY: at.y - height, maxY: at.y } };
}
/** The schedule at `at` (its top left) as a ruled table. → { items, box } */
export function scheduleItems(sched, at, { mm, words }) {
  const u = 1 / mm, layer = 'EC-SCHEDULE', h = 2, rowH = 5 * u, pad = 1.5 * u, items = [];
  const rows = [words.head, ...scheduleRows(sched, words)];
  const foot = sched.disturbed.state === 'none' ? '' : words.disturbed + ': ' + disturbedText(sched, words) + (sched.disturbed.state === 'closed' ? ' ' + words.areaUnit : '');
  const w = words.head.map((_, c) => Math.max(...rows.map((r) => r[c].length)) * h * CH * u + 2 * pad);
  const width = Math.max(w.reduce((a, b) => a + b, 0), foot.length * h * CH * u + 2 * pad, words.schedule.length * 2.5 * CH * u + 2 * pad);
  const top = at.y - rowH * 1.4, height = rowH * (1.4 + rows.length + (foot ? 1 : 0));
  const rule = (x0, y0, x1, y1) => items.push(poly(layer, [{ x: x0, y: y0 }, { x: x1, y: y1 }]));
  items.push(word(layer, at.x + pad, at.y - rowH * 0.7, 2.5, words.schedule, { align: 'left' }));
  rows.forEach((r, i) => {
    const y = top - rowH * (i + 0.5);
    let x = at.x;
    r.forEach((c, k) => {
      const right = i > 0 && k >= 2 && k <= 4;
      if (c) items.push(word(layer, right ? x + w[k] - pad : x + pad, y, h, c, { align: right ? 'right' : 'left' }));
      x += w[k];
    });
    rule(at.x, top - rowH * i, at.x + width, top - rowH * i);
  });
  rule(at.x, top - rowH * rows.length, at.x + width, top - rowH * rows.length);
  let x = at.x;
  for (let k = 0; k < w.length - 1; k++) { x += w[k]; rule(x, top, x, top - rowH * rows.length); }
  if (foot) items.push(word(layer, at.x + pad, top - rowH * (rows.length + 0.5), h, foot, { align: 'left' }));
  items.push(poly(layer, [{ x: at.x, y: at.y }, { x: at.x + width, y: at.y }, { x: at.x + width, y: at.y - height }, { x: at.x, y: at.y - height }], true));
  return { items, box: { minX: at.x, maxX: at.x + width, minY: at.y - height, maxY: at.y } };
}
