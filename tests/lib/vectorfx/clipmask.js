/* SPDX-License-Identifier: Apache-2.0 */
/**
 * clipmask.js — clipping masks for any drawing app (lib/vectorfx, VX.6). Pure data and geometry: no DOM, no app objects.
 *
 * A clipping mask is one or more closed SHAPES that clip a set of MEMBERS. The mask is a record kept on the objects themselves
 * (extended data under the CadCraft APPID CADCRAFT_CLIP, the way groups are kept), so it follows copy, paste, undo, save and the
 * DXF / DWG round trip by itself:
 *
 *   e.xd.CADCRAFT_CLIP = [[1000, maskId], [1070, role], [1070, flags], …]     three rows per mask the object is in
 *   role: 0 = member (clipped), 1 = shape (clips, and is itself drawn only when flags bit 1 = "show shape")
 *
 * An object can be in several masks: a masked set inside another mask is a set whose shapes are also members of the outer mask.
 * Nesting is derived from that, not stored.
 *
 *   clipsOf(e) → [{ id, role: 'M'|'S', show }]      withClips(e, list)      setClip(e, id, role, show)     dropClip(e, id)
 *   newMaskId(taken?)                               a fresh id (CM + 7 letters / digits)
 *   planMasks(entities) → plan | null               how one level's objects fall into masks (null: no masks at all)
 *   plan.masks: Map id → { id, shapes:[e], members:[e], show, depth, parent: id|null, first: shapeEntity }
 *   plan.chain(e) → [mask]                          every valid mask the object is a member of, outer first
 *   plan.shapeOf(e) → [mask]                        valid masks the object is a shape of
 *   plan.level(e) → mask | null                     the innermost mask the object is a member of (where it is drawn)
 *   normalizeLoops(perObject) · pointInLoops(loops, x, y) · loopsPathD(loops, fmt?) · loopsBox(loops)
 */
export const CLIP_APP = 'CADCRAFT_CLIP';
export const MAX_DEPTH = 16;

export function clipsOf(e) {
  const rows = e && e.xd && e.xd[CLIP_APP];
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r[0] !== 1000 || typeof r[1] !== 'string' || !r[1]) continue;
    const role = Array.isArray(rows[i + 1]) && rows[i + 1][0] === 1070 ? rows[i + 1][1] : null;
    if (role !== 0 && role !== 1) continue;
    const fl = Array.isArray(rows[i + 2]) && rows[i + 2][0] === 1070 ? rows[i + 2][1] | 0 : 0;
    i += Array.isArray(rows[i + 2]) && rows[i + 2][0] === 1070 ? 2 : 1;
    if (!out.some((o) => o.id === r[1])) out.push({ id: r[1], role: role === 1 ? 'S' : 'M', show: !!(fl & 1) });
  }
  return out;
}
export function withClips(e, list) {
  const xd = { ...(e.xd || {}) };
  if (list.length) xd[CLIP_APP] = list.flatMap((c) => [[1000, String(c.id).slice(0, 60)], [1070, c.role === 'S' ? 1 : 0], [1070, c.show ? 1 : 0]]);
  else delete xd[CLIP_APP];
  const o = { ...e };
  if (Object.keys(xd).length) o.xd = xd; else delete o.xd;
  return o;
}
export const setClip = (e, id, role, show = false) => withClips(e, [...clipsOf(e).filter((c) => c.id !== id), { id, role, show: !!show }]);
export const dropClip = (e, id) => withClips(e, clipsOf(e).filter((c) => c.id !== id));
export function newMaskId(taken = new Set()) {
  const A = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (;;) {
    let s = 'CM';
    for (let i = 0; i < 7; i++) s += A[Math.floor(Math.random() * A.length)];
    if (!taken.has(s)) return s;
  }
}

