/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cutouts.js — sink, cooktop, tap and free openings in countertop pieces (DC.117 follow-up). DOM-free, pure, no words (codes only).
 *
 * The job carries `project.cutouts: [{ id, kind ('sink'|'cooktop'|'tap'|'free'), shape ('rect'|'circle'), w, d, r, mount ('top'|'under'), run, item, place }]`
 * (lengths in the job's unit). `w` runs along the wall (a circle's diameter), `d` out from the wall. `run` + `item` (the index in the run's base row) say which
 * countertop piece and, for `place: { by: 'cab' }`, the cabinet or appliance gap it is centred over. `place: { by: 'dist', x, y }`: x is the distance from the
 * piece's start end to the cutout's near edge, y the distance from the piece's FRONT edge to the cutout's front edge. Only straight pieces take cutouts.
 * A job file without `cutouts` is a job without them; a released add-on that does not know the member ignores it.
 *
 *   cleanCutouts(raw, unit) → [cutout]            applyCutouts(project, layout) → sets `piece.cutouts` on every counter piece (placed) and `layout.cutoutsLost`
 *   offerCutouts(project, layout) → [{ kind, run, item, no }]   what a base-sink cabinet / counter gap offers and the job does not have yet
 *   checkCutouts(build, { min }) → [{ code, severity, id, vars }]   counterRows(build) → rows for the countertop list · counterListCsv(build, opts)
 *   cutoutOutline(c, n) → [[x, y]…]  counterDxf(build, piece) → DXF text (piece on CC-COUNTER, cutouts on CC-CUTOUT)
 */
import { r6, conv } from './core.js';

export const KINDS = ['sink', 'cooktop', 'tap', 'free'];
const num = (v, d) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : d; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const txt = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
export const MAX_CUTOUTS = 200;

/** Typical starting sizes in mm (a maker's sheet replaces them). */
export const DEFAULTS = {
  sink: { shape: 'rect', w: 800, d: 450, r: 20, mount: 'top' },
  cooktop: { shape: 'rect', w: 560, d: 490, r: 8, mount: 'top' },
  tap: { shape: 'circle', w: 35, d: 35, r: 0, mount: 'top' },
  free: { shape: 'rect', w: 200, d: 200, r: 0, mount: 'top' },
};
export const defaultCutout = (kind, unit, extra = {}) => {
  const k = KINDS.includes(kind) ? kind : 'free', D = DEFAULTS[k];
  return { kind: k, shape: D.shape, w: conv(D.w, unit), d: conv(D.d, unit), r: conv(D.r, unit), mount: D.mount, place: { by: 'cab' }, ...extra };
};

export function cleanCutouts(raw, unit = 'mm') {
  const out = [], seen = new Set();
  for (const c of (Array.isArray(raw) ? raw.slice(0, MAX_CUTOUTS) : [])) {
    if (!c || typeof c !== 'object' || !KINDS.includes(c.kind)) continue;
    const shape = c.shape === 'circle' ? 'circle' : 'rect';
    const w = num(c.w, NaN), d = shape === 'circle' ? w : num(c.d, NaN);
    if (!(w > 0 && w < 5000 && d > 0 && d < 5000)) continue;
    const run = txt(c.run, 12).replace(/[^A-Za-z0-9-]/g, ''), item = Math.round(num(c.item, -1));
    if (!run || item < 0 || item > 1000) continue;
    let id = txt(c.id, 12).replace(/[^A-Za-z0-9-]/g, '') || 'K' + (out.length + 1);
    while (seen.has(id)) id += 'x';
    seen.add(id);
    const pl = c.place && c.place.by === 'dist' ? { by: 'dist', x: clamp(num(c.place.x, 0), -1e4, 1e4), y: clamp(num(c.place.y, 0), -1e4, 1e4) } : { by: 'cab' };
    out.push({ id, kind: c.kind, shape, w, d, r: shape === 'circle' ? 0 : clamp(num(c.r, 0), 0, Math.min(w, d) / 2), mount: c.kind === 'sink' && c.mount === 'under' ? 'under' : 'top', run, item, place: pl });
  }
  void unit;
  return out;
}

/** Perimeter of the opening, and of a polished inner edge (undermount sinks only). */
export function perimeter(c) {
  if (c.shape === 'circle') return Math.PI * c.w;
  return 2 * (c.w + c.d) - (8 - 2 * Math.PI) * c.r;
}
export const polishedLength = (c) => (c.kind === 'sink' && c.mount === 'under' ? perimeter(c) : 0);

/** Put every cutout on its countertop piece (piece frame: x along the wall, y out from the wall). Sets `piece.cutouts` and returns the ones that found no straight piece. */
export function applyCutouts(project, layout) {
  const tol = 0.01, lost = [];
  for (const cs of layout.counters) cs.cutouts = [];
  for (const k of project.cutouts || []) {
    const L = layout.runs.find((r) => r.run.id === k.run);
    const entry = L && L.run.base[k.item];
    const cell = entry && L.rows.base.cells.find((c) => c.entry === entry);
    if (!cell) { lost.push({ ...k, why: 'item' }); continue; }
    const cx0 = cell.ext ? cell.ext[0] : cell.x, cx1 = cell.ext ? cell.ext[1] : cell.x + cell.w;
    const piece = layout.counters.find((cs) => cs.run === k.run && !cs.poly && !cs.world && cx0 >= cs.x0 - tol && cx1 <= cs.x1 + tol);
    if (!piece) { lost.push({ ...k, why: 'piece' }); continue; }
    const back = piece.y0 || 0, front = back + piece.width;
    let x0, y0;
    if (k.place.by === 'dist') { x0 = piece.x0 + k.place.x; y0 = front - k.place.y - k.d; }
    else { x0 = (cx0 + cx1) / 2 - k.w / 2; y0 = (back + front) / 2 - k.d / 2; }
    const at = { ...k, x0: r6(x0), x1: r6(x0 + k.w), y0: r6(y0), y1: r6(y0 + k.d), cx: r6(x0 + k.w / 2), cy: r6(y0 + k.d / 2), toStart: r6(x0 - piece.x0), toEnd: r6(piece.x1 - (x0 + k.w)), toFront: r6(front - (y0 + k.d)), toBack: r6(y0 - back), piece: piece.no, cell: cell.no || null, cellW: cell.w, polished: r6(polishedLength(k)), cabType: cell.kind === 'cab' ? cell.cab.type : cell.kind };
    piece.cutouts.push(at);
  }
  layout.cutoutsLost = lost;
  return lost;
}

/** What the job could offer: a sink cutout over each sink cabinet, a cooktop over each appliance gap that keeps the countertop going. Offered, never added silently. */
export function offerCutouts(project, layout) {
  const out = [], have = (run, item, kind) => (project.cutouts || []).some((k) => k.run === run && k.item === item && k.kind === kind);
  for (const L of layout.runs) L.run.base.forEach((it, i) => {
    if (it.kind === 'cab') {
      const cell = L.rows.base.cells.find((c) => c.entry === it);
      if (cell && cell.tpl && cell.tpl.sink && !cell.corner && !have(L.run.id, i, 'sink')) out.push({ kind: 'sink', run: L.run.id, item: i, no: cell.no });
    } else if (it.kind === 'gap' && it.counter && !have(L.run.id, i, 'cooktop')) out.push({ kind: 'cooktop', run: L.run.id, item: i, no: null });
  });
  return out;
}

/** Checks. Each is { code, severity, id, vars (lengths in the job's unit) }; checks.js words them. */
export function checkCutouts(build, { min } = {}) {
  const { layout, project } = build, u = project.unit;
  const lim = min ?? project.counter.cutMin ?? conv(50, u);
  const out = [];
  for (const k of layout.cutoutsLost || []) out.push({ code: 'cutout.lost', severity: 'warning', id: k.id, vars: { id: k.id, kind: k.kind } });
  for (const cs of layout.counters) {
    const list = cs.cutouts || [];
    const front = (cs.y0 || 0) + cs.width;
    for (const k of list) {
      const v = { id: k.id, kind: k.kind, piece: cs.no, min: lim };
      const near = [['toFront', 'front'], ['toBack', 'back'], ['toStart', 'start'], ['toEnd', 'end']].filter(([f]) => k[f] < lim - 1e-6);
      if (k.toFront < -1e-6 || k.toBack < -1e-6 || k.toStart < -1e-6 || k.toEnd < -1e-6) out.push({ code: 'cutout.out', severity: 'error', id: k.id, vars: { ...v } });
      else for (const [f, edge] of near) {
        const butt = (edge === 'start' || edge === 'end') && cs.ends && cs.ends[edge] === 'butt';
        out.push({ code: butt ? 'cutout.joint' : 'cutout.edge', severity: 'warning', id: k.id + '.' + edge, vars: { ...v, gap: k[f], edge } });
      }
      for (const o of list) if (o.id > k.id) {
        const gx = Math.max(o.x0 - k.x1, k.x0 - o.x1), gy = Math.max(o.y0 - k.y1, k.y0 - o.y1);
        const gap = Math.max(gx, gy);
        if (gap < lim - 1e-6) out.push({ code: 'cutout.near', severity: gap < 0 ? 'error' : 'warning', id: k.id + '.' + o.id, vars: { ...v, other: o.id, gap: Math.max(0, gap) } });
      }
      if ((k.cabType === 'base' || k.cabType === 'drawers') && k.w > k.cellW + 1e-6 && k.place.by === 'cab' && k.cell) out.push({ code: 'cutout.wide', severity: 'warning', id: k.id, vars: { ...v, cab: k.cell, w: k.w, cabW: k.cellW } });
      if (k.cabType === 'drawers' && k.kind === 'sink') out.push({ code: 'cutout.drawer', severity: 'note', id: k.id, vars: { ...v, cab: k.cell } });
      if (k.kind === 'tap' && !list.some((o) => o.kind === 'sink')) out.push({ code: 'cutout.tap', severity: 'warning', id: k.id, vars: v });
    }
    void front;
  }
  return out;
}

/** Rows of the countertop list: one per piece, then its cutouts. */
export function counterRows(build) {
  const rows = [];
  for (const cs of build.layout.counters) {
    rows.push({ type: 'piece', piece: cs.no, run: cs.run, length: cs.length, width: cs.width, area: cs.area ?? r6(cs.length * cs.width), cutouts: (cs.cutouts || []).length });
    for (const k of cs.cutouts || []) rows.push({ type: 'cutout', piece: cs.no, id: k.id, kind: k.kind, shape: k.shape, w: k.w, d: k.d, r: k.r, mount: k.mount, toStart: k.toStart, toFront: k.toFront, toEnd: k.toEnd, polished: k.polished });
  }
  return rows;
}

const csvCell = (v) => { const s = String(v ?? ''); const t = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
export function counterListCsv(build, { head = {}, word = (k) => k } = {}) {
  const cols = ['piece', 'what', 'kind', 'shape', 'length', 'width', 'radius', 'mount', 'from-start', 'from-front', 'from-end', 'polished'];
  const lines = [cols.map((c) => csvCell(head[c] ?? c)).join(',')];
  for (const r of counterRows(build)) {
    if (r.type === 'piece') lines.push([r.piece, word('cl.piece'), '', '', r.length, r.width, '', '', '', '', '', ''].map(csvCell).join(','));
    else lines.push([r.piece, r.id, word('cutout.kind.' + r.kind), word('cutout.shape.' + r.shape), r.w, r.shape === 'circle' ? '' : r.d, r.r || '', r.kind === 'sink' ? word('cutout.mount.' + r.mount) : '', r.toStart, r.toFront, r.toEnd, r.polished || ''].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

/** The opening as a closed outline (rounded corners in `n` steps each). */
export function cutoutOutline(c, n = 8) {
  const pts = [];
  if (c.shape === 'circle') { const R = c.w / 2, m = 48; for (let i = 0; i < m; i++) { const a = 2 * Math.PI * i / m; pts.push([r6(c.cx + R * Math.cos(a)), r6(c.cy + R * Math.sin(a))]); } return pts; }
  const r = c.r || 0;
  if (!(r > 0)) return [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]];
  const corners = [[c.x1 - r, c.y0 + r, -90], [c.x1 - r, c.y1 - r, 0], [c.x0 + r, c.y1 - r, 90], [c.x0 + r, c.y0 + r, 180]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; pts.push([r6(cx + r * Math.cos(a)), r6(cy + r * Math.sin(a))]); }
  return pts;
}

/** A countertop piece as a DXF (units in the job's unit; INSUNITS 4 for mm, 1 for inches): the outline on CC-COUNTER, each opening on CC-CUTOUT, its label on CC-CUTOUT-TEXT. */
export function counterDxf(build, piece) {
  const cs = build.layout.counters.find((c) => c.no === piece);
  if (!cs) return '';
  const g = [];
  const p = (code, v) => g.push(String(code), String(v));
  const poly = (layer, pts) => { p(0, 'LWPOLYLINE'); p(8, layer); p(90, pts.length); p(70, 1); for (const [x, y] of pts) { p(10, x); p(20, y); } };
  p(0, 'SECTION'); p(2, 'HEADER'); p(9, '$INSUNITS'); p(70, build.project.unit === 'in' ? 1 : 4); p(0, 'ENDSEC');
  p(0, 'SECTION'); p(2, 'TABLES'); p(0, 'TABLE'); p(2, 'LAYER'); p(70, 3);
  for (const [n, col] of [['CC-COUNTER', 7], ['CC-CUTOUT', 1], ['CC-CUTOUT-TEXT', 3]]) { p(0, 'LAYER'); p(2, n); p(70, 0); p(62, col); p(6, 'CONTINUOUS'); }
  p(0, 'ENDTAB'); p(0, 'ENDSEC');
  p(0, 'SECTION'); p(2, 'ENTITIES');
  poly('CC-COUNTER', [[cs.x0, cs.y0 || 0], [cs.x1, cs.y0 || 0], [cs.x1, (cs.y0 || 0) + cs.width], [cs.x0, (cs.y0 || 0) + cs.width]]);
  for (const k of cs.cutouts || []) {
    if (k.shape === 'circle') { p(0, 'CIRCLE'); p(8, 'CC-CUTOUT'); p(10, k.cx); p(20, k.cy); p(30, 0); p(40, k.w / 2); }
    else poly('CC-CUTOUT', cutoutOutline(k));
    p(0, 'TEXT'); p(8, 'CC-CUTOUT-TEXT'); p(10, k.cx); p(20, k.cy); p(30, 0); p(40, Math.max(1, Math.min(k.w, k.d) / 8)); p(1, k.id + ' ' + k.kind + ' ' + k.w + (k.shape === 'circle' ? '' : 'x' + k.d));
  }
  p(0, 'ENDSEC'); p(0, 'EOF');
  return g.join('\n') + '\n';
}
