/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: catalog data (French road standards: references and not-entered notes cited from the published documents; a display-time lookup is the owner's call) */
/**
 * data-fr.js: FX.367 (civilcraft#3 part 2). French road design values entered FROM THE PUBLISHED DOCUMENTS (read page by page on 2026-11-25).
 * Numbers and short labels only; the documents are not copied. Every value carries a `ref` key into its standard's `refs` (printed page, PDF page,
 * table or section). Anything not read with certainty is listed in `notEntered`, never guessed. ARP 1994: not entered (document not available
 * from its publisher), so it has a record with status 'not-entered' and no values.
 *
 * Shapes (the same for any country):
 *   standard { id, country, code, title, edition, publisher, url, entered (date), status: 'entered' | 'not-entered', refs, categories[], notEntered[] }
 *   category { id, label, values, ... }  values are  { v, unit, ref }  (unit m, % or fraction as stated; `ref` names a refs entry)
 *   category.rm / rdm / rn   minimum radius; radius at the minimum cross-fall; radius from which the normal (or no) cross-fall applies
 *   category.superelev       { kind, ... }  the cross-fall law
 *   category.clothoid        { frame: {k, of:'rn'|'rm'..}, terms: [{k, form}], ref }
 *   category.chain           { ratio: {k, op, whenR2Below}, straight: {m, bothBelow} }
 *   category.crest / sag     { min, normal }       category.grade  max grade, percent
 */
const v = (x, unit, ref) => ({ v: x, unit, ref });

/* ------------------------------------------------------------------ ICTAAL */
const ICTAAL_REFS = {
  t31: { page: 16, pdf: 18, table: 'Tableau 3-1', section: '3.1.1', what: 'minimum plan radii, main carriageway' },
  s312: { page: 16, pdf: 18, section: '3.1.2', what: 'chaining of plan elements' },
  s313: { page: 16, pdf: 18, section: '3.1.3', what: 'transitions (clothoids)' },
  t32: { page: 17, pdf: 19, table: 'Tableau 3-2', section: '3.2.1', what: 'profile limits, main carriageway' },
  s461: { page: 23, pdf: 25, section: '4.6.1', what: 'cross-fall at normal cross-fall' },
  s462: { page: 24, pdf: 26, section: '4.6.2', what: 'cross-fall inside curves' },
  t51: { page: 26, pdf: 28, table: 'Tableau 5-1', section: '5.2.2 a', what: 'minimum plan radii, branches and ramps' },
  s522b: { page: 26, pdf: 28, section: '5.2.2 b', what: 'chaining, branches and ramps (continues on page 27)' },
  s522bB: { page: 27, pdf: 29, section: '5.2.2 b', what: 'chaining, branches and ramps' },
  s522c: { page: 27, pdf: 29, section: '5.2.2 c', what: 'transitions, branches and ramps' },
  t52: { page: 28, pdf: 30, table: 'Tableau 5-2', section: '5.2.3', what: 'profile limits, branches and ramps' },
  s526: { page: 29, pdf: 31, section: '5.2.6', what: 'cross-fall, branches and ramps' },
};
const mainCat = (id, label, rm, rn, grade, crest, sag) => ({
  id, label, group: 'main',
  rm: v(rm, 'm', 't31'), rn: v(rn, 'm', 't31'),
  superelev: { kind: 'inv-r', normal: v(-2.5, '%', 's461'), atRn: v(2.5, '%', 's462'), atRm: v(7, '%', 's462'), below: 'rn', ref: 's462' },
  clothoid: { frame: { k: 1.5, of: 'rn', ref: 's313' }, terms: [{ k: 14, form: 'dd' }, { k: 9, form: 'r_over' }], ref: 's313' },
  chain: { ratio: { k: 1.5, op: '<=', whenR2Below: 1.5, ref: 's312' }, straight: { m: 200, bothBelow: 1.5, exceptOppositeWithClothoids: true, ref: 's312' } },
  crest: { min: v(crest, 'm', 't32') }, sag: { min: v(sag, 'm', 't32') }, grade: v(grade, '%', 't32'),
});
const ramp = (id, label, row, lanes, role, rm, rn, crest, sag, anch) => {
  const two = lanes === 2;
  const t = { page: 'row ' + row };
  return {
    id, label, group: 'ramp', lanes, role,
    rm: v(rm, 'm', 't51'), rn: v(rn, 'm', 't51'),
    superelev: { kind: 'inv-r', normal: v(-2.5, '%', 's526'), atRn: v(2.5, '%', 's526'), atRm: v(7, '%', 's526'), ...(anch ? { rmEffective: v(anch, 'm', 's526') } : {}), below: 'rn', ref: 's526' },
    clothoid: { frame: { k: 1.5, of: 'rn', ref: 's522c' }, terms: two ? [{ k: 14, form: 'dd' }, { k: 9, form: 'r_over' }] : [{ k: 7, form: 'dd' }, { k: 6, form: 'r_pow', e: 0.4 }], ref: 's522c' },
    chain: role === 'branch'
      ? { ratio: { k: 1.5, op: '<', whenR2Below: 1.5, ref: 's522b' }, straight: { m: 100, bothBelow: 1.5, exceptOppositeWithClothoids: true, ref: 's522b' } }
      : { ratio: { k: 2, op: '<', whenR2Below: 1.5, ref: 's522bB' }, straight: { m: 60, bothBelow: 1.5, sameDirectionOnly: true, exceptWhenR1LessR2: true, ref: 's522bB' } },
    crest: { min: v(crest, 'm', 't52') }, sag: { min: v(sag, 'm', 't52') }, grade: v(6, '%', 't52'),
  };
};
export const ICTAAL = {
  id: 'ictaal-2015', country: 'FR', code: 'ICTAAL',
  title: 'ICTAAL - Instruction sur les conditions techniques d’aménagement des autoroutes de liaison',
  edition: 'Edition 2015, mise a jour 2021', publisher: 'Cerema',
  url: 'https://dtrf.cerema.fr/pdf/pj/Dtrf/0008/Dtrf-0008477/DT9041.pdf',
  entered: '2026-11-25', status: 'entered', refs: ICTAAL_REFS,
  categories: [
    mainCat('L1', 'Motorway category L1, main carriageway', 600, 1000, 5, 9200, 4200),
    mainCat('L2', 'Motorway category L2, main carriageway', 400, 650, 6, 5200, 3000),
    ramp('B110', 'Two-lane branch driven at 110 km/h', 1, 2, 'branch', 400, 650, 5200, 3000),
    ramp('B90-2-branch', 'Two-lane branch at 90 km/h', 2, 2, 'branch', 240, 370, 2700, 1900),
    ramp('B90-2-ramp', 'Two-lane ramp at 90 km/h', 2, 2, 'ramp', 240, 370, 2700, 1900),
    ramp('B90-1-branch', 'One-lane branch at 90 km/h', 2, 1, 'branch', 240, 370, 2700, 1900),
    ramp('B90-1-ramp', 'One-lane ramp at 90 km/h', 2, 1, 'ramp', 240, 370, 2700, 1900),
    ramp('B70-branch', 'One-lane branch at 70 km/h', 3, 1, 'branch', 125, 300, 1200, 1200),
    ramp('B70-ramp', 'One-lane ramp at 70 km/h', 3, 1, 'ramp', 125, 300, 1200, 1200),
    (() => { const c = ramp('R70-', 'One-lane ramp at 70 km/h or less', 4, 1, 'ramp', 40, 300, 1100, 800, 125); c.id = 'R70'; return c; })(),
  ],
  notEntered: [
    { what: 'Icy-zone minimum radii (420 m, 255 m, 135 m) and the 5 % cross-fall cap', why: 'Read in 5.2.6 (printed page 29) but left out of the checks in this pass; a person can add them.' },
    { what: 'The 40 m ramp radius note "100 m minimum for the first radius met outside a loop exit" (Tableau 5-1) and the loop radius advice (60 m)', why: 'Depends on position along a ramp and on the exit type; not a property of one curve.' },
    { what: 'Section 3.1.2 first bullet: introduce moderate curves over 500 to 1,000 m with larger-radius curves', why: 'A design intent over a distance, not a pass/fail value; only the R1 <= 1.5 R2 and 200 m straight rules are checked.' },
    { what: 'Section 3.3 coordination R vertical > 6 R horizontal; section 3.2.2 steep-section rules', why: 'Written as encouragements ("incitent a"), not limits; not checked.' },
    { what: 'First-radius-met-at-an-exit rules (5.2.2 b), deceleration and acceleration lengths (5.2.2 e), warping lengths (5.2.2 d)', why: 'Need the exit geometry and the speeds of Annexe 2; not checked.' },
    { what: 'Annexe 2 conventional ramp speeds', why: 'Not read in this pass.' },
    { what: 'Category definitions of L1 and L2 (when each applies)', why: 'Chosen by the person; the instruction describes L1 for plain or rolling country (chapter 1), not entered as a rule.' },
  ],
};

/* ------------------------------------------------------------------ ICTAVRU */
const ICTAVRU_REFS = {
  s1: { page: 29, pdf: 31, section: 'Elements techniques 1 (categories)', what: 'categories A 80, A 100, U 60, U 80' },
  t21: { page: 29, pdf: 31, table: 'table of section 2.1', section: '2.1', what: 'type A plan radii and cross-falls' },
  s21b: { page: 30, pdf: 32, section: '2.1', what: 'interpolation of cross-fall, clothoid length' },
  t22: { page: 30, pdf: 32, table: 'table of section 2.2', section: '2.2', what: 'type U plan radii' },
  t31: { page: 31, pdf: 33, table: 'table of section 3.1', section: '3.1', what: 'average grade limits' },
  t32a: { page: 31, pdf: 33, table: 'first table of section 3.2', section: '3.2', what: 'crest radii' },
  t32b: { page: 31, pdf: 33, table: 'second table of section 3.2', section: '3.2', what: 'sag radii' },
};
const vruCat = (id, label, type, rm, rdm, rn, crestMin, crestNorm, sagMin, sagNorm, grade) => ({
  id, label, group: type,
  rm: v(rm, 'm', type === 'A' ? 't21' : 't22'), ...(rdm ? { rdm: v(rdm, 'm', 't21') } : {}), rn: v(rn, 'm', type === 'A' ? 't21' : 't22'),
  ...(type === 'A' ? {
    superelev: { kind: 'lin-r', normal: v(-2.5, '%', 't21'), atRdm: v(2.5, '%', 't21'), atRm: v(5, '%', 't21'), rdm: true, note: 'The text says "linear interpolation" without naming the variable; linear in R is the literal reading.', ref: 's21b' },
    clothoid: { frame: { k: 1, of: 'rn', ref: 's21b' }, terms: [{ k: 14, form: 'dd' }, { k: 9, form: 'r_over' }], ref: 's21b' },
  } : {}),
  crest: { min: v(crestMin, 'm', 't32a'), normal: v(crestNorm, 'm', 't32a') },
  sag: { min: v(sagMin, 'm', 't32b'), normal: v(sagNorm, 'm', 't32b') },
  grade: v(grade, '%', 't31'),
});
export const ICTAVRU = {
  id: 'ictavru-2009', country: 'FR', code: 'ICTAVRU',
  title: 'ICTAVRU - Instruction sur les conditions techniques d’aménagement des voies rapides urbaines',
  edition: 'Certu, March 2009 reissue of the 1990 instruction', publisher: 'Certu (now Cerema)',
  url: 'https://dtrf.cerema.fr/pdf/pj/Dtrf/0005/Dtrf-0005581/DT5581.pdf',
  entered: '2026-11-25', status: 'entered', refs: ICTAVRU_REFS,
  categories: [
    vruCat('A80', 'Type A (motorway-like) urban expressway, category A 80', 'A', 240, 300, 400, 3000, 6000, 1000, 2000, 6),
    vruCat('A100', 'Type A (motorway-like) urban expressway, category A 100', 'A', 425, 500, 800, 6000, 10000, 1500, 3000, 5),
    vruCat('U60', 'Type U urban expressway, category U 60', 'U', 120, null, 200, 1500, 2500, 800, 1500, 6),
    vruCat('U80', 'Type U urban expressway, category U 80', 'U', 240, null, 400, 3000, 6000, 1000, 2000, 6),
  ],
  notEntered: [
    { what: 'Curve chaining rules', why: 'The instruction text read for this pass (elements techniques, sections 1 to 3) states none; not searched in the other chapters.' },
    { what: 'Clothoid rule for type U', why: 'Section 2.2 gives no transition rule; only section 2.1 (type A) does.' },
    { what: 'Type U cross-fall law', why: 'Section 2.2 says drainage decides; no law given.' },
    { what: 'Instantaneous grade above the average limit (up to 1.5 times on less than 30 m)', why: 'Not a profile-wide value; not checked.' },
    { what: 'Rule "radius must exceed the normal crest radius near a junction, diverge or merge", visibility-based radii (section 4)', why: 'Needs junction positions and visibility distances; not checked.' },
    { what: 'The clothoid length formula brackets', why: 'Printed as 14[d1 - d0]; read as the absolute algebraic difference (the footnote says d0 and d1 are taken algebraically). A road engineer should confirm.' },
  ],
};

/* ------------------------------------------------------------------ ARP */
export const ARP = {
  id: 'arp-1994', country: 'FR', code: 'ARP', title: 'ARP - Aménagement des routes principales', edition: 'Setra, 1994', publisher: 'Setra (now Cerema)',
  url: 'https://www.cerema.fr/fr/centre-ressources/boutique/amenagement-routes-principales-arp', entered: null, status: 'not-entered', refs: {}, categories: [],
  notEntered: [{ what: 'Every ARP 1994 value', why: 'The 1994 edition is not available as a document from its publisher (Cerema offers only the 2022 revision, a different document). No value was taken from any other copy.' }],
};

export const STANDARDS = [ICTAAL, ICTAVRU, ARP];
