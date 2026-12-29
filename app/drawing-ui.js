/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drawing-ui.js — the Drawing tab in the app (0.14 FX.958, suggestion #2578): the five drawing tools, move / copy / rotate / offset for what is
 * drawn there, and trace as feature line / pad / parcel. The geometry is drawing.js (bin/test-civilcraft-drawing.mjs); a drawn shape is a
 * construction feature line (see drawing.js), so selecting, grips, Properties, Delete, undo, snaps and export are the feature line's own.
 *
 *   createDrawing(ctx) → { command(c) → handled, ownsTool(tool), click(tool, w, s, snapZ), finish(tool, pts, closed) → bool, preview(c2d, S, C, draft, cursor),
 *                          hints, updateTools(), COMMANDS }
 *   ctx = { root, el, project, units, say, setTool, tool, draft: () => ST.draft, setDraft(a), toScreen(x, y), selection, select, armPick, endPick, pickLine(w),
 *           ground(x, y) → z | null, addParcel(name, pts), redraw, planEl, relayout, refocus }
 *
 * Tools (ST.tool): dw-line, dw-polyline, dw-arc, dw-circle, dw-rect (a tool stays on after a shape so the next one can be drawn; Esc or Select ends it).
 * Commands run then pick (as the Feature lines commands): dw-move, dw-copy (base point, then each place to copy to; Enter ends), dw-rotate and dw-offset
 * (pick the shape, then a small panel), dw-tofeature, dw-topad, dw-toparcel. A drawn shape that is selected is used without a second pick.
 */
import { t } from './i18n.js';
import { fixed, readLength } from './units.js';
import { flatten, FEATURE_DEFAULTS, nearestOnFeature } from './featureline.js';
import { endsOf, nearestEnd, tangentArcTo, tangentArcBy, circleFromRadius, applyFillet, arcFromStartEndRadius, arcFromCenterStartEnd, circleFromThreePoints, circleFromTwoPoints, conicPolyline, rhoThrough, conicKind, validRho, conicPoint, markerAt, rhoFromMarker } from './drawing-arcs.js';
import { floatPanel } from './float-panel.js';
import { NEED, buildShape, previewPath, isDrawn, drawnShapes, moveShape, rotateShape, offsetShape, centreOf, toFeatureData, toPadPoints, toParcelPoints } from './drawing.js';

const KINDS = { 'dw-line': 'line', 'dw-sectline': 'polyline', 'dw-polyline': 'polyline', 'dw-arc': 'arc', 'dw-circle': 'circle', 'dw-circled': 'circle', 'dw-rect': 'rect' };   // dw-circled: circle by center and diameter (the typed number is a diameter)
const RUN = ['dw-move', 'dw-copy', 'dw-rotate', 'dw-offset', 'dw-tofeature', 'dw-topad', 'dw-toparcel'];
const TARC = 'dw-tarc', FILLET = 'dw-fillet';   // 0.15 FX.1075: the tangent arc (a tool, like the five) and the arc between elements (picks two elements, then asks the radius)
const SER = 'dw-arcser', CSE = 'dw-arccse', CONIC = 'dw-conic', MTOOLS = [SER, CSE, CONIC];   // s-2678 (12-12): arc by start / end / radius, by center / start / end, and the conic arc (tools, like the tangent arc)
const SECT = 'dw-sectline';   // s-3194: a section line (PLSS): a polyline, drawn solid, with the Section line style
const CIR2 = 'dw-circle2', CIR3 = 'dw-circle3', CTOOLS = [CIR2, CIR3];   // circle by two places (a diameter) and by three places
export const COMMANDS = [...Object.keys(KINDS), TARC, ...MTOOLS, ...CTOOLS, ...RUN, FILLET];
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* the choice lasts this visit */ } };

