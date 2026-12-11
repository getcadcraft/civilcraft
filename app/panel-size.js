/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel-size.js — the Profile and Cross sections panels at the bottom of the plan can be made larger (0.13 FX.846, s-2488).
 *   mountPanelSize({ panel, closeBtn, key, say }) adds to one bottom panel:
 *     · a Make larger / Restore size button in the panel's bar (data-panel-max): the panel fills the drawing area over the plan;
 *       Esc or the button restores it (a profile pick waiting for a click takes the first Esc, as before);
 *     · a splitter on the panel's top edge (data-panel-split, role separator): drag it, or Up / Down arrows (Home = smaller, End = larger,
 *       double click = the usual size); the height is a share of the drawing area, kept per panel in localStorage (cc-cv-panel:<key>).
 *   The panel's own canvas follows its box (the views watch their parent), nothing else is measured here. No DOM outside the panel is touched.
 */
import { t } from './i18n.js';
import { el } from './ui-util.js';

const MIN = 0.12, MAX = 0.85, DEFAULT = null;   // a share of the stage's height; null = the stylesheet's size

export function clampShare(v) { return Number.isFinite(v) ? Math.min(MAX, Math.max(MIN, v)) : null; }
export function readShare(raw) { const v = Number(raw); return raw === null || raw === '' || !Number.isFinite(v) ? DEFAULT : clampShare(v); }

export function mountPanelSize({ panel, closeBtn, key, say = () => {}, store = (() => { try { return window.localStorage; } catch { return null; } })() }) {
  if (!panel || panel.querySelector('[data-panel-split]')) return null;
  const bar = panel.querySelector('.cv-profile-bar'), stage = () => panel.parentElement;
  const sKey = 'cc-cv-panel:' + key;
  let share = readShare(store?.getItem(sKey) ?? null);
  const apply = () => { panel.style.flexBasis = share ? (share * 100).toFixed(2) + '%' : ''; panel.style.flexGrow = share ? '0' : ''; };
  const save = () => { try { if (share) store?.setItem(sKey, String(share)); else store?.removeItem(sKey); } catch { /* storage full or blocked: the size is not kept */ } };
  apply();

  // the splitter: the top edge of the panel
  const split = el('div', { className: 'cv-panel-split', role: 'separator', 'aria-orientation': 'horizontal', tabindex: '0', 'data-panel-split': key, title: t('cv.panel.resize'), 'aria-label': t('cv.panel.resize') });
  panel.prepend(split);
  const current = () => { const h = stage()?.clientHeight || 1; return panel.getBoundingClientRect().height / h; };
  const setShare = (v, keep = true) => { share = v === null ? null : clampShare(v); apply(); if (keep) save(); };
  let drag = null;
  split.addEventListener('pointerdown', (e) => { if (e.button !== 0 || panel.classList.contains('is-max')) return; drag = { id: e.pointerId }; split.setPointerCapture(e.pointerId); e.preventDefault(); split.focus({ preventScroll: true }); });
  split.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = stage().getBoundingClientRect(); if (!(r.height > 0)) return;
    setShare((r.bottom - e.clientY) / r.height, false);
  });
  const end = () => { if (drag) { drag = null; save(); } };
  split.addEventListener('pointerup', end); split.addEventListener('pointercancel', end);
  split.addEventListener('dblclick', () => { setShare(null); say(t('cv.panel.reset')); });
  split.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'Home' && k !== 'End') return;
    e.preventDefault(); e.stopPropagation();
    const now = share ?? current();
    setShare(k === 'ArrowUp' ? now + 0.05 : k === 'ArrowDown' ? now - 0.05 : k === 'Home' ? MIN : MAX);
  });

  // the Make larger button
  const icon = el('i', { className: 'bi bi-arrows-fullscreen', 'aria-hidden': 'true' });
  const btn = el('button', { type: 'button', className: 'cv-x', 'data-panel-max': key, 'aria-pressed': 'false' }, icon);
  const label = (max) => { const s = t(max ? 'cv.panel.restore' : 'cv.panel.max'); btn.title = s; btn.setAttribute('aria-label', s); icon.className = 'bi ' + (max ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'); };
  label(false);
  const setMax = (on) => {
    on = !!on && !panel.hidden;
    if (panel.classList.contains('is-max') === on) return;
    panel.classList.toggle('is-max', on); btn.setAttribute('aria-pressed', String(on)); label(on);
    split.hidden = on;
    say(t(on ? 'cv.panel.said.max' : 'cv.panel.said.restore'));
    if (!on) btn.blur?.();
  };
  btn.addEventListener('click', () => setMax(!panel.classList.contains('is-max')));
  (closeBtn && bar?.contains(closeBtn) ? closeBtn.before(btn) : bar?.append(btn));

  // Esc restores (bubbling, so a profile pick that takes Esc first keeps it); a closed panel is never left larger
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !panel.classList.contains('is-max')) return;
    let modal = null; try { modal = document.querySelector('dialog:modal'); } catch { modal = document.querySelector('dialog[open]'); }
    if (modal || e.target?.closest?.('.cv-menu-list, [role=menu]')) return;   // a dialog or an open menu takes the Esc first
    e.preventDefault(); setMax(false);
  });
  new MutationObserver(() => { if (panel.hidden && panel.classList.contains('is-max')) setMax(false); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  return { setMax, isMax: () => panel.classList.contains('is-max'), share: () => share, setShare, btn, split };
}
