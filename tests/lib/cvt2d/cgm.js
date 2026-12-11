/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * cgm.js — Computer Graphics Metafile (ISO/IEC 8632), clear-text and binary encodings, drawn as lines, arcs, circles, ellipses and polygons.
 * Written from the public description of the standard's elements (class / element ids of the binary encoding, the clear-text element names).
 * Drawn: POLYLINE, DISJOINT POLYLINE, POLYGON, POLYGON SET, RECTANGLE, CIRCLE, 3-point and centre arcs (open and closed), ELLIPSE and elliptical
 * arc (as polylines), line / fill colour (direct RGB or the default index colours), solid fills (INTERIOR STYLE SOLID), several pictures side by side.
 * Not drawn: TEXT, markers, cell arrays, hatch / pattern fills (outlined instead), line widths and types, clipping, the character-coded binary variant.
 *   readCgm(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const latin = (u8) => { let s = ''; const C = 0x8000; for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return s; };
const INDEX_COLORS = ['#ffffff', '#000000', '#ff0000', '#00a000', '#0000ff', '#00a0a0', '#c000c0', '#a0a000'];
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const rgbHex = (r, g, b, max = 255) => '#' + hex2(r * 255 / max) + hex2(g * 255 / max) + hex2(b * 255 / max);

/** Shared drawing state and primitives; the two decoders below feed it. */
class Sink {
  constructor() {
    this.cv = new Canvas({ mm: 1 }); this.stats = { pictures: 0, items: 0, skipped: {} };
    this.ext = [[0, 0], [32767, 32767]]; this.line = '#000000'; this.fill = '#000000'; this.style = 'hollow'; this.edge = false;
    this.pic = 0; this.dx = 0; this.dy = 0; this.scaleSet = false; this.picW = 0;
  }
  skip(k) { this.stats.skipped[k] = (this.stats.skipped[k] || 0) + 1; }
  newPicture() {
    if (this.pic > 0) this.dx += (this.ext[1][0] - this.ext[0][0]) * 1.1 || 0;
    this.pic++; this.stats.pictures = this.pic;
  }
  layer() { return 'Picture ' + Math.max(this.pic, 1); }
  P(p) { return [p[0] + this.dx, p[1] + this.dy]; }
  poly(pts, closed) {
    pts = pts.map((p) => this.P(p));
    if (closed && this.style === 'solid') this.cv.poly(this.layer(), pts, { closed: true, fill: this.fill, stroke: this.edge ? this.line : null });
    else this.cv.poly(this.layer(), pts, { closed, stroke: closed ? (this.edge || this.style !== 'empty' ? this.line : null) : this.line });
    this.stats.items++;
  }
  circle(c, r) { const p = this.P(c); this.cv.circle(this.layer(), p[0], p[1], r, this.style === 'solid' ? { fill: this.fill, stroke: this.edge ? this.line : null } : { stroke: this.line }); this.stats.items++; }
  arc3(p1, p2, p3, close) {
    const ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1], cx = p3[0], cy = p3[1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-12) { this.poly([p1, p2, p3], false); return; }
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    const r = Math.hypot(ax - ux, ay - uy), a0 = Math.atan2(ay - uy, ax - ux) * 180 / Math.PI, a1 = Math.atan2(cy - uy, cx - ux) * 180 / Math.PI;
    const ccw = ((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) > 0;
    this.arcAbout([ux, uy], r, a0, a1, ccw, close);
  }
  arcAbout(c, r, a0, a1, ccw, close) {
    const p = this.P(c);
    this.cv.arc(this.layer(), p[0], p[1], r, a0, a1, { ccw, stroke: this.line });
    this.stats.items++;
    if (close) {
      const A = a0 * Math.PI / 180, B = a1 * Math.PI / 180;
      this.cv.poly(this.layer(), [[p[0] + r * Math.cos(A), p[1] + r * Math.sin(A)], [p[0] + r * Math.cos(B), p[1] + r * Math.sin(B)]], { stroke: this.line });
    }
  }
  ellipse(c, e1, e2, a0 = null, a1 = null) {
    // conjugate diameter end points e1 = c + u, e2 = c + v; full ellipse p(t) = c + u cos t + v sin t
    const u = [e1[0] - c[0], e1[1] - c[1]], v = [e2[0] - c[0], e2[1] - c[1]], pts = [];
    const t0 = a0 === null ? 0 : a0, t1 = a1 === null ? Math.PI * 2 : a1, n = 96;
    for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n; pts.push([c[0] + u[0] * Math.cos(t) + v[0] * Math.sin(t), c[1] + u[1] * Math.cos(t) + v[1] * Math.sin(t)]); }
    this.poly(pts, a0 === null);
  }
  finish(extraNotes = []) {
    const notes = [...extraNotes];
    const sk = Object.entries(this.stats.skipped).map(([k, n]) => k + ' ' + n).join(', ');
    if (sk) notes.push('Not drawn: ' + sk + '.');
    notes.push('Line widths and types, hatch and pattern fills (drawn as outlines) and clipping are not carried over.');
    return { svg: this.cv.toSvg(), notes, stats: { pictures: this.stats.pictures, items: this.stats.items }, empty: this.cv.empty };
  }
}

