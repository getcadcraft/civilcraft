/* SPDX-License-Identifier: Apache-2.0 */
/**
 * out-12da.js: the design written as a 12da text archive (MW.1324). No DOM (bin/test-civilcraft-12da.mjs writes and
 * reads it back).
 *
 *   write12da({ units: 'ft'|'m', name, surfaces, alignments, breaklines, points }) → { text, counts }
 *     surfaces   [{ name, color, pts: [{x,y,z}], faces: [[i,j,k]] }]       one `tin` each, in one model
 *     alignments [{ name, color, chainage, pts: [{x,y,z|null}] }]          `string 3d`, chainage = the start's
 *     breaklines [{ name, color, closed, pts: [{x,y,z|null}] }]            `string 3d`
 *     points     [{ name, color, pts: [{x,y,z|null,t}] }]                   `string 4d`, t = the point's name
 *     model names come from `models` { surfaces, alignments, breaklines, points }
 *   The file is in metres: a project in feet (US survey feet here) is converted, chainages too. Coordinates are
 *   otherwise written as they are (no reprojection, no shift). Numbers always have a point as the decimal mark.
 *   counts: { tins, triangles, alignments, breaklines, points }
 */

import { featureBreaklines } from './featureline.js';
import { isDesign } from './design-points.js';

export const FT_TO_M = 1200 / 3937;
/** The colour words a 12da file takes, with the screen colour each is nearest to. */
const COLORS = [['red', 255, 0, 0], ['green', 0, 255, 0], ['blue', 0, 0, 255], ['yellow', 255, 255, 0], ['cyan', 0, 255, 255], ['magenta', 255, 0, 255],
  ['white', 255, 255, 255], ['black', 0, 0, 0], ['grey', 128, 128, 128], ['orange', 255, 165, 0], ['brown', 150, 90, 40], ['purple', 128, 0, 128]];
export function colorName(c, fallback = 'white') {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c ?? '').trim());
  if (!m) return COLORS.some((x) => x[0] === c) ? c : fallback;
  const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
  let best = fallback, d = Infinity;
  for (const [n, R, G, B] of COLORS) { const e = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (e < d) { d = e; best = n; } }
  return best;
}
/** A name in quotes: a quote or a line break inside would end it early. */
const q = (s) => '"' + String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/"/g, "'").replace(/\\/g, '/') + '"';

export function write12da({ units = 'm', name = '', surfaces = [], alignments = [], breaklines = [], points = [], models = {} } = {}) {
  const k = units === 'ft' ? FT_TO_M : 1;
  const n = (v) => (Number.isFinite(v) ? (v * k).toFixed(4) : 'null');
  const xyz = (p) => n(p.x) + ' ' + n(p.y) + ' ' + n(p.z === null || p.z === undefined ? NaN : p.z);
  const ok = (p) => Number.isFinite(p.x) && Number.isFinite(p.y);
  const L = ['// 12da archive written by CivilCraft. Units: metres.', ''];
  if (name) L.push('// ' + String(name).replace(/[\r\n]+/g, ' '), '');
  const counts = { tins: 0, triangles: 0, alignments: 0, breaklines: 0, points: 0 };
  const model = (m) => L.push('model ' + q(m), '');

  const tins = surfaces.filter((s) => s.faces.length);
  if (tins.length) model(models.surfaces || 'Surfaces');
  for (const s of tins) {
    L.push('tin {', '  name ' + q(s.name), '  colour ' + colorName(s.color), '  points {');
    for (const p of s.pts) L.push('    ' + xyz(p));
    L.push('  }', '  triangles {');
    for (const f of s.faces) L.push('    ' + (f[0] + 1) + ' ' + (f[1] + 1) + ' ' + (f[2] + 1));
    L.push('  }', '}', '');
    counts.tins++; counts.triangles += s.faces.length;
  }

  const strings = (list, m, kind, fallback) => {
    const good = list.map((s) => ({ ...s, pts: s.pts.filter(ok) })).filter((s) => s.pts.length >= (kind === 'points' ? 1 : 2));
    if (!good.length) return;
    model(m);
    for (const s of good) {
      const type = kind === 'points' ? '4d' : '3d';
      L.push('string ' + type + ' {', '  name ' + q(s.name), '  chainage ' + n(s.chainage || 0), '  colour ' + colorName(s.color, fallback),
        '  breakline ' + (kind === 'points' ? 'point' : 'line'));
      if (s.closed) L.push('  closed true');   // i18n-ignore: file content, or the fallback when no word is passed in
      L.push('  data {');
      for (const p of s.pts) L.push('    ' + xyz(p) + (kind === 'points' ? ' ' + q(p.t) : ''));
      L.push('  }', '}', '');
      counts[kind] += kind === 'points' ? s.pts.length : 1;
    }
  };
  strings(alignments, models.alignments || 'Alignments', 'alignments', 'yellow');
  strings(breaklines, models.breaklines || 'Breaklines', 'breaklines', 'green');
  strings(points, models.points || 'Points', 'points', 'white');
  return { text: L.join('\r\n') + '\r\n', counts };
}

