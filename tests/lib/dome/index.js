/* SPDX-License-Identifier: Apache-2.0 */
/**
 * index.js — the dome generator's engine (0.11 Track DOME; brief docs/0.11-DOME-SPEC.md). lib/dome is canonical: add-ons carry byte-identical
 * copies (`node tools/dome/sync.mjs`). Host-free: no DOM here, no app imports; panel.js is the only file that touches a page, and only when called.
 *
 * design(raw, spec) is the whole generator: loose input and an optional spec pack in, everything out.
 */
import { cleanDome, resolve } from './model.js';
import { build } from './build.js';
import { buildFree, needsFree, principalSections, unitsOf } from './freebuild.js';
import { openingExtras } from './openings.js';
import { openingBending } from './opening-bending.js';
import { meridian } from './geometry.js';
import { quantities } from './quantities.js';
import { forces } from './membrane.js';
import { torusForces, partialForces } from './torus.js';
import { bending } from './bending.js';
import { harmonic } from './harmonic.js';
import { creepEffect, cracking } from './longterm.js';
import { cleanForceInput } from './forcesin.js';
import { windPattern } from './patterns.js';
import { check, citation } from './spec.js';
import { cleanBarInput, rebar, applyLayout } from './rebar.js';
import { cleanSprayInput, spray } from './spray.js';
import { pitfalls } from './pitfalls.js';   // 0.12.1 DOME.13 (pitfalls): the design checks
import { cleanServiceInput, servicesBuild, laterBuild } from './services.js';
import { cleanRampInput, applyRamps } from './ramps.js';   // 0.12 DOME.11 (ramps): raised floor areas, ways down, ramps round the inside

export * from './model.js';
export * from './geometry.js';
export * from './build.js';
export * from './quantities.js';
export * from './membrane.js';
export * from './torus.js';
export * from './floors.js';
export { buildFree, needsFree, principalSections, unitsOf, openingRegion, placeOpeningsFree, innerSection, GRIDS } from './freebuild.js';
export * from './surface.js';
export { checkJoined, seamKeep, keptArcs } from './joined.js';
export { arrange, trimDome, relate, joinRefusal, footprint, formUnits, layersOf, reach } from './join.js';   // 0.12 DOME.18
export * from './shellfe.js';
export * from './bending.js';
export * from './harmonic.js';
export * from './longterm.js';
export * from './forcesin.js';
export * from './patterns.js';
export * from './forcespanel.js';
export * from './rebar.js';
export * from './spray.js';
export * from './ramps.js';
export * from './openings.js';
export * from './pitfalls.js';
export * from './services.js';
export * from './record.js';
export { shellLines, facePoint, roundPlan } from './pitgeom.js';
export * from './opening-bending.js';
export * from './units.js';
export * from './spec.js';
export * from './drawings.js';
export * from './report.js';
export * from './ifcout.js';
export * from './tess.js';
export { shellAnalysis, shellInput, runShell, vertexField, colorFn, ramp } from './fe3/index.js';   // 0.12 DOME.11 (fe3): the general shell analysis, on demand (design() never runs it)
export { shellBlocks, shellReportLines } from './fe3panel.js';   // 0.12 DOME.7 (hosts-finish): any piece as a closed triangle mesh

/**
 * → { dome (cleaned input), inputProblems, spec, design (every figure set), basis (where each governed figure came from), built { elements,
 *     layout, metrics }, quantities, forces (membrane.js), bending (bending.js), checks (against the spec; [] with none), problems: [{ code, vars }] (the generator's
 *     own remarks) }
 */
