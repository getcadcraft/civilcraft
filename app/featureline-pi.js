/* SPDX-License-Identifier: Apache-2.0 */
/**
 * featureline-pi.js — tangent curves in feature lines, placed and edited by their PI (0.12 SU.2168, suggestion #2168).
 * No DOM; the Node test drives it (bin/test-civilcraft-flcurves.mjs).
 *
 * In civil geometry a curve is always tangent to the lines it joins (a curve that is not is a "broken back" curve: an
 * error). A feature line keeps its arcs as featureline.js does (the vertex where an arc starts carries the bulge `b`), so
 * every reader of feature lines is unchanged; this file works on the same line seen as its CONTROL POLYGON:
 *
 *   node = a plain vertex, or a PI (point of intersection): the corner where the two tangents of a curve meet. A PI's
 *   curve of radius r turns by the deflection Δ between its tangents: T = r·tan(Δ/2) back along the incoming tangent is
 *   the PC, T along the outgoing one the PT; the arc PC → PT has the bulge tan(Δ/4). All of it is worked out with
 *   64-bit algebra from the two unit tangents (tan(Δ/2) = |u × v| / (1 + u·v); no angle is taken and turned back).
 *
 *   An arc of a line is a PI curve when it turns by less than 180° and meets both neighbours within TAN_TOL. Any other
 *   arc (drawn before 0.12, or read from a file) stays as it is; nonTangent() lists the joints that are not tangent.
 *
 *   Elevations: PC and PT are vertices with their own elevations, as before. Each tangent is a 3D line between the points
 *   that end it; when a radius or a PI changes, the new PC and PT are put on those lines (a tangent keeps its grade).
 *
 *   filletPis(pis, closed) → { pts, problem }       pis: [{x, y, z, r?}] (r > 0 = a tangent curve of that radius there)
 *   nodesOf(f) → [{ k, curve, x, y, v | pc, pt, r, left, delta, T, L, stub, interior, canCurve }]
 *   movePi(f, k, x, y) → { f, problem }             node k moved in plan; the curves beside it are worked out again
 *   setPiRadius(f, k, r) → { f, problem }           r > 0 = the curve at node k (new, or a new radius); 0 = a corner again
 *   radiusThrough(A, P, B, pt) → r | null           the radius whose curve at PI P (from A, on to B) passes through pt
 *   radiusThroughNode(f, k, pt) → r | null
 *   nonTangent(f) → [{ v, defl }]                   joints where an arc meets its neighbour at an angle (radians)
 *   makeTangent(f) → { f, fixed, left }             what can be made tangent, is (see the function)
 *   problem: null | 'overlap' (the curves on a tangent need more length than it has) | 'reverse' (the line doubles back)
 *            | 'compound' (the curve joins another arc with no straight tangent to slide along) | 'end' (a curve needs a
 *            line on both sides) | 'radius'
 */

import { okBulge, segments, pointOnSeg } from './featureline.js';

export const TAN_TOL = 1e-5;   // radians (about 2 seconds of arc): closer than this is tangent
const EPS = 1e-6;              // a length that counts as nothing, in project units
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const TAU = Math.PI * 2;
const norm = (a) => { a %= TAU; if (a <= -Math.PI) a += TAU; if (a > Math.PI) a -= TAU; return a; };

/** The curve of radius r at PI P, coming from A and going on to B: null when a leg has no length or the line doubles
 *  back; { straight: true } when there is no turn. */
function solve(A, P, B, r) {
  const lin = dist(A, P), lout = dist(P, B);
  if (!(lin > EPS) || !(lout > EPS)) return null;
  const ux = (P.x - A.x) / lin, uy = (P.y - A.y) / lin, vx = (B.x - P.x) / lout, vy = (B.y - P.y) / lout;
  const cr = ux * vy - uy * vx, dt = ux * vx + uy * vy, s = Math.abs(cr);
  if (s < 1e-12 && dt > 0) return { straight: true, lin, lout };
  if (1 + dt < 1e-9) return null;                       // within a hair of a full reversal
  const h = s / (1 + dt);                               // tan(Δ/2)
  const T = r * h, q = h / (1 + Math.sqrt(1 + h * h));  // q = tan(Δ/4)
  return { delta: Math.atan2(s, dt), T, left: cr > 0, lin, lout, b: cr > 0 ? q : -q,
    pc: { x: P.x - T * ux, y: P.y - T * uy }, pt: { x: P.x + T * vx, y: P.y + T * vy } };
}

