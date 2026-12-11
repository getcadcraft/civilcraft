/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — internal drawing builder; the words a person sees come from CadCraft's SVGIN dialog. */
/**
 * svg.js — the shared drawing builder of the 2D / electronics readers (CVT.3 lane C). A reader draws into a Canvas in its own y-UP
 * coordinates (the file's units, converted to mm by `mm`); the Canvas writes an SVG document that CadCraft's SVGIN brings in as objects
 * (svgread.js → svgin.js): one <g id="layer"> per layer, lines / arcs / circles / Bezier curves as <path>, fills as filled paths.
 * DOM-free (runs in Node for the tests).
 *
 *   const c = new Canvas({ mm: 0.025 });          // mm per file unit
 *   c.poly('Pen 1', pts, { closed, stroke, fill }) // pts = [[x, y], …]
 *   c.arc(layer, cx, cy, r, a0, a1, { ccw, stroke }) // angles in degrees; a full turn becomes a circle
 *   c.circle(layer, cx, cy, r, { fill, stroke })
 *   c.path(layer, 'M x y C …', opts)               // SVG path data in y-UP file units (converted here)
 *   c.toSvg() → string; c.count → number of drawn items; c.empty
 */
const R = (v) => Math.round(v * 1e5) / 1e5;
const TAU = Math.PI * 2;

export class Canvas {
  constructor({ mm = 1 } = {}) {
    this.mm = mm; this.layers = new Map(); this.count = 0;
    this.b = [Infinity, Infinity, -Infinity, -Infinity];
  }
  get empty() { return this.count === 0; }
  _grow(x, y) { const b = this.b; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  _layer(name) { let l = this.layers.get(name); if (!l) { l = []; this.layers.set(name, l); } return l; }
  _attrs({ stroke = '#000000', fill = null, rule = null } = {}) { return ' fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '"' + (rule ? ' fill-rule="' + rule + '"' : ''); }
  _p(x, y) { this._grow(x, y); return R(x * this.mm) + ' ' + R(-y * this.mm); }
  poly(layer, pts, opts = {}) {
    if (!pts || pts.length < 2) return;
    for (const p of pts) if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return;
    let d = 'M' + this._p(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) d += 'L' + this._p(pts[i][0], pts[i][1]);
    if (opts.closed) d += 'Z';
    this._layer(layer).push('<path d="' + d + '"' + this._attrs(opts) + '/>'); this.count++;
  }
  /** Several closed or open sub-paths in one fill (holes by even-odd). */
  polys(layer, list, opts = {}) {
    let d = '';
    for (const pts of list) {
      if (!pts || pts.length < 2) continue;
      d += 'M' + this._p(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) d += 'L' + this._p(pts[i][0], pts[i][1]);
      if (opts.closed !== false) d += 'Z';
    }
    if (d) { this._layer(layer).push('<path d="' + d + '"' + this._attrs({ rule: 'evenodd', ...opts }) + '/>'); this.count++; }
  }
  circle(layer, cx, cy, r, opts = {}) {
    if (!(r > 0) || !Number.isFinite(cx + cy + r)) return;
    this._grow(cx - r, cy - r); this._grow(cx + r, cy + r);
    this._layer(layer).push('<circle cx="' + R(cx * this.mm) + '" cy="' + R(-cy * this.mm) + '" r="' + R(r * this.mm) + '"' + this._attrs(opts) + '/>'); this.count++;
  }
  /** An arc about (cx, cy) from angle a0 to a1 (degrees, y-up); ccw = counter-clockwise from a0 to a1 (default true). */
  arc(layer, cx, cy, r, a0, a1, opts = {}) {
    if (!(r > 0) || !Number.isFinite(cx + cy + r + a0 + a1)) return;
    const ccw = opts.ccw !== false;
    let sweep = ccw ? ((a1 - a0) % 360 + 360) % 360 : -(((a0 - a1) % 360 + 360) % 360);
    if (opts.sweep !== undefined) sweep = opts.sweep;
    if (Math.abs(sweep) >= 359.999) { this.circle(layer, cx, cy, r, opts); return; }
    if (Math.abs(sweep) < 1e-9) return;
    const A0 = a0 * Math.PI / 180, A1 = A0 + sweep * Math.PI / 180;
    const x0 = cx + r * Math.cos(A0), y0 = cy + r * Math.sin(A0), x1 = cx + r * Math.cos(A1), y1 = cy + r * Math.sin(A1);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const a = A0 + (A1 - A0) * t; this._grow(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    const large = Math.abs(sweep) > 180 ? 1 : 0, sf = sweep > 0 ? 0 : 1;   // y is flipped on output: ccw (y-up) = sweep-flag 0
    const d = 'M' + this._p(x0, y0) + 'A' + R(r * this.mm) + ' ' + R(r * this.mm) + ' 0 ' + large + ' ' + sf + ' ' + R(x1 * this.mm) + ' ' + R(-y1 * this.mm);
    this._layer(layer).push('<path d="' + d + '"' + this._attrs(opts) + '/>'); this.count++;
  }
  /** Path data in y-UP file units, absolute M L C Z only (the readers that build Bezier outlines): converted like poly(). */
  path(layer, d, opts = {}) {
    const t = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || []; let out = '', i = 0, cmd = '';
    while (i < t.length) {
      if (/[MLCZ]/i.test(t[i])) { cmd = t[i++].toUpperCase(); if (cmd === 'Z') out += 'Z'; continue; }
      const n = cmd === 'C' ? 3 : 1;
      if (cmd === 'C' || cmd === 'M' || cmd === 'L') { if (!n) break; let seg = cmd; if (cmd === 'C') seg = 'C'; for (let k = 0; k < n; k++) { const x = +t[i++], y = +t[i++]; if (!Number.isFinite(x + y)) return; seg += (k ? ' ' : '') + this._p(x, y); } out += seg; if (cmd === 'M') cmd = 'L'; } else i++;
    }
    if (!out) return;
    this._layer(layer).push('<path d="' + out + '"' + this._attrs(opts) + '/>'); this.count++;
  }
  /** Path data already in output form (user units = mm, y-DOWN); bounds are taken from the numbers. */
  rawPath(layer, d, opts = {}) {
    const nums = d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
    for (let i = 0; i + 1 < nums.length; i += 2) this._grow(+nums[i] / this.mm, -nums[i + 1] / this.mm);
    this._layer(layer).push('<path d="' + d + '"' + this._attrs(opts) + '/>'); this.count++;
  }
  toSvg() {
    const b = this.b, ok = Number.isFinite(b[0]);
    const x0 = ok ? b[0] * this.mm : 0, y0 = ok ? -b[3] * this.mm : 0, w = ok ? Math.max((b[2] - b[0]) * this.mm, 1e-3) : 1, h = ok ? Math.max((b[3] - b[1]) * this.mm, 1e-3) : 1;
    let s = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="' + R(w) + 'mm" height="' + R(h) + 'mm" stroke-width="' + R(Math.max(w, h) / 800) + '" viewBox="' + R(x0) + ' ' + R(y0) + ' ' + R(w) + ' ' + R(h) + '">';
    for (const [name, items] of this.layers) s += '<g id="' + String(name).replace(/[^A-Za-z0-9_.:-]+/g, '_') + '" inkscape:label="' + String(name).replace(/[<>&"]/g, '_') + '">' + items.join('') + '</g>';
    return s + '</svg>';
  }
}
export const PEN_COLORS = ['#000000', '#ff0000', '#00a000', '#0000ff', '#00a0a0', '#c000c0', '#a0a000', '#808080', '#ff8000', '#804000'];
export { TAU };
