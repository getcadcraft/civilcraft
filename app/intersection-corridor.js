/* SPDX-License-Identifier: Apache-2.0 */
/**
 * intersection-corridor.js — intersection corridors, curve returns in the project, and lines kept by a rule (0.17, s-3311). No DOM; the Node test
 * drives it (bin/test-civilcraft-intersection-corridor.mjs).
 *
 * An intersection corridor is a feature group (feature-groups.js) with `ix: true`. Everything a group does (order, clip shape, terrain, terrain
 * template, filters) works on it. What it adds:
 *   members   { kind: 'offset', id: offset alignment or alignment id, from?: place, to?: place, meet?: line id }
 *             { kind: 'curve', id: curve return id }                               place: line-limits.js
 *             `meet`: where the line crosses that other line it takes the other line's elevation, eased out to nothing at the line's own ends
 *             (two roads' profiles seldom agree to the hundredth at the crossing).
 *   holes     ids of closed feature lines that are islands: no surface inside them
 *             plan: true = listed with it and drawn, but not part of its surface (curb, gutter, sidewalk and lane lines)
 *   plan      true = horizontal only: it has an edge and no surface (a road without a design profile)
 *   def       { by, … } the definition an add-on builds it from. CivilCraft never reads or changes it: it is kept as it is, so the lines stay usable
 *             without the add-on and the add-on can build again later
 *   about     { type, drive, vehicle, … } short facts written by the tool that made it (shown, never read by the geometry)
 * Its outer edge, unless a closed line is named, is the outer loop of its own lines (outerLoop). Construction lines count as breaklines in it.
 *
 *   outerLoop(lines, tol) → [{x,y,z}] | null      the outside boundary of the largest connected figure the lines draw; loose ends are left out
 *   installIntersections(Project) adds
 *     p.lineRef(id, { full }) → { id, name, ok, errors, al, z(sta), start, end, parentAl, toParent(sta), ofParent(psta) } | null
 *                               an alignment, offset alignment or curve return as one kind of thing. full: an offset alignment without its limits
 *     p.curveReturn(rec), p.curveReturns()        p.placeOn(ref, place) → station | null       p.pointOn(id, place) → { x, y, z, sta } | null
 *     p.refLine(id, { from, to, meet }) → { id, name, pts, eased } | { problem } | null (nothing there: its limits meet)
 *     p.lineAsFeature(id)                         the whole line as an open feature line (feature templates, the Properties block)
 *     p.ixDeps(), p.ixParts(g), p.syncRuled() → [changed ids]
 *   createRuledSync() → { watch(project) }        keeps ruled ends and ruled limits up to date inside the undo step that moved their lines
 */
