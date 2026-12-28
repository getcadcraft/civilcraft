/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-shell.js — screen modes for every app's browser UI (app-shell.inc loads it; app-bar.inc has the button).
 *
 * One button (and Ctrl+Shift+F) cycles three modes:
 *   normal      the window as it is
 *   full        browser full screen; the app bar and the app's toolbar stay
 *   autohide    full screen and the bars slide away; they come back while the pointer is at the
 *               top edge (or a tap there, or keyboard focus inside them) and hide again after
 * Without the Fullscreen API (iPhone Safari) the cycle is normal → autohide → normal.
 * Esc (the browser's own full-screen exit) drops back to normal. Nothing is remembered:
 * full screen needs a click or key press every time.
 *
 * The bars are the app bar plus any toolbar that is a direct child of <main> (CadCraft,
 * MarkupCraft, TakeoffCraft); every app redraws through its ResizeObserver when they go. A workspace layout that puts the
 * toolbar in the drawing area (.ws-toolbar-strip, app-workspace.js) keeps it a bar: it hides with the others.
 *
 * 0.6 DF.8 (dev builds and releases from 0.6: the Settings dialog carries data-shell-ui): while the bars are hidden a small
 * "Show bars" tab stays at the top middle of the window (.shell-showbars), so a person who never found the top edge still
 * sees the way back; a click (or Enter) shows the bars, and from the keyboard puts the focus in the app bar so they stay.
 */
/* Shell strings (0.4 item 0.2; docs/LANG.md): assets/lang/shell/<locale>.json, embedded in the page with the app's
 * strings as #cc-lang by Lang::bootTag() (app-shell.inc). window.ccShellT(key, vars) is the shell's t() for its classic
 * scripts (app-settings.js, app-panels.js, app-offline.js) and help-panel.js: the same fills and plurals as i18n.js,
 * read from the same tag, so it works before (or without) any module loading i18n.js. A key with no string comes back
 * as the key (bin/test-shell-lang.mjs fails on any). */
(function () {
  'use strict';
  if (window.ccShellT) return;
  var cat = null, rules = {};
  function catalog() {
    if (cat) return cat;
    try { var tag = document.getElementById('cc-lang'); cat = tag ? JSON.parse(tag.textContent || 'null') : null; } catch (e) { cat = null; }
    if (!cat || typeof cat.strings !== 'object' || !cat.strings) cat = { locale: 'en', strings: {} };
    return cat;
  }
  function plural(forms, n, loc) {
    if (n !== undefined && n !== null && typeof forms['=' + n] === 'string') return forms['=' + n];
    var c = 'other';
    if (n !== undefined && n !== null) {
      try { rules[loc] = rules[loc] || new Intl.PluralRules(loc); c = rules[loc].select(Number(n)); } catch (e) { c = 'other'; }
    }
    return typeof forms[c] === 'string' ? forms[c] : forms.other;
  }
  // 0.13 PERF.55: a lab page may ship only the keys it reads at start and load the other groups on first use (the app's i18n.js,
  // globalThis.ccI18n). The shell's own copy of the catalog never loads them, so a key it lacks is asked of the app's (2026-12-04: the
  // ribbon layouts showed "tool.select" for every MarkupCraft tool).
  function app() { var I = window.ccI18n; return I && typeof I.has === 'function' && typeof I.t === 'function' ? I : null; }
  window.ccShellT = function (key, vars) {
    var c = catalog(), v = c.strings[key];
    if (window.ccWords && Object.prototype.hasOwnProperty.call(window.ccWords, key)) v = window.ccWords[key];   // MW.1225: a person's own words (CadCraft support folder)
    vars = vars || {};
    if ((v === undefined || v === null) && app() && app().has(key)) return app().t(key, vars);
    if (v === undefined || v === null) return key;
    var text = typeof v === 'string' ? v : plural(v, vars.n, c.locale);
    return String(text === undefined ? key : text).replace(/\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (m, k) {
      if (m === '{{') return '{';
      if (m === '}}') return '}';
      return Object.prototype.hasOwnProperty.call(vars, k) && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m;
    });
  };
  window.ccShellT.locale = function () { return catalog().locale; };
  // header.inc writes lang="en"; the page's text is in the catalog's language.
  if (document.getElementById('cc-lang') && document.documentElement.lang !== catalog().locale) document.documentElement.lang = catalog().locale;
  window.ccShellT.has = function (key) { var c = catalog(); return Object.prototype.hasOwnProperty.call(c.strings, key) || !!(app() && app().has(key)); };
})();

/* The desktop app (window.cadcraftDesktop, set by the desktop shell before the page loads) runs the browser edition
 * unchanged: its area chip says "Desktop", not "Browser edition" (desktop.md W.4 request). */
(function () {
  'use strict';
  if (!window.cadcraftDesktop) return;
  document.documentElement.classList.add('is-desktop');
  var chip = document.querySelector('.app-bar-area');
  if (chip && window.ccShellT && window.ccShellT.has('shell.bar.desktop')) chip.textContent = window.ccShellT('shell.bar.desktop');
})();

/* 0.11 PERF.18 (studio-11 -> lead): Studio's start log (startlog.rs) takes two marks, once per window: the app's module has run (DOMContentLoaded comes after every
 * deferred and module script) and the first view has been painted (two frames after the app says it is ready, else after load). Outside Studio there is no startLog. */
(function () {
  'use strict';
  var log = window.cadcraftDesktop && window.cadcraftDesktop.startLog;
  if (!log || typeof log.mark !== 'function') return;
  var mark = function (w) { try { var r = log.mark(w); if (r && typeof r.catch === 'function') r.catch(function () {}); } catch (e) { /* the log is optional */ } };
  var ran = function () { mark('app module running'); };   // i18n-ignore: protocol word of startlog.rs
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ran, { once: true }); else ran();
  var painted = false;
  var paint = function () { if (painted) return; painted = true; requestAnimationFrame(function () { requestAnimationFrame(function () { mark('first drawing paint'); }); }); };   // i18n-ignore: protocol word of startlog.rs
  window.addEventListener('cc-app-ready', paint, { once: true });
  if (document.readyState === 'complete') paint(); else window.addEventListener('load', function () { setTimeout(paint, 0); }, { once: true });
})();

