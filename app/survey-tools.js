/* SPDX-License-Identifier: Apache-2.0 */
/**
 * survey-tools.js — the surveyor's three tools (0.15 s-2732): bearing / azimuth labels on lines, the inverse between two points, and the best
 * fit of points to a line or a circular curve. No DOM: tools/civilcraft-test/test-survey-tools-s2732.mjs drives it. The panels and clicks are
 * survey-tools-ui.js (inverse, best fit) and measure-tools-ui.js (the label command).
 *
 * Directions are radians the maths way (0 = east, counter-clockwise), as parcels.js and units.js read them; an azimuth is degrees clockwise from
 * north (az = 90° - direction). The bearing text is units.js `bearing()` (the one function behind "N 45°30'15" E"); this file only adds the azimuth,
 * the angle formats the project's angle unit asks for, and the geometry.
 *
 *   azimuthOf(dir) → degrees [0, 360)
 *   directionText(dir, { mode: 'bearing' | 'azimuth', fmt: 'dms' | 'deg' | 'gon' | 'rad', dec }) → "N 45°30'15\" E" | "Az 135°00'00\"" | …
 *   angleFormat(unitId) → 'dms' | 'deg' | 'gon' | 'rad'    (the starred angle unit in General › Units; anything else reads as dms)
 *   inverse(a, b) → { h, dE, dN, dz | null, slope | null, grade | null (%), ratio | null, dir, az, a, b } | null
 *   inverseLines(r, opts) → [text, …]   the rows the panel shows and Copy writes
 *   lineLabelText(a, b, { mode, dist, fmt, dec, units }) → "N 45°30'15\" E  125.50'"
 *   linePlacement(a, b, off) → { x, y, rot }   the label's middle, off the line to its left, reading left to right
 *   fitLine(pts) → { ok, c, dir, a, b, length, residuals, max, rms, worst, … } | { ok: false, why }   total least squares (orthogonal distances)
 *   fitCircle(pts) → { ok, c, r, a, b, mid, turn, delta, L, residuals, max, rms, worst, … } | { ok: false, why }   algebraic start, then Gauss-Newton on
 *                    the orthogonal distances; the arc is the shortest one that holds every point, read from the first point toward the last
 *   arcAlignment(f) → [{ x, y, r }]   the PIs of an alignment along a fitted arc (PC, PI with the radius, PT)
 */
import { t } from './i18n.js';
import { bearing, dms, fixed } from './units.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const finPt = (p) => !!p && fin(p.x) && fin(p.y);
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
export const MAX_FIT_POINTS = 20000;

export function azimuthOf(dir) {
  let az = (90 - (dir * 180) / Math.PI) % 360;
  if (az < 0) az += 360;
  return az >= 360 - 1e-12 ? 0 : az;
}

export function angleFormat(unitId) { return ['deg', 'gon', 'rad'].includes(unitId) ? unitId : 'dms'; }

/** Degrees, minutes, seconds of an azimuth rounded to the second, so 359°59'59.7" reads 0°00'00" and never 360°00'00". */
function dmsAz(az) {
  const s = Math.round(az * 3600) % 1296000;
  return dms(s / 3600);
}

export function directionText(dir, { mode = 'bearing', fmt = 'dms', dec = 2 } = {}) {
  if (!fin(dir)) return '';
  const az = azimuthOf(dir), d = Math.max(0, Math.min(6, Math.round(dec)));
  if (mode === 'azimuth') {
    const w = t('sy.az');
    if (fmt === 'deg') return w + ' ' + fixed(az, d) + '°';
    if (fmt === 'gon') return w + ' ' + fixed((az * 400) / 360, d) + ' gon';
    if (fmt === 'rad') return w + ' ' + fixed(az * DEG, Math.max(d, 4)) + ' rad';
    return w + ' ' + dmsAz(az);
  }
  if (fmt === 'dms') return bearing(dir);
  let q, ang;
  if (az <= 90) { q = ['N', 'E']; ang = az; } else if (az <= 180) { q = ['S', 'E']; ang = 180 - az; } else if (az <= 270) { q = ['S', 'W']; ang = az - 180; } else { q = ['N', 'W']; ang = 360 - az; }
  if (fmt === 'gon') return q[0] + ' ' + fixed((ang * 400) / 360, d) + ' gon ' + q[1];
  if (fmt === 'rad') return q[0] + ' ' + fixed(ang * DEG, Math.max(d, 4)) + ' rad ' + q[1];
  return q[0] + ' ' + fixed(ang, d) + '° ' + q[1];
}

