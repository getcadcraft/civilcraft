/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scene.js — the plan drawing as plain linework and labels, in model coordinates. No DOM.
 * The screen (view.js), the DXF (dxf.js) and the PDF plot (plot.js) all draw from it, so what you
 * see is what you export.
 *
 *   planScene(state, opts) → { layers: LAYERS, items }
 *     state: { units, points, surface, contours: {interval, major, list}, breaklines, boundary,
 *              alignments: [{name, alignment}], pads: [{name, pts, daylight, rays}], corridors: [{lines, sections}],
 *              network: {net, check} }
 *     opts:  { mmPerUnit (paper mm per model unit — sets label sizes and spacing), show: {...} } — show.pointLabelText 'n' | 'nz' | 'nzd' (default): number, + elevation, + description
 *   items: { layer, kind:'poly', pts, closed, elev?, z? (3D) } | { layer, kind:'arc', c, r, a0, a1 }
 *          | { layer, kind:'text', x, y, mm (paper height), rot, text, align } | { layer, kind:'point', x, y, z }
 *          | { layer, kind:'segs', segs:[[x0,y0,x1,y1]], color, width (mm) } | { layer, kind:'fill', pts, color, strength } (parcel-styles.js);
 *            any item may carry its own color (#rrggbb) and width (mm)
 *          | { layer, kind:'markers', marker, color, unit (model units per paper mm), x, y, z } (point-markers.js: every point drawn with one marker)
 *          | { layer, kind:'points', table, skip? (by table row: drawn as markers) } (0.11: from POINTS_ITEM_FROM survey points with no labels: ONE item for all of them, a
 *            point-table.js PointTable; eachPoint(it, fn) gives what the 'point' items would have been, in their order)
 *   toDxfEntities(scene, mmPerUnit) → entities for writeDxf (text heights in model units)
 */

import { t } from './i18n.js';
import { formatStation, fixed } from './units.js';
import { structGeom } from './structs.js';   // 0.6 WL.27: rectangular structure types
import { splitByMarker, markerOf, markerShape } from './point-markers.js';   // 0.15: point groups' markers
import { nearestAci } from './dwg/model.js';
import { lineStyle } from './element-scene.js';   // element styles: a template point's line

export const LAYERS = [
  { name: 'C-TOPO-MINR', token: 'minor', aci: 8, get label() { return t('scene.layer.minr'); } },
  { name: 'C-TOPO-MAJR', token: 'major', aci: 7, get label() { return t('scene.layer.majr'); } },
  { name: 'C-TOPO-TEXT', token: 'major', aci: 7, get label() { return t('scene.layer.topotext'); } },
  { name: 'C-TOPO-TINN', token: 'tin', aci: 8, get label() { return t('scene.layer.tin'); } },
  { name: 'C-TOPO-BRKL', token: 'orange', aci: 30, get label() { return t('scene.layer.brkl'); } },
  { name: 'C-TOPO-BNDY', token: 'ink2', aci: 7, get label() { return t('scene.layer.bndy'); } },
  { name: 'C-TOPO-SLOP', token: 'cyan', aci: 4, get label() { return t('scene.layer.slop'); } },
  { name: 'V-NODE', token: 'green', aci: 3, get label() { return t('scene.layer.node'); } },
  { name: 'V-NODE-TEXT', token: 'green', aci: 3, get label() { return t('scene.layer.nodetext'); } },
  { name: 'V-NODE-LINE', token: 'green', aci: 3, get label() { return t('scene.layer.figure'); } },   // 0.4 V16 lines from line codes (codes-ui.js)
  { name: 'C-ROAD-CNTR', token: 'red', aci: 1, get label() { return t('scene.layer.cntr'); } },
  { name: 'C-ROAD-STAN', token: 'red', aci: 1, get label() { return t('scene.layer.stan'); } },
  { name: 'C-ROAD-CORR', token: 'ochre', aci: 2, get label() { return t('scene.layer.corr'); } },
  { name: 'C-ROAD-SCTN', token: 'ink2', aci: 8, get label() { return t('scene.layer.sctn'); } },   // 0.4 V13 sample lines (sections-ui.js adds them)
  { name: 'C-GRAD-PADS', token: 'blue', aci: 5, get label() { return t('scene.layer.pads'); } },
  { name: 'C-GRAD-DAYL', token: 'magenta', aci: 6, get label() { return t('scene.layer.dayl'); } },
  { name: 'C-GRAD-SLOP', token: 'magenta', aci: 6, get label() { return t('scene.layer.gradslop'); } },
  { name: 'C-GRAD-FEAT', token: 'green', aci: 3, get label() { return t('scene.layer.feat'); } },
  { name: 'C-GRAD-CONS', token: '#7b3fb8', aci: 200, get label() { return t('scene.layer.cons'); } },   // 0.13 FX.800 construction elements (features-ui.js adds them, dashed; left out of sheets and exports unless asked)
  { name: 'C-ROAD-SWPT', token: 'orange', aci: 30, get label() { return t('scene.layer.swpt'); } },   // 0.6 WL.28 swept paths (swept-ui.js adds them)   // 0.4 V14 feature lines (features-ui.js adds them)
  { name: 'V-PROP', token: 'ink2', aci: 7, get label() { return t('scene.layer.prop'); } },   // 0.4 V21 parcels (parcels-ui.js adds them)
  { name: 'V-PROP-TEXT', token: 'ink2', aci: 7, get label() { return t('scene.layer.proptext'); } },
  { name: 'V-PROP-TABL', token: 'ink2', aci: 7, get label() { return t('scene.layer.proptable'); } },   // 0.15 MW.835: parcel and course tables (plan-tables-ui.js)
  { name: 'V-NODE-TABL', token: 'green', aci: 3, get label() { return t('scene.layer.nodetable'); } },   // 0.15 MW.835: point tables
  { name: 'V-GRID-COOR', token: 'ink2', aci: 8, get label() { return t('scene.layer.coordgrid'); } },   // the coordinate grid (coord-grid-ui.js)
  { name: 'A-MASS', token: 'ink2', aci: 7, get label() { return t('scene.layer.mass'); } },   // 0.7 LC.1 building masses (massing-ui.js adds them)
  { name: 'A-MASS-ENVL', token: 'orange', aci: 30, get label() { return t('scene.layer.massenvl'); } },   // 0.7 LC.1 M3 the setback envelope
  { name: 'A-MASS-TEXT', token: 'ink2', aci: 7, get label() { return t('scene.layer.masstext'); } },
  { name: 'C-STRM-PIPE', token: 'blue', aci: 5, get label() { return t('scene.layer.pipe'); } },
  { name: 'C-STRM-STRC', token: 'blue', aci: 5, get label() { return t('scene.layer.strc'); } },
  { name: 'C-STRM-TEXT', token: 'blue', aci: 5, get label() { return t('scene.layer.strmtext'); } },
  { name: 'C-STRM-PROB', token: 'red', aci: 1, get label() { return t('scene.layer.prob'); } },
];

/** An alignment's key stations (alignment.js keyStations kinds) → the standard's word for the point. */
const SUB_POINT = { PC: 'PC', PT: 'PT', PI: 'PI', TS: 'PC', SC: 'PC', CS: 'PT', ST: 'PT', PCC: 'PC', PRC: 'PC' };

/** 0.13 FX.800: the plan's view attributes. The layer of construction elements and the layer of dimension-type labels (measure-tools.js LAYER,
 *  C-ANNO-LABL: spot, station and slope labels). Kept as strings here so scene.js stays free of the label module. */
export const CONSTRUCTION_LAYER = 'C-GRAD-CONS';
export const DIMENSION_LAYER = 'C-ANNO-LABL';
/** The scene with what the view attributes switch off taken out: { construction, text, dimensions } (false = off; absent = on).
 *  `construction` = construction elements; `text` = every text item except the dimension labels; `dimensions` = the layer of dimension labels
 *  (text and their lines). Returns the same scene object, its items filtered (screen, PDF, DXF and DWG draw from it). */
export function applyViewAttributes(scene, { construction = true, text = true, dimensions = true } = {}) {
  if (construction && text && dimensions) return scene;
  scene.items = scene.items.filter((it) => !(it.layer === CONSTRUCTION_LAYER && !construction) && !(it.layer === DIMENSION_LAYER && !dimensions) && !(it.kind === 'text' && it.layer !== DIMENSION_LAYER && !text));
  return scene;
}

/** 0.11 (the cap lifted): from this many survey points the plan scene holds them as one 'points' item (below it, one 'point' item each, as before). */
export const POINTS_ITEM_FROM = 20000;   // PERF.81: was 2e6; below it every zoom step made one item per point (500,000 objects, then copied again for the plan and its points worker)
/** A 'points' item's points as the 'point' items they stand for: fn(x, y, z) in the table's order (z = elevation, 0 when none). */
export function eachPoint(it, fn) {
  const t = it.table, skip = it.skip;
  let i = 0;
  for (const b of t.blocks) for (let k = 0; k < b.n; k++, i++) {
    if (skip && skip[i]) continue;
    const o = b.irr && b.irr.get(k);
    if (o) { fn(o.x, o.y, o.z ?? 0); continue; }
    const z = b.z[k]; fn(b.x[k], b.y[k], z !== z ? 0 : z);
  }
}

export function planScene(state, { mmPerUnit = 1, show = {} } = {}) {
  const items = [];
  const u = state.units || 'ft';
  const S = { triangles: false, contours: true, labels: true, breaklines: true, outline: true, points: true, pointLabels: false, slopes: false, alignments: true, pads: true, ...show };
  if (!['n', 'nz', 'nzd'].includes(S.pointLabelText)) S.pointLabelText = 'nzd';
  const unitPerMm = 1 / mmPerUnit;
  const sf = state.surface;

  if (sf && S.triangles) {
    const E = state.edgesOf ? state.edgesOf(sf) : sf.edges(), { X, Y, ox, oy } = sf;   // edgesOf: FX.776, a clip boundary's step left out
    for (let i = 0; i < E.length; i += 2) items.push({ layer: 'C-TOPO-TINN', kind: 'poly', pts: [{ x: X[E[i]] + ox, y: Y[E[i]] + oy }, { x: X[E[i + 1]] + ox, y: Y[E[i + 1]] + oy }] });
  }
  if (sf && S.outline) for (const loop of sf.outline()) items.push({ layer: 'C-TOPO-BNDY', kind: 'poly', pts: loop, closed: true });
  const C = state.contours;
  if (sf && S.contours && C?.list) {
    const major = C.interval * (C.major || 5);
    const isMajor = (z) => Math.abs(z / major - Math.round(z / major)) < 1e-6;
    const dec = decimalsOf(C.interval);
    for (const c of C.list) {
      const maj = isMajor(c.z);
      items.push({ layer: maj ? 'C-TOPO-MAJR' : 'C-TOPO-MINR', kind: 'poly', pts: c.pts, closed: c.closed, elev: c.z });
      if (maj && S.labels) for (const l of labelsAlong(c.pts, 60 * unitPerMm, 25 * unitPerMm)) items.push({ layer: 'C-TOPO-TEXT', kind: 'text', x: l.x, y: l.y, rot: l.rot, mm: 2.0, align: 'center', middle: true, text: fixed(c.z, dec), mask: true });
    }
  }
  if (sf && S.slopes) {
    const arrows = sf.slopes(), len = 4 * unitPerMm;
    for (const a of arrows) {
      if (a.size < len * 0.8 || !(a.slope > 1e-6)) continue;
      const dx = Math.cos(a.dir) * len / 2, dy = Math.sin(a.dir) * len / 2;
      const tip = { x: a.x + dx, y: a.y + dy };
      const h = len * 0.3, ang = a.dir;
      items.push({ layer: 'C-TOPO-SLOP', kind: 'poly', pts: [{ x: a.x - dx, y: a.y - dy }, tip] });
      items.push({ layer: 'C-TOPO-SLOP', kind: 'poly', pts: [{ x: tip.x - Math.cos(ang - 0.45) * h, y: tip.y - Math.sin(ang - 0.45) * h }, tip, { x: tip.x - Math.cos(ang + 0.45) * h, y: tip.y - Math.sin(ang + 0.45) * h }] });
    }
  }
  if (S.breaklines) for (const b of state.breaklines || []) items.push({ layer: 'C-TOPO-BRKL', kind: 'poly', pts: b.pts, z: true });
  // element styles: description keys give their points a style (state.pointStyle); those points are items of their own
  const styled = S.points && state.pointStyle ? state.pointStyle : null;
  const split = S.points && !S.pointLabels && state.pointTable && !styled ? splitByMarker(state.pointTable, state.pointGroups) : null;
  const markers = [];   // [{ marker, x, y, z }] for the points a group's marker draws
  if (styled) {
    const find = state.pointGroups?.some((g) => g.marker) ? markerOf(state.pointGroups) : null, sets = new Map();
    for (const p of state.pointTable || state.points || []) {
      const st = styled(p), m = !st && find ? find(p) : null;
      if (m) {
        const k = m.kind + '|' + m.size + '|' + m.color;
        let q = sets.get(k);
        if (!q) { sets.set(k, (q = { marker: m, x: [], y: [], z: [] })); markers.push(q); }
        q.x.push(p.x); q.y.push(p.y); q.z.push(Number.isFinite(p.z) ? p.z : 0);
      } else items.push({ layer: 'V-NODE', kind: 'point', x: p.x, y: p.y, z: Number.isFinite(p.z) ? p.z : 0, ...(st ? { st } : {}) });
      if (S.pointLabels) items.push({ layer: 'V-NODE-TEXT', kind: 'text', x: p.x + 1.2 * unitPerMm, y: p.y + 0.4 * unitPerMm, rot: 0, mm: 1.5, align: 'left', text: p.n + (S.pointLabelText !== 'n' && Number.isFinite(p.z) ? '  ' + fixed(p.z, 2) : '') + (S.pointLabelText === 'nzd' && p.d ? '  ' + p.d : ''), ...(st ? { st } : {}) });
    }
  }
  else if (S.points && !S.pointLabels && state.pointTable && state.pointTable.length >= POINTS_ITEM_FROM) items.push({ layer: 'V-NODE', kind: 'points', table: state.pointTable, ...(split ? { skip: split.skip } : {}) });   // 0.11: millions of points are not millions of items
  else if (S.points && !S.pointLabels && state.pointTable) eachPoint({ table: state.pointTable, skip: split?.skip }, (x, y, z) => items.push({ layer: 'V-NODE', kind: 'point', x, y, z }));   // 0.11: the same items, read off the table's columns
  else if (S.points) {
    const find = state.pointGroups?.some((g) => g.marker) ? markerOf(state.pointGroups) : null, sets = new Map();
    for (const p of state.points || []) {
      const m = find?.(p);
      if (m) {
        const k = m.kind + '|' + m.size + '|' + m.color;
        let q = sets.get(k);
        if (!q) { sets.set(k, (q = { marker: m, x: [], y: [], z: [] })); markers.push(q); }
        q.x.push(p.x); q.y.push(p.y); q.z.push(p.z ?? 0);
      } else items.push({ layer: 'V-NODE', kind: 'point', x: p.x, y: p.y, z: p.z ?? 0 });
      if (S.pointLabels) items.push({ layer: 'V-NODE-TEXT', kind: 'text', x: p.x + 1.2 * unitPerMm, y: p.y + 0.4 * unitPerMm, rot: 0, mm: 1.5, align: 'left', text: p.n + (S.pointLabelText !== 'n' && p.z !== null ? '  ' + fixed(p.z, 2) : '') + (S.pointLabelText === 'nzd' && p.d ? '  ' + p.d : '') });
    }
  }
  if (split) markers.push(...split.sets);
  for (const q of markers) items.push({ layer: 'V-NODE', kind: 'markers', marker: q.marker, color: q.marker.color, unit: unitPerMm, x: q.x, y: q.y, z: q.z });
  if (S.pads) for (const pd of state.pads || []) {
    const from = items.length;
    if (pd.outlineRuns) { for (const run of pd.outlineRuns) items.push({ layer: 'C-GRAD-PADS', kind: 'poly', pts: run, elev: pd.z }); }   // FX.776: a clipped pad's outline, cut at the clip edge
    else items.push({ layer: 'C-GRAD-PADS', kind: 'poly', pts: pd.pts, closed: true, elev: pd.z });
    if (pd.daylight?.length) {
      if (pd.daylightRuns) for (const run of pd.daylightRuns) items.push({ layer: 'C-GRAD-DAYL', kind: 'poly', pts: run, z: true });   // 0.12 #2167: the parts not under another object
      else items.push({ layer: 'C-GRAD-DAYL', kind: 'poly', pts: pd.daylight, closed: true, z: true });
      for (const r of pd.rays || []) if (r.d > 1e-6) items.push({ layer: 'C-GRAD-SLOP', kind: 'poly', pts: [{ x: r.x0, y: r.y0 }, { x: r.x, y: r.y }] });
    }
    const c = centroid(pd.pts);
    items.push({ layer: 'C-GRAD-PADS', kind: 'text', x: c.x, y: c.y, rot: 0, mm: 2.2, align: 'center', middle: true, text: t('scene.pad.label', { name: pd.name || t('scene.pad.default'), z: fixed(pd.z, 2) }), mask: true });
    if (pd.st) for (let i = from; i < items.length; i++) { const day = items[i].layer !== 'C-GRAD-PADS'; items[i].st = { type: day ? 'Pad daylight' : 'Pad top', name: day ? pd.st.day : pd.st.top, existing: pd.st.existing }; }
  }
  if (S.pads) for (const c of state.corridors || []) {
    const L = c.lines || {};
    const at = items.length, mine = (k) => { const st = lineStyle(c.st, k); if (st) items[items.length - 1].st = st; };
    if (c.runs) {   // 0.12 #2167: a corridor cut by a clip boundary, each line in the runs that are left
      for (const k of ['EOP_L', 'EOP_R', 'SH_L', 'SH_R']) for (const r of c.runs[k] || []) if (r.length >= 2) { items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: r, z: true }); mine(k); }
      for (const k of ['DL_L', 'DL_R']) for (const r of c.runs[k] || []) if (r.length >= 2) items.push({ layer: 'C-GRAD-DAYL', kind: 'poly', pts: r, z: true });
    } else {
    for (const k of ['EOP_L', 'EOP_R', 'SH_L', 'SH_R']) if (L[k]?.length >= 2) { items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: L[k], z: true }); mine(k); }
    // the other template points are drawn when their point has an element style
    if (c.st) for (const k of Object.keys(L)) if (!/^(EOP|SH|DL)_[LR]$|^CL/.test(k) && L[k]?.length >= 2 && lineStyle(c.st, k)) { items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: L[k], z: true }); mine(k); }
    for (const k of ['DL_L', 'DL_R']) if (L[k]?.length >= 2) items.push({ layer: 'C-GRAD-DAYL', kind: 'poly', pts: L[k], z: true });
    }
    for (const sec of c.sections || []) for (const side of ['L', 'R']) { const q = sec[side]; if (q && Math.hypot(q[3].x - q[2].x, q[3].y - q[2].y) > 1e-6) items.push({ layer: 'C-GRAD-SLOP', kind: 'poly', pts: [q[2], q[3]] }); }
    for (const line of c.returns || []) items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: line, z: true });   // 0.12 SU.1937c: the curb returns of a junction
    // 0.13 WB.10: a template point under a control is noted where its first controlled section stands (a small cross and its name)
    for (const k of c.controls || []) {
      for (const sec of c.sections || []) {
        const q = sec.det?.[k.side]?.find((x) => x.code === k.code && x.ctl);
        if (!q) continue;
        const m = 1.2 * unitPerMm;
        items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: [{ x: q.x - m, y: q.y - m }, { x: q.x + m, y: q.y + m }] });
        items.push({ layer: 'C-ROAD-CORR', kind: 'poly', pts: [{ x: q.x - m, y: q.y + m }, { x: q.x + m, y: q.y - m }] });
        items.push({ layer: 'C-ROAD-CORR', kind: 'text', x: q.x + 2 * m, y: q.y, rot: 0, mm: 1.8, align: 'left', middle: true, text: t(k.type === 'a' ? 'pc.plan.a' : 'pc.plan.s', { code: k.code }) });
        break;
      }
    }
  }
  if (S.alignments) for (const a of state.alignments || []) {
    const al = a.alignment;
    const main = a.curve ? 'Curve returns' : a.offset ? 'Offset alignment' : 'Alignment line';
    const tag = (from, type = main) => { if (a.st) for (let i = from; i < items.length; i++) items[i].st = { type, name: a.st.name, existing: a.st.existing }; };
    const first = items.length;
    if (a.offset && al?.ok) {   // 0.13 WB.11: an offset alignment: its line and its name; its stationing is the parent's, drawn on the parent
      for (const e of al.elements) {
        if (e.type === 'line') items.push({ layer: 'C-ROAD-CNTR', kind: 'poly', pts: [e.p0, e.p1] });
        else { const a1 = e.a0 + (e.ccw ? e.delta : -e.delta); items.push({ layer: 'C-ROAD-CNTR', kind: 'arc', c: e.c, r: e.r, a0: e.ccw ? e.a0 : a1, a1: e.ccw ? a1 : e.a0 }); }
      }
      const q0 = al.pointAt(al.start);
      items.push({ layer: 'C-ROAD-CNTR', kind: 'text', x: q0.x - Math.cos(q0.dir) * 3 * unitPerMm, y: q0.y - Math.sin(q0.dir) * 3 * unitPerMm, rot: 0, mm: 1.8, align: 'right', middle: true, text: a.name });
      if (a.quiet) items.pop();   // s-3311: a line of an intersection corridor: its name is in Properties and in the Project browser, not on top of the others
      if (a.stations) for (const tk of al.ticks(u === 'm' ? 5 : 10)) {   // s-3311: its own stationing, when asked for
        const nx = Math.sin(tk.dir), ny = -Math.cos(tk.dir), k = unitPerMm, big = Math.abs(tk.sta / (u === 'm' ? 10 : 50) - Math.round(tk.sta / (u === 'm' ? 10 : 50))) < 1e-9;
        items.push({ layer: 'C-ROAD-STAN', kind: 'poly', pts: [{ x: tk.x - nx * k, y: tk.y - ny * k }, { x: tk.x + nx * k, y: tk.y + ny * k }] });
        if (big) items.push({ layer: 'C-ROAD-STAN', kind: 'text', x: tk.x + nx * 2.5 * k, y: tk.y + ny * 2.5 * k, rot: 0, mm: 1.5, align: 'left', middle: true, text: formatStation(tk.sta, u, 0) });
      }
      tag(first);
      continue;
    }
    if (!al?.ok) {
      if (a.pis?.length >= 2) items.push({ layer: 'C-ROAD-CNTR', kind: 'poly', pts: a.pis, dashed: true });
      tag(first);
      continue;
    }
    for (const e of al.elements) {
      if (e.type === 'line') items.push({ layer: 'C-ROAD-CNTR', kind: 'poly', pts: [e.p0, e.p1] });
      else if (e.type === 'spiral') items.push({ layer: 'C-ROAD-CNTR', kind: 'poly', pts: al.polyline(Infinity, Math.PI / 720).filter((q) => q.sta >= e.sta - 1e-9 && q.sta <= e.sta + e.len + 1e-9).map((q) => ({ x: q.x, y: q.y })) });   // 0.7 D7.35
      else {
        const a1 = e.a0 + (e.ccw ? e.delta : -e.delta);
        items.push({ layer: 'C-ROAD-CNTR', kind: 'arc', c: e.c, r: e.r, a0: e.ccw ? e.a0 : a1, a1: e.ccw ? a1 : e.a0 });
      }
    }
    tag(first);
    // stationing: ticks every minor step, labels every major step
    const major = 100, minor = u === 'm' ? 20 : 50;
    const tick = 1.5 * unitPerMm;
    for (const t of al.ticks(minor)) {
      const isMaj = Math.abs(t.sta / major - Math.round(t.sta / major)) < 1e-9;
      const nx = Math.sin(t.dir), ny = -Math.cos(t.dir);   // to the right
      const k = isMaj ? tick * 1.6 : tick, from = items.length;
      items.push({ layer: 'C-ROAD-STAN', kind: 'poly', pts: [{ x: t.x - nx * k, y: t.y - ny * k }, { x: t.x + nx * k, y: t.y + ny * k }] });
      if (isMaj) {
        let rot = t.dir - Math.PI / 2;   // reads along the tick, from the left side outward
        const off = -(k + 0.8 * unitPerMm);
        let align = 'right';
        if (Math.cos(rot) < -1e-9 || (Math.abs(Math.cos(rot)) <= 1e-9 && Math.sin(rot) < 0)) { rot += Math.PI; align = 'left'; }
        items.push({ layer: 'C-ROAD-STAN', kind: 'text', x: t.x + nx * off, y: t.y + ny * off, rot, mm: 1.8, align, middle: true, text: formatStation(t.sta, u, 0) });
      }
      tag(from, isMaj ? 'Alignment station major tick' : 'Alignment station minor tick');
    }
    for (const k of al.keyStations()) {
      if (k.kind === 'Start' || k.kind === 'End') continue;
      const sta = k.sta, pt0 = al.pointAt(sta), p = { x: pt0.x, y: pt0.y }, nx = Math.sin(pt0.dir), ny = -Math.cos(pt0.dir);
      const kk = 3 * unitPerMm, from = items.length, point = SUB_POINT[k.kind] || 'PI';
      items.push({ layer: 'C-ROAD-STAN', kind: 'poly', pts: [{ x: p.x, y: p.y }, { x: p.x + nx * kk, y: p.y + ny * kk }] });
      tag(from, 'Alignment ' + point + ' point');
      // along the tick, outward to the right, kept upright
      let rot = pt0.dir - Math.PI / 2, align = 'left';
      if (Math.cos(rot) < -1e-9) { rot += Math.PI; align = 'right'; }
      items.push({ layer: 'C-ROAD-STAN', kind: 'text', x: p.x + nx * (kk + 0.8 * unitPerMm), y: p.y + ny * (kk + 0.8 * unitPerMm), rot, mm: 1.6, align, middle: true, text: t('scene.sta.' + k.kind.toLowerCase(), { sta: formatStation(sta, u) }) });
      tag(items.length - 1, 'Alignment ' + point + ' data');
    }
    const p0 = al.pointAt(al.start), at = items.length;
    items.push({ layer: 'C-ROAD-CNTR', kind: 'text', x: p0.x - Math.cos(p0.dir) * 3 * unitPerMm, y: p0.y - Math.sin(p0.dir) * 3 * unitPerMm, rot: 0, mm: 2.2, align: 'right', middle: true, text: a.name || t('scene.al.default') });
    tag(at);
  }
  if (S.pipes !== false && state.network?.net) {
    const { net, check } = state.network;
    const per = u === 'm' ? 1000 : 12, diaTxt = (d) => (u === 'm' ? fixed(d, 0) + ' mm' : fixed(d, 0) + '"');
    const bad = new Set((check?.problems || []).map((p) => p.id));
    const byId = new Map(net.structures.map((x) => [x.id, x]));
    for (const p of net.pipes) {
      const a = byId.get(p.from), b = byId.get(p.to);
      if (!a || !b) continue;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 1e-9) continue;
      const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      // from the edge of one structure to the next
      // 0.6 WL.27: from the structure's centre to its wall along the pipe (a rectangle lies along its outlet pipe)
      const half = (x, dx, dy) => {
        const g = structGeom(x, net, u);
        if (!g.type) return (x.dia || 0) / per / 2;
        if (g.shape !== 'rect') return g.outW / 2;
        const out = net.pipes.find((q) => q.from === x.id), to = out && byId.get(out.to), ang = to ? Math.atan2(to.y - x.y, to.x - x.x) : 0;
        const lx = Math.abs(dx * Math.cos(ang) + dy * Math.sin(ang)), ly = Math.abs(-dx * Math.sin(ang) + dy * Math.cos(ang));
        return Math.min(lx > 1e-12 ? g.outL / 2 / lx : Infinity, ly > 1e-12 ? g.outW / 2 / ly : Infinity);
      };
      const ra = Math.max(half(a, ux, uy), 1.2 * unitPerMm), rb = Math.max(half(b, -ux, -uy), 1.2 * unitPerMm);
      const p0 = { x: a.x + ux * ra, y: a.y + uy * ra }, p1 = { x: b.x - ux * rb, y: b.y - uy * rb };
      items.push({ layer: bad.has(p.id) ? 'C-STRM-PROB' : 'C-STRM-PIPE', kind: 'poly', pts: [p0, p1] });
      // flow arrow at the middle
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, h = 1.6 * unitPerMm;
      const tip = { x: m.x + ux * h, y: m.y + uy * h };
      items.push({ layer: 'C-STRM-PIPE', kind: 'poly', pts: [{ x: tip.x - ux * h * 1.6 + uy * h * 0.7, y: tip.y - uy * h * 1.6 - ux * h * 0.7 }, tip, { x: tip.x - ux * h * 1.6 - uy * h * 0.7, y: tip.y - uy * h * 1.6 + ux * h * 0.7 }] });
      const info = check?.pipes.get(p.id);
      if (L * mmPerUnit > 18) {
        let rot = Math.atan2(uy, ux); if (rot > Math.PI / 2) rot -= Math.PI; else if (rot < -Math.PI / 2) rot += Math.PI;
        const off = 1.8 * unitPerMm;
        items.push({ layer: 'C-STRM-TEXT', kind: 'text', x: m.x - Math.sin(rot) * off, y: m.y + Math.cos(rot) * off, rot, mm: 1.6, align: 'center', middle: true, text: p.name + ' ' + diaTxt(p.dia) + (info?.slope !== null && info?.slope !== undefined ? ' @ ' + fixed(info.slope * 100, 2) + '%' : '') });
      }
    }
    for (const x of net.structures) {
      // 0.6 WL.27: a structure of a rectangular type is drawn as its outside rectangle, square to its outlet pipe
      const g = structGeom(x, net, u);
      let r = Math.max((x.dia || 0) / per / 2, 1.2 * unitPerMm), pts = [];
      if (g.type && g.shape === 'rect') {
        const out = net.pipes.find((p) => p.from === x.id), to = out && byId.get(out.to), ang = to ? Math.atan2(to.y - x.y, to.x - x.x) : 0;
        const c = Math.cos(ang), s = Math.sin(ang), hl = Math.max(g.outL / 2, 0.6 * unitPerMm), hw = Math.max(g.outW / 2, 0.6 * unitPerMm);
        for (const [a, b] of [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]]) pts.push({ x: x.x + a * c - b * s, y: x.y + a * s + b * c });
        r = Math.hypot(hl, hw);
      } else {
        if (g.type) r = Math.max(g.outW / 2, 1.2 * unitPerMm);
        for (let k = 0; k <= 24; k++) pts.push({ x: x.x + Math.cos(k * Math.PI / 12) * r, y: x.y + Math.sin(k * Math.PI / 12) * r });
      }
      items.push({ layer: bad.has(x.id) ? 'C-STRM-PROB' : 'C-STRM-STRC', kind: 'poly', pts, closed: true });
      const st = check?.structs.get(x.id);
      items.push({ layer: 'C-STRM-TEXT', kind: 'text', x: x.x + r + 1 * unitPerMm, y: x.y + r, rot: 0, mm: 1.6, align: 'left', text: st?.rim !== null && st?.rim !== undefined ? t('scene.strc.rim', { name: x.name, rim: fixed(st.rim, 2) }) : x.name });
    }
  }
  return { layers: LAYERS, items };
}

