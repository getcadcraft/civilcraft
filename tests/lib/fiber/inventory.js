/* SPDX-License-Identifier: Apache-2.0 */
/**
 * inventory.js — a fiber network inventory over a map: backbone, feeder, distribution and drops to the homes (0.12 EC.3.2). DOM-free.
 *
 * inventory = { format 'cadcraft-fiber-inventory', version 1, name,
 *   nodes:  [{ id, name, kind ('co' | 'hub' | 'cabinet' | 'closure' | 'splitter' | 'handhole' | 'pole' | 'home'), lat, lon, ways (a splitter's ways), loss (its own figure, dB, optional), homes (premises a 'home' node stands for, 1) }],
 *   cables: [{ id, name, from, to, layer ('backbone' | 'feeder' | 'distribution' | 'drop'), fibers, path: [[lat, lon]] (points between the two nodes, optional), slack (% added to the geodesic, 5), lengthM (the recorded length, optional), install }],
 *   use:    [{ cable, fiber, circuit }]   fibers in use }
 * Cable length = the geodesic over the node positions and the path points (WGS84, Vincenty) × (1 + slack). Each home is traced through the cheapest chain of cables to a
 * source (a 'co' node): distance, closures passed (one splice each), splitters, and the loss budget from lib/fiber/budget.js against a loss class.
 * The map is drawn without a base map (no tiles are fetched): nodes and cables in a local projection, with an optional GeoJSON layer of the person's own.
 *
 *   clean(obj) → inventory · read(text) · toText(inv) · cableMeters(inv, cable) · lengths(inv) → rows
 *   summary(inv) → { nodes: { kind: n }, layers: { layer: { km, cables, fibers, used } }, homes }
 *   problems(inv) → [{ code, … }]  ·  trace(inv, opts) → { homes: [{ id, name, path, meters, layers, closures, splitters, loss, class, pass, margin }], unreached: [id] }
 *   scene(inv, { width, height, pad }) → { nodes, lines, scale (m per unit), box, project(lat, lon) → [x, y] } for a picture · mapEnts(inv) → neutral entities in metres
 *   toGeoJson(inv) · fromGeoJson(text) → { ok, inventory, error } · csv(inv, trace) → { nodes, cables, homes }
 */
import { pathMeters, localProject } from './geo.js';
import { budget } from './budget.js';
import { PRESETS, CLASSES } from './data.js';

export const FORMAT = 'cadcraft-fiber-inventory';
export const VERSION = 1;
export const KINDS = ['co', 'hub', 'cabinet', 'closure', 'splitter', 'handhole', 'pole', 'home'];
export const LAYERS = ['backbone', 'feeder', 'distribution', 'drop'];
const str = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));
const arr = (a, max) => (Array.isArray(a) ? a.slice(0, max).filter((x) => x && typeof x === 'object') : []);
const blank = (v) => v === '' || v === null || v === undefined || typeof v === 'boolean';
const lat = (v) => { const n = blank(v) ? NaN : Number(v); return Number.isFinite(n) && n >= -90 && n <= 90 ? n : ''; };
const lon = (v) => { const n = blank(v) ? NaN : Number(v); return Number.isFinite(n) && n >= -180 && n <= 180 ? n : ''; };

