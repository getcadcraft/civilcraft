/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface.js — the general builder's surfaces (0.12 DOME.7, lane free-shapes). Host-free; millimetres.
 *
 * A UNIT is one dome form: a round dome (a revolved meridian), a LONG form (two half domes with a straight vault of the same section between them: a
 * sweep of the meridian along a stadium-shaped path) or an OVAL form (half an ellipsoid with three axes). Each has two PARTS: the stem wall below the
 * springline (a vertical wall of the same plan) and the dome above it. A part is a parametric surface P(u, s) with the OUTWARD unit normal N(u, s):
 * u runs once round the plan (counter-clockwise from above), s from the base (0) to the crown (1) (for the stem: from the floor to the springline).
 * Seen from outside, (u right, s up) is counter-clockwise, so P_u x P_s points out.
 *
 * Sweep family (round, long): P = centre + spine(u) + r(s) nu(u) in plan, z = z(s); N = (nr nu, nz) where (r, z, nr, nz) is the meridian's point(s)
 * (geometry.js) and nu(u) the outward plan direction (the spine is a point for a round dome, a segment for the long form). Oval: x = a cos t cos psi,
 * y = b cos t sin psi, z = H sin t (t = s pi / 2), N = grad f / |grad f| with f = x²/a² + y²/b² + z²/H².
 *
 * LAYERS are offsets along the normal: X(u, s) = P - o(z) N with the depth o a function of the form's height above the springline (so the shell is
 * thicker toward the base, as in the revolved engine). For a parallel surface this is exact (Steiner: dA(o) = (1 - o k1)(1 - o k2) dA). Where an
 * inside surface would pass below the floor (a sphere that is less than a half sphere leans in at its base), its rows are carried to the floor and
 * collapse onto the ring where it meets the floor: that is the horizontal cut of the revolved engine (clipZ), `scut`.
 *
 * A DOMAIN is the part of the (u, s) grid that a mask function keeps: g(u, s) >= 0. Each grid triangle is clipped against the zero line of g, the
 * crossing found by bisection on the grid edge (not a stair-stepped edge); the boundary of the domain (the zero line, the floor row, and for a stem the
 * top row) is returned as directed edges (the kept side on the left) so that a layer solid can be closed by ruled strips between its two surfaces.
 * Every layer of a part shares ONE domain, so they cut at the same place. The strips run along the normal, which is the small approximation at a seam
 * or an opening: the exact cut would follow the other dome's (or the opening's) own surface; the two differ by a sliver of the order of
 * (thickness)² x (cut length).
 */
import { meridian } from './geometry.js';

export const TAU = 2 * Math.PI;
/**
 * An allocation-free meridian point (the same formulas as geometry.js `meridian(d).point(s)`): fills o = [r, z, nr, nz]. The build evaluates the meridian
 * millions of times; the object that point(s) returns was a third of the garbage.
 */
function meridianInto(m) {
  if (m.shape === 'sphere') {
    const R = m.R, H = m.H, phi0 = m.phiBase, tall = !!m.tall, dz = R - H;
    return (s, o) => { const ss = tall ? Math.min(1, s) : Math.min(1, Math.max(0, s)), phi = Math.min(Math.PI - 1e-9, phi0 * (1 - ss)), nr = Math.sin(phi), nz = Math.cos(phi); o[0] = R * nr; o[1] = R * nz - dz; o[2] = nr; o[3] = nz; };
  }
  if (m.shape === 'ellipse') {
    const a = m.a, H = m.H;
    return (s, o) => { const u = (Math.min(1, Math.max(0, s)) * Math.PI) / 2, cu = Math.cos(u), su = Math.sin(u), n = h2(H * cu, a * su); o[0] = a * cu; o[1] = H * su; o[2] = (H * cu) / n; o[3] = (a * su) / n; };
  }
  return (s, o) => { const q = m.point(s); o[0] = q.r; o[1] = q.z; o[2] = q.nr; o[3] = q.nz; };
}
/** sqrt of a sum of squares: Math.hypot guards against overflow at a cost the build cannot afford (called millions of times; every figure is a few metres) */
const h2 = (a, b) => Math.sqrt(a * a + b * b), h3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const _fg = new Float64Array(4);
/**
 * The Lagrange multiplier t of the nearest point of an ellipse (n = 2: semi-axes a0, a1) or an ellipsoid (n = 3: a0, a1, a2) to the point (p0, p1, p2) of the first octant: the
 * root of h(t) = sum (a_i p_i / (a_i² + t))² - 1, convex and decreasing for t > -min a_i² (nearest point q_i = a_i² p_i / (a_i² + t)). Newton from t = 0 (the point is near the
 * surface), kept inside a bracket [lo, hi] that every evaluation narrows, bisection when a step leaves it. NaN when h has no root above -min a_i² (a point on an axis
 * deep inside). Written without closures: it is called for every vertex near a seam.
 */
