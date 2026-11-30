/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — what a concrete shell dome is made from (0.11 DOME.1; brief docs/0.11-DOME-SPEC.md). Host-free: no DOM, no app imports.
 *
 * A dome is a plain object of numbers (millimetres unless the name says otherwise). cleanDome() makes one from whatever a person typed;
 * resolve() fills the figures a set of norms governs (shell thickness, cover, concrete strength, steel ratio) from, in order: the person's own
 * figure, the spec pack in force (a side add-on: DOME.4 United States, DOME.5 Europe), and last a STARTING FIGURE.
 *
 * STARTING FIGURES ARE NOT FROM ANY STANDARD. They are round numbers so that the generator draws something before a spec is added; the
 * panel and every report say where each figure came from (`basis`: yours | spec | start). No norm value is typed into this engine.
 *
 * The dimensions are those of the FORM: the diameter and the height describe the inflated form's own surface (the outside of the foam). The
 * foam and then the concrete are sprayed on its inside, so the clear inside is smaller; the report gives it.
 */

import { PORCH_LIMITS } from './porch-limits.js';

export const SHAPES = ['sphere', 'ellipse', 'torus'];
export const OPENING_KINDS = ['door', 'window'];
/** 0.12 DOME.7 (openings): the head of an opening, its sides, and what stands in it. A plain opening (flat head, radial sides, no entry, no hood, no fill) writes none of these keys. */
export const OPENING_HEADS = ['flat', 'arch', 'segment'];
export const OPENING_SIDES = ['radial', 'parallel'];
export const OPENING_FILLS = ['none', 'door', 'window'];
export const MAX_OPENINGS = 12;
export const MAX_FLOORS = 6;
export const PLANS = ['round', 'oval', 'long'];
export const MAX_JOINED = 4;
export const FLOOR_SUPPORTS = ['own', 'shell'];
/** 0.12 DOME.28: what is over the top floor: open to the dome, or a ceiling at `ceilingHeight` above that floor. */
export const TOP_CEILINGS = ['open', 'ceiling'];
/** A torus keeps at least this much courtyard radius (mm): a geometric floor so the ring does not close on itself, not a code value. */
export const MIN_COURTYARD = 1000;

/** The figures a spec governs: param → { start, rules (spec rule ids; the largest wins), how: 'min' | 'value', check?: 'min' | 'max' (which way a figure of your own breaks it), unit }. */
export const GOVERNED = {
  shell: { start: 75, rules: ['shell.thickness.min'], how: 'min', unit: 'mm' },
  cover: { start: 25, rules: ['shell.cover.min'], how: 'min', unit: 'mm' },
  coverEarth: { start: 75, rules: ['footing.cover.min.earth'], how: 'min', unit: 'mm' },
  concreteMPa: { start: 30, rules: ['shell.concrete.strength.min', 'shotcrete.strength.min'], how: 'min', unit: 'MPa' },
  rebarRatio: { start: 0.002, rules: ['shell.rebar.ratio.min'], how: 'min', unit: 'ratio' },
  // load factors: with no spec they are 1 (the forces are then unfactored, and say so); a spec's factor is taken as it is
  gammaDeadAlone: { start: 1, rules: ['load.factor.dead.alone'], how: 'value', check: 'min', unit: 'factor' },
  gammaDead: { start: 1, rules: ['load.factor.dead'], how: 'value', check: 'min', unit: 'factor' },
  gammaDeadMin: { start: 1, rules: ['load.factor.dead.min'], how: 'value', check: 'max', unit: 'factor' },
  gammaSnow: { start: 1, rules: ['load.factor.snow'], how: 'value', check: 'min', unit: 'factor' },
  gammaWind: { start: 1, rules: ['load.factor.wind'], how: 'value', check: 'min', unit: 'factor' },
  gammaSeismic: { start: 1, rules: ['load.factor.seismic'], how: 'value', check: 'min', unit: 'factor' },
  // 0.12 DOME.11 (forces-axi): the factor on a floor's typed (imposed) load; the floor's own weight stays dead load. 1 with no spec, as the dead-load factor was for it.
  gammaLive: { start: 1, rules: ['load.factor.live'], how: 'value', check: 'min', unit: 'factor' },
  // 0.12.1 (finish): the factors the shell analysis puts on temperature and on shrinkage when it combines them with the other loads (lib/dome/fe3); a pack's `load.factor.temperature` /
  // `load.factor.shrinkage` (spec.js EXTRA_RULES) fills them. Start 1: unfactored, as the analysis read them before.
  gammaTemp: { start: 1, rules: ['load.factor.temperature'], how: 'value', check: 'min', unit: 'factor' },
  gammaShrink: { start: 1, rules: ['load.factor.shrinkage'], how: 'value', check: 'min', unit: 'factor' },
};
export const FACTORS = ['gammaDeadAlone', 'gammaDead', 'gammaDeadMin', 'gammaSnow', 'gammaWind', 'gammaSeismic', 'gammaLive', 'gammaTemp', 'gammaShrink'];
export const BASES = ['fixed', 'pinned', 'ring'];
export const UNITS = ['metric', 'imperial'];

