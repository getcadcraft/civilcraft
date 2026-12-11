/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * dwf.js — Autodesk DWFx (.dwfx: an Open Packaging zip whose sheets are XPS fixed pages) drawn as lines, curves and fills; the 2D sheets are the
 * FixedPage parts (dwf/documents/<id>/sections/<section>/FixedPage.fpage). Written from the public XPS path markup (Canvas RenderTransform,
 * Path Data with M m L l H h V v C c Q q S s T t A a Z z, Stroke / Fill colors, F0 / F1 fill rules).
 * Classic .dwf (a zip behind the "(DWF V06.00)" line) keeps its sheets as W2D streams ("(W2D V06.00)" then extended-ASCII records:
 * (Color r,g,b,a), (Font ...), (Text x,y 'string'), and "P n x,y x,y ..." polylines in the sheet's integer units, scaled by the descriptor's
 * ePlot transform). Those ASCII streams are read (readW2dSheets); binary-opcode W2D streams (written by Autodesk's own toolkit) are not.
 * Not drawn: Glyphs (text), images, Canvas Clip regions (shown unclipped), line weights, 3D (W3D) sections.
 *   readDwf(bytes) → Promise<{ svg, notes, stats, empty }>
 */
import { Canvas } from './svg.js';
import { unzip } from './zip.js';
import { parseXml, kids, num } from './xml.js';

const PX = 25.4 / 96;
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const R = (v) => Math.round(v * 1e4) / 1e4;
const colorOf = (v) => { if (!v || v === 'none') return null; const m = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(v.trim()); if (!m) return null; const h = m[1]; if (h.length === 8) { if (h.slice(0, 2).toLowerCase() === '00') return null; return '#' + h.slice(2).toLowerCase(); } return '#' + h.toLowerCase(); };
const matrixOf = (s) => { if (!s) return [1, 0, 0, 1, 0, 0]; const n = s.split(/[,\s]+/).map(Number); return n.length === 6 && n.every(Number.isFinite) ? n : [1, 0, 0, 1, 0, 0]; };

/** XPS path mini-language → [{ pts: [[x, y]…] | cmds }] as SVG path data in page units after transform m. → { d, rule } */
export function xpsPath(data, m) {
  const rule = /^\s*F1/.test(data) ? 'nonzero' : 'evenodd';
  const tk = data.replace(/^\s*F[01]/, '').match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, lx = 0, ly = 0, lc = '', d = '';
  const nx = () => +tk[i++];
  const P = (a, b) => { const X = m[0] * a + m[2] * b + m[4], Y = m[1] * a + m[3] * b + m[5]; return R(X * PX) + ' ' + R(Y * PX); };
  let cmd = '';
  while (i < tk.length) {
    if (/[a-zA-Z]/.test(tk[i])) cmd = tk[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { d += 'Z'; x = sx; y = sy; lc = 'Z'; continue; }
    if (C === 'M') { let a = nx(), b = nx(); if (rel) { a += x; b += y; } x = sx = a; y = sy = b; d += 'M' + P(x, y); cmd = rel ? 'l' : 'L'; lc = 'M'; }
    else if (C === 'L') { let a = nx(), b = nx(); if (rel) { a += x; b += y; } x = a; y = b; d += 'L' + P(x, y); lc = 'L'; }
    else if (C === 'H') { let a = nx(); if (rel) a += x; x = a; d += 'L' + P(x, y); lc = 'L'; }
    else if (C === 'V') { let b = nx(); if (rel) b += y; y = b; d += 'L' + P(x, y); lc = 'L'; }
    else if (C === 'C') { let a = [nx(), nx(), nx(), nx(), nx(), nx()]; if (rel) a = a.map((v, k) => v + (k % 2 ? y : x)); d += 'C' + P(a[0], a[1]) + ' ' + P(a[2], a[3]) + ' ' + P(a[4], a[5]); lx = a[2]; ly = a[3]; x = a[4]; y = a[5]; lc = 'C'; }
    else if (C === 'S') { let a = [nx(), nx(), nx(), nx()]; if (rel) a = a.map((v, k) => v + (k % 2 ? y : x)); const c1x = lc === 'C' ? 2 * x - lx : x, c1y = lc === 'C' ? 2 * y - ly : y; d += 'C' + P(c1x, c1y) + ' ' + P(a[0], a[1]) + ' ' + P(a[2], a[3]); lx = a[0]; ly = a[1]; x = a[2]; y = a[3]; lc = 'C'; }
    else if (C === 'Q') { let a = [nx(), nx(), nx(), nx()]; if (rel) a = a.map((v, k) => v + (k % 2 ? y : x)); d += 'C' + P(x + 2 / 3 * (a[0] - x), y + 2 / 3 * (a[1] - y)) + ' ' + P(a[2] + 2 / 3 * (a[0] - a[2]), a[3] + 2 / 3 * (a[1] - a[3])) + ' ' + P(a[2], a[3]); x = a[2]; y = a[3]; lc = 'Q'; }
    else if (C === 'T') { let a = nx(), b = nx(); if (rel) { a += x; b += y; } d += 'L' + P(a, b); x = a; y = b; lc = 'L'; }
    else if (C === 'A') {
      let rx = nx(), ry = nx(), rot = nx(), large = nx(), sw = nx(), a = nx(), b = nx(); if (rel) { a += x; b += y; }
      // an arc, flattened: the transform may skew it, so draw points
      for (const q of arcPoints(x, y, rx, ry, rot, large, sw, a, b)) d += 'L' + P(q[0], q[1]);
      x = a; y = b; lc = 'A';
    } else { i++; }
  }
  return { d, rule };
}
function arcPoints(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry) return [[x2, y2]];
  const p = phi * Math.PI / 180, c = Math.cos(p), s = Math.sin(p);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry); if (lam > 1) { const q = Math.sqrt(lam); rx *= q; ry *= q; }
  const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num2 / den)); if (!!fa === !!fs) co = -co;
  const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(dt) / (Math.PI / 24))), out = [];
  for (let k = 1; k <= n; k++) { const t = t1 + dt * k / n, X = rx * Math.cos(t), Y = ry * Math.sin(t); out.push([c * X - s * Y + cx, s * X + c * Y + cy]); }
  return out;
}

