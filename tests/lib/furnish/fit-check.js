/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fit-check.js — does furniture fit a measured room? (0.13 MW.64). No DOM, imports only furnish.js: tools/bimcraft-test/fit-check-test.mjs
 * (node bin/test-bimcraft.mjs --fit-check) runs it in Node. Plan millimetres, angles in degrees, counter-clockwise from +x, like furnish.js.
 *
 *   checkFit(room { poly, holes? }, pieces [{ id, family, x, y, rot, w, d, h, kind? }], { doors, windows, walk = 800, clearances, bisect = true })
 *       → { rows: [{ id, check, need, got, ok, at: [x, y], zone: [[x, y]…] | null, door?, other? }], ok, walk }
 *       checks per piece: inside (got = how far it sticks out), overlap (got = the depth of the overlap, `other` = the id),
 *       front (free depth in front against need), door (got = how far it stands in a door's swing zone, `door` = 1-based), window (a tall
 *       piece in front of a window), way (the widest path from a door to the front of the piece, against `walk`).
 *       The frame of a piece is furnish.js's: x across (centred), y from the front (0) to the back (d); a family furnish.js does not know is
 *       centred on (x, y) with its front along rot.
 *   willItFit(room, existing, { w, d, h, family?, kind? }, opts) → { ok, place, rows, miss, passesDoor, tried }
 *   willItFitSteps(…same…) the same search as a generator: yields before each place it measures, returns the answer (the page runs it in slices)
 *   passesDoor({ w, d, h }, { w, h }) → { ok, how: 'upright' | 'on its side' | null, … }
 *   fitProblems(result, { id, label, t }) → [problem]  the shared Problems shape, severity note
 */
import { msg, PIECES, footprint, boxesOverlap, roomEdges, doorZones, windowZones, rectInRoom, rectsCorners, polyArea, pointInPoly, distToSegment } from './furnish.js';

export const GENERIC_CLEAR = 600;
export const WALK = 800;
const rad = (d) => (d * Math.PI) / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

const anticlockwise = (room) => ({ ...room, poly: polyArea(room.poly) < 0 ? [...room.poly].reverse() : room.poly, holes: room.holes || [] });
const centre = (rect) => [rect.reduce((s, q) => s + q[0], 0) / rect.length, rect.reduce((s, q) => s + q[1], 0) / rect.length];
const r0 = (v) => Math.round(v);

