/* SPDX-License-Identifier: Apache-2.0 */
/**
 * revit-ui.js — ТЗ-007 controller shared by the plan, the 3D view, pointer-ui.js and keys-ui.js.
 * Owns the view (pan/zoom) history, the Revit typed-command actions, snap override / alignment
 * state and the Navigation Bar + SteeringWheels widgets. Never writes to project.state.
 */
import { RevitNavHistory, wheelZoomFactor, REVIT_NAV_COMMANDS, REVIT_TYPED_COMMANDS, REVIT_WHEEL_SECTORS } from './revit-core.js';
import { revitSnap, anchorVirtualLines, projectVirtual, virtualCrossings, cycleSnapCandidates } from './revit-draw.js';
import { snapTargets, snapSegments, alignmentSnaps } from './snap.js';
import { revitNav } from './input-mouse.js';

export function mountRevit(ctx) {
  const { ST, view, say, fitAll, is3D, getView3D } = ctx;
  const hist = new RevitNavHistory(50);
  const state = { snapOverride: null, snapIndex: -1, snapCandidates: [], region: null, wheelOpen: false, pivot: null,
    hoverSets: [], lastFrom: null };
  const active = () => revitNav();
  const cam = () => getView3D?.()?.cam || null;

  function viewState() {
    const c = is3D?.() ? cam() : null;
    if (c) return { kind: '3d', cam: c.toJSON() };
    return { kind: '2d', view: view.state() };
  }
  function setViewState(s) {
    if (!s) return;
    if (s.kind === '3d' && cam()) {
      const c = cam(); c.set(s.cam); getView3D().view.invalidate();
    } else {
      view.set(s.view);
    }
  }
  /** Call once after a completed camera user gesture or command (never on each pointermove). */
  function record() { if (active()) hist.push(viewState()); }
  let recTimer = 0;
  function recordDebounced(ms = 300) {
    if (!active()) return;
    if (!recTimer) record();
    clearTimeout(recTimer);
    recTimer = setTimeout(() => { recTimer = 0; }, ms);
  }
  function prev() { if (!active()) return false; const s = hist.prev(); if (s) { setViewState(s); return true; } return false; }
  function next() { if (!active()) return false; const s = hist.next(); if (s) { setViewState(s); return true; } return false; }

  function run(command, opts = {}) {
    if (!active()) return false;
    switch (command) {
      case 'zoomRegion': state.region = { armed: true, start: null }; say('Zoom In Region: click or drag the first corner'); view.invalidate(); return true;
      case 'zoomFit': case 'zoomAllFit': case 'zoomSheet':
        record();
        if (is3D?.()) { const v = getView3D(); v?.fit?.(); } else fitAll();
        return true;
      case 'zoomOut2x':
        record();
        if (is3D?.() && cam()) cam().zoomAt(2);
        else view.zoomAt(view.w / 2, view.h / 2, 0.5);
        return true;
      case 'zoomPrev': return prev();
      case 'zoomNext': return next();
      case 'toggleWheel': toggleWheel(); return true;
      case 'home':
        record();
        if (is3D?.() && cam()) { cam().standard('iso', opts.bounds); getView3D().view.invalidate(); }
        else fitAll();
        return true;
      case 'snapOverride':
        state.snapOverride = opts.code === 'SS' || opts.code === 'SO' ? 'off' : (opts.command || null);
        state.snapIndex = -1; state.snapCandidates = [];
        say(state.snapOverride === 'off' ? 'Snaps off' : 'Snap: ' + state.snapOverride);
        return true;
      default: return false;
    }
  }

  /** Anchors and segments for Revit-style virtual guidelines: vertices, edge midpoints and lines in/near the view. */
  function drawContext() {
    const bb = view.viewBounds(), pad = 30 / Math.max(view.zoom, 1e-6);
    const inside = (p) => p && finite(p.x) && finite(p.y) && p.x >= bb.minX - pad && p.x <= bb.maxX + pad && p.y >= bb.minY - pad && p.y <= bb.maxY + pad;
    const als = alignmentSnaps((ST.project.state.alignments || []).map((a) => ({ id: a.id, pis: a.pis, al: ST.project.alignment(a) })));
    const segs = snapSegments(ST.project.state, { alignments: als }).filter((s) => inside(s.a) || inside(s.b));
    const out = [];
    for (const t of snapTargets(ST.project.state, { alignments: als })) if (inside(t)) out.push({ ...t, label: t.kind || 'Vertex' });
    for (const s of segs) {
      const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
      if (inside(m)) out.push({ ...m, kind: 'mid', label: 'Midpoint' });
    }
    return { anchors: out, segs };
  }
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  function drawingOptions(s, from, raw, shift) {
    const w = view.toWorld(s.x, s.y), tol = 10 / Math.max(view.zoom, 1e-6);
    const { anchors, segs } = drawContext();
    return { w, from, raw, anchors, segs, shift: !!shift, auto: state.snapOverride !== 'off',
      tol, snapOff: state.snapOverride === 'off', override: state.snapOverride };
  }

  const keyOf = (p) => `${p.x.toFixed(5)}:${p.y.toFixed(5)}`;
  const HOVER_KINDS = new Set(['vertex', 'end', 'corner', 'pi', 'curveend', 'mid', 'near', 'perp', 'cross']);
  /** Track the last 2 distinct hovered points of existing lines (ТЗ-004.03 §5.6 п. 8). */
  function trackHover(raw, from, segs) {
    const fromKey = from ? keyOf(from) : '';
    if (fromKey !== state.lastFrom) {
      state.hoverSets = []; state.lastFrom = fromKey; state.snapIndex = -1; state.snapCandidates = [];
    }
    if (raw && HOVER_KINDS.has(raw.kind) && state.snapOverride !== 'off' && finite(raw.x) && finite(raw.y)) {
      const key = keyOf(raw), last = state.hoverSets[state.hoverSets.length - 1];
      if (!last || last.key !== key) {
        const lines = anchorVirtualLines(raw, segs);
        if (lines.length > 2) {   // the point belongs to a real line: H, V and its extension
          state.hoverSets = (last ? [last] : []).concat([{ key, point: { x: raw.x, y: raw.y }, lines }]).slice(-2);
        }
      }
    }
    const sets = state.hoverSets.map((h) => h.lines);
    ST.revitGuides = sets.flat().map((l) => ({ from: l.from, dir: l.dir, axis: 'ext' }));
    return sets;
  }

  /** Resolve the cursor for a drawing tool, applying Shift-ortho, auto-ortho and virtual guides. */
  function drawingCursor(s, from, raw, shift) {
    if (!active()) return null;
    const opt = drawingOptions(s, from, raw, shift);
    const virtualSets = trackHover(raw, from, opt.segs);
    // ТЗ-004.03: without Shift, an existing line's endpoint/vertex wins so a new line starts there.
    const END_KINDS = new Set(['vertex', 'end', 'corner', 'pi', 'curveend', 'point']);
    if (!shift && raw && END_KINDS.has(raw.kind) && state.snapOverride !== 'off') {
      ST.revitGuide = null; ST.snapLabel = raw.label || raw.kind;
      return raw;
    }
    let snap = revitSnap(opt.w, { ...opt, virtualSets });
    // Tab cycles through the competing snap / alignment candidates at this pointer position.
    if (state.snapIndex >= 0 && state.snapCandidates.length) {
      const pick = state.snapCandidates[state.snapIndex % state.snapCandidates.length];
      if (pick) snap = { ...snap, ...pick, guide: pick.guide || snap.guide };
    }
    ST.revitGuide = snap.guide || null;
    ST.snapLabel = snap.label || null;
    return snap;
  }

  function cycleDrawingSnap(dir = 1, s, from, raw, shift) {
    if (!active()) return false;
    const { w, tol, segs } = drawingOptions(s, from, raw, shift);
    const virtualSets = trackHover(raw, from, segs);
    const list = [];
    if (raw) list.push({ x: raw.x, y: raw.y, kind: raw.kind, label: raw.label || raw.kind, guide: null });
    for (const p of virtualCrossings(virtualSets, w, tol)) list.push({ x: p.x, y: p.y, kind: p.kind, label: p.label, guide: p.guide });
    for (const p of projectVirtual(w, virtualSets.flat(), tol)) list.push({ x: p.x, y: p.y, kind: p.kind, label: p.label, guide: p.guide });
    const step = cycleSnapCandidates(list, dir, state.snapIndex);
    state.snapCandidates = list; state.snapIndex = step.index;
    say(step.candidate ? `Snap: ${step.candidate.label}` : 'No snap');
    view.invalidate();
    return true;
  }

  function cancel() {
    state.region = null; state.snapIndex = -1; state.snapCandidates = []; state.snapOverride = null;
    state.hoverSets = []; state.lastFrom = null;
    ST.revitGuide = null; ST.revitGuides = null; ST.snapLabel = null;
  }

  // ---- Navigation Bar + SteeringWheels (ТЗ-007 §3.4 / §3.5) ----
  let navBar = null, wheelEl = null;
  const WEDGES = REVIT_WHEEL_SECTORS;
  function toggleWheel(force) {
    state.wheelOpen = force === undefined ? !state.wheelOpen : !!force;
    if (wheelEl) wheelEl.hidden = !state.wheelOpen;
    view.invalidate?.();
  }
  function mount(root) {
    if (!root || navBar) return;
    navBar = document.createElement('div');
    navBar.className = 'cc-revit-navbar';
    const buttons = [
      ['Zoom In Region (ZR)', 'ZR', () => run('zoomRegion')],
      ['Zoom Out 2x (ZO)', 'ZO', () => run('zoomOut2x')],
      ['Zoom to Fit (ZE)', 'ZE', () => run('zoomFit')],
      ['Previous Pan/Zoom (ZP)', 'ZP', () => run('zoomPrev')],
      ['Next Pan/Zoom', '→', () => run('zoomNext')],
      ['SteeringWheels (F8)', 'F8', () => toggleWheel()],
    ];
    for (const [title, text, fn] of buttons) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.title = title; b.setAttribute('aria-label', title);
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      navBar.appendChild(b);
    }
    root.appendChild(navBar);

    wheelEl = document.createElement('div');
    wheelEl.className = 'cc-revit-wheel';
    wheelEl.hidden = true;
    for (const [key, label] of WEDGES) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.dataset.wedge = key; b.title = label + ' (SteeringWheels)';
      b.addEventListener('pointerdown', (e) => startWedge(e, key));
      wheelEl.appendChild(b);
    }
    root.appendChild(wheelEl);
  }

  function startWedge(e, wedge) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY }, c = cam();
    record();
    if (wedge === 'center') {
      const w = view.toWorld(start.x, start.y);
      state.pivot = w; say('Orbit centre set');
      return;
    }
    const move = (ev) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      start.x = ev.clientX; start.y = ev.clientY;
      if (wedge === 'zoom') { if (c) c.zoomAt(Math.exp(dy * 0.01)); else view.zoomAt(view.w / 2, view.h / 2, Math.exp(-dy * 0.01)); }
      else if (wedge === 'rewind') { if (dy > 0) prev(); else if (dy < 0) next(); return; }
      else if (wedge === 'pan') { if (c) c.pan(dx, dy); else view.panBy(dx, dy); }
      else if (wedge === 'orbit') { if (c) c.orbit(dx, dy, state.pivot); else view.panBy(dx, dy); }
      else if (wedge === 'upDown') { if (c) c.upDown(-dy * 0.05); else view.panBy(0, dy); }
      else if (wedge === 'look') { if (c) c.look(dx, dy); else view.panBy(dx, dy); }
      (is3D?.() ? getView3D()?.view : view)?.invalidate?.();
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); record(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  const anchors = () => drawContext().anchors;
  return { state, hist, active, record, recordDebounced, prev, next, run, mount, toggleWheel, viewState, setViewState,
    drawingCursor, cycleDrawingSnap, anchors, cancel, wheelZoomFactor, REVIT_NAV_COMMANDS, REVIT_TYPED_COMMANDS };
}
