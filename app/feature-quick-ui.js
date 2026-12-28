/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-quick-ui.js — the two commands of feature-quick.js (0.17, s-3311): `fl-boundary` (Boundary from outside elements) and `fl-quickft`
 * (Quick feature template). Both are picked on the plan; one run = one undo step.
 *   createFeatureQuick(ctx) → { command(c) → handled, overlay(c2d, toScreen, C), close() }
 *   ctx = { root, el, project, units, say, selection, select, armPick, endPick, pickSource(w) → { kind, id } | null, addLines, exampleIn, redraw, planEl, relayout, refocus }
 */
import { t } from './i18n.js';
import { floatPanel } from './float-panel.js';
import { outsideBoundary, quickTemplate, elementName, elementPoints } from './feature-quick.js';
import { label } from './templates-ui.js';
import { fixed } from './units.js';

export function createFeatureQuick(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => (P().state.units === 'm' ? 'm' : 'ft');
  let picked = [], marks = [], dlg = null, fp = null, mode = null, tplId = null;

  // ------------------------------------------------------------------ the panel
  function panel(c, body) {
    close(true);
    const hid = 'cv-fq-h';
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('flt.close'), 'data-fq-close': '', onclick: () => stop() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fq-undo': '', onclick: () => P().undo() }, t('fg.undo'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx cv-flt', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-fq-panel': c, 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('flt.cmd.' + c)), x),
        el('div', { className: 'cv-dlg-body', 'data-fq-body': '' }, ...body), el('div', { className: 'cv-dlg-foot' }, undo)));
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); stop(); } else if (e.target.closest('button, input, select, a')) e.stopPropagation(); });
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-flt-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('fg.dock.left'), right: t('fg.dock.right'), float: t('fg.dock.float') } });
  }
  function close(keep = false) {
    if (!dlg) return;
    fp?.destroy(); fp = null; dlg.remove(); dlg = null;
    if (!keep) { marks = []; ctx.redraw?.(); ctx.refocus?.(); }
  }
  function stop() { if (mode) ctx.endPick?.(); mode = null; picked = []; close(); ctx.redraw?.(); }

  const pick = (w) => ctx.pickSource(w.raw || w);
  const arm = (label, cb, extra) => setTimeout(() => ctx.armPick(label, cb, extra), 0);

  // ------------------------------------------------------------------ Boundary from outside elements
  function startBoundary() {
    mode = 'bnd'; marks = [];
    const sel = ctx.selection?.();
    picked = sel && /^(feature|alignment|offalign)$/.test(sel.kind) && elementPoints(P(), sel.id).length ? [sel.id] : [];
    armBoundary();
  }
  function armBoundary() {
    const cancel = () => { mode = null; picked = []; ctx.redraw?.(); };
    arm(t('fq.bnd.pick', { n: picked.length }), (w) => {
      const h = pick(w);
      if (!h) ctx.say(t('fq.pick.none'));
      else { const i = picked.indexOf(h.id); if (i >= 0) picked.splice(i, 1); else picked.push(h.id); ctx.say(t(i >= 0 ? 'fq.bnd.removed' : 'fq.bnd.added', { name: elementName(P(), h.id), n: picked.length })); }
      ctx.redraw?.(); armBoundary();
    }, { enter: analyze, context: analyze, cancel });
  }
  function analyze() {
    ctx.endPick?.(); mode = null;
    if (!picked.length) { ctx.say(t('fq.bnd.none')); return; }
    const ids = [...picked], r = outsideBoundary(P(), ids), u = U();
    picked = []; ctx.redraw?.();
    const where = (q) => el('li', {}, t('fq.bnd.gap', { d: fixed(q.d, 2), u, x: fixed(q.x, 1), y: fixed(q.y, 1) }));
    const note = (key, list) => (list.length ? [el('p', { className: 'cv-note' }, t(key, { names: list.join(', ') }))] : []);
    const again = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fq-again': '', onclick: () => { close(true); mode = 'bnd'; picked = ids; armBoundary(); } }, t('fq.bnd.again'));
    if (r.status === 'ok') {
      const id = make(r.loop), said = t('fq.bnd.made', { name: elementName(P(), id), n: r.names.length });
      if (r.sticking.length) panel('fl-boundary', [el('p', { className: 'cv-note', 'data-fq-result': 'ok' }, said), ...note('fq.bnd.sticking', r.sticking)]);
      ctx.say(said);
      return;
    }
    marks = r.status === 'gaps' ? r.gaps : r.loose;
    if (r.status === 'gaps') {
      const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-fq-join': '', onclick: () => { const id = make(r.loop); close(); ctx.say(t('fq.bnd.made.gaps', { name: elementName(P(), id), n: r.gaps.length })); } }, t('fq.bnd.join', { n: r.gaps.length }));
      panel('fl-boundary', [el('p', { className: 'cv-note is-warn', role: 'alert', 'data-fq-result': 'gaps' }, t('fq.bnd.gaps', { n: r.gaps.length })), el('ul', { className: 'cv-plainlist', 'data-fq-gaps': '' }, ...r.gaps.map(where)), ...note('fq.bnd.sticking', r.sticking), el('div', { className: 'cv-actions' }, go, again)]);
      ctx.say(t('fq.bnd.gaps', { n: r.gaps.length }));
    } else {
      panel('fl-boundary', [el('p', { className: 'cv-note is-warn', role: 'alert', 'data-fq-result': 'open' }, t('fq.bnd.open')), ...(r.loose.length ? [el('ul', { className: 'cv-plainlist', 'data-fq-gaps': '' }, ...r.loose.map(where))] : []), ...note('fq.bnd.out', r.out), el('div', { className: 'cv-actions' }, again)]);
      ctx.say(t('fq.bnd.open'));
    }
    ctx.redraw?.();
  }
  /** The outline as a closed construction line: graded into nothing, usable as a group's boundary, a terrain's or surface's clip shape. */
  function make(loop) {
    const n = (P().state.features || []).filter((f) => f.construction && f.name.startsWith(t('fq.bnd.base'))).length + 1;
    const pts = loop.map((q) => ({ x: q.x, y: q.y, z: Number.isFinite(q.z) ? q.z : 0 }));
    return ctx.addLines(t('fq.bnd.undo'), [{ name: t('fq.bnd.base') + ' ' + n, pts, closed: true, use: 'off', construction: true }]);
  }

  // ------------------------------------------------------------------ Quick feature template
  const usable = () => (P().state.templates || []).filter((x) => x.kind === 'pavement' || x.kind === 'site');
  function defaultTemplate() {
    const ids = new Set(usable().map((x) => x.id)), last = [...(P().state.featureTemplates || [])].reverse().find((x) => ids.has(x.tpl));
    return (ids.has(tplId) && tplId) || last?.tpl || usable()[0]?.id || '';
  }
  function startQuick() {
    const s = P().state;
    if (!((s.features || []).length || (s.offsetAlignments || []).length || (s.curveReturns || []).length || (s.alignments || []).length)) { ctx.say(t('fq.need')); return; }
    mode = 'ft'; picked = []; marks = [];
    tplId = defaultTemplate();
    const sel = el('select', { className: 'cv-select', 'data-fq-tpl': '', 'aria-label': t('fq.tpl') }, ...usable().map((x) => el('option', { value: x.id, selected: x.id === tplId }, label(x.name))),
      ...(usable().length ? [] : [el('option', { value: '' }, t('fq.tpl.lanes'))]));
    sel.addEventListener('change', () => { tplId = sel.value; });
    panel('fl-quickft', [el('label', { className: 'cv-props' }, el('span', { className: 'k' }, t('fq.tpl')), sel), el('p', { className: 'cv-note' }, t('fq.ft.note'))]);
    armSource();
  }
  const cancelFt = () => { mode = null; picked = []; close(); };
  function armSource() {
    arm(t('fq.ft.source'), (w) => {
      const h = pick(w);
      if (!h) { ctx.say(t('fq.pick.none')); armSource(); return; }
      picked = [h.id]; ctx.redraw?.(); armControl(1);
    }, { cancel: cancelFt, context: () => { ctx.endPick?.(); cancelFt(); } });
  }
  function armControl(n) {
    const done = () => { ctx.endPick?.(); if (picked.length > 1) makeFt(); else cancelFt(); };
    arm(t(n === 1 ? 'fq.ft.first' : 'fq.ft.second'), (w) => {
      const h = pick(w);
      if (!h || picked.includes(h.id)) { ctx.say(t('fq.pick.none')); armControl(n); return; }
      picked.push(h.id); ctx.redraw?.();
      if (n === 1) armControl(2); else makeFt();
    }, { cancel: cancelFt, context: done, enter: done });
  }
  function makeFt() {
    const [src, ...ctl] = picked;
    mode = null; picked = [];
    let made = null, out = null;
    P().change(t('fq.ft.undo'), (st) => {
      let tid = tplId;
      tid ||= ctx.exampleIn(st, 'lanes');   // no template in the drawing yet: the example of two lanes is copied in, in the same undo step
      out = quickTemplate(P(), src, ctl, tid);
      if (!out.ft) return;
      const k = st.seq || 1; st.seq = k + 1; made = 'ft' + k;
      (st.featureTemplates ||= []).push({ ...out.ft, id: made, name: t('ft.named', { name: elementName(P(), src), n: (st.featureTemplates || []).filter((x) => x.line === src).length + 1 }) });
    });
    close();
    if (!made) { ctx.say(t('fq.err.' + (out?.problem || 'rig'), { names: (out?.names || []).join(', ') })); return; }
    ctx.select({ kind: /^f\d/.test(src) ? 'feature' : /^a\d/.test(src) ? 'alignment' : 'offalign', id: src });
    ctx.say(t('fq.ft.done', { name: elementName(P(), src), n: out.ranges.length }) + (out.noHit.length ? ' ' + t('fq.ft.missed', { names: out.noHit.join(', ') }) : ''));
  }

  // ------------------------------------------------------------------ on the plan
  function overlay(c2d, toScreen, C) {
    if (!picked.length && !marks.length) return;
    c2d.save(); c2d.strokeStyle = C.action; c2d.globalAlpha = 0.8; c2d.lineWidth = 3;
    for (const id of picked) { const L = elementPoints(P(), id); c2d.beginPath(); L.forEach((q, i) => { const s = toScreen(q.x, q.y); if (i) c2d.lineTo(s.x, s.y); else c2d.moveTo(s.x, s.y); }); c2d.stroke(); }
    c2d.lineWidth = 2;
    for (const m of marks) { const s = toScreen(m.x, m.y); c2d.beginPath(); c2d.arc(s.x, s.y, 9, 0, Math.PI * 2); c2d.stroke(); }
    c2d.restore();
  }
  function command(c) {
    if (c !== 'fl-boundary' && c !== 'fl-quickft') return false;
    stop();
    if (c === 'fl-boundary') startBoundary(); else startQuick();
    return true;
  }
  return { command, overlay, close: () => stop() };
}
