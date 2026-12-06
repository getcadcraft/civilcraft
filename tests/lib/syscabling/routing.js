/* SPDX-License-Identifier: Apache-2.0 */
/**
 * routing.js — a cable from a device to a cabinet through the conduit and tray of the model, with its length and the fill of what it runs in (0.13 LVS.2;
 * DOM-free).
 *
 * HOW A CABLE IS ROUTED.
 *   1. The carriers (conduit, tray) are centre lines of points. Two carriers are joined where an end of one lies within `tolMm` of the other (an end that
 *      lands on the side of a run joins it there); a carrier's own points are joined in order. That is the CARRIER GRAPH.
 *   2. The cable leaves its device (and reaches its cabinet) by a STUB: the nearest point of any carrier within `maxStubMm`, reached by lib/mep-route's
 *      orthogonal router (route.js: along X, Y and Z only, round the boxes in `obstacles`), leaving the device along its `out` axis (default up).
 *   3. Between the two points the cable follows the carrier graph by the SHORTEST way (Dijkstra over the lengths of the legs; a joint costs its gap).
 *   4. length = the drawn path (stub + carriers + stub) + `extraM` (slack and terminations, a stated default the person can change).
 *   5. With NO carrier in the model the cable is routed straight from device to cabinet by the same router (the cable carries an empty carrier list).
 * FILL of a carrier is lib/lowvolt/trayfill.js's `applyRoutes` (written from geometry; conduit: the cables' cross-sections over the inside area against the
 * limit of NFPA 70 Chapter 9 Table 1, tray: layers of the cables' diameters): the cables that name the carrier go in as circuits of a low-voltage project.
 */
import { route, legsOf, lengthOf } from '../mep-route/route.js';
import { cleanProject } from '../lowvolt/model.js';
import { applyRoutes, estimateOdMm } from '../lowvolt/trayfill.js';
import { cableType, fits, pairsWith } from './catalog.js';
import { node, cable, portRef, parseRef, placeOf, freePorts, nextId, touch, DEFAULT_SETTINGS } from './model.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const AXES = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
export const pathLengthMm = (pts) => { let n = 0; for (let i = 1; i < pts.length; i++) n += dist(pts[i - 1], pts[i]); return n; };

/** The closest point of the segment a-b to p. → { q, t, d } */
export function closestOnSegment(p, a, b) {
  const ab = sub(b, a), l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (sub(p, a)[0] * ab[0] + sub(p, a)[1] * ab[1] + sub(p, a)[2] * ab[2]) / l2));
  const q = lerp(a, b, t);
  return { q, t, d: dist(p, q) };
}

/**
 * The carrier graph. → { nodes: [{ p }], edges: [{ u, v, len, c }] } ; c = the carrier an edge runs along, null for a joint between two carriers.
 */
