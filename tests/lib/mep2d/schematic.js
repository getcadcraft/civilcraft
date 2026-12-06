/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schematic.js — a single-line flow diagram from the connections of a 2D MEP plan (lib/mep2d). DOM-free.
 *
 * It reads CONNECTIONS, never geometry: each run's record says what its two ends were snapped to when it was drawn
 * (`ends: [{ eq, port } | { run } | null, …]`, runs.js), and the equipment's record has a `uid`. Nothing is guessed from where lines
 * happen to cross. A run that ends on nothing, an item no run reaches, a run that comes back to the same item are LISTED in
 * `report.unconnected`, never drawn.
 *
 *   buildSchematic(model, opts) → { ents, report }
 *     model = { items: [{ uid, key, tag, label, p ({ a, b }) }],               equipment of the selection (key: an EQUIPMENT key)
 *               runs:  [{ r, k, svc, size, ends: [end, end] }],                one record per run of the selection
 *               inline: [{ r, sym }] }                                         symbols (valves …) cut into a run
 *     opts  = { H (text height, drawing units; default 125), origin: { x, y } (top left of the diagram) }
 *     ents  = plain entities (lines, polylines, circles, text) of the diagram, drawn left to right from the source
 *             (boiler, wall-hung boiler, air handling unit, chiller, heat exchanger) by connection order; a run's lines and
 *             labels carry `svc` and `sch: 'run'`, equipment outlines `sch: 'node'`, a junction's dot `sch: 'junction'`, the rest `sch: 'text' | 'sym'`
 *     report = { nodes, runs (drawn), components, unconnected: { items: [{ uid, tag }], runs: [{ r, svc, size, reason }] }, box }
 *   A main with branches is drawn as one junction (a dot): every branch and both ends of the main meet there.
 *   Runs between the same two items (a flow and a return) are drawn side by side.
 */
import { L, poly, circle, text, placeEnts } from './geom.js';
import { buildEquipment, EQUIPMENT } from './equipment.js';
import { SYMBOLS } from './symbols.js';

export const SOURCE_KEYS = Object.freeze(['boiler', 'boiler_wall', 'ahu', 'chiller', 'exchanger']);
const num = (name) => { const m = /(\d+)\s*$/.exec(String(name ?? '')); return m ? Number(m[1]) : 0; };

