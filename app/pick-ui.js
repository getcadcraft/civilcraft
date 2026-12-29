/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pick-ui.js: civilcraft.js's 15 bindings for this topic, moved out of init() unchanged (0.11 PERF.71 round two, perf-finish-11 r2 civil-detail; no behaviour change).
 * mountPick(ctx) is called once by init(); ctx carries what the closure shared with this code: values by name, and
 * accessors for the variables init() assigns (read and written as ctx.<name>, exactly as the closure's own variable was).
 */
import { nearestSnap, snapTargets, segmentSnap, snapSegments, alignmentSnaps } from './snap.js';
import { t } from './i18n.js';
import { el, num } from './ui-util.js';
import { bulgeThrough, flatten } from './featureline.js';
import { fixed } from './units.js';
import { lassoMode, thin } from './lasso-core.js';
import { lassoPoints } from './points.js';
import { pointInPoly } from './tin.js';
import { pointGrid, POINT_GRID_FROM } from './point-grid.js';   // PERF.81
import { rankCandidates, buildChain, inBox, boxMode, mergeSelection, selectionMode } from './revit-select.js';   // ТЗ-007

export function mountPick(ctx) {
  const { ST, ui, SNAP_TOOLS, snapsTool, view, refresh, commitPaste, measureText, finishDraft, say, is3D } = ctx;

  /** s-3311: the offset alignments and curve returns as snap lines: [{ l: the line (project.lineRef), al: its chords and joints }]. */
  function lineSnaps() {
    const s = ST.project.state;
    return [...(s.offsetAlignments || []), ...(s.curveReturns || [])].filter((o) => o.on !== false).map((o) => ST.project.lineRef(o.id)).filter((r) => r?.ok).map((l) => ({ l, al: alignmentSnaps([{ id: l.id, pis: [], al: l.al }]) }));
  }
  /** The elevation of such a line at a place on it ({} when it has none). */
  const zOn = (l, x, y) => { const k = l.al.stationOffset(x, y), z = k ? l.z(k.sta) : null; return Number.isFinite(z) ? { z } : {}; };
  /** 0.9 WB.10: the closest vertex of anything drawn, or survey point, within 10 pixels of screen point s. */
  function snapHere(s, skip = null, skipN = null, from = null) {   // skipN: FX.801, the survey point being dragged (it must not snap to itself); from: FX.846, the vertex the perpendicular is square from while a vertex is edited
    const als = alignmentSnaps(ST.project.state.alignments.filter((a) => !skip || !a.pis.includes(skip)).map((a) => ({ id: a.id, pis: a.pis, al: ST.project.alignment(a) })), { skip });   // FX.846: the alignments' joints and centerlines
    for (const { l, al } of lineSnaps()) { als.segs.push(...al.segs); als.ends.push(...al.ends.map((e) => ({ ...e, line: l }))); }   // s-3311: offset alignments and curve returns
    const v = nearestSnap(snapTargets(ST.project.state, { skip, alignments: als }), (x, y) => view.toScreen(x, y), s, 10);
    const p = nearestPoint(s, 10, false, skipN);
    if (p && (!v || Math.hypot(view.toScreen(p.x, p.y).x - s.x, view.toScreen(p.x, p.y).y - s.y) < Math.hypot(view.toScreen(v.x, v.y).x - s.x, view.toScreen(v.x, v.y).y - s.y))) return { x: p.x, y: p.y, z: p.z, kind: 'point', label: String(p.n) };
    if (v) { const l = v.kind === 'curveend' && v.ref?.line; return l ? { ...v, ...zOn(l, v.x, v.y) } : v; }
    // 0.10.1 #1970: no vertex there, so the lines themselves: where two cross, a middle, the perpendicular from the last point placed, the nearest place
    const h = segmentSnap(snapSegments(ST.project.state, { skip, alignments: als }), view.toWorld(s.x, s.y), 10 / view.zoom, { from: from || (ST.draft.length && !ST.pickJob ? ST.draft[ST.draft.length - 1] : null) });
    if (h?.src?.al) {   // on an alignment's curve: the exact place, not the chord's
      const so = h.src.al.stationOffset(h.x, h.y);
      if (so && Math.hypot(so.x - h.x, so.y - h.y) < 0.05) { h.x = so.x; h.y = so.y; }
      const l = lineSnaps().find((q) => q.l.al === h.src.al);
      if (l) Object.assign(h, zOn(l.l, h.x, h.y));
    }
    if (h) delete h.src;
    return h;
  }
  /** 0.9 WB.15: a Pick button (next to an easting / northing) waits for one plan click; Esc cancels. */
  function armPick(label, cb, extra = null) {   // FX.802: extra = { enter() (Enter ends a multi-pick), cancel() (Esc) }
    if (is3D()) { say(t('cv.pick.plan')); return; }
    ST.pickJob = { label, cb, ...(extra || {}) };
    ui.over.classList.add('is-picking');
    say(t('cv.pick.armed', { what: label }));
    view.invalidate();
  }
  /** 0.10.1 #1970: ring one vertex on the plan (a table row under the pointer or with the focus); null = none. */
  function setHot(get) {   // get: () => the vertex as it is now (it follows an edit), or null
    if (!get && !ST.hotVertex) return;
    ST.hotVertex = typeof get === 'function' ? get : null; view.invalidate();
  }
  const hotPoint = () => { let p = null; try { p = ST.hotVertex?.(); } catch { p = null; } return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null; };
  function endPick() { ST.pickJob = null; ST.snapHit = null; ui.over.classList.remove('is-picking'); view.invalidate(); }
  /** A small button that arms a pick: `onPick({x, y, z?})` gets the snapped place. */
  function pickBtn(what, onPick, extra = {}) { return el('button', { type: 'button', className: 'btn-line btn-sm-cc cv-pick', 'data-cv-pick': '', title: t('cv.pick.title', { what }), 'aria-label': t('cv.pick.title', { what }), onclick: () => armPick(what, onPick), ...extra }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' })); }

  function click(w, s, d = {}) {
    const tz = ST.typedPoint && Number.isFinite(ST.typedZ) ? ST.typedZ : null;   // 0.15 FX.1073: Civil input's typed elevation, for this one point
    if (ST.mounts.job) {   // 0.12 SW.4: a job that drives the plan takes the click (Alt = no snap, as for a Pick)
      const j = ST.mounts.job, h = d.alt ? null : snapHere(s);
      try { j['click'](h ? { x: h.x, y: h.y, raw: w } : { x: w.x, y: w.y, raw: w }, d); } catch { /* the add-on's job is its own */ }
      view.invalidate();
      return;
    }
    if (ST.pickJob) {   // 0.9 WB.15
      const j = ST.pickJob, h = d.alt ? null : snapHere(s);
      endPick();
      j.cb(h ? { x: h.x, y: h.y, z: h.z, kind: h.kind, label: h.label, raw: { x: w.x, y: w.y } } : tz !== null ? { x: w.x, y: w.y, z: tz, kind: 'typed', raw: { x: w.x, y: w.y } } : { x: w.x, y: w.y, raw: { x: w.x, y: w.y } });   // FX.801: kind + label say what was snapped (a Pick for an elevation tells where it came from)
      return;
    }
    if (ST.tool === 'design-point' && ctx.dpUi.ownsTool(ST.tool)) {   // 0.12 CV.7: a design point at the snap (Alt = none), its elevation from the snap, typed, or the ground
      ctx.dpUi.click(d.alt ? null : snapHere(s), tz !== null ? { x: w.x, y: w.y, z: tz } : w);
      view.invalidateScene(); view.invalidate();
      return;
    }
    if (ST.tool === 'select' && (ST.ptMode === 'add' || ST.ptMode === 'remove')) {   // FX.801 (s-2347): the Add / Remove points buttons: a plain click does what Shift+click does
      const pt = nearestPoint(s, 10, false);
      if (!pt) { say(t('cv.pts.mode.none')); return; }
      if (ST.ptMode === 'add') ST.picked.add(pt.n); else ST.picked.delete(pt.n);
      ST.sel = null; ST.selPvi = -1; refresh(); say(t('cv.pts.selected', { n: ST.picked.size, count: num(ST.picked.size) }));
      return;
    }
    let snapZ = null;   // 0.10.1 #1970: a snap on a feature line or a pad edge knows its elevation there (the Feature line tool takes it)
    if (!d.alt && snapsTool(ST.tool)) {
      let h = snapHere(s);
      if (ctx.revit?.active() && ST.draft.length) h = ctx.revit.drawingCursor(s, ST.draft[ST.draft.length - 1], h, d.shift);   // ТЗ-007: Shift-ortho + alignment snap
      if (h) { w = { x: h.x, y: h.y }; if (h.kind !== 'point' && Number.isFinite(h.z)) snapZ = h.z; }
    }
    if (tz !== null) snapZ = tz;   // a typed elevation is used exactly, like the typed place
    if (ctx.sfUi.ownsTool(ST.tool) && ctx.sfUi.click(ST.tool, w, s, d)) { view.invalidateScene(); view.invalidate(); return; }   // 0.13.1 s-2582: the Edit surface tools
    if (ctx.lsUi.ownsTool(ST.tool) && ctx.lsUi.click(ST.tool, w, s)) { view.invalidateScene(); view.invalidate(); return; }   // 0.7 LD: Plant places at once
    if (ctx.wmUi.ownsTool(ST.tool) && ctx.wmUi.click(ST.tool, w)) { view.invalidateScene(); view.invalidate(); return; }   // 0.8 LC.16: a node places at once; a link takes two clicks
    if (ctx.plUi.ownsTool(ST.tool) && ctx.plUi.click(ST.tool, w, s)) { view.invalidateScene(); view.invalidate(); return; }   // 0.7 PL: equipment and an added support place at once
    if (ST.tool === 'paste' && ST.pasteJob) {
      const j = ST.pasteJob;
      commitPaste(j.pts, w.x - j.anchor.x, w.y - j.anchor.y, j.label, j.from, j.note);
      return;
    }
    if (ST.tool === 'select') {
      if (ctx.revit?.active()) { selectRevit(s, w, d); return; }
      if (d.alt && !d.shift && pickUnder(s)) return;   // s-3311: Alt+click takes the next object under the pointer
      if (d.shift) {
        // Shift+click adds a survey point to the selection, or takes it out
        const pt = nearestPoint(s, 8, false);
        if (!pt) { const pc = ctx.pcUi.pick(w); if (pc) ctx.pcUi.toggle(pc.id); return; }   // 0.15 MW.840: Shift+click adds a parcel to the selection, or takes it out
        if (pt) { if (ST.picked.has(pt.n)) ST.picked.delete(pt.n); else ST.picked.add(pt.n); ST.sel = null; ST.selPvi = -1; refresh(); say(t('cv.pts.selected', { n: ST.picked.size, count: num(ST.picked.size) })); }
        return;
      }
      const hit = pickAt(s);
      ST.picked.clear();
      if (hit?.kind === 'ttemplate') { ctx.tpUi.showTerrain(hit.id); return; }   // s-3311
      if (hit?.kind === 'point') { ST.picked.add(hit.p.n); ST.sel = null; } else ST.sel = hit;
      ST.selPvi = -1;
      if (hit?.kind === 'alignment' && !ui.profPanel.hidden) ui.profAl.dataset.want = hit.id;
      refresh();
      return;
    }
    if (ctx.dwUi.ownsTool(ST.tool)) { ctx.dwUi.click(ST.tool, w, s, snapZ, tz); view.invalidateScene(); view.invalidate(); return; }   // 0.14 FX.958: the Drawing tab's tools (snapped place; Alt = free)
    if (ST.tool === 'feature') {   // 0.4 V14: a survey point's place and elevation, else the ground's (finish); the first vertex closes
      const p = nearestPoint(s, 10, true), at = p ? { x: p.x, y: p.y } : { x: w.x, y: w.y };
      if (ST.flRPick) { ctx.flUi.radiusPoint(at); return; }   // 0.12 SU.2168: a point the curve at the PI before the last one passes through (its radius)
      const bendTo = (end) => { if (ST.flMid) { const b = bulgeThrough(ST.draft[ST.draft.length - 1], ST.flMid, end); if (b) ST.draft[ST.draft.length - 1].b = b; else delete ST.draft[ST.draft.length - 1].b; ST.flMid = null; } };
      if (ST.draft.length >= 3 || (ST.flMid && ST.draft.length >= 2)) { const q = view.toScreen(ST.draft[0].x, ST.draft[0].y); if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { bendTo(ST.draft[0]); ST.draftClosed = true; finishDraft(); return; } }
      bendTo(at);
      ST.draft.push(p ? { x: p.x, y: p.y, z: p.z, n: p.n } : snapZ !== null ? { x: w.x, y: w.y, z: snapZ } : { x: w.x, y: w.y });
      if (ST.flArc) ST.draft[ST.draft.length - 1].r = ctx.flUi.curveRadius();   // 0.12 SU.2168: with the curve mode on this vertex is a PI: a tangent curve of the current radius (once it has a line on both sides)
      if (tz !== null) say(t('ci.click.z', { n: ST.draft.length, z: fixed(tz, 3) })); else
      say(ST.flArc ? t('fl.curve.click', { n: ST.draft.length, r: fixed(ctx.flUi.curveRadius(), 2) }) : p ? t('fl.click.point', { n: p.n, z: fixed(p.z, 2) }) : snapZ !== null ? t('fl.click.snapz', { n: ST.draft.length, z: fixed(snapZ, 2) }) : t('fl.click.ground', { n: ST.draft.length }));
      view.invalidate();
      return;
    }
    if (ST.tool === 'measure') {   // 0.7 PL.10: survey points snap; the first point again closes the shape (area)
      if (ST.measClosed) { ST.draft = []; ST.measClosed = false; }
      if (ST.draft.length >= 3) { const q = view.toScreen(ST.draft[0].x, ST.draft[0].y); if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { ST.measClosed = true; say(measureText(ST.draft, true)); view.invalidate(); return; } }
      const p = nearestPoint(s, 10, false);
      ST.draft.push(p ? { x: p.x, y: p.y, z: p.z } : { x: w.x, y: w.y });
      say(measureText(ST.draft, false));
      view.invalidate();
      return;
    }
    if (ST.tool === 'breakline') {
      const p = nearestPoint(s, 14, true);
      if (!p && tz !== null) { ST.draft.push({ x: w.x, y: w.y, z: tz }); say(t('ci.click.z', { n: ST.draft.length, z: fixed(tz, 3) })); return; }   // 0.15 FX.1073: a typed place and elevation is a vertex of its own
      if (!p) { say(t('cv.bl.click.need')); return; }
      if (ST.draft.length && ST.draft[ST.draft.length - 1].n === p.n) return;
      ST.draft.push({ x: p.x, y: p.y, z: p.z, n: p.n });
      say(t('cv.bl.click', { n: p.n, z: fixed(p.z, 2) }));
    } else if (ST.tool === 'mass') {   // 0.7 LC.1: a click near a parcel corner or a survey point takes its place; the first corner again closes
      if (ST.draft.length >= 3) { const q = view.toScreen(ST.draft[0].x, ST.draft[0].y); if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { finishDraft(); return; } }
      let hit = null;
      for (const pc of ST.project.state.parcels || []) for (const c of pc.pts) { const q = view.toScreen(c.x, c.y); if (Math.hypot(q.x - s.x, q.y - s.y) < 10) hit = c; }
      const p = hit ? null : nearestPoint(s, 10, false);
      ST.draft.push(hit ? { x: hit.x, y: hit.y } : p ? { x: p.x, y: p.y } : { x: w.x, y: w.y });
      say(t('ms.click', { k: ST.draft.length }));
    } else if (ST.tool === 'parcel') {   // 0.4 V21: a click near a survey point takes its place; the first corner again closes
      if (ST.draft.length >= 3) { const q = view.toScreen(ST.draft[0].x, ST.draft[0].y); if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { finishDraft(); return; } }
      const p = nearestPoint(s, 10, false);
      ST.draft.push(p ? { x: p.x, y: p.y } : { x: w.x, y: w.y });
      say(p ? t('pc.click.point', { n: p.n, k: ST.draft.length }) : t('pc.click', { k: ST.draft.length }));
    } else if (ST.tool === 'pipe') {
      const st = structAt(s);
      if (ST.draft.length && st && ST.draft[ST.draft.length - 1].sid === st.id) return;
      ST.draft.push(st ? { x: st.x, y: st.y, sid: st.id } : tz !== null ? { x: w.x, y: w.y, z: tz } : { x: w.x, y: w.y });   // z: the new structure's rim
      say(st ? t('cv.pp.joined', { name: st.name }) : t('cv.pp.placed'));
    } else {
      if (ST.typedPoint) { ST.draft.push(tz !== null && ST.tool === 'pad' ? { x: w.x, y: w.y, z: tz } : { x: w.x, y: w.y }); view.invalidate(); return; }   // a typed point is never dropped as "too close to the last": pad keeps its elevation
      if (ST.draft.length && Math.hypot(view.toScreen(ST.draft[ST.draft.length - 1].x, ST.draft[ST.draft.length - 1].y).x - s.x, view.toScreen(ST.draft[ST.draft.length - 1].x, ST.draft[ST.draft.length - 1].y).y - s.y) < 3) return;
      ST.draft.push({ x: w.x, y: w.y });
    }
    view.invalidate();
  }

  /** Add the survey points inside the screen rectangle a–b to the selection. */
  function boxSelect(a, b) {
    const p = view.toWorld(Math.min(a.x, b.x), Math.max(a.y, b.y)), q = view.toWorld(Math.max(a.x, b.x), Math.min(a.y, b.y));
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    let added = 0;
    const T = ST.project.pointTable;   // 0.11: the table's columns; a name is read only for a point inside the box
    for (const b of T.blocks) for (let k = 0; k < b.n; k++) {
      const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
      if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue;
      const n = o ? o.n : T.rowName(b, k);
      if (!ST.picked.has(n)) { ST.picked.add(n); added++; }
    }
    ST.sel = null; ST.selPvi = -1;
    refresh();
    view.invalidate();
    say(added ? t('cv.pts.box', { added: t('cv.pts.n', { n: added, count: num(added) }), total: t('cv.pts.n', { n: ST.picked.size, count: num(ST.picked.size) }) }) : t('cv.pts.box.none'));
  }

  // 0.4 W2.7: a Shift+drag stays a box while it runs close to the line from its start; once it bends more than 12 px off
  // that line it is a lasso. Its mode follows the first sideways move (right = window, left = crossing) until Space picks one.
  function lassoTrack(d) {
    if (d.kind === 'box') {
      const a = d.s, b = d.last, L = Math.hypot(b.x - a.x, b.y - a.y);
      const off = (q) => (L < 1 ? Math.hypot(q.x - a.x, q.y - a.y) : Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / L);
      if (!d.path.some((q) => off(q) > 12)) return;
      d.kind = 'lasso';
    }
    if (!d.spaced) d.mode = lassoMode(d.s, d.path.find((q) => lassoMode(d.s, q)) || d.last) || d.mode || 'window';
    if (d.said !== d.mode) { d.said = d.mode; say(t('cv.lasso.' + d.mode)); }
  }
  function lassoPick(path, mode) {
    const z = view.zoom;
    const pts = thin(path, 2).map((q) => view.toWorld(q.x, q.y));
    const got = lassoPoints(ST.project.points, pts, mode, 4 / z);
    let added = 0;
    for (const pt of got) if (!ST.picked.has(pt.n)) { ST.picked.add(pt.n); added++; }
    ST.sel = null; ST.selPvi = -1;
    refresh();
    view.invalidate();
    say(added ? t('cv.pts.box', { added: t('cv.pts.n', { n: added, count: num(added) }), total: t('cv.pts.n', { n: ST.picked.size, count: num(ST.picked.size) }) }) : t('cv.pts.lasso.none'));
  }

  function nearestPoint(s, px, needZ, skipN = null) {
    if (ST.typedPoint) return null;   // 0.13.1 s-2578: a point typed as station and offset is not pulled onto a survey point near it
    // 0.11 (the cap lifted): walked as the table's columns (every mouse move: no object a point); the nearest one comes back as a point object
    let bb = null, bk = -1, bd = px;
    const vb = view.viewBounds(), T = ST.project.pointTable;
    if (T.count >= POINT_GRID_FROM) {
      // PERF.81: on a big table only the points in the grid cells around the pointer are tested (same rule, same order)
      const g = pointGrid(T), w = view.toWorld(s.x, s.y), rows = g.near(w.x, w.y, px / view.zoom);
      for (let i = 0; i < rows.length; i++) {
        const b = T.blocks[g.bi[rows[i]]], k = g.k[rows[i]];
        const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
        if (needZ && (o ? o.z === null : b.z[k] !== b.z[k])) continue;
        if (x < vb.minX || x > vb.maxX || y < vb.minY || y > vb.maxY) continue;
        const q = view.toScreen(x, y), d = Math.hypot(q.x - s.x, q.y - s.y);
        if (d < bd) { if (skipN !== null && (o ? o.n : T.rowName(b, k)) === skipN) continue; bd = d; bb = b; bk = k; }
      }
      return bb ? T.rowGet(bb, bk) : null;
    }
    for (const b of T.blocks) for (let k = 0; k < b.n; k++) {
      const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
      if (needZ && (o ? o.z === null : b.z[k] !== b.z[k])) continue;
      if (x < vb.minX || x > vb.maxX || y < vb.minY || y > vb.maxY) continue;
      const q = view.toScreen(x, y), d = Math.hypot(q.x - s.x, q.y - s.y);
      if (d < bd) { if (skipN !== null && (o ? o.n : T.rowName(b, k)) === skipN) continue; bd = d; bb = b; bk = k; }
    }
    return bb ? T.rowGet(bb, bk) : null;
  }

  /** Grips of the selected alignment (PIs) or pad (corners) under screen point s. */
  function gripAt(s) {
    const a = ctx.selAl(), d = ctx.selPad();
    const R = ctx.gripR();
    const fc = ctx.fcUi.grip(s);   // MW.377: the fence whose points are being edited
    if (fc) return fc;
    const test = (list, label, get, keys = null) => { for (let i = 0; i < list.length; i++) { const q = view.toScreen(list[i].x, list[i].y); if (Math.abs(q.x - s.x) <= R && Math.abs(q.y - s.y) <= R) return { list, i, label, get, keys }; } return null; };   // keys: 0.11 PERF.21 hint for the move's undo step
    if (a) return test(a.pis, t('cv.undo.pi.move'), () => ctx.findAl(a.id)?.pis, ST.project.keysOf('alignments', a.id));
    const pg = ctx.plUi.grip(ST.sel);   // 0.7 PL: supports, route vertices, equipment, obstacles
    if (pg) return pg.only >= 0 ? (test([pg.list[pg.only]], '', null) ? { list: pg.list, i: pg.only, label: pg.label, get: pg.get } : null) : test(pg.list, pg.label, pg.get);
    const lg = ctx.lsUi.grip(ST.sel);   // 0.7 LD: a plant, bed / hedge corners, grading corners, spots, edited contours
    if (lg) return lg.only >= 0 ? (test([lg.list[lg.only]], '', null) ? { list: lg.list, i: lg.only, label: lg.label, get: lg.get } : null) : test(lg.list, lg.label, lg.get);
    const sg = ctx.sfUi.grip(ST.sel);   // 0.13.1 s-2582: the surface boundary's corners (a move that would cross the outline is refused)
    if (sg) { const h = test(sg.list, sg.label, sg.get); return h ? { ...h, apply: sg.apply } : null; }
    const rg = ctx.ixUi?.grip(ST.sel);   // s-3311: a curve return's radius
    if (rg) { const h = test(rg.list, rg.label, rg.get); return h ? { ...h, apply: rg.apply } : null; }
    const fg = ctx.flUi.grip(ST.sel);   // 0.4 V14: a feature line's vertices
    if (fg) { const h = test(fg.list, fg.label, fg.get, fg.keys || null); return h && fg.apply ? { ...h, apply: fg.apply } : h; }   // apply: 0.12 SU.2168, a line with tangent curves is moved by its PIs (features-edit-ui.js)
    const pc = ST.sel?.kind === 'parcel' ? ctx.pcUi.find(ST.sel.id) : null;   // 0.15 MW.835: a selected parcel's corners drag like a pad's
    if (pc) return pc.members?.length ? null : test(pc.pts, t('pc.undo.corner'), () => ctx.pcUi.find(pc.id)?.pts, ST.project.keysOf('parcels', pc.id));
    if (d) return test(d.pts, t('cv.undo.pad.corner'), () => ctx.findPad(d.id)?.pts, ST.project.keysOf('pads', d.id));
    const st = ctx.selStruct();
    if (st && test([st], '', null)) { const list = ctx.net().structures; return { list, i: list.indexOf(st), label: t('cv.undo.st.move'), get: () => ctx.net()?.structures, keys: ['k:network'] }; }
    return null;
  }

  function structAt(s, px = 10) {
    let best = null, bd = px;
    for (const x of ctx.net()?.structures || []) { const q = view.toScreen(x.x, x.y); const d = Math.hypot(q.x - s.x, q.y - s.y); if (d < bd) { bd = d; best = x; } }
    return best;
  }
  /** s-3311: everything under screen point s, one of a kind each line or shape, in a fixed order. */
  function stackAt(s) {
    const w = view.toWorld(s.x, s.y), tol = 7 / view.zoom, S = ST.project.state, out = [];
    const near = (pts) => pts.length > 1 && polyDist(pts, w) < tol;
    for (const a of S.alignments) { const al = ST.project.alignment(a); if (near(al.ok ? al.polyline(Infinity, Math.PI / 90) : a.pis)) out.push({ kind: 'alignment', id: a.id, name: a.name }); }
    for (const { l } of lineSnaps()) if (near(l.al.polyline(Infinity, Math.PI / 90))) out.push({ kind: 'offalign', id: l.id, name: l.name });
    for (const f of S.features || []) if (near(f.closed ? [...flatten(f), flatten(f)[0]] : flatten(f))) out.push({ kind: 'feature', id: f.id, name: f.name });
    for (const p of S.pads) if (pointInPoly(w.x, w.y, p.pts) || near([...p.pts, p.pts[0]])) out.push({ kind: 'pad', id: p.id, name: p.name });
    const tt = ctx.tpUi?.pickTerrain(w, tol); if (tt) out.push(tt);
    const pc = ctx.pcUi.pick(w); if (pc) out.push({ kind: 'parcel', id: pc.id, name: pc.name });
    return out;
  }
  function pickUnder(s) {
    const L = stackAt(s);
    if (!L.length) return false;
    const at = L.findIndex((x) => x.kind === ST.sel?.kind && x.id === ST.sel.id), i = (at + 1) % L.length, x = L[i];
    ST.picked.clear(); ST.selPvi = -1;
    if (x.kind === 'ttemplate') { ST.sel = null; ctx.tpUi.showTerrain(x.id); } else { ST.sel = { kind: x.kind, id: x.id }; refresh(); }
    say(t('cv.under', { i: i + 1, n: L.length, name: x.name || x.id }));
    return true;
  }
  function pickAt(s) {
    const w = view.toWorld(s.x, s.y), tol = 7 / view.zoom;
    if (ctx.lsUi.active()) { const h = ctx.lsUi.pick(w, tol); if (h) return h; }   // 0.7 LD: in the Landscape workspace the plants come first
    if (ctx.plUi.active()) { const h = ctx.plUi.pick(w, tol); if (h) return h; }   // 0.7 PL: in the Power lines workspace supports and spans come first
    { const tb = ctx.ptUi.hit(w); if (tb) return tb; }   // 0.15 MW.835: a table is drawn over the plan, so it is picked first
    const st = structAt(s);
    if (st) return { kind: 'structure', id: st.id };
    let best = null, bd = tol;
    for (const p of ctx['net']()?.pipes || []) {
      const a = ctx.findStruct(p.from), b = ctx.findStruct(p['to']);
      if (!a || !b) continue;
      const d = polyDist([a, b], w);
      if (d < bd) { bd = d; best = { kind: 'pipe', id: p.id }; }
    }
    for (const a of ST.project.state.alignments) {
      const al = ST.project.alignment(a);
      const line = al.ok ? al.polyline(Infinity, Math.PI / 90) : a.pis;
      const d = polyDist(line, w);
      if (d < bd) { bd = d; best = { kind: 'alignment', id: a.id }; }
    }
    { const rt = ctx.ixUi?.pick(w, bd); if (rt) { best = rt; bd *= 0.5; } }   // s-3311: a curve return or an edge of an intersection corridor
    const fh = ctx.flUi.pick(w, bd);   // 0.4 V14: a feature line nearer than anything so far
    if (fh) { best = fh; bd = 0; }
    for (const p of ST.project.state.pads) {
      const d = pointInPoly(w.x, w.y, p.pts) ? 0 : polyDist([...p.pts, p.pts[0]], w);
      if ((d < bd || (d === 0 && !best)) && best?.kind !== 'feature') { bd = d; best = { kind: 'pad', id: p.id }; }
    }
    if (best) return best;
    const pt = nearestPoint(s, 6, false);
    if (pt) return { kind: 'point', p: pt };
    { const sb = ctx.sfUi.pick(w, tol); if (sb) return sb; }   // 0.13.1 s-2582: the surface's outer boundary
    for (const f of ctx.gisReg.pick) { const h = f(w, tol); if (h) return h; }   // GIS: a feature of a GIS layer
    { const wm = ctx.wmUi.pick(w, tol); if (wm) return wm; }   // 0.8 LC.16: a water node or pipe
    { const rv = ctx.rvUi.pick(w, tol); if (rv) return rv; }   // 0.8 SU.957: a river's centreline or cut lines
    const area = ctx.msUi.pick(w) || ctx.drUi.pick(w) || ctx.pcUi.pick(w) || ctx.swUi.pick(w) || ctx.lsUi.pick(w, tol) || ctx.plUi.pick(w, tol);   // 0.7 LD: plants, hedges, beds last in the Civil workspace   // 0.4 V19/V21: inside a catchment, else a parcel (anything nearer wins); 0.6 WL.28 a swept path
    if (area) return area;
    { const tt = ctx.tpUi?.pickTerrain(w, tol); if (tt) return tt; }   // s-3311: a terrain template's shape
    return null;
  }
  function polyDist(pts, p) {
    let d = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
      d = Math.min(d, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
    }
    return d;
  }

  // ---- ТЗ-007 §3.7: Revit-style selection, Tab cycling and window/crossing boxes ----
  const near = (p, w) => Math.hypot(p.x - w.x, p.y - w.y);
  function cleanSel() { ST.revitSelected = []; ST.revitChain = null; ST.tabPick = null; ST.revitHover = null; }

  /** All element candidates under screen point s, ordered by screen distance and type. */
  function pickCandidates(s, tolPx = 12) {
    const w = view.toWorld(s.x, s.y), tol = tolPx / Math.max(view.zoom, 1e-6), out = [];
    const push = (cand, dWorld = 0) => {
      if (!cand) return;
      const dist = dWorld * view.zoom;
      if (dist <= tolPx) out.push({ ...cand, key: `${cand.kind}:${cand.id ?? cand.n}`, dist });
    };
    const tb = ctx.ptUi.hit(w); if (tb) push({ kind: 'table', id: tb.id, name: 'Point table' }, 0);
    const st = structAt(s, tolPx); if (st) push({ kind: 'structure', id: st.id, name: 'Structure' }, near(st, w));
    for (const p of ctx['net']()?.pipes || []) {
      const a = ctx.findStruct(p.from), b = ctx.findStruct(p['to']);
      if (a && b) push({ kind: 'pipe', id: p.id, name: 'Pipe', geom: [a, b] }, polyDist([a, b], w));
    }
    for (const a of ST.project.state.alignments) {
      const al = ST.project.alignment(a), line = al.ok ? al.polyline(Infinity, Math.PI / 90) : a.pis;
      push({ kind: 'alignment', id: a.id, name: a.name || 'Alignment', geom: line }, polyDist(line, w));
    }
    const fh = ctx.flUi.pick(w, tol); if (fh) {
      const f = ST.project.state.features.find((q) => q.id === fh.id);
      push({ ...fh, geom: f ? flatten(f) : null }, tol * 0.5);
    }
    for (const p of ST.project.state.pads) {
      const d = pointInPoly(w.x, w.y, p.pts) ? 0 : polyDist([...p.pts, p.pts[0]], w);
      push({ kind: 'pad', id: p.id, name: p.name || 'Pad', geom: [...p.pts, p.pts[0]], closed: true }, d);
    }
    for (const p of ST.project.state.parcels || []) {
      if (!p.pts) continue;
      const d = pointInPoly(w.x, w.y, p.pts) ? 0 : polyDist([...p.pts, p.pts[0]], w);
      push({ kind: 'parcel', id: p.id, name: p.name || 'Parcel', geom: [...p.pts, p.pts[0]], closed: true }, d);
    }
    const pt = nearestPoint(s, tolPx, false);
    if (pt) push({ kind: 'point', id: pt.n, n: pt.n, name: 'Point ' + pt.n }, near(pt, w));
    const sb = ctx.sfUi.pick(w, tol); if (sb) push(sb, tol * 0.5);
    for (const f of ctx.gisReg.pick) { const h = f(w, tol); if (h) push(h, tol * 0.5); }
    const wm = ctx.wmUi.pick(w, tol); if (wm) push(wm, tol * 0.5);
    const rv = ctx.rvUi.pick(w, tol); if (rv) push(rv, tol * 0.5);
    const area = ctx.msUi.pick(w) || ctx.drUi.pick(w) || ctx.pcUi.pick(w) || ctx.swUi.pick(w) || ctx.lsUi.pick(w, tol) || ctx.plUi.pick(w, tol);
    if (area) push(area, tol * 0.5);
    return rankCandidates(out, tolPx);
  }

  /** Line-like edges for Tab chain selection (drawn lines are construction feature lines). */
  function revitEdges() {
    const out = [];
    for (const f of ST.project.state.features) {
      const pts = flatten(f);
      for (let i = 1; i < pts.length; i++) out.push({ id: f.id, a: pts[i - 1], b: pts[i] });
    }
    for (const ring of [...ST.project.state.pads, ...(ST.project.state.parcels || [])]) {
      const P = ring.pts || [];
      for (let i = 0; i < P.length; i++) out.push({ id: ring.id, a: P[i], b: P[(i + 1) % P.length] });
    }
    return out;
  }

  /** Apply the clicked candidate (including Tab-selected / chain candidates) to ST.sel. */
  function selectRevit(s, w, d = {}) {
    let hit = ST.tabPick?.candidate || pickCandidates(s)[0] || null;
    ST.tabPick = null; ST.revitHover = null;
    if (hit?.kind === 'chain') {
      const keys = Array.isArray(hit.keys) ? hit.keys : (hit.ids || []).map((id) => 'feature:' + id);
      const mode = selectionMode(d);
      ST.revitChain = hit.ids; ST.sel = { kind: 'chain', ids: hit.ids, name: hit.name };
      ST.picked.clear();
      if (mode === 'add' || mode === 'remove') ST.revitSelected = mergeSelection(ST.revitSelected, keys, mode);
      else ST.revitSelected = [...keys];
      say(''); view.invalidate(); refresh(); return;
    }
    if (hit?.kind === 'point') {
      if (d.shift) ST.picked.delete(hit.n); else ST.picked.add(hit.n);
      ST.sel = null; ST.selPvi = -1; refresh(); return;
    }
    const key = hit ? `${hit.kind}:${hit.id}` : null;
    const mode = selectionMode(d);
    if (mode !== 'replace' && !key) { view.invalidate(); return; }   // Ctrl/Shift on empty space keeps the selection
    if (mode === 'add' && key) {
      ST.revitSelected = mergeSelection(ST.revitSelected, key, 'add');
      ST.sel = { kind: hit.kind, id: hit.id, name: hit.name };
      ST.selPvi = -1; refresh(); view.invalidate(); return;
    }
    if (mode === 'remove' && key) {
      ST.revitSelected = mergeSelection(ST.revitSelected, key, 'remove');
      if (ST.sel && `${ST.sel.kind}:${ST.sel.id}` === key) ST.sel = ST.revitSelected.length ? { kind: ST.revitSelected[0].split(':')[0], id: ST.revitSelected[0].slice(ST.revitSelected[0].indexOf(':') + 1) } : null;
      ST.revitChain = null; refresh(); view.invalidate(); return;
    }
    ST.revitLastSel = { sel: ST.sel, chain: ST.revitChain, list: ST.revitSelected || [] };
    ST.picked.clear(); cleanSel();
    ST.revitSelected = key ? [key] : [];
    ST.revitChain = null;
    ST.sel = hit ? { kind: hit.kind, id: hit.id, name: hit.name } : null;
    ST.selPvi = -1;
    if (hit?.kind === 'alignment' && !ui.profPanel.hidden) ui.profAl.dataset.want = hit.id;
    refresh(); view.invalidate();
  }

  /** Revit window (left→right) / crossing (right→left) element box selection; Ctrl adds, Shift removes. */
  function elementBoxPick(s, e, mode, opts = {}) {
    if (!ctx.revit?.active()) return false;
    const a = view.toWorld(s.x, s.y), b = view.toWorld(e.x, e.y);
    const rect = { x0: a.x, y0: a.y, x1: b.x, y1: b.y }, m = mode || boxMode(s, e);
    const found = [];
    const test = (kind, id, bb, name) => { if (inBox(bb, rect, m)) found.push(`${kind}:${id}`); };
    const bbox = (pts) => {
      if (!pts?.length) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
      return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
    };
    for (const f of ST.project.state.features) { const bb = bbox(flatten(f)); if (bb) test('feature', f.id, bb); }
    for (const a2 of ST.project.state.alignments) { const bb = bbox(a2.pis); if (bb) test('alignment', a2.id, bb); }
    for (const p of ST.project.state.pads) { const bb = bbox(p.pts); if (bb) test('pad', p.id, bb); }
    for (const p of ST.project.state.parcels || []) { const bb = bbox(p.pts); if (bb) test('parcel', p.id, bb); }
    for (const p of ctx['net']()?.pipes || []) {
      const a3 = ctx.findStruct(p.from), b3 = ctx.findStruct(p['to']);
      if (a3 && b3) test('pipe', p.id, bbox([a3, b3]));
    }
    for (const x of ctx['net']()?.structures || []) test('structure', x.id, { minX: x.x, minY: x.y, maxX: x.x, maxY: x.y });
    const selMode = selectionMode(opts);
    const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1);
    const y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
    const T = ST.project.pointTable;
    for (const b of T.blocks) for (let k = 0; k < b.n; k++) {
      const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
      if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue;
      const n = o ? o.n : T.rowName(b, k);
      if (selMode === 'remove') ST.picked.delete(n); else ST.picked.add(n);
    }
    ST.revitSelected = mergeSelection(ST.revitSelected, found, selMode);
    if (selMode === 'replace') { ST.revitChain = null; ST.sel = null; }
    else if (selMode === 'add' && found.length) {
      const last = found[found.length - 1], sep = last.indexOf(':');
      ST.sel = { kind: last.slice(0, sep), id: last.slice(sep + 1) };
    } else if (selMode === 'remove' && ST.sel && found.includes(`${ST.sel.kind}:${ST.sel.id}`)) ST.sel = null;
    say('');   // selection count lives in the shell's left status label, not in the right-hand message
    view.invalidate(); refresh();
    return true;
  }

  return { snapHere, armPick, setHot, hotPoint, endPick, pickBtn, click, boxSelect, lassoTrack, lassoPick, nearestPoint, gripAt,
    pickCandidates, revitEdges, selectRevit, elementBoxPick, cleanSel, buildChain };
}
