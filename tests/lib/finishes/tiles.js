// SPDX-License-Identifier: Apache-2.0
/**
 * tiles.js: tile set-out on a wall face (0.10 BK.28; session bim-finishes-10). Host-free, no DOM, imports face.js only. Face coordinates (face.js).
 *
 * The tiles are laid as a grid with one JOINT between neighbours. Where the first tile goes (the START POINT) decides where every joint lands:
 *   corner  { corner: 'bl' | 'br' | 'tl' | 'tr' }   a tile corner sits in that corner of the zone (b = bottom, t = top, l = low s, r = high s)
 *   centre                                          a tile is centred on the middle of the zone
 *   opening { opening, edge }                       a tile edge is ON that edge of the opening, the tile lying outside the opening: edge 'left' = a tile ends
 *                                                   at the opening's low-s edge, 'right' = a tile starts at its high-s edge, 'bottom' = a tile ends at its
 *                                                   lower edge, 'top' = a tile starts at its upper edge
 *   point   { s, v }                                a tile's lower-left corner is exactly there
 * DIRECTION: 'horizontal' = the tile's LENGTH runs along s (the wall); 'vertical' = along v. PATTERN: 'grid' (joints line up) or 'brick' (every second
 * row, or column for a vertical tile, shifted by `shift` of a tile, default a half) or 'diagonal' (0.13 BK.28: the straight grid turned 45 degrees about the start
 * point; the tile's length runs along the turned axis whatever the direction says; tiles are laid to the zone's edges, the openings and the zones over it, and
 * what lies past that line is cut away: a tile with a piece left is one cut tile, `piece` its bounding size, and each tile of the list carries `poly` (its whole
 * corners, [s, v] each) and `parts` (the polygons that stay)).
 *
 * A tile that lies wholly inside the zone and touches no opening is WHOLE. A tile that is partly outside the zone, or has an opening or a zone laid on top
 * of it taking part of it away, is CUT (what remains is one or more pieces, counted as ONE cut tile). A tile with nothing left is not counted.
 * Tiles to order = (whole + cut) x (1 + waste percent), rounded up: every cut tile is counted as a new tile, offcuts are not reused.
 * A zone over LIMIT tiles is counted from its area instead and marked `estimated`.
 *
 *   setOut({ region: [rect], zone: rect, holes: [rect], tile: { length, width, joint, waste }, setout?, openings?: { id: rect } })
 *     region = the part of the zone that is visible (the zone less what lies on top of it); zone = its whole rectangle (the start point is taken from it);
 *     holes = openings (and anything else that takes tile away) inside the zone; openings = the same, by id, for 'opening' starts.
 *     → { whole, cut, order, estimated, area (net), tileArea, rows, cols, origin: { s, v }, tiles: [{ rect, cut, piece: { w, h } }] (omitted when estimated or `list: false`),
 *         cutSizes: [{ w, h, count }] the distinct cut pieces' bounding sizes (to the mm) with how many, most first }
 *   startOrigin(zone, tile, setout, openings) → { s, v } the lower-left corner of the tile the grid is hung from
 *   tilesToOrder(whole, cut, waste) → n
 *
 * A SURFACE THAT IS NOT A RECTANGLE (0.14 MW.220: a room's floor): setOut({ shape: { outer: [[x, y]…], holes: [polygon…] }, tile, setout: { pattern, shift },
 * hung? { s, v }, list? }) lays the same grid, brick or 45 degree diagonal over the polygon, hung from the lowest corner of its box (or `hung`), the tile's length
 * along x (turned 45 degrees for a diagonal).
 *     → { whole, cut, order, estimated, area, pieces: [{ w, h }] each cut tile's bounding size along the tile's own length and width,
 *         jointLength (mm: every joint once, the joint round the edge of the surface included once), crossings (points inside the surface where joints meet),
 *         lines?: [[x1, y1, x2, y2]…] the tile edges that lie on the surface (only with `list: true`) }
 */
import { rect, area, inter, subtract, areaOf } from './face.js';

export const LIMIT = 40000;
const EPS = 1e-6;

