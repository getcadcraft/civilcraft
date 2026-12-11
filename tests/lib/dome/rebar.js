/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rebar.js — the reinforcing bars of a round dome as a real layout, a bar schedule and (when asked) drawn elements (0.12 DOME.7, lane bars-spray).
 * Host-free; millimetres, kg. Round domes only (sphere, ellipse, tall sphere, with or without a stem wall): a torus, an oval, a long plan and joined
 * domes are counted by quantities.js and say plainly that their bars are counted, not drawn.
 *
 * WHAT A PERSON TYPES (no code value is a default; nothing here is a design):
 *   barDia, barSpacing        the mat's bar size and spacing (the 0.11 fields), the same both ways
 *   barMats                   'one' (a mat on the concrete's mid-surface) or 'two' (a mat at each face, `cover` in from it)
 *   barStock                  the stock bar length. Empty = 12 000 mm, a STARTING FIGURE labelled "not from a standard" (stock lengths differ by country).
 *   barLapDia                 the lap length as a multiple of the bar diameter. Empty = no laps are added (no spec pack here holds a lap rule); said in a remark.
 *   barRingCount, barRingDia  the ring beam's longitudinal bars (at least 4) and their size; empty = no ring beam cage
 *   barTieDia, barTieSpacing  closed ties round the ring beam's bars; empty = no ties
 *   barDowelDia, barDowelSpacing, barDowelFoot, barDowelUp   dowels from the ring beam up into the wall: size, spacing round the ring, the horizontal leg
 *                             in the ring beam and the leg above its top; empty = no dowels
 *   barDraw                   draw the bars as elements (default off; the count and the schedule always show)
 *
 * THE LAYOUT RULES (each stated in the panel and the report):
 *  - Hoops: circles on the mat's surface. With one mat the hoops lie dia/2 outward of the mid-surface and the meridian bars dia/2 inward, so that they
 *    touch instead of crossing; with two mats each face has hoops outermost, then meridians (a face needs 2 cover + 4 bar diameters of thickness).
 *    The spacing is measured along the meridian of the hoop's own surface: n = ceil(L / spacing) hoops, the k-th at arc (k + 1/2) L / n, so the actual
 *    spacing L / n is never above the one typed. L is the meridian length from the base to the crown ring.
 *  - Meridian bars: from the base to the crown at the spacing measured at the base (N0 = ceil(2 pi r / spacing) bars), then THINNED OUT: where the
 *    spacing along the hoop falls below half the spacing typed, every other bar is dropped (the bars with an even index go on). That repeats until at most
 *    8 bars are left; those end at the CROWN RING, a closed bar at the radius where 8 bars would be less than half a spacing apart (about 0.64 spacings).
 *    The hoops stop at the same radius. N0 is rounded up to a whole number of the halvings so that every stage is evenly spaced.
 *  - Laps and stock lengths: a bar longer than the stock length is made of equal pieces overlapping by the lap: n = ceil((l - lap) / (stock - lap)),
 *    total length l + (n - 1) lap. A closed hoop of circumference C is n = ceil(C / (stock - lap)) pieces, total C + n lap. Joints of neighbouring hoops
 *    are staggered by a third of the piece pitch (three positions in turn). With no lap typed, pieces butt and nothing is added.
 *  - Openings: bars stop `cover` short of an opening's faces. The bars the opening cuts are replaced by an equal count of the same size: the hoop
 *    bars cut go in at the sides (half each side, along the meridian, a bar diameter and a half plus a cover away and then every two diameters), the
 *    meridian bars cut go over the head (circular arcs, every two diameters), each running one lap (or, with no lap typed, one bar spacing) past the
 *    opening. A DETAILING CONVENTION for the engineer to confirm, not a code check.
 *  - Stem wall: verticals and horizontals at the spacing typed, the same cutting at openings. Ring beam: longitudinal bars spread round the
 *    rectangle of the ring beam inside its ties (corners first), ties as closed rectangles. Dowels: one row at the wall's centre.
 * Bend allowances and hooks are NOT added to a length (centre-line lengths); a tie's hooks, the bends of a dowel and the lap of a tie are for the detailer.
 *
 * Steel's density, 7850 kg/m³, is a physical constant (handbook value for carbon steel), not a code value.
 */
import { meridian, offsetCurve, thicknessAt } from './geometry.js';
import { STEEL_DENSITY, SET_ORDER, CODE, PREDEFINED, COLOR, splitOpen, splitClosed, makeSchedule, finishBends, resolveBends, resolveLap, cleanBarInput2, barElements, BAR_FIELDS2, MAX_BARS, MAX_DRAWN, MAX_ELEMENTS, MIN_BAR_SPACING, SOFT_CAP_BARS, HARD_STOP_BARS, SOFT_CAP_MS, pathLength } from './barcommon.js';
import { rebarFree } from './rebarfree.js';

export { STEEL_DENSITY, SET_ORDER, splitOpen, splitClosed, barElements, BAR_FIELDS2, MAX_BARS, MAX_DRAWN, MAX_ELEMENTS, MIN_BAR_SPACING, SOFT_CAP_BARS, HARD_STOP_BARS, SOFT_CAP_MS };
export { hookExtra, bendRadius, cornerSaving, filletPath, hookPoints, withHooks, HOOK_TYPES, HOOK_CHOICES, HOOK_SELECT_FIELDS, HOOK_FIELDS, resolveLap, resolveBends, Poly } from './barcommon.js';
export const STOCK_START = 12000;
export const BAR_FIELDS = ['barMats', 'barUpRule', 'barStock', 'barLapDia', 'barRingCount', 'barRingDia', 'barTieDia', 'barTieSpacing', 'barDowelDia', 'barDowelSpacing', 'barDowelFoot', 'barDowelUp', 'barDraw'];
export const BAR_MATS = ['one', 'two'];
/** DOME.13: the line an oval's up bars follow: 'steepest' (square to the round bars, the default) or 'sections' (vertical sections through the axis) */
export const BAR_UP = ['steepest', 'sections'];
const LIMITS = {
  barStock: [1000, 24000], barLapDia: [0, 100], barRingCount: [4, 40], barRingDia: [6, 40], barTieDia: [4, 32], barTieSpacing: [1, 600],
  barDowelDia: [6, 40], barDowelSpacing: [1, 1000], barDowelFoot: [0, 3000], barDowelUp: [0, 6000],
};
const TAU = 2 * Math.PI, DEG = Math.PI / 180;

/**
 * The raw input → { values, problems: [{ field, why: 'range' | 'choice', lo, hi }], typed: [field names typed], active (any bar field beyond barDia and barSpacing
 * was typed: then the layout replaces the old one-mat count), stockFrom: 'yours' | 'start', lapFrom: 'yours' | 'none' }.
 */
export function cleanBarInput(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, values = {}, problems = [], typed = [];
  for (const k of BAR_FIELDS) {
    const v = src[k], empty = v === undefined || v === null || v === '';
    if (k === 'barDraw') { values.draw = v === true || v === 1 || v === 'true' || v === 'yes'; if (values.draw) typed.push(k); continue; }
    if (k === 'barMats') {
      if (empty) { values.mats = 'one'; continue; }
      if (BAR_MATS.includes(v)) { values.mats = v; typed.push(k); } else { values.mats = 'one'; problems.push({ field: k, why: 'choice' }); }
      continue;
    }
    if (k === 'barUpRule') {
      if (empty) { values.upRule = 'steepest'; continue; }
      if (BAR_UP.includes(v)) { values.upRule = v; typed.push(k); } else { values.upRule = 'steepest'; problems.push({ field: k, why: 'choice' }); }
      continue;
    }
    const key = k.slice(3, 4).toLowerCase() + k.slice(4);
    const [lo, hi] = LIMITS[k];
    if (empty) { values[key] = k === 'barStock' ? STOCK_START : 0; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) { values[key] = k === 'barStock' ? STOCK_START : 0; problems.push({ field: k, why: 'range', lo, hi }); } else { values[key] = n; typed.push(k); }
  }
  cleanBarInput2(src, values, problems, typed);
  return { values, problems, typed, active: typed.length > 0, stockFrom: typed.includes('barStock') ? 'yours' : 'start', lapFrom: values.lapDia > 0 ? 'yours' : 'none' };
}

// ---- small geometry helpers
const wrap = (x) => ((x % TAU) + TAU) % TAU;
const sdiff = (x, y) => wrap(x - y + Math.PI) - Math.PI;
/** A polyline [[r, z]…] with its arc length; at(a) = [r, z, tangent angle]. */
function surface(pts) {
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = arc[arc.length - 1], n = pts.length;
  const idx = (a) => { let lo = 0, hi = n - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arc[mid] <= a) lo = mid; else hi = mid - 1; } return lo; };
  const S = { pts, arc, L, idx,
    at(a) {
      const x = Math.min(L, Math.max(0, a)), i = idx(x), seg = arc[i + 1] - arc[i] || 1, u = (x - arc[i]) / seg, p = pts[i], q = pts[i + 1];
      return [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1]), Math.atan2(q[1] - p[1], q[0] - p[0])];
    },
    /** The first arc at which the curve reaches height z (z rises along the curve). */
    arcAtZ(z) {
      if (z <= pts[0][1]) return 0;
      for (let i = 1; i < n; i++) if (pts[i][1] >= z) { const dz = pts[i][1] - pts[i - 1][1] || 1; return arc[i - 1] + ((z - pts[i - 1][1]) / dz) * (arc[i] - arc[i - 1]); }
      return L;
    },
    /** The first arc, after the widest point, at which the radius is down to r. */
    arcAtRadius(r) {
      let k = 0; for (let i = 1; i < n; i++) if (pts[i][0] > pts[k][0] + 1e-9) k = i;
      if (pts[k][0] <= r) return arc[k];
      for (let i = k + 1; i < n; i++) if (pts[i][0] <= r) { const dr = pts[i - 1][0] - pts[i][0] || 1; return arc[i - 1] + ((pts[i - 1][0] - r) / dr) * (arc[i] - arc[i - 1]); }
      return L;
    },
  };
  return S;
}
/** The curve a distance off(z) inside the form, from the springline to the crown as [r, global z]. */
function matCurve(m, d, off, n) {
  const raw = offsetCurve(m, off, n), out = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    if (p[1] >= -1e-9) {
      if (!out.length && i > 0 && raw[i - 1][1] < 0) { const q = raw[i - 1], t = (0 - q[1]) / (p[1] - q[1]); out.push([q[0] + t * (p[0] - q[0]), 0]); }
      out.push([p[0], Math.max(0, p[1])]);
    }
  }
  return out.map(([r, z]) => [r, z + d.stem]);
}
const xyz = (r, z, th) => [r * Math.cos(th), r * Math.sin(th), z];
/** Points of a surface between two arcs at one angle, thinned so that the bar turns less than 3 degrees between points. */
function meridianPath(S, a0, a1, th, shift = 0) {
  const X = (r, z) => xyz(r, z, th + (shift ? shift / Math.max(r, 50) : 0));
  const out = [], first = S.at(a0);
  out.push(X(first[0], first[1]));
  let lastAng = first[2], lastArc = a0;
  for (let i = S.idx(a0) + 1; i < S.pts.length && S.arc[i] < a1 - 1e-6; i++) {
    if (S.arc[i] <= a0 + 1e-6) continue;
    const ang = S.at(S.arc[i] - 1e-6)[2];
    if (Math.abs(ang - lastAng) >= 3 * DEG || S.arc[i] - lastArc >= 2500) { out.push(X(S.pts[i][0], S.pts[i][1])); lastAng = ang; lastArc = S.arc[i]; }
  }
  const e = S.at(a1); out.push(X(e[0], e[1]));
  return out;
}
const circlePath = (r, z, th0, span, closed) => {
  const n = Math.max(2, Math.ceil(span / (6 * DEG))), pts = [];
  for (let k = 0; k <= (closed ? n - 1 : n); k++) pts.push(xyz(r, z, th0 + (k * span) / n));
  return pts;
};
/** Radius a bar of length len is curved to, from the turning of its tangent between two arcs of a surface; null when it is straight. */
function turnRadius(S, a0, a1) {
  const A = S.at(a0)[2], B = S.at(a1)[2], dA = Math.abs(B - A);
  let turn = 0, last = A;
  for (let i = S.idx(a0) + 1; i < S.pts.length && S.arc[i] < a1; i++) { const g = S.at(S.arc[i] - 1e-6)[2]; turn += Math.abs(g - last); last = g; }
  turn += Math.abs(B - last);
  return turn < 1e-5 || Math.abs(dA) < 0 ? null : (a1 - a0) / turn;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// 0.12.1 (owner 2026-11-26): the bars counted BEFORE they are laid out, the warning below the minimum spacing, and a rolling measure of the time a bar costs
// ---------------------------------------------------------------------------------------------------------------------------------------------------
/**
 * The time a layout takes: ms = f x (a bars + b bars^2). The general layout (oval, long, joined, ring, and a round dome forced through it) looks at every neighbour pair at every thinning
 * event, so the second term wins past a few thousand bars. Measured on this machine (the 70 x 40 ft oval: 240 bars, 330 ms; a 30 m oval: 2,568 bars 7.4 s, 5,134 bars 24 s, 10,268 bars 88 s):
 * a = 0.98 ms, b = 0.00074 ms. The round layout is linear: 30,000 bars in 0.4 s, a = 0.013 ms. f = 1 is a STARTING figure until a layout of this session has been timed; each fine layout of
 * 300 bars or more then moves its kind's f a third of the way to the ratio it measured (the rolling measure: the time of the last layouts on this machine).
 */
export const BAR_MS_START = { free: { a: 0.98, b: 0.00074 }, round: { a: 0.013, b: 0 } };
const rate = { free: { f: 1, n: 0 }, round: { f: 1, n: 0 } };
const barModel = (bars, kind) => BAR_MS_START[kind].a * bars + BAR_MS_START[kind].b * bars * bars;
export function noteBarRate(ms, bars, kind = 'free') { const r = rate[kind]; if (r && bars >= 300 && ms > 0) { const f = ms / barModel(bars, kind); r.f = r.n ? 0.67 * r.f + 0.33 * f : f; r.n++; } }
export const barRate = (kind = 'free') => ({ f: rate[kind].f, ...BAR_MS_START[kind], measured: rate[kind].n > 0, n: rate[kind].n });
export const barTimeMs = (bars, kind = 'free') => Math.round(rate[kind].f * barModel(bars, kind));
export function resetBarRate() { for (const k of Object.keys(rate)) { rate[k].f = 1; rate[k].n = 0; } }
/** The line the up bars' base stations are rounded to: n = ceil(P / sp) bars, then to a whole number of halvings so that at most 8 are left after them (as the layouts do). */
const halvings = (P, sp) => { let n = Math.max(4, Math.ceil(P / sp - 1e-9)), J = 0; while (Math.ceil(n / 2 ** J) > 8) J++; return Math.ceil(n / 2 ** J) * 2 ** J; };
/** The length of the meridian curve of a design (the longest steepest line to the crown, the tube's section for a ring), by 48 samples. */
function meridianLength(d, built) {
  let m = built.layout && built.layout.meridian ? built.layout.meridian : null;
  if (!m) { const aL = Math.max(d.diameter, d.plan === 'oval' ? d.width || 0 : 0) / 2; m = meridian({ ...d, diameter: 2 * aL }); }
  let L = 0, prev = null;
  for (let i = 0; i <= 48; i++) { const q = m.point(i / 48); if (prev) L += Math.hypot(q.r - prev.r, q.z - prev.z); prev = q; }
  return L;
}
/**
 * The bars a layout would make, worked out from the mat's surface and the spacings, before anything is laid out (cheap: a few arithmetic steps).
 * hoops = the meridian length ÷ spacing; up bars at the base = the base curve ÷ spacing rounded up to whole halvings; the stem wall's verticals and horizontals; the
 * ring beam's bars, ties and dowels; the whole × the mats. Pieces add the stock-length splits: each bar longer than the stock bar is cut into pieces (the total length of the
 * shell bars is about 2.25 × the mat's surface ÷ the spacing, measured on a round dome and an oval). → { bars, pieces, length (m), shell, ties, dowels, ms, perBar, measured }.
 */
export function estimateBars(d, built, inp, kind = 'free') {
  const v = inp.values, sp = d.barSpacing, M = built.metrics, faces = v.mats === 'two' ? 2 : 1, nUnits = 1 + (Array.isArray(d.joined) ? d.joined.length : 0);
  const P = M.baseCircumference || M.perimeter || TAU * (d.diameter / 2), S = ((M.formArea - M.openForm + M.innerArea - M.openInner) / 2) || 0;
  const torus = d.shape === 'torus', stem = d.stem > 0 ? d.stem : 0, tw = torus ? 1 + Math.max(0, 1 - (d.torusWidth || 0) / d.diameter) : 1;   // a ring has two circles, the inner one smaller
  const hoops = meridianLength(d, built) / sp, ups = torus ? halvings(TAU * (d.diameter / 2), sp) : nUnits === 1 ? halvings(P, sp) : nUnits * halvings(P / nUnits, sp);
  const stemBars = stem > 0 ? tw * (P / sp + stem / sp) : 0;
  const shell = faces * (hoops + 1 + ups + stemBars);
  const ties = v.tieDia > 0 && v.tieSpacing > 0 ? P / v.tieSpacing * tw : 0, dowels = v.dowelDia > 0 && v.dowelSpacing > 0 ? P / v.dowelSpacing * tw : 0;
  const cage = v.ringCount >= 4 && v.ringDia > 0 ? v.ringCount * (torus ? 2 : nUnits) : 0;
  const bars = shell + ties + dowels + cage;
  const length = (faces * (2.25 * S / sp + 2 * stem * P / sp) + (ties ? ties * 0.6 : 0)) / 1000, stock = v.stock || STOCK_START;
  const pieces = bars + Math.max(0, (length * 1000 - shell * 0.4 * stock) / stock);
  const r = barRate(kind), ms = barTimeMs(bars, kind);
  return { bars: Math.round(bars), pieces: Math.round(pieces), length, shell: Math.round(shell), ties: Math.round(ties), dowels: Math.round(dowels), ms, perBar: ms / Math.max(1, bars), measured: r.measured, kind };
}
/** Which typed spacings are below MIN_BAR_SPACING: [{ field, typed, min, bars, ms }] with the effect of each: the bars it would make (and the time they take) on this dome. */
export function spacingWarnings(d, built, inp, kind = 'free') {
  const v = inp.values, out = [], one = (field, typed, key) => {
    if (!(typed > 0 && typed < MIN_BAR_SPACING)) return;
    const e = estimateBars(d, built, inp, kind);
    out.push({ field, typed, min: MIN_BAR_SPACING, bars: e.bars, ms: e.ms, count: key === 'shell' ? e.shell : key === 'tie' ? e.ties : e.dowels, kind: key });
  };
  one('barSpacing', d.barSpacing, 'shell'); one('barTieSpacing', v.tieDia > 0 ? v.tieSpacing : 0, 'tie'); one('barDowelSpacing', v.dowelDia > 0 ? v.dowelSpacing : 0, 'dowel');
  return out;
}

/**
 * The bars of a design. d = a resolved design, built = build() output, inp = cleanBarInput(raw), spec = the cleaned spec pack or null.
 * → { applicable, why ('none' | 'shape' | 'many'), input, draw, drawn (pieces drawn), elements ([] unless drawing), rows (the schedule), sets (per set),
 *     totals { pieces, length (m, laps in), lap (m, the laps alone), mass (kg) }, ratios, spacing, layout, remarks: [{ code, vars }], ms }
 */
export function rebar(d, built, inp, spec = null, opt = {}) {
  const t0 = Date.now(), v = inp.values, remarks = [];
  const out = { applicable: false, why: 'none', input: inp, draw: false, drawn: 0, elements: [], rows: [], sets: [], totals: { pieces: 0, length: 0, lap: 0, mass: 0 }, ratios: [], spacing: null, layout: null, remarks, ms: 0 };
  if (!(d.barDia > 0 && d.barSpacing > 0)) return out;
  if (opt.rebarResult) return opt.rebarResult;   // 0.12.1: a layout made elsewhere (the page's worker) for these very inputs
  const round = (d.shape === 'sphere' || d.shape === 'ellipse') && (!d.plan || d.plan === 'round') && !(Array.isArray(d.joined) && d.joined.length);
  const torus = d.shape === 'torus', general = !round || !!opt.general;
  // 0.12 DOME.11: a free shape needs the general builder's own surfaces (layout.infos); a ring needs its meridian
  if (general && !torus && !(built.layout && built.layout.infos)) { out.why = 'shape'; return out; }
  if (torus && !(built.layout && built.layout.meridian)) { out.why = 'shape'; return out; }   // 0.12.1 (finish): a ring with an opening gets its bars over the swept part (rebarfree.js `part`); its rounded ends and end walls stay counted (remark part.ends)
  const m = built.layout && built.layout.meridian ? built.layout.meridian : meridian(d), M = built.metrics;
  const dia = d.barDia, sp = d.barSpacing, A = (Math.PI * dia * dia) / 4, hs = d.stem, tf = d.foam, tb = d.shell + d.thicken, a = d.diameter / 2, cm = d.cover;
  const two = v.mats === 'two';
  const stock = v.stock;
  const lapR = resolveLap(inp, spec, remarks);   // 0.12 DOME.11: a typed multiple, else the pack's number (clause shown), else none
  let lap = lapR.mult * dia;
  if (lap > 0 && lap >= stock / 2) { remarks.push({ code: 'lap.long', vars: { lap: Math.round(lap), stock } }); lap = 0; }
  out.lapFrom = lapR.from; out.lapCite = lapR.cite; out.lapMult = lapR.mult;
  const bends = resolveBends(inp, spec, remarks);
  if (inp.stockFrom === 'start') remarks.push({ code: 'stock.start', vars: { stock } });
  const tmin = d.shell;
  if (two && tmin < 2 * cm + 4 * dia) remarks.push({ code: 'mats.thin', vars: { need: Math.round(2 * cm + 4 * dia), have: Math.round(tmin) } });
  if (!two && tmin < 2 * cm + 2 * dia) remarks.push({ code: 'cover.thin', vars: { need: Math.round(2 * cm + 2 * dia), have: Math.round(tmin) } });
  // 0.12.1: count the bars first (cheap). Below the minimum spacing the bars are still laid out, with a warning; above the soft cap the page asks; the hard stop is for a typing slip.
  const kind = general ? 'free' : 'round', est = estimateBars(d, built, inp, kind);
  out.estimate = est; out.spacingWarnings = spacingWarnings(d, built, inp, kind);
  for (const w of out.spacingWarnings) remarks.push({ code: 'spacing.min.' + w.kind, vars: { typed: w.typed, min: w.min, count: w.count, bars: w.bars, secs: Math.max(1, Math.round(w.ms / 1000)) } });
  if (est.bars > HARD_STOP_BARS) { out.why = 'many'; remarks.push({ code: 'many', vars: { max: HARD_STOP_BARS, n: est.bars, typed: sp } }); return out; }
  if ((est.bars > SOFT_CAP_BARS || est.ms > SOFT_CAP_MS) && !opt.layBars && !opt.rebarResult) { out.why = 'ask'; remarks.length = 0; remarks.push({ code: 'ask', vars: { bars: est.bars, pieces: est.pieces, secs: Math.max(1, Math.round(est.ms / 1000)), soft: SOFT_CAP_BARS, softSecs: SOFT_CAP_MS / 1000 } }); for (const w of out.spacingWarnings) remarks.push({ code: 'spacing.min.' + w.kind, vars: { typed: w.typed, min: w.min, count: w.count, bars: w.bars, secs: Math.max(1, Math.round(w.ms / 1000)) } }); return out; }
  out.bends = bends;
  if (general) {
    const R = rebarFree(d, built, inp, spec, { remarks, stock, lap, bends, coarse: !!opt.coarse, integrate: !!opt.integrate, baseSpacingFactor: opt.baseSpacingFactor });
    if (!R) { out.why = 'shape'; return out; }
    out.applicable = true; out.why = null;
    const rule = spec && spec.values && spec.values['shell.rebar.spacing.max'] && Number.isFinite(spec.values['shell.rebar.spacing.max'].number) ? spec.values['shell.rebar.spacing.max'] : null;
    const L = R.largestSpacing;
    out.spacing = { largest: L.largest, meridian: L.meridian, hoop: L.hoop, typed: sp, rule: rule ? rule.number : null, rec: rule, ok: rule ? L.largest <= rule.number + 1e-9 : null };
    Object.assign(out, { rows: R.rows, sets: R.sets, totals: R.totals, ratios: R.ratios, layout: R.layout, endBars: R.endBars || null });
    out.draw = !!v.draw;
    if (out.draw) {
      if (R.pieces.length > MAX_DRAWN) { remarks.push({ code: 'draw.many', vars: { n: R.pieces.length, max: MAX_DRAWN } }); out.draw = false; }
      else {
        out.elements = barElements(R.rows, d, v); out.drawn = R.pieces.length;
        // i18n-ignore: element name written into the model, like the other bar names
        if (R.endBars) { const ee = barElements(R.endBars.rows, d, v); for (const e of ee) { e.key = 'end.' + e.key; e.name = 'Rounded end, ' + e.name; } out.elements.push(...ee); out.drawn += R.endBars.drawn; }   // 0.12 DOME.34: drawn, not in the schedule
        if (R.rows.length > MAX_ELEMENTS) remarks.push({ code: 'draw.merged', vars: { rows: R.rows.length, n: out.elements.length } });
      }
    }
    out.pieces = R.pieces;
    out.coarse = !!opt.coarse;
    out.ms = Date.now() - t0; out.layoutMs = R.ms;
    if (!opt.coarse) noteBarRate(R.ms, est.bars, 'free');
    return out;
  }
  out.applicable = true; out.why = null;

  // ---- the surfaces of each face
  const T = (z) => thicknessAt(d, z), N = 512;
  const faces = (two ? ['o', 'i'] : ['m']).map((f) => {
    const hoopOff = f === 'o' ? (z) => tf + cm + dia / 2 : f === 'i' ? (z) => tf + T(z) - cm - dia / 2 : (z) => tf + T(z) / 2 - dia / 2;
    const merOff = f === 'o' ? (z) => tf + cm + 1.5 * dia : f === 'i' ? (z) => tf + T(z) - cm - 1.5 * dia : (z) => tf + T(z) / 2 + dia / 2;
    const Sh = surface(matCurve(m, d, hoopOff, N)), Sm = surface(matCurve(m, d, merOff, N));
    // the stem wall: horizontals outward of the verticals; a face sits `cover` in from the wall's face
    const mid = a - tf - tb / 2;
    const rsh = f === 'o' ? a - tf - cm - dia / 2 : f === 'i' ? a - tf - tb + cm + dia / 2 : mid + dia / 2, rsv = f === 'o' ? a - tf - cm - 1.5 * dia : f === 'i' ? a - tf - tb + cm + 1.5 * dia : mid - dia / 2;
    return { f, Sh, Sm, rsh, rsv };
  });
  const faceMark = (f) => (f === 'm' ? '' : f);

  // ---- openings: zones of a bar's centre line that are removed
  const zones = ((built.layout && built.layout.kept) || []).map((o, i) => ({ i, ac: (o.a0 + o.a1) / 2, half: (o.a1 - o.a0) / 2, zlo: o.sill - cm, zhi: o.head + cm, sill: o.sill, head: o.head, n: o.n }));
  const marg = (r) => Math.asin(Math.min(1, cm / Math.max(r, cm)));
  const inZone = (z, r, th, zn) => z >= zn.zlo && z <= zn.zhi && Math.abs(sdiff(th, zn.ac)) < zn.half + marg(r);
  const cuts = zones.map(() => ({}));   // zone → face → { h, m }
  const noteCut = (zi, f, kind) => { const c = (cuts[zi][f] ||= { h: 0, m: 0 }); c[kind]++; };

  const pieces = [];   // { set, face, dia, shape, len, radius, legs?, lap, path: () => [[x, y, z]…], closed? }
  const fullPiece = (p) => { pieces.push(p); };
  const stockPieces = (l, S, a0, th, base) => {
    // an open bar along a surface from arc a0 to a0 + l: its stock pieces
    const { n, e } = splitOpen(l, stock, lap);
    for (let k = 0; k < n; k++) {
      const s0 = a0 + k * (e - lap), s1 = Math.min(a0 + l, s0 + e);
      const radius = S.pts[0][0] === S.pts[S.pts.length - 1][0] && S.pts.length === 2 ? null : turnRadius(S, s0, s1);
      const sh = lap > 0 && n > 1 ? (k % 2) * dia : 0;   // 0.12 DOME.11: lapped pieces lie side by side, one bar diameter apart
      const two2 = (q) => { const a2 = S.at(q); return xyz(a2[0], a2[1], th + (sh ? sh / Math.max(a2[0], 50) : 0)); };
      fullPiece({ ...base, shape: radius === null ? 'straight' : 'curved', len: s1 - s0, radius, lap: k ? lap : 0, ends: [k === 0, k === n - 1], path: () => (S.pts.length === 2 ? [two2(s0), two2(s1)] : meridianPath(S, s0, s1, th, sh)) });
    }
  };
  /** The runs of a bar along a surface that the openings leave: [[arc from, arc to]…], and which zones cut it. */
  const runsOf = (S, th, aEnd) => {
    if (!zones.length) return { runs: [[0, aEnd]], hit: [] };
    const steps = Math.max(2, Math.ceil(aEnd / 40)), at = (s) => S.at(s), bad = (s) => { const p = at(s); return zones.findIndex((zn) => inZone(p[1], p[0], th, zn)); };
    const hit = new Set(), runs = []; let start = null, prev = 0, prevBad = bad(0);
    if (prevBad >= 0) hit.add(prevBad); else start = 0;
    for (let k = 1; k <= steps; k++) {
      const s = (aEnd * k) / steps, b = bad(s);
      if (b >= 0) hit.add(b);
      if ((b >= 0) !== (prevBad >= 0)) {
        let lo = prev, hi = s; for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if ((bad(mid) >= 0) === (prevBad >= 0)) lo = mid; else hi = mid; }
        if (prevBad < 0) { runs.push([start, lo]); start = null; } else start = hi;
      }
      prev = s; prevBad = b;
    }
    if (prevBad < 0 && start !== null) runs.push([start, aEnd]);
    return { runs: runs.filter((r) => r[1] - r[0] > 1), hit: [...hit] };
  };
  /** A hoop (a horizontal circle) at radius r, height z: its stock pieces, with the gaps the openings leave. idx staggers the joints. */
  const hoop = (base, r, z, idx, shiftFn = null) => {
    const at = (m) => (m && shiftFn ? shiftFn(m * dia) : [r, z]);
    const gaps = [];
    zones.forEach((zn) => { if (z >= zn.zlo && z <= zn.zhi) { const mg = marg(r), g0 = wrap(zn.ac - zn.half - mg), g1 = g0 + 2 * (zn.half + mg); gaps.push([g0, g1, zn.i]); } });
    const hitZones = new Set(gaps.map((g) => g[2]));
    if (!gaps.length) {
      const C = TAU * r, { n, e } = splitClosed(C, stock, lap), pitch = TAU / n, phi0 = ((idx % 3) / 3) * pitch, span = e / r;
      for (let k = 0; k < n; k++) {
        const th0 = phi0 + k * pitch, closed = n === 1 && !(lap > 0);
        // 0.12 DOME.11: side by side in a lap (the last piece of an odd ring: two diameters); one piece longer than its ring: its tail beside its head
        const m = lap > 0 && n > 1 ? (k === n - 1 && n % 2 === 1 ? 2 : k % 2) : 0, [rr, zz] = at(m);
        if (n === 1 && lap > 0) {
          const [r2, z2] = at(1);
          fullPiece({ ...base, shape: 'curved', len: e, radius: r, lap, closed: false, ends: [false, false], path: () => circlePath(r, z, th0, TAU, false).concat(circlePath(r2, z2, th0 + TAU, lap / r2, false).slice(1)) });
          continue;
        }
        fullPiece({ ...base, shape: n === 1 ? 'hoop' : 'curved', len: e, radius: rr, lap: lap > 0 ? lap : 0, closed, path: () => circlePath(rr, zz, th0, closed ? TAU : e / rr, closed) });
      }
      return hitZones;
    }
    // merge the gaps (each may cross 2 pi) into a sorted list of covered intervals on [0, 2 pi)
    let iv = []; for (const [g0, g1] of gaps) { if (g1 > TAU) { iv.push([g0, TAU], [0, g1 - TAU]); } else iv.push([g0, g1]); }
    iv.sort((p, q) => p[0] - q[0]); const merged = []; for (const x of iv) { const l = merged[merged.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push([...x]); }
    const free = []; for (let k = 0; k < merged.length; k++) { const from = merged[k][1], to = k + 1 < merged.length ? merged[k + 1][0] : merged[0][0] + TAU; if (to - from > 1e-9) free.push([from, to]); }
    if (merged.length === 1 && merged[0][0] <= 1e-12 && merged[0][1] >= TAU - 1e-12) return hitZones;   // the whole circle is open
    for (const [from, to] of free) {
      const l = (to - from) * r, { n, e } = splitOpen(l, stock, lap);
      for (let k = 0; k < n; k++) {
        const s0 = k * (e - lap), s1 = Math.min(l, s0 + e), [rr, zz] = at(lap > 0 && n > 1 ? k % 2 : 0);
        fullPiece({ ...base, shape: 'curved', len: s1 - s0, radius: rr, lap: k ? lap : 0, ends: [k === 0, k === n - 1], path: () => circlePath(rr, zz, from + s0 / r, (s1 - s0) / rr, false) });
      }
    }
    return hitZones;
  };

  const layout = { faces: [], mats: two ? 2 : 1 };
  const spacingAt = [];   // [{ face, a, r, count }] for the largest spacing
  for (const F of faces) {
    const { Sh, Sm, f } = F, fm = faceMark(f);
    // ---- meridian bars and the crown ring
    const rb = Sm.pts[0][0];
    let N0 = Math.max(4, Math.ceil((TAU * rb) / sp - 1e-9)), J = 0;
    while (Math.ceil(N0 / 2 ** J) > 8) J++;
    N0 = Math.ceil(N0 / 2 ** J) * 2 ** J;
    const count = (j) => N0 / 2 ** j, thr = (j) => (count(j) * sp) / (4 * Math.PI);
    const aT = []; for (let j = 0; j < J; j++) aT.push(Math.max(aT[j - 1] || 0, Sm.arcAtRadius(thr(j))));
    const aEnd = Math.max(aT[J - 1] || 0, Sm.arcAtRadius(thr(J))), rRing = Sm.at(aEnd)[0];
    for (let i = 0; i < N0; i++) {
      let s = 0; if (i === 0) s = J; else { let q = i; while (q % 2 === 0 && s < J) { q /= 2; s++; } }
      const end = s < J ? aT[s] : aEnd, th = (TAU * (i + 0.5)) / N0, { runs, hit } = runsOf(Sm, th, end);
      hit.forEach((zi) => noteCut(zi, f, 'm'));
      for (const [r0, r1] of runs) stockPieces(r1 - r0, Sm, r0, th, { set: 'meridians', face: f, dia, stage: s });
    }
    // ---- hoops on the surface, up to the crown ring
    const aEndH = Sh.arcAtRadius(rRing), nh = Math.max(1, Math.ceil(aEndH / sp - 1e-9)), hoopSp = aEndH / nh;
    for (let k = 0; k < nh; k++) {
      const [r, z] = Sh.at(((k + 0.5) * aEndH) / nh), zs = hoop({ set: 'hoops', face: f, dia, k }, r, z, k, (dd) => { const q = Sh.at(Sh.arcAtZ(z) + dd); return [q[0], q[1]]; });
      zs.forEach((zi) => noteCut(zi, f, 'h'));
    }
    const [rr, zr] = Sh.at(aEndH); hoop({ set: 'crown', face: f, dia }, rr, zr, 0, (dd) => { const q = Sh.at(Sh.arcAtZ(zr) + dd); return [q[0], q[1]]; });
    // ---- the stem wall
    let stem = null;
    if (hs > 0) {
      const rv = F.rsv, rh = F.rsh, Sv = surface([[rv, 0], [rv, hs]]);
      const Nv = Math.max(4, Math.ceil((TAU * rv) / sp - 1e-9)), nHz = Math.max(1, Math.ceil(hs / sp - 1e-9));
      for (let i = 0; i < Nv; i++) {
        const th = (TAU * (i + 0.5)) / Nv, { runs, hit } = runsOf(Sv, th, hs);
        hit.forEach((zi) => noteCut(zi, f, 'm'));
        for (const [r0, r1] of runs) stockPieces(r1 - r0, Sv, r0, th, { set: 'stem', face: f, dia, dir: 'v' });
      }
      for (let k = 0; k < nHz; k++) { const zh = ((k + 0.5) * hs) / nHz, zs = hoop({ set: 'stem', face: f, dia, dir: 'h' }, rh, zh, k, (dd) => [rh, zh + dd]); zs.forEach((zi) => noteCut(zi, f, 'h')); }
      stem = { verticals: Nv, horizontals: nHz, spacingH: hs / nHz };
    }
    layout.faces.push({ face: f, hoops: nh, hoopArc: aEndH, hoopSpacing: hoopSp, meridians: N0, stages: J, stageArcs: aT, crownArc: aEnd, ringRadius: rRing, baseRadius: rb, stem });
    // largest spacings of this face: the meridian bars along the hoop, every sample from the base to the crown ring
    for (let k = 0; k <= 48; k++) { const arc = (aEnd * k) / 48, r = Sm.at(arc)[0]; let c = N0; for (let j = 0; j < J && aT[j] <= arc; j++) c = count(j + 1); spacingAt.push({ f, arc, r, count: c, sp: (TAU * r) / c }); }
    F.N0 = N0; F.J = J; F.aT = aT; F.aEnd = aEnd; F.nh = nh; F.aEndH = aEndH; F.hoopSp = hoopSp; F.rRing = rRing;
  }

  // ---- trim bars: the bars an opening cuts are replaced by an equal count of the same size
  const trim = [];
  zones.forEach((zn, zi) => {
    for (const F of faces) {
      const c = cuts[zi][F.f]; if (!c) continue;
      const fmk = faceMark(F.f), ext = lap > 0 ? lap : sp;
      // the face's meridian line down the stem and up the shell, for the side bars
      const prof = surface([...(hs > 0 ? [[F.rsv, 0]] : []), ...F.Sm.pts]), r0 = prof.at(prof.arcAtZ((zn.sill + zn.head) / 2))[0];
      const zlo = Math.max(zn.sill - ext, prof.pts[0][1]), zhi = Math.min(zn.head + ext, prof.pts[prof.pts.length - 1][1]);
      const a0 = prof.arcAtZ(zlo), a1 = prof.arcAtZ(zhi), hn = c.h, sides = [Math.ceil(hn / 2), Math.floor(hn / 2)];
      [-1, 1].forEach((sgn, si) => {
        for (let k = 0; k < sides[si]; k++) {
          const u = cm + 1.5 * dia + 2 * dia * k, th = zn.ac + sgn * (zn.half + Math.asin(Math.min(1, u / r0)));
          stockPieces(a1 - a0, prof, a0, th, { set: 'trim', face: F.f, dia, dir: 'side', zone: zn.n });
        }
      });
      // over the head: arcs of the hoop surface, every two diameters
      for (let k = 0; k < c.m; k++) {
        const z = zn.head + cm + dia / 2 + 2 * dia * k + (zn.head >= hs ? 0 : 0);
        if (z > F.Sh.pts[F.Sh.pts.length - 1][1]) { remarks.push({ code: 'trim.crown', vars: { n: zn.n } }); break; }
        const zz = Math.max(z, F.Sh.pts[0][1]), arcZ = F.Sh.arcAtZ(zz), [r, zr] = F.Sh.at(arcZ);
        const half = zn.half + Math.asin(Math.min(1, (cm + ext) / r)), l = 2 * half * r, { n, e } = splitOpen(l, stock, lap);
        for (let j = 0; j < n; j++) {
          const s0 = j * (e - lap), s1 = Math.min(l, s0 + e), q2 = lap > 0 && n > 1 && j % 2 ? F.Sh.at(arcZ + dia) : [r, zr], rr = q2[0], zq = q2[1];
          fullPiece({ set: 'trim', face: F.f, dia, dir: 'head', zone: zn.n, shape: 'curved', len: s1 - s0, radius: rr, lap: j ? lap : 0, ends: [j === 0, j === n - 1], path: () => circlePath(rr, zq, zn.ac - half + s0 / r, (s1 - s0) / rr, false) });
        }
      }
      trim.push({ zone: zn.n, face: F.f, hoopsCut: c.h, meridiansCut: c.m, side: hn, head: c.m, ext });
    }
  });
  layout.trim = trim;
  if (trim.length) remarks.push({ code: 'trim.rule', vars: {} });

  // ---- the ring beam cage and the dowels
  const rc = M.rc, fw = d.footingWidth, depth = d.footingDepth, ce = d.coverEarth;
  let ring = null, ties = null, dowels = null;
  if (v.ringCount >= 4 && v.ringDia > 0) {
    const tie = v.tieDia > 0 && v.tieSpacing > 0 ? v.tieDia : 0, inset = ce + tie + v.ringDia / 2, w = fw - 2 * inset, h = depth - 2 * inset;
    if (w <= 0 || h <= 0) remarks.push({ code: 'ring.small', vars: { need: Math.round(2 * (ce + tie) + 3 * v.ringDia), width: fw, depth } });
    else {
      // the bar positions on the rectangle (x across the ring beam from its centre, z up from its bottom): corners first, the rest along the edges by length
      const pos = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], rest = v.ringCount - 4;
      const edges = [{ p: [-w / 2, 0], q: [w / 2, 0], l: w }, { p: [w / 2, 0], q: [w / 2, h], l: h }, { p: [w / 2, h], q: [-w / 2, h], l: w }, { p: [-w / 2, h], q: [-w / 2, 0], l: h }];
      const per = (2 * (w + h)), give = edges.map((e) => Math.floor((rest * e.l) / per)); let left = rest - give.reduce((s, x) => s + x, 0);
      const order = edges.map((e, i) => i).sort((x, y) => edges[y].l - edges[x].l); for (let i = 0; left > 0; i = (i + 1) % 4, left--) give[order[i]]++;
      edges.forEach((e, i) => { for (let k = 1; k <= give[i]; k++) { const u = k / (give[i] + 1); pos.push([e.p[0] + u * (e.q[0] - e.p[0]), e.p[1] + u * (e.q[1] - e.p[1])]); } });
      pos.forEach(([x, zz], k) => { const zb = -depth + inset + zz, cx = -x, cz = h / 2 - zz, cl = Math.hypot(cx, cz) || 1; hoop({ set: 'ringbeam', face: 'm', dia: v.ringDia, k }, rc + x, zb, k, (dd) => [rc + x + (cx / cl) * dd, zb + (cz / cl) * dd]); });
      ring = { count: v.ringCount, dia: v.ringDia, width: w, height: h, positions: pos, radius: rc };
    }
    if (tie && w > 0 && h > 0) {
      const ta = fw - 2 * ce - tie, tb2 = depth - 2 * ce - tie, nt = Math.ceil((TAU * rc) / v.tieSpacing - 1e-9), len = 2 * (ta + tb2);
      for (let i = 0; i < nt; i++) {
        const th = (TAU * (i + 0.5)) / nt, x0 = rc - ta / 2, x1 = rc + ta / 2, z0 = -depth + ce + tie / 2, z1 = -ce - tie / 2;
        fullPiece({ set: 'ties', face: 'm', dia: tie, shape: 'tie', len, radius: null, lap: 0, legs: [ta, tb2], closed: true, path: () => [xyz(x0, z0, th), xyz(x1, z0, th), xyz(x1, z1, th), xyz(x0, z1, th)] });
      }
      ties = { count: nt, dia: tie, spacing: (TAU * rc) / nt, legs: [ta, tb2] };
    }
  }
  if (v.dowelDia > 0 && v.dowelSpacing > 0 && (v.dowelFoot > 0 || v.dowelUp > 0)) {
    const nd = Math.max(1, Math.ceil((TAU * rc) / v.dowelSpacing - 1e-9)), zb = -depth + ce + v.dowelDia / 2, vert = -zb;
    const dir = hs > 0 ? [0, 1] : (() => { const g = faces[0].Sm.at(0)[2]; return [Math.cos(g), Math.sin(g)]; })();
    if (v.dowelFoot > fw - 2 * ce) remarks.push({ code: 'dowel.foot', vars: { foot: Math.round(v.dowelFoot), room: Math.round(fw - 2 * ce) } });
    let skipped = 0, made = 0;
    for (let i = 0; i < nd; i++) {
      const th = (TAU * (i + 0.5)) / nd;
      if (zones.some((zn) => zn.zlo <= 0 && Math.abs(sdiff(th, zn.ac)) < zn.half + marg(rc))) { skipped++; continue; }
      made++;
      const len = v.dowelFoot + vert + v.dowelUp;
      fullPiece({ set: 'dowels', face: 'm', dia: v.dowelDia, shape: 'dowel', len, radius: null, lap: 0, legs: [v.dowelFoot, vert, v.dowelUp],
        path: () => [xyz(rc - v.dowelFoot, zb, th), xyz(rc, zb, th), xyz(rc, 0, th), xyz(rc + dir[0] * v.dowelUp, dir[1] * v.dowelUp, th)] });
    }
    dowels = { count: made, planned: nd, skipped, spacing: (TAU * rc) / nd, legs: [v.dowelFoot, vert, v.dowelUp], dia: v.dowelDia };
    if (skipped) remarks.push({ code: 'dowel.door', vars: { n: skipped } });
  }
  layout.ring = ring; layout.ties = ties; layout.dowels = dowels;

  // ---- the schedule: one row (mark) for each set, face, size, shape and length
  // ---- bends and hooks (barcommon.js): a hook at the ends of a whole bar, fillet arcs at a tie's and a dowel's corners, when a bend diameter is in force
  const roundNormal = (p, pc) => {
    const r = Math.hypot(p[0], p[1]) || 1;
    if (pc.set === 'stem' || (hs > 0 && p[2] < hs - 1e-6)) return [p[0] / r, p[1] / r, 0];
    const z = p[2] - hs;
    if (m.shape === 'sphere') { const c = m.H - m.R, w = [p[0], p[1], z - c], l = Math.hypot(w[0], w[1], w[2]) || 1; return [w[0] / l, w[1] / l, w[2] / l]; }
    const w = [p[0] / (m.a * m.a), p[1] / (m.a * m.a), z / (m.H * m.H)], l = Math.hypot(w[0], w[1], w[2]) || 1;
    return [w[0] / l, w[1] / l, w[2] / l];
  };
  const bendInfo = finishBends(pieces, { bends, normalAt: roundNormal });
  // ---- the schedule: one row (mark) for each set, face, size, shape and length
  const { rows, totals, sets } = makeSchedule(pieces, faceMark, false);

  // ---- the steel ratios the layout gives, each way, at the crown ring, mid-height and the base (area of steel ÷ (spacing × thickness), the faces added)
  const ratios = [];
  const zTop = faces[0].Sm.pts[faces[0].Sm.pts.length - 1][1], zMid = hs + (zTop - hs) / 2;
  const stations = [['base', (F) => 0, d.shell + d.thicken, 'shell'], ['mid', (F) => F.Sm.arcAtZ(zMid), null, 'shell'], ['crown', (F) => F.aEnd, d.shell, 'shell']];
  for (const [name, arcOf] of stations) {
    let mer = 0, hoopR = 0, thick = 0;
    for (const F of faces) {
      const arc = arcOf(F), [r, zg] = F.Sm.at(arc), t = T(zg - hs);
      let c = F.N0; for (let j = 0; j < F.J && F.aT[j] <= arc + 1e-9; j++) c = F.N0 / 2 ** (j + 1);
      if (name === 'crown') c = F.N0 / 2 ** F.J;
      mer += (c * A) / (TAU * r * t); hoopR += A / (F.hoopSp * t); thick = t;
    }
    ratios.push({ station: name, dir: 'meridian', ratio: mer, want: d.rebarRatio, ok: mer >= d.rebarRatio - 1e-12, thickness: thick }, { station: name, dir: 'hoop', ratio: hoopR, want: d.rebarRatio, ok: hoopR >= d.rebarRatio - 1e-12, thickness: thick });
  }
  if (hs > 0) {
    let mv = 0, hz = 0;
    for (const F of faces) { const lf = layout.faces.find((x) => x.face === F.f); mv += (lf.stem.verticals * A) / (TAU * F.rsv * tb); hz += A / (lf.stem.spacingH * tb); }
    ratios.push({ station: 'stem', dir: 'meridian', ratio: mv, want: d.rebarRatio, ok: mv >= d.rebarRatio - 1e-12, thickness: tb }, { station: 'stem', dir: 'hoop', ratio: hz, want: d.rebarRatio, ok: hz >= d.rebarRatio - 1e-12, thickness: tb });
  }
  // ---- the largest spacing in the layout against the pack's rule
  const rule = spec && spec.values && spec.values['shell.rebar.spacing.max'] && Number.isFinite(spec.values['shell.rebar.spacing.max'].number) ? spec.values['shell.rebar.spacing.max'] : null;
  const mer = spacingAt.reduce((x, y) => (y.sp > x.sp ? y : x), spacingAt[0]), hoopMax = Math.max(...layout.faces.map((x) => x.hoopSpacing), ...layout.faces.map((x) => (x.stem ? x.stem.spacingH : 0)));
  const largest = Math.max(mer.sp, hoopMax);
  out.spacing = { largest, meridian: mer.sp, hoop: hoopMax, typed: sp, rule: rule ? rule.number : null, rec: rule, ok: rule ? largest <= rule.number + 1e-9 : null };

  layout.bends = bendInfo; layout.pieces = pieces.length;
  Object.assign(out, { rows, sets, totals, ratios, layout });
  if (opt.keepPieces) out.pieces = pieces;   // DOME.33 (second pass): the shell cracking run reads the bars' own paths (fe3/barfield.js)
  out.draw = !!v.draw;
  if (out.draw) {
    if (pieces.length > MAX_DRAWN) { remarks.push({ code: 'draw.many', vars: { n: pieces.length, max: MAX_DRAWN } }); out.draw = false; }
    else {
      out.elements = barElements(rows, d, v);
      out.drawn = pieces.length;
      if (rows.length > MAX_ELEMENTS) remarks.push({ code: 'draw.merged', vars: { rows: rows.length, n: out.elements.length } });
    }
  }
  out.ms = Date.now() - t0;
  if (!opt.coarse) noteBarRate(out.ms, est.bars, 'round');
  return out;
}