export function carrierGraph(carriers, tolMm = 150) {
  const nodes = [], edges = [];
  const nodeAt = (p) => { for (let i = 0; i < nodes.length; i++) if (dist(nodes[i].p, p) <= 1) return i; nodes.push({ p: p.slice() }); return nodes.length - 1; };
  const legs = [];
  for (const c of carriers) for (let i = 1; i < c.path.length; i++) if (dist(c.path[i - 1], c.path[i]) > 0) legs.push({ c: c.id, a: c.path[i - 1], b: c.path[i], pts: [{ t: 0, p: c.path[i - 1] }, { t: 1, p: c.path[i] }] });
  const joints = [];
  for (const L of legs) for (const M of legs) {
    if (M.c === L.c) continue;
    for (const v of [M.a, M.b]) {   // an end of another carrier lands on this leg
      const cp = closestOnSegment(v, L.a, L.b);
      if (cp.d <= tolMm && cp.t > 0 && cp.t < 1) { L.pts.push({ t: cp.t, p: cp.q }); joints.push([v, cp.q]); }
    }
  }
  for (const L of legs) {
    L.pts.sort((x, y) => x.t - y.t);
    for (let i = 1; i < L.pts.length; i++) { const u = nodeAt(L.pts[i - 1].p), v = nodeAt(L.pts[i].p); if (u !== v) edges.push({ u, v, len: dist(nodes[u].p, nodes[v].p), c: L.c }); }
  }
  for (const [v, q] of joints) { const u = nodeAt(v), w = nodeAt(q); if (u !== w) edges.push({ u, v: w, len: dist(v, q), c: null }); }
  // two carriers whose ends meet within the tolerance (not exactly) are joined too
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (dist(nodes[i].p, nodes[j].p) <= tolMm && !edges.some((e) => (e.u === i && e.v === j) || (e.u === j && e.v === i))) edges.push({ u: i, v: j, len: dist(nodes[i].p, nodes[j].p), c: null });
  return { nodes, edges };
}
/** The nearest point of any carrier to p. → { edge, t, q, d } | null */
export function nearestAccess(graph, p) {
  let best = null;
  graph.edges.forEach((e, i) => {
    if (e.c === null) return;
    const cp = closestOnSegment(p, graph.nodes[e.u].p, graph.nodes[e.v].p);
    if (!best || cp.d < best.d - 1e-9) best = { edge: i, t: cp.t, q: cp.q, d: cp.d };
  });
  return best;
}
/** Shortest way between two access points over the graph. → { points, carriers: [ids in order], lengthMm } | null */
export function shortestPath(graph, s, e) {
  const n = graph.nodes.length;
  const pos = graph.nodes.map((x) => x.p), adj = Array.from({ length: n + 2 }, () => []);
  const S = n, E = n + 1;
  pos.push(s.q, e.q);
  const temps = new Map();   // edge index → [{ t, id }]
  for (const [id, a] of [[S, s], [E, e]]) { if (!temps.has(a.edge)) temps.set(a.edge, []); temps.get(a.edge).push({ t: a.t, id }); }
  graph.edges.forEach((ed, i) => {
    if (!temps.has(i)) { adj[ed.u].push({ to: ed.v, w: ed.len, c: ed.c }); adj[ed.v].push({ to: ed.u, w: ed.len, c: ed.c }); return; }
    const chain = [{ t: 0, id: ed.u }, ...temps.get(i).sort((x, y) => x.t - y.t), { t: 1, id: ed.v }];
    for (let k = 1; k < chain.length; k++) { const w = dist(pos[chain[k - 1].id], pos[chain[k].id]); adj[chain[k - 1].id].push({ to: chain[k].id, w, c: ed.c }); adj[chain[k].id].push({ to: chain[k - 1].id, w, c: ed.c }); }
  });
  const d = new Array(n + 2).fill(Infinity), prev = new Array(n + 2).fill(null), done = new Array(n + 2).fill(false);
  d[S] = 0;
  for (let it = 0; it < n + 2; it++) {
    let u = -1;
    for (let i = 0; i < n + 2; i++) if (!done[i] && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || d[u] === Infinity) break;
    done[u] = true;
    if (u === E) break;
    for (const ed of adj[u]) if (d[u] + ed.w < d[ed.to] - 1e-9) { d[ed.to] = d[u] + ed.w; prev[ed.to] = { from: u, c: ed.c }; }
  }
  if (d[E] === Infinity) return null;
  const idx = [];
  for (let at = E; at !== null && at !== undefined; ) { idx.push(at); const p = prev[at]; if (!p) break; at = p.from; }
  idx.reverse();
  const order = [];   // the carriers in the order walked from the start
  for (let k = 1; k < idx.length; k++) { const hit = adj[idx[k - 1]].find((x) => x.to === idx[k]); if (hit && hit.c && !order.includes(hit.c)) order.push(hit.c); }
  return { points: idx.map((i) => pos[i]), carriers: order, lengthMm: d[E] };
}

/** A stub by the orthogonal router: from a point leaving along `out` to a point reached from the best of six sides. → points (nozzle to nozzle) | null */
export function stub(from, outFrom, to, { obstacles = [], od = 20 } = {}) {
  if (dist(from, to) < 1) return [from.slice()];
  let best = null;
  for (const out of AXES) {
    const r = route({ from: { p: from, out: outFrom }, to: { p: to, out }, obstacles, od });
    if (r.ok && (!best || r.length < best.length - 1e-6)) best = r;
  }
  return best ? best.points : null;
}
/** Remove repeated points and points in the middle of a straight run. */
export function tidy(points) {
  const out = [];
  for (const p of points) if (!out.length || dist(out[out.length - 1], p) > 0.5) out.push(p.slice());
  for (let i = out.length - 2; i > 0; i--) {
    const a = sub(out[i], out[i - 1]), b = sub(out[i + 1], out[i]);
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (Math.hypot(...cr) < 1e-6 * Math.hypot(...a) * Math.hypot(...b) && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= 0) out.splice(i, 1);
  }
  return out;
}

/**
 * Route a cable and put it in the model. spec = { from: 'D1' | 'D1#p2', to: 'C1' | 'D7' | 'C1#p3', typeId (a CABLE_TYPES id) | type (an object), name, extraM,
 *   sizeMm2, odMm, obstacles: [{ min, max }], outFrom, tolMm (1 m is 150 by default), maxStubMm (20 m by default) }
 * A node without a port named gets its first free port that takes the cable's family. A device in a cabinet is reached at the cabinet. The ends: `from`
 * is the device, `to` the cabinet (or a device in one).
 * → { ok: true, cable } | { ok: false, error: 'type' | 'node' | 'port' | 'no-access' | 'no-route' | 'no-path' }
 */
