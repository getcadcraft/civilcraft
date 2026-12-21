/* SPDX-License-Identifier: Apache-2.0 */
/**
 * heal.js — MW.1187: heal exact faces and wires with a report that says what was fixed. DOM-free; errors are codes.
 *
 *   healFaces(items, { join, sliver, flip, closeLoops, tol, brep }) → { ok, items, brep | null, closed, method, report } | { ok: false, code, items, report }
 *     items: [{ surface, trim?, outline? }]. `outline` (optional) is the face's bound as a list of 3-D polylines that may not meet
 *     (a gap), run the wrong way or be given in pieces: they are closed and turned (healWires), then become the face's trim.
 *     Order: close and turn edge loops → drop edges under `sliver` (and faces narrower than it) → sew within `join` (solid.sew) →
 *     turn faces against the shell's majority, and a shell that is inside out → a shell that closed gets topology (step.shellOf,
 *     brep.fromShell) → check again. Every count of the report comes from comparing before and after.
 *   healWires(curves, { join }) → { loops, open, report: { joined, reversed, closed, gaps } }
 *   healSolid(doc, id, opts) → { doc, id, ok, report, ... }: the same on a solid of a patch set (the kernel contract's heal uses it).
 *
 * join: null = automatic = AUTO_JOIN; it may not exceed one hundredth of the largest size (JOIN_SHARE; code 'join').
 * The input is never changed: a refused repair returns the items as they came. Nothing here makes a face up.
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as T from './trim.js';
import * as V from './vec.js';
import * as SO from './solid.js';
import * as BR from './brep.js';
import * as AN from './analytic.js';
import * as ST from './step.js';

export const AUTO_JOIN = 0.05;      // what readStep sews with today (solid.TOL)
export const JOIN_SHARE = 0.01;     // the largest joining distance: this share of the largest size
export const CODES = ['half', 'invalid', 'join', 'args'];
const MAX_ITEMS = 100000, MAX_PTS = 2000000;

const refuse = (code, items, report) => ({ ok: false, code, items, brep: null, closed: false, method: null, report });
const emptyReport = () => ({ loopsClosed: 0, loopsTurned: 0, facesTurned: 0, shellsTurned: 0, smallEdges: 0, facesDropped: 0, sewn: 0, shellsClosed: 0, freeBefore: 0, freeAfter: 0, validBefore: false, validAfter: false, volumeBefore: null, volumeAfter: null, joinDist: 0, method: null, freeEdges: [] });

// ------------------------------------------------------------------------------------------------ wires

/** A curve as the points that matter: a polyline as given, a nurbs curve sampled (its ends are exact). */
function pointsOf(c) {
  if (Array.isArray(c)) return c.map((p) => [p[0], p[1], p[2]]);
  if (c && typeof c === 'object' && c.knots !== undefined || (c && c.cvs)) {
    const [a, b] = C.domain(c), n = 32, out = [];
    for (let i = 0; i <= n; i++) out.push(C.point(c, a + (b - a) * i / n));
    return out;
  }
  return null;
}

export function healWires(curves, { join = AUTO_JOIN } = {}) {
  const report = { joined: 0, reversed: 0, closed: 0, gaps: [] };
  if (!Array.isArray(curves) || curves.length > MAX_ITEMS || !(join >= 0)) return { loops: [], open: [], report, code: 'args' };
  const segs = [];
  for (const c of curves) { const p = pointsOf(c); if (p && p.length >= 2 && p.every((q) => q.every(Number.isFinite))) segs.push(p); }
  const used = new Array(segs.length).fill(false), loops = [], open = [];
  const end = (s, which) => (which ? s[s.length - 1] : s[0]);
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let chain = segs[i].slice();
    // grow at the tail, then at the head, to the nearest free end within `join`
    const grow = (atTail) => {
      for (;;) {
        const tip = atTail ? chain[chain.length - 1] : chain[0];
        let best = null;
        for (let j = 0; j < segs.length; j++) {
          if (used[j]) continue;
          for (const which of [0, 1]) { const d = V.dist(tip, end(segs[j], which)); if (d <= join && (!best || d < best.d)) best = { j, which, d }; }
        }
        if (!best) return;
        used[best.j] = true;
        let s = segs[best.j].slice();
        // at the tail the next piece must start at the tip; at the head it must end there
        const needReverse = atTail ? best.which === 1 : best.which === 0;
        if (needReverse) { s = s.reverse(); report.reversed++; }
        if (atTail) { const mid = V.lerp(tip, s[0], 0.5); chain[chain.length - 1] = mid; chain = chain.concat(s.slice(1)); }
        else { const mid = V.lerp(tip, s[s.length - 1], 0.5); chain[0] = mid; chain = s.slice(0, -1).concat(chain); }
        report.joined++;
      }
    };
    grow(true); grow(false);
    const d = V.dist(chain[0], chain[chain.length - 1]);
    if (chain.length >= 3 && d <= join) {
      const mid = V.lerp(chain[0], chain[chain.length - 1], 0.5);
      chain.pop(); chain[0] = mid;
      report.joined++; report.closed++;
      loops.push({ points: chain, gap: d });
    } else open.push({ points: chain, a: chain[0], b: chain[chain.length - 1], dist: d });
  }
  report.gaps = open.map((o) => ({ a: o.a, b: o.b, dist: o.dist }));
  return { loops, open, report };
}

