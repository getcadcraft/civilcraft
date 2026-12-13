/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-merge.js — how overlapping design objects become ONE proposed surface (0.12, suggestion #2167): a merge order that
 * says which object is on top, clip boundaries that cut an object to a shape, and who owns each piece of ground so volumes
 * count it once. No DOM, no strings; the Node test drives it (bin/test-civilcraft-merge.mjs).
 *
 * Words. A grading ITEM is a pad, a corridor or a closed design feature line (project.gradeItems). grading.js lays the items
 * into the ground one after another; a later item replaces what is inside its own outline, so the LAST one is on top.
 *   state.merge = { order: { [item id]: number }, clips: [{ id 'cl<n>', name, shape: { kind 'feature'|'parcel'|'pad', id },
 *                   mode 'out'|'in', targets: null (every object) | [item id] }] }
 *   order: items are graded lowest first (no number = 0; ties keep the order they had), so the highest is on top.
 *   A clip's shape is a closed outline taken from a closed feature line, a parcel or a pad. mode 'out' = the shape is cut OUT of
 *   the objects it applies to (the ground under an existing structure stays as it is); mode 'in' = the objects are built only
 *   INSIDE the shape (a skewed bridge approach cut from a square corridor). A pad's outline as the shape = one object clipping
 *   another. An object is never clipped by its own outline.
 *
 *   cleanMerge(obj) → state.merge | null                  (untrusted: the project file)
 *   orderOf(merge, id) → number
 *   sortItems(items, merge) → items                        lowest order first, stable; open breaklines (overlays) stay last
 *   clipsFor(merge, id, shapeOf) → { keep: [[{x,y}]], out: [[{x,y}]], ids } | null   shapeOf(shape) → [{x,y}] | null
 *   clipPatch(surf, patch, clip) → patch'                  the item's patch (grading.js: { region, points, breaklines, info })
 *       cut to K = region ∩ every keep shape − every out shape. Each part of K comes back as a piece { region (one outline
 *       for point-in-polygon readers: holes are joined to the outer ring by a two-way bridge), rings (outer + holes), inside(p),
 *       baseRuns(breakline), points, breaklines }; the first is the patch, the rest go in patch.more. Along a clip edge the
 *       surface STEPS from the design (a breakline on the edge, at the design's elevation there, read from the item's own
 *       surface) to the ground as it was (a breakline STEP = 0.02 outside it): a near-vertical face, as a retaining wall's.
 *       info.clip = { before, after (plan areas), parts, holes } ; nothing left → region null and info.clip.after = 0.
 *   owned(regions, owners, i, listed) → { mine: [poly], later: [poly] }   the outlines of item i and of the listed items graded
 *       after it: a cell belongs to the LAST item whose outline holds it (grading.js gridVolume `not`), so rows add up to the total
 *   visibleRuns(pts, closed, { own, later }) → [[{x,y,z}]]   what is left of a drawn line (a daylight line, a slope line) once
 *       the parts under later items (and outside the item's own clipped outline) are taken away
 */

import { intersect, difference, area as multiArea } from './gis-poly.js';
import { buildSurface, pointInPoly, polyArea } from './tin.js';
import { METHODS as GRID_METHODS } from './gridding.js';
import { surfaceSection } from './sections.js';   // FX.776: where a clip edge crosses a surface's triangle edges (exact)

export const STEP = 0.02;   // plan width of the step at a clip edge
export const GAP = 0.05;    // how far the old ground's points and breaklines stay back from a clipped outline (as grading.js)
const MAX_CLIPS = 200;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const okId = (v) => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_.:-]{0,39}$/.test(v);

/**
 * 0.13 D9.6: a clip (an area) may carry its own way of building the EXISTING GROUND inside its shape: clip.grid = { method, power?, q?, acc? }.
 * Only the methods that give a height (not a count or an error), never the triangulation (that is "no grid": the whole surface's own choice).
 * The area's mode may be 'ground': it then clips no design object, it only carries the ground method.
 */
export const AREA_METHODS = GRID_METHODS.filter((m) => !m.metric && m.key !== 'krigerr').map((m) => m.key);
export function cleanAreaGrid(g) {
  if (!g || typeof g !== 'object' || !AREA_METHODS.includes(g.method)) return null;
  const out = { method: g.method };
  if (fin(g.power) && g.power > 0) out.power = Math.min(g.power, 10);
  if (fin(g.q) && g.q > 0) out.q = Math.min(g.q, 100);
  if (fin(g.acc) && g.acc >= 0) out.acc = Math.min(g.acc, 100);
  return out;
}

/** 0.15 FX.1070 (untrusted): one clip boundary. `loose` = a draft or a pending copy: the shape may be missing (not chosen yet). null = not a clip. */
export function cleanClipLoose(c, loose = true) {
  if (!c || typeof c !== 'object' || !/^cl\d+$/.test(String(c.id))) return null;
  const shape = c.shape && ['feature', 'parcel', 'pad', 'group'].includes(c.shape.kind) && okId(c.shape.id) ? { kind: c.shape.kind, id: c.shape.id } : null;
  if (!shape && !loose) return null;
  const targets = Array.isArray(c.targets) ? [...new Set(c.targets.filter(okId))].slice(0, 200) : null;
  const grid = cleanAreaGrid(c.grid);
  return { id: c.id, name: String(c.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || c.id, ...(shape ? { shape } : {}), mode: c.mode === 'in' ? 'in' : c.mode === 'ground' ? 'ground' : 'out', targets: targets && targets.length ? targets : null, ...(grid ? { grid } : {}) };
}
/** 0.15 FX.1070 (untrusted): the clip boundaries that are not applied yet (the file's own key, never read by an older build). */
export function cleanMergeDrafts(list, taken = []) {
  const seen = new Set(taken), out = [];
  for (const c of Array.isArray(list) ? list.slice(0, MAX_CLIPS) : []) {
    const k = cleanClipLoose(c, true);
    if (!k || seen.has(k.id)) continue;
    seen.add(k.id); out.push({ ...k, draft: true });
  }
  return out;
}
export function cleanMerge(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const order = {};
  if (obj.order && typeof obj.order === 'object') for (const [k, v] of Object.entries(obj.order).slice(0, 5000)) if (okId(k) && fin(v) && Math.abs(v) <= 1e6 && v !== 0) order[k] = Math.round(v * 1000) / 1000;
  const clips = [];
  const seen = new Set();
  for (const c of Array.isArray(obj.clips) ? obj.clips.slice(0, MAX_CLIPS) : []) {
    const k = cleanClipLoose(c, false);
    if (!k || seen.has(k.id)) continue;
    seen.add(k.id);
    if (c.pend) { const q = cleanClipLoose({ ...c.pend, id: k.id }, true); if (q) { delete q.id; k.pend = q; } }   // 0.15 FX.1070: pending changes
    clips.push(k);
  }
  return Object.keys(order).length || clips.length ? { order, clips } : null;
}

export const orderOf = (merge, id) => (fin(merge?.order?.[id]) ? merge.order[id] : 0);

export function sortItems(items, merge) {
  if (!merge?.order || !Object.keys(merge.order).length) return items;
  const body = items.filter((x) => x.kind !== 'breakline'), tail = items.filter((x) => x.kind === 'breakline');
  const at = new Map(body.map((x, i) => [x, i]));
  body.sort((a, b) => orderOf(merge, a.id) - orderOf(merge, b.id) || at.get(a) - at.get(b));
  return [...body, ...tail];
}

export function clipsFor(merge, id, shapeOf, alsoIds = []) {   // 0.13 FX.845: alsoIds = the feature groups a line belongs to (a clip of the group cuts its lines too)
  const keep = [], out = [], ids = [];
  const mine = [id, ...alsoIds];
  for (const c of merge?.clips || []) {
    if (c.mode === 'ground') continue;   // 0.13 D9.6: only a ground method, no cut
    if (c.targets && !mine.some((x) => c.targets.includes(x))) continue;
    if (c.shape.kind !== 'parcel' && c.shape.id === id) continue;   // never by its own outline
    const s = dedupe(shapeOf(c.shape) || []);
    if (s.length < 3 || !(Math.abs(polyArea(s)) > 1e-9)) continue;
    (c.mode === 'in' ? keep : out).push(s); ids.push(c.id);
  }
  return ids.length ? { keep, out, ids } : null;
}

// ------------------------------------------------------------------------------------------------------------ geometry
function dedupe(pts) {
  const out = [];
  for (const p of pts) if (fin(p?.x) && fin(p?.y) && (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.y - out[out.length - 1].y) > 1e-9)) out.push(p);
  if (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 1e-9) out.pop();
  return out;
}
const toRing = (pts) => { const r = pts.map((p) => [p.x, p.y]); r.push([r[0][0], r[0][1]]); return r; };
const fromRing = (r) => dedupe(r.map((p) => ({ x: p[0], y: p[1] })));

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
}
function nearRing(p, ring, tol) {
  for (let i = 0; i < ring.length; i++) if (segDist(p, ring[i], ring[(i + 1) % ring.length]) <= tol) return true;
  return false;
}
const nearRings = (p, rings, tol) => rings.some((r) => nearRing(p, r, tol));
export function bboxOf(rings) {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const r of rings) for (const p of r) { if (p.x < b.minX) b.minX = p.x; if (p.x > b.maxX) b.maxX = p.x; if (p.y < b.minY) b.minY = p.y; if (p.y > b.maxY) b.maxY = p.y; }
  return b;
}
export const boxesMeet = (a, b, pad = 0) => a.minX <= b.maxX + pad && b.minX <= a.maxX + pad && a.minY <= b.maxY + pad && b.minY <= a.maxY + pad;

