/* SPDX-License-Identifier: Apache-2.0 */
/**
 * curtains.js — curtains and blinds for the windows of a room (0.13 MW.54). Host-free: no DOM, one unit in and the same unit out
 * (BimCraft: millimetres). Canonical in lib/quantities/, copied by `node tools/quantities/sync.mjs`.
 *
 * THE DOCUMENT a project keeps (BimCraft: property set CadCraft_Curtains on IfcProject):
 *   { format: 'cadcraft-curtains', version: 1, settings: CURTAIN_DEFAULTS, windows: { <window key>: 'curtain' | 'blind' | 'both' | 'none' } }
 *   A window key is the host's own stable name (BimCraft: the GlobalId). A window with no entry takes CHOICE_DEFAULT: a window
 *   gets a curtain, a glazed door gets none.
 *
 * THE SUMS (every length in one unit; a window is { offset, width, sill, height }, the room { height }):
 *   share      windows of one wall whose edges are closer than shareGap hang on one rod (groupRods). A gap equal to shareGap does not share.
 *   rod        from `past` beyond the left edge of the first window to `past` beyond the right edge of the last:
 *              rod = (right − left) + 2 × past. One window: width + 2 × past.
 *   rod height the highest window top in the group + `above`, but not above the room's height.
 *   hangs to   end 'floor': floorGap above the floor · 'sill': the lowest sill of the group · 'below': `below` under that sill (not under the floor).
 *   drop       rod height − where it hangs to (never below 0).
 *   width      the finished width of the curtain, closed: equal to the rod.
 *   widths     lengths of fabric side by side: ceil((rod × fullness + 2 × sideHem × panels) / fabricWidth), at least 1 per panel.
 *              A single curtain (panels 1) takes the number as it is. A pair (panels 2) is two curtains alike: each panel takes the
 *              same number of widths, so an odd number is rounded up to the next even one (5 → 6) and a pair is never fewer than 2.
 *   cut        one length of fabric: drop + hem + heading.
 *   fabric     widths × cut.
 *   tape       heading tape: widths × fabricWidth (the gathered width of the fabric, before the side hems are turned).
 *   hooks      ceil(tape / hookSpacing) + one at the end of each panel.
 *   blind      inside the opening: width − 2 × inset, drop = the opening's height. Over the opening: width + 2 × side, drop = height + top.
 * Results are whole units (rounded to 1; the unit is millimetres in BimCraft). The counts are whole numbers.
 *
 *   cleanCurtainSettings(raw) → settings (every field that is not a number in range, or not one of the words, is the default)
 *   cleanCurtains(raw) → { doc, errors: [{ code, at }] }   a wrong format or choice is an error, nothing is dropped silently
 *   groupRods(windows, settings) → [{ items: [window…], left, right, rod, top, sill }]   windows of one wall, any order
 *   curtainFor(winOrGroup, room, settings, panels = 1) → { rod, width, drop, hangsTo, rodHeight, widths, cut, fabric, tape, hooks, panels }
 *   blindFor(win, settings) → { width, drop }
 *   curtainRows(rooms, doc) → [{ room, kind: 'curtain' | 'blind', windows: [window…], curtain?, blind? }…] per room, in wall order
 */
export const CURTAIN_FORMAT = 'cadcraft-curtains';
export const CHOICES = ['curtain', 'blind', 'both', 'none'];
export const ENDS = ['floor', 'sill', 'below'];
export const FITS = ['inside', 'over'];
export const CURTAIN_DEFAULTS = Object.freeze({
  past: 150, above: 100, end: 'floor', below: 150, floorGap: 10, fullness: 2, fabricWidth: 1400, hem: 150, heading: 100, sideHem: 50,
  hookSpacing: 100, shareGap: 300, pair: false, blind: Object.freeze({ fit: 'inside', side: 50, top: 75, inset: 5 }),
});
/** The choice of a window with no entry: a curtain on a window, nothing on a door. */
export const choiceFor = (doc, win) => {
  const c = doc?.windows?.[win.key];
  return CHOICES.includes(c) ? c : (win.door ? 'none' : 'curtain');
};

const num = (v, lo, hi, zero = false) => (typeof v === 'number' && Number.isFinite(v) && (zero ? v >= lo : v > lo) && v <= hi ? v : null);
const plain = (o) => o && typeof o === 'object' && !Array.isArray(o);
const up = (x) => Math.ceil(x - 1e-9);   // a sum that lands on a whole number (1400 / 1400) must not round up for float noise
const LEN = 1e5;

