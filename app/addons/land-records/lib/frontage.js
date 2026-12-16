/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frontage.js — lots cut along a street frontage (0.15 MW.846). DOM-free, Node-tested (bin/test-landrecords.mjs). Canonical: tools/landrecords/sync.mjs copies it.
 *
 * An outline here is CivilCraft's own: [{ x, y, b? }], b the bulge of the side that STARTS at that corner (b = tan(Δ/4), positive turning
 * left). Curves stay curves: a lot line is intersected with each arc exactly and the areas are those of the arcs, not of chords.
 *
 *   curvedArea(pts) → area (square units)          curvedLength(pts, i) → length of side i
 *   cutCurved(pts, p, q, eps) → { ok, left: [pts], right: [pts] } | { ok: false, why: 'miss' | 'along' | 'ring' }   by the endless line p → q
 *   frontageLots(pts, { courses: [side numbers from 0], mode: 'slide' | 'swing', angle, pivot, areas: [a, …], fromEnd })
 *       → { ok, lots: [pts], fronts: [length along the frontage] } | { ok: false, why: 'ring' | 'front' | 'angle' | 'pivot' | 'area' | 'pieces', n? }
 *       Lots of the given areas are cut off one after another along the frontage (the sides named, which must follow one another, round a
 *       corner too); what is left is the last lot. slide: each lot line makes `angle` degrees with the frontage where it meets it (90 = square),
 *       measured from the direction the lots run. swing: each lot line runs through `pivot`, a point of the outline away from the frontage.
 *       The lots run counter-clockwise round the outline; fromEnd = from the other end of the frontage. n = which lot could not be cut.
 */
const TAU = Math.PI * 2;
const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };

function arcOf(a, b, bulge) {
  const chord = Math.hypot(b.x - a.x, b.y - a.y), ang = 4 * Math.atan(bulge), R = chord / (2 * Math.sin(Math.abs(ang) / 2));
  const h = R * Math.cos(Math.abs(ang) / 2) * Math.sign(bulge), ux = (b.x - a.x) / chord, uy = (b.y - a.y) / chord;
  const c = { x: (a.x + b.x) / 2 - uy * h, y: (a.y + b.y) / 2 + ux * h };
  return { c, R, a0: Math.atan2(a.y - c.y, a.x - c.x), sweep: ang };
}
const onArc = (arc, f) => { const th = arc.a0 + arc.sweep * f; return { x: arc.c.x + arc.R * Math.cos(th), y: arc.c.y + arc.R * Math.sin(th) }; };

function signedArea(pts) {
  let s = 0; const o = pts[0];   // taken about the first corner: a survey's coordinates are large and its lots small
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    s += (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
    if (p.b) { const a = arcOf(p, q, p.b), d = Math.abs(a.sweep); s += Math.sign(p.b) * a.R * a.R * (d - Math.sin(d)); }
  }
  return s / 2;
}
export const curvedArea = (pts) => Math.abs(signedArea(pts));
export function curvedLength(pts, i) {
  const a = pts[i], b = pts[(i + 1) % pts.length];
  return a.b ? arcOf(a, b, a.b).R * Math.abs(4 * Math.atan(a.b)) : Math.hypot(b.x - a.x, b.y - a.y);
}

