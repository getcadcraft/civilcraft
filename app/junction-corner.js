/* SPDX-License-Identifier: Apache-2.0 */
/**
 * junction-corner.js — the corners and the turn lanes of a junction (0.12 SU.1937c, /suggest #1937). No DOM, no strings.
 *
 * junction.js finds where two corridors meet and project.js ties the side road to the through road (SU.1977). This module
 * grades the rest of the junction:
 *
 *  - CURB RETURNS. Each corner is where the side road's edge of pavement meets the through road's edge of pavement; the return is
 *    the circular arc cornerFillet() (intersection.js, the same arcs the plan intersection draws) lays between the two, so the
 *    tangent length is r / tan(ψ/2) for the interior angle ψ between the two edges. A skewed junction needs no special case:
 *    the acute corner (ψ < 90°) gets a longer return than the obtuse one (ψ > 90°). junctionCorners() gives the corners,
 *    cornerPiece() the surface patch of one: a polygon between the two edges and the arc, laid into the graded surface in place of
 *    whatever was there. Its elevations are the through road's edge of pavement along its edge (laneZ of that road), the side
 *    road's edge of pavement along its edge, and along the arc the elevation at one tangent point eased (3u² − 2u³) to the
 *    elevation at the other; the inside is the mean value interpolation (Floater 2003) of that boundary, so the arc is a breakline
 *    and the surface inside it is the blend.
 *  - TURN LANES. A turn lane widens a corridor's pavement on one side as it nears a junction: a taper, then the full width for the
 *    storage length up to the mouth. turnWidenings() gives the widening as knots [[station, width]] that corridor.js lays in
 *    (the edge of pavement and everything outside it moves out, the extra width at the lane's own cross slope).
 *  - SKEW. A junction crossing under MIN_ANGLE (45°) gets no returns (said plainly, the corner stays square).
 *
 *   DEFAULT_RADIUS · defaultRadius(units, plan, at) · turnDefaults(units) · cleanReturns(o) · cleanTurns(list, units)
 *   junctionCorners(j, major, minor, { radius, radii, extra }) → { corners, problems }
 *       j = a findJunctions() record; major / minor = { key, al, from, to, w } as junction.js takes them; radius = the junction's
 *       return radius; radii = { cornerKey: r } (a corner's own); extra(roadKey, side 'L'|'R', leg 'b'|'f') = a turn lane's extra
 *       width at the mouth. corner = { key, minorLeg, majorLeg, sideMinor, sideMajor, C, T1, T2, centre, arc, radius, requested,
 *       clamped, tangent, interior, turn, kind 'acute'|'right'|'obtuse', bearing (deg), area, length }
 *   cornerArea(interior, r) → the area between the corner and the arc, r² (1/tan(ψ/2) − (π − ψ)/2)
 *   laneZ(info, al) → (x, y) → z | null   a built corridor's lane plane (centreline and edge of pavement, extended outward at the lane slope)
 *   cornerPiece(corner, zMinor, zMajor, { spacing }) → { region, points, breaklines, poly, fan } the patch of one corner
 *   turnWidenings(corridor, junctions, key) → [{ jid, side, approach, turn, w, taper, storage, knots, from, to, problems }]
 *   widthAt(knots, sta) → the widening at a station (linear between knots, 0 outside)
 */

import { cornerFillet, polyArea } from './intersection.js';
import { pointInPoly } from './tin.js';
import { padZAt, tangentCross, MIN_ANGLE } from './junction.js';

export const DEFAULT_RADIUS = { m: 9, ft: 30 };   // the plan intersection's default is 9 (geo-state.js); 30 ft for a foot project
export const MAX_RADIUS = 500;
const TAU = Math.PI * 2;
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dot = (a, b) => a.x * b.x + a.y * b.y;
const crs = (a, b) => a.x * b.y - a.y * b.x;

/**
 * The return radius a junction starts from: the radius of the plan intersection (geo.junctions: { centre, radius }) whose centre
 * is within `tol` of the junction point, else the default for the units.
 */
export function defaultRadius(units, plan, at, tol) {
  const lim = tol > 0 ? tol : units === 'm' ? 15 : 50;
  let best = null, bd = Infinity;
  for (const g of plan || []) {
    const c = g?.centre;
    if (!c || !(g.radius >= 0) || !at) continue;
    const d = Math.hypot(c.x - at.x, c.y - at.y);
    if (d <= lim && d < bd) { bd = d; best = g; }
  }
  return best ? best.radius : units === 'm' ? DEFAULT_RADIUS.m : DEFAULT_RADIUS.ft;
}

