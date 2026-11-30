/* SPDX-License-Identifier: Apache-2.0 */
/**
 * openings.js — arched heads, parallel sides, entries, hoods, doors and windows as elements (0.12 DOME.7, lane openings; M4 of the brief).
 * Host-free; millimetres; the dome's own axes (z = 0 the floor, angles from +x counter-clockwise).
 *
 * An opening has a FRAME on plan: its axis e = (cos az, sin az) from the main dome's centre, its lateral direction n = (-sin az, cos az). A point's
 * opening coordinates are t (lateral, along n) and z; l is the distance along e. Its OUTLINE is in the (t, z) plane: width w, sill, a flat head or an
 * arch (a half-round arch: rise = w / 2; a segmental one: a typed rise), `height` always to the top of the arch.
 *
 * What is here:
 *  - `profile(op)`, the outline's own functions: `top(t)`, `inside`, `dist` (signed distance, exact: lines and one arc), `path(n)` and the closed-form area;
 *  - `regionOf(unit, op, surf)`: the region a part's (u, s) domain loses (freebuild.js `openingRegion` calls it); `matchedOffset(…)`: the offset surfaces
 *    of the layers, matched so that every layer is cut along the SAME vertical tunnel ("heads stay true across all layers");
 *  - `openingExtras(d, kept, main)`: the entries (a tunnel of the opening's outline standing out from the dome with a flat front wall), the hoods, and the
 *    door and window elements, as elements;
 *  - closed meshes: `prismMesh` (an outline strip extruded along e between a back edge found on the dome's form by root finding and a front), `orient`.
 *
 * WHICH BUILDER. A design with any arched, segmental or parallel-sided opening, or an entry, is built by the GENERAL builder (freebuild.js) even when the dome
 * is round: the revolved profile cannot say a tunnel. A plain opening (flat head, radial sides) stays on the revolved path bit for bit; hoods and fills are
 * added to either builder's elements. A torus keeps its plain openings (the new fields are ignored there, with a remark).
 */
import { meshCheck, TAU } from './surface.js';
import { el, COLORS } from './build.js';
import { triangulate } from './tess.js';
import { msg } from './words.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { const y = clamp(x, 0, 1); return y * y * (3 - 2 * y); };

/** Does this opening need the general builder (a head that is not flat, parallel sides, an entry)? */
export const needsGeneral = (o) => (o.head && o.head !== 'flat') || o.sides === 'parallel' || o.entry > 0;
/** Does a design have one? (a torus never goes to the general builder) */
export const anyGeneral = (d) => d.shape !== 'torus' && Array.isArray(d.openings) && d.openings.some(needsGeneral);

/**
 * The outline of an opening in (t, z). `op` = a placed opening ({ width, sill, head (the top, a number), headKind ('flat' | 'arch' | 'segment'), rise }).
 * An arch has its crown at `head`, springs at zs = head - rise from the two sides (t = ±w/2) and is a circle arc of radius R = (hw² + rise²) / (2 rise) with
 * its centre at (0, head - R). For a half-round arch R = hw and the centre is at the springing.
 */
export function profile(op) {
  const hw = op.width / 2, sill = op.sill > 0 ? op.sill : 0, head = op.head, arched = op.headKind === 'arch' || op.headKind === 'segment';
  const rise = arched ? clamp(op.rise > 0 ? op.rise : op.headKind === 'arch' ? hw : op.width / 4, 1e-6, hw) : 0;
  const R = arched ? (hw * hw + rise * rise) / (2 * rise) : 0, zc = head - R, zs = head - rise;
  const top = (t) => { const a = Math.abs(t); return !arched ? head : a >= hw ? zs : zc + Math.sqrt(Math.max(0, R * R - a * a)); };
  const inside = (t, z) => Math.abs(t) <= hw && z >= sill && z <= top(t);
  /**
   * Signed distance from (t, z) to the outline: negative inside. The sill edge counts only when the opening has a sill (a door's bottom is the floor). The pieces of the
   * outline are the side (vertical, from the sill to the springing), the sill, a flat head's top and an arch's arc (for the points whose angle from the centre lies
   * within the arc's half angle; the angle test is a cross product, no trigonometry: this is called for every point near an opening).
   */
  const sillOn = op.sill > 0, chh = arched ? (zs - zc) / R : 0, shh = arched ? hw / R : 0;
  const dist = (t, z) => {
    const a = t < 0 ? -t : t;
    const zy = z < sill ? sill : z > zs ? zs : z;
    let d2 = (a - hw) * (a - hw) + (z - zy) * (z - zy);   // the side
    if (sillOn) { const x1 = a > hw ? hw : a, dd = (a - x1) * (a - x1) + (z - sill) * (z - sill); if (dd < d2) d2 = dd; }
    let d = Math.sqrt(d2);
    if (!arched) { const x1 = a > hw ? hw : a, dd = (a - x1) * (a - x1) + (z - head) * (z - head); if (dd < d2) d = Math.sqrt(dd); }
    else if (a * chh - (z - zc) * shh <= 0) { const da = Math.abs(Math.sqrt(a * a + (z - zc) * (z - zc)) - R); if (da < d) d = da; }
    return inside(t, z) ? -d : d;
  };
  /** The arc's path from the springing on the left over the crown to the right: [[t, z]…] n + 1 points (a flat head: the straight top). */
  const headPath = (n, off = 0) => {
    const out = [];
    if (!arched) { for (let i = 0; i <= n; i++) { const t = -hw + (2 * hw * i) / n; out.push([t, head + off]); } return out; }
    const half = Math.atan2(hw, zs - zc);
    for (let i = 0; i <= n; i++) { const a = -half + (2 * half * i) / n; out.push([(R + off) * Math.sin(a), zc + (R + off) * Math.cos(a)]); }
    return out;
  };
  /** The closed-form area (mm²): the rectangle under the springing plus the cap (a circular segment: R² (θ - sin θ) / 2 with θ = twice the half angle). */
  const area = () => {
    const w = 2 * hw, rect = w * Math.max(0, zs - sill);
    if (!arched) return rect;
    const th = 2 * Math.atan2(hw, zs - zc);
    return rect + (R * R * (th - Math.sin(th))) / 2;
  };
  return { hw, sill, head, arched, rise, R, zc, zs, top, inside, dist, headPath, area, width: op.width };
}

/** The frame of a placed opening on the main unit: centre, axis e, lateral n, and the radius where the form meets the sill. */
export function frameOf(main, op) {
  const az = ((op.az || 0) * Math.PI) / 180, ex = Math.cos(az), ey = Math.sin(az);
  return { cx: main.cx, cy: main.cy, az, ex, ey, nx: -ey, ny: ex, rRef: op.rRef };
}
/** The opening coordinates of a plan point: { t, l } (z is the point's own). */
export const tl = (f, x, y) => { const dx = x - f.cx, dy = y - f.cy; return { t: dx * f.nx + dy * f.ny, l: dx * f.ex + dy * f.ey }; };

/**
 * The region of a part's (u, s) domain an opening removes, negative inside (freebuild.js: only its sign and zero line matter). Radial sides: the angle round the
 * dome's axis (the lateral figure is rRef sin(angle), so the outline's width is true at the sill), parallel sides: the lateral distance from the opening's axis,
 * and only on the front of the dome (l > 0). The head is the outline's own: flat or an arch.
 */
export function regionOf(unit, op, surf) {
  const f = frameOf(unit, op), pr = profile(op), c = (op.a0 + op.a1) / 2, lo = op.sill > 0 ? op.sill : -1e6, parallel = op.sides === 'parallel';
  const p = [0, 0, 0], tmp = new Float64Array(6);
  return (u, s) => {
    surf.PN(u, s, tmp); const z = tmp[2];
    if (parallel) {
      const q = tl(f, tmp[0], tmp[1]);
      return Math.max(Math.abs(q.t) - pr.hw, lo - z, z - pr.top(q.t), -q.l);
    }
    let da = Math.atan2(tmp[1] - unit.cy, tmp[0] - unit.cx) - c; da = Math.abs(da - TAU * Math.round(da / TAU));
    void p;
    return Math.max((da - op.half) * op.rRef, lo - z, z - pr.top(op.rRef * Math.sin(da)));
  };
}

