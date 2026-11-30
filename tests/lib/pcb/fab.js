/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fab.js — manufacturing checks on a board (0.12 EC.1): can a board house make it? DOM-free.
 *
 * The limits are the PERSON'S, read from their board house's published capability sheet. EXAMPLE_CAPABILITY holds round example numbers so the checks
 * can run; they are not any maker's limits and not from a standard. Every finding is a Problems-shape problem with the rule, what was found and
 * what is required, like drc.js. A passed check is an aid, not an approval: the board house's own check decides.
 *
 * Checks: copper clearance, track width, ring round a hole, drill size, hole to hole, copper and holes to the board edge (drc.js with these limits);
 * drill to copper (a hole wall too near copper it does not belong to); the solder-mask web between two pad openings (a sliver that will not hold, or
 * openings that merge); a same-net copper gap too narrow to etch; an acute corner in a track (an etchant trap); the hole aspect ratio; and the
 * keep-outs of the board (a part in a place keep-out or taller than it allows, copper in a route keep-out, a via in a via keep-out).
 */
import { gap, primBox, pointPrimDist, pointInPoly, polyPolyDist, segPolyDist, dist } from './geom.js';
import { problem } from './board.js';
import { drc } from './drc.js';
import { msg as say } from './messages.js';

export const EXAMPLE_CAPABILITY = { minClearance: 0.15, minTrack: 0.15, minDrill: 0.25, minAnnular: 0.13, holeToHole: 0.25, holeToCopper: 0.2, edgeClearance: 0.3, minMaskWeb: 0.1, maskMargin: 0.05, minCopperGap: 0.1, maxAspect: 8, example: true };
export const CAPABILITY_KEYS = ['minClearance', 'minTrack', 'minDrill', 'minAnnular', 'holeToHole', 'holeToCopper', 'edgeClearance', 'minMaskWeb', 'maskMargin', 'minCopperGap', 'maxAspect'];
/** Untrusted capability numbers over the examples. → { cap, problems: [{ code, key }] } */
export function cleanCapability(raw = {}) {
  const cap = { ...EXAMPLE_CAPABILITY }, problems = []; let own = 0;
  for (const k of CAPABILITY_KEYS) { if (raw[k] === undefined || raw[k] === '' || raw[k] === null) continue; const v = Number(raw[k]); if (Number.isFinite(v) && v >= 0 && v <= 1000) { cap[k] = v; own++; } else problems.push({ code: 'fab.cap', key: k }); }
  cap.example = own < CAPABILITY_KEYS.length; cap.own = own; return { cap, problems };
}

const pairsNear = (items, reach, fn) => {   // a bucket grid, like drc.js: every pair whose boxes come within `reach`
  const cell = Math.max(reach * 4, 2), map = new Map();
  items.forEach((it, n) => { it.n = n; const b = it.box; for (let x = Math.floor((b[0] - reach) / cell); x <= Math.floor((b[2] + reach) / cell); x++) for (let y = Math.floor((b[1] - reach) / cell); y <= Math.floor((b[3] + reach) / cell); y++) { const k = x + ',' + y; let l = map.get(k); if (!l) map.set(k, l = []); l.push(it); } });
  const seen = new Set(); for (const l of map.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j], k = a.n < b.n ? a.n + ':' + b.n : b.n + ':' + a.n; if (!seen.has(k)) { seen.add(k); fn(a, b); } }
};
const at = (p) => [+p[0].toFixed(3), +p[1].toFixed(3)];
const primAt = (s) => (s.k === 'cap' ? s.a : s.pts[0]);

