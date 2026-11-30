/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sports.js — sports lighting (0.12 EC.6.2, session `lowvolt` round 2). DOM-free. Direct light only (as site.js: no inter-reflection, blocked by the boxes you list).
 *
 * A playing area is a rectangle. The calculation grid is nx × ny cells; the points are the cell centres (the grid layout the usual sports-lighting guides ask
 * for: more points make a finer picture, the person chooses). Per grid point:
 *   horizontal illuminance Eh   on the playing surface (height `height`, 0 = the ground), E = Σ I(γ, C) · cos θ / d²   (photometry.js illuminanceAt)
 *   vertical illuminance Ev     on a vertical plane at `vHeight` (1.5 m: where players and a ball are) turned to FACE a camera: the plane's normal is the horizontal
 *                               direction from the point towards the camera. One set of values per camera position the person gives. Also the four fixed sides
 *                               (facing +x, -x, +y, -y), which need no camera and show how evenly the field is lit from every side.
 * Uniformity, as the sports-lighting guides define it: U1 = Emin / Emax and U2 = Emin / Eavg, for Eh and for each Ev set.
 * Requirements: the numbers the PERSON types (the class tables of the standard for each sport and level were not read: none is typed here); a value of 0 is not checked.
 * Glare: the glare rating of outdoorwork.js over the same grid when asked (a first form: the standard's observer positions are not reproduced).
 *
 *   sportsGrid(pitch, { nx, ny, height }) → { points, nx, ny, dx, dy }
 *   sidePoles(pitch, { perSide, setback, height, aimAcross, sides, photo, lumens? }) → luminaires on poles along the long sides, each aimed across the pitch
 *   cornerPoles(pitch, { setback, height, photo, aimAt }) → four luminaire groups' positions at the corners
 *   runSports({ pitch, luminaires, llf, nx, ny, height, vHeight, cameras, obstacles, requirement, glare }) → result
 * pitch = { x0, y0, x1, y1 } mm.
 */
import { stats, DEFAULT_LLF } from './photometry.js';
import { directAt } from './obstruct.js';
import { glareRating } from './outdoorwork.js';

export const SPORTS_NOTE = 'Direct light only, no inter-reflection. Grid, camera positions and every requirement are yours: no class table of any standard is built in. A design aid, not a certificate.';

export function sportsGrid(pitch, { nx = 10, ny = 6, height = 0 } = {}) {
  const w = pitch.x1 - pitch.x0, l = pitch.y1 - pitch.y0;
  if (!(w > 0 && l > 0)) throw Object.assign(new Error('pitch'), { key: 'err.sports.pitch' });
  nx = Math.max(1, Math.min(200, Math.round(nx))); ny = Math.max(1, Math.min(200, Math.round(ny)));
  const dx = w / nx, dy = l / ny, points = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) points.push([pitch.x0 + dx * (i + 0.5), pitch.y0 + dy * (j + 0.5), height]);
  return { points, nx, ny, dx, dy };
}

const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Luminaires on poles along the two long sides (y0 and y1): perSide of them, evenly along the length, `setback` mm outside the line, aimed across at the fraction aimAcross of the width (0.5 = the centre line). */
export function sidePoles(pitch, { perSide = 3, setback = 3000, height = 15000, aimAcross = 0.5, photo, sides = 'both' } = {}) {
  const out = [], n = Math.max(1, Math.round(perSide)), w = pitch.y1 - pitch.y0;
  const side = (y, inwardSign) => {
    for (let i = 0; i < n; i++) {
      const x = pitch.x0 + (pitch.x1 - pitch.x0) * (i + 0.5) / n, ty = inwardSign > 0 ? pitch.y0 + w * aimAcross : pitch.y1 - w * aimAcross;
      out.push({ photo, p: [x, y, height], aim: unit([0, ty - y, -height]), rot: 0, kind: 'pole' });
    }
  };
  if (sides !== 'top') side(pitch.y0 - setback, +1);
  if (sides !== 'bottom') side(pitch.y1 + setback, -1);
  return out;
}
/** Four tall poles, one at each corner of the pitch (outside it by `setback`), each aimed at the point aimAt = [fx, fy] (fractions of the pitch, default the centre). */
export function cornerPoles(pitch, { setback = 4000, height = 25000, photo, aimAt = [0.5, 0.5] } = {}) {
  const tx = pitch.x0 + (pitch.x1 - pitch.x0) * aimAt[0], ty = pitch.y0 + (pitch.y1 - pitch.y0) * aimAt[1];
  return [[pitch.x0 - setback, pitch.y0 - setback], [pitch.x1 + setback, pitch.y0 - setback], [pitch.x0 - setback, pitch.y1 + setback], [pitch.x1 + setback, pitch.y1 + setback]]
    .map(([x, y]) => ({ photo, p: [x, y, height], aim: unit([tx - x, ty - y, -height]), rot: 0, kind: 'pole' }));
}

