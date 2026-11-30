/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ramps.js — raised floor areas, ways down from them (steps, straight ramps) and ramps round the inside of the dome (0.12 DOME.11, lane ramps).
 * Host-free and DOM-free; millimetres; plain `for` loops in the numeric code (a forEach with an index once misbehaved under Node 24: see harmonic.js).
 *
 * INPUT (read from `raw` by cleanRampInput, nothing in model.js; none of it is a norm value: every figure is the person's, else a STARTING FIGURE labelled
 * "not from a standard", `from.<field> = 'start'`; BimCraft's own Ramp tool planning values are reused as the ramp starts):
 *   platforms: [{ at: 'opening' | 'free', opening (n), cx, cy, turn (free), depth, width, height, on (0 = the dome's floor, n = floor n),
 *                 downs: [{ kind: 'steps' | 'ramp', side: 'far' | 'left' | 'right' | 'near', offset, width, maxRiser, going, slope (run per rise: 12 = 1:12),
 *                           landingEvery, landing, thickness }] }]                                        (max 6, max 4 ways down each)
 *   perimeterRamps: [{ from (0 = ground, n = floor n), to (floor n), start (deg), dir: 'ccw' | 'cw', width, slope, landingEvery, landing, gap, thickness }]   (max 3)
 *
 * WHAT IS BUILT. A platform is one solid from the floor it stands on up to its top (an IfcSlab, FLOOR, "Raised floor"; a solid, not a slab on edge walls:
 * its volume is all counted), an `ext` prism whose edge follows the inside face of the concrete (the smaller of the faces at its foot and its top). Steps are
 * one IfcStair holding one IfcStairFlight whose treads are `ext` prisms; a ramp down is an IfcRamp holding IfcRampFlight meshes and landing IfcSlab (LANDING)
 * meshes; the perimeter ramp is an IfcRamp (USERDEFINED "Curved ramp") holding its flights and landings as closed meshes of vertical thickness `thickness`.
 * A guard or handrail is not modelled. No slope, riser or headroom is checked against a code: the figures are the person's.
 *
 * THE ROOM. The inside face of the concrete of the MAIN dome (a joined design: the first dome's own face; said). A round dome: exact from its meridian
 * (offsetCurve, 800 pieces). An oval or long plan: tables of the ray radius R(theta, z) and the ceiling from the unit's own inside-face sections
 * (freebuild.js innerSection), z levels dense toward the crown. Everything below asks the room only: R(theta, z), P(theta, z), nin(theta, z), ceil(x, y).
 *
 * THE PERIMETER RAMP. Stations step round the dome by the outer edge's azimuth theta; at each the outer edge is the inside face AT THE RAMP'S OWN HEIGHT (the
 * smaller of the faces at the walking surface and at its underside), moved in by the gap; the centre line is half the width further in, the inner edge the
 * width. The height rises along the centre line's PLAN length s: slope = rise / plan run (1:k), flat for a landing; so the ramp spirals inward as it climbs on a
 * dome. Length = sqrt(plan² + rise²) summed along the centre line; area = the plan area of the band; volume = the meshes' (vertical thickness; a 1 mm foot at
 * the floor it leaves, so the first stretch is a wedge). Headroom = the ceiling above the ramp's surface at the outer edge, centre and inner edge.
 */
import { meridian, offsetCurve, thicknessAt, radiusAt } from './geometry.js';
import { innerSection } from './freebuild.js';
import { tableRoomOf, joinedRoom, unitRoom, torusRoom } from './rampsroom.js';   // 0.12 DOME.13 (ramps2)
import { polyArea, inPoly, meshCheck } from './surface.js';
import { el } from './build.js';
import { punchFloor, reshapeFloor } from './floors.js';
import { clipToBand } from './ringareas.js';   // 0.12 DOME.34 (ring): raised and sunk areas on a ring
import { lengthText } from './units.js';
import { msg } from './words.js';
import { cleanGuardInput, buildRun, railElement, offsetRun, edgeRuns, minusGaps } from './guards.js';   // 0.12 DOME.13 (ramps2)

const TAU = 2 * Math.PI, DEG = Math.PI / 180;
export const MAX_PLATFORMS = 6, MAX_PRAMPS = 3, MAX_DOWNS = 4;
// 0.12 DOME.13 (ramps2): sunk areas, curved ways down, the fit of a perimeter ramp, rails per side
export const FITS = ['gap', 'wide', 'widening'], PR_WALLS = ['outer', 'inner'], CURVES = ['left', 'right'];
export const RAIL_STRAIGHT = ['none', 'left', 'right', 'both'], RAIL_CURVED = ['none', 'inner', 'outer', 'both'], RAIL_PLAT = ['none', 'edges'];
/** Starting figures, NOT from any standard (the ramp ones are BimCraft's own Ramp tool planning values, model-ramps.js RAMP_DEFAULTS: 1:12, 30 in between landings, 60 in landings, 6 in thick, 48 in wide). */
export const RAMP_START = { slope: 12, landingEvery: 30 * 25.4, landing: 60 * 25.4, thickness: 6 * 25.4, width: 48 * 25.4, stepsWidth: 1000, maxRiser: 180, going: 280, radius: 3000, wall: 6 * 25.4, pitSlab: 6 * 25.4 };
const PLAT_LIMITS = { opening: [1, 12], depth: [500, 30000], width: [500, 30000], height: [50, 3000], cx: [-100000, 100000], cy: [-100000, 100000], turn: [-360, 360], on: [0, 6], wall: [50, 1000], slab: [50, 600] };
const DOWN_LIMITS = { width: [300, 10000], maxRiser: [50, 400], going: [100, 600], slope: [3, 50], landingEvery: [0, 3000], landing: [500, 10000], thickness: [50, 600], offset: [-30000, 30000], radius: [500, 30000] };
const PR_LIMITS = { from: [0, 6], to: [1, 6], start: [-360, 720], width: [500, 6000], slope: [3, 50], landingEvery: [0, 3000], landing: [500, 10000], gap: [0, 5000], thickness: [50, 600] };
export const SIDES = ['far', 'left', 'right', 'near'], DOWN_KINDS = ['steps', 'ramp', 'curved'], DIRS = ['ccw', 'cw'], AT = ['opening', 'free'];
const COLOR = { platform: '#c4c4bc', steps: '#b4b4ac', ramp: '#a9a9a1' };
const empty = (v) => v === undefined || v === null || v === '';
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ---------------------------------------------------------------------------------------------------------------- input
/** → { platforms, pramps, problems: [{ field, why, n, part?, lo?, hi? }], count }. Never throws; a row out of range is refused and said. */
export function cleanRampInput(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}, problems = [], platforms = [], pramps = [];
  const must = (o, k, lim, n, field, v = o[k]) => {
    const x = Number(v);
    if (empty(v) || !Number.isFinite(x) || x < lim[k][0] || x > lim[k][1]) { problems.push({ field, why: k === 'height' && Number(v) < 0 ? 'sunk' : 'range', n, part: k, lo: lim[k][0], hi: lim[k][1] }); return null; }
    return x;
  };
  const opt = (o, k, lim, n, field, start, from) => {
    const v = o[k];
    if (empty(v)) { from[k] = 'start'; return start; }
    const x = Number(v);
    if (!Number.isFinite(x) || x < lim[k][0] || x > lim[k][1]) { problems.push({ field, why: 'range', n, part: k, lo: lim[k][0], hi: lim[k][1] }); from[k] = 'start'; return start; }
    from[k] = 'yours'; return x;
  };
  const pl = Array.isArray(src.platforms) ? src.platforms : [];
  if (pl.length > MAX_PLATFORMS) problems.push({ field: 'platforms', why: 'many', hi: MAX_PLATFORMS });
  for (let i = 0; i < Math.min(pl.length, MAX_PLATFORMS); i++) {
    const p = pl[i], n = i + 1;
    if (!p || typeof p !== 'object') { problems.push({ field: 'platforms', why: 'row', n }); continue; }
    const out = { n, at: AT.includes(p.at) ? p.at : 'opening', downs: [], from: {} };
    let bad = false;
    for (const k of ['depth', 'width', 'height']) { const v = must(p, k, PLAT_LIMITS, n, 'platforms'); if (v === null) bad = true; else out[k] = v; }
    if (out.at === 'opening') { const v = must({ opening: empty(p.opening) ? 1 : p.opening }, 'opening', PLAT_LIMITS, n, 'platforms'); if (v === null) bad = true; else out.opening = Math.round(v); }
    else for (const k of ['cx', 'cy']) { const v = must({ [k]: empty(p[k]) ? 0 : p[k] }, k, PLAT_LIMITS, n, 'platforms'); if (v === null) bad = true; else out[k] = v; }
    out.turn = 0;
    if (!empty(p.turn)) { const v = must(p, 'turn', PLAT_LIMITS, n, 'platforms'); if (v === null) bad = true; else out.turn = v; }
    out.on = 0;
    if (!empty(p.on)) { const v = must(p, 'on', PLAT_LIMITS, n, 'platforms'); if (v === null) bad = true; else out.on = Math.round(v); }
    // 0.12 DOME.13 (ramps2): a SUNK area (a pit in the slab, or a dropped part of an upper floor): `height` is then how far it is lowered
    out.sunk = p.sunk === true || p.sunk === 'true' || p.sunk === 1;
    if (out.sunk) { out.wall = opt(p, 'wall', PLAT_LIMITS, n, 'platforms', RAMP_START.wall, out.from); out.slab = empty(p.slab) ? null : opt(p, 'slab', PLAT_LIMITS, n, 'platforms', RAMP_START.pitSlab, out.from); if (out.slab === null) out.from.slab = 'start'; }
    out.rail = RAIL_PLAT.includes(p.rail) ? p.rail : (p.rail === 'both' ? 'edges' : undefined);
    if (bad) continue;
    const dl = Array.isArray(p.downs) ? p.downs : [];
    if (dl.length > MAX_DOWNS) problems.push({ field: 'platforms', why: 'manydowns', n, hi: MAX_DOWNS });
    for (let j = 0; j < Math.min(dl.length, MAX_DOWNS); j++) {
      const q = dl[j];
      if (!q || typeof q !== 'object') continue;
      const kind = DOWN_KINDS.includes(q.kind) ? q.kind : 'steps', from = {}, dn = { n: j + 1, kind, side: SIDES.includes(q.side) ? q.side : 'far', from };
      dn.offset = opt(q, 'offset', DOWN_LIMITS, n, 'platforms', 0, {});
      dn.width = opt(q, 'width', DOWN_LIMITS, n, 'platforms', kind === 'steps' ? RAMP_START.stepsWidth : RAMP_START.width, from);
      dn.rail = (kind === 'curved' ? RAIL_CURVED : RAIL_STRAIGHT).includes(q.rail) ? q.rail : undefined;
      if (kind === 'steps') { dn.maxRiser = opt(q, 'maxRiser', DOWN_LIMITS, n, 'platforms', RAMP_START.maxRiser, from); dn.going = opt(q, 'going', DOWN_LIMITS, n, 'platforms', RAMP_START.going, from); }
      else {
        if (kind === 'curved') { dn.radius = opt(q, 'radius', DOWN_LIMITS, n, 'platforms', RAMP_START.radius, from); dn.curve = CURVES.includes(q.curve) ? q.curve : 'left'; dn.radiusFrom = q.radiusFrom === 'edge' ? 'edge' : 'typed'; }
        dn.slope = opt(q, 'slope', DOWN_LIMITS, n, 'platforms', RAMP_START.slope, from); dn.landingEvery = opt(q, 'landingEvery', DOWN_LIMITS, n, 'platforms', RAMP_START.landingEvery, from);
        dn.landing = opt(q, 'landing', DOWN_LIMITS, n, 'platforms', RAMP_START.landing, from); dn.thickness = opt(q, 'thickness', DOWN_LIMITS, n, 'platforms', RAMP_START.thickness, from);
      }
      out.downs.push(dn);
    }
    platforms.push(out);
  }
  const pr = Array.isArray(src.perimeterRamps) ? src.perimeterRamps : [];
  if (pr.length > MAX_PRAMPS) problems.push({ field: 'perimeterRamps', why: 'many', hi: MAX_PRAMPS });
  for (let i = 0; i < Math.min(pr.length, MAX_PRAMPS); i++) {
    const p = pr[i], n = i + 1;
    if (!p || typeof p !== 'object') { problems.push({ field: 'perimeterRamps', why: 'row', n }); continue; }
    const from = {}, out = { n, dir: DIRS.includes(p.dir) ? p.dir : 'ccw', from };
    let bad = false;
    out.fromFloor = 0;
    if (!empty(p.from)) { const v = must(p, 'from', PR_LIMITS, n, 'perimeterRamps'); if (v === null) bad = true; else out.fromFloor = Math.round(v); }
    { const v = must({ to: empty(p.to) ? out.fromFloor + 1 : p.to }, 'to', PR_LIMITS, n, 'perimeterRamps'); if (v === null) bad = true; else out.toFloor = Math.round(v); }
    out.start = 0;
    if (!empty(p.start)) { const v = must(p, 'start', PR_LIMITS, n, 'perimeterRamps'); if (v === null) bad = true; else out.start = v; }
    if (bad) continue;
    out.width = opt(p, 'width', PR_LIMITS, n, 'perimeterRamps', RAMP_START.width, from);
    out.slope = opt(p, 'slope', PR_LIMITS, n, 'perimeterRamps', RAMP_START.slope, from);
    out.landingEvery = opt(p, 'landingEvery', PR_LIMITS, n, 'perimeterRamps', RAMP_START.landingEvery, from);
    out.landing = opt(p, 'landing', PR_LIMITS, n, 'perimeterRamps', RAMP_START.landing, from);
    out.gap = empty(p.gap) ? 0 : opt(p, 'gap', PR_LIMITS, n, 'perimeterRamps', 0, {});
    out.thickness = opt(p, 'thickness', PR_LIMITS, n, 'perimeterRamps', RAMP_START.thickness, from);
    // 0.12 DOME.13 (ramps2): how the ramp meets the shell ('gap' = today's, the engine's default; the panel gives a NEW ramp 'widening'), which wall of a ring, the rail
    out.fit = FITS.includes(p.fit) ? p.fit : 'gap'; from.fit = FITS.includes(p.fit) ? 'yours' : 'start';
    out.wall = PR_WALLS.includes(p.wall) ? p.wall : 'outer';
    out.follow = empty(p.follow) || p.follow === 'all' ? 'all' : Math.max(0, Math.min(4, Math.round(Number(p.follow)) || 0));
    out.rail = RAIL_CURVED.includes(p.rail) ? p.rail : undefined;
    pramps.push(out);
  }
  const guards = cleanGuardInput(src.guards); problems.push(...guards.problems);
  return { platforms, pramps, guards, problems, count: platforms.length + pramps.length };
}

// ---------------------------------------------------------------------------------------------------------------- the room
const circle = (r, n = 1440) => { const o = []; for (let i = 0; i < n; i++) { const t = (TAU * i) / n; o.push([r * Math.cos(t), r * Math.sin(t)]); } return o; };

/** A round dome's room, exact from its meridian. cx, cy = 0. */
function roundRoom(d) {
  const m = meridian(d), a = d.diameter / 2, hs = d.stem, tf = d.foam, tb = d.shell + d.thicken;
  const concIn = offsetCurve(m, (z) => tf + thicknessAt(d, z), 800);
  const rIn = hs > 0 ? a - tf - tb : radiusAt(concIn, 0);
  const line = [[rIn, hs]];
  for (let i = 0; i < concIn.length; i++) if (concIn[i][1] > 0) line.push([concIn[i][0], concIn[i][1] + hs]);
  const crown = hs + d.height - tf - d.shell;
  const R1 = (z) => (z <= hs ? rIn : radiusAt(line, z));
  let mono = true; for (let i = 1; i < line.length; i++) if (!(line[i][0] <= line[i - 1][0])) { mono = false; break; }
  const ceilR = (rho) => {   // from the crown down: the first crossing of the radius (an upper branch for a sphere taller than a half)
    if (mono) {   // the radius only falls going up: binary search, then the same topmost segment the scan below would find (a vertical stretch at exactly rho is walked to its top)
      const n = line.length;
      let lo = 1, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (line[mid][0] <= rho) hi = mid; else lo = mid + 1; }
      let i = lo;
      if (i < n) {
        while (i + 1 < n && line[i][0] >= rho) i++;
        const p = line[i - 1], q = line[i];
        if (q[0] <= rho && rho <= p[0]) return p[0] === q[0] ? q[1] : q[1] + ((rho - q[0]) / (p[0] - q[0])) * (p[1] - q[1]);
      }
      return rho <= 0 ? crown : null;
    }
    for (let i = line.length - 1; i >= 1; i--) {
      const p = line[i - 1], q = line[i];
      if (q[0] <= rho && rho <= p[0]) return p[0] === q[0] ? q[1] : q[1] + ((rho - q[0]) / (p[0] - q[0])) * (p[1] - q[1]);
    }
    return rho <= 0 ? crown : null;
  };
  const room = {
    kind: 'round', cx: 0, cy: 0, hs, crown,
    R: (th, z) => R1(z), ceilRho: (th, rho) => ceilR(rho),
    loop: (z) => circle(R1(z)),
    nin: (th) => [-Math.cos(th), -Math.sin(th)], tangent: (th) => [-Math.sin(th), Math.cos(th)],
  };
  return room;
}

