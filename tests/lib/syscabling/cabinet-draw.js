/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cabinet-draw.js — neutral 2-D entities to SVG and to DXF (0.13 LVS.3, LVS.6; DOM-free, millimetres, y up). Used by the panel layout and the rack elevation.
 *
 * The entities are the neutral shape lib/cabinet3d/layout.js frontEnts() returns, plus two extras of our own:
 *   { type: 'line', layer, x1, y1, x2, y2 } · { type: 'poly', layer, closed, pts: [{ x, y }], fill? } · { type: 'circle', layer, cx, cy, r }
 *   { type: 'text', layer, x, y, h, s, ha: 'center' | 'left' | 'right' }
 *   { type: 'rect', layer, x0, y0, x1, y1, fill?, attrs?: { 'data-…': '…' }, svgOnly?: true }   a box; `attrs` go onto the SVG element (a click target), `svgOnly` keeps it out of the DXF
 * `fill` is a CSS colour (SVG only). Text is escaped. The DXF is the plain ASCII R12 subset (LINE, POLYLINE, TEXT, CIRCLE, layers): every CAD program reads it.
 *
 *   boundsOf(ents) → { x0, y0, x1, y1 } · entsToSvg(ents, { title, width? }) → '<svg …>' text · entsToDxf(ents) → ASCII DXF text · LAYER_STYLE · LAYER_ACI
 */
export const LAYER_STYLE = {
  'PANEL-3D-FRAME': { stroke: '#334155', fill: 'none' }, 'PANEL-3D-RAIL': { stroke: '#94a3b8', fill: '#e2e8f0' }, 'PANEL-3D-DEVICE': { stroke: '#1e3a8a', fill: '#dbeafe' }, 'PANEL-3D-TEXT': { stroke: 'none', fill: '#0f172a' },
  'RACK-FRAME': { stroke: '#334155', fill: 'none' }, 'RACK-UNIT': { stroke: '#94a3b8', fill: '#64748b' }, 'RACK-FREE': { stroke: '#cbd5e1', fill: 'none' }, 'RACK-DEVICE': { stroke: '#0f172a', fill: '#cbd5e1' }, 'RACK-TEXT': { stroke: 'none', fill: '#0f172a' },
  'TERMINAL': { stroke: '#334155', fill: '#e2e8f0' }, 'TERMINAL-TEXT': { stroke: 'none', fill: '#0f172a' },
};
/** AutoCAD colour numbers for the DXF layers. */
export const LAYER_ACI = { 'PANEL-3D-FRAME': 7, 'PANEL-3D-RAIL': 8, 'PANEL-3D-DEVICE': 3, 'PANEL-3D-TEXT': 2, 'RACK-FRAME': 7, 'RACK-UNIT': 8, 'RACK-FREE': 9, 'RACK-DEVICE': 5, 'RACK-TEXT': 2, 'TERMINAL': 8, 'TERMINAL-TEXT': 2 };

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (v) => String(Math.round(v * 100) / 100);

export function boundsOf(ents) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } };
  for (const e of ents) {
    if (e.type === 'line') { add(e.x1, e.y1); add(e.x2, e.y2); }
    else if (e.type === 'poly') for (const p of e.pts) add(p.x, p.y);
    else if (e.type === 'circle') { add(e.cx - e.r, e.cy - e.r); add(e.cx + e.r, e.cy + e.r); }
    else if (e.type === 'rect') { add(e.x0, e.y0); add(e.x1, e.y1); }
    else if (e.type === 'text') { const half = (String(e.s).length * e.h * 0.3); add(e.x - (e.ha === 'left' ? 0 : half), e.y - e.h / 2); add(e.x + (e.ha === 'right' ? 0 : half), e.y + e.h / 2); }
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 100, y1: 100 };
}

