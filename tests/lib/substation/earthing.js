/* SPDX-License-Identifier: Apache-2.0 */
/**
 * earthing.js — an earthing grid's resistance, ground potential rise, mesh and step voltage against the tolerable values, by the method of
 * IEEE Std 80 (0.12 EC.13). DOM-free, 64-bit numbers, SI units (m, ohm m, A, V, s). A calculation aid, not an approval.
 *
 * Every equation below is the form printed in the public sources named W80 in standards.js (the standard itself was NOT read); the numbers
 * of the worked examples that test it are in bin/test-substation.mjs. Equation numbers of the standard are not claimed.
 *
 *   Cs     = 1 - 0.09 (1 - rho/rhoS) / (2 hS + 0.09)                       surface layer derating factor
 *   Estep  = (1000 + 6 Cs rhoS) k / sqrt(ts)         Etouch = (1000 + 1.5 Cs rhoS) k / sqrt(ts)       k = 0.116 (50 kg body) or 0.157 (70 kg)
 *   Rg     = rho [ 1/LT + 1/sqrt(20 A) (1 + 1/(1 + h sqrt(20/A))) ]        Sverak, LT = total buried length of conductor and rods
 *   GPR    = IG Rg
 *   n = na nb nc nd;  na = 2 LC / LP;  nb = sqrt(LP / (4 sqrt A));  nc = (Lx Ly / A)^(0.7 A / (Lx Ly));  nd = Dm / sqrt(Lx^2 + Ly^2)
 *   Kii    = 1 / (2n)^(2/n)  (1 with rods at the perimeter or corners)     Kh = sqrt(1 + h / h0), h0 = 1 m
 *   Km     = 1/(2 pi) [ ln( D^2/(16 h d) + (D + 2h)^2/(8 D d) - h/(4 d) ) + (Kii/Kh) ln( 8 / (pi (2n - 1)) ) ]
 *   Ki     = 0.644 + 0.148 n
 *   Em     = rho IG Km Ki / LM,   LM = LC + LR (no rods)  or  LC + [1.55 + 1.22 Lr / sqrt(Lx^2 + Ly^2)] LR (rods)
 *   Ks     = 1/pi [ 1/(2h) + 1/(D + h) + (1/D)(1 - 0.5^(n-2)) ]            Es = rho Ks Ki IG / LS,  LS = 0.75 LC + 0.85 LR
 */
import { EARTHING } from './standards.js';

const fin = (v) => Number.isFinite(v);
export function surfaceLayerFactor(rho, rhoS, hS) { return rhoS === rho ? 1 : 1 - 0.09 * (1 - rho / rhoS) / (2 * hS + 0.09); }
export function tolerable({ rho, rhoS, hS, ts, weight = 70 }) {
  const k = EARTHING.k[weight];
  // i18n-ignore: a developer assertion, no person sees it
  if (!k) throw new Error('weight must be 50 or 70 kg');
  const hasLayer = fin(rhoS) && rhoS > 0 && fin(hS) && hS > 0;
  const Cs = hasLayer ? surfaceLayerFactor(rho, rhoS, hS) : 1, rs = hasLayer ? rhoS : rho;
  return { Cs, Estep: (1000 + 6 * Cs * rs) * k / Math.sqrt(ts), Etouch: (1000 + 1.5 * Cs * rs) * k / Math.sqrt(ts), k, layer: hasLayer };
}
/** Sverak's grid resistance (ohm). LT total buried length (m), A area (m2), h burial depth (m). */
export function sverakResistance({ rho, LT, A, h }) { return rho * (1 / LT + 1 / Math.sqrt(20 * A) * (1 + 1 / (1 + h * Math.sqrt(20 / A)))); }
/** The grid current IG from the earth fault current 3I0 (A): IG = Sf Df 3I0. Sf = split factor, Df = decrement factor (inputs: not typed from a table). */
export const gridCurrent = ({ I0x3, Sf = 1, Df = 1 }) => Sf * Df * I0x3;

/** A rectangular grid lx x ly with conductors every D (m) both ways: the lengths. nx, ny = conductors along x and along y (each includes both edges). */
export function rectGrid({ Lx, Ly, D, nx, ny }) {
  const cx = nx ?? Math.round(Ly / D) + 1, cy = ny ?? Math.round(Lx / D) + 1;   // cx conductors run along x (spaced across y)
  return { nx: cx, ny: cy, LC: cx * Lx + cy * Ly, LP: 2 * (Lx + Ly), A: Lx * Ly };
}