/**
 * The opening's outline pushed out by `off` (the entry's wall outline, a frame's band): negative inside, zero on it (only the sign and the zero line matter), with the
 * outline's own shape: the sides pushed out sideways, a flat head's top pushed up (square corners: the entry's outline path mitres them), an arch the concentric arc of
 * radius R + off, the sill (if there is one) pushed down; a door has no lower edge. The same outline as `outlinePath(pr, off)`.
 */
export function outlineValue(pr, off, t, z) {
  const a = t < 0 ? -t : t, top = !pr.arched ? pr.head + off : pr.zc + Math.sqrt(Math.max(0, (pr.R + off) * (pr.R + off) - a * a));
  let v = Math.max(a - (pr.hw + off), z - top);
  if (pr.sill > 0 && pr.sill - off - z > v) v = pr.sill - off - z;
  return v;
}

/**
 * The FRAME band round an opening (0.12 DOME.11: opening frames on the free shapes): negative inside the band where the concrete is thickened. Same coordinates as
 * regionOf. A flat head (radial or parallel sides) is the rectangle grown by `fw` (square corners, as the revolved engine's: the jambs are `jl` and `jr` of angle
 * either side for radial sides, limited by the wall to the next opening, and from a frame's width under the sill, never under the floor, to a frame's width over the
 * head); an arched head follows its outline: the band within `fwArch` of it (the offset of the arch). The opening itself lies inside the band; the caller keeps the
 * band minus the opening.
 */
export function frameRegion(unit, op, surf, fw, jl, jr, fwArch) {
  const f = frameOf(unit, op), pr = profile(op), c = (op.a0 + op.a1) / 2, parallel = op.sides === 'parallel', tmp = new Float64Array(6);
  const lo = op.sill > 0 ? Math.max(0, op.sill - fw) : 0, hi = op.head + fw;
  return (u, s) => {
    surf.PN(u, s, tmp); const z = tmp[2];
    if (parallel) {
      const q = tl(f, tmp[0], tmp[1]);
      return Math.max(outlineValue(pr, fwArch, q.t, z), -q.l);
    }
    let da = Math.atan2(tmp[1] - unit.cy, tmp[0] - unit.cx) - c; da = da - TAU * Math.round(da / TAU);
    if (pr.arched) return Math.abs(da) > 1.2 ? 1e6 : outlineValue(pr, fwArch, op.rRef * Math.sin(da), z);
    return Math.max((da - (op.half + jr)) * op.rRef, (-da - (op.half + jl)) * op.rRef, lo - z, z - hi);
  };
}

/** The angular jambs of every opening's frame (as build.js `sectors`): [{ jl, jr }] in the order of `kept` (sorted by a0): fw / rRef each side, never more than 45 % of the wall to the next opening. */
export function frameJambs(kept, fw) {
  const n = kept.length, gap = (i) => (i + 1 < n ? kept[i + 1].a0 : kept[0].a0 + TAU) - kept[i].a1;
  return kept.map((o, i) => { const jamb = (k, g) => Math.min(fw / kept[k].rRef, 0.45 * g); return { jl: jamb(i, gap((i + n - 1) % n)), jr: jamb(i, gap(i)) }; });
}

/** The entry's outer band: negative inside the region within `off` of the opening's outline (the opening and the entry's wall, and with a larger `off` its foam and membrane), on the front of the dome. */
export function entryBand(unit, op, surf, off) {
  const f = frameOf(unit, op), pr = profile(op), tmp = new Float64Array(6);
  return (u, s) => { surf.PN(u, s, tmp); const q = tl(f, tmp[0], tmp[1]); return Math.max(outlineValue(pr, off, q.t, tmp[2]), -q.l); };
}

/**
 * The offset surfaces of the layers, MATCHED to the openings so that every layer face is cut along the same vertical tunnel. Like surface.js offsetSurface (the
 * same X, raw, zRaw, scut), but within `margin` of an opening's outline a face's point is the point of that face with the SAME opening coordinates as the
 * form's point (radial opening: the same height and azimuth; parallel opening: the same height and lateral distance t, found by Newton on (u, s)), blended to the
 * plain normal offset across the margin by a smooth step (so the boundary of the cut lies on the tunnel in every layer and the layers join the plain map without a
 * fold). zones: [{ op, frame, pr }].
 */
export function matchedOffset(surf, depth, zones, margin, full = 0) {
  const unit = surf.unit, hs = unit.hs, tmp = new Float64Array(6), tq = new Float64Array(6), zq = [0, 0], zr = surf.zrel, oval = unit.kind === 'oval', round = unit.kind === 'round';
  const rawTo = (u, s, out) => { surf.PN(u, s, tmp); const o = depth(zr(tmp[2])); out[0] = tmp[0] - o * tmp[3]; out[1] = tmp[1] - o * tmp[4]; out[2] = tmp[2] - o * tmp[5]; return out; };
  const zRaw = (u, s) => { surf.zn(u, s, zq); return zq[0] - depth(zr(zq[0])) * zq[1]; };
  const scutCache = new Map();
  const scut = (u) => {
    if (surf.part === 'stem') return 0;
    const key = Math.round(u * 1e9); let v = scutCache.get(key);
    if (v !== undefined) return v;
    if (zRaw(u, 0) >= hs - 1e-9) v = 0;
    else { let lo = 0, hi = 1; for (let k = 0; k < 44; k++) { const mid = (lo + hi) / 2; if (zRaw(u, mid) < hs) lo = mid; else hi = mid; } v = hi; }
    scutCache.set(key, v); return v;
  };
  // s at which the face is at height z (for a round or stem part it does not depend on u)
  let tab = null; const M = 2048;
  const sAtZ = (u, z, s0) => {
    if (surf.part === 'stem') return clamp(s0, 0, 1);
    if (!oval && round) {
      if (!tab) { tab = new Float64Array(M + 1); for (let k = 0; k <= M; k++) tab[k] = zRaw(0, k / M); }
      if (z >= tab[M]) return 1; if (z <= tab[0]) return 0;
      let lo = 0, hi = M; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tab[mid] <= z) lo = mid; else hi = mid; }
      return (lo + (z - tab[lo]) / (tab[hi] - tab[lo] || 1)) / M;
    }
    if (z >= zRaw(u, 1)) return 1;
    let s = s0;
    for (let k = 0; k < 10; k++) {
      const f = zRaw(u, s) - z; if (Math.abs(f) < 1e-7) break;
      const h = 1e-6, a = Math.max(0, s - h), b = Math.min(1, s + h), df = (zRaw(u, b) - zRaw(u, a)) / (b - a);
      s = clamp(s - f / (df || 1), 0, 1);
    }
    return s;
  };
  const faceT = (zn, u, s) => { rawTo(u, s, tq); return (tq[0] - zn.cx) * zn.nx + (tq[1] - zn.cy) * zn.ny; };
  /** The (u, s) of the face point with the opening coordinates (t0, z0) of a parallel zone, started from the plain (u, s). */
  const solveParallel = (zn, t0, z0, u, s) => {
    const stem = surf.part === 'stem';
    let s1 = stem || !round ? s : sAtZ(u, z0, s), u1 = u;   // (an oval starts Newton from the form's own (u, s): the face is within a few hundred mm of it)
    if (round) {   // closed form: the face is a surface of revolution about the unit's axis
      rawTo(0, s1, tq); const rf = Math.hypot(tq[0] - unit.cx, tq[1] - unit.cy);
      return [((zn.az + Math.asin(clamp(t0 / rf, -1, 1))) / TAU % 1 + 1) % 1, s1, rf];
    }
    // Newton on (u, s) for the face point with the opening coordinates (t0, z0). The Jacobian (central differences) is kept in the zone and reused by the next
    // solves nearby (a chord iteration: one face point an iteration instead of six); it is recomputed when the point is far from where it was taken or when
    // the residual stops falling.
    const w = [0, 0, 0], tOf = (p) => (p[0] - zn.cx) * zn.nx + (p[1] - zn.cy) * zn.ny;
    const jac = () => {
      const hu = 1e-7, hsx = 1e-6, s2 = Math.min(1, s1 + hsx), sa = Math.max(0, s1 - hsx);
      rawTo(u1 + hu, s1, w); const tp = tOf(w), zp = w[2]; rawTo(u1 - hu, s1, w); const tm = tOf(w), zm = w[2];
      const J = { u: u1, s: s1, tu: (tp - tm) / (2 * hu), zu: (zp - zm) / (2 * hu), ts: 0, zs: 1, det: 0 };
      if (!stem) { rawTo(u1, s2, w); const t3 = tOf(w), z3 = w[2]; rawTo(u1, sa, w); J.ts = (t3 - tOf(w)) / (s2 - sa); J.zs = (z3 - w[2]) / (s2 - sa); }
      J.det = J.tu * J.zs - J.ts * J.zu;
      return J;
    };
    let J = zn.J, last = Infinity, fresh = false;
    if (!J || Math.abs(J.u - u1) > 2e-3 || Math.abs(J.s - s1) > 5e-3) { J = zn.J = jac(); fresh = true; }
    for (let k = 0; k < 40; k++) {
      rawTo(u1, s1, w); const ft = tOf(w) - t0, fz = w[2] - z0, res = Math.max(Math.abs(ft), Math.abs(fz));
      if (res < 1e-7) break;
      if (res > 0.5 * last && !fresh) { J = zn.J = jac(); fresh = true; }   // not converging fast: take a new Jacobian here
      last = res;
      if (stem) { u1 -= ft / (J.tu || 1); continue; }
      if (Math.abs(J.det) < 1e-12) break;
      const du = (ft * J.zs - J.ts * fz) / J.det, ds = (J.tu * fz - J.zu * ft) / J.det;
      u1 -= du; s1 = clamp(s1 - ds, 0, 1);
      fresh = false;
    }
    return [u1, s1, 0];
  };
  const COS12 = Math.cos(1.2);
  const X = (u, s, out = [0, 0, 0]) => {
    const sp = Math.max(s, scut(u));
    surf.PN(u, s, tq);   // the form's point (for the zone's coordinates)
    const px = tq[0], py = tq[1], pz = tq[2];
    let best = null, bd = margin, bt = 0;
    for (let k = 0; k < zones.length; k++) {
      const zn = zones[k], dx = px - zn.cx, dy = py - zn.cy, l = dx * zn.ex + dy * zn.ey;
      let t;
      if (zn.op.sides === 'parallel') { if (l <= 0) continue; t = dx * zn.nx + dy * zn.ny; }
      else { if (l < COS12 * Math.hypot(dx, dy)) continue; let da = Math.atan2(dy, dx) - zn.az; da = da - TAU * Math.round(da / TAU); if (Math.abs(da) > 1.2) continue; t = zn.rRef * Math.sin(da); }
      if (Math.abs(t) > zn.pr.hw + margin || pz > zn.pr.head + margin || pz < zn.pr.sill - margin) continue;   // outside the zone's box: plain
      const d = zn.pr.dist(t, pz);
      if (d < bd) { bd = d; best = zn; bt = t; }
    }
    if (!best) {
      if (sp === s) { const o = depth(zr(pz)); out[0] = px - o * tq[3]; out[1] = py - o * tq[4]; out[2] = pz - o * tq[5]; return out; }
      return rawTo(u, sp, out);
    }
    const beta = smooth(Math.max(0, bd - full) / (margin - full)), zn = best;   // (`full`: out to that distance from the outline the match is complete: the cut of an entry's band and of a frame's band lie there)
    let um, sm;
    if (zn.op.sides === 'parallel') { const r = solveParallel(zn, bt, pz, u, s); um = r[0]; sm = r[1]; }
    else { um = u; sm = surf.part === 'stem' ? s : sAtZ(u, pz, s); }
    // the matched u may wrap: take the one nearest to u
    um = um - Math.round(um - u);
    return rawTo((1 - beta) * um + beta * u, (1 - beta) * sm + beta * sp, out);
  };
  return { raw: (u, s) => rawTo(u, s, [0, 0, 0]), zRaw, scut, X, hm: null };
}