/** The tile's size on the wall: width along s and height along v, after the direction. */
export function tileSize(tile, direction = 'horizontal') {
  return direction === 'vertical' ? { w: tile.width, h: tile.length } : { w: tile.length, h: tile.width };
}
export const tilesToOrder = (whole, cut, waste = 0) => Math.ceil((whole + cut) * (1 + waste / 100) - 1e-9);

export function startOrigin(zone, size, setout = null, openings = {}) {
  const st = setout?.start || { kind: 'corner', corner: 'bl' };
  const W = size.w, H = size.h;
  if (st.kind === 'centre') return { s: (zone.s0 + zone.s1) / 2 - W / 2, v: (zone.v0 + zone.v1) / 2 - H / 2 };
  if (st.kind === 'point') return { s: st.s, v: st.v };
  if (st.kind === 'opening') {
    const o = openings[st.opening];
    if (o) {
      switch (st.edge) {
        case 'left': return { s: o.s0 - W, v: zone.v0 };
        case 'right': return { s: o.s1, v: zone.v0 };
        case 'bottom': return { s: zone.s0, v: o.v0 - H };
        case 'top': return { s: zone.s0, v: o.v1 };
        default: break;
      }
    }
  }
  const c = st.corner || 'bl';
  return { s: c[1] === 'r' ? zone.s1 - W : zone.s0, v: c[0] === 't' ? zone.v1 - H : zone.v0 };
}

/** A convex polygon clipped to a rectangle (Sutherland-Hodgman); [] when nothing is left. */
export function clipPoly(poly, r) {
  let out = poly;
  const edges = [[(p) => p[0] - r.s0, 0], [(p) => r.s1 - p[0], 1], [(p) => p[1] - r.v0, 2], [(p) => r.v1 - p[1], 3]];
  for (const [d] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length], da = d(a), db = d(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
    }
    if (!out.length) return [];
  }
  return out;
}
export const polyArea = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };

/** The diagonal set-out: the grid of tile size + joint turned 45 degrees about the start point (see the header). */
function setOutDiagonal({ region, zone, holes, tile, setout, openings, list }) {
  const size = tileSize(tile, setout?.direction), joint = tile.joint || 0, waste = tile.waste || 0;
  const pS = size.w + joint, pV = size.h + joint, tileArea = size.w * size.h;
  const origin = startOrigin(zone, size, setout, openings);
  const rects = region?.length ? region : [zone];
  const pieces = rects.flatMap((r) => subtract(r, holes));
  const net = areaOf(pieces);
  const c = Math.SQRT1_2, e1 = [c, c], e2 = [-c, c];
  const bb = { s0: Math.min(...rects.map((r) => r.s0)), s1: Math.max(...rects.map((r) => r.s1)), v0: Math.min(...rects.map((r) => r.v0)), v1: Math.max(...rects.map((r) => r.v1)) };
  const corners = [[bb.s0, bb.v0], [bb.s1, bb.v0], [bb.s1, bb.v1], [bb.s0, bb.v1]].map((q) => [q[0] - origin.s, q[1] - origin.v]);
  const u = corners.map((q) => q[0] * e1[0] + q[1] * e1[1]), w = corners.map((q) => q[0] * e2[0] + q[1] * e2[1]);
  const i0 = Math.floor((Math.min(...u) - size.w) / pS) - 1, i1 = Math.ceil(Math.max(...u) / pS) + 1, j0 = Math.floor((Math.min(...w) - size.h) / pV) - 1, j1 = Math.ceil(Math.max(...w) / pV) + 1;
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > LIMIT * 4) return estimated(net, tileArea, waste, origin, size);
  const out = [], sizes = new Map();
  let whole = 0, cut = 0, count = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const ou = i * pS, ov = j * pV;
    const poly = [[0, 0], [size.w, 0], [size.w, size.h], [0, size.h]].map(([a, b]) => [origin.s + (ou + a) * e1[0] + (ov + b) * e2[0], origin.v + (ou + a) * e1[1] + (ov + b) * e2[1]]);
    const parts = [];
    let left = 0;
    for (const pc of pieces) { const q = clipPoly(poly, pc); if (q.length >= 3) { const a = polyArea(q); if (a > EPS) { parts.push(q); left += a; } } }
    if (left <= 1e-3) continue;
    count++;
    const isWhole = Math.abs(left - tileArea) <= 1e-6 * Math.max(1, tileArea);
    let bbox = null;
    if (isWhole) whole++;
    else {
      cut++;
      const pts = parts.flat(), x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0])), y0 = Math.min(...pts.map((q) => q[1])), y1 = Math.max(...pts.map((q) => q[1]));
      bbox = { w: x1 - x0, h: y1 - y0 };
      const key = Math.round(bbox.w) + 'x' + Math.round(bbox.h);
      sizes.set(key, { w: Math.round(bbox.w), h: Math.round(bbox.h), count: (sizes.get(key)?.count || 0) + 1 });
    }
    if (count > LIMIT) return estimated(net, tileArea, waste, origin, size);
    if (list) { const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]); out.push({ rect: { s0: Math.min(...xs), s1: Math.max(...xs), v0: Math.min(...ys), v1: Math.max(...ys) }, poly, parts, cut: !isWhole, ...(bbox ? { piece: bbox } : {}) }); }
  }
  return { whole, cut, order: tilesToOrder(whole, cut, waste), estimated: false, area: net, tileArea, rows: j1 - j0 + 1, cols: i1 - i0 + 1, origin, ...(list ? { tiles: out } : {}),
    cutSizes: [...sizes.values()].sort((x, y) => y.count - x.count || y.w * y.h - x.w * x.h) };
}