function ellipseT(n, a0, a1, a2, p0, p1, p2, t0) {
  const m0 = a0 * a0, m1 = a1 * a1, m2 = n === 3 ? a2 * a2 : Infinity, w0 = a0 * p0, w1 = a1 * p1, w2 = n === 3 ? a2 * p2 : 0;
  const amin = Math.min(m0, m1, m2);
  if ((w0 === 0 && m0 === amin) || (w1 === 0 && m1 === amin) || (n === 3 && w2 === 0 && m2 === amin)) {
    // the smallest axis' own coordinate is zero: h stays finite at -amin; a root exists only when h(-amin) > 0 there
    const e0 = m0 === amin ? 0 : w0 / (m0 - amin), e1 = m1 === amin ? 0 : w1 / (m1 - amin), e2 = n === 3 ? (m2 === amin ? 0 : w2 / (m2 - amin)) : 0;
    if (!(e0 * e0 + e1 * e1 + e2 * e2 > 1)) return NaN;
  }
  const sq = Math.sqrt(n);
  let lo = -amin * (1 - 1e-12), hi = Math.max(w0 * sq - m0, w1 * sq - m1, n === 3 ? w2 * sq - m2 : -Infinity), t = t0;
  if (!(hi > lo)) hi = lo + 1;
  if (t < lo) t = lo; else if (t > hi) t = hi;
  for (let it = 0; it < 100; it++) {
    const d0 = m0 + t, d1 = m1 + t, d2 = n === 3 ? m2 + t : 1, e0 = w0 / d0, e1 = w1 / d1, e2 = n === 3 ? w2 / d2 : 0;
    const f = e0 * e0 + e1 * e1 + e2 * e2 - 1;
    if (f > 0) lo = t; else hi = t;
    const step = t + f / (2 * (e0 * e0 / d0 + e1 * e1 / d1 + e2 * e2 / d2));   // Newton: t - f / h'(t), h' = -2 sum e_i² / d_i
    if (Math.abs(f) < 1e-9 && step > lo && step < hi) return step;   // (quadratic convergence: one more step from |h| < 1e-9 leaves about 1e-18, past round-off, with no further evaluation)
    const nt = step > lo && step < hi ? step : 0.5 * (lo + hi);
    if (Math.abs(nt - t) < 1e-14 * (1 + Math.abs(t)) || hi - lo < 1e-14 * (1 + Math.abs(t))) return nt;
    t = nt;
  }
  return t;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * One dome form. o = { kind: 'round' | 'oval' | 'long', cx, cy (plan position of its centre), a (the base radius, or the long semi-axis of an oval),
 * b (the short semi-axis of an oval), straight (long form: the length of the vault), H (rise of the form above the springline), hs (stem height),
 * shape: 'sphere' | 'ellipse' (the meridian of a round or long form) }.
 */
export function makeUnit(o) {
  const kind = o.kind || 'round', a = o.a, b = kind === 'oval' ? o.b : o.a, S = kind === 'long' ? Math.max(0, o.straight || 0) : 0, H = o.H, hs = o.hs || 0, cx = o.cx || 0, cy = o.cy || 0;
  const shape = o.shape === 'ellipse' ? 'ellipse' : 'sphere';
  const m = kind === 'oval' ? null : meridian({ shape, diameter: 2 * a, height: H });
  const W1 = Math.PI * a, W = 2 * W1 + 2 * S, f1 = W1 / W, f2 = S / W;
  const brk = [0, f1, f1 + f2, 2 * f1 + f2, 1];
  /** The plan at u: the spine point and the outward plan direction (sweep kinds). */
  function plan(u) {
    u = u - Math.floor(u);
    if (kind === 'round') { const p = TAU * u; return [0, 0, Math.cos(p), Math.sin(p)]; }
    let k = 3; while (k > 0 && u < brk[k]) k--;
    const t = f2 > 0 || k % 2 === 0 ? (u - brk[k]) / (brk[k + 1] - brk[k] || 1) : 0;
    if (k === 0) { const p = -Math.PI / 2 + Math.PI * t; return [S / 2, 0, Math.cos(p), Math.sin(p)]; }
    if (k === 1) return [S / 2 - S * t, 0, 0, 1];
    if (k === 2) { const p = Math.PI / 2 + Math.PI * t; return [-S / 2, 0, Math.cos(p), Math.sin(p)]; }
    return [-S / 2 + S * t, 0, 0, -1];
  }
  const mInto = m ? meridianInto(m) : null, _pl = new Float64Array(4);
  /** plan(u) without allocating: fills o = [spine x, spine y, nu x, nu y]. */
  function planInto(u, o) {
    u = u - Math.floor(u);
    if (kind === 'round') { const p = TAU * u; o[0] = 0; o[1] = 0; o[2] = Math.cos(p); o[3] = Math.sin(p); return; }
    const r = plan(u); o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; o[3] = r[3];
  }
  let tLast = 0;   // the last multiplier `Foot` found, the start of the next solve
  const unit = {
    kind, cx, cy, a, b, S, H, hs, shape, m, top: hs + H, o,
    plan, planInto, mInto,
    /**
     * Long form: the u on the opposite straight side at the same place along the vault (the two sides meet on the ridge, so a grid column added on one needs
     * its mirror on the other or the ridge would have a T-junction), else null.
     */
    mirrorU(u) {
      if (kind !== 'long' || !(f2 > 0)) return null;
      u = u - Math.floor(u);
      if (u > brk[1] && u < brk[2]) return brk[3] + (brk[2] - u);
      if (u > brk[3] && u < brk[4]) return brk[1] + (brk[4] - u);
      return null;
    },
    /** The u values of the grid (0..1 inclusive): even round a round or oval form, in step with the arc length on a long one. */
    uNodes(U) {
      if (kind !== 'long') return Array.from({ length: U + 1 }, (_, i) => i / U);
      const out = [0];
      for (let k = 0; k < 4; k++) {
        const w = brk[k + 1] - brk[k]; if (w <= 0) continue;
        const n = Math.max(k % 2 === 0 ? 4 : 1, Math.round(U * w));
        for (let i = 1; i <= n; i++) out.push(brk[k] + (w * i) / n);
      }
      out[out.length - 1] = 1;
      return out;
    },
    /** The form's implicit function: negative inside, positive outside, zero on the surface (stem wall and dome). Not a distance, only its sign and zero matter. */
    F(x, y, z) {
      const X = x - cx, Y = y - cy, zz = z - hs;
      if (kind === 'oval') return h3(X / a, Y / b, zz < 0 ? 0 : zz / H) * b - b;
      const dx = Math.max(Math.abs(X) - S / 2, 0), rho = h2(dx, Y);
      if (zz < 0) return rho - a;
      if (shape === 'ellipse') return (h2(rho / a, zz / H) - 1) * a;
      const R = m.R, c = H - R;
      return h2(rho, zz - c) - R;
    },
    /**
     * The implicit function and its unit gradient at a point: out = [f, nx, ny, nz] (f as `F`; where the gradient is not defined, an upward or outward
     * direction). The seam matching (withSeam) uses it to find the foot of a point on this form and the direction the form's value grows.
     */
    Fgrad(x, y, z, out) {
      const X = x - cx, Y = y - cy, zz = z - hs;
      if (kind === 'oval') {
        const q = h3(X / a, Y / b, zz < 0 ? 0 : zz / H) || 1e-12, gx = X / (a * a), gy = Y / (b * b), gz = zz < 0 ? 0 : zz / (H * H), g = h3(gx, gy, gz) || 1;
        out[0] = (q - 1) * b; out[1] = gx / g; out[2] = gy / g; out[3] = gz / g; return out;
      }
      const dx = Math.max(Math.abs(X) - S / 2, 0), sx = X < 0 ? -1 : 1, rho = h2(dx, Y);
      const ux = rho > 1e-12 ? (sx * dx) / rho : 1, uy = rho > 1e-12 ? Y / rho : 0;   // the unit plan direction away from the spine
      if (zz < 0) { out[0] = rho - a; out[1] = ux; out[2] = uy; out[3] = 0; return out; }
      if (shape === 'ellipse') {
        const q = h2(rho / a, zz / H) || 1e-12, gr = rho / (a * a), gz = zz / (H * H), g = h2(gr, gz) || 1;
        out[0] = (q - 1) * a; out[1] = (ux * gr) / g; out[2] = (uy * gr) / g; out[3] = gz / g; return out;
      }
      const R = m.R, c = H - R, h = h2(rho, zz - c) || 1e-12;
      out[0] = h - R; out[1] = (ux * rho) / h; out[2] = (uy * rho) / h; out[3] = (zz - c) / h; return out;
    },
    /**
     * The EXACT foot of a point on the form: out = [d, zf] with d the signed distance to the form (negative inside) and zf the height of the nearest point of the form
     * (absolute z). A layer face is { q - o(q_z) N(q) }, so x lies on it exactly where d(x) = -o(zf(x)) (0.12 DOME.13: seams of ellipse and oval forms matched exactly,
     * where `Fgrad`'s one step along the gradient was first order). Sphere and cylinder: F is the distance itself. Ellipse and ellipsoid: the nearest point q_i =
     * a_i² x_i / (a_i² + t) (a Lagrange multiplier t), where t is the root of h(t) = sum (a_i x_i / (a_i² + t))² - 1, decreasing and convex for t > -min a_i²: Newton from
     * t = 0 (the point is near the surface) kept inside a bracket, with bisection when a step leaves it (Eberly, "Distance from a point to an ellipse, an ellipsoid or a
     * hyperellipsoid", Geometric Tools, 2013; Newton on h is textbook).
     */
    Foot(x, y, z, out) {
      const X = x - cx, Y = y - cy, zz = z - hs;
      let n, a0, a1, a2, p0, p1, p2, cyl = false;
      if (kind === 'oval') {
        cyl = zz < 0; a0 = a; a1 = b; a2 = H; p0 = Math.abs(X); p1 = Math.abs(Y); p2 = cyl ? 0 : zz; n = cyl ? 2 : 3;
      } else if (shape === 'ellipse' && zz >= 0) {
        const dx = Math.max(Math.abs(X) - S / 2, 0); n = 2; a0 = a; a1 = H; a2 = 1; p0 = Math.sqrt(dx * dx + Y * Y); p1 = zz; p2 = 0;
      } else { const g = unit.Fgrad(x, y, z, _fg); out[0] = g[0]; out[1] = z - g[0] * g[3]; return out; }   // sphere, cylinder: F is the distance itself
      const t = ellipseT(n, a0, a1, a2, p0, p1, p2, tLast);
      if (t === t) tLast = t;   // (the next point asked for is usually near this one: the secant solve of a seam moves by small steps)
      if (!(t === t)) { const g = unit.Fgrad(x, y, z, _fg), zf = z - g[0] * g[3]; out[0] = g[0]; out[1] = zf > hs ? zf : hs; return out; }   // no root in the bracket (a point on an axis deep inside): the first-order foot
      const m0 = a0 * a0, m1 = a1 * a1, m2 = a2 * a2, q0 = m0 * p0 / (m0 + t), q1 = m1 * p1 / (m1 + t), q2 = n === 3 ? m2 * p2 / (m2 + t) : 0;
      const e0 = p0 - q0, e1 = p1 - q1, e2 = n === 3 ? p2 - q2 : 0, dist = Math.sqrt(e0 * e0 + e1 * e1 + e2 * e2), u0 = p0 / a0, u1 = p1 / a1, u2 = n === 3 ? p2 / a2 : 0, r2 = u0 * u0 + u1 * u1 + u2 * u2;
      out[0] = r2 > 1 ? dist : -dist;   // (outside the ellipse / ellipsoid: positive)
      out[1] = cyl ? hs : hs + (n === 3 ? q2 : q1);
      return out;
    },
    surface(part) {
      const dome = part !== 'stem';
      let PN, zn;
      if (kind === 'oval') {
        if (dome) {
          PN = (u, s, o) => {
            const p = TAU * u, t = (clamp(s, 0, 1) * Math.PI) / 2, ct = Math.cos(t), st = Math.sin(t), cp = Math.cos(p), sp = Math.sin(p);
            o[0] = cx + a * ct * cp; o[1] = cy + b * ct * sp; o[2] = hs + H * st;
            const gx = (ct * cp) / a, gy = (ct * sp) / b, gz = st / H, g = h3(gx, gy, gz); o[3] = gx / g; o[4] = gy / g; o[5] = gz / g;
          };
          zn = (u, s, o) => { const p = TAU * u, t = (clamp(s, 0, 1) * Math.PI) / 2, ct = Math.cos(t), st = Math.sin(t); const gx = (ct * Math.cos(p)) / a, gy = (ct * Math.sin(p)) / b, gz = st / H; o[0] = hs + H * st; o[1] = gz / h3(gx, gy, gz); };
        } else {
          PN = (u, s, o) => { const p = TAU * u, gx = Math.cos(p) / a, gy = Math.sin(p) / b, g = h2(gx, gy); o[0] = cx + a * Math.cos(p); o[1] = cy + b * Math.sin(p); o[2] = clamp(s, 0, 1) * hs; o[3] = gx / g; o[4] = gy / g; o[5] = 0; };
          zn = (u, s, o) => { o[0] = clamp(s, 0, 1) * hs; o[1] = 0; };
        }
      } else if (dome) {
        const q = new Float64Array(4);
        PN = (u, s, o) => { mInto(s, q); planInto(u, _pl); o[0] = cx + _pl[0] + q[0] * _pl[2]; o[1] = cy + _pl[1] + q[0] * _pl[3]; o[2] = hs + q[1]; o[3] = q[2] * _pl[2]; o[4] = q[2] * _pl[3]; o[5] = q[3]; };
        zn = (u, s, o) => { mInto(s, q); o[0] = hs + q[1]; o[1] = q[3]; };
      } else {
        PN = (u, s, o) => { planInto(u, _pl); o[0] = cx + _pl[0] + a * _pl[2]; o[1] = cy + _pl[1] + a * _pl[3]; o[2] = clamp(s, 0, 1) * hs; o[3] = _pl[2]; o[4] = _pl[3]; o[5] = 0; };
        zn = (u, s, o) => { o[0] = clamp(s, 0, 1) * hs; o[1] = 0; };
      }
      // a one-entry cache: the four faces of a layer stack (and the finite differences of one face) ask for the same (u, s) in a row, and the form's point and
      // normal are the same for all of them (identical numbers, only the trigonometry is saved)
      const PNraw = PN, cache = new Float64Array(6); let cu = NaN, cs = NaN;
      PN = (u, s, o) => {
        if (u !== cu || s !== cs) { PNraw(u, s, cache); cu = u; cs = s; }
        o[0] = cache[0]; o[1] = cache[1]; o[2] = cache[2]; o[3] = cache[3]; o[4] = cache[4]; o[5] = cache[5];
      };
      const tmp = new Float64Array(6);
      return {
        unit, part: dome ? 'dome' : 'stem', closedTop: dome, PN, zn,
        P: (u, s) => { PN(u, s, tmp); return [tmp[0], tmp[1], tmp[2]]; },
        N: (u, s) => { PN(u, s, tmp); return [tmp[3], tmp[4], tmp[5]]; },
        /** the form's height above the springline at height z (a dome: z - hs; the stem: 0) */
        zrel: dome ? (z) => z - hs : () => 0,
      };
    },
  };
  return unit;
}

/**
 * A RING unit (0.12 DOME.18): a tube of half width `a` and rise H (its section is half an ellipse, the meridian of a ring-shaped dome) swept along an arc of
 * radius R0 about (cx, cy). o = { cx, cy, R0, a, H, hs, t0, sweep (radians), full, side }. `F` and `Foot` are those of the WHOLE tube (a ring cuts a neighbour
 * with this). The surface is what a ring is built from:
 *   a partial ring with rounded ends (full: false): ONE closed sheet, a long form with a bent spine: u runs along the outer face from t0 to t1, round the end at
 *     t1, back along the inner face and round the end at t0 (kind 'arc'; the two faces meet on the crown line, mirrorU as a long form);
 *   a full ring (full: true): two sheets, `side` 'outer' (u counter-clockwise) and 'inner' (u clockwise, so that P_u x P_s still points out), kind 'ring'.
 */
export function makeRingUnit(o) {
  const cx = o.cx || 0, cy = o.cy || 0, R0 = o.R0, a = o.a, H = o.H, hs = o.hs || 0, full = !!o.full, side = o.side === 'inner' ? 'inner' : 'outer';
  const t0 = full ? 0 : o.t0, sweep = full ? TAU : o.sweep, kind = full ? 'ring' : 'arc';
  const m = meridian({ shape: 'ellipse', diameter: 2 * a, height: H }), mInto = meridianInto(m);
  const L1 = R0 * sweep, L2 = Math.PI * a, W = 2 * (L1 + L2), brk = [0, L1 / W, (L1 + L2) / W, (2 * L1 + L2) / W, 1];
  /** [spine x, spine y, nu x, nu y] at u (about the ring's axis). */
  function planInto(u, q) {
    u = u - Math.floor(u);
    if (full) { const th = side === 'inner' ? -TAU * u : TAU * u, c = Math.cos(th), s = Math.sin(th), k = side === 'inner' ? -1 : 1; q[0] = R0 * c; q[1] = R0 * s; q[2] = k * c; q[3] = k * s; return; }
    let k = 3; while (k > 0 && u < brk[k]) k--;
    const f = (u - brk[k]) / (brk[k + 1] - brk[k]);
    if (k === 0 || k === 2) {
      const th = k === 0 ? t0 + sweep * f : t0 + sweep * (1 - f), c = Math.cos(th), s = Math.sin(th), sg = k === 0 ? 1 : -1;
      q[0] = R0 * c; q[1] = R0 * s; q[2] = sg * c; q[3] = sg * s; return;
    }
    const th = k === 1 ? t0 + sweep : t0, ph = (k === 1 ? th : th + Math.PI) + Math.PI * f;
    q[0] = R0 * Math.cos(th); q[1] = R0 * Math.sin(th); q[2] = Math.cos(ph); q[3] = Math.sin(ph);
  }
  const fo = new Float64Array(5);   // plan distance to the spine arc, the unit direction away from it
  function spine(X, Y) {
    const r = h2(X, Y);
    let inArc = full;
    if (!inArc) { let da = Math.atan2(Y, X) - t0; da -= TAU * Math.floor(da / TAU); inArc = da <= sweep; }
    if (inArc) {
      const c = r > 1e-12 ? X / r : 1, s = r > 1e-12 ? Y / r : 0, sg = r >= R0 ? 1 : -1;
      fo[0] = Math.abs(r - R0); fo[1] = sg * c; fo[2] = sg * s; return fo;
    }
    const x0 = X - R0 * Math.cos(t0), y0 = Y - R0 * Math.sin(t0), x1 = X - R0 * Math.cos(t0 + sweep), y1 = Y - R0 * Math.sin(t0 + sweep), d0 = h2(x0, y0), d1 = h2(x1, y1);
    const d = Math.min(d0, d1), x = d0 <= d1 ? x0 : x1, y = d0 <= d1 ? y0 : y1;
    fo[0] = d; fo[1] = d > 1e-12 ? x / d : 1; fo[2] = d > 1e-12 ? y / d : 0; return fo;
  }
  let tLast = 0;
  const unit = {
    kind, cx, cy, a, b: a, S: 0, H, hs, shape: 'ellipse', m, top: hs + H, o: { ...o, ring: true }, R0, t0, sweep, full, side, plan: null, planInto,
    mirrorU(u) {
      if (full) return null;
      u = u - Math.floor(u);
      if (u > brk[0] && u < brk[1]) return brk[2] + ((brk[1] - u) / (brk[1] - brk[0])) * (brk[3] - brk[2]);
      if (u > brk[2] && u < brk[3]) return brk[0] + ((brk[3] - u) / (brk[3] - brk[2])) * (brk[1] - brk[0]);
      return null;
    },
    uNodes(U) {
      if (full) return Array.from({ length: U + 1 }, (_, i) => i / U);
      // the two long sides get the same number of columns (their crown columns must be the same points); each rounded end its own share
      const n1 = Math.max(8, Math.round(U * brk[1])), n2 = Math.max(8, Math.round(U * (brk[2] - brk[1]))), out = [0];
      for (let k = 0; k < 4; k++) { const w = brk[k + 1] - brk[k], n = k % 2 === 0 ? n1 : n2; for (let i = 1; i <= n; i++) out.push(brk[k] + (w * i) / n); }
      out[out.length - 1] = 1;
      return out;
    },
    /** u of a sheet at the angle th round the ring's axis on the face `face` ('outer' | 'inner'), or null when that face is not on this sheet. */
    uAt(th, face) {
      if (full) { if (face !== side) return null; const k = (side === 'inner' ? -th : th) / TAU; return k - Math.floor(k); }
      let da = th - t0; da -= TAU * Math.floor(da / TAU);
      if (da > sweep + 1e-12) return null;
      const f = da / sweep;
      return face === 'inner' ? brk[2] + (1 - f) * (brk[3] - brk[2]) : f * brk[1];
    },
    /** u at the angle ph round the axis of the rounded end `end` (0 = at t0, 1 = at t0 + sweep), ph inside that end's half turn; null when it is not. */
    uAtEnd(end, ph) {
      if (full) return null;
      const a0 = end ? t0 + sweep : t0 + Math.PI;
      let da = ph - a0; da -= TAU * Math.floor(da / TAU);
      if (da > Math.PI + 1e-12) return null;
      const k = end ? 1 : 3;
      return brk[k] + (da / Math.PI) * (brk[k + 1] - brk[k]);
    },
    breaks: full ? [] : brk.slice(1, 4),
    F(x, y, z) {
      const rho = spine(x - cx, y - cy)[0], zz = z - hs;
      return zz < 0 ? rho - a : (h2(rho / a, zz / H) - 1) * a;
    },
    Fgrad(x, y, z, out) {
      const sp = spine(x - cx, y - cy), rho = sp[0], ux = sp[1], uy = sp[2], zz = z - hs;
      if (zz < 0) { out[0] = rho - a; out[1] = ux; out[2] = uy; out[3] = 0; return out; }
      const q = h2(rho / a, zz / H) || 1e-12, gr = rho / (a * a), gz = zz / (H * H), g = h2(gr, gz) || 1;
      out[0] = (q - 1) * a; out[1] = (ux * gr) / g; out[2] = (uy * gr) / g; out[3] = gz / g; return out;
    },
    Foot(x, y, z, out) {
      const rho = spine(x - cx, y - cy)[0], zz = z - hs;
      if (zz < 0) { out[0] = rho - a; out[1] = z; return out; }
      const t = ellipseT(2, a, H, 1, rho, zz, 0, tLast);
      if (t === t) tLast = t;
      if (!(t === t)) { const g = unit.Fgrad(x, y, z, _fg), zf = z - g[0] * g[3]; out[0] = g[0]; out[1] = zf > hs ? zf : hs; return out; }
      const q0 = (a * a * rho) / (a * a + t), q1 = (H * H * zz) / (H * H + t), dist = h2(rho - q0, zz - q1), u0 = rho / a, u1 = zz / H;
      out[0] = u0 * u0 + u1 * u1 > 1 ? dist : -dist; out[1] = hs + q1; return out;
    },
    surface(part) {
      const dome = part !== 'stem', pl = new Float64Array(4), q = new Float64Array(4), tmp = new Float64Array(6), cache = new Float64Array(6);
      let cu = NaN, cs = NaN;
      const raw = dome
        ? (u, s, o2) => { mInto(s, q); planInto(u, pl); o2[0] = cx + pl[0] + q[0] * pl[2]; o2[1] = cy + pl[1] + q[0] * pl[3]; o2[2] = hs + q[1]; o2[3] = q[2] * pl[2]; o2[4] = q[2] * pl[3]; o2[5] = q[3]; }
        : (u, s, o2) => { planInto(u, pl); o2[0] = cx + pl[0] + a * pl[2]; o2[1] = cy + pl[1] + a * pl[3]; o2[2] = clamp(s, 0, 1) * hs; o2[3] = pl[2]; o2[4] = pl[3]; o2[5] = 0; };
      const PN = (u, s, o2) => { if (u !== cu || s !== cs) { raw(u, s, cache); cu = u; cs = s; } for (let k = 0; k < 6; k++) o2[k] = cache[k]; };
      const zn = dome ? (u, s, o2) => { mInto(s, q); o2[0] = hs + q[1]; o2[1] = q[3]; } : (u, s, o2) => { o2[0] = clamp(s, 0, 1) * hs; o2[1] = 0; };
      return {
        unit, part: dome ? 'dome' : 'stem', closedTop: dome && !full, PN, zn,
        P: (u, s) => { PN(u, s, tmp); return [tmp[0], tmp[1], tmp[2]]; },
        N: (u, s) => { PN(u, s, tmp); return [tmp[3], tmp[4], tmp[5]]; },
        zrel: dome ? (z) => z - hs : () => 0,
      };
    },
  };
  return unit;
}

/**
 * The offset surface of a part: depth(z) (z = the form's height above the springline) → { X(u, s, out), raw(u, s), zRaw(u, s), scut(u) }.
 * Plain: X(u, s) = P - depth N, rows that would pass below the floor collapsed onto the ring (`scut`). With `hm` = { zA, zB }: HEIGHT-MATCHED: the point
 * of the offset surface at the same height as the form's point (u, s) (the same azimuth round a round dome), below zA; blended in the parameter to the
 * plain map by zB. A layer then meets a flat sill or head exactly horizontally in every one of its faces, like the revolved engine's clipZ.
 */
export function offsetSurface(surf, depth, hm = null) {
  const hs = surf.unit.hs, tmp = new Float64Array(6), zq = [0, 0], zr = surf.zrel, oval = surf.unit.kind === 'oval';
  const rawTo = (u, s, out) => { surf.PN(u, s, tmp); const o = depth(zr(tmp[2])); out[0] = tmp[0] - o * tmp[3]; out[1] = tmp[1] - o * tmp[4]; out[2] = tmp[2] - o * tmp[5]; return out; };
  const zRaw = (u, s) => { surf.zn(u, s, zq); return zq[0] - depth(zr(zq[0])) * zq[1]; };
  const scutCache = new Map();
  let scutConst = -1;   // round and long forms: the same for every u (the meridian does not depend on it)
  /** The s at which this offset surface rises through the floor (0 when it starts above it): the inside of a sphere that is less than a half sphere. */
  const scut = (u) => {
    if (surf.part === 'stem') return 0;
    if (!oval) {
      if (scutConst < 0) { if (zRaw(0, 0) >= hs - 1e-9) scutConst = 0; else { let lo = 0, hi = 1; for (let k = 0; k < 44; k++) { const mid = (lo + hi) / 2; if (zRaw(0, mid) < hs) lo = mid; else hi = mid; } scutConst = hi; } }
      return scutConst;
    }
    const key = Math.round(u * 1e9);
    let v = scutCache.get(key);
    if (v !== undefined) return v;
    if (zRaw(u, 0) >= hs - 1e-9) v = 0;
    else { let lo = 0, hi = 1; for (let k = 0; k < 44; k++) { const mid = (lo + hi) / 2; if (zRaw(u, mid) < hs) lo = mid; else hi = mid; } v = hi; }
    scutCache.set(key, v);
    return v;
  };
  let tab = null;
  const M = 2048;
  const invert = (u, z, s0) => {   // s' with zRaw(u, s') = z, clamped to [scut, 1]
    if (!oval) {
      if (!tab) { tab = new Float64Array(M + 1); for (let k = 0; k <= M; k++) tab[k] = zRaw(0, k / M); }
      if (z >= tab[M]) return 1;
      if (z <= tab[0]) return 0;
      let lo = 0, hi = M; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tab[mid] <= z) lo = mid; else hi = mid; }
      return (lo + (z - tab[lo]) / (tab[hi] - tab[lo] || 1)) / M;
    }
    if (z >= zRaw(u, 1)) return 1;
    let s = s0;
    for (let k = 0; k < 8; k++) {
      const f = zRaw(u, s) - z; if (Math.abs(f) < 1e-7) break;
      const h = 1e-6, df = (zRaw(u, Math.min(1, s + h)) - zRaw(u, Math.max(0, s - h))) / (Math.min(1, s + h) - Math.max(0, s - h));
      s = clamp(s - f / (df || 1), 0, 1);
    }
    // Newton can stray where the face is nearly flat in z (close to an inside face's crown): then bisection, z being monotone in s (found by the random tangles of an oval with a door)
    if (Math.abs(zRaw(u, s) - z) > 1e-6) { let lo = 0, hi = 1; for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (zRaw(u, mid) < z) lo = mid; else hi = mid; } s = (lo + hi) / 2; }
    return s;
  };
  const X = hm ? (u, s, out = [0, 0, 0]) => {
    surf.zn(u, s, zq); const zf = zq[0], beta = clamp((zf - hm.zA) / (hm.zB - hm.zA), 0, 1);
    const sh = beta >= 1 ? 0 : invert(u, zf, s), so = (1 - beta) * sh + beta * Math.max(s, scut(u));
    return rawTo(u, so, out);
  } : (u, s, out = [0, 0, 0]) => rawTo(u, Math.max(s, scut(u)), out);
  return { raw: (u, s) => rawTo(u, s, [0, 0, 0]), zRaw, scut, X, hm };
}