// ---------------------------------------------------------------------------------------------------------------------------------- closed meshes
/** Make a closed triangle mesh outward: orient every triangle consistently (an edge is met once in each direction) and flip all when the volume is negative. */
export function orient(positions, indices) {
  const nT = indices.length / 3, tri = (k) => [indices[3 * k], indices[3 * k + 1], indices[3 * k + 2]];
  const E = new Map(), key = (a, b) => a * 4294967296 + b;
  for (let k = 0; k < nT; k++) { const t = tri(k); for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3], kk = a < b ? key(a, b) : key(b, a); if (!E.has(kk)) E.set(kk, []); E.get(kk).push(k); } }
  const flip = new Uint8Array(nT), seen = new Uint8Array(nT);
  const dir = (k, a, b) => { const t = tri(k); for (let j = 0; j < 3; j++) if (t[j] === a && t[(j + 1) % 3] === b) return 1; return -1; };   // 1 when triangle k runs a->b as written
  for (let seed = 0; seed < nT; seed++) {
    if (seen[seed]) continue;
    seen[seed] = 1; const stack = [seed];
    while (stack.length) {
      const k = stack.pop(), t = tri(k);
      for (let j = 0; j < 3; j++) {
        const a = t[j], b = t[(j + 1) % 3], list = E.get(a < b ? key(a, b) : key(b, a));
        for (const m of list) {
          if (m === k || seen[m]) continue;
          // k as it will be runs a->b when (written a->b) differs from its flip; the neighbour must run b->a
          const kDir = (dir(k, a, b) === 1) !== !!flip[k], mDir = dir(m, a, b) === 1;
          flip[m] = mDir !== !kDir ? 1 : 0;
          seen[m] = 1; stack.push(m);
        }
      }
    }
  }
  const out = new Array(indices.length);
  for (let k = 0; k < nT; k++) { const t = tri(k); if (flip[k]) { out[3 * k] = t[0]; out[3 * k + 1] = t[2]; out[3 * k + 2] = t[1]; } else { out[3 * k] = t[0]; out[3 * k + 1] = t[1]; out[3 * k + 2] = t[2]; } }
  let vol = 0;
  for (let k = 0; k < nT; k++) {
    const a = out[3 * k], b = out[3 * k + 1], c = out[3 * k + 2];
    const ax = positions[3 * a], ay = positions[3 * a + 1], az = positions[3 * a + 2], bx = positions[3 * b], by = positions[3 * b + 1], bz = positions[3 * b + 2], cx = positions[3 * c], cy = positions[3 * c + 1], cz = positions[3 * c + 2];
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  if (vol < 0) for (let k = 0; k < nT; k++) { const t = out[3 * k + 1]; out[3 * k + 1] = out[3 * k + 2]; out[3 * k + 2] = t; }
  return out;
}

