/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frame-joint-en.js — EN 1993-1-8 joint resistances: bolts, plates at the joint, welds and column bases, and a check of a DetailCraft connection
 * from typed or solved forces (0.13 FX.745, lane plant-joints, spec docs/0.13-fx/PLANT-SPEC.md 2.4). DOM-free; units are mm, N, MPa and N·mm.
 * Imports frame-design.js (steel grades), frame-design-en.js (the editable National Annex partial factors) and frame-weld.js (the fillet weld
 * capacity: its simplified method §4.5.3.3 is NOT written again here, `filletCapacity` calls it).
 *
 * To be checked by an engineer. Every function names the clause it follows AS THE JRC REPORT REPRINTS IT, with the JRC printed page:
 *   JRC = Eurocodes: Background & Applications, Design of Steel Buildings with Worked Examples, JRC report EUR 27346 EN (2015), chapter 2
 *   (F. Wald, "Bolts, welds, column base"). Printed page numbers (the PDF page is the printed one + 16). The EN 1993-1-8 text itself is not held
 *   (refs/eurocode3/SOURCES.md), so a clause the JRC does not reprint is marked `unverified` and shown so.
 * Where the report's own arithmetic is rounded or inconsistent that is recorded in bin/test-frame-joint-jrc.mjs next to the number.
 *
 * Not built (every result says so in `notes`): preloaded and slip-resistant bolts (§3.9), long joints (§3.8), packing, countersunk and oversized or
 * slotted holes, prying in bolted tension joints, the component method for moment joints (JRC chapter 3: a moment end plate is "not checked"),
 * splices and mitres, the directional weld method (§4.5.3.2), the column web and flange at a beam joint, the base plate stiffness.
 *
 *   cleanJointNA(x)                         → the steel National Annex (frame-design-en.js) plus gammaC (1.5) and betaJ (2/3)
 *   boltClass(name)                         → { name, fub, fyb, alphaV } (JRC Table 2.1 and 2.4)         boltStressArea(d)  As, mm²
 *   boltShear / boltBearing / boltTension / boltPunching / boltCombined             (JRC Table 2.4)
 *   netSection / blockTearing / plateShear / plateBending                            (JRC pp. 95, 107-108)
 *   filletCapacity / finPlateWeld                                                    (JRC pp. 103-107)
 *   concreteClass / baseKj / baseFjd / stripWidth / hShapeAeff / tStubLeff1 / tStubTension / baseMoment / anchorShear            (JRC 2.3)
 *   checkConnection(desc, forces, na) → { ok, checked, rows, governing, notes, VRd? }   desc.type: sheartab | endplate | baseplate | gusset
 */
import { GRADES, gradeProps } from './frame-design.js';
import { cleanSteelNA } from './frame-design-en.js';
import { segmentChecks, BETA_W } from './frame-weld.js';

export const EDITION = 'EN 1993-1-8:2005+AC:2009 as reprinted in JRC EUR 27346 EN (2015), chapter 2';
export const SOURCE = 'JRC EUR 27346 EN (2015), F. Wald, chapter 2 Bolts, welds, column base';
const SQRT3 = Math.sqrt(3);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const kN = (n) => n / 1000;

export function cleanJointNA(x) {
  const na = cleanSteelNA(x);
  return { ...na, gammaC: na.gammaC, betaJ: na.betaJ };
}

// ------------------------------------------------------------------------------------------------------------- bolts

/** JRC Table 2.1 (EN 1993-1-8 Table 3.1), p. 85: [class, fyb, fub]. The class name gives them: fub = 100 × first, fyb = fub × second / 10. */
export const BOLT_TABLE = Object.freeze({ '4.6': [240, 400], '4.8': [320, 400], '5.6': [300, 500], '5.8': [400, 500], '6.8': [480, 600], '8.8': [640, 800], '10.9': [900, 1000] });
export const BOLT_CLASSES = Object.freeze(Object.keys(BOLT_TABLE));
/** αv of JRC Table 2.4 p. 90: 0.6 for 4.6, 5.6 and 8.8; 0.5 for 4.8, 5.8, 6.8 and 10.9 (shear plane through the thread). */
export function boltClass(name) {
  const k = String(name || '').trim();
  const row = BOLT_TABLE[k];
  if (!row) return null;
  const m = /^(\d)\.(\d)$/.exec(k);
  if (m && Math.abs(Number(m[1]) * 100 - row[1]) > 1e-9) return null;      // name and table must agree
  return { name: k, fyb: row[0], fub: row[1], alphaV: ['4.6', '5.6', '8.8'].includes(k) ? 0.6 : 0.5 };
}

