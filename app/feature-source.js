/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-source.js — the elements a grading line can be made from (0.17, s-3311): a feature line, an alignment, an offset
 * alignment or a curve return, all read as one thing, plus the making of the three tools' lines and "Update vertical".
 * No DOM; the Node test drives it (bin/test-civilcraft-feature-source.mjs).
 *
 *   sourceOf(p, id) → { id, name, kind: 'feature'|'alignment'|'offset'|'curve', closed, sta0 (its first station), length, stroke,
 *                       problem, f (the source as a feature line: plan with arcs, elevations from the element's ACTIVE profile),
 *                       zAt(d) } | null        d = plan distance from its start
 *   stationed(src, interval) → a feature line with a vertex every `interval` along it (stations that are multiples of it);
 *                       interval 0 = only the vertices of its own geometry
 *   pickSource(p, w, tol, featureHit) → { kind: 'feature'|'alignment'|'offalign', id } | null
 *   stationAt(src, x, y) → the distance along the source of the nearest place
 *   build(p, meta, surfaces) → { pts, closed, missed } | { problem }    meta = what a made line keeps in `f.src`
 *   updateVertical(p, f, surfaces) → { f, moved, added, missed } | { problem }   plan unchanged; elevations made again
 */
import { flatten, stations, insertVertex, nearestOnFeature, offsetFeature, strokeDefault } from './featureline.js';
import { longOffset } from './feature-grade.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
/** An alignment's elements as feature-line vertices: straights, arcs as bulges, spirals in short straights. Each has its station. */
function fromAlignment(al) {
  const out = [];
  for (const e of al.elements) {
    if (e.type === 'arc') {
      const n = Math.max(1, Math.ceil(Math.abs(e.delta) / (Math.PI / 2)));   // a bulge past a half turn is refused: quarter turns
      for (let k = 0; k < n; k++) { const s = e.sta + (e.len * k) / n, q = al.pointAt(s); out.push({ x: q.x, y: q.y, sta: s, b: Math.tan(e.delta / n / 4) * (e.ccw ? 1 : -1) }); }
    } else if (e.type === 'line') out.push({ x: e.p0.x, y: e.p0.y, sta: e.sta });
    else { const n = Math.max(2, Math.ceil(e.len / 2)); for (let k = 0; k < n; k++) { const s = e.sta + (e.len * k) / n, q = al.pointAt(s); out.push({ x: q.x, y: q.y, sta: s }); } }
  }
  const q = al.pointAt(al.end);
  out.push({ x: q.x, y: q.y, sta: al.end });
  return out;
}

/** Of the stations `marks` (a profile may list one every few feet), those where the grade really breaks: between two of the line's
 *  own vertices a mark is kept only when a straight grade would miss its elevation by more than `tol`. */
function breaks(fixed, marks, z, tol) {
  const F = [...fixed].sort((a, b) => a - b), M = [...marks].sort((a, b) => a - b), out = [];
  const split = (a, b, list) => {
    let worst = -1, dev = tol;
    list.forEach((s, i) => { const d = Math.abs(z(s) - (z(a) + ((z(b) - z(a)) * (s - a)) / (b - a))); if (d > dev) { dev = d; worst = i; } });
    if (worst < 0) return;
    split(a, list[worst], list.slice(0, worst)); out.push(list[worst]); split(list[worst], b, list.slice(worst + 1));
  };
  for (let i = 1; i < F.length; i++) split(F[i - 1], F[i], M.filter((s) => s > F[i - 1] + 1e-6 && s < F[i] - 1e-6));
  return out;
}

export function sourceOf(p, id) {
  const units = p.state.units;
  if (/^f\d/.test(id)) {
    const f = (p.state.features || []).find((x) => x.id === id);
    if (!f) return null;
    const st = stations(f), length = st[st.length - 1];
    const src = { id, name: f.name, kind: 'feature', closed: f.closed === true, sta0: 0, length, stroke: f.stroke > 0 ? f.stroke : strokeDefault(units), problem: null, f, extra: [] };
    src.zAt = (d) => { const P = flatten(f); let at = 0; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); if (d <= at + l + 1e-9) return P[i - 1].z + (P[i].z - P[i - 1].z) * (l ? (d - at) / l : 0); at += l; } return P[P.length - 1].z; };
    return src;
  }
  const r = p.lineRef(id);
  if (!r) return null;
  const src = { id, name: r.name, kind: /^rt\d/.test(id) ? 'curve' : /^oa\d/.test(id) ? 'offset' : 'alignment', closed: false, sta0: 0, length: 0, stroke: r.stroke || strokeDefault(units), problem: null, f: null, extra: [] };
  if (!r.ok) { src.problem = r.errors[0] || 'line'; return src; }
  const clamp = (s) => Math.min(r.end, Math.max(r.start, s));
  src.sta0 = r.start; src.length = r.end - r.start;
  const zSta = (s) => r.z(clamp(s));
  src.zAt = (d) => zSta(r.start + d);
  const raw = fromAlignment(r.al);
  if (raw.some((q) => !fin(zSta(q.sta)))) { src.problem = 'noz'; return src; }
  src.f = { id: null, name: r.name, closed: false, use: 'off', pts: raw.map((q) => ({ x: q.x, y: q.y, z: zSta(q.sta), ...(q.b ? { b: q.b } : {}) })) };
  // the stations where the profile changes: they are vertices even with no interval, else the elevation between would be lost
  const marks = [];
  for (const v of r.profile?.curves || []) marks.push(v.bvc, v.pvi?.sta, v.evc);
  for (const v of r.pvis || r.profile?.pvis || []) marks.push(v.sta);
  for (const v of r.oa?.zs || []) marks.push(r.ofParent(v.sta));
  const inside = marks.filter((s) => fin(s) && s > r.start + 1e-6 && s < r.end - 1e-6);
  src.extra = breaks(raw.map((q) => q.sta), inside, zSta, units === 'm' ? 0.0015 : 0.005).map((s) => s - r.start);
  return src;
}