/** The four plan corners of a piece (furnish.js's frame for the families it knows, else centred). */
export function pieceRect(p) {
  return PIECES[p.family] ? footprint(p) : centredRect(p);
}
function centredRect(p) {
  const c = Math.cos(rad(p.rot)), s = Math.sin(rad(p.rot));
  return [[-p.w / 2, -p.d / 2], [p.w / 2, -p.d / 2], [p.w / 2, p.d / 2], [-p.w / 2, p.d / 2]].map(([u, v]) => [p.x + u * c - v * s, p.y + u * s + v * c]);
}
/** The way a piece faces (unit vector) and its front-centre point. */
function frontOf(p, rect) {
  const f = [Math.sin(rad(p.rot)), -Math.cos(rad(p.rot))];
  // front edge = the edge whose midpoint is furthest along f
  const mid = centre(rect);
  let best = null;
  for (let i = 0; i < 4; i++) { const m = [(rect[i][0] + rect[(i + 1) % 4][0]) / 2, (rect[i][1] + rect[(i + 1) % 4][1]) / 2]; const v = (m[0] - mid[0]) * f[0] + (m[1] - mid[1]) * f[1]; if (!best || v > best.v) best = { v, m }; }
  return { f, at: best.m };
}
/** The strip `depth` deep and the piece's width wide, in front of its front edge. */
function frontStrip(p, rect, depth) {
  const { f, at } = frontOf(p, rect);
  const n = [-f[1], f[0]], hw = p.w / 2;
  return [[at[0] - n[0] * hw, at[1] - n[1] * hw], [at[0] + n[0] * hw, at[1] + n[1] * hw], [at[0] + n[0] * hw + f[0] * depth, at[1] + n[1] * hw + f[1] * depth], [at[0] - n[0] * hw + f[0] * depth, at[1] - n[1] * hw + f[1] * depth]];
}
/** Penetration depth of two convex rectangles (the least overlap over the separating axes); 0 when apart. */
function depthOf(a, b) {
  let least = Infinity;
  for (const poly of [a, b]) for (let i = 0; i < 2; i++) {
    const e = sub(poly[i + 1], poly[i]), l = Math.hypot(e[0], e[1]) || 1, ax = [-e[1] / l, e[0] / l];
    const pr = (q) => { let lo = Infinity, hi = -Infinity; for (const x of q) { const v = x[0] * ax[0] + x[1] * ax[1]; if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
    const [a0, a1] = pr(a), [b0, b1] = pr(b), o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return 0;
    if (o < least) least = o;
  }
  return least;
}
const distToPoly = (pt, poly) => { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, distToSegment(pt, poly[i], poly[(i + 1) % poly.length])); return m; };
const pointToRect = (pt, rect) => (pointInPoly(rect, pt) ? 0 : distToPoly(pt, rect));
/** How far a rectangle sticks out of the room: the farthest corner outside, or into a hole. */
function stickOut(room, rect) {
  const pull = (q, k = 2) => { const m = centre(rect), dx = m[0] - q[0], dy = m[1] - q[1], l = Math.hypot(dx, dy) || 1; return [q[0] + (dx / l) * k, q[1] + (dy / l) * k]; };
  let out = 0;
  for (const q of rect) {
    const p = pull(q);
    if (!pointInPoly(room.poly, p)) out = Math.max(out, distToPoly(p, room.poly) + 2);
    for (const h of room.holes) if (pointInPoly(h, p)) out = Math.max(out, distToPoly(p, h) + 2);
  }
  if (!out && !rectInRoom(room, rect)) {
    // an edge midpoint is out (a notch cuts across a side): measure the deepest of the midpoints
    for (let i = 0; i < 4; i++) { const m = pull([(rect[i][0] + rect[(i + 1) % 4][0]) / 2, (rect[i][1] + rect[(i + 1) % 4][1]) / 2]); if (!pointInPoly(room.poly, m)) out = Math.max(out, distToPoly(m, room.poly)); for (const h of room.holes) if (pointInPoly(h, m)) out = Math.max(out, distToPoly(m, h)); }
    out = Math.max(out, 1);
  }
  return out;
}
/** A strip is clear when it is in the room and touches no other piece. Monotone in the depth, so the free depth is found by bisection. */
function stripClear(room, strip, others) {
  if (!rectInRoom(room, strip)) return false;
  return !others.some((o) => boxesOverlap(strip, o));
}
function freeDepth(room, p, rect, others, cap) {
  if (!stripClear(room, frontStrip(p, rect, 1), others)) return 0;
  if (stripClear(room, frontStrip(p, rect, cap), others)) return cap;
  let lo = 1, hi = cap;
  while (hi - lo > 1) { const mid = (lo + hi) / 2; if (stripClear(room, frontStrip(p, rect, mid), others)) lo = mid; else hi = mid; }
  return Math.floor(lo);
}

const needOf = (p, clearances) => {
  const c = clearances || {};
  const v = c[p.kind] ?? c[p.family];
  if (Number.isFinite(v)) return v;
  return PIECES[p.family] ? PIECES[p.family].clear : GENERIC_CLEAR;
};
const isTall = (p) => (PIECES[p.family] ? PIECES[p.family].tall : p.h >= 1200);
const hasFront = (p) => !(PIECES[p.family]?.at === 'free' || PIECES[p.family]?.at === 'tuck');

/** Grid of the room for the way check: cell centres inside the room with their distance to the walls. */
function wayGrid(room, doorRects) {
  const xs = room.poly.map((q) => q[0]), ys = room.poly.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cell = Math.max(10, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 110000) / 5) * 5);   // 10 mm in a bedroom, coarser in a hall (about 110,000 cells)
  const nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell);
  const inRoom = new Uint8Array(nx * ny), dWall = new Float32Array(nx * ny), inDoor = new Uint8Array(nx * ny);
  const rings = [room.poly, ...room.holes];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell], k = j * nx + i;
    if (!pointInPoly(room.poly, p) || room.holes.some((h) => pointInPoly(h, p))) continue;
    inRoom[k] = 1;
    let m = Infinity; for (const r of rings) m = Math.min(m, distToPoly(p, r));
    dWall[k] = m;
    if (doorRects.some((dr) => pointInPoly(dr, p))) inDoor[k] = 1;
  }
  return { x0, y0, cell, nx, ny, inRoom, dWall, inDoor };
}
const cellOf = (g, p) => { const i = Math.floor((p[0] - g.x0) / g.cell), j = Math.floor((p[1] - g.y0) / g.cell); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : j * g.nx + i; };
/** Can a path `width` wide go from `start` to `goal` (4-connected flood; cells nearer than width / 2 to a wall or to an obstacle are shut)? */
function canPass(g, dObst, start, goal, width) {
  const half = width / 2 - g.cell / 2, ok =   // a cell centre is up to half a cell off the true line: the width is good to one cell
     (k) => g.inRoom[k] && dObst[k] >= half && (g.inDoor[k] || g.dWall[k] >= half);
  const s = cellOf(g, start);
  if (s < 0 || !g.inRoom[s]) return false;
  // the start sits in the door: a cell next to it counts when it is open
  const seen = new Uint8Array(g.nx * g.ny), queue = [];
  const push = (k) => { if (k >= 0 && !seen[k] && ok(k)) { seen[k] = 1; queue.push(k); } };
  push(s);
  const reach = Math.max(g.cell * 1.5, 1) ** 2;
  while (queue.length) {
    const k = queue.pop(), i = k % g.nx, j = (k - i) / g.nx;
    const cx = g.x0 + (i + 0.5) * g.cell - goal[0], cy = g.y0 + (j + 0.5) * g.cell - goal[1];
    if (cx * cx + cy * cy <= reach) return true;
    if (i > 0) push(k - 1); if (i < g.nx - 1) push(k + 1); if (j > 0) push(k - g.nx); if (j < g.ny - 1) push(k + g.nx);
  }
  return false;
}