/** Where a→b crosses the rings' edges: [{ u (along a→b, 0..1 exclusive), r (ring), e (edge), v (along the edge) }], sorted by u. */
function crossings(a, b, rings) {
  const out = [], dx = b.x - a.x, dy = b.y - a.y;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let e = 0; e < ring.length; e++) {
      const c = ring[e], d = ring[(e + 1) % ring.length], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-15) continue;
      const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
      if (u > 1e-12 && u < 1 - 1e-12 && v >= -1e-12 && v <= 1 + 1e-12) out.push({ u, r, e, v: Math.max(0, Math.min(1, v)) });
    }
  }
  return out.sort((m, n) => m.u - n.u);
}
const lerp = (a, b, u) => ({ ...a, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, ...(fin(a.z) && fin(b.z) ? { z: a.z + (b.z - a.z) * u } : {}) });

/**
 * A polyline cut at the rings' edges; the pieces whose middle passes `keep(x, y)` come back as runs. `trim` > 0 pulls every cut
 * end back by that distance (the old ground's lines stop short of a new outline); `hit(crossing, point)` hears each cut made
 * at the edge of a kept piece (with trim 0), so the outline can carry the same point.
 */
export function splitRuns(pts, rings, keep, { trim = 0, hit = null } = {}) {
  const out = [];
  let run = [];
  const flush = () => { if (run.length >= 2) out.push(run); run = []; };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(L > 0)) continue;
    const cs = crossings(a, b, rings), us = [0, ...cs.map((c) => c.u), 1];
    for (let k = 1; k < us.length; k++) {
      const u0 = us[k - 1], u1 = us[k];
      if (u1 - u0 < 1e-12) continue;
      const um = (u0 + u1) / 2;
      if (!keep(a.x + (b.x - a.x) * um, a.y + (b.y - a.y) * um)) { flush(); continue; }
      const cut0 = k > 1, cut1 = k < us.length - 1, g = trim / L;
      const s0 = cut0 ? u0 + g : u0, s1 = cut1 ? u1 - g : u1;
      if (!(s1 - s0 > 1e-12)) { flush(); continue; }
      const p0 = cut0 ? lerp(a, b, s0) : a, p1 = cut1 ? lerp(a, b, s1) : b;
      if (cut0 || !run.length) { flush(); run.push(p0); if (cut0 && hit && !trim) hit(cs[k - 2], p0); }
      run.push(p1);
      if (cut1) { if (hit && !trim) hit(cs[k - 1], p1); flush(); }
    }
  }
  flush();
  return out;
}