import { t } from './i18n.js';
import { buildCurveReturn, legOf, crossings } from './curve-return.js';
import { buildOffsetAlignment } from './offset-alignment.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// ------------------------------------------------------------------ the outside of a figure
export function outerLoop(lines, tol = 0.005, join = 0, found = null) {
  const N = [], grid = new Map(), cell = tol * 4;
  const node = (x, y, z) => {
    const i = Math.round(x / cell), j = Math.round(y / cell);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const k of grid.get(a + ',' + b) || []) if (Math.hypot(N[k].x - x, N[k].y - y) <= tol) return k;
    const k = N.length; N.push({ x, y, z, e: new Set() });
    const key = i + ',' + j; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k);
    return k;
  };
  const S = [];
  for (const L of lines) for (let i = 1; i < L.length; i++) if (Math.hypot(L[i].x - L[i - 1].x, L[i].y - L[i - 1].y) > tol) S.push([L[i - 1], L[i]]);
  if (S.length > 6000) return null;
  const cuts = S.map(() => [0, 1]);
  for (let i = 0; i < S.length; i++) {
    const [a, b] = S[i], dx = b.x - a.x, dy = b.y - a.y, l1 = Math.hypot(dx, dy);
    for (let j = i + 1; j < S.length; j++) {
      const [c, d] = S[j];
      if (Math.max(a.x, b.x) < Math.min(c.x, d.x) - tol || Math.max(c.x, d.x) < Math.min(a.x, b.x) - tol || Math.max(a.y, b.y) < Math.min(c.y, d.y) - tol || Math.max(c.y, d.y) < Math.min(a.y, b.y) - tol) continue;
      const ex = d.x - c.x, ey = d.y - c.y, l2 = Math.hypot(ex, ey), den = dx * ey - dy * ex;
      const on = (p, q, wx, wy, l, k) => { const u = ((p.x - q.x) * wx + (p.y - q.y) * wy) / (l * l), off = Math.abs((p.x - q.x) * wy - (p.y - q.y) * wx) / l; if (off <= tol && u > 0 && u < 1) cuts[k].push(u); };
      on(c, a, dx, dy, l1, i); on(d, a, dx, dy, l1, i); on(a, c, ex, ey, l2, j); on(b, c, ex, ey, l2, j);   // an end that touches the other piece
      if (Math.abs(den) < 1e-12 * l1 * l2) continue;
      const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
      if (u > 0 && u < 1 && v > 0 && v < 1) { cuts[i].push(u); cuts[j].push(v); }
    }
  }
  S.forEach(([a, b], i) => {
    const at = (u) => node(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u), us = cuts[i].sort((m, n) => m - n);
    let was = at(0);
    for (const u of us.slice(1)) { const k = at(u); if (k !== was) { N[k].e.add(was); N[was].e.add(k); was = k; } }
  });
  if (join > 0) closeGaps(N, join, node, found);
  if (found) found.loose = N.filter((q) => q.e.size === 1).map((q) => ({ x: q.x, y: q.y }));
  // loose ends go
  const loose = N.map((_, k) => k).filter((k) => N[k].e.size === 1);
  while (loose.length) { const k = loose.pop(); for (const m of N[k].e) { N[m].e.delete(k); if (N[m].e.size === 1) loose.push(m); } N[k].e.clear(); }
  // each connected figure: walk its outside counter-clockwise from its lowest-left node, always the first way to the right
  const seen = new Set();
  let best = null, bestA = 0;
  for (let s = 0; s < N.length; s++) {
    if (seen.has(s) || !N[s].e.size) continue;
    const comp = [s]; seen.add(s);
    for (let i = 0; i < comp.length; i++) for (const m of N[comp[i]].e) if (!seen.has(m)) { seen.add(m); comp.push(m); }
    const k0 = comp.reduce((m, k) => (N[k].x < N[m].x || (N[k].x === N[m].x && N[k].y < N[m].y) ? k : m));
    const loop = [];
    let k = k0, back = Math.PI, first = null;   // it comes in from the west
    for (let i = 0; i < comp.length * 4 + 8; i++) {
      let nx = null, turn = Infinity;
      for (const m of N[k].e) { let a = Math.atan2(N[m].y - N[k].y, N[m].x - N[k].x) - back; while (a <= 1e-9) a += 2 * Math.PI; while (a > 2 * Math.PI + 1e-9) a -= 2 * Math.PI; if (a < turn) { turn = a; nx = m; } }
      if (k === k0 && first !== null && nx === first) break;
      if (first === null) first = nx;
      loop.push(k); back = Math.atan2(N[k].y - N[nx].y, N[k].x - N[nx].x); k = nx;
    }
    let A = 0;
    for (let i = 0; i < loop.length; i++) { const p = N[loop[i]], q = N[loop[(i + 1) % loop.length]]; A += (p.x - N[k0].x) * (q.y - N[k0].y) - (q.x - N[k0].x) * (p.y - N[k0].y); }
    if (Math.abs(A) / 2 > bestA && new Set(loop).size === loop.length) { bestA = Math.abs(A) / 2; best = loop.map((i) => ({ x: N[i].x, y: N[i].y, z: N[i].z })); }
  }
  return best;
}

/**
 * Small gaps: a line that stops a little short of the line it should meet is run on to it (to another loose end first, else to the nearest
 * place on a line), so the edge follows the lines and arcs and does not fall back to the outline round all the points. A place reached from
 * the end by a short way along the lines is its own line, not a gap. Each joint made is pushed to `found.gaps`.
 */
