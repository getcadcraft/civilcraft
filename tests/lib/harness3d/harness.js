/* SPDX-License-Identifier: Apache-2.0 */
/**
 * harness.js — a harness routed in 3-D through an assembly, with the lengths going back to the wire list (0.12 EC.3.2). DOM-free, mm.
 *
 * Input (all plain data; the host reads the open part or a file into it):
 *   obstacles: [box]                     the assembly as boxes (geom.js turns a mesh into boxes)
 *   connectors: [{ id, p: [x, y, z] }]   where a connector's face is (the wire leaves it by the shortest way out of the model)
 *   wires: [{ id, from: connector id, to: connector id, od (mm; or gauge → od through `odOf`), mm2?, color? }]
 *   bundles: [{ from, to, via?, kind?: 'hose' | 'ribbon' | 'strip', od?, width?, thickness?, radius? }]   points, clips and the route's kind (kinds.js); no kind = a wire bundle
 *   options: { clearance (mm kept to the model, 2), cell (mm, grid size; 0 = chosen by size), allow (mm of strip + termination at each end, 15), loop (service loop, mm),
 *              slack (% added to the routed length for lay and dress, 3), bendFactor (minimum bend radius = factor × bundle diameter, 4), packing (0.7) }
 * Wires between the same two connectors are one bundle: one route for all of them, its diameter from the wires' own (the same planning rule the Harness add-on uses,
 * sqrt(sum of d² / packing)). The wire's length = routed length × (1 + slack) + 2 × allowance + loop. Every one of those numbers is a planning rule of the person's.
 *
 *   routeHarness({ obstacles, connectors, wires, options }) → { wires: [{ id, mm, base, group, od }], groups: [{ key, from, to, od, points, length, bends }], problems: [{ code, … }] }
 *   bundleOd(ods, packing) · applyLengths(rows, result) → rows with mm and how: '3d' · lengthsFile(result, name) · readLengths(text) · wireListRows(rows) · tubeMesh(points, radius, sides)
 *   groupMesh(group) · routesByKind(result) · clipMesh(at, normal, along, size) (a clip drawn as a saddle)
 *   A turn tighter than the bend radius is widened where there is room (problem code 'widened', group.widened = mm the way grew), else reported.
 *   OD_BY_MM2 (a starter table of insulated diameters for planning; the person's own wire's value wins)
 */
import { route, routeVia, bends, widen, CLIP_SIZES } from './route.js';
import { pathLength, inflate } from './geom.js';
import { cleanKind, isFlat, turns, bandFrames, edgewise, bandHits, bandMesh, insideInflated } from './kinds.js';

export const FORMAT = 'cadcraft-harness-lengths';
export const VERSION = 1;
export const bundleOd = (ods, packing = 0.7) => { const a = ods.reduce((s, d) => s + d * d, 0); return a ? Math.sqrt(a / packing) : 0; };
// planning figures for single-core wire with ordinary insulation, mm: typical, not a standard's table and not any maker's
export const OD_BY_MM2 = { 0.25: 1.4, 0.5: 1.8, 0.75: 2.1, 1: 2.3, 1.5: 2.8, 2.5: 3.5, 4: 4.2, 6: 5.0, 10: 6.5, 16: 8.0, 25: 10.0 };