/** ISO 261 coarse pitch by nominal diameter (the same table lib/shapes/parts.js holds for ISO 4014): M12 1.75, M16 2, M20 2.5, M22 2.5, M24 3, M27 3, M30 3.5, M36 4. */
const PITCH = Object.freeze({ 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 22: 2.5, 24: 3, 27: 3, 30: 3.5, 33: 3.5, 36: 4 });
/** Tensile stress area As = π/4 ((d2 + d3)/2)², d2 = d − 0.649519 P, d3 = d − 1.226869 P (the ISO 898-1 form; secondary source: pinned by the JRC's 157, 245, 303 mm²). */
export function boltStressArea(d) {
  const P = PITCH[d];
  if (!P) return null;
  const d2 = d - 0.649519 * P, d3 = d - 1.226869 * P;
  return Math.round(Math.PI / 4 * ((d2 + d3) / 2) ** 2);      // tabulated to whole mm² (157, 245, 303, 353 …), as every bolt table lists it
}

/** Fv,Rd = αv A fub / γM2 per shear plane (JRC Table 2.4, p. 90). `A` defaults to As (thread in the shear plane); `alphaV` overrides the table. */
export function boltShear({ cls, A, planes = 1, alphaV = null, unthreaded = false }, na) {
  const c = typeof cls === 'string' ? boltClass(cls) : cls;
  const av = alphaV ?? (unthreaded ? 0.6 : c.alphaV);
  return { FvRd: planes * av * A * c.fub / na.gammaM2, alphaV: av, clause: 'EN 1993-1-8 Table 3.4, JRC Table 2.4', page: 90 };
}
/**
 * Fb,Rd = k1 αb fu d t / γM2 (JRC Table 2.4, p. 90), fu the plate's. αb = smallest of fub/fu, 1 and e1/3d0 (end bolt) or p1/3d0 − 1/4 (inner bolt);
 * k1 = smallest of 2.8 e2/d0 − 1.7 (edge bolt; 1.4 p2/d0 − 1.7 inner) and 2.5. `conservative` takes the smaller of the end and the inner αb for the
 * whole group, as the JRC does for a vertical bolt line (pp. 105-106); `e2` null or `p2` given means an inner bolt too (the smaller k1 is used).
 */
export function boltBearing({ d, d0, t, fu, fub, e1 = null, p1 = null, e2 = null, p2 = null, conservative = true, position = 'end' }, na) {
  const terms = [fub / fu, 1];
  if (conservative) { if (e1 != null) terms.push(e1 / (3 * d0)); if (p1 != null) terms.push(p1 / (3 * d0) - 0.25); }
  else if (position === 'end') { if (e1 != null) terms.push(e1 / (3 * d0)); }
  else if (p1 != null) terms.push(p1 / (3 * d0) - 0.25);
  const alphaB = Math.floor(Math.min(...terms) * 1000 + 1e-9) / 1000;       // to three decimals, down: the JRC works with αb to three decimals; rounding down is the safe side
  const k1s = [2.5];
  if (e2 != null) k1s.push(2.8 * e2 / d0 - 1.7);
  if (p2 != null) k1s.push(1.4 * p2 / d0 - 1.7);
  const k1 = Math.min(...k1s);
  return { FbRd: Math.max(0, k1 * alphaB * fu * d * t / na.gammaM2), k1, alphaB, clause: 'EN 1993-1-8 Table 3.4, JRC Table 2.4', page: 90 };
}
/** Ft,Rd = k2 As fub / γM2, k2 0.9 (0.63 countersunk) (JRC Table 2.4, p. 90). */
export function boltTension({ cls, As, k2 = 0.9 }, na) {
  const c = typeof cls === 'string' ? boltClass(cls) : cls;
  return { FtRd: k2 * As * c.fub / na.gammaM2, clause: 'EN 1993-1-8 Table 3.4, JRC Table 2.4', page: 90 };
}
/** Bp,Rd = 0.6 π dm tp fu / γM2 (JRC Table 2.4, p. 90). */
export function boltPunching({ dm, tp, fu }, na) { return { BpRd: 0.6 * Math.PI * dm * tp * fu / na.gammaM2, clause: 'EN 1993-1-8 Table 3.4, JRC Table 2.4', page: 90 }; }
/** Fv,Ed/Fv,Rd + Ft,Ed/(1.4 Ft,Rd) ≤ 1 (JRC Table 2.4, p. 90). */
export function boltCombined({ FvEd, FvRd, FtEd, FtRd }) { return { ratio: FvEd / FvRd + FtEd / (1.4 * FtRd), clause: 'EN 1993-1-8 Table 3.4, JRC Table 2.4', page: 90 }; }

// ------------------------------------------------------------------------------------------------------------- members at the joint