export function clean(o) {
  o = o && typeof o === 'object' ? o : {};
  return { format: FORMAT, version: VERSION, name: str(o.name, 120),
    nodes: arr(o.nodes, 20000).map((n, i) => ({ id: str(n.id, 30) || 'N' + (i + 1), name: str(n.name), kind: KINDS.includes(n.kind) ? n.kind : 'handhole', lat: lat(n.lat), lon: lon(n.lon), ways: nb(n.ways), loss: nb(n.loss), homes: nb(n.homes) === '' ? 1 : Math.max(1, Math.round(nb(n.homes))) })),
    cables: arr(o.cables, 40000).map((c, i) => ({ id: str(c.id, 30) || 'C' + (i + 1), name: str(c.name), from: str(c.from, 30), to: str(c.to, 30), layer: LAYERS.includes(c.layer) ? c.layer : 'distribution', fibers: nb(c.fibers) === '' ? 0 : Math.max(0, Math.round(nb(c.fibers))),
      path: (Array.isArray(c.path) ? c.path : []).slice(0, 2000).map((p) => (Array.isArray(p) ? [lat(p[0]), lon(p[1])] : null)).filter((p) => p && p[0] !== '' && p[1] !== ''), slack: nb(c.slack) === '' ? 5 : Math.max(0, nb(c.slack)), lengthM: nb(c.lengthM), install: str(c.install, 30) })),
    use: arr(o.use, 200000).map((u) => ({ cable: str(u.cable, 30), fiber: nb(u.fiber), circuit: str(u.circuit, 60) })) };
}
export function read(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', inventory: null }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', inventory: null };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', inventory: null };
  return { ok: true, error: '', inventory: clean(o) };
}
export const toText = (inv) => JSON.stringify(inv, null, 1);

const nodeMap = (inv) => new Map(inv.nodes.map((n) => [n.id, n]));
/** Meters of a cable: the geodesic through its nodes and path points, × (1 + slack %); null when an end has no position. */
export function cableMeters(inv, c, nodes = nodeMap(inv)) {
  const a = nodes.get(c.from), b = nodes.get(c.to);
  if (!a || !b || a.lat === '' || b.lat === '') return null;
  const geo = pathMeters([[a.lat, a.lon], ...c.path, [b.lat, b.lon]]);
  return geo * (1 + c.slack / 100);
}
export function lengths(inv) {
  const nodes = nodeMap(inv);
  return inv.cables.map((c) => { const m = cableMeters(inv, c, nodes); return { id: c.id, layer: c.layer, meters: m, recorded: c.lengthM, diffPct: m !== null && c.lengthM !== '' && c.lengthM > 0 ? ((c.lengthM - m) / m) * 100 : null }; });
}

export function summary(inv) {
  const nodes = {}, layers = {};
  for (const n of inv.nodes) nodes[n.kind] = (nodes[n.kind] || 0) + 1;
  const len = new Map(lengths(inv).map((l) => [l.id, l.meters]));
  const used = new Map();
  for (const u of inv.use) used.set(u.cable, (used.get(u.cable) || new Set()).add(u.fiber));
  for (const c of inv.cables) {
    const L = layers[c.layer] || (layers[c.layer] = { km: 0, cables: 0, fibers: 0, used: 0, fiberKm: 0 });
    const m = len.get(c.id) || 0;
    L.km += m / 1000; L.cables++; L.fibers += c.fibers; L.used += (used.get(c.id) || new Set()).size; L.fiberKm += (m / 1000) * c.fibers;
  }
  for (const L of Object.values(layers)) { L.km = Math.round(L.km * 1e6) / 1e6; L.fiberKm = Math.round(L.fiberKm * 1e6) / 1e6; }
  return { nodes, layers, homes: inv.nodes.filter((n) => n.kind === 'home').reduce((s, n) => s + n.homes, 0) };
}

export function problems(inv) {
  const out = [], nodes = nodeMap(inv), seen = new Set(), cseen = new Set();
  for (const n of inv.nodes) { if (seen.has(n.id)) out.push({ code: 'node.twice', id: n.id }); seen.add(n.id); if (n.lat === '' || n.lon === '') out.push({ code: 'node.position', id: n.id }); if (n.kind === 'splitter' && n.ways === '' && n.loss === '') out.push({ code: 'splitter.ways', id: n.id }); }
  const cables = new Map();
  for (const c of inv.cables) {
    if (cseen.has(c.id)) out.push({ code: 'cable.twice', id: c.id }); cseen.add(c.id); cables.set(c.id, c);
    for (const e of [c.from, c.to]) if (!nodes.has(e)) out.push({ code: 'cable.end', id: c.id, node: e });
    if (c.fibers < 1) out.push({ code: 'cable.fibers', id: c.id });
  }
  const used = new Map();
  for (const u of inv.use) {
    const c = cables.get(u.cable);
    if (!c) { out.push({ code: 'use.cable', cable: u.cable }); continue; }
    if (!(u.fiber >= 1 && u.fiber <= c.fibers && Number.isInteger(u.fiber))) { out.push({ code: 'use.range', cable: u.cable, fiber: u.fiber, max: c.fibers }); continue; }
    const k = u.cable + '/' + u.fiber;
    if (used.has(k)) out.push({ code: 'use.twice', cable: u.cable, fiber: u.fiber, a: used.get(k), b: u.circuit }); else used.set(k, u.circuit);
  }
  for (const l of lengths(inv)) if (l.diffPct !== null && Math.abs(l.diffPct) > 10) out.push({ code: 'length.differs', id: l.id, recorded: l.recorded, computed: Math.round(l.meters), pct: Math.round(l.diffPct * 10) / 10 });
  return out;
}

