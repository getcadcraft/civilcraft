/* SPDX-License-Identifier: Apache-2.0 */
/**
 * freebuild.js — the general builder (0.12 DOME.7, lane free-shapes): the dome forms a revolved profile cannot say. Host-free; millimetres.
 *
 * `buildFree(d)` takes a resolved design (model.js resolve) and returns what build.js returns ({ elements, layout, metrics, problems }) for:
 *   plan 'oval'   half an ellipsoid with three axes (diameter / 2 long, width / 2 short, `height` rise), on a stem wall of the same plan;
 *   plan 'long'   two half domes of the dome's own meridian with a straight vault of the same section between them (`straight` long);
 *   joined        up to four more round domes (joined.js), each kept where it lies outside the others' forms, the plan open between them;
 *   plan 'round'  a plain round dome too (a test hook: it must agree with the revolved engine, see the tests).
 * Pieces are closed `mesh` pieces (shell, foam, membrane, stem) and `ext` pieces (footing, slab, floors); see surface.js for how the layers are
 * offsets along the outward normal and how the cuts are made on the grid. Quantities are integrals (surface.js patchIntegral: Gauss points on whole
 * cells), the meshes are for drawing and for the IFC file.
 *
 * THE OPENING BOUNDARY (for the openings lane): `openingRegion(unit, opening, surf)` is the ONE function that says what an opening removes. It returns
 * removes(u, s), a number that is NEGATIVE inside the region of the part's (u, s) domain the opening removes and positive outside (only its sign and
 * its zero line matter; the grid is cut along the zero line with bisection). `opening` is a placed opening of `placeOpeningsFree` ({ az, a0, a1, half,
 * sill, head, rRef, width, … }). The present rule is radial sides (planes through the dome's axis) and a flat head and sill measured on the form's
 * surface; arches, parallel sides, entries and hoods replace the body of this function. `buildPart` takes the regions as the only knowledge of openings.
 */
import { el, COLORS } from './build.js';
import { thicknessAt } from './geometry.js';
import { makeUnit, offsetSurface, walk, sRows, multiIntegral, positions, layerMesh, polyArea, inPoly, unionOutline, withSeam, seamContext, faceImplicit, TAU } from './surface.js';
import { checkJoined, seamKeep, keptArcs } from './joined.js';
import { MAX_JOINED, atLevel } from './model.js';
import { lengthText } from './units.js';
import { joistLayout, FRAMED_START } from './joists.js';   // 0.12 DOME.30
import { CEILING_THICKNESS } from './floors.js';   // 0.12 DOME.28
import { anyGeneral, needsGeneral, regionOf, matchedOffset, profile, frameOf, tl, frameRegion, frameJambs, entryBand, entryValid } from './openings.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
/** Quality of the grid: fine (the default) or coarse (while a person types). */
export const GRIDS = { fine: { U: 168, S: 48, N: 600, IU: 96, IS: 32 }, coarse: { U: 64, S: 24, N: 180, IU: 48, IS: 16 } };

/** Does this design need the general builder (not a single round dome the revolved engine says)? */
// 0.12 (openings): a round dome with an arched, parallel-sided or entry opening goes here too (the revolved profile cannot say a tunnel)
export const needsFree = (d) => d.shape !== 'torus' && ((d.plan && d.plan !== 'round') || (Array.isArray(d.joined) && d.joined.length > 0) || anyGeneral(d));

/** The units of a design: the main dome and the joined ones (with remarks about forms clamped). */
export function unitsOf(d, problems = []) {
  const plan = d.plan === 'oval' || d.plan === 'long' ? d.plan : 'round';
  const a = d.diameter / 2;
  let H = d.height;
  if (plan !== 'oval' && d.shape === 'sphere' && H > a) { H = a; problems.push({ code: 'free.tall', vars: { n: 0 } }); }
  const main = makeUnit({ kind: plan, cx: 0, cy: 0, a, b: plan === 'oval' ? clamp(d.width / 2, 100, a) : a, straight: d.straight || 0, H, hs: d.stem, shape: d.shape });
  const units = [main];
  (d.joined || []).slice(0, MAX_JOINED).forEach((j, i) => {
    const aj = j.diameter / 2, shape = j.shape === 'ellipse' ? 'ellipse' : 'sphere';
    let Hj = j.height;
    if (shape === 'sphere' && Hj > aj) { Hj = aj; problems.push({ code: 'free.tall', vars: { n: i + 1 } }); }
    units.push(makeUnit({ kind: 'round', cx: j.dx, cy: j.dy, a: aj, H: Hj, hs: j.stem === undefined || j.stem === null ? d.stem : j.stem, shape }));
  });
  return units;
}

/** How far from a seam (mm, in the other form's value) the faces' points are moved to meet the other dome's layers (surface.js withSeam). */
export function seamMargin(d, others = []) {
  return Math.max(...[d, ...others.map((o) => o.design || d)].map((x) => 4 * (x.foam + x.shell + x.thicken + x.membrane) + 200));
}

/** The depth of each layer face below the form, as functions of the form's height above the springline z (the unit's own rise H). */
export function depths(d, H) {
  const tb = (z) => d.shell + d.thicken * (1 - clamp(z / H, 0, 1));
  const fe = d.frameWidth > 0 && d.frameExtra > 0 ? d.frameExtra : 0;   // the opening frames' extra concrete, on the inside face
  return { mem: () => -d.membrane, form: () => 0, foamIn: () => d.foam, concIn: (z) => d.foam + tb(z), concInT: (z) => d.foam + tb(z) + fe, tb };
}