export function turnDefaults(units = 'ft') {
  return units === 'm' ? { w: 3.3, taper: 30, storage: 30 } : { w: 11, taper: 100, storage: 100 };
}

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const JID = /^[\w.:-]{1,60}\|[\w.:-]{1,60}\|(start|end|x)(#\d{1,3})?$/;
/** The corridor's `returns` from a project file (untrusted): { jid: { r?, c?: { 'bb'|'bf'|'fb'|'ff': r } } } or null. */
export function cleanReturns(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const [k, v] of Object.entries(o).slice(0, 60)) {
    if (!JID.test(k) || !v || typeof v !== 'object') continue;
    const e = {};
    if (fin(v.r) && v.r >= 0 && v.r <= MAX_RADIUS) e.r = v.r;
    if (v.c && typeof v.c === 'object') for (const [ck, cv] of Object.entries(v.c)) if (/^[bf][bf]$/.test(ck) && fin(cv) && cv >= 0 && cv <= MAX_RADIUS) (e.c ||= {})[ck] = cv;
    if (e.r !== undefined || e.c) out[k] = e;
  }
  return Object.keys(out).length ? out : null;
}
/** The corridor's `turns` from a project file (untrusted): [{ j, approach, turn, w, taper, storage }] or []. */
export function cleanTurns(list, units = 'ft') {
  if (!Array.isArray(list)) return [];
  const d = turnDefaults(units), out = [];
  for (const q of list.slice(0, 16)) {
    if (!q || typeof q !== 'object' || !JID.test(String(q.j)) || !['before', 'after'].includes(q.approach) || !['left', 'right'].includes(q.turn)) continue;
    const num = (v, dv, lo, hi) => (fin(v) && v >= lo && v <= hi ? v : dv);
    if (out.some((x) => x.j === q.j && x.approach === q.approach)) continue;   // one turn lane per approach
    out.push({ j: q.j, approach: q.approach, turn: q.turn, w: num(q.w, d.w, 0.5, 100), taper: num(q.taper, d.taper, 0, 2000), storage: num(q.storage, d.storage, 0, 2000) });
    if (out.length >= 8) break;
  }
  return out;
}

/** The area between a corner and its arc: r² (1 / tan(ψ / 2) − (π − ψ) / 2). */
export const cornerArea = (interior, r) => r * r * (1 / Math.tan(interior / 2) - (Math.PI - interior) / 2);

const bearingOf = (from, to) => { let a = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI; if (a < 0) a += 360; return a; };

/**
 * The corners of one junction. `major` and `minor` are junction.js's road records; `opts.radius` the junction's radius,
 * `opts.radii` per corner, `opts.extra(roadKey, side, leg)` a turn lane's extra width. problems: [{ code, ... }]:
 *   'angle' (under MIN_ANGLE: no returns), 'radius.long' (a return longer than the road: it is shortened, `corner` and `r`),
 *   'radius.none' (no room for any return).
 */
