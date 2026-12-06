/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tiles.js — a job larger than the table, cut into tiles that each fit it (lib/carve). DOM-free, millimetres.
 *   tileGrid(bounds, { bedW, bedH, margin, overlap }) → { cols, rows, usableW, usableH, step: [sx, sy], tiles: [{ id, col, row, x0, y0, x1, y1, zx, zy }] }
 *       usable = table less the margin on every side; neighbours share `overlap`; the smallest grid that covers the bounds. Rows are letters from the
 *       bottom, columns numbers from the left. (zx, zy) is where the machine zero sits in the job: the tile's lower left less the margin.
 *       Refused with an error that has `key` (and `count`): carve.err.tiles.nobed | small | overlap | many
 *   tileOps(ops, tile, { drills }) → { ops, empty }     every path cut to the tile's rectangle (z interpolated at the cut), a path that leaves and comes
 *       back becomes separate paths, points moved by (−zx, −zy) so the table's lower left is the zero; ops left with no path are dropped
 *   registration(grid, { spacing, depth, inset }) → [{ a, b, pts: [[x, y]] }]  points along every line two tiles share, in job coordinates
 *   tilePlan(ops, opts) → { grid, tiles: [{ ...tile, ops, empty, drills }], empty }   the whole job: grid, cut, registration holes between tiles that both have a cut
 *   opsBounds(ops) → { x0, y0, x1, y1 } | null
 * A plunge at a tile edge: a cut path that starts there is entered by gcode() like every other path start (lift to the clearance height, down at the plunge feed).
 * In an overlap both tiles cut the same line (so the pieces can be lined up by eye); the lengths add up exactly only when the overlap is 0.
 */
const fail = (key, extra = {}) => Object.assign(new Error(key), { key }, extra);
const EPS = 1e-9;

export function opsBounds(ops) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const op of ops || []) for (const p of op.paths || []) for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
export const rowLetters = (r) => { let s = ''; let n = r; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

export function tileGrid(bounds, o = {}) {
  const bedW = Number(o.bedW), bedH = Number(o.bedH), margin = Math.max(0, Number(o.margin) || 0), overlap = Math.max(0, Number(o.overlap) || 0);
  if (!(bedW > 0) || !(bedH > 0)) throw fail('carve.err.tiles.nobed');
  const uw = bedW - 2 * margin, uh = bedH - 2 * margin;
  if (!(uw >= 20) || !(uh >= 20)) throw fail('carve.err.tiles.small', { w: Math.round(Math.min(uw, uh) * 100) / 100 });
  if (overlap >= Math.min(uw, uh) / 2) throw fail('carve.err.tiles.overlap', { max: Math.round(Math.min(uw, uh) / 2 * 100) / 100 });
  const b = bounds && Number.isFinite(bounds.x0) ? bounds : { x0: 0, y0: 0, x1: 0, y1: 0 };
  const sx = uw - overlap, sy = uh - overlap;
  const n = (len, u, s) => (len <= u + EPS ? 1 : 1 + Math.ceil((len - u) / s - EPS));
  const cols = n(b.x1 - b.x0, uw, sx), rows = n(b.y1 - b.y0, uh, sy);
  if (cols * rows > 100) throw fail('carve.err.tiles.many', { count: cols * rows });
  const tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = b.x0 + c * sx, y0 = b.y0 + r * sy;
    tiles.push({ id: rowLetters(r) + (c + 1), col: c, row: r, x0, y0, x1: Math.min(x0 + uw, Math.max(b.x1, x0)), y1: Math.min(y0 + uh, Math.max(b.y1, y0)), zx: x0 - margin, zy: y0 - margin });
  }
  return { cols, rows, usableW: uw, usableH: uh, step: [sx, sy], margin, overlap, bounds: b, tiles };
}