(function () {
  'use strict';
  var T = window.ccShellT;
  var body = document.body;
  var btn = document.querySelector('[data-fs-cycle]');
  if (!body.classList.contains('app-shell') || !btn) return;

  var root = document.documentElement;
  var canFull = !!(root.requestFullscreen && document.fullscreenEnabled !== false);
  var ORDER = canFull ? ['normal', 'full', 'autohide'] : ['normal', 'autohide'];
  var NEXT_LABEL = { full: T('shell.screen.next.full'), autohide: T('shell.screen.next.autohide'), normal: canFull ? T('shell.screen.next.exit') : T('shell.screen.next.show') };
  var NOW_LABEL = { normal: T('shell.screen.now.normal'), full: T('shell.screen.now.full'), autohide: canFull ? T('shell.screen.now.autohide') : T('shell.screen.now.hidden') };
  var ICON = { full: 'bi-fullscreen', autohide: 'bi-window-fullscreen', normal: 'bi-fullscreen-exit' };

  var mode = 'normal';
  var hideTimer = 0;
  var hintTimer = 0;
  var icon = btn.querySelector('.bi');
  var label = btn.querySelector('.app-bar-fs-label');

  var edge = document.createElement('div');
  edge.className = 'shell-edge';
  edge.setAttribute('aria-hidden', 'true');
  var hint = document.createElement('p');
  hint.className = 'shell-hint';
  hint.setAttribute('role', 'status');
  body.append(edge, hint);

  // 0.6 DF.8: the always-visible way back while the bars are hidden
  var tab = null;
  if (document.querySelector('[data-app-settings][data-shell-ui]')) {
    tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'shell-showbars';
    tab.setAttribute('data-show-bars', '');
    tab.title = T('shell.showbars.title', { key: 'Ctrl+Shift+F' });
    var ti = document.createElement('i');
    ti.className = 'bi bi-chevron-bar-down';
    ti.setAttribute('aria-hidden', 'true');
    tab.append(ti, document.createTextNode(' ' + T('shell.showbars')));
    // no reveal on hover: the bars would slide in under the pointer and take the click meant for the tab
    tab.addEventListener('click', function (e) {
      if (mode !== 'autohide') return;
      reveal(true);
      if (e.detail === 0) {   // keyboard: into the bars, where the focus keeps them shown
        var first = firstInBars();
        if (first) first.focus();
      } else hideSoon();
    });
    // Enter / Space here, not on the document: several apps take Enter for their own command line
    tab.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      tab.click();
    });
    body.append(tab);
  }

  function bars() {
    var out = [];
    var bar = document.querySelector('.app-bar');
    if (bar) out.push(bar);
    // 0.12: a workspace layout's top chrome (ribbon, toolbox, menu bar: .ws-top) is a bar too, stacked UNDER the app bar. Before, it sat fixed at top 0
    // over the app bar, so in full screen the exit, Help and Settings buttons could not be clicked.
    var wsTop = document.querySelector('body.ws-chrome-on .ws-top');
    if (wsTop && !wsTop.hidden && out.indexOf(wsTop) === -1) out.push(wsTop);
    var main = document.querySelector('body.app-shell > main');
    if (main) for (var i = 0; i < main.children.length; i++) {
      if (main.children[i].getAttribute('role') === 'toolbar' && !main.children[i].hidden) out.push(main.children[i]);
    }
    // a workspace layout moved the toolbar into the drawing area (app-workspace.js: .ws-toolbar-strip in a stage region): still a bar
    var strip = main && main.querySelector('.ws-region > .ws-toolbar-strip');
    if (strip && !strip.hidden && out.indexOf(strip) === -1) out.push(strip);
    return out;
  }

  /** The first control a person can see in the bars: a workspace layout can hide the app bar and keep its own (.ws-top). */
  function firstInBars() {
    var found = null;
    bars().some(function (b) {
      found = Array.prototype.find.call(b.querySelectorAll('button:not([disabled]), summary, a[href]'), function (x) {
        return x.tabIndex >= 0 && x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden';
      });
      return !!found;
    });
    return found;
  }

  /** Stack the bars at the top (fixed) and remember how tall they are together. */
  function place() {
    var top = 0;
    bars().forEach(function (b) {
      b.classList.add('shell-bar');
      b.style.setProperty('--bar-top', top + 'px');
      top += b.getBoundingClientRect().height;
    });
    body.style.setProperty('--bars-h', top + 'px');
  }

  function unplace() {
    document.querySelectorAll('.shell-bar').forEach(function (b) {
      b.classList.remove('shell-bar');
      b.style.removeProperty('--bar-top');
    });
    body.style.removeProperty('--bars-h');
  }

  function reveal(on) {
    clearTimeout(hideTimer);
    body.classList.toggle('shell-reveal', !!on);
  }

  function hideSoon() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      var a = document.activeElement;
      var busy = body.classList.contains('shell-arranging') || bars().some(function (b) { return b.matches(':hover') || (a && b.contains(a)) || b.querySelector('details[open]'); });
      if (busy) hideSoon(); else reveal(false);
    }, 700);
  }

  function say(text) {
    clearTimeout(hintTimer);
    hint.textContent = text;
    body.classList.add('shell-hinting');
    hintTimer = setTimeout(function () { body.classList.remove('shell-hinting'); }, 3200);
  }

  function render() {
    var next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
    if (icon) icon.className = 'bi ' + ICON[next];
    if (label) label.textContent = NEXT_LABEL[next];
    btn.setAttribute('aria-label', T('shell.screen.btn.aria', { next: NEXT_LABEL[next], now: NOW_LABEL[mode] }));
    btn.title = T('shell.screen.btn.title', { now: NOW_LABEL[mode], next: NEXT_LABEL[next], key: 'Ctrl+Shift+F' });
    btn.setAttribute('aria-pressed', mode === 'normal' ? 'false' : 'true');
  }

  function apply(m) {
    mode = m;
    body.classList.toggle('shell-full', m !== 'normal');
    if (m === 'autohide') {
      place();
      body.classList.add('shell-autohide');
      reveal(false);
      say(document.fullscreenElement ? T('shell.screen.say.hidden_full') : T('shell.screen.say.hidden'));
    } else {
      body.classList.remove('shell-autohide');
      reveal(false);
      unplace();
      if (m === 'full') say(T('shell.screen.say.full', { key: 'Ctrl+Shift+F' }));
    }
    render();
  }

  function cycle() {
    var next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
    if (next === 'full' || (next === 'autohide' && canFull && !document.fullscreenElement)) {
      var p = root.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) {
        p.then(function () { apply(next); }, function () { say(T('shell.screen.say.refused')); });
        return;
      }
      apply(next);
    } else if (next === 'normal') {
      apply('normal');
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    } else {
      apply(next);
    }
  }

  /** Go straight to a mode (app-settings.js: the "when the app opens" default). Full screen needs a
   *  click or key press, so call it from one; 'autohide' without one hides the bars in the window. */
  function goTo(m) {
    if (ORDER.indexOf(m) === -1) return;
    if (m === 'normal') { if (mode !== 'normal') cycleTo('normal'); return; }
    if (canFull && !document.fullscreenElement && navigator.userActivation && navigator.userActivation.isActive) {
      var p = root.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) { p.then(function () { apply(m); }, function () { if (m === 'autohide') apply(m); }); return; }
    }
    if (m === 'autohide' || document.fullscreenElement) apply(m);
  }
  function cycleTo(m) {
    apply(m);
    if (m === 'normal' && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }
  // reveal(true) shows hidden bars until the pointer leaves them (app-settings.js: Arrange the toolbar keeps them out meanwhile)
  window.ccShellScreen = { goTo: goTo, mode: function () { return mode; }, canFull: canFull, say: say, reveal: function (on) { if (mode !== 'autohide') return; reveal(on); if (!on) return; hideSoon(); } };

  btn.hidden = false;
  render();
  btn.addEventListener('click', function () { cycle(); });

  // Capture phase: the apps send typing to their own command lines; this combination is ours.
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && (e.code === 'KeyF' || e.key === 'F' || e.key === 'f')) {
      e.preventDefault();
      e.stopPropagation();
      cycle();
    }
  }, true);

  // Esc or the browser's own controls left full screen: back to normal.
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && mode !== 'normal' && canFull) apply('normal');
  });

  edge.addEventListener('pointerenter', function () { reveal(true); });
  edge.addEventListener('pointerdown', function () { reveal(true); hideSoon(); });
  document.addEventListener('pointerover', function (e) {
    if (mode !== 'autohide' || !body.classList.contains('shell-reveal')) return;
    if (!e.target.closest || !e.target.closest('.shell-bar, .shell-edge, .shell-showbars')) hideSoon();
  });
  document.addEventListener('pointerdown', function (e) {
    if (mode === 'autohide' && !body.classList.contains('shell-arranging') && e.target.closest && !e.target.closest('.shell-bar, .shell-edge, .shell-showbars')) reveal(false);
  });
  document.addEventListener('focusin', function (e) {
    if (mode !== 'autohide') return;
    if (e.target.closest && e.target.closest('.shell-bar')) reveal(true); else hideSoon();
  });
  window.addEventListener('resize', function () { if (mode === 'autohide') place(); });
})();

