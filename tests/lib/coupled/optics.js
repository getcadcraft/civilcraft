/* SPDX-License-Identifier: Apache-2.0 */
/**
 * optics.js — sequential ray tracing of a lens system and a simple reflector (0.12 EC.10): paraxial data, exact rays, spot diagram and the
 * third-order (Seidel) aberration sums. Rotationally symmetric conic surfaces on one axis; the aperture stop is the first surface; the
 * object is at infinity. DOM-free, 64-bit numbers, lengths in millimetres. A calculation aid, not an approval.
 *
 * Sources:
 *  [W]  W. T. Welford, "Aberrations of Optical Systems", ch. 4 (finite ray tracing), ch. 8 (the Seidel sums).
 *  [K]  M. J. Kidger, "Fundamental Optical Design", ch. 3 (paraxial optics), ch. 6 (Seidel aberrations of surfaces and aspherics).
 *  [JW] F. A. Jenkins, H. E. White, "Fundamentals of Optics", 4th ed., ch. 9 (spherical aberration of a thin lens and its shape factor).
 *  [He] E. Hecht, "Optics", 4th ed., §5.2, §6.1 (thin and thick lenses), §5.4 (mirrors).
 * Sign rules: light starts towards +z; a radius is positive when the centre of curvature lies towards +z; after a mirror the index and the
 * following thicknesses are negative (the usual sequential rule [K ch. 3]).
 *
 * Paraxial trace (y, u) [K ch. 3]: n'u' = nu − y·(n' − n)·c;  y_next = y + u'·t.
 *  Focal length f' = −y_1/u'_k for a ray entering parallel to the axis; back focal distance = −y_k/u'_k.
 * Exact ray at a conic of curvature c and conic constant k (sag: z = c·r²/(1 + sqrt(1 − (1 + k)·c²·r²))): intersect the quadric
 *  c·(x² + y² + (1 + k)·z²) − 2z = 0, refract with the vector form of Snell's law [W ch. 4].
 * Seidel sums per surface [W ch. 8; K ch. 6], with A = n·(y·c + u), Ā = n·(ȳ·c + ū) for the marginal and chief rays, H = n·(ū·y − u·ȳ):
 *  S_I = −A²·y·Δ(u/n), S_II = −A·Ā·y·Δ(u/n), S_III = −Ā²·y·Δ(u/n), S_IV = −H²·c·Δ(1/n), S_V = −(Ā/A)·(H²·c·Δ(1/n) + Ā²·y·Δ(u/n));
 *  a conic adds a = k·c³·(n' − n): δS_I = a·y⁴, δS_II = a·y³·ȳ, δS_III = a·y²·ȳ², δS_V = a·y·ȳ³.
 *  Transverse ray error of the marginal ray at the paraxial image from spherical aberration alone: S_I/(2·n'·u').
 */

/** surfaces: [{ r (radius, 0 or Infinity = flat), t (to the next surface), n (index after; negative after a mirror), k (conic), mirror }]. */
const curv = (s) => (s.r && Number.isFinite(s.r) ? 1 / s.r : 0);

/** Paraxial trace of one ray. → { y: [at each surface], u: [after each surface], yImg (height on a plane `back` after the last surface) } */
export function paraxialRay(surfs, y0, u0, n0 = 1) {
  let y = y0, u = u0, n = n0; const ys = [], us = [], ns = [];
  surfs.forEach((s, i) => { const n2 = s.mirror ? -n : s.n; const u2 = (n * u - y * (n2 - n) * curv(s)) / n2; ys.push(y); us.push(u2); ns.push(n2); u = u2; n = n2; if (i + 1 < surfs.length) y += u * s.t; });
  return { y: ys, u: us, n: ns };
}
/** First-order data for an object at infinity: focal length, back focal distance, f-number for an entrance pupil radius `ap`. */
export function paraxial(surfs, ap = 1, n0 = 1) {
  const m = paraxialRay(surfs, 1, 0, n0), k = surfs.length - 1, uk = m.u[k], nk = m.n[k];
  const efl = -1 / uk, bfd = -m.y[k] / uk;
  return { efl, bfd, power: -uk * nk, fno: Math.abs(efl) / (2 * ap), principal2: bfd - efl, nLast: nk, uLast: uk * ap };
}

