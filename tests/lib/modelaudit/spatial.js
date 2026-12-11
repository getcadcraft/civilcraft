// SPDX-License-Identifier: Apache-2.0
/**
 * spatial.js: two geometry audit rules on plain input (market watch row MW.196): walls attached to a roof that the roof does not
 * cover, and floor area that two rooms claim or no room claims. No DOM, no IFC, no host modules; plan lengths in millimetres, 64-bit.
 *
 *   roofCover(walls, { minStretch = 50, step = 25 }) → [{ wall, kind, length, open: [{ from, len }], low: [{ from, len }] }]
 *       walls = [{ id, label, points: [[x, y]…] (the center line; a curve already sampled),
 *                  roof: null (the thing it is attached to is gone) | 'lost' (the roof is there but has no surface to work out)
 *                        | { under(x, y) → the underside's height above the wall's base, or null where no roof is above } }]
 *       kind  'gone' | 'lost' | 'bare' (no roof above any of it) | 'part' | 'low' (covered, but the roof is at or under the base)
 *       The line is looked at every `step`; each change is then found by halving. Stretches under `minStretch` are ignored.
 *
 *   regions({ all, none }) → [{ area, at: [x, y] }]   the connected pieces of: inside every shape of `all`, outside every shape of
 *       `none`. A shape is a list of rings read even-odd (an outline and its holes). Scanline over every corner and crossing.
 *
 *   roomArea(levels, { min = 500000 mm² }) → { overlaps: [{ level, a, b, area, at }], unclaimed: [{ level, slab, area, at }],
 *                                              multi: [{ level, room, slabs }] }
 *       levels = [{ level, rooms: [{ id, label, poly, holes }], slabs: [{ id, label, poly, holes, openings: [ring…] }],
 *                   walls: [ring…] (wall footprints: floor under a wall is nobody's room and is not listed) }]
 */

export const ROOF_MIN_STRETCH = 50;
export const ROOM_MIN_AREA = 500000;
const ON_TWO = 100000;   // mm²: a room stands on a slab when more than 0.1 m² of it does
const SLIVER = 0.5;      // mm: narrower than this is where two faces coincide, not floor

