/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hosts/bim.js — the BimCraft adapter of the Scan to BIM add-on (0.9 SU.1132; copied to bimcraft/dev/addons/scanbim/host.js by tools/scanbim/sync.mjs).
 * The cloud is the Point clouds add-on's (window.ccPointCloud: .cloud the engine cloud, .placement() = { T, how }, see lib/pointcloud-hosts/NOTES.md), read only.
 * Plan millimetres = F · (file metre) * 1000, F = placement().F: the model's own coordinates, with the scan turned the way "Which way is up" says (0.14).
 * An older Point clouds add-on without F: (file metre + T - cloud.origin) * 1000.
 *
 *   detect(api, { t }) → host | null
 *   host.cloudInfo() → { name, count, how, off: [x, y, z] metres } | null          the open cloud, or null (Point clouds off or no cloud built)
 *   host.histogram(onProgress) → ZHistogram data { bin, entries }                  every point's height in mm, thinned to at most MAX_HIST points
 *   host.points(floor, ceiling) → { n, x, y, z (Float64Array mm) }                  the points between this floor and its ceiling, thinned to at most MAX_POINTS
 *   host.levels() → [{ guid, name, elevation, height }]                             the model's levels
 *   host.preview(level guid, proposals) / host.clearPreview()                       the proposals as dashed-free drafting lines in that level's plan view (tag 'scanbim')
 *   host.accept(spec | spec[]) → { walls, openings, floors, ceilings, curves, stairs, pipes, ducts, columns, beams, slopes, level }   ONE undo step
 *   host.pipe(system, od) · host.sections(width, depth) · host.systems('pipe' | 'duct')     what the panel offers
 */
import { addWall, readWalls, regenWalls } from '../../model-walls.js';
import { addOpening } from '../../model-openings.js';
import { addLevel } from '../../model-levels.js';
import { writeDrawnFloor } from '../../model-floors.js';
import { addCeiling } from '../../model-slabs.js';
import { remakeColumn, COLUMN_DEFAULTS } from '../../model-columns.js';
import { writeBeamIn } from '../../model-beams.js';
import { placeRunIn, PIPE_SYSTEMS, DUCT_SYSTEMS } from '../../mep-model.js';
import { DEFAULT_CLASS, sizesFor, pipeSize } from '../../mep/pipes.js';
import { writeStairNew } from '../../res-stair.js';
import { writeRampIn, RAMP_DEFAULTS } from '../../model-ramps.js';
import { placeRoofPlaneIn } from '../../res-roofplane.js';
import { sectionFamilies, sectionNames, memberSpec } from '../../struct-types.js';
import { bulgeOf, arcPoints2 } from './lib/features.js';
import { settleFor } from '../../model-ops.js';
import { syncResidential } from '../../res-follow.js';
import { inv4, apply4 as at4 } from '../../ifc-util.js';
const apply4 = (m, p) => at4(m, p[0], p[1], p[2]);

const TAG = 'scanbim';
/** The box of a box's eight corners taken through a 4 × 4 (column-major). */
function boxThrough(M, b) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const p = apply4(M, [(i & 1 ? b.max : b.min)[0], (i & 2 ? b.max : b.min)[1], (i & 4 ? b.max : b.min)[2]]);
    for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  }
  return { min, max };
}
export const MAX_HIST = 20_000_000, MAX_POINTS = 1_500_000;

/** The pipe of a system nearest an outside diameter (mm): { mat, cls, size, od }. */
export function nearestPipe(system, od) {
  const mat = (PIPE_SYSTEMS[system] || PIPE_SYSTEMS.cw).mat, cls = DEFAULT_CLASS[mat];
  let best = null;
  for (const size of sizesFor(mat, cls)) { const p = pipeSize(mat, cls, size); if (p && (!best || Math.abs(p.od * 25.4 - od) < Math.abs(best.od - od))) best = { mat, cls, size, od: p.od * 25.4 }; }
  return best;
}
let catalogue = null;
/** The steel sections nearest a measured width and depth (mm), nearest first. */
export function nearestSections(width, depth, n = 6) {
  if (!catalogue) {
    catalogue = [];
    for (const f of sectionFamilies()) for (const name of sectionNames(f.id)) { try { const m = memberSpec({ shape: 'steel', section: name }); catalogue.push({ name: m.section, width: m.width, depth: m.depth }); } catch { /* not a section a member takes */ } }
  }
  const off = (c) => Math.abs(c.width - width) + Math.abs(c.depth - depth);
  return catalogue.slice().sort((a, b) => off(a) - off(b)).slice(0, n);
}

