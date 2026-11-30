/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * brep.js — cc-nurbs (0.12 KRN.1 phase 1, session `krn-phase1`): the EXACT TOPOLOGY of a solid. Faces → loops → co-edges → edges →
 * vertices, every edge one exact curve (a line, circle or ellipse of analytic.js) used by exactly two co-edges, once each way.
 * DOM-free; written from the plain definitions (no kernel's code read).
 *
 * The data (plain JSON; kept on the solid as the OPTIONAL key `brep`: `doc.solids[i].brep`, so a reader that does not know it still
 * opens the faces with their polygon trims):
 *   { v: 1,
 *     surfaces: [record],                          analytic.js records (plane, cylinder, cone, sphere)
 *     vertices: [[x, y, z]],
 *     edges:    [{ c: curve record, t: [t0, t1], v: [start vertex, end vertex] }]    t0 < t1; a closed edge (a whole circle) has
 *                                                  t1 = t0 + 2π and one vertex twice
 *     faces:    [{ s: surface index, out: 1 | −1, loops: [[co-edge]] }]   faces[k] is the solid's k-th face (doc.solids[i].faces[k]);
 *                                                  out = 1: the solid's outward normal is the record's natural normal; a co-edge is
 *                                                  ±(edge index + 1), minus = against the edge's direction; every loop runs
 *                                                  counter-clockwise about the OUTWARD normal (the face on its left); a face has no
 *                                                  outer / inner loop flag (a sphere's face may have none at all)
 *     tol?:     number                             the chord tolerance the faces' polygon trims were sampled at (a Boolean's result)
 *     sig:      [number]                           one fingerprint per face of its item's surface and polygon trim (sigOf): a face
 *                                                  edited by something that does not know the topology no longer matches, and the
 *                                                  topology is dropped rather than trusted
 *   }
 * The curve of an edge in a face's (u, v) is not stored as a second curve: it IS the edge's 3-D curve under the face's exact
 * closed-form map (analytic.recognise(surface).map; `pcurve` evaluates it). The polygon trim of every face is sampled from the edges at
 * the same parameters on both faces of an edge (`toFaces`), so neighbouring faces share their boundary points.
 *
 *   VALID_REL = 1e-7 (untrusted topology: geometry must agree within this share of the solid's size)
 *   check(brep) → { ok, V, E, F, L, shells, genus, euler, badEdges, openLoops }      every edge used once each way; Euler–Poincaré
 *       V − E + F − (L − F) = 2 (shells − genus) (a face's region is planar: χ = 2 − loops)
 *   measure(brep) → { volume, area, centroid }   divergence theorem: every face's integral is turned into line integrals along its
 *       exact edge curves (adaptive Gauss–Legendre), no triangles: ∬ n dA = ½ ∮ P × dP for any face; area and first moments from a
 *       1-form per surface kind (see the code)
 *   sampleParams(edge, tol) → [t]     toFaces(brep, { tol, reuse: Map(face → { surface, trim }) }) → { items: [{ surface, trim }], brep }   exact NURBS patches + polygon trims
 *       (throws analytic.Refuse when a face cannot be laid out in one patch: `seam`, `pole`, `face_shape`, `detail`)
 *   pcurve(brep, surface, coedge, t) → [u, v]   boxBrep · cylinderBrep · coneBrep · sphereBrep (the primitives' topology, made with the faces)
 *   sigOf(item) · cleanBrep(x, items) → brep | null (untrusted input: validated, capped, dropped when inconsistent) · bboxOf(brep)
 */
import * as CU from './curve.js';
import * as S from './surface.js';
import * as T from './trim.js';
import * as V from './vec.js';
import * as A from './analytic.js';

/** Untrusted topology must agree with the faces within this share of the solid's size (a file keeps 64-bit numbers exactly; this
 *  only has to tell a consistent record from a wrong one). */
export const VALID_REL = 1e-7;
export const MAX_VERTICES = 200000;
export const MAX_EDGES = 300000;
export const MAX_FACE_LOOPS = 4096;
const TAU = 2 * Math.PI;

export const ceEdge = (ce) => Math.abs(ce) - 1;
export const ceFwd = (ce) => ce > 0;

export function bboxOf(brep) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const put = (p) => { for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } };
  for (const p of brep.vertices) put(p);
  for (const e of brep.edges) { const b = A.cbox(e.c, e.t[0], e.t[1]); put(b.slice(0, 3)); put(b.slice(3)); }
  // a face reaches no further than its edges, but for a sphere (taken whole) and a cone's apex (taken in always)
  for (const f of brep.faces) { const r = brep.surfaces[f.s]; if (r.kind === 'sphere' || r.kind === 'torus') { const R = r.kind === 'torus' ? r.R + r.r : r.r; put(r.o.map((x) => x - R)); put(r.o.map((x) => x + R)); } else if (r.kind === 'cone') put(r.o); }
  return { lo, hi, size: Math.max(1e-9, V.dist(lo, hi)) };
}

// ------------------------------------------------------------------------------------------------ checks

export function check(brep) {
  const E = brep.edges.length, use = new Int32Array(E * 2);
  let L = 0, openLoops = 0;
  const parent = brep.faces.map((_, i) => i), find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const faceOf = new Int32Array(E).fill(-1);
  brep.faces.forEach((f, fi) => {
    for (const loop of f.loops) {
      L++;
      loop.forEach((ce, k) => {
        const e = ceEdge(ce), ed = brep.edges[e], nx = loop[(k + 1) % loop.length], en = brep.edges[ceEdge(nx)];
        use[e * 2 + (ceFwd(ce) ? 0 : 1)]++;
        if ((ceFwd(ce) ? ed.v[1] : ed.v[0]) !== (ceFwd(nx) ? en.v[0] : en.v[1])) openLoops++;
        if (faceOf[e] < 0) faceOf[e] = fi; else parent[find(fi)] = find(faceOf[e]);
      });
    }
  });
  let badEdges = 0;
  for (let e = 0; e < E; e++) if (use[e * 2] !== 1 || use[e * 2 + 1] !== 1) badEdges++;
  const shells = new Set(brep.faces.map((_, i) => find(i))).size, F = brep.faces.length, Vn = brep.vertices.length;
  // a face's region is a sphere with holes (χ = 2 − loops) on a plane, cylinder, cone or sphere; a torus's face that no loop cuts
  // round the tube or round the axis still carries the torus's handle (χ = −loops): 2 less each
  let handles = 0;
  for (const f of brep.faces) if (brep.surfaces[f.s].kind === 'torus' && f.loops.every((loop) => { const w = winding(brep, brep.surfaces[f.s], loop); return w[0] === 0 && w[1] === 0; })) handles++;
  const euler = Vn - E + F - (L - F) - 2 * handles, genus = shells - euler / 2;
  return { ok: badEdges === 0 && openLoops === 0 && F > 0 && Number.isInteger(genus) && genus >= 0, V: Vn, E, F, L, shells, genus, euler, badEdges, openLoops };
}

/** How often a loop on a turned surface goes round the axis (θ) and, on a torus, round the tube (φ): [Wθ, Wφ]. */
export function winding(brep, rec, loop) {
  let a = 0, b = 0;
  for (const ce of loop) {
    const e = brep.edges[ceEdge(ce)], n = e.c.kind === 'line' ? 4 : Math.max(8, Math.ceil((e.t[1] - e.t[0]) / (Math.PI / 12))), sg = ceFwd(ce) ? 1 : -1;
    let prev = A.chart(rec, A.cpoint(e.c, e.t[0]));
    for (let i = 1; i <= n; i++) { const q = A.chart(rec, A.cpoint(e.c, e.t[0] + (e.t[1] - e.t[0]) * i / n)); a += sg * wrapPi(q[0] - prev[0]); b += sg * wrapPi(q[1] - prev[1]); prev = q; }
  }
  return [Math.round(a / TAU), rec.kind === 'torus' ? Math.round(b / TAU) : 0];
}
/** Where a torus face's chart is cut in φ: the middle of the widest gap between its loops' points (pc = that − π). */
function torusCut(rec, pts) {
  if (!pts.length) return { pc: rec.pc || 0, clear: Math.PI };
  const ph = pts.map((p) => { const x = A.chart({ ...rec, pc: 0 }, p)[1]; return x - TAU * Math.floor(x / TAU); }).sort((x, y) => x - y);
  let best = -1, cut = 0;
  for (let i = 0; i < ph.length; i++) { const nx = i + 1 < ph.length ? ph[i + 1] : ph[0] + TAU, gap = nx - ph[i]; if (gap > best) { best = gap; cut = ph[i] + gap / 2; } }
  return { pc: cut - Math.PI, clear: best / 2 };
}

// ------------------------------------------------------------------------------------------------ exact measures

// Gauss–Legendre, 8 points (exact for polynomials of degree 15), on −1…1
const GX = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const GW = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
function gl8(f, a, b, n) {
  const m = (a + b) / 2, h = (b - a) / 2, out = new Float64Array(n + 1), y = new Float64Array(n);
  for (let i = 0; i < 4; i++) for (let sg = -1; sg <= 1; sg += 2) {
    f(m + sg * h * GX[i], y);
    const w = GW[i] * h;
    for (let k = 0; k < n; k++) { out[k] += w * y[k]; out[n] += Math.abs(w * y[k]); }
  }
  return out;
}
/** Quadrature tolerance: a piece is accepted when halving it changes the integral by less than this share of ∫|f| (the integrands
 *  are polynomials and trigonometric polynomials along lines, circles and ellipses, so pieces of a quarter turn already agree to
 *  rounding; the halving is the adaptive safety net). */
export const QUAD_REL = 1e-14;
function adapt(f, a, b, whole, n, depth, acc, rel) {
  const m = (a + b) / 2, l = gl8(f, a, m, n), r = gl8(f, m, b, n);
  let err = 0;
  for (let k = 0; k < n; k++) err = Math.max(err, Math.abs(l[k] + r[k] - whole[k]));
  if (depth >= 12 || err <= rel * (l[n] + r[n]) + 1e-300) { for (let k = 0; k < n; k++) acc[k] += l[k] + r[k]; return; }
  adapt(f, a, m, l, n, depth + 1, acc, rel); adapt(f, m, b, r, n, depth + 1, acc, rel);
}
/** An ssi edge's derivative loses digits beside its two turning points (analytic.js: a quotient of two numbers that both go to 0), and a
 *  fitted edge is only as good as its fit: their pieces are accepted at this share instead of QUAD_REL. */
export const QUAD_REL_SSI = 1e-11;
function integrate(f, a, b, n, pieces, acc, rel = QUAD_REL) {
  for (let i = 0; i < pieces; i++) { const x0 = a + (b - a) * i / pieces, x1 = a + (b - a) * (i + 1) / pieces; adapt(f, x0, x1, gl8(f, x0, x1, n), n, 0, acc, rel); }
}

const POLES = (() => { const out = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) out.push(V.norm([x, y, z])); return out; })();
/** A pole direction for a sphere's face that stays as far as it can from the face's edges (both poles). */
function clearPole(rec, pts, prefer) {
  let best = null, bd = -1;
  for (const z of [prefer, ...POLES.map((q) => V.add(V.add(V.mul(rec.x, q[0]), V.mul(rec.y, q[1])), V.mul(rec.z, q[2])))]) {
    let d = Infinity;
    for (const p of pts) { const c = Math.abs(V.dot(V.sub(p, rec.o), z)) / rec.r; d = Math.min(d, Math.acos(Math.min(1, c))); }
    if (z === prefer && d > 0.35) return { z, clear: d };
    if (d > bd) { bd = d; best = z; }
  }
  return { z: best, clear: bd };
}

/** Can the solid be measured exactly: every face analytic (a face on a free-form surface has no closed 1-forms here). */
export const measurable = (brep) => brep.surfaces.every((r) => r.kind !== 'nurbs');

export function measure(brep) {
  if (!measurable(brep)) A.refuse('surface_other');
  const c0 = [0, 0, 0];
  if (brep.vertices.length) { for (const p of brep.vertices) for (let k = 0; k < 3; k++) c0[k] += p[k] / brep.vertices.length; } else if (brep.surfaces.length) for (let k = 0; k < 3; k++) c0[k] = brep.surfaces[0].o[k];
  let volume = 0, area = 0;
  const M = [0, 0, 0], faceArea = [];
  for (const f of brep.faces) {
    const r = brep.surfaces[f.s], Dv = V.sub(r.o, c0);
    let zf = r.z, pc = 0;
    if ((r.kind === 'sphere' || r.kind === 'torus') && f.loops.length) {
      const pts = [];
      for (const loop of f.loops) for (const ce of loop) { const e = brep.edges[ceEdge(ce)]; for (let i = 0; i < 12; i++) pts.push(A.cpoint(e.c, e.t[0] + (e.t[1] - e.t[0]) * i / 12)); }
      if (r.kind === 'sphere') zf = clearPole(r, pts, r.z).z;
      else {
        // the φ range is cut where no loop comes; a loop that goes round the tube leaves no such place (not built: refused)
        if (f.loops.some((loop) => winding(brep, r, loop)[1] !== 0)) A.refuse('face_shape', { at: 'torus_tube' });
        pc = torusCut(r, pts).pc;
      }
    }
    const ca = r.kind === 'cone' ? Math.cos(r.a) : 0, sa = r.kind === 'cone' ? Math.sin(r.a) : 0;
    // per point of an edge, written into y: [½ Q × dP (3), the area form, the moment form (3), a torus's volume form] (plain numbers: this is the inner loop)
    const kind = r.kind, o0 = r.o[0], o1 = r.o[1], o2 = r.o[2], z0 = zf ? zf[0] : 0, z1 = zf ? zf[1] : 0, z2 = zf ? zf[2] : 0, D0 = Dv[0], D1 = Dv[1], D2 = Dv[2];
    const form = (c) => {
      const isLine = c.kind === 'line', conic = c.kind === 'circle' || c.kind === 'ellipse';
      return (t, y) => {
        let P0, P1, P2, T0, T1, T2;
        if (isLine) { P0 = c.p[0] + t * c.d[0]; P1 = c.p[1] + t * c.d[1]; P2 = c.p[2] + t * c.d[2]; T0 = c.d[0]; T1 = c.d[1]; T2 = c.d[2]; } else if (conic) {
          const ca = c.a * Math.cos(t), sb = c.b * Math.sin(t), sa = -c.a * Math.sin(t), cb = c.b * Math.cos(t);
          P0 = c.c[0] + ca * c.x[0] + sb * c.y[0]; P1 = c.c[1] + ca * c.x[1] + sb * c.y[1]; P2 = c.c[2] + ca * c.x[2] + sb * c.y[2];
          T0 = sa * c.x[0] + cb * c.y[0]; T1 = sa * c.x[1] + cb * c.y[1]; T2 = sa * c.x[2] + cb * c.y[2];
        } else { const P = A.cpoint(c, t), T = A.cderiv(c, t); P0 = P[0]; P1 = P[1]; P2 = P[2]; T0 = T[0]; T1 = T[1]; T2 = T[2]; }   // an ssi curve's formula, a fitted edge
        const Q0 = P0 - c0[0], Q1 = P1 - c0[1], Q2 = P2 - c0[2], q0 = P0 - o0, q1 = P1 - o1, q2 = P2 - o2;
        y[0] = (Q1 * T2 - Q2 * T1) / 2; y[1] = (Q2 * T0 - Q0 * T2) / 2; y[2] = (Q0 * T1 - Q1 * T0) / 2; y[3] = y[4] = y[5] = y[6] = y[7] = 0;
        if (kind === 'plane') {
          const x = q0 * r.x[0] + q1 * r.x[1] + q2 * r.x[2], yy = q0 * r.y[0] + q1 * r.y[1] + q2 * r.y[2];
          y[4] = x * x / 2 * (T0 * r.y[0] + T1 * r.y[1] + T2 * r.y[2]); y[5] = -yy * yy / 2 * (T0 * r.x[0] + T1 * r.x[1] + T2 * r.x[2]);
          return;
        }
        const h = q0 * z0 + q1 * z1 + q2 * z2, v0 = q0 - h * z0, v1 = q1 - h * z1, v2 = q2 - h * z2, rho = Math.sqrt(v0 * v0 + v1 * v1 + v2 * v2);
        if (!(rho > 1e-300)) return;
        const e0 = v0 / rho, e1 = v1 / rho, e2 = v2 / rho;
        const dth = (T0 * (z1 * e2 - z2 * e1) + T1 * (z2 * e0 - z0 * e2) + T2 * (z0 * e1 - z1 * e0)) / rho, De = D0 * e0 + D1 * e1 + D2 * e2;
        if (kind === 'cylinder') {
          const g = (De + r.r) * r.r * dth, hh = h * h / 2;
          y[3] = -r.r * h * dth; y[4] = -((D0 + e0 * r.r) * h + z0 * hh) * g; y[5] = -((D1 + e1 * r.r) * h + z1 * hh) * g; y[6] = -((D2 + e2 * r.r) * h + z2 * hh) * g;
          return;
        }
        const Dz = D0 * z0 + D1 * z1 + D2 * z2;
        if (kind === 'cone') {
          const s = h * ca + rho * sa, qn = De * ca - Dz * sa, k1 = qn * sa * s * s / 2 * dth, k2 = qn * sa * s * s * s / 3 * dth;
          y[3] = -sa * s * s / 2 * dth;
          y[4] = -(D0 * k1 + (z0 * ca + e0 * sa) * k2); y[5] = -(D1 * k1 + (z1 * ca + e1 * sa) * k2); y[6] = -(D2 * k1 + (z2 * ca + e2 * sa) * k2);
          return;
        }
        if (kind === 'torus') {
          // P = o + (R + r·cos φ)·e + r·sin φ·z, n = cos φ·e + sin φ·z, dA = r·(R + r·cos φ) dφ dθ. Each form is the integral in φ' from
          // the point's φ up to the top of the face's φ range (pc + π) of its integrand, at this θ: area 1; volume (P − o)·n =
          // R·cos φ + r; moments X·(X·n) with X = P − c0. The integrands are trigonometric polynomials of degree 3 in φ': Gauss–Legendre
          // (8 points) on pieces of at most π/3 integrates them to rounding.
          const R = r.R, rr = r.r, ph0 = Math.atan2(h, rho - R), ph = pc + (ph0 - pc - TAU * Math.round((ph0 - pc) / TAU)), top = pc + Math.PI;
          const np = Math.max(1, Math.ceil((top - ph) / (Math.PI / 3)));
          let Ia = 0, Iv = 0, Ix = 0, Ie = 0, Iz = 0;
          for (let p = 0; p < np; p++) {
            const m = ph + (top - ph) * (p + 0.5) / np, hw = (top - ph) / np / 2;
            for (let i = 0; i < 4; i++) for (let sg = -1; sg <= 1; sg += 2) {
              const x = m + sg * hw * GX[i], c = Math.cos(x), s = Math.sin(x), w = GW[i] * hw * rr * (R + rr * c), xn = De * c + Dz * s + R * c + rr;
              Ia += w; Iv += w * (R * c + rr); Ix += w * xn; Ie += w * xn * (R + rr * c); Iz += w * xn * rr * s;
            }
          }
          y[3] = Ia * dth; y[7] = Iv * dth;
          y[4] = (D0 * Ix + e0 * Ie + z0 * Iz) * dth; y[5] = (D1 * Ix + e1 * Ie + z1 * Iz) * dth; y[6] = (D2 * Ix + e2 * Ie + z2 * Iz) * dth;
          return;
        }
        // sphere: ∫ from the latitude up to the north pole of the integrand × cos φ, in closed form (s = sin φ, cs = cos φ)
        const R = r.r, s = h / R, cs = rho / R, ph = Math.atan2(h, rho);
        const I1 = 1 - s, Ic = Math.PI / 4 - ph / 2 - s * cs / 2, Is = (1 - s * s) / 2, Icc = 2 / 3 - s + s * s * s / 3, Ics = cs * cs * cs / 3, Iss = (1 - s * s * s) / 3;
        const k0 = De * Ic + Dz * Is + R * I1, k1 = R * (De * Icc + Dz * Ics + R * Ic), k2 = R * (De * Ics + Dz * Iss + R * Is), w = R * R * dth;
        y[3] = w * I1; y[4] = w * (D0 * k0 + e0 * k1 + z0 * k2); y[5] = w * (D1 * k0 + e1 * k1 + z1 * k2); y[6] = w * (D2 * k0 + e2 * k1 + z2 * k2);
      };
    };
    const acc = new Float64Array(8);
    for (const loop of f.loops) for (const ce of loop) {
      const e = brep.edges[ceEdge(ce)], part = new Float64Array(8), k = e.c.kind;
      const pieces = k === 'line' ? 1 : k === 'bspline' ? Math.max(1, e.c.curve.cvs.length - e.c.curve.deg) : Math.max(1, Math.ceil((e.t[1] - e.t[0]) / (Math.PI / 2)));
      integrate(form(e.c), e.t[0], e.t[1], 8, pieces, part, k === 'ssi' || k === 'bspline' ? QUAD_REL_SSI : QUAD_REL);
      for (let i = 0; i < 8; i++) acc[i] += ceFwd(ce) ? part[i] : -part[i];
    }
    const VA = [acc[0], acc[1], acc[2]];
    let fa;
    if (r.kind === 'plane') {
      const a = V.dot(VA, r.n) * f.out, d0 = V.dot(Dv, r.n);
      fa = a; volume += f.out * d0 * a / 3;
      for (let k = 0; k < 3; k++) M[k] += f.out * d0 * Dv[k] * a + d0 * (r.x[k] * acc[4] + r.y[k] * acc[5]);
    } else if (r.kind === 'cylinder') {
      fa = f.out * acc[3]; volume += (V.dot(Dv, VA) + r.r * acc[3]) / 3;
      for (let k = 0; k < 3; k++) M[k] += acc[4 + k];
    } else if (r.kind === 'cone') {
      fa = f.out * acc[3]; volume += V.dot(Dv, VA) / 3;
      for (let k = 0; k < 3; k++) M[k] += acc[4 + k];
    } else if (r.kind === 'torus') {
      // as the sphere below: the forms are regular at the top of the φ range and not at its bottom; a face that holds the circle the
      // range is cut at misses the whole torus's integrals (area 4π²·R·r, ∬ (P − o)·n dA = 6π²·R·r², moments 4·V·D with V = 2π²·R·r²)
      let a = f.loops.length ? f.out * acc[3] : 0;
      const whole = !f.loops.length || a < 0, PI2 = Math.PI * Math.PI;
      if (whole) a += 4 * PI2 * r.R * r.r;
      fa = a; volume += (V.dot(Dv, VA) + acc[7] + (whole ? f.out * 6 * PI2 * r.R * r.r * r.r : 0)) / 3;
      for (let k = 0; k < 3; k++) M[k] += acc[4 + k] + (whole ? f.out * 8 * PI2 * r.R * r.r * r.r * Dv[k] : 0);
    } else {
      // the 1-forms are regular at the north pole and not at the south pole: a face that holds the south pole misses the whole sphere's
      // integral (the area comes out negative, which says so)
      let a = f.loops.length ? f.out * acc[3] : 0;
      const south = !f.loops.length || a < 0;
      if (south) a += 4 * Math.PI * r.r * r.r;
      fa = a; volume += (V.dot(Dv, VA) + f.out * r.r * a) / 3;
      for (let k = 0; k < 3; k++) M[k] += acc[4 + k] + (south ? f.out * 16 / 3 * Math.PI * r.r ** 3 * Dv[k] : 0);
    }
    area += fa; faceArea.push(fa);
  }
  return { volume, area, centroid: volume !== 0 ? c0.map((x, k) => x + M[k] / (4 * volume)) : c0, faceArea };
}

// ------------------------------------------------------------------------------------------------ sampling: polygon trims from the exact edges

/** Parameters along an edge so its chords stay within tol / 4 of it (at least 32 a turn; a line: its two ends). */
export function sampleParams(e, tol) {
  if (e.c.kind === 'line') return [e.t[0], e.t[1]];
  const span = e.t[1] - e.t[0], R = A.cscale(e.c), step = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tol / 4 / R)));
  let n = e.c.kind === 'bspline' ? Math.min(2048, Math.max(8, 4 * e.c.curve.cvs.length)) : Math.max(2, Math.ceil(span / (TAU / 32)), Math.min(2048, Math.ceil(span / Math.max(step, 1e-6))));
  if (e.c.kind === 'bspline' && e.c.curve.deg > 1) {
    // 0.12 phase 3: a smooth B-spline edge (a marched intersection curve has a thousand control points) is sampled by its shape, not
    // by its control points: steps doubled until every chord's middle is within tol / 4 of the curve
    for (n = 8; n < 2048; n *= 2) {
      let sag = 0;
      for (let i = 0; i < n && sag <= tol / 4; i++) { const a = e.t[0] + span * i / n, b = e.t[0] + span * (i + 1) / n; sag = Math.max(sag, V.dist(A.cpoint(e.c, (a + b) / 2), V.lerp(A.cpoint(e.c, a), A.cpoint(e.c, b), 0.5))); }
      if (sag <= tol / 4) break;
    }
  }
  const out = [];
  for (let i = 0; i <= n; i++) out.push(i === n ? e.t[1] : e.t[0] + span * i / n);
  return out;
}

