/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hose.js — the shape, length and record of a flexible hose between two fittings (FX.766 phase 1). DOM-free, mm, 64-bit numbers.
 *
 * HONEST ABOUT WHAT THIS IS. The centre line is a DRAWN SHAPE of the chosen length: a straight stretch at each end, and between them a cubic
 * Hermite curve whose tangent length is solved so the curve has the length asked for. When no tangent length gives that much length, the
 * rest is a downward droop along -Z. It is NOT a computed deflection under gravity and not a hose maker's routing rule. Springback,
 * length change under pressure and the hose classes (SAE J517, ISO 18752) are NOT computed: the movement allowance is a number the person can edit
 * (default 2 %, an example), "not checked against the standard".
 *
 * Frames. A port is { p: [x,y,z], n: [x,y,z] } (the port face point and its outward unit normal, pointing away from the component).
 * A hose end frame is { p, d }: where the HOSE starts (the fitting's hose end) and the unit direction the hose leaves in.
 *   fittingFrame({ port, fitting, rot, toward }) → { p, d, kind, cutoff, drop, leg }
 *     straight: p = port.p + n * cutoff, d = n.
 *     angled (45, 90, banjo): the fitting turns toward the unit direction t (perpendicular to n; rot degrees about n from the stable reference
 *     direction, or rot 'toward' = toward the point `toward`), u = cos(angle) n + sin(angle) t, p = port.p + n * drop + u * cutoff, d = u.
 *   hoseShape({ a, b, od, mbr, straight, length | 'auto', cutoffA, cutoffB, step, allowance, tag })
 *     length = OVERALL length (mm, fitting to fitting) = cut length + cutoffA + cutoffB. 'auto' = the shortest length whose smallest bend radius is at
 *     least mbr, rounded up to `step` (default 5), plus `allowance` (default 0.02) before rounding.
 *   → { ok, points, length (centre line of the hose = cut, analytic), polyLength (of the drawn points), overall, cut, minRadius (mm, Infinity when straight),
 *       minRadiusAnalytic, mode, lengthMin (shortest reachable overall), k, droop, straight, problems }
 */
import { add, sub, mul, dot, cross, unit, dist, len, perp, rotate, signedAngle, circumradius, pathLength, DEG } from './geom.js';
import { problem, r1 } from './words.js';
import { hoseSize, fittingById, defaultTables } from './tables.js';

// 16-point Gauss-Legendre on [-1, 1]
const GX = [0.0950125098376374, 0.2816035507792589, 0.4580167776572274, 0.6178762444026438, 0.7554044083550030, 0.8656312023878318, 0.9445750230732326, 0.9894009349916499];
const GW = [0.1894506104550685, 0.1826034150449236, 0.1691565193950025, 0.1495959888165767, 0.1246289712555339, 0.0951585116824928, 0.0622535239386479, 0.0271524594117541];

/** Hermite + droop curve. A1, B1 end points, ta unit direction leaving A1, tb unit direction ARRIVING at B1, k tangent length, droop depth (mm, along -Z). */
function curveOf(A1, B1, ta, tb, k, droop) {
  const P = (u) => {
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return [A1[0] * h00 + ta[0] * k * h10 + B1[0] * h01 + tb[0] * k * h11, A1[1] * h00 + ta[1] * k * h10 + B1[1] * h01 + tb[1] * k * h11,
      A1[2] * h00 + ta[2] * k * h10 + B1[2] * h01 + tb[2] * k * h11 - droop * 4 * u * (1 - u)];
  };
  const dP = (u) => {
    const u2 = u * u, d00 = 6 * u2 - 6 * u, d10 = 3 * u2 - 4 * u + 1, d01 = -6 * u2 + 6 * u, d11 = 3 * u2 - 2 * u;
    return [A1[0] * d00 + ta[0] * k * d10 + B1[0] * d01 + tb[0] * k * d11, A1[1] * d00 + ta[1] * k * d10 + B1[1] * d01 + tb[1] * k * d11,
      A1[2] * d00 + ta[2] * k * d10 + B1[2] * d01 + tb[2] * k * d11 - droop * 4 * (1 - 2 * u)];
  };
  const ddP = (u) => {
    const d00 = 12 * u - 6, d10 = 6 * u - 4, d01 = -12 * u + 6, d11 = 6 * u - 2;
    return [A1[0] * d00 + ta[0] * k * d10 + B1[0] * d01 + tb[0] * k * d11, A1[1] * d00 + ta[1] * k * d10 + B1[1] * d01 + tb[1] * k * d11,
      A1[2] * d00 + ta[2] * k * d10 + B1[2] * d01 + tb[2] * k * d11 + droop * 8];
  };
  return { P, dP, ddP };
}

/** Arc length of the curve (Gauss-Legendre, 12 panels: exact to far below 1e-9 mm for these smooth cubics). */
function curveLength(c) {
  const PAN = 12; let s = 0;
  for (let p = 0; p < PAN; p++) {
    const a = p / PAN, b = (p + 1) / PAN, m = (a + b) / 2, h = (b - a) / 2;
    for (let i = 0; i < 8; i++) { s += GW[i] * h * (len(c.dP(m + h * GX[i])) + len(c.dP(m - h * GX[i]))); }
  }
  return s;
}

/** Sampled points of the curve: at least 64 intervals, bisected where the direction turns more than 0.1 rad between neighbours. */
function sampleCurve(c, minN = 64) {
  const us = []; for (let i = 0; i <= minN; i++) us.push(i / minN);
  for (let pass = 0; pass < 5; pass++) {
    const pts = us.map((u) => c.P(u)), ins = [];
    for (let i = 1; i + 1 < us.length; i++) {
      const a = unit(sub(pts[i], pts[i - 1])), b = unit(sub(pts[i + 1], pts[i]));
      if (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) > 0.1) { ins.push(i - 1, i); }
    }
    if (!ins.length) break;
    const set = new Set(ins), out = [];
    for (let i = 0; i < us.length; i++) { out.push(us[i]); if (set.has(i) && i + 1 < us.length) out.push((us[i] + us[i + 1]) / 2); }
    us.length = 0; us.push(...out);
  }
  return us;
}

