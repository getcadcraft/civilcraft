/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-create.js — Create points (MW.485): design points made from survey arithmetic instead of a click. No DOM; bin/test-civilcraft-pointcreate.mjs
 * drives it with hand-worked examples. The panel is point-create-ui.js.
 *
 * Plan directions are radians, the maths way (east = 0, counter-clockwise), the way parcels.js parseBearing and alignment.js read them. A surveyor's
 * azimuth is degrees clockwise from north: theta = 90° − az. All maths is 64-bit floats. Lengths are in project units; nothing converts them here.
 *
 * Tolerances (stated once, used everywhere):
 *   PARALLEL  two directions whose cross product is under 1e-9 (the sine of the angle between them) do not cross: refused as 'parallel'.
 *   TANGENT   two circles (or a circle and a line) whose miss/overlap is under 1e-9 × the larger length (never under 1e-9) touch: one answer, not two.
 *   A float is never compared with ===: every test here is against one of these two numbers.
 *
 *   polar(from, theta, dist) → { x, y }
 *   turned(backTheta, angleDeg, side) → theta        the direction after an angle turned from a backsight (side 'right' = clockwise)
 *   bearingBearing(p1, t1, p2, t2) → { ok, points: [{x, y, a, b}] } | { ok: false, why }   a, b = signed distance along each line from its own point
 *   distanceDistance(p1, r1, p2, r2) → { ok, points: [{x, y}, {x, y}] } ; both answers: first = to the left of p1 → p2, second = to the right
 *   bearingDistance(p1, t1, p2, r2) → { ok, points: [{x, y, a}] }  where the line from p1 on direction t1 is r2 from p2 (one or two answers, nearer first along the line)
 *   stationOffsetPoint(al, sta, off) → { ok, x, y }             (station-offset.js pointAt)
 *   atInterval(al, from, to, step, off, zAt) → { ok, rows: [{x, y, sta, z}] }  every `step` from `from`, the last row at `to` exactly
 *   between(a, b, { count | spacing }) → { ok, rows: [{x, y, z, t}] }  points strictly between a and b; z interpolated when both have one
 *   slopeZ(z0, run, pct) → z0 + run × pct / 100
 *   numberFor(table, range, count) → ['n', …]                   `count` consecutive design numbers (the design range, else the next survey number)
 *   addPoints(project, rows, { d, label, range }) → { ok, points }  ONE undo step
 */
import { t } from './i18n.js';
import * as SO from './station-offset.js';
import { nextNumber, checkDesignPoint, cleanRange } from './design-points.js';

export const PARALLEL = 1e-9, TANGENT = 1e-9, MAX_ROWS = 5000;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const finPt = (p) => !!p && fin(p.x) && fin(p.y);
const scaleOf = (...v) => Math.max(1, ...v.map(Math.abs));

export const polar = (from, theta, dist) => ({ x: from.x + Math.cos(theta) * dist, y: from.y + Math.sin(theta) * dist });

/** The direction of a line of sight after an angle turned from the backsight: right = clockwise, left = counter-clockwise (both from the backsight direction). */
export function turned(backTheta, angleDeg, side = 'right') {
  const a = (angleDeg * Math.PI) / 180;
  return backTheta + (side === 'left' ? a : -a);
}

export function bearingBearing(p1, t1, p2, t2) {
  if (!finPt(p1) || !finPt(p2) || !fin(t1) || !fin(t2)) return { ok: false, why: 'input' };
  const d1 = { x: Math.cos(t1), y: Math.sin(t1) }, d2 = { x: Math.cos(t2), y: Math.sin(t2) };
  const cross = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(cross) < PARALLEL) return { ok: false, why: 'parallel' };
  const w = { x: p2.x - p1.x, y: p2.y - p1.y };
  const a = (w.x * d2.y - w.y * d2.x) / cross, b = (w.x * d1.y - w.y * d1.x) / cross;
  return { ok: true, points: [{ x: p1.x + d1.x * a, y: p1.y + d1.y * a, a, b }] };
}

export function distanceDistance(p1, r1, p2, r2) {
  if (!finPt(p1) || !finPt(p2) || !fin(r1) || !fin(r2) || r1 < 0 || r2 < 0) return { ok: false, why: 'input' };
  const dx = p2.x - p1.x, dy = p2.y - p1.y, d = Math.hypot(dx, dy), tol = TANGENT * scaleOf(r1, r2, d);
  if (d < tol) return { ok: false, why: 'same' };
  if (d > r1 + r2 + tol) return { ok: false, why: 'apart' };
  if (d < Math.abs(r1 - r2) - tol) return { ok: false, why: 'inside' };
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const mx = p1.x + (dx * a) / d, my = p1.y + (dy * a) / d;
  const L = { x: mx - (dy * h) / d, y: my + (dx * h) / d }, R = { x: mx + (dy * h) / d, y: my - (dx * h) / d };
  if (h < tol) return { ok: true, points: [L], tangent: true };
  return { ok: true, points: [L, R] };
}

