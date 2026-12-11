/* SPDX-License-Identifier: Apache-2.0 */
/**
 * station-offset-ui.js — Station and offset input (0.13.1, s-2578): a switch that opens a small panel with the active alignment and Station and Offset boxes.
 * While it is on, any command that waits for a point (a survey point, feature line, pad, parcel, alignment, ramp, building mass, fence, parking lot, or a
 * Pick button) can take the typed station and offset in place of a click on the plan: the panel hands the plan point to the command exactly as a click would,
 * so there is one way each command gets a point. The numbers are station-offset.js (bin/test-civilcraft-surface-1209.mjs).
 *
 *   createStationOffset(ctx) → { command(c) → handled, isOn(), updateTools(), overlay(c2d, toScreen, C), open(), close(), last(point) }
 *   ctx = { root, el, project: () => Project, units, say, selection(), armPick(label, cb, extra), tol(), feed(point) → bool (the command took it), redraw(),
 *           planEl, relayout, refocus, lastPoint() → { x, y } | null, tool: () => tool }
 *
 * Command `station-offset` (typed STAOFFSETINPUT, a switch: pressed = on). Panel `[data-so-panel]`: alignment `[data-so-al]` (a list) and Pick `[data-so-pick]`,
 * Station `[data-so-sta]`, Offset `[data-so-off]` (right of the line is +, "L 3" is 3 to the left), "Use point" `[data-so-go]` (Enter in either box does it),
 * and, folded, Bearing `[data-so-brg]` + Distance `[data-so-dist]` from the last point with "Next point" `[data-so-next]` (the last point is the one just
 * entered or clicked). `[data-so-where]` reads the plan point the numbers make. Closing the panel turns it off.
 */
import { t } from './i18n.js';
import { fixed, formatStation, unitOf } from './units.js';
import { floatPanel } from './float-panel.js';
import { nearestAlignment } from './alignment-pick.js';
import * as SO from './station-offset.js';