/** The line as nodes (see the header). Internal shape; nodesOf() is the public one. */
function toNodes(f) {
  const P = f.pts, n = P.length, closed = !!f.closed, m = closed ? n : n - 1, segs = segments(f);
  const dir0 = (s) => pointOnSeg(P[s.i], P[s.j], P[s.i].b, 0).dir, dir1 = (s) => pointOnSeg(P[s.i], P[s.j], P[s.i].b, 1).dir;
  const cur = new Array(Math.max(0, m)).fill(null);
  for (let i = 0; i < m; i++) {
    const s = segs[i];
    if (!s.arc || !(Math.abs(s.arc.sweep) < Math.PI - 1e-6)) continue;
    const pi = closed ? (i - 1 + m) % m : i - 1, ni = closed ? (i + 1) % m : i + 1;
    const d0 = dir0(s), d1 = dir1(s);
    if (pi >= 0 && pi !== i && segs[pi].len > EPS && Math.abs(norm(d0 - dir1(segs[pi]))) > TAN_TOL) continue;
    if (ni < m && ni !== i && segs[ni].len > EPS && Math.abs(norm(dir0(segs[ni]) - d1)) > TAN_TOL) continue;
    const delta = Math.abs(s.arc.sweep), T = s.arc.r * Math.tan(delta / 2), a = P[s.i];
    cur[i] = { r: s.arc.r, left: s.arc.sweep > 0, delta, T, x: a.x + T * Math.cos(d0), y: a.y + T * Math.sin(d0) };
  }
  const isPc = (k) => k < m && !!cur[k];
  const prevSeg = (k) => (closed ? (k - 1 + m) % m : k - 1);
  const isPt = (k) => { const q = prevSeg(k); return q >= 0 && q < m && !!cur[q] && (m > 1 || !closed); };
  const raw = (i) => i >= 0 && i < m && !!segs[i].arc && !cur[i];   // an arc that is not a PI curve
  const nodes = [];
  const plain = (k, stub) => ({ c: false, v: k, stub: !!stub, x: P[k].x, y: P[k].y, z: P[k].z, b: stub ? 0 : (raw(k) ? okBulge(P[k].b) : 0), orig: P[k] });
  for (let k = 0; k < n; k++) {
    const pc = isPc(k), pt = isPt(k);
    if (!pc && !pt) { nodes.push(plain(k, false)); continue; }
    if (pc && !pt && !closed && k === 0) nodes.push(plain(k, true));
    if (pc) { const c = cur[k], j = (k + 1) % n; nodes.push({ c: true, pc: k, pt: j, x: c.x, y: c.y, r: c.r, left: c.left, delta: c.delta, T: c.T, zpc: P[k].z, zpt: P[j].z, rawIn: raw(prevSeg(k)), rawOut: raw(closed ? (k + 1) % m : k + 1), o0: P[k], o1: P[j] }); }
    if (pt && !pc && !closed && k === n - 1) nodes.push(plain(k, true));
  }
  // the control elevations: each tangent's own 3D line carried to the nodes at its ends
  const N = nodes.length, legs = closed ? N : N - 1;
  for (const d of nodes) if (!d.c) { d.zin = d.z; d.zout = d.z; }
  for (let a = 0; a < legs; a++) {
    const A = nodes[a], B = nodes[(a + 1) % N];
    if (!A.c && A.b) { if (B.c) B.zin = B.zpc; continue; }   // an arc between them: no straight leg
    const L = dist(A, B), Ta = A.c ? A.T : 0, Tb = B.c ? B.T : 0, zd = A.c ? A.zpt : A.z, ze = B.c ? B.zpc : B.z, mid = L - Ta - Tb;
    const g = mid > EPS ? (ze - zd) / mid : 0;
    if (A.c) A.zout = zd - g * Ta;
    if (B.c) B.zin = ze + g * Tb;
  }
  for (const d of nodes) if (d.c) { if (!fin(d.zin)) d.zin = d.zpc; if (!fin(d.zout)) d.zout = d.zpt; }
  return nodes;
}