/** Each home through the cheapest chain of cables to a source node (Dijkstra over cable meters). opts: { sources: [ids] (default: every 'co'), preset, cls, connectorsPerEnd, margin }. */
export function trace(inv, opts = {}) {
  const o = { preset: 'g652d-1310', cls: 'gpon-b+', connectorsPerEnd: 1, margin: 1, ...opts }, P = PRESETS[o.preset] || PRESETS['g652d-1310'];
  const nodes = nodeMap(inv), len = new Map(lengths(inv).map((l) => [l.id, l.meters]));
  const adj = new Map();
  for (const c of inv.cables) { const m = len.get(c.id); if (m === null || m === undefined || !nodes.has(c.from) || !nodes.has(c.to)) continue; for (const [a, b] of [[c.from, c.to], [c.to, c.from]]) (adj.get(a) || adj.set(a, []).get(a)).push({ to: b, cable: c, m }); }
  const sources = (o.sources && o.sources.length ? o.sources : inv.nodes.filter((n) => n.kind === 'co').map((n) => n.id)).filter((id) => nodes.has(id));
  const dist = new Map(), prev = new Map(), done = new Set();
  for (const s of sources) dist.set(s, 0);
  for (;;) {
    let u = null, best = Infinity;
    for (const [n, d] of dist) if (!done.has(n) && d < best) { best = d; u = n; }
    if (u === null) break;
    done.add(u);
    for (const e of adj.get(u) || []) { const nd = best + e.m; if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: u, cable: e.cable, m: e.m }); } }
  }
  const homes = [], unreached = [];
  for (const h of inv.nodes.filter((n) => n.kind === 'home')) {
    if (!dist.has(h.id)) { unreached.push(h.id); continue; }
    const path = [h.id], chain = [], layers = {};
    for (let n = h.id; prev.has(n);) { const p = prev.get(n); path.unshift(p.from); chain.unshift(p.cable.id); layers[p.cable.layer] = (layers[p.cable.layer] || 0) + p.m; n = p.from; }
    const mid = path.slice(1, -1).map((id) => nodes.get(id));
    const closures = mid.filter((n) => n.kind === 'closure' || n.kind === 'handhole').length;
    const splitters = mid.filter((n) => n.kind === 'splitter').map((n) => ({ ways: n.ways, loss: n.loss }));
    const link = { lengthKm: dist.get(h.id) / 1000, att: P.att, splices: closures, spliceLoss: P.splice, connectors: 2 * o.connectorsPerEnd, connectorLoss: P.connector, splitters, margin: o.margin, cls: o.cls };
    const b = budget(link);
    homes.push({ id: h.id, name: h.name, source: path[0], path, cables: chain, meters: dist.get(h.id), layers, closures, splitters: splitters.length, loss: b.total, need: b.need, class: o.cls, pass: b.pass, margin: b.margin, lowOk: b.overload ? b.overload.pass : null, errors: b.errors });
  }
  return { homes, unreached, assumptions: { preset: o.preset, ...P, cls: o.cls, classRange: CLASSES[o.cls] || null, connectorsPerEnd: o.connectorsPerEnd, margin: o.margin } };
}

