/* SPDX-License-Identifier: Apache-2.0 */
/**
 * restation.js — a new start station moves everything stationed on the alignment with it (0.13.2, suggestion #2564). No DOM.
 *
 * An alignment's stations are its start station plus the distance along it. The design profile, the corridors' station ranges and what they
 * hold by station are numbers in that same stationing, so changing the start station without them would slide the road along the profile
 * (half of it would lose its grades). `restation(state, alignmentId, delta)` adds `delta` to every station that belongs to the alignment, in place, inside a change():
 *   · its design profile and the other profiles of the alignment (profiles.js): each vertex's station
 *   · its corridors (the first and the others): from, to, each template region's start, each named value's rows, each super elevation table row
 *   · the offset alignments that follow it (their tables run on parent stations): plan and profile table rows, from, to
 *   · the striping on it (each gap's from and to, each sign) and the rail turnouts on it: they are typed as stations of the alignment too
 * Left as they are: saved sample and section lines, and the alignment's railway design.
 *
 *   restation(state, alignmentId, delta) → number of stations moved
 */
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function restation(state, alignmentId, delta) {
  const a = (state?.alignments || []).find((x) => x.id === alignmentId);
  if (!a || !fin(delta) || delta === 0) return 0;
  let n = 0;
  const mv = (o, k) => { if (o && fin(o[k])) { o[k] = Number((o[k] + delta).toPrecision(15)); n++; } };
  for (const p of a.pvis || []) mv(p, 'sta');
  for (const pr of a.profiles || []) for (const p of pr?.pvis || []) mv(p, 'sta');
  for (const c of [a.corridor, ...(a.corridors || [])]) {
    if (!c) continue;
    mv(c, 'from'); mv(c, 'to');
    for (const r of c.regions || []) mv(r, 'from');
    for (const nv of c.named || []) for (const r of nv.rows || []) { mv(r, 'sta0'); mv(r, 'sta1'); }
    for (const rate of c.pc?.rates || []) for (const r of rate.rows || []) mv(r, 'sta');
  }
  for (const rate of a.superTable?.rates || []) for (const r of rate.rows || []) mv(r, 'sta');
  for (const o of state.offsetAlignments || []) {
    if (o.parent !== alignmentId) continue;
    mv(o, 'from'); mv(o, 'to');
    for (const r of o.hz || []) mv(r, 'sta');
    for (const r of o.vt || []) mv(r, 'sta');
  }
  for (const s of state.geo?.stripes || []) {
    if (s.alignment !== alignmentId) continue;
    for (const b of s.plan?.breaks || []) { mv(b, 'from'); mv(b, 'to'); }
    for (const g of s.signs || []) mv(g, 'station');
  }
  for (const u of state.geo?.turnouts || []) if (u.alignment === alignmentId) mv(u, 'station');
  return n;
}
