/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-crosshair.js — the full-screen crosshair in every app (0.8 D8.14; Discord tangentsoft 2026-10-30, owner: "allow the
 * fullscreen crosshairs on all apps"). Two thin lines through the pointer, edge to edge across the drawing area under it,
 * so a person can check by eye that two things line up (AutoCAD's CURSORSIZE 100).
 *
 * One switch for every app, like the first-time tours: Settings › General › Full-screen crosshair (localStorage
 * cc-crosshair = 'on'; off = no entry). While on, html[data-cc-crosshair="full"] is set, so an app that draws its own
 * crosshair can follow it (CadCraft's view.js does) and mark its canvas data-own-crosshair; this script then leaves it alone.
 *
 * The drawing area is the canvas under the pointer when it is a real view (at least 200 × 120 px), not in a dialog, a
 * pop-up window or anything marked data-no-crosshair. The lines go in right after that canvas (same parent, absolutely placed), so
 * whatever the app lays over its view — toolbars, cards, hints — stays on top of them; they never take a click. Not with a finger.
 * Loaded by app-shell.inc for dev builds only (released builds stay as they were).
 */
(function () {
  'use strict';
  var KEY = 'cc-crosshair', root = document.documentElement;
  function isOn() { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } }
  var on = false, h = null, v = null;

  /** The two lines, moved in right after canvas `c` when they are not there yet. */
  function lines(c) {
    if (!h) {
      var css = 'position:absolute;pointer-events:none;margin:0;padding:0;border:0;background:var(--ink,#111);opacity:.6;display:none;';
      h = document.createElement('div'); h.className = 'cc-xhair cc-xhair-h'; h.setAttribute('aria-hidden', 'true'); h.setAttribute('data-ws-keep', ''); h.style.cssText = css + 'height:1px;';
      v = document.createElement('div'); v.className = 'cc-xhair cc-xhair-v'; v.setAttribute('aria-hidden', 'true'); v.setAttribute('data-ws-keep', ''); v.style.cssText = css + 'width:1px;';
    }
    if (c.nextSibling !== h) c.after(h, v);
  }
  function hide() { if (h) { h.style.display = 'none'; v.style.display = 'none'; } }

  /** The drawing canvas under the pointer, or null. */
  function area(t) {
    if (!t || t.tagName !== 'CANVAS') return null;
    if (t.closest('dialog, [role="dialog"], [data-no-crosshair], [data-own-crosshair], .help-panel')) return null;
    var r = t.getBoundingClientRect();
    return r.width >= 200 && r.height >= 120 ? r : null;
  }

  function move(e) {
    if (!on) return;
    if (e.pointerType === 'touch') { hide(); return; }
    var c = e.target, r = area(c);
    if (!r || c.offsetParent === null) { hide(); return; }
    lines(c);
    // placed in the canvas's own box (offsetLeft/Top share its offsetParent: the lines are its next siblings)
    var dx = Math.round(e.clientX - r.left), dy = Math.round(e.clientY - r.top);
    h.style.left = c.offsetLeft + 'px'; h.style.width = c.offsetWidth + 'px'; h.style.top = (c.offsetTop + dy) + 'px'; h.style.display = 'block';
    v.style.top = c.offsetTop + 'px'; v.style.height = c.offsetHeight + 'px'; v.style.left = (c.offsetLeft + dx) + 'px'; v.style.display = 'block';
  }

  function apply() {
    on = isOn();
    if (on) root.setAttribute('data-cc-crosshair', 'full'); else { root.removeAttribute('data-cc-crosshair'); hide(); }
    var box = document.querySelector('[data-crosshair-all]');
    if (box) box.checked = on;
    window.dispatchEvent(new CustomEvent('cc-crosshair', { detail: { on: on } }));
  }
  /** Turn it on or off for every app (Settings › General, or a console / test). */
  function set(v) { try { if (v) localStorage.setItem(KEY, 'on'); else localStorage.removeItem(KEY); } catch (e) { /* this page only */ } apply(); }

  document.addEventListener('pointermove', move, { capture: true, passive: true });
  document.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  window.addEventListener('wheel', function (e) { move(e); }, { capture: true, passive: true });
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });   // another tab or app changed it
  document.addEventListener('change', function (e) { if (e.target && e.target.matches && e.target.matches('[data-crosshair-all]')) set(e.target.checked); });
  // the Settings dialog shows the current state each time it opens
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-settings-open]')) setTimeout(apply, 0); });
  window.ccCrosshair = { isOn: isOn, set: set };
  apply();
})();
