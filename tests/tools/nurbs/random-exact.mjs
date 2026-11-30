#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * random-exact.mjs — cc-nurbs 0.12 KRN.1 phase 3 (robustness pass): random primitive pairs through the EXACT Boolean, the mesh
 * Boolean, and a volume estimate that uses neither.
 *
 *   node tools/nurbs/random-exact.mjs [--pairs N (2000)] [--seed S (1)] [--from I] [--to J (exclusive)] [--only I]
 *        [--smoke] [--json] [--n G (20)] [--reps K (16)] [--no-mesh] [--no-identities] [--verbose]
 *
 * Each pair has an index; pair i of seed S is the same pair in every run (its own generator is seeded from S and i), so a flagged
 * pair is replayed with `--seed S --only i` (add `--n 60` for 27 times the sample points). --smoke: 60 pairs, a coarser estimate
 * (well under a minute; exit code 1 when a pair is flagged or anything threw outside the library's own codes).
 *
 * A pair: two random primitives of ANY kind (box, cylinder, cone with an apex or a frustum, sphere, torus) and a random operation
 * (union, subtract, intersect). 55 % of the pairs sit on a 5 mm grid with axes along x, y or z (faces and edges coincide often),
 * 15 % have one such solid and one generic one, 30 % are generic (random places, sizes and axes).
 *
 * For each pair, three numbers:
 *   1. EXACT: solid.boolean with no mesh engine handed in (as tools/nurbs/test-exact.mjs does). Outcome `exact` (report.method), `empty`
 *      (nurbs.err.bool_empty), `refused:<why>` (nurbs.err.bool_engine carrying the refusal code), `err:<code>` (another nurbs.err code),
 *      or `threw` (anything that is not one of the library's codes).
 *   2. MESH: the same call with the manifold-3d engine and { method: 'mesh' }.
 *   3. ESTIMATE, written here and calling nothing of the library: the point-membership test of each primitive from its definition
 *      (below: inBox, inCylinder, inCone, inSphere, inTorus), combined by the operation, counted on K independent jittered grids of
 *      G × G × G points (one uniformly random point in each cell) over the axis-aligned box that must hold the result (A's box for a
 *      subtraction, both boxes' common part for an intersection, the box round both for a union). Each grid gives one unbiased
 *      volume; the estimate is their mean and its STANDARD ERROR is the standard deviation of the K values / √K (measured, not
 *      assumed: it is 0 only when every grid counted the same).
 *
 * Flags:
 *   exact vs estimate   |V_exact − V_est| > max(4 standard errors, FLOOR), FLOOR = 1e-9 × the sampled box's volume. A pair over
 *                       that line is estimated a SECOND time before it is flagged: other random points, 27 times as many (3 G a
 *                       side). It is flagged only when the second estimate is also more than 4 of ITS standard errors away;
 *                       the flag line prints both estimates.
 *   empty vs estimate   the exact path says empty and V_est > max(4 standard errors, FLOOR)
 *   exact vs mesh       |V_exact − V_mesh| > 2 × tol × (area A + area B) + FLOOR. Why this bound: the mesh path's inputs are the
 *                       solids' own faces tessellated to within tol (0.05 mm) of the exact surfaces, so each meshed input differs from
 *                       its solid only inside a shell of thickness tol about its boundary (volume ≤ area × tol to first order); a
 *                       Boolean of the two differs from the exact Boolean only inside the two shells; the factor 2 is the
 *                       library's own allowance (solid.DISPLAY_VOL). The areas are the primitives' closed forms, computed here.
 *   empty vs mesh       one path says empty and the other a volume above that bound
 *   identity            (unless --no-identities) when the exact path answered (exact or empty), the pair's OTHER two operations are
 *                       run on the exact path too, and whichever of these can be formed from exact / empty answers is checked:
 *                         V(A − B) + V(A ∩ B) = V(A)      V(A ∪ B) + V(A ∩ B) = V(A) + V(B)      V(A ∪ B) − V(A − B) = V(B)
 *                       with V(A), V(B) the primitives' closed forms computed here. Flagged beyond 1e-9 × (V(A) + V(B)) (the
 *                       exact gate's relative tolerance). This sees errors a million times smaller than the estimate can, but
 *                       only errors that do not cancel between the operations: it complements the estimate, it does not replace it.
 *   threw               (always flagged)
 * A flag is a question, not a verdict. 4 standard errors of a mean of 16 values is passed by chance about once in 900 pairs (Student's
 * t, 15 degrees of freedom): that is what the second look is for (both by chance: about once in a million).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../lib/nurbs/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const flag = (name) => argv.includes('--' + name);
const opt = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && i + 1 < argv.length ? Number(argv[i + 1]) : dflt; };
const SMOKE = flag('smoke'), JSON_OUT = flag('json'), VERBOSE = flag('verbose'), NO_MESH = flag('no-mesh'), IDENT = !flag('no-identities');
const SEED = opt('seed', 1) >>> 0, PAIRS = opt('pairs', SMOKE ? 60 : 2000), ONLY = opt('only', -1);
const FROM = ONLY >= 0 ? ONLY : opt('from', 0), TO = ONLY >= 0 ? ONLY + 1 : Math.min(PAIRS, opt('to', PAIRS));
const GRID = opt('n', SMOKE ? 12 : 20), REPS = opt('reps', 16);
const TOL = 0.05, PI = Math.PI, B = N.solid;

// ------------------------------------------------------------------------------------------------ the generator (mulberry32)
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The generator of pair i: seeded from (seed, i) by an integer mix, so any pair can be made alone. */
function rngOf(seed, i, stream = 0) {
  let h = (seed ^ 0x9E3779B9) >>> 0;
  for (const x of [i, stream]) { h = Math.imul(h ^ (x + 0x7F4A7C15), 0x85EBCA6B) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35) >>> 0; h ^= h >>> 16; }
  return mulberry32(h);
}

// ------------------------------------------------------------------------------------------------ vectors, written here
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addm = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const unit = (a) => { const l = Math.sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; };

// ------------------------------------------------------------------------------------------------ random primitives
const KINDS = ['box', 'cylinder', 'cone', 'sphere', 'torus'];
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
function primitive(r, grid) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));   // a … b
  const pos = () => (grid ? [int(-3, 3) * 5, int(-3, 3) * 5, int(-3, 3) * 5] : [r() * 30 - 15, r() * 30 - 15, r() * 30 - 15]);
  const len = (lo = 1, hi = 6) => (grid ? int(lo, hi) * 5 : lo * 4 + r() * (hi * 5 - lo * 4));
  const axis = () => { if (grid) return AXES[int(0, 5)]; for (;;) { const v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1], l = dot(v, v); if (l > 0.01 && l <= 1) return unit(v); } };
  const kind = KINDS[int(0, 4)];
  if (kind === 'box') return { kind, corner: pos(), size: [len(), len(), len()] };
  if (kind === 'sphere') return { kind, center: pos(), radius: len(1, 4) };
  if (kind === 'cylinder') return { kind, base: pos(), axis: axis(), radius: len(1, 4), height: len(1, 8) };
  if (kind === 'torus') { const minor = len(1, 2); return { kind, center: pos(), axis: axis(), minor, major: minor + len(1, 4) }; }
  const radius = len(1, 4), apex = r() < 0.5;
  let radius2 = 0;
  if (!apex) { radius2 = len(1, 4); if (Math.abs(radius2 - radius) < 1) radius2 = radius + (grid ? 5 : 3.7); }
  return { kind, base: pos(), axis: axis(), radius, radius2, height: len(1, 8) };
}
function pairOf(seed, i) {
  const r = rngOf(seed, i), mode = r(), gA = mode < 0.70, gB = mode < 0.55;   // 55 % both on the grid, 15 % one, 30 % none
  const a = primitive(r, gA), b = primitive(r, gB), op = ['union', 'subtract', 'intersect'][Math.floor(r() * 3)];
  return { i, a, b, op, mode: gA && gB ? 'grid' : gA ? 'mixed' : 'generic' };
}
const describe = (p) => p.kind + ' ' + JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'kind').map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => +x.toFixed(4)) : +v.toFixed(4)])));

