/* SPDX-License-Identifier: Apache-2.0 */
/**
 * alignment-from-line.js — an alignment (alignment.js's own PIs and radii) from a line already drawn, its arcs kept as
 * curves. No DOM; the Node test drives it (tools/civilcraft-test/test-alignment-from-line.mjs).
 *
 *   alignmentFromPath(segments, { tol, tanTol, reverse, closed }) → { pis: [{ x, y, radius? }], notes, curves, error }
 *     segments  the line in order: { type: 'line', a, b } or { type: 'arc', a, b, c, r, sweep }  (sweep in radians,
 *               signed, + = turning left; |sweep| < 2π). Drawing units, 64-bit throughout.
 *     tol       how close the alignment must stay to the line before the place is listed (default 0.01)
 *     tanTol    a joint that turns by no more than this counts as tangent (radians; default 0.1°)
 *     notes     [{ at: {x, y}, kind, moved, angle? }]  places to check; `moved` = the largest distance there between the
 *               line and the alignment. kind: 'kink' (a curve that is not tangent to its neighbor: a corner is kept),
 *               'compound' | 'reverse' (two curves with no straight between), 'end' (the line starts or ends with a
 *               curve), 'split' (a curve of 175° or more, held as several), 'chord' (a curve that could not be held:
 *               its ends and middle as angle points), 'moved' (anything else farther than tol)
 *     error     null | 'closed' | 'short' | 'many' | 'fit'
 *
 *   segmentsFromFeature(pts, closed, arcOf) → segments        a feature line's vertices (arcOf: featureline.js's)
 *   segmentsFromPoints(pts, { tol, tanTol }) → { segments, found }
 *     a line that has only vertices (a curve in an imported drawing arrives as short chords): a run of three or more
 *     equal chords turning equally is the arc they were cut from; two such chords only when that arc is tangent to the
 *     straights on both sides. `found` = how many arcs were recognized.
 *
 * Why every arc under 180° can be held: with PI = where the tangents at the arc's two ends meet, buildAlignment's curve
 * of the same radius starts and ends exactly at the arc's ends (T = R·tan(Δ/2)), also when the straight beside it has
 * no length (a curve at an end, two curves in a row, a corner right at the curve).
 */
import { buildAlignment, normAng } from './alignment.js';

export const MAX_SEGMENTS = 5000;
const DEG = Math.PI / 180;
export const TAN_TOL = 0.1 * DEG;
const SPLIT_OVER = 175 * DEG;   // beyond this the two tangents meet too far away (at 180° never)
const MAX_CHORD_TURN = 11 * DEG;   // a recognized arc turns no more than this from one chord to the next
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const dirOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const xy = (p) => ({ x: p.x, y: p.y });

const isArc = (s) => s.type === 'arc';
const dirIn = (s) => (isArc(s) ? dirOf(s.c, s.a) + Math.sign(s.sweep) * Math.PI / 2 : dirOf(s.a, s.b));
const dirOut = (s) => (isArc(s) ? dirOf(s.c, s.b) + Math.sign(s.sweep) * Math.PI / 2 : dirOf(s.a, s.b));
const pointOn = (s, u) => {
  if (!isArc(s)) return { x: s.a.x + (s.b.x - s.a.x) * u, y: s.a.y + (s.b.y - s.a.y) * u };
  const th = dirOf(s.c, s.a) + s.sweep * u;
  return { x: s.c.x + s.r * Math.cos(th), y: s.c.y + s.r * Math.sin(th) };
};
const lengthOf = (s) => (isArc(s) ? s.r * Math.abs(s.sweep) : dist(s.a, s.b));

/** Distance of p from the straight a-b (the segment, not the endless line). */
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
}

/** Where the line through p at direction u meets the line through q at direction v; null when they are parallel. */
function meet(p, u, q, v) {
  const ux = Math.cos(u), uy = Math.sin(u), vx = Math.cos(v), vy = Math.sin(v), det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-9) return null;
  const s = ((q.x - p.x) * vy - (q.y - p.y) * vx) / det;
  return { x: p.x + ux * s, y: p.y + uy * s };
}

/** Drop pieces with no length, straighten arcs too flat to matter, join the straights that are one straight and the
 *  arcs that are one arc. */
