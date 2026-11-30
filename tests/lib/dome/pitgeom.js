/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pitgeom.js — the few shell lines the design checks and the service penetrations stand on (0.12.1 DOME.13, lane pitfalls). Host-free; millimetres; the dome's own axes
 * (z = 0 the floor, a stem wall below the dome's springline).
 *
 * Only for a ROUND plan (a sphere or an ellipse, no joined domes): the outside face (the form), the inside face of the concrete and the radius of each at any height,
 * made from the same meridian and offsets build.js uses, so a radius here is the radius the build has. Anything else (oval, long, joined, ring) gets `null`: the checks
 * that need a position then say so instead of guessing.
 */
import { innerSection } from './freebuild.js';
import { meridian, offsetCurve, thicknessAt, radiusAt, radiusAtUpper } from './geometry.js';

/** Is this design a round plan these lines can describe? */
export const roundPlan = (d) => (d.shape === 'sphere' || d.shape === 'ellipse') && (!d.plan || d.plan === 'round') && !(Array.isArray(d.joined) && d.joined.length);

/**
 * The lines of a round dome. → { hs, a, floorR (the inside radius at the floor), crown (height of the inside face at the crown), tall, form: [[r, z]…] from the floor up,
 * inner: [[r, z]…] likewise, radiusIn(z), radiusOut(z), formAt(z) → { r, nr, nz } (the outward normal in the (r, z) plane), leanDeg(z) (the angle the outside face makes with the
 * vertical at height z) } or null.
 */
export function shellLines(d, n = 512) {
  if (!roundPlan(d)) return null;
  const m = meridian(d), hs = d.stem || 0, a = d.diameter / 2, tb = d.shell + d.thicken, tf = d.foam, tall = !!m.tall;
  const lift = (pts) => pts.map(([r, z]) => [r, z + hs]);
  const formC = offsetCurve(m, 0, n), inC = offsetCurve(m, (z) => tf + thicknessAt(d, z), n);
  const form = [...(hs > 0 ? [[a, 0]] : []), ...lift(formC)];
  const floorR = hs > 0 ? a - tf - tb : radiusAt(inC, 0);
  const inner = [[floorR, hs], ...lift(inC.filter((p) => p[1] > 0))];
  const crown = hs + d.height - tf - d.shell;
  const rad = (curve, z) => (tall ? radiusAtUpper(curve, z) : radiusAt(curve, z));
  const radiusIn = (z) => (z <= hs ? floorR : z >= crown ? 0 : rad(inner, z));
  const radiusOut = (z) => (z <= 0 ? form[0][0] : z >= hs + d.height ? 0 : rad(form, z));
  const formAt = (z) => {
    const zz = Math.min(Math.max(z, 0), hs + d.height - 1e-6);
    for (let i = 1; i < form.length; i++) {
      const p = form[i - 1], q = form[i];
      if (zz <= q[1] + 1e-9 && !(q[1] === p[1] && q[0] === p[0])) {
        const f = q[1] === p[1] ? 0 : (zz - p[1]) / (q[1] - p[1]), dr = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dr, dz) || 1;
        return { r: p[0] + f * dr, nr: dz / len, nz: -dr / len };
      }
    }
    return { r: 0, nr: 0, nz: 1 };
  };
  const leanDeg = (z) => { const f = formAt(z); return (Math.atan2(f.nz, Math.abs(f.nr)) * 180) / Math.PI; };   // the normal's height angle = the face's lean from the vertical
  return { hs, a, floorR, crown, tall, form, inner, radiusIn, radiusOut, formAt, leanDeg, top: hs + d.height };
}

/** A point on the outside face at height z and azimuth az (degrees from +x): { x, y, z, nx, ny, nz (the outward normal), r }. null on a plan the lines do not describe. */
export function facePoint(lines, az, z) {
  if (!lines) return null;
  const f = lines.formAt(z), t = (az * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return { x: f.r * c, y: f.r * s, z, nx: f.nr * c, ny: f.nr * s, nz: f.nz, r: f.r };
}

/**
 * 0.12.1 DOME.35: the same question for an OVAL or LONG plan (one dome, no ring, no joined domes), from the real plan outline: the inside face of the concrete cut at height z
 * (freebuild.js `innerSection`), the ray from the plan's centre at azimuth az hit against it, and the outside face found by moving out along that edge's plan normal by foam +
 * concrete there. The normal is HORIZONTAL (nz = 0): on a leaning face the true normal tilts up, so a sleeve is drawn level (said in the panel). null when the plan is not one of these
 * or z is at or above the crown. → { x, y, z, nx, ny, nz: 0, r (the outside radius at that azimuth), rIn, free: true }
 */
export function freeFacePoint(d, built, az, z) {
  const infos = built && built.layout && built.layout.infos;
  if (d.shape === 'torus' || !infos || infos.length !== 1 || roundPlan(d)) return null;
  const poly = innerSection(infos[0], Math.max(z, 0) + 1e-3, 360);
  if (!poly || poly.length < 3) return null;
  const t = (az * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), n = poly.length;
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], den = c * ey - s * ex;
    if (Math.abs(den) < 1e-12) continue;
    const uu = -(c * a[1] - s * a[0]) / den, rr = (a[0] + uu * ex) * c + (a[1] + uu * ey) * s;
    if (uu >= -1e-9 && uu <= 1 + 1e-9 && rr > 0 && (!best || rr > best.r)) { const h = Math.hypot(ex, ey) || 1; best = { r: rr, nx: ey / h, ny: -ex / h }; }
  }
  if (!best) return null;
  const hs = d.stem || 0, tb = d.shell + (d.thicken || 0) * (1 - Math.min(1, Math.max(0, (z - hs) / d.height))), off = d.foam + tb;
  let nx = best.nx, ny = best.ny; if (nx * c + ny * s < 0) { nx = -nx; ny = -ny; }
  const x = best.r * c + off * nx, y = best.r * s + off * ny;
  return { x, y, z, nx, ny, nz: 0, r: Math.hypot(x, y), rIn: best.r, free: true };
}
