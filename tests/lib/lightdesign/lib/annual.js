/* SPDX-License-Identifier: Apache-2.0 */
/**
 * annual.js — daylight over a whole year from climate data (0.12 EC.6.2, session `lowvolt` round 2). DOM-free. First form, stated so nobody expects more.
 *
 * Inputs: the room's daylight result (daylight.js runDaylight: the daylight factor DF at each workplane grid point, the windows) and a year of hourly weather
 * (an .epw file as the Weather files add-on reads it: lib/epw.js, the same reader). For each hour of the occupied schedule:
 *   sky part      E_sky(p) = DF(p) / 100 · Ediff    Ediff = the hour's diffuse horizontal illuminance (lux, EPW column "diffuse horizontal illuminance"; when the
 *                 file has none, the diffuse horizontal irradiance in Wh/m² times a luminous efficacy of 110 lm/W: an ASSUMPTION, marked). This treats the
 *                 diffuse sky as the standard overcast sky the DF was worked out for: it is right for overcast hours and only approximate for clear ones.
 *   sun part      when the sun is up and has direct illuminance (EPW "direct normal illuminance", else irradiance · 110 lm/W), the sun's ray from each point is traced
 *                 through the windows (a rectangle in the wall: the ray must pass the opening); a sunlit point gets  E_sun = Edir · sin(altitude) · T  on the
 *                 horizontal workplane (T = the glass's transmittance). The light is not bounced further and nothing outside (buildings, trees, overhangs) or inside
 *                 (blinds, furniture) blocks the sun.
 *   E(p) = E_sky + E_sun, the hour counted from the file as one typical year (no leap day, no weekdays: every day is occupied unless `days` says otherwise).
 * Sun position: lib/solar.js (the published low-accuracy series, a minute of time), at the middle of the hour in the station's standard time.
 * Plan orientation: `north` = the compass bearing (degrees clockwise from true north) of the plan's +y axis; 0 means plan up is north.
 *
 * Measures (names as the daylight literature uses them; the definitions below are written out here and were not checked against the documents):
 *   DA(target)     share of occupied hours a point reaches `target` lux; sDA = share of points with DA ≥ `daShare` (default 50 %): the shape of IES LM-83's sDA300/50 %
 *   UDI            share of occupied hours in [100, 2000] lux (useful), under 100, over 2000
 *   ASE            share of points that get direct sun of at least 1000 lx for more than 250 occupied hours: the shape of IES LM-83's ASE1000,250
 *   monthly, hourly profile of the room's mean illuminance
 *
 *   readYear(text)  → { ok, epw } | { ok: false, key }
 *   runAnnual({ daylight, epw, north, schedule: { from, to }, target, daShare, sun, dayFilter }) → result
 */
import { readEpw } from './epw.js';
import { altitude, azimuth, dayOfYear, MONTH_DAYS } from './solar.js';

export const EFFICACY = 110;        // lm per W: a rough luminous efficacy of daylight, used only when the file carries no illuminance columns
export const ANNUAL_NOTE = 'First form: the sky part is the daylight factor times each hour\'s diffuse illuminance (overcast model); the sun part traces direct sun through the windows, no inter-reflection, no outside obstructions, no blinds. A design aid, not a certificate.';

export function readYear(text) {
  const r = readEpw(String(text || ''));
  return r.ok ? { ok: true, epw: r } : { ok: false, key: (r.errors && r.errors[0] && r.errors[0].key) || 'wx.err.notepw' };
}
const val = (a, i) => (a && Number.isFinite(a[i]) ? a[i] : NaN);

/** Hourly illuminance (lux) of the diffuse sky on a horizontal plane and of the direct beam normal to the sun; { diff, dir, estimated } arrays. */
export function hourlyLux(epw) {
  const h = epw.hours, n = epw.n, diff = new Float64Array(n), dir = new Float64Array(n);
  let estimated = false;
  for (let i = 0; i < n; i++) {
    let d = val(h.dhl, i), s = val(h.dnl, i);
    if (!Number.isFinite(d)) { const w = val(h.dhi, i); d = Number.isFinite(w) ? w * EFFICACY : 0; estimated = true; }
    if (!Number.isFinite(s)) { const w = val(h.dni, i); s = Number.isFinite(w) ? w * EFFICACY : 0; estimated = true; }
    diff[i] = d; dir[i] = s;
  }
  return { diff, dir, estimated };
}

