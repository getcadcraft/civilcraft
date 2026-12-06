/* SPDX-License-Identifier: Apache-2.0 */
/**
 * outdoorwork.js — outdoor work areas (0.12 EC.6): the glare rating, the light that leaves the site, and requirement rows to check a site result against. DOM-free.
 *
 * What is calculated (all from the luminaires' own candela tables, direct light only, like site.js):
 *   glare rating   GR = 27 + 24 · log10( Lvl / Lve^0.9 )                                                  [L13 p. 8] [T16 slide 6]
 *                  Lvl = 10 · Σ E_eye,i / θ_i²   E_eye,i: lux at the eye on the plane square to the line of sight from luminaire i,
 *                                                θ_i: angle in degrees between the line of sight and the direction to luminaire i   [T16 slide 6]
 *                  Lve = 0.035 · L_f,av,  L_f,av = E_hor,av · ρ / π   (the ground taken as a matt reflector of reflectance ρ)          [T16 slide 6]
 *                  Both sources give this as the method of CIE 112-1994. CIE 112 itself was NOT read: the constants are as [T16] prints them.
 *                  The observer convention is NOT from a source we could read: here an eye `eyeHeight` above the ground at each grid point (thinned to
 *                  `maxObservers`), looking `sightDown` degrees below the horizon in `directions` evenly turned directions; the highest GR is reported.
 *                  Luminaires behind the eye plane or hidden by an obstacle are left out; `thetaMin` is only a numeric guard, not CIE 112's range.
 *   spilled light  vertical lux on a plane standing on the boundary at `height`, facing into the site, every `step` along the outline (or `offset` outside it);
 *                  the highest intensity any luminaire sends towards those points; and the upward light ratio of the installation: the share of the
 *                  luminaires' flux that leaves above the horizontal as they are aimed (flux = ∫ I dΩ, midpoint rule on a 2° × 5° sphere grid).
 *
 * Requirement rows are DATA with where they were read. None was read in the standard itself; each row says so (`checked: false`), and the panel repeats it:
 *   [L13]  licht.wissen 13 "Outdoor workplaces", Fördergemeinschaft Gutes Licht (licht.de), 2007, pages 22 to 25: tables 5.1 to 5.15 as that booklet reproduces
 *          them from the then DRAFT DIN EN 12464-2 (which became EN 12464-2:2007). EN 12464-2 was revised in 2014 and 2024; those editions were not read.
 *   [G11]  Guidance Notes for the Reduction of Obtrusive Light GN01:2011, Institution of Lighting Professionals, Table 2 (limits by environmental zone).
 *          A guidance note, not EN 12464-2: the standard's own obtrusive-light table was not read.
 *   [T16]  Y. Tyukhova, "Comparison of discomfort glare metrics for small, high-luminance light sources in outdoor nighttime environments",
 *          U.S. Department of Energy 2016 SSL Technology Development Workshop, slide 6.
 *
 *   OUTDOOR_SOURCES, OUTDOOR_AREAS, outdoorAreaById(id), SPILL_ZONES, OUTDOOR_NOTE
 *   veilFromLuminaires(luminaires, eye, sight, { obstacles, thetaMin }) → { lvl (cd/m², initial), used }
 *   glareRatingOf(lvl, ehav, rho) → GR      ·  veilEnvironment(ehav, rho) → Lve
 *   glareRating({ luminaires, points, ehav, rho, llf, eyeHeight, sightDown, directions, maxObservers, obstacles }) → { gr, lvl, lve, at, dir, observers }
 *   intensityToward(luminaire, p) → cd (initial)
 *   upwardLightRatio(luminaires) → { ulr (0..1), flux, up }
 *   spillAtBoundary({ polygon, luminaires, llf, step, height, offset, obstacles }) → { points, values, evMax, evAvg, at, iMax, iAt }
 *   outdoorWork(res, { rho, eyeHeight, sightDown, directions, obstacles, requirement: { grl, ra }, ra, spill: { on, evMax, iMax, ulrMax, height, step, offset } })
 *        → { gr, spill, ulr, checks: [{ key, op, req, found, ok }], notes }     res = a runSite() result
 */
import { illuminanceAt, candela, frame } from './photometry.js';
import { blocked } from './obstruct.js';

