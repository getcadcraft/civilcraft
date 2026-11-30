/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * exact.js — cc-nurbs (0.12 KRN.1 phase 1, session `krn-phase1`): EXACT Booleans on solids whose faces are planes, cylinders, cones
 * and spheres (brep.js topology, analytic.js records). No triangles anywhere: curves are closed forms, every in / out decision is
 * made against the exact surfaces. DOM-free; written from the plain definitions (no kernel's code read).
 *
 * Method (one rule for every case, the coplanar ones included):
 *   1. Surfaces of both solids that are one surface (two coplanar faces, two faces of one cylinder) become ONE surface. Every pair
 *      of faces whose boxes meet is looked at first: a pair with no closed-form intersection here REFUSES the whole Boolean before
 *      any work (analytic.Refuse: `pair_cylinder_cylinder`, `conic_open`, `tangent`, …); solid.js then takes the mesh path and says why.
 *   2. Curves: each pair's intersection curves (analytic.intersectSS), cut to the parts inside both faces. Curves that are one
 *      curve in space (an edge of one solid lying on the other's intersection curve) share ONE carrier. On each carrier, all end
 *      points and all crossings with other carriers on a common surface are vertices (shared, snapped within SNAP); the pieces
 *      between them are the atoms every face boundary is built from.
 *   3. Classify. On each surface, each side of each atom gets a sample point a small clear distance δ off the atom (δ no more than a
 *      quarter of the distance to any other curve on that surface). For each solid the point is either ON one of its faces there
 *      (then the solid is under that face: below or above the surface, by the face's outward side) or not on its boundary at all
 *      (then one ray against the solid's exact faces says inside or outside). The Boolean of those answers just above and just
 *      below the surface says whether the result has a face there and which way it faces. An atom whose two sides differ is an edge
 *      of the result on that surface. A face the other solid never touches is kept or dropped whole, by one sample.
 *   4. Join: half-edges are chained into loops (at a vertex with a choice, the next edge clockwise from the way back, seen from
 *      outside); loops of one surface are grouped into faces by walking from each loop to one reference point and pairing each
 *      entry with the next exit (on a plane, cylinder, cone or sphere every gap in a face is closed by one loop, so the pairs
 *      connect exactly the loops of one face). Pieces of one carrier that meet at a vertex nothing else uses are one edge again.
 *   5. Check: every edge used exactly twice, once each way; loops close; Euler–Poincaré holds (brep.check). Anything else refuses.
 *   0.12 KRN.1 phase 3: in step 2, across every plain crossing of a face's boundary an intersection curve must change sides (inside
 *      the face ↔ outside); where it does not, a crossing was missed or a piece misjudged, and the Boolean refuses (`zero_parity`).
 *
 *   GEO_REL = 1e-9   (two points closer than this share of the model's size are one point; see the constants)
 *   boolean(brepA, brepB, op 'union' | 'subtract' | 'intersect') → { brep, from: [{ solid: 0 | 1, face } | null per result face],
 *       also: [[{ solid, face }] the other input faces a merged face is made of], same: [true when that face is an input face unchanged], stats }
 *       | { empty: true }        throws analytic.Refuse(why) when the case cannot be done exactly
 */
import * as V from './vec.js';
import * as A from './analytic.js';
import * as BR from './brep.js';

/** Distance tolerance as a share of the model's size (both solids' box diagonal): closed-form results carry ~1e-15 of the size; 1e-9
 *  keeps six digits of head-room for chains of 100 Booleans and still tells a 0.1 µm step on a 100 mm part from rounding. */
export const GEO_REL = 1e-9;
/** Vertices within SNAP × the distance tolerance are one vertex (crossings of three surfaces computed two ways land this close). */
export const SNAP = 4;
/** A feature (a piece of a curve, a gap between curves) smaller than SLIVER × the distance tolerance is refused, not guessed. */
export const SLIVER = 1e3;
const TAU = 2 * Math.PI, RETRY = { retry: true };
const mod = (x) => x - TAU * Math.floor(x / TAU);
const DIRS = [[0.5377, 0.2683, 0.7993], [-0.3015, 0.9045, 0.3015], [0.8018, -0.5345, 0.2673], [0.1231, 0.4924, -0.8616], [-0.6644, -0.2215, 0.7137], [0.2357, -0.9428, -0.2357], [-0.9113, 0.3417, -0.2296], [0.4472, 0.7155, 0.5367]].map(V.norm);
const FRACS = [0.5, 0.31, 0.73, 0.19, 0.61, 0.43, 0.87, 0.11];

const curveBox = A.cbox;
const boxJoin = (a, b) => { for (let k = 0; k < 3; k++) { if (b[k] < a[k]) a[k] = b[k]; if (b[k + 3] > a[k + 3]) a[k + 3] = b[k + 3]; } return a; };
const boxMeet = (a, b, s) => a[0] <= b[3] + s && b[0] <= a[3] + s && a[1] <= b[4] + s && b[1] <= a[4] + s && a[2] <= b[5] + s && b[2] <= a[5] + s;
const boxHas = (b, p, s) => p[0] >= b[0] - s && p[0] <= b[3] + s && p[1] >= b[1] - s && p[1] <= b[4] + s && p[2] >= b[2] - s && p[2] <= b[5] + s;
function rayBox(p, d, b, s) {
  let t0 = -Infinity, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-300) { if (p[k] < b[k] - s || p[k] > b[k + 3] + s) return false; continue; }
    let a = (b[k] - s - p[k]) / d[k], c = (b[k + 3] + s - p[k]) / d[k];
    if (a > c) { const x = a; a = c; c = x; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return false;
  }
  return t1 >= 0;
}

export function boolean(brA, brB, op) {
  const solids = [brA, brB], bbs = solids.map(BR.bboxOf);
  const size = Math.max(1e-9, V.dist([0, 1, 2].map((k) => Math.min(bbs[0].lo[k], bbs[1].lo[k])), [0, 1, 2].map((k) => Math.max(bbs[0].hi[k], bbs[1].hi[k]))));
  const eps = GEO_REL * size, sliver = SLIVER * eps;
  const sbox = bbs.map((b) => [...b.lo, ...b.hi]);
  const scaleOf = A.cscale, closedC = (c) => A.period(c) > 0;

  // ---------------------------------------------------------------- vertices: one per point
  const VP = [], vgrid = new Map(), cell = eps * SNAP * 2;
  const vertexAt = (p) => {
    const ix = Math.floor(p[0] / cell), iy = Math.floor(p[1] / cell), iz = Math.floor(p[2] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const l = vgrid.get((ix + dx) + ',' + (iy + dy) + ',' + (iz + dz));
      if (l) for (const v of l) if (V.dist(VP[v], p) <= eps * SNAP) return v;
    }
    const k = ix + ',' + iy + ',' + iz;
    let l = vgrid.get(k); if (!l) vgrid.set(k, l = []);
    l.push(VP.length); VP.push(p.slice());
    return VP.length - 1;
  };

  // ---------------------------------------------------------------- carriers: one per curve in space
  const CR = [];   // { c, src: [{ lo, hi, us }], ev: Map(vertex → t), box }
  const carrierOf = (c) => {
    for (let i = 0; i < CR.length; i++) if (CR[i].c.kind === c.kind && A.sameCurve(CR[i].c, c, eps)) return i;
    CR.push({ c, src: [], ev: new Map(), box: null, atoms: null });
    return CR.length - 1;
  };
  /** The piece t0…t1 of `c` in a carrier's own parameter: { lo, hi, rev } (rev: c runs against the carrier). */
  const onCarrier = (cc, c, t0, t1) => {
    const sa = A.cparam(cc, A.cpoint(c, t0)), sb = A.cparam(cc, A.cpoint(c, t1));
    if (!closedC(cc)) return sa < sb ? { lo: sa, hi: sb, rev: false } : { lo: sb, hi: sa, rev: true };
    const sq = A.cparam(cc, A.cpoint(c, t0 + (t1 - t0) / 4)), fwd = mod(sq - sa) < Math.PI, full = t1 - t0 >= TAU - 1e-12;
    const span = full ? TAU : (fwd ? mod(sb - sa) : mod(sa - sb)), lo = mod(fwd ? sa : sb);
    return { lo, hi: lo + span, rev: !fwd };
  };
  const addEvent = (cr, t, v) => { const m = CR[cr].ev; if (!m.has(v)) m.set(v, closedC(CR[cr].c) ? mod(t) : t); };
  const addSrc = (cr, lo, hi, us) => {
    const K = CR[cr];
    K.src.push({ lo, hi, us });
    K.box = K.box ? boxJoin(K.box, curveBox(K.c, lo, hi)) : curveBox(K.c, lo, hi);
  };
  const covered = (cr, t) => { const K = CR[cr], sl = eps / scaleOf(K.c); for (const s of K.src) if (A.inRange(K.c, t, s.lo, s.hi, sl) !== null) return s; return null; };
  const ccCache = new Map();
  const crossCarriers = (i, j) => {
    const key = i < j ? i + ':' + j : j + ':' + i;
    let r = ccCache.get(key);
    if (!r) { r = A.intersectCC(CR[Math.min(i, j)].c, CR[Math.max(i, j)].c, eps); ccCache.set(key, r); }
    if (r.same) return [];
    return i < j ? r.pts : r.pts.map((x) => ({ p: x.p, t1: x.t2, t2: x.t1, tangent: x.tangent }));
  };

  // ---------------------------------------------------------------- the two solids: surfaces made one, faces, edges on carriers
  const US = [];   // { rec, faces: [face], solids: Set, active }
  const F = [];    // { k, i, u, outc, bnd: [{ cr, lo, hi, dir, loop, box }], loops: [[bnd]], box }
  const facesOf = [[], []];
  solids.forEach((br, k) => {
    const EG = br.edges.map((e) => {
      const cr = carrierOf(e.c), iv = onCarrier(CR[cr].c, e.c, e.t[0], e.t[1]);
      const va = vertexAt(A.cpoint(CR[cr].c, iv.lo)), vb = vertexAt(A.cpoint(CR[cr].c, iv.hi));
      addEvent(cr, iv.lo, va); addEvent(cr, iv.hi, vb);
      return { cr, lo: iv.lo, hi: iv.hi, rev: iv.rev, us: [], box: curveBox(CR[cr].c, iv.lo, iv.hi) };
    });
    br.faces.forEach((f, i) => {
      const rec = br.surfaces[f.s];
      let u = -1, sg = 1;
      for (let j = 0; j < US.length && u < 0; j++) { const s = A.sameSurface(US[j].rec, rec, eps); if (s) { u = j; sg = s; } }
      if (u < 0) { u = US.length; US.push({ rec, faces: [], solids: new Set(), active: false, cut: false }); }
      const face = { k, i, u, outc: f.out * sg, bnd: [], loops: [], box: null, cut: false, id: F.length };
      f.loops.forEach((loop, li) => {
        const L = loop.map((ce) => { const E = EG[BR.ceEdge(ce)]; E.us.push(u); return { cr: E.cr, lo: E.lo, hi: E.hi, dir: (BR.ceFwd(ce) ? 1 : -1) * (E.rev ? -1 : 1), loop: li, box: E.box }; });
        face.loops.push(L); face.bnd.push(...L);
      });
      if (rec.kind === 'sphere' || rec.kind === 'torus') { const R = rec.kind === 'torus' ? rec.R + rec.r : rec.r; face.box = [...rec.o.map((x) => x - R), ...rec.o.map((x) => x + R)]; }
      else {
        // a cylinder's, cone's or plane's face reaches no further than its edges (and a cone's apex, taken in always)
        face.box = rec.kind === 'cone' ? [...rec.o, ...rec.o] : [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (const b of face.bnd) boxJoin(face.box, b.box);
      }
      US[u].faces.push(face); US[u].solids.add(k); F.push(face); facesOf[k].push(face);
    });
    for (const E of EG) addSrc(E.cr, E.lo, E.hi, [...new Set(E.us)]);
  });

  // ---------------------------------------------------------------- 1. every pair that meets, looked at before any work
  const ssCache = new Map(), pairs = [];
  for (const fa of facesOf[0]) for (const fb of facesOf[1]) {
    if (!boxMeet(fa.box, fb.box, eps * 10)) continue;
    if (fa.u === fb.u) continue;
    const key = fa.u + ':' + fb.u;
    let ss = ssCache.get(key);
    if (!ss) { ss = A.intersectSS(US[fa.u].rec, US[fb.u].rec, eps); ssCache.set(key, ss); }   // throws Refuse for a pair not built
    if (ss.curves && ss.curves.length) pairs.push([fa, fb, ss]);
  }
  for (const s of US) if (s.solids.size === 2) s.active = true;

  // ---------------------------------------------------------------- walking on a surface: is a point in a face
  const lineLeg = (p, g) => { const len = V.dist(p, g); return len > eps ? { c: A.line(p, V.sub(g, p)), len } : null; };
  /** Legs (lines and circle arcs lying on the surface, each from parameter 0 to len) from p to g. */
  function pathLegs(rec, p, g, startLine, targetLine, turn = 0, variant = 0) {
    if (rec.kind === 'plane') { const l = lineLeg(p, g); if (!l || l.len < sliver) throw RETRY; return [l]; }
    if (rec.kind === 'sphere') {
      const x = V.norm(V.sub(p, rec.o)), q = V.sub(g, rec.o), w = V.sub(q, V.mul(x, V.dot(q, x))), lw = V.len(w);
      if (lw < 1e-6 * rec.r) throw RETRY;
      return [{ c: A.circle(rec.o, x, V.mul(w, 1 / lw), rec.r), len: Math.atan2(lw, V.dot(q, x)) }];
    }
    const [tp, wp] = A.chart(rec, p), [tg, wg] = A.chart(rec, g);
    const dth0 = tg - tp - TAU * Math.round((tg - tp) / TAU), cone = rec.kind === 'cone';
    if (rec.kind === 'torus') {
      // a circle about the axis at the start's φ, then a circle of the tube at the target's θ (or the other order, or the long way
      // round: another path on every try)
      // three circles: out of the start along the tube (or round the axis), across, in to the target — the middle circle at another
      // place on every try (a leg along an edge's own circle is no crossing; most edges on a torus are such circles)
      // variant: the long way round the tube (1), round the axis (2), both (3)
      const long = (d) => d - (d >= 0 ? TAU : -TAU), dph = variant & 1 ? long(wg - wp - TAU * Math.round((wg - wp) / TAU)) : wg - wp - TAU * Math.round((wg - wp) / TAU), e = (t) => V.comb(rec.x, Math.cos(t), rec.y, Math.sin(t)), fr = FRACS[(turn + 2) % FRACS.length];
      const dth = variant & 2 ? long(dth0) : dth0;
      const thArc = (ph, t0, d) => { const r = rec.R + rec.r * Math.cos(ph); if (Math.abs(d) * r < eps) return null; const x = e(t0); return { c: A.circle(V.add(rec.o, V.mul(rec.z, rec.r * Math.sin(ph))), x, V.mul(V.cross(rec.z, x), d > 0 ? 1 : -1), r), len: Math.abs(d) }; };
      const phArc = (th, p0, d) => { if (Math.abs(d) * rec.r < eps) return null; const x = V.comb(e(th), Math.cos(p0), rec.z, Math.sin(p0)), y = V.comb(e(th), -Math.sin(p0), rec.z, Math.cos(p0)); return { c: A.circle(V.add(rec.o, V.mul(e(th), rec.R)), x, V.mul(y, d > 0 ? 1 : -1), rec.r), len: Math.abs(d) }; };
      let tl;
      if (turn % 2 === 0) { const pm = Math.abs(dph) > 0.2 ? wp + dph * fr : wp + 0.3 + fr; tl = [phArc(tp, wp, pm - wp), thArc(pm, tp, dth), phArc(tp + dth, pm, wp + dph - pm)]; }
      else { const tm = Math.abs(dth) > 0.2 ? tp + dth * fr : tp + 0.3 + fr; tl = [thArc(wp, tp, tm - tp), phArc(tm, wp, dph), thArc(wp + dph, tm, tp + dth - tm)]; }
      tl = tl.filter(Boolean);
      if (!tl.length) throw RETRY;
      return tl;
    }
    const dth = dth0;
    const arc = (w, t0, d) => {
      const r = cone ? w * Math.sin(rec.a) : rec.r;
      if (Math.abs(d) * r < eps) return null;
      const x = V.comb(rec.x, Math.cos(t0), rec.y, Math.sin(t0)), y = V.mul(V.cross(rec.z, x), d > 0 ? 1 : -1);
      return { c: A.circle(V.add(rec.o, V.mul(rec.z, cone ? w * Math.cos(rec.a) : w)), x, y, r), len: Math.abs(d) };
    };
    const rul = (t, w0, w1) => lineLeg(A.at(rec, t, w0), A.at(rec, t, w1));
    let legs;
    const fr = FRACS[(turn + 2) % FRACS.length];   // where the middle leg runs: another place on every try (a leg along an edge's own curve is no crossing)
    if (targetLine && startLine) { const tm = Math.abs(dth) > 0.2 ? tp + dth * fr : tp + 0.2 + fr; legs = [arc(wp, tp, tm - tp), rul(tm, wp, wg), arc(wg, tm, tp + dth - tm)]; }
    else if (targetLine) legs = [rul(tp, wp, wg), arc(wg, tp, dth)];
    else if (startLine) legs = [arc(wp, tp, dth), rul(tp + dth, wp, wg)];
    else { const sc = cone ? Math.max(wp, wg) : rec.r, wm = Math.abs(wp - wg) > 0.05 * sc ? wp + (wg - wp) * fr : (cone ? Math.max(wp, wg) * (0.5 + fr / 2) : wp + (0.2 + fr) * sc); legs = [rul(tp, wp, wm), arc(wm, tp, dth), rul(tp + dth, wm, wg)]; }
    legs = legs.filter(Boolean);
    if (!legs.length) throw RETRY;
    return legs;
  }
  /** Every crossing of the path with the boundary pieces, in path order: { s (length along the path), b, enter, bad }. */
  function crossings(rec, outc, legs, bnd) {
    const out = [];
    let off = 0;
    for (const leg of legs) {
      const lc = leg.c, ls = lc.kind === 'line' ? 1 : lc.a, lbox = curveBox(lc, 0, leg.len), slack = eps / ls;
      for (const b of bnd) {
        if (!boxMeet(lbox, b.box, eps * 10)) continue;
        const cc = CR[b.cr].c, r = A.intersectCC(lc, cc, eps);
        if (r.same) throw RETRY;
        const es = scaleOf(cc);
        for (const x of r.pts) {
          let tl = x.t1;
          if (lc.kind !== 'line') { tl = mod(tl); if (tl > leg.len + slack) tl -= TAU; }
          if (tl < -slack || tl > leg.len + slack) continue;
          const te = A.inRange(cc, x.t2, b.lo, b.hi, eps / es);
          if (te === null) continue;
          const D = V.norm(A.cderiv(lc, tl)), Tc = V.mul(V.norm(A.cderiv(cc, te)), b.dir), left = V.cross(V.mul(A.normalAt(rec, x.p), outc), Tc), dot = V.dot(D, left);
          const nearEnd = (te - b.lo) * es < sliver / 10 || (b.hi - te) * es < sliver / 10;
          out.push({ s: off + tl * ls, b, enter: dot > 0, bad: x.tangent || nearEnd || Math.abs(dot) < 1e-6 });
        }
      }
      off += leg.len * ls;
    }
    out.sort((a, b) => a.s - b.s);
    return out;
  }
  const edgeDist = (bnd, p) => { let d = Infinity; for (const b of bnd) { if (!boxHas(b.box, p, d)) continue; d = Math.min(d, A.segDist(CR[b.cr].c, b.lo, b.hi, p)); } return d; };
  function pointInFace(f, p) {
    if (!f.bnd.length) return true;   // a whole sphere
    const rec = US[f.u].rec;
    for (let k = 0; k < 24; k++) {
      const b = f.bnd[(k * 5) % f.bnd.length], cc = CR[b.cr].c, g = A.cpoint(cc, b.lo + (b.hi - b.lo) * FRACS[k % FRACS.length]);
      let xs;
      try { xs = crossings(rec, f.outc, pathLegs(rec, p, g, false, cc.kind === 'line', k), f.bnd); } catch (e) { if (e === RETRY) continue; throw e; }
      if (!xs.length || xs[0].bad || xs[0].s < sliver / 10 || (xs.length > 1 && xs[1].s - xs[0].s < sliver / 10)) continue;
      return !xs[0].enter;
    }
    return A.refuse('degenerate', { at: 'face' });
  }
  /** Inside the solid? One ray against its exact faces (another ray when one grazes a surface or passes near an edge). */
  function pointInSolid(k, q) {
    if (!boxHas(sbox[k], q, eps)) return false;
    for (const d of DIRS) {
      let n = 0, ok = true;
      for (const f of facesOf[k]) {
        if (!rayBox(q, d, f.box, eps * 10)) continue;
        for (const h of A.rayHits(US[f.u].rec, q, d)) {
          if (h.t < -sliver / 10) continue;
          const hp = V.add(q, V.mul(d, h.t));
          if (!boxHas(f.box, hp, eps * 10)) continue;
          if (f.bnd.length && edgeDist(f.bnd, hp) < sliver / 10) { ok = false; break; }
          if (!pointInFace(f, hp)) continue;
          if (h.graze) { ok = false; break; }
          if (h.t < sliver / 10) A.refuse('degenerate', { at: 'boundary' });
          n++;
        }
        if (!ok) break;
      }
      if (ok) return n % 2 === 1;
    }
    return A.refuse('degenerate', { at: 'ray' });
  }

  // ---------------------------------------------------------------- 2. intersection curves, cut to the parts inside both faces
  const clipCache = new Map();
  /** The parts of a carrier inside a face: [[lo, hi]] in the carrier's parameter (parts lying ON the face's boundary are left out). */
  function clip(cr, f) {
    const key = cr + ':' + f.id;
    if (clipCache.has(key)) return clipCache.get(key);
    const K = CR[cr], c = K.c, closed = closedC(c), sc = scaleOf(c), evs = [], own = [], out = [], frec = US[f.u].rec;
    // a line through a cone's apex: the apex is where it enters the nappe (the surface is singular there; it becomes a vertex)
    // an event is PLAIN (y = 1) when it is one crossing, not a touch, of one boundary piece away from that piece's ends: there the
    // carrier goes from inside the face to outside or back, and nothing else can be true (0.12 KRN.1 phase 3, the check below)
    if (frec.kind === 'cone' && c.kind === 'line' && A.cdist(c, frec.o) <= eps) evs.push([A.cparam(c, frec.o), 0]);
    for (const b of f.bnd) {
      if (b.cr === cr) { own.push(b); evs.push([b.lo, 0], [b.hi, 0]); continue; }
      const bs = scaleOf(CR[b.cr].c);
      for (const x of crossCarriers(cr, b.cr)) {
        const te = A.inRange(CR[b.cr].c, x.t2, b.lo, b.hi, eps / bs);
        if (te !== null) evs.push([x.t1, !x.tangent && (te - b.lo) * bs >= sliver / 10 && (b.hi - te) * bs >= sliver / 10 ? 1 : 0]);
      }
    }
    if (closed) for (const e of evs) e[0] = mod(e[0]);
    evs.sort((a, b) => a[0] - b[0]);
    const ts = [], plain = [];
    evs.forEach((e, i) => { if (i === 0 || (e[0] - evs[i - 1][0]) * sc > eps) { ts.push(e[0]); plain.push(e[1]); } else plain[plain.length - 1] = 0; });
    if (closed && ts.length > 1 && (ts[0] + TAU - ts[ts.length - 1]) * sc <= eps) { ts.pop(); plain.pop(); plain[0] = 0; }
    /** Is the piece lo … hi inside the face: true | false, or null where that is not asked (it lies on the face's own boundary, or on a cone's other nappe). */
    const test = (lo, hi) => {
      if ((hi - lo) * sc < sliver) A.refuse('sliver', { at: 'cut' });
      const m = (lo + hi) / 2;
      if (own.some((b) => A.inRange(c, m, b.lo, b.hi, 0) !== null)) return null;
      const p = A.cpoint(c, m);
      if (A.sdist(frec, p) > 100 * eps) return null;   // the other nappe of a cone
      if (f.bnd.length && edgeDist(f.bnd, p) < sliver / 10) A.refuse('sliver', { at: 'cut' });
      if (boxHas(f.box, p, eps * 10) && pointInFace(f, p)) { out.push([lo, hi]); return true; }
      return false;
    };
    if (!ts.length) { if (closed) test(0, TAU); } else {
      const inside = [];
      for (let i = 0; i + 1 < ts.length; i++) inside.push(test(ts[i], ts[i + 1]));
      if (closed) inside.push(test(ts[ts.length - 1], ts[0] + TAU));
      // the consistency check: across a plain crossing of the face's boundary the carrier changes sides. Two pieces on one side of
      // it (so also: an odd number of plain crossings round a closed carrier, or an open carrier that is inside the face before
      // its first crossing or after its last) mean a crossing was missed or a piece was classified wrongly: refused, never built on.
      const m = inside.length;
      for (let i = 0; i < ts.length; i++) {
        if (!plain[i]) continue;
        const before = closed ? inside[(i + m - 1) % m] : i ? inside[i - 1] : false, after = closed ? inside[i % m] : i < m ? inside[i] : false;
        if (before !== null && after !== null && before === after) A.refuse('zero_parity', { at: 'clip' });
      }
    }
    clipCache.set(key, out);
    return out;
  }
  for (const [fa, fb, ss] of pairs) for (const c of ss.curves) {
    const cr = carrierOf(c), cc = CR[cr].c, closed = closedC(cc), sc = scaleOf(cc), IA = clip(cr, fa);
    if (!IA.length) continue;
    const IB = clip(cr, fb);
    for (const x of IA) for (const y0 of IB) for (const sh of closed ? [-TAU, 0, TAU] : [0]) {
      const lo = Math.max(x[0], y0[0] + sh), hi = Math.min(x[1], y0[1] + sh);
      if ((hi - lo) * sc <= eps) continue;
      if ((hi - lo) * sc < sliver) A.refuse('sliver', { at: 'cut' });
      const l0 = closed ? mod(lo) : lo, h0 = l0 + (hi - lo);
      addSrc(cr, l0, h0, [fa.u, fb.u]);
      addEvent(cr, l0, vertexAt(A.cpoint(cc, l0)));
      if (!(closed && hi - lo >= TAU - 1e-12)) addEvent(cr, h0, vertexAt(A.cpoint(cc, h0)));
      US[fa.u].active = US[fb.u].active = true;
    }
  }
  // on every surface that is cut or shared: crossings between its carriers are vertices on both
  const onSurf = US.map(() => new Set());
  CR.forEach((K, i) => { for (const s of K.src) for (const u of s.us) if (US[u].active) onSurf[u].add(i); });
  const donePair = new Set();
  for (const set of onSurf) {
    const list = [...set];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const i = list[a], j = list[b], key = i + ':' + j;
      if (donePair.has(key) || !boxMeet(CR[i].box, CR[j].box, eps * 10)) continue;
      donePair.add(key);
      for (const x of crossCarriers(i, j)) {
        if (!covered(i, x.t1) || !covered(j, x.t2)) continue;
        const v = vertexAt(x.p);
        addEvent(i, x.t1, v); addEvent(j, x.t2, v);
      }
    }
  }

  // ---------------------------------------------------------------- atoms: the pieces of each carrier between vertices
  const ATOMS = [];
  CR.forEach((K, cr) => {
    const closed = closedC(K.c), sc = scaleOf(K.c), evs = [...K.ev].map(([v, t]) => ({ v, t })).sort((a, b) => a.t - b.t);
    K.atoms = [];
    const put = (a, b, hi) => {
      const m = (a.t + hi) / 2, us = new Set();
      for (const s of K.src) if (A.inRange(K.c, m, s.lo, s.hi, 0) !== null) for (const u of s.us) us.add(u);
      if (!us.size) return;
      if ((hi - a.t) * sc < sliver) A.refuse('sliver', { at: 'edge' });
      const atom = { id: ATOMS.length, cr, lo: a.t, hi, v0: a.v, v1: b.v, us, box: curveBox(K.c, a.t, hi), he: [], clear: new Map() };
      ATOMS.push(atom); K.atoms.push(atom);
    };
    for (let i = 0; i + 1 < evs.length; i++) put(evs[i], evs[i + 1], evs[i + 1].t);
    if (closed && evs.length) put(evs[evs.length - 1], evs[0], evs[0].t + TAU);
  });
  const atomsOn = US.map(() => []);
  for (const a of ATOMS) for (const u of a.us) atomsOn[u].push(a);
  /** The atoms a boundary piece is made of, in the order the piece is walked. */
  const atomsOf = (b) => {
    const K = CR[b.cr], list = [];
    for (const a of K.atoms) { const m = (a.lo + a.hi) / 2; if (A.inRange(K.c, m, b.lo, b.hi, 0) !== null) list.push({ a, at: A.inRange(K.c, m, b.lo, b.hi, 0) }); }
    list.sort((x, y) => (x.at - y.at) * b.dir);
    return list.map((x) => x.a);
  };

  // ---------------------------------------------------------------- 3. classify
  const startOf = (h) => (h.dir > 0 ? h.a.v0 : h.a.v1), endOf = (h) => (h.dir > 0 ? h.a.v1 : h.a.v0);
  const tanAt = (h, atEnd) => { const c = CR[h.a.cr].c, t = (h.dir > 0) === atEnd ? h.a.hi : h.a.lo; return V.mul(V.norm(A.cderiv(c, t)), h.dir); };
  /** A point on surface u a clear distance to the left (side 1) or right (−1) of the atom's middle; left = normal × direction. */
  function sideSample(u, atom, side, among) {
    const rec = US[u].rec, c = CR[atom.cr].c, t = (atom.lo + atom.hi) / 2, m = A.cpoint(c, t);
    let d = atom.clear.get(u);
    if (d === undefined) {
      d = Infinity;
      for (const o of among) { if (o === atom || !boxHas(o.box, m, d)) continue; d = Math.min(d, A.segDist(CR[o.cr].c, o.lo, o.hi, m)); }
      atom.clear.set(u, d);
    }
    let delta = Math.min(0.01 * size, d / 4);
    if (c.kind === 'circle' || c.kind === 'ellipse') delta = Math.min(delta, Math.min(c.a, c.b) ** 2 / Math.max(c.a, c.b) / 4);
    if (c.kind === 'ssi') {
      // a quarter of the curve's own radius of curvature there (|C'|³ / |C' × C''|, C'' by a central difference of the derivative)
      const h = 1e-4, d1 = A.cderiv(c, t), d2 = V.mul(V.sub(A.cderiv(c, t + h), A.cderiv(c, t - h)), 1 / (2 * h)), k = V.len(V.cross(d1, d2));
      if (k > 1e-300) delta = Math.min(delta, V.len(d1) ** 3 / k / 4);
    }
    if (rec.kind === 'cylinder' || rec.kind === 'sphere' || rec.kind === 'torus') delta = Math.min(delta, rec.r / 4);
    if (rec.kind === 'cone') delta = Math.min(delta, A.chart(rec, m)[1] * Math.sin(rec.a) / 4);
    if (!(delta > sliver)) A.refuse('sliver', { at: 'side' });
    const w = V.norm(V.cross(A.normalAt(rec, m), A.cderiv(c, t)));
    return A.project(rec, V.add(m, V.mul(w, delta * side)));
  }
  const R = op === 'union' ? (x, y) => x || y : op === 'intersect' ? (x, y) => x && y : (x, y) => x && !y;
  /** Has the result a face at q on surface u, and facing which way: 1 (the surface's normal), −1, or 0 (none). */
  function status(u, q, seen = null) {
    const above = [false, false], below = [false, false];
    for (const k of [0, 1]) {
      let on = null;
      for (const f of US[u].faces) if (f.k === k && boxHas(f.box, q, eps * 10) && pointInFace(f, q)) { on = f; break; }
      if (on) { above[k] = on.outc < 0; below[k] = on.outc > 0; } else above[k] = below[k] = pointInSolid(k, q);
      if (seen) seen[k] = on;
    }
    const ra = R(above[0], above[1]), rb = R(below[0], below[1]);
    return rb && !ra ? 1 : ra && !rb ? -1 : 0;
  }
  /** The input faces a result face on a shared surface is made of (0.12 phase 3c): at each of its boundary pieces, the faces of
   *  either solid that the sample on the face's side lies on and that face the way the result does (a subtracted solid's face
   *  faces the other way: it is the wall the cut leaves). Solid 0's first, each in the order met. */
  function sourcesOf(f) {
    const out = [[], []], has = new Set();
    for (const L of f.loops) for (const h of L) {
      const on = h.on;
      if (!on) continue;
      for (const k of [0, 1]) { const g = on[k]; if (!g || has.has(g)) continue; if (g.outc * (k === 1 && op === 'subtract' ? -1 : 1) !== f.sign) continue; has.add(g); out[k].push({ solid: g.k, face: g.i }); }
    }
    return out[0].concat(out[1]);
  }
  const RF = [];   // result faces: { u, sign, loops: [[{ a: atom, dir }]], from }
  const he = (atom, dir, sign, u, on = null) => { const h = { a: atom, dir, sign, u, on }; atom.he.push(h); return h; };
  US.forEach((s, u) => {
    if (!s.active) {
      // faces the other solid never touches: kept or dropped whole
      for (const f of s.faces) {
        let q;
        if (!f.bnd.length) q = A.at(s.rec, 0.3, 0.2);
        else { const b = f.bnd[0], mine = f.bnd.flatMap(atomsOf); q = sideSample(u, atomsOf(b)[0], b.dir * f.outc, mine); }
        const inOther = boxMeet(f.box, sbox[1 - f.k], eps * 10) && pointInSolid(1 - f.k, q);
        const keep = f.k === 0 ? (op === 'intersect' ? inOther : !inOther) : (op === 'union' ? !inOther : inOther), flip = f.k === 1 && op === 'subtract';
        if (!keep) continue;
        const sign = flip ? -f.outc : f.outc;
        const loops = f.loops.map((L) => { const hs = L.flatMap((b) => atomsOf(b).map((a) => ({ a, dir: b.dir }))); return (flip ? hs.reverse().map((h) => ({ a: h.a, dir: -h.dir })) : hs).map((h) => he(h.a, h.dir, sign, u)); });
        RF.push({ u, sign, loops, from: { solid: f.k, face: f.i }, whole: f });
      }
      return;
    }
    const among = atomsOn[u], hes = { 1: [], '-1': [] };
    for (const atom of among) {
      const onL = [null, null], onR = [null, null];
      const sl = status(u, sideSample(u, atom, 1, among), onL), sr = status(u, sideSample(u, atom, -1, among), onR);
      if (sl === sr) continue;
      if (sl) hes[sl].push(he(atom, sl > 0 ? 1 : -1, sl, u, onL));
      if (sr) hes[sr].push(he(atom, sr > 0 ? -1 : 1, sr, u, onR));
    }
    for (const sign of [1, -1]) if (hes[sign].length) for (const loops of group(u, sign, trace(u, sign, hes[sign]))) RF.push({ u, sign, loops, from: null });
  });

  // ---------------------------------------------------------------- 4. loops, faces
  function trace(u, sign, list) {
    const rec = US[u].rec, from = new Map(), used = new Set(), loops = [];
    for (const h of list) { const v = startOf(h); if (!from.has(v)) from.set(v, []); from.get(v).push(h); }
    for (const h0 of list) {
      if (used.has(h0)) continue;
      const loop = [h0];
      used.add(h0);
      let cur = h0;
      for (let guard = 0; guard <= list.length; guard++) {
        const v = endOf(cur), cands = (from.get(v) || []).filter((h) => h === h0 || !used.has(h));
        if (!cands.length) A.refuse('topology', { at: 'open' });
        let next = cands[0];
        if (cands.length > 1) {
          if (rec.kind === 'cone' && V.dist(VP[v], rec.o) <= eps * SNAP) A.refuse('apex', { at: 'vertex' });   // no normal at the apex to order them by
          // the face is on the left: the next edge is the first one clockwise from the way back, seen from outside
          const n = V.mul(A.normalAt(rec, VP[v]), sign), back = V.mul(tanAt(cur, true), -1);
          const ang = cands.map((h) => { const d = tanAt(h, false); return mod(Math.atan2(V.dot(V.cross(d, back), n), V.dot(d, back)) - 1e-9) + 1e-9; });
          const order = cands.map((_, i) => i).sort((a, b) => ang[a] - ang[b]);
          if (ang[order[1]] - ang[order[0]] < 1e-6) A.refuse('tangent', { at: 'vertex' });
          next = cands[order[0]];
        }
        if (next === h0) break;
        used.add(next); loop.push(next); cur = next;
      }
      loops.push(loop);
    }
    return loops;
  }
  /** Loops of one surface and one facing → faces: [[loop]]. */
  function group(u, sign, loops) {
    if (loops.length < 2) return loops.length ? [loops] : [];
    const rec = US[u].rec, par = loops.map((_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const bnd = [];
    loops.forEach((L, li) => { for (const h of L) bnd.push({ cr: h.a.cr, lo: h.a.lo, hi: h.a.hi, dir: h.dir, loop: li, box: h.a.box }); });
    const mine = loops.map((_, li) => bnd.filter((b) => b.loop === li));
    // on a torus two loops can bound two different regions between them (the inner and the outer band between two circles): a walk
    // the short way may run outside the face, so the walks the long way round the tube and round the axis are taken too (every pair
    // a walk finds inside a face is a true pair)
    for (let li = 1; li < loops.length; li++) for (const variant of rec.kind === 'torus' ? [0, 1, 2, 3] : [0]) {
      let done = false;
      for (let k = 0; k < 48 && !done; k++) {
        const bs = mine[li][(k * 3) % mine[li].length], bt = mine[0][(k * 5) % mine[0].length], cs = CR[bs.cr].c, ct = CR[bt.cr].c;
        const p = A.cpoint(cs, bs.lo + (bs.hi - bs.lo) * FRACS[k % FRACS.length]), g = A.cpoint(ct, bt.lo + (bt.hi - bt.lo) * FRACS[(k * 3 + 1) % FRACS.length]);
        let xs;
        try { xs = crossings(rec, sign, pathLegs(rec, p, g, cs.kind === 'line', ct.kind === 'line', k, variant), bnd); } catch (e) { if (e === RETRY) continue; throw e; }
        if (xs.length < 2 || xs[0].s > sliver / 10 || xs[0].b !== bs || xs[xs.length - 1].b !== bt) continue;
        let okWalk = true;
        for (let i = 0; i < xs.length && okWalk; i++) if (xs[i].bad || (i && xs[i].s - xs[i - 1].s < sliver / 10)) okWalk = false;
        if (!okWalk) continue;
        const joins = [];
        let inside = false, cur = -1;
        for (let i = 0; i < xs.length && okWalk; i++) {
          const x = xs[i];
          if (x.enter) { if (inside) okWalk = false; inside = true; cur = x.b.loop; } else if (inside) { joins.push([cur, x.b.loop]); inside = false; } else if (i) okWalk = false;
        }
        if (!okWalk) continue;
        for (const [a, b] of joins) par[find(a)] = find(b);
        done = true;
      }
      if (!done && !variant) A.refuse('degenerate', { at: 'group' });
    }
    const by = new Map();
    loops.forEach((L, li) => { const r = find(li); if (!by.has(r)) by.set(r, []); by.get(r).push(L); });
    return [...by.values()];
  }

  // ---------------------------------------------------------------- 5. the result: edges merged, checked
  if (!RF.length) return { empty: true };
  const usedAtoms = ATOMS.filter((a) => a.he.length), deg = new Map();
  for (const a of usedAtoms) {
    if (a.he.length !== 2 || a.he[0].dir + a.he[1].dir !== 0) A.refuse('topology', { at: 'edge_use', n: a.he.length });
    deg.set(a.v0, (deg.get(a.v0) || 0) + 1); deg.set(a.v1, (deg.get(a.v1) || 0) + 1);
  }
  // pieces of one carrier meeting at a vertex nothing else uses: one edge
  const chainOf = new Map(), chains = [];
  CR.forEach((K) => {
    const list = K.atoms.filter((a) => a.he.length);
    if (!list.length) return;
    const closed = closedC(K.c), n = list.length;
    const linked = (a, b) => a.v1 === b.v0 && deg.get(a.v1) === 2 && Math.abs((closed ? mod(b.lo - a.hi + Math.PI) - Math.PI : b.lo - a.hi)) * scaleOf(K.c) <= eps * SNAP * 2;
    let start = 0;
    if (closed && n > 1) { start = -1; for (let i = 0; i < n && start < 0; i++) if (!linked(list[(i + n - 1) % n], list[i])) start = i; }
    if (start < 0) {   // a whole closed curve cut only at vertices nothing else uses: one closed edge
      const ch = { id: chains.length, c: K.c, lo: list[0].lo, hi: list[0].lo + TAU, v0: list[0].v0, v1: list[0].v0 };
      chains.push(ch); for (const a of list) chainOf.set(a, ch);
      return;
    }
    let cur = null, prev = null;
    for (let j = 0; j < n; j++) {
      const a = list[(start + j) % n];
      if (cur && j && linked(prev, a)) { cur.hi += a.hi - a.lo; cur.v1 = a.v1; } else { cur = { id: chains.length, c: K.c, lo: a.lo, hi: a.hi, v0: a.v0, v1: a.v1 }; chains.push(cur); }
      chainOf.set(a, cur); prev = a;
    }
  });
  const vmap = new Map(), vertices = [];
  const vnew = (v) => { let i = vmap.get(v); if (i === undefined) { i = vertices.length; vertices.push(VP[v]); vmap.set(v, i); } return i; };
  const edges = chains.map((ch) => ({ c: ch.c, t: [ch.lo, ch.hi], v: [vnew(ch.v0), vnew(ch.v1)] }));
  const smap = new Map(), surfaces = [];
  const faces = RF.map((f) => {
    let s = smap.get(f.u); if (s === undefined) { s = surfaces.length; surfaces.push(US[f.u].rec); smap.set(f.u, s); }
    const loops = f.loops.map((L) => {
      const out = [];
      for (const h of L) { const ce = (chainOf.get(h.a).id + 1) * h.dir; if (!out.length || out[out.length - 1] !== ce) out.push(ce); }
      if (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
      return out;
    });
    return { s, out: f.sign, loops };
  });
  const brep = { v: 1, surfaces, vertices, edges, faces };
  const chk = BR.check(brep);
  if (!chk.ok) A.refuse('topology', { at: 'check', badEdges: chk.badEdges, openLoops: chk.openLoops, genus: chk.genus });
  // a face kept whole whose every edge is still the edge it was (no new vertex on it): its patch and polygon trim can be kept as they are
  const same = RF.map((f, k) => !!f.whole && f.loops.length === f.whole.loops.length && f.loops.every((L, li) => {
    const B0 = f.whole.loops[li], cs = faces[k].loops[li];
    return cs.length === B0.length && B0.every((b) => { const a = chainOf.get(CR[b.cr].atoms.find((x) => x.he.length && A.inRange(CR[b.cr].c, (x.lo + x.hi) / 2, b.lo, b.hi, 0) !== null)); return !!a && Math.abs((a.hi - a.lo) - (b.hi - b.lo)) * scaleOf(a.c) <= eps; });
  }));
  // where each result face came from. A face kept whole: itself. A face rebuilt on a shared surface: the input faces it is made of
  // (sourcesOf): the first is `from`, the rest `also` (a merged face answers to every face it absorbed). Before 0.12 phase 3c `from`
  // was the first face of solid 0 anywhere on that surface, also when the result face lay on another face of that surface.
  const srcs = RF.map((f) => (f.from ? [f.from] : sourcesOf(f)));
  const from = RF.map((f, k) => srcs[k][0] || (() => { const src = US[f.u].faces.find((x) => x.k === 0) || US[f.u].faces[0]; return src ? { solid: src.k, face: src.i } : null; })());
  const also = srcs.map((l) => l.slice(1));
  return { brep, from, also, same, stats: { ...chk, carriers: CR.length, atoms: ATOMS.length, cut: pairs.length } };
}
