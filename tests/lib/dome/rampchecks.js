/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rampchecks.js — the dome's ramps, steps and raised areas in the Design checks (0.12.1 DOME.35, lane ramps). Host-free, DOM-free; millimetres.
 *
 * Four checks, every limit a STARTING FIGURE OF OURS ("not from a standard") that the person types over (pitfalls.js `cleanPitfallInput`: `rampSlope`, `rampRise`; the guard
 * check reads the person's own guard figures of the Raised floors and ramps section, `guards.drop` and the guard height; the headroom check reads the design's own headroom box):
 *   rampsteep    a ramp whose centre line is steeper than 1 in `rampSlope` (the walking line; a curved or round-the-wall ramp is steeper still on its inner edge: shown)
 *   ramplanding  a flight that climbs more than `rampRise` before a landing (a ramp with no landing, or landings too far apart)
 *   ramphead     the least headroom along the way (under the shell, or under a floor above) is less than the headroom the design asks for
 *   rampguard    a raised or sunk area, a way down or a ramp with a drop above the guard figure and no guard (no guard height typed, or the edge's guard switched off)
 * These are about whether the way works to walk, not about elements running into each other; no word of a code is used. What they do not see: a ramp's width, a guard's
 * strength, a handrail's graspable size, the surface; the headroom is the dome's own ceiling line, a floor above is checked by the dome's own floor checks.
 *
 * rampFindings(result, raw, v) → findings in the shape of pitfalls.js (problem 8).
 */
const fig = (id, value, unit) => ({ id, value, unit });
const mk = (kind, level, vars, figures, fix, n) => ({ id: kind + '.' + n, kind, problem: 8, level, title: 'dome.pit.' + kind + '.title', why: 'dome.pit.' + kind + '.why', vars: { ...vars, n }, figures, fix });
const fixOf = (kind, patch, vars = {}) => ({ label: 'dome.pit.' + kind + '.fix', vars, patch });
const EPS = 1e-6;

/** A copy of raw[list] with entry `i` changed by `fn` (a copy of the raw row; nothing is touched). */
function change(raw, list, i, fn, j = null) {
  const out = (Array.isArray(raw[list]) ? raw[list] : []).map((x) => (x && typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x));
  if (!out[i]) return null;
  if (j === null) fn(out[i]); else { const dl = Array.isArray(out[i].downs) ? out[i].downs : []; if (!dl[j]) return null; fn(dl[j]); }
  return { raw: { [list]: out } };
}

export function rampFindings(result, raw, v) {
  const R = result.ramps, out = [];
  if (!R || (!R.platforms.length && !R.pramps.length)) return out;
  const d = result.design, gin = (R.input && R.guards) || R.guards || {}, drop = gin.drop || 0, hasGuard = !!gin.guard;
  const inP = (n) => ((R.input && R.input.platforms) || []).find((x) => x.n === n) || {};
  const inQ = (n) => ((R.input && R.input.pramps) || []).find((x) => x.n === n) || {};
  let ways = 0, checked = 0;
  for (const p of R.platforms) {
    if (!p.used) continue;
    const pin = inP(p.n), pi = p.n - 1;
    // a drop at the edge of the area itself
    if (p.height > drop + EPS && (!hasGuard || pin.rail === 'none')) {
      const fix = hasGuard ? fixOf('rampguard', change(raw, 'platforms', pi, (x) => { delete x.rail; }), {}) : null;
      out.push(mk('rampguard', 'act', { what: p.sunk ? 'sunk' : 'raised', no: p.n, noGuard: !hasGuard }, [fig('drop', p.height, 'mm'), fig('limit', drop, 'mm')], fix && fix.patch ? fix : null, 'a' + p.n));
    }
    for (const dn of p.downs) {
      ways++;
      const dIn = (pin.downs || []).find((x) => x.n === dn.n) || {}, dj = dn.n - 1;
      if (dn.kind !== 'steps' && Number.isFinite(dn.slope)) {
        checked++;
        if (dn.slope < v.rampSlope - EPS) {
          const patch = change(raw, 'platforms', pi, (x) => { x.slope = v.rampSlope; }, dj);
          out.push(mk('rampsteep', 'look', { what: dn.kind === 'curved' ? 'curved' : 'ramp', no: p.n + '.' + dn.n }, [fig('slope', dn.slope, 'ratio'), fig('limit', v.rampSlope, 'ratio'), ...(Number.isFinite(dn.slopeInner) ? [fig('inner', dn.slopeInner, 'ratio')] : [])], patch ? fixOf('rampsteep', patch, { limit: v.rampSlope }) : null, 'd' + p.n + '-' + dn.n));
        }
        if (dn.flights > 0 && dn.rise / dn.flights > v.rampRise + EPS) {
          const patch = change(raw, 'platforms', pi, (x) => { x.landingEvery = v.rampRise; }, dj);
          out.push(mk('ramplanding', 'look', { no: p.n + '.' + dn.n }, [fig('flight', dn.rise / dn.flights, 'mm'), fig('limit', v.rampRise, 'mm')], patch ? fixOf('ramplanding', patch) : null, 'd' + p.n + '-' + dn.n));
        }
      }
      if (dn.head && Number.isFinite(dn.head.min) && dn.head.min < d.headroom - EPS) out.push(mk('ramphead', 'act', { no: p.n + '.' + dn.n }, [fig('least', Math.max(0, dn.head.min), 'mm'), fig('limit', d.headroom, 'mm'), fig('at', dn.head.z, 'mm')], null, 'd' + p.n + '-' + dn.n));
      if (p.height > drop + EPS && hasGuard && dIn.rail === 'none') {
        const patch = change(raw, 'platforms', pi, (x) => { delete x.rail; }, dj);
        out.push(mk('rampguard', 'act', { what: 'way', no: p.n + '.' + dn.n, noGuard: !hasGuard }, [fig('drop', p.height, 'mm'), fig('limit', drop, 'mm')], patch ? fixOf('rampguard', patch) : null, 'd' + p.n + '-' + dn.n));
      }
    }
  }
  for (const q of R.pramps) {
    if (!q.used) continue;
    ways++; checked++;
    const qin = inQ(q.n), qi = q.n - 1, H = q.head;
    const centre = q.slope && q.slope.centre > 0 ? q.slope.centre : q.slopeInput;
    if (Number.isFinite(centre) && centre < v.rampSlope - EPS) out.push(mk('rampsteep', 'look', { what: 'round', no: q.n }, [fig('slope', centre, 'ratio'), fig('limit', v.rampSlope, 'ratio'), ...(q.slope && q.slope.inner > 0 ? [fig('inner', q.slope.inner, 'ratio')] : [])], fixOf('rampsteep', change(raw, 'perimeterRamps', qi, (x) => { x.slope = v.rampSlope; }), { limit: v.rampSlope }), 'p' + q.n));
    if (q.flights > 0 && q.rise / q.flights > v.rampRise + EPS) out.push(mk('ramplanding', 'look', { no: 'P' + q.n }, [fig('flight', q.rise / q.flights, 'mm'), fig('limit', v.rampRise, 'mm')], fixOf('ramplanding', change(raw, 'perimeterRamps', qi, (x) => { x.landingEvery = v.rampRise; })), 'p' + q.n));
    if (H && H.centre && Number.isFinite(H.centre.min) && !q.walk) out.push(mk('ramphead', 'act', { no: 'P' + q.n }, [fig('least', Math.max(0, H.centre.min), 'mm'), fig('limit', d.headroom, 'mm'), fig('at', H.centre.z, 'mm')], null, 'p' + q.n));
    if (q.rise > drop + EPS && (!hasGuard || qin.rail === 'none')) out.push(mk('rampguard', 'act', { what: 'round', no: q.n, noGuard: !hasGuard }, [fig('drop', q.rise, 'mm'), fig('limit', drop, 'mm')], hasGuard ? fixOf('rampguard', change(raw, 'perimeterRamps', qi, (x) => { delete x.rail; })) : null, 'p' + q.n));
  }
  if (ways) out.push({ id: 'rampsok', kind: 'rampsok', problem: 8, level: 'ok', title: 'dome.pit.rampsok.title', why: 'dome.pit.rampsok.why', vars: { count: ways }, figures: [fig('ways', ways, ''), fig('slopeLimit', v.rampSlope, 'ratio'), fig('riseLimit', v.rampRise, 'mm')], fix: null });
  void checked;
  return out;
}