/** Holes joined to the outer ring by a two-way bridge: one outline that an even-odd point-in-polygon test reads correctly. */
export function keyhole(rings) {
  let outer = rings[0].slice();
  const holes = rings.slice(1).map((h) => { let k = 0; for (let i = 1; i < h.length; i++) if (h[i].x > h[k].x) k = i; return { h, k }; }).sort((a, b) => b.h[b.k].x - a.h[a.k].x);
  for (const { h, k } of holes) {
    const H = h[k];
    let best = null;
    for (let e = 0; e < outer.length; e++) {
      const c = outer[e], d = outer[(e + 1) % outer.length];
      if ((c.y > H.y) === (d.y > H.y)) continue;
      const x = c.x + ((H.y - c.y) / (d.y - c.y)) * (d.x - c.x);
      if (x >= H.x - 1e-12 && (!best || x < best.x)) best = { e, x };
    }
    if (!best) continue;
    const I = { x: best.x, y: H.y }, loop = [...h.slice(k), ...h.slice(0, k), { x: H.x, y: H.y }];
    outer = [...outer.slice(0, best.e + 1), I, ...loop, { x: I.x, y: I.y }, ...outer.slice(best.e + 1)];
  }
  return outer;
}

// ---------------------------------------------------------------------------------------------------------- the clip
export function clipPatch(surf, pt, clip) {
  const info = pt.info || {};
  const region = dedupe(pt.region || []);
  if (region.length < 3 || !clip || !(clip.keep.length + clip.out.length) || (pt.more || []).length) return pt;
  const originalRings = pt.rings?.length ? pt.rings : [region];
  let K = [originalRings.map(toRing)];
  const before = multiArea(K);
  try {
    for (const s of clip.keep) K = K.length ? intersect(K, [[toRing(s)]]) : K;
    for (const s of clip.out) K = K.length ? difference(K, [[toRing(s)]]) : K;
  } catch { return pt; }
  const polys = K.map((poly) => poly.map(fromRing).filter((r) => r.length >= 3)).filter((p) => p.length && Math.abs(polyArea(p[0])) > 1e-9);
  const after = polys.length ? multiArea(K) : 0;
  if (!polys.length || !(after > 1e-9)) return { ...pt, region: null, points: [], breaklines: [], more: [], info: { ...info, clip: { before, after: 0, parts: 0, holes: 0, by: clip.ids } } };
  if (Math.abs(before - after) <= 1e-9 * Math.max(1, before) && polys.length === 1 && polys[0].length === originalRings.length) return pt;   // the shapes do not touch it

  // the item's own surface: what the design's elevation is anywhere inside its outline
  const local = pt.sourceSurface || buildSurface({ points: pt.points || [], breaklines: pt.breaklines || [] }).surface;
  const zD = (x, y) => { const z = local ? local.elevationAt(x, y, 1e-6) : null; return fin(z) ? z : null; };
  const zG = (x, y) => { const z = surf.elevationAt(x, y, 1e-6); return fin(z) ? z : null; };

  const pieces = polys.map((rings) => {
    const outer = rings[0], holes = rings.slice(1), box = bboxOf([outer]);
    const inBox = (x, y, pad) => x >= box.minX - pad && x <= box.maxX + pad && y >= box.minY - pad && y <= box.maxY + pad;   // first: a big site has a million ground points
    const inK = (x, y) => inBox(x, y, 0) && pointInPoly(x, y, outer) && !holes.some((h) => pointInPoly(x, y, h));
    const keepIn = (x, y) => inBox(x, y, 1e-6) && (inK(x, y) || nearRings({ x, y }, rings, 1e-6));
    // the item's lines inside this part; each cut end is remembered on the edge it stops at
    const hits = rings.map((r) => r.map(() => []));
    const bl = [];
    for (const b of pt.breaklines || []) for (const run of splitRuns(b.pts, rings, keepIn, { hit: (c, p) => { if (fin(p.z)) hits[c.r][c.e].push({ v: c.v, x: p.x, y: p.y, z: p.z }); } })) bl.push({ ...b, pts: run });
    // clip edges: every edge of the part that is not on the item's own outline
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r], n = ring.length;
      const isClip = ring.map((a, e) => { const b = ring[(e + 1) % n]; return !nearRings({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, originalRings, 1e-6); });
      if (!isClip.some(Boolean)) continue;
      // chains of consecutive clip edges (the whole ring when every edge is one)
      const chains = [];
      if (isClip.every(Boolean)) chains.push({ from: 0, count: n, closed: true });
      else {
        let s = 0; while (isClip[s]) s++;   // start after a daylight edge
        for (let k = 0; k < n; k++) {
          const e = (s + k) % n;
          if (!isClip[e]) continue;
          const last = chains[chains.length - 1];
          if (last && (last.from + last.count) % n === e && last.end === k) { last.count++; last.end = k + 1; } else chains.push({ from: e, count: 1, end: k + 1, closed: false });
        }
      }
      for (const ch of chains) {
        const line = [];   // { x, y, z (design), nx, ny (outward) }
        for (let k = 0; k < ch.count; k++) {
          const e = (ch.from + k) % n, a = ring[e], b = ring[(e + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
          if (!(L > 0)) continue;
          const nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L;   // outer rings run counter-clockwise, holes clockwise: the part is on the left, so out is to the right
          const vs = new Map([[0, null], [1, null]]);
          // FX.776 (his Figures 5a and 6a): the edge gets a vertex only where the design or the ground changes direction along it, i.e. where it
          // crosses a triangle edge of the item's own surface or of the ground, and at its ends. It used to get one every size/120, which made a
          // fan of long thin triangles from every ground point to the clip edge. The surface along the edge is the same, vertex for vertex.
          for (const sf of [local, surf]) {
            if (!sf) continue;
            for (const run of surfaceSection(sf, a, b, 0, 1)) for (const q of run) if (q.o > 1e-9 && q.o < 1 - 1e-9) vs.set(q.o, null);
          }
          for (const h of hits[r][e]) { let dup = false; for (const v of vs.keys()) if (Math.abs(v - h.v) * L < 1e-4) { if (vs.get(v) === null) vs.set(v, h); dup = true; break; } if (!dup) vs.set(h.v, h); }
          const kept = [];   // vertices closer than 1 mm to the one before are folded into it (an end or a cut end wins over a plain one)
          for (const v of [...vs.keys()].sort((p, q) => p - q)) {
            const prev = kept[kept.length - 1], firm = (x) => x === 0 || x === 1 || vs.get(x) !== null;
            if (prev !== undefined && (v - prev) * L < 1e-3) { if (firm(v) && !firm(prev)) kept[kept.length - 1] = v; continue; }
            kept.push(v);
          }
          for (const v of kept) {
            if (v === 0 && line.length && !(k === 0)) { line[line.length - 1].n2 = { nx, ny }; continue; }   // the shared corner: keep one vertex, remember both normals
            const h = vs.get(v), x = h ? h.x : a.x + (b.x - a.x) * v, y = h ? h.y : a.y + (b.y - a.y) * v;
            line.push({ x, y, z: h ? h.z : null, nx, ny });
          }
        }
        if (ch.closed && line.length > 2) { const f = line[0], l = line.pop(); f.n2 = { nx: l.nx, ny: l.ny }; }
        const inner = [], outerL = [];
        for (const q of line) {
          let z = q.z;
          if (z === null) z = zD(q.x, q.y);
          if (z === null) { const mx = q.x - q.nx * STEP, my = q.y - q.ny * STEP; z = zD(mx, my); }
          if (z === null) continue;
          inner.push({ x: q.x, y: q.y, z });
          let ox = q.nx, oy = q.ny;
          if (q.n2) { const sx = q.nx + q.n2.nx, sy = q.ny + q.n2.ny, sl = Math.hypot(sx, sy); if (sl > 1e-6) { const c = Math.max(0.5, (q.nx * sx + q.ny * sy) / sl); ox = sx / sl / c; oy = sy / sl / c; } }
          const px = q.x + ox * STEP, py = q.y + oy * STEP;
          if (inK(px, py)) continue;
          const g = zG(px, py);
          if (g !== null) outerL.push({ x: px, y: py, z: g });
        }
        if (ch.closed && inner.length > 2) inner.push({ ...inner[0] });
        if (ch.closed && outerL.length > 2) outerL.push({ ...outerL[0] });
        if (inner.length >= 2) bl.push({ name: 'clip', pts: inner });
        if (outerL.length >= 2) bl.push({ name: 'clip-ground', pts: outerL });
      }
    }
    const inside = (p) => inBox(p.x, p.y, GAP) && (inK(p.x, p.y) || nearRings(p, rings, GAP));
    const out = (x, y) => !inBox(x, y, 1e-9) || (!inK(x, y) && !nearRings({ x, y }, rings, 1e-9));
    return {
      region: rings.length > 1 ? keyhole(rings) : outer, rings, inside, sourceSurface: pt.sourceSurface,
      baseRuns: (b) => (boxesMeet(bboxOf([b.pts]), box, GAP) ? splitRuns(b.pts, rings, out, { trim: GAP }).map((run) => ({ ...b, pts: run })) : [b]),
      points: (pt.points || []).filter((p) => keepIn(p.x, p.y)), breaklines: bl,
    };
  });
  const [first, ...rest] = pieces;
  return { ...pt, ...first, more: rest, info: { ...info, clip: { before, after, parts: pieces.length, holes: polys.reduce((s, p) => s + p.length - 1, 0), by: clip.ids } } };
}

// ----------------------------------------------------------------------------------- the cut edge, drawn as a cut
/**
 * FX.776 (his Figures 5a and 6a): the triangle edges of a surface WITHOUT the step at a clip edge. The step (STEP = 0.02 wide in plan,
 * a near-vertical face) keeps the surface whole for volumes, contours and sections, but drawn as triangles it is a row of long thin
 * slivers across the cut. An edge is dropped when every triangle on it is a step triangle (its shortest height is under `wall`);
 * the clip edge itself, a real edge of the design on one side and of the ground on the other, stays. Pairs of vertex numbers.
 */
export function edgesNoWalls(s, wall = 0.03) {
  const { X, Y, tris } = s, N = X.length, real = new Map();
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k], b = tris[k + 1], c = tris[k + 2];
    const l = [Math.hypot(X[a] - X[b], Y[a] - Y[b]), Math.hypot(X[b] - X[c], Y[b] - Y[c]), Math.hypot(X[c] - X[a], Y[c] - Y[a])];
    const A2 = Math.abs((X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a])), L = Math.max(...l);
    const solid = !(L > 0) || A2 / L >= wall;   // 2A / longest side = the shortest height
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const key = u < v ? u * N + v : v * N + u; if (solid || !real.has(key)) real.set(key, real.get(key) || solid); }
  }
  const out = [];
  for (const [key, ok] of real) if (ok) out.push(Math.floor(key / N), key % N);
  return out;
}

