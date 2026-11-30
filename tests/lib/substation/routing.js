/* SPDX-License-Identifier: Apache-2.0 */
/**
 * routing.js — overhead line routing over a cost raster (0.12 EC.13.2; DOM-free, 64-bit).
 * The ground is a grid of cells, each with a cost factor c >= 1 (1 = open ground; larger = farm land, steep slope, wetland, near a house; Infinity or
 * `null` = forbidden). A path moves between neighbouring cells in eight directions; stepping costs distance (m) x the mean of the two cells' factors.
 * Every change of direction adds `angleCost` x (turn angle / 45 degrees) in meters-equivalent (an angle tower costs more than a straight span), so the
 * search runs over (cell, heading) states: Dijkstra's algorithm with a binary heap (Dijkstra 1959). Not a design: no span limits, no clearances,
 * no tower spotting along the profile; it finds a corridor, and the person checks it.
 *   route({ cols, rows, cell (m), cost: rows x cols (row 0 at the top is y = rows - 1 ... as given: cost[r][c], x = c, y = r), from: [c, r], to: [c, r], angleCost })
 *   → { ok, path: [[c, r]], length (m), cost, angles: [{ at, turn (degrees) }], straight (m between the ends) }
 */
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export function route({ cols, rows, cell = 1, cost, from, to, angleCost = 0 }) {
  if (!(cols >= 2 && rows >= 2 && cols * rows <= 250000 && cell > 0)) return { ok: false, bad: ['grid'] };
  const c = (x, y) => { const v = cost[y] && cost[y][x]; return v === null || v === undefined || !(v >= 1) ? Infinity : v; };
  if (!from || !to || c(from[0], from[1]) === Infinity || c(to[0], to[1]) === Infinity) return { ok: false, bad: ['ends'] };
  const N = cols * rows, S = N * 8, dist = new Float64Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1), h = new Heap();
  const st = (x, y, d) => (y * cols + x) * 8 + d;
  for (let d = 0; d < 8; d++) { dist[st(from[0], from[1], d)] = 0; h.push(0, st(from[0], from[1], d)); }
  let goal = -1;
  while (h.size) {
    const [dd, s] = h.pop(); if (dd > dist[s]) continue;
    const d = s % 8, cell0 = (s - d) / 8, x = cell0 % cols, y = (cell0 - x) / cols;
    if (x === to[0] && y === to[1]) { goal = s; break; }
    for (let nd = 0; nd < 8; nd++) {
      const nx = x + DIRS[nd][0], ny = y + DIRS[nd][1]; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const cn = c(nx, ny); if (cn === Infinity) continue;
      if (DIRS[nd][0] && DIRS[nd][1] && (c(x + DIRS[nd][0], y) === Infinity || c(x, y + DIRS[nd][1]) === Infinity)) continue;   // no squeezing diagonally between two blocked cells
      const step = Math.hypot(DIRS[nd][0], DIRS[nd][1]) * cell * (c(x, y) + cn) / 2;
      let turn = Math.abs(nd - d); if (turn > 4) turn = 8 - turn;
      const nc = dd + step + angleCost * turn, ns = st(nx, ny, nd);
      if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = s; h.push(nc, ns); }
    }
  }
  if (goal < 0) return { ok: false, bad: ['blocked'] };
  const path = []; for (let s = goal; s >= 0; s = prev[s]) { const d = s % 8, c0 = (s - d) / 8; path.push([c0 % cols, (c0 - c0 % cols) / cols, d]); }
  path.reverse();
  let length = 0; const angles = [];
  for (let i = 1; i < path.length; i++) { length += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) * cell; if (i > 1 && path[i][2] !== path[i - 1][2]) { let t = Math.abs(path[i][2] - path[i - 1][2]); if (t > 4) t = 8 - t; angles.push({ at: [path[i - 1][0], path[i - 1][1]], turn: t * 45 }); } }
  return { ok: true, path: path.map((p) => [p[0], p[1]]), length, cost: dist[goal], angles, straight: Math.hypot(to[0] - from[0], to[1] - from[1]) * cell };
}
/** A cost raster from rectangles: [{ c0, r0, c1, r1, cost }] (cost null = forbidden), later ones override earlier. */
export function raster(cols, rows, zones = [], base = 1) {
  const g = Array.from({ length: rows }, () => new Array(cols).fill(base));
  for (const z of zones) for (let r = Math.max(0, Math.min(z.r0, z.r1)); r <= Math.min(rows - 1, Math.max(z.r0, z.r1)); r++) for (let c = Math.max(0, Math.min(z.c0, z.c1)); c <= Math.min(cols - 1, Math.max(z.c0, z.c1)); c++) g[r][c] = z.cost === null || z.cost === '' ? null : Number(z.cost);
  return g;
}
