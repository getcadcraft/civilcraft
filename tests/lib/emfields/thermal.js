/* SPDX-License-Identifier: Apache-2.0 */
/**
 * thermal.js — cooling of an electronics enclosure or a board as a thermal network with natural and forced convection (0.12 EC.9).
 *
 * A network of temperature nodes joined by conductances (W/K), with heat put in at nodes and some nodes held at a known temperature; the
 * steady state is a linear solve. Convection and radiation conductances depend on the temperatures, so the network is solved again until
 * they stop changing. Lumped: each node is one temperature (a wall, the air inside, a board); no flow field is computed.
 *
 * Sources:
 *  [I]  F. P. Incropera, D. P. DeWitt, T. L. Bergman, A. S. Lavine, "Fundamentals of Heat and Mass Transfer", 6th ed.: ch. 7 (flow over a
 *       flat plate), ch. 9 (free convection: vertical plate, horizontal plates), ch. 12-13 (radiation exchange with large surroundings).
 *  [CC] S. W. Churchill, H. H. S. Chu, "Correlating equations for laminar and turbulent free convection from a vertical plate",
 *       Int. J. Heat Mass Transfer 18 (1975) 1323-1329.
 *  [W]  F. M. White, "Viscous Fluid Flow": Sutherland's law for the viscosity and conductivity of air.
 * A calculation aid, not an approval.
 */
import { msg } from './msgs.js';
export const SIGMA_SB = 5.670374419e-8;   // W/(m²·K⁴), Stefan-Boltzmann constant (CODATA 2018)
const G = 9.80665, R_AIR = 287.05, CP_AIR = 1006;

/** Dry air at absolute temperature T (K) and pressure p (Pa): ideal gas density, Sutherland viscosity and conductivity [W], cp taken constant. */
export function air(T, p = 101325) {
  const rho = p / (R_AIR * T), mu = 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4), k = 0.0241 * Math.pow(T / 273.15, 1.5) * (273.15 + 194) / (T + 194);
  return { rho, mu, k, cp: CP_AIR, nu: mu / rho, alpha: k / (rho * CP_AIR), Pr: mu * CP_AIR / k, beta: 1 / T };
}

/** Rayleigh number g·β·ΔT·L³/(ν·α) with properties at the film temperature [I ch. 9]. */
export function rayleigh(Ts, Tinf, L, p = 101325) { const a = air((Ts + Tinf) / 2, p); return { Ra: G * a.beta * Math.abs(Ts - Tinf) * L ** 3 / (a.nu * a.alpha), air: a }; }

/** Churchill-Chu, vertical plate, all Rayleigh numbers [CC; I ch. 9]: Nu = (0.825 + 0.387·Ra^(1/6) / (1 + (0.492/Pr)^(9/16))^(8/27))². */
export const nuVertical = (Ra, Pr) => (0.825 + 0.387 * Math.pow(Ra, 1 / 6) / Math.pow(1 + Math.pow(0.492 / Pr, 9 / 16), 8 / 27)) ** 2;
/** Horizontal plate, hot side up (or cold side down) [I ch. 9, after McAdams; L = area/perimeter]: 0.54·Ra^(1/4) up to Ra = 1e7, then 0.15·Ra^(1/3). */
export const nuHotUp = (Ra) => (Ra <= 1e7 ? 0.54 * Math.pow(Ra, 0.25) : 0.15 * Math.pow(Ra, 1 / 3));
/** Horizontal plate, hot side down (or cold side up) [I ch. 9, after McAdams]: 0.27·Ra^(1/4). */
export const nuHotDown = (Ra) => 0.27 * Math.pow(Ra, 0.25);
/** Forced flow along a flat plate, average over length L [I ch. 7]: laminar 0.664·Re^(1/2)·Pr^(1/3); past Re = 5e5 the mixed form (0.037·Re^(4/5) − 871)·Pr^(1/3). */
export const nuForced = (Re, Pr) => (Re <= 5e5 ? 0.664 * Math.sqrt(Re) * Math.cbrt(Pr) : (0.037 * Math.pow(Re, 0.8) - 871) * Math.cbrt(Pr));