/** Where an azimuth ray from the unit's centre meets its form at height z (mm; 0 above the crown). */
export function radiusAlong(unit, az, z) {
  const c = Math.cos(az), s = Math.sin(az), at = (r) => unit.F(unit.cx + r * c, unit.cy + r * s, z);
  if (at(0) >= 0) return 0;
  let lo = 0, hi = 2 * (unit.a + unit.S + 1);
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** The openings that fit the main unit, each with its angles, and the remarks about those that do not (as build.js placeOpenings, for any plan). */
export function placeOpeningsFree(d, main) {
  const problems = [], fit = [], top = main.hs + main.H - d.foam - d.shell - 100;
  d.openings.forEach((o0, i) => {
    const lev = atLevel(d, o0, i + 1); problems.push(...lev.problems);   // 0.12 DOME.26: on a floor
    const o = lev.o; if (!o) return;
    const head = o.sill + o.height, rRef = radiusAlong(main, (o.az * Math.PI) / 180, o.sill < main.hs ? 0 : o.sill);
    if (head > top) { problems.push({ code: 'opening.high', vars: { n: i + 1, head: Math.round(head), top: Math.round(top) } }); return; }
    if (o.width / 2 > rRef * 0.9) { problems.push({ code: 'opening.wide', vars: { n: i + 1 } }); return; }
    // a parallel-sided opening must still have the dome under its head wider than the opening (form and the concrete's inside face), else its planes miss the dome
    if (o.sides === 'parallel' || o.entry > 0) {
      const rHead = radiusAlong(main, (o.az * Math.PI) / 180, head), inner = rHead - 2 * (d.foam + d.shell + d.thicken * (1 - clamp((head - main.hs) / main.H, 0, 1)));
      if (o.width / 2 > inner * 0.98) { problems.push({ code: 'opening.narrow', vars: { n: i + 1 } }); return; }
    }
    const half = Math.asin(o.width / 2 / rRef), c = (o.az * Math.PI) / 180;
    fit.push({ ...o, n: i + 1, half, a0: c - half, a1: c + half, head, rRef, ...(typeof o.head === 'string' ? { headKind: o.head } : {}) });
  });
  fit.sort((p, q) => p.a0 - q.a0);
  const kept = [];
  for (const o of fit) {
    const hit = kept.some((k) => { const dc = Math.abs((((o.a0 + o.a1) / 2 - (k.a0 + k.a1) / 2) % TAU + TAU + Math.PI) % TAU - Math.PI); return dc < o.half + k.half + 1e-9; });
    if (hit) problems.push({ code: 'opening.overlap', vars: { n: o.n } }); else kept.push(o);
  }
  return { kept, problems };
}

/**
 * The region of a part's (u, s) domain that an opening removes (see the header): negative inside. Radial sides: the angle of the surface point round
 * the main dome's axis within the opening's half angle; flat head and sill: the form's height above the sill and below the head.
 */
export function openingRegion(unit, o, surf) {
  if (needsGeneral(o)) return regionOf(unit, o, surf);   // 0.12 (openings.js): arch heads, parallel sides, entries
  const c = (o.a0 + o.a1) / 2, lo = o.sill > 0 ? o.sill : -1e6, r = o.rRef;
  return (u, s) => {
    const p = surf.P(u, s);
    let da = Math.atan2(p[1] - unit.cy, p[0] - unit.cx) - c; da = Math.abs(da - TAU * Math.round(da / TAU));
    return Math.max((da - o.half) * r, lo - p[2], p[2] - o.head);
  };
}

/** The s at which a part's form is at height z (bisection on the form's height; it depends on s only). */
function sAtHeight(surf, z) {
  const q = [0, 0]; let lo = 0, hi = 1;
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; surf.zn(0, m, q); if (q[0] < z) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** The u at which the plan point of a unit's base curve is at azimuth ang round the main dome's centre (the grid column an opening's side runs along). */
export function uAtAngle(unit, surf, ang) {
  const n = 720, f = (u) => { const p = surf.P(u, 0); let da = Math.atan2(p[1] - unit.cy, p[0] - unit.cx) - ang; return da - TAU * Math.round(da / TAU); };
  let prev = f(0);
  for (let i = 1; i <= n; i++) {
    const g = f(i / n);
    if (prev <= 0 && g > 0 && Math.abs(g - prev) < 3) {
      let lo = (i - 1) / n, hi = i / n; for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (f(m) <= 0) lo = m; else hi = m; }
      return (((lo + hi) / 2) % 1 + 1) % 1;
    }
    prev = g;
  }
  return null;
}

/** The u at which the point of the part's surface at row s has the lateral figure t0 (on the front of the dome, where t grows with u), by bisection; null when none. */
export function uAtLateral(surf, f, s, t0) {
  const n = 720, g = (u) => { const p = surf.P(u, s); const q = tl(f, p[0], p[1]); return { v: q.t - t0, l: q.l }; };
  let prev = g(0);
  for (let i = 1; i <= n; i++) {
    const cur = g(i / n);
    if (prev.v <= 0 && cur.v > 0 && prev.l > 0 && cur.l > 0) {
      let lo = (i - 1) / n, hi = i / n; for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (g(m).v <= 0) lo = m; else hi = m; }
      return (((lo + hi) / 2) % 1 + 1) % 1;
    }
    prev = cur;
  }
  return null;
}

/**
 * One part of one unit: the domain, the offset surfaces, the integrals and the three layer meshes. `openings` (the main dome's placed openings, else
 * none) become regions (openingRegion) AND grid lines: the columns at the sides and the rows at the sill and head, so that their boundary is on the
 * grid exactly and no corner is cut across.
 */
export function buildPart(d, info, part, others, openings, grid, O, wantMesh) {
  const unit = info.unit, surf = unit.surface(part), dp = info.depths, hs = unit.hs;
  const regions = openings.map((o) => openingRegion(unit, o, surf)), EPSK = 1e-5;
  // 0.12 (openings.js): with a parallel-sided opening every layer's face is MATCHED to the openings (the same vertical tunnel in every layer); else the height match below
  const tunnel = openings.some((o) => o.sides === 'parallel');
  // `full`: how far from an opening's outline the faces stay completely matched: the frame's band and the entry's outer band are cut there (cuts that must lie in the same vertical tunnel in every layer)
  const fullM = Math.max(d.frameWidth > 0 && d.frameExtra > 0 ? d.frameWidth : 0, ...openings.filter((o) => o.entryOK).map((o) => (o.entryThick > 0 ? o.entryThick : d.shell + d.thicken) + d.foam + d.membrane)) + 10;
  const zones = tunnel ? openings.map((o) => ({ op: o, pr: profile(o), ...frameOf(unit, o) })) : null, margin = Math.max(600, 3 * (d.foam + d.shell + d.thicken + d.membrane), 2.5 * fullM);
  const reach = tunnel ? [] : openings.filter((o) => o.head > hs);
  // the height match runs from the floor up to zA, is blended to the plain map by zB, and stops short of the inside faces' crowns (the inverse is singular there)
  const fwHM = d.frameWidth > 0 && d.frameExtra > 0 ? d.frameWidth : 0;   // an opening's frame band ends in a horizontal plane too (the revolved engine's clipZ): the height match reaches it
  const zc = hs + unit.H - d.foam - d.shell, zA = reach.length ? Math.max(...reach.map((o) => o.head + fwHM)) + 20 : 0;
  // (the blend from the height match back to the plain map must span more than the layers' own depth, or the faces fold over the blend: z of a face point against the form's differs by
  // up to the depth along the normal, and the blend's slope is that difference over its span. An opening so close to the crown that the room is less gets the plain normal cut instead:
  // found on an oval with a default door, where the inside face folded back and left two sheets over each other)
  const hm = part === 'dome' && reach.length && 0.7 * (zc - zA) >= 1.5 * (d.foam + d.shell + d.thicken + d.membrane) ? { zA, zB: zA + 0.7 * Math.max(10, zc - zA) } : null;
  const off = (dep, h) => (tunnel ? matchedOffset(surf, dep, zones, margin, openings.length ? fullM : 0) : offsetSurface(surf, dep, h));
  // frames (0.12 DOME.11): the thick inside face of the opening frames' band; entries: the foam and membrane are cut where the entry's concrete passes through
  const fw = d.frameWidth > 0 && d.frameExtra > 0 && openings.length ? d.frameWidth : 0, jam = fw ? frameJambs(openings, fw) : null;
  const OS = { mem: off(dp.mem, hm), form: tunnel ? off(dp.form) : offsetSurface(surf, dp.form), foamIn: off(dp.foamIn, hm), concIn: off(dp.concIn, hm) };
  if (fw) OS.concInT = off(dp.concInT, hm);
  // 0.12 (DOME.11): at a seam each layer face ends exactly on the other dome's matching layer face (outer on outer, inner on inner), see surface.js withSeam
  if (others.length && !info.seamNormal) {   // (`opt.seamNormal` in buildFree: the older cut along the normal, kept for the tests that compare the two)
    const od = others.map((o) => ({ unit: o, dep: depths(o.design || d, o.H) })), mg = seamMargin(d, others);   // 0.12 DOME.18: a neighbour that is its own dome brings its own layers
    const ctx = seamContext(surf, others, mg, part === 'dome' ? (u) => Math.max(OS.mem.scut(u), OS.foamIn.scut(u), OS.concIn.scut(u)) : () => 0);
    for (const k of ['mem', 'form', 'foamIn', 'concIn']) OS[k] = withSeam(OS[k], ctx, od.map((x) => faceImplicit(x.unit, x.dep[k])), mg, surf, k === 'form' && !tunnel);
  }
  info.OS = info.OS || {}; info.OS[part] = OS;
  const extraS = hm ? [] : part === 'dome' ? [OS.foamIn.scut(0), OS.concIn.scut(0), OS.mem.scut(0)] : [];
  const extraU = [];
  // the blend of the height-matched map has kinks at its two ends: put grid rows on them
  if (hm) for (const z of [hm.zA, hm.zB]) if (z > hs && z < unit.top) extraS.push(sAtHeight(surf, z));
  const addLines = (o, Kover = 0) => {
    for (const z of [o.sill, o.head]) {
      if (part === 'stem' && z > 0 && z < hs) extraS.push(z / hs);
      if (part === 'dome' && z > hs && z < unit.top) extraS.push(sAtHeight(surf, z));
    }
    // 0.12: an arched head springs at zs and has its crown at the head: rows there too
    if (o.headKind === 'arch' || o.headKind === 'segment') { const zs = profile(o).zs; if (part === 'stem' && zs > 0 && zs < hs) extraS.push(zs / hs); if (part === 'dome' && zs > hs && zs < unit.top) extraS.push(sAtHeight(surf, zs)); }
    if (o.headKind === 'arch' || o.headKind === 'segment') {   // a curved boundary is cut along grid edges: refine the grid across the arch (12 columns and rows, 6 while typing) so the chords stay short
      const pr = profile(o), f = frameOf(unit, o), K = Kover || (grid.IU <= 48 ? 6 : 12);
      for (let k = 1; k < K; k++) {
        const z = pr.zs + ((o.head - pr.zs) * k) / K;
        if (part === 'stem' && z > 0 && z < hs) extraS.push(z / hs);
        if (part === 'dome' && z > hs && z < unit.top) extraS.push(sAtHeight(surf, z));
        const t = -pr.hw + (2 * pr.hw * k) / K, zRef = Math.max(pr.zs, part === 'dome' ? hs : 0);
        if (part === 'stem' && pr.zs > hs) continue;
        const sz = part === 'stem' ? (hs > 0 ? clamp(pr.zs / hs, 0, 1) : 0) : sAtHeight(surf, zRef);
        const u = o.sides === 'parallel' ? uAtLateral(surf, f, sz, t) : uAtAngle(unit, unit.surface('dome'), (o.a0 + o.a1) / 2 + Math.asin(clamp(t / o.rRef, -1, 1)));
        if (u !== null) { extraU.push(u); const mu = unit.mirrorU(u); if (mu !== null) extraU.push(mu); }
      }
    }
    if (o.sides === 'parallel') {   // the sides are planes t = ±w/2: a column at each corner's height (the corners then are grid vertices)
      const pr = profile(o), f = frameOf(unit, o), zs = [o.sill > 0 ? o.sill : 0, pr.zs, o.head];
      for (const z of zs) {
        const sz = part === 'stem' ? (hs > 0 ? clamp(z / hs, 0, 1) : 0) : sAtHeight(surf, Math.max(z, hs));
        if ((part === 'stem' && z > hs) || (part === 'dome' && z < hs)) continue;
        for (const t0 of [-pr.hw, pr.hw]) { const u = uAtLateral(surf, f, sz, t0); if (u !== null) { extraU.push(u); const mu = unit.mirrorU(u); if (mu !== null) extraU.push(mu); } }
      }
    } else for (const ang of [o.a0, o.a1]) { const u = uAtAngle(unit, unit.surface('dome'), ang); if (u !== null) { extraU.push(u); const mu = unit.mirrorU(u); if (mu !== null) extraU.push(mu); } }
  };
  for (const o of openings) addLines(o);
  // the frame's band and the entry's bands are cut along grid lines too: pseudo-openings the size of each band
  const frameBands = openings.map((o, i) => {
    if (!fw) return null;
    const fwA = Math.min(fw, o.rRef * Math.min(jam[i].jl, jam[i].jr)), lo = o.sill > 0 ? Math.max(0, o.sill - fw) : 0;
    return { o, region: frameRegion(unit, o, surf, fw, jam[i].jl, jam[i].jr, fwA), pseudo: { ...o, sill: lo, head: o.head + fw, width: o.width + 2 * fwA, a0: o.a0 - jam[i].jl, a1: o.a1 + jam[i].jr, half: o.half + (jam[i].jl + jam[i].jr) / 2 } };
  }).filter(Boolean);
  for (const b of frameBands) addLines(b.pseudo, grid.IU <= 48 ? 3 : 6);
  const eb = openings.filter((o) => o.entryOK), Tof = (o) => (o.entryThick > 0 ? o.entryThick : d.shell + d.thicken);
  for (const o of eb) for (const off of [Tof(o), Tof(o) + d.foam + d.membrane]) addLines({ ...o, sill: 0, head: o.head + off, width: o.width + 2 * off, sides: 'parallel' }, grid.IU <= 48 ? 2 : 4);
  const nodesU = unit.uNodes(grid.IU).slice(0, -1).concat(extraU).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9).concat([1]);
  const nodesS = sRows(grid.IS, extraS);
  const seam = seamKeep(others);
  // Rows below a face's `scut` are collapsed onto the ring where that face meets the floor (a part of a sphere leans in at its base): every vertex there is the
  // same point, so a cut that ran across those rows would leave overlapping flat strips on the floor (the open meshes of the random tangles of joined domes with
  // different stems: a seam passing through the collapsed band). In that band the mask is read at the row where the collapse ends, so a cut there runs along a
  // line of constant u, whose strips have no area, and the floor ledge is closed by the base strip alone.
  const scutAll = part === 'dome' ? (u) => Math.max(OS.mem.scut(u), OS.foamIn.scut(u), OS.concIn.scut(u)) : null;
  const keepAll = (u, s0) => {
    let g = Infinity, s = s0;
    if (scutAll) { const c = scutAll(u); if (s < c) s = c; }
    if (seam) g = seam(surf.P(u, s));
    for (const f of regions) { const v = f(u, s) - EPSK; if (v < g) g = v; }
    return g;
  };
  const mask = seam || regions.length ? keepAll : null;
  const keys = [d.membrane > 0 ? 'mem' : null, 'form', d.foam > 0 ? 'foamIn' : null, 'concIn'].filter(Boolean);
  const Xs = keys.map((k) => OS[k].X), at = Object.fromEntries(keys.map((k, i) => [k, i]));
  const layerDefs = [d.membrane > 0 ? ['membrane', 'mem', 'form'] : null, d.foam > 0 ? ['foam', 'form', 'foamIn'] : null, ['shell', d.foam > 0 ? 'foamIn' : 'form', 'concIn']].filter(Boolean);
  const pairs = layerDefs.map(([, a, b]) => [at[a], at[b]]);
  // integration grid
  const domI = walk(nodesU, nodesS, mask, surf.closedTop), M = multiIntegral(domI, Xs, pairs, O);
  // test probe (opt.probe): the cut's own vertices (the crossings the walk made) of every layer face, to check them against the other dome's matching face
  if (info.probeOn) {
    const pt = [0, 0, 0]; info.seamProbe = info.seamProbe || {}; const rec = (info.seamProbe[part] = {});
    for (const k of keys) { rec[k] = []; for (let id = domI.ngrid; id < domI.VU.length; id++) { OS[k].X(domI.VU[id], domI.VS[id], pt); rec[k].push([pt[0], pt[1], pt[2]]); } }
  }
  const layers = {}, bandCut = {};
  layerDefs.forEach(([name, k1], l) => { layers[name] = { name, volume: M.vol[l], areaOuter: M.area[at[k1]], mesh: null }; });
  // ENTRIES (0.12 DOME.11): where an entry's concrete tunnel passes through the dome's foam (and its walls' foam and membrane run on outside it) the dome's own foam
  // is cut, so the same place is not counted twice: the foam layer lacks the band of the entry's wall thickness round its opening, the membrane the band that
  // also covers the entry's foam and membrane. Each of those layers has its own domain (the mask of the others plus the band).
  const layerBands = {};
  if (eb.length) {
    if (d.foam > 0) layerBands.foam = eb.map((o) => entryBand(unit, o, surf, Tof(o)));
    if (d.membrane > 0) layerBands.membrane = eb.map((o) => entryBand(unit, o, surf, Tof(o) + d.foam + d.membrane));
  }
  const maskFor = (name) => {
    const bs = layerBands[name];
    if (!bs) return mask;
    return (u, s0) => { let g = mask ? mask(u, s0) : Infinity, s = s0; if (scutAll) { const c = scutAll(u); if (s < c) s = c; } for (const b of bs) { const v = b(u, s) - EPSK; if (v < g) g = v; } return g; };
  };
  for (const name of Object.keys(layerBands)) {
    // what the band takes from the layer: the layer over the band minus the opening and the seam-cut part (a small domain), subtracted from the whole
    const l = layerDefs.findIndex((x) => x[0] === name), [, ka, kb] = layerDefs[l], bs = layerBands[name];
    const bandMask = (u, s0) => {
      let s = s0; if (scutAll) { const c = scutAll(u); if (s < c) s = c; }
      let inB = Infinity; for (const b of bs) { const v = b(u, s); if (v < inB) inB = v; }
      let g = -inB + EPSK;   // (a region to keep: boundary vertices inside, as for the frame band below)
      for (const f of regions) { const v = f(u, s) - EPSK; if (v < g) g = v; }
      if (seam) { const v = seam(surf.P(u, s)); if (v < g) g = v; }
      return g;
    };
    const dl = walk(nodesU, nodesS, bandMask, surf.closedTop), ML = dl.full.length || dl.tris.length ? multiIntegral(dl, [OS[ka].X, OS[kb].X], [[0, 1]], O) : { vol: [0], area: [0] };
    bandCut[name] = ML.vol[0];
    layers[name].volume = M.vol[l] - ML.vol[0]; layers[name].areaOuter = M.area[at[ka]] - ML.area[0];
  }
  // the triangle meshes (a finer grid than the integration needs, for the eye)
  if (wantMesh) {
    const nU = unit.uNodes(grid.U).slice(0, -1).concat(extraU).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9).concat([1]);
    const domM = walk(nU, sRows(grid.S, extraS), mask, surf.closedTop), pos = {};
    for (const k of keys) pos[k] = positions(domM, OS[k].X);
    for (const [name, k1, k2] of layerDefs) {
      if (layerBands[name]) { const dm = walk(nU, sRows(grid.S, extraS), maskFor(name), surf.closedTop); layers[name].mesh = layerMesh(dm, positions(dm, OS[k1].X), positions(dm, OS[k2].X)); }
      else layers[name].mesh = layerMesh(domM, pos[k1], pos[k2]);
    }
  }
  // the opening frames: the extra concrete on the inside face over the band round each opening (the band minus the opening, minus what the seams cut)
  let frame = null;
  if (frameBands.length) {
    const fmask = (u, s0) => {
      let s = s0; if (scutAll) { const c = scutAll(u); if (s < c) s = c; }
      let inBand = Infinity; for (const b of frameBands) { const v = b.region(u, s); if (v < inBand) inBand = v; }
      // (the band is a region to KEEP: its boundary vertices count as inside, grown by EPSK, or a triangle of the band's corner whose three vertices all lie on the band's
      // lines would be lost, half a cell at each such corner; the opening, a region to drop, counts its boundary as outside)
      let g = -inBand + EPSK;
      for (const f of regions) { const v = f(u, s) - EPSK; if (v < g) g = v; }
      if (seam) { const v = seam(surf.P(u, s)); if (v < g) g = v; }
      return g;
    };
    const df = walk(nodesU, nodesS, fmask, surf.closedTop), MF = multiIntegral(df, [OS.concIn.X, OS.concInT.X], [[0, 1]], O);
    frame = { volume: MF.vol[0], mesh: null };
    if (wantMesh) {
      const nU2 = unit.uNodes(grid.U).slice(0, -1).concat(extraU).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9).concat([1]);
      const dfm = walk(nU2, sRows(grid.S, extraS), fmask, surf.closedTop);
      frame.mesh = layerMesh(dfm, positions(dfm, OS.concIn.X), positions(dfm, OS.concInT.X));
    }
  }
  // what each opening removes (the region's own domain): area on the form and on the inside face, volume of foam and concrete, flux of the form patch
  const removed = regions.map((f) => {
    const dr = walk(nodesU, nodesS, (u, s) => { const v = -f(u, s) + EPSK; return seam ? Math.min(v, seam(surf.P(u, s))) : v; }, surf.closedTop);
    if (!dr.full.length && !dr.tris.length) return { formArea: 0, innerArea: 0, formFlux: 0, foam: 0, shell: 0 };
    const R = multiIntegral(dr, Xs, pairs, O);
    return { formArea: R.area[at.form], innerArea: R.area[at.concIn], formFlux: R.flux[at.form], foam: d.foam > 0 ? R.vol[layerDefs.findIndex((x) => x[0] === 'foam')] : 0, shell: R.vol[layerDefs.findIndex((x) => x[0] === 'shell')] };
  });
  return { part, layers, formArea: M.area[at.form], formFlux: M.flux[at.form], innerArea: M.area[at.concIn], removed, frame, bandCut };
}