export function createStationOffset(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let dlg = null, fp = null, off = null, heard = null, aid = null, staIn, offIn, brgIn, distIn, where, note, sel, preview = null, lastIn = null;
  const alist = () => P().state.alignments || [];
  const alOf = () => { const a = alist().find((x) => x.id === aid) || null; return a; };
  const built = () => { const a = alOf(); const al = a && P().alignment(a); return al?.ok ? al : null; };
  const U = () => unitOf(ctx.units());

  function setAlignment(id) {
    aid = id;
    if (sel && sel.value !== id) sel.value = id || '';
    refreshNote(); compute();
  }
  function refreshNote() {
    if (!note) return;
    const al = built();
    note.textContent = al ? t('so.range', { a: formatStation(al.start, ctx.units()), b: formatStation(al.end, ctx.units()) }) : alist().length ? t('so.bad') : t('so.none');
  }
  function compute() {
    preview = null;
    const al = built();
    if (where) where.textContent = '';
    if (!al || !staIn || !staIn.value.trim()) { ctx.redraw(); return null; }
    const sta = SO.readStation(staIn.value, ctx.units()), o = offIn.value.trim() === '' ? 0 : SO.readOffset(offIn.value);
    if (sta === null) { where.textContent = t('so.err.sta'); ctx.redraw(); return null; }
    if (o === null) { where.textContent = t('so.err.off'); ctx.redraw(); return null; }
    const r = SO.pointAt(al, sta, o);
    if (!r.ok) { where.textContent = t(r.why === 'range' ? 'so.err.range' : 'so.err.sta'); ctx.redraw(); return null; }
    preview = { x: r.x, y: r.y };
    where.textContent = t('so.where', { x: fixed(r.x, 3), y: fixed(r.y, 3) });
    ctx.redraw();
    return preview;
  }
  /** Hand a plan point to the command waiting for one. */
  function feedPoint(p, said) {
    if (ctx.feed(p)) { lastIn = { x: p.x, y: p.y }; ctx.say(said); return true; }
    ctx.say(t('so.nocmd'));
    return false;
  }
  function go() {
    const p = compute();
    if (!p) { if (!built()) ctx.say(t(alist().length ? 'so.bad' : 'so.none')); else ctx.say(where?.textContent || t('so.err.sta')); return; }
    const sta = SO.readStation(staIn.value, ctx.units()), o = offIn.value.trim() === '' ? 0 : SO.readOffset(offIn.value);
    if (feedPoint(p, t('so.used', { sta: formatStation(sta, ctx.units()), off: fixed(o, 2), x: fixed(p.x, 2), y: fixed(p.y, 2) }))) { staIn.select?.(); }
  }
  function next() {
    const from = ctx.lastPoint?.() || lastIn;
    if (!from) { ctx.say(t('so.next.nofrom')); return; }
    const r = SO.fromBearing(from, brgIn.value, distIn.value, ctx.units());
    if (!r.ok) { ctx.say(t('so.err.' + r.why)); return; }
    feedPoint({ x: r.x, y: r.y }, t('so.next.used', { x: fixed(r.x, 2), y: fixed(r.y, 2) }));
  }
  function pickAlignment() {
    if (!alist().length) { ctx.say(t('so.none')); return; }
    const arm = () => ctx.armPick(t('so.pick.prompt'), (pt) => {
      const hit = nearestAlignment(P(), pt.raw || pt, ctx.tol());
      if (!hit) { ctx.say(t('ap.pick.miss')); arm(); return; }
      setAlignment(hit.id); ctx.say(t('so.picked', { name: hit.name }));
    }, { cancel: () => {} });
    arm();
  }
  function fillList() {
    if (!sel) return;
    sel.replaceChildren(...alist().map((a) => el('option', { value: a.id }, a.name)));
    if (!alist().some((a) => a.id === aid)) aid = (ctx.selection?.()?.kind === 'alignment' && ctx.selection().id) || alist()[0]?.id || null;
    sel.value = aid || '';
    sel.disabled = !alist().length;
  }
  const field = (cls, d, label, ph) => { const i = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'aria-label': label, placeholder: ph, style: 'width:100%', ...d }); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } }); return i; };
  function open() {
    if (dlg) { fillList(); refreshNote(); return; }
    const hid = 'cv-so-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('so.close'), 'data-so-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    sel = el('select', { className: 'cv-select', 'data-so-al': '', 'aria-label': t('so.al') });
    sel.addEventListener('change', () => setAlignment(sel.value));
    staIn = field('', { 'data-so-sta': '', id: 'cv-so-sta' }, t('so.sta'), t('so.sta.ph'));
    offIn = field('', { 'data-so-off': '', id: 'cv-so-off' }, t('so.off'), t('so.off.ph'));
    brgIn = field('', { 'data-so-brg': '', id: 'cv-so-brg' }, t('so.brg'), t('so.brg.ph'));
    distIn = field('', { 'data-so-dist': '', id: 'cv-so-dist' }, t('so.dist'), t('so.dist.ph'));
    for (const i of [staIn, offIn]) { i.addEventListener('input', compute); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); }
    for (const i of [brgIn, distIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } });
    where = el('p', { className: 'cv-note', 'data-so-where': '', 'aria-live': 'polite' }, '');
    note = el('p', { className: 'cv-note', 'data-so-range': '' }, '');
    const lab = (i, text) => el('label', { className: 'cv-curvebar-r', for: i.id, style: 'display:grid;gap:.2rem' }, el('span', {}, text), i);
    const brg = el('details', { className: 'cv-tn', 'data-so-more': '' },
      el('summary', { className: 'cv-tn-sum' }, t('so.more')),
      el('div', { className: 'cv-dlg-body', style: 'padding-top:.5rem' }, el('p', { className: 'cv-note' }, t('so.more.lede')), lab(brgIn, t('so.brg')), lab(distIn, t('so.dist')),
        el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-next': '', onclick: () => next() }, t('so.next')))));
    dlg = el('div', { className: 'cv-dialog cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-so-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(22rem,calc(100vw - 2rem));inset:9rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('so.title')), close),
        el('div', { className: 'cv-dlg-body', 'data-so-body': '' },
          el('p', { className: 'cv-note' }, t('so.lede')),
          el('div', { className: 'cv-curvebar-r', style: 'display:grid;gap:.2rem' }, el('span', {}, t('so.al')), el('div', { className: 'cv-actions' }, sel, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-pick': '', onclick: () => pickAlignment() }, el('i', { className: 'bi bi-cursor', 'aria-hidden': 'true' }), ' ', t('so.pick')))),
          note, lab(staIn, t('so.sta')), lab(offIn, t('so.off')), where,
          el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-go': '', onclick: () => go() }, t('so.go'))),
          brg)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    heard = P(); off = heard.on?.(() => { if (heard !== P()) { off?.(); heard = P(); off = heard.on?.(() => { fillList(); refreshNote(); compute(); }) || null; } fillList(); refreshNote(); compute(); }) || null;
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-so-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('so.dock.left'), right: t('so.dock.right'), float: t('so.dock.float') } });
    fillList(); refreshNote();
    ctx.say(t('so.on'));
    ctx.updateTools?.();
  }
  function shut() {
    if (!dlg) return;
    fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; preview = null;
    ctx.say(t('so.off.said')); ctx.refocus?.(); ctx.redraw(); ctx.updateTools?.();
  }
  function command(c) {
    if (c !== 'station-offset') return false;
    if (dlg) shut(); else { open(); staIn?.focus(); }
    return true;
  }
  function updateTools() {
    for (const b of ctx.root.querySelectorAll('[data-cmd="station-offset"]')) b.setAttribute(b.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(!!dlg));
  }
  function overlay(c2d, S, C) {
    if (!dlg || !preview) return;
    const q = S(preview.x, preview.y);
    c2d.save(); c2d.strokeStyle = C.orange; c2d.lineWidth = 2;
    c2d.beginPath(); c2d.arc(q.x, q.y, 8, 0, Math.PI * 2); c2d.moveTo(q.x - 12, q.y); c2d.lineTo(q.x + 12, q.y); c2d.moveTo(q.x, q.y - 12); c2d.lineTo(q.x, q.y + 12); c2d.stroke();
    c2d.restore();
  }
  return { command, isOn: () => !!dlg, updateTools, overlay, open, close: shut, last: (p) => { lastIn = p ? { x: p.x, y: p.y } : null; } };
}
