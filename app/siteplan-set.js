/* SPDX-License-Identifier: Apache-2.0 */
/**
 * siteplan-set.js — the Site plan set (MW.1682): numbered sheets (cover and index, site, grading, utility, erosion and sediment
 * control, planting, exterior lighting) with one title block, as the pages of one PDF. No DOM; bin/test-civilcraft-sheets.mjs
 * drives it. The window is siteplan-ui.js. Sheets are planSheet (plot.js) with its title strip replaced by the block drawn here.
 *
 *   state.siteplanSet = cleanSet(o): { prefix, start, paper ('' = units' own), scale ('' = fit the site), mode 'fit' | 'tiles',
 *     off: [kinds unticked], notes, title: { project, client, address, date, drawnBy, checkedBy, revisions: [{ no, date, note }] } }
 *
 *   availability(project, { lighting, lightingState }) → { kind: null (can be drawn) | reason }
 *   siteExtents(project, lighting) → box | null
 *   tileGrid(box, tw, th) → { cols, rows, tiles: [{ index, r, c, minX, maxX, minY, maxY }] }   (row 0 is the north row)
 *   buildSet(project, { set, scene(mmPerUnit), species, lighting, lightingState, today }) → { sheets, entries, scale, tiles, paper }
 */
import { planSheet, orient, paperBy, PAPERS, scalesFor, MARGIN, RGB, winAnsi } from './plot.js';
import { plantingLegend } from './landscape/sheets.js';
import { schedule, speciesIndex, sceneItems as plantItems } from './landscape/planting.js';
import { hardSceneItems } from './landscape/hardscape.js';
import * as PK from './parking.js';
import { placeLabels } from './landscape/plant-labels.js';
import { parcelLabels, centroid } from './parcels.js';
import { planItems as massItems } from './massing.js';
import { envelope } from './zoning.js';
import { erosionItems, erosionSchedule, scheduleRows, legendItems, kindsOf, layerOf } from './erosion.js';
import { computeLot } from './parking-apply.js';
import { w } from './siteplan-words.js';
import { t } from './i18n.js';

export const MAX_TILES = 60;   // tiles of one plan; past it the set takes the scale that fits, and says so
export const KINDS = ['cover', 'site', 'grading', 'utility', 'erosion', 'planting', 'lighting'];
const INK = '#000000', GREY = '#6b6b6b';
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);

export function cleanSet(o) {
  o = o && typeof o === 'object' ? o : {};
  const tt = o.title && typeof o.title === 'object' ? o.title : {};
  const revisions = (Array.isArray(tt.revisions) ? tt.revisions : []).slice(0, 30).map((r) => ({ no: str(r?.no, 8), date: str(r?.date, 20), note: str(r?.note, 160) }));
  return {
    prefix: typeof o.prefix === 'string' ? str(o.prefix, 8) : 'C-',
    start: Number.isInteger(o.start) && o.start >= 0 && o.start <= 99999 ? o.start : 100,
    paper: PAPERS.some((p) => p.key === o.paper) ? o.paper : '',
    scale: str(o.scale, 16),
    mode: o.mode === 'tiles' ? 'tiles' : 'fit',
    off: (Array.isArray(o.off) ? o.off : []).filter((k) => KINDS.includes(k) && k !== 'cover'),
    notes: String(o.notes ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').slice(0, 3000),
    title: { project: str(tt.project), client: str(tt.client), address: str(tt.address, 200), date: str(tt.date, 20), drawnBy: str(tt.drawnBy, 60), checkedBy: str(tt.checkedBy, 60), revisions },
  };
}
export const paperFor = (set, units) => set.paper || (units === 'm' ? 'a1' : 'arch-d');

// ------------------------------------------------------------------ what there is to draw
const hasUtility = (s) => !!(s.network?.pipes?.length || s.network?.structures?.length || s.water?.nodes?.length || s.utilities?.runs?.length || s.utilities?.nodes?.length);
const onErosion = (s) => (s.erosion || []).filter((r) => r.on);
const hasPlanting = (ls) => !!(ls && (ls.plants?.length || ls.beds?.length || ls.hedges?.length || ls.areas?.length));
const hasSite = (s) => !!(s.parcels?.length || s.pads?.length || s.masses?.length || s.parking?.length || s.landscape?.hardscape?.length || s.alignments?.length);

/** lighting = the add-on's outdoor plan (or null); lightingState 'noaddon' | 'nolayout' says why there is none. */
export function availability(project, { lighting = null, lightingState = 'noaddon' } = {}) {
  const s = project.state;
  return {
    cover: null,
    site: hasSite(s) ? null : w('sp.why.site'),
    grading: project.eg().surface ? null : w('sp.why.grading'),
    utility: hasUtility(s) ? null : w('sp.why.utility'),
    erosion: onErosion(s).length || s.ponds?.length ? null : w('sp.why.erosion'),
    planting: hasPlanting(s.landscape) ? null : w('sp.why.planting'),
    lighting: lighting?.luminaires?.length ? null : w(lightingState === 'nolayout' ? 'sp.why.nolayout' : 'sp.why.noaddon'),
  };
}

// ------------------------------------------------------------------ the add-on's outdoor layout, in the project's units
/** raw = globalThis.ccLightingOutdoor() (millimetres from its area's corner). null when it belongs to another drawing. */
export function lightingPlan(project, raw) {
  if (!raw?.origin || !raw.luminaires?.length) return null;
  const units = project.state.units === 'm' ? 'm' : 'ft';
  if (raw.origin.units !== units) return null;
  const k = units === 'm' ? 1000 : 304.8, at = (x, y) => ({ x: raw.origin.x + x / k, y: raw.origin.y + y / k });
  const names = [...new Set(raw.luminaires.map((L) => L.name))], tagOf = (n) => String.fromCharCode(65 + (names.indexOf(n) % 26));
  const plan = {
    outline: (raw.outline || []).map(([x, y]) => at(x, y)),
    luminaires: raw.luminaires.map((L) => ({ ...at(L.x, L.y), tag: tagOf(L.name), name: L.name, lumens: L.lumens, watts: L.watts })),
    grid: (raw.grid || []).map((p) => ({ ...at(p.x, p.y), v: p.v })),
    iso: (raw.iso || []).map((i) => ({ level: i.level, lines: i.segments.map((g) => g.map(([x, y]) => at(x, y))) })),
    min: raw.min, max: raw.max, avg: raw.avg,
    schedule: names.map((n) => { const mine = raw.luminaires.filter((L) => L.name === n); return { tag: tagOf(n), name: n, qty: mine.length, lumens: mine[0].lumens, watts: mine[0].watts }; }),
  };
  const ext = siteExtents(project);
  if (ext && !plan.luminaires.some((p) => p.x >= ext.minX && p.x <= ext.maxX && p.y >= ext.minY && p.y <= ext.maxY)) return null;
  return plan;
}

// ------------------------------------------------------------------ extents and tiles
export function siteExtents(project, lighting = null) {
  const s = project.state, pts = [];
  const add = (p) => { if (p && fin(p.x) && fin(p.y)) pts.push(p); };
  for (const p of s.parcels || []) p.pts.forEach(add);
  for (const p of s.pads || []) p.pts.forEach(add);
  for (const m of s.masses || []) m.pts.forEach(add);
  for (const r of s.parking || []) (r.boundary || []).forEach(add);
  for (const n of s.network?.structures || []) add(n);
  for (const n of s.water?.nodes || []) add(n);
  for (const r of s.utilities?.runs || []) r.pts.forEach(add);
  for (const h of s.landscape?.hardscape || []) (h.pts || []).forEach(add);
  for (const b of s.landscape?.beds || []) (b.pts || []).forEach(add);
  for (const q of s.landscape?.plants || []) add(q);
  for (const a of s.alignments || []) (a.pis || []).forEach(add);
  for (const r of s.erosion || []) { (r.geom?.pts || []).forEach((q) => add({ x: q[0], y: q[1] })); if (r.geom?.at) add({ x: r.geom.at[0], y: r.geom.at[1] }); }
  for (const L of lighting?.luminaires || []) add(L);
  if (!pts.length) { const sf = project.eg().surface; if (sf) for (const loop of sf.outline()) loop.forEach(add); }
  if (!pts.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const pad = Math.max(maxX - minX, maxY - minY) * 0.04 || 1;
  return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
}
/** Tiles of tw × th (ground units) centred over the box; row 0 is the north row, numbered left to right, top to bottom. */
export function tileGrid(box, tw, th) {
  const cols = Math.max(1, Math.ceil((box.maxX - box.minX) / tw - 1e-9)), rows = Math.max(1, Math.ceil((box.maxY - box.minY) / th - 1e-9));
  const x0 = (box.minX + box.maxX) / 2 - (cols * tw) / 2, y1 = (box.minY + box.maxY) / 2 + (rows * th) / 2;
  const tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tiles.push({ index: r * cols + c + 1, r, c, minX: x0 + c * tw, maxX: x0 + (c + 1) * tw, minY: y1 - (r + 1) * th, maxY: y1 - r * th });
  return { cols, rows, tiles };
}

// ------------------------------------------------------------------ drawing helpers (page millimetres)
const line = (sh, pts, width = 0.18, color = INK, extra = {}) => sh.chrome.push({ color, width, pts, ...extra });
const box = (sh, x0, y0, x1, y1, width = 0.25, color = INK) => line(sh, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], width, color, { closed: true });
const text = (sh, x, y, s, h = 2.2, align = 'left', color = INK, rot = 0) => sh.chromeTexts.push({ color, x, y, h, rot, text: String(s), align });
export const textWidth = (s, h) => (winAnsi(s).width / 1000) * (h / 0.72);
/** s cut into lines no wider than `width` mm. */
export function wrap(s, width, h, max = 20) {
  const out = [];
  for (const para of String(s).split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? cur + ' ' + word : word;
      if (textWidth(next, h) <= width) { cur = next; continue; }
      if (cur) out.push(cur);
      cur = word;
      while (cur.length > 1 && textWidth(cur, h) > width) { let n = cur.length - 1; while (n > 1 && textWidth(cur.slice(0, n), h) > width) n--; out.push(cur.slice(0, n)); cur = cur.slice(n); }
    }
    out.push(cur);
  }
  return out.slice(0, max);
}
const fit = (s, width, h) => { s = String(s); if (textWidth(s, h) <= width) return s; while (s.length > 1 && textWidth(s + '…', h) > width) s = s.slice(0, -1); return s + '…'; };

