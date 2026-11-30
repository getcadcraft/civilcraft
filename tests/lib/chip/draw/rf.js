/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rf.js — RF devices for the Draw tab (0.12 EC.15.2): a square spiral inductor and a plate capacitor, each drawn from the technology
 * file (rules by id, layers by role: nothing about a process is written here) with a circuit model computed from the drawing.
 * DOM-free.
 *
 *   spiralInductor(tech, { turns, dOut, w, s, thickness?, id? }) → { shapes, pins, name, geometry, model, device }   (lengths in um)
 *   placeSpiral(doc, tech, params) → cell name
 *   spiralModel(geometry, tech) → { L, Rdc, Cs, qAt(f), srf, spice(name) }
 *   plateCapModel(tech, { w, l, plates, id? }) → { C, esr, qAt(f), spice(name) }
 *   mutualParallel(a0, a1, b0, b1, d) → henries (two parallel filaments)
 *   neumann(a0, a1, b0, b1, d, n) → henries, the double integral done numerically (the test's independent check)
 *
 * Inductance, by the Greenhouse method (H. M. Greenhouse, "Design of planar rectangular microelectronic inductors", IEEE Trans.
 * Parts, Hybrids, Packaging 10(2), 1974): the total is the sum of the self inductance of every straight bar plus the mutual
 * inductance of every pair of parallel bars, a minus sign when the currents run opposite ways; bars at right angles have none.
 *   self of a bar, length l, width w, thickness t (F. W. Grover, Inductance Calculations, 1946, the rectangular-bar formula):
 *       L = 2e-7 l [ ln(2l / (w + t)) + 0.50049 + (w + t) / (3l) ]
 *   mutual of two parallel filaments a distance d apart (Neumann's integral done in closed form, Grover):
 *       M = 1e-7 [ F(b1 - a0) - F(b1 - a1) - F(b0 - a0) + F(b0 - a1) ],   F(z) = z asinh(z / d) - sqrt(z² + d²)
 *   The bars are taken as filaments at the geometric mean distance of their two cross-sections (coplanar strips, thickness
 *   neglected; the centre distance when the strips touch).
 * Resistance: sheet resistance × length / width for every strip, plus the cut resistance, from the technology file's rcx tables.
 * Crossing capacitance: the underpass under each turn, plate value from the same tables (an upper bound across the terminals: the
 * real value depends on the voltage along the turns). NOT modeled: capacitance to and loss in the substrate, skin and proximity
 * effect, the pads' own capacitance. So the Q reported is the metal-only value, an upper limit. An aid, not a sign-off model.
 */
import { ruleDb, snapDb } from './tech.js';
import { change, freeName } from './edit.js';
import { msg } from '../messages.js';

const E = (text, code = 'rf.size') => Object.assign(new Error(text), { code });
const MU0_4PI = 1e-7;

// ------------------------------------------------------------------ inductance
const F = (z, d) => z * Math.asinh(z / d) - Math.sqrt(z * z + d * d);
/** Mutual inductance of two parallel filaments on the same axis range [a0,a1] and [b0,b1] (metres), a distance d apart (metres). */
export function mutualParallel(a0, a1, b0, b1, d) { return MU0_4PI * (F(b1 - a0, d) - F(b1 - a1, d) - F(b0 - a0, d) + F(b0 - a1, d)); }
/** The same by numerical integration of the Neumann double integral (midpoint rule, n x n). */
export function neumann(a0, a1, b0, b1, d, n = 400) {
  let s = 0; const ha = (a1 - a0) / n, hb = (b1 - b0) / n;
  for (let i = 0; i < n; i++) { const x = a0 + (i + 0.5) * ha; for (let j = 0; j < n; j++) { const y = b0 + (j + 0.5) * hb; s += 1 / Math.sqrt((x - y) * (x - y) + d * d); } }
  return MU0_4PI * s * ha * hb;
}
/** Self inductance of a straight rectangular bar, metres. */
export const selfBar = (l, w, t) => 2e-7 * l * (Math.log(2 * l / (w + t)) + 0.50049 + (w + t) / (3 * l));

/** Segments of a square spiral: centre-line points in um, one record per straight bar. */
export function spiralSegments(turns, dOut, w, s) {
  const p = w + s, a0 = dOut - w, segs = [];
  let x = 0, y = 0;
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let k = 0; k < 4 * turns; k++) {
    const L = k < 2 ? a0 : a0 - p * Math.floor(k / 2);   // right a0, up a0, left a0 - p, down a0 - p, right a0 - 2p, …
    const [dx, dy] = dirs[k % 4];
    segs.push({ x0: x, y0: y, x1: x + dx * L, y1: y + dy * L, len: L, dir: k % 4 });
    x += dx * L; y += dy * L;
  }
  return segs;
}

/** Geometric mean distance of two equal coplanar strips of width w whose centre lines are D apart (thickness neglected): exp(mean ln|x - y|). */
const gmdCache = new Map();
export function gmd(D, w) {
  const k = D.toFixed(6) + '/' + w.toFixed(6); let v = gmdCache.get(k); if (v !== undefined) return v;
  const n = 24; let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += Math.log(Math.abs(D + ((i + 0.5) / n - (j + 0.5) / n) * w));
  v = Math.exp(sum / (n * n)); gmdCache.set(k, v); return v;
}

/** Inductance in henries of the segments (um) with width w and thickness t (um): Greenhouse. */
export function greenhouse(segs, w, t) {
  const um = 1e-6; let L = 0;
  for (const s of segs) L += selfBar(s.len * um, w * um, t * um);
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const a = segs[i], b = segs[j], aH = a.dir % 2 === 0, bH = b.dir % 2 === 0;
    if (aH !== bH) continue;                       // at right angles: no mutual inductance
    const same = (a.dir === b.dir);
    const D = aH ? Math.abs(a.y0 - b.y0) : Math.abs(a.x0 - b.x0);
    if (D <= 0) continue;
    const d = D > w ? gmd(D, w) : D;          // bars of a width w: filaments at the geometric mean distance of the two cross-sections
    const [a0, a1] = aH ? [Math.min(a.x0, a.x1), Math.max(a.x0, a.x1)] : [Math.min(a.y0, a.y1), Math.max(a.y0, a.y1)];
    const [b0, b1] = aH ? [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)] : [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
    L += 2 * (same ? 1 : -1) * mutualParallel(a0 * um, a1 * um, b0 * um, b1 * um, d * um);
  }
  return L;
}