/** An oval or long plan's room: the unit's own inside-face sections, ray-cast at A azimuths, J levels dense toward the crown (rampsroom.js tableRoomOf). */
function tableRoom(d, info, coarse) {
  const unit = info.unit, dome = info.OS.dome.concIn;
  return tableRoomOf({ cx: unit.cx, cy: unit.cy, stems: unit.hs > 0 ? [unit.hs] : [], crown: dome.raw(0, 1)[2], kind: unit.kind, polyAt: (z, A) => innerSection(info, z, A) }, coarse);
}

/**
 * The room of a design, or { fail } . opt: grid ('coarse'), wall ('outer' | 'inner': a ring's wall), follow ('all' | a dome's number: joined domes), zTop (the height a
 * ramp climbs to). Joined domes: the union of the domes' inside faces (the first dome's own face when no such room exists: room.joinedNote = 'first').
 */
export function makeRoom(d, built, opt = {}) {
  const coarse = opt.grid === 'coarse';
  let room;
  if (d.shape === 'torus') {
    room = torusRoom(d, built, opt.wall);
    if (room.fail) return room;
  } else {
    const infos = built.layout && built.layout.infos, info = infos && infos[0];
    const joined = Array.isArray(d.joined) && d.joined.length > 0 && infos && infos.length > 1;
    const first = () => (!info || info.unit.kind === 'round' ? roundRoom(d) : tableRoom(d, info, coarse));
    if (joined) {
      const f = opt.follow;
      if (f !== undefined && f !== 'all') { room = unitRoom(infos, Math.min(Number(f) || 0, infos.length - 1), coarse); }
      else { room = joinedRoom(infos, coarse, opt.zTop || 0); if (room.fail) { room = first(); room.joinedNote = 'neck'; } }
    } else room = first();
    room.joined = Array.isArray(d.joined) && d.joined.length > 0;
  }
  if (room.joined === undefined) room.joined = false;
  room.ceil = room.ceilXY ? room.ceilXY : (x, y) => { const dx = x - room.cx, dy = y - room.cy; return room.ceilRho(Math.atan2(dy, dx), Math.hypot(dx, dy)); };
  return room;
}

// ---------------------------------------------------------------------------------------------------------------- plan and mesh helpers
const ptP = (room, th, z) => { const r = room.R(th, z); return [room.cx + r * Math.cos(th), room.cy + r * Math.sin(th)]; };
/** Sutherland-Hodgman: the part of `subj` (any polygon) inside the convex counter-clockwise `clip`. */
function clipConvex(subj, clip) {
  let out = subj;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], inp = out; out = [];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
  }
  return out;
}
const sArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
const absArea = (p) => Math.abs(polyArea(p));
/** A plan frame: origin, unit direction e, lateral l = e turned a quarter counter-clockwise. at(u, v) → [x, y]. */
const frameOf = (ox, oy, ex, ey) => Object.defineProperty({ ox, oy, ex, ey }, 'at', { value: (u, v) => [ox + u * ex - v * ey, oy + u * ey + v * ex], enumerable: false });   // 0.12 DOME.32: `at` is a method, not data: not enumerable, so the result is structured-clone safe
const rectPoly = (f, u0, u1, v0, v1) => [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
const toward = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy) || 1; return [dx / h, dy / h]; };
const pointSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 > 0 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const distPoly = (loop, x, y) => { let m = Infinity; for (let i = 0; i < loop.length; i++) { const d = pointSeg([x, y], loop[i], loop[(i + 1) % loop.length]); if (d < m) m = d; } return m; };
/** How far a plan polygon sticks out of a loop (mm, 0 = inside): boundary points and an interior grid. */
function overshoot(poly, loop) {
  let by = 0, miss = 0, total = 0;
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const step = Math.max(120, Math.sqrt(((x1 - x0) * (y1 - y0)) / 2500));
  const test = (x, y) => { total++; if (!inPoly(loop, x, y)) { miss++; const dd = distPoly(loop, x, y); if (dd > by) by = dd; } };
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) test(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n); }
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (inPoly(poly, x, y)) test(x, y);
  return { by, share: total ? miss / total : 0 };
}
/**
 * A closed triangle mesh swept through cross-sections: secs[i] = [A, B, C, D] (3D points round the section: top, top, bottom, bottom). Outward wound (the
 * sign of its volume decides). → { positions, indices, volume, area, open }.
 */
function sweepMesh(secs) {
  const n = secs.length, positions = [], indices = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) positions.push(secs[i][k][0], secs[i][k][1], secs[i][k][2]);
  // the top and the bottom quads of a ramp that climbs while it turns are twisted: both are cut along the SAME diagonal (outer at i to inner at i + 1) so that the
  // twist's volume cancels between them and the thickness stays the thickness
  const v = (i, k) => 4 * i + k, quad = (a, b, c, e, alt = false) => { if (alt) indices.push(a, b, e, b, c, e); else indices.push(a, b, c, a, c, e); };
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(v(i, k), v(i, k2), v(i + 1, k2), v(i + 1, k), k === 2); }
  quad(v(0, 0), v(0, 3), v(0, 2), v(0, 1));
  quad(v(n - 1, 0), v(n - 1, 1), v(n - 1, 2), v(n - 1, 3));
  let c = meshCheck({ positions, indices });
  if (c.volume < 0) { for (let i = 0; i < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t; } c = meshCheck({ positions, indices }); }
  return { positions, indices, volume: c.volume, area: c.area, open: c.open };
}
const sec4 = (f, u, hw, zt, zb) => { const a = f.at(u, hw), b = f.at(u, -hw); return [[a[0], a[1], zt], [b[0], b[1], zt], [b[0], b[1], zb], [a[0], a[1], zb]]; };

// ---------------------------------------------------------------------------------------------------------------- platforms and the ways down
/** The legs of a straight stretch: [{ kind: 'flight' | 'landing', s0, s1, z0, z1 }] from the top (z = top) down by `rise`, flights of at most `every` rise, landings `landing` long. */
export function straightLegs(top, rise, slope, every, landing) {
  const nF = every > 0 ? Math.max(1, Math.ceil(rise / every - 1e-9)) : 1, rf = rise / nF, legs = [];
  let s = 0;
  for (let i = 0; i < nF; i++) {
    legs.push({ kind: 'flight', s0: s, s1: s + rf * slope, z0: top - i * rf, z1: top - (i + 1) * rf }); s += rf * slope;
    if (i < nF - 1) { legs.push({ kind: 'landing', s0: s, s1: s + landing, z0: top - (i + 1) * rf, z1: top - (i + 1) * rf }); s += landing; }
  }
  return { legs, flights: nF, run: s };
}

function floorTop(ctx, n) { return n === 0 ? 0 : ctx.d.floors[n - 1] ? ctx.d.floors[n - 1].level : null; }
const floorUsed = (ctx, n) => n === 0 || !!(ctx.floorRows[n - 1] && ctx.floorRows[n - 1].used);

// ---------------------------------------------------------------------------------------------------------------- 0.12 DOME.13 (ramps2): guards, sunk areas
/** A platform's edge from its frame: the edge's midpoint, the direction out of the platform, the direction along the edge. */
function sideEdge(fr, side) {
  const f = fr.f, uc = fr.uc, W = fr.hw;
  if (side === 'far') return { m: f.at(fr.u1, 0), w: [f.ex, f.ey], q: [-f.ey, f.ex], half: W };
  if (side === 'near') return { m: f.at(fr.u0, 0), w: [-f.ex, -f.ey], q: [-f.ey, f.ex], half: W };
  if (side === 'left') return { m: f.at(uc, W), w: [-f.ey, f.ex], q: [f.ex, f.ey], half: (fr.u1 - fr.u0) / 2 };
  return { m: f.at(uc, -W), w: [f.ey, -f.ex], q: [f.ex, f.ey], half: (fr.u1 - fr.u0) / 2 };
}
const isConvex = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (z < -1e-6) s++; } return s === 0; };
/** A convex counter-clockwise polygon moved in by w on every side (half-plane by half-plane), or null when nothing is left. */
function insetConvex(poly, w) {
  let out = poly.map((q) => q.slice());
  for (let i = 0; i < poly.length && out.length >= 3; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    const side = (q) => ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L - w, inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const q = inp[j], r = inp[(j + 1) % inp.length], sq = side(q), sr = side(r);
      if (sq >= 0) out.push(q);
      if ((sq >= 0) !== (sr >= 0)) { const t = sq / (sq - sr); out.push([q[0] + t * (r[0] - q[0]), q[1] + t * (r[1] - q[1])]); }
    }
  }
  return out.length >= 3 && sArea(out) > 1 ? out : null;
}
/** A closed counter-clockwise polygon moved inward by w (mitred corners): for a room's loop, which needs no convexity. */
function insetClosed(loop, w) {
  const ring = loop.length > 3 && Math.hypot(loop[0][0] - loop[loop.length - 1][0], loop[0][1] - loop[loop.length - 1][1]) < 1e-6 ? loop.slice(0, -1) : loop, n = ring.length;
  const ext = [ring[n - 1], ...ring, ring[0]], o = offsetRun(ext, w, false);
  return o.slice(1, n + 1);
}
/** Where a flat-sided way down meets the edge: the stretch of the platform's edge it opens, [[x, y], [x, y]]. */
/** How far inside an edge a guard's line stands: half a post and 1 mm of clearance, so no post touches the shell. */
const railIn = (cfg) => cfg.postSize / 2 + 1;
const gapSeg = (M, q, W) => [[M[0] - q[0] * W / 2, M[1] - q[1] * W / 2], [M[0] + q[0] * W / 2, M[1] + q[1] * W / 2]];

/** Guards round a polygon's open edges. → { element, runs } or null. poly counter-clockwise; zTop = the deck the guard stands on; inwardBy = how far the guard's line is inside the edge. */
function edgeGuard(ctx, key, name, poly, loop, zTop, gaps, inwardBy, drop, level) {
  const cfg = ctx.guards;
  if (!cfg.guard || !(drop > cfg.drop)) return null;
  const runs2 = edgeRuns(poly, (a, b) => { if (loop && distPoly(loop, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 25) return []; return minusGaps(a, b, gaps); });
  const runs = runs2.map((r) => buildRun(cfg, 'guard', offsetRun(r, inwardBy).map((q) => [q[0], q[1], zTop]), { posts: true })).filter((r) => r.length > 0);
  if (!runs.length) return null;
  const e = railElement(key, name, 'guard', runs, { level });
  return e ? { element: e, runs } : null;
}

/**
 * The rails along one side of a way down. chain = the 3D line of the walking surface (in the order of the way down); zb = the ground beside it (the drop at a point is its z less zb);
 * foot(s, p) = the foot of a post. Where the drop exceeds the typed limit: a guard (and a handrail on its posts when a handrail height is typed); where it does not: a handrail on its own posts.
 */
function sideRails(cfg, chain, zb, foot) {
  const G = [], H = [], lim = zb + cfg.drop, pieces = [];
  let cur = [chain[0]], g = chain[0][2] > lim;
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1], b = chain[i], ga = a[2] > lim, gb = b[2] > lim;
    if (ga !== gb) { const t = (lim - a[2]) / (b[2] - a[2]), m = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), lim]; cur.push(m); pieces.push({ g, pts: cur }); cur = [m, b]; g = gb; }
    else cur.push(b);
  }
  pieces.push({ g, pts: cur });
  for (const pc of pieces) {
    if (pc.pts.length < 2) continue;
    if (pc.g && cfg.guard) { G.push(buildRun(cfg, 'guard', pc.pts, { foot, posts: true })); if (cfg.hand) H.push(buildRun(cfg, 'hand', pc.pts, { foot, posts: false })); }
    else if (cfg.hand) H.push(buildRun(cfg, 'hand', pc.pts, { foot, posts: true }));
  }
  return { guards: G.filter((r) => r.length > 0), hands: H.filter((r) => r.length > 0) };
}
/** Guard and handrail elements for a set of rail runs: [guard element?, handrail element?] named from `key`. */
function railElements(key, name, rails, level) {
  const out = [];
  if (rails.guards.length) { const e = railElement(key + 'guard', 'Guard, ' + name, 'guard', rails.guards, { level }); if (e) out.push(e); }
  if (rails.hands.length) { const e = railElement(key + 'hand', 'Handrail, ' + name, 'hand', rails.hands, { level }); if (e) out.push(e); }
  return out;
}

/**
 * A SUNK area: a part of the floor lowered by `height`. On the ground floor a pit in the slab: the slab gets a hole, there is a lower slab (thickness `slab`) and
 * edge walls (thickness `wall`, inside the hole's outline) up to the floor, and the dig (the earth under the old slab down to the new slab's underside) is counted.
 * On an upper floor a dropped part of the slab: a hole in the floor, a lower slab of the floor's own thickness and the same edge walls; the clear height under it is checked
 * against the headroom for the floor below. Ways up out of it are the steps and ramps of a raised area, climbing instead of descending; the outline is kept 20 mm clear of the wall.
 */
