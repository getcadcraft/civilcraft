/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plan-tables.js — tables placed on the plan: a parcel table, the course table of one parcel, and a point table. No DOM; the Node
 * test drives it (bin/test-civilcraft-plan-tables.mjs). The shared schedule layout (tables/table.js) gives rows of text with no
 * places, so the lines and texts on the plan are laid out here.
 *
 * state.planTables = [{ id 'tb<n>', kind 'parcels' | 'courses' | 'points', x, y (the top left corner), mm (text height on paper),
 *   cols [column ids shown], rows (points: rows per block of columns), source }]
 *   source  parcels { ids: null (all) | [parcel id] } · courses { parcel: id } · points { mode 'all' | 'group' | 'sel' | 'shape', group?, names?, skipped?,
 *           shape?: { kind 'feature' | 'parcel' | 'pad', id } (the corners of that object, numbered from 1; s-3133) }
 *
 *   cleanPlanTable(o) → record | null · cleanPlanTables(list) (untrusted: the project file)
 *   tableData(record, { state, pointTable, units }) → { title, cols: [{ id, label, num }], rows: [[text…]…], more, note }
 *   layoutPlanTable(record, data, unitPerMm) → { items (scene items, lines and text), box: { minX, minY, maxX, maxY }, w, h (mm on paper) }
 */

import { t } from './i18n.js';
import { courses, parcelArea, perimeter, labelLength } from './parcels.js';
import { bearing, dms, fixed, grouped, unitOf } from './units.js';
import { matcher } from './point-groups.js';

export const MAX_ROWS = 2000;       // rows in one table; the rest are counted in a line under it
export const MAX_TABLES = 100;
export const DEF_ROWS = 40;         // points: rows before the next block of columns
export const DEF_MM = 2;
export const KINDS = ['parcels', 'courses', 'points'];
export const COLUMNS = { parcels: ['name', 'area', 'perim'], courses: ['no', 'bearing', 'dist', 'radius', 'length', 'delta'], points: ['n', 'y', 'x', 'z', 'd'] };
const NUMERIC = new Set(['area', 'perim', 'no', 'dist', 'radius', 'length', 'delta', 'y', 'x', 'z']);
export const LAYER_OF = { parcels: 'V-PROP-TABL', courses: 'V-PROP-TABL', points: 'V-NODE-TABL' };

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const SHAPES = { feature: 'features', parcel: 'parcels', pad: 'pads' };   // object kind → its list in the project state
/** The line, parcel or pad a table of corners reads, or null when it is gone. */
export const shapeOf = (state, h) => (h && SHAPES[h.kind] ? (state[SHAPES[h.kind]] || []).find((x) => x.id === h.id) : null) || null;
const pid = (v) => (/^r\d{1,16}$/.test(String(v)) ? String(v) : null);
const clamp = (v, lo, hi, d) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function cleanPlanTable(o) {
  if (!o || typeof o !== 'object' || !KINDS.includes(o.kind) || !fin(o.x) || !fin(o.y) || Math.abs(o.x) >= 1e9 || Math.abs(o.y) >= 1e9) return null;
  const all = COLUMNS[o.kind], cols = all.filter((c) => !Array.isArray(o.cols) || o.cols.includes(c));
  const s = o.source && typeof o.source === 'object' ? o.source : {};
  let source;
  if (o.kind === 'parcels') source = { ids: Array.isArray(s.ids) ? [...new Set(s.ids.slice(0, MAX_ROWS).map(pid).filter(Boolean))] : null };
  else if (o.kind === 'courses') { const p = pid(s.parcel); if (!p) return null; source = { parcel: p }; }
  else {
    const mode = s.mode === 'group' || s.mode === 'sel' || s.mode === 'shape' ? s.mode : 'all';
    source = { mode };
    if (mode === 'shape') {
      const h = s.shape;
      if (!h || !SHAPES[h.kind] || !/^[a-z]{1,3}\d{1,16}$/.test(String(h.id))) return null;
      source.shape = { kind: h.kind, id: String(h.id) };
    }
    if (mode === 'group') { if (!/^pg\d{1,16}$/.test(String(s.group))) return null; source.group = String(s.group); }
    if (mode === 'sel') {
      source.names = [...new Set((Array.isArray(s.names) ? s.names.slice(0, MAX_ROWS) : []).map((n) => String(n ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40)).filter(Boolean))];
      if (Number.isInteger(s.skipped) && s.skipped > 0) source.skipped = s.skipped;
    }
  }
  return {
    id: /^tb\d{1,16}$/.test(String(o.id)) ? String(o.id) : null, kind: o.kind, x: o.x, y: o.y,
    mm: clamp(o.mm, 0.5, 20, DEF_MM), cols: cols.length ? cols : [all[0]],
    ...(o.kind === 'points' ? { rows: Math.round(clamp(o.rows, 1, MAX_ROWS, DEF_ROWS)) } : {}),
    source,
  };
}
export function cleanPlanTables(list) {
  const out = [];
  for (const x of (Array.isArray(list) ? list : []).slice(0, MAX_TABLES)) { const c = cleanPlanTable(x); if (c && c.id && !out.some((q) => q.id === c.id)) out.push(c); }
  return out;
}

