/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-fcstd is a standalone library; its notes are codes (the app words them). */
/**
 * shape.js — the solids of a parsed shape file (brep.js) as triangles, with cc-step's geometry and tessellator (0.12
 * ORS4.5). Every edge is turned into points once and both its faces use the same points, so a closed solid stays closed.
 * The result is a faceted mesh: it is not exact.
 *
 *   tessellate(brep, { tol?, place? 3×4 matrix put outside the shape's own }) → { solids: [solid], loose: solid | null, tol, size, notes: Map(code → count), faces, failed }
 *     solid = { positions: number[], indices: number[], surfs: [cc-step exact surface | null per face], triFace: number[],
 *               faces, failed }   — `loose` holds faces that belong to no solid (a surface or an open shell)
 *   edgeLines(brep, { tol? }) → [{ pts: [[x,y,z]…] }] in the order the shape's edges are numbered ("Edge1" first): each
 *               edge once, in the order a depth-first walk of the shape meets it.
 *   faceEdges(brep) → [[edge numbers] per face, "Face1" first]
 */
import * as G from '../step/geom.js';
import { edgePoints, faceTriangles } from '../step/tess.js';
import { mulM, movePoint, moveDir, invert, scaleOf } from './brep.js';

const { sub, add, mul, cross, len, norm } = G.V3;
export const MAX_TRIANGLES = 2000000;
const FLIP_ROUNDS = 600;
const WALLS = new Set(['cylinder', 'cone', 'extrusion', 'revolution']);
const MAX_VISITS = 2000000;

// ---- curves and surfaces as cc-step evaluators ------------------------------------------------------------------------

const axisFrame = (o, x, y) => { const X = norm(x), Y = norm(y); return { o: [...o], x: X, y: Y, z: norm(cross(X, Y)) }; };

/** A curve record → { kind, at(t), range?, period, r? } in the record's own coordinates. `a`, `b`: the edge's range. */
function curveOf(c, a, b, depth = 0) {
  switch (c.t) {
    case 'line': return { ...G.line(c.o, c.d), d: norm(c.d) };
    case 'circle': { const F = { o: [...c.o], x: norm(c.x), y: norm(c.y), z: norm(c.n) }; return G.circle(F, c.r); }
    case 'ellipse': { const F = { o: [...c.o], x: norm(c.x), y: norm(c.y), z: norm(c.n) }; return G.ellipse(F, c.a, c.b); }
    case 'parabola': return { kind: 'conic', period: 0, range: [a, b], at: (t) => add(add(c.o, mul(c.x, c.f > 0 ? t * t / (4 * c.f) : 0)), mul(c.y, t)) };
    case 'hyperbola': return { kind: 'conic', period: 0, range: [a, b], at: (t) => add(add(c.o, mul(c.x, c.a * Math.cosh(t))), mul(c.y, c.b * Math.sinh(t))) };
    case 'bspline': return G.bsplineCurve(c.p, c.P, c.U, c.W);
    case 'trimmed': { const base = curveOf(c.base, c.a, c.b, depth + 1); return { ...base, range: base.period ? base.range : [c.a, c.b] }; }
    case 'offset': {
      const base = curveOf(c.base, a, b, depth + 1);
      const at = (t) => { const h = 1e-6; const T = sub(base.at(t + h), base.at(t - h)); return add(base.at(t), mul(norm(cross(T, c.dir)), c.d)); };
      return { kind: 'conic', period: base.period || 0, range: base.range || [a, b], at };
    }
    default: return null;
  }
}

/** The parameter on a curve nearest a point, by sampling then halving the step (for curves with no inverse of their own). */
function nearestParam(curve, q, range) {
  let [lo, hi] = range;
  const m = 128, span = hi - lo || 1;
  let best = lo, bd = Infinity;
  for (let k = 0; k <= m; k++) { const t = lo + span * k / m, d = len(sub(curve.at(t), q)); if (d < bd) { bd = d; best = t; } }
  let step = span / m;
  for (let i = 0; i < 80 && Math.abs(step) > 1e-13 * Math.abs(span); i++) {
    const p = Math.max(lo, best - step), r = Math.min(hi, best + step);
    const dp = len(sub(curve.at(p), q)), dr = len(sub(curve.at(r), q));
    if (dp < bd && dp <= dr) { bd = dp; best = p; } else if (dr < bd) { bd = dr; best = r; } else step /= 2;
  }
  return best;
}

