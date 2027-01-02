/* SPDX-License-Identifier: Apache-2.0 */
/**
 * design-points-ui.js — the Design point tool (0.12 CV.7). The rules and numbers are design-points.js (bin/test-civilcraft-cvpoints.mjs); this is
 * the plan side: the tool's bar, the click, and how design points are drawn.
 *
 *   createDesignPoints(ctx) → { bar(), syncBar(), command(c) → handled, ownsTool(tool), click(h, w), overlay(c2d, toScreen, C, font, bounds), hints }
 *   ctx = { root, el, project: () => Project, units, say, setTool(t), tool: () => current tool, ground(x, y) → z | null, select(number), redraw(),
 *           focusPlan() }
 *
 * Surface › More › Design point (command `design-point`, typed DESIGNPOINT; a checkable tool): each click on the plan places a design point at the
 * place the snap finds (a survey or design point, a feature-line vertex or edge, a pad or alignment corner), else where you clicked (Alt = no snap).
 * Its elevation is the typed Elevation `[data-dp-z]`; empty = the snap's own (a feature line's elevation there, a point's) else the existing ground's;
 * none when there is no ground. Number `[data-dp-n]`: empty = the next free number (inside the design range `[data-dp-from]` – `[data-dp-to]` when
 * one is set, else the next point number); Description `[data-dp-d]`. Each click is one undo step. The bar sits over the plan (`[data-dp-bar]`).
 * Design points are drawn on the plan as a diamond with their number, elevation and description (screen only; they are also in the survey point
 * layer the exports write).
 */

import { t } from './i18n.js';
import { fixed, unitOf, readCommas } from './units.js';
import { addDesignPoint, designPoints, cleanRange } from './design-points.js';