export function bearingDistance(p1, t1, p2, r2) {
  if (!finPt(p1) || !finPt(p2) || !fin(t1) || !fin(r2) || r2 < 0) return { ok: false, why: 'input' };
  const d = { x: Math.cos(t1), y: Math.sin(t1) }, u = { x: p1.x - p2.x, y: p1.y - p2.y };
  const b = u.x * d.x + u.y * d.y, c = u.x * u.x + u.y * u.y - r2 * r2;
  const disc = b * b - c, tol = TANGENT * scaleOf(r2, Math.sqrt(u.x * u.x + u.y * u.y)) * scaleOf(r2, Math.sqrt(u.x * u.x + u.y * u.y));
  if (disc < -tol) return { ok: false, why: 'miss' };
  const s = Math.sqrt(Math.max(0, disc));
  const at = (a) => ({ x: p1.x + d.x * a, y: p1.y + d.y * a, a });
  if (s * s <= tol) return { ok: true, points: [at(-b)], tangent: true };
  return { ok: true, points: [at(-b - s), at(-b + s)] };
}

export function slopeZ(z0, run, pct) { return fin(z0) && fin(run) && fin(pct) ? z0 + (run * pct) / 100 : null; }

export function stationOffsetPoint(al, sta, off) { return SO.pointAt(al, sta, off); }

export function atInterval(al, from, to, step, off = 0, zAt = null) {
  if (!al || al.ok === false || typeof al.pointAt !== 'function') return { ok: false, why: 'line' };
  if (![from, to, step, off].every(fin)) return { ok: false, why: 'number' };
  if (!(step > 0)) return { ok: false, why: 'step' };
  if (!(to > from)) return { ok: false, why: 'order' };
  if (from < al.start - 1e-9 || to > al.end + 1e-9) return { ok: false, why: 'range' };
  // the count is taken once, then each station is from + k × step (no running sum, so no drift); a last step shorter than 1e-9 of the span is the end itself
  const n = Math.floor((to - from) / step + 1e-9);
  if (n + 2 > MAX_ROWS) return { ok: false, why: 'many' };
  const stas = [];
  for (let k = 0; k <= n; k++) stas.push(from + k * step);
  if (to - stas[stas.length - 1] > 1e-9 * Math.max(1, to - from)) stas.push(to); else stas[stas.length - 1] = to;
  const rows = [];
  for (const sta of stas) {
    const r = SO.pointAt(al, sta, off);
    if (!r.ok) return { ok: false, why: r.why };
    const z = zAt ? zAt(sta) : null;
    rows.push({ x: r.x, y: r.y, sta, z: fin(z) ? z : null });
  }
  return { ok: true, rows };
}

export function between(a, b, { count = null, spacing = null } = {}) {
  if (!finPt(a) || !finPt(b)) return { ok: false, why: 'input' };
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < TANGENT) return { ok: false, why: 'same' };
  let n;   // the number of equal parts: points between = n − 1
  if (count !== null && count !== undefined) {
    if (!Number.isInteger(count) || count < 1) return { ok: false, why: 'count' };
    n = count + 1;
  } else {
    if (!fin(spacing) || !(spacing > 0)) return { ok: false, why: 'step' };
    n = Math.ceil(len / spacing - 1e-9);   // a last gap shorter than the spacing is allowed; one within 1e-9 of it is not made
    if (n < 2) return { ok: false, why: 'short' };
  }
  if (n > MAX_ROWS) return { ok: false, why: 'many' };
  const zz = fin(a.z) && fin(b.z);
  const rows = [];
  for (let k = 1; k < n; k++) {
    // spacing mode keeps the stated spacing from a and leaves the short gap at b; count mode divides evenly
    const u = count !== null && count !== undefined ? k / n : (k * spacing) / len;
    rows.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: zz ? a.z + (b.z - a.z) * u : null, t: u });
  }
  return { ok: true, rows };
}

/** `count` consecutive numbers: the first as nextNumber gives it, then each next free one (never one in use). */
export function numberFor(table, range, count) {
  const R = cleanRange(range), first = nextNumber(table, { range: R }).n, out = [];
  const used = (v) => table.indexOfName(String(v)) >= 0;
  let v = Number(first);
  if (!/^[0-9]{1,15}$/.test(first)) { out.push(first); v = NaN; }
  for (; out.length < count; v++) {
    if (!Number.isFinite(v)) { out.push(String(out.length ? out.length : 1)); continue; }
    if (used(v)) continue;
    out.push(String(v));
  }
  return out;
}

/** Put the rows in the project as design points: numbered as design points are, ONE undo step. rows: [{ x, y, z }]. */
export function addPoints(project, rows, { d = '', label, range } = {}) {
  if (!Array.isArray(rows) || !rows.length) return { ok: false, why: 'none', message: t('cp.err.none') };
  const T = project.pointTable, R = range === undefined ? project.state.designRange || null : range;
  const nums = numberFor(T, R, rows.length), points = [];
  for (let i = 0; i < rows.length; i++) {
    const r = checkDesignPoint(T, { x: rows[i].x, y: rows[i].y, z: fin(rows[i].z) ? rows[i].z : '', d, n: nums[i] }, R);
    if (!r.ok) return { ok: false, why: 'check', message: r.message, errors: r.errors };
    points.push(r.point);
  }
  project.editPointTable(label || t(points.length === 1 ? 'cp.undo.one' : 'cp.undo.many', { n: points[0].n, count: points.length }), (ed) => { ed.add(points); });
  return { ok: true, points };
}