/* Canvas panels (owner request m s-3032, 2026-12-19): every control that floats over a drawing or model canvas, in every app.
 *   find      no marking is needed: a direct child of a canvas's stage that is positioned over it (absolute or fixed), smaller than the stage,
 *             takes the pointer, and is not a menu, tooltip, dialog or a box the app places by script (inline left/top) is a canvas panel.
 *             The script tags it data-canvas-chrome="auto"; an app can also tag one by hand (data-canvas-chrome) or exclude one (data-canvas-chrome-ignore).
 *   hide      Alt+Shift+O, or the button after the screen-mode button in the app bar (made here, only where a panel exists): body.shell-overlays-off,
 *             app-shell.css hides every [data-canvas-chrome]. Kept per app in localStorage "cc-canvas-overlays:<slug>".
 *   move      from the keyboard: Alt+Shift+M picks a panel, the arrows move it (Shift: farther), Tab picks the next, Home puts it back, Enter ends.
 *   move      pause the pointer on a panel (a third of a second) and a grip appears at its top edge; drag the grip to move the panel (CSS `translate`,
 *             so a panel's own transform is kept), double-click it to put the panel back. The place is kept per app in "cc-canvas-places:<slug>" and
 *             pulled back inside the stage when the window is smaller. A touch press on a panel shows the grip the same way.
 * window.ccShellOverlays is the small API the tests use. */
