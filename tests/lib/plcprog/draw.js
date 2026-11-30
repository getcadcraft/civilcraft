/* SPDX-License-Identifier: Apache-2.0 */
/**
 * draw.js — ladder rungs and function block diagrams as plain drawing entities (0.12 EC.18), the same neutral shape the Pool generator uses:
 *   {type: 'line', a, b, layer} · {type: 'poly', pts, closed, layer} · {type: 'text', at, h, s, ha, layer}
 * The panel shows them as a picture and a host draws them as real entities (CadCraft: lines, polylines and text on PLC- layers).
 * Units are drawing units of our own (one contact cell is 40 wide, 30 high); y grows upward, the first rung is at the top (y = 0 downward).
 * DOM-free; imports only lib/plc's layout helper.
 */
import { fbdLayout } from '../plc/fbd.js';

export const LAYERS = { 'PLC-WIRE': { color: 7 }, 'PLC-SYMBOL': { color: 4 }, 'PLC-TEXT': { color: 2 }, 'PLC-RAIL': { color: 1 } };
const CW = 44, RH = 30, TH = 4.2;
const line = (a, b, layer = 'PLC-WIRE') => ({ type: 'line', a, b, layer });
const text = (at, s, ha = 'center', h = TH, layer = 'PLC-TEXT') => ({ type: 'text', at, h, s: String(s), ha, layer });
const rect = (x, y, w, h, layer = 'PLC-SYMBOL') => ({ type: 'poly', pts: [[x, y], [x + w, y], [x + w, y - h], [x, y - h]], closed: true, layer });

/** One rung → {ents, height}. Each element sits in a cell: column = how far it is from the left rail, row = its branch. */
function rungEnts(r, y0, number) {
  const byId = new Map(r.nodes.map((n) => [n.id, n])), depth = new Map(), ents = [];
  const ins = (n) => [...(n.in || []), ...Object.values(n.ins || {}).flat()];
  const d = (id, seen = new Set()) => { if (depth.has(id)) return depth.get(id); if (seen.has(id)) return 0; seen.add(id); const n = byId.get(id); const v = !n || n.t === 'left' ? 0 : 1 + Math.max(0, ...ins(n).map((x) => d(x, seen))); depth.set(id, v); return v; };
  let last = 1; for (const n of r.nodes) if (n.t === 'contact' || n.t === 'box') last = Math.max(last, d(n.id));
  const coilCol = last + 1, railX = (coilCol + 1) * CW;
  const used = new Map(), row = new Map(), free = (c, from) => { let k = from; while ((used.get(c) || new Set()).has(k)) k++; if (!used.has(c)) used.set(c, new Set()); used.get(c).add(k); return k; };
  for (const n of r.nodes) {
    if (n.t === 'left' || n.t === 'right') continue;
    const c = n.t === 'coil' ? coilCol : d(n.id), from = Math.min(...(n.in || []).map((x) => (row.has(x) ? row.get(x) : 0)), Infinity);
    const k = free(c, Number.isFinite(from) ? from : 0); row.set(n.id, k);
    if (n.t === 'box') { const h = 1 + Object.keys(n.args || {}).length + Object.keys(n.ins || {}).length; for (let q = 1; q < Math.ceil(h * 0.5); q++) free(c, k + q); }
  }
  const rows = 1 + Math.max(0, ...row.values(), ...[...used.values()].map((s) => Math.max(...s)));
  const cy = (id) => y0 - (row.get(id) || 0) * RH - RH / 2, cx = (n) => (n.t === 'coil' ? coilCol : d(n.id)) * CW;
  const outX = (id) => { const n = byId.get(id); return !n || n.t === 'left' ? 0 : cx(n) + CW * 0.75; };
  const wire = (fromId, x, y) => {   // orthogonal: out of the source, along, then up or down next to the target
    const fx = outX(fromId), fy = byId.get(fromId) && byId.get(fromId).t !== 'left' ? cy(fromId) : y, mx = x - CW * 0.12;
    if (Math.abs(fy - y) < 1e-9) ents.push(line([fx, fy], [x, y]));
    else ents.push(line([fx, fy], [mx, fy]), line([mx, fy], [mx, y]), line([mx, y], [x, y]));
  };
  for (const n of r.nodes) {
    if (n.t === 'left' || n.t === 'right') continue;
    const x = cx(n), y = cy(n.id), a = x + CW * 0.25, b = x + CW * 0.75, m = (a + b) / 2;
    for (const s of n.in || []) wire(s, a, y);
    if (n.t === 'contact') {
      ents.push(line([a, y], [m - 3, y]), line([m + 3, y], [b, y]), line([m - 3, y + 6], [m - 3, y - 6], 'PLC-SYMBOL'), line([m + 3, y + 6], [m + 3, y - 6], 'PLC-SYMBOL'), text([m, y + 9], n.var));
      if (n.kind === 'NC') ents.push(line([m - 5, y - 6], [m + 5, y + 6], 'PLC-SYMBOL'));
      if (n.kind === 'P' || n.kind === 'N') ents.push(text([m, y - 1.6], n.kind, 'center', 3.4, 'PLC-SYMBOL'));
    } else if (n.t === 'coil') {
      const arc = (s) => ({ type: 'poly', pts: [[m + s * 3, y + 6], [m + s * 5.5, y + 3], [m + s * 6.5, y], [m + s * 5.5, y - 3], [m + s * 3, y - 6]], closed: false, layer: 'PLC-SYMBOL' });
      ents.push(line([a, y], [m - 6.5, y]), line([m + 6.5, y], [railX, y]), arc(-1), arc(1), text([m, y + 9], n.var));
      const mark = { neg: '/', set: 'S', reset: 'R' }[n.kind]; if (mark) ents.push(text([m, y - 1.6], mark, 'center', 3.4, 'PLC-SYMBOL'));
    } else {
      const lines = [n.pin, ...Object.keys(n.ins || {}), ...Object.keys(n.args || {})], h = Math.max(RH * 0.8, lines.length * 7 + 12), top = y + 9;
      ents.push(rect(a, top, b - a, h), text([m, top + 2.2], n.inst), text([m, top - 5.5], n.fb, 'center', 3.6, 'PLC-SYMBOL'), text([b - 1.5, y - 1.6], n.out, 'right', 3));
      lines.forEach((p, i) => {
        const py = y - i * 7;
        ents.push(text([a + 1.5, py - 1.6], p, 'left', 3));
        if (n.args && p in n.args && i > 0) ents.push(text([a - 1.5, py - 1.6], n.args[p], 'right', 3));
        if (n.ins && p in n.ins) for (const s of n.ins[p]) wire(s, a, py);
      });
    }
  }
  const bottom = y0 - rows * RH;
  ents.push(line([0, y0], [0, bottom], 'PLC-RAIL'), line([railX, y0], [railX, bottom], 'PLC-RAIL'), text([-3, y0 - RH / 2 - 1.6], String(number), 'right', 3.4));
  if (r.comment) ents.push(text([4, y0 + 1.5], r.comment, 'left', 3.2));
  return { ents, height: rows * RH, width: railX };
}