// ---------------------------------------------------------------- clear text
function readClear(text) {
  const S = new Sink(); text = text.replace(/%[^%]*%/g, ' ');
  // elements end at ';' (a ';' inside a quoted string does not)
  const els = []; let cur = '', q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '\'' || c === '"') { q = c; cur += c; continue; }
    if (c === ';') { if (cur.trim()) els.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) els.push(cur.trim());
  const numsOf = (s) => (s.replace(/'[^']*'|"[^"]*"/g, ' ').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []).map(Number);
  let colMax = 255;
  for (const el of els) {
    const m = /^([A-Za-z_]+)\s*([\s\S]*)$/.exec(el); if (!m) continue;
    const op = m[1].toLowerCase(), arg = m[2], n = numsOf(arg);
    const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
    switch (op) {
      case 'begpic': S.newPicture(); S.line = '#000000'; S.fill = '#000000'; S.style = 'hollow'; break;
      case 'vdcext': if (n.length >= 4) S.ext = [[n[0], n[1]], [n[2], n[3]]]; break;
      case 'colrvalueext': if (n.length >= 6) colMax = Math.max(n[3], n[4], n[5]) || 255; break;
      case 'linecolr': S.line = n.length >= 3 ? rgbHex(n[0], n[1], n[2], colMax) : INDEX_COLORS[Math.abs(n[0] | 0) % INDEX_COLORS.length]; break;
      case 'fillcolr': S.fill = n.length >= 3 ? rgbHex(n[0], n[1], n[2], colMax) : INDEX_COLORS[Math.abs(n[0] | 0) % INDEX_COLORS.length]; break;
      case 'intstyle': S.style = /solid/i.test(arg) ? 'solid' : /empty/i.test(arg) ? 'empty' : 'hollow'; break;
      case 'edgevis': S.edge = /on/i.test(arg); break;
      case 'line': case 'polyline': if (!S.pic) S.newPicture(); S.poly(pts, false); break;
      case 'disjtline': for (let i = 0; i + 1 < pts.length; i += 2) S.poly([pts[i], pts[i + 1]], false); break;
      case 'polygon': S.poly(pts, true); break;
      case 'polygonset': {
        // x y flag, flag one of INVIS VIS CLOSEINVIS CLOSEVIS: edges are drawn per flag; the fill is the polygon's
        const toks = arg.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[A-Za-z]+/g) || []; let sub = [];
        for (let i = 0; i + 2 < toks.length + 0; i += 3) { const x = +toks[i], y = +toks[i + 1], fl = String(toks[i + 2]).toLowerCase(); if (!Number.isFinite(x)) break; sub.push([x, y]); if (fl.startsWith('close')) { S.poly(sub, true); sub = []; } }
        if (sub.length > 1) S.poly(sub, true);
        break;
      }
      case 'rect': case 'rectangle': if (pts.length >= 2) { const [a, b] = pts; S.poly([a, [b[0], a[1]], b, [a[0], b[1]]], true); } break;
      case 'circle': if (n.length >= 3) S.circle([n[0], n[1]], Math.abs(n[2])); break;
      case 'arc3pt': if (pts.length >= 3) S.arc3(pts[0], pts[1], pts[2], false); break;
      case 'arc3ptclose': if (pts.length >= 3) S.arc3(pts[0], pts[1], pts[2], true); break;
      case 'arccentre': case 'arccentreclose': if (n.length >= 7) { const a0 = Math.atan2(n[3], n[2]) * 180 / Math.PI, a1 = Math.atan2(n[5], n[4]) * 180 / Math.PI; S.arcAbout([n[0], n[1]], n[6], a0, a1, true, op.endsWith('close')); } break;
      case 'ellipse': if (pts.length >= 3) S.ellipse(pts[0], pts[1], pts[2]); break;
      case 'ellarc': case 'ellarcclose': if (n.length >= 10) { const c = [n[0], n[1]], e1 = [n[2], n[3]], e2 = [n[4], n[5]]; S.ellipse(c, e1, e2, Math.atan2(n[7], n[6]), Math.atan2(n[9], n[8]) + (Math.atan2(n[9], n[8]) <= Math.atan2(n[7], n[6]) ? Math.PI * 2 : 0)); } break;
      case 'text': case 'restrtext': case 'apndtext': S.skip('text'); break;
      case 'polymarker': S.skip('markers'); break;
      case 'cellarray': S.skip('cell arrays'); break;
      default: break;
    }
  }
  return S.finish();
}