/** One segment cut to a rectangle (Liang–Barsky), z along with it: [a, b] or null. */
function clipSeg(p, q, R) {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  for (const [pp, qq] of [[-dx, p[0] - R.x0], [dx, R.x1 - p[0]], [-dy, p[1] - R.y0], [dy, R.y1 - p[1]]]) {
    if (Math.abs(pp) < EPS) { if (qq < -EPS) return null; continue; }
    const r = qq / pp;
    if (pp < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  const dz = (q[2] || 0) - (p[2] || 0), at = (t) => [p[0] + dx * t, p[1] + dy * t, (p[2] || 0) + dz * t];
  return [t0 <= 0 ? [p[0], p[1], p[2] || 0] : at(t0), t1 >= 1 ? [q[0], q[1], q[2] || 0] : at(t1)];
}
function clipPath(pts, R) {
  const runs = [];
  if (pts.length === 1) { const p = pts[0]; return p[0] >= R.x0 - EPS && p[0] <= R.x1 + EPS && p[1] >= R.y0 - EPS && p[1] <= R.y1 + EPS ? [[[p[0], p[1], p[2] || 0]]] : []; }
  let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const s = clipSeg(pts[i - 1], pts[i], R);
    if (!s) { cur = null; continue; }
    const l = cur && cur[cur.length - 1];
    if (l && Math.abs(l[0] - s[0][0]) < 1e-7 && Math.abs(l[1] - s[0][1]) < 1e-7 && Math.abs(l[2] - s[0][2]) < 1e-7) cur.push(s[1]);
    else { cur = [s[0], s[1]]; runs.push(cur); }
  }
  return runs;
}

export function tileOps(ops, tile, o = {}) {
  const R = { x0: tile.x0, y0: tile.y0, x1: tile.x1, y1: tile.y1 };
  const zx = tile.zx ?? tile.x0, zy = tile.zy ?? tile.y0;
  const move = (q) => [Math.min(Math.max(q[0], R.x0), R.x1) - zx, Math.min(Math.max(q[1], R.y0), R.y1) - zy, q[2]];
  const out = [];
  for (const op of ops || []) {
    const paths = [];
    for (const p of op.paths || []) if (p.length) for (const run of clipPath(p, R)) paths.push(run.map(move));
    if (paths.length) out.push({ ...op, paths });
  }
  const empty = !out.length;
  // i18n-ignore: the English default; the host passes the translated name in o.drillName
  if (o.drills && o.drills.length) out.push({ id: 'drill', name: o.drillName || 'Registration holes', tool: { type: 'flat', dia: Number(o.drillDia) > 0 ? Number(o.drillDia) : 3 }, paths: o.drills.map(([x, y, z]) => [[x - zx, y - zy, z]]) });
  return { ops: out, empty };
}

export function registration(grid, o = {}) {
  const spacing = Math.max(5, Number(o.spacing) || 100), depth = Math.max(0.1, Number(o.depth) || 2), inset = Math.max(0, o.inset === undefined ? 10 : Number(o.inset));
  const at = (r, c) => grid.tiles.find((t) => t.row === r && t.col === c);
  const along = (lo, hi) => {
    lo += inset; hi -= inset;
    const len = hi - lo;
    if (len < 0) return [(lo + hi) / 2];
    if (len < 1) return [(lo + hi) / 2];
    const n = Math.floor(len / spacing + EPS) + 1;
    if (n < 2) return [lo, hi];
    const s = lo + (len - (n - 1) * spacing) / 2;
    return Array.from({ length: n }, (_, i) => s + i * spacing);
  };
  const out = [];
  for (const a of grid.tiles) {
    const e = at(a.row, a.col + 1), n = at(a.row + 1, a.col);
    if (e) { const x = (e.x0 + a.x1) / 2; out.push({ a: a.id, b: e.id, pts: along(Math.max(a.y0, e.y0), Math.min(a.y1, e.y1)).map((y) => [x, y, -depth]) }); }
    if (n) { const y = (n.y0 + a.y1) / 2; out.push({ a: a.id, b: n.id, pts: along(Math.max(a.x0, n.x0), Math.min(a.x1, n.x1)).map((x) => [x, y, -depth]) }); }
  }
  return out;
}

export function tilePlan(ops, o = {}) {
  const b = opsBounds(ops);
  const grid = tileGrid(b, o);
  const tiles = grid.tiles.map((t) => ({ ...t, ...tileOps(ops, t), drills: [] }));
  if (o.holes) {
    const byId = new Map(tiles.map((t) => [t.id, t]));
    for (const line of registration(grid, { spacing: o.holeSpacing, depth: o.holeDepth, inset: o.holeInset })) {
      const A = byId.get(line.a), B = byId.get(line.b);
      if (A.empty || B.empty) continue;
      A.drills.push(...line.pts); B.drills.push(...line.pts);
    }
    for (const t of tiles) if (t.drills.length) t.ops = tileOps(ops, t, { drills: t.drills, drillName: o.drillName }).ops;
  }
  return { grid, tiles, empty: tiles.filter((t) => t.empty).length };
}