/** Nu,Rd = 0.9 Anet fu / γM2 (JRC p. 95, EN 1993-1-1 (6.7)). */
export function netSection({ Anet, fu }, na) { return { NuRd: 0.9 * Anet * fu / na.gammaM2, clause: 'EN 1993-1-1 (6.7), JRC p. 95', page: 95 }; }
/**
 * Block tearing. Veff,2,Rd = 0.5 fu Ant / γM2 + fy Anv / (√3 γM0): eccentric loading, as the JRC prints it for a fin plate and a beam web (pp. 107-108).
 * Veff,1,Rd = fu Ant / γM2 + fy Anv / (√3 γM0) (symmetric bolt group, concentric loading) is NOT printed in the JRC pages read: `unverified`.
 */
export function blockTearing({ Ant, Anv, fu, fy }, na) {
  const shear = fy * Anv / (SQRT3 * na.gammaM0);
  return { Veff2Rd: 0.5 * fu * Ant / na.gammaM2 + shear, Veff1Rd: fu * Ant / na.gammaM2 + shear, unverifiedVeff1: true, clause: 'EN 1993-1-8 §3.10.2 (Veff,2), JRC pp. 107-108', page: 107 };
}
/** Vpl,Rd = Av fy / (√3 γM0) (JRC pp. 104 and 108). */
export function plateShear({ Av, fy }, na) { return { VplRd: Av * fy / (SQRT3 * na.gammaM0), clause: 'EN 1993-1-1 (6.18), JRC pp. 104, 108', page: 108 }; }
/** Mel,Rd = Wel fy / γM0 for a plate t × h: Wel = t h² / 6 (JRC p. 108). */
export function plateBending({ t, h, fy }, na) { return { MelRd: t * h * h / 6 * fy / na.gammaM0, clause: 'EN 1993-1-1 (6.13), JRC p. 108', page: 108 }; }

// ------------------------------------------------------------------------------------------------------------- welds

/**
 * Capacity of a fillet weld of throat a (mm) and length L (mm): Fw,Rd = a L fu / (√3 βw γM2) (JRC pp. 103-105). The per-length capacity is
 * frame-weld.js's `segmentChecks` (simplified method §4.5.3.3), called with a unit force along the weld, so the formula is not written twice.
 * `grade` names the steel (EN 10025: S235 … S450), `betaW` overrides Table 4.1, `fu` overrides the grade's.
 */
export function filletCapacity({ a, L, grade = 'S235', fu = null, betaW = null, tmax = 0 }, na) {
  const g = gradeProps('en', grade, tmax) || gradeProps('en', 'S235', tmax);
  const mat = { fu: fu ?? g.fu, fy: g.fy, betaW: betaW ?? BETA_W[grade] ?? 1 };
  const seg = { kind: 'fillet', size: a * Math.SQRT2, y1: 0, z1: 0, y2: L, z2: 0 };
  const chk = segmentChecks(seg, { qx: 0, qy: 1, qz: 0 }, { code: 'en', fexx: 0, betaW: betaW ?? null, na: { steel: na } }, mat).find((c) => c.id === 'fillet-weld');
  const perMm = chk.capacity / chk.demand;                                  // demand is the unit force 1 N/mm
  return { perMm, FwRd: perMm * L, fvwd: perMm / a, betaW: mat.betaW, fu: mat.fu, clause: 'EN 1993-1-8 §4.5.3.3 (4.3), (4.4), JRC pp. 103-105', page: 103 };
}
/** Throat a needed for a force F on a length L: l = F √3 βw γM2 / (a fu), JRC p. 103. */
export function weldLengthNeeded({ F, a, fu, betaW }, na) { return F * SQRT3 * betaW * na.gammaM2 / (a * fu); }

/**
 * The fin plate's two welds (length L, throat a each) under V and the moment M = V e (JRC pp. 106-107): σw = M / (2 a L² / 6) is resolved into
 * σ⊥ = τ⊥ = σw/√2, τ∥ = V / (2 a L); needs √(σ⊥² + 3 (τ⊥² + τ∥²)) ≤ fu / (βw γM2) and σ⊥ ≤ the normal limit. The JRC prints fu/γM2 for the
 * σ⊥ limit; the EN text (not held) is understood to carry a further 0.9, so 0.9 fu/γM2 is used, `unverified`, the safe side.
 */