/** The picture: nodes and cable lines in a local projection, scaled to fit width × height, y up on the page. */
export function scene(inv, { width = 600, height = 400, pad = 20 } = {}) {
  const pos = inv.nodes.filter((n) => n.lat !== '' && n.lon !== '');
  const pts = [...pos.map((n) => [n.lat, n.lon]), ...inv.cables.flatMap((c) => c.path)];
  if (!pts.length) return { nodes: [], lines: [], scale: 1, box: [0, 0, 1, 1], project: () => [0, 0] };
  const lat0 = (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2, lon0 = (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2;
  const loc = pts.map((p) => localProject(p[0], p[1], lat0, lon0));
  const x0 = Math.min(...loc.map((p) => p.x)), x1 = Math.max(...loc.map((p) => p.x)), y0 = Math.min(...loc.map((p) => p.y)), y1 = Math.max(...loc.map((p) => p.y));
  const k = Math.min((width - 2 * pad) / Math.max(x1 - x0, 1), (height - 2 * pad) / Math.max(y1 - y0, 1));
  const X = (p) => pad + (localProject(p[0], p[1], lat0, lon0).x - x0) * k, Y = (p) => height - pad - (localProject(p[0], p[1], lat0, lon0).y - y0) * k;
  const nm = nodeMap(inv);
  const lines = [];
  for (const c of inv.cables) {
    const a = nm.get(c.from), b = nm.get(c.to);
    if (!a || !b || a.lat === '' || b.lat === '') continue;
    lines.push({ id: c.id, layer: c.layer, fibers: c.fibers, pts: [[a.lat, a.lon], ...c.path, [b.lat, b.lon]].map((p) => [X(p), Y(p)]) });
  }
  return { nodes: pos.map((n) => ({ id: n.id, name: n.name, kind: n.kind, x: X([n.lat, n.lon]), y: Y([n.lat, n.lon]) })), lines, scale: 1 / k, box: [0, 0, width, height], origin: [lat0, lon0], project: (la, lo) => [X([la, lo]), Y([la, lo])] };
}
export const MAP_LAYERS = { 'FIBER-MAP-BACKBONE': { color: 1 }, 'FIBER-MAP-FEEDER': { color: 3 }, 'FIBER-MAP-DIST': { color: 5 }, 'FIBER-MAP-DROP': { color: 8 }, 'FIBER-MAP-NODE': { color: 7 }, 'FIBER-MAP-TEXT': { color: 2 } };
/** The map as neutral drawing entities in metres (x east, y north of the middle of the network). */
export function mapEnts(inv) {
  const s = scene(inv, { width: 1, height: 1, pad: 0 });
  const nm = nodeMap(inv), lat0 = s.origin ? s.origin[0] : 0, lon0 = s.origin ? s.origin[1] : 0, ents = [];
  const P = (p) => { const q = localProject(p[0], p[1], lat0, lon0); return { x: q.x, y: q.y }; };
  const layer = { backbone: 'FIBER-MAP-BACKBONE', feeder: 'FIBER-MAP-FEEDER', distribution: 'FIBER-MAP-DIST', drop: 'FIBER-MAP-DROP' };
  for (const c of inv.cables) {
    const a = nm.get(c.from), b = nm.get(c.to);
    if (!a || !b || a.lat === '' || b.lat === '') continue;
    ents.push({ type: 'poly', layer: layer[c.layer], closed: false, pts: [[a.lat, a.lon], ...c.path, [b.lat, b.lon]].map(P) });
  }
  for (const n of inv.nodes) {
    if (n.lat === '' || n.lon === '') continue;
    const p = P([n.lat, n.lon]);
    ents.push({ type: 'circle', layer: 'FIBER-MAP-NODE', cx: p.x, cy: p.y, r: n.kind === 'co' ? 25 : n.kind === 'home' ? 6 : 12 });
    ents.push({ type: 'text', layer: 'FIBER-MAP-TEXT', x: p.x + 14, y: p.y, h: 12, s: n.name || n.id, ha: 'left' });
  }
  return ents;
}

export function toGeoJson(inv) {
  const nm = nodeMap(inv), features = [];
  for (const n of inv.nodes) if (n.lat !== '') features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon, n.lat] }, properties: { id: n.id, name: n.name, kind: n.kind, ways: n.ways === '' ? null : n.ways, homes: n.homes } });
  for (const c of inv.cables) { const a = nm.get(c.from), b = nm.get(c.to); if (!a || !b || a.lat === '' || b.lat === '') continue; features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], ...c.path.map((p) => [p[1], p[0]]), [b.lon, b.lat]] }, properties: { id: c.id, name: c.name, layer: c.layer, fibers: c.fibers, from: c.from, to: c.to } }); }
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 1);
}
/** Read GeoJSON (RFC 7946, longitude first): Points become nodes, LineStrings become cables between the nodes nearest their ends (or new handholes). */
export function fromGeoJson(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', inventory: null }; }
  const fs = o && o.type === 'FeatureCollection' ? o.features : o && o.type === 'Feature' ? [o] : null;
  if (!Array.isArray(fs)) return { ok: false, error: 'format', inventory: null };
  const nodes = [], cables = [];
  const near = (la, lo) => { let best = null, bd = 1; for (const n of nodes) { const d = Math.hypot(n.lat - la, n.lon - lo); if (d < bd) { bd = d; best = n; } } return best && bd < 2e-4 ? best : null; };   // 2e-4 degrees: about 20 m
  for (const f of fs) if (f && f.geometry && f.geometry.type === 'Point' && Array.isArray(f.geometry.coordinates)) { const p = f.properties || {}; nodes.push({ id: str(p.id, 30) || 'N' + (nodes.length + 1), name: str(p.name), kind: KINDS.includes(p.kind) ? p.kind : 'handhole', lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], ways: p.ways, homes: p.homes }); }
  for (const f of fs) if (f && f.geometry && f.geometry.type === 'LineString' && Array.isArray(f.geometry.coordinates) && f.geometry.coordinates.length >= 2) {
    const p = f.properties || {}, cs = f.geometry.coordinates.filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));
    if (cs.length < 2) continue;
    const end = (c) => { let n = near(c[1], c[0]); if (!n) { n = { id: 'N' + (nodes.length + 1), name: '', kind: 'handhole', lat: c[1], lon: c[0] }; nodes.push(n); } return n; };
    const a = end(cs[0]), b = end(cs[cs.length - 1]);
    cables.push({ id: str(p.id, 30) || 'C' + (cables.length + 1), name: str(p.name), from: a.id, to: b.id, layer: p.layer, fibers: p.fibers, path: cs.slice(1, -1).map((c) => [c[1], c[0]]) });
  }
  return { ok: true, error: '', inventory: clean({ name: str(o.name || '', 120), nodes, cables }) };
}

