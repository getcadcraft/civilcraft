/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; the app words the report. */
/**
 * to3dm.js — cc-nurbs (MW.948): a Surfaces patch set as the plain objects cc-3dm's write3dm (3dm/write.js) takes: curves and
 * untrimmed surfaces as they are, a trimmed surface as a one-face B-rep with its holes, a solid as one B-rep whose faces share
 * edges where their boundaries meet point for point. DOM-free; imports no writer, so each app hands the result to its own.
 *
 *   to3dm(doc) → { objects, report: { surfaces, curves, breps, holes, solids, openEdges } }
 *
 * Surfaces and curves are written with their own control points and knots. A trim loop is a polygon in (u, v) here as in
 * trim.js, and its 3D edges run straight between points of the surface; the edge's stated tolerance is how far that stands
 * off the surface. A side of the patch itself is written as the surface's own exact edge curve.
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as SO from './solid.js';
import * as V from './vec.js';

const curveOut = (c) => ({ kind: 'nurbs', deg: c.deg, knots: c.knots.slice(), cvs: c.cvs.map((p) => p.slice()), w: c.w ? c.w.slice() : null });
const surfOut = (s) => ({ kind: 'nurbs', degU: s.degU, degV: s.degV, knotsU: s.knotsU.slice(), knotsV: s.knotsV.slice(), cvs: s.cvs.map((r) => r.map((p) => p.slice())), w: s.w ? s.w.map((r) => r.slice()) : null });
const line2 = (a, b) => ({ kind: 'line', a: [a[0], a[1]], b: [b[0], b[1]], t: [0, 1], dim: 2 });
const line3 = (a, b) => ({ kind: 'line', a, b, t: [0, Math.max(1e-9, V.dist(a, b))] });
const polyline = (pts) => ({ kind: 'nurbs', deg: 1, knots: [0, ...pts.map((_, i) => i), pts.length - 1], cvs: pts, w: null });
const reversed = (c) => {
  if (c.kind === 'line') return { ...c, a: c.b, b: c.a };
  const a = c.knots[0], b = c.knots[c.knots.length - 1];
  return { ...c, knots: c.knots.map((k) => a + b - k).reverse(), cvs: c.cvs.slice().reverse(), w: c.w ? c.w.slice().reverse() : null };
};

/** The boundary of one face as runs of points: the patch's own sides (exact curves) and each trim polygon segment. */
function faceLoops(s, trim) {
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  const at = ([u, v]) => S.point(s, u, v);
  const seg = (p, q) => ({ uv: line2(p, q), from: at(p), to: at(q), mid: at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), curve: null });
  const loops = [];
  if (trim && trim.outer) loops.push({ outer: true, parts: trim.outer.map((p, i) => seg(p, trim.outer[(i + 1) % trim.outer.length])) });
  else {
    const side = (p, q, dir, t, back, iso) => {
      const c = curveOut(S.isoCurve(s, dir, t));
      return { uv: line2(p, q), from: at(p), to: at(q), mid: at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), curve: back ? reversed(c) : c, iso };
    };
    loops.push({ outer: true, parts: [
      side([ua, va], [ub, va], 'v', va, false, 4), side([ub, va], [ub, vb], 'u', ub, false, 5),
      side([ub, vb], [ua, vb], 'v', vb, true, 6), side([ua, vb], [ua, va], 'u', ua, true, 3),
    ] });
  }
  for (const h of (trim && trim.holes) || []) loops.push({ outer: false, parts: h.map((p, i) => seg(p, h[(i + 1) % h.length])) });
  return loops;
}

/** A flat four-point patch: (u, v) is then an affine map of space, so a curve in the plane has an exact (u, v) curve. → the map, or null. */
function flatMap(s, eps) {
  if (s.degU !== 1 || s.degV !== 1 || s.cvs.length !== 2 || s.cvs[0].length !== 2 || (s.w && s.w.flat().some((w) => w !== s.w[0][0]))) return null;
  const [[o, b], [a, d]] = s.cvs, x = V.sub(a, o), y = V.sub(b, o);
  if (V.dist(V.add(a, y), d) > eps) return null;
  const xx = V.dot(x, x), xy = V.dot(x, y), yy = V.dot(y, y), det = xx * yy - xy * xy;
  if (!(det > 0)) return null;
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  return (p) => { const q = V.sub(p, o), qx = V.dot(q, x), qy = V.dot(q, y); return [ua + (ub - ua) * (qx * yy - qy * xy) / det, va + (vb - va) * (qy * xx - qx * xy) / det]; };
}