/** Smallest radius of curvature of the curve, analytic (kappa = |P' x P''| / |P'|^3), at n parameter samples. */
export function curveMinRadius(c, n = 1500) {
  let kmax = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n, d = c.dP(u), dd = c.ddP(u), l = len(d);
    if (l < 1e-9) continue;
    kmax = Math.max(kmax, len(cross(d, dd)) / (l * l * l));
  }
  return kmax > 1e-15 ? 1 / kmax : Infinity;
}

function polyMinRadius(pts) {
  let m = Infinity;
  for (let i = 1; i + 1 < pts.length; i++) {
    if (dist(pts[i - 1], pts[i]) < 1e-9 || dist(pts[i], pts[i + 1]) < 1e-9) continue;
    m = Math.min(m, circumradius(pts[i - 1], pts[i], pts[i + 1]));
  }
  return m;
}

/** The curve problem of two frames: shortest curve length, the tangent length that gives it, caps. Cached per frame pair by the caller. */
function prepare(A1, B1, ta, tb, mbr) {
  const chord = dist(A1, B1);
  const kcap = 2 * chord + 6 * Math.max(mbr, 1);
  const Lk = (k) => curveLength(curveOf(A1, B1, ta, tb, k, 0));
  let bestK = 0, bestL = Infinity;
  const N = 160;
  for (let i = 0; i <= N; i++) { const k = (kcap * i) / N; const L = Lk(k); if (L < bestL - 1e-12) { bestL = L; bestK = k; } }
  // refine by golden section around the best sample, then take the LARGEST k that is still within 1e-9 of the minimum (the flat case: a straight hose)
  let lo = Math.max(0, bestK - kcap / N), hi = Math.min(kcap, bestK + kcap / N);
  for (let i = 0; i < 60; i++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if (Lk(m1) < Lk(m2)) hi = m2; else lo = m1; }
  let k0 = (lo + hi) / 2; const Lmin = Math.min(Lk(k0), bestL);
  for (let k = k0, step = kcap / N; step > 1e-9; step /= 2) { while (k + step <= kcap && Lk(k + step) <= Lmin + 1e-9) k += step; k0 = k; }
  return { chord, kcap, k0, Lmin, Lk };
}

