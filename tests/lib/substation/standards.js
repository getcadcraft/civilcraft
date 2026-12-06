/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: citations as written (standards, public sources, tables and pages) and the English source of the engine's notes; the panel reads the notes by id from the add-on's lang (substation.unread.*) */
/**
 * standards.js — every number this engine takes from a standard, with the standard, the clause or table, and WHERE IT WAS READ (0.12 EC.13).
 * DOM-free. Nothing here was read in the standard itself: each value was read in a named public source that quotes it, so every entry says
 * `checked: false` and the panel says "not checked against the standard". Descriptions are in our words (the standards' text is copyrighted).
 * A value that was not found in any public source is listed in UNREAD with the way the engine treats it.
 *
 *   DEHN  = DEHN "Lightning Protection Guide", 3rd updated edition, Dec 2014 (printed page numbers),
 *           https://www.dehn-international.com/sites/default/files/media/files/lpg_en_complete.pdf
 *   ABB   = ABB Calor Emag Switchgear Manual (11th ed.) section 4.2, which cites IEC 60865-1:1993 (printed pages)
 *   CIGRE = CIGRE Technical Brochure 214 (2002), "The mechanical effects of short-circuit currents in open air substations (rigid and flexible bus-bars)"
 *   80-W  = IEEE Std 80 formulas as written out in the Mathcad worksheet "Earthing Exercise B1 IEEE Std 80" (PTC community, Bogha), in Baleva,
 *           "Substation Grounding", MSc project, CSU Sacramento 2012 (eq. 3.12-3.64, cites IEEE 80-2000) and in a 2011 IEEE Substations Committee tutorial handout (Garrett)
 */
export const SOURCES = {
  DEHN: { title: 'DEHN, Lightning Protection Guide, 3rd updated edition, December 2014', url: 'https://www.dehn-international.com/sites/default/files/media/files/lpg_en_complete.pdf', quotes: 'IEC 62305-1, IEC 62305-3' },
  ABB: { title: 'ABB Calor Emag, Switchgear Manual, section 4.2 (cites IEC 60865-1:1993)', url: 'https://niasati.profile.semnan.ac.ir/downloads/file/10476', quotes: 'IEC 60865-1' },
  CIGRE: { title: 'CIGRE Technical Brochure 214, 2002', url: 'https://orbi.uliege.be/bitstream/2268/114794/1/CIGRE_214.pdf', quotes: 'IEC 60865-1' },
  W80: { title: 'IEEE Std 80 formulas as written in a public Mathcad worksheet (Bogha), an MSc project (Baleva, CSU Sacramento 2012) and a 2011 IEEE tutorial handout (Garrett)', url: 'https://community.ptc.com/mathcad-7/earthing-exercise-b1-ieee-std-80-pdf-pdf-58440', quotes: 'IEEE Std 80' },
};

/** Lightning protection levels (classes). */
export const CLASSES = {
  I: { r: 20, imin: 3, mesh: 5, down: 10, ki: 0.08, imax: 200 },
  II: { r: 30, imin: 5, mesh: 10, down: 10, ki: 0.06, imax: 150 },
  III: { r: 45, imin: 10, mesh: 15, down: 15, ki: 0.04, imax: 100 },
  IV: { r: 60, imin: 16, mesh: 20, down: 20, ki: 0.04, imax: 100 },
};
export const CLASS_IDS = Object.keys(CLASSES);
export const CLASS_SOURCE = {
  r: 'IEC 62305-1 Table 5 (rolling sphere radius 20 / 30 / 45 / 60 m), read in DEHN Tables 5.1.1.1 p.65 and 5.1.1.3 p.68',
  imin: 'IEC 62305-1 Table 5 (smallest peak current 3 / 5 / 10 / 16 kA), read in DEHN Table 5.1.1.1 p.65',
  mesh: 'IEC 62305-1 Table 5 (mesh 5 / 10 / 15 / 20 m), read in DEHN Table 5.1.1.3 p.68',
  down: 'IEC 62305-3 typical distance between down conductors, read in DEHN Table 5.2.1.1 p.95',
  ki: 'IEC 62305-3 Table 10, read in DEHN Table 5.6.1 p.149-153',
  imax: 'IEC 62305-1 largest peak current, read in DEHN Table 2.7.1 p.24',
};
/** Rolling sphere radius from the peak current: r = 10 I^0.65 (r in m, I in kA). IEC 62305-1, read in DEHN p.64. */
export const sphereRadiusFromCurrent = (kA) => 10 * Math.pow(kA, 0.65);

/** Protection angle in degrees by height h (m above the reference plane), classes I, II, III, IV; null = not defined (use the rolling sphere).
 *  IEC 62305-3 Table 2 (protection angle method), read in DEHN Table 5.1.1.4 p.70. The columns end at 20 / 30 / 45 / 60 m (the sphere radius). */