/**
 * The implicit function of one LAYER FACE of a unit: negative inside the face, zero on it, for the face at depth(zrel) below the form (negative depth = outside, the
 * membrane). The face is the form pushed in along its normal by the depth at the FOOT of the point on the form, so G = F(x) + depth(zrel(foot)), the foot found
 * from the unit's exact foot (`Foot`: exact for the sphere, cylinder, ellipse and oval; 0.12 DOME.13).
 */
export function faceImplicit(unit, depth) {
  const ft = new Float64Array(2), hs = unit.hs;
  return (x, y, z) => {
    unit.Foot(x, y, z, ft);   // 0.12 DOME.13: the exact signed distance and the height of the exact foot (ellipse, oval: Newton on the offset distance)
    return ft[0] + depth(ft[1] > hs ? ft[1] - hs : 0);
  };
}

/**
 * SEAMS ALONG THE OTHER DOME'S OWN LAYER SURFACES (0.12 DOME.11). The domain of a part is cut where the form meets the other forms (the mask min F_B on the form). A
 * layer's faces are offsets along the normal, so on the cut they would be off the other dome's matching face by a sliver of order thickness². `withSeam` shears the
 * PAIRING of points between the faces near the cut: a face's point at (u, s) is moved along the face, in the direction the form's value g = F_B grows, until its own
 * implicit value G_k (the other dome's face k: outer on outer, inner on inner) equals g. At g = 0 (the cut) every face's point is then ON the other dome's face of the
 * same layer, and the ruled strip that closes a layer joins the two curves where its two faces meet the other's: the same strip the other dome's layer ends in, so
 * the layers of the two domes tile with no sliver and no overlap. A tangential shift does not change the face as a set of points, only which point pairs with which,
 * so volumes (integrated through the thickness) stay exact. The shift fades out over `margin` of g (smooth step), leaving the plain normal map outside it.
 * `os` = the offset surface to wrap (surface.js `offsetSurface` or openings.js `matchedOffset`); `others` = [{ unit, G }] with G the other unit's faceImplicit for this face.
 */