export function routeHarness({ obstacles = [], connectors = [], wires = [], bundles = [], options = {} }) {
  const o = { clearance: 2, cell: 0, allow: 15, loop: 0, slack: 3, bendFactor: 4, packing: 0.7, ...options };
  const viaOf = new Map(), kindOf = new Map(); // bundles: [{ from, to, via: [{ id, at, clip? }] }] — the points run from `from` to `to`; the key is the same for either order
  for (const bu of bundles) {
    if (!bu) continue;
    const key = [bu.from, bu.to].sort().join('|');
    if (Array.isArray(bu.via) && bu.via.length) viaOf.set(key, bu);
    if (cleanKind(bu).kind !== 'bundle') kindOf.set(key, cleanKind(bu));
  }
  const conn = new Map(connectors.map((c) => [c.id, c]));
  const problems = [], groups = new Map(), out = [];
  for (const w of wires) {
    const a = conn.get(w.from), b = conn.get(w.to);
    if (!a || !b) { problems.push({ code: 'connector', wire: w.id, connector: !a ? w.from : w.to }); out.push({ id: w.id, mm: null, base: null, group: '', od: 0 }); continue; }
    const od = Number(w.od) > 0 ? Number(w.od) : OD_BY_MM2[w.mm2] || 0;
    const [x, y] = a.id <= b.id ? [a, b] : [b, a], key = x.id + '|' + y.id;
    if (!(od > 0) && !kindOf.has(key)) problems.push({ code: 'od', wire: w.id });
    (groups.get(key) || groups.set(key, { key, from: x.id, to: y.id, a: x.p, b: y.p, wires: [], ods: [] }).get(key)).wires.push(w.id);
    groups.get(key).ods.push(od);
  }
  const done = new Map();
  for (const g of groups.values()) {
    if (g.from === g.to) { done.set(g.key, { key: g.key, from: g.from, to: g.to, od: 0, points: [g.a], length: 0, bends: [], ok: true }); continue; }
    // a hose, ribbon or strip has its own size; a flat one lies on the faces (no clearance), its centre half a thickness off them
    const k = kindOf.get(g.key), flat = !!k && isFlat(k.kind);
    const od = !k ? bundleOd(g.ods.filter((d) => d > 0), o.packing) : flat ? k.width : k.od;
    const radius = flat ? k.thickness / 2 : od / 2, clearance = flat ? 0 : o.clearance;
    const bu = viaOf.get(g.key), via = bu ? (bu.from === g.from ? bu.via : bu.via.slice().reverse()) : [];
    const r = via.length ? routeVia(obstacles, g.a, g.b, via, { radius, clearance, cell: o.cell, clipBase: o.clipBase }) : route(obstacles, g.a, g.b, { radius, clearance, cell: o.cell });
    const check = (x) => (!x.ok ? [] : k ? turns(x.points, k.radius) : bends(x.points, o.bendFactor * od));
    // a turn tighter than the bend radius is widened where there is room (route.js widen), taken only when every turn then fits and the way is not much longer;
    // where there is no room the route stays as it is and the turn is reported. A flat cable lies on the faces and is left alone.
    const least = k ? k.radius : o.bendFactor * od;
    let widened = 0;
    if (!flat && least > 0 && check(r).some((b) => !b.ok)) {
      const wider = widen(r.points, obstacles.map((x) => inflate(x, radius + clearance)), least, r.joins || []);
      const length = wider ? pathLength(wider) : 0;
      if (wider && length <= 1.5 * r.length + 4 * least && check({ ok: true, points: wider }).every((b) => b.ok)) { widened = Math.max(length - r.length, 1e-6); r.points = wider; r.length = length; }
    }
    if (flat && r.ok) {   // an end on a face is the band's own contact: no stub straight out of the face
      if (r.points.length > 2 && insideInflated(g.a, obstacles, radius)) r.points = r.points.slice(1);
      if (r.points.length > 2 && insideInflated(g.b, obstacles, radius)) r.points = r.points.slice(0, -1);
      r.length = pathLength(r.points);
    }
    if (via.length) {
      for (const m of r.moved || []) if (!(flat && m.by <= radius + 1e-6)) problems.push({ code: 'viamoved', from: g.from, to: g.to, via: m.id, by: Math.round(m.by * 100) / 100 });
      const sizes = o.clipSizes || CLIP_SIZES;
      for (const v of via) if (v.clip) {
        const size = Number(v.clip.size);
        if (!sizes.includes(size)) problems.push({ code: 'clipsize', from: g.from, to: g.to, clip: v.id, size });
        else if (od > size + 1e-9) problems.push({ code: 'clip', from: g.from, to: g.to, clip: v.id, size, od: Math.round(od * 100) / 100 });
      }
    }
    const bd = check(r);
    if (widened) problems.push({ code: 'widened', from: g.from, to: g.to, by: Math.round(widened * 10) / 10 });
    if (!r.ok) problems.push({ code: 'noroute', from: g.from, to: g.to, wires: g.wires });
    for (const b of bd) if (!b.ok) problems.push(k
      ? { code: 'tight', from: g.from, to: g.to, kind: k.kind, angle: Math.round(b.angle * 10) / 10, fit: Math.round(b.fit * 10) / 10, radius: k.radius }
      : { code: 'bend', from: g.from, to: g.to, angle: Math.round(b.angle * 10) / 10, need: Math.round(b.need * 10) / 10, od: Math.round(od * 100) / 100 });
    const group = { key: g.key, from: g.from, to: g.to, od, points: r.points, length: r.length, cut: r.ok ? r.length * (1 + o.slack / 100) + 2 * o.allow + o.loop : null, bends: bd, ok: r.ok, wires: g.wires, via: via.map((v) => v.id) };
    if (k) Object.assign(group, k);
    if (widened) group.widened = widened;
    if (flat && r.ok) {
      group.frames = bandFrames(r.points, obstacles, k.thickness);
      group.sideways = edgewise(r.points, group.frames);
      for (const s of group.sideways) problems.push({ code: 'edgewise', from: g.from, to: g.to, kind: k.kind, angle: Math.round(s.angle * 10) / 10 });
      if (bandHits(r.points, group.frames, k.width, obstacles)) problems.push({ code: 'bandhit', from: g.from, to: g.to, kind: k.kind });
    }
    done.set(g.key, group);
  }
  const byId = new Map();
  for (const g of groups.values()) { const r = done.get(g.key); for (const id of g.wires) byId.set(id, { id, mm: r.ok ? r.length * (1 + o.slack / 100) + 2 * o.allow + o.loop : null, base: r.ok ? r.length : null, group: g.key, od: g.ods[g.wires.indexOf(id)] || 0 }); }
  for (const w of wires) out.push(byId.get(w.id) || null);
  return { wires: out.filter(Boolean).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i), groups: [...done.values()], problems, options: o };
}