function solveCurve(A1, B1, ta, tb, prep, Lc) {
  // Lc: the curve length wanted (>= prep.Lmin). Returns { k, droop }
  if (Lc <= prep.Lmin + 1e-9) return { k: prep.k0, droop: 0 };
  let lo = prep.k0, hi = prep.kcap;
  if (prep.Lk(hi) < Lc) {
    // not reachable by the tangent length: add the rest as droop along -Z
    const L = (d) => curveLength(curveOf(A1, B1, ta, tb, hi, d));
    let dlo = 0, dhi = Math.max(1, Lc);
    while (L(dhi) < Lc && dhi < 1e9) dhi *= 2;
    for (let i = 0; i < 100; i++) { const m = (dlo + dhi) / 2; if (L(m) < Lc) dlo = m; else dhi = m; }
    return { k: hi, droop: (dlo + dhi) / 2 };
  }
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (prep.Lk(m) < Lc) lo = m; else hi = m; }
  return { k: (lo + hi) / 2, droop: 0 };
}

function pathOf(A, B, A1, B1, c, hasA, hasB) {
  const us = sampleCurve(c), pts = [];
  if (hasA) pts.push(A);
  us.forEach((u, i) => { pts.push(i === 0 ? A1 : i === us.length - 1 ? B1 : c.P(u)); });
  if (hasB) pts.push(B);
  return pts;
}