/** What a machine control file holds, taken from a project: `what` = { surfaces, alignments, breaklines, points } (ticks),
 *  `eg` / `graded` = the project's two surfaces, `names` = the words for the unnamed things. Coordinates in project units. */
export function collectMachine(p, what, { eg = p.eg().surface, graded = p.graded().surface, names = {} } = {}) {
  const s = p.state, out = { units: s.units, name: s.name, surfaces: [], alignments: [], breaklines: [], points: [] };
  if (what.surfaces) {
    if (graded && graded !== eg) out.surfaces.push({ name: names.proposed || 'Design', color: 'green', ...graded.toFaces() });
    if (eg) out.surfaces.push({ name: s.surface.name || names.eg || 'Existing ground', color: 'brown', ...eg.toFaces() });   // i18n-ignore: file content, or the fallback when no word is passed in
    for (const x of p.extraForExport?.() || []) out.surfaces.push({ name: x.name, color: 'cyan', ...x.surface.toFaces() });
  }
  if (what.alignments) {
    for (const a of s.alignments) {
      const al = p.alignment(a);
      if (!al?.ok) continue;
      const prof = a.pvis?.length >= 2 ? p.designProfile(a) : null;
      // the level: the design profile, else the existing ground under the line
      const level = prof?.ok ? (sta) => prof.elevationAt(sta) : (sta, q) => eg?.elevationAt(q.x, q.y, 1e-6) ?? null;
      // close enough together that the straight piece between two stations is within a millimetre of the curve and the level
      let step = s.units === 'ft' ? 1.5 : 0.5;
      step = Math.max(step, al.length / 100000);
      const stas = new Set([al.start, al.end]);
      for (const k of al.keyStations()) stas.add(k.sta);
      for (let i = Math.floor(al.start / step) + 1; i * step < al.end; i++) stas.add(i * step);
      if (prof?.ok) { for (const v of prof.pvis) stas.add(v.sta); for (const c of prof.curves) { stas.add(c.bvc); stas.add(c.evc); } }
      const pts = [];
      let last = -Infinity;
      for (const sta of [...stas].filter((x) => x >= al.start - 1e-9 && x <= al.end + 1e-9).sort((x, y) => x - y)) {
        if (sta - last < 1e-6) continue;
        last = sta;
        const q = al.pointAt(sta), z = level(sta, q);
        pts.push({ x: q.x, y: q.y, z: Number.isFinite(z) ? z : null });
      }
      out.alignments.push({ name: a.name, color: 'red', chainage: al.start, pts });
    }
  }
  if (what.breaklines) {
    const add = (name, color, list) => {
      let pts = list, closed = false;
      const a = pts[0], b = pts[pts.length - 1];
      if (pts.length > 3 && a.x === b.x && a.y === b.y && a.z === b.z) { pts = pts.slice(0, -1); closed = true; }
      out.breaklines.push({ name: name || (names.breakline || 'Breakline') + ' ' + (out.breaklines.length + 1), color, closed, pts });
    };
    for (const b of p.egBreaklines()) if (!b.feature && b.pts.length >= 2) add(b.name || b.code, 'orange', b.pts);
    for (const f of s.features || []) {
      if (f.construction || f.pts.length < 2) continue;
      for (const b of featureBreaklines([f], f.use, s.units)) add(f.name, 'green', b.pts);
    }
  }
  if (what.points) {
    const survey = [], design = [];
    for (const q of p.points) (isDesign(q) ? design : survey).push({ x: q.x, y: q.y, z: q.z, t: String(q.n) + (q.d ? ' ' + q.d : '') });
    if (survey.length) out.points.push({ name: names.survey || 'Survey points', color: 'white', pts: survey });   // i18n-ignore: file content, or the fallback when no word is passed in
    if (design.length) out.points.push({ name: names.design || 'Design points', color: 'magenta', pts: design });   // i18n-ignore: file content, or the fallback when no word is passed in
  }
  return out;
}

/** The same choice as DXF entities (3D faces, 3D polylines, points), in project units. */
export function machineDxfEntities(data) {
  const E = [];
  for (const s of data.surfaces) for (const f of s.faces) E.push({ type: 'face3d', layer: 'C-TOPO-TINN', pts: f.map((i) => s.pts[i]) });
  const lines = (list, layer) => {
    for (const s of list) {
      const pts = s.pts.filter((q) => Number.isFinite(q.z));
      if (pts.length >= 2) E.push({ type: 'poly3d', layer, pts, closed: !!s.closed });
    }
  };
  lines(data.alignments, 'C-ROAD-CNTR');
  lines(data.breaklines, 'C-TOPO-BRKL');
  for (const s of data.points) for (const q of s.pts) E.push({ type: 'point', layer: 'V-NODE', x: q.x, y: q.y, z: Number.isFinite(q.z) ? q.z : 0 });
  return E;
}
