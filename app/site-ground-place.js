/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site-ground-place.js — the grid of heights an "Address to site" ground source answered, as a grid TIN in the drawing's coordinates, built by the same
 * gridTin() as Terrain from a DEM. No DOM; the Node test drives it (bin/test-civilcraft-site-ground.mjs).
 *
 *   groundTin(grid, { origin: { lat, lon }, units: 'ft' | 'm', frame?, zf }) → { pts, faces, skipped }
 *     grid     { cols, rows, west, north, dlon, dlat, z (meters, row 0 = north, null = no data) } (longitude/latitude nodes)
 *     frame    the project's system (crs.js frame(crs)); without it the address point is (0, 0) and the project's units are meters/feet from it, as for the
 *              roads, areas and buildings of the same site
 *     zf       meters → the project's height unit
 *   A cell with a no-data corner gives no triangle there (never a pit); points no triangle uses are dropped.
 */
import { gridTin } from './terrain.js';
import { toLocal } from './site-context.js';

const M_PER = { m: 1, ft: 0.3048 };

export function groundTin(grid, { origin, units = 'ft', frame = null, zf = 1 }) {
  const per = M_PER[units] || 0.3048;
  const fn = (lon, lat) => { if (frame) { const [x, y] = frame.fromLonLat(lon, lat); return [x, y]; } const [mx, my] = toLocal(origin, lon, lat); return [mx / per, my / per]; };
  const gt = [grid.west - grid.dlon / 2, grid.dlon, 0, grid.north + grid.dlat / 2, 0, -grid.dlat];   // cell corners, so each node is a cell center
  const z = Float64Array.from(grid.z, (v) => (v === null || !Number.isFinite(v) ? NaN : v));
  const tin = gridTin({ c0: 0, r0: 0, step: 1, nx: grid.cols, ny: grid.rows, z }, { gt }, { fn, zf });
  const map = new Map(), pts = [];
  const faces = tin.faces.map((f) => f.map((k) => { if (!map.has(k)) { map.set(k, pts.length); pts.push(tin.pts[k]); } return map.get(k); }));
  return { pts, faces, skipped: tin.skipped };
}
