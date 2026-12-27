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
  const { from = null, raw = null, anchors = [], shift = false, auto = false, tol = 0,
    snapOff = false, override = null, stepDeg = 0 } = opts;
  if (!world) return null;
  const ortho = !!(shift || auto);
  const orthoPt = from ? (stepDeg && shift ? constrainAngle(from, world, stepDeg) : constrainOrtho(from, world, { shift, auto, tol })) : null;
  if (snapOff || override === 'off') {
    return orthoPt ? { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', axis: orthoPt.axis || null, guide: null } : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
  }
  let snap = raw && snapOverrideAllows(override, raw.kind) ? raw : null;
  const guides = alignmentGuides(world, from, anchors, tol, ortho);
  const guide = guides[0] || null;
  const labelOf = (h) => h.label || (h.kind === 'align' ? 'Alignment' : h.kind || 'Snap');

  // With Shift held, the segment direction is authoritative: keep an existing snap only when it
  // already lies on the constrained axis, otherwise take the exact alignment ∩ ortho intersection.
  if (shift && from) {
    const axis = orthoPt?.axis || orthoAxis(from, world);
    const onAxis = (p, t = tol) => axis === 'h' ? Math.abs(p.y - from.y) <= t : Math.abs(p.x - from.x) <= t;
    if (snap && onAxis(snap)) return { x: snap.x, y: snap.y, kind: snap.kind, label: labelOf(snap), axis, guide: null };
    const aligned = guides.find((g) => g.ortho && onAxis(g, 1e-6)) || guides.find((g) => onAxis(g));
    if (aligned) return { x: aligned.x, y: aligned.y, kind: 'align', label: labelOf(aligned), axis, guide: { from: aligned.anchor, to: { x: aligned.x, y: aligned.y }, axis: aligned.axis } };
    return orthoPt ? { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', label: 'Horizontal / Vertical', axis, guide: { from, to: orthoPt, axis } } : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
  }

  // Without Shift: closest of the object snap and the alignment guide; auto-ortho only when nothing
  // closer is available.
  const dSnap = snap ? dist(world, snap) : Infinity;
  const dGuide = guide ? guide.dist : Infinity;
  const dOrtho = orthoPt ? dist(world, orthoPt) : Infinity;
  if (dSnap <= dGuide && dSnap <= dOrtho && snap) {
    return { x: snap.x, y: snap.y, kind: snap.kind, label: labelOf(snap), axis: null, guide: null };
  }
  if (guide && dGuide <= dOrtho) {
    return { x: guide.x, y: guide.y, kind: 'align', label: labelOf(guide), axis: guide.axis, guide: { from: guide.anchor, to: { x: guide.x, y: guide.y }, axis: guide.axis } };
  }
  if (orthoPt) {
    return { x: orthoPt.x, y: orthoPt.y, kind: 'ortho', label: 'Horizontal / Vertical', axis: orthoPt.axis, guide: { from, to: orthoPt, axis: orthoPt.axis } };
  }
  return snap ? { x: snap.x, y: snap.y, kind: snap.kind, label: labelOf(snap), axis: null, guide: null }
    : { x: world.x, y: world.y, kind: 'free', axis: null, guide: null };
}