export function cutCurved(pts, p, q, eps = 1e-9) {
  if (!Array.isArray(pts) || pts.length < 2) return { ok: false, why: 'ring' };
  const len = Math.hypot(q.x - p.x, q.y - p.y); if (!(len > 0)) return { ok: false, why: 'miss' };
  const ux = (q.x - p.x) / len, uy = (q.y - p.y) / len;
  const side = (v) => { const s = ux * (v.y - p.y) - uy * (v.x - p.x); return Math.abs(s) <= eps ? 0 : s; };
  const along = (v) => (v.x - p.x) * ux + (v.y - p.y) * uy;
  const nodes = [];   // the outline with a corner put in wherever a side crosses the line
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], sa = side(a), sb = side(b);
    if (!a.b) {
      nodes.push({ x: a.x, y: a.y, s: sa, b: 0 });
      if (sa === 0 && sb === 0) return { ok: false, why: 'along' };
      if (sa * sb < 0) { const t = sa / (sa - sb); nodes.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), s: 0, b: 0 }); }
      continue;
    }
    const arc = arcOf(a, b, a.b), m = along(arc.c), d = side(arc.c), hits = [];
    if (arc.R - Math.abs(d) > eps) {
      const k = Math.sqrt((arc.R - d) * (arc.R + d));
      for (const at of [m - k, m + k]) {
        const v = { x: p.x + ux * at, y: p.y + uy * at };
        const f = wrap((Math.atan2(v.y - arc.c.y, v.x - arc.c.x) - arc.a0) * Math.sign(arc.sweep)) / Math.abs(arc.sweep);
        if (f > 0 && f < 1 && Math.hypot(v.x - a.x, v.y - a.y) > eps && Math.hypot(v.x - b.x, v.y - b.y) > eps) hits.push({ f, v });
      }
      hits.sort((x, y) => x.f - y.f);
    }
    let from = 0, here = { x: a.x, y: a.y, s: sa };
    for (const h of [...hits, { f: 1 }]) {
      nodes.push({ ...here, b: Math.tan(arc.sweep * (h.f - from) / 4) });
      if (h.v) here = { x: h.v.x, y: h.v.y, s: 0 };
      from = h.f;
    }
  }
  const N = nodes.length;
  const mid = nodes.map((a, i) => { const b = nodes[(i + 1) % N]; return side(a.b ? onArc(arcOf(a, b, a.b), 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); });
  const cuts = [];   // a corner on the line is a crossing when the outline changes side there, a touch when it does not
  for (let i = 0; i < N; i++) if (nodes[i].s === 0 && mid[(i + N - 1) % N] * mid[i] < 0) cuts.push(i);
  if (cuts.length < 2) return { ok: false, why: 'miss' };
  if (cuts.length % 2) return { ok: false, why: 'along' };
  cuts.sort((i, j) => along(nodes[i]) - along(nodes[j]));
  const next = nodes.map((_, i) => (i + 1) % N), pt = nodes.map((v) => ({ ...v })), of = mid.slice();
  for (let k = 0; k < cuts.length; k += 2) {
    const a = cuts[k], b = cuts[k + 1], a2 = pt.length, b2 = a2 + 1;
    pt.push({ ...pt[a] }, { ...pt[b] }); of.push(of[a], of[b]);
    next[a2] = next[a]; next[b2] = next[b]; next[a] = b2; next[b] = a2;
    pt[a].b = 0; pt[b].b = 0; of[a] = 0; of[b] = 0;   // the lot line itself
  }
  const seen = new Uint8Array(pt.length), left = [], right = [];
  for (let s0 = 0; s0 < pt.length; s0++) {
    if (seen[s0]) continue;
    const r = []; let s = 0, i = s0, guard = pt.length + 2;
    while (!seen[i] && guard-- > 0) { seen[i] = 1; r.push(pt[i].b ? { x: pt[i].x, y: pt[i].y, b: pt[i].b } : { x: pt[i].x, y: pt[i].y }); if (of[i]) s = of[i]; i = next[i]; }
    if (r.length < 2 || curvedArea(r) <= eps * eps) continue;
    (s > 0 ? left : right).push(r);
  }
  if (!left.length || !right.length) return { ok: false, why: 'miss' };
  return { ok: true, left, right };
}

const reversed = (pts) => pts.map((_, k) => { const n = pts.length, v = pts[n - 1 - k], b = pts[(2 * n - 2 - k) % n].b; return b ? { x: v.x, y: v.y, b: -b } : { x: v.x, y: v.y }; });
const mirrored = (pts) => pts.map((v) => (v.b ? { x: -v.x, y: v.y, b: -v.b } : { x: -v.x, y: v.y }));
/** How far q lies from side i. */
function sideDist(pts, i, q) {
  const a = pts[i], b = pts[(i + 1) % pts.length];
  if (a.b) {
    const arc = arcOf(a, b, a.b), f = wrap((Math.atan2(q.y - arc.c.y, q.x - arc.c.x) - arc.a0) * Math.sign(arc.sweep)) / Math.abs(arc.sweep);
    if (f <= 1) return Math.abs(Math.hypot(q.x - arc.c.x, q.y - arc.c.y) - arc.R);
    return Math.min(Math.hypot(q.x - a.x, q.y - a.y), Math.hypot(q.x - b.x, q.y - b.y));
  }
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
}