export function hoseShape(inp) {
  const { a, b, od = 20, mbr = 100, length = 'auto', cutoffA = 0, cutoffB = 0, step = 5, allowance = 0.02, tag = '' } = inp;
  const s = inp.straight === undefined || inp.straight === null ? 1.5 * od : inp.straight;
  const problems = [], about = [{ kind: 'hose', id: tag }];
  const da = unit(a.d), db = unit(b.d);
  const A = a.p, B = b.p, A1 = add(A, mul(da, s)), B1 = add(B, mul(db, s));
  if (dist(A1, B1) < 1e-6) { problems.push(problem('hose.endsTouch', 'error', { tag }, about)); return { ok: false, points: [A, B], length: 0, polyLength: 0, overall: 0, cut: 0, minRadius: Infinity, minRadiusAnalytic: Infinity, mode: length === 'auto' ? 'auto' : 'length', lengthMin: 0, k: 0, droop: 0, straight: s, problems }; }
  const ta = da, tb = mul(db, -1);
  const prep = prepare(A1, B1, ta, tb, mbr);
  const hasA = s > 1e-9, hasB = s > 1e-9, cuts = cutoffA + cutoffB;
  const lengthMin = prep.Lmin + 2 * s + cuts;

  const build = (Lc) => {
    const { k, droop } = solveCurve(A1, B1, ta, tb, prep, Lc);
    const c = curveOf(A1, B1, ta, tb, k, droop);
    const points = pathOf(A, B, A1, B1, c, hasA, hasB);
    const ra = curveMinRadius(c), rs = polyMinRadius(points);
    return { c, k, droop, points, minRadius: Math.min(ra, rs), minRadiusAnalytic: ra, minRadiusSampled: rs };
  };
  const result = (mode, Lc, built, extra = {}) => ({
    ok: true, points: built.points, length: Lc + 2 * s, cut: Lc + 2 * s, overall: Lc + 2 * s + cuts, polyLength: pathLength(built.points),
    minRadius: built.minRadius, minRadiusAnalytic: built.minRadiusAnalytic, mode, lengthMin, k: built.k, droop: built.droop, straight: s, problems, ...extra,
  });

  if (length === 'auto') {
    const span = 6 * prep.chord + 60 * Math.max(mbr, 1), NSC = 240;
    const feasible = (Lc) => build(Lc).minRadius >= mbr - 1e-9;
    let prev = prep.Lmin, found = feasible(prev) ? prev : null, bestTry = { L: prep.Lmin, r: -1 };
    for (let i = 1; i <= NSC && found === null; i++) {
      const L = prep.Lmin + (span * i) / NSC;
      const rr = build(L).minRadius; if (rr > bestTry.r) bestTry = { L, r: rr };
      if (rr >= mbr - 1e-9) { let lo = prev, hi = L; for (let j = 0; j < 60; j++) { const m = (lo + hi) / 2; if (feasible(m)) hi = m; else lo = m; } found = hi; } else prev = L;
    }
    if (found === null) {
      const built = build(bestTry.L);    // the best the shape can do: the largest smallest-radius seen
      problems.push(problem('hose.bendRadius', 'error', { tag, used: r1(built.minRadius), mbr }, about));
      return { ...result('auto', bestTry.L, built), ok: false };
    }
    // overall length: shortest feasible + allowance, rounded up to the step; then make sure the rounded length is still feasible
    let overall = Math.ceil(((found + 2 * s + cuts) * (1 + allowance)) / step - 1e-9) * step;
    for (let i = 0; i < 400; i++) { const Lc = overall - cuts - 2 * s; if (Lc >= prep.Lmin && feasible(Lc)) break; overall += step; }
    const Lc = overall - cuts - 2 * s, built = build(Lc);
    return result('auto', Lc, built, { lengthShortest: found + 2 * s + cuts });
  }

  const Lc = length - cuts - 2 * s;
  if (Lc < prep.Lmin - 1e-6) {
    problems.push(problem('hose.tooShort', 'error', { tag, need: r1(lengthMin), have: r1(length) }, about));
    const built = build(prep.Lmin);
    return { ...result('length', prep.Lmin, built), ok: false };
  }
  const built = build(Math.max(Lc, prep.Lmin));
  const out = result('length', Math.max(Lc, prep.Lmin), built);
  if (built.minRadius < mbr - 1e-9) { problems.push(problem('hose.bendRadius', 'error', { tag, used: r1(built.minRadius), mbr }, about)); out.ok = false; }
  return out;
}

/** The frame of a fitting on a port. See the header for the geometry. */
export function fittingFrame({ port, fitting, rot = 0, toward = null }) {
  const n = unit(port.n), f = fitting;
  if (!f || f.kind === 'straight' || !f.angle) return { p: add(port.p, mul(n, f ? f.cutoff : 0)), d: n, kind: f ? f.kind : 'straight', cutoff: f ? f.cutoff : 0, drop: 0, leg: n, rot: 0 };
  let t;
  if (rot === 'toward' && toward) { const w = sub(toward, port.p); t = unit(sub(w, mul(n, dot(w, n)))); if (len(t) === 0) t = perp(n); }
  else { const t0 = perp(n); t = rotate(t0, n, (Number(rot) || 0) * DEG); }
  const ang = f.angle * DEG, u = unit(add(mul(n, Math.cos(ang)), mul(t, Math.sin(ang))));
  return { p: add(add(port.p, mul(n, f.drop)), mul(u, f.cutoff)), d: u, kind: f.kind, cutoff: f.cutoff, drop: f.drop, leg: t, rot: rot === 'toward' ? 'toward' : Number(rot) || 0 };
}