function tidy(input, tol) {
  const list = [];
  for (const s of input) {
    if (!s?.a || !s?.b || ![s.a.x, s.a.y, s.b.x, s.b.y].every(Number.isFinite)) continue;
    const arc = isArc(s) && s.c && [s.c.x, s.c.y, s.r, s.sweep].every(Number.isFinite) && s.r > 0 && Math.abs(s.sweep) < 2 * Math.PI;
    const flat = arc && Math.abs(s.sweep) < Math.PI && s.r * (1 - Math.cos(s.sweep / 2)) <= tol / 2;
    const e = arc && !flat ? { type: 'arc', a: xy(s.a), b: xy(s.b), c: xy(s.c), r: s.r, sweep: s.sweep } : { type: 'line', a: xy(s.a), b: xy(s.b) };
    if (lengthOf(e) <= 1e-6) continue;
    list.push(e);
  }
  const out = [];
  let run = [];   // the vertices inside the straight being joined
  for (const e of list) {
    const p = out[out.length - 1];
    if (p && !isArc(p) && !isArc(e) && Math.abs(normAng(dirOut(e) - dirOut(p))) < Math.PI / 2 && [...run, p.b].every((q) => segDist(q, p.a, e.b) <= tol)) {
      run.push(p.b); p.b = e.b; continue;
    }
    if (p && isArc(p) && isArc(e) && Math.sign(p.sweep) === Math.sign(e.sweep) && Math.abs(p.r - e.r) <= tol && dist(p.c, e.c) <= tol && Math.abs(p.sweep + e.sweep) < 2 * Math.PI) {
      p.sweep += e.sweep; p.b = e.b; continue;
    }
    out.push({ ...e }); run = [];
  }
  return out;
}

const reversed = (list) => list.slice().reverse().map((s) => (isArc(s) ? { ...s, a: s.b, b: s.a, sweep: -s.sweep } : { ...s, a: s.b, b: s.a }));

/** A curve of 175° or more as equal curves of at most 90° each. */
function splitLong(list) {
  const out = [];
  for (const s of list) {
    if (!isArc(s) || Math.abs(s.sweep) < SPLIT_OVER) { out.push(s); continue; }
    const k = Math.ceil(Math.abs(s.sweep) / (Math.PI / 2) - 1e-9);
    for (let i = 0; i < k; i++) out.push({ ...s, a: i ? pointOn(s, i / k) : s.a, b: i === k - 1 ? s.b : pointOn(s, (i + 1) / k), sweep: s.sweep / k, whole: s, part: i });
  }
  return out;
}

const cleanRadius = (r) => { const q = Math.round(r * 1e6) / 1e6; return Math.abs(q - r) <= 1e-8 * Math.max(1, r) ? q : r; };

/** The PIs for `E`, arcs whose index is in `chorded` given up as angle points at their ends and middle. */
function controlLine(E, tanTol, chorded) {
  const n = E.length;
  const joint = (i) => normAng(dirIn(E[i]) - dirOut(E[i - 1]));   // the turn at the joint before element i
  const tangent = (i) => i > 0 && i < n && Math.abs(joint(i)) <= tanTol;
  const held = (i) => i >= 0 && i < n && isArc(E[i]) && !chorded.has(i);
  /** The direction of the tangent line shared by arc i and what stands before (side -1) or after it (+1), and a point on it. */
  const side = (i, s) => {
    const e = E[i], j = i + s, at = s < 0 ? e.a : e.b, own = s < 0 ? dirIn(e) : dirOut(e);
    if (j < 0 || j >= n || !tangent(s < 0 ? i : j)) return { p: at, u: own };
    const o = E[j];
    if (!isArc(o)) return { p: s < 0 ? o.a : o.b, u: dirOut(o) };
    if (!held(j)) return { p: at, u: own };
    const other = s < 0 ? dirOut(o) : dirIn(o);   // two curves: one common tangent through the joint
    return { p: at, u: own + normAng(other - own) / 2 };
  };
  const pis = [{ ...E[0].a, arc: null }];
  for (let i = 0; i < n; i++) {
    const e = E[i];
    if (i > 0) {
      const t = tangent(i), straightJoint = !isArc(E[i - 1]) && !isArc(e);
      if (straightJoint || (!t && (held(i - 1) || held(i))) || (isArc(e) && !held(i)) || (isArc(E[i - 1]) && !held(i - 1))) pis.push({ ...e.a, arc: null });
    }
    if (!isArc(e)) continue;
    if (!held(i)) { pis.push({ ...pointOn(e, 0.5), arc: null }); continue; }
    const A = side(i, -1), B = side(i, 1), P = meet(A.p, A.u, B.p, B.u);
    if (!P) return { bad: [i] };
    pis.push({ x: P.x, y: P.y, radius: cleanRadius(e.r), arc: i });
  }
  pis.push({ ...E[n - 1].b, arc: null });
  // a curve at an end has no straight before it: leave a hair of one, so the numbers cannot overlap by rounding
  const hair = (end, next, u) => { if (pis[next]?.radius) { end.x += Math.cos(u) * 1e-7; end.y += Math.sin(u) * 1e-7; } };
  if (isArc(E[0])) hair(pis[0], 1, dirIn(E[0]) + Math.PI);
  if (isArc(E[n - 1])) hair(pis[pis.length - 1], pis.length - 2, dirOut(E[n - 1]));
  return fit(pis);
}

