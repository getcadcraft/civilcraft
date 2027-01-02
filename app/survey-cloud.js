/* SPDX-License-Identifier: Apache-2.0 */
/**
 * survey-cloud.js — a dated survey from a LAS or LAZ file, in the project's coordinates and units (Progress from surveys, eg-ui.js).
 * No DOM. The rules are the elevation grid and LiDAR import's (gis-terrain-ui.js): the file's coordinate system to the project's, plan
 * and heights each in its own unit, and what was done is said. Tested by bin/test-civilcraft-survey-cloud.mjs.
 *
 *   placeCloud(header, { units, crs, ask }) → { fn(x, y) → [x, y], identity, zf, notes[] } | throws Error (why the survey was not used)
 *     header   las.js readLasHeader's; units, crs = the project's (state.units, state.crs)
 *     ask      async (what: 'file' | 'heights', suggest: 'm' | 'ft' | 'ftUS') → the unit, or null = cancelled (nothing is used). Asked only
 *              for what the file does not say. No ask at all: the numbers are taken as they are, and the notes say so.
 *   readSurveyCloud(file, { units, crs, spacing, ask, find }) → { points, cell, notes }     of a file with ground points (class 2) those alone, the
 *     one nearest each cell's center, marked cls: 2, and the notes say so (the import's rule: no other class, so not key points, 8, or overlap, 12);
 *     of one without, or with find = true: the lowest point per cell, noise (7, 18) left out, not marked, for the caller to find the ground in;
 *     spacing in project units, 0 = from the cloud's extents in project units
 *   surveyGround(points, cell, units) → the points that are ground (ground-classify.js) | throws Error (too large an area for
 *     this spacing, and which one would do)
 */
import { t } from './i18n.js';
import { num } from './ui-util-core.js';
import { METRES_PER, crsProblem, catalogLoaded, loadCatalog } from './crs.js';
import { UNIT_WORDS, projectZUnit, toProject, boxThrough, shiftWarning } from './terrain.js';
import { readLasHeader, scanPoints } from './las.js';
import { Thinner } from './thin.js';
import { classifyGround } from './ground-classify.js';
import { fixed } from './units.js';

const EITHER = 'ft?';   // i18n-ignore: a project in feet with no coordinate system: which foot is not stated, so both are its own
const word = (u) => UNIT_WORDS[u === EITHER ? 'ft' : u];
const crsText = (c) => c.name + (c.code ? ' (EPSG:' + c.code + ')' : '');   // i18n-ignore: the registry's name
/** Project units per file unit, for a file that names its system. */
function factor(from, to) {
  if (from === to || (to === EITHER && from !== 'm')) return 1;
  return METRES_PER[from] / METRES_PER[to === EITHER ? 'ft' : to];
}

export async function placeCloud(h, { units = 'ft', crs: pc = null, ask = null } = {}) {
  const src = h.crs, notes = [], own = units === 'm' ? 'm' : !pc ? EITHER : pc.unit === 'ft' ? 'ft' : 'ftUS';
  // a file with no system is read as a list of points or a drawing is: in a project in feet, feet of either kind are the project's (2 ppm
  // would move state plane coordinates by feet), and meters go through the project's own foot
  const foot = projectZUnit({ state: { units, crs: pc } }), plain = (u) => (foot !== 'm' && u !== 'm' ? 1 : METRES_PER[u] / METRES_PER[foot]);
  const said = async (what, suggest) => { const u = await ask(what, suggest); if (!u) throw new Error(t('eg.pg.nounits', { file: h.name })); return u; };
  const bad = pc && crsProblem(pc, units);
  if (bad) throw new Error(bad);
  let fn = (x, y) => [x, y], identity = true, plan = own, z = h.zUnit;
  if (src) {
    if (!pc && crsProblem(src, units)) throw new Error(t('eg.pg.nosystem', { file: h.name, crs: crsText(src), own: word(own) }));
    ({ fn, identity } = toProject(src, pc));
    if (!pc) notes.push(t('eg.pg.asis', { crs: crsText(src) }));
    else if (identity) notes.push(t('tui.crs.same', { crs: crsText(pc) }));
    else {
      notes.push(t(pc.local ? 'tui.crs.convert_local' : 'tui.crs.convert', { from: crsText(src), to: crsText(pc) }));
      const w = shiftWarning(src, pc); if (w) notes.push(w);
    }
    if (!z) {
      plan = src.unit === 'deg' ? 'm' : src.unit;
      z = ask ? await said('heights', plan) : plan;
      if (!ask) notes.push(t('eg.pg.zguess', { word: word(z) }));
    }
  } else {
    if (h.crsNote && h.crsNote !== t('las.crs.none') && h.crsNote !== t('terrain.crs.none')) notes.push(h.crsNote);
    if (ask) plan = await said('file', own === EITHER ? 'ft' : own);
    const k = plain(plan);
    if (pc) notes.push(t('tui.crs.file_none', { crs: crsText(pc) }));
    else if (k === 1) notes.push(t('tui.crs.none_both'));
    if (k !== 1) { fn = (x, y) => [x * k, y * k]; identity = false; notes.push(t('eg.pg.unitconv', { from: word(plan), to: word(foot) })); }
    z ||= plan;
  }
  const zf = src ? factor(z, own) : plain(z);
  if (zf !== 1 && (src || z !== plan)) notes.push(t('tui.done.zconv', { word: word(z), f: zf.toPrecision(8) }));
  return { fn, identity, zf, notes };
}

