/* SPDX-License-Identifier: Apache-2.0 */
/**
 * freedraw.js — the plan and two sections of the free shapes (0.12 DOME.7, lane free-shapes) as the plain 2D entities drawings.js describes. Host-free; mm.
 * Plan: the form's outline at the floor, the concrete's two faces, the ring beams, the floors' edges (and stair holes), the headroom line, the openings.
 * Sections: through the principal axes (an oval: its long and its short axis; a long plan: along the ridge and across the vault; joined domes: along the line
 * of the centres of the first two and across the first dome), each drawn as the form, the foam's inner face and the concrete's inner face (the stem wall
 * where there is one), the ring beams, the floor slab and the floors.
 */
import { offsetSurface, polyArea, TAU } from './surface.js';
import { msg } from './words.js';
import { uAtAngle, openingRegion } from './freebuild.js';
import { frameRegion, frameJambs } from './openings.js';

const m = (mm) => (mm / 1000).toFixed(2);
const len = (d, mm) => (d.units === 'imperial' ? (mm / 304.8).toFixed(2) + ' ft' : m(mm) + ' m');
const sq = (d, mm2) => (d.units === 'imperial' ? (mm2 / (304.8 * 304.8)).toFixed(0) + ' ft²' : (mm2 / 1e6).toFixed(1) + ' m²');

const polyEnt = (layer, pts, closed = true) => ({ type: 'poly', layer, pts: pts.map((p) => [p[0], p[1]]), closed });

/** The plan of a free shape. */
export function freePlanEnts(result, words = {}) {
  const d = result.design, { layout, metrics: M } = result.built, out = [];
  const W = { floor: 'floor', headroom: 'headroom', door: 'Door', window: 'Window', upper: 'Floor', ...words };
  const text = (at, s, h = 150, ha = 'center') => out.push({ type: 'text', layer: 'DOME-TEXT', at, h, s: String(s), ha });
  for (const lp of layout.loops.base) out.push(polyEnt('DOME-SKIN', lp));
  if (d.foam > 0) for (const lp of layout.loops.foamOut) out.push(polyEnt('DOME-SHELL', lp));
  for (const lp of layout.loops.floorIn) out.push(polyEnt('DOME-SHELL', lp));
  const foot = result.built.elements.find((e) => e.key === 'footing');
  if (foot) for (const pc of foot.pieces) { out.push(polyEnt('DOME-BASE', pc.outline)); for (const h of pc.holes || []) out.push(polyEnt('DOME-BASE', h)); }
  for (const lp of layout.loops.headroom || []) if (M.headroomArea > 0 && M.headroomArea < M.floorArea - 1) out.push(polyEnt('DOME-CLEAR', lp));
  const ups = (M.floors || []).filter((f) => f.used);
  for (const e of result.built.elements) if (e.group === 'floors') for (const pc of e.pieces) if (pc.ext) { out.push(polyEnt('DOME-FLOOR', pc.outline)); for (const h of pc.holes || []) out.push(polyEnt('DOME-FLOOR', h)); }
  const main = layout.units[0], a = main.a;
  ups.forEach((f, i) => text([main.cx, main.cy + a * 0.18 - i * 330], W.upper + ' ' + f.n + ' ' + len(d, f.level) + ': ' + sq(d, f.area), 110));
  // openings: the two cut lines across the wall, and a label outside
  for (const o of layout.kept) {
    if (o.sides !== 'parallel') for (const ang of [o.a0, o.a1]) { const c = Math.cos(ang), s = Math.sin(ang); out.push({ type: 'line', layer: 'DOME-OPENING', a: [(o.rRef - d.foam - d.shell - d.thicken) * c, (o.rRef - d.foam - d.shell - d.thicken) * s], b: [o.rRef * c, o.rRef * s] }); }
    const c = (o.a0 + o.a1) / 2, rt = o.rRef + 350;
    text([rt * Math.cos(c), rt * Math.sin(c)], (o.kind === 'door' ? W.door : W.window) + ' ' + o.n + ' ' + len(d, o.width) + ' x ' + len(d, o.height), 110);
  }
  out.push(...framePlanEnts(result));   // 0.12 DOME.13: an opening's frame where it reaches the floor
  const k = Math.min(400, a / 8);
  out.push({ type: 'line', layer: 'DOME-TEXT', a: [-k, 0], b: [k, 0] }, { type: 'line', layer: 'DOME-TEXT', a: [0, -k], b: [0, k] });
  const b = bbox(layout.loops.base);
  const size = d.plan === 'oval' ? len(d, d.diameter) + ' x ' + len(d, Math.min(d.width, d.diameter)) : d.plan === 'long' ? len(d, d.diameter) + ' x ' + len(d, d.diameter + d.straight) : layout.units.length > 1 ? layout.units.length + ' x Ø' : 'Ø ' + len(d, d.diameter);
  text([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2 + 380], d.name, 250);
  text([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], size, 180);
  text([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2 - 330], W.floor + ' ' + sq(d, M.floorArea), 140);
  if (M.headroomArea > 0 && M.headroomArea < M.floorArea - 1) text([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2 - 560], W.headroom + ' ' + len(d, d.headroom) + ': ' + sq(d, M.headroomArea), 110);
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [b[0], 0], p2: [b[2], 0], loc: [(b[0] + b[2]) / 2, b[1] - 700], rot: 0 });
  if (d.plan === 'oval' || d.plan === 'long') out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [0, b[1]], p2: [0, b[3]], loc: [b[2] + 700, (b[1] + b[3]) / 2], rot: 90 });
  return out;
}
/**
 * The frames of the openings in the plan of a free shape (0.12 DOME.13; the revolved plan draws the same thing in drawings.js planEnts): where an opening's frame band
 * reaches the floor (a door; a window whose sill is within a frame's width of it) the thicker concrete at each side, a closed polygon on layer DOME-OPENING between the
 * inside face at the floor and the same face pushed in by the frame's extra thickness. The band is the builder's own (openings.js `frameRegion`, with `frameJambs` and
 * the arched head's width) read along the base row of the unit's stem wall (or of the dome when there is no stem), so an oval, a long plan and a dome joined to others
 * get the band the mesh has: the run of the base curve inside the band and outside the opening, its ends found by bisection. Parts inside another dome's form are left out.
 */