export function cleanCurtainSettings(raw) {
  const r = plain(raw) ? raw : {}, d = CURTAIN_DEFAULTS, b = plain(r.blind) ? r.blind : {};
  const len = (k, zero = true) => num(r[k], 0, LEN, zero) ?? d[k];
  return {
    past: len('past'), above: len('above'), end: ENDS.includes(r.end) ? r.end : d.end, below: len('below'), floorGap: len('floorGap'),
    fullness: num(r.fullness, 0, 10) ?? d.fullness, fabricWidth: len('fabricWidth', false), hem: len('hem'), heading: len('heading'), sideHem: len('sideHem'),
    hookSpacing: len('hookSpacing', false), shareGap: len('shareGap'), pair: r.pair === true,
    blind: { fit: FITS.includes(b.fit) ? b.fit : d.blind.fit, side: num(b.side, 0, LEN, true) ?? d.blind.side, top: num(b.top, 0, LEN, true) ?? d.blind.top, inset: num(b.inset, 0, LEN, true) ?? d.blind.inset },
  };
}
export function emptyCurtains() { return { format: CURTAIN_FORMAT, version: 1, settings: cleanCurtainSettings({}), windows: {} }; }
export function cleanCurtains(raw) {
  const doc = emptyCurtains(), errors = [];
  if (!plain(raw)) return { doc, errors };
  if (raw.format !== undefined && raw.format !== CURTAIN_FORMAT) { errors.push({ code: 'format', at: 'format' }); return { doc, errors }; }
  doc.settings = cleanCurtainSettings(raw.settings);
  for (const [k, v] of Object.entries(plain(raw.windows) ? raw.windows : {})) {
    if (!k || k.length > 64) { errors.push({ code: 'window', at: String(k).slice(0, 40) }); continue; }
    if (!CHOICES.includes(v)) { errors.push({ code: 'choice', at: k }); continue; }
    doc.windows[k] = v;
  }
  return { doc, errors };
}

const sorted = (list) => [...list].sort((a, b) => a.offset - b.offset || a.width - b.width);
export function groupRods(windows, settings) {
  const s = cleanCurtainSettings(settings), out = [];
  for (const win of sorted(windows || [])) {
    const g = out[out.length - 1];
    if (g && win.offset - g.right < s.shareGap) { g.items.push(win); g.right = Math.max(g.right, win.offset + win.width); }
    else out.push({ items: [win], left: win.offset, right: win.offset + win.width });
  }
  for (const g of out) {
    g.rod = Math.round(g.right - g.left + 2 * s.past);
    g.top = Math.max(...g.items.map((w) => w.sill + w.height));
    g.sill = Math.min(...g.items.map((w) => w.sill));
  }
  return out;
}

export function curtainFor(winOrGroup, room, settings, panels = null) {
  const s = cleanCurtainSettings(settings), g = winOrGroup.items ? winOrGroup : groupRods([winOrGroup], s)[0];
  const rod = g.rod ?? Math.round(g.right - g.left + 2 * s.past);
  const n = panels ?? (s.pair ? 2 : 1);
  const top = g.top ?? g.sill + g.height, sill = g.sill;
  const rodHeight = Math.round(room?.height > 0 ? Math.min(room.height, top + s.above) : top + s.above);
  const hangsTo = Math.round(s.end === 'floor' ? s.floorGap : s.end === 'sill' ? sill : Math.max(0, sill - s.below));
  const drop = Math.max(0, rodHeight - hangsTo);
  let widths = Math.max(n, up((rod * s.fullness + 2 * s.sideHem * n) / s.fabricWidth));
  if (n > 1 && widths % n) widths += n - (widths % n);
  const cut = drop + s.hem + s.heading, tape = widths * s.fabricWidth;
  return { rod, width: rod, drop, hangsTo, rodHeight, widths, cut, fabric: widths * cut, tape, hooks: up(tape / s.hookSpacing) + n, panels: n };
}

export function blindFor(win, settings) {
  const b = cleanCurtainSettings(settings).blind;
  if (b.fit === 'over') return { width: Math.round(win.width + 2 * b.side), drop: Math.round(win.height + b.top) };
  return { width: Math.max(0, Math.round(win.width - 2 * b.inset)), drop: Math.round(win.height) };
}

/** One entry per rod and per blind. `rooms` are the host's room inputs (edges with openings { key, mark, offset, width, sill, height, door }). */
export function curtainRows(rooms, doc) {
  const s = cleanCurtainSettings(doc?.settings), out = [];
  for (const room of rooms) {
    for (const edge of room.edges || []) {
      const mine = (edge.openings || []).filter((o) => o.key);
      const want = (kinds) => mine.filter((o) => kinds.includes(choiceFor(doc, o)));
      for (const g of groupRods(want(['curtain', 'both']), s)) out.push({ room, kind: 'curtain', windows: g.items, curtain: curtainFor(g, room, s) });
      for (const o of sorted(want(['blind', 'both']))) out.push({ room, kind: 'blind', windows: [o], blind: blindFor(o, s) });
    }
  }
  return out;
}
