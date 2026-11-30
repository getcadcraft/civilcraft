/* SPDX-License-Identifier: Apache-2.0 */
/**
 * clearance.js — the enclosure against the board and the heights of its parts (0.12 EC.4.2). DOM-free.
 *
 * The enclosure is the person's description of the space inside it, in the board's own coordinates (mm, board top face at z = 0, z up; the bottom face is
 * at z = -thickness):
 *   inner      the inside wall outline, a polygon (or { x0, y0, x1, y1 })
 *   roof       inside height above the board's top face (the lid's underside), mm; 0 or missing = not checked
 *   floor      inside depth below the board's bottom face (the base's top), mm; 0 or missing = not checked
 *   lidClear   the gap wanted between the tallest thing and the lid (default 0.5 mm); floorClear likewise (default 0.5 mm)
 *   wallClear  the gap wanted in plan between a part and an inside wall (default 0.5 mm)
 *   bosses     solid things in the way: [{ id, poly, z0, z1, clear? }] with z measured like the board (z0 < z1; above the top face are positive);
 *              a part collides when its plan shape comes within `clear` (default wallClear) of the boss polygon and their z ranges overlap
 *   openings   places where a part may reach through the wall: [{ id, poly }] (a connector in a cut-out); a part whose courtyard touches an opening is not
 *              held to wallClear against the wall, only against bosses
 *   extras     heights added on top of a part (a heat sink): { ref: { top: mm above the board face } } (top side) — so the sink's fins count
 * Part heights are the board's `height` (a part with none is given the 2 mm stand-in of enclosure.js and says so). Keep-outs of the board are not part of this check
 * (fabChecks has them). The result is a list of findings in the Problems shape plus a table of every part with its margins, so the person sees the tight spots, not
 * only the failures. An aid: the enclosure model is as good as the numbers typed for it.
 */
import { polyPolyDist, pointInPoly, segSegDist, pointSegDist, polyEdges, bbox } from './geom.js';
import { problem } from './board.js';
import { partHeight } from './enclosure.js';
import { msg as say } from './messages.js';

const box = (b) => (b && b.inner && !Array.isArray(b.inner) ? [[b.inner.x0, b.inner.y0], [b.inner.x1, b.inner.y0], [b.inner.x1, b.inner.y1], [b.inner.x0, b.inner.y1]] : b && b.inner);
/** Untrusted enclosure → { enclosure, problems }. */
export function cleanEnclosure(raw = {}) {
  const problems = [], num = (v, d) => (Number.isFinite(+v) && v !== '' && v !== null ? +v : d), pt = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]);
  let inner = box(raw); inner = Array.isArray(inner) && inner.length >= 3 && inner.every(pt) ? inner.map((p) => [+p[0], +p[1]]) : null;
  if (!inner) problems.push({ code: 'enc.inner' });
  const polys = (list, withZ) => (Array.isArray(list) ? list.filter((o) => o && Array.isArray(o.poly) && o.poly.length >= 3 && o.poly.every(pt)).map((o, i) => ({ id: String(o.id || (withZ ? 'boss' : 'opening') + (i + 1)).slice(0, 40), poly: o.poly.map((p) => [+p[0], +p[1]]), ...(withZ ? { z0: num(o.z0, 0), z1: num(o.z1, 0), clear: o.clear === undefined || o.clear === '' ? undefined : Math.max(0, num(o.clear, 0)) } : {}) })) : []);
  const bosses = polys(raw.bosses, true).filter((b) => b.z1 > b.z0);
  const extras = {}; if (raw.extras && typeof raw.extras === 'object') for (const [k, v] of Object.entries(raw.extras)) if (v && Number.isFinite(+v.top) && +v.top > 0) extras[k] = { top: +v.top };
  return { enclosure: { inner, roof: Math.max(0, num(raw.roof, 0)), floor: Math.max(0, num(raw.floor, 0)), lidClear: Math.max(0, num(raw.lidClear, 0.5)), floorClear: Math.max(0, num(raw.floorClear, 0.5)), wallClear: Math.max(0, num(raw.wallClear, 0.5)), bosses, openings: polys(raw.openings, false), extras }, problems };
}