/** The nearest parameter of p on c: dense samples, then a ternary search between the best one's neighbors. A single Newton start
 *  can settle on a far point of a circle, so it is not used here. */
function nearest(c, p) {
  const [a, b] = C.domain(c), n = 64 * Math.max(1, c.cvs.length - c.deg), h = (b - a) / n;
  const d = (u) => V.dist(C.point(c, u), p);
  let best = a, bd = d(a);
  for (let i = 1; i <= n; i++) { const u = i === n ? b : a + h * i, x = d(u); if (x < bd) { best = u; bd = x; } }
  let lo = Math.max(a, best - h), hi = Math.min(b, best + h);
  for (let i = 0; i < 60; i++) { const m = lo + (hi - lo) / 3, q = hi - (hi - lo) / 3; if (d(m) < d(q)) hi = q; else lo = m; }
  const u = (lo + hi) / 2, x = d(u);
  return x < bd ? { u, d: x } : { u: best, d: bd };
}

/** A trim polygon that runs once round a closed edge curve of the body (a cap's rim on a wall's end circle) is that one edge. */
function onClosed(s, part, rims, eps) {
  const pts = part.parts.map((p) => p.from);
  for (const rim of rims) {
    const c = rim.nurbs, [a, b] = C.domain(c);
    const k = pts.findIndex((p) => V.dist(p, rim.start) <= eps * 10);
    if (k < 0) continue;
    let near = true;
    for (const p of pts) { const r = nearest(c, p); if (r.d > eps * 100) { near = false; break; } }
    if (!near) continue;
    const next = nearest(c, pts[(k + 1) % pts.length]).u, rev = next - a > (b - a) / 2;
    const map = flatMap(s, eps * 100);
    let uv;
    if (map) {
      const h = { kind: 'nurbs', deg: c.deg, knots: c.knots.slice(), cvs: c.cvs.map(map), w: c.w ? c.w.slice() : null };
      uv = rev ? reversed(h) : h;
    } else {
      const loop = part.parts.map((p) => p.uv.a);
      uv = polyline([...loop.slice(k), ...loop.slice(0, k), loop[k]]);
    }
    return { rim, uv, rev };
  }
  return null;
}