// ------------------------------------------------------------------ inverse
export function inverse(a, b) {
  if (!finPt(a) || !finPt(b)) return null;
  const dE = b.x - a.x, dN = b.y - a.y, h = Math.hypot(dE, dN);
  const dz = fin(a.z) && fin(b.z) ? b.z - a.z : null;
  const dir = Math.atan2(dN, dE);
  return {
    a: { x: a.x, y: a.y, z: fin(a.z) ? a.z : null, ...(a.n ? { n: a.n } : {}) }, b: { x: b.x, y: b.y, z: fin(b.z) ? b.z : null, ...(b.n ? { n: b.n } : {}) },
    h, dE, dN, dz, dir, az: azimuthOf(dir),
    slope: dz === null ? null : Math.hypot(h, dz),
    grade: dz === null || h < 1e-12 ? null : (dz / h) * 100,
    ratio: dz === null || h < 1e-12 ? null : Math.abs(dz) < 1e-12 ? Infinity : h / Math.abs(dz),
  };
}

export function inverseLines(r, { fmt = 'dms', dec = 2, units = 'ft' } = {}) {
  if (!r) return [];
  const U = units === 'm' ? 'm' : 'ft', none = t('sy.none'), f = (v) => fixed(v, dec);
  const rows = [
    [t('sy.r.bearing'), directionText(r.dir, { mode: 'bearing', fmt, dec })],
    [t('sy.r.azimuth'), directionText(r.dir, { mode: 'azimuth', fmt, dec })],
    [t('sy.r.h'), f(r.h) + ' ' + U],
    [t('sy.r.slope'), r.slope === null ? none : f(r.slope) + ' ' + U],
    [t('sy.r.dz'), r.dz === null ? none : f(r.dz) + ' ' + U],
    [t('sy.r.grade'), r.grade === null ? none : (r.grade > 0 ? '+' : '') + f(r.grade) + '%'],
    [t('sy.r.dn'), f(r.dN) + ' ' + U],
    [t('sy.r.de'), f(r.dE) + ' ' + U],
  ];
  return rows.map(([k, v]) => k + '\t' + v);
}

// ------------------------------------------------------------------ line labels
/** The text of a line label: "N 45°30'15" E  125.50'" (distance only when asked). */
export function lineLabelText(a, b, { mode = 'bearing', dist = true, fmt = 'dms', dec = 2, units = 'ft' } = {}) {
  if (!finPt(a) || !finPt(b)) return '';
  const dir = Math.atan2(b.y - a.y, b.x - a.x), h = Math.hypot(b.x - a.x, b.y - a.y);
  const txt = directionText(dir, { mode, fmt, dec: fmt === 'dms' ? 0 : dec });
  return dist ? txt + '  ' + fixed(h, dec) + (units === 'm' ? ' m' : "'") : txt;
}

/** Where the label of a line sits: the middle of the line moved `off` to the left of its direction, turned to read from the left (or from below). */
export function linePlacement(a, b, off = 0) {
  const dir = Math.atan2(b.y - a.y, b.x - a.x);
  let rot = dir;
  if (Math.cos(rot) < -1e-9 || (Math.abs(Math.cos(rot)) <= 1e-9 && Math.sin(rot) < 0)) rot += Math.PI;
  const n = rot + Math.PI / 2;   // above the text, never below
  return { x: (a.x + b.x) / 2 + Math.cos(n) * off, y: (a.y + b.y) / 2 + Math.sin(n) * off, rot };
}

// ------------------------------------------------------------------ best fit
const cleanPts = (pts) => (Array.isArray(pts) ? pts : []).map((p, i) => ({ ...p, i })).filter(finPt);

