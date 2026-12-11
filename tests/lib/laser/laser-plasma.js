/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-plasma.js — G-code for a plasma cutter from the laser plan (MW.99). DOM-free; imports laser-model.js and laser-geom.js only.
 * A plasma job is written to a file and checked by reading the file; nothing here drives a machine.
 *
 * What it writes (heights in mm from the work zero, up is positive; our starting values are for testing on scrap):
 *   header comments (English) · G21 G90 G17 · M5 · optional M8 (only when `air` is ticked) · G0 Z<travelZ>
 *   per cut path: G0 X Y · [touch-off: G38.2 Z-<distance> F<feed>, G92 Z<offset>] · G0 Z<pierceZ> · M3 · G4 P<pierceTime> ·
 *                 G1 Z<cutZ> F<zFeed> · G1 X Y F<speed> … · M5 · [G4 P<endPause>] · G0 Z<travelZ>
 *   end: M5 · optional M9 · G0 X0 Y0
 * No S word, no $32, no M4. Between M3 and M5 there is only the pierce pause, the plunge and the G1 moves of one path.
 * G92 after a probe makes the plate surface the new Z zero on purpose (a comment line says so).
 * Cut order: holes before the shape that holds them, across all cut layers (closed paths, by containment); the plan already
 * does this inside one layer. The laser's own pierce dwell, perforation and extra passes are not used (one pass; a note says so).
 *
 *   plasmaProblems(job, plan) → { stops: [problem], notes: [problem] }   problem = { code, layer?, … } (words are the panel's, keys laser.plasma-*)
 *   plasmaLines(job, plan, { comments, returnToOrigin, header }) → [line]
 *   plasmaBlocks(plan) → [{ layer, speed, moves, pierce: {x, y}, closed, depth }] the paths in the order they are cut
 */
const fmt = (v) => { const s = (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3); return s.replace(/\.?0+$/, '') || '0'; };      // as laser-gcode.js
import { depths } from './laser-geom.js';
import { registerComments } from './laser-register.js';

/** The cutting paths of the plan, holes first. A block's `moves` run from its start (a rapid) to its last cutting move; `pierce` is where the torch fires. */
export function plasmaBlocks(plan) {
  const out = [];
  for (const op of plan.ops) {
    if (op.mode !== 'cut') continue;
    let cur = null;
    for (const mv of op.moves) {
      if (mv.pass === 'rest' || mv.note) continue;
      if (mv.start) { cur = { layer: op.layer, speed: op.speed, start: mv, moves: [] }; out.push(cur); continue; }
      if (!cur || mv.dwell) continue;
      cur.moves.push(mv);
    }
  }
  const blocks = out.filter((b) => b.moves.length);
  // containment: the outline is every move but a lead-in/out (the join point closes it); closed when it ends where it began
  const polys = [], idx = [];
  blocks.forEach((b, i) => {
    const pts = b.moves.filter((m) => !m.lead || m.join).map((m) => ({ x: m.x, y: m.y }));
    const join = b.moves.find((m) => m.join);
    const first = join || b.start;
    b.closed = pts.length >= 3 && Math.hypot(pts[pts.length - 1].x - first.x, pts[pts.length - 1].y - first.y) < 1e-6 && !b.moves.some((m) => m.s === 0);
    b.depth = 0;
    if (b.closed) { polys.push(pts); idx.push(i); }
  });
  const d = depths(polys);
  idx.forEach((i, k) => { blocks[i].depth = d[k]; });
  return blocks.map((b, i) => ({ b, i })).sort((p, q) => q.b.depth - p.b.depth || p.i - q.i).map((p) => p.b);
}

export function plasmaProblems(job, plan) {
  const m = job.machine, stops = [], notes = [];
  for (const l of job.layers) if (l.mode !== 'cut' && l.mode !== 'off') stops.push({ code: 'plasma-layer', layer: l.name, mode: l.mode });
  for (const l of job.layers) if (l.mode === 'cut' && Array.isArray(l.more) && l.more.length) stops.push({ code: 'plasma-layer', layer: l.name, mode: l.more[0].mode });
  if (m.cutZ > m.pierceZ + 1e-9) stops.push({ code: 'plasma-cut-high', cut: m.cutZ, pierce: m.pierceZ });
  if (m.pierceZ > m.travelZ + 1e-9) stops.push({ code: 'plasma-pierce-high', pierce: m.pierceZ, travel: m.travelZ });
  for (const [name, v] of [['travel', m.travelZ], ['pierce', m.pierceZ], ['cut', m.cutZ]]) if (v < m.zMin - 1e-9 || v > m.zMax + 1e-9) stops.push({ code: 'plasma-limit', which: name, z: v, lo: m.zMin, hi: m.zMax });
  if (!(m.pierceTime > 0)) notes.push({ code: 'plasma-no-pierce-time' });
  const cutting = job.layers.filter((l) => l.mode === 'cut');
  for (const l of cutting) if (l.passes > 1) notes.push({ code: 'plasma-passes', layer: l.name, n: l.passes });
  for (const l of cutting) if (l.perf || l.pierce) notes.push({ code: 'plasma-ignored', layer: l.name });
  let short = 0;
  for (const b of plasmaBlocks(plan)) {
    const join = b.moves.find((q) => q.join);
    if (join) {
      const lin = b.moves.slice(0, b.moves.indexOf(join) + 1);
      let len = 0, px = b.start.x, py = b.start.y;
      for (const q of lin) { len += Math.hypot(q.x - px, q.y - py); px = q.x; py = q.y; }
      const rest = b.moves.slice(b.moves.indexOf(join) + 1).reduce((s, q) => { const d = Math.hypot(q.x - px, q.y - py); px = q.x; py = q.y; return s + d; }, 0);
      if (rest < len - 1e-9) short++;
    }
  }
  if (short) stops.push({ code: 'plasma-short', n: short });
  return { stops, notes };
}

export function plasmaLines(job, plan, { comments = true, returnToOrigin = true, header = true } = {}) {
  const m = job.machine, L = [];
  const c = (t) => { if (comments) L.push('; ' + String(t).replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 70)); };
  const blocks = plasmaBlocks(plan), to = m.touchOff || { on: false };
  if (header) {
    /* i18n-ignore-start: comment lines inside the G-code file, always English (a controller and a machinist read them) */
    c('CadCraft plasma job');
    if (plan.bounds) c('size ' + fmt(plan.bounds.x1 - plan.bounds.x0) + ' x ' + fmt(plan.bounds.y1 - plan.bounds.y0) + ' mm, ' + blocks.length + ' cut(s)');
    if (plan.register) registerComments(plan.register).forEach(c);       // MW.104
    else c(job.place ? 'job placed on the bed: X0 Y0 is the bed corner, set the work zero there' : job.origin === 'drawing' ? 'X0 Y0 is the drawing origin' : 'X0 Y0 is the job lower left corner: set the work zero there');
    c('Z0 is the plate surface; heights: travel ' + fmt(m.travelZ) + ' pierce ' + fmt(m.pierceZ) + ' cut ' + fmt(m.cutZ));
    if (to.on) c('touch-off: G92 after the probe sets the plate surface as Z ' + fmt(to.offset));
    c('start values are for testing on scrap first');
    /* i18n-ignore-end */
    L.push('G21', 'G90', 'G17', 'M5');
    if (m.air) L.push('M8');
    L.push('G0 Z' + fmt(m.travelZ));
  }
  for (const b of blocks) {
    c('layer ' + b.layer + ': cut at ' + fmt(b.speed) + ' mm/min');   // i18n-ignore: comment text written into the G-code file
    L.push('G0 X' + fmt(b.start.x) + ' Y' + fmt(b.start.y));
    if (to.on) L.push('G38.2 Z-' + fmt(to.distance) + ' F' + fmt(to.feed), 'G92 Z' + fmt(to.offset));
    L.push('G0 Z' + fmt(m.pierceZ), 'M3', 'G4 P' + fmt(m.pierceTime), 'G1 Z' + fmt(m.cutZ) + ' F' + fmt(m.zFeed));
    b.moves.forEach((mv, k) => L.push('G1 X' + fmt(mv.x) + ' Y' + fmt(mv.y) + (k === 0 ? ' F' + fmt(b.speed) : '')));
    L.push('M5');
    if (m.endPause > 0) L.push('G4 P' + fmt(m.endPause));
    L.push('G0 Z' + fmt(m.travelZ));
  }
  if (header) {
    L.push('M5');
    if (m.air) L.push('M9');
    if (returnToOrigin) L.push('G0 X0 Y0');
  }
  return L;
}

/** "Frame the job" for a plasma cutter: the head traces the box at travel height with the torch off. */
export function plasmaFrameLines(job, plan, { speed = 3000 } = {}) {
  const b = plan.bounds, m = job.machine;
  if (!b) return [];
  const f = fmt(speed);
  const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]];
  const L = ['G21', 'G90', 'G17', 'M5', 'G0 Z' + fmt(m.travelZ), 'G0 X' + fmt(pts[0][0]) + ' Y' + fmt(pts[0][1])];
  for (let i = 1; i < pts.length; i++) L.push('G1 X' + fmt(pts[i][0]) + ' Y' + fmt(pts[i][1]) + (i === 1 ? ' F' + f : ''));
  L.push('M5', 'G0 X0 Y0');
  return L;
}