const SHAPE_LIMIT = 250000;
/** The part of any simple polygon inside an axis box (Sutherland-Hodgman against its four sides). */
const boxPart = (poly, u0, v0, u1, v1) => clipPoly(poly, { s0: u0, v0, s1: u1, v1 });
/** Is (x, y) inside the surface (even-odd over the outline and the holes)? */
function insideRings(rings, x, y) {
  let inside = false;
  for (const p of rings) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** The stretches of the segment p→q that lie on the surface, each as [t0, t1] of the segment; `nudge` moves the test point off the line, into the tile. */
function segmentInside(rings, p, q, nudge) {
  const dx = q[0] - p[0], dy = q[1] - p[1], cuts = [0, 1];
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], ex = r[i][0] - a[0], ey = r[i][1] - a[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den, k = ((a[0] - p[0]) * dy - (a[1] - p[1]) * dx) / den;
    if (t > 0 && t < 1 && k >= -1e-9 && k <= 1 + 1e-9) cuts.push(t);
  }
  cuts.sort((x, y) => x - y);
  const out = [];
  for (let i = 1; i < cuts.length; i++) {
    const t0 = cuts[i - 1], t1 = cuts[i];
    if (t1 - t0 < 1e-12) continue;
    const m = (t0 + t1) / 2;
    if (insideRings(rings, p[0] + dx * m + nudge[0], p[1] + dy * m + nudge[1])) out.push([t0, t1]);
  }
  return out;
}
/** How much of the segment lies inside the box (Liang-Barsky). */
function lengthInBox(a, b, u0, v0, u1, v1) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - u0], [d[0], u1 - a[0]], [-d[1], a[1] - v0], [d[1], v1 - a[1]]]) {
    if (p === 0) { if (q < 0) return 0; continue; }
    const r = q / p;
    if (p < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r;
    if (t1 <= t0) return 0;
  }
  return (t1 - t0) * Math.hypot(d[0], d[1]);
}
/** The kinds of start a floor can take (a straight grid): the corner of the box a tile sits in, the middle of a tile, the middle of a joint. */
export const FLOOR_STARTS = ['bl', 'br', 'tl', 'tr', 'centre', 'joint'];
/** The lower-left corner of the tile the grid is hung from, for one of FLOOR_STARTS on a surface's box; null = the lowest corner (the default). */
export function floorOrigin(kind, box, tile) {
  if (!FLOOR_STARTS.includes(kind) || kind === 'bl') return null;
  const W = tile.length, H = tile.width, j = tile.joint > 0 ? tile.joint : 0, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const right = box.x1 - W, top = box.y1 - H;
  switch (kind) {
    case 'br': return { s: right, v: box.y0 };
    case 'tl': return { s: box.x0, v: top };
    case 'tr': return { s: right, v: top };
    case 'centre': return { s: cx - W / 2, v: cy - H / 2 };
    default: return { s: cx - W - j / 2, v: cy - H - j / 2 };   // joint: a joint's middle on the middle of the surface
  }
}
/**
 * bestStart({ shape, tile, offcutPool? }) → { ok: true, kept, order, cut, corner: { order, cut }, tried: [{ kind, order, cut, saved }] } or { ok: false, why }
 * Counts each start of FLOOR_STARTS with the same setOut call the schedule uses (a straight grid only) and keeps the one with the fewest
 * tiles to order, then the fewest cut tiles, then the corner start (so a tie changes nothing).
 */