/** Everything else a person can set, with the value a new dome starts from. */
export const DEFAULTS = {
  name: 'Dome', shape: 'sphere',
  diameter: 10000, height: 5000, stem: 0, torusWidth: 3000, floorSupport: 'own', plan: 'round', width: 7000, straight: 4000,
  thicken: 50, foam: 75, membrane: 1,
  footingWidth: 600, footingDepth: 400, slab: 100,
  density: 2400, finishLoad: 0, snow: 0, steelStress: 0,
  wind: 0, seismic: 0, modulus: 30000, poisson: 0.2, baseFix: 'fixed', knockdown: 0,
  waste: 0.1, headroom: 2000, units: 'metric',
  topCeiling: 'open', ceilingHeight: 2400,   // 0.12 DOME.28: 2400 mm is a starting figure of ours, not from a standard
  frameWidth: 0, frameExtra: 0, barDia: 0, barSpacing: 0,
};
export const DEFAULT_OPENINGS = [{ kind: 'door', az: 0, width: 1000, height: 2100, sill: 0 }];

const LIMITS = {
  diameter: [2000, 100000], height: [500, 100000], stem: [0, 20000], torusWidth: [500, 50000], width: [1000, 100000], straight: [0, 200000], thicken: [0, 500], foam: [0, 400], membrane: [0, 10],
  footingWidth: [200, 3000], footingDepth: [150, 3000], slab: [0, 600],
  density: [1200, 2800], finishLoad: [0, 10], snow: [0, 20], steelStress: [0, 600], waste: [0, 0.6], headroom: [1000, 5000], ceilingHeight: [1500, 8000],
  wind: [0, 10], seismic: [0, 2], modulus: [5000, 60000], poisson: [0, 0.35], knockdown: [0, 1],
  frameWidth: [0, 1500], frameExtra: [0, 500], barDia: [0, 40], barSpacing: [0, 600],
  shell: [40, 600], cover: [10, 100], coverEarth: [15, 150], concreteMPa: [15, 80], rebarRatio: [0, 0.03],
  gammaDeadAlone: [0.5, 3], gammaDead: [0.5, 3], gammaDeadMin: [0.5, 1.5], gammaSnow: [0, 3], gammaWind: [0, 3], gammaSeismic: [0, 3], gammaLive: [0, 3], gammaTemp: [0, 3], gammaShrink: [0, 3],
};
const ENUMS = { shape: SHAPES, baseFix: BASES, units: UNITS, floorSupport: FLOOR_SUPPORTS, plan: PLANS, topCeiling: TOP_CEILINGS };
const JOIN_LIMITS = { dx: [-200000, 200000], dy: [-200000, 200000], diameter: [2000, 100000], height: [500, 100000], stem: [0, 20000] };
const FLOOR_LIMITS = { level: [500, 100000], thickness: [50, 600], load: [0, 20] };
const JOIST_SPACING = [100, 1500];   // 0.12 DOME.30: a framed floor's joist spacing, mm (optional; empty = the starting figure)
const HOLE_LIMITS = { width: [500, 6000], length: [500, 10000], az: [0, 360], offset: [0, 50000] };
const OPEN_LIMITS = { az: [0, 360], width: [300, 12000], height: [300, 12000], sill: [0, 20000] };
/**
 * 0.12 DOME.7 (openings): optional numbers (0 = none or automatic, nothing is written for 0). rise = how high the arch's crown stands above its springing (0: a half-round
 * arch = half the width; a segment = a quarter of the width); entry = how far the flat front stands out from the form at the sill; entryThick = wall thickness of the entry
 * (0 = the shell's base thickness); hood = how far the hood stands out over the head at its crown; hoodThick = its thickness (0 = the shell's crown thickness); fillWidth and
 * fillHeight = the door or window in the entry's front wall (0 = a starting figure: not from a standard).
 */