/** Put the 3-D lengths into wire-list rows (the Harness add-on's rows: { id, …, mm, how }); wires with no 3-D length keep theirs. */
export function applyLengths(rows, result) {
  const m = new Map(result.wires.map((w) => [w.id, w]));
  return rows.map((r) => { const w = m.get(r.id); return w && w.mm !== null ? { ...r, mm: Math.round(w.mm), how: '3d' } : { ...r }; });
}
export function lengthsFile(result, name = '') {
  const kind = new Map(result.groups.filter((g) => g.kind).map((g) => [g.key, g.kind]));   // only hoses, ribbons and strips are marked: a file of bundles is as it was
  return JSON.stringify({ format: FORMAT, version: VERSION, unit: 'mm', name, wires: result.wires.filter((w) => w.mm !== null).map((w) => ({ id: w.id, mm: Math.round(w.mm * 10) / 10, routed: Math.round(w.base * 10) / 10, bundle: w.group, ...(kind.has(w.group) ? { kind: kind.get(w.group) } : {}) })) }, null, 1);
}
export function readLengths(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', wires: [] }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', wires: [] };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', wires: [] };
  return { ok: true, error: '', wires: (Array.isArray(o.wires) ? o.wires : []).filter((w) => w && typeof w.id === 'string' && Number(w.mm) > 0).map((w) => ({ id: w.id.slice(0, 40), mm: Number(w.mm), routed: Number(w.routed) || null, bundle: String(w.bundle || '').slice(0, 80) })) };
}
export const wireListRows = (rows, t = (k) => k) => ({ columns: ['id', 'from', 'to', 'gauge', 'length', 'how'].map((k) => t(k)), rows: rows.map((r) => [r.id, r.from ?? '', r.to ?? '', r.gauge ?? '', r.mm === null || r.mm === undefined ? '' : String(Math.round(r.mm)), r.how ?? '']) });