// ------------------------------------------------------------------------------------------------ the estimate: definitions only
/** Is the point in the solid? Each from the solid's definition (closed sets; a point exactly on a boundary has probability 0). */
const inBox = (s, p) => p[0] >= s.corner[0] && p[0] <= s.corner[0] + s.size[0] && p[1] >= s.corner[1] && p[1] <= s.corner[1] + s.size[1] && p[2] >= s.corner[2] && p[2] <= s.corner[2] + s.size[2];
const inSphere = (s, p) => { const q = sub(p, s.center); return dot(q, q) <= s.radius * s.radius; };
/** A cylinder: height along the axis between 0 and h, distance from the axis at most r. */
const inCylinder = (s, p) => { const q = sub(p, s.base), h = dot(q, s.n); if (h < 0 || h > s.height) return false; return dot(q, q) - h * h <= s.radius * s.radius; };
/** A cone or frustum: as the cylinder, the radius going linearly from `radius` at the base to `radius2` at the top. */
const inCone = (s, p) => { const q = sub(p, s.base), h = dot(q, s.n); if (h < 0 || h > s.height) return false; const rr = s.radius + (s.radius2 - s.radius) * h / s.height; return dot(q, q) - h * h <= rr * rr; };
/** A torus: the points within `minor` of the circle of radius `major` about the axis. */
const inTorus = (s, p) => { const q = sub(p, s.center), h = dot(q, s.n), rho = Math.sqrt(Math.max(0, dot(q, q) - h * h)) - s.major; return rho * rho + h * h <= s.minor * s.minor; };
const INSIDE = { box: inBox, sphere: inSphere, cylinder: inCylinder, cone: inCone, torus: inTorus };
/** The solid with its unit axis, its axis-aligned box [lo, hi], its closed-form volume and area. */
function model(s) {
  const m = { ...s };
  if (s.axis) m.n = unit(s.axis);
  const disc = (c, rad, k) => rad * Math.sqrt(Math.max(0, 1 - m.n[k] * m.n[k]));   // a disc square to n reaches this far along axis k
  if (s.kind === 'box') { m.lo = s.corner.slice(); m.hi = s.corner.map((x, k) => x + s.size[k]); m.vol = s.size[0] * s.size[1] * s.size[2]; m.area = 2 * (s.size[0] * s.size[1] + s.size[1] * s.size[2] + s.size[0] * s.size[2]); }
  else if (s.kind === 'sphere') { m.lo = s.center.map((x) => x - s.radius); m.hi = s.center.map((x) => x + s.radius); m.vol = 4 / 3 * PI * s.radius ** 3; m.area = 4 * PI * s.radius ** 2; }
  else if (s.kind === 'torus') {
    const e = [0, 1, 2].map((k) => disc(s.center, s.major, k) + s.minor);
    m.lo = s.center.map((x, k) => x - e[k]); m.hi = s.center.map((x, k) => x + e[k]); m.vol = 2 * PI * PI * s.major * s.minor ** 2; m.area = 4 * PI * PI * s.major * s.minor;
  } else {
    const r1 = s.radius, r2 = s.kind === 'cone' ? s.radius2 : s.radius, top = addm(s.base, m.n, s.height);
    m.lo = [0, 1, 2].map((k) => Math.min(s.base[k] - disc(s.base, r1, k), top[k] - disc(top, r2, k)));
    m.hi = [0, 1, 2].map((k) => Math.max(s.base[k] + disc(s.base, r1, k), top[k] + disc(top, r2, k)));
    m.vol = PI * s.height * (r1 * r1 + r1 * r2 + r2 * r2) / 3;
    m.area = PI * (r1 + r2) * Math.hypot(s.height, r1 - r2) + PI * r1 * r1 + PI * r2 * r2;
  }
  return m;
}
/** The volume of A op B by K jittered grids of G³ points: { est, se, boxVol, points }. */
function estimate(A, Bm, op, rng, G, K) {
  let lo, hi;
  if (op === 'subtract') { lo = A.lo; hi = A.hi; } else if (op === 'union') { lo = A.lo.map((x, k) => Math.min(x, Bm.lo[k])); hi = A.hi.map((x, k) => Math.max(x, Bm.hi[k])); } else { lo = A.lo.map((x, k) => Math.max(x, Bm.lo[k])); hi = A.hi.map((x, k) => Math.min(x, Bm.hi[k])); }
  const d = [0, 1, 2].map((k) => hi[k] - lo[k]);
  if (!(d[0] > 0 && d[1] > 0 && d[2] > 0)) return { est: 0, se: 0, boxVol: 0, points: 0 };
  const boxVol = d[0] * d[1] * d[2], fa = INSIDE[A.kind], fb = INSIDE[Bm.kind], vals = [], p = [0, 0, 0], cell = d.map((x) => x / G);
  for (let k = 0; k < K; k++) {
    let hits = 0;
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) for (let l = 0; l < G; l++) {
      p[0] = lo[0] + (i + rng()) * cell[0]; p[1] = lo[1] + (j + rng()) * cell[1]; p[2] = lo[2] + (l + rng()) * cell[2];
      const a = fa(A, p);
      if (op === 'union' ? a || fb(Bm, p) : op === 'intersect' ? a && fb(Bm, p) : a && !fb(Bm, p)) hits++;
    }
    vals.push(boxVol * hits / (G * G * G));
  }
  const mean = vals.reduce((x, y) => x + y, 0) / K, sd = Math.sqrt(vals.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, K - 1));
  return { est: mean, se: sd / Math.sqrt(K), boxVol, points: K * G * G * G };
}

