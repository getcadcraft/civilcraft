/* SPDX-License-Identifier: Apache-2.0 */
/* app-wco.js — one title bar in an installed web app (0.17 FX.1396, /suggest #3103): Window Controls Overlay.
 * While the browser reports the overlay as visible (an installed app in a Chromium browser, after "Hide title bar"), the page's TOP ROW becomes
 * the window's title bar, whatever the layout: the server's app bar (classic) or the first row of the layout's own top stack (.ws-top). That row
 * gets padding that keeps clear of the window buttons, the title bar's height, and is the drag region; its controls stay clickable. Nothing moves.
 * No top row (bars hidden): the body keeps the title bar's height free above, as a drag strip. Everywhere else (other browsers, tabs, the overlay
 * off) this script changes nothing. Printed into the page by app-shell.inc (lab builds, releases from 0.17). Styles: app-shell.css § Title bar.
 */
(function () {
  'use strict';
  var wco = navigator.windowControlsOverlay;
  if (!wco || window.top !== window) return;   // no API, or a frame (SuperCad Studio's embedded apps)

  var bar = null, timer = 0, observer = null, was = false, themeMeta = null, themeWas = null;
  var PROPS = ['padding-left', 'padding-right', 'min-height', 'box-sizing'];
  var root = document.documentElement;

  var shown = function (n) {
    if (!n || n.hidden) return false;
    var cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed' && n.getBoundingClientRect().bottom <= 0) return false;
    var r = n.getBoundingClientRect();
    return r.width > window.innerWidth * 0.5 && r.height > 8 && r.top < 2 && r.bottom > 8;
  };
  var topRow = function () {
    var i, list = document.querySelectorAll('.ws-top > *, body > .app-bar');
    for (i = 0; i < list.length; i++) if (shown(list[i])) return list[i];
    return null;
  };

  var release = function () {
    if (!bar) return;
    PROPS.forEach(function (p) { bar.style.removeProperty(p); });
    bar.removeAttribute('data-cc-wco-bar');
    bar = null;
  };

  /* The window buttons are painted in the page's theme color: give them the top row's own color, light or dark. */
  var paint = function (n) {
    var c = '';
    for (; n && n !== root; n = n.parentElement) { c = getComputedStyle(n).backgroundColor; if (c && c !== 'transparent' && !/,\s*0\)$/.test(c)) break; }
    if (!c) return;
    if (!themeMeta) {
      themeMeta = document.querySelector('meta[name="theme-color"]:not([media])');
      if (themeMeta) themeWas = themeMeta.getAttribute('content');
      else { themeMeta = document.createElement('meta'); themeMeta.name = 'theme-color'; document.head.prepend(themeMeta); }
    }
    if (themeMeta.getAttribute('content') !== c) themeMeta.setAttribute('content', c);
  };

  var off = function () {
    release();
    root.classList.remove('cc-wco', 'cc-wco-strip');
    root.style.removeProperty('--cc-wco-h');
    if (observer) { observer.disconnect(); observer = null; }
    if (themeMeta) { if (themeWas === null) themeMeta.remove(); else themeMeta.setAttribute('content', themeWas); themeMeta = null; themeWas = null; }
  };

  var apply = function () {
    timer = 0;
    var on = !!wco.visible && !!document.body;
    var changed = on !== was;
    was = on;
    if (!on) { if (changed) { off(); window.dispatchEvent(new Event('resize')); } return; }
    var a = wco.getTitlebarAreaRect();
    var left = Math.max(0, Math.round(a.x)), right = Math.max(0, Math.round(window.innerWidth - a.x - a.width)), h = Math.round(a.height);
    root.classList.add('cc-wco');
    root.style.setProperty('--cc-wco-h', h + 'px');
    release();                                    // measure the row without our own padding
    root.classList.remove('cc-wco-strip');
    var n = topRow();
    if (n) {
      var cs = getComputedStyle(n), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
      bar = n;
      n.setAttribute('data-cc-wco-bar', '');
      n.style.setProperty('padding-left', (pl + left) + 'px', 'important');
      n.style.setProperty('padding-right', (pr + right) + 'px', 'important');
      n.style.setProperty('min-height', h + 'px', 'important');
      n.style.setProperty('box-sizing', 'border-box', 'important');
      paint(n);
    } else {
      root.classList.add('cc-wco-strip');
      paint(document.body);
    }
    if (!observer) {   // a layout switched, bars hidden or shown, the theme changed
      observer = new MutationObserver(later);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
      observer.observe(root, { attributes: true, attributeFilter: ['data-space', 'data-bs-theme', 'data-cc-ws-boot'] });
    }
    observer.takeRecords();                       // our own changes above
    if (changed) window.dispatchEvent(new Event('resize'));   // the bars' fitting code measures again with less room
  };
  function later() { if (!timer) timer = setTimeout(apply, 200); }

  wco.addEventListener('geometrychange', later);
  window.addEventListener('resize', function () { if (wco.visible || was) later(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  window.addEventListener('load', later);
})();