export function ladderEnts(body) {
  const ents = []; let y = 0;
  (body.rungs || []).forEach((r, i) => { const g = rungEnts(r, y - (r.comment ? 6 : 0), i + 1); ents.push(...g.ents); y -= g.height + (r.comment ? 6 : 2) + 4; });
  return ents;
}

const BW = 46, GAP = 34, PH = 9;
export function fbdEnts(body) {
  const lay = fbdLayout(body), byId = new Map(body.nodes.map((n) => [n.id, n])), ents = [];
  const X = (n) => lay.pos.get(n.id).col * (BW + GAP), Y = (n) => -lay.pos.get(n.id).row * PH * 1.25;
  const outPt = (n, pin) => (n.t === 'in' ? [X(n) + BW, Y(n) - PH / 2] : [X(n) + BW, Y(n) - PH * 1.5 - PH * Math.max(0, n.outs ? n.outs.indexOf(pin) : 0)]);
  for (const n of body.nodes) {   // which output pins of a function block are read
    if (n.t !== 'block' || !n.inst) continue;
    const s = new Set(); for (const m of body.nodes) { if (m.t === 'block') for (const c of m.inputs || []) if (c.ref === n.id && c.out) s.add(c.out); if (m.t === 'out' && m.in && m.in.ref === n.id && m.in.pin) s.add(m.in.pin); }
    n.outs = [...s];
  }
  const wire = (c, pin, to) => {
    const s = byId.get(c.ref); if (!s) return;
    const a = outPt(s, pin), mx = to[0] - GAP * 0.35;
    ents.push(line(a, [mx, a[1]]), line([mx, a[1]], [mx, to[1]]), line([mx, to[1]], to));
    if (c.negated) ents.push({ type: 'poly', pts: [[to[0] - 3, to[1] + 1.5], [to[0], to[1] + 1.5], [to[0], to[1] - 1.5], [to[0] - 3, to[1] - 1.5]], closed: true, layer: 'PLC-SYMBOL' });
  };
  for (const n of body.nodes) {
    const x = X(n), y = Y(n);
    if (n.t === 'in') ents.push(text([x + BW - 2, y - PH / 2 - 1.6], n.expr, 'right'));
    else if (n.t === 'out') { ents.push(text([x + 2, y - PH / 2 - 1.6], n.var, 'left')); if (n.in) wire(n.in, n.in.pin, [x, y - PH / 2]); }
    else {
      const rowsN = Math.max((n.inputs || []).length, (n.outs || []).length, 1), h = PH * (rowsN + 1);
      ents.push(rect(x, y, BW, h), text([x + BW / 2, y - PH * 0.5 - 1.6], n.type, 'center', 3.8, 'PLC-SYMBOL'));
      if (n.inst) ents.push(text([x + BW / 2, y + 1.8], n.inst));
      (n.inputs || []).forEach((c, i) => { const py = y - PH * 1.5 - PH * i; ents.push(text([x + 1.5, py - 1.4], c.pin, 'left', 3)); wire(c, c.out, [x, py]); });
      (n.outs || []).forEach((o, i) => ents.push(text([x + BW - 1.5, y - PH * 1.5 - PH * i - 1.4], o, 'right', 3)));
    }
  }
  for (const n of body.nodes) delete n.outs;
  return ents;
}

/** [minX, minY, maxX, maxY] of a list of entities. */
export function extent(ents) {
  const b = [Infinity, Infinity, -Infinity, -Infinity], p = (q) => { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); };
  for (const e of ents) { if (e.type === 'line') { p(e.a); p(e.b); } else if (e.type === 'poly') e.pts.forEach(p); else { p([e.at[0] - e.s.length * e.h * 0.35, e.at[1]]); p([e.at[0] + e.s.length * e.h * 0.35, e.at[1] + e.h]); } }
  return Number.isFinite(b[0]) ? b : [0, 0, 1, 1];
}