export function framePlanEnts(result, N = 2880) {
  const d = result.design, { layout } = result.built, out = [];
  if (!(d.frameWidth > 0 && d.frameExtra > 0) || !layout.infos || !layout.kept || !layout.kept.length) return out;
  const info = layout.infos[0], unit = info.unit, part = unit.hs > 0 ? 'stem' : 'dome', OS = info.OS && info.OS[part];
  if (!OS || !OS.concInT) return out;
  const surf = unit.surface(part), fw = d.frameWidth, jam = frameJambs(layout.kept, fw), others = layout.infos.slice(1).map((i) => i.unit);
  const EPSK = 1e-5, tmp = [0, 0, 0], tmp2 = [0, 0, 0];
  layout.kept.forEach((o, i) => {
    if ((o.sill > 0 ? Math.max(0, o.sill - fw) : 0) > 0) return;   // the band stops above the floor: nothing in the plan
    const fwA = Math.min(fw, o.rRef * Math.min(jam[i].jl, jam[i].jr)), band = frameRegion(unit, o, surf, fw, jam[i].jl, jam[i].jr, fwA), open = openingRegion(unit, o, surf);
    const inside = (u) => {
      if (!(band(u, 0) - EPSK <= 0 && open(u, 0) - EPSK > 0)) return false;
      OS.concIn.X(u, 0, tmp);
      return others.every((x) => x.F(tmp[0], tmp[1], 0) >= -1e-6);
    };
    const flags = []; for (let k = 0; k < N; k++) flags.push(inside(k / N));
    const start = flags.findIndex((f) => !f);
    if (start < 0) return;
    const root = (ua, ub) => { const fa = inside(ua); let lo = ua, hi = ub; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (inside(m) === fa) lo = m; else hi = m; } return (lo + hi) / 2; };
    for (let c = 0; c < N; c++) {
      const k = (start + c) % N, prev = (k + N - 1) % N;
      if (!flags[k] || flags[prev]) continue;
      let e = c; while (e + 1 < N && flags[(start + e + 1) % N]) e++;
      const ua = (start + c - 1) / N, ub = (start + e + 1) / N;
      const us = [root(ua, (start + c) / N)]; for (let j = c; j <= e; j++) us.push((start + j) / N); us.push(root((start + e) / N, ub));
      const inner = us.map((u) => { OS.concIn.X(u, 0, tmp); return [tmp[0], tmp[1]]; }), thick = us.map((u) => { OS.concInT.X(u, 0, tmp2); return [tmp2[0], tmp2[1]]; });
      out.push({ type: 'poly', layer: 'DOME-OPENING', pts: [...inner, ...thick.reverse()], closed: true });
    }
  });
  return out;
}
function bbox(loops) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const lp of loops) for (const p of lp) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }
  return b;
}