const OPEN_OPT = { rise: [0, 6000], entry: [0, 6000], entryThick: [0, 600], hood: [0, 3000], hoodThick: [0, 600], fillWidth: [0, 12000], fillHeight: [0, 12000] };
/**
 * 0.12 DOME.26: an opening on a floor. `o.level` n > 0 = the n-th floor of the design's list; its sill is measured from that floor's top (a door stands on it). → { o, problems }:
 * o is the opening with `base` (the floor's top, mm), `sillRel` (what was typed) and `sill` (above the dome's floor, which everything else reads); o is null with a problem when the list
 * has no such floor. An entry (a flat front wall standing out from the form) needs the ground: no floor reaches out past the shell, so on a floor it is dropped, with a remark, and
 * what is left is an ordinary opening (a hood still works there).
 */
export function atLevel(d, o, n) {
  const lv = o.level > 0 ? o.level : 0;
  if (!lv) return { o, problems: [] };
  const f = (d.floors || [])[lv - 1];
  if (!f) return { o: null, problems: [{ code: 'opening.nofloor', vars: { n, level: lv } }] };
  const x = { ...o, level: lv, base: f.level, sillRel: o.sill, sill: f.level + o.sill }, problems = [];
  if (x.entry > 0) { delete x.entry; delete x.entryThick; problems.push({ code: 'opening.entrylevel', vars: { n } }); }
  return { o: x, problems };
}
/** The smallest straight part left under an arch (mm): the crown cannot come down to the sill. A geometric floor, not a code value. */
export const MIN_STRAIGHT = 100;

/**
 * 0.12.1 (partial ring, DOME.13): `torusOpen` = the angle of the opening of a ring in degrees (0 = a full ring, as before; at most PART_MAX_OPEN), `torusOpenAz` = the
 * direction of the middle of the opening (degrees from +x, counter-clockwise), `torusEnds` = how each end of the tube is closed: 'dome' (half a small dome of the tube's own
 * section), 'wall' (a flat end wall), 'open' (left open). They are written to the cleaned dome ONLY when torusOpen > 0, so a full ring is exactly what it was.
 * The opening is held between a smallest angle (the two ends, with the end domes, must not meet) and a largest (the tube keeps at least two footing widths of centre line).
 * The smallest and largest figures are geometric floors of ours, not from any standard.
 */