/** A surface record → a cc-step surface. `reach`: how far unbounded profiles are taken to run (model size). */
function surfaceOf(s, reach, depth = 0) {
  const F = () => axisFrame(s.o, s.x, s.y);
  // the records give their axes outright; a left-handed set (a mirrored face) is kept as written
  const frame = () => ({ o: [...s.o], x: norm(s.x), y: norm(s.y), z: norm(s.z) });
  const profile = (c) => {
    const base = curveOf(c, c.a ?? -reach, c.b ?? reach, depth + 1);
    if (!base) return null;
    if (base.kind === 'line') return { ...base, range: c.t === 'trimmed' ? [c.a, c.b] : [-reach, reach] };
    if (!base.project) { const range = base.range; return { ...base, project: (q) => nearestParam(base, q, range) }; }
    return base;
  };
  switch (s.t) {
    case 'plane': { const f = F(); return G.plane(f); }   // z = Du × Dv, the surface's own normal
    case 'cylinder': return G.cylinder(frame(), s.r);
    case 'cone': return G.cone(frame(), s.r, s.angle);
    case 'sphere': return G.sphere(frame(), s.r);
    case 'torus': return G.torus(frame(), s.R, s.r);
    case 'extrusion': { const c = profile(s.base); return c ? G.extrusion(c, norm(s.d)) : null; }
    case 'revolution': {
      let c = profile(s.base);
      if (!c) return null;
      if (c.kind === 'line') {
        // the first point of the range fixes the meridian: it must not lie on the axis
        const ax = norm(s.d), off = (p) => { const d = sub(p, s.o), h = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]; return len(sub(d, mul(ax, h))); };
        const line = c, ts = [0, 1, -1, reach, -reach].find((t) => off(line.at(t)) > 1e-6 * Math.max(1, reach)) ?? 0;
        c = { ...line, range: [ts, ts + 1] };
      }
      return G.revolution(c, s.o, s.d);
    }
    case 'bspline': return G.bsplineSurface(s.pu, s.pv, s.P, s.U, s.V, s.W);
    case 'trimmed': return surfaceOf(s.base, reach, depth + 1);
    case 'offset': { const b = surfaceOf(s.base, reach, depth + 1); return b ? G.offset(b, s.d) : null; }
    default: return null;
  }
}

/** A surface moved by a location. */
function placedSurface(S, m) {
  if (!m) return S;
  const back = invert(m), k = scaleOf(m);
  return {
    ...S,
    at: (u, v) => movePoint(m, S.at(u, v)),
    project: (q, hint) => S.project(movePoint(back, q), hint),
    singular: (q) => S.singular(movePoint(back, q)),
    scale: S.flat && S.kind === 'plane' ? [k, k] : S.kind === 'extrusion' || S.kind === 'revolution' ? [S.scale[0] * k, S.scale[1] * k] : [S.scale[0] * k, S.scale[1] * k],
    r: S.r === undefined ? undefined : S.r * k,
  };
}

/** The elementary surface of a face as plain numbers in the model's coordinates (what PartCraft keeps with an imported body). */
function exactSurf(rec, m) {
  const k = scaleOf(m), P = (p) => movePoint(m, p), D = (d) => norm(moveDir(m, d));
  if (rec.t === 'trimmed') return exactSurf(rec.base, m);
  if (rec.t === 'plane') return { type: 'plane', n: D(cross(rec.x, rec.y)), o: P(rec.o) };
  if (rec.t === 'cylinder' && rec.r > 0) return { type: 'cylinder', o: P(rec.o), d: D(rec.z), r: rec.r * k };
  if (rec.t === 'sphere' && rec.r > 0) return { type: 'sphere', c: P(rec.o), r: rec.r * k };
  if (rec.t === 'torus' && rec.R > 0 && rec.r > 0) return { type: 'torus', c: P(rec.o), d: D(rec.z), R: rec.R * k, r: rec.r * k };
  if (rec.t === 'cone') {
    const g = Math.tan(rec.angle);
    if (!(Math.abs(g) > 1e-12)) return null;
    const va = -rec.r / g, apex = P(add(rec.o, mul(norm(rec.z), va))), z = D(rec.z);
    return { type: 'cone', o: apex, d: g > 0 ? z : mul(z, -1), k: Math.abs(g) };
  }
  return null;
}