/** Natural convection coefficient (W/m²K) of a surface at Ts (K) in air at Tinf (K). kind: 'vertical' (L = height), 'up' or 'down' as seen from a HOT surface (L = area/perimeter). */
export function hNatural(kind, Ts, Tinf, L, p = 101325) {
  if (Math.abs(Ts - Tinf) < 1e-6) return 0;
  const { Ra, air: a } = rayleigh(Ts, Tinf, L, p), hot = Ts > Tinf, k = kind === 'vertical' ? 'vertical' : ((kind === 'up') === hot ? 'up' : 'down');
  const Nu = k === 'vertical' ? nuVertical(Ra, a.Pr) : k === 'up' ? nuHotUp(Ra) : nuHotDown(Ra);
  return Nu * a.k / L;
}
/** Forced convection coefficient (W/m²K) for air at speed v (m/s) along a plate of length L (m). */
export function hForced(v, L, Ts, Tinf, p = 101325) { const a = air((Ts + Tinf) / 2, p), Re = v * L / a.nu; return nuForced(Re, a.Pr) * a.k / L; }
/** Radiation to large surroundings as a coefficient [I ch. 1 and 13]: h_r = ε·σ·(Ts² + Tsur²)·(Ts + Tsur). */
export const hRadiation = (eps, Ts, Tsur) => eps * SIGMA_SB * (Ts * Ts + Tsur * Tsur) * (Ts + Tsur);

/**
 * Steady state of a network. nodes: [{ id, fixed?: T, q?: W }], links: [{ a, b, g: W/K }]. → { T: { id: temperature }, flows: [{ a, b, w }] }
 * Energy balance at each free node: Σ g·(T_i − T_j) = q_i (Kirchhoff's current law for heat; I ch. 3, thermal circuits).
 */