export function seamContext(surf, units, margin, floorS = () => 0) {
  const tmp = new Float64Array(6), pa = new Float64Array(6), hU = 1e-6, hS = 1e-6, delta = 0.25 * margin;
  const st = { u: NaN, s: NaN, list: [], floorS };
  st.at = (u, s) => {
    if (u === st.u && s === st.s) return st;
    st.u = u; st.s = s; st.list = [];
    surf.PN(u, s, tmp);
    const px = tmp[0], py = tmp[1], pz = tmp[2], fv = [];
    let g = Infinity;
    for (let i = 0; i < units.length; i++) { const v = units[i].F(px, py, pz); fv.push(v); if (v < g) g = v; }
    for (let i = 0; i < units.length; i++) {
      const f = fv[i];
      // the others whose form is about as close as the nearest take part, weighted, so that the map is continuous where the nearest changes (a triple point)
      if (!(Math.abs(f) < margin) || !(f < g + delta)) continue;
      const F = units[i], s2 = s + hS > 1 ? s - hS : s + hS, ds = s2 - s;
      surf.PN(u + hU, s, pa); const gu = (F.F(pa[0], pa[1], pa[2]) - f) / hU, pu = h3(pa[0] - px, pa[1] - py, pa[2] - pz) / hU;
      surf.PN(u, s2, pa); const gs = (F.F(pa[0], pa[1], pa[2]) - f) / ds, ps = h3(pa[0] - px, pa[1] - py, pa[2] - pz) / Math.abs(ds);
      surf.PN(u, s, tmp);   // (restore: the cache holds this point)
      const nrm = h2(gu / (pu || 1), gs / (ps || 1));
      if (!(nrm > 1e-9) || !(pu > 0) || !(ps > 0)) continue;
      const w = (t) => { const y = Math.min(1, Math.max(0, t)); return y * y * (3 - 2 * y); };
      st.list.push({ i, g: f, nrm, du1: gu / (pu * pu * nrm), ds1: gs / (ps * ps * nrm), w: w((delta - (f - g)) / delta) });
    }
    return st;
  };
  return st;
}
export function withSeam(os, ctx, Gs, margin, surf = null, bandOnly = false) {
  const q0 = [0, 0, 0], qa = [0, 0, 0], unit = surf ? surf.unit : null, dome = surf ? surf.part === 'dome' : false;
  // a shift that runs over the crown carries on down the other side: at the pole of a round or oval form the opposite meridian, on the ridge of a long form the
  // mirror column (the ridge's two sides); clamping instead would leave the point stuck on the crest, a different map from the other side's
  const wrap = (u, s, out) => {
    if (dome && s > 1) {
      const mu = unit.kind === 'long' || unit.kind === 'arc' ? unit.mirrorU(u) : unit.kind === 'ring' ? null : u + 0.5;
      if (mu !== null) { out[0] = mu; out[1] = Math.max(0, 2 - s); return out; }
    }
    out[0] = u; out[1] = clamp(s, 0, 1); return out;
  };
  const w2 = [0, 0];
  const smooth = (x) => { const y = clamp(x, 0, 1); return y * y * (3 - 2 * y); };
  const X = (u, s, out = [0, 0, 0]) => {
    const fl = ctx.floorS(u), list = ctx.at(u, s < fl ? fl : s).list;   // rows that are collapsed onto the floor share one map (as the mask does)
    if (!list.length) return os.X(u, s, out);
    os.X(u, s, q0);
    const q0x = q0[0], q0y = q0[1], q0z = q0[2];
    // The shift runs along the face in the direction g grows. Its s part must not carry a point across the floor row (s = fl: the floor, or the end of the collapsed
    // rows) or over the crown (s = 1: the top of a stem, the ridge, the pole): the map would fold there (rows piling up on the floor) and a mirror column at a ridge
    // would not get the same map. So the s part fades out over a few times its own size toward whichever boundary the shift heads for; the match is solved with the
    // faded direction, so it stays exact (at the boundary row itself the shift is along u only).
    let du = 0, ds = 0, wsum = 0;
    for (let k = 0; k < list.length; k++) {
      const c = list[k], G = Gs[c.i], g = c.g, du1 = c.du1, ds0 = c.ds1;
      const f0 = G(q0x, q0y, q0z) - g;
      let lam = 0, dsEff = 0;
      if (Math.abs(f0) >= 1e-9) {
        const solve = (f) => {
          const dsf = ds0 * f, phi = (l) => { wrap(u + l * du1, s + l * dsf, w2); os.X(w2[0], w2[1], qa); return G(qa[0], qa[1], qa[2]) - g; };
          // secant on the shift (mm along the face): G changes by about the shift x |grad g| along it, so start from there
          let l0 = 0, fa = f0, l1 = -f0 / c.nrm, fb = phi(l1);
          for (let it = 0; it < 16 && Math.abs(fb) > 1e-10; it++) {   // (tight: two columns that meet at a point must land within the weld's 1e-3 mm of each other, not straddle its rounding)
            const den = fb - fa; if (Math.abs(den) < 1e-14) break;
            const l2 = l1 - (fb * (l1 - l0)) / den; l0 = l1; fa = fb; l1 = l2; fb = phi(l1);
          }
          return Math.abs(fb) < 1e-3 && Math.abs(l1) < 3 * margin ? l1 : null;
        };
        // a vertex ON a boundary row stays on it (s motion fades in over 0.01 of s); toward the boundary the fade is wider, 3 x the shift's own size
        const fe = smooth(Math.min(s - fl, 1 - s) / 0.01);
        let f = fe, l = solve(f);
        if (l !== null) {
          const dS = l * ds0 * f, room = dS < 0 ? s - fl : 1 - s;
          if (Math.abs(dS) * 3 > room) { f = fe * (room <= 0 ? 0 : smooth(room / (3 * Math.abs(dS)))); l = solve(f); if (l === null && f > 0) { f = 0; l = solve(0); } }
        }
        // on the crown row of a dome (the pole, the ridge and the ridge's end, where columns of different charts meet at one point) nothing moves
        if (l !== null) { lam = (1 - smooth(Math.abs(g) / margin)) * l * (dome ? smooth((1 - s) / 0.01) : 1); dsEff = ds0 * f; }
      }
      du += c.w * lam * du1; ds += c.w * lam * dsEff; wsum += c.w;
    }
    if (du === 0 && ds === 0) { out[0] = q0x; out[1] = q0y; out[2] = q0z; return out; }
    wrap(u + du / wsum, s + ds / wsum, w2);
    return os.X(w2[0], w2[1], out);
  };
  // `bandOnly` (the plain form face, whose point is the form's own): the map only moves points in the band of rows collapsed onto the floor, where the mask is read at the band's end row; elsewhere g
  // is the form's own value at the point, nothing to solve (and no cost)
  if (bandOnly) { const Xs = X; return { ...os, X: (u, s, out = [0, 0, 0]) => (s >= ctx.floorS(u) ? os.X(u, s, out) : Xs(u, s, out)) }; }
  return { ...os, X };
}

