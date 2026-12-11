/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-check.js — the Cut check (MW.143): a job's cut outlines against limits the person types (a cutting shop's smallest hole,
 * narrowest bridge, sheet size …). DOM-free; imports laser-model.js and laser-geom.js. No rule set ships and nothing is fetched.
 * Lines and bulge arcs are measured as lines and arcs (distances are exact, not measured on chords); millimetres, 64-bit.
 *
 *   cutCheck(input, rules, { layers }?) → { findings, stats }
 *     input = what plan() takes: { shapes: [{ layer, loops: [path…], closed = true }] }; layers = the job's layers: only shapes on a
 *       layer with a cut operation are checked (without it every shape is)
 *     rules = { name, thickness?, minHole?, minSlot?, minBridge?, minPart?, maxW?, maxH?, minCornerR? }: each limit a number (mm)
 *       or { xT: n } (n × thickness); an absent limit is not checked
 *     finding = { code, layer, at: [x, y], box: { x0, y0, x1, y1 }, places: [[x, y]…], value, limit }   (mm; value and limit may be null)
 *     codes (CODES): open-outline (ends more than 0.01 mm apart; separate pieces that meet end to end are joined first) ·
 *       double-line (two outlines on top of each other over more than 1 mm; value = that length) · hole-small (an inner outline
 *       whose largest circle that fits inside, or whose diameter when nearly round, is under minHole) · slot-narrow (an inner
 *       outline, not round, whose opposite sides come closer than minSlot) · bridge-narrow (two closed outlines closer than
 *       minBridge) · part-small (an outer outline smaller than minPart both ways) · too-large (the job's box does not fit maxW × maxH
 *       either way round) · corner-tight (a sharp corner, or an arc with a radius under minCornerR) · island-drops (an inner outline
 *       that holds another: the middle falls out) · nested-deep (information: an outline four deep or more)
 *     stats = { outlines, closed, open, skipped: [limit keys that need the thickness], more (findings left out of a long list) }
 *   cutLayers(layers) → Set of names · limitMm(rules, key) → mm | null
 *   cleanRules(untrusted) → rules · rulesToFile([rules]) → text · rulesFromFile(text) → { ok, sets } | { ok: false, error: 'json' | 'format' | 'newer' | 'empty' }
 *   toCsv(rows) → text (a cell that a spreadsheet would read as a formula is quoted as text)
 */
import { layerOps } from './laser-model.js';
import { flatten, depths, area, bounds, inside } from './laser-geom.js';

export const RULES_FORMAT = 'cadcraft-cut-rules';
export const RULES_VERSION = 1;
export const LIMITS = ['minHole', 'minSlot', 'minBridge', 'minPart', 'maxW', 'maxH', 'minCornerR'];
export const CODES = ['open-outline', 'double-line', 'hole-small', 'slot-narrow', 'bridge-narrow', 'part-small', 'too-large', 'corner-tight', 'island-drops', 'nested-deep'];

const JOIN = 0.01;          // mm: ends this near are one point; lines this near lie on top of each other
const DOUBLE = 1;           // mm of overlap before it is reported
const EPS = 1e-6;           // mm: a value this near its limit is at the limit, not under it
const PER_CODE = 200;
const MAX_PLACES = 20;
const TAU = Math.PI * 2;
const OPPOSITE = Math.cos(15 * Math.PI / 180);
const CORNER = Math.cos(30 * Math.PI / 180);

