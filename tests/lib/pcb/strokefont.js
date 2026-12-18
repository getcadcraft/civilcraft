/* SPDX-License-Identifier: Apache-2.0 */
/**
 * strokefont.js — a small single-stroke lettering for the legend layer, drawn for this engine. A glyph sits on a grid 4 wide and 6 high (y up);
 * each stroke is a run of points written as two digits, x then y. Capitals, digits and the marks a reference uses; anything else becomes "?".
 *
 *   textStrokes(text, { x, y, h, mirror }) → [[[x, y] …] …]   millimetres, the text centred on (x, y), h = capital height; mirror for the underside
 *   textSize(text, h) → [width, height]
 */
const G = {
  A: '00 04 26 44 40|03 43', B: '00 06 36 45 44 33 03|33 42 41 30 00', C: '45 36 16 05 01 10 30 41', D: '00 06 26 44 42 20 00', E: '46 06 00 40|03 33', F: '46 06 00|03 33',
  G: '45 36 16 05 01 10 30 41 43 23', H: '00 06|40 46|03 43', I: '10 30|16 36|20 26', J: '46 41 30 10 01', K: '00 06|46 02|13 40', L: '06 00 40', M: '00 06 23 46 40', N: '00 06 40 46',
  O: '10 01 05 16 36 45 41 30 10', P: '00 06 36 45 44 33 03', Q: '10 01 05 16 36 45 41 30 10|22 40', R: '00 06 36 45 44 33 03|23 40', S: '45 36 16 05 04 13 33 42 41 30 10 01',
  T: '06 46|26 20', U: '06 01 10 30 41 46', V: '06 04 20 44 46', W: '06 00 23 40 46', X: '00 46|06 40', Y: '06 23 46|23 20', Z: '06 46 00 40',
  0: '10 01 05 16 36 45 41 30 10|11 35', 1: '14 26 20|10 30', 2: '05 16 36 45 44 00 40', 3: '05 16 36 45 44 33 42 41 30 10 01|13 33', 4: '30 36 02 42', 5: '46 06 03 33 42 41 30 10 01',
  6: '36 16 05 01 10 30 41 42 33 03', 7: '06 46 45 22 20', 8: '13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33', 9: '43 13 04 05 16 36 45 41 30 10',
  '-': '13 33', _: '00 40', '.': '20 21', '+': '13 33|22 24', '/': '00 46', '(': '36 24 22 30', ')': '16 24 22 10', '#': '10 16|30 36|02 42|04 44', '?': '05 16 36 45 44 23 22|21 20', ' ': '',
};
const ADVANCE = 6, WIDTH = 4, HEIGHT = 6;
const glyph = (c) => { const k = c.toUpperCase(); return Object.hasOwn(G, k) ? G[k] : G['?']; };

export function textSize(text, h) { const n = [...String(text)].length; return [n ? ((n - 1) * ADVANCE + WIDTH) * h / HEIGHT : 0, h]; }

export function textStrokes(text, { x = 0, y = 0, h = 1, mirror = false } = {}) {
  const u = h / HEIGHT, [w] = textSize(text, h), out = [];
  [...String(text)].forEach((c, i) => {
    for (const run of glyph(c).split('|')) {
      if (!run) continue;
      const pts = run.split(' ').map((p) => { const dx = -w / 2 + (i * ADVANCE + +p[0]) * u; return [x + (mirror ? -dx : dx), y - h / 2 + +p[1] * u]; });
      out.push(pts);
    }
  });
  return out;
}
