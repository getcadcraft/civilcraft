/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pitfalls.js — design checks that steer a person away from the usual trouble in a sprayed-concrete dome home (0.12.1 DOME.13, lane pitfalls; row DOME.13).
 * Host-free and DOM-free: a design result and the raw input in, a list of findings out. No money, no U-value or dew point that the person did not give the
 * figures for, no code check: every limit below is a STARTING FIGURE OF OURS ("not from a standard") that a person can type over (`cleanPitfallInput`).
 *
 * A finding is { id, kind, problem (1 to 7), level ('ok' | 'look' | 'act'), title, why (text keys `dome.pit.<kind>.title` / `.why`), vars, figures:
 * [{ id, value, unit }] (SI: the panel shows them in the person's units), fix: { label (a key), vars, patch } | null }. `applyPatch(raw, patch)` makes the
 * raw input the fix stands for, so a finding can be raised and then cleared by its own button (the tests do exactly that).
 *
 * The seven problems, in our own words: 1 openings (a flat frame in a curved shell interrupts it), 2 usable space (standing height and straight furniture
 * towards the edge), 3 heat, air and moisture (where the foam is interrupted, what is only geometry), 4 services (paths through a shell that wants to stay whole),
 * 5 cost of non-standard work (said in words, never in money), 6 changes later (an opening cannot simply be sawn in), 7 a home that can be inspected, repaired
 * and adapted in thirty years (the building record).
 */
import { DEFAULT_OPENINGS } from './model.js';
import { profile, archFor, ARCH_FRAME_START } from './openings.js';
import { shellLines, roundPlan } from './pitgeom.js';
import { innerSection } from './freebuild.js';
import { lengthText } from './units.js';
import { msg } from './words.js';
import { serviceFindings, cleanServiceInput, laterPlanEnts } from './services.js';
import { rampFindings } from './rampchecks.js';

/** Starting figures (NOT FROM ANY STANDARD, except the two textbook surface resistances and the concrete's conductivity, which are textbook starting figures and say so). */
export const PIT_START = {
  openShare: 0.15,        // an opening wider than this share of the dome's circumference is flagged (ours)
  pier: 900,              // mm of wall between two openings below which they are flagged (ours)
  leanDeg: 60,            // degrees from vertical above which an opening's head sits in the leaning part of the shell (ours)
  hood: 300,              // mm: the hood the one-click fix adds (ours)
  furnitureHeight: 2000,  // mm: a full-height cabinet or door (ours)
  furnitureLean: 600,     // mm of floor lost under tall furniture above which the finding is raised (ours)
  furnitureGap: 50,       // mm: the most the wall may lean in over the furniture height for a cabinet to stand against it (ours)
  usableShare: 0.8,       // the share of the floor that should keep the furniture height (ours)
  rsi: 0.13, rse: 0.04,   // m2 K / W, textbook starting figures for the surface resistances of a roof or wall, labelled so
  rampSlope: 12,          // a ramp steeper than 1 in this is flagged (ours, "check your code"; 1 in 12 is also BimCraft's Ramp tool's starting slope)
  rampRise: 750,          // mm of rise in one flight before a landing is wanted (ours, not from a standard)
  concLambda: 1.7,        // W / (m K), a textbook starting figure for dense concrete, labelled so
};
export const PIT_FIELDS = ['openShare', 'pier', 'leanLimit', 'furnitureHeight', 'furnitureLean', 'furnitureGap', 'usableShare', 'foamLambda', 'concLambda', 'rsi', 'rse', 'rampSlope', 'rampRise'];
const PIT_LIMITS = { openShare: [0.02, 0.9], pier: [100, 10000], leanLimit: [5, 85], furnitureHeight: [1000, 4000], furnitureLean: [50, 3000], furnitureGap: [0, 500], usableShare: [0.1, 1], foamLambda: [0.005, 0.5], concLambda: [0.1, 4], rsi: [0.01, 1], rse: [0.01, 1], rampSlope: [3, 50], rampRise: [100, 3000] };
const STARTS = { openShare: PIT_START.openShare, pier: PIT_START.pier, leanLimit: PIT_START.leanDeg, furnitureHeight: PIT_START.furnitureHeight, furnitureLean: PIT_START.furnitureLean, furnitureGap: PIT_START.furnitureGap, usableShare: PIT_START.usableShare, foamLambda: null, concLambda: PIT_START.concLambda, rsi: PIT_START.rsi, rse: PIT_START.rse, rampSlope: PIT_START.rampSlope, rampRise: PIT_START.rampRise };

/** The limits a person may type, with the starting figure where none was typed. → { values, from: { field: 'yours' | 'start' | 'none' }, problems }. Never throws. */
export function cleanPitfallInput(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, values = {}, from = {}, problems = [];
  for (const k of PIT_FIELDS) {
    const v = src[k], [lo, hi] = PIT_LIMITS[k];
    if (v === undefined || v === null || v === '') { values[k] = STARTS[k]; from[k] = STARTS[k] === null ? 'none' : 'start'; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) { values[k] = STARTS[k]; from[k] = STARTS[k] === null ? 'none' : 'start'; problems.push({ field: k, why: 'range', lo, hi }); continue; }
    values[k] = n; from[k] = 'yours';
  }
  return { values, from, problems };
}

/** The raw input a fix stands for. patch = { raw: { key: value | null (remove) }, openings: [{ i (0-based), set, unset }], services: list }. Returns a new raw object; the old one is not touched. */
export function applyPatch(raw, patch) {
  const out = { ...(raw || {}) };
  if (!patch) return out;
  if (patch.raw) for (const [k, v] of Object.entries(patch.raw)) { if (v === null || v === undefined) delete out[k]; else out[k] = v; }
  if (patch.openings) {
    const list = (Array.isArray(out.openings) ? out.openings : DEFAULT_OPENINGS).map((x) => ({ ...x }));
    for (const p of patch.openings) { const o = list[p.i]; if (!o) continue; Object.assign(o, p.set || {}); for (const k of p.unset || []) delete o[k]; }
    out.openings = list;
  }
  if (patch.services) out.services = patch.services.map((x) => ({ ...x }));
  return out;
}

/** The variables of a fix's words with the lengths turned into the person's units (feet and inches, or metres). */
export function fixVars(vars, system = 'metric') {
  const out = { ...(vars || {}) };
  for (const k of ['max', 'hood', 'stem', 'z', 'frameWidth', 'frameExtra']) if (k in out) out[k] = lengthText(out[k], system);
  return out;
}
const TAU = 2 * Math.PI;
const fig = (id, value, unit) => ({ id, value, unit });
const mk = (kind, problem, level, vars = {}, figures = [], fix = null, n = null) => ({ id: n === null ? kind : kind + '.' + n, kind, problem, level, title: 'dome.pit.' + kind + '.title', why: 'dome.pit.' + kind + '.why', vars: { ...vars, ...(n === null ? {} : { n }) }, figures, fix });
const fixOf = (kind, patch, vars = {}) => ({ label: 'dome.pit.' + kind + '.fix', vars, patch });
const profOf = (o) => profile({ ...o, head: o.sill + o.height, headKind: o.head && o.head !== 'flat' ? o.head : 'flat' });
/** The length of an opening's outline (mm): the two sides, the sill if it has one, the head (a flat top or the arc). */
export function outlineLength(o) {
  const pr = profOf(o), side = Math.max(0, pr.zs - pr.sill), head = pr.arched ? 2 * Math.atan2(pr.hw, pr.zs - pr.zc) * pr.R : 2 * pr.hw;
  return 2 * side + (o.sill > 0 ? 2 * pr.hw : 0) + head;
}

// ---------------------------------------------------------------------------------------------------------------------------------- usable space (problem 2)
const polyArea = (p) => Math.abs(p.reduce((s, q, i) => { const n = p[(i + 1) % p.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const polyDist = (p, poly) => { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, segDist(p, poly[i], poly[(i + 1) % poly.length])); return m; };

/**
 * One floor's usable space. level = the top of the floor above the dome's floor (0 for the dome's own floor). From the inside face: the plan area of the floor's edge, of
 * the line where the shell is at the furniture height above the floor ("the furniture line"), the ring between them (floor that cannot take a full-height piece), the lean
 * of the wall over that height and the length of the perimeter where a full-height piece can stand against the shell (the wall leans in no more than `furnitureGap`).
 * A round plan is exact (the revolved inside face, π r²); an oval or long plan is cut at the two levels (innerSection) and measured as polygons; joined domes and a ring: not measured.
 */
export function usableAt(result, level, v) {
  const d = result.design, Hf = v.furnitureHeight;
  const lines = shellLines(d);
  if (lines) {
    const edge = lines.radiusIn(level), furn = lines.radiusIn(level + Hf), lean = edge - furn;
    const area = Math.PI * edge * edge, fa = Math.PI * furn * furn;
    return { measured: true, how: 'round', level, edge, furn, area, furnitureArea: fa, lostArea: area - fa, lostShare: area > 0 ? (area - fa) / area : 0, lean, perimeter: 2 * Math.PI * edge, cabinet: lean <= v.furnitureGap + 1e-6 ? 2 * Math.PI * edge : 0, line: { type: 'circle', r: furn } };
  }
  const infos = result.built.layout && result.built.layout.infos;
  if (d.shape !== 'torus' && infos && infos.length === 1) {
    const edge = innerSection(infos[0], level + 1e-3, 240), up = innerSection(infos[0], level + Hf, 240);
    if (!edge) return { measured: false, why: 'shape' };
    const area = polyArea(edge), fa = up ? polyArea(up) : 0;
    let per = 0, cab = 0;
    for (let i = 0; i < edge.length; i++) {
      const a = edge[i], b = edge[(i + 1) % edge.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      per += len;
      // the lean here: how far the wall at the furniture height stands in from this piece of the edge
      if (!up || polyDist([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], up) <= v.furnitureGap + 1e-6) cab += up ? len : 0;
    }
    let lean = 0; if (up) { for (let i = 0; i < edge.length; i += 4) lean = Math.max(lean, polyDist(edge[i], up)); } else lean = Infinity;
    return { measured: true, how: 'free', level, edge: null, furn: null, area, furnitureArea: fa, lostArea: area - fa, lostShare: area > 0 ? (area - fa) / area : 0, lean, perimeter: per, cabinet: cab, line: up ? { type: 'poly', pts: up } : null };
  }
  return { measured: false, why: 'shape' };
}

/**
 * The stem wall height (mm) that gives the dome's own floor a typed share of usable floor (the share of the floor that keeps the furniture height). The share only grows
 * with the stem, so this is a bisection; the answer is rounded up to 10 mm. Round plans only. → { stem, share (at the answer), now (the share today) } or null (not a round
 * plan, the target already met → { stem: current }, or no stem up to the engine's limit gets there → { stem: null }).
 */
export function stemForShare(d, target, v, maxStem = 20000) {
  if (!roundPlan(d)) return null;
  const share = (stem) => { const L = shellLines({ ...d, stem }); if (!L) return 0; const e = L.radiusIn(0), f = L.radiusIn(v.furnitureHeight); return e > 0 ? (f * f) / (e * e) : 0; };
  const now = share(d.stem || 0);
  if (now >= target - 1e-12) return { stem: d.stem || 0, share: now, now };
  if (share(maxStem) < target) return { stem: null, share: share(maxStem), now };
  let lo = d.stem || 0, hi = maxStem;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (share(m) >= target) hi = m; else lo = m; }
  const stem = Math.ceil(hi / 10) * 10;
  return { stem: Math.min(stem, maxStem), share: share(Math.min(stem, maxStem)), now };
}

/** Every floor's usable space: the dome's own floor (level 0) and each used upper floor. → [{ n (0 = the dome's floor), …usableAt, headroomArea, floorArea }]. */
export function usableFloors(result, v) {
  const M = result.built.metrics, out = [];
  const base = usableAt(result, 0, v);
  out.push({ n: 0, ...base, floorArea: M.floorArea, headroomArea: M.headroomArea });
  for (const f of M.floors || []) if (f.used) out.push({ n: f.n, ...usableAt(result, f.level, v), floorArea: f.area, headroomArea: f.headroomArea });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------- heat, air, moisture (problem 3): geometry only
/**
 * What the geometry can say about heat: where the foam is interrupted or thinner (each a listed bridge with its length), the insulated area against the envelope, the
 * exterior coating's area, and the shell's U-value from thickness when the person typed the foam's conductivity (series resistances: R = Rsi + Σ t / λ + Rse, 1 / R, a textbook
 * formula; the form membrane is 1 mm and left out). Condensation risk depends on climate and on the mechanical design and is not calculated.
 */
export function thermal(result, v) {
  const d = result.design, M = result.built.metrics, kept = (result.built.layout && result.built.layout.kept) || [], bridges = [];
  const foamOf = (n) => result.built.elements.some((e) => e.group === 'entries' && e.material === 'foam' && e.props && e.props.Opening === n);
  let openLen = 0;
  for (const o of kept) openLen += outlineLength(o);
  if (kept.length) bridges.push({ id: 'frames', length: openLen, count: kept.length });
  const rows = new Map(((result.built.layout && result.built.layout.openRows) || []).map((r) => [r.n, r]));
  let bare = 0, bareN = 0;
  for (const o of kept) if (o.entry > 0 && rows.get(o.n) && rows.get(o.n).entry && !foamOf(o.n)) { bare += outlineLength(o); bareN++; }
  if (bareN) bridges.push({ id: 'entries', length: bare, count: bareN });
  const doors = kept.filter((o) => !(o.sill > 0)).reduce((t, o) => t + o.width, 0);
  bridges.push({ id: 'junction', length: Math.max(0, M.baseCircumference - doors), count: 1 });
  if (d.floorSupport === 'shell') {
    const lines = shellLines(d);
    let len = 0, n = 0;
    for (const f of M.floors || []) if (f.used && lines) { len += 2 * Math.PI * lines.radiusIn(f.level); n++; }
    if (n) bridges.push({ id: 'floors', length: len, count: n });
  }
  const envelope = M.formArea / 1e6, insulated = d.foam > 0 ? (M.formArea - M.openForm) / 1e6 : 0, coating = (M.formArea - M.openForm) / 1e6;
  let u = null;
  if (v.foamLambda > 0) {
    const R = (t) => v.rsi + t / 1000 / v.concLambda + d.foam / 1000 / v.foamLambda + v.rse;
    u = { crown: 1 / R(d.shell), base: 1 / R(d.shell + d.thicken), foamLambda: v.foamLambda, concLambda: v.concLambda, rsi: v.rsi, rse: v.rse, rsiFrom: 'start' };
  }
  return { bridges, bridgeLength: bridges.reduce((t, b) => t + b.length, 0), envelope, insulated, share: envelope > 0 ? insulated / envelope : 0, coating, u };
}

// ---------------------------------------------------------------------------------------------------------------------------------- the findings
/** → { findings, input (cleanPitfallInput), usable, thermal, nonStandard, counts } */
export function pitfalls(result, raw = {}) {
  const d = result.design, M = result.built.metrics, inp = cleanPitfallInput(raw), v = inp.values;
  const findings = [], ops = result.dome.openings || [], torus = d.shape === 'torus';
  const lines = shellLines(d), frameOn = d.frameWidth > 0 && d.frameExtra > 0, circ = Math.PI * d.diameter;
  const activeIdx = []; ops.forEach((o, i) => { if (!o.later) activeIdx.push(i); });
  const fRows = new Map((result.forces.openings || []).map((r) => [r.n, r]));
  let archedN = 0, flatN = 0, laterN = 0;
  // ---- 1. openings
  ops.forEach((o, i) => {
    const n = i + 1, arched = !!(o.head && o.head !== 'flat');
    if (o.later) laterN++;
    if (arched) archedN++;
    if (!arched && !torus) {
      flatN++;
      const row = fRows.get(activeIdx.indexOf(i) + 1), a = archFor(o.width, o.height), set = { head: a.head, ...(a.rise ? { rise: a.rise } : {}) };
      findings.push(mk('flathead', 1, 'look', { n, kind: o.kind }, [fig('width', o.width, 'mm'), ...(row && !o.later ? [fig('along', Math.abs(row.along), 'kN')] : [])], fixOf('flathead', { openings: [{ i, set }] }), n));
    }
    if (!torus && o.width / circ > v.openShare + 1e-9) {
      const w = Math.floor(v.openShare * circ);
      findings.push(mk('wide', 1, 'act', { n }, [fig('width', o.width, 'mm'), fig('share', (o.width / circ) * 100, '%'), fig('limit', v.openShare * 100, '%'), fig('max', w, 'mm')], w >= 300 ? fixOf('wide', { openings: [{ i, set: { width: w } }] }, { max: w }) : null, n));
    }
    const zHead = o.sill + o.height;
    if (lines && !torus && !(o.entry > 0)) {
      const ang = lines.leanDeg(zHead);
      if (ang > v.leanLimit + 1e-9) {
        if (o.hood > 0) findings.push(mk('leanhood', 1, 'ok', { n }, [fig('angle', ang, 'deg'), fig('hood', o.hood, 'mm')], null, n));
        else findings.push(mk('lean', 1, 'look', { n }, [fig('angle', ang, 'deg'), fig('limit', v.leanLimit, 'deg'), fig('head', zHead, 'mm')], fixOf('lean', { openings: [{ i, set: { hood: PIT_START.hood } }] }, { hood: PIT_START.hood }), n));
      }
    }
  });
  // two openings closer than a pier of wall (round plans: the arc between their edges at the base)
  if (lines && ops.length > 1 && !torus) {
    const a = d.diameter / 2, list = ops.map((o, i) => ({ i, az: (((o.az % 360) + 360) % 360 * Math.PI) / 180, half: Math.asin(Math.min(1, o.width / 2 / a)) })).sort((p, q) => p.az - q.az);
    for (let k = 0; k < list.length; k++) {
      const p = list[k], q = list[(k + 1) % list.length];
      if (list.length === 2 && k === 1) break;   // two openings: one gap, not two
      const delta = q.az - p.az + (k + 1 === list.length ? TAU : 0), gap = a * (delta - p.half - q.half);
      if (gap < v.pier - 1e-9) {
        const newAz = ((p.az + p.half + q.half + v.pier / a) * 180) / Math.PI;
        findings.push(mk('pier', 1, 'act', { n: p.i + 1, m: q.i + 1 }, [fig('gap', Math.max(0, gap), 'mm'), fig('limit', v.pier, 'mm')], fixOf('pier', { openings: [{ i: q.i, set: { az: Math.round(newAz * 100) / 100 % 360 } }] }, { n: q.i + 1 }), p.i + 1));
      }
    }
  }
  if (!torus && ops.some((o) => !o.later) && !frameOn) {
    findings.push(mk('noframe', 1, 'look', { count: ops.filter((o) => !o.later).length }, [fig('frameWidth', 0, 'mm')], fixOf('noframe', { raw: { ...ARCH_FRAME_START } }, ARCH_FRAME_START)));
  }
  for (const [i, o] of ops.entries()) if (o.later && !frameOn && !torus) findings.push(mk('laternoframe', 6, 'look', { n: i + 1 }, [], fixOf('noframe', { raw: { ...ARCH_FRAME_START } }, ARCH_FRAME_START), i + 1));
  const entries = ops.filter((o) => o.entry > 0);
  if (entries.length) findings.push(mk('entry', 1, 'ok', { count: entries.length }, [fig('standsOut', Math.max(...entries.map((o) => o.entry)), 'mm')]));
  findings.push(mk('flatwall', 1, 'ok', { fills: entries.filter((o) => o.fill && o.fill !== 'none').length }, []));
  // ---- 2. usable space
  const floors = usableFloors(result, v);
  for (const f of floors) {
    if (!f.measured) { if (f.n === 0) findings.push(mk('usablenone', 2, 'ok', {}, [])); continue; }
    const noStem = f.n === 0 && !(d.stem > 0), usable = 1 - f.lostShare;
    const figs = [fig('floor', f.area / 1e6, 'm2'), fig('headroom', f.headroomArea / 1e6, 'm2'), fig('furnitureArea', f.furnitureArea / 1e6, 'm2'), fig('lost', f.lostArea / 1e6, 'm2'), fig('lostShare', f.lostShare * 100, '%'), fig('lean', Number.isFinite(f.lean) ? f.lean : 0, 'mm'), fig('cabinet', f.cabinet / 1000, 'm'), fig('furnitureHeight', v.furnitureHeight, 'mm')];
    const low = usable < v.usableShare - 1e-9 || (Number.isFinite(f.lean) && f.lean > v.furnitureLean + 1e-9 && f.lostShare > 0.02);
    let fix = null;
    if (low && f.n === 0 && f.how === 'round') {
      const s = stemForShare(d, v.usableShare, v);
      if (s && s.stem !== null && s.stem > (d.stem || 0)) fix = fixOf('usable', { raw: { stem: s.stem } }, { stem: s.stem });
    }
    findings.push(mk('usable', 2, low ? 'look' : 'ok', { floor: f.n, noStem }, figs, fix, f.n));
  }
  // ---- 3. heat, air and moisture
  const th = thermal(result, v);
  findings.push(mk('bridges', 3, th.bridges.some((b) => b.id !== 'junction') ? 'look' : 'ok', { count: th.bridges.length }, th.bridges.map((b) => fig('bridge.' + b.id, b.length / 1000, 'm')).concat([fig('total', th.bridgeLength / 1000, 'm')])));
  findings.push(mk(d.foam > 0 ? 'insulated' : 'nofoam', 3, d.foam > 0 ? 'ok' : 'look', {}, [fig('insulated', th.insulated, 'm2'), fig('envelope', th.envelope, 'm2'), fig('share', th.share * 100, '%')]));
  findings.push(mk('coating', 3, 'ok', {}, [fig('area', th.coating, 'm2')]));
  findings.push(mk(th.u ? 'uvalue' : 'nouvalue', 3, 'ok', {}, th.u ? [fig('uCrown', th.u.crown, 'W/m2K'), fig('uBase', th.u.base, 'W/m2K')] : []));
  findings.push(mk('condensation', 3, 'ok', {}, []));
  // ---- 4 and 6: services, penetrations and future openings
  findings.push(...serviceFindings(result, raw, { laterN }));
  if (!laterN) findings.push(mk('nolater', 6, 'ok', {}, []));
  else findings.push(mk('later', 6, 'ok', { count: laterN }, [fig('frame', ((result.later && result.later.frameVolume) || 0) / 1e9, 'm3')]));
  // ---- 8. ramps, steps and raised areas (0.12.1 DOME.35)
  findings.push(...rampFindings(result, raw, v));
  // ---- 5. cost: what is non-standard work, said in words and counts (no money)
  const svcIn = cleanServiceInput(raw), ns = [];
  const curved = ops.filter((o) => o.head && o.head !== 'flat').length;
  if (curved && frameOn) ns.push(fig('curvedFrames', curved, ''));
  if (entries.length) ns.push(fig('entries', entries.length, ''));
  const hoods = ops.filter((o) => o.hood > 0).length; if (hoods) ns.push(fig('hoods', hoods, ''));
  const pen = svcIn.list.length + svcIn.zones.length; if (pen) ns.push(fig('penetrations', pen, ''));
  const built = floors[0] && floors[0].measured && floors[0].lostShare > 0.02; if (built) ns.push(fig('builtins', 1, ''));
  if (d.plan === 'oval' || d.plan === 'long' || (d.joined || []).length || torus) ns.push(fig('formwork', 1, ''));
  findings.push(mk('cost', 5, 'ok', { count: ns.length }, ns));
  // ---- 7. the building record
  findings.push(mk('record', 7, 'ok', { openings: ops.length, services: svcIn.list.length }, []));
  return { findings, input: inp, usable: floors, thermal: th, nonStandard: ns, counts: { look: findings.filter((f) => f.level === 'look').length, act: findings.filter((f) => f.level === 'act').length, ok: findings.filter((f) => f.level === 'ok').length, arched: archedN, flat: flatN, later: laterN } };
}

/** One text line for each finding that needs a look (for the report; lane regs2's review file can call this). t = the host's translator. */
export function pitfallLines(result, t) {
  const p = result.pitfalls || pitfalls(result, result.dome || {});
  return p.findings.filter((f) => f.level !== 'ok').map((f) => [f.level, t(f.title, f.vars), f.figures.filter((x) => x.unit !== '' || x.value !== 0).map((x) => x.id + ' ' + (Number.isFinite(x.value) ? Number(x.value.toPrecision(5)) : '') + ' ' + x.unit).join('; ')]);
}

/** The plan marks of the checks: the furniture line of the dome's own floor (a dashed line on its own layer, DOME-FURNITURE) and the places kept for later (DOME-LATER). words: { furniture, later }. */
export function pitPlanEnts(result, words = {}) {
  const p = result.pitfalls, out = [];
  if (!p) return out;
  const g = p.usable && p.usable[0];
  if (g && g.measured && g.line && g.lostArea > 1000) {
    if (g.line.type === 'circle' && g.line.r > 1) out.push({ type: 'circle', layer: 'DOME-FURNITURE', c: [0, 0], r: g.line.r });
    else if (g.line.type === 'poly') out.push({ type: 'poly', layer: 'DOME-FURNITURE', pts: g.line.pts, closed: true });
    if (out.length) { const r = g.line.type === 'circle' ? g.line.r : 0; out.push({ type: 'text', layer: 'DOME-FURNITURE', at: [0, -(r || 0) + 160], h: 110, s: words.furniture || msg('dome.w.furniture'), ha: 'center' }); }
  }
  out.push(...laterPlanEnts(result, words));
  return out;
}
