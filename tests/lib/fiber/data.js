/* SPDX-License-Identifier: Apache-2.0 */
/**
 * data.js — every value the Fiber networks add-on takes from a standard (0.12 EC.3). DOM-free, data only. Read on 2026-11-24.
 *
 * `checked: true`  = read in the standard itself (ITU-T Recommendations are free to read at itu.int).
 * `checked: false` = NOT CHECKED AGAINST THE STANDARD: we do not hold it (TIA-568, TIA-598, IEC 60304); the value is as a named public source
 *                    quotes it. The panel, the report and the listing say so. Every figure can be replaced by your own, and yours wins.
 * No transceiver figures are in here: a link is checked against the figures on YOUR transceiver's data sheet (or a PON loss class below).
 */
const cite = (id, std, clause, readIn, what, checked) => ({ id, std, clause, readIn, what, checked });
// i18n-ignore-start: citation, as written (standard, clause, where it was read, what the figure is); shown as the source line of a figure
export const CITES = {
  method: cite('fb.method', 'ITU-T G.652 (08/2024)', 'Appendix I.1, equation (I-1)', 'the Recommendation itself', 'Link attenuation = fiber + splices + connectors, with a margin for later changes', true),
  g652: cite('fb.g652', 'ITU-T G.652 (08/2024)', 'Table 2 (G.652.D), cable attributes', 'the Recommendation itself', 'Highest cabled attenuation: 0.40 dB/km from 1310 to 1625 nm, 0.30 dB/km from 1530 to 1565 nm (not for indoor, drop or jumper cable)', true),
  g671s: cite('fb.g671s', 'ITU-T G.671 (11/2025)', 'clause 6.14', 'the Recommendation itself', 'Highest splice loss: fusion with active alignment 0.30 dB; fusion with passive alignment or mechanical 0.50 dB', true),
  g671c: cite('fb.g671c', 'ITU-T G.671 (11/2025)', 'clause 6.7', 'the Recommendation itself', 'Highest loss of a single-fiber connector: 0.5 dB', true),
  g671p: cite('fb.g671p', 'ITU-T G.671 (11/2025)', 'clause 6.6 (PON splitters, normal reach)', 'the Recommendation itself', 'Lowest and highest insertion loss of a 1 x N splitter', true),
  g984: cite('fb.g984', 'ITU-T G.984.2 (08/2019)', 'Table 2a (classes A, B, C), Table A.2 (B+), Table V.3 (C+)', 'the Recommendation itself', 'GPON optical path loss classes: lowest and highest loss', true),
  g987: cite('fb.g987', 'ITU-T G.987.2 (02/2023)', 'Table 6-1', 'the Recommendation itself', 'XG-PON optical path loss classes: lowest and highest loss', true),
  tia: cite('fb.tia', 'ANSI/TIA-568.3-D', '', 'a Fluke Networks reference poster that says its figures are taken from the standard, and The Fiber Optic Association\'s pages', 'Highest cabled attenuation by fiber type, 0.75 dB a connector pair, 0.3 dB a splice', false),
  tia598: cite('fb.tia598', 'ANSI/TIA-598-C', '', 'The Fiber Optic Association, color code cross-reference', 'The twelve fiber and tube colors in order; 13 to 24 carry a black tracer', false),
  din: cite('fb.din', 'IEC 60304 / DIN VDE 0888', '', 'The Fiber Optic Association, color code cross-reference (another public source says IEC 60304 fixes the colors, not their order)', 'The twelve colors in the order used with DIN VDE 0888', false),
};
// i18n-ignore-end

/** Sets of figures to fill a link with. att dB/km, splice dB, connector dB (a mated pair). cites = ids above. */
export const PRESETS = {
  'g652d-1310': { att: 0.4, splice: 0.3, connector: 0.5, nm: 1310, cites: ['g652', 'g671s', 'g671c'] },
  'g652d-1550': { att: 0.3, splice: 0.3, connector: 0.5, nm: 1550, cites: ['g652', 'g671s', 'g671c'] },
  'tia-os2-outside': { att: 0.5, splice: 0.3, connector: 0.75, nm: 1310, cites: ['tia'] },   // one public source says 0.4 dB/km for OS2 outside plant, another 0.5: the higher is taken
  'tia-os-inside': { att: 1.0, splice: 0.3, connector: 0.75, nm: 1310, cites: ['tia'] },
  'tia-om3-850': { att: 3.0, splice: 0.3, connector: 0.75, nm: 850, cites: ['tia'] },
  'tia-om3-1300': { att: 1.5, splice: 0.3, connector: 0.75, nm: 1300, cites: ['tia'] },
  'tia-om1-850': { att: 3.5, splice: 0.3, connector: 0.75, nm: 850, cites: ['tia'] },
};
/** 1 x N splitter insertion loss, dB: [lowest, highest]. */
export const SPLITTER = { 2: [2.8, 3.9], 4: [5.4, 7.4], 8: [8.2, 10.6], 16: [10.8, 14.1], 32: [13.3, 17.5], 64: [16.1, 20.9] };
/** Optical path loss classes: [lowest, highest] dB. */
export const CLASSES = { 'gpon-a': [5, 20, 'g984'], 'gpon-b': [10, 25, 'g984'], 'gpon-b+': [13, 28, 'g984'], 'gpon-c': [15, 30, 'g984'], 'gpon-c+': [17, 32, 'g984'], 'xgpon-n1': [14, 29, 'g987'], 'xgpon-n2': [16, 31, 'g987'], 'xgpon-e1': [18, 33, 'g987'], 'xgpon-e2': [20, 35, 'g987'] };
/** Colour order by position 1…12 (the words are keys: the panel translates them). */
export const COLORS = {
  tia598: ['blue', 'orange', 'green', 'brown', 'slate', 'white', 'red', 'black', 'yellow', 'violet', 'rose', 'aqua'],
  din: ['red', 'green', 'blue', 'yellow', 'white', 'grey', 'brown', 'violet', 'turquoise', 'black', 'orange', 'pink'],
};
export const COLOR_CITE = { tia598: 'tia598', din: 'din' };
/** A plotting colour for each colour word (for the picture only). */
export const INK = { blue: '#1f6fd0', orange: '#f28c1a', green: '#2e9a48', brown: '#8a5a2b', slate: '#7b8794', grey: '#7b8794', white: '#c9ced4', red: '#d23a2e', black: '#222', yellow: '#e2c21b', violet: '#7d4bc2', rose: '#e58aa6', pink: '#e58aa6', aqua: '#33b8c4', turquoise: '#33b8c4' };
export function allCites() { return Object.values(CITES); }
