/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model-rooms.js — rooms and the building's outline found from the walls (0.5 part 3, BM.6). No DOM: bin/test-bimcraft.mjs
 * --model runs it in Node. Plan millimetres.
 *
 *   planLoops(polys) → { rooms: [{ poly, holes, area, perimeter, centroid }], outlines: [{ poly, area, perimeter }] }
 *     polys = the walls' joined outlines (model-walls.js wallOutlines). Rooms are the closed spaces the walls enclose
 *     (their inner faces, anticlockwise; free-standing walls inside a room are its holes); outlines are the building's outer
 *     faces (anticlockwise), one per separate building on the level.
 *   loopAt(loops, p) → the room (or outline) containing p (the smallest), or null
 *   planLoops(polys, { near: false }) (FX.1107) turns off the weld of a corner that stands a hair off another wall's outline (nearTouch below)
 *   planLoops(polys, { lines }) (0.10, bk-tools-a-10): lines = [[a, b]…] are boundaries with no thickness (room separators, area
 *     boundaries). A line bounds on both of its sides; the part of it inside a wall is ignored; an end that reaches nothing bounds
 *     nothing (the loop goes round it and it is taken out again). With no lines the result is what it always was.
 *
 * How: every edge of every outline, split where edges cross or overlap (a T wall's end lies along the through wall's face);
 * a piece is on the boundary of the walls when one side of it is inside a wall and the other is not; turned so the free
 * side is on its left, the pieces are walked into closed loops (at a point where several meet, the next piece is the first
 * one clockwise from the way back). A loop going anticlockwise is a room; clockwise, the outside round a building (its
 * outline, turned round) or round an island inside a room (a hole).
 */
const EPS = 1e-6;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

