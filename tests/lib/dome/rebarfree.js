/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rebarfree.js — the bars of an oval, a long and a joined dome, and of a ring (torus), on the mat's real surface (0.12 DOME.11, lane rebar).
 * Host-free; millimetres. `rebar()` of rebar.js calls `rebarFree` for every shape its round layout does not say.
 *
 * THE SURFACE. The mat lies on the concrete's offset surfaces from surface.js (`offsetSurface`): the normal offset of the form by a depth that is a function of
 * the form's height (thicker toward the base), exactly like the concrete, so a bar is always the same distance from the form as the concrete's own faces. One
 * mat: the hoops dia/2 outward of the mid-surface and the up bars dia/2 inward, so that they touch instead of crossing; two mats: each face has hoops
 * outermost, then up bars (as the round layout does).
 *
 * THE RULES (each is stated in the panel and the report; a detailing convention to start from, not a code check):
 *  - ROUND bars are LEVEL CURVES of the mat (a horizontal plane cuts the mat in them): circles of a round dome, a stadium (straight along the vault, a
 *    semicircle at each end) on a long plan, offset ellipses on an oval. The spacing is measured along the line of STEEPEST ASCENT: the gap between two
 *    level curves along the steepest line is Δz / sin(slope), and where the dome is flattest that gap is the largest. The levels are set so that this
 *    largest gap, taken round the whole curve, is never above the typed spacing: n = ceil(L / spacing) hoops, the k-th at the steepest-line arc
 *    (k + 1/2) L / n from the base, L being the largest steepest-line arc from the base to the crown ring (the same rule as the round layout, which it
 *    equals on a round dome). Where the dome is steeper the hoops are closer than the typed spacing.
 *  - UP bars go up the dome from the base to the crown ring, at the typed spacing measured along the base curve (equal arcs along the mat's base curve;
 *    rounded up to whole halvings on a closed base, as the round layout does). Their line: the surface's own PARAMETER LINES. On a round dome and on the round
 *    ends and the vault of a long plan these are exactly the lines of steepest ascent (the meridians; across the vault). On an oval the parameter lines are
 *    the vertical sections through the axis: the lines of steepest ascent of an ellipsoid bunch toward the long axis and leave the sides bare higher up
 *    (their spacing is not kept), while the vertical sections stay evenly spaced all the way up (the mat is nearly a scaled copy of its base), so the
 *    sections are used; the price is that they cross the hoops at less than a right angle (up to ~30 degrees off at a 70 x 40 ft oval: `up.deviationDeg`).
 *  - THINNING toward the crown, LOCALLY: a bar ends where the spacing along the level curve on both its sides has fallen below half the typed spacing
 *    (so the spacing stays between half and the whole of the typed spacing), taking every other bar of a run of such bars (the first of the run goes on); on a
 *    round dome this is the round layout's halving. The bar next to a seam or an opening is never ended this way. The crown ring closes the layout where the
 *    curved part of the level curve is only 4 spacings long (on a round dome: 8 bars half a spacing apart). On a long plan the vault's bars never converge, so they
 *    run up to the ring and the ring's straight sides.
 *  - LAPS, STOCK, STAGGER: as the round layout (equal pieces overlapping by the lap, hoop joints staggered by thirds of the piece pitch); lapped pieces lie SIDE
 *    BY SIDE: every other piece is moved sideways within the mat's surface by one bar diameter (a closed ring of an odd number of pieces gives its last piece two
 *    diameters), so two bars run through every lap.
 *  - OPENINGS AND SEAMS: a bar stops where its distance to the edge (the distance along the mat surface, found by bisection) is down to `cover`. TRIM BARS
 *    follow the edge: K bands, the first a cover + 1.5 bar diameters from the edge and the others every 2 diameters (each band is the line at that distance from the
 *    edge, from one side of an opening over its head to the other), K = the larger of half the hoops cut and the up bars cut, at least one. At a SEAM of joined
 *    domes each dome gets two bands the same way along its own cut edge. A detailing convention for the engineer to confirm, not a code check.
 *  - STEM WALL: horizontals at the typed spacing up the wall, verticals at the typed spacing round the wall's mat curve; cut at openings and seams like the dome.
 *  - RING BEAM CAGE under each dome's kept base curve (bars along the curve, ties, dowels) as the round layout, ending a `coverEarth` short of a cut end.
 *  - A TORUS: hoops round the axis at the typed spacing along the tube's section, and bars over the tube from the outer footing to the inner one at the typed
 *    spacing on the outer base circle, ended in turn on the inner side where the spacing falls to half; both ring beams get their cages and dowels.
 */
import { offsetSurface, walk } from './surface.js';
import { openingRegion } from './freebuild.js';
import { seamKeep, keptArcs } from './joined.js';
import { halfAt, isArch } from './ringarch.js';
import { profile } from './openings.js';   // 0.12 DOME.34 (ring2)
import { meridian, offsetCurve } from './geometry.js';
import { endFigures } from './endbars.js';   // 0.12 DOME.34: the bars of a ring's rounded ends
import { Poly, lapShift, decimate, pathLength, splitOpen, splitClosed, makeSchedule, finishBends, barElements, MAX_DRAWN, MAX_ELEMENTS, MAX_BARS, TAU, DEG, dist3, unit3, sub3, add3, mul3, cross3, dot3 } from './barcommon.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const wrap1 = (u) => u - Math.floor(u);