/** Run the manufacturing checks. → { problems, counts: { rule: n }, checked: { holes, pads, tracks, pairs }, cap } */
export function fabChecks(board, capability = {}) {
  const { cap } = cleanCapability(capability), out = [], counts = {}, add = (p) => { out.push(p); counts[p.rule] = (counts[p.rule] || 0) + 1; };
  // 1. the rule-check rules at the board house's limits (the board's own design rules stay as they are)
  const b2 = Object.create(board); b2.rules = { ...board.rules, clearance: cap.minClearance, minTrackWidth: cap.minTrack, minDrill: cap.minDrill, minAnnular: cap.minAnnular, holeToHole: cap.holeToHole, edgeClearance: cap.edgeClearance };
  for (const p of drc(b2, { only: ['clearance', 'short', 'track-width', 'drill', 'annular', 'hole-to-hole', 'edge'] }).problems) add({ ...p, id: p.id.replace('pcb:drc.', 'pcb:fab.'), check: 'fab' });
  const items = board.items(); for (const it of items) it.box = primBox(it.prim);
  // 2. drill to copper: the wall of a hole against copper that is not its own pad or via
  const holes = board.drills();
  for (const h of holes) {
    const own = h.kind === 'pad' ? h.id : h.kind === 'via' ? h.id : null, net = own ? (items.find((i) => i.id === own)?.net || '') : '';
    for (const it of items) {
      if (it.kind === 'zone' || it.id === own) continue;
      if (h.plated && net && it.net === net) continue;   // copper of the hole's own net may meet a plated hole
      const b = it.box, r = h.drill / 2 + cap.holeToCopper; if (h.x < b[0] - r || h.x > b[2] + r || h.y < b[1] - r || h.y > b[3] + r) continue;
      const d = pointPrimDist([h.x, h.y], it.prim) - h.drill / 2;
      if (d < cap.holeToCopper - 1e-9) add(problem('fab.drill-copper', say('boardlink.m.fab.the_hole_mm_is_mm', { id: h.id, drill: h.drill, d: Math.max(0, d).toFixed(3), id2: it.id, layers: it.layers[0], holeToCopper: cap.holeToCopper }), { rule: 'drill-copper', objects: [h.id, it.id], at: at([h.x, h.y]), found: +Math.max(0, d).toFixed(4), req: cap.holeToCopper }));
    }
    const ar = board.thickness / h.drill;
    if (cap.maxAspect > 0 && h.plated && ar > cap.maxAspect + 1e-9) add(problem('fab.aspect', say('boardlink.m.fab.the_plated_hole_is_mm', { id: h.id, drill: h.drill, thickness: board.thickness, ar: ar.toFixed(1), maxAspect: cap.maxAspect }), { rule: 'aspect', objects: [h.id], at: at([h.x, h.y]), found: +ar.toFixed(3), req: cap.maxAspect, severity: 'warning' }));
  }
  // 3. the mask web between pad openings on an outer layer
  let pairs = 0;
  for (const layer of [board.layers[0], board.layers[board.layers.length - 1]].filter((l, i, a) => a.indexOf(l) === i)) {
    const pads = items.filter((i) => i.kind === 'pad' && i.layers.includes(layer));
    pairsNear(pads, cap.minMaskWeb + 2 * cap.maskMargin, (a, b) => {
      if (a.ref === b.ref && a.num === b.num) return; pairs++;
      const g = gap(a.prim, b.prim), web = g - 2 * cap.maskMargin; if (g <= 0 || web >= cap.minMaskWeb - 1e-9) return;
      if (web <= 1e-9) add(problem('fab.mask-open', say('boardlink.m.fab.the_mask_openings_of_and', { id: a.id, id2: b.id, layer, g: g.toFixed(3), maskMargin: cap.maskMargin }), { rule: 'mask-web', layer, objects: [a.id, b.id], at: at(primAt(a.prim)), found: 0, req: cap.minMaskWeb, severity: 'warning' }));
      else add(problem('fab.mask-sliver', say('boardlink.m.fab.the_mask_between_and_on', { id: a.id, id2: b.id, layer, web: web.toFixed(3), minMaskWeb: cap.minMaskWeb }), { rule: 'mask-web', layer, objects: [a.id, b.id], at: at(primAt(a.prim)), found: +web.toFixed(4), req: cap.minMaskWeb, severity: 'warning' }));
    });
  }
  // 4. same-net copper with a gap too narrow to etch (different nets are the clearance rule's business)
  const cu = items.filter((i) => i.kind !== 'zone' && i.net);
  pairsNear(cu, cap.minCopperGap, (a, b) => {
    if (a.net !== b.net || !a.layers.some((l) => b.layers.includes(l))) return; if (a.kind === 'track' && b.kind === 'track' && a.track === b.track) return; pairs++;
    const g = gap(a.prim, b.prim); if (g > 1e-6 && g < cap.minCopperGap - 1e-9) add(problem('fab.copper-gap', say('boardlink.m.fab.and_both_leave_a_mm', { id: a.id, id2: b.id, net: a.net, g: g.toFixed(3), layers: a.layers.find((l) => b.layers.includes(l)), minCopperGap: cap.minCopperGap }), { rule: 'copper-gap', objects: [a.id, b.id], at: at(primAt(a.prim)), found: +g.toFixed(4), req: cap.minCopperGap, severity: 'warning' }));
  });
  // 5. acute corners inside a track
  board.tracks.forEach((t, ti) => { for (let i = 1; i + 1 < t.pts.length; i++) { const a = t.pts[i - 1], b = t.pts[i], c = t.pts[i + 1], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v); if (!lu || !lv) continue; const ang = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))) * 180 / Math.PI; if (ang < 90 - 1e-6) add(problem('fab.acute', say('boardlink.m.fab.a_track_on_turns_through', { net: t.net, ang: ang.toFixed(0), layer: t.layer }), { rule: 'acute', layer: t.layer, objects: ['track' + ti], at: at(b), found: +ang.toFixed(2), req: 90, severity: 'warning' })); } });
  // 6. keep-outs
  for (const k of board.keepouts || []) {
    const sideOk = (s) => k.side === 'both' || k.side === s;
    if (k.kind === 'place') for (const p of board.parts) { if (!sideOk(p.side)) continue; const cy = board.courtyardWorld(p); if (polyPolyDist(cy, k.poly) > 0) continue; if (k.height > 0 && p.height > 0 && p.height <= k.height) continue; if (k.height > 0 && !(p.height > 0)) { add(problem('fab.keepout-height', say('boardlink.m.fab.stands_in_keep_out_which', { ref: p.ref, id: k.id, height: k.height }), { rule: 'keepout', objects: [p.ref, k.id], at: at([p.x, p.y]), severity: 'warning' })); continue; } add(problem('fab.keepout-place', k.height > 0 ? say('boardlink.m.fab.ref_tall_stands_in_keep', { ref: p.ref, height: p.height, id: k.id, limit: k.height }) : say('boardlink.m.fab.ref_stands_in_placement_keep', { ref: p.ref, id: k.id }), { rule: 'keepout', objects: [p.ref, k.id], at: at([p.x, p.y]), found: p.height || 0, req: k.height })); }
    const layerOk = (l) => k.side === 'both' || (k.side === 'top' ? l === board.layers[0] : l === board.layers[board.layers.length - 1]);
    if (k.kind === 'route') for (const it of items) { if (it.kind === 'zone' || !it.layers.some(layerOk)) continue; const hit = it.prim.k === 'cap' ? segPolyDist(it.prim.a, it.prim.b, k.poly) - it.prim.r <= 0 : polyPolyDist(it.prim.pts, k.poly) === 0; if (hit) add(problem('fab.keepout-route', say('boardlink.m.fab.has_copper_in_the_routing', { id: it.id, id2: k.id }), { rule: 'keepout', objects: [it.id, k.id], at: at(primAt(it.prim)) })); }
    if (k.kind === 'via') board.vias.forEach((v, i) => { if (pointInPoly([v.x, v.y], k.poly) || segPolyDist([v.x, v.y], [v.x, v.y], k.poly) < v.dia / 2) add(problem('fab.keepout-via', say('boardlink.m.fab.the_via_at_is_in', { x: v.x.toFixed(2), y: v.y.toFixed(2), id: k.id }), { rule: 'keepout', objects: ['via' + i, k.id], at: at([v.x, v.y]) })); });
  }
  return { problems: out, counts, checked: { holes: holes.length, pads: items.filter((i) => i.kind === 'pad').length, tracks: board.tracks.length, pairs, keepouts: (board.keepouts || []).length }, cap };
}
