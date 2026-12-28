/* SPDX-License-Identifier: Apache-2.0 */
/**
 * coord-grid.js — the coordinate grid over the plan (no DOM): lines of equal northing and easting, or small crosses where they
 * meet, at a typed or automatic spacing, labeled just outside the box it covers. Northing and easting are the project's own
 * y and x, as the status bar shows them. Sizes on paper (text, crosses) are in mm.
 *
 *   cleanGrid(o) → { show, style, auto, spacing, textMm, labels, cover, window }   (untrusted input; always complete)
 *   autoSpacing(box) → 1, 2 or 5 times a power of ten · minSpacing(box) → the smallest spacing within MAX_LINES
 *   spacingOf(grid, box) · lineValues(min, max, s) · gridItems(grid, box, unitPerMm, label) → { items, nE, nN, spacing, refused }
 *   labelBox(grid, box, unitPerMm) → the box with room for the labels (the plot and export extents hold it)
 */

export const LAYER = 'V-GRID-COOR';
export const MAX_LINES = 400;
export const CROSS_MM = 4;          // a cross, end to end, on paper
export const GAP_MM = 1.5;          // from the covered box to a label
export const DEF_TEXT_MM = 2.5;
const MAX_COORD = 1e9;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const coord = (v) => fin(v) && Math.abs(v) < MAX_COORD;

export function cleanWindow(w) {
  if (!w || typeof w !== 'object' || ![w.minE, w.maxE, w.minN, w.maxN].every(coord) || !(w.maxE > w.minE) || !(w.maxN > w.minN)) return null;
  return { minE: w.minE, maxE: w.maxE, minN: w.minN, maxN: w.maxN };
}

export function cleanGrid(o) {
  const g = o && typeof o === 'object' ? o : {};
  const spacing = fin(g.spacing) && g.spacing >= 1e-4 && g.spacing < MAX_COORD ? g.spacing : null;
  const win = cleanWindow(g.window);
  return {
    show: g.show === true,
    style: g.style === 'crosses' ? 'crosses' : 'lines',
    auto: spacing === null || g.auto !== false,
    spacing,
    textMm: fin(g.textMm) && g.textMm >= 0.5 && g.textMm <= 20 ? g.textMm : DEF_TEXT_MM,
    labels: g.labels === 'bare' ? 'bare' : 'ne',
    cover: g.cover === 'window' && win ? 'window' : 'extents',
    window: win,
  };
}

/** The box a grid covers: its typed window, else the extents given (null when there are none). */
export function coverBox(grid, extents) {
  if (grid.cover === 'window' && grid.window) { const w = grid.window; return { minX: w.minE, maxX: w.maxE, minY: w.minN, maxY: w.maxN }; }
  return extents && [extents.minX, extents.maxX, extents.minY, extents.maxY].every(fin) ? extents : null;
}

const span = (box) => Math.max(box.maxX - box.minX, box.maxY - box.minY);

/** The round spacing that puts about 5 to 12 lines across the longer side. */
export function autoSpacing(box) {
  const w = span(box);
  if (!(w > 0)) return 1;
  for (let k = Math.floor(Math.log10(w / 11)) - 1; ; k++) {
    for (const m of [1, 2, 5]) {
      const s = k < 0 ? m / 10 ** -k : m * 10 ** k;
      if (w / s <= 11) return s;
    }
  }
}

/** The smallest spacing (three figures, rounded up) that keeps either direction within MAX_LINES lines. */
export function minSpacing(box) {
  const raw = span(box) / (MAX_LINES - 1);
  if (!(raw > 0)) return 1e-4;
  const k = Math.floor(Math.log10(raw)) - 2, unit = k < 0 ? 1 / 10 ** -k : 10 ** k;
  const v = Math.ceil(raw / unit - 1e-9) * unit;
  return Number(v.toPrecision(3));
}