export function createDrawing(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), U = () => ctx.units();
  const feats = () => P().state.features || [];
  const find = (id) => feats().find((f) => f.id === id) || null;
  const hints = { ...Object.fromEntries(Object.keys(KINDS).map((k) => [k, 'dw.hint.' + KINDS[k]])), 'dw-circle': 'dw.hint.circle2', [TARC]: 'dw.hint.tarc', 'dw-sectline': 'dw.hint.sectline', [SER]: 'dw.hint.ser', [CSE]: 'dw.hint.cse', [CONIC]: 'dw.hint.conic', 'dw-circled': 'dw.hint.cd', [CIR2]: 'dw.hint.c2p', [CIR3]: 'dw.hint.c3p' };
  let job = null;                     // { c, id, step, base, ids } while a run command waits for a click
  let dlg = null, fp = null;

  const ownsTool = (tl) => !!KINDS[tl] || tl === TARC || MTOOLS.includes(tl) || CTOOLS.includes(tl);
  const groundAt = (x, y) => { const z = ctx.ground?.(x, y); return Number.isFinite(z) ? z : null; };

  // ------------------------------------------------------------------ drawing
  function addShape(kind, built, o = {}) {
    const p = P(), id = p.nextId('f');
    const n = feats().filter((f) => f.shape === kind).length + 1, name = o.name || t('dw.name.' + kind, { n });
    if (!o.es && p.state.display?.construction === false) p.setDisplay('construction', true);   // a hidden drawing could not be seen or picked: show construction elements again
    p.change(o.undo || t('dw.undo.draw.' + kind), (s) => {
      (s.features ||= []).push({ id, name, pts: built.pts, closed: built.closed, use: 'off', ...(o.es ? { es: o.es } : { construction: true }), shape: kind, daylight: false, cut: FEATURE_DEFAULTS(U()).cut, fill: FEATURE_DEFAULTS(U()).fill });
    });
    ctx.select({ kind: 'feature', id });
    return { id, name };
  }
  /** pts = the clicked places. Returns true when a shape was made (the tool stays on). */
  function finish(tool, pts, closed = false) {
    const kind = KINDS[tool];
    const r = buildShape(kind, pts, { closed, zAt: groundAt });
    if (r.problem) { ctx.say(t(r.problem)); return false; }
    // s-3194: a section line is a real line of the drawing (it prints and exports), not construction linework
    const sect = tool === SECT ? { es: 'Section line', name: t('dw.name.sectline', { n: feats().filter((f) => /^Section /.test(f.es || '')).length + 1 }), undo: t('dw.undo.draw.sectline') } : {};   // i18n-ignore: stored style name
    const { name } = addShape(kind, r, sect);
    ctx.say(t(tool === SECT ? 'dw.drawn.sectline' : 'dw.drawn.' + kind, { name, ...measure(kind, r) }));
    ctx.redraw?.();
    return true;
  }
  function measure(kind, r) {
    const pts = r.pts, u = U() === 'm' ? 'm' : 'ft';
    if (kind === 'line') return { len: fixed(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y), 2), u };
    if (kind === 'circle') return { r: fixed(Math.hypot(pts[0].x - (pts[0].x + pts[1].x) / 2, pts[0].y - (pts[0].y + pts[1].y) / 2), 2), u };
    if (kind === 'rect') return { w: fixed(Math.abs(pts[1].x - pts[0].x), 2), h: fixed(Math.abs(pts[2].y - pts[1].y), 2), u };
    return { n: pts.length, u };
  }
  function click(tool, w, s, snapZ = null, typedZ = null) {
    if (tool === TARC) return tarcClick(w, typedZ);
    if (MTOOLS.includes(tool)) return methodClick(tool, w, typedZ);
    if (CTOOLS.includes(tool)) return circlePlaces(tool, w, typedZ);
    const kind = KINDS[tool], draft = ctx.draft();
    if (kind === 'polyline' && draft.length >= 3 && s) {   // the first vertex again closes the polyline
      const q = ctx.toScreen(draft[0].x, draft[0].y);
      if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { const pts = draft.slice(); ctx.setDraft([]); if (!finish(tool, pts, true)) ctx.setDraft(pts); return true; }
    }
    draft.push(Number.isFinite(typedZ) ? { x: w.x, y: w.y, z: typedZ } : { x: w.x, y: w.y });   // 0.15 FX.1073: Civil input's typed elevation stays with the place
    const need = NEED[kind];
    if (need && draft.length >= need) {
      const pts = draft.slice(); ctx.setDraft([]);
      if (!finish(tool, pts)) { ctx.setDraft(pts.slice(0, need - 1)); return true; }
      // ТЗ-004.03: one click finishes the line and starts the next one from the same endpoint.
      if (kind === 'line') { ctx.setDraft([pts[need - 1]]); ctx.say(t('dw.' + 'click.line', { n: 1 })); }
      return true;
    }
    ctx.say(t('dw.click.' + kind, { n: draft.length }));
    if (kind === 'circle' && draft.length === 1) { syncBar(); crIn?.focus?.(); }   // 0.15 FX.1075: the radius can be typed now
    return true;
  }
  /** Enter / double click / the touch Finish key: the polyline ends. */
  function finishDraft(tool, pts, closed) {
    if (tool === TARC) return tarcTyped(null);
    if (MTOOLS.includes(tool)) return methodCommit(tool, pts, null);
    if (CTOOLS.includes(tool)) { ctx.say(t(tool === CIR2 ? 'dw.c2.need' : 'dw.c3.need')); return false; }
    const kind = KINDS[tool];
    if (kind !== 'polyline') { ctx.say(t('dw.need.' + kind)); return false; }
    return finish(tool, pts, closed);
  }

  /** The shape being placed, dashed, with the pointer as its next place; a move or copy waiting for its second click shows the shape carried. */
  function preview(c2d, S, C, draft, cursor) {
    const path = (pts) => { c2d.beginPath(); pts.forEach((p, i) => { const q = S(p); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.stroke(); };
    c2d.save();
    c2d.strokeStyle = C.action; c2d.lineWidth = 2; c2d.setLineDash([6, 4]);
    if (job?.step === 'to' && cursor && job.base) {
      for (const id of (job.ids || [job.id])) {
        const f = find(id);
        if (f) path(flatten(moveShape(f, cursor.x - job.base.x, cursor.y - job.base.y)));
      }
    } else if (ctx.tool() === TARC && draft.length) {
      lastCursor = cursor;
      const typed = tarcBuild(null, true), r = typed?.pts ? typed : cursor ? tangentArcTo(draft[0], draft[0].dir, cursor) : null;
      if (r?.pts) path(flatten({ pts: r.pts.map((p) => ({ ...p, z: 0 })), closed: false }).map((p) => ({ x: p.x, y: p.y })));
    } else if (MTOOLS.includes(ctx.tool()) && draft.length) {
      methodPreview(path, draft, cursor);
    } else if (CTOOLS.includes(ctx.tool()) && draft.length) {
      circlePreview(path, draft, cursor);
    } else if (ctx.tool() === 'dw-circle' && draft.length === 1 && crPrev > 0) {
      const pts = previewPath('circle', [draft[0], { x: draft[0].x + crPrev, y: draft[0].y }], null);
      if (pts.length > 1) path(pts);
    } else if (ownsTool(ctx.tool()) && draft.length) {
      const pts = previewPath(KINDS[ctx.tool()], draft, cursor);
      if (pts.length > 1) path(pts);
    }
    if (fprev?.ok && fdlg) {   // 0.15 FX.1075: the arc between two elements, before the last Enter
      c2d.strokeStyle = C.action; c2d.lineWidth = 3; c2d.setLineDash([]);
      path(flatten({ pts: fprev.arc.pts.map((p) => ({ ...p, z: 0 })), closed: false }).map((p) => ({ x: p.x, y: p.y })));
    }
    c2d.restore();
  }

  // ------------------------------------------------------------------ run commands
  const need = (c) => ({ 'dw-move': 'move', 'dw-copy': 'copy', 'dw-rotate': 'rotate', 'dw-offset': 'offset', 'dw-tofeature': 'tofeature', 'dw-topad': 'topad', 'dw-toparcel': 'toparcel' })[c];
  /** Drawn shapes in the multi-element Revit selection (ТЗ-004.03: move/copy acts on the whole selection). */
  function selectedDrawnIds() {
    const keys = ctx.revitSelection?.() || [];
    const ids = keys.filter((k) => String(k).startsWith('feature:')).map((k) => String(k).slice(8)).filter((id) => isDrawn(find(id)));
    return [...new Set(ids)];
  }
  function start(c) {
    closePanel(); cancelJob();
    if (!drawnShapes(P().state).length) { ctx.say(t('dw.none')); return true; }
    const ids = selectedDrawnIds();
    if ((c === 'dw-move' || c === 'dw-copy') && ids.length > 1) { job = { c, ids, step: 'base' }; armPoint(); return true; }
    const s = ctx.selection?.();
    if (s?.kind === 'feature' && isDrawn(find(s.id))) return run(c, s.id);
    if (ids.length === 1) return run(c, ids[0]);
    job = { c, step: 'pick' };
    armShape();
    return true;
  }
  function armShape() {
    ctx.armPick(t('dw.pick.' + need(job.c)), (pt) => {
      if (!job) return;
      const hit = ctx.pickLine(pt.raw || pt);
      const f = hit ? find(hit.id) : null;
      if (!f || !isDrawn(f)) { armShape(); ctx.say(t(hit ? 'dw.pick.notdrawn' : 'dw.pick.miss')); return; }
      const c = job.c; job = null; run(c, f.id);
    }, { cancel: () => { job = null; ctx.redraw?.(); } });
  }
  function cancelJob() { if (job) { job = null; ctx.endPick?.(); } }
  function run(c, id) {
    ctx.select({ kind: 'feature', id });
    if (c === 'dw-move' || c === 'dw-copy') { job = { c, id, step: 'base' }; armPoint(); return true; }
    if (c === 'dw-rotate' || c === 'dw-offset') { openPanel(c, id); return true; }
    trace(c, id);
    return true;
  }
  function armPoint() {
    const copying = job.c === 'dw-copy';
    ctx.armPick(t(job.step === 'base' ? 'dw.base' : copying ? 'dw.to.copy' : 'dw.to'), (pt) => {
      if (!job) return;
      const at = { x: pt.x, y: pt.y };
      if (job.step === 'base') { job.base = at; job.step = 'to'; armPoint(); ctx.redraw?.(); return; }
      applyMove(job.c === 'dw-copy', job.ids || job.id, at.x - job.base.x, at.y - job.base.y);
      if (copying) { armPoint(); return; }   // copies go on until Enter or Esc
      job = null;
    }, { enter: copying ? () => { if (job) { ctx.endPick?.(); job = null; ctx.redraw?.(); } } : null, cancel: () => { job = null; ctx.redraw?.(); } });
  }
  function applyMove(copy, id, dx, dy) {
    if (Array.isArray(id)) return applyMoveMany(copy, id, dx, dy);
    const f = find(id);
    if (!f || (!dx && !dy)) { ctx.say(t('dw.same')); return null; }
    return commit(copy, f, moveShape(f, dx, dy), copy ? 'dw.undo.copy' : 'dw.undo.move', copy ? 'dw.copied' : 'dw.moved', { dx: fixed(dx, 3), dy: fixed(dy, 3) });
  }
  /** Move (or copy) every selected drawn shape in one undo step. */
  function applyMoveMany(copy, ids, dx, dy) {
    const src = ids.map(find).filter(Boolean);
    if (!src.length || (!dx && !dy)) { ctx.say(t('dw.same')); return []; }
    const p = P(), many = src.length > 1;
    const made = copy ? src.map(() => p.nextId('f')) : src.map((f) => f.id);
    p.change(t(copy ? (many ? 'dw.undo.copy.many' : 'dw.undo.copy') : (many ? 'dw.undo.move.many' : 'dw.undo.move'), { name: many ? src.length : src[0].name, n: src.length }), (s) => {
      for (let i = 0; i < src.length; i++) {
        const f = src[i], g = moveShape(f, dx, dy);
        if (copy) s.features.push({ ...g, id: made[i], name: t('dw.copy.name', { name: f.name }).slice(0, 120) });
        else { const j = s.features.findIndex((x) => x.id === f.id); if (j >= 0) s.features[j] = { ...g, id: f.id, name: f.name }; }
      }
    });
    ctx.select({ kind: 'feature', id: made[0] });
    ctx.say(t(copy ? (many ? 'dw.copied.many' : 'dw.copied') : (many ? 'dw.moved.many' : 'dw.moved'), { name: many ? src.length : src[0].name, n: src.length, dx: fixed(dx, 3), dy: fixed(dy, 3) }));
    ctx.redraw?.();
    return made;
  }
  /** Replace the shape (or add the new one) in one undo step; the result is selected. */
  function commit(copy, f, g, undoKey, sayKey, vars = {}) {
    const p = P(), nid = copy ? p.nextId('f') : f.id;
    const name = copy ? t('dw.copy.name', { name: f.name }).slice(0, 120) : f.name;
    p.change(t(undoKey, { name: f.name }), (s) => {
      const L = s.features;
      if (copy) L.push({ ...g, id: nid, name }); else { const i = L.findIndex((x) => x.id === f.id); if (i >= 0) L[i] = { ...g, id: f.id, name: f.name }; }
    });
    ctx.select({ kind: 'feature', id: nid });
    ctx.say(t(sayKey, { name, ...vars }));
    ctx.redraw?.();
    return nid;
  }

  // ------------------------------------------------------------------ rotate and offset: a small panel
  function openPanel(c, id) {
    closePanel();
    const f0 = find(id), hid = 'cv-dw-h';
    const num = (v, label, data) => el('input', { type: 'text', inputMode: 'decimal', className: 'cv-input', value: v, 'aria-label': label, style: 'width:7rem', ...data });
    const row = (label, ...nodes) => el('div', { className: 'cv-row' }, el('span', {}, label), ...nodes);
    let body, apply;
    const note = el('p', { className: 'cv-note', 'data-dw-note': '', 'aria-live': 'polite' });
    if (c === 'dw-rotate') {
      const ctr = centreOf(f0);
      let centre = { x: ctr.x, y: ctr.y };
      const ang = num('90', t('dw.rot.angle'), { 'data-dw-angle': '' });
      const cp = el('input', { type: 'checkbox', 'data-dw-keep': '' });
      const cLabel = el('span', { 'data-dw-centre': '' });
      const showCentre = () => { cLabel.textContent = fixed(centre.x, 3) + ', ' + fixed(centre.y, 3); };
      showCentre();
      const pickBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-dw-centre-pick': '', onclick: () => ctx.armPick(t('dw.rot.centre'), (pt) => { centre = { x: pt.x, y: pt.y }; showCentre(); ctx.redraw?.(); }) }, t('dw.rot.pick'));
      body = [row(t('dw.rot.centre.label'), cLabel, pickBtn), row(t('dw.rot.angle'), ang, el('span', { className: 'cv-unit' }, '°')), row(t('dw.keep'), cp), el('p', { className: 'cv-note' }, t('dw.rot.note')), note];
      apply = () => {
        const a = Number(String(ang.value).replace(/,/g, '.'));
        if (!Number.isFinite(a) || a === 0) { note.textContent = t('dw.rot.bad'); return; }
        const f = find(id); if (!f) return;
        commit(cp.checked, f, rotateShape(f, centre.x, centre.y, (a * Math.PI) / 180), cp.checked ? 'dw.undo.rotcopy' : 'dw.undo.rotate', cp.checked ? 'dw.rotcopied' : 'dw.rotated', { a: fixed(a, 3) });
        note.textContent = t('dw.done');
      };
    } else {
      const dist = num(fixed(FEATURE_DEFAULTS(U()).offset, 2).replace(/,/g, ''), t('dw.off.dist'), { 'data-dw-dist': '' });
      const closed = !!f0.closed;
      const go = (side) => {
        const d = Number(String(dist.value).replace(/,/g, '.'));
        const f = find(id); if (!f) return;
        const r = offsetShape(f, d, side);
        if (!r.f) { note.textContent = r.problem || t('dw.off.bad'); return; }
        commit(true, f, r.f, 'dw.undo.offset', 'dw.offset.done', { d: fixed(d, 3) });
        note.textContent = t('dw.done');
      };
      const b = (key, side) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-dw-side': side, onclick: () => go(side) }, t(key));
      body = [row(t('dw.off.dist'), dist, el('span', { className: 'cv-unit' }, U() === 'm' ? 'm' : 'ft')), el('div', { className: 'cv-actions' }, ...(closed ? [b('dw.off.out', 'out'), b('dw.off.in', 'in')] : [b('dw.off.left', 'left'), b('dw.off.right', 'right')])), el('p', { className: 'cv-note' }, t('dw.off.note')), note];
      apply = null;
    }
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('dw.close'), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('dw.close'), 'data-dw-close': '', onclick: () => closePanel() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const foot = el('div', { className: 'cv-dlg-foot' }, ...(apply ? [el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-dw-apply': '', onclick: apply }, t('dw.apply'))] : []), el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-dw-undo': '', onclick: () => P().undo() }, t('dw.undo')));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx cv-dw', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-dw-panel': c, 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('dw.cmd.' + need(c))), close), el('div', { className: 'cv-dlg-body' }, ...body), foot));
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(); } else if (e.target.closest('button, input, select, a')) e.stopPropagation(); });
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-dw-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('fg.dock.left'), right: t('fg.dock.right'), float: t('fg.dock.float') } });
    dlg.querySelector('input, button:not([data-dw-close])')?.focus?.();
  }
  function closePanel() {
    if (!dlg) return;
    fp?.destroy(); fp = null; dlg.remove(); dlg = null;
    ctx.redraw?.(); ctx.refocus?.();
  }

  // ------------------------------------------------------------------ trace
  function trace(c, id) {
    const f = find(id), p = P();
    if (!f) return;
    if (c === 'dw-tofeature') {
      const d = toFeatureData(f, { zAt: groundAt, units: U() });
      const nid = p.nextId('f'), n = feats().length + 1, name = t('fl.name', { n });
      p.change(t('dw.undo.tofeature'), (s) => { s.features.push({ id: nid, name, ...d }); });
      ctx.select({ kind: 'feature', id: nid });
      ctx.say(t('dw.traced.feature', { name }));
    } else if (c === 'dw-topad') {
      const pts = toPadPoints(f);
      if (!pts) { ctx.say(t('dw.trace.closed')); return; }
      const cx = pts.reduce((a, q) => a + q.x / pts.length, 0), cy = pts.reduce((a, q) => a + q.y / pts.length, 0);
      const z0 = groundAt(cx, cy), nid = p.nextId('p'), n = p.state.pads.length + 1, name = t('cv.pad.name', { n });
      p.change(t('dw.undo.topad'), (s) => { s.pads.push({ id: nid, name, pts, z: Number((z0 ?? 0).toFixed(1)), cut: 2, fill: 3 }); });
      ctx.select({ kind: 'pad', id: nid });
      ctx.say(t('dw.traced.pad', { name, n: pts.length }));
    } else {
      const pts = toParcelPoints(f);
      if (!pts) { ctx.say(t('dw.trace.closed')); return; }
      ctx.addParcel(t('pc.default'), pts);
    }
    ctx.redraw?.();
  }

  // ------------------------------------------------------------------ commands from the ribbon, the menus and typed words
  function command(c) {
    if (c === TARC) { const on = ctx.tool() === TARC; ctx.setTool(on ? 'select' : TARC); if (!on) { openTarcPanel(); tarcContinue(false); } return true; }
    if (CTOOLS.includes(c)) { const on = ctx.tool() === c; ctx.setTool(on ? 'select' : c); if (!on) ctx.say(t(hints[c])); return true; }
    if (MTOOLS.includes(c)) { const on = ctx.tool() === c; ctx.setTool(on ? 'select' : c); if (!on) { openMethodPanel(c); ctx.say(t(hints[c])); } return true; }
    if (c === FILLET) { if (ctx.tool() !== 'select') ctx.setTool('select'); startFillet(); return true; }
    if (KINDS[c]) { ctx.setTool(ctx.tool() === c ? 'select' : c); return true; }
    if (RUN.includes(c)) { if (ctx.tool() !== 'select') ctx.setTool('select'); return start(c); }
    return false;
  }
  function updateTools() { /* the tool buttons' pressed state is set by civilcraft.js updateTools from ST.tool */ }

  // ------------------------------------------------------------------ 0.15 FX.1075 (s-2678): helpers for the three new ways
  const panelShell = (key, hid, title, body, foot, attr) => {
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('dw.close'), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('dw.close'), 'data-dw-close': '', onclick: () => closeAllPanels() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const d = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx cv-dw', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, [attr]: '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, title), close), el('div', { className: 'cv-dlg-body' }, ...body), el('div', { className: 'cv-dlg-foot' }, ...foot)));
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeAllPanels(); } else if (e.target.closest('button, input, select, a')) e.stopPropagation(); });
    ctx.root.append(d);
    const f = floatPanel(d, { handle: d.querySelector('.cv-dlg-head'), key, plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('fg.dock.left'), right: t('fg.dock.right'), float: t('fg.dock.float') } });
    return { d, f };
  };
  const numField = (label, data, v = '') => el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', className: 'cv-input', 'aria-label': label, value: v, style: 'width:7rem', ...data });
  const rowOf = (label, ...nodes) => el('div', { className: 'cv-row' }, el('span', {}, label), ...nodes);
  const unitName = () => (U() === 'm' ? 'm' : 'ft');
  const readLen = (text) => { const r = readLength(String(text || ''), U()); return r.ok && Number.isFinite(r.value) ? r.value : null; };
  const scale = () => { const a = ctx.toScreen(0, 0), b = ctx.toScreen(1, 0); return Math.hypot(b.x - a.x, b.y - a.y) || 1; };
  const nextName = (kind) => t('dw.name.' + kind, { n: feats().filter((f) => f.shape === kind).length + 1 });
  function closeAllPanels() { closeTarcPanel(); closeMethodPanel(); closeFilletPanel(); closePanel(); }

  // ---- the tangent arc (tool dw-tarc): start on the end of an element, then a click for the end, or a radius and a length or an angle
  let tdlg = null, tfp = null, taR, taL, taA, taNote, lastCursor = null;
  const TA_R = 'cc-civil-tarc-radius';
  function tarcStart(x, y, dir, z, what) {
    ctx.setDraft([{ x, y, dir, z }]);
    ctx.say(t('dw.ta.started', { what, x: fixed(x, 2), y: fixed(y, 2) }));
    ctx.redraw?.();
  }
  /** Continue from the end of the selected element, else of the last open shape drawn. Returns true when a start was set. */
  function tarcContinue(loud) {
    const sel = ctx.selection?.();
    let f = sel?.kind === 'feature' ? find(sel.id) : null;
    if (!f || !endsOf(f).length) f = [...drawnShapes(P().state)].reverse().find((g) => endsOf(g).length) || null;
    const e = f && endsOf(f).find((q) => q.end === 'end');
    if (!e) { ctx.say(t(loud ? 'dw.ta.nolast' : 'dw.ta.pickend')); return false; }
    tarcStart(e.x, e.y, e.dir, f.pts[e.i].z, f.name);
    return true;
  }
  function tarcClick(w, typedZ) {
    const d = ctx.draft();
    if (!d.length) {
      const hit = nearestEnd(feats(), w.x, w.y, 14 / scale());
      if (!hit) { ctx.say(t('dw.ta.pickend')); return true; }
      tarcStart(hit.x, hit.y, hit.dir, hit.f.pts[hit.i].z, hit.f.name);
      return true;
    }
    const r = tangentArcTo(d[0], d[0].dir, { x: w.x, y: w.y });
    if (r.problem) { ctx.say(t(r.problem)); return true; }
    tarcMake(r, d[0].z, typedZ);
    return true;
  }
  const radiusOf = (pts) => { const a = pts[0], b = pts[1], bb = Math.abs(a.b || 0); return bb ? (Math.hypot(b.x - a.x, b.y - a.y) * (1 + bb * bb)) / (4 * bb) : 0; };
  function tarcMake(r, z0, z1) {
    const zOf = (p, z) => (Number.isFinite(z) ? z : groundAt(p.x, p.y) ?? 0);
    const pts = [{ ...r.pts[0], z: zOf(r.pts[0], z0) }, { ...r.pts[1], z: zOf(r.pts[1], z1) }];
    const { name } = addShape('arc', { pts, closed: false });
    ctx.say(t('dw.ta.drawn', { name, r: fixed(radiusOf(r.pts), 2), u: unitName() }));
    ctx.setDraft([{ x: r.end.x, y: r.end.y, dir: r.end.dir, z: pts[1].z }]);   // the next arc continues from this end, tangent to it
    ctx.redraw?.();
  }
  /** The arc the typed radius and length or angle make from the start; `left` null = the side the pointer is on. quiet = preview only. */
  function tarcBuild(left, quiet) {
    const d = ctx.draft();
    if (!d.length || !taR) return null;
    const rv = taR.value.trim(), lv = taL.value.trim(), av = taA.value.trim();
    if (!rv || (!lv && !av)) return null;
    const r = readLen(rv), len = lv ? readLen(lv) : null, ang = av ? Number(av.replace(',', '.')) : null;
    if (r === null || (lv && len === null) || (av && !Number.isFinite(ang))) return quiet ? null : { problem: 'dw.ta.size' };
    let side = left;
    if (side === null) { const c = lastCursor; side = c ? Math.cos(d[0].dir) * (c.y - d[0].y) - Math.sin(d[0].dir) * (c.x - d[0].x) >= 0 : true; }
    return tangentArcBy(d[0], d[0].dir, r, av ? { deflection: (ang * Math.PI) / 180 } : { length: len }, side);
  }
  function tarcTyped(left) {
    if (!ctx.draft().length) { ctx.say(t('dw.ta.pickend')); return false; }
    if (!taR?.value.trim()) { ctx.say(t('dw.ta.radius')); taR?.focus?.(); return false; }
    const r = tarcBuild(left, false);
    if (!r || r.problem) { ctx.say(t(r?.problem || 'dw.ta.size')); if (taNote) taNote.textContent = t(r?.problem || 'dw.ta.size'); return false; }
    lsSet(TA_R, taR.value.trim());
    tarcMake(r, ctx.draft()[0].z, null);
    taL.value = ''; taA.value = '';
    return true;
  }
  function openTarcPanel() {
    if (tdlg) return;
    taR = numField(t('dw.ta.r'), { 'data-dw-ta-r': '' }, lsGet(TA_R, ''));
    taL = numField(t('dw.ta.l'), { 'data-dw-ta-l': '' });
    taA = numField(t('dw.ta.a'), { 'data-dw-ta-a': '' });
    taNote = el('p', { className: 'cv-note', 'data-dw-ta-note': '', 'aria-live': 'polite' }, t('dw.ta.note'));
    for (const i of [taR, taL, taA]) { i.addEventListener('input', () => ctx.redraw?.()); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tarcTyped(null); } }); }
    const b = (key, data, fn) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', ...data, onclick: fn }, t(key));
    const body = [rowOf(t('dw.ta.r'), taR, el('span', { className: 'cv-unit' }, unitName())), rowOf(t('dw.ta.l'), taL, el('span', { className: 'cv-unit' }, unitName())), rowOf(t('dw.ta.a'), taA, el('span', { className: 'cv-unit' }, '°')),
      el('div', { className: 'cv-actions' }, b('dw.ta.left', { 'data-dw-ta-left': '' }, () => tarcTyped(true)), b('dw.ta.right', { 'data-dw-ta-right': '' }, () => tarcTyped(false))), taNote];
    const foot = [b('dw.ta.cont', { 'data-dw-ta-last': '' }, () => tarcContinue(true)), b('dw.ta.restart', { 'data-dw-ta-restart': '' }, () => { ctx.setDraft([]); ctx.say(t('dw.ta.pickend')); ctx.redraw?.(); })];
    ({ d: tdlg, f: tfp } = panelShell('cc-civil-ta-panel', 'cv-dw-ta-h', t('dw.cmd.tarc'), body, foot, 'data-dw-ta-panel'));
  }
  function closeTarcPanel() {
    if (!tdlg) return;
    tfp?.destroy(); tfp = null; tdlg.remove(); tdlg = null; taR = taL = taA = null;
    ctx.redraw?.(); ctx.refocus?.();
  }


  // ---- s-2678 (12-12): three more ways to draw (tools dw-arcser, dw-arccse, dw-conic). Clicks go to the plan, typed values to a small panel; Enter or the Draw button uses the typed values.
  let mdlg = null, mfp = null, mtool = null, mIn = {}, mNote = null, mLast = null, mEd = null, mRhoLive = null;   // mEd: the conic shape editor's parts; mRhoLive: the rho of the curve the plan shows now
  const MEM_R = 'cc-civil-ser-radius';
  const sideOf = (a, b, p) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0 ? 1 : -1);   // +1 = p is left of a -> b
  const numOf = (text) => { const v = Number(String(text ?? '').trim().replace(/,/g, '.')); return String(text ?? '').trim() !== '' && Number.isFinite(v) ? v : null; };
  const zFor = (p) => (Number.isFinite(p?.z) ? p.z : groundAt(p.x, p.y) ?? 0);
  /** The shape the tool would make from the places so far (pts) and the typed values, or { problem }. `at` = the pointer (a click or the cursor); side = +1 / -1 when a button chose it. */
  function methodShape(tool, pts, at, side, through = false) {
    if (tool === SER) {
      if (pts.length < 2) return null;
      const rv = mIn.r?.value.trim();
      if (!rv) return { problem: 'dw.ser.radius' };
      const r = readLen(rv);
      if (r === null) return { problem: 'dw.ser.radius' };
      const sd = side ?? (at ? sideOf(pts[0], pts[1], at) : 1);
      return arcFromStartEndRadius(pts[0], pts[1], r, sd, !!mIn.major?.checked);
    }
    if (tool === CSE) {
      if (pts.length < 2) return null;
      const av = numOf(mIn.a?.value);
      if (mIn.a?.value.trim() && av === null) return { problem: 'dw.cse.angle' };
      if (av !== null && !(av > 0 && av < 360)) return { problem: 'dw.cse.angle' };
      if (av === null && !at) return null;
      return arcFromCenterStartEnd(pts[0], pts[1], at, av);
    }
    // the conic: start, apex, end (pts, or the pointer as the end while the third place is not set), then rho: typed, else the curve through the pointer
    const P = pts.length >= 3 ? pts : pts.length === 2 && at ? [...pts, at] : null;
    if (!P) return null;
    const rv = mIn.rho?.value.trim();
    let rho = null;
    if (rv && !through) { rho = numOf(rv); if (rho === null || !validRho(rho)) return { problem: 'dw.cn.rho' }; }
    else if (pts.length >= 3 && at) rho = rhoThrough(P[0], P[1], P[2], at);
    else rho = 0.5;
    if (rho === null) return { problem: 'dw.cn.outside' };
    const r = conicPolyline(P[0], P[1], P[2], rho);
    return r.problem ? r : { ...r, rho };
  }
  function methodClick(tool, w, typedZ) {
    const d = ctx.draft(), need = tool === CONIC ? 3 : 2, at = { x: w.x, y: w.y };
    if (Number.isFinite(typedZ)) at.z = typedZ;
    if (d.length < need) {
      d.push(at);
      ctx.say(t(tool === SER ? (d.length === 1 ? 'dw.ser.c1' : 'dw.ser.c2') : tool === CSE ? (d.length === 1 ? 'dw.cse.c1' : 'dw.cse.c2') : (d.length === 1 ? 'dw.cn.c1' : d.length === 2 ? 'dw.cn.c2' : 'dw.cn.c3')));
      if (d.length === need) (tool === SER ? mIn.r : tool === CSE ? mIn.a : mIn.rho)?.focus?.();
      ctx.redraw?.();
      return true;
    }
    const pts = d.slice();
    if (methodMake(tool, pts, at, null, true)) { ctx.setDraft([]); if (tool === CONIC && mIn.rho) mIn.rho.value = ''; }   // a click on a place beats a typed rho; the box is emptied
    return true;
  }
  /** Enter, the Draw button (or Left / Right for the arc by radius). */
  function methodCommit(tool, pts, side) {
    const need = tool === CONIC ? 3 : 2;
    if (pts.length < need) { ctx.say(t(tool === SER ? 'dw.ser.need' : tool === CSE ? 'dw.cse.need' : 'dw.cn.need')); return false; }
    const ok = methodMake(tool, pts, mLast, side);
    if (ok) ctx.setDraft([]);
    return ok;
  }
  function methodMake(tool, pts, at, side, through = false) {
    const r = methodShape(tool, pts, at, side, through);
    if (!r || r.problem) { const m = t(r?.problem || 'dw.bad.kind'); ctx.say(m); if (mNote) mNote.textContent = m; return false; }
    if (tool === CONIC) {
      const z0 = zFor(pts[0]), z1 = zFor(pts[2]), n = r.pts.length, prefix = t('dw.name.conic', { n: '' }).trim();
      const zs = r.pts.map((q, i) => z0 + (z1 - z0) * (i / (n - 1)));
      const cn = feats().filter((f) => f.shape === 'polyline' && String(f.name).startsWith(prefix)).length + 1, nm = t('dw.name.conic', { n: cn });
      const { name } = addShape('polyline', { pts: r.pts.map((q, i) => ({ x: q.x, y: q.y, z: zs[i] })), closed: false }, { name: nm, undo: t('dw.undo.draw.conic') });
      ctx.say(t('dw.cn.drawn', { name, kind: t('dw.cn.kind.' + conicKind(r.rho)), rho: fixed(r.rho, 3), n, tol: fixed(r.tol, 4), u: unitName() }));
    } else {
      const a = { ...r.pts[0], z: zFor(r.pts[0]) }, b = { ...r.pts[1], z: zFor(r.pts[1]) };
      const { name } = addShape('arc', { pts: [a, b], closed: false }, { undo: t(tool === SER ? 'dw.undo.draw.ser' : 'dw.undo.draw.cse') });
      if (tool === SER) { lsSet(MEM_R, mIn.r.value.trim()); ctx.say(t('dw.ser.drawn', { name, r: fixed(r.r, 2), a: fixed(Math.abs(r.sweep) * 180 / Math.PI, 2), u: unitName() })); }
      else ctx.say(t('dw.cse.drawn', { name, r: fixed(r.r, 2), a: fixed(r.sweep * 180 / Math.PI, 2), u: unitName() }));
    }
    if (mNote) mNote.textContent = t('dw.done');
    ctx.redraw?.();
    return true;
  }
  function methodPreview(path, draft, cursor) {
    mLast = cursor || mLast;
    const tool = ctx.tool(), to = (a, b) => path([a, b]);
    const arcPath = (r) => path(flatten({ pts: r.pts.map((p) => ({ ...p, z: 0 })), closed: false }).map((p) => ({ x: p.x, y: p.y })));
    if (tool === SER) {
      if (draft.length === 1 && cursor) to(draft[0], cursor);
      else if (draft.length >= 2) { to(draft[0], draft[1]); const r = methodShape(tool, draft, cursor, null); if (r?.pts) arcPath(r); }
    } else if (tool === CSE) {
      if (draft.length === 1 && cursor) to(draft[0], cursor);
      else if (draft.length >= 2) { to(draft[0], draft[1]); const r = methodShape(tool, draft, cursor, null); if (r?.pts) { to(draft[0], r.pts[1]); arcPath(r); } }
    } else {
      path(draft.length === 1 && cursor ? [draft[0], cursor] : draft.slice(0, 3));   // the tangent legs
      mRhoLive = null;
      const r = methodShape(tool, draft.slice(0, 3), cursor, null);
      if (r?.pts) {
        path(r.pts); mRhoLive = r.rho;
        if (mNote && r.rho) { const m = t('dw.cn.live', { kind: t('dw.cn.kind.' + conicKind(r.rho)), rho: fixed(r.rho, 3), n: r.pts.length }); if (mNote.textContent !== m) mNote.textContent = m; }
      }
      if (mEd) edRefresh();
    }
  }

  // ---- the conic arc's optional shape editor (12-12): a small drawing of the curve in its own frame, a marker on the guide from the middle of the chord to the apex
  // (rho = how far along that guide the curve crosses it), and a slider. All three (box, slider, marker) are one value: the Rho box.
  const ED_KEY = 'civilcraft.conic.editor', ED_W = 220, ED_H = 170, ED_PAD = 30;
  const edEsc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const edRho = () => {   // { rho, valid, empty }: the box when it holds a number, else the curve the plan shows now (through the pointer), else 0.5
    const v = mIn.rho?.value.trim();
    if (v) { const n = numOf(v); return n !== null && validRho(n) ? { rho: n, valid: true } : { rho: n === null ? 0.5 : n, valid: false, bad: true }; }
    return { rho: mRhoLive ?? 0.5, valid: true };
  };
  const edSetRho = (rho) => { mIn.rho.value = String(Math.round(rho * 100) / 100); ctx.redraw?.(); edRefresh(); };
  function edBuild() {
    const on = lsGet(ED_KEY, '0') === '1';
    const toggle = el('button', { type: 'button', className: 'btn-line btn-xs-cc', 'data-dw-cn-ed-toggle': '', 'aria-pressed': on ? 'true' : 'false' }, t(on ? 'dw.conic.editor.hide' : 'dw.conic.editor.show'));
    const hint = el('p', { className: 'cv-note', 'data-dw-cn-ed-hint': '' }, t('dw.conic.editor.hint'));
    const wrap = el('div', { className: 'cv-cn-ed-draw', 'data-dw-cn-ed-draw': '' });
    const slider = el('input', { type: 'range', className: 'cv-cn-ed-range', min: '0.01', max: '0.99', step: '0.01', value: '0.5', 'aria-label': t('dw.conic.editor.slider'), 'data-dw-cn-ed-slider': '' });
    const zones = el('div', { className: 'cv-cn-ed-zones', 'aria-hidden': 'true' }, el('span', {}, t('dw.conic.editor.ellipse')), el('span', {}, t('dw.conic.editor.parabola')), el('span', {}, t('dw.conic.editor.hyperbola')));
    const now = el('p', { className: 'cv-note cv-cn-ed-now', 'data-dw-cn-ed-now': '', 'aria-live': 'polite' });
    const box = el('div', { className: 'cv-cn-ed', 'data-dw-cn-ed': '' }, hint, wrap, slider, zones, now);
    const root = el('div', { className: 'cv-cn-ed-wrap' }, el('div', { className: 'cv-actions' }, toggle), box);
    mEd = { toggle, hint, wrap, slider, now, box, svg: null, map: null, key: '' };
    toggle.addEventListener('click', () => {
      const next = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed', next ? 'true' : 'false'); toggle.textContent = t(next ? 'dw.conic.editor.hide' : 'dw.conic.editor.show');
      lsSet(ED_KEY, next ? '1' : '0'); edRefresh();
    });
    slider.addEventListener('input', () => edSetRho(Number(slider.value)));
    wrap.addEventListener('pointerdown', (e) => {
      if (!e.target.closest?.('[data-dw-cn-ed-marker]') || !mEd.map) return;
      e.preventDefault(); mEd.drag = true; try { wrap.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ } edDrag(e);
    });
    wrap.addEventListener('pointermove', (e) => { if (mEd?.drag) edDrag(e); });
    const up = (e) => { if (mEd?.drag) { mEd.drag = false; try { wrap.releasePointerCapture?.(e.pointerId); } catch { /* */ } } };
    wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
    edRefresh();
    return root;
  }
  function edDrag(e) {
    const m = mEd.map, svg = mEd.svg?.querySelector?.('svg') || mEd.svg;
    if (!m || !svg) return;
    const r = svg.getBoundingClientRect();
    const sx = (e.clientX - r.left) * (ED_W / r.width), sy = (e.clientY - r.top) * (ED_H / r.height);   // the drawing's own units
    const rho = rhoFromMarker(m.P[0], m.P[1], m.P[2], { x: m.x0 + (sx - m.ox) / m.k, y: m.y1 - (sy - m.oy) / m.k });
    if (rho !== null) edSetRho(rho);
  }
  function edRefresh() {
    if (!mEd || !mIn.rho) return;
    const on = mEd.toggle.getAttribute('aria-pressed') === 'true';
    mEd.box.hidden = !on;
    if (!on) return;
    const d = ctx.draft(), have = d.length >= 3, e = edRho();
    mEd.hint.hidden = have; mEd.wrap.hidden = !have; mEd.slider.disabled = !have;
    mEd.slider.value = String(e.valid ? e.rho : (e.rho <= 0 ? 0.01 : e.rho >= 1 ? 0.99 : 0.5));
    const kind = t('dw.cn.kind.' + conicKind(e.rho));
    const txt = e.valid ? t('dw.conic.editor.now', { rho: fixed(e.rho, 3), kind }) : t('dw.cn.rho');
    mEd.now.classList.toggle('is-error', !e.valid);
    if (mEd.now.textContent !== txt) mEd.now.textContent = txt;
    if (!have) { mEd.key = ''; return; }
    const P = d.slice(0, 3).map((p) => ({ x: p.x, y: p.y })), rho = e.valid ? e.rho : Math.min(0.99, Math.max(0.01, e.rho));
    const key = JSON.stringify([P, rho, e.valid]);
    if (key === mEd.key) return;
    mEd.key = key;
    const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((ED_W - 2 * ED_PAD) / Math.max(x1 - x0, 1e-9), (ED_H - 2 * ED_PAD) / Math.max(y1 - y0, 1e-9)), ox = (ED_W - (x1 - x0) * k) / 2, oy = (ED_H - (y1 - y0) * k) / 2;
    const S = (p) => ({ x: ox + (p.x - x0) * k, y: oy + (y1 - p.y) * k });
    mEd.map = { P, x0, y1, k, ox, oy };
    const f = (n) => n.toFixed(1), q = P.map(S), M = S({ x: (P[0].x + P[2].x) / 2, y: (P[0].y + P[2].y) / 2 }), mk = S(markerAt(P[0], P[1], P[2], rho));
    let curve = '';
    const c = conicPolyline(P[0], P[1], P[2], rho);
    if (c.pts) curve = '<path data-dw-cn-ed-curve="" d="M' + c.pts.map((p) => { const s = S(p); return f(s.x) + ' ' + f(s.y); }).join('L') + '" fill="none" stroke="var(--layer-blue)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    const away = (a, from) => { const dx = a.x - from.x, dy = a.y - from.y, l = Math.hypot(dx, dy) || 1; return { x: a.x + dx / l * 8, y: a.y + dy / l * 12 + 4 }; };
    const cen = { x: (q[0].x + q[1].x + q[2].x) / 3, y: (q[0].y + q[1].y + q[2].y) / 3 };
    const lab = (i, key2) => { const a = away(q[i], cen), side = Math.abs(a.x - q[i].x) < 4 ? 'middle' : a.x < q[i].x ? 'end' : 'start'; return '<text x="' + f(a.x) + '" y="' + f(a.y) + '" text-anchor="' + side + '" font-size="11" fill="currentColor" data-dw-cn-ed-label="' + key2 + '">' + edEsc(t('dw.conic.editor.' + key2)) + '</text>'; };
    const dot = (a, r) => '<circle cx="' + f(a.x) + '" cy="' + f(a.y) + '" r="' + r + '" fill="currentColor"/>';
    const midLab = '<text x="' + f(M.x) + '" y="' + f(M.y + (q[1].y < M.y ? 13 : -7)) + '" text-anchor="middle" font-size="9" fill="var(--ink-2, currentColor)">' + edEsc(t('dw.conic.editor.mid')) + '</text>';
    const marker = e.valid ? '<g data-dw-cn-ed-marker="" role="img" aria-label="' + edEsc(t('dw.conic.editor.marker')) + '" style="cursor:grab;touch-action:none"><circle cx="' + f(mk.x) + '" cy="' + f(mk.y) + '" r="15" fill="transparent"/><circle cx="' + f(mk.x) + '" cy="' + f(mk.y) + '" r="6" fill="var(--layer-red)" stroke="var(--sheet-2)" stroke-width="1.5"/></g>' : '';
    const html = '<polyline points="' + q.map((p) => f(p.x) + ',' + f(p.y)).join(' ') + '" fill="none" stroke="var(--line)" stroke-width="1.4" stroke-dasharray="1 4" stroke-linecap="round"/>'
      + '<line x1="' + f(q[0].x) + '" y1="' + f(q[0].y) + '" x2="' + f(q[2].x) + '" y2="' + f(q[2].y) + '" stroke="var(--line)" stroke-width="1"/>'
      + '<line x1="' + f(M.x) + '" y1="' + f(M.y) + '" x2="' + f(q[1].x) + '" y2="' + f(q[1].y) + '" stroke="var(--line)" stroke-width="1" stroke-dasharray="5 3"/>'
      + curve + dot(q[0], 3) + dot(q[1], 3) + dot(q[2], 3) + dot(M, 2.5) + lab(0, 'start') + lab(1, 'apex') + lab(2, 'end') + midLab + marker;
    if (!mEd.svg) { mEd.wrap.innerHTML = '<svg viewBox="0 0 ' + ED_W + ' ' + ED_H + '" role="img" aria-label="' + edEsc(t('dw.conic.editor.drawing')) + '" data-dw-cn-ed-svg=""></svg>'; mEd.svg = mEd.wrap.firstChild; }
    mEd.svg.innerHTML = html;
  }
  function openMethodPanel(tool) {
    closeMethodPanel();
    mtool = tool; mIn = {};
    const b = (key, data, fn, cls = 'btn-line') => el('button', { type: 'button', className: cls + ' btn-sm-cc', ...data, onclick: fn }, t(key));
    const redo = () => ctx.redraw?.();
    const enter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };
    let body, foot, title;
    mNote = el('p', { className: 'cv-note', 'data-dw-m-note': '', 'aria-live': 'polite' }, t('dw.' + (tool === SER ? 'ser' : tool === CSE ? 'cse' : 'cn') + '.note'));
    const draw = () => methodCommit(tool, ctx.draft().slice(), null);
    if (tool === SER) {
      title = t('dw.cmd.arcser');
      mIn.r = numField(t('dw.ser.r'), { 'data-dw-ser-r': '' }, lsGet(MEM_R, ''));
      mIn.major = el('input', { type: 'checkbox', 'data-dw-ser-major': '', 'aria-label': t('dw.ser.major') });
      for (const i of [mIn.r, mIn.major]) i.addEventListener(i === mIn.r ? 'input' : 'change', redo);
      mIn.r.addEventListener('keydown', enter(draw));
      const side = (sd) => () => { const d = ctx.draft(); if (methodCommit(SER, d.slice(), sd)) { /* drawn */ } };
      body = [rowOf(t('dw.ser.r'), mIn.r, el('span', { className: 'cv-unit' }, unitName())), rowOf(t('dw.ser.major'), mIn.major), el('div', { className: 'cv-actions' }, b('dw.ta.left', { 'data-dw-ser-left': '' }, side(1)), b('dw.ta.right', { 'data-dw-ser-right': '' }, side(-1))), mNote];
    } else if (tool === CSE) {
      title = t('dw.cmd.arccse');
      mIn.a = numField(t('dw.cse.a'), { 'data-dw-cse-a': '' });
      mIn.a.addEventListener('input', redo); mIn.a.addEventListener('keydown', enter(draw));
      body = [rowOf(t('dw.cse.a'), mIn.a, el('span', { className: 'cv-unit' }, '°')), mNote];
    } else {
      title = t('dw.cmd.conic');
      mIn.rho = numField(t('dw.cn.rho.label'), { 'data-dw-cn-rho': '', placeholder: t('dw.cn.rho.ph') });
      mIn.rho.addEventListener('input', redo); mIn.rho.addEventListener('keydown', enter(draw));
      mIn.rho.addEventListener('input', () => edRefresh());
      body = [rowOf(t('dw.cn.rho.label'), mIn.rho), edBuild(), mNote];
    }
    foot = [b('dw.m.draw', { 'data-dw-m-draw': '' }, draw, 'btn-plot'), b('dw.ta.restart', { 'data-dw-m-restart': '' }, () => { ctx.setDraft([]); ctx.say(t(hints[tool])); redo(); })];
    ({ d: mdlg, f: mfp } = panelShell('cc-civil-m-panel-' + tool, 'cv-dw-m-h', title, body, foot, 'data-dw-m-panel'));
    mdlg.setAttribute('data-dw-m-tool', tool);
    mdlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ctx.setDraft([]); ctx.setTool('select'); ctx.say(t('cv.cancelled')); } });   // Esc: the half-made shape and the tool are dropped
  }
  function closeMethodPanel() {
    if (!mdlg) return;
    mfp?.destroy(); mfp = null; mdlg.remove(); mdlg = null; mtool = null; mIn = {}; mNote = null; mEd = null; mRhoLive = null;
    ctx.redraw?.(); ctx.refocus?.();
  }


  // ---- s-2678: circle by two places (the ends of a diameter) and by three places
  const circleOf = (tool, pts) => (tool === CIR2 ? circleFromTwoPoints(pts[0], pts[1]) : circleFromThreePoints(pts[0], pts[1], pts[2]));
  function circlePlaces(tool, w, typedZ) {
    const d = ctx.draft(), need = tool === CIR2 ? 2 : 3;
    d.push(Number.isFinite(typedZ) ? { x: w.x, y: w.y, z: typedZ } : { x: w.x, y: w.y });
    if (d.length < need) { ctx.say(t(tool === CIR2 ? 'dw.c2.c1' : d.length === 1 ? 'dw.c3.c1' : 'dw.c3.c2')); ctx.redraw?.(); return true; }
    const r = circleOf(tool, d);
    if (r.problem) { ctx.say(t(r.problem)); d.pop(); return true; }
    const z = d.find((q) => Number.isFinite(q.z))?.z;
    ctx.setDraft([]);
    finish('dw-circle', [Number.isFinite(z) ? { x: r.c.x, y: r.c.y, z } : { x: r.c.x, y: r.c.y }, { x: r.c.x + r.r, y: r.c.y }]);
    return true;
  }
  function circlePreview(path, draft, cursor) {
    const tool = ctx.tool(), need = tool === CIR2 ? 2 : 3;
    if (!cursor) return;
    const all = [...draft, cursor];
    if (all.length < need) { path([draft[0], cursor]); return; }
    if (tool === CIR3) path([draft[0], draft[1]]);
    else path([draft[0], cursor]);
    const r = circleOf(tool, all.slice(0, need));
    if (r.c) { const q = previewPath('circle', [r.c, { x: r.c.x + r.r, y: r.c.y }], null); if (q.length > 1) path(q); }
  }

  // ---- the circle's radius: a box in the plan's bar once the center is placed
  let bar = null, crIn = null, crPrev = 0, crLab = null;
  /** What the circle's box holds, read as the tool reads it: a diameter on the Center / Diameter tool unless it already says R or D. */
  const crText = () => { const v = (crIn?.value || '').trim(); return ctx.tool() === 'dw-circled' && /^[+-]?(\d[\d,]*\.?\d*|\.\d+)$/.test(v) ? 'D ' + v : v; };
  function makeBar() {
    if (bar) return bar;
    crIn = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', className: 'cv-input', id: 'cv-dw-cr', 'data-dw-cr': '', 'aria-label': t('dw.cr.label'), placeholder: t('dw.cr.ph'), style: 'width:8rem' });
    crIn.addEventListener('input', () => { const r = circleFromRadius(crText()); crPrev = r.r || 0; ctx.redraw?.(); });
    crIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); circleTyped(); }
      else if (e.key === 'Escape') { e.preventDefault(); crIn.blur(); ctx.refocus?.(); }
    });
    bar = el('div', { className: 'cv-curvebar cv-dpbar', 'data-dw-cr-bar': '', role: 'group', 'aria-label': t('dw.cr.bar') },
      el('label', { className: 'cv-curvebar-r', for: 'cv-dw-cr' }, crLab = el('span', {}, t('dw.cr.label')), crIn), el('span', { className: 'cv-note' }, t('dw.cr.note')));
    bar.hidden = true;
    return bar;
  }
  function circleTyped() {
    const d = ctx.draft();
    if (!d.length) { ctx.say(t('dw.cr.needcenter')); return false; }
    const r = circleFromRadius(crText());
    if (r.problem) { ctx.say(t(r.problem)); return false; }
    ctx.setDraft([]); crIn.value = ''; crPrev = 0;
    if (!finish('dw-circle', [d[0], { x: d[0].x + r.r, y: d[0].y }])) { ctx.setDraft([d[0]]); return false; }
    ctx.refocus?.();
    return true;
  }
  function syncBar() {
    if (bar) { const dia = ctx.tool() === 'dw-circled', on = ctx.tool() === 'dw-circle' || dia; if (bar.hidden === on) bar.hidden = !on; if (crLab && crLab.dataset.dia !== String(dia)) { crLab.dataset.dia = String(dia); crLab.textContent = t(dia ? 'dw.cd.label' : 'dw.cr.label'); crIn.placeholder = t(dia ? 'dw.cd.ph' : 'dw.cr.ph'); } if (!on || !ctx.draft().length) { if (crIn?.value) crIn.value = ''; crPrev = 0; } }
    if (ctx.tool() !== TARC && tdlg) closeTarcPanel();
    if (mdlg && ctx.tool() !== mtool) closeMethodPanel();
  }

  // ---- the arc between two elements (command dw-fillet): the first element, the second, then the radius in a small panel
  let fj = null, fdlg = null, ffp = null, fprev = null, frIn, ftrim, fnote;
  const FL_R = 'cc-civil-fillet-radius', FL_T = 'cc-civil-fillet-trim';
  function startFillet() {
    closeAllPanels(); cancelJob(); fj = { step: 1 };
    armElement(1);
  }
  function armElement(n) {
    ctx.armPick(t('dw.fl.pick' + n), (pt) => {
      if (!fj) return;
      const raw = pt.raw || pt, hit = ctx.pickLine(raw), f = hit ? find(hit.id) : null;
      const near = f && f.pts?.length >= 2 ? nearestOnFeature(f, raw.x, raw.y) : null;
      if (!near) { armElement(n); ctx.say(t('dw.fl.miss')); return; }
      if (n === 2 && fj.a.id === f.id && fj.a.i === near.i) { armElement(2); ctx.say(t('dw.fl.same')); return; }
      const el1 = { id: f.id, i: near.i, pick: { x: raw.x, y: raw.y } };
      if (n === 1) { fj.a = el1; ctx.select({ kind: 'feature', id: f.id }); ctx.redraw?.(); armElement(2); return; }
      fj.b = el1; openFilletPanel();
    }, { cancel: () => { fj = null; closeFilletPanel(); ctx.redraw?.(); } });
  }
  function filletCompute() {
    fprev = null;
    if (!fj?.b || !frIn) return null;
    const R = readLen(frIn.value);
    if (!(R > 0)) { fnote.textContent = t('dw.fl.radius'); ctx.redraw?.(); return null; }
    const fa = find(fj.a.id), fb = find(fj.b.id);
    if (!fa || !fb) { fnote.textContent = t('dw.fl.gone'); return null; }
    const map = { [fa.id]: fa, [fb.id]: fb };
    const r = applyFillet(map, { f1: fa.id, i1: fj.a.i, f2: fb.id, i2: fj.b.i, R, trim: ftrim.value, pick1: fj.a.pick, pick2: fj.b.pick });
    if (!r.ok) { fnote.textContent = t(r.why === 'nofit' ? 'dw.fl.nofit' : r.why === 'same' ? 'dw.fl.same' : 'dw.fl.radius', { r: fixed(R, 2), u: unitName() }); ctx.redraw?.(); return null; }
    fprev = { ...r, R };
    fnote.textContent = r.skipped.length ? t('dw.fl.skipped') : t('dw.fl.ready', { r: fixed(R, 2), u: unitName(), a: fixed(Math.abs(r.arc.sweep) * 180 / Math.PI, 2) });
    ctx.redraw?.();
    return fprev;
  }
  function filletApply() {
    const r = fprev?.ok ? fprev : filletCompute();
    if (!r) { ctx.say(fnote?.textContent || t('dw.fl.radius')); return; }
    const p = P(), id = p.nextId('f'), name = nextName('arc');
    const zAt = (fid, T) => { const f = find(fid); const q = f && nearestOnFeature(f, T.x, T.y); return q && Number.isFinite(q.z) ? q.z : groundAt(T.x, T.y) ?? 0; };
    const apts = [{ ...r.arc.pts[0], z: zAt(fj.a.id, r.arc.T1) }, { ...r.arc.pts[1], z: zAt(fj.b.id, r.arc.T2) }];
    lsSet(FL_R, frIn.value.trim()); lsSet(FL_T, ftrim.value);
    if (p.state.display?.construction === false) p.setDisplay('construction', true);
    p.change(t('dw.undo.fillet'), (s) => {
      const L = (s.features ||= []);
      L.push({ id, name, pts: apts, closed: false, use: 'off', construction: true, shape: 'arc', daylight: false, cut: FEATURE_DEFAULTS(U()).cut, fill: FEATURE_DEFAULTS(U()).fill });
      for (const e of r.edits) { const g = L.find((x) => x.id === e.id); if (g) g.pts = e.pts; }
    });
    ctx.select({ kind: 'feature', id });
    ctx.say(t('dw.fl.done', { name, r: fixed(r.R, 2), u: unitName(), n: r.edits.length }));
    fj = null; closeFilletPanel(); ctx.redraw?.();
  }
  function openFilletPanel() {
    closeFilletPanel();
    frIn = numField(t('dw.fl.r'), { 'data-dw-fl-r': '' }, lsGet(FL_R, U() === 'm' ? '3' : '10'));
    ftrim = el('select', { className: 'cv-select', 'data-dw-fl-trim': '', 'aria-label': t('dw.fl.trim') }, el('option', { value: 'none' }, t('dw.fl.trim.none')), el('option', { value: 'both' }, t('dw.fl.trim.both')), el('option', { value: 'first' }, t('dw.fl.trim.first')));
    const saved = lsGet(FL_T, 'none'); ftrim.value = ['none', 'both', 'first'].includes(saved) ? saved : 'none';
    fnote = el('p', { className: 'cv-note', 'data-dw-fl-note': '', 'aria-live': 'polite' }, '');
    frIn.addEventListener('input', filletCompute); ftrim.addEventListener('change', filletCompute);
    frIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); filletApply(); } });
    const body = [rowOf(t('dw.fl.r'), frIn, el('span', { className: 'cv-unit' }, unitName())), rowOf(t('dw.fl.trim'), ftrim), fnote];
    const foot = [el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-dw-fl-apply': '', onclick: () => filletApply() }, t('dw.fl.apply')),
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-dw-fl-cancel': '', onclick: () => { fj = null; closeFilletPanel(); ctx.say(t('dw.fl.cancelled')); ctx.redraw?.(); } }, t('dw.fl.cancel'))];
    ({ d: fdlg, f: ffp } = panelShell('cc-civil-fl-panel', 'cv-dw-fl-h', t('dw.cmd.fillet'), body, foot, 'data-dw-fl-panel'));
    filletCompute();
    frIn.focus(); frIn.select?.();
  }
  function closeFilletPanel() {
    if (!fdlg) return;
    ffp?.destroy(); ffp = null; fdlg.remove(); fdlg = null; fprev = null;
    ctx.redraw?.(); ctx.refocus?.();
  }

  return { command, ownsTool, click, finish: finishDraft, preview, hints, updateTools, syncBar, bar: makeBar, COMMANDS, cancel: () => { cancelJob(); fj = null; closeAllPanels(); } };
}