// ------------------------------------------------------------------------------------------------ helpers

const newell = (P) => { const n = [0, 0, 0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); } return n; };
const uvLoops = (it) => {
  const s = it.surface, [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  return [it.trim && it.trim.outer ? it.trim.outer : [[ua, va], [ub, va], [ub, vb], [ua, vb]], ...(it.trim ? it.trim.holes : [])];
};
/** Edges of every face's bounds shorter than `sliver`, one per place (the two faces of an edge count it once). */
function tinyEdges(items, sliver) {
  const seen = new Set();
  if (!(sliver > 0)) return 0;
  const cell = Math.max(sliver, 1e-12);
  for (const it of items) for (const L of uvLoops(it)) for (let i = 0; i < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length], pa = S.point(it.surface, a[0], a[1]), pb = S.point(it.surface, b[0], b[1]);
    const len = V.dist(pa, pb);
    if (len >= sliver || len <= 1e-9 * Math.max(1, sliver)) continue;   // a zero-length step (a closed loop's repeated end) is no edge
    const m = V.lerp(pa, pb, 0.5);
    seen.add(m.map((x) => Math.round(x / cell)).join(','));
  }
  return seen.size;
}
/** Which faces are narrower than `sliver` (area ÷ half the perimeter, in space). */
function narrow(it, sliver) {
  for (const L of [uvLoops(it)[0]]) {
    const P = L.map((q) => S.point(it.surface, q[0], q[1]));
    let per = 0; for (let i = 0; i < P.length; i++) per += V.dist(P[i], P[(i + 1) % P.length]);
    const area = V.len(newell(P)) / 2;
    if (!(per > 0) || area * 2 / per <= sliver) return true;
  }
  return false;
}
/** Consecutive bound points closer than `sliver` in space become one (their middle). */
function collapse(it, sliver) {
  const s = it.surface;
  const one = (L) => {
    let out = L.map((q) => q.slice());
    for (let pass = 0; pass < 8; pass++) {
      let hit = false;
      for (let i = 0; i < out.length && out.length > 3; i++) {
        const j = (i + 1) % out.length;
        if (V.dist(S.point(s, out[i][0], out[i][1]), S.point(s, out[j][0], out[j][1])) < sliver) {
          const m = [(out[i][0] + out[j][0]) / 2, (out[i][1] + out[j][1]) / 2];
          if (j === 0) { out[i] = m; out.shift(); } else { out[i] = m; out.splice(j, 1); }
          hit = true; break;
        }
      }
      if (!hit) break;
    }
    return out;
  };
  const loops = uvLoops(it);
  const outer = one(loops[0]), holes = loops.slice(1).map(one);
  return { ...it, trim: { outer, holes } };
}
function freeEdgesOf(sw) {
  const cnt = new Map();
  for (let t = 0; t < sw.triangles; t++) for (let k = 0; k < 3; k++) {
    const a = sw.tris[t * 3 + k], b = sw.tris[t * 3 + (k + 1) % 3], key = Math.min(a, b) * 4294967296 + Math.max(a, b), e = cnt.get(key);
    if (e) e.n++; else cnt.set(key, { n: 1, a, b });
  }
  const P = sw.positions, pt = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const out = [];
  for (const e of cnt.values()) if (e.n === 1) out.push({ a: pt(e.a), b: pt(e.b) });
  return out;
}
const bigSize = (items) => items.reduce((m, it) => Math.max(m, S.size(it.surface)), 1e-9);
const valid = (it) => it && it.surface && typeof it.surface === 'object';