/** Weld vertices that coincide (to `tol` mm) and drop degenerate triangles; then orient. → { positions, indices }. */
export function closeMesh(P, I, tol = 1e-3) {
  const map = new Map(), pos = [], remap = new Array(P.length / 3), q = (v) => Math.round(v / tol);
  for (let i = 0; i < P.length / 3; i++) {
    const k = q(P[3 * i]) + ',' + q(P[3 * i + 1]) + ',' + q(P[3 * i + 2]);
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); }
    remap[i] = id;
  }
  const idx = [];
  for (let k = 0; k < I.length; k += 3) { const a = remap[I[k]], b = remap[I[k + 1]], c = remap[I[k + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  // a pair of identical triangles that face opposite ways (a collapsed fold) cancels
  const seen = new Map(), keep = [];
  for (let k = 0; k < idx.length; k += 3) { const s = [idx[k], idx[k + 1], idx[k + 2]].sort((x, y) => x - y).join(','); if (!seen.has(s)) seen.set(s, []); seen.get(s).push(k); }
  const drop = new Set();
  for (const list of seen.values()) if (list.length >= 2) for (let j = 0; j + 1 < list.length; j += 2) { drop.add(list[j]); drop.add(list[j + 1]); }
  for (let k = 0; k < idx.length; k += 3) if (!drop.has(k)) keep.push(idx[k], idx[k + 1], idx[k + 2]);
  return { positions: pos, indices: orient(pos, keep) };
}

/**
 * A strip of an outline extruded along the axis: `a` and `b` are two paths in (t, z) of the same length (an open strip: the wall of an entry, a layer of it, a
 * hood), `back[i]` and `front[i]` the l of each vertex's two ends (so the back end can follow the dome's form and the front end be flat or fade to nothing).
 * The frame f puts (t, l, z) back on the plan. → a closed mesh { positions, indices } (welded; vertices that coincide at a faded end are merged).
 */
export function prismMesh(f, a, b, back, front) {
  const n = a.length, P = [], I = [];
  const at = (t, l, z) => { P.push(f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny, z); return P.length / 3 - 1; };
  const A0 = [], A1 = [], B0 = [], B1 = [];   // a back, a front, b back, b front
  for (let i = 0; i < n; i++) { A0.push(at(a[i][0], back[i], a[i][1])); A1.push(at(a[i][0], front[i], a[i][1])); B0.push(at(b[i][0], back[i], b[i][1])); B1.push(at(b[i][0], front[i], b[i][1])); }
  const quad = (p, q, r, s) => I.push(p, q, r, p, r, s);
  for (let i = 0; i + 1 < n; i++) {
    quad(A0[i], A0[i + 1], B0[i + 1], B0[i]);   // back cap
    quad(A1[i], B1[i], B1[i + 1], A1[i + 1]);   // front cap
    quad(A0[i], A1[i], A1[i + 1], A0[i + 1]);   // a wall
    quad(B0[i], B0[i + 1], B1[i + 1], B1[i]);   // b wall
  }
  quad(A0[0], B0[0], B1[0], A1[0]); quad(A0[n - 1], A1[n - 1], B1[n - 1], B0[n - 1]);   // the two ends
  return closeMesh(P, I);
}
export { meshCheck };

// ---------------------------------------------------------------------------------------------------------------------------------- entries, hoods, doors and windows
/** Where a ray from the unit's centre along the opening's axis, shifted sideways by t and at height z, meets the form pushed in by `inset` (mm; 0 = the form itself, `foam` = the dome's concrete): l, or null. */
export function rayRoot(unit, f, t, z, inset = 0) {
  const g = (l) => unit.F(f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny, z) + inset;
  if (!(g(0) < 0)) return null;
  let lo = 0, hi = 2 * (unit.a + unit.S + 1);
  if (!(g(hi) > 0)) return null;
  for (let k = 0; k < 52; k++) { const m = (lo + hi) / 2; if (g(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/**
 * The outline of the entry's tunnel (and of the layers outside it) offset by `off` mm from the opening's own outline: a path in (t, z) from the floor on the
 * left, up the side, over the head and down the right side to the floor. A flat head has a mitre; an arch is the same circle's arc (radius R + off) cut by the
 * two vertical sides. `ns` points on a side, `na` on the head.
 */
export function outlinePath(pr, off, ns = 8, na = 48) {
  const w = pr.hw + off, out = [];
  const zTop = pr.arched ? pr.zc + Math.sqrt(Math.max(0, (pr.R + off) ** 2 - w * w)) : pr.head + off;
  for (let i = 0; i <= ns; i++) out.push([-w, (zTop * i) / ns]);
  if (pr.arched) { const half = Math.atan2(w, zTop - pr.zc); for (let i = 1; i < na; i++) { const a = -half + (2 * half * i) / na; out.push([(pr.R + off) * Math.sin(a), pr.zc + (pr.R + off) * Math.cos(a)]); } }
  else for (let i = 1; i < na; i++) out.push([-w + (2 * w * i) / na, zTop]);
  for (let i = 0; i <= ns; i++) out.push([w, zTop * (1 - i / ns)]);
  return { path: out, zTop, w };
}

const polyArea2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
/** A plan polygon (counter-clockwise) from (t, l) points. */
function planPoly(f, pts) { const p = pts.map(([t, l]) => [f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny]); return polyArea2(p) >= 0 ? p : p.reverse(); }
const meshPiece = (m) => ({ mesh: true, positions: m.positions, indices: m.indices });
const meshVol = (m) => meshCheck(m).volume;

/** Starting figures for a door or window (mm): not from any standard; the person's own figures stand. */
export const FILL_START = { frame: 60, leaf: 45, pane: 24, door: 900, doorHigh: 2100, window: 1200, windowHigh: 1200, windowSill: 900, doorMargin: 200 };

/**
 * The ray roots an entry is built from, and whether the entry fits (every outline point's ray meets the dome's concrete and form before the front wall).
 * → { T, L0, outer: [3 outline paths at T, T + foam, T + foam + membrane], inner, rIn, rT, rF0, rM0, rIn0, bad }. Shared by openingExtras and by the general builder
 * (freebuild.js cuts the dome's foam and membrane where the entry's concrete passes through them, and only for an entry that is really built).
 */
export function entryRoots(d, o, main) {
  const f = frameOf(main, o), pr = profile(o), tb0 = d.shell + d.thicken, T = o.entryThick > 0 ? o.entryThick : tb0, L0 = o.rRef + o.entry;
  const outer = [outlinePath(pr, T, 8, 48), outlinePath(pr, T + d.foam, 8, 48), outlinePath(pr, T + d.foam + d.membrane, 8, 48)], inner = outlinePath(pr, 0, 8, 48);
  const roots = (path, inset) => path.path.map(([t, z]) => rayRoot(main, f, t, z, inset));
  const rIn = roots(inner, d.foam), rT = roots(outer[0], d.foam), rF0 = roots(outer[1], 0), rM0 = roots(outer[2], 0), rIn0 = roots(inner, 0);
  const bad = [rIn, rT, rF0, rM0, rIn0].some((r) => r.some((v) => v === null || v > L0 - T - 1));
  return { f, pr, T, L0, outer, inner, rIn, rT, rF0, rM0, rIn0, bad, roots };
}
/** Is there an entry on this placed opening that openingExtras builds (a door with an entry that fits)? */
export const entryValid = (d, main, o) => o.entry > 0 && !(o.sill > 0) && !entryRoots(d, o, main).bad;

/**
 * The elements the openings add beyond the dome's own layers. d = the resolved design, kept = the placed openings (n, az, width, height, sill, head, rRef, headKind, rise,
 * sides, entry, entryThick, hood, hoodThick, fill, fillWidth, fillHeight), main = the main unit (surface.js makeUnit). → { elements, rows, problems } where rows has one entry
 * per opening that gained something: { n, entry: { front, thick, volume, … } | null, hood: { depth, thick, volume } | null, fill: { … } | null }.
 * The entry's layers: the CONCRETE tunnel runs from the flat front wall back to the dome's concrete (the form pushed in by the foam), the foam and the membrane outside it run
 * back to the form; the flat FRONT WALL (a rectangle, with the lunette above the springing of an arch as its own mesh) is concrete only; a strip footing under the two side
 * walls and the front wall, and a floor slab. The dome's own foam under the entry's concrete is counted twice (a thin ring, said in the notes).
 */
export function openingExtras(d, kept, main) {
  const elements = [], rows = [], problems = [];
  const tb0 = d.shell + d.thicken;
  for (const o of kept) {
    const f = frameOf(main, o), pr = profile(o), row = { n: o.n, entry: null, hood: null, fill: null };
    const isDoor = !(o.sill > 0), T = o.entryThick > 0 ? o.entryThick : tb0;
    let wallPlane = null;   // where a door or window stands when there is an entry: { l0, l1, hw, zTop, host }
    // ---------------- the entry
    if (o.entry > 0 && !isDoor) problems.push({ code: 'entry.sill', vars: { n: o.n } });
    else if (o.entry > 0) {
      const { L0, outer, inner, rIn, rT, rF0, rM0, rIn0, bad, roots } = entryRoots(d, o, main);
      if (bad) problems.push({ code: 'entry.high', vars: { n: o.n } });
      else {
        const front = L0 - T, rT0 = roots(outer[0], 0);
        // concrete tunnel: outer path (offset T) and inner path (the opening's outline), back at the dome's concrete, front at the front wall's back face
        const inB = prismMeshBack(f, outer[0].path, inner.path, rT, rIn, front);
        // i18n-ignore: an element name or object type stored in the model and written into the IFC file
        const eShell = el('entry' + o.n, 'entries', 'IFCWALL', 'Entry ' + o.n + ' walls and arch', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, Opening: o.n, StandsOutMm: o.entry } });
        eShell.pieces.push(meshPiece(inB)); eShell.qty.volume = meshVol(inB);
        elements.push(eShell);
        // foam, then the membrane, outside the concrete (to the form)
        const lay = (key, name, ifc, pre, material, color, pa, pb, ra, rb, prop) => {
          const m = prismMeshBack(f, pa.path, pb.path, ra, rb, L0);
          const e = el(key, 'entries', ifc, name, material, color, { predefined: pre, props: { ...prop, Opening: o.n } }); e.pieces.push(meshPiece(m)); e.qty.volume = meshVol(m); elements.push(e); return e;
        };
        let foamV = 0, memV = 0;
        if (d.foam > 0) foamV = lay('entry' + o.n + 'foam', 'Entry ' + o.n + ' foam', 'IFCCOVERING', 'INSULATION', 'foam', COLORS.foam, outer[1], outer[0], rF0, rT0, { ThicknessMm: d.foam }).qty.volume;
        if (d.membrane > 0) memV = lay('entry' + o.n + 'membrane', 'Entry ' + o.n + ' membrane', 'IFCCOVERING', 'MEMBRANE', 'membrane', COLORS.membrane, outer[2], outer[1], rM0, rF0, { ThicknessMm: d.membrane }).qty.volume;
        // the flat front wall (a rectangle between the outer faces, to the springing of an arch or the top of the roof), thickness T
        const wHalf = pr.hw + T, zWall = pr.arched ? outer[0].zTop : pr.head + T;
        const a = [f.cx + (L0 - T / 2) * f.ex - wHalf * f.nx, f.cy + (L0 - T / 2) * f.ey - wHalf * f.ny], b = [f.cx + (L0 - T / 2) * f.ex + wHalf * f.nx, f.cy + (L0 - T / 2) * f.ey + wHalf * f.ny];
        // the opening in the front wall (door or window), read before the wall's net volume
        const fw = o.fillWidth > 0 ? o.fillWidth : o.fill === 'window' ? Math.max(300, Math.min(FILL_START.window, 2 * pr.hw - 400)) : Math.min(FILL_START.door, 2 * pr.hw - FILL_START.doorMargin);
        const sillF = o.fill === 'window' ? Math.max(0, Math.min(FILL_START.windowSill, zWall - 300 - 150)) : 0;
        const fh = Math.max(300, Math.min(o.fillHeight > 0 ? o.fillHeight : o.fill === 'window' ? FILL_START.windowHigh : FILL_START.doorHigh, zWall - sillF - 100));
        const hasFill = o.fill === 'door' || o.fill === 'window';
        const fwC = Math.min(fw, 2 * pr.hw - 100);
        // 0.12 DOME.11: the door or window in the front wall FOLLOWS the opening's head: an arched opening gets an arched door of its own width and height (the same kind of
        // arch: a half-round one for 'arch', for 'segment' the typed rise held to half the door's width, else a quarter of its width). The BimCraft host's wall carries
        // rectangular openings only (the Door tool's openings are boxes), so the wall keeps one rectangular opening of the door's full height and the arch is made of
        // mesh: the two spandrels between that box and the arch are infill pieces, and the door's frame and leaf follow the arch.
        const fillArch = hasFill && pr.arched;
        const pf = hasFill ? profile({ width: fwC, sill: sillF, head: sillF + fh, headKind: fillArch ? o.headKind : 'flat', rise: fillArch && o.rise > 0 ? Math.min(o.rise, fwC / 2) : 0 }) : null;
        // i18n-ignore: an element name or object type stored in the model and written into the IFC file
        const eFront = el('entry' + o.n + 'front', 'entries', 'IFCWALLSTANDARDCASE', 'Entry ' + o.n + ' front wall', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, HeightMm: zWall, LengthMm: 2 * wHalf, Opening: o.n } });
        eFront.native = 'wall'; eFront.wall = { a, b, height: zWall, thickness: T };
        // an arch: `top` is the outline of the whole front, [mm along the wall, mm up], for a host whose walls can be shaped. Such a host makes ONE wall up to the
        // crown (the lunette's element is then part of it), so that a door put in afterwards may stand up into the arch, not only under the springing
        if (pr.arched) eFront.wall.top = outer[0].path.slice(8, outer[0].path.length - 8).map(([t, z]) => [t + wHalf, z]);
        eFront.pieces.push({ ext: true, outline: planPoly(f, [[-wHalf, L0 - T], [wHalf, L0 - T], [wHalf, L0], [-wHalf, L0]]), z0: 0, z1: zWall });
        eFront.qty.volume = 2 * wHalf * T * zWall - (hasFill ? fwC * fh * T : 0); eFront.qty.area = 2 * wHalf * zWall;
        elements.push(eFront);
        let lunV = 0;
        if (pr.arched) {   // the arch's lunette above the springing, flat on the front
          const arc = outer[0].path.slice(8, outer[0].path.length - 8), chord = arc.map(([t]) => [t, outer[0].zTop]);
          const zero = arc.map(() => L0 - T), fr = arc.map(() => L0);
          const m = prismMesh(f, arc, chord, zero, fr);
          // i18n-ignore: an element name or object type stored in the model and written into the IFC file
          const e = el('entry' + o.n + 'lunette', 'entries', 'IFCWALL', 'Entry ' + o.n + ' front wall, arch part', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, Opening: o.n } });
          e.pieces.push(meshPiece(m)); e.qty.volume = meshVol(m); lunV = e.qty.volume; elements.push(e);
        }
        // the spandrels of an arched door or window in the front wall: the wall between the opening's box and its arch (two infill meshes, wall thickness)
        let spanV = 0;
        if (fillArch && pf.rise > 1) {
          const hp = pf.headPath(48), half = hp.length >> 1, top = pf.head;
          for (const [lo, hi, nm] of [[0, half, 'a'], [half, hp.length - 1, 'b']]) {
            const arc = hp.slice(lo, hi + 1), chord = arc.map(([t]) => [t, top]);
            const m = prismMesh(f, arc, chord, arc.map(() => L0 - T), arc.map(() => L0));
            if (!m.indices.length) continue;
            // i18n-ignore: an element name or object type stored in the model and written into the IFC file
            const e = el('entry' + o.n + 'spandrel' + nm, 'entries', 'IFCWALL', 'Entry ' + o.n + ' front wall, spandrel ' + nm, 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, Opening: o.n } });
            e.pieces.push(meshPiece(m)); e.qty.volume = meshVol(m); spanV += e.qty.volume; elements.push(e);
          }
        }
        // 0.12 DOME.11: the front wall's foam and membrane, like the rest of the entry's skin (the sides and the head were wrapped already): the foam as a plate over the whole
        // front, standing out `foam` from the concrete, the membrane as a band round the foam's edge and a plate outside it; the door or window is cut out of both
        let frontFoamV = 0, frontMemV = 0;
        if (d.foam > 0 || d.membrane > 0) {
          const loop = (path) => path.path.map(([t, z]) => [t, z]);
          // the plate's outline: the entry's outline path at that offset, with the door's notch at the floor (a door) or the window's hole
          const hp = pf ? (pf.arched ? pf.headPath(48) : [[-pf.hw, pf.head], [pf.hw, pf.head]]) : null;   // the door's head, left springing to right
          const notch = (path) => {
            const base = loop(path);   // from (-w, 0) up over the head and down to (w, 0)
            if (!pf || pf.sill > 0) return base;
            return [...base, [pf.hw, 0], ...hp.slice().reverse(), [-pf.hw, 0]];   // along the floor to the door's right side, over its head, down its left side
          };
          const holeOf = () => (!pf || !(pf.sill > 0) ? null : [[-pf.hw, pf.sill], [pf.hw, pf.sill], ...hp.slice().reverse()]);
          const oriented = (poly, ccw) => { const a = polyArea2(poly); return (a >= 0) === ccw ? poly : poly.slice().reverse(); };
          const plate = (path, l0, l1) => { const h = holeOf(); return plateMesh(f, oriented(notch(path), true), h ? oriented(h, false) : null, l0, l1); };
          if (d.foam > 0) {
            const m = plate(outer[1], L0, L0 + d.foam);
            // i18n-ignore: an element name or object type stored in the model and written into the IFC file
            const e = el('entry' + o.n + 'frontfoam', 'entries', 'IFCCOVERING', 'Entry ' + o.n + ' front wall foam', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: d.foam, Opening: o.n } });
            e.pieces.push(meshPiece(m)); e.qty.volume = meshVol(m); frontFoamV = e.qty.volume; elements.push(e);
          }
          if (d.membrane > 0) {
            // the band round the foam's edge (between the foam's outline and the membrane's, as deep as the foam) and the plate in front of the foam (the membrane's outline)
            const l1 = L0 + d.foam;
            const band = prismMeshAB(f, outer[2].path, outer[1].path, outer[2].path.map(() => L0), outer[2].path.map(() => l1), outer[1].path.map(() => L0), outer[1].path.map(() => l1));
            // i18n-ignore: an element name or object type stored in the model and written into the IFC file
            const e = el('entry' + o.n + 'frontmembrane', 'entries', 'IFCCOVERING', 'Entry ' + o.n + ' front wall membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: d.membrane, Opening: o.n } });
            const pl = plate(outer[2], l1, l1 + d.membrane);
            e.pieces.push(meshPiece(band), meshPiece(pl)); e.qty.volume = meshVol(band) + meshVol(pl); frontMemV = e.qty.volume; elements.push(e);
          }
        }
        // the strip footing under the side walls and the front wall, the floor slab between
        const fwid = Math.max(d.footingWidth, T), mid = pr.hw + T / 2, ti = Math.max(50, mid - fwid / 2), to = mid + fwid / 2;
        const ring = (t) => { const r = rayRoot(main, f, t, 0, 0); return r === null ? null : r + (d.footingWidth / 2 - d.foam - tb0 / 2); };
        const bk = [-to, -ti, ti, to].map(ring);
        if (bk.some((v) => v === null) || bk.some((v) => v > L0 - T)) problems.push({ code: 'entry.base', vars: { n: o.n } });
        else {
          const fl = L0 - T / 2 - fwid / 2, fo = L0 - T / 2 + fwid / 2;
          const foot = planPoly(f, [[-to, bk[0]], [-to, fo], [to, fo], [to, bk[3]], [ti, bk[2]], [ti, fl], [-ti, fl], [-ti, bk[1]]]);
          const eFoot = el('entry' + o.n + 'footing', 'entries', 'IFCFOOTING', 'Entry ' + o.n + ' footing', 'concrete', COLORS.footing, { predefined: 'STRIP_FOOTING', props: { WidthMm: fwid, DepthMm: d.footingDepth, Opening: o.n } });
          eFoot.pieces.push({ ext: true, outline: foot, holes: [], z0: -d.footingDepth, z1: 0 }); eFoot.qty.area = Math.abs(polyArea2(foot)); eFoot.qty.volume = eFoot.qty.area * d.footingDepth;
          elements.push(eFoot);
          if (d.slab > 0) {
            const lf = Math.min(L0 - T, fl), tsl = Math.min(pr.hw, ti), bs = [-tsl, tsl].map((t) => ring(t));
            const slab = planPoly(f, [[-tsl, bs[0]], [-tsl, lf], [tsl, lf], [tsl, bs[1]]]);
            // i18n-ignore: an element name or object type stored in the model and written into the IFC file
            const eSlab = el('entry' + o.n + 'slab', 'entries', 'IFCSLAB', 'Entry ' + o.n + ' floor slab', 'concrete', COLORS.slab, { predefined: 'BASESLAB', props: { ThicknessMm: d.slab, Opening: o.n } });
            eSlab.pieces.push({ ext: true, outline: slab, holes: [], z0: -d.slab, z1: 0 }); eSlab.qty.area = Math.abs(polyArea2(slab)); eSlab.qty.volume = eSlab.qty.area * d.slab;
            elements.push(eSlab);
          }
        }
        const vShell = eShell.qty.volume;
        row.entry = { front: L0, thick: T, shellVolume: vShell, foamVolume: foamV, membraneVolume: memV, frontVolume: eFront.qty.volume, lunetteVolume: lunV, wallWidth: 2 * wHalf, wallHeight: zWall, standsOut: o.entry, spandrelVolume: spanV, frontFoamVolume: frontFoamV, frontMembraneVolume: frontMemV, fillArched: !!fillArch };
        wallPlane = { l0: L0 - T, l1: L0, hw: fwC / 2, sill: sillF, high: fh, host: eFront.key, flat: true, pf, arched: !!fillArch };
      }
    }
    // ---------------- the hood
    if (o.hood > 0) {
      if (o.entry > 0) problems.push({ code: 'hood.entry', vars: { n: o.n } });
      else {
        const th = o.hoodThick > 0 ? o.hoodThick : d.shell, N = 96, a = pr.headPath(N, 0), b = pr.headPath(N, th);
        const ra = a.map(([t, z]) => rayRoot(main, f, t, z, 0)), rb = b.map(([t, z]) => rayRoot(main, f, t, z, 0));
        if (ra.some((v) => v === null) || rb.some((v) => v === null)) problems.push({ code: 'hood.high', vars: { n: o.n } });
        else {
          const D = (i) => o.hood * Math.sin((Math.PI * i) / N);
          // the soffit and top follow the head's outline: front = back + the depth at that place (the same for the inner and the outer path of one index)
          const frontA = ra.map((v, i) => v + D(i)), frontB = rb.map((v, i) => v + D(i));
          const m = prismMeshAB(f, a, b, ra, frontA, rb, frontB);
          const e = el('hood' + o.n, 'hoods', 'IFCBUILDINGELEMENTPROXY', 'Hood ' + o.n, 'concrete', COLORS.concrete, { predefined: 'USERDEFINED', props: { DepthMm: o.hood, ThicknessMm: th, Opening: o.n } });
          e.pieces.push(meshPiece(m)); e.qty.volume = meshVol(m); e.qty.area = meshCheck(m).area;
          elements.push(e);
          row.hood = { depth: o.hood, thick: th, volume: e.qty.volume, closedForm: hoodVolume(pr, o.hood, th) };
        }
      }
    }
    // ---------------- a door or window as an element
    if (o.fill === 'door' || o.fill === 'window') {
      const fe = fillerElement(d, o, f, pr, wallPlane, tb0);
      if (fe) { elements.push(fe.element); row.fill = fe.row; }
    }
    if (row.entry || row.hood || row.fill) rows.push(row);
  }
  return { elements, rows, problems };
}

