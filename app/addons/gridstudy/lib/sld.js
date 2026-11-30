/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sld.js — the single-line drawing of a Grid study network as neutral entities (0.12 EC.11; DOM-free): the panel shows them as a picture and
 * a host adapter turns them into its own drawing objects (CadCraft: lines, polylines, circles and text on GRID- layers).
 * Units: millimetres on paper at 1:1, y up. Symbols are plain and generic (a bar for a bus, two rings for a transformer, a ring with G for a
 * machine, a hatched square for a network feeder, an arrow for a load): they follow no one symbol standard and the listing says so.
 *
 *   layout(net) → Map bus id → { x, y, w, slots }       buses in rows by their distance from the slack bus, unless every bus carries its own x, y
 *   sldEnts(net, { lf?, faults?, words? }) → [{ type: 'line' | 'poly' | 'circle' | 'text', layer, … }]      extent(ents) → [x0, y0, x1, y1]
 */
export const LAYERS = {
  'GRID-BUS': { color: 7, lw: 0.7 }, 'GRID-LINE': { color: 5 }, 'GRID-TRAFO': { color: 6 }, 'GRID-GEN': { color: 3 }, 'GRID-LOAD': { color: 1 },
  'GRID-TEXT': { color: 7 }, 'GRID-RESULT': { color: 4 }, 'GRID-FAULT': { color: 1 },
};
const GAP = 64, DY = 42, TXT = 2.5;   // GAP: room between two bars of a row for one bus's name and its neighbour's result

export function layout(net) {
  const pos = new Map(), live = (net.branches || []).filter((l) => !l.off), deg = new Map(net.buses.map((b) => [b.id, 0]));
  for (const l of live) { if (deg.has(l.from)) deg.set(l.from, deg.get(l.from) + 1); if (deg.has(l.to)) deg.set(l.to, deg.get(l.to) + 1); }
  for (const g of net.gens || []) if (deg.has(g.bus)) deg.set(g.bus, deg.get(g.bus) + 1);
  for (const b of net.buses) if (b.Pd || b.Qd) deg.set(b.id, deg.get(b.id) + 1);
  const width = (id) => Math.max(18, 7 * (deg.get(id) + 1));
  if (net.buses.length && net.buses.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))) { for (const b of net.buses) pos.set(b.id, { x: b.x, y: b.y, w: width(b.id) }); return pos; }
  const adj = new Map(net.buses.map((b) => [b.id, []]));
  for (const l of live) if (adj.has(l.from) && adj.has(l.to)) { adj.get(l.from).push(l.to); adj.get(l.to).push(l.from); }
  const rank = new Map(), order = [];
  const starts = [...net.buses.filter((b) => b.type === 'slack'), ...net.buses];
  for (const s of starts) { if (rank.has(s.id)) continue; rank.set(s.id, order.length ? Math.max(...rank.values()) + 1 : 0); const q = [s.id]; while (q.length) { const u = q.shift(); order.push(u); for (const v of adj.get(u)) if (!rank.has(v)) { rank.set(v, rank.get(u) + 1); q.push(v); } } }
  const rows = []; for (const id of order) (rows[rank.get(id)] ||= []).push(id);
  const xOf = new Map();
  rows.forEach((row, r) => {
    if (r > 0) { const bary = (id) => { const up = adj.get(id).filter((v) => rank.get(v) < r && xOf.has(v)); return up.length ? up.reduce((a, v) => a + xOf.get(v), 0) / up.length : 0; }; row.sort((a, b) => bary(a) - bary(b)); }
    let x = 0; const xs = []; for (const id of row) { const w = width(id); xs.push(x + w / 2); x += w + GAP; }
    const shift = -(x - GAP) / 2; row.forEach((id, i) => { xOf.set(id, xs[i] + shift); pos.set(id, { x: xs[i] + shift, y: -r * DY, w: width(id) }); });
  });
  return pos;
}

const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');