const wrapPi = (x) => x - TAU * Math.round(x / TAU);
const shoelace = (L) => { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/** A loop as points: [{ p, e, t, n }], each co-edge's samples but its last (the next co-edge starts there); n = the parameter of
 *  the next point ALONG THIS EDGE (the step from a point to the one after it in the loop is the edge's piece t … n). */
function loopPoints(brep, loop, params) {
  const out = [];
  for (const ce of loop) {
    const e = ceEdge(ce), ts = ceFwd(ce) ? params[e] : params[e].slice().reverse();
    for (let i = 0; i + 1 < ts.length; i++) out.push({ p: A.cpoint(brep.edges[e].c, ts[i]), e, t: ts[i], n: ts[i + 1] });
  }
  return out;
}
/** θ along a loop, continuous (each step followed on the exact edge in 8 parts, so a step near a pole is not misread). A loop through
 *  a cone's apex (0.12 phase 2: a plane through the apex leaves two rulings that meet there) has no angle at the apex: the point takes
 *  the angle of the ruling that LEAVES it (th.tin has the angle it was reached with: the chart polygon gets both), and the loop is
 *  closed there without a turn (th.apex). */
function unwrap(brep, rec, pts) {
  const n = pts.length, cone = rec.kind === 'cone';
  let far = 0;
  if (cone) for (const q of pts) far = Math.max(far, V.dist(q.p, rec.o));
  const apex = cone ? (p) => V.dist(p, rec.o) <= 1e-9 * far : () => false;
  const thOf = (a) => A.chart(rec, apex(a.p) ? A.cpoint(brep.edges[a.e].c, (a.t + a.n) / 2) : a.p)[0];
  const th = [thOf(pts[0])], tin = new Map();
  let jump = -1;
  for (let i = 1; i <= n; i++) {
    const a = pts[i - 1], c = brep.edges[a.e].c;
    let cur = th[i - 1];
    if (c.kind === 'line') { const q = A.cpoint(c, a.n); if (!apex(q)) cur += wrapPi(A.chart(rec, q)[0] - cur); }
    else { let prev = A.chart(rec, a.p)[0]; for (let k = 1; k <= 8; k++) { const q = A.chart(rec, A.cpoint(c, a.t + (a.n - a.t) * k / 8))[0]; cur += wrapPi(q - prev); prev = q; } }
    if (i < n && apex(pts[i].p)) { tin.set(i, cur); cur += wrapPi(thOf(pts[i]) - cur); jump = i; }
    th.push(cur);
  }
  if (jump >= 0) { const W = Math.round((th[n] - th[0]) / TAU); if (W) for (let i = jump; i <= n; i++) th[i] -= W * TAU; }
  if (apex(pts[0].p)) tin.set(0, th[n]);
  if (tin.size) { th.apex = true; th.tin = tin; }
  return th;   // th[pts.length] − th[0] = 2π × the loop's winding
}

/** Lay a turned face (cylinder, cone, sphere) out: which loops go round the axis, where the seam goes. May add seam points to edges. */
function planRev(brep, f, rec, base, extra) {
  const loops = f.loops.map((loop) => { const pts = loopPoints(brep, loop, base), th = unwrap(brep, rec, pts); return { loop, pts, th, W: th.apex ? 0 : Math.round((th[pts.length] - th[0]) / TAU), w: pts.map((q) => A.chart(rec, q.p)[1]) }; });
  const outers = [], holes = [];
  let lower = null, upper = null;
  for (const L of loops) {
    if (L.W !== 0) {
      if (Math.abs(L.W) !== 1) A.refuse('face_shape');
      if (L.W * f.out > 0) { if (lower) A.refuse('face_shape'); lower = L; } else { if (upper) A.refuse('face_shape'); upper = L; }
    } else (shoelace(L.pts.map((_, i) => [L.th[i], L.w[i]])) * f.out > 0 ? outers : holes).push(L);
  }
  if (outers.length > 1 || (outers.length && (lower || upper))) A.refuse('face_shape');
  if (outers.length) return { kind: 'patch', outer: outers[0], holes };
  if (rec.kind === 'cylinder' && (!lower || !upper)) A.refuse('face_shape');
  if (rec.kind === 'torus' && !lower !== !upper) A.refuse('face_shape');
  if (rec.kind === 'cone' && !upper) A.refuse('face_shape');
  // the seam: an angle no hole reaches and no vertex of the loops that go round sits on
  const ban = [];
  for (const h of holes) { let lo = Infinity, hi = -Infinity; for (let i = 0; i < h.pts.length; i++) { lo = Math.min(lo, h.th[i]); hi = Math.max(hi, h.th[i]); } if (hi - lo > TAU - 0.05) A.refuse('seam'); ban.push([lo - 0.02, hi + 0.02]); }
  for (const L of [lower, upper]) if (L) for (const ce of L.loop) for (const v of brep.edges[ceEdge(ce)].v) { const t = A.chart(rec, brep.vertices[v])[0]; ban.push([t - 0.02, t + 0.02]); }
  const marks = ban.map(([lo, hi]) => { const a = lo - TAU * Math.floor(lo / TAU); return [a, a + (hi - lo)]; }).sort((p, q) => p[0] - q[0]);
  let seam = 0;
  if (marks.length) {
    let bestGap = -1, reach = marks[0][1];
    const all = [...marks, [marks[0][0] + TAU, marks[0][1] + TAU]];
    for (let i = 1; i < all.length; i++) { const gap = all[i][0] - reach; if (gap > bestGap) { bestGap = gap; seam = reach + gap / 2; } reach = Math.max(reach, all[i][1]); }
    if (bestGap < 1e-3) A.refuse('seam');
  }
  // the seam's point on each loop that goes round: found on the exact edge (bisection on its angle), added to the edge's samples
  for (const L of [lower, upper]) {
    if (!L) continue;
    let found = false;
    for (let i = 0; i < L.pts.length && !found; i++) {
      const a = L.pts[i], lo = Math.min(L.th[i], L.th[i + 1]), hi = Math.max(L.th[i], L.th[i + 1]), k = Math.ceil((lo - seam) / TAU), target = seam + k * TAU;
      if (target > hi || hi - lo < 1e-14) continue;
      const ed = brep.edges[a.e], tb = a.n;
      const g = (t) => wrapPi(A.chart(rec, A.cpoint(ed.c, t))[0] - seam);
      let t0 = a.t, t1 = tb, g0 = g(t0);
      if (g0 === 0) { found = true; break; }
      if (g0 * g(t1) > 0) continue;
      for (let it = 0; it < 80; it++) { const m = (t0 + t1) / 2, gm = g(m); if (gm === 0) { t0 = t1 = m; break; } if (gm * g0 > 0) { t0 = m; g0 = gm; } else t1 = m; }
      extra[a.e].push((t0 + t1) / 2);
      found = true;
    }
    if (!found) A.refuse('seam');
  }
  return { kind: 'band', lower, upper, holes, seam };
}

const wEnd = (rec) => (rec.kind === 'sphere' ? [-Math.PI / 2, Math.PI / 2] : rec.kind === 'cone' ? [0, Infinity] : rec.kind === 'torus' ? [(rec.pc || 0) - Math.PI, (rec.pc || 0) + Math.PI] : [-Infinity, Infinity]);

function buildRev(brep, f, rec, plan, params, tol, need) {
  const fresh = (L) => { const pts = loopPoints(brep, L.loop, params), th = unwrap(brep, rec, pts); return { pts, th, w: pts.map((q) => A.chart(rec, q.p)[1]) }; };
  const span = (xs) => { let lo = Infinity, hi = -Infinity; for (const x of xs) { lo = Math.min(lo, x); hi = Math.max(hi, x); } return [lo, hi]; };
  const [wLo, wHi] = wEnd(rec);
  let chartBox, outer = null;
  const hs = plan.holes.map(fresh);
  let polyOuter = null, mid;
  if (plan.kind === 'patch') {
    const o = fresh(plan.outer);
    polyOuter = [];
    o.pts.forEach((_, i) => { if (o.th.tin && o.th.tin.has(i)) polyOuter.push([o.th.tin.get(i), o.w[i]]); polyOuter.push([o.th[i], o.w[i]]); });
    const [ta, tb] = span(polyOuter.map((q) => q[0])), [wa, wb] = span(o.w);
    if (tb - ta > TAU - 0.2) A.refuse('seam');
    const mt = Math.min(0.05 * (tb - ta), (TAU - (tb - ta)) / 4), mw = 0.02 * (wb - wa);
    chartBox = [ta - mt, tb + mt, Math.max(wLo, wa - mw), Math.min(wHi, wb + mw)];
    mid = (ta + tb) / 2;
  } else {
    const seam = plan.seam, round = (L) => {
      // the loop from its seam point, running towards +θ, closed with a copy of the seam point one turn on
      const x = fresh(L), n = x.pts.length;
      let k = -1;
      for (let i = 0; i < n && k < 0; i++) if (Math.abs(wrapPi(x.th[i] - seam)) < 1e-9) k = i;
      if (k < 0) A.refuse('seam');
      const dir = x.th[n] > x.th[0] ? 1 : -1, out = [];
      for (let j = 0; j <= n; j++) { const i = ((k + dir * j) % n + n) % n; out.push([seam + (j === n ? TAU : ((x.th[i] - x.th[k]) % TAU + TAU) % TAU), x.w[i]]); }
      for (let j = 1; j < n; j++) if (out[j][0] < out[j - 1][0] - 1e-9) A.refuse('seam');   // a loop that turns back on itself in θ
      return out;
    };
    const lo = plan.lower ? round(plan.lower) : null, up = plan.upper ? round(plan.upper) : null;
    const flat = (P) => { const [a, b] = span(P.map((q) => q[1])); return b - a < 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)) ? a : null; };
    const allW = [...(lo || []), ...(up || [])].map((q) => q[1]), [wa, wb] = allW.length ? span(allW) : [0, 0], mw = 0.02 * Math.max(wb - wa, 1e-6);
    const w0 = lo ? (flat(lo) ?? Math.max(wLo, span(lo.map((q) => q[1]))[0] - mw)) : wLo, w1 = up ? (flat(up) ?? Math.min(wHi, span(up.map((q) => q[1]))[1] + mw)) : wHi;
    if (!Number.isFinite(w0) || !Number.isFinite(w1) || !(w1 > w0)) A.refuse('face_shape');
    chartBox = [seam, seam + TAU, w0, w1];
    polyOuter = [...(lo || [[seam, w0], [seam + TAU, w0]]), ...(up ? up.slice().reverse() : [[seam + TAU, w1], [seam, w1]])];
    mid = seam + Math.PI;
  }
  const { surface, map } = A.revPatch(rec, chartBox);
  const uv = (P) => P.map(([th, w]) => A.chartToUV(map, rec, th, w));
  // A polygon step is straight in (u, v): on the surface that is a line of the patch's own parameters, not the edge's curve (a
  // circle that leans across a sphere's parallels). Where its middle lies further than tol / 16 from the edge's own middle, the edge
  // gets one more sample there — on the EDGE, so the face on its other side gets it too — and the faces are laid out again.
  const fresher = [...(plan.kind === 'patch' ? [plan.outer] : [plan.lower, plan.upper].filter(Boolean)), ...plan.holes].map(fresh);
  for (const x of fresher) for (let i = 0; i < x.pts.length; i++) {
    const a = x.pts[i], ed = brep.edges[a.e], tb = a.n;
    if (ed.c.kind === 'line') continue;
    const dth = x.th[i + 1] - x.th[i], lo = chartBox[0], sweep = chartBox[1] - chartBox[0];
    let d = x.th[i] - lo; d -= TAU * Math.floor(d / TAU);
    if (d > sweep && d - TAU > -1e-9) d -= TAU;
    if (dth < 0 && d < 1e-9 && sweep > TAU - 1e-9) d = TAU;
    if (dth > 0 && d > sweep - 1e-9 && sweep > TAU - 1e-9) d = 0;
    if (d < -1e-9 || d > sweep + 1e-9 || d + dth < -1e-9 || d + dth > sweep + 1e-9) continue;
    const wb = x.w[(i + 1) % x.pts.length], p0 = A.chartToUV(map, rec, lo + d, x.w[i]), p1 = A.chartToUV(map, rec, lo + d + dth, wb);
    const [ma, mb] = A.uvToChart(map, rec, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), tm = (a.t + tb) / 2;
    if (A.segDist(ed.c, Math.min(a.t, tb), Math.max(a.t, tb), A.at(rec, ma, mb)) > tol / 16 && Math.abs(tb - a.t) > 1e-6) need(a.e, tm);
  }
  outer = uv(polyOuter);
  const holes = hs.map((h) => { const k = Math.round((mid - (h.th[0] + h.th[Math.floor(h.pts.length / 2)]) / 2) / TAU); return uv(h.pts.map((_, i) => [h.th[i] + k * TAU, h.w[i]])); });
  return { surface, outer, holes };
}