export async function readSurveyCloud(file, { units, crs, spacing = 0, ask = null, find = false } = {}) {
  if (!catalogLoaded()) { try { await loadCatalog(); } catch { /* a file that names its system by number is refused below */ } }
  const h = await readLasHeader(file);
  if (!h.crs && h.code && !catalogLoaded()) throw new Error(h.crsNote);
  const { fn, identity, zf, notes } = await placeCloud(h, { units, crs, ask });
  let b = { minX: h.min[0], minY: h.min[1], maxX: h.max[0], maxY: h.max[1] };
  if (!identity) b = Object.values(b).every(Number.isFinite) ? boxThrough(b, fn) : null;
  const cell = spacing || Math.max(0.5, (b && Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / 400000)) || 1);
  // cells are counted from 0,0; so far out that thin.js cannot number them (millions of feet, small cells), from the cloud's first point
  // (not from the header's corner: some writers leave the box empty, and one stray point can put it far from the rest)
  const far = (x) => Math.abs(x) / cell >= 2097152;
  // one read: every point goes to th until ground points fill three cells, enough for a surface. From then on they are the survey, and th only
  // tells how many cells have points but no ground point
  let th = null, ground = null;
  await scanPoints(file, h, (x, y, z, c) => {
    if (c === 7 || c === 18) return;
    if (!identity) [x, y] = fn(x, y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;   // outside what the projection can place
    if (!th) {
      const o = { cell, max: 2e6, origin: far(x) || (b && (far(b.minX) || far(b.maxX))) ? [x, y] : [0, 0] };
      th = new Thinner({ ...o, mode: 'lowest' }); ground = new Thinner({ ...o, mode: 'nearest' });
    }
    const own = c === 2 && !find;
    if (own) ground.add(x, y, z * zf, c);
    if (!own || ground.count < 3) th.add(x, y, z * zf, c);
  });
  const n = ground ? ground.count : 0;
  if (n < 3) {
    if (n) notes.push(t('eg.pg.ground.few', { n }));
    return { points: th ? th.points() : [], cell, notes };
  }
  let all = n;
  for (const k of th.map.keys()) if (!ground.map.has(k)) all++;
  notes.push(t('eg.pg.ground.file', { n: num(n), all: num(all) }));
  if (2 * n < all) notes.push(t('eg.pg.ground.part', { find: t('sx.su935.ground.find') }));   // say, control points only: a true ground class, or not?
  const points = ground.points();
  for (const p of points) p.cls = 2;
  return { points, cell, notes };
}

export function surveyGround(points, cell, units) {
  try { return classifyGround(points, { cell }).ground; } catch (e) {
    if (e.code !== 'cells' || !e.fits) throw e;
    throw new Error(t('eg.pg.toobig', { d: fixed(e.fits, 2), unit: units === 'm' ? 'm' : 'ft' }));
  }
}