export const OUTDOOR_SOURCES = {
  lw13: { id: 'lw13', title: 'licht.wissen 13, Outdoor workplaces', by: 'Fördergemeinschaft Gutes Licht (licht.de)', year: 2007, pages: '22 to 25', // i18n-ignore: bibliographic citation (title and publisher as published)
    quotes: 'tables 5.1 to 5.15 of the draft DIN EN 12464-2', url: 'https://www.licht.de/fileadmin/Publications/licht-wissen/0712_lw13_E_Outdoor_Workplaces_web.pdf' },
  gn01: { id: 'gn01', title: 'Guidance notes for the reduction of obtrusive light GN01:2011', by: 'Institution of Lighting Professionals', year: 2011, pages: 'Table 2', // i18n-ignore: bibliographic citation (title and publisher as published)
    // i18n-ignore: citation: what the source quotes, as written
    quotes: 'its own limits by environmental zone (a guidance note, not EN 12464-2)', url: 'https://www.folkestone-hythe.gov.uk/downloads/file/2222/9-11-guidance-notes-for-the-reduction-of-obtrusive-light' },
  doe16: { id: 'doe16', title: 'Comparison of discomfort glare metrics for small, high-luminance light sources in outdoor nighttime environments', by: 'Y. Tyukhova, U.S. Department of Energy SSL Technology Development Workshop', year: 2016, pages: 'slide 6', // i18n-ignore: bibliographic citation (title and publisher as published)
    quotes: 'the glare rating of CIE 112-1994', url: 'https://www.energy.gov/sites/prod/files/2016/11/f34/tyukhova_glare_denver2016.pdf' },
};
export const OUTDOOR_NOTE = 'Values as a public booklet of 2007 reproduces them from the draft of EN 12464-2: not checked against the standard, whose 2014 and 2024 editions may differ. Confirm them, or type your own.';

// ref, Em lx, Uo, GRL, Ra — [L13] pages 22 to 23. The words for each row are ours (lang key ow.area.<ref>).
const ROWS = [
  ['5.1.1', 5, 0.25, 50, 20], ['5.1.2', 10, 0.40, 50, 20], ['5.1.3', 20, 0.40, 45, 20], ['5.1.4', 30, 0.40, 50, 20],
  ['5.3.1', 20, 0.25, 55, 20], ['5.3.2', 50, 0.40, 50, 20], ['5.3.3', 100, 0.40, 45, 40], ['5.3.4', 200, 0.50, 45, 40],
  ['5.6.1', 5, 0.25, 50, 20], ['5.6.2', 20, 0.40, 45, 20], ['5.6.3', 50, 0.40, 45, 20], ['5.6.4', 150, 0.40, 45, 20], ['5.6.5', 150, 0.40, 45, 20],
  ['5.7.1', 20, 0.25, 55, 20], ['5.7.2', 50, 0.40, 50, 20], ['5.7.3', 100, 0.50, 45, 20], ['5.7.4', 200, 0.50, 45, 60],
  ['5.9.1', 5, 0.25, 55, 20], ['5.9.2', 10, 0.25, 50, 20], ['5.9.3', 20, 0.25, 50, 20],
];
export const OUTDOOR_AREAS = ROWS.map(([id, em, uo, grl, ra]) => ({ id, em, uo, grl, ra, standard: 'EN 12464-2', clause: 'Table ' + id.split('.').slice(0, 2).join('.') + ', ref. ' + id, source: 'lw13', read: 'secondary', checked: false }));
export const outdoorAreaById = (id) => OUTDOOR_AREAS.find((a) => a.id === id) || null;

// zone: upward light ratio %, vertical lux pre / post curfew, luminaire intensity cd pre / post curfew — [G11] Table 2. E1 post-curfew lux: 0 (the table allows 1 lx from public road lighting only).
export const SPILL_ZONES = [
  ['E0', 0, 0, 0, 0, 0], ['E1', 0, 2, 0, 2500, 0], ['E2', 2.5, 5, 1, 7500, 500], ['E3', 5, 10, 2, 10000, 1000], ['E4', 15, 25, 5, 25000, 2500],
].map(([id, ulr, evPre, evPost, iPre, iPost]) => ({ id, ulr, ev: { pre: evPre, post: evPost }, intensity: { pre: iPre, post: iPost }, standard: 'GN01:2011', clause: 'Table 2', source: 'gn01', read: 'guidance', checked: false }));
export const spillZoneById = (id) => SPILL_ZONES.find((z) => z.id === id) || null;

