/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * vsdx.js — Visio drawings (.vsdx, the Open Packaging zip of XML pages; .vsdm / .vssx / .vstx the same) drawn as lines, arcs, ellipses and fills.
 * Written from the public [MS-VSDX] file structure: visio/pages/pages.xml (+ rels) -> pageN.xml, shapes (PinX / PinY / Width / Height /
 * LocPinX / LocPinY / Angle / FlipX / FlipY, groups nest in the group's own space), the Geometry sections' rows (MoveTo, LineTo, ArcTo,
 * EllipticalArcTo, Ellipse, NURBSTo / SplineStart / SplineKnot / PolylineTo as straight pieces, the Rel* rows as fractions of the shape size),
 * masters (visio/masters) for shapes that are instances. Line and fill colors are read where the shape states them.
 * Not drawn: text, pictures, shadows, line patterns and weights, theme colors and style-sheet inheritance (a shape without its own color
 * is outlined in black, unfilled), the legacy binary .vsd (OLE).  Units: inches, written as millimeters. Pages sit side by side, one layer each.
 *   readVsdx(bytes) → Promise<{ svg, notes, stats, empty }>
 */
import { Canvas } from './svg.js';
import { unzip } from './zip.js';
import { parseXml, kids, kid, num } from './xml.js';

const IN = 25.4;
const PALETTE = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#c0c0c0', '#808080', '#9999ff', '#993366', '#ffffcc', '#ccffff', '#660066', '#ff8080', '#0066cc', '#ccccff'];
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const cellsOf = (node) => { const c = {}; for (const k of node.children) if (k.name === 'Cell') c[k.attrs.N] = k.attrs.V; return c; };
const colorOf = (v) => { if (v === undefined || v === '') return null; if (v[0] === '#') return v.slice(0, 7).toLowerCase(); const i = parseInt(v, 10); return Number.isFinite(i) ? PALETTE[i % PALETTE.length] : null; };

export async function readVsdx(bytes) {
  let z;
  try { z = unzip(bytes); } catch { throw new Error('Not a VSDX file (the legacy binary .vsd is not supported)'); }
  const get = async (name) => (z.has(name) ? parseXml(await z.get(name).text()) : null);
  const pagesDoc = await get('visio/pages/pages.xml'), pagesRels = await get('visio/pages/_rels/pages.xml.rels');
  if (!pagesDoc) throw new Error('Not a VSDX file: visio/pages/pages.xml is missing');
  const relMap = new Map(); if (pagesRels) for (const r of kids(pagesRels, 'Relationship')) relMap.set(r.attrs.Id, r.attrs.Target);
  // masters
  const masters = new Map();
  const mdoc = await get('visio/masters/masters.xml'), mrels = await get('visio/masters/_rels/masters.xml.rels');
  if (mdoc && mrels) {
    const mr = new Map(); for (const r of kids(mrels, 'Relationship')) mr.set(r.attrs.Id, r.attrs.Target);
    for (const m of kids(mdoc, 'Master')) {
      const rel = kid(m, 'Rel'), target = rel && mr.get(rel.attrs.id);
      if (!target) continue;
      const doc = await get('visio/masters/' + target); if (!doc) continue;
      const shapes = kid(doc, 'Shapes'); masters.set(m.attrs.ID, shapes ? kids(shapes, 'Shape') : []);
    }
  }
  const cv = new Canvas({ mm: IN });
  const stats = { pages: 0, shapes: 0, text: 0, pictures: 0, skippedGeometry: 0 };
  let xOff = 0;
  const notes = [];
  const pageNodes = kids(pagesDoc, 'Page');
  for (const pg of pageNodes) {
    const rel = kid(pg, 'Rel'); const target = rel && relMap.get(rel.attrs.id); if (!target) continue;
    const doc = await get('visio/pages/' + target); if (!doc) continue;
    const layer = 'Page ' + (pg.attrs.Name || pg.attrs.ID || stats.pages + 1);
    const shapes = kid(doc, 'Shapes'); if (!shapes) continue;
    stats.pages++;
    const before = cv.count;
    let maxX = 0;
    const drawShape = (sh, parent, scale) => {
      const c = cellsOf(sh);
      let own = sh, sx = scale[0], sy = scale[1];
      // an instance of a master takes the master's geometry (scaled to the instance); its own cells win
      let geomSrc = sh, mc = null;
      if (sh.attrs.Master && !kid(sh, 'Section')) {
        const ms = masters.get(sh.attrs.Master);
        const root = ms && (sh.attrs.MasterShape ? findShape(ms, sh.attrs.MasterShape) : ms[0]);
        if (root) {
          mc = cellsOf(root); geomSrc = root;
          const w = num(c.Width, num(mc.Width, 1)), h = num(c.Height, num(mc.Height, 1)), mw = num(mc.Width, w) || 1, mh = num(mc.Height, h) || 1;
          sx *= w / mw; sy *= h / mh;
        }
      }
      const g = (k, d = 0) => (c[k] !== undefined ? num(c[k], d) : mc && mc[k] !== undefined ? num(mc[k], d) : d);
      const W = g('Width') * (geomSrc === sh ? 1 : 1), H = g('Height');
      const pinX = num(c.PinX, mc ? num(mc.PinX, 0) : 0) , pinY = num(c.PinY, mc ? num(mc.PinY, 0) : 0);
      const lpx = c.LocPinX !== undefined ? num(c.LocPinX) : (mc && mc.LocPinX !== undefined ? num(mc.LocPinX) * (geomSrc === sh ? 1 : sx / scale[0]) : W / 2);
      const lpy = c.LocPinY !== undefined ? num(c.LocPinY) : (mc && mc.LocPinY !== undefined ? num(mc.LocPinY) * (geomSrc === sh ? 1 : sy / scale[1]) : H / 2);
      const ang = -num(c.Angle, mc ? num(mc.Angle, 0) : 0);   // Visio angles are counter-clockwise; ours too: keep the sign of the file
      const cosA = Math.cos(-ang), sinA = Math.sin(-ang);
      const flipX = (c.FlipX ?? mc?.FlipX) === '1' ? -1 : 1, flipY = (c.FlipY ?? mc?.FlipY) === '1' ? -1 : 1;
      // local (x, y) -> parent: shift by the pin, flip about the pin, rotate, move to the pin
      const L = [flipX, 0, 0, flipY, 0, 0];
      const R = [cosA, sinA, -sinA, cosA, 0, 0];
      const T = mul([1, 0, 0, 1, pinX, pinY], mul(R, mul(L, [1, 0, 0, 1, -lpx, -lpy])));
      const M = mul(parent, T);
      stats.shapes++;
      const stroke = colorOf(c.LineColor) || (mc && colorOf(mc.LineColor)) || '#000000';
      const fillPat = c.FillPattern ?? mc?.FillPattern, fillCol = colorOf(c.FillForegnd) || (mc && colorOf(mc.FillForegnd));
      const fillOn = fillCol && fillPat !== undefined && fillPat !== '0';
      const linePat = c.LinePattern ?? mc?.LinePattern;
      // geometry sections: this shape's own, else the master's
      const secs = [...kids(geomSrc, 'Section')].filter((s) => s.attrs.N === 'Geometry');
      const geoms = secs.length ? secs : kids(own, 'Section').filter((s) => s.attrs.N === 'Geometry');
      const SC = (x, y) => ap(M, x * sx / scale[0] * (geomSrc === sh ? 1 : 1), y * sy / scale[1]);
      for (const sec of geoms) {
        const scell = cellsOf(sec); const noFill = scell.NoFill === '1', noLine = scell.NoLine === '1', noShow = scell.NoShow === '1';
        if (noShow) continue;
        let subs = [], cur = null, curX = 0, curY = 0;
        const start = (x, y) => { cur = [[x, y]]; subs.push(cur); curX = x; curY = y; };
        const lineTo = (x, y) => { if (!cur) start(curX, curY); cur.push([x, y]); curX = x; curY = y; };
        const ex = (p, k) => { const r = (kids(p, 'Row')); return r; };
        for (const row of kids(sec, 'Row')) {
          const rc = cellsOf(row), T2 = row.attrs.T, v = (k) => num(rc[k]);
          const rw = (W || 1) , rh = (H || 1);
          switch (T2) {
            case 'MoveTo': start(v('X'), v('Y')); break;
            case 'LineTo': lineTo(v('X'), v('Y')); break;
            case 'RelMoveTo': start(v('X') * rw, v('Y') * rh); break;
            case 'RelLineTo': lineTo(v('X') * rw, v('Y') * rh); break;
            case 'ArcTo': {   // end point + the bulge A (distance from the chord's middle to the arc)
              const x1 = v('X'), y1 = v('Y'), a = v('A'); arcBulge(curX, curY, x1, y1, a, lineTo); break;
            }
            case 'EllipticalArcTo': { const x1 = v('X'), y1 = v('Y'), cx = v('A'), cy = v('B'), ang2 = v('C'), ratio = v('D') || 1; ellArc(curX, curY, x1, y1, cx, cy, ang2, ratio, lineTo); break; }
            case 'RelEllipticalArcTo': { const x1 = v('X') * rw, y1 = v('Y') * rh; ellArc(curX, curY, x1, y1, v('A') * rw, v('B') * rh, v('C'), v('D') || 1, lineTo); break; }
            case 'RelCubBezTo': { const x1 = v('X') * rw, y1 = v('Y') * rh; cubic(curX, curY, v('A') * rw, v('B') * rh, v('C') * rw, v('D') * rh, x1, y1, lineTo); break; }
            case 'RelQuadBezTo': { const x1 = v('X') * rw, y1 = v('Y') * rh, a = v('A') * rw, b = v('B') * rh; cubic(curX, curY, curX + 2 / 3 * (a - curX), curY + 2 / 3 * (b - curY), x1 + 2 / 3 * (a - x1), y1 + 2 / 3 * (b - y1), x1, y1, lineTo); break; }
            case 'Ellipse': { const cx = v('X'), cy = v('Y'), ax = v('A'), ay = v('B'), bx = v('C'), by = v('D'); const e = []; const ux = ax - cx, uy = ay - cy, vx = bx - cx, vy = by - cy; for (let k = 0; k <= 64; k++) { const t = k / 64 * 2 * Math.PI; e.push([cx + ux * Math.cos(t) + vx * Math.sin(t), cy + uy * Math.cos(t) + vy * Math.sin(t)]); } subs.push(e); break; }
            case 'NURBSTo': case 'PolylineTo': case 'SplineKnot': lineTo(v('X'), v('Y')); stats.skippedGeometry++; break;
            case 'SplineStart': lineTo(v('X'), v('Y')); stats.skippedGeometry++; break;
            case 'InfiniteLine': break;
            default: break;
          }
        }
        for (const sub of subs) {
          if (sub.length < 2) continue;
          const pts = sub.map(([x, y]) => SC(x, y)); for (const p of pts) { if (p[0] > maxX) maxX = p[0]; }
          const closed = Math.abs(sub[0][0] - sub[sub.length - 1][0]) < 1e-6 && Math.abs(sub[0][1] - sub[sub.length - 1][1]) < 1e-6 && sub.length > 2;
          const o = { closed, stroke: noLine || linePat === '0' ? null : stroke, fill: fillOn && !noFill && closed ? fillCol : null };
          if (!o.stroke && !o.fill) continue;
          cv.poly(layer, pts.map(([x, y]) => [x + xOff, y]), o);
        }
      }
      if (kid(sh, 'Text')) stats.text++;
      if (sh.attrs.Type === 'Foreign') stats.pictures++;
      const childs = kid(sh, 'Shapes');
      if (childs) for (const ch of kids(childs, 'Shape')) drawShape(ch, M, [sx, sy]);
    };
    for (const sh of kids(shapes, 'Shape')) drawShape(sh, [IN / IN, 0, 0, 1, 0, 0].map((v, i) => (i === 0 || i === 3 ? 1 : 0)), [1, 1]);
    // the next page starts to the right of this one (the extent drawn, in inches)
    if (cv.count > before) xOff += maxX + 1.5;
  }
  if (stats.text) notes.push('Text not drawn: ' + stats.text + ' shapes carry text.');
  if (stats.pictures) notes.push('Pictures not drawn: ' + stats.pictures + '.');
  if (stats.skippedGeometry) notes.push('NURBS, spline and polyline rows are drawn as straight pieces (' + stats.skippedGeometry + ').');
  notes.push('Colors come from each shape\'s own cells; style-sheet and theme colors, line weights and patterns are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}

function findShape(list, id) { for (const s of list) { if (s.attrs.ID === id) return s; const ch = kid(s, 'Shapes'); if (ch) { const f = findShape(kids(ch, 'Shape'), id); if (f) return f; } } return null; }
function arcBulge(x0, y0, x1, y1, a, lineTo) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 1e-9 || Math.abs(a) < 1e-9) { lineTo(x1, y1); return; }
  const r = (d * d / 4 + a * a) / (2 * Math.abs(a)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, nx = -dy / d, ny = dx / d, s = a > 0 ? 1 : -1;
  const cx = mx + nx * (r - Math.abs(a)) * -s, cy = my + ny * (r - Math.abs(a)) * -s;
  let t0 = Math.atan2(y0 - cy, x0 - cx), t1 = Math.atan2(y1 - cy, x1 - cx);
  if (a > 0) { while (t1 > t0) t1 -= 2 * Math.PI; } else { while (t1 < t0) t1 += 2 * Math.PI; }
  const n = Math.max(4, Math.ceil(Math.abs(t1 - t0) / (Math.PI / 24)));
  for (let k = 1; k <= n; k++) { const t = t0 + (t1 - t0) * k / n; lineTo(cx + r * Math.cos(t), cy + r * Math.sin(t)); }
}
function ellArc(x0, y0, x1, y1, cx, cy, ang, ratio, lineTo) {
  // the control point (cx, cy) lies on the arc; the major axis is rotated by ang, minor = major / ratio. Solve the ellipse centre by treating
  // the three points on the unrotated ellipse: x'^2/a^2 + y'^2/b^2 = 1 with b = a / ratio  =>  x'^2 + (ratio y')^2 = a^2
  const ca = Math.cos(ang), sa = Math.sin(ang), tr = (x, y) => [x * ca + y * sa, -x * sa + y * ca];
  const P0 = tr(x0, y0), P1 = tr(cx, cy), P2 = tr(x1, y1), q = (p) => [p[0], p[1] * ratio];
  const A = q(P0), B = q(P1), C = q(P2);
  const d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
  if (Math.abs(d) < 1e-12) { lineTo(x1, y1); return; }
  const ux = ((A[0] ** 2 + A[1] ** 2) * (B[1] - C[1]) + (B[0] ** 2 + B[1] ** 2) * (C[1] - A[1]) + (C[0] ** 2 + C[1] ** 2) * (A[1] - B[1])) / d;
  const uy = ((A[0] ** 2 + A[1] ** 2) * (C[0] - B[0]) + (B[0] ** 2 + B[1] ** 2) * (A[0] - C[0]) + (C[0] ** 2 + C[1] ** 2) * (B[0] - A[0])) / d;
  const r = Math.hypot(A[0] - ux, A[1] - uy);
  let t0 = Math.atan2(A[1] - uy, A[0] - ux), tm = Math.atan2(B[1] - uy, B[0] - ux), t1 = Math.atan2(C[1] - uy, C[0] - ux);
  const norm = (t) => { while (t < 0) t += 2 * Math.PI; while (t >= 2 * Math.PI) t -= 2 * Math.PI; return t; };
  const ccw = norm(tm - t0) < norm(t1 - t0);
  let sweep = ccw ? norm(t1 - t0) : -norm(t0 - t1);
  const n = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
  for (let k = 1; k <= n; k++) {
    const t = t0 + sweep * k / n, px = ux + r * Math.cos(t), py = (uy + r * Math.sin(t)) / ratio;
    lineTo(px * ca - py * sa, px * sa + py * ca);
  }
}
function cubic(x0, y0, x1, y1, x2, y2, x3, y3, lineTo) { for (let k = 1; k <= 16; k++) { const t = k / 16, u = 1 - t; lineTo(u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3); } }
