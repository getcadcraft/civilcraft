/* SPDX-License-Identifier: Apache-2.0 */
/**
 * revit-draw.js — DOM-free drawing constraints and alignment snapping (ТЗ-007 §3.6 / §5.6).
 *
 * Shift forces the next segment to horizontal or vertical (Revit "Force Horizontal and Vertical");
 * with Snaps on, a horizontal/vertical guide is suggested when the cursor approaches one; alignment
 * guides extend from existing vertices, segment ends/midpoints and survey points along X/Y.
 *
 *   orthoAxis(from, to)                       'h' | 'v'
 *   constrainOrtho(from, to, opts)           {x, y, axis} | null
 *   constrainAngle(from, to, stepDeg)        {x, y, angle}
 *   alignmentGuides(to, from, anchors, tol)  [{x, y, axis, anchor, dist, ortho}]
 *   virtualIntersections(to, anchors, tol)   [{x, y, kind:'cross', label, dist, guide}]  X of two perpendicular virtual lines
 *   extensionGuides(to, segs, tol)           [{x, y, kind:'extension', label, dist, guide}]  virtual line continuing an existing one
 *   revitSnap(world, opts)                   {x, y, kind, label, axis, guide}
 *   cycleSnapCandidates(list, dir)           next candidate in a Tab cycle
 *   snapOverrideAllows(override, kind)       boolean
 */

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function orthoAxis(from, to) {
  if (!from || !to) return 'h';
  return Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? 'h' : 'v';
}

/** Project `to` onto the horizontal or vertical through `from`. `auto` only triggers within `tol`. */
export function constrainOrtho(from, to, { shift = false, auto = false, tol = 0 } = {}) {
  if (!from || !to || !finite(to.x) || !finite(to.y)) return null;
  const dx = to.x - from.x, dy = to.y - from.y;
  if (Math.hypot(dx, dy) < 1e-12) return null;
  const axis = orthoAxis(from, to);
  const off = axis === 'h' ? Math.abs(dy) : Math.abs(dx);
  if (!shift && !(auto && off <= tol)) return null;
  return axis === 'h' ? { x: to.x, y: from.y, axis: 'h' } : { x: from.x, y: to.y, axis: 'v' };
}

/** Constrain a direction to multiples of `stepDeg` (45° for arc chords/radii, 90° for 2-/3-point arcs). */
export function constrainAngle(from, to, stepDeg = 45) {
  if (!from || !to) return null;
  const dx = to.x - from.x, dy = to.y - from.y, r = Math.hypot(dx, dy);
  if (!(r > 1e-12) || !(stepDeg > 0)) return null;
  const step = Math.PI * stepDeg / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: from.x + r * Math.cos(angle), y: from.y + r * Math.sin(angle), angle };
}

/**
 * Existing points whose X or Y lines up with the cursor (within `tol`, in world units).
 * When `ortho` is requested (Shift / auto-ortho), also returns the exact intersection of the
 * alignment guide with the orthogonal ray from `from`, which is Revit's alignment + ortho snap.
 */
export function alignmentGuides(to, from, anchors, tol = 0, ortho = false) {
  if (!to || !(tol > 0) || !Array.isArray(anchors)) return [];
  const out = [];
  const add = (p) => {
    if (!finite(p.x) || !finite(p.y)) return;
    if (out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9)) return;
    out.push(p);
  };
  for (const a of anchors) {
    if (!a || !finite(a.x) || !finite(a.y)) continue;
    const dy = Math.abs(to.y - a.y), dx = Math.abs(to.x - a.x);
    const guide = { kind: 'align', label: a.label || 'Alignment', anchor: { x: a.x, y: a.y, kind: a.kind } };
    if (dy <= tol && (!from || Math.abs(to.x - from.x) > 1e-9)) {
      add({ x: to.x, y: a.y, axis: 'h', dist: dy, ...guide });
      if (ortho && from) add({ x: from.x, y: a.y, axis: 'h', ortho: true, dist: dist(to, { x: from.x, y: a.y }), ...guide });
    }
    if (dx <= tol && (!from || Math.abs(to.y - from.y) > 1e-9)) {
      add({ x: a.x, y: to.y, axis: 'v', dist: dx, ...guide });
      if (ortho && from) add({ x: a.x, y: from.y, axis: 'v', ortho: true, dist: dist(to, { x: a.x, y: from.y }), ...guide });
    }
  }
  out.sort((p, q) => p.dist - q.dist);
  return out;
}

/**
 * Snap to the intersection of a horizontal virtual line through one anchor and a vertical virtual
 * line through another (ТЗ-004.03 §5.6 п. 6): cursor near (b.x, a.y) snaps to that exact crossing.
 */