function buildPlane(brep, f, rec, params) {
  const loops = f.loops.map((loop) => loopPoints(brep, loop, params).map((q) => A.chart(rec, q.p)));
  if (!loops.length) A.refuse('face_shape');
  const areas = loops.map((L) => Math.abs(shoelace(L)));
  let o = 0;
  for (let i = 1; i < loops.length; i++) if (areas[i] > areas[o]) o = i;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of loops[o]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  if (!(x1 > x0 && y1 > y0)) A.refuse('face_shape');
  if (Math.abs(areas[o] - (x1 - x0) * (y1 - y0)) > 1e-12 * areas[o]) { const mx = 0.02 * (x1 - x0), my = 0.02 * (y1 - y0); x0 -= mx; x1 += mx; y0 -= my; y1 += my; }
  const { surface } = A.planePatch(rec, [x0, x1, y0, y1]);
  const uv = (L) => L.map((p) => [(p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)]);
  return { surface, outer: uv(loops[o]), holes: loops.filter((_, i) => i !== o).map(uv) };
}

/** Exact NURBS patches and polygon trims for every face, sampled from the shared edges. → { items: [{ surface, trim | null }], brep } */
export function toFaces(brep, { tol = 0.05, reuse = null } = {}) {
  const base = brep.edges.map((e) => sampleParams(e, tol)), extra = brep.edges.map(() => []);
  const surfaces = brep.surfaces.slice(), faces = brep.faces.map((f) => ({ ...f }));
  const plans = faces.map((f, i) => {
    let rec = surfaces[f.s];
    if (rec.kind === 'plane' || (reuse && reuse.has(i))) return null;   // reuse: a face whose edges did not change keeps its patch and trim
    if (rec.kind === 'sphere' && f.loops.length) {
      // the patch's poles away from the face's edges (a loop through a pole has no angle there)
      const pts = [];
      for (const loop of f.loops) for (const q of loopPoints(brep, loop, base)) pts.push(q.p);
      const pole = clearPole(rec, pts, rec.z);
      if (pole.clear < 0.05) A.refuse('pole');
      if (pole.z !== rec.z) { const x = V.perp(pole.z); rec = { ...rec, x, y: V.cross(pole.z, x), z: pole.z }; f.s = surfaces.length; surfaces.push(rec); }
    }
    if (rec.kind === 'torus' && f.loops.length) {
      // the chart's φ range is cut where no loop comes (a loop round the tube leaves no such place: refused)
      const pts = [];
      for (const loop of f.loops) for (const q of loopPoints(brep, loop, base)) pts.push(q.p);
      const cut = torusCut(rec, pts);
      if (cut.clear < 0.02) A.refuse('seam', { at: 'torus_tube' });
      rec = { ...rec, pc: cut.pc }; f.s = surfaces.length; surfaces.push(rec);
    }
    let plan = planRev(brep, f, rec, base, extra);
    if (rec.kind === 'torus' && plan.kind === 'band' && plan.lower && plan.upper) {
      // two circles round the axis bound two bands; the face is the one above its lower loop: when that band is the one the cut
      // fell in, the cut goes to the middle of the other band
      const mean = (L) => L.w.reduce((x, y) => x + y, 0) / L.w.length, wl = mean(plan.lower), wu = mean(plan.upper);
      if (wu < wl) { rec = { ...rec, pc: (Math.max(...plan.upper.w) + Math.min(...plan.lower.w)) / 2 - Math.PI }; surfaces[f.s] = rec; plan = planRev(brep, f, rec, base, extra); }
    }
    return plan;
  });
  const merged = () => base.map((ts, i) => {
    if (!extra[i].length) return ts;
    const all = [...ts, ...extra[i]].sort((a, b) => a - b), span = brep.edges[i].t[1] - brep.edges[i].t[0];
    return all.filter((t, k) => k === 0 || t - all[k - 1] > 1e-12 * span);
  });
  let params = merged(), turned = [];
  for (let round = 0; round < 8; round++) {
    let more = false;
    turned = faces.map((f, i) => (plans[i] ? buildRev(brep, f, surfaces[f.s], plans[i], params, tol, (e, t) => { extra[e].push(t); more = true; }) : null));
    if (!more) break;
    params = merged();
  }
  const items = faces.map((f, i) => {
    if (reuse && reuse.has(i)) return reuse.get(i);
    const rec = surfaces[f.s], b = rec.kind === 'plane' ? buildPlane(brep, f, rec, params) : turned[i];
    for (const L of [b.outer, ...b.holes]) if (L && L.length > T.MAX_LOOP_POINTS) A.refuse('detail');
    if (b.holes.length > T.MAX_LOOPS) A.refuse('detail');
    let trim;
    try { trim = T.cleanTrim({ outer: b.outer, holes: b.holes }, b.surface); } catch { A.refuse('face_shape'); }
    if (trim && trim.outer && T.wholePatch(b.surface, trim.outer)) trim = trim.holes.length ? { outer: null, holes: trim.holes } : null;
    return { surface: b.surface, trim };
  });
  // only the records the faces use
  const used = [...new Set(faces.map((f) => f.s))], at = new Map(used.map((s, k) => [s, k]));
  return { items, brep: { ...brep, surfaces: used.map((s) => surfaces[s]), faces: faces.map((f) => ({ ...f, s: at.get(f.s) })) } };
}