/** Nodes → the line's vertices. `dirty` = the node indexes to work out again; the rest keep the vertices they had. */
function fromNodes(nodes, closed, dirty) {
  const N = nodes.length, out = [];
  const at = (k) => (closed ? nodes[(k + N) % N] : nodes[k]) || null;
  const G = new Array(N).fill(null);
  for (let k = 0; k < N; k++) {
    const d = nodes[k];
    if (!d.c) continue;
    if (!dirty.has(k)) { G[k] = { T: d.T, clean: true }; continue; }
    const A = at(k - 1), B = at(k + 1);
    if (!A || !B) return { pts: null, problem: 'end', at: k };
    if (d.rawIn || d.rawOut || (!A.c && A.b) || (A.c && A.rawOut)) return { pts: null, problem: 'compound', at: k };
    if (!(d.r > 0) || !fin(d.r)) return { pts: null, problem: 'radius', at: k };
    const g = solve(A, d, B, d.r);
    if (!g) return { pts: null, problem: 'reverse', at: k };
    G[k] = g.straight ? { T: 0, straight: true } : g;
  }
  // the curves at the two ends of a tangent must fit on it
  for (let a = 0; a < (closed ? N : N - 1); a++) {
    const b = (a + 1) % N, A = nodes[a], B = nodes[b];
    if (!dirty.has(a) && !dirty.has(b)) continue;
    if (!A.c && A.b) continue;
    const L = dist(A, B), Ta = G[a] ? G[a].T : 0, Tb = G[b] ? G[b].T : 0;
    if (Ta + Tb > L + EPS) return { pts: null, problem: 'overlap', at: dirty.has(b) && G[b] && !G[b].clean ? b : a };
  }
  const push = (v) => {
    const last = out[out.length - 1];
    if (last && dist(last, v) <= EPS) { if (v.b) last.b = v.b; else delete last.b; return; }   // the same place: one vertex (a PT that is the next PC, an end)
    out.push(v);
  };
  for (let k = 0; k < N; k++) {
    const d = nodes[k], g = G[k];
    if (!d.c || g?.straight) {
      const z = d.c ? (d.zin + d.zout) / 2 : d.z;
      if (!d.c && !dirty.has(k) && !d.stub) push({ ...d.orig });
      else push(d.b ? { x: d.x, y: d.y, z, b: d.b } : { x: d.x, y: d.y, z });
      continue;
    }
    if (g.clean) { push({ ...d.o0 }); push({ ...d.o1 }); continue; }
    const A = at(k - 1), B = at(k + 1);
    const zi = A.zout + ((d.zin - A.zout) * (g.lin - g.T)) / g.lin, zo = d.zout + ((B.zin - d.zout) * g.T) / g.lout;
    push({ x: g.pc.x, y: g.pc.y, z: zi, b: g.b });
    push({ x: g.pt.x, y: g.pt.y, z: zo });
  }
  if (closed && out.length > 1 && dist(out[out.length - 1], out[0]) <= EPS) out.pop();
  if (!closed && out.length) delete out[out.length - 1].b;
  if (out.length < 2) return { pts: null, problem: 'overlap', at: 0 };
  return { pts: out, problem: null, at: -1 };
}

/** A line from its PIs: [{x, y, z, r?}] — a PI with r > 0 (and a line on both sides) gets a tangent curve of that radius. */
export function filletPis(pis, closed = false) {
  const list = (pis || []).filter((p) => p && fin(p.x) && fin(p.y));
  const N = list.length;
  const nodes = list.map((p, k) => {
    const z = fin(p.z) ? p.z : 0, inner = closed ? N >= 3 : k > 0 && k < N - 1, c = inner && fin(p.r) && p.r > 0;
    return c ? { c: true, x: p.x, y: p.y, r: p.r, zin: z, zout: z, zpc: z, zpt: z } : { c: false, x: p.x, y: p.y, z, zin: z, zout: z, b: 0 };
  });
  return fromNodes(nodes, closed, new Set(nodes.map((_, k) => k)));
}

/** The line's nodes for the page: plain vertices and PIs, in order. `interior` = a line on both sides; `canCurve` = a
 *  radius may be typed there (a corner between two straight lines, or a curve that has one). */
export function nodesOf(f) {
  if (!f?.pts?.length) return [];
  const nodes = toNodes(f), N = nodes.length, closed = !!f.closed;
  return nodes.map((d, k) => {
    const interior = closed ? N >= 3 : k > 0 && k < N - 1, A = closed ? nodes[(k - 1 + N) % N] : nodes[k - 1];
    if (d.c) return { k, curve: true, x: d.x, y: d.y, pc: d.pc, pt: d.pt, r: d.r, left: d.left, delta: d.delta, T: d.T, L: d.r * d.delta, stub: false, interior: true, canCurve: !d.rawIn && !d.rawOut };
    return { k, curve: false, x: d.x, y: d.y, v: d.v, stub: d.stub, interior, canCurve: interior && !d.stub && !d.b && !(A && ((!A.c && A.b) || (A.c && A.rawOut))) };
  });
}