// ------------------------------------------------------------------ the spiral
export function spiralInductor(tech, params = {}, id = 'spiral') {
  const d = tech.devices[id];
  if (!d || d.kind !== 'ind') throw E(msg('chip.say.draw.rf.the_technology_file_has_no_spiral', { id }), 'rf.nodevice');
  const R = (role) => { if (!d.rules || !d.rules[role]) throw E(msg('chip.say.draw.rf.device_needs_the_rule_for', { id, role }), 'rf.norule'); return ruleDb(tech, d.rules[role]); };
  const lay = (role) => { const n = d.layers && d.layers[role]; if (!n || !tech.byName.has(n)) throw E(msg('chip.say.draw.rf.device_needs_the_layer_for', { id, role }), 'rf.nolayer'); return n; };
  const K = tech.dbPerUm, snap = (v) => snapDb(tech, v), up = (v) => Math.ceil(v / (2 * Math.max(1, tech.db(tech.grid)))) * 2 * Math.max(1, tech.db(tech.grid));
  const top = lay('top'), under = lay('under'), via = lay('via');
  const n = Math.round(Number(params.turns));
  if (!(n >= 1 && n <= 40)) throw E(msg('chip.say.draw.rf.the_number_of_turns_is_1'));
  const w = up(snap(tech.db(Number(params.w ?? R('topWidth') / K)))), minW = R('topWidth');
  if (!(w >= minW)) throw E(msg('chip.say.draw.rf.the_width_is_smaller_than_the', { value: minW / K }));
  const cs = R('viaSize'), padSide = up(cs + 2 * R('topEncVia')), pad = Math.max(w, padSide);
  const minS = R('topSpace') + Math.ceil((pad - w) / 2);
  const s = up(snap(tech.db(Number(params.s ?? (minS / K + 0.02)))));
  if (s < minS) throw E(msg('chip.say.draw.rf.the_spacing_is_smaller_than_the', { value: minS / K }));
  const dOut = snap(tech.db(Number(params.dOut)));
  if (!Number.isFinite(dOut)) throw E(msg('chip.say.draw.rf.the_outer_size_is_not_a'));
  const p = w + s, a0 = dOut - w, lastLen = a0 - (2 * n - 1) * p;
  if (lastLen < 2 * p) throw E(msg('chip.say.draw.rf.the_outer_size_is_too_small', { n, value: Math.max(0, lastLen) / K }));
  const uw = up(Math.max(R('underWidth'), cs + 2 * R('underEncVia2'), cs + 2 * R('underEncVia')));
  const half = (v) => Math.round(v / 2);
  const shapes = [], rect = (layer, x0, y0, x1, y1) => shapes.push({ kind: 'rect', layer, box: [x0, y0, x1, y1] });
  // spiral bars (centre line in database units; each bar runs half a width past both ends so corners are filled)
  const segsDb = [];
  { let x = 0, y = 0; const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let k = 0; k < 4 * n; k++) { const L = k < 2 ? a0 : a0 - p * Math.floor(k / 2), [dx, dy] = dirs[k % 4]; segsDb.push({ x0: x, y0: y, x1: x + dx * L, y1: y + dy * L, len: L, dir: k % 4 }); x += dx * L; y += dy * L; } }
  const hw = half(w);
  for (const g of segsDb) rect(top, Math.min(g.x0, g.x1) - hw, Math.min(g.y0, g.y1) - hw, Math.max(g.x0, g.x1) + hw, Math.max(g.y0, g.y1) + hw);
  // inner end at (n p, n p): pad, via, underpass to the left, outside the outer turn: via, pad
  const ex = n * p, ey = n * p, hp = half(pad), hv = half(cs), hu = half(uw);
  const outerX = -p;                              // the outer via: one pitch to the left of the outermost bar's centre line
  rect(top, ex - hp, ey - hp, ex + hp, ey + hp);
  rect(via, ex - hv, ey - hv, ex + hv, ey + hv);
  rect(under, outerX - hu, ey - hu, ex + hu, ey + hu);
  rect(via, outerX - hv, ey - hv, outerX + hv, ey + hv);
  const areaMin = d.rules.topArea ? tech.db(tech.rules.find((r) => r.id === d.rules.topArea)?.min ?? 0) * K : 0;      // the smallest merged shape: the outer pad grows outwards to reach it
  const padW = Math.max(2 * hp, up(Math.ceil(areaMin / (2 * hp))));
  rect(top, outerX + hp - padW, ey - hp, outerX + hp, ey + hp);
  const pins = [
    { name: 'p1', layer: top, box: [-hw, -hw, hw + 0, hw], role: 'p1' },
    { name: 'p2', layer: top, box: [outerX + hp - padW, ey - hp, outerX + hp, ey + hp], role: 'p2' }];
  const geometry = { turns: n, dOutUm: dOut / K, wUm: w / K, sUm: s / K, pitchUm: p / K, thicknessUm: Number(params.thickness ?? d.thicknessUm), lengthUm: segsDb.reduce((a, g) => a + g.len, 0) / K, underLengthUm: (ex - outerX) / K, underWidthUm: uw / K, crossings: n, bars: segsDb.length, top, under, via, innerOpeningUm: lastLen / K };
  const model = spiralModel(geometry, tech, segsDb.map((g) => ({ x0: g.x0 / K, y0: g.y0 / K, x1: g.x1 / K, y1: g.y1 / K, len: g.len / K, dir: g.dir })));
  const name = id + '_n' + n + '_d' + String(+(dOut / K).toPrecision(5)).replace('.', 'p') + '_w' + String(+(w / K).toPrecision(4)).replace('.', 'p');
  return { shapes, name, geometry, model, device: { kind: 'ind', type: id, model: '', params: { turns: n, dOut: dOut / K, w: w / K, s: s / K }, pins, elements: [{ type: 'L', a: 'p1', b: '~m', value: model.L }, { type: 'R', a: '~m', b: 'p2', value: model.Rdc }, { type: 'C', a: 'p1', b: 'p2', value: model.Cs }] } };
}