/** → { problems, table: [{ ref, side, h, top, lid, floor, wall, boss }], tightest, ok } */
export function checkEnclosure(board, rawEnclosure) {
  const { enclosure: E, problems: bad } = cleanEnclosure(rawEnclosure), out = bad.map((p) => ({ ...problem('clear.' + p.code.replace(/^enc\./, ''), say('boardlink.m.clearance.the_enclosure_needs_an_inside')), rule: p.code })), table = [];
  if (!E.inner) return { problems: out, table, tightest: null, ok: false };
  const t = board.thickness, inner = E.inner, stand = [];
  // the board itself inside the walls
  // signed gap between a polygon and the inside wall: the shortest distance from its edges to the wall's edges, negative when it pokes out
  const edgeGap = (poly) => { let d = Infinity; for (const [a, b] of polyEdges(poly)) for (const [c, e] of polyEdges(inner)) d = Math.min(d, segSegDist(a, b, c, e)); const out = poly.filter((p) => !pointInPoly(p, inner)); if (!out.length) return d; return -Math.max(1e-6, ...out.map((p) => Math.min(...polyEdges(inner).map(([c, e]) => pointSegDist(p, c, e))))); };
  const bGap = edgeGap(board.outline);
  if (bGap < -1e-9) out.push({ ...problem('clear.board', say('boardlink.m.clearance.the_board_outline_reaches_mm', { bGap: (-bGap).toFixed(2) }), { severity: 'error' }), rule: 'board-outside', found: -bGap });
  else if (bGap < E.wallClear - 1e-9) out.push({ ...problem('clear.board-wall', say('boardlink.m.clearance.the_board_comes_within_mm', { bGap: bGap.toFixed(2), wallClear: E.wallClear }), { severity: 'warning' }), rule: 'board-wall', found: bGap, req: E.wallClear });
  for (const part of board.parts) {
    const { h, placeholder } = partHeight(part); if (placeholder) stand.push(part.ref);
    const cy = board.courtyardWorld(part), ex = E.extras[part.ref], top = part.side === 'bottom' ? h : Math.max(h, ex ? ex.top : 0);
    const row = { ref: part.ref, side: part.side === 'bottom' ? 'bottom' : 'top', h, top, lid: null, floor: null, wall: null, boss: null, placeholder };
    // height against the lid / the floor
    if (part.side !== 'bottom' && E.roof > 0) { row.lid = E.roof - top; if (row.lid < E.lidClear - 1e-9) out.push({ ...problem('clear.lid', say(row.lid < 0 ? 'boardlink.m.clearance.lid_through' : 'boardlink.m.clearance.lid_short', { ref: part.ref, top: top.toFixed(2), roof: E.roof, lidClear: E.lidClear, by: row.lid < 0 ? (-row.lid).toFixed(2) : (E.lidClear - row.lid).toFixed(2) }), { severity: row.lid < 0 ? 'error' : 'warning', ref: part.ref }), rule: 'lid', ref: part.ref, found: row.lid, req: E.lidClear }); }
    if (part.side === 'bottom' && E.floor > 0) { row.floor = E.floor - top; if (row.floor < E.floorClear - 1e-9) out.push({ ...problem('clear.floor', say('boardlink.m.clearance.hangs_mm_below_the_board', { ref: part.ref, top: top.toFixed(2), floor: E.floor, floorClear: E.floorClear }), { severity: row.floor < 0 ? 'error' : 'warning', ref: part.ref }), rule: 'floor', ref: part.ref, found: row.floor, req: E.floorClear }); }
    // plan distance to the wall (unless the part reaches through an opening)
    const thruOpening = E.openings.some((o) => polyPolyDist(cy, o.poly) <= 1e-9);
    const g = edgeGap(cy); row.wall = g; row.opening = thruOpening;
    if (!thruOpening) { if (g < -1e-9) out.push({ ...problem('clear.wall-out', say('boardlink.m.clearance.reaches_mm_into_the_wall', { ref: part.ref, g: (-g).toFixed(2) }), { severity: 'error', ref: part.ref }), rule: 'wall', ref: part.ref, found: g, req: E.wallClear }); else if (g < E.wallClear - 1e-9) out.push({ ...problem('clear.wall', say('boardlink.m.clearance.is_mm_from_the_wall', { ref: part.ref, g: g.toFixed(2), wallClear: E.wallClear }), { severity: 'warning', ref: part.ref }), rule: 'wall', ref: part.ref, found: g, req: E.wallClear }); }
    // bosses and ribs
    const z0 = part.side === 'bottom' ? -t - top : 0, z1 = part.side === 'bottom' ? -t : top;
    for (const b of E.bosses) {
      if (!(b.z0 < z1 && b.z1 > z0)) continue;
      const d = polyPolyDist(cy, b.poly), need = b.clear ?? E.wallClear; row.boss = row.boss === null ? d : Math.min(row.boss, d);
      if (d < need - 1e-9) out.push({ ...problem('clear.boss', say('boardlink.m.clearance.is_mm_from_z_to', { ref: part.ref, d: d.toFixed(2), id: b.id, z0: b.z0, z1: b.z1, need }), { severity: d <= 1e-9 ? 'error' : 'warning', ref: part.ref }), rule: 'boss', ref: part.ref, objects: [part.ref, b.id], found: d, req: need });
    }
    table.push(row);
  }
  if (stand.length) out.push({ ...problem('clear.stand-in', stand.length + ' part(s) have no height and are checked as 2 mm tall: ' + stand.slice(0, 8).join(', ') + '.', { severity: 'info' }), rule: 'stand-in' });
  // the tightest margin of all
  let tight = null; for (const r of table) for (const [k, v] of [['lid', r.lid], ['floor', r.floor], ['wall', r.opening ? null : r.wall], ['boss', r.boss]]) if (v !== null && (tight === null || v < tight.margin)) tight = { ref: r.ref, kind: k, margin: v };
  return { problems: out, table, tightest: tight, ok: !out.some((p) => p.severity === 'error') && !out.some((p) => p.severity === 'warning'), bbox: bbox(inner) };
}
