/* SPDX-License-Identifier: Apache-2.0 */
/**
 * offset-alignment.js — an alignment linked to a parent alignment by a station / offset table (plan) and a station / cross-slope
 * and / or station / elevation table (profile). 0.13 WB.11. DOM-free; the Node test drives it (bin/test-civilcraft-offset-alignment-*.mjs).
 *
 * CONTRACT (for WB.10, the template point controls): an offset alignment is a derived object `p.offsetAlignment(rec)` (or
 * `buildOffsetAlignment(rec, parentAlignment, parentProfile)`) whose every table station is a PARENT station; ask it with
 * `atParentStation(psta)` → { x, y, dir, sta, psta, off, z, slope } for a station of the parent (the corridor's own station when the
 * corridor runs on the parent), with `pointAt(sta)` / `elevationAt(sta)` for its OWN station (own stationing starts at `start`,
 * default the parent station where it begins, and runs along the offset line), and with `stationOffsetAt(x, y)` → { sta, psta, off,
 * parentOff, x, y, z, dist, outside } for a plan point (the nearest place on the offset line; `off` is to the right of the offset
 * alignment, `parentOff` to the right of the parent); an offset to the right is +, to the left −; a cross slope is rise / run toward
 * the right (z = parent elevation + slope × signed offset); everything is 64-bit, no rounding.
 *
 * Stored (all keys optional except hz, written only when used, so older builds read the file and the parent exactly as before; they
 * ignore the list): state.offsetAlignments = [{ id 'oa<n>', name, parent: alignment id, hz: [{ sta, off, tr?, widen? }],
 *   vt?: [{ sta, slope } | { sta, z, L? }], from?, to?, start?, on? }]
 *   hz   the plan: at parent station `sta` the line is `off` from the parent, measured at right angles to the parent (right +).
 *        `tr` is how the offset changes FROM THE PREVIOUS ENTRY TO this one: 'taper' (default: the offset changes in step with the
 *        station, so a constant offset runs concentric round a curved parent), 'curve' (an S curve, 3u² − 2u³, level at both ends)
 *        or 'straight' (a straight line in plan between the two offset points). `widen` > 0 makes the entry a widening: the offset
 *        stays at the previous entry's value up to `sta`, then changes to `off` over `widen` of station (by `tr`). Before the first
 *        and after the last entry the offset is held.
 *   vt   the profile, its own vertices, not the plan's. { sta, slope } a cross slope (rise / run toward the right), linear in
 *        station between entries and held past the ends; { sta, z, L? } an elevation (absolute) with an optional parabolic vertical
 *        curve length L: two or more of these make a profile of their own that governs between its first and last station (it wins
 *        over a slope there). No entry at all: the line follows the parent's profile (slope 0).
 *   from / to the parent stations the line covers (default the whole parent); start: its own first station.
 *
 * What it is exact for: a straight or circular-arc parent with any offset table gives the point (parent point + off × the parent's
 * right-hand normal) and the length by integrating √((1 + κ·off)² + off′²) (κ = the parent's curvature) with 8-point Gauss–Legendre
 * on pieces that are smooth, so a constant offset round an arc is the concentric arc: radius r ± off and length (r ± off)·Δ, to ~1e-12.
 * A spiral parent is the same integral with the spiral's own curvature (clothoid and the other transitions exact in form, the cubic
 * parabola's by differencing).
 *
 *   cleanOffsetAlignment(o) → record | null        (untrusted: the project file)
 *   buildOffsetAlignment(rec, parentAl, parentProf) → OffsetAlignment { ok, errors, id, name, parent, start, end, length, S0, S1,
 *       offsetAt(psta), atParentStation(psta), pointAt(sta), elevationAt(sta), elevationAtParent(psta), slopeAtParent(psta),
 *       stationOfParent(psta), parentStationOf(sta), stationOffsetAt(x, y), polyline(maxSeg, maxTurn), toAlignment(), profileSamples(step),
 *       toProfile(), keyStations(), facts() }
 *   state functions (call inside project.change): offsetsOf, findOffset, addOffset, removeOffset, removeOffsetsOf, setHz, setVt,
 *       renameOffset, setOffsetRange, setOffsetOn, setOffsetParent, quickHz
 *   installOffsetAlignments(Project) adds p.offsetAlignments() → [{ rec, oa }], p.offsetAlignment(rec), p.offsetDeps()
 */

import { styleKeys } from './element-styles.js';
import { t } from './i18n.js';
import { Alignment, transitionShape } from './alignment.js';
import { buildProfile } from './profile.js';
import { cleanLimits, cleanTie } from './line-limits.js';   // s-3311: limits and a table kept by a rule (intersection-corridor.js writes from / to / hz from them)