(function () {
  'use strict';
  var body = document.body, fs = document.querySelector('[data-fs-cycle]');
  if (!body || !body.classList.contains('app-shell') || !fs) return;
  // New words wait for the shell's language lists (a lab-only string must not enter assets/lang/shell/en.json: every released /use page embeds it),
  // so each has its English text here until the release that carries it.
  var EN = { 'shell.overlays.hide': 'Hide canvas panels', 'shell.overlays.show': 'Show canvas panels', 'shell.overlays.btn.title': '{next} ({key})',   // i18n-ignore: held until the release
    'shell.overlays.say.off': 'Canvas panels hidden. Press {key} to show them.', 'shell.overlays.say.on': 'Canvas panels shown.',   // i18n-ignore: held until the release
    'shell.overlays.grip': 'Drag to move this panel. Double-click to put it back.',   // i18n-ignore: held until the release
    'shell.overlays.move.start': 'Moving {name}: arrows move it (Shift: farther), Tab picks the next panel, Home puts it back, Enter ends.',   // i18n-ignore: held until the release
    'shell.overlays.move.end': 'Panel moving ended.', 'shell.overlays.move.none': 'No canvas panels to move here.', 'shell.overlays.move.off': 'The canvas panels are hidden. Press {key} to show them first.' };   // i18n-ignore: held until the release   // i18n-ignore: held until the release
  var T = function (k, v) {
    if (window.ccShellT && window.ccShellT.has && window.ccShellT.has(k)) return window.ccShellT(k, v);
    return String(EN[k] === undefined ? k : EN[k]).replace(/\{(\w+)\}/g, function (m, n) { return v && v[n] !== undefined ? v[n] : m; });
  };
  var hp = document.querySelector('[data-help-panel][data-app]');
  var slug = (hp && hp.getAttribute('data-app')) || location.pathname.split('/')[2] || 'app';
  var KEY = 'cc-canvas-overlays:' + slug, PKEY = 'cc-canvas-places:' + slug, off = false, places = {};
  try { off = localStorage.getItem(KEY) === 'off'; } catch (e) { off = false; }
  try { places = JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; } catch (e) { places = {}; }
  function savePlaces() { try { localStorage.setItem(PKEY, JSON.stringify(places)); } catch (e) { /* private window: not kept */ } }

  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'app-bar-fs app-bar-overlays'; btn.hidden = true;
  btn.innerHTML = '<i class="bi bi-layers-half" aria-hidden="true"></i><span class="app-bar-fs-label"></span>';
  fs.insertAdjacentElement('afterend', btn);
  function marked() { return document.querySelector('[data-canvas-chrome]'); }

  // ---- finding the panels
  var SKIP = '.shell-bar, dialog, [role=dialog], [role=menu], [role=listbox], [role=tooltip], .dropdown-menu, .tooltip, [data-canvas-chrome-ignore], [data-cc-grip]';
  function stagesOf(canvas) {
    var r = canvas.getBoundingClientRect(), out = [];
    if (r.width < 200 || r.height < 140 || canvas.closest('dialog, .shell-bar')) return out;
    for (var a = canvas.parentElement, n = 0; a && a !== document.body && n < 3; a = a.parentElement, n++) {
      var q = a.getBoundingClientRect();
      if (q.width * q.height > r.width * r.height * 1.35) break;   // the stage is no bigger than its canvas (a little room for borders)
      out.push(a);
    }
    return out;
  }
  function isPanel(el, stage, sr) {
    if (el.nodeType !== 1 || /^(CANVAS|INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.matches(SKIP) || el.querySelector('canvas')) return false;
    if (el.hasAttribute('data-canvas-chrome')) return true;
    if (el.style.left || el.style.top || el.style.right || el.style.bottom) return false;   // the app puts this one by script (a cursor label, an editor)
    var cs = getComputedStyle(el);
    if (cs.position !== 'absolute' && cs.position !== 'fixed') return false;
    if (cs.pointerEvents === 'none') return false;
    if (/(^|[\s-])(tour|hint|busy|drop|splash|start|recover|toast|help|scrim|veil|modal|empty|fill)([\s-]|$)/i.test(String(el.className))) return false;   // cards and covers, not controls
    if (cs.display === 'none') return true;   // drawn only when asked for: tagged now, so the hide switch covers it when it shows
    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    return !(r.width > sr.width * .85 && r.height > sr.height * .85);
  }
  function scan() {
    var seen = new Set();
    document.querySelectorAll('canvas').forEach(function (c) {
      stagesOf(c).forEach(function (st) {
        if (seen.has(st)) return; seen.add(st);
        var sr = st.getBoundingClientRect();
        [].forEach.call(st.children, function (el) {
          if (!el.hasAttribute('data-canvas-chrome') && isPanel(el, st, sr)) el.setAttribute('data-canvas-chrome', 'auto');
        });
      });
    });
  }

  // ---- hide / show
  function render() {
    body.classList.toggle('shell-overlays-off', off);
    var next = T(off ? 'shell.overlays.show' : 'shell.overlays.hide');
    btn.setAttribute('aria-pressed', off ? 'true' : 'false');
    btn.setAttribute('aria-label', next);
    btn.title = T('shell.overlays.btn.title', { next: next, key: 'Alt+Shift+O' });
    btn.querySelector('.app-bar-fs-label').textContent = next;
    btn.hidden = !marked();
    if (off) hideGrip();
  }
  function set(v, quiet) {
    off = !!v;
    try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch (e) { /* private window: just not kept */ }
    if (off) { var a = document.activeElement; if (a && a.closest && a.closest('[data-canvas-chrome]')) a.blur(); }
    render();
    if (!quiet && window.ccShellScreen && ccShellScreen.say) ccShellScreen.say(T(off ? 'shell.overlays.say.off' : 'shell.overlays.say.on', { key: 'Alt+Shift+O' }));
  }
  btn.addEventListener('click', function () { set(!off); });
  // Capture phase, like Ctrl+Shift+F: the apps send typing to their own command lines.
  window.addEventListener('keydown', function (e) {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyO') { e.preventDefault(); e.stopPropagation(); set(!off); }
  }, true);

  // ---- moving
  function idOf(el) {
    var base = el.getAttribute('data-canvas-chrome-id') || el.id;
    if (!base) {
      var cl = String(el.className).split(/\s+/).filter(function (c) { return c && c !== 'cc-chrome-pick'; }).slice(0, 3).join('.');
      var d = [].find.call(el.attributes, function (a) { return /^data-/.test(a.name) && a.name !== 'data-canvas-chrome'; });
      base = cl || (d ? d.name : el.tagName.toLowerCase());
    }
    var sib = [].filter.call(el.parentElement ? el.parentElement.children : [], function (o) { return o.getAttribute('data-canvas-chrome') !== null; });
    var same = sib.filter(function (o) { return o !== el && !o.id && String(o.className).replace(/ ?cc-chrome-pick/, '') === String(el.className).replace(/ ?cc-chrome-pick/, ''); });
    return base + (same.length ? '#' + sib.indexOf(el) : '');
  }
  function stageOf(el) { return el.parentElement; }
  function put(el, x, y) { if (x || y) el.style.translate = Math.round(x) + 'px ' + Math.round(y) + 'px'; else el.style.removeProperty('translate'); }
  // keep a panel's moved place inside its stage: x and y are the offsets from where the app's own style puts it
  function clamp(el, x, y) {
    var st = stageOf(el); if (!st) return [x, y];
    var cur = el.style.translate, ox = 0, oy = 0;
    el.style.removeProperty('translate');
    var r = el.getBoundingClientRect(), s = st.getBoundingClientRect();
    if (cur) el.style.translate = cur;
    if (!r.width) return [x, y];
    var minX = s.left - r.left, maxX = s.right - r.right, minY = s.top - r.top, maxY = s.bottom - r.bottom;
    return [Math.min(Math.max(x, Math.min(minX, 0)), Math.max(maxX, 0)), Math.min(Math.max(y, Math.min(minY, 0)), Math.max(maxY, 0))];
  }
  function restoreAll() {
    document.querySelectorAll('[data-canvas-chrome]').forEach(function (el) {
      var p = places[idOf(el)];
      if (!p || el.dataset.ccMoving) return;
      var c = clamp(el, p.x, p.y); put(el, c[0], c[1]);
    });
  }

  var grip = document.createElement('button'), gripFor = null, showT = 0, hideT = 0, dragging = null;
  grip.type = 'button'; grip.className = 'cc-chrome-grip'; grip.hidden = true; grip.setAttribute('data-cc-grip', '');
  grip.innerHTML = '<i class="bi bi-grip-horizontal" aria-hidden="true"></i>';
  grip.setAttribute('aria-label', T('shell.overlays.grip')); grip.title = T('shell.overlays.grip');
  body.appendChild(grip);
  function placeGrip() {
    if (!gripFor) return;
    var r = gripFor.getBoundingClientRect(), gw = 34, gh = 14;
    grip.style.left = Math.round(Math.max(2, Math.min(innerWidth - gw - 2, r.left + r.width / 2 - gw / 2))) + 'px';
    grip.style.top = Math.round(Math.max(2, r.top - gh / 2)) + 'px';
  }
  function showGrip(el) { if (off || dragging) return; gripFor = el; grip.hidden = false; placeGrip(); }
  function hideGrip() { clearTimeout(showT); clearTimeout(hideT); if (dragging) return; grip.hidden = true; gripFor = null; }
  function panelAt(t) { var el = t && t.closest ? t.closest('[data-canvas-chrome]') : null; return el && !el.closest('[data-cc-grip]') ? el : null; }
  document.addEventListener('pointerover', function (e) {
    if (off || dragging || e.buttons) return;
    if (e.target === grip || (e.target.closest && e.target.closest('[data-cc-grip]'))) { clearTimeout(hideT); return; }
    var el = panelAt(e.target);
    if (el) {
      clearTimeout(hideT);
      if (el === gripFor && !grip.hidden) return;
      clearTimeout(showT);
      showT = setTimeout(function () { showGrip(el); }, e.pointerType === 'touch' ? 0 : 300);   // the pause
    } else {
      clearTimeout(showT);
      if (!grip.hidden) { clearTimeout(hideT); hideT = setTimeout(hideGrip, 350); }
    }
  }, true);
  grip.addEventListener('pointerdown', function (e) {
    if (!gripFor || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    var el = gripFor, p = places[idOf(el)] || { x: 0, y: 0 };
    dragging = { el: el, sx: e.clientX, sy: e.clientY, x0: p.x, y0: p.y, id: e.pointerId };
    el.dataset.ccMoving = '1';
    try { grip.setPointerCapture(e.pointerId); } catch (x) { /* an old engine: the window listeners still follow */ }
  });
  grip.addEventListener('pointermove', function (e) {
    if (!dragging || e.pointerId !== dragging.id) return;
    var c = clamp(dragging.el, dragging.x0 + e.clientX - dragging.sx, dragging.y0 + e.clientY - dragging.sy);
    put(dragging.el, c[0], c[1]); dragging.at = c; placeGrip();
  });
  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== dragging.id)) return;
    var d = dragging; dragging = null; delete d.el.dataset.ccMoving;
    if (d.at) { if (d.at[0] || d.at[1]) places[idOf(d.el)] = { x: d.at[0], y: d.at[1] }; else delete places[idOf(d.el)]; savePlaces(); }
    placeGrip();
  }
  grip.addEventListener('pointerup', endDrag); grip.addEventListener('pointercancel', endDrag);
  grip.addEventListener('dblclick', function () { if (!gripFor) return; delete places[idOf(gripFor)]; put(gripFor, 0, 0); savePlaces(); placeGrip(); });
  grip.addEventListener('pointerleave', function () { if (!dragging) { clearTimeout(hideT); hideT = setTimeout(hideGrip, 350); } });
  window.addEventListener('resize', function () { restoreAll(); placeGrip(); });
  window.addEventListener('scroll', function () { if (!grip.hidden) placeGrip(); }, true);

  // ---- moving from the keyboard: Alt+Shift+M picks a panel, arrows move it (Shift = 4 times as far), Tab / Shift+Tab pick the next or previous,
  // Home puts it back, Enter or Esc ends. The place is kept like a dragged one.
  var pick = null;
  function visiblePanels() { return [].filter.call(document.querySelectorAll('[data-canvas-chrome]'), function (e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); }
  function say(k, v) { if (window.ccShellScreen && ccShellScreen.say) ccShellScreen.say(T(k, v)); }
  function pickPanel(el) {
    if (pick) pick.classList.remove('cc-chrome-pick');
    pick = el; if (!el) return;
    el.classList.add('cc-chrome-pick');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* an old engine */ }
  }
  function moveBy(el, dx, dy) {
    var id = idOf(el), p = places[id] || { x: 0, y: 0 }, c = clamp(el, p.x + dx, p.y + dy);
    put(el, c[0], c[1]);
    if (c[0] || c[1]) places[id] = { x: c[0], y: c[1] }; else delete places[id];
    savePlaces();
  }
  function endPick(quiet) { pickPanel(null); if (!quiet) say('shell.overlays.move.end'); }
  window.addEventListener('keydown', function (e) {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyM') {
      e.preventDefault(); e.stopPropagation();
      if (pick) { endPick(); return; }
      if (off) { say('shell.overlays.move.off', { key: 'Alt+Shift+O' }); return; }
      var all = visiblePanels(); if (!all.length) { say('shell.overlays.move.none'); return; }
      pickPanel(all[0]); say('shell.overlays.move.start', { name: idOf(all[0]) });
      return;
    }
    if (!pick) return;
    if (!pick.isConnected || off) { endPick(true); return; }
    var k = e.key, step = e.shiftKey ? 64 : 16;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'ArrowLeft') moveBy(pick, -step, 0); else if (k === 'ArrowRight') moveBy(pick, step, 0);
    else if (k === 'ArrowUp') moveBy(pick, 0, -step); else if (k === 'ArrowDown') moveBy(pick, 0, step);
    else if (k === 'Home') { delete places[idOf(pick)]; put(pick, 0, 0); savePlaces(); }
    else if (k === 'Tab') {
      var all2 = visiblePanels(), i = all2.indexOf(pick), n = all2.length;
      if (!n) { endPick(true); return; }
      var nx = all2[(i + (e.shiftKey ? -1 : 1) + n) % n]; pickPanel(nx); say('shell.overlays.move.start', { name: idOf(nx) });
    }
    else if (k === 'Escape' || k === 'Enter') endPick();
    else return;   // any other key is the app's own
    e.preventDefault(); e.stopPropagation();
    placeGrip();
  }, true);
  grip.addEventListener('keydown', function (e) {   // the grip is a button: with the focus on it the arrows move the panel too
    var st = e.shiftKey ? 64 : 16, m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (!m || !gripFor) return;
    e.preventDefault(); moveBy(gripFor, m[0], m[1]); placeGrip();
  });

  // ---- keeping up with the apps (they draw many panels late)
  var timer = 0;
  function later() { if (timer) return; timer = setTimeout(function () { timer = 0; scan(); restoreAll(); render(); }, 400); }
  scan(); restoreAll(); render();
  if (typeof MutationObserver === 'function') {
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t && t.nodeType === 1 && !(t.closest && t.closest('[data-cc-grip]'))) { later(); return; } }
    }).observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  }
  window.addEventListener('load', later);
  window.ccShellOverlays = { pick: function () { return pick; }, set: function (v) { set(v, true); }, hidden: function () { return off; }, toggle: function () { set(!off); }, scan: function () { scan(); restoreAll(); render(); }, places: function () { return places; } };
})();