/** The elements beyond walls, floors and ceilings. dz = the scanned floor over the level, mm. */
function drawMore(w, spec, out, guid, sid, dz) {
  const one = (x, fn) => { try { fn(); } catch (e) { throw new Error(x.id + ': ' + ((e && e.message) || e)); } };   // names the proposal to untick
  for (const q of spec.stairs || []) one(q, () => {
    writeStairNew(w, { level: guid, kind: 'straight', start: q.start.map(Math.round), angle: q.angle, width: Math.round(q.width), riserMax: q.rise / q.risers + 0.01, tread: q.going, top: 'rise', rise: q.rise, well: false, railings: 'none' });
    out.stairs++;
  });
  for (const r of spec.runs || []) one(r, () => {
    const z = (p) => Math.round(p[2] + dz), at = r.a.slice(0, 2).map(Math.round);
    if (r.kind === 'pipe' || r.kind === 'duct') {
      const points = [r.a, r.b].map((p) => [Math.round(p[0]), Math.round(p[1]), z(p)]);
      if (r.kind === 'pipe') { const p = nearestPipe(r.system, r.w); placeRunIn(w, { storey: guid, kind: 'pipe', system: r.system, mat: p.mat, cls: p.cls, size: p.size, points }); out.pipes++; }
      else { placeRunIn(w, { storey: guid, kind: 'duct', system: r.system, shape: r.shape === 'round' ? 'round' : 'rect', w: Math.round(r.w), h: Math.round(r.shape === 'round' ? r.w : r.h), points }); out.ducts++; }
    } else if (r.kind === 'column' || r.kind === 'steelcolumn') {
      const shape = r.kind === 'steelcolumn' ? 'steel' : r.shape === 'round' ? 'round' : 'rect';
      remakeColumn(w, { ...COLUMN_DEFAULTS, id: null, storey: sid, at, shape, width: Math.round(r.w), depth: Math.round(r.h), angle: r.angle, baseOffset: z(r.a), height: z(r.b), topLevel: '', section: shape === 'steel' ? r.section : '', material: shape === 'steel' ? 'steel' : 'concrete' });
      out.columns++;
    } else {
      const shape = r.kind === 'beam' && r.shape === 'i' ? 'steel' : 'rect';
      const depth = shape === 'steel' ? memberSpec({ shape, section: r.section }).depth : r.h;
      writeBeamIn(w, { storey: sid, a: at, b: r.b.slice(0, 2).map(Math.round), shape, width: Math.round(r.w), depth: Math.round(r.h), section: shape === 'steel' ? r.section : '', material: shape === 'steel' ? 'steel' : 'concrete', topLevel: '', topOffset: 0, height: Math.round(r.a[2] + dz + depth / 2) });
      out.beams++;
    }
  });
  for (const r of spec.slopes || []) one(r, () => {
    const p = r.points.map((q) => [Math.round(q[0]), Math.round(q[1])]);
    if (r.kind === 'ramp') {
      const up = [p[3][0] - p[0][0], p[3][1] - p[0][1]];
      writeRampIn(w, { ...RAMP_DEFAULTS, storey: guid, start: [Math.round((p[0][0] + p[1][0]) / 2), Math.round((p[0][1] + p[1][1]) / 2)], angle: (Math.atan2(up[1], up[0]) * 180) / Math.PI, width: r.width, rise: r.rise, mode: 'length', length: r.run });
    } else placeRoofPlaneIn(w, { level: guid, points: p, pitch: r.pitch, base: Math.round(r.base + dz), thickness: 100 });
    out.slopes++;
  });
}