export const MAX_OA = 400;
export const MAX_ROWS = 2000;
export const TRANSITIONS = ['taper', 'curve', 'straight'];
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

// 8-point Gauss–Legendre on [-1, 1]
const GX = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498, 0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const GW = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620, 0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
function gauss(f, a, b, panels = 8) {
  let s = 0;
  const h = (b - a) / panels;
  for (let p = 0; p < panels; p++) { const m = a + h * (p + 0.5); for (let k = 0; k < 8; k++) s += GW[k] * f(m + (h / 2) * GX[k]); }
  return (s * h) / 2;
}

// ------------------------------------------------------------------ untrusted input
export function cleanHz(list) {
  const out = [];
  for (const q of Array.isArray(list) ? list.slice(0, MAX_ROWS) : []) {
    if (!q || typeof q !== 'object' || !fin(q.sta) || !fin(q.off) || Math.abs(q.sta) > 1e9 || Math.abs(q.off) > 1e6) continue;
    const e = { sta: q.sta, off: q.off };
    if (q.tr === 'curve' || q.tr === 'straight') e.tr = q.tr;
    if (fin(q.widen) && q.widen > 0 && q.widen <= 1e6) e.widen = q.widen;
    out.push(e);
  }
  return out.sort((a, b) => a.sta - b.sta);
}
export function cleanVt(list) {
  const out = [];
  for (const q of Array.isArray(list) ? list.slice(0, MAX_ROWS) : []) {
    if (!q || typeof q !== 'object' || !fin(q.sta) || Math.abs(q.sta) > 1e9) continue;
    if (fin(q.slope) && Math.abs(q.slope) <= 5) out.push({ sta: q.sta, slope: q.slope });
    else if (fin(q.z) && Math.abs(q.z) <= 1e7) out.push({ sta: q.sta, z: q.z, ...(fin(q.L) && q.L > 0 && q.L <= 1e7 ? { L: q.L } : {}) });
  }
  return out.sort((a, b) => a.sta - b.sta);
}
export function cleanOffsetAlignment(o) {
  if (!o || typeof o !== 'object' || !/^[a-z]+\d{1,16}$/.test(String(o.parent))) return null;
  const hz = cleanHz(o.hz);
  if (!hz.length) return null;
  const out = { id: /^oa\d{1,16}$/.test(String(o.id)) ? String(o.id) : null, name: clean(o.name, 120) || t('oa.name.default'), parent: String(o.parent), hz };
  const vt = cleanVt(o.vt);
  if (vt.length) out.vt = vt;
  for (const k of ['from', 'to', 'start']) if (fin(o[k]) && Math.abs(o[k]) <= 1e9) out[k] = o[k];
  if (fin(out.from) && fin(out.to) && out.to <= out.from) delete out.to;
  if (o.on === false) out.on = false;
  const lim = cleanLimits(o.lim), tie = cleanTie(o.tie);
  if (lim) out.lim = lim;
  if (tie) out.tie = tie;
  if (o.stn === true) out.stn = true;   // its own stationing is drawn too
  if (fin(o.stroke) && o.stroke >= 0.05 && o.stroke <= 1e5) out.stroke = o.stroke;   // s-3311: the interval its breaklines and templates take
  Object.assign(out, styleKeys(o));
  return out;
}

// ------------------------------------------------------------------ the parent's curvature
/** Signed curvature (1 / length, + = turning left) of the parent's element `e` at station `psta`. */
function kappaEl(al, e, psta) {
  if (!e || e.type === 'line') return 0;
  if (e.type === 'arc') return (e.ccw ? 1 : -1) / e.r;
  const sg = e.ccw ? 1 : -1, s = Math.min(e.len, Math.max(0, psta - e.sta));
  if (e.io === 'cs') return e.k1 + ((e.k2 - e.k1) * s) / e.len;
  if (e.tr === 'cubic') {
    const h = e.len * 1e-4, c = Math.min(e.len - h, Math.max(h, s));
    return (al.pointAt(e.sta + c + h).dir - al.pointAt(e.sta + c - h).dir) / (2 * h);
  }
  const Ls = e.Lp ?? e.Ls, u = e.io === 'in' ? s / Ls : (e.len - s) / Ls;
  return (sg * transitionShape(e.tr).f(Math.min(1, Math.max(0, u)))) / e.r;
}

