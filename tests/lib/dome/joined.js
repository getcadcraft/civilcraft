/* SPDX-License-Identifier: Apache-2.0 */
/**
 * joined.js — joined domes (0.12 DOME.7, lane free-shapes; the member's "not seeing how to conjoin domes"). Host-free; millimetres.
 *
 * `joined: [{ dx, dy, diameter, height, shape, stem }]` (at most 4) adds round domes beside the first, their centres dx, dy from it. The plan between
 * them is open: each dome's shell is kept where it lies OUTSIDE the others' forms and cut where it meets them (the mask `seamKeep`: the value of the
 * other forms' implicit functions on the part's own surface, kept where >= 0; surface.js clips the grid along its zero line with the crossing found by
 * bisection). All layers of a dome share the trimmed domain, so the layers cut together; the cut faces run along the normal (a sliver of the order of
 * thickness² x seam length differs from cutting exactly along the other dome's surface: stated in the report).
 *
 * Refused with a remark: a dome wholly inside another. Not an error: domes that do not touch are simply separate (remark); a seam whose crest leaves
 * less headroom than `headroom` under it (remark, still built).
 */

/** Points on a unit's form (the stem wall and the dome), for the contact tests. */
export function samplePoints(unit, nu = 48, ns = 16) {
  const pts = [], parts = unit.hs > 0 ? ['stem', 'dome'] : ['dome'];
  for (const part of parts) {
    const sf = unit.surface(part);
    for (let i = 0; i < nu; i++) for (let j = 0; j <= ns; j++) pts.push(sf.P(i / nu, j / ns));
  }
  return pts;
}

/**
 * Check the list of units (the first is the main dome). → { kept (units that stay), problems, touching (per kept unit: touches another) }.
 * `joinedNo(unit)` of a unit is its 1-based place in the person's list (the main is 0).
 */
export function checkJoined(units, d, depthAtCrown) {
  const problems = [], kept = [units[0]];
  const pts = new Map(units.map((u) => [u, samplePoints(u)]));
  const inside = (a, b) => pts.get(a).every((p) => b.F(p[0], p[1], p[2]) < -1e-6);
  for (let k = 1; k < units.length; k++) {
    const u = units[k];
    // wholly inside the main dome or a dome already kept, or the main dome (or one kept) wholly inside it
    if (kept.some((o) => inside(u, o) || inside(o, u))) { problems.push({ code: 'joined.inside', vars: { n: k } }); continue; }
    kept.push(u);
  }
  const touching = new Map();
  for (const u of kept) {
    const t = kept.some((o) => o !== u && (pts.get(u).some((p) => o.F(p[0], p[1], p[2]) < 0) || pts.get(o).some((p) => u.F(p[0], p[1], p[2]) < 0)));
    touching.set(u, t);
    if (!t && kept.length > 1) problems.push({ code: 'joined.apart', vars: { n: units.indexOf(u) } });
  }
  // the crest of each seam: the highest point where one form crosses the other
  const seams = [];
  for (let a = 0; a < kept.length; a++) for (let b = a + 1; b < kept.length; b++) {
    const crest = Math.max(seamCrest(kept[a], kept[b]), seamCrest(kept[b], kept[a]));
    if (!(crest > -Infinity)) continue;
    const tb = depthAtCrown(crest), clear = crest - tb;
    seams.push({ a: units.indexOf(kept[a]), b: units.indexOf(kept[b]), crest, clear });
    if (clear < d.headroom) problems.push({ code: 'joined.seam', vars: { a: units.indexOf(kept[a]), b: units.indexOf(kept[b]), clear: Math.round(clear), headroom: d.headroom } });
  }
  return { kept, problems, touching, seams };
}

/** The highest z at which unit u's dome surface crosses the other form (the zero of other.F along each meridian of u), or -Infinity. */
function seamCrest(u, other) {
  const sf = u.surface('dome'), nu = 90, ns = 40;
  let best = -Infinity;
  for (let i = 0; i < nu; i++) {
    let prev = null;
    for (let j = 0; j <= ns; j++) {
      const s = j / ns, p = sf.P(i / nu, s), g = other.F(p[0], p[1], p[2]);
      if (prev && (prev.g >= 0) !== (g >= 0)) {
        let lo = prev.s, hi = s, glo = prev.g;
        for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2, q = sf.P(i / nu, mid), gm = other.F(q[0], q[1], q[2]); if ((gm >= 0) === (glo >= 0)) lo = mid; else hi = mid; }
        const q = sf.P(i / nu, (lo + hi) / 2); best = Math.max(best, q[2]);
      }
      prev = { s, g };
    }
  }
  return best;
}

/** The mask of one part of a unit against the other forms: min of their implicit functions on the part's surface (kept where >= 0). */
export function seamKeep(others) {
  if (!others.length) return null;
  return (p) => { let g = Infinity; for (const o of others) { const v = o.F(p[0], p[1], p[2]); if (v < g) g = v; } return g; };
}

/**
 * The runs of a unit's base curve (at the floor) that lie outside the other forms: the arcs a ring beam runs along. u0..u1 on the unit's own u axis
 * (u1 may pass 1 where the arc crosses the start), ends found by bisection. → [{ u0, u1 }], or null when the whole curve is outside (a full ring).
 */
export function keptArcs(unit, others, N = 360) {
  if (!others.length) return null;
  const sf = unit.surface(unit.hs > 0 ? 'stem' : 'dome');
  const g = (u) => { const p = sf.P(u, 0); let v = Infinity; for (const o of others) v = Math.min(v, o.F(p[0], p[1], 0)); return v; };
  const flags = Array.from({ length: N }, (_, i) => g(i / N) >= 0);
  if (flags.every((f) => f)) return null;
  if (!flags.some((f) => f)) return [];
  const root = (ua, ub) => { let lo = ua, hi = ub; const ka = g(ua) >= 0; for (let k = 0; k < 36; k++) { const m = (lo + hi) / 2; if ((g(m) >= 0) === ka) lo = m; else hi = m; } return (lo + hi) / 2; };
  const arcs = [];
  for (let i = 0; i < N; i++) {
    if (flags[i] && !flags[(i + N - 1) % N]) {
      let j = i; while (flags[(j + 1) % N]) j++;
      const u0 = root((i - 1) / N, i / N), u1 = root(j / N, (j + 1) / N);
      arcs.push({ u0, u1: u1 < u0 ? u1 + 1 : u1 });
    }
  }
  return arcs;
}
