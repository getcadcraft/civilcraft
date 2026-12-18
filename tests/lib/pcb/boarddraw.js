/* SPDX-License-Identifier: Apache-2.0 */
/**
 * boarddraw.js — a board as neutral drawing entities, and back (0.12 EC.1). DOM-free. A host turns the entities into its own (CadCraft: lines,
 * polylines, circles and text on PCB- layers); the panel draws the same list as a picture.
 *
 *   boardEnts(board, opts) → [{ type: 'poly', layer, pts, closed } | { type: 'circle', layer, c, r } | { type: 'line', layer, a, b, w? } | { type: 'text', layer, at, h, s, rot? }]
 *   LAYERS                 → { name: { color (drawing colour index), ink (picture colour) } }
 *   readBack(board, found) → moves parts to where their reference text now is and takes a new outline: the way a board edited in the drawing comes
 *                            back. found = { refs: [{ s, at, rot }], outline: [[x, y] …] | null }
 * One reference text per part sits at the part's origin: it is the handle. Move a part's shapes together with its reference, read back, and the
 * part is there; its old tracks are taken off (they no longer reach it) and the board wants routing again.
 */
import { gap, flattenPath, outlinePathOf, roundedOutline } from './geom.js';
import { connectivity } from './drc.js';
export const LAYERS = { 'PCB-OUTLINE': { color: 2, ink: '#c58a00' }, 'PCB-TOP': { color: 1, ink: '#c0392b' }, 'PCB-BOTTOM': { color: 5, ink: '#2f6fd8' }, 'PCB-INNER': { color: 3, ink: '#2e7d32' }, 'PCB-PADS': { color: 6, ink: '#b0489b' }, 'PCB-HOLES': { color: 7, ink: 'currentColor' },
  'PCB-COURTYARD': { color: 8, ink: '#888888' }, 'PCB-REF': { color: 7, ink: 'currentColor' }, 'PCB-KEEPOUT': { color: 30, ink: '#d9822b' }, 'PCB-PANEL': { color: 4, ink: '#3aa7c9' }, 'PCB-RATS': { color: 9, ink: '#999999' } };
const copperLayer = (board, l) => (l === board.layers[0] ? 'PCB-TOP' : l === board.layers[board.layers.length - 1] ? 'PCB-BOTTOM' : 'PCB-INNER');
const ring = (c, r, n = 24) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(2 * Math.PI * i / n), c[1] + r * Math.sin(2 * Math.PI * i / n)]);

export function boardEnts(board, { refs = true, courtyards = true, refHeight = 0.8, rats = true } = {}) {
  const out = [];
  const path = outlinePathOf(board);   // curved edges: pictures use the polygon, a host that draws arcs uses the path [x, y, bulge]
  out.push({ type: 'poly', layer: 'PCB-OUTLINE', pts: board.outline.map((p) => p.slice()), closed: true, ...(path ? { path: path.map((v) => v.slice()) } : {}) });
  for (const k of board.keepouts || []) out.push({ type: 'poly', layer: 'PCB-KEEPOUT', pts: k.poly.map((p) => p.slice()), closed: true });
  for (const z of board.zones) out.push({ type: 'poly', layer: copperLayer(board, z.layer), pts: z.poly.map((p) => p.slice()), closed: true });
  for (const t of board.tracks) for (let i = 1; i < t.pts.length; i++) out.push({ type: 'line', layer: copperLayer(board, t.layer), a: t.pts[i - 1].slice(), b: t.pts[i].slice(), w: t.width, net: t.net });
  for (const v of board.vias) { out.push({ type: 'circle', layer: 'PCB-PADS', c: [v.x, v.y], r: v.dia / 2 }); out.push({ type: 'circle', layer: 'PCB-HOLES', c: [v.x, v.y], r: v.drill / 2 }); }
  for (const p of board.parts) {
    for (const pad of p.pads) {
      const w = board.padWorld(p, pad);
      if (w.prim.k === 'poly') out.push({ type: 'poly', layer: 'PCB-PADS', pts: w.prim.r > 0 ? roundedOutline(w.prim.pts, w.prim.r) : w.prim.pts.map((q) => q.slice()), closed: true, side: p.side });
      else if (w.prim.a[0] === w.prim.b[0] && w.prim.a[1] === w.prim.b[1]) out.push({ type: 'circle', layer: 'PCB-PADS', c: w.prim.a.slice(), r: w.prim.r, side: p.side });
      else { const a = w.prim.a, b = w.prim.b, r = w.prim.r, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), pts = []; for (let i = 0; i <= 8; i++) { const t = ang - Math.PI / 2 + Math.PI * i / 8; pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = ang + Math.PI / 2 + Math.PI * i / 8; pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); } out.push({ type: 'poly', layer: 'PCB-PADS', pts, closed: true, side: p.side }); }
      if (pad.drill > 0) out.push({ type: 'circle', layer: 'PCB-HOLES', c: [w.x, w.y], r: pad.drill / 2 });
    }
    if (courtyards) out.push({ type: 'poly', layer: 'PCB-COURTYARD', pts: board.courtyardWorld(p), closed: true });
    if (refs) out.push({ type: 'text', layer: 'PCB-REF', at: [p.x, p.y], h: refHeight, s: p.ref, rot: p.rot });
  }
  for (const h of board.holes) out.push({ type: 'circle', layer: 'PCB-HOLES', c: [h.x, h.y], r: h.drill / 2 });
  if (rats) for (const [a, b] of ratsnest(board)) out.push({ type: 'line', layer: 'PCB-RATS', a, b });
  return out;
}
/** One straight line for each connection copper has not made: the pieces of a net (pads joined by tracks, vias or pours count as one) are chained, each to its nearest. */
export function ratsnest(board) {
  const out = [], cn = connectivity(board), at = new Map(); for (const it of cn.items) if (it.kind === 'pad') at.set(it.id, [it.pad.x, it.pad.y]);
  for (const u of cn.unconnected) {
    // each piece still apart remembers its nearest place on what is joined so far (Prim), so a large net costs pads squared, not cubed
    const rest = u.groups.slice(1).map((g) => ({ g, d: Infinity, p: null, q: null }));
    let added = u.groups[0];
    while (rest.length) {
      for (const r of rest) for (const a of added) { const p = at.get(a); for (const b of r.g) { const q = at.get(b), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < r.d) { r.d = d; r.p = p; r.q = q; } } }
      let k = 0; for (let i = 1; i < rest.length; i++) if (rest[i].d < rest[k].d) k = i;
      const next = rest.splice(k, 1)[0]; out.push([next.p, next.q]); added = next.g;
    }
  }
  return out;
}
/** Lines of a panel (panelize.js result) to draw over the panel's board. */
export function panelEnts(result) {
  const out = []; for (const i of result.instances) out.push({ type: 'poly', layer: 'PCB-PANEL', pts: i.outline.map((p) => p.slice()), closed: true });
  for (const l of result.scores) out.push({ type: 'line', layer: 'PCB-PANEL', a: l[0], b: l[1] });
  for (const l of result.routes) out.push({ type: 'line', layer: 'PCB-PANEL', a: l[0], b: l[l.length - 1], w: result.opts.slot });
  return out;
}
export function extentOf(ents) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const g = (p, r = 0) => { x0 = Math.min(x0, p[0] - r); y0 = Math.min(y0, p[1] - r); x1 = Math.max(x1, p[0] + r); y1 = Math.max(y1, p[1] + r); };
  for (const e of ents) { if (e.type === 'poly') e.pts.forEach((p) => g(p)); else if (e.type === 'circle') g(e.c, e.r); else if (e.type === 'line') { g(e.a); g(e.b); } else if (e.type === 'text') g(e.at); }
  return [x0, y0, x1, y1];
}