/* Dialogs (0.7 D7.05, session studio-07; map docs/apps/app-dialogs.md): every in-page <dialog> can be moved by its title bar,
 * and a dialog that asks for it (data-popout) opens in a window of its own in Studio, as the panels do.
 *
 *   move      press and drag the dialog's title bar (the heading's row: a heading with only buttons beside it); a double-click
 *             on the bar centres it again; Alt+Shift+arrows move it from the keyboard (16 px, Shift+Alt+Ctrl 64 px). The
 *             place is remembered per dialog in localStorage "cc-dialog-places:<slug>" and brought back on screen when the
 *             window is smaller. Not on phones (up to 760 px wide: the dialogs are sheets there).
 *   own window  a dialog marked data-popout gets a button in its title bar when the page runs in the desktop shell
 *             (window.cadcraftDesktop: Studio and the desktop apps). The <dialog> moves into one same-origin pop-up with
 *             adoptNode, so its listeners and the app's references survive; it is shown there without the page behind it
 *             going inert. Closing the dialog (its own close button, or the app calling close()) closes the window and puts
 *             the element back; closing the window closes the dialog. showModal() on a dialog in its window just brings the
 *             window forward.
 * window.ccShellDialogs is the small API the tests use. */
(function () {
  'use strict';
  var meta = document.querySelector('[data-app-settings]');
  var SLUG = meta && meta.getAttribute('data-app');
  if (!SLUG || window.ccShellDialogs) return;
  var T = window.ccShellT || function (k) { return k; };
  var APP = (meta && meta.getAttribute('data-app-name')) || 'App';
  var KEY = 'cc-dialog-places:' + SLUG;
  var small = window.matchMedia ? window.matchMedia('(max-width: 760px)') : { matches: false };   // i18n-ignore (a media query)
  var ready = typeof WeakSet === 'function';
  if (!ready) return;
  var set = new WeakSet();
  var popped = [];   // [{d, w, home: {parent, next}, showModal, show}]
  var root = document.documentElement;
  var NO_DRAG = 'button, a, input, select, textarea, summary, label, [contenteditable], [role="button"], [role="tab"]';

  function load() { try { var m = JSON.parse(localStorage.getItem(KEY) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
  function save(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* private window: the place is just not kept */ } }
  function heading(d) {
    var id = d.getAttribute('aria-labelledby'), h = id && d.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(id) : id));
    return h || d.querySelector('h1, h2, h3, [role="heading"]');
  }
  /** The title bar: the heading's row when it holds little besides the heading (a close button, a chip), else the heading. */
  function barOf(d) {
    var h = heading(d);
    if (!h) return null;
    var p = h.parentElement;
    if (p && p !== d && p.querySelector('input, select, textarea') === null && (p.textContent || '').trim().length <= (h.textContent || '').trim().length + 40) return p;
    return h;
  }
  function nameOf(d) {
    var h = heading(d);
    return d.getAttribute('data-dialog') || d.id || (h && h.id) || d.getAttribute('aria-labelledby') || ((h && h.textContent) || 'dialog').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  }
  function clamp(d, x, y) {
    var w = d.ownerDocument.defaultView;
    var vw = w.innerWidth, vh = w.innerHeight, keep = 64;
    return { x: Math.round(Math.min(Math.max(x, keep - d.offsetWidth), vw - keep)), y: Math.round(Math.min(Math.max(y, 0), vh - 40)) };
  }
  function put(d, x, y) {
    var c = clamp(d, x, y), s = d.style;
    s.position = 'fixed'; s.margin = '0'; s.inset = 'auto'; s.left = c.x + 'px'; s.top = c.y + 'px'; s.transform = 'none';
    return c;
  }
  function centre(d) {
    var s = d.style;
    ['position', 'margin', 'inset', 'left', 'top', 'transform'].forEach(function (k) { s.removeProperty(k); });
  }
  function remember(d, c) { var m = load(); m[nameOf(d)] = c ? { x: c.x, y: c.y } : undefined; save(JSON.parse(JSON.stringify(m))); }
  function restore(d) {
    if (small.matches || d.classList.contains('shell-dw-dialog')) return;
    var p = load()[nameOf(d)];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) put(d, p.x, p.y); else centre(d);
  }
  /** An open dialog is shown whole (owner 2026-12-17: a place kept on a big screen must not leave it off a laptop's). The kept place
   *  is applied again first and not overwritten, so the big screen gets it back. */
  function fit(d) {
    if (!d.open || small.matches || d.classList.contains('shell-dw-dialog')) return;
    restore(d);
    if (!d.style.left) return;   // centred by its stylesheet: already on screen
    // the layout box, never getBoundingClientRect (s-3263): a dialog still growing in from its button reports the small, shifted box of that motion,
    // and Settings was then placed by it, almost wholly off the right edge
    var w = d.ownerDocument.defaultView;
    d.style.left = Math.round(Math.max(0, Math.min(parseFloat(d.style.left), w.innerWidth - d.offsetWidth))) + 'px';
    d.style.top = Math.round(Math.max(0, Math.min(parseFloat(d.style.top), w.innerHeight - d.offsetHeight))) + 'px';
  }
  window.addEventListener('resize', function () { [].forEach.call(document.querySelectorAll('dialog[open]'), function (d) { if (set.has(d)) fit(d); }); });
  var sized = typeof ResizeObserver === 'function' ? new ResizeObserver(function (list) { list.forEach(function (e) { fit(e.target); }); }) : null;   // opening, and content filled in after it
  function say(t) { if (window.ccShellScreen && ccShellScreen.say) ccShellScreen.say(t); }

  function setup(d) {
    if (set.has(d)) return;
    set.add(d);
    var bar = barOf(d);
    if (!bar) return;
    bar.classList.add('shell-dlg-bar');
    bar.setAttribute('title', bar.getAttribute('title') || T('shell.dialogs.bar.title'));
    var drag = null;
    bar.addEventListener('pointerdown', function (e) {
      if (small.matches || d.classList.contains('shell-dw-dialog') || (e.button !== undefined && e.button !== 0) || (e.target.closest && e.target.closest(NO_DRAG) && e.target !== bar)) return;
      var r = d.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
      put(d, r.left, r.top);
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events: fine without */ }
      e.preventDefault();
    });
    bar.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      put(d, e.clientX - drag.dx, e.clientY - drag.dy);
    });
    function end(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag = null;
      try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      var r = d.getBoundingClientRect();
      remember(d, { x: Math.round(r.left), y: Math.round(r.top) });
    }
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('dblclick', function (e) {
      if (small.matches || d.classList.contains('shell-dw-dialog') || (e.target.closest && e.target.closest(NO_DRAG) && e.target !== bar)) return;
      centre(d); remember(d, null);
    });
    d.addEventListener('keydown', function (e) {
      if (!e.altKey || !e.shiftKey || small.matches || d.classList.contains('shell-dw-dialog')) return;
      var step = e.ctrlKey ? 64 : 16, dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (!dx && !dy) return;
      e.preventDefault(); e.stopPropagation();
      var r = d.getBoundingClientRect(), c = put(d, r.left + dx, r.top + dy);
      remember(d, c);
      say(T('shell.dialogs.moved'));
    });
    if (d.hasAttribute('data-popout') && window.cadcraftDesktop && typeof window.open === 'function') {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'shell-dlg-pop';
      b.setAttribute('aria-label', T('shell.dialogs.popout'));
      b.title = T('shell.dialogs.popout.title');
      b.innerHTML = '<i class="bi bi-window-stack" aria-hidden="true"></i>';
      b.addEventListener('click', function () { popOut(d); });
      var close = bar.querySelector('.cc-x, [data-close], [aria-label][class*="close"]');
      if (close && close.parentNode === bar) bar.insertBefore(b, close); else bar.appendChild(b);
    }
    d.addEventListener('close', function () { var p = popEntry(d); if (p) dock(p, false); });
    restore(d);
    if (sized) sized.observe(d);
  }

  /* ---------------- Own window (Studio) ---------------- */
  function popEntry(d) { for (var i = 0; i < popped.length; i++) if (popped[i].d === d) return popped[i]; return null; }
  function syncLook(w) {
    ['data-space', 'data-cc-density', 'class', 'style', 'lang'].forEach(function (a) {
      var v = root.getAttribute(a);
      if (a === 'class') { w.document.documentElement.className = v || ''; return; }
      if (v === null) w.document.documentElement.removeAttribute(a); else w.document.documentElement.setAttribute(a, v);
    });
  }
  function setupWindow(w, title) {
    var doc = w.document;
    if (!doc.head) doc.documentElement.appendChild(doc.createElement('head'));
    if (!doc.body) doc.documentElement.appendChild(doc.createElement('body'));
    var vp = doc.createElement('meta'); vp.name = 'viewport'; vp.content = 'width=device-width, initial-scale=1'; doc.head.appendChild(vp);
    doc.title = title;
    try { window.ccTooltips && window.ccTooltips.attach(w); } catch (e) { /* the window keeps the browser's own tips */ }
    document.querySelectorAll('head link[rel~="stylesheet"][href], head style').forEach(function (node) {
      var c;
      if (node.tagName === 'LINK') { c = doc.createElement('link'); c.rel = 'stylesheet'; c.href = node.href; } else { c = doc.createElement('style'); c.textContent = node.textContent; }
      doc.head.appendChild(c);
    });
    var icon = document.querySelector('link[rel~="icon"]');
    if (icon) { var ic = doc.createElement('link'); ic.rel = 'icon'; ic.href = icon.href; doc.head.appendChild(ic); }
    doc.body.className = 'app-shell shell-dw ' + [].filter.call(document.body.classList, function (c) { return /^layer-/.test(c); }).join(' ');
    syncLook(w);
  }
  function popOut(d) {
    if (popEntry(d)) { try { popEntry(d).w.focus(); } catch (e) { /* gone */ } return true; }
    var r = d.getBoundingClientRect();
    var feat = 'popup=yes,width=' + Math.round(Math.max(520, r.width + 32)) + ',height=' + Math.round(Math.max(360, Math.min(r.height + 56, (screen.availHeight || 900) * 0.9)));
    var w = window.open('', 'cc-dialog-' + SLUG + '-' + nameOf(d), feat);
    if (!w) { say(T('shell.dialogs.blocked')); return false; }
    var h = heading(d), title = T('shell.dialogs.window.title', { name: ((h && h.textContent) || '').trim() || APP, app: APP });
    try { setupWindow(w, title); } catch (err) { try { w.close(); } catch (e2) { /* nothing to close */ } say(T('shell.dialogs.blocked')); return false; }
    var entry = { d: d, w: w, home: { parent: d.parentNode, next: d.nextSibling }, own: { showModal: Object.prototype.hasOwnProperty.call(d, 'showModal'), show: Object.prototype.hasOwnProperty.call(d, 'show') }, mo: null, gone: false };
    popped.push(entry);
    ['left', 'top', 'position', 'margin', 'inset', 'transform'].forEach(function (k) { d.style.removeProperty(k); });
    d.classList.add('shell-dw-dialog');
    w.document.body.appendChild(w.document.adoptNode(d));
    // The page asking for the dialog again (PLOT, Layer manager …) brings the window forward instead.
    d.showModal = d.show = function () { try { w.focus(); } catch (e) { /* closed */ } };
    if (!d.open) d.setAttribute('open', '');
    w.document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); d.close(); } });
    w.addEventListener('pagehide', function () { if (!entry.gone) dock(entry, true); });
    entry.mo = new MutationObserver(function () { if (!w.closed) syncLook(w); });
    entry.mo.observe(root, { attributes: true, attributeFilter: ['data-space', 'data-cc-density', 'class', 'style', 'lang'] });
    try { w.focus(); } catch (e) { /* fine */ }
    return true;
  }
  /** Back into the page. `closeWindowToo`: the window is already going; else it is closed here. A dialog still open is closed
   *  (the window going away is the person closing the dialog). */
  function dock(entry, fromWindow) {
    if (entry.gone) return;
    entry.gone = true;
    popped.splice(popped.indexOf(entry), 1);
    var d = entry.d, w = entry.w;
    try { if (entry.mo) entry.mo.disconnect(); } catch (e) { /* ok */ }
    if (!entry.own.showModal) delete d.showModal;
    if (!entry.own.show) delete d.show;
    d.classList.remove('shell-dw-dialog');
    var wasOpen = d.open;
    var parent = entry.home.parent && entry.home.parent.isConnected ? entry.home.parent : document.body;
    var next = entry.home.next && entry.home.next.parentNode === parent ? entry.home.next : null;
    parent.insertBefore(document.adoptNode(d), next);
    if (wasOpen) { d.removeAttribute('open'); try { d.dispatchEvent(new Event('close')); } catch (e) { /* ok */ } }
    if (!fromWindow) { try { w.close(); } catch (e) { /* already gone */ } }
  }
  window.addEventListener('pagehide', function () { popped.slice().forEach(function (p) { try { p.w.close(); } catch (e) { /* ok */ } }); });

  /* ---------------- Watching for dialogs ---------------- */
  function visit(d) { if (d.tagName === 'DIALOG') { setup(d); if (d.open) restore(d); } }
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'attributes') { if (m.target.tagName === 'DIALOG' && m.target.open) visit(m.target); return; }
      m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { visit(n); if (n.querySelectorAll) n.querySelectorAll('dialog').forEach(visit); } });
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true });
  document.querySelectorAll('dialog').forEach(setup);
  window.addEventListener('resize', function () {
    if (small.matches) return;
    document.querySelectorAll('dialog[open]').forEach(function (d) { if (d.style.position === 'fixed') { var r = d.getBoundingClientRect(); put(d, r.left, r.top); } });
  });

  window.ccShellDialogs = { popOut: popOut, popped: function () { return popped.map(function (p) { return p.d; }); }, places: load, nameOf: nameOf, barOf: barOf };
})();