// ---- the topology walk ------------------------------------------------------------------------------------------------

const compose = (a, b) => (a === 'i' || a === 'e' || b === 'i' || b === 'e' ? 'i' : a === b ? '+' : '-');
const matKey = (m) => (m ? m.map((x) => (Math.abs(x) < 1e-9 ? 0 : Math.round(x * 1e8) / 1e8)).join(',') : '');

/** Walks the shape: visit(rec, i, matrix, orientation, chain) → false to stop going into it. */
function walk(brep, visit, base = null) {
  if (!brep.root) return;
  let visits = 0;
  const go = (ref, M, o) => {
    if (++visits > MAX_VISITS) return;
    const rec = brep.shapes[ref.i];
    const m = mulM(M, brep.locations[ref.loc]), oo = compose(o, ref.o);
    if (visit(rec, ref.i, m, oo) === false) return;
    for (const s of rec.subs) go(s, m, oo);
  };
  go(brep.root, base, '+');
}

/** The model's box from its vertices and the control points and circles of its curves. */
function modelSize(brep) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let n = 0;
  const see = (p) => { n++; for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } };
  walk(brep, (rec, i, m) => {
    if (rec.type === 'Ve') see(movePoint(m, rec.p));
    if (rec.type === 'Ed' && rec.curve) {
      const c = brep.curves[rec.curve.c], at = mulM(m, brep.locations[rec.curve.loc]);
      if (c.t === 'circle') for (const s of [c.r, -c.r]) { see(movePoint(at, add(c.o, mul(c.x, s)))); see(movePoint(at, add(c.o, mul(c.y, s)))); }
    }
    if (rec.type === 'Fa') {
      const s = brep.surfaces[rec.surface];
      if (s && s.t === 'sphere') { const at = mulM(m, brep.locations[rec.loc]); for (let k = 0; k < 3; k++) for (const d of [s.r, -s.r]) { const p = [...s.o]; p[k] += d; see(movePoint(at, p)); } }
    }
  });
  const size = n > 1 ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
  return size > 0 ? size : 100;
}

function makeEdgePoints(brep, tol, notes) {
  const cache = new Map();
  const vertex = (ref, m) => movePoint(mulM(m, brep.locations[ref.loc]), brep.shapes[ref.i].p);
  /** The edge's points along its curve's own direction (null for a degenerate edge: a pole or an apex). */
  return (rec, i, m) => {
    const key = i + '|' + matKey(m);
    if (cache.has(key)) return cache.get(key);
    let pts = null;
    const vs = rec.subs.filter((s) => brep.shapes[s.i].type === 'Ve');
    const first = vs.find((s) => s.o === '+') || vs[0], last = vs.find((s) => s.o === '-') || vs[vs.length - 1];
    if (!rec.degenerate && rec.curve) {
      const cr = brep.curves[rec.curve.c], at = mulM(m, brep.locations[rec.curve.loc]);
      let { a, b } = rec.curve;
      const c = curveOf(cr, a, b);
      if (c) {
        const va = first ? vertex(first, m) : movePoint(at, c.at(a)), vb = last ? vertex(last, m) : movePoint(at, c.at(b));
        if (c.kind === 'line') pts = [va, vb];
        else {
          // the edge states its parameter range, so cc-step's sampler is told it instead of projecting the end points
          let calls = 0;
          const local = {
            kind: c.kind, r: c.r === undefined ? undefined : c.r * scaleOf(at), period: c.period, range: [a, b],
            at: (t) => movePoint(at, c.at(t)), project: () => (calls++ === 0 ? a : b),
          };
          const closed = len(sub(va, vb)) <= tol * 1e-3;
          if (c.kind === 'bspline' || c.kind === 'conic') {
            // part of the curve or all of it: sample [a, b] itself
            const w = { ...local, kind: 'bspline', period: 0, range: [a, b] };
            if (closed) { w.project = () => a; pts = edgePoints(w, va, va, true, tol); pts[pts.length - 1] = vb; } else pts = edgePoints(w, va, vb, true, tol);
          } else pts = edgePoints(local, va, vb, true, tol);
        }
      }
    }
    if (!pts && !rec.degenerate && first && last) { pts = [vertex(first, m), vertex(last, m)]; notes.set('ccfc.note.curve_chord', (notes.get('ccfc.note.curve_chord') || 0) + 1); }
    cache.set(key, pts);
    return pts;
  };
}