function buildSunk(p, ctx) {
  const { d, room, kept, U } = ctx, remarks = [], problems = [], cfg = ctx.guards;
  const row = { n: p.n, at: p.at, opening: p.opening || null, height: p.height, on: p.on, sunk: true, used: false, remarks, area: 0, volume: 0, neckArea: 0, headroomArea: 0, share: 1, downs: [], offer: null, from: p.from };
  const bad = (code, vars = {}) => { problems.push({ code, vars: { n: p.n, ...vars } }); remarks.push(code); return { row, elements: [], problems }; };
  if (!floorUsed(ctx, p.on) || floorTop(ctx, p.on) === null) return bad('platform.floor', { floor: p.on });
  const g = floorTop(ctx, p.on), zl = g - p.height, fl = p.on > 0 ? d.floors[p.on - 1] : null;
  const slabEl = p.on === 0 ? ctx.built.elements.find((x) => x.key === 'slab') : null;
  const T = p.slab !== null && p.slab !== undefined ? p.slab : p.on > 0 ? fl.thickness : d.slab > 0 ? d.slab : RAMP_START.pitSlab;
  row.slabFrom = p.from.slab === 'yours' ? 'yours' : p.on > 0 || d.slab > 0 ? 'floor' : 'start';
  const below = p.on > 1 ? d.floors[p.on - 2].level : 0;
  row.under = zl - T; row.below = below; row.clear = zl - T - below;
  if (p.on > 0 && !(row.clear > 1)) return bad('sunk.deep', { height: U(p.height), clear: U(row.clear) });
  if (p.on === 0 && !(p.height + T < 20000)) return bad('sunk.deep', { height: U(p.height), clear: U(0) });
  if (p.on > 0 && row.clear < d.headroom) { remarks.push('sunk.headroom'); problems.push({ code: 'sunk.headroom', vars: { n: p.n, clear: U(row.clear), headroom: U(d.headroom) } }); }
  let o = null, rect, frame;
  if (p.at === 'opening') {
    o = kept.find((k) => k.n === p.opening);
    if (!o) return bad('platform.opening', { opening: p.opening });
    const th = (o.a0 + o.a1) / 2, onInner = room.ring && o.face === 'inner', O = onInner ? [room.rIn(g) * Math.cos(th), room.rIn(g) * Math.sin(th)] : ptP(room, th, g), e = onInner ? [Math.cos(th), Math.sin(th)] : room.nin(th, g), f = frameOf(O[0], O[1], e[0], e[1]);
    rect = { f, u0: -300, u1: p.depth, v0: -p.width / 2, v1: p.width / 2 }; frame = { f, uc: p.depth / 2, u0: 0, u1: p.depth, hw: p.width / 2 };
  } else {
    const t = p.turn * DEG, f = frameOf(p.cx, p.cy, Math.cos(t), Math.sin(t));
    rect = { f, u0: -p.depth / 2, u1: p.depth / 2, v0: -p.width / 2, v1: p.width / 2 }; frame = { f, uc: 0, u0: -p.depth / 2, u1: p.depth / 2, hw: p.width / 2 };
  }
  row.frame = frame;
  // the outline the pit is cut in: the floor's (an upper floor: the smaller of its top and underside sections), or the ground slab's own (it stops short of the wall, where the ring beam is)
  let loop, ringPoly = null;
  if (room.ring) {   // 0.12 DOME.34: the pit is the part of the rectangle on the ring's floor band (20 mm clear of the walls, at the foot and at the floor); never wrapping the courtyard
    const rc = clipToBand(room, rectPoly(rect.f, rect.u0, rect.u1, rect.v0, rect.v1), [Math.max(g, 0), Math.max(g - (p.on > 0 ? T : 0), 0)], 20);
    if (!rc.poly || rc.poly.length < 3 || absArea(rc.poly) < 1e5) return bad('platform.tiny', {});
    if (rc.holes > 0) return bad('platform.wrap', {});
    loop = rc.sec; ringPoly = rc.poly;
  } else if (p.on === 0 && slabEl && !room.part) {
    const pc0 = slabEl.pieces.find((x) => x.rev || x.ext);
    if (pc0 && pc0.rev) loop = circle(Math.max(...pc0.profile.map((q) => q[0])), 240);
    else { loop = null; let ba = -1; for (const x of slabEl.pieces) if (x.ext) { const a = absArea(x.outline); if (a > ba) { ba = a; loop = x.outline; } } }
  }
  if (!loop) { const loopA = room.loop(p.on === 0 && room.part ? Math.max(g, 0) : g), loopB = p.on > 0 ? room.loop(g - T) : loopA; loop = absArea(loopB) < absArea(loopA) ? loopB : loopA; }
  if (!loop || loop.length < 3) return bad('platform.tiny', {});
  const poly = ringPoly || clipConvex(insetClosed(loop, 20), rectPoly(rect.f, rect.u0, rect.u1, rect.v0, rect.v1));
  if (poly.length < 3 || absArea(poly) < 1e5) return bad('platform.tiny', {});
  const P = sArea(poly) < 0 ? poly.slice().reverse() : poly;
  const A = absArea(P), conv = isConvex(P);
  let inner = conv ? insetConvex(P, p.wall) : null;
  if (!inner && ringPoly) { const q = insetClosed(P, p.wall); const qa = absArea(q); inner = qa > 1 && qa < A && sArea(q) > 0 ? q : null; }   // a ring's pit has a curved side: mitred inset
  if (!inner) return bad('sunk.wall', { wall: U(p.wall) });
  const touches = P.some((q) => distPoly(loop, q[0], q[1]) < 25);
  // the hole in the slab (ground) or in the floor (upper): a hole 20 mm clear of the wall, so it is always inside the slab's outline
  let cut = 0;
  const holeCW = P.slice().reverse();
  if (p.on === 0) {
    if (slabEl) {
      if (room.ring && !room.part) ringFloorToExt(slabEl, { level: 0, thickness: d.slab });   // 0.12 DOME.34: a whole ring's slab is an annulus: a prism with the courtyard as its hole, so the pit can be cut
      const pc0 = slabEl.pieces.find((x) => x.rev || x.ext), outline = room.part ? room.loop(Math.max(g, 0)) : pc0 && pc0.rev ? circle(Math.max(...pc0.profile.map((q) => q[0])), 240) : null;
      cut = punchFloor(slabEl, { level: 0, thickness: d.slab, area: slabEl.qty.area, volume: slabEl.qty.volume, weight: 0, load: 0 }, [holeCW], outline);
      if (!(cut > 0)) return bad('sunk.nohole', {});
    }
  } else {
    const e = ctx.built.elements.find((x) => x.key === 'floor' + p.on), rows = [ctx.floorRows[p.on - 1], (ctx.built.layout.floors || []).find((x) => x.n === p.on)].filter(Boolean);
    if (!e || !rows.length) return bad('platform.floor', { floor: p.on });
    if (room.ring && !room.part) ringFloorToExt(e, rows[0]);
    const rr = Math.min(room.R(0, fl.level), room.R(0, fl.level - fl.thickness));
    cut = punchFloor(e, rows[0], [holeCW], room.part ? room.loop(fl.level) : room.kind === 'round' ? circle(rr, 240) : null);
    if (!(cut > 0)) return bad('sunk.nohole', {});
    for (let i = 1; i < rows.length; i++) { rows[i].area = rows[0].area; rows[i].volume = rows[0].volume; rows[i].weight = rows[0].weight; rows[i].loadKN = rows[0].loadKN; }
  }
  const ground = p.on === 0, hWall = g - zl, aIn = absArea(inner);
  row.used = true; row.zb = zl; row.zt = g; row.poly = P; row.sec = inner; row.area = A; row.cut = cut; row.slab = T; row.wall = p.wall; row.touches = touches;
  row.dig = ground ? A * Math.max(0, p.height + T - (slabEl ? d.slab : 0)) : 0;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const e1 = el('sunkslab' + p.n, 'sunk', 'IFCSLAB', 'Sunk floor ' + p.n, 'concrete', COLOR.platform, { predefined: ground ? 'BASESLAB' : 'FLOOR', objectType: 'Lowered floor', props: { DepthMm: p.height, ThicknessMm: T, BaseMm: zl - T } });
  e1.pieces.push({ ext: true, outline: P, holes: [], z0: zl - T, z1: zl }); e1.qty.area = A; e1.qty.volume = A * T; e1.qty.dig = 0;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const e2 = el('sunkwalls' + p.n, 'sunk', 'IFCWALL', 'Sunk floor edge walls ' + p.n, 'concrete', COLOR.platform, { predefined: 'SOLIDWALL', objectType: 'Retaining wall', props: { ThicknessMm: p.wall, HeightMm: hWall } });
  e2.pieces.push({ ext: true, outline: P, holes: [inner.slice().reverse()], z0: zl, z1: g }); e2.qty.volume = (A - aIn) * hWall; e2.qty.area = 0;
  e1.qty.dig = row.dig; row.volume = e1.qty.volume + e2.qty.volume; row.clearArea = aIn; row.headroomArea = A;
  if (p.on > 0) { e1.level = g; e2.level = g; }
  const elements = [e1, e2];
  if (ground && touches && d.footingDepth > 0 && p.height + T > d.footingDepth) { remarks.push('sunk.footing'); problems.push({ code: 'sunk.footing', vars: { n: p.n, under: U(p.height + T), footing: U(d.footingDepth) } }); }
  if (d.floorSupport === 'shell' && p.on > 0) { remarks.push('platform.shell'); problems.push({ code: 'platform.shell', vars: { n: p.n } }); }
  problems.push({ code: ground ? 'sunk.built' : 'sunk.dropped', vars: { n: p.n, area: U(A, 'm2'), dig: d.units === 'imperial' ? (row.dig / 28316846.592).toFixed(1) + ' ft³' : (row.dig / 1e9).toFixed(2) + ' m³', clear: U(row.clear) } });
  remarks.push(ground ? 'sunk.built' : 'sunk.dropped');
  // ways up: the same steps and ramps, climbing out of the pit (the footprint runs INTO the pit from the wall's inner face)
  const gaps = [];
  for (const dn of p.downs) {
    const ed = sideEdge(frame, dn.side), M = [ed.m[0] - ed.w[0] * p.wall, ed.m[1] - ed.w[1] * p.wall], eIn = { m: M, w: [-ed.w[0], -ed.w[1]], q: ed.q, half: ed.half };
    const r = buildDown(p, dn, { zb: zl, zt: g, sec: inner, sunk: true }, eIn, ctx);
    row.downs.push(r.row); elements.push(...r.elements); problems.push(...r.problems);
    if (r.row.gapSeg) gaps.push(r.row.gapSeg);
  }
  if (p.rail !== 'none') {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const gd = edgeGuard(ctx, 'sunk' + p.n + 'guard', 'Guard round sunk floor ' + p.n, P, loop, g, gaps, p.wall / 2, p.height, p.on > 0 ? g : undefined);
    if (gd) { elements.push(gd.element); row.guardLength = gd.runs.reduce((t, r) => t + r.length, 0); row.guardPosts = gd.runs.reduce((t, r) => t + r.posts.length, 0); }
  }
  return { row, elements, problems };
}

function buildPlatform(p, ctx) {
  if (p.sunk) return buildSunk(p, ctx);
  const { d, room, kept, U } = ctx, remarks = [], problems = [];
  const row = { n: p.n, at: p.at, opening: p.opening || null, height: p.height, on: p.on, used: false, remarks, area: 0, volume: 0, neckArea: 0, headroomArea: 0, share: 1, downs: [], offer: null, from: p.from };
  const bad = (code, vars = {}) => { problems.push({ code, vars: { n: p.n, ...vars } }); remarks.push(code); return { row, elements: [], problems }; };
  if (!floorUsed(ctx, p.on) || floorTop(ctx, p.on) === null) return bad('platform.floor', { floor: p.on });
  const zb = floorTop(ctx, p.on), zt = zb + p.height;
  if (zt >= room.crown - 100) return bad('platform.above', { height: U(p.height) });
  let o = null, O, e, rect, neckLen = 0;
  if (p.at === 'opening') {
    o = kept.find((k) => k.n === p.opening);
    if (!o) return bad('platform.opening', { opening: p.opening });
    const th = (o.a0 + o.a1) / 2, onInner = room.ring && o.face === 'inner'; O = onInner ? [room.rIn(zb) * Math.cos(th), room.rIn(zb) * Math.sin(th)] : ptP(room, th, zb); e = onInner ? [Math.cos(th), Math.sin(th)] : room.nin(th, zb);
    const f = frameOf(O[0], O[1], e[0], e[1]); rect = { f, u0: -300, u1: p.depth, v0: -p.width / 2, v1: p.width / 2 };
    row.frame = { f, uc: p.depth / 2, u0: 0, u1: p.depth, hw: p.width / 2 };
    if (o.entry > 0) { const T = o.entryThick > 0 ? o.entryThick : d.shell + d.thicken; neckLen = Math.max(0, o.rRef + o.entry - T - Math.hypot(O[0] - room.cx, O[1] - room.cy)); }
  } else {
    const t = p.turn * DEG, f = frameOf(p.cx, p.cy, Math.cos(t), Math.sin(t));
    rect = { f, u0: -p.depth / 2, u1: p.depth / 2, v0: -p.width / 2, v1: p.width / 2 };
    row.frame = { f, uc: 0, u0: -p.depth / 2, u1: p.depth / 2, hw: p.width / 2 };
  }
  let sec, poly;
  if (room.ring) {   // 0.12 DOME.34: a ring's floor is a band (clipped to it at the foot and at the top of the area); an area that would wrap the courtyard is refused
    const rc = clipToBand(room, rectPoly(rect.f, rect.u0, rect.u1, rect.v0, rect.v1), [Math.max(zb, 0), Math.max(zt, 0)], 0);
    if (!rc.poly || rc.poly.length < 3 || absArea(rc.poly) < 1e5) return bad('platform.tiny', {});
    if (rc.holes > 0) return bad('platform.wrap', {});
    sec = rc.sec; poly = rc.poly;
  } else {
    const sB = room.loop(zb), sT = room.loop(zt); sec = absArea(sT) < absArea(sB) ? sT : sB;
    poly = clipConvex(sec, rectPoly(rect.f, rect.u0, rect.u1, rect.v0, rect.v1));
  }
  if (poly.length < 3 || absArea(poly) < 1e5) return bad('platform.tiny', {});
  row.used = true; row.zb = zb; row.zt = zt; row.poly = poly; row.sec = sec;
  row.area = absArea(poly); row.volume = row.area * p.height;
  row.share = p.at === 'free' ? row.area / (p.depth * p.width) : 1;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const e0 = el('platform' + p.n, 'platforms', 'IFCSLAB', 'Raised floor ' + p.n, 'concrete', COLOR.platform, { predefined: 'FLOOR', objectType: 'Raised floor', props: { HeightMm: p.height, BaseMm: zb, At: p.at } });
  e0.pieces.push({ ext: true, outline: sArea(poly) < 0 ? poly.slice().reverse() : poly, holes: [], z0: zb, z1: zt });
  let neckArea = 0;
  if (neckLen > 1) { const np = rectPoly(row.frame.f, -neckLen, 0, -o.width / 2, o.width / 2); neckArea = neckLen * o.width; e0.pieces.push({ ext: true, outline: np, holes: [], z0: zb, z1: zt }); row.neckArea = neckArea; }
  e0.qty.area = row.area + neckArea; e0.qty.volume = (row.area + neckArea) * p.height;
  row.volume = e0.qty.volume;
  if (p.on > 0) e0.level = floorTop(ctx, p.on);
  const elements = [e0];
  // headroom: the part of the platform where the ceiling is at least `headroom` above its top
  { const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), step = Math.max(100, Math.sqrt(((x1 - x0) * (y1 - y0)) / 3000));
    let ok = 0, all = 0;
    for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) { if (!inPoly(poly, x, y)) continue; all++; const c = room.ceil(x, y); if (c !== null && c - zt >= d.headroom) ok++; }
    row.headroomArea = all ? (row.area * ok) / all : 0;
    if (all && (all - ok) / all > 0.05) { remarks.push('platform.low'); problems.push({ code: 'platform.low', vars: { n: p.n, share: Math.round((100 * (all - ok)) / all), headroom: U(d.headroom) } }); }
  }
  if (p.at === 'free' && row.share < 0.98) { remarks.push('platform.clipped'); problems.push({ code: 'platform.clipped', vars: { n: p.n, share: Math.round(100 * row.share) } }); }
  if (o && p.on === 0) {
    const head = o.sill + o.height;
    if (o.kind === 'door' || !(o.sill > 0) || o.sill < zt) {
      remarks.push('platform.sill');
      problems.push({ code: 'platform.sill', vars: { n: p.n, opening: o.n, height: U(p.height), clear: U(head - zt) } });
      row.offer = o.kind === 'door' ? { opening: o.n, field: 'height', value: head + p.height, was: o.height } : { opening: o.n, field: 'sill', value: zt, was: o.sill };
    }
  }
  if (d.floorSupport === 'shell' && p.on > 0) { remarks.push('platform.shell'); problems.push({ code: 'platform.shell', vars: { n: p.n } }); }
  // the ways down
  const sideOf = (side) => {   // the edge's midpoint (platform axes), outward direction, direction along the edge
    const fr = row.frame, f = fr.f, uc = fr.uc, W = fr.hw;
    if (side === 'far') return { m: f.at(fr.u1, 0), w: [f.ex, f.ey], q: [-f.ey, f.ex], half: W };
    if (side === 'near') return { m: f.at(fr.u0, 0), w: [-f.ex, -f.ey], q: [-f.ey, f.ex], half: W };
    if (side === 'left') return { m: f.at(uc, W), w: [-f.ey, f.ex], q: [f.ex, f.ey], half: (fr.u1 - fr.u0) / 2 };
    return { m: f.at(uc, -W), w: [f.ey, -f.ex], q: [f.ex, f.ey], half: (fr.u1 - fr.u0) / 2 };
  };
  const gaps = [];
  for (const dn of p.downs) {
    const r = buildDown(p, dn, row, sideOf(dn.side), ctx);
    r.row.head = downHeadroom(room, r.row, zb, zt);   // 0.12.1 DOME.35: the least headroom under the shell along the way (the design checks read it)
    row.downs.push(r.row); elements.push(...r.elements); problems.push(...r.problems);
    if (r.row.gapSeg) gaps.push(r.row.gapSeg);
  }
  // 0.12 DOME.13 (ramps2): a guard along the open edges (not along the wall, not across a way down) when the drop is more than the typed limit
  if (p.rail !== 'none') {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const gd = edgeGuard(ctx, 'plat' + p.n + 'guard', 'Guard round raised floor ' + p.n, sArea(poly) < 0 ? poly.slice().reverse() : poly, sec, zt, gaps, railIn(ctx.guards), p.height, p.on > 0 ? floorTop(ctx, p.on) : undefined);
    if (gd) { elements.push(gd.element); row.guardLength = gd.runs.reduce((t, r) => t + r.length, 0); row.guardPosts = gd.runs.reduce((t, r) => t + r.posts.length, 0); }
  }
  return { row, elements, problems };
}

/**
 * A CURVED way down: a ramp of typed centre-line radius and direction that leaves the platform's (or the pit's) edge along `w` and turns left or right while it
 * descends (climbs, from a pit): flights and landings as for a straight ramp, every length measured along the centre line, so a flight of rise r at 1:k has a centre
 * line k r long, sweeps k r / radius of an angle and the inner edge, being shorter for the same rise, is the steeper: run per rise = k (radius - width / 2) / radius.
 */