export function validate(g) {
  const bad = [];
  for (const [k, lo] of [['rho', 0], ['Lx', 0], ['Ly', 0], ['D', 0], ['h', 0], ['d', 0], ['IG', 0], ['ts', 0]]) if (!(fin(g[k]) && g[k] > lo)) bad.push(k);
  if (fin(g.h) && g.h < 0) bad.push('h');
  if (g.D > Math.min(g.Lx, g.Ly)) bad.push('D');
  return bad;
}

/** The whole check. g = { rho, rhoS?, hS?, ts, weight, Lx, Ly, D, h, d, IG, LC?, LP?, nRods?, rodLength?, rodsAtPerimeter?, Dm? } → numbers and verdicts. */
export function analyze(g) {
  const bad = validate(g);
  if (bad.length) return { ok: false, bad };
  const grid = rectGrid({ Lx: g.Lx, Ly: g.Ly, D: g.D });
  const LC = g.LC ?? grid.LC, LP = g.LP ?? grid.LP, A = g.A ?? grid.A, Lx = g.Lx, Ly = g.Ly, h = g.h, D = g.D, d = g.d;
  const nRods = g.nRods || 0, Lr = g.rodLength || 0, LR = nRods * Lr, rods = LR > 0;
  const Dm = g.Dm ?? Math.hypot(Lx, Ly);
  const tol = tolerable({ rho: g.rho, rhoS: g.rhoS, hS: g.hS, ts: g.ts, weight: g.weight || 70 });
  const LT = LC + LR;
  const Rg = sverakResistance({ rho: g.rho, LT, A, h });
  const GPR = g.IG * Rg;
  const na = 2 * LC / LP, nb = Math.sqrt(LP / (4 * Math.sqrt(A))), nc = Math.pow(Lx * Ly / A, 0.7 * A / (Lx * Ly)), nd = Dm / Math.hypot(Lx, Ly);
  const n = na * nb * nc * nd;
  const Kii = rods && g.rodsAtPerimeter !== false ? 1 : 1 / Math.pow(2 * n, 2 / n);
  const Kh = Math.sqrt(1 + h / 1);
  const Km = (Math.log(D * D / (16 * h * d) + (D + 2 * h) * (D + 2 * h) / (8 * D * d) - h / (4 * d)) + (Kii / Kh) * Math.log(8 / (Math.PI * (2 * n - 1)))) / (2 * Math.PI);
  const Ki = 0.644 + 0.148 * n;
  const LM = rods ? LC + (1.55 + 1.22 * Lr / Math.hypot(Lx, Ly)) * LR : LC + LR;
  const Em = g.rho * g.IG * Km * Ki / LM;
  const Ks = (1 / Math.PI) * (1 / (2 * h) + 1 / (D + h) + (1 / D) * (1 - Math.pow(0.5, n - 2)));
  const LS = 0.75 * LC + 0.85 * LR;
  const Es = g.rho * Ks * Ki * g.IG / LS;
  const checks = {
    gpr: { value: GPR, limit: tol.Etouch, pass: GPR <= tol.Etouch },
    touch: { value: Em, limit: tol.Etouch, pass: Em <= tol.Etouch },
    step: { value: Es, limit: tol.Estep, pass: Es <= tol.Estep },
  };
  const notes = [];
  if (checks.gpr.pass) notes.push('gprBelowTouch');
  if (n < 2) notes.push('fewConductors');
  if (D / h < 2 || D / h > 200) notes.push('spacingRange');
  return { ok: true, Cs: tol.Cs, Estep: tol.Estep, Etouch: tol.Etouch, k: tol.k, layer: tol.layer, LC, LP, LR, LT, A, Rg, GPR, na, nb, nc, nd, n, Kii, Kh, Km, Ki, Ks, LM, LS, Em, Es, checks, passes: checks.touch.pass && checks.step.pass, notes };
}

/** How much more conductor the touch limit asks for: tries spacings D, D/1.25, ... until the mesh voltage is under Etouch. → { D, result } | null */
export function suggestSpacing(g, { min = 1, tries = 24 } = {}) {
  let D = g.D;
  for (let i = 0; i < tries && D >= min; i++, D /= 1.25) { const r = analyze({ ...g, D }); if (r.ok && r.passes) return { D, result: r }; }
  return null;
}