export const PART_ENDS = ['dome', 'wall', 'open'];
export const PART_MAX_OPEN = 300;
export function partOpenLimits(d) {
  const A = d.torusWidth / 2, R0 = d.diameter / 2 - A, need = (d.torusEnds === 'dome' ? 2 * A : d.torusEnds === 'wall' ? d.foam + d.membrane : 0) + 1000;
  const lo = need >= 2 * R0 ? PART_MAX_OPEN : Math.ceil((2 * Math.asin(need / (2 * R0)) * 1800) / Math.PI) / 10;
  const hi = Math.min(PART_MAX_OPEN, Math.floor((360 - ((2 * 2 * d.footingWidth) / R0) * (180 / Math.PI)) * 10) / 10);
  return [Math.min(lo, hi), hi];
}
function cleanPartRing(dome, src, problems) {
  const open = src.torusOpen === undefined || src.torusOpen === null || src.torusOpen === '' ? 0 : Number(src.torusOpen);
  if (!(open > 0)) { if (Number.isFinite(open) === false || open < 0 || open > PART_MAX_OPEN) problems.push({ field: 'torusOpen', why: 'range', lo: 0, hi: PART_MAX_OPEN }); return; }
  if (!Number.isFinite(open) || open > PART_MAX_OPEN) { problems.push({ field: 'torusOpen', why: 'range', lo: 0, hi: PART_MAX_OPEN }); return; }
  dome.torusEnds = PART_ENDS.includes(src.torusEnds) ? src.torusEnds : 'dome';
  if (src.torusEnds !== undefined && src.torusEnds !== null && src.torusEnds !== '' && !PART_ENDS.includes(src.torusEnds)) problems.push({ field: 'torusEnds', why: 'choice' });
  const [lo, hi] = partOpenLimits(dome);
  dome.torusOpen = open;
  if (open < lo) { dome.torusOpen = lo; problems.push({ field: 'torusOpen', why: 'small', lo }); }
  else if (open > hi) { dome.torusOpen = hi; problems.push({ field: 'torusOpen', why: 'large', hi }); }
  const az = Number(src.torusOpenAz === undefined || src.torusOpenAz === null || src.torusOpenAz === '' ? 0 : src.torusOpenAz);
  dome.torusOpenAz = Number.isFinite(az) ? ((az % 360) + 360) % 360 : 0;
  if (!Number.isFinite(az)) problems.push({ field: 'torusOpenAz', why: 'range', lo: 0, hi: 360 });
  // 0.12 DOME.16 (porch.js): each rounded end on its own: 'interior' (the closed rounded end, as before) or 'exterior' (a covered porch). Written ONLY when an end is exterior, so every
  // saved design is exactly what it was; the porch's typed figures are written only then too (empty = the starting figure of ours). torusEnds 'wall' and 'open' have no porch.
  if (dome.torusEnds !== 'dome' || ![src.torusEnd1, src.torusEnd2].includes('exterior')) return;
  dome.torusEnd1 = src.torusEnd1 === 'exterior' ? 'exterior' : 'interior';
  dome.torusEnd2 = src.torusEnd2 === 'exterior' ? 'exterior' : 'interior';
  const porch = {};
  for (const [k, out] of [['porchDepth', 'depth'], ['porchWall', 'wall'], ['porchArchWidth', 'archWidth'], ['porchArchHeight', 'archHeight']]) {
    const v = src[k];
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v), [plo, phi] = PORCH_LIMITS[k];
    if (!Number.isFinite(n) || n < plo || n > phi) problems.push({ field: k, why: 'range', lo: plo, hi: phi }); else porch[out] = n;
  }
  dome.porch = porch;
}

/**
 * A dome from loose input. → { dome, problems: [{ field, why, … }] }. A figure out of range is refused (the default stands) and named in problems;
 * a governed figure left empty stays null (resolve() fills it). Never throws.
 */