/** The inside face of a unit at the level L (mm above the floor): the plan section [[x, y], …] counter-clockwise, or null at or above the crown. */
export function innerSection(info, L, N) {
  const unit = info.unit, nodes = unit.uNodes(N); nodes.pop();
  const dome = info.OS.dome.concIn, stem = info.OS.stem && info.OS.stem.concIn, hs = unit.hs;
  if (L >= dome.raw(0, 1)[2] - 1e-6) return null;
  const out = [];
  for (const u of nodes) {
    if (hs > 0 && L <= hs) { const p = stem.X(u, 0); out.push([p[0], p[1]]); continue; }
    let lo = dome.scut(u), hi = 1;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (dome.raw(u, m)[2] < L) lo = m; else hi = m; }
    const p = dome.raw(u, (lo + hi) / 2); out.push([p[0], p[1]]);
  }
  out.uniform = unit.kind !== 'long';
  return out;
}
const loopsArea = (loops) => loops.reduce((t, l) => t + polyArea(l), 0);
const perimeter = (loops) => loops.reduce((t, l) => t + l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0), 0);
const ccw = (l) => { if (polyArea(l) >= 0) return l; const r = l.slice().reverse(); r.uniform = l.uniform; return r; };
const holePoly = (hole) => {
  const az = (hole.az * Math.PI) / 180, c = Math.cos(az), s = Math.sin(az), L = hole.length / 2, W = hole.width / 2;
  const at = (u, v) => [hole.offset * c + u * c - v * s, hole.offset * s + u * s + v * c];
  return [at(-L, W), at(L, W), at(L, -W), at(-L, -W)];
};
const loopsAt = (infos, L, N) => {
  const polys = infos.map((i) => innerSection(i, L, infos.length > 1 ? Math.min(N, 300) : N)).filter(Boolean);   // a union is found by crossing the polygons: fewer points for several domes
  return polys.length ? unionOutline(polys).map(ccw) : null;
};