// ---- rule sets ----
const pos = (v) => { const n = typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v; return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 1e7 ? n : null; };
export function cleanRules(obj) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const out = { name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) };
  const th = pos(o.thickness);
  if (th !== null) out.thickness = th;
  for (const k of LIMITS) {
    const v = o[k];
    if (v && typeof v === 'object') { const n = pos(v.xT); if (n !== null) out[k] = { xT: n }; } else { const n = pos(v); if (n !== null) out[k] = n; }
  }
  return out;
}
export function limitMm(rules, key) {
  const v = rules?.[key];
  if (v && typeof v === 'object') return pos(v.xT) !== null && pos(rules.thickness) !== null ? Number(v.xT) * Number(rules.thickness) : null;
  return pos(v);
}
export const rulesToFile = (sets) => JSON.stringify({ format: RULES_FORMAT, version: RULES_VERSION, sets: sets.map(cleanRules) }, null, 2) + '\n';
export function rulesFromFile(text) {
  let o;
  try { o = JSON.parse(text); } catch { return { ok: false, error: 'json' }; }
  if (!o || o.format !== RULES_FORMAT || !Array.isArray(o.sets)) return { ok: false, error: 'format' };
  if (!(o.version <= RULES_VERSION)) return { ok: false, error: 'newer' };
  const sets = o.sets.slice(0, 200).map(cleanRules).filter((s) => s.name);
  return sets.length ? { ok: true, sets } : { ok: false, error: 'empty' };
}
export function toCsv(rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = '\'' + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export const cutLayers = (layers) => new Set((layers || []).filter((l) => layerOps(l).some((o) => o.mode === 'cut')).map((l) => l.name));

// ---- lines and arcs ----
const hyp = Math.hypot;
const norm = (a) => ((a % TAU) + TAU) % TAU;
function line(ax, ay, bx, by) { return { k: 'L', ax, ay, bx, by, len: hyp(bx - ax, by - ay), x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) }; }
function arc(cx, cy, r, a0, sw, ax, ay, bx, by) {
  const p = { k: 'A', cx, cy, r, a0, sw, lo: norm(sw > 0 ? a0 : a0 + sw), w: Math.min(TAU, Math.abs(sw)), ax, ay, bx, by, len: r * Math.abs(sw), x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
  if (onArc(p, 0)) p.x1 = cx + r;
  if (onArc(p, Math.PI / 2)) p.y1 = cy + r;
  if (onArc(p, Math.PI)) p.x0 = cx - r;
  if (onArc(p, 3 * Math.PI / 2)) p.y0 = cy - r;
  return p;
}
const onArc = (p, ang) => { const d = norm(ang - p.lo); return d <= p.w + 1e-9 || d >= TAU - 1e-9; };
function primsOf(path, closed) {
  const out = [], n = path.length, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p = path[i], q = path[(i + 1) % n], ch = hyp(q.x - p.x, q.y - p.y), b = p.b || 0;
    if (!(ch > 1e-9)) continue;
    if (Math.abs(b) < 1e-9) { out.push(line(p.x, p.y, q.x, q.y)); continue; }
    const th = 4 * Math.atan(b), r = ch / (2 * Math.sin(Math.abs(th) / 2)), d = r * Math.cos(th / 2) * Math.sign(th);
    const cx = (p.x + q.x) / 2 - (q.y - p.y) / ch * d, cy = (p.y + q.y) / 2 + (q.x - p.x) / ch * d;
    out.push(arc(cx, cy, r, Math.atan2(p.y - cy, p.x - cx), th, p.x, p.y, q.x, q.y));
  }
  return out;
}
const reversed = (p) => (p.k === 'L' ? line(p.bx, p.by, p.ax, p.ay) : arc(p.cx, p.cy, p.r, p.a0 + p.sw, -p.sw, p.bx, p.by, p.ax, p.ay));
/** The point at share t of the primitive, with the unit tangent there. */
function at(p, t) {
  if (p.k === 'L') return { x: p.ax + (p.bx - p.ax) * t, y: p.ay + (p.by - p.ay) * t, tx: (p.bx - p.ax) / p.len, ty: (p.by - p.ay) / p.len };
  const a = p.a0 + p.sw * t, s = Math.sign(p.sw);
  return { x: p.cx + p.r * Math.cos(a), y: p.cy + p.r * Math.sin(a), tx: -Math.sin(a) * s, ty: Math.cos(a) * s };
}