/* 0.9 FX.86: the "Starting up…" indicator lives in assets/js/app-boot.js, a plain script placed right after the chip in app-bar.inc so it runs
 * during parsing, not after it (a deferred script started about 2 s late). */

/* 0.9 FX.87: the version / lab build is the title of the area badge (app-bar.inc); app-tooltips.js shows it as the one Bootstrap tooltip. */

/* 2026-11-09 (owner): ONE function sets the tab title for every app. The page's own title (app-shell.inc) is "<App> | CadCraft" on /use and "<App> — Lab | CadCraft" on /lab;
 * with a document open it becomes  [• ]<document name> — <App>[ — Lab] | CadCraft : the unsaved mark first, a long document name cut in its own text (never the app name or the
 * suffix), and the "| CadCraft" suffix always last. ccSetDocTitle(name, dirty) with no name puts the plain page title back.
 * THE PATTERN IS THIS ONE FUNCTION (TITLE_MAX is the cut length). */
(function () {
  var TITLE_MAX = 48, base = document.title, SUFFIX = ' | CadCraft';
  var head = base.slice(-SUFFIX.length) === SUFFIX ? base.slice(0, -SUFFIX.length) : base;
  window.ccSetDocTitle = function (name, dirty) {
    var n = String(name == null ? '' : name).trim();
    if (!n) { document.title = base; return base; }
    if (n.length > TITLE_MAX) n = n.slice(0, TITLE_MAX - 1).trimEnd() + '…';
    document.title = (dirty ? '• ' : '') + n + ' — ' + head + SUFFIX;
    return document.title;
  };
})();