/** A ruled table at (x0, top y). cols [{ head, w (share), right }]. Returns { y (under the table), rest (rows that did not fit above yMin) }. */
export function table(sh, x0, x1, y, cols, rows, { h = 1.8, yMin = 20, title = '' } = {}) {
  const rowH = h * 2.3, total = cols.reduce((a, c) => a + c.w, 0), W = x1 - x0;
  if (title) { text(sh, x0, y - 3, title, 2.6); y -= 5; }
  const room = Math.max(0, Math.floor((y - yMin) / rowH) - 1), shown = rows.slice(0, room);
  const cells = (vals, yy) => { let x = x0; cols.forEach((c, i) => { const cw = (c.w / total) * W; text(sh, c.right ? x + cw - 1 : x + 1, yy, fit(vals[i] ?? '', cw - 2, h), h, c.right ? 'right' : 'left'); x += cw; }); };
  const top = y;
  cells(cols.map((c) => c.head), y - rowH + h * 0.6);
  line(sh, [{ x: x0, y: y - rowH }, { x: x1, y: y - rowH }], 0.3);
  y -= rowH;
  for (const r of shown) { cells(r, y - rowH + h * 0.6); y -= rowH; line(sh, [{ x: x0, y }, { x: x1, y }], 0.1, GREY); }
  box(sh, x0, y, x1, top, 0.2);
  return { y: y - 4, rest: rows.slice(shown.length) };
}

// ------------------------------------------------------------------ the title block
function titleBlock(sh, tb, info) {
  const { x0, x1, y0, y1 } = sh.block, W = x1 - x0, pad = 2.5, iw = W - 2 * pad, x = x0 + pad;
  box(sh, x0, y0, x1, y1, 0.5);
  const rule = (yy) => line(sh, [{ x: x0, y: yy }, { x: x1, y: yy }], 0.25);
  let y = y0;
  // sheet number and count, at the foot
  text(sh, x, y + 19, w('sp.tb.number'), 1.7, 'left', GREY);
  text(sh, x, y + 8.5, info.number, Math.min(9, (iw * 0.72) / Math.max(1, textWidth(info.number, 1))), 'left');
  text(sh, x, y + 2.5, w('sp.tb.of', { n: info.n, total: info.total }), 2.2);
  y += 23; rule(y);
  // sheet title
  const title = wrap(info.title, iw, 3.6, 3);
  title.slice().reverse().forEach((l, i) => text(sh, x, y + 3 + i * 5, l, 3.6));
  text(sh, x, y + 3 + title.length * 5 + 0.5, w('sp.tb.title'), 1.7, 'left', GREY);
  y += 9 + title.length * 5; rule(y);
  // scale and bar
  text(sh, x, y + 9.5, w('sp.tb.scale'), 1.7, 'left', GREY);
  text(sh, x, y + 5.5, info.scale, 2.6);
  if (info.bar) {
    const { len, mm, unit } = info.bar, bx = x, by = y + 1.6;
    line(sh, [{ x: bx, y: by + 1.5 }, { x: bx, y: by }, { x: bx + mm, y: by }, { x: bx + mm, y: by + 1.5 }], 0.35);
    line(sh, [{ x: bx + mm / 2, y: by }, { x: bx + mm / 2, y: by + 1 }], 0.25);
    text(sh, bx + mm + 2, by - 0.3, `0 - ${len} ${unit}`, 1.8);
  }
  y += 14; rule(y);
  // date and people
  for (const [k, v] of [['sp.tb.checked', tb.checkedBy], ['sp.tb.drawn', tb.drawnBy], ['sp.tb.date', tb.date || info.today]]) { text(sh, x, y + 2, w(k), 1.7, 'left', GREY); text(sh, x + iw * 0.34, y + 2, fit(v, iw * 0.66, 2.4), 2.4); y += 6; }
  y += 1; rule(y);
  // revisions, newest rows kept when there are more than the room shows
  const revs = tb.revisions.filter((r) => r.no || r.date || r.note).slice(-6), rh = 4;
  const top = y + (revs.length + 2) * rh + 1;
  text(sh, x, top - 3, w('sp.tb.rev'), 2.2);
  const cols = [0, iw * 0.12, iw * 0.34];
  let ry = top - rh * 2;
  ['sp.tb.rev.no', 'sp.tb.rev.date', 'sp.tb.rev.note'].forEach((k, i) => text(sh, x + cols[i], ry + 1, w(k), 1.6, 'left', GREY));
  for (const r of revs) { ry -= rh; text(sh, x + cols[0], ry + 1, fit(r.no, iw * 0.11, 1.8), 1.8); text(sh, x + cols[1], ry + 1, fit(r.date, iw * 0.21, 1.8), 1.8); text(sh, x + cols[2], ry + 1, fit(r.note, iw * 0.66, 1.8), 1.8); }
  y = top; rule(y);
  // address, client, project
  for (const [k, v, h] of [['sp.tb.address', tb.address, 2.4], ['sp.tb.client', tb.client, 2.8], ['sp.tb.project', tb.project, 3.6]]) {
    const ls = wrap(v, iw, h, 3);
    ls.slice().reverse().forEach((l, i) => text(sh, x, y + 2.5 + i * h * 1.4, l, h));
    const top2 = y + 2.5 + ls.length * h * 1.4;
    text(sh, x, top2 + 0.3, w(k), 1.7, 'left', GREY);
    y = top2 + 4; rule(y);
  }
  // a space for a stamp, above everything else
  if (y1 - y > 12) text(sh, x, y1 - 4, w('sp.tb.stamp'), 1.7, 'left', GREY);
}
function scaleBar(scale, units) {
  const s = scale.mmPerUnit, want = 40 / s, pow = Math.pow(10, Math.floor(Math.log10(want)));
  const len = [1, 2, 5, 10].map((m) => m * pow).filter((v) => v <= want).pop() || pow;
  return { len, mm: len * s, unit: units === 'm' ? 'm' : 'ft' };
}
function northArrow(sh, x, y) {
  line(sh, [{ x, y: y - 6 }, { x, y: y + 8 }], 0.35);
  line(sh, [{ x: x - 3, y: y + 3 }, { x, y: y + 8 }, { x: x + 3, y: y + 3 }], 0.35);
  text(sh, x, y + 10, 'N', 3, 'center');   // i18n-ignore: north arrow letter (symbol)
}