/** The (u, v) of the point t of a co-edge's edge on a face's surface (the exact map; a seam point takes the side nearer `near`). */
export function pcurve(brep, surface, ce, t) {
  const g = A.recognise(surface);
  if (!g.map) return null;
  const [a, b] = A.chart(g.rec, A.cpoint(brep.edges[ceEdge(ce)].c, t));
  return A.chartToUV(g.map, g.rec, a, b);
}

// ------------------------------------------------------------------------------------------------ the primitives' topology

const recOf = (s) => { const g = A.recognise(s); if (!g.rec || !g.map) return null; return g.rec; };

/** Flat faces given as corner rings (a box): shared corner points become vertices, shared sides edges. */
export function boxBrep(surfs, quads, centre) {
  const vertices = [], vk = new Map(), edges = [], ek = new Map(), faces = [], surfaces = [];
  const vid = (p) => { const k = p.join(','); let i = vk.get(k); if (i === undefined) { i = vertices.length; vertices.push(p.slice()); vk.set(k, i); } return i; };
  for (let i = 0; i < surfs.length; i++) {
    const rec = recOf(surfs[i]);
    if (!rec) return null;
    const q = quads[i], mid = q.reduce((s, p) => V.add(s, V.mul(p, 1 / q.length)), [0, 0, 0]), out = V.dot(rec.n, V.sub(mid, centre)) > 0 ? 1 : -1;
    const ring = V.dot(V.cross(V.sub(q[1], q[0]), V.sub(q[2], q[0])), rec.n) * out > 0 ? q : q.slice().reverse();
    const loop = ring.map((p, k) => {
      const a = vid(p), b = vid(ring[(k + 1) % ring.length]), key = Math.min(a, b) + ':' + Math.max(a, b);
      let e = ek.get(key);
      if (e === undefined) { e = edges.length; ek.set(key, e); edges.push({ c: A.line(vertices[a], V.sub(vertices[b], vertices[a])), t: [0, V.dist(vertices[a], vertices[b])], v: [a, b] }); }
      return edges[e].v[0] === a ? e + 1 : -(e + 1);
    });
    surfaces.push(rec); faces.push({ s: i, out, loops: [loop] });
  }
  return { v: 1, surfaces, vertices, edges, faces };
}

