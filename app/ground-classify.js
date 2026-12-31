/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ground-classify.js — find the ground in a point cloud that has no ground class (a drone cloud) (0.8 SU.935). No DOM, no
 * strings, no dependencies. Tested by bin/test-civilcraft-ground.mjs.
 *
 * Method: the progressive morphological filter of Zhang, K., Chen, S.-C., Whitman, D., Shyu, M.-L., Yan, J., Zhang, C. (2003),
 * "A progressive morphological filter for removing nonground measurements from airborne LIDAR data", IEEE Trans. Geoscience
 * and Remote Sensing 41(4), 872–882 — maths from the paper, written here. It works on a grid of the LOWEST point in each cell
 * (the ground is under the trees), so the cost depends on the number of cells, not the number of points: a 50-million-point
 * cloud is first reduced by Thinner (thin.js, mode 'lowest', one streaming pass) and the result comes here.
 *
 *   classifyGround(points, { cell, maxObject, slope, initialHeight, maxHeight, lowNoise, maxCells, maxWork })
 *       points  [{ x, y, z }] (any order; usually thin.js's lowest-per-cell points)
 *       cell          grid cell size (project units)
 *       maxObject     the largest thing to take out (a building's width): windows grow until they cover it   (default 20 cells)
 *       slope         steepest ground slope, rise over run   (0.3)
 *       initialHeight height above the opened surface that is still ground at the smallest window   (0.3·cell, at least 0.1 · …)
 *       maxHeight     the largest height difference ever accepted as ground   (cell · 6)
 *       lowNoise      a cell this far under the middle of its neighbours is a stray low point, dropped   (3 cells of the steepest slope + 3 · initialHeight)
 *       maxCells      the largest block of cells held at once   (20 million)
 *       maxWork       cells worked through in all, the blocks' margins counted   (2 · maxCells)
 *   → { ground: [{ x, y, z }], counts: { points, cells, ground, objects, lowNoise, filled }, windows: [cells…], settings }
 *   Too much work: throws { code: 'cells', cells, max, fits }, fits = a round cell size that would do.
 *
 * Per round k the window w_k = 2^k + 1 cells; the surface is opened (minimum then maximum over the window) and a cell whose
 * lowest point rises more than dh_k = slope·(w_k − w_(k−1))·cell + initialHeight above the opened surface is an object.
 * Empty cells are filled from the nearest cell that has a point while filtering and never become ground points.
 *
 * Only the cells near points are worked on, so the empty box around a long, narrow cloud costs nothing. The openings follow one
 * another, so what a cell becomes depends on the cells within reach = Σ (w_k − 1) of it and on no others; each of those has a point
 * (that cell's own) within 2 · reach steps, so its nearest point is no further. A block therefore carries a margin of one reach,
 * takes its filling from two more, and gives its own cells exactly what one grid over the whole cloud gives.
 */

export const DEFAULTS = { slope: 0.3, maxObjectCells: 20 };
const EXACT = 2 ** 52;   // cell numbers (row · columns + column) stay whole numbers up to here
const TILE = 64;         // the smallest block tried

export function classifyGround(points, opts = {}) {
  const cell = Number(opts.cell);
  if (!(cell > 0)) throw new Error('classifyGround: cell must be > 0');   // i18n-ignore: developer error
  const slope = opts.slope ?? DEFAULTS.slope;
  const maxObject = opts.maxObject ?? cell * DEFAULTS.maxObjectCells;
  const h0 = opts.initialHeight ?? cell * 0.3, hMax = opts.maxHeight ?? cell * 6, lowNoise = opts.lowNoise ?? slope * cell * 3 + 3 * h0;
  const maxCells = opts.maxCells ?? 2e7, maxWork = opts.maxWork ?? 2 * maxCells;
  const settings = { cell, slope, maxObject, initialHeight: h0, maxHeight: hMax, lowNoise };
  const counts = { points: points.length, cells: 0, ground: 0, objects: 0, lowNoise: 0, filled: 0 };
  if (!points.length) return { ground: [], counts, windows: [], settings };
  const box = extents(points), size = gridSize(box, cell);
  const g = size.n <= EXACT ? occupied(points, cell, box, size) : null;
  const windows = g ? windowsFor(size, cell, maxObject) : [], reach = reachOf(windows);
  const plan = g && blocks(g, reach, maxCells, maxWork);
  if (!plan) throw Object.assign(new Error('classifyGround: too many cells'), { code: 'cells', cells: size.n, max: maxCells, fits: fittingCell(points, box, cell, opts.maxObject, maxCells, maxWork) });   // i18n-ignore: the UI words it from the code
  counts.cells = g.count;

  const stray = strays(g, lowNoise), object = new Uint8Array(g.count);
  if (stray.every((s) => s === 1)) return { ground: [], counts, windows: [], settings };
  let surface = new Float64Array(plan.largest), opened = new Float64Array(plan.largest);
  const line = lineBuffers(plan.longest);
  for (const b of plan.list) {
    fill(surface, opened, b, g, stray, reach);   // strays and empty cells take the nearest real cell's value
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
    let prevW = 1;
    for (const win of windows) {
      const r = (win - 1) / 2, dh = Math.min(hMax, slope * (win - prevW) * cell + h0);
      sweep(surface, opened, w, h, r, 1, line);    // the minimum over the window…
      sweep(opened, opened, w, h, r, -1, line);    // …then the maximum
      for (const c of b.cells) if (!stray[c]) { const k = (g.row[c] - b.y0) * w + g.col[c] - b.x0; if (surface[k] - opened[k] > dh) object[c] = 1; }
      [surface, opened] = [opened, surface]; prevW = win;
    }
  }
  const ground = [];
  for (let c = 0; c < g.count; c++) {
    if (stray[c]) { counts.lowNoise++; continue; }
    if (object[c]) { counts.objects++; continue; }
    const p = points[g.pick[c]];
    ground.push({ x: p.x, y: p.y, z: p.z });
  }
  counts.ground = ground.length;
  counts.filled = size.n - counts.cells;
  return { ground, counts, windows, settings };
}

// ------------------------------------------------------------------ the cells that hold points
function extents(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  return { minX, minY, maxX, maxY };
}
function gridSize(b, cell) {
  const nx = Math.floor((b.maxX - b.minX) / cell) + 1, ny = Math.floor((b.maxY - b.minY) / cell) + 1;
  return { nx, ny, n: nx * ny };
}
/** The occupied cells in row order: column, row, lowest elevation and which point has it; and where each row that has any begins. */
function occupied(points, cell, { minX, minY }, { nx, ny }) {
  const at = new Float64Array(points.length);
  points.forEach((p, i) => { at[i] = p.z < Infinity ? Math.floor((p.y - minY) / cell) * nx + Math.floor((p.x - minX) / cell) : NaN; });
  const key = at.slice().sort();   // NaN (no number) goes last
  let count = 0;
  for (let i = 0; i < key.length && key[i] === key[i]; i++) if (!count || key[i] !== key[count - 1]) key[count++] = key[i];
  const col = new Float64Array(count), row = new Float64Array(count), low = new Float64Array(count).fill(Infinity), pick = new Int32Array(count).fill(-1);
  const rowNo = [], rowFrom = [];
  for (let c = 0; c < count; c++) {
    const j = Math.floor(key[c] / nx);
    row[c] = j; col[c] = key[c] - j * nx;
    if (!c || j !== row[c - 1]) { rowNo.push(j); rowFrom.push(c); }
  }
  rowFrom.push(count);
  for (let i = 0; i < at.length; i++) {
    if (at[i] !== at[i]) continue;
    const c = firstFrom(key, at[i], 0, count);
    if (points[i].z < low[c]) { low[c] = points[i].z; pick[c] = i; }
  }
  return { nx, ny, count, col, row, low, pick, rowNo, rowFrom };
}
/** The first index in from … to − 1 of a rising list whose value is not under v (to = none). */
function firstFrom(list, v, from, to) {
  while (from < to) { const m = (from + to) >> 1; if (list[m] < v) from = m + 1; else to = m; }
  return from;
}

// stray low points: well under the middle of the 8 neighbours that have points
function strays({ count, col, low, rowNo, rowFrom }, lowNoise) {
  const stray = new Uint8Array(count), nb = [];
  for (let r = 0; r < rowNo.length; r++) {
    const from = rowFrom[r], to = rowFrom[r + 1];
    const under = r > 0 && rowNo[r - 1] === rowNo[r] - 1, over = r + 1 < rowNo.length && rowNo[r + 1] === rowNo[r] + 1;
    let a = under ? rowFrom[r - 1] : 0, b = to;
    const aTo = under ? from : 0, bTo = over ? rowFrom[r + 2] : to;
    for (let c = from; c < to; c++) {
      const i = col[c];
      nb.length = 0;
      while (a < aTo && col[a] < i - 1) a++;
      for (let q = a; q < aTo && col[q] <= i + 1; q++) nb.push(low[q]);
      if (c > from && col[c - 1] === i - 1) nb.push(low[c - 1]);
      if (c + 1 < to && col[c + 1] === i + 1) nb.push(low[c + 1]);
      while (b < bTo && col[b] < i - 1) b++;
      for (let q = b; q < bTo && col[q] <= i + 1; q++) nb.push(low[q]);
      if (nb.length >= 4) { nb.sort((p, q) => p - q); const med = (nb[(nb.length - 1) >> 1] + nb[nb.length >> 1]) / 2; if (med - low[c] > lowNoise) stray[c] = 1; }
    }
  }
  return stray;
}

// ------------------------------------------------------------------ the windows and the blocks
function windowsFor({ nx, ny }, cell, maxObject) {
  const windows = [];
  for (let k = 1; ; k++) {
    const w = 2 ** k + 1;
    windows.push(w);
    if (w * cell >= maxObject || w > Math.max(nx, ny)) return windows;
  }
}
const reachOf = (windows) => windows.reduce((s, w) => s + w - 1, 0);

/**
 * Square blocks over the occupied cells, each shrunk to the cells it holds and widened by the reach (never past the cloud's box):
 * the block size with the least work, no block over maxCells. One block over everything is the last size tried.
 * → { list: [{ x0, y0, x1, y1, cells }], largest, longest } | null = more than maxWork.
 */
function blocks({ nx, ny, count, col, row }, reach, maxCells, maxWork) {
  let level = new Map();   // block → the columns and rows its cells take: [ti, tj, first column, last column, first row, last row]
  const wide = (b) => { const x0 = Math.max(0, b[2] - reach), x1 = Math.min(nx - 1, b[3] + reach), y0 = Math.max(0, b[4] - reach), y1 = Math.min(ny - 1, b[5] + reach); return { x0, y0, x1, y1, area: (x1 - x0 + 1) * (y1 - y0 + 1) }; };
  const across = (s) => Math.floor((nx - 1) / s) + 1;
  for (let c = 0, last = null; c < count; c++) {   // neighbours in the list are mostly in one block
    const ti = Math.floor(col[c] / TILE), tj = Math.floor(row[c] / TILE);
    if (!last || last[0] !== ti || last[1] !== tj) { const k = tj * across(TILE) + ti; last = level.get(k); if (!last) level.set(k, last = [ti, tj, col[c], col[c], row[c], row[c]]); }
    if (col[c] < last[2]) last[2] = col[c]; if (col[c] > last[3]) last[3] = col[c];
    last[5] = row[c];
  }
  let best = null;
  for (let s = TILE; ; s *= 2) {
    let work = 0, largest = 0;
    for (const b of level.values()) { const a = wide(b).area; work += a; if (a > largest) largest = a; }
    if (largest <= maxCells && (!best || work < best.work)) best = { s, work, largest, level };
    if (level.size <= 1) break;
    const next = new Map();
    for (const [ti0, tj0, i0, i1, j0, j1] of level.values()) {
      const ti = Math.floor(ti0 / 2), tj = Math.floor(tj0 / 2), k = tj * across(s * 2) + ti, b = next.get(k);
      if (!b) next.set(k, [ti, tj, i0, i1, j0, j1]);
      else { b[2] = Math.min(b[2], i0); b[3] = Math.max(b[3], i1); b[4] = Math.min(b[4], j0); b[5] = Math.max(b[5], j1); }
    }
    level = next;
  }
  if (!best || best.work > maxWork) return null;
  const list = new Map();
  let longest = 0;
  for (const [k, b] of best.level) { const e = wide(b); list.set(k, { ...e, cells: [] }); longest = Math.max(longest, e.x1 - e.x0 + 1, e.y1 - e.y0 + 1); }
  for (let c = 0; c < count; c++) list.get(Math.floor(row[c] / best.s) * across(best.s) + Math.floor(col[c] / best.s)).cells.push(c);
  return { list: [...list.values()], largest: best.largest, longest };
}

/** The first round cell size over `cell` the cloud can be worked at. */
function fittingCell(points, box, cell, maxObject, maxCells, maxWork) {
  if (!Number.isFinite(gridSize(box, cell).n)) return null;
  for (let p = 10 ** Math.floor(Math.log10(cell)); ; p *= 10) for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) {
    const c = Number((m * p).toPrecision(3)), size = gridSize(box, c);
    if (c <= cell || size.n > EXACT) continue;
    if (blocks(occupied(points, c, box, size), reachOf(windowsFor(size, c, maxObject ?? c * DEFAULTS.maxObjectCells)), maxCells, maxWork)) return c;
    if (size.n <= 1) return null;
  }
}

// ------------------------------------------------------------------ one block
/**
 * Every cell of the block takes the value of the nearest cell with a real (not stray) point, counted in steps along rows and columns;
 * of equally near ones the lowest row, then the lowest column. Along each row first, then down and up the columns. `steps` is scratch.
 */
function fill(z, steps, { x0, y0, x1, y1 }, g, stray, reach) {
  const { ny, col, low, rowNo, rowFrom } = g, w = x1 - x0 + 1;
  const near = new Float64Array(w), value = new Float64Array(w), best = new Float64Array(w), from = new Float64Array(w);
  const alongRow = (r) => {   // near, value: the nearest point of the row for each column; false = the row has none
    const to = rowFrom[r + 1];
    let right = firstFrom(col, x0, rowFrom[r], to), left = right - 1;
    while (left >= rowFrom[r] && stray[left]) left--;
    if (left < rowFrom[r]) left = -1;
    for (let i = x0; i <= x1; i++) {
      while (right < to && (stray[right] || col[right] < i)) { if (!stray[right]) left = right; right++; }
      const dl = left < 0 ? Infinity : i - col[left], dr = right < to ? col[right] - i : Infinity;
      if (dl <= dr) { if (left < 0) return false; near[i - x0] = dl; value[i - x0] = low[left]; } else { near[i - x0] = dr; value[i - x0] = low[right]; }
    }
    return true;
  };
  const first = firstFrom(rowNo, Math.max(0, y0 - 2 * reach), 0, rowNo.length), end = firstFrom(rowNo, Math.min(ny - 1, y1 + 2 * reach) + 1, 0, rowNo.length);
  best.fill(Infinity);
  for (let j = y0, r = first; j <= y1; j++) {   // the rows up to this one
    for (; r < end && rowNo[r] <= j; r++) if (alongRow(r)) for (let i = 0; i < w; i++) { const d = near[i] - rowNo[r]; if (d < best[i]) { best[i] = d; from[i] = value[i]; } }
    for (let i = 0, k = (j - y0) * w; i < w; i++, k++) { z[k] = from[i]; steps[k] = best[i] + j; }
  }
  best.fill(Infinity);
  for (let j = y1, r = end - 1; j >= y0; j--) {   // the rows from this one on
    for (; r >= first && rowNo[r] >= j; r--) if (alongRow(r)) for (let i = 0; i < w; i++) { const d = near[i] + rowNo[r]; if (d <= best[i]) { best[i] = d; from[i] = value[i]; } }
    for (let i = 0, k = (j - y0) * w; i < w; i++, k++) if (best[i] - j < steps[k]) z[k] = from[i];
  }
}

const STRIP = 16;   // columns taken together: reading one at a time would fetch a new piece of memory for every cell
const lineBuffers = (n) => ({ rows: new Float64Array(n * STRIP), a: new Float64Array(3 * n), b: new Float64Array(3 * n) });
/** The minimum (sign 1) or maximum (sign −1) over a (2r+1)-cell square, edges clamped; dst may be src. */
function sweep(src, dst, w, h, r, sign, line) {
  for (let j = 0; j < h; j++) running(src, j * w, dst, j * w, w, r, sign, line);   // along x
  const t = line.rows;
  for (let i = 0; i < w; i += STRIP) {   // along y
    const n = Math.min(STRIP, w - i);
    for (let j = 0; j < h; j++) for (let s = 0, k = j * w + i; s < n; s++) t[s * h + j] = dst[k + s];
    for (let s = 0; s < n; s++) running(t, s * h, t, s * h, h, r, sign, line);
    for (let j = 0; j < h; j++) for (let s = 0, k = j * w + i; s < n; s++) dst[k + s] = t[s * h + j];
  }
}
/**
 * The running minimum along a line of n cells, at a cost that does not grow with the window: the line is cut into pieces as long as the
 * window; a window is the end of one piece and the start of the next, and both minima are kept (van Herk 1992, "A fast algorithm for
 * local minimum and maximum filters on rectangular and octagonal kernels", Pattern Recognition Letters 13(7), 517–521; Gil and Werman
 * 1993, "Computing 2-D min, median, and max filters", IEEE Trans. PAMI 15(5), 504–507). The maximum is the minimum of −z.
 */
function running(src, s0, dst, d0, n, radius, sign, { a, b }) {
  const r = Math.min(radius, n - 1), w = 2 * r + 1, len = n + 2 * r;   // the line, with r cells of nothing at either end
  a.fill(Infinity, 0, r); a.fill(Infinity, n + r, len);
  for (let p = 0; p < n; p++) a[p + r] = sign * src[s0 + p];
  b.set(a.subarray(0, len));
  for (let from = 0; from < len; from += w) for (let p = from + 1, to = Math.min(from + w, len), m = a[from]; p < to; p++) { if (a[p] < m) m = a[p]; else a[p] = m; }   // from the piece's start to here
  for (let from = 0; from < n; from += w) for (let p = from + w - 2, m = b[from + w - 1]; p >= from; p--) { if (b[p] < m) m = b[p]; else b[p] = m; }   // from here to its end
  for (let i = 0; i < n; i++) { const u = b[i], v = a[i + 2 * r]; dst[d0 + i] = sign * (u < v ? u : v); }
}
