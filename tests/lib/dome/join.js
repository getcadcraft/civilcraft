/* SPDX-License-Identifier: Apache-2.0 */
/**
 * join.js — separate domes joined by standing them together (0.12 DOME.18). Host-free, DOM-free; millimetres.
 *
 * Each dome is its own design (its own result of design()), standing at its own plan position. Where two meet, EACH is trimmed by the other's form: its stem
 * wall, shell, foam and membrane end exactly on the other's matching layer faces (the seam cut of the general builder: joined.js seamKeep, surface.js
 * seamContext / withSeam), so nothing of one dome is left inside the other's room and no concrete is counted twice. The footings, the floor slab and the upper
 * floors are split in plan along the line where a point is as far inside the one form as inside the other (planclip.js). Nothing is stored in a trimmed dome:
 * with no neighbor, a dome's elements ARE the elements of its own design (the same objects), so moving domes apart restores them exactly.
 *
 * What is refused (never drawn wrong), each with a code the host words: a design that already has "Joined domes" of its own; a partial ring with flat or open
 * ends; one dome wholly inside another; domes that only just touch; domes on floors of different heights; an opening nearer the seam than the cut can keep it
 * true (an opening wholly inside the neighbor is left out while the two are joined); a seam that reaches a covered porch; any other part (an entry, a hood,
 * a door, a raised floor, a ramp, drawn bars) that would stand inside the neighbor; and any trimmed result that fails the check made on it (an open mesh, or
 * a point of one dome inside another's room).
 *
 * QUANTITIES: what the seam takes from an element is measured by building the same layer twice with the same builder, alone and joined; the difference is taken
 * from the element's own figure. So an element's quantity falls by exactly what was cut.
 *
 * NOT ANALYSED: joined shells are not analysed as one structure. Every force figure of a dome is that of the dome standing alone.
 */
import { buildPart, depths, seamMargin, unitsOf, needsFree, placeOpeningsFree, radiusAlong, openingRegion, GRIDS } from './freebuild.js';
import { makeUnit, makeRingUnit, offsetSurface, walk, sRows, multiIntegral, positions, layerMesh, meshCheck, withSeam, seamContext, faceImplicit, polyArea, TAU } from './surface.js';
import { seamKeep, samplePoints } from './joined.js';
import { openingExtras, entryValid } from './openings.js';
import { partAngles, placePartOpenings } from './partring.js';
import { porchAsked, porchFigures, endArches, archProfile } from './porch.js';
import { clipRegion, regionArea, signedArea } from './planclip.js';
import { tessPiece } from './tess.js';
import { msg } from './words.js';

/** Our own figures, not from any standard: how much deeper than the thicker dome's wall two forms must reach into each other to count as joined, mm. */
export const LAP_EXTRA = 100;
/** The check on a trimmed result: how far inside a neighbor's room a point of a trimmed layer may be found (the flat facets of the mesh), mm. */
export const CHECK_TOL = 4;
/** How far inside a neighbor's form a vertex of any other part may reach before it is refused, mm. */
const PART_TOL = 20;
const LAYERS = ['stem', 'shell', 'foam', 'membrane'];
const isFlat = (e) => e.key === 'footing' || e.key === 'footingInner' || e.key === 'slab' || e.group === 'floors';
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const wallOf = (d) => d.foam + d.shell + d.thicken;

/** Why this design cannot take part in a join at all, or null. */
export function joinRefusal(result) {
  const d = result.design;
  if (Array.isArray(d.joined) && d.joined.length) return { code: 'old', vars: {} };
  if (d.shape === 'torus' && d.torusOpen > 0 && d.torusEnds !== 'dome') return { code: 'ringends', vars: {} };
  return null;
}

/** The rings' (or the dome's) form units standing at (dx, dy): the sheets its layers are built on, all with the same F. Each carries its design. */
export function formUnits(result, dx = 0, dy = 0) {
  const d = result.design;
  let units;
  if (d.shape === 'torus') {
    const A = d.torusWidth / 2, R0 = d.diameter / 2 - A, base = { cx: dx, cy: dy, R0, a: A, H: d.height, hs: d.stem };
    if (d.torusOpen > 0) { const { t0, sweep } = partAngles(d); units = [makeRingUnit({ ...base, t0, sweep })]; }
    else units = [makeRingUnit({ ...base, full: true, side: 'outer' }), makeRingUnit({ ...base, full: true, side: 'inner' })];
  } else {
    const m = unitsOf(d)[0];
    units = [makeUnit({ ...m.o, cx: dx, cy: dy })];
  }
  for (const u of units) u.design = d;
  return units;
}