/** One storey's accepted proposals into the model (inside the caller's single write). */
function draw(w, spec, out) {
  let guid = spec.level.guid;
  if (!guid) { const r = addLevel(w, { name: spec.level.name, elevation: Math.round(spec.level.elevation), height: Math.round(spec.level.height || 2700) }); guid = r.guid; }
  out.level = guid;
  const sid = w.byGuid(guid);
  if (!sid) throw Object.assign(new Error('model.err.nolevel'), { key: 'model.err.nolevel' });
  const made = new Map();
  for (const p of spec.walls) {
    const r = addWall(w, { storey: sid, a: p.a.map(Math.round), b: p.b.map(Math.round), typeKey: 'int-2x4@' + Math.max(50, Math.round(p.thickness)), height: Math.round(p.height), extSide: 'right' });
    made.set(p.id, r.guid); out.walls++;
  }
  // curved walls before the walls are settled: settling builds their shapes and joins them to the straight ones
  for (const k of spec.curves || []) {
    try { for (const p of bulgeOf(k)) addWall(w, { storey: sid, a: p.a.map(Math.round), b: p.b.map(Math.round), bulge: p.bulge, typeKey: 'int-2x4@' + Math.max(50, Math.round(k.thickness)), height: Math.round(k.height), extSide: 'right' }); }
    catch (e) { throw new Error(k.id + ': ' + ((e && e.message) || e)); }
    out.curves++;
  }
  settleFor(w, [sid]);
  const used = new Set();
  for (const o of spec.openings) {
    const host = made.get(o.wall);
    if (!host) continue;
    addOpening(w, { wall: host, typeKey: o.kind === 'door' ? 'door-single' : 'win-fixed', offset: Math.round(o.offset), width: Math.round(o.width), height: Math.round(o.height), sill: o.kind === 'door' ? undefined : Math.round(o.sill) });
    used.add(host); out.openings++;
  }
  if (used.size) {
    const all = readWalls(w), sts = new Set();
    for (const g of used) { const x = all.find((y) => y.guid === g); if (x) { regenWalls(w, x.storey, [g]); sts.add(x.storey); } }
    for (const st of sts) syncResidential(w, st);
  }
  for (const f of spec.floors) { writeDrawnFloor(w, { storey: guid, points: f.poly.map((q) => [Math.round(q[0]), Math.round(q[1])]), kind: 'concrete', use: 'floor', offset: 0 }); out.floors++; }
  // the ceiling's height is from its level, which may sit a little off the scanned floor
  for (const c of spec.ceilings || []) { addCeiling(w, { storey: sid, mode: 'outline', points: c.poly.map((q) => [Math.round(q[0]), Math.round(q[1])]), height: Math.round(c.height + spec.floorZ - spec.level.elevation) }); out.ceilings++; }
  drawMore(w, spec, out, guid, sid, spec.floorZ - spec.level.elevation);
}