export function createDesignPoints(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const TOOL = 'design-point';
  const hints = { [TOOL]: 'dp.hint' };
  let bar = null, zIn, dIn, nIn, fromIn, toIn, rangeNote;

  function bar_() {
    if (bar) return bar;
    const inp = (attrs, label, w) => el('input', { type: 'text', className: 'cv-input', autocomplete: 'off', 'aria-label': label, style: 'width:' + w, ...attrs });
    zIn = inp({ id: 'cv-dp-z', 'data-dp-z': '', inputMode: 'decimal', placeholder: t('dp.z.ph') }, t('dp.z'), '6.5rem');
    dIn = inp({ id: 'cv-dp-d', 'data-dp-d': '', maxLength: 200, placeholder: t('dp.d.ph') }, t('dp.d'), '9rem');
    nIn = inp({ id: 'cv-dp-n', 'data-dp-n': '', placeholder: t('dp.n.ph') }, t('dp.n'), '6rem');
    fromIn = inp({ id: 'cv-dp-from', 'data-dp-from': '', inputMode: 'numeric', placeholder: t('dp.from.ph') }, t('dp.from'), '5rem');
    toIn = inp({ id: 'cv-dp-to', 'data-dp-to': '', inputMode: 'numeric', placeholder: t('dp.to.ph') }, t('dp.to'), '5rem');
    rangeNote = el('span', { className: 'cv-note', 'data-dp-range-note': '' }, '');
    const setRange = () => {
      const f = fromIn.value.trim(), tt = toIn.value.trim();
      const r = f === '' ? null : cleanRange({ from: f, to: tt });
      const whole = [f, tt].every((s) => /^\d*$/.test(readCommas(s)));
      if (f !== '' && (!r || !whole)) { rangeNote.textContent = t('dp.range.bad'); return; }
      const cur = P().state.designRange || null;
      if (JSON.stringify(cur) === JSON.stringify(r)) { syncRange(); return; }
      P().change(t('dp.undo.range'), (s) => { if (r) s.designRange = r; else delete s.designRange; });
      syncRange();
      ctx.say(r ? t('dp.range.set', { from: r.from, to: r.to === null ? '…' : r.to }) : t('dp.range.off'));
    };
    fromIn.addEventListener('change', setRange); toIn.addEventListener('change', setRange);
    for (const i of [zIn, dIn, nIn, fromIn, toIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.blur(); ctx.focusPlan?.(); } });
    const lab = (i, text) => el('label', { className: 'cv-curvebar-r', for: i.id }, el('span', {}, text), i);
    bar = el('div', { className: 'cv-curvebar cv-dpbar', 'data-dp-bar': '', role: 'group', 'aria-label': t('dp.bar') },
      lab(zIn, t('dp.z')), lab(dIn, t('dp.d')), lab(nIn, t('dp.n')),
      el('span', { className: 'cv-curvebar-r' }, el('span', {}, t('dp.range')), fromIn, el('span', {}, '–'), toIn), rangeNote);
    bar.hidden = true;
    return bar;
  }
  function syncRange() {
    if (!bar) return;
    const r = P().state.designRange || null;
    if (document.activeElement !== fromIn) fromIn.value = r ? String(r.from) : '';
    if (document.activeElement !== toIn) toIn.value = r && r.to !== null ? String(r.to) : '';
    rangeNote.textContent = r ? t('dp.range.on') : '';
  }
  function syncBar() {
    if (!bar) return;
    const on = ctx.tool() === TOOL;
    if (bar.hidden === on) bar.hidden = !on;
    if (on) syncRange();
  }

  /** A click: `h` = the snap { x, y, z?, kind } or null, `w` = the plan place of the click. */
  function click(h, w) {
    const at = h ? { x: h.x, y: h.y, z: h.z } : { x: w.x, y: w.y, z: undefined };
    let z = zIn.value.trim(), from = '';
    if (Number.isFinite(w?.z)) z = w.z;   // 0.15 FX.1073: Civil input's typed elevation beats the box and the ground
    else if (z === '') {
      if (Number.isFinite(at.z)) { z = at.z; from = h.kind === 'point' ? 'point' : 'snap'; }
      else { const g = ctx.ground(at.x, at.y); if (Number.isFinite(g)) { z = g; from = 'ground'; } else z = ''; }
    }
    const r = addDesignPoint(P(), { x: at.x, y: at.y, z, d: dIn.value, n: nIn.value });
    if (!r.ok) { ctx.say(r.message); return false; }
    nIn.value = '';
    ctx.select?.(r.point.n);
    ctx.say(t(r.point.z === null ? 'dp.placed.noz' : from ? 'dp.placed.' + from : 'dp.placed', { n: r.point.n, z: r.point.z === null ? '' : fixed(r.point.z, 2), u: unitOf(ctx.units()).short }));
    ctx.redraw?.();
    return true;
  }

  function command(c) {
    if (c !== TOOL) return false;
    ctx.setTool(ctx.tool() === TOOL ? 'select' : TOOL);
    return true;
  }

  /** Design points on the plan: a diamond, and the number, elevation and description beside it. */
  function overlay(c2d, toScreen, C, font, vb) {
    const list = designPoints(P());
    if (!list.length) return;
    c2d.save();
    c2d.font = '600 11px ' + font; c2d.textBaseline = 'middle'; c2d.textAlign = 'left';
    c2d.lineWidth = 1.75;
    let drawn = 0;
    for (const p of list) {
      if (vb && (p.x < vb.minX || p.x > vb.maxX || p.y < vb.minY || p.y > vb.maxY)) continue;
      if (++drawn > 3000) break;
      const q = toScreen(p.x, p.y), r = 6;
      c2d.fillStyle = C.bg; c2d.strokeStyle = C.red || C.orange || C.action;
      c2d.beginPath(); c2d.moveTo(q.x, q.y - r); c2d.lineTo(q.x + r, q.y); c2d.lineTo(q.x, q.y + r); c2d.lineTo(q.x - r, q.y); c2d.closePath(); c2d.fill(); c2d.stroke();
      c2d.beginPath(); c2d.arc(q.x, q.y, 1.4, 0, Math.PI * 2); c2d.fillStyle = c2d.strokeStyle; c2d.fill();
      const txt = String(p.n) + (p.z === null ? '' : '  ' + fixed(p.z, 2)) + (p.d ? '  ' + p.d : ''), w = c2d.measureText(txt).width;
      c2d.fillStyle = C.bg; c2d.globalAlpha = 0.8; c2d.fillRect(q.x + r + 2, q.y - 8, w + 6, 16); c2d.globalAlpha = 1;
      c2d.fillStyle = C.red || C.orange || C.ink; c2d.fillText(txt, q.x + r + 5, q.y);
    }
    c2d.restore();
  }

  return { bar: bar_, syncBar, command, ownsTool: (tl) => tl === TOOL, click, overlay, hints };
}
