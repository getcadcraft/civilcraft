/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: citations as written (standards, clauses, tables, public sources) and the English source of each value's description; the panel reads the descriptions by cite id from the add-on's lang (panelcheck.cite.*) */
/**
 * data.js — every value the Control panel checks take from a standard (0.12 EC.2). DOM-free, data only.
 *
 * WE DO NOT HOLD ANY OF THESE STANDARDS. Each entry says the standard, the clause or table the public source attributes it to, and the public
 * source it was read in on 2026-11-24. `checked: false` = NOT CHECKED AGAINST THE STANDARD: the panel, the report and the listing all say so, and
 * every one of them can be replaced by the person's own figure (the person's figure always wins). Descriptions are in our words.
 *
 * Public sources (read, not copied as text):
 *   ABB-H   ABB SACE, Electrical installation handbook, vol. 1, 2nd ed. 2004, Annex B "Temperature rise evaluation according to IEC 60890"
 *           (cites IEC 60890:1987). library.e.abb.com … 1SDC008001D0202.pdf
 *   IEC-P   IEC TR 60890:2022 public preview (clauses 1 to 5.3.5.2 only), cdn.standards.iteh.ai … IEC-TR-60890-2022.pdf
 *   IFA     IFA Report 2/2017e, Functional safety of machine controls: application of EN ISO 13849 (DGUV). publikationen.dguv.de … article/4150
 *   SIE     Siemens, Introduction and terminology for functional safety of machines and systems, 02/2021 (assets.new.siemens.com)
 *   SCH     Schneider Electric, Machine safety guide (Safe machinery handbook), DIA4ED1100102EN
 *   EAT     Eaton, Safety manual, PU05907001Z-EN, 10/10
 *   BUS     Cooper Bussmann, SPD 2008, "Industrial control panels: SCCR" (pp. 87-103), eaton.com … short-circuit-current-rating-calculations-and-marking-2008-spd.pdf
 *   ROK     Rockwell Automation SCCR-AT002B-EN-P, 09/2020 (says it follows UL 508A 3rd ed. 2018)
 *   SIW     Siemens white paper "UL 508A SCCR" 02/2018 (tables shown as pictures of the UL pages)
 */
export const SOURCES = {
  'ABB-H': 'ABB SACE Electrical installation handbook vol. 1 (2004), Annex B',
  'IEC-P': 'IEC TR 60890:2022 public preview (first clauses only)',
  IFA: 'IFA Report 2/2017e (DGUV)',
  SIE: 'Siemens, Functional safety of machines and systems: introduction and terminology (2021)',
  SCH: 'Schneider Electric Machine safety guide',
  EAT: 'Eaton Safety manual (2010)',
  BUS: 'Cooper Bussmann SPD 2008, industrial control panels: SCCR',
  ROK: 'Rockwell Automation SCCR-AT002B (2020)',
  SIW: 'Siemens white paper UL 508A SCCR (2018)',
};
/**
 * One citation: what; the standard; the clause or table of the standard AS THE PUBLIC SOURCE ATTRIBUTES IT ('' = the source names none, and we
 * do not supply one from memory); the public source and where in it; never checked against the standard itself.
 */
const cite = (id, std, clause, src, at, what) => ({ id, std, clause, src, at, what, checked: false });

