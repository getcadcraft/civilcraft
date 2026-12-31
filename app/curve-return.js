/* SPDX-License-Identifier: Apache-2.0 */
/**
 * curve-return.js — a curve return: an alignment of one, two or three arcs that rounds the corner between two lines (0.17, s-3311).
 * No DOM; the Node test drives it (bin/test-civilcraft-intersection-corridor.mjs).
 *
 *   state.curveReturns = [{ id 'rt<n>', name, a, sa, b, sb, near?: {x,y}, kind: 1|2|3, r: [..], o: [..], start?, vt?: [{ sta, z, L? }], on?, stn? (stationing drawn), stroke? (stroking interval), es? }]
 *   a, b     the two lines (offset alignment or alignment ids). The curve runs from `a` to `b`.
 *   sa, sb   the side of each line ('L' | 'R' of its own direction) the curve's centers are on: together they name the corner.
 *   near     which crossing, when the two lines cross more than once.
 *   kind 1   r[0], tangent to both lines.
 *   kind 2   r[0] tangent to `a`, then the smaller r[1] tangent to `b`. o[0] = how far r[1]'s own tangent line lies in from `a`.
 *   kind 3   r[0] tangent to `a`, the smaller middle r[1], r[2] tangent to `b`; o[0], o[1] = the middle arc's shift in from `a` and from `b`.
 *   A line that is not a corner has `kind: 0` and `pis` [{ x, y, r? }] in place of a, b and r: a path of straights and arcs at places of its own (the
 *   curb line of a roundabout or a cul-de-sac, a ramp). `vt` is then its whole profile, first and last station too; without it there are no elevations.
 *
 * Geometry. The middle arc (radius R, shifted in by o) has its center where the parallels at R + o of the two lines meet (Newton on the lines'
 * own stations, so a line may be curved). A flat arc of radius F tangent to a line has its center on that line's parallel at F, a distance
 * F − R from the middle center (two circles that touch inside); on a straight line it starts √((F−R)² − (F−R−o)²) before the middle center's foot.
 *
 * Profile. The ends take the elevation of the two lines, always, so the pavement closes. Between them, with no `vt`, the profile leaves `a` and
 * meets `b` at their own grades: one PVI with the longest curve that fits where the two grades meet inside, else a reverse pair. With `vt` the
 * entered PVIs (stations along the curve) are used instead; entries outside the curve's present length are left out and reported.
 *
 *   cleanCurveReturn(o) → record | null
 *   parallelMeet(A, da, B, db, s, t) → { s, t, x, y } | null    where the parallels of two legs meet (da, db to the right +)
 *   crossings(A, B, ext) → [{ s, t, x, y }]                     where two legs cross; each leg may be run on by `ext` past its ends
 *   legOf(ref) → leg { at(s), z(s), start, end, name }          runs straight on past its ends
 *   buildCurveReturn(rec, legA, legB) → { ok, errors, notes, al (Alignment), profile, length, start, end, z(sta), arcs, side, facts }
 *   ok false with an `al`: the curve itself is there and only its profile is wrong (the points of `vt` do not fit)
 *   withProfilePoint(vt, c) → vt    one more point, in the longest stretch of the built curve `c` that has none
 *   side: the side of the curve ('L' | 'R') its centers are on, which is the side away from the pavement
 */
import { styleKeys } from './element-styles.js';
import { t } from './i18n.js';
import { Alignment, buildAlignment } from './alignment.js';
import { buildProfile } from './profile.js';

export const MAX_RETURNS = 400;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const lineId = (v) => (/^[a-z]+\d{1,16}$/.test(String(v)) ? String(v) : null);
const TAU = Math.PI * 2;