export function detect(api, { t }) {
  if (!api || !api.model || typeof api.model.write !== 'function' || typeof api.model.levels !== 'function') return null;
  const pc = () => (typeof window !== 'undefined' ? window.ccPointCloud : null);
  const offset = (x) => { const p = x.placement(), o = x.cloud.origin; return [p.T[0] - o[0], p.T[1] - o[1], p.T[2] - o[2]]; };
  const frame = (x) => { const p = x.placement(); if (p.F) return p.F; const d = offset(x); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d[0], d[1], d[2], 1]; };
  const host = {
    id: 'bim',
    pipe: nearestPipe,
    sections: nearestSections,
    systems: (kind) => Object.keys(kind === 'duct' ? DUCT_SYSTEMS : PIPE_SYSTEMS).filter((k) => kind !== 'duct' || !DUCT_SYSTEMS[k].carrier),
    cloudInfo() {
      const x = pc();
      if (!x || !x.cloud) return null;
      const c = x.cloud, p = x.placement();
      return { name: c.name || c.id || '', count: c.count || 0, how: p.how, off: offset(x) };
    },
    async histogram(onProgress) {
      const x = pc();
      if (!x || !x.cloud) throw Object.assign(new Error('err.nocloud'), { key: 'err.nocloud' });
      const c = x.cloud, F = frame(x), o = c.origin, s = c.scale, stride = Math.max(1, Math.ceil((c.count || 1) / MAX_HIST));
      const bin = 20, counts = new Map(), sums = new Map();
      let seen = 0;
      await c.forEachNode(async (i, r) => {
        for (let k = 0; k < r.n; k += stride) {
          if (r.del && r.del[k]) continue;
          const z = (F[2] * (o[0] + r.x[k] * s[0]) + F[6] * (o[1] + r.y[k] * s[1]) + F[10] * (o[2] + r.z[k] * s[2]) + F[14]) * 1000, key = Math.floor(z / bin);
          counts.set(key, (counts.get(key) || 0) + 1); sums.set(key, (sums.get(key) || 0) + z); seen++;
        }
      }, { applyEdits: true, progress: onProgress ? (f) => onProgress(f) : undefined });
      return { bin, counts: [...counts], sums: [...sums], seen, stride };
    },
    async points(floor, ceiling) {
      const x = pc();
      if (!x || !x.cloud) throw Object.assign(new Error('err.nocloud'), { key: 'err.nocloud' });
      const c = x.cloud, F = frame(x), b = c.bounds;
      const top = ceiling != null ? ceiling + 60 : floor + 4500;
      // the slab in the model's heights, taken back to the file's axes (a turned scan's height may be the file's X or Y)
      const turned = boxThrough(F, b);
      const slab = boxThrough(inv4(F), { min: [turned.min[0], turned.min[1], (floor - 60) / 1000], max: [turned.max[0], turned.max[1], top / 1000] });
      const lo = slab.min.map((v, k) => Math.max(v, b.min[k]) - 1e-6), hi = slab.max.map((v, k) => Math.min(v, b.max[k]) + 1e-6);
      const r = await c.readRegion([lo[0], lo[1], hi[0], hi[1]], { zmin: lo[2], zmax: hi[2] });
      const zOf = (i) => (F[2] * r.x[i] + F[6] * r.y[i] + F[10] * r.z[i] + F[14]) * 1000;
      const keep = [];
      for (let i = 0; i < r.n; i++) { const z = zOf(i); if (z >= floor - 60.001 && z <= top + 0.001) keep.push(i); }
      const total = keep.length, step = total > MAX_POINTS ? total / MAX_POINTS : 1, n = Math.min(total, MAX_POINTS), X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        const i = keep[Math.floor(k * step)];
        X[k] = (F[0] * r.x[i] + F[4] * r.y[i] + F[8] * r.z[i] + F[12]) * 1000; Y[k] = (F[1] * r.x[i] + F[5] * r.y[i] + F[9] * r.z[i] + F[13]) * 1000; Z[k] = zOf(i);
      }
      return { n, x: X, y: Y, z: Z, total };
    },
    async levels() { return api.model.levels(); },
    async preview(level, S) {
      if (typeof api.drafting?.put !== 'function') return 0;
      const items = [];
      const quad = (a, b, w, from = 0, to = null) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = -ey * w / 2, ny = ex * w / 2, s = from, e = to == null ? L : to;
        const p = (d, side) => [Math.round(a[0] + ex * d + (side ? nx : -nx)), Math.round(a[1] + ey * d + (side ? ny : -ny))];
        return [p(s, 0), p(e, 0), p(e, 1), p(s, 1)];
      };
      for (const w of S.walls) if (w.on !== false) items.push({ level, kind: 'lines', pts: quad(w.a, w.b, w.thickness), closed: true });
      for (const o of S.openings) {
        const w = S.walls.find((q) => q.id === o.wall);
        if (o.on === false || !w || w.on === false) continue;
        items.push({ level, kind: 'lines', pts: quad(w.a, w.b, w.thickness + 120, o.offset, o.offset + o.width), closed: true });
      }
      const line = (pts, closed) => items.push({ level, kind: 'lines', pts: pts.map((q) => [Math.round(q[0]), Math.round(q[1])]), closed });
      for (const k of S.curves || []) if (k.on !== false) line(arcPoints2(k), false);
      for (const q of S.stairs || []) if (q.on !== false) { const a = (q.angle * Math.PI) / 180, L = (q.risers - 1) * q.going; line(quad(q.start, [q.start[0] + Math.cos(a) * L, q.start[1] + Math.sin(a) * L], q.width), true); }
      for (const r of S.runs || []) if (r.on !== false) { if (r.vertical) line(quad([r.a[0] - r.w / 2, r.a[1]], [r.a[0] + r.w / 2, r.a[1]], r.h), true); else line(quad(r.a, r.b, r.w), true); }
      for (const r of S.slopes || []) if (r.on !== false) line(r.points, true);
      const put = await api.drafting.put(TAG, items, { label: t('preview.label') });
      return put.n;
    },
    async clearPreview() { try { if (typeof api.drafting?.put === 'function') await api.drafting.put(TAG, [], { label: t('preview.clear') }); } catch { /* none to clear */ } },
    /** spec = one storey's proposals, or a list of them (every floor at once): ONE undo step either way. */
    async accept(spec) {
      const specs = Array.isArray(spec) ? spec : [spec];
      const out = { walls: 0, openings: 0, floors: 0, ceilings: 0, curves: 0, stairs: 0, pipes: 0, ducts: 0, columns: 0, beams: 0, slopes: 0, level: null };
      await api.model.write(t('accept.label'), (w) => { for (const one of specs) draw(w, one, out); });
      return out;
    },
  };
  return host;
}