/** Trace one exact ray. start: point [x, y, z] on the first surface's vertex plane frame; dir: unit vector. → { ok, hits: [[x, y, z] global], end: { p, d } after the last surface } */
export function traceRay(surfs, start, dir, n0 = 1) {
  let p = start.slice(), d = dir.slice(), n = n0, z0 = 0; const hits = [];
  for (let i = 0; i < surfs.length; i++) {
    const s = surfs[i], c = curv(s), k = s.k || 0, q = [p[0], p[1], p[2] - z0];
    const A = c * (d[0] * d[0] + d[1] * d[1] + (1 + k) * d[2] * d[2]), B = 2 * (c * (q[0] * d[0] + q[1] * d[1] + (1 + k) * q[2] * d[2]) - d[2]), Cq = c * (q[0] * q[0] + q[1] * q[1] + (1 + k) * q[2] * q[2]) - 2 * q[2];
    const disc = B * B - 4 * A * Cq; if (disc < 0) return { ok: false, why: 'miss', at: i, hits };
    const root = Math.sqrt(disc), den = -B + (-B >= 0 ? root : -root); if (den === 0) return { ok: false, why: 'miss', at: i, hits };
    const sdist = 2 * Cq / den, h = [q[0] + sdist * d[0], q[1] + sdist * d[1], q[2] + sdist * d[2]];
    if (s.semi > 0 && Math.hypot(h[0], h[1]) > s.semi * (1 + 1e-9)) return { ok: false, why: 'clipped', at: i, hits };
    let N = [-c * h[0], -c * h[1], 1 - c * (1 + k) * h[2]]; const nl = Math.hypot(...N); N = N.map((v) => v / nl);
    let cosI = -(N[0] * d[0] + N[1] * d[1] + N[2] * d[2]); if (cosI < 0) { N = N.map((v) => -v); cosI = -cosI; }
    const n2 = s.mirror ? -n : s.n;
    if (s.mirror) d = [d[0] + 2 * cosI * N[0], d[1] + 2 * cosI * N[1], d[2] + 2 * cosI * N[2]];
    else { const mu = Math.abs(n / n2), sin2 = mu * mu * (1 - cosI * cosI); if (sin2 > 1) return { ok: false, why: 'tir', at: i, hits }; const f = mu * cosI - Math.sqrt(1 - sin2); d = [mu * d[0] + f * N[0], mu * d[1] + f * N[1], mu * d[2] + f * N[2]]; }
    p = [h[0], h[1], h[2] + z0]; hits.push(p.slice()); n = n2; z0 += s.t || 0;
  }
  return { ok: true, hits, end: { p, d }, zLast: z0 - (surfs[surfs.length - 1].t || 0) };
}
/** Where a traced ray meets the plane z = zPlane (global). */
export const atPlane = (end, zPlane) => { const s = (zPlane - end.p[2]) / end.d[2]; return [end.p[0] + s * end.d[0], end.p[1] + s * end.d[1]]; };

/** The Seidel sums for an entrance pupil radius `ap` and a field angle (degrees), stop at the first surface. */
export function seidel(surfs, ap, fieldDeg = 0, n0 = 1) {
  const ub = Math.tan(fieldDeg * Math.PI / 180), M = paraxialRay(surfs, ap, 0, n0), Cc = paraxialRay(surfs, 0, ub, n0);
  const sum = { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0 }, per = []; let n = n0, u = 0, ubar = ub;
  const H = n0 * (ub * ap - 0);
  surfs.forEach((s, i) => {
    const c = curv(s), y = M.y[i], yb = Cc.y[i], n2 = M.n[i], u2 = M.u[i], A = n * (y * c + u), Ab = n * (yb * c + ubar), dun = u2 / n2 - u / n, d1n = 1 / n2 - 1 / n, a = (s.k || 0) * c * c * c * (n2 - n);
    const p = { S1: -A * A * y * dun + a * y ** 4, S2: -A * Ab * y * dun + a * y ** 3 * yb, S3: -Ab * Ab * y * dun + a * y * y * yb * yb, S4: -H * H * c * d1n, S5: (Math.abs(A) > 1e-300 ? -(Ab / A) * (H * H * c * d1n + Ab * Ab * y * dun) : 0) + a * y * yb ** 3 };
    per.push(p); for (const key of Object.keys(sum)) sum[key] += p[key];
    n = n2; u = u2; ubar = Cc.u[i];
  });
  const k = surfs.length - 1, nu = M.n[k] * M.u[k];
  return { ...sum, per, H, nu, W040: sum.S1 / 8, W131: sum.S2 / 2, W222: sum.S3 / 2, W220: (sum.S3 + sum.S4) / 4, W311: sum.S5 / 2, tsa: sum.S1 / (2 * nu), coma: 3 * sum.S2 / (2 * nu), petzvalR: sum.S4 !== 0 ? -H * H / (M.n[k] * sum.S4) : Infinity };
}

/**
 * A bundle of parallel rays filling the entrance pupil (radius ap, at the first surface) at a field angle, to the image plane.
 * defocus moves the plane from the paraxial focus. → { pts: [[x, y] relative to the chief ray], rms, max, chief: [x, y], lost, rays, zImage, layout }
 */