const strokeKey = (o) => (fin(o.stroke) && o.stroke >= 0.05 && o.stroke <= 1e5 ? { stroke: o.stroke } : {});
const nameOf = (o) => String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || t('cret.name.default');
function cleanPath(o) {
  const at = (q) => q && fin(q.x) && fin(q.y) && Math.abs(q.x) < 1e9 && Math.abs(q.y) < 1e9;
  const pis = o.pis.slice(0, 2000).filter(at).map((q) => ({ x: q.x, y: q.y, ...(fin(q.r) && q.r > 0 && q.r < 1e6 ? { r: q.r } : {}) }));
  if (pis.length < 2) return null;
  const vt = (Array.isArray(o.vt) ? o.vt : []).slice(0, 5000).filter((q) => q && fin(q.sta) && fin(q.z) && Math.abs(q.z) < 1e7).map((q) => ({ sta: q.sta, z: q.z })).sort((x, y) => x.sta - y.sta);
  return { id: /^rt\d{1,16}$/.test(String(o.id)) ? String(o.id) : null, name: nameOf(o), kind: 0, r: [], pis, ...(vt.length > 1 ? { vt } : {}), ...(o.on === false ? { on: false } : {}), ...(o.stn === true ? { stn: true } : {}), ...strokeKey(o), ...styleKeys(o) };
}
function buildPath(rec, fail) {
  const al = buildAlignment({ pis: rec.pis, start: 0 }), els = al.elements;
  if (al.errors?.length || !els.length) return fail(al.errors?.[0] || t('cret.err.line'));
  al.offset = true;
  const profile = rec.vt ? buildProfile(rec.vt) : null, start = al.start, end = al.end;
  if (profile && !profile.ok) return fail(profile.errors[0]);
  const lo = rec.vt?.[0].sta, hi = rec.vt?.[rec.vt.length - 1].sta, z = (s) => (profile ? profile.elevationAt(Math.min(hi, Math.max(lo, s))) : null), p = al.pointAt(start), q = al.pointAt(end), arcs = els.filter((e) => e.type === 'arc');
  return { ok: true, errors: [], notes: profile ? [] : [t('cret.note.path.noz')], al, profile, pvis: rec.vt || [], auto: false, length: al.length, start, end, z, arcs: arcs.map((e) => ({ r: e.r, len: e.len, delta: e.delta, c: e.c })), side: 'L',
    ends: { a: { x: p.x, y: p.y, sta: start, z: z(start) }, b: { x: q.x, y: q.y, sta: end, z: z(end) } }, corner: null, facts: { length: al.length, turn: arcs.reduce((s, e) => s + e.delta, 0) } };
}

export function cleanCurveReturn(o) {
  if (!o || typeof o !== 'object') return null;
  if (Array.isArray(o.pis)) return cleanPath(o);
  const a = lineId(o.a), b = lineId(o.b);
  if (!a || !b || a === b || /^(rt|f)\d/.test(a) || /^(rt|f)\d/.test(b)) return null;
  const kind = o.kind === 2 || o.kind === 3 ? o.kind : 1;
  const r = (Array.isArray(o.r) ? o.r : []).slice(0, kind).map((v) => (fin(v) && v > 0 && v < 1e6 ? v : null));
  if (r.length < kind || r.includes(null)) return null;
  const off = kind === 1 ? [] : (Array.isArray(o.o) ? o.o : []).slice(0, kind - 1).map((v) => (fin(v) && v > 0 && v < 1e5 ? v : null));
  if (off.length < kind - 1 || off.includes(null)) return null;
  const vt = (Array.isArray(o.vt) ? o.vt : []).slice(0, 200).filter((q) => q && fin(q.sta) && fin(q.z) && Math.abs(q.z) < 1e7).map((q) => ({ sta: q.sta, z: q.z, ...(fin(q.L) && q.L > 0 && q.L < 1e6 ? { L: q.L } : {}) })).sort((x, y) => x.sta - y.sta);
  return {
    id: /^rt\d{1,16}$/.test(String(o.id)) ? String(o.id) : null,
    name: nameOf(o),
    a, sa: o.sa === 'L' ? 'L' : 'R', b, sb: o.sb === 'L' ? 'L' : 'R', kind, r, ...(off.length ? { o: off } : {}),
    ...(o.near && fin(o.near.x) && fin(o.near.y) ? { near: { x: o.near.x, y: o.near.y } } : {}),
    ...(fin(o.start) && Math.abs(o.start) < 1e9 ? { start: o.start } : {}), ...(vt.length ? { vt } : {}), ...(o.on === false ? { on: false } : {}), ...(o.stn === true ? { stn: true } : {}), ...strokeKey(o),
    ...styleKeys(o),
  };
}

