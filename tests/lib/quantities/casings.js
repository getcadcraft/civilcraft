/* SPDX-License-Identifier: Apache-2.0 */
/**
 * casings.js — door (and window) casings by length, the stock pieces to buy and the jamb extensions (0.14 MW.220). Host-free, no
 * DOM, no imports; one length unit in and the same out (BimCraft: mm). Canonical in lib/quantities/, copied by
 * `node tools/quantities/sync.mjs`.
 *
 *   settings { width (of the casing), stock (the length it is sold in), frame (the depth of a door or window frame), windows: bool }
 *       kept on the finishes document as `casings`, written only when casings are counted. The start values are ours, not a
 *       standard or a maker's figure: check them against what is bought.
 *   cleanCasings(raw) → settings | null
 *   casingsOf(openings, settings) → { rows, length, cuts, pieces, jambLength }
 *       openings = [{ id, kind: 'door' | 'window', width, height, wall: thickness, exterior: bool, frame? (the opening's own frame
 *       depth, when the model has one; it wins over the typed depth) }…]; windows are left out unless settings.windows.
 *       rows = [{ id, kind, sides, length, cuts: [length…], jamb: { length, width } | null }…]
 *   stockPieces(cuts, stock) → how many stock lengths the cuts come out of
 *
 * MEASURED: casing on one face of the wall = 2 × height + width + 2 × casing width (the head and two legs, along the middle of the
 * casing, with its mitres). A wall that is not an outer wall is cased on both faces, an outer wall on the inside only. The bottom of
 * a window (its sill) is not counted. Each face is cut as three pieces at the long point of the mitre (legs: height + casing width;
 * head: width + 2 × casing width), fitted longest first into stock lengths; a piece longer than the stock is joined from whole
 * lengths and its rest is cut like any other piece; the saw's own width is not taken off. Jamb extension: where the wall is thicker
 * than the frame, 2 × height + width long and the difference wide.
 */
export const CASING_DEFAULTS = Object.freeze({ width: 60, stock: 2400, frame: 115, windows: false });
const inRange = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

export function cleanCasings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const width = raw.width ?? CASING_DEFAULTS.width, stock = raw.stock ?? CASING_DEFAULTS.stock, frame = raw.frame ?? CASING_DEFAULTS.frame;
  if (!inRange(width, 1, 1000) || !inRange(stock, 100, 30000) || !inRange(frame, 1, 2000)) return null;
  return { width, stock, frame, windows: raw.windows === true };
}

export function stockPieces(cuts, stock) {
  if (!(stock > 0)) return 0;
  const eps = 1e-6 * stock;
  let joined = 0;
  const list = [];
  for (const c of cuts) {
    if (!(c > eps)) continue;
    let rest = c;
    while (rest > stock + eps) { joined++; rest -= stock; }
    list.push(rest);
  }
  list.sort((a, b) => b - a);
  const room = [];
  for (const c of list) {
    const i = room.findIndex((r) => r + eps >= c);
    if (i < 0) room.push(stock - c); else room[i] -= c;
  }
  return joined + room.length;
}

export function casingsOf(openings, settings) {
  const S = cleanCasings(settings);
  const none = { rows: [], length: 0, cuts: [], pieces: 0, jambLength: 0 };
  if (!S) return none;
  const rows = [], cuts = [];
  for (const o of openings || []) {
    if (!(o.kind === 'door' || (o.kind === 'window' && S.windows)) || !(o.width > 0) || !(o.height > 0)) continue;
    const sides = o.exterior ? 1 : 2, mine = [];
    for (let i = 0; i < sides; i++) mine.push(o.height + S.width, o.height + S.width, o.width + 2 * S.width);
    const depth = o.frame > 0 ? o.frame : S.frame;
    const over = (o.wall || 0) - depth;
    rows.push({ id: o.id, kind: o.kind, sides, length: sides * (2 * o.height + o.width + 2 * S.width), cuts: mine,
      jamb: over > 0.5 ? { length: 2 * o.height + o.width, width: over } : null });
    cuts.push(...mine);
  }
  return { rows, cuts, length: rows.reduce((s, r) => s + r.length, 0), pieces: stockPieces(cuts, S.stock), jambLength: rows.reduce((s, r) => s + (r.jamb?.length || 0), 0) };
}