export function junctionCorners(j, major, minor, { radius = 9, radii = null, extra = null } = {}) {
  const problems = [];
  if (!j || !major?.al?.ok || !minor?.al?.ok) return { corners: [], problems };
  if (j.angle < MIN_ANGLE - 1e-9) { problems.push({ code: 'angle', angle: j.angle }); return { corners: [], problems }; }
  const X = tangentCross(major, j.staMajor, minor, j.staMinor);
  if (!X) return { corners: [], problems };
  const pM = major.al.pointAt(X.staA), pN = minor.al.pointAt(X.staB);
  if (!pM || !pN) return { corners: [], problems };
  const dM = { x: Math.cos(pM.dir), y: Math.sin(pM.dir) }, dN = { x: Math.cos(pN.dir), y: Math.sin(pN.dir) };
  const legs = [];
  if (j.end !== 'start') legs.push({ k: 'b', m: { x: -dN.x, y: -dN.y }, avail: X.staB - minor.from });
  if (j.end !== 'end') legs.push({ k: 'f', m: { x: dN.x, y: dN.y }, avail: minor.to - X.staB });
  const majors = [{ k: 'f', M: dM, avail: major.to - X.staA }, { k: 'b', M: { x: -dM.x, y: -dM.y }, avail: X.staA - major.from }];
  const nM = { x: -dM.y, y: dM.x }, corners = [];
  for (const lg of legs) for (const mj of majors) {
    const m = lg.m, M = mj.M, nm = { x: -m.y, y: m.x }, sn = crs(m, M);
    if (Math.abs(sn) < 1e-6 || !(lg.avail > 1e-6) || !(mj.avail > 1e-6)) continue;
    const sgnN = dot(nm, M) >= 0 ? 1 : -1, alongFwd = dot(m, dN) > 0;
    const sideMinor = (sgnN > 0) === alongFwd ? 'L' : 'R';
    const sgnM = dot(nM, m) >= 0 ? 1 : -1, sideMajor = sgnM > 0 ? 'L' : 'R';
    const offN = minor.w[sideMinor].pave + (extra ? extra(minor.key, sideMinor, lg.k) || 0 : 0), offM = major.w[sideMajor].pave + (extra ? extra(major.key, sideMajor, mj.k) || 0 : 0);
    // the corner C: X + a + m·τ = X + b + M·σ
    const a = { x: nm.x * sgnN * offN, y: nm.y * sgnN * offN }, b = { x: nM.x * sgnM * offM, y: nM.y * sgnM * offM }, dx = b.x - a.x, dy = b.y - a.y, den = -crs(m, M);
    const tau = (dx * -M.y - dy * -M.x) / den, sigma = (m.x * dy - m.y * dx) / den;
    const C = { x: X.x + a.x + m.x * tau, y: X.y + a.y + m.y * tau };
    const psi = Math.acos(Math.max(-1, Math.min(1, dot(m, M))));
    const key = lg.k + mj.k, requested = radii && fin(radii[key]) ? radii[key] : radius;
    const kind = psi < Math.PI / 2 - 1e-6 ? 'acute' : psi > Math.PI / 2 + 1e-6 ? 'obtuse' : 'right';
    const base = { key, minorLeg: lg.k, majorLeg: mj.k, sideMinor, sideMajor, C, interior: psi, turn: Math.PI - psi, kind, requested };
    if (!(requested > 0)) { corners.push({ ...base, radius: 0, clamped: false, T1: C, T2: C, centre: C, arc: [], tangent: 0, area: 0, length: 0, bearing: bearingOf(X, C) }); continue; }
    let r = requested, clamped = false;
    const T0 = r / Math.tan(psi / 2), Tmax = Math.min(0.95 * lg.avail - tau, 0.95 * mj.avail - sigma);
    if (T0 > Tmax) {
      if (!(Tmax > 1e-3)) { problems.push({ code: 'radius.none', corner: key }); corners.push({ ...base, radius: 0, clamped: true, T1: C, T2: C, centre: C, arc: [], tangent: 0, area: 0, length: 0, bearing: bearingOf(X, C) }); continue; }
      r = Tmax * Math.tan(psi / 2); clamped = true;
      problems.push({ code: 'radius.long', corner: key, requested, radius: r });
    }
    const f = cornerFillet({ corner: C, dirA: m, dirB: M, radius: r, step: 0.06 });
    if (!f) { corners.push({ ...base, radius: 0, clamped, T1: C, T2: C, centre: C, arc: [], tangent: 0, area: 0, length: 0, bearing: bearingOf(X, C) }); continue; }
    corners.push({ ...base, radius: r, clamped, T1: f.T1, T2: f.T2, centre: f.centre, arc: f.arc, tangent: f.tangent, area: cornerArea(psi, r), length: f.length, bearing: bearingOf(C, f.centre) });
  }
  return { corners, problems };
}

/**
 * A built corridor's lane plane: z at a plan point from the centreline and the edge of pavement of the sections either side of
 * it by station, extended outward past the edge at the lane's own cross slope. null off the corridor's stations.
 */
export function laneZ(info, al) {
  const secs = info?.sections || [], n = secs.length;
  if (n < 2 || !al?.ok) return () => null;
  const plane = (s, side) => { const a = s.det ? s.det[side] : s[side], cl = a[0], eop = s[side][1], d = hyp(cl, eop); return { z: cl.z, k: d > 1e-9 ? (cl.z - eop.z) / d : 0 }; };
  return (x, y) => {
    const q = al.stationOffset(x, y);
    if (!q || q.outside || q.sta < secs[0].sta - 1e-6 || q.sta > secs[n - 1].sta + 1e-6) return null;
    const side = q.off >= 0 ? 'R' : 'L', o = Math.abs(q.off);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (secs[m].sta <= q.sta) lo = m; else hi = m; }
    const a = plane(secs[lo], side), b = plane(secs[hi], side), L = secs[hi].sta - secs[lo].sta, f = L > 1e-9 ? Math.min(1, Math.max(0, (q.sta - secs[lo].sta) / L)) : 0;
    const za = a.z - o * a.k, zb = b.z - o * b.k;
    return za + f * (zb - za);
  };
}