/** A line reference { al, z, start, end, name } as a leg that runs straight on past its ends (elevations too, at the end's grade). */
export function legOf(ref) {
  const { al } = ref, s0 = ref.start, s1 = ref.end, h = Math.min(0.01, (s1 - s0) / 4);
  const at = (s) => {
    const c = Math.min(s1, Math.max(s0, s)), p = al.pointAt(c), d = s - c;
    return { x: p.x + Math.cos(p.dir) * d, y: p.y + Math.sin(p.dir) * d, dir: p.dir };
  };
  const zIn = (s) => { const v = ref.z(Math.min(s1, Math.max(s0, s))); return fin(v) ? v : null; };
  const grade = (s) => { const c = Math.min(s1, Math.max(s0, s)), u = Math.max(s0, c - h), v = Math.min(s1, c + h), zu = zIn(u), zv = zIn(v); return zu === null || zv === null ? null : (zv - zu) / (v - u); };
  const z = (s) => { const c = Math.min(s1, Math.max(s0, s)), v = zIn(c); if (v === null || c === s) return v; const g = grade(c); return g === null ? v : v + g * (s - c); };
  return { at, z, grade, start: s0, end: s1, name: ref.name, al };
}

const par = (L, s, d) => { const p = L.at(s); return { x: p.x + d * Math.sin(p.dir), y: p.y - d * Math.cos(p.dir) }; };
export function parallelMeet(A, da, B, db, s, t0) {
  const H = 0.01, gap = (u, v) => { const P = par(A, u, da), Q = par(B, v, db); return Math.hypot(P.x - Q.x, P.y - Q.y); };
  let u = s, v = t0;
  for (let i = 0; i < 120; i++) {
    const P = par(A, u, da), Q = par(B, v, db), fx = P.x - Q.x, fy = P.y - Q.y, f = Math.hypot(fx, fy);
    if (f < 1e-9) break;
    const P1 = par(A, u + H, da), P0 = par(A, u - H, da), Q1 = par(B, v + H, db), Q0 = par(B, v - H, db);
    const ax = (P1.x - P0.x) / (2 * H), ay = (P1.y - P0.y) / (2 * H), bx = -(Q1.x - Q0.x) / (2 * H), by = -(Q1.y - Q0.y) / (2 * H), det = ax * by - ay * bx;
    if (Math.abs(det) < 1e-9) return null;
    let du = -(fx * by - fy * bx) / det, dv = -(ax * fy - ay * fx) / det;
    const m = Math.max(Math.abs(du), Math.abs(dv));
    if (m > 1000) { du *= 1000 / m; dv *= 1000 / m; }
    if (m < 1e-11) break;
    let k = 1;   // a line with a bend (a taper) can throw a full step past the place: shorten it until it gets nearer
    while (k > 1e-4 && gap(u + du * k, v + dv * k) > f) k /= 2;
    u += du * k; v += dv * k;
  }
  const P = par(A, u, da);
  return gap(u, v) < 1e-6 ? { s: u, t: v, x: P.x, y: P.y } : null;
}

const runOf = (L, ext) => {
  const pts = L.al.polyline(Infinity, Math.PI / 90).map((p) => ({ x: p.x, y: p.y, s: p.sta }));
  if (ext > 0) { const a = L.at(L.start - ext), b = L.at(L.end + ext); pts.unshift({ x: a.x, y: a.y, s: L.start - ext }); pts.push({ x: b.x, y: b.y, s: L.end + ext }); }
  return pts;
};
export function crossings(A, B, ext = 0) {
  const P = runOf(A, ext), Q = runOf(B, ext), out = [];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y;
    for (let j = 1; j < Q.length; j++) {
      const c = Q[j - 1], d = Q[j], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14 * Math.max(1, Math.hypot(dx, dy) * Math.hypot(ex, ey))) continue;
      const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den, e = 1e-9;
      if (u < -e || u > 1 + e || v < -e || v > 1 + e) continue;
      const r = parallelMeet(A, 0, B, 0, a.s + (b.s - a.s) * u, c.s + (d.s - c.s) * v);
      if (r && !out.some((q) => Math.hypot(q.x - r.x, q.y - r.y) < 1e-4)) out.push(r);
    }
  }
  return out;
}

/**
 * One more profile point: halfway along the longest stretch without one, on the grade between its two neighbors, so no grade changes. A vertical
 * curve that would reach over it is shortened to end there. Points outside the curve's present length stay as they are.
 */