/** side, bottom cap, top cap (solid.cylinder's faces): two whole circles, one vertex each. */
export function cylinderBrep(surfs, base, n, r, h) {
  const recs = surfs.map(recOf);
  if (recs.some((x) => !x) || recs[0].kind !== 'cylinder') return null;
  const cy = recs[0], top = V.add(base, V.mul(n, h));
  const edges = [base, top].map((c, i) => ({ c: A.circle(c, cy.x, cy.y, r), t: [0, TAU], v: [i, i] }));
  const vertices = edges.map((e) => A.cpoint(e.c, 0));
  // the circles run counter-clockwise about the record's axis z; the side is on a bottom circle's left when z points up the side
  const up = V.dot(cy.z, n) > 0;
  const faces = [
    { s: 0, out: 1, loops: up ? [[1], [-2]] : [[-1], [2]] },
    { s: 1, out: V.dot(recs[1].n, n) < 0 ? 1 : -1, loops: [up ? [-1] : [1]] },
    { s: 2, out: V.dot(recs[2].n, n) > 0 ? 1 : -1, loops: [up ? [2] : [-2]] },
  ];
  return { v: 1, surfaces: recs, vertices, edges, faces };
}

/** side, base cap, top cap (none when the cone ends in its apex) — solid.cone's faces. The circles run about the record's axis,
 *  which points from the apex to the wide end: the wide circle bounds the side from above (larger s), the narrow one from below. */