// ------------------------------------------------------------------------------------------------ the two paths of the library
let M = null;
if (!NO_MESH) { const mod = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await (mod.default || mod)(); M.setup(); }
function build(doc, s) {
  if (s.kind === 'box') return B.box(doc, { corner: s.corner, size: s.size });
  if (s.kind === 'sphere') return B.sphere(doc, { center: s.center, radius: s.radius });
  if (s.kind === 'cylinder') return B.cylinder(doc, { base: s.base, axis: s.axis, radius: s.radius, height: s.height });
  if (s.kind === 'torus') return B.torus(doc, { center: s.center, axis: s.axis, major: s.major, minor: s.minor });
  return B.cone(doc, { base: s.base, axis: s.axis, radius: s.radius, radius2: s.radius2, height: s.height });
}
/** One path: { outcome, volume?, why?, error?, ms }. engine null = the exact path only. */
function run(pair, engine) {
  const t0 = performance.now(), out = {};
  try {
    const a = build(N.doc.newDoc(), pair.a), b = build(a.doc, pair.b);
    const r = B.boolean(engine, b.doc, a.id, b.id, pair.op, engine ? { method: 'mesh' } : {});
    out.outcome = r.report.method === 'exact' ? 'exact' : 'mesh'; out.volume = r.report.volume;
    if (r.report.method === 'exact') { out.genus = r.report.genus; out.shells = r.report.shells; out.faces = r.report.faces; }
  } catch (e) {
    const code = e && typeof e.code === 'string' ? e.code : null;
    if (code === 'nurbs.err.bool_empty') { out.outcome = 'empty'; out.volume = 0; }
    else if (code === 'nurbs.err.bool_engine' && !engine) { out.outcome = 'refused'; out.why = (e.vars && e.vars.why) || '?'; }
    else if (code && code.startsWith('nurbs.err.')) { out.outcome = 'err'; out.why = code.slice(10) + (e.vars && e.vars.why ? ':' + e.vars.why : ''); }
    else { out.outcome = 'threw'; out.error = String(e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e); }
  }
  out.ms = performance.now() - t0;
  return out;
}