// ------------------------------------------------------------------------------------------------------------ roof cover
export function roofCover(walls, { minStretch = ROOF_MIN_STRETCH, step = 25 } = {}) {
  const out = [];
  for (const wall of walls || []) {
    const P = wall.points || [], seg = [];
    let length = 0;
    for (let i = 0; i + 1 < P.length; i++) { const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); if (d > 0) { seg.push({ a: P[i], b: P[i + 1], s: length, d }); length += d; } }
    const done = (kind, open = [], low = []) => out.push({ wall, kind, length, open, low });
    if (wall.roof === null) { done('gone'); continue; }
    if (wall.roof === 'lost') { done('lost'); continue; }
    if (!wall.roof || !length) continue;
    let k = 0;
    const state = (s) => {
      while (k > 0 && s < seg[k].s) k--;
      while (k < seg.length - 1 && s > seg[k].s + seg[k].d) k++;
      const g = seg[k], f = Math.min(1, Math.max(0, (s - g.s) / g.d));
      const z = wall.roof.under(g.a[0] + (g.b[0] - g.a[0]) * f, g.a[1] + (g.b[1] - g.a[1]) * f);
      return z === null || z === undefined ? 'open' : z <= 1e-6 ? 'low' : 'ok';
    };
    const n = Math.max(1, Math.ceil(length / step)), runs = [];
    let prevS = 0, cur = state(0), from = 0;
    for (let i = 1; i <= n; i++) {
      const s = i === n ? length : (length * i) / n, st = state(s);
      if (st !== cur) {
        let lo = prevS, hi = s;
        for (let j = 0; j < 40; j++) { const m = (lo + hi) / 2; if (state(m) === cur) lo = m; else hi = m; }
        runs.push({ state: cur, from, len: hi - from });
        from = hi; cur = state(hi);
      }
      prevS = s;
    }
    runs.push({ state: cur, from, len: length - from });
    const merged = (want) => {
      const list = [];
      for (const r of runs) {
        if (r.state !== want) continue;
        const last = list[list.length - 1];
        if (last && r.from - (last.from + last.len) < 1e-3) last.len = r.from + r.len - last.from; else list.push({ from: r.from, len: r.len });
      }
      return list.filter((r) => r.len >= minStretch);
    };
    const open = merged('open'), low = merged('low');
    if (!open.length && !low.length) continue;
    const bare = open.reduce((a, r) => a + r.len, 0) >= length - minStretch;
    done(bare ? 'bare' : open.length ? 'part' : 'low', open, low);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------- plan regions
function edgesOf(shapes) {
  const E = [];
  shapes.forEach((rings, shape) => {
    for (const r of rings) {
      if (!r || r.length < 3) continue;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        E.push({ x0: a[0], y0: a[1], x1: b[0], y1: b[1], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]), shape });
      }
    }
  });
  return E.sort((p, q) => p.lo - q.lo);
}
const xAt = (e, y) => e.x0 + ((e.x1 - e.x0) * (y - e.y0)) / (e.y1 - e.y0);
/** Every y a strip must end at: each corner, and each place two edges cross. */
function stops(E) {
  const ys = [];
  for (let i = 0; i < E.length; i++) {
    const p = E[i];
    ys.push(p.y0, p.y1);
    for (let j = i + 1; j < E.length && E[j].lo <= p.hi; j++) {
      const q = E[j];
      const ax = p.x1 - p.x0, ay = p.y1 - p.y0, bx = q.x1 - q.x0, by = q.y1 - q.y0, den = ax * by - ay * bx;
      if (Math.abs(den) <= 1e-12 * Math.hypot(ax, ay) * Math.hypot(bx, by)) continue;
      const t = ((q.x0 - p.x0) * by - (q.y0 - p.y0) * bx) / den, u = ((q.x0 - p.x0) * ay - (q.y0 - p.y0) * ax) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1) ys.push(p.y0 + ay * t);
    }
  }
  ys.sort((a, b) => a - b);
  return ys.filter((y, i) => !i || y - ys[i - 1] > 1e-7);
}
// an interval across a strip: a, b = its ends at mid-height; ea, eb = the edges that make them
const both = (A, B) => {
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    const l = A[i].a > B[j].a ? A[i] : B[j], r = A[i].b < B[j].b ? A[i] : B[j];
    if (r.b > l.a) out.push({ a: l.a, ea: l.ea, b: r.b, eb: r.eb });
    if (A[i].b < B[j].b) i++; else j++;
  }
  return out;
};
const less = (A, cuts) => {   // cuts sorted by a; they may overlap each other
  const out = [];
  for (const x of A) {
    let a = x.a, ea = x.ea;
    for (const c of cuts) {
      if (c.b <= a) continue;
      if (c.a >= x.b) break;
      if (c.a > a) out.push({ a, ea, b: c.a, eb: c.ea });
      a = c.b; ea = c.eb;
      if (a >= x.b) break;
    }
    if (a < x.b) out.push({ a, ea, b: x.b, eb: x.eb });
  }
  return out;
};