/** One wire's oriented edges chained head to tail → the loop's points, with where a seam's second pass begins. */
function wireLoop(items, tol) {
  // items: [{ key, pts }] in the loop's direction, in the order the file lists them
  const rest = items.slice(), out = [], seen = new Map();
  let seam2 = -1;
  const near = (p, q) => len(sub(p, q));
  let cur = rest.shift();
  while (cur) {
    if (seen.has(cur.key) && seam2 < 0) seam2 = Math.max(0, out.length - 1);
    seen.set(cur.key, true);
    for (let k = out.length ? 1 : 0; k < cur.pts.length; k++) out.push(cur.pts[k]);
    if (!rest.length) break;
    const end = cur.pts[cur.pts.length - 1];
    // the next edge starts where this one ends: the next listed when it does, else any that does (not straight back along itself)
    let best = -1, bd = Infinity;
    for (let k = 0; k < rest.length; k++) {
      const d = near(rest[k].pts[0], end) + (rest[k].key === cur.key ? tol * 1e-2 : 0) + k * tol * 1e-9;
      if (d < bd) { bd = d; best = k; }
    }
    cur = rest.splice(best, 1)[0];
  }
  if (out.length > 1 && near(out[0], out[out.length - 1]) <= tol * 1e-2) out.pop();
  return { pts: out, seam2 };
}