/** Make the curves fit their tangents where only rounding (or the tangent tolerance) stands between them. */
function fit(pis) {
  const T = (i) => {
    if (!(pis[i]?.radius > 0) || i <= 0 || i >= pis.length - 1) return 0;
    const d = normAng(dirOf(pis[i], pis[i + 1]) - dirOf(pis[i - 1], pis[i]));
    return pis[i].radius * Math.tan(Math.abs(d) / 2);
  };
  for (let pass = 0; pass < 8; pass++) {
    let again = false;
    for (let i = 0; i + 1 < pis.length; i++) {
      const L = dist(pis[i], pis[i + 1]), a = T(i), b = T(i + 1), need = a + b;
      if (need <= L + 5e-10) continue;
      again = true;
      const f = Math.max(0, L - 2e-9) / need;
      const arcs = [i, i + 1].filter((k) => pis[k].radius > 0).map((k) => pis[k].arc);
      if (f < 0.98) return { bad: arcs };
      for (const k of [i, i + 1]) if (pis[k].radius > 0) pis[k].radius *= f;
    }
    if (!again) return { pis };
  }
  return { bad: pis.filter((p) => p.radius > 0).map((p) => p.arc) };
}

/** The largest distance from the elements `which` of the line to the alignment. */
function offBy(al, E, which) {
  let worst = 0;
  for (const i of which) {
    const e = E[i];
    if (!e) continue;
    const k = isArc(e) ? Math.max(8, Math.ceil(Math.abs(e.sweep) / (2 * DEG))) : 2;
    for (let j = 0; j <= k; j++) {
      const p = pointOn(e, j / k), so = al.stationOffset(p.x, p.y);
      if (so && so.dist > worst) worst = so.dist;
    }
  }
  return worst;
}

export function alignmentFromPath(segments, { tol = 0.01, tanTol = TAN_TOL, reverse = false, closed = false } = {}) {
  const fail = (error) => ({ pis: [], notes: [], curves: 0, error });
  if (!Array.isArray(segments)) return fail('short');
  if (segments.length > MAX_SEGMENTS) return fail('many');
  let L = tidy(segments, tol);
  if (!L.length) return fail('short');
  if (closed || dist(L[0].a, L[L.length - 1].b) <= tol) return fail('closed');
  if (reverse) L = reversed(L);
  const E = splitLong(L);
  const chorded = new Set();
  let built = null, al = null;
  for (let tries = 0; tries <= E.length; tries++) {
    built = controlLine(E, tanTol, chorded);
    if (built.bad) {
      const fresh = built.bad.filter((i) => i !== null && !chorded.has(i));
      if (!fresh.length) return fail('fit');
      for (const i of fresh) chorded.add(i);
      continue;
    }
    al = buildAlignment({ pis: built.pis.map((p) => ({ x: p.x, y: p.y, r: p.radius || 0 })) });
    break;
  }
  if (!al?.ok) return fail('fit');

  const notes = [], listed = new Set();
  const add = (at, kind, which, extra = {}) => { notes.push({ at: xy(at), kind, moved: offBy(al, E, which), ...extra }); for (const i of which) listed.add(i); };
  for (let i = 0; i < E.length; i++) {
    const e = E[i], p = E[i - 1];
    if (chorded.has(i)) { add(pointOn(e, 0.5), 'chord', [i]); continue; }
    if (e.whole && e.part === 0) add(pointOn(e.whole, 0.5), 'split', E.map((q, k) => (q.whole === e.whole ? k : -1)).filter((k) => k >= 0));
    if (isArc(e) && i === 0) add(e.a, 'end', [i]);
    if (isArc(e) && i === E.length - 1) add(e.b, 'end', [i]);
    if (!p || (e.whole && e.whole === p.whole) || !(isArc(p) || isArc(e))) continue;
    const turn = normAng(dirIn(e) - dirOut(p));
    if (Math.abs(turn) > tanTol) add(e.a, 'kink', [i - 1, i], { angle: Math.abs(turn) / DEG });
    else if (isArc(p) && isArc(e)) add(e.a, Math.sign(p.sweep) === Math.sign(e.sweep) ? 'compound' : 'reverse', [i - 1, i]);
  }
  // never silent: any other piece the alignment left by more than tol
  for (let i = 0; i < E.length; i++) {
    const near = notes.some((q) => q.moved > tol) && listed.has(i);
    if (near) continue;
    const d = offBy(al, E, [i]);
    if (d > tol) notes.push({ at: pointOn(E[i], 0.5), kind: 'moved', moved: d });
  }
  const pis = built.pis.map((p) => (p.radius > 0 ? { x: p.x, y: p.y, radius: p.radius } : { x: p.x, y: p.y }));
  return { pis, notes, curves: al.curves.length, error: null };
}