function buildCurved(p, dn, plat, ctx, row, key, M, w, rail, edge) {
  const { U } = ctx, cfg = ctx.guards, problems = [], elements = [], h = p.height, zb = plat.zb, zt = plat.zt, W = dn.width, hw = W / 2, tk = dn.thickness;
  // 0.12.1 DOME.35: radius 'edge' = the way curves round the CORNER of the raised area's edge on its curving side (the centre of the curve is that corner), else the typed radius
  let r = dn.radius;
  if (dn.radiusFrom === 'edge' && edge) { const lat0 = [-w[1], w[0]], s0 = dn.curve === 'right' ? -1 : 1, along = (s0 * (lat0[0] * edge.q[0] + lat0[1] * edge.q[1])) >= 0 ? 1 : -1; r = edge.half - along * dn.offset; row.radiusFrom = 'edge'; }
  const { legs, flights, run } = straightLegs(zt, h, dn.slope, dn.landingEvery, dn.landing);
  const sgn = dn.curve === 'right' ? -1 : 1, lat = [-w[1], w[0]], C = [M[0] + sgn * lat[0] * r, M[1] + sgn * lat[1] * r];
  Object.assign(row, { flights, slope: dn.slope, landing: dn.landing, run, rise: h, thickness: tk, legs, radius: r, curve: dn.curve === 'right' ? 'right' : 'left', turned: false, split: false });
  if (!(r - hw > 100)) { row.fit = false; row.by = 0; row.radiusBad = true; problems.push({ code: 'down.radius', vars: { n: p.n, k: dn.n, radius: U(r), width: U(W) } }); return { row, elements, problems }; }
  const pt = (phi, rho) => [C[0] + rho * (Math.sin(phi) * w[0] - sgn * Math.cos(phi) * lat[0]), C[1] + rho * (Math.sin(phi) * w[1] - sgn * Math.cos(phi) * lat[1])];
  const sweep = run / r, step = 2 * DEG;
  const arc = (rho, a, b) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)), o = []; for (let i = 0; i <= n; i++) o.push(pt(a + ((b - a) * i) / n, rho)); return o; };
  const band = [...arc(r + hw, 0, sweep), ...arc(r - hw, 0, sweep).reverse()];
  const ov = overshoot(band, plat.sec); row.by = ov.by; row.fit = ov.by < 1;
  if (!row.fit) problems.push({ code: 'down.fit', vars: { n: p.n, k: dn.n, by: U(ov.by) } });
  const nFl = flights, pre = nFl === 1 ? 'SPIRAL_RAMP' : 'USERDEFINED';
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const parent = el(key, 'ramps', 'IFCRAMP', 'Curved ramp ' + p.n + '.' + dn.n, 'concrete', COLOR.ramp, { predefined: pre, objectType: pre === 'USERDEFINED' ? 'Curved ramp with landings' : 'Curved ramp', container: true, props: { Slope: dn.slope, Flights: nFl, WidthMm: W, RiseMm: h, ThicknessMm: tk, RadiusMm: r, Curve: row.curve } });
  if (p.on > 0) parent.level = floorTop(ctx, p.on);
  elements.push(parent);
  let vol = 0, len3 = 0, fi = 0, li = 0;
  const stations = (l, rho) => { const a = l.s0 / r, b = l.s1 / r, n = Math.max(1, Math.ceil((b - a) / step)), o = []; for (let i = 0; i <= n; i++) { const t = i / n, phi = a + (b - a) * t, q = pt(phi, rho); o.push([q[0], q[1], l.z0 + (l.z1 - l.z0) * t]); } return o; };
  for (const l of legs) {
    const isF = l.kind === 'flight', so = stations(l, r + hw), si = stations(l, r - hw), secs = [];
    for (let i = 0; i < so.length; i++) { const zbm = Math.max(so[i][2] - tk, zb - 1); secs.push([so[i], si[i], [si[i][0], si[i][1], zbm], [so[i][0], so[i][1], zbm]]); }
    const m = sweepMesh(secs);
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const e1 = el(key + (isF ? 'f' + (++fi) : 'l' + (++li)), 'ramps', isF ? 'IFCRAMPFLIGHT' : 'IFCSLAB', (isF ? 'Curved ramp flight ' : 'Curved ramp landing ') + p.n + '.' + dn.n + '.' + (isF ? fi : li), 'concrete', COLOR.ramp, { predefined: isF ? 'SPIRAL' : 'LANDING', parent: key, props: { RiseMm: Math.abs(l.z0 - l.z1) } });
    e1.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); e1.qty.volume = m.volume; e1.qty.area = (l.s1 - l.s0) * W; vol += m.volume; row.open = (row.open || 0) + m.open;
    len3 += Math.hypot(l.s1 - l.s0, l.z1 - l.z0);
    elements.push(e1);
  }
  Object.assign(row, { centre: C, sgn, volume: vol, area: run * W, len3, sweepDeg: sweep / DEG, slopeInner: dn.slope * (r - hw) / r, slopeOuter: dn.slope * (r + hw) / r });
  const cen = arc(r, 0, sweep).reverse();
  row.guide = { pts: cen.filter((q, i) => i % Math.max(1, Math.floor(cen.length / 60)) === 0 || i === cen.length - 1), outline: band, polys: [band], legs: legs.map((l) => ({ kind: l.kind, a: pt(l.s0 / r, r + hw), b: pt(l.s0 / r, r - hw) })) };
  if (rail !== 'none' && cfg.any) {
    const ps = railIn(cfg), sides = rail === 'both' ? ['inner', 'outer'] : [rail], guards = [], hands = [];
    for (const sd of sides) {
      const rho = sd === 'inner' ? r - hw + ps : r + hw - ps, chain = [];
      for (const l of legs) { const st = stations(l, rho); for (let i = chain.length ? 1 : 0; i < st.length; i++) chain.push(st[i]); }
      const rr = sideRails(cfg, chain, zb, (s, q) => q[2]); guards.push(...rr.guards); hands.push(...rr.hands);
    }
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    elements.push(...railElements(key, 'curved ramp ' + p.n + '.' + dn.n, { guards, hands }, p.on > 0 ? floorTop(ctx, p.on) : undefined));
  }
  return { row, elements, problems };
}

/**
 * 0.12.1 DOME.35 (lane ramps): the line of ONE guard down one side of a ramp that turns a quarter, round its landing without a break. chosen = { parts: [{ f, legs }, { f, legs }], turn };
 * sideSign +1 = the left side of the way down the first flight, -1 = the right; hw = half the width; ps = how far in from the edge the guard stands. On the INSIDE of the turn
 * (the side the ramp turns towards) the two flights' lines meet at a corner; on the OUTSIDE the guard goes round the landing's far end and back to the second flight's outer line.
 * → [[x, y, z] ...] in the order of the way down.
 */
function turnedRailChain(chosen, sideSign, hw, ps) {
  const [p1, p2] = chosen.parts, f1 = p1.f, f2 = p2.f, tv = chosen.turn === 'left' ? 1 : -1, v = sideSign * (hw - ps), inner = sideSign === tv, k = hw - ps;
  const legs1 = p1.legs, turnLeg = legs1[legs1.length - 1], zL = turnLeg.z0, chain = [];
  const put = (q, z) => chain.push([q[0], q[1], z]);
  for (let i = 0; i < legs1.length - 1; i++) { const l = legs1[i]; if (!chain.length) put(f1.at(l.s0, v), l.z0); put(f1.at(l.s1, v), l.z1); }
  const a = turnLeg.s0, b = turnLeg.s1, uc = (a + b) / 2;
  if (!chain.length) put(f1.at(a, v), zL);
  if (inner) put(f1.at(uc - k, v), zL);
  else { put(f1.at(b - ps, v), zL); put(f1.at(b - ps, tv * k), zL); put(f1.at(uc + k, tv * k), zL); }
  const v2 = (inner ? tv : -tv) * k;
  for (const l of p2.legs) { if (l === p2.legs[0]) put(f2.at(l.s0, v2), l.z0); put(f2.at(l.s1, v2), l.z1); }
  return chain;
}

/**
 * 0.12.1 DOME.35 (lane ramps): the least headroom along a way down from a raised area: the ceiling above the centre line less the walking surface, at 60 stations of the way's centre line
 * (row.guide.pts, foot to top; the height at a station follows the legs by the share of the way run, or a straight line from the floor to the top for steps).
 * → { min, z, x, y } (mm) or null when no station is under the shell.
 */
function downHeadroom(room, row, zb, zt) {
  const pts = row.guide && row.guide.pts;
  if (!pts || pts.length < 2 || !room || !room.ceil) return null;
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const Lp = cum[cum.length - 1], legs = row.legs, run = row.run || Lp;
  if (!(Lp > 0)) return null;
  const zAt = (f) => {   // f = share of the way from the foot (0) to the top (1)
    if (!legs || !legs.length) return zb + (zt - zb) * f;
    const sTop = (1 - f) * run;
    for (const l of legs) if (sTop <= l.s1 + 1e-9) { const t = l.s1 > l.s0 ? Math.max(0, Math.min(1, (sTop - l.s0) / (l.s1 - l.s0))) : 0; return l.z0 + (l.z1 - l.z0) * t; }
    return legs[legs.length - 1].z1;
  };
  let best = null;
  const N = 60;
  for (let k = 0; k <= N; k++) {
    const sd = (Lp * k) / N; let i = 1; while (i < cum.length - 1 && cum[i] < sd) i++;
    const seg = cum[i] - cum[i - 1], t = seg > 0 ? (sd - cum[i - 1]) / seg : 0, x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
    const c = room.ceil(x, y); if (c === null || c === undefined || !Number.isFinite(c)) continue;
    const z = zAt(k / N), h = c - z;
    if (!best || h < best.min) best = { min: h, z, x, y };
  }
  return best;
}

/** One way down from a platform: steps or a ramp (straight, or turned a quarter along the platform's edge when it does not fit straight). */
function buildDown(p, dn, plat, edge, ctx) {
  const { d, room, U } = ctx, problems = [], elements = [], h = p.height, zb = plat.zb, zt = plat.zt;
  const row = { n: dn.n, kind: dn.kind, side: dn.side, width: dn.width, from: dn.from, fit: true, by: 0 };
  const key = 'plat' + p.n + (dn.kind === 'steps' ? 'steps' : 'ramp') + dn.n, W = dn.width;
  const M = [edge.m[0] + edge.q[0] * dn.offset, edge.m[1] + edge.q[1] * dn.offset], w = edge.w;
  const rail = dn.rail === undefined ? 'both' : dn.rail, cfg = ctx.guards; row.gapSeg = gapSeg(M, edge.q, W);
  if (dn.kind === 'curved') return buildCurved(p, dn, plat, ctx, row, key, M, w, rail, edge);
  if (dn.kind === 'steps') {
    const N = Math.max(1, Math.ceil(h / dn.maxRiser - 1e-9)), riser = h / N, g = dn.going, run = (N - 1) * g;
    Object.assign(row, { risers: N, riser, going: g, treads: N - 1, run, maxRiser: dn.maxRiser });
    if (N <= 1) { problems.push({ code: 'down.onestep', vars: { n: p.n, k: dn.n, riser: U(riser) } }); return { row, elements, problems }; }
    const f = frameOf(M[0], M[1], w[0], w[1]), foot = rectPoly(f, 0, run, -W / 2, W / 2);
    const ov = overshoot(foot, plat.sec); row.by = ov.by; row.fit = ov.by < 1;
    if (!row.fit) problems.push({ code: 'down.fit', vars: { n: p.n, k: dn.n, by: U(ov.by) } });
    const stair = el(key, 'ramps', 'IFCSTAIR', 'Steps ' + p.n + '.' + dn.n, 'concrete', COLOR.steps, { predefined: 'STRAIGHT_RUN_STAIR', container: true, props: { Risers: N, RiserMm: riser, GoingMm: g, WidthMm: W } });
    stair.level = p.on > 0 ? floorTop(ctx, p.on) : undefined; if (stair.level === undefined) delete stair.level;
    const fl = el(key + 'flight', 'ramps', 'IFCSTAIRFLIGHT', 'Steps ' + p.n + '.' + dn.n + ' flight', 'concrete', COLOR.steps, { predefined: 'STRAIGHT', parent: key, props: { NumberOfRiser: N, NumberOfTreads: N - 1, RiserHeightMm: riser, TreadLengthMm: g } });
    let vol = 0;
    for (let k = 1; k < N; k++) {
      const z1 = zt - k * riser;
      fl.pieces.push({ ext: true, outline: rectPoly(f, (k - 1) * g, k * g, -W / 2, W / 2), holes: [], z0: zb, z1 }); vol += g * W * (z1 - zb);
    }
    fl.qty.volume = vol; fl.qty.area = run * W;
    elements.push(stair, fl); row.volume = vol; row.area = run * W;
    row.guide = { pts: [f.at(run, 0), f.at(0, 0)], treads: Array.from({ length: N - 1 }, (_, k) => [f.at((k + 1) * g, -W / 2), f.at((k + 1) * g, W / 2)]), outline: foot };
    if (rail !== 'none' && cfg.any) {   // 0.12 DOME.13 (ramps2): a rail down the left or right side of the steps (looking down the way), along the nosing line
      const ps = railIn(cfg), guards = [], hands = [];
      for (const sd of (rail === 'both' ? ['left', 'right'] : [rail])) {
        const v = (sd === 'left' ? 1 : -1) * (W / 2 - ps), chain = [];
        for (let k = 0; k < N; k++) { const q = f.at(k * g, v); chain.push([q[0], q[1], zt - k * riser]); }
        const P0 = chain[0], foot1 = (s, q) => { const u = Math.hypot(q[0] - P0[0], q[1] - P0[1]), k = Math.min(N - 1, Math.max(0, Math.ceil(u / g - 1e-9))); return zt - k * riser; };
        const rr = sideRails(cfg, chain, zb, foot1); guards.push(...rr.guards); hands.push(...rr.hands);
      }
      elements.push(...railElements(key, 'steps ' + p.n + '.' + dn.n, { guards, hands }, p.on > 0 ? floorTop(ctx, p.on) : undefined));
    }
    return { row, elements, problems };
  }
  // a ramp down: legs from the platform's top
  const { legs, flights, run } = straightLegs(zt, h, dn.slope, dn.landingEvery, dn.landing);
  Object.assign(row, { flights, slope: dn.slope, landing: dn.landing, run, rise: h, thickness: dn.thickness, legs });
  const hw = W / 2, tk = dn.thickness;
  // candidate layouts: straight, or a quarter turn at the landing nearest the middle, to the left or right along the platform's edge
  const wl = [-w[1], w[0]];
  const layouts = [];
  // a single flight cannot turn: for the turn it is cut into two equal flights with the landing between them (said)
  const split = flights > 1 ? null : straightLegs(zt, h, dn.slope, h / 2, dn.landing);
  const make = (turn) => {   // → { parts: [{ f, legs }], turned, flights, run }
    if (!turn) return { parts: [{ f: frameOf(M[0], M[1], w[0], w[1]), legs: legs.map((l) => ({ ...l })) }], turned: false, flights, run };
    const e2 = turn === 'left' ? wl : [-wl[0], -wl[1]], LG = split ? split.legs : legs, RUN = split ? split.run : run;
    // the landing nearest half the run
    let best = -1, bd = Infinity; LG.forEach((l, i) => { if (l.kind === 'landing') { const dd = Math.abs((l.s0 + l.s1) / 2 - RUN / 2); if (dd < bd) { bd = dd; best = i; } } });
    if (best < 0) return null;
    const L = LG[best], Lt = Math.max(L.s1 - L.s0, W), f1 = frameOf(M[0], M[1], w[0], w[1]);
    const T = f1.at(L.s0 + Lt / 2, 0), first = LG.slice(0, best).map((l) => ({ ...l })), turnLeg = { ...L, s0: L.s0, s1: L.s0 + Lt };
    const f2 = frameOf(T[0] + e2[0] * (W / 2), T[1] + e2[1] * (W / 2), e2[0], e2[1]), s2 = L.s1;
    const second = LG.slice(best + 1).map((l) => ({ ...l, s0: l.s0 - s2, s1: l.s1 - s2 }));
    return { parts: [{ f: f1, legs: [...first, turnLeg] }, { f: f2, legs: second }], turned: true, turn, flights: split ? split.flights : flights, run: RUN + (Lt - (L.s1 - L.s0)) };
  };
  const cands = [make(null), make('left'), make('right')].filter(Boolean);
  let chosen = null;
  for (const c of cands) {
    const polys = []; for (const part of c.parts) for (const l of part.legs) polys.push(rectPoly(part.f, l.s0, l.s1, -hw, hw));
    let by = 0; for (const q of polys) by = Math.max(by, overshoot(q, plat.sec).by);
    c.by = by; c.polys = polys; layouts.push(c);
    if (by < 1) { chosen = c; break; }
  }
  if (!chosen) chosen = layouts.reduce((a, b) => (b.by < a.by ? b : a));
  row.by = chosen.by; row.fit = chosen.by < 1; row.turned = chosen.turned ? chosen.turn : false; row.flights = chosen.flights; row.run = chosen.run; row.split = !!(chosen.turned && split);
  if (!row.fit) problems.push({ code: 'down.fit', vars: { n: p.n, k: dn.n, by: U(chosen.by) } });
  else if (row.turned) problems.push({ code: 'down.turned', vars: { n: p.n, k: dn.n, side: row.turned } });
  const nFl = chosen.flights, pre = chosen.turned ? (nFl === 2 ? 'QUARTER_TURN_RAMP' : 'USERDEFINED') : nFl === 1 ? 'STRAIGHT_RUN_RAMP' : nFl === 2 ? 'TWO_STRAIGHT_RUN_RAMP' : 'USERDEFINED';
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const parent = el(key, 'ramps', 'IFCRAMP', 'Ramp ' + p.n + '.' + dn.n, 'concrete', COLOR.ramp, { predefined: pre, objectType: pre === 'USERDEFINED' ? (chosen.turned ? 'Ramp with landings and a quarter turn' : 'Straight ramp with landings') : 'Ramp', container: true, props: { Slope: dn.slope, Flights: nFl, WidthMm: W, RiseMm: h, ThicknessMm: tk } });
  if (p.on > 0) parent.level = floorTop(ctx, p.on);
  elements.push(parent);
  let vol = 0, fi = 0, li = 0;
  for (const part of chosen.parts) for (const l of part.legs) {
    const isF = l.kind === 'flight', zbot = (z) => Math.max(z - tk, zb - 1);
    const m = sweepMesh([sec4(part.f, l.s0, hw, l.z0, zbot(l.z0)), sec4(part.f, l.s1, hw, l.z1, zbot(l.z1))]);
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const e1 = el(key + (isF ? 'f' + (++fi) : 'l' + (++li)), 'ramps', isF ? 'IFCRAMPFLIGHT' : 'IFCSLAB', (isF ? 'Ramp flight ' : 'Ramp landing ') + p.n + '.' + dn.n + '.' + (isF ? fi : li), 'concrete', COLOR.ramp, { predefined: isF ? 'STRAIGHT' : 'LANDING', parent: key, props: { RiseMm: Math.abs(l.z0 - l.z1) } });
    e1.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); e1.qty.volume = m.volume; e1.qty.area = (l.s1 - l.s0) * W; vol += m.volume;
    elements.push(e1);
  }
  row.volume = vol; row.area = row.run * W;
  { const dev = []; let off = 0; for (const part of chosen.parts) { for (const l of part.legs) dev.push({ ...l, s0: l.s0 + off, s1: l.s1 + off }); off += part.legs.length ? part.legs[part.legs.length - 1].s1 : 0; } row.legs = dev; }
  const mid = []; for (const part of chosen.parts) for (const l of part.legs) { mid.push(part.f.at(l.s0, 0), part.f.at(l.s1, 0)); }
  row.guide = { pts: mid.filter((q, i) => i === 0 || i % 2 === 1).reverse(), outline: chosen.polys, polys: chosen.polys, legs: chosen.parts.flatMap((part) => part.legs.map((l) => ({ kind: l.kind, a: part.f.at(l.s0, -hw), b: part.f.at(l.s0, hw) }))) };
  if (rail !== 'none' && cfg.any) {   // 0.12 DOME.13 (ramps2): a rail down either side of the ramp, flight by flight
    const ps = railIn(cfg), guards = [], hands = [];
    const one = (chain) => { if (chain.length < 2) return; const rr = sideRails(cfg, chain, zb, (s, q) => q[2]); guards.push(...rr.guards); hands.push(...rr.hands); };
    for (const sd of (rail === 'both' ? ['left', 'right'] : [rail])) {
      const v = (sd === 'left' ? 1 : -1) * (hw - ps);
      if (chosen.turned && chosen.parts.length === 2 && chosen.parts[1].legs.length) { one(turnedRailChain(chosen, sd === 'left' ? 1 : -1, hw, ps)); continue; }   // 0.12.1 DOME.35: ONE guard round the landing of a turned ramp
      for (const part of chosen.parts) {
        const chain = [];
        for (const l of part.legs) { const a = part.f.at(l.s0, v), b = part.f.at(l.s1, v); if (!chain.length) chain.push([a[0], a[1], l.z0]); chain.push([b[0], b[1], l.z1]); }
        one(chain);
      }
    }
    elements.push(...railElements(key, 'ramp ' + p.n + '.' + dn.n, { guards, hands }, p.on > 0 ? floorTop(ctx, p.on) : undefined));
  }
  return { row, elements, problems };
}