function stats(res) {
  let max = 0, worst = -1, ss = 0;
  res.forEach((r, k) => { const m = Math.abs(r.off); ss += m * m; if (m > max || worst < 0) { max = m; worst = k; } });
  return { max, rms: res.length ? Math.sqrt(ss / res.length) : 0, worst };
}

/** z as a straight line of a distance along (least squares), or null when fewer than two points carry an elevation or all lie at one place. */
function zFit(rows) {
  const R = rows.filter((r) => fin(r.z));
  if (R.length < 2) return null;
  const n = R.length, ms = R.reduce((m, r) => m + r.s, 0) / n, mz = R.reduce((m, r) => m + r.z, 0) / n;
  let sxx = 0, sxz = 0;
  for (const r of R) { sxx += (r.s - ms) ** 2; sxz += (r.s - ms) * (r.z - mz); }
  if (sxx < 1e-18) return null;
  const k = sxz / sxx;
  return (s) => mz + k * (s - ms);
}

/**
 * The line that fits the points best: total least squares, so the distances measured square to the line (not up and down) are what is
 * minimized. It runs through the centroid along the principal axis of the points. Direction: from the first point toward the last.
 * residuals[k] = { i (the index in the list given), off (signed: left of the direction +), s (distance along from the line's start) }.
 */
