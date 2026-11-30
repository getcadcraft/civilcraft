/* SPDX-License-Identifier: Apache-2.0 */
/**
 * climate.js — the weather side of the European loads engine (0.12 SU.1979). Host-free, 64-bit throughout (Float64Array, no 32-bit step).
 *
 *   readYear(text) → { ok, error?, place: { name, region, country, source, wmo, lat, lon, tz, elev }, period: { years, label }, startDay (0 = Monday … 6),
 *       n: 8760, month, day, hour (1…24, the hour ENDING then), tdb °C, tdp °C | NaN, rh % | NaN, p Pa, dni, dhi W/m² (mean of the hour) }
 *       An EnergyPlus weather file (.epw). REFUSED, never filled in, when it has not exactly a year of hours (a 29 February is dropped), or a missing
 *       dry-bulb temperature or sun figure. Missing humidity is allowed (NaN): the latent calculation then says it cannot run.
 *   sunVector(lat, lon, tz, doy, clock) → [east, north, up]   clock = local standard time in hours; Spencer's (1971) series for the declination and the
 *       equation of time
 *   tilted(year, azimuth°, tilt°, { albedo }) → { dir, dif, gnd: Float64Array(n) }   W/m² on a surface (azimuth clockwise from north, tilt 0 = facing up,
 *       90 = upright): the direct beam, the sky's diffuse light by the Perez et al. (1990) anisotropic model (circumsolar and horizon parts included in
 *       `dif`), and the light thrown back by the ground. The sun is taken at the middle of each hour.
 *   design(year) → { winter996, winter99, summer004, summer01, mean, monthly[12], range (mean daily range of the hottest month) }   read from the hours
 *       themselves: the dry-bulb temperature exceeded for 99.6 % / 99 % of the year's hours and the one exceeded for 0.4 % / 1 %. These are the FILE's
 *       figures, not a national annex's design temperature: the panel says so and lets the designer type the annex value.
 *   humidityRatio(tdp, p) kg/kg (Magnus form over water) · satRatio(t, p) · hottestDay(year) → { doy, start (hour index), max }
 */
const D2R = Math.PI / 180;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export function readYear(text) {
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const head = (lines[0] || '').split(',');
  if (head[0] !== 'LOCATION' || head.length < 10) return { ok: false, error: 'not-epw' };
  const num = (s) => { const x = Number(String(s ?? '').trim()); return Number.isFinite(x) ? x : NaN; };
  const place = { name: head[1].trim(), region: head[2].trim(), country: head[3].trim(), source: head[4].trim(), wmo: head[5].trim(), lat: num(head[6]), lon: num(head[7]), tz: num(head[8]), elev: num(head[9]) };
  if (!(Math.abs(place.lat) <= 90) || !(Math.abs(place.lon) <= 180) || !(Math.abs(place.tz) <= 14)) return { ok: false, error: 'bad-place' };
  let first = -1, startDay = 0;
  for (let i = 1; i < Math.min(lines.length, 40); i++) {
    if (/^DATA PERIODS/i.test(lines[i])) { const c = lines[i].split(','); const d = DAYS.indexOf(String(c[4] || '').trim().toLowerCase()); if (d >= 0) startDay = d; first = i + 1; break; }
  }
  if (first < 0) return { ok: false, error: 'not-epw' };
  const rows = [];
  for (let i = first; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const c = lines[i].split(',');
    if (c.length < 16) return { ok: false, error: 'short-row', line: i + 1 };
    const mo = num(c[1]), dy = num(c[2]);
    if (mo === 2 && dy === 29) continue;
    rows.push(c);
  }
  if (rows.length !== 8760) return { ok: false, error: 'not-a-year', hours: rows.length };
  const n = 8760, F = () => new Float64Array(n);
  const y = { ok: true, place, startDay, n, month: new Uint8Array(n), day: new Uint8Array(n), hour: new Uint8Array(n), tdb: F(), tdp: F(), rh: F(), p: F(), dni: F(), dhi: F() };
  const years = new Set();
  for (let i = 0; i < n; i++) {
    const c = rows[i];
    years.add(num(c[0]));
    y.month[i] = num(c[1]); y.day[i] = num(c[2]); y.hour[i] = num(c[3]);
    const tdb = num(c[6]), tdp = num(c[7]), rh = num(c[8]), p = num(c[9]), dni = num(c[14]), dhi = num(c[15]);
    if (!(tdb > -90 && tdb < 70)) return { ok: false, error: 'missing-temperature', hour: i + 1 };
    if (!(dni >= 0 && dni < 9999) || !(dhi >= 0 && dhi < 9999)) return { ok: false, error: 'missing-sun', hour: i + 1 };
    y.tdb[i] = tdb; y.dni[i] = dni; y.dhi[i] = dhi;
    y.p[i] = p > 30000 && p < 120000 ? p : 101325 * Math.pow(1 - 2.25577e-5 * (Number.isFinite(place.elev) ? place.elev : 0), 5.2559);
    y.rh[i] = rh >= 0 && rh <= 110 ? rh : NaN;
    y.tdp[i] = tdp > -90 && tdp < 70 ? tdp : (Number.isFinite(y.rh[i]) && y.rh[i] > 0 ? dewFromRh(tdb, y.rh[i]) : NaN);
  }
  const ys = [...years].filter(Number.isFinite).sort((a, b) => a - b);
  y.period = { years: ys, label: ys.length ? (ys[0] === ys[ys.length - 1] ? String(ys[0]) : ys[0] + '–' + ys[ys.length - 1]) : '' };
  return y;
}