export function finPlateWeld({ a, L, VEd, MEd, grade = 'S235', fu = null, betaW = null }, na) {
  const g = gradeProps('en', grade) || gradeProps('en', 'S235');
  const f = fu ?? g.fu, bw = betaW ?? BETA_W[grade] ?? 1;
  const sigW = MEd / (2 * a * L * L / 6), sigP = sigW / Math.SQRT2, tauP = sigP, tauL = VEd / (2 * a * L);
  const eq = Math.sqrt(sigP ** 2 + 3 * (tauP ** 2 + tauL ** 2));
  return { sigW, sigPerp: sigP, tauPerp: tauP, tauPar: tauL, vonMises: eq, limitEq: f / (bw * na.gammaM2), limitPerp: 0.9 * f / na.gammaM2, limitPerpJrc: f / na.gammaM2,
    unverifiedLimitPerp: true, clause: 'EN 1993-1-8 §4.5.3.2 (4.1), JRC pp. 106-107', page: 107 };
}

// ------------------------------------------------------------------------------------------------------------- column bases (JRC 2.3)

/** EN 1992 Table 3.1 names C12/15 … C50/60 (fck/fck,cube): fck by class. The class name gives it: the number before the slash. */
export function concreteClass(name) {
  const m = /^C(\d{2})\/(\d{2})$/.exec(String(name || '').trim());
  if (!m) return null;
  const fck = Number(m[1]), cube = Number(m[2]);
  if (![12, 16, 20, 25, 30, 35, 40, 45, 50].includes(fck) || cube <= fck) return null;
  return { name: m[0], fck, fcu: cube };
}
/** kj = √(a1 b1 / (a b)), a1 = min(a + 2 ar, 3 a, a + h), b1 likewise (JRC p. 126). */
export function baseKj({ a, b, ar, br, h }) {
  const a1 = Math.min(a + 2 * ar, 3 * a, a + h), b1 = Math.min(b + 2 * br, 3 * b, b + h);
  return { kj: Math.sqrt(a1 * b1 / (a * b)), a1, b1, clause: 'EN 1993-1-8 §6.2.5, JRC p. 126', page: 126 };
}
/** fjd = βj kj fck / γc (JRC pp. 126, 129: 0.67·fck/γc·kj in 2.3.6 and 2/3 in 2.3.7). */
export function baseFjd({ fck, kj, betaJ }, na) { return { fjd: (betaJ ?? na.betaJ) * kj * fck / na.gammaC, clause: 'EN 1993-1-8 §6.2.5 (6.6), JRC pp. 126, 129', page: 126 }; }
/** c = t √(fy / (3 fjd γM0)) (JRC p. 126). */
export function stripWidth({ t, fy, fjd }, na) { return t * Math.sqrt(fy / (3 * fjd * na.gammaM0)); }
/** Effective area of an H shape under the plate (JRC p. 127): rectangle minus the central area without contact. a = plate length (along hc), b = plate width. */
export function hShapeAeff({ a, b, hc, bc, tf, tw, c }) {
  const w = Math.min(b, bc + 2 * c), l = Math.min(a, hc + 2 * c);
  return w * l - Math.max(w - tw - 2 * c, 0) * Math.max(hc - 2 * tf - 2 * c, 0);
}
/** The smallest effective T-stub length leff,1 of the six listed (JRC p. 128): m, ea, eb, p, b. */
export function tStubLeff1({ m, ea, eb, p, b }) {
  const c = [4 * m + 1.25 * ea, 2 * Math.PI * m, b * 0.5, 2 * m + 0.625 * ea + 0.5 * p, 2 * m + 0.625 * ea + eb, 2 * Math.PI * m + 4 * eb, 2 * Math.PI * m + 2 * p];
  return Math.min(...c);
}
/** Lever arm m = ec − 0.8 awf √2 (JRC p. 128): ec the anchor's distance from the flange face, awf the column weld's throat. */
export const tStubM = ({ ec, awf }) => ec - 0.8 * awf * Math.SQRT2;
/** FT,1-2,Rd = 2 leff t² fy / (4 m γM0) (T-stub without prying, JRC p. 128) and FT,3,Rd = Σ Bt,Rd; the tension resistance is the smaller. */
export function tStubTension({ leff, t, fy, m, nBolts, BtRd }, na) {
  const FT12 = 2 * leff * t * t * fy / (4 * m * na.gammaM0), FT3 = nBolts * BtRd;
  return { FT12Rd: FT12, FT3Rd: FT3, FTRd: Math.min(FT12, FT3), clause: 'EN 1993-1-8 §6.2.4, JRC p. 128', page: 128 };
}
/**
 * Moment resistance under axial force (JRC pp. 129-130): the tension part takes FT; the concrete takes Aeff fjd = NEd + FT, over the strip c; with
 * beff = Aeff/(bc + 2c) and rc = hc/2 + c − beff/2, MRd = FT rt + Aeff fjd rc. NEd is compression positive. `ok` false when the compression stress block
 * would reach past the flange (beff > tf + 2c: the JRC's own check) or the compression is not positive: the result is then not valid.
 */
