/* SPDX-License-Identifier: Apache-2.0 */
/**
 * coord-grid-ui.js — the coordinate grid in the app: the Coordinate grid dialog, the Show list's checkbox and the scene items (so
 * the plan, the PDF plot and DWG/DXF have it). The record and the layout are coord-grid.js's. Every change is one undo step.
 *
 *   createCoordGrid(ctx) → { command(c), open(), sceneItems(mm), plotBox(extents, mmPerUnit), sync() }
 *   ctx = { root, el, project: () => Project, units, say, refocus, extents: () => box of the drawing without tables, check: input }
 */

import { t } from './i18n.js';
import { num } from './ui-util.js';
import { unitOf } from './units.js';
import { MAX_LINES, cleanGrid, cleanWindow, coverBox, spacingOf, autoSpacing, counts, minSpacing, gridItems, labelBox, decimalsOf } from './coord-grid.js';

const label = (axis, v) => (axis === 'n' ? t('cg.label.n', { v }) : t('cg.label.e', { v }));

export function createCoordGrid(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const grid = () => cleanGrid(P().state.coordGrid);
  const box = (g) => coverBox(g, g.cover === 'window' ? null : ctx.extents());
  const short = () => unitOf(ctx.units()).short;
  const tooMany = (b) => t('cg.many', { max: num(MAX_LINES), min: minSpacing(b) + ' ' + short() });

  function sceneItems(mm) {
    const g = grid();
    if (!g.show) return [];
    const b = box(g);
    return b ? gridItems(g, b, 1 / mm, label).items : [];
  }
  /** The extents a plot or export needs so that the labels are on the sheet. */
  function plotBox(extents, mmPerUnit) {
    const g = grid();
    if (!g.show || !extents) return extents;
    const b = coverBox(g, extents);
    if (!b) return extents;
    const s = spacingOf(g, b), n = counts(b, s);
    if (n.nE > MAX_LINES || n.nN > MAX_LINES) return extents;
    const l = labelBox(g, b, 1 / mmPerUnit);
    return { minX: Math.min(extents.minX, l.minX), minY: Math.min(extents.minY, l.minY), maxX: Math.max(extents.maxX, l.maxX), maxY: Math.max(extents.maxY, l.maxY) };
  }

  /** What to say when a shown grid draws nothing. */
  function problem(g) {
    const b = box(g);
    if (!b) return t('cg.empty');
    const n = counts(b, spacingOf(g, b));
    if (n.nE > MAX_LINES || n.nN > MAX_LINES) return tooMany(b);
    return n.nE || n.nN ? null : t('cg.none');
  }
  function apply(next) {
    const rec = cleanGrid(next);
    if (JSON.stringify(rec) === JSON.stringify(grid())) return;
    P().change(t('cg.undo'), (st) => { st.coordGrid = rec; });
  }
  function setShow(on) {
    apply({ ...grid(), show: !!on });
    const why = on ? problem(grid()) : null;
    if (why) ctx.say(why);
  }

  function open() {
    const g = grid(), ext = ctx.extents(), id = 'cv-cg';
    const radio = (name, value, text, checked) => {
      const i = el('input', { type: 'radio', name: id + '-' + name, id: id + '-' + name + '-' + value, value, checked, ['data-cg-' + name]: value });
      return el('div', { className: 'cv-check' }, i, ' ', el('label', { for: i.id }, text));
    };
    const check = (key, text, checked) => {
      const i = el('input', { type: 'checkbox', id: id + '-' + key, checked, ['data-cg-' + key]: '' });
      return [el('div', { className: 'cv-check' }, i, ' ', el('label', { for: i.id }, text)), i];
    };
    const field = (key, text, value) => {
      const i = el('input', { type: 'text', inputMode: 'decimal', className: 'cv-input', id: id + '-' + key, value, ['data-cg-' + key]: '' });
      return [el('div', { className: 'cv-row' }, el('label', { for: i.id }, text), i), i];
    };
    const group = (legend, ...kids) => el('fieldset', { style: 'border:0;margin:0 0 .25rem;padding:0;min-width:0' }, el('legend', { className: 'cv-block-label', style: 'font-weight:500;padding:0;margin:.25rem 0' }, legend), ...kids);

    const [showRow, show] = check('show', t('cg.show'), g.show);
    const [autoRow, auto] = check('auto', t('cg.auto'), g.auto);
    const [spRow, spacing] = field('spacing', t('cg.spacing', { unit: short() }), '');
    const [mmRow, mm] = field('mm', t('cg.mm'), String(g.textMm));
    const w = g.window || (ext ? { minE: Math.floor(ext.minX), maxE: Math.ceil(ext.maxX), minN: Math.floor(ext.minY), maxN: Math.ceil(ext.maxY) } : null);
    const win = ['minN', 'maxN', 'minE', 'maxE'].map((k) => [k, ...field(k, t('cg.' + k.toLowerCase()), w ? String(w[k]) : '')]);
    const winBox = el('div', { 'data-cg-window': '' }, ...win.map((x) => x[1]));
    const err = el('p', { className: 'cv-note', style: 'color:var(--danger, #b3261e);font-weight:600', role: 'alert', 'data-cg-error': '' });
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('cg.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const go = el('button', { type: 'submit', className: 'btn-plot btn-sm-cc', 'data-cg-ok': '' }, t('cg.ok'));
    const form = el('form', { className: 'cv-dlg', noValidate: true },
      el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('cg.head')), closeBtn),
      el('div', { className: 'cv-dlg-body' }, showRow,
        group(t('cg.style'), radio('style', 'lines', t('cg.style.lines'), g.style === 'lines'), radio('style', 'crosses', t('cg.style.crosses'), g.style === 'crosses')),
        spRow, autoRow, mmRow,
        group(t('cg.labels'), radio('labels', 'ne', t('cg.labels.ne'), g.labels === 'ne'), radio('labels', 'bare', t('cg.labels.bare'), g.labels === 'bare')),
        group(t('cg.cover'), radio('cover', 'extents', t('cg.cover.extents'), g.cover === 'extents'), radio('cover', 'window', t('cg.cover.window'), g.cover === 'window'), winBox),
        err,
        el('p', { className: 'cv-note' }, t('cg.note'))),
      el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-cg-cancel': '', onclick: () => dlg.close() }, t('cg.cancel')), go));
    const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-h', 'data-cg-dialog': '' }, form);
    const picked = (name) => form.querySelector('input[name="' + id + '-' + name + '"]:checked')?.value;

    const typedWindow = () => cleanWindow(Object.fromEntries(win.map(([k, , i]) => [k, i.value.trim() === '' ? NaN : Number(i.value.trim())])));
    let typed = g.spacing;
    const refresh = () => {
      const isWin = picked('cover') === 'window';
      winBox.hidden = !isWin;
      const wn = isWin ? typedWindow() : null, b = isWin ? wn && coverBox({ cover: 'window', window: wn }) : ext;
      spacing.disabled = auto.checked;
      spacing.value = auto.checked ? (b ? String(autoSpacing(b)) : '') : (typed === null ? '' : String(typed));
    };
    spacing.addEventListener('input', () => { const v = Number(spacing.value.trim()); typed = spacing.value.trim() !== '' && Number.isFinite(v) ? v : null; });
    auto.addEventListener('change', () => { if (!auto.checked && typed === null) typed = Number(spacing.value) || null; refresh(); if (!auto.checked) spacing.focus(); });
    form.addEventListener('change', (e) => { if (e.target.type === 'radio' || e.target.closest('[data-cg-window]')) refresh(); });
    const bad = (input, words) => { err.textContent = words; input?.setAttribute('aria-invalid', 'true'); input?.focus(); };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      err.textContent = '';
      for (const i of form.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
      const cover = picked('cover'), wn = typedWindow();
      if (cover === 'window' && !wn) return bad(win[0][2], t('cg.window.bad'));
      const textMm = Number(mm.value.trim());
      if (!(textMm >= 0.5 && textMm <= 20)) return bad(mm, t('cg.mm.bad'));
      const sp = Number(spacing.value.trim());
      if (!auto.checked && !(spacing.value.trim() !== '' && sp >= 1e-4 && sp < 1e9)) return bad(spacing, t('cg.spacing.bad'));
      const next = cleanGrid({ show: show.checked, style: picked('style'), auto: auto.checked, spacing: auto.checked ? typed : sp, textMm, labels: picked('labels'), cover, window: wn || g.window });
      const b = cover === 'window' ? coverBox(next) : ext;
      if (b) {
        const n = counts(b, spacingOf(next, b));
        if (n.nE > MAX_LINES || n.nN > MAX_LINES) return bad(spacing, tooMany(b));
      }
      apply(next);
      dlg.close();
      const why = next.show ? problem(next) : null;
      if (why) ctx.say(why);
      else if (next.show) { const bb = box(next); if (bb) { const s = spacingOf(next, bb); ctx.say(t('cg.done', { s: s.toFixed(decimalsOf(s)) + ' ' + short() })); } }
    });
    closeBtn.onclick = () => dlg.close();
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    refresh();
    dlg.showModal();
    show.focus();
  }

  function command(c) {
    if (c !== 'coord-grid') return false;
    open();
    return true;
  }
  ctx.check?.addEventListener('change', () => setShow(ctx.check.checked));
  const sync = () => { if (ctx.check) ctx.check.checked = grid().show; };

  return { command, open, sceneItems, plotBox, sync };
}
