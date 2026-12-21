/* SPDX-License-Identifier: Apache-2.0 */
/**
 * parcel-styles.js: parcel styles (0.15): a fill, a hatch pattern with its angle and spacing, and line and label settings,
 * kept by name and given to parcels. No DOM (paintStyled only calls the canvas context it is given), so
 * bin/test-civilcraft-parcel-styles.mjs runs it in Node.
 *
 *   style = { id 'std' | 'lot' | 'row' | 'ease' | 'open' | 'ps…', name, color ('' = the layer's own), weight (mm, 0 = default),
 *             layer, fill 'none' | 'solid' | 'hatch', fillColor, strength (percent), pattern, angle (degrees),
 *             spacing (mm on paper), labels }
 *
 * The project keeps state.parcelStyles only once a style was added, changed or deleted; until then the five ready styles are
 * the list. A parcel names its style in parcel.style (none = Standard; a style that is gone = Standard).
 *
 * The patterns are made by rule: families of parallel lines, solid or dashed, anchored at the project's origin so that
 * neighbouring parcels line up. Each family line is clipped to the outline by its crossings, odd-even.
 */

import { t } from './i18n.js';
import { parcelLabels, flattenOutline, ROW_TOL } from './parcels.js';

export const STD = 'std';
export const MAX_STYLES = 200;
/** The most hatch lines (pieces) drawn for one parcel, and for all parcels together; past it the spacing is widened. */
export const MAX_HATCH = 20000;
export const MAX_HATCH_ALL = 100000;
export const MIN_SPACING = 0.3, MAX_SPACING = 100, MAX_WEIGHT = 2;
export const HATCH_WIDTH = 0.13;   // mm on paper
export const FILLS = ['none', 'solid', 'hatch'];

/** Each pattern: families of lines { a (added to the angle), period and off (in spacings, across), dash [on, off],
 *  phase and stagger (in spacings, along; stagger shifts every other line) }. */
const PATTERN_RULES = {
  lines: [{ a: 0 }],
  cross: [{ a: 0 }, { a: 90 }],
  dash: [{ a: 0, dash: [1.5, 0.75], stagger: 1.125 }],
  dots: [{ a: 0, dash: [0.12, 0.88], stagger: 0.5 }],
  double: [{ a: 0, period: 1.6 }, { a: 0, period: 1.6, off: 0.35 }],
  brick: [{ a: 0 }, { a: 90, dash: [1, 1], stagger: 1 }],
  plus: [{ a: 0, dash: [0.4, 0.6], phase: -0.2 }, { a: 90, dash: [0.4, 0.6], phase: -0.2 }],
};
export const PATTERNS = Object.keys(PATTERN_RULES);

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : d);
const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
export const cleanStyleId = (v) => (typeof v === 'string' && /^(std|lot|row|ease|open|ps\d{1,16})$/.test(v) ? v : null);
export const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, 60);
/** A layer name a DXF table takes: A to Z, 0 to 9, $ _ -, short enough for the hatch layer's "-PATT" to fit in 31. */
export function cleanLayer(v) {
  return String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9$_-]+/g, '-').slice(0, 26) || 'V-PROP';
}
export const hatchLayer = (style) => style.layer + '-PATT';
/** Labels go to the style's layer; Standard's own V-PROP keeps its labels on V-PROP-TEXT as always. */
export const textLayer = (style) => (style.layer === 'V-PROP' ? 'V-PROP-TEXT' : style.layer);