export function baseMoment({ NEd, FT, rt, hc, bc, tf, fy, t, fjd }, na) {
  const FC = NEd + FT;
  const c = stripWidth({ t, fy, fjd }, na);
  const Aeff = FC / fjd, beff = Aeff / (bc + 2 * c), rc = hc / 2 + c - beff / 2;
  const ok = FC > 0 && beff <= tf + 2 * c;
  return { MRd: FT * rt + Aeff * fjd * rc, FC, Aeff, c, beff, rc, ok, clause: 'EN 1993-1-8 §6.2.8, JRC pp. 129-130', page: 129 };
}
/** Column resistance with axial force (JRC p. 131): MN,y,Rd = Mpl,Rd (1 − N/Npl,Rd) / (1 − 0.5 (A − 2 b tf)/A). */
export function columnMN({ Mpl, N, Npl, A, b, tf }) { return Mpl * (1 - N / Npl) / (1 - 0.5 * (A - 2 * b * tf) / A); }
/**
 * Anchor bolts in shear (JRC p. 125, (2.71)-(2.74)): Fv,Rd = Ff,Rd + n Fvb,Rd, Ff,Rd = Cf,d Nc,Ed (0.20, sand-cement mortar; 0 in tension),
 * Fvb,Rd the smaller of F1 (the bolt's shear, Table 2.4) and F2 = αbc fub As / γM2, αbc = 0.44 − 0.0003 fyb (235 ≤ fyb ≤ 640). F1 as the JRC states it
 * ("the shear resistance of the anchor bolt") is read here as Table 2.4's: `unverified`.
 */
export function anchorShear({ cls, As, n, NcEd, Cfd = 0.2 }, na) {
  const c = typeof cls === 'string' ? boltClass(cls) : cls;
  const Ff = NcEd > 0 ? Cfd * NcEd : 0;
  const F1 = boltShear({ cls: c, A: As }, na).FvRd;
  const alphaBc = 0.44 - 0.0003 * c.fyb;
  const F2 = alphaBc * c.fub * As / na.gammaM2;
  return { FvRd: Ff + n * Math.min(F1, F2), Ff, F1, F2, alphaBc, unverifiedF1: true, clause: 'EN 1993-1-8 §6.2.2, JRC p. 125 (2.71)-(2.74)', page: 125 };
}

// ------------------------------------------------------------------------------------------------------------- connection checks

const row = (id, clause, page, Ed, Rd, unit = 'kN', extra = {}) => ({ id, clause, page, Ed, Rd, ratio: Rd > 0 ? Ed / Rd : (Ed > 0 ? Infinity : 0), unit, ...extra });
const NOT_BUILT = ['notBuilt.bolts', 'notBuilt.support', 'notBuilt.members'];   // the words: frame.joint.note.<key> (tools/frame/lang.mjs)

function steelOf(grade, tmax = 0) { return gradeProps('en', grade, tmax); }
const isEN = (g) => Boolean(GRADES.en[g]);

/**
 * checkConnection(desc, forces, na) → { ok, checked, rows, governing, notes }.
 *   forces: { VEd, NEd, MEd, VhEd } in N and N·mm. VEd is the end shear (sheartab, endplate; or the base shear), NEd the axial force (tension positive for a
 *   gusset or an end plate; compression positive for a base plate), MEd the moment.
 *   desc: plain numbers from the host (see joint-check-ui.js for DetailCraft). `checked` false = nothing was checked (the reason is in `notes`).
 */
export function checkConnection(desc, forces = {}, naIn = {}) {
  const na = cleanJointNA(naIn);
  const F = { VEd: Math.abs(forces.VEd || 0), NEd: forces.NEd || 0, MEd: Math.abs(forces.MEd || 0), VhEd: Math.abs(forces.VhEd || 0) };
  const out = { ok: true, checked: false, rows: [], governing: null, notes: [], edition: EDITION, source: SOURCE };
  const finish = () => {
    out.rows = out.rows.filter((r) => fin(r.ratio) || r.ratio === Infinity);
    out.governing = out.rows.reduce((g, r) => (!g || r.ratio > g.ratio ? r : g), null);
    out.ok = out.rows.every((r) => r.ratio <= 1 + 1e-9);
    out.checked = out.rows.length > 0;
    return out;
  };
  const cls = boltClass(desc.boltClass);
  const grades = [desc.plate?.grade, desc.web?.grade, desc.beamWeb?.grade, desc.support?.grade, desc.brace?.grade, desc.gusset?.grade, desc.column?.grade].filter(Boolean);
  if (desc.type === 'splice' || desc.type === 'mitre') { out.notes.push('notChecked.' + desc.type); return finish(); }
  if (desc.type === 'endplate' && F.MEd > 0) { out.notes.push('notChecked.endplateMoment'); return finish(); }
  if (!['sheartab', 'endplate', 'baseplate', 'gusset'].includes(desc.type)) { out.notes.push('notChecked.type'); return finish(); }
  if (desc.type !== 'baseplate' && !cls) { out.notes.push('needsEN'); out.needsEN = true; return finish(); }
  if (desc.type === 'baseplate' && !boltClass(desc.boltClass) && !(desc.anchor?.fuk > 0)) { out.notes.push('needsEN'); out.needsEN = true; return finish(); }
  if (grades.some((g) => !isEN(g))) { out.notes.push('needsEN'); out.needsEN = true; return finish(); }
  out.notes.push(...NOT_BUILT);

  if (desc.type === 'sheartab') sheartab(desc, F, na, cls, out);
  else if (desc.type === 'endplate') headerPlate(desc, F, na, cls, out);
  else if (desc.type === 'baseplate') baseplate(desc, F, na, cls, out);
  else if (desc.type === 'gusset') gusset(desc, F, na, cls, out);
  return finish();
}