export function csv(inv, tr = null) {
  const nodes = { columns: ['id', 'name', 'kind', 'lat', 'lon', 'ways', 'homes'], rows: inv.nodes.map((n) => [n.id, n.name, n.kind, n.lat, n.lon, n.ways, n.kind === 'home' ? n.homes : '']) };
  const L = new Map(lengths(inv).map((l) => [l.id, l])), used = new Map();
  for (const u of inv.use) used.set(u.cable, (used.get(u.cable) || new Set()).add(u.fiber));
  const cables = { columns: ['id', 'name', 'layer', 'from', 'to', 'fibers', 'used', 'spare', 'meters', 'recorded'], rows: inv.cables.map((c) => { const l = L.get(c.id), u = (used.get(c.id) || new Set()).size; return [c.id, c.name, c.layer, c.from, c.to, c.fibers, u, Math.max(0, c.fibers - u), l.meters === null ? '' : Math.round(l.meters * 10) / 10, c.lengthM]; }) };
  const homes = tr ? { columns: ['id', 'name', 'source', 'meters', 'closures', 'splitters', 'loss', 'margin', 'pass'], rows: tr.homes.map((h) => [h.id, h.name, h.source, Math.round(h.meters * 10) / 10, h.closures, h.splitters, Math.round(h.loss * 100) / 100, h.margin === null ? '' : Math.round(h.margin * 100) / 100, h.pass === null ? '' : h.pass ? 'yes' : 'no']) } : null;
  return { nodes, cables, homes };
}