export function cleanDome(raw = {}) {
  const dome = {}, problems = [];
  const src = raw && typeof raw === 'object' ? raw : {};
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = src[k];
    if (v === undefined || v === null || v === '') { dome[k] = d; continue; }
    if (ENUMS[k]) { if (ENUMS[k].includes(v)) dome[k] = v; else { dome[k] = d; problems.push({ field: k, why: 'choice' }); } continue; }
    if (typeof d === 'string') { dome[k] = String(v).slice(0, 80); continue; }
    const n = Number(v), [lo, hi] = LIMITS[k];
    if (!Number.isFinite(n) || n < lo || n > hi) { dome[k] = d; problems.push({ field: k, why: 'range', lo, hi }); } else dome[k] = n;
  }
  for (const k of Object.keys(GOVERNED)) {
    const v = src[k];
    if (v === undefined || v === null || v === '') { dome[k] = null; continue; }
    const n = Number(v), [lo, hi] = LIMITS[k];
    if (!Number.isFinite(n) || n < lo || n > hi) { dome[k] = null; problems.push({ field: k, why: 'range', lo, hi }); } else dome[k] = n;
  }
  // a spherical segment is at most a hemisphere unless `tallSphere` is set (0.12: more than a half sphere, up to 1.5 times the diameter high); an ellipse
  // may be flatter (oblate) or taller (prolate) than one, up to twice the diameter
  const a = dome.diameter / 2;
  dome.tallSphere = src.tallSphere === true || src.tallSphere === 1 || src.tallSphere === 'true' || src.tallSphere === 'yes';
  if (dome.shape === 'sphere' && dome.height > a) {
    if (!dome.tallSphere) { dome.height = a; problems.push({ field: 'height', why: 'sphere', hi: a }); }
    else if (dome.height > 1.5 * dome.diameter) { dome.height = 1.5 * dome.diameter; problems.push({ field: 'height', why: 'tallsphere', hi: 1.5 * dome.diameter }); }
  }
  if (dome.shape === 'ellipse' && dome.height > 2 * dome.diameter) { dome.height = 2 * dome.diameter; problems.push({ field: 'height', why: 'tall', hi: 2 * dome.diameter }); }
  if (dome.shape === 'torus') {
    // the tube's width on plan leaves a courtyard; its rise is between a twentieth and twice its width
    if (dome.torusWidth > a - MIN_COURTYARD) { const hi = Math.max(500, a - MIN_COURTYARD); dome.torusWidth = Math.min(dome.torusWidth, hi); problems.push({ field: 'torusWidth', why: 'courtyard', hi }); }
    if (dome.height > 2 * dome.torusWidth) { dome.height = 2 * dome.torusWidth; problems.push({ field: 'height', why: 'tall', hi: 2 * dome.torusWidth }); }
    if (dome.height < dome.torusWidth / 20) { dome.height = dome.torusWidth / 20; problems.push({ field: 'height', why: 'flat', lo: dome.torusWidth / 20 }); }
    cleanPartRing(dome, src, problems);
  } else if (dome.height < dome.diameter / 20) { dome.height = dome.diameter / 20; problems.push({ field: 'height', why: 'flat', lo: dome.diameter / 20 }); }
  // plan (0.12): 'oval' = half an ellipsoid, `diameter` the long axis and `width` the short one (never longer than the long one); 'long' = two half domes
  // `diameter` wide with a straight vault `straight` long between them; a ring-shaped dome stays round
  if (dome.shape === 'torus' && dome.plan !== 'round') { dome.plan = 'round'; problems.push({ field: 'plan', why: 'torus' }); }
  if (dome.plan === 'oval' && dome.width > dome.diameter) { dome.width = dome.diameter; problems.push({ field: 'width', why: 'oval', hi: dome.diameter }); }
  // joined domes: [{ dx, dy (the centre from the first dome's), diameter, height, shape, stem }], at most MAX_JOINED; each entry leaves out what is not given
  dome.joined = [];
  const jn = Array.isArray(src.joined) ? src.joined : [];
  if (dome.shape === 'torus' && jn.length) problems.push({ field: 'joined', why: 'torus' });
  else jn.slice(0, MAX_JOINED).forEach((j, i) => {
    if (!j || typeof j !== 'object') { problems.push({ field: 'joined', why: 'joined', n: i + 1 }); return; }
    const out = { shape: j.shape === 'ellipse' ? 'ellipse' : j.shape === 'sphere' ? 'sphere' : dome.shape === 'ellipse' ? 'ellipse' : 'sphere' };
    for (const [k, [lo, hi]] of Object.entries(JOIN_LIMITS)) {
      if (k === 'stem' && (j.stem === undefined || j.stem === null || j.stem === '')) { out.stem = null; continue; }
      const n = Number(j[k] ?? (k === 'dx' || k === 'dy' ? 0 : k === 'diameter' ? dome.diameter : k === 'height' ? dome.height : NaN));
      if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: 'joined', why: 'joined', n: i + 1, part: k, lo, hi }); return; }
      out[k] = n;
    }
    const aj = out.diameter / 2;
    if (out.shape === 'sphere' && out.height > aj) { out.height = aj; problems.push({ field: 'joined', why: 'joinedsphere', n: i + 1, hi: aj }); }
    if (out.height < out.diameter / 20) out.height = out.diameter / 20;
    dome.joined.push(out);
  });
  if (jn.length > MAX_JOINED) problems.push({ field: 'joined', why: 'manyjoined', hi: MAX_JOINED });
  // openings: a list of { kind, az (degrees round the dome, 0 = +x), width, height, sill }
  const list = Array.isArray(src.openings) ? src.openings : src.openings === undefined || src.openings === null ? DEFAULT_OPENINGS : [];
  dome.openings = [];
  list.slice(0, MAX_OPENINGS).forEach((o, i) => {
    if (!o || typeof o !== 'object') { problems.push({ field: 'openings', why: 'opening', n: i + 1 }); return; }
    const kind = OPENING_KINDS.includes(o.kind) ? o.kind : 'door', out = { kind };
    for (const [k, [lo, hi]] of Object.entries(OPEN_LIMITS)) {
      const n = Number(o[k] ?? (k === 'az' || k === 'sill' ? 0 : NaN));
      if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: 'openings', why: 'opening', n: i + 1, part: k, lo, hi }); return; }
      out[k] = n;
    }
    if (kind === 'door') out.sill = 0;
    out.az = out.az % 360;
    // 0.12 DOME.7 (openings): head, rise, sides, entry, hood, fill. Written only when they say something, so a plain opening is exactly what it was.
    const head = OPENING_HEADS.includes(o.head) ? o.head : 'flat', sides = OPENING_SIDES.includes(o.sides) ? o.sides : 'radial', fill = OPENING_FILLS.includes(o.fill) ? o.fill : 'none';
    if (o.face === 'inner' && dome.shape === 'torus') out.face = 'inner';   // 0.12.1 (partial ring): an opening on the courtyard face of a ring; written only when it says something
    // 0.12 DOME.34 (ring): an opening in an END WALL of a ring with an opening and flat end walls: `end` 1 | 2 (which end), `endOff` = how far along the wall from its middle (mm); az is not used then
    if ((o.end === 1 || o.end === 2 || o.end === '1' || o.end === '2') && dome.shape === 'torus' && dome.torusOpen > 0 && dome.torusEnds === 'wall') {
      out.end = Number(o.end); const eo = Number(o.endOff); if (Number.isFinite(eo) && eo !== 0) out.endOff = Math.max(-50000, Math.min(50000, eo));
    }
    if (head !== 'flat') out.head = head;
    if (sides !== 'radial') out.sides = sides;
    if (fill !== 'none') out.fill = fill;
    for (const [k, [lo, hi]] of Object.entries(OPEN_OPT)) {
      if (o[k] === undefined || o[k] === null || o[k] === '' || Number(o[k]) === 0) continue;
      const n = Number(o[k]);
      if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: 'openings', why: 'opening', n: i + 1, part: k, lo, hi }); continue; }
      out[k] = n;
    }
    if (head !== 'flat') {   // the arch's rise: a half-round arch has half the width; a segment a typed rise between a twentieth of the width and half of it; never more than leaves MIN_STRAIGHT
      const half = out.width / 2;
      let rise = head === 'arch' ? half : out.rise > 0 ? out.rise : out.width / 4;
      const cap = Math.max(1, out.height - MIN_STRAIGHT);
      if (head === 'segment') rise = Math.min(Math.max(rise, out.width / 20), half);
      if (rise > cap) { rise = cap; problems.push({ field: 'openings', why: 'arch', n: i + 1, hi: cap }); }
      out.rise = rise;
    } else delete out.rise;
    if (out.entry > 0) out.sides = 'parallel';   // an entry is always a tunnel with parallel sides
    // 0.12 DOME.26: the floor an opening stands on (1 = the first floor of the list, 0 = the dome's own floor: not written). Its sill is then measured from that floor's top.
    if (o.level !== undefined && o.level !== null && o.level !== '' && Number(o.level) !== 0) {
      const lv = Math.round(Number(o.level));
      if (!Number.isFinite(lv) || lv < 0 || lv > MAX_FLOORS) problems.push({ field: 'openings', why: 'opening', n: i + 1, part: 'level', lo: 0, hi: MAX_FLOORS });
      else if (lv > 0) out.level = lv;
    }
    if (o.later === true || o.later === 'true' || o.later === 1) out.later = true;   // 0.12.1 (pitfalls): an opening kept for later: framed and trimmed now, left filled (no hole); written only when set
    if (typeof o.adopted === 'string' && /^[0-9A-Za-z_$]{22}$/.test(o.adopted)) out.adopted = o.adopted;   // 0.12.1 (bimnative): the GlobalId of the host's own door or window this opening was adopted from; written only when set
    dome.openings.push(out);
  });
  if (Array.isArray(src.openings) && src.openings.length > MAX_OPENINGS) problems.push({ field: 'openings', why: 'many', hi: MAX_OPENINGS });
  // floors: [{ level (top of the floor above the dome's floor), thickness, load (kPa), hole: { width, length, az (degrees), offset } | null }], at most MAX_FLOORS
  dome.floors = [];
  const fl = Array.isArray(src.floors) ? src.floors : [];
  fl.slice(0, MAX_FLOORS).forEach((f, i) => {
    if (!f || typeof f !== 'object') { problems.push({ field: 'floors', why: 'floor', n: i + 1 }); return; }
    const out = { n: i + 1 };
    for (const [k, [lo, hi]] of Object.entries(FLOOR_LIMITS)) {
      const n = Number(f[k] ?? (k === 'load' ? 0 : k === 'thickness' ? 150 : NaN));
      if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: 'floors', why: 'floor', n: i + 1, part: k, lo, hi }); return; }
      out[k] = n;
    }
    // 0.12 DOME.30: how the floor is built. Absent = a concrete slab (saved designs keep their figures); the panel's new floors start framed.
    out.construction = f.construction === 'framed' ? 'framed' : 'concrete';
    if (out.construction === 'framed' && f.joistSpacing !== undefined && f.joistSpacing !== null && f.joistSpacing !== '' && Number(f.joistSpacing) !== 0) {   // 0 = empty box = the starting figure
      const n = Number(f.joistSpacing);
      if (!Number.isFinite(n) || n < JOIST_SPACING[0] || n > JOIST_SPACING[1]) { problems.push({ field: 'floors', why: 'floor', n: i + 1, part: 'joistSpacing', lo: JOIST_SPACING[0], hi: JOIST_SPACING[1] }); return; }
      out.joistSpacing = n;
    }
    out.hole = null;
    const h = f.hole;
    if (h && typeof h === 'object' && Number(h.width) > 0 && Number(h.length) > 0) {
      const hole = {};
      for (const [k, [lo, hi]] of Object.entries(HOLE_LIMITS)) {
        const n = Number(h[k] ?? (k === 'az' || k === 'offset' ? 0 : NaN));
        if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: 'floors', why: 'floor', n: i + 1, part: 'hole' + k[0].toUpperCase() + k.slice(1), lo, hi }); return; }
        hole[k] = n;
      }
      hole.az = hole.az % 360; out.hole = hole;
    }
    dome.floors.push(out);
  });
  if (Array.isArray(src.floors) && src.floors.length > MAX_FLOORS) problems.push({ field: 'floors', why: 'manyfloors', hi: MAX_FLOORS });
  return { dome, problems };
}