export function planLoops(polys, { snap = 1e-3, lines = [], near: weld = true } = {}) {
  const edges = [];
  const own = [];   // which wall outline each wall edge belongs to
  polys.forEach((p, pi) => { for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > EPS) { edges.push([a, b]); own.push(pi); } } });
  const wallEdges = edges.length;   // the edges after these are lines (no thickness)
  const near = weld ? nearTouch(edges, own) : { welds: [], cuts: [] };   // FX.1107: a corner that stops a hair short of another wall's face (a curved wall's faceted face) is welded to it
  for (const l of lines || []) { const a = l[0], b = l[1]; if (a && b && Math.hypot(b[0] - a[0], b[1] - a[1]) > EPS) edges.push([[a[0], a[1]], [b[0], b[1]]]); }
  // split every edge at the points where others cross or touch it
  const cuts = edges.map(() => [0, 1]);
  for (const [f, t] of near.cuts) cuts[f].push(t);
  // #1995: only pairs whose boxes meet are tested (every edge against every other was O(n²): 10 s of a 3,400-wall set of sheets). Each box
  // is grown by more than any test below can reach past its edge (t, u within EPS of [0, 1]; collinear ends inside), so the pairs left out
  // are exactly ones the tests turn down: the same cuts, in a different order, which the sort below makes the same.
  for (const [i, j] of edgePairs(edges)) {
    const [a, b] = edges[i], [c, d] = edges[j];
    const r = sub(b, a), s = sub(d, c), den = cross(r, s), ca = sub(c, a);
    if (Math.abs(den) < 1e-12 * Math.hypot(...r) * Math.hypot(...s)) {
      // parallel: overlapping when collinear — each cut at the other's ends
      if (Math.abs(cross(ca, r)) > 1e-6 * Math.hypot(...r)) continue;
      const rr = dot(r, r), ss = dot(s, s);
      for (const q of [c, d]) { const t = dot(sub(q, a), r) / rr; if (t > EPS && t < 1 - EPS) cuts[i].push(t); }
      for (const q of [a, b]) { const t = dot(sub(q, c), s) / ss; if (t > EPS && t < 1 - EPS) cuts[j].push(t); }
      continue;
    }
    const t = cross(ca, s) / den, u = cross(ca, r) / den;
    if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) continue;
    if (t > EPS && t < 1 - EPS) cuts[i].push(t);
    if (u > EPS && u < 1 - EPS) cuts[j].push(u);
  }
  // FX.610: nodes merge by distance, not by a rounded key. Math.round(x / snap) sent two copies of one point to different keys when x / snap
  // landed on a tie (-115.8875 / 0.001 = -115887.5) and the two computations differed by one bit. A grid of cells snap wide; a point joins the
  // first node within snap in its own or a neighbouring cell.
  const pts = new Map();
  const cells = new Map();
  let nodeN = 0;
  const redirect = new Map();   // FX.1107: a welded corner's own spot -> the node of the point it is welded to
  const node = (p) => {
    const cx = Math.floor(p[0] / snap), cy = Math.floor(p[1] / snap);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const k of cells.get((cx + dx) + ',' + (cy + dy)) || []) {
        const q = pts.get(k);
        if (Math.abs(q[0] - p[0]) <= snap && Math.abs(q[1] - p[1]) <= snap) return redirect.get(k) || k;
      }
    }
    const k = 'n' + (nodeN++);
    pts.set(k, [p[0], p[1]]);
    const ck = cx + ',' + cy;
    if (!cells.has(ck)) cells.set(ck, []);
    cells.get(ck).push(k);
    return k;
  };
  for (const { v, foot } of near.welds) {   // the weld: the corner's spot answers with the node of the point on the other wall's edge
    const main = node(foot), k = 'w' + (nodeN++);
    pts.set(k, [v[0], v[1]]); redirect.set(k, main);
    const ck = Math.floor(v[0] / snap) + ',' + Math.floor(v[1] / snap);
    if (!cells.has(ck)) cells.set(ck, []);
    cells.get(ck).push(k);
  }
  const pieces = new Map();
  edges.forEach(([a, b], i) => {
    const ts = [...new Set(cuts[i].map((x) => Math.round(x * 1e9) / 1e9))].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const p = [a[0] + (b[0] - a[0]) * ts[k], a[1] + (b[1] - a[1]) * ts[k]], q = [a[0] + (b[0] - a[0]) * ts[k + 1], a[1] + (b[1] - a[1]) * ts[k + 1]];
      const kp = node(p), kq = node(q);
      if (kp === kq) continue;
      const id = kp < kq ? kp + '|' + kq : kq + '|' + kp;   // ids are 'n<number>': any fixed order of the pair will do
      if (!pieces.has(id)) pieces.set(id, [kp, kq, i >= wallEdges, p, q]);   // a line lying along a wall's face is the wall's face
    }
  });
  // which pieces are on the boundary, turned so the free side is on the left
  const inside = insideAny(polys);   // #1995: polys.some(inPoly) through a grid of their boxes (a point outside a box is never inside it)
  const out = new Map();   // node → [{ to, ang }]
  const push = (from, to) => {
    if (!out.has(from)) out.set(from, []);
    const a = pts.get(from), b = pts.get(to);
    out.get(from).push({ to, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), used: false });
  };
  for (const [kp, kq, line, p, q] of pieces.values()) {   // where a piece lies is read from the outlines as drawn (p, q), not from a welded node
    const d = sub(q, p), L = Math.hypot(...d);
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], n = [-d[1] / L, d[0] / L], h = Math.min(0.5, L / 4);
    const left = inside(m[0] + n[0] * h, m[1] + n[1] * h), right = inside(m[0] - n[0] * h, m[1] - n[1] * h);
    if (line) {   // free space on both sides: it bounds both (once each way); inside a wall it bounds nothing
      if (!left) push(kp, kq);
      if (!right) push(kq, kp);
      continue;
    }
    if (left === right) continue;
    if (left) push(kq, kp); else push(kp, kq);   // free on the left
  }
  // walk the loops
  const loops = [];
  for (const [start, list] of out) for (const e0 of list) {
    if (e0.used) continue;
    const loop = [start];
    let cur = start, e = e0, guard = 0;
    while (e && !e.used && guard++ < 100000) {
      e.used = true;
      const at = e.to;
      if (at === start) break;
      loop.push(at);
      const back = Math.atan2(pts.get(cur)[1] - pts.get(at)[1], pts.get(cur)[0] - pts.get(at)[0]);
      // the first piece clockwise from the way back
      let best = null, bestA = Infinity;
      for (const c of out.get(at) || []) {
        if (c.used) continue;
        let a = back - c.ang; while (a <= 1e-9) a += 2 * Math.PI; while (a > 2 * Math.PI + 1e-9) a -= 2 * Math.PI;
        if (a < bestA) { bestA = a; best = c; }
      }
      cur = at; e = best;
    }
    if (loop.length >= 3 && e && e.to === start) loops.push(clean(edges.length > wallEdges ? unspur(loop.map((k) => pts.get(k))) : loop.map((k) => pts.get(k))));
  }
  const rooms = [], islands = [], outlines = [];
  for (const l of loops) {
    if (l.length < 3) continue;
    const A = area(l);
    if (A > 1) rooms.push({ poly: l, holes: [], area: A, perimeter: perim(l), centroid: centroid(l) });
    else if (A < -1) islands.push(l);
  }
  // a clockwise loop inside a room is an island in it (a hole); otherwise it runs round a building
  for (const l of islands) {
    const host = rooms.filter((r) => inPoly(l[0][0], l[0][1], r.poly)).sort((a, b) => a.area - b.area)[0];
    if (host && Math.abs(area(l)) < host.area) host.holes.push(l.slice().reverse());
    else { const o = l.slice().reverse(); outlines.push({ poly: o, area: area(o), perimeter: perim(o) }); }
  }
  for (const r of rooms) {
    if (!r.holes.length) continue;
    r.area -= r.holes.reduce((s, h) => s + area(h), 0);
    r.perimeter += r.holes.reduce((s, h) => s + perim(h), 0);
  }
  rooms.sort((a, b) => a.centroid[1] - b.centroid[1] || a.centroid[0] - b.centroid[0]);
  return { rooms, outlines };
}