export function fitLine(points) {
  const P = cleanPts(points);
  if (P.length < 2) return { ok: false, why: 'few' };
  if (P.length > MAX_FIT_POINTS) return { ok: false, why: 'many' };
  const n = P.length, cx = P.reduce((m, p) => m + p.x, 0) / n, cy = P.reduce((m, p) => m + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of P) { const dx = p.x - cx, dy = p.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  if (sxx + syy < 1e-18) return { ok: false, why: 'same' };
  let dir = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ux = Math.cos(dir), uy = Math.sin(dir);
  const first = P[0], last = P[n - 1];
  if ((last.x - first.x) * ux + (last.y - first.y) * uy < 0) { dir += Math.PI; ux = -ux; uy = -uy; }
  while (dir > Math.PI) dir -= TAU;
  const rows = P.map((p) => ({ i: p.i, s: (p.x - cx) * ux + (p.y - cy) * uy, off: -(p.x - cx) * uy + (p.y - cy) * ux, z: p.z }));
  const s0 = Math.min(...rows.map((r) => r.s)), s1 = Math.max(...rows.map((r) => r.s));
  const at = (s) => ({ x: cx + ux * s, y: cy + uy * s });
  const zf = zFit(rows);
  const a = { ...at(s0), ...(zf ? { z: zf(s0) } : {}) }, b = { ...at(s1), ...(zf ? { z: zf(s1) } : {}) };
  const residuals = rows.map((r) => ({ i: r.i, off: r.off, s: r.s - s0 }));
  return { ok: true, n, c: { x: cx, y: cy }, dir, a, b, length: s1 - s0, residuals, ...stats(residuals), straight: (s1 - s0) < 1e-12 };
}

const wrapTo = (a, lo) => { while (a < lo) a += TAU; while (a >= lo + TAU) a -= TAU; return a; };

/**
 * The circle that fits the points best, as the arc through them. Algebraic fit (Kasa) of the points centred on their mean for a start, then
 * Gauss-Newton on the orthogonal distances (Gauss-Newton, at most 50 steps, stops under 1e-12 of the size). Fewer than three points, or points
 * that run straight (the circle's radius over 1e7 times their extent), fit no curve.
 * residuals[k] = { i, off (the distance from the circle: outside +, inside −), ang }; turn = +1 counter-clockwise (left), -1 clockwise (right) from
 * the arc's start to its end, which are the ends of the shortest arc holding every point, the start nearer the first point.
 */
export function fitCircle(points) {
  const P = cleanPts(points);
  if (P.length < 3) return { ok: false, why: 'few' };
  if (P.length > MAX_FIT_POINTS) return { ok: false, why: 'many' };
  const n = P.length, mx = P.reduce((m, p) => m + p.x, 0) / n, my = P.reduce((m, p) => m + p.y, 0) / n;
  const U = P.map((p) => ({ x: p.x - mx, y: p.y - my }));
  const ext = Math.max(...U.map((p) => Math.hypot(p.x, p.y)));
  if (ext < 1e-12) return { ok: false, why: 'same' };
  // Kasa: minimize sum (x² + y² + D x + E y + F)²
  let Sx = 0, Sy = 0, Sxx = 0, Syy = 0, Sxy = 0, Sxz = 0, Syz = 0, Sz = 0;
  for (const p of U) { const z = p.x * p.x + p.y * p.y; Sx += p.x; Sy += p.y; Sxx += p.x * p.x; Syy += p.y * p.y; Sxy += p.x * p.y; Sxz += p.x * z; Syz += p.y * z; Sz += z; }
  const M = [[Sxx, Sxy, Sx], [Sxy, Syy, Sy], [Sx, Sy, n]], rhs = [-Sxz, -Syz, -Sz];
  const sol = solve3(M, rhs);
  if (!sol) return { ok: false, why: 'straight' };
  let cx = -sol[0] / 2, cy = -sol[1] / 2, r = Math.sqrt(Math.max(0, cx * cx + cy * cy - sol[2]));
  if (!fin(r) || r <= 0) return { ok: false, why: 'straight' };
  for (let it = 0; it < 50; it++) {
    // residual d_i = |p_i - c| - r; Jacobian row = (-(x - cx)/ρ, -(y - cy)/ρ, -1)
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
    for (const p of U) {
      const dx = p.x - cx, dy = p.y - cy, rho = Math.hypot(dx, dy) || 1e-12, d = rho - r, J = [-dx / rho, -dy / rho, -1];
      for (let a = 0; a < 3; a++) { g[a] += J[a] * d; for (let b = 0; b < 3; b++) A[a][b] += J[a] * J[b]; }
    }
    const step = solve3(A, [-g[0], -g[1], -g[2]]);
    if (!step) break;
    cx += step[0]; cy += step[1]; r += step[2];
    if (Math.hypot(step[0], step[1], step[2]) < 1e-12 * Math.max(1, r)) break;
  }
  if (!(r > 0) || !fin(r) || r > 1e7 * ext) return { ok: false, why: 'straight' };
  const ang = U.map((p) => Math.atan2(p.y - cy, p.x - cx));
  const order = ang.map((a, k) => k).sort((p, q) => ang[p] - ang[q]);
  // the largest gap between neighbouring angles is the part of the circle the arc leaves out
  let gap = -1, gi = 0;
  for (let k = 0; k < n; k++) {
    const a0 = ang[order[k]], a1 = k + 1 < n ? ang[order[k + 1]] : ang[order[0]] + TAU, g = a1 - a0;
    if (g > gap) { gap = g; gi = k; }
  }
  let aStart = ang[order[(gi + 1) % n]];   // the arc runs counter-clockwise from here
  let sweep = TAU - gap;
  if (sweep >= TAU - 1e-9) return { ok: false, why: 'straight' };
  // read it from the first point toward the last: if the last point is nearer the start of the counter-clockwise arc than the first, run it the other way
  const from = (a) => wrapTo(a - aStart, -1e-9);
  const firstPos = from(ang[0]), lastPos = from(ang[n - 1]);
  let turn = 1;
  if (lastPos < firstPos) { aStart += sweep; turn = -1; }
  const aEnd = aStart + turn * sweep;
  const pt = (a) => ({ x: mx + cx + r * Math.cos(a), y: my + cy + r * Math.sin(a) });
  const rows = P.map((p, k) => ({ i: p.i, off: Math.hypot(U[k].x - cx, U[k].y - cy) - r, ang: ang[k], z: p.z, s: turn * wrapTo(turn * (ang[k] - aStart), -1e-9) * r }));
  const zf = zFit(rows);
  const sMax = sweep * r, a = { ...pt(aStart), ...(zf ? { z: zf(0) } : {}) }, b = { ...pt(aEnd), ...(zf ? { z: zf(sMax) } : {}) };
  const mid = pt(aStart + (turn * sweep) / 2);
  const residuals = rows.map((q) => ({ i: q.i, off: q.off, ang: q.ang }));
  return {
    ok: true, n, c: { x: mx + cx, y: my + cy }, r, a, b, mid, turn, delta: sweep, deltaDeg: sweep / DEG, L: sweep * r, a0: aStart, a1: aEnd,
    chord: 2 * r * Math.sin(sweep / 2), tangent: sweep < Math.PI ? r * Math.tan(sweep / 2) : null,
    dirIn: aStart + turn * (Math.PI / 2), dirOut: aEnd + turn * (Math.PI / 2),
    residuals, ...stats(residuals),
  };
}

function solve3(A, b) {
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14 * Math.max(1, Math.abs(m[0][0]), Math.abs(m[1][1]), Math.abs(m[2][2]))) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = c + 1; r < 3; r++) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]; }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) { let s = m[r][3]; for (let k = r + 1; k < 3; k++) s -= m[r][k] * x[k]; x[r] = s / m[r][r]; }
  return x.every(fin) ? x : null;
}