export function frontageLots(input, { courses, mode = 'slide', angle = 90, pivot = null, areas = [], fromEnd = false } = {}) {
  const no = (why, extra = {}) => ({ ok: false, why, ...extra });
  if (!Array.isArray(input) || input.length < 2) return no('ring');
  const n = input.length, o = input[0];
  let pts = input.map((v) => ({ x: v.x - o.x, y: v.y - o.y, ...(v.b ? { b: v.b } : {}) }));
  let piv = pivot ? { x: pivot.x - o.x, y: pivot.y - o.y } : null;
  if (fromEnd) { pts = mirrored(pts); if (piv) piv = { x: -piv.x, y: piv.y }; }
  let set = new Set((courses || []).filter((i) => Number.isInteger(i) && i >= 0 && i < n));
  if (signedArea(pts) < 0) { pts = reversed(pts); set = new Set([...set].map((i) => (2 * n - 2 - i) % n)); }
  const starts = [...set].filter((i) => !set.has((i + n - 1) % n));
  if (starts.length !== 1) return no('front');
  const total = curvedArea(pts), size = Math.sqrt(total), eps = size * 1e-10;
  const want = areas.filter((a) => a > 0).slice(0, 199);
  if (!want.length || want.reduce((m, a) => m + a, 0) >= total * (1 - 1e-12)) return no('area', { n: 1 });
  const alpha = (Number(angle) * Math.PI) / 180;
  if (mode === 'slide' && !(Number(angle) >= 5 && Number(angle) <= 175)) return no('angle');
  if (mode === 'swing') {
    if (!piv) return no('pivot');
    let back = Infinity, front = Infinity;
    for (let i = 0; i < n; i++) { const d = sideDist(pts, i, piv); if (set.has(i)) front = Math.min(front, d); else back = Math.min(back, d); }
    if (!(back <= size * 1e-6) || front <= size * 1e-6) return no('pivot');
  }

  // the frontage as pieces in turn: each side, and between two sides the turn at their corner (the line swings round it)
  const segs = [];
  const head = (i, f) => { const a = pts[i], b = pts[(i + 1) % n]; if (!a.b) return Math.atan2(b.y - a.y, b.x - a.x); const arc = arcOf(a, b, a.b); return arc.a0 + arc.sweep * f + (Math.sign(arc.sweep) * Math.PI) / 2; };
  for (let k = 0, i = starts[0], run = 0; k < set.size; k++, i = (i + 1) % n) {
    const a = pts[i], b = pts[(i + 1) % n], len = curvedLength(pts, i), arc = a.b ? arcOf(a, b, a.b) : null, at0 = run;
    if (k) { const h0 = head((i + n - 1) % n, 1), turn = Math.atan2(Math.sin(head(i, 0) - h0), Math.cos(head(i, 0) - h0));
      if (Math.abs(turn) > 1e-9) segs.push({ steps: Math.max(4, Math.ceil(Math.abs(turn) / 0.02)), at: (f) => ({ x: a.x, y: a.y, th: h0 + turn * f, run: at0 }) }); }
    segs.push({ steps: 240, at: (f) => ({ ...(arc ? onArc(arc, f) : { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }), th: head(i, f), run: at0 + len * f }) });
    run += len;
  }
  const length = segs[segs.length - 1].at(1).run;
  const where = (u) => { const k = Math.min(segs.length - 1, Math.floor(u)); return segs[k].at(u - k); };

  const lots = [], fronts = [];
  let rest = pts, u0 = 0, run0 = 0;
  const cutAt = (u) => {
    const w = where(u), tx = Math.cos(w.th), ty = Math.sin(w.th);
    let dx, dy;
    if (mode === 'swing') { dx = piv.x - w.x; dy = piv.y - w.y; if (!(tx * dy - ty * dx > eps)) return { why: 'miss' }; }
    else { dx = Math.cos(w.th + alpha); dy = Math.sin(w.th + alpha); }
    const l = Math.hypot(dx, dy); if (!(l > eps)) return { why: 'miss' };
    const r = cutCurved(rest, w, { x: w.x + (dx / l) * size, y: w.y + (dy / l) * size }, eps);
    if (!r.ok) return r;
    if (r.left.length !== 1 || r.right.length !== 1) return { why: 'pieces' };
    return { ok: true, lot: r.left[0], rest: r.right[0], a: curvedArea(r.left[0]), run: w.run };
  };
  for (let k = 0; k < want.length; k++) {
    const A = want[k];
    if (!(A < curvedArea(rest))) return no('area', { n: k + 1 });
    let prev = { u: u0, a: 0 }, found = null, pieces = false;
    for (let s = Math.floor(u0); s < segs.length && !found; s++) {
      const N = segs[s].steps;
      for (let j = 0; j <= N && !found; j++) {
        const u = s + Math.min(j / N, 1 - 1e-12);
        if (u <= u0 + 1e-9) continue;
        const got = cutAt(u);
        if (!got.ok) { if (got.why === 'pieces') { pieces = true; prev = null; } continue; }
        if (prev && prev.a < A && got.a >= A) {
          let lo = prev.u, hi = u, best = got;
          for (let it = 0; it < 100 && Math.abs(best.a - A) > 1e-12 * total; it++) {
            let m = (lo + hi) / 2, v = cutAt(m);
            if (!v.ok) { m += (hi - lo) * 1e-3; v = cutAt(m); if (!v.ok) break; }   // a corner exactly on the line: a hair further on
            if (v.a < A) lo = m; else hi = m;
            if (Math.abs(v.a - A) <= Math.abs(best.a - A)) { best = v; best.u = m; }
          }
          if (Math.abs(best.a - A) <= 1e-7 * total) found = { ...best, u: best.u ?? u };
        }
        prev = { u, a: got.a };
      }
    }
    if (!found && prev && prev.u > u0 && Math.abs(prev.a - A) <= 1e-9 * total) found = { ...cutAt(prev.u), u: prev.u };   // the last line the frontage allows
    if (!found) return no(pieces ? 'pieces' : 'area', { n: k + 1 });
    lots.push(found.lot); fronts.push(found.run - run0);
    rest = found.rest; u0 = found.u; run0 = found.run;
  }
  lots.push(rest); fronts.push(Math.max(0, length - run0));
  const back = (ring) => (fromEnd ? mirrored(ring) : ring).map((v) => ({ x: v.x + o.x, y: v.y + o.y, ...(v.b ? { b: v.b } : {}) }));
  return { ok: true, lots: lots.map(back), fronts };
}
