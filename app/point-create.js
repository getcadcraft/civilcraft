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
 *   geodeticDirect(lat, lon, azimuth°, metres, {a, f}) → { ok, lat, lon, backAzimuth }     on an ellipsoid of revolution (Vincenty 1975)
 *   geodeticInverse(lat1, lon1, lat2, lon2, {a, f}) → { ok, meters, azimuth, backAzimuth } | { ok: false, why: 'antipodal' }
 *   ellipsoidOf(proj4 text) → { a, f } | null         the ellipsoid a system's definition names; null = cannot be read
 *   slopeRatio(text) → rise / run (signed) | null     "2:1" (run : rise), "50%", "-50%"
 *   slopeToGround(from{x,y,z}, theta, slope, side 'up'|'down'|'either', groundAt, { step, max }) → { ok, x, y, z, run, rise, up }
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

// ---------------------------------------------------------------- on the earth (MW.1161): Vincenty, "Direct and inverse solutions of geodesics on the ellipsoid", 1975
export const GRS80 = { a: 6378137, f: 1 / 298.257222101 };
const RAD = Math.PI / 180, LIMIT = 1e-12, ROUNDS = 200;
const azDeg = (r) => (((r / RAD) % 360) + 360) % 360;
const wrapLon = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const okEll = (e) => !!e && fin(e.a) && e.a > 0 && fin(e.f) && e.f >= 0 && e.f < 0.1;
/** The series A and B of the paper, from u² = cos²α (a² − b²)/b². */
const seriesAB = (u2) => [1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)))];
const deltaSigma = (B, ss, cs, c2m) => B * ss * (c2m + (B / 4) * (cs * (-1 + 2 * c2m * c2m) - (B / 6) * c2m * (-3 + 4 * ss * ss) * (-3 + 4 * c2m * c2m)));

export function geodeticDirect(lat, lon, azimuthDeg, meters, ell = GRS80) {
  if (![lat, lon, azimuthDeg, meters].every(fin) || Math.abs(lat) > 90 || meters < 0 || !okEll(ell)) return { ok: false, why: 'input' };
  const { a, f } = ell, b = a * (1 - f);
  const al1 = azimuthDeg * RAD, s1 = Math.sin(al1), c1 = Math.cos(al1);
  const U1 = Math.atan2((1 - f) * Math.sin(lat * RAD), Math.cos(lat * RAD)), sU = Math.sin(U1), cU = Math.cos(U1);
  const sig1 = Math.atan2(sU, cU * c1), sa = cU * s1, ca2 = Math.max(0, 1 - sa * sa);
  const [A, B] = seriesAB((ca2 * (a * a - b * b)) / (b * b));
  let sig = meters / (b * A), ss = 0, cs = 1, c2m = 1, done = false;
  for (let i = 0; i < ROUNDS; i++) {
    c2m = Math.cos(2 * sig1 + sig); ss = Math.sin(sig); cs = Math.cos(sig);
    const next = meters / (b * A) + deltaSigma(B, ss, cs, c2m);
    const d = Math.abs(next - sig); sig = next;
    if (d < LIMIT) { done = true; break; }
  }
  if (!done) return { ok: false, why: 'antipodal' };
  c2m = Math.cos(2 * sig1 + sig); ss = Math.sin(sig); cs = Math.cos(sig);
  const t = sU * ss - cU * cs * c1;
  const lat2 = Math.atan2(sU * cs + cU * ss * c1, (1 - f) * Math.hypot(sa, t));
  const lam = Math.atan2(ss * s1, cU * cs - sU * ss * c1);
  const C = (f / 16) * ca2 * (4 + f * (4 - 3 * ca2));
  const L = lam - (1 - C) * f * sa * (sig + C * ss * (c2m + C * cs * (-1 + 2 * c2m * c2m)));
  return { ok: true, lat: lat2 / RAD, lon: wrapLon(lon + L / RAD), backAzimuth: azDeg(Math.atan2(sa, -t) + Math.PI) };
}