// ------------------------------------------------------------------ items (ground units) for each plan
const byPrefix = (items, list) => items.filter((it) => list.some((p) => String(it.layer).startsWith(p)));
const poly = (layer, pts, extra = {}) => ({ layer, kind: 'poly', pts, ...extra });
const word = (layer, x, y, s, extra = {}) => ({ layer, kind: 'text', x, y, rot: 0, mm: 1.8, align: 'center', middle: true, text: s, color: INK, ...extra });
const circlePts = (c, r, n = 24) => Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));
const readable = (a) => (Math.cos(a) < -1e-9 || (Math.abs(Math.cos(a)) <= 1e-9 && Math.sin(a) < 0) ? a + Math.PI : a);
const pathLen = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
export function pointAt(pts, f) {
  let d = f * pathLen(pts);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= L || i === pts.length - 1) { const k = L ? Math.min(1, d / L) : 0; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dir: Math.atan2(b.y - a.y, b.x - a.x) }; }
    d -= L;
  }
  return { x: pts[0].x, y: pts[0].y, dir: 0 };
}
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const rotBox = (x, y, rot, len, h) => { const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), hw = (len * c + h * s) / 2, hh = (len * s + h * c) / 2; return { x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh }; };
/**
 * A label along a line: tried at several places along it (the middle first) until it sits on no label already there.
 * taken is the list of boxes in ground units and grows. u = ground units per page mm.
 */
export function alongLabel(pts, s, { u, mm = 1.7, off = 1.4, taken, layer, color = INK }) {
  const h = mm * u, len = s.length * h * 0.62;
  let first = null;
  for (const f of [0.5, 0.35, 0.65, 0.22, 0.78, 0.12, 0.88]) {
    const p = pointAt(pts, f), rot = readable(p.dir), nx = -Math.sin(rot), ny = Math.cos(rot);
    for (const side of [1, -1]) {
      const x = p.x + nx * side * (off * u + h / 2), y = p.y + ny * side * (off * u + h / 2), b = rotBox(x, y, rot, len, h);
      const it = word(layer, x, y, s, { rot, mm, color });
      if (!taken.some((q) => overlap(q, b))) { taken.push(b); return it; }
      first ||= { it, b };
    }
  }
  taken.push(first.b);
  return first.it;
}
/** Point labels placed by the landscape label placer (moved out and led back when they would sit on each other). */
function pointLabels(reqs, { u, mm = 1.8, taken, layer, color = INK }) {
  const h = mm * u, out = [];
  if (!reqs.length) return out;
  for (const p of placeLabels(reqs.map((r, i) => ({ id: i, ax: r.x, ay: r.y, r: r.r ?? 1.2 * u, lines: r.lines, leader: false })), { h, fixed: taken })) {
    taken.push(p.box);
    p.lines.forEach((l, k) => out.push(word(layer, p.x, p.y - k * h * 1.25, l, { mm, align: p.align, middle: false, color })));
    if (p.leader) out.push(poly(layer, [p.leader.from, p.leader.to], { color: GREY, width: 0.1 }));
  }
  return out;
}

const fix = (v, n = 2) => (fin(v) ? v.toFixed(n) : '-');
function landscapeItems(project, u, index, { plants = true, paving = true } = {}) {
  const ls = project.state.landscape, units = project.state.units, items = [];
  if (!ls) return items;
  if (paving) items.push(...hardSceneItems(ls, project.eg().surface, units, { unitPerMm: u }));
  if (plants) items.push(...plantItems(ls, index, units, { unitPerMm: u }));
  return items;
}
function parkingItems(project, u) {
  const out = [];
  for (const rec of project.state.parking || []) {
    try { const { layout, drains } = computeLot(rec, { units: project.state.units }); out.push(...PK.sceneItems(layout, drains, { mmPerUnit: 1 / u })); } catch { /* a lot that no longer lays out keeps its outline */ }
    out.push(poly('C-SITE-PARK', rec.boundary, { closed: true, width: 0.35 }));
  }
  return out;
}
const lotStalls = (project) => {
  const out = [];
  for (const rec of project.state.parking || []) {
    try {
      const { layout } = computeLot(rec, { units: project.state.units });
      const c = layout.counts || {}, n = c.total ?? (layout.stalls || []).length;
      out.push({ at: centroid(rec.boundary), n, a: c.accessible || 0, name: rec.name || '' });
    } catch { /* a lot that no longer lays out is drawn without its count */ }
  }
  return out;
};

function siteItems(project, scene, u, index) {
  const s = project.state, U = s.units;
  const items = byPrefix(scene.items, ['C-GRAD-PADS', 'C-GRAD-WALL', 'C-ROAD-']).filter((it) => !(it.kind === 'text' && it.layer === 'C-GRAD-PADS')).map((it) => ({ ...it, color: it.color || INK }));
  items.push(...landscapeItems(project, u, index, { plants: false }).map((it) => ({ ...it, color: '#555555' })));
  items.push(...parkingItems(project, u).map((it) => ({ ...it, color: '#444444' })));
  // a pad's name and height go along its lower edge, clear of the building's own name at the middle
  for (const p of s.pads || []) {
    const c = centroid(p.pts), low = Math.min(...p.pts.map((q) => q.y));
    items.push(word('C-GRAD-PADS', c.x, low + 2.2 * u, `${p.name || t('scene.pad.default')}  ${w('sp.padz', { z: fix(Number(p.z)) })}`, { mm: 1.7, mask: true }));
  }
  for (const p of s.parcels || []) items.push(...parcelLabels(p, { units: U, unitPerMm: u }).map((it) => ({ ...it, color: it.kind === 'text' ? INK : '#1a1a1a', width: it.kind === 'text' ? undefined : 0.6 })));
  for (const z of s.zoning || []) {
    const p = (s.parcels || []).find((q) => q.id === z.parcel);
    const env = p && envelope(p, z);
    if (!env?.poly?.length || env.poly.length < 3) continue;
    items.push(poly('C-SITE-SETB', env.poly, { closed: true, dash: [2.5, 1.5], color: '#7a1f7a', width: 0.3 }));
    const q = pointAt([env.poly[0], env.poly[1]], 0.5);
    items.push(word('C-SITE-SETB', q.x, q.y + 1.2 * u, w('sp.setback'), { mm: 1.5, rot: readable(q.dir), color: '#7a1f7a' }));
  }
  for (const m of s.masses || []) items.push(...massItems(m, { units: U, unitPerMm: u }).map((it) => ({ ...it, color: INK, width: 0.7 })));
  for (const l of lotStalls(project)) {
    items.push(word('C-SITE-PARK', l.at.x, l.at.y, l.name, { mm: 2.2, mask: true }));
    items.push(word('C-SITE-PARK', l.at.x, l.at.y - 3.4 * u, w('sp.stalls', { n: l.n, a: l.a }), { mm: 1.8, mask: true }));
  }
  return items;
}