export function spot(surfs, { ap, fieldDeg = 0, rings = 6, defocus = 0, n0 = 1 }) {
  const px = paraxial(surfs, ap, n0), th = fieldDeg * Math.PI / 180, dir = [0, Math.sin(th), Math.cos(th)], zLast = surfs.slice(0, -1).reduce((s, x) => s + (x.t || 0), 0), zImg = zLast + px.bfd + defocus;
  // rays start on a plane through the first vertex, perpendicular to the axis; walk each back along its direction so it starts clear of the surface
  const launch = (x, y) => { const back = Math.abs(ap) * 4 + 1; return traceRay(surfs, [x - dir[0] * back, y - dir[1] * back, -dir[2] * back], dir, n0); };
  const chief = launch(0, 0); if (!chief.ok) return { pts: [], rms: NaN, max: NaN, lost: 1, rays: 1, zImage: zImg, layout: [], paraxial: px };
  const c0 = atPlane(chief.end, zImg), pts = [], layout = []; let lost = 0, rays = 0;
  for (let r = 0; r <= rings; r++) { const m = r === 0 ? 1 : 6 * r; for (let j = 0; j < m; j++) { const a = 2 * Math.PI * j / m, x = ap * r / rings * Math.cos(a), y = ap * r / rings * Math.sin(a); rays++; const t = launch(x, y); if (!t.ok) { lost++; continue; } const q = atPlane(t.end, zImg); pts.push([q[0] - c0[0], q[1] - c0[1]]); } }
  for (const f of [-1, -0.5, 0, 0.5, 1]) { const t = launch(0, ap * f); if (t.ok) { const q = atPlane(t.end, zImg); layout.push([[-Math.abs(ap) * 1.5, ap * f - Math.abs(ap) * 1.5 * Math.tan(th)], ...t.hits.map((h) => [h[2], h[1]]), [zImg, q[1]]]); } }
  const cx = pts.reduce((s, p) => s + p[0], 0) / (pts.length || 1), cy = pts.reduce((s, p) => s + p[1], 0) / (pts.length || 1);
  let sq = 0, mx = 0; for (const p of pts) { const d2 = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; sq += d2; mx = Math.max(mx, Math.sqrt(d2)); }
  return { pts, rms: Math.sqrt(sq / (pts.length || 1)), max: mx, centroid: [cx, cy], chief: c0, lost, rays, zImage: zImg, layout, paraxial: px };
}
/** The marginal ray's height on the paraxial image plane (the transverse spherical aberration) and where it crosses the axis. */
export function marginal(surfs, ap, n0 = 1) {
  const px = paraxial(surfs, ap, n0), zLast = surfs.slice(0, -1).reduce((s, x) => s + (x.t || 0), 0), t = traceRay(surfs, [0, ap, -Math.abs(ap) * 4 - 1], [0, 0, 1], n0);
  if (!t.ok) return { ok: false };
  const zCross = t.end.p[2] - t.end.p[1] * t.end.d[2] / t.end.d[1];
  return { ok: true, tsa: atPlane(t.end, zLast + px.bfd)[1], lsa: zCross - (zLast + px.bfd), zCross, zParaxial: zLast + px.bfd };
}
/** The outline of each surface for a drawing: [[z, y] …] from −semi to +semi. */
export function outline(surfs, semi) {
  let z0 = 0; const out = [];
  for (const s of surfs) { const c = curv(s), k = s.k || 0, h = s.semi > 0 ? s.semi : semi, pts = []; for (let i = -12; i <= 12; i++) { const y = h * i / 12, root = 1 - (1 + k) * c * c * y * y; pts.push([z0 + (root > 0 ? c * y * y / (1 + Math.sqrt(root)) : 0), y]); } out.push(pts); z0 += s.t || 0; }
  return out;
}

/** Thin-lens closed forms used as checks. Lensmaker's formula for a thick lens [He §6.1]: 1/f = (n − 1)·(1/R1 − 1/R2 + (n − 1)·d/(n·R1·R2)). */
export const lensmaker = (n, r1, r2, d = 0) => 1 / ((n - 1) * ((r1 && Number.isFinite(r1) ? 1 / r1 : 0) - (r2 && Number.isFinite(r2) ? 1 / r2 : 0) + (n - 1) * d / (n * (r1 || Infinity) * (r2 || Infinity))));
/**
 * Longitudinal spherical aberration of a thin lens in air, object at infinity, ray height h [JW ch. 9]:
 *  LSA = −(h²/(8·f))·(1/(n·(n − 1)))·((n + 2)/(n − 1)·q² − 4·(n + 1)·q + (3n + 2)·(n − 1) + n³/(n − 1)),  shape factor q = (R2 + R1)/(R2 − R1).
 * For n = 1.5 this gives −1.17·h²/f for a plano-convex lens with the curved side first (q = 1) and −4.5·h²/f the other way round (q = −1).
 */
export const thinLensLSA = (n, q, f, h) => -(h * h / (8 * f)) / (n * (n - 1)) * ((n + 2) / (n - 1) * q * q - 4 * (n + 1) * q + (3 * n + 2) * (n - 1) + n * n * n / (n - 1));
/** A concave spherical mirror of radius R, ray parallel to the axis at height h: it crosses the axis R/(2·cos θ) from the centre of curvature, sin θ = h/R (plain geometry of the reflection [He §5.4]). */
export const sphereMirrorCross = (R, h) => Math.abs(R) / (2 * Math.cos(Math.asin(h / Math.abs(R))));