export async function readDwf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let z;
  try { z = unzip(u); } catch { throw new Error('Not a DWF / DWFx package (no zip structure found)'); }
  const names = [...z.keys()];
  const pages = names.filter((n) => /\.fpage$/i.test(n)).sort();
  const notes = [];
  if (!pages.length) {
    const w2d = names.filter((n) => /\.w2d$/i.test(n)).sort();
    if (w2d.length) return readW2dSheets(z, names, w2d);
    throw new Error('No 2D sheet found in the package');
  }
  const cv = new Canvas({ mm: PX });
  const stats = { sheets: 0, paths: 0, text: 0, images: 0, clips: 0 };
  let xOff = 0;
  for (const name of pages) {
    const doc = parseXml(await z.get(name).text());
    if (doc.name !== 'FixedPage') continue;
    stats.sheets++;
    const layer = 'Sheet ' + stats.sheets;
    const w = num(doc.attrs.Width, 0);
    const walk = (node, m) => {
      for (const c of node.children) {
        if (c.name === 'Canvas') { if (c.attrs.Clip) stats.clips++; walk(c, mul(m, matrixOf(c.attrs.RenderTransform))); }
        else if (c.name === 'Path') {
          const mm2 = c.attrs.RenderTransform ? mul(m, matrixOf(c.attrs.RenderTransform)) : m;
          let data = c.attrs.Data;
          if (!data) { const g = c.children.find((k) => k.name === 'Path.Data'); const pg = g && g.children[0]; data = pg ? geomData(pg) : ''; }
          if (!data) continue;
          const { d, rule } = xpsPath(data, mm2.slice(0, 4).concat([mm2[4] + xOff / PX, mm2[5]]));
          if (!d) continue;
          const stroke = colorOf(c.attrs.Stroke), fill = colorOf(c.attrs.Fill);
          if (!stroke && !fill) continue;
          cv.rawPath(layer, d, { stroke, fill, rule });
          stats.paths++;
        } else if (c.name === 'Glyphs') stats.text++;
        else if (/Image/i.test(c.name)) stats.images++;
        else if (c.name === 'Canvas.RenderTransform') { /* matrix element form: rare */ }
      }
    };
    walk(doc, [1, 0, 0, 1, 0, 0]);
    xOff += w * PX + 10;
  }
  if (stats.text) notes.push('Text not drawn: ' + stats.text + ' text runs.');
  if (stats.clips) notes.push('Clip regions are not applied (' + stats.clips + ').');
  notes.push('Line weights, text, images and 3D sections are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
function geomData(pg) {
  // <PathGeometry><PathFigure StartPoint="x,y" IsClosed="True"><PolyLineSegment Points="…"/>…  (rare in DWFx)
  let d = '';
  const figs = pg.name === 'PathGeometry' ? pg.children : [];
  for (const f of figs) {
    if (f.name !== 'PathFigure') continue;
    d += 'M' + f.attrs.StartPoint;
    for (const s of f.children) {
      if (s.name === 'PolyLineSegment') d += 'L' + s.attrs.Points;
      else if (s.name === 'PolyBezierSegment') d += 'C' + s.attrs.Points;
      else if (s.name === 'LineSegment') d += 'L' + s.attrs.Point;
    }
    if (/true/i.test(f.attrs.IsClosed || '')) d += 'Z';
  }
  return d;
}

/** W2D (ASCII form): one sheet per .w2d resource, laid side by side; one layer per pen color. */
async function readW2dSheets(z, names, w2d) {
  const stats = { sheets: 0, paths: 0, text: 0, images: 0, clips: 0, binary: 0 };
  const notes = [];
  const cv = new Canvas({ mm: 1 });
  const dig = (n, t) => { if (n.name === t) return n; for (const c of n.children || []) { const r = dig(c, t); if (r) return r; } return null; };
  let xOff = 0;
  for (const name of w2d) {
    const dir = name.replace(/[^/]*$/, '');
    let mm = 0.0001 * 25.4, ext = null;
    const dn = names.find((n) => n.startsWith(dir) && /descriptor\.xml$/i.test(n));
    if (dn) {
      try {
        const doc = parseXml(await z.get(dn).text());
        const res = dig(doc, 'GraphicResource'), paper = dig(doc, 'Paper');
        if (res) {
          const t = (res.attrs.transform || '').split(/\s+/).map(Number), sc = t.length >= 6 && t[0] > 0 ? t[0] : 0.0001;
          mm = sc * (paper && /^mm$/i.test(paper.attrs.units || '') ? 1 : paper && /^cm$/i.test(paper.attrs.units || '') ? 10 : 25.4);
          const e = (res.attrs.extents || '').split(/\s+/).map(Number); if (e.length === 4 && e.every(Number.isFinite)) ext = e;
        }
      } catch { /* default scale */ }
    }
    const text = new TextDecoder('latin1').decode(await z.get(name).bytes());
    if (!/^\(W2D /.test(text)) { stats.binary++; continue; }
    stats.sheets++;
    let color = '#000000', bad = 0;
    for (const line of text.split(/\r?\n/)) {
      if (!line) continue;
      if (line[0] === '(') {
        const m = /^\(Color\s+(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(line);
        if (m) color = '#' + [m[1], m[2], m[3]].map((v) => Math.min(255, +v).toString(16).padStart(2, '0')).join('');
        else if (/^\(Text\b/.test(line)) stats.text++;
        continue;
      }
      const m = /^P\s+(\d+)\s+(.*)$/.exec(line);
      const pts = m ? m[2].trim().split(/\s+/).map((p) => p.split(',').map(Number)) : null;
      if (pts && pts.length === +m[1] && pts.every((p) => p.length === 2 && p.every(Number.isFinite))) {
        cv.poly('Sheet ' + stats.sheets + ' ' + color, pts.map((p) => [p[0] * mm + xOff, p[1] * mm]), { stroke: color });
        stats.paths++;
      } else bad++;
    }
    if (bad) notes.push(bad + ' record(s) in sheet ' + stats.sheets + ' were not understood and skipped.');
    xOff += (ext ? (ext[2] - ext[0]) * mm : 400) + 10;
  }
  if (!stats.sheets) throw new Error('This classic DWF keeps its sheets as binary-opcode W2D streams (' + w2d.length + ' found); only the extended-ASCII form of W2D is read.');
  if (stats.text) notes.push('Text not drawn: ' + stats.text + ' text runs (SVGIN takes no text from this reader).');
  notes.push('Line weights, fills, images and 3D sections are not carried over; one layer per pen color.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
