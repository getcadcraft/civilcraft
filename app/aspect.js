/* SPDX-License-Identifier: Apache-2.0 */
/**
 * aspect.js — the surface colored by the compass direction each slope faces (the way the ground falls, from grid north).
 * No DOM. The classes and the areas are tin.js aspects() / aspectAreas().
 *
 *   ASPECT_DIRS                      the nine classes' keys, in class order (n … nw, flat)
 *   ASPECT_COLORS                    their fill colors, same order
 *   FLAT_DEFAULT                     the "Flat below" slope in percent a project starts with
 *   fills(surface, flatBelow, classes?) → [{ color, loop }]   one piece per triangle, project coordinates (what view.js draws)
 *   table(surface, flatBelow, classes?) → { rows: [{ dir, color, area, percent }], total }   plan areas in project units squared
 *   csv(table, words) → text         words = { direction, area, percent, dir: { n: …, flat: … } }
 */

export const ASPECT_DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'flat'];
/** A ring of eight hues told apart also with the common color vision deficiencies (after Okabe and Ito), and gray for flat. */
export const ASPECT_COLORS = ['#0072b2', '#56b4e9', '#009e73', '#f0e442', '#e69f00', '#d55e00', '#cc79a7', '#5e3c99', '#b4b4b4'];
export const FLAT_DEFAULT = 2;

export function fills(surface, flatBelow, classes = surface.aspects(flatBelow)) {
  const { X, Y, tris, ox, oy } = surface, out = [];
  for (let t = 0; t < classes.length; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    out.push({ color: ASPECT_COLORS[classes[t]], loop: [X[a] + ox, Y[a] + oy, X[b] + ox, Y[b] + oy, X[c] + ox, Y[c] + oy] });
  }
  out.large = true;   // one piece per triangle: the plan may draw a very large list as a picture (fill-raster.js)
  return out;
}

export function table(surface, flatBelow, classes) {
  const areas = surface.aspectAreas(flatBelow, classes);
  const total = areas.reduce((s, a) => s + a, 0);
  return { rows: ASPECT_DIRS.map((dir, i) => ({ dir, color: ASPECT_COLORS[i], area: areas[i], percent: total > 0 ? (areas[i] / total) * 100 : 0 })), total };
}

const cell = (s) => (/[",\r\n]/.test(s) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s));
export function csv(tb, words) {
  const lines = [[words.direction, words.area, words.percent]];
  for (const r of tb.rows) lines.push([words.dir[r.dir], r.area.toFixed(3), r.percent.toFixed(3)]);
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