export function coneBrep(surfs, ends) {
  const recs = surfs.map(recOf);
  if (recs.some((x) => !x) || recs[0].kind !== 'cone') return null;
  const co = recs[0], edges = [], vertices = [], faces = [{ s: 0, out: 1, loops: [] }];
  ends.forEach((en, i) => {
    if (!(en.r > 0)) return;
    const e = edges.length, wide = en.r === Math.max(...ends.map((x) => x.r));
    edges.push({ c: A.circle(en.c, co.x, co.y, en.r), t: [0, TAU], v: [e, e] }); vertices.push(A.cpoint(edges[e].c, 0));
    faces[0].loops.push([wide ? -(e + 1) : e + 1]);
    const k = faces.length, rec = recs[k], outward = V.mul(co.z, wide ? 1 : -1);   // the cap's way out, along the axis
    faces.push({ s: k, out: V.dot(rec.n, outward) > 0 ? 1 : -1, loops: [[wide ? e + 1 : -(e + 1)]] });
  });
  return { v: 1, surfaces: recs, vertices, edges, faces };
}

export function torusBrep(surf) {
  const rec = recOf(surf);
  return rec && rec.kind === 'torus' ? { v: 1, surfaces: [rec], vertices: [], edges: [], faces: [{ s: 0, out: 1, loops: [] }] } : null;
}

export function sphereBrep(surf) {
  const rec = recOf(surf);
  return rec && rec.kind === 'sphere' ? { v: 1, surfaces: [rec], vertices: [], edges: [], faces: [{ s: 0, out: 1, loops: [] }] } : null;
}


// ------------------------------------------------------------------------------------------------ topology found from faces that close (0.12 phase 2)

/**
 * The exact curve of an edge between two analytic faces: the curve of the two surfaces' intersection that the edge's points lie on
 * (within tol), with the range the points span. → { c, t: [t0, t1], rev (the points run against the curve's parameter), off (the
 * largest distance of a point from it) } or null (no closed form for the pair, or no curve of it through the points).
 */