function closeGaps(N, join, node, found) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const near = (k) => {
    const d = new Map([[k, 0]]), todo = [k];
    while (todo.length) { const a = todo.pop(); for (const b of N[a].e) { const v = d.get(a) + dist(N[a], N[b]); if (v <= join * 3 && !(d.get(b) <= v)) { d.set(b, v); todo.push(b); } } }
    return d;
  };
  const link = (a, b) => { N[a].e.add(b); N[b].e.add(a); found?.gaps?.push({ x: N[a].x, y: N[a].y, d: dist(N[a], N[b]) }); };
  const ends = N.map((_, k) => k).filter((k) => N[k].e.size === 1);
  const pairs = [];
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (dist(N[ends[i]], N[ends[j]]) <= join) pairs.push([ends[i], ends[j]]);
  pairs.sort((p, q) => dist(N[p[0]], N[p[1]]) - dist(N[q[0]], N[q[1]]));
  for (const [a, b] of pairs) if (N[a].e.size === 1 && N[b].e.size === 1 && !near(a).has(b)) link(a, b);
  for (const k of ends) {
    if (N[k].e.size !== 1) continue;
    const own = near(k), p = N[k];
    let best = null;
    N.forEach((q, a) => {
      if (own.has(a)) return;
      for (const b of q.e) {
        if (b < a || own.has(b)) continue;
        const r = N[b], dx = r.x - q.x, dy = r.y - q.y, u = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(p.x - q.x - dx * u, p.y - q.y - dy * u);
        if (d <= join && (!best || d < best.d)) best = { d, a, b, u };
      }
    });
    if (!best) continue;
    const q = N[best.a], r = N[best.b], m = best.u < 1e-6 ? best.a : best.u > 1 - 1e-6 ? best.b : node(q.x + (r.x - q.x) * best.u, q.y + (r.y - q.y) * best.u, q.z + (r.z - q.z) * best.u);
    if (m === k) continue;
    if (m !== best.a && m !== best.b) { q.e.delete(best.b); r.e.delete(best.a); for (const [a, b] of [[best.a, m], [m, best.b]]) { N[a].e.add(b); N[b].e.add(a); } }
    link(k, m);
  }
}

const loopArea = (R) => Math.abs((R || []).reduce((s, p, i) => { const q = R[(i + 1) % R.length]; return s + (p.x - R[0].x) * (q.y - R[0].y) - (q.x - R[0].x) * (p.y - R[0].y); }, 0)) / 2;

