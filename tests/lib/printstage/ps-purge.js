/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-purge.js — what printing a plate in several colors costs in purging (roadmap MW.882). No DOM, no slicer: an estimate needs only
 * which colors are on the surface in each layer, and that is read from the heights the triangles cover.
 *
 *   colorCount(tris, job, { vase }) → { colors, changes, layers }
 *     tris: [[x, y, z] ×3] in millimetres as they lie on the plate, each with its color as a property: tri.color = '#rrggbb' | null | undefined
 *     (the hosts give it; a triangle without one is a color of its own, but only when other triangles have one)
 *     job: cleanJob() (ps-profiles.js): its layer height, nozzle and vase flag give the layers, the same ones our slicer cuts
 *     colors: how many colors are on the plate (1 = nothing to purge); changes: the fewest changes of color that printing it layer by layer takes;
 *     layers: how many layers hold any color
 *   purgeEstimate(count, settings, { density }) → { changes, grams, seconds }
 *   cleanPurge(raw) → { volume (mm3 per change), seconds (per change) }, PURGE_START the values it starts from
 *
 * How the changes are counted: a layer with k colors needs k − 1 changes inside it, and one more when it cannot begin with the color the layer
 * before ended on. Which color a layer ends on is chosen to save changes later (a small search over the colors, exact for what it counts).
 * A part wholly in one color above another is one change, not one for every layer. Only surface colors are read: a color inside a closed
 * body is not seen. Not figured: the shape of a purge tower, flushing into infill, and different amounts for each pair of colors.
 */
import { layerGrid, effective } from './ps-profiles.js';

/** Our own starting values, a place to begin from: the person replaces them with the figures of the slicer they print with. */
export const PURGE_START = Object.freeze({ volume: 100, seconds: 60 });
const EPS = 1e-6;
const MAX_COLORS = 64;

const num = (v, lo, hi, d) => { const n = Number(v); return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n)); };
export const cleanPurge = (raw) => {
  const o = raw && typeof raw === 'object' ? raw : {};
  return { volume: num(o.volume, 0, 5000, PURGE_START.volume), seconds: num(o.seconds, 0, 3600, PURGE_START.seconds) };
};

const colorOf = (t) => (typeof t.color === 'string' && /^#?[0-9a-f]{3,8}$/i.test(t.color) ? t.color.toLowerCase().replace(/^#/, '') : null);

/** The colors on each layer of the plate: layer index → Set of color keys ('' = no color). */
function layerSets(tris, job, vase) {
  let zMin = Infinity, zMax = -Infinity;
  for (const t of tris) for (const p of t) { if (p[2] < zMin) zMin = p[2]; if (p[2] > zMax) zMax = p[2]; }
  const j = effective({ ...job, vase: !!vase }), grid = layerGrid(j), n = grid.count(zMax - zMin);
  const floors = vase ? Math.max(1, j.bottom) : 0;   // vase mode: ordinary layers below, then the outer wall only (no top faces are printed)
  const top = grid.top, bottom = (l) => (l === 0 ? 0 : top(l - 1));
  const sets = Array.from({ length: n }, () => new Set());
  for (const t of tris) {
    const key = colorOf(t) ?? '';
    const z0 = Math.min(t[0][2], t[1][2], t[2][2]) - zMin, z1 = Math.max(t[0][2], t[1][2], t[2][2]) - zMin;
    // the first layer whose top is above the triangle's low end
    let l = Math.max(0, Math.min(n - 1, Math.floor((z0 + EPS - grid.first) / grid.h)));
    while (l > 0 && top(l - 1) > z0 + EPS) l--;
    while (l < n - 1 && top(l) <= z0 + EPS) l++;
    if (z1 - z0 <= EPS) {
      // a flat triangle: an upward face is the top of the layer it ends, a downward one the bottom of the layer it begins
      const up = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) > 0;
      let m = -1;
      for (let k = Math.max(0, l - 1); k <= Math.min(n - 1, l + 1); k++) if (up ? z0 > bottom(k) + EPS && z0 <= top(k) + EPS : z0 >= bottom(k) - EPS && z0 < top(k) - EPS) { m = k; break; }
      if (m < 0) m = Math.max(0, Math.min(n - 1, l));
      if (vase && m >= floors) continue;
      sets[m].add(key);
      continue;
    }
    for (; l < n && bottom(l) < z1 - EPS; l++) sets[l].add(key);
  }
  return sets;
}

export function colorCount(tris, job, { vase = false } = {}) {
  const none = { colors: tris?.length ? 1 : 0, changes: 0, layers: 0 };
  if (!Array.isArray(tris) || !tris.length || !job) return none;
  let painted = false;
  for (const t of tris) if (colorOf(t) !== null) { painted = true; break; }
  if (!painted) return none;
  const sets = layerSets(tris, job, vase);
  const all = new Set();
  for (const s of sets) for (const k of s) all.add(k);
  if (all.size < 2 || all.size > MAX_COLORS) return { colors: all.size || 1, changes: 0, layers: sets.filter((s) => s.size).length };
  // cost[c] = the fewest changes so far that leave the nozzle on color c at the end of the layers read
  let cost = null, layers = 0;
  for (const s of sets) {
    if (!s.size) continue;
    layers++;
    const inside = s.size - 1, now = new Map();
    if (cost === null) { for (const c of s) now.set(c, inside); }
    else {
      let best = Infinity;
      for (const v of cost.values()) best = Math.min(best, v);
      // the cost of beginning on color c: carry on from c, or change to it
      const begin = new Map();
      for (const c of s) begin.set(c, Math.min(cost.has(c) ? cost.get(c) : Infinity, best + 1));
      if (s.size === 1) { const [c] = s; now.set(c, begin.get(c)); }
      else for (const e of s) { let b = Infinity; for (const [c, v] of begin) if (c !== e && v < b) b = v; now.set(e, b + inside); }
    }
    cost = now;
  }
  let changes = Infinity;
  for (const v of cost.values()) changes = Math.min(changes, v);
  return { colors: all.size, changes, layers };
}

/** Extra grams and seconds for `count.changes` changes; density in g/cm3, volume in mm3. */
export function purgeEstimate(count, settings, { density = 1.24 } = {}) {
  const s = cleanPurge(settings), changes = Math.max(0, Math.round(count?.changes || 0));
  return { changes, grams: changes * s.volume / 1000 * density, seconds: changes * s.seconds };
}