const DEG = 180 / Math.PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Lvl = 10 Σ E_eye / θ² [T16 slide 6]; initial flux. sight: unit vector of the line of sight. */
export function veilFromLuminaires(luminaires, eye, sight, { obstacles = null, thetaMin = 0.1 } = {}) {
  const s = unit(sight);
  let sum = 0, used = 0;
  for (const L of luminaires) {
    const w = [L.p[0] - eye[0], L.p[1] - eye[1], L.p[2] - eye[2]], d = Math.hypot(w[0], w[1], w[2]);
    if (d < 1) continue;
    const cosT = dot(w, s) / d;
    if (!(cosT > 0)) continue;                                   // behind the plane of the eye: no light on it
    if (obstacles && obstacles.length && blocked(L.p, eye, obstacles)) continue;
    const theta = Math.acos(Math.min(1, cosT)) * DEG;
    if (theta < thetaMin) continue;
    const E = illuminanceAt([L], eye, s, 1);                     // lux on the plane square to the line of sight
    if (!(E > 0)) continue;
    sum += E / (theta * theta); used++;
  }
  return { lvl: 10 * sum, used };
}
/** Lve = 0.035 · E_hor,av · ρ / π [T16 slide 6]. */
export const veilEnvironment = (ehav, rho) => 0.035 * ehav * rho / Math.PI;
/** GR = 27 + 24 log10(Lvl / Lve^0.9) [L13 p. 8]; null when either luminance is not above zero. */
export function glareRatingOf(lvl, ehav, rho) {
  const lve = veilEnvironment(ehav, rho);
  if (!(lvl > 0) || !(lve > 0)) return null;
  return 27 + 24 * Math.log10(lvl / Math.pow(lve, 0.9));
}
/**
 * The highest glare rating over observers standing at `points` ([x, y, ...] mm; thinned evenly to maxObservers). ehav: the mean horizontal lux of the area
 * (maintained); the luminaires' veiling luminance is taken at the same light loss factor.
 */
export function glareRating({ luminaires, points, ehav, rho = 0.2, llf = 1, eyeHeight = 1500, sightDown = 2, directions = 8, maxObservers = 120, obstacles = null }) {
  const lve = veilEnvironment(ehav, rho);
  const out = { gr: null, lvl: 0, lve, at: null, dir: null, observers: 0, rho, ehav, eyeHeight, sightDown, directions };
  if (!(lve > 0) || !points || !points.length) return out;
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, maxObservers))), n = Math.max(1, Math.round(directions));
  const cz = -Math.sin(sightDown / DEG), ch = Math.cos(sightDown / DEG);
  for (let i = 0; i < points.length; i += every) {
    const eye = [points[i][0], points[i][1], eyeHeight];
    out.observers++;
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n, sight = [ch * Math.cos(a), ch * Math.sin(a), cz];
      const lvl = veilFromLuminaires(luminaires, eye, sight, { obstacles }).lvl * llf;
      if (lvl > out.lvl) { out.lvl = lvl; out.at = [eye[0], eye[1]]; out.dir = (a * DEG) % 360; }
    }
  }
  out.gr = out.lvl > 0 ? 27 + 24 * Math.log10(out.lvl / Math.pow(lve, 0.9)) : null;
  return out;
}

/** The candela (initial) a luminaire sends towards the point p. */
export function intensityToward(L, p) {
  const f = L.f || (L.f = frame(L.aim, L.rot));
  const u = unit([p[0] - L.p[0], p[1] - L.p[1], p[2] - L.p[2]]);
  const gamma = Math.acos(Math.max(-1, Math.min(1, dot(u, f.n)))) * DEG, c = Math.atan2(dot(u, f.s), dot(u, f.r)) * DEG;
  return candela(L.photo, gamma, c) * (L.scale ?? 1);
}

/** Flux of one luminaire as aimed, all of it and the part above the horizontal: midpoint rule over the world sphere, 2° in altitude by 5° in azimuth. */
function fluxSplit(L) {
  const f = frame(L.aim, L.rot), dA = 2, dZ = 5;
  let all = 0, up = 0;
  for (let alt = -90 + dA / 2; alt < 90; alt += dA) {
    const ca = Math.cos(alt / DEG), sa = Math.sin(alt / DEG), w = ca * (dA / DEG) * (dZ / DEG);
    let ring = 0;
    for (let az = dZ / 2; az < 360; az += dZ) {
      const u = [ca * Math.cos(az / DEG), ca * Math.sin(az / DEG), sa];
      const gamma = Math.acos(Math.max(-1, Math.min(1, dot(u, f.n)))) * DEG, c = Math.atan2(dot(u, f.s), dot(u, f.r)) * DEG;
      ring += candela(L.photo, gamma, c);
    }
    all += ring * w; if (alt > 0) up += ring * w;
  }
  const k = L.scale ?? 1;
  return { all: all * k, up: up * k };
}
/** Upward light ratio of the installation: flux above the horizontal over all the flux, as the luminaires are aimed. */
export function upwardLightRatio(luminaires) {
  const cache = new Map();
  let flux = 0, up = 0;
  for (const L of luminaires) {
    const key = [(L.aim || [0, 0, -1]).map((v) => Number(v).toFixed(6)).join(','), Number(L.rot || 0).toFixed(3)].join('|');
    let per = cache.get(L.photo); if (!per) cache.set(L.photo, per = new Map());
    let v = per.get(key); if (!v) per.set(key, v = fluxSplit({ ...L, scale: 1 }));
    flux += v.all * (L.scale ?? 1); up += v.up * (L.scale ?? 1);
  }
  return { ulr: flux > 0 ? up / flux : 0, flux, up };
}

