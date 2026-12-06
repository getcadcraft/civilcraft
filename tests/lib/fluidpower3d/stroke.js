/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stroke.js — hoses on moving ends (FX.766 phase 4, engine side). A cylinder's rod-end port moves along its axis by x in [0, stroke]; the hose is checked
 * at retracted, mid and extended (or the fractions asked for). Nothing here is a motion simulation: three or more still positions, each drawn the same way as a still hose.
 *
 *   strokeMm(circuit, partId) → stroke in mm from the circuit's params (SI metres there), or null
 *   simulatedOf(circuit) → { netMax, label } from the link wrapper's results ("from a run, <date>"), or null
 *   hoseStrokeCheck({ base, moving = 'portB', travel: { dir, stroke }, fractions = [0, 0.5, 1], length = 'auto' | overall mm })
 *       base = the hoseBuild input with the moving port given AT FRACTION 0 (retracted).
 *   → { ok, positions: [{ name, fraction, offset, ok, overall (the length this position needs, auto), lengthMin, minRadius, problems }],
 *       worst: { name, fraction, why }, required (the overall length that satisfies every position, rounded up to the step; null when none was found), fixed (the result at `length` if a number),
 *       summary (text for the schedule column), problems }
 *   With a number for `length`, every position is drawn at that length: a position that is too short or bends tighter than the hose type allows is an error `hose.stroke`.
 */
import { add, mul, unit } from './geom.js';
import { hoseBuild } from './hose.js';
import { problem, r1, say } from './words.js';

export function strokeMm(circuit, partId) {
  const p = circuit.parts.find((x) => x.id === partId);
  return p && p.params && Number.isFinite(p.params.stroke) ? p.params.stroke * 1000 : null;
}

export function simulatedOf(circuit) {
  const l = circuit && circuit.link;
  if (!l || !l.netMax) return null;
  return { netMax: l.netMax, label: 'from a run' + (l.sentAt ? ', ' + String(l.sentAt).slice(0, 10) : '') };   // i18n-ignore: stored as the PressureNote in the IFC property set
}

const NAMES = (f) => (f === 0 ? say('fp3d.stroke.retracted') : f === 1 ? say('fp3d.stroke.extended') : f === 0.5 ? say('fp3d.stroke.mid') : say('fp3d.stroke.percent', { n: Math.round(f * 100) }));

export function hoseStrokeCheck({ base, moving = 'portB', travel, fractions = [0, 0.5, 1], length = 'auto', step = 5 }) {
  const dir = unit(travel.dir), tag = base.tag || '';
  const positions = [];
  for (const f of fractions) {
    const off = mul(dir, travel.stroke * f);
    const port = { ...base[moving], p: add(base[moving].p, off) };
    const input = { ...base, [moving]: port, tag };
    const auto = hoseBuild({ ...input, length: 'auto', step, allowance: 0 });
    const row = { name: NAMES(f), fraction: f, offset: travel.stroke * f, ok: auto.shape.ok, overall: auto.shape.overall, lengthMin: auto.shape.lengthMin, minRadius: auto.shape.minRadius, problems: [] };
    if (typeof length === 'number') {
      const fx = hoseBuild({ ...input, length });
      row.ok = fx.shape.ok; row.minRadius = fx.shape.minRadius; row.fixed = fx.shape;
      for (const p of fx.shape.problems) row.problems.push(problem('hose.stroke', 'error', { tag, where: row.name, why: p.text.replace(/^Hose [^ ]+ /, '').replace(/\.$/, '') }, [{ kind: 'hose', id: tag }]));
    } else if (!auto.shape.ok) row.problems.push(problem('hose.stroke', 'error', { tag, where: row.name, why: say('fp3d.stroke.cannot-min-radius') }, [{ kind: 'hose', id: tag }]));
    positions.push(row);
  }
  // the one length that works at every position: scan up from the longest "shortest" length in steps
  let required = null;
  if (positions.every((p) => Number.isFinite(p.overall))) {
    const start = Math.max(...positions.map((p) => p.overall));
    for (let i = 0; i < 400 && required === null; i++) {
      const L = start + i * step;
      if (fractions.every((f) => hoseBuild({ ...base, [moving]: { ...base[moving], p: add(base[moving].p, mul(dir, travel.stroke * f)) }, tag, length: L }).shape.ok)) required = L;
    }
  }
  const worstRow = [...positions].sort((a, b) => (Number(a.ok) - Number(b.ok)) || (b.overall - a.overall))[0];
  const problems = positions.flatMap((p) => p.problems);
  const worst = { name: worstRow.name, fraction: worstRow.fraction, why: worstRow.ok ? say('fp3d.stroke.needs', { n: r1(worstRow.overall) }) : (worstRow.problems[0] ? worstRow.problems[0].text : say('fp3d.stroke.cannot')) };
  return { ok: positions.every((p) => p.ok) && required !== null, positions, worst, required, summary: say('fp3d.stroke.summary', { name: worst.name, why: worst.why }), problems };
}
