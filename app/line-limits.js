/* SPDX-License-Identifier: Apache-2.0 */
/**
 * line-limits.js — places on a line that are kept by a rule, not by a stored station (0.17, s-3311). No imports, no DOM.
 *
 *   place = 'start' | 'end'                                     the line's own ends
 *         | { sta }                                             a station of the line (an offset alignment: its own station)
 *         | { opp: [[curve return id, 'start'|'end'], …], pick: 'min'|'max' }   square across from the ends of curve returns; of several, the
 *                                                               lowest or highest station of the parent alignment; then d along the parent
 *         | { x: line id, near?: { x, y }, d? }                 where the line crosses another line (the crossing nearest `near`). With d (0 too): where
 *                                                               the PARENT alignment crosses it, then d along the parent (a turn bay's end)
 *   cleanPlace(o) → place | null
 *   cleanLimits({ from, to }) → { from?, to? } | null           the limits of a group's member or of an offset alignment (`lim`)
 *   cleanRuled({ a, b }) → { a?, b? } | null                    a feature line's ruled ends: { on: line id, at: place }
 */
const fin = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;
const lineId = (v) => (/^[a-z]+\d{1,16}$/.test(String(v)) ? String(v) : null);

export function cleanPlace(o) {
  if (o === 'start' || o === 'end') return o;
  if (!o || typeof o !== 'object') return null;
  if (fin(o.sta)) return { sta: o.sta };
  if (Array.isArray(o.opp)) {
    const opp = o.opp.slice(0, 8).filter((q) => Array.isArray(q) && /^rt\d{1,16}$/.test(String(q[0])) && (q[1] === 'start' || q[1] === 'end')).map((q) => [String(q[0]), q[1]]);
    return opp.length ? { opp, pick: o.pick === 'max' ? 'max' : 'min', ...(fin(o.d) ? { d: o.d } : {}) } : null;
  }
  const x = lineId(o.x);
  return x ? { x, ...(o.near && fin(o.near.x) && fin(o.near.y) ? { near: { x: o.near.x, y: o.near.y } } : {}), ...(fin(o.d) ? { d: o.d } : {}) } : null;
}
/** An offset alignment's table kept in step with a crossing: { x, near?, sta } = the table was written with the crossing at parent station `sta`. */
export function cleanTie(o) {
  const p = o && typeof o === 'object' ? cleanPlace({ x: o.x, near: o.near }) : null;
  return p && p.x && fin(o.sta) ? { ...p, sta: o.sta } : null;
}
export function cleanLimits(o) {
  if (!o || typeof o !== 'object') return null;
  const from = cleanPlace(o.from), to = cleanPlace(o.to);
  return from || to ? { ...(from ? { from } : {}), ...(to ? { to } : {}) } : null;
}
export function cleanRuled(o) {
  if (!o || typeof o !== 'object') return null;
  const end = (e) => { const on = e && typeof e === 'object' ? lineId(e.on) : null, at = on ? cleanPlace(e.at) : null; return at ? { on, at } : null; };
  const a = end(o.a), b = end(o.b);
  return a || b ? { ...(a ? { a } : {}), ...(b ? { b } : {}) } : null;
}