/**
 * The patch of one corner: the polygon C → T1 (along the side road's edge) → the arc → T2 → C (along the through road's edge)
 * and its elevations. zMinor / zMajor = laneZ of the two corridors (a null falls back to the other road's, then the other end).
 * The two straight edges are set `inset` (3 cm / 0.1 ft) outside the roads' own edge of pavement, so the roads' lines stay whole
 * where the piece is laid in (gradedSurface cuts the lines that touch the region's edge); the surface between is a sliver.
 */
export function cornerPiece(corner, zMinor, zMajor, { spacing, inset = 0.03 } = {}) {
  const { C, T1, T2, arc } = corner;
  if (!(corner.radius > 0) || arc.length < 3) return null;
  const sp = spacing > 0 ? spacing : Math.max(corner.radius / 6, 0.25);
  const zn = (p) => { const z = zMinor(p.x, p.y); return z === null || z === undefined || !Number.isFinite(z) ? null : z; };
  const zm = (p) => { const z = zMajor(p.x, p.y); return z === null || z === undefined || !Number.isFinite(z) ? null : z; };
  const zC = zm(C) ?? zn(C), z1 = zn(T1) ?? zC, z2 = zm(T2) ?? zC;
  if (zC === null || z1 === null || z2 === null) return null;
  const zCn = zn(C) ?? zC, dz = zC - zCn;   // the side road's plane at C against the through road's: spread along the side road's edge
  const lerp = (p, q, u) => ({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u });
  // the side road's edge, C → T1 (the vertex at C and T1 are the corners themselves)
  const n1 = Math.max(2, Math.ceil(hyp(C, T1) / sp)), e1 = [];
  for (let i = 0; i <= n1; i++) { const u = i / n1, p = lerp(C, T1, u); e1.push({ ...p, z: i === 0 ? zC : i === n1 ? z1 : (zn(p) ?? z1) + (1 - u) * dz }); }
  const n2 = Math.max(2, Math.ceil(hyp(T2, C) / sp)), e2 = [];
  for (let i = 0; i <= n2; i++) { const u = i / n2, p = lerp(T2, C, u); e2.push({ ...p, z: i === 0 ? z2 : i === n2 ? zC : zm(p) ?? zC }); }
  let len = 0; const cum = [0];
  for (let i = 1; i < arc.length; i++) { len += hyp(arc[i], arc[i - 1]); cum.push(len); }
  const arcZ = arc.map((p, i) => ({ x: p.x, y: p.y, z: z1 + (z2 - z1) * ease(len > 0 ? cum[i] / len : 0) }));
  arcZ[0] = { ...arcZ[0], x: T1.x, y: T1.y, z: z1 }; arcZ[arcZ.length - 1] = { ...arcZ[arcZ.length - 1], x: T2.x, y: T2.y, z: z2 };
  // the straight edges move `inset` out (away from the roads, toward the arc's centre); C moves to where the moved edges meet
  const unit = (a, b) => { const l = hyp(a, b) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
  const nu1 = unit(T1, corner.centre), nu2 = unit(T2, corner.centre), kC = inset / (1 + dot(nu1, nu2));
  const mv1 = (p, i, n) => (i === 0 ? { ...p, x: p.x + (nu1.x + nu2.x) * kC, y: p.y + (nu1.y + nu2.y) * kC } : { ...p, x: p.x + n.x * inset, y: p.y + n.y * inset });
  const E1 = e1.map((p, i) => mv1(p, i, nu1)), E2 = e2.map((p, i) => (i === e2.length - 1 ? mv1(p, 0, nu2) : { ...p, x: p.x + nu2.x * inset, y: p.y + nu2.y * inset }));
  arcZ[0] = { ...arcZ[0], x: E1[E1.length - 1].x, y: E1[E1.length - 1].y }; arcZ[arcZ.length - 1] = { ...arcZ[arcZ.length - 1], x: E2[0].x, y: E2[0].y };
  // the outline: C → … → T1 → arc → T2 → … → C
  const poly = [...E1, ...arcZ.slice(1, -1), ...E2.slice(0, -1)].map((p) => ({ x: p.x, y: p.y, z: p.z }));
  const region = poly.map((p) => ({ x: p.x, y: p.y }));
  // the inside: mean value interpolation of the outline, on a grid, clear of the outline
  const mv = padZAt({ pts: poly });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zlo = Infinity, zhi = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); zlo = Math.min(zlo, p.z); zhi = Math.max(zhi, p.z); }
  const points = [], clear = sp * 0.35, nearEdge = (p) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ex = b.x - a.x, ey = b.y - a.y, L = ex * ex + ey * ey, u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / L)) : 0; if (Math.hypot(p.x - a.x - ex * u, p.y - a.y - ey * u) < clear) return true; } return false; };
  for (let x = Math.ceil(x0 / sp) * sp; x <= x1; x += sp) for (let y = Math.ceil(y0 / sp) * sp; y <= y1; y += sp) {
    const p = { x, y };
    if (!pointInPoly(x, y, region) || nearEdge(p)) continue;
    const z = mv(x, y);
    if (z === null || !Number.isFinite(z)) continue;
    points.push({ x, y, z: Math.min(zhi, Math.max(zlo, z)) });
  }
  const breaklines = [
    { name: 'return', pts: arcZ },
    { name: 'return-edge', pts: E1.slice().reverse() },   // T1 → C
    { name: 'return-edge', pts: E2.slice().reverse() },   // C → T2
  ];
  // a fan from C for the 3D view (the polygon is star-shaped from C: every ray from the corner meets the arc once)
  const fan = []; for (let i = 0; i + 1 < arcZ.length; i++) fan.push([{ x: E1[0].x, y: E1[0].y, z: zC }, arcZ[i], arcZ[i + 1]]);
  return { region, points, breaklines, poly, fan };
}