function sheartab(d, F, na, cls, out) {
  const pl = d.plate, wb = d.web, n = d.n, As = d.As ?? boltStressArea(d.d);
  const pf = steelOf(pl.grade, pl.t), wf = steelOf(wb.grade, wb.t);
  const V = F.VEd, M = F.MEd || V * pl.e;
  const Fv = boltShear({ cls, A: As }, na).FvRd;
  const bp = boltBearing({ d: d.d, d0: d.d0, t: pl.t, fu: pf.fu, fub: cls.fub, e1: pl.e1, p1: n > 1 ? d.p1 : null, e2: pl.e2, conservative: true }, na);
  const bw = boltBearing({ d: d.d, d0: d.d0, t: wb.t, fu: wf.fu, fub: cls.fub, e1: wb.e1, p1: n > 1 ? d.p1 : null, e2: wb.e2, conservative: true }, na);
  out.VRd = n * Math.floor(Math.min(Fv, bp.FbRd, bw.FbRd) / 100) * 100;      // per bolt in whole 0.1 kN, down (the report's 53.1, p. 106), so VRd reads 106.2 kN
  out.rows.push(row('boltShear', 'EN 1993-1-8 Table 3.4', 90, kN(V), kN(n * Fv)));
  out.rows.push(row('bearingPlate', 'EN 1993-1-8 Table 3.4', 90, kN(V), kN(n * bp.FbRd)));
  out.rows.push(row('bearingWeb', 'EN 1993-1-8 Table 3.4', 90, kN(V), kN(n * bw.FbRd)));
  const bt = (t, f, e1, e2, grade) => {
    const g = steelOf(grade, t);
    return blockTearing({ Ant: t * (e2 - d.d0 / 2), Anv: t * (e1 + (n - 1) * d.p1 - (n - 0.5) * d.d0), fu: g.fu, fy: g.fy }, na).Veff2Rd;
  };
  out.rows.push(row('blockPlate', 'EN 1993-1-8 §3.10.2', 107, kN(V), kN(bt(pl.t, pf, pl.e1, pl.e2, pl.grade))));
  out.rows.push(row('blockWeb', 'EN 1993-1-8 §3.10.2', 108, kN(V), kN(bt(wb.t, wf, wb.e1, wb.e2, wb.grade))));
  out.rows.push(row('shearPlate', 'EN 1993-1-1 (6.18)', 108, kN(V), kN(plateShear({ Av: pl.t * pl.h, fy: pf.fy }, na).VplRd)));
  out.rows.push(row('bendingPlate', 'EN 1993-1-1 (6.13)', 108, M / 1e6, plateBending({ t: pl.t, h: pl.h, fy: pf.fy }, na).MelRd / 1e6, 'kNm'));
  if (pl.a > 0) {
    const w = finPlateWeld({ a: pl.a, L: pl.h, VEd: V, MEd: M, grade: pl.grade, betaW: d.betaW ?? null }, na);
    out.rows.push(row('weldCombined', 'EN 1993-1-8 §4.5.3.2', 107, w.vonMises, w.limitEq, 'MPa'));
    out.rows.push(row('weldNormal', 'EN 1993-1-8 §4.5.3.2', 107, w.sigPerp, w.limitPerp, 'MPa', { unverified: true }));
    out.weld = w;
  }
  out.bolt = { Fv, FbPlate: bp.FbRd, FbWeb: bw.FbRd, kPlate: bp.k1, aPlate: bp.alphaB, kWeb: bw.k1, aWeb: bw.alphaB };
  out.notes.push('eccentricityIgnored', 'axialIgnored');
}