// ---------------------------------------------------------------- binary
function readBinary(u) {
  const S = new Sink(); let o = 0; const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let vdcReal = false, vdcInt = 16, realKind = 'fixed', realA = 16, realB = 16, colorPrec = 8, colorMode = 'indexed', colMax = 255;
  const readInt = (b, bits, off, signed = true) => {
    if (bits === 8) return signed ? dv.getInt8(b + off) : dv.getUint8(b + off);
    if (bits === 16) return signed ? dv.getInt16(b + off) : dv.getUint16(b + off);
    if (bits === 24) { let v = (dv.getUint8(b + off) << 16) | (dv.getUint8(b + off + 1) << 8) | dv.getUint8(b + off + 2); if (signed && v & 0x800000) v -= 0x1000000; return v; }
    return signed ? dv.getInt32(b + off) : dv.getUint32(b + off);
  };
  const vdcSize = () => (vdcReal ? (realKind === 'float' ? realA === 11 ? 8 : 4 : (realA + realB) / 8) : vdcInt / 8);
  const vdcAt = (b, off) => {
    if (!vdcReal) return readInt(b, vdcInt, off);
    if (realKind === 'float') return realA === 11 ? dv.getFloat64(b + off) : dv.getFloat32(b + off);
    const whole = readInt(b, realA, off), frac = realB === 16 ? dv.getUint16(b + off + realA / 8) : dv.getUint32(b + off + realA / 8);
    return whole + frac / Math.pow(2, realB);
  };
  const points = (b, len, skip = 0) => { const sz = vdcSize(), out = []; for (let p = skip; p + 2 * sz <= len; p += 2 * sz) out.push([vdcAt(b, p), vdcAt(b, p + sz)]); return out; };
  const colorOf = (b, len) => {
    if (colorMode === 'direct' || len >= 3 && len !== 1 && len !== 2) { const w = colorPrec / 8; if (len >= 3 * w) return rgbHex(readInt(b, colorPrec, 0, false), readInt(b, colorPrec, w, false), readInt(b, colorPrec, 2 * w, false), colMax); }
    const idx = len === 1 ? dv.getUint8(b) : len >= 2 ? dv.getUint16(b) : 1;
    return INDEX_COLORS[idx % INDEX_COLORS.length];
  };
  while (o + 2 <= u.length) {
    const h = dv.getUint16(o); o += 2;
    const cls = h >> 12, id = (h >> 5) & 127; let len = h & 31;
    let data = o;
    if (len === 31) {   // long form: parts
      let total = 0; const parts = []; let part;
      do { part = dv.getUint16(o); o += 2; const l = part & 0x7fff; parts.push([o, l]); o += l + (l & 1); total += l; } while (part & 0x8000);
      if (parts.length === 1) { data = parts[0][0]; len = parts[0][1]; }
      else { const buf = new Uint8Array(total); let w = 0; for (const [s, l] of parts) { buf.set(u.subarray(s, s + l), w); w += l; } const dv2 = new DataView(buf.buffer); const keep = dv; /* rare: decode the joined element with its own view */ data = 0; len = total; try { decodeJoined(cls, id, buf, dv2); } catch { /* damaged */ } continue; }
    } else { o += len + (len & 1); }
    if (o > u.length + 1) break;
    try { element(cls, id, data, len); } catch { /* a damaged element ends nothing: go on */ }
  }
  function decodeJoined(cls, id, buf, dv2) { if (cls === 4 && id === 1) { const sz = vdcSize(), pts = []; for (let p = 0; p + 2 * sz <= buf.length; p += 2 * sz) { const g = (off) => (!vdcReal ? (vdcInt === 16 ? dv2.getInt16(off) : dv2.getInt32(off)) : dv2.getFloat32(off)); pts.push([g(p), g(p + sz)]); } S.poly(pts, false); } }
  function element(cls, id, b, len) {
    if (cls === 0) { if (id === 3) { S.newPicture(); S.line = '#000000'; S.fill = '#000000'; S.style = 'hollow'; } return; }
    if (cls === 1) { if (id === 3) vdcReal = dv.getUint16(b) === 1; return; }
    if (cls === 2) {
      if (id === 6) { const p = points(b, len); if (p.length >= 2) S.ext = [p[0], p[1]]; }
      if (id === 2) colorMode = dv.getUint16(b) === 1 ? 'direct' : 'indexed';
      return;
    }
    if (cls === 3) {
      if (id === 1) vdcInt = dv.getUint16(b);
      if (id === 2) { realKind = dv.getUint16(b) === 0 ? 'float' : 'fixed'; realA = dv.getUint16(b + 2); realB = dv.getUint16(b + 4); }
      return;
    }
    if (cls === 4) {
      if (!S.pic) S.newPicture();
      switch (id) {
        case 1: S.poly(points(b, len), false); break;
        case 2: { const p = points(b, len); for (let i = 0; i + 1 < p.length; i += 2) S.poly([p[i], p[i + 1]], false); break; }
        case 3: S.skip('markers'); break;
        case 4: case 5: case 6: S.skip('text'); break;
        case 7: S.poly(points(b, len), true); break;
        case 8: { const sz = vdcSize(), step = 2 * sz + 2; let sub = []; for (let p = 0; p + step <= len; p += step) { sub.push([vdcAt(b, p), vdcAt(b, p + sz)]); const fl = dv.getUint16(b + p + 2 * sz); if (fl >= 2) { S.poly(sub, true); sub = []; } } if (sub.length > 1) S.poly(sub, true); break; }
        case 9: S.skip('cell arrays'); break;
        case 11: { const p = points(b, len); if (p.length >= 2) { const [a, c] = p; S.poly([a, [c[0], a[1]], c, [a[0], c[1]]], true); } break; }
        case 12: { const sz = vdcSize(); S.circle([vdcAt(b, 0), vdcAt(b, sz)], Math.abs(vdcAt(b, 2 * sz))); break; }
        case 13: case 14: { const p = points(b, Math.min(len, 6 * vdcSize())); if (p.length >= 3) S.arc3(p[0], p[1], p[2], id === 14 && dv.getUint16(b + 6 * vdcSize()) === 1); break; }
        case 15: case 16: { const sz = vdcSize(); const c = [vdcAt(b, 0), vdcAt(b, sz)], d1 = [vdcAt(b, 2 * sz), vdcAt(b, 3 * sz)], d2 = [vdcAt(b, 4 * sz), vdcAt(b, 5 * sz)], r = vdcAt(b, 6 * sz); S.arcAbout(c, r, Math.atan2(d1[1], d1[0]) * 180 / Math.PI, Math.atan2(d2[1], d2[0]) * 180 / Math.PI, true, id === 16); break; }
        case 17: { const p = points(b, len); if (p.length >= 3) S.ellipse(p[0], p[1], p[2]); break; }
        case 18: case 19: { const sz = vdcSize(), p = points(b, 6 * sz); if (p.length >= 3) { const s = [vdcAt(b, 6 * sz), vdcAt(b, 7 * sz)], e = [vdcAt(b, 8 * sz), vdcAt(b, 9 * sz)]; const t0 = Math.atan2(s[1], s[0]); let t1 = Math.atan2(e[1], e[0]); if (t1 <= t0) t1 += Math.PI * 2; S.ellipse(p[0], p[1], p[2], t0, t1); } break; }
        default: break;
      }
      return;
    }
    if (cls === 5) {
      if (id === 4) S.line = colorOf(b, len);
      else if (id === 23) S.fill = colorOf(b, len);
      else if (id === 22) { const v = dv.getUint16(b); S.style = v === 1 ? 'solid' : v === 4 ? 'empty' : 'hollow'; }
      else if (id === 30) S.edge = dv.getUint16(b) === 1;
    }
  }
  return S.finish();
}

export function readCgm(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = latin(u.subarray(0, 64));
  if (/^\s*BEGMF/i.test(head)) return readClear(latin(u));
  // binary: the first element is BEGIN METAFILE (class 0, id 1): 0x0020 + length
  if (u.length > 4 && (u[0] >> 4) === 0 && ((u[0] & 15) << 3 | u[1] >> 5) === 1) return readBinary(u);
  throw new Error('Not a CGM file (clear text or binary)');
}
