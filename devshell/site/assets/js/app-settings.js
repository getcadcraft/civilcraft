/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-settings.js — Settings for every app's browser UI (app-shell.inc loads it; the dialog is
 * core/components/app-settings.inc, the gear button is in app-bar.inc).
 *
 *   theme         paper / model / match the system — site-wide, the same localStorage cc-space and
 *                 cc_space cookie the Paper/Model toggle writes ("system" clears both)
 *   panel zoom    text size of the side panels (CSS zoom on main > aside, so rem sizes scale too)
 *   left / right  side panel widths in rem; also dragged at each panel's inner edge (a role=separator
 *                 handle; arrows nudge, Home/double-click resets). Only while the app's grid has three
 *                 columns — narrow layouts stack the panels and keep their own sizes.
 *   tips          a Bootstrap tooltip with the full text of anything cut off with an ellipsis
 *   screen        the screen mode the app opens in (normal / full / autohide; app-shell.js does the
 *                 switching). Full screen needs a gesture, so it starts on the first click or key press
 *                 outside a control; "autohide" hides the bars in the window right away.
 *   tb, tbGroups  toolbar buttons: icons and labels / icons only / labels only; group names on or off
 *   tbTouch       on a touch screen (html.cc-touch, app-phone.js): the toolbar is one row that swipes ('row') or wraps ('wrap')
 *   tbRows        0.8 CP.1(d): toolbar rows 'wrap' (default) | '2' | '1' → body[data-shell-tb-rows] (app-shell.css § Toolbar rows); CadCraft has its own
 *                 in its tab (.cc[data-toolbar-rows]) and the shell's row hides there
 *   order         toolbar order: "Arrange the toolbar…" lets tools be dragged within their group and
 *                 groups by their name (arrow keys move the focused one). Saved as keys (data-* of each
 *                 item, aria-label of each group); new items keep their place, gone ones are ignored.
 *   units         0.7 UNITS: Settings › General › Units, filled by the build's copy of lib/units (unit-settings.js, loaded on
 *                 the first open); site-wide like the theme (localStorage cc-units), never part of this app's Reset.
 *
 * An app may add its own fieldsets (build folder settings.inc; app-settings.inc includes it) — they get a tab of
 * their own, named after the app, beside "General" (last tab used remembered: s.tab). Its JS owns those fields and
 * resets them on the dialog's "cc-settings-reset" event.
 * TWO places (the owner, 2026-12-08: "a per app settings file and a single global settings file"). What belongs to one app is in localStorage
 * "cc-app-settings:<slug>": the toolbar's order and rows, its panels' places, the last tab. What the Global tab sets for every app is in ONE
 * entry, "cc-settings-global" (panel text size, panel widths, tooltips, screen mode, toolbar buttons and group names, toolbar lock, interface
 * size, layout density); every open tab follows a change to it at once. A few older Global settings still keep an entry of their own (theme
 * cc-space, icons cc-icons, the layout cc-workspace, units, crosshair, input devices…): they are global and followed live too, and are to move
 * into the one entry. Ctrl+, opens the dialog.
 *
 * 0.6 layout tools (session shell-ui; DF.8 / DF.27 / DF.28), only where app-settings.inc printed data-shell-ui on the dialog
 * (dev builds and releases from 0.6 on — the 0.5 releases in /use load this same file and stay as they were):
 *   Reset the layout  Settings › General › Layout ([data-layout-reset]): toolbar order, lock and buttons, panel widths and places
 *                     (app-panels.js), screen mode (now and on open), the menu style (app-input-ui.js: the app's own, or the
 *                     family chosen for every app), the phone toolbar (app-phone.js). Not the theme, language, text sizes or
 *                     the app's own settings. The Studio hub's "Reset the layout in every app" writes localStorage
 *                     cc-layout-reset {at}: an app opened later (or open now: the storage event) resets once (s.layoutAt).
 *   window.ccShellLayout = { reset() } (the hub's reset, the palette, tests).
 *   Interface size    DF.28: s.ui 0.8–1.4 (Settings › General › Sizes and panels, beside the panel text size): the root font size
 *                     × s.ui (html.shell-ui-sized + --shell-ui; app-shell.css), so every rem of the bars, toolbars, panels and
 *                     dialogs scales and the drawing keeps its own zoom. app-settings.inc applies it before the app's scripts run;
 *                     panels windows follow (app-panels.js). Settings' own Reset puts it back; Reset the layout leaves it.
 *   Toolbar menu      DF.27: a right-click (long press, the context-menu key, Shift+F10) on the toolbar or a menu style's bar opens
 *                     .shell-ctx: Arrange the toolbar / Done arranging, Lock / Unlock the toolbar (s.tbLock: no arranging and no
 *                     reset of the order while locked; also a Settings checkbox), Reset the toolbar, Collapse the ribbon / Pin
 *                     the ribbon open (a ribbon style: app-input-ui.js ccInput.ribbon / setRibbon), Toolbar settings…. Text
 *                     fields keep the browser's own menu.
 * 0.7 PANEL-COMPACT (session shell-07), only where app-settings.inc printed data-shell-07 (dev builds and releases from 0.7 on):
 *   Layout density    item 1: s.density 'comfortable' (default, today's look) | 'compact' → html[data-cc-density="compact"] (set before
 *                     first paint by app-settings.inc; app-shell.css § Compact density). Settings › General › Sizes and panels. Reading
 *                     choice like the interface size: Reset the layout leaves it, Settings' own Reset puts it back.
 * The toolbar is <main>'s direct-child role=toolbar (BimCraft: the [data-toolbar] one in its stage);
 * groups are its role=group children, tools the children of each group's *-tool-row.
 * The panels are found by shape, not by name: <main>'s direct-child <aside>s whose class ends in
 * -left / -right (every app's ui.inc follows that). Apps redraw through their ResizeObserver.
 */
(function () {
  'use strict';
  var body = document.body;
  var dlg = document.querySelector('[data-app-settings]');
  var main = document.querySelector('body.app-shell > main');
  if (!body.classList.contains('app-shell') || !dlg || !main) return;

  var root = document.documentElement;
  var form = dlg.querySelector('form');
  var KEY = 'cc-app-settings:' + dlg.getAttribute('data-app');
  var DEFAULTS = { zoom: 1, left: null, right: null, tips: true, screen: 'normal', tb: 'both', tbGroups: true, tbTouch: 'row', tbRows: 'wrap', order: null, tab: 'app', secs: null, layoutAt: 0, tbLock: false, ui: 1, uiAuto: false, density: 'comfortable', whatcan: true, asDelay: 2, asMax: 30, handlesLayer: true, reopen: false, themes: {}, theme: '', vcAxes: 'soft' };
  // 0.11 UI.17 (owner 2026-11-21): an app may default to tbRows 'auto' (manifest "toolbarRows": "auto", lab builds; TakeoffCraft)
  var TB_AUTO = dlg.querySelector('input[name="tbRows"][value="auto"]') !== null;
  if (TB_AUTO && dlg.getAttribute('data-tb-rows-default') === 'auto') DEFAULTS.tbRows = 'auto';
  var UI = dlg.hasAttribute('data-shell-ui');   // 0.6 layout tools (see the header)
  var DENSITY = dlg.hasAttribute('data-shell-07');   // 0.7 PANEL-COMPACT (dev builds and releases from 0.7 on)
  var RESET_KEY = 'cc-layout-reset';
  // One value for every app, live in every open tab (the owner, 2026-12-08: "if I change it in one tab/app it should automatically apply to any
  // app/tab that is open"). What the Global tab sets, and is not tied to one app's own parts, is kept ONCE, in localStorage "cc-settings-global":
  // panel text size, panel widths, tooltips, screen mode, toolbar buttons and group names, toolbar lock, interface size, layout density. This app's
  // own entry keeps a copy (older builds and the first paint read it). Still this app's own: the toolbar's order and rows, the last tab and section.
  // Another tab that changes the shared entry is followed at once (the storage listener at the end of this file).
  var GKEY = 'cc-settings-global';
  var GFIELDS = ['zoom', 'left', 'right', 'tips', 'screen', 'tb', 'tbGroups', 'tbLock', 'ui', 'uiAuto', 'density', 'whatcan', 'asDelay', 'asMax', 'handlesLayer', 'reopen', 'themes', 'theme', 'vcAxes'];   // vcAxes: the view cube's edge colors, off | soft | bold (viewcube.js, lab builds; owner 2026-12-20); themes + theme: the person's own color themes and the one in use (app-theme-apply.js, lab builds); handlesLayer: selected objects' grips and outline take their layer's color (owner 2026-12-15, on by default; CadCraft reads it, lab builds only); whatcan: the floating (?) "What can I do here?" button shows (the owner, 2026-12-09)
  function takeGlobal(out, g) {
    if (!g || typeof g !== 'object') return out;
    if (typeof g.zoom === 'number' && g.zoom >= 0.5 && g.zoom <= 2) out.zoom = g.zoom;
    ['left', 'right'].forEach(function (k) { if (typeof g[k] === 'number') out[k] = g[k]; else if (g[k] === null) out[k] = null; });
    if (typeof g.tips === 'boolean') out.tips = g.tips;
    if (typeof g.whatcan === 'boolean') out.whatcan = g.whatcan;
    if (typeof g.handlesLayer === 'boolean') out.handlesLayer = g.handlesLayer;
    if (['off', 'soft', 'bold'].indexOf(g.vcAxes) !== -1) out.vcAxes = g.vcAxes;
    if (typeof g.reopen === 'boolean') out.reopen = g.reopen;   // MW.1208: At start: reopen the last session
    if (['normal', 'full', 'autohide'].indexOf(g.screen) !== -1) out.screen = g.screen;
    if (['both', 'icons', 'labels'].indexOf(g.tb) !== -1) out.tb = g.tb;
    if (typeof g.tbGroups === 'boolean') out.tbGroups = g.tbGroups;
    if (typeof g.tbLock === 'boolean') out.tbLock = g.tbLock;
    if (typeof g.ui === 'number' && g.ui >= 0.8 && g.ui <= 1.4) out.ui = Math.round(g.ui * 100) / 100;
    if (typeof g.uiAuto === 'boolean') out.uiAuto = g.uiAuto;   // Interface size: Automatic (lab builds, app-ui-auto.js); ui keeps the last number it chose
    if (g.density === 'compact' || g.density === 'comfortable') out.density = g.density;
    // Color themes: only known color names with #rrggbb values are taken (app-theme-apply.js). Without that file (no editor) they are carried as they are.
    if (g.themes && typeof g.themes === 'object') out.themes = window.ccTheme ? window.ccTheme.cleanThemes(g.themes) : g.themes;
    if (typeof g.theme === 'string') out.theme = g.theme.slice(0, 40);
    // Autosave interval (MW.537), whole seconds: 1 to 600; the longest wait is never shorter than the delay. app-autosave.js reads the same two keys.
    if (typeof g.asDelay === 'number' && isFinite(g.asDelay)) out.asDelay = Math.min(600, Math.max(1, Math.round(g.asDelay)));
    if (typeof g.asMax === 'number' && isFinite(g.asMax)) out.asMax = Math.min(600, Math.max(1, Math.round(g.asMax)));
    if (out.asMax < out.asDelay) out.asMax = out.asDelay;
    return out;
  }
  function readGlobal() { try { var g = JSON.parse(localStorage.getItem(GKEY) || 'null'); return g && typeof g === 'object' ? g : null; } catch (e) { return null; } }
  var MIN_W = 10, MAX_W = 40, MIN_STAGE = 20;   // rem
  function T(k, v) { return window.ccShellT ? window.ccShellT(k, v) : k; }

  var s = load();

  function load() {
    var out = Object.assign({}, DEFAULTS);
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (typeof v.zoom === 'number' && v.zoom >= 0.5 && v.zoom <= 2) out.zoom = v.zoom;
      if (typeof v.left === 'number') out.left = v.left;
      if (typeof v.right === 'number') out.right = v.right;
      if (typeof v.tips === 'boolean') out.tips = v.tips;
      if (typeof v.whatcan === 'boolean') out.whatcan = v.whatcan;
      if (typeof v.handlesLayer === 'boolean') out.handlesLayer = v.handlesLayer;
      if (typeof v.reopen === 'boolean') out.reopen = v.reopen;
      if (['normal', 'full', 'autohide'].indexOf(v.screen) !== -1) out.screen = v.screen;
      if (['both', 'icons', 'labels'].indexOf(v.tb) !== -1) out.tb = v.tb;
      if (typeof v.tbGroups === 'boolean') out.tbGroups = v.tbGroups;
      if (v.tbTouch === 'row' || v.tbTouch === 'wrap') out.tbTouch = v.tbTouch;
      if (v.tbRows === 'wrap' || v.tbRows === '2' || v.tbRows === '1' || (v.tbRows === 'auto' && TB_AUTO)) out.tbRows = v.tbRows;
      if (v.order && typeof v.order === 'object') out.order = v.order;
      if (v.tab === 'app' || v.tab === 'general') out.tab = v.tab;
      if (v.secs && typeof v.secs === 'object') ['app', 'general'].forEach(function (k) { var n = v.secs[k]; if (typeof n === 'number' && n >= 0 && n < 200 && n % 1 === 0) { out.secs = out.secs || {}; out.secs[k] = n; } });
      if (typeof v.layoutAt === 'number' && v.layoutAt > 0) out.layoutAt = v.layoutAt;
      if (v.tbLock === true) out.tbLock = true;
      if (typeof v.ui === 'number' && v.ui >= 0.8 && v.ui <= 1.4) out.ui = Math.round(v.ui * 100) / 100;
      if (v.density === 'compact') out.density = 'compact';
    } catch (e) {}
    takeGlobal(out, readGlobal());   // one value for every app: the shared entry wins over this app's copy
    return out;
  }
  function savePerApp() {
    try {
      // app-panels.js keeps its layout in the same entry ("panels"), and an app may keep its command line's place there ("cmdline":
      // CadCraft's cmdline.js, 0.9 SU.1083); keep both.
      var cur = JSON.parse(localStorage.getItem(KEY) || '{}'), keep = {};
      if (cur && cur.panels) keep.panels = cur.panels;
      if (cur && cur.cmdline) keep.cmdline = cur.cmdline;
      var own = Object.assign({}, s, keep);
      delete own.themes; delete own.theme;   // kept in the shared entry only
      localStorage.setItem(KEY, JSON.stringify(own));
    } catch (e) {}
  }
  /** Save this app's entry and the shared one: the other open tabs and apps follow (their storage listener). */
  function save() {
    savePerApp();
    try { var g = {}; GFIELDS.forEach(function (k) { g[k] = s[k]; }); localStorage.setItem(GKEY, JSON.stringify(g)); } catch (e) {}
  }
  function remPx() { return parseFloat(getComputedStyle(root).fontSize) || 16; }
  function round(n) { return Math.round(n * 2) / 2; }

  /* ---------------- Theme ---------------- */
  var dark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;   // i18n-ignore (media query)

  function themeChoice() {
    var v = null;
    try { v = localStorage.getItem('cc-space'); } catch (e) {}
    if (v === 'paper' || v === 'model') return v;
    var m = /(?:^|;\s*)cc_space=(paper|model)/.exec(document.cookie || '');
    return m ? m[1] : 'system';
  }
  function setSpace(sp) {
    root.setAttribute('data-space', sp);
    document.querySelectorAll('.space-toggle button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.value === sp ? 'true' : 'false');
    });
  }
  /* ---------------- Own color themes (app-theme-apply.js draws them; app-theme-editor.js edits them) ---------------- */
  function drawTheme() {
    if (!window.ccTheme) return;
    var had = root.hasAttribute('data-cc-theme');
    if (!window.ccTheme.apply({ themes: s.themes, theme: s.theme }) && !had) return;
    if (!root.hasAttribute('data-cc-theme')) { var th = themeChoice(); root.setAttribute('data-space', th === 'system' ? (dark && dark.matches ? 'model' : 'paper') : th); }
    setSpace(root.getAttribute('data-space'));   // written again on purpose: the drawing reads its colors anew when data-space is set
    if (dlg.open) themeRadios();
  }
  function themeRadios() {
    var th = root.hasAttribute('data-cc-theme') ? '' : themeChoice();   // a theme of one's own in use: none of the three is picked
    form.querySelectorAll('input[name="theme"]').forEach(function (r) { r.checked = r.value === th; });
  }
  /** Choosing Light, Dark or Match the system turns an own theme off; it stays saved. */
  function dropTheme() {
    if (!s.theme) return;
    s.theme = '';
    save();
    drawTheme();
  }
  window.ccShellThemes = {
    get: function () { return { themes: s.themes, theme: s.theme }; },
    set: function (themes, name) {
      s.themes = window.ccTheme.cleanThemes(themes);
      s.theme = window.ccTheme.cleanName(name);
      var t = s.theme && Object.prototype.hasOwnProperty.call(s.themes, s.theme) ? s.themes[s.theme] : null;
      if (t && themeChoice() !== t.base) setTheme(t.base); else if (!t) s.theme = '';
      save();
      drawTheme();
    }
  };
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.space-toggle button')) dropTheme(); }, true);
  function setTheme(v) {
    if (v === 'paper' || v === 'model') {
      try { localStorage.setItem('cc-space', v); } catch (e) {}
      try { document.cookie = 'cc_space=' + v + ';path=/;max-age=31536000;samesite=lax;secure'; } catch (e) {}
      setSpace(v);
    } else {
      try { localStorage.removeItem('cc-space'); } catch (e) {}
      try { document.cookie = 'cc_space=;path=/;max-age=0;samesite=lax;secure'; } catch (e) {}
      setSpace(dark && dark.matches ? 'model' : 'paper');
    }
  }
  if (dark && dark.addEventListener) dark.addEventListener('change', function () {
    if (themeChoice() === 'system') setSpace(dark.matches ? 'model' : 'paper');
  });

  /* ---------------- Panels: text size and widths ---------------- */
  function sidePanel(side) {
    for (var i = 0; i < main.children.length; i++) {
      var c = main.children[i];
      if (c.tagName === 'ASIDE' && new RegExp('-' + side + '(\\s|$)').test(c.className)) return c;
    }
    return null;
  }
  var panels = { left: sidePanel('left'), right: sidePanel('right') };
  var defaults = { left: 16, right: 18 };   // rem; measured from the app's own CSS in layout()
  var threeCols = false;

  function applyZoom() {
    main.style.setProperty('--shell-panel-zoom', String(s.zoom));
    body.classList.toggle('shell-zoomed', s.zoom !== 1);
  }
  /** 0.6 DF.28: the interface size (the root font size × s.ui; nothing for builds without the 0.6 layout tools). */
  function applyUi() {
    if (!UI) return;
    if (s.ui !== 1) root.style.setProperty('--shell-ui', String(s.ui)); else root.style.removeProperty('--shell-ui');
    root.classList.toggle('shell-ui-sized', s.ui !== 1);
    relayoutSoon();
    requestAnimationFrame(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} });   // apps that size on window resize
  }

  /* ---------------- Interface size: Automatic (lab builds; rule and words in app-ui-auto.js) ----------------
   * s.uiAuto (shared) says the size follows the display; s.ui always holds the number last chosen, so a page that starts, and an
   * older build reading the shared entry, find a valid size. Each window works out its own size and saves it only while it has
   * the focus (and only when it differs from what is stored), so two windows on two displays never write each other's size:
   * adoptGlobal() keeps this window's own number while Automatic is on. Browser zoom is told by the window being much wider than
   * the page (outerWidth / innerWidth, only for a window as wide as the screen): the size is left alone then. */
  var uiOwn = null, uiExtra = null, uiSig = '', uiLast = 0, uiSoon = 0, uiDesktop, uiMq = null;
  function uiAutoOn() { return !!(s.uiAuto && UI && window.ccUiAuto); }
  function uiEnv() {
    var coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);   // i18n-ignore (media query)
    return { width: screen.width, dpr: window.devicePixelRatio || 1, desktopScale: uiDesktop, coarse: coarse, short: Math.min(screen.width, screen.height), outer: window.outerWidth, inner: window.innerWidth, screenWidth: screen.width };
  }
  function uiAutoShow(env, extra) {
    var el = dlg.querySelector('[data-ui-auto-line]');
    if (!el) return;
    el.hidden = !uiAutoOn();
    if (!uiAutoOn()) return;
    var info = Object.assign({ width: env.width, dpr: env.dpr, ui: s.ui, desktopScale: env.desktopScale }, extra || uiExtra || {});
    el.textContent = window.ccUiAuto.line(info, function (k, v) { return T(k, v); });
  }
  function uiAutoRun(force) {
    if (!uiAutoOn()) return;
    var env = uiEnv(), sig = [env.width, env.dpr, env.desktopScale, env.outer, env.inner].join('|');
    if (!force && sig === uiSig) return;
    uiSig = sig;
    if (window.ccUiAuto.zoomed(env)) { uiExtra = { paused: true }; uiAutoShow(env); return; }
    var n = window.ccUiAuto.autoUi(env), stored = readGlobal();
    uiOwn = n;
    if (n !== s.ui) { s.ui = n; applyUi(); }
    if ((n !== s.ui || !stored || stored.ui !== n || stored.uiAuto !== true) && document.hasFocus()) save();
    uiExtra = { ui: n, phone: env.coarse && env.short < 600, used: env.desktopScale > 0 && Math.abs(env.dpr - 1) < 0.1 ? 'desktop' : '' };
    if (dlg.open) syncForm();
    uiAutoShow(env);
  }
  /** At most once a second: the first call runs now, a quicker one waits for the rest of the second. */
  function uiAutoSoon() {
    if (!uiAutoOn() || uiSoon) return;
    var wait = uiLast + 1000 - Date.now();
    if (wait <= 0) { uiLast = Date.now(); uiAutoRun(false); return; }
    uiSoon = setTimeout(function () { uiSoon = 0; uiLast = Date.now(); uiAutoRun(false); }, wait);
  }
  function uiAutoMq() {
    if (!window.matchMedia) return;
    if (uiMq) try { uiMq.removeEventListener('change', uiAutoMqChange); } catch (e) {}
    uiMq = matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');   // i18n-ignore (media query)
    try { uiMq.addEventListener('change', uiAutoMqChange); } catch (e) {}
  }
  function uiAutoMqChange() { uiAutoMq(); uiAutoSoon(); }
  function uiAutoInit() {
    if (!UI || !window.ccUiAuto) return;
    window.addEventListener('resize', uiAutoSoon);
    window.addEventListener('focus', function () { uiSig = ''; uiAutoSoon(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { uiSig = ''; uiAutoSoon(); } });
    uiAutoMq();
    setInterval(function () { uiAutoSoon(); }, 1000);   // a window moved to another screen: no event says so everywhere
    var d = window.cadcraftDesktop;   // read only: the desktop shell may hand over its display scale
    if (d && typeof d.displayScale === 'function') {
      try { Promise.resolve(d.displayScale()).then(function (v) { uiDesktop = +v > 0 && isFinite(+v) ? +v : undefined; uiSig = ''; uiAutoRun(false); }, function () {}); } catch (e) {}
    }
    uiAutoRun(true);
  }

  /** 0.7 PANEL-COMPACT item 1: html[data-cc-density="compact"] (Comfortable sets no attribute = today's look). app-shell.css
   *  holds the rules; they apply to a fine pointer only, so a touch screen keeps its 2.75 rem targets. */
  function applyDensity() {
    if (!DENSITY) return;
    if (s.density === 'compact') root.setAttribute('data-cc-density', 'compact'); else root.removeAttribute('data-cc-density');
    relayoutSoon();
    requestAnimationFrame(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} });
  }

  /** Clamp a width so the drawing keeps at least MIN_STAGE rem between the panels. */
  function clampW(side, w) {
    var total = main.clientWidth / remPx();
    var other = side === 'left' ? width('right') : width('left');
    var max = Math.min(MAX_W, total - other - MIN_STAGE);
    return round(Math.max(MIN_W, Math.min(max, w)));
  }
  // A side panel the app has stepped aside (`ws-hide`: CivilCraft's and DetailCraft's right panel while Properties sit in the left one) takes no
  // width: the drawing has that room (owner 2026-12-10: "if there is no panel on the right side -- canvas should be there -- not blank space").
  function aside(side) { var p = panels[side]; return !!p && p.classList.contains('ws-hide'); }
  function width(side) {
    if (!panels[side] || aside(side)) return 0;
    return s[side] != null ? s[side] : defaults[side];
  }

  /** Re-read the app's own column sizes (the inline override cleared), then apply ours on top.
   *  Clear + measure + set happen in one task, so the app's ResizeObserver sees one change. */
  function layout() {
    // Panels moved by app-panels.js: it owns <main>'s grid and its own dock handles until they are back home.
    if (main.classList.contains('shell-panels-managed')) {
      threeCols = false;
      dlg.querySelector('[data-wide-only]').hidden = true;
      placeHandles();
      return;
    }
    main.style.gridTemplateColumns = '';
    var cols = getComputedStyle(main).gridTemplateColumns.split(' ').filter(Boolean);
    threeCols = cols.length === 3 && !!(panels.left || panels.right);
    dlg.querySelector('[data-wide-only]').hidden = threeCols;
    if (threeCols) {
      var rp = remPx();
      if (!aside('left')) defaults.left = round(parseFloat(cols[0]) / rp);   // a stepped-aside panel's 0 column is not its default width
      if (!aside('right')) defaults.right = round(parseFloat(cols[2]) / rp);
      if (s.left != null || s.right != null) {
        main.style.gridTemplateColumns = width('left') + 'rem minmax(0, 1fr) ' + width('right') + 'rem';   // i18n-ignore (CSS)
      }
    }
    placeHandles();
  }

  ['left', 'right'].forEach(function (side) {
    var p = panels[side]; if (!p) return;
    var was = aside(side);
    new MutationObserver(function () { var now = aside(side); if (now !== was) { was = now; layout(); } }).observe(p, { attributes: true, attributeFilter: ['class'] });
  });

  /* Drag handles: one per side panel, on its inner edge, positioned over <main> (out of the grid flow). */
  var handles = {};
  ['left', 'right'].forEach(function (side) {
    var p = panels[side];
    if (!p) return;
    var h = document.createElement('div');
    h.className = 'shell-split shell-split-' + side;
    h.setAttribute('role', 'separator');
    h.setAttribute('aria-orientation', 'vertical');
    h.setAttribute('aria-label', p.getAttribute('aria-label') ? T('shell.split.resize', { panel: p.getAttribute('aria-label') }) : T('shell.split.resize.' + side));
    h.setAttribute('aria-valuemin', String(MIN_W));
    h.setAttribute('aria-valuemax', String(MAX_W));
    h.tabIndex = 0;
    h.title = T('shell.split.title');
    main.appendChild(h);
    handles[side] = h;

    var startX = 0, startW = 0;
    h.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      startX = e.clientX;
      startW = width(side);
      body.classList.add('shell-resizing');
    });
    h.addEventListener('pointermove', function (e) {
      if (!h.hasPointerCapture(e.pointerId)) return;
      var d = (e.clientX - startX) / remPx();
      setWidth(side, startW + ((side === 'left') !== (document.documentElement.dir === 'rtl') ? d : -d), false);
    });
    function end(e) {
      if (!h.hasPointerCapture(e.pointerId)) return;
      h.releasePointerCapture(e.pointerId);
      body.classList.remove('shell-resizing');
      save();
      syncForm();
    }
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);
    h.addEventListener('dblclick', function () { resetWidth(side); });
    h.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 2 : 0.5, d = 0;
      if (e.key === 'ArrowLeft') d = -step;
      else if (e.key === 'ArrowRight') d = step;
      else if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); resetWidth(side); return; }
      else return;
      e.preventDefault();
      e.stopPropagation();   // the apps pan the drawing with arrow keys
      setWidth(side, width(side) + ((side === 'left') !== (document.documentElement.dir === 'rtl') ? d : -d), true);
    });
  });

  function setWidth(side, w, persist) {
    s[side] = clampW(side, w);
    layout();
    if (persist) { save(); syncForm(); }
  }
  function resetWidth(side) {
    s[side] = null;
    layout();
    save();
    syncForm();
  }

  function placeHandles() {
    var mr = main.getBoundingClientRect();
    ['left', 'right'].forEach(function (side) {
      var h = handles[side];
      if (!h) return;
      var p = panels[side];
      h.hidden = !threeCols || p.hidden || p.offsetParent === null;
      if (h.hidden) return;
      var r = p.getBoundingClientRect();
      var rtl = document.documentElement.dir === 'rtl';   // LANG-35: in RTL the first column sits at the right, so its inner edge is its LEFT edge
      var x = (side === 'left') !== rtl ? r.right - mr.left : r.left - mr.left;
      h.style.left = x + 'px';
      h.style.top = (r.top - mr.top + main.scrollTop) + 'px';
      h.style.height = r.height + 'px';
      var w = width(side);
      h.setAttribute('aria-valuenow', String(w));
      h.setAttribute('aria-valuetext', T('shell.settings.width', { n: w }));
    });
  }

  var raf = 0;
  function relayoutSoon() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(layout);
  }
  window.addEventListener('resize', relayoutSoon);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () { requestAnimationFrame(placeHandles); });
    ro.observe(main);
    if (panels.left) ro.observe(panels.left);
    if (panels.right) ro.observe(panels.right);
  }
  // Toolbars that show/hide (screen modes, app state) move the panels without resizing <main>.
  new MutationObserver(relayoutSoon).observe(body, { attributes: true, attributeFilter: ['class'] });


  /* ---------------- Toolbar: display and order ---------------- */
  var tb = null;
  for (var ti = 0; ti < main.children.length; ti++) {
    if (main.children[ti].getAttribute('role') === 'toolbar') { tb = main.children[ti]; break; }
  }
  if (!tb) tb = main.querySelector('[role="toolbar"][data-toolbar]');
  if (tb) tb.classList.add('shell-tb');
  /** In the page and drawn (offsetParent is null for the fixed bars of the "bars hidden" screen mode, so not that). */
  function shown(el) { return !el.hidden && el.getClientRects().length > 0; }

  function groupsOf() {
    return tb ? Array.prototype.filter.call(tb.children, function (c) { return c.getAttribute('role') === 'group'; }) : [];
  }
  /** Containers whose children are tools: each group's row, or the toolbar itself when it has no groups. */
  function rowsOf() {
    var g = groupsOf();
    if (!g.length) return tb ? [tb] : [];
    return g.map(function (grp) { return grp.querySelector('[class$="-tool-row"]'); }).filter(Boolean);
  }
  /** A group's saved key: data-tb-key when the app gives one (stable across languages — give it the English group name,
   *  so orders saved before the app moved to language files still apply), else its aria-label. */
  function groupKey(g) { return 'g:' + (g.getAttribute('data-tb-key') || g.getAttribute('aria-label')); }
  function rowKey(row) {
    var g = row.closest('[role="group"]');
    return g && g !== row ? groupKey(g) : 'toolbar';
  }
  function toolsOf(row) {
    return Array.prototype.filter.call(row.children, function (c) {
      return c.tagName !== 'INPUT' && c.getAttribute('role') !== 'group';
    });
  }
  function dataKey(el) {
    var n = el.getAttributeNames().filter(function (a) { return a.indexOf('data-') === 0 && a.indexOf('data-bs-') !== 0; })[0];
    return n ? n + '=' + el.getAttribute(n) : null;
  }
  function itemKey(el, i, all) {
    if (el.getAttribute('role') === 'group') return groupKey(el);
    var k = dataKey(el);
    var inner = el.querySelectorAll('*');
    for (var j = 0; !k && j < inner.length; j++) k = dataKey(inner[j]);   // e.g. a label around a select
    if (k) return k;
    // Separators and other unnamed bits: by kind and position among their kind.
    var same = all.filter(function (x) { return x.className === el.className; });
    return 'c:' + el.className + ':' + same.indexOf(el);
  }
  function keysOf(list) { return list.map(function (el, i) { return itemKey(el, i, list); }); }

  /** Put `list` (children of `parent`) in saved order; items not in `saved` keep their slots. */
  function reorder(parent, list, saved) {
    if (!saved || !saved.length || !list.length) return;
    var keys = keysOf(list), byKey = {};
    list.forEach(function (el, i) { byKey[keys[i]] = el; });
    var known = saved.filter(function (k) { return byKey[k]; }).map(function (k) { return byKey[k]; });
    var savedSet = {};
    saved.forEach(function (k) { savedSet[k] = 1; });
    var out = [], ki = 0;
    list.forEach(function (el, i) { out.push(savedSet[keys[i]] ? known[ki++] : el); });
    var anchor = list[list.length - 1].nextSibling;
    out.forEach(function (el) { parent.insertBefore(el, anchor); });
  }
  var original = null;   // the server's order, for "Original order"
  function snapshot() {
    return { groups: groupsOf().slice(), rows: rowsOf().map(function (r) { return { row: r, items: toolsOf(r).slice() }; }) };
  }
  function applyOrder() {
    if (!tb || !s.order) return;
    if (s.order.groups) reorder(tb, groupsOf(), s.order.groups);
    rowsOf().forEach(function (r) {
      var saved = s.order.rows && s.order.rows[rowKey(r)];
      if (saved) reorder(r, toolsOf(r), saved);
    });
  }
  function saveOrder() {
    var rows = {};
    rowsOf().forEach(function (r) { rows[rowKey(r)] = keysOf(toolsOf(r)); });
    s.order = { groups: keysOf(groupsOf()), rows: rows };
    save();
  }
  function resetOrder(force) {
    if (!original || (UI && s.tbLock && force !== true)) return;
    // 2026-11-09: put the snapshot's own items back in their first order, and let every item that came later (an add-on's group or tool, a button the app drew after the
    // snapshot) stay right after the item it follows now. Only what is still a child of the same parent is moved: an app that rebuilt its toolbar (ModelCraft moves loose tools
    // into groups) must not have them flattened back, and a late item is never thrown to the front or the end.
    function restore(parent, originals, current) {
      var orig = originals.filter(function (el) { return el.parentNode === parent; }), isO = function (el) { return orig.indexOf(el) !== -1; };
      var anchor = new Map(), last = null, lead = [];
      current.forEach(function (el) { if (isO(el)) last = el; else if (last) { var l = anchor.get(last) || []; l.push(el); anchor.set(last, l); } else lead.push(el); });
      var out = lead.slice(); orig.forEach(function (el) { out.push(el); (anchor.get(el) || []).forEach(function (x) { out.push(x); }); });
      out.forEach(function (el) { parent.appendChild(el); });
    }
    restore(tb, original.groups, groupsOf());
    original.rows.forEach(function (o) { restore(o.row, o.items, toolsOf(o.row)); });
    s.order = null;
    save();
    relayoutSoon();
  }
  /** 0.8 CP.1(d): body[data-shell-tb-rows] = "1" | "2". A bar that already fits in two lines (or one) when wrapped stays as it is for "2":
   *  a two-row grid would only make it taller (CadCraft's data-rows-wrap rule). Measured with the attribute off. */
  function applyRows() {
    if (!DENSITY) return;
    var want = s.tbRows;
    // a layout's tool rows (app-workspace.js) are not .shell-tb: they read the person's choice itself, not the result measured below
    if (body.getAttribute('data-shell-tb-rows-pref') !== want) {
      body.setAttribute('data-shell-tb-rows-pref', want);
      window.dispatchEvent(new Event('cc-tb-rows'));
    }
    if ((want === '2' || want === 'auto') && tb && shown(tb)) {
      body.removeAttribute('data-shell-tb-rows');
      var tops = {}, n = 0;
      for (var i = 0; i < tb.children.length; i++) {
        var k = tb.children[i];
        if (!k.getClientRects().length) continue;
        var t = Math.round(k.getBoundingClientRect().top / 4);
        if (!tops[t]) { tops[t] = 1; n++; }
      }
      // 'auto' (0.11 UI.17): wrapped in one or two lines it stays; three or more fold to one row that scrolls sideways
      if (want === 'auto') want = n >= 3 ? '1' : 'wrap';
      else if (n <= 2) want = 'wrap';
    } else if (want === 'auto') want = 'wrap';
    if (want === 'wrap') body.removeAttribute('data-shell-tb-rows');
    else if (body.getAttribute('data-shell-tb-rows') !== want) body.setAttribute('data-shell-tb-rows', want);
  }
  window.addEventListener('resize', function () { if (s.tbRows === '2' || s.tbRows === 'auto') requestAnimationFrame(applyRows); });
  // 'auto': the layout may move the bar into a narrower place after start (Toolbox, Vector), so measure again when its box changes width.
  // Re-applying ends at the same size, so the observer settles after one round.
  if (TB_AUTO && tb && window.ResizeObserver) {
    var tbW = 0, tbPend = false;
    new ResizeObserver(function (en) {
      var w = Math.round(en[0].contentRect.width);
      if (s.tbRows !== 'auto' || w === tbW || tbPend) return;
      tbW = w; tbPend = true;
      requestAnimationFrame(function () { tbPend = false; applyRows(); });
    }).observe(tb);
  }
  function applyTb() {
    if (!tb) return;
    body.setAttribute('data-shell-tb', s.tb);
    body.classList.toggle('shell-tb-nogroups', !s.tbGroups);
    body.setAttribute('data-shell-tb-touch', s.tbTouch);
    applyRows();
    body.classList.toggle('shell-tb-locked', UI && !!s.tbLock);
    relayoutSoon();
  }

  /* Arrange mode: clicks on the toolbar do nothing; tools drag within their row, groups by their name. */
  var arranging = false, bar = null, drag = null;

  function startArrange() {
    if (!tb || arranging) return;
    if (UI && s.tbLock) {
      if (window.ccShellScreen) ccShellScreen.say(T('shell.tbmenu.why.locked'));
      return;
    }
    if (!shown(tb)) {
      if (window.ccShellScreen) ccShellScreen.say(T('shell.arrange.no_toolbar'));
      return;
    }
    arranging = true;
    body.classList.add('shell-arranging');
    if (window.ccShellScreen && ccShellScreen.reveal) ccShellScreen.reveal(true);   // bars hidden: out while arranging
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'shell-arrange-bar';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', T('shell.arrange.aria'));
      bar.innerHTML = '<p><i class="bi bi-arrows-move" aria-hidden="true"></i> </p><button type="button" class="btn-line btn-sm-cc" data-a="reset"></button>' +
        '<button type="button" class="btn-plot btn-sm-cc" data-a="done"></button>';
      bar.firstChild.appendChild(document.createTextNode(T('shell.arrange.hint')));
      bar.querySelector('[data-a="reset"]').textContent = T('shell.settings.tb.original');
      bar.querySelector('[data-a="done"]').textContent = T('shell.settings.done');
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.getAttribute('data-a') === 'reset') resetOrder(); else stopArrange();
      });
      body.appendChild(bar);
    }
    bar.hidden = false;
    groupsOf().forEach(function (g) { var l = g.querySelector('[class$="-tool-label"]'); if (l) { l.tabIndex = 0; l.setAttribute('aria-hidden', 'false'); } });
    rowsOf().forEach(function (r) { toolsOf(r).forEach(function (el) { if (el.tagName === 'DETAILS') el.open = false; }); });
    relayoutSoon();
    var first = tb.querySelector('button, summary');
    if (first) first.focus();
  }
  function stopArrange() {
    if (!arranging) return;
    arranging = false;
    body.classList.remove('shell-arranging');
    if (window.ccShellScreen && ccShellScreen.reveal) ccShellScreen.reveal(true);   // hidden bars go again once the pointer leaves
    if (bar) bar.hidden = true;
    groupsOf().forEach(function (g) { var l = g.querySelector('[class$="-tool-label"]'); if (l) { l.removeAttribute('tabindex'); l.setAttribute('aria-hidden', 'true'); } });
    saveOrder();
    relayoutSoon();
  }
  /** The draggable thing under an event target: a group (by its name) or a tool in a row. */
  function dragTarget(t) {
    if (!tb || !t.closest) return null;
    var label = t.closest('[class$="-tool-label"]');
    if (label && tb.contains(label)) return { el: label.closest('[role="group"]'), parent: tb, list: groupsOf };
    var rows = rowsOf();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var el = t;
      while (el && el.parentElement !== r) el = el.parentElement;
      if (el && toolsOf(r).indexOf(el) !== -1) return { el: el, parent: r, list: (function (row) { return function () { return toolsOf(row); }; })(r) };
    }
    return null;
  }
  function moveTo(d, x, y) {
    var items = d.list();
    var over = null;
    for (var i = 0; i < items.length; i++) {
      var rc = items[i].getBoundingClientRect();
      if (items[i] !== d.el && !items[i].hidden && x >= rc.left && x <= rc.right && y >= rc.top - 4 && y <= rc.bottom + 4) { over = items[i]; break; }
    }
    if (!over) return;
    var r = over.getBoundingClientRect();
    var after = x > r.left + r.width / 2;
    d.parent.insertBefore(d.el, after ? over.nextSibling : over);
  }
  if (tb) {
    tb.addEventListener('click', function (e) {
      if (!arranging) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    tb.addEventListener('pointerdown', function (e) {
      if (!arranging || e.button !== 0) return;
      var d = dragTarget(e.target);
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      drag = d;
      d.el.classList.add('shell-dragging');
      tb.setPointerCapture(e.pointerId);
    }, true);
    tb.addEventListener('pointermove', function (e) {
      if (drag) moveTo(drag, e.clientX, e.clientY);
    });
    var endDrag = function (e) {
      if (!drag) return;
      drag.el.classList.remove('shell-dragging');
      drag = null;
      if (tb.hasPointerCapture(e.pointerId)) tb.releasePointerCapture(e.pointerId);
      saveOrder();
    };
    tb.addEventListener('pointerup', endDrag);
    tb.addEventListener('pointercancel', endDrag);
  }
  // Keys while arranging (capture: the apps use arrows and letters themselves).
  window.addEventListener('keydown', function (e) {
    if (!arranging) return;
    if (e.key === 'Escape' || e.key === 'Enter') {
      if (dlg.open) return;
      e.preventDefault(); e.stopPropagation(); stopArrange(); return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var d = document.activeElement && tb.contains(document.activeElement) ? dragTarget(document.activeElement) : null;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    var items = d.list(), i = items.indexOf(d.el);
    var j = i + (e.key === 'ArrowLeft' ? -1 : 1);
    if (j < 0 || j >= items.length) return;
    var f = document.activeElement;   // moving the node takes the focus away: give it back
    d.parent.insertBefore(d.el, e.key === 'ArrowLeft' ? items[j] : items[j].nextSibling);
    f.focus();
    saveOrder();
  }, true);

  /* ---------------- Screen mode on open ---------------- */
  var screenApi = window.ccShellScreen;
  function screenOnOpen() {
    if (!screenApi || s.screen === 'normal') return;
    if (s.screen === 'autohide') screenApi.goTo('autohide');   // the bars hide in the window at once
    if (!screenApi.canFull) return;
    screenApi.say(T('shell.screen.say.on_open', { app: dlg.getAttribute('data-app-name') }));
    var INTERACTIVE = 'button, a, input, select, textarea, label, summary, [contenteditable], [role="button"], [role="separator"], dialog';
    function first(e) {
      if (e.type === 'keydown' && (e.key === 'Escape' || /^(Control|Shift|Alt|Meta)$/.test(e.key) || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')))) return;
      if (e.type === 'keydown' && e.ctrlKey && e.shiftKey && (e.code === 'KeyF')) { off(); return; }   // the user picked a mode
      if (e.type === 'pointerdown' && e.target.closest && e.target.closest(INTERACTIVE)) return;
      off();
      screenApi.goTo(s.screen);
    }
    function off() {
      window.removeEventListener('pointerdown', first, true);
      window.removeEventListener('keydown', first, true);
    }
    window.addEventListener('pointerdown', first, true);
    window.addEventListener('keydown', first, true);
  }

  /* ---------------- Auto-focus panel (0.9, owner 2026-11-05) ----------------
   * "If I click Plant in the menu, the Plants content should expand and collapse all the other content sections in the panel."
   * One engine for every app and every panel: window.ccAutoFocus.register({ id, panel, mode, unit, heading, active, defaultId }) →
   *   { refresh(), reveal(unitId) }.
   *   mode 'sections'  each `unit` element (a section) in the panel is one fold: its `heading` child is the button, its other children fold
   *   mode 'flat'      the panel's children are grouped by `heading` elements (a heading and what follows up to the next heading)
   * Opening one shuts the others except the ones the person LOCKED (a lock by the caret). `active()` false = the panel looks as it always did.
   * The person turns the whole thing off in Settings › Global › Auto-focus panel (localStorage cc-autofocus = "off"); open and locked
   * states are remembered per panel (cc-autofocus-state / cc-autofocus-lock). Re-run refresh() after a panel draws its content again. */
  var AF = (function () {
    var KEY = 'cc-autofocus', STATE = 'cc-autofocus-state', LOCK = 'cc-autofocus-lock', ctls = [];
    var mem = { s: {}, l: {} }, byId = {};
    function enabled() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }
    /* Owner 2026-11-28, lab builds: "the carets are affecting all panel items -- it should only affect the section that it belongs to". A click (or Enter) on a
     * section's own heading or caret folds or opens THAT section only; the others stay as they are, and what a person left open stays open on the next visit.
     * The auto-focus itself is unchanged: a tool or a menu that reveals a section (reveal()) still opens it and shuts the unlocked others. */
    function own() { try { return !!document.body && document.body.classList.contains('shell-lab'); } catch (e) { return false; } }
    function toggleOwn(c, id, on) { c.manual = true; setOpen(c, id, on); paint(c, units(c)); if (on && c.onOpen) c.onOpen(id); }
    function read(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
    function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private window: this visit only */ } }
    function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; }
    /** 2026-11-09: a section with no remembered choice starts as it did before the folds: a <details> that was open, a section marked data-af-open (c.defOpen, filled by units()); the person's own saved choice always wins. */
    function isOpen(c, id) { var k = c.id + '/' + id, st; if (k in mem.s) return mem.s[k]; st = read(STATE); return k in st ? !!st[k] : !!(c.defOpen && c.defOpen[id]); }
    function setOpen(c, id, on) { var k = c.id + '/' + id; mem.s[k] = on; var st = read(STATE); st[k] = on; write(STATE, st); }
    function isLocked(c, id) { var k = c.id + '/' + id; return k in mem.l ? mem.l[k] : !!read(LOCK)[k]; }
    function setLocked(c, id, on) { var k = c.id + '/' + id; mem.l[k] = on; var st = read(LOCK); st[k] = on; write(LOCK, st); }

    /** A stable name for a section that did not get one: its first data-* attribute, else its classes without the generic ones. */
    function secKey(s, i) {
      var a = Array.prototype.filter.call(s.attributes, function (x) { return x.name.indexOf('data-') === 0 && x.name !== 'data-af-id'; })[0];
      if (a) return a.name.slice(5);
      var k = String(s.className).split(/\s+/).filter(function (x) { return x && !/-sec$/.test(x); }).join('-');
      return (k || 'sec') + '-' + i;
    }
    /** The heading of a section: a child heading, or the `*-sec-head` bar that holds one (with the section's own buttons beside it). */
    function headOf(sec, sel) {
      return Array.prototype.filter.call(sec.children, function (x) { return x.matches(sel) || (/(^|\s)\w+-sec-head(\s|$)/.test(String(x.className)) && x.querySelector('h1, h2, h3, h4')); })[0] || null;
    }
    function visible(u) { return !u.head.closest('[hidden]'); }

    /** First sight of a fold: remember how it started (a <details> that is open, or data-af-open) as its default. */
    function noteDefault(c, id, el) { c.defOpen = c.defOpen || {}; c.seenIds = c.seenIds || {}; if (c.seenIds[id]) return; c.seenIds[id] = 1; if (el.hasAttribute('data-af-open') || (el.tagName === 'DETAILS' && el.open)) c.defOpen[id] = true; }
    /** The folds of a panel now: [{ id, head, members[] }]. */
    function units(c) {
      var out = [], panel = c.panel, i;
      if (c.mode === 'details') {   // <details> groups: the browser keeps their content; we only decide which are open
        var ds = panel.querySelectorAll(':scope > ' + c.unit);
        for (i = 0; i < ds.length; i++) { var sm = ds[i].querySelector(':scope > summary'); if (sm) { var di = ds[i].getAttribute(c.idAttr || 'data-af-id') || secKey(ds[i], i); noteDefault(c, di, ds[i]); out.push({ id: di, head: sm, members: [], box: ds[i] }); } }
        if (c.mode === 'details' && c.unit.indexOf('section') === 0) {   // 2026-11-09: a plain section (title + body, no <details>) beside the folds is a fold too (MarkupCraft's Sheets)
          var ps = panel.querySelectorAll(':scope > section');
          for (i = 0; i < ps.length; i++) { if (ps[i].querySelector('details')) continue; var hh = headOf(ps[i], 'h1, h2, h3, h4'); if (hh) { var pid = ps[i].getAttribute('data-af-id') || secKey(ps[i], i); noteDefault(c, pid, ps[i]); c.defOpen = c.defOpen || {}; if (!(pid in (c.defSeen = c.defSeen || {}))) { c.defSeen[pid] = 1; c.defOpen[pid] = true; } } if (hh) out.push({ ext: true, id: ps[i].getAttribute('data-af-id') || secKey(ps[i], i), head: hh, members: Array.prototype.filter.call(ps[i].children, function (x) { return x !== hh; }) }); }
        }
      } else if (c.mode === 'flat') {
        var kids = Array.prototype.slice.call(panel.children), cur = null, seen = {};
        for (i = 0; i < kids.length; i++) {
          if (kids[i].matches(c.heading)) { var id = slug(kids[i].textContent); if (seen[id]) id += '-' + i; seen[id] = 1; cur = { id: id, head: kids[i], members: [] }; out.push(cur); }
          else if (cur) cur.members.push(kids[i]);
        }
      } else {
        var secs = panel.querySelectorAll(':scope > ' + c.unit + ', :scope > details');   // 2026-11-09: a <details> sub-section (DetailCraft's Grids, Levels, ...) is a fold like any section: same lock, caret and remembered state
        for (i = 0; i < secs.length; i++) {
          if (secs[i].tagName === 'DETAILS') {
            var sm1 = secs[i].querySelector(':scope > summary'); if (!sm1) continue;
            var di1 = secs[i].getAttribute('data-af-id') || secKey(secs[i], i); noteDefault(c, di1, secs[i]); out.push({ id: di1, head: sm1, members: [], box: secs[i], ext: true }); continue;
          }
          var h = headOf(secs[i], c.heading); if (!h) continue;
          var id2 = secs[i].getAttribute('data-af-id') || secKey(secs[i], i);
          // FX.727 (s-2340): a section marked data-af-free shows what is selected (TakeoffCraft's Item, Mark, Note). It starts open, only its own heading
          // folds it, and opening another section never shuts it: the properties of what you just clicked must not come up folded. Its state has its own
          // key (".free"), so a "closed" the one-open rule saved for it before does not count.
          var free = secs[i].hasAttribute('data-af-free');
          if (free) { id2 += '.free'; c.defOpen = c.defOpen || {}; c.defOpen[id2] = true; }
          noteDefault(c, id2, secs[i]); out.push({ id: id2, head: h, free: free, members: Array.prototype.filter.call(secs[i].children, function (x) { return x !== h; }) });
        }
      }
      return out;
    }
    function clear(c) {
      var heads = c.panel.querySelectorAll('[data-af]'), i;
      for (i = 0; i < heads.length; i++) {
        var h = heads[i]; h.removeAttribute('data-af'); h.removeAttribute('role'); h.removeAttribute('tabindex'); h.removeAttribute('aria-expanded');
        var b = h.querySelector(':scope > button[data-af-lock]'); if (b) b.remove();
      }
      var m = c.panel.querySelectorAll('.af-collapsed'); for (i = 0; i < m.length; i++) m[i].classList.remove('af-collapsed');
      var lk = c.panel.querySelectorAll('button[data-af-lock]'); for (i = 0; i < lk.length; i++) lk[i].remove();
    }
    function paint(c, us) {
      us.forEach(function (u) {
        var open = isOpen(c, u.id), locked = isLocked(c, u.id), h = u.head;
        h.setAttribute('data-af-id', u.id);
        if (!u.box) { h.setAttribute('data-af', open ? 'open' : 'closed'); h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', String(open)); }   // a <details> summary already is a button
        var b = h.querySelector(':scope > button[data-af-lock]');
        if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'af-lock'; b.setAttribute('data-af-lock', ''); b.innerHTML = '<i class="bi" aria-hidden="true"></i>'; h.appendChild(b); }
        b.setAttribute('aria-pressed', String(locked)); b.title = T(locked ? 'shell.af.unlock' : 'shell.af.lock'); b.setAttribute('aria-label', b.title);
        var ic = locked ? 'bi-lock' : 'bi-unlock';   // the lab icon set may have swapped the <i> for an <svg> (className is read-only there): redraw it only when the state changes
        if (b.getAttribute('data-af-icon') !== ic) { b.setAttribute('data-af-icon', ic); b.innerHTML = '<i class="bi ' + ic + '" aria-hidden="true"></i>'; }
        u.members.forEach(function (m) { m.classList.toggle('af-collapsed', !open); });
        if (u.box && u.box.open !== open) u.box.open = open;   // <details>: the browser hides and shows
      });
    }
    function refresh(c) {
      if (!enabled() || (c.active && !c.active())) { clear(c); return; }
      var us = units(c); if (!us.length) return;
      if (!c.settled && own()) c.settled = true;   // lab: what the person left open together stays open together
      if (!c.settled) {   // first time: sections left open together settle to one (+ the locked)
        c.settled = true;
        var kept = false;
        us.forEach(function (u) { if (isOpen(c, u.id) && !isLocked(c, u.id)) { if (c.defOpen && c.defOpen[u.id]) return; if (kept) setOpen(c, u.id, false); else kept = true; } });
      }
      // a panel always has one section open (a new selection can bring headings that were never opened)
      var seen = us.filter(visible);
      // (a host that sets window.ccAutoFocusAllowNone, SuperCad Studio, lets every section be folded: nothing opens by itself)
      // 2026-11-09: on the first pass only the classic folds count (a sub-section that starts open must not leave the panel's own first section closed, as /use shows it); afterwards any open fold does (opening a sub-section closes the first one, and it must stay closed)
      var firstPass = !c.passed; c.passed = true;
      if (!window.ccAutoFocusAllowNone && !c.manual && seen.length && !seen.some(function (u) { return !u.free && (!firstPass || !u.ext) && isOpen(c, u.id); }) && seen.some(function (u) { return !u.free; })) setOpen(c, (seen.filter(function (u) { return u.id === c.defaultId; })[0] || seen.filter(function (u) { return !u.ext && !u.free; })[0] || seen.filter(function (u) { return !u.free; })[0]).id, true);
      paint(c, us);
    }
    function open(c, id, on, silent) {
      var us = units(c), self = us.filter(function (u) { return u.id === id; })[0];
      if (on && !(self && self.free)) us.forEach(function (u) { if (u.id !== id && !u.free && isOpen(c, u.id) && !isLocked(c, u.id)) setOpen(c, u.id, false); });
      setOpen(c, id, on);
      paint(c, us);
      if (on && !silent && c.onOpen) c.onOpen(id);   // a linked panel follows (the toolbox shows the group of the section in focus, and the other way round)
    }
    /** A section behind another tab of its palette stack: show that tab. */
    function front(el) {
      var slot = el.closest('.ws-palette-scroll[hidden]'); if (!slot) return;
      var a = Array.prototype.filter.call(slot.attributes, function (x) { return /^data-ws-.+-scroll$/.test(x.name); })[0]; if (!a) return;
      var name = a.name.slice(8, -7), box = slot.closest('.ws-palette, .ws-stack > section'), tab = box && box.querySelector('[data-ws-lower="' + name + '"]');
      if (tab) tab.click();
    }
    /** Focus hints (Settings > Global, on unless turned off): the panel's border flashes twice in the app's color. Timers, not a CSS animation, so a
     *  browser that asks for reduced motion still shows it. */
    var hints = [];
    function focusHint(el) {
      try { if (localStorage.getItem('cc-focushints') === 'off') return; } catch (e) { /* private window: on */ }
      var box = el.closest('.ws-palette, .ws-stack > section') || el.closest('section') || el;
      hints.forEach(clearTimeout); hints = [];
      document.querySelectorAll('.cc-focus-hint').forEach(function (x) { x.classList.remove('cc-focus-hint'); });
      [[0, true], [350, false], [600, true], [950, false]].forEach(function (step) { hints.push(setTimeout(function () { box.classList.toggle('cc-focus-hint', step[1]); }, step[0])); });
    }
    function register(o) {
      var c = { id: o.id, panel: o.panel, mode: o.mode || 'sections', unit: o.unit || 'section', heading: o.heading || 'h2', active: o.active, defaultId: o.defaultId, idAttr: o.idAttr, onOpen: o.onOpen };
      ctls.push(c);
      if (c.panel.setAttribute) c.panel.setAttribute('data-af-owned', '');
      function target(e) { var h = e.target.closest ? e.target.closest('[data-af]') : null; return h && c.panel.contains(h) ? h : null; }
      if (c.mode === 'details' || c.mode === 'sections') c.panel.addEventListener('toggle', function (e) {   // the browser opened or closed a group: follow it
        var d = e.target; if (!d || !d.matches || !d.matches(c.mode === 'sections' ? ':scope > details, details' : c.unit) || !c.panel.contains(d) || (c.mode === 'sections' && d.parentNode !== c.panel)) return;
        if (!enabled() || (c.active && !c.active())) return;
        var sm0 = d.querySelector(':scope > summary'), id = d.getAttribute(c.idAttr || 'data-af-id') || (sm0 && sm0.getAttribute('data-af-id')); if (!id) return;
        if (d.open === isOpen(c, id)) return;   // our own change (paint): already known
        if (d.open && own()) toggleOwn(c, id, true); else if (d.open) open(c, id, true); else { setOpen(c, id, false); paint(c, units(c)); }
      }, true);
      c.panel.addEventListener('click', function (e) {
        var lock = e.target.closest ? e.target.closest('button[data-af-lock]') : null, h = lock ? lock.parentNode : target(e);
        if (lock) e.preventDefault();   // inside a <summary>: the lock must not also fold the group
        if (!h || !h.getAttribute('data-af-id')) return;
        if (!lock && e.target.closest && e.target.closest('button, a, input, select, textarea, summary, label, [role="menuitem"]') && e.target.closest('button, a, input, select, textarea, summary, label, [role="menuitem"]') !== h) return;   // the section's own buttons keep their job
        var id = h.getAttribute('data-af-id');
        if (lock) { setLocked(c, id, !isLocked(c, id)); paint(c, units(c)); e.stopPropagation(); return; }
        if (own()) { toggleOwn(c, id, h.getAttribute('data-af') !== 'open'); return; }
        open(c, id, h.getAttribute('data-af') !== 'open');
      });
      c.panel.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest && e.target.closest('button[data-af-lock]')) return;
        var h = target(e); if (!h || e.target !== h) return;
        e.preventDefault(); if (own()) toggleOwn(c, h.getAttribute('data-af-id'), h.getAttribute('data-af') !== 'open'); else open(c, h.getAttribute('data-af-id'), h.getAttribute('data-af') !== 'open');
      });
      refresh(c);
      var api = { refresh: function () { refresh(c); }, reveal: function (id, silent) {
          if (c.active && !c.active()) return;
          var fold = enabled();   // Auto-focus panel off: nothing folds, but the section a tool needs is still brought to the front
          if (fold) { c.settled = true; open(c, id, true, silent); }
          var h = c.panel.querySelector('[data-af-id="' + id + '"]') || c.panel.querySelector('section[data-af-id="' + id + '"]'); if (!h) return;
          if (!silent) front(h);
          if ((fold || !silent) && h.scrollIntoView) h.scrollIntoView({ block: c.mode === 'details' ? 'start' : 'nearest' });
          if (!silent) focusHint(h);
        }, setOnOpen: function (f) { c.onOpen = f; } };
      byId[c.id] = api;
      return api;
    }
    window.addEventListener('cc-autofocus-changed', function () { ctls.forEach(refresh); });

    /** Every app's side panels, with no per-app code: an `aside` panel with two or more sections that each start with a heading folds, unless the
     *  app registered it itself or marked it data-af-skip (tab panels are left alone). Redrawn headings are painted again (a childList watch on each
     *  section and on the panel: nothing deeper, so typing and canvases never wake it). */
    function auto() {
      var asides = document.querySelectorAll('aside[class*="-panel"]');
      Array.prototype.forEach.call(asides, function (panel, n) {
        if (panel.hasAttribute('data-af-owned') || panel.hasAttribute('data-af-skip')) return;
        var secs = Array.prototype.filter.call(panel.children, function (x) { return (x.tagName === 'SECTION' && x.getAttribute('role') !== 'tabpanel' && !!headOf(x, 'h1, h2, h3, h4')) || (x.tagName === 'DETAILS' && !!x.querySelector(':scope > summary')); });
        if (secs.length < 2) {   // panels whose sections are each one <details> (MarkupCraft): the details are the folds
          var dts = panel.querySelectorAll(':scope > section > details');
          if (dts.length >= 2) {
            var app0 = (document.querySelector('[data-app-settings]') || document.body).getAttribute('data-app') || 'app';
            var side0 = (String(panel.className).match(/(\w+)-(left|right)\b/) || [0, 0, 'p' + n])[2];
            var api0 = register({ id: 'auto-' + app0 + '-' + side0, panel: panel, mode: 'details', unit: 'section > details' });
            var q0 = false, mo0 = new MutationObserver(function () { if (q0) return; q0 = true; requestAnimationFrame(function () { q0 = false; api0.refresh(); }); });
            mo0.observe(panel, { childList: true });
          }
          return;
        }
        var app = (document.querySelector('[data-app-settings]') || document.body).getAttribute('data-app') || 'app';
        var side = (String(panel.className).match(/(\w+)-(left|right)\b/) || [0, 0, 'p' + n])[2];
        var api = register({ id: 'auto-' + app + '-' + side, panel: panel, mode: 'sections', unit: 'section', heading: 'h1, h2, h3, h4' });
        var queued = false, again = function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; api.refresh(); }); };
        var mo = new MutationObserver(again);
        mo.observe(panel, { childList: true });
        secs.forEach(function (s) { mo.observe(s, { childList: true, attributes: true, attributeFilter: ['hidden'] }); });
      });
    }
    /** Commands that work with a panel section open it (owner 2026-11-05): choosing the tool brings its section into focus and the others close.
     *  [data-attribute, value pattern, panel side, section id]; the section id is the one `auto` gave it (a data-af-id on the section, else its first data-* name). */
    var LINKS = {
      cadcraft: [['cmd', /^(PARAMETERS|DIMCONSTRAINT|GEOMCONSTRAINT|AUTOCONSTRAIN|GC[A-Z]+)$/, 'right', 'params-sec']],
      takeoffcraft: [['tool', /^(linear|area|circle|room|path|cutout|count|autocount|legend|cadgeom)$/, 'right', 'items'], ['tool', /^(note|cloud|highlight)$/, 'right', 'notes-sec']],
      modelcraft: [['tool', /^paint$/, 'right', 'colors']]
    };
    document.addEventListener('click', function (e) {
      var app = (document.querySelector('[data-app-settings]') || document.body).getAttribute('data-app'), rules = LINKS[app];
      if (!rules || !enabled() || !e.target.closest) return;
      var b = e.target.closest('[data-cmd], [data-tool], [data-act]'); if (!b) return;
      for (var i = 0; i < rules.length; i++) {
        var v = b.getAttribute('data-' + rules[i][0]);
        if (v && rules[i][1].test(v)) { var ctl = byId['auto-' + app + '-' + rules[i][2]]; if (ctl) ctl.reveal(rules[i][3]); return; }
      }
    }, true);
    if (document.readyState === 'complete') setTimeout(auto, 0); else window.addEventListener('load', function () { setTimeout(auto, 0); });
    return { register: register, auto: auto, enabled: enabled, get: function (id) { return byId[id] || null; } };
  })();
  window.ccAutoFocus = AF;

  /* ---------------- Tooltips for cut-off text ---------------- */
  var tipTimer = 0, tipEl = null, tip = null;
  var SKIP = 'input, select, textarea, [contenteditable], .shell-split';   // i18n-ignore (selector)

  function cutOff(el) {
    if (el.scrollWidth - el.clientWidth < 1) return false;
    var cs = getComputedStyle(el);
    return cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible';
  }
  function findCutOff(t) {
    for (var n = t, i = 0; n && n.nodeType === 1 && n !== main && n !== body && i < 4; n = n.parentElement, i++) {
      if (n.matches(SKIP)) return null;
      if (cutOff(n)) return n;
    }
    return null;
  }
  function hideTip() {
    clearTimeout(tipTimer);
    if (tipEl && window.ccTooltips) window.ccTooltips.hide();
    tipEl = null;
  }
  function showTip(el) {
    if (!window.ccTooltips || !el.isConnected) return;
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    var title = (el.getAttribute('title') || el.getAttribute('data-bs-title') || '').trim();
    if (title && title !== text && text.indexOf(title) === -1) text = title.indexOf(text) !== -1 ? title : text + ' — ' + title;
    if (!text) return;
    tipEl = el;
    window.ccTooltips.showText(el, text, 0);   // the one tooltip engine (app-tooltips.js)
  }
  function consider(target, delay) {
    if (!s.tips) return;
    var el = findCutOff(target);
    if (el === tipEl) return;
    hideTip();
    if (el) tipTimer = setTimeout(function () { showTip(el); }, delay);
  }
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch' || body.classList.contains('shell-resizing')) return;
    if (dlg.contains(e.target)) return;
    consider(e.target, 300);
  });
  document.addEventListener('pointerout', function (e) {
    if (tipEl && (!e.relatedTarget || !tipEl.contains(e.relatedTarget))) hideTip();
  });
  document.addEventListener('focusin', function (e) {
    if (e.target.closest && e.target.closest('[data-app-settings]')) return;
    consider(e.target, 0);
  });
  document.addEventListener('focusout', hideTip);
  ['pointerdown', 'wheel', 'keydown'].forEach(function (t) { document.addEventListener(t, hideTip, true); });
  document.addEventListener('scroll', hideTip, true);

  /* ---------------- The dialog ---------------- */
  var btn = document.querySelector('[data-settings-open]');

  /* First-time tours (0.7): site-wide like the theme (localStorage cc-tours = 'off'; on = no entry). Every app that has a
   * tour reads the same key before it starts one by itself; never part of this app's Reset. */
  var TOURS_KEY = 'cc-tours';
  function toursOn() { try { return localStorage.getItem(TOURS_KEY) !== 'off'; } catch (e) { return true; } }
  function setToursOn(on) { try { if (on) localStorage.removeItem(TOURS_KEY); else localStorage.setItem(TOURS_KEY, 'off'); } catch (e) {} }
  /* Start tip (2026-11-12): per app, the same key app-start-tip.js writes ('Don't show this again'); no entry = shown. */
  function hintKey() { return 'cc-hint-closed:' + (dlg.getAttribute('data-app') || 'app'); }
  function hintOn() { try { return localStorage.getItem(hintKey()) !== '1'; } catch (e) { return true; } }
  function setHintOn(on) { if (window.ccStartTip) { window.dispatchEvent(new CustomEvent('cc-start-tip-set', { detail: { on: on } })); return; } try { if (on) localStorage.removeItem(hintKey()); else localStorage.setItem(hintKey(), '1'); } catch (e) {} }
  /* Messages you hid (2026-11-12, lab: app-settings.inc prints [data-hidden-set] for dev builds only). Each "Don't show this again" /
   * "Don't ask again" the shell remembers, read from the keys their own files write; Show again forgets that choice:
   *   cc-hint-closed:<app> = '1'  the start card (app-start-tip.js; this app through setHintOn, other apps by key)
   *   cc-newhere = done|skipped  the "I'm new" offer (app-newhere.js)
   *   cc-fit = 'never'           the "menus too tall" question (app-fit.js; window.ccFit.reset() when loaded) */
  function hiddenItems() {
    var out = [], me = hintKey(), others = [];
    try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('cc-hint-closed:') === 0 && k !== me && localStorage.getItem(k) === '1') others.push(k); }
      if (!hintOn()) out.push({ id: 'start', label: T('shell.hidden.start', { app: dlg.getAttribute('data-app-name') || '' }), undo: function () { setHintOn(true); if (form.elements.startTips) form.elements.startTips.checked = true; } });
      if (others.length) out.push({ id: 'start-other', label: T('shell.hidden.start_other', { n: others.length }), undo: function () { others.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); } });
      if (localStorage.getItem('cc-newhere')) out.push({ id: 'newhere', label: T('shell.hidden.newhere'), undo: function () { try { localStorage.removeItem('cc-newhere'); } catch (e) {} } });
      if (localStorage.getItem('cc-fit') === 'never') out.push({ id: 'fit', label: T('shell.hidden.fit'), undo: function () { if (window.ccFit && window.ccFit.reset) window.ccFit.reset(); else try { localStorage.removeItem('cc-fit'); } catch (e) {} } });
    } catch (e) { /* storage blocked: nothing remembered, nothing to list */ }
    return out;
  }
  function hiddenRender() {
    var set = form.querySelector('[data-hidden-set]'); if (!set) return;
    var ul = set.querySelector('[data-hidden-list]'), none = set.querySelector('[data-hidden-none]'), all = set.querySelector('[data-hidden-all]'), items = hiddenItems();
    ul.textContent = '';
    items.forEach(function (it) {
      var li = document.createElement('li'); li.className = 'shell-hidden-row';
      var sp = document.createElement('span'); sp.textContent = it.label;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-line btn-sm-cc'; b.textContent = T('shell.hidden.again');
      b.addEventListener('click', function () { it.undo(); hiddenRender(); if (window.ccShellScreen) ccShellScreen.say(T('shell.hidden.done', { what: it.label })); });
      li.appendChild(sp); li.appendChild(b); ul.appendChild(li);
    });
    ul.hidden = !items.length; none.hidden = !!items.length; all.hidden = items.length < 2;
    if (!all.__wired) { all.__wired = true; all.addEventListener('click', function () { hiddenItems().forEach(function (it) { it.undo(); }); hiddenRender(); if (window.ccShellScreen) ccShellScreen.say(T('shell.hidden.done_all')); }); }
  }
  /* Workspace layout (0.7, owner 2026-10-24): one choice for every app, like the theme (localStorage cc-workspace: standard | docked |
   * toolbox; no entry = standard). An app that has the chosen layout (manifest "workspaces") listens for 'cc-workspace' on window
   * and reads window.ccShellWorkspace.get(); one without it keeps its standard layout. Another window's change arrives too. */
  /* 0.7 WS.17: a value is a built-in layout's id, addon:<id> (an add-on of kind workspace in this build) or file:<id> (a file the
   * person imported, kept in cc-workspace-files); the layout engine (assets/js/app-workspace.js) registers itself here with
   * register(api) so Settings can list its layouts, import, export and remove them. Without the engine the list stays hidden. */
  var WS_KEY = 'cc-workspace', WS_RE = /^(standard|file:[a-z][a-z0-9-]{1,39}|addon:[a-z0-9][a-z0-9.-]{1,79}|[a-z][a-z0-9-]{1,39})$/, wsApi = null;
  /* 0.9 FX.82 (owner 2026-11-06): a layout for this app alone. localStorage cc-workspace-app = {<app slug>: layout}; an entry wins over the
   * global choice for that app, no entry = follows the global one. SuperCad Studio hosts the apps, so its slug is the active app's
   * (window.ccWorkspaceAppSlug, set by Studio): the layout follows whichever app you are working in. */
  var WSA_KEY = 'cc-workspace-app';
  function wsAppSlug() { try { var f = window.ccWorkspaceAppSlug && window.ccWorkspaceAppSlug(); if (f) return String(f); } catch (e) {} return dlg.getAttribute('data-app') || ''; }
  function wsAppMap() { try { var o = JSON.parse(localStorage.getItem(WSA_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  /* 2026-12-03: Simple is one layout for every app; a choice saved as simple-<app> (0.12, one per app) reads as it */
  function wsOne(v) { return typeof v === 'string' && /^simple-[a-z0-9-]+$/.test(v) ? 'simple' : v; }
  function wsAppOwn() { var v = wsOne(wsAppMap()[wsAppSlug()]); return typeof v === 'string' && WS_RE.test(v) ? v : null; }
  /* Owner 2026-11-28: the layout for someone with nothing stored (#cc-workspace "default", app-shell.inc; '' = classic as before). With a default, picking
   * the classic layout is stored as 'standard' (it used to be "no entry"), so the pick is kept. Not under automation: page tests start on classic. */
  var WS_DEFAULT = (function () { try { if (navigator.webdriver) return ''; var d = (JSON.parse((document.getElementById('cc-workspace') || {}).textContent || 'null') || {})['default']; return typeof d === 'string' && WS_RE.test(d) ? d : ''; } catch (e) { return ''; } })();
  function wsGlobal() { try { var v = wsOne(localStorage.getItem(WS_KEY)); return v && WS_RE.test(v) ? v : (WS_DEFAULT || 'standard'); } catch (e) { return WS_DEFAULT || 'standard'; } }
  function wsChoice() { return wsAppOwn() || wsGlobal(); }
  function wsAppSave(v) {
    var m = wsAppMap(), k = wsAppSlug(); if (!k) return;
    if (v) m[k] = v; else delete m[k];
    try { if (Object.keys(m).length) localStorage.setItem(WSA_KEY, JSON.stringify(m)); else localStorage.removeItem(WSA_KEY); } catch (e) {}
    if (v) wsEverySave(k, false);
  }
  /* 0.11 UI.7 (1), lab (dev) builds only (rule 62: app-settings.inc prints the "This app" / "Every app" radios there, the FX.82 checkbox elsewhere):
   * the pick is this app's by default. cc-workspace-app {<slug>: layout} first, the global cc-workspace as the fallback; cc-workspace-every = [slugs]
   * that chose "Every app" (so an app with no layout of its own yet still shows "This app" and keeps the next pick for itself). */
  var WSE_KEY = 'cc-workspace-every', wsScoped = !!form.querySelector('[data-ws-scope]');
  function wsEvery() { try { var a = JSON.parse(localStorage.getItem(WSE_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }) : []; } catch (e) { return []; } }
  function wsEverySave(k, on) {
    if (!wsScoped || !k) return;
    var a = wsEvery().filter(function (x) { return x !== k; }); if (on) a.push(k);
    try { if (a.length) localStorage.setItem(WSE_KEY, JSON.stringify(a)); else localStorage.removeItem(WSE_KEY); } catch (e) {}
  }
  /** 'app' (this app keeps its own pick: the default) or 'all' (it follows the choice for every app). */
  function wsScope() { return wsAppOwn() ? 'app' : wsEvery().indexOf(wsAppSlug()) >= 0 ? 'all' : 'app'; }
  function setWsScope(v) {
    var k = wsAppSlug(); if (!k) return;
    if (v === 'all') { wsAppSave(null); wsEverySave(k, true); }
    else { wsEverySave(k, false); wsAppSave(wsChoice()); }
    wsMark(); wsTell();
  }
  function wsTell() { window.dispatchEvent(new CustomEvent('cc-workspace', { detail: { layout: wsChoice() } })); }
  /** 0.11 FX.304 / FX.306 (rule 62: lab only): what the chosen style leaves out in THIS app, said under the picker instead of dropping controls silently. */
  function wsCannot(v) {
    var p = form.querySelector('[data-ws-cannot]'); if (!p) return;
    var st = wsApi && wsApi.styles && wsApi.lab && wsApi.lab() ? wsApi.styles().filter(function (x) { return x.key === v && x.ok; })[0] : null;
    var parts = st ? st.cannot.map(function (c) { return T(c.key, c.vars); }) : [];
    p.hidden = !parts.length; p.textContent = parts.length ? T('shell.ws.cannot', { app: dlg.getAttribute('data-app-name') || '', what: parts.join('; ') }) : '';
  }
  function wsMark() {
    var v = wsChoice(); form.querySelectorAll('input[name="workspace"]').forEach(function (r) { r.checked = r.value === v; });
    /* Owner 2026-12-14 (/use: "there isn't a selected interface style by default ... BAD"): a stored choice this build does not list (a layout
     * picked in /lab, same browser storage) ticked nothing and left the box blank. Tick the layout that is running, else the default, else classic. */
    if (!form.querySelector('input[name="workspace"]:checked')) {
      var run = window.ccWorkspaceEngine && window.ccWorkspaceEngine.layout;
      [run, WS_DEFAULT, 'standard'].some(function (k) { var r = k && form.querySelector('input[name="workspace"][value="' + k + '"]:not([disabled])'); if (r) { r.checked = true; v = k; } return !!r; });
    }
    wsCur(); wsCannot(v);
    var c = form.querySelector('[data-ws-perapp]'); if (c) c.checked = !!wsAppOwn();
    if (wsScoped) { var sc = wsScope(); form.querySelectorAll('[data-ws-scope]').forEach(function (r) { r.checked = r.value === sc; }); }
    var n = form.querySelector('[data-ws-perapp-name]'); if (n) n.textContent = wsAppSlug() === dlg.getAttribute('data-app') ? (dlg.getAttribute('data-app-name') || '') : wsAppSlug();
  }
  /* 0.9 FX.83 (owner 2026-11-06): the layout list is a drop-down; the trigger shows the chosen layout (icon, name, hint), the pop-up holds the
   * radios (so the pick, the extras list and the keyboard work as before). Esc / a pick / a click elsewhere closes it. */
  var wsPick = form.querySelector('[data-ws-pick]'), wsTrig = wsPick && wsPick.querySelector('[data-ws-trigger]'), wsPop = wsPick && wsPick.querySelector('[data-ws-pop]');
  function wsCur() {
    if (!wsTrig) return;
    var cur = wsTrig.querySelector('[data-ws-cur]'), r = form.querySelector('input[name="workspace"]:checked'), lab = r && r.closest('label');
    cur.textContent = '';
    if (!lab) return;
    Array.prototype.forEach.call(lab.childNodes, function (n) {
      if (n === r || (n.classList && n.classList.contains('shell-ws-remove'))) return;
      cur.appendChild(n.cloneNode(true));
    });
  }
  function wsOpen(on, focus) {
    if (!wsPick) return;
    wsPick.classList.toggle('is-open', !!on); wsTrig.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on && focus) { var r = form.querySelector('input[name="workspace"]:checked:not(:disabled)') || wsPop.querySelector('input[name="workspace"]:not(:disabled)'); if (r) r.focus(); }
    else if (!on && focus) wsTrig.focus();
  }
  if (wsPick) {
    wsPick.classList.add('is-js');
    wsTrig.addEventListener('click', function () { wsOpen(!wsPick.classList.contains('is-open'), true); });
    wsTrig.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); wsOpen(true, true); } });
    wsPop.addEventListener('change', function (e) { if (e.target && e.target.name === 'workspace') setTimeout(function () { wsOpen(false, true); }, 0); });
    wsPick.addEventListener('keydown', function (e) { if (e.key === 'Escape' && wsPick.classList.contains('is-open')) { e.stopPropagation(); e.preventDefault(); wsOpen(false, true); } });
    document.addEventListener('pointerdown', function (e) { if (wsPick.classList.contains('is-open') && !wsPick.contains(e.target)) wsOpen(false, false); });
    dlg.addEventListener('close', function () { wsOpen(false, false); });
  }
  function setWs(v) {
    if (!v || !WS_RE.test(v)) v = 'standard';
    if (wsAppOwn() || (wsScoped && wsScope() === 'app')) wsAppSave(v);   // this app has its own (UI.7 lab: or keeps its own by default): the pick is for it alone
    else { try { if (v === 'standard' && !WS_DEFAULT) localStorage.removeItem(WS_KEY); else localStorage.setItem(WS_KEY, v); } catch (e) {} }
    wsMark();
    wsTell();
  }
  function setWsPerApp(on) { wsAppSave(on ? wsChoice() : null); wsMark(); wsTell(); }
  form.addEventListener('change', function (e) { if (e.target && e.target.matches && e.target.matches('[data-ws-perapp]')) setWsPerApp(e.target.checked); if (e.target && e.target.matches && e.target.matches('[data-ws-scope]') && e.target.checked) setWsScope(e.target.value); });
  window.addEventListener('cc-workspace-app', function () { wsMark(); wsTell(); });   // Studio: the active app changed
  window.addEventListener('storage', function (e) { if (e.key === WSA_KEY || e.key === WSE_KEY) { wsMark(); wsTell(); } });
  function wsSay(text) { var m = form.querySelector('[data-ws-io-msg]'); if (m) m.textContent = text || ''; }
  /** The layouts from add-ons and imported files, after the three built-ins (radios like theirs; an imported one can be removed). */
  function wsRender() {
    var box = form.querySelector('[data-ws-extra]'), list = form.querySelector('[data-ws-extra-list]');
    if (!box || !list || !wsApi) return;
    /* 0.11 FX.309 (rule 62: lab / data-cc-ws-edit only, the engine's lab()): a built-in style the page's list above does not carry (Drafting) is offered here too */
    var lab = !!(wsApi.lab && wsApi.lab());
    var rows = wsApi.layouts().filter(function (l) { return l.ok && (l.source !== 'builtin' || (lab && ![].some.call(form.querySelectorAll('input[name="workspace"][value="' + l.key + '"]'), function (r) { return !list.contains(r); }))   /* the rows this list drew itself do not count: drawing twice used to wipe Drafting */); });
    list.textContent = '';
    rows.forEach(function (l) {
      var lab = document.createElement('label'); lab.className = 'shell-ws-opt';
      var r = document.createElement('input'); r.type = 'radio'; r.name = 'workspace'; r.value = l.key;
      var ic = document.createElement('i'); ic.className = 'bi ' + (l.source === 'file' ? 'bi-file-earmark-code' : l.source === 'builtin' ? 'bi-layout-text-window' : 'bi-puzzle'); ic.setAttribute('aria-hidden', 'true');
      var txt = document.createElement('span'), nm = document.createElement('span'); nm.className = 'shell-ws-name'; nm.textContent = l.name + ' ';
      if (l.source !== 'builtin') { var src = document.createElement('span'); src.className = 'shell-hint-text'; src.textContent = '(' + T(l.source === 'file' ? 'shell.ws.from.file' : 'shell.ws.from.addon') + ')'; nm.appendChild(src); }
      txt.appendChild(nm);
      if (l.hint) { var h = document.createElement('span'); h.className = 'shell-hint-text shell-ws-hint'; h.textContent = ' ' + l.hint; txt.appendChild(h); }
      lab.appendChild(r); lab.appendChild(document.createTextNode(' ')); lab.appendChild(ic); lab.appendChild(document.createTextNode(' ')); lab.appendChild(txt);
      if (l.source === 'file') {
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn-link-cc shell-ws-remove'; rm.setAttribute('data-ws-remove', l.key);
        rm.setAttribute('aria-label', T('shell.ws.remove', { name: l.name })); rm.title = T('shell.ws.remove', { name: l.name });
        var x = document.createElement('i'); x.className = 'bi bi-x-lg'; x.setAttribute('aria-hidden', 'true'); rm.appendChild(x); lab.appendChild(rm);
      }
      list.appendChild(lab);
    });
    box.hidden = !rows.length;
    ['[data-ws-io]', '[data-ws-io-hint]'].forEach(function (sel) { var n = form.querySelector(sel); if (n) n.hidden = false; });
    var arr = form.querySelector('[data-ws-arrange-row]'); if (arr) arr.hidden = !wsApi.arrange;   // WS.25: the engine's own dialog
    wsMark();
  }
  function wsImport(text) {
    if (!wsApi) return;
    var r = wsApi.importText(text);
    wsSay(r.message);
    if (r.ok) wsRender();
  }
  window.ccShellWorkspace = { get: wsChoice, set: setWs, setPerApp: setWsPerApp, hasOwn: function () { return !!wsAppOwn(); }, scope: wsScope, setScope: setWsScope,
    register: function (api) { wsApi = api; wsRender(); },
    importText: function (text) { if (!wsApi) return { ok: false }; var r = wsApi.importText(text); wsSay(r.message); if (r.ok) wsRender(); return r; } };
  if (window.ccWorkspaceEngine) { wsApi = window.ccWorkspaceEngine; }   // the app's layout engine started before this script
  /* Tool icons (0.9 DU.1, owner 2026-11-05): "Full colour" or "Outline" in a colour the person picks (colorized), or each app's own drawings.
   * localStorage cc-icons {style: full|outline|app, color: #rrggbb}; <html data-cc-icons> and --cc-icon-color carry it to the CSS (app-workspace.css),
   * and 'cc-icons' on window tells an engine that is already running. The set itself is assets/js/app-workspace-icons.js. */
  var IC_KEY = 'cc-icons', IC_STYLES = ['full', 'outline', 'theme', 'app'], IC_DEFAULT = '#1b7fb5', IC_LAYERS = ['red', 'blue', 'orange', 'magenta', 'ochre', 'green', 'violet', 'cyan'];
  function icRead() { try { var o = JSON.parse(localStorage.getItem(IC_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function icStyle() { var s = icRead().style; return IC_STYLES.indexOf(s) >= 0 ? s : document.body && document.body.classList.contains('shell-icons-final') ? 'app' : 'full'; }
  function icColor() { var c = icRead().color; return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : ''; }
  /** 0.11 UI.15: Theme colour's hue: '' = the app's own colour, a layer name, or #rrggbb (same rule as app-workspace-icons.js iconThemeColor). */
  function icTheme() { var c = icRead().themeColor; return typeof c === 'string' && (IC_LAYERS.indexOf(c) >= 0 || /^#[0-9a-fA-F]{6}$/.test(c)) ? c : ''; }
  function icLabels() { return icRead().labels === true; }
  /** Owner 2026-11-22: with no colour of your own, outline icons take the app's colour (--layer, the colour of the Settings eyebrows),
   *  not a fixed blue. Read as #rrggbb for the colour picker and the contrast check. */
  function icAppHex() {
    try {
      var v = getComputedStyle(document.body || document.documentElement).getPropertyValue('--layer').trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
      if (/^#[0-9a-fA-F]{3}$/.test(v)) return ('#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toLowerCase();
      if (v) { var x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = v; var f = String(x.fillStyle); if (/^#[0-9a-fA-F]{6}$/.test(f)) return f.toLowerCase(); }
    } catch (e) {}
    return IC_DEFAULT;
  }
  function icApply() {
    var r = document.documentElement; r.setAttribute('data-cc-icons', icStyle());
    var c = icColor(); if (c) r.style.setProperty('--cc-icon-color', c); else r.style.removeProperty('--cc-icon-color');
    var t = icTheme(); if (t) r.style.setProperty('--cc-icon-theme', t.charAt(0) === '#' ? t : 'var(--layer-' + t + ')'); else r.style.removeProperty('--cc-icon-theme');
    if (icLabels()) r.setAttribute('data-cc-icon-labels', '1'); else r.removeAttribute('data-cc-icon-labels');
  }
  function icMark() {
    var s = icStyle(), c = icColor();
    form.querySelectorAll('input[name="icons"]').forEach(function (r) { r.checked = r.value === s; });
    var pick = form.querySelector('[data-icons-color]'); if (pick) { pick.value = c || icAppHex(); pick.disabled = s !== 'outline'; }
    var rst = form.querySelector('[data-icons-reset]'); if (rst) rst.disabled = s !== 'outline' || !c;
    var th = icTheme(), sel = form.querySelector('[data-icons-theme]');
    if (sel) { sel.value = !th ? '' : th.charAt(0) === '#' ? 'custom' : th; sel.disabled = s !== 'theme'; }
    var hex = form.querySelector('[data-icons-theme-hex]'); if (hex) { hex.value = th.charAt(0) === '#' ? th : IC_DEFAULT; hex.disabled = s !== 'theme' || th.charAt(0) !== '#'; }
    var lb = form.querySelector('[data-icons-labels]'); if (lb) { lb.checked = icLabels(); lb.disabled = s === 'app'; }
    var ck = form.querySelector('[data-icons-check]');   // contrast of the picked colour against both sheets (3:1 is the bar for a graphic)
    if (ck) {
      var pick = s === 'outline' ? (c || icAppHex()) : (s === 'theme' && th.charAt(0) === '#' ? th : ''), chk = pick && window.ccIconColorCheck ? window.ccIconColorCheck(pick) : null;
      ck.textContent = chk ? chk.light + ' : 1 / ' + chk.dark + ' : 1' + (chk.ok ? '' : ' (' + chk.fails.join(', ') + ' below 3 : 1)') : '';
      ck.hidden = !chk; ck.setAttribute('data-ok', chk && chk.ok ? '1' : '0');
    }
    icPreview();
  }
  function icSet(patch) {
    var o = icRead(); if (patch.style && IC_STYLES.indexOf(patch.style) >= 0) o.style = patch.style;
    if ('themeColor' in patch) { if (patch.themeColor && (IC_LAYERS.indexOf(patch.themeColor) >= 0 || /^#[0-9a-fA-F]{6}$/.test(patch.themeColor))) o.themeColor = patch.themeColor; else delete o.themeColor; }
    if ('labels' in patch) { if (patch.labels) o.labels = true; else delete o.labels; }
    if ('color' in patch) { if (patch.color && /^#[0-9a-fA-F]{6}$/.test(patch.color)) o.color = patch.color; else delete o.color; }
    /* Outline with no colour chosen = the app's colour (owner 2026-11-22). Nothing is stored: cc-icons is shared by every app, so
       each app keeps its own colour until you pick one. */
    try { localStorage.setItem(IC_KEY, JSON.stringify(o)); } catch (e) {}
    icApply(); icMark();
    window.dispatchEvent(new CustomEvent('cc-icons', { detail: { style: icStyle(), color: icColor(), themeColor: icTheme(), labels: icLabels() } }));
  }
  /** A few of the set's icons in the chosen style, drawn by the set itself once the layout engine has loaded it (else the row stays empty). */
  function icPreview() {
    var box = form.querySelector('[data-icons-preview]'); if (!box || !window.ccIconSet) return;
    box.textContent = '';
    ['line', 'circle', 'move', 'wall', 'door', 'dim', 'section', 'library'].forEach(function (k) { var n = window.ccIconSet.node(k); if (n) box.appendChild(n); });
  }
  window.ccShellIcons = { style: icStyle, color: icColor, themeColor: icTheme, labels: icLabels, set: icSet };
  icApply();
  form.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.matches) return;
    if (t.matches('input[name="icons"]')) icSet({ style: t.value });
    else if (t.matches('[data-icons-color]')) icSet({ color: t.value });
    else if (t.matches('[data-icons-theme]')) icSet({ themeColor: t.value === 'custom' ? ((form.querySelector('[data-icons-theme-hex]') || {}).value || IC_DEFAULT) : t.value });
    else if (t.matches('[data-icons-theme-hex]')) icSet({ themeColor: t.value });
    else if (t.matches('[data-icons-labels]')) icSet({ labels: t.checked });
  });
  form.addEventListener('input', function (e) { if (e.target && e.target.matches && e.target.matches('[data-icons-color]')) icSet({ color: e.target.value });
    else if (e.target && e.target.matches && e.target.matches('[data-icons-theme-hex]')) icSet({ themeColor: e.target.value }); });
  form.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-icons-reset]')) icSet({ color: '' }); });
  window.addEventListener('cc-icon-set', icPreview);
  (function () {
    var file = form.querySelector('[data-ws-file]');
    form.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-ws-import], [data-ws-export], [data-ws-remove], [data-ws-arrange]') : null;
      if (!t || !wsApi) return;
      if (t.hasAttribute('data-ws-arrange')) { if (wsApi.arrange) wsApi.arrange(); return; }
      if (t.hasAttribute('data-ws-import')) { if (file) file.click(); return; }
      if (t.hasAttribute('data-ws-remove')) { e.preventDefault(); wsApi.remove(t.getAttribute('data-ws-remove')); wsRender(); return; }
      var x = wsApi.exportText();
      if (!x) { wsSay(T('shell.ws.bad', { why: T('shell.ws.why.unknown') })); return; }
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x.text], { type: 'application/json' })); a.download = x.name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    if (file) file.addEventListener('change', function () { var f = file.files && file.files[0]; if (!f) return; f.text().then(wsImport); file.value = ''; });
    // a .ccworkspace.json dropped on the dialog is imported
    dlg.addEventListener('dragover', function (e) { if (wsApi && e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
    dlg.addEventListener('drop', function (e) {
      var f = wsApi && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f || !/\.json$/i.test(f.name)) return;
      e.preventDefault(); f.text().then(wsImport);
    });
  })();
  /* Work environments (0.7 WS.24, Discord 2026-10-24: "save different workspace profiles"): the whole setup of every app in this browser —
   * the layout (cc-workspace, imported layouts), the menu style family and each app's menus and keys (<slug>.input), each app's toolbar style,
   * panels, widths and screen mode (cc-app-settings:<slug>), My tools and the ribbon's fold (cc-ws-mytools:, cc-ws-ribbon:) — saved under a
   * name in cc-environments (at most ENV_MAX), switched (the keys are written, the families' other keys removed, the page reloads so every
   * engine starts from them; an app with unsaved work asks first, as on any reload), exported and imported as .ccenv.json (read as untrusted:
   * only these keys, bounded sizes). The theme and the language stay as they are. */
  var ENV_KEY = 'cc-environments', ENV_NOW = 'cc-environment', ENV_MAX = 12, ENV_FORMAT = 'cadcraft-environment', ENV_BYTES = 1048576;
  var ENV_RE = /^(cc-workspace|cc-workspace-files|cc-icons|cc-input-family|cc-settings-global|cc-app-settings:[a-z]{2,24}|cc-ws-mytools:[a-z]{2,24}|cc-ws-ribbon:[a-z]{2,24}|[a-z]{2,24}\.input)$/;
  var envForm = form.querySelector('[data-env-set]');
  /* 0.11 UI.7 (lab, dev builds only): an environment also carries the per-app layout keys, and switching to one that changes only the layout
   * (the cc-workspace keys) switches in place, no reload: the engine's decide() lays the page out again (every other key still reloads). */
  var envLab = document.body && document.body.classList.contains('shell-lab');
  function envKey(k) { return ENV_RE.test(k) || (envLab && (k === WSA_KEY || k === WSE_KEY)); }
  function envAll() { try { var v = JSON.parse(localStorage.getItem(ENV_KEY) || '[]'); return Array.isArray(v) ? v.filter(envOk) : []; } catch (e) { return []; } }
  function envOk(x) { return !!x && typeof x.name === 'string' && x.name.length > 0 && x.keys && typeof x.keys === 'object'; }
  function envSave(list) { try { localStorage.setItem(ENV_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } }
  function envClean(name) { return String(name || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }
  /** The keys of this browser's setup, now. */
  function envCapture() {
    var keys = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && envKey(k)) keys[k] = localStorage.getItem(k); } } catch (e) {}
    return keys;
  }
  /** A file's or the store's entry, bounded: only the setup's keys, string values, ≤ ENV_BYTES in all. null = not an environment. */
  function envRead(obj) {
    if (!obj || typeof obj !== 'object' || obj.format !== ENV_FORMAT || obj.version !== 1 || !obj.keys || typeof obj.keys !== 'object') return null;
    var name = envClean(obj.name); if (!name) return null;
    var keys = {}, bytes = 0;
    Object.keys(obj.keys).forEach(function (k) {
      var v = obj.keys[k];
      if (!envKey(k) || typeof v !== 'string') return;
      bytes += k.length + v.length; if (bytes <= ENV_BYTES) keys[k] = v;
    });
    return bytes <= ENV_BYTES ? { name: name, saved: typeof obj.saved === 'string' ? obj.saved.slice(0, 40) : '', keys: keys } : null;
  }
  function envSay(text) { var m = envForm && envForm.querySelector('[data-env-msg]'); if (m) m.textContent = text || ''; }
  function envRender() {
    if (!envForm) return;
    var sel = envForm.querySelector('[data-env-list]'), keep = sel.value, now = '';
    try { now = localStorage.getItem(ENV_NOW) || ''; } catch (e) {}
    while (sel.options.length > 1) sel.remove(1);
    envAll().forEach(function (x) { var o = document.createElement('option'); o.value = x.name; o.textContent = x.name + (x.name === now ? ' ' + T('shell.env.current') : ''); sel.appendChild(o); });
    sel.value = [].some.call(sel.options, function (o) { return o.value === keep; }) ? keep : (now && [].some.call(sel.options, function (o) { return o.value === now; }) ? now : '');
    envPicked();
  }
  function envPicked() {
    var on = !!envForm.querySelector('[data-env-list]').value;
    ['[data-env-use]', '[data-env-remove]', '[data-env-export]'].forEach(function (q) { envForm.querySelector(q).disabled = !on; });
  }
  function envAdd(entry, said) {
    var list = envAll().filter(function (x) { return x.name !== entry.name; });
    var replaced = list.length < envAll().length;
    if (!replaced && list.length >= ENV_MAX) { envSay(T('shell.env.full', { n: ENV_MAX })); return false; }
    list.push(entry);
    if (!envSave(list)) { envSay(T('shell.env.nostore')); return false; }
    envSay(T(said, { name: entry.name })); envRender();
    envForm.querySelector('[data-env-list]').value = entry.name; envPicked();
    return true;
  }
  function envUse(name) {
    var x = envAll().filter(function (e) { return e.name === name; })[0]; if (!x) return;
    var changed = [];
    try {
      var drop = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && envKey(k) && !(k in x.keys)) drop.push(k); }
      drop.forEach(function (k) { changed.push(k); localStorage.removeItem(k); });
      Object.keys(x.keys).forEach(function (k) { if (localStorage.getItem(k) !== x.keys[k]) changed.push(k); localStorage.setItem(k, x.keys[k]); });
      localStorage.setItem(ENV_NOW, x.name);
    } catch (e) { envSay(T('shell.env.nostore')); return; }
    envSay(T('shell.env.using', { name: x.name }));
    if (envLab && changed.every(function (k) { return /^cc-workspace(-app|-every|-files)?$/.test(k); })) {   // UI.7: only the layout changed: in place
      wsRender(); wsMark(); wsTell(); envRender(); return;
    }
    window.ccShellEnvironments._reload();
  }
  if (envForm) {
    var envFile = envForm.querySelector('[data-env-file]');
    envForm.querySelector('[data-env-list]').addEventListener('change', envPicked);
    envForm.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b || b.disabled) return;
      var name = envForm.querySelector('[data-env-list]').value;
      if (b.hasAttribute('data-env-save')) {
        var input = envForm.querySelector('[data-env-name]'), n = envClean(input.value || name);
        if (!n) { envSay(T('shell.env.noname')); input.focus(); return; }
        var replacing = envAll().some(function (x) { return x.name === n; });
        if (envAdd({ name: n, saved: new Date().toISOString(), keys: envCapture() }, replacing ? 'shell.env.replaced' : 'shell.env.saved')) {
          try { localStorage.setItem(ENV_NOW, n); } catch (err) {}
          input.value = ''; envRender();
        }
      } else if (b.hasAttribute('data-env-use')) envUse(name);
      else if (b.hasAttribute('data-env-remove')) {
        envSave(envAll().filter(function (x) { return x.name !== name; }));
        try { if (localStorage.getItem(ENV_NOW) === name) localStorage.removeItem(ENV_NOW); } catch (err) {}
        envSay(T('shell.env.removed', { name: name })); envRender();
      } else if (b.hasAttribute('data-env-export')) {
        var x = envAll().filter(function (z) { return z.name === name; })[0]; if (!x) return;
        var text = JSON.stringify({ format: ENV_FORMAT, version: 1, name: x.name, saved: x.saved, keys: x.keys }, null, 2) + '\n';
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        a.download = (x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'environment') + '.ccenv.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      } else if (b.hasAttribute('data-env-import')) envFile.click();
    });
    envFile.addEventListener('change', function () {
      var f = envFile.files && envFile.files[0]; envFile.value = ''; if (!f) return;
      if (f.size > ENV_BYTES * 2) { envSay(T('shell.env.bad')); return; }
      f.text().then(function (text) {
        var entry = null; try { entry = envRead(JSON.parse(text)); } catch (e) { entry = null; }
        if (!entry) { envSay(T('shell.env.bad')); return; }
        envAdd(entry, 'shell.env.imported');
      });
    });
    envRender();
  }
  window.ccShellEnvironments = { list: function () { return envAll().map(function (x) { return x.name; }); }, capture: envCapture, read: envRead,
    use: envUse, _reload: function () { location.reload(); } };   // tests replace _reload

  /* Hardware specs (owner 2026-10-24): shared for building more efficient engines, anonymous and aggregated. One switch for every
   * app: localStorage cc-hw-share = 'on' | 'off'; no entry = the default — on in the browser (opt out), off in the desktop app
   * (opt in; window.cadcraftDesktop is the desktop bridge). The apps' compute/report.js asks window.ccShellHardware.allowed(). */
  var HW_KEY = 'cc-hw-share';
  var hwDesktop = function () { return !!window.cadcraftDesktop; };
  /* The version line says where the app runs (owner 2026-11-22: " – Browser|Desktop|Mobile"). The page prints Browser; Studio's bridge
     reports the OS (info().platform = std::env::consts::OS): android / ios = Mobile, anything else = Desktop. */
  (function () {
    var w = dlg.querySelector('[data-version-where]'), b = window.cadcraftDesktop;
    if (!w || !b) return;
    var put = function (mobile) { w.textContent = '– ' + w.getAttribute(mobile ? 'data-where-mobile' : 'data-where-desktop'); };
    put(false);
    try { Promise.resolve(b.info && b.info()).then(function (i) { if (i && /^(android|ios)$/i.test(String(i.platform || ''))) put(true); }, function () {}); } catch (e) {}
  })();
  function hwAllowed() { try { var v = localStorage.getItem(HW_KEY); if (v === 'on') return true; if (v === 'off') return false; } catch (e) {} return !hwDesktop(); }
  function setHw(on) { try { localStorage.setItem(HW_KEY, on ? 'on' : 'off'); } catch (e) {} syncHw(); }
  function syncHw() {
    // NET.1: on the desktop (opt in) the box says "Share …" and is ticked only when sharing; in the browser (opt out) it stays "Don't share …".
    // The positive label only where the lab markup brings its span, so released pages keep their wording.
    var lbl = form.querySelector('[data-hw-label]'), optIn = hwDesktop() && !!lbl && !!form.querySelector('[data-hw-preview]');
    var box = form.querySelector('[data-hw-noshare]'); if (box) { box.checked = optIn ? hwAllowed() : !hwAllowed(); box.setAttribute('data-hw-optin', optIn ? '1' : '0'); }
    if (lbl && optIn) lbl.textContent = T('shell.hw.share');
    var d = form.querySelector('[data-hw-default]'); if (d) d.textContent = T(optIn ? 'shell.hw.default.optin' : hwDesktop() ? 'shell.hw.default.desktop' : 'shell.hw.default.web');
    var pre = form.querySelector('[data-hw-json]'), none = form.querySelector('[data-hw-preview-none]'), body = window.ccHardwarePreview;
    if (pre) { pre.hidden = !body; if (none) none.hidden = !!body; if (body) { try { pre.textContent = JSON.stringify(body, null, 2); } catch (e) { pre.hidden = true; } } }
  }
  window.ccShellHardware = { allowed: hwAllowed, set: setHw, desktop: hwDesktop };
  /* FX.309: the engine of some apps (BimCraft) registers before its built-in styles are all known, so a built-in the page's list lacks (Drafting) was never offered: draw the extra rows again whenever a layout is chosen */
  window.addEventListener('cc-workspace', function () { if (wsApi) wsRender(); });
  window.addEventListener('cc-workspace-addons', function () { if (wsApi) { wsRender(); wsMark(); } });   // owner 2026-12-14: an add-on layout came or went (app-workspace.js)
  window.addEventListener('storage', function (e) { if (e.key === IC_KEY) { icApply(); icMark(); window.dispatchEvent(new CustomEvent('cc-icons')); } if (e.key === WS_KEY) { wsMark(); wsTell(); } if (e.key === 'cc-workspace-files') wsRender(); });
  /* MW.182: "Sound when a long job ends" (app-settings.inc prints [data-job-sound] for lab builds and releases from 0.14). The build's own
   * app-busy.js keeps the choice and plays the tone, so Try it sounds exactly as a finished job does; it is loaded on the first open. */
  var soundSet = form.querySelector('[data-job-sound]'), soundMod = null;
  function soundLoad(then) {
    if (!soundSet) return;
    soundMod = soundMod || import(soundSet.getAttribute('data-sound-src'));
    soundMod.then(then).catch(function () { soundMod = null; });   // not loaded: the next open tries again
  }
  function soundShow(v) { form.elements.jobSound.checked = v.on; form.elements.jobSoundMin.value = String(v.min); }
  function soundSync() { soundLoad(function (m) { soundShow(m.soundSettings()); }); }
  if (soundSet) soundSet.querySelector('[data-job-sound-try]').addEventListener('click', function () { soundLoad(function (m) { m.playTone('done'); }); });
  /* later (open() only, owner 2026-12-13: "open should be immediate ... lazy load the rest"): the layout list asks the engine what every layout can do in
   * this app, which walks every command's button; it is filled once the dialog is on screen. Every other caller fills it at once, as before. */
  function syncForm(later) {
    soundSync();
    var wsFill = function () {
      wsRender();
      if (later && !wsApi) wsMark();   // no layout engine on this page: wsRender did nothing, the marks are still due
      if (wsApi && wsApi.notice && wsApi.notice()) wsSay(wsApi.notice());   // a layout that could not be used: why
    };
    if (later) whenOpen(wsFill); else wsFill();
    if (form.elements.toursAll) form.elements.toursAll.checked = toursOn();
    if (form.elements.startTips) form.elements.startTips.checked = hintOn();
    if (form.elements.viewcubeAt) { var vcAt = 'top'; try { if (localStorage.getItem('cc-viewcube-at') === 'bottom') vcAt = 'bottom'; } catch (e) { /* top */ } form.elements.viewcubeAt.value = vcAt; }   // owner 2026-11-28: one view cube position for every app (viewcube.js)
    hiddenRender();
    syncHw();
    if (!later) wsMark();   // later: wsFill above marks the layout (it also asks the engine what the chosen layout leaves out)
    icMark();
    themeRadios();
    if (form.elements.ui) form.elements.ui.value = s.uiAuto && uiAutoOn() ? 'auto' : String(s.ui);
    uiAutoShow(uiEnv());
    if (form.elements.density) form.elements.density.value = s.density;
    var z = form.elements.zoom;
    z.value = String(s.zoom);
    if (z.value !== String(s.zoom)) z.value = '1';
    ['left', 'right'].forEach(function (side) {
      var r = form.elements[side], out = form.querySelector('[data-out="' + side + '"]');
      var row = r.closest('.shell-row');
      row.hidden = !panels[side];
      r.disabled = !threeCols;
      r.value = String(width(side));
      out.textContent = s[side] == null ? T('shell.settings.width.default', { n: width(side) }) : T('shell.settings.width', { n: width(side) });
    });
    form.elements.tips.checked = s.tips;
    if (form.elements.whatcan) form.elements.whatcan.checked = s.whatcan !== false;
    if (form.elements.handlesLayer) form.elements.handlesLayer.checked = s.handlesLayer !== false;
    if (form.elements.vcAxes) form.elements.vcAxes.value = s.vcAxes || 'soft';
    if (form.elements.reopen) {
      form.elements.reopen.checked = s.reopen === true;
      var studio = !!(window.cadcraftDesktop && Number(window.cadcraftDesktop.version) >= 1);
      form.querySelectorAll('[data-reopen-hint]').forEach(function (p) { p.hidden = (p.getAttribute('data-reopen-hint') === 'studio') !== studio; });
    }
    if (form.elements.asDelay) { form.elements.asDelay.value = String(s.asDelay); form.elements.asMax.value = String(s.asMax); }
    form.elements.autofocus.checked = AF.enabled();
    if (form.elements.focushints) { try { form.elements.focushints.checked = localStorage.getItem('cc-focushints') !== 'off'; } catch (e) { form.elements.focushints.checked = true; } }
    form.elements.screen.value = s.screen;
    var tbSet = form.querySelector('[data-tb-set]');
    tbSet.hidden = !tb;
    form.querySelectorAll('input[name="tb"]').forEach(function (r) { r.checked = r.value === s.tb; });
    form.elements.tbGroups.checked = s.tbGroups;
    form.querySelectorAll('input[name="tbTouch"]').forEach(function (r) { r.checked = r.value === s.tbTouch; });
    form.querySelectorAll('input[name="tbRows"]').forEach(function (r) { r.checked = r.value === s.tbRows; });
    var touchRow = form.querySelector('[data-tb-touch-row]');
    if (touchRow) { var coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches; } catch (e) {} touchRow.hidden = !coarse; }   // i18n-ignore (CSS)
    form.querySelector('[data-tb-arrange]').disabled = !!tb && (!shown(tb) || (UI && s.tbLock));
    form.querySelector('[data-tb-order-reset]').disabled = UI && s.tbLock;
    if (form.elements.tbLock) form.elements.tbLock.checked = !!s.tbLock;
    form.querySelector('[data-tb-groups-row]').hidden = !groupsOf().length;
  }

  /* ---------------- Studio tab (SD.2) ----------------
   * Inside Studio (the host sets window.ccEdition = 'desktop', or the desktop bridge / window.js's cadcraftStudio is on the page) the Settings gets a
   * third tab, Studio, with the same sections as the hub's Settings > Studio: Your account, AI in Studio, Machines, Firm standards. The account, the
   * keys and the machines live in the hub window (the shell holds the sign-in), so each section here says what it holds and has one button that asks the
   * hub, over Studio's message channel, to open that section ("settings.open" {section}) and brings the hub forward. Outside Studio nothing is added. */
  var studioHost = (function () { try { return window.ccEdition === 'desktop' || !!window.cadcraftDesktop || !!window.cadcraftStudio; } catch (e) { return false; } })();
  if (studioHost) (function () {
    var gen = dlg.querySelector('[data-settings-pane="general"]'), bar = dlg.querySelector('.shell-tabrow');
    if (!gen || !bar || dlg.querySelector('[data-settings-pane="studio"]')) return;
    var pane = document.createElement('section');
    pane.className = 'shell-pane'; pane.id = 'shell-pane-studio'; pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', 'shell-tab-studio');
    pane.setAttribute('data-settings-pane', 'studio'); pane.hidden = true;
    var note = document.createElement('p'); note.className = 'shell-hint-text'; note.setAttribute('data-studio-say', ''); note.hidden = true;
    // FX.835 (m-1898): the hub is the Studio window. A copy with no hub (a one-app edition such as SuperCad Studio, whose shell is not the suite) has no
    // window to open, so the buttons below would point at nothing. There the pane holds the one thing that works without a hub: the file server for AI apps.
    var hubExpected = (function () {
      try {
        if (window.cadcraftStudio || (window.opener && window.opener.cadcraftStudio)) return true;
        if (window.__ccShellFlags && window.__ccShellFlags.suite === true) return true;
        var j = JSON.parse((document.getElementById('cc-edition') || {}).textContent || 'null');
        return !!(j && j.suite === 'studio');
      } catch (e) { return false; }
    })();
    // The Studio window's channel: this window's own, or the window that opened it (a pop-out never gets the page script of its own).
    var studioApi = function () {
      var c = null;
      try { c = window.cadcraftStudio || (window.opener && window.opener.cadcraftStudio) || null; } catch (e) { c = null; }
      return c && typeof c.post === 'function' ? c : null;
    };
    var helpTopic = function () {
      var p = ''; try { p = String(navigator.platform || '') + ' ' + String(navigator.userAgent || ''); } catch (e) { p = ''; }
      return '/tutorials/basics/connect-ai-' + (/Mac|iPhone|iPad/i.test(p) ? 'macos' : /Linux|X11/i.test(p) && !/Android/i.test(p) ? 'linux' : 'windows');
    };
    var pathFor = function (sec) { return T(sec === 'ai' ? 'shell.settings.studio.ai.path' : 'shell.settings.studio.' + sec); };
    (hubExpected ? [['account', 'person-circle'], ['ai', 'stars'], ['machines', 'printer'], ['standards', 'journal-check']] : []).forEach(function (d) {
      var fs = document.createElement('fieldset'), lg = document.createElement('legend'), hint = document.createElement('p'), b = document.createElement('button');
      fs.className = 'shell-set'; fs.setAttribute('data-studio-sec', d[0]);
      lg.textContent = T('shell.settings.studio.' + d[0]);
      hint.className = 'shell-hint-text'; hint.textContent = T('shell.settings.studio.' + d[0] + '.hint');
      b.type = 'button'; b.className = 'btn-line btn-sm-cc'; b.setAttribute('data-studio-open', d[0]);
      b.innerHTML = '<i class="bi bi-box-arrow-up-right" aria-hidden="true"></i> ';
      b.appendChild(document.createTextNode(T('shell.settings.studio.open')));
      b.addEventListener('click', function () {
        var st = studioApi(), say = function (key) { note.textContent = T(key, { section: T('shell.settings.studio.' + d[0]), path: pathFor(d[0]) }); note.hidden = false; };
        // never "go to Settings in Studio" from Settings in Studio without saying which steps: a window that cannot reach the hub says them
        if (!st) { say('shell.settings.studio.nowindow'); return; }
        note.hidden = true;
        var shown = false, off = null;
        if (typeof st.on === 'function') { try { off = st.on('settings.shown', function () { shown = true; note.hidden = true; }); } catch (e) { off = null; } }
        try { st.post('settings.open', { section: d[0] }); } catch (e) { say('shell.settings.studio.nowindow'); return; }
        if (typeof st.hub === 'function') { try { var r = st.hub(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* the hub is brought forward where the platform allows */ } }
        // The hub answers 'settings.shown' (0.13 and later). A hub that does not, or a window that stayed behind, gets the steps in words.
        setTimeout(function () { if (typeof off === 'function') { try { off(); } catch (e) { /* closed */ } } if (!shown) say('shell.settings.studio.steps'); }, 2000);
      });
      fs.appendChild(lg); fs.appendChild(hint); fs.appendChild(b); pane.appendChild(fs);
    });
    if (!hubExpected) {
      var nf = document.createElement('fieldset'), nl = document.createElement('legend'), nh = document.createElement('p');
      nf.className = 'shell-set'; nf.setAttribute('data-studio-sec', 'ai'); nf.setAttribute('data-studio-nohub', '');
      nl.textContent = T('shell.settings.studio.ai');
      nh.className = 'shell-hint-text'; nh.textContent = T('shell.settings.studio.nohub');
      var lab = document.createElement('label'); lab.className = 'shell-hint-text'; lab.textContent = T('shell.settings.studio.nohub.folder');
      var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'form-control form-control-sm'; inp.setAttribute('data-studio-folder', '');
      inp.placeholder = T('shell.settings.studio.nohub.folder.ph'); inp.autocomplete = 'off'; inp.spellcheck = false;
      lab.appendChild(inp);
      var pre = document.createElement('pre'), code = document.createElement('code'); pre.appendChild(code); pre.setAttribute('data-studio-config', '');
      var cfg = function () {
        var root = inp.value.trim() || '<folder>';
        return JSON.stringify({ mcpServers: { cadcraft: { command: 'npx', args: ['-y', '@getcadcraft/mcp', '--root', root] } } }, null, 2);
      };
      var paint = function () { code.textContent = cfg(); };
      inp.addEventListener('input', paint); paint();
      var cp = document.createElement('button'); cp.type = 'button'; cp.className = 'btn-line btn-sm-cc'; cp.setAttribute('data-studio-copy', ''); cp.textContent = T('shell.settings.studio.nohub.copy');
      cp.addEventListener('click', function () {
        var done = function (ok) { note.textContent = T(ok ? 'shell.settings.studio.nohub.copied' : 'shell.settings.studio.nohub.copyfail'); note.hidden = false; };
        try { navigator.clipboard.writeText(cfg()).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
      });
      var nn = document.createElement('p'); nn.className = 'shell-hint-text'; nn.textContent = T('shell.settings.studio.nohub.needs');
      var nw = document.createElement('p'); nw.className = 'shell-hint-text'; nw.textContent = T('shell.settings.studio.nohub.window');
      var hl = document.createElement('a'); hl.href = helpTopic(); hl.target = '_blank'; hl.rel = 'noopener'; hl.setAttribute('data-studio-help', ''); hl.textContent = T('shell.settings.studio.nohub.help');
      // FX.835 (SuperCad Studio): the shell can write the AI apps' settings files itself (desktop-shell connect.rs, window.cadcraftDesktop.connect), so the
      // pane offers the one button, Connect your AI, with no hub. app-connect-ai.js (and mcp-clients.js = tools/mcp/clients.mjs) load when this pane is built;
      // if they are missing the pane stays as it was: the settings to copy.
      var desk = null; try { desk = window.cadcraftDesktop || null; } catch (e) { desk = null; }
      var cbox = document.createElement('div'), crow = document.createElement('div'), pasteLbl = document.createElement('p');
      cbox.setAttribute('data-studio-connect', ''); crow.setAttribute('data-studio-connect-row', ''); crow.hidden = true; crow.className = 'd-flex gap-2 flex-wrap my-2';
      pasteLbl.className = 'shell-hint-text'; pasteLbl.textContent = T('shell.settings.studio.connect.paste'); pasteLbl.hidden = true;
      if (desk && desk.connect && typeof desk.connect.env === 'function') {
        var selfSrc = ''; try { selfSrc = (document.currentScript && document.currentScript.src) || (document.querySelector('script[src*="app-settings.js"]') || {}).src || ''; } catch (e) { selfSrc = ''; }
        if (selfSrc) import(new URL('app-connect-ai.js', selfSrc).href).then(function (m) {
          var ctl = m.mountConnectAi(cbox, { desk: desk, T: T, getFolder: function () { return inp.value; },
            setFolder: function (v) { inp.value = String(v); paint(); },
            say: function (t) { note.textContent = t; note.hidden = !t; } });
          crow.appendChild(ctl.goBtn); if (ctl.pickBtn) crow.appendChild(ctl.pickBtn);
          crow.hidden = false; pasteLbl.hidden = false;
          nh.textContent = T('shell.settings.studio.connect.lead');
        }).catch(function () { /* the settings to copy stay */ });
      }
      nf.appendChild(nl); nf.appendChild(nh); nf.appendChild(lab); nf.appendChild(crow); nf.appendChild(cbox); nf.appendChild(pasteLbl); nf.appendChild(pre); nf.appendChild(cp); nf.appendChild(nn); nf.appendChild(nw);
      var hp = document.createElement('p'); hp.appendChild(hl); nf.appendChild(hp);
      pane.appendChild(nf);
    }
    pane.appendChild(note);
    gen.parentNode.insertBefore(pane, gen.nextSibling);
    var list = dlg.querySelector('[data-settings-tabs]');
    if (!list) {   // an app with no tab of its own: Global and Studio
      list = document.createElement('div'); list.className = 'shell-tabs'; list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', T('shell.bar.settings')); list.setAttribute('data-settings-tabs', ''); list.hidden = true;
      var g = document.createElement('button'); g.type = 'button'; g.setAttribute('role', 'tab'); g.id = 'shell-tab-general'; g.setAttribute('aria-controls', 'shell-pane-general');
      g.setAttribute('aria-selected', 'true'); g.setAttribute('data-settings-tab', 'general'); g.textContent = T(dlg.hasAttribute('data-shell-07') ? 'shell.settings.global' : 'shell.settings.general');
      list.appendChild(g); bar.insertBefore(list, bar.firstChild);
      gen.setAttribute('role', 'tabpanel'); gen.setAttribute('aria-labelledby', 'shell-tab-general');
    }
    var tb = document.createElement('button'); tb.type = 'button'; tb.setAttribute('role', 'tab'); tb.id = 'shell-tab-studio'; tb.setAttribute('aria-controls', 'shell-pane-studio');
    tb.setAttribute('aria-selected', 'false'); tb.tabIndex = -1; tb.setAttribute('data-settings-tab', 'studio'); tb.textContent = T('shell.settings.studio');
    list.appendChild(tb);
  })();

  /* ---------------- Tabs: the app's own panel and General ----------------
   * Only when the build brings settings.inc. The last tab used is remembered per app (s.tab). */
  var tabs = [].slice.call(dlg.querySelectorAll('[data-settings-tab]'));
  function showTab(name, focus) {
    if (!tabs.length) return;
    if (!tabs.some(function (t) { return t.getAttribute('data-settings-tab') === name; })) name = tabs[0].getAttribute('data-settings-tab');
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-settings-tab') === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      var pane = dlg.querySelector('[data-settings-pane="' + t.getAttribute('data-settings-tab') + '"]');
      if (pane) pane.hidden = !on;
      if (on && focus) t.focus();
    });
  }
  if (tabs.length) {
    dlg.querySelector('[data-settings-tabs]').hidden = false;
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { s.tab = t.getAttribute('data-settings-tab'); save(); showTab(s.tab); });
      t.addEventListener('keydown', function (e) {
        var k = e.key, j = k === 'ArrowRight' ? i + 1 : k === 'ArrowLeft' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : null;
        if (j === null) return;
        e.preventDefault();
        var n = tabs[(j + tabs.length) % tabs.length];
        s.tab = n.getAttribute('data-settings-tab'); save(); showTab(s.tab, true);
      });
    });
    showTab(s.tab);
  }

  /* ---------------- Sections (0.7, data-shell-07): the tabs pick the list on the left, one section on the right ----------------
   * The tabs stay (<App> | Global); the list on the left holds the picked tab's sections — every fieldset straight inside its
   * pane — and the right shows the one picked. The list follows the fieldsets (add-ons add and remove theirs, the pen and
   * add-on sets show themselves later). The section picked last on each tab is remembered per app (s.secs {app, general}). */
  var nav = null, navBusy = false;
  if (dlg.hasAttribute('data-shell-07')) {
    var secBody = dlg.querySelector('.shell-dlg-body'), panes = [].slice.call(dlg.querySelectorAll('[data-settings-pane]'));
    // A section is a fieldset.shell-set straight inside the pane, or a wrapper holding one that a script mounts later
    // (host.js puts Assistants into the app's <div data-assistants-settings>).
    var isSet = function (n) { return !!n && n.tagName === 'FIELDSET' && n.classList.contains('shell-set'); };
    var secsOf = function (pane) { return [].slice.call(pane.children).filter(function (c) { return isSet(c) || (c.tagName === 'DIV' && isSet(c.firstElementChild)); }); };
    var secShown = function (fs) { return !fs.hidden && !(fs.tagName === 'DIV' && fs.firstElementChild.hidden); };
    var paneName = function (p) { return p.getAttribute('data-settings-pane'); };
    var paneFor = function (name) { return panes.filter(function (p) { return paneName(p) === name; })[0] || panes[0]; };
    var tabSelect = showTab;
    nav = document.createElement('nav');
    nav.className = 'shell-sec-nav';
    nav.setAttribute('aria-label', T('shell.settings.sections'));
    secBody.insertBefore(nav, secBody.firstChild);
    dlg.classList.add('shell-settings-secs');
    var showSec = function (fs, focus) {
      if (!fs) return;
      var pane = fs.parentElement;
      if (nav.ccPane !== pane) { s.tab = paneName(pane); tabSelect(s.tab); buildNav(pane, fs); return; }
      s.secs = Object.assign({}, s.secs, (function (o) { o[paneName(pane)] = secsOf(pane).indexOf(fs); return o; })({}));
      secsOf(pane).forEach(function (f) { f.classList.toggle('shell-sec-off', f !== fs); });
      [].forEach.call(nav.querySelectorAll('button'), function (b) {
        var on = b.ccSet === fs;
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        if (on && focus) b.focus();
        if (on) try { b.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      });
      pane.scrollTop = 0;
    };
    var buildNav = function (pane, pick) {
      navBusy = true;
      pane = pane || paneFor(s.tab);
      nav.ccPane = pane;
      // Add-ons' own sections (addons.js settingsSection: .shell-addon-set) come last, under an "Add-ons" eyebrow.
      var isAddon = function (fs) { return fs.classList.contains('shell-addon-set'); };
      var ulAdd = document.createElement('ul'), list = secsOf(pane).filter(secShown);
      list = list.filter(function (fs) { return !isAddon(fs); }).concat(list.filter(isAddon));
      // 0.9 FX.85 (owner 2026-11-06): the Global list is grouped (Interface, Language, Display, Input, Other); a pane whose sections carry no
      // data-sec-group (the app's own tab) stays one plain list. Order inside a group is the page order.
      var GROUPS = ['interface', 'language', 'display', 'input', 'other'];
      // An app's own tab may name its own groups: data-sec-group="<id>" with data-sec-group-label="<words>" on the group's first section
      // (SuperCad Studio). Those groups come first, in page order, then any of the shared groups above that are left.
      var custom = list.some(function (fs) { return fs.hasAttribute('data-sec-group-label'); }), labels = {};
      list.forEach(function (fs) { var g = fs.getAttribute('data-sec-group'), l = fs.getAttribute('data-sec-group-label'); if (g && l && !labels[g]) labels[g] = l; });
      var gOf = function (fs) { var g = fs.getAttribute('data-sec-group'); return GROUPS.indexOf(g) >= 0 || (custom && labels[g]) ? g : 'other'; };
      var gName = function (g) { return labels[g] || T('shell.nav.' + g); };
      if (custom) GROUPS = Object.keys(labels).filter(function (g) { return GROUPS.indexOf(g) < 0; }).concat(GROUPS);
      var grouped = list.some(function (fs) { return !isAddon(fs) && fs.hasAttribute('data-sec-group'); });
      var mk = function (fs, ul) {
        var lg = fs.querySelector('legend'), b = document.createElement('button');
        b.type = 'button';
        b.textContent = (lg ? lg.textContent : '').replace(/\s+/g, ' ').trim();
        b.ccSet = fs;
        b.addEventListener('click', function () { showSec(fs); save(); });
        var li = document.createElement('li');
        li.appendChild(b);
        ul.appendChild(li);
      };
      var blocks = [];
      if (grouped) {
        GROUPS.forEach(function (g) {
          var items = list.filter(function (fs) { return !isAddon(fs) && gOf(fs) === g; });
          if (!items.length) return;
          var ord = function (fs) { return Number(fs.getAttribute('data-sec-order')) || 99; };   // a section with a set place comes first; the rest keep page order
          items.sort(function (x, y) { return ord(x) - ord(y); });
          var eb = document.createElement('p'); eb.className = 'shell-sec-eyebrow'; eb.textContent = gName(g);
          var u = document.createElement('ul'); u.setAttribute('aria-label', gName(g));
          items.forEach(function (fs) { mk(fs, u); });
          blocks.push(eb, u);
        });
      } else {
        var u0 = document.createElement('ul');
        list.filter(function (fs) { return !isAddon(fs); }).forEach(function (fs) { mk(fs, u0); });
        blocks.push(u0);
      }
      list.filter(isAddon).forEach(function (fs) { mk(fs, ulAdd); });
      if (ulAdd.children.length) {
        var eb = document.createElement('p');
        eb.className = 'shell-sec-eyebrow';
        eb.setAttribute('aria-hidden', 'true');
        eb.innerHTML = '<i class="bi bi-puzzle" aria-hidden="true"></i> ';
        eb.appendChild(document.createTextNode(T('shell.addons')));
        ulAdd.setAttribute('aria-label', T('shell.addons'));
        nav.replaceChildren.apply(nav, blocks.concat([eb, ulAdd]));
      } else nav.replaceChildren.apply(nav, blocks);
      // FX.814 (DEV builds only: #cc-whatcan is printed for a dev manifest with "whatcan", never in a frozen release): the app's own tab has no
      // add-ons section, so its list ends with an "Add-ons" entry that opens the one on the Global tab (where a person adds and removes add-ons).
      var addonsFs = dlg.querySelector('[data-addons-account-set]');   // the one Add-ons section (owner 2026-12-20: it is in Account now)
      if (document.getElementById('cc-whatcan') && addonsFs && secsOf(pane).indexOf(addonsFs) === -1 && secsOf(addonsFs.parentElement).indexOf(addonsFs) !== -1 && secShown(addonsFs)) {
        var ulA = document.createElement('ul'), ebA = document.createElement('p');
        ebA.className = 'shell-sec-eyebrow';
        ebA.setAttribute('aria-hidden', 'true');
        ebA.innerHTML = '<i class="bi bi-puzzle" aria-hidden="true"></i> ';
        ebA.appendChild(document.createTextNode(T('shell.addons')));
        ulA.setAttribute('aria-label', T('shell.addons'));
        ulA.setAttribute('data-sec-addons-link', '');
        mk(addonsFs, ulA);
        nav.appendChild(ebA);
        nav.appendChild(ulA);
      }
      var n = s.secs && s.secs[paneName(pane)], all = secsOf(pane);
      if (!pick || list.indexOf(pick) === -1) pick = list.indexOf(all[n]) !== -1 ? all[n] : list[0];
      showSec(pick);
      navBusy = false;
    };
    nav.addEventListener('keydown', function (e) {
      var bs = [].slice.call(nav.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
      if (i < 0) return;
      var k = e.key, j = k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? bs.length - 1 : null;
      if (j === null) return;
      e.preventDefault();
      bs[(j + bs.length) % bs.length].click();
      bs[(j + bs.length) % bs.length].focus();
    });
    // Only a section coming, going, showing or hiding rebuilds the list (not the panes the tabs hide, not a section's own contents).
    var mo = new MutationObserver(function (recs) {
      if (navBusy) return;
      var pane = nav.ccPane, top = function (n) { return n === pane || (n.parentElement === pane) || (n.parentElement && n.parentElement.parentElement === pane && n.tagName === 'FIELDSET'); };
      if (recs.some(function (r) { return r.type === 'childList' ? r.target === pane || r.target.parentElement === pane : top(r.target) && r.target !== pane; })) {
        var cur = nav.querySelector('button[aria-current="true"]');
        buildNav(nav.ccPane, cur && cur.ccSet);
      }
    });
    panes.forEach(function (p) { mo.observe(p, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); });
    showTab = function (name, focus) { s.tab = paneName(paneFor(name)); tabSelect(s.tab, focus); buildNav(paneFor(s.tab)); };
    /** Show the section a control sits in, on its tab (the palette and the toolbar menu jump to a setting). */
    dlg.ccShowSetting = function (el) { var fs = el; while (fs && fs.parentElement && !fs.parentElement.hasAttribute('data-settings-pane')) fs = fs.parentElement; if (fs && fs.parentElement && secsOf(fs.parentElement).indexOf(fs) !== -1) showSec(fs); };
    showTab(s.tab);
  }

  /* ---------------- Units (0.7 UNITS; site-wide like the theme) ----------------
   * [data-units-set] carries the URL of the build's copy of lib/units/unit-settings.js (app-settings.inc prints it only for
   * builds that have one); it is loaded on the first open and fills the lists itself (localStorage cc-units). */
  var unitsBox = dlg.querySelector('[data-units-set][data-units-src]'), unitsLoaded = false;
  function loadUnits() {
    if (!unitsBox || unitsLoaded) return;
    unitsLoaded = true;
    whenOpen(loadUnitsNow);
  }
  function loadUnitsNow() {
    // resolved against the page: in an edition or Studio the src is relative to the page, and import() in this classic script would
    // resolve it against this file's folder (assets/js/) instead (closing part 2)
    import(new URL(unitsBox.getAttribute('data-units-src'), document.baseURI).href).then(function (m) { m.mountUnitSettings(unitsBox, T); }).catch(function () { unitsBox.hidden = true; });
  }

  /* owner 2026-12-13 ("what if it animated from the corner to open position"): the dialog grows out of the Settings button (else the top right corner) to its place
   * while the rest fills in. Position and opacity only, so the browser keeps it moving while the page is busy filling the lists. Not with reduced motion. */
  var lastPress = null;   // where the pointer last went down: the open motion starts there
  document.addEventListener('pointerdown', function (e) { lastPress = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  function openMotion() {
    try {
      if (!dlg.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var r = dlg.getBoundingClientRect(), b = btn ? btn.getBoundingClientRect() : null;
      if (!r.width || !r.height) return;
      // from where the person pressed (a layout's own Settings button, a menu row), else the Settings button, else the top right corner
      var fromPress = lastPress && Date.now() - lastPress.t < 1500;
      var fx = fromPress ? lastPress.x : b && b.width ? b.left + b.width / 2 : window.innerWidth, fy = fromPress ? lastPress.y : b && b.width ? b.top + b.height / 2 : 0;
      var dx = Math.round(fx - (r.left + r.width / 2)), dy = Math.round(fy - (r.top + r.height / 2));
      // a pop: out of the press point fast, a little past full size, then settling (owner 2026-12-13: "doesn't really pop open")
      var an = dlg.animate([
        { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(.12)', opacity: 0, easing: 'cubic-bezier(.2, .75, .3, 1)' },
        { transform: 'translate(0, 0) scale(1.04)', opacity: 1, offset: .62, easing: 'cubic-bezier(.3, 0, .3, 1)' },
        { transform: 'translate(0, 0) scale(1)', opacity: 1 }], { duration: 280 });
      try { dlg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out', pseudoElement: '::backdrop' }); } catch (e) { /* no ::backdrop animation here: it shows at once */ }
      return an.finished;
    } catch (e) { /* no motion: the dialog is simply open */ }
  }
  /* Run fn once the dialog is in place: after its open motion, or after the first frame when there is none. The page stays idle while the dialog moves (work
   * started during the motion froze it: owner 2026-12-13, "didn't really see it animate"), so everything that fills a list on open waits here (dlg.ccWhenOpen:
   * app-devices-ui.js, the apps' own panels). */
  var openDone = null;
  function whenOpen(fn) {
    var go = function () { if (dlg.open) fn(); };
    var soon = function () { setTimeout(go, 0); };   // each waiting fill is a step of its own, so a click or a key gets in between them
    if (openDone) openDone.then(soon, soon); else requestAnimationFrame(soon);
  }
  dlg.ccWhenOpen = whenOpen;
  /* Always keep the Settings dialog centered on screen. The desktop debug build uses the
   * installed Studio's CSS; openMotion() used to grow it out of the pointer press point. */
  function centerSettings() {
    if (typeof dlg.getAnimations === 'function') for (var anim of dlg.getAnimations()) anim.cancel();
    dlg.style.position = 'fixed';
    dlg.style.inset = 'auto';
    dlg.style.margin = '0';
    dlg.style.maxWidth = 'calc(100vw - 1rem)';
    dlg.style.maxHeight = 'calc(100dvh - 1rem)';
    var r = dlg.getBoundingClientRect();
    var w = r.width || Math.min(832, window.innerWidth - 16);
    var h = r.height || Math.min(760, window.innerHeight - 16);
    dlg.style.left = Math.max(0, Math.round((window.innerWidth - w) / 2)) + 'px';
    dlg.style.top = Math.max(0, Math.round((window.innerHeight - h) / 2)) + 'px';
  }
  function open() {
    layout();
    showTab(s.tab);
    var was = dlg.open;
    if (!was) dlg.showModal();   // shown first; what takes time to work out is filled in after (syncForm(true))
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (!was) {
      centerSettings();
      for (var ms of [0, 50, 150, 300, 600, 1200]) setTimeout(centerSettings, ms);
      if (typeof ResizeObserver === 'function') {
        var ro = new ResizeObserver(centerSettings);
        ro.observe(dlg);
        setTimeout(function () { ro.disconnect(); }, 2000);
      }
      whenOpen(centerSettings);
      openDone = null;
    }
    syncForm(true);
    loadUnits();
  }
  /* Open Settings at one section (Global tab), shown and focused: app-fit.js's "Limited drawing area" buttons (owner 2026-11-21). */
  window.ccShellSettingsAt = function (sel) {
    s.tab = 'general'; open();
    var set = form.querySelector(sel);
    if (!set) return false;
    if (dlg.ccShowSetting) dlg.ccShowSetting(set);
    try { set.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    var f = set.querySelector('input:checked, input, button, select'); if (f) f.focus();
    return true;
  };

  form.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'theme') { setTheme(t.value); dropTheme(); }   // the pick first: dropTheme() redraws the radios from it
    else if (t.name === 'workspace') setWs(t.value);
    else if (t.name === 'hwNoShare') setHw(t.getAttribute('data-hw-optin') === '1' ? t.checked : !t.checked);
    else if (t.name === 'zoom') { s.zoom = parseFloat(t.value) || 1; applyZoom(); requestAnimationFrame(placeHandles); save(); }
    else if (t.name === 'ui' && t.value === 'auto' && window.ccUiAuto) { s.uiAuto = true; uiSig = ''; uiOwn = null; uiAutoRun(true); save(); uiAutoShow(uiEnv()); if (window.ccShellScreen) ccShellScreen.say(T('shell.settings.ui.now', { pct: Math.round(s.ui * 100) })); }
    else if (t.name === 'ui') { var u = parseFloat(t.value); s.ui = u >= 0.8 && u <= 1.4 ? u : 1; s.uiAuto = false; uiAutoShow(uiEnv()); applyUi(); save(); if (window.ccShellScreen) ccShellScreen.say(T('shell.settings.ui.now', { pct: Math.round(s.ui * 100) })); }
    else if (t.name === 'density') { s.density = t.value === 'compact' ? 'compact' : 'comfortable'; applyDensity(); save(); if (window.ccShellScreen) ccShellScreen.say(T('shell.settings.density.now', { density: (s.density === 'compact' ? T('shell.settings.density.compact') : T('shell.settings.density.comfortable')) })); }
    else if (t.name === 'toursAll') setToursOn(t.checked);
    else if (t.name === 'jobSound') { var on = t.checked; soundLoad(function (m) { soundShow(m.setSoundSettings({ on: on })); }); }
    else if (t.name === 'jobSoundMin') { var min = t.value; soundLoad(function (m) { soundShow(m.setSoundSettings({ min: min })); }); }
    else if (t.name === 'startTips') { setHintOn(t.checked); hiddenRender(); }
    else if (t.name === 'viewcubeAt') { try { if (t.value === 'bottom') localStorage.setItem('cc-viewcube-at', 'bottom'); else localStorage.removeItem('cc-viewcube-at'); } catch (e) { /* this visit only */ } window.dispatchEvent(new Event('cc-viewcube-at')); }
    else if (t.name === 'autofocus') { try { localStorage.setItem('cc-autofocus', t.checked ? 'on' : 'off'); } catch (e) { /* this visit only */ } window.dispatchEvent(new Event('cc-autofocus-changed')); }
    else if (t.name === 'focushints') { try { localStorage.setItem('cc-focushints', t.checked ? 'on' : 'off'); } catch (e) { /* this visit only */ } }
    else if (t.name === 'tips') { s.tips = t.checked; if (!s.tips) hideTip(); save(); }
    else if (t.name === 'whatcan') { s.whatcan = t.checked; save(); applyWhatcan(); }
    else if (t.name === 'handlesLayer') { s.handlesLayer = t.checked; save(); applyHandles(); }
    else if (t.name === 'vcAxes') { s.vcAxes = ['off', 'bold'].indexOf(t.value) !== -1 ? t.value : 'soft'; save(); window.dispatchEvent(new Event('cc-viewcube-axes')); }
    else if (t.name === 'reopen') { s.reopen = t.checked; save(); }   // read by the host at start (host.session.autoOpen), from the shared entry
    else if (t.name === 'asDelay' || t.name === 'asMax') { setAutosave(t.name === 'asDelay' ? 'delay' : 'max', t.value); }
    else if (t.name === 'screen') { s.screen = t.value; save(); }
    else if (t.name === 'tb') { s.tb = t.value; applyTb(); save(); }
    else if (t.name === 'tbGroups') { s.tbGroups = t.checked; applyTb(); save(); }
    else if (t.name === 'tbTouch') { s.tbTouch = t.value; applyTb(); save(); }
    else if (t.name === 'tbRows') { s.tbRows = t.value; applyTb(); save(); }
    else if (t.name === 'tbLock') { setLock(t.checked); syncForm(); }
    else if (t.name === 'left' || t.name === 'right') { setWidth(t.name, parseFloat(t.value), true); }
    else if (t.name === 'lang') setLang(t.value);
  });

  /* ---------------- Language (site-wide, like the theme) ----------------
   * The server picks the strings (cookie cc_lang first; docs/LANG.md), so a new language needs a reload: the choice is
   * written at once (the same cookie i18n.js setLocale writes; "" = automatic) and a Reload button is offered. */
  function setLang(v) {
    var ok = !v || /^[a-z]{2,3}(-([A-Z]{2}|[0-9]{3}|[A-Z][a-z]{3}))?$/.test(v);
    if (!ok) return;
    document.cookie = 'cc_lang=' + (v ? encodeURIComponent(v) : '') + '; path=/; SameSite=Lax; max-age=' + (v ? 31536000 : 0);
    // A packed page (browser edition, Studio) reads the choice in the browser (app-lang-boot.js); Studio's hub keeps the same choice here.
    if (document.documentElement.getAttribute('data-edition')) {
      try { if (v) localStorage.setItem('cadcraft.studio.lang', v); else localStorage.removeItem('cadcraft.studio.lang'); } catch (e) { /* private mode */ }
    }
    // 0.14 (Studio size): a packed edition fetches the language once and keeps it, and keeps the choice with the account (app-lang-boot.js listens).
    // The website's own pages make no call: the server reads the cc_lang cookie on the next page and keeps it with the account (Prefs::applyAccountLanguage).
    if (document.documentElement.getAttribute('data-edition')) {
      try { window.dispatchEvent(new CustomEvent('cc-lang-chosen', { detail: { locale: v } })); } catch (e) { /* old browser */ }
    }
    var row = form.querySelector('[data-lang-reload-row]');
    if (row) row.hidden = false;
  }
  var reloadBtn = form.querySelector('[data-lang-reload]');
  if (reloadBtn) reloadBtn.addEventListener('click', function () {
    // ?lang= would win over nothing (the cookie is read first), but drop it so the address matches the choice.
    var u = new URL(location.href);
    if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); location.assign(u.href); } else location.reload();
  });
  form.addEventListener('input', function (e) {
    var t = e.target;
    if (t.name === 'left' || t.name === 'right') {
      setWidth(t.name, parseFloat(t.value), false);
      form.querySelector('[data-out="' + t.name + '"]').textContent = T('shell.settings.width', { n: width(t.name) });
    }
  });
  dlg.querySelector('[data-settings-reset]').addEventListener('click', function () {
    resetOrder(true);
    dlg.dispatchEvent(new CustomEvent('cc-settings-reset'));   // the app's own settings (its settings.inc)
    var kept = s.themes;   // Reset turns an own theme off and keeps the saved ones
    s = Object.assign({}, DEFAULTS, { themes: kept });
    try { localStorage.removeItem(KEY); } catch (e) {}
    try { var g0 = {}; GFIELDS.forEach(function (k) { g0[k] = k === 'themes' ? kept : DEFAULTS[k]; }); localStorage.setItem(GKEY, JSON.stringify(g0)); } catch (e) {}   // the shared entry too, back to the defaults (2026-12-10): else a reload or the next app brings the old interface size, text size and widths back; other open tabs follow
    applyZoom();
    applyUi();
    applyDensity();
    applyTb();
    layout();
    drawTheme();
    syncForm();
    window.dispatchEvent(new Event('cc-theme-setting'));
  });
  dlg.querySelector('[data-tb-arrange]').addEventListener('click', function () { dlg.close(); startArrange(); });
  dlg.querySelector('[data-tb-order-reset]').addEventListener('click', resetOrder);

  /* ---------------- 0.6 DF.8: Reset the layout ----------------
   * Everything that can hide or move a bar, a menu or a panel goes back to how the app starts; the theme, language, text
   * sizes and the app's own settings stay. `at` = the Studio hub's reset being applied (else now). */
  function resetLayout(at, quiet) {
    stopArrange();
    resetOrder(true);
    s.tbLock = false;
    if (window.ccInput && ccInput.setRibbon) ccInput.setRibbon(false);
    s.tb = DEFAULTS.tb; s.tbGroups = DEFAULTS.tbGroups; s.tbTouch = DEFAULTS.tbTouch; s.tbRows = DEFAULTS.tbRows;
    s.left = null; s.right = null; s.screen = 'normal';
    s.layoutAt = at || Date.now();
    save();
    if (window.ccShellPanels && ccShellPanels.reset) ccShellPanels.reset();
    if (window.ccInput && ccInput.resetLayout) ccInput.resetLayout();
    if (window.ccShellPhone) { try { ccShellPhone.tools(true); ccShellPhone.toolbarAt('top'); } catch (e) {} }
    if (window.ccShellScreen && ccShellScreen.mode() !== 'normal') ccShellScreen.goTo('normal');
    applyTb();
    layout();
    syncForm();
    if (!quiet && window.ccShellScreen) ccShellScreen.say(T('shell.layout.done', { app: dlg.getAttribute('data-app-name') }));
  }
  function hubReset() {   // the Studio hub's "Reset the layout in every app" ({at}), applied once per app
    var v = null;
    try { v = JSON.parse(localStorage.getItem(RESET_KEY) || 'null'); } catch (e) { v = null; }
    if (v && typeof v.at === 'number' && v.at > (s.layoutAt || 0) && v.at <= Date.now() + 60000) resetLayout(v.at, false);
  }
  if (UI) {
    var asReset = dlg.querySelector('[data-autosave-reset]');
    if (asReset) asReset.addEventListener('click', function () { setAutosave(null, null, true); });
    var layoutBtn = dlg.querySelector('[data-layout-reset]');
    if (layoutBtn) layoutBtn.addEventListener('click', function () { resetLayout(0, false); });
    window.addEventListener('storage', function (e) { if (e.key === RESET_KEY) hubReset(); });
    window.ccShellLayout = { reset: function () { resetLayout(0, false); } };
  }

  /* ---------------- 0.6 DF.27: the toolbar's own menu (right-click) and the lock ---------------- */
  function setLock(on) {
    s.tbLock = !!on;
    if (s.tbLock) stopArrange();
    save();
    applyTb();
    if (window.ccShellScreen) ccShellScreen.say(T(s.tbLock ? 'shell.tb.locked' : 'shell.tb.unlocked'));
  }
  var ctx = null, ctxBack = null;
  function closeCtx(refocus) {
    if (!ctx || ctx.hidden) return;
    ctx.hidden = true;
    if (refocus && ctxBack && ctxBack.isConnected) ctxBack.focus();
  }
  function ctxItems() {
    var styled = !!(tb && tb.classList.contains('cc-in-styled'));
    var rib = window.ccInput && ccInput.ribbon ? ccInput.ribbon() : null;
    var out = [];
    if (arranging) out.push({ k: 'done', icon: 'bi-check2', label: T('shell.tbmenu.done'), run: stopArrange });
    else out.push({ k: 'arrange', icon: 'bi-arrows-move', label: T('shell.tbmenu.arrange'), run: startArrange,
      why: s.tbLock ? T('shell.tbmenu.why.locked') : styled ? T('shell.tbmenu.why.style') : !shown(tb) ? T('shell.arrange.no_toolbar') : '' });
    out.push(s.tbLock
      ? { k: 'unlock', icon: 'bi-unlock', label: T('shell.tbmenu.unlock'), run: function () { setLock(false); } }
      : { k: 'lock', icon: 'bi-lock', label: T('shell.tbmenu.lock'), run: function () { setLock(true); } });
    out.push({ k: 'reset', icon: 'bi-arrow-counterclockwise', label: T('shell.tbmenu.reset'), run: function () { resetOrder(); },
      why: s.tbLock ? T('shell.tbmenu.why.locked') : styled ? T('shell.tbmenu.why.style') : !s.order ? T('shell.tbmenu.why.original') : '' });
    if (rib && rib.on) {
      out.push('-');
      out.push(rib.collapsed
        ? { k: 'pin', icon: 'bi-pin-angle', label: T('shell.tbmenu.pin'), run: function () { ccInput.setRibbon(false); } }
        : { k: 'collapse', icon: 'bi-chevron-bar-up', label: T('shell.tbmenu.collapse'), run: function () { ccInput.setRibbon(true); } });
    }
    out.push('-');
    out.push({ k: 'settings', icon: 'bi-gear', label: T('shell.tbmenu.settings'), run: function () {
      s.tab = 'general'; open();
      var set = form.querySelector('[data-tb-set]');
      if (set && dlg.ccShowSetting) dlg.ccShowSetting(set);
      if (set) { set.scrollIntoView({ block: 'nearest' }); var f = set.querySelector('input, button'); if (f) f.focus(); }
    } });
    return out;
  }
  function openCtx(x, y, back) {
    if (!ctx) {
      ctx = document.createElement('div');
      ctx.className = 'shell-ctx';
      ctx.setAttribute('role', 'menu');
      ctx.setAttribute('data-tb-menu', '');
      ctx.setAttribute('aria-label', T('shell.tbmenu'));
      ctx.addEventListener('click', function (e) {
        var b = e.target.closest('[role="menuitem"]');
        if (!b || b.getAttribute('aria-disabled') === 'true') return;
        var it = b.__ccItem;
        closeCtx(true);
        if (it) it.run();
      });
      ctx.addEventListener('keydown', function (e) {
        var items = [].slice.call(ctx.querySelectorAll('[role="menuitem"]'));
        var i = items.indexOf(document.activeElement);
        e.stopPropagation();   // the apps take arrows, letters and Enter on the document
        if (e.key === 'Escape') { e.preventDefault(); closeCtx(true); }
        else if (e.key === 'Tab') { closeCtx(false); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); items[e.key === 'Home' ? 0 : items.length - 1].focus(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (document.activeElement && ctx.contains(document.activeElement)) document.activeElement.click(); }
      });
      document.addEventListener('pointerdown', function (e) { if (ctx && !ctx.hidden && !ctx.contains(e.target)) closeCtx(false); }, true);
      window.addEventListener('blur', function () { closeCtx(false); });
      window.addEventListener('resize', function () { closeCtx(false); });
      body.appendChild(ctx);
    }
    ctx.replaceChildren();
    ctxItems().forEach(function (it) {
      if (it === '-') { ctx.appendChild(document.createElement('hr')); return; }
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.setAttribute('data-tb-menu-item', it.k);
      b.tabIndex = -1;
      var i = document.createElement('i');
      i.className = 'bi ' + it.icon;
      i.setAttribute('aria-hidden', 'true');
      var sp = document.createElement('span');
      sp.textContent = it.label;
      b.append(i, sp);
      if (it.why) { b.setAttribute('aria-disabled', 'true'); b.title = it.why; }
      b.__ccItem = it;
      ctx.appendChild(b);
    });
    ctxBack = back;
    ctx.hidden = false;
    var r = ctx.getBoundingClientRect();
    ctx.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    ctx.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    var first = ctx.querySelector('[role="menuitem"]:not([aria-disabled="true"])') || ctx.querySelector('[role="menuitem"]');
    if (first) first.focus();
  }
  if (UI && tb) {
    tb.addEventListener('contextmenu', function (e) {
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;   // the browser's own menu for text
      e.preventDefault();
      e.stopPropagation();
      var x = e.clientX, y = e.clientY;
      if (!x && !y) { var r = (e.target.getBoundingClientRect ? e.target : tb).getBoundingClientRect(); x = r.left; y = r.bottom; }   // the context-menu key
      openCtx(x, y, document.activeElement && document.activeElement !== body ? document.activeElement : null);
    });
    // Shift+F10 and the menu key, before the apps (CadCraft takes F10 for polar tracking)
    window.addEventListener('keydown', function (e) {
      if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey))) return;
      var a = document.activeElement;
      if (!a || !tb.contains(a) || (a.closest && a.closest('input, textarea, select, [contenteditable="true"]'))) return;
      e.preventDefault();
      e.stopPropagation();
      var r = a.getBoundingClientRect();
      openCtx(r.left, r.bottom, a);
    }, true);
  }
  dlg.addEventListener('close', function () {
    if (btn) { btn.setAttribute('aria-expanded', 'false'); if (!arranging) btn.focus(); }   // Arrange put the focus on the first tool
  });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });   // backdrop
  // The apps listen for keys and wheel on the window (shortcuts, zoom): stop them at the dialog's edge.
  ['keydown', 'keyup', 'wheel'].forEach(function (t) {
    dlg.addEventListener(t, function (e) { if (!(t === 'keydown' && e.key === 'Escape')) e.stopPropagation(); });
  });

  if (btn) {
    btn.hidden = false;
    btn.addEventListener('click', open);
  }
  // Capture phase, like Ctrl+Shift+F: the apps send typing to their own command lines.
  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === ',' || e.code === 'Comma')) {
      e.preventDefault();
      e.stopPropagation();
      if (dlg.open) dlg.close(); else open();
    }
  }, true);

  if (tb) { original = snapshot(); applyOrder(); }
  applyTb();
  applyZoom();
  applyUi();
  applyDensity();
  layout();
  // The floating (?) button reads the shared entry itself (app-whatcan.js); tell it that the entry changed.
  // Autosave interval (MW.537): the value is kept in the shared entry; the autosave code of this page (and of every other open app) listens.
  function applyAutosave() { try { window.dispatchEvent(new Event('cc-autosave-setting')); } catch (e) {} }
  function setAutosave(which, raw, reset) {
    var n = reset ? null : parseFloat(raw);
    if (reset) { s.asDelay = DEFAULTS.asDelay; s.asMax = DEFAULTS.asMax; }
    else if (isFinite(n)) { if (which === 'delay') s.asDelay = n; else s.asMax = n; }
    takeGlobal(s, { asDelay: s.asDelay, asMax: s.asMax });   // limits 1 to 600, longest wait not under the delay
    save(); applyAutosave(); syncForm();
  }
  function applyHandles() { try { window.dispatchEvent(new Event('cc-handles-setting')); } catch (e) {} }   // the app's drawing reads cc-settings-global itself (CadCraft: cadcraft.js)
  function applyWhatcan() { try { window.dispatchEvent(new Event('cc-whatcan-setting')); } catch (e) {} }
  // Another tab or app changed a shared setting, or the theme: follow it at once.
  function adoptGlobal() {
    var before = {}; GFIELDS.forEach(function (k) { before[k] = s[k]; });
    var g = readGlobal(); if (!g) return;
    takeGlobal(s, g);
    if (uiAutoOn() && before.uiAuto && s.uiAuto && uiOwn !== null) s.ui = before.ui;   // Automatic: this window's own size, not the one another window saved
    var changed = GFIELDS.filter(function (k) { return k === 'themes' ? JSON.stringify(before[k]) !== JSON.stringify(s[k]) : before[k] !== s[k]; });
    if (!changed.length) return;
    var has = function (k) { return changed.indexOf(k) !== -1; };
    savePerApp();   // this app's copy follows; the shared entry is not written back
    if (has('zoom')) { applyZoom(); requestAnimationFrame(placeHandles); }
    if (has('ui')) applyUi();
    if (has('uiAuto')) { uiSig = ''; uiOwn = null; if (s.uiAuto) uiAutoRun(true); else uiAutoShow(uiEnv()); }
    if (has('density')) applyDensity();
    if (has('left') || has('right')) layout();
    if (has('tb') || has('tbGroups')) applyTb();
    if (has('tips') && !s.tips) hideTip();
    if (has('whatcan')) applyWhatcan();
    if (has('handlesLayer')) applyHandles();
    if (has('vcAxes')) window.dispatchEvent(new Event('cc-viewcube-axes'));
    if (has('asDelay') || has('asMax')) applyAutosave();
    if (has('themes') || has('theme')) { drawTheme(); window.dispatchEvent(new Event('cc-theme-setting')); }
    if (dlg.open) syncForm();   // the screen mode and the toolbar lock are read where they are used: nothing to redraw
  }
  function themeFollow() {
    var th = themeChoice();
    setSpace(th === 'system' ? (dark && dark.matches ? 'model' : 'paper') : th);
    drawTheme();
    if (dlg.open) themeRadios();
  }
  window.addEventListener('storage', function (e) {
    if (e.key === GKEY) adoptGlobal();
    else if (e.key === 'cc-space') themeFollow();
    // the Global tab's settings that keep an entry of their own: tell this page the way a change made here does
    else if (e.key === 'cc-viewcube-at') { window.dispatchEvent(new Event('cc-viewcube-at')); if (dlg.open) syncForm(); }
    else if (e.key === 'cc-focushints') { if (dlg.open) syncForm(); }
    else if (e.key === 'cc-autofocus') { window.dispatchEvent(new Event('cc-autofocus-changed')); if (dlg.open) syncForm(); }
    else if ((e.key === TOURS_KEY || e.key === HW_KEY) && dlg.open) syncForm();
  });
  screenOnOpen();
  uiAutoInit();
  // Apps may finish building their panels after this script; place the handles again once they have.
  window.addEventListener('load', relayoutSoon);
  // A reset the Studio hub asked for while this app was closed: once app-panels.js and the menu style (a module that loads
  // its registry) are up.
  if (UI) window.addEventListener('load', function () {
    if (document.getElementById('cc-input') && !window.ccInput) window.addEventListener('cc-input-ready', hubReset, { once: true });
    else hubReset();
  });
})();
