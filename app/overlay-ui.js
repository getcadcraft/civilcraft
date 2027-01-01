/* SPDX-License-Identifier: Apache-2.0 */
/**
 * overlay-ui.js: civilcraft.js's 1 bindings for this topic, moved out of init() unchanged (0.11 PERF.71 round two, perf-finish-11 r2 civil-detail; no behaviour change).
 * mountOverlay(ctx) is called once by init(); ctx carries what the closure shared with this code: values by name, and
 * accessors for the variables init() assigns (read and written as ctx.<name>, exactly as the closure's own variable was).
 */
import { LABEL_FONT, mix } from './view.js';
import { bulgeThrough, flatten as flattenFl } from './featureline.js';
import { measure } from './measure.js';
import { t } from './i18n.js';
import { fixed, areaText, bearing } from './units.js';
import { LAYERS } from './scene.js';
import { readHandlesSetting, layerHandleColor } from './handles-layer-cv.js';   // 0.15 VX.9: selection and grips in the plan layer's color

export function mountOverlay(mc) {
  const { ST, units, syncDraftBar } = mc;
  // 0.15 VX.9: Settings > Global handlesLayer (shared entry cc-settings-global), on by default; the shell sends cc-handles-setting on a change
  let byLayer = readHandlesSetting(localStorage), lastView = null;
  window.addEventListener('cc-handles-setting', () => { byLayer = readHandlesSetting(localStorage); lastView?.invalidate(); });

  // ------------------------------------------------------------------ overlay
  function drawOverlay(ctx, v) {
    syncDraftBar();   // every change to the draft redraws the overlay, so the bar follows it here
    const C = v.colors;
    lastView = v;
    const HC = (layer) => layerHandleColor(LAYERS, layer, byLayer, C.bg, (tok) => v.colorOf(tok), C.action);   // the color the plan draws that layer in
    const S = (p) => v.toScreen(p.x, p.y);
    const path = (pts, close) => { ctx.beginPath(); pts.forEach((p, i) => { const q = S(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); if (close) ctx.closePath(); };
    const grip = (p, hot, col = C.action) => { const q = S(p); ctx.fillStyle = hot ? col : C.bg; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.fillRect(q.x - 4.5, q.y - 4.5, 9, 9); ctx.strokeRect(q.x - 4.5, q.y - 4.5, 9, 9); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    mc.svUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // MW.284: the volume surfaces, colored by depth, with their legend
    mc.drUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.4 V19/V20: catchments, flooded structures
    mc.pcUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.4 V21: the selected parcel
    mc.ptUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.15 MW.835: the selected table's frame
    mc.sfUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.13.1 s-2582: the selected surface boundary; the surface edits in red
    mc.cpUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // MW.485: the points Create points will place
    mc.abUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // MW.866: the points and falls the As-built check failed
    mc.soUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.13.1 s-2578: the point the typed station and offset make
    mc.msUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.7 LC.1: the selected mass
    for (const f of mc.gisReg.overlay) f(ctx, v, ST.sel);   // GIS: the picked feature
    mc.secUi.overlay(ctx, (x, y) => v.toScreen(x, y), C.action);   // 0.4 V13: the section on show
    if (ST.project.state.display.gradeOverlay) mc.flUi.gradeLayer(ctx, (x, y) => v.toScreen(x, y), C, ST.sel, LABEL_FONT);   // 0.5 WL.21: screen only
    mc.swUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.6 WL.28: the selected swept path, its vehicle where the slider is
    for (const f of ST.mounts.overlays) { ctx.save(); try { f(ctx, v, ST.sel); } catch { /* an add-on's drawing never stops the plan */ } ctx.restore(); }   // 0.12 SW.4: add-ons' overlays (civilcraft.mounts.overlay)
    mc.lsUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.7 LD: the selected plant, bed or hedge; the plant under the pointer
    mc.plUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.7 PL: the selection, its grips, and what fails (red)
    mc.pfUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.8 SU.914 rest: the saved free-section lines
    mc.syUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.15 s-2732: the inverse leg, the best fit and its points
    mc.mtUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.12 SU.2032: the line being measured along, the two points, the rubber band
    mc.solarUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.8 EG.15: ground PV tables
    mc.geoUi.overlay(ctx, (x, y) => v.toScreen(x, y), C);   // 0.8 EG.10/CV.1 (civil-geo_PART_3): junctions, striping, signs, crossings, turnouts
    mc.wmUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.8 LC.16: water nodes, pipes, pressures
    mc.rvUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // 0.8 SU.957: rivers, cut lines, the flood extent when shown
    mc.fcUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel, ST.tool);   // MW.377: the fence whose points are being edited
    mc.dpUi.overlay(ctx, (x, y) => v.toScreen(x, y), C, LABEL_FONT, v.viewBounds());   // 0.12 CV.7: design points, diamonds with their number, elevation and description
    mc.flUi.overlay(ctx, (x, y) => v.toScreen(x, y), { ...C, action: HC('C-GRAD-FEAT') }, ST.sel, LABEL_FONT);   // 0.4 V14: the selected feature line, its elevations and grades
    mc.ixUi?.overlay(ctx, (x, y) => v.toScreen(x, y), C, ST.sel);   // s-3311: a selected offset alignment or curve return, and its grip
    const a = mc.selAl();
    if (a) {
      const al = ST.project.alignment(a);
      const hc = HC('C-ROAD-CNTR');
      ctx.strokeStyle = mix(hc, C.bg, 0.25); ctx.lineWidth = 5; ctx.globalAlpha = 0.45;
      path(al.ok ? al.polyline(Infinity, Math.PI / 180) : a.pis); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.strokeStyle = hc; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); path(a.pis); ctx.stroke(); ctx.setLineDash([]);
      a.pis.forEach((p) => grip(p, false, hc));
    }
    const d = mc.selPad();
    if (d) {
      const hc = HC('C-GRAD-PADS');
      ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.globalAlpha = 0.5; path(d.pts, true); ctx.stroke(); ctx.globalAlpha = 1;
      d.pts.forEach((p) => grip(p, false, hc));
    }
    const st = mc.selStruct(), pp = mc.selPipe();
    if (st) { const q = S(st), hc = HC('C-STRM-STRC'); ctx.strokeStyle = hc; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q.x, q.y, 11, 0, Math.PI * 2); ctx.stroke(); grip(st, false, hc); }
    if (pp) { const a = mc.findStruct(pp.from), b = mc.findStruct(pp.to); if (a && b) { ctx.strokeStyle = HC('C-STRM-PIPE'); ctx.lineWidth = 6; ctx.globalAlpha = 0.45; path([a, b]); ctx.stroke(); ctx.globalAlpha = 1; } }
    if (ST.picked.size) {
      const vb = v.viewBounds();
      ctx.strokeStyle = C.action; ctx.lineWidth = 2; ctx.beginPath();
      const T = ST.project.pointTable;   // 0.11: columns first, the name only for a point in view
      for (const b of T.blocks) for (let k = 0; k < b.n; k++) {
        const o = b.irr && b.irr.get(k), x = o ? o.x : b.x[k], y = o ? o.y : b.y[k];
        if (x < vb.minX || x > vb.maxX || y < vb.minY || y > vb.maxY || !ST.picked.has(o ? o.n : T.rowName(b, k))) continue;
        const q = S({ x, y }); ctx.moveTo(q.x + 5, q.y); ctx.arc(q.x, q.y, 5, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
    if (ST.drag?.kind === 'point' && ST.drag.moved && !ST.drag.cancelled) {
      const a = S(ST.drag.pt), b = S(ST.drag.at);
      ctx.strokeStyle = C.action; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, 5, 0, Math.PI * 2); ctx.moveTo(b.x - 9, b.y); ctx.lineTo(b.x + 9, b.y); ctx.moveTo(b.x, b.y - 9); ctx.lineTo(b.x, b.y + 9); ctx.stroke();
    }
    if (ST.hoverPt) {
      const q = S(ST.hoverPt);
      ctx.strokeStyle = C.action; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2); ctx.stroke();
    }
    if (ST.drag?.kind === 'lasso' && ST.drag.path.length > 1) {   // window = solid, crossing = dashed green, fence = dashed orange path
      const m = ST.drag.mode || 'window', col = m === 'crossing' ? C.green : m === 'fence' ? C.orange : C.action;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(ST.drag.path[0].x, ST.drag.path[0].y); for (const q of ST.drag.path.slice(1)) ctx.lineTo(q.x, q.y);
      if (m !== 'fence') { ctx.closePath(); ctx.fillStyle = col; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = col; ctx.lineWidth = m === 'fence' ? 1.5 : 1; ctx.setLineDash(m === 'window' ? [] : [5, 4]);
      ctx.stroke();
      ctx.restore();
    }
    if (ST.drag?.kind === 'box') {
      const a = ST.drag.s, b = ST.drag.last;
      ctx.strokeStyle = C.action; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.fillStyle = mix(C.action, C.bg, 0.88);
      ctx.globalAlpha = 0.5; ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); ctx.globalAlpha = 1;
      ctx.strokeRect(Math.min(a.x, b.x) + 0.5, Math.min(a.y, b.y) + 0.5, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.setLineDash([]);
    }
    if (ST.tool === 'paste' && ST.pasteJob && ST.cursor) {
      // the carried points, as crosses, with the move from their own place shown by a thin line
      const j = ST.pasteJob, dx = ST.cursor.x - j.anchor.x, dy = ST.cursor.y - j.anchor.y;
      const vb = v.viewBounds(), many = j.pts.length > 20000;
      ctx.strokeStyle = C.action; ctx.lineWidth = 1.5; ctx.beginPath();
      j.pts.forEach((p, i) => {
        if (many && i % Math.ceil(j.pts.length / 20000)) return;
        const x = p.x + dx, y = p.y + dy;
        if (x < vb.minX || x > vb.maxX || y < vb.minY || y > vb.maxY) return;
        const q = S({ x, y }); ctx.moveTo(q.x - 4, q.y); ctx.lineTo(q.x + 4, q.y); ctx.moveTo(q.x, q.y - 4); ctx.lineTo(q.x, q.y + 4);
      });
      ctx.stroke();
      const a = S(j.anchor), b = S(ST.cursor);
      ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (ST.profCursor) {
      const pa = mc.findAl(ST.profCursor.id), al = pa && ST.project.alignment(pa);
      if (al?.ok) { const p = al.pointAt(ST.profCursor.sta), q = S(p); ctx.fillStyle = C.action; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, Math.PI * 2); ctx.fill(); }
    }
    mc.dwUi.preview(ctx, S, C, ST.draft, ST.cursor || null);   // 0.14 FX.958: the shape being drawn, or the shape being carried by Move and Copy
    if (ST.tool !== 'select' && (ST.draft.length || ST.snapPt)) {
      const pts = ST.cursor && ST.tool !== 'breakline' && !(ST.tool === 'measure' && ST.measClosed) ? [...ST.draft, ST.cursor] : ST.snapPt ? [...ST.draft, ST.snapPt] : ST.draft;
      ctx.strokeStyle = ST.tool === 'parcel' || ST.tool === 'mass' ? C.ink2 : ST.tool === 'catchment' ? C.cyan || C.blue : ST.tool === 'pad' || ST.tool === 'pipe' ? C.blue : ST.tool === 'alignment' ? C.red : ST.tool === 'boundary' ? C.ink2 : ST.tool === 'feature' ? C.green || C.orange : ST.tool === 'measure' ? C.action : C.orange;
      ctx.lineWidth = 2; ctx.setLineDash(ST.tool === 'boundary' ? [7, 5] : ST.tool === 'measure' ? [4, 3] : []);
      if (ST.tool === 'feature' && ST.draft.length) {   // 0.6 WL.24: arcs drawn as arcs, the one being drawn through its curve point
        mc.flUi.draftOverlay(ctx, S, C, ST.draft, ST.cursor || null);   // 0.12 SU.2168: the PIs placed so far with their tangent curves as they will be (features-edit-ui.js)
      } else if (pts.length >= 2 && !mc.dwUi.ownsTool(ST.tool)) { path(pts, (ST.tool === 'pad' || ST.tool === 'boundary' || ST.tool === 'catchment' || ST.tool === 'parcel' || ST.tool === 'mass' || (ST.tool === 'measure' && ST.measClosed) || mc.lsUi.closedTool(ST.tool)) && pts.length >= 3); ctx.stroke(); }
      ctx.setLineDash([]);
      ST.draft.forEach((p) => grip(p, true));
      if (ST.snapPt) { const q = S(ST.snapPt); ctx.strokeStyle = C.orange; ctx.lineWidth = 2; ctx.strokeRect(q.x - 6, q.y - 6, 12, 12); }
      if (ST.tool === 'measure' && ST.draft.length && (ST.cursor || ST.measClosed)) {   // 0.7 PL.10: the side being drawn and the running total, by the pointer
        const live = ST.measClosed ? ST.draft : [...ST.draft, ST.cursor], m = measure(live, { closed: ST.measClosed }), at = S(ST.measClosed ? ST.draft[ST.draft.length - 1] : ST.cursor);
        const seg = ST.measClosed ? null : m.segs[m.segs.length - 1];
        ctx.font = '600 12px ' + 'Helvetica, Arial, sans-serif'; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';   // i18n-ignore: a CSS font stack
        ctx.fillText(seg ? t('meas.live', { l: fixed(seg.L, 2), total: fixed(m.total, 2), u: mc.u().short }) : t('meas.live.area', { a: areaText(m.area, units(), 2) }), at.x + 12, at.y - 8);
      }
      if (ST.tool === 'alignment' && ST.cursor && ST.draft.length) {
        const last = ST.draft[ST.draft.length - 1], L = Math.hypot(ST.cursor.x - last.x, ST.cursor.y - last.y), q = S(ST.cursor);
        ctx.font = '600 12px ' + 'Helvetica, Arial, sans-serif'; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';   // i18n-ignore: a CSS font stack
        ctx.fillText(fixed(L, 2) + ' ' + mc.u().short + '  ' + bearing(Math.atan2(ST.cursor.y - last.y, ST.cursor.x - last.x)), q.x + 12, q.y - 8);
      }
    }
    // 0.10.1 #1970: the selected pad's or feature line's corners are numbered as its table numbers them, and the row in use is ringed
    const numbered = mc.selPad()?.pts || (ST.sel?.kind === 'feature' ? mc.flUi.find(ST.sel.id)?.pts : ST.sel?.kind === 'parcel' ? mc.pcUi.find(ST.sel.id)?.pts : null);
    if (numbered && numbered.length <= 400) {
      ctx.font = '600 11px Helvetica, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';   // i18n-ignore: a CSS font stack
      numbered.forEach((p, i) => { const q = S(p), txt = String(i + 1), w2 = ctx.measureText(txt).width / 2 + 3; ctx.fillStyle = C.bg; ctx.globalAlpha = 0.85; ctx.fillRect(q.x - 14 - w2, q.y + 7, w2 * 2, 13); ctx.globalAlpha = 1; ctx.fillStyle = C.action; ctx.fillText(txt, q.x - 14, q.y + 14); });
    }
    const hotP = mc.hotPoint();
    if (hotP) {
      const q = S(hotP);
      ctx.strokeStyle = C.orange; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q.x, q.y, 11, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = C.orange; ctx.fillRect(q.x - 5.5, q.y - 5.5, 11, 11);
    }
    // ТЗ-004.03: virtual H/V/extension lines from the last hovered existing-line points
    if (Array.isArray(ST.revitGuides) && ST.revitGuides.length) {
      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = C.action; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const q of ST.revitGuides) {
        const p = q.from && S(q.from), d = q.dir;
        if (!p || !d) continue;
        const L = Math.hypot(d.x, d.y);
        if (L < 1e-9) continue;
        const ux = d.x / L, uy = d.y / L, k = Math.max(v.w, v.h) * 2;
        ctx.moveTo(p.x - ux * k, p.y - uy * k); ctx.lineTo(p.x + ux * k, p.y + uy * k);
      }
      ctx.stroke(); ctx.restore();
    }
    // ТЗ-007: Revit alignment / ortho guides, pre-highlight and window/crossing box
    if (ST.revitGuide) {
      const g = ST.revitGuide, a = g.from && S(g.from), b = g['to'] && S(g['to']);
      if (a && b) {
        const line = (q) => {
          const p = q.from && S(q.from), r = q['to'] && S(q['to']);
          if (!p || !r) return;
          if (q.axis === 'h' || (Math.abs(r.y - p.y) < 0.01 && Math.abs(r.x - p.x) > 0.01)) { ctx.moveTo(0, p.y); ctx.lineTo(v.w, p.y); }
          else if (q.axis === 'v' || (Math.abs(r.x - p.x) < 0.01 && Math.abs(r.y - p.y) > 0.01)) { ctx.moveTo(p.x, 0); ctx.lineTo(p.x, v.h); }
          else if (q.axis === 'ext') {   // virtual continuation of an existing line, drawn across the view
            const dx = r.x - p.x, dy = r.y - p.y, L = Math.hypot(dx, dy);
            if (L > 0.01) { const k = Math.max(v.w, v.h) * 2 / L; ctx.moveTo(p.x - dx * k, p.y - dy * k); ctx.lineTo(p.x + dx * k, p.y + dy * k); }
          } else { ctx.moveTo(p.x, p.y); ctx.lineTo(r.x, r.y); }
        };
        ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = C.action; ctx.lineWidth = 1.25;
        ctx.beginPath(); line(g); if (g.extra) line(g.extra); ctx.stroke(); ctx.restore();
        if (ST.snapLabel) { ctx.font = '600 11px Helvetica, Arial, sans-serif'; ctx.fillStyle = C.action; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(ST.snapLabel, b.x + 8, b.y - 6); }
      }
    }
    if (ST.revitBox) {
      const rb = ST.revitBox, x = Math.min(rb.s.x, rb.e.x), y = Math.min(rb.s.y, rb.e.y), w = Math.abs(rb.e.x - rb.s.x), h = Math.abs(rb.e.y - rb.s.y);
      ctx.save(); ctx.strokeStyle = rb.mode === 'crossing' ? C.green : C.action; ctx.lineWidth = 1.5;
      if (rb.mode === 'crossing') ctx.setLineDash([5, 4]);
      ctx.fillStyle = rb.mode === 'crossing' ? 'rgba(23,112,58,.08)' : 'rgba(30,72,200,.08)';
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); ctx.restore();
    }
    if (ST.revitHover?.geom?.length > 1) {
      ctx.save(); ctx.strokeStyle = C.action; ctx.lineWidth = 3.5; ctx.setLineDash([]);
      ctx.beginPath(); ST.revitHover.geom.forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      if (ST.revitHover.closed) ctx.closePath();
      ctx.stroke(); ctx.restore();
    }
    const drawKeys = (keys, width, color = C.action) => {
      if (!Array.isArray(keys) || !keys.length) return;
      ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash([]);
      for (const key of keys) {
        const sep = String(key).indexOf(':'), kind = String(key).slice(0, sep), id = String(key).slice(sep + 1);
        let pts = null, closed = false;
        if (kind === 'feature') { const f = ST.project.state.features.find((q) => String(q.id) === id); pts = f && flattenFl(f); }
        else if (kind === 'pad' || kind === 'parcel') { const o = (ST.project.state[kind + 's'] || []).find((q) => String(q.id) === id); pts = o?.pts; closed = true; }
        else if (kind === 'alignment') { const a = ST.project.state.alignments.find((q) => String(q.id) === id), al = a && ST.project.alignment(a); pts = al?.ok ? al.polyline(Infinity, Math.PI / 90) : a?.pis; }
        if (pts?.length > 1) {
          ctx.beginPath(); pts.forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
          if (closed) ctx.closePath(); ctx.stroke();
        }
      }
      ctx.restore();
    };
    if (Array.isArray(ST.revitSelected) && ST.revitSelected.length) drawKeys(ST.revitSelected, 3, C.green);   // selection = green
    if (ST.revitHover?.kind === 'chain') drawKeys(ST.revitHover.keys, 4, C.action);   // pre-highlight = blue
    if (ST.snapHit) {   // 0.9 WB.10: where the pointer will land
      const q = S(ST.snapHit);
      ctx.strokeStyle = C.orange; ctx.lineWidth = 2;
      snapMarker(ctx, q, ST.snapHit.kind);   // 0.13 FX.846: the marker's shape says what it will land on
      ctx.font = '600 12px Helvetica, Arial, sans-serif'; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';   // i18n-ignore: a CSS font stack
      ctx.fillText(t('cv.snap.' + ST.snapHit.kind, { n: ST.snapHit.label || '' }) + '  ' + fixed(ST.snapHit.x, 2) + ', ' + fixed(ST.snapHit.y, 2), q.x + 10, q.y + 8);
    }
  }

  return { drawOverlay };
}