/** The nearest point of the primitive to (x, y): [distance, px, py]. */
function pointPrim(x, y, p) {
  if (p.k === 'L') {
    const dx = p.bx - p.ax, dy = p.by - p.ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - p.ax) * dx + (y - p.ay) * dy) / l2)) : 0;
    const px = p.ax + dx * t, py = p.ay + dy * t;
    return [hyp(x - px, y - py), px, py];
  }
  const d = hyp(x - p.cx, y - p.cy);
  if (d > 1e-12 && onArc(p, Math.atan2(y - p.cy, x - p.cx))) return [Math.abs(d - p.r), p.cx + (x - p.cx) / d * p.r, p.cy + (y - p.cy) / d * p.r];
  const a = hyp(x - p.ax, y - p.ay), b = hyp(x - p.bx, y - p.by);
  return a <= b ? [a, p.ax, p.ay] : [b, p.bx, p.by];
}
/** Where the line through (x, y) along (dx, dy) meets the primitive: the parameters u of the meeting points x + u·dx. */
function rayHits(x, y, dx, dy, p) {
  const out = [];
  if (p.k === 'L') {
    const sx = p.bx - p.ax, sy = p.by - p.ay, den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-12 * p.len) return out;
    const u = ((p.ax - x) * sy - (p.ay - y) * sx) / den, v = ((p.ax - x) * dy - (p.ay - y) * dx) / den;
    if (v >= -1e-9 && v <= 1 + 1e-9) out.push(u);
    return out;
  }
  const fx = x - p.cx, fy = y - p.cy, a = dx * dx + dy * dy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - p.r * p.r, disc = b * b - a * c;
  if (disc < 0 || !(a > 0)) return out;
  const q = Math.sqrt(disc);
  for (const u of q > 0 ? [(-b - q) / a, (-b + q) / a] : [-b / a]) if (onArc(p, Math.atan2(fy + dy * u, fx + dx * u))) out.push(u);
  return out;
}
/** A point where the two primitives cross, or null. */
function crossing(a, b) {
  if (a.k === 'A' && b.k === 'L') return crossing(b, a);
  if (a.k === 'L') {
    const dx = a.bx - a.ax, dy = a.by - a.ay;
    for (const u of rayHits(a.ax, a.ay, dx, dy, b)) if (u >= -1e-9 && u <= 1 + 1e-9) return [a.ax + dx * u, a.ay + dy * u];
    return null;
  }
  const dx = b.cx - a.cx, dy = b.cy - a.cy, d = hyp(dx, dy);
  if (!(d > 1e-12) || d > a.r + b.r || d < Math.abs(a.r - b.r)) return null;
  const l = (a.r * a.r - b.r * b.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a.r * a.r - l * l));
  for (const s of [1, -1]) {
    const x = a.cx + (dx * l - s * dy * h) / d, y = a.cy + (dy * l + s * dx * h) / d;
    if (onArc(a, Math.atan2(y - a.cy, x - a.cx)) && onArc(b, Math.atan2(y - b.cy, x - b.cx))) return [x, y];
  }
  return null;
}
/** The least distance between two primitives, with the pair of points: { d, p, q }. */
export function primDistance(a, b) {
  const hit = crossing(a, b);
  if (hit) return { d: 0, p: hit, q: hit };
  let best = null;
  const take = (d, p, q) => { if (!best || d < best.d - 1e-12) best = { d, p, q }; };
  if (a.k === 'L' && b.k === 'L') {
    // parallel sides: mark the middle of the stretch where they run side by side
    const ux = (a.bx - a.ax) / a.len, uy = (a.by - a.ay) / a.len;
    if (Math.abs(ux * (b.by - b.ay) - uy * (b.bx - b.ax)) <= 1e-9 * b.len) {
      const t0 = (b.ax - a.ax) * ux + (b.ay - a.ay) * uy, t1 = (b.bx - a.ax) * ux + (b.by - a.ay) * uy;
      const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(a.len, Math.max(t0, t1));
      if (hi > lo) {
        const m = (lo + hi) / 2, px = a.ax + ux * m, py = a.ay + uy * m, [d, qx, qy] = pointPrim(px, py, b);
        take(d, [px, py], [qx, qy]);
      }
    }
  }
  for (const [x, y] of [[a.ax, a.ay], [a.bx, a.by]]) { const [d, qx, qy] = pointPrim(x, y, b); take(d, [x, y], [qx, qy]); }
  for (const [x, y] of [[b.ax, b.ay], [b.bx, b.by]]) { const [d, px, py] = pointPrim(x, y, a); take(d, [px, py], [x, y]); }
  // the places inside both where the distance can be least: toward each other's centre
  if (a.k === 'A' && b.k === 'L') toward(a, b, (d, p, q) => take(d, p, q));
  if (b.k === 'A' && a.k === 'L') toward(b, a, (d, p, q) => take(d, q, p));
  if (a.k === 'A' && b.k === 'A') {
    const dx = b.cx - a.cx, dy = b.cy - a.cy, d = hyp(dx, dy);
    if (d > 1e-9) {
      const base = Math.atan2(dy, dx);
      for (const s of [base, base + Math.PI]) {
        if (!onArc(a, s)) continue;
        const px = a.cx + a.r * Math.cos(s), py = a.cy + a.r * Math.sin(s), [dd, qx, qy] = pointPrim(px, py, b);
        take(dd, [px, py], [qx, qy]);
      }
    } else if (onArc(b, a.lo + a.w / 2) || onArc(a, b.lo + b.w / 2) || onArc(b, a.lo) || onArc(a, b.lo)) {          // about one centre
      const s = onArc(b, a.lo + a.w / 2) ? a.lo + a.w / 2 : onArc(a, b.lo + b.w / 2) ? b.lo + b.w / 2 : onArc(b, a.lo) ? a.lo : b.lo;
      take(Math.abs(a.r - b.r), [a.cx + a.r * Math.cos(s), a.cy + a.r * Math.sin(s)], [a.cx + b.r * Math.cos(s), a.cy + b.r * Math.sin(s)]);
    }
  }
  return best;
}
/** The foot of the arc's centre on the line, and the arc's point facing it. */
function toward(arcP, lineP, take) {
  const [, fx, fy] = pointPrim(arcP.cx, arcP.cy, lineP), d = hyp(fx - arcP.cx, fy - arcP.cy);
  if (!(d > 1e-12) || !onArc(arcP, Math.atan2(fy - arcP.cy, fx - arcP.cx))) return;
  take(Math.abs(d - arcP.r), [arcP.cx + (fx - arcP.cx) / d * arcP.r, arcP.cy + (fy - arcP.cy) / d * arcP.r], [fx, fy]);
}
/** How far two primitives lie on top of each other: [[from, to] along a, [from, to] along b] pairs (mm), with the middle point. */
function overlaps(a, b) {
  if (a.k !== b.k) return [];
  if (a.k === 'L') {
    if (b.len > a.len) return overlaps(b, a).map((o) => ({ a: o.b, b: o.a, at: o.at }));
    const ux = (a.bx - a.ax) / a.len, uy = (a.by - a.ay) / a.len;
    if (Math.abs(ux * (b.ay - a.ay) - uy * (b.ax - a.ax)) > JOIN || Math.abs(ux * (b.by - a.ay) - uy * (b.bx - a.ax)) > JOIN) return [];
    const t0 = (b.ax - a.ax) * ux + (b.ay - a.ay) * uy, t1 = (b.bx - a.ax) * ux + (b.by - a.ay) * uy;
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(a.len, Math.max(t0, t1));
    if (!(hi - lo > JOIN)) return [];
    const k = b.len / Math.abs(t1 - t0), s0 = Math.min(Math.abs(lo - t0), Math.abs(hi - t0)) * k, m = (lo + hi) / 2;
    return [{ a: [lo, hi], b: [s0, s0 + (hi - lo) * k], at: [a.ax + ux * m, a.ay + uy * m] }];
  }
  if (hyp(a.cx - b.cx, a.cy - b.cy) > JOIN || Math.abs(a.r - b.r) > JOIN) return [];
  const out = [], off = norm(b.lo - a.lo);
  for (const shift of [off, off - TAU]) {
    const lo = Math.max(0, shift), hi = Math.min(a.w, shift + b.w);
    if (!((hi - lo) * a.r > JOIN)) continue;
    const m = a.lo + (lo + hi) / 2;
    out.push({ a: [lo * a.r, hi * a.r], b: [(lo - shift) * a.r, (hi - shift) * a.r], at: [a.cx + a.r * Math.cos(m), a.cy + a.r * Math.sin(m)] });
  }
  return out;
}