/** The directions of the two sections (radians) for a design. */
export function sectionAxes(result) {
  const { layout } = result.built;
  if (layout.units.length > 1) { const u = layout.units[1]; return [Math.atan2(u.cy - layout.units[0].cy, u.cx - layout.units[0].cx), Math.atan2(u.cy - layout.units[0].cy, u.cx - layout.units[0].cx) + Math.PI / 2]; }
  return [0, Math.PI / 2];
}

/** The curves of one unit in the vertical plane through its centre in direction theta: [{ key, pts: [[t, z], …] }] t along the axis. */
function unitCurves(d, info, theta, e) {
  const unit = info.unit, dome = unit.surface('dome'), stem = unit.hs > 0 ? unit.surface('stem') : null;
  const out = [], dp = info.depths;
  const keys = [['form', dp.form, 'DOME-SKIN'], ['foamIn', dp.foamIn, 'DOME-SHELL'], ['concIn', dp.concIn, 'DOME-SHELL']];
  const sides = [theta, theta + Math.PI].map((ang) => uAtAngle(unit, dome, ang));
  if (sides.some((u) => u === null)) return out;
  const along = (p) => p[0] * e[0] + p[1] * e[1];
  for (const [key, depth, layer] of keys) {
    const od = offsetSurface(dome, depth), os = stem ? offsetSurface(stem, depth) : null;
    const side = (u) => {
      const pts = [];
      if (os) { const p = os.X(u, 0); pts.push([along(p), 0, p]); }
      const n = 64; for (let j = 0; j <= n; j++) { const p = od.X(u, j / n); pts.push([along(p), p[2], p]); }
      return pts;
    };
    const right = side(sides[0]), left = side(sides[1]);
    out.push({ key, layer, pts: [...right, ...left.reverse()] });
  }
  return out;
}