/** An untrusted style (the project file, a form) → a style | null. */
export function cleanStyle(o) {
  if (!o || typeof o !== 'object') return null;
  const id = cleanStyleId(o.id);
  if (!id) return null;
  const angle = clamp(o.angle, -3600, 3600, 45);
  return {
    id,
    name: cleanName(o.name) || t('pcs.name.new'),
    color: hex(o.color, ''),
    weight: fin(o.weight) && o.weight > 0 ? Math.min(MAX_WEIGHT, Math.max(0.05, o.weight)) : 0,
    layer: cleanLayer(o.layer),
    fill: FILLS.includes(o.fill) ? o.fill : 'none',
    fillColor: hex(o.fillColor, '#707070'),
    strength: clamp(o.strength, 5, 100, 20),
    pattern: PATTERNS.includes(o.pattern) ? o.pattern : 'lines',
    angle: ((angle % 360) + 360) % 360,
    spacing: clamp(o.spacing, MIN_SPACING, MAX_SPACING, 3),
    labels: o.labels !== false,
  };
}

export function readyStyles() {
  const s = (id, extra) => cleanStyle({ id, name: t('pcs.ready.' + id), ...extra });
  return [
    s('std', {}),
    s('lot', { weight: 0.35, layer: 'V-PROP-LOT', fill: 'solid', fillColor: '#c99a1e', strength: 18 }),
    s('row', { color: '#8a6d3b', layer: 'V-PROP-RWAY', fill: 'hatch', fillColor: '#8a6d3b', pattern: 'dash', angle: 0, spacing: 3 }),
    s('ease', { color: '#c05000', layer: 'V-PROP-ESMT', fill: 'hatch', fillColor: '#c05000', pattern: 'lines', angle: 45, spacing: 3 }),
    s('open', { color: '#2e7d32', layer: 'V-PROP-OPEN', fill: 'hatch', fillColor: '#2e7d32', pattern: 'plus', angle: 0, spacing: 5 }),
  ];
}