export function columnLabel(id, units) {
  const u = units === 'm' ? 'm' : 'ft';
  if (id === 'perim') return t('ptb.col.perim', { u });
  if (id === 'y' || id === 'x' || id === 'z') return t('ptb.col.' + id);
  return t('ptb.col.' + id);
}

/** The parcel columns, written as the labels write them. */
function parcelCell(p, id, units) {
  if (id === 'name') return p.members?.length ? p.name + ' ' + t('pc.joined.n', { n: p.members.length }) : p.name;   // 0.16 MW.1061
  const U = unitOf(units), ft = units !== 'm';
  if (id === 'area') { const a = parcelArea(p.pts); return grouped(a, 0) + ' ' + U.area + '  ' + (ft ? fixed(a / 43560, 3) + ' ac' : fixed(a / 10000, 4) + ' ha'); }
  return fixed(perimeter(p.pts), 2);
}
/** One course: a line has a bearing and a distance, a curve its radius, length and central angle (no Δ: the PDF's text is WinAnsi). */
function courseCell(c, i, id, units) {
  if (id === 'no') return String(i + 1);
  if (c.kind === 'line') return id === 'bearing' ? bearing(c.dir) : id === 'dist' ? labelLength(c.dist, units) : '';
  return id === 'radius' ? labelLength(c.R, units) : id === 'length' ? labelLength(c.L, units) : id === 'delta' ? dms((c.delta * 180) / Math.PI) : '';
}
function pointCell(p, id) {
  if (id === 'n') return String(p.n);
  if (id === 'd') return String(p.d ?? '');
  const v = p[id];
  return fin(v) ? fixed(v, 3) : '';
}

/** The first MAX_ROWS points of the source and how many are left out. The table is read a block at a time, never as one array. */
function pointRows(rec, state, T) {
  const s = rec.source, out = [];
  if (s.mode === 'all') {
    let start = 0;
    for (const b of T.blocks) {
      for (let k = 0; k < b.n && out.length < MAX_ROWS; k++) out.push(T.get(start + k));
      start += b.n;
      if (out.length >= MAX_ROWS) break;
    }
    return { points: out, more: T.length - out.length };
  }
  if (s.mode === 'shape') {
    const f = shapeOf(state, s.shape);
    if (!f) return { points: [], more: 0, gone: 'shape' };
    const pts = f.pts.slice(0, MAX_ROWS).map((p, i) => ({ n: i + 1, x: p.x, y: p.y, z: fin(p.z) ? p.z : (fin(f.z) ? f.z : null), d: '' }));
    return { points: pts, more: f.pts.length - pts.length, shape: f.name };
  }
  if (s.mode === 'sel') {
    const want = new Set(s.names);
    let start = 0;
    for (const b of T.blocks) {
      for (let k = 0; k < b.n && want.size; k++) {
        const o = b.irr && b.irr.get(k), n = String(o ? o.n : T.rowName(b, k));
        if (want.delete(n)) out.push(T.get(start + k));
      }
      start += b.n;
      if (!want.size) break;
    }
    return { points: out, more: s.skipped || 0 };
  }
  const g = (state.pointGroups || []).find((x) => x.id === s.group);
  if (!g) return { points: [], more: 0, gone: true };
  const m = matcher(g);
  let more = 0;
  for (const p of T) if (m(p)) { if (out.length < MAX_ROWS) out.push(p); else more++; }
  return { points: out, more, name: g.name };
}