export function withProfilePoint(vt, c) {
  const list = vt.map((q) => ({ ...q })), P = [{ sta: c.start, z: c.ends.a.z }, ...list.filter((q) => q.sta > c.start + 1e-6 && q.sta < c.end - 1e-6), { sta: c.end, z: c.ends.b.z }];
  let k = 1;
  for (let i = 2; i < P.length; i++) if (P[i].sta - P[i - 1].sta > P[k].sta - P[k - 1].sta + 1e-6) k = i;
  const a = P[k - 1], b = P[k], sta = (a.sta + b.sta) / 2, most = Math.floor((b.sta - a.sta) * 1000) / 1000;
  for (const q of [a, b]) if (q.L > most) { if (most > 0) q.L = most; else delete q.L; }
  return [...list, { sta, z: (a.z + b.z) / 2 }].sort((x, y) => x.sta - y.sta);
}

function arcEl(c, r, p0, p1, ccw, sta) {
  const a0 = Math.atan2(p0.y - c.y, p0.x - c.x), a1 = Math.atan2(p1.y - c.y, p1.x - c.x);
  let delta = ((a1 - a0) * (ccw ? 1 : -1)) % TAU;
  if (delta < 0) delta += TAU;
  const q = ccw ? Math.PI / 2 : -Math.PI / 2;
  return { type: 'arc', p0, p1, c, r, ccw, delta, a0, sta, len: r * delta, pi: { ...p0 }, piIndex: 0, T: r * Math.tan(delta / 2), E: r * (1 / Math.cos(delta / 2) - 1), M: r * (1 - Math.cos(delta / 2)), chord: 2 * r * Math.sin(delta / 2), dirIn: a0 + q, dirOut: a0 + (ccw ? delta : -delta) + q };
}