/** The ring beam under a unit's kept base curve and the slab edge: the mid curve of the concrete at the floor, ± half the footing width along the plan normal. */
function ringCurves(d, info, N) {
  const unit = info.unit, part = unit.hs > 0 ? 'stem' : 'dome', surf = unit.surface(part), os = info.OS[part];
  const hw = d.footingWidth / 2;
  const tb0 = info.depths.tb(0);
  const rcMin = unit.kind === 'oval' ? (unit.b * unit.b) / unit.a - d.foam - tb0 / 2 : unit.a - d.foam - tb0 / 2;
  const hole = rcMin - hw > 1;
  const at = (u) => {
    const o = os.foamIn.X(u, 0), i = os.concIn.X(u, 0), n = surf.N(u, 0), nn = Math.hypot(n[0], n[1]) || 1;
    const cx = (o[0] + i[0]) / 2, cy = (o[1] + i[1]) / 2, vx = n[0] / nn, vy = n[1] / nn, hi = hole ? hw : Math.min(hw, 0.9 * Math.max(rcMin, 1));
    return { out: [cx + hw * vx, cy + hw * vy], inn: [cx - hi * vx, cy - hi * vy], mid: [cx, cy] };
  };
  return { at, hole, rcMin };
}

/** Floors inside the free forms: the slab outline is the union of the inside faces' sections at the floor's top. Same rows as floors.js. */
function freeFloors(d, infos, kept, crown, text, N) {
  const elements = [], rows = [], problems = [];
  const list = (d.floors || []).map((f) => ({ ...f }));
  const topCeiling = d.topCeiling === 'ceiling';   // 0.12 DOME.28
  if (!list.length && !topCeiling) return { elements, rows, problems, groundClear: 0 };
  const gamma = (d.density * 9.80665) / 1000;
  const U = text;
  for (const f of list) {
    const L = f.level, t = f.thickness, z0 = L - t;
    const row = { n: f.n, level: L, thickness: t, load: f.load, hole: f.hole, used: false, remarks: [], area: 0, headroomArea: 0, volume: 0, weight: 0, loadKN: 0, clear: 0, clearTo: 'shell', radius: 0, loRadius: 0 };
    rows.push(row);
    const above = () => { row.remarks.push('floor.above'); problems.push({ code: 'floor.above', vars: { n: f.n, level: U(L), crown: U(crown) } }); };
    if (L >= crown - 1e-6 || z0 < 0) { above(); continue; }
    const loops = loopsAt(infos, L, N);
    if (!loops || loopsArea(loops) < Math.PI * 200 * 200) { above(); continue; }
    let hole = f.hole, hp = null;
    if (hole) {
      hp = holePoly(hole);
      const probe = []; for (let i = 0; i < 4; i++) for (let k = 0; k <= 8; k++) { const a = hp[i], b = hp[(i + 1) % 4]; probe.push([a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8]); }
      if (!loops.some((lp) => probe.every(([x, y]) => inPoly(lp, x, y)))) { hole = null; hp = null; row.remarks.push('floor.hole'); problems.push({ code: 'floor.hole', vars: { n: f.n } }); }
    }
    row.hole = hole; row.used = true;
    const framed = f.construction === 'framed', fs = FRAMED_START(d.units), spacing = f.joistSpacing > 0 ? f.joistSpacing : fs.spacing;   // 0.12 DOME.30
    const e = el('floor' + f.n, 'floors', 'IFCSLAB', 'Floor ' + f.n, framed ? 'timber' : 'concrete', '#c4c4bc', { predefined: 'FLOOR', props: { LevelMm: L, ThicknessMm: t, LoadKpa: f.load, Support: d.floorSupport, ...(framed ? { Construction: 'framed', JoistSpacingMm: spacing } : {}), ...(hole ? { HoleWidthMm: hole.width, HoleLengthMm: hole.length } : {}) } });
    e.level = L;
    for (const lp of loops) e.pieces.push({ ext: true, outline: lp, holes: hp && inPoly(lp, hp[0][0], hp[0][1]) ? [hp] : [], z0, z1: L });
    const holeA = hole ? hole.width * hole.length : 0;
    row.area = loopsArea(loops) - holeA; row.volume = row.area * t; row.radius = Math.sqrt(Math.max(0, row.area) / Math.PI);
    row.construction = framed ? 'framed' : 'concrete';
    if (framed) {   // 0.12 DOME.30: sheathing on joists: timber, the joists counted, no self-weight held (type the whole floor's load)
      let jc = 0, jl = 0, capped = false;
      for (const lp of loops) { const J = joistLayout(lp, hp && inPoly(lp, hp[0][0], hp[0][1]) ? [hp] : [], { spacing, width: fs.width, direction: 0 }); jc += J.count; jl += J.length; capped = capped || J.capped; }
      const sheath = Math.min(fs.sheathing, t * 0.5);
      row.joists = { count: jc, length: jl, spacing, capped };
      row.volume = jl * fs.width * (t - sheath) + row.area * sheath;
      e.frame = { construction: 'framed', spacing, direction: 0, sheathing: sheath, width: fs.width, joists3d: false }; e.framed = true;
      e.props.JoistCount = jc; e.props.JoistLengthMm = Math.round(jl); e.qty.joists = jc; e.qty.joistLength = jl;
    }
    e.qty.volume = row.volume; e.qty.area = row.area;
    row.weight = framed ? 0 : (row.volume / 1e9) * gamma; row.loadKN = (f.load * row.area) / 1e6;
    const hl = loopsAt(infos, L + d.headroom, N);
    if (hl) {
      let ha = loopsArea(hl);
      if (hole) {   // the part of the stair hole under that ceiling, by 60 x 60 sample points over the hole's rectangle
        let inn = 0; const n = 60;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          const u = (i + 0.5) / n, v = (j + 0.5) / n, a = hp[0], b = hp[1], c = hp[3];
          const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
          if (hl.some((lp) => inPoly(lp, x, y))) inn++;
        }
        ha -= holeA * (inn / (n * n));
      }
      row.headroomArea = Math.max(0, ha);
    }
    elements.push(e);
    for (const o of kept) if (o.sill < L && o.head > z0) { row.remarks.push('floor.opening'); problems.push({ code: 'floor.opening', vars: { n: f.n, opening: o.n } }); }
    if (crown - L < d.headroom) { row.remarks.push('floor.low'); problems.push({ code: 'floor.low', vars: { n: f.n, clear: U(crown - L), headroom: U(d.headroom) } }); }
  }
  const used = rows.filter((r) => r.used).sort((p, q) => p.level - q.level);
  used.forEach((r, i) => {
    const up = used[i + 1];
    if (up) { r.clear = up.level - up.thickness - r.level; r.clearTo = 'floor'; if (up.level - up.thickness < r.level) { r.remarks.push('floor.clash'); problems.push({ code: 'floor.clash', vars: { n: r.n, other: up.n } }); } else if (r.clear < d.headroom) { r.remarks.push('floor.between'); problems.push({ code: 'floor.between', vars: { n: r.n, clear: U(r.clear), headroom: U(d.headroom) } }); } }
    else r.clear = crown - r.level;
  });
  if (d.floorSupport === 'shell' && used.length) problems.push({ code: 'floor.freeshell', vars: {} });
  // 0.12 DOME.28: the ceiling over the top floor (open to the dome = nothing)
  let ceiling = null;
  if (topCeiling) {
    const base = used.length ? Math.max(...used.map((r) => r.level)) : 0, zc = base + d.ceilingHeight, th = CEILING_THICKNESS;
    ceiling = { level: base, height: d.ceilingHeight, z: zc, thickness: th, used: false, area: 0, volume: 0 };
    const loops = zc + th < crown - 1e-6 ? loopsAt(infos, zc + th, N) : null;
    if (!loops || loopsArea(loops) < Math.PI * 200 * 200) problems.push({ code: 'ceiling.above', vars: { z: U(zc), crown: U(crown) } });
    else {
      const e = el('ceiling', 'floors', 'IFCCOVERING', 'Ceiling', 'gypsum', '#c4c4bc', { predefined: 'CEILING', props: { LevelMm: base, HeightMm: d.ceilingHeight, ThicknessMm: th } });
      e.level = base; e.ceiling = true;
      for (const lp of loops) e.pieces.push({ ext: true, outline: lp, holes: [], z0: zc, z1: zc + th });
      ceiling.area = loopsArea(loops); ceiling.volume = ceiling.area * th; ceiling.used = true;
      e.qty.area = ceiling.area; e.qty.volume = ceiling.volume;
      elements.push(e);
    }
  }
  return { elements, rows, problems, groundClear: used.length ? used[0].level - used[0].thickness : 0, ceiling };
}