export function exactEdge(recA, recB, pts, eps, tol) {
  let ss;
  try { ss = A.intersectSS(recA, recB, eps); } catch (e) { if (e instanceof A.Refuse) return null; throw e; }
  let best = null;
  for (const c of ss.curves || []) {
    const ts = [];
    let off = 0;
    for (const p of pts) { const t = A.cparam(c, p), d = V.dist(A.cpoint(c, t), p); if (!(d <= tol)) { off = Infinity; break; } off = Math.max(off, d); ts.push(t); }
    if (off === Infinity || (best && best.off <= off)) continue;
    const per = A.period(c), n = ts.length - 1;
    if (per) for (let i = 1; i <= n; i++) ts[i] += per * Math.round((ts[i - 1] - ts[i]) / per);
    const closed = per && n > 1 && V.dist(pts[0], pts[n]) <= tol, inc = (closed ? ts[1] - ts[0] : ts[n] - ts[0]) > 0;
    let mono = true;
    for (let i = 1; i <= n - (closed ? 1 : 0) && mono; i++) if ((ts[i] - ts[i - 1]) * (inc ? 1 : -1) < -1e-9) mono = false;
    if (!mono || (!closed && !(Math.abs(ts[n] - ts[0]) > 0))) continue;
    best = { c, off, rev: !inc, t: closed ? (inc ? [ts[0], ts[0] + per] : [ts[0] - per, ts[0]]) : (inc ? [ts[0], ts[n]] : [ts[n], ts[0]]) };
  }
  return best;
}

/**
 * Topology from a closed shell found by sewing (step.shellOf: faces with loops of oriented edges, each edge a run of points shared by
 * its two faces, vertices). Each face's record is recognised from its surface, else it is { kind: 'nurbs' } (the face's own surface
 * is its geometry). An edge between two analytic faces gets its exact curve (exactEdge) and its vertices are put on the curves that
 * meet there; any other edge is a B-spline through its points, marked fitted (dev: its measured distance from both faces is the
 * sewing's, not better than the tolerance). A surface's own seam (an edge used both ways by one face) is no edge.
 * → { brep, fitted, exact } or null (the result fails brep.check).
 */
export function fromShell(sh, eps, tol) {
  const recs = sh.faces.map((f) => { const g = A.recognise(f.item.surface); return g.rec && g.map ? g.rec : { kind: 'nurbs' }; });
  const users = sh.edges.map(() => []);
  sh.faces.forEach((f, k) => f.loops.forEach((L) => L.forEach((oe) => users[oe.e].push(k))));
  const seam = users.map((u) => u.length === 2 && u[0] === u[1]);
  const pos = sh.verts.map((p) => p.slice());
  const raw = sh.edges.map((e, i) => {
    if (seam[i]) return null;
    const [fa, fb] = users[i], x = recs[fa].kind !== 'nurbs' && recs[fb].kind !== 'nurbs' ? exactEdge(recs[fa], recs[fb], e.pts, eps, tol) : null;
    if (x) return { c: x.c, t: x.t, v: x.rev ? [e.v1, e.v0] : [e.v0, e.v1], rev: x.rev };
    // a fitted edge: the B-spline of degree 1 through the sewn edge's own points (no two the same point)
    const P = e.pts.filter((p, k) => k === 0 || V.dist(p, e.pts[k - 1]) > 1e3 * eps);
    if (P.length < 2) return { bad: true };
    const cv = CU.polyline(P);
    return { c: A.bsplineCurve(cv, 0), t: CU.domain(cv).slice(), v: [e.v0, e.v1], rev: false, fitted: true };
  });
  if (raw.some((e) => e && e.bad)) return null;
  // a vertex where only exact edges meet is put on all of them (projected on each in turn until it rests: their common point)
  pos.forEach((p0, v) => {
    const at = raw.filter((e) => e && (e.v[0] === v || e.v[1] === v));
    if (!at.length || at.some((e) => e.fitted)) return;
    let p = p0;
    for (let it = 0; it < 60; it++) { const q = [0, 0, 0]; for (const e of at) { const x = A.cpoint(e.c, A.cparam(e.c, p)); for (let k = 0; k < 3; k++) q[k] += x[k] / at.length; } const moved = V.dist(p, q); p = q; if (moved <= eps * 1e-3) break; }
    pos[v] = p;
  });
  for (const e of raw) {
    if (!e || e.fitted) continue;
    const per = A.period(e.c), near = (p, t) => { let x = A.cparam(e.c, p); if (per) x += per * Math.round((t - x) / per); return x; };
    if (e.v[0] === e.v[1] && per) { const t0 = near(pos[e.v[0]], e.t[0]); e.t = [t0, t0 + per]; } else e.t = [near(pos[e.v[0]], e.t[0]), near(pos[e.v[1]], e.t[1])];
    if (!(e.t[1] > e.t[0])) return null;
  }
  const emap = new Map(), vmap = new Map(), edges = [], vertices = [];
  const vnew = (v) => { let i = vmap.get(v); if (i === undefined) { i = vertices.length; vertices.push(pos[v]); vmap.set(v, i); } return i; };
  raw.forEach((e, i) => { if (!e) return; emap.set(i, edges.length); edges.push({ c: e.c, t: e.t, v: [vnew(e.v[0]), vnew(e.v[1])] }); });
  const faces = sh.faces.map((f, k) => {
    const loops = f.loops.flatMap((L) => splitLoops(L.filter((oe) => !seam[oe.e]).map((oe) => (emap.get(oe.e) + 1) * (oe.fwd !== raw[oe.e].rev ? 1 : -1)), edges));
    let out = f.sense ? 1 : -1;
    if (recs[k].kind !== 'nurbs') {
      // which way the record's own normal points, against the patch's (the same all over the patch): at the middle of the patch
      const s = f.item.surface, [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), u = ua + (ub - ua) * 0.37, v = va + (vb - va) * 0.41;
      if (V.dot(S.normal(s, u, v), A.normalAt(recs[k], S.point(s, u, v))) < 0) out = -out;
    }
    return { s: k, out, loops };
  });
  const brep = { v: 1, surfaces: recs, vertices, edges, faces };
  if (!check(brep).ok) return null;
  const fitted = edges.filter((e) => e.c.kind === 'bspline').length;
  return { brep, fitted, exact: edges.length - fitted };
}
/** Co-edges left after a surface's own seam is taken out of a bound, cut into the closed loops they form (each runs on until it is
 *  back at the vertex it started from): a cylinder's wall, bounded in a file by circle – seam – circle – seam, has two loops. */
export function splitLoops(ces, edges) {
  const out = [];
  let cur = [], start = -1;
  for (const ce of ces) {
    const e = edges[ceEdge(ce)], a = ceFwd(ce) ? e.v[0] : e.v[1], b = ceFwd(ce) ? e.v[1] : e.v[0];
    if (!cur.length) start = a;
    cur.push(ce);
    if (b === start) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}
/** null when every face and edge is analytic (the exact Boolean and the exact measures apply), else why not. */
export const notAnalytic = (brep) => (brep.surfaces.some((r) => r.kind === 'nurbs') ? 'surface_other' : brep.edges.some((e) => e.c.kind === 'bspline') ? 'edge_fitted' : null);

// ------------------------------------------------------------------------------------------------ untrusted input

/** A fingerprint of a face's surface and polygon trim (32-bit FNV-1a over the numbers' bytes). */
const sigCache = new WeakMap();   // surface object → { trim object, sig }: patch sets are never changed in place (every operation returns new objects)
export function sigOf(item) {
  const c = sigCache.get(item.surface);
  if (c && c.trim === (item.trim || null)) return c.sig;
  const sig = sigNow(item);
  sigCache.set(item.surface, { trim: item.trim || null, sig });
  return sig;
}
function sigNow(item) {
  let h = 0x811c9dc5;
  const buf = new Float64Array(1), bytes = new Uint8Array(buf.buffer);
  // (−0 is written to a file as 0: both count as 0 here, or a face holding one would stop matching its own fingerprint once saved)
  const num = (x) => { buf[0] = x === 0 ? 0 : x; for (let i = 0; i < 8; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); } };
  const s = item.surface;
  num(s.degU); num(s.degV); s.knotsU.forEach(num); s.knotsV.forEach(num);
  for (const row of s.cvs) for (const p of row) { num(p[0]); num(p[1]); num(p[2]); }
  if (s.w) for (const row of s.w) row.forEach(num);
  if (item.trim) { num(item.trim.outer ? item.trim.outer.length : -1); for (const L of [item.trim.outer || [], ...item.trim.holes]) { num(L.length); for (const p of L) { num(p[0]); num(p[1]); } } }
  return h >>> 0;
}
export const withSig = (brep, items) => ({ ...brep, sig: items.map(sigOf) });