export function routeCable(model, spec) {
  const type = spec.type || cableType(spec.typeId);
  if (!type) return { ok: false, error: 'type' };
  const candidates = (what) => {   // [{ n, p }] free ports at this end that take the cable (one when the port is named)
    const ref = String(spec[what] || ''), { node: nid, port } = parseRef(ref);
    const n = node(model, nid);
    if (!n) return { error: 'node' };
    if (port) { const p = n.ports.find((x) => x.id === port); return p && fits(type.family, p.kind) ? { list: [{ n, p }] } : { error: 'port' }; }
    return { list: freePorts(model, nid, type.family).map((p) => ({ n, p })) };
  };
  const CA = candidates('from'), CB = candidates('to');
  if (CA.error || CB.error) return { ok: false, error: CA.error || CB.error };
  let A = null, B = null;
  for (const a of CA.list) { const b = CB.list.find((x) => pairsWith(a.p.kind, x.p.kind)); if (b) { A = a; B = b; break; } }   // the first pair of free ports that belong together
  if (!A) return { ok: false, error: 'port' };
  if (A.n.id === B.n.id) return { ok: false, error: 'node' };
  const pa = placeOf(model, A.n.id), pb = placeOf(model, B.n.id);
  const out = spec.outFrom || [0, 0, 1], outB = spec.outTo || [0, 0, 1];
  const pA = pa.at.map((v, i) => v + (A.p.at ? A.p.at[i] : 0)), pB = pb.at.slice();
  const carriers = model.carriers.filter((c) => c.path.length >= 2);
  const opt = { obstacles: spec.obstacles || [], od: Math.max(10, Number(type.odMm) || 20) };
  let points, used = [];
  if (!carriers.length) {
    const r = route({ from: { p: pA, out }, to: { p: pB, out: outB }, obstacles: opt.obstacles, od: opt.od });
    if (!r.ok) return { ok: false, error: 'no-route', why: r.error };
    points = r.points;
  } else {
    const g = carrierGraph(carriers, spec.tolMm || 150), max = spec.maxStubMm || 20000;
    const sa = nearestAccess(g, pA), sb = nearestAccess(g, pB);
    if (!sa || !sb || sa.d > max || sb.d > max) return { ok: false, error: 'no-access', distMm: Math.round(Math.max(sa ? sa.d : Infinity, sb ? sb.d : Infinity)) };
    const sp = shortestPath(g, sa, sb);
    if (!sp) return { ok: false, error: 'no-path' };
    const stA = stub(pA, out, sa.q, opt), stB = stub(pB, outB, sb.q, opt);
    if (!stA || !stB) return { ok: false, error: 'no-route' };
    points = [...stA, ...sp.points, ...stB.slice().reverse()];
    used = sp.carriers;
  }
  points = tidy(points);
  const size = Number(spec.sizeMm2) > 0 ? Number(spec.sizeMm2) : type.sizeMm2;
  const extraM = spec.extraM !== undefined && spec.extraM !== null && Number.isFinite(Number(spec.extraM)) ? Math.max(0, Number(spec.extraM)) : model.settings.extraM ?? DEFAULT_SETTINGS.extraM;
  const id = nextId(model, 'cable');
  const w = { id, guid: '', typeId: type.id, name: spec.name || (A.n.name + ' - ' + B.n.name), system: spec.system || A.n.system || type.system || 'security', storey: A.n.storey || B.n.storey || '',
    at: [0, 0, 0], a: portRef(A.n.id, A.p.id), b: portRef(B.n.id, B.p.id), carriers: used, path: points, extraM, lengthM: pathLengthMm(points) / 1000 + extraM, sizeMm2: size, cores: type.cores, odMm: Number(spec.odMm) > 0 ? Number(spec.odMm) : type.odMm, material: type.material || 'cu', family: type.family };
  model.cables.push(w);
  model.connections.push({ id: nextId(model, 'connection'), a: w.a, b: portRef(id, 'A'), kind: 'cable-end' });
  model.connections.push({ id: nextId(model, 'connection'), a: portRef(id, 'B'), b: w.b, kind: 'cable-end' });
  touch(model, id, A.n.id, B.n.id);
  return { ok: true, cable: w };
}

/**
 * Fill of every carrier with the cables that run in it (lib/lowvolt applyRoutes). → { carriers: { id: { n, fillPct, limitPct, ok, why, capacityMm2, areaMm2, layers, heightMm, sized } },
 *   cables: { id: { odMm, estimated } } }
 */
export function carrierFill(model) {
  const segs = model.carriers.map((c) => ({ id: c.id, name: c.name, kind: c.kind, lengthM: pathLengthMm(c.path) / 1000, widthMm: c.widthMm, depthMm: c.depthMm, innerMm: c.innerMm, fillPct: c.fillPct }));
  const circuits = model.cables.filter((w) => w.carriers.length).map((w) => ({ id: w.id, name: w.name, poles: 1, cable: { route: w.carriers, extraM: 0, sizeMm2: w.sizeMm2, odMm: w.odMm, cores: w.cores, parallel: 1 } }));
  const p = cleanProject({ routes: { segments: segs }, circuits });
  const r = applyRoutes(p);
  const out = { carriers: {}, cables: {} };
  for (const s of r.segments) out.carriers[s.id] = { n: s.n, fillPct: s.fillPct, limitPct: s.limitPct, ok: s.ok, why: s.why, capacityMm2: s.capacityMm2, areaMm2: s.areaMm2, layers: s.layers, heightMm: s.heightMm, sized: !!s.sized, cables: s.cables };
  for (const c of r.cables) out.cables[c.circuit] = { odMm: c.odMm, estimated: !!c.estimated };
  return out;
}
export { legsOf, lengthOf, estimateOdMm };
