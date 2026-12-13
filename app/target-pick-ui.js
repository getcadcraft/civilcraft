/* SPDX-License-Identifier: Apache-2.0 */
/**
 * target-pick-ui.js — the Pick button beside a corridor target's list (0.13.2, suggestion #2598). Same button as the station boxes' (station-box.js):
 * press it, click a line in the drawing, and that line becomes the target. A click that finds nothing asks again; Esc cancels (the app says so) and nothing changes.
 *
 *   targetPickButton(ctx, { what, kinds, onPick(rec), label }) → button | null
 *     ctx = { el, project() → Project, say(text), armPick(label, cb, extra), tol() → world tolerance of a click }; null when the host cannot pick.
 *     rec = { from: { kind, id }, name, what } (target-lines.js targetNear); kinds = which objects can be hit (default: feature lines, alignments, offset alignments).
 *     What is said and shown comes from the app's own words (pick.tg.*).
 */
import { t } from './i18n.js';
import { targetNear } from './target-lines.js';

export function targetPickButton(ctx, { what, kinds, onPick }) {
  if (!ctx?.armPick || !ctx.tol) return null;
  const { el } = ctx, text = t('pick.tg.button', { what });
  const arm = () => ctx.armPick(t('pick.tg.what', { what }), (pt) => {
    const w = pt.raw && !Number.isFinite(pt.x) ? pt.raw : pt;
    const hit = targetNear(ctx.project(), w, ctx.tol(), kinds ? { kinds } : undefined);
    if (!hit) { arm(); ctx.say(t('pick.tg.none')); return; }
    ctx.say(t('pick.tg.took', { name: hit.name || hit.from.id, kind: t('pick.tg.k.' + hit.what) }));
    onPick(hit);
  });   // Esc: the app ends the pick and says it was canceled; nothing was changed
  return crosshairButton(el, text, arm, { 'data-tg-pick': '' });
}
/** The crosshair Pick button every Pick uses (0.15 FX.1071: the clip boundary's and terrain template's shape pick is the same button). */
export function crosshairButton(el, text, onclick, attrs = {}) {
  const b = el('button', { type: 'button', className: 'cv-x btn-icon-cc cv-sta-pick', ...attrs, 'aria-label': text, 'data-bs-toggle': 'tooltip', 'data-bs-title': text }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }));
  b.addEventListener('click', onclick);
  return b;
}

/**
 * A long list that costs nothing until it is used (0.13.2 #2598: a project with thousands of feature lines made every redraw of the Corridors panel build
 * every option of every target list: 18 lists x 2,000 lines = 36,000 options, 4 seconds).
 *   lazyList(ctx, { rows: [[value, label]…] (the first is "none"), value, attrs, label }) → { node, select }
 *   Up to LAZY_AT rows the select is complete at once. Past that it holds "none" and the current choice only, and fills with the full list when the person
 *   focuses or presses it; a small filter box beside it narrows the list as you type (at most MAX_SHOWN entries shown, and it says how many more).
 */
export const LAZY_AT = 60, MAX_SHOWN = 300;
export function lazyList({ el }, { rows, value, attrs = {}, label }) {
  const select = el('select', { className: 'cv-select', ...attrs });
  const paint = (list, more = 0) => {
    const kids = list.map(([v, l]) => el('option', { value: v, selected: v === value }, l));
    if (more > 0) kids.push(el('option', { value: '__more', disabled: true }, t('tg.filter.more', { n: more })));
    select.replaceChildren(...kids);
    select.value = list.some(([v]) => v === value) ? value : '';
  };
  const head = rows.filter(([v], i) => i === 0 || v === value);
  if (rows.length <= LAZY_AT) { paint(rows); return { node: select, select }; }
  paint(head);
  let full = false;
  const fill = () => { if (full) return; full = true; paint(rows); };
  for (const ev of ['pointerdown', 'focus', 'keydown']) select.addEventListener(ev, fill);
  const filter = el('input', { type: 'text', className: 'cv-input cv-tg-filter', placeholder: t('tg.filter'), 'aria-label': label ? t('tg.filter.of', { what: label }) : t('tg.filter'), autocomplete: 'off', 'data-tg-filter': '' });
  filter.addEventListener('keydown', (e) => e.stopPropagation());
  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    full = true;
    if (!q) { paint(rows); return; }
    const hit = rows.filter(([v, l], i) => i > 0 && v !== value && l.toLowerCase().includes(q));
    paint([...head, ...hit.slice(0, MAX_SHOWN)], Math.max(0, hit.length - MAX_SHOWN));
  });
  return { node: el('span', { className: 'cv-tg-list' }, filter, select), select };
}
