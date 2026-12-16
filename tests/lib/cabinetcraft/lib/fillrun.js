/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fillrun.js — fill a stretch of wall with even cabinets, and fit a slatted wall panel along it. DOM-free and pure; every length is in millimetres.
 *
 *   splitStretch(len, { target, min, max, rule, maxFiller }) → { modules: [w…], filler, open }
 *       rule 'equal'  = the whole length shared by n equal modules, n the one whose width is nearest the target and inside min…max
 *       rule 'filler' = modules of the target width (moved inside min…max only as far as needed) and one filler of at most maxFiller
 *       Widths are never rounded: n × width + filler + open = len. `open` > 0 only when no rule can close the length.
 *   freeStretches(from, to, blocks) → { free: [[a, b]…], hit: [block…] }   blocks = [{ x0, x1, zLo?, zHi?, … }]
 *   planFill(spec) → { error } | { error: '', segments: [{ x0, x1, modules, filler, fillerAt, open }], hit, band, modules, fillers, open }
 *       spec = { length (of the face), from, to, blocks, tpl, target, min, max, rule, fillerAt ('end' | 'start' | 'both'), maxFiller, gap (left free at each end of the stretch) }
 *   fillElements(plan, { project, frame, no, word }) → the cabinets, fillers and countertops as elements (elements.js shape), built by the SAME engine as a job's cabinets
 *   fitSlats(len, width, gap) → { n, gap, start } | null   whole slats only, a slat at both ends; the gap is adjusted, the slat is not
 *   planSlats(spec) / slatElements(plan, { frame, no, word })
 *   placeOnWall(elements, frame) → the same elements moved from the run's own axes (x along the face, y out from it) to the plan: frame = { o, u, n }
 *       (n is u turned a quarter to the left, so nothing is mirrored)
 */
import { cleanProject, newProject } from './project.js';
import { buildJob } from './build.js';
import { cabinetElements } from './elements.js';
import { resolveEntry, templateById, TEMPLATES } from './catalog.js';

export const LIMITS = { stretch: 30000, minModule: 150, maxModule: 1200, modules: 40, segments: 12, maxFiller: 600, slats: 600, slatMin: 5, slatMax: 600, height: 6000 };
/** The templates a straight run can be made of (no corner turners, no blind corners, no curved fronts). */
export const FILL_TEMPLATES = TEMPLATES.filter((x) => !x.turn && !x.corner && !x.curved);
const EPS = 1e-7;
const MIN_FILLER = 10;
const COUNTER_T = 38;

export function splitStretch(len, { target = 600, min = 450, max = 650, rule = 'equal', maxFiller = 150 } = {}) {
  const none = { modules: [], filler: 0, open: 0 };
  if (!(len > EPS)) return none;
  const make = (n, w, filler) => ({ modules: Array(n).fill(w), filler: filler > 1e-6 ? filler : 0, open: 0 });
  if (rule !== 'filler') {
    let best = null;
    for (let n = Math.max(1, Math.ceil(len / max - EPS)); n <= Math.floor(len / min + EPS); n++) {
      const off = Math.abs(len / n - target);
      if (!best || off < best.off - EPS) best = { n, off };
    }
    if (best) return make(best.n, len / best.n, 0);
  }
  const limit = rule === 'filler' ? maxFiller : Math.max(maxFiller, 0);
  let best = null;
  for (let n = 1; n <= Math.floor(len / min + EPS); n++) {
    const lo = Math.max(min, (len - limit) / n), hi = Math.min(max, len / n);
    if (lo > hi + EPS) continue;
    let w = Math.min(hi, Math.max(lo, target)), f = len - n * w;
    if (f > 1e-6 && f < MIN_FILLER) {   // a sliver nobody can cut: the modules take it, or it is made a filler that can be cut
      if (len / n <= max + EPS) { w = len / n; f = 0; } else if ((len - MIN_FILLER) / n >= min - EPS) { w = (len - MIN_FILLER) / n; f = MIN_FILLER; }
    }
    const off = Math.abs(w - target);
    if (!best || off < best.off - EPS || (off < best.off + EPS && f < best.f)) best = { n, w, f, off };
  }
  if (best) return make(best.n, best.w, best.f);
  if (len <= maxFiller + EPS) return { modules: [], filler: len, open: 0 };
  const n = Math.floor(len / min + EPS);
  if (!n) return { modules: [], filler: 0, open: len };
  const w = Math.min(max, len / n), rest = len - n * w;
  return { modules: Array(n).fill(w), filler: 0, open: rest > 1e-6 ? rest : 0 };
}

export function freeStretches(from, to, blocks = []) {
  const hit = blocks.filter((b) => b.x1 > from + 0.5 && b.x0 < to - 0.5).sort((a, b) => a.x0 - b.x0);
  const free = [];
  let at = from;
  for (const b of hit) { if (b.x0 > at + 0.5) free.push([at, b.x0]); at = Math.max(at, b.x1); }
  if (to > at + 0.5) free.push([at, to]);
  return { free, hit };
}