const EPS = 1e-5, FD = 1e-7;
const _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0];
/** The surface element X_u x X_s at (u, s) (the outward area vector) by forward differences (the point itself in `p0` if given). */
export function areaVector(X, u, s, p0 = _a) {
  const sc = clamp(s, EPS, 1 - EPS - FD);
  X(u, sc, p0); X(u + FD, sc, _b); X(u, sc + FD, _c);
  const ux = (_b[0] - p0[0]) / FD, uy = (_b[1] - p0[1]) / FD, uz = (_b[2] - p0[2]) / FD, sx = (_c[0] - p0[0]) / FD, sy = (_c[1] - p0[1]) / FD, sz = (_c[2] - p0[2]) / FD;
  return [uy * sz - uz * sy, uz * sx - ux * sz, ux * sy - uy * sx];
}

/**
 * The domain of a part: the grid cells (or parts of cells) where the mask keeps. keep(u, s) → a number, kept where >= 0 (null = keep everything).
 * nodesU (0..1, the last equal to the first round the plan), nodesS (0..1). → { VU, VS (parameters of every vertex: the grid's first), ngrid,
 * full: [i, j, …] (whole cells), tris: [a, b, c, …] (vertex ids of the clipped triangles of the cut cells, counter-clockwise in (u, s)),
 * boundary: [a, b, …] (directed edges, the kept side on the left), nu, ns }.
 */