const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const vec3 = (p) => (Array.isArray(p) && p.length === 3 && p.every(fin) ? [p[0], p[1], p[2]] : null);
const unit = (p) => { const q = vec3(p); return q && Math.abs(V.len(q) - 1) < 1e-9 ? V.norm(q) : null; };
function cleanRec(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.kind === 'nurbs') return { kind: 'nurbs' };   // a face on a free-form surface: the item's own surface is its geometry
  const o = vec3(r.o), x = unit(r.x), y = unit(r.y);
  if (!o || !x || !y || Math.abs(V.dot(x, y)) > 1e-9) return null;
  const z = V.cross(x, y);
  if (r.kind === 'plane') return { kind: 'plane', o, x, y, n: z };
  if (r.kind === 'cylinder' || r.kind === 'sphere') return fin(r.r) && r.r > 0 ? { kind: r.kind, o, x, y, z, r: r.r } : null;
  if (r.kind === 'cone') return fin(r.a) && r.a > 1e-6 && r.a < Math.PI / 2 - 1e-6 ? { kind: 'cone', o, x, y, z, a: r.a } : null;
  if (r.kind === 'torus') return fin(r.R) && fin(r.r) && r.r > 0 && r.R > r.r ? { kind: 'torus', o, x, y, z, R: r.R, r: r.r, ...(fin(r.pc) ? { pc: r.pc } : {}) } : null;
  return null;
}
function cleanCurve(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.kind === 'line') { const p = vec3(c.p), d = unit(c.d); return p && d ? { kind: 'line', p, d } : null; }
  if (c.kind === 'ssi') {
    // the formula's two surfaces and which rulings / root; the record is rebuilt (its scale is ours, not the file's)
    const a = cleanRec(c.a), b = cleanRec(c.b);
    if (!a || !b || !['cylinder', 'cone'].includes(a.kind) || !['plane', 'cylinder', 'cone', 'sphere'].includes(b.kind) || (c.sg !== 1 && c.sg !== -1)) return null;
    if (c.mode === 'full') return A.ssiCurve({ a, b, sg: c.sg, mode: 'full' });
    if (c.mode === 'loop') return fin(c.m) && fin(c.d) && c.d > 0 && c.d <= Math.PI ? A.ssiCurve({ a, b, sg: 1, mode: 'loop', m: c.m, d: c.d }) : null;
    if (c.mode === 'open') return b.kind === 'plane' && a.kind === 'cone' && fin(c.lo) && fin(c.hi) && c.hi > c.lo && c.hi - c.lo <= TAU * (1 + 1e-12) ? A.ssiCurve({ a, b, sg: 1, mode: 'open', lo: c.lo, hi: c.hi }) : null;
    return null;
  }
  // fitted: false (0.12 phase 3) = a patch's own iso-curve, in closed form: cleanBrep then holds it to the exact edges' line, not the fitted ones'
  if (c.kind === 'bspline') { const cv = CU.cleanCurve(c.curve, { maxCvs: 4096 }), r = A.bsplineCurve(cv, fin(c.dev) && c.dev >= 0 ? c.dev : 0); if (c.fitted === false) { r.fitted = false; r.dev = 0; } return r; }
  if (c.kind !== 'circle' && c.kind !== 'ellipse') return null;
  const cc = vec3(c.c), x = unit(c.x), y = unit(c.y);
  if (!cc || !x || !y || Math.abs(V.dot(x, y)) > 1e-9 || !fin(c.a) || !fin(c.b) || !(c.a > 0) || !(c.b > 0) || (c.kind === 'circle' && c.a !== c.b)) return null;
  return { kind: c.kind, c: cc, x, y, a: c.a, b: c.b };
}

/**
 * Untrusted topology for the faces `items` (the solid's surface items, in order): shapes and caps first, then that it is the
 * topology OF THESE FACES — the fingerprints match, every record is the item's own surface (recognised again from its NURBS), every
 * edge lies on both of its faces' surfaces and ends at its vertices, every edge is used once each way and the loops close.
 * Anything else → null (the solid stays, without exact topology: Booleans on it take the mesh path).
 */
export function cleanBrep(x, items) {
  try {
    if (!x || typeof x !== 'object' || x.v !== 1) return null;
    if (!Array.isArray(x.surfaces) || !Array.isArray(x.vertices) || !Array.isArray(x.edges) || !Array.isArray(x.faces) || !Array.isArray(x.sig)) return null;
    if (x.faces.length !== items.length || x.sig.length !== items.length || x.surfaces.length > items.length || x.vertices.length > MAX_VERTICES || x.edges.length > MAX_EDGES) return null;
    const surfaces = x.surfaces.map(cleanRec), vertices = x.vertices.map(vec3);
    if (surfaces.some((r) => !r) || vertices.some((p) => !p)) return null;
    const edges = x.edges.map((e) => {
      const c = e && cleanCurve(e.c);
      if (!c || !Array.isArray(e.t) || e.t.length !== 2 || !fin(e.t[0]) || !fin(e.t[1]) || !(e.t[1] > e.t[0]) || !Array.isArray(e.v) || e.v.length !== 2) return null;
      if (!e.v.every((v) => Number.isInteger(v) && v >= 0 && v < vertices.length)) return null;
      if (A.period(c) && e.t[1] - e.t[0] > TAU * (1 + 1e-12)) return null;
      if (c.kind === 'ssi' && c.mode === 'open' && !(e.t[0] > c.lo && e.t[1] < c.hi)) return null;
      if (c.kind === 'bspline') { const [da, db] = CU.domain(c.curve); if (e.t[0] < da - 1e-12 || e.t[1] > db + 1e-12) return null; }
      return { c, t: [e.t[0], e.t[1]], v: [e.v[0], e.v[1]] };
    });
    if (edges.some((e) => !e)) return null;
    let coedges = 0;
    const faces = x.faces.map((f) => {
      if (!f || typeof f !== 'object' || !Number.isInteger(f.s) || f.s < 0 || f.s >= surfaces.length || (f.out !== 1 && f.out !== -1) || !Array.isArray(f.loops) || f.loops.length > MAX_FACE_LOOPS) return null;
      const loops = f.loops.map((L) => {
        if (!Array.isArray(L) || !L.length) return null;
        coedges += L.length;
        if (coedges > 2 * edges.length) return null;
        return L.every((ce) => Number.isInteger(ce) && ce !== 0 && Math.abs(ce) <= edges.length) ? L.slice() : null;
      });
      return loops.some((L) => !L) ? null : { s: f.s, out: f.out, loops };
    });
    if (faces.some((f) => !f)) return null;
    const brep = { v: 1, surfaces, vertices, edges, faces, sig: x.sig.map((n) => (Number.isInteger(n) ? n : -1)), ...(fin(x.tol) && x.tol > 0 ? { tol: x.tol } : {}) };
    if (!check(brep).ok) return null;
    const size = Math.max(bboxOf(brep).size, ...items.map((it) => S.size(it.surface))), tol = VALID_REL * size;
    // a fitted edge runs through sewn points: it is on its faces within the sewing's tolerance, not within rounding
    const loose = Math.max(tol, 1e-4 * size, 4 * (brep.tol || 0.05)), tolOf = (e) => (e.c.kind === 'bspline' && e.c.fitted !== false ? loose : tol), mixed = brep.edges.some((e) => e.c.kind === 'bspline' && e.c.fitted !== false) || (!!notAnalytic(brep) && !brep.edges.some((e) => e.c.kind === 'bspline'));
    for (let i = 0; i < items.length; i++) {
      if (brep.sig[i] !== sigOf(items[i])) return null;
      const g = A.recognise(items[i].surface), rec = surfaces[faces[i].s], free = rec.kind === 'nurbs';
      if (free ? !!(g.rec && g.map) : (!g.rec || !g.map || !A.sameSurface(g.rec, rec, tol))) return null;
      for (const L of faces[i].loops) for (const ce of L) {
        const e = edges[ceEdge(ce)];
        for (const fr of [0, 0.37, 1]) { const p = A.cpoint(e.c, e.t[0] + (e.t[1] - e.t[0]) * fr); if ((free ? S.closestPoint(items[i].surface, p).d : A.sdist(rec, p)) > (free && e.c.fitted !== false ? loose : tolOf(e))) return null; }
      }
    }
    for (const e of edges) { const lim = mixed ? loose : tol; if (V.dist(A.cpoint(e.c, e.t[0]), vertices[e.v[0]]) > lim || V.dist(A.cpoint(e.c, e.t[1]), vertices[e.v[1]]) > lim) return null; }
    return brep;
  } catch { return null; }
}