export function virtualIntersections(to, anchors, tol = 0) {
  if (!to || !(tol > 0) || !Array.isArray(anchors)) return [];
  const hs = [], vs = [];
  for (const a of anchors) {
    if (!a || !finite(a.x) || !finite(a.y)) continue;
    if (Math.abs(to.y - a.y) <= tol) hs.push(a);
    if (Math.abs(to.x - a.x) <= tol) vs.push(a);
  }
  const out = [];
  for (const h of hs) for (const v of vs) {
    if (Math.hypot(h.x - v.x, h.y - v.y) < 1e-9) continue;   // the anchor itself, not a virtual crossing
    const p = { x: v.x, y: h.y, kind: 'cross', label: 'Intersection', dist: dist(to, { x: v.x, y: h.y }),
      guide: { from: { x: h.x, y: h.y }, to: { x: v.x, y: h.y }, axis: 'h',
        extra: { from: { x: v.x, y: v.y }, to: { x: v.x, y: h.y }, axis: 'v' } } };
    if (!out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9)) out.push(p);
  }
  out.sort((p, q) => p.dist - q.dist);
  return out;
}

/** Virtual continuation of an existing segment beyond its ends, starting from the end it belongs to. */
export function extensionGuides(to, segs, tol = 0) {
  if (!to || !(tol > 0) || !Array.isArray(segs)) return [];
  const out = [];
  for (const s of segs) {
    const a = s?.a, b = s?.b;
    if (!a || !b || !finite(a.x) || !finite(a.y) || !finite(b.x) || !finite(b.y)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    if (!(L2 > 1e-12)) continue;
    const lam = ((to.x - a.x) * dx + (to.y - a.y) * dy) / L2;
    const px = a.x + lam * dx, py = a.y + lam * dy, d = Math.hypot(to.x - px, to.y - py);
    if (d > tol) continue;
    // Only beyond the segment or right at one of its ends; the middle of a segment is a normal line snap.
    if (lam > 0 && lam < 1 && Math.hypot(to.x - a.x, to.y - a.y) > tol && Math.hypot(to.x - b.x, to.y - b.y) > tol) continue;
    const anchor = lam < 0.5 ? a : b, L = Math.sqrt(L2);
    const p = { x: px, y: py, kind: 'extension', label: 'Extension', dist: d,
      guide: { from: anchor, to: { x: px, y: py }, axis: 'ext', dir: { x: dx / L, y: dy / L } } };
    if (!out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9)) out.push(p);
  }
  out.sort((p, q) => p.dist - q.dist);
  return out;
}

/**
 * Virtual H/V and extension lines through one hovered point of an existing line
 * (ТЗ-004.03 §5.6 п. 8): a line is a continuation only when the hovered point belongs to it.
 * Returns [{ kind:'align'|'extension', axis:'h'|'v'|'ext', from, dir, anchor, label }].
 */
export function anchorVirtualLines(anchor, segs = [], eps = 1e-4) {
  if (!anchor || !finite(anchor.x) || !finite(anchor.y)) return [];
  const p = { x: anchor.x, y: anchor.y };
  const lines = [
    { kind: 'align', axis: 'h', from: p, dir: { x: 1, y: 0 }, anchor: p, label: 'Horizontal' },
    { kind: 'align', axis: 'v', from: p, dir: { x: 0, y: 1 }, anchor: p, label: 'Vertical' },
  ];
  for (const s of segs) {
    const a = s?.a, b = s?.b;
    if (!a || !b || !finite(a.x) || !finite(a.y) || !finite(b.x) || !finite(b.y)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    if (!(L2 > 1e-12)) continue;
    const lam = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
    const q = { x: a.x + lam * dx, y: a.y + lam * dy };
    if (dist(p, q) > eps) continue;
    const L = Math.sqrt(L2), dir = { x: dx / L, y: dy / L };
    if (!lines.some((l) => l.kind === 'extension' && Math.abs(l.dir.x * dir.y - l.dir.y * dir.x) < 1e-6)) {
      lines.push({ kind: 'extension', axis: 'ext', from: p, dir, anchor: p, label: 'Extension' });
    }
  }
  return lines;
}

/** Snap points projected onto active virtual lines (H, V, continuation) within `tol`. */
export function projectVirtual(world, lines, tol = 0) {
  if (!world || !(tol > 0) || !Array.isArray(lines)) return [];
  const out = [];
  for (const l of lines) {
    if (!l?.from || !l?.dir) continue;
    const t = (world.x - l.from.x) * l.dir.x + (world.y - l.from.y) * l.dir.y;
    const p = { x: l.from.x + t * l.dir.x, y: l.from.y + t * l.dir.y }, d = dist(world, p);
    if (d <= tol) out.push({ x: p.x, y: p.y, kind: l.kind === 'extension' ? 'extension' : 'align', label: l.label || 'Alignment', dist: d,
      guide: { from: l.from, to: p, axis: l.axis, dir: l.dir } });
  }
  out.sort((a, b) => a.dist - b.dist);
  return out;
}

/** Intersections of virtual lines from different hovered anchors, near `world` (within `tol`). */
export function virtualCrossings(sets, world, tol = 0) {
  if (!world || !(tol > 0) || !Array.isArray(sets)) return [];
  const out = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    for (const l1 of sets[i] || []) for (const l2 of sets[j] || []) {
      if (!l1?.from || !l1?.dir || !l2?.from || !l2?.dir) continue;
      const den = l1.dir.x * l2.dir.y - l1.dir.y * l2.dir.x;
      if (Math.abs(den) < 1e-9) continue;
      const ex = l2.from.x - l1.from.x, ey = l2.from.y - l1.from.y;
      const t = (ex * l2.dir.y - ey * l2.dir.x) / den;
      const p = { x: l1.from.x + t * l1.dir.x, y: l1.from.y + t * l1.dir.y }, d = dist(world, p);
      if (d > tol) continue;
      out.push({ x: p.x, y: p.y, kind: 'cross', label: 'Intersection', dist: d,
        guide: { from: l1.from, to: p, axis: l1.axis, dir: l1.dir,
          extra: { from: l2.from, to: p, axis: l2.axis, dir: l2.dir } } });
    }
  }
  out.sort((a, b) => a.dist - b.dist);
  const uniq = [];
  for (const p of out) if (!uniq.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6)) uniq.push(p);
  return uniq;
}