export function geodeticInverse(lat1, lon1, lat2, lon2, ell = GRS80) {
  if (![lat1, lon1, lat2, lon2].every(fin) || Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || !okEll(ell)) return { ok: false, why: 'input' };
  const { a, f } = ell, b = a * (1 - f);
  const L = wrapLon(lon2 - lon1) * RAD;
  const U1 = Math.atan2((1 - f) * Math.sin(lat1 * RAD), Math.cos(lat1 * RAD)), U2 = Math.atan2((1 - f) * Math.sin(lat2 * RAD), Math.cos(lat2 * RAD));
  const s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
  let lam = L, sl = 0, cl = 1, ss = 0, cs = 1, sig = 0, ca2 = 1, c2m = 0, done = false;
  for (let i = 0; i < ROUNDS; i++) {
    sl = Math.sin(lam); cl = Math.cos(lam);
    ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    cs = s1 * s2 + c1 * c2 * cl;
    if (ss < 1e-15) {
      if (cs > 0) return { ok: true, meters: 0, azimuth: 0, backAzimuth: 180 };   // the same place
      return { ok: false, why: 'antipodal' };
    }
    sig = Math.atan2(ss, cs);
    const sa = (c1 * c2 * sl) / ss;
    ca2 = Math.max(0, 1 - sa * sa);
    c2m = ca2 > 1e-15 ? cs - (2 * s1 * s2) / ca2 : 0;   // along the equator cos²α is zero
    const C = (f / 16) * ca2 * (4 + f * (4 - 3 * ca2));
    const next = L + (1 - C) * f * sa * (sig + C * ss * (c2m + C * cs * (-1 + 2 * c2m * c2m)));
    const d = Math.abs(next - lam); lam = next;
    if (Math.abs(lam) > Math.PI) break;   // nearly opposite points: the iteration runs off
    if (d < LIMIT) { done = true; break; }
  }
  if (!done) return { ok: false, why: 'antipodal' };
  sl = Math.sin(lam); cl = Math.cos(lam);
  const [A, B] = seriesAB((ca2 * (a * a - b * b)) / (b * b));
  return {
    ok: true, meters: b * A * (sig - deltaSigma(B, ss, cs, c2m)),
    azimuth: azDeg(Math.atan2(c2 * sl, c1 * s2 - s1 * c2 * cl)),
    backAzimuth: azDeg(Math.atan2(c1 * sl, -s1 * c2 + c1 * s2 * cl) + Math.PI),
  };
}

// ellipsoids a system definition may name (+ellps=, +datum=), as a and 1/f (rf 0 = sphere) or a and b
const ELLPS = {
  GRS80: [6378137, 298.257222101], WGS84: [6378137, 298.257223563], WGS72: [6378135, 298.26], GRS67: [6378160, 298.247167427], intl: [6378388, 297],
  clrk66: [6378206.4, null, 6356583.8], clrk80: [6378249.145, 293.4663], clrk80ign: [6378249.2, 293.4660212936269], bessel: [6377397.155, 299.1528128], airy: [6377563.396, null, 6356256.91],
  mod_airy: [6377340.189, null, 6356034.446], krass: [6378245, 298.3], aust_SA: [6378160, 298.25], evrst30: [6377276.345, 300.8017], helmert: [6378200, 298.3], sphere: [6370997, 0],
};
const DATUMS = { WGS84: 'WGS84', NAD83: 'GRS80', NAD27: 'clrk66', GGRS87: 'GRS80', potsdam: 'bessel', carthage: 'clrk80ign', hermannskogel: 'bessel', ire65: 'mod_airy', nzgd49: 'intl', OSGB36: 'airy' };

/** The ellipsoid a definition names: +a= with +rf=, +f= or +b=; +R=; +ellps=; +datum=. null when it cannot be read. */
export function ellipsoidOf(def) {
  const s = String(def || '');
  const wkt = /(?:SPHEROID|ELLIPSOID)\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);   // a system kept as a WKT text (from a .prj)
  if (wkt) { const e = { a: Number(wkt[1]), f: Number(wkt[2]) === 0 ? 0 : 1 / Number(wkt[2]) }; return okEll(e) ? e : null; }
  const val = (k) => new RegExp('(?:^|\\s)\\+' + k + '=(\\S+)').exec(s)?.[1];
  const make = (a, rf, bb) => {
    const e = { a, f: fin(bb) ? (a - bb) / a : rf === 0 ? 0 : 1 / rf };
    return okEll(e) ? e : null;
  };
  if (val('R') !== undefined) return make(Number(val('R')), 0);
  if (val('a') !== undefined) {
    const a = Number(val('a'));
    if (val('rf') !== undefined) return make(a, Number(val('rf')));
    if (val('f') !== undefined) { const e = { a, f: Number(val('f')) }; return okEll(e) ? e : null; }
    if (val('b') !== undefined) return make(a, null, Number(val('b')));
    return null;
  }
  const name = val('ellps') ?? DATUMS[val('datum')];
  return name !== undefined && Object.hasOwn(ELLPS, name) ? make(...ELLPS[name]) : null;
}