// ================================================================================================ IEC TR 60890 (temperature rise)
export const TR = {
  cites: {
    b: cite('tr.b', 'IEC TR 60890', 'clause 5.3.2, formula (1), Table 3 (2022 edition numbering, from its preview)', 'ABB-H', 'Annex B, Table 4', 'Surface factor b for each face of the enclosure'),
    x: cite('tr.x', 'IEC TR 60890', 'clause 5.3.3, formula (2) (2022 numbering)', 'ABB-H', 'Annex B, flow chart', 'Exponent x: 0.804 without, 0.715 with ventilation openings'),
    d: cite('tr.d', 'IEC TR 60890', 'Tables 4 and 5 (2022 numbering)', 'ABB-H', 'Annex B, Tables 5 and 6', 'Factor d for horizontal partitions'),
    k: cite('tr.k', 'IEC TR 60890', 'Figures 3, 5 and 7: our own matching of the source\'s tables to the figure titles in the 2022 contents list', 'ABB-H', 'Annex B, Tables 7, 9 and 11 (points read off the curves by the source)', 'Enclosure constant k'),
    c: cite('tr.c', 'IEC TR 60890', 'Figures 4, 6 and 8: our own matching, as for k', 'ABB-H', 'Annex B, Tables 8, 10 and 12', 'Temperature distribution factor c'),
    limits: cite('tr.limits', 'IEC TR 60890', 'clause 4 (2022)', 'IEC-P', 'clause 4 of the preview', 'Where the method applies'),
    part: cite('tr.part', 'IEC 60890 / IEC 61439 practice', '', 'ABB-H', 'Annex B, p. 292', 'Loss at part load: rated loss times (load current / rated current) squared'),
  },
  // face → factor b
  B: { topExposed: 1.4, topCovered: 0.7, sideExposed: 0.9, sideCovered: 0.5, sideCentral: 0.5, floor: 0 },
  X: { closed: 0.804, vented: 0.715 },
  D: { closed: [1, 1.05, 1.15, 1.3], vented: [1, 1.05, 1.1, 1.15] },   // 0, 1, 2, 3 horizontal partitions (effective surface over 1.25 m²)
  // k, no ventilation openings, effective cooling surface over 1.25 m²: [Ae m², k]
  K_CLOSED: [[1.25, 0.524], [1.5, 0.45], [2, 0.35], [2.5, 0.275], [3, 0.225], [3.5, 0.2], [4, 0.185], [4.5, 0.17], [5, 0.16], [5.5, 0.15], [6, 0.14], [6.5, 0.135], [7, 0.13], [7.5, 0.125], [8, 0.12], [8.5, 0.115], [9, 0.11], [9.5, 0.105], [10, 0.1], [10.5, 0.095], [11, 0.09], [11.5, 0.085]],
  // k, no ventilation openings, effective cooling surface up to 1.25 m²
  K_SMALL: [[0.08, 3.973], [0.09, 3.643], [0.1, 3.371], [0.15, 2.5], [0.2, 2.022], [0.25, 1.716], [0.3, 1.5], [0.35, 1.339], [0.4, 1.213], [0.45, 1.113], [0.5, 1.029], [0.55, 0.96], [0.6, 0.9], [0.65, 0.848], [0.7, 0.803], [0.75, 0.764], [0.8, 0.728], [0.85, 0.696], [0.9, 0.668], [0.95, 0.641], [1, 0.618], [1.05, 0.596], [1.1, 0.576], [1.15, 0.557], [1.2, 0.54], [1.25, 0.524]],
  // k, with ventilation openings: rows = inlet opening cm², columns = Ae m²
  K_VENT: { ae: [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 14], inlet: [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700], v: [
    [0.36, 0.33, 0.3, 0.28, 0.26, 0.24, 0.22, 0.208, 0.194, 0.18, 0.165, 0.145, 0.135], [0.293, 0.27, 0.25, 0.233, 0.22, 0.203, 0.187, 0.175, 0.165, 0.153, 0.14, 0.128, 0.119],
    [0.247, 0.227, 0.21, 0.198, 0.187, 0.173, 0.16, 0.15, 0.143, 0.135, 0.123, 0.114, 0.107], [0.213, 0.196, 0.184, 0.174, 0.164, 0.152, 0.143, 0.135, 0.127, 0.12, 0.11, 0.103, 0.097],
    [0.19, 0.175, 0.165, 0.155, 0.147, 0.138, 0.13, 0.121, 0.116, 0.11, 0.1, 0.095, 0.09], [0.17, 0.157, 0.148, 0.14, 0.133, 0.125, 0.118, 0.115, 0.106, 0.1, 0.093, 0.088, 0.084],
    [0.152, 0.141, 0.135, 0.128, 0.121, 0.115, 0.109, 0.103, 0.098, 0.093, 0.087, 0.082, 0.079], [0.138, 0.129, 0.121, 0.117, 0.11, 0.106, 0.1, 0.096, 0.091, 0.088, 0.081, 0.078, 0.075],
    [0.126, 0.119, 0.111, 0.108, 0.103, 0.099, 0.094, 0.09, 0.086, 0.083, 0.078, 0.074, 0.07], [0.116, 0.11, 0.104, 0.1, 0.096, 0.092, 0.088, 0.085, 0.082, 0.078, 0.073, 0.07, 0.067],
    [0.107, 0.102, 0.097, 0.093, 0.09, 0.087, 0.083, 0.08, 0.078, 0.075, 0.07, 0.068, 0.065], [0.1, 0.095, 0.09, 0.088, 0.085, 0.082, 0.079, 0.076, 0.073, 0.07, 0.067, 0.065, 0.063],
    [0.094, 0.09, 0.086, 0.083, 0.08, 0.077, 0.075, 0.072, 0.07, 0.068, 0.065, 0.063, 0.061], [0.089, 0.085, 0.08, 0.078, 0.076, 0.074, 0.072, 0.07, 0.068, 0.066, 0.064, 0.062, 0.06]] },
  // c, no ventilation openings, Ae over 1.25 m²: rows = f, columns = installation type 1…5
  C_CLOSED: { f: [0.6, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5], v: [
    [1.225, 1.21, 1.19, 1.17, 1.113], [1.24, 1.225, 1.21, 1.185, 1.14], [1.265, 1.245, 1.23, 1.21, 1.17], [1.285, 1.27, 1.25, 1.23, 1.19], [1.31, 1.29, 1.275, 1.25, 1.21],
    [1.325, 1.31, 1.295, 1.27, 1.23], [1.35, 1.33, 1.315, 1.29, 1.255], [1.37, 1.355, 1.34, 1.32, 1.275], [1.395, 1.375, 1.36, 1.34, 1.295], [1.415, 1.395, 1.38, 1.36, 1.32],
    [1.435, 1.415, 1.4, 1.38, 1.34], [1.45, 1.435, 1.42, 1.395, 1.355], [1.47, 1.45, 1.435, 1.41, 1.37], [1.48, 1.47, 1.45, 1.43, 1.39], [1.495, 1.48, 1.465, 1.44, 1.4],
    [1.51, 1.49, 1.475, 1.455, 1.415], [1.52, 1.505, 1.49, 1.47, 1.43], [1.535, 1.52, 1.5, 1.48, 1.44], [1.55, 1.53, 1.515, 1.49, 1.455], [1.56, 1.54, 1.52, 1.5, 1.47],
    [1.57, 1.55, 1.535, 1.51, 1.475], [1.575, 1.565, 1.549, 1.52, 1.485], [1.585, 1.57, 1.55, 1.525, 1.49], [1.59, 1.58, 1.56, 1.535, 1.5], [1.6, 1.585, 1.57, 1.54, 1.51]] },
  // c, with ventilation openings, Ae over 1.25 m²: rows = inlet opening cm², columns = f
  C_VENT: { f: [1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10], inlet: [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700], v: [
    [1.3, 1.35, 1.43, 1.5, 1.57, 1.63, 1.68, 1.74, 1.78, 1.83], [1.41, 1.46, 1.55, 1.62, 1.68, 1.74, 1.79, 1.84, 1.88, 1.92], [1.5, 1.55, 1.63, 1.69, 1.75, 1.8, 1.85, 1.9, 1.94, 1.97],
    [1.56, 1.61, 1.67, 1.75, 1.8, 1.85, 1.9, 1.94, 1.97, 2.01], [1.61, 1.65, 1.73, 1.78, 1.84, 1.88, 1.93, 1.97, 2.01, 2.04], [1.65, 1.69, 1.75, 1.82, 1.86, 1.92, 1.96, 2, 2.03, 2.06],
    [1.68, 1.72, 1.78, 1.85, 1.9, 1.94, 1.97, 2.02, 2.05, 2.08], [1.71, 1.75, 1.81, 1.87, 1.92, 1.96, 2, 2.04, 2.07, 2.1], [1.74, 1.77, 1.83, 1.88, 1.94, 1.97, 2.02, 2.05, 2.08, 2.12],
    [1.76, 1.79, 1.85, 1.9, 1.95, 1.99, 2.04, 2.06, 2.1, 2.13], [1.77, 1.82, 1.88, 1.93, 1.97, 2.01, 2.05, 2.08, 2.11, 2.14], [1.8, 1.83, 1.88, 1.94, 1.98, 2.02, 2.06, 2.09, 2.12, 2.15],
    [1.81, 1.85, 1.9, 1.95, 1.99, 2.04, 2.07, 2.1, 2.14, 2.17], [1.83, 1.87, 1.92, 1.96, 2, 2.05, 2.08, 2.12, 2.15, 2.18]] },
  // c, no ventilation openings, Ae up to 1.25 m²: [g = height / width, c]
  C_SMALL: [[0, 1], [0.1, 1.02], [0.2, 1.04], [0.3, 1.06], [0.4, 1.078], [0.5, 1.097], [0.6, 1.118], [0.7, 1.137], [0.8, 1.156], [0.9, 1.174], [1, 1.188], [1.1, 1.2], [1.2, 1.21], [1.3, 1.22], [1.4, 1.226], [1.5, 1.231],
    [1.6, 1.237], [1.7, 1.24], [1.8, 1.244], [1.9, 1.246], [2, 1.249], [2.1, 1.251], [2.2, 1.253], [2.3, 1.254], [2.4, 1.255], [2.5, 1.256], [2.6, 1.257], [2.7, 1.258], [2.8, 1.259]],
  /**
   * How an enclosure stands: which faces are exposed, covered (against a wall or built in) or against a neighbour, and which of the source's five
   * c curves goes with it. top: exposed | covered; rear, left, right: exposed | covered | central (a neighbouring enclosure).
   */
  INSTALL: {
    detached: { curve: 1, top: 'exposed', rear: 'exposed', left: 'exposed', right: 'exposed' },
    endDetached: { curve: 2, top: 'exposed', rear: 'exposed', left: 'central', right: 'exposed' },
    wall: { curve: 3, top: 'exposed', rear: 'covered', left: 'exposed', right: 'exposed' },
    centralDetached: { curve: 3, top: 'exposed', rear: 'exposed', left: 'central', right: 'central' },
    endWall: { curve: 4, top: 'exposed', rear: 'covered', left: 'central', right: 'exposed' },
    centralWallCoveredTop: { curve: 4, top: 'covered', rear: 'covered', left: 'central', right: 'central' },
    centralWall: { curve: 5, top: 'exposed', rear: 'covered', left: 'central', right: 'central' },
  },
  LIMITS: { aeSplit: 11.5, widthSplit: 1500, partitions: 3, small: 1.25 },
};

