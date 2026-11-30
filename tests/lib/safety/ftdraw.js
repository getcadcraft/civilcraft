/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ftdraw.js — a fault tree as a drawing (0.12 EC.22). DOM-free: it returns neutral entities a panel turns into a picture and a host into
 * its own drawing objects (lines, polylines and text on SAFETY-* layers), in millimetres with y up.
 *
 * Layout: the leaves are set out left to right in the order of the table, every gate sits over the middle of what is under it, one row per
 * level. Symbols are the usual ones: a box with the description, under it the gate (OR: a curved shield, AND: a flat-bottomed dome, k of n:
 * the OR shape with "k/n") or, for a basic event, a circle. A basic event that appears in more than one place is the same event: it is drawn
 * each time and marked with a small triangle.
 */
export const LAYERS = { 'SAFETY-FT-BOX': { color: 7 }, 'SAFETY-FT-GATE': { color: 5 }, 'SAFETY-FT-EVENT': { color: 3 }, 'SAFETY-FT-LINE': { color: 8 }, 'SAFETY-FT-TEXT': { color: 7 } };
const BW = 46, BH = 16, GAP_X = 10, GH = 12, ROW = 52, TXT = 2.6;

const arc = (cx, cy, r, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
/** Break a text into at most `lines` lines of about `width` characters. */
export function wrap(text, width = 24, lines = 3) {
  const words = String(text || '').split(/\s+/).filter(Boolean), out = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > width && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].slice(0, width - 1) + '…'; }
  return out.map((l) => (l.length > width + 6 ? l.slice(0, width + 5) + '…' : l));
}

/**
 * tree = { nodes: [{ id, parent, type, k, event, text }], events: [{ id, text }] }; opts.values = { nodeId or eventId: text } printed under a node
 * (a probability). → { ents, width, height, nodes: [{ id, x, y }] }
 */