/** The height band (mm above the floor) a run of this template takes: what a window has to clear. A floor cabinet's band includes the countertop. */
export function bandOf(tplId) {
  const r = resolveEntry({ kind: 'cab', tpl: tplId }, 'mm');
  if (!r) return null;
  const group = r.tpl.group;
  const lo = group === 'wall' ? r.cab.elev : 0;
  return { group, lo, hi: (group === 'wall' ? r.cab.elev : 0) + r.cab.h + (group === 'base' ? COUNTER_T : 0), h: r.cab.h, d: r.cab.d };
}

/** Only what stands in the way at this height: an opening or a wall with no heights blocks at every height. */
const inBand = (blocks, lo, hi) => (blocks || []).filter((b) => !(b.zHi !== undefined && (b.zHi <= lo + 0.5 || b.zLo >= hi - 0.5)));

function stretchOf(spec) {
  const length = Number(spec.length);
  if (!(length > 0) || length > LIMITS.stretch) return { error: 'stretch' };
  let from = Number.isFinite(spec.from) ? spec.from : 0, to = Number.isFinite(spec.to) ? spec.to : length;
  if (from > to) [from, to] = [to, from];
  from = Math.max(0, from); to = Math.min(length, to);
  if (!(to - from >= 1)) return { error: 'stretch' };
  return { from, to };
}

export function planFill(spec) {
  const band = bandOf(spec.tpl);
  if (!band || !FILL_TEMPLATES.some((x) => x.id === spec.tpl)) return { error: 'type' };
  const target = Number(spec.target), min = Number(spec.min), max = Number(spec.max);
  if (![target, min, max].every(Number.isFinite) || min < LIMITS.minModule || max > LIMITS.maxModule || min > max || target < min || target > max) return { error: 'widths' };
  const maxFiller = Math.min(LIMITS.maxFiller, Math.max(0, Number.isFinite(spec.maxFiller) ? spec.maxFiller : 150));
  const gap = Math.min(200, Math.max(0, Number(spec.gap) || 0));
  const st = stretchOf(spec);
  if (st.error) return st;
  const from = st.from + gap, to = st.to - gap;
  if (!(to - from >= 1)) return { error: 'stretch' };
  const { free, hit } = freeStretches(from, to, inBand(spec.blocks, band.lo, band.hi));
  if (free.length > LIMITS.segments) return { error: 'many' };
  const segments = free.map(([x0, x1]) => ({ x0, x1, fillerAt: ['start', 'both'].includes(spec.fillerAt) ? spec.fillerAt : 'end', ...splitStretch(x1 - x0, { target, min, max, rule: spec.rule, maxFiller }) }));
  for (const g of segments) if (!g.modules.length && g.filler) { g.open += g.filler; g.filler = 0; }   // too short for a cabinet: left open and said (a filler alone has no height to take)
  const modules = segments.reduce((s, g) => s + g.modules.length, 0);
  if (modules > LIMITS.modules) return { error: 'count' };
  const fillers = segments.reduce((s, g) => s + (g.filler ? (g.fillerAt === 'both' ? 2 : 1) : 0), 0);
  if (!modules && !fillers) return { error: 'nothing', hit };
  return { error: '', tpl: spec.tpl, band, segments, hit, modules, fillers, open: segments.reduce((s, g) => s + g.open, 0), from: st.from, to: st.to, gap };
}

/** The items of one segment, in order along the face. */
export function segmentItems(seg, tpl) {
  const cabs = seg.modules.map((w) => ({ kind: 'cab', tpl, w }));
  if (!seg.filler) return cabs;
  if (seg.fillerAt === 'both') return [{ kind: 'filler', w: seg.filler / 2 }, ...cabs, { kind: 'filler', w: seg.filler / 2 }];
  return seg.fillerAt === 'start' ? [{ kind: 'filler', w: seg.filler }, ...cabs] : [...cabs, { kind: 'filler', w: seg.filler }];
}

export function fillElements(plan, { project = null, frame, no = 'F1', word = (k) => k, counter = true } = {}) {
  const p = newProject('mm');
  if (project) { p.construction = project.construction; p.picks = project.picks; p.custom = project.custom; }
  p.room = { w: Math.max(1000, ...plan.segments.map((s) => s.x1)), d: 3000, h: Math.max(2400, plan.band.hi + 100), shape: 'rect' };
  p.counter = { t: COUNTER_T, front: 25, end: 0 };
  const row = plan.band.group === 'wall' ? 'upper' : 'base';
  p.runs = plan.segments.map((s, i) => ({ id: String.fromCharCode(65 + i), name: '', wall: 'S', from: s.x0, to: s.x1, autoFiller: false, endPanels: { start: false, end: false }, base: [], upper: [], [row]: segmentItems(s, plan.tpl) }))
    .filter((r) => r[row].length);
  const build = buildJob(cleanProject(p), { word });
  const els = cabinetElements(build, { word }).filter((e) => counter || e.kind !== 'counter');
  for (const e of els) { e.no = no + '-' + e.no; e.name = e.no + ' ' + word('el.' + e.kind); }
  return placeOnWall(els, frame);
}

