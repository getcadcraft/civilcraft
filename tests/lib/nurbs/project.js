/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * project.js — cc-nurbs (0.14 MW.409): put a curve onto a surface and keep it as a curve. DOM-free, our own design.
 *
 *   rayHit(s, origin, dir, uv0 = null, { trim, size }) → [{ u, v, t, point, normal }]   the hits of the LINE origin + t·dir with the surface
 *     (t of either sign, nearest first). Without uv0 every hit is found: the surface is cut into a coarse mesh, the line is run against
 *     the triangles and every triangle it crosses seeds a Newton solve of S(u, v) = origin + t·dir (so a far side of a closed surface is
 *     found too). With uv0 Newton starts there and gives at most one hit (the one that continues a curve).
 *   projectCurve(curve, s, trim, { dir, tol, both }) → { pieces, silhouette, samples }
 *     Samples the curve, hits every sample along dir (one sense, the nearest hit; both = every hit of the line in both senses), follows
 *     each sheet as a run, ends a run where a sample misses, leaves the trim or the surface, or the direction turns tangent to the surface
 *     (silhouette: the hit is ill-conditioned, the piece stops there). Each end is found by bisection on the curve parameter, so a piece
 *     ends on the border; each run is fitted in 3-D and its largest distance to the surface is measured, refitted tighter until within tol.
 *   pullCurve(curve, s, trim, { tol }) → the same with the nearest point of the surface instead of the ray.
 *   pieces: [{ curve, uv (the run in the surface's parameters), deviation, closed, points }]
 * Continuation is judged in space (a closed surface's seam jumps in (u, v), not in space).
 */
import * as C from './curve.js';
import * as V from './vec.js';
import * as F from './fit.js';
import * as S from './surface.js';
import * as TR from './trim.js';

const { fail } = C;
const SILHOUETTE = 0.15;   // |normal · dir| under this: the hit is ill-conditioned, no piece goes through it
const STEP = 0.04;         // a hit further than this share of the surface size from the last one is another sheet

const dom = (s) => [S.domainU(s), S.domainV(s)];
const clampTo = (x, [a, b]) => (x < a ? a : x > b ? b : x);

/** Newton on S(u, v) − origin − t·dir = 0 from (u, v, t); null when it does not settle inside the surface. */
function newton(s, o, d, u, v, t, size) {
  const [du_, dv_] = dom(s);
  const r0 = (p, tt) => V.len(V.sub(V.sub(p, o), V.mul(d, tt)));
  let res = Infinity;
  for (let it = 0; it < 50; it++) {
    const D = S.derivs(s, u, v, 1), Su = D[1][0], Sv = D[0][1];
    const F3 = V.sub(V.sub(D[0][0], o), V.mul(d, t));
    res = V.len(F3);
    if (res < 1e-11 * size) break;
    const c3 = V.mul(d, -1), b = V.mul(F3, -1);
    const det = V.dot(Su, V.cross(Sv, c3));
    if (!(Math.abs(det) > 1e-13 * V.len(Su) * V.len(Sv))) return null;
    const x1 = V.dot(b, V.cross(Sv, c3)) / det, x2 = V.dot(Su, V.cross(b, c3)) / det, x3 = V.dot(Su, V.cross(Sv, b)) / det;
    let k = 1, un = u, vn = v, tn = t;
    for (let h = 0; h < 6; h++) {
      un = clampTo(u + x1 * k, du_); vn = clampTo(v + x2 * k, dv_); tn = t + x3 * k;
      if (r0(S.point(s, un, vn), tn) <= res * (1 + 1e-12) || h === 5) break;
      k /= 2;
    }
    const moved = Math.abs(un - u) + Math.abs(vn - v) + Math.abs(tn - t) / size;
    u = un; v = vn; t = tn;
    if (moved < 1e-16) break;
  }
  const p = S.point(s, u, v);
  res = V.len(V.sub(V.sub(p, o), V.mul(d, t)));
  if (!(res < 1e-8 * size)) return null;
  return { u, v, t, point: p, normal: S.normal(s, u, v) };
}

/** The coarse mesh a surface's ray seeds come from (made once per surface and call). */
export function seedMesh(s) {
  const size = S.size(s);
  // at least 12 steps per knot span each way (a rational arc spans a wide angle in one span: a coarse mesh seeds Newton too far off)
  const grid = (ks, a, b) => { const u = [a], k = [...new Set(ks)].filter((x) => x > a && x < b).concat([b]).sort((x, y) => x - y); const per = Math.max(12, Math.ceil(48 / k.length)); let p0 = a; for (const x of k) { for (let i = 1; i <= per; i++) u.push(p0 + (x - p0) * i / per); p0 = x; } return u; };
  const [[ua, ub], [va, vb]] = dom(s);
  const m = S.tessellate(s, { uParams: grid(s.knotsU, ua, ub), vParams: grid(s.knotsV, va, vb) });
  return { size, pos: m.positions, uvs: m.uvs, idx: m.indices };
}

function seedHits(s, mesh, o, d) {
  const { pos, uvs, idx } = mesh, out = [];
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const A = P(a), e1 = V.sub(P(b), A), e2 = V.sub(P(c), A);
    const pv = V.cross(d, e2), det = V.dot(e1, pv);
    if (Math.abs(det) < 1e-14 * V.len(e1) * V.len(e2)) continue;
    const tv = V.sub(o, A), w1 = V.dot(tv, pv) / det;
    if (w1 < -0.06 || w1 > 1.06) continue;
    const qv = V.cross(tv, e1), w2 = V.dot(d, qv) / det;
    if (w2 < -0.06 || w1 + w2 > 1.06) continue;
    const t = V.dot(e2, qv) / det, w0 = 1 - w1 - w2;
    out.push({ u: w0 * uvs[a * 2] + w1 * uvs[b * 2] + w2 * uvs[c * 2], v: w0 * uvs[a * 2 + 1] + w1 * uvs[b * 2 + 1] + w2 * uvs[c * 2 + 1], t });
  }
  return out;
}

export function rayHit(s, origin, dir, uv0 = null, { trim = null, mesh = null } = {}) {
  const d = V.norm(dir), size = (mesh && mesh.size) || S.size(s);
  if (!(V.len(d) > 0.5)) fail('nurbs.err.project_dir');
  let hits = [];
  if (uv0) {
    const t0 = V.dot(V.sub(S.point(s, uv0[0], uv0[1]), origin), d);
    const h = newton(s, origin, d, uv0[0], uv0[1], t0, size);
    if (h) hits = [h];
  } else {
    const m = mesh || seedMesh(s);
    for (const sd of seedHits(s, m, origin, d)) {
      const h = newton(s, origin, d, sd.u, sd.v, sd.t, size);
      if (h && !hits.some((x) => V.dist(x.point, h.point) < 1e-7 * size)) hits.push(h);
    }
    hits.sort((a, b) => a.t - b.t);
  }
  return trim ? hits.filter((h) => TR.contains(s, trim, h.u, h.v)) : hits;
}

// ------------------------------------------------------------------------------------------------ tracing

/** The nearest point of the surface to p that is a true foot (not clamped to the border), or null. */
function foot(s, p, uv0, size) {
  const r = S.closestPoint(s, p, uv0 ? { uv0 } : {});
  const D = S.derivs(s, r.u, r.v, 1), q = V.sub(p, r.point), L = V.len(q);
  if (L > 1e-9 * size) for (const T of [D[1][0], D[0][1]]) { const l = V.len(T); if (l > 0 && Math.abs(V.dot(q, T)) / (l * L) > 2e-3) return null; }
  return { u: r.u, v: r.v, t: 0, point: r.point, normal: S.normal(s, r.u, r.v) };
}

function sampleParams(curve, tol, size) {
  const [a, b] = C.domain(curve);
  const set = new Set(C.tessellate(curve, { tol: tol / 4 }).params);
  const N = 128;
  for (let i = 0; i <= N; i++) set.add(a + (b - a) * i / N);
  let ts = [...set].sort((x, y) => x - y);
  const out = [ts[0]];
  for (let i = 1; i < ts.length && out.length < 6000; i++) {
    const p = C.point(curve, ts[i - 1]), q = C.point(curve, ts[i]);
    const n = Math.min(40, Math.max(1, Math.ceil(V.dist(p, q) / (size / 200))));
    for (let k = 1; k <= n; k++) out.push(ts[i - 1] + (ts[i] - ts[i - 1]) * k / n);
  }
  return out;
}

function trace(curve, s, trim, { mode, dir, tol, both }) {
  const size = S.size(s), lim = STEP * size, [a0, b0] = C.domain(curve);
  const d = mode === 'project' ? V.norm(dir) : null;
  if (mode === 'project' && !(V.len(d) > 0.5)) fail('nurbs.err.project_dir');
  const mesh = mode === 'project' ? seedMesh(s) : null;
  const inTrim = (h) => !trim || TR.contains(s, trim, h.u, h.v);
  let silhouette = false;
  const tiny = (h) => Math.abs(V.dot(h.normal, d)) < SILHOUETTE;

  // global candidates of one sample
  const global = (t, prevHit) => {
    const p = C.point(curve, t);
    if (mode === 'pull') { const h = foot(s, p, prevHit ? [prevHit.u, prevHit.v] : null, size); return h && inTrim(h) ? [h] : []; }
    let hits = rayHit(s, p, d, null, { trim, mesh });
    if (!both) { const nearest = hits.find((h) => h.t >= -1e-9 * size); hits = nearest ? [nearest] : []; }
    return hits.filter((h) => { if (tiny(h)) { silhouette = true; return false; } return true; });
  };
  // a candidate that continues the hit h at curve parameter t
  const warm = (t, h) => {
    const p = C.point(curve, t);
    if (mode === 'pull') { const c = foot(s, p, [h.u, h.v], size); return c && inTrim(c) && V.dist(c.point, h.point) <= lim ? c : null; }
    const c = rayHit(s, p, d, [h.u, h.v], { mesh })[0];
    if (!c || !inTrim(c) || tiny(c) || V.dist(c.point, h.point) > lim || (!both && c.t < -1e-9 * size)) return null;
    return c;
  };

  const ts = sampleParams(curve, tol, size);
  const runs = [], active = [];
  let prevHit = null;
  ts.forEach((t, i) => {
    const cands = global(t, prevHit);
    prevHit = cands[0] || null;
    const pairs = [];
    active.forEach((r, ri) => cands.forEach((c, ci) => { const dd = V.dist(r.pts[r.pts.length - 1].c.point, c.point); if (dd <= lim) pairs.push([dd, ri, ci]); }));
    pairs.sort((x, y) => x[0] - y[0]);
    const usedR = new Set(), usedC = new Set();
    for (const [, ri, ci] of pairs) if (!usedR.has(ri) && !usedC.has(ci)) { usedR.add(ri); usedC.add(ci); active[ri].pts.push({ t, c: cands[ci] }); }
    for (let ri = active.length - 1; ri >= 0; ri--) if (!usedR.has(ri)) { active[ri].endAt = i; active.splice(ri, 1); }
    cands.forEach((c, ci) => { if (!usedC.has(ci)) { const r = { pts: [{ t, c }], startAt: i, endAt: null }; runs.push(r); active.push(r); } });
  });
  // ends: bisect towards the next sample (the break) from the last good one
  const bisect = (good, tBad) => {
    let lo = good.t, hl = good.c, hi = tBad;
    for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2, c = warm(m, hl); if (c) { lo = m; hl = c; } else hi = m; }
    return { t: lo, c: hl };
  };
  for (const r of runs) {
    if (r.endAt !== null) { const e = bisect(r.pts[r.pts.length - 1], ts[r.endAt]); if (e.t > r.pts[r.pts.length - 1].t) r.pts.push(e); }
    if (r.startAt > 0) { const e = bisect(r.pts[0], ts[r.startAt - 1]); if (e.t < r.pts[0].t) r.pts.unshift(e); }
  }
  // between two hits the curve may bow away from the chord more than tol / 4: add the hit at the middle where it does
  for (const r of runs) {
    const out = [];
    const rec = (p, q, depth) => {
      if (depth > 9 || V.dist(p.c.point, q.c.point) < tol / 20) return;
      const tm = (p.t + q.t) / 2, c = warm(tm, p.c);
      if (!c || V.dist(c.point, q.c.point) > lim) return;
      if (V.dist(V.mul(V.add(p.c.point, q.c.point), 0.5), c.point) <= tol / 4) return;
      const m = { t: tm, c };
      rec(p, m, depth + 1); out.push(m); rec(m, q, depth + 1);
    };
    const fine = [r.pts[0]];
    for (let i = 1; i < r.pts.length; i++) { out.length = 0; rec(r.pts[i - 1], r.pts[i], 0); fine.push(...out, r.pts[i]); }
    r.pts = fine;
  }
  // a closed curve whose run is cut at the curve's own start: join the two ends
  const e0 = C.endsOf(curve), closedCurve = V.dist(e0.start, e0.end) <= Math.max(1e-9 * size, tol / 100);
  let list = runs.map((r) => ({ pts: r.pts, whole: r.startAt === 0 && r.endAt === null }));
  if (closedCurve) {
    const first = runs.find((r) => r.startAt === 0), last = runs.find((r) => r.endAt === null);
    if (first && last && first !== last) {
      const merged = { pts: [...last.pts, ...first.pts.slice(1)], whole: false };
      list = list.filter((x) => x.pts !== first.pts && x.pts !== last.pts); list.push(merged);
    }
  }
  const pieces = [];
  for (const r of list) {
    const P = r.pts.map((x) => x.c.point);
    let len = 0; for (let i = 1; i < P.length; i++) len += V.dist(P[i - 1], P[i]);
    if (P.length < 2 || len < 2 * tol) continue;
    const closed = closedCurve && (r.whole || V.dist(P[0], P[P.length - 1]) <= tol / 100);
    if (closed) P[P.length - 1] = P[0].slice();
    const uv = r.pts.map((x) => [x.c.u, x.c.v]);
    const fit = fitRun(s, P, uv, closed, tol);
    pieces.push({ curve: fit.curve, uv, deviation: fit.deviation, closed: !!closed, points: P.length });
  }
  return { pieces, silhouette, samples: ts.length };
}

/** Fit a run of points on the surface; measure the fitted curve's distance to the surface; refit tighter until within tol. */
function fitRun(s, P, uv, closed, tol) {
  let ft = tol / 2, best = null;
  for (let k = 0; k < 5; k++) {
    const f = F.curveFromPolyline(P, ft);
    const n = Math.min(1500, Math.max(64, 8 * f.curve.cvs.length)), [a, b] = C.domain(f.curve);
    let dev = 0;
    for (let i = 0; i <= n; i++) {
      const q = C.point(f.curve, a + (b - a) * i / n);
      let bj = 0, bd = Infinity;
      for (let j = 0; j < P.length; j++) { const dd = V.dist(P[j], q); if (dd < bd) { bd = dd; bj = j; } }
      const r = S.closestPoint(s, q, { uv0: uv[bj] });
      if (r.d > dev) dev = r.d;
    }
    best = { curve: f.curve, deviation: dev };
    if (dev <= tol) break;
    ft /= 3;
  }
  return best;
}

export function projectCurve(curve, s, trim, { dir = [0, 0, -1], tol = 0.01, both = false } = {}) {
  return trace(curve, s, trim || null, { mode: 'project', dir, tol, both });
}

export function pullCurve(curve, s, trim, { tol = 0.01 } = {}) {
  return trace(curve, s, trim || null, { mode: 'pull', tol });
}