// ================================================================================================ ISO 13849-1 and IEC 62061 (safety functions)
export const SF = {
  cites: {
    mttfd: cite('sf.mttfd', 'ISO 13849-1:2015', '', 'IFA', 'Annex D, equations D.2 to D.5; section 6.2.13, equations 1 and 2', 'MTTFD = B10D / (0.1 nop); a channel is its parts in series; two unequal channels are averaged by the 2/3 formula'),
    cap: cite('sf.cap', 'ISO 13849-1:2015', '', 'IFA', 'section 6.2.13 and Table 4.2', 'A channel counts for at most 100 years (2,500 in category 4)'),
    bands: cite('sf.bands', 'ISO 13849-1:2015', '', 'IFA', 'Tables 6.3 and 6.4', 'Ranges of MTTFD (low, medium, high) and of diagnostic coverage (none, low, medium, high)'),
    dc: cite('sf.dc', 'ISO 13849-1:2015', '', 'IFA', 'section 6.2.14, equations 3 and 4', 'Average diagnostic coverage, weighted by 1 / MTTFD'),
    cat: cite('sf.cat', 'ISO 13849-1:2015', 'Annex F for common cause failure', 'IFA', 'Table 6.2 and section 6.2.15', 'What each category asks of MTTFD, DCavg and common cause failure (65 points)'),
    pl: cite('sf.pl', 'ISO 13849-1:2015', '', 'IFA', 'Table 6.1', 'Performance level from the probability of a dangerous failure per hour'),
    simple: cite('sf.simple', 'ISO 13849-1:2015', 'Table 6 of the 2015 edition, per DGUV\'s note on the 2023 edition, which removed it', 'SIE', 'Table 4-1', 'Performance level from category, DCavg range and MTTFD range (the simplified table)'),
    series: cite('sf.series', 'ISO 13849-1:2015', 'Table 11, per the SP guideline to EN ISO 13849-1', 'IFA', 'section 6.4, equation 5 and Table 6.7', 'Subsystems in series: add the PFH values; without them, the lowest level and how many subsystems have it'),
    sil: cite('sf.sil', 'IEC 62061:2005', 'Table 3', 'EAT', 'safety manual, SIL table', 'SIL from the probability of a dangerous failure per hour'),
    arch: cite('sf.arch', 'IEC 62061:2005', 'Table 5', 'EAT', 'safety manual, architectural constraints table', 'Highest SIL a subsystem may claim from its safe failure fraction and hardware fault tolerance'),
    abcd: cite('sf.abcd', 'IEC 62061:2005', 'clause 6.7.8.2.1', 'SCH', 'Annex 1 (the same formulas in the Siemens paper, section 4.5)', 'Dangerous failure rate of the basic subsystem architectures A, B, C and D'),
    b10: cite('sf.b10', 'IEC 62061:2005', '', 'SIE', 'section 4.5', 'Failure rate from B10: 0.1 C / B10, times the dangerous share'),
    beta: cite('sf.beta', 'IEC 62061:2005', 'Annex F, Table F.2', 'EAT', 'safety manual, Table 5', 'Common cause factor beta from the score'),
  },
  MTTFD_BANDS: [['low', 3, 10], ['medium', 10, 30], ['high', 30, 100]],   // years: lower bound included, upper excluded (high includes 100)
  MTTFD_CAP: 100, MTTFD_CAP_CAT4: 2500,
  DC_BANDS: [['none', 0, 0.6], ['low', 0.6, 0.9], ['medium', 0.9, 0.99], ['high', 0.99, 1.0000001]],
  CCF_MIN: 65,
  // category → what it asks
  CATEGORY: { B: { mttfd: ['low', 'medium'], dc: ['none'], ccf: false, channels: 1 }, 1: { mttfd: ['high'], dc: ['none'], ccf: false, channels: 1 }, 2: { mttfd: ['low', 'medium', 'high'], dc: ['low', 'medium'], ccf: true, channels: 1 },
    3: { mttfd: ['low', 'medium', 'high'], dc: ['low', 'medium'], ccf: true, channels: 2 }, 4: { mttfd: ['high'], dc: ['high'], ccf: true, channels: 2 } },
  // simplified table: [category][dc range][mttfd range] → PL
  SIMPLE: { B: { none: { low: 'a', medium: 'b' } }, 1: { none: { high: 'c' } }, 2: { low: { low: 'a', medium: 'b', high: 'c' }, medium: { low: 'b', medium: 'c', high: 'd' } },
    3: { low: { low: 'b', medium: 'c', high: 'd' }, medium: { low: 'c', medium: 'd', high: 'd' } }, 4: { high: { high: 'e' } } },
  PL_BANDS: [['a', 1e-5, 1e-4], ['b', 3e-6, 1e-5], ['c', 1e-6, 3e-6], ['d', 1e-7, 1e-6], ['e', 1e-8, 1e-7]],   // PFH per hour: lower included, upper excluded
  // series without PFH values: lowest PL → from how many subsystems of that level the result drops one level (the counts were read in IFA Table 6.7;
  // that the result is ONE level lower was readable for c only: for a the result is "not permitted", for b, d and e one level lower is our reading)
  SERIES_DROP: { a: 4, b: 3, c: 3, d: 4, e: 4 },
  SIL_BANDS: [[3, 1e-8, 1e-7], [2, 1e-7, 1e-6], [1, 1e-6, 1e-5]],
  // safe failure fraction range → highest SIL at hardware fault tolerance 0, 1, 2 (0 = not allowed)
  ARCH_LIMIT: [[0, 0.6, [0, 1, 2]], [0.6, 0.9, [1, 2, 3]], [0.9, 0.99, [2, 3, 3]], [0.99, 1.0000001, [3, 3, 3]]],
  // score → beta: below 35: 10 %, 35 to under 65: 5 %, 65 to under 85: 2 %, 85 and over: 1 % (the source does not say where an exact 35, 65 or 85 falls: we take the less favourable side)
  BETA: [[35, 0.1], [65, 0.05], [85, 0.02], [Infinity, 0.01]],
};

