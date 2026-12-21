/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cad-raster.mjs: a CadCraft sheet as a PNG with no window and no graphics card (MW.1198 lane 1). Node built-ins only.
 *
 * The app's own preview painter (plot.js drawPreview) draws on any object that answers the small part of the canvas 2D API
 * it uses. `RasterContext` is such an object that fills pixels itself: strokes with their pen width, even-odd fills (hatches),
 * clips, alpha, and lettering as filled outlines of Liberation Sans (the font the PDF plot embeds). Nothing is loaded from
 * the network and no other font is used: a letter the font lacks is counted in `missingGlyphs` and left blank.
 * The canvas is drawn at SS times its size and averaged down (SS 2 up to 16 Mpx, else 1), so memory is about
 * 3 bytes x SS^2 x pixels (a 4.4 Mpx A3 sheet at 150 dpi: about 53 MB) plus 1 byte x SS^2 x pixels for a clip.
 *
 *   rasterPlot(list, { dpi, pen, maxSide, maxPixels }) -> { bytes, width, height, dpi, pictures, missingGlyphs }
 *   plotPixels(w, h, dpi, opts)                        -> { w, h, dpi, ok, fitDpi }   the size rule and the dpi that fits
 */
import { encodePng } from './ifc-raster.mjs';
import { load } from './apps.mjs';
import { vendorDir } from './apps.mjs';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_PIXELS = 40e6;
export const MAX_SIDE = 16000;
export const DPI_MIN = 50, DPI_MAX = 600;

/** Pixels of a w x h mm sheet at dpi. ok: inside the limits; fitDpi: the largest whole dpi that fits (0 when even 1 dpi does not). */
export function plotPixels(w, h, dpi, { maxSide = MAX_SIDE, maxPixels = MAX_PIXELS } = {}) {
  const px = (d) => [Math.max(1, Math.round(w / 25.4 * d)), Math.max(1, Math.round(h / 25.4 * d))];
  const fits = (d) => { const [a, b] = px(d); return Math.max(a, b) <= maxSide && a * b <= maxPixels; };
  const [pw, ph] = px(dpi);
  let fit = 0;
  if (fits(dpi)) fit = dpi; else { for (let d = Math.floor(dpi); d >= 1; d--) if (fits(d)) { fit = d; break; } }
  return { w: pw, h: ph, dpi, ok: fits(dpi), fitDpi: fit };
}

const NAMED = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0], cyan: [0, 255, 255], magenta: [255, 0, 255], gray: [128, 128, 128], grey: [128, 128, 128] };
const colorCache = new Map();
function rgbOf(c) {
  c = String(c || '#000');
  let v = colorCache.get(c);
  if (v) return v;
  let m;
  v = [0, 0, 0];
  if ((m = /^#([0-9a-f]{3})$/i.exec(c))) v = [...m[1]].map((x) => parseInt(x + x, 16));
  else if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c))) v = [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
  else if ((m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(c))) v = [+m[1], +m[2], +m[3]].map((x) => Math.max(0, Math.min(255, Math.round(x))));
  else if (NAMED[c.toLowerCase()]) v = NAMED[c.toLowerCase()];
  if (colorCache.size < 4096) colorCache.set(c, v);
  return v;
}

let fontCache = null;
/** Liberation Sans as the PDF plot reads it (pdf-font.js readTtf) and the pieces that turn its glyphs into outlines. */
async function fontKit() {
  if (fontCache) return fontCache;
  const dir = vendorDir('liberation-sans');
  const [pf, gp, dwf] = await Promise.all([load('cadcraft', 'pdf-font.js'), load('cadcraft', 'glyph-paths.js'), load('cadcraft', 'dwf.js')]);
  let font = null;
  if (dir) { try { font = pf.readTtf(new Uint8Array(fs.readFileSync(path.join(dir, 'LiberationSans-Regular.ttf')))); } catch { font = null; } }
  fontCache = { font, flatten: gp.flattenContour, outline: dwf.glyphOutline, glyphCache: new Map() };
  return fontCache;
}

