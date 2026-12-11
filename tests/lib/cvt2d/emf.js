/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * emf.js — Windows Enhanced Metafile (.emf) drawn as lines, Beziers, polygons, rectangles, ellipses and arcs with their pen and brush colors. Written from the
 * public [MS-EMF] record layout: EMR_HEADER (bounds in device units, frame in 0.01 mm), the object table with stock objects, pens (CREATEPEN, EXTCREATEPEN) and
 * brushes (CREATEBRUSHINDIRECT), window / viewport mapping (SETWINDOWEXTEX, SETWINDOWORGEX, SETVIEWPORTEXTEX, SETVIEWPORTORGEX), the world transform
 * (SETWORLDTRANSFORM, MODIFYWORLDTRANSFORM), SAVEDC / RESTOREDC, POLYGON / POLYLINE / POLYBEZIER (32- and 16-bit), POLYPOLYGON / POLYPOLYLINE, MOVETOEX / LINETO,
 * RECTANGLE, ROUNDRECT, ELLIPSE, ARC / CHORD / PIE, and paths (BEGINPATH ... FILLPATH / STROKEPATH / STROKEANDFILLPATH).
 * Not drawn: text (EXTTEXTOUT), bitmaps, clipping, pen widths and styles, pattern / hatch brushes (solid), EMF+ records, embedded WMF.
 *   readEmf(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const hex = (v) => '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map((q) => q.toString(16).padStart(2, '0')).join('');
const mmul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
export function readEmf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 88 || dv.getUint32(0, true) !== 1 || dv.getUint32(40, true) !== 0x464d4520) throw new Error('Not an Enhanced Metafile (no EMF signature)');
  const i32 = (o) => dv.getInt32(o, true), u32 = (o) => dv.getUint32(o, true), s16 = (o) => dv.getInt16(o, true), f32 = (o) => dv.getFloat32(o, true);
  const bw = i32(16) - i32(8) + 1, fw = i32(32) - i32(24);   // device bounds width (px), frame width (0.01 mm)
  const mmPx = bw > 1 && fw > 0 ? fw / 100 / bw : 25.4 / 96;
  const cv = new Canvas({ mm: mmPx }), stats = { polys: 0, lines: 0, curves: 0, ellipses: 0, arcs: 0, text: 0, bitmaps: 0, paths: 0 };
  const objs = [];
  const STOCK = { 0: { k: 'brush', null: false, color: '#ffffff' }, 1: { k: 'brush', null: false, color: '#c0c0c0' }, 2: { k: 'brush', null: false, color: '#808080' }, 3: { k: 'brush', null: false, color: '#404040' }, 4: { k: 'brush', null: false, color: '#000000' }, 5: { k: 'brush', null: true }, 6: { k: 'pen', null: false, color: '#ffffff' }, 7: { k: 'pen', null: false, color: '#000000' }, 8: { k: 'pen', null: true } };
  let pen = { null: false, color: '#000000' }, brush = { null: true, color: '#000000' }, ctm = [1, 0, 0, 1, 0, 0];
  let wox = 0, woy = 0, wex = 1, wey = 1, vox = 0, voy = 0, vex = 1, vey = 1, mapMode = 1, polyFill = 'evenodd';
  const saved = []; let cur = [0, 0], path = null, curSub = null;
  const dev = (x, y) => { const wx = ctm[0] * x + ctm[2] * y + ctm[4], wy = ctm[1] * x + ctm[3] * y + ctm[5]; const sx = mapMode === 8 || mapMode === 7 ? vex / wex : 1, sy = mapMode === 8 || mapMode === 7 ? vey / wey : 1; return [(wx - wox) * sx + vox, -(((wy - woy) * sy) + voy)]; };
  const stroke = () => (pen.null ? null : pen.color), fillC = () => (brush.null ? null : brush.color);
  const emit = (pts, closed, forceStroke) => {
    if (path) { if (!curSub || curSub.closedHere) { curSub = { pts: [], closed: false }; path.push(curSub); } curSub.pts.push(...pts); if (closed) curSub.closed = true; return; }
    if (pts.length < 2) return;
    cv.poly('Drawing', pts, { closed, stroke: stroke(), fill: closed ? fillC() : null }); stats.polys++;
  };
  const bez = (p0, p1, p2, p3) => { const out = []; for (let k = 1; k <= 12; k++) { const t = k / 12, a = 1 - t; out.push([a * a * a * p0[0] + 3 * a * a * t * p1[0] + 3 * a * t * t * p2[0] + t * t * t * p3[0], a * a * a * p0[1] + 3 * a * a * t * p1[1] + 3 * a * t * t * p2[1] + t * t * t * p3[1]]); } return out; };
  const pts32 = (o, n, w) => { const out = []; for (let i = 0; i < n; i++) out.push(dev(w === 16 ? s16(o + i * 4) : i32(o + i * 8), w === 16 ? s16(o + i * 4 + 2) : i32(o + i * 8 + 4))); return out; };
  const addObj = (i, ob) => { objs[i] = ob; };
  let o = 0;
  while (o + 8 <= u.length) {
    const t = u32(o), size = u32(o + 4); if (size < 8 || o + size > u.length) break;
    const p = o + 8;
    switch (t) {
      case 14: o = u.length; continue;                                  // EOF
      case 9: wex = i32(p) || 1; wey = i32(p + 4) || 1; break;           // SETWINDOWEXTEX
      case 10: wox = i32(p); woy = i32(p + 4); break;                    // SETWINDOWORGEX
      case 11: vex = i32(p) || 1; vey = i32(p + 4) || 1; break;          // SETVIEWPORTEXTEX
      case 12: vox = i32(p); voy = i32(p + 4); break;                    // SETVIEWPORTORGEX
      case 17: mapMode = u32(p); break;                                  // SETMAPMODE
      case 19: polyFill = u32(p) === 2 ? 'nonzero' : 'evenodd'; break;   // SETPOLYFILLMODE
      case 33: saved.push({ pen, brush, ctm: ctm.slice(), wox, woy, wex, wey, vox, voy, vex, vey, mapMode }); break;
      case 34: { const n = i32(p); const q = n < 0 ? saved[saved.length + n] : saved[n - 1]; if (q) { pen = q.pen; brush = q.brush; ctm = q.ctm; ({ wox, woy, wex, wey, vox, voy, vex, vey, mapMode } = q); } break; }
      case 35: ctm = [f32(p), f32(p + 4), f32(p + 8), f32(p + 12), f32(p + 16), f32(p + 20)]; break;
      case 36: { const m = [f32(p), f32(p + 4), f32(p + 8), f32(p + 12), f32(p + 16), f32(p + 20)], mode = u32(p + 24); if (mode === 1) ctm = [1, 0, 0, 1, 0, 0]; else if (mode === 2) ctm = mmul(m, ctm); else if (mode === 3) ctm = mmul(ctm, m); else if (mode === 4) ctm = m; break; }
      case 38: addObj(u32(p), { k: 'pen', null: u32(p + 4) === 5, color: hex(u32(p + 16)) }); break;                       // CREATEPEN
      case 95: addObj(u32(p), { k: 'pen', null: (u32(p + 28) & 15) === 5, color: hex(u32(p + 32)) }); break;              // EXTCREATEPEN
      case 39: addObj(u32(p), { k: 'brush', null: u32(p + 4) === 1, color: hex(u32(p + 8)) }); break;                      // CREATEBRUSHINDIRECT
      case 37: { const i = u32(p); const ob = i & 0x80000000 ? STOCK[i & 0x7fffffff] : objs[i]; if (ob && ob.k === 'pen') pen = ob; else if (ob && ob.k === 'brush') brush = ob; break; }
      case 40: objs[u32(p)] = null; break;
      case 27: cur = dev(i32(p), i32(p + 4)); if (path) { curSub = { pts: [cur], closed: false }; path.push(curSub); } break;
      case 54: { const to = dev(i32(p), i32(p + 4)); if (path) { if (!curSub) { curSub = { pts: [cur], closed: false }; path.push(curSub); } curSub.pts.push(to); } else if (!pen.null) { cv.poly('Drawing', [cur, to], { stroke: stroke() }); stats.lines++; } cur = to; break; }
      case 3: case 4: case 2: case 85: case 86: case 87: {              // POLYGON / POLYLINE / POLYBEZIER and the 16-bit forms
        const w = t >= 85 ? 16 : 32, n = u32(p + 16), pts = pts32(p + 20, n, w);
        if (t === 2 || t === 85) { const out = [pts[0]]; for (let k = 1; k + 2 < pts.length; k += 3) out.push(...bez(pts[k - 1 + (k === 1 ? 0 : 0)] && out[out.length - 1], pts[k], pts[k + 1], pts[k + 2])); emit(out, false); stats.curves++; }
        else emit(pts, t === 3 || t === 86); break;
      }
      case 5: case 6: case 88: case 89: {                                 // POLYBEZIERTO / POLYLINETO (+16)
        const w = t >= 88 ? 16 : 32, n = u32(p + 16), pts = pts32(p + 20, n, w);
        if (path && !curSub) { curSub = { pts: [cur], closed: false }; path.push(curSub); }
        let out = [cur];
        if (t === 5 || t === 88) { for (let k = 0; k + 2 < pts.length; k += 3) out.push(...bez(out[out.length - 1], pts[k], pts[k + 1], pts[k + 2])); stats.curves++; } else out.push(...pts);
        if (path) curSub.pts.push(...out.slice(1)); else if (!pen.null) { cv.poly('Drawing', out, { stroke: stroke() }); stats.lines++; }
        cur = out[out.length - 1]; break;
      }
      case 7: case 8: case 90: case 91: {                                 // POLYPOLYLINE / POLYPOLYGON (+16)
        const w = t >= 90 ? 16 : 32, np = u32(p + 16), npt = u32(p + 20); let q = p + 24; const counts = []; for (let i = 0; i < np; i++) counts.push(u32(q + i * 4)); q += np * 4;
        const subs = []; for (const c of counts) { subs.push(pts32(q, c, w)); q += c * (w === 16 ? 4 : 8); }
        if (path) { for (const s of subs) path.push({ pts: s, closed: t === 8 || t === 91 }); }
        else if (t === 8 || t === 91) { cv.polys('Drawing', subs, { closed: true, stroke: stroke(), fill: fillC(), rule: polyFill }); stats.polys++; }
        else for (const s of subs) { cv.poly('Drawing', s, { stroke: stroke() }); stats.lines++; }
        break;
      }
      case 43: case 44: { const l = i32(p), tp = i32(p + 4), r = i32(p + 8), b = i32(p + 12); emit([dev(l, tp), dev(r, tp), dev(r, b), dev(l, b)], true); break; }
      case 42: { const l = i32(p), tp = i32(p + 4), r = i32(p + 8), b = i32(p + 12), cx = (l + r) / 2, cy = (tp + b) / 2, rx = (r - l) / 2, ry = (b - tp) / 2, pts = []; for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; pts.push(dev(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); } emit(pts, true); stats.ellipses++; break; }
      case 45: case 46: case 47: case 55: {                               // ARC / CHORD / PIE / ARCTO: box, start, end points
        const l = i32(p), tp = i32(p + 4), r = i32(p + 8), b = i32(p + 12), xs = i32(p + 16), ys = i32(p + 20), xe = i32(p + 24), ye = i32(p + 28);
        const cx = (l + r) / 2, cy = (tp + b) / 2, rx = (r - l) / 2 || 1, ry = (b - tp) / 2 || 1; let a0 = Math.atan2((ys - cy) / ry, (xs - cx) / rx), a1 = Math.atan2((ye - cy) / ry, (xe - cx) / rx);
        while (a1 <= a0) a1 += 2 * Math.PI;   // counter-clockwise (default arc direction), y down
        const n = Math.max(6, Math.ceil((a1 - a0) / (Math.PI / 24))), pts = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push(dev(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); }
        if (t === 47) pts.push(dev(cx, cy)); emit(pts, t === 46 || t === 47); stats.arcs++; break;
      }
      case 59: path = []; curSub = null; break;                           // BEGINPATH
      case 61: if (curSub) curSub.closed = true; curSub = null; break;    // CLOSEFIGURE
      case 60: curSub = null; break;                                      // ENDPATH: the path stays until it is painted
      case 62: case 63: case 64: {                                        // FILLPATH / STROKEANDFILLPATH / STROKEPATH
        const pp = path || []; path = null; curSub = null; stats.paths++;
        const subs = pp.filter((s) => s.pts.length > 1);
        if (t === 64) for (const s of subs) cv.poly('Drawing', s.pts, { closed: s.closed, stroke: stroke() });
        else cv.polys('Drawing', subs.map((s) => s.pts), { closed: true, fill: fillC(), stroke: t === 63 ? stroke() : null, rule: polyFill });
        break;
      }
      case 84: case 83: case 82: case 81: stats.text++; break;          // EXTTEXTOUTA / W, SMALLTEXTOUT…
      case 80: case 81 + 100: case 76: case 77: case 75: case 78: case 79: stats.bitmaps++; break;
      default: break;
    }
    o += size;
  }
  const notes = [stats.polys + ' shapes, ' + stats.lines + ' lines, ' + stats.curves + ' curve runs, ' + stats.ellipses + ' ellipses, ' + stats.arcs + ' arcs, ' + stats.paths + ' paths drawn.'];
  const sk = []; if (stats.text) sk.push('text ' + stats.text); if (stats.bitmaps) sk.push('bitmaps ' + stats.bitmaps);
  if (sk.length) notes.push('Not drawn: ' + sk.join(', ') + '.');
  notes.push('Pen widths and styles, hatch / pattern brushes (filled solid), clipping and EMF+ records are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