export function tableData(rec, { state, pointTable, units = 'ft' }) {
  const cols = rec.cols.map((id) => ({ id, label: columnLabel(id, units), num: NUMERIC.has(id) }));
  const parcels = state.parcels || [];
  const row = (fn) => rec.cols.map(fn);
  if (rec.kind === 'parcels') {
    const want = rec.source.ids && new Set(rec.source.ids);
    const list = want ? parcels.filter((p) => want.has(p.id)) : parcels;
    const shown = list.slice(0, MAX_ROWS), more = list.length - shown.length;
    return { title: t('ptb.title.parcels'), cols, rows: shown.map((p) => row((id) => parcelCell(p, id, units))), more, note: more ? t('ptb.more.parcels', { n: more }) : '' };
  }
  if (rec.kind === 'courses') {
    const p = parcels.find((x) => x.id === rec.source.parcel);
    if (!p) return { title: t('ptb.title.courses.gone'), cols, rows: [], more: 0, note: t('ptb.gone.parcel') };
    const cs = courses(p.pts), shown = cs.slice(0, MAX_ROWS), more = cs.length - shown.length;
    return { title: t('ptb.title.courses', { name: p.name }), cols, rows: shown.map((c, i) => row((id) => courseCell(c, i, id, units))), more, note: more ? t('ptb.more.courses', { n: more }) : '' };
  }
  const r = pointRows(rec, state, pointTable);
  return {
    title: r.name ? t('ptb.title.group', { name: r.name }) : r.shape ? t('ptb.title.shape', { name: r.shape }) : t('ptb.title.points'), cols,
    rows: r.points.map((p) => row((id) => pointCell(p, id))), more: r.more,
    note: r.gone === 'shape' ? t('ptb.gone.shape') : r.gone ? t('ptb.gone.group') : r.more ? t('ptb.more.points', { n: r.more, count: grouped(r.more, 0) }) : '',
  };
}

/** About how wide a text is in the plan's and the PDF's sans-serif, in multiples of its height. */
export function textWidth(s) {
  let w = 0;
  for (const c of String(s)) w += /[ .,:;'!|ijl]/.test(c) ? 0.42 : /[MW@%]/.test(c) ? 1.3 : /[A-Z]/.test(c) ? 0.99 : /["°fIrt()\-]/.test(c) ? 0.55 : /[mw]/.test(c) ? 1.12 : 0.8;
  return w;
}

export function layoutPlanTable(rec, data, unitPerMm = 1) {
  const mm = rec.mm, layer = LAYER_OF[rec.kind];
  const rowH = mm * 2.1, titleH = mm * 2.6, pad = mm * 0.8, gap = mm * 2;
  const per = rec.kind === 'points' ? rec.rows : Math.max(1, data.rows.length);
  const blocks = Math.max(1, Math.ceil(data.rows.length / per));
  const widths = data.cols.map((c, j) => {
    let w = textWidth(c.label);
    for (const r of data.rows) { const x = textWidth(r[j]); if (x > w) w = x; }
    return w * mm + 2 * pad;
  });
  let blockW = widths.reduce((a, b) => a + b, 0);
  const titleW = textWidth(data.title) * mm * 1.2 + 2 * pad;
  let total = blocks * blockW + (blocks - 1) * gap;
  if (titleW > total) { const add = (titleW - total) / blocks; widths[widths.length - 1] += add; blockW += add; total = titleW; }
  const bodyRows = Math.min(per, data.rows.length);
  const h = titleH + rowH * (1 + bodyRows) + (data.note ? rowH : 0);
  const X = (v) => rec.x + v * unitPerMm, Y = (v) => rec.y - v * unitPerMm;   // v: mm right of and below the top left corner
  const items = [];
  const line = (x0, y0, x1, y1) => items.push({ layer, kind: 'poly', pts: [{ x: X(x0), y: Y(y0) }, { x: X(x1), y: Y(y1) }] });
  const text = (x, y, size, align, s) => { if (s !== '') items.push({ layer, kind: 'text', x: X(x), y: Y(y), rot: 0, mm: size, align, middle: true, text: s, mask: true }); };
  items.push({ layer, kind: 'poly', closed: true, pts: [{ x: X(0), y: Y(0) }, { x: X(total), y: Y(0) }, { x: X(total), y: Y(titleH) }, { x: X(0), y: Y(titleH) }] });
  text(total / 2, titleH / 2, mm * 1.2, 'center', data.title);
  for (let b = 0; b < blocks; b++) {
    const x0 = b * (blockW + gap), rows = data.rows.slice(b * per, (b + 1) * per), y1 = titleH + rowH * (1 + rows.length);
    for (let i = 1; i <= 1 + rows.length; i++) line(x0, titleH + i * rowH, x0 + blockW, titleH + i * rowH);
    if (b) line(x0, titleH, x0 + blockW, titleH);
    let x = x0;
    line(x, titleH, x, y1);
    data.cols.forEach((c, j) => {
      const w = widths[j], tx = c.num ? x + w - pad : x + pad, al = c.num ? 'right' : 'left';
      text(tx, titleH + rowH / 2, mm, al, c.label);
      rows.forEach((r, i) => text(tx, titleH + rowH * (i + 1.5), mm, al, r[j]));
      x += w;
      line(x, titleH, x, y1);
    });
  }
  if (data.note) text(pad, titleH + rowH * (1 + bodyRows) + rowH / 2, mm, 'left', data.note);
  return { items, w: total, h, box: { minX: X(0), maxX: X(total), minY: Y(h), maxY: Y(0) } };
}
