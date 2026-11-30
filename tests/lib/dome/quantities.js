/* SPDX-License-Identifier: Apache-2.0 */
/**
 * quantities.js — what a dome takes to build and what you get inside it (0.11 DOME.1), from the elements build.js made. Host-free.
 * Results in m, m², m³, kg. These are take-off quantities for a first estimate. The steel is an ESTIMATE from a ratio (ratio × concrete volume
 * × 7850 kg/m³ × two directions), not a bar schedule. With a bar size and a spacing, the bars are counted as one mat at that spacing both ways
 * over the shell's mid-surface (length each way = surface ÷ spacing; laps, the ring beam cage and bars round openings are not in it). The concrete to order adds the person's own allowance for rebound and waste.
 */
const STEEL = 7850;   // kg/m³, the density of steel

/** → { rows: [{ id, group, value, unit, note? }], bars: { length (m), mass (kg), area (mm² a bar), ratioCrown, ratioBase } | null, byId } */
export function quantities(d, built) {
  const { elements, metrics: M } = built;
  const vol = (key) => { const e = elements.find((x) => x.key === key); return e ? e.qty.volume / 1e9 : 0; };
  const shell = vol('shell'), stem = vol('stem'), footing = vol('footing') + vol('footingInner'), slab = vol('slab'), sprayed = shell + stem;
  const floorEls = elements.filter((e) => e.group === 'floors' && !e.framed && !e.ceiling), floorVol = floorEls.reduce((t, e) => t + e.qty.volume / 1e9, 0);
  // 0.12 DOME.30 / DOME.28: framed floors are timber (joists + sheathing), not concrete; the ceiling over the top floor
  const framedEls = elements.filter((e) => e.group === 'floors' && e.framed), ceilEl = elements.find((e) => e.ceiling);
  // 0.12 DOME.11 (ramps): raised floor areas (group platforms) and the flights, treads and landings of ramps and steps (group ramps; their containers carry nothing)
  const sumQ = (group, q) => elements.filter((e) => e.group === group && !e.container).reduce((t, e) => t + (e.qty[q] || 0), 0);
  const upper = (M.floors || []).filter((f) => f.used), upperArea = upper.reduce((t, f) => t + f.area, 0) / 1e6, upperHead = upper.reduce((t, f) => t + f.headroomArea, 0) / 1e6;
  // a mat of bars at one spacing both ways over the shell's mid-surface: each way the total length is the surface ÷ the spacing
  const surface = ((M.formArea - M.openForm + M.innerArea - M.openInner) / 2) / 1e6;
  const bars = d.barDia > 0 && d.barSpacing > 0 ? (() => {
    const each = surface / (d.barSpacing / 1000), area = (Math.PI * d.barDia * d.barDia) / 4;
    return { length: 2 * each, mass: 2 * each * (area / 1e6) * STEEL, area, ratioCrown: area / (d.barSpacing * d.shell), ratioBase: area / (d.barSpacing * (d.shell + d.thicken)), surface };
  })() : null;
  // 0.12 DOME.13: the entries' own foam and membrane (tunnel walls and front wall, group entries), and the whole dome's totals = the dome's own + the entries' (both read from the elements)
  const sumMat = (material) => elements.filter((e) => e.group === 'entries' && e.material === material).reduce((t, e) => t + e.qty.volume, 0) / 1e9;
  const entFoam = sumMat('foam'), entMem = sumMat('membrane'), memV = vol('membrane');
  const rows = [
    { id: 'form.area', group: 'form', value: M.formArea / 1e6, unit: 'm2' },
    { id: 'form.circumference', group: 'form', value: M.baseCircumference / 1000, unit: 'm' },
    { id: 'form.radius', group: 'form', value: M.sphereRadius ? M.sphereRadius / 1000 : 0, unit: 'm' },
    { id: 'form.widest', group: 'form', value: M.widestDiameter > d.diameter + 1e-6 ? M.widestDiameter / 1000 : 0, unit: 'm' },
    { id: 'form.widest.height', group: 'form', value: M.widestDiameter > d.diameter + 1e-6 ? M.widestHeight / 1000 : 0, unit: 'm' },
    { id: 'torus.courtyard', group: 'form', value: M.torus ? (2 * M.torus.courtyard) / 1000 : 0, unit: 'm' },
    ...(M.torus && M.torus.part && !M.torus.part.full ? [   // 0.12.1 (partial ring): the lengths of the two faces and of the whole outline, and the courtyard
      { id: 'ring.outer.length', group: 'form', value: M.torus.part.outerArc / 1000, unit: 'm' }, { id: 'ring.inner.length', group: 'form', value: M.torus.part.innerArc / 1000, unit: 'm' },
      { id: 'ring.outline', group: 'form', value: M.torus.part.outline / 1000, unit: 'm' }, { id: 'ring.courtyard.area', group: 'form', value: M.torus.part.courtyardArea / 1e6, unit: 'm2' }] : []),
    // 0.12 DOME.16: the covered porches: their floor (outside, not in the floor area inside), the framed walls' face (before any door) and what the arches take out of the end shells
    ...((M.torus && M.torus.part && M.torus.part.porches) || []).length ? [
      { id: 'porch.floor.area', group: 'form', value: M.torus.part.porches.reduce((t, q) => t + q.floorArea, 0) / 1e6, unit: 'm2' },
      { id: 'porch.wall.area', group: 'form', value: M.torus.part.porches.reduce((t, q) => t + q.wallArea, 0) / 1e6, unit: 'm2' },
      { id: 'porch.arch.area', group: 'form', value: M.torus.part.porches.reduce((t, q) => t + q.archArea, 0) / 1e6, unit: 'm2' }] : [],
    { id: 'openings.area', group: 'form', value: M.openForm / 1e6, unit: 'm2' },
    { id: 'openings.concrete', group: 'form', value: (M.openShell || 0) / 1e9, unit: 'm3', note: 'saved' },
    { id: 'entries.concrete', group: 'base', value: elements.filter((e) => e.group === 'entries' && e.material === 'concrete').reduce((t, e) => t + e.qty.volume, 0) / 1e9, unit: 'm3' },
    { id: 'hoods.concrete', group: 'base', value: elements.filter((e) => e.group === 'hoods').reduce((t, e) => t + e.qty.volume, 0) / 1e9, unit: 'm3' },
    { id: 'foam.volume', group: 'skin', value: vol('foam'), unit: 'm3' },
    { id: 'foam.area', group: 'skin', value: d.foam > 0 ? (M.formArea - M.openForm) / 1e6 : 0, unit: 'm2' },
    { id: 'membrane.volume', group: 'skin', value: memV, unit: 'm3' },
    { id: 'entries.foam', group: 'skin', value: entFoam, unit: 'm3' },
    { id: 'entries.membrane', group: 'skin', value: entMem, unit: 'm3' },
    { id: 'foam.total', group: 'skin', value: entFoam > 0 ? vol('foam') + entFoam : 0, unit: 'm3', note: 'withentries' },
    { id: 'membrane.total', group: 'skin', value: entMem > 0 ? memV + entMem : 0, unit: 'm3', note: 'withentries' },
    { id: 'concrete.shell', group: 'shell', value: shell, unit: 'm3' },
    { id: 'concrete.stem', group: 'shell', value: stem, unit: 'm3' },
    { id: 'concrete.sprayed', group: 'shell', value: sprayed * (1 + d.waste), unit: 'm3', note: 'allowance' },
    { id: 'concrete.footing', group: 'base', value: footing, unit: 'm3' },
    { id: 'concrete.slab', group: 'base', value: slab, unit: 'm3' },
    { id: 'concrete.floors', group: 'base', value: floorVol, unit: 'm3' },
    ...(framedEls.length ? [
      { id: 'floors.timber', group: 'base', value: framedEls.reduce((t, e) => t + e.qty.volume / 1e9, 0), unit: 'm3' },
      { id: 'floors.joists', group: 'base', value: framedEls.reduce((t, e) => t + (e.qty.joists || 0), 0), unit: 'joists' },
      { id: 'floors.joists.length', group: 'base', value: framedEls.reduce((t, e) => t + (e.qty.joistLength || 0), 0) / 1000, unit: 'm' },
    ] : []),
    ...(ceilEl ? [{ id: 'ceiling.area', group: 'inside', value: ceilEl.qty.area / 1e6, unit: 'm2' }] : []),
    { id: 'platforms.area', group: 'inside', value: sumQ('platforms', 'area') / 1e6, unit: 'm2' },
    { id: 'platforms.concrete', group: 'base', value: sumQ('platforms', 'volume') / 1e9, unit: 'm3' },
    { id: 'ramps.area', group: 'inside', value: sumQ('ramps', 'area') / 1e6, unit: 'm2' },
    { id: 'ramps.concrete', group: 'base', value: sumQ('ramps', 'volume') / 1e9, unit: 'm3' },
    // 0.12 DOME.13 (ramps2): sunk areas (group sunk: the lower slab and the edge walls; the dig is the earth under the old slab) and guards and handrails (group guards, IfcRailing)
    { id: 'sunk.area', group: 'inside', value: sumQ('sunk', 'area') / 1e6, unit: 'm2' },
    { id: 'sunk.concrete', group: 'base', value: sumQ('sunk', 'volume') / 1e9, unit: 'm3' },
    { id: 'sunk.dig', group: 'base', value: sumQ('sunk', 'dig') / 1e9, unit: 'm3', note: 'estimate' },
    { id: 'guards.length', group: 'inside', value: elements.filter((e) => e.group === 'guards' && e.predefined === 'GUARDRAIL').reduce((t, e) => t + (e.qty.length || 0), 0) / 1000, unit: 'm' },
    { id: 'handrails.length', group: 'inside', value: elements.filter((e) => e.group === 'guards' && e.predefined === 'HANDRAIL').reduce((t, e) => t + (e.qty.length || 0), 0) / 1000, unit: 'm' },
    { id: 'guards.posts', group: 'inside', value: sumQ('guards', 'posts'), unit: 'posts' },
    { id: 'concrete.frames', group: 'shell', value: (M.frameVolume || 0) / 1e9, unit: 'm3', note: 'included' },
    { id: 'steel', group: 'shell', value: 2 * d.rebarRatio * (sprayed + footing) * STEEL, unit: 'kg', note: 'estimate' },
    ...(bars ? [{ id: 'bars.length', group: 'shell', value: bars.length, unit: 'm', note: 'nolaps' }, { id: 'bars.mass', group: 'shell', value: bars.mass, unit: 'kg', note: 'nolaps' }] : []),
    { id: 'trench', group: 'base', value: M.trench / 1e9, unit: 'm3', note: 'estimate' },
    { id: 'inside.area', group: 'inside', value: (M.innerArea - M.openInner) / 1e6, unit: 'm2' },
    { id: 'inside.floor', group: 'inside', value: M.floorArea / 1e6, unit: 'm2' },
    { id: 'inside.headroom', group: 'inside', value: M.headroomArea / 1e6, unit: 'm2' },
    { id: 'inside.diameter', group: 'inside', value: (2 * M.floorRadius) / 1000, unit: 'm' },
    { id: 'inside.height', group: 'inside', value: M.clearHeight / 1000, unit: 'm' },
    { id: 'inside.volume', group: 'inside', value: M.insideVolume / 1e9, unit: 'm3' },
    { id: 'floors.ground', group: 'inside', value: (M.groundClear || 0) / 1000, unit: 'm' },
    { id: 'floors.area', group: 'inside', value: upperArea, unit: 'm2' },
    { id: 'floors.headroom', group: 'inside', value: upperHead, unit: 'm2' },
    { id: 'floors.total', group: 'inside', value: upper.length ? M.floorArea / 1e6 + upperArea : 0, unit: 'm2' },
  ].filter((r) => r.value > 0);
  return { rows, bars, byId: Object.fromEntries(rows.map((r) => [r.id, r.value])) };
}