/** A prism whose A and B paths have their own back and front (the hood: the soffit and the top are on the form at their own places). */
function prismMeshAB(f, a, b, ba, fa, bb, fb) {
  const n = a.length, P = [], I = [];
  const at = (t, l, z) => { P.push(f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny, z); return P.length / 3 - 1; };
  const A0 = [], A1 = [], B0 = [], B1 = [];
  for (let i = 0; i < n; i++) { A0.push(at(a[i][0], ba[i], a[i][1])); A1.push(at(a[i][0], fa[i], a[i][1])); B0.push(at(b[i][0], bb[i], b[i][1])); B1.push(at(b[i][0], fb[i], b[i][1])); }
  const quad = (p, q, r, s) => I.push(p, q, r, p, r, s);
  for (let i = 0; i + 1 < n; i++) { quad(A0[i], A0[i + 1], B0[i + 1], B0[i]); quad(A1[i], B1[i], B1[i + 1], A1[i + 1]); quad(A0[i], A1[i], A1[i + 1], A0[i + 1]); quad(B0[i], B0[i + 1], B1[i + 1], B1[i]); }
  quad(A0[0], B0[0], B1[0], A1[0]); quad(A0[n - 1], A1[n - 1], B1[n - 1], B0[n - 1]);
  return closeMesh(P, I);
}
/**
 * A flat plate standing in the entry's front: the polygon `outline` (counter-clockwise in (t, z), simple, may be concave: a door's notch at the floor) with an optional
 * `hole` (a window), extruded along the axis from l0 to l1. Triangulated by ear clipping (tess.js); a closed, outward mesh. → { positions, indices }.
 */