/** A vertex at plan distance d (kept where one is already there), its elevation from the source. */
function addAt(f, d, z) {
  const st = stations(f), n = f.pts.length, m = f.closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    if (d > st[i] + 1e-6 && d < st[i + 1] - 1e-6) { const g = insertVertex(f, i, (d - st[i]) / (st[i + 1] - st[i])); if (g === f) return f; if (fin(z)) g.pts[i + 1] = { ...g.pts[i + 1], z }; return g; }
  }
  return f;
}

export function stationed(src, interval = 0) {
  let f = { ...src.f, pts: src.f.pts.map((q) => ({ ...q })) };
  const ds = [...src.extra];
  if (interval > 0) {
    const step = Math.max(interval, src.length / 4000);
    for (let s = Math.ceil(src.sta0 / step - 1e-9) * step; s < src.sta0 + src.length - 1e-6; s += step) ds.push(s - src.sta0);
  }
  for (const d of ds.sort((a, b) => a - b)) f = addAt(f, d, src.kind === 'feature' ? NaN : src.zAt(d));
  return f;
}

/** The stretch from distance a to b of a stationed line (a closed line: b <= a goes round past its start). */
function stretch(src, f, a, b) {
  const wrap = src.closed && b <= a + 1e-9, L = src.length;
  let g = addAt(addAt(f, a, src.kind === 'feature' ? NaN : src.zAt(a)), b, src.kind === 'feature' ? NaN : src.zAt(b));
  const st = stations(g), n = g.pts.length, V = g.pts.map((q, i) => ({ q, d: st[i] }));
  const near = (d, x) => Math.abs(d - x) < 1e-5;
  let take;
  if (!src.closed) take = V.filter((v) => v.d >= a - 1e-5 && v.d <= b + 1e-5);
  else {
    const from = V.findIndex((v) => near(v.d, a % L) || near(v.d, a)), order = [...V.slice(Math.max(0, from)), ...V.slice(0, Math.max(0, from))], span = wrap ? L - a + b : b - a;
    take = order.filter((v) => ((v.d - a + L) % L) <= span + 1e-5 || near((v.d - a + L) % L, L));
  }
  const pts = take.map((v) => ({ ...v.q }));
  if (pts.length) delete pts[pts.length - 1].b;
  return { ...g, closed: false, pts: pts.length >= 2 ? pts : g.pts.slice(0, 0) };
}

/** `interval` off → 0; on and empty → the source's own. */
export const intervalOf = (src, meta) => (meta.ivOn ? (meta.iv > 0 ? meta.iv : src.stroke) : 0);