/** The section in direction theta, set down by `drop` and across by `shift`. */
function oneSection(result, theta, drop, shift, label, words) {
  const d = result.design, { layout } = result.built, out = [];
  const e = [Math.cos(theta), Math.sin(theta)], infos = layout.infos;
  const y = (z) => z - drop, x = (t) => t + shift;
  // curves of every unit, cut where another dome's form takes over
  for (const info of infos) {
    const others = infos.filter((i) => i !== info).map((i) => i.unit);
    for (const c of unitCurves(d, info, theta, e)) {
      let run = [];
      const flush = () => { if (run.length > 1) out.push({ type: 'poly', layer: c.layer, pts: run.map(([t, z]) => [x(t), y(z)]), closed: false }); run = []; };
      for (const [t, z, p] of c.pts) {
        const outside = others.every((o) => o.F(p[0], p[1], p[2]) >= -1e-6);
        if (outside) run.push([t, z]); else flush();
      }
      flush();
    }
  }
  // ring beams and slab: the ring pieces cut by the plane (the ext pieces' extents along the axis through the origin)
  const foot = result.built.elements.find((el) => el.key === 'footing');
  const chords = (poly) => {   // t of the crossings of the line through the origin in direction theta with a polygon
    const ts = [], n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n], dp = p[0] * -e[1] + p[1] * e[0], dq = q[0] * -e[1] + q[1] * e[0];
      if ((dp <= 0) !== (dq <= 0)) { const f = dp / (dp - dq), px = p[0] + f * (q[0] - p[0]), py = p[1] + f * (q[1] - p[1]); ts.push(px * e[0] + py * e[1]); }
    }
    return ts.sort((a, b) => a - b);
  };
  if (foot) for (const pc of foot.pieces) {
    const ts = chords(pc.outline), hs = (pc.holes || []).flatMap((h) => chords(h));
    const cuts = [...ts, ...hs].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) out.push({ type: 'poly', layer: 'DOME-BASE', pts: [[x(cuts[i]), y(-d.footingDepth)], [x(cuts[i + 1]), y(-d.footingDepth)], [x(cuts[i + 1]), y(0)], [x(cuts[i]), y(0)]], closed: true });
  }
  for (const el of result.built.elements) if (el.group === 'floors') for (const pc of el.pieces) if (pc.ext) {
    const cuts = [...chords(pc.outline), ...(pc.holes || []).flatMap((h) => chords(h))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) out.push({ type: 'poly', layer: 'DOME-FLOOR', pts: [[x(cuts[i]), y(pc.z0)], [x(cuts[i + 1]), y(pc.z0)], [x(cuts[i + 1]), y(pc.z1)], [x(cuts[i]), y(pc.z1)]], closed: true });
  }
  const b = bbox(layout.loops.base), ts = chords(layout.loops.base[0] || []);
  const t0 = ts.length ? ts[0] : -layout.units[0].a, t1 = ts.length ? ts[ts.length - 1] : layout.units[0].a;
  const top = Math.max(...layout.units.map((u) => u.hs + u.H));
  out.push({ type: 'line', layer: 'DOME-BASE', a: [x(t0 - 1500), y(0)], b: [x(t1 + 1500), y(0)] });
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [x(t0), y(0)], p2: [x(t1), y(0)], loc: [x((t0 + t1) / 2), y(-d.footingDepth - 700)], rot: 0 });
  out.push({ type: 'dim', layer: 'DOME-DIMS', p1: [x(t1), y(0)], p2: [x(t1), y(top)], loc: [x(t1 + 900), y(top / 2)], rot: 90 });
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [x((t0 + t1) / 2), y(top + 500)], h: 200, s: label, ha: 'center' });
  out.push({ type: 'text', layer: 'DOME-TEXT', at: [x((t0 + t1) / 2), y(Math.max(600, result.built.metrics.clearHeight / 2))], h: 140, s: len(d, result.built.metrics.clearHeight), ha: 'center', short: (words && words.clear) || msg('dome.lib.clear'), tip: msg('dome.lib.clear.tip', { len: len(d, result.built.metrics.clearHeight) }) });
  return { ents: out, width: t1 - t0, t0, t1 };
}

/** The two sections side by side, set down by `drop` (as drawings.js sectionEnts: the section's level z is drawn at y = z - drop). */
export function freeSectionEnts(result, drop = 0, words = {}) {
  const W = { section: 'Section', along: 'Along', across: 'Across', ...words }, axes = sectionAxes(result);
  const first = oneSection(result, axes[0], drop, 0, W.section + ' ' + W.along, W);
  const probe = oneSection(result, axes[1], drop, 0, W.section + ' ' + W.across, W);
  const second = oneSection(result, axes[1], drop, first.t1 + 2600 - probe.t0, W.section + ' ' + W.across, W);
  return [...first.ents, ...second.ents];
}

/** Plan and the two sections on one sheet: the sections under the plan. */
export function freeSheetEnts(result, words = {}) {
  const { layout } = result.built, b = bbox(layout.loops.base), top = Math.max(...layout.units.map((u) => u.hs + u.H));
  return [...freePlanEnts(result, words), ...freeSectionEnts(result, top - b[1] + 2400 + 800, words)];
}