export function plateMesh(f, outline, hole, l0, l1) {
  const P = [], I = [], pts = hole ? [...outline, ...hole] : outline.slice();
  const at = (t, l, z) => { P.push(f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny, z); return P.length / 3 - 1; };
  const A = pts.map(([t, z]) => at(t, l0, z)), B = pts.map(([t, z]) => at(t, l1, z));
  for (const [a, b, c] of triangulate(outline, hole ? [hole] : [])) { I.push(A[a], A[b], A[c]); I.push(B[a], B[c], B[b]); }
  const wall = (lo, n) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(A[lo + i], A[lo + j], B[lo + j], A[lo + i], B[lo + j], B[lo + i]); } };
  wall(0, outline.length); if (hole) wall(outline.length, hole.length);
  return closeMesh(P, I);
}

/** A strip with the back of each path on its own roots: `back` for a's vertices, `backB` for b's, one front for both. */
function prismMeshBack(f, a, b, back, backB, front) {
  const n = a.length, fr = typeof front === 'number' ? a.map(() => front) : front;
  return prismMeshAB(f, a, b, back, fr, backB, fr);
}

/**
 * The hood's volume by quadrature: the band between the head's outline and the same outline pushed out by `th`, times the depth sin(pi tau) hood at its place along the
 * head (tau = 0 at one springing, 1 at the other). Flat head: th x hood x (2 w / pi); an arch: the band's area element is th (R + th / 2) dphi.
 */