export function buildSchematic(model, opts = {}) {
  const H = Number(opts.H) > 0 ? Number(opts.H) : 125, ox = opts.origin?.x ?? 0, oy = opts.origin?.y ?? 0;
  const items = (model.items || []).filter((i) => i && i.uid && EQUIPMENT[i.key]);
  const runs = model.runs || [];
  const portNames = new Map(items.map((i) => [i.uid, new Set(buildEquipment(i.key, i.p, 1).ports.map((q) => q.name))]));
  const byUid = new Map(items.map((i) => [i.uid, i]));
  const runById = new Map(runs.map((r) => [r.r, r]));
  const BW = 12 * H, BH = 6 * H, GAP = 12 * H, ROW = 8 * H, LANE = 1.2 * H;

  // ---- 1. nodes and edges from the recorded ends
  const nodes = new Map();   // id → { id, kind: 'eq' | 'j', item?, level, y, w, h, adj: [] }
  for (const i of items) nodes.set(i.uid, { id: i.uid, kind: 'eq', item: i, w: BW, h: BH, adj: [] });
  const resolve = (end) => {
    if (!end) return null;
    if (end.eq && byUid.has(end.eq)) return portNames.get(end.eq).has(end.port) ? { id: end.eq, port: end.port } : null;
    if (end.run && runById.has(end.run)) {
      if (!nodes.has('J:' + end.run)) nodes.set('J:' + end.run, { id: 'J:' + end.run, kind: 'j', w: 1.2 * H, h: 1.2 * H, adj: [] });
      return { id: 'J:' + end.run, port: '' };
    }
    return null;
  };
  const edges = [], loose = [], drawn = new Set();
  // runs that others branch from come first so their junctions exist
  for (const r of runs) for (const e of r.ends || []) if (e && e.run && runById.has(e.run)) resolve(e);
  for (const r of runs) {
    const a = resolve(r.ends?.[0]), b = resolve(r.ends?.[1]);
    const isMain = nodes.has('J:' + r.r);
    if (isMain) {
      // both ends of a main meet at its junction
      const j = { id: 'J:' + r.r, port: '' };
      if (a) edges.push({ run: r, a, b: j });
      if (b) edges.push({ run: r, a: j, b });
      if (a || b) drawn.add(r.r);
      if (!a || !b) loose.push({ r: r.r, svc: r.svc, size: r.size, reason: 'open' });
      continue;
    }
    if (!a || !b) { loose.push({ r: r.r, svc: r.svc, size: r.size, reason: 'open' }); continue; }
    if (a.id === b.id) { loose.push({ r: r.r, svc: r.svc, size: r.size, reason: 'loop' }); continue; }
    edges.push({ run: r, a, b });
    drawn.add(r.r);
  }
  for (const e of edges) { nodes.get(e.a.id).adj.push({ to: e.b.id, port: e.a.port, e }); nodes.get(e.b.id).adj.push({ to: e.a.id, port: e.b.port, e }); }
  // a junction only counts when something reaches it
  for (const [id, n] of [...nodes]) if (n.kind === 'j' && !n.adj.length) nodes.delete(id);

  const unconnectedItems = items.filter((i) => !nodes.get(i.uid).adj.length).map((i) => ({ uid: i.uid, tag: i.tag || i.label || i.key }));
  const live = [...nodes.values()].filter((n) => n.adj.length);

  // ---- 2. components, levels from the source by breadth
  const seen = new Set(), comps = [];
  const order = [...live.filter((n) => n.kind === 'eq' && SOURCE_KEYS.includes(n.item.key)), ...live.filter((n) => n.kind === 'eq'), ...live];
  for (const start of order) {
    if (seen.has(start.id)) continue;
    const comp = [start]; seen.add(start.id); start.level = 0;
    for (let q = 0; q < comp.length; q++) {
      const n = comp[q];
      const next = [...n.adj].sort((x, y) => num(x.port) - num(y.port) || String(x.e.run.r).localeCompare(String(y.e.run.r)));
      for (const { to } of next) { const m = nodes.get(to); if (!seen.has(to)) { seen.add(to); m.level = n.level + 1; comp.push(m); } }
    }
    comps.push(comp);
  }

  // ---- 3. rows: next to the neighbours already placed, never closer than ROW
  let top = 0;
  const placed = [];
  for (const comp of comps) {
    const levels = new Map();
    for (const n of comp) { if (!levels.has(n.level)) levels.set(n.level, []); levels.get(n.level).push(n); }
    for (const l of [...levels.keys()].sort((a, b) => a - b)) {
      let prev = -Infinity;
      for (const n of levels.get(l)) {
        const nb = n.adj.map((a) => nodes.get(a.to)).filter((m) => m.level < l && m.y !== undefined);
        const want = nb.length ? nb.reduce((s, m) => s + m.y, 0) / nb.length : top;
        n.y = Math.max(want, prev + ROW, l === 0 ? top : -Infinity);
        prev = n.y;
      }
    }
    const lo = Math.min(...comp.map((n) => n.y - n.h / 2)), hi = Math.max(...comp.map((n) => n.y + n.h / 2));
    const shift = top - lo;
    for (const n of comp) n.y += shift;
    top = hi + shift + 3 * ROW / 2;
    placed.push(...comp);
  }
  for (const n of placed) { n.cx = n.level * (BW + GAP) + BW / 2; }

  // ---- 4. the drawing
  const ents = [], P = (x, y) => [ox + x, oy - y];   // y runs down the page
  const tag = (e, extra) => ({ ...e, ...extra });
  for (const n of placed) {
    if (n.kind === 'j') { ents.push(tag(circle(...P(n.cx, n.y), n.w / 2), { sch: 'junction' })); continue; }
    const [cx, cy] = P(n.cx, n.y);
    ents.push(tag(poly([[cx - n.w / 2, cy - n.h / 2], [cx + n.w / 2, cy - n.h / 2], [cx + n.w / 2, cy + n.h / 2], [cx - n.w / 2, cy + n.h / 2]], true), { sch: 'node' }));
    const b = buildEquipment(n.item.key, n.item.p, 1), bw = b.box.maxX - b.box.minX || 1, bh = b.box.maxY - b.box.minY || 1;
    const sc = Math.min((n.w * 0.7) / bw, (n.h * 0.6) / bh);
    for (const e of placeEnts(b.ents, { x: cx - ((b.box.minX + b.box.maxX) / 2) * sc, y: cy - ((b.box.minY + b.box.maxY) / 2) * sc }, 0, sc)) ents.push(tag(e, { sch: 'node' }));
    ents.push(tag(text(cx, cy - n.h / 2 + 0.8 * H, H, n.item.tag || n.item.key), { sch: 'text' }));
    if (n.item.label) ents.push(tag(text(cx, cy + n.h / 2 - 0.8 * H, H * 0.7, n.item.label), { sch: 'text' }));
  }
  // sides by pair, lanes side by side
  const pairs = new Map();
  for (const e of edges) { const k = [e.a.id, e.b.id].sort().join('|'); if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(e); }
  const inl = new Map();
  for (const s of model.inline || []) if (SYMBOLS[s.sym]) { if (!inl.has(s.r)) inl.set(s.r, []); inl.get(s.r).push(s.sym); }
  for (const list of pairs.values()) {
    list.sort((p, q) => String(p.run.svc).localeCompare(String(q.run.svc)) || String(p.run.r).localeCompare(String(q.run.r)));
    list.forEach((e, i) => {
      let u = nodes.get(e.a.id), v = nodes.get(e.b.id);
      if (u.cx > v.cx) [u, v] = [v, u];
      const off = (i - (list.length - 1) / 2) * LANE, clamp = (n) => Math.max(-n.h * 0.4, Math.min(n.h * 0.4, off));
      let pts, label, ls;
      if (u.cx < v.cx) {
        const x0 = u.cx + u.w / 2, x1 = v.cx - v.w / 2, y0 = u.y + clamp(u), y1 = v.y + clamp(v), xm = (x0 + x1) / 2 + off * 0.5;
        pts = y0 === y1 ? [[x0, y0], [x1, y1]] : [[x0, y0], [xm, y0], [xm, y1], [x1, y1]];
        label = [(x0 + (pts.length === 2 ? x1 : xm)) / 2, y0 + 0.7 * H]; ls = [x0 + 1.5 * H, y0];
      } else {   // the same column: straight down from the upper to the lower item
        const up = u.y <= v.y ? u : v, dn = up === u ? v : u, x = up.cx + off, y0 = up.y + up.h / 2, y1 = dn.y - dn.h / 2;
        pts = [[x, y0], [x, y1]]; label = [x + 0.7 * H, (y0 + y1) / 2]; ls = [x, y0 + 1.5 * H];
      }
      const svc = e.run.svc || '';
      ents.push(tag(poly(pts.map(([x, y]) => P(x, y))), { svc, sch: 'run', r: e.run.r }));
      ents.push(tag(text(...P(label[0], label[1]), H * 0.8, [svc, e.run.size].filter(Boolean).join(' ')), { svc, sch: 'text' }));
      (inl.get(e.run.r) || []).forEach((sym, j) => {
        const at = pts.length === 2 && pts[0][0] === pts[1][0] ? { x: ls[0], y: ls[1] + j * 2.6 * H } : { x: ls[0] + j * 2.6 * H, y: ls[1] };
        const [sx, sy] = P(at.x, at.y);
        for (const s of placeEnts(SYMBOLS[sym].draw(), { x: sx, y: sy }, pts.length === 2 && pts[0][0] === pts[1][0] ? Math.PI / 2 : 0, H * 1.6)) ents.push(tag(s, { svc, sch: 'sym' }));
      });
    });
  }
  const bx = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const n of placed) { const [x, y] = P(n.cx, n.y); bx.minX = Math.min(bx.minX, x - n.w / 2); bx.maxX = Math.max(bx.maxX, x + n.w / 2); bx.minY = Math.min(bx.minY, y - n.h / 2); bx.maxY = Math.max(bx.maxY, y + n.h / 2); }
  return { ents, report: { nodes: placed.filter((n) => n.kind === 'eq').length, runs: drawn.size, components: comps.length, unconnected: { items: unconnectedItems, runs: loose }, box: Number.isFinite(bx.minX) ? bx : null } };
}