/** Every pair of primitives whose boxes come within `pad`, once: sorted along the longer way of the job. */
function sweep(list, pad, fn) {
  if (list.length < 2) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of list) { x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0); x1 = Math.max(x1, p.x1); y1 = Math.max(y1, p.y1); }
  const alongX = x1 - x0 >= y1 - y0;
  const [lo, hi, lo2, hi2] = alongX ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
  const s = list.slice().sort((a, b) => a[lo] - b[lo]);
  for (let i = 0; i < s.length; i++) {
    const a = s[i], end = a[hi] + pad;
    for (let j = i + 1; j < s.length && s[j][lo] <= end; j++) {
      const b = s[j];
      if (b[lo2] <= a[hi2] + pad && b[hi2] >= a[lo2] - pad) fn(a, b);
    }
  }
}
function covered(intervals) {
  intervals.sort((a, b) => a[0] - b[0]);
  let sum = 0, end = -Infinity;
  for (const [a, b] of intervals) { if (b > end) { sum += b - Math.max(a, end); end = b; } }
  return sum;
}
const boxOfPoints = (pts) => bounds(pts.map((p) => ({ x: p[0], y: p[1] })));
const boxOfPrims = (list) => list.reduce((b, p) => ({ x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

/** Open pieces of one layer that meet end to end (within JOIN) → chains [{ prims }]. */
function join(pieces) {
  const cell = (v) => Math.floor(v / JOIN);
  const grid = new Map();
  const ends = (c) => [{ x: c.prims[0].ax, y: c.prims[0].ay }, { x: c.prims[c.prims.length - 1].bx, y: c.prims[c.prims.length - 1].by }];
  pieces.forEach((c, i) => ends(c).forEach((e, k) => { const key = cell(e.x) + ',' + cell(e.y); let l = grid.get(key); if (!l) grid.set(key, (l = [])); l.push({ i, k, x: e.x, y: e.y }); }));
  const used = new Array(pieces.length).fill(false);
  const find = (x, y) => {
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const e of grid.get((cell(x) + dx) + ',' + (cell(y) + dy)) || []) {
      const d = hyp(e.x - x, e.y - y);
      if (!used[e.i] && d <= JOIN && (!best || d < best.d)) best = { ...e, d };
    }
    return best;
  };
  const out = [];
  pieces.forEach((c, i) => {
    if (used[i]) return;
    used[i] = true;
    let list = c.prims.slice();
    const from = [c];
    const shut = () => { const a = list[0], b = list[list.length - 1]; return hyp(a.ax - b.bx, a.ay - b.by) <= JOIN && (list.length > 1 || list[0].k === 'A'); };
    for (let side = 0; side < 2; side++) {
      for (;;) {
        if (shut()) break;
        const tail = list[list.length - 1], f = find(tail.bx, tail.by);
        if (!f) break;
        used[f.i] = true;
        from.push(pieces[f.i]);
        const next = f.k === 0 ? pieces[f.i].prims : pieces[f.i].prims.slice().reverse().map(reversed);
        list = list.concat(next);
      }
      list = list.slice().reverse().map(reversed);
    }
    out.push({ layer: c.layer, prims: list, closed: shut(), from });
  });
  return out;
}

/** A closed outline's polygon (arcs as chords at tol). */
function polygon(c, tol) {
  const path = c.prims.map((p) => ({ x: p.ax, y: p.ay, b: p.k === 'A' ? Math.tan(p.sw / 4) : 0 }));
  return flatten(path, true, tol);
}
/** The diameter when the outline is round or nearly so (all of it within 1 % of one radius), else null. */
function roundness(c) {
  const a0 = c.prims[0];
  if (c.prims.every((p) => p.k === 'A' && hyp(p.cx - a0.cx, p.cy - a0.cy) <= 1e-6 * a0.r && Math.abs(p.r - a0.r) <= 1e-6 * a0.r)) {
    if (Math.abs(Math.abs(c.prims.reduce((s, p) => s + p.sw, 0)) - TAU) < 1e-6) return { d: 2 * a0.r, x: a0.cx, y: a0.cy };
  }
  const pts = c.fine || (c.fine = polygon(c, 0.001));
  let A = 0, mx = 0, my = 0;
  const o = pts[0];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], k = (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
    A += k; mx += (p.x - o.x + q.x - o.x) * k; my += (p.y - o.y + q.y - o.y) * k;
  }
  if (!(Math.abs(A) > 1e-12)) return null;
  const x = o.x + mx / (3 * A), y = o.y + my / (3 * A);
  let lo = Infinity, hi = 0;
  for (const p of c.prims) {
    lo = Math.min(lo, pointPrim(x, y, p)[0]);
    for (let k = 0; k <= 4; k++) { const q = at(p, k / 4); hi = Math.max(hi, hyp(q.x - x, q.y - y)); }
  }
  return hi - lo <= 0.02 * hi && lo > 0 ? { d: lo + hi, x, y } : null;
}
/**
 * The largest circle that fits inside the outline, searched in squares, the most promising first. Stops as soon as one of radius
 * `enough` fits (the outline passes) → { r, x, y }.
 */
function largestCircle(c, box, enough) {
  const pts = c.fine || (c.fine = polygon(c, 0.001));
  const sd = (x, y) => { let d = Infinity; for (const p of c.prims) d = Math.min(d, pointPrim(x, y, p)[0]); return inside({ x, y }, pts) ? d : -d; };
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const size = Math.max(Math.min(w, h), Math.max(w, h) / 64, 1e-3);
  const heap = [];
  const up = (v) => { heap.push(v); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j].top >= heap[i].top) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const down = () => {
    const v = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].top > heap[m].top) m = l; if (r < heap.length && heap[r].top > heap[m].top) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; }
    }
    return v;
  };
  let best = { r: 0, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  const cell = (x, y, half) => { const d = sd(x, y); if (d > best.r) best = { r: d, x, y }; up({ x, y, half, top: d + half * Math.SQRT2 }); };
  for (let x = box.x0; x < box.x1; x += size) for (let y = box.y0; y < box.y1; y += size) cell(Math.min(x + size / 2, box.x1), Math.min(y + size / 2, box.y1), size / 2);
  for (let n = 0; heap.length && n < 1500 && best.r < enough - EPS / 2; n++) {
    const v = down();
    if (v.top - best.r <= 1e-5) break;
    const q = v.half / 2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cell(v.x + sx * q, v.y + sy * q, q);
  }
  return best;
}
/** The narrowest place between opposite sides under `limit`, measured square off points along the sides → { w, p, q } or null. */
function narrowest(c, sign, limit) {
  let best = null;
  const total = c.prims.reduce((s, p) => s + p.len, 0);
  const step = Math.max(limit / 2, total / 3000);
  for (const p of c.prims) {
    const n = Math.max(1, Math.min(256, Math.ceil(p.len / step)));
    const shares = [0.002, 0.998];
    for (let k = 0; k < n; k++) shares.push((k + 0.5) / n);
    for (const t of shares) {
      const s = at(p, t), nx = -s.ty * sign, ny = s.tx * sign;             // into the outline
      let first = Infinity, faces = false;
      for (const q of c.prims) {
        if (q.x0 > Math.max(s.x, s.x + nx * limit) + EPS || q.x1 < Math.min(s.x, s.x + nx * limit) - EPS || q.y0 > Math.max(s.y, s.y + ny * limit) + EPS || q.y1 < Math.min(s.y, s.y + ny * limit) - EPS) continue;
        for (const u of rayHits(s.x, s.y, nx, ny, q)) {
          if (!(u > 1e-6) || u > first + 1e-9) continue;
          let dot;
          if (q.k === 'L') dot = nx * (-(q.by - q.ay) / q.len * sign) + ny * ((q.bx - q.ax) / q.len * sign);
          else { const a = Math.atan2(s.y + ny * u - q.cy, s.x + nx * u - q.cx), k = Math.sign(q.sw) * sign; dot = -k * (nx * Math.cos(a) + ny * Math.sin(a)); }
          const opp = dot <= -OPPOSITE;
          faces = u < first - 1e-9 ? opp : faces || opp;
          first = Math.min(first, u);
        }
      }
      if (faces && first < limit - EPS && (!best || first < best.w - 1e-9)) best = { w: first, p: [s.x, s.y], q: [s.x + nx * first, s.y + ny * first] };
    }
  }
  return best;
}
/** The corners of a closed outline tighter than radius R: [{ r, at }] (a sharp corner has r 0). */
function tightCorners(c, R) {
  const out = [];
  c.prims.forEach((p, i) => {
    if (p.k === 'A' && p.r < R - EPS) { const m = at(p, 0.5); out.push({ r: p.r, at: [m.x, m.y] }); }
    const q = c.prims[(i + 1) % c.prims.length], a = at(p, 1), b = at(q, 0);
    if (a.tx * b.tx + a.ty * b.ty < CORNER) out.push({ r: 0, at: [b.x, b.y] });
  });
  return out;
}