/**
 * Bring an edited drawing back. found.refs: every reference text read from the drawing ({ s, at: [x, y] in mm, rot in degrees }); found.outline: the
 * closed outline read from the drawing or null. → { moved: [ref], turned: [ref], missing: [ref] (on the board, not in the drawing: left where they
 * were), unknown: [text] (in the drawing, not on the board), outline: boolean, tracksRemoved, viasRemoved }
 * A part that moved or turned loses nothing but its position; every track and via of a net that touches a moved part is removed, because the copper
 * no longer ends on its pads, and so is any other net whose copper now comes within the clearance of the part's pads. Locked parts are moved too: the person moved them on purpose.
 */
export function readBack(board, found, { tol = 1e-4 } = {}) {
  const res = { moved: [], turned: [], missing: [], unknown: [], outline: false, tracksRemoved: 0, viasRemoved: 0 }, seen = new Set(), nets = new Set();
  for (const r of found.refs || []) {
    const p = board.part(String(r.s)); if (!p) { res.unknown.push(String(r.s).slice(0, 20)); continue; } if (seen.has(p.ref)) continue; seen.add(p.ref);
    const rot = Number.isFinite(r.rot) ? ((r.rot % 360) + 360) % 360 : p.rot, was = ((p.rot % 360) + 360) % 360, mv = Math.hypot(r.at[0] - p.x, r.at[1] - p.y) > tol, tn = Math.abs(rot - was) > 1e-6 && Math.abs(Math.abs(rot - was) - 360) > 1e-6;
    if (mv) { p.x = r.at[0]; p.y = r.at[1]; res.moved.push(p.ref); } if (tn) { p.rot = rot; res.turned.push(p.ref); }
    if (mv || tn) for (const n of Object.values(p.padNets)) if (n) nets.add(n);
  }
  for (const p of board.parts) if (!seen.has(p.ref)) res.missing.push(p.ref);
  // copper of other nets that now runs into a moved part's pads goes too (it would short or crowd them): the whole net, so it can be routed afresh
  const movedRefs = new Set([...res.moved, ...res.turned]), cl = board.rules.clearance;
  if (movedRefs.size) { const pads = board.items().filter((i) => i.kind === 'pad' && movedRefs.has(i.ref)); for (const it of board.items()) { if ((it.kind !== 'track' && it.kind !== 'via') || nets.has(it.net)) continue; if (pads.some((p) => p.net !== it.net && p.layers.some((l) => it.layers.includes(l)) && gap(p.prim, it.prim) < cl - 1e-9)) nets.add(it.net); } }
  if (nets.size) { const t0 = board.tracks.length, v0 = board.vias.length; board.tracks = board.tracks.filter((t) => !nets.has(t.net)); board.vias = board.vias.filter((v) => !nets.has(v.net)); res.tracksRemoved = t0 - board.tracks.length; res.viasRemoved = v0 - board.vias.length; }
  const curved = Array.isArray(found.outlinePath) && found.outlinePath.length >= 2 && found.outlinePath.some((v) => v[2]) ? found.outlinePath : null;
  const outline = curved ? flattenPath(curved) : found.outline;
  if (Array.isArray(outline) && outline.length >= 3) {
    const same = outline.length === board.outline.length && outline.every((p, i) => Math.hypot(p[0] - board.outline[i][0], p[1] - board.outline[i][1]) <= tol) && !!curved === !!outlinePathOf(board);
    if (!same) { if (curved) board.setOutlinePath(curved); else { board.outline = outline.map((p) => [+p[0], +p[1]]); board.outlinePath = null; } res.outline = true; }
  }
  return res;
}

