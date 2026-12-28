/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-select.js — the current choice of an open dropdown is tinted in the app's color (owner 2026-12-26). The browser draws its own list
 * in its own highlight color; only "base-select" (Chrome and Edge) lets a page style it, and such a select sizes itself to the chosen
 * word. So a dropdown becomes one only while it is in use, holding the width it had. Other browsers and touch keep their own list.
 * The look: select.cc-pick in site.css.
 */
(() => {
  if (!window.CSS?.supports?.('appearance', 'base-select')) return;
  const OPENS = ['Enter', ' ', 'ArrowDown', 'ArrowUp'];
  function upgrade(e) {
    const s = e.target.closest?.('select');
    if (!s || s.multiple || s.size > 1 || s.disabled || s.classList.contains('cc-pick')) return;
    if (!s.closest('body.app-shell, [data-fin-zones]')) return;
    if (e.pointerType === 'touch' || (e.type === 'keydown' && !OPENS.includes(e.key))) return;
    const was = s.style.minWidth;
    s.style.minWidth = s.offsetWidth + 'px';
    s.classList.add('cc-pick');
    const leave = (ev) => {
      if (ev.relatedTarget && s.contains(ev.relatedTarget)) return;   // focus moved into its own list
      s.removeEventListener('focusout', leave);
      s.classList.remove('cc-pick');
      s.style.minWidth = was;
    };
    s.addEventListener('focusout', leave);
  }
  addEventListener('pointerdown', upgrade, true);
  addEventListener('keydown', upgrade, true);
})();