// ------------------------------------------------------------------ the object
/** The entries as the line uses them: a widening becomes a flat run to its station and then the change. `tr` = how the offset arrives. */
function expand(hz, errors) {
  const E = [];
  hz.forEach((q, i) => {
    if (i > 0 && q.widen > 0) { E.push({ s: q.sta, o: hz[i - 1].off, tr: 'taper' }); E.push({ s: q.sta + q.widen, o: q.off, tr: q.tr || 'taper' }); }
    else E.push({ s: q.sta, o: q.off, tr: i === 0 ? 'taper' : q.tr || 'taper' });
  });
  const out = [];
  for (const e of E) {
    const last = out[out.length - 1];
    if (last && e.s < last.s - 1e-9) { errors.push(t('oa.err.order', { sta: last.s })); continue; }
    if (last && e.s - last.s < 1e-9) {
      if (Math.abs(e.o - last.o) > 1e-12) errors.push(t('oa.err.same', { sta: last.s }));
      continue;
    }
    out.push(e);
  }
  return out;
}

class OffsetAlignment {
  constructor(rec, al, prof) {
    this.rec = rec; this.id = rec.id; this.name = rec.name; this.parent = rec.parent; this.errors = []; this.al = al; this.pp = prof && prof.ok ? prof : null;
    this.pieces = []; this.length = 0; this.S0 = 0; this.S1 = 0; this.start = 0; this.end = 0;
    this.E = []; this.slopes = []; this.zs = []; this.own = null; this._al = null;
    if (!al || !al.ok) { this.errors.push(t('oa.err.parent')); return; }
    const E = this.E = expand(rec.hz, this.errors);
    if (!E.length) { this.errors.push(t('oa.err.none')); return; }
    this.S0 = Math.max(al.start, fin(rec.from) ? rec.from : al.start); this.S1 = Math.min(al.end, fin(rec.to) ? rec.to : al.end);
    if (!(this.S1 - this.S0 > 1e-9)) { this.errors.push(t('oa.err.range')); return; }
    this.slopes = (rec.vt || []).filter((q) => fin(q.slope)); this.zs = (rec.vt || []).filter((q) => fin(q.z));
    if (this.zs.length === 1) this.errors.push(t('oa.err.onez'));
    for (let i = 1; i < this.zs.length; i++) if (this.zs[i].sta - this.zs[i - 1].sta < 1e-6) this.errors.push(t('oa.err.zsame', { sta: this.zs[i].sta }));
    for (let i = 1; i < this.slopes.length; i++) if (this.slopes[i].sta - this.slopes[i - 1].sta < 1e-9) this.errors.push(t('oa.err.slopesame', { sta: this.slopes[i].sta }));
    if (this.zs.length >= 2 && !this.errors.length) {
      this.own = buildProfile(this.zs.map((q) => ({ sta: q.sta, z: q.z, L: q.L || 0 })));
      if (!this.own.ok) { this.errors.push(...this.own.errors); this.own = null; }
    }
    if (this.errors.length) return;
    this._build();
  }
  get ok() { return !this.errors.length && this.pieces.length > 0; }

