/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer errors (code + vars); the words a person reads come from lang/en.json (dem.*). */
/**
 * dem-read.js — a classic USGS DEM (.dem, the 1990s "Digital Elevation Model" text format: one 1024-character Type A header, one Type B record
 * per profile (a column of elevations running south to north), an optional Type C accuracy record) read into a regular grid (0.14 CVT.3 lane D).
 * Written from USGS's public data-users-guide layout; nothing is copied from another reader. The header is read at its fixed columns (level,
 * elevation pattern, reference system, zone, units, the four corners, min / max, spatial resolution); the profiles are read as numbers, not by
 * block position, so files with line ends, with the 1024 padding or without it, and with a profile cut short, all read.
 *
 *   readUsgsDem(text) → { name, width, height, x0, y0, dx, dy, z: Float32Array (row 0 = north, NaN = void), nodata, system: 'utm'|'geographic'|'stateplane'|'other',
 *       zone, xyUnit: 'm'|'ft'|'arcsec', zUnit: 'm'|'ft', epsg: number|null, level, min, max, profiles, notes: [key] }
 */
const fail = (code, vars) => { throw Object.assign(new Error(code), { code, vars }); };
const D = (s) => parseFloat(String(s).trim().replace(/[Dd]/, 'E'));
const NUMBER = /[-+]?(?:\d+\.\d*|\.\d+)(?:[DdEe][-+]?\d+)?|[-+]?\d+/g;
export const VOID = -32767;
export const MAX_PROFILES = 20000, MAX_CELLS = 40e6;

export function readUsgsDem(text) {
  if (typeof text !== 'string') fail('dem.err.text');
  if (text.length < 900) fail('dem.err.short');
  const a = text.slice(0, 1024);
  const I = (s, e) => parseInt(a.slice(s - 1, e), 10);
  const level = I(145, 150), pattern = I(151, 156), system = I(157, 162), zone = I(163, 168);
  const gUnit = I(529, 534), zUnitCode = I(535, 540), sides = I(541, 546);
  if (!(level >= 0 && level <= 4) || !(zUnitCode === 1 || zUnitCode === 2) || ![0, 1, 2, 3].includes(gUnit)) fail('dem.err.notdem');
  if (!(a.slice(546, 738).match(/[Dd]/g) || []).length) fail('dem.err.notdem');
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push(D(a.slice(546 + i * 24, 570 + i * 24)));
  const lo = D(a.slice(738, 762)), hi = D(a.slice(762, 786));
  const notes = [];
  if (pattern !== 1) notes.push('dem.note.pattern');
  // spatial resolution E12.6 x3 at 817-852 (D12.6 in some files)
  const rx = D(a.slice(816, 828)), ry = D(a.slice(828, 840)), rz = D(a.slice(840, 852));
  // where Type A ends: the first line end within the first 1100 characters if there is one, else column 1024
  const nl = a.indexOf('\n');
  let p = nl > 800 && nl < 1000 ? nl + 1 : 1024;
  // numbers of the rest: profiles
  const body = text.slice(p);
  const tokens = body.match(NUMBER) || [];
  const isInt = (s) => !/[.DdEe]/.test(s) || /^[-+]?\d+$/.test(s);
  const prof = [];
  let t = 0;
  while (t + 9 <= tokens.length) {
    if (!(isInt(tokens[t]) && isInt(tokens[t + 1]) && isInt(tokens[t + 2]) && isInt(tokens[t + 3]))) break;
    const row = +tokens[t], col = +tokens[t + 1], nrows = +tokens[t + 2], ncols = +tokens[t + 3];
    if (!(nrows >= 1 && nrows <= 100000) || ncols !== 1 || !(col >= 0)) break;
    const x0 = D(tokens[t + 4]), y0 = D(tokens[t + 5]), datum = D(tokens[t + 6]);
    if (![x0, y0, datum].every(Number.isFinite)) break;
    t += 9;
    const have = Math.min(nrows, tokens.length - t);
    const v = new Float64Array(nrows).fill(NaN);
    for (let i = 0; i < have; i++) {
      if (!isInt(tokens[t + i])) { notes.push('dem.note.cut'); break; }
      v[i] = +tokens[t + i];
    }
    t += have;
    prof.push({ col, nrows, x0, y0, datum, v, cut: have < nrows });
    if (have < nrows) { notes.push('dem.note.cut'); break; }
    if (prof.length > MAX_PROFILES) fail('dem.err.big');
  }
  if (!prof.length) fail('dem.err.noprofiles');
  const elevFactor = 1;   // elevations are stored in whole units of the file; z = datum + value * rz
  const dz = Number.isFinite(rz) && rz > 0 ? rz : 1;
  const dxs = Number.isFinite(rx) && rx > 0 ? rx : null, dys = Number.isFinite(ry) && ry > 0 ? ry : null;
  // the grid: columns = profiles in file order; rows from the lowest start to the highest end
  const cols = prof.length;
  const xs = prof.map((q) => q.x0);
  const dx = dxs || (cols > 1 ? Math.abs(xs[1] - xs[0]) : 1);
  const dy = dys || 1;
  let yMin = Infinity, yMax = -Infinity;
  for (const q of prof) { yMin = Math.min(yMin, q.y0); yMax = Math.max(yMax, q.y0 + (q.nrows - 1) * dy); }
  const rows = Math.round((yMax - yMin) / dy) + 1;
  if (!(rows >= 1) || cols * rows > MAX_CELLS) fail('dem.err.big');
  const z = new Float32Array(cols * rows).fill(NaN);
  let voids = 0, cells = 0, min = Infinity, max = -Infinity;
  prof.forEach((q, c) => {
    const r0 = Math.round((q.y0 - yMin) / dy);
    for (let i = 0; i < q.nrows; i++) {
      const raw = q.v[i];
      const row = rows - 1 - (r0 + i);
      if (row < 0 || row >= rows) continue;
      if (Number.isNaN(raw)) continue;
      if (raw === VOID || raw === -99999) { voids++; continue; }
      const e = (q.datum + raw * dz) * elevFactor;
      z[row * cols + c] = e; cells++;
      if (e < min) min = e; if (e > max) max = e;
    }
  });
  if (!cells) fail('dem.err.novalues');
  if (voids) notes.push('dem.note.voids');
  const xyUnit = gUnit === 2 ? 'm' : gUnit === 1 ? 'ft' : gUnit === 3 ? 'arcsec' : 'rad';
  let sys = system === 0 ? 'geographic' : system === 1 ? 'utm' : system === 2 ? 'stateplane' : 'other';
  let epsg = null;
  if (sys === 'utm' && zone >= 1 && zone <= 60) epsg = 26900 + zone;   // NAD83 assumed: the file's datum field is not read
  if (sys === 'geographic') epsg = 4269;
  return {
    name: a.slice(0, 40).trim(), width: cols, height: rows, x0: Math.min(...xs), y0: yMax, dx, dy, z, nodata: VOID, system: sys, zone, xyUnit, zUnit: zUnitCode === 1 ? 'ft' : 'm', epsg,
    level, min: cells ? min : null, max: cells ? max : null, profiles: cols, sides, notes: [...new Set(notes)], voids, cells, header: { lo, hi },
  };
}