/** Points of a form above and on the floor, and those of its base line, standing at (dx, dy). */
function formSamples(units) {
  const all = [], base = [];
  for (const u of units) {
    const nu = u.kind === 'arc' || u.kind === 'ring' ? 240 : 96;
    all.push(...samplePoints(u, nu, 16));
    const sf = u.surface(u.hs > 0 ? 'stem' : 'dome');
    for (let i = 0; i < nu; i++) base.push(sf.P(i / nu, 0));
  }
  return { all, base };
}
const cache = new WeakMap();
function shapeOf(result) {
  let c = cache.get(result);
  if (!c) { const units = formUnits(result), s = formSamples(units); c = { units, ...s }; cache.set(result, c); }
  return c;
}

/**
 * How dome b, standing (dx, dy, dz) from dome a, relates to it. → { state: 'apart' | 'joined' | 'refused', code?, lap (mm one form reaches into the other),
 * need (mm it takes to count as joined) }.
 */
export function relate(a, b, dx, dy, dz = 0) {
  const A = shapeOf(a), B = shapeOf(b), Fa = A.units[0].F, Fb = B.units[0].F;
  const need = Math.max(wallOf(a.design), wallOf(b.design)) + LAP_EXTRA;
  let lap = -Infinity, aOut = 0, bOut = 0, aBaseOut = 0, bBaseOut = 0;
  for (const p of A.all) { const v = Fb(p[0] - dx, p[1] - dy, p[2] - dz); if (-v > lap) lap = -v; if (v >= 0) aOut++; }
  for (const p of B.all) { const v = Fa(p[0] + dx, p[1] + dy, p[2] + dz); if (-v > lap) lap = -v; if (v >= 0) bOut++; }
  if (!(lap > 0)) return { state: 'apart', lap, need };
  if (Math.abs(dz) > 1) return { state: 'refused', code: 'level', lap, need };
  for (const p of A.base) if (Fb(p[0] - dx, p[1] - dy, 0) >= 0) aBaseOut++;
  for (const p of B.base) if (Fa(p[0] + dx, p[1] + dy, 0) >= 0) bBaseOut++;
  if (!aOut || !bOut || !aBaseOut || !bBaseOut) return { state: 'refused', code: 'inside', lap, need };
  if (lap < need) return { state: 'refused', code: 'graze', lap, need };
  return { state: 'joined', lap, need };
}

// ------------------------------------------------------------------------------------------------ the layers of a dome, alone or cut by neighbors
const minF = (cutters, p) => { let g = Infinity; for (const c of cutters) { const v = c.F(p[0], p[1], p[2]); if (v < g) g = v; } return g; };

/** The openings of a round, oval or long dome, as placed. */
function domeOpenings(d, main) {
  const { kept } = placeOpeningsFree(d, main);
  for (const o of kept) o.entryOK = entryValid(d, main, o);
  return kept;
}

/** Points on the form over an opening (and its frame): [x, y, z] each. */
function openingSamples(d, unit, o) {
  const fw = d.frameWidth > 0 && d.frameExtra > 0 ? d.frameWidth : 0, pad = fw / (o.rRef || 1), z0 = Math.max(0, o.sill - fw), z1 = o.head + fw, pts = [];
  for (let i = 0; i <= 24; i++) {
    const az = o.a0 - pad + ((o.a1 - o.a0 + 2 * pad) * i) / 24;
    for (let j = 0; j <= 24; j++) { const z = z0 + ((z1 - z0) * j) / 24, r = radiusAlong(unit, az, z); if (r > 0) pts.push([unit.cx + r * Math.cos(az), unit.cy + r * Math.sin(az), z]); }
  }
  return pts;
}
function ringOpeningSamples(d, unit, o) {
  const A = unit.a, R0 = unit.R0, H = unit.H, hs = unit.hs, pts = [], sg = o.face === 'inner' ? -1 : 1;
  for (let i = 0; i <= 24; i++) {
    const th = o.a0 + ((o.a1 - o.a0) * i) / 24;
    for (let j = 0; j <= 24; j++) {
      const z = o.sill + ((o.head - o.sill) * j) / 24, r = z <= hs ? A : A * Math.sqrt(Math.max(0, 1 - ((z - hs) / H) ** 2));
      pts.push([unit.cx + (R0 + sg * r) * Math.cos(th), unit.cy + (R0 + sg * r) * Math.sin(th), z]);
    }
  }
  return pts;
}

/** An opening against the neighbors → 'clear' | 'swallowed' (wholly inside one) | 'near'. */
function openingState(pts, cutters, margin) {
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { const g = minF(cutters, p); if (g < lo) lo = g; if (g > hi) hi = g; }
  if (lo >= margin) return 'clear';
  return hi < -20 ? 'swallowed' : 'near';
}

