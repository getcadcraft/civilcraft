/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view.js — the plan view: two stacked canvases, `base` (bands + the plan scene, rebuilt only when
 * the scene changes; one Path2D per layer, several for a large one) and `over` (cursor, drafts, selection, grips — redrawn
 * on every pointer move by the page's `drawOverlay(ctx, view)`).
 *
 *   const v = new PlanView(base, over, { scene: (mmPerUnit) => scene, bands: () => [{color, loop}], underlay: (ctx, v) => {} })
 *   underlay (optional) paints map layers first, in CSS px (ctx already scaled by dpr); v.toScreen/viewBounds place them.
 *   v.fit(bounds)  v.zoomAt(sx, sy, f)  v.panBy(dx, dy)  v.toWorld(sx, sy)  v.toScreen(x, y)
 *   v.invalidate(true) after the drawing changes; v.invalidate() for the overlay only.
 *
 * Coordinates are kept relative to `origin` inside the paths (state-plane values would lose
 * precision in the canvas's float32 geometry). Labels are drawn at a fixed size on screen: the scene
 * is asked for at the current zoom rounded to a power of two (paper mm per unit), so label spacing
 * follows the zoom without rebuilding on every wheel step. Colours come from the page's theme tokens.
 */

import { paintLargeFill, LARGE_FILL } from './fill-raster.js';
import { isStyled, paintStyled } from './parcel-styles.js';
import { markerShape } from './point-markers.js';   // 0.15: point groups' markers
import { strokeCrosses } from './points-paint.js';   // PERF.81
import { createPointsPainter, WORKER_FROM } from './points-painter.js';   // PERF.81: big surveys' points drawn off the page's thread

export const PX_PER_MM = 96 / 25.4;
export const LABEL_FONT = 'Helvetica, Arial, "Liberation Sans", sans-serif';

const WIDTHS = { 'C-TOPO-MAJR': 1.5, 'C-TOPO-MINR': 0.75, 'C-TOPO-TINN': 0.6, 'C-TOPO-BRKL': 1.4, 'C-TOPO-BNDY': 1.2, 'C-TOPO-SLOP': 1, 'C-ROAD-CNTR': 2.2, 'C-ROAD-STAN': 1.2, 'C-ROAD-CORR': 1.4, 'C-GRAD-PADS': 2, 'C-GRAD-DAYL': 1.6, 'C-GRAD-SLOP': 0.6, 'C-STRM-PIPE': 2.4, 'C-STRM-STRC': 1.6, 'C-STRM-PROB': 2.8 };

/** GH civilcraft#16: a canvas drawn with the graphics card drops a stroke whose path holds more than 16 MB (Chromium, measured: 932,000 separate segments)
 *  and everything drawn after it, so a layer's lines are kept in pieces of at most this many points. A layer that fits in one piece is one path. */
export const PIECE_POINTS = 50000;
const ARC_POINTS = 16;   // an arc is counted as this many points: its curves hold no more

const grow = (b, x, y) => { if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x; if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y; };
const bounded = (o) => Object.assign(o, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

/** The layers' lines as pieces: { byLayer: Map layer → [{ path, n, minX, minY, maxX, maxY }], at(layer, x, y, n) → the piece that takes n more points of a line
 *  starting at (x, y) }. A layer of more than one piece is shared out over the ground in k × k cells, so a view zoomed in strokes only the pieces it shows. */
function layerPieces(items) {
  const byLayer = new Map(), grids = new Map();
  const gridOf = (layer) => { let g = grids.get(layer); if (!g) grids.set(layer, (g = bounded({ n: 0, k: 1, open: new Map() }))); return g; };
  for (const it of items) {
    if (it.kind !== 'poly' || it.dashed || isStyled(it) || !it.pts.length) continue;
    const g = gridOf(it.layer);
    g.n += it.pts.length; grow(g, it.pts[0].x, it.pts[0].y);
  }
  for (const g of grids.values()) g.k = Math.max(1, Math.ceil(Math.sqrt(g.n / PIECE_POINTS)));
  const at = (layer, x, y, n) => {
    const g = gridOf(layer), k = g.k, cell = (v, lo, hi) => Math.min(k - 1, Math.floor((v - lo) / (hi - lo || 1) * k));
    const key = k === 1 ? 0 : cell(y, g.minY, g.maxY) * k + cell(x, g.minX, g.maxX);
    let p = g.open.get(key);
    if (!p || p.n + n > PIECE_POINTS) {
      p = bounded({ path: new Path2D(), n: 0 });
      g.open.set(key, p);
      if (!byLayer.has(layer)) byLayer.set(layer, []);
      byLayer.get(layer).push(p);
    }
    p.n += n;
    return p;
  };
  return { byLayer, at };
}

export class PlanView {
  constructor(base, over, src) {
    this.base = base; this.over = over; this.src = src;
    this.mainBase = base;   // PERF.81: the split panes swap `base` while they paint; the points worker draws for this one only
    this.bctx = base.getContext('2d'); this.octx = over.getContext('2d');
    this.cx = 0; this.cy = 0; this.zoom = 1; this.w = 1; this.h = 1; this.dpr = 1;
    this.origin = { x: 0, y: 0 };
    this.drawOverlay = null;
    this.dirtyBase = true; this.raf = 0;
    this.sceneCache = null; this.paths = null;
    this.theme();
    if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { this.theme(); this.invalidate(true); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-space'] });
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { this.theme(); this.invalidate(true); });   // i18n-ignore: CSS media query
    new ResizeObserver(() => this.resize()).observe(base.parentElement);
    this.resize();
  }

  theme() {
    const cs = getComputedStyle(document.documentElement);
    const t = (n, d) => cs.getPropertyValue(n).trim() || d;
    const c = {
      bg: t('--sheet', '#f3f6f8'), ink: t('--ink', '#17202b'), ink2: t('--ink-2', '#34404e'), grid: t('--grid', '#d5dde5'), line: t('--line', '#7a8796'),
      action: t('--action', '#1e48c8'), red: t('--layer-red', '#b3122e'), orange: t('--layer-orange', '#a84a00'), green: t('--layer-green', '#17703a'),
      blue: t('--layer-blue', '#1e48c8'), magenta: t('--layer-magenta', '#9a1f86'), cyan: t('--layer-cyan', '#00707e'), ochre: t('--layer-ochre', '#8a6200'),
    };
    this.dark = luminance(c.bg) < 0.4;
    c.major = c.ink;
    c.minor = mix(c.ink, c.bg, this.dark ? 0.55 : 0.5);
    c.tin = mix(c.line, c.bg, 0.35);
    this.colors = c;
    this.invalidateScene();
  }
  colorOf(token) { return this.colors[token] || (/^#[0-9a-f]{6}$/i.test(token || '') ? token : this.colors.ink); }   // 0.9 SU.1080: a layer may carry its own #rrggbb (GIS symbology by attribute)

  resize() {
    const r = (this.sizeEl || this.base.parentElement).getBoundingClientRect();   // 0.12 FX.306: the active pane while the plan is split
    const first = this.w <= 1;
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.dpr = window.devicePixelRatio || 1;
    for (const cv of [this.base, this.over]) { cv.width = Math.round(this.w * this.dpr); cv.height = Math.round(this.h * this.dpr); }
    if (first && this.onFirstSize) this.onFirstSize();
    this.invalidate(true);
  }

  // ---- coordinates ----
  toScreen(x, y) { return { x: (x - this.cx) * this.zoom + this.w / 2, y: this.h / 2 - (y - this.cy) * this.zoom }; }
  toWorld(sx, sy) { return { x: (sx - this.w / 2) / this.zoom + this.cx, y: (this.h / 2 - sy) / this.zoom + this.cy }; }
  zoomAt(sx, sy, f) {
    const before = this.toWorld(sx, sy);
    this.zoom = Math.min(1e6, Math.max(1e-6, this.zoom * f));
    const after = this.toWorld(sx, sy);
    this.cx += before.x - after.x; this.cy += before.y - after.y;
    this.invalidate(true);
  }
  panBy(dx, dy) { this.cx -= dx / this.zoom; this.cy += dy / this.zoom; this.invalidate(true); }
  /** ТЗ-007: view state for Previous / Next Pan/Zoom (never part of project Undo). */
  state() { return { cx: this.cx, cy: this.cy, zoom: this.zoom }; }
  set(s) { if (!s || !Number.isFinite(s.cx) || !Number.isFinite(s.cy) || !Number.isFinite(s.zoom) || !(s.zoom > 0)) return; this.cx = s.cx; this.cy = s.cy; this.zoom = s.zoom; this.invalidate(true); }
  /** Zoom to the world rectangle a–b (Revit Zoom In Region). */
  zoomRegion(a, b) {
    if (!a || !b) return;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
    this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    this.zoom = Math.min(this.w / bw, this.h / bh) * 0.92;
    this.invalidate(true);
  }
  fit(b) {
    if (!b || !Number.isFinite(b.minX)) { this.zoom = 1; this.invalidate(true); return; }
    const bw = Math.max(b.maxX - b.minX, 1e-6), bh = Math.max(b.maxY - b.minY, 1e-6);
    this.cx = (b.minX + b.maxX) / 2; this.cy = (b.minY + b.maxY) / 2;
    this.zoom = Math.min(this.w / bw, this.h / bh) * 0.88;
    this.invalidate(true);
  }
  viewBounds() { const a = this.toWorld(0, this.h), b = this.toWorld(this.w, 0); return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }; }
  /** Paper mm per unit for the scene: the zoom rounded to a power of two. */
  mmBucket() { const mm = this.zoom / PX_PER_MM; return Math.pow(2, Math.round(Math.log2(mm))); }

  invalidateScene() { this.sceneCache = null; this.paths = null; this.dirtyBase = true; this.panes?.sceneChanged(); this.schedule(); }
  invalidate(base = false) { if (base) this.dirtyBase = true; this.schedule(); }
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }

  scene() {
    const mm = this.mmBucket();
    if (!this.sceneCache || this.sceneCache.mm !== mm) {
      const sc = this.src.scene(mm);
      this.sceneCache = { mm, scene: sc };
      this.paths = sc ? this.buildPaths(sc) : null;
    }
    return this.sceneCache.scene;
  }

  buildPaths(sc) {
    const ox = this.origin.x, oy = this.origin.y;
    const { byLayer, at } = layerPieces(sc.items), texts = [], points = [], dashed = [];
    let table = null, skip = null;
    const markers = [];   // 0.15: the points a group's marker draws, one item a marker style
    const under = [], over = [];   // 0.15 MW.840: fills and hatches under the linework, outlines in their style's color or weight over it
    for (const it of sc.items) {
      if (it.kind === 'segs' && it.color === undefined) for (const g of it.segs) { const p = at(it.layer, g[0], g[1], 2); grow(p, g[0], g[1]); grow(p, g[2], g[3]); p.path.moveTo(g[0] - ox, g[1] - oy); p.path.lineTo(g[2] - ox, g[3] - oy); }   // lines in their layer's color (the coordinate grid)
      else if (isStyled(it)) (it.kind === 'fill' || it.kind === 'segs' ? under : over).push(it);
      else if (it.kind === 'poly') {
        const pts = it.pts, m = pts.length + (it.closed ? 1 : 0);
        if (it.dashed) { dashed.push({ layer: it.layer, pts, closed: !!it.closed }); continue; }
        if (!pts.length) continue;
        // a line longer than a piece goes on in the next one from the point it stopped at: the two round ends there are the round join
        if (!it.closed || m > PIECE_POINTS) {
          for (let i = 0; i < m - 1; i += PIECE_POINTS - 1) {
            const end = Math.min(m, i + PIECE_POINTS), p = at(it.layer, pts[i].x, pts[i].y, end - i);
            for (let j = i; j < end; j++) { const q = pts[j % pts.length]; grow(p, q.x, q.y); if (j > i) p.path.lineTo(q.x - ox, q.y - oy); else p.path.moveTo(q.x - ox, q.y - oy); }
          }
          continue;
        }
        // 0.11 PERF.33: a closed line is made as a path of its own and added: closePath() on the layer's big path costs what the path already
        // holds (Chromium, measured: 10,788 closed contours of 141 points 14 s, added 0.16 s), the shape drawn is the same
        const p = at(it.layer, pts[0].x, pts[0].y, m), q0 = new Path2D();
        pts.forEach((q, i) => { grow(p, q.x, q.y); if (i) q0.lineTo(q.x - ox, q.y - oy); else q0.moveTo(q.x - ox, q.y - oy); });
        q0.closePath(); p.path.addPath(q0);
      } else if (it.kind === 'arc') {
        const p = at(it.layer, it.c.x, it.c.y, ARC_POINTS);
        grow(p, it.c.x - it.r, it.c.y - it.r); grow(p, it.c.x + it.r, it.c.y + it.r);
        p.path.moveTo(it.c.x - ox + it.r * Math.cos(it.a0), it.c.y - oy + it.r * Math.sin(it.a0));
        p.path.arc(it.c.x - ox, it.c.y - oy, it.r, it.a0, it.a1, false);
      } else if (it.kind === 'text') texts.push(it);
      else if (it.kind === 'point') points.push(it);
      else if (it.kind === 'points') { table = it.table; skip = it.skip || null; }   // 0.11: millions of survey points as one item
      else if (it.kind === 'markers') markers.push(it);
    }
    // 0.10 PERF.32: the survey points as two typed arrays (500,000 point objects were walked, projected and stroked on every paint)
    let pts;
    if (table) {   // 0.11: copied out of the point table's blocks once per version of it (a zoom step rebuilds the scene, not the points)
      const c = this.ptsCache;
      if (c && c.table === table && c.skip === skip && c.version === table.version && c.ox === ox && c.oy === oy && c.extra === points.length) pts = c.pts;
      else {
        let n = table.length + points.length;
        if (skip) for (let i = 0; i < skip.length; i++) n -= skip[i];
        const x = new Float64Array(n), y = new Float64Array(n);
        let i = 0;
        let row = 0;
        for (const b of table.blocks) for (let k = 0; k < b.n; k++, row++) { if (skip && skip[row]) continue; const o = b.irr && b.irr.get(k); x[i] = o ? o.x : b.x[k]; y[i] = o ? o.y : b.y[k]; i++; }
        for (const p of points) { x[i] = p.x; y[i] = p.y; i++; }
        pts = { n, x, y };
        this.ptsCache = { table, skip, version: table.version, ox, oy, extra: points.length, pts };
      }
    } else {
      pts = { n: points.length, x: new Float64Array(points.length), y: new Float64Array(points.length) };
      for (let i = 0; i < points.length; i++) { pts.x[i] = points[i].x; pts.y[i] = points[i].y; }
    }
    const layerToken = new Map(sc.layers.map((l) => [l.name, l.token]));
    return { byLayer, texts, points: pts, markers, dashed, under, over, layerToken, order: sc.layers.map((l) => l.name) };
  }

  paint() {
    const baseDrawn = this.dirtyBase;
    if (this.dirtyBase) { this.dirtyBase = false; this.paintBase(); }
    const ctx = this.octx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.drawOverlay) this.drawOverlay(ctx, this);
    if (baseDrawn) this.panes?.draw();   // 0.12 FX.306: the other panes of a split plan (viewports-civilcraft.js)
  }

  /** One marker style's points as one path, in screen space: the size in mm on paper, as the labels are. */
  paintMarkers(ctx, it, vb) {
    const px = it.marker.size * PX_PER_MM, shape = markerShape(it.marker.kind, px), m = px / this.zoom;
    const lox = vb.minX - m, hix = vb.maxX + m, loy = vb.minY - m, hiy = vb.maxY + m;
    const z = this.zoom, hw = this.w / 2, hh = this.h / 2;
    const inView = (i) => it.x[i] >= lox && it.x[i] <= hix && it.y[i] >= loy && it.y[i] <= hiy;
    let nIn = 0;
    for (let i = 0; i < it.x.length; i++) if (inView(i)) nIn++;
    if (!nIn) return;
    // past 20,000 in view: one marker per cell of the screen, as the plain crosses are thinned
    const cell = 6, cw = Math.ceil(this.w / cell) + 12, seen = nIn > 20000 ? new Set() : null;
    ctx.strokeStyle = it.color; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < it.x.length; i++) {
      if (!inView(i)) continue;
      const sx = (it.x[i] - this.cx) * z + hw, sy = hh - (it.y[i] - this.cy) * z;
      if (seen) { const c = Math.floor(sy / cell) * cw + Math.floor(sx / cell); if (seen.has(c)) continue; seen.add(c); }
      for (const g of shape.segs) { ctx.moveTo(sx + g[0], sy - g[1]); ctx.lineTo(sx + g[2], sy - g[3]); }
      for (const r of shape.circles) { ctx.moveTo(sx + r, sy); ctx.arc(sx, sy, r, 0, Math.PI * 2); }
      if (shape.disc) { ctx.moveTo(sx + shape.disc, sy); ctx.arc(sx, sy, shape.disc, 0, Math.PI * 2); }
    }
    if (shape.disc) { ctx.fillStyle = it.color; ctx.fill(); }
    ctx.stroke();
  }

  /** World (relative to origin) → CSS px, as a canvas transform scaled by dpr. */
  worldTransform(ctx) {
    const z = this.zoom, d = this.dpr;
    ctx.setTransform(z * d, 0, 0, -z * d, (this.w / 2 - (this.cx - this.origin.x) * z) * d, (this.h / 2 + (this.cy - this.origin.y) * z) * d);
  }

  /** Stroke a layer's pieces px wide on screen; a piece wholly outside the view is left out. */
  strokePieces(ctx, pieces, px) {
    const vb = this.viewBounds(), m = (px + 2) / this.zoom;
    ctx.lineWidth = px / this.zoom;
    for (const p of pieces) if (p.maxX >= vb.minX - m && p.minX <= vb.maxX + m && p.maxY >= vb.minY - m && p.minY <= vb.maxY + m) ctx.stroke(p.path);
  }

  paintBase() {
    const ctx = this.bctx, C = this.colors;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, this.base.width, this.base.height);
    // map layers (GIS, docs/GIS-SPEC.md §4) under everything: the page's underlay(ctx, view) draws them in CSS px
    this.mapPainted = false;   // Per paint: a split pane or the next frame may have no imagery.
    if (this.src.underlay) { ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.src.underlay(ctx, this); ctx.restore(); }
    this.scene();
    // Grey sample lines can match imagery in either theme. Draw their backing
    // before bands and vectors so it cannot erase crossing breaklines or axes.
    const samples = this.mapPainted && this.paths?.byLayer.get('C-ROAD-SCTN');
    if (samples) {
      ctx.save();
      this.worldTransform(ctx);
      ctx.lineCap = 'round';
      ctx.strokeStyle = C.bg;
      this.strokePieces(ctx, samples, 3);
      ctx.restore();
    }
    // elevation bands under the linework
    const bands = this.src.bands?.();
    if (bands?.length > LARGE_FILL && bands.large) paintLargeFill(ctx, this, bands, this.dark ? 0.55 : 0.6);   // a very large slope direction fill: fill-raster.js
    else if (bands?.length) {
      this.worldTransform(ctx);
      const ox = this.origin.x, oy = this.origin.y;
      const byColor = new Map();
      for (const b of bands) { let p = byColor.get(b.color); if (!p) byColor.set(b.color, (p = new Path2D())); const L = b.loop; p.moveTo(L[0] - ox, L[1] - oy); for (let i = 2; i < L.length; i += 2) p.lineTo(L[i] - ox, L[i + 1] - oy); }   // 0.11 PERF.33: no closePath (only filled, and a fill closes every piece itself; closePath on a big path costs what it holds)
      ctx.globalAlpha = this.dark ? 0.55 : 0.6;
      for (const [color, p] of byColor) { ctx.fillStyle = color; ctx.fill(p); }
      ctx.globalAlpha = 1;
    }
    const P = this.paths;
    if (!P) return;
    this.worldTransform(ctx);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const style = { ox: this.origin.x, oy: this.origin.y, px: 1 / this.zoom, pxPerMm: PX_PER_MM, ink: this.colorOf('ink2') };
    if (P.under.length) paintStyled(ctx, P.under, style);
    for (const name of P.order) {
      const pieces = P.byLayer.get(name);
      if (!pieces) continue;
      ctx.strokeStyle = this.colorOf(P.layerToken.get(name));
      this.strokePieces(ctx, pieces, WIDTHS[name] || 1);
    }
    if (P.over.length) paintStyled(ctx, P.over, style);
    for (const d of P.dashed) {
      ctx.strokeStyle = this.colorOf(P.layerToken.get(d.layer));
      ctx.lineWidth = 1.4 / this.zoom;
      ctx.setLineDash([6 / this.zoom, 4 / this.zoom]);
      ctx.beginPath(); d.pts.forEach((q, i) => (i ? ctx.lineTo(q.x - this.origin.x, q.y - this.origin.y) : ctx.moveTo(q.x - this.origin.x, q.y - this.origin.y))); if (d.closed) ctx.closePath(); ctx.stroke();   // 0.13 FX.845: a closed line draws its closing side too
      ctx.setLineDash([]);
    }
    // points and labels in screen space
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const vb = this.viewBounds(), m = 40 / this.zoom;
    const inView = (x, y) => x >= vb.minX - m && x <= vb.maxX + m && y >= vb.minY - m && y <= vb.maxY + m;
    if (P.points.n) {
      // PERF.81 (s-2887): a big survey's crosses are drawn by a worker (points-painter.js) on the main plan; the split panes
      // and small surveys draw them here. The same strokeCrosses either way.
      const color = this.colorOf('green');
      let done = false;
      if (this.base === this.mainBase && P.points.n >= WORKER_FROM) {
        this.pointsPainter ||= createPointsPainter({ onPainted: () => this.invalidate(true) });
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        done = this.pointsPainter.paint(ctx, this, P.points, color);
        ctx.restore();
      }
      if (!done) strokeCrosses(ctx, P.points, { zoom: this.zoom, cx: this.cx, cy: this.cy, w: this.w, h: this.h, color });
    }
    for (const m of P.markers) this.paintMarkers(ctx, m, vb);
    ctx.textBaseline = 'alphabetic';
    // 0.10 PERF.32: point labels only while fewer than 4,000 are in view (past that they are an unreadable smear and cost a text draw each)
    let nodeText = 0;
    for (const t of P.texts) if (t.layer === 'V-NODE-TEXT' && inView(t.x, t.y) && ++nodeText > 4000) break;
    const skipNodeText = nodeText > 4000, widths = new Map();
    for (const t of P.texts) {
      if (skipNodeText && t.layer === 'V-NODE-TEXT') continue;
      if (!inView(t.x, t.y)) continue;
      const s = this.toScreen(t.x, t.y), fs = t.mm * PX_PER_MM / 0.72;
      ctx.save();
      ctx.translate(s.x, s.y); ctx.rotate(-(t.rot || 0));
      ctx.font = '600 ' + fs.toFixed(1) + 'px ' + (t.font ? '"' + t.font + '", ' : '') + LABEL_FONT;
      ctx.textAlign = t.align === 'center' ? 'center' : t.align === 'right' ? 'right' : 'left';
      const y = t.middle ? fs * 0.36 : 0;
      if (t.mask) {
        const wk = ctx.font + t.text; let w = widths.get(wk); if (w === undefined) widths.set(wk, (w = ctx.measureText(t.text).width));
        const x0 = t.align === 'center' ? -w / 2 : t.align === 'right' ? -w : 0;
        ctx.fillStyle = this.colors.bg; ctx.fillRect(x0 - 2, y - fs * 0.8, w + 4, fs * 0.95);
      }
      ctx.fillStyle = t.color || this.colorOf(P.layerToken.get(t.layer));
      ctx.fillText(t.text, 0, y);
      ctx.restore();
    }
  }
}

export function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
export function mix(a, b, t) {
  const p = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join('');
}