// ---------------------------------------------------------------------------------------------------------------- the ramp round the inside
/** The distance from a face point along the unit normal `n` into the room at which the ceiling is `lim` above the height z (0 = already at the face; Infinity = nowhere within av). */
export function standingDist(room, lim, face, n, z, av) {
  const H = (t) => { const c = room.ceil(face[0] + n[0] * t, face[1] + n[1] * t); return c === null ? -Infinity : c - z; };
  if (H(0) >= lim) return 0;
  const N = 16; let prev = 0, hit = -1;
  for (let k = 1; k <= N; k++) { const t = (av * k) / N; if (H(t) >= lim) { hit = t; break; } prev = t; }
  if (hit < 0) return Infinity;
  let lo = prev, hi = hit;
  for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (H(m) >= lim) hi = m; else lo = m; }
  return hi;
}
/** The legs of a ramp: [{ kind, s0, s1, z0, z1 }] flights of equal rise with landings between them (s along the centre line, plan). */
function rampLegs(z0, z1, slope, every, landing) {
  const rise = z1 - z0, nF = every > 0 ? Math.max(1, Math.ceil(rise / every - 1e-9)) : 1, rf = rise / nF, legs = [];
  let s = 0;
  for (let i = 0; i < nF; i++) {
    legs.push({ kind: 'flight', s0: s, s1: s + rf * slope, z0: z0 + i * rf, z1: z0 + (i + 1) * rf }); s += rf * slope;
    if (i < nF - 1) { legs.push({ kind: 'landing', s0: s, s1: s + landing, z0: z0 + (i + 1) * rf, z1: z0 + (i + 1) * rf }); s += landing; }
  }
  return legs;
}
/** The legs cut short at the arc length sCut with a flat landing of `landing` before it (a ramp that stops at a seam opening). */
function truncateLegs(legs, sCut, landing) {
  const sFlat = Math.max(0, sCut - landing), out = [];
  for (const l of legs) {
    if (l.s0 >= sFlat - 1e-9) break;
    if (l.s1 <= sFlat + 1e-9) { out.push({ ...l }); continue; }
    const z1 = l.kind === 'landing' ? l.z0 : l.z0 + ((l.z1 - l.z0) * (sFlat - l.s0)) / (l.s1 - l.s0);
    out.push({ ...l, s1: sFlat, z1 });
  }
  const zEnd = out.length ? out[out.length - 1].z1 : legs[0].z0;
  out.push({ kind: 'landing', s0: sFlat, s1: sCut, z0: zEnd, z1: zEnd });
  return out;
}

/**
 * The stations of a ramp round the inside face. sp = { z0, z1, th0 (rad), sign (+1 ccw, -1 cw), width (the walking width), gap, thickness, slope, every, landing,
 * fit ('gap' | 'wide' | 'widening'), headroom, deckW (the deck's width from the shell for 'wide') }.
 *   fit 'gap' (today's): the outer edge is the face moved in by `gap`, the inner edge `width` further in; the centre line is the deck's.
 *   fit 'wide': the deck starts at the shell (no gap) and is `deckW` wide all along; fit 'widening': it starts at the shell and its inner edge is where a walking strip of
 *   `width` with `headroom` over it begins at that station (so it is `width` wide where the shell is high and wider where the shell comes down).
 *   For 'wide' and 'widening' the line the slope is measured along (`Pc`) is the centre of the walking strip (the inner `width`), and `Pw` is the strip's outer line.
 * → { ok, stations: [{ th, z, s, Po, Pc, Pi, Pw, face, w (deck width), low (width without the headroom), r }], legs: [{ kind, s0, s1, z0, z1, i0, i1 (station indexes) }], total, rise, flights }
 *   or { ok: false, why }. A room with `open(x, y, z)` (a joined dome that follows its own face) stops at the seam: `seam: { s, z, th, x, y }` and the last stretch is a landing.
 */
export function rampPath(room, sp, opt = {}) {
  const { z0, z1, th0, sign, width, gap, thickness, slope, every, landing } = sp, step = (opt.step || 0.5) * DEG, maxSt = opt.maxStations || 24000;
  const fit = sp.fit || 'gap', lim = sp.headroom || 0;
  let legs = rampLegs(z0, z1, slope, every, landing);
  const Rm = (th, z) => Math.min(room.R(th, z), room.R(th, Math.max(0, z - thickness)));
  const across = (th, z, r) => (room.across ? room.across(th, z) : r);
  const standing = (face, n, z, av) => standingDist(room, lim, face, n, z, av);
  const edge = (th, z) => {
    const r = Rm(th, z), face = [room.cx + r * Math.cos(th), room.cy + r * Math.sin(th)], n = room.nin(th, z), av = across(th, z, r);
    if (fit === 'gap') return { Po: [face[0] + n[0] * gap, face[1] + n[1] * gap], Pc: [face[0] + n[0] * (gap + width / 2), face[1] + n[1] * (gap + width / 2)], Pi: [face[0] + n[0] * (gap + width), face[1] + n[1] * (gap + width)], Pw: [face[0] + n[0] * gap, face[1] + n[1] * gap], r, av, face, n, w: width, low: 0, need: gap + width };
    const a = fit === 'wide' ? 0 : standing(face, n, z, av), gi = fit === 'wide' ? sp.deckW : Math.min(a + width, av - 101), gc = gi - width / 2, gw = gi - width;
    return { Po: [face[0], face[1]], Pc: [face[0] + n[0] * gc, face[1] + n[1] * gc], Pi: [face[0] + n[0] * gi, face[1] + n[1] * gi], Pw: [face[0] + n[0] * gw, face[1] + n[1] * gw], r, av, face, n, w: gi, low: Number.isFinite(a) ? Math.min(a, gw) : gw, need: gi, a: Number.isFinite(a) ? a : null };
  };
  const tooWide = (e) => (fit === 'gap' ? !(e.av - gap - width > 100) : !(e.av - 101 >= (fit === 'wide' ? sp.deckW : width)));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const march = (legs, noSeam) => {
    const e0 = edge(th0, z0);
    if (tooWide(e0)) return { ok: false, why: 'wide' };
    if (!noSeam && room.open && room.open(e0.face[0], e0.face[1], z0)) return { ok: false, why: 'seam0' };
    const st = [{ th: th0, z: z0, s: 0, ...e0 }], bnd = [];
    let th = th0, z = z0, sCum = 0, bi = 0, guard = 0;
    while (st.length < maxSt && bi < legs.length) {
      const L = legs[bi], B = L.s1, C0 = st[st.length - 1].Pc, thn = th + sign * step;
      const Zs = (ss) => (L.kind === 'landing' ? L.z0 : L.z0 + ((L.z1 - L.z0) * (Math.min(ss, B) - L.s0)) / (L.s1 - L.s0));
      let zn = z, ds = dist(edge(thn, z).Pc, C0);
      for (let it = 0; it < 3; it++) { zn = Zs(sCum + ds); ds = dist(edge(thn, zn).Pc, C0); }
      if (sCum + ds >= B - 1e-9) {
        const zB = L.z1; let lo = 0, hi = 1;
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (dist(edge(th + mid * sign * step, zB).Pc, C0) + sCum - B < 0) lo = mid; else hi = mid; }
        const thB = th + ((lo + hi) / 2) * sign * step, eb = edge(thB, zB);
        if (tooWide(eb)) return { ok: false, why: 'wide' };
        if (!noSeam && room.open && room.open(eb.face[0], eb.face[1], zB)) return { ok: true, seam: { s: sCum, z, th, x: st[st.length - 1].face[0], y: st[st.length - 1].face[1] }, partial: true };
        st.push({ th: thB, z: zB, s: B, ...eb }); bnd.push(st.length - 1); th = thB; z = zB; sCum = B; bi++; continue;
      }
      const en = edge(thn, zn);
      if (tooWide(en)) return { ok: false, why: 'wide' };
      if (!noSeam && room.open && room.open(en.face[0], en.face[1], zn)) return { ok: true, seam: { s: sCum, z, th, x: st[st.length - 1].face[0], y: st[st.length - 1].face[1] }, partial: true };
      st.push({ th: thn, z: zn, s: sCum + ds, ...en }); th = thn; z = zn; sCum += ds;
      if (++guard > maxSt) break;
    }
    if (bi < legs.length) return { ok: false, why: 'long' };
    return { ok: true, st, bnd };
  };
  const legs0 = legs;
  let r = march(legs, false), seam = null;
  // the ramp meets another dome's opening: stop there, with a level landing. The landing is lower than the climb would have been, so the face is further out there and the opening
  // reaches further: look again with the shortened ramp until it stops short of the opening
  for (let it = 0; r.ok && r.partial && it < 12; it++) {
    seam = r.seam;
    const cut = Math.max(1, seam.s - 1);
    if (!(cut > 100)) return { ok: false, why: 'seam0' };
    legs = truncateLegs(legs0, cut, landing);
    r = march(legs, it === 11);
  }
  if (!r.ok) return r;
  const { st, bnd } = r;
  let i0 = 0;
  legs.forEach((l, i) => { l.i0 = i0; l.i1 = bnd[i]; i0 = bnd[i]; });
  const total = legs[legs.length - 1].s1;
  return { ok: true, stations: st, legs, total, rise: legs[legs.length - 1].z1 - legs[0].z0, flights: legs.filter((l) => l.kind === 'flight').length, fit, seam };
}

const wrap = (a) => ((a % TAU) + TAU) % TAU;
/** Everything the ramp's figures need from its stations: lengths, slopes, area, headroom along its width, the clear height where it passes over itself. */
function rampFigures(room, path, sp, d) {
  const st = path.stations, n = st.length, lim = d.headroom, c = [room.cx, room.cy], fit = sp.fit || 'gap';
  let plan = 0, len3 = 0, lenIn = 0, lenOut = 0, planIn = 0, planOut = 0, flightRise = 0, fPlanC = 0, fPlanIn = 0, fPlanOut = 0, innerSteep = Infinity, outerShallow = 0, lowArea = 0, deckArea = 0, walkArea = 0, lowMax = 0;
  const dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const inFlight = new Array(n - 1);
  for (const l of path.legs) for (let i = l.i0; i < l.i1; i++) inFlight[i] = l.kind === 'flight';
  if (fit === 'wide') for (const q of st) { const a = standingDist(room, lim, q.face, q.n, q.z, q.av); q.low = Number.isFinite(a) ? Math.min(a, q.w - sp.width) : q.w - sp.width; }   // the strip under the low shell: where the deck is as wide as the shell leaves it, the standing headroom starts `a` in
  for (let i = 0; i + 1 < n; i++) {
    const a = st[i], b = st[i + 1], dz = b.z - a.z, pc = dd(a.Pc, b.Pc), pi = dd(a.Pi, b.Pi), po = dd(a.Po, b.Po);
    plan += pc; planIn += pi; planOut += po;
    len3 += Math.hypot(pc, dz); lenIn += Math.hypot(pi, dz); lenOut += Math.hypot(po, dz);
    if (inFlight[i]) { flightRise += dz; fPlanC += pc; fPlanIn += pi; fPlanOut += po; if (dz > 1e-9 && pi / dz < innerSteep) innerSteep = pi / dz; if (dz > 1e-9 && po / dz > outerShallow) outerShallow = po / dz; }
    if (fit !== 'gap') { const lo0 = (a.low + b.low) / 2, wd = (a.w + b.w) / 2; lowArea += lo0 * pc; deckArea += wd * pc; walkArea += Math.max(0, wd - lo0) * pc; if (a.low > lowMax) lowMax = a.low; }
  }
  const deck = { bottom: st[0].w, top: st[n - 1].w, max: Math.max(...st.map((q) => q.w)), min: Math.min(...st.map((q) => q.w)) };
  const ring = []; for (let i = 0; i < n; i++) ring.push(st[i].Po); for (let i = n - 1; i >= 0; i--) ring.push(st[i].Pi);
  const area = Math.abs(sArea(ring));
  // headroom
  const hOf = (p, z) => { const q = room.ceil(p[0], p[1]); return q === null ? 0 : Math.max(0, q - z); };
  const mk = () => ({ min: Infinity, at: 0 }), H = { outer: mk(), centre: mk(), inner: mk() };
  let below = 0, usableMin = Infinity, usableAt = 0;
  for (let i = 0; i < n; i++) {
    const a = st[i], ho = hOf(a.Po, a.z), hc = hOf(a.Pc, a.z), hi = hOf(a.Pi, a.z);
    a.h = [ho, hc, hi];
    if (ho < H.outer.min) { H.outer.min = ho; H.outer.at = i; }
    if (hc < H.centre.min) { H.centre.min = hc; H.centre.at = i; }
    if (hi < H.inner.min) { H.inner.min = hi; H.inner.at = i; }
    if (i + 1 < n && hc < lim - 1e-6) below += Math.hypot(dd(a.Pc, st[i + 1].Pc), st[i + 1].z - a.z);
    // the width, from the inner edge, that has the clear height wanted
    let w; const wi = fit === 'gap' ? sp.width : dd(a.Po, a.Pi);
    if (hi < lim) w = 0; else if (ho >= lim) w = wi; else { let lo = 0, up = 1; for (let k = 0; k < 12; k++) { const m = (lo + up) / 2, p = [a.Pi[0] + (a.Po[0] - a.Pi[0]) * m, a.Pi[1] + (a.Po[1] - a.Pi[1]) * m]; if (hOf(p, a.z) >= lim) lo = m; else up = m; } w = wi * lo; }
    a.usable = w; if (w < usableMin) { usableMin = w; usableAt = i; }
  }
  const at = (k) => { const a = st[k]; return { s: a.s, z: a.z, sweep: Math.abs(a.th - st[0].th) / DEG, x: a.Pc[0], y: a.Pc[1] }; };
  // where the ramp passes over itself
  let between = null;
  const sweep = Math.abs(st[n - 1].th - st[0].th);
  if (sweep > TAU) {
    const sg = sp.sign; let best = Infinity, bk = -1;
    for (let k = 0; k < n; k++) {
      const target = st[k].th - sg * TAU;
      if ((target - st[0].th) * sg < 0) continue;
      let lo = 0, hi = k; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((st[mid].th - target) * sg <= 0) lo = mid; else hi = mid; }
      const j = lo, a = st[k], b = st[j];
      const ro = Math.hypot(a.Po[0] - c[0], a.Po[1] - c[1]), ri = Math.hypot(a.Pi[0] - c[0], a.Pi[1] - c[1]), qo = Math.hypot(b.Po[0] - c[0], b.Po[1] - c[1]), qi = Math.hypot(b.Pi[0] - c[0], b.Pi[1] - c[1]);
      if (Math.max(Math.min(ri, ro), Math.min(qi, qo)) < Math.min(Math.max(ri, ro), Math.max(qi, qo))) { const clear = a.z - sp.thickness - b.z; if (clear < best) { best = clear; bk = k; } }
    }
    if (bk >= 0) between = { clear: best, at: at(bk) };
  }
  return { plan, len3, lenIn, lenOut, planIn, planOut, area, rise: path.rise, sweepDeg: (sweep / DEG), turns: sweep / TAU,
    slope: { centre: fPlanC > 0 ? fPlanC / flightRise : 0, inner: fPlanIn > 0 ? fPlanIn / flightRise : 0, outer: fPlanOut > 0 ? fPlanOut / flightRise : 0 },   // run per rise (1:k)
    deck, innerSteepest: Number.isFinite(innerSteep) ? innerSteep : 0, outerShallowest: outerShallow, strips: fit === 'gap' ? null : { lowMax, lowArea, walkArea, deckArea, walkWidth: sp.width },
    head: { outer: { min: H.outer.min, ...at(H.outer.at) }, centre: { min: H.centre.min, ...at(H.centre.at) }, inner: { min: H.inner.min, ...at(H.inner.at) }, below, limit: lim, usable: { min: usableMin, ...at(usableAt) } }, between };
}