export function walk(nodesU, nodesS, keep, closedTop = true) {
  const nu = nodesU.length - 1, ns = nodesS.length - 1, ngrid = nu * (ns + 1);
  const vu = [], vs = [];
  const G = new Float64Array(ngrid);
  for (let i = 0; i < nu; i++) for (let j = 0; j <= ns; j++) { const id = i * (ns + 1) + j; vu[id] = nodesU[i]; vs[id] = nodesS[j]; G[id] = keep ? keep(nodesU[i], nodesS[j]) : 1; }
  const gid = (i, j) => (i % nu) * (ns + 1) + j;
  const cross_ = new Map();
  const tris = [], boundary = [], full = [];
  const sBot = nodesS[0], sTop = nodesS[ns];
  const gOf = (id) => (id < ngrid ? G[id] : 0);
  function crossing(ia, ib, ua, sa, ub, sb) {
    const key = ia < ib ? ia * 1e7 + ib : ib * 1e7 + ia, hit = cross_.get(key);
    if (hit !== undefined) return hit;
    // always from the lower id, so that the result does not depend on the order the edge is met in
    let p0 = ia < ib ? [ua, sa, G[ia]] : [ub, sb, G[ib]], p1 = ia < ib ? [ub, sb, G[ib]] : [ua, sa, G[ia]];
    let lo = 0, hi = 1;   // bisect on t from p0 to p1 for the sign change of g
    const f0 = p0[2] >= 0;
    for (let k = 0; k < 34; k++) {
      const t = (lo + hi) / 2, g = keep(p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]));
      if ((g >= 0) === f0) lo = t; else hi = t;
    }
    const t = (lo + hi) / 2, id = vu.length;
    vu.push(p0[0] + t * (p1[0] - p0[0])); vs.push(p0[1] + t * (p1[1] - p0[1]));
    cross_.set(key, id);
    return id;
  }
  const bndEdge = (a, b) => {
    const sa = vs[a], sb = vs[b];
    if (a >= ngrid && b >= ngrid) { boundary.push(a, b); return; }
    if (sa === sBot && sb === sBot) { boundary.push(a, b); return; }
    if (!closedTop && sa === sTop && sb === sTop) boundary.push(a, b);
  };
  function clipTri(ids, us, ss) {
    const gs = ids.map((id, k) => gOf(id)), inn = gs.map((g) => g >= 0);
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const k2 = (k + 1) % 3;
      if (inn[k]) poly.push(ids[k]);
      if (inn[k] !== inn[k2]) poly.push(crossing(ids[k], ids[k2], us[k], ss[k], us[k2], ss[k2]));
    }
    if (poly.length < 3) return;
    for (let k = 1; k + 1 < poly.length; k++) tris.push(poly[0], poly[k], poly[k + 1]);
    for (let k = 0; k < poly.length; k++) bndEdge(poly[k], poly[(k + 1) % poly.length]);
  }
  for (let i = 0; i < nu; i++) {
    const u0 = nodesU[i], u1 = nodesU[i + 1];
    for (let j = 0; j < ns; j++) {
      const s0 = nodesS[j], s1 = nodesS[j + 1];
      const c00 = gid(i, j), c10 = gid(i + 1, j), c11 = gid(i + 1, j + 1), c01 = gid(i, j + 1);
      const g00 = G[c00] >= 0, g10 = G[c10] >= 0, g11 = G[c11] >= 0, g01 = G[c01] >= 0;
      if (g00 && g10 && g11 && g01) {
        full.push(i, j);
        if (j === 0) boundary.push(c00, c10);
        if (!closedTop && j === ns - 1) boundary.push(c11, c01);
      } else if (g00 || g10 || g11 || g01) {
        clipTri([c00, c10, c11], [u0, u1, u1], [s0, s0, s1]);
        clipTri([c00, c11, c01], [u0, u1, u0], [s0, s1, s1]);
      }
    }
  }
  return { VU: Float64Array.from(vu), VS: Float64Array.from(vs), ngrid, full, tris, boundary, nu, ns, nodesU, nodesS };
}

/** Rows of s for a grid: even, with the extra rows (the rows at which offset surfaces rise through the floor). */
export function sRows(S, extra = []) {
  const rows = Array.from({ length: S + 1 }, (_, j) => j / S);
  for (const e of extra) if (e > 1e-6 && e < 1 - 1e-6) rows.push(e);
  rows.sort((p, q) => p - q);
  return rows.filter((v, k) => k === 0 || v - rows[k - 1] > 1e-7);
}

const GL = [0.5 - 0.5 / Math.sqrt(3), 0.5 + 0.5 / Math.sqrt(3)];
/**
 * The 7-point degree-5 rule on a triangle (Radon; Stroud's T2:5-1): barycentric points and weights (sum 1). The clipped triangles at a cut were integrated by the 3 edge midpoints
 * (exact only for quadratics): a cell whose edge lies on the cut line, the common case, then lost 0.1 to 0.3 % (a frame band's volume against the closed form); this rule makes it
 * ten times better or more.
 */
const S15 = Math.sqrt(15), RA = (6 - S15) / 21, RB = (6 + S15) / 21, WA = (155 - S15) / 1200, WB = (155 + S15) / 1200;
const TRI7 = [[1 / 3, 1 / 3, 9 / 40], [RA, RA, WA], [RA, 1 - 2 * RA, WA], [1 - 2 * RA, RA, WA], [RB, RB, WB], [RB, 1 - 2 * RB, WB], [1 - 2 * RB, RB, WB]];
/**
 * Area and outward flux (1/3) ∮ (X - O) · dA of one surface patch over a domain, with the origin O. A surface X(u, s) is taken as given; `sign` -1 for a
 * surface seen from the other side (a layer's inner face). Whole cells by 2 x 2 Gauss points, the clipped triangles by their edge midpoints.
 */
export function patchIntegral(dom, X, O = [0, 0, 0], sign = 1) {
  let area = 0, flux = 0;
  const { nodesU, nodesS, full, tris, VU, VS } = dom;
  const p = [0, 0, 0];
  const add = (u, s, w) => {
    const c = areaVector(X, u, s, p);
    area += w * h3(c[0], c[1], c[2]); flux += (w * sign * ((p[0] - O[0]) * c[0] + (p[1] - O[1]) * c[1] + (p[2] - O[2]) * c[2])) / 3;
  };
  for (let k = 0; k < full.length; k += 2) {
    const i = full[k], j = full[k + 1], u0 = nodesU[i], du = nodesU[i + 1] - u0, s0 = nodesS[j], ds = nodesS[j + 1] - s0, w = (du * ds) / 4;
    for (const a of GL) for (const b of GL) add(u0 + a * du, s0 + b * ds, w);
  }
  const uOf = (id, ref) => { let u = VU[id]; while (u < ref - 0.5) u += 1; while (u > ref + 0.5) u -= 1; return u; };
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k], b = tris[k + 1], c = tris[k + 2], ref = VU[a];
    const ua = ref, ub = uOf(b, ref), uc = uOf(c, ref), sa = VS[a], sb = VS[b], sc = VS[c];
    const A2 = Math.abs((ub - ua) * (sc - sa) - (uc - ua) * (sb - sa)) / 2;
    if (A2 < 1e-18) continue;
    for (const [l1, l2, wt] of TRI7) { const l3 = 1 - l1 - l2; add(l1 * ua + l2 * ub + l3 * uc, l1 * sa + l2 * sb + l3 * sc, A2 * wt); }
  }
  return { area, flux };
}

/**
 * Everything at once over a domain, for several offset surfaces Xs (the same parameters, so each point is evaluated once) and the layers between pairs of
 * them: layers = [[i, j], …] (surface i the outer face, surface j the inner). → { area: [per surface], flux: [per surface, (1/3) ∮ (X - O) · dA, outward],
 * vol: [per layer] }. A layer's volume is integrated THROUGH its thickness on the segments that join the two faces' points of the same (u, s): the map
 * (1 - w) X_i + w X_j, whose Jacobian is a quadratic in w (Simpson is exact). That is the region between the faces for a normal offset (the segments are
 * normals) and for the height-matched offset (the segments are horizontal); no cancellation, so a 1 mm membrane is as good as a 300 mm floor.
 */