/** How far the room's cells are from one rectangle, only inside the rectangle's box grown by `cap` (a cell further off is more than `cap` away
 *  and reads as Infinity: the way check only asks whether a cell is at least half a path width off, which is never more than `cap`).
 *  The same rectangle gives the same field, so one made for a piece that stays put is kept in `cache.fields`. */
function fieldOf(g, rect, cache, keep = true) {
  const key = rect.join(';');
  let f = cache.fields.get(key);
  if (f) return f;
  const xs = rect.map((q) => q[0]), ys = rect.map((q) => q[1]), cap = cache.cap;
  const i0 = Math.max(0, Math.floor((Math.min(...xs) - cap - g.x0) / g.cell)), i1 = Math.min(g.nx - 1, Math.floor((Math.max(...xs) + cap - g.x0) / g.cell));
  const j0 = Math.max(0, Math.floor((Math.min(...ys) - cap - g.y0) / g.cell)), j1 = Math.min(g.ny - 1, Math.floor((Math.max(...ys) + cap - g.y0) / g.cell));
  const w = Math.max(0, i1 - i0 + 1), data = new Float32Array(w * Math.max(0, j1 - j0 + 1)).fill(Infinity);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * g.nx + i; if (!g.inRoom[k]) continue;
    data[(j - j0) * w + (i - i0)] = pointToRect([g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell], rect);
  }
  f = { i0, i1, j0, j1, w, data };
  if (keep) cache.fields.set(key, f);
  return f;
}
/** dObst[k] = min(dObst[k], field) over the field's box. */
function mergeField(g, dObst, f) {
  for (let j = f.j0; j <= f.j1; j++) for (let i = f.i0, k = j * g.nx + i, o = (j - f.j0) * f.w; i <= f.i1; i++, k++, o++) if (f.data[o] < dObst[k]) dObst[k] = f.data[o];
}