export function bestStart({ shape, tile, offcutPool = null }) {
  if (!shape?.outer || shape.outer.length < 3 || !tile || !(tile.length > 0) || !(tile.width > 0)) return { ok: false, why: 'shape' };
  const tried = [];
  for (const kind of FLOOR_STARTS) {
    const r = setOutShape({ shape, tile, setout: { pattern: 'grid', floorStart: kind }, list: false });
    if (r.estimated) return { ok: false, why: 'limit' };
    // a finish that uses offcuts: the cut pieces that come out of leftovers are tiles not ordered (the pool is quantities/finishes.js offcutPool, handed in)
    const saved = tile.offcuts && offcutPool ? offcutPool(tile).take(r.pieces || []) : 0;
    tried.push({ kind, order: saved ? tilesToOrder(r.whole, r.cut - saved, tile.waste || 0) : r.order, cut: r.cut, saved });
  }
  let kept = tried[0];
  for (const c of tried.slice(1)) if (c.order < kept.order || (c.order === kept.order && c.cut < kept.cut)) kept = c;
  return { ok: true, kept: kept.kind, order: kept.order, cut: kept.cut, corner: { order: tried[0].order, cut: tried[0].cut }, tried };
}
function setOutShape({ shape, tile, setout, origin: at = null, list = false }) {
  const W = tile.length, H = tile.width, joint = tile.joint > 0 ? tile.joint : 0, waste = tile.waste || 0;
  const pU = W + joint, pV = H + joint, full = W * H, tiny = full * 1e-6;
  const pattern = setout?.pattern === 'diagonal' || setout?.pattern === 'brick' ? setout.pattern : 'grid';
  const shift = pattern === 'brick' ? (setout.shift ?? 0.5) : 0;
  const outer = shape.outer, holes = shape.holes || [];
  let bx = Infinity, by = Infinity;
  for (const q of outer) { bx = Math.min(bx, q[0]); by = Math.min(by, q[1]); }
  let tx = -Infinity, ty = -Infinity;
  for (const q of outer) { tx = Math.max(tx, q[0]); ty = Math.max(ty, q[1]); }
  const origin = at || floorOrigin(setout?.floorStart, { x0: bx, y0: by, x1: tx, y1: ty }, tile) || { s: bx, v: by };
  const c = pattern === 'diagonal' ? Math.SQRT1_2 : 1, sn = pattern === 'diagonal' ? Math.SQRT1_2 : 0;
  // into the tile's own axes (u along its length), where every pattern is an upright grid
  const into = (q) => { const x = q[0] - origin.s, y = q[1] - origin.v; return [x * c + y * sn, y * c - x * sn]; };
  const back = (q) => [origin.s + q[0] * c - q[1] * sn, origin.v + q[0] * sn + q[1] * c];
  const O = outer.map(into), Hs = holes.map((h) => h.map(into)), rings = [O, ...Hs];
  const net = Math.max(0, polyArea(outer) - holes.reduce((s, h) => s + polyArea(h), 0));
  const us = O.map((q) => q[0]), vs = O.map((q) => q[1]);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const k0 = Math.floor(v0 / pV) - 1, k1 = Math.ceil(v1 / pV) + 1;
  if (!(pU > 0) || !(pV > 0) || ((u1 - u0) / pU + 3) * (k1 - k0 + 1) > SHAPE_LIMIT) {
    return { whole: 0, cut: Math.ceil(net / (pU * pV)), order: tilesToOrder(0, Math.ceil(net / (pU * pV)), waste), estimated: true, area: net, pieces: [], jointLength: net * (1 / pU + 1 / pV), crossings: Math.ceil(net / (pU * pV)), ...(list ? { lines: [] } : {}) };
  }
  const offset = (k) => ((((k % 2) + 2) % 2) * shift * pU);
  const eps = 1e-7 * Math.max(pU, pV), nudge = 1e-4;
  const edges = rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]]));
  const boundary = edges.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  let whole = 0, cut = 0, sides = 0;
  const pieces = [], lines = [];
  for (let k = k0; k <= k1; k++) {
    const y = k * pV, sh = offset(k);
    const i0 = Math.floor((u0 - sh) / pU) - 1, i1 = Math.ceil((u1 - sh) / pU) + 1;
    for (let i = i0; i <= i1; i++) {
      const x = i * pU + sh;
      const part = boxPart(O, x, y, x + W, y + H);
      if (part.length < 3) continue;
      let left = polyArea(part);
      if (left <= tiny) continue;
      for (const h of Hs) { const q = boxPart(h, x, y, x + W, y + H); if (q.length >= 3) left -= polyArea(q); }
      if (left <= tiny) continue;
      const corners = [[x, y], [x + W, y], [x + W, y + H], [x, y + H]];
      const isWhole = left >= full - tiny;
      if (isWhole) whole++;
      else {
        cut++;
        const pu = part.map((q) => q[0]), pv = part.map((q) => q[1]);
        pieces.push({ w: Math.min(W, Math.max(...pu) - Math.min(...pu)), h: Math.min(H, Math.max(...pv) - Math.min(...pv)) });
        for (const [a, b] of edges) sides += lengthInBox(a, b, x + eps, y + eps, x + W - eps, y + H - eps);
      }
      if (isWhole && !list) { sides += 2 * (W + H); continue; }
      const inward = [[0, nudge], [-nudge, 0], [0, -nudge], [nudge, 0]];
      for (let e = 0; e < 4; e++) {
        const a = corners[e], b = corners[(e + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (const [t0, t1] of isWhole ? [[0, 1]] : segmentInside(rings, a, b, inward[e])) {
          sides += (t1 - t0) * len;
          if (list) { const p = back([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]), q = back([a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]); lines.push([p[0], p[1], q[0], q[1]]); }
        }
      }
    }
  }
  // where joints meet: on each joint line between two rows, the upright joints of both (a straight grid has them in one place)
  let crossings = 0;
  const onEdge = (x, y) => edges.some(([a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) <= 1e-6 * Math.max(pU, pV);
  });
  for (let k = k0; k <= k1; k++) {
    const y = k * pV - joint / 2, here = offset(k), under = offset(k - 1), seen = Math.abs(here - under) < eps ? [here] : [here, under];
    for (const sh of seen) {
      const i0 = Math.floor((u0 - sh) / pU) - 1, i1 = Math.ceil((u1 - sh) / pU) + 1;
      for (let i = i0; i <= i1; i++) { const x = i * pU + sh - joint / 2; if (insideRings(rings, x, y) && !onEdge(x, y)) crossings++; }
    }
  }
  return { whole, cut, order: tilesToOrder(whole, cut, waste), estimated: false, area: net, pieces, jointLength: (sides + boundary) / 2, crossings, ...(list ? { lines } : {}) };
}

export function setOut({ region, zone, holes = [], tile, setout = null, openings = {}, list = true, shape = null, hung = null }) {
  if (shape) return setOutShape({ shape, tile, setout, origin: hung, list });
  if (setout?.pattern === 'diagonal') return setOutDiagonal({ region, zone, holes, tile, setout, openings, list });
  const dir = setout?.direction === 'vertical' ? 'vertical' : 'horizontal';
  const size = tileSize(tile, dir), joint = tile.joint || 0, waste = tile.waste || 0;
  const pS = size.w + joint, pV = size.h + joint, tileArea = size.w * size.h;
  const brick = setout?.pattern === 'brick', shift = brick ? (setout.shift ?? 0.5) : 0;
  const origin = startOrigin(zone, size, setout, openings);
  const rects = region?.length ? region : [zone];
  const net = areaOf(rects.flatMap((r) => subtract(r, holes)));
  const bb = { s0: Math.min(...rects.map((r) => r.s0)), s1: Math.max(...rects.map((r) => r.s1)), v0: Math.min(...rects.map((r) => r.v0)), v1: Math.max(...rects.map((r) => r.v1)) };
  const r0 = Math.floor((bb.v0 - origin.v) / pV) - 1, r1 = Math.ceil((bb.v1 - origin.v) / pV) + 1;
  // a brick pattern shifts along s for a horizontal tile; for a vertical tile the SAME idea runs the other way (columns shifted along v)
  const vertBrick = brick && dir === 'vertical';
  const rows = r1 - r0 + 1, colsGuess = Math.ceil((bb.s1 - bb.s0) / pS) + 3;
  if (rows * colsGuess > LIMIT * 4) return estimated(net, tileArea, waste, origin, size);
  const out = [], sizes = new Map();
  let whole = 0, cut = 0, count = 0, nrow = 0;
  for (let r = r0; r <= r1; r++) {
    const v = origin.v + r * pV, rowShift = !vertBrick && brick ? ((r % 2) + 2) % 2 * shift * pS : 0;
    const c0 = Math.floor((bb.s0 - origin.s - rowShift) / pS) - 1, c1 = Math.ceil((bb.s1 - origin.s - rowShift) / pS) + 1;
    for (let c = c0; c <= c1; c++) {
      const s = origin.s + c * pS + rowShift, vv = vertBrick ? v + ((((c % 2) + 2) % 2) * shift * pV) : v;
      const T = { s0: s, s1: s + size.w, v0: vv, v1: vv + size.h };
      let left = 0, bbox = null;
      const parts = [];
      for (const rg of rects) {
        const i = inter(T, rg);
        if (i) parts.push(...subtract(i, holes));
      }
      for (const p of parts) left += area(p);
      if (left <= EPS) continue;
      const isWhole = Math.abs(left - tileArea) <= 1e-6 * Math.max(1, tileArea);
      count++;
      if (isWhole) whole++;
      else {
        cut++;
        const q = parts.reduce((b, p) => ({ s0: Math.min(b.s0, p.s0), s1: Math.max(b.s1, p.s1), v0: Math.min(b.v0, p.v0), v1: Math.max(b.v1, p.v1) }), { s0: Infinity, s1: -Infinity, v0: Infinity, v1: -Infinity });
        bbox = { w: q.s1 - q.s0, h: q.v1 - q.v0 };
        const key = Math.round(bbox.w) + 'x' + Math.round(bbox.h);
        sizes.set(key, { w: Math.round(bbox.w), h: Math.round(bbox.h), count: (sizes.get(key)?.count || 0) + 1 });
      }
      if (list && count <= LIMIT) out.push({ rect: T, cut: !isWhole, ...(bbox ? { piece: bbox } : {}) });
      if (count > LIMIT) return estimated(net, tileArea, waste, origin, size);
    }
    nrow++;
  }
  const ncol = Math.round(count / Math.max(1, nrow));
  return {
    whole, cut, order: tilesToOrder(whole, cut, waste), estimated: false, area: net, tileArea, rows: new Set(out.map((t) => t.rect.v0.toFixed(3))).size || nrow, cols: ncol, origin,
    ...(list ? { tiles: out } : {}), cutSizes: [...sizes.values()].sort((x, y) => y.count - x.count || y.w * y.h - x.w * x.h),
  };
}
function estimated(net, tileArea, waste, origin, size) {
  const n = Math.ceil(net / tileArea);
  return { whole: n, cut: 0, order: Math.ceil(n * (1 + waste / 100) - 1e-9), estimated: true, area: net, tileArea, rows: 0, cols: 0, origin, cutSizes: [] };
}