  // the offset and its slope at a parent station (the entries' own rule)
  _seg(s) {
    const E = this.E;
    if (s <= E[0].s || E.length === 1) return { o0: E[0].o, o1: E[0].o, s0: E[0].s, s1: E[0].s, tr: 'taper', flat: true };
    if (s >= E[E.length - 1].s) return { o0: E[E.length - 1].o, o1: E[E.length - 1].o, s0: E[E.length - 1].s, s1: E[E.length - 1].s, tr: 'taper', flat: true };
    let lo = 0, hi = E.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (E[m].s <= s) lo = m; else hi = m; }
    return { o0: E[lo].o, o1: E[hi].o, s0: E[lo].s, s1: E[hi].s, tr: E[hi].tr, flat: false };
  }
  /** [offset, d offset / d station] */
  _off(s, g = this._seg(s)) {
    if (g.flat || g.o0 === g.o1) return [g.o0, 0];
    const L = g.s1 - g.s0, u = Math.min(1, Math.max(0, (s - g.s0) / L)), d = g.o1 - g.o0;
    if (g.tr === 'curve') return [g.o0 + d * u * u * (3 - 2 * u), (d * 6 * u * (1 - u)) / L];
    return [g.o0 + d * u, d / L];   // taper (and the straight's own parameter: linear in station)
  }
  /** The signed offset from the parent at parent station `psta` (right +). A 'straight' run is the chord, so this is the chord's distance from the parent there. */
  offsetAt(psta) {
    const g = this._seg(psta);
    if (g.tr === 'straight' && !g.flat) { const q = this._chordAt(g, psta); return this._asOffset(q.x, q.y, psta); }
    return this._off(psta, g)[0];
  }
  _asOffset(x, y, psta) { const p = this.al.pointAt(psta); return (x - p.x) * Math.sin(p.dir) - (y - p.y) * Math.cos(p.dir); }
  _chordAt(g, psta) {
    const k = g._k || (g._k = (() => {
      const a = this.al.pointAt(g.s0), b = this.al.pointAt(g.s1);
      const q0 = { x: a.x + g.o0 * Math.sin(a.dir), y: a.y - g.o0 * Math.cos(a.dir) }, q1 = { x: b.x + g.o1 * Math.sin(b.dir), y: b.y - g.o1 * Math.cos(b.dir) };
      return { q0, q1, len: Math.hypot(q1.x - q0.x, q1.y - q0.y), dir: Math.atan2(q1.y - q0.y, q1.x - q0.x) };
    })());
    const u = (psta - g.s0) / (g.s1 - g.s0);
    return { x: k.q0.x + (k.q1.x - k.q0.x) * u, y: k.q0.y + (k.q1.y - k.q0.y) * u, dir: k.dir, speed: k.len / (g.s1 - g.s0) };
  }

  _build() {
    const al = this.al, E = this.E, S0 = this.S0, S1 = this.S1;
    // parent element boundaries inside the range
    const cuts = [];
    for (const e of al.elements) { const b = e.sta + e.len; if (b > S0 + 1e-9 && b < S1 - 1e-9) cuts.push(b); }
    // segment ranges: before the first entry, between entries, after the last
    const segs = [];
    segs.push({ a: -Infinity, b: E[0].s, g: { o0: E[0].o, o1: E[0].o, s0: E[0].s, s1: E[0].s, tr: 'taper', flat: true } });
    for (let i = 0; i + 1 < E.length; i++) segs.push({ a: E[i].s, b: E[i + 1].s, g: { o0: E[i].o, o1: E[i + 1].o, s0: E[i].s, s1: E[i + 1].s, tr: E[i + 1].tr, flat: false } });
    const L = E[E.length - 1];
    segs.push({ a: L.s, b: Infinity, g: { o0: L.o, o1: L.o, s0: L.s, s1: L.s, tr: 'taper', flat: true } });
    const pieces = [];
    for (const sg of segs) {
      const a = Math.max(sg.a, S0), b = Math.min(sg.b, S1);
      if (!(b - a > 1e-9)) continue;
      if (sg.g.tr === 'straight' && !sg.g.flat) { pieces.push({ a, b, kind: 'chord', g: sg.g }); continue; }
      const br = [a, ...cuts.filter((c) => c > a + 1e-9 && c < b - 1e-9), b];
      for (let i = 0; i + 1 < br.length; i++) pieces.push({ a: br[i], b: br[i + 1], kind: 'off', g: sg.g, el: al.elementAt((br[i] + br[i + 1]) / 2) });
    }
    let cum = 0, minF = Infinity, minAt = 0;
    for (const p of pieces) {
      p.cum0 = cum;
      if (p.kind === 'chord') { p.speed = this._chordAt(p.g, (p.a + p.b) / 2).speed; p.len = p.speed * (p.b - p.a); }
      else {
        const k0 = kappaEl(al, p.el, (p.a + p.b) / 2), oa0 = this._off((p.a + p.b) / 2, p.g)[1];
        p.constSpeed = p.el.type === 'line' || p.el.type === 'arc' ? (p.g.flat || p.g.o0 === p.g.o1 || (k0 === 0 && p.g.tr !== 'curve')) : false;   // constant speed: a flat offset, or a linear one on a straight
        if (p.constSpeed) p.speed = Math.hypot(1 + k0 * this._off((p.a + p.b) / 2, p.g)[0], oa0);
        p.len = p.constSpeed ? p.speed * (p.b - p.a) : gauss((x) => this._speed(p, x), p.a, p.b, 8);
        for (let k = 0; k <= 16; k++) {   // an offset past the centre of a curve turns the line inside out
          const x = p.a + ((p.b - p.a) * k) / 16, f = 1 + kappaEl(al, p.el, x) * this._off(x, p.g)[0];
          if (f < minF) { minF = f; minAt = x; }
        }
      }
      cum += p.len;
    }
    if (minF <= 1e-9) { this.errors.push(t('oa.err.inside', { sta: Number(minAt.toFixed(3)) })); return; }
    this.pieces = pieces; this.length = cum;
    this.start = fin(this.rec.start) ? this.rec.start : S0; this.end = this.start + cum;
  }
  _speed(p, x) { const [o, d] = this._off(x, p.g); return Math.hypot(1 + kappaEl(this.al, p.el, x) * o, d); }
  _pieceAt(psta) {
    const P = this.pieces;
    if (psta <= P[0].a) return P[0];
    for (let i = 0; i < P.length; i++) if (psta <= P[i].b + 1e-12) return P[i];
    return P[P.length - 1];
  }

  /** Own station of parent station `psta` (clamped to the range). */
  stationOfParent(psta) {
    if (!this.ok) return null;
    const x = Math.min(this.S1, Math.max(this.S0, psta)), p = this._pieceAt(x);
    return this.start + p.cum0 + (p.speed !== undefined && (p.constSpeed || p.kind === 'chord') ? p.speed * (x - p.a) : gauss((q) => this._speed(p, q), p.a, x, 8));
  }
  /** The parent station that is at own station `sta` (solved to 1e-13 of the length). */
  parentStationOf(sta) {
    if (!this.ok) return null;
    const d = Math.min(this.length, Math.max(0, sta - this.start));
    let p = this.pieces[this.pieces.length - 1];
    for (const q of this.pieces) if (d <= q.cum0 + q.len + 1e-12) { p = q; break; }
    const want = d - p.cum0;
    if (p.constSpeed || p.kind === 'chord') return p.a + want / p.speed;
    let x = p.a + (want / p.len) * (p.b - p.a), lo = p.a, hi = p.b;
    for (let i = 0; i < 60; i++) {
      const f = gauss((q) => this._speed(p, q), p.a, x, 8) - want;
      if (Math.abs(f) < 1e-13 * Math.max(1, p.len)) break;
      if (f > 0) hi = x; else lo = x;
      const nx = x - f / this._speed(p, x);
      x = nx > lo && nx < hi ? nx : (lo + hi) / 2;
    }
    return x;
  }

  _geom(p, psta) {
    if (p.kind === 'chord') { const q = this._chordAt(p.g, psta); return { x: q.x, y: q.y, dir: q.dir, off: this._asOffset(q.x, q.y, psta) }; }
    const [o, d] = this._off(psta, p.g), P = this.al.pointAt(psta), k = kappaEl(this.al, p.el, psta);
    return { x: P.x + o * Math.sin(P.dir), y: P.y - o * Math.cos(P.dir), dir: P.dir - Math.atan2(d, 1 + k * o), off: o };
  }
  /** At parent station `psta` (the stations of the tables): the point, direction, own station, offset from the parent, elevation and cross slope. */
  atParentStation(psta) {
    if (!this.ok) return null;
    const x = Math.min(this.S1, Math.max(this.S0, psta)), g = this._geom(this._pieceAt(x), x);
    return { x: g.x, y: g.y, dir: g.dir, sta: this.stationOfParent(x), psta: x, off: g.off, z: this.elevationAtParent(x), slope: this.slopeAtParent(x), outside: psta < this.S0 - 1e-9 || psta > this.S1 + 1e-9 };
  }
  /** At own station `sta`: { x, y, dir, psta, off (from the parent), z }. */
  pointAt(sta) {
    if (!this.ok) return null;
    const ps = this.parentStationOf(sta), g = this._geom(this._pieceAt(ps), ps);
    return { x: g.x, y: g.y, dir: g.dir, psta: ps, off: g.off, z: this.elevationAtParent(ps) };
  }

  // ---- profile
  slopeAtParent(psta) {
    if (this.zs.length >= 2 && this.own && psta >= this.zs[0].sta - 1e-9 && psta <= this.zs[this.zs.length - 1].sta + 1e-9) {
      const z = this.own.elevationAt(psta), pz = this.pp ? this.pp.elevationAt(psta) : null, o = this.offsetAt(psta);
      return z === null || pz === null || Math.abs(o) < 1e-12 ? null : (z - pz) / o;
    }
    const S = this.slopes;
    if (!S.length) return 0;
    if (psta <= S[0].sta) return S[0].slope;
    if (psta >= S[S.length - 1].sta) return S[S.length - 1].slope;
    let i = 0;
    while (S[i + 1].sta < psta) i++;
    const a = S[i], b = S[i + 1];
    return a.slope + ((b.slope - a.slope) * (psta - a.sta)) / (b.sta - a.sta);
  }
  /** Elevation at a parent station: its own profile where the elevation entries cover it, else the parent's profile + slope × offset. */
  elevationAtParent(psta) {
    if (!this.ok) return null;
    if (this.zs.length >= 2 && this.own && psta >= this.zs[0].sta - 1e-9 && psta <= this.zs[this.zs.length - 1].sta + 1e-9) return this.own.elevationAt(psta);
    const pz = this.pp ? this.pp.elevationAt(psta) : null;
    if (pz === null || pz === undefined) return null;
    const s = this.slopeAtParent(psta);
    return s === null ? null : pz + s * this.offsetAt(psta);
  }
  elevationAt(sta) { const ps = this.ok ? this.parentStationOf(sta) : null; return ps === null ? null : this.elevationAtParent(ps); }

  // ---- plan
  /** [{ x, y, sta }] with arcs as chords no longer than maxSeg and no more turn than maxTurn (radians) apiece. */
  polyline(maxSeg = Infinity, maxTurn = Math.PI / 360) {
    if (!this.ok) return [];
    const out = [];
    for (const p of this.pieces) {
      const a = this._geom(p, p.a), b = this._geom(p, p.b);
      if (!out.length) out.push({ x: a.x, y: a.y, sta: this.start + p.cum0 });
      let n = 1;
      if (p.kind !== 'chord') {
        const m = this._geom(p, (p.a + p.b) / 2), turn = Math.abs(angDiff(m.dir, a.dir)) + Math.abs(angDiff(b.dir, m.dir));
        n = Math.max(1, Math.ceil(turn / maxTurn), Number.isFinite(maxSeg) ? Math.ceil(p.len / maxSeg) : 1);
      } else if (Number.isFinite(maxSeg)) n = Math.max(1, Math.ceil(p.len / maxSeg));
      for (let k = 1; k <= n; k++) {
        const x = p.a + ((p.b - p.a) * k) / n, g = k === n ? b : this._geom(p, x);
        out.push({ x: g.x, y: g.y, sta: this.start + p.cum0 + (k === n ? p.len : (p.constSpeed || p.kind === 'chord' ? p.speed * (x - p.a) : gauss((q) => this._speed(p, q), p.a, x, 8))) });
      }
    }
    return out;
  }
  /**
   * An Alignment (alignment.js) of the same line for everything that draws or samples an alignment: a constant offset round a line or
   * arc parent is the exact line or concentric arc; everything else is chords of no more than 1/2880 radian of turn (a chord's sag
   * is under 2e-5 of the radius), each as long as the exact length of its piece so the stations stay the exact ones.
   */
  toAlignment() {
    if (this._al) return this._al;
    if (!this.ok) return (this._al = new Alignment([], this.start, this.errors.length ? this.errors : [t('oa.err.parent')]));
    const els = [];
    for (const p of this.pieces) {
      const sta = this.start + p.cum0;
      if (p.kind === 'off' && p.g.o0 === p.g.o1 && (p.el.type === 'line' || p.el.type === 'arc')) {
        const a = this._geom(p, p.a), b = this._geom(p, p.b);
        if (p.el.type === 'line') { els.push({ type: 'line', p0: { x: a.x, y: a.y }, p1: { x: b.x, y: b.y }, dir: a.dir, sta, len: p.len }); continue; }
        const e = p.el, o = p.g.o0, r = e.ccw ? e.r + o : e.r - o, c = e.c, a0 = Math.atan2(a.y - c.y, a.x - c.x), delta = p.len / r;
        els.push({ type: 'arc', p0: { x: a.x, y: a.y }, p1: { x: b.x, y: b.y }, c, r, ccw: e.ccw, delta, a0, sta, len: p.len, pi: { x: a.x, y: a.y }, piIndex: e.piIndex, T: r * Math.tan(delta / 2), E: r * (1 / Math.cos(delta / 2) - 1), M: r * (1 - Math.cos(delta / 2)), chord: 2 * r * Math.sin(delta / 2), dirIn: a.dir, dirOut: b.dir });
        continue;
      }
      const a = this._geom(p, p.a), b = this._geom(p, p.b);
      if (p.kind === 'chord' || (p.el?.type === 'line' && p.g.tr !== 'curve')) { els.push({ type: 'line', p0: { x: a.x, y: a.y }, p1: { x: b.x, y: b.y }, dir: Math.atan2(b.y - a.y, b.x - a.x), sta, len: p.len }); continue; }
      const m = this._geom(p, (p.a + p.b) / 2), turn = Math.abs(angDiff(m.dir, a.dir)) + Math.abs(angDiff(b.dir, m.dir)), n = Math.max(1, Math.ceil(turn / (Math.PI / 2880)));
      let q = a, cs = sta;
      for (let k = 1; k <= n; k++) {
        const x = p.a + ((p.b - p.a) * k) / n, g = k === n ? b : this._geom(p, x), end = k === n ? sta + p.len : sta + (p.constSpeed ? p.speed * (x - p.a) : gauss((z) => this._speed(p, z), p.a, x, 8));
        els.push({ type: 'line', p0: { x: q.x, y: q.y }, p1: { x: g.x, y: g.y }, dir: Math.atan2(g.y - q.y, g.x - q.x), sta: cs, len: end - cs }); q = g; cs = end;
      }
    }
    const al = new Alignment(els, this.start, [], []);
    al.curves = []; al.offset = true;
    return (this._al = al);
  }
  /** The nearest place on the offset line to (x, y). */
  stationOffsetAt(x, y) {
    if (!this.ok) return null;
    const r = this.toAlignment().stationOffset(x, y);
    if (!r) return null;
    // refine on the exact line: the point where (P(s) − q) · tangent(s) = 0 near the polyline's answer
    const h = Math.max(this.length * 1e-3, 1e-6), f = (s) => { const g = this.pointAt(s); return (g.x - x) * Math.cos(g.dir) + (g.y - y) * Math.sin(g.dir); };
    let lo = Math.max(this.start, r.sta - h), hi = Math.min(this.end, r.sta + h), s = r.sta;
    if (f(lo) < 0 && f(hi) > 0) { for (let i = 0; i < 80; i++) { s = (lo + hi) / 2; if (f(s) < 0) lo = s; else hi = s; } s = (lo + hi) / 2; }
    const g = this.pointAt(s), parentOff = this._asOffset(x, y, g.psta);
    const off = (x - g.x) * Math.sin(g.dir) - (y - g.y) * Math.cos(g.dir);
    const along = (x - g.x) * Math.cos(g.dir) + (y - g.y) * Math.sin(g.dir);
    return { sta: s, psta: g.psta, off, parentOff, x: g.x, y: g.y, dir: g.dir, z: g.z, dist: Math.hypot(x - g.x, y - g.y), outside: (s <= this.start + 1e-9 && along < -1e-9) || (s >= this.end - 1e-9 && along > 1e-9) };
  }
  /** The stations the tables name (parent stations), with the parent's own range ends. */
  keyStations() {
    if (!this.ok) return [];
    const s = new Set([this.S0, this.S1]);
    for (const q of this.E) if (q.s > this.S0 && q.s < this.S1) s.add(q.s);
    for (const q of this.rec.vt || []) if (q.sta > this.S0 && q.sta < this.S1) s.add(q.sta);
    return [...s].sort((a, b) => a - b).map((psta) => ({ psta, sta: this.stationOfParent(psta) }));
  }
  /** Stations to draw a profile at: every key station, every `step` of parent station, and along each own vertical curve. */
  profileSamples(step = 0) {
    if (!this.ok) return [];
    const st = step > 0 ? step : Math.max((this.S1 - this.S0) / 200, 1e-3), s = new Set(this.keyStations().map((q) => q.psta));
    for (let x = this.S0; x < this.S1; x += st) s.add(Number(x.toFixed(9)));
    if (this.own) for (const c of this.own.curves) for (let k = 0; k <= 16; k++) { const x = c.bvc + (c.L * k) / 16; if (x > this.S0 && x < this.S1) s.add(x); }
    return [...s].sort((a, b) => a - b).map((psta) => ({ psta, sta: this.stationOfParent(psta), z: this.elevationAtParent(psta) }));
  }
  /** A Profile (profile.js) of the samples with a z, as grade breaks: for the profile view and for sampling. Null when the parent has no profile. */
  toProfile() {
    if (this._prof !== undefined) return this._prof;
    const pts = this.profileSamples().filter((q) => q.z !== null).map((q) => ({ sta: q.sta, z: q.z, L: 0 })).filter((q, i, a) => !i || q.sta - a[i - 1].sta > 1e-6);   // s-3311: a limit that is not a round number can fall a hair beside a sample
    return (this._prof = pts.length >= 2 ? buildProfile(pts) : null);
  }
  facts() {
    if (!this.ok) return null;
    const offs = this.keyStations().map((q) => this.offsetAt(q.psta));
    return { length: this.length, start: this.start, end: this.end, S0: this.S0, S1: this.S1, minOff: Math.min(...offs), maxOff: Math.max(...offs), parentLength: this.S1 - this.S0, hasProfile: this.elevationAtParent((this.S0 + this.S1) / 2) !== null };
  }
}
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function buildOffsetAlignment(rec, parentAl, parentProf) { return new OffsetAlignment(rec, parentAl, parentProf); }