/** Is the outline counter-clockwise (y up)? */
const ccw = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const u = poly[i], v = poly[(i + 1) % poly.length]; a += u[0] * v[1] - v[0] * u[1]; } return a > 0; };
/**
 * Light at the boundary: vertical lux (maintained) on a plane at `height` mm standing `offset` mm outside the outline and facing into the site, sampled every
 * `step` mm along each side (the middle of each piece), and the highest intensity (initial cd) any luminaire sends towards one of those points.
 */
export function spillAtBoundary({ polygon, luminaires, llf = 1, step = 2000, height = 1500, offset = 0, obstacles = null }) {
  const pts = [], normals = [], left = ccw(polygon), st = Math.max(100, Number(step) || 2000);
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const inward = left ? [-dy / len, dx / len, 0] : [dy / len, -dx / len, 0], n = Math.max(1, Math.round(len / st));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      pts.push([a[0] + dx * f - inward[0] * offset, a[1] + dy * f - inward[1] * offset, height]); normals.push(inward);
    }
  }
  const values = [];
  let evMax = 0, at = null, sum = 0, iMax = 0, iAt = null;
  pts.forEach((p, j) => {
    let E = 0;
    for (const L of luminaires) {
      if (obstacles && obstacles.length && blocked(L.p, p, obstacles)) continue;
      E += illuminanceAt([L], p, normals[j], 1);
      const I = intensityToward(L, p);
      if (I > iMax) { iMax = I; iAt = [p[0], p[1]]; }
    }
    E *= llf; values.push(E); sum += E;
    if (at === null || E > evMax) { evMax = E; at = [p[0], p[1]]; }
  });
  return { points: pts, values, evMax, evAvg: pts.length ? sum / pts.length : 0, at, iMax, iAt, height, offset, step: st };
}

/**
 * The outdoor-work part of a site result (site.js runSite): glare rating, spilled light, and the checks the person asked for. Requirements of 0 are not checked.
 * `ra`: the lowest colour rendering index of the luminaires (0 = not known, not checked).
 */
export function outdoorWork(res, { rho = 0.2, eyeHeight = 1500, sightDown = 2, directions = 8, obstacles = null, requirement = {}, ra = 0, spill = {} } = {}) {
  const lum = res.luminaires || [], llf = res.llf ?? 1;
  const gr = glareRating({ luminaires: lum, points: res.grid.points, ehav: res.em, rho, llf, eyeHeight, sightDown, directions, obstacles });
  const sp = spillAtBoundary({ polygon: res.room.polygon, luminaires: lum, llf, step: spill.step || 2000, height: spill.height ?? 1500, offset: spill.offset || 0, obstacles });
  const u = upwardLightRatio(lum);
  const checks = [], push = (key, op, req, found, ok) => checks.push({ key, op, req, found, ok });
  if (requirement.grl > 0 && gr.gr !== null) push('ow.gr', '<=', requirement.grl, gr.gr, gr.gr <= requirement.grl);
  if (requirement.ra > 0 && ra > 0) push('ow.ra', '>=', requirement.ra, ra, ra >= requirement.ra);
  if (spill.on) {
    if (Number.isFinite(spill.evMax) && spill.evMax >= 0) push('ow.ev', '<=', spill.evMax, sp.evMax, sp.evMax <= spill.evMax + 1e-12);
    if (Number.isFinite(spill.iMax) && spill.iMax >= 0) push('ow.int', '<=', spill.iMax, sp.iMax, sp.iMax <= spill.iMax + 1e-9);
    if (Number.isFinite(spill.ulrMax) && spill.ulrMax >= 0) push('ow.ulr', '<=', spill.ulrMax, u.ulr * 100, u.ulr * 100 <= spill.ulrMax + 1e-9);
  }
  return { gr, spill: sp, ulr: u.ulr, flux: u.flux, ra, checks, requirement: { grl: Number(requirement.grl) || 0, ra: Number(requirement.ra) || 0 }, notes: ['note.ow.gr', 'note.ow.spill', 'note.ow.aid'] };
}