export const ANGLE_TABLE = [
  [2, [71, 74, 77, 79]], [5, [59, 65, 70, 72]], [10, [45, 54, 61, 65]], [15, [34, 45, 54, 59]], [20, [23, 37, 48, 54]],
  [25, [null, 30, 43, 49]], [30, [null, 23, 37, 45]], [40, [null, null, 28, 37]], [45, [null, null, 23, 34]], [50, [null, null, null, 30]], [60, [null, null, null, 23]],
];
/** Penetration depth of the sphere between two terminations d apart, as printed (rounded to two decimals; the log said rounded up, the printed figures are the nearest), DEHN Table 5.1.1.2 p.67: [d, [I, II, III, IV]]. */
export const PENETRATION_TABLE = [[2, [0.03, 0.02, 0.01, 0.01]], [4, [0.10, 0.07, 0.04, 0.03]], [10, [0.64, 0.42, 0.28, 0.21]], [20, [2.68, 1.72, 1.13, 0.84]], [26, [4.80, 2.96, 1.92, 1.43]], [35, [10.32, 5.63, 3.54, 2.61]]];
/** kc, simplified (IEC 62305-3, DEHN Table 5.6.2 p.149-153): 1 down conductor 1; 2: 0.66; 3 or more: 0.44. Valid when the longest plan side is not over four times the height. */
export const KC_SIMPLE = { 1: 1, 2: 0.66, 3: 0.44 };
/** km: air 1, other solid building materials 0.5 (IEC 62305-3, DEHN p.149-153). */
export const KM = { air: 1, solid: 0.5 };

export const EARTHING = {
  k: { 50: 0.116, 70: 0.157 },
  source: 'IEEE Std 80 tolerable-voltage and grid equations, read in the public sources named W80 in this file (the standard itself was not read)',
};
export const BUSBAR_SUPPORT = {
  // IEC 60865-1:1993 Table (read in ABB p.126 "Table 4-4" and CIGRE TB 214 Table 2.1): both ends supported / fixed and supported / both fixed / continuous 2 spans / continuous 3+ spans.
  'supported': { alphaA: 0.5, alphaB: 0.5, beta: 1.0, gamma: 1.57 },
  'fixed-supported': { alphaA: 0.625, alphaB: 0.375, beta: 0.73, gamma: 2.45 },
  'fixed': { alphaA: 0.5, alphaB: 0.5, beta: 0.5, gamma: 3.56 },
  'continuous2': { alphaA: 0.375, alphaB: 1.25, beta: 0.73, gamma: 2.45 },
  'continuous3': { alphaA: 0.4, alphaB: 1.1, beta: 0.73, gamma: 3.56 },
};
export const CTH = { Al: 0.27e-18, AlSt: 0.17e-18, Cu: 0.088e-18 };

/** What no public source gave us. The engine's way of dealing with each is stated and the panel says "not checked against the standard". */
export const UNREAD = [
  { id: 'rodRadius', where: 'IEC 62305-3', what: 'The protected radius of one rod under the rolling sphere is not printed as a formula in any source we could read.', treatment: 'The engine finds it by rolling the sphere over the model (geometry), and its closed form sqrt(2 r H - H^2) is used only as a test.' },
  { id: 'angleBetween', where: 'IEC 62305-3 Table 2', what: 'Between the printed heights the standard gives no rule for the angle.', treatment: 'Straight-line interpolation of the printed rows, marked as interpolated.' },
  { id: 'angleAbove', where: 'IEC 62305-3 Table 2', what: 'Above the sphere radius of the class the angle method does not apply.', treatment: 'No angle is returned; use the rolling sphere.' },
  { id: 'downMin', where: 'IEC 62305-3', what: 'The least number of down conductors and the rules for a structure with an isolated system were not read.', treatment: 'Number from the printed typical distance only, never fewer than two, and marked.' },
  { id: 'kcDetailed', where: 'IEC 62305-3', what: 'The detailed kc was read only as the worked cases in DEHN (n = 4 gives 0.51; two masts 0.7).', treatment: 'The simplified table is the default; the detailed formula is offered and marked.' },
  { id: 'VsigmaVr', where: 'IEC 60865-1', what: 'The factors V_sigma, V_F and V_r against fc/f are curves in the standard; no formula was found.', treatment: 'The no-frequency-calculation rule only (V_sigma V_r = 1, or 1.8 with three-phase auto-reclosing; V_F V_r from the stress ratio, capped).' },
  { id: 'psi', where: 'IEC 60865-1 flexible busbars', what: 'The factor psi(phi, zeta) and the swing-out angle delta_m are printed as charts only.', treatment: 'psi is an input (the worked example prints 0.845); with none given the panel uses 1 and says so. delta_m is an input; without one a published closed form (CIGRE TB 214 p.119) is used and marked.' },
  { id: 'qSolid', where: 'IEC 60865-1', what: 'The plastic section factor q for a solid round bar was not confirmed.', treatment: 'q is an input; the panel does not default it for a round bar.' },
  { id: 'ieee80Examples', where: 'IEEE Std 80 Annex B', what: 'The standard\'s own printed (rounded) figures of examples B.1 to B.4 could not be read in any public source.', treatment: 'Checked against the same example recomputed unrounded in a public worksheet, and a second example from an MSc project; neither is the standard\'s printout.' },
  { id: 'ieee80Rods', where: 'IEEE Std 80', what: 'Resistance of a grid with rods (the Schwarz equations) and grids that are not rectangles were not built.', treatment: 'Sverak\'s equation for the whole buried length is used for the resistance; only rectangular grids are accepted.' },
];