const again = (f, r) => (r.pts ? { f: { ...f, pts: r.pts }, problem: null } : { f: null, problem: r.problem, at: r.at });

/** Node k moved in plan to (x, y): a PI takes its curve with it; a plain vertex beside a curve turns that curve's tangent. */
export function movePi(f, k, x, y) {
  const nodes = toNodes(f), N = nodes.length;
  if (!nodes[k] || !fin(x) || !fin(y)) return { f: null, problem: 'end' };
  nodes[k] = { ...nodes[k], x, y };
  const dirty = new Set([k]);
  for (const j of [k - 1, k + 1]) { const q = f.closed ? (j + N) % N : j; if (q >= 0 && q < N && nodes[q].c) dirty.add(q); }
  if (!nodes[k].c && !nodes[k].stub && [...dirty].length === 1) return { f: { ...f, pts: f.pts.map((p, i) => (i === nodes[k].v ? { ...p, x, y } : p)) }, problem: null };
  return again(f, fromNodes(nodes, !!f.closed, dirty));
}

/** The curve at node k: r > 0 makes it (at a corner) or changes its radius (the PI and both tangents stay; PC and PT slide
 *  along them); r = 0 takes the curve out, back to the corner at its PI. */
export function setPiRadius(f, k, r) {
  const nodes = toNodes(f), N = nodes.length, d = nodes[k];
  if (!d || !fin(r) || r < 0) return { f: null, problem: 'radius' };
  const interior = f.closed ? N >= 3 : k > 0 && k < N - 1;
  if (!interior || d.stub) return { f: null, problem: 'end' };
  if (r === 0) {
    if (!d.c) return { f, problem: null };
    if (d.rawIn || d.rawOut) return { f: null, problem: 'compound' };
    nodes[k] = { c: false, x: d.x, y: d.y, z: (d.zin + d.zout) / 2, zin: d.zin, zout: d.zout, b: 0 };
  } else if (d.c) nodes[k] = { ...d, r };
  else {
    if (d.b) return { f: null, problem: 'compound' };
    nodes[k] = { c: true, x: d.x, y: d.y, r, zin: d.z, zout: d.z, zpc: d.z, zpt: d.z };
  }
  return again(f, fromNodes(nodes, !!f.closed, new Set([k])));
}

/** The radius of the curve at PI P (coming from A, going on to B) that passes through `pt`: the circle tangent to both
 *  lines whose arc between the tangent points runs through it. null when pt is not between the two tangents. */
export function radiusThrough(A, P, B, pt) {
  const lin = dist(A, P), lout = dist(P, B);
  if (!(lin > EPS) || !(lout > EPS)) return null;
  const ux = (P.x - A.x) / lin, uy = (P.y - A.y) / lin, vx = (B.x - P.x) / lout, vy = (B.y - P.y) / lout;
  let mx = vx - ux, my = vy - uy;                    // the bisector, from the PI toward the centre
  const ml = Math.hypot(mx, my);
  if (ml < 1e-9 || Math.abs(ux * vy - uy * vx) < 1e-12) return null;
  mx /= ml; my /= ml;
  const ca = vx * mx + vy * my, c2 = ca * ca, qx = pt.x - P.x, qy = pt.y - P.y, pa = qx * mx + qy * my, q2 = qx * qx + qy * qy;
  const disc = pa * pa - q2 * c2;
  if (!(pa > 0) || disc < 0 || !(c2 > 1e-18)) return null;
  const d = (pa + Math.sqrt(disc)) / c2, r = d * Math.sqrt(Math.max(0, 1 - c2));
  return r > EPS && fin(r) ? r : null;
}
export function radiusThroughNode(f, k, pt) {
  const nodes = toNodes(f), N = nodes.length, d = nodes[k];
  const A = f.closed ? nodes[(k - 1 + N) % N] : nodes[k - 1], B = f.closed ? nodes[(k + 1) % N] : nodes[k + 1];
  return d && A && B && pt ? radiusThrough(A, d, B, pt) : null;
}

/** Joints where an arc meets the line before or after it at an angle: [{ v (the vertex), defl (radians) }]. */
export function nonTangent(f) {
  const out = [];
  if (!f?.pts?.length) return out;
  const P = f.pts, n = P.length, segs = segments(f), m = segs.length;
  for (let i = 0; i < m; i++) {
    const q = f.closed ? (i + 1) % m : i + 1;
    if (q >= m || q === i) continue;
    const a = segs[i], b = segs[q];
    if ((!a.arc && !b.arc) || !(a.len > EPS) || !(b.len > EPS)) continue;
    const defl = Math.abs(norm(pointOnSeg(P[b.i], P[b.j], P[b.i].b, 0).dir - pointOnSeg(P[a.i], P[a.j], P[a.i].b, 1).dir));
    if (defl > TAN_TOL) out.push({ v: b.i % n, defl });
  }
  return out;
}