// ---------------------------------------------------------------- a slope from a point to the ground (MW.1161)
export const ON_GROUND = 0.001 /* metres: the start is "on the ground" within this */, MEET = 1e-6, MAX_STEPS = 2e6;

/** "2:1" = 2 across to 1 up or down; "50%" and "-50%" are percent. A signed rise / run, or null. */
export function slopeRatio(text) {
  const s = String(text ?? '').trim().replace(/\s+/g, '');
  const num = '([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))';
  let m = new RegExp('^' + num + '%$').exec(s);
  if (m) return Number(m[1]) / 100;
  m = new RegExp('^' + num + ':' + num + '$').exec(s);
  if (!m) return null;
  const run = Number(m[1]), rise = Number(m[2]);
  return run !== 0 && fin(run) && fin(rise) ? rise / run : null;
}

/**
 * Walk from `from` (x, y, z) on the plan direction theta, rising or falling `slope` (rise/run), until the line first meets the ground
 * groundAt(x, y) → z | null. null ends the walk (the edge of the surface). Up and Down fix the sign; Either goes down from above the
 * ground and up from below it. `onTol` = how close the start counts as on the ground, in the file's units.
 */
export function slopeToGround(from, theta, slope, side, groundAt, { step = null, max, onTol = ON_GROUND } = {}) {
  if (!finPt(from) || !fin(theta) || !fin(slope) || typeof groundAt !== 'function' || !fin(max) || !(max > 0)) return { ok: false, why: 'input' };
  if (!fin(from.z)) return { ok: false, why: 'noz' };
  if (Math.abs(slope) < PARALLEL) return { ok: false, why: 'flat' };
  const g0 = groundAt(from.x, from.y);
  if (!fin(g0)) return { ok: false, why: 'off' };
  const d0 = from.z - g0;
  if (Math.abs(d0) <= onTol) return { ok: false, why: 'on' };
  const up = side === 'up' ? true : side === 'down' ? false : d0 < 0;
  const k = up ? Math.abs(slope) : -Math.abs(slope);
  const cx = Math.cos(theta), cy = Math.sin(theta);
  const h = Math.max(fin(step) && step > 0 ? step : Math.min(max / 200, 1), max / MAX_STEPS);
  const above = d0 > 0, met = (d) => (above ? d <= 0 : d >= 0);   // the line is on the ground or past it
  const gap = (run) => { const g = groundAt(from.x + cx * run, from.y + cy * run); return fin(g) ? from.z + k * run - g : null; };
  const answer = (run) => {
    const x = from.x + cx * run, y = from.y + cy * run, z = groundAt(x, y);
    return { ok: true, x, y, z, run, rise: z - from.z, up };
  };
  let lo = 0;
  for (let i = 1; lo < max; i++) {
    const run = Math.min(i * h, max), d = gap(run);
    if (d === null) {
      // the edge lies between lo and run: find it, and see whether the line met the ground before it
      let a = lo, b = run;
      while (b - a > MEET) { const m = (a + b) / 2; if (gap(m) === null) b = m; else a = m; }
      const da = gap(a);
      if (da === null || !met(da)) return { ok: false, why: 'edge', run: a };
      return cross(lo, a);
    }
    if (met(d)) return cross(lo, run);
    lo = run;
  }
  return { ok: false, why: 'edge', run: lo };
  function cross(a, b) {
    while (b - a > MEET) {
      const m = (a + b) / 2;
      if (m <= a || m >= b) break;
      const d = gap(m);
      if (d !== null && !met(d)) a = m; else b = m;
    }
    return answer(gap(b) === null ? a : b);
  }
}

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