export function solveNetwork(nodes, links) {
  const free = nodes.filter((n) => n.fixed === undefined), ix = new Map(free.map((n, i) => [n.id, i])), fix = new Map(nodes.filter((n) => n.fixed !== undefined).map((n) => [n.id, n.fixed]));
  const n = free.length, A = Array.from({ length: n }, () => new Float64Array(n)), b = Float64Array.from(free, (x) => x.q || 0);
  for (const l of links) {
    if (!(l.g > 0)) continue;
    const i = ix.get(l.a), j = ix.get(l.b);
    if (i !== undefined) { A[i][i] += l.g; if (j !== undefined) A[i][j] -= l.g; else b[i] += l.g * fix.get(l.b); }
    if (j !== undefined) { A[j][j] += l.g; if (i !== undefined) A[j][i] -= l.g; else b[j] += l.g * fix.get(l.a); }
  }
  for (let k = 0; k < n; k++) {   // Gauss with partial pivoting
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (!(Math.abs(A[p][k]) > 1e-300)) throw new Error(msg('fields.error.unconnected'));
    [A[k], A[p]] = [A[p], A[k]]; [b[k], b[p]] = [b[p], b[k]];
    for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; if (!f) continue; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  const T = {}; for (const [id, v] of fix) T[id] = v; free.forEach((nd, i) => { T[nd.id] = x[i]; });
  return { T, flows: links.map((l) => ({ a: l.a, b: l.b, w: l.g * (T[l.a] - T[l.b]) })) };
}

/**
 * A closed box of electronics in still air, optionally with a fan pushing ambient air through it.
 * in (SI; temperatures in °C): w, h, d (m), power (W), ambient, emissivity (outside), wallK (W/mK), wallT (m), bottom ('free' | 'covered'),
 *     flow (m³/s of ambient air through the box; 0 = sealed), pressure (Pa).
 * Nodes: air inside → wall (natural convection inside) → ambient (natural convection and radiation outside, each face by its own
 * correlation); with a fan, air inside → ambient carries ṁ·cp·(T_in − T_amb), the well-mixed outlet (the energy balance of a ventilated
 * volume [I ch. 1]: q = ṁ·cp·ΔT).
 */
export function enclosure(i) {
  const K = 273.15, Ta = i.ambient + K, p = i.pressure || 101325, faces = [
    { id: 'sides', area: 2 * (i.w + i.d) * i.h, kind: 'vertical', L: i.h },
    { id: 'top', area: i.w * i.d, kind: 'up', L: i.w * i.d / (2 * (i.w + i.d)) },
    ...(i.bottom === 'covered' ? [] : [{ id: 'bottom', area: i.w * i.d, kind: 'down', L: i.w * i.d / (2 * (i.w + i.d)) }]),
  ], area = faces.reduce((s, f) => s + f.area, 0), mdot = (i.flow || 0) * air(Ta, p).rho, eps = i.emissivity ?? 0.85;
  let Tw = Ta + 10, Ti = Ta + 20, res = null, iter = 0, gOut = 0, gIn = 0, gRad = 0, gConv = 0;
  for (; iter < 200; iter++) {
    gConv = 0; gRad = 0; gIn = 0;
    for (const f of faces) {
      gConv += hNatural(f.kind, Tw, Ta, f.L, p) * f.area; gRad += hRadiation(eps, Tw, Ta) * f.area;
      // inside, the air is the hot side: the top face is a cold plate facing down, which behaves like a hot plate facing up
      gIn += hNatural(f.kind === 'vertical' ? 'vertical' : f.kind === 'up' ? 'down' : 'up', Tw, Ti, f.L, p) * f.area;
    }
    gOut = gConv + gRad;
    const gWall = i.wallK > 0 && i.wallT > 0 ? i.wallK * area / i.wallT : Infinity, gInWall = Number.isFinite(gWall) ? 1 / (1 / Math.max(gIn, 1e-9) + 1 / gWall) : Math.max(gIn, 1e-9);
    res = solveNetwork([{ id: 'air', q: i.power }, { id: 'wall' }, { id: 'ambient', fixed: Ta }], [{ a: 'air', b: 'wall', g: gInWall }, { a: 'wall', b: 'ambient', g: gOut }, { a: 'air', b: 'ambient', g: mdot * CP_AIR }]);
    const nw = res.T.wall, ni = res.T.air, change = Math.abs(nw - Tw) + Math.abs(ni - Ti);
    Tw += 0.5 * (nw - Tw); Ti += 0.5 * (ni - Ti);
    if (change < 1e-7) break;
  }
  const qFan = mdot * CP_AIR * (Ti - Ta), qWall = gOut * (Tw - Ta);
  return { airC: Ti - K, wallC: Tw - K, riseAir: Ti - Ta, riseWall: Tw - Ta, area, gIn, gConv, gRad, gFan: mdot * CP_AIR, qFan, qWall, qConv: gConv * (Tw - Ta), qRad: gRad * (Tw - Ta), balance: (qFan + qWall) / (i.power || 1), hOut: gOut / area, iterations: iter + 1, mdot };
}

/**
 * A circuit board with parts, cooled on both faces by natural convection (vertical or horizontal) or by air blown along it, plus radiation.
 * in: w (length along the flow or the height when vertical), h (m), orientation ('vertical' | 'horizontal'), speed (m/s; 0 = natural),
 *     ambient (°C), emissivity, extra (W spread in the board itself),
 *     parts: [{ name, power (W), jc (K/W junction to case), cb (K/W case to board), ca (K/W case to air direct, 0 = none) }].
 * The board is one temperature (spreading in the copper is not modelled): it is right for a board whose copper spreads the heat well and
 * optimistic for a hot part on a poorly spreading board.
 */
export function board(i) {
  const K = 273.15, Ta = i.ambient + K, area = i.w * i.h, eps = i.emissivity ?? 0.9, parts = i.parts || [];
  let Tb = Ta + 15, res = null, g = 0, hc = 0, hr = 0, iter = 0;
  for (; iter < 200; iter++) {
    if (i.speed > 0) hc = 2 * hForced(i.speed, i.w, Tb, Ta);
    else if (i.orientation === 'horizontal') hc = hNatural('up', Tb, Ta, area / (2 * (i.w + i.h))) + hNatural('down', Tb, Ta, area / (2 * (i.w + i.h)));
    else hc = 2 * hNatural('vertical', Tb, Ta, i.w);
    hr = 2 * hRadiation(eps, Tb, Ta); g = (hc + hr) * area;
    const nodes = [{ id: 'ambient', fixed: Ta }, { id: 'board', q: i.extra || 0 }], links = [{ a: 'board', b: 'ambient', g }];
    parts.forEach((pt, k) => {
      nodes.push({ id: 'j' + k, q: pt.power }, { id: 'c' + k });
      links.push({ a: 'j' + k, b: 'c' + k, g: 1 / Math.max(pt.jc, 1e-9) }, { a: 'c' + k, b: 'board', g: 1 / Math.max(pt.cb, 1e-9) });
      if (pt.ca > 0) links.push({ a: 'c' + k, b: 'ambient', g: 1 / pt.ca });
    });
    res = solveNetwork(nodes, links);
    const nb = res.T.board, change = Math.abs(nb - Tb); Tb += 0.5 * (nb - Tb);
    if (change < 1e-7) break;
  }
  const total = (i.extra || 0) + parts.reduce((s, pt) => s + pt.power, 0);
  return { boardC: Tb - K, rise: Tb - Ta, hConv: hc / 2, hRad: hr / 2, g, total, parts: parts.map((pt, k) => ({ name: pt.name, power: pt.power, junctionC: res.T['j' + k] - K, caseC: res.T['c' + k] - K })), iterations: iter + 1 };
}

/** One lump warming up: T(t) = T∞ + (q/G)·(1 − e^(−t·G/C)) with C = m·cp (J/K) and G (W/K) [I ch. 5, the lumped capacitance method]. */
export const lumpedRise = (q, g, c, t) => q / g * (1 - Math.exp(-t * g / c));