/** The drawing as SVG text. The page is white (a drawing is a sheet of paper in both light and dark pages); lines keep one pixel at any size. */
export function entsToSvg(ents, { title = '', width = null } = {}) {
  const b = boundsOf(ents), pad = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.02, W = b.x1 - b.x0 + 2 * pad, H = b.y1 - b.y0 + 2 * pad;
  const X = (x) => f(x - b.x0 + pad), Y = (y) => f(b.y1 - y + pad);
  const style = (e) => {
    const s = LAYER_STYLE[e.layer] || { stroke: '#334155', fill: 'none' };
    return ' stroke="' + (s.stroke) + '" fill="' + esc(e.fill || s.fill) + '"' + (s.stroke === 'none' ? '' : ' stroke-width="1" vector-effect="non-scaling-stroke"');
  };
  const attrs = (e) => Object.entries(e.attrs || {}).map(([k, v]) => ' ' + String(k).replace(/[^a-zA-Z0-9:-]/g, '') + '="' + esc(v) + '"').join('');
  const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(W) + ' ' + f(H) + '"' + (width ? ' width="' + width + '"' : '') + ' role="img"' + (title ? ' aria-label="' + esc(title) + '"' : '') + ' font-family="Arial, Helvetica, sans-serif">'];
  if (title) out.push('<title>' + esc(title) + '</title>');
  out.push('<rect x="0" y="0" width="' + f(W) + '" height="' + f(H) + '" fill="#ffffff"/>');
  for (const e of ents) {
    if (e.type === 'line') out.push('<line x1="' + X(e.x1) + '" y1="' + Y(e.y1) + '" x2="' + X(e.x2) + '" y2="' + Y(e.y2) + '"' + style({ ...e, fill: 'none' }) + attrs(e) + '/>');
    else if (e.type === 'poly') out.push('<' + (e.closed ? 'polygon' : 'polyline') + ' points="' + e.pts.map((p) => X(p.x) + ',' + Y(p.y)).join(' ') + '"' + style(e.closed ? e : { ...e, fill: 'none' }) + attrs(e) + '/>');
    else if (e.type === 'rect') out.push('<rect x="' + X(Math.min(e.x0, e.x1)) + '" y="' + Y(Math.max(e.y0, e.y1)) + '" width="' + f(Math.abs(e.x1 - e.x0)) + '" height="' + f(Math.abs(e.y1 - e.y0)) + '"' + style(e) + attrs(e) + '/>');
    else if (e.type === 'circle') out.push('<circle cx="' + X(e.cx) + '" cy="' + Y(e.cy) + '" r="' + f(e.r) + '"' + style(e) + attrs(e) + '/>');
    else if (e.type === 'text') out.push('<text x="' + X(e.x) + '" y="' + Y(e.y) + '" font-size="' + f(e.h) + '" text-anchor="' + (e.ha === 'left' ? 'start' : e.ha === 'right' ? 'end' : 'middle') + '" dominant-baseline="central" fill="' + esc(e.fill || (LAYER_STYLE[e.layer] || {}).fill || '#0f172a') + '"' + attrs(e) + '>' + esc(e.s) + '</text>');
  }
  out.push('</svg>');
  return out.join('\n');
}

/** The drawing as an ASCII DXF (R12 subset). Coordinates are millimetres, y up, as given. Entities marked svgOnly are left out. */
export function entsToDxf(ents) {
  const list = ents.filter((e) => !e.svgOnly), layers = [...new Set(['0', ...list.map((e) => e.layer || '0')])];
  const o = [], g = (code, v) => o.push(String(code), typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : String(v));
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
  for (const l of layers) { g(0, 'LAYER'); g(2, l); g(70, 0); g(62, LAYER_ACI[l] || 7); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  const poly = (layer, pts, closed) => { g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(70, closed ? 1 : 0); for (const p of pts) { g(0, 'VERTEX'); g(8, layer); g(10, p.x); g(20, p.y); g(30, 0); } g(0, 'SEQEND'); g(8, layer); };
  for (const e of list) {
    const layer = String(e.layer || '0').replace(/[^A-Za-z0-9_$-]/g, '_');
    if (e.type === 'line') { g(0, 'LINE'); g(8, layer); g(10, e.x1); g(20, e.y1); g(30, 0); g(11, e.x2); g(21, e.y2); g(31, 0); }
    else if (e.type === 'poly') poly(layer, e.pts, !!e.closed);
    else if (e.type === 'rect') poly(layer, [{ x: e.x0, y: e.y0 }, { x: e.x1, y: e.y0 }, { x: e.x1, y: e.y1 }, { x: e.x0, y: e.y1 }], true);
    else if (e.type === 'circle') { g(0, 'CIRCLE'); g(8, layer); g(10, e.cx); g(20, e.cy); g(30, 0); g(40, e.r); }
    else if (e.type === 'text') {
      g(0, 'TEXT'); g(8, layer); g(10, e.x); g(20, e.y); g(30, 0); g(40, e.h); g(1, String(e.s).replace(/[\r\n]+/g, ' '));
      if (e.ha !== 'left') { g(72, e.ha === 'right' ? 2 : 1); g(73, 2); g(11, e.x); g(21, e.y); g(31, 0); } else { g(72, 0); g(73, 2); g(11, e.x); g(21, e.y); g(31, 0); }
    }
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return o.join('\r\n') + '\r\n';
}