/** The runs of a contour where the graded ground differs from the existing ground (elsewhere the dashed existing contour says it). */
export function changedRuns(c, eg, tol) {
  const pts = c.closed ? [...c.pts, c.pts[0]] : c.pts, runs = [];
  let cur = null, prev = null;
  const differs = (p) => { const z = eg.elevationAt(p.x, p.y); return !fin(z) || Math.abs(z - c.z) > tol; };
  for (const p of pts) {
    const d = differs(p);
    if (d) { if (!cur) { cur = prev ? [prev] : []; runs.push(cur); } cur.push(p); } else if (cur) { cur.push(p); cur = null; }
    prev = p;
  }
  return runs.filter((r) => r.length >= 2);
}
export function contourSets(project) {
  const d = project.state.display, eg = project.eg().surface, fg = project.graded().surface;
  const interval = Number(d.interval) || 1, major = interval * (Number(d.major) || 5);
  const isMajor = (z) => Math.abs(z / major - Math.round(z / major)) < 1e-6;
  const existing = eg ? project.contoursOf(eg).map((c) => ({ ...c, major: isMajor(c.z) })) : [];
  const proposed = [];
  if (eg && fg && fg !== eg) for (const c of project.contoursOf(fg)) for (const run of changedRuns(c, eg, Math.max(0.02, interval * 0.02))) proposed.push({ z: c.z, pts: run, major: isMajor(c.z) });
  return { existing, proposed, interval };
}
function gradingItems(project, scene, u) {
  const s = project.state, items = byPrefix(scene.items, ['C-GRAD-PADS', 'C-GRAD-WALL', 'C-GRAD-DAYL', 'C-GRAD-SLOP', 'L-GRAD-', 'C-ROAD-CORR']).filter((it) => !(it.kind === 'text' && it.layer === 'C-GRAD-PADS')).map((it) => ({ ...it, color: it.color || INK }));
  for (const p of s.parcels || []) items.push(poly('V-PROP', p.pts, { closed: true, color: GREY, width: 0.3 }));
  const sets = contourSets(project), dec = sets.interval % 1 ? 2 : 0, taken = [];
  const contour = (c, ex) => {
    items.push(poly(ex ? 'C-TOPO-EXST' : 'C-TOPO-PROP', c.pts, { closed: !!c.closed && ex, color: ex ? '#808080' : INK, width: c.major ? (ex ? 0.3 : 0.55) : ex ? 0.13 : 0.22, ...(ex ? { dash: [1.6, 1] } : {}) }));
    if (c.major && pathLen(c.pts) > 25 * u) items.push(alongLabel(c.pts, fix(c.z, dec), { u, mm: 1.8, off: -0.9, taken, layer: ex ? 'C-TOPO-EXST' : 'C-TOPO-PROP', color: ex ? '#606060' : INK }));
  };
  for (const c of sets.existing) contour(c, true);
  for (const c of sets.proposed) contour(c, false);
  // spot elevations: each pad's corners, and its finished height at the middle
  const spots = [];
  for (const p of s.pads || []) {
    const c = centroid(p.pts);
    items.push(word('C-GRAD-PADS', c.x, c.y + 1.4 * u, p.name || t('scene.pad.default'), { mm: 2.2, mask: true }));
    items.push(word('C-GRAD-PADS', c.x, c.y - 1.8 * u, w('sp.padz', { z: fix(Number(p.z)) }), { mm: 2, mask: true }));
    taken.push({ x0: c.x - 14 * u, x1: c.x + 14 * u, y0: c.y - 4 * u, y1: c.y + 4 * u });
    p.pts.forEach((q) => {
      const z = fin(q.z) ? q.z : Number(p.z);
      items.push(poly('C-GRAD-SPOT', [{ x: q.x - 0.8 * u, y: q.y }, { x: q.x + 0.8 * u, y: q.y }], { color: INK }), poly('C-GRAD-SPOT', [{ x: q.x, y: q.y - 0.8 * u }, { x: q.x, y: q.y + 0.8 * u }], { color: INK }));
      spots.push({ x: q.x, y: q.y, lines: [fix(z)] });
    });
  }
  items.push(...pointLabels(spots, { u, mm: 1.6, taken, layer: 'C-GRAD-SPOT' }));
  return { items, sets };
}