export function multiIntegral(dom, Xs, layers, O = [0, 0, 0]) {
  const n = Xs.length, area = new Float64Array(n), flux = new Float64Array(n), vol = new Float64Array(layers.length);
  const P = Xs.map(() => [0, 0, 0]), A = Xs.map(() => [0, 0, 0]), B = Xs.map(() => [0, 0, 0]), pb = [0, 0, 0], pc = [0, 0, 0];
  const Pb = Xs.map(() => [0, 0, 0]), Pc = Xs.map(() => [0, 0, 0]);
  const point = (u, s, w) => {
    const sc = clamp(s, EPS, 1 - EPS - FD);
    // the three sample positions in the outer loop, the faces inside it: the surface's one-entry cache then serves the faces after the first
    for (let k = 0; k < n; k++) Xs[k](u, sc, P[k]);
    for (let k = 0; k < n; k++) Xs[k](u + FD, sc, Pb[k]);
    for (let k = 0; k < n; k++) Xs[k](u, sc + FD, Pc[k]);
    for (let k = 0; k < n; k++) {
      const p = P[k], qb = Pb[k], qc = Pc[k];
      A[k][0] = (qb[0] - p[0]) / FD; A[k][1] = (qb[1] - p[1]) / FD; A[k][2] = (qb[2] - p[2]) / FD;
      B[k][0] = (qc[0] - p[0]) / FD; B[k][1] = (qc[1] - p[1]) / FD; B[k][2] = (qc[2] - p[2]) / FD;
      const a0 = A[k][0], a1 = A[k][1], a2 = A[k][2], b0 = B[k][0], b1 = B[k][1], b2 = B[k][2], c0 = a1 * b2 - a2 * b1, c1 = a2 * b0 - a0 * b2, c2 = a0 * b1 - a1 * b0;
      area[k] += w * h3(c0, c1, c2); flux[k] += (w * ((p[0] - O[0]) * c0 + (p[1] - O[1]) * c1 + (p[2] - O[2]) * c2)) / 3;
    }
    for (let l = 0; l < layers.length; l++) {
      const i = layers[l][0], j = layers[l][1], Pi = P[i], Pj = P[j], Ai = A[i], Aj = A[j], Bi = B[i], Bj = B[j];
      const dx = Pi[0] - Pj[0], dy = Pi[1] - Pj[1], dz = Pi[2] - Pj[2];
      // f(a, b) = (a x b) . d, written out (this ran with three arrays allocated a call)
      const f = (ax, ay, az, bx, by, bz) => (ay * bz - az * by) * dx + (az * bx - ax * bz) * dy + (ax * by - ay * bx) * dz;
      const mx = (Ai[0] + Aj[0]) / 2, my = (Ai[1] + Aj[1]) / 2, mz = (Ai[2] + Aj[2]) / 2, nx = (Bi[0] + Bj[0]) / 2, ny = (Bi[1] + Bj[1]) / 2, nz = (Bi[2] + Bj[2]) / 2;
      vol[l] += (w * (f(Ai[0], Ai[1], Ai[2], Bi[0], Bi[1], Bi[2]) + 4 * f(mx, my, mz, nx, ny, nz) + f(Aj[0], Aj[1], Aj[2], Bj[0], Bj[1], Bj[2]))) / 6;
    }
  };
  const { nodesU, nodesS, full, tris, VU, VS } = dom;
  for (let k = 0; k < full.length; k += 2) {
    const i = full[k], j = full[k + 1], u0 = nodesU[i], du = nodesU[i + 1] - u0, s0 = nodesS[j], ds = nodesS[j + 1] - s0, w = (du * ds) / 4;
    for (const a of GL) for (const b of GL) point(u0 + a * du, s0 + b * ds, w);
  }
  const uOf = (id, ref) => { let u = VU[id]; while (u < ref - 0.5) u += 1; while (u > ref + 0.5) u -= 1; return u; };
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k], b = tris[k + 1], c = tris[k + 2], ref = VU[a];
    const ua = ref, ub = uOf(b, ref), uc = uOf(c, ref), sa = VS[a], sb = VS[b], sc = VS[c];
    const A2 = Math.abs((ub - ua) * (sc - sa) - (uc - ua) * (sb - sa)) / 2;
    if (A2 < 1e-18) continue;
    for (const [l1, l2, wt] of TRI7) { const l3 = 1 - l1 - l2; point(l1 * ua + l2 * ub + l3 * uc, l1 * sa + l2 * sb + l3 * sc, A2 * wt); }
  }
  return { area, flux, vol };
}

/** The positions of every vertex of a domain on an offset surface: [x, y, z, …]. */
export function positions(dom, X) {
  const n = dom.VU.length, out = new Float64Array(3 * n);
  const p = [0, 0, 0];
  for (let id = 0; id < n; id++) { X(dom.VU[id], dom.VS[id], p); out[3 * id] = p[0]; out[3 * id + 1] = p[1]; out[3 * id + 2] = p[2]; }
  return out;
}

/** Area and flux of the ruled strips that close a layer along the boundary of its domain (outer positions po, inner positions pi). */
export function stripIntegral(dom, po, pi, O = [0, 0, 0]) {
  let area = 0, flux = 0;
  const at = (arr, id) => [arr[3 * id], arr[3 * id + 1], arr[3 * id + 2]];
  const tri = (p, q, r) => { const c = cross(sub(q, p), sub(r, p)); area += h3(c[0], c[1], c[2]) / 2; flux += dot(sub(p, O), c) / 6; };
  for (let k = 0; k < dom.boundary.length; k += 2) {
    const a = dom.boundary[k], b = dom.boundary[k + 1];
    const Oa = at(po, a), Ob = at(po, b), Ia = at(pi, a), Ib = at(pi, b);
    tri(Oa, Ia, Ib); tri(Oa, Ib, Ob);
  }
  return { area, flux };
}

/**
 * The closed triangle mesh of the layer between two offset surfaces over a domain: outer patch (as is), inner patch (reversed), the strips. Vertices
 * that coincide (the pole, the periodic seam, rows collapsed onto the floor) are welded and the triangles that vanish are dropped.
 * → { positions: [x, y, z, …], indices: [i, j, k, …] } outward-wound.
 */
export function layerMesh(dom, po, pi) {
  const nV = dom.VU.length, tri = [];
  const T = [];
  for (let k = 0; k < dom.full.length; k += 2) {
    const i = dom.full[k], j = dom.full[k + 1], ns1 = dom.ns + 1, wr = (q) => (q % dom.nu) * ns1;
    const c00 = wr(i) + j, c10 = wr(i + 1) + j, c11 = wr(i + 1) + j + 1, c01 = wr(i) + j + 1;
    T.push(c00, c10, c11, c00, c11, c01);
  }
  for (const t of dom.tris) T.push(t);
  for (let k = 0; k < T.length; k += 3) { tri.push(T[k], T[k + 1], T[k + 2]); tri.push(nV + T[k], nV + T[k + 2], nV + T[k + 1]); }
  const pp = [0, 0, 0];
  const pos = (id) => { if (id < nV) { pp[0] = po[3 * id]; pp[1] = po[3 * id + 1]; pp[2] = po[3 * id + 2]; } else { const j = 3 * (id - nV); pp[0] = pi[j]; pp[1] = pi[j + 1]; pp[2] = pi[j + 2]; } return pp; };
  for (let k = 0; k < dom.boundary.length; k += 2) {
    const a = dom.boundary[k], b = dom.boundary[k + 1];
    tri.push(a, nV + a, nV + b, a, nV + b, b);
  }
  return weld(tri, pos);
}

/**
 * Weld the vertices of a triangle list (ids, with pos(id) → [x, y, z]) that coincide to 1e-3 mm, drop degenerate triangles, and cancel any pair of
 * triangles that are the same triangle facing opposite ways (a zero-thickness fold where a cut passes through a grid vertex), keeping one of a pair that
 * face the same way.
 */
