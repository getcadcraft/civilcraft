/* SPDX-License-Identifier: Apache-2.0 */
/**
 * charts.js — small SVG pictures for the RF panel (0.12 EC.8): line chart, Smith chart, eye diagram, coverage map. Each takes the page's `document`, draws
 * from the data and returns an <svg>; nothing is smoothed. Text is set as text. Fonts are in viewBox units, so the page caps the width in CSS.
 */
const NS = 'http://www.w3.org/2000/svg';
export const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];
/** 1234.5 → "1.2345k"; four significant digits. */
export function eng(v, unit = '') {
  if (!Number.isFinite(v)) return String(v) + unit; if (v === 0) return '0' + unit;
  const sfx = ['f', 'p', 'n', 'u', 'm', '', 'k', 'M', 'G', 'T']; let i = Math.floor(Math.log10(Math.abs(v)) / 3); i = Math.max(-5, Math.min(4, i));
  const x = v / 10 ** (3 * i), s = Math.abs(x) >= 100 ? x.toFixed(1) : Math.abs(x) >= 10 ? x.toFixed(2) : x.toFixed(3);
  return s.replace(/\.?0+$/, '') + sfx[i + 5] + unit;
}
export function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo)) hi = lo + 1; const span = hi - lo, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag, step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag, out = [];
  for (let x = Math.ceil(lo / step - 1e-9) * step; x <= hi + step * 1e-9; x += step) out.push(Math.abs(x) < step * 1e-9 ? 0 : x);
  return out;
}
function svgOf(doc, W, H, label, cls) {
  const svg = doc.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', cls || 'rf-chart'); svg.setAttribute('role', 'img'); if (label) svg.setAttribute('aria-label', label);
  const add = (name, attrs, text) => { const e = doc.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; svg.append(e); return e; };
  return { svg, add };
}
const lineD = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');