export function drawTree(tree, opts = {}) {
  const byId = new Map(tree.nodes.map((n) => [n.id, n])), kids = new Map(), evText = new Map((tree.events || []).map((e) => [e.id, e.text]));
  const roots = tree.nodes.filter((n) => !n.parent || !byId.has(n.parent));
  for (const n of tree.nodes) if (n.parent && byId.has(n.parent)) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  const ents = [], placed = [], count = new Map();
  for (const n of tree.nodes) if (n.type === 'event' && n.event) count.set(n.event, (count.get(n.event) || 0) + 1);
  if (!roots.length) return { ents, width: 0, height: 0, nodes: placed };
  let nextX = 0, maxDepth = 0; const pos = new Map(), seen = new Set();
  const place = (n, depth) => {
    if (seen.has(n.id)) return null; seen.add(n.id);
    maxDepth = Math.max(maxDepth, depth);
    const cs = n.type === 'event' ? [] : (kids.get(n.id) || []).map((c) => place(c, depth + 1)).filter(Boolean);
    let x;
    if (!cs.length) { x = nextX + BW / 2; nextX += BW + GAP_X; } else x = (cs[0].x + cs[cs.length - 1].x) / 2;
    const p = { id: n.id, x, y: -depth * ROW, node: n, kids: cs }; pos.set(n.id, p); return p;
  };
  const top = place(roots[0], 0);
  const text = (s, x, y, h = TXT, layer = 'SAFETY-FT-TEXT') => ents.push({ type: 'text', layer, at: [x, y], h, s: String(s), ha: 'center' });
  const emit = (p) => {
    const n = p.node, x = p.x, y = p.y, isEv = n.type === 'event';
    ents.push({ type: 'poly', layer: 'SAFETY-FT-BOX', closed: true, pts: [[x - BW / 2, y], [x + BW / 2, y], [x + BW / 2, y - BH], [x - BW / 2, y - BH]] });
    const label = wrap(n.text || (isEv ? evText.get(n.event) : '') || n.id), lh = TXT * 1.5, y0 = y - BH / 2 + ((label.length - 1) * lh) / 2;
    label.forEach((l, i) => text(l, x, y0 - i * lh));
    text(isEv ? n.event || n.id : n.id, x - BW / 2 + 1.2, y + 1.6, TXT * 0.85); ents[ents.length - 1].ha = 'left';
    const gy = y - BH - 3;   // top of the symbol
    ents.push({ type: 'line', layer: 'SAFETY-FT-LINE', a: [x, y - BH], b: [x, gy] });
    if (isEv) {
      const r = GH / 2;
      ents.push({ type: 'poly', layer: 'SAFETY-FT-EVENT', closed: true, pts: arc(x, gy - r, r, 0, 2 * Math.PI, 28).slice(0, -1) });
      if ((count.get(n.event) || 0) > 1) ents.push({ type: 'poly', layer: 'SAFETY-FT-EVENT', closed: true, pts: [[x + r + 1.5, gy - GH], [x + r + 6.5, gy - GH], [x + r + 4, gy - GH + 4.3]] });
      if (opts.values && opts.values[n.event] !== undefined) text(opts.values[n.event], x, gy - GH - 4.2, TXT * 0.9, 'SAFETY-FT-TEXT');
    } else {
      const w = GH * 0.95, b = gy - GH;
      if (n.type === 'and') ents.push({ type: 'poly', layer: 'SAFETY-FT-GATE', closed: true, pts: [[x - w / 2, b], [x - w / 2, gy - w / 2], ...arc(x, gy - w / 2, w / 2, Math.PI, 0, 14).slice(1, -1), [x + w / 2, gy - w / 2], [x + w / 2, b]] });
      else ents.push({ type: 'poly', layer: 'SAFETY-FT-GATE', closed: true, pts: [[x - w / 2, b], ...arc(x + w * 0.35, b, w * 0.85, Math.PI, Math.PI - 0.94, 6).slice(1), [x, gy], ...arc(x - w * 0.35, b, w * 0.85, 0.94, 0, 6).slice(0, -1), [x + w / 2, b], ...arc(x, b - w * 0.55, w * 0.75, Math.PI / 2 - 0.73, Math.PI / 2 + 0.73, 6).slice(1, -1)] });
      text(n.type === 'and' ? 'AND' : n.type === 'or' ? 'OR' : (n.k || 1) + '/' + p.kids.length, x, gy - GH * 0.62, TXT * 0.8, 'SAFETY-FT-GATE');
      if (opts.values && opts.values[n.id] !== undefined) { text(opts.values[n.id], x + BW / 2 - 1.2, y + 1.6, TXT * 0.85); ents[ents.length - 1].ha = 'right'; }
      if (p.kids.length) {
        const busY = b - (ROW - BH - 3 - GH) / 2;
        ents.push({ type: 'line', layer: 'SAFETY-FT-LINE', a: [x, b], b: [x, busY] });
        ents.push({ type: 'line', layer: 'SAFETY-FT-LINE', a: [p.kids[0].x, busY], b: [p.kids[p.kids.length - 1].x, busY] });
        for (const c of p.kids) { ents.push({ type: 'line', layer: 'SAFETY-FT-LINE', a: [c.x, busY], b: [c.x, c.y] }); emit(c); }
      }
    }
    placed.push({ id: n.id, x, y });
  };
  emit(top);
  return { ents, width: Math.max(BW, nextX - GAP_X), height: maxDepth * ROW + BH + GH + 12, nodes: placed };
}
/** [minX, minY, maxX, maxY] of a list of entities. */
export function extent(ents) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const put = (p) => { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; };
  for (const e of ents) { if (e.type === 'poly') e.pts.forEach(put); else if (e.type === 'line') { put(e.a); put(e.b); } else if (e.type === 'text') put(e.at); }
  return Number.isFinite(a) ? [a, b, c, d] : [0, 0, 1, 1];
}