const satP = (t) => 610.94 * Math.exp((17.625 * t) / (t + 243.04));   // Pa, Magnus (Alduchov and Eskridge 1996 coefficients)
function dewFromRh(t, rh) { const g = Math.log(rh / 100) + (17.625 * t) / (243.04 + t); return (243.04 * g) / (17.625 - g); }
/** Humidity ratio (kg of water per kg of dry air) of air whose dew point is tdp at pressure p. */
export function humidityRatio(tdp, p) { const pw = satP(tdp); return (0.621945 * pw) / (p - pw); }
/** Humidity ratio of saturated air at t and p. */
export const satRatio = (t, p) => humidityRatio(t, p);

/** Day of the year (1…365) of a month and day in a year without 29 February. */
export function dayOfYear(month, day) { let d = day; for (let m = 1; m < month; m++) d += MONTH_DAYS[m - 1]; return d; }

export function sunVector(lat, lon, tz, doy, clock) {
  const B = (2 * Math.PI * (doy - 1)) / 365;
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(B) - 0.032077 * Math.sin(B) - 0.014615 * Math.cos(2 * B) - 0.040849 * Math.sin(2 * B));   // minutes
  const dec = 0.006918 - 0.399912 * Math.cos(B) + 0.070257 * Math.sin(B) - 0.006758 * Math.cos(2 * B) + 0.000907 * Math.sin(2 * B) - 0.002697 * Math.cos(3 * B) + 0.00148 * Math.sin(3 * B);
  const solar = clock + (lon - 15 * tz) / 15 + eot / 60;
  const w = (solar - 12) * 15 * D2R, phi = lat * D2R;
  return [-Math.cos(dec) * Math.sin(w), Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(w), Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(w)];
}

// Perez, Ineichen, Seals, Michalsky and Stewart (1990), Solar Energy 44(5): the eight clearness bins and their six coefficients each.
const PEREZ_EPS = [1.065, 1.23, 1.5, 1.95, 2.8, 4.5, 6.2];
const PEREZ = [
  [-0.008, 0.588, -0.062, -0.060, 0.072, -0.022], [0.130, 0.683, -0.151, -0.019, 0.066, -0.029], [0.330, 0.487, -0.221, 0.055, -0.064, -0.026], [0.568, 0.187, -0.295, 0.109, -0.152, -0.014],
  [0.873, -0.392, -0.362, 0.226, -0.462, 0.001], [1.132, -1.237, -0.412, 0.288, -0.823, 0.056], [1.060, -1.600, -0.359, 0.264, -1.127, 0.131], [0.678, -0.327, -0.250, 0.156, -1.377, 0.251],
];
const SOLAR_CONSTANT = 1367;   // W/m²

