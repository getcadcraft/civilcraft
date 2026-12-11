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
import { fixed } from './units.js';
import { flatten, FEATURE_DEFAULTS } from './featureline.js';
import { floatPanel } from './float-panel.js';
import { NEED, buildShape, previewPath, isDrawn, drawnShapes, moveShape, rotateShape, offsetShape, centreOf, toFeatureData, toPadPoints, toParcelPoints } from './drawing.js';

const KINDS = { 'dw-line': 'line', 'dw-polyline': 'polyline', 'dw-arc': 'arc', 'dw-circle': 'circle', 'dw-rect': 'rect' };
const RUN = ['dw-move', 'dw-copy', 'dw-rotate', 'dw-offset', 'dw-tofeature', 'dw-topad', 'dw-toparcel'];
export const COMMANDS = [...Object.keys(KINDS), ...RUN];

export function createDrawing(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), U = () => ctx.units();
  const feats = () => P().state.features || [];
  const find = (id) => feats().find((f) => f.id === id) || null;
  const hints = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 'dw.hint.' + KINDS[k]]));
  let job = null;                     // { c, id, step, base, ids } while a run command waits for a click
  let dlg = null, fp = null;

  const ownsTool = (tl) => !!KINDS[tl];
  const groundAt = (x, y) => { const z = ctx.ground?.(x, y); return Number.isFinite(z) ? z : null; };

  // ------------------------------------------------------------------ drawing
  function addShape(kind, built) {
    const p = P(), id = p.nextId('f');
    const n = feats().filter((f) => f.shape === kind).length + 1, name = t('dw.name.' + kind, { n });
    if (p.state.display?.construction === false) p.setDisplay('construction', true);   // a hidden drawing could not be seen or picked: show construction elements again
    p.change(t('dw.undo.draw.' + kind), (s) => {
      (s.features ||= []).push({ id, name, pts: built.pts, closed: built.closed, use: 'off', construction: true, shape: kind, daylight: false, cut: FEATURE_DEFAULTS(U()).cut, fill: FEATURE_DEFAULTS(U()).fill });
    });
    ctx.select({ kind: 'feature', id });
    return { id, name };
  }
  /** pts = the clicked places. Returns true when a shape was made (the tool stays on). */
  function finish(tool, pts, closed = false) {
    const kind = KINDS[tool];
    const r = buildShape(kind, pts, { closed, zAt: groundAt });
    if (r.problem) { ctx.say(t(r.problem)); return false; }
    const { name } = addShape(kind, r);
    ctx.say(t('dw.drawn.' + kind, { name, ...measure(kind, r) }));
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
  function click(tool, w, s, snapZ = null) {
    const kind = KINDS[tool], draft = ctx.draft();
    if (kind === 'polyline' && draft.length >= 3 && s) {   // the first vertex again closes the polyline
      const q = ctx.toScreen(draft[0].x, draft[0].y);
      if (Math.hypot(q.x - s.x, q.y - s.y) < 8) { const pts = draft.slice(); ctx.setDraft([]); if (!finish(tool, pts, true)) ctx.setDraft(pts); return true; }
    }
    draft.push({ x: w.x, y: w.y });
    const need = NEED[kind];
    if (need && draft.length >= need) { const pts = draft.slice(); ctx.setDraft([]); if (!finish(tool, pts)) ctx.setDraft(pts.slice(0, need - 1)); return true; }
    ctx.say(t('dw.click.' + kind, { n: draft.length }));
    return true;
  }
  /** Enter / double click / the touch Finish key: the polyline ends. */
  function finishDraft(tool, pts, closed) {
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
      const f = find(job.id);
      if (f) path(flatten(moveShape(f, cursor.x - job.base.x, cursor.y - job.base.y)));
    } else if (ownsTool(ctx.tool()) && draft.length) {
      const pts = previewPath(KINDS[ctx.tool()], draft, cursor);
      if (pts.length > 1) path(pts);
    }
    c2d.restore();
  }

  // ------------------------------------------------------------------ run commands
  const need = (c) => ({ 'dw-move': 'move', 'dw-copy': 'copy', 'dw-rotate': 'rotate', 'dw-offset': 'offset', 'dw-tofeature': 'tofeature', 'dw-topad': 'topad', 'dw-toparcel': 'toparcel' })[c];
  function start(c) {
    closePanel(); cancelJob();
    if (!drawnShapes(P().state).length) { ctx.say(t('dw.none')); return true; }
    const s = ctx.selection?.();
    if (s?.kind === 'feature' && isDrawn(find(s.id))) return run(c, s.id);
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
      applyMove(job.c === 'dw-copy', job.id, at.x - job.base.x, at.y - job.base.y);
      if (copying) { armPoint(); return; }   // copies go on until Enter or Esc
      job = null;
    }, { enter: copying ? () => { if (job) { ctx.endPick?.(); job = null; ctx.redraw?.(); } } : null, cancel: () => { job = null; ctx.redraw?.(); } });
  }
  function applyMove(copy, id, dx, dy) {
    const f = find(id);
    if (!f || (!dx && !dy)) { ctx.say(t('dw.same')); return null; }
    return commit(copy, f, moveShape(f, dx, dy), copy ? 'dw.undo.copy' : 'dw.undo.move', copy ? 'dw.copied' : 'dw.moved', { dx: fixed(dx, 3), dy: fixed(dy, 3) });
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
    dlg = el('div', { className: 'cv-dialog cv-gisv cv-tnx cv-dw', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-dw-panel': c, 'data-popfit': 'off', open: '' },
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
    if (KINDS[c]) { ctx.setTool(ctx.tool() === c ? 'select' : c); return true; }
    if (RUN.includes(c)) { if (ctx.tool() !== 'select') ctx.setTool('select'); return start(c); }
    return false;
  }
  function updateTools() { /* the tool buttons' pressed state is set by civilcraft.js updateTools from ST.tool */ }

  return { command, ownsTool, click, finish: finishDraft, preview, hints, updateTools, COMMANDS, cancel: () => { cancelJob(); closePanel(); } };
}