/** The PIs of an alignment along a fitted arc: the start (PC), the point where the tangents cross (with the radius), the end (PT). Under 180°. */
export function arcAlignment(f) {
  if (!f?.ok || !f.r || !(f.delta < Math.PI - 1e-9) || !(f.delta > 1e-9)) return null;
  const am = f.a0 + (f.turn * f.delta) / 2, d = f.r / Math.cos(f.delta / 2);
  return [{ x: f.a.x, y: f.a.y, r: 0 }, { x: f.c.x + d * Math.cos(am), y: f.c.y + d * Math.sin(am), r: f.r }, { x: f.b.x, y: f.b.y, r: 0 }];
}

// ------------------------------------------------------------------ curve labels (s-2732 follow-up) and the fields of a label
/** The fields a label can show, in the order the editor lists them. A label keeps the ones the person ticked, in the order they put them, one to a line. */
export const LINE_FIELDS = ['dir', 'dist'];
export const CURVE_FIELDS = ['radius', 'length', 'delta', 'tangent', 'chordDir', 'chord', 'direction', 'external', 'mid'];
/** One-click sets: a surveyor's usual calls. */
export const PRESETS = {
  curve: { common: ['radius', 'length', 'delta'], chord: ['chordDir', 'chord', 'radius'], all: CURVE_FIELDS.slice() },
  line: { bd: ['dir', 'dist'], b: ['dir'] },
};
export const DEFAULT_CURVE_FIELDS = PRESETS.curve.common;
export const cleanFields = (v, kind) => {
  const ok = kind === 'curve' ? CURVE_FIELDS : LINE_FIELDS;
  return Array.isArray(v) ? v.filter((f, i, a) => ok.includes(f) && a.indexOf(f) === i) : null;
};

/** An angle (degrees) in the angle unit's format: 79°58'32", 79.976°, 88.862 gon, 1.3958 rad. */
export function angleText(deg, fmt = 'dms', dec = 2) {
  if (!fin(deg)) return '';
  const d = Math.max(0, Math.min(6, Math.round(dec)));
  if (fmt === 'deg') return fixed(deg, d) + '°';
  if (fmt === 'gon') return fixed((deg * 400) / 360, d) + ' gon';
  if (fmt === 'rad') return fixed(deg * DEG, Math.max(d, 4)) + ' rad';
  return dms(deg);
}

/**
 * The facts of a circular curve from its two ends, center, radius, the way it turns (+1 left, -1 right) and its central angle (radians):
 * R, L = R·Δ, T = R·tan(Δ/2), chord = 2R·sin(Δ/2), E = R(sec(Δ/2) − 1), M = R(1 − cos(Δ/2)), the chord's direction (a to b) and its middle.
 * T and E are null from 180° up (the tangents never meet ahead); everything else holds up to a full turn less a hair.
 */
