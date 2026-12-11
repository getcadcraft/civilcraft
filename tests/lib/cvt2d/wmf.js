/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * wmf.js — Windows Metafile (.wmf, with or without the "placeable" Aldus header) drawn as lines, polygons, rectangles, ellipses and arcs with their pen and
 * brush colors. Written from the public [MS-WMF] record layout: the placeable header (0x9AC6CDD7 key, bounding box, units per inch), the standard header, records of
 * (size in 16-bit words, function, parameters), the object table (CREATEPENINDIRECT, CREATEBRUSHINDIRECT, SELECTOBJECT, DELETEOBJECT), window origin and extent,
 * MOVETO / LINETO, POLYLINE, POLYGON, POLYPOLYGON, RECTANGLE, ROUNDRECT, ELLIPSE, ARC, PIE, CHORD, SAVEDC / RESTOREDC.
 * Not drawn: text (TEXTOUT, EXTTEXTOUT), bitmaps (DIB records), clipping, hatch / pattern brushes (filled solid), mapping-mode details beyond the window extent,
 * the enhanced format (.emf).
 *   readWmf(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const hex = (v) => '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map((q) => q.toString(16).padStart(2, '0')).join('');
export function readWmf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let o = 0, inch = 1440;
  if (dv.getUint32(0, true) === 0x9ac6cdd7) { inch = dv.getUint16(14, true) || 1440; o = 22; }
  const type = dv.getUint16(o, true), hsize = dv.getUint16(o + 2, true);
  if (!((type === 1 || type === 2) && hsize === 9)) throw new Error('Not a Windows Metafile (the enhanced .emf is not read)');
  o += hsize * 2;
  const mm = 25.4 / inch, cv = new Canvas({ mm }), stats = { polys: 0, lines: 0, ellipses: 0, arcs: 0, text: 0, bitmaps: 0, objects: 0 };
  const objs = [], saved = [];
  const addObj = (ob) => { const i = objs.findIndex((q) => q && q.k === 'free'); if (i >= 0) objs[i] = ob; else objs.push(ob); };   // a deleted slot is reused by the next object
  let pen = { null: false, color: '#000000' }, brush = { null: false, color: '#000000', solid: true };
  let x = 0, y = 0, wox = 0, woy = 0, curPos = [0, 0];
  const P = (px, py) => [px - wox, -(py - woy)];   // WMF y runs down
  const stroke = () => (pen.null ? null : pen.color), fillC = () => (brush.null ? null : brush.color);
  const s16 = (k) => dv.getInt16(k, true), u16 = (k) => dv.getUint16(k, true), u32 = (k) => dv.getUint32(k, true);
  const layerFor = () => 'Drawing';
  const add = (pts, closed) => { cv.poly(layerFor(), pts, { closed, stroke: stroke(), fill: closed ? fillC() : null }); stats.polys++; };
  while (o + 6 <= u.length) {
    const size = u32(o) * 2, fn = u16(o + 4), p = o + 6;
    if (size < 6 || o + size > u.length + 1) break;
    switch (fn) {
      case 0x020b: woy = s16(p); wox = s16(p + 2); break;               // SETWINDOWORG (y, x)
      case 0x02fa: { const st = u16(p), col = u32(p + 6); addObj({ k: 'pen', null: (st & 15) === 5, color: hex(col) }); break; }   // CREATEPENINDIRECT: style, width (point), color
      case 0x02fc: { const st = u16(p), col = u32(p + 2); addObj({ k: 'brush', null: st === 1, color: hex(col), solid: st === 0 }); break; }
      case 0x00f7: case 0x02fb: case 0x06ff: case 0x00f8: case 0x01f9: addObj({ k: 'other' }); break;   // palette, font, region
      case 0x012d: { const i = u16(p); const ob = objs[i]; if (ob && ob.k === 'pen') pen = ob; else if (ob && ob.k === 'brush') brush = ob; break; }
      case 0x01f0: { const i = u16(p); if (objs[i]) objs[i] = { k: 'free' }; break; }
      case 0x001e: saved.push({ pen, brush, wox, woy }); break;
      case 0x0127: { const n = s16(p); const q = n < 0 ? saved[saved.length + n] : saved[n]; if (q) { pen = q.pen; brush = q.brush; wox = q.wox; woy = q.woy; } break; }
      case 0x0214: curPos = P(s16(p + 2), s16(p)); break;               // MOVETO (y, x)
      case 0x0213: { const to = P(s16(p + 2), s16(p)); if (!pen.null) { cv.poly(layerFor(), [curPos, to], { stroke: stroke() }); stats.lines++; } curPos = to; break; }
      case 0x0325: case 0x0324: { const n = u16(p), pts = []; for (let i = 0; i < n; i++) pts.push(P(s16(p + 2 + i * 4), s16(p + 4 + i * 4))); if (pts.length > 1) add(pts, fn === 0x0324); break; }
      case 0x0538: { const np = u16(p), counts = []; for (let i = 0; i < np; i++) counts.push(u16(p + 2 + i * 2)); let q = p + 2 + np * 2; const subs = []; for (const c of counts) { const pts = []; for (let i = 0; i < c; i++) { pts.push(P(s16(q), s16(q + 2))); q += 4; } subs.push(pts); } cv.polys(layerFor(), subs, { closed: true, stroke: stroke(), fill: fillC() }); stats.polys++; break; }
      case 0x041b: { const b = s16(p), r = s16(p + 2), t = s16(p + 4), l = s16(p + 6); add([P(l, t), P(r, t), P(r, b), P(l, b)], true); break; }
      case 0x061c: { const b = s16(p + 4), r = s16(p + 6), t = s16(p + 8), l = s16(p + 10); add([P(l, t), P(r, t), P(r, b), P(l, b)], true); break; }
      case 0x0418: { const b = s16(p), r = s16(p + 2), t = s16(p + 4), l = s16(p + 6); const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2; const pts = []; for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; pts.push(P(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); } add(pts, true); stats.ellipses++; break; }
      case 0x0817: case 0x081a: case 0x0830: {   // ARC / PIE / CHORD: yEnd xEnd yStart xStart bottom right top left
        const ye = s16(p), xe = s16(p + 2), ys = s16(p + 4), xs = s16(p + 6), b = s16(p + 8), r = s16(p + 10), t = s16(p + 12), l = s16(p + 14);
        const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2; let a0 = Math.atan2((ys - cy) / (ry || 1), (xs - cx) / (rx || 1)), a1 = Math.atan2((ye - cy) / (ry || 1), (xe - cx) / (rx || 1));
        // WMF arcs run counter-clockwise on screen (y down), i.e. clockwise in y-down angles: from start to end with angles decreasing... in y-down coordinates that is increasing angle reversed
        while (a1 >= a0) a1 -= 2 * Math.PI; const n = Math.max(6, Math.ceil((a0 - a1) / (Math.PI / 24))); const pts = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push(P(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); }
        if (fn === 0x081a) pts.push(P(cx, cy)); add(pts, fn !== 0x0817); stats.arcs++; break;
      }
      case 0x0521: case 0x0a32: case 0x0415: stats.text++; break;      // TEXTOUT, EXTTEXTOUT
      case 0x0f43: case 0x0b41: case 0x0d33: case 0x0940: case 0x0922: case 0x0e32: case 0x0b23: stats.bitmaps++; break;
      case 0x0000: o = u.length; continue;
      default: break;
    }
    o += size;
  }
  const notes = [];
  notes.push(stats.polys + ' shapes, ' + stats.lines + ' lines, ' + stats.ellipses + ' ellipses, ' + stats.arcs + ' arcs drawn.');
  const sk = []; if (stats.text) sk.push('text ' + stats.text); if (stats.bitmaps) sk.push('bitmaps ' + stats.bitmaps);
  if (sk.length) notes.push('Not drawn: ' + sk.join(', ') + '.');
  notes.push('Pen widths, hatch / pattern brushes (filled solid), clipping and the enhanced format are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