export function hoodVolume(pr, hood, th, N = 4000) {
  let v = 0;
  if (!pr.arched) { for (let i = 0; i < N; i++) v += th * 2 * pr.hw / N * hood * Math.sin((Math.PI * (i + 0.5)) / N); return v; }
  const half = Math.atan2(pr.hw, pr.zs - pr.zc);
  for (let i = 0; i < N; i++) v += th * (pr.R + th / 2) * (2 * half / N) * hood * Math.sin((Math.PI * (i + 0.5)) / N);
  return v;
}

/** The door or window element: a frame and a leaf or a pane, flat, in the entry's front wall or in the opening's own plane. */
export function fillerElement(d, o, f, pr, wp, tb0) {
  const door = o.fill === 'door', FR = FILL_START.frame, LF = door ? FILL_START.leaf : FILL_START.pane;
  let l0, l1, hw, z0, z1, host = null, arched = false;
  if (wp) { l0 = wp.l0; l1 = wp.l1; hw = wp.hw; z0 = wp.sill; z1 = wp.sill + wp.high; host = wp.host; arched = !!wp.arched; }
  else {
    const mid = o.rRef - d.foam - tb0 / 2, dep = Math.min(tb0, 150);
    l0 = mid - dep / 2; l1 = mid + dep / 2; hw = pr.hw; z0 = pr.sill; z1 = pr.head; arched = pr.arched;
  }
  const W = 2 * hw, H = z1 - z0, Q = wp && wp.pf ? wp.pf : pr;   // Q: the outline whose arch the frame and the leaf follow (the opening's own, or the door's in the entry's front wall)
  if (!(W > 2 * FR + 50) || !(H > 2 * FR + 50)) return null;
  const key = (door ? 'door' : 'window') + o.n, name = (door ? 'Door ' : 'Window ') + o.n;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const e = el(key, 'fills', door ? 'IFCDOOR' : 'IFCWINDOW', name, door ? 'timber' : 'glass', door ? '#8a6a48' : '#9ec4d8', { predefined: door ? 'DOOR' : 'WINDOW', objectType: wp ? (door ? 'Entry door' : 'Entry window') : (door ? 'Dome door' : 'Dome window'), props: { width: W, height: H, SillMm: z0, Opening: o.n } });
  if (!door) e.alpha = 0.45;
  e.fills = o.n; if (host) e.host = host;
  const lm = (l0 + l1) / 2, lt = Math.min(LF, l1 - l0), box = (t0, t1, za, zb, a0 = l0, a1 = l1) => ({ ext: true, outline: planPoly(f, [[t0, a0], [t1, a0], [t1, a1], [t0, a1]]), z0: za, z1: zb });
  // frame: two jambs, the head (an arch's head follows the arch) and, for a window, a sill member
  const zs = arched ? Q.zs : z1;
  e.pieces.push(box(-hw, -hw + FR, z0, zs), box(hw - FR, hw, z0, zs));
  if (!arched) e.pieces.push(box(-hw + FR, hw - FR, z1 - FR, z1));
  else {
    const n = 32, a = Q.headPath(n, 0), b = Q.headPath(n, -FR);
    const m = prismMesh(f, a, b, a.map(() => l0), a.map(() => l1)); e.pieces.push(meshPiece(m));
  }
  if (!door) e.pieces.push(box(-hw + FR, hw - FR, z0, z0 + FR));
  // leaf or pane, in the middle of the frame's depth
  const x0 = -hw + FR, x1 = hw - FR, zl0 = z0 + (door ? 0 : FR), zl1 = (arched ? zs : z1) - (arched ? 0 : FR);
  e.pieces.push(box(x0, x1, zl0, zl1, lm - lt / 2, lm + lt / 2));
  if (arched) {   // the leaf's cap under the arch's inner head
    const n = 32, arc = Q.headPath(n, -FR).filter(([t]) => Math.abs(t) <= x1 + 1e-6), chord = arc.map(([t]) => [t, zs]);
    const m = prismMesh(f, arc, chord, arc.map(() => lm - lt / 2), arc.map(() => lm + lt / 2)); if (m.indices.length) e.pieces.push(meshPiece(m));
  }
  e.qty.area = W * H;
  return { element: e, row: { key, kind: o.fill, width: W, height: H, sill: z0, inEntry: !!wp, host: host || null } };
}

// ---------------------------------------------------------------------------------------------------------------------------------- drawings
/** Plan symbols of the openings (added to the plan by drawings.js): parallel sides, entries (walls, front wall, foam line), hoods, a door's swing, a window's lines. words: { door, window }. */
export function openingPlanEnts(result, words = {}) {
  const d = result.design, { layout } = result.built, main = layout.main, out = [];
  if (!main || !layout.kept) return out;
  const tb0 = d.shell + d.thicken, rows = new Map((layout.openRows || []).map((r) => [r.n, r]));
  const poly = (layer, pts, closed = true) => out.push({ type: 'poly', layer, pts, closed });
  const line = (layer, a, b) => out.push({ type: 'line', layer, a, b });
  for (const o of layout.kept) {
    const f = frameOf(main, o), pr = profile(o), row = rows.get(o.n) || {};
    const P = (t, l) => [f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny];
    if (o.sides === 'parallel') for (const t of [-pr.hw, pr.hw]) {   // the two straight sides, from the concrete's inside face to the form
      const lo = rayRoot(main, f, t, 0, d.foam + tb0), hi = rayRoot(main, f, t, 0, 0);
      if (lo !== null && hi !== null) line('DOME-OPENING', P(t, lo), P(t, hi));
    }
    if (row.entry) {
      const T = row.entry.thick, L0 = row.entry.front;
      for (const sg of [-1, 1]) {
        const t0 = sg * pr.hw, t1 = sg * (pr.hw + T), lo0 = rayRoot(main, f, t0, 0, d.foam), lo1 = rayRoot(main, f, t1, 0, d.foam);
        if (lo0 !== null && lo1 !== null) poly('DOME-SHELL', [P(t0, lo0), P(t0, L0 - T), P(t1, L0 - T), P(t1, lo1)]);
        const tf = sg * (pr.hw + T + d.foam), lf = rayRoot(main, f, tf, 0, 0);
        if (d.foam > 0 && lf !== null) line('DOME-SKIN', P(tf, lf), P(tf, L0));
      }
      const wh = pr.hw + T;
      poly('DOME-SHELL', [P(-wh, L0 - T), P(wh, L0 - T), P(wh, L0), P(-wh, L0)]);
      if (d.foam > 0) line('DOME-SKIN', P(-(wh + d.foam), L0), P(wh + d.foam, L0));
    }
    if (row.hood) {   // the hood from above: the outer edge, where it stands out, and where it meets the form
      const N = 48, a = pr.headPath(N, 0), pts = [], back = [];
      a.forEach(([t, z], i) => { const r = rayRoot(main, f, t, z, 0); if (r === null) return; back.push(P(t, r)); pts.push(P(t, r + row.hood.depth * Math.sin((Math.PI * i) / N))); });
      if (pts.length > 2) poly('DOME-OPENING', [...back, ...pts.slice().reverse()]);
    }
    if (row.fill) {   // a door: the leaf swung open a quarter turn and its arc; a window: two lines across
      const lmid = row.fill.inEntry ? row.entry.front - row.entry.thick / 2 : o.rRef - d.foam - tb0 / 2, w = row.fill.width / 2;
      if (row.fill.kind === 'door') {
        const hinge = P(-w, lmid), tip = P(-w, lmid + row.fill.width), closed = P(w, lmid);
        line('DOME-OPENING', hinge, tip); line('DOME-OPENING', hinge, closed);
        const a0 = Math.atan2(closed[1] - hinge[1], closed[0] - hinge[0]), a1 = Math.atan2(tip[1] - hinge[1], tip[0] - hinge[0]);
        out.push({ type: 'arc', layer: 'DOME-OPENING', c: hinge, r: row.fill.width, a0: Math.min(a0, a1) - (Math.abs(a1 - a0) > Math.PI ? 0 : 0), a1: Math.max(a0, a1) });
      } else { line('DOME-OPENING', P(-w, lmid - 25), P(w, lmid - 25)); line('DOME-OPENING', P(-w, lmid + 25), P(w, lmid + 25)); }
    }
  }
  return out;
}

