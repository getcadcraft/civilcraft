/* SPDX-License-Identifier: Apache-2.0 */
/**
 * layers.js: foam and membrane as layers of the shell section, and soil as springs under the footing (0.12.1 DOME.33, row DOME.15 lane shell). Host-free, 64-bit.
 *
 * LAYERS. The concrete's mid-surface carries the mesh. Outside the concrete (the form's side) lie the foam (thickness `foam`), then the membrane (`membrane`). Each layer is a
 * plane-stress layer of the same Poisson ratio as the concrete, with the modulus the person types (or the starting figure below), so per unit width
 *      membrane stiffness   C  = C_concrete + sum_l E_l t_l / (1 - nu^2)                           (the layers act in parallel: the textbook plate of layers, Jones, Mechanics of Composite Materials ch. 4)
 *      bending stiffness    D  = D_concrete + sum_l E_l (t_l^3 / 12 + t_l e_l^2) / (1 - nu^2)       (parallel-axis term, e_l = the layer's centre from the mid-surface)
 * The coupling between membrane force and curvature that an off-centre layer carries (B = sum E_l t_l e_l / (1 - nu^2)) is DROPPED: the element has none; with foam of 5 MPa against
 * concrete of 30,000 MPa it is about a thousandth of the concrete's own terms. Weight: foam (density kg/m3 x thickness) and membrane (kg/m2) are added to the dead load.
 * Cracking runs (cracked.js) rebuild their facets from the concrete alone and so leave the layers out; they say so.
 *
 * STARTING FIGURES (the person types over each; every one is OURS or read off a maker's sheet, none is "from a standard"):
 *   foam modulus      5 MPa      ours (a rigid closed-cell foam is of that order; a maker's sheet gives compressive strength, not a modulus)
 *   foam density      32 kg/m3   Owens Corning ULTRA-PURE Closed Cell Spray Foam product data sheet, "Nominal 2.0 PCF" (tools/dome/reference/sheet-figures.json)
 *   membrane modulus  500 MPa    ours, read off the Mehler VALMEX FR 1000 sheet: 6000 N / 50 mm = 120 N/mm at 24 % elongation, a secant at break (the soft end), times 1 mm thickness
 *   membrane weight   1.05 kg/m2 Mehler VALMEX FR 1000 MEHATOP N, Type III, "total weight 1050 g/m2" (the same file)
 *   soil modulus of subgrade reaction  0.02 N/mm3 (20 MN/m3)  ours; the person types the site's figure
 * SOIL. Under the footing the ground is a bed of vertical springs (the Winkler model; Hetenyi, Beams on Elastic Foundation, 1946): each base node gets k = k_s x footing width x the node's
 * tributary length of the base curve, and the base is no longer held down at that node. A base held fixed stays held (a fixed base has no vertical movement to give the springs). Lateral
 * soil on buried parts (a stem wall below grade) is the GROUND LEVEL below (second pass 2026-11-29).
 *
 * GROUND LEVEL (DOME.33, second pass). The person types a ground level: the height of the soil's surface above the floor (z = 0), mm. Empty or 0 = nothing is buried (the default, as before).
 * A facet whose centre lies below it is buried: the shell there carries (1) lateral springs, the soil's horizontal modulus of subgrade reaction k_h (N/mm3, the person's; starting figure 0.01,
 * ours, not from a standard) times the node's buried tributary area, acting along the shell's own normal (two-way, linear: the soil would not pull, so where the shell moves away from the
 * soil the springs hold it, which a gap there would not: said in the report), and (2) the at-rest earth pressure of the soil on its outside: vertical stress sigma_v = gamma (ground - z)
 * (gamma, kN/m3, the person's; starting figure 18, ours), horizontal sigma_h = K0 sigma_v (K0 the person's; starting figure 0.5, ours: for a sand 1 - sin(phi) is the usual rule of thumb, Jaky 1944,
 * which is a textbook figure and not a code value), the normal stress on a facet of outward normal n  sigma_n = sigma_h (n_x^2 + n_y^2) + sigma_v n_z^2, pressing inward; no friction along the
 * shell (stated). It is a permanent load: it joins every combination at factor 1, and being a pressure it FOLLOWS the shell in buckling (the following pressure of follow.js).
 */
import { material } from './element.js';

