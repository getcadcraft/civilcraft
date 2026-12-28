/* SPDX-License-Identifier: Apache-2.0 */
/**
 * numpad-boot.js — loads the number pad (numpad.js) on first need: at once where the page has a touch screen, else on the first
 * finger or pen. It also keeps the setting "Number pad on touch" (a select[data-cc-numpad]; localStorage cc-numpad).
 */
export function bootNumpad({ doc = document, win = window } = {}) {
  const pick = doc.querySelector('select[data-cc-numpad]');
  if (pick) {
    try { pick.value = win.localStorage.getItem('cc-numpad') || 'auto'; } catch { /* private mode */ }
    if (!pick.value) pick.value = 'auto';
    pick.addEventListener('change', () => {
      try { win.localStorage.setItem('cc-numpad', pick.value); win.sessionStorage.removeItem('cc-numpad-kbd'); } catch { /* private mode */ }
    });
  }
  let asked = false;
  const load = (first) => {
    if (asked) return;
    asked = true;
    win.removeEventListener('pointerdown', onDown, true);
    import('./numpad.js').then((m) => m.mountNumpad({ first })).catch(() => { asked = false; });   // offline without the file: no pad
  };
  const onDown = (e) => { if (e.pointerType === 'touch' || e.pointerType === 'pen') load(e.composedPath()[0]); };
  win.addEventListener('pointerdown', onDown, true);
  if (win.matchMedia?.('(any-pointer: coarse)').matches) load(null);   // i18n-ignore (a media query)
}