/** lineChart(doc, { x, series: [{ name, y }], xlabel, ylabel, ymin?, ymax?, xunit?, label }) */
export function lineChart(doc, o) {
  const W = o.width || 460, H = o.height || 230, L = 50, R = 10, T = 12, B = 34, { svg, add } = svgOf(doc, W, H, o.label);
  const x0 = Math.min(...o.x), x1 = Math.max(...o.x); let y0 = o.ymin, y1 = o.ymax;
  if (y0 === undefined || y1 === undefined) { let lo = Infinity, hi = -Infinity; for (const s of o.series) for (const v of s.y) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } if (!Number.isFinite(lo)) { lo = 0; hi = 1; } if (hi - lo < 1e-12) { lo -= 0.5; hi += 0.5; } const p = (hi - lo) * 0.05; if (y0 === undefined) y0 = lo - p; if (y1 === undefined) y1 = hi + p; }
  const px = (v) => L + (W - L - R) * ((v - x0) / (x1 - x0 || 1)), py = (v) => T + (H - T - B) * (1 - (Math.min(y1, Math.max(y0, v)) - y0) / (y1 - y0));
  add('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.35' });
  for (const v of niceTicks(y0, y1, 5)) { add('line', { x1: L, x2: W - R, y1: py(v), y2: py(v), stroke: 'currentColor', 'stroke-opacity': '.12' }); add('text', { x: L - 4, y: py(v) + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' }, eng(v)); }
  for (const v of niceTicks(x0, x1, 6)) { add('line', { x1: px(v), x2: px(v), y1: T, y2: H - B, stroke: 'currentColor', 'stroke-opacity': '.12' }); add('text', { x: px(v), y: H - B + 12, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, eng(v)); }
  if (o.xlabel) add('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor' }, o.xlabel);
  if (o.ylabel) add('text', { x: 10, y: T + (H - T - B) / 2, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor', transform: `rotate(-90 10 ${T + (H - T - B) / 2})` }, o.ylabel);
  o.series.forEach((s, k) => {
    const pts = []; s.y.forEach((v, i) => { if (Number.isFinite(v)) pts.push([px(o.x[i]), py(v)]); });
    add('path', { d: lineD(pts), fill: 'none', stroke: s.color || COLORS[k % COLORS.length], 'stroke-width': 1.6, 'data-series': s.name });
    add('text', { x: L + 6 + k * 62, y: T + 11, 'font-size': 9, fill: s.color || COLORS[k % COLORS.length] }, s.name);
  });
  return svg;
}

/**
 * smithChart(doc, { traces: [{ name, pts: [[re, im]], color }], markers: [{ at: [re, im], label, color }], circles: [[cx, cy, r]], label })
 * Constant-r circles (0.2, 0.5, 1, 2, 5) and constant-x arcs (±0.2, ±0.5, ±1, ±2, ±5) clipped to the unit circle; the unit circle; the real axis.
 */
export function smithChart(doc, o) {
  const S = 220, W = 2 * S + 20, c = S + 10, { svg, add } = svgOf(doc, W, W, o.label, 'rf-chart rf-smith'), P = (re, im) => [c + re * S, c - im * S];
  const defs = doc.createElementNS(NS, 'defs'), clip = doc.createElementNS(NS, 'clipPath'); clip.setAttribute('id', 'rf-smith-clip'); const cc = doc.createElementNS(NS, 'circle'); cc.setAttribute('cx', c); cc.setAttribute('cy', c); cc.setAttribute('r', S); clip.append(cc); defs.append(clip); svg.append(defs);
  add('circle', { cx: c, cy: c, r: S, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.6' }); add('line', { x1: c - S, x2: c + S, y1: c, y2: c, stroke: 'currentColor', 'stroke-opacity': '.3' });
  const g = doc.createElementNS(NS, 'g'); g.setAttribute('clip-path', 'url(#rf-smith-clip)'); svg.append(g);
  const gadd = (name, attrs) => { const e = doc.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); g.append(e); return e; };
  for (const r of [0.2, 0.5, 1, 2, 5]) gadd('circle', { cx: c + (r / (1 + r)) * S, cy: c, r: S / (1 + r), fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.25' });
  for (const x of [0.2, 0.5, 1, 2, 5]) for (const sg of [1, -1]) gadd('circle', { cx: c + S, cy: c - (sg * S) / x, r: S / x, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.25' });
  for (const k of o.circles || []) add('circle', { cx: P(k[0], 0)[0], cy: c - k[1] * S, r: k[2] * S, fill: 'none', stroke: '#888', 'stroke-dasharray': '4 3' });
  (o.traces || []).forEach((t, i) => { const col = t.color || COLORS[i % COLORS.length]; add('path', { d: lineD(t.pts.map((p) => P(p[0], p[1]))), fill: 'none', stroke: col, 'stroke-width': 1.8, 'data-series': t.name }); if (t.name) add('text', { x: 14, y: 18 + i * 13, 'font-size': 11, fill: col }, t.name); });
  for (const m of o.markers || []) { const p = P(m.at[0], m.at[1]); add('circle', { cx: p[0], cy: p[1], r: 4, fill: m.color || '#dc2626' }); if (m.label) add('text', { x: p[0] + 6, y: p[1] - 6, 'font-size': 11, fill: m.color || '#dc2626' }, m.label); }
  return svg;
}

/** eyeChart(doc, { traces: number[][] (two UI each), swing, ui, label, limit }) — the traces overlaid with some transparency, the level lines and the UI ticks. */
export function eyeChart(doc, o) {
  const W = 460, H = 230, L = 36, R = 8, T = 10, B = 26, { svg, add } = svgOf(doc, W, H, o.label, 'rf-chart rf-eye');
  const n = o.traces[0].length; let lo = Infinity, hi = -Infinity; for (const t of o.traces) for (const v of t) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const p = (hi - lo) * 0.08 || 0.1; lo -= p; hi += p;
  const px = (j) => L + ((W - L - R) * j) / (n - 1), py = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  add('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.35' });
  for (const v of niceTicks(lo, hi, 5)) { add('line', { x1: L, x2: W - R, y1: py(v), y2: py(v), stroke: 'currentColor', 'stroke-opacity': '.12' }); add('text', { x: L - 4, y: py(v) + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' }, eng(v)); }
  for (const j of [0, (n - 1) / 2, n - 1]) add('line', { x1: px(j), x2: px(j), y1: T, y2: H - B, stroke: 'currentColor', 'stroke-opacity': '.2' });
  if (o.xlabel) add('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor' }, o.xlabel);
  const step = Math.max(1, Math.floor(o.traces.length / 127));
  for (let k = 0; k < o.traces.length; k += step) add('path', { d: lineD(o.traces[k].map((v, j) => [px(j), py(v)])), fill: 'none', stroke: '#2563eb', 'stroke-width': 0.8, 'stroke-opacity': '.28' });
  return svg;
}

/** coverageMap(doc, { x, y, grid, walls, txs, bounds, lo, hi, thresholdDbm, rays, probe, label }) — cells coloured by power (dBm), walls as lines, transmitters as squares. y up. */
export function coverageMap(doc, o) {
  const [bx0, by0, bx1, by1] = o.bounds, k = Math.min(420 / (bx1 - bx0), 280 / (by1 - by0)), W = (bx1 - bx0) * k + 20, H = (by1 - by0) * k + 20;
  const { svg, add } = svgOf(doc, W, H, o.label, 'rf-chart rf-map'), X = (x) => 10 + (x - bx0) * k, Y = (y) => 10 + (by1 - y) * k;
  const lo = o.lo, hi = o.hi, color = (v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))), h = 240 - 240 * t; return `hsl(${h.toFixed(0)} 75% 52%)`; };
  const dx = (bx1 - bx0) / o.x.length, dy = (by1 - by0) / o.y.length;
  o.y.forEach((yy, j) => o.x.forEach((xx, i) => { const v = o.grid[j][i]; add('rect', { x: X(xx - dx / 2), y: Y(yy + dy / 2), width: dx * k + 0.4, height: dy * k + 0.4, fill: color(v), 'fill-opacity': v >= o.thresholdDbm ? '0.9' : '0.45', 'data-dbm': v.toFixed(1) }); }));
  for (const w of o.walls) add('line', { x1: X(w.a[0]), y1: Y(w.a[1]), x2: X(w.b[0]), y2: Y(w.b[1]), stroke: '#111', 'stroke-width': 1.6 });
  for (const r of o.rays || []) add('path', { d: lineD(r.points.map((p) => [X(p[0]), Y(p[1])])), fill: 'none', stroke: r.order === 0 ? '#fff' : '#fde047', 'stroke-width': 1.2, 'stroke-dasharray': r.order === 0 ? '' : '3 2' });
  for (const t of o.txs) add('rect', { x: X(t.x) - 4, y: Y(t.y) - 4, width: 8, height: 8, fill: '#111', stroke: '#fff', 'stroke-width': 1.5 });
  if (o.probe) add('circle', { cx: X(o.probe[0]), cy: Y(o.probe[1]), r: 4, fill: '#fff', stroke: '#111', 'stroke-width': 1.5 });
  svg.__map = { X, Y, k, bounds: o.bounds }; return svg;
}
export const colourBar = (doc, lo, hi) => { const { svg, add } = svgOf(doc, 460, 34, null, 'rf-chart rf-bar'); for (let i = 0; i < 100; i++) add('rect', { x: 20 + i * 4, y: 4, width: 4.2, height: 10, fill: `hsl(${(240 - 2.4 * i).toFixed(0)} 75% 52%)` }); add('text', { x: 20, y: 28, 'font-size': 10, fill: 'currentColor' }, eng(lo)); add('text', { x: 420, y: 28, 'font-size': 10, 'text-anchor': 'end', fill: 'currentColor' }, eng(hi)); return svg; };