/** A display tube along a path: a prism of `sides` faces per segment (positions, indices); the joints are not mitred. */
export function tubeMesh(points, radius, sides = 8) {
  const positions = [], indices = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i], q = points[i + 1], d = q.map((v, k) => v - p[k]), L = Math.hypot(...d);
    if (L < 1e-9) continue;
    const t = d.map((v) => v / L), h = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul);
    const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    const base = positions.length / 3;
    for (const c of [p, q]) for (let s = 0; s < sides; s++) { const a = (2 * Math.PI * s) / sides, cs = Math.cos(a) * radius, sn = Math.sin(a) * radius; positions.push(c[0] + u[0] * cs + w[0] * sn, c[1] + u[1] * cs + w[1] * sn, c[2] + u[2] * cs + w[2] * sn); }
    for (let s = 0; s < sides; s++) { const n = (s + 1) % sides; indices.push(base + s, base + n, base + sides + s, base + n, base + sides + n, base + sides + s); }
  }
  return { positions, indices };
}
export { pathLength };

/** The display mesh of a routed group: a band for a ribbon or a strip, else a tube of its diameter. */
export const groupMesh = (g, sides = 8) => (g.frames && g.frames.length ? bandMesh(g.points, g.frames, g.width, g.thickness) : tubeMesh(g.points, Math.max(0.3, g.od / 2), sides));

/**
 * A clip as a simple saddle, for the view: a plate on the face, two walls and a bridge over the bundle. at = the point on the face, normal = out of the face,
 * along = the way the bundle runs there, size = the inner width it holds, base = the plate's thickness (the bundle rests on it). → { positions, indices }
 */
export function clipMesh(at, normal, along, size, base = 1.5) {
  const unit = (v) => { const l = Math.hypot(...v); return l > 1e-12 ? v.map((x) => x / l) : null; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = unit(normal) || [0, 0, 1];
  const d0 = along && unit(along.map((v, k) => v - n[k] * (along[0] * n[0] + along[1] * n[1] + along[2] * n[2])));
  const d = d0 || unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const s = cross(d, n), wall = 1.5, half = size / 2, deep = 3, positions = [], indices = [];
  const block = (s0, s1, n0, n1) => {
    const first = positions.length / 3;
    for (let i = 0; i < 8; i++) { const a = i & 1 ? s1 : s0, b = i & 2 ? deep : -deep, c = i & 4 ? n1 : n0; for (let k = 0; k < 3; k++) positions.push(at[k] + s[k] * a + d[k] * b + n[k] * c); }
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) indices.push(first + q[0], first + q[1], first + q[2], first + q[0], first + q[2], first + q[3]);
  };
  block(-half - wall, half + wall, 0, base);
  block(-half - wall, -half, base, base + size);
  block(half, half + wall, base, base + size);
  block(-half - wall, half + wall, base + size, base + size + wall);
  return { positions, indices };
}

/** The routes listed by kind (bundles first, then hoses, ribbons, strips) with their routed and cut lengths. */
export function routesByKind(result) {
  const order = ['bundle', 'hose', 'ribbon', 'strip'];
  return result.groups.filter((g) => g.ok).map((g) => ({ kind: g.kind || 'bundle', from: g.from, to: g.to, od: g.od, width: g.width, thickness: g.thickness, radius: g.radius, length: g.length, cut: g.cut }))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** The clips of a result's bundles by size, for the parts list: [{ size, count }] ascending. `bundles` is the same list the routing was given. */
export function clipCounts(bundles = []) {
  const m = new Map();
  for (const bu of bundles) for (const v of bu?.via || []) if (v.clip && Number(v.clip.size) > 0) m.set(Number(v.clip.size), (m.get(Number(v.clip.size)) || 0) + 1);
  return [...m].sort((a, b) => a[0] - b[0]).map(([size, count]) => ({ size, count }));
}
export { CLIP_SIZES };