class RasterContext {
  constructor(w, h, ss, kit) {
    this.w = w; this.h = h; this.ss = ss; this.W = w * ss; this.H = h * ss; this.kit = kit;
    this.px = new Uint8Array(this.W * this.H * 3).fill(255);
    this.st = { m: [1, 0, 0, 1, 0, 0], fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '10px sans-serif', textAlign: 'left', clip: null };
    this.stack = [];
    this.path = [];
    this.missingGlyphs = 0;
    this.lineCap = 'round'; this.lineJoin = 'round'; this.textBaseline = 'alphabetic'; this.miterLimit = 10; this.globalCompositeOperation = 'source-over'; this.direction = 'ltr'; this.fontKerning = 'none';
  }
  get fillStyle() { return this.st.fillStyle; } set fillStyle(v) { this.st.fillStyle = String(v); }
  get strokeStyle() { return this.st.strokeStyle; } set strokeStyle(v) { this.st.strokeStyle = String(v); }
  get lineWidth() { return this.st.lineWidth; } set lineWidth(v) { this.st.lineWidth = +v; }
  get globalAlpha() { return this.st.globalAlpha; } set globalAlpha(v) { this.st.globalAlpha = +v; }
  get font() { return this.st.font; } set font(v) { this.st.font = String(v); }
  get textAlign() { return this.st.textAlign; } set textAlign(v) { this.st.textAlign = String(v); }
  save() { this.stack.push({ ...this.st, m: this.st.m.slice() }); }
  restore() { if (this.stack.length) this.st = this.stack.pop(); }
  setTransform(a, b, c, d, e, f) { this.st.m = [a, b, c, d, e, f]; }
  transform(a, b, c, d, e, f) { this.st.m = mul(this.st.m, [a, b, c, d, e, f]); }
  translate(x, y) { this.st.m = mul(this.st.m, [1, 0, 0, 1, x, y]); }
  rotate(r) { const c = Math.cos(r), s = Math.sin(r); this.st.m = mul(this.st.m, [c, s, -s, c, 0, 0]); }
  scale(x, y) { this.st.m = mul(this.st.m, [x, 0, 0, y, 0, 0]); }
  P(x, y) { const m = this.st.m, s = this.ss; return [(m[0] * x + m[2] * y + m[4]) * s, (m[1] * x + m[3] * y + m[5]) * s]; }
  scaleOf() { const m = this.st.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * this.ss; }
  beginPath() { this.path = []; this.cur = null; }
  moveTo(x, y) { this.cur = { pts: [this.P(x, y)], closed: false }; this.path.push(this.cur); }
  lineTo(x, y) { if (!this.cur) return this.moveTo(x, y); this.cur.pts.push(this.P(x, y)); }
  closePath() { if (this.cur) { this.cur.closed = true; const f = this.cur.pts[0]; this.cur = { pts: [f], closed: false }; this.path.push(this.cur); } }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(cx, cy, r, a0, a1, ccw = false) {
    let sweep = a1 - a0;
    if (ccw) { while (sweep > 0) sweep -= 2 * Math.PI; } else { while (sweep < 0) sweep += 2 * Math.PI; }
    // chord error under a quarter pixel: n pieces where r(1 - cos(step/2)) <= 0.25 px
    const rpx = Math.abs(r) * this.scaleOf() / this.ss * this.ss;
    const step = rpx > 0.25 ? 2 * Math.acos(Math.max(0, 1 - 0.25 / rpx)) : Math.PI / 2;
    const n = Math.max(2, Math.min(4096, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-3))));
    for (let i = 0; i <= n; i++) { const a = a0 + sweep * i / n, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); if (i || !this.cur) { if (i === 0) this.moveTo(x, y); else this.lineTo(x, y); } else this.lineTo(x, y); }
  }
  /** Rows of crossings of closed polygons [[x,y]...]; calls span(y, xa, xb) for each covered run. */
  scan(polys, rule, span) {
    const H = this.H;
    let y0 = Infinity, y1 = -Infinity;
    for (const p of polys) for (const q of p) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    if (!(y1 >= y0)) return;
    y0 = Math.max(0, Math.floor(y0 - 0.5)); y1 = Math.min(H - 1, Math.ceil(y1 + 0.5));
    if (y1 < y0) return;
    const rows = new Array(y1 - y0 + 1);
    for (const p of polys) {
      const n = p.length;
      if (n < 2) continue;
      for (let i = 0; i < n; i++) {
        const a = p[i], b = p[(i + 1) % n];
        if (a[1] === b[1]) continue;
        const dir = a[1] < b[1] ? 1 : -1, lo = dir > 0 ? a : b, hi = dir > 0 ? b : a;
        // rows whose centre y + 0.5 lies in [lo.y, hi.y)
        let ya = Math.max(y0, Math.ceil(lo[1] - 0.5)), yb = Math.min(y1, Math.ceil(hi[1] - 0.5) - 1);
        const k = (hi[0] - lo[0]) / (hi[1] - lo[1]);
        for (let y = ya; y <= yb; y++) { const r = rows[y - y0] || (rows[y - y0] = []); r.push(lo[0] + (y + 0.5 - lo[1]) * k, dir); }
      }
    }
    for (let y = y0; y <= y1; y++) {
      const r = rows[y - y0];
      if (!r) continue;
      const xs = [];
      for (let i = 0; i < r.length; i += 2) xs.push([r[i], r[i + 1]]);
      xs.sort((p, q) => p[0] - q[0]);
      if (rule === 'evenodd') {
        for (let i = 0; i + 1 < xs.length; i += 2) span(y, xs[i][0], xs[i + 1][0]);
      } else {
        let wind = 0;
        for (let i = 0; i + 1 < xs.length; i++) { wind += xs[i][1]; if (wind !== 0) span(y, xs[i][0], xs[i + 1][0]); }
      }
    }
  }
  paint(polys, rule, rgb, alpha) {
    const { W, px } = this, clip = this.st.clip;
    const r = rgb[0], g = rgb[1], b = rgb[2], ia = 1 - alpha;
    this.scan(polys, rule, (y, xa, xb) => {
      const a = Math.max(0, Math.round(xa)), z = Math.min(W, Math.round(xb));
      for (let x = a; x < z; x++) {
        if (clip && !clip[y * W + x]) continue;
        const o = (y * W + x) * 3;
        if (alpha >= 1) { px[o] = r; px[o + 1] = g; px[o + 2] = b; } else { px[o] = Math.round(px[o] * ia + r * alpha); px[o + 1] = Math.round(px[o + 1] * ia + g * alpha); px[o + 2] = Math.round(px[o + 2] * ia + b * alpha); }
      }
    });
  }
  fillRect(x, y, w, h) { this.paint([[this.P(x, y), this.P(x + w, y), this.P(x + w, y + h), this.P(x, y + h)]], 'nonzero', rgbOf(this.st.fillStyle), this.st.globalAlpha); }
  fill(rule) {
    const polys = this.path.filter((s) => s.pts.length > 2).map((s) => s.pts);
    if (polys.length) this.paint(polys, rule === 'evenodd' ? 'evenodd' : 'nonzero', rgbOf(this.st.fillStyle), this.st.globalAlpha);
  }
  stroke() {
    const wd = Math.max(this.st.lineWidth * this.scaleOf(), 1), h = wd / 2, rgb = rgbOf(this.st.strokeStyle), al = this.st.globalAlpha;
    const quads = [];
    const disc = (p) => { const poly = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; poly.push([p[0] + h * Math.cos(a) * 1.0824, p[1] + h * Math.sin(a) * 1.0824]); } return poly; };
    for (const s of this.path) {
      const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts;
      if (pts.length === 1 && s.closed === false) continue;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
        if (l < 1e-9) { if (wd >= 2) quads.push(disc(a)); continue; }
        const ux = dx / l * h, uy = dy / l * h;
        quads.push([[a[0] - ux - uy, a[1] - uy + ux], [b[0] + ux - uy, b[1] + uy + ux], [b[0] + ux + uy, b[1] + uy - ux], [a[0] - ux + uy, a[1] - uy - ux]]);
        if (wd >= 3 * this.ss && i + 2 < pts.length + (s.closed ? 1 : 0)) quads.push(disc(b));
      }
    }
    if (!quads.length) return;
    if (al >= 1) { for (const q of quads) this.paint([q], 'nonzero', rgb, 1); return; }
    // translucent: the strokes of one call together, so overlaps do not darken twice
    const mask = new Uint8Array(this.W * this.H), W = this.W;
    for (const q of quads) this.scan([q], 'nonzero', (y, xa, xb) => { for (let x = Math.max(0, Math.round(xa)); x < Math.min(W, Math.round(xb)); x++) mask[y * W + x] = 1; });
    const clip = this.st.clip, ia = 1 - al;
    for (let i = 0; i < mask.length; i++) if (mask[i] && (!clip || clip[i])) { const o = i * 3; this.px[o] = Math.round(this.px[o] * ia + rgb[0] * al); this.px[o + 1] = Math.round(this.px[o + 1] * ia + rgb[1] * al); this.px[o + 2] = Math.round(this.px[o + 2] * ia + rgb[2] * al); }
  }
  clip(rule) {
    const mask = new Uint8Array(this.W * this.H), W = this.W, old = this.st.clip;
    const polys = this.path.filter((s) => s.pts.length > 2).map((s) => s.pts);
    this.scan(polys, rule === 'evenodd' ? 'evenodd' : 'nonzero', (y, xa, xb) => { for (let x = Math.max(0, Math.round(xa)); x < Math.min(W, Math.round(xb)); x++) mask[y * W + x] = old ? old[y * W + x] : 1; });
    this.st.clip = mask;
  }
  fillText(text, x, y) {
    const { font, flatten, outline, glyphCache } = this.kit;
    if (!font) return;
    const mm = /(?:(italic|oblique)\s+)?(?:(bold)\s+)?([\d.]+)px/.exec(this.st.font);
    const size = mm ? +mm[3] : 10, italic = !!(mm && mm[1]), k = size / font.unitsPerEm;
    const chars = [...String(text)];
    let width = 0;
    for (const ch of chars) width += font.advance(font.glyph(ch.codePointAt(0))) * k;
    let x0 = x;
    if (this.st.textAlign === 'center') x0 = x - width / 2; else if (this.st.textAlign === 'right' || this.st.textAlign === 'end') x0 = x - width;
    const polys = [], lean = italic ? 0.2126 : 0;
    let cx = x0;
    for (const ch of chars) {
      const gid = font.glyph(ch.codePointAt(0));
      if (!gid && /\S/.test(ch)) this.missingGlyphs++;
      if (gid && /\S/.test(ch)) {
        let cs = glyphCache.get(gid);
        if (!cs) { cs = outline(font, gid); glyphCache.set(gid, cs); }
        const gx = cx;
        for (const c of cs) {
          const pts = flatten(c, (fx, fy) => { const q = this.P(gx + (fx + fy * lean) * k, y - fy * k); return q; }, 4);
          if (pts.length > 2) polys.push(pts.map((q) => (Array.isArray(q) ? q : [q.x, q.y])));
        }
      }
      cx += font.advance(gid) * k;
    }
    if (polys.length) this.paint(polys, 'nonzero', rgbOf(this.st.fillStyle), this.st.globalAlpha);
  }
  down() {
    const { w, h, ss, W, px } = this, out = new Uint8Array(w * h * 3), q = ss * ss;
    if (ss === 1) return px;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let t = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) t += px[((y * ss + j) * W + x * ss + i) * 3 + c];
      out[(y * w + x) * 3 + c] = Math.round(t / q);
    }
    return out;
  }
}
function mul(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }

/**
 * A display list (plot.js displayList) as a PNG at `dpi`. Placed pictures are left out and counted. Throws a sentence naming the
 * dpi that fits when the picture would pass the limits.
 */
export async function rasterPlot(list, { dpi = 150, pen = 0.25, maxSide = MAX_SIDE, maxPixels = MAX_PIXELS } = {}) {
  const P = await load('cadcraft', 'plot.js');
  const sz = plotPixels(list.w, list.h, dpi, { maxSide, maxPixels });
  if (!sz.ok) {
    throw new Error('A ' + Math.round(list.w) + ' × ' + Math.round(list.h) + ' mm sheet at ' + dpi + ' dpi would be ' + sz.w + ' × ' + sz.h + ' pixels, more than the ' + (maxPixels / 1e6) + ' million pixels (or ' + maxSide + ' on a side) this tool draws.'
      + (sz.fitDpi ? ' Use --dpi ' + sz.fitDpi + ' or lower.' : ' Use a smaller paper.'));
  }
  const flat = P.flatList(list);
  let pictures = 0;
  const views = flat.views.map((v) => { pictures += v.pictures?.length || 0; const { pictures: _p, ...rest } = v; return rest; });
  const ss = sz.w * sz.h <= 16e6 ? 2 : 1;
  const kit = await fontKit();
  const cv = new RasterContext(sz.w, sz.h, ss, kit);
  const pxPerMm = sz.w / list.w;   // the rounding of the pixel size is spread over the sheet
  P.drawPreview(cv, { ...flat, views }, { pxPerMm, pen });
  return { bytes: encodePng(cv.down(), sz.w, sz.h), width: sz.w, height: sz.h, dpi, pictures, missingGlyphs: cv.missingGlyphs, supersample: ss };
}