/** The porches of a partial ring: { porchOn, fig, ends: [{ end, arches }] } or null. */
function ringPorches(d, unit) {
  const asked = porchAsked(d), n = asked.filter(Boolean).length;
  if (!n) return null;
  const A = unit.a, R0 = unit.R0, fig = porchFigures(d, { A, R0, sweep: unit.sweep, crownIn: d.stem + d.height - d.foam - d.shell, n });
  if (!fig.ok) return null;
  const t0 = unit.t0, t1 = t0 + unit.sweep, frames = [{ a0: t0 - Math.PI, a1: t0, theta: t0 }, { a0: t1, a1: t1 + Math.PI, theta: t1 }];
  return { fig, ends: [0, 1].filter((i) => asked[i]).map((i) => ({ end: i, theta: frames[i].theta, arches: endArches(frames[i], fig) })) };
}

/** The region a porch's arch takes from the ring's sheet: negative inside (partring.js loftArch cuts the same arches from the revolved ends). */
function archRegion(unit, surf, porch, end, arch) {
  const pr = archProfile(porch.fig), A = unit.a, R0 = unit.R0, th = end.theta, at = [unit.cx + R0 * Math.cos(th), unit.cy + R0 * Math.sin(th)], out = [Math.cos(th + (end.end ? Math.PI / 2 : -Math.PI / 2)), Math.sin(th + (end.end ? Math.PI / 2 : -Math.PI / 2))];
  return (u, s) => {
    const p = surf.P(u, s), x = p[0] - at[0], y = p[1] - at[1];
    let dp = Math.atan2(y, x) - arch.az; dp -= TAU * Math.round(dp / TAU);
    const t = clamp(A * Math.sin(dp), -pr.hw, pr.hw), beyond = x * out[0] + y * out[1];   // beyond the end's plane: only the rounded end has arches
    return Math.max((Math.abs(dp) - porch.fig.half) * A, p[2] - pr.top(t), -beyond, Math.hypot(x, y) - A - 20);   // (and only on this end: the ring comes round past the end's plane elsewhere)
  };
}

/** One part (stem or dome) of one sheet of a ring: the layer volumes and meshes, cut by the neighbors. The ring's counterpart of freebuild.js buildPart. */
function ringSheet(d, unit, part, cutters, openings, porch, grid, O) {
  const surf = unit.surface(part), dp = depths(d, unit.H), hs = unit.hs, R0 = unit.R0;
  const OS = { mem: offsetSurface(surf, dp.mem), form: offsetSurface(surf, dp.form), foamIn: offsetSurface(surf, dp.foamIn), concIn: offsetSurface(surf, dp.concIn) };
  if (cutters.length) {
    const mg = seamMargin(d, cutters), ctx = seamContext(surf, cutters, mg);
    const od = cutters.map((c) => ({ unit: c, dep: depths(c.design, c.H) }));
    for (const k of ['mem', 'form', 'foamIn', 'concIn']) OS[k] = withSeam(OS[k], ctx, od.map((x) => faceImplicit(x.unit, x.dep[k])), mg, surf, k === 'form');
  }
  const regions = [], extraU = [], extraS = [];
  const sAt = (z) => { const q = [0, 0]; let lo = 0, hi = 1; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; surf.zn(0, m, q); if (q[0] < z) lo = m; else hi = m; } return (lo + hi) / 2; };
  const row = (z) => { if (part === 'stem' && z > 0 && z < hs) extraS.push(z / hs); if (part === 'dome' && z > hs && z < unit.top) extraS.push(sAt(z)); };
  const column = (u) => { if (u === null) return; extraU.push(u); const m = unit.mirrorU(u); if (m !== null) extraU.push(m); };
  for (const o of openings) {
    const c = (o.a0 + o.a1) / 2, half = (o.a1 - o.a0) / 2, lo = o.sill > 0 ? o.sill : -1e6, sg = o.face === 'inner' ? -1 : 1;
    const here = unit.full ? unit.side === (o.face === 'inner' ? 'inner' : 'outer') : true;
    if (!here) continue;
    regions.push((u, s) => {
      const p = surf.P(u, s), x = p[0] - unit.cx, y = p[1] - unit.cy;
      let da = Math.atan2(y, x) - c; da = Math.abs(da - TAU * Math.round(da / TAU));
      return Math.max((da - half) * o.rRef, lo - p[2], p[2] - o.head, sg * (R0 - Math.hypot(x, y)));
    });
    column(unit.uAt(o.a0, o.face)); column(unit.uAt(o.a1, o.face)); row(o.sill); row(o.head);
  }
  if (porch) for (const end of porch.ends) for (const arch of end.arches) {
    regions.push(archRegion(unit, surf, porch, end, arch));
    const pr = archProfile(porch.fig), K = grid.IU <= 48 ? 6 : 12;
    for (let k = 0; k <= K; k++) {
      const t = -pr.hw * Math.cos((Math.PI * k) / K);
      column(unit.uAtEnd(end.end, arch.az + Math.asin(clamp(t / unit.a, -1, 1))));
      row(pr.top(clamp(t, -pr.hw, pr.hw)));
    }
  }
  const EPS = 1e-5, seam = seamKeep(cutters);
  const mask = seam || regions.length ? (u, s) => { let g = seam ? seam(surf.P(u, s)) : Infinity; for (const f of regions) { const v = f(u, s) - EPS; if (v < g) g = v; } return g; } : null;
  const nodes = (U, S) => [unit.uNodes(U).slice(0, -1).concat(extraU, unit.breaks).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9).concat([1]), sRows(S, extraS)];
  const keys = [d.membrane > 0 ? 'mem' : null, 'form', d.foam > 0 ? 'foamIn' : null, 'concIn'].filter(Boolean), at = Object.fromEntries(keys.map((k, i) => [k, i]));
  const defs = [d.membrane > 0 ? ['membrane', 'mem', 'form'] : null, d.foam > 0 ? ['foam', 'form', 'foamIn'] : null, ['shell', d.foam > 0 ? 'foamIn' : 'form', 'concIn']].filter(Boolean);
  // a ring's columns go round a long way: the integration grid is finer along it than a dome's
  const [iu, is] = nodes(grid.IU * (unit.full ? 1 : 2), grid.IS), [mu, ms] = nodes(grid.U * (unit.full ? 1 : 2), grid.S);
  const closed = surf.closedTop, domI = walk(iu, is, mask, closed), M = multiIntegral(domI, keys.map((k) => OS[k].X), defs.map(([, a, b]) => [at[a], at[b]]), O);
  const domM = walk(mu, ms, mask, closed), pos = Object.fromEntries(keys.map((k) => [k, positions(domM, OS[k].X)]));
  const layers = {};
  defs.forEach(([name, a, b], l) => { layers[name] = { volume: M.vol[l], areaOuter: M.area[at[a]], mesh: domM.full.length || domM.tris.length ? layerMesh(domM, pos[a], pos[b]) : null }; });
  return { layers };
}