export function regions({ all = [], none = [] } = {}) {
  if (!all.length) return [];
  const E = edgesOf([...all, ...none]), Y = stops(E), nAll = all.length;
  const traps = [], parent = [];
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  let next = 0, active = [], prev = [];
  for (let k = 0; k + 1 < Y.length; k++) {
    const y0 = Y[k], y1 = Y[k + 1], mid = (y0 + y1) / 2;
    while (next < E.length && E[next].lo < mid) active.push(E[next++]);
    active = active.filter((e) => e.hi > mid);
    const per = new Map();
    for (const e of active) { let l = per.get(e.shape); if (!l) per.set(e.shape, (l = [])); l.push({ x: xAt(e, mid), e }); }
    const spans = (shape) => {
      const l = per.get(shape);
      if (!l) return [];
      l.sort((p, q) => p.x - q.x);
      const out = [];
      for (let i = 0; i + 1 < l.length; i += 2) out.push({ a: l[i].x, ea: l[i].e, b: l[i + 1].x, eb: l[i + 1].e });
      return out;
    };
    let run = spans(0);
    for (let s = 1; s < nAll && run.length; s++) run = both(run, spans(s));
    if (run.length) {
      const cuts = [];
      for (const shape of per.keys()) if (shape >= nAll) cuts.push(...spans(shape));
      cuts.sort((p, q) => p.a - q.a);
      run = less(run, cuts);
    }
    const row = [];
    for (const r of run) {
      if (r.b - r.a < SLIVER) continue;
      const id = traps.length;
      parent.push(id);
      traps.push({ area: (r.b - r.a) * (y1 - y0), at: [(r.a + r.b) / 2, mid] });
      const here = { id, bottom: [xAt(r.ea, y0), xAt(r.eb, y0)], top: [xAt(r.ea, y1), xAt(r.eb, y1)] };
      for (const p of prev) if (Math.min(p.top[1], here.bottom[1]) - Math.max(p.top[0], here.bottom[0]) > SLIVER) parent[find(id)] = find(p.id);
      row.push(here);
    }
    prev = row;
  }
  const pieces = new Map();
  traps.forEach((t, i) => {
    const root = find(i);
    let p = pieces.get(root);
    if (!p) pieces.set(root, (p = { area: 0, best: 0, at: t.at }));
    p.area += t.area;
    if (t.area > p.best) { p.best = t.area; p.at = t.at; }
  });
  return [...pieces.values()].map((p) => ({ area: p.area, at: p.at })).sort((a, b) => b.area - a.area);
}

// ------------------------------------------------------------------------------------------------------------- room area
const box = (ring) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; };
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const total = (list) => list.reduce((s, p) => s + p.area, 0);

export function roomArea(levels, { min = ROOM_MIN_AREA } = {}) {
  const overlaps = [], unclaimed = [], multi = [];
  for (const L of levels || []) {
    const rooms = (L.rooms || []).filter((r) => r.poly?.length >= 3).map((r) => ({ r, box: box(r.poly), rings: [r.poly, ...(r.holes || [])] }));
    const walls = (L.walls || []).filter((p) => p?.length >= 3).map((p) => ({ box: box(p), rings: [p] }));
    for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
      if (!meet(rooms[i].box, rooms[j].box)) continue;
      const pieces = regions({ all: [rooms[i].rings, rooms[j].rings] }), area = total(pieces);
      if (area > min) overlaps.push({ level: L, a: rooms[i].r, b: rooms[j].r, area, at: pieces[0].at });
    }
    const on = new Map();
    for (const slab of L.slabs || []) {
      if (!(slab.poly?.length >= 3)) continue;
      const bx = box(slab.poly), rings = [slab.poly, ...(slab.holes || [])];
      const openings = (slab.openings || []).filter((p) => p?.length >= 3).map((p) => [p]);
      const here = rooms.filter((x) => meet(x.box, bx));
      for (const x of here) if (total(regions({ all: [rings, x.rings], none: openings })) > ON_TWO) { if (!on.has(x.r)) on.set(x.r, []); on.get(x.r).push(slab); }
      const none = [...openings, ...here.map((x) => x.rings), ...walls.filter((x) => meet(x.box, bx)).map((x) => x.rings)];
      for (const p of regions({ all: [rings], none })) if (p.area > min) unclaimed.push({ level: L, slab, area: p.area, at: p.at });
    }
    for (const [room, slabs] of on) if (slabs.length > 1) multi.push({ level: L, room, slabs });
  }
  return { overlaps, unclaimed, multi };
}