/** 0.13 FX.846 (s-2488): the snap marker by kind. Square = an end point or vertex, X in a square = where two lines cross, triangle = a middle,
 *  right angle = square to a line (perpendicular), hourglass = the closest place on a line (nearest). */
export function snapMarker(ctx, q, kind) {
  const r = 6;
  ctx.beginPath();
  if (kind === 'mid') { ctx.moveTo(q.x, q.y - r); ctx.lineTo(q.x + r, q.y + r * 0.8); ctx.lineTo(q.x - r, q.y + r * 0.8); ctx.closePath(); }
  else if (kind === 'cross') { ctx.rect(q.x - r, q.y - r, 2 * r, 2 * r); ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y + r); ctx.moveTo(q.x + r, q.y - r); ctx.lineTo(q.x - r, q.y + r); }
  else if (kind === 'perp') { ctx.moveTo(q.x - r, q.y + r); ctx.lineTo(q.x + r, q.y + r); ctx.moveTo(q.x - r, q.y + r); ctx.lineTo(q.x - r, q.y - r); ctx.moveTo(q.x - r, q.y); ctx.lineTo(q.x, q.y); ctx.lineTo(q.x, q.y + r); }
  else if (kind === 'near') { ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y - r); ctx.lineTo(q.x - r, q.y + r); ctx.lineTo(q.x + r, q.y + r); ctx.closePath(); }
  else ctx.rect(q.x - r, q.y - r, 2 * r, 2 * r);
  ctx.stroke();
}