export function sldEnts(net, { lf = null, faults = null, words = {} } = {}) {
  const pos = layout(net), ents = [], W = { load: 'Load', ...words };
  const live = (net.branches || []).filter((l) => !l.off && pos.has(l.from) && pos.has(l.to));
  // what attaches to each bus, sorted by where the other end is, so that lines cross less
  const att = new Map(net.buses.map((b) => [b.id, []]));
  for (const l of live) { const a = pos.get(l.from), b = pos.get(l.to); att.get(l.from).push({ kind: 'br', l, end: 'from', key: b.x - a.x, up: b.y > a.y }); att.get(l.to).push({ kind: 'br', l, end: 'to', key: a.x - b.x, up: a.y > b.y }); }
  for (const g of net.gens || []) if (att.has(g.bus)) att.get(g.bus).push({ kind: 'gen', g, key: -1e9 });
  for (const b of net.buses) if (b.Pd || b.Qd) att.get(b.id).push({ kind: 'load', b, key: 1e9 });
  const slot = new Map();
  for (const b of net.buses) {
    const p = pos.get(b.id), list = att.get(b.id).sort((x, y) => x.key - y.key), n = list.length;
    list.forEach((a, i) => { const x = p.x - p.w / 2 + p.w * (i + 1) / (n + 1); if (a.kind === 'br') slot.set(a.l.id + '|' + a.end, x); else a.x = x; });
    ents.push({ type: 'poly', layer: 'GRID-BUS', pts: [[p.x - p.w / 2, p.y], [p.x + p.w / 2, p.y]], closed: false, bus: b.id });
    ents.push({ type: 'text', layer: 'GRID-TEXT', at: [p.x - p.w / 2 - 1.5, p.y + 1.2], h: TXT, s: String(b.name || b.id) === String(b.id) ? String(b.id) : b.id + ' ' + b.name, ha: 'right' });
    if (b.kV > 0) ents.push({ type: 'text', layer: 'GRID-TEXT', at: [p.x - p.w / 2 - 1.5, p.y - 2.6], h: TXT * 0.8, s: b.kV + ' kV', ha: 'right' });
    const r = lf && lf.ok ? lf.buses.find((x) => x.id === b.id) : null;
    if (r) ents.push({ type: 'text', layer: 'GRID-RESULT', at: [p.x + p.w / 2 + 1.5, p.y + 1.2], h: TXT * 0.8, s: fmt(r.V, 3) + ' pu  ' + fmt(r.theta, 2) + '°', ha: 'left' });
    const f = faults ? faults.rows.find((x) => x.bus === b.id && x.type === '3ph' && !x.none) : null;
    if (f) ents.push({ type: 'text', layer: 'GRID-FAULT', at: [p.x + p.w / 2 + 1.5, p.y - 2.6], h: TXT * 0.8, s: 'Ik" ' + fmt(f.Ik, 2) + (f.pu ? ' pu' : ' kA'), ha: 'left' });
    for (const a of list) {
      if (a.kind === 'gen') {
        const top = p.y + 9, feeder = a.g.kind === 'feeder';
        ents.push({ type: 'line', layer: 'GRID-GEN', a: [a.x, p.y], b: [a.x, top - 3.2] });
        if (feeder) { ents.push({ type: 'poly', layer: 'GRID-GEN', pts: [[a.x - 3.2, top - 3.2], [a.x + 3.2, top - 3.2], [a.x + 3.2, top + 3.2], [a.x - 3.2, top + 3.2]], closed: true }); ents.push({ type: 'line', layer: 'GRID-GEN', a: [a.x - 3.2, top - 3.2], b: [a.x + 3.2, top + 3.2] }); ents.push({ type: 'line', layer: 'GRID-GEN', a: [a.x - 3.2, top + 3.2], b: [a.x + 3.2, top - 3.2] }); }
        else { ents.push({ type: 'circle', layer: 'GRID-GEN', c: [a.x, top], r: 3.2 }); ents.push({ type: 'text', layer: 'GRID-GEN', at: [a.x, top], h: TXT, s: 'G', ha: 'center' }); }
        ents.push({ type: 'text', layer: 'GRID-TEXT', at: [a.x, top + 5.4], h: TXT * 0.8, s: String(a.g.id), ha: 'center' });
      } else if (a.kind === 'load') {
        const y1 = p.y - 7;
        ents.push({ type: 'line', layer: 'GRID-LOAD', a: [a.x, p.y], b: [a.x, y1] });
        ents.push({ type: 'poly', layer: 'GRID-LOAD', pts: [[a.x - 1.6, y1], [a.x + 1.6, y1], [a.x, y1 - 3]], closed: true });
        ents.push({ type: 'text', layer: 'GRID-TEXT', at: [a.x, y1 - 5.6], h: TXT * 0.7, s: fmt(b.Pd, 1) + ' MW ' + fmt(b.Qd, 1) + ' MVAr', ha: 'center' });
      }
    }
  }
  let same = 0;
  for (const l of live) {
    const a = pos.get(l.from), b = pos.get(l.to), xa = slot.get(l.id + '|from'), xb = slot.get(l.id + '|to'), layer = l.kind === 'transformer' ? 'GRID-TRAFO' : 'GRID-LINE';
    let pts;
    if (Math.abs(a.y - b.y) < 1e-6) { const d = 9 + 3 * (same++ % 4); pts = [[xa, a.y], [xa, a.y - d], [xb, b.y - d], [xb, b.y]]; }
    else { const s = b.y < a.y ? -1 : 1, st = 6; pts = [[xa, a.y], [xa, a.y + s * st], [xb, b.y - s * st], [xb, b.y]]; }
    const p1 = pts[1], p2 = pts[2], len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1, ux = (p2[0] - p1[0]) / len, uy = (p2[1] - p1[1]) / len, mid = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
    if (l.kind === 'transformer' && len > 9) {
      const r = 2.6, c1 = [mid[0] - ux * r * 0.6, mid[1] - uy * r * 0.6], c2 = [mid[0] + ux * r * 0.6, mid[1] + uy * r * 0.6];
      ents.push({ type: 'poly', layer, pts: [pts[0], p1, [c1[0] - ux * r, c1[1] - uy * r]], closed: false, branch: l.id });
      ents.push({ type: 'circle', layer, c: c1, r }, { type: 'circle', layer, c: c2, r });
      ents.push({ type: 'poly', layer, pts: [[c2[0] + ux * r, c2[1] + uy * r], p2, pts[3]], closed: false, branch: l.id });
    } else ents.push({ type: 'poly', layer, pts, closed: false, branch: l.id });
    ents.push({ type: 'text', layer: 'GRID-TEXT', at: [mid[0] + 1.5, mid[1] + 1.5 + (l.kind === 'transformer' ? 3 : 0)], h: TXT * 0.7, s: String(l.id), ha: 'left' });
    const r = lf && lf.ok ? lf.branches.find((x) => x.id === l.id) : null;
    if (r) ents.push({ type: 'text', layer: 'GRID-RESULT', at: [mid[0] + 1.5, mid[1] - 1.8 - (l.kind === 'transformer' ? 3 : 0)], h: TXT * 0.7, s: fmt(r.Pf, 1) + ' MW  ' + fmt(r.Qf, 1) + ' MVAr', ha: 'left' });
  }
  return ents;
}

export function extent(ents) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (p, pad = 0) => { x0 = Math.min(x0, p[0] - pad); y0 = Math.min(y0, p[1] - pad); x1 = Math.max(x1, p[0] + pad); y1 = Math.max(y1, p[1] + pad); };
  for (const e of ents) { if (e.type === 'line') { take(e.a); take(e.b); } else if (e.type === 'poly') e.pts.forEach((p) => take(p)); else if (e.type === 'circle') take(e.c, e.r); else if (e.type === 'text') { const w = e.s.length * e.h * 0.6; take([e.at[0] - (e.ha === 'left' ? 0 : e.ha === 'right' ? w : w / 2), e.at[1] - e.h]); take([e.at[0] + (e.ha === 'right' ? 0 : e.ha === 'left' ? w : w / 2), e.at[1] + e.h]); } }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 1, 1];
}