/** An untrusted list → styles with their ids once each, Standard always among them (first when it was missing). */
export function cleanStyles(list) {
  const out = [], seen = new Set();
  for (const o of (Array.isArray(list) ? list : []).slice(0, MAX_STYLES)) {
    const s = cleanStyle(o);
    if (s && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
  }
  if (!seen.has(STD)) out.unshift(readyStyles()[0]);
  return out;
}

export const stylesOf = (state) => (state.parcelStyles?.length ? state.parcelStyles : readyStyles());
export function styleOf(parcel, styles) {
  return styles.find((s) => s.id === parcel.style) || styles.find((s) => s.id === STD) || readyStyles()[0];
}

// ------------------------------------------------------------------ changes (inside one project.change each)
const ensure = (state) => (state.parcelStyles ||= readyStyles());
/** A new style with the settings of `from`. → the style | null (the list is full) */
export function addStyle(state, id, name, from) {
  const list = ensure(state);
  if (list.length >= MAX_STYLES) return null;
  const s = cleanStyle({ ...(from || list.find((x) => x.id === STD)), id, name });
  list.push(s);
  return s;
}
export function updateStyle(state, id, patch) {
  const list = ensure(state), i = list.findIndex((s) => s.id === id);
  if (i < 0) return false;
  list[i] = cleanStyle({ ...list[i], ...patch, id, ...(patch.name !== undefined && !cleanName(patch.name) ? { name: list[i].name } : {}) });
  return true;
}
/** Takes a style out; the parcels that had it get `give`. Standard stays. */
export function deleteStyle(state, id, give = STD) {
  if (id === STD) return false;
  const list = ensure(state);
  if (!list.some((s) => s.id === id)) return false;
  state.parcelStyles = list.filter((s) => s.id !== id);
  const to = state.parcelStyles.some((s) => s.id === give) ? give : STD;
  setParcelStyle(state, (state.parcels || []).filter((p) => p.style === id).map((p) => p.id), to);
  return true;
}
export function setParcelStyle(state, ids, styleId) {
  const set = new Set(ids);
  for (const p of state.parcels || []) if (set.has(p.id)) { if (styleId === STD) delete p.style; else p.style = styleId; }
}
export const parcelsUsing = (state, id) => (state.parcels || []).filter((p) => p.style === id);

// ------------------------------------------------------------------ the hatch
function familyLines(ring, angle, f, s) {
  const th = ((angle + (f.a || 0)) * Math.PI) / 180, snap = (v) => (Math.abs(v) < 1e-12 ? 0 : v), dx = snap(Math.cos(th)), dy = snap(Math.sin(th));   // at 90° a side along the lines stays along them
  const uv = ring.map((p) => ({ u: p.x * dx + p.y * dy, v: p.y * dx - p.x * dy }));
  return { dx, dy, uv, P: (f.period || 1) * s, off: (f.off || 0) * s };
}
/** About how many pieces a pattern gives at spacing s (the crossings of the outline halved, plus the dashes). */
function estimate(ring, area, pattern, angle, s) {
  let n = 0;
  for (const f of PATTERN_RULES[pattern]) {
    const L = familyLines(ring, angle, f, s);
    let cross = 0;
    for (let i = 0; i < L.uv.length; i++) cross += Math.abs(L.uv[(i + 1) % L.uv.length].v - L.uv[i].v);
    n += cross / (2 * L.P) + (f.dash ? area / (L.P * (f.dash[0] + f.dash[1]) * s) : 0);
  }
  return n;
}
/** The pieces of the pattern at spacing s inside the ring, or null when there would be more than `max`. */
function generate(ring, pattern, angle, s, max) {
  const out = [];
  for (const f of PATTERN_RULES[pattern]) {
    const { dx, dy, uv, P, off } = familyLines(ring, angle, f, s);
    const rows = new Map();
    for (let i = 0; i < uv.length; i++) {
      const a = uv[i], b = uv[(i + 1) % uv.length];
      if (a.v === b.v) continue;
      const k1 = Math.ceil((Math.max(a.v, b.v) - off) / P);
      for (let k = Math.ceil((Math.min(a.v, b.v) - off) / P) - 1; k <= k1; k++) {
        const c = off + k * P;
        if ((a.v <= c) === (b.v <= c)) continue;   // half open: a line through a corner is counted once, or twice where it only touches
        const u = a.u + ((b.u - a.u) * (c - a.v)) / (b.v - a.v);
        const row = rows.get(k);
        if (row) row.push(u); else rows.set(k, [u]);
      }
    }
    for (const [k, us] of rows) {
      us.sort((m, n) => m - n);
      const v = off + k * P;
      const push = (u0, u1) => { if (u1 - u0 > s * 1e-6) out.push([u0 * dx - v * dy, u0 * dy + v * dx, u1 * dx - v * dy, u1 * dy + v * dx]); };
      for (let j = 0; j + 1 < us.length; j += 2) {
        if (!f.dash) push(us[j], us[j + 1]);
        else {
          const on = f.dash[0] * s, D = (f.dash[0] + f.dash[1]) * s;
          const ph = (f.phase || 0) * s + (Math.abs(k % 2) === 1 ? (f.stagger || 0) * s : 0);
          for (let m = Math.floor((us[j] - ph) / D); m * D + ph < us[j + 1]; m++) {
            const u0 = Math.max(us[j], m * D + ph), u1 = Math.min(us[j + 1], m * D + ph + on);
            push(u0, u1);
            if (out.length > max) return null;
          }
        }
        if (out.length > max) return null;
      }
    }
  }
  return out;
}
const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += (p.x - r[0].x) * (q.y - r[0].y) - (q.x - r[0].x) * (p.y - r[0].y); } return Math.abs(a) / 2; };

/**
 * The hatch of a closed ring of straight pieces. spacing in project units. → { segs: [[x0,y0,x1,y1]…], factor }:
 * factor > 1 when the spacing had to be widened that many times to stay within `max` pieces.
 */