/** The usable record a spec holds for one of a figure's rules: the one with the largest number (every rule here is a minimum). */
export function lookup(spec, rules) {
  if (!spec) return null;
  let best = null;
  for (const rule of rules) { const r = spec.values[rule] || (spec.more && spec.more[rule]); if (r && Number.isFinite(r.number) && (!best || r.number > best.number)) best = r; }
  return best;
}

/**
 * Fill the governed figures. spec = a cleaned spec pack (spec.js cleanSpec) or null. → { design (a dome with every figure set), basis: { param:
 * { from: 'yours' | 'spec' | 'start', value, rule, limit (the spec's number or null), source (the spec value's record or null) } } }.
 * The larger of the starting figure and the spec's minimum is used; a load factor ('value') is taken from the spec as it is. A person's own figure always stands (check() in spec.js then says when it
 * breaks the spec).
 */
export function resolve(dome, spec = null) {
  const design = { ...dome, openings: dome.openings.map((o) => ({ ...o })), floors: (dome.floors || []).map((f) => ({ ...f, hole: f.hole ? { ...f.hole } : null })), joined: (dome.joined || []).map((j) => ({ ...j })) }, basis = {};
  for (const [k, g] of Object.entries(GOVERNED)) {
    const rec = lookup(spec, g.rules);
    const limit = rec ? rec.number : null, rule = rec ? rec.rule : g.rules[0];
    if (dome[k] !== null && dome[k] !== undefined) { basis[k] = { from: 'yours', value: dome[k], rule, limit, source: rec }; continue; }
    let v = g.start, from = 'start';
    if (rec && (g.how === 'value' || limit > v)) { v = limit; from = 'spec'; }
    design[k] = v; basis[k] = { from, value: v, rule, limit, source: rec };
  }
  return { design, basis };
}