/** The bar schedule as CSV text. t = the host's translator; V(v, unit) → [number, unit] in the system asked (report.js style). */
export function barScheduleCsv(rb, t = (k) => k, system = 'metric', shown = (v, u) => ({ value: v, unit: u })) {
  const cell = (x) => { let s = String(x ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const line = (...c) => c.map(cell).join(',');
  const n = (x, dp = 2) => (Number.isFinite(x) ? String(Number(x.toFixed(dp))) : '');
  const sz = (mm) => { const x = shown(mm, 'mm', system); return n(x.value, system === 'imperial' ? 3 : 1) + ' ' + x.unit; };
  const L = (m, dp = 3) => { const x = shown(m, 'm', system); return n(x.value, dp) + ' ' + x.unit; };
  const out = [line(t('dome.notice')), line(t('dome.bars.sched.title')), line(t('dome.bars.sched.note'))];
  if (rb.layout && rb.layout.free && rb.layout.up && !rb.layout.torus) { const up = rb.layout.up; out.push(line(t('dome.bars.lay.up'), up.integrated ? t('dome.bars.lay.up.steepest.int', { deg: n(up.deviationDeg, 1), fills: up.fills }) : t('dome.bars.lay.up.' + up.rule, { deg: n(up.deviationDeg, 0) }))); if (up.integrated && Number.isFinite(up.gapMin)) out.push(line(t('dome.bars.lay.up.gaps.title'), t('dome.bars.lay.up.gaps', { max: sz(up.gapMax), min: sz(up.gapMin), sp: sz(rb.spacing.typed) }))); }
  if (rb.bends && rb.bends.bend > 0) out.push(line(t('dome.bars.lay.bend'), t('dome.bars.lay.bend.v', { mult: n(rb.bends.bend, 1), hooks: rb.layout && rb.layout.bends ? rb.layout.bends.hooks : 0, bends: rb.layout && rb.layout.bends ? rb.layout.bends.bends : 0 })));
  out.push(line(t('dome.bars.col.mark'), t('dome.bars.col.set'), t('dome.bars.col.size'), t('dome.bars.col.shape'), t('dome.bars.col.number'), t('dome.bars.col.length'), t('dome.bars.col.total'), t('dome.bars.col.weight'), t('dome.bars.col.detail')));
  for (const r of rb.rows) out.push(line(r.mark, t('dome.bars.set.' + r.set) + (r.face !== 'm' ? ' ' + t('dome.bars.face.' + r.face) : ''), sz(r.size), t('dome.bars.shape.' + r.shape), r.number, L(r.length / 1000, 3), L(r.total, 2), (() => { const x = shown(r.mass, 'kg', system); return n(x.value, 2) + ' ' + x.unit; })(), shapeDetail(r, t, system, shown)));
  const x = shown(rb.totals.mass, 'kg', system);
  out.push(line(t('dome.bars.total'), '', '', '', rb.totals.pieces, '', L(rb.totals.length, 2), n(x.value, 1) + ' ' + x.unit, t('dome.bars.laps', { lap: L(rb.totals.lap, 2) })));
  const alt = (mm) => { const x = shown(mm, 'mm', system === 'imperial' ? 'metric' : 'imperial'); return n(x.value, 2) + ' ' + x.unit; };
  for (const rk of rb.remarks) out.push(line(t('dome.sev.warning'), t('dome.bars.remark.' + rk.code, typeof (rk.vars || {}).min === 'number' ? { ...rk.vars, typed: sz(rk.vars.typed), minAlt: alt(rk.vars.min), min: sz(rk.vars.min) } : rk.vars || {})));
  return out.join('\n') + '\n';
}
/** The words under "detail": the radius of a curved bar, the legs of a tie or a dowel. */
export function shapeDetail(r, t, system = 'metric', shown = (v, u) => ({ value: v, unit: u })) {
  const L = (mm) => { const x = shown(mm / 1000, 'm', system); return Number(x.value.toFixed(3)) + ' ' + x.unit; };
  const hk = r.hooks ? ' · ' + t('dome.bars.hooks', { n: r.hooks }) : '';
  if (r.shape === 'tie') return t('dome.bars.legs.tie', { a: L(r.legs[0]), b: L(r.legs[1]) }) + hk;
  if (r.shape === 'dowel') return t('dome.bars.legs.dowel', { foot: L(r.legs[0]), rise: L(r.legs[1]), up: L(r.legs[2]) });
  if (r.radius) return t('dome.bars.radius', { r: L(r.radius) }) + (r.lap > 0 ? ' · ' + t('dome.bars.lapsin') : '') + hk;
  return (r.lap > 0 ? t('dome.bars.lapsin') : '') + (r.lap > 0 || !hk ? hk : hk.slice(3));
}

/**
 * When the person has typed anything about the bars beyond the size and spacing, the layout REPLACES the old one-mat count in `q` (quantities.js):
 * length and weight are the schedule's totals (laps, ring beam, dowels and trim in), the ratios are the smallest the layout gives at the crown and the base
 * in either direction. Without it `q` is left exactly as it was. → true when it replaced.
 */
export function applyLayout(q, rb) {
  if (!rb || !rb.applicable || !rb.input.active || !q.bars) return false;
  const at = (s) => Math.min(...rb.ratios.filter((x) => x.station === s).map((x) => x.ratio));
  q.bars = { ...q.bars, length: rb.totals.length, mass: rb.totals.mass, ratioCrown: at('crown'), ratioBase: at('base'), fromLayout: true };
  for (const r of q.rows) {
    if (r.id === 'bars.length') { r.value = rb.totals.length; r.note = 'schedule'; }
    if (r.id === 'bars.mass') { r.value = rb.totals.mass; r.note = 'schedule'; }
  }
  q.byId['bars.length'] = rb.totals.length; q.byId['bars.mass'] = rb.totals.mass;
  return true;
}

/**
 * A rebar result as plain data that can cross a worker's boundary (no functions): the pieces are left out (their paths are in `elements` when the bars are drawn), each schedule row loses
 * its `group` (the list of pieces). `unpackRebar` is its other half: the same result with no pieces, which is all the page needs to show, place and save it.
 */
export function packRebar(rb) {
  const o = { ...rb };
  delete o.pieces;
  if (o.endBars) o.endBars = { ...o.endBars, pieces: undefined, rows: o.endBars.rows.map((r) => { const x = { ...r }; delete x.group; return x; }) };   // 0.12 DOME.34
  o.rows = (rb.rows || []).map((r) => { const x = { ...r }; delete x.group; return x; });
  return JSON.parse(JSON.stringify(o));
}
export function unpackRebar(p) { return { ...p, pieces: [], fromWorker: true }; }