// ------------------------------------------------------------------ the project
export function installIntersections(Project) {
  const P = Project.prototype;
  P.lineRef = function (id, { full = false } = {}) {
    const s = this.state;
    if (/^rt\d/.test(id)) {
      const rec = (s.curveReturns || []).find((x) => x.id === id), c = rec && this.curveReturn(rec);
      return c ? { id, name: rec.name, stroke: rec.stroke || 0, ok: c.ok, errors: c.errors, al: c.al, z: c.z, start: c.start, end: c.end, parentAl: c.al, toParent: (v) => v, ofParent: (v) => v, profile: c.profile, pvis: c.auto ? null : c.pvis } : null;
    }
    if (/^oa\d/.test(id)) {
      let rec = (s.offsetAlignments || []).find((x) => x.id === id);
      if (!rec) return null;
      const par = s.alignments.find((a) => a.id === rec.parent) || null;
      let oa;
      if (full && (fin(rec.from) || fin(rec.to) || fin(rec.start))) {
        const { from, to, start, ...open } = rec;
        oa = this.memo('oafull:' + id, JSON.stringify([open, par ? [par.pis, par.start, par.pvis] : null]), () => buildOffsetAlignment(open, par ? this.alignment(par) : null, par ? this.designProfile(par) : null));
      } else oa = this.offsetAlignment(rec);
      return { id, name: rec.name, stroke: rec.stroke || 0, ok: oa.ok, errors: oa.errors, al: oa.ok ? oa.toAlignment() : null, z: (v) => oa.elevationAt(v), start: oa.start, end: oa.end, parentAl: oa.al, toParent: (v) => oa.parentStationOf(v), ofParent: (v) => oa.stationOfParent(v), profile: oa.ok ? oa.toProfile() : null, oa };
    }
    const a = s.alignments.find((x) => x.id === id);
    if (!a) return null;
    const al = this.alignment(a), pr = this.designProfile(a);
    return { id, name: a.name, ok: al.ok, errors: al.errors || [], al, z: (v) => (pr.ok ? pr.elevationAt(v) : null), start: al.start, end: al.end, parentAl: al, toParent: (v) => v, ofParent: (v) => v, profile: pr.ok ? pr : null };
  };
  const inputs = (p) => JSON.stringify([p.state.alignments.map((a) => [a.id, a.name, a.pis, a.start, a.pvis]), p.state.offsetAlignments || [], p.state.units]);
  P.curveReturn = function (rec) {
    return this.memo('rt:' + rec.id, JSON.stringify(rec) + inputs(this), () => {
      const [a, b] = [rec.a, rec.b].map((id) => { const r = this.lineRef(id, { full: true }); return r && r.ok ? legOf(r) : null; });
      return buildCurveReturn(rec, a, b);
    });
  };
  P.curveReturns = function () { return (this.state.curveReturns || []).map((rec) => ({ rec, cr: this.curveReturn(rec) })); };
  P.ixDeps = function () { return '|ix' + inputs(this) + JSON.stringify(this.state.curveReturns || []); };

  /** Where two lines cross: the station on `ref`, the crossing nearest `near`; null when they do not. */
  P.crossingOn = function (ref, otherId, near = null) {
    const o = this.lineRef(otherId, { full: true });
    if (!ref?.ok || !o?.ok) return null;
    let X = crossings(legOf(ref), legOf(o), 0);
    if (!X.length) X = crossings(legOf(ref), legOf(o), 60);   // a side road that stops a little short
    if (!X.length) return null;
    return (near ? X.reduce((m, q) => (Math.hypot(q.x - near.x, q.y - near.y) < Math.hypot(m.x - near.x, m.y - near.y) ? q : m)) : X[0]);
  };
  P.placeOn = function (ref, place) {
    if (!ref?.ok) return null;
    const clamp = (v) => Math.min(ref.end, Math.max(ref.start, v));
    if (place === 'start') return ref.start;
    if (place === 'end') return ref.end;
    if (!place) return null;
    if (fin(place.sta)) return clamp(place.sta);
    if (place.opp) {
      const v = [];
      for (const [id, e] of place.opp) { const c = this.lineRef(id); if (!c?.ok) return null; const q = c.al.pointAt(e === 'start' ? c.start : c.end), k = ref.parentAl.stationOffset(q.x, q.y); if (k) v.push(k.sta); }
      return v.length ? clamp(ref.ofParent((place.pick === 'max' ? Math.max(...v) : Math.min(...v)) + (fin(place.d) ? place.d : 0))) : null;
    }
    if (fin(place.d)) {
      const pa = { ok: true, al: ref.parentAl, z: () => null, start: ref.parentAl.start, end: ref.parentAl.end }, k = this.crossingOn(pa, place.x, place.near);
      return k ? clamp(ref.ofParent(k.s + place.d)) : null;
    }
    const k = this.crossingOn(ref, place.x, place.near);
    return k ? clamp(k.s) : null;
  };
  P.pointOn = function (id, place) {
    const rel = place && typeof place === 'object' && !fin(place.sta), ref = this.lineRef(id, { full: rel }), s = this.placeOn(ref, place);
    if (s === null) return null;
    const q = ref.al.pointAt(s), z = ref.z(s);
    return { x: q.x, y: q.y, z: fin(z) ? z : null, sta: s };
  };
  P.refLine = function (id, { from = null, to = null, meet = null, flat = false } = {}) {
    const ref = this.lineRef(id, { full: !!(from || to) });
    if (!ref) return { problem: t('ix.err.gone', { id }) };
    if (!ref.ok) return { problem: ref.name + ': ' + ref.errors[0] };
    let a = from ? this.placeOn(ref, from) : ref.start, b = to ? this.placeOn(ref, to) : ref.end;
    if (a === null || b === null) return { problem: t('ix.err.limit', { name: ref.name }) };
    if (a > b) [a, b] = [b, a];
    if (b - a < 1e-6) return null;
    const step = ref.stroke || (this.state.units === 'm' ? 3 : 10), st = new Set([a, b]);
    const span = (s0, s1, d) => { const lo = Math.max(a, s0), hi = Math.min(b, s1); if (!(hi - lo > 1e-9)) return; st.add(lo); st.add(hi); const n = Math.min(4000, Math.ceil((hi - lo) / d - 1e-9)); for (let k = 1; k < n; k++) st.add(lo + ((hi - lo) * k) / n); };
    for (const e of ref.al.elements) span(e.sta, e.sta + e.len, e.type === 'arc' && !ref.stroke ? Math.min(step, 2 * e.r * Math.acos(Math.max(0, 1 - 0.01 / e.r))) : step);
    if (/^(rt|a)/.test(id) || !ref.oa) for (const c of ref.profile?.curves || []) span(c.bvc, c.evc, step / 2);
    // elevations of the line's own (grading): the surface takes every one of them
    for (const v of [...(ref.oa?.zs || []).map((q) => ref.ofParent(q.sta)), ...(ref.pvis || []).map((q) => q.sta)]) if (v > a && v < b) st.add(v);
    let ease = 0, sx = null;
    if (meet && !flat) {
      const k = this.crossingOn(ref, meet), o = this.lineRef(meet, { full: true });
      if (k) { const z0 = ref.z(Math.min(ref.end, Math.max(ref.start, k.s))), z1 = o.z(Math.min(o.end, Math.max(o.start, k.t))); if (fin(z0) && fin(z1)) { sx = Math.min(b, Math.max(a, k.s)); ease = z1 - z0; st.add(sx); } }
    }
    const S = [...st].sort((x, y) => x - y).filter((v, i, L) => i === 0 || v - L[i - 1] > 1e-7), pts = [];
    for (const s of S) {
      const q = ref.al.pointAt(s), z = flat ? 0 : ref.z(s);
      if (!fin(z)) return { problem: t('ix.err.noz', { name: ref.name }) };
      const w = sx === null ? 0 : s <= sx ? (sx - a < 1e-6 ? 1 : (s - a) / (sx - a)) : b - sx < 1e-6 ? 1 : (b - s) / (b - sx);
      pts.push({ x: q.x, y: q.y, z: z + ease * w });
    }
    return { id, name: ref.name, pts, eased: ease };
  };
  P.lineAsFeature = function (id) {
    const L = this.refLine(id);
    return L?.pts ? { id, name: L.name, pts: L.pts, closed: false, use: 'off', stroke: 0 } : null;
  };

  /** The breaklines, edge and notes of one intersection corridor, as extra feature lines for terrains.js. */
  P.ixParts = function (g) {
    const extra = [], notes = [], problems = [], figure = [], byId = new Map((this.state.features || []).map((f) => [f.id, f])), holes = new Set(g.holes || []);
    let n = 910000000;
    const add = (name, pts, closed = false) => { const id = 'f' + n++; extra.push({ id, name, pts, closed, use: 'off', stroke: 0 }); return id; };
    const list = [];
    for (const m of [...g.members].sort((x, y) => (x.meet ? 0 : 1) - (y.meet ? 0 : 1))) {   // an eased line goes in first, so the line it meets governs
      if (m.plan) continue;   // listed with it, not part of its surface
      if (m.kind === 'offset' || m.kind === 'curve') {
        const L = this.refLine(m.id, { ...m, flat: g.plan === true });
        if (!L) continue;
        if (L.problem) { problems.push(L.problem); continue; }
        if (Math.abs(L.eased) > 0.005) notes.push(t('ix.note.eased', { name: L.name, d: Math.abs(L.eased).toFixed(2), u: this.state.units === 'm' ? 'm' : 'ft' }));
        list.push(add(L.name, L.pts)); figure.push(L.pts);
      } else if (m.kind === 'line' && !holes.has(m.id)) {
        const f = byId.get(m.id);
        if (!f) continue;
        if (f.construction) extra.push({ ...f, construction: false });   // same id: read in place of the stored one
        list.push(f.id);
        figure.push(f.closed ? [...f.pts, f.pts[0]] : f.pts);
      }
    }
    if (g.plan) problems.push(t('ix.note.plan'));
    let edge = null;
    if (!g.boundary && figure.length) {
      const m = this.state.units === 'm', u = m ? 'm' : 'ft', join = m ? 1 : 3, found = { gaps: [], loose: [] };
      let R = outerLoop(figure);
      const J = outerLoop(figure, 0.005, join, found);
      if (J && found.gaps.length && loopArea(J) > loopArea(R) * 1.001) { R = J; notes.push(t('ix.note.joined', { n: found.gaps.length, d: Math.max(...found.gaps.map((q) => q.d)).toFixed(2), u })); }
      if (R && R.length >= 3) edge = add(g.name, R, true); else if (!problems.length || g.plan) notes.push(t('ix.note.open'));
      if (!R) {   // say where: the two loose ends nearest each other
        let best = null;
        const L = found.loose.slice(0, 400);
        for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const d = Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y); if (!best || d < best.d) best = { d, x: (L[i].x + L[j].x) / 2, y: (L[i].y + L[j].y) / 2 }; }
        if (best) notes.push(t('ix.note.gapat', { d: best.d.toFixed(2), u, x: best.x.toFixed(1), y: best.y.toFixed(1) }));
      }
    }
    return { extra, lines: list, edge, notes, problems };
  };

  /** Write ruled ends, ruled limits and tied tables again from the lines they are ruled to. Returns the ids that changed. */
  P.syncRuled = function () {
    const s = this.state, out = [], off = (x, y) => !fin(x) || Math.abs(x - y) > 1e-7;
    for (const rec of s.offsetAlignments || []) {
      if (rec.tie) {
        const par = this.lineRef(rec.parent), k = par && this.crossingOn(par, rec.tie.x, rec.tie.near), d = k ? k.s - rec.tie.sta : 0;
        if (Math.abs(d) > 1e-7) { rec.hz = rec.hz.map((q) => ({ ...q, sta: q.sta + d })); rec.tie = { ...rec.tie, sta: k.s, near: { x: k.x, y: k.y } }; out.push(rec.id); }
      }
      if (!rec.lim) continue;
      const ref = this.lineRef(rec.id, { full: true });
      if (!ref?.ok) continue;
      let a = rec.lim.from ? this.placeOn(ref, rec.lim.from) : null, b = rec.lim.to ? this.placeOn(ref, rec.lim.to) : null;
      if (a !== null) a = ref.toParent(a);
      if (b !== null) b = ref.toParent(b);
      if (a !== null && b !== null) { if (a > b) [a, b] = [b, a]; if (b - a < 1e-6) b = a + 0.01; }   // nothing of it is used: a stub, not the whole line
      if ((a !== null && off(rec.from, a)) || (b !== null && off(rec.to, b))) { if (a !== null) rec.from = a; if (b !== null) rec.to = b; if (!out.includes(rec.id)) out.push(rec.id); }
    }
    (s.features || []).forEach((f, i) => {
      if (!f.ruled) return;
      let pts = f.pts, hit = false;
      for (const [k, at] of [['a', 0], ['b', pts.length - 1]]) {
        const r = f.ruled[k], q = r && this.pointOn(r.on, r.at);
        if (!q) continue;
        const was = pts[at], z = q.z ?? was.z;
        if (off(was.x, q.x) || off(was.y, q.y) || off(was.z, z)) { if (!hit) pts = pts.map((x) => ({ ...x })); hit = true; Object.assign(pts[at], { x: q.x, y: q.y, z }); }
      }
      if (hit) { s.features[i] = { ...f, pts }; out.push(f.id); }
    });
    return out;
  };
}

export function createRuledSync({ current = null, after = null } = {}) {
  let bound = null, unbind = null, busy = false;
  return {
    watch(project) {
      if (project === bound || !project?.on) return;
      unbind?.();
      bound = project;
      unbind = project.on((kind) => {
        if (busy || (current && current() !== project)) return;
        const s = project.state, still = kind === 'undo' || kind === 'redo' || kind === 'display';
        if (!still && ((s.features || []).some((f) => f.ruled) || (s.offsetAlignments || []).some((o) => o.lim || o.tie))) {
          busy = true;
          try {
            if (project.syncRuled().length) { const st = project.undoStack[project.undoStack.length - 1]; if (st) project.joinStep(st); else project.h.reset(project.state); project.touch('links'); }
          } finally { busy = false; }
        }
        after?.(kind);   // add-ons that build from the lines come after the lines are right (api.civil.onChange)
      });
    },
  };
}