/**
 * Every layer of a dome (alone, or cut by `cutters`) → { stem, shell, foam, membrane: { meshes: [], volume, area, frame } }. `skip` = the numbers of the
 * openings that are left out (wholly inside a neighbor).
 */
export function layersOf(result, cutters = [], opt = {}) {
  const d = result.design, grid = GRIDS[opt.grid] || GRIDS.fine, skip = new Set(opt.skip || []);
  const out = Object.fromEntries(LAYERS.map((k) => [k, { meshes: [], volume: 0, area: 0, frame: 0 }]));
  const units = formUnits(result), O = [0, 0, 0];
  const add = (key, L) => { const o = out[key]; if (L.mesh && L.mesh.indices.length) o.meshes.push(L.mesh); o.volume += L.volume; o.area += L.areaOuter || 0; };
  const parts = d.stem > 0 ? ['stem', 'dome'] : ['dome'];
  if (d.shape === 'torus') {
    const kept = (d.openings.length ? placePartOpenings(d, result.built.layout.meridian, portSpans(d, units[0])).kept : []).filter((o) => !skip.has(o.n));
    const porch = d.torusOpen > 0 ? ringPorches(d, units[0]) : null;
    for (const unit of units) for (const part of parts) {
      const r = ringSheet(d, unit, part, cutters, kept, porch, grid, O);
      for (const [k, L] of Object.entries(r.layers)) add(k === 'shell' && part === 'stem' ? 'stem' : k, L);
    }
  } else {
    const main = units[0], kept = domeOpenings(d, main).filter((o) => !skip.has(o.n));
    const info = { unit: main, depths: depths(d, main.H), seamNormal: false, probeOn: false };
    for (const part of parts) {
      const r = buildPart(d, info, part, cutters, kept, grid, O, true);
      for (const [k, L] of Object.entries(r.layers)) add(k === 'shell' && part === 'stem' ? 'stem' : k, L);
      if (r.frame) { const key = part === 'stem' ? 'stem' : 'shell'; add(key, { mesh: r.frame.mesh, volume: r.frame.volume }); out[key].frame += r.frame.volume; }
    }
  }
  return out;
}
/** The stretches a porch's wall takes of a partial ring (partring.js keeps openings clear of them). */
function portSpans(d, unit) {
  const p = d.torusOpen > 0 ? ringPorches(d, unit) : null;
  return p ? p.ends.map((e) => ({ side: e.end ? 'end' : 'start', wallFrom: p.fig.back / unit.R0, wallTo: (p.fig.back + p.fig.wall) / unit.R0 })) : [];
}

const aloneCache = new WeakMap();
function aloneLayers(result, grid) {
  let c = aloneCache.get(result);
  if (!c) aloneCache.set(result, (c = {}));
  return c[grid] || (c[grid] = layersOf(result, [], { grid }));
}