function headerPlate(d, F, na, cls, out) {
  const pl = d.plate, bw = d.beamWeb, su = d.support, n = d.n, As = d.As ?? boltStressArea(d.d);
  const pf = steelOf(pl.grade, pl.t), bf = steelOf(bw.grade, bw.t), sf = steelOf(su.grade, su.t);
  const V = F.VEd;
  const Fv = boltShear({ cls, A: As }, na).FvRd;
  const bearing = (t, f) => boltBearing({ d: d.d, d0: d.d0, t, fu: f.fu, fub: cls.fub, e1: pl.e1, p1: d.p1, e2: pl.e2, p2: d.p2 ?? null, conservative: true }, na);
  const bs = bearing(su.t, sf), bpl = bearing(pl.t, pf);
  out.rows.push(row('shearWeb', 'EN 1993-1-1 (6.18)', 104, kN(V), kN(plateShear({ Av: bw.t * (bw.hShear || pl.h), fy: bf.fy }, na).VplRd)));
  out.rows.push(row('boltShear', 'EN 1993-1-8 Table 3.4', 104, kN(V), kN(n * Fv)));
  out.rows.push(row('bearingSupport', 'EN 1993-1-8 Table 3.4', 105, kN(V), kN(n * bs.FbRd)));
  out.rows.push(row('bearingPlate', 'EN 1993-1-8 Table 3.4', 105, kN(V), kN(n * bpl.FbRd)));
  if (d.weld?.a > 0) {
    const w = filletCapacity({ a: d.weld.a, L: d.weld.L * (d.weld.n || 2), grade: (steelOf(pl.grade).fu <= steelOf(bw.grade).fu ? pl.grade : bw.grade) }, na);
    out.rows.push(row('weldShear', 'EN 1993-1-8 §4.5.3.3', 105, kN(V), kN(w.FwRd)));
  }
  out.bolt = { Fv, FbSupport: bs.FbRd, FbPlate: bpl.FbRd };
  out.notes.push('endplateShearOnly');
}

function baseplate(d, F, na, cls, out) {
  const col = d.column, pl = d.plate, cc = concreteClass(d.concrete?.class), an = d.anchor;
  if (!cc) { out.notes.push('needsConcrete'); return; }
  const pf = steelOf(pl.grade, pl.t), cf = steelOf(col.grade, col.tf);
  const kj = baseKj({ a: pl.a, b: pl.b, ar: d.concrete.ar ?? 0, br: d.concrete.br ?? 0, h: d.concrete.h ?? 0 });
  const fjd = baseFjd({ fck: cc.fck, kj: kj.kj, betaJ: d.betaJ ?? null }, na).fjd;
  const c = stripWidth({ t: pl.t, fy: pf.fy, fjd }, na);
  const Aeff = hShapeAeff({ a: pl.a, b: pl.b, hc: col.hc, bc: col.bc, tf: col.tf, tw: col.tw, c });
  const NRd = Aeff * fjd, Npl = col.A * cf.fy / na.gammaM0;
  const N = F.NEd, M = F.MEd, V = F.VEd;
  out.base = { kj: kj.kj, fjd, c, Aeff, NRd, Npl };
  const As = an.As ?? boltStressArea(an.d);
  const fuk = an.fuk || cls?.fub;
  const BtRd = 0.9 * fuk * As / na.gammaM2;
  const nAnch = an.n || 4, nTension = Math.max(1, Math.floor(nAnch / 2));
  if (N < 0) {                                                       // tension: the anchors carry it
    out.rows.push(row('anchorTension', 'EN 1993-1-8 Table 3.4', 90, kN(-N), kN(nAnch * BtRd)));
  } else if (M <= 0) {
    out.rows.push(row('concreteBearing', 'EN 1993-1-8 §6.2.5', 127, kN(N), kN(NRd)));
  }
  if (M > 0 && N >= 0) {
    const m = tStubM({ ec: an.ec, awf: d.weldThroat });
    const leff = tStubLeff1({ m, ea: an.ea, eb: an.eb, p: an.p, b: pl.b });
    const T = tStubTension({ leff, t: pl.t, fy: pf.fy, m, nBolts: nTension, BtRd }, na);
    const mm = baseMoment({ NEd: N, FT: T.FTRd, rt: col.hc / 2 + an.ec, hc: col.hc, bc: col.bc, tf: col.tf, fy: pf.fy, t: pl.t, fjd }, na);
    out.base = { ...out.base, m, leff, FT12: T.FT12Rd, FT3: T.FT3Rd, MRd: mm.MRd, beff: mm.beff, rc: mm.rc, momentValid: mm.ok };
    if (mm.ok) out.rows.push(row('baseMoment', 'EN 1993-1-8 §6.2.8', 129, M / 1e6, mm.MRd / 1e6, 'kNm'));
    else out.notes.push('baseMomentInvalid');
    const Mpl = col.Wpl * cf.fy / na.gammaM0;
    out.base.Mpl = Mpl;
  }
  if (V > 0 && an.d) {
    const s = anchorShear({ cls: an.fuk ? { fub: an.fuk, fyb: an.fyk || 0.6 * an.fuk, alphaV: 0.6 } : cls, As, n: nAnch, NcEd: Math.max(N, 0) }, na);
    out.rows.push(row('anchorShear', 'EN 1993-1-8 §6.2.2', 125, kN(V), kN(s.FvRd), 'kN', { unverified: true }));
  }
  out.notes.push('baseStiffnessNotBuilt');
}