// ------------------------------------------------------------------ the state (inside project.change)
export const offsetsOf = (s, parentId) => (s.offsetAlignments || []).filter((o) => o.parent === parentId);
export const findOffset = (s, id) => (s.offsetAlignments || []).find((o) => o.id === id) || null;
/** The first table row of a constant offset: `distance` to the `side` ('L' or 'R') of the parent at its start. */
export const quickHz = (side, distance, sta) => [{ sta, off: (side === 'L' ? -1 : 1) * Math.abs(distance) }];
/** Add an offset alignment. opts { name, side 'L'|'R', distance, sta (the first row's station), hz, vt, from, to }. Returns its id, or null (no such parent). */
export function addOffset(s, parentId, nextId, opts = {}) {
  if (!(s.alignments || []).some((a) => a.id === parentId) || (s.offsetAlignments || []).length >= MAX_OA) return null;
  const hz = opts.hz ? cleanHz(opts.hz) : quickHz(opts.side || 'R', fin(opts.distance) ? opts.distance : 0, fin(opts.sta) ? opts.sta : 0);
  const rec = { id: 'oa' + String(nextId('oa')).replace(/^\D+/, ''), name: clean(opts.name, 120) || t('oa.name.default'), parent: parentId, hz };
  const vt = cleanVt(opts.vt);
  if (vt.length) rec.vt = vt;
  for (const k of ['from', 'to']) if (fin(opts[k])) rec[k] = opts[k];
  (s.offsetAlignments ||= []).push(rec);
  return rec.id;
}
export function removeOffset(s, id) {
  const n = (s.offsetAlignments || []).length;
  s.offsetAlignments = (s.offsetAlignments || []).filter((o) => o.id !== id);
  if (!s.offsetAlignments.length) delete s.offsetAlignments;
  return n > (s.offsetAlignments || []).length;
}
/** Remove every offset alignment of a parent (the parent is being deleted). Returns how many went. */
export function removeOffsetsOf(s, parentId) {
  const n = offsetsOf(s, parentId).length;
  if (n) { s.offsetAlignments = s.offsetAlignments.filter((o) => o.parent !== parentId); if (!s.offsetAlignments.length) delete s.offsetAlignments; }
  return n;
}
export function setHz(s, id, hz) { const o = findOffset(s, id), c = cleanHz(hz); if (!o || !c.length) return false; o.hz = c; return true; }
export function setVt(s, id, vt) { const o = findOffset(s, id); if (!o) return false; const c = cleanVt(vt); if (c.length) o.vt = c; else delete o.vt; return true; }
export function renameOffset(s, id, name) { const o = findOffset(s, id), n = clean(name, 120); if (!o || !n) return false; o.name = n; return true; }
export function setOffsetOn(s, id, on) { const o = findOffset(s, id); if (!o) return false; if (on) delete o.on; else o.on = false; return true; }
/** from / to: a number sets it, null clears it; `start` the same (the own first station). */
export function setOffsetRange(s, id, { from, to, start } = {}) {
  const o = findOffset(s, id);
  if (!o) return false;
  for (const [k, v] of Object.entries({ from, to, start })) { if (v === undefined) continue; if (v === null) delete o[k]; else if (fin(v)) o[k] = v; }
  if (fin(o.from) && fin(o.to) && o.to <= o.from) delete o.to;
  return true;
}
export function setOffsetParent(s, id, parentId) { const o = findOffset(s, id); if (!o || !(s.alignments || []).some((a) => a.id === parentId)) return false; o.parent = parentId; return true; }

// ------------------------------------------------------------------ the project
export function installOffsetAlignments(Project) {
  /** The built object of one record: memoised on the record and what it depends on of the parent (so it follows the parent). */
  Project.prototype.offsetAlignment = function (rec) {
    const par = (this.state.alignments || []).find((a) => a.id === rec.parent) || null;
    return this.memo('oa:' + rec.id, JSON.stringify([rec, par ? [par.pis, par.start, par.pvis] : null]), () => {
      const al = par ? this.alignment(par) : null;
      return buildOffsetAlignment(rec, al, par ? this.designProfile(par) : null);
    });
  };
  /** Every offset alignment: [{ rec, oa, parent: alignment record | null }]. */
  Project.prototype.offsetAlignments = function () {
    return (this.state.offsetAlignments || []).map((rec) => ({ rec, oa: this.offsetAlignment(rec), parent: (this.state.alignments || []).find((a) => a.id === rec.parent) || null }));
  };
  Project.prototype.offsetDeps = function () { return JSON.stringify(this.state.offsetAlignments || []); };
}