/**
 * Offset angle (degrees): the angle between the bend planes of the two end fittings seen along the line joining the hose ends, clockwise
 * from end A (right hand about the direction A to B, negated). 0 when either fitting is straight. Range (-180, 180].
 */
export function offsetAngle(a, b, fa, fb) {
  if (!fa || !fb || fa.kind === 'straight' || fb.kind === 'straight') return 0;
  const c = unit(sub(b.p, a.p));
  if (len(c) === 0) return 0;
  const na = cross(unit(a.d), c), nb = cross(unit(b.d), c);
  if (len(na) < 1e-9 || len(nb) < 1e-9) return 0;
  const ang = signedAngle(unit(na), unit(nb), c) / DEG;
  const cw = -ang;
  return Math.abs(cw) < 1e-9 ? 0 : cw;
}

/** Working pressure by the spec's order: simulated net max > highest relief set pressure on a pressure net > entered. `override` makes the entered value win. */
export function workingPressure({ net, circuit, simulated, entered, override = false }) {
  if (override && Number.isFinite(entered)) return { value: entered, source: 'entered' };
  if (simulated && simulated.netMax && Number.isFinite(simulated.netMax[net])) return { value: simulated.netMax[net], source: 'simulated', label: simulated.label || 'from a run' /* i18n-ignore: stored as the PressureNote in the IFC property set */ };
  if (circuit) {
    const n = circuit.nets.find((x) => x.id === net);
    const typeOf = (ref) => (circuit.parts.find((p) => p.id === ref.split('.')[0]) || {}).type;
    const tankSide = n && n.ports.some((r) => typeOf(r) === 'tank' || (['relief', 'valve22', 'valve32', 'valve42', 'valve43', 'valve52'].includes(typeOf(r)) && r.split('.')[1] === 'T') || (typeOf(r) === 'pump' && r.split('.')[1] === 'S'));
    if (n && !tankSide) {
      const sets = circuit.parts.filter((p) => p.type === 'relief' && Number.isFinite(p.params.pSet)).map((p) => p.params.pSet);
      if (sets.length) return { value: Math.max(...sets), source: 'relief' };
    }
  }
  if (Number.isFinite(entered)) return { value: entered, source: 'entered' };
  return { value: null, source: 'none' };
}

/**
 * hoseRecord({ shape, type, dash, fittingA, fittingB, net, from, to, pressure: { value, source }, tag, tables, offset, offsetEntered, allowance, mode })
 *   → { pset: 'CadCraft_Hose', props, problems }  props = the CadCraft_Hose rows (strings, numbers; JSON text for PointsMm and Ends).
 */