export function fitSlats(len, width, gap) {
  if (!(len > 0) || !(width > 0) || !(gap >= 0) || len < width - 1e-6) return null;
  if (len < 2 * width - 1e-6) return { n: 1, gap: 0, start: (len - width) / 2 };
  const ideal = (len + gap) / (width + gap);
  let best = null;
  for (const c of [Math.floor(ideal), Math.ceil(ideal)]) {
    const n = Math.max(2, c);
    const g = (len - n * width) / (n - 1);
    if (g < -1e-6) continue;
    const off = Math.abs(g - gap);
    if (!best || off < best.off) best = { n, gap: Math.max(0, g), start: 0, off };
  }
  if (!best) { const n = Math.floor(len / width + 1e-9); best = { n, gap: (len - n * width) / (n - 1), start: 0 }; }
  return { n: best.n, gap: best.gap, start: 0 };
}

export function planSlats(spec) {
  const v = (x) => Number(x);
  const width = v(spec.width), depth = v(spec.depth), gap = v(spec.gap), height = v(spec.height), bottom = Math.max(0, v(spec.bottom) || 0);
  const backing = !!spec.backing, bt = backing ? v(spec.backT) : 0;
  if (!(width >= LIMITS.slatMin && width <= LIMITS.slatMax) || !(depth >= 1 && depth <= 300) || !(gap >= 0 && gap <= 1000) || !(height >= 10 && height <= LIMITS.height) || bottom > LIMITS.height) return { error: 'sizes' };
  if (backing && !(bt >= 1 && bt <= 100)) return { error: 'sizes' };
  const st = stretchOf(spec);
  if (st.error) return st;
  const { free, hit } = freeStretches(st.from, st.to, inBand(spec.blocks, bottom, bottom + height));
  if (free.length > LIMITS.segments) return { error: 'many' };
  const segments = [], narrow = [];
  let slats = 0;
  for (const [x0, x1] of free) {
    if ((x1 - x0) / (width + gap) > LIMITS.slats + 1) return { error: 'count' };
    const fit = fitSlats(x1 - x0, width, gap);
    if (!fit) { narrow.push([x0, x1]); continue; }
    slats += fit.n;
    segments.push({ x0, x1, ...fit });
  }
  if (slats > LIMITS.slats) return { error: 'count' };
  if (!segments.length) return { error: 'nothing', hit };
  return { error: '', segments, hit, narrow, slats, width, depth, gap, height, bottom, backing, backT: bt };
}

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export function slatElements(plan, { frame, no = 'S1', word = (k) => k } = {}) {
  const els = plan.segments.map((s, i) => {
    const id = plan.segments.length > 1 ? no + '-' + (i + 1) : no;
    const pieces = [];
    const z0 = plan.bottom, z1 = plan.bottom + plan.height;
    if (plan.backing) pieces.push({ name: id + ' ' + word('bim.slat.backing'), role: 'back', color: '#8d8174', pts: box(s.x0, 0, s.x1, plan.backT), z0, z1 });
    for (let k = 0; k < s.n; k++) {
      const x = s.x0 + s.start + k * (plan.width + s.gap);
      pieces.push({ name: id + ' ' + word('bim.slat.slat') + ' ' + (k + 1), role: 'slat', color: '#b88a5a', pts: box(x, plan.backT, x + plan.width, plan.backT + plan.depth), z0, z1 });
    }
    const d = plan.backT + plan.depth;
    return { no: id, kind: 'slatpanel', tag: 'slats', name: id + ' ' + word('bim.slat.element'), run: '', row: '', w: s.x1 - s.x0, h: plan.height, d, elev: plan.bottom, material: '', madeToOrder: false, pieces,
      bbox: [s.x0, 0, z0, s.x1, d, z1],
      extra: [['SlatCount', 'IFCINTEGER', s.n], ['SlatLength', 'IFCREAL', plan.height], ['SlatWidth', 'IFCREAL', plan.width], ['SlatDepth', 'IFCREAL', plan.depth], ['SlatGap', 'IFCREAL', s.gap], ['Backing', 'IFCBOOLEAN', plan.backing], ['BackingThickness', 'IFCREAL', plan.backT]] };
  });
  return placeOnWall(els, frame);
}

export function placeOnWall(els, frame) {
  const { o, u, n } = frame;
  const at = ([x, y]) => [o[0] + u[0] * x + n[0] * y, o[1] + u[1] * x + n[1] * y];
  return els.map((e) => {
    const pieces = e.pieces.map((p) => ({ ...p, pts: p.pts.map(at) }));
    const xs = pieces.flatMap((p) => p.pts.map((q) => q[0])), ys = pieces.flatMap((p) => p.pts.map((q) => q[1]));
    return { ...e, pieces, bbox: [Math.min(...xs), Math.min(...ys), e.bbox[2], Math.max(...xs), Math.max(...ys), e.bbox[5]] };
  });
}

export const templateOf = templateById;