const OVERRIDE_KINDS = {
  endpoint: ['point', 'vertex', 'corner', 'pi', 'curveend', 'structure', 'end'],
  midpoint: ['mid'],
  nearest: ['near', 'point', 'vertex', 'corner', 'pi', 'structure'],
  grid: ['grid'],
  quadrant: ['quadrant'],
  intersection: ['cross'],
  center: ['center'],
  perpendicular: ['perp'],
  tangent: ['tangent'],
  point: ['point'],
  remote: ['point', 'vertex', 'corner', 'pi', 'near', 'cross', 'mid', 'perp'],
  mid2: ['mid2'],
  close: ['close'],
  pointcloud: ['pointcloud'],
};

export function snapOverrideAllows(override, kind) {
  if (!override || override === 'clear') return true;
  if (override === 'off') return false;
  const kinds = OVERRIDE_KINDS[override];
  return Array.isArray(kinds) ? kinds.includes(kind) : true;
}

/** Cycle through snap candidates with Tab (dir +1) or Shift+Tab (dir -1). */
export function cycleSnapCandidates(list, dir = 1, index = -1) {
  if (!Array.isArray(list) || !list.length) return { candidate: null, index: -1 };
  const step = dir < 0 ? -1 : 1;
  const next = ((index + step) % list.length + list.length) % list.length;
  return { candidate: list[next], index: next };
}

/**
 * Resolve the next drawing point from the raw pointer world position, existing snap (`raw`),
 * alignment anchors and Shift / auto-ortho. `tol` is in world units (typically 10 / view.zoom).
 * Returns { x, y, kind, label, axis, guide } where `guide` is the dashed line to paint, if any.
 */