export function checkFit(roomIn, piecesIn, { doors = [], windows = [], walk = WALK, clearances = null, bisect = true, only = null, noWay = false, cache = null } = {}) {
  const rows = [];
  if (!roomIn?.poly || roomIn.poly.length < 3) return { rows, ok: false, walk, reason: 'noroom' };
  const room = anticlockwise(roomIn), edges = roomEdges(room.poly);
  const pieces = piecesIn.map((p, i) => ({ ...p, id: p.id ?? 'p' + (i + 1), rot: p.rot || 0 }));
  const rects = new Map(pieces.map((p) => [p.id, pieceRect(p)]));
  const dz = doorZones(edges, doors), wz = windowZones(edges, windows);
  const want = (p) => only === null || only === p.id;
  const tucked = (p, q) => PIECES[q.family]?.at === 'tuck' && PIECES[q.family].to === p.family;   // q is p's own chair
  const push = (p, check, need, got, ok, extra = {}) => rows.push({ id: p.id, check, need, got, ok, at: centre(rects.get(p.id)).map(r0), zone: null, ...extra });
  cache ||= { grid: null, fields: new Map(), base: new Map(), stable: null, scratch: null, cap: 0 };   // willItFit passes one cache for all its candidates: the room grid and the distance fields of the pieces that stay put are made once
  cache.cap = Math.max(cache.cap || 0, (bisect ? 3000 : walk) / 2 + 100);   // far enough for every width the path check asks for
  for (const p of pieces) {
    if (!want(p)) continue;
    const rect = rects.get(p.id);
    // inside
    const out = stickOut(room, rect);
    push(p, 'inside', 0, r0(out), out === 0, { zone: rect });
    // overlap
    for (const q of pieces) {
      if (q === p || (only === null && pieces.indexOf(q) < pieces.indexOf(p))) continue;
      const dep = depthOf(rect, rects.get(q.id));
      if (dep > 1) push(p, 'overlap', 0, r0(dep), false, { other: q.id, zone: rect });
    }
    // front
    const others = pieces.filter((q) => q !== p && !tucked(p, q)).map((q) => rects.get(q.id));
    const need = hasFront(p) ? needOf(p, clearances) : 0;
    if (need > 0) {
      const got = freeDepth(room, p, rect, others, Math.max(need * 2, 3000));
      push(p, 'front', need, got, got >= need, { zone: frontStrip(p, rect, need) });
    }
    // door swing
    if (dz.length) {
      let worst = { dep: 0, k: -1 };
      dz.forEach((z, k) => { const dep = depthOf(rect, z); if (dep > worst.dep) worst = { dep, k }; });
      push(p, 'door', 0, worst.k < 0 ? 0 : r0(worst.dep), worst.k < 0, { door: worst.k < 0 ? 1 : worst.k + 1, zone: worst.k < 0 ? dz[0] : dz[worst.k] });
    }
    // window
    if (wz.length && isTall(p)) {
      let worst = { dep: 0, k: -1 };
      wz.forEach((z, k) => { if (z.sill < p.h) { const dep = depthOf(rect, z.rect); if (dep > worst.dep) worst = { dep, k }; } });
      push(p, 'window', 0, worst.k < 0 ? 0 : r0(worst.dep), worst.k < 0, { window: worst.k < 0 ? 1 : worst.k + 1, zone: worst.k < 0 ? wz[0].rect : wz[worst.k].rect });
    }
    // way from a door to the front of the piece
    if (doors.length && need > 0 && !noWay) {
      const grid = (cache.grid ||= wayGrid(room, dz));
      const keep = pieces.filter((q) => q !== p && !tucked(p, q));
      // the obstacles that stay put (cache.stable: the pieces already in the room) are merged once per piece; only the piece being tried is merged each time
      const keyOf = (q) => rects.get(q.id).join(';'), stay = keep.filter((q) => cache.stable?.has(keyOf(q))), moving = keep.filter((q) => !stay.includes(q));
      const bkey = stay.map(keyOf).join('|') + '#' + cache.cap;
      let base = cache.base.get(bkey);
      if (!base) {
        base = new Float32Array(grid.nx * grid.ny).fill(Infinity);
        for (const q of stay) mergeField(grid, base, fieldOf(grid, rects.get(q.id), cache));
        for (let k = 0; k < base.length; k++) if (!grid.inRoom[k]) base[k] = 0;
        if (cache.stable) cache.base.set(bkey, base);
      }
      let dObst = base;
      if (moving.length) {
        dObst = (cache.scratch ||= new Float32Array(base.length)); dObst.set(base);
        for (const q of moving) mergeField(grid, dObst, fieldOf(grid, rects.get(q.id), cache, false));
      }
      const { f, at } = frontOf(p, rect), goal = [at[0] + f[0] * Math.min(need, 300) / 2, at[1] + f[1] * Math.min(need, 300) / 2];
      let best = { w: -1, k: 0 };
      for (let k = 0; k < doors.length; k++) {
        if (!bisect && best.w >= walk) break;   // without the width search a door gives walk or 0: no later door can beat one that gave walk
        const d = doors[k];
        const e = edges.find((x) => distToSegment([d.x, d.y], x.a, x.b) < 400) || edges[0];
        // the door's middle is in the wall: step inward cell by cell (up to 600 mm) until the first cell inside the room
        let start = [d.x, d.y];
        for (let s = 1; s <= Math.ceil(600 / grid.cell); s++) { const q = [d.x + e.n[0] * grid.cell * s, d.y + e.n[1] * grid.cell * s], k0 = cellOf(grid, q); if (k0 >= 0 && grid.inRoom[k0]) { start = q; break; } }
        let w;
        if (canPass(grid, dObst, start, goal, walk)) {
          w = walk;
          if (bisect) { let lo = walk, hi = 3000; while (hi - lo > 10) { const m = (lo + hi) / 2; if (canPass(grid, dObst, start, goal, m)) lo = m; else hi = m; } w = lo; }
        } else {
          let lo = 0, hi = walk;
          if (!bisect) w = 0; else { while (hi - lo > 10) { const m = (lo + hi) / 2; if (canPass(grid, dObst, start, goal, m)) lo = m; else hi = m; } w = lo; }
        }
        if (w > best.w) best = { w, k };
      }
      const gotW = Math.round(best.w / 10) * 10;
      push(p, 'way', walk, gotW, best.w >= walk, { door: best.k + 1 });
    }
  }
  return { rows, ok: rows.every((r) => r.ok), walk };
}