/**
 * The general builder. d = a resolved design. opt = { grid: 'fine' | 'coarse', mesh: false (skip the triangle meshes) }.
 * → { elements, layout, metrics, problems } as build() (layout.free is set; layout.units, layout.loops, layout.seams are new).
 */
export function buildFree(d, opt = {}) {
  const grid = GRIDS[opt.grid] || GRIDS.fine, wantMesh = opt.mesh !== false;
  const problems = [];
  const all = unitsOf(d, problems);
  const main = all[0];
  const chk = all.length > 1 ? checkJoined(all, d, (z) => d.foam + d.shell + d.thicken * (1 - clamp((z - main.hs) / main.H, 0, 1))) : { kept: all, problems: [], seams: [] };
  problems.push(...chk.problems);
  const units = chk.kept;
  const infos = units.map((unit) => ({ unit, depths: depths(d, unit.H), seamNormal: !!opt.seamNormal, probeOn: !!opt.probe }));
  const { kept, problems: openProblems } = placeOpeningsFree(d, main);
  problems.push(...openProblems);
  for (const o of kept) o.entryOK = entryValid(d, main, o);   // an entry that is really built (openings.js openingExtras): the dome's foam and membrane are cut for it
  const O = [units.reduce((t, u) => t + u.cx, 0) / units.length, units.reduce((t, u) => t + u.cy, 0) / units.length, 0];
  const E = [], byKey = new Map();
  const mk = (key, group, ifc, name, material, color, extra) => { const e = el(key, group, ifc, name, material, color, extra); byKey.set(key, e); return e; };
  const tb0 = d.shell + d.thicken, tf = d.foam, tm = d.membrane;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const stemE = d.stem > 0 || units.some((u) => u.hs > 0) ? mk('stem', 'shell', 'IFCWALL', 'Stem wall', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: tb0, HeightMm: d.stem } }) : null;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const shellE = mk('shell', 'shell', 'IFCROOF', 'Dome shell', 'concrete', COLORS.concrete, { predefined: 'DOME_ROOF', props: { CrownThicknessMm: d.shell, BaseThicknessMm: tb0, Shape: d.shape, Plan: d.plan || 'round', ...(d.plan === 'oval' ? { WidthMm: d.width } : {}), ...(d.plan === 'long' ? { StraightMm: d.straight } : {}), DomesJoined: units.length } });
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const foamE = tf > 0 ? mk('foam', 'skin', 'IFCCOVERING', 'Foam insulation', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: tf } }) : null;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const memE = tm > 0 ? mk('membrane', 'skin', 'IFCCOVERING', 'Form membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: tm } }) : null;
  let formArea = 0, innerArea = 0, openForm = 0, openInner = 0, formVol = 0, layerVol = 0, frameVol = 0, cutFoam = 0, cutMem = 0;
  const vol = { stem: 0, shell: 0, foam: 0, membrane: 0 }, area = { shell: 0, foam: 0, membrane: 0 };
  const opRows = kept.map((o) => ({ n: o.n, formArea: 0, innerArea: 0, shell: 0, foam: 0 }));   // 0.12: what each opening removes (both parts summed), for the quantities and the tests
  infos.forEach((info) => {
    const others = units.filter((u) => u !== info.unit);
    const parts = info.unit.hs > 0 ? ['stem', 'dome'] : ['dome'];
    for (const part of parts) {
      const isMain = info.unit === main;
      const r = buildPart(d, info, part, others, isMain ? kept : [], grid, O, wantMesh);
      const tgt = { shell: part === 'stem' ? stemE : shellE, foam: foamE, membrane: memE };
      for (const [k, L] of Object.entries(r.layers)) {
        const e = tgt[k]; if (!e) continue;
        if (L.mesh && L.mesh.indices.length) e.pieces.push({ mesh: true, positions: L.mesh.positions, indices: L.mesh.indices });
        if (k === 'shell' && part === 'stem') vol.stem += L.volume; else { vol[k] += L.volume; }
        area[k] = (area[k] || 0) + L.areaOuter;
      }
      if (r.frame) {   // the opening frames' extra concrete: a mesh piece of the shell (or the stem wall) and its volume, counted in the element's concrete
        const fe = tgt.shell;
        if (r.frame.mesh && r.frame.mesh.indices.length) fe.pieces.push({ mesh: true, positions: r.frame.mesh.positions, indices: r.frame.mesh.indices });
        fe.qty.frame = (fe.qty.frame || 0) + r.frame.volume; frameVol += r.frame.volume;
        if (part === 'stem') vol.stem += r.frame.volume; else vol.shell += r.frame.volume;
      }
      cutFoam += r.bandCut.foam || 0; cutMem += r.bandCut.membrane || 0;
      if (isMain) r.removed.forEach((x, k) => { const q = opRows[k]; if (q) { q.formArea += x.formArea; q.innerArea += x.innerArea; q.shell += x.shell; q.foam += x.foam; } });
      const rem = r.removed.reduce((t, x) => ({ formArea: t.formArea + x.formArea, innerArea: t.innerArea + x.innerArea, formFlux: t.formFlux + x.formFlux, foam: t.foam + x.foam, shell: t.shell + x.shell }), { formArea: 0, innerArea: 0, formFlux: 0, foam: 0, shell: 0 });
      formArea += r.formArea + rem.formArea; innerArea += r.innerArea + rem.innerArea; openForm += rem.formArea; openInner += rem.innerArea;
      formVol += r.formFlux + rem.formFlux;
      layerVol += (r.layers.foam ? r.layers.foam.volume : 0) + r.layers.shell.volume + rem.foam + rem.shell + (r.bandCut.foam || 0);   // (the foam cut for an entry's concrete was inside space no more than the opening's was)
    }
  });
  // 0.12 DOME.11 (the inside area at a stem and dome junction): where the dome's inside face leans in at its base (a part of a sphere less than a half sphere) the top of the
  // stem wall's inside is a flat ledge, the annulus between the stem's inner ring and the ring where the dome's inside face meets the floor level. The revolved engine
  // counts it in the inside area (its inside line runs along it); the faces here do not, so it is added: the area of the one ring less the other (of a joined dome, in
  // proportion to the part of its ring that no seam cuts).
  let ledge = 0;
  for (const info of infos) {
    const unit = info.unit; if (!(unit.hs > 0) || !info.OS.stem || !info.OS.dome) continue;
    const nn = unit.uNodes(Math.min(grid.N, 600)); nn.pop();
    const ringOf = (X) => { const q = nn.map((u) => { const p = X(u); return [p[0], p[1]]; }); q.uniform = unit.kind !== 'long'; return q; };
    const A = polyArea(ringOf((u) => info.OS.stem.concIn.X(u, 1))), B = polyArea(ringOf((u) => info.OS.dome.concIn.X(u, 0)));
    let share = 1;
    if (units.length > 1) { const arcs = keptArcs(unit, units.filter((x) => x !== unit), Math.max(120, grid.N / 2)); if (arcs) share = arcs.reduce((t, a) => t + (a.u1 - a.u0), 0); }
    if (A > B) ledge += (A - B) * share;
  }
  innerArea += ledge;
  if (stemE) { stemE.qty.volume = vol.stem; stemE.qty.area = 0; }
  shellE.qty.volume = vol.shell; if (foamE) foamE.qty.volume = vol.foam; if (memE) memE.qty.volume = vol.membrane;
  for (const [e, k] of [[shellE, 'shell'], [foamE, 'foam'], [memE, 'membrane']]) if (e) e.qty.area = area[k];
  const insideVolume = formVol - layerVol - frameVol;   // 0.12 DOME.13: less the frames' bumps on the inside face (the revolved engine does the same)

  // ---- plan: footing (ring beams), slab, the floor level inside, headroom, perimeter
  const N = grid.N;
  const rings = infos.map((info) => ({ info, ...ringCurves(d, info, N) }));
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const footing = mk('footing', 'base', 'IFCFOOTING', 'Ring beam footing', 'concrete', COLORS.footing, { predefined: 'STRIP_FOOTING', props: { WidthMm: d.footingWidth, DepthMm: d.footingDepth } });
  let footArea = 0, rcSum = 0, rcN = 0, fMin = Infinity, fMax = 0;
  const slabPolys = [];
  rings.forEach((rg, k) => {
    const info = rg.info, unit = info.unit, nodes = unit.uNodes(infos.length > 1 ? Math.min(N, 300) : N); nodes.pop();
    const others = units.filter((u) => u !== unit), arcs = keptArcs(unit, others, Math.max(120, N / 2));
    const ptsAt = (us) => us.map((u) => rg.at(u));
    for (const u of nodes) { const c = rg.at(u).mid; const r = Math.hypot(c[0] - unit.cx, c[1] - unit.cy); rcSum += r; rcN++; fMin = Math.min(fMin, r - d.footingWidth / 2); fMax = Math.max(fMax, r + d.footingWidth / 2); }
    if (!arcs) {
      const P = ptsAt(nodes), outer = P.map((p) => p.out), inner = P.map((p) => p.inn);
      outer.uniform = inner.uniform = unit.kind !== 'long';
      const holes = rg.hole ? [inner.slice().reverse()] : [];
      footing.pieces.push({ ext: true, outline: outer, holes, z0: -d.footingDepth, z1: 0 });
      footArea += polyArea(outer) - (rg.hole ? polyArea(inner) : 0);
      if (rg.hole) slabPolys.push(inner);
    } else {
      for (const arc of arcs) {
        const us = [arc.u0]; for (let i = 0; i < nodes.length; i++) for (const w of [0, 1]) { const u = nodes[i] + w; if (u > arc.u0 + 1e-9 && u < arc.u1 - 1e-9) us.push(u); }
        us.push(arc.u1); us.sort((p, q) => p - q);
        const P = ptsAt(us.filter((u, i) => i === 0 || u - us[i - 1] > 1e-9)), outline = [...P.map((p) => p.out), ...P.map((p) => p.inn).reverse()];
        footing.pieces.push({ ext: true, outline, holes: [], z0: -d.footingDepth, z1: 0 });
        footArea += polyArea(outline);
      }
      if (rg.hole) { const q = ptsAt(nodes).map((p) => p.inn); q.uniform = unit.kind !== 'long'; slabPolys.push(q); }
    }
  });
  footing.qty.volume = footArea * d.footingDepth; footing.qty.area = footArea;
  E.push(footing);
  const slabLoops = slabPolys.length && d.slab > 0 ? unionOutline(slabPolys).map(ccw) : [];
  if (slabLoops.length) {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const slab = mk('slab', 'base', 'IFCSLAB', 'Floor slab', 'concrete', COLORS.slab, { predefined: 'BASESLAB', props: { ThicknessMm: d.slab } });
    for (const lp of slabLoops) slab.pieces.push({ ext: true, outline: lp, holes: [], z0: -d.slab, z1: 0 });
    slab.qty.area = loopsArea(slabLoops); slab.qty.volume = slab.qty.area * d.slab; E.push(slab);
  }
  const fl0 = loopsAt(infos, 0, N) || [];
  const floorArea = loopsArea(fl0);
  const hl = d.headroom <= Math.max(...units.map((u) => u.hs)) ? fl0 : loopsAt(infos, d.headroom, N);
  const headArea = hl ? loopsArea(hl) : 0;
  const baseLoops = unionOutline(infos.map((i) => { const sf = i.unit.surface(i.unit.hs > 0 ? 'stem' : 'dome'), nn = i.unit.uNodes(infos.length > 1 ? Math.min(N, 300) : N); nn.pop(); const q = nn.map((u) => { const p = sf.P(u, 0); return [p[0], p[1]]; }); q.uniform = i.unit.kind !== 'long'; return q; })).map(ccw);
  const crown = Math.max(...infos.map((i) => i.unit.hs + i.unit.H)) - tf - d.shell;
  const fl = freeFloors(d, infos, kept, crown, (mm) => lengthText(mm, d.units), Math.min(N, 480));
  problems.push(...fl.problems);
  const order = ['footing', 'slab', 'stem', 'shell', 'foam', 'membrane'];
  const live = [...byKey.values()].filter((e) => e !== footing && e.key !== 'slab');
  const els = [footing, ...(byKey.get('slab') ? [byKey.get('slab')] : []), ...live];
  els.sort((p, q) => order.indexOf(p.key) - order.indexOf(q.key));
  E.length = 0; E.push(...els, ...fl.elements);
  const tbF = d.shell + d.thicken;
  const trench = footArea * d.footingDepth;
  const metrics = {
    openShell: opRows.reduce((t, q) => t + q.shell, 0), openFoam: opRows.reduce((t, q) => t + q.foam, 0), openings: opRows,
    formArea, openForm, innerArea, openInner, floorArea, floorRadius: 0, insideVolume,
    clearHeight: crown, headroomArea: headArea, headroomRadius: 0,
    baseCircumference: perimeter(baseLoops), perimeter: perimeter(baseLoops), sphereRadius: null, rOut: tbF, rIn: 0, rc: rcN ? rcSum / rcN : 0, footing: [Math.max(0, fMin), fMax], trench, formVolume: formVol,
    ledgeArea: ledge, frameVolume: frameVol, entryFoamCut: cutFoam, entryMembraneCut: cutMem, widestDiameter: d.diameter, widestHeight: d.stem, floors: fl.rows, groundClear: fl.groundClear, ceiling: fl.ceiling,
    free: { plan: d.plan || 'round', units: units.length, seams: chk.seams, footingArea: footArea, grid: opt.grid || 'fine' },
  };
  const layout = {
    free: true, plan: d.plan || 'round', meridian: main.m, kept, sectors: [], a: main.a, rOut: tbF, rIn: 0, rc: metrics.rc, footing: metrics.footing, ring: [], floors: fl.rows,
    units: infos.map((i) => ({ kind: i.unit.kind, cx: i.unit.cx, cy: i.unit.cy, a: i.unit.a, b: i.unit.b, straight: i.unit.S, H: i.unit.H, hs: i.unit.hs, shape: i.unit.shape })),
    loops: { base: baseLoops, floorIn: fl0, headroom: hl || [], slab: slabLoops, foamOut: loopsAt0(infos, d.foam, N) }, seams: chk.seams,
  };
  Object.defineProperty(layout, 'infos', { value: infos, enumerable: false });
  return { elements: E, layout, metrics, problems };
}

