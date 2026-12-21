/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-ui-auto.js — Settings › General › Interface size › Automatic: the size chosen from what the display reports (lab builds).
 *
 * A pure rule plus the English words of the line under the list (lab words stay in the script, as app-about-capture.js does;
 * nothing goes into lang/shell/en.json for a lab-only change). app-settings.js owns the setting (s.uiAuto, shared in
 * cc-settings-global; s.ui always holds the last chosen number, so a build that does not know Automatic still finds a valid size)
 * and calls this file. Loaded by app-shell.inc for lab builds only, before app-settings.js.
 *
 * The rule, from the width of the screen in CSS points (a browser has already divided by the system's display scale: never
 * multiply by the pixel ratio again). Sizes are steps of the list (80 to 140 percent):
 *   a desktop shell hands over its display scale (window.cadcraftDesktop.displayScale) and the window is not scaled by it
 *   already (pixel ratio near 1)  → that scale, to the nearest step, clamped
 *   else 3200 points or more → 130 %; 2400 or more → 120 %; 1366 or less → 90 % (never on a touch screen: 100 %); else 100 %.
 *   A phone (touch, the short side under 600 points) → 100 %: app-phone.js has its own layout.
 *   While the page is zoomed (the window much wider than the page) Automatic leaves the size alone.
 * Node: require() gives { autoUi, zoomed, line }.
 */
(function (root) {
  'use strict';
  var EN = {
    found: 'Automatic: this display is {w} points wide at {d} pixel{s} per point: {pct} %',
    desktop: 'Automatic: the desktop reports a display scale of {scale} %: {pct} %',
    phone: 'Automatic: a phone keeps 100 %',
    paused: 'Automatic is paused while the page is zoomed (now {pct} %). Set the zoom to 100 % to continue.'
  };
  function step(n) { return Math.min(1.4, Math.max(0.8, Math.round(n * 10) / 10)); }
  /** in: { width, dpr, desktopScale, coarse, short } → a number from 0.8 to 1.4 in steps of 0.1. */
  function autoUi(o) {
    o = o || {};
    var w = +o.width || 0, d = +o.dpr || 1, ds = +o.desktopScale;
    if (o.coarse && o.short > 0 && o.short < 600) return 1;
    if (ds > 0 && isFinite(ds) && Math.abs(d - 1) < 0.1) return step(ds);
    if (w >= 3200) return 1.3;
    if (w >= 2400) return 1.2;
    if (w > 0 && w <= 1366 && !o.coarse) return 0.9;
    return 1;
  }
  /** The page is zoomed when the window is (nearly) as wide as the screen and the page is not as wide as the window. */
  function zoomed(o) {
    o = o || {};
    if (!(o.outer > 0 && o.inner > 0 && o.screenWidth > 0)) return false;
    if (o.outer < o.screenWidth * 0.9) return false;   // a smaller window: the ratio says nothing
    var r = o.outer / o.inner;
    return r < 0.92 || r > 1.12;
  }
  function fmt(s, v) { return s.replace(/\{(\w+)\}/g, function (m, n) { return v && n in v ? String(v[n]) : m; }); }
  /** The line under the list. t(key, vars) may give a translation (the language system); else the English above. */
  function line(info, t) {
    var key = info.paused ? 'paused' : info.phone ? 'phone' : info.desktopScale > 0 && info.used === 'desktop' ? 'desktop' : 'found';
    var vars = { w: Math.round(info.width), d: Math.round(info.dpr * 100) / 100, s: Math.abs(info.dpr - 1) < 0.005 ? '' : 's', pct: Math.round(info.ui * 100), scale: Math.round((info.desktopScale || 0) * 100) };
    var tr = t ? t('shell.settings.ui.auto.' + key, vars) : null;
    return tr && tr.indexOf('shell.settings.ui.auto') !== 0 ? tr : fmt(EN[key], vars);
  }
  var api = { autoUi: autoUi, zoomed: zoomed, line: line, EN: EN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ccUiAuto = api;
})(typeof window !== 'undefined' ? window : this);