/** One hour's light on a surface. sun = [east, north, up]; n = the surface's outward normal the same way; cosTilt = n's up part. */
export function tiltedHour(dni, dhi, sun, n, doy, albedo = 0.2) {
  const cosZ = sun[2], cosT = n[2], sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
  const gnd = albedo * (dni * Math.max(0, cosZ) + dhi) * (1 - cosT) / 2;
  if (!(dhi > 0)) return { dir: cosZ > 0 ? dni * Math.max(0, sun[0] * n[0] + sun[1] * n[1] + sun[2] * n[2]) : 0, dif: 0, gnd };
  if (cosZ <= 0.001) return { dir: 0, dif: dhi * (1 + cosT) / 2, gnd };
  const cosI = Math.max(0, sun[0] * n[0] + sun[1] * n[1] + sun[2] * n[2]);
  const z = Math.acos(Math.min(1, cosZ)), zDeg = z / D2R;
  const eps = ((dhi + dni) / dhi + 1.041 * z * z * z) / (1 + 1.041 * z * z * z);
  const airMass = 1 / (cosZ + 0.50572 * Math.pow(96.07995 - zDeg, -1.6364));
  const ext = SOLAR_CONSTANT * (1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365));
  const delta = (airMass * dhi) / ext;
  let bin = 0;
  while (bin < 7 && eps >= PEREZ_EPS[bin]) bin++;
  const f = PEREZ[bin];
  const F1 = Math.max(0, f[0] + f[1] * delta + f[2] * z), F2 = f[3] + f[4] * delta + f[5] * z;
  const dif = Math.max(0, dhi * ((1 - F1) * (1 + cosT) / 2 + F1 * cosI / Math.max(Math.cos(85 * D2R), cosZ) + F2 * sinT));
  return { dir: dni * cosI, dif, gnd };
}

/** The outward normal [east, north, up] of a surface: azimuth clockwise from north, tilt 0 = facing up, 90 = upright, 180 = facing down. */
export function normalOf(azimuth, tilt) { const a = azimuth * D2R, b = tilt * D2R; return [Math.sin(b) * Math.sin(a), Math.sin(b) * Math.cos(a), Math.cos(b)]; }

export function tilted(year, azimuth, tilt, { albedo = 0.2 } = {}) {
  const n = year.n, out = { dir: new Float64Array(n), dif: new Float64Array(n), gnd: new Float64Array(n) }, nv = normalOf(azimuth, tilt);
  const { lat, lon, tz } = year.place;
  for (let i = 0; i < n; i++) {
    if (!(year.dni[i] > 0) && !(year.dhi[i] > 0)) continue;
    const doy = dayOfYear(year.month[i], year.day[i]);
    const r = tiltedHour(year.dni[i], year.dhi[i], sunVector(lat, lon, tz, doy, year.hour[i] - 0.5), nv, doy, albedo);
    out.dir[i] = r.dir; out.dif[i] = r.dif; out.gnd[i] = r.gnd;
  }
  return out;
}

export function design(year) {
  const s = Float64Array.from(year.tdb).sort();
  const at = (q) => { const x = q * (s.length - 1), lo = Math.floor(x), hi = Math.ceil(x); return s[lo] + (s[hi] - s[lo]) * (x - lo); };
  let sum = 0;
  const mSum = new Float64Array(12), mN = new Float64Array(12);
  for (let i = 0; i < year.n; i++) { sum += year.tdb[i]; mSum[year.month[i] - 1] += year.tdb[i]; mN[year.month[i] - 1]++; }
  const monthly = Array.from(mSum, (v, k) => (mN[k] ? v / mN[k] : NaN));
  const hot = monthly.indexOf(Math.max(...monthly));
  let rSum = 0, rN = 0;
  for (let i = 0; i + 23 < year.n; i += 24) {
    if (year.month[i] - 1 !== hot) continue;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 24; k++) { lo = Math.min(lo, year.tdb[i + k]); hi = Math.max(hi, year.tdb[i + k]); }
    rSum += hi - lo; rN++;
  }
  return { winter996: at(0.004), winter99: at(0.01), summer004: at(0.996), summer01: at(0.99), mean: sum / year.n, monthly, range: rN ? rSum / rN : NaN };
}

/** The day of the file with the highest dry-bulb temperature (the first, on a tie): where it starts and its peak. */
export function hottestDay(year) {
  let best = 0, max = -Infinity;
  for (let i = 0; i < year.n; i++) if (year.tdb[i] > max) { max = year.tdb[i]; best = i; }
  const start = Math.floor(best / 24) * 24;
  return { start, doy: dayOfYear(year.month[start], year.day[start]), max, month: year.month[start], day: year.day[start] };
}

/** "21 Jul 15:00–16:00" pieces of an hour index: { month, day, from, to } (the hour runs from `from` to `to`, local standard time). */
export function stamp(year, i) { return { month: year.month[i], day: year.day[i], from: year.hour[i] - 1, to: year.hour[i] }; }