const wallOf = (room, win) => {
  const P = room.polygon, a = P[win.edge], b = P[(win.edge + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L;
  let area = 0; for (let i = 0; i < P.length; i++) { const u = P[i], v = P[(i + 1) % P.length]; area += u[0] * v[1] - v[0] * u[1]; }
  const ccw = area > 0, n = ccw ? [ty, -tx] : [-ty, tx];
  return { a, tx, ty, n };
};
/** Does the ray from p (mm, plan x y z) along the unit vector u pass through the window? */
export function sunThroughWindow(room, win, p, u) {
  const w = wallOf(room, win), un = u[0] * w.n[0] + u[1] * w.n[1];
  if (un <= 1e-9) return false;
  const d = (p[0] - w.a[0]) * w.n[0] + (p[1] - w.a[1]) * w.n[1];   // negative inside the room
  const s = -d / un; if (!(s > 0)) return false;
  const qx = p[0] + s * u[0], qy = p[1] + s * u[1], qz = p[2] + s * u[2];
  const along = (qx - w.a[0]) * w.tx + (qy - w.a[1]) * w.ty;
  return along >= win.from - 1e-6 && along <= win.from + win.width + 1e-6 && qz >= win.sill - 1e-6 && qz <= win.head + 1e-6;
}

export function runAnnual({ daylight, epw, north = 0, schedule = { from: 8, to: 18 }, target = 300, daShare = 50, sun = true, days = null }) {
  if (!daylight || !daylight.grid) throw Object.assign(new Error('no daylight'), { key: 'err.annual.nodaylight' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
  if (!epw || !epw.ok) throw Object.assign(new Error('no weather'), { key: 'err.annual.noweather' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
  const pts = daylight.grid.points, df = daylight.grid.values, N = pts.length, room = daylight.room, wins = daylight.windows;
  const place = { lat: epw.location.lat, lon: epw.location.lon, tz: epw.location.tz }, lux = hourlyLux(epw), h = epw.hours;
  const from = Math.max(0, Math.min(24, schedule.from)), to = Math.max(from, Math.min(24, schedule.to));
  const hit = new Float64Array(N), under = new Float64Array(N), useful = new Float64Array(N), over = new Float64Array(N), sumE = new Float64Array(N), sunHours = new Float64Array(N);
  const month = Array.from({ length: 12 }, () => ({ sum: 0, n: 0 })), profile = Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => ({ sum: 0, n: 0 })));
  let occupied = 0;
  const ori = north * Math.PI / 180;
  for (let i = 0; i < epw.n; i++) {
    const mo = h.month[i], dy = h.day[i], hr = h.hour[i], clock = hr - 0.5;   // the hour ending at `hr` (1 to 24): its middle
    if (clock < from || clock >= to) continue;
    if (days && !days(mo, dy)) continue;
    occupied++;
    const doy = dayOfYear(mo, Math.min(dy, MONTH_DAYS[mo - 1]));
    let alt = -90, ux = 0, uy = 0, uz = 0;
    if (sun && lux.dir[i] > 0) {
      alt = altitude(place, doy, clock);
      if (alt > 0) { const az = azimuth(place, doy, clock) * Math.PI / 180 - ori, ca = Math.cos(alt * Math.PI / 180); ux = Math.sin(az) * ca; uy = Math.cos(az) * ca; uz = Math.sin(alt * Math.PI / 180); }
    }
    const sunny = alt > 0, sinAlt = sunny ? uz : 0;
    let mean = 0;
    for (let k = 0; k < N; k++) {
      let E = df[k] / 100 * lux.diff[i], Ed = 0;
      if (sunny) for (const w of wins) if (sunThroughWindow(room, w, pts[k], [ux, uy, uz])) { Ed += lux.dir[i] * sinAlt * w.t; }
      if (Ed > 0) { E += Ed; if (Ed >= 1000) sunHours[k]++; }
      sumE[k] += E; mean += E;
      if (E >= target) hit[k]++;
      if (E < 100) under[k]++; else if (E <= 2000) useful[k]++; else over[k]++;
    }
    mean /= N;
    month[mo - 1].sum += mean; month[mo - 1].n++;
    const cell = profile[mo - 1][Math.min(23, Math.floor(clock))]; cell.sum += mean; cell.n++;
  }
  const occ = Math.max(1, occupied), da = Array.from(hit, (x) => x / occ), share = (a, f) => a.filter(f).length / N;
  const sDA = share(da, (x) => x * 100 >= daShare - 1e-9), ase = share(Array.from(sunHours), (x) => x > 250);
  const avg = (a) => a.reduce((s, x) => s + x, 0) / N;
  return {
    place, location: epw.location, occupiedHours: occupied, target, daShare, north, schedule: { from, to }, estimated: lux.estimated, sun,
    grid: { points: pts, da: Array.from(da), udi: Array.from(useful, (x) => x / occ), meanLux: Array.from(sumE, (x) => x / occ), sunHours: Array.from(sunHours) },
    da: { avg: avg(da), min: Math.min(...da), max: Math.max(...da) }, sDA, ase, udi: { useful: avg(Array.from(useful, (x) => x / occ)), under: avg(Array.from(under, (x) => x / occ)), over: avg(Array.from(over, (x) => x / occ)) },
    meanLux: avg(Array.from(sumE, (x) => x / occ)),
    monthly: month.map((m) => (m.n ? m.sum / m.n : null)), profile: profile.map((row) => row.map((c) => (c.n ? c.sum / c.n : null))),
    notes: ['note.annual', 'note.annual2'],
  };
}
