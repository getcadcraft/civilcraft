/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pointer-ui.js: civilcraft.js's 2 bindings for this topic, moved out of init() unchanged (0.11 PERF.71 round two, perf-finish-11 r2 civil-detail; no behaviour change).
 * mountPointer(ctx) is called once by init(); ctx carries what the closure shared with this code: values by name, and
 * accessors for the variables init() assigns (read and written as ctx.<name>, exactly as the closure's own variable was).
 */
import { t } from './i18n.js';
import { num } from './ui-util.js';
import { panButton, wheelFactor, wheelAlwaysZoom, revitAction } from './input-mouse.js';
import { boxMode, selectionObjects, translateSelection } from './revit-select.js';
import { wheelZoomFactor } from './revit-core.js';
import { fixed } from './units.js';
import { movePoint } from './point-edit.js';
import { PadDetector } from './wheel-pad.js';
import { roadHover } from './gis-road-hover.js';   // 0.14 MW.585: a street's name under the pointer

export function mountPointer(ctx) {
  const { ST, ui, SNAP_TOOLS, snapsTool, view, nearestPoint, gripAt, snapHere, lassoTrack, boxSelect, lassoPick, click, refresh, finishDraft, pointers, LONG_MS, slack, gripR, local, syncDraftBar, updateStatus, say, revit, pickCandidates, elementBoxPick, selectRevit } = ctx;
  const hover = roadHover({ host: ui.over, project: () => ST.project, view });
  /** Revit: dragging any element of the selection starts a whole-selection move. */
  const moveKeysAt = (s) => {
    if (!Array.isArray(ST.revitSelected) || !ST.revitSelected.length) return null;
    const hit = pickCandidates(s).find((c) => c && c.kind !== 'chain' && c.kind !== 'point' && ST.revitSelected.includes(`${c.kind}:${c.id ?? c.n}`));
    return hit ? ST.revitSelected.slice() : null;
  };
  const setPreviewMove = (d) => {
    for (let i = 0; i < d.items.length; i++) {
      const { kind, obj } = d.items[i], list = kind === 'alignment' ? obj.pis : kind === 'structure' ? [obj] : obj.pts, o = d.orig[i];
      if (!Array.isArray(list)) continue;
      for (let j = 0; j < list.length && j < o.length; j++) { list[j].x = o[j].x + d.dx; list[j].y = o[j].y + d.dy; }
    }
  };

  ui.over.addEventListener('pointerdown', (e) => {
    ui.over.focus({ preventScroll: true });
    const s = local(e);
    pointers.set(e.pointerId, s);
    ui.over.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [p, q] = [...pointers.values()];
      ST.pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), m: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
      ST.drag = null; clearTimeout(ST.longTimer); return;
    }
    const w = view.toWorld(s.x, s.y);
    clearTimeout(ST.longTimer);
    if (e.pointerType === 'touch') {
      ST.longTimer = setTimeout(() => {
        if (!ST.drag || ST.drag.moved || ST.pinch || (ST.drag.kind !== 'maybe' && ST.drag.kind !== 'maybe-box')) return;
        const at = ST.drag.s;
        ST.drag = null;   // the lift that follows is not a tap
        navigator.vibrate?.(15);
        if (ST.draft.length) { finishDraft(); syncDraftBar(); view.invalidate(); return; }   // = Enter
        if (ST.tool === 'select') {   // = Shift+click
          const pt = nearestPoint(at, 14, false);
          if (pt) { if (ST.picked.has(pt.n)) ST.picked.delete(pt.n); else ST.picked.add(pt.n); ST.sel = null; ST.selPvi = -1; refresh(); say(t('cv.pts.selected', { n: ST.picked.size, count: num(ST.picked.size) })); }
        }
      }, LONG_MS);
    }
    // ТЗ-007: Revit mouse bindings — middle pans, Ctrl+middle zooms, double middle fits;
    // left starts a window/crossing element box in Select or a Zoom In Region drag.
    if (revit?.active() && e.pointerType !== 'touch') {
      const act = revitAction('2d', e);
      if (act === 'pan') { e.preventDefault(); ST.drag = { kind: 'pan', s, last: s, moved: true, revit: true }; ui.over.classList.add('is-panning'); return; }
      if (act === 'zoom') { e.preventDefault(); ST.drag = { kind: 'revitZoom', s, last: s, moved: true }; return; }
      if (e.button === 1) { if (e.detail >= 2) revit.run('zoomFit'); return; }
      if (e.button === 2) {
        if (ST.tool === 'select' && pickCandidates(s)[0]) selectRevit(s, w, { ctrl: e.ctrlKey, shift: e.shiftKey });   // right-click on a highlighted element selects it
        return;
      }
      if (e.button === 0) {
        if (revit.state.region?.armed) { ST.drag = { kind: 'region', s, last: s, moved: false }; return; }
        if (ST.tool === 'select' && !ST.pickJob && !ST.mounts.job) {
          if (ST.sel?.kind === 'ptable' && !e.shiftKey && ctx.ptUi.hit(w)?.id === ST.sel.id) { ST.drag = { kind: 'ptable', id: ST.sel.id, s, last: s, moved: false }; ctx.ptUi.drag.start(ST.sel.id, w); return; }
          const mk = !e.ctrlKey && !e.shiftKey ? moveKeysAt(s) : null;
          const g = mk && mk.length > 1 ? null : gripAt(s);
          if (g) { ST.drag = { kind: 'grip', g, s, last: s, moved: false, orig: JSON.stringify(g.list[g.i]) }; return; }
          if (mk?.length) { ST.drag = { kind: 'revitMove', s, last: s, moved: false, keys: mk, dx: 0, dy: 0 }; return; }
          ST.drag = { kind: 'revitBox', s, last: s, moved: false, ctrl: e.ctrlKey, shift: e.shiftKey }; return;
        }
        // ТЗ-004.03: keep 'maybe' so pointerup still dispatches the drawing click;
        // the maybe -> pan conversion is blocked for Revit mode in pointermove.
        ST.drag = { kind: 'maybe', s, last: s, moved: false, w, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, path: [s], revit: true }; return;
      }
    }
    if (e.button === 2 && ctx.settings.rightEnter && !ST.spaceDown) { ST.drag = { kind: 'pan', s, last: s, moved: false, rightEnter: true }; return; }   // 0.15 FX.1298: Settings › CivilCraft › Mouse: a right click is Enter; a right drag still pans (it starts panning once it moves)
    if ((e.button !== 0 && panButton(e.button)) || ST.spaceDown) { ST.drag = { kind: 'pan', s, last: s, moved: true }; ui.over.classList.add('is-panning'); return; }   // IP.3: the style's pan buttons (middle and right unless changed)
    if (e.button !== 0) return;   // a middle or right button the style took off panning does nothing
    if (ST.tool === 'select' && !ST.pickJob && !ST.mounts.job) {   // 0.9 WB.15 (0.12 SW.4: nor a job that drives the plan): a waiting Pick button takes the click, even on a grip
      // 0.15 MW.835: the selected table drags from anywhere inside it
      if (ST.sel?.kind === 'ptable' && !e.shiftKey && e.button === 0 && ctx.ptUi.hit(w)?.id === ST.sel.id) { ST.drag = { kind: 'ptable', id: ST.sel.id, s, last: s, moved: false }; ctx.ptUi.drag.start(ST.sel.id, w); return; }
      const g = e.altKey ? null : gripAt(s);   // s-3311: Alt+click takes the object under the selected one, not its grip
      if (g) { ST.drag = { kind: 'grip', g, s, last: s, moved: false, orig: JSON.stringify(g.list[g.i]) }; return; }
      // 0.4 V2: the one selected survey point is a grip too — drag it to move it (one undo step on release)
      if (ST.picked.size === 1 && !e.shiftKey && !ST.ptMode && e.button === 0) {
        const pt = ST.project.points.find((q) => ST.picked.has(q.n));
        const q = pt && view.toScreen(pt.x, pt.y);
        if (q && Math.abs(q.x - s.x) <= gripR() && Math.abs(q.y - s.y) <= gripR()) { ST.drag = { kind: 'point', pt, s, last: s, moved: false, at: { x: pt.x, y: pt.y } }; return; }
      }
    }
    // Shift+drag in Select draws a box that adds the survey points inside it (a Shift+click still clicks); 0.4 W2.7: a drag
    // that bends away from a straight line becomes a lasso (lasso-core.js), Space while dragging: window → crossing → fence
    ST.drag = { kind: ST.tool === 'select' && (e.shiftKey || ST.ptMode === 'box') && e.button === 0 ? 'maybe-box' : 'maybe', s, last: s, moved: false, w, shift: e.shiftKey, alt: e.altKey, path: [s] };
  });
  ui.over.addEventListener('pointermove', (e) => {
    const s = local(e);
    ST.cursorScreen = s;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, s);
    if (ST.pinch && pointers.size === 2) {
      const [p, q] = [...pointers.values()];
      const d = Math.hypot(p.x - q.x, p.y - q.y), m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      view.panBy(m.x - ST.pinch.m.x, m.y - ST.pinch.m.y);
      if (ST.pinch.d > 0 && d > 0) view.zoomAt(m.x, m.y, d / ST.pinch.d);
      ST.pinch = { d, m }; return;
    }
    ST.cursor = view.toWorld(s.x, s.y);
    // ТЗ-007: Revit-specific drag gestures and Shift-ortho / alignment snapping
    if (revit?.active()) {
      const d = ST.drag;
      if (d?.kind === 'revitZoom') { view.zoomAt(s.x, s.y, Math.exp((d.last.y - s.y) * 0.01)); d.last = s; view.invalidate(); return; }
      if (d?.kind === 'region') { d.last = s; ST.revitBox = { s: d.s, e: s, mode: 'window' }; view.invalidate(); return; }
      if (d?.kind === 'revitBox') {
        if (!d.moved && Math.hypot(s.x - d.s.x, s.y - d.s.y) > slack(e)) d.moved = true;
        if (d.moved) { d.last = s; ST.revitBox = { s: d.s, e: s, mode: boxMode(d.s, s) }; view.invalidate(); return; }
      }
      if (d?.kind === 'revitMove') {
        if (!d.moved && Math.hypot(s.x - d.s.x, s.y - d.s.y) > slack(e)) {
          d.moved = true;
          d.items = selectionObjects(ST.project.state, d.keys);
          d.orig = d.items.map(({ kind, obj }) => {
            const list = kind === 'alignment' ? (obj.pis || []) : kind === 'structure' ? [obj] : (obj.pts || []);
            return list.map((p) => ({ x: p.x, y: p.y }));
          });
        }
        if (d.moved) {
          const a = view.toWorld(d.s.x, d.s.y), b = view.toWorld(s.x, s.y);
          d.dx = b.x - a.x; d.dy = b.y - a.y; d.last = s;
          setPreviewMove(d); view.invalidateScene(); ST.project.cache.clear(); view.invalidate(); return;
        }
      }
      const drawing = ST.tool && ST.tool !== 'select' && (ST.draft?.length || ST.pickJob || ST.mounts?.job);
      if (drawing && !e.altKey && snapsTool(ST.tool)) {
        const from = ST.draft?.length ? ST.draft[ST.draft.length - 1] : null;
        const raw = snapHere(s, null, null, from);
        const hit = revit.drawingCursor(s, from, raw, e.shiftKey);
        ST.cursor = { x: hit.x, y: hit.y };
        ST.snapHit = hit.kind === 'align' || hit.kind === 'ortho' ? { ...hit, label: hit.label } : raw;
      } else {
        ST.revitGuide = null; ST.snapLabel = null;
        if (ST.tool === 'select' && !d && e.pointerType !== 'touch') {
          const cands = pickCandidates(s);
          if (ST.tabPick && Math.hypot(s.x - ST.tabPick.s.x, s.y - ST.tabPick.s.y) > 8) ST.tabPick = null;
          ST.revitHover = ST.tabPick?.candidate || cands[0] || null;
        } else { ST.revitHover = null; ST.revitGuides = null; }
        ST.snapHit = !e.altKey && (ST.pickJob || (d?.kind === 'grip' && d.moved) || (d?.kind === 'point' && d.moved) || ST.mounts.job || snapsTool(ST.tool))
          ? snapHere(s, d?.kind === 'grip' ? d.g.list[d.g.i] : null, d?.kind === 'point' ? d.pt.n : null, d?.kind === 'grip' ? (d.g.list[d.g.i - 1] || d.g.list[d.g.i + 1] || null) : null) : null;
        if (ST.snapHit) ST.cursor = { x: ST.snapHit.x, y: ST.snapHit.y };
      }
      if (ST.mounts.job?.move) { try { ST.mounts.job.move({ x: ST.cursor.x, y: ST.cursor.y }, e); } catch { /* its own */ } }
      ST.snapPt = ST.tool === 'breakline' ? nearestPoint(s, 14, true) : null;
      ST.hoverPt = ST.tool === 'select' && !d ? nearestPoint(s, 6, false) : null;
      if (ST.tool === 'select' && !d && e.pointerType !== 'touch') hover.move(e, s); else hover.hide();
      updateStatus(); view.invalidate(); return;
    }
    // 0.9 WB.10: drawing tools, a grip being dragged and a waiting Pick button snap to survey points and to the vertices of what is drawn (Alt = free)
    // FX.801 (s-2347): a survey point being dragged snaps too (not to itself), and so does every tool that places or moves something: snapsTool() in civilcraft.js
    const dragPt = ST.drag?.kind === 'point' && ST.drag.moved;
    ST.snapHit = !e.altKey && (ST.pickJob || (ST.drag?.kind === 'grip' && ST.drag.moved) || dragPt || ST.mounts.job || snapsTool(ST.tool)) ? snapHere(s, ST.drag?.kind === 'grip' ? ST.drag.g.list[ST.drag.g.i] : null, dragPt ? ST.drag.pt.n : null, ST.drag?.kind === 'grip' ? (ST.drag.g.list[ST.drag.g.i - 1] || ST.drag.g.list[ST.drag.g.i + 1] || null) : null) : null;   // FX.846: perpendicular to the neighbouring vertex
    if (ST.snapHit) ST.cursor = { x: ST.snapHit.x, y: ST.snapHit.y };
    if (ST.drag) {
      if (!ST.drag.moved && Math.hypot(s.x - ST.drag.s.x, s.y - ST.drag.s.y) > slack(e)) { clearTimeout(ST.longTimer); ST.drag.moved = true; if (ST.drag.kind === 'maybe' && !revit?.active()) { ST.drag.kind = 'pan'; ui.over.classList.add('is-panning'); } else if (ST.drag.kind === 'maybe-box') ST.drag.kind = 'box'; else if (ST.drag.rightEnter) ui.over.classList.add('is-panning'); }
      if (ST.drag.kind === 'pan' && ST.drag.moved && !ST.drag.revit) { view.panBy(s.x - ST.drag.last.x, s.y - ST.drag.last.y); ST.drag.last = s; }
      else if (ST.drag.kind === 'box' || ST.drag.kind === 'lasso') { ST.drag.last = s; ST.drag.path.push(s); lassoTrack(ST.drag); }
      else if (ST.drag.kind === 'grip' && ST.drag.moved) { const g = ST.drag.g; g.list[g.i].x = ST.cursor.x; g.list[g.i].y = ST.cursor.y; view.invalidateScene(); ST.project.cache.clear(); }
      else if (ST.drag.kind === 'ptable' && ST.drag.moved) ctx.ptUi.drag.move(view.toWorld(s.x, s.y));
      else if (ST.drag.kind === 'point' && ST.drag.moved) { ST.drag.at = { x: ST.cursor.x, y: ST.cursor.y }; say(t('pt.drag', { n: ST.drag.pt.n, e: fixed(ST.cursor.x, 3), nn: fixed(ST.cursor.y, 3) })); }
    }
    if (ST.mounts.job?.move) { try { ST.mounts.job.move({ x: ST.cursor.x, y: ST.cursor.y }, e); } catch { /* the add-on's job is its own */ } }   // 0.12 SW.4: a job that drives the plan follows the pointer
    ST.snapPt = ST.tool === 'breakline' ? nearestPoint(s, 14, true) : null;
    ST.hoverPt = ST.tool === 'select' && !ST.drag ? nearestPoint(s, 6, false) : null;
    if (ST.tool === 'select' && !ST.drag && e.pointerType !== 'touch') hover.move(e, s); else hover.hide();
    updateStatus();
    view.invalidate();
  });
  const endPointer = (e) => {
    clearTimeout(ST.longTimer);
    pointers.delete(e.pointerId);
    if (ST.pinch) { if (pointers.size < 2) ST.pinch = null; ST.drag = null; return; }
    const d = ST.drag; ST.drag = null;
    ui.over.classList.remove('is-panning');
    // ТЗ-007: complete Revit gestures, record the resulting view in the navigation history
    if (revit?.active() && d) {
      if (d.kind === 'region') {
        ST.revitBox = null;
        if (d.moved) { revit.record(); view.zoomRegion(d.s, d.last); revit.state.region = null; }
        else { revit.state.region = { armed: true, start: d.s }; say('Zoom In Region: click the opposite corner'); }
        view.invalidate(); return;
      }
      if (d.kind === 'revitBox') {
        ST.revitBox = null;
        if (d.moved) elementBoxPick(d.s, local(e), undefined, { ctrl: d.ctrl, shift: d.shift });
        else selectRevit(local(e), view.toWorld(local(e).x, local(e).y), { ctrl: d.ctrl, shift: d.shift });
        view.invalidate(); return;
      }
      if (d.kind === 'revitMove') {
        const end = local(e), cancelled = e.type === 'pointercancel';
        if (!d.moved) {
          if (!cancelled) selectRevit(end, view.toWorld(end.x, end.y), {});
          view.invalidate(); return;
        }
        const dx = d.dx, dy = d.dy;
        if (d.items) {
          for (let i = 0; i < d.items.length; i++) {   // restore the base geometry, then one undo step applies the shift
            const { kind, obj } = d.items[i], list = kind === 'alignment' ? obj.pis : kind === 'structure' ? [obj] : obj.pts, o = d.orig[i];
            if (!Array.isArray(list)) continue;
            for (let j = 0; j < list.length && j < o.length; j++) { list[j].x = o[j].x; list[j].y = o[j].y; }
          }
          view.invalidateScene();
        }
        if (!cancelled && (dx || dy)) {
          const first = selectionObjects(ST.project.state, d.keys)[0]?.obj;
          const nm = d.keys.length === 1 && first?.name ? first.name : String(d.keys.length);
          ST.project.change(t('cv.undo.tx.move', { name: nm }), (st) => { translateSelection(st, d.keys, dx, dy); });
          refresh();
        }
        view.invalidate(); return;
      }
      if (d.kind === 'revitZoom' || (d.kind === 'pan' && d.revit)) { if (d.moved) revit.record(); return; }
    }
    if (!d || e.type === 'pointercancel') { ctx.ptUi.drag.cancel(); return; }
    if (d?.rightEnter) { if (!d.moved && e.type === 'pointerup') ui.over.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return; }   // 0.15 FX.1298: the same Enter the keyboard sends (finish the line, end a pick, place a paste)
    if (d?.kind === 'ptable') { if (d.moved) ctx.ptUi.drag.end(); else ctx.ptUi.drag.cancel(); view.invalidate(); return; }
    if (d.kind === 'grip') {
      if (d.moved) {
        const g = d.g, now = { ...g.list[g.i] };
        Object.assign(g.list[g.i], JSON.parse(d.orig));   // put back, then make the move one undo step
        if (g.apply) { g.apply(g.i, now.x, now.y); view.invalidateScene(); view.invalidate(); }   // 0.12 SU.2168: the grip is a PI: its object works the move out (the curve follows, tangent)
        else ST.project.change(g.label, () => { const l = g.get(); if (l && l[g.i]) Object.assign(l[g.i], { x: now.x, y: now.y }); }, { keys: g.keys });   // 0.11 PERF.21: the grip names its object (none: the full look)
      }
      return;
    }
    if (d.kind === 'point') {
      if (d.moved && !d.cancelled) { const r = movePoint(ST.project, d.pt.n, d.at.x, d.at.y); if (r.message) say(r.message); }
      return;
    }
    if (d.kind === 'box') { boxSelect(d.s, d.last); return; }
    if (d.kind === 'lasso') { lassoPick(d.path, d.mode || 'window'); return; }
    if ((d.kind !== 'maybe' && d.kind !== 'maybe-box') || d.moved) return;
    click(d.w, d.s, d);
    syncDraftBar();
  };
  ui.over.addEventListener('pointerup', endPointer);
  ui.over.addEventListener('pointercancel', endPointer);
  ui.over.addEventListener('pointerleave', () => { ST.cursor = null; ST.revitHover = null; updateStatus(); view.invalidate(); });
  ui.over.addEventListener('dblclick', (e) => {
    if (revit?.active() && e.button === 1) { e.preventDefault(); revit.run('zoomFit'); return; }
    if (ST.tool !== 'select' && ST.draft.length) { e.preventDefault(); ST.draft.pop(); finishDraft(); }
  });
  // WebKitGTK/GTK's middle-button autoscroll retargets pointermove to window with button=-1,
  // bypassing ui.over. Drive the middle-button pan from window-level events using our own drag state.
  window.addEventListener('pointermove', (e) => {
    const d = ST.drag;
    if (!revit?.active() || !d || d.kind !== 'pan' || !d.revit) return;
    const s = local(e);
    view.panBy(s.x - d.last.x, s.y - d.last.y);
    d.last = s;
    view.invalidate();
  }, true);
  const endMiddlePan = (e) => {
    if (e.button !== 1) return;
    const d = ST.drag;
    if (d && d.kind === 'pan' && d.revit) { ST.drag = null; ui.over.classList.remove('is-panning'); revit?.record(); }
  };
  window.addEventListener('pointerup', endMiddlePan, true);
  window.addEventListener('pointercancel', endMiddlePan, true);
  window.addEventListener('mousedown', (e) => { if (e.button === 1 && revit?.active()) e.preventDefault(); }, true);
  window.addEventListener('auxclick', (e) => { if (e.button === 1 && revit?.active()) e.preventDefault(); }, true);

  const padDetector = new PadDetector();
  ui.over.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (revit?.active()) {   // ТЗ-007: the wheel always zooms at the pointer, like Revit
      const s = local(e);
      revit.recordDebounced();
      view.zoomAt(s.x, s.y, wheelZoomFactor(e, wheelFactor()));
      return;
    }
    if (!wheelAlwaysZoom() && padDetector.isSwipe(e)) { view.panBy(-e.deltaX, -e.deltaY); return; }   // D7.56: two fingers pan (the plan follows them); a pinch and a mouse wheel zoom
    const s = local(e);
    view.zoomAt(s.x, s.y, Math.pow(1.0015, -e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 1 : wheelFactor())));   // IP.3: the style's wheel (a pinch stays as it is)
  }, { passive: false });
}