// ------------------------------------------------------------------------------------------------ the flat parts: footings, slab, floors
/** The plan polygons a flat piece covers: [{ outline, holes, z0, z1 }]. A `rev` piece (a section turned about an axis) becomes its sector; its radii are those at the section's top. */
function flatPolys(pc) {
  if (pc.ext) return [{ outline: pc.outline, holes: pc.holes || [], z0: pc.z0, z1: pc.z1 }];
  const zs = pc.profile.map((p) => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), top = pc.profile.filter((p) => p[1] > z1 - 1e-6).map((p) => p[0]);
  const r1 = Math.max(...top), r0 = Math.min(...top), [cx, cy] = pc.at || [0, 0], sweep = pc.a1 - pc.a0, full = sweep > TAU - 1e-9;
  const n = Math.max(8, Math.ceil((sweep / TAU) * 480));
  const arc = (r, rev) => Array.from({ length: full ? n : n + 1 }, (_, i) => { const a = pc.a0 + (sweep * (rev ? (full ? n - i : n - i) : i)) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  if (full) return [{ outline: arc(r1), holes: r0 > 1 ? [arc(r0, true)] : [], z0, z1 }];
  return [{ outline: r0 > 1 ? [...arc(r1), ...arc(r0, true)] : [...arc(r1), [cx, cy]], holes: [], z0, z1 }];
}

/** A footing, slab or floor split along the seam: the part of its plan that is at least as deep inside this dome's form as inside any neighbor's. → { element, cut (mm³) } or null when nothing changes. */
function clipFlat(e, own, cutters) {
  const parts = [];
  let before = 0, after = 0, beforeA = 0, afterA = 0, changed = false;
  for (const pc of e.pieces) {
    if (!pc.ext && !pc.rev) return null;
    for (const poly of flatPolys(pc)) {
      const z = Math.max(0, poly.z1);   // the footing and the slab are under the floor: the forms are read at the floor
      const g = (x, y) => minF(cutters, [x, y, z]) - own.F(x, y, z);
      const A = Math.abs(signedArea(poly.outline)) - poly.holes.reduce((t, h) => t + Math.abs(signedArea(h)), 0), t = poly.z1 - poly.z0;
      const kept = clipRegion(poly.outline, poly.holes, g, 80);
      const B = regionArea(kept), whole = kept.length === 1 && Math.abs(B - A) < 50;
      if (!whole) changed = true;
      before += A * t; after += whole ? A * t : B * t; beforeA += A; afterA += whole ? A : B;
      for (const r of whole ? [poly] : kept) parts.push({ ext: true, outline: r.outline, holes: r.holes, z0: poly.z0, z1: poly.z1 });
    }
  }
  if (!changed) return null;
  const f = before > 0 ? after / before : 0, qty = { ...e.qty };
  const cut = (qty.volume || 0) * (1 - f);
  if (qty.volume > 0) qty.volume -= cut;
  if (qty.area > 0 && beforeA > 0) qty.area *= afterA / beforeA;
  return { element: { ...e, pieces: parts, qty }, cut };
}

// ------------------------------------------------------------------------------------------------ the checks
/** How many edges of a mesh are not met as often one way as the other: 0 = no hole. (Where a seam passes exactly through a point of a neighbor the solid may pinch: an edge met twice each way, still closed.) */
export function holes(mesh) {
  const I = mesh.indices, E = new Map();
  for (let k = 0; k < I.length; k += 3) for (const [x, y] of [[I[k], I[k + 1]], [I[k + 1], I[k + 2]], [I[k + 2], I[k]]]) { const key = x < y ? x * 4294967296 + y : y * 4294967296 + x; E.set(key, (E.get(key) || 0) + (x < y ? 1 : -1)); }
  let n = 0; for (const v of E.values()) if (v !== 0) n++;
  return n;
}

/**
 * The trimmed layers against every neighbor's inside faces → the deepest any CORNER of their meshes is found in a neighbor's room, mm (0 = none), and `facets`: how much
 * deeper than its own flatness explains the middle of any flat triangle lies (a flat triangle of side L across a curve of radius R sags up to about L² / 8R: R is taken as
 * 1 m, and never more than FACET_CAP is allowed).
 */
export const FACET_CAP = 50;
export function deepestInside(elements, cutters) {
  const rooms = cutters.map((c) => faceImplicit(c, depths(c.design, c.H).concIn));
  const into = (x, y, z) => { if (z < 1) return 0; let w = 0; for (const G of rooms) { const v = -G(x, y, z); if (v > w) w = v; } return w; };
  let corner = 0, facets = 0;
  for (const e of elements) for (const pc of e.pieces) {
    if (!pc.mesh) continue;
    const P = pc.positions, I = pc.indices;
    for (let i = 0; i < P.length; i += 3) { const v = into(P[i], P[i + 1], P[i + 2]); if (v > corner) corner = v; }
    for (let i = 0; i < I.length; i += 3) {
      const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2], v = into((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
      if (!(v > 0)) continue;
      const side = (p, q) => Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]), L = Math.max(side(a, b), side(b, c), side(c, a));
      const over = v - Math.min(FACET_CAP, (L * L) / 8000);
      if (over > facets) facets = over;
    }
  }
  return { corner, facets };
}

/** Does a part that is not trimmed (a door, an entry, a hood, a ramp, a bar) reach into a neighbor? → its name, or null. */
function partInside(e, cutters) {
  const hit = (x, y, z) => z > 1 && minF(cutters, [x, y, z]) < -PART_TOL;
  for (const pc of e.pieces) {
    let m;
    try { m = tessPiece(pc, { segments: 96 }); } catch { m = null; }
    if (!m) continue;
    const P = m.positions, I = m.indices;
    for (let i = 0; i < I.length; i += 3) {
      const v = [0, 1, 2].map((k) => [P[3 * I[i + k]], P[3 * I[i + k] + 1], P[3 * I[i + k] + 2]]);
      const len = Math.max(...[0, 1, 2].map((k) => Math.hypot(v[k][0] - v[(k + 1) % 3][0], v[k][1] - v[(k + 1) % 3][1], v[k][2] - v[(k + 1) % 3][2])));
      const n = clamp(Math.ceil(len / 200), 1, 60);
      for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) {
        const w0 = a / n, w1 = b / n, w2 = 1 - w0 - w1;
        if (hit(w0 * v[0][0] + w1 * v[1][0] + w2 * v[2][0], w0 * v[0][1] + w1 * v[1][1] + w2 * v[2][1], w0 * v[0][2] + w1 * v[1][2] + w2 * v[2][2])) return e.name;
      }
    }
  }
  return null;
}