/** The gap from the shell that gives the headroom wanted at the centre line over the whole length, by bisection on the gap; null when none does. */
function gapFor(room, sp, d, opt) {
  const lim = d.headroom, centreMin = (gap) => {
    const path = rampPath(room, { ...sp, gap }, { ...opt, step: Math.max(opt.step || 0.5, 1) });
    if (!path.ok) return null;
    let m = Infinity; const st = path.stations;
    for (let i = 0; i < st.length; i++) { const q = room.ceil(st[i].Pc[0], st[i].Pc[1]); const h = q === null ? 0 : Math.max(0, q - st[i].z); if (h < m) m = h; }
    return m;
  };
  if ((centreMin(sp.gap) ?? -1) >= lim) return sp.gap;
  let hi = Math.max(sp.gap, 50), ok = null;
  const top = room.R(sp.th0, sp.z1) - sp.width - 200;
  for (let k = 0; k < 16 && hi <= top + 1; k++) { const m = centreMin(hi); if (m !== null && m >= lim) { ok = hi; break; } hi *= 1.6; }
  if (ok === null) { const m = centreMin(top); if (m !== null && m >= lim) ok = top; else return null; }
  let lo = Math.max(sp.gap, 0), up = ok;
  for (let k = 0; k < 24; k++) { const mid = (lo + up) / 2, m = centreMin(mid); if (m !== null && m >= lim) up = mid; else lo = mid; }
  return up;
}

/** Where a ray from c at azimuth th last leaves the polygon O (a floor's outline), or null. */
function rayHit(O, c, th) {
  const ux = Math.cos(th), uy = Math.sin(th);
  let best = null, bt = -1;
  for (let i = 0; i < O.length; i++) {
    const a = O[i], b = O[(i + 1) % O.length], ax = a[0] - c[0], ay = a[1] - c[1], dx = b[0] - a[0], dy = b[1] - a[1], den = ux * dy - uy * dx;
    if (Math.abs(den) < 1e-12) continue;
    const t = -(ux * ay - uy * ax) / den;
    if (t < -1e-9 || t > 1 + 1e-9) continue;
    const r = ux * (ax + t * dx) + uy * (ay + t * dy);
    if (r > bt) { bt = r; best = [c[0] + r * ux, c[1] + r * uy]; }
  }
  return best;
}
/**
 * A band that goes all the way round (the ramp climbs under the floor for a turn or more, passing over itself): the floor is trimmed back to the ramp's INNER edge
 * all round, whichever pass is the innermost at each azimuth. One star-shaped (so simple) outline: radius = the least inner-edge radius of any pass at that azimuth,
 * never beyond the floor's own edge.
 */
function trimToInner(O, c, inner) {
  const J = 360, rmin = new Float64Array(J).fill(Infinity);
  for (const q of inner) { const j = Math.floor(((((q.th % TAU) + TAU) % TAU) / TAU) * J) % J, r = Math.hypot(q.p[0] - c[0], q.p[1] - c[1]); if (r < rmin[j]) rmin[j] = r; }
  const have = []; for (let j = 0; j < J; j++) if (Number.isFinite(rmin[j])) have.push(j);
  if (have.length < J * 0.5) return null;
  for (let j = 0; j < J; j++) {   // an empty bin takes the nearest filled neighbours' mean
    if (Number.isFinite(rmin[j])) continue;
    let a = 1, b = 1; while (!Number.isFinite(rmin[(j - a + J) % J]) && a < J) a++; while (!Number.isFinite(rmin[(j + b) % J]) && b < J) b++;
    rmin[j] = (rmin[(j - a + J) % J] * b + rmin[(j + b) % J] * a) / (a + b);
  }
  const out = [];
  for (let j = 0; j < J; j++) {
    const th = ((j + 0.5) / J) * TAU, e = rayHit(O, c, th), re = e ? Math.hypot(e[0] - c[0], e[1] - c[1]) : Infinity, r = Math.min(rmin[j], re);
    out.push([c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]);
  }
  const a = sArea(out);
  return a > 0 && a < sArea(O) - 1e4 ? out : null;
}
/**
 * The floor's outline O (counter-clockwise, star-shaped about c) with the band along the wall that the ramp climbs under cut out of it: the outline between the
 * band's two ends is replaced by the band's INNER edge (inner = [{ th, p }] in the ramp's order, sign = +1 counter-clockwise). null when the band goes all the way
 * round (then a hole is used) or the result is not a smaller counter-clockwise polygon.
 */
export function notchOutline(O, c, inner, sign) {
  if (!inner || inner.length < 2) return null;
  const seq = sign > 0 ? inner : inner.slice().reverse(), thLo = seq[0].th, thHi = seq[seq.length - 1].th, span = thHi - thLo;
  if (!(span > 0.02)) return null;
  if (span > TAU - 0.1) return trimToInner(O, c, inner);
  const az = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const inSpan = (p) => { const d = (((az(p) - thLo) % TAU) + TAU) % TAU; return d < span; };
  const n = O.length; let s0 = -1;
  for (let i = 0; i < n; i++) if (!inSpan(O[i])) { s0 = i; break; }
  const peLo = rayHit(O, c, thLo), peHi = rayHit(O, c, thHi);
  if (s0 < 0 || !peLo || !peHi) return null;
  const path = seq.map((q) => { const e = rayHit(O, c, q.th); if (e && Math.hypot(q.p[0] - c[0], q.p[1] - c[1]) >= Math.hypot(e[0] - c[0], e[1] - c[1]) - 1) return e; return q.p; });
  const out = []; let done = false;
  for (let k = 0; k < n; k++) {
    const i = (s0 + k) % n, p = O[i];
    if (inSpan(p)) continue;
    if (!done && inSpan(O[(i + n - 1) % n])) { out.push(peLo, ...path, peHi); done = true; }
    out.push(p);
  }
  if (!done) out.push(peLo, ...path, peHi);
  const res = out.filter((q, i) => { const r = out[(i + out.length - 1) % out.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.5; });
  const a = sArea(res);
  return a > 0 && a < sArea(O) - 1e4 && res.length >= 6 ? res : null;
}

/** The volume of a ramp's deck from its stations (the meshes' own, without keeping them): flights and landings, vertical thickness, a 1 mm foot at the floor it leaves. */
function deckVolume(path, thickness, z0) {
  let vol = 0;
  for (const l of path.legs) {
    const secs = [];
    for (let i = l.i0; i <= l.i1; i++) { const a = path.stations[i], zb = Math.max(a.z - thickness, z0 - 1); secs.push([[a.Po[0], a.Po[1], a.z], [a.Pi[0], a.Pi[1], a.z], [a.Pi[0], a.Pi[1], zb], [a.Po[0], a.Po[1], zb]]); }
    vol += sweepMesh(secs).volume;
  }
  return vol;
}

/**
 * One way a perimeter ramp can meet the shell, evaluated: { ok, path, sp, F, W? } (or { ok: false, why }).
 *   'gap'      the typed gap (as before);
 *   'wide'     one deck width from the shell inward, the width that works at the worst station (the fixed point of: width = least standing headroom distance there + the walking width);
 *   'widening' the inner edge moves in only as far as each station needs.
 */
function fitPath(room, sp, fit, opt, d) {
  const sp1 = { ...sp, fit, headroom: d.headroom };
  if (fit === 'wide') {
    let W = sp.width, path = null, last = null;
    for (let it = 0; it < 14; it++) {
      path = rampPath(room, { ...sp1, deckW: W }, opt);
      if (!path.ok) return path;
      let need = 0, avMin = Infinity;
      for (const q of path.stations) { const a = standingDist(room, d.headroom, q.face, q.n, q.z, q.av); if (a + sp.width > need) need = a + sp.width; if (q.av < avMin) avMin = q.av; }
      last = { need, avMin };
      if (!Number.isFinite(need)) { W = avMin - 101; path = rampPath(room, { ...sp1, deckW: W }, opt); if (!path.ok) return path; break; }
      if (need <= W + 0.5) break;
      W = need;
    }
    const spW = { ...sp1, deckW: W };
    return { ok: true, path, sp: spW, F: rampFigures(room, path, spW, d), W, noHead: last && !Number.isFinite(last.need) };
  }
  const path = rampPath(room, sp1, opt);
  if (!path.ok) return path;
  return { ok: true, path, sp: sp1, F: rampFigures(room, path, sp1, d) };
}
const fitBrief = (ev, sp, d) => ({ fit: ev.sp.fit, gap: ev.sp.gap, deck: ev.F.deck, area: ev.F.area, volume: deckVolume(ev.path, sp.thickness, sp.z0), walk: ev.F.head.centre.min >= d.headroom - 1e-6, strips: ev.F.strips, steepest: ev.F.innerSteepest, len3: ev.F.len3, turns: ev.F.turns });

/** Rail sides and kinds along the ramp's stations. → [{ side, kind: 'guard' | 'hand', line, posts }] */
function perimeterRails(row, path, p, cfg, ev) {
  const out = [];
  if (!cfg.any) return out;
  const side = p.rail === undefined ? 'both' : p.rail;
  if (side === 'none') return out;
  const ps = railIn(cfg), st = path.stations;
  const inward = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy) || 1; return [dx / h, dy / h]; };
  const lineIn = [], lineOut = [], lineW = [];
  for (const q of st) {
    const u = inward(q.Pi, q.Po); lineIn.push([q.Pi[0] + u[0] * ps, q.Pi[1] + u[1] * ps, q.z]);
    const o = inward(q.Po, q.Pi); lineOut.push([q.Po[0] + o[0] * ps, q.Po[1] + o[1] * ps, q.z]);
    const w = inward(q.Pw, q.Po); lineW.push([q.Pw[0] + w[0] * ps, q.Pw[1] + w[1] * ps, q.z]);
  }
  const edge = (name, line, guarded) => {
    if (cfg.guard && guarded) { out.push({ side: name, kind: 'guard', line, posts: true }); if (cfg.hand) out.push({ side: name, kind: 'hand', line, posts: false }); }
    else if (cfg.hand) out.push({ side: name, kind: 'hand', line, posts: true });
  };
  if (side === 'inner' || side === 'both') edge('inner', lineIn, true);
  if (side === 'outer' || side === 'both') {
    if (p.fit === 'gap') { if (p.gap > 1) edge('outer', lineOut, true); }
    else edge('shell', lineW, false);   // wide and widening: the outer side is the shell; a handrail on posts at the walking strip's outer line, at the handrail height
  }
  return out;
}