/** Faces → { vertices, edges, surfaces, faces } for write3dm; faces that meet point for point share their edges. */
function brepOf(faces, eps, report) {
  const vertices = [], grid = new Map();
  const cell = (p) => p.map((x) => Math.floor(x / (eps * 4)));
  const vertex = (p) => {
    const c = cell(p);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      for (const id of grid.get((c[0] + i) + ',' + (c[1] + j) + ',' + (c[2] + k)) || []) if (V.dist(vertices[id].p, p) <= eps) return id;
    }
    const id = vertices.push({ p: p.slice(), tol: eps }) - 1, key = c.join(',');
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(id);
    return id;
  };
  const edges = [], byEnds = new Map(), surfaces = [], out = [];
  const all = faces.map((f) => faceLoops(f.surface, f.trim));
  // the closed sides of whole patches: exact circles and the like a neighbour's polygon may run along
  const rims = [];
  for (const loops of all) for (const l of loops) for (const part of l.parts) {
    if (!part.curve || part.curve.kind !== 'nurbs' || V.dist(part.from, part.to) > eps || V.dist(part.mid, part.from) <= eps * 10) continue;
    rims.push({ nurbs: C.cleanCurve({ deg: part.curve.deg, knots: part.curve.knots, cvs: part.curve.cvs, w: part.curve.w }), start: part.from, mid: part.mid, curve: part.curve });
  }
  const rimEdge = (rim) => {
    if (rim.edge === undefined) {
      const a = vertex(rim.start), m = vertex(rim.mid), key = a + ':' + a + ':' + m;
      let e = byEnds.get(key);
      if (e === undefined) { e = edges.push({ curve: rim.curve, vi: [a, a], tol: eps, uses: 0 }) - 1; byEnds.set(key, e); }
      rim.edge = e;
    }
    return rim.edge;
  };
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    const si = surfaces.push(surfOut(f.surface)) - 1;
    const loops = all[fi].map((l) => {
      const trims = [];
      const whole = l.parts.length > 8 && !l.parts[0].curve ? onClosed(f.surface, l, rims, eps) : null;
      if (whole) {
        const e = rimEdge(whole.rim), v = edges[e].vi[0];
        edges[e].uses++;
        if (!l.outer) report.holes++;
        return { outer: l.outer, trims: [{ curve: whole.uv, edge: e, vertices: [v, v], rev: whole.rev, iso: 0, tol: eps }] };
      }
      // a lone face's polygon loop has no neighbor to share with: one closed edge, not one per segment
      if (faces.length === 1 && l.parts.length > 2 && !l.parts[0].curve) {
        const pts = [...l.parts.map((p) => p.from), l.parts[0].from], uv = [...l.parts.map((p) => p.uv.a), l.parts[0].uv.a];
        const v = vertex(pts[0]), tol = Math.max(eps, ...l.parts.map((p) => V.dist(p.mid, V.lerp(p.from, p.to, 0.5)) * 1.5));
        const e = edges.push({ curve: polyline(pts), vi: [v, v], tol, uses: 1 }) - 1;
        if (!l.outer) report.holes++;
        return { outer: l.outer, trims: [{ curve: polyline(uv), edge: e, vertices: [v, v], rev: false, iso: 0, tol }] };
      }
      for (const part of l.parts) {
        const a = vertex(part.from), b = vertex(part.to), m = vertex(part.mid);
        if (a === b && m === a) {   // a side that is one point (a pole)
          trims.push({ curve: part.uv, edge: -1, vertices: [a, a], rev: false, iso: part.iso || 0, tol: eps });
          continue;
        }
        const key = (a < b ? a + ':' + b : b + ':' + a) + ':' + m;
        let e = byEnds.get(key);
        // an edge takes two trims; a third face at the same place starts an edge of its own
        if (e === undefined || edges[e].uses > 1) {
          const curve = part.curve || line3(part.from, part.to);
          const dev = part.curve ? 0 : V.dist(part.mid, V.lerp(part.from, part.to, 0.5));
          e = edges.push({ curve, vi: [a, b], tol: Math.max(eps, dev * 1.5), uses: 0 }) - 1;
          byEnds.set(key, e);
        }
        edges[e].uses++;
        const rev = a === b ? false : edges[e].vi[0] !== a;
        trims.push({ curve: part.uv, edge: e, vertices: [a, b], rev, iso: part.iso || 0, tol: Math.max(eps, edges[e].tol) });
      }
      if (!l.outer) report.holes++;
      return { outer: l.outer, trims };
    });
    out.push({ surface: si, rev: !!f.rev, loops });
  }
  report.openEdges += edges.filter((e) => e.uses === 1).length;
  // only the vertices an edge or a pole uses (the midpoints looked up to tell edges apart are not vertices)
  const used = new Map(), keep = (v) => { if (!used.has(v)) used.set(v, used.size); return used.get(v); };
  for (const e of edges) e.vi = e.vi.map(keep);
  for (const f of out) for (const l of f.loops) for (const t of l.trims) t.vertices = t.vertices.map(keep);
  const kept = [];
  for (const [old, now] of used) kept[now] = vertices[old];
  return { vertices: kept, edges: edges.map(({ uses, ...e }) => e), surfaces, faces: out };
}

export function to3dm(doc) {
  const report = { surfaces: 0, curves: 0, breps: 0, holes: 0, solids: 0, openEdges: 0 };
  const objects = [], inSolid = new Set();
  const items = new Map(doc.items.map((it) => [it.id, it]));
  const epsOf = (faces) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const f of faces) for (const row of f.surface.cvs) for (const p of row) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    return Math.max(1e-7, V.dist(lo, hi) * 1e-7);
  };
  for (const b of SO.solids(doc)) {
    const faces = b.faces.map((id) => items.get(id)).filter((it) => it && it.kind === 'surface');
    if (!faces.length) continue;
    let flipped = [];
    try { flipped = SO.sew(SO.facesOf(doc, b.id), { tol: SO.TOL, brep: SO.topologyOf(doc, b.id) }).flipped; } catch { /* the faces keep their own side */ }
    for (const id of b.faces) inSolid.add(id);
    const eps = Math.max(epsOf(faces), 1e-4);
    objects.push({ type: 'brep', name: b.name || b.id, brep: brepOf(faces.map((it, i) => ({ surface: it.surface, trim: it.trim, rev: flipped[i] })), eps, report) });
    report.solids++; report.breps++;
  }
  for (const it of doc.items) {
    if (inSolid.has(it.id)) continue;
    if (it.kind === 'curve') { objects.push({ type: 'curve', name: it.name || it.id, curve: curveOut(it.curve) }); report.curves++; }
    else if (it.kind === 'surface') {
      if (!it.trim) { objects.push({ type: 'surface', name: it.name || it.id, surface: surfOut(it.surface) }); report.surfaces++; }
      else { objects.push({ type: 'brep', name: it.name || it.id, brep: brepOf([it], epsOf([it]), report) }); report.breps++; }
    }
  }
  return { objects, report };
}
