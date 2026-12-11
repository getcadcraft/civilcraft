/* SPDX-License-Identifier: Apache-2.0 */
/**
 * target-lines.js — alignments and offset alignments as corridor targets, and "click the line in the drawing" for any target
 * (0.13.2, suggestion #2598). DOM-free; the Node test drives it (bin/test-civilcraft-target-pick-1209.mjs).
 *
 * A target is a { kind, id } record (corridor.js cleanTargets, templates.js cleanUse): 'feature' (a feature line), 'corridor'
 * (another corridor's line) and, new here, 'alignment' (id a<n>) and 'offset' (an offset alignment, id oa<n>).
 *
 * WHAT AN ALIGNMENT TARGET CONTROLS. It is a 3D line like a feature line: its plan comes from the alignment, its elevation from the
 * alignment's design profile. A WIDTH target puts the point where the section meets the alignment (plan only, so any alignment
 * works). An ELEVATION target gives the point the profile's elevation there: an alignment WITHOUT a profile (or past the ends of
 * its profile) has no elevation, so an elevation target on it is "not found" at those sections and the point keeps its own value,
 * and the corridor says so. An offset alignment has an elevation when its parent has a profile (or it has its own).
 *
 *   alignmentLine(al, prof, units) → [{ x, y, z }] (z = NaN where there is no elevation)      offsetLine(oa, units) → the same
 *   targetNear(project, w, tol, { kinds }) → { from, name, what: 'feature'|'alignment'|'offset', d } | null     the nearest line to the world point w
 *   targetIds(c) → Set of the alignment / offset alignment ids a corridor's targets name
 */
import { flatten } from './featureline.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const TARGET_ID = { alignment: /^a\d{1,16}$/, offset: /^oa\d{1,16}$/ };
/** The longest chord of a drawn alignment line: 10 ft / 3 m, and never more than ~4000 points. */
const segOf = (len, units) => Math.max(units === 'm' ? 3 : 10, len / 4000);

export function alignmentLine(al, prof, units = 'ft') {
  if (!al?.ok) return null;
  const pl = al.polyline(segOf(al.end - al.start, units), Math.PI / 360), pr = prof?.ok ? prof : null;
  return pl.map((p) => ({ x: p.x, y: p.y, z: pr ? (pr.elevationAt(p.sta) ?? NaN) : NaN }));
}
export function offsetLine(oa, units = 'ft') {
  if (!oa?.ok) return null;
  const pl = oa.polyline(segOf(oa.end - oa.start, units), Math.PI / 360);
  return pl.map((p) => ({ x: p.x, y: p.y, z: oa.elevationAt(p.sta) ?? NaN }));
}

function segDist(pts, p) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u));
  }
  return d;
}

/** The nearest feature line, alignment or offset alignment within `tol` of the world point w (the one a click meant). */
export function targetNear(P, w, tol, { kinds = ['feature', 'alignment', 'offset'] } = {}) {
  if (!w || !fin(w.x) || !fin(w.y) || !(tol > 0)) return null;
  let best = null;
  const take = (d, rec) => { if (d <= tol && (!best || d < best.d)) best = { ...rec, d }; };
  if (kinds.includes('feature')) for (const f of P.state.features || []) { if (f.pts?.length) take(segDist(f.pts.length > 1 ? flatten(f) : [f.pts[0], f.pts[0]], w), { from: { kind: 'feature', id: f.id }, name: f.name, what: 'feature' }); }
  if (kinds.includes('alignment')) for (const a of P.state.alignments || []) { const al = P.alignment(a); const pl = al?.ok ? al.polyline(Infinity, Math.PI / 90) : null; if (pl) take(segDist(pl, w), { from: { kind: 'alignment', id: a.id }, name: a.name, what: 'alignment' }); }
  if (kinds.includes('offset')) for (const o of P.state.offsetAlignments || []) { const oa = P.offsetAlignment(o); const pl = oa?.ok ? oa.polyline(Infinity, Math.PI / 90) : null; if (pl) take(segDist(pl, w), { from: { kind: 'offset', id: o.id }, name: o.name, what: 'offset' }); }
  return best;
}

/** The alignment and offset alignment ids a corridor's targets (its WL.25 list and its templates' point targets) name. */
export function targetIds(c) {
  const ids = new Set();
  const see = (f) => { if (f && (f.kind === 'alignment' || f.kind === 'offset')) ids.add(f.id); };
  for (const g of c?.targets || []) see(g.from);
  for (const r of c?.regions || []) for (const sd of [r.L, r.R]) for (const u of [...(sd.uses || []), sd.end]) for (const f of Object.values(u?.targets || {})) see(f);
  return ids;
}
