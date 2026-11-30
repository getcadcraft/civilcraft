/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geo.js — distances on the WGS84 ellipsoid and a local map projection for the fiber inventory (0.12 EC.3.2). DOM-free, 64-bit numbers.
 *
 *   vincenty(lat1, lon1, lat2, lon2) → { m, converged }   inverse geodesic, T. Vincenty, "Direct and inverse solutions of geodesics on the ellipsoid with
 *                     application of nested equations", Survey Review 23(176), 1975, 88-93 (public domain method). Falls back to the haversine figure for
 *                     near-antipodal points where the iteration does not settle (converged: false).
 *   haversine(lat1, lon1, lat2, lon2) → m  on a sphere of the mean radius 6371008.8 m
 *   pathMeters(points: [[lat, lon]…]) → m   sum of geodesics
 *   localProject(lat, lon, lat0, lon0) → { x, y } m east / north of the origin (equirectangular on the ellipsoid's local radii; good for a few km, shown on the map as such)
 *   meridianArc(lat1, lat2) → m   by Simpson integration of the meridian radius of curvature (an independent check of vincenty along a meridian)
 */
export const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
const rad = (d) => (d * Math.PI) / 180;

export function vincenty(lat1, lon1, lat2, lon2) {
  const { a, f } = WGS84, b = (1 - f) * a;
  if (lat1 === lat2 && lon1 === lon2) return { m: 0, converged: true };
  const L = rad(lon2 - lon1), U1 = Math.atan((1 - f) * Math.tan(rad(lat1))), U2 = Math.atan((1 - f) * Math.tan(rad(lat2)));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let lam = L, converged = false, sS, cS, sigma, cos2a, c2sm;
  for (let i = 0; i < 200; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam);
    sS = Math.hypot(cU2 * sl, cU1 * sU2 - sU1 * cU2 * cl);
    if (sS === 0) return { m: 0, converged: true };
    cS = sU1 * sU2 + cU1 * cU2 * cl;
    sigma = Math.atan2(sS, cS);
    const sa = (cU1 * cU2 * sl) / sS;
    cos2a = 1 - sa * sa;
    c2sm = cos2a === 0 ? 0 : cS - (2 * sU1 * sU2) / cos2a;
    const C = (f / 16) * cos2a * (4 + f * (4 - 3 * cos2a));
    const prev = lam;
    lam = L + (1 - C) * f * sa * (sigma + C * sS * (c2sm + C * cS * (-1 + 2 * c2sm * c2sm)));
    if (Math.abs(lam - prev) < 1e-12) { converged = true; break; }
  }
  if (!converged) return { m: haversine(lat1, lon1, lat2, lon2), converged: false };
  const u2 = (cos2a * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = B * sS * (c2sm + (B / 4) * (cS * (-1 + 2 * c2sm * c2sm) - (B / 6) * c2sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2sm * c2sm)));
  return { m: b * A * (sigma - ds), converged: true };
}
export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371008.8, p1 = rad(lat1), p2 = rad(lat2), dp = p2 - p1, dl = rad(lon2 - lon1);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function pathMeters(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += vincenty(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]).m; return s; }

export function localProject(lat, lon, lat0, lon0) {
  const { a, f } = WGS84, e2 = f * (2 - f), p0 = rad(lat0), s = Math.sin(p0), w = 1 - e2 * s * s;
  const N = a / Math.sqrt(w), M = (a * (1 - e2)) / (w * Math.sqrt(w));
  return { x: rad(lon - lon0) * N * Math.cos(p0), y: rad(lat - lat0) * M };
}
export function meridianArc(lat1, lat2, steps = 2000) {
  const { a, f } = WGS84, e2 = f * (2 - f), M = (p) => (a * (1 - e2)) / (1 - e2 * Math.sin(p) ** 2) ** 1.5;
  const p1 = rad(lat1), p2 = rad(lat2), h = (p2 - p1) / steps;
  let s = M(p1) + M(p2);
  for (let i = 1; i < steps; i++) s += (i % 2 ? 4 : 2) * M(p1 + i * h);
  return Math.abs((s * h) / 3);
}