export function curveFacts({ a, b, c, r, turn = 1, delta }) {
  if (!finPt(a) || !finPt(b) || !finPt(c) || !fin(r) || !(r > 0) || !fin(delta) || !(delta > 0)) return null;
  const half = delta / 2, a0 = Math.atan2(a.y - c.y, a.x - c.x), am = a0 + (turn >= 0 ? 1 : -1) * half;
  return {
    R: r, delta, deltaDeg: delta / DEG, L: r * delta, turn: turn >= 0 ? 1 : -1,
    T: delta < Math.PI - 1e-9 ? r * Math.tan(half) : null,
    E: delta < Math.PI - 1e-9 ? r * (1 / Math.cos(half) - 1) : null,
    M: r * (1 - Math.cos(half)), chord: 2 * r * Math.sin(half),
    chordDir: Math.atan2(b.y - a.y, b.x - a.x), am,
    mid: { x: c.x + r * Math.cos(am), y: c.y + r * Math.sin(am) }, a, b, c,
  };
}

/** The text lines of a curve label, one per field in the order given (a field with no value, e.g. the tangent of a half circle, is left out). */
export function curveLines(f, { fields = DEFAULT_CURVE_FIELDS, mode = 'bearing', fmt = 'dms', dec = 2, units = 'ft' } = {}) {
  if (!f) return [];
  const len = (v) => fixed(v, dec) + (units === 'm' ? ' m' : "'"), out = [];
  for (const k of fields) {
    let s = null;
    if (k === 'radius') s = t('mt.cf.t.radius') + len(f.R);
    else if (k === 'length') s = t('mt.cf.t.length') + len(f.L);
    else if (k === 'delta') s = t('mt.cf.t.delta') + angleText(f.deltaDeg, fmt, dec);
    else if (k === 'tangent' && f.T !== null) s = t('mt.cf.t.tangent') + len(f.T);
    else if (k === 'chordDir') s = t('mt.cf.t.chordDir') + directionText(f.chordDir, { mode, fmt, dec: fmt === 'dms' ? 0 : dec });
    else if (k === 'chord') s = t('mt.cf.t.chord') + len(f.chord);
    else if (k === 'direction') s = t(f.turn > 0 ? 'mt.cf.t.left' : 'mt.cf.t.right');
    else if (k === 'external' && f.E !== null) s = t('mt.cf.t.external') + len(f.E);
    else if (k === 'mid') s = t('mt.cf.t.mid') + len(f.M);
    if (s !== null) out.push(s);
  }
  return out;
}

/** The text lines of a straight label from its fields. */
export function lineLines(a, b, { fields = LINE_FIELDS, mode = 'bearing', fmt = 'dms', dec = 2, units = 'ft' } = {}) {
  if (!finPt(a) || !finPt(b)) return [];
  const out = [];
  for (const k of fields) {
    if (k === 'dir') out.push(directionText(Math.atan2(b.y - a.y, b.x - a.x), { mode, fmt, dec: fmt === 'dms' ? 0 : dec }));
    else if (k === 'dist') out.push(fixed(Math.hypot(b.x - a.x, b.y - a.y), dec) + (units === 'm' ? ' m' : "'"));
  }
  return out;
}

/**
 * Where a stacked text block sits. `rot` = the direction the text reads along (made upright), `out` = the direction away from the line or curve
 * (flip turns it round), mid = the middle of the line or curve. Returns [{ x, y }] one per line, first line on top, rot.
 * The block is moved off the line by `base`, then stacked along the text's own up direction, starting at the line's side.
 */
export function stackPlacement(mid, dirAlong, out, n, { base, step, flip = false }) {
  let rot = dirAlong;
  if (Math.cos(rot) < -1e-9 || (Math.abs(Math.cos(rot)) <= 1e-9 && Math.sin(rot) < 0)) rot += Math.PI;
  const o = flip ? out + Math.PI : out, ox = Math.cos(o), oy = Math.sin(o), ux = -Math.sin(rot), uy = Math.cos(rot);
  const above = ox * ux + oy * uy >= 0, px = mid.x + ox * base, py = mid.y + oy * base, pos = [];
  for (let i = 0; i < n; i++) { const k = above ? n - 1 - i : -i; pos.push({ x: px + ux * step * k, y: py + uy * step * k }); }
  return { rot, pos };
}