export function tessellate(brep, { tol = null, place = null } = {}) {
  const size = modelSize(brep);
  if (tol === null) tol = Math.max(size * 4e-4, 1e-4);
  const notes = new Map();
  const note = (k) => notes.set(k, (notes.get(k) || 0) + 1);
  const edgeAt = makeEdgePoints(brep, tol, notes);
  const surfCache = new Map();
  const solids = [];
  let loose = null, triangles = 0, faces = 0, failed = 0;
  const newSolid = () => ({ positions: [], indices: [], surfs: [], triFace: [], faces: 0, failed: 0 });

  const addFace = (rec, i, m, o, into) => {
    into.faces++; faces++;
    const srec = brep.surfaces[rec.surface];
    const sm = mulM(m, brep.locations[rec.loc]);
    const loops = [];
    for (const wref of rec.subs) {
      const w = brep.shapes[wref.i];
      if (w.type !== 'Wi' || wref.o === 'i' || wref.o === 'e') continue;
      const wm = mulM(m, brep.locations[wref.loc]), wo = compose(o, wref.o);
      const items = [];
      for (const eref of w.subs) {
        const e = brep.shapes[eref.i];
        if (e.type !== 'Ed' || eref.o === 'i' || eref.o === 'e') continue;
        const em = mulM(wm, brep.locations[eref.loc]);
        const pts = edgeAt(e, eref.i, em);
        if (!pts) continue;
        items.push({ key: eref.i + '|' + matKey(em), pts: compose(wo, eref.o) === '-' ? pts.slice().reverse() : pts });
      }
      if (!items.length) continue;
      const loop = wireLoop(items, tol);
      if (loop.pts.length >= 2) loops.push({ pts: loop.pts, outer: false, dir: 1, seam2: loop.seam2 });
    }
    let S = null;
    if (srec) {
      try {
        let base = surfCache.get(rec.surface);
        if (base === undefined) { base = surfaceOf(srec, size * 2); surfCache.set(rec.surface, base); }
        S = base && placedSurface(base, sm);
      } catch { S = null; }
    }
    let r = null;
    // on walls, flips run until none is left: with cc-step's usual dozen rounds a wide, low cylinder keeps long triangles
    // that cut across the curve and fold over each other (its area several times the true one). Only there: on spline faces
    // the extra flips can leave an edge that three triangles use
    if (S) { try { r = faceTriangles(S, loops, { sameSense: o !== '-', tol, flipRounds: WALLS.has(S.kind) ? FLIP_ROUNDS : 12 }); } catch { r = null; } }
    if (!r || !r.tris.length) { into.failed++; failed++; note(S ? 'ccfc.note.face_failed' : 'ccfc.note.face_surface'); return; }
    for (const n of r.notes) note(n);
    const base = into.positions.length / 3, fi = into.surfs.length;
    for (const p of r.pos) into.positions.push(p[0], p[1], p[2]);
    for (const t of r.tris) { into.indices.push(base + t[0], base + t[1], base + t[2]); into.triFace.push(fi); }
    into.surfs.push(srec ? exactSurf(srec, sm) : null);
    triangles += r.tris.length;
    if (triangles > MAX_TRIANGLES) throw Object.assign(new Error('ccfc.err.too_many_triangles'), { code: 'ccfc.err.too_many_triangles', vars: { max: MAX_TRIANGLES } });
  };

  // a crafted file can name each level twice over: the walk is counted, not only the file
  let visits = 0;
  const step = () => { if (++visits > MAX_VISITS) throw Object.assign(new Error('ccfc.err.shape_bad'), { code: 'ccfc.err.shape_bad', vars: { what: 'too many parts' } }); };
  const faceWalk = (ref, M, o, into, depth = 0) => {
    step();
    if (depth > 64) return;
    const rec = brep.shapes[ref.i];
    const m = mulM(M, brep.locations[ref.loc]), oo = compose(o, ref.o);
    if (oo === 'i') return;
    if (rec.type === 'Fa') { addFace(rec, ref.i, m, oo, into); return; }
    for (const s of rec.subs) faceWalk(s, m, oo, into, depth + 1);
  };
  const solidWalk = (ref, M, o, depth) => {
    step();
    if (depth > 64) return;
    const rec = brep.shapes[ref.i];
    const m = mulM(M, brep.locations[ref.loc]), oo = compose(o, ref.o);
    if (rec.type === 'So') { const s = newSolid(); for (const sub2 of rec.subs) faceWalk(sub2, m, oo, s); solids.push(s); return; }
    if (rec.type === 'Co' || rec.type === 'CS') { for (const s of rec.subs) solidWalk(s, m, oo, depth + 1); return; }
    if (rec.type === 'Sh' || rec.type === 'Fa') { loose ||= newSolid(); faceWalk(ref, M, o, loose); }
  };
  if (brep.root) solidWalk(brep.root, place, '+', 0);
  return { solids, loose, tol, size, notes, faces, failed };
}

/** The shape's edges in their numbered order, as points. */
export function edgeLines(brep, { tol = null, place = null } = {}) {
  if (tol === null) tol = Math.max(modelSize(brep) * 4e-4, 1e-4);
  const edgeAt = makeEdgePoints(brep, tol, new Map());
  const out = [], seen = new Set();
  walk(brep, (rec, i, m) => {
    if (rec.type !== 'Ed') return true;
    const key = i + '|' + matKey(m);
    if (!seen.has(key)) { seen.add(key); out.push({ key, pts: edgeAt(rec, i, m) }); }
    return false;
  }, place);
  return out;
}

/** For each face ("Face1" first): the numbers (1-based, "EdgeN") of its edges. */
export function faceEdges(brep) {
  const num = new Map();
  walk(brep, (rec, i, m) => {
    if (rec.type !== 'Ed') return true;
    const key = i + '|' + matKey(m);
    if (!num.has(key)) num.set(key, num.size + 1);
    return false;
  });
  const out = [], seen = new Set();
  walk(brep, (rec, i, m) => {
    if (rec.type !== 'Fa') return true;
    const key = i + '|' + matKey(m);
    if (seen.has(key)) return false;
    seen.add(key);
    const list = [];
    for (const wref of rec.subs) {
      const w = brep.shapes[wref.i], wm = mulM(m, brep.locations[wref.loc]);
      if (w.type !== 'Wi') continue;
      for (const eref of w.subs) { const n = num.get(eref.i + '|' + matKey(mulM(wm, brep.locations[eref.loc]))); if (n && !list.includes(n)) list.push(n); }
    }
    out.push(list);
    return false;
  });
  return out;
}