/** The concrete's outside face at the floor (the foam's inner face): the plan outline, for the drawings. */
function loopsAt0(infos, tfoam, N) {
  const polys = infos.map((info) => {
    const unit = info.unit, os = info.OS[unit.hs > 0 ? 'stem' : 'dome'].foamIn, nn = unit.uNodes(infos.length > 1 ? Math.min(N, 300) : N); nn.pop();
    return nn.map((u) => { const p = os.X(u, 0); return [p[0], p[1]]; });
  });
  return unionOutline(polys).map(ccw);
}

/**
 * The two principal sections of a free form, each as a ROUND dome (a bound for an engineer to start from, not the answer): [{ id, span, rise, shape, d2 }]
 * where d2 is the round design of that section. Oval: along the long axis (an ellipse of semi-axes a and H: exactly the section) and across it. Long plan:
 * across the vault (its own section) and along the whole length (span = diameter + straight, the same rise). Joined: the main dome and the largest of the
 * others, each as its own round dome. What this leaves out (the vault of a long plan, the valley between joined domes, wind and earthquake) is said.
 */
export function principalSections(d) {
  const mk = (id, span, rise, shape, stem) => {
    const h = shape === 'sphere' ? Math.min(rise, span / 2) : rise;
    return { id, span, rise: h, shape, d2: { ...d, plan: 'round', joined: [], shape, diameter: span, height: h, stem, openings: [], floors: [], floorSupport: 'own', tallSphere: false, frameWidth: 0, frameExtra: 0 } };
  };
  const out = [];
  if (d.plan === 'oval') out.push(mk('long', d.diameter, d.height, 'ellipse', d.stem), mk('short', Math.min(d.width, d.diameter), d.height, 'ellipse', d.stem));
  else if (d.plan === 'long') out.push(mk('across', d.diameter, d.height, d.shape, d.stem), mk('along', d.diameter + d.straight, d.height, d.shape, d.stem));
  else {
    out.push(mk('main', d.diameter, d.height, d.shape, d.stem));
    const js = (d.joined || []).map((j, i) => ({ j, i })).sort((p, q) => q.j.diameter - p.j.diameter);
    if (js.length) out.push(mk('dome' + (js[0].i + 1), js[0].j.diameter, js[0].j.height, js[0].j.shape, js[0].j.stem === null || js[0].j.stem === undefined ? d.stem : js[0].j.stem));
  }
  return out;
}