export function hatchSegments(ring, { pattern = 'lines', angle = 45, spacing, max = MAX_HATCH } = {}) {
  if (!Array.isArray(ring) || ring.length < 3 || !(spacing > 0) || !fin(spacing) || !PATTERN_RULES[pattern]) return { segs: [], factor: 1 };
  const area = ringArea(ring), dashed = PATTERN_RULES[pattern].some((f) => f.dash);
  let factor = 1;
  for (let i = 0; i < 6; i++) {
    const est = estimate(ring, area, pattern, angle, spacing * factor);
    if (est <= max) break;
    factor *= dashed ? Math.sqrt(est / max) : est / max;
  }
  for (let i = 0; i < 60; i++) {
    const segs = generate(ring, pattern, angle, spacing * factor, max);
    if (segs) return { segs, factor };
    factor *= 1.15;
  }
  return { segs: [], factor };
}

/** The pieces one parcel would take at its own spacing (for sharing the total cap). */
function wanted(ring, style, unitPerMm) {
  return estimate(ring, ringArea(ring), style.pattern, style.angle, style.spacing * unitPerMm);
}

const cache = new Map();
function cachedHatch(pts, ring, style, unitPerMm, max) {
  const key = JSON.stringify([pts, style.pattern, style.angle, style.spacing, unitPerMm, max]);
  let h = cache.get(key);
  if (!h) {
    if (cache.size > 4000) cache.clear();
    cache.set(key, (h = hatchSegments(ring, { pattern: style.pattern, angle: style.angle, spacing: style.spacing * unitPerMm, max })));
  }
  return h;
}

/** One parcel's scene items in its style: the fill or hatch, then the outline and (labels on) the labels. */
export function parcelItems(parcel, style, { units = 'ft', unitPerMm = 1, max = MAX_HATCH } = {}) {
  const items = [];
  let count = 0, factor = 1;
  if (style.fill !== 'none') {
    const ring = flattenOutline(parcel.pts, ROW_TOL);
    if (style.fill === 'solid') items.push({ layer: style.layer, kind: 'fill', pts: ring, color: style.fillColor, strength: style.strength });
    else {
      const h = cachedHatch(parcel.pts, ring, style, unitPerMm, max);
      count = h.segs.length; factor = h.factor;
      if (count) items.push({ layer: hatchLayer(style), kind: 'segs', segs: h.segs, color: style.fillColor, width: HATCH_WIDTH });
    }
  }
  const line = { ...(style.color ? { color: style.color } : {}), ...(style.weight ? { width: style.weight } : {}) };
  for (const it of parcelLabels(parcel, { units, unitPerMm })) {
    if (it.layer === 'V-PROP') items.push({ ...it, ...line, ...(it.inner ? { width: (style.weight || 0.25) / 2 } : {}), layer: style.layer });   // 0.16 MW.1061: the lines between a joined parcel's members: dashed, half weight
    else if (style.labels) items.push({ ...it, ...(style.color ? { color: style.color } : {}), layer: textLayer(style) });
  }
  return { items, count, factor };
}

/** Every parcel's items. → { items, report: Map(parcel id → { count, factor }) for the hatched ones } */
export function styledParcels(parcels, styles, { units = 'ft', unitPerMm = 1 } = {}) {
  const items = [], report = new Map();
  const want = new Map();
  let total = 0;
  for (const p of parcels) {
    const s = styleOf(p, styles);
    if (s.fill !== 'hatch') continue;
    const n = Math.min(MAX_HATCH, wanted(flattenOutline(p.pts, ROW_TOL), s, unitPerMm));
    want.set(p, n); total += n;
  }
  for (const p of parcels) {
    const n = want.get(p);
    const max = total > MAX_HATCH_ALL && n !== undefined ? Math.max(10, Math.floor((n / total) * MAX_HATCH_ALL)) : MAX_HATCH;
    const r = parcelItems(p, styleOf(p, styles), { units, unitPerMm, max });
    // element styles: a parcel with a style of its own (or marked existing) gets its outline and labels from it (element-scene.js)
    const st = p.es || p.existing ? { type: 'Ownership', name: p.es || '', existing: !!p.existing } : null;
    for (const it of r.items) { if (st && it.kind !== 'fill' && it.kind !== 'segs') it.st = st; items.push(it); }
    if (n !== undefined) report.set(p.id, { count: r.count, factor: r.factor });
  }
  return { items, report };
}