export function design(raw = {}, spec = null, opt = {}) {
  const { dome, problems: inputProblems } = cleanDome(raw);
  const { design: d, basis } = resolve(dome, spec);
  // 0.12.1 DOME.13 (pitfalls): an opening marked `later` is left out of the cut (the shell stays whole there); its frame and trim bars come from services.js laterBuild below
  if (d.openings.some((o) => o.later)) { d.laterOpenings = d.openings.filter((o) => o.later).map((o, i) => ({ ...o, n: i + 1 })); d.openings = d.openings.filter((o) => !o.later); }
  // 0.12 DOME.7 (free-shapes): an oval, a long plan or joined domes go to the general builder (freebuild.js); a single round dome stays on the revolved engine
  const free = needsFree(d);
  // 0.12 (openings): a ROUND dome built by the general builder (an arched or parallel-sided opening, an entry) still has the round theory's analysis; only the other plans do not
  const shapeFree = free && !((!d.plan || d.plan === 'round') && !(Array.isArray(d.joined) && d.joined.length));
  const built = free ? buildFree(d, { grid: opt.grid }) : build(d);
  // 0.12 DOME.7 (openings): entries, hoods, and doors and windows as elements, on either builder's openings; a torus keeps its plain openings (the new fields are said to be ignored)
  const partial = d.shape === 'torus' && d.torusOpen > 0;   // 0.12.1 (partial ring): the ring's closed solutions assume a whole ring, so none is printed (see partialForces)
  // 0.12 DOME.34 (ring2): a ring's openings may have arched or segmental heads (ringarch.js) and frames; straight sides, entries, hoods, doors and windows are still not made on its curved face
  if (d.shape === 'torus') {
    if (d.openings.some((o) => !(o.end > 0) && (o.sides || o.entry || o.hood || o.fill))) built.problems.push({ code: 'opening.torus', vars: {} });
    if (built.layout.kept.some((o) => o.headKind === 'arch' || o.headKind === 'segment') || (d.frameWidth > 0 && d.frameExtra > 0)) Object.defineProperty(built.layout, 'main', { value: { cx: 0, cy: 0, a: d.diameter / 2, hs: d.stem }, enumerable: false });   // the section drawing of an opening needs its frame
  }
  else if (built.layout.kept.length) {
    const mainUnit = built.layout.infos ? built.layout.infos[0].unit : unitsOf(d)[0];
    Object.defineProperty(built.layout, 'main', { value: mainUnit, enumerable: false });   // the drawings need the opening's frame
    const ox = openingExtras(d, built.layout.kept, mainUnit);
    built.elements.push(...ox.elements); built.problems.push(...ox.problems); built.layout.openRows = ox.rows;
  }
  // 0.12 DOME.11 (ramps): platforms, steps and ramps down from them, ramps round the inside face; nothing is touched when none is typed
  const rampIn = cleanRampInput(raw), rampRes = rampIn.count ? applyRamps(d, built, rampIn, { grid: opt.grid }) : null;
  for (const e of built.elements) if (!e.objectType) e.objectType = e.name;   // the door and window schedules' "In wall" column reads it
  const q = quantities(d, built);
  // 0.12 DOME.7 (bars-spray): the bar layout and schedule (rebar.js) and the spraying sequence (spray.js); the drawn bars join the element list when switched on
  const barIn = cleanBarInput(raw), sprayIn = cleanSprayInput(raw), rb = rebar(d, built, barIn, spec, { coarse: opt.grid === 'coarse', layBars: !!opt.layBars, rebarResult: opt.rebarResult, keepPieces: !!opt.keepPieces });   // coarse while typing: a quarter of the sampling rows, the fine layout follows (panel.js)
  applyLayout(q, rb);
  if (rb.elements.length) built.elements.push(...rb.elements);
  const sp = spray(d, built, q, rb, sprayIn);
  const ring = built.layout.ring || [];
  // 0.12 DOME.7 / DOME.11 (forces): the force inputs (creep, tensile, uneven snow, temperature, shrinkage ...) are read first: the axisymmetric bending takes temperature and shrinkage
  // a wind pressure table (patterns.js) fitted by harmonics 0 and 1: c1 scales the cos θ pressure, c0 is the same-all-round part (bending.js case windMean); a poor fit is refused
  const fin = cleanForceInput(raw), wp = windPattern(raw), dF = wp && wp.use ? { ...d, wind: d.wind * wp.c1 } : d, dx = { ...dF, ...fin.values, ...(wp && wp.use && d.wind > 0 && Math.abs(wp.c0) > 1e-9 ? { windMean: d.wind * wp.c0 } : {}) };
  // a free shape has no closed analysis here: its principal sections are analysed as round domes (bounds, labelled so); `forces` and `bending` hold the first section's
  const principal = shapeFree ? principalSections(d).map((sct) => { const m2 = meridian(sct.d2); return { ...sct, forces: forces(sct.d2, m2, [], 2000, []), bending: bending(sct.d2, m2, []) }; }) : null;
  const f = shapeFree ? principal[0].forces : partial ? partialForces(d, built) : d.shape === 'torus' ? torusForces(dF, built.layout.meridian, built.layout.kept.filter((o) => o.face !== 'inner')) : forces(dF, built.layout.meridian, built.layout.kept, 2000, ring);
  if (ring.length) f.weights.floors = ring.reduce((t, x) => t + x.weight + x.load, 0);
  const problems = [...built.problems];
  const M = built.metrics;
  if (d.shell < 2 * d.cover + 25) problems.push({ code: 'shell.thin', vars: { shell: d.shell, cover: d.cover } });
  if (d.footingWidth < M.rOut - M.rIn - 1e-6) problems.push({ code: 'footing.narrow', vars: { footing: d.footingWidth, base: Math.round(M.rOut - M.rIn) } });
  if (M.footing[0] <= 0) problems.push({ code: 'footing.wide', vars: {} });
  if (M.clearHeight < d.headroom) problems.push({ code: 'headroom.none', vars: { clear: Math.round(M.clearHeight), headroom: d.headroom } });
  const worst = f.cases.snow || f.cases.dead || null;
  if (shapeFree) problems.push({ code: 'free.bounds', vars: { n: principal.length } });
  if (!shapeFree && worst && worst.maxCompression.stress > d.concreteMPa) problems.push({ code: 'stress.high', vars: { stress: Number(worst.maxCompression.stress.toFixed(1)), strength: d.concreteMPa } });
  const b = shapeFree ? principal[0].bending : partial ? { cases: {}, failed: false, partial: true, notes: [] } : bending(dx, built.layout.meridian, ring);
  if (!shapeFree && b.failed) problems.push({ code: 'bending.failed', vars: {} });
  if (!shapeFree) for (const id of ['wind', 'seismic']) if (f.cases[id] && f.cases[id].floor.withDead.max > 1e-6) problems.push({ code: 'uplift.' + id, vars: { n: Number(f.cases[id].floor.withDead.max.toFixed(1)) } });
  if (!shapeFree && f.buckling && f.buckling.reduced !== null && f.buckling.reduced < 1) problems.push({ code: 'buckling.low', vars: { ratio: Number(f.buckling.reduced.toFixed(2)) } });
  if (q.bars && q.bars.ratioBase < d.rebarRatio - 1e-12) problems.push({ code: 'bars.light', vars: { have: Number(q.bars.ratioBase.toFixed(5)), want: d.rebarRatio } });
  const worstB = b.cases.snow || b.cases.dead || null;
  if (!shapeFree && worstB && worstB.maxCompression.stress > d.concreteMPa) problems.push({ code: 'stress.bending', vars: { stress: Number(worstB.maxCompression.stress.toFixed(1)), strength: d.concreteMPa } });
  // 0.12 DOME.7 (forces): bending under wind, earthquake and uneven snow (harmonic.js), creep and cracked stiffness (longterm.js). Round domes only; anything else says so.
  const inputProblems2 = [...inputProblems, ...fin.problems, ...barIn.problems, ...sprayIn.problems, ...rampIn.problems];
  const wanted = d.wind > 0 || d.seismic > 0 || fin.values.snowUneven > 0 || fin.values.creep > 0 || fin.values.tensile > 0;
  const isRound = (d.shape === 'sphere' || d.shape === 'ellipse' || d.shape === 'torus') && (!d.plan || d.plan === 'round') && !(Array.isArray(d.joined) && d.joined.length);
  let harm = null, longt = { creep: null, cracking: null };
  if (wanted && partial) problems.push({ code: 'forces.partring', vars: {} });
  else if (wanted && !isRound) problems.push({ code: 'forces.shape', vars: {} });
  else if (wanted) {
    try {
      harm = harmonic(dx, built.layout.meridian, { ring });
      if (harm.failed) { problems.push({ code: 'harmonic.failed', vars: {} }); harm = null; } else if (!Object.keys(harm.cases).length) harm = null;
      longt = { creep: creepEffect(dx, built.layout.meridian, undefined, ring), cracking: cracking(dx, built.layout.meridian, { ring }) };
    } catch { problems.push({ code: 'harmonic.failed', vars: {} }); harm = null; }
    if (harm) for (const [id, c] of Object.entries(harm.cases)) if (c.maxCompression.stress > d.concreteMPa) problems.push({ code: 'stress.lateral', vars: { case: id, stress: Number(c.maxCompression.stress.toFixed(1)), strength: d.concreteMPa } });
    const ck = longt.cracking;
    if (ck) {
      if (!ck.bars) problems.push({ code: 'crack.nobars', vars: {} });
      for (const [id, c] of Object.entries(ck.cases)) if (!c.failed && !c.settled) problems.push({ code: 'crack.unsettled', vars: { case: id, n: c.iterations } });
    }
  }
  // 0.12 DOME.7 (openings): the bending round each opening, round domes on the membrane solution only (an oval, a long plan, joined domes and a torus: absent, with a remark)
  const ob = !shapeFree && d.shape !== 'torus' && built.layout.kept.length ? openingBending(d, built.layout.meridian, built.layout.kept, f, ring) : null;
  // 0.12.1 DOME.13 (pitfalls): places for later, penetrations and zones, then the design checks (they read everything above)
  const laterRes = d.laterOpenings ? laterBuild(d, barIn, spec, { grid: opt.grid }) : null;
  if (laterRes) built.elements.push(...laterRes.elements);
  const svcIn = cleanServiceInput(raw), svcRes = svcIn.list.length || svcIn.zones.length ? servicesBuild(d, built, svcIn, dome.openings) : null;
  if (svcRes) built.elements.push(...svcRes.elements);
  // 0.12 DOME.18: the input kept with the result (a copy: the panel goes on editing its own), so that a host can store each dome's own design with it
  const input = raw && typeof raw === 'object' ? JSON.parse(JSON.stringify(raw)) : {};
  const result = { input, dome, inputProblems: inputProblems2, spec, design: d, basis, built, quantities: q, forces: f, bending: b, harmonic: harm, longterm: longt, openingBending: ob, forceInput: { ...fin.values, steelFrom: fin.steelFrom }, windFit: wp, rebar: rb, spray: sp, free, principal, ramps: rampRes, later: laterRes, services: svcRes, problems };
  result.checks = check(d, basis, f, spec);
  result.pitfalls = pitfalls(result, raw);
  { const rows = [
    { id: 'coating.area', group: 'skin', value: result.pitfalls.thermal.coating, unit: 'm2', note: 'renew' },
    ...(laterRes ? [{ id: 'later.frame', group: 'shell', value: laterRes.frameVolume / 1e9, unit: 'm3', note: 'extra' }, { id: 'later.trim.length', group: 'shell', value: laterRes.trimLength, unit: 'm', note: 'extra' }, { id: 'later.trim.mass', group: 'shell', value: laterRes.trimMass, unit: 'kg', note: 'extra' }] : []),
    ...(svcRes ? svcRes.rows : []),
  ].filter((r) => r.value > 0);
    for (const r of rows) { q.rows.push(r); q.byId[r.id] = r.value; }
    // 0.12.1 DOME.35: the concrete the sleeves take out comes off the shell / stem / slab rows (and the sprayed total with the person's allowance); one row says how much
    if (svcRes && svcRes.concreteTaken) {
      let total = 0;
      for (const [id, v] of Object.entries(svcRes.concreteTaken)) { const row = q.rows.find((x) => x.id === id); if (!row) continue; const take = Math.min(v, row.value); row.value -= take; q.byId[id] = row.value; total += take; if (id !== 'concrete.slab') { const sp = q.rows.find((x) => x.id === 'concrete.sprayed'); if (sp) { sp.value = Math.max(0, sp.value - take * (1 + d.waste)); q.byId['concrete.sprayed'] = sp.value; } } }
      if (total > 0) { const r = { id: 'sleeves.concrete', group: 'shell', value: total, unit: 'm3', note: 'taken' }; q.rows.push(r); q.byId[r.id] = total; }
    } }
  // 0.12 DOME.11 (rebar): a pack that words its lap, bend or hook rule as a sentence shows it under Checks (the box stays empty); one that gives a number is wired in rebar.js
  if (spec) for (const rule of ['bars.lap.min', 'bars.bend.min', 'bars.hook']) {
    const rec = (spec.values && spec.values[rule]) || (spec.more && spec.more[rule]);
    if (rec && rec.read !== 'none' && typeof rec.value === 'string' && !result.checks.some((x) => x.rule === rule)) result.checks.push({ code: 'dome.read.' + rule, severity: 'info', key: 'dome.issue.read', vars: { rule, text: rec.value }, rule, read: rec.read, cite: citation(spec, rec) });
  }
  return result;
}