export function buildCurveReturn(rec, A, B) {
  const errors = [], notes = [], fail = (m) => ({ ok: false, errors: [m], notes, al: null, profile: null, length: 0, start: 0, end: 0, z: () => null, arcs: [], side: 'L', facts: null });
  if (rec.pis) return buildPath(rec, fail);
  if (!A || !B) return fail(t('cret.err.line'));
  const all = crossings(A, B, 500);
  if (!all.length) return fail(t('cret.err.nocross', { a: A.name, b: B.name }));
  const near = rec.near, X = near ? all.reduce((m, q) => (Math.hypot(q.x - near.x, q.y - near.y) < Math.hypot(m.x - near.x, m.y - near.y) ? q : m)) : all[0];
  const ga = rec.sa === 'L' ? -1 : 1, gb = rec.sb === 'L' ? -1 : 1;
  const R = rec.kind === 1 ? rec.r[0] : rec.r[1], oa = rec.kind === 1 ? 0 : rec.o[0], ob = rec.kind === 3 ? rec.o[1] : 0;
  for (const [F, o] of [[rec.kind > 1 ? rec.r[0] : null, oa], [rec.kind === 3 ? rec.r[2] : null, ob]]) {
    if (F === null) continue;
    if (!(F > R)) return fail(t('cret.err.flat'));
    if (!(o < F - R)) return fail(t('cret.err.shift', { max: Number((F - R).toFixed(3)) }));
  }
  const M = parallelMeet(A, ga * (R + oa), B, gb * (R + ob), X.s, X.t);
  if (!M) return fail(t('cret.err.radius', { r: R }));
  const C = { x: M.x, y: M.y };
  /** The flat arc of radius F beside leg L (its centers on side g), starting from the middle center's foot s0, away from the corner sx. */
  const flat = (L, g, F, o, s0, sx) => {
    const D = F - R, away = Math.sign(s0 - sx) || 1, f = (s) => { const q = par(L, s, g * F); return Math.hypot(q.x - C.x, q.y - C.y) - D; };
    let lo = s0, hi = s0 + away * Math.sqrt(Math.max(0, 2 * o * D - o * o)) * 1.05 + away * 1e-6;
    for (let i = 0; i < 40 && f(hi) < 0; i++) hi = s0 + (hi - s0) * 1.5;
    if (f(hi) < 0 || f(lo) > 0) return null;
    for (let i = 0; i < 200 && Math.abs(hi - lo) > 1e-13 * Math.max(1, Math.abs(hi)); i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
    const s = (lo + hi) / 2, c = par(L, s, g * F), w = Math.hypot(C.x - c.x, C.y - c.y);
    return { s, c, r: F, pcc: { x: C.x + ((C.x - c.x) / w) * R, y: C.y + ((C.y - c.y) / w) * R } };
  };
  const fa = rec.kind > 1 ? flat(A, ga, rec.r[0], oa, M.s, X.s) : null, fb = rec.kind === 3 ? flat(B, gb, rec.r[2], ob, M.t, X.t) : null;
  if ((rec.kind > 1 && !fa) || (rec.kind === 3 && !fb)) return fail(t('cret.err.flatfit'));
  const sA = fa ? fa.s : M.s, sB = fb ? fb.s : M.t, xy = (p) => ({ x: p.x, y: p.y }), PA = xy(A.at(sA)), PB = xy(B.at(sB));
  for (const [L, s] of [[A, sA], [B, sB]]) { const over = Math.max(L.start - s, s - L.end); if (over > 1e-6) return fail(t('cret.err.past', { name: L.name, d: Number(over.toFixed(2)) })); }
  const m0 = fa ? fa.pcc : PA, m1 = fb ? fb.pcc : PB;
  const ccw = (m0.x - C.x) * (m1.y - C.y) - (m0.y - C.y) * (m1.x - C.x) > 0;
  // the curve must leave `a` toward the corner: with the flat arcs too long for the corner, the middle arc would run backward
  const toward = Math.sign(X.s - M.s) || 1, da = A.at(sA).dir, tan = Math.atan2(PA.y - (fa ? fa.c : C).y, PA.x - (fa ? fa.c : C).x) + (ccw ? Math.PI / 2 : -Math.PI / 2);
  if (Math.cos(tan - da) * toward < 0) return fail(t('cret.err.flatfit'));
  const start = fin(rec.start) ? rec.start : 0, els = [];
  let sta = start;
  const add = (e) => { els.push(e); sta += e.len; };
  if (fa) add(arcEl(fa.c, fa.r, PA, fa.pcc, ccw, sta));
  add(arcEl(C, R, m0, m1, ccw, sta));
  if (fb) add(arcEl(fb.c, fb.r, fb.pcc, PB, ccw, sta));
  if (els.some((e) => !(e.delta > 1e-9) || e.delta > Math.PI)) return fail(t('cret.err.flatfit'));
  const al = new Alignment(els, start, [], []), len = al.length, end = al.end;
  al.offset = true;
  // the profile: ends from the two lines
  const zA = A.z(sA), zB = B.z(sB);
  let profile = null, pv = null, auto = true;
  if (zA === null || zB === null) notes.push(t('cret.note.noz'));
  else {
    const own = (rec.vt || []).filter((q) => q.sta > start + 1e-6 && q.sta < end - 1e-6), cut = (rec.vt || []).length - own.length;
    if (cut) notes.push(t('cret.note.cut', { n: cut }));
    if (own.length) { auto = false; pv = [{ sta: start, z: zA }, ...own, { sta: end, z: zB }]; }
    else {
      const eB = B.at(sB).dir, last = els[els.length - 1], g0 = (A.grade(sA) ?? 0) * Math.sign(Math.cos(els[0].dirIn - da)), g1 = (B.grade(sB) ?? 0) * Math.sign(Math.cos(last.dirOut - eB));
      const x = Math.abs(g0 - g1) > 1e-12 ? (zB - zA - g1 * len) / (g0 - g1) : NaN;
      if (Math.abs(g0 - g1) <= 1e-12 && Math.abs(zA + g0 * len - zB) < 1e-9) pv = [{ sta: start, z: zA }, { sta: end, z: zB }];
      else if (x > 0.1 * len && x < 0.9 * len) pv = [{ sta: start, z: zA }, { sta: start + x, z: zA + g0 * x, L: 2 * Math.min(x, len - x) * (1 - 1e-9) }, { sta: end, z: zB }];
      else pv = [{ sta: start, z: zA }, { sta: start + len / 4, z: zA + (g0 * len) / 4, L: (len / 2) * (1 - 1e-9) }, { sta: end - len / 4, z: zB - (g1 * len) / 4, L: (len / 2) * (1 - 1e-9) }, { sta: end, z: zB }];
    }
    profile = buildProfile(pv);
    if (!profile.ok) { errors.push(...profile.errors); profile = null; }
  }
  const z = (s) => (profile ? profile.elevationAt(Math.min(end, Math.max(start, s))) : null);
  return { ok: !errors.length, errors, notes, al, profile, pvis: pv || [], auto, length: len, start, end, z, arcs: els.map((e) => ({ r: e.r, len: e.len, delta: e.delta, c: e.c })), side: ccw ? 'L' : 'R',
    ends: { a: { ...PA, sta: sA, z: zA }, b: { ...PB, sta: sB, z: zB } }, corner: { x: X.x, y: X.y }, facts: { length: len, turn: els.reduce((s, e) => s + e.delta, 0) } };
}
