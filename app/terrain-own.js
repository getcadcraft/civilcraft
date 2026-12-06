/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-own.js — a terrain on its own (0.12 CV.10, a contractor's proposed surface without any existing ground). No DOM; the Node
 * test drives it (bin/test-civilcraft-cv.mjs). Everything reads the terrain's own surface (project.terrainBuilt), never the merged
 * proposed surface, so it works with no existing ground at all.
 *
 *   terrainContourItems(project, tn, mmPerUnit) → plan items: the terrain's contours (and labels) by planScene's own contour code,
 *       at the display interval and smoothing
 *   terrainLandXml(project, tn, { date }) → TextChunks: a LandXML of this terrain alone (one Surface, its breaklines and boundary,
 *       no points, alignments or other surfaces); .string() / .blob(type) / .output(type)
 *   terrainVolume(project, from, to, { cells }) → { ok, why, cut, fill, net, area, cell } the cut and fill going from terrain `from`
 *       to terrain `to` over the plan area both cover (grid method: each cell stands for its own area; fill where `to` is higher)
 */

import { planScene } from './scene.js';
import { writeLandXmlChunks } from './landxml.js';
import { writeDxf } from './dxf.js';
import { flatten } from './featureline.js';
import { pointInPoly } from './tin.js';

export function terrainContourItems(project, tn, mm) {
  const B = project.terrainBuilt(tn);
  if (!B.surface) return [];
  const d = project.state.display;
  return planScene({
    units: project.state.units, surface: B.surface,
    contours: { interval: Number(d.interval) || 1, major: Number(d.major) || 5, list: project.terrainContours(tn) },
  }, { mmPerUnit: mm, show: { triangles: false, outline: false, contours: true, labels: d.labels !== false, breaklines: false, points: false, pointLabels: false, slopes: false, alignments: false, pads: false } }).items;
}

export function terrainLandXml(project, tn, { date = new Date(), name = null } = {}) {
  const s = project.state, B = project.terrainBuilt(tn);
  if (!B.surface) return null;
  const byId = new Map((s.features || []).map((f) => [f.id, f]));
  const breaklines = B.data.breaklines.map((b) => { const f = byId.get(b.feature); return { name: b.name, pts: f ? flatten(f).map((q) => ({ x: q.x, y: q.y, z: q.z })) : b.pts }; });   // the lines as drawn, not the hidden vertices
  const single = (tn.objects || []).length > 0 && (B.parts || []).length === 1 && !tn.features.length;   // 0.13 FX.778: one object = its daylight line is the boundary
  const surface = { name: tn.name, desc: 'Terrain ' + tn.name, surface: B.surface, breaklines, boundary: (tn.boundary || single) && B.outer ? B.outer.map((p) => ({ x: p.x, y: p.y })) : null };   // i18n-ignore: file content
  return writeLandXmlChunks({ name: name || (s.name ? s.name + ' - ' + tn.name : tn.name), units: s.units, points: [], surfaces: [surface], alignments: [], features: [], crs: s.crs, date });
}

export function terrainVolume(project, from, to, { cells = 200000 } = {}) {
  const A = project.terrainBuilt(from), B = project.terrainBuilt(to);
  if (!A.surface || !B.surface) return { ok: false, why: 'empty' };
  const poly = A.outer;
  if (!poly || poly.length < 3) return { ok: false, why: 'empty' };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const cell = Math.sqrt(((x1 - x0) * (y1 - y0)) / cells);
  if (!(cell > 0)) return { ok: false, why: 'empty' };
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell)), cx = (x1 - x0) / nx, cy = (y1 - y0) / ny, a = cx * cy;   // cells tile the box exactly
  const inB = (x, y) => (B.outer ? pointInPoly(x, y, B.outer) : true) && !(B.holes || []).some((h) => pointInPoly(x, y, h));
  const inA = (x, y) => pointInPoly(x, y, poly) && !(A.holes || []).some((h) => pointInPoly(x, y, h));
  let cut = 0, fill = 0, n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * cx, y = y0 + (j + 0.5) * cy;
    if (!inA(x, y) || !inB(x, y)) continue;
    const za = A.surface.elevationAt(x, y), zb = B.surface.elevationAt(x, y);
    if (!Number.isFinite(za) || !Number.isFinite(zb)) continue;
    n++;
    const dz = zb - za;
    if (dz > 0) fill += dz * a; else cut -= dz * a;
  }
  if (!n) return { ok: false, why: 'nooverlap' };
  return { ok: true, cut, fill, net: fill - cut, area: n * a, cell: Math.max(cx, cy) };
}

/** 0.13 FX.778: a terrain as a DXF of 3D faces (one 3DFACE per triangle on the layer of its name) with its breaklines as 3D polylines. { text, report } or null. */
export function terrainDxf(project, tn) {
  const B = project.terrainBuilt(tn);
  if (!B.surface) return null;
  const { pts, faces } = B.surface.toFaces();
  const layer = 'TERRAIN-' + tn.name, lines = 'TERRAIN-' + tn.name + '-LINES';
  const entities = faces.map((f) => ({ type: 'face3d', layer, pts: [pts[f[0]], pts[f[1]], pts[f[2]]] }));
  for (const b of B.data.breaklines) if (b.pts.length >= 2) entities.push({ type: 'poly3d', layer: lines, pts: b.pts, closed: false });
  return writeDxf({ units: project.state.units, layers: [{ name: layer, color: 'green' }, { name: lines, color: 'yellow' }], entities });
}