function gusset(d, F, na, cls, out) {
  const br = d.brace, gu = d.gusset, n = d.n;
  if (!br?.A) { out.notes.push('notChecked.gussetTube'); return; }
  const bf = steelOf(br.grade, br.t), gf = steelOf(gu.grade, gu.t);
  const N = Math.abs(F.NEd);
  const supportWeld = () => {
    if (!(d.weld?.a > 0 && d.weld.L > 0)) return;
    const w = filletCapacity({ a: d.weld.a, L: d.weld.L, grade: gu.grade }, na);
    out.rows.push(row('weldSimple', 'EN 1993-1-8 §4.5.3.3', 103, kN(N), kN(w.FwRd), 'kN', { simplified: true }));
  };
  if (br.tube) {
    // a tube slotted over the gusset and welded to it (the knife plate): the tube's gross section, its net section at the slot (the slot as wide as the
    // gusset is thick, in two walls), and the four weld runs, each the lap long, as a force over the weld length. The gusset plate itself and the weld
    // to the support are the engineer's (the second only as the simple row below).
    out.rows.push(row('grossSection', 'EN 1993-1-1 (6.6)', 95, kN(N), kN(br.A * bf.fy / na.gammaM0)));
    if (F.NEd > 0) out.rows.push(row('netSection', 'EN 1993-1-1 (6.7)', 95, kN(N), kN(netSection({ Anet: br.A - 2 * gu.t * br.t, fu: bf.fu }, na).NuRd), 'kN', { simplified: true }));
    if (d.knife?.a > 0 && d.knife.L > 0) {
      const w = filletCapacity({ a: d.knife.a, L: d.knife.L, grade: (steelOf(br.grade).fu <= steelOf(gu.grade).fu ? br.grade : gu.grade) }, na);
      out.rows.push(row('weldKnife', 'EN 1993-1-8 §4.5.3.3', 103, kN(N), kN(w.FwRd), 'kN', { simplified: true }));
    }
    supportWeld();
    out.notes.push('gussetTubeSlot', 'gussetPlateNotChecked', 'gussetBucklingNotChecked');
    return;
  }
  if (!(n >= 1)) { out.notes.push('notChecked.gussetTube'); return; }
  const As = d.As ?? boltStressArea(d.d);
  const Fv = boltShear({ cls, A: As }, na).FvRd;
  const bearing = (t, f, e1) => ({
    end: boltBearing({ d: d.d, d0: d.d0, t, fu: f.fu, fub: cls.fub, e1, p1: n > 1 ? d.p1 : null, e2: d.e2, conservative: false, position: 'end' }, na),
    inner: boltBearing({ d: d.d, d0: d.d0, t, fu: f.fu, fub: cls.fub, e1, p1: d.p1, e2: d.e2, conservative: false, position: 'inner' }, na),
  });
  const sum = (b) => b.end.FbRd + (n - 1) * b.inner.FbRd;
  const bb = bearing(br.t, bf, d.e1), bg = bearing(gu.t, gf, gu.e1 ?? d.e1);
  out.rows.push(row('boltShear', 'EN 1993-1-8 Table 3.4', 96, kN(N), kN(n * Fv)));
  out.rows.push(row('bearingBrace', 'EN 1993-1-8 Table 3.4', 97, kN(N), kN(sum(bb))));
  out.rows.push(row('bearingGusset', 'EN 1993-1-8 Table 3.4', 97, kN(N), kN(sum(bg))));
  out.rows.push(row('grossSection', 'EN 1993-1-1 (6.6)', 95, kN(N), kN(br.A * bf.fy / na.gammaM0)));
  if (F.NEd > 0) out.rows.push(row('netSection', 'EN 1993-1-1 (6.7)', 95, kN(N), kN(netSection({ Anet: br.A - d.d0 * br.t, fu: bf.fu }, na).NuRd)));
  supportWeld();
  out.notes.push('gussetAngleEccentricity', 'gussetPlateNotChecked', 'gussetBucklingNotChecked');
}