// ------------------------------------------------------------------------------------------------ faces

export function healFaces(items, { join = null, sliver = 0, flip = true, closeLoops = true, tol = SO.TOL, brep = null } = {}) {
  const rep = emptyReport();
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS || !items.every(valid) || !(sliver >= 0) || (join !== null && !(join >= 0))) return refuse('args', items, rep);
  const input = items;
  const size = bigSize(items), limit = size * JOIN_SHARE;
  let jd = join === null ? Math.min(AUTO_JOIN, limit) : join;
  rep.joinDist = jd;
  if (jd > limit * (1 + 1e-9)) return refuse('join', input, { ...rep, limit });
  const tiny = Math.max(1e-9, 1e-7 * size);
  const hasOutline = input.some((it) => it.outline);
  // a body that already carries valid exact topology is sound whatever gaps its faces' geometry has: returned as it came
  if (brep && !hasOutline && brep.faces && brep.faces.length === input.length && BR.check(brep).ok) {
    let vol = null;
    try { const m = BR.measure(brep); if (m && Number.isFinite(m.volume)) vol = m.volume; } catch (e) { if (!(e instanceof AN.Refuse)) throw e; }
    return { ok: true, items: input, brep, closed: true, method: BR.notAnalytic(brep) ? 'surface' : 'exact', report: { ...rep, freeBefore: 0, freeAfter: 0, validBefore: true, validAfter: true, volumeBefore: vol, volumeAfter: vol, method: BR.notAnalytic(brep) ? 'surface' : 'exact' } };
  }
  // before: the faces as they are, joined only where they already meet
  let before;
  try { before = SO.sew(input, { tol, weld: tiny, gap: tiny }); } catch (e) { if (e && typeof e.code === 'string') return refuse('invalid', input, { ...rep, why: e.code }); throw e; }
  rep.freeBefore = before.openEdges + before.nonManifold;
  rep.volumeBefore = before.closed ? before.volume : null;
  const turnedBefore = before.flipped.filter(Boolean).length;
  rep.validBefore = before.closed && turnedBefore === 0 && !hasOutline;
  const smallBefore = tinyEdges(input, sliver);

  // 1. edge loops of faces given by their outline pieces
  let work = input.map((it) => ({ ...it }));
  if (closeLoops) {
    work = work.map((it) => {
      if (!it.outline) return it;
      const w = healWires(it.outline, { join: Math.max(jd, tiny) });
      if (!w.loops.length) { rep.openLoops = (rep.openLoops || 0) + w.open.length; rep.gaps = (rep.gaps || []).concat(w.report.gaps); return { ...it, outline: undefined }; }
      let pts = w.loops[0].points;
      if (w.loops[0].gap > tiny) rep.loopsClosed++;
      const s = it.surface, [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
      const nrm = S.normal(s, (ua + ub) / 2, (va + vb) / 2);
      if (V.dot(newell(pts), nrm) < 0) { pts = pts.slice().reverse(); rep.loopsTurned++; }
      // a loop that was given the right way round but pieced the wrong way (reversed pieces) is counted by healWires
      const uv = pts.map((p) => { const c = S.closestPoint(s, p); return [c.u, c.v]; });
      let trim; try { trim = T.addLoop(s, null, uv); } catch (e) { if (e && typeof e.code === 'string') return { ...it, outline: undefined }; throw e; }
      const { outline: _o, ...rest } = it;
      return { ...rest, trim };
    });
  }
  // 2. tiny edges and slivers
  if (sliver > 0) {
    work = work.map((it) => collapse(it, sliver)).filter((it) => !narrow(it, sliver));
    rep.facesDropped = input.length - work.length;
    rep.smallEdges = Math.max(0, smallBefore - tinyEdges(work, sliver));
  }
  // 3. sew within the joining distance
  const tolS = Math.max(tol, 4 * jd);
  let sw;
  try { sw = SO.sew(work, { tol: tolS, weld: jd > 0 ? jd : tiny, gap: jd > 0 ? jd : tiny }); } catch (e) { if (e && typeof e.code === 'string') return refuse('invalid', input, { ...rep, why: e.code }); throw e; }
  rep.freeAfter = sw.openEdges + sw.nonManifold + (sw.orientable ? 0 : 1);
  if (sw.closed) {
    const flipped = sw.flipped.filter(Boolean).length, nf = sw.flipped.length;
    // a majority turned = the whole shell was inside out (its volume came out negative)
    if (flipped * 2 > nf) { rep.shellsTurned = 1; rep.facesTurned = nf - flipped; } else rep.facesTurned = flipped;
  }
  rep.sewn = Math.max(0, rep.freeBefore - rep.freeAfter);
  rep.freeEdges = sw.closed ? [] : freeEdgesOf(sw);
  if (!flip && (rep.facesTurned || rep.shellsTurned)) { rep.facesTurned = 0; rep.shellsTurned = 0; return { ok: true, items: input, brep: null, closed: false, method: null, report: { ...rep, freeAfter: rep.freeBefore, why: 'orientation' } }; }
  if (!sw.closed) {
    rep.validAfter = false; rep.volumeAfter = null;
    if (rep.freeAfter > rep.freeBefore && before.closed) return refuse('invalid', input, rep);
    return { ok: true, items: work, brep: null, closed: false, method: null, report: rep };
  }
  rep.volumeAfter = sw.volume;
  if (!(sw.volume > 0)) return refuse('invalid', input, rep);
  if (rep.volumeBefore !== null && sw.volume < rep.volumeBefore / 2) return refuse('half', input, rep);
  if (!before.closed) rep.shellsClosed = 1;
  // 4. topology of the closed shell
  const same = rep.validBefore && sliver === 0 && work.length === input.length;
  if (same && brep && BR.check(brep).ok) {
    rep.validAfter = true;
    return { ok: true, items: input, brep, closed: true, method: BR.notAnalytic(brep) ? 'surface' : 'exact', report: rep };
  }
  let sh = null, r = null;
  try { sh = ST.shellOf(work, { tol: tolS }); } catch (e) { if (!(e && e.code)) throw e; }
  if (sh && !sh.fail) {
    const sz = bigSize(work);
    try { r = BR.fromShell(sh, 1e-9 * sz, Math.max(tolS, 1e-6 * sz)); } catch (e) { if (!(e instanceof AN.Refuse) && !(e && e.code)) throw e; }
  }
  if (!r || !BR.check(r.brep).ok) return refuse('invalid', input, rep);
  rep.validAfter = true;
  const b = { ...BR.withSig(r.brep, work.map((it) => ({ surface: it.surface, trim: it.trim }))), tol: tolS };
  const method = r.fitted > 0 || BR.notAnalytic(r.brep) ? 'surface' : 'exact';
  rep.method = method;
  return { ok: true, items: work, brep: b, closed: true, method, report: rep };
}