export function spiralModel(g, tech, segs = null) {
  const rcx = tech.rcx || {}, sh = (l) => rcx.sheetOhms?.[l], cut = rcx.cutOhms?.[g.via] ?? 0;
  const bars = segs || spiralSegments(g.turns, g.dOutUm, g.wUm, g.sUm);
  const L = greenhouse(bars, g.wUm, g.thicknessUm);
  const rTop = (sh(g.top) ?? 0) * g.lengthUm / g.wUm, rUnder = (sh(g.under) ?? 0) * g.underLengthUm / g.underWidthUm;
  const Rdc = rTop + rUnder + 2 * cut;
  const plate = rcx.plateAFPerUm2?.[g.under + '/' + g.top] ?? 0;
  const Cs = plate * 1e-18 * g.crossings * g.wUm * g.underWidthUm;
  const qAt = (f) => (Rdc > 0 ? 2 * Math.PI * f * L / Rdc : Infinity);
  const srf = Cs > 0 ? 1 / (2 * Math.PI * Math.sqrt(L * Cs)) : Infinity;
  const spice = (name = 'spiral') => ['* spiral inductor, ' + g.turns + ' turns, ' + g.dOutUm + ' um (CadCraft Chip design): metal only, no substrate', '.subckt ' + name + ' p1 p2', 'L1 p1 m ' + +L.toPrecision(6), 'R1 m p2 ' + +Rdc.toPrecision(6), 'C1 p1 p2 ' + +Cs.toPrecision(6), '.ends ' + name, ''].join('\n');   // i18n-ignore: SPICE comment written to a netlist file
  return { L, Rdc, Cs, rTop, rUnder, qAt, srf, spice, turns: g.turns };
}