const sum = (rows) => rows.filter((r) => !r.ok).reduce((s, r) => s + (r.need > 0 ? (r.need - r.got) / r.need : 1 + r.got / 1000), 0);

/** Door passing: the piece through an opening `door.w` wide and `door.h` high, carried upright (its height stays vertical) or on its side. */
export function passesDoor({ w, d, h }, door = {}) {
  const W = door.w, H = door.h ?? 2040;
  if (!(W > 0)) return { ok: true, how: null, w: W, h: H, none: true };
  const fits2 = (a, b) => (a <= W && b <= H) || (b <= W && a <= H);   // a × b cross-section through W × H
  if (h <= H && Math.min(w, d) <= W) return { ok: true, how: 'upright', w: W, h: H };
  // on its side: the long way along the travel, any two of the dimensions across
  for (const [a, b] of [[w, d], [w, h], [d, h]]) if (fits2(a, b)) return { ok: true, how: 'on its side', w: W, h: H }; // i18n-ignore: identifier of how it is carried; the page reads its own mw64.door.side words
  const least = Math.min(...[[w, d], [w, h], [d, h]].map(([a, b]) => Math.max(Math.min(a, b) - Math.min(W, H), 0) + Math.max(Math.max(a, b) - Math.max(W, H), 0)));
  return { ok: false, how: null, w: W, h: H, over: r0(least) };
}

export function willItFit(roomIn, existing, piece = {}, opts = {}) {
  const g = willItFitSteps(roomIn, existing, piece, opts);
  for (let r = g.next(); ; r = g.next()) if (r.done) return r.value;
}

/** willItFit as a generator: it yields the number of places tried so far before it measures each one, and returns the answer. A page runs it
 *  a slice at a time (so the busy card can show and the button can be locked while it works); willItFit runs it straight through. */