// ------------------------------------------------------------------------------------------------ the run
const T0 = performance.now(), counts = {}, byKinds = {}, flagged = [], rows = [];
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
let tExact = 0, tMesh = 0, tEst = 0, meshCounts = {}, compared = 0, worstRel = 0, second = 0, tIdent = 0, identPairs = 0, identWorst = 0;
for (let i = FROM; i < TO; i++) {
  const pair = pairOf(SEED, i), A = model(pair.a), Bm = model(pair.b);
  const ex = run(pair, null); tExact += ex.ms;
  const me = NO_MESH ? null : run(pair, M); if (me) tMesh += me.ms;
  const t1 = performance.now();
  let es = estimate(A, Bm, pair.op, rngOf(SEED, i, 1), GRID, REPS), first = null;
  const floor = 1e-9 * es.boxVol + 1e-12, meshLim = 2 * TOL * (A.area + Bm.area) + floor;
  // the second look: a result more than 4 standard errors from the estimate is estimated again, from other random points and
  // 27 times as many of them (3 G per side); only a difference that is still there is flagged, and both estimates are printed
  if ((ex.outcome === 'exact' || ex.outcome === 'empty') && Math.abs(ex.volume - es.est) > Math.max(4 * es.se, floor)) { first = es; es = estimate(A, Bm, pair.op, rngOf(SEED, i, 2), GRID * 3, REPS); second++; }
  tEst += performance.now() - t1;
  const lim = Math.max(4 * es.se, floor);
  const key = ex.outcome === 'refused' ? 'refused:' + ex.why : ex.outcome === 'err' ? 'err:' + ex.why : ex.outcome;
  bump(counts, key);
  const kk = [pair.a.kind, pair.b.kind].sort().join('+');
  byKinds[kk] = byKinds[kk] || {}; bump(byKinds[kk], ex.outcome === 'refused' ? 'refused' : ex.outcome);
  if (me) bump(meshCounts, me.outcome === 'err' ? 'err:' + me.why : me.outcome);
  const why = [];
  // the identities between the three operations (exact path only)
  let ident = null;
  if (IDENT && (ex.outcome === 'exact' || ex.outcome === 'empty')) {
    const t2 = performance.now(), v = { [pair.op]: ex.volume }, oc = { [pair.op]: ex.outcome };
    for (const op of ['union', 'subtract', 'intersect']) if (op !== pair.op) { const r = run({ ...pair, op }, null); oc[op] = r.outcome === 'refused' ? 'refused:' + r.why : r.outcome; if (r.outcome === 'exact' || r.outcome === 'empty') v[op] = r.volume; if (r.outcome === 'threw') why.push('exact path threw on ' + op + ': ' + r.error); }
    const has = (k) => typeof v[k] === 'number', checks = [];
    if (has('subtract') && has('intersect')) checks.push(['(A−B)+(A∩B)−A', v.subtract + v.intersect - A.vol]);
    if (has('union') && has('intersect')) checks.push(['(A∪B)+(A∩B)−A−B', v.union + v.intersect - A.vol - Bm.vol]);
    if (has('union') && has('subtract')) checks.push(['(A∪B)−(A−B)−B', v.union - v.subtract - Bm.vol]);
    ident = { ops: oc, worst: checks.reduce((m, c) => Math.max(m, Math.abs(c[1])), 0) / (A.vol + Bm.vol), checks: checks.length };
    tIdent += performance.now() - t2; identPairs += checks.length ? 1 : 0; identWorst = Math.max(identWorst, ident.worst);
    for (const c of checks) if (Math.abs(c[1]) > 1e-9 * (A.vol + Bm.vol)) why.push('identity ' + c[0] + ' = ' + c[1].toExponential(3) + ' mm³ (' + (c[1] / (A.vol + Bm.vol)).toExponential(2) + ' of V(A) + V(B))');
  }
  if (ex.outcome === 'threw') why.push('exact path threw: ' + ex.error);
  if (me && me.outcome === 'threw') why.push('mesh path threw: ' + me.error);
  if (ex.outcome === 'exact' || ex.outcome === 'empty') {
    if (Math.abs(ex.volume - es.est) > lim) why.push((ex.outcome === 'empty' ? 'empty' : 'exact') + ' vs estimate: ' + (Math.abs(ex.volume - es.est) / (es.se || Infinity)).toFixed(1) + ' standard errors');
    if (me && (me.outcome === 'mesh' || me.outcome === 'empty')) {
      compared++;
      if (ex.volume > 0) worstRel = Math.max(worstRel, Math.abs(ex.volume - me.volume) / ex.volume);
      if (Math.abs(ex.volume - me.volume) > meshLim) why.push('exact vs mesh: differ by ' + Math.abs(ex.volume - me.volume).toPrecision(4) + ' mm³, bound ' + meshLim.toPrecision(4));
    }
  }
  const row = { i, mode: pair.mode, op: pair.op, a: pair.a, b: pair.b, exact: ex.outcome, why: ex.why || null, vExact: ex.volume ?? null, mesh: me ? me.outcome : null, meshWhy: me ? me.why || null : null, vMesh: me ? me.volume ?? null : null,
    est: es.est, se: es.se, est1: first ? first.est : null, se1: first ? first.se : null, ident, boxVol: es.boxVol, meshBound: meshLim, genus: ex.genus ?? null, shells: ex.shells ?? null, msExact: Math.round(ex.ms), flags: why };
  rows.push(row);
  if (why.length) flagged.push(row);
  if (VERBOSE || ONLY >= 0) console.log('#' + i + ' [' + pair.mode + '] ' + describe(pair.a) + '  ' + pair.op + '  ' + describe(pair.b) + '\n   exact: ' + key + (ex.volume != null ? ' ' + ex.volume : '') + (ex.error ? ' ' + ex.error : '') + (ex.genus != null ? '  (genus ' + ex.genus + ', shells ' + ex.shells + ', faces ' + ex.faces + ')' : '') +
    '\n   mesh:  ' + (me ? me.outcome + (me.why ? ':' + me.why : '') + (me.volume != null ? ' ' + me.volume : '') + (me.error ? ' ' + me.error : '') : '—') + '\n   est:   ' + es.est + ' ± ' + es.se + ' (' + es.points + ' points, box ' + es.boxVol.toFixed(1) + ' mm³)' + (first ? '   [second look; the first was ' + first.est + ' ± ' + first.se + ']' : '') +
    (ident ? '\n   identities: ' + Object.entries(ident.ops).map(([k, x]) => k + ' ' + x).join(', ') + '; ' + ident.checks + ' checked, largest miss ' + ident.worst.toExponential(2) + ' of V(A) + V(B)' : ''));
}
const wall = (performance.now() - T0) / 1000;
// --only: where a refusal came from (the exact Boolean called on the two topologies directly: the refusal's own details and place)
if (ONLY >= 0 && rows[0] && rows[0].exact === 'refused') {
  const pair = pairOf(SEED, ONLY), a = build(N.doc.newDoc(), pair.a), b = build(a.doc, pair.b);
  try { N.exact.boolean(B.solid(b.doc, a.id).brep, B.solid(b.doc, b.id).brep, pair.op); console.log('   the exact Boolean itself did not refuse: the refusal is from laying out or checking the result (' + rows[0].why + ')'); }
  catch (e) { console.log('   refused in the exact Boolean: ' + (e.why || e.code || e) + ' ' + JSON.stringify(e.vars || {}) + '\n   ' + String(e.stack || '').split('\n').slice(1, 7).map((l) => l.trim()).join('\n   ')); }
}