export function revitSnap(world, opts = {}) {
  const { from = null, raw = null, anchors = [], segs = [], virtualSets = null, shift = false, auto = false, tol = 0,
    snapOff = false, override = null, stepDeg = 0 } = opts;
  if (!world) return null;
  const ortho = !!(shift || auto);
  const orthoPt = from ? (stepDeg && shift ? constrainAngle(from, world, stepDeg) : constrainOrtho(from, world, { shift, auto, tol })) : null;
  const labelOf = (h) => h.label || (h.kind === 'align' ? 'Alignment' : h.kind || 'Snap');
  const result = (p, axis = null) => ({ x: p.x, y: p.y, kind: p.kind, label: labelOf(p), axis: p.axis || axis, guide: p.guide || null });
  const orthoResult = () => orthoPt
    ? { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', label: 'Horizontal / Vertical', axis: orthoPt.axis || null,
      guide: from ? { from, to: orthoPt, axis: orthoPt.axis } : null }
    : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
  if (snapOff || override === 'off') return orthoResult();
  const snap = raw && snapOverrideAllows(override, raw.kind) ? raw : null;

  // ТЗ-004.03 §5.6 п. 8: virtual lines come only from the hovered existing-line points (virtualSets).
  if (Array.isArray(virtualSets)) {
    const lines = virtualSets.flat();
    const crosses = virtualCrossings(virtualSets, world, tol).filter((p) => snapOverrideAllows(override, p.kind));
    const projected = projectVirtual(world, lines, shift ? tol * 5 : tol).filter((p) => snapOverrideAllows(override, p.kind));
    if (shift && from) {
      // Strict construction: Shift always fixes the point exactly on a virtual H/V/extension line,
      // never a free or offset point. Active virtual lines from hovered points win over the H/V
      // line through `from` while the cursor is within the Shift capture radius.
      const cands = [];
      for (const p of crosses) cands.push({ ...result(p), dist: p.dist, rank: 0 });
      for (const p of projected) cands.push({ ...result(p), dist: p.dist, rank: p.kind === 'extension' ? 1 : 2 });
      if (!cands.length) return orthoResult();
      cands.sort((a, b) => (a.dist - b.dist) || (a.rank - b.rank));
      const { dist: _d, rank: _r, ...best } = cands[0];
      return best;
    }
    const dSnap = snap ? dist(world, snap) : Infinity;
    const cross = crosses[0], proj = projected[0];
    const dCross = cross ? cross.dist : Infinity, dProj = proj ? proj.dist : Infinity;
    const dOrtho = orthoPt ? dist(world, orthoPt) : Infinity;
    if (snap && dSnap <= dCross && dSnap <= dProj && dSnap <= dOrtho) return result(snap);
    if (cross && dCross <= dProj + tol * 0.75 && dCross <= dOrtho + tol * 0.75 && (!snap || dCross < dSnap)) return result(cross);
    if (proj && dProj <= dOrtho + tol * 0.35 && (!snap || dProj < dSnap)) return result(proj);
    return orthoResult();
  }

  const guides = alignmentGuides(world, from, anchors, tol, ortho);
  const guide = guides[0] || null;
  const crosses = virtualIntersections(world, anchors, tol).filter((p) => snapOverrideAllows(override, p.kind));
  const exts = extensionGuides(world, segs, tol).filter((p) => snapOverrideAllows(override, p.kind));

  // With Shift held, the segment direction is authoritative: keep an existing snap only when it
  // already lies on the constrained axis, otherwise take the exact alignment ∩ ortho intersection.
  if (shift && from) {
    const axis = orthoPt?.axis || orthoAxis(from, world);
    const onAxis = (p, t = tol) => axis === 'h' ? Math.abs(p.y - from.y) <= t : Math.abs(p.x - from.x) <= t;
    if (snap && onAxis(snap)) return { x: snap.x, y: snap.y, kind: snap.kind, label: labelOf(snap), axis, guide: null };
    const virtual = [...crosses, ...exts].filter((p) => onAxis(p, tol)).sort((p, q) => p.dist - q.dist)[0];
    const aligned = guides.find((g) => g.ortho && onAxis(g, 1e-6)) || guides.find((g) => onAxis(g));
    if (virtual && (!aligned || virtual.dist <= aligned.dist)) return result(virtual, axis);
    if (aligned) return { x: aligned.x, y: aligned.y, kind: 'align', label: labelOf(aligned), axis, guide: { from: aligned.anchor, to: { x: aligned.x, y: aligned.y }, axis: aligned.axis } };
    return orthoPt ? { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', label: 'Horizontal / Vertical', axis, guide: { from, to: orthoPt, axis } } : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
  }

  // Without Shift: endpoint/vertex snaps keep priority, then virtual intersections and extensions
  // (exact crossings of two virtual lines / continuation of an existing line), then single guides,
  // then auto-ortho.
  const dSnap = snap ? dist(world, snap) : Infinity;
  const cross = crosses[0] || null, ext = exts[0] || null;
  const dCross = cross ? cross.dist : Infinity, dExt = ext ? ext.dist : Infinity;
  const dGuide = guide ? guide.dist : Infinity;
  const dOrtho = orthoPt ? dist(world, orthoPt) : Infinity;
  if (snap && dSnap <= dCross && dSnap <= dExt && dSnap <= dGuide && dSnap <= dOrtho) return result(snap);
  // A virtual crossing wins when the cursor is near the crossing, not merely near one of its two lines.
  if (cross && dCross <= dOrtho + tol * 0.75 && dCross <= Math.min(dExt, dGuide) + tol * 0.75 && (!snap || dCross < dSnap)) return result(cross);
  if (ext && dExt <= dGuide && dExt <= dOrtho && (!snap || dExt < dSnap)) return result(ext);
  if (guide && dGuide <= dOrtho) return { x: guide.x, y: guide.y, kind: 'align', label: labelOf(guide), axis: guide.axis, guide: { from: guide.anchor, to: { x: guide.x, y: guide.y }, axis: guide.axis } };
  if (orthoPt) return { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', label: 'Horizontal / Vertical', axis: orthoPt.axis, guide: { from, to: orthoPt, axis: orthoPt.axis } };
  return snap ? result(snap) : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
}