export const LAYER_START = {
  foamE: 5, foamRho: 32, membraneE: 500, membraneWeight: 1.05, soilK: 0.02,
  // i18n-ignore: citation, as written: the source and material names behind the starting values
  from: { foamE: 'ours', foamRho: 'Owens Corning ULTRA-PURE closed cell spray foam sheet, nominal 2.0 PCF', membraneE: 'ours, from the Mehler VALMEX FR 1000 sheet (6000 N / 50 mm at 24 %)', membraneWeight: 'Mehler VALMEX FR 1000 MEHATOP N Type III sheet, 1050 g/m2', soilK: 'ours' },
};

/** Clean the person's layer figures: { on, foamE, foamRho, membraneE, membraneWeight, soilK, from: { ... 'yours' | 'start' } } or null when nothing is switched on. */
export function cleanLayers(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const num = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? d : Number(v));
  const out = { foam: !!raw.foam, membrane: !!raw.membrane, from: {} };
  for (const k of ['foamE', 'foamRho', 'membraneE', 'membraneWeight']) { const v = num(raw[k], null); out[k] = v === null ? LAYER_START[k] : v; out.from[k] = v === null ? 'start' : 'yours'; }
  return out.foam || out.membrane ? out : null;
}
export const cleanSoil = (v) => (Number(v) > 0 ? Number(v) : 0);

/** The per-facet section matrices with the layers: a function (e) -> { C, D, Cm, Dm } (element.js material() plus the layers), or null with nothing switched on. */
export function layerMatFn(mesh, d, opt) {
  const L = opt && opt.layers; if (!L || (!L.foam && !L.membrane)) return null;
  const E = opt.E || d.modulus, nu = d.poisson, tf = L.foam ? d.foam : 0, tm = L.membrane ? d.membrane : 0, k = 1 - nu * nu;
  if (!(tf > 0) && !(tm > 0)) return null;
  return (e) => {
    const t = mesh.th[e], m = material(E, nu, t);
    const add = (El, tl, ec) => {
      if (!(tl > 0)) return;
      const c = (El * tl) / k, dd = (El * (tl ** 3 / 12 + tl * ec * ec)) / k;
      m.C[0] += c; m.C[4] += c; m.C[1] += c * nu; m.C[3] += c * nu; m.C[8] += (c * (1 - nu)) / 2;
      m.D[0] += dd; m.D[4] += dd; m.D[1] += dd * nu; m.D[3] += dd * nu; m.D[8] += (dd * (1 - nu)) / 2;
    };
    add(L.foamE, tf, t / 2 + tf / 2);
    add(L.membraneE, tm, t / 2 + tf + tm / 2);
    m.Cm = m.C[0]; m.Dm = m.D[0];
    return m;
  };
}

/** The extra dead load (N/mm2 of mid-surface) of the layers: foam density x thickness + membrane weight. g in N per kg (9.80665). */
export function layerLoad(d, L) {
  if (!L) return 0;
  const g = 9.80665;
  return (L.foam ? L.foamRho * g * d.foam * 1e-9 : 0) + (L.membrane ? L.membraneWeight * g * 1e-6 : 0);
}

/** The soil springs for the base nodes: [{ node, k }] (k in N/mm, vertical) from the tributary lengths of the base boundary. baseSet = Set of base nodes, bedges = [{a, b}], X positions. */
export function soilSprings(mesh, d, ks) {
  const out = [], trib = new Map(), baseSet = new Set(mesh.base), X = mesh.X;
  for (let i = 0; i < mesh.bedges.length; i++) {
    const be = mesh.bedges[i]; if (!baseSet.has(be.a) || !baseSet.has(be.b)) continue;
    const L = Math.hypot(X[3 * be.a] - X[3 * be.b], X[3 * be.a + 1] - X[3 * be.b + 1]);
    trib.set(be.a, (trib.get(be.a) || 0) + L / 2); trib.set(be.b, (trib.get(be.b) || 0) + L / 2);
  }
  for (const [n, L] of trib) out.push({ node: n, k: ks * d.footingWidth * L });
  return out;
}