// ------------------------------------------------------------------------------------------------- who owns what
export function owned(regions, owners, i, listed) {
  const mine = [], later = [];
  regions.forEach((r, k) => { if (!r) return; const o = owners[k]; if (o === i) mine.push(r); else if (o > i && listed(o)) later.push(r); });
  return { mine, later };
}

export function visibleRuns(pts, closed, { own = null, later = [] } = {}) {
  const line = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  if (line.length < 2) return [];
  const lb = bboxOf([line]);
  const lat = later.filter((r) => boxesMeet(bboxOf([r]), lb));
  if (!lat.length && !own) return [line];
  const rings = [...lat, ...(own || [])];
  const keep = (x, y) => {
    if (own && !own.some((r) => pointInPoly(x, y, r) || nearRing({ x, y }, r, 1e-4))) return false;
    return !lat.some((r) => pointInPoly(x, y, r) && !nearRing({ x, y }, r, 1e-6));
  };
  return splitRuns(line, rings, keep);
}

/** 0.13 FX.845: an open design line's breaklines cut by a clip (the runs inside every "keep" shape and outside every "cut" shape stay). */
export function clipBreaklines(pt, clip) {
  const bl = [];
  for (const b of pt.breaklines || []) {
    let runs = [b.pts];
    for (const r of clip.keep) runs = runs.flatMap((rn) => visibleRuns(rn, false, { own: [r], later: [] }));
    runs = runs.flatMap((rn) => visibleRuns(rn, false, { own: null, later: clip.out }));
    for (const rn of runs) if (rn.length >= 2) bl.push({ ...b, pts: rn });
  }
  return { breaklines: bl, info: { ...(pt.info || {}), clip: { by: clip.ids } } };
}