function buildPerimeter(p, ctx) {
  const { d, room, kept, U } = ctx, problems = [], cfg = ctx.guards;
  const row = { n: p.n, used: false, remarks: [], from: p.from, dir: p.dir, fromFloor: p.fromFloor, toFloor: p.toFloor, fit: p.fit, wall: p.wall };
  const bad = (code, vars = {}) => { problems.push({ code, vars: { n: p.n, ...vars } }); row.remarks.push(code); return { row, elements: [], problems, hole: null }; };
  if (!floorUsed(ctx, p.fromFloor) || floorTop(ctx, p.fromFloor) === null) return bad('pramp.floor', { floor: p.fromFloor });
  if (!floorUsed(ctx, p.toFloor) || floorTop(ctx, p.toFloor) === null) return bad('pramp.floor', { floor: p.toFloor });
  const z0 = floorTop(ctx, p.fromFloor), z1 = floorTop(ctx, p.toFloor);
  if (!(z1 > z0 + 10)) return bad('pramp.up', {});
  const sp = { z0, z1, th0: p.start * DEG, sign: p.dir === 'cw' ? -1 : 1, width: p.width, gap: p.gap, thickness: p.thickness, slope: p.slope, every: p.landingEvery, landing: p.landing };
  const opt = ctx.opt;
  const ev = fitPath(room, sp, p.fit, opt, d);
  if (!ev.ok) return bad(ev.why === 'long' ? 'pramp.long' : ev.why === 'seam0' ? 'pramp.seam0' : 'pramp.wide', {});
  const { path, F } = ev;
  row.sp = ev.sp;
  Object.assign(row, { used: true, z0, z1, rise: path.rise, width: p.width, gap: p.fit === 'gap' ? p.gap : 0, thickness: p.thickness, slopeInput: p.slope, flights: path.flights, startDeg: p.start, ...F, walk: F.head.centre.min >= d.headroom - 1e-6 });
  if (ev.W !== undefined) row.deckW = ev.W;
  if (path.seam) { row.seam = { ...path.seam, reached: path.rise, wanted: z1 - z0 }; row.remarks.push('pramp.seam'); problems.push({ code: 'pramp.seam', vars: { n: p.n, z: U(z0 + path.rise), wanted: U(z1), left: U(z1 - z0 - path.rise) } }); }
  // the elements: the IfcRamp and its flights and landings
  const pre = 'USERDEFINED', key = 'pramp' + p.n;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const parent = el(key, 'ramps', 'IFCRAMP', 'Curved ramp ' + p.n, 'concrete', COLOR.ramp, { predefined: pre, objectType: 'Curved ramp', container: true, props: { Slope: p.slope, Flights: path.flights, WidthMm: p.width, RiseMm: path.rise, GapMm: row.gap, ThicknessMm: p.thickness, Direction: p.dir, StartDeg: p.start, LengthMm: F.len3, Fit: p.fit } });
  if (p.fromFloor > 0) parent.level = z0;
  const elements = [parent];
  let vol = 0, fi = 0, li = 0;
  for (const l of path.legs) {
    const secs = [];
    for (let i = l.i0; i <= l.i1; i++) { const a = path.stations[i], zb = Math.max(a.z - p.thickness, z0 - 1); secs.push([[a.Po[0], a.Po[1], a.z], [a.Pi[0], a.Pi[1], a.z], [a.Pi[0], a.Pi[1], zb], [a.Po[0], a.Po[1], zb]]); }
    const m = sweepMesh(secs), isF = l.kind === 'flight';
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const e1 = el(key + (isF ? 'f' + (++fi) : 'l' + (++li)), 'ramps', isF ? 'IFCRAMPFLIGHT' : 'IFCSLAB', (isF ? 'Curved ramp flight ' : 'Curved ramp landing ') + p.n + '.' + (isF ? fi : li), 'concrete', COLOR.ramp, { predefined: isF ? 'SPIRAL' : 'LANDING', parent: key, props: { RiseMm: Math.abs(l.z1 - l.z0) } });
    const lring = []; for (let i = l.i0; i <= l.i1; i++) lring.push(path.stations[i].Po); for (let i = l.i1; i >= l.i0; i--) lring.push(path.stations[i].Pi);
    e1.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); e1.qty.volume = m.volume; e1.qty.area = Math.abs(sArea(lring)); vol += m.volume; row.open = (row.open || 0) + m.open;   // the area is the plan area of the leg, as for a straight ramp
    elements.push(e1);
  }
  row.volume = vol; parent.qty = {};
  // the other ways to meet the shell, with their numbers (offered when the ramp is too low against it; a wider one is compared with the other wider one)
  row.options = null;
  if (!path.seam && !room.open && ctx.opt.grid !== 'coarse') {   // the page asks for them with the fine build: while typing (coarse) the offers wait, so typing stays quick
    const o = {}, base = { ...sp };
    const coarse = { ...opt, step: Math.max(opt.step || 0.5, 1) };
    try {
      const want = row.walk && p.fit !== 'gap' ? ['wide', 'widening'].filter((f) => f !== p.fit) : row.walk ? [] : ['wide', 'widening'];
      for (const f of want) { const e2 = fitPath(room, base, f, coarse, d); if (e2.ok) o[f] = fitBrief(e2, sp, d); }
      o[p.fit] = fitBrief({ ...ev, sp: ev.sp }, sp, d);
      if (!row.walk && p.fit === 'gap') {
        const g = gapFor(room, { ...sp, fit: 'gap' }, d, opt);
        if (g !== null) { const e3 = fitPath(room, { ...sp, gap: g }, 'gap', coarse, d); if (e3.ok) { o.gap = fitBrief(e3, sp, d); o.gap.gapNeeded = g; } }
      }
    } catch { /* an offer that cannot be worked out is left out */ }
    row.options = o;
  }
  const gapNeeded = row.walk || p.fit !== 'gap' ? null : (row.options && row.options.gap ? row.options.gap.gapNeeded : gapFor(room, { ...sp, fit: 'gap' }, d, opt));
  row.gapFor = gapNeeded;
  // remarks
  if (!row.walk) {
    row.remarks.push('pramp.headroom');
    problems.push({ code: p.fit !== 'gap' ? 'pramp.headroom.fit' : gapNeeded !== null ? 'pramp.headroom' : 'pramp.headroom.nogap', vars: { n: p.n, least: U(F.head.centre.min), z: U(F.head.centre.z), length: U(F.head.below), headroom: U(d.headroom), gap: gapNeeded === null ? '' : U(gapNeeded) } });
  }
  if (p.fit === 'gap' && p.gap > 1) { row.remarks.push('pramp.guardout'); problems.push({ code: 'pramp.guardout', vars: { n: p.n, gap: U(p.gap) } }); }
  if (F.between && F.between.clear < d.headroom) { row.remarks.push('pramp.between'); problems.push({ code: 'pramp.between', vars: { n: p.n, clear: U(Math.max(0, F.between.clear)), headroom: U(d.headroom) } }); }
  if (p.fit !== 'gap' && F.innerSteepest > 0 && F.innerSteepest < p.slope * 0.8) { row.remarks.push('pramp.innersteep'); problems.push({ code: 'pramp.innersteep', vars: { n: p.n, steepest: '1:' + (Math.round(F.innerSteepest * 10) / 10), slope: '1:' + p.slope } }); }
  // openings it passes
  for (const o of kept) {
    const pad = Math.atan2(p.width, Math.max(1, room.R(0, o.sill))) + 0.02;
    let hit = null;
    for (let i = 0; i < path.stations.length && !hit; i++) {
      const a = path.stations[i], ang = Math.atan2(a.Po[1], a.Po[0]), c = (o.a0 + o.a1) / 2, dA = Math.abs(((ang - c + Math.PI) % TAU + TAU) % TAU - Math.PI);
      if (dA <= o.half + pad && a.z + 0 > o.sill - p.thickness - 1 && a.z < o.sill + o.height) hit = a;
    }
    if (hit) { row.remarks.push('pramp.opening'); problems.push({ code: 'pramp.opening', vars: { n: p.n, opening: o.n, z: U(hit.z) } }); }
  }
  for (let f = p.fromFloor + 1; f < p.toFloor; f++) if (floorUsed(ctx, f)) { row.remarks.push('pramp.passes'); problems.push({ code: 'pramp.passes', vars: { n: p.n, floor: f } }); }
  if (d.floorSupport === 'shell') { row.remarks.push('pramp.shell'); problems.push({ code: 'pramp.shell', vars: { n: p.n } }); }
  // the hole in the floor it arrives at: from where the clear height to the underside of that floor falls below the headroom, to the end of the ramp
  const fr = ctx.floorRows[p.toFloor - 1], fl = d.floors[p.toFloor - 1];
  let hole = null;
  if (fr && fl) {
    const st = path.stations, zLimit = fl.level - fl.thickness - d.headroom;
    let a = 0; while (a < st.length - 1 && st[a].z < zLimit) a++;
    const edgeR = (th) => Math.min(room.R(th, fl.level), room.R(th, fl.level - fl.thickness)) - 20;
    const idx = []; for (let i = a; i < st.length; i += 4) idx.push(i); if (idx[idx.length - 1] !== st.length - 1) idx.push(st.length - 1);
    const out = [], inn = [];
    for (const i of idx) {
      const s0 = st[i], r = edgeR(s0.th), c = [room.cx, room.cy];
      let po = s0.Po; const ro = Math.hypot(po[0] - c[0], po[1] - c[1]);
      if (ro > r) po = [c[0] + ((po[0] - c[0]) * r) / ro, c[1] + ((po[1] - c[1]) * r) / ro];
      out.push(po); inn.push(s0.Pi);
    }
    let poly = [...out, ...inn.slice().reverse()];
    if (sArea(poly) > 0) poly = poly.reverse();
    const reaches = st[st.length - 1].z >= zLimit - 1e-6;
    if (reaches && poly.length >= 6 && Math.abs(sArea(poly)) > 1e4) { hole = { floor: p.toFloor, poly, sign: sp.sign, span: Math.abs(st[st.length - 1].th - st[a].th), inner: idx.map((i) => ({ th: st[i].th, p: st[i].Pi, z: st[i].z })), idx, a }; row.hole = { floor: p.toFloor, area: Math.abs(sArea(poly)), from: a }; }
  }
  row.guide = { outline: ring3(path.stations), legs: path.legs.map((l) => ({ kind: l.kind, a: path.stations[l.i0].Po, b: path.stations[l.i0].Pi })), up: path.stations.filter((q, i) => i % Math.max(1, Math.floor(path.stations.length / 160)) === 0).map((q) => q.Pc), end: path.stations[path.stations.length - 1] };
  if (p.fit !== 'gap') row.guide.walkLine = path.stations.filter((q, i) => i % Math.max(1, Math.floor(path.stations.length / 240)) === 0 || i === path.stations.length - 1).map((q) => q.Pw);
  row.path = path;
  // guards and handrails
  row.rails = perimeterRails(row, path, p, cfg, ev);
  return { row, elements, problems, hole };
}
const ring3 = (st) => { const r = []; for (let i = 0; i < st.length; i += 2) r.push(st[i].Po); if ((st.length - 1) % 2) r.push(st[st.length - 1].Po); for (let i = st.length - 1; i >= 0; i -= 2) r.push(st[i].Pi); r.push(st[0].Pi); return r; };

// ---------------------------------------------------------------------------------------------------------------- the whole
/** A ring's revolved floor (an annulus) as an extruded prism with the courtyard as its hole, so that a notch can be cut in it. */
function ringFloorToExt(e, row) {
  const pc = e.pieces.find((x) => x.rev);
  if (!pc) return;
  let lo = Infinity, hi = 0; for (const q of pc.profile) { if (q[0] < lo) lo = q[0]; if (q[0] > hi) hi = q[0]; }
  const out = circle(hi, 240), hole = circle(lo, 240).reverse();
  e.pieces = e.pieces.map((x) => (x === pc ? { ext: true, outline: out, holes: lo > 1 ? [hole] : [], z0: row.level - row.thickness, z1: row.level } : x));
}
/**
 * A star-shaped polygon about c (counter-clockwise) with the radius of `poly` except where the ramp's inner edge `inner` ([{ th, p }] in the ramp's order) lies: there the
 * radius is the larger of the two (the courtyard's hole grows out to the ramp's inner edge, whichever pass is the outermost).
 */
function growStar(poly, c, inner) {
  const J = 720, base = new Float64Array(J), rr = new Float64Array(J);
  for (let j = 0; j < J; j++) { const th = ((j + 0.5) / J) * TAU, e = rayHit(poly, c, th); base[j] = e ? Math.hypot(e[0] - c[0], e[1] - c[1]) : 0; rr[j] = base[j]; }
  for (let i = 0; i + 1 < inner.length; i++) {
    const a = inner[i], b = inner[i + 1], ra = Math.hypot(a.p[0] - c[0], a.p[1] - c[1]), rb = Math.hypot(b.p[0] - c[0], b.p[1] - c[1]);
    const n = Math.max(1, Math.ceil(Math.abs(b.th - a.th) / (TAU / J)));
    for (let k = 0; k <= n; k++) { const t = k / n, th = a.th + (b.th - a.th) * t, j = Math.floor(((((th % TAU) + TAU) % TAU) / TAU) * J) % J, r = ra + (rb - ra) * t; if (r > rr[j]) rr[j] = r; }
  }
  const out = [];
  for (let j = 0; j < J; j++) { const th = ((j + 0.5) / J) * TAU; out.push([c[0] + rr[j] * Math.cos(th), c[1] + rr[j] * Math.sin(th)]); }
  return out;
}
/** Replace one hole of a floor piece by a larger one (the courtyard grown out to a ramp): updates the floor row and the element's quantities. → the area taken away, mm². */
function reshapeHole(e, row, pc, idx, next) {
  const A = (q) => Math.abs(sArea(q)), cut = A(next) - A(pc.holes[idx]);
  if (!(cut > 0)) return 0;
  const was = row.volume;
  pc.holes[idx] = next.slice().reverse();
  row.area = Math.max(0, row.area - cut); row.volume = Math.max(0, row.volume - cut * row.thickness);
  if (was > 0) row.weight *= row.volume / was;
  row.loadKN = (row.load * row.area) / 1e6;
  e.qty.volume = row.volume; e.qty.area = row.area;
  return cut;
}

/** The guard and handrail elements of a perimeter ramp from its rail lines. */
function perimeterRailElements(p, row, ctx) {
  const cfg = ctx.guards, G = [], H = [];
  for (const r of row.rails || []) { const run = buildRun(cfg, r.kind, r.line, { posts: r.posts }); if (run.length > 0) (r.kind === 'guard' ? G : H).push(run); }
  const level = p.fromFloor > 0 ? row.z0 : undefined, out = [];
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (G.length) { const e = railElement('pramp' + p.n + 'guard', 'Guard, ramp round the wall ' + p.n, 'guard', G, { level }); if (e) out.push(e); }
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (H.length) { const e = railElement('pramp' + p.n + 'hand', 'Handrail, ramp round the wall ' + p.n, 'hand', H, { level }); if (e) out.push(e); }
  row.railStats = { guardLength: G.reduce((t, r) => t + r.length, 0), handLength: H.reduce((t, r) => t + r.length, 0), posts: [...G, ...H].reduce((t, r) => t + r.posts.length, 0), sides: (row.rails || []).map((r) => r.side + ':' + r.kind) };
  return out;
}

/**
 * Build the platforms, ways down and perimeter ramps of a design into `built` (elements pushed, floors punched). input = cleanRampInput(raw). opt.grid 'coarse' = lighter.
 * → { platforms: [row], pramps: [row], input, guards, problems, room: { kind, joined } } and the remarks are also pushed to built.problems.
 */
export function applyRamps(d, built, input, opt = {}) {
  const U = (mm, unit) => (unit === 'm2' ? (d.units === 'imperial' ? (mm / 92903.04).toFixed(0) + ' ft²' : (mm / 1e6).toFixed(1) + ' m²') : lengthText(mm, d.units)), problems = [], res = { platforms: [], pramps: [], input, guards: input.guards, problems, room: null };
  const roomP = makeRoom(d, built, { grid: opt.grid });
  if (roomP.fail) { problems.push({ code: 'ramp.' + roomP.fail, vars: {} }); built.problems.push(...problems); return res; }
  res.room = { kind: roomP.kind, joined: roomP.joined, crown: roomP.crown, ring: !!roomP.ring };
  if (roomP.joined) problems.push({ code: 'ramp.joined', vars: {} });
  const gcfg = input.guards || cleanGuardInput(null), copt = { step: opt.grid === 'coarse' ? 1 : 0.5, grid: opt.grid };
  const ctx = { d, room: roomP, built, guards: gcfg, kept: (built.layout && built.layout.kept) || [], floorRows: (built.metrics && built.metrics.floors) || [], U, opt: copt };
  for (const p of input.platforms) {
    const r = buildPlatform(p, ctx);
    res.platforms.push(r.row); built.elements.push(...r.elements); problems.push(...r.problems);
  }
  const rooms = new Map();
  for (const p of input.pramps) {
    // the room this ramp runs round: a ring's wall; joined domes: the whole figure's outline, or one dome's own face (stopping at a seam opening)
    const zTop = floorTop(ctx, p.toFloor) === null ? 0 : floorTop(ctx, p.toFloor), kk = (d.shape === 'torus' ? p.wall : 'x') + '|' + p.follow + '|' + Math.round(zTop);
    if (!rooms.has(kk)) rooms.set(kk, makeRoom(d, built, { grid: opt.grid, wall: p.wall, follow: p.follow, zTop }));
    const room = rooms.get(kk), cx = { ...ctx, room };
    if (room.fail) { problems.push({ code: 'pramp.room', vars: { n: p.n } }); res.pramps.push({ n: p.n, used: false, remarks: ['pramp.room'], from: p.from, dir: p.dir, fromFloor: p.fromFloor, toFloor: p.toFloor, fit: p.fit }); continue; }
    if (room.joinedNote === 'neck') problems.push({ code: 'pramp.neck', vars: { n: p.n, z: U(zTop) } });
    const r = buildPerimeter(p, cx);
    r.row.room = room.joinedKind ? room.joinedKind : room.kind;
    res.pramps.push(r.row); built.elements.push(...r.elements); problems.push(...r.problems);
    if (r.row.used) built.elements.push(...perimeterRailElements(p, r.row, cx));
    if (r.hole) {
      const fl = d.floors[r.hole.floor - 1], key = 'floor' + r.hole.floor, e = built.elements.find((x) => x.key === key);
      const rows = [ctx.floorRows[r.hole.floor - 1], (built.layout.floors || []).find((x) => x.n === r.hole.floor)].filter(Boolean);
      let cut = 0, next = null, old = null;
      if (e && rows.length) {
        if (room.ring && !room.part) ringFloorToExt(e, rows[0]);
        const rr = Math.min(room.R(0, fl.level), room.R(0, fl.level - fl.thickness)), probe = r.hole.inner[Math.floor(r.hole.inner.length / 2)].p;
        const inRing = room.ring && !room.part && room.wall === 'inner';   // a ring with an opening has no courtyard hole in its floor: its notch is cut like any other
        const piece = inRing ? e.pieces.find((pc) => pc.ext && (pc.holes || []).length) : e.pieces.find((pc) => pc.ext && inPoly(pc.outline, probe[0], probe[1]));
        old = piece && !inRing ? piece.outline : room.kind === 'round' ? circle(rr, 240) : null;
        if (inRing) {
          // the ramp runs along the courtyard wall: the courtyard's hole in the floor grows out to the ramp's inner edge
          if (piece && piece.holes[0]) { const hole = piece.holes[0].slice().reverse(); cut = reshapeHole(e, rows[0], piece, 0, growStar(hole, [0, 0], r.hole.inner)); r.row.notch = cut > 0; r.row.trim = cut > 0 && r.hole.span > TAU - 0.1; next = null; }
        } else {
          // a notch along the wall (one simple outline: every kernel extrudes it the same way); a hole only when the band goes all the way round
          const own = room.joinedKind === 'own';
          next = old && !own ? notchOutline(old, [room.cx, room.cy], r.hole.inner, r.hole.sign) : null;
          if (next) { cut = reshapeFloor(e, rows[0], old, next); r.row.notch = cut > 0; r.row.trim = cut > 0 && r.hole.span > TAU - 0.1; }
          if (!(cut > 0)) cut = punchFloor(e, rows[0], [r.hole.poly], room.part ? room.loop(fl.level) : room.kind === 'round' ? circle(rr, 240) : null);
        }
        for (let i = 1; i < rows.length; i++) { rows[i].area = rows[0].area; rows[i].volume = rows[0].volume; rows[i].weight = rows[0].weight; rows[i].loadKN = rows[0].loadKN; }
      }
      if (cut > 0) { r.row.holeCut = cut; problems.push({ code: 'pramp.hole', vars: { n: p.n, floor: r.hole.floor, area: U(cut, 'm2') } }); }
      else { r.row.hole = null; problems.push({ code: 'pramp.nohole', vars: { n: p.n, floor: r.hole.floor } }); }
      // a guard along the floor's edge round the opening the ramp arrives through
      if (cut > 0 && gcfg.guard && p.rail !== 'none') {
        const ps = railIn(gcfg), st = r.row.path.stations, lv = fl.level;
        let line = null;
        if (r.row.trim && next) { const lp = insetClosed(next, ps).map((q) => [q[0], q[1], lv]); line = [...lp, lp[0]]; }
        else {
          const away = (q) => { const dx = q.Pi[0] - q.Po[0], dy = q.Pi[1] - q.Po[1], h = Math.hypot(dx, dy) || 1; return [dx / h, dy / h]; };
          const pts = []; const a0 = r.hole.a, a1 = st.length - 1;
          for (let i = a0; i <= a1; i += 3) pts.push(i); if (pts[pts.length - 1] !== a1) pts.push(a1);
          const need = pts.filter((i) => lv - st[i].z > gcfg.drop);
          if (need.length >= 2) {
            const first = pts.indexOf(need[0]), last = pts.indexOf(need[need.length - 1]);
            line = pts.slice(first, last + 1).map((i) => { const u = away(st[i]); return [st[i].Pi[0] + u[0] * ps, st[i].Pi[1] + u[1] * ps, lv]; });
            const q0 = st[pts[first]], u0 = away(q0), edge0 = r.hole.poly.length ? q0.Po : q0.Po;   // the cut's outer end, where the opening meets the wall
            line.unshift([edge0[0] + u0[0] * ps, edge0[1] + u0[1] * ps, lv]);
          }
        }
        if (line && line.length >= 2) {
          const run = buildRun(gcfg, 'guard', line, { posts: true });
          // i18n-ignore: an element name or object type stored in the model and written into the IFC file
          const ge = run.length > 0 ? railElement('pramp' + p.n + 'floorguard', 'Guard round the floor opening, ramp ' + p.n, 'guard', [run], { level: lv }) : null;
          if (ge) { built.elements.push(ge); r.row.floorGuard = { length: run.length, posts: run.posts.length, floor: r.hole.floor }; }
        }
      }
    }
  }
  built.problems.push(...problems);
  return res;
}