const SIDES = { xp: [1, 0, 0], xn: [-1, 0, 0], yp: [0, 1, 0], yn: [0, -1, 0] };
const summary = (values) => { const s = stats(values); return { min: s.min, avg: s.avg, max: s.max, u1: s.minMax, u2: s.minAvg }; };

export function runSports({ pitch, luminaires, llf = DEFAULT_LLF.value, nx = 10, ny = 6, height = 0, vHeight = 1500, cameras = [], obstacles = null, requirement = {}, glare = false, rho = 0.2 }) {
  if (!luminaires || !luminaires.length) throw Object.assign(new Error('no luminaires'), { key: 'err.noluminaires' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
  const g = sportsGrid(pitch, { nx, ny, height }), obs = obstacles && obstacles.length ? obstacles : null;
  const eh = g.points.map((p) => directAt(luminaires, p, [0, 0, 1], obs) * llf), H = summary(eh);
  const vp = g.points.map((p) => [p[0], p[1], vHeight]);
  const cams = (cameras || []).filter((c) => c && Number.isFinite(c.x) && Number.isFinite(c.y)).map((c, k) => {
    const vals = vp.map((p) => { const d = [c.x - p[0], c.y - p[1], 0], l = Math.hypot(d[0], d[1]); if (l < 1) return 0; return directAt(luminaires, p, [d[0] / l, d[1] / l, 0], obs) * llf; });
    return { label: c.label || 'Camera ' + (k + 1), x: c.x, y: c.y, values: vals, ...summary(vals) };
  });
  const sides = {};
  for (const [k, n] of Object.entries(SIDES)) { const vals = vp.map((p) => directAt(luminaires, p, n, obs) * llf); sides[k] = { values: vals, ...summary(vals) }; }
  const lumens = luminaires.reduce((s, L) => s + (L.photo.lumens || 0) * (L.scale ?? 1), 0), watts = luminaires.reduce((s, L) => s + (L.photo.watts || 0) * (L.scale ?? 1), 0);
  const area = (pitch.x1 - pitch.x0) * (pitch.y1 - pitch.y0) / 1e6;
  const res = { pitch, grid: { points: g.points, values: eh, nx: g.nx, ny: g.ny, dx: g.dx, dy: g.dy }, eh: H, cameras: cams, sides, vHeight, llf, count: luminaires.length, lumens, watts, areaM2: area, wattsPerM2: area > 0 ? watts / area : 0, glare: null, checks: [], notes: ['note.sports', 'note.llf'], luminaires };
  if (glare) { const gr = glareRating({ luminaires, points: g.points.map((p) => [p[0], p[1], 0]), ehav: H.avg, rho, llf, obstacles: obs }); res.glare = gr; }
  const push = (key, op, req, found, ok, extra = {}) => res.checks.push({ key, op, req, found, ok, ...extra });
  const R = requirement || {};
  if (R.em > 0) push('sp.em', '>=', R.em, H.avg, H.avg >= R.em - 1e-9);
  if (R.u1 > 0) push('sp.u1', '>=', R.u1, H.u1, H.u1 >= R.u1 - 1e-9);
  if (R.u2 > 0) push('sp.u2', '>=', R.u2, H.u2, H.u2 >= R.u2 - 1e-9);
  for (const c of cams) {
    if (R.evCam > 0) push('sp.evcam', '>=', R.evCam, c.avg, c.avg >= R.evCam - 1e-9, { camera: c.label });
    if (R.uv1 > 0) push('sp.uv1', '>=', R.uv1, c.u1, c.u1 >= R.uv1 - 1e-9, { camera: c.label });
    if (R.uv2 > 0) push('sp.uv2', '>=', R.uv2, c.u2, c.u2 >= R.uv2 - 1e-9, { camera: c.label });
  }
  if (R.grMax > 0 && res.glare && res.glare.gr !== null) push('sp.gr', '<=', R.grMax, res.glare.gr, res.glare.gr <= R.grMax + 1e-9);
  return res;
}

/** A pitch from a text "x0, y0, x1, y1" (mm) → { x0, y0, x1, y1 } | null; cameras from lines "x, y[, label]". */
export function parsePitch(text) { const p = String(text || '').split(/[\s,;]+/).filter(Boolean).map(Number); return p.length >= 4 && p.slice(0, 4).every(Number.isFinite) && p[2] > p[0] && p[3] > p[1] ? { x0: p[0], y0: p[1], x1: p[2], y1: p[3] } : null; }
export function parseCameras(text) {
  const out = [];
  for (const raw of String(text || '').split(/\n/)) { const line = raw.replace(/#.*$/, '').trim(); if (!line) continue; const m = line.split(/[,;\t]/).map((s) => s.trim()); const x = Number(m[0]), y = Number(m[1]); if (Number.isFinite(x) && Number.isFinite(y) && m[0] !== '' && m[1] !== '') out.push({ x, y, label: m[2] || '' }); }
  return out.slice(0, 8);
}