export function cutCheck(input, rules, { layers } = {}) {
  const R = cleanRules(rules);
  const lim = {}, skipped = [];
  for (const k of LIMITS) { lim[k] = limitMm(R, k); if (R[k] !== undefined && lim[k] === null) skipped.push(k); }
  const cut = layers ? cutLayers(layers) : null;
  const findings = [], counts = {};
  let more = 0;
  const add = (f) => {
    counts[f.code] = (counts[f.code] || 0) + 1;
    if (counts[f.code] > PER_CODE) { more++; return; }
    findings.push({ value: null, limit: null, places: [f.at], ...f });
  };

  // the pieces as lines and arcs
  const pieces = [];
  for (const s of input?.shapes || []) {
    if (!s || !Array.isArray(s.loops) || (cut && !cut.has(s.layer))) continue;
    const closed = s.closed !== false;
    for (const path of s.loops) {
      if (!Array.isArray(path) || path.length < 2 || !path.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))) continue;
      const prims = primsOf(path, closed);
      if (prims.length) pieces.push({ layer: String(s.layer), closed, prims, len: prims.reduce((t, p) => t + p.len, 0) });
    }
  }

  // lines on top of each other: closed outlines count first, then the longer ones; what is drawn twice is the later one
  pieces.sort((a, b) => b.closed - a.closed || b.len - a.len);
  const all = [];
  pieces.forEach((c, i) => c.prims.forEach((p) => { p.own = i; p.cov = null; all.push(p); }));
  const doubles = new Map(), sharing = [];
  sweep(all, JOIN, (a, b) => {
    for (const o of overlaps(a, b)) {
      const first = a.own <= b.own;
      const late = first ? b : a;
      if (a !== b) (late.cov || (late.cov = [])).push(first ? o.b : o.a);
      const i = Math.min(a.own, b.own), j = Math.max(a.own, b.own), key = i + ':' + j;
      let d = doubles.get(key);
      if (!d) doubles.set(key, (d = { i, j, len: 0, places: [], pts: [] }));
      d.len += o.a[1] - o.a[0];
      if (d.places.length < MAX_PLACES) d.places.push(o.at);
      const half = (o.a[1] - o.a[0]) / 2, lineP = a.len >= b.len || a.k === 'A' ? a : b;
      if (lineP.k === 'L') { const ux = (lineP.bx - lineP.ax) / lineP.len, uy = (lineP.by - lineP.ay) / lineP.len; d.pts.push([o.at[0] - ux * half, o.at[1] - uy * half], [o.at[0] + ux * half, o.at[1] + uy * half]); }
      else d.pts.push([lineP.x0, lineP.y0], [lineP.x1, lineP.y1]);
    }
  });
  for (const d of doubles.values()) {
    if (!(d.len > DOUBLE + EPS)) continue;
    const a = pieces[d.i], b = pieces[d.j];
    add({ code: 'double-line', layer: a.layer === b.layer ? a.layer : a.layer + ' / ' + b.layer, at: d.places[0], places: d.places, box: boxOfPoints(d.pts), value: d.len, limit: DOUBLE });
    if (d.i !== d.j) sharing.push([a, b]);
  }
  const kept = pieces.filter((c) => !c.prims.every((p) => p.cov && covered(p.cov) >= p.len - 2 * JOIN));      // drawn twice: judged once

  // open pieces joined where they meet; what stays open is an open outline
  const chains = kept.filter((c) => c.closed).map((c) => ({ layer: c.layer, prims: c.prims, closed: true, from: [c] }));
  const openBy = new Map();
  for (const c of kept) if (!c.closed) { let l = openBy.get(c.layer); if (!l) openBy.set(c.layer, (l = [])); l.push(c); }
  for (const list of openBy.values()) for (const c of join(list)) chains.push(c);
  const loops = [];
  let open = 0;
  for (const c of chains) {
    const a = c.prims[0], b = c.prims[c.prims.length - 1];
    if (!c.closed) {
      open++;
      add({ code: 'open-outline', layer: c.layer, at: [a.ax, a.ay], places: [[a.ax, a.ay], [b.bx, b.by]], box: boxOfPrims(c.prims), value: hyp(a.ax - b.bx, a.ay - b.by), limit: JOIN });
      continue;
    }
    c.poly = polygon(c, 0.01);
    if (c.poly.length < 3 || !(Math.abs(area(c.poly)) > 1e-9)) continue;
    c.box = boxOfPrims(c.prims);
    c.sign = Math.sign(area(c.poly));
    loops.push(c);
  }

  // which outline lies in which (the same nesting the cut order uses)
  const deep = depths(loops.map((c) => c.poly));
  loops.forEach((c, i) => { c.depth = deep[i]; c.id = i; c.children = 0; });
  const byDepth = [];
  for (const c of loops) (byDepth[c.depth] || (byDepth[c.depth] = [])).push(c);
  for (const c of loops) {
    if (!c.depth) continue;
    const m = (k) => { const a = c.poly[k % c.poly.length], b = c.poly[(k + 1) % c.poly.length]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const probes = [m(0), m(Math.floor(c.poly.length / 2))];
    const parent = (byDepth[c.depth - 1] || []).find((q) => q.box.x0 <= c.box.x0 + JOIN && q.box.x1 >= c.box.x1 - JOIN && q.box.y0 <= c.box.y0 + JOIN && q.box.y1 >= c.box.y1 - JOIN && probes.every((p) => inside(p, q.poly)));
    if (parent) parent.children++;
  }

  for (const c of loops) {
    const w = c.box.x1 - c.box.x0, h = c.box.y1 - c.box.y0, mid = [(c.box.x0 + c.box.x1) / 2, (c.box.y0 + c.box.y1) / 2];
    const hole = c.depth % 2 === 1;
    if (hole && (lim.minHole !== null || lim.minSlot !== null)) {
      const round = roundness(c);
      if (lim.minHole !== null) {
        if (round) { if (round.d < lim.minHole - EPS) add({ code: 'hole-small', layer: c.layer, at: [round.x, round.y], box: c.box, value: round.d, limit: lim.minHole }); }
        else {
          const fit = largestCircle(c, c.box, lim.minHole / 2);
          if (2 * fit.r < lim.minHole - EPS) add({ code: 'hole-small', layer: c.layer, at: [fit.x, fit.y], box: c.box, value: 2 * fit.r, limit: lim.minHole });
        }
      }
      if (lim.minSlot !== null && !round) {
        const n = narrowest(c, c.sign, lim.minSlot);
        if (n) add({ code: 'slot-narrow', layer: c.layer, at: [(n.p[0] + n.q[0]) / 2, (n.p[1] + n.q[1]) / 2], box: c.box, value: n.w, limit: lim.minSlot });
      }
    }
    if (!hole && lim.minPart !== null && w < lim.minPart - EPS && h < lim.minPart - EPS) add({ code: 'part-small', layer: c.layer, at: mid, box: c.box, value: Math.max(w, h), limit: lim.minPart });
    if (lim.minCornerR !== null && !roundness(c)) {
      const tight = tightCorners(c, lim.minCornerR);
      if (tight.length) add({ code: 'corner-tight', layer: c.layer, at: tight[0].at, places: tight.slice(0, MAX_PLACES).map((q) => q.at), box: boxOfPoints(tight.map((q) => q.at)), value: Math.min(...tight.map((q) => q.r)), limit: lim.minCornerR });
    }
    if (hole && c.children) add({ code: 'island-drops', layer: c.layer, at: mid, box: c.box });
    if (c.depth >= 3) add({ code: 'nested-deep', layer: c.layer, at: mid, box: c.box, value: c.depth });
  }

  // bridges: any two closed outlines closer than the limit (those that share a line are reported as double lines)
  if (lim.minBridge !== null) {
    const idOf = new Map();
    loops.forEach((c) => { for (const q of c.from || []) idOf.set(q, c.id); });
    const same = new Set(sharing.map(([a, b]) => { const i = idOf.get(a), j = idOf.get(b); return Math.min(i, j) + ':' + Math.max(i, j); }));
    const list = [];
    for (const c of loops) for (const p of c.prims) { p.loop = c.id; list.push(p); }
    const pairs = new Map(), near = lim.minBridge - EPS, apart = Math.max(2 * lim.minBridge, 2);
    sweep(list, lim.minBridge, (a, b) => {
      if (a.loop === b.loop) return;
      const r = primDistance(a, b);
      if (!(r.d < near)) return;
      const i = Math.min(a.loop, b.loop), j = Math.max(a.loop, b.loop), key = i + ':' + j;
      if (same.has(key)) return;
      const mid = [(r.p[0] + r.q[0]) / 2, (r.p[1] + r.q[1]) / 2];
      let f = pairs.get(key);
      if (!f) pairs.set(key, (f = { i, j, d: Infinity, at: mid, places: [], pts: [] }));
      if (r.d < f.d - 1e-9) { f.d = r.d; f.at = mid; }
      if (f.places.length < MAX_PLACES && f.places.every((q) => hyp(q[0] - mid[0], q[1] - mid[1]) > apart)) { f.places.push(mid); f.pts.push(r.p, r.q); }
    });
    for (const f of pairs.values()) {
      const a = loops[f.i], b = loops[f.j];
      add({ code: 'bridge-narrow', layer: a.layer === b.layer ? a.layer : a.layer + ' / ' + b.layer, at: f.at, places: [f.at, ...f.places.filter((q) => hyp(q[0] - f.at[0], q[1] - f.at[1]) > apart)], box: boxOfPoints([...f.pts, f.at]), value: f.d, limit: lim.minBridge });
    }
  }

  // the sheet
  if ((lim.maxW !== null || lim.maxH !== null) && kept.length) {
    const box = boxOfPrims(kept.flatMap((c) => c.prims));
    const w = box.x1 - box.x0, h = box.y1 - box.y0, long = Math.max(w, h), short = Math.min(w, h);
    const a = lim.maxW ?? Infinity, b = lim.maxH ?? Infinity, big = Math.max(a, b), small = Math.min(a, b);
    if (long > big + EPS || short > small + EPS) {
      const over = long > big + EPS;
      add({ code: 'too-large', layer: [...new Set(kept.map((c) => c.layer))].join(' / '), at: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], box, value: over ? long : short, limit: over ? big : small });
    }
  }

  findings.sort((a, b) => CODES.indexOf(a.code) - CODES.indexOf(b.code) || a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  return { findings, stats: { outlines: loops.length + open, closed: loops.length, open, skipped, more } };
}