// ================================================================================================ UL 508A Supplement SB (short-circuit current rating)
export const SC = {
  cites: {
    method: cite('sc.method', 'UL 508A', 'Supplement SB, SB4.2 to SB4.4', 'ROK', 'pp. on SB4.2 to SB4.4', 'The weakest-part method: each power circuit part, feeder parts that limit the current, the lowest rating wins'),
    assumed: cite('sc.assumed', 'UL 508A', 'Table SB4.1', 'BUS', 'the table of assumed ratings (2008 print)', 'Assumed rating of a part with no marked rating'),
    assumed18: cite('sc.assumed18', 'UL 508A (2018)', 'Table SB4.1', 'SIW', 'picture of the table (the rows it shows)', 'Assumed rating of a motor controller of 401 to 600 hp: 30 kA in the 2018 table, 20 kA in the 2008 print'),
    fuse: cite('sc.fuse', 'UL 508A', 'SB4.3.3, Table SB4.2', 'BUS', 'the let-through table (2008 print; class CC rows also seen in the 2018 picture)', 'Peak let-through current of a current-limiting fuse by class and size'),
    clcb: cite('sc.clcb', 'UL 508A', 'SB4.3.2', 'ROK', 'section on current-limiting circuit breakers', 'A current-limiting circuit breaker in the feeder'),
    xfOld: cite('sc.xfOld', 'UL 508A (before 2018)', 'SB4.3.1', 'BUS', 'step 3 of its procedure', 'A power transformer in the feeder: the 10 kVA and 5 kVA rule'),
    xf18: cite('sc.xf18', 'UL 508A (2018)', 'SB4.3.1', 'ROK', 'section on transformers', 'A power transformer in the feeder: its secondary short-circuit current from its impedance (2.1 % when unknown)'),
    mark: cite('sc.mark', 'NFPA 70 (NEC)', '409.22(A), 409.110(4)', 'SIW', 'section on the NEC', 'A panel may not be connected where the available fault current is above its marked rating'),
  },
  // kind → assumed kA. Two tables: as a 2008 source and a 2018 source print them. null = must be marked.
  ASSUMED: {
    busbar: 10, breaker: 5, shunt: 10, fuseholder: 10, overload: 5, switch: 5, receptacleGfci: 2, receptacle: 10, supplementary: 0.2, switchUnit: 5, terminal: 10, meterSocket: 10, miscFuse: 10, connector: 10, meter: null, other: null,
  },
  // motor controller by horsepower: [up to hp, kA]. The 401 to 600 hp row is 20 in the 2008 source and 30 in the 2018 source; the top row ends at 1500 / 1600 hp.
  CONTROLLER: { 2008: [[50, 5], [200, 10], [400, 18], [600, 20], [900, 42], [1500, 85]], 2018: [[50, 5], [200, 10], [400, 18], [600, 30], [900, 42], [1600, 85]] },
  // peak let-through Ip (kA) by class and fuse size, at 50, 100 and 200 kA available: [amps, Ip50, Ip100, Ip200]
  FUSE_IP: {
    CC: [[15, 3, 3, 4], [20, 3, 4, 5], [30, 6, 7.5, 12]],
    G: [[15, null, 4, null], [20, null, 5, null], [30, null, 7, null], [60, null, 10.5, null]],
    RK1: [[30, 6, 10, 12], [60, 10, 12, 16], [100, 14, 16, 20], [200, 18, 22, 30], [400, 33, 35, 50], [600, 45, 50, 70]],
    RK5: [[30, 11, 11, 14], [60, 20, 21, 26], [100, 22, 25, 32], [200, 32, 40, 50], [400, 50, 60, 75], [600, 65, 80, 100]],
    T300: [[30, 5, 7, 9], [60, 7, 9, 12], [100, 9, 12, 15], [200, 13, 16, 20], [400, 22, 28, 35], [600, 29, 37, 46], [800, 37, 50, 65], [1200, 50, 65, 80]],
    J: [[30, 6, 7.5, 12], [60, 8, 10, 16], [100, 12, 14, 20], [200, 16, 20, 30], [400, 25, 30, 45], [600, 35, 45, 70]],
    T600: [[30, 6, 7.5, 12], [60, 8, 10, 16], [100, 12, 14, 20], [200, 16, 20, 30], [400, 25, 30, 45], [600, 35, 45, 70], [800, 50, 55, 75]],
    L: [[800, 80, 80, 80], [1200, 80, 80, 120], [1600, 100, 100, 150], [2000, 110, 120, 165], [2500, null, 165, 180], [3000, null, 175, 200], [4000, null, 220, 250], [5000, null, null, 300], [6000, null, null, 350]],
  },
  AVAILABLE: [50, 100, 200],
  XF_Z_DEFAULT: 2.1,   // % impedance when the transformer's is not known (2018 rule)
};

/** Every citation, for the panel's sources list and the report. */
export function allCites() { return [...Object.values(TR.cites), ...Object.values(SF.cites), ...Object.values(SC.cites)]; }