export function weld(tri, pos) {
  // positions by an open-addressing table on the vertices rounded to 1e-3 mm (integers, compared exactly); triangles by their sorted vertex triple.
  // (typed arrays throughout: this was the build's single largest cost with Maps and per-triangle objects)
  let cap = 1024; while (cap < 2 * tri.length) cap <<= 1;
  let maxId = 0; for (let k = 0; k < tri.length; k++) if (tri[k] > maxId) maxId = tri[k];
  const table = new Int32Array(cap).fill(-1), mask = cap - 1, remap = new Int32Array(maxId + 1).fill(-1), seen = new Map();
  let qs = new Int32Array(3 * 1024), nOut = 0, positionsOut = new Float64Array(3 * 1024);
  // vertices closer than TAU (4 microns) are one: cells of CELL (40 microns) in a hash table, and a point within TAU of a cell's edge also looks in the neighbouring cell on that
  // axis, so two points that should coincide are never kept apart by where a rounding grid happens to fall (the slid seam vertices of two crossings through one grid vertex
  // differ by a few microns, and a plain 1e-3 rounding split some of them: the last random tangles that stayed open)
  const CELL = 0.04, TAU = 0.004, TAU2 = TAU * TAU;
  const find = (cx, cy, cz, x, y, z) => {
    let h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask;
    for (;;) {
      const e = table[h]; if (e < 0) return -1;
      if (qs[3 * e] === cx && qs[3 * e + 1] === cy && qs[3 * e + 2] === cz) { const dx = positionsOut[3 * e] - x, dy = positionsOut[3 * e + 1] - y, dz = positionsOut[3 * e + 2] - z; if (dx * dx + dy * dy + dz * dz <= TAU2) return e; }
      h = (h + 1) & mask;
    }
  };
  const idOf = (id) => {
    let r = remap[id];
    if (r >= 0) return r;
    const p = pos(id), x = p[0], y = p[1], z = p[2], fx = x / CELL, fy = y / CELL, fz = z / CELL, cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz), t = TAU / CELL;
    const ox = fx - cx < t ? -1 : fx - cx > 1 - t ? 1 : 0, oy = fy - cy < t ? -1 : fy - cy > 1 - t ? 1 : 0, oz = fz - cz < t ? -1 : fz - cz > 1 - t ? 1 : 0;
    r = find(cx, cy, cz, x, y, z);
    for (let a = 0; r < 0 && a < 2; a++) for (let b = 0; r < 0 && b < 2; b++) for (let c = 0; r < 0 && c < 2; c++) {
      const dx = a ? ox : 0, dy = b ? oy : 0, dz = c ? oz : 0;
      if ((a && !ox) || (b && !oy) || (c && !oz) || (!a && !b && !c)) continue;
      r = find(cx + dx, cy + dy, cz + dz, x, y, z);
    }
    if (r < 0) {
      r = nOut++;
      let h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask;
      while (table[h] >= 0) h = (h + 1) & mask;
      table[h] = r;
      if (3 * nOut > qs.length) { const q2 = new Int32Array(qs.length * 2); q2.set(qs); qs = q2; const p2 = new Float64Array(positionsOut.length * 2); p2.set(positionsOut); positionsOut = p2; }
      qs[3 * r] = cx; qs[3 * r + 1] = cy; qs[3 * r + 2] = cz; positionsOut[3 * r] = x; positionsOut[3 * r + 1] = y; positionsOut[3 * r + 2] = z;
    }
    remap[id] = r;
    return r;
  };
  const keep = new Int32Array(tri.length);
  let nk = 0;
  for (let k = 0; k < tri.length; k += 3) {
    const a = idOf(tri[k]), b = idOf(tri[k + 1]), c = idOf(tri[k + 2]);
    if (a === b || b === c || a === c) continue;
    const m = Math.min(a, b, c), x = Math.max(a, b, c), mid = a + b + c - m - x;
    const sign = ((a === m && b === mid) || (b === m && c === mid) || (c === m && a === mid)) ? 1 : 0;
    const key = (m * 131072 + mid) * 131072 + x, prev = seen.get(key);   // exact while there are fewer than 131,072 welded vertices (else the key may repeat: then a fold is not cancelled, nothing worse)
    if (prev === undefined) { seen.set(key, nk * 2 + sign); keep[nk] = a; keep[nk + 1] = b; keep[nk + 2] = c; nk += 3; }
    else if (prev >= 0 && (prev & 1) !== sign) { const i = prev >> 1; keep[i] = keep[i + 1] = keep[i + 2] = -1; seen.set(key, -1); }
  }
  const indices = [];
  for (let k = 0; k < nk; k += 3) if (keep[k] >= 0) indices.push(keep[k], keep[k + 1], keep[k + 2]);
  return { positions: Array.from(positionsOut.subarray(0, 3 * nOut)), indices };
}

/** Volume (mm³) and edge check of a triangle mesh: { volume, edges, open (edges not shared by exactly two triangles), area }. */
export function meshCheck(mesh) {
  const { positions: P, indices: I } = mesh;
  let vol = 0, area = 0;
  const E = new Map();
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2];
    const p = [P[3 * a], P[3 * a + 1], P[3 * a + 2]], q = [P[3 * b], P[3 * b + 1], P[3 * b + 2]], r = [P[3 * c], P[3 * c + 1], P[3 * c + 2]];
    vol += dot(p, cross(q, r)) / 6;
    const cr = cross(sub(q, p), sub(r, p)); area += h3(cr[0], cr[1], cr[2]) / 2;
    for (const [x, y] of [[a, b], [b, c], [c, a]]) { const key = x < y ? x * 4294967296 + y : y * 4294967296 + x; E.set(key, (E.get(key) || 0) + (x < y ? 1 : 1000)); }
  }
  // each edge is met once in each direction: 1 + 1000
  let open = 0;
  for (const v of E.values()) if (v !== 1001) open++;
  return { volume: vol, area, edges: E.size, open };
}

/**
 * The signed area of a plan polygon [[x, y], …] (counter-clockwise positive), mm². A polygon that is the samples of a smooth closed curve at even steps
 * of its parameter (`uniform` set on it) is taken as that curve, not as its chords: Green's theorem with the 4th-order periodic difference for the
 * derivative (error of the order of N⁻⁴ instead of the N⁻² of the chords).
 */
export function polyArea(p) {
  const n = p.length;
  if (p.uniform && n >= 16) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = p[(i + 1) % n], b = p[(i + n - 1) % n], c = p[(i + 2) % n], e = p[(i + n - 2) % n];
      const dx = (8 * (a[0] - b[0]) - (c[0] - e[0])) / 12, dy = (8 * (a[1] - b[1]) - (c[1] - e[1])) / 12;
      s += p[i][0] * dy - p[i][1] * dx;
    }
    return s / 2;
  }
  let s = 0; for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2;
}
/** Is the point inside the polygon (any simple polygon, even-odd)? */
export function inPoly(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
const segHit = (p1, p2, p3, p4) => {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { t, u } : null;
};

/**
 * The outline of the union of convex counter-clockwise plan polygons: the parts of each polygon's boundary that lie outside all the others, joined at the
 * crossing points. → [[[x, y], …] (a loop, counter-clockwise), …]. One loop for one polygon; separate polygons that do not meet give separate loops.
 */
export function unionOutline(polys) {
  if (polys.length === 1) { const c = polys[0].slice(); c.uniform = polys[0].uniform; return [c]; }
  const arcs = [], box = polys.map((P) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of P) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } return b; });
  const inBox = (qi, x, y) => x >= box[qi][0] && x <= box[qi][2] && y >= box[qi][1] && y <= box[qi][3];
  polys.forEach((P, pi) => {
    const n = P.length;
    // for each edge, the crossings with every other polygon, ordered along the edge
    const pts = [];   // the polygon's vertices with crossings inserted: { p, cross: bool }
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], hits = [];
      polys.forEach((Q, qi) => { if (qi === pi || (Math.max(a[0], b[0]) < box[qi][0] || Math.min(a[0], b[0]) > box[qi][2] || Math.max(a[1], b[1]) < box[qi][1] || Math.min(a[1], b[1]) > box[qi][3])) return; for (let k = 0; k < Q.length; k++) { const h = segHit(a, b, Q[k], Q[(k + 1) % Q.length]); if (h) hits.push(h.t); } });
      hits.sort((p, q) => p - q);
      pts.push({ p: a, cross: false });
      for (const t of hits) pts.push({ p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], cross: true });
    }
    const out = (pt) => !polys.some((Q, qi) => qi !== pi && inBox(qi, pt[0], pt[1]) && inPoly(Q, pt[0], pt[1]));
    const m = pts.length;
    // the point between two consecutive points decides whether the piece between them is on the outline
    const keepSeg = pts.map((q, i) => { const r = pts[(i + 1) % m]; return out([(q.p[0] + r.p[0]) / 2, (q.p[1] + r.p[1]) / 2]); });
    if (keepSeg.every((v) => v)) { arcs.push({ pts: pts.map((q) => q.p), closed: true }); return; }
    if (!keepSeg.some((v) => v)) return;
    let i = 0;   // the first piece whose predecessor is dropped
    for (let k = 0; k < m; k++) if (keepSeg[k] && !keepSeg[(k + m - 1) % m]) { i = k; break; }
    let cur = null;
    for (let k = 0; k < m; k++) {
      const idx = (i + k) % m;
      if (keepSeg[idx]) { if (!cur) cur = [pts[idx].p]; cur.push(pts[(idx + 1) % m].p); }
      else if (cur) { arcs.push({ pts: cur, closed: false }); cur = null; }
    }
    if (cur) arcs.push({ pts: cur, closed: false });
  });
  const loops = [], open = arcs.filter((a) => !a.closed);
  for (const a of arcs) if (a.closed) loops.push(a.pts);
  const used = new Set();
  const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
  for (let s = 0; s < open.length; s++) {
    if (used.has(s)) continue;
    used.add(s);
    let loop = open[s].pts.slice();
    for (let guard = 0; guard < open.length + 1; guard++) {
      const end = loop[loop.length - 1];
      if (d2(end, loop[0]) < 1e-3 && loop.length > 2) { loop.pop(); break; }
      let best = -1, bd = Infinity;
      open.forEach((o, k) => { if (used.has(k)) return; const dd = d2(end, o.pts[0]); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0) break;
      used.add(best); loop = loop.concat(open[best].pts.slice(1));
    }
    loops.push(loop);
  }
  return loops;
}