export function build(p, meta, surfaces = {}) {
  const src = sourceOf(p, meta.id);
  if (!src) return { problem: 'gone' };
  if (src.problem) return { problem: src.problem === 'noz' ? 'noz' : 'line', why: src.problem };
  const iv = intervalOf(src, meta), L = src.length;
  const dist = (s, d) => (fin(s) ? Math.min(L, Math.max(0, s - src.sta0)) : d);
  const a = dist(meta.a, 0), b = dist(meta.b, L);
  const whole = !fin(meta.a) && !fin(meta.b);
  if (meta.tool === 'long') {
    const r = longOffset(stationed(src, iv), { side: meta.side, from: a, to: b, off0: meta.off0 ?? 0, off1: meta.off1 ?? 0, mode: meta.mode, s0: meta.s0 ?? 0, s1: meta.s1 ?? 0, z0: meta.z0, z1: meta.z1, grade: meta.grade ?? 0, target: meta.target });
    return r.problem ? { problem: r.problem } : { pts: r.pts, closed: false, missed: 0 };
  }
  const base = stationed(src, iv);
  if (meta.tool === 'offset') {
    const r = offsetFeature(base, meta.dist, fin(meta.dz) ? { dz: meta.dz } : { slope: meta.slope ?? 0 });
    return r.f ? { pts: r.f.pts, closed: r.f.closed, missed: 0 } : { problem: 'offset', why: r.problem };
  }
  if (!whole && !(src.closed ? Math.abs(b - a) > 1e-6 : b - a > 1e-6)) return { problem: 'range' };
  const g = whole ? base : stretch(src, base, a, b);
  if (g.pts.length < 2) return { problem: 'range' };
  let pts = g.pts.map((q) => ({ ...q })), missed = 0;
  if (meta.profile === 'fg' || meta.profile === 'eg') {
    const sf = surfaces[meta.profile];
    if (!sf) return { problem: 'no' + meta.profile };
    pts = pts.map((q) => { const z = sf.elevationAt(q.x, q.y, 1e-6); if (fin(z)) return { ...q, z }; missed++; return q; });
    if (missed === pts.length) return { problem: 'off' };
  }
  return { pts, closed: g.closed === true, missed };
}

/** The elevations of line f made again from its source; its plan stays. Vertices the source has on the line (a new high point) are added. */
export function updateVertical(p, f, surfaces = {}) {
  const meta = f.src;
  if (!meta) return { problem: 'nosource' };
  const r = build(p, meta, surfaces);
  if (r.problem) return r;
  const ref = { pts: r.pts, closed: r.closed };
  let out = { ...f, pts: f.pts.map((q) => ({ ...q })) }, added = 0, moved = 0, missed = r.missed;
  const onSurface = meta.tool === 'drape' && (meta.profile === 'fg' || meta.profile === 'eg');
  if (!onSurface) for (const q of flatten(ref, { tol: 1e9, maxDeg: 360 })) {
    const k = nearestOnFeature(out, q.x, q.y);
    if (k && k.d < 0.005 && !out.pts.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.01)) {
      const n = out.pts.length, g = insertVertex(out, k.i, k.u);
      if (g !== out && g.pts.length === n + 1) { out = g; added++; }
    }
  }
  out = { ...out, pts: out.pts.map((q) => {
    if (onSurface) { const z = surfaces[meta.profile].elevationAt(q.x, q.y, 1e-6); if (fin(z)) return { ...q, z }; return q; }
    const k = nearestOnFeature(ref, q.x, q.y);
    if (!k) return q;
    moved = Math.max(moved, k.d);
    return { ...q, z: k.z };
  }) };
  return { f: out, moved, added, missed };
}

export function stationAt(src, x, y) {
  const k = nearestOnFeature(src.f, x, y);
  if (!k) return 0;
  const st = stations(src.f);
  return st[k.i] + k.u * (st[k.i + 1] - st[k.i]);
}

/** The nearest grading source at a plan point: `featureHit` is what the plan's own feature-line pick found. */
export function pickSource(p, w, tol, featureHit = null) {
  let best = null, bd = tol;
  const hit = featureHit && (p.state.features || []).find((f) => f.id === featureHit.id);
  if (hit) { const k = nearestOnFeature(hit, w.x, w.y); if (k && k.d <= bd) { bd = k.d; best = { kind: 'feature', id: hit.id }; } }
  const s = p.state;
  for (const [kind, list] of [['offalign', s.offsetAlignments || []], ['offalign', s.curveReturns || []], ['alignment', s.alignments || []]]) {
    for (const o of list) {
      if (o.on === false) continue;
      const r = p.lineRef(o.id);
      const k = r?.ok && r.al.stationOffset(w.x, w.y);
      if (!k) continue;
      const q = r.al.pointAt(Math.min(r.end, Math.max(r.start, k.sta))), d = Math.hypot(q.x - w.x, q.y - w.y);
      if (d < bd - 1e-9) { bd = d; best = { kind, id: o.id }; }
    }
  }
  return best;
}

