/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shape-pick-ui.js — choose a shape (a clip boundary's, a terrain template's) without scrolling a list of hundreds (0.15 FX.1071, request s-2670).
 * Three ways, one result: the list (the 0.13.2 long-list code in target-pick-ui.js: past 60 entries it fills when opened and has a filter box), the
 * crosshair Pick button (click the shape in the drawing; a miss asks again; Esc cancels and nothing changes), and a name typed in a field that
 * completes on the shapes' names, takes an exact name, and says when no shape has that name.
 *
 *   shapeField(ctx, { options: [{ v, label, name }], value, aria, key, hit(v, w) → area | null, onChoose(v), noneLabel })  → { node, select }
 *     ctx = { el, say(text), armPick?, tol? }; v = the stored value ('pad:p3'); name = the bare name the person types; hit = does the click w = { x, y } lie inside
 *     that shape (the area to compare: the smallest shape under the click wins; null = outside). Without armPick (a host that cannot pick) there is no Pick button.
 *   matchName(options, text) → { exact: [option], partial: [option] }     pure (Node tests)
 */
import { t } from './i18n.js';
import { lazyList, crosshairButton } from './target-pick-ui.js';

/** A miss said in the panel survives the redraw the pick's prompt may cause (kept by the control's key until a shape is chosen or a name typed). */
const MISS = new Map();
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export function matchName(options, text) {
  const q = norm(text);
  if (!q) return { exact: [], partial: [] };
  const exact = options.filter((o) => norm(o.name) === q || norm(o.label) === q);
  const partial = options.filter((o) => !exact.includes(o) && (norm(o.name).includes(q) || norm(o.label).includes(q)));
  return { exact, partial };
}
export const SUGGEST_MAX = 8;

export function shapeField(ctx, { options, value, aria, key, hit, onChoose, noneLabel }) {
  const { el } = ctx;
  const rows = [['', noneLabel || t('sp.choose')], ...options.map((o) => [o.v, o.label])];
  const L = lazyList(ctx, { rows, value: value || '', attrs: { 'aria-label': aria, 'data-sp-list': key }, label: aria });
  L.select.addEventListener('change', () => { if (L.select.value && L.select.value !== '__more') onChoose(L.select.value); else L.select.value = value || ''; });   // the "choose" line is not a choice
  // one control: the list (shows the chosen name) at the full width with Pick at its end; the typed name below also narrows a long list (no separate filter box)
  const flt = L.node.querySelector?.('[data-tg-filter]') || null;
  const note = el('p', { className: 'cv-note', role: 'status', 'data-sp-note': key, hidden: true });
  const say = (text, bad) => { note.hidden = !text; note.textContent = text || ''; note.classList.toggle('is-error', !!bad); };
  if (MISS.has(key)) say(MISS.get(key), true);
  const parts = [L.select];
  if (ctx.armPick && ctx.tol && hit) {
    const arm = () => ctx.armPick(t('sp.pick.prompt'), (pt) => {
      const w = pt.raw && !Number.isFinite(pt.x) ? pt.raw : pt;
      let best = null;
      for (const o of options) { const a = hit(o.v, w); if (a !== null && a !== undefined && (!best || a < best.a)) best = { o, a }; }
      if (!best) { MISS.set(key, t('sp.pick.miss')); say(t('sp.pick.miss'), true); arm(); setTimeout(() => ctx.say(t('sp.pick.miss')), 0); return; }   // also in the panel itself, so it is read in every layout
      MISS.delete(key); ctx.say(t('sp.pick.took', { name: best.o.label }));
      onChoose(best.o.v);
    });   // Esc: the app ends the pick and says it was canceled; nothing was changed
    parts.push(crosshairButton(el, t('sp.pick.button'), arm, { 'data-sp-pick': key }));
  }
  const top = el('div', { className: 'cv-row cv-sp-row' }, ...parts);
  const typed = el('input', { type: 'text', className: 'cv-input cv-sp-name', placeholder: t('sp.name.ph'), 'aria-label': t('sp.type.of', { what: aria }), autocomplete: 'off', 'data-sp-name': key });
  const sug = el('div', { className: 'cv-sp-sug', hidden: true, 'data-sp-sug': key });
  const showSug = () => {
    const m = matchName(options, typed.value);
    const list = [...m.exact, ...m.partial].slice(0, SUGGEST_MAX);
    sug.replaceChildren(...list.map((o) => { const b = el('button', { type: 'button', className: 'cv-linkbtn', 'data-sp-sug-item': o.v }, o.label); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => { say(''); onChoose(o.v); }); return b; }));
    sug.hidden = !list.length || !typed.value.trim();
  };
  const take = () => {
    const q = typed.value.trim();
    if (!q) { say(''); return; }
    const m = matchName(options, q);
    if (m.exact.length === 1) { say(''); sug.hidden = true; onChoose(m.exact[0].v); return; }
    if (m.exact.length > 1) { say(t('sp.type.many', { name: q, n: m.exact.length }), true); showSug(); return; }
    say(t('sp.type.none', { name: q }), true);   // nothing changes
  };
  typed.addEventListener('keydown', (e) => e.stopPropagation());   // Enter commits the field (its change event), the app's keys stay out of it
  typed.addEventListener('input', () => { MISS.delete(key); say(''); showSug(); if (flt) { flt.value = typed.value; flt.dispatchEvent(new Event('input')); } });
  typed.addEventListener('change', take);
  return { node: el('div', { className: 'cv-sp', 'data-sp': key }, top, typed, sug, note), select: L.select };
}