/** The lowest crest of the seams: the highest point where this dome's form crosses a neighbor's, per neighbor, mm above the floor. */
export function seamCrest(units, cutter) {
  let best = -Infinity;
  for (const u of units) {
    const sf = u.surface('dome'), nu = u.kind === 'arc' || u.kind === 'ring' ? 360 : 90, ns = 40;
    for (let i = 0; i < nu; i++) {
      let prev = null;
      for (let j = 0; j <= ns; j++) {
        const s = j / ns, p = sf.P(i / nu, s), g = cutter.F(p[0], p[1], p[2]);
        if (prev && (prev.g >= 0) !== (g >= 0)) {
          let lo = prev.s, hi = s;
          for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2, q = sf.P(i / nu, mid); if ((cutter.F(q[0], q[1], q[2]) >= 0) === (prev.g >= 0)) lo = mid; else hi = mid; }
          best = Math.max(best, sf.P(i / nu, (lo + hi) / 2)[2]);
        }
        prev = { s, g };
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ what can be told before anything is built
/**
 * The openings and the porches against the neighbors: → { why: { code, vars } } to refuse, else { why: null, swallowed: [opening numbers wholly inside a neighbor], allOpenings }.
 * Cheap (points on the forms only): a host asks it while a dome is still being dragged.
 */
export function frontChecks(result, mine, cutters) {
  const d = result.design;
  const no = (code, vars) => ({ why: { code, vars } });
  const margin = seamMargin(d, cutters);
  const nameOf = (pts) => { let best = cutters[0], v = Infinity; for (const c of cutters) for (const p of pts) { const g = c.F(p[0], p[1], p[2]); if (g < v) { v = g; best = c; } } return best.label; };
  // ---- the openings: clear of every seam, or wholly inside a neighbor (left out while joined); anything between is refused
  const swallowed = [];
  let allOpenings = [];
  if (d.shape === 'torus') allOpenings = d.openings.length ? placePartOpenings(d, result.built.layout.meridian, portSpans(d, mine[0])).kept : [];
  else allOpenings = domeOpenings(d, mine[0]);
  for (const o of allOpenings) {
    const pts = d.shape === 'torus' ? ringOpeningSamples(d, mine[0], o) : openingSamples(d, mine[0], o);
    const state = openingState(pts, cutters, margin);
    if (state === 'near') return no('opening', { n: o.n, kind: o.kind, name: nameOf(pts), clear: Math.round(margin) });
    if (state === 'swallowed') swallowed.push(o.n);
  }
  // ---- a covered porch: the seam may not reach it (the rounded end with its arches, the floor and the framed wall)
  if (d.shape === 'torus' && d.torusOpen > 0) {
    const porch = ringPorches(d, mine[0]);
    if (porch) for (const end of porch.ends) {
      const u = mine[0], pts = [], back = (porch.fig.back + porch.fig.wall) / u.R0, sg = end.end ? -1 : 1;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
        const q = (j / 12) * Math.PI / 2, r = u.a * Math.cos(q), z = u.hs + u.H * Math.sin(q);
        const th = end.theta + (sg * back * i) / 12;
        for (const side of [1, -1]) pts.push([(u.R0 + side * r) * Math.cos(th), (u.R0 + side * r) * Math.sin(th), z], [(u.R0 + side * r) * Math.cos(th), (u.R0 + side * r) * Math.sin(th), (u.hs * j) / 12]);
        // and the rounded end itself: half a turn round the end's own axis, facing away from the tube
        const ph = end.theta + ((end.end ? 1 : -1) * Math.PI * i) / 12, at = [u.R0 * Math.cos(end.theta), u.R0 * Math.sin(end.theta)];
        pts.push([at[0] + r * Math.cos(ph), at[1] + r * Math.sin(ph), z]);
      }
      if (pts.some((p) => minF(cutters, p) < margin)) return no('porch', { n: end.end + 1, name: nameOf(pts), clear: Math.round(margin) });
    }
  }
  return { why: null, swallowed, allOpenings };
}
/** frontChecks for a pair as they would stand: others = [{ result, dx, dy, name }] → the refusal { code, vars } or null. */
export function frontRefusal(result, others) {
  if (!others.length) return null;
  const cutters = others.map((o) => { const u = formUnits(o.result, o.dx, o.dy)[0]; u.label = o.name; return u; });
  return frontChecks(result, formUnits(result), cutters).why;
}

// ------------------------------------------------------------------------------------------------ one dome trimmed
/**
 * Trim one dome by its neighbors. result = its design(); others = [{ result, dx, dy, name }] (where each neighbor's origin stands from this dome's).
 * → { ok: true, elements (the dome's own, in its own axes; untouched elements are the same objects), cut: { key: mm³ taken }, swallowed: [opening numbers],
 *     dropped: [element keys left out with them], deepest (mm, the check), remarks: [{ code, vars }] } or { ok: false, why: { code, vars } }.
 */
export function trimDome(result, others, opt = {}) {
  const original = result.built.elements;
  if (!others.length) return { ok: true, elements: original, cut: {}, swallowed: [], dropped: [], deepest: 0, remarks: [] };
  const no = (code, vars = {}) => ({ ok: false, why: { code, vars } });
  const own = joinRefusal(result);
  if (own) return no(own.code, own.vars);
  const d = result.design, grid = opt.grid || 'fine';
  const mine = formUnits(result);
  const cutters = [];
  for (const o of others) { const r = joinRefusal(o.result); if (r) return no(r.code, { ...r.vars, name: o.name }); const u = formUnits(o.result, o.dx, o.dy)[0]; u.label = o.name; cutters.push(u); }
  const front = frontChecks(result, mine, cutters);
  if (front.why) return { ok: false, why: front.why };
  const { swallowed, allOpenings } = front;
  // ---- parts that belong to a swallowed opening go with it
  const dropped = new Set();
  if (swallowed.length && d.shape !== 'torus' && allOpenings.length) {
    const main = mine[0], rest = allOpenings.filter((o) => !swallowed.includes(o.n));
    const had = openingExtras(d, allOpenings, main).elements.map((e) => e.key), left = new Set(openingExtras(d, rest, main).elements.map((e) => e.key));
    for (const k of had) if (!left.has(k)) dropped.add(k);
  }
  // ---- the layers: the same builder alone and joined
  let alone, joined;
  try { alone = aloneLayers(result, grid); joined = layersOf(result, cutters, { grid, skip: swallowed }); } catch (err) { return no('failed', { name: cutters[0].label, detail: String((err && err.message) || err) }); }
  const cut = {}, elements = [], remarks = [];
  const volumeOf = (L) => L.meshes.reduce((t, m) => t + meshCheck(m).volume, 0);
  for (const e of original) {
    if (dropped.has(e.key)) continue;
    if (LAYERS.includes(e.key)) {
      const A = alone[e.key], J = joined[e.key];
      for (const m of J.meshes) if (holes(m)) return no('failed', { name: cutters[0].label, detail: msg('dome.lib.join.openmesh', { part: e.key }) });
      // what the seam takes: the volumes of the closed solids themselves (alone, then joined; the same builder and grid), scaled by how the builder's own figure for the whole stands to its solid
      const va = volumeOf(A), vj = volumeOf(J), scale = va > 0 ? A.volume / va : 1, taken = (va - vj) * scale;
      if (Math.abs(taken) < 2e-5 * A.volume + 1000) { elements.push(e); continue; }   // this layer is not reached
      if (!(taken > 0) || taken > A.volume * 1.0005 || Math.abs(scale - 1) > 0.01) return no('failed', { name: cutters[0].label, detail: msg('dome.lib.join.volume', { part: e.key }) });
      const qty = { ...e.qty };
      cut[e.key] = taken;
      if (qty.volume > 0) qty.volume = Math.max(0, qty.volume - taken);
      if (qty.area > 0) qty.area = Math.max(0, qty.area - (A.area - J.area));
      if (qty.frame > 0) qty.frame = Math.max(0, qty.frame - (A.frame - J.frame));
      if (!J.meshes.length) continue;
      elements.push({ ...e, pieces: J.meshes.map((m) => ({ mesh: true, positions: m.positions, indices: m.indices })), qty, trimmed: true, props: { ...e.props, JoinedTo: cutters.map((c) => c.label).join(', ') } });
    } else if (isFlat(e)) {
      let r;
      try { r = clipFlat(e, mine[0], cutters); } catch (err) { return no('flat', { part: e.name, name: cutters[0].label, detail: String((err && err.message) || err) }); }
      if (!r) { elements.push(e); continue; }
      cut[e.key] = r.cut;
      if (r.element.pieces.length) elements.push({ ...r.element, trimmed: true });
    } else {
      const bad = partInside(e, cutters);
      if (bad) return no('part', { part: bad, name: cutters[0].label });
      elements.push(e);
    }
  }
  // ---- the check on what was made
  const found = deepestInside(elements.filter((e) => e.trimmed && LAYERS.includes(e.key)), cutters), deepest = found.corner;
  if (found.corner > CHECK_TOL || found.facets > CHECK_TOL) return no('failed', { name: cutters[0].label, detail: msg('dome.lib.join.inside', { mm: Math.round(Math.max(found.corner, found.facets)) }) });
  // ---- remarks
  for (const c of cutters) {
    const crest = seamCrest(mine, c);
    if (crest > -Infinity) {
      const clear = crest - wallOf(d);
      if (clear < d.headroom) remarks.push({ code: 'seam', vars: { name: c.label, clear: Math.round(clear), headroom: d.headroom } });
    }
  }
  for (const n of swallowed) remarks.push({ code: 'swallowed', vars: { n } });
  if (original.some((e) => e.group === 'floors' && cut[e.key] > 0)) remarks.push({ code: 'flooredge', vars: {} });
  return { ok: true, elements, cut, swallowed, dropped: [...dropped], deepest, remarks };
}

// ------------------------------------------------------------------------------------------------ the arrangement
/**
 * Every dome of a model together. domes = [{ id, name, result, at: [x, y], z (the floor's height) }].
 * → { ok: true, domes: Map(id → trimDome's result + { joined: [ids] }), pairs: [[id, id]] } or { ok: false, why: { code, vars: { name, other, … } } }.
 * `only` (a Set of ids): only these domes are trimmed (the others are neighbors only); the pairs are always all found.
 */
export function arrange(domes, opt = {}) {
  const near = new Map(domes.map((a) => [a.id, []])), pairs = [];
  for (let i = 0; i < domes.length; i++) for (let j = i + 1; j < domes.length; j++) {
    const a = domes[i], b = domes[j], dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], dz = (b.z || 0) - (a.z || 0);
    if (Math.hypot(dx, dy) > reach(a.result) + reach(b.result)) continue;
    const r = relate(a.result, b.result, dx, dy, dz);
    if (r.state === 'apart') continue;
    // `opt.changed`: a pair neither of which is being changed is not judged again (it never stops somebody else's move)
    const theirs = opt.changed && !opt.changed.has(a.id) && !opt.changed.has(b.id);
    if (theirs && (r.state === 'refused' || joinRefusal(a.result) || joinRefusal(b.result))) continue;
    if (r.state === 'refused') return { ok: false, why: { code: r.code, vars: { name: a.name, other: b.name, lap: Math.round(r.lap), need: Math.round(r.need) } }, ids: [a.id, b.id] };
    for (const [x, y] of [[a, b], [b, a]]) { const bad = joinRefusal(x.result); if (bad) return { ok: false, why: { code: bad.code, vars: { name: x.name, other: y.name } }, ids: [a.id, b.id] }; }
    near.get(a.id).push(b); near.get(b.id).push(a); pairs.push([a.id, b.id]);
  }
  const out = new Map();
  for (const a of domes) {
    if (opt.only && !opt.only.has(a.id)) continue;
    const others = near.get(a.id).map((b) => ({ result: b.result, dx: b.at[0] - a.at[0], dy: b.at[1] - a.at[1], name: b.name }));
    const r = trimDome(a.result, others, opt);
    if (!r.ok) return { ok: false, why: { code: r.why.code, vars: { other: r.why.vars.name, ...r.why.vars, name: a.name } }, ids: [a.id] };
    out.set(a.id, { ...r, joined: near.get(a.id).map((b) => b.id) });
  }
  return { ok: true, domes: out, pairs, near: new Map([...near].map(([k, v]) => [k, v.map((b) => b.id)])) };
}
/** How far from its own origin anything of a dome stands in plan, mm. */
export function reach(result) {
  let r = 0;
  for (const p of shapeOf(result).base) r = Math.max(r, Math.hypot(p[0], p[1]));
  return r + result.design.footingWidth;
}
/** The plan outline of a dome's form at its floor, in its own axes: loops [[x, y]…] (a full ring has two). For picking and dragging it in a plan. */
export function footprint(result) {
  const units = shapeOf(result).units;
  return units.map((u) => { const sf = u.surface(u.hs > 0 ? 'stem' : 'dome'), nn = u.uNodes(144); nn.pop(); return nn.map((t) => { const p = sf.P(t, 0); return [p[0], p[1]]; }); });
}
export { polyArea, needsFree };