// ------------------------------------------------------------------ layers
const ACI_RGB = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0], [8, 128, 128, 128], [30, 255, 127, 0]];
/** The nearest of the basic drawing colors (a DXF layer takes a color number). */
export function nearestAci(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return 7;
  const c = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  let best = 7, bd = Infinity;
  for (const [n, r, g, b] of ACI_RGB) { const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}
/** `layers` (the drawing's own list) with the layers the items add, in the items' styles' colors. */
export function withStyleLayers(layers, items) {
  const have = new Set(layers.map((l) => l.name)), more = [];
  for (const it of items) {
    if (!it || have.has(it.layer)) continue;
    have.add(it.layer);
    more.push({ name: it.layer, token: 'ink2', aci: nearestAci(it.color), label: it.layer });
  }
  return more.length ? [...layers, ...more] : layers;
}

// ------------------------------------------------------------------ drawing on a canvas (the plan and the swatches)
/** A fill, a hatch, or an outline carrying its style's color or width: drawn by paintStyled, not by the layer's own pass. */
export const isStyled = (it) => it.kind === 'fill' || it.kind === 'segs' || ((it.kind === 'poly' || it.kind === 'arc') && (it.color !== undefined || it.width !== undefined || it.dash !== undefined));
/**
 * Draws styled items in a context whose transform is already project coordinates less (ox, oy). px = project units per
 * screen pixel, pxPerMm = screen pixels per mm of line weight, ink = the color of a line that names none.
 * Fills and hatches first, outlines over them.
 */
export function paintStyled(c, items, { ox = 0, oy = 0, px = 1, pxPerMm = 96 / 25.4, ink = '#34404e' } = {}) {
  c.save();
  c.setLineDash([]);
  for (const it of items) {
    if (it.kind !== 'fill' && it.kind !== 'segs') continue;
    c.beginPath();
    if (it.kind === 'fill') {
      it.pts.forEach((q, i) => (i ? c.lineTo(q.x - ox, q.y - oy) : c.moveTo(q.x - ox, q.y - oy)));
      c.closePath();
      c.globalAlpha = it.strength / 100; c.fillStyle = it.color; c.fill(); c.globalAlpha = 1;
    } else {
      for (const s of it.segs) { c.moveTo(s[0] - ox, s[1] - oy); c.lineTo(s[2] - ox, s[3] - oy); }
      c.strokeStyle = it.color; c.lineWidth = Math.max(0.8, it.width * pxPerMm) * px; c.stroke();
    }
  }
  for (const it of items) {
    if (it.kind !== 'poly' && it.kind !== 'arc') continue;
    c.beginPath();
    if (it.kind === 'poly') { it.pts.forEach((q, i) => (i ? c.lineTo(q.x - ox, q.y - oy) : c.moveTo(q.x - ox, q.y - oy))); if (it.closed) c.closePath(); }
    else c.arc(it.c.x - ox, it.c.y - oy, it.r, it.a0, it.a1, false);
    c.strokeStyle = it.color || ink; c.lineWidth = (it.width ? Math.max(0.8, it.width * pxPerMm) : 1) * px;
    c.setLineDash(it.dash ? it.dash.map((v) => v * pxPerMm * px) : []); c.stroke();
  }
  c.restore();
}

/** A preview of a style, w × h mm: a rectangle parcel through the same code as the plan (no labels). */
export function swatchItems(style, w, h) {
  const m = 0.6;
  const pts = [{ x: m, y: m }, { x: w - m, y: m }, { x: w - m, y: h - m }, { x: m, y: h - m }];
  return parcelItems({ pts, name: '' }, { ...style, labels: false }, { unitPerMm: 1, max: 2000 }).items;
}