export function segmentsFromFeature(pts, closed, arcOf) {
  const out = [], n = pts?.length || 0, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], A = arcOf(a, b, a.b);
    out.push(A ? { type: 'arc', a: xy(a), b: xy(b), c: { x: A.cx, y: A.cy }, r: A.r, sweep: A.sweep } : { type: 'line', a: xy(a), b: xy(b) });
  }
  return out;
}

/** The circle through three points: { c, r } or null when they are in a line. */
function circle(a, b, c) {
  const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y, d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-12 * Math.max(1, bx * bx + by * by)) return null;
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const ux = (cy * b2 - by * c2) / d, uy = (bx * c2 - cx * b2) / d;
  return { c: { x: a.x + ux, y: a.y + uy }, r: Math.hypot(ux, uy) };
}

export function segmentsFromPoints(pts, { tol = 0.01, tanTol = TAN_TOL } = {}) {
  const P = [];
  for (const p of pts || []) if (Number.isFinite(p?.x) && Number.isFinite(p?.y) && (!P.length || dist(P[P.length - 1], p) > 1e-6)) P.push(xy(p));
  const m = P.length - 1;
  if (m > MAX_SEGMENTS) return { segments: P.slice(1).map((b, i) => ({ type: 'line', a: P[i], b })), found: 0 };
  const len = (i) => dist(P[i], P[i + 1]);
  const turn = (i) => normAng(dirOf(P[i], P[i + 1]) - dirOf(P[i - 1], P[i]));   // at vertex i
  const same = Math.max(2e-4, tol / 10);   // how far the chords of one arc may differ (coordinates are rounded in files)
  const runFrom = (i) => {   // how many chords from vertex i are one arc
    if (i + 1 >= m) return 1;
    const L0 = len(i), t0 = turn(i + 1);
    const ok = (j) => Math.abs(len(j) - L0) <= same && Math.abs(turn(j) - t0) * L0 <= 4 * same;
    if (!(Math.abs(t0) > 1e-5) || Math.abs(t0) > MAX_CHORD_TURN || !ok(i + 1)) return 1;
    let j = i + 2;
    while (j < m && ok(j)) j++;
    return j - i;
  };
  const arcOver = (i, k) => {
    const C = circle(P[i], P[i + Math.ceil(k / 2)], P[i + k]);
    if (!C) return null;
    for (let j = i; j <= i + k; j++) if (Math.abs(dist(C.c, P[j]) - C.r) > same) return null;
    let sweep = 0;
    for (let j = i; j < i + k; j++) sweep += normAng(dirOf(C.c, P[j + 1]) - dirOf(C.c, P[j]));
    return { type: 'arc', a: P[i], b: P[i + k], c: C.c, r: C.r, sweep };
  };
  const out = [];
  let found = 0;
  for (let i = 0; i < m;) {
    const k = runFrom(i);
    let A = k >= 2 ? arcOver(i, k) : null;
    if (A && k === 2) {
      const fits = i > 0 && i + 2 < m && Math.abs(normAng(dirIn(A) - dirOf(P[i - 1], P[i]))) <= tanTol && Math.abs(normAng(dirOf(P[i + 2], P[i + 3]) - dirOut(A))) <= tanTol;
      if (!fits) A = null;
    }
    if (A) { out.push(A); found++; i += k; } else { out.push({ type: 'line', a: P[i], b: P[i + 1] }); i++; }
  }
  return { segments: out, found };
}
