/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plotents.js — a plot as neutral drawing entities, for a host that can draw (0.12 EC.20 / EC.21). DOM-free, no imports.
 * Each series gets its own band, one above the other, on a shared time axis: a frame, the trace as a polyline, the name, and the
 * smallest and largest value at the left. Millimetres; the host scales to its drawing units.
 *   plotEnts(series: [{ name, t: [], v: [], unit }], { prefix = 'PLOT', width = 180, band = 40, gap = 8, text = 2.5, t0 = 0 }) → { ents, layers }
 *   ents: { type: 'poly', layer, pts: [[x, y]], closed } | { type: 'line', layer, a, b } | { type: 'text', layer, at, h, s, ha }
 */
const show = (v) => (Number.isFinite(v) ? String(Number(v.toPrecision(5))) : '');
export function plotEnts(series, { prefix = 'PLOT', width = 180, band = 40, gap = 8, text = 2.5, t0 = 0, maxPoints = 2000 } = {}) {
  const L = { frame: prefix + '-FRAME', trace: prefix + '-TRACE', text: prefix + '-TEXT' }, ents = [];
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const t of s.t) { if (t < lo) lo = t; if (t > hi) hi = t; }
  if (!(hi > lo)) { hi = (Number.isFinite(lo) ? lo : 0) + 1; if (!Number.isFinite(lo)) lo = 0; }
  series.forEach((s, k) => {
    const y0 = -(k * (band + gap)), ys = s.v.filter(Number.isFinite), min = ys.length ? Math.min(...ys.slice(0, 1e5)) : 0, max = ys.length ? Math.max(...ys.slice(0, 1e5)) : 1, span = max - min || 1;
    ents.push({ type: 'poly', layer: L.frame, closed: true, pts: [[0, y0], [width, y0], [width, y0 + band], [0, y0 + band]] });
    const stride = Math.max(1, Math.ceil(s.t.length / maxPoints)), pts = [];
    for (let i = 0; i < s.t.length; i += stride) if (Number.isFinite(s.v[i])) pts.push([((s.t[i] - lo) / (hi - lo)) * width, y0 + ((s.v[i] - min) / span) * (band - 2 * text) + text]);
    if (pts.length > 1) ents.push({ type: 'poly', layer: L.trace, closed: false, pts });
    ents.push({ type: 'text', layer: L.text, at: [0, y0 + band + text], h: text, s: s.name + (s.unit ? ' [' + s.unit + ']' : ''), ha: 'left' });
    ents.push({ type: 'text', layer: L.text, at: [-text, y0 + band - text], h: text, s: show(max), ha: 'right' }, { type: 'text', layer: L.text, at: [-text, y0 + text], h: text, s: show(min), ha: 'right' });
  });
  const yb = -((series.length - 1) * (band + gap)) - 2 * text;
  ents.push({ type: 'text', layer: L.text, at: [0, yb], h: text, s: show(lo - t0) + ' s', ha: 'left' }, { type: 'text', layer: L.text, at: [width, yb], h: text, s: show(hi - t0) + ' s', ha: 'right' });
  return { ents, layers: { [L.frame]: { color: 8 }, [L.trace]: { color: 5 }, [L.text]: { color: 7 } } };
}