/* The bar's panels stack by use (owner 2026-11-22): Problems, Help and the tools panels (Engines, Calculations …) all open docked
   top-right at the same z-index (1040), so the one LAST in the page won, not the one last clicked. Now whichever was opened or
   clicked last is on top: each gets z-index 1040 + n as it is shown or pressed. Still below Bootstrap's modals (1050+), so Find
   and Settings (modal dialogs, top layer) stay above all of them. The lab and release 0.10.1 on (body.shell-bar-next, app-shell.inc);
   older releases stay as published. */
(function () {
  'use strict';
  var SEL = '.ccp, .cct, .help-panel', BASE = 1040, MAX = 1049, n = 0;
  function raise(el) {
    if (!el || el.hidden) return;
    if (el.style.zIndex && +el.style.zIndex === BASE + n && n) return;   // already on top
    if (n >= MAX - BASE) {   // renumber the open ones in their current order, so the count never reaches the modals
      var open = Array.prototype.slice.call(document.querySelectorAll(SEL)).filter(function (p) { return !p.hidden && p.style.zIndex; })
        .sort(function (a, b) { return +a.style.zIndex - +b.style.zIndex; });
      n = 0; open.forEach(function (p) { p.style.zIndex = String(BASE + (++n)); });
    }
    el.style.zIndex = String(BASE + (++n));
  }
  function start() {
    if (!document.body.classList.contains('shell-bar-next')) return;
    // pressed: bring that panel up (capture, before the panel's own handlers)
    document.addEventListener('pointerdown', function (e) { var p = e.target.closest && e.target.closest(SEL); if (p) raise(p); }, true);
    document.addEventListener('focusin', function (e) { var p = e.target.closest && e.target.closest(SEL); if (p) raise(p); }, true);
    // shown: a panel whose `hidden` goes away (or that is added shown) comes up on top
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'attributes') { if (m.target.matches && m.target.matches(SEL) && !m.target.hidden) raise(m.target); return; }
        m.addedNodes.forEach(function (node) { if (node.nodeType === 1 && node.matches(SEL) && !node.hidden) raise(node); });
      });
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* Owner 2026-11-28 ("make a modal (not js alert)"): window.ccConfirm(message, { ok, cancel, danger }) asks a yes/no question in the app's own dialog instead of the
 * browser's confirm() box, and resolves true or false (Esc, the backdrop and Cancel = false). `ok` is the word on the button that goes ahead (the caller's own verb, such
 * as "New" or "Delete"; default "OK"); `cancel` defaults to the shell's "Cancel". One question at a time: a second call while one is open answers false. */