if (JSON_OUT) console.log(JSON.stringify({ seed: SEED, from: FROM, to: TO, grid: GRID, reps: REPS, wall, tExact: tExact / 1000, tMesh: tMesh / 1000, tEst: tEst / 1000, tIdent: tIdent / 1000, identPairs, identWorst, secondLooks: second, counts, meshCounts, byKinds, compared, worstRel, flagged, rows: flag('rows') ? rows : undefined }));
else {
  const n = TO - FROM, refused = Object.entries(counts).filter(([k]) => k.startsWith('refused:')).sort((a, b) => b[1] - a[1]);
  console.log('random-exact: seed ' + SEED + ', pairs ' + FROM + ' … ' + (TO - 1) + ' (' + n + '), estimate ' + REPS + ' × ' + GRID + '³ points');
  console.log('  exact    ' + (counts.exact || 0) + '\n  empty    ' + (counts.empty || 0) + '\n  refused  ' + refused.reduce((x, [, c]) => x + c, 0) + (refused.length ? '   (' + refused.map(([k, c]) => k.slice(8) + ' ' + c).join(', ') + ')' : ''));
  for (const [k, c] of Object.entries(counts)) if (k.startsWith('err:')) console.log('  ' + k + '  ' + c);
  console.log('  threw    ' + (counts.threw || 0) + '\n  flagged  ' + flagged.length + '   (estimated a second time, 27 × the points: ' + second + ')');
  if (!NO_MESH) console.log('  mesh path: ' + Object.entries(meshCounts).map(([k, c]) => k + ' ' + c).join(', ') + '; compared with an exact or empty result: ' + compared + ', largest relative difference ' + worstRel.toExponential(2));
  if (IDENT) console.log('  identities between the three operations: checked on ' + identPairs + ' pairs, largest miss ' + identWorst.toExponential(2) + ' of V(A) + V(B) (flagged beyond 1e-9)');
  console.log('  by kinds (exact / empty / refused / other):');
  for (const k of Object.keys(byKinds).sort()) { const c = byKinds[k]; console.log('    ' + k.padEnd(20) + (c.exact || 0) + ' / ' + (c.empty || 0) + ' / ' + (c.refused || 0) + ' / ' + ((c.err || 0) + (c.threw || 0))); }
  console.log('  time: ' + wall.toFixed(1) + ' s (exact ' + (tExact / 1000).toFixed(1) + ', mesh ' + (tMesh / 1000).toFixed(1) + ', estimate ' + (tEst / 1000).toFixed(1) + ', identities ' + (tIdent / 1000).toFixed(1) + ')');
  for (const f of flagged) console.log('  FLAG #' + f.i + ' (replay: --seed ' + SEED + ' --only ' + f.i + ') [' + f.mode + '] ' + describe(f.a) + '  ' + f.op + '  ' + describe(f.b) + '\n       exact ' + f.exact + ' ' + f.vExact + ' · mesh ' + f.mesh + ' ' + f.vMesh + ' · estimate ' + f.est + ' ± ' + f.se + (f.est1 != null ? ' (first ' + f.est1 + ' ± ' + f.se1 + ')' : '') + '\n       ' + f.flags.join('; '));
}
process.exit(SMOKE && (flagged.length || counts.threw) ? 1 : 0);
