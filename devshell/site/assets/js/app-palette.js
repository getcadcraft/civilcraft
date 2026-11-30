/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-palette.js — the command palette, the same in every app (0.4 item 1.8, session shell). app-shell.inc loads it on
 * every app page. Ctrl+K (⌘K on a Mac; captured before the apps' own keys) or the app bar's search button opens it.
 *
 * What it finds, gathered fresh each time it opens (so it follows the app's state, add-ons, the toolbar order):
 *   tools     every button and menu item of the app's toolbar, More menus included (<main>'s direct-child role=toolbar,
 *             BimCraft's [data-toolbar]); the name is its aria-label / label text, the group its role=group label.
 *             Running one = clicking it. Disabled ones are listed with the reason the app gives (title), and do not run.
 *   settings  every control in the Settings dialog: opens Settings on the right tab and puts focus on it.
 *   shell     Help, Settings, full screen, save for offline, panels window, reset layout.
 *   help      the help topics of this app (opens the topic in the help panel).
 *   input     builds with menu styles (0.5 IP.2, window.ccInput): every command of the app's registry, with the key of the
 *             style in use in the key column (the toolbar's own buttons for those commands are left to it).
 *   app       whatever the app registers: window.ccPalette.register([{id, label, group, keywords, hint, run}]) — e.g.
 *             CadCraft's command-line commands. register() returns an unregister function.
 * Search: every word must match (name, group, keywords, hint); name matches rank first, then recently used (per app,
 * localStorage "cc-palette:<slug>"); on an equal match commands come before settings, settings before help.
 * ↑/↓, Home/End, Enter runs, Esc closes; typing never reaches the app.
 * Words: shell strings shell.palette.*.
 */
(function () {
  'use strict';
  var body = document.body;
  var dlgSettings = document.querySelector('[data-app-settings]');
  if (!body.classList.contains('app-shell') || !dlgSettings) return;
  var SLUG = dlgSettings.getAttribute('data-app');
  var KEY = 'cc-palette:' + SLUG;
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || '') || /Macintosh/.test(navigator.userAgent || '');
  function T(k, v) { return window.ccShellT ? window.ccShellT(k, v) : k; }
  var registered = [];

  /* ---------------- Gathering ---------------- */
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function toolbar() {
    var m = document.querySelector('body.app-shell > main');
    if (!m) return null;
    for (var i = 0; i < m.children.length; i++) if (m.children[i].getAttribute('role') === 'toolbar') return m.children[i];
    return m.querySelector('[data-toolbar][role="toolbar"]');
  }
  function nameOf(el) {
    var n = el.getAttribute('aria-label') || '';
    if (!n) {
      var c = el.cloneNode(true);
      c.querySelectorAll('kbd, .visually-hidden, [aria-hidden="true"]').forEach(function (k) { k.remove(); });
      n = c.textContent;
    }
    return clean(n);
  }
  function keyOf(el) {
    var k = el.querySelector('kbd');
    if (k) return clean(k.textContent);
    var m = /\(([^()]{1,24})\)\s*\.?$/.exec(el.getAttribute('title') || '');
    return m ? m[1] : '';
  }
  function gatherTools() {
    var tb = toolbar(), out = [], seen = {};
    if (!tb) return out;
    var input = window.ccInput && typeof window.ccInput.covers === 'function' ? window.ccInput : null;
    tb.querySelectorAll('button, summary, [role="menuitem"], a[href]').forEach(function (el, i) {
      if (el.closest('.shell-arrange-bar')) return;
      if (input && input.covers(el)) return;   // a command of the menu style: listed from the style below, with its key
      if (el.tagName === 'SUMMARY' || el.getAttribute('aria-haspopup') === 'true' || el.getAttribute('aria-haspopup') === 'menu') return;   // menus themselves
      var name = nameOf(el);
      if (!name || name.length > 80) return;
      var grp = el.closest('[role="group"]');
      var group = grp ? clean(grp.getAttribute('aria-label')) : '';
      var det = el.closest('details');
      var more = det ? clean(det.querySelector('summary') && nameOf(det.querySelector('summary'))) : '';
      var id = 'tool:' + (group || '-') + ':' + name;
      if (seen[id]) return;
      seen[id] = 1;
      var off = el.disabled || el.getAttribute('aria-disabled') === 'true';
      // Hidden right now (a toolbar or group the app shows only in some states, e.g. before a file is open): listed, not run.
      var hiddenNow = !det && (el.offsetParent === null || !!el.closest('[hidden]'));
      out.push({
        id: id, kind: 'tool', label: name, group: [group, more].filter(Boolean).join(' › ') || T('shell.palette.group.tools'),
        hint: off ? clean(el.getAttribute('title')) || T('shell.palette.disabled') : hiddenNow ? T('shell.palette.disabled') : '', key: keyOf(el), disabled: !!(off || hiddenNow), order: i,
        run: function () { if (det && !det.open) { el.click(); } else el.click(); }
      });
    });
    return out;
  }
  function gatherSettings() {
    var out = [];
    dlgSettings.querySelectorAll('[data-settings-pane]').forEach(function (pane) {
      var tab = pane.getAttribute('data-settings-pane');
      pane.querySelectorAll('fieldset.shell-set').forEach(function (fs) {
        if (fs.hidden) return;
        var legend = clean(fs.querySelector('legend') && fs.querySelector('legend').textContent);
        var controls = fs.querySelectorAll('select, input, button');
        var done = {};
        controls.forEach(function (c) {
          var label = '';
          if (c.id) { var l = dlgSettings.querySelector('label[for="' + c.id + '"]'); if (l) label = clean(l.textContent); }
          if (!label) { var wrap = c.closest('label'); if (wrap) label = clean(wrap.textContent); }
          if (!label && c.tagName === 'BUTTON') label = nameOf(c);
          if (!label && c.type === 'radio') return;
          if (c.type === 'radio') label = legend + ': ' + label;
          if (!label || done[label]) return;
          done[label] = 1;
          out.push({ id: 'set:' + tab + ':' + label, kind: 'setting', label: label, group: T('shell.palette.group.settings') + (legend ? ' › ' + legend : ''), hint: '',
            run: function () { openSetting(tab, c); } });
        });
      });
    });
    return out;
  }
  function openSetting(tab, c) {
    var open = document.querySelector('[data-settings-open]');
    if (!dlgSettings.open) { if (open && !open.hidden) open.click(); else dlgSettings.showModal(); }
    var t = dlgSettings.querySelector('[data-settings-tab="' + tab + '"]');
    if (t && t.getAttribute('aria-selected') !== 'true') t.click();
    if (dlgSettings.ccShowSetting) dlgSettings.ccShowSetting(c);   // 0.7 sections: only the picked one shows
    setTimeout(function () {
      try { c.scrollIntoView({ block: 'center' }); } catch (e) {}
      c.focus();
      var fs = c.closest('fieldset');
      if (fs) { fs.classList.add('shell-palette-flash'); setTimeout(function () { fs.classList.remove('shell-palette-flash'); }, 1200); }
    }, 30);
  }
  function gatherShell() {
    var out = [];
    var add = function (id, sel, label, kb) {
      var el = document.querySelector(sel);
      if (!el || el.hidden) return;
      out.push({ id: 'shell:' + id, kind: 'shell', label: label, group: T('shell.palette.group.app'), key: kb || '', run: function () { el.click(); } });
    };
    add('help', '[data-help-open]', T('shell.palette.cmd.help'), 'F1');
    add('settings', '[data-settings-open]', T('shell.palette.cmd.settings'), isMac ? '⌘,' : 'Ctrl+,');
    add('fullscreen', '[data-fs-cycle]', T('shell.palette.cmd.screen'), isMac ? '⌃⇧F' : 'Ctrl+Shift+F');
    add('offline', '[data-offline]:not([disabled])', T('shell.palette.cmd.offline'));
    add('panels-window', '[data-panels-window]:not([hidden])', T('shell.settings.panels.window'));
    add('panels-reset', '[data-panels-reset]', T('shell.settings.panels.reset'));
    return out;
  }
  function gatherHelp() {
    // The help panel's topics, when it has loaded them (it loads on first open; opening the palette asks for them).
    var h = window.cadcraftHelp;
    if (!h || typeof h.topics !== 'function') return [];
    return h.topics().map(function (t) {
      return { id: 'help:' + t.scope + '/' + t.slug, kind: 'help', label: t.title, group: T('shell.palette.group.help'), hint: t.summary || '', keywords: (t.keywords || []).join(' '),
        run: function () { h.open(t.slug, t.scope); } };
    });
  }
  /** Menus, keys and mouse (0.5 IP.2; assets/js/app-input-ui.js, builds whose manifest says "input"): every command of the
   *  app's registry, named and placed as the style in use names and places it, with that style's key in the key column. */
  function gatherInput() {
    var input = window.ccInput;
    if (!input || typeof input.paletteItems !== 'function') return [];
    return input.paletteItems().map(function (c, i) {
      return { id: c.id, kind: 'tool', label: clean(c.label), group: clean(c.group) || T('shell.palette.group.tools'), key: clean(c.key), hint: clean(c.hint),
        disabled: !!c.disabled, order: i, run: c.run };
    });
  }
  function gather() {
    return gatherInput().concat(gatherTools(), registered.map(function (r) { return r; }), gatherSettings(), gatherShell(), gatherHelp());
  }

  /* ---------------- Search ---------------- */
  function recent() { try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function remember(id) {
    var r = recent().filter(function (x) { return x !== id; });
    r.unshift(id);
    try { localStorage.setItem(KEY, JSON.stringify(r.slice(0, 30))); } catch (e) {}
  }
  function norm(s) { return String(s || '').toLocaleLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function kindRank(it) { return it.kind === 'setting' ? 1 : it.kind === 'help' ? 2 : 0; }
  function search(items, q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    var rec = recent();
    var scored = [];
    items.forEach(function (it) {
      var name = norm(it.label), rest = norm([it.group, it.keywords, it.hint, it.key].join(' '));
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (name.indexOf(w) === 0) score += 12;
        else if (name.indexOf(' ' + w) !== -1) score += 9;
        else if (name.indexOf(w) !== -1) score += 6;
        else if (rest.indexOf(w) !== -1) score += 2;
        else return;
      }
      var r = rec.indexOf(it.id);
      if (r !== -1) score += words.length ? Math.max(0, 5 - r * 0.25) : 100 - r;
      if (it.disabled) score -= 1;
      if (it.kind === 'help') score -= words.length ? 1 : 50;
      scored.push({ it: it, score: score });
    });
    // equal match: commands (toolbar, menu style, the app's own, the shell's) before settings, settings before help topics —
    // a setting named like a command (CivilCraft's "Select") never outranks the command itself (0.5 final sweep)
    scored.sort(function (a, b) { return b.score - a.score || kindRank(a.it) - kindRank(b.it) || (a.it.order || 0) - (b.it.order || 0) || a.it.label.localeCompare(b.it.label); });
    return scored.map(function (s) { return s.it; });
  }

  /* ---------------- The dialog ---------------- */
  var dlg, input, list, status, items = [], shown = [], active = 0, returnFocus = null;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'shell-palette';
    dlg.setAttribute('aria-label', T('shell.palette.title'));
    dlg.setAttribute('data-palette', '');
    input = document.createElement('input');
    input.type = 'search';
    input.className = 'shell-palette-input';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'shell-palette-list');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.placeholder = T('shell.palette.placeholder');
    input.setAttribute('aria-label', T('shell.palette.placeholder'));
    list = document.createElement('ul');
    list.className = 'shell-palette-list';
    list.id = 'shell-palette-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', T('shell.palette.results'));
    status = document.createElement('p');
    status.className = 'shell-palette-status';
    status.setAttribute('role', 'status');
    var foot = document.createElement('p');
    foot.className = 'shell-palette-foot';
    foot.textContent = T('shell.palette.foot');
    dlg.append(input, list, status, foot);
    body.appendChild(dlg);
    input.addEventListener('input', function () { render(); });
    dlg.addEventListener('keydown', onKey);
    ['keyup', 'keypress', 'wheel'].forEach(function (t) { dlg.addEventListener(t, function (e) { e.stopPropagation(); }); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () {
      body.classList.remove('shell-palette-open');
      setExpanded(false);
      var f = returnFocus; returnFocus = null;
      if (f && document.contains(f) && f !== document.body && !pendingRun) { try { f.focus({ preventScroll: true }); } catch (e) {} }
      if (pendingRun) { var r = pendingRun; pendingRun = null; setTimeout(r, 0); }
    });
  }
  var pendingRun = null;
  function onKey(e) {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); move(e.key === 'PageDown' ? 8 : -8); }
    else if ((e.key === 'Home' || e.key === 'End') && e.ctrlKey) { e.preventDefault(); active = e.key === 'Home' ? 0 : shown.length - 1; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); close(); }
  }
  function move(d) { if (!shown.length) return; active = Math.max(0, Math.min(shown.length - 1, active + d)); mark(); }
  function mark() {
    var opts = list.children;
    for (var i = 0; i < opts.length; i++) opts[i].setAttribute('aria-selected', i === active ? 'true' : 'false');
    var cur = opts[active];
    if (cur) { input.setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function render() {
    var q = input.value;
    shown = search(items, q).slice(0, 60);
    active = 0;
    list.replaceChildren();
    shown.forEach(function (it, i) {
      var li = document.createElement('li');
      li.id = 'shell-palette-opt-' + i;
      li.setAttribute('role', 'option');
      li.className = 'shell-palette-opt' + (it.disabled ? ' is-disabled' : '');
      li.setAttribute('data-palette-id', it.id);
      if (it.disabled) li.setAttribute('aria-disabled', 'true');
      var name = document.createElement('span');
      name.className = 'shell-palette-name';
      name.textContent = it.label;
      var grp = document.createElement('span');
      grp.className = 'shell-palette-group';
      grp.textContent = it.group || '';
      li.append(name, grp);
      if (it.key) { var k = document.createElement('kbd'); k.textContent = it.key; li.append(k); }
      if (it.hint) { var h = document.createElement('span'); h.className = 'shell-palette-hint'; h.textContent = it.hint; li.append(h); }
      li.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      li.addEventListener('click', function () { active = i; run(it); });
      li.addEventListener('pointermove', function () { if (active !== i) { active = i; mark(); } });
      list.appendChild(li);
    });
    mark();
    status.textContent = shown.length ? T('shell.palette.count', { n: shown.length }) : T('shell.palette.none', { q: q });
  }
  function run(it) {
    if (!it) return;
    if (it.disabled) { status.textContent = it.hint || T('shell.palette.disabled'); return; }
    remember(it.id);
    pendingRun = function () { try { it.run(); } catch (e) { if (window.ccShellScreen) window.ccShellScreen.say(T('shell.palette.failed', { name: it.label })); } };
    dlg.close();
  }
  function open() {
    if (!dlg) build();
    if (dlg.open) { input.select(); return; }
    // Let the help panel load its topics in the background so they are searchable next time (and now, if quick).
    if (window.cadcraftHelp && window.cadcraftHelp.load) window.cadcraftHelp.load().then(function () { if (dlg.open && !input.value) { items = gather(); render(); } });
    returnFocus = document.activeElement;
    items = gather();
    input.value = '';
    render();
    dlg.showModal();
    body.classList.add('shell-palette-open');
    setExpanded(true);
    input.focus();
  }
  // the bar's Find button goes solid while the dialog is open, like Help, Problems and Settings (owner 2026-11-22)
  function setExpanded(on) { document.querySelectorAll('.app-bar-palette[data-palette-open]').forEach(function (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }); }
  function close() { if (dlg && dlg.open) dlg.close(); }

  // Ctrl+K / ⌘K, captured before the apps (their command lines take typing).
  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
      if (dlg && dlg.open) return;   // the dialog's own handler closes it
      e.preventDefault();
      e.stopPropagation();
      open();
    }
  }, true);
  var btn = document.querySelector('[data-palette-open]');
  if (btn) {
    btn.hidden = false;
    btn.setAttribute('aria-expanded', 'false');
    btn.title = T('shell.palette.button.title', { key: isMac ? '⌘K' : 'Ctrl+K' });
    btn.addEventListener('click', open);
  }

  window.ccPalette = {
    open: open,
    close: close,
    /** Add app commands: [{id, label, group?, keywords?, hint?, key?, run}] → unregister(). */
    register: function (list2) {
      var add = (Array.isArray(list2) ? list2 : [list2]).filter(function (c) { return c && c.id && c.label && typeof c.run === 'function'; })
        .map(function (c) { return { id: 'app:' + String(c.id), kind: 'app', label: clean(c.label), group: clean(c.group) || T('shell.palette.group.commands'), keywords: clean(c.keywords), hint: clean(c.hint), key: clean(c.key), run: c.run }; });
      registered = registered.concat(add);
      return function () { registered = registered.filter(function (c) { return add.indexOf(c) === -1; }); };
    },
    items: function () { return gather().map(function (i) { return { id: i.id, kind: i.kind, label: i.label, group: i.group, disabled: !!i.disabled }; }); },
    search: function (q) { return search(gather(), q).map(function (i) { return i.id; }); }
  };
})();