(function () {
  'use strict';
  var open = null;
  window.ccConfirm = function (message, opts) {
    opts = opts || {};
    if (open || typeof HTMLDialogElement === 'undefined') return Promise.resolve(open ? false : !window.confirm || window.confirm(String(message)));
    return new Promise(function (resolve) {
      var T = function (k, d) { var v = typeof window.ccShellT === 'function' ? window.ccShellT(k) : k; return v && v !== k ? v : d; };
      var dlg = document.createElement('dialog'), p = document.createElement('p'), row = document.createElement('div'), no = document.createElement('button'), yes = document.createElement('button');
      dlg.className = 'cc-confirm'; dlg.setAttribute('role', 'alertdialog'); p.className = 'cc-confirm-text'; p.id = 'cc-confirm-' + Date.now(); dlg.setAttribute('aria-describedby', p.id);
      p.textContent = String(message); row.className = 'cc-confirm-row';
      no.type = 'button'; no.className = 'cc-confirm-btn btn-line btn-sm-cc'; no.textContent = opts.cancel || T('shell.iu.cancel', 'Cancel');
      yes.type = 'button'; yes.className = 'cc-confirm-btn is-go btn-plot btn-sm-cc' + (opts.danger ? ' is-danger btn-danger' : ''); yes.textContent = opts.ok || 'OK';
      row.append(no, yes); dlg.append(p, row); document.body.appendChild(dlg);
      var back = document.activeElement, done = function (v) { if (!open) return; open = null; try { dlg.close(); } catch (e) {} dlg.remove(); try { if (back && back.focus) back.focus(); } catch (e) {} resolve(v); };
      open = dlg;
      no.addEventListener('click', function () { done(false); }); yes.addEventListener('click', function () { done(true); });
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); done(false); });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) done(false); });   // the backdrop
      dlg.showModal(); yes.focus();
    });
  };
})();

/* AX.1: Tab stays inside a modal dialog (Settings, Find and the rest); the browser lets it walk out to its own bar otherwise. */
(function () {
  'use strict';
  function stops(dlg) {
    var all = Array.prototype.filter.call(dlg.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'), function (n) {
      return n.tabIndex >= 0 && !n.disabled && !n.closest('[inert]') && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
    });
    // a radio group is one stop: its checked button, else its first
    return all.filter(function (n) {
      if (n.type !== 'radio' || !n.name) return true;
      var group = all.filter(function (m) { return m.type === 'radio' && m.name === n.name; });
      return n === (group.filter(function (m) { return m.checked; })[0] || group[0]);
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    var dlg = e.target && e.target.closest ? e.target.closest('dialog') : null;
    if (!dlg || !dlg.matches(':modal') || e.target.matches('textarea, [contenteditable="true"]')) return;
    var list = stops(dlg);
    if (!list.length) { e.preventDefault(); return; }
    var at = e.target, first = list[0], last = list[list.length - 1], to = null;
    if (at.type === 'radio') at = list.filter(function (n) { return n.name === at.name && n.type === 'radio'; })[0] || at;
    if (e.shiftKey && (at === first || at === dlg)) to = last;
    else if (!e.shiftKey && at === last) to = first;
    if (to) { e.preventDefault(); to.focus(); }
  }, true);
})();

/* Owner 2026-12-14 ("full screen, bug reporting, help, settings (far right)"): on the app bar, Report a problem, Help, Settings and Full screen
 * are the last four buttons, whatever the shell and the apps add later (they insert in front of Settings). Report and Help are moved to sit
 * just before Settings; Settings and Full screen keep their places. The phone bar orders itself (app-phone.js) and is left alone. */
(function () {
  'use strict';
  var bar = document.querySelector('.app-bar');
  if (!bar || typeof MutationObserver === 'undefined') return;
  var SEL = ['.app-bar-report', '.app-bar-help', '.app-bar-settings', '.app-bar-fs'];
  var busy = false;
  function keep() {
    busy = false;
    if (document.documentElement.classList.contains('cc-phone')) return;
    var four = [];
    SEL.forEach(function (s) { var n = bar.querySelector(':scope > ' + s); if (n) four.push(n); });
    if (four.length < 2) return;
    var last = four[four.length - 1], inside = false, stray = false;
    for (var n = four[0]; n && n !== last; n = n.nextElementSibling) {
      if (four.indexOf(n) >= 0) { inside = true; continue; }
      if (inside && n.tagName === 'BUTTON' && !n.hidden) { stray = true; break; }
    }
    if (!stray) return;
    for (var i = 0; i < four.length - 1; i++) bar.insertBefore(four[i], last);   // in order, just before the last of the four
  }
  new MutationObserver(function () { if (!busy) { busy = true; (window.requestAnimationFrame || setTimeout)(keep); } }).observe(bar, { childList: true });
  keep();
})();