export const spacingOf = (grid, box) => (grid.auto || !grid.spacing ? autoSpacing(box) : grid.spacing);

/** Decimals a spacing needs: 100 → 0, 2.5 → 1, 0.05 → 2. */
export function decimalsOf(s) {
  for (let d = 0; d < 6; d++) { const v = s * 10 ** d; if (Math.abs(v - Math.round(v)) < 1e-7 * Math.max(1, v)) return d; }
  return 6;
}

/** How many multiples of s lie in [min, max], and the first one's index. */
function multiples(min, max, s) {
  const eps = 1e-7, k0 = Math.ceil(min / s - eps), k1 = Math.floor(max / s + eps);
  return { k0, n: Math.max(0, k1 - k0 + 1) };
}

export function lineValues(min, max, s) {
  const { k0, n } = multiples(min, max, s), d = decimalsOf(s), out = [];
  for (let i = 0; i < n; i++) out.push(Number(((k0 + i) * s).toFixed(d)) || 0);
  return out;
}

export function counts(box, s) {
  return { nE: multiples(box.minX, box.maxX, s).n, nN: multiples(box.minY, box.maxY, s).n };
}

export const bareLabel = (axis, v) => v;
const NE_LABEL = (axis, v) => (axis === 'n' ? 'N ' : 'E ') + v;

/**
 * The grid as scene items. `label(axis 'n'|'e', text)` words a label when grid.labels is 'ne'. A spacing that would make more than
 * MAX_LINES lines either way draws nothing: { refused: true, minSpacing }.
 */
export function gridItems(grid, box, unitPerMm, label = NE_LABEL) {
  const s = spacingOf(grid, box), { nE, nN } = counts(box, s);
  if (nE > MAX_LINES || nN > MAX_LINES) return { items: [], nE, nN, spacing: s, refused: true, minSpacing: minSpacing(box) };
  const es = lineValues(box.minX, box.maxX, s), ns = lineValues(box.minY, box.maxY, s), d = decimalsOf(s);
  const word = grid.labels === 'bare' ? bareLabel : label;
  const segs = [];
  if (grid.style === 'crosses') {
    const h = (CROSS_MM / 2) * unitPerMm;
    for (const x of es) for (const y of ns) segs.push([x - h, y, x + h, y], [x, y - h, x, y + h]);
  } else {
    for (const x of es) segs.push([x, box.minY, x, box.maxY]);
    for (const y of ns) segs.push([box.minX, y, box.maxX, y]);
  }
  const items = segs.length ? [{ layer: LAYER, kind: 'segs', segs }] : [];
  const gap = GAP_MM * unitPerMm, text = (x, y, rot, align, value) => items.push({ layer: LAYER, kind: 'text', x, y, mm: grid.textMm, rot, align, middle: true, text: value });
  // northings: level text left and right of the box; eastings: text read from the right, below and above it
  for (const y of ns) { const v = word('n', y.toFixed(d)); text(box.minX - gap, y, 0, 'right', v); text(box.maxX + gap, y, 0, 'left', v); }
  for (const x of es) { const v = word('e', x.toFixed(d)); text(x, box.minY - gap, Math.PI / 2, 'right', v); text(x, box.maxY + gap, Math.PI / 2, 'left', v); }
  return { items, nE, nN, spacing: s, refused: false };
}

/** The covered box with room around it for the longest label (a plot or export must hold it; zooming to extents does not). */
export function labelBox(grid, box, unitPerMm) {
  const d = decimalsOf(spacingOf(grid, box));
  const longest = Math.max(...[box.minX, box.maxX, box.minY, box.maxY].map((v) => v.toFixed(d).length)) + (grid.labels === 'ne' ? 2 : 0);
  const room = (GAP_MM + longest * grid.textMm * 0.85) * unitPerMm;
  return { minX: box.minX - room, minY: box.minY - room, maxX: box.maxX + room, maxY: box.maxY + room };
}
