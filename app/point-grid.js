/**
 * PERF.81 step 1: a grid over the survey point table, so "which point is under the pointer" tests the few points in the
 * cells around it instead of every point of the project on every pointer move (s-2887: lag on a large project).
 *
 *   const g = pointGrid(table)          // kept per table and table version: rebuilt only after the points change
 *   g.near(x, y, r) → Int32Array of row numbers whose point may lie within r of (x, y), in table order
 *   g.bi[row], g.k[row]                 // the row's block and place in it (table.blocks[bi], k)
 *
 * Built in two passes (count, fill) into typed arrays, like TakeoffCraft's snap grid (0.10 PERF.34): no per-cell lists.
 * Pure and plain data, so a Worker can build it later (PERF.81 step 2).
 */

const memo = new WeakMap();   // table → { key, grid }

/** The grid of a point table, rebuilt only when the table changed (its version, its block list or its row count). */
export function pointGrid(T) {
  const key = T.version + ':' + T.count + ':' + T.blocks.length;
  const m = memo.get(T);
  if (m && m.key === key && m.blocks === T.blocks) return m.grid;
  const grid = buildPointGrid(T);
  memo.set(T, { key, blocks: T.blocks, grid });
  return grid;
}

export function buildPointGrid(T) {
  let n = 0;
  for (const b of T.blocks) n += b.n;
  const xs = new Float64Array(n), ys = new Float64Array(n), bi = new Int32Array(n), kk = new Int32Array(n);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, i = 0;
  for (let j = 0; j < T.blocks.length; j++) {
    const b = T.blocks[j];
    for (let k = 0; k < b.n; k++, i++) {
      const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
      xs[i] = x; ys[i] = y; bi[i] = j; kk[i] = k;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;   // NaN never passes a compare: left out
    }
  }
  if (!(x0 <= x1)) { x0 = y0 = 0; x1 = y1 = 1; }
  const w = Math.max(x1 - x0, 1e-9), h = Math.max(y1 - y0, 1e-9);
  // about 4 points a cell, never more than 1024 cells a side
  const cells = Math.max(1, Math.ceil(n / 4)), aspect = w / h;
  const nx = Math.max(1, Math.min(1024, Math.round(Math.sqrt(cells * aspect))));
  const ny = Math.max(1, Math.min(1024, Math.round(Math.sqrt(cells / aspect))));
  const cw = w / nx, ch = h / ny;
  const cellOf = (r) => {
    const x = xs[r], y = ys[r];
    if (!(x === x && y === y)) return -1;   // a point with no position: in the "loose" list every query returns
    return Math.min(ny - 1, Math.floor((y - y0) / ch)) * nx + Math.min(nx - 1, Math.floor((x - x0) / cw));
  };
  const start = new Int32Array(nx * ny + 1), cellAt = new Int32Array(n);
  const loose = [];
  for (let r = 0; r < n; r++) { const c = cellAt[r] = cellOf(r); if (c < 0) loose.push(r); else start[c + 1]++; }
  for (let c = 0; c < nx * ny; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[nx * ny]), fill = start.slice(0, nx * ny);
  for (let r = 0; r < n; r++) { const c = cellAt[r]; if (c >= 0) items[fill[c]++] = r; }   // rows in table order inside each cell
  return {
    n, x0, y0, cw, ch, nx, ny, start, items, bi, k: kk, loose: Int32Array.from(loose),
    near(x, y, r) {
      const i0 = Math.max(0, Math.floor((x - r - x0) / cw)), i1 = Math.min(nx - 1, Math.floor((x + r - x0) / cw));
      const j0 = Math.max(0, Math.floor((y - r - y0) / ch)), j1 = Math.min(ny - 1, Math.floor((y + r - y0) / ch));
      let m = this.loose.length;
      if (i0 <= i1 && j0 <= j1) for (let j = j0; j <= j1; j++) m += start[j * nx + i1 + 1] - start[j * nx + i0];
      const out = new Int32Array(m);
      let o = 0;
      for (const r0 of this.loose) out[o++] = r0;
      if (i0 <= i1 && j0 <= j1) for (let j = j0; j <= j1; j++) for (let q = start[j * nx + i0]; q < start[j * nx + i1 + 1]; q++) out[o++] = items[q];
      return out.sort();   // table order, so the first of two equally near points wins, as before
    },
  };
}

/** Below this many points the plain walk is as quick as the grid: no grid is built. */
export const POINT_GRID_FROM = 2000;