export function* willItFitSteps(roomIn, existing, { w, d, h, family = null, kind = null } = {}, opts = {}) {
  if (!roomIn?.poly || roomIn.poly.length < 3) return { ok: false, reason: 'noroom', rows: [], tried: 0 };
  const room = anticlockwise(roomIn), edges = roomEdges(room.poly);
  const fam = family || 'generic';
  const doors = opts.doors || [];
  const door = doors.length ? doors.reduce((a, b) => (b.w > a.w ? b : a)) : null;
  const pd = door ? passesDoor({ w, d, h }, { w: door.w, h: door.h ?? opts.doorHeight }) : { ok: true, how: null, none: true };
  const probe = { id: 'new', family: fam, kind, w, d, h, x: 0, y: 0, rot: 0 };
  const known = !!PIECES[fam];
  const side = known ? PIECES[fam].side || 0 : 0, step = 100;
  const cache = { grid: null, fields: new Map(), base: new Map(), stable: new Set(existing.map((q) => pieceRect({ ...q, rot: q.rot || 0 }).join(';'))), scratch: null, cap: 0 };   // the room grid and the distance fields of the pieces already placed are made once for all the places tried
  const old = checkFit(room, existing, { ...opts, bisect: false, cache });
  const brokenBefore = new Set(old.rows.filter((r) => !r.ok).map((r) => r.id + ':' + r.check + ':' + (r.other || '')));
  // A place is tried cheaply first (the new piece's own inside / front / door / window rows). One that fails there is a failed place whatever
  // the way rows say, so its full measurement waits: it is only needed to name the nearest miss when no place works.
  const cands = [];
  let best = null, tried = 0;
  const measure = (c) => {
    const res = checkFit(room, [...existing, c.piece], { ...opts, bisect: false, cache });
    // rows of the new piece, and what the new piece breaks in the others (a front or a way that was fine)
    const rows = res.rows.filter((r) => r.id === 'new' || (!r.ok && !brokenBefore.has(r.id + ':' + r.check + ':' + (r.other || '')) && r.other !== 'new' && r.check !== 'overlap'));
    const failed = rows.filter((r) => !r.ok);
    return { rows, failed, score: sum(rows), place: c.place };
  };
  const consider = (c, m) => { if (!best || m.score < best.score || (m.score === best.score && c.idx < best.idx)) best = { ...m, idx: c.idx, miss: m.failed.sort((a, b) => (b.need > 0 ? (b.need - b.got) / b.need : 1) - (a.need > 0 ? (a.need - a.got) / a.need : 1))[0] }; };
  for (const e of edges) {
    const rot = (Math.atan2(e.n[0], -e.n[1]) * 180) / Math.PI;
    if (e.l < w + 2 * side - 1) continue;
    const from = w / 2 + side, to = e.l - w / 2 - side;
    for (let t = from; t <= to + 0.5; t += step) {
      const x = e.a[0] + e.dir[0] * t + e.n[0] * d, y = e.a[1] + e.dir[1] * t + e.n[1] * d;   // origin = the front of the piece, its back on the wall
      // an unknown family is centred: put its centre half a depth from the wall
      const piece = known ? { ...probe, x, y, rot } : { ...probe, x: e.a[0] + e.dir[0] * t + e.n[0] * d / 2, y: e.a[1] + e.dir[1] * t + e.n[1] * d / 2, rot: rot };
      yield tried;
      tried++;
      const c = { idx: cands.length, piece, place: { x: r0(piece.x), y: r0(piece.y), rot: Math.round(piece.rot * 1000) / 1000, w, d, h, family: fam, rect: pieceRect(piece), why: msg('furnish.why.wall', { mm: r0(e.l) }) } };
      cands.push(c);
      const near = checkFit(room, [...existing, piece], { ...opts, bisect: false, only: 'new', noWay: true, cache }).rows.filter((r) => r.check !== 'overlap');
      if (near.some((r) => !r.ok)) { c.deferred = true; continue; }
      const m = measure(c);
      if (!m.failed.length) return { ok: true, place: m.place, rows: m.rows, miss: null, passesDoor: pd, tried };
      consider(c, m);
    }
  }
  for (const c of cands) if (c.deferred) consider(c, measure(c));
  if (!best) {
    const longest = edges[0]?.l || 0;
    return { ok: false, place: null, rows: [], miss: { id: 'new', check: 'wall', need: r0(w + 2 * side), got: r0(longest), ok: false }, passesDoor: pd, tried };
  }
  return { ok: false, place: best.place, rows: best.rows, miss: best.miss, passesDoor: pd, tried };
}

/** The failed rows as shared Problems (rule 29): notes, nothing blocks. `label` names the piece; the numbers are millimetres. */
export function fitProblems(result, { id = 'room', label = (r) => r.id, t = (k) => k } = {}) {
  return (result?.rows || []).filter((r) => !r.ok).map((r) => {
    const name = typeof label === 'function' ? label(r) : String(label);
    return {
      id: 'fit:' + id + ':' + r.id + ':' + r.check + (r.other ? ':' + r.other : ''), code: 'fit.' + r.check, severity: 'note',
      msg: { key: 'mw64.p.' + r.check, vars: { piece: name, need: r.need, got: r.got, door: r.door ?? '', other: r.other ?? '' } }, text: t('mw64.p.' + r.check),
      about: [{ kind: 'element', id: String(r.id), label: name }], source: { name: 'bimcraft.fitcheck' },
    };
  });
}
