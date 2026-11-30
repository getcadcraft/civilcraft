/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plot.js — a small line plot in SVG for the Block diagram panel (0.12 EC.14). The only drawing code of the panel's charts; no library.
 *   plot({ series: [{ x, y, label, dash }], marks: [{ x, y, shape: 'x' | 'o', label }], xLog, equal, xLabel, yLabel, height }) → <svg>
 * `equal` keeps one unit the same length on both axes (Nyquist and root-locus plots). Text takes the page's colour; series colours are fixed
 * and told apart by the legend as well, never by colour alone. Values that are not finite break the line.
 */
const NS = 'http://www.w3.org/2000/svg';
const sv = (name, attrs = {}, text = null) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== null) n.textContent = text; return n; };
export const COLORS = ['#2f7ed8', '#d9534f', '#2e9e5b', '#b0489b', '#c58a00', '#17a2b8'];
const DASH = ['', '6 3', '2 3', '8 3 2 3'];

function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d / 2; hi += d / 2; }
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
export const short = (v) => { if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–'; const a = Math.abs(v); if (a === 0) return '0'; const s = a >= 1e5 || a < 1e-3 ? v.toExponential(2).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(v.toPrecision(4))); return s.replace('-', '−'); };

export function plot(o) {
  const W = 360, H = o.height || 190, L = 46, R = 8, T = o.series.filter((s) => s.label).length > 1 || o.title ? 20 : 8, Bm = 30;
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bd-plot', role: 'img', 'aria-label': o.title || o.yLabel || '' });
  const fx = (v) => (o.xLog ? Math.log10(v) : v);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const see = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } };
  for (const s of o.series) for (let i = 0; i < s.x.length; i++) see(fx(s.x[i]), s.y[i]);
  for (const m of o.marks || []) see(fx(m.x), m.y);
  if (o.yMin !== undefined) y0 = Math.max(y0, o.yMin);
  if (o.yMax !== undefined) y1 = Math.min(y1, o.yMax);
  if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (y1 - y0 < 1e-12 * Math.max(1, Math.abs(y0))) { const d = Math.abs(y0) * 0.1 || 1; y0 -= d; y1 += d; } else { const p = (y1 - y0) * 0.06; y0 -= p; y1 += p; }
  if (x1 - x0 < 1e-300) { x0 -= 0.5; x1 += 0.5; }
  let pw = W - L - R, ph = H - T - Bm;
  if (o.equal) { const p = (x1 - x0) * 0.06; x0 -= p; x1 += p; const sx = pw / (x1 - x0), sy = ph / (y1 - y0), s = Math.min(sx, sy), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - pw / s / 2; x1 = cx + pw / s / 2; y0 = cy - ph / s / 2; y1 = cy + ph / s / 2; }
  const X = (v) => L + (fx(v) - x0) / (x1 - x0) * pw, Y = (v) => T + ph - (Math.min(Math.max(v, y0 - (y1 - y0)), y1 + (y1 - y0)) - y0) / (y1 - y0) * ph;
  const clip = 'bdclip' + Math.random().toString(36).slice(2, 8), defs = sv('defs'), cp = sv('clipPath', { id: clip }); cp.append(sv('rect', { x: L, y: T, width: pw, height: ph })); defs.append(cp); svg.append(defs);
  svg.append(sv('rect', { x: L, y: T, width: pw, height: ph, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.35 }));
  const grid = (x1p, y1p, x2p, y2p, strong) => svg.append(sv('line', { x1: x1p, y1: y1p, x2: x2p, y2: y2p, stroke: 'currentColor', 'stroke-opacity': strong ? 0.45 : 0.12 }));
  const xt = o.xLog ? (() => { const a = []; for (let d = Math.ceil(x0 - 1e-9); d <= Math.floor(x1 + 1e-9); d++) a.push(d); return a.length > 7 ? a.filter((_, i) => i % Math.ceil(a.length / 6) === 0) : a; })() : niceTicks(x0, x1, 5);
  for (const v of xt) { const px = L + (v - x0) / (x1 - x0) * pw; if (px < L - 0.5 || px > L + pw + 0.5) continue; grid(px, T, px, T + ph, !o.xLog && v === 0); svg.append(sv('text', { x: px, y: T + ph + 12, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, o.xLog ? short(Math.pow(10, v)) : short(v))); }
  for (const v of niceTicks(y0, y1, 4)) { const py = T + ph - (v - y0) / (y1 - y0) * ph; if (py < T - 0.5 || py > T + ph + 0.5) continue; grid(L, py, L + pw, py, v === 0); svg.append(sv('text', { x: L - 4, y: py + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' }, short(v))); }
  if (o.xLabel) svg.append(sv('text', { x: L + pw / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor' }, o.xLabel));
  if (o.yLabel) svg.append(sv('text', { x: 10, y: T + ph / 2, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor', transform: `rotate(-90 10 ${T + ph / 2})` }, o.yLabel));
  const g = sv('g', { 'clip-path': `url(#${clip})` }); svg.append(g);
  o.series.forEach((s, si) => {
    const n = s.x.length, stride = Math.max(1, Math.floor(n / 1500)); let dstr = '', pen = false;
    for (let i = 0; i < n; i += stride) { const xv = s.x[i], yv = s.y[i]; if (!Number.isFinite(yv) || !Number.isFinite(fx(xv))) { pen = false; continue; } dstr += (pen ? 'L' : 'M') + X(xv).toFixed(1) + ' ' + Y(yv).toFixed(1); pen = true; }
    const color = s.color || COLORS[si % COLORS.length];
    if (s.stem) { for (let i = 0; i < n; i += stride) if (Number.isFinite(s.y[i])) g.append(sv('line', { x1: X(s.x[i]), y1: Y(Math.max(y0, 0)), x2: X(s.x[i]), y2: Y(s.y[i]), stroke: color, 'stroke-width': 1 })); }
    else g.append(sv('path', { d: dstr, fill: 'none', stroke: color, 'stroke-width': 1.4, 'stroke-dasharray': s.dash !== undefined ? DASH[s.dash % DASH.length] : DASH[Math.floor(si / COLORS.length) % DASH.length], 'stroke-linejoin': 'round', 'data-series': s.label || '' }));
  });
  for (const m of o.marks || []) {
    const px = X(m.x), py = Y(m.y), c = m.color || 'currentColor';
    if (m.shape === 'o') g.append(sv('circle', { cx: px, cy: py, r: 3.5, fill: 'none', stroke: c, 'stroke-width': 1.4 }));
    else if (m.shape === 'dot') g.append(sv('circle', { cx: px, cy: py, r: 2.6, fill: c }));
    else { g.append(sv('line', { x1: px - 3.5, y1: py - 3.5, x2: px + 3.5, y2: py + 3.5, stroke: c, 'stroke-width': 1.4 })); g.append(sv('line', { x1: px - 3.5, y1: py + 3.5, x2: px + 3.5, y2: py - 3.5, stroke: c, 'stroke-width': 1.4 })); }
    if (m.label) svg.append(sv('text', { x: Math.min(px + 5, W - 40), y: Math.max(py - 5, T + 9), 'font-size': 9, fill: 'currentColor' }, m.label));
  }
  const named = o.series.filter((s) => s.label); let lx = L;
  if (named.length > 1) named.forEach((s) => { const si = o.series.indexOf(s), color = s.color || COLORS[si % COLORS.length]; svg.append(sv('line', { x1: lx, y1: 9, x2: lx + 14, y2: 9, stroke: color, 'stroke-width': 2, 'stroke-dasharray': s.dash !== undefined ? DASH[s.dash % DASH.length] : '' })); const tx = sv('text', { x: lx + 17, y: 12, 'font-size': 9, fill: 'currentColor' }, s.label); svg.append(tx); lx += 24 + s.label.length * 5.2; });
  else if (o.title) svg.append(sv('text', { x: L, y: 12, 'font-size': 10, fill: 'currentColor' }, o.title));
  return svg;
}