/**
 * Curves that are not tangent, made tangent where there is one right answer:
 *   an arc between two straight lines → the curve of the SAME radius at the PI where those two lines meet;
 *   an arc at an end of the line, after (or before) a straight line → the same arc (radius, length, turn) swung to leave
 *   that line tangentially: its free end moves.
 * An arc that meets another arc at an angle is left (`left` counts them).
 */
export function makeTangent(f) {
  let cur = f, fixed = 0, start = 0;
  for (let guard = 0; guard < 2000; guard++) {
    const bad = new Set(nonTangent(cur).map((j) => j.v)), P = cur.pts, n = P.length, segs = segments(cur), m = segs.length;
    let did = false;
    for (let i = start; i < m && !did; i++) {
      const s = segs[i];
      if (!s.arc || (!bad.has(s.i) && !bad.has(s.j))) continue;
      const pi = cur.closed ? (i - 1 + m) % m : i - 1, ni = cur.closed ? (i + 1) % m : i + 1;
      const ps = pi >= 0 && pi !== i ? segs[pi] : null, ns = ni < m && ni !== i ? segs[ni] : null;
      const a = P[s.i], b = P[s.j], sg = Math.sign(s.arc.sweep);
      start = i + 1;
      if (ps && ns && !ps.arc && !ns.arc && ps.len > EPS && ns.len > EPS) {
        const A = P[ps.i], B = P[ns.j], ux = (a.x - A.x) / ps.len, uy = (a.y - A.y) / ps.len, vx = (B.x - b.x) / ns.len, vy = (B.y - b.y) / ns.len;
        const den = ux * vy - uy * vx;
        if (Math.abs(den) < 1e-12 || Math.sign(den) !== sg) continue;
        const wx = b.x - a.x, wy = b.y - a.y, sa = (wx * vy - wy * vx) / den, tb = (wx * uy - wy * ux) / den;   // a + sa·u = b − tb·v  (tb measured back from b)
        const pix = a.x + sa * ux, piy = a.y + sa * uy;
        if (!(sa > -ps.len + EPS) || !(-tb > -ns.len + EPS)) continue;
        const pts = P.map((p) => ({ ...p }));
        pts[s.i] = { x: pix, y: piy, z: (a.z + b.z) / 2 };
        const drop = s.j;
        const keepB = okBulge(P[drop].b) ? P[drop].b : 0;
        if (keepB) continue;                                   // the next segment is an arc too
        pts.splice(drop, 1);
        const at = drop < s.i ? s.i - 1 : s.i, g = { ...cur, pts };
        const k = toNodes(g).findIndex((d) => !d.c && d.v === at);
        const r = k >= 0 ? setPiRadius(g, k, s.arc.r) : { f: null };
        if (!r.f) continue;
        cur = r.f; fixed++; did = true; start = 0;
      } else if ((ps && !ps.arc && !ns && !cur.closed) || (ns && !ns.arc && !ps && !cur.closed)) {
        const r = s.arc.r, sw = s.arc.sweep, pts = P.map((p) => ({ ...p }));
        if (ps) {   // leaves the line before it tangentially: the far end moves
          const d = Math.atan2(a.y - P[ps.i].y, a.x - P[ps.i].x), cx = a.x - sg * r * Math.sin(d), cy = a.y + sg * r * Math.cos(d), a0 = Math.atan2(a.y - cy, a.x - cx);
          pts[s.j] = { ...pts[s.j], x: cx + r * Math.cos(a0 + sw), y: cy + r * Math.sin(a0 + sw) };
        } else {    // arrives on the line after it tangentially: the start moves
          const d = Math.atan2(P[ns.j].y - b.y, P[ns.j].x - b.x), cx = b.x - sg * r * Math.sin(d), cy = b.y + sg * r * Math.cos(d), a1 = Math.atan2(b.y - cy, b.x - cx);
          pts[s.i] = { ...pts[s.i], x: cx + r * Math.cos(a1 - sw), y: cy + r * Math.sin(a1 - sw) };
        }
        cur = { ...cur, pts }; fixed++; did = true; start = 0;
      }
    }
    if (!did) break;
  }
  return { f: cur, fixed, left: nonTangent(cur).length };
}