function decimalsOf(v) { const s = String(v); const i = s.indexOf('.'); return i < 0 ? 0 : Math.min(3, s.length - i - 1); }
function centroid(pts) { let x = 0, y = 0; for (const p of pts) { x += p.x; y += p.y; } return { x: x / pts.length, y: y / pts.length }; }

/**
 * Label places along a polyline: every `spacing` (model units) of length, on straight-ish stretches,
 * text upright (rotation in −90°…90°).
 */
export function labelsAlong(pts, spacing, minLen) {
  const out = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (total < minLen) return out;
  const n = Math.max(1, Math.floor(total / spacing));
  const step = total / n;
  let want = step / 2, acc = 0;
  for (let i = 1; i < pts.length && out.length < n; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    while (acc + L >= want && out.length < n) {
      const t = L ? (want - acc) / L : 0;
      let rot = Math.atan2(b.y - a.y, b.x - a.x);
      if (rot > Math.PI / 2) rot -= Math.PI; else if (rot < -Math.PI / 2) rot += Math.PI;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, rot });
      want += step;
    }
    acc += L;
  }
  return out;
}

/** Scene → DXF entities (text height from paper mm through the plot scale). */
export function toDxfEntities(scene, mmPerUnit) {
  const out = [];
  for (const it of scene.items) {
    const from = out.length;
    if (it.kind === 'poly') out.push(it.z ? { type: 'poly3d', layer: it.layer, pts: it.pts, closed: it.closed, ...(it.xdata ? { xdata: it.xdata } : {}) } : { type: 'poly', layer: it.layer, pts: it.pts, closed: it.closed, elev: it.elev || 0 });
    else if (it.kind === 'arc') out.push({ type: 'arc', layer: it.layer, c: it.c, r: it.r, a0: it.a0, a1: it.a1 });
    else if (it.kind === 'segs') { for (const g of it.segs) out.push({ type: 'line', layer: it.layer, a: { x: g[0], y: g[1] }, b: { x: g[2], y: g[3] } }); }   // 0.15 MW.840: hatch lines ('fill', a solid tint, is not written)
    else if (it.kind === 'point') out.push({ type: 'point', layer: it.layer, x: it.x, y: it.y, z: it.z });
    else if (it.kind === 'points') eachPoint(it, (x, y, z) => out.push({ type: 'point', layer: it.layer, x, y, z }));
    else if (it.kind === 'markers') {   // 0.15: each point stays a POINT (its place and elevation), with its marker as lines and circles around it
      const shape = markerShape(it.marker.kind, it.marker.size * it.unit), color = nearestAci(parseInt(it.color.slice(1), 16));
      for (let i = 0; i < it.x.length; i++) {
        const x = it.x[i], y = it.y[i];
        out.push({ type: 'point', layer: it.layer, x, y, z: it.z[i] });
        for (const g of shape.segs) out.push({ type: 'line', layer: it.layer, color, a: { x: x + g[0], y: y + g[1] }, b: { x: x + g[2], y: y + g[3] } });
        for (const r of shape.circles) out.push({ type: 'circle', layer: it.layer, color, c: { x, y }, r });
        if (shape.disc) for (const k of [1, 0.75, 0.5, 0.25]) out.push({ type: 'circle', layer: it.layer, color, c: { x, y }, r: shape.disc * k });
      }
    }
    else if (it.kind === 'text') {
      const h = it.mm / mmPerUnit;
      // DXF text sits on its baseline; move a middle-anchored label down by half its height
      const dx = it.middle ? Math.sin(it.rot) * h / 2 : 0, dy = it.middle ? -Math.cos(it.rot) * h / 2 : 0;
      out.push({ type: 'text', layer: it.layer, x: it.x + dx, y: it.y + dy, h, rot: it.rot, text: it.text, align: it.align });
    }
    if (it.dxf) for (let i = from; i < out.length; i++) Object.assign(out[i], it.dxf);   // an element style's own color and dashes (element-scene.js)
  }
  return out;
}