/**
 * The outline of an opening's frame band in (t, z) (looking along the opening's axis): a flat head with radial sides is the rectangle grown by the jambs (the angle
 * `frameJambs` gives each side, so the lateral width is rRef sin(half + jamb)) up to a frame's width over the head; every other head (an arch, parallel sides) is the
 * opening's outline pushed out by the band's width (`outlinePath`, an arch's concentric arc). It starts at the floor, or a frame's width under the sill. The same band the
 * mesh builder thickens (frameRegion).
 */
export function frameOutline(kept, o, pr, fw) {
  const jam = frameJambs(kept, fw)[Math.max(0, kept.indexOf(o))], fwA = Math.min(fw, o.rRef * Math.min(jam.jl, jam.jr)), lo = o.sill > 0 ? Math.max(0, o.sill - fw) : 0;
  if (!pr.arched && o.sides !== 'parallel') {
    const l = o.rRef * Math.sin(o.half + jam.jl), r = o.rRef * Math.sin(o.half + jam.jr), hi = o.head + fw;
    return [[-l, lo], [-l, hi], [r, hi], [r, lo]];
  }
  const off = fwA, pa = outlinePath(pr, off).path, floor = o.sill > 0 ? Math.max(0, o.sill - off) : 0;
  return pa.map(([t, z]) => [t, Math.max(z, floor)]);
}

/**
 * "Section through opening n": looking along the opening's axis, the cut across it (or across its entry): the opening's outline with its arch, the entry's concrete (and
 * foam), the hood's outline, and the door or window in it. One block per opening that has an arch, an entry, a hood or a fill, drawn from (x0, y0) downward, each block
 * as wide as its opening. words: { opening, section }. → ents.
 */
export function openingDetailEnts(result, words = {}, x0 = 0, y0 = 0) {
  const d = result.design, { layout } = result.built, out = [], rows = new Map((layout.openRows || []).map((r) => [r.n, r]));
  const W = { opening: msg('dome.w.opening'), ...words }, mm = (v) => (d.units === 'imperial' ? (v / 304.8).toFixed(2) + ' ft' : (v / 1000).toFixed(2) + ' m');
  let y = y0;
  for (const o of layout.kept || []) {
    const pr = profile(o), row = rows.get(o.n), fw = d.frameWidth > 0 && d.frameExtra > 0 ? d.frameWidth : 0;
    if (!(pr.arched || row || fw)) continue;
    const T = row && row.entry ? row.entry.thick : 0, big = pr.head + T + d.foam + 600 + fw, cx = x0;
    const at = (path, dz = 0) => path.map(([t, z]) => [cx + t, y - big + z + dz]);
    const inner = outlinePath(pr, 0);
    if (o.sill > 0) out.push({ type: 'poly', layer: 'DOME-OPENING', pts: [...pr.headPath(48, 0).map(([t, z]) => [cx + t, y - big + z]), [cx + pr.hw, y - big + o.sill], [cx - pr.hw, y - big + o.sill]], closed: true });
    else out.push({ type: 'poly', layer: 'DOME-OPENING', pts: at(inner.path), closed: false });
    if (fw) {   // 0.12 DOME.13: the opening's frame, where the concrete is thickened: the outline pushed out by the frame's width (an arched head: the concentric arc, so the band follows the head)
      const pts = frameOutline(layout.kept, o, pr, fw);
      out.push({ type: 'poly', layer: 'DOME-OPENING', pts: pts.map(([t, z]) => [cx + t, y - big + z]), closed: o.sill > 0 && Math.max(0, o.sill - fw) > 0 });
    }
    if (row && row.entry) {
      out.push({ type: 'poly', layer: 'DOME-SHELL', pts: at(outlinePath(pr, T).path), closed: false });
      if (d.foam > 0) out.push({ type: 'poly', layer: 'DOME-SKIN', pts: at(outlinePath(pr, T + d.foam).path), closed: false });
    }
    if (row && row.hood) out.push({ type: 'poly', layer: 'DOME-OPENING', pts: [...pr.headPath(48, 0), ...pr.headPath(48, row.hood.thick).reverse()].map(([t, z]) => [cx + t, y - big + z]), closed: true });
    if (row && row.fill && row.fill.inEntry) {
      const fw = row.fill.width / 2, z0 = row.fill.sill, z1 = row.fill.sill + row.fill.height;
      out.push({ type: 'poly', layer: 'DOME-OPENING', pts: [[cx - fw, y - big + z0], [cx + fw, y - big + z0], [cx + fw, y - big + z1], [cx - fw, y - big + z1]], closed: true });
    }
    out.push({ type: 'line', layer: 'DOME-BASE', a: [cx - pr.hw - T - fw - 600, y - big], b: [cx + pr.hw + T + fw + 600, y - big] });
    out.push({ type: 'text', layer: 'DOME-TEXT', at: [cx, y + 200], h: 140, s: W.opening + ' ' + o.n + ': ' + mm(o.width) + ' x ' + mm(o.height) + (pr.arched ? ', rise ' + mm(pr.rise) : ''), ha: 'center' });
    out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [cx - pr.hw, y - big], p2: [cx + pr.hw, y - big], loc: [cx, y - big - 350], rot: 0 });
    y -= big + 1400;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------- 0.12.1 (pitfalls): arched and framed by default
/** Starting figures for an opening's frame (the thickened edge band, mm): NOT FROM ANY STANDARD, the panel and every result say so. Used where a new opening is made and by the one-click fix "Add a frame". */
export const ARCH_FRAME_START = { frameWidth: 300, frameExtra: 100 };
/** The smallest straight part left under an arch (mm), as model.js MIN_STRAIGHT (kept here so this file needs no import of the model). */
const STRAIGHT_UNDER_ARCH = 100;
/**
 * The arched head an opening of this width and height can have: a half-round arch when its half width fits under the top with a straight part left, else a segment
 * whose rise takes what is left (never less than a twentieth of the width). → { head: 'arch' } or { head: 'segment', rise }.
 */
export function archFor(width, height) {
  const half = width / 2, room = Math.max(1, height - STRAIGHT_UNDER_ARCH);
  if (half <= room) return { head: 'arch' };
  return { head: 'segment', rise: Math.max(width / 20, Math.min(half, room)) };
}
/**
 * A generator opening from a door or window a person placed with the host's own tools on the dome's stem wall (lane bimnative reads them back: "Adopt doors and
 * windows"). h = { az (degrees from +x, counter-clockwise) | x, y (a point on the wall, mm, in the dome's axes: az is found from it; cx, cy = the dome's centre, 0 by
 * default), width, height, sill (default 0 for a door, 900 for a window: a starting figure, not from a standard), kind ('door' | 'window'; a sill of 0 means a door when kind is
 * not given) }. → { kind, az, width, height, sill, head: 'arch' | 'segment' (rise), ... } with the ARCHED HEAD of the pitfalls rule; the frame is a global figure of the dome
 * (frameWidth, frameExtra: `ARCH_FRAME_START`), switched on by the caller when it is 0. Returns null when the figures are not usable (no width or height).
 */
export function openingFromHosted(h = {}) {
  const w = Number(h.width), ht = Number(h.height);
  if (!(w > 0) || !(ht > 0)) return null;
  let az = Number(h.az);
  if (!Number.isFinite(az)) {
    const x = Number(h.x) - (Number(h.cx) || 0), y = Number(h.y) - (Number(h.cy) || 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    az = (Math.atan2(y, x) * 180) / Math.PI;
  }
  az = ((az % 360) + 360) % 360;
  const sillIn = Number(h.sill);
  const kind = h.kind === 'window' || h.kind === 'door' ? h.kind : sillIn > 0 ? 'window' : 'door';
  const sill = kind === 'door' ? 0 : sillIn > 0 ? sillIn : 900;
  return { kind, az, width: w, height: ht, sill, ...archFor(w, ht) };
}