/** The starting figures of the ground (each OURS, "not from a standard"; the person types over each). */
export const GROUND_START = { kh: 0.01, K0: 0.5, gamma: 18, from: { kh: 'ours', K0: 'ours (a sand: 1 - sin phi, Jaky 1944, a rule of thumb, not a code value)', gamma: 'ours' } };
/** Clean the person's ground: { ground (mm), kh, K0, gamma, from: { kh, K0, gamma: 'yours' | 'start' } } or null when no ground level is typed. */
export function cleanGround(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const g = Number(raw.ground); if (!(g > 0)) return null;
  const num = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v)), out = { ground: g, from: {} };
  for (const [k, key, dflt] of [['kh', 'soilKh', GROUND_START.kh], ['K0', 'earthK0', GROUND_START.K0], ['gamma', 'soilGamma', GROUND_START.gamma]]) { const v = num(raw[key]); out[k] = v === null ? dflt : v; out.from[k] = v === null ? 'start' : 'yours'; }
  return out;
}
/** Per facet geometry the ground needs: area, outward normal, centre height. */
function tri(mesh, e) {
  const X = mesh.X, T = mesh.T, a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
  const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, A2 = Math.hypot(nx, ny, nz) || 1;
  return { a, b, c, A: A2 / 2, n: [nx / A2, ny / A2, nz / A2], z: (X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2]) / 3 };
}
/** The at-rest pressure (N/mm2, pressing in) on a facet of centre height z and outward normal n; 0 above the ground. G = cleanGround(). */
export function earthStress(G, z, n) {
  if (!G || !(z < G.ground)) return 0;
  const sv = G.gamma * 1e-6 * (G.ground - z), sh = G.K0 * sv;
  return sh * (n[0] * n[0] + n[1] * n[1]) + sv * n[2] * n[2];
}
/** The soil's lateral springs on the buried nodes: [{ node, dir (unit, the shell's outward normal there), k (N/mm) }] = k_h x the node's buried tributary area. */
export function groundSprings(mesh, G) {
  if (!G || !(G.kh > 0)) return [];
  const area = new Map(), nrm = new Map();
  for (let e = 0; e < mesh.M; e++) {
    const f = tri(mesh, e); if (!(f.z < G.ground)) continue;
    for (const n of [f.a, f.b, f.c]) { area.set(n, (area.get(n) || 0) + f.A / 3); const v = nrm.get(n) || [0, 0, 0]; for (let i = 0; i < 3; i++) v[i] += f.n[i] * f.A; nrm.set(n, v); }
  }
  const out = [];
  for (const [n, A] of area) { const v = nrm.get(n), l = Math.hypot(v[0], v[1], v[2]) || 1; out.push({ node: n, dir: [v[0] / l, v[1] / l, v[2] / l], k: G.kh * A }); }
  return out;
}
/** The earth pressure as nodal forces and the pressure per facet: { F (6 N), q (M, N/mm2 along the OUTWARD normal, so inward is negative), buried (facets), area (mm2 buried) }. */
export function earthLoad(mesh, G) {
  const F = new Float64Array(6 * mesh.N), q = new Float64Array(mesh.M); let buried = 0, area = 0;
  if (!G) return { F, q, buried, area };
  for (let e = 0; e < mesh.M; e++) {
    const f = tri(mesh, e), s = earthStress(G, f.z, f.n); if (!(s > 0)) continue;
    buried++; area += f.A; q[e] = -s;
    for (const n of [f.a, f.b, f.c]) for (let i = 0; i < 3; i++) F[6 * n + i] += (-s * f.A * f.n[i]) / 3;
  }
  return { F, q, buried, area };
}

/**
 * What the foam and membrane add to a facet's section matrices: a function (e) -> { dC (9), dD (9) } (the layered section of layerMatFn minus the concrete's own), or null with no layer on.
 * The cracking run (cracked.js) adds it to the matrices of a CRACKED facet: concrete cracks, the layers do not (they are in parallel with it, as in layerMatFn).
 */
export function layerIncrements(mesh, d, opt) {
  const fn = layerMatFn(mesh, d, opt); if (!fn) return null;
  const E = opt.E || d.modulus, nu = d.poisson, cache = new Map();
  return (e) => {
    let r = cache.get(e); if (r) return r;
    const m = fn(e), b = material(E, nu, mesh.th[e]);
    r = { dC: Array.from(m.C, (v, i) => v - b.C[i]), dD: Array.from(m.D, (v, i) => v - b.D[i]) };
    cache.set(e, r); return r;
  };
}
