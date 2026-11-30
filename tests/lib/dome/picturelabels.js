/* SPDX-License-Identifier: Apache-2.0 */
/**
 * picturelabels.js — the words on the dome's drawing (0.12.1 FX.577). A drawing in the side panel is small and zoomed, so labels that scale with the drawing are unreadable.
 * Here every label is drawn in SCREEN pixels (about 12-13 px, never scaled with the zoom): one short word or two for each part, labels that would overlap are moved
 * a line up or down with a thin leader, and a label that still has no room is left out (a small dot marks its place). The measures (the long text and every dimension)
 * are not printed: they appear in a tip over the element when the pointer is on it (a tap on a touch screen).
 *
 *   arrange(boxes, { step, tries, gap }) → [{ shift (in lines, 0 = where it was) | null (no room) }]     pure (tested in Node: bin/test-dome-openings23.mjs)
 *   (the DOM part, mountLabels(svg, labels, hits, { px }), lives in placepanel.js: lib/dome keeps its host-free rule outside the panel's page files)
 * labels = [{ x, y (the drawing's own units, y down), text (the short label), tip (what the hover says, default the text), ha: 'start' | 'middle' | 'end', layer }]
 * hits = [{ pts: [[x, y]…] (a line, y down), tip }]  (a dimension line: wide to point at, the measure in its tip)
 */
export const LABEL_PX = 12.5;

/** Do two boxes { x, y, w, h } (x, y = the top left) meet, with `gap` between them kept clear? */
const meet = (a, b, gap) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Where each label goes. boxes are in drawing units, in order of importance (the first is kept where it is). A box that meets one already placed is tried a line
 * further down, then up, then two lines down and up (`tries`), and left out when none of those is clear. → one entry per box: { shift: lines | null }.
 */
export function arrange(boxes, { step = null, tries = 2, gap = 0 } = {}) {
  const placed = [], out = [];
  for (const b of boxes) {
    const dy = step === null ? b.h : step;
    let found = null;
    const order = [0]; for (let k = 1; k <= tries; k++) order.push(k, -k);
    for (const k of order) {
      const c = { ...b, y: b.y + k * dy };
      if (!placed.some((p) => meet(p, c, gap))) { found = k; placed.push(c); break; }
    }
    out.push({ shift: found });
  }
  return out;
}

/**
 * The short label of a drawing text: the part's name with its number, never its measures. "Door 1 1.00 m x 2.10 m" → "Door 1"; "Floor 1 3.00 m: 100 m²" → "Floor 1";
 * "floor 100.5 m²" → "floor"; "Ø 12.00 m · …" and "4.88 m" → '' (a measure alone: it goes into the tip of the label nearest to it).
 */
export function shortOf(s) {
  const t = String(s ?? '').trim();
  if (!/\d/.test(t)) return t;
  if (/^\D+\s\d{1,2}$/.test(t)) return t;
  const m = t.match(/^(\D*?\s\d{1,2})(?=\s+\d|\s*[:·,(])/);
  if (m) return m[1].trim();
  const b = t.slice(0, t.search(/\d/)).replace(/[\s:·,(]+$/, '').trim();
  return /[A-Za-zÀ-ÿ]{2}/.test(b) ? b : '';
}
export const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
