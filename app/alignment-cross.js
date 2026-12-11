/* SPDX-License-Identifier: Apache-2.0 */
/**
 * alignment-cross.js — alignments that cross an alignment, for its profile view (0.13 FX.846, s-2488). No DOM.
 *
 *   crossingAlignments(al, others, { profileOf }) → [{ id, name, construction?, crossings: [{ sta, sta2, z }] }]
 *     al      the built alignment the profile is of
 *     others  [{ id, name, al (built), construction? }]  every other alignment
 *     sta     the station of the crossing along `al` (the profile's own axis), sta2 the station along the crossing alignment
 *     z       the elevation of the crossing alignment at the crossing, read from its active profile (profileOf(other) → a built profile
 *             with elevationAt, or null); null when it has no profile (or the crossing is off it): the crossing is still listed
 *   Centerlines meet exactly (line × line, line × arc, arc × arc by the circle equations of featureline.js); a spiral is met through
 *   its straight pieces. Alignments that only touch along a shared stretch give no single crossing. A crossing found twice at a shared
 *   joint is kept once. Sorted by station.
 */
import { crossElement, crossArcElement } from './featureline.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function crossingAlignments(al, others, { profileOf = () => null } = {}) {
  const out = [];
  if (!al?.ok || !al.elements?.length) return out;
  const mine = al.pieces();
  for (const o of others || []) {
    if (!o?.al?.ok || !o.al.elements?.length) continue;
    const prof = profileOf(o);
    const hits = [];
    for (const p of o.al.pieces()) for (const e of mine) {
      const found = p.type === 'arc'
        ? crossArcElement(e, { cx: p.c.x, cy: p.c.y, r: p.r, a0: p.a0, sweep: (p.ccw ? 1 : -1) * p.delta }).map((c) => ({ sta: c.sta, sta2: p.sta + c.t * p.len }))
        : crossElement(e, p.p0, p.p1).map((c) => ({ sta: c.sta, sta2: p.sta + c.t * p.len }));
      hits.push(...found);
    }
    hits.sort((a, b) => a.sta - b.sta);
    const kept = hits.filter((h, k) => !k || Math.abs(h.sta - hits[k - 1].sta) > 1e-6 || Math.abs(h.sta2 - hits[k - 1].sta2) > 1e-6);
    if (!kept.length) continue;
    out.push({ id: o.id, name: o.name, ...(o.construction ? { construction: true } : {}),
      crossings: kept.map((h) => { const z = prof ? prof.elevationAt(h.sta2) : null; return { sta: h.sta, sta2: h.sta2, z: fin(z) ? z : null }; }) });
  }
  return out;
}