/** The smallest loop containing p (rooms: not inside one of its holes), or null. */
export function loopAt(loops, p) {
  return loops.filter((l) => inPoly(p[0], p[1], l.poly) && !(l.holes || []).some((h) => inPoly(p[0], p[1], h))).sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0] || null;
}

/**
 * 0.12 DOME.28: the loop a ceiling covers. A ceiling by room or by building follows the walls (its seed); a ceiling by OUTLINE (mode 'outline')
 * keeps the outline it was drawn with (c.points) and covers exactly that. null when there is nothing to cover.
 */
export function ceilingLoop(c, L) {
  if (c.mode === 'outline') return c.points && c.points.length >= 3 ? { poly: c.points, holes: [], area: Math.abs(area(c.points)), perimeter: perim(c.points), centroid: centroid(c.points) } : null;
  return loopAt(c.mode === 'building' ? L.outlines : L.rooms, c.seed);
}

export function area(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; }
export function perim(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; }
export function centroid(p) {
  let A = 0, x = 0, y = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = a[0] * b[1] - b[0] * a[1]; A += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; }
  return Math.abs(A) < 1e-9 ? p[0] : [x / (3 * A), y / (3 * A)];
}
/** A point well inside a polygon (for a label): the centroid when it is inside, else the middle of the widest span through it. */
export function labelPoint(p) {
  const c = centroid(p);
  if (inPoly(c[0], c[1], p)) return c;
  const xs = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if ((a[1] > c[1]) !== (b[1] > c[1])) xs.push(a[0] + (c[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
  }
  xs.sort((a, b) => a - b);
  let best = null;
  for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  return best ? [(best[0] + best[1]) / 2, c[1]] : c;
}

/**
 * FX.1107 (2026-12-11): a partition that ends on a curved wall closed no room. The partition's end is cut on the wall's true circle, but the wall's
 * outline is a polygon of chords (a few millimetres inside the circle), so the corners of the cut stood a hair off the wall's outline, the two
 * shared no point, and the loop did not close (16 radial partitions on a circular wall made 2 rooms; ending them 100 mm inside it, where their
 * sides cross the facets, made 16). A corner of one wall's outline within a few millimetres of another wall's outline edge (but not on it) is
 * WELDED to the nearest point of that edge: the same node, and the edge is cut there. Where the pieces lie, and which side of them is a wall,
 * is still read from the outlines as drawn. Returns { welds: [{ v, foot }], cuts: [[edge, t]] }.
 */
export const NEAR_TOUCH = 5;
/** What a curved wall's faceted outline can stand off its true circle (the sag of a facet, about length x turn / 8), capped: more is a real gap. */
const FACET_TOL_MAX = 30;
function nearTouch(edges, own) {
  const res = { welds: [], cuts: [] }, n = own.length;
  if (n < 2) return res;
  // per edge: how far a corner may stand off it. A facet of a curve (its neighbours in the outline turn by a few degrees) stands off by its sag.
  const first = [], last = [];
  for (let i = 0; i < n; i++) { if (i === 0 || own[i - 1] !== own[i]) first[own[i]] = i; last[own[i]] = i; }
  const turn = (i, j) => { const u = sub(edges[i][1], edges[i][0]), v = sub(edges[j][1], edges[j][0]); return Math.abs(Math.atan2(cross(u, v), dot(u, v))); };
  const tol = edges.slice(0, n).map((e, i) => {
    const o = own[i], prev = i === first[o] ? last[o] : i - 1, next = i === last[o] ? first[o] : i + 1;
    if (prev === i || next === i) return NEAR_TOUCH;
    const L = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]), th = Math.max(turn(prev, i), turn(i, next));
    return th > 1e-4 && th < 0.5 && L < 3000 ? Math.max(NEAR_TOUCH, Math.min(FACET_TOL_MAX, 1.25 * L * th / 8)) : NEAR_TOUCH;
  });
  const grow = Math.max(...tol), best = new Map();   // corner -> the nearest edge of another outline within its tolerance
  for (const [i, j] of edgePairs(edges.slice(0, n), grow)) {
    if (own[i] === own[j]) continue;
    for (const [e, f] of [[i, j], [j, i]]) {
      for (const k of [0, 1]) {
        const v = edges[e][k], [c, d] = edges[f], sg = sub(d, c), L2 = dot(sg, sg);
        if (L2 < 1e-12) continue;
        let t = dot(sub(v, c), sg) / L2; t = Math.max(0, Math.min(1, t));
        const foot = [c[0] + sg[0] * t, c[1] + sg[1] * t], gap = Math.hypot(v[0] - foot[0], v[1] - foot[1]);
        if (!(gap > 1e-4 && gap <= tol[f])) continue;
        const kv = v[0] + ',' + v[1] + '|' + own[f], was = best.get(kv);
        if (!was || gap < was.gap) best.set(kv, { v, foot, f, t, gap });
      }
    }
  }
  for (const { v, foot, f, t } of best.values()) {
    res.welds.push({ v, foot });
    if (t > EPS && t < 1 - EPS) res.cuts.push([f, t, foot]);
  }
  return res;
}
/** The pairs [i, j] (i < j, each once) of segments whose boxes, grown by 1e-5 of their length + 1e-6, meet: a uniform grid. */
function edgePairs(edges, grow = 0) {
  const n = edges.length, bx = new Float64Array(n * 4);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [a, b] = edges[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = 1e-5 * L + 1e-6 + grow;
    bx[4 * i] = Math.min(a[0], b[0]) - m; bx[4 * i + 1] = Math.min(a[1], b[1]) - m; bx[4 * i + 2] = Math.max(a[0], b[0]) + m; bx[4 * i + 3] = Math.max(a[1], b[1]) + m;
    sum += L;
  }
  const out = [];
  if (n < 2) return out;
  if (!(sum > 0) || !bx.every(Number.isFinite)) { for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) out.push([i, j]); return out; }   // not a plan the grid can hold: every pair, as before
  const cell = Math.max(sum / n, 1e-3), grid = new Map();
  const cx = (v) => Math.floor(v / cell);
  for (let i = 0; i < n; i++) {
    const x0 = cx(bx[4 * i]), y0 = cx(bx[4 * i + 1]), x1 = cx(bx[4 * i + 2]), y1 = cx(bx[4 * i + 3]);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) { (grid.get('big') || grid.set('big', []).get('big')).push(i); continue; }   // a huge box: met by everyone
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i); }
  }
  const big = grid.get('big') || [];
  const seen = new Int32Array(n).fill(-1);
  const meet = (i, j) => bx[4 * i] <= bx[4 * j + 2] && bx[4 * j] <= bx[4 * i + 2] && bx[4 * i + 1] <= bx[4 * j + 3] && bx[4 * j + 1] <= bx[4 * i + 3];
  for (let i = 0; i < n; i++) {
    const js = [];
    const take = (j) => { if (j > i && seen[j] !== i) { seen[j] = i; if (meet(i, j)) js.push(j); } };
    const x0 = cx(bx[4 * i]), y0 = cx(bx[4 * i + 1]), x1 = cx(bx[4 * i + 2]), y1 = cx(bx[4 * i + 3]);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) { for (let j = i + 1; j < n; j++) take(j); }
    else { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const j of grid.get(x + ',' + y) || []) take(j); for (const j of big) take(j); }
    js.sort((p, q) => p - q);
    for (const j of js) out.push([i, j]);
  }
  return out;
}
/** (x, y) → is it inside any of the polygons (inPoly), checking only the polygons whose box holds the point. */
function insideAny(polys) {
  const boxes = polys.map((p) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } return [x0, y0, x1, y1]; });
  if (polys.length < 32 || !boxes.every((b) => b.every(Number.isFinite))) return (x, y) => polys.some((p) => inPoly(x, y, p));
  let sum = 0; for (const b of boxes) sum += Math.max(b[2] - b[0], b[3] - b[1]);
  const cell = Math.max(sum / boxes.length, 1e-3), grid = new Map(), cx = (v) => Math.floor(v / cell), wide = [];
  boxes.forEach((b, i) => {
    const x0 = cx(b[0]), y0 = cx(b[1]), x1 = cx(b[2]), y1 = cx(b[3]);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) { wide.push(i); return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i); }
  });
  const hold = (i, x, y) => { const b = boxes[i]; return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inPoly(x, y, polys[i]); };
  return (x, y) => { for (const i of grid.get(cx(x) + ',' + cx(y)) || []) if (hold(i, x, y)) return true; for (const i of wide) if (hold(i, x, y)) return true; return false; };
}
export function inPoly(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** A loop that ran out along a line that ends in the open and back again: the way out and back is taken off. */
function unspur(q) {
  let again = true;
  while (again && q.length >= 3) {
    again = false;
    for (let i = 0; i < q.length; i++) {
      const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length];
      if (Math.hypot(a[0] - c[0], a[1] - c[1]) > 1e-6) continue;
      if (i + 1 < q.length) q.splice(i, 2); else { q.splice(i, 1); q.splice(0, 1); }   // the tip and the second copy of where it left
      again = true; break;
    }
  }
  return q;
}
/** Drop repeated and collinear points of a loop. */
function clean(p) {
  let q = p.filter((v, i) => i === 0 || Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) > 1e-6);
  if (q.length > 1 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) <= 1e-6) q.pop();
  let changed = true;
  while (changed && q.length > 3) {
    changed = false;
    for (let i = 0; i < q.length; i++) {
      const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length];
      const ab = sub(b, a), bc = sub(c, b);
      if (Math.abs(cross(ab, bc)) <= 1e-7 * (Math.hypot(...ab) * Math.hypot(...bc) + 1e-12) && dot(ab, bc) > 0) { q.splice(i, 1); changed = true; break; }
    }
  }
  return q;
}
