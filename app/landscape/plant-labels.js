/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plant-labels.js — plant label styles and label placement for the Landscape workspace (0.13 FX.721). No DOM, no imports.
 *
 *   LABEL_STYLES = ['text', 'keycount', 'botanical', 'keyleader']
 *     text       the project's label template ('{name}' unless changed): what labels did before styles
 *     keycount   the plant's key and how many of it the project has: "A3 x12" (a bed or hedge: its own count)
 *     botanical  the botanical name over the common name, two lines
 *     keyleader  the key alone, always on a leader line from the plant (a key tag, read against the schedule)
 *   styleOf(item, ls) → the style an object uses: its own, else the project's, else 'text'
 *   styleLines(style, v) → the label's lines from { key, name, botanical, qty, text }
 *   placeLabels(requests, { h, fixed, max }) → [{ id, lines, x, y, align, leader: null | { from: {x, y}, to: {x, y} } , box }]
 *     request: { id, ax, ay (the plant's centre), r (its symbol's radius), lines, leader (bool: always on a leader) }
 *     h = text height in project units; fixed = boxes that stay where they are [{ x0, y0, x1, y1 }].
 *     A label sits at the plant's upper right. When that box would cross another label (or a fixed box) it moves out along the
 *     eight directions in a set order, a step at a time, to the first free place, and is joined to its plant by a leader line.
 *     Labels are placed from the top left down in a set order (y high to low, then x, then id), so the same plan always gives the
 *     same labels. Past `max` labels (default 500) the rest stay at their own place (the cost grows with the square).
 */
export const LABEL_STYLES = ['text', 'keycount', 'botanical', 'keyleader'];

export const styleOf = (item, ls) => (LABEL_STYLES.includes(item?.labelStyle) ? item.labelStyle : LABEL_STYLES.includes(ls?.labelStyle) ? ls.labelStyle : 'text');

export function styleLines(style, v) {
  if (style === 'keycount') return [`${v.key} x${v.qty}`];
  if (style === 'botanical') return [v.botanical, v.name].filter(Boolean);
  if (style === 'keyleader') return [String(v.key)];
  return [v.text];
}

const WIDTH = 0.58;   // a character's width as a share of the text height (an average for the plan font)
const GAP = 0.25;     // clear space kept round a label, as a share of the text height

export function labelBox(lines, h, x, y, align) {
  const w = Math.max(...lines.map((s) => String(s).length), 1) * h * WIDTH, tall = lines.length * h * 1.25;
  const x0 = align === 'right' ? x - w : x;
  return { x0, y0: y - tall + h * 1.0, x1: x0 + w, y1: y + h * 1.0 };   // text y is the baseline of the first line; the box runs from the last line's foot to above the first
}
const hit = (a, b, g) => a.x0 < b.x1 + g && b.x0 < a.x1 + g && a.y0 < b.y1 + g && b.y0 < a.y1 + g;

// the eight places a label can move to, tried in this order (upper right first)
const DIRS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => { const n = Math.hypot(x, y); return [x / n, y / n]; });

export function placeLabels(requests, { h, fixed = [], max = 500 } = {}) {
  const g = h * GAP;
  const order = [...requests].sort((a, b) => (b.ay - a.ay) || (a.ax - b.ax) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  const taken = fixed.map((b) => ({ ...b }));
  const out = new Map();
  let n = 0;
  for (const q of order) {
    const lines = q.lines, base = q.r * 0.75 + h * 0.2;
    const at = (dx, dy) => {   // the label for a step out along (dx, dy): text position, alignment, box
      const align = dx < -0.3 ? 'right' : 'left', px = q.ax + dx * (q.r + h * 0.4) + (dx < -0.3 ? -h * 0.3 : dx > 0.3 ? h * 0.3 : 0), py = q.ay + dy * (q.r + h * 0.4) + (dy > 0.3 ? 0 : dy < -0.3 ? -h * 1.0 : 0);
      return { x: px, y: py, align, box: labelBox(lines, h, px, py, align) };
    };
    let pick = null, moved = false;
    const home = { x: q.ax + (q.r * 0.75), y: q.ay + (q.r * 0.75), align: 'left' };
    home.box = labelBox(lines, h, home.x, home.y, 'left');
    if (n >= max) pick = home;
    else if (!q.leader && !taken.some((b) => hit(home.box, b, g))) pick = home;
    else {
      moved = true;
      for (let ring = 0; ring < 40 && !pick; ring++) {
        for (const [dx, dy] of DIRS) {
          const step = ring * h * 1.5, c = at(dx * (1 + step / Math.max(q.r + h * 0.4, 1e-9)), dy * (1 + step / Math.max(q.r + h * 0.4, 1e-9)));
          if (!taken.some((b) => hit(c.box, b, g))) { pick = c; break; }
        }
      }
      pick ||= at(1, 1);   // nowhere free within the search: keep the first place (never happens for a sane plan)
    }
    n++;
    taken.push(pick.box);
    // the leader runs from the plant's edge to the nearest point of the label's box
    let leader = null;
    if (moved || q.leader) {
      const b = pick.box, tx = Math.min(Math.max(q.ax, b.x0), b.x1), ty = Math.min(Math.max(q.ay, b.y0), b.y1), d = Math.hypot(tx - q.ax, ty - q.ay);
      if (d > q.r + 1e-9) { const k = q.r / d; leader = { from: { x: q.ax + (tx - q.ax) * k, y: q.ay + (ty - q.ay) * k }, to: { x: tx, y: ty } }; }
    }
    out.set(q.id, { id: q.id, lines, x: pick.x, y: pick.y, align: pick.align, leader, box: pick.box });
  }
  return requests.map((q) => out.get(q.id));
}