// ------------------------------------------------------------------------------------------------ a solid of a patch set

/** healFaces on a solid's faces; a closed result is a new solid (new face ids) in the doc, the old solid and faces gone. */
export function healSolid(doc, id, opts = {}) {
  const b = SO.solid(doc, id);
  if (!b) C.fail('nurbs.err.no_solid', { id });
  const its = SO.facesOf(doc, id).map((it) => ({ surface: it.surface, trim: it.trim || null, name: it.name, aka: it.aka }));
  const r = healFaces(its, { ...opts, brep: SO.topologyOf(doc, id) });
  if (!r.ok) return { ...r, doc, id };
  const same = r.items === its || (r.report.facesTurned === 0 && r.report.shellsTurned === 0 && r.report.sewn === 0 && r.report.smallEdges === 0 && r.report.facesDropped === 0 && r.report.loopsClosed === 0 && r.report.loopsTurned === 0 && r.report.validBefore);
  if (same || !r.closed) return { ...r, doc, id, changed: false };
  const j = Math.max(r.report.joinDist, 1e-9), tolS = Math.max(opts.tol || SO.TOL, 4 * j);
  const d0 = SO.removeSolid(doc, id, { faces: true });
  const added = SO.addFaces(d0, r.items.map((it) => ({ surface: it.surface, trim: it.trim, name: it.name, aka: it.aka })), b.name, tolS, { topology: true, weld: j, gap: j });
  return { ...r, doc: added.doc, id: added.id, changed: true };
}