const LETTER = { storm: 'SD', sanitary: 'SS', water: 'W', sewer: 'SS', gas: 'G', power: 'E', telecom: 'T' };
const STYLE = { storm: { color: '#0b6a75', width: 0.6 }, sanitary: { color: '#3a7a1f', width: 0.6, dash: [6, 1.5] }, sewer: { color: '#3a7a1f', width: 0.6, dash: [6, 1.5] }, water: { color: '#1e48c8', width: 0.45, dash: [3, 1.2] }, gas: { color: '#a07800', width: 0.4, dash: [1.5, 1] }, power: { color: '#b00000', width: 0.4, dash: [4, 1, 0.5, 1] }, telecom: { color: '#8a1f86', width: 0.4, dash: [1, 1] } };
/** The networks a project holds: the one gravity network (storm or sanitary), the water network and the utility runs. */
export function utilityData(project) {
  const s = project.state, U = s.units === 'm' ? 'mm' : 'in', runs = [], points = [], rows = [], used = new Set();
  const net = s.network;
  if (net?.structures?.length) {
    const kind = net.type === 'sanitary' ? 'sanitary' : 'storm', check = project.networkCheck(), by = new Map(net.structures.map((x) => [x.id, x]));
    used.add(kind);
    for (const p of net.pipes) {
      const a = by.get(p.from), b = by.get(p.to);
      if (!a || !b) continue;
      const info = check?.pipes?.get?.(p.id);
      runs.push({ kind, pts: [a, b], label: `${p.name} ${fix(Number(p.dia), 0)} ${U}` + (fin(info?.slope) ? ` @ ${fix(info.slope * 100)}%` : '') });
    }
    for (const x of net.structures) {
      const st = check?.structs?.get?.(x.id), pi = (pid) => net.pipes.find((p) => p.id === pid);
      const ins = (st?.ins || []).map((i) => pi(i)?.invDn).filter(fin), outs = (st?.outs || []).map((i) => pi(i)?.invUp).filter(fin);
      points.push({ kind, x: x.x, y: x.y, name: x.name, structure: true });
      rows.push([x.name, w('sp.type.structure') + ' (' + LETTER[kind] + ')', fix(st?.rim ?? x.rim), ins.map((v) => fix(v)).join(', ') || '-', outs.map((v) => fix(v)).join(', ') || '-']);
    }
  }
  const water = s.water;
  if (water?.nodes?.length) {
    used.add('water');
    const by = new Map(water.nodes.map((n) => [n.id, n]));
    for (const p of water.pipes || []) {
      const a = by.get(p.a), b = by.get(p.b);
      if (a && b) runs.push({ kind: 'water', pts: [a, b], label: (p.name ? p.name + ' ' : '') + (p.d ? `${fix(p.d, 0)} ${U} W` : 'W') });
    }
    for (const n of water.nodes) {
      const name = n.name || n.id;
      points.push({ kind: 'water', x: n.x, y: n.y, name, structure: n.kind !== 'junction' });
      rows.push([name, w('sp.type.' + (n.kind || 'junction')), fix(n.z), '-', '-']);
    }
    for (const f of water.fittings || []) {
      const n = by.get(f.node);
      if (n) points.push({ kind: 'water', x: n.x, y: n.y, name: f.name || f.kind, structure: true, fitting: true });
    }
  }
  for (const r of s.utilities?.runs || []) {
    used.add(r.service);
    runs.push({ kind: r.service, pts: r.pts, label: `${LETTER[r.service] || r.service}${r.size ? ' ' + r.size + ' mm' : ''}` });
  }
  for (const n of s.utilities?.nodes || []) {
    used.add(n.service);
    const name = n.name || n.kind;
    points.push({ kind: n.service, x: n.x, y: n.y, name, structure: true });
    rows.push([name, n.kind + ' (' + (LETTER[n.service] || n.service) + ')', fix(n.z), '-', '-']);
  }
  return { runs, points, rows, used: [...used] };
}
function utilityItems(project, scene, u) {
  const s = project.state, data = utilityData(project), items = [], taken = [];
  for (const p of s.parcels || []) items.push(poly('V-PROP', p.pts, { closed: true, color: GREY, width: 0.3 }));
  items.push(...byPrefix(scene.items, ['C-ROAD-CORR', 'C-GRAD-PADS']).filter((it) => it.kind !== 'text').map((it) => ({ ...it, color: '#9a9a9a', width: 0.2 })));
  for (const m of s.masses || []) items.push(poly('A-MASS', m.pts, { closed: true, color: '#9a9a9a' }));
  for (const p of data.points) {
    const st = STYLE[p.kind] || STYLE.storm, r = (p.structure ? 1.4 : 0.6) * u;
    items.push(poly('C-UTIL-STRC', circlePts(p, r, 16), { closed: true, color: st.color, width: 0.35 }));
    taken.push({ x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r });
  }
  for (const run of data.runs) {
    const st = STYLE[run.kind] || STYLE.storm, L = pathLen(run.pts);
    items.push(poly('C-UTIL-RUN', run.pts.map((q) => ({ x: q.x, y: q.y })), { color: st.color, width: st.width, ...(st.dash ? { dash: st.dash } : {}) }));
    // the network's letter, repeated along the line
    const letter = LETTER[run.kind] || '';
    for (let d = 22 * u; d < L - 12 * u && letter; d += 60 * u) { const q = pointAt(run.pts, d / L); items.push(word('C-UTIL-RUN', q.x, q.y, letter, { mm: 1.7, color: st.color, rot: readable(q.dir), mask: true })); }
    items.push(alongLabel(run.pts, run.label, { u, taken, layer: 'C-UTIL-TEXT', color: st.color }));
  }
  items.push(...pointLabels(data.points.map((p) => ({ x: p.x, y: p.y, r: (p.structure ? 1.4 : 0.6) * u, lines: [p.name] })), { u, mm: 1.8, taken, layer: 'C-UTIL-TEXT' }));
  return { items, data };
}

/** The words erosion.js takes, from the Erosion control panel's language keys. */
function erosionWords(units) {
  const lu = t(units === 'm' ? 'ec.u.m' : 'ec.u.ft'), au = t(units === 'm' ? 'ec.u.m2' : 'ec.u.ft2');
  return {
    kind: (id) => t('ec.k.' + id), tag: (id) => t('ec.tag.' + id), phase: (p) => t('ec.phase.' + p), basis: (b) => t('ec.basis.' + b),
    head: [t('ec.col.phase'), t('ec.col.measure'), t('ec.col.count'), t('ec.col.length', { u: lu }), t('ec.col.area', { u: au }), t('ec.col.basis')],
    disturbed: t('ec.disturbed'), notClosed: t('ec.notclosed'), legend: t('ec.legend'), schedule: t('ec.schedule'), lenUnit: lu, areaUnit: au,
  };
}
const layerColors = (state) => new Map(kindsOf(state).map((k) => [layerOf(state, k), k.color]));
function erosionPlanItems(project, scene, scale) {
  const s = project.state, colors = layerColors(s), items = [];
  for (const p of s.parcels || []) items.push(poly('V-PROP', p.pts, { closed: true, color: GREY, width: 0.3 }));
  for (const p of s.pads || []) items.push(poly('C-GRAD-PADS', p.pts, { closed: true, color: '#9a9a9a', width: 0.2 }));
  items.push(...byPrefix(scene.items, ['C-ROAD-CORR']).map((it) => ({ ...it, color: '#9a9a9a' })));
  items.push(...erosionItems(project, { mm: scale.mmPerUnit, words: erosionWords(s.units) }).map((it) => ({ ...it, color: it.color || colors.get(it.layer) || INK, ...(it.kind === 'poly' ? { width: 0.4 } : {}) })));
  return items;
}
function plantingItems(project, scene, u, index) {
  const items = landscapeItems(project, u, index);
  for (const p of project.state.parcels || []) items.push(poly('V-PROP', p.pts, { closed: true, color: GREY, width: 0.3 }));
  for (const p of project.state.pads || []) items.push(poly('C-GRAD-PADS', p.pts, { closed: true, color: '#9a9a9a' }));
  return items;
}
function lightingItems(project, plan, u, scale) {
  const s = project.state, items = [];
  for (const p of s.parcels || []) items.push(poly('V-PROP', p.pts, { closed: true, color: GREY, width: 0.3 }));
  for (const p of s.pads || []) items.push(poly('C-GRAD-PADS', p.pts, { closed: true, color: '#9a9a9a' }));
  for (const r of s.parking || []) items.push(poly('C-SITE-PARK', r.boundary, { closed: true, color: '#9a9a9a' }));
  if (plan.outline?.length) items.push(poly('E-LITE-AREA', plan.outline, { closed: true, color: GREY, width: 0.25, dash: [3, 1.5] }));
  // values no closer than 4 mm on the page
  const pts = plan.grid || [];
  if (pts.length) {
    const xs = [...new Set(pts.map((p) => Math.round(p.x * 100) / 100))].sort((a, b) => a - b), step = xs.length > 1 ? xs[1] - xs[0] : 1;
    const every = Math.max(1, Math.ceil((7 / scale.mmPerUnit) / Math.max(step, 1e-9)));
    const x0 = pts[0].x, y0 = pts[0].y;
    for (const p of pts) if (Math.round((p.x - x0) / step) % every === 0 && Math.round((p.y - y0) / step) % every === 0) items.push(word('E-LITE-VAL', p.x, p.y, p.v >= 10 ? String(Math.round(p.v)) : p.v.toFixed(1), { mm: 1.4, color: '#505050' }));
  }
  const placed = [];
  for (const iso of plan.iso || []) {
    for (const l of iso.lines) items.push(poly('E-LITE-ISO', l, { color: '#c05000', width: 0.25 }));
    // one label a level, on the piece farthest from the labels already placed
    let best = null, far = -1;
    for (const l of iso.lines) {
      const q = pointAt(l, 0.5), d = Math.min(1e12, ...placed.map((p) => Math.hypot(p.x - q.x, p.y - q.y)));
      if (d > far) { far = d; best = q; }
    }
    if (best && far > 5 * u) { placed.push(best); items.push(word('E-LITE-ISO', best.x, best.y, String(Math.round(iso.level * 10) / 10), { mm: 1.6, color: '#c05000', rot: readable(best.dir), mask: true })); }
  }
  plan.luminaires.forEach((L) => {
    const r = 1.3 * u;
    items.push(poly('E-LITE-LUM', circlePts(L, r, 16), { closed: true, color: INK, width: 0.4 }), poly('E-LITE-LUM', [{ x: L.x - r, y: L.y }, { x: L.x + r, y: L.y }], { color: INK, width: 0.4 }), poly('E-LITE-LUM', [{ x: L.x, y: L.y - r }, { x: L.x, y: L.y + r }], { color: INK, width: 0.4 }));
    items.push(word('E-LITE-LUM', L.x + 2 * u, L.y + 2 * u, L.tag, { mm: 1.8, align: 'left' }));
  });
  return items;
}