/** Add the spiral as a cell of the document (one undo step). Returns the cell's name. */
export function placeSpiral(doc, tech, params = {}, id = 'spiral') {
  const g = spiralInductor(tech, params, id), name = freeName(doc, g.name.replace(/[^\w$.-]/g, '_'));
  change(doc, [name], () => {
    const cell = { name, shapes: [], refs: [], labels: [], device: g.device };
    for (const s of g.shapes) { const l = tech.byName.get(s.layer); cell.shapes.push({ id: doc.next++, kind: 'rect', l: l.gds[0], d: l.gds[1], box: s.box.slice() }); }
    doc.cells[name] = cell; doc.order.push(name);
  });
  return name;
}

// ------------------------------------------------------------------ plate capacitor
/** Capacitance and series resistance of the capacitor the generator draws (two plates w x l, current along l, a tab at each end). */
export function plateCapModel(tech, params = {}, id = 'capacitor') {
  const d = tech.devices[id];
  if (!d || d.kind !== 'cap') throw E(msg('chip.say.draw.rf.the_technology_file_has_no_capacitor', { id }), 'rf.nodevice');
  const pl = (d.plates || [])[Math.round(Number(params.plates ?? 0))];
  if (!pl) throw E(msg('chip.say.draw.rf.the_technology_file_has_no_such'), 'rf.noplates');
  const w = Number(params.w), l = Number(params.l);
  if (!(w > 0 && l > 0)) throw E(msg('chip.say.draw.rf.width_and_length_must_be_above'));
  const sh = tech.rcx?.sheetOhms || {}, rl = sh[pl.lower] ?? 0, ru = sh[pl.upper] ?? 0;
  const C = pl.aFPerUm2 * 1e-18 * w * l;
  // each plate is a resistive sheet carrying the charging current from one end: the distributed-RC result is R_total / 3
  const tab = d.tab ?? 0.5, esr = (rl + ru) * l / (3 * w) + (rl + ru) * tab / Math.min(w, Math.max(0.3, w));
  const qAt = (f) => 1 / (2 * Math.PI * f * C * esr);
  const spice = (name = 'platecap') => ['* plate capacitor ' + pl.lower + '/' + pl.upper + ', ' + w + ' x ' + l + ' um (CadCraft Chip design): plate capacitance and series resistance only', '.subckt ' + name + ' top bottom', 'C1 top m ' + +C.toPrecision(6), 'R1 m bottom ' + +esr.toPrecision(6), '.ends ' + name, ''].join('\n');   // i18n-ignore: SPICE comment written to a netlist file
  return { C, esr, qAt, spice, areaUm2: w * l, density: pl.aFPerUm2, lower: pl.lower, upper: pl.upper };
}