export function hoseRecord(inp) {
  const { shape, type, dash, net = '', from = '', to = '', tag = '', pressure = null, tables = defaultTables(), offset = 0, offsetEntered = false, allowance = 0.02, frames = null } = inp;
  const problems = [...(shape.problems || [])], about = [{ kind: 'hose', id: tag }];
  const sz = hoseSize(tables, type, dash);
  if (!sz) problems.push(problem('hose.unknownType', 'error', { type, dash }, about));
  const fa = typeof inp.fittingA === 'string' ? fittingById(tables, inp.fittingA) : inp.fittingA;
  const fb = typeof inp.fittingB === 'string' ? fittingById(tables, inp.fittingB) : inp.fittingB;
  if (inp.fittingA && !fa) problems.push(problem('hose.unknownFitting', 'error', { id: String(inp.fittingA) }, about));
  if (inp.fittingB && !fb) problems.push(problem('hose.unknownFitting', 'error', { id: String(inp.fittingB) }, about));
  const rated = sz ? sz.size.rated : null;
  if (pressure && Number.isFinite(pressure.value) && rated !== null && pressure.value > rated) problems.push(problem('hose.overRated', 'error', { tag, work: r1(pressure.value / 1e5), rated: r1(rated / 1e5) }, about));
  if (!pressure || !Number.isFinite(pressure.value)) problems.push(problem('hose.noPressure', 'info', { tag }, about));
  if (!offsetEntered && Math.abs(offset) > 10 && fa && fb && fa.kind !== 'straight' && fb.kind !== 'straight') problems.push(problem('hose.twist', 'warning', { tag, angle: r1(offset) }, about));
  const props = {
    Tag: tag, Net: net, From: from, To: to, HoseType: type, DashSize: dash,
    InnerDiameter: sz ? sz.size.id : null, OuterDiameter: sz ? sz.size.od : null, MinBendRadius: sz ? sz.size.mbr : null, RatedPressure: rated,
    FittingA: fa ? fa.id : '', FittingB: fb ? fb.id : '', OffsetAngle: offset,
    OverallLength: shape.overall, CutLength: shape.cut, MinRadiusUsed: Number.isFinite(shape.minRadius) ? shape.minRadius : null,
    WorkingPressure: pressure && Number.isFinite(pressure.value) ? pressure.value : null, PressureSource: pressure ? pressure.source : 'none', PressureNote: pressure && pressure.label ? pressure.label : '',
    PointsMm: JSON.stringify(shape.points.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6))),
    Ends: JSON.stringify(frames || null), Shape: shape.mode === 'auto' ? 'auto' : 'length', MovementAllowance: shape.mode === 'auto' ? allowance : 0,
    TableSource: (sz && sz.type.example) ? 'example, not any maker\'s data' : 'entered', // i18n-ignore: stored in the IFC property set as written
  };
  return { pset: 'CadCraft_Hose', props, problems };
}

/**
 * One call for the host: ports → frames → shape → record.
 *   hoseBuild({ portA, portB, type, dash, fittingA, fittingB, rotA, rotB, length ('auto' | overall mm), net, from, to, tag, pressure, tables, step, allowance, straight })
 *   → { ok, frames: { a, b }, shape, record, problems }
 */
export function hoseBuild(inp) {
  const tables = inp.tables || defaultTables();
  const sz = hoseSize(tables, inp.type, inp.dash);
  const fa = typeof inp.fittingA === 'string' ? fittingById(tables, inp.fittingA) : inp.fittingA;
  const fb = typeof inp.fittingB === 'string' ? fittingById(tables, inp.fittingB) : inp.fittingB;
  const fallback = { kind: 'straight', cutoff: 0, drop: 0, angle: 0, id: '' };
  const a = fittingFrame({ port: inp.portA, fitting: fa || fallback, rot: inp.rotA || 0, toward: inp.portB.p });
  const b = fittingFrame({ port: inp.portB, fitting: fb || fallback, rot: inp.rotB || 0, toward: inp.portA.p });
  const shape = hoseShape({
    a, b, od: sz ? sz.size.od : 20, mbr: sz ? sz.size.mbr : 100, straight: inp.straight, length: inp.length === undefined ? 'auto' : inp.length,
    cutoffA: (fa || fallback).cutoff, cutoffB: (fb || fallback).cutoff, step: inp.step, allowance: inp.allowance, tag: inp.tag,
  });
  const off = offsetAngle(a, b, fa, fb);
  const record = hoseRecord({ shape, type: inp.type, dash: inp.dash, fittingA: fa || (inp.fittingA ? inp.fittingA : null), fittingB: fb || (inp.fittingB ? inp.fittingB : null), net: inp.net, from: inp.from, to: inp.to, tag: inp.tag, pressure: inp.pressure, tables, offset: off, offsetEntered: !!inp.offsetEntered, allowance: inp.allowance === undefined ? 0.02 : inp.allowance, frames: { a: { p: a.p, d: a.d, port: inp.portA }, b: { p: b.p, d: b.d, port: inp.portB } } });
  const problems = record.problems;
  return { ok: shape.ok && !problems.some((p) => p.severity === 'error'), frames: { a, b }, shape, record, problems };
}