// ---------------------------------------------------------------------------------------------------------------- drawings
const lenT = (d, mm) => (d.units === 'imperial' ? (mm / 304.8).toFixed(2) + ' ft' : (mm / 1000).toFixed(2) + ' m');
const slopeT = (k) => '1:' + (Math.round(k * 10) / 10) + ' (' + (Math.round(1000 / k) / 10) + '%)';
const LAY = 'DOME-RAMP';
const polyE = (pts, closed = true, layer = LAY) => ({ type: 'poly', layer, pts: pts.map((p) => [p[0], p[1]]), closed });
const textE = (at, s, h = 110, ha = 'center', layer = 'DOME-TEXT') => ({ type: 'text', layer, at, h, s: String(s), ha });
/** An arrow along a polyline whose last point is the tip. */
function arrowE(pts, head = 260) {
  const out = [polyE(pts, false)], n = pts.length;
  if (n >= 2) { const a = pts[n - 2], b = pts[n - 1], u = toward(a, b), l = [-u[1], u[0]]; out.push(polyE([[b[0] - u[0] * head + l[0] * head / 2.5, b[1] - u[1] * head + l[1] * head / 2.5], b, [b[0] - u[0] * head - l[0] * head / 2.5, b[1] - u[1] * head - l[1] * head / 2.5]], false)); }
  return out;
}

/** The plan of every platform, way down and perimeter ramp: outlines, an UP arrow and the slope written. */
export function rampPlanEnts(result, words = {}) {
  const r = result.ramps, d = result.design, out = [];
  if (!r) return out;
  const W = { up: 'UP', platform: 'Platform', sunk: 'Sunk', steps: 'steps', ramp: 'Ramp', ...words };
  for (const p of r.platforms) {
    if (!p.used) continue;
    out.push(polyE(p.poly));
    const c = [p.poly.reduce((t, q) => t + q[0], 0) / p.poly.length, p.poly.reduce((t, q) => t + q[1], 0) / p.poly.length];
    out.push(textE(c, (p.sunk ? W.sunk : W.platform) + ' ' + p.n + (p.sunk ? ' -' : ' +') + lenT(d, p.height) + ': ' + (d.units === 'imperial' ? (p.area / 92903.04).toFixed(0) + ' ft²' : (p.area / 1e6).toFixed(1) + ' m²'), 110));
    for (const dn of p.downs) {
      const g = dn.guide; if (!g) continue;
      if (dn.kind === 'steps') {
        out.push(polyE(g.outline)); for (const t of g.treads) out.push({ type: 'line', layer: LAY, a: t[0], b: t[1] });
        out.push(...arrowE(g.pts)); const m = [(g.pts[0][0] + g.pts[1][0]) / 2, (g.pts[0][1] + g.pts[1][1]) / 2];
        out.push(textE(m, W.up + ' ' + dn.risers + ' x ' + lenT(d, dn.riser), 90));
      } else {
        for (const q of g.polys) out.push(polyE(q)); out.push(...arrowE(g.pts));
        const m = g.pts[Math.floor(g.pts.length / 2)];
        out.push(textE(m, W.up + ' ' + slopeT(dn.slope) + (dn.fit ? '' : ' !'), 90));
      }
    }
  }
  for (const q of r.pramps) {
    if (!q.used) continue;
    const g = q.guide;
    out.push(polyE(g.outline));
    if (g.walkLine && g.walkLine.length > 1) out.push(polyE(g.walkLine, false));   // 0.12 DOME.13: the line between the low strip and the walking strip
    for (const l of g.legs) out.push({ type: 'line', layer: LAY, a: l.a, b: l.b });
    const up = g.up.slice(); if (g.end) up.push(g.end.Pc);
    out.push(...arrowE(up, 300));
    const a = q.path.stations[Math.floor(q.path.stations.length * 0.12)];
    out.push(textE(a.Pc, W.up + ' ' + slopeT(q.slope.centre), 120));
    const b = q.path.stations[q.path.stations.length - 1];
    out.push(textE(b.Pc, '+' + lenT(d, q.z1), 110));
  }
  out.push(...guardPlanEnts(result));
  return out;
}

/**
 * 0.12.1 (finish): the guards in the plan: each guard run a line on its own layer DOME-GUARD with a small square at each post (the post's own size). Handrails are lines without posts.
 * Where a ramp arrives under a floor, its inner guard and the guard round the floor opening above it run within a post's width of each other: the ramp's line is drawn only up to where
 * the floor guard begins (both are in the model, one above the other, `headroom` apart), so the drawing shows one line there.
 */
export function guardPlanEnts(result) {
  const out = [], els = (result.built && result.built.elements) || [], cfg = (result.ramps && result.ramps.guards) || {}, ps = cfg.postSize > 0 ? cfg.postSize : 50;
  const LG = 'DOME-GUARD', near = (p, lines) => { for (const L of lines) for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], h2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / h2)); if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 2.5 * ps) return true; } return false; };
  const floorLines = els.filter((e) => /floorguard$/.test(e.key) && e.plan).flatMap((e) => e.plan.map((r) => r.line));
  for (const e of els) {
    if (e.group !== 'guards' || !e.plan) continue;
    const ramp = /^pramp\d+guard$/.test(e.key);
    for (const r of e.plan) {
      let runs = [r.line];
      if (ramp && floorLines.length) {   // stop the ramp's line where the floor guard takes over
        runs = []; let cur = [];
        for (const p of r.line) { if (near(p, floorLines)) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p); }
        if (cur.length > 1) runs.push(cur);
      }
      for (const run of runs) out.push({ type: 'poly', layer: LG, pts: run.map((p) => [p[0], p[1]]), closed: false });
      const keep = (p) => !ramp || !floorLines.length || !near(p, floorLines);
      for (const p of r.posts) if (keep(p)) { const h = ps / 2; out.push({ type: 'poly', layer: LG, pts: [[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h]], closed: true }); }
    }
  }
  return out;
}

/** The ramps and steps in section, side by side to the right of a sheet: each developed along its length (x along the centre line, y the height), with the shell over it. */
export function rampDetailEnts(result, words = {}, x0 = 0, y0 = 0) {
  const r = result.ramps, d = result.design, out = [];
  if (!r) return out;
  const W = { up: 'UP', section: 'Section', ramp: 'Ramp', steps: 'Steps', headroom: msg('dome.lib.headroom.least'), shell: 'shell', ...words };
  let y = y0;
  for (const q of r.pramps) {
    if (!q.used) continue;
    const st = q.path.stations, top = [], bot = [], ceilC = [], ceilI = [];
    for (let i = 0; i < st.length; i += Math.max(1, Math.floor(st.length / 400))) { const a = st[i]; top.push([x0 + a.s, y + a.z]); bot.push([x0 + a.s, y + Math.max(a.z - q.thickness, q.z0 - 1)]); ceilC.push([x0 + a.s, y + a.z + a.h[1]]); ceilI.push([x0 + a.s, y + a.z + a.h[2]]); }
    const a = st[st.length - 1]; top.push([x0 + a.s, y + a.z]); bot.push([x0 + a.s, y + Math.max(a.z - q.thickness, q.z0 - 1)]); ceilC.push([x0 + a.s, y + a.z + a.h[1]]); ceilI.push([x0 + a.s, y + a.z + a.h[2]]);
    out.push(polyE([...top, ...bot.slice().reverse()]));
    out.push(polyE(ceilC, false, 'DOME-SHELL')); out.push(polyE(ceilI, false, 'DOME-CLEAR'));
    out.push({ type: 'line', layer: 'DOME-BASE', a: [x0, y + q.z0], b: [x0 + q.plan, y + q.z0] }, { type: 'line', layer: 'DOME-BASE', a: [x0, y + q.z1], b: [x0 + q.plan, y + q.z1] });
    const c = q.head.centre, hh = Math.max(...ceilC.map((p) => p[1] - y), q.z1) + 500;
    out.push(textE([x0 + q.plan / 2, y + hh], W.section + ': ' + W.ramp + ' ' + q.n + ' · ' + lenT(d, q.len3) + ' · ' + slopeT(q.slope.centre) + ' · ' + W.headroom + ' ' + lenT(d, c.min), 160));
    out.push(textE([x0 + c.s, y + c.z + c.min + 250], lenT(d, c.min), 120));
    y += hh + 1500;
  }
  for (const p of r.platforms) {
    if (!p.used) continue;
    for (const dn of p.downs) {
      if (dn.kind === 'steps' && dn.risers > 1) {
        const N = dn.risers, rs = dn.riser, g = dn.going, pts = [[x0 - 800, y], [x0 - 800, y + p.height], [x0, y + p.height]];
        for (let k = 1; k < N; k++) { pts.push([x0 + (k - 1) * g, y + p.height - k * rs], [x0 + k * g, y + p.height - k * rs]); }
        pts.push([x0 + (N - 1) * g, y]);
        out.push(polyE(pts)); out.push(textE([x0 + ((N - 1) * g) / 2, y + p.height + 300], W.steps + ' ' + p.n + '.' + dn.n + ': ' + N + ' x ' + lenT(d, rs) + ' / ' + lenT(d, g), 120));
        y += p.height + 1200;
      } else if ((dn.kind === 'ramp' || dn.kind === 'curved') && dn.legs && dn.run) {
        const tk = dn.thickness, top = [], bot = [];
        for (const l of dn.legs) { top.push([x0 + l.s0, y + l.z0 - p.zb], [x0 + l.s1, y + l.z1 - p.zb]); bot.push([x0 + l.s0, y + Math.max(l.z0 - p.zb - tk, -1)], [x0 + l.s1, y + Math.max(l.z1 - p.zb - tk, -1)]); }
        out.push(polyE([[x0 - 800, y], [x0 - 800, y + p.height], ...top, ...bot.slice().reverse()]));
        out.push(textE([x0 + dn.run / 2, y + p.height + 300], W.ramp + ' ' + p.n + '.' + dn.n + ': ' + lenT(d, dn.run) + ' · ' + slopeT(dn.slope), 120));
        y += p.height + 1200;
      }
    }
  }
  return out;
}

/** Plan and details for the sheet: the details go to the right of everything already on it. */
export function rampSheetEnts(result, words, base) {
  if (!result.ramps || !(result.ramps.platforms.some((p) => p.used) || result.ramps.pramps.some((q) => q.used))) return [];
  const plan = rampPlanEnts(result, words);
  let x1 = -Infinity, ymin = Infinity;
  for (const e of base) { const pts = e.type === 'line' ? [e.a, e.b] : e.type === 'poly' ? e.pts : e.type === 'circle' || e.type === 'arc' ? [[e.c[0] + e.r, e.c[1] - e.r]] : e.type === 'text' ? [e.at] : e.type === 'dim' ? [e.p1, e.p2] : []; for (const q of pts) { if (q[0] > x1) x1 = q[0]; if (q[1] < ymin) ymin = q[1]; } }
  if (!Number.isFinite(x1)) { x1 = 0; ymin = 0; }
  return [...plan, ...rampDetailEnts(result, words, x1 + 3000, ymin)];
}

/** The report's lines for the platforms and ramps: V(value, unit, dp) → [number, unit], n(value, dp), line(...cells) are the report's own helpers. */
export function rampsCsvLines(result, t, V, n, line) {
  const r = result.ramps, out = [];
  if (!r) return out;
  const m = (mm) => V(mm / 1000, 'm').join(' '), m2 = (v) => V(v / 1e6, 'm2', 1).join(' '), m3 = (v) => V(v / 1e9, 'm3', 2).join(' '), k = (x) => '1:' + n(x, 2) + ' (' + n(100 / x, 1) + '%)';
  out.push(line(t('dome.rp.res.title')));
  out.push(line(t('dome.rp.notice')));
  for (const p of r.platforms) {
    if (!p.used) { out.push(line(t('dome.rp.pl.none', { n: p.n }))); continue; }
    if (p.sunk) out.push(line(t('dome.sk.title') + ' ' + p.n, t('dome.pl.height.sunk'), m(p.height), t('dome.rp.pr.area'), m2(p.area), m3(p.volume), p.on === 0 ? t('dome.q.sunk.dig') + ' ' + m3(p.dig || 0) : t('dome.rp.sk.clear') + ' ' + m(p.clear || 0)));
    else out.push(line(t('dome.pl.title') + ' ' + p.n, t('dome.pl.height'), m(p.height), t('dome.rp.pr.area'), m2(p.area), m3(p.volume)));
    for (const dn of p.downs) {
      if (dn.kind === 'steps') out.push(line(t('dome.dn.kind.steps') + ' ' + p.n + '.' + dn.n, dn.risers, m(dn.riser), dn.treads, V(dn.going || 0, 'mm', 1).join(' '), m(dn.run || 0), dn.fit ? '' : t('dome.rp.dn.nofit', { by: m(dn.by) })));
      else if (dn.kind === 'curved') out.push(line(t('dome.dn.kind.curved') + ' ' + p.n + '.' + dn.n, dn.flights, k(dn.slope), m(dn.run || 0), t('dome.dn.radius'), m(dn.radius || 0), n(dn.sweepDeg || 0, 0), k(dn.slopeInner || dn.slope), k(dn.slopeOuter || dn.slope), dn.fit ? '' : t('dome.rp.dn.nofit', { by: m(dn.by) })));
      else out.push(line(t('dome.dn.kind.ramp') + ' ' + p.n + '.' + dn.n, dn.flights, k(dn.slope), m(dn.run), dn.turned ? t('dome.rp.dn.turned', { side: dn.turned }) : '', dn.fit ? '' : t('dome.rp.dn.nofit', { by: m(dn.by) })));
    }
  }
  for (const q of r.pramps) {
    if (!q.used) { out.push(line(t('dome.rp.pr.none', { n: q.n }))); continue; }
    out.push(line(t('dome.pr.title') + ' ' + q.n, t('dome.rp.pr.length'), m(q.len3), t('dome.rp.pr.plan', { plan: m(q.plan) })));
    out.push(line(t('dome.rp.pr.fit'), q.fit === 'gap' ? t('dome.rp.pr.fit.gap.v', { gap: m(q.gap) }) : q.fit === 'wide' ? t('dome.rp.pr.fit.wide.v', { width: m(q.deck.max), walk: m(q.width) }) : t('dome.rp.pr.fit.widening.v', { bottom: m(q.deck.bottom), top: m(q.deck.top), max: m(q.deck.max), walk: m(q.width) })));
    out.push(line(t('dome.rp.pr.sweep'), t('dome.rp.pr.sweep.v', { deg: n(q.sweepDeg, 0), turns: n(q.turns, 2) })));
    out.push(line(t('dome.rp.pr.slope'), t('dome.rp.pr.slope.v', { centre: k(q.slope.centre), inner: k(q.slope.inner), outer: k(q.slope.outer) })));
    out.push(line(t('dome.rp.pr.area'), m2(q.area), m3(q.volume)));
    if (q.fit !== 'gap' && q.innerSteepest > 0) out.push(line(t('dome.rp.pr.steepest'), k(q.innerSteepest)));
    if (q.strips) out.push(line(t('dome.rp.pr.strips'), t('dome.rp.pr.strips.v', { low: m(q.strips.lowMax), lowArea: m2(q.strips.lowArea), walk: m(q.strips.walkWidth), walkArea: m2(q.strips.walkArea) })));
    if (q.railStats && (q.railStats.guardLength > 0 || q.railStats.handLength > 0)) out.push(line(t('dome.rp.pr.rails'), t('dome.rp.pr.rails.v', { guard: m(q.railStats.guardLength), hand: m(q.railStats.handLength), posts: n(q.railStats.posts, 0) })));
    out.push(line(t('dome.rp.pr.head'), t('dome.rp.pr.head.v', { centre: m(q.head.centre.min), where: m(q.head.centre.z), outer: m(q.head.outer.min), inner: m(q.head.inner.min) })));
    out.push(line(t('dome.rp.pr.below'), t('dome.rp.pr.below.v', { length: m(q.head.below), limit: m(q.head.limit), usable: m(Math.max(0, q.head.usable.min)) })));
    if (q.between) out.push(line(t('dome.rp.pr.between'), m(Math.max(0, q.between.clear))));
    out.push(line(t('dome.rp.pr.walk'), t(q.walk ? 'dome.rp.pr.walk.yes' : 'dome.rp.pr.walk.no', { least: m(q.head.centre.min), limit: m(q.head.limit) })));
    if (!q.walk && q.gapFor !== null && q.gapFor !== undefined) out.push(line(t('dome.rp.pr.gap', { gap: m(q.gapFor), limit: m(q.head.limit) })));
    if (q.hole) out.push(line(t('dome.rp.pr.hole'), t('dome.rp.pr.hole.v', { n: q.hole.floor, area: m2(q.holeCut || q.hole.area) })));
  }
  return out;
}