/** The widening at a station: linear between knots [[sta, w]], 0 outside the first and last. */
export function widthAt(knots, sta) {
  const n = knots?.length || 0;
  if (n < 2 || sta < knots[0][0] || sta > knots[n - 1][0]) return 0;
  for (let i = 1; i < n; i++) {
    const [s0, w0] = knots[i - 1], [s1, w1] = knots[i];
    if (sta <= s1) return s1 - s0 < 1e-9 ? Math.max(w0, w1) : w0 + ((sta - s0) / (s1 - s0)) * (w1 - w0);
  }
  return 0;
}

/**
 * The turn lanes of a corridor as widenings. `corridor.turns` = [{ j (junction id), approach 'before' | 'after' (the traffic
 * arrives from lower | higher stations), turn 'left' | 'right', w, taper, storage }]; the lane is on the left / right of the
 * traffic: approach 'before' faces higher stations (its left is the alignment's L), 'after' faces lower (its left is R).
 * Knots: nothing before the taper, the taper up to w, w for the storage length up to the mouth (the junction's pavement), then
 * back to nothing across the mouth, where the other road's pavement hides it.
 * → [{ jid, side, approach, turn, w, taper, storage, knots, from, to, mouth, problems }]
 */
export function turnWidenings(corridor, junctions, key, { units = 'ft', from = -Infinity, to = Infinity } = {}) {
  const out = [];
  for (const q of corridor?.turns || []) {
    const jn = (junctions || []).find((x) => x.id === q.j && (x.major === key || x.minor === key));
    if (!jn?.mouth) continue;
    const role = jn.major === key ? 'major' : 'minor', mouth = jn.mouth[role], problems = [];
    const sE = mouth?.[q.approach];
    if (sE === null || sE === undefined || !Number.isFinite(sE)) continue;
    const other = q.approach === 'before' ? mouth.after : mouth.before;
    const dirn = q.approach === 'before' ? -1 : 1, w = q.w, taper = q.taper, storage = q.storage;
    const side = (q.approach === 'before') === (q.turn === 'left') ? 'L' : 'R';
    const sFull = sE + dirn * storage, sS = sFull + dirn * taper, far = other !== null && other !== undefined && Number.isFinite(other) ? other : sE - dirn * 3 * w;
    const knots = q.approach === 'before'
      ? [...(taper > 0 ? [[sS, 0]] : [[sS - 1e-4, 0]]), [sFull, w], [sE, w], [far, 0]]
      : [[far, 0], [sE, w], [sFull, w], ...(taper > 0 ? [[sS, 0]] : [[sS + 1e-4, 0]])];
    const ks = knots.slice().sort((a, b) => a[0] - b[0]);
    if (Math.min(sS, sE) < from - 1e-6 || Math.max(sS, sE) > to + 1e-6) problems.push({ code: 'turn.short', need: Math.abs(sS - sE) });
    out.push({ jid: q.j, side, approach: q.approach, turn: q.turn, w, taper, storage, knots: ks, from: Math.min(sS, far), to: Math.max(sS, far), mouth: sE, problems });
  }
  return out;
}

export { TAU, MIN_ANGLE };
