/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rolls.js — wallpaper sold in rolls: the strips a room takes and a cutting plan roll by roll (0.13 MW.53). Host-free, no DOM,
 * lengths in the host's unit (BimCraft: mm). Canonical in lib/quantities/, copied by `node tools/quantities/sync.mjs`.
 *
 * A finish of kind 'sheet' may carry rolls: { width, length, repeat (0 = none), match: 'none' | 'straight' | 'half', trim }.
 *
 * THE RULE (stated in the schedule's note; it is deterministic):
 *   strips     the room's walls are walked from the start corner (the start edge, default the first), round the corners, in
 *              strips one roll wide: the strip's place is the stretch [k × width, (k + 1) × width] of the walk. Walls that
 *              another finish takes whole (a zone covering the full height) end the walk; a new walk starts after them.
 *              The last strip of a walk is counted whole. A strip is as long as the height the finish covers plus the trim.
 *   openings   a strip lying wholly within a door is one short piece above it (room height − door head + trim); wholly within a
 *              window, two pieces: above it and below it to the sill (sill + trim). A strip only partly meeting an opening,
 *              or running round a corner, is full length. Where a zone covers part of the wall's height, the strip is cut to
 *              the height it leaves and no opening shortens it.
 *   matching   a full strip starts on a roll at the next mark that fits the pattern: any point (repeat 0 or match none), a
 *              multiple of the repeat (straight), or, for half-drop, a multiple of the repeat for even strips and a multiple
 *              plus half a repeat for odd strips (strips are counted from 0 along each room's walk).
 *   cutting    full strips are cut first, in wall order, each from the roll in use, and a new roll is opened when the next one
 *              does not fit. Then every short piece in the same order is tried in what is left at the end of the earlier
 *              rolls, from the first roll on, at a mark of its strip's kind; if none fits it opens a new roll.
 *   count      rolls = rolls opened; used = the pieces' lengths; waste = rolls × roll length − used.
 *
 *   stripsFor(room, finish, { startEdge = 0, zones = [] }) → { strips: [{ col, room, wall, kind: 'full' | 'above' | 'below', length, phase }], columns, short }
 *       room = { key, height, edges: [{ wall, length, height?, openings: [{ offset, width, sill, height, door }] }] };
 *       zones = the room's wall zones [{ from, to, walls? }] (another finish takes those bands)
 *   cutPlan(strips, rolls) → { ok: true, rolls: [{ n, pieces: [{ strip, label, room, wall, kind, length, at }], left }], count, used, waste, wastePct }
 *                           | { ok: false, error: { code: 'roll_short', need, have } }
 *   cleanRolls(raw) → rolls | null
 */
export const MATCHES = ['none', 'straight', 'half'];
const EPS = 1e-6;
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pos = (v, max = 1e7) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max;
const zeroPos = (v, max = 1e7) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;

/** A roll's description as the document keeps it, or null when it is not one. */
export function cleanRolls(r) {
  if (!plain(r) || !pos(r.width, 1e5) || !pos(r.length, 1e8)) return null;
  const match = r.match === undefined ? 'none' : r.match;
  if (!MATCHES.includes(match) || !zeroPos(r.repeat ?? 0, 1e5) || !zeroPos(r.trim ?? 0, 1e5)) return null;
  return { width: r.width, length: r.length, repeat: r.repeat ?? 0, match, trim: r.trim ?? 0 };
}

/** The height a wall keeps free of the zones' bands: the room's own finish covers this much. */
function freeHeight(H, bands) {
  const list = bands.map(([a, b]) => [Math.max(0, a), Math.min(H, b)]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  let covered = 0, end = 0;
  for (const [a, b] of list) { const from = Math.max(a, end); if (b > from) { covered += b - from; end = b; } }
  return Math.max(0, H - covered);
}

export function stripsFor(room, finish, { startEdge = 0, zones = [] } = {}) {
  const rolls = finish?.rolls;
  const out = { strips: [], columns: 0, short: 0 };
  const edges = room?.edges || [];
  if (!rolls || !edges.length) return out;
  const n = edges.length, first = Number.isInteger(startEdge) && startEdge > 0 && startEdge < n ? startEdge : 0;
  // each edge in walk order: its height, what is free of zones, and whether the finish is on it at all
  const walk = [];
  for (let i = 0; i < n; i++) {
    const e = edges[(first + i) % n];
    const H = e.height > 0 ? Math.min(room.height, e.height) : room.height;
    if (!(e.length > 0) || !(H > 0)) { walk.push({ e, H: 0, free: 0 }); continue; }
    const mine = zones.filter((z) => !z.walls || (e.wall !== null && e.wall !== undefined && z.walls.includes(e.wall)));
    const free = freeHeight(H, mine.map((z) => [z.from || 0, z.to]));
    walk.push({ e, H, free, partial: free < H - EPS });
  }
  let col = 0, i = 0;
  while (i < walk.length) {
    if (!(walk[i].free > EPS)) { i++; continue; }
    let j = i, total = 0;
    const spans = [];
    while (j < walk.length && walk[j].free > EPS) { spans.push({ w: walk[j], from: total, to: total + walk[j].e.length }); total += walk[j].e.length; j++; }
    const count = Math.max(1, Math.ceil(total / rolls.width - EPS));
    for (let k = 0; k < count; k++) {
      const s0 = k * rolls.width, s1 = Math.min(total, (k + 1) * rolls.width);
      const sp = spans.find((x) => s0 >= x.from - EPS && s0 < x.to - EPS) || spans[spans.length - 1];
      const base = { col, room: room.key, wall: sp.w.e.wall ?? null, phase: rolls.match === 'half' && col % 2 === 1 ? 1 : 0 };
      col++;
      const full = () => out.strips.push({ ...base, kind: 'full', length: sp.w.free + rolls.trim });
      if (sp.w.partial || s1 > sp.to + EPS) { full(); continue; }
      const within = (o) => s0 >= sp.from + o.offset - EPS && s1 <= sp.from + o.offset + o.width + EPS;
      const hit = (sp.w.e.openings || []).find(within);
      if (!hit) { full(); continue; }
      const above = sp.w.H - ((hit.sill || 0) + hit.height), below = hit.door ? 0 : (hit.sill || 0);
      if (above > EPS) out.strips.push({ ...base, kind: 'above', length: above + rolls.trim });
      if (below > EPS) out.strips.push({ ...base, kind: 'below', length: below + rolls.trim });
    }
    i = j;
  }
  out.columns = col;
  out.short = out.strips.filter((s) => s.kind !== 'full').length;
  return out;
}

export function cutPlan(strips, rolls) {
  const L = rolls.length, rep = rolls.match === 'none' ? 0 : (rolls.repeat || 0);
  const need = Math.max(0, ...strips.map((s) => s.length));
  if (need > L + EPS) return { ok: false, error: { code: 'roll_short', need, have: L } };
  const list = [];
  const markOf = (cursor, strip) => {
    if (!(rep > 0)) return cursor;
    const phase = rolls.match === 'half' && strip.phase ? rep / 2 : 0;
    return phase + Math.max(0, Math.ceil((cursor - phase) / rep - EPS)) * rep;
  };
  const open = () => { const r = { n: list.length + 1, pieces: [], cursor: 0 }; list.push(r); return r; };
  const put = (r, s, at) => { r.pieces.push({ strip: s.col, label: String(s.col + 1) + (s.kind === 'above' ? ' ↑' : s.kind === 'below' ? ' ↓' : ''), room: s.room, wall: s.wall, kind: s.kind, length: s.length, at }); r.cursor = at + s.length; };
  const fits = (r, s) => { const at = markOf(r.cursor, s); return at + s.length <= L + EPS ? at : null; };
  for (const s of strips.filter((x) => x.kind === 'full')) {
    let r = list[list.length - 1] || open(), at = fits(r, s);
    if (at === null) { r = open(); at = fits(r, s); }
    put(r, s, at);
  }
  for (const s of strips.filter((x) => x.kind !== 'full')) {
    let done = false;
    for (const r of list) { const at = fits(r, s); if (at !== null) { put(r, s, at); done = true; break; } }
    if (!done) { const r = open(); put(r, s, fits(r, s)); }
  }
  const used = strips.reduce((a, s) => a + s.length, 0), total = list.length * L;
  return { ok: true, rolls: list.map(({ n, pieces, cursor }) => ({ n, pieces, left: L - cursor })), count: list.length, used, waste: total - used, wastePct: total > 0 ? (total - used) / total * 100 : 0 };
}