/** Group the objects of one level (one space, or one block's contents) into masks. null when none of them is in a mask. */
export function planMasks(list) {
  let masks = null;
  for (const e of list) {
    if (!e.xd || !e.xd[CLIP_APP]) continue;
    for (const c of clipsOf(e)) {
      masks ||= new Map();
      let m = masks.get(c.id);
      if (!m) masks.set(c.id, (m = { id: c.id, shapes: [], members: [], show: false, depth: 0, parent: null, first: null }));
      if (c.role === 'S') { m.shapes.push(e); if (c.show) m.show = true; if (!m.first) m.first = e; } else m.members.push(e);
    }
  }
  if (!masks) return null;
  for (const [id, m] of [...masks]) if (!m.shapes.length) masks.delete(id);   // no shape: not a mask, its members draw as they are
  if (!masks.size) return null;
  // nesting: a mask whose shape is a member of another mask is inside it
  const inMask = new Map();   // entity (the object itself: the objects of a block have no ids) → [mask ids it is a member of]
  for (const m of masks.values()) for (const e of m.members) { let a = inMask.get(e); if (!a) inMask.set(e, (a = [])); a.push(m.id); }
  for (const m of masks.values()) {
    for (const s of m.shapes) {
      const outer = (inMask.get(s) || []).filter((x) => x !== m.id && masks.has(x));
      if (outer.length) { m.parent = outer.reduce((best, x) => (masks.get(x).members.length < masks.get(best).members.length ? x : best)); break; }   // the nearest one: the smallest set around this shape
    }
  }
  const depthOf = (m, seen = 0) => { if (!m.parent || seen > MAX_DEPTH) return 0; const p = masks.get(m.parent); return p ? 1 + depthOf(p, seen + 1) : 0; };
  for (const m of masks.values()) { m.depth = depthOf(m); if (m.depth > MAX_DEPTH) m.parent = null; }
  const chainOf = (e) => {
    const ids = e.xd && e.xd[CLIP_APP] ? (inMask.get(e) || []) : [];
    return ids.map((x) => masks.get(x)).filter(Boolean).sort((a, b) => a.depth - b.depth);
  };
  const shapeMap = new Map();
  for (const m of masks.values()) for (const s of m.shapes) { let a = shapeMap.get(s); if (!a) shapeMap.set(s, (a = [])); a.push(m); }
  return {
    masks,
    chain: chainOf,
    shapeOf: (e) => shapeMap.get(e) || [],
    level: (e) => { const c = chainOf(e); return c.length ? c[c.length - 1] : null; },
    isShape: (e) => shapeMap.has(e),
  };
}

// ---- loops ---------------------------------------------------------------------------------------------------------------
const area2 = (l) => { let a = 0; for (let i = 0, n = l.length; i + 1 < n; i += 2) { const j = (i + 2) % n; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return a; };
const reverse = (l) => { const o = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o; };
function evenOddIn(l, x, y) {
  let c = false;
  for (let i = 0, n = l.length, j = n - 2; i + 1 < n; j = i, i += 2) {
    const xi = l[i], yi = l[i + 1], xj = l[j], yj = l[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/**
 * perObject: for each shape object its loops (flat [x, y, …] rings). Loops inside an odd number of the object's other loops are holes.
 * → one list of rings oriented so that a NON-ZERO fill is the union of the shapes with their holes cut out.
 */
export function normalizeLoops(perObject) {
  const out = [];
  for (const loops of perObject) {
    const ls = (loops || []).filter((l) => l && l.length >= 6);
    for (let i = 0; i < ls.length; i++) {
      let depth = 0;
      for (let j = 0; j < ls.length; j++) if (j !== i && evenOddIn(ls[j], ls[i][0], ls[i][1]) && Math.abs(area2(ls[j])) > Math.abs(area2(ls[i]))) depth++;
      const ccw = area2(ls[i]) > 0;
      out.push((depth % 2 === 0) === ccw ? ls[i] : reverse(ls[i]));
    }
  }
  return out;
}
/** Non-zero winding test of rings from normalizeLoops. */
export function pointInLoops(loops, x, y) {
  let w = 0;
  for (const l of loops) {
    for (let i = 0, n = l.length; i + 1 < n; i += 2) {
      const j = (i + 2) % n, x0 = l[i], y0 = l[i + 1], x1 = l[j], y1 = l[j + 1];
      if (y0 <= y) { if (y1 > y && (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0) > 0) w++; }
      else if (y1 <= y && (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0) < 0) w--;
    }
  }
  return w !== 0;
}
export function loopsPathD(loops, f = (n) => +n.toFixed(4)) {
  return loops.filter((l) => l.length >= 6).map((l) => { let d = 'M' + f(l[0]) + ' ' + f(l[1]); for (let i = 2; i + 1 < l.length; i += 2) d += 'L' + f(l[i]) + ' ' + f(l[i + 1]); return d + 'Z'; }).join('');
}
export function loopsBox(loops) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const l of loops) for (let i = 0; i + 1 < l.length; i += 2) { if (l[i] < b.x0) b.x0 = l[i]; if (l[i] > b.x1) b.x1 = l[i]; if (l[i + 1] < b.y0) b.y0 = l[i + 1]; if (l[i + 1] > b.y1) b.y1 = l[i + 1]; }
  return b;
}