// ------------------------------------------------------------------ legend column
/** Legend rows: [draw(x, y), words]. */
function legend(sh, col, rows) {
  text(sh, col.x0, col.y, w('sp.legend'), 3); col.y -= 6;
  for (const [draw, words] of rows) {
    draw(col.x0, col.y + 0.8);
    const lines = wrap(words, col.x1 - col.x0 - 14, 2, 3);
    lines.forEach((l, i) => text(sh, col.x0 + 14, col.y - i * 3, l, 2));
    col.y -= 3 + lines.length * 3;
  }
  col.y -= 3;
}
function mmItems(sh, items, colors) {
  for (const it of items) {
    const color = it.color || colors.get(it.layer) || INK;
    if (it.kind === 'poly') line(sh, it.pts, it.width || 0.25, color, { closed: !!it.closed, ...(it.dash ? { dash: it.dash } : {}) });
    else if (it.kind === 'segs') sh.chrome.push({ color, width: 0.18, segs: it.segs.map((g) => [{ x: g[0], y: g[1] }, { x: g[2], y: g[3] }]) });
    else if (it.kind === 'arc') sh.chrome.push({ color, width: 0.25, arc: { x: it.c.x, y: it.c.y, r: it.r, a0: it.a0, a1: it.a1 } });
    else if (it.kind === 'text') sh.chromeTexts.push({ color, x: it.x, y: it.y, h: it.mm, rot: it.rot || 0, text: it.text, align: it.align, middle: it.middle });
  }
}

/** Draws the legend and schedules of one plan kind; returns table rows that did not fit, for a continuation page. */
function column(sh, kind, col, ctx) {
  const { project, data, lighting } = ctx, s = project.state, extra = [], yMin = ctx.keyMapTop;
  const stroke = (color, width, dash) => (x, y) => line(sh, [{ x, y }, { x: x + 10, y }], width, color, dash ? { dash } : {});
  const mark = (color) => (x, y) => line(sh, circlePts({ x: x + 5, y }, 1.6, 16), 0.35, color, { closed: true });
  const tables = (cols, rows, title) => {
    const r = table(sh, col.x0, col.x1, col.y, cols, rows, { yMin, title });
    col.y = r.y;
    if (r.rest.length) extra.push({ cols, rows: r.rest, title });
  };
  if (kind === 'site') {
    legend(sh, col, [[stroke('#1a1a1a', 0.6), w('sp.l.lot')], [stroke('#7a1f7a', 0.3, [2.5, 1.5]), w('sp.l.setback')], [stroke(INK, 0.7), w('sp.l.building')], [stroke(INK, 0.4), w('sp.l.road')], [stroke(RGB[8], 0.25), w('sp.l.paving')]]);
  } else if (kind === 'grading') {
    legend(sh, col, [
      [stroke('#808080', 0.13, [1.6, 1]), w('sp.l.existing')], [stroke('#808080', 0.3, [1.6, 1]), w('sp.l.existing.major')],
      [stroke(INK, 0.22), w('sp.l.proposed')], [stroke(INK, 0.55), w('sp.l.proposed.major')],
      [(x, y) => { line(sh, [{ x: x + 3.5, y }, { x: x + 6.5, y }], 0.25); line(sh, [{ x: x + 5, y: y - 1.5 }, { x: x + 5, y: y + 1.5 }], 0.25); }, w('sp.l.spot')],
      [stroke(INK, 0.5), w('sp.l.pad')],
    ]);
  } else if (kind === 'utility') {
    const names = { storm: 'sp.l.storm', sanitary: 'sp.l.sanitary', sewer: 'sp.l.sanitary', water: 'sp.l.water', gas: 'sp.l.gas', power: 'sp.l.power', telecom: 'sp.l.telecom' };
    legend(sh, col, [...data.used.map((k) => [stroke((STYLE[k] || STYLE.storm).color, (STYLE[k] || STYLE.storm).width, (STYLE[k] || STYLE.storm).dash), `${w(names[k] || 'sp.l.storm')} (${LETTER[k] || k})`]), [mark(INK), w('sp.l.structure')]]);
    if (data.rows.length) tables([{ head: w('sp.col.name'), w: 24 }, { head: w('sp.col.type'), w: 28 }, { head: w('sp.col.rim'), w: 16, right: true }, { head: w('sp.col.invin'), w: 18, right: true }, { head: w('sp.col.invout'), w: 16, right: true }], data.rows, w('sp.structures'));
  } else if (kind === 'erosion') {
    const words = erosionWords(s.units), ids = new Set(onErosion(s).map((r) => r.kind)), colors = layerColors(s);
    if (ids.size) {
      const lg = legendItems(s, ids, { x: col.x0, y: col.y }, { mm: 1, words });
      mmItems(sh, lg.items, colors);
      col.y = lg.box.minY - 5;
    }
    const sched = erosionSchedule(project);
    if (sched.rows.length) tables(words.head.map((h, i) => ({ head: h, w: [18, 34, 10, 14, 14, 14][i], right: i >= 2 && i <= 4 })), scheduleRows(sched, words), words.schedule);
    if (sched.disturbed.state === 'closed') { text(sh, col.x0, col.y, w('sp.limitarea', { a: sched.disturbed.area.toFixed(2) + ' ' + words.areaUnit }), 2); col.y -= 6; }
    else if (sched.disturbed.state === 'open') { text(sh, col.x0, col.y, words.disturbed + ': ' + words.notClosed, 2); col.y -= 6; }
    if (s.ponds?.length) tables([{ head: w('sp.col.pond'), w: 40 }, { head: w('sp.col.area'), w: 20, right: true }, { head: w('sp.col.bottom'), w: 20, right: true }, { head: w('sp.col.top'), w: 20, right: true }],
      s.ponds.map((p) => [p.name, fix(p.area) + (s.units === 'm' ? ' ha' : ' ac'), fix(p.storage?.bottom), fix(p.storage?.top)]), w('sp.ponds'));
  } else if (kind === 'planting') {
    const index = ctx.species, rows = schedule(s.landscape, index, s.units).rows;
    plantingLegend(sh, col, { rows, index }, s.units);
    const qtyHead = sh.chromeTexts.find((x) => x.text === t('ls.sch.qty'));
    if (qtyHead) qtyHead.text = t('ls.sch.count');   // that legend's column head carries a button's words; the set says what the column is
    col.y -= Math.min(rows.length, 20) * 9 + 18;
  } else if (kind === 'lighting') {
    legend(sh, col, [[mark(INK), w('sp.l.luminaire')], [stroke('#c05000', 0.25), w('sp.l.iso')], [(x, y) => text(sh, x + 5, y - 0.8, '12', 1.6, 'center', '#505050'), w('sp.l.value')]]);
    tables([{ head: w('sp.col.fixture'), w: 44 }, { head: w('sp.col.qty'), w: 12, right: true }, { head: w('sp.col.lumens'), w: 22, right: true }, { head: w('sp.col.watts'), w: 18, right: true }],
      (lighting.schedule || []).map((f) => [f.tag + '  ' + f.name, String(f.qty), String(Math.round(f.lumens)), fix(f.watts, 0)]), w('sp.fixtures'));
    text(sh, col.x0, col.y, w('sp.levels'), 2.6); col.y -= 5;
    for (const [k, v] of [['sp.lv.min', lighting.min], ['sp.lv.max', lighting.max], ['sp.lv.avg', lighting.avg]]) { text(sh, col.x0, col.y, w(k), 2); text(sh, col.x1, col.y, fix(v, 1), 2, 'right'); col.y -= 4.5; }
  }
  return extra;
}