/** The bar layout of a free shape (units from `built.layout.infos`) or a ring. Called by rebar(); `S` holds what rebar() already worked out. */
export function rebarFree(d, built, inp, spec, S) {
  const t0 = Date.now(), v = inp.values, remarks = S.remarks, CO = !!S.coarse;   // CO: the coarse layout while a person types (rebar() opt.coarse)
  const dia = d.barDia, sp = d.barSpacing, A = (Math.PI * dia * dia) / 4, tf = d.foam, cm = d.cover;
  const stock = S.stock, lap = S.lap, two = v.mats === 'two';
  const torus = d.shape === 'torus';
  const pieces = [];
  const faceList = two ? ['o', 'i'] : ['m'];
  const faceMark = (f) => (f === 'm' ? '' : f);
  const layout = { free: true, mats: two ? 2 : 1, faces: [], units: [], trim: [], torus: torus || null, up: { rule: 'param', deviationDeg: 0, sheets: [], fills: 0 } };
  const spacingAt = [];   // { sp } largest spacings found
  const out = { pieces, layout, faceMark, faceList, spacingAt, remarks, ratios: [], cuts: [] };
  const endPieces = [], endCounts = [], wallCounts = [];   // 0.12 DOME.34: the rounded ends' bars, drawn and listed apart from the schedule above (its count and totals stay as they were)
  const infos = torus ? null : built.layout.infos;
  if (!torus && !infos) return null;

  // ---------------------------------------------------------------- emitting pieces
  const slopeRadius = (pts) => {   // a mean radius of curvature from the turning of the tangent, null when straight
    let turn = 0, len = 0;
    for (let i = 1; i + 1 < pts.length; i++) { const a = unit3(sub3(pts[i], pts[i - 1])), b = unit3(sub3(pts[i + 1], pts[i])); turn += Math.acos(clamp(dot3(a, b), -1, 1)); }
    for (let i = 1; i < pts.length; i++) len += dist3(pts[i - 1], pts[i]);
    return turn < 1e-4 ? null : len / turn;
  };
  /** one piece from a fine slice: shift (mm sideways), hooks at the ends flagged, lap length of this piece's joint */
  function emit(base, sl, o = {}) {
    let s = sl;
    if (o.shift) s = lapShift(sl, o.shift);
    const pts = decimate(s.p, 4, 2500), len = pathLength(pts), radius = slopeRadius(pts);
    const straight = radius === null || radius > 5e6;
    pieces.push({ ...base, shape: straight ? 'straight' : 'curved', len, radius: straight ? null : radius, lap: o.lap || 0, closed: false, ends: o.ends || [false, false], nrm: [s.n[0], s.n[s.n.length - 1]], path: () => pts });
  }
  /** an open run of a Poly from arc a0 to a1: stock pieces overlapping by the lap, alternate pieces sideways */
  function runPieces(base, poly, a0, a1) {
    const l = a1 - a0;
    if (l < 1) return;
    const { n, e } = splitOpen(l, stock, lap);
    for (let k = 0; k < n; k++) {
      const s0 = a0 + k * (e - lap), s1 = Math.min(a1, s0 + e);
      emit(base, poly.slice(s0, s1), { lap: k ? lap : 0, shift: lap > 0 && n > 1 ? (k % 2) * dia : 0, ends: [k === 0, k === n - 1] });
    }
  }
  /** a closed ring Poly: n equal pieces each overlapping the next by the lap, joints staggered by thirds of the pitch */
  function ringPieces(base, poly, idx) {
    const C = poly.L, { n, e } = splitClosed(C, stock, lap), pitch = C / n, phi0 = ((idx % 3) / 3) * pitch;
    if (n === 1 && !(lap > 0)) {
      const pts = decimate(poly.p.concat([poly.p[0]]), 4, 2500);
      pieces.push({ ...base, shape: 'hoop', len: pathLength(pts), radius: slopeRadius(pts), lap: 0, closed: false, ends: [false, false], nrm: [poly.n[0], poly.n[0]], path: () => pts, wholeRing: true });
      return;
    }
    for (let k = 0; k < n; k++) {
      const a0 = phi0 + k * pitch, odd = n % 2 === 1;
      const m = lap > 0 ? (k === n - 1 && odd ? 2 : k % 2) : 0;
      if (n === 1) {   // one piece longer than the ring: its tail lies beside its head
        const A1 = poly.slice(a0, a0 + C), B1 = lapShift(poly.slice(a0 + C, a0 + C + lap), dia);
        const pts = decimate(A1.p.concat(B1.p), 4, 2500);
        pieces.push({ ...base, shape: 'curved', len: pathLength(pts), radius: slopeRadius(pts), lap, closed: false, ends: [false, false], nrm: [A1.n[0], B1.n[0]], path: () => pts });
        continue;
      }
      emit(base, poly.slice(a0, a0 + e), { lap, shift: m * dia, ends: [false, false] });
    }
  }

  // ---------------------------------------------------------------- sheets (one part of one unit, one face)
  const unitList = torus ? [] : infos.map((i) => i.unit);
  const mainUnit = unitList[0];
  const kept = built.layout.kept || [];
  function makeSheet(unit, part, face, others) {
    const surf = unit.surface(part), H = unit.H;
    const T = (z) => d.shell + d.thicken * (1 - clamp(z / H, 0, 1));
    const hoopOff = face === 'o' ? () => tf + cm + dia / 2 : face === 'i' ? (z) => tf + T(z) - cm - dia / 2 : (z) => tf + T(z) / 2 - dia / 2;
    const merOff = face === 'o' ? () => tf + cm + 1.5 * dia : face === 'i' ? (z) => tf + T(z) - cm - 1.5 * dia : (z) => tf + T(z) / 2 + dia / 2;
    const OH = offsetSurface(surf, hoopOff), OM = offsetSurface(surf, merOff);
    const zones = [];
    const seam = others.length ? seamKeep(others) : null;
    if (seam) zones.push({ id: 'seam', n: 0, f: (u, s) => seam(surf.P(u, s)) });
    if (unit === mainUnit) for (const o of kept) zones.push({ id: 'open' + o.n, n: o.n, f: openingRegion(unit, o, surf) });
    const sh = { unit, part, surf, face, OH, OM, Xh: OH.X, Xm: OM.X, T, zones, hs: unit.hs, H };
    sh.Nrm = (u, s) => surf.N(u, s);
    sh.clear = zones.length ? clearFn(sh) : null;
    sh.s0 = part === 'dome' ? Math.max(OH.scut(0), OM.scut(0)) : 0;
    return sh;
  }
  /** the clearance of a mat point (u, s) to the nearest edge (opening or seam): the zone's value over the size of its gradient in the mat's metric */
  function clearFn(sh) {
    const h = 2e-4, P0 = [0, 0, 0], Pa = [0, 0, 0], Pb = [0, 0, 0], Pc = [0, 0, 0], Pd = [0, 0, 0];
    const far = 4 * cm + 100;
    return (u, s) => {
      let best = Infinity, who = -1, f0s = null;
      for (let z = 0; z < sh.zones.length; z++) {
        const g = sh.zones[z].f(u, s);
        if (g > far) continue;
        if (!f0s) {
          const s1 = Math.min(1, s + h), s2 = Math.max(0, s - h);
          sh.Xm(u + h, s, Pa); sh.Xm(u - h, s, Pb); sh.Xm(u, s1, Pc); sh.Xm(u, s2, Pd); sh.Xm(u, s, P0);
          const du = 2 * h, ds = s1 - s2;
          const Xu = [(Pa[0] - Pb[0]) / du, (Pa[1] - Pb[1]) / du, (Pa[2] - Pb[2]) / du], Xs = [(Pc[0] - Pd[0]) / ds, (Pc[1] - Pd[1]) / ds, (Pc[2] - Pd[2]) / ds];
          f0s = { Guu: dot3(Xu, Xu), Gss: dot3(Xs, Xs), Gus: dot3(Xu, Xs), s1, s2, du, ds };
        }
        const gu = (sh.zones[z].f(u + h, s) - sh.zones[z].f(u - h, s)) / f0s.du, gs = (sh.zones[z].f(u, f0s.s1) - sh.zones[z].f(u, f0s.s2)) / f0s.ds;
        const det = f0s.Guu * f0s.Gss - f0s.Gus * f0s.Gus, q = (gu * gu * f0s.Gss - 2 * gu * gs * f0s.Gus + gs * gs * f0s.Guu) / (det || 1);
        const c = q > 1e-18 ? g / Math.sqrt(q) : g >= 0 ? Infinity : -Infinity;
        if (c < best) { best = c; who = z; }
      }
      return { c: best, z: who };
    };
  }
  const okAt = (sh, u, s) => { if (!sh.clear) return { ok: true, z: -1 }; const r = sh.clear(u, s); return { ok: r.c >= cm, z: r.z }; };

  // ---------------------------------------------------------------- runs of a line through the mask
  /** Sample a line at parameters ts with f(t) → { p, n, ok, z }; bisect the changes of ok so that a run ends on the kept side of the edge. */
  function buildRuns(ts, f, cyclic) {
    const m = ts.length, Sm = ts.map(f), cutZones = new Set();
    for (const x of Sm) if (!x.ok && x.z >= 0) cutZones.add(x.z);
    if (Sm.every((x) => x.ok)) return { full: true, pts: Sm.map((x) => x.p), nrm: Sm.map((x) => x.n), zones: cutZones };
    if (Sm.every((x) => !x.ok)) return { runs: [], zones: cutZones };
    const seq = [], limit = cyclic ? m : m - 1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, ta = ts[i], tb = cyclic && j === 0 ? ts[0] + 1 : ts[j];
      if (i < limit && Sm[i].ok !== Sm[j].ok) {
        let lo = Sm[i].ok ? ta : tb, hi = Sm[i].ok ? tb : ta, last = Sm[i].ok ? Sm[i] : Sm[j];
        for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2, r = f(cyclic ? wrap1(mid) : mid); if (r.ok) { lo = mid; last = r; } else hi = mid; }
        if (Sm[i].ok) { seq.push(Sm[i], { ...last, ok: true }); } else { seq.push(Sm[i], { ...last, ok: true }); }
      } else seq.push(Sm[i]);
    }
    // the bad-to-ok edge inserts the boundary point AFTER the bad sample: it belongs before the next ok sample: sequence stays in order along the line
    const runs = []; let cur = null;
    for (const x of seq) { if (x.ok) { (cur ||= []).push(x); } else if (cur) { runs.push(cur); cur = null; } }
    if (cur) { if (cyclic && runs.length && seq[0].ok) runs[0] = cur.concat(runs[0]); else runs.push(cur); }
    return { runs: runs.map((r) => ({ pts: r.map((x) => x.p), nrm: r.map((x) => x.n) })), zones: cutZones };
  }

  // ---------------------------------------------------------------- the steepest-line arc and the level curves of a dome part
  const R_ROWS = 240;
  function arcTable(sh) {
    // h(u, s) = |X_u x X_s| / |X_u|: the distance between neighbouring level lines along the steepest line, per unit of s; its largest over u
    const rows = [], p0 = [0, 0, 0], pa = [0, 0, 0], pb = [0, 0, 0];
    const NU = sh.unit.kind === 'round' ? 8 : 64, F = 1e-6;
    let acc = 0, prev = null;
    const s0 = sh.s0;
    for (let j = 0; j <= R_ROWS; j++) {
      const s = s0 + ((1 - s0) * j) / R_ROWS, sc = clamp(s, 1e-9, 1 - 1e-7);
      let hm = 0;
      for (let i = 0; i < NU; i++) {
        const u = (i + 0.0) / NU;
        sh.Xh(u, sc, p0); sh.Xh(u + F, sc, pa); sh.Xh(u, sc + F, pb);
        const xu = [(pa[0] - p0[0]) / F, (pa[1] - p0[1]) / F, (pa[2] - p0[2]) / F], xs = [(pb[0] - p0[0]) / F, (pb[1] - p0[1]) / F, (pb[2] - p0[2]) / F];
        const c = cross3(xu, xs), lu = Math.hypot(xu[0], xu[1], xu[2]);
        if (lu > 1e-9) hm = Math.max(hm, Math.hypot(c[0], c[1], c[2]) / lu);
      }
      if (prev !== null) acc += ((prev.h + hm) / 2) * (s - prev.s);
      rows.push({ s, a: acc, h: hm }); prev = { s, h: hm };
    }
    return rows;
  }
  const sAtArc = (rows, a) => {
    let lo = 0, hi = rows.length - 1;
    if (a <= 0) return rows[0].s; if (a >= rows[hi].a) return rows[hi].s;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid].a <= a) lo = mid; else hi = mid; }
    const w = (a - rows[lo].a) / ((rows[hi].a - rows[lo].a) || 1);
    return rows[lo].s + w * (rows[hi].s - rows[lo].s);
  };
  const arcAtS = (rows, s) => {
    let lo = 0, hi = rows.length - 1;
    if (s <= rows[0].s) return 0; if (s >= rows[hi].s) return rows[hi].a;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid].s <= s) lo = mid; else hi = mid; }
    const w = (s - rows[lo].s) / ((rows[hi].s - rows[lo].s) || 1);
    return rows[lo].a + w * (rows[hi].a - rows[lo].a);
  };
  /** the length of the level curve of a sheet's up surface at row s (the mat itself, no mask) */
  function levelLength(sh, s, N = 360) {
    const nodes = sh.unit.uNodes(N); nodes.pop();
    let L = 0, prev = null, first = null;
    const p = [0, 0, 0];
    for (const u of nodes) { sh.Xm(u, s, p); const q = [p[0], p[1], p[2]]; if (prev) L += dist3(prev, q); else first = q; prev = q; }
    return L + dist3(prev, first);
  }

  // the closed level curve of the hoop face at a form height z: Poly of the samples, with the mask
  function hoopPoints(sh, z, nodes) {
    // s at which the hoop surface is at the height z, for each u (Newton with the previous s as the start)
    const zr = sh.OH.zRaw;
    let sPrev = 0.5;
    const sOf = (u) => {
      let lo = sh.s0, hi = 1;
      if (zr(u, lo) >= z) return lo; if (zr(u, hi) <= z) return hi;
      let s = clamp(sPrev, lo, hi);
      for (let k = 0; k < 7; k++) {
        const f = zr(u, s) - z; if (Math.abs(f) < 1e-6) break;
        const h = 1e-6, a = Math.max(lo, s - h), b = Math.min(hi, s + h), df = (zr(u, b) - zr(u, a)) / (b - a);
        if (!(df > 1e-9)) break;
        const sn = clamp(s - f / df, lo, hi); s = sn;
      }
      if (Math.abs(zr(u, s) - z) > 1e-3) { lo = sh.s0; hi = 1; for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (zr(u, mid) < z) lo = mid; else hi = mid; } s = (lo + hi) / 2; }
      sPrev = s; return s;
    };
    const f = (u) => {
      const s = sOf(u), p = sh.Xh(u, s, [0, 0, 0]), n = sh.Nrm(u, s), r = okAt(sh, u, s);
      return { p, n, ok: r.ok, z: r.z };
    };
    return { f, ts: nodes };
  }

  // ================================================================= the dome parts and stem walls of every unit
  const unitReports = [];
  const cutLog = [];   // { sheetKey, zone, kind: 'h' | 'm' } per cut bar, for the trim rule
  const noteCut = (zone, face, kind, unitNo) => { cutLog.push({ zone, face, kind, unit: unitNo }); };
  let spacingMax = 0, hoopMax = 0, merMax = 0;
  const unitState = [];

  if (!torus) {
    unitList.forEach((unit, ui) => {
      const others = unitList.filter((u) => u !== unit);
      for (const face of faceList) {
        const rep = { unit: ui, face, hoops: 0, hoopArc: 0, hoopSpacing: 0, meridians: 0, stages: 0, stem: null, bars: 0 };
        // ---------- the dome part
        const sh = makeSheet(unit, 'dome', face, others);
        const rows = arcTable(sh);
        // the crown ring: the level where its curved length is 4 spacings
        const straight = unit.kind === 'long' ? 2 * unit.S : 0, Lc = (s) => levelLength(sh, s, 200) - straight;
        let sEnd = 1;
        if (Lc(sh.s0) > 4 * sp) { let lo = sh.s0, hi = 1 - 1e-6; if (Lc(hi) > 4 * sp) sEnd = hi; else { for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (Lc(mid) > 4 * sp) lo = mid; else hi = mid; } sEnd = (lo + hi) / 2; } } else sEnd = sh.s0 + 1e-3;
        const aEnd = arcAtS(rows, sEnd);
        // ---------- hoops: level curves at the steepest-line arcs (k + 1/2) L / n
        const nh = Math.max(1, Math.ceil(aEnd / sp - 1e-9)), hoopSp = aEnd / nh;
        const nodes = unit.uNodes(unit.kind === 'long' ? 720 : 480); nodes.pop();
        const zRef = [0, 0.25, 0.5, 0.75].map((x) => x);
        for (let k = 0; k < nh; k++) {
          const s = sAtArc(rows, ((k + 0.5) * aEnd) / nh);
          let zsum = 0; for (const x of zRef) zsum += sh.OH.zRaw(x, s); const z = zsum / zRef.length;
          addHoop(sh, z, nodes, k, 'hoops', rep, ui);
        }
        // the crown ring itself: a closed level curve at sEnd
        { let zsum = 0; for (const x of zRef) zsum += sh.OH.zRaw(x, sEnd); addHoop(sh, zsum / zRef.length, nodes, 0, 'crown', rep, ui); }
        rep.hoops = nh; rep.hoopArc = aEnd; rep.hoopSpacing = hoopSp; hoopMax = Math.max(hoopMax, hoopSp);
        // ---------- up bars: stations at equal arcs along the base curve, thinned locally, to the ring
        const up = upBars(sh, sEnd, rows, rep, ui);
        merMax = Math.max(merMax, up.maxGap);
        rep.meridians = up.n0; rep.fills = up.fills || 0; if (up.upInfo) layout.up.sheets.push(up.upInfo); rep.stages = up.stages; rep.ringRadius = up.ringRadius; rep.ringLength = Lc(sEnd);
        rep.sEnd = sEnd; rep.s0 = sh.s0; rep.bars = up.bars.length;
        unitState.push({ ui, face, sh, rows, sEnd, up, rep });
        // ---------- the stem wall
        if (unit.hs > 0) {
          const st = makeSheet(unit, 'stem', face, others);
          const nHz = Math.max(1, Math.ceil(unit.hs / sp - 1e-9));
          const nodesS = unit.uNodes(unit.kind === 'long' ? 720 : 480); nodesS.pop();
          for (let k = 0; k < nHz; k++) addHoop(st, ((k + 0.5) * unit.hs) / nHz, nodesS, k, 'stem', null, ui, 'h');
          const nv = stemVerticals(st, ui);
          rep.stem = { verticals: nv, horizontals: nHz, spacingH: unit.hs / nHz };
          unitState[unitState.length - 1].stem = st;
        }
        unitReports.push(rep);
      }
    });
  }

  /** a hoop (a level curve) at height z of sheet sh: closed, or the runs the mask leaves */
  function addHoop(sh, z, nodes, idx, set, rep, ui, dir) {
    const base = { set, face: sh.face, dia, ...(dir ? { dir } : {}), unit: ui };
    // a stem wall's level curve is the s = z / hs line; a dome's is found by height
    let r;
    if (sh.part === 'stem') {
      const s = clamp(z / sh.hs, 0, 1), f = (u) => { const p = sh.Xh(u, s, [0, 0, 0]), n = sh.Nrm(u, s), q = okAt(sh, u, s); return { p, n, ok: q.ok, z: q.z }; };
      r = buildRuns(nodes, f, true);
    } else { const hp = hoopPoints(sh, z, nodes); r = buildRuns(hp.ts, hp.f, true); }
    for (const zi of r.zones) noteCut(sh.zones[zi].id, sh.face, 'h', ui);
    if (r.full) { ringPieces(base, new Poly(r.pts, r.nrm, true), idx); return; }
    for (const run of r.runs) { if (run.pts.length < 2) continue; runPieces(base, new Poly(run.pts, run.nrm, false), 0, new Poly(run.pts, run.nrm, false).L); }
  }

  /** the up bars of a dome sheet */
  function upBars(sh, sEnd, rows, rep, ui) {
    const unit = sh.unit, s0 = sh.s0, spB = sp * (S.baseSpacingFactor > 0 ? S.baseSpacingFactor : 1);   // spB: the spacing of the base stations (a test widens it on purpose to start fill bars)
    // the base curve of the up surface and its arc table
    const NB = CO ? 480 : 1440, ub = Array.from({ length: NB + 1 }, (_, i) => i / NB), pb = [], p = [0, 0, 0];
    let a = 0; const arcs = [0];
    for (let i = 0; i <= NB; i++) { const u = ub[i] % 1; sh.Xm(u, s0, p); pb.push([p[0], p[1], p[2]]); if (i) { a += dist3(pb[i - 1], pb[i]); arcs.push(a); } }
    const Pb = a;
    const uAtArc = (x) => { let lo = 0, hi = NB; if (x <= 0) return 0; if (x >= Pb) return 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arcs[mid] <= x) lo = mid; else hi = mid; } return ub[lo] + ((x - arcs[lo]) / ((arcs[hi] - arcs[lo]) || 1)) * (ub[hi] - ub[lo]); };
    // kept base runs (a seam or an opening at the base)
    const okBase = (u) => okAt(sh, wrap1(u), s0).ok;
    const flags = ub.slice(0, NB).map((u) => okBase(u)), allOk = flags.every(Boolean);
    const stations = [];   // { u, chain }
    let n0 = 0, stages = 0;
    if (allOk) {
      n0 = Math.max(4, Math.ceil(Pb / spB - 1e-9));
      let J = 0; while (Math.ceil(n0 / 2 ** J) > 8) J++;
      n0 = Math.ceil(n0 / 2 ** J) * 2 ** J;
      for (let i = 0; i < n0; i++) stations.push({ u: uAtArc(((i + 0.5) / n0) * Pb), chain: 0 });
    } else {
      // runs of kept base arcs; stations include both ends of a run (a cover short of the edge), spacing never above the typed
      const runs = []; let start = null;
      for (let i = 0; i <= NB; i++) {
        const ok = i < NB ? flags[i] : flags[0], t = i;
        if (ok && start === null) start = t; if (!ok && start !== null) { runs.push([start, t - 1]); start = null; }
      }
      if (start !== null) { if (runs.length && flags[0]) runs[0][0] = start - NB; else runs.push([start, NB - 1]); }
      let chain = 0;
      for (const [i0, i1] of runs) {
        // refine the ends by bisection on u
        const edge = (iOk, iBad) => { let lo = iOk / NB, hi = iBad / NB; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (okBase(mid)) lo = mid; else hi = mid; } return lo; };
        const u0 = edge(i0, i0 - 1), u1 = edge(i1, i1 + 1);
        const arcOf = (u) => { const uu = wrap1(u), i = clamp(Math.round(uu * NB), 0, NB); return arcs[i]; };
        let a0 = arcOf(u0), a1 = arcOf(u1); if (a1 < a0) a1 += Pb;
        const l = a1 - a0, n = l < 1 ? 1 : Math.ceil(l / spB) + 1;
        for (let k = 0; k < n; k++) stations.push({ u: wrap1(uAtArc((a0 + (n === 1 ? l / 2 : (k * l) / (n - 1))) % Pb)), chain });
        chain++;
      }
      n0 = stations.length;
      remarks.push({ code: 'up.masked', vars: {} });
    }
    // DOME.13: on an oval (and when a test forces it) the up bars are the lines of steepest ascent, integrated, with fill bars where the gap passes the spacing
    if ((unit.kind === 'oval' && v.upRule !== 'sections') || S.integrate) return steepestUp(sh, sEnd, stations, allOk, n0, stages, ui);
    // thinning: a bar ends where both neighbour gaps along the level curve are below half the typed spacing
    const m = stations.length, endS = new Array(m).fill(sEnd);
    let active = stations.map((x, i) => i);
    const cyclic = allOk, pm = [0, 0, 0], pn = [0, 0, 0];
    const gapBetween = (i, j, s) => {   // the level curve between bar i and bar j (j after i), 3 chords
      const ua = stations[i].u; let ub2 = stations[j].u; if (ub2 <= ua) ub2 += 1;
      let L = 0; sh.Xm(ua, s, pm); let px = pm[0], py = pm[1], pz = pm[2];
      for (let k = 1; k <= 3; k++) { sh.Xm(ua + ((ub2 - ua) * k) / 3, s, pn); L += Math.hypot(pn[0] - px, pn[1] - py, pn[2] - pz); px = pn[0]; py = pn[1]; pz = pn[2]; }
      return L;
    };
    const candidates = (s) => {
      const nA = active.length, gaps = [];
      for (let k = 0; k < nA; k++) {
        const i = active[k], j = active[(k + 1) % nA];
        if (!cyclic && (k === nA - 1 || stations[i].chain !== stations[j].chain)) gaps.push(Infinity); else gaps.push(gapBetween(i, j, s));
      }
      const cand = new Array(nA).fill(false), half = sp / 2;
      for (let k = 0; k < nA; k++) {
        const prevK = (k + nA - 1) % nA, nextOk = gaps[k] < half, prevOk = gaps[prevK] < half;
        const i = active[k], isEnd = !cyclic && (gaps[prevK] === Infinity || gaps[k] === Infinity);
        cand[k] = nextOk && prevOk && !isEnd && nA > (cyclic ? 8 : 3);
        void i;
      }
      return { cand, gaps };
    };
    let maxGap = 0, sCur = s0;
    const gapMaxAt = (s) => { let g = 0; const nA = active.length; for (let k = 0; k < nA; k++) { const i = active[k], j = active[(k + 1) % nA]; if (!cyclic && (k === nA - 1 || stations[i].chain !== stations[j].chain)) continue; g = Math.max(g, gapBetween(i, j, s)); } return g; };
    /** the bars (as positions in `active`) that end at row s: in each run of consecutive candidates the first goes on, every other one after it ends */
    const dropAt = (s) => {
      const cs = candidates(s), nA = active.length, drop = new Set();
      let startK = -1; for (let k = 0; k < nA; k++) if (!cs.cand[k] && cs.cand[(k + 1) % nA]) { startK = (k + 1) % nA; break; }
      if (startK < 0) startK = 0;
      let pos = 0;
      for (let q = 0; q < nA; q++) { const k = (startK + q) % nA; if (cs.cand[k]) { if (pos % 2 === 1) drop.add(k); pos++; } else pos = 0; }
      return drop;
    };
    maxGap = gapMaxAt(s0);
    const ROW = CO ? 75 : 300;   // coarse while typing: a quarter of the rows (the count is the same within a few per cent; the fine layout follows)
    for (let r = 1; r <= ROW; r++) {
      const s = s0 + ((sEnd - s0) * r) / ROW;
      if (s <= sCur) continue;
      if (!dropAt(s).size) { maxGap = Math.max(maxGap, gapMaxAt(s)); continue; }
      // the first s at which a bar may end: bisect between sCur and s
      let lo = sCur, hi = s;
      for (let k = 0, kn = CO ? 12 : 34; k < kn; k++) { const mid = (lo + hi) / 2; if (dropAt(mid).size) hi = mid; else lo = mid; }
      const drop = dropAt(hi);
      if (!drop.size) { sCur = hi + 1e-9; continue; }
      for (const k of drop) endS[active[k]] = hi;
      active = active.filter((x, k) => !drop.has(k));
      stages++; sCur = hi;
      maxGap = Math.max(maxGap, gapMaxAt(hi));
      r--;   // look again at the same row: several bars may end here
    }
    // ---------- build each bar from the base to its end, through the mask
    const bars = [];
    const NS = CO ? 40 : 120;
    for (let i = 0; i < m; i++) {
      const u = stations[i].u, sE = endS[i];
      const ts = Array.from({ length: NS + 1 }, (_, j) => s0 + ((sE - s0) * j) / NS);
      const f = (s) => { const q = sh.Xm(u, s, [0, 0, 0]), n = sh.Nrm(u, s), r = okAt(sh, u, s); return { p: q, n, ok: r.ok, z: r.z }; };
      const r = buildRuns(ts, f, false);
      for (const zi of r.zones) noteCut(sh.zones[zi].id, sh.face, 'm', ui);
      const base = { set: 'meridians', face: sh.face, dia, unit: ui };
      if (r.full) { const poly = new Poly(r.pts, r.nrm, false); runPieces(base, poly, 0, poly.L); bars.push(poly.L); }
      else for (const run of r.runs) { if (run.pts.length < 2) continue; const poly = new Poly(run.pts, run.nrm, false); runPieces(base, poly, 0, poly.L); bars.push(poly.L); }
    }
    // the largest spacing along the base, and the ring radius (mean radius of the ring curve)
    const nodesR = unit.uNodes(200); nodesR.pop(); let rr = 0, cx = 0, cy = 0; const q = [0, 0, 0];
    for (const u of nodesR) { sh.Xm(u, sEnd, q); cx += q[0]; cy += q[1]; } cx /= nodesR.length; cy /= nodesR.length;
    for (const u of nodesR) { sh.Xm(u, sEnd, q); rr += Math.hypot(q[0] - cx, q[1] - cy); }
    return { n0, stages, bars, maxGap, endS, ringRadius: rr / nodesR.length };
  }

  /**
   * DOME.13 (lane rebar2): the up bars as the LINES OF STEEPEST ASCENT of the mat, square to the round bars (which are its level curves).
   * THE FIELD. On the mat X(u, s) with metric G = [Xu.Xu Xu.Xs; Xu.Xs Xs.Xs] and height z = X.z, the steepest direction in the parameter plane is
   * d = G^-1 (z_u, z_s) (the gradient of a function on a surface, do Carmo 1976 sect. 3-3 / any differential geometry text); its length on the surface is
   * |grad z| = sqrt(g . d), so dp/dsigma = d / |grad z| runs at unit speed along the surface. The line is integrated with the classical fixed-step Runge-Kutta
   * method of order 4 in the arc length sigma (step `STEP`, coarser while a person types), from a station on the base curve up to the crown mat's height `zc`
   * (the mean height of the mat at the crown ring's row).
   * THE RULES (stated in the panel). Start: stations at equal arcs along the base curve (as the other rule, rounded up to whole halvings on a closed base).
   * THIN: a bar ends where the gap to both neighbours, measured along the level curve at its height, is below half the typed spacing (every other bar of a
   * run of such bars, the first goes on; a bar may also end when only one gap beside it is below half, if its two gaps together are no more than the typed spacing). FILL: where the gap between two neighbours passes the typed spacing, a fill bar starts at the middle of that gap
   * (equal chords to the two neighbours, on the level curve at that height) and runs up the steepest line from there to the crown mat, or until thinned. So no
   * gap is above the typed spacing and none is below half of it (a fill bar starts half a gap from each neighbour, a gap above the spacing, i.e. above half of it).
   * Fill bars are never started across an opening's edge (between two kept stretches of the base).
   * Gaps are measured as chords of the level curve between neighbours at the same height (the sag of a chord of 300 mm on a level curve of 10 m radius is
   * 0.01 mm; near the crown ring the chord is up to 3 per cent short of the arc, and that ring is where the 8-bar minimum rules).
   */
  function steepestUp(sh, sEnd, stations, allOk, n0, stages0, ui) {
    const unit = sh.unit, s0 = sh.s0, STEP = CO ? 300 : 90, ROW = CO ? 100 : 300;
    const P0 = [0, 0, 0], Pu = [0, 0, 0], Ps = [0, 0, 0], hh = 1e-6, dirv = [0, 0, 0], nrmv = [0, 0, 0];
    // the crown mat's height: the mean over four azimuths of the mat's height at the ring's row
    let zc = 0; for (const x of [0, 0.25, 0.5, 0.75]) zc += sh.OM.zRaw(x, sEnd); zc /= 4;
    const zOf = (u, s) => { sh.Xm(u, s, P0); return P0[2]; };
    /** the unit-speed steepest direction in the parameter plane at (u, s): dirv = [du, ds, |grad z|]; nrmv = the mat's unit normal. false where it is not defined */
    const dirAt = (u, s) => {
      const sd = s + hh <= 1 ? hh : -hh;
      sh.Xm(u, s, P0); sh.Xm(u + hh, s, Pu); sh.Xm(u, s + sd, Ps);
      const xu0 = (Pu[0] - P0[0]) / hh, xu1 = (Pu[1] - P0[1]) / hh, xu2 = (Pu[2] - P0[2]) / hh, xs0 = (Ps[0] - P0[0]) / sd, xs1 = (Ps[1] - P0[1]) / sd, xs2 = (Ps[2] - P0[2]) / sd;
      const Guu = xu0 * xu0 + xu1 * xu1 + xu2 * xu2, Gss = xs0 * xs0 + xs1 * xs1 + xs2 * xs2, Gus = xu0 * xs0 + xu1 * xs1 + xu2 * xs2, det = Guu * Gss - Gus * Gus;
      if (!(det > 1e-12 * Guu * Gss)) return false;
      const du = (Gss * xu2 - Gus * xs2) / det, ds = (Guu * xs2 - Gus * xu2) / det, q = xu2 * du + xs2 * ds;
      if (!(q > 1e-18)) return false;
      const n = Math.sqrt(q); dirv[0] = du / n; dirv[1] = ds / n; dirv[2] = n;
      const cx = xu1 * xs2 - xu2 * xs1, cy = xu2 * xs0 - xu0 * xs2, cz = xu0 * xs1 - xu1 * xs0, cn = Math.hypot(cx, cy, cz) || 1;
      nrmv[0] = cx / cn; nrmv[1] = cy / cn; nrmv[2] = cz / cn;
      return true;
    };
    const k1 = [0, 0], k2 = [0, 0], k3 = [0, 0], k4 = [0, 0];
    const stage = (u, s, k) => { const ss = Math.min(1, s); if (!dirAt(u, ss)) return false; k[0] = dirv[0]; k[1] = dirv[1]; return true; };
    let devMax = 0, devCount = 0, devAt = null;
    const capPole = unit.kind === 'oval' || unit.kind === 'round', tipR = Math.min(unit.a, unit.b) ** 2 / Math.max(unit.a, unit.b);   // the radius of the level curve at the tip of the long axis, at the base (times cos t higher up)
    /** one line from (u, s) up to height zEnd: { u, s, x, y, z, a } node arrays (a = the arc length) */
    function trace(u, s, zEnd) {
      const tr = { u: [u], s: [s], x: [], y: [], z: [], a: [0], steps: 0 };
      sh.Xm(u, s, P0); tr.x.push(P0[0]); tr.y.push(P0[1]); tr.z.push(P0[2]);
      let z = P0[2];
      for (let it = 0; it < 6000 && z < zEnd; it++) {
        // fixed step, but never more than a quarter of the plan distance to the pole of a round or oval form (the lines crowd in there: a longer step would jump over the crown)
        const h = capPole ? Math.min(STEP, Math.max(2, 0.25 * Math.hypot(tr.x[tr.x.length - 1] - unit.cx, tr.y[tr.y.length - 1] - unit.cy)), Math.max(1, 0.3 * tipR * Math.sqrt(Math.max(0, 1 - ((z - unit.hs) / unit.H) ** 2)))) : STEP;
        const rk = (hh2, out) => {
          if (!stage(u, s, k1) || !stage(u + (hh2 / 2) * k1[0], s + (hh2 / 2) * k1[1], k2) || !stage(u + (hh2 / 2) * k2[0], s + (hh2 / 2) * k2[1], k3) || !stage(u + hh2 * k3[0], s + hh2 * k3[1], k4)) return false;
          out[0] = u + (hh2 / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); out[1] = Math.min(1, s + (hh2 / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]));
          return true;
        };
        const nx = [0, 0];
        if (!rk(h, nx)) break;
        let uu = nx[0], ss = nx[1];
        zOf(uu, ss); let zn = P0[2];
        let last = false;
        if (zn >= zEnd) {
          // the step crosses the crown mat: shorten it (the same RK4 step, a shorter length) until it ends on the height
          let hs2 = h * ((zEnd - z) / (zn - z || 1));
          for (let k = 0; k < 4; k++) { if (!rk(hs2, nx)) break; uu = nx[0]; ss = nx[1]; zOf(uu, ss); if (Math.abs(P0[2] - zEnd) < 1e-4) break; hs2 *= (zEnd - z) / (P0[2] - z || 1); }
          zn = P0[2]; last = true;
        } else if (ss >= 1) last = true;
        if (!(zn > z - 1e-9)) break;
        tr.u.push(uu); tr.s.push(ss); tr.x.push(P0[0]); tr.y.push(P0[1]); tr.z.push(zn);
        const m = tr.x.length - 1; tr.a.push(tr.a[m - 1] + Math.hypot(tr.x[m] - tr.x[m - 1], tr.y[m] - tr.y[m - 1], tr.z[m] - tr.z[m - 1]));
        // a sample of how square the step is to the level curve (the angle between the step and the level direction n x z)
        if (m % 6 === 3 && dirAt((u + uu) / 2, Math.min(1, (s + ss) / 2))) {
          const tx = tr.x[m] - tr.x[m - 1], ty = tr.y[m] - tr.y[m - 1], tz = tr.z[m] - tr.z[m - 1], tl = Math.hypot(tx, ty, tz) || 1;
          const lx = nrmv[1], ly = -nrmv[0], ln = Math.hypot(lx, ly);   // n x z = (ny, -nx, 0)
          if (ln > 1e-6) { const dev = Math.asin(Math.min(1, Math.abs((tx * lx + ty * ly) / (tl * ln)))) / DEG; if (dev > devMax) { devMax = dev; devAt = [tr.z[m], uu, ss, h]; } devCount++; }
        }
        u = uu; s = ss; z = zn; tr.steps++;
        if (last) break;
      }
      return tr;
    }
    // ---- the bars: a base station, or a fill bar started part-way up
    const bars = [];
    const mk = (u, s, chain, fill) => { const tr = trace(u, s, zc); bars.push({ tr, u0: u, chain, fill, zS: tr.z[0], zE: zc }); return bars.length - 1; };
    for (let i = 0; i < stations.length; i++) mk(stations[i].u, s0, stations[i].chain, false);
    const cyclic = allOk, nb0 = bars.length;
    let active = bars.map((b, i) => i), maxGap = 0, fills = 0, stages = 0, zb = -Infinity;
    for (const b of bars) zb = Math.max(zb, b.zS);
    // position of a bar at height z: out = [x, y, u, s]
    const at = (b, z, out) => {
      const tz = b.tr.z; let lo = 0, hi = tz.length - 1;
      if (z <= tz[0]) { out[0] = b.tr.x[0]; out[1] = b.tr.y[0]; out[2] = b.tr.u[0]; out[3] = b.tr.s[0]; out[4] = tz[0]; return out; }
      if (z >= tz[hi]) { out[0] = b.tr.x[hi]; out[1] = b.tr.y[hi]; out[2] = b.tr.u[hi]; out[3] = b.tr.s[hi]; out[4] = tz[hi]; return out; }
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tz[mid] <= z) lo = mid; else hi = mid; }
      const w = (z - tz[lo]) / (tz[hi] - tz[lo] || 1);
      out[0] = b.tr.x[lo] + w * (b.tr.x[hi] - b.tr.x[lo]); out[1] = b.tr.y[lo] + w * (b.tr.y[hi] - b.tr.y[lo]); out[2] = b.tr.u[lo] + w * (b.tr.u[hi] - b.tr.u[lo]); out[3] = b.tr.s[lo] + w * (b.tr.s[hi] - b.tr.s[lo]); out[4] = z;
      return out;
    };
    const pa = [0, 0, 0, 0, 0], pb2 = [0, 0, 0, 0, 0], pc = [0, 0, 0, 0, 0];
    /** the chord between active bars k and k + 1 at height z (Infinity where there is no neighbour: an open chain's end or another stretch) */
    const gapOf = (k, z) => {
      const nA = active.length, i = active[k], j = active[(k + 1) % nA];
      if (!cyclic && (k === nA - 1 || bars[i].chain !== bars[j].chain)) return Infinity;
      at(bars[i], z, pa); at(bars[j], z, pb2);
      return Math.hypot(pa[0] - pb2[0], pa[1] - pb2[1], pa[4] - pb2[4]);
    };
    const gapsAt = (z) => { const g = new Array(active.length); for (let k = 0; k < active.length; k++) g[k] = gapOf(k, z); return g; };
    const spT = sp * (1 + 1e-5), halfD = sp / 2;   // the typed spacing, to a part in 100,000 (rounding): no gap is ever above it
    const dropAt = (z, gaps, apply = false) => {
      const nA = active.length, drop = new Set(), cand = new Array(nA).fill(false), half = halfD * (apply ? 1 + 1e-6 : 1);   // applied a hair above the level found, in the gap (not the height: a flat crown turns a hair of height into centimetres), so that bars alike by symmetry all end together
      for (let k = 0; k < nA; k++) { const pk = (k + nA - 1) % nA; cand[k] = (gaps[k] < half || gaps[pk] < half) && gaps[k] + gaps[pk] <= spT && !(!cyclic && (gaps[pk] === Infinity || gaps[k] === Infinity)) && nA > (cyclic ? 8 : 3); }
      let startK = -1; for (let k = 0; k < nA; k++) if (!cand[k] && cand[(k + 1) % nA]) { startK = (k + 1) % nA; break; }
      if (startK < 0) startK = 0;
      // a run of candidates: the first goes on, every other one after it ends; a run of ONE candidate (a close pair in a field that varies along the curve) ends
      for (let q = 0; q < nA; q++) {
        const k = (startK + q) % nA;
        if (!cand[k]) continue;
        let len = 1; while (len < nA && cand[(k + len) % nA] && q + len < nA) len++;
        if (len === 1) drop.add(k); else for (let j = 1; j < len; j += 2) drop.add((k + j) % nA);
        q += len - 1;
      }
      return drop;
    };
    const fillAt = (gaps) => { const f = []; for (let k = 0; k < gaps.length; k++) if (gaps[k] > spT && gaps[k] < Infinity) f.push(k); return f; };
    const eventAt = (z) => { const g = gapsAt(z); return dropAt(z, g).size > 0 || fillAt(g).length > 0; };
    let minSeen = Infinity;   // the smallest gap met on the rows while more than 8 bars are on (the crown ring's own spacing is not a gap of the field)
    const gapMaxAt = (z) => { let m = 0; for (let k = 0; k < active.length; k++) { const g = gapOf(k, z); if (g < Infinity) { if (g > m) m = g; if (active.length > 8 && g < minSeen) minSeen = g; } } return m; };
    /** the s at which the mat is at height zt at u (Newton from sGuess, bisection when it strays) */
    const sForZ = (u, zt, sGuess) => {
      let s = Math.min(1, Math.max(s0, sGuess));
      for (let k = 0; k < 10; k++) {
        const f = zOf(u, s) - zt; if (Math.abs(f) < 1e-7) return s;
        const e = 1e-6, s2 = s + e <= 1 ? s + e : s - e, df = (zOf(u, s2) - (f + zt)) / (s2 - s);
        if (!(df > 1e-9)) break;
        const sn = s - f / df; if (!(sn >= s0 && sn <= 1)) break; s = sn;
      }
      let lo = s0, hi = 1;
      if (Math.abs(zOf(u, s) - zt) < 1e-6) return s;
      for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (zOf(u, mid) < zt) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    };
    /** a fill bar in the gap after active bar k at height z: the point of the level curve with equal chords to the two neighbours */
    const startFill = (k, z) => {
      const nA = active.length, bi = bars[active[k]], bj = bars[active[(k + 1) % nA]];
      at(bi, z, pa); at(bj, z, pb2);
      const ua = pa[2], ub = ua + (((pb2[2] - ua) % 1) + 1) % 1 || ua + 1, sg = (pa[3] + pb2[3]) / 2;
      let lo = ua, hi = ub, sLast = sg;
      for (let it = 0; it < (CO ? 12 : 20); it++) {
        const mid = (lo + hi) / 2; sLast = sForZ(mid, z, sLast);
        sh.Xm(mid, sLast, P0);
        const da = Math.hypot(P0[0] - pa[0], P0[1] - pa[1], P0[2] - pa[4]), db = Math.hypot(P0[0] - pb2[0], P0[1] - pb2[1], P0[2] - pb2[4]);
        if (da < db) lo = mid; else hi = mid;
      }
      const um = (lo + hi) / 2, sm = sForZ(um, z, sLast);
      return mk(wrap1(um), sm, bi.chain, true);
    };
    let zCur = zb;
    maxGap = Math.max(0, gapMaxAt(zb));
    for (let r = 1, guard = 0; r <= ROW && guard < 4000; r++) {
      const z = zb + ((zc - zb) * r) / ROW;
      if (z <= zCur) continue;
      if (!eventAt(z)) { maxGap = Math.max(maxGap, gapMaxAt(z)); continue; }
      let lo = zCur, hi = z;
      for (let k = 0, kn = CO ? 12 : 20; k < kn; k++) { const mid = (lo + hi) / 2; if (eventAt(mid)) hi = mid; else lo = mid; }
      const gaps = gapsAt(hi), drop = dropAt(hi, gaps, true), fl = drop.size ? [] : fillAt(gaps);
      guard++;
      if (!drop.size && !fl.length) { zCur = hi + 1e-9; r--; continue; }
      if (drop.size) {
        for (const k of drop) bars[active[k]].zE = hi;
        active = active.filter((x, k) => !drop.has(k)); stages++;
      } else {
        // the new bars go in from the last gap to the first so the positions in `active` stay valid
        for (let q = fl.length - 1; q >= 0; q--) { const nb = startFill(fl[q], hi); active.splice(fl[q] + 1, 0, nb); fills++; }
      }
      maxGap = Math.max(maxGap, gapMaxAt(hi)); zCur = hi; r--;
    }
    // ---- build each bar from where it starts to where it ends, through the mask
    const out2 = [], NS = CO ? 40 : 120, base = { set: 'meridians', face: sh.face, dia, unit: ui }, q3 = [0, 0, 0];
    const atArc = (tr, a) => {
      let lo = 0, hi = tr.a.length - 1;
      if (a <= 0) return [tr.u[0], tr.s[0]]; if (a >= tr.a[hi]) return [tr.u[hi], tr.s[hi]];
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tr.a[mid] <= a) lo = mid; else hi = mid; }
      const w = (a - tr.a[lo]) / (tr.a[hi] - tr.a[lo] || 1);
      return [tr.u[lo] + w * (tr.u[hi] - tr.u[lo]), tr.s[lo] + w * (tr.s[hi] - tr.s[lo])];
    };
    const arcOfZ = (tr, z) => { const tz = tr.z; let lo = 0, hi = tz.length - 1; if (z <= tz[0]) return 0; if (z >= tz[hi]) return tr.a[hi]; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tz[mid] <= z) lo = mid; else hi = mid; } return tr.a[lo] + ((z - tz[lo]) / (tz[hi] - tz[lo] || 1)) * (tr.a[hi] - tr.a[lo]); };
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], a0 = arcOfZ(b.tr, b.zS), a1 = arcOfZ(b.tr, b.zE);
      if (!(a1 - a0 > 1)) continue;
      const nsb = Math.max(4, Math.min(NS, Math.ceil((a1 - a0) / 40)));
      const ts = Array.from({ length: nsb + 1 }, (_, j) => a0 + ((a1 - a0) * j) / nsb);
      const f = (a) => { const [u, s] = atArc(b.tr, a), p = sh.Xm(u, s, [0, 0, 0]), n = sh.Nrm(u, s), r = okAt(sh, u, s); void q3; return { p, n, ok: r.ok, z: r.z }; };
      const r = buildRuns(ts, f, false);
      for (const zi of r.zones) noteCut(sh.zones[zi].id, sh.face, 'm', ui);
      if (r.full) { const poly = new Poly(r.pts, r.nrm, false); runPieces(base, poly, 0, poly.L); out2.push(poly.L); }
      else for (const run of r.runs) { if (run.pts.length < 2) continue; const poly = new Poly(run.pts, run.nrm, false); runPieces(base, poly, 0, poly.L); out2.push(poly.L); }
    }
    // the ring's mean radius (as the other rule)
    const nodesR = unit.uNodes(200); nodesR.pop(); let rr = 0, cx = 0, cy = 0; const q = [0, 0, 0];
    for (const u of nodesR) { sh.Xm(u, sEnd, q); cx += q[0]; cy += q[1]; } cx /= nodesR.length; cy /= nodesR.length;
    for (const u of nodesR) { sh.Xm(u, sEnd, q); rr += Math.hypot(q[0] - cx, q[1] - cy); }
    const zBars = bars.map((b) => ({ zS: b.zS, zE: b.zE, fill: b.fill, chain: b.chain }));
    const countAtZ = (z, atTop) => { let c = 0; for (const b of zBars) if (b.zS <= z + 1e-6 && (atTop ? b.zE >= z - 1e-6 : b.zE > z)) c++; return c; };
    const upInfo = { rule: 'steepest', fills, bars: bars.length, zc, zb, deviationDeg: devMax, devAt, devSamples: devCount, gapMax: maxGap, get gapMin() { return minSeen; }, step: STEP, s0, sEnd, ui, face: sh.face };
    for (const [k, val] of Object.entries({ traces: bars.map((b) => b.tr), zBars, Xm: sh.Xm, unit })) Object.defineProperty(upInfo, k, { value: val, enumerable: false });   // heavy: out of JSON
    return { n0, stages, bars: out2, maxGap, endS: null, countAtZ, fills, ringRadius: rr / nodesR.length, upInfo, nb0 };
  }

  /** the verticals of a stem wall: stations at equal arcs along the wall's mat curve (the kept arcs when masked) */
  function stemVerticals(st, ui) {
    const unit = st.unit, NB = 1440, ub = Array.from({ length: NB + 1 }, (_, i) => i / NB), p = [0, 0, 0], pb = [];
    let a = 0; const arcs = [0];
    for (let i = 0; i <= NB; i++) { st.Xm(ub[i] % 1, 0, p); pb.push([p[0], p[1], p[2]]); if (i) { a += dist3(pb[i - 1], pb[i]); arcs.push(a); } }
    const Pb = a;
    const uAtArc = (x) => { let lo = 0, hi = NB; if (x <= 0) return 0; if (x >= Pb) return 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arcs[mid] <= x) lo = mid; else hi = mid; } return ub[lo] + ((x - arcs[lo]) / ((arcs[hi] - arcs[lo]) || 1)) * (ub[hi] - ub[lo]); };
    const nv = Math.max(4, Math.ceil(Pb / sp - 1e-9));
    for (let i = 0; i < nv; i++) {
      const u = uAtArc(((i + 0.5) / nv) * Pb) % 1;
      const ts = Array.from({ length: 41 }, (_, j) => j / 40);
      const f = (s) => { const q = st.Xm(u, s, [0, 0, 0]), n = st.Nrm(u, s), r = okAt(st, u, s); return { p: q, n, ok: r.ok, z: r.z }; };
      const r = buildRuns(ts, f, false);
      for (const zi of r.zones) noteCut(st.zones[zi].id, st.face, 'm', ui);
      const base = { set: 'stem', face: st.face, dia, dir: 'v', unit: ui };
      if (r.full) { const poly = new Poly(r.pts, r.nrm, false); runPieces(base, poly, 0, poly.L); }
      else for (const run of r.runs) { if (run.pts.length < 2) continue; const poly = new Poly(run.pts, run.nrm, false); runPieces(base, poly, 0, poly.L); }
    }
    return nv;
  }

  // ================================================================= trim bars: bands at a distance from each edge
  if (!torus) {
    const zoneKeys = new Map();   // zone id → { n, hCut, mCut, units }
    for (const c of cutLog) { const k = c.zone + '|' + c.unit + '|' + c.face; const e = zoneKeys.get(k) || { zone: c.zone, unit: c.unit, face: c.face, h: 0, m: 0 }; e[c.kind]++; zoneKeys.set(k, e); }
    for (const e of zoneKeys.values()) {
      const us = unitState.filter((x) => x.ui === e.unit && x.face === e.face);
      if (!us.length) continue;
      const seamZone = e.zone === 'seam', K = seamZone ? 2 : Math.max(1, Math.ceil(e.h / 2), e.m);
      const label = seamZone ? 0 : Number(e.zone.slice(4));
      const row = { zone: label, seam: seamZone, unit: e.unit, face: e.face, hoopsCut: e.h, meridiansCut: e.m, bands: K, side: Math.ceil(e.h / 2), head: e.m, length: 0 };
      for (const parts of [['dome', us[0].sh], ...(us[0].stem ? [['stem', us[0].stem]] : [])]) {
        const sh = parts[1], zi = sh.zones.findIndex((z) => z.id === e.zone);
        if (zi < 0) continue;
        for (let k = 0; k < K; k++) {
          const delta = cm + 1.5 * dia + 2 * dia * k;
          for (const line of contourLines(sh, zi, delta)) {
            const poly = new Poly(line.pts, line.nrm, line.closed), base = { set: 'trim', face: sh.face, dia, dir: seamZone ? 'seam' : 'edge', zone: label, unit: e.unit };
            row.length += poly.L;
            if (line.closed) ringPieces(base, poly, k); else runPieces(base, poly, 0, poly.L);
          }
        }
      }
      layout.trim.push(row);
    }
    if (layout.trim.length) remarks.push({ code: unitList.length > 1 ? 'trim.rule.free.seam' : 'trim.rule.free', vars: {} });
  }
  /** the lines on the hoop face at clearance `delta` from the edge of zone zi: marching on a grid (walk) of the clearance, cut where it is `delta` */
  function contourLines(sh, zi, delta) {
    const NU = CO ? 80 : 200, NS = sh.part === 'stem' ? 24 : CO ? 40 : 100;
    const nodesU = sh.unit.uNodes(NU), nodesS = Array.from({ length: NS + 1 }, (_, j) => sh.s0 + ((1 - sh.s0) * j) / NS);
    const cache = new Float64Array((nodesU.length - 1) * (NS + 1));
    const zone = sh.zones[zi], one = { zones: [zone], Xm: sh.Xm }, cf = clearFn(one);
    for (let i = 0; i < nodesU.length - 1; i++) for (let j = 0; j <= NS; j++) { const c = cf(nodesU[i], nodesS[j]).c; cache[i * (NS + 1) + j] = Number.isFinite(c) ? c : 1e9 * Math.sign(c); }
    const nu = nodesU.length - 1;
    const keep = (u, s) => {   // bilinear on the cache: the zero line of (clearance - delta) follows the cell's interpolation
      const uu = wrap1(u) * nu, i0 = Math.min(nu - 1, Math.floor(uu)), fu = uu - i0, i1 = (i0 + 1) % nu;
      const ss = clamp((s - sh.s0) / (1 - sh.s0), 0, 1) * NS, j0 = Math.min(NS - 1, Math.floor(ss)), fs = ss - j0;
      const g = (i, j) => cache[i * (NS + 1) + j];
      return (1 - fu) * ((1 - fs) * g(i0, j0) + fs * g(i0, j0 + 1)) + fu * ((1 - fs) * g(i1, j0) + fs * g(i1, j0 + 1)) - delta;
    };
    const dom = walk(nodesU, nodesS, keep, true);
    const next = new Map(), has = new Set();
    for (let k = 0; k < dom.boundary.length; k += 2) { const a = dom.boundary[k], b = dom.boundary[k + 1]; if (a >= dom.ngrid && b >= dom.ngrid) { next.set(a, b); has.add(b); } }
    const lines = [], used = new Set();
    const make = (ids, closed) => {
      const pts = [], nrm = [];
      for (const id of ids) { const u = dom.VU[id], s = dom.VS[id]; pts.push(sh.Xh(u, s, [0, 0, 0])); nrm.push(sh.Nrm(u, s)); }
      if (pts.length >= 2) lines.push({ pts, nrm, closed });
    };
    for (const a of next.keys()) {
      if (used.has(a) || has.has(a)) continue;
      const ids = [a]; used.add(a); let c = a;
      while (next.has(c) && !used.has(next.get(c))) { c = next.get(c); ids.push(c); used.add(c); }
      if (next.has(c) && next.get(c) === a) make(ids, true); else make(ids, false);
    }
    for (const a of next.keys()) {
      if (used.has(a)) continue;
      const ids = [a]; used.add(a); let c = a;
      while (next.has(c) && !used.has(next.get(c))) { c = next.get(c); ids.push(c); used.add(c); }
      make(ids, true);
    }
    return lines.filter((l) => l.pts.length >= 3);
  }

  // ================================================================= ring beam cage, ties, dowels
  const fw = d.footingWidth, depth = d.footingDepth, ce = d.coverEarth;
  const cageRings = [];   // { name, curve(u) -> { c: [x, y], nu: [vx, vy], tan }, arcs (or null), unit }
  const baseCurves = [];
  if (!torus) {
    unitList.forEach((unit, ui) => {
      const part = unit.hs > 0 ? 'stem' : 'dome', surf = unit.surface(part), T0 = d.shell + d.thicken;
      const OF = offsetSurface(surf, () => tf), OC = offsetSurface(surf, () => tf + T0), pO = [0, 0, 0], pI = [0, 0, 0];
      const at = (u) => { OF.X(u, 0, pO); OC.X(u, 0, pI); const n = surf.N(u, 0), nn = Math.hypot(n[0], n[1]) || 1; return { c: [(pO[0] + pI[0]) / 2, (pO[1] + pI[1]) / 2], nu: [n[0] / nn, n[1] / nn] }; };
      const arcs = keptArcs(unit, unitList.filter((o) => o !== unit), 360);
      baseCurves.push({ unit, ui, at, arcs, surf, part });
    });
  }
  const ringOut = { ring: null, ties: null, dowels: null };
  function cageFor(rcfg) {
    // rcfg: { at(u) → { c: [x, y], nu: [x, y] }, uList, ui, label }
  }
  void cageFor;
  const hasRing = v.ringCount >= 4 && v.ringDia > 0;
  const tieDia = v.tieDia > 0 && v.tieSpacing > 0 ? v.tieDia : 0;
  let cagePos = null, cageDims = null;
  if (hasRing) {
    const inset = ce + tieDia + v.ringDia / 2, w = fw - 2 * inset, h = depth - 2 * inset;
    if (w <= 0 || h <= 0) remarks.push({ code: 'ring.small', vars: { need: Math.round(2 * (ce + tieDia) + 3 * v.ringDia), width: fw, depth } });
    else {
      const pos = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], rest = v.ringCount - 4;
      const edges = [{ p: [-w / 2, 0], q: [w / 2, 0], l: w }, { p: [w / 2, 0], q: [w / 2, h], l: h }, { p: [w / 2, h], q: [-w / 2, h], l: w }, { p: [-w / 2, h], q: [-w / 2, 0], l: h }];
      const per = 2 * (w + h), give = edges.map((e) => Math.floor((rest * e.l) / per)); let left = rest - give.reduce((s, x) => s + x, 0);
      const order = edges.map((e, i) => i).sort((x, y) => edges[y].l - edges[x].l); for (let i = 0; left > 0; i = (i + 1) % 4, left--) give[order[i]]++;
      edges.forEach((e, i) => { for (let k = 1; k <= give[i]; k++) { const u = k / (give[i] + 1); pos.push([e.p[0] + u * (e.q[0] - e.p[0]), e.p[1] + u * (e.q[1] - e.p[1])]); } });
      cagePos = pos; cageDims = { w, h, inset };
    }
  }
  /** Poly of a bar of the ring beam along a base curve: the curve's mid line offset by x across the beam, at height z; the arc range (u0, u1), or a full ring */
  function cageCurve(bc, x, z, u0, u1, full, flip = 1) {
    const N = 720, pts = [], nrm = [];
    const nodes = []; if (full) { for (let i = 0; i < N; i++) nodes.push(i / N); } else { const nn = Math.max(8, Math.ceil((u1 - u0) * N)); for (let i = 0; i <= nn; i++) nodes.push(u0 + ((u1 - u0) * i) / nn); }
    for (const u of nodes) { const q = bc.at(wrap1(u)); pts.push([q.c[0] + x * q.nu[0], q.c[1] + x * q.nu[1], z]); nrm.push([flip * q.nu[0], flip * q.nu[1], 0]); }
    return new Poly(pts, nrm, full);
  }
  if (!torus) {
    const ringLayouts = [];
    for (const bc of baseCurves) {
      const full = !bc.arcs, arcList = full ? [{ u0: 0, u1: 1 }] : bc.arcs;
      const info = { unit: bc.ui, arcs: full ? 0 : arcList.length, ties: 0, dowels: 0 };
      if (cagePos) {
        cagePos.forEach(([x, zz], k) => {
          const z = -depth + cageDims.inset + zz;
          for (const arc of arcList) {
            const base = { set: 'ringbeam', face: 'm', dia: v.ringDia, unit: bc.ui };
            if (full) { ringPieces(base, cageCurve(bc, x, z, 0, 1, true), k); continue; }
            // DOME.13: a hook at the end of a ring beam arc turns into the beam's core: the arcs run counter-clockwise, so with the outward normal a hook turns UP (left of travel);
            // a bar in the upper half of the beam is given the inward normal so that its hook turns DOWN
            const poly = cageCurve(bc, x, z, arc.u0, arc.u1, false, z > -depth / 2 + 1e-6 ? -1 : 1), a0 = Math.min(ce, poly.L / 3), a1 = poly.L - a0;
            if (a1 > a0) runPieces(base, poly, a0, a1);
          }
        });
      }
      if (cagePos && tieDia) {
        const ta = fw - 2 * ce - tieDia, tb2 = depth - 2 * ce - tieDia, z0 = -depth + ce + tieDia / 2, z1 = -ce - tieDia / 2;
        for (const arc of arcList) {
          const mid = cageCurve(bc, 0, 0, arc.u0, arc.u1, full), L = mid.L, a0 = full ? 0 : Math.min(ce, L / 3), a1 = full ? L : L - a0;
          const nt = Math.max(1, Math.ceil((a1 - a0) / v.tieSpacing - 1e-9)) + (full ? 0 : 1), step = full ? L / nt : (a1 - a0) / (nt - 1 || 1);
          for (let i = 0; i < nt; i++) {
            const a = full ? (i + 0.5) * step : a0 + i * step, q = mid.at(a), nu = [q.n[0], q.n[1], 0];
            const c = (x, z) => [q.p[0] + x * nu[0], q.p[1] + x * nu[1], z];
            const path = [c(-ta / 2, z0), c(ta / 2, z0), c(ta / 2, z1), c(-ta / 2, z1)];
            pieces.push({ set: 'ties', face: 'm', dia: tieDia, shape: 'tie', len: 2 * (ta + tb2), radius: null, lap: 0, legs: [ta, tb2], closed: true, path: () => path, unit: bc.ui });
            info.ties++;
          }
        }
      }
      if (v.dowelDia > 0 && v.dowelSpacing > 0 && (v.dowelFoot > 0 || v.dowelUp > 0)) {
        const zb = -depth + ce + v.dowelDia / 2, vert = -zb;
        if (v.dowelFoot > fw - 2 * ce) remarks.push({ code: 'dowel.foot', vars: { foot: Math.round(v.dowelFoot), room: Math.round(fw - 2 * ce) } });
        const sheet = unitState.find((x) => x.ui === bc.ui && x.face === faceList[0]);
        for (const arc of arcList) {
          const mid = cageCurve(bc, 0, 0, arc.u0, arc.u1, full), L = mid.L, a0 = full ? 0 : Math.min(ce, L / 3), a1 = full ? L : L - a0;
          const nd = Math.max(1, Math.ceil((a1 - a0) / v.dowelSpacing - 1e-9)) + (full ? 0 : 1), step = full ? L / nd : (a1 - a0) / (nd - 1 || 1);
          for (let i = 0; i < nd; i++) {
            const a = full ? (i + 0.5) * step : a0 + i * step, q = mid.at(a), nu = unit3([q.n[0], q.n[1], 0]);
            const uPar = wrap1(uOf(bc, q.p));
            // blocked at a door: the opening zones' clearance at the base
            if (sheet && sheet.sh.zones.some((zn, zi) => zn.id !== 'seam' && sheet.sh.zones[zi].f(uPar, 0) < cm + 50)) { info.skipped = (info.skipped || 0) + 1; continue; }
            const dir = bc.unit.hs > 0 ? [0, 0, 1] : (() => { const A1 = sheet.sh.Xm(uPar, sheet.sh.s0, [0, 0, 0]), B1 = sheet.sh.Xm(uPar, sheet.sh.s0 + 1e-5, [0, 0, 0]); return unit3(sub3(B1, A1)); })();
            const P0 = [q.p[0], q.p[1], 0];
            const path = [add3([P0[0], P0[1], zb], mul3(nu, -v.dowelFoot)), [P0[0], P0[1], zb], P0, add3(P0, mul3(dir, v.dowelUp))];
            pieces.push({ set: 'dowels', face: 'm', dia: v.dowelDia, shape: 'dowel', len: v.dowelFoot + vert + v.dowelUp, radius: null, lap: 0, legs: [v.dowelFoot, vert, v.dowelUp], closed: false, path: () => path, unit: bc.ui });
            info.dowels++;
          }
        }
      }
      ringLayouts.push(info);
    }
    if (cagePos) layout.ring = { count: v.ringCount, dia: v.ringDia, width: cageDims.w, height: cageDims.h, positions: cagePos, curves: ringLayouts.length };
    layout.cages = ringLayouts;
    layout.ties = tieDia ? { count: ringLayouts.reduce((s, x) => s + x.ties, 0), dia: tieDia, spacing: v.tieSpacing, legs: [fw - 2 * ce - tieDia, depth - 2 * ce - tieDia] } : null;
    layout.dowels = v.dowelDia > 0 && v.dowelSpacing > 0 && (v.dowelFoot > 0 || v.dowelUp > 0) ? { count: ringLayouts.reduce((s, x) => s + x.dowels, 0), dia: v.dowelDia, spacing: v.dowelSpacing, skipped: ringLayouts.reduce((s, x) => s + (x.skipped || 0), 0), legs: [v.dowelFoot, depth - ce - v.dowelDia / 2, v.dowelUp] } : null;
    if (layout.dowels && layout.dowels.skipped) remarks.push({ code: 'dowel.door', vars: { n: layout.dowels.skipped } });
  }
  /** the u of the base curve nearest to a plan point (for the opening test at a dowel) */
  function uOf(bc, p) {
    let best = 0, bd = Infinity; const N = 360;
    for (let i = 0; i < N; i++) { const q = bc.at(i / N), dd = (q.c[0] - p[0]) ** 2 + (q.c[1] - p[1]) ** 2; if (dd < bd) { bd = dd; best = i / N; } }
    let lo = best - 1 / N, hi = best + 1 / N;
    for (let k = 0; k < 30; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3, a = bc.at(wrap1(m1)), b = bc.at(wrap1(m2)); if ((a.c[0] - p[0]) ** 2 + (a.c[1] - p[1]) ** 2 < (b.c[0] - p[0]) ** 2 + (b.c[1] - p[1]) ** 2) hi = m2; else lo = m1; }
    return (lo + hi) / 2;
  }

  // ================================================================= the ring (torus)
  if (torus) torusBars();
  function torusBars() {
    const m = built.layout.meridian, M = built.metrics, a = d.diameter / 2, A2 = m.A, hs = d.stem, tb = d.shell + d.thicken, T = (z) => d.shell + d.thicken * (1 - clamp(z / d.height, 0, 1));
    const NB = 400;
const circle = (r, z, th0, span, closed) => { const n = Math.max(8, Math.ceil(span / (3 * DEG))), p = [], nn = [], tube = (q) => { const o = q; void o; }; for (let k = 0; k <= (closed ? n - 1 : n); k++) { const th = th0 + (span * k) / n; p.push([r * Math.cos(th), r * Math.sin(th), z]); nn.push([Math.cos(th), Math.sin(th), 0]); } void tube; return { p, nn }; };
const zones = kept.map((o) => ({ ac: (o.a0 + o.a1) / 2, half: (o.a1 - o.a0) / 2, zlo: o.sill - cm, zhi: o.head + cm, n: o.n, op: o, hf: (z) => halfAt(o, z) }));   // 0.12 DOME.34 (ring2): hf(z) = the half angle the opening spans at the height z (an arch narrows over its springing)
const marg = (r) => Math.asin(Math.min(1, cm / Math.max(r, cm)));
    // 0.12.1 (finish): a ring with an opening (layout.torus.part). The bars run over the swept part only, a cover short of each end plane (the same angular margin as an opening's); the gap
    // is one more "zone" that holds the whole height of the tube. A rounded end (half dome) or an end wall is NOT laid out here: it stays counted (remark part.ends).
    const part = d.torusOpen > 0 && built.layout.torus && built.layout.torus.part && !built.layout.torus.part.full ? built.layout.torus.part : null;
    const partLo = part ? part.t0 + part.wallSweep : 0, partHi = part ? part.t1 - part.wallSweep : 0;
    if (part) zones.push({ ac: (partHi + partLo + TAU) / 2, half: (partLo + TAU - partHi) / 2, zlo: -1e12, zhi: 1e12, n: -1, part: true, hf: () => (partLo + TAU - partHi) / 2 });
    const gapZone = part ? zones[zones.length - 1] : null;
    const inGap = (th, r) => !!gapZone && Math.abs(((th - gapZone.ac + 3 * Math.PI + 2 * TAU) % TAU) - Math.PI) < gapZone.half + marg(r);
    const rMinTube = Math.min(...built.layout.torus.innerIn ? built.layout.torus.innerIn.map((q) => q[0]) : [m.rcirc]);
    if (part) remarks.push({ code: 'part.ends', vars: { ends: d.torusEnds || 'dome' } });
    layout.torus = { tubeCentre: m.rcirc, width: d.torusWidth, part: part ? { from: partLo, to: partHi, ends: d.torusEnds || 'dome' } : null };
    for (const face of faceList) {
      const hoopOff = face === 'o' ? () => tf + cm + dia / 2 : face === 'i' ? (z) => tf + T(z) - cm - dia / 2 : (z) => tf + T(z) / 2 - dia / 2;
      const merOff = face === 'o' ? () => tf + cm + 1.5 * dia : face === 'i' ? (z) => tf + T(z) - cm - 1.5 * dia : (z) => tf + T(z) / 2 + dia / 2;
      const curve = (off) => offsetCurve(m, off, NB).map(([r, z], i) => ({ r, z: z + hs, s: i / NB })).filter((q) => q.z >= hs - 1e-9);
      const Ch = curve(hoopOff), Cm = curve(merOff);
      const arcsOf = (C) => { const arc = [0]; for (let i = 1; i < C.length; i++) arc.push(arc[i - 1] + Math.hypot(C[i].r - C[i - 1].r, C[i].z - C[i - 1].z)); return arc; };
      const ah = arcsOf(Ch), am = arcsOf(Cm), Lh = ah[ah.length - 1], Lm = am[am.length - 1];
      const at = (C, arc, x) => { let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arc[mid] <= x) lo = mid; else hi = mid; } const w = (x - arc[lo]) / ((arc[hi] - arc[lo]) || 1); return { r: C[lo].r + w * (C[hi].r - C[lo].r), z: C[lo].z + w * (C[hi].z - C[lo].z), s: C[lo].s + w * (C[hi].s - C[lo].s) }; };
      // the openings are cut in the outer half only: rows [a0, a1], sill, head
      // ---- hoops round the axis: equal steps of arc along the tube's section from outer base to inner base
      const nh = Math.max(1, Math.ceil(Lh / sp - 1e-9)), hoopSp = Lh / nh;
      let cutH = new Map(); const cutM = new Map();   // DOME.13: bars cut per opening (hoops, bars over the tube), for the trim bars
      for (let k = 0; k < nh; k++) {
        const q = at(Ch, ah, ((k + 0.5) * Lh) / nh), r = q.r, z = q.z;
        // the circle's normal: the tube's normal at s
        const pn = m.point(q.s), nr = pn.nr, nz = pn.nz;
        const gaps = zones.filter((zn) => z >= zn.zlo && z <= zn.zhi && (zn.part || q.s < 0.5 + 1e-9)).map((zn) => { const mg = marg(r); const hz = zn.hf(z); return [wrap1((zn.ac - hz - mg) / TAU) * TAU, hz * 2 + 2 * mg, zn.n]; });
        const base = { set: 'hoops', face, dia, k };
        const mk = (th0, span, closed) => { const c = circle(r, z, th0, span, closed); return new Poly(c.p.map((x) => x), c.p.map((x, i) => [nr * c.nn[i][0], nr * c.nn[i][1], nz]), closed); };
        if (!gaps.length) { ringPieces(base, mk(0, TAU, true), k); continue; }
        for (const g of gaps) cutH.set(g[2], (cutH.get(g[2]) || 0) + 1);
        const iv = []; for (const [g0, w] of gaps) { if (g0 + w > TAU) { iv.push([g0, TAU], [0, g0 + w - TAU]); } else iv.push([g0, g0 + w]); }
        iv.sort((x, y) => x[0] - y[0]); const merged = []; for (const x of iv) { const l = merged[merged.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push([...x]); }
        for (let i = 0; i < merged.length; i++) { const from = merged[i][1], to = i + 1 < merged.length ? merged[i + 1][0] : merged[0][0] + TAU; if (to - from > 1e-9) { const poly = mk(from, to - from, false); runPieces(base, poly, 0, poly.L); } }
      }
      layout.faces.push({ face, hoops: nh, hoopArc: Lh, hoopSpacing: hoopSp, meridians: 0, stages: 0, ringRadius: m.rcirc, stem: null });
      hoopMax = Math.max(hoopMax, hoopSp);
      // ---- bars over the tube: outer base to inner base, spacing on the outer base circle, ended in turn on the inner side where the spacing falls to half
      const rb = Cm[0].r;
      let n0 = Math.max(4, Math.ceil((TAU * rb) / sp - 1e-9)), J = 0; while (Math.ceil(n0 / 2 ** J) > 8) J++;
      n0 = Math.ceil(n0 / 2 ** J) * 2 ** J;
      const ends = new Array(n0).fill(Lm);
      let cnt = n0;
      for (let stage = 0; cnt > 8 && stage < 20; stage++) {
        // the arc at which 2 pi r / cnt first falls below sp / 2 (r falls along the section toward the inner base)
        let hitArc = Lm; for (let i = 0; i < Cm.length; i++) if ((TAU * Cm[i].r) / cnt < sp / 2) { hitArc = am[i]; break; }
        const next = Math.ceil(cnt / 2);
        for (let i = 0; i < n0; i++) if (ends[i] === Lm && i % (n0 / cnt) === 0 && (i / (n0 / cnt)) % 2 === 1) ends[i] = hitArc;
        cnt = next;
        if (hitArc >= Lm) break;
      }
      for (let i = 0; i < n0; i++) {
        const th = (TAU * (i + 0.5)) / n0, e = Math.min(ends[i], Lm), NS = 160, pts = [], nrm = [];
        if (part && inGap(th, rMinTube)) continue;
        // bars are in the vertical plane at th: the tube's section; the opening zones cut them where they cross the outer half
        const f = (x) => { const q = at(Cm, am, x), pn = m.point(q.s), zi = zones.findIndex((zn) => q.s < 0.5 + 1e-9 && q.z >= zn.zlo && q.z <= zn.zhi && Math.abs(((th - zn.ac + 3 * Math.PI) % TAU) - Math.PI) < zn.hf(q.z) + marg(q.r)), ok = zi < 0; return { p: [q.r * Math.cos(th), q.r * Math.sin(th), q.z], n: [pn.nr * Math.cos(th), pn.nr * Math.sin(th), pn.nz], ok, z: ok ? -1 : zi }; };
        const ts = Array.from({ length: NS + 1 }, (_, j) => (e * j) / NS);
        const r = buildRuns(ts, f, false);
        for (const zi of r.zones) cutM.set(zones[zi].n, (cutM.get(zones[zi].n) || 0) + 1);
        void pts; void nrm;
        const base = { set: 'meridians', face, dia };
        if (r.full) { const poly = new Poly(r.pts, r.nrm, false); runPieces(base, poly, 0, poly.L); } else for (const run of r.runs) { if (run.pts.length < 2) continue; const poly = new Poly(run.pts, run.nrm, false); runPieces(base, poly, 0, poly.L); }
      }
      layout.faces[layout.faces.length - 1].meridians = n0; layout.faces[layout.faces.length - 1].stages = J;
      merMax = Math.max(merMax, (TAU * rb) / n0);
      // ---- stem walls on both sides
      if (hs > 0) {
        const tmid = tf + tb / 2;
        const rWall = (side) => (side > 0 ? a - tf - tb / 2 : a - 2 * A2 + tf + tb / 2);
        for (const side of [1, -1]) {
          const rm = rWall(side), off = (dir, kind) => (face === 'o' ? tf + cm + (kind === 'h' ? dia / 2 : 1.5 * dia) : face === 'i' ? tf + tb - cm - (kind === 'h' ? dia / 2 : 1.5 * dia) : tmid + (kind === 'h' ? -dia / 2 : dia / 2));
          const rH = side > 0 ? a - off(1, 'h') : a - 2 * A2 + off(1, 'h'), rV = side > 0 ? a - off(1, 'v') : a - 2 * A2 + off(1, 'v');
          void rm;
          const nHz = Math.max(1, Math.ceil(hs / sp - 1e-9)), nv = Math.max(4, Math.ceil((TAU * rV) / sp - 1e-9));
          for (let k = 0; k < nHz; k++) {
            const z = ((k + 0.5) * hs) / nHz, c = circle(rH, z, 0, TAU, true);
            const gaps = side > 0 ? zones.filter((zn) => z >= zn.zlo && z <= zn.zhi) : zones.filter((zn) => zn.part);
            for (const zn of gaps) cutH.set(zn.n, (cutH.get(zn.n) || 0) + 1);
            const base = { set: 'stem', face, dia, dir: 'h' };
            if (!gaps.length) ringPieces(base, new Poly(c.p, c.nn, true), k);
            else { const iv = []; for (const zn of gaps) { const mg = marg(rH), hz = zn.hf(z), g0 = wrap1((zn.ac - hz - mg) / TAU) * TAU, w = 2 * (hz + mg); if (g0 + w > TAU) { iv.push([g0, TAU], [0, g0 + w - TAU]); } else iv.push([g0, g0 + w]); } iv.sort((x, y) => x[0] - y[0]); const merged = []; for (const x of iv) { const l = merged[merged.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push([...x]); } for (let i = 0; i < merged.length; i++) { const from = merged[i][1], to = i + 1 < merged.length ? merged[i + 1][0] : merged[0][0] + TAU; if (to - from > 1e-9) { const cc = circle(rH, z, from, to - from, false); const poly = new Poly(cc.p, cc.nn, false); runPieces(base, poly, 0, poly.L); } } }
          }
          for (let i = 0; i < nv; i++) {
            const th = (TAU * (i + 0.5)) / nv;
            if (part && inGap(th, rV)) continue;
            if (side > 0 && zones.some((zn) => zn.zlo <= hs && Math.abs(((th - zn.ac + 3 * Math.PI) % TAU) - Math.PI) < zn.half + marg(rV))) {
              // cut by an opening: the part above the head (stops a cover short)
              const zn = zones.find((x) => Math.abs(((th - x.ac + 3 * Math.PI) % TAU) - Math.PI) < x.half + marg(rV));
              cutM.set(zn.n, (cutM.get(zn.n) || 0) + 1);
              const zTop = Math.min(hs, zn.zlo > 0 ? zn.zlo : 0);
              if (zn.zhi >= hs) continue;
              if (zTop > 1) { const poly = new Poly([[rV * Math.cos(th), rV * Math.sin(th), 0], [rV * Math.cos(th), rV * Math.sin(th), zTop]], [[Math.cos(th), Math.sin(th), 0], [Math.cos(th), Math.sin(th), 0]]); runPieces({ set: 'stem', face, dia, dir: 'v' }, poly, 0, poly.L); }
              continue;
            }
            const poly = new Poly([[rV * Math.cos(th), rV * Math.sin(th), 0], [rV * Math.cos(th), rV * Math.sin(th), hs]], [[Math.cos(th), Math.sin(th), 0], [Math.cos(th), Math.sin(th), 0]]);
            runPieces({ set: 'stem', face, dia, dir: 'v' }, poly, 0, poly.L);
          }
        }
        layout.faces[layout.faces.length - 1].stem = { verticals: Math.ceil((TAU * (a - tf - tb / 2)) / sp) + Math.ceil((TAU * (a - 2 * A2 + tf + tb / 2)) / sp), horizontals: 2 * Math.max(1, Math.ceil(hs / sp - 1e-9)), spacingH: hs / Math.max(1, Math.ceil(hs / sp - 1e-9)) };
      }
      // ---- 0.12 DOME.34: the bars of each rounded end (half a dome, d.torusEnds 'dome'): hoops, meridian bars, stem rings and verticals on the end's own axis. An end with a porch has arches cut
      // through its shell: not laid out (remark part.endporch). They go to endPieces, not to the schedule.
      if (part && (d.torusEnds || 'dome') === 'dome') {
        const n0p = pieces.length, ef = endFigures(d, m, face, sp, dia, cm), frames = (built.layout.torus.part && built.layout.torus.part.endFrames) || [];
        frames.forEach((fr, ei) => {
          if (fr.porch) { if (face === faceList[0]) remarks.push({ code: 'part.endporch', vars: { n: ei + 1 } }); return; }
          const [cx, cy] = fr.at, a0 = fr.a0, a1 = fr.a1, arc = (r, z, nr, nz, mg) => { const span = a1 - a0 - 2 * mg, n = Math.max(6, Math.ceil(span / (3 * DEG))), p = [], nn = []; for (let k = 0; k <= n; k++) { const th = a0 + mg + (span * k) / n; p.push([cx + r * Math.cos(th), cy + r * Math.sin(th), z]); nn.push([nr * Math.cos(th), nr * Math.sin(th), nz]); } return new Poly(p, nn, false); };
          const before = pieces.length;
          for (const h of ef.hoops) { const pn = m.point(h.s), poly = arc(h.r, h.z, pn.nr, pn.nz, Math.asin(Math.min(1, cm / Math.max(h.r, cm)))); runPieces({ set: 'hoops', face, dia, end: ei + 1 }, poly, 0, poly.L); }
          for (let i = 0; i < ef.meridians.n0; i++) {
            const phi = a0 + (Math.PI * (i + 0.5)) / ef.meridians.n0, e = ef.meridians.ends[i], NS = 80, pts = [], nrm = [];
            for (let j = 0; j <= NS; j++) { const q = (function () { const x = (e * j) / NS; let lo = 0, hi = ef.km; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ef.am[mid] <= x) lo = mid; else hi = mid; } const w = (x - ef.am[lo]) / ((ef.am[hi] - ef.am[lo]) || 1), C = ef.Cm; return { r: C[lo].r + w * (C[hi].r - C[lo].r), z: C[lo].z + w * (C[hi].z - C[lo].z), s: C[lo].s + w * (C[hi].s - C[lo].s) }; })(), pn = m.point(q.s), rr = q.r - m.rcirc; pts.push([cx + rr * Math.cos(phi), cy + rr * Math.sin(phi), q.z]); nrm.push([pn.nr * Math.cos(phi), pn.nr * Math.sin(phi), pn.nz]); }
            const poly = new Poly(pts, nrm, false); runPieces({ set: 'meridians', face, dia, end: ei + 1 }, poly, 0, poly.L);
          }
          if (ef.stem) {
            for (const h of ef.stem.horizontals) { const poly = arc(h.r, h.z, 1, 0, Math.asin(Math.min(1, cm / Math.max(h.r, cm)))); runPieces({ set: 'stem', face, dia, dir: 'h', end: ei + 1 }, poly, 0, poly.L); }
            for (let i = 0; i < ef.stem.verticals.n; i++) { const phi = a0 + (Math.PI * (i + 0.5)) / ef.stem.verticals.n, r = ef.stem.verticals.r, poly = new Poly([[cx + r * Math.cos(phi), cy + r * Math.sin(phi), 0], [cx + r * Math.cos(phi), cy + r * Math.sin(phi), hs]], [[Math.cos(phi), Math.sin(phi), 0], [Math.cos(phi), Math.sin(phi), 0]]); runPieces({ set: 'stem', face, dia, dir: 'v', end: ei + 1 }, poly, 0, poly.L); }
          }
          endCounts.push({ end: ei + 1, face, ...ef.counts, pieces: pieces.length - before });
        });
        endPieces.push(...pieces.slice(n0p));   // 0.12 DOME.34 (ring2): they STAY in `pieces`, so the schedule holds them (the first pass kept them apart); endPieces only remembers which they are
      }
      // ---- 0.12 DOME.34 (ring2): the FLAT END WALLS (d.torusEnds 'wall'): a mat of horizontal and vertical bars in the wall's own plane on each face (one mat in the middle with one mat), a cover short
      // of the shell's inside face and of the wall's base, cut by an opening in the wall (`end: n`) with the same trim rule as the shell's openings (half the cut horizontal bars along each side, the
      // cut vertical bars as bars over the head (an arch: following it) and, for a window, under the sill). Counted in the schedule.
      if (part && d.torusEnds === 'wall') {
        const wfs = (built.layout.torus.part && built.layout.torus.part.wallFrames) || [];
        for (const wf of wfs) {
          const { f, T, sec, opening: op } = wf, eH = face === 'o' ? -(cm + dia / 2) : face === 'i' ? -T + cm + dia / 2 : -T / 2 + dia / 2, eV = face === 'o' ? -(cm + 1.5 * dia) : face === 'i' ? -T + cm + 1.5 * dia : -T / 2 - dia / 2;
          const P = (u, e, z) => [f.cx + u * f.nx + e * f.ex, f.cy + u * f.ny + e * f.ey, z], nrmv = [face === 'i' ? -f.ex : f.ex, face === 'i' ? -f.ey : f.ey, 0];
          const uAt = (z) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < sec.length; i++) { const p = sec[i], q = sec[(i + 1) % sec.length]; if ((p[1] <= z && q[1] > z) || (q[1] <= z && p[1] > z)) { const u = p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]); lo = Math.min(lo, u); hi = Math.max(hi, u); } } return hi < lo ? null : [lo, hi]; };
          const zAt = (u) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < sec.length; i++) { const p = sec[i], q = sec[(i + 1) % sec.length]; if ((p[0] <= u && q[0] > u) || (q[0] <= u && p[0] > u)) { const z = p[1] + ((u - p[0]) / (q[0] - p[0])) * (q[1] - p[1]); lo = Math.min(lo, z); hi = Math.max(hi, z); } } return hi < lo ? null : [lo, hi]; };
          let zTop = 0, uMax = 0; for (const q of sec) { zTop = Math.max(zTop, q[1]); uMax = Math.max(uMax, Math.abs(q[0])); }
          const pr = op ? profile({ width: op.width, sill: op.sill, head: op.head, headKind: op.headKind, rise: op.rise }) : null;
          // the hole's half width at height z (with a cover round it); -1 when z is outside it
          const holeHalf = (z) => { if (!pr) return -1; if (z < (op.sill > 0 ? op.sill - cm : -1) || z > pr.head + cm) return -1; if (pr.arched && z > pr.zs) return z > pr.head ? cm : Math.sqrt(Math.max(0, pr.R * pr.R - (z - pr.zc) * (z - pr.zc))) + cm; return pr.hw + cm; };
          const holeTop = (t) => (!pr ? -1 : pr.top(Math.min(Math.abs(t), pr.hw)));   // the head's height at the lateral distance t from the opening's middle
          let cutH = 0, cutM = 0, nBars = 0;
          const put = (poly, set, extra) => { const before = pieces.length; runPieces({ set, face, dia, wall: wf.n, ...extra }, poly, 0, poly.L); nBars += pieces.length - before; };
          const nz = Math.max(1, Math.ceil((zTop - 2 * cm) / sp - 1e-9)), pz = (zTop - 2 * cm) / nz;
          for (let k = 0; k < nz; k++) {
            const z = cm + (k + 0.5) * pz, r = uAt(z); if (!r) continue;
            const a = r[0] + cm, b = r[1] - cm, hh = holeHalf(z), c0 = op ? op.off : 0;
            const spans = hh > 0 && c0 - hh < b && c0 + hh > a ? [[a, Math.min(b, c0 - hh)], [Math.max(a, c0 + hh), b]] : [[a, b]];
            if (hh > 0 && c0 - hh < b && c0 + hh > a) cutH++;
            for (const [u0, u1] of spans) if (u1 - u0 > 2 * dia) put(new Poly([P(u0, eH, z), P(u1, eH, z)], [nrmv, nrmv], false), 'wall', { dir: 'h' });
          }
          const nu = Math.max(1, Math.ceil((2 * uMax - 2 * cm) / sp - 1e-9)), pu = (2 * uMax - 2 * cm) / nu;
          for (let j = 0; j < nu; j++) {
            const u = -uMax + cm + (j + 0.5) * pu, zr = zAt(u); if (!zr) continue;
            const zb = Math.max(zr[0], 0) + cm, zt = zr[1] - cm, t = u - (op ? op.off : 0);
            let runs = [[zb, zt]];
            if (pr && Math.abs(t) < pr.hw + cm) {
              cutM++;
              const above = (Math.abs(t) <= pr.hw ? holeTop(t) : pr.zs) + cm, below = op.sill > 0 ? op.sill - cm : -1;
              runs = [];
              if (below > zb + 2 * dia) runs.push([zb, below]);
              if (zt > above + 2 * dia) runs.push([above, zt]);
            }
            for (const [z0, z1] of runs) if (z1 - z0 > 2 * dia) put(new Poly([P(u, eV, z0), P(u, eV, z1)], [nrmv, nrmv], false), 'wall', { dir: 'v' });
          }
          if (pr && (cutH || cutM)) {   // the trim bars: half the cut horizontal bars each side, the cut vertical bars over the head (and under a window's sill)
            const ext = lap > 0 ? lap : sp, sides = [Math.ceil(cutH / 2), Math.floor(cutH / 2)], z0t = Math.max(0, (op.sill > 0 ? op.sill : 0) - ext), z1t = Math.min(zTop - cm, (pr.arched ? pr.zs : pr.head) + ext);
            [-1, 1].forEach((sg, si) => { for (let k = 0; k < sides[si]; k++) { const u = op.off + sg * (pr.hw + cm + 1.5 * dia + 2 * dia * k); put(new Poly([P(u, eV, z0t), P(u, eV, z1t)], [nrmv, nrmv], false), 'trim', { dir: 'side', zone: op.n }); } });
            let headDone = 0;
            for (let k = 0; k < cutM; k++) {
              const off = cm + dia / 2 + 2 * dia * k;
              if (pr.arched) {
                const hp = pr.headPath(Math.max(12, Math.ceil(pr.hw / 60)), off), first = hp[0], last = hp[hp.length - 1];
                if (pr.zc + pr.R + off > zTop - cm) break;
                const pts2 = [P(op.off + first[0], eH, first[1] - ext), ...hp.map(([t, z]) => P(op.off + t, eH, z)), P(op.off + last[0], eH, last[1] - ext)];
                put(new Poly(pts2, pts2.map(() => nrmv), false), 'trim', { dir: 'head', zone: op.n }); headDone++;
              } else {
                const z = pr.head + off; if (z > zTop - cm) break;
                put(new Poly([P(op.off - pr.hw - cm - ext, eH, z), P(op.off + pr.hw + cm + ext, eH, z)], [nrmv, nrmv], false), 'trim', { dir: 'head', zone: op.n }); headDone++;
              }
            }
            if (op.sill > 0) for (let k = 0; k < Math.min(cutM, 4); k++) { const z = op.sill - cm - dia / 2 - 2 * dia * k; if (z < cm) break; put(new Poly([P(op.off - pr.hw - cm - ext, eH, z), P(op.off + pr.hw + cm + ext, eH, z)], [nrmv, nrmv], false), 'trim', { dir: 'sill', zone: op.n }); }
            layout.trim.push({ zone: op.n, face, hoopsCut: cutH, meridiansCut: cutM, side: cutH, head: headDone, ext, wall: wf.n });
          }
          wallCounts.push({ wall: wf.n, face, bars: nBars, h: nz, v: nu });
        }
      }
      // ---- DOME.13: trim bars at each opening, on the ring's outer face: the round dome's rule (the bars an opening cuts are replaced by an equal number of the same size:
      // half the hoops cut along each side, the bars cut over the tube as arcs over the head, every two bar sizes from a cover plus 1.5 sizes), each running one lap (or one spacing) past.
      for (const zn of zones) {
        if (zn.part) continue;
        const nh = cutH.get(zn.n) || 0, nm = cutM.get(zn.n) || 0;
        if (!nh && !nm) continue;
        const ext = lap > 0 ? lap : sp, tmid2 = tf + tb / 2, rVo = a - (face === 'o' ? tf + cm + 1.5 * dia : face === 'i' ? tf + tb - cm - 1.5 * dia : tmid2 + dia / 2);
        const outerTop = (() => { let zt = hs; for (const q of Cm) if (q.s <= 0.5 + 1e-9 && q.z > zt) zt = q.z; return zt; })();
        const zOf2 = (zq) => {   // the outer half of the section (stem wall below hs) at height zq: { r, nr, nz }
          if (zq <= hs) return { r: rVo, nr: 1, nz: 0 };
          let lo = 0; while (lo + 1 < Cm.length && Cm[lo + 1].s <= 0.5 + 1e-9 && Cm[lo + 1].z < zq) lo++;
          const hi = Math.min(Cm.length - 1, lo + 1), w = (zq - Cm[lo].z) / ((Cm[hi].z - Cm[lo].z) || 1), sq = Cm[lo].s + w * (Cm[hi].s - Cm[lo].s), pn = m.point(sq);
          return { r: Cm[lo].r + w * (Cm[hi].r - Cm[lo].r), nr: pn.nr, nz: pn.nz };
        };
        const zlo = Math.max(zn.zlo + cm - ext, 0), zhi = Math.min(zn.zhi - cm + ext, outerTop), r0 = zOf2((zlo + zhi) / 2).r, sides = [Math.ceil(nh / 2), Math.floor(nh / 2)];
        const baseS = { set: 'trim', face, dia, dir: 'side', zone: zn.n }, baseH = { set: 'trim', face, dia, dir: 'head', zone: zn.n };
        [-1, 1].forEach((sgn, si) => {
          for (let k = 0; k < sides[si]; k++) {
            const u = cm + 1.5 * dia + 2 * dia * k, th = zn.ac + sgn * (zn.half + Math.asin(Math.min(1, u / r0))), pts2 = [], nr2 = [], zTopS = isArch(zn.op) ? Math.min(zhi, profile(zn.op).zs + ext) : zhi, nst = Math.max(2, Math.ceil((zTopS - zlo) / 40));   // an arched head: the side bars stop at the springing (plus a lap), the head bars follow the arch
            for (let j = 0; j <= nst; j++) { const zq = zlo + ((zTopS - zlo) * j) / nst, q = zOf2(zq); pts2.push([q.r * Math.cos(th), q.r * Math.sin(th), zq]); nr2.push([q.nr * Math.cos(th), q.nr * Math.sin(th), q.nz]); }
            const poly = new Poly(pts2, nr2, false); runPieces(baseS, poly, 0, poly.L);
          }
        });
        let headDone = 0;
        for (let k = 0; k < nm; k++) {
          const zq = zn.zhi - cm + cm + dia / 2 + 2 * dia * k;
          if (zq > outerTop) { remarks.push({ code: 'trim.crown', vars: { n: zn.n } }); break; }
          if (isArch(zn.op)) {   // 0.12 DOME.34 (ring2): over an arched head the trim bar follows the arch (its concentric arc, a lap down each side), as the dome's trim bands follow the outline
            const pr = profile(zn.op), off = zq - zn.zhi + cm, hp = pr.headPath(Math.max(12, Math.ceil(pr.hw / 60)), off), tt = (t, z) => { const qq = zOf2(Math.min(z, outerTop)); return { qq, th: zn.ac + Math.asin(Math.max(-1, Math.min(1, t / qq.r))) }; };
            const ptsA = [], nrA = [], add = (t, z) => { const { qq, th } = tt(t, z); ptsA.push([qq.r * Math.cos(th), qq.r * Math.sin(th), z]); nrA.push([qq.nr * Math.cos(th), qq.nr * Math.sin(th), qq.nz]); };
            const first = hp[0], last = hp[hp.length - 1];
            add(first[0], first[1] - ext); for (const [t, z] of hp) add(t, z); add(last[0], last[1] - ext);
            if (pr.zc + pr.R + off > outerTop) { remarks.push({ code: 'trim.crown', vars: { n: zn.n } }); break; }
            const polyA = new Poly(ptsA, nrA, false); runPieces(baseH, polyA, 0, polyA.L); headDone++; continue;
          }
          const q = zOf2(zq), half = zn.half + Math.asin(Math.min(1, (cm + ext) / q.r)), th0 = zn.ac - half, span = 2 * half, nst = Math.max(8, Math.ceil(span / (3 * DEG))), pts2 = [], nr2 = [];
          for (let j = 0; j <= nst; j++) { const th = th0 + (span * j) / nst; pts2.push([q.r * Math.cos(th), q.r * Math.sin(th), zq]); nr2.push([q.nr * Math.cos(th), q.nr * Math.sin(th), q.nz]); }
          const poly = new Poly(pts2, nr2, false); runPieces(baseH, poly, 0, poly.L); headDone++;
        }
        layout.trim.push({ zone: zn.n, face, hoopsCut: nh, meridiansCut: nm, side: nh, head: headDone, ext });
      }
    }
    // ---- both ring beams: cage, ties, dowels (round curves at rc and rc2)
    const rcs = [{ rc: M.rc, label: 'outer' }, { rc: M.torus.inner.rc, label: 'inner' }];
    const ringInfo = [];
    // 0.12 DOME.34 (ring2): round a ROUNDED end the footing runs on: a quarter turn of the outer strip and a quarter turn of the inner strip about the end's own axis, meeting at the pole.
    // The cage, the ties and the dowels follow it (the first pass stopped them a cover short of the tube's end). endRound: partial ring, rounded ends (a porch end too: its footing runs round as well).
    const endRound = !!part && (d.torusEnds || 'dome') === 'dome', frs = endRound ? ((built.layout.torus.part && built.layout.torus.part.endFrames) || []) : [], R0t = m.rcirc;
    const quarter = (fr, label) => (label === 'outer' ? fr.outer : fr.inner);
    /** where the quarter of a strip meets the tube (joint) and where it ends at the pole: angles about the end's axis */
    const jointPole = (fr, label, endIx) => { const q = quarter(fr, label); const startEnd = endIx === 0; return (label === 'outer') === startEnd ? { joint: q[1], pole: q[0] } : { joint: q[0], pole: q[1] }; };
    const hoopRing = (base, r, z, k, label) => {
      if (endRound && frs.length === 2 && label) {
        const dd = Math.abs(r - R0t), mgp = dd > cm ? Math.asin(Math.min(1, cm / dd)) : 0, pts = [], nn = [];
        const arc = (cx, cy, rr, a, b, skip) => { const n = Math.max(6, Math.ceil(Math.abs(b - a) / (3 * DEG))); for (let q = skip ? 1 : 0; q <= n; q++) { const ang = a + ((b - a) * q) / n; pts.push([cx + rr * Math.cos(ang), cy + rr * Math.sin(ang), z]); nn.push([Math.cos(ang), Math.sin(ang), 0]); } };
        const e0 = jointPole(frs[0], label, 0), e1 = jointPole(frs[1], label, 1), dir = (e) => (e.pole > e.joint ? 1 : -1);
        arc(frs[0].at[0], frs[0].at[1], dd, e0.pole - dir(e0) * mgp, e0.joint, false);
        const c = circle(r, z, partLo, partHi - partLo, false); c.p.forEach((q, i) => { if (i > 0) { pts.push(q); nn.push(c.nn[i]); } });
        arc(frs[1].at[0], frs[1].at[1], dd, e1.joint, e1.pole - dir(e1) * mgp, true);
        const poly = new Poly(pts, nn, false); runPieces(base, poly, 0, poly.L); return;
      }
      if (part) { const mg = marg(r), span = partHi - partLo - 2 * mg; if (!(span > 0)) return; const c = circle(r, z, partLo + mg, span, false), poly = new Poly(c.p, c.nn, false); runPieces(base, poly, 0, poly.L); return; }   // an arc over the swept part, a cover short of each end
      const c = circle(r, z, 0, TAU, true); ringPieces(base, new Poly(c.p, c.nn, true), k);
    };
    if (cagePos) for (const { rc, label } of rcs) cagePos.forEach(([x, zz], k) => hoopRing({ set: 'ringbeam', face: 'm', dia: v.ringDia }, rc + x, -depth + cageDims.inset + zz, k, label));
    if (cagePos && tieDia) {
      const ta = fw - 2 * ce - tieDia, tb2 = depth - 2 * ce - tieDia, z0 = -depth + ce + tieDia / 2, z1 = -ce - tieDia / 2;
      for (const { rc } of rcs) { const nt = Math.ceil((TAU * rc) / v.tieSpacing - 1e-9); for (let i = 0; i < nt; i++) { const th = (TAU * (i + 0.5)) / nt; if (part && inGap(th, rc)) continue; const c = (x, z) => [(rc + x) * Math.cos(th), (rc + x) * Math.sin(th), z]; const path = [c(-ta / 2, z0), c(ta / 2, z0), c(ta / 2, z1), c(-ta / 2, z1)]; pieces.push({ set: 'ties', face: 'm', dia: tieDia, shape: 'tie', len: 2 * (ta + tb2), radius: null, lap: 0, legs: [ta, tb2], closed: true, path: () => path }); } }
      if (endRound && frs.length === 2) for (const { rc, label } of rcs) frs.forEach((fr, ei) => {   // 0.12 DOME.34 (ring2): ties round each rounded end, at the typed spacing along the quarter of the footing
        const dd = Math.abs(rc - R0t), e = jointPole(fr, label, ei), arcL = dd * Math.abs(e.pole - e.joint), nt = Math.max(1, Math.ceil(arcL / v.tieSpacing - 1e-9));
        for (let i = 0; i < nt; i++) { const ph = e.joint + ((e.pole - e.joint) * (i + 0.5)) / nt, nu = [Math.cos(ph), Math.sin(ph)], c = (x, z) => [fr.at[0] + (dd + x) * nu[0], fr.at[1] + (dd + x) * nu[1], z]; const path = [c(-ta / 2, z0), c(ta / 2, z0), c(ta / 2, z1), c(-ta / 2, z1)]; pieces.push({ set: 'ties', face: 'm', dia: tieDia, shape: 'tie', len: 2 * (ta + tb2), radius: null, lap: 0, legs: [ta, tb2], closed: true, path: () => path }); }
      });
    }
    let nDow = 0;
    if (v.dowelDia > 0 && v.dowelSpacing > 0 && (v.dowelFoot > 0 || v.dowelUp > 0)) {
      const zb = -depth + ce + v.dowelDia / 2, vert = -zb;
      if (v.dowelFoot > fw - 2 * ce) remarks.push({ code: 'dowel.foot', vars: { foot: Math.round(v.dowelFoot), room: Math.round(fw - 2 * ce) } });
      for (const { rc, label } of rcs) {
        const nd = Math.max(1, Math.ceil((TAU * rc) / v.dowelSpacing - 1e-9)), outer = label === 'outer';
        for (let i = 0; i < nd; i++) {
          const th = (TAU * (i + 0.5)) / nd, nu = [Math.cos(th), Math.sin(th), 0];
          if (part && inGap(th, rc)) continue;
          if (outer && zones.some((zn) => zn.zlo <= 0 && Math.abs(((th - zn.ac + 3 * Math.PI) % TAU) - Math.PI) < zn.half + marg(rc))) continue;
          const P0 = [rc * nu[0], rc * nu[1], 0], dir = hs > 0 ? [0, 0, 1] : (() => { const q = m.point(outer ? 0 : 1), q2 = m.point(outer ? 0.02 : 0.98), tn = unit3([(q2.r - q.r) * nu[0], (q2.r - q.r) * nu[1], q2.z - q.z]); return tn; })();
          const path = [add3([P0[0], P0[1], zb], mul3(nu, -v.dowelFoot)), [P0[0], P0[1], zb], P0, add3(P0, mul3(dir, v.dowelUp))];
          pieces.push({ set: 'dowels', face: 'm', dia: v.dowelDia, shape: 'dowel', len: v.dowelFoot + vert + v.dowelUp, radius: null, lap: 0, legs: [v.dowelFoot, vert, v.dowelUp], closed: false, path: () => path }); nDow++;
        }
      }
      // 0.12 DOME.34 (ring2): dowels round each rounded end along the quarter of the footing; none where a porch's arch stands on it (the arch's own opening reaches the floor)
      if (endRound && frs.length === 2) for (const { rc, label } of rcs) frs.forEach((fr, ei) => {
        const dd = Math.abs(rc - R0t), e = jointPole(fr, label, ei), outer = label === 'outer', nd = Math.max(1, Math.ceil((dd * Math.abs(e.pole - e.joint)) / v.dowelSpacing - 1e-9));
        for (let i = 0; i < nd; i++) {
          const ph = e.joint + ((e.pole - e.joint) * (i + 0.5)) / nd, nu = [Math.cos(ph), Math.sin(ph), 0], mgA = v.dowelDia / Math.max(dd, 1);
          if (fr.porch && (fr.arches || []).some((ar) => { const x = ((ph - ar.az + 3 * Math.PI) % TAU) - Math.PI; return Math.abs(x) < (ar.a1 - ar.a0) / 2 + mgA; })) continue;
          const P0 = [fr.at[0] + dd * nu[0], fr.at[1] + dd * nu[1], 0], foot = outer ? -1 : 1;
          const dir = hs > 0 ? [0, 0, 1] : (() => { const q = m.point(outer ? 0 : 1), q2 = m.point(outer ? 0.02 : 0.98), c = -Math.abs(q2.r - q.r); return unit3([c * nu[0], c * nu[1], q2.z - q.z]); })();
          const path = [add3([P0[0], P0[1], zb], mul3(nu, foot * v.dowelFoot)), [P0[0], P0[1], zb], P0, add3(P0, mul3(dir, v.dowelUp))];
          pieces.push({ set: 'dowels', face: 'm', dia: v.dowelDia, shape: 'dowel', len: v.dowelFoot + vert + v.dowelUp, radius: null, lap: 0, legs: [v.dowelFoot, vert, v.dowelUp], closed: false, path: () => path }); nDow++;
        }
      });
    }
    for (const r of rcs) ringInfo.push(r.label);
    if (cagePos) layout.ring = { count: v.ringCount, dia: v.ringDia, width: cageDims.w, height: cageDims.h, positions: cagePos, curves: 2 };
    layout.ties = tieDia ? { count: pieces.filter((p) => p.set === 'ties').length, dia: tieDia, spacing: v.tieSpacing, legs: [fw - 2 * ce - tieDia, depth - 2 * ce - tieDia] } : null;
    if (layout.trim.length) { remarks.push({ code: 'trim.rule', vars: {} }); remarks.push({ code: 'ring.trim', vars: {} }); }
    if (endRound && frs.length === 2) remarks.push({ code: 'part.endsin', vars: {} });   // 0.12 DOME.34 (ring2): say plainly that the totals include the ends
    layout.dowels = nDow ? { count: nDow, dia: v.dowelDia, spacing: v.dowelSpacing, skipped: 0, legs: [v.dowelFoot, depth - ce - v.dowelDia / 2, v.dowelUp] } : null;
  }

  // ================================================================= bends, hooks, the schedule
  const bendInfo = finishBends(pieces, { bends: S.bends, normalAt: () => [0, 0, 1] });
  layout.bends = bendInfo;
  const sched = makeSchedule(pieces, faceMark, true);
  out.rows = sched.rows; out.totals = sched.totals; out.sets = sched.sets;
  if (wallCounts.length && layout.torus) layout.torus.wallBars = { walls: new Set(wallCounts.map((c) => c.wall)).size, bars: wallCounts.reduce((t, c) => t + c.bars, 0), faces: new Set(wallCounts.map((c) => c.face)).size };   // 0.12 DOME.34 (ring2): the flat end walls' mats, counted in the schedule
  if (endPieces.length) {   // 0.12 DOME.34 (ring2): the rounded ends' bars are IN the schedule above now (their totals went up by these); this record says how many and how long, for the panel and the report
    const len = endPieces.reduce((t, q) => t + (q.len || 0), 0), set = new Set(endPieces);
    out.endBars = { rows: [], counts: endCounts, drawn: 0, inSchedule: endPieces.length, counted: endCounts.reduce((t, c) => t + c.total, 0), length: len, pieces: undefined };
    if (layout.torus) layout.torus.endBars = { ends: new Set(endCounts.map((c) => c.end)).size, counted: out.endBars.counted, pieces: endPieces.length, length: len, inSchedule: true };
    void set;
  }
  // faces of the report: the first unit's numbers per face (the main dome), the others in layout.units
  if (!torus) {
    for (const f of faceList) {
      const mine = unitReports.filter((r) => r.face === f), main = mine[0];
      layout.faces.push({ face: f, hoops: main.hoops, hoopArc: main.hoopArc, hoopSpacing: main.hoopSpacing, meridians: mine.reduce((s, r) => s + r.meridians, 0), stages: main.stages, ringRadius: main.ringRadius, crownArc: main.hoopArc, stem: main.stem });
    }
    layout.units = unitReports;
    // how far the parameter lines are from the steepest lines (the angle between the up bar and the normal to the level curve) on an oval
    if (mainUnit.kind === 'oval' && v.upRule === 'sections') { layout.up.rule = 'sections'; const k = mainUnit.a / mainUnit.b; layout.up.deviationDeg = (Math.atan((k - 1 / k) / 2) * 180) / Math.PI; }
    else {
      layout.up.rule = 'steepest';
      // DOME.13: the integrated lines: the worst step measured against the level curve, and the fill bars started part-way up
      if (layout.up.sheets.length) { layout.up.deviationDeg = Math.max(...layout.up.sheets.map((x) => x.deviationDeg)); layout.up.fills = layout.up.sheets.reduce((t, x) => t + x.fills, 0); layout.up.integrated = true; layout.up.gapMax = Math.max(...layout.up.sheets.map((x) => x.gapMax)); layout.up.gapMin = Math.min(...layout.up.sheets.map((x) => x.gapMin)); }
    }
  }
  // ---- ratios at the base, mid-height and the crown ring (area of steel ÷ (spacing × thickness), the faces added)
  const ratios = [];
  if (!torus) {
    const us = unitState.filter((x) => x.face === faceList[0]);
    for (const [name, pick] of [['base', 0], ['mid', 1], ['crown', 2]]) {
      let mer = Infinity, hoopR = Infinity, thick = 0;
      for (const st of us) {
        const unit = st.sh.unit, s = pick === 0 ? st.sh.s0 : pick === 1 ? sAtArc(st.rows, st.rows[st.rows.length - 1].a / 2) : st.sEnd;
        const z = st.sh.OM.zRaw(0, s) - unit.hs, t = st.sh.T(z), L = levelLength(st.sh, s, 200);
        // bars crossing the level at s: those whose end is above it (count by the stations still active)
        let c = 0; for (const b of st.up.endS || []) if (b >= s - 1e-9) c++;
        if (!st.up.endS) c = st.up.n0;
        if (st.up.countAtZ) c = st.up.countAtZ(pick === 0 ? st.up.upInfo.zb : pick === 2 ? st.up.upInfo.zc : st.sh.OM.zRaw(0, s), pick === 2);   // DOME.13: bars cross a level by height, fill bars included
        let mm = 0, hh = 0;
        for (const f of faceList) { const us2 = unitState.find((x) => x.ui === st.ui && x.face === f); mm += (c * A) / (L * t); hh += A / (us2.rep.hoopSpacing * t); }
        mer = Math.min(mer, mm); hoopR = Math.min(hoopR, hh); thick = t;
      }
      ratios.push({ station: name, dir: 'meridian', ratio: mer, want: d.rebarRatio, ok: mer >= d.rebarRatio - 1e-12, thickness: thick }, { station: name, dir: 'hoop', ratio: hoopR, want: d.rebarRatio, ok: hoopR >= d.rebarRatio - 1e-12, thickness: thick });
    }
  } else {
    const t = d.shell + d.thicken;
    for (const name of ['base', 'mid', 'crown']) {
      let hh = 0, mm = 0; for (const fc of layout.faces) { hh += A / (fc.hoopSpacing * (name === 'crown' ? d.shell : t)); mm += (fc.meridians * A) / (TAU * (name === 'base' ? d.diameter / 2 : name === 'mid' ? (d.diameter / 2 - d.torusWidth / 2) : d.diameter / 2 - d.torusWidth) * t); }
      ratios.push({ station: name, dir: 'meridian', ratio: mm, want: d.rebarRatio, ok: mm >= d.rebarRatio - 1e-12, thickness: t }, { station: name, dir: 'hoop', ratio: hh, want: d.rebarRatio, ok: hh >= d.rebarRatio - 1e-12, thickness: t });
    }
  }
  out.ratios = ratios;
  out.largestSpacing = { meridian: merMax, hoop: hoopMax, largest: Math.max(merMax, hoopMax) };
  out.ms = Date.now() - t0;
  void MAX_DRAWN; void MAX_ELEMENTS; void MAX_BARS; void barElements; void spacingMax; void sp;
  return out;
}