// ------------------------------------------------------------------ the set
export function buildSet(project, { set: raw, scene, species = null, lighting = null, lightingState = 'noaddon', today = new Date().toISOString().slice(0, 10) } = {}) {
  const set = cleanSet(raw), s = project.state, units = s.units === 'm' ? 'm' : 'ft';
  const why = availability(project, { lighting, lightingState });
  const paperKey = paperFor(set, units), P = orient(paperBy(paperKey), true);
  const blockW = Math.round(Math.min(105, Math.max(58, P.w * 0.19))), legendW = Math.round(Math.min(96, Math.max(58, P.w * 0.19)));
  const win = { x0: MARGIN, y0: MARGIN, x1: P.w - MARGIN - blockW - legendW, y1: P.h - MARGIN };
  const winW = win.x1 - win.x0, winH = win.y1 - win.y0;
  const ext = siteExtents(project, lighting) || { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const W = ext.maxX - ext.minX, H = ext.maxY - ext.minY;
  const list = scalesFor(units).slice().sort((a, b) => b.mmPerUnit - a.mmPerUnit);
  const fitting = list.find((q) => W * q.mmPerUnit <= winW && H * q.mmPerUnit <= winH) || list[list.length - 1];
  let scale = list.find((q) => q.label === set.scale) || fitting, grid = null, tooMany = false;
  const INSET = 7;
  if (scale.mmPerUnit > fitting.mmPerUnit) {
    if (set.mode === 'tiles') {
      grid = tileGrid(ext, (winW - 2 * INSET) / scale.mmPerUnit, (winH - 2 * INSET) / scale.mmPerUnit);
      if (grid.tiles.length > MAX_TILES) { scale = fitting; grid = null; tooMany = true; }
      else if (grid.tiles.length < 2) grid = null;
    } else scale = fitting;
  }
  const sm = scale.mmPerUnit, u = 1 / sm;
  const chosen = KINDS.filter((k) => !why[k] && (k === 'cover' || !set.off.includes(k)));
  const plans = chosen.filter((k) => k !== 'cover');
  // numbers: in index order among the sheets of this set
  const numbers = new Map(chosen.map((k, i) => [k, set.prefix + (set.start + i)]));
  const drawings = [];
  const tiles = grid?.tiles || null, numberOf = (k, tile) => numbers.get(k) + (tile ? '.' + tile.index : '');
  const tb = { ...set.title, project: set.title.project || s.name || '' };
  const pages = [];   // { sheet, info } — the block is drawn once every page is known

  const full = plans.length && scene ? scene(sm) : { items: [], layers: [] };
  const blankScene = { layers: full.layers || [], items: [] };
  const sheetFor = (items, centre, scaleUsed = scale) => {
    // planSheet centres the extents in the frame (window + legend column): shift them so the centre lands in the window
    const shift = legendW / 2 / scaleUsed.mmPerUnit;
    const c = { x: centre.x + shift, y: centre.y };
    const sh = planSheet({ ...blankScene, items }, { extents: { minX: c.x, maxX: c.x, minY: c.y, maxY: c.y }, paper: paperKey, scale: scaleUsed, units, block: blockW });
    sh.clip = { ...win };
    return sh;
  };

  const idx = species || speciesIndex([], s.landscape?.palette || []);
  for (const kind of plans) {
    let items = [], data = null;
    if (kind === 'site') items = siteItems(project, full, u, idx);
    else if (kind === 'grading') ({ items } = gradingItems(project, full, u));
    else if (kind === 'utility') ({ items, data } = utilityItems(project, full, u));
    else if (kind === 'erosion') items = erosionPlanItems(project, full, scale);
    else if (kind === 'planting') items = plantingItems(project, full, u, idx);
    else items = lightingItems(project, lighting, u, scale);
    drawings.push({ kind, number: numbers.get(kind), items });
    let extra = [];
    for (const tile of tiles || [null]) {
      const centre = tile ? { x: (tile.minX + tile.maxX) / 2, y: (tile.minY + tile.maxY) / 2 } : { x: (ext.minX + ext.maxX) / 2, y: (ext.minY + ext.maxY) / 2 };
      let list2 = items, texts = null;
      if (tile) {
        // a label belongs to the one tile its place is in, so no label is drawn twice or cut in half
        const inTile = (it) => it.x >= tile.minX && it.x < tile.maxX && it.y >= tile.minY && it.y < tile.maxY;
        list2 = items.filter((it) => it.kind !== 'text' || inTile(it));
      }
      const sh = sheetFor(list2, centre);
      sh.name = w('sp.sheet.' + kind);
      if (tile) {
        const a = sh.tx({ x: tile.minX, y: tile.minY }), b = sh.tx({ x: tile.maxX, y: tile.maxY }), area = { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
        texts = sh.texts;
        sh.views = [{ clip: area, fills: sh.fills, strokes: sh.strokes, points: sh.points, texts: [] }, { clip: { ...win }, strokes: [], texts }];
        const nb = (dr, dc) => tiles.find((q) => q.r === tile.r + dr && q.c === tile.c + dc);
        const match = (q, p0, p1, tx0, ty0, rot) => { if (!q) return; line(sh, [p0, p1], 0.7, INK, { dash: [6, 2, 1, 2] }); text(sh, tx0, ty0, w('sp.match', { n: numberOf(kind, q) }), 2.2, 'center', INK, rot); };
        const mx = (area.x0 + area.x1) / 2, my = (area.y0 + area.y1) / 2;
        match(nb(-1, 0), { x: area.x0, y: area.y1 }, { x: area.x1, y: area.y1 }, mx, area.y1 + 2, 0);
        match(nb(1, 0), { x: area.x0, y: area.y0 }, { x: area.x1, y: area.y0 }, mx, area.y0 - 4.5, 0);
        match(nb(0, -1), { x: area.x0, y: area.y0 }, { x: area.x0, y: area.y1 }, area.x0 - 2, my, Math.PI / 2);
        match(nb(0, 1), { x: area.x1, y: area.y0 }, { x: area.x1, y: area.y1 }, area.x1 + 4.5, my, Math.PI / 2);
      }
      delete sh.tx;
      box(sh, win.x0, win.y0, win.x1, win.y1, 0.4);
      box(sh, win.x1, win.y0, win.x1 + legendW, win.y1, 0.4);
      northArrow(sh, win.x1 + legendW - 9, win.y1 - 13);
      const col = { x0: win.x1 + 3, x1: win.x1 + legendW - 3, y: win.y1 - 30 };
      let keyMapTop = win.y0 + 6;
      if (tile) {
        const kw = Math.min(legendW - 8, 40), cw = kw / grid.cols, ch = Math.min(cw * 0.75, 30 / grid.rows), kx = win.x1 + 4, ky = win.y0 + 5;
        for (const q of tiles) {
          const x = kx + q.c * cw, y = ky + (grid.rows - 1 - q.r) * ch;
          if (q.index === tile.index) for (let yy = y + 0.25; yy < y + ch - 0.2; yy += 0.4) sh.chrome.push({ color: '#555555', width: 0.5, pts: [{ x: x + 0.3, y: yy }, { x: x + cw - 0.3, y: yy }] });   // shaded: close lines (the page has strokes only)
          box(sh, x, y, x + cw, y + ch, 0.25);
          text(sh, x + cw / 2, y + ch / 2 - 1, String(q.index), 2, 'center', q.index === tile.index ? '#ffffff' : INK);
        }
        text(sh, kx, ky + grid.rows * ch + 2, w('sp.keymap'), 1.8);
        text(sh, kx, ky + grid.rows * ch + 6, w('sp.tile', { i: tile.index, n: tiles.length }), 2.4);
        keyMapTop = ky + grid.rows * ch + 12;
      }
      const rest = column(sh, kind, col, { project, data, lighting, species: idx, keyMapTop });
      if (rest.length && !extra.length) extra = rest;
      pages.push({ sheet: sh, kind, number: numberOf(kind, tile), title: w('sp.sheet.' + kind), scale: scale.label, bar: scaleBar(scale, units) });
    }
    // table rows that did not fit beside the plan go on continuation sheets
    let n = 1;
    while (extra.length) {
      const sh = sheetFor([], { x: 0, y: 0 }); delete sh.tx;
      box(sh, win.x0, win.y0, win.x1 + legendW, win.y1, 0.4);
      let y = win.y1 - 8;
      const next = [];
      for (const tbl of extra) {
        const r = table(sh, win.x0 + 6, win.x0 + 6 + Math.min(260, winW), y, tbl.cols, tbl.rows, { yMin: win.y0 + 6, title: tbl.title + ' (' + w('sp.cont') + ')' });
        y = r.y; if (r.rest.length) next.push({ ...tbl, rows: r.rest });
      }
      if (next.length && next[0].rows.length === extra[0].rows.length) break;
      extra = next;
      pages.push({ sheet: sh, kind, number: numbers.get(kind) + 'A' + n++, title: w('sp.sheet.' + kind) + ' (' + w('sp.cont') + ')', scale: w('sp.nts'), bar: null });
    }
  }

  // the cover: key plan, index, general notes
  const total = pages.length + 1;
  const entries = KINDS.map((k) => ({ kind: k, title: w('sp.sheet.' + k), included: chosen.includes(k), number: numbers.get(k) || '', reason: why[k] || '' }));
  const cw2 = winW + legendW, keyW = cw2 * 0.55;
  const keyList = scalesFor(units).slice().sort((a, b) => b.mmPerUnit - a.mmPerUnit);
  const keyScale = keyList.find((q) => W * q.mmPerUnit <= keyW - 10 && H * q.mmPerUnit <= winH - 30) || keyList[keyList.length - 1];
  const keyItems = [];
  for (const p of s.parcels || []) keyItems.push(poly('V-PROP', p.pts, { closed: true, color: INK, width: 0.5 }));
  for (const p of s.pads || []) keyItems.push(poly('C-GRAD-PADS', p.pts, { closed: true, color: GREY, width: 0.3 }));
  for (const m of s.masses || []) keyItems.push(poly('A-MASS', m.pts, { closed: true, color: GREY, width: 0.3 }));
  for (const r of s.parking || []) keyItems.push(poly('C-SITE-PARK', r.boundary, { closed: true, color: GREY }));
  if (scene) keyItems.push(...byPrefix(scene(keyScale.mmPerUnit).items, ['C-ROAD-CNTR', 'C-ROAD-CORR', 'L-HARD-']).filter((it) => it.kind !== 'text').map((it) => ({ ...it, color: GREY })));
  // planSheet centres in the whole frame (window + legend): move the centre so the plan lands in the left part
  const frameMid = (cw2) / 2, keyMid = keyW / 2;
  const kc = { x: (ext.minX + ext.maxX) / 2 + (frameMid - keyMid) / keyScale.mmPerUnit, y: (ext.minY + ext.maxY) / 2 };
  const cover = planSheet({ ...blankScene, items: keyItems }, { extents: { minX: kc.x, maxX: kc.x, minY: kc.y, maxY: kc.y }, paper: paperKey, scale: keyScale, units, block: blockW });
  delete cover.tx;
  cover.name = w('sp.sheet.cover');
  cover.clip = { x0: win.x0, y0: win.y0, x1: win.x0 + keyW, y1: win.y1 - 24 };
  box(cover, win.x0, win.y0, win.x0 + cw2, win.y1, 0.4);
  wrap(tb.project, cw2 - 12, 7, 2).forEach((l, i) => text(cover, win.x0 + 6, win.y1 - 12 - i * 10, l, 7));
  if (tb.address) text(cover, win.x0 + 6, win.y0 + winH - 34, tb.address, 3);
  text(cover, win.x0 + 6, win.y0 + 5, w('sp.keyplan') + '  ' + keyScale.label, 2.6);
  northArrow(cover, win.x0 + keyW - 10, win.y0 + 16);
  const ix0 = win.x0 + keyW + 4, ix1 = win.x0 + cw2 - 5;
  line(cover, [{ x: win.x0 + keyW, y: win.y0 }, { x: win.x0 + keyW, y: win.y1 - 24 }], 0.3);
  line(cover, [{ x: win.x0, y: win.y1 - 24 }, { x: win.x0 + cw2, y: win.y1 - 24 }], 0.3);
  const rows = [];
  for (const e of entries) {
    if (!e.included) { rows.push(['-', `${e.title} (${w('sp.notinset')})`]); continue; }
    const mine = pages.filter((p) => p.kind === e.kind);
    if (e.kind === 'cover' || !mine.length) rows.push([e.number, e.title]);
    else for (const p of mine) rows.push([p.number, p.title]);
  }
  const ih = Math.min(2.4, Math.max(1.4, (winH * 0.55) / (rows.length + 2) / 2.3));
  let cy = table(cover, ix0, ix1, win.y1 - 30, [{ head: w('sp.number'), w: 18 }, { head: w('sp.sheettitle'), w: 62 }], rows, { h: ih, yMin: win.y0 + 40, title: w('sp.index') }).y - 4;
  text(cover, ix0, cy, w('sp.notes'), 3); cy -= 6;
  for (const l of wrap(set.notes, ix1 - ix0, 2.4, 200)) { if (cy < win.y0 + 14) break; text(cover, ix0, cy, l, 2.4); cy -= 4; }
  wrap(w('sp.confirm'), ix1 - ix0, 2.6, 3).forEach((l, i) => text(cover, ix0, win.y0 + 8 - i * 4, l, 2.6));
  pages.unshift({ sheet: cover, kind: 'cover', number: numbers.get('cover'), title: w('sp.sheet.cover'), scale: keyScale.label, bar: scaleBar(keyScale, units) });

  pages.forEach((p, i) => {
    p.sheet.pageNumber = p.number;
    titleBlock(p.sheet, tb, { number: p.number, title: p.title, n: i + 1, total, scale: p.scale, bar: p.bar, today });
  });
  return {
    sheets: pages.map((p) => p.sheet), pages: pages.map(({ kind, number, title }) => ({ kind, number, title })), entries,
    scale: scale.label, mmPerUnit: scale.mmPerUnit, tooMany, drawings, tiles: grid ? { cols: grid.cols, rows: grid.rows } : null, paper: paperKey,
  };
}