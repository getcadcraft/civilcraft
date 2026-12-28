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
  // MW.363: strings not yet in the shell language files read their English here (a lab-only string never goes into the shell file)
  function L(k, fb, v) { var t = T(k, v); if (t === k) { t = fb; if (v) Object.keys(v).forEach(function (n) { t = t.replace('{' + n + '}', v[n]); }); } return t; }
  // MW.363: other words (also), pins, options — per app, in local storage, like the last-used list
  var WORDS = {};   // command id → words another program uses (data file per app, window.ccPalette.setWords)
  var PKEY = 'cc-palette-pins:' + SLUG, OKEY = 'cc-palette-opts:' + SLUG, UKEY = 'cc-palette-words:' + SLUG;
  function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pins() { var v = jget(PKEY, []); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }).slice(0, 6) : []; }
  function opts() { var o = jget(OKEY, {}); return { typing: !!o.typing, pointer: !!o.pointer }; }
  function ownWords() { var o = jget(UKEY, {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  function alsoOf(id) {
    var k = String(id).replace(/^input:/, '').replace(/^app:/, '');
    return [].concat(WORDS[k] || [], ownWords()[id] || []);
  }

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
    var all = gatherInput().concat(gatherTools(), registered.map(function (r) { return r; }), gatherSettings(), gatherShell(), gatherHelp());
    all.forEach(function (it) { if (it.kind === 'tool' || it.kind === 'app') { var a = alsoOf(it.id); if (a.length || it.also) it.also = (it.also || []).concat(a); } });
    return all;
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
  function compact(s) { return s.replace(/[^a-z0-9]+/g, ''); }
  function search(items, q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    var rec = recent();
    var pin = pins();
    var scored = [];
    items.forEach(function (it) {
      var name = norm(it.label), rest = norm([it.group, it.keywords, it.hint, it.key].join(' '));
      var score = 0, via = null;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (name.indexOf(w) === 0) score += 12;
        else if (name.indexOf(' ' + w) !== -1) score += 9;
        else if (name.indexOf(w) !== -1) score += 6;
        else if (rest.indexOf(w) !== -1) score += 2;
        else {
          // another program's word for it: ranks below a match on our own name, and says which word matched
          var hit = null;
          if (it.also) for (var j = 0; j < it.also.length && !hit; j++) {
            var a = norm(it.also[j]);
            if (a.indexOf(w) !== -1 || (compact(w).length > 2 && compact(a).indexOf(compact(w)) !== -1)) hit = it.also[j];
          }
          if (!hit) return;
          score += 4; via = via || hit;
        }
      }
      it._via = via;
      if (!words.length && pin.indexOf(it.id) !== -1) score += 1000 - pin.indexOf(it.id) * 10;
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
    dlg.setAttribute('aria-modal', 'true');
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
    var gear = document.createElement('button');
    gear.type = 'button'; gear.className = 'shell-palette-gear'; gear.setAttribute('data-palette-gear', '');
    gear.setAttribute('aria-expanded', 'false'); gear.textContent = '⚙';
    gear.setAttribute('aria-label', L('shell.palette.options', 'Find a command options'));
    gear.title = gear.getAttribute('aria-label');
    panelOpts = buildOptions();
    gear.addEventListener('click', function () { var on = panelOpts.hidden; panelOpts.hidden = !on; gear.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) syncOptions(); });
    dlg.append(input, gear, panelOpts, list, status, foot);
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
  var pendingRun = null, panelOpts = null;
  function buildOptions() {
    var d = document.createElement('div');
    d.className = 'shell-palette-options'; d.hidden = true; d.setAttribute('data-palette-options', '');
    function check(name, label, note) {
      var l = document.createElement('label'); l.className = 'shell-palette-opt-row';
      var c = document.createElement('input'); c.type = 'checkbox'; c.setAttribute('data-palette-opt', name);
      c.addEventListener('change', function () { var o = opts(); o[name] = c.checked; jset(OKEY, o); });
      var t = document.createElement('span'); t.textContent = label;
      l.append(c, t);
      if (note) { var n = document.createElement('small'); n.textContent = note; l.append(n); }
      return l;
    }
    d.append(
      check('typing', L('shell.palette.opt.typing', 'Open by typing'), L('shell.palette.opt.typing.note', 'A letter typed over the view opens this box with that letter. Single-key commands of your key set, number entry and command lines keep their keys.')),
      check('pointer', L('shell.palette.opt.pointer', 'Open at the pointer'), L('shell.palette.opt.pointer.note', 'The box opens where the pointer is, kept inside the window.')));
    var h = document.createElement('p'); h.className = 'shell-palette-opt-head'; h.textContent = L('shell.palette.words', 'Your own words');
    var cmd = document.createElement('select'); cmd.setAttribute('data-palette-own-cmd', '');
    cmd.setAttribute('aria-label', L('shell.palette.words.cmd', 'Command'));
    var w = document.createElement('input'); w.type = 'text'; w.setAttribute('data-palette-own-word', ''); w.maxLength = 40;
    w.setAttribute('aria-label', L('shell.palette.words.word', 'A word for this command'));
    w.placeholder = L('shell.palette.words.word', 'A word for this command');
    var add = document.createElement('button'); add.type = 'button'; add.setAttribute('data-palette-own-add', ''); add.textContent = L('shell.palette.words.add', 'Add');
    var ul = document.createElement('ul'); ul.className = 'shell-palette-own-list'; ul.setAttribute('data-palette-own-list', '');
    add.addEventListener('click', function () {
      var v = clean(w.value), id = cmd.value; if (!v || !id) return;
      var o = ownWords(); o[id] = (o[id] || []).filter(function (x) { return norm(x) !== norm(v); }).concat(v); jset(UKEY, o); w.value = ''; syncOptions();
    });
    d.append(h, cmd, w, add, ul);
    return d;
  }
  function syncOptions() {
    var o = opts();
    panelOpts.querySelectorAll('[data-palette-opt]').forEach(function (c) { c.checked = !!o[c.getAttribute('data-palette-opt')]; });
    var cmd = panelOpts.querySelector('[data-palette-own-cmd]'), ul = panelOpts.querySelector('[data-palette-own-list]');
    var cmds = items.filter(function (i) { return i.kind === 'tool' || i.kind === 'app'; }), byId = {};
    cmds.forEach(function (i) { byId[i.id] = i; });
    var cur = cmd.value;
    cmd.replaceChildren();
    cmds.slice().sort(function (a, b) { return a.label.localeCompare(b.label); }).forEach(function (i) { var op = document.createElement('option'); op.value = i.id; op.textContent = i.label; cmd.appendChild(op); });
    if (cur) cmd.value = cur;
    ul.replaceChildren();
    var own = ownWords();
    Object.keys(own).forEach(function (id) {
      (own[id] || []).forEach(function (word) {
        var li = document.createElement('li'); li.textContent = word + ' → ' + (byId[id] ? byId[id].label : id) + ' ';
        var rm = document.createElement('button'); rm.type = 'button'; rm.textContent = L('shell.palette.words.remove', 'Remove');
        rm.setAttribute('aria-label', L('shell.palette.words.remove.named', 'Remove {word}', { word: word }));
        rm.addEventListener('click', function () { var o = ownWords(); o[id] = (o[id] || []).filter(function (x) { return x !== word; }); if (!o[id].length) delete o[id]; jset(UKEY, o); syncOptions(); });
        li.appendChild(rm); ul.appendChild(li);
      });
    });
  }
  function onKey(e) {
    e.stopPropagation();
    if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); movePin(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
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
  var dragId = null, keepId = null;
  function togglePin(id) {
    var p = pins(), i = p.indexOf(id);
    if (i !== -1) p.splice(i, 1); else if (p.length < 6) p.push(id); else { status.textContent = L('shell.palette.pins.full', 'Six commands are pinned already: unpin one first.'); return; }
    jset(PKEY, p); keepId = id; render();
  }
  function movePinTo(id, beforeId) {
    var p = pins().filter(function (x) { return x !== id; }), j = p.indexOf(beforeId);
    p.splice(j === -1 ? p.length : j, 0, id); jset(PKEY, p); keepId = id; render();
  }
  function movePin(d) {
    var it = shown[active], p = pins();
    if (!it || input.value.trim() || p.indexOf(it.id) === -1) return false;
    var i = p.indexOf(it.id), j = i + d;
    if (j < 0 || j >= p.length) return true;
    p.splice(i, 1); p.splice(j, 0, it.id); jset(PKEY, p); keepId = it.id; render();
    return true;
  }
  function render() {
    var q = input.value;
    shown = search(items, q).slice(0, 60);
    if (keepId) { var ki = shown.findIndex(function (x) { return x.id === keepId; }); active = ki === -1 ? 0 : ki; keepId = null; } else active = 0;
    var pinList = pins();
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
      if (it._via && input.value.trim()) { var mv = document.createElement('span'); mv.className = 'shell-palette-hint shell-palette-matches'; mv.textContent = L('shell.palette.matches', 'matches: {word}', { word: it._via }); li.append(mv); }
      if (it.kind === 'tool' || it.kind === 'app' || it.kind === 'shell') {
        var pinned = pinList.indexOf(it.id) !== -1;
        var pb = document.createElement('button');
        pb.type = 'button'; pb.className = 'shell-palette-pin'; pb.setAttribute('data-palette-pin', '');
        pb.setAttribute('aria-pressed', pinned ? 'true' : 'false'); pb.tabIndex = -1;
        // i18n-ignore: the English fallbacks of L(<key chosen by pinned>, …); the scanner reads a plain 'key' only
        pb.setAttribute('aria-label', L(pinned ? 'shell.palette.unpin' : 'shell.palette.pin', pinned ? 'Unpin {name}' : 'Pin {name}', { name: it.label }));
        // i18n-ignore: the English fallbacks of L(<key chosen by pinned>, …); the scanner reads a plain 'key' only
        pb.title = L(pinned ? 'shell.palette.unpin.title' : 'shell.palette.pin.title', pinned ? 'Unpin' : 'Pin (up to six; Alt+Up or Alt+Down moves a pinned one)');
        pb.textContent = pinned ? '★' : '☆';
        pb.addEventListener('pointerdown', function (e) { e.preventDefault(); });
        pb.addEventListener('click', function (e) { e.stopPropagation(); togglePin(it.id); });
        li.append(pb);
        if (pinned && !input.value.trim()) {
          li.draggable = true;
          li.addEventListener('dragstart', function (e) { dragId = it.id; try { e.dataTransfer.setData('text/plain', it.id); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} });
          li.addEventListener('dragover', function (e) { if (dragId) e.preventDefault(); });
          li.addEventListener('drop', function (e) { e.preventDefault(); if (dragId && dragId !== it.id) movePinTo(dragId, it.id); dragId = null; });
        }
      }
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
  function open(seed, at) {
    if (!dlg) build();
    if (dlg.open) { input.select(); return; }
    if (typeof seed !== 'string') seed = '';
    // Let the help panel load its topics in the background so they are searchable next time (and now, if quick).
    if (window.cadcraftHelp && window.cadcraftHelp.load) window.cadcraftHelp.load().then(function () { if (dlg.open && !input.value) { items = gather(); render(); } });
    returnFocus = document.activeElement;
    items = gather();
    input.value = seed;
    panelOpts.hidden = true;
    render();
    dlg.showModal();
    placeAt(at && opts().pointer ? at : null);
    body.classList.add('shell-palette-open');
    setExpanded(true);
    input.focus();
    if (seed) input.setSelectionRange(seed.length, seed.length);
  }
  // At the pointer: the box opens where the pointer is, kept inside the window
  function placeAt(pt) {
    dlg.style.margin = dlg.style.top = dlg.style.left = '';
    if (!pt) return;
    var r = dlg.getBoundingClientRect(), x = Math.max(8, Math.min(pt.x, innerWidth - r.width - 8)), y = Math.max(8, Math.min(pt.y, innerHeight - r.height - 8));
    dlg.style.margin = '0'; dlg.style.left = x + 'px'; dlg.style.top = y + 'px';
  }
  var lastPt = { x: 0, y: 0 };
  window.addEventListener('pointermove', function (e) { lastPt = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
  // Open by typing (Settings in the box; off by default): a letter typed over the view with nothing waiting for it. It never steals:
  // a single-key command or the first letter of a letter sequence (W L) of the key set in use, a field, number entry, a modal, a held modifier or a key the app already used.
  // The first stroke of a key: a sequence of letters is shown run together ("WL" for W then L), anything else spaced ("Ctrl+K Ctrl+S")
  function firstStroke(k) { var t = String(k).trim(); return /^[A-Za-z]{2,4}$/.test(t) ? t.charAt(0) : t.split(/\s+/)[0]; }
  function singleKeyOwned(ch) {
    var I = window.ccInput;
    if (!I || typeof I.commands !== 'object' || typeof I.keysOf !== 'function') return false;
    var up = ch.toUpperCase();
    return I.commands.some(function (c) { return I.keysOf(c.id).some(function (k) { return firstStroke(k).toUpperCase() === up; }); });
  }
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !/^[A-Za-z]$/.test(e.key) || (dlg && dlg.open)) return;
    if (!opts().typing) return;
    var t = e.target, a = document.activeElement;
    if (document.querySelector('dialog[open]')) return;
    if ((t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [data-ws-cmd], [data-help-panel]')) || (a && a.closest && a.closest('input, textarea, select, [contenteditable="true"], [data-ws-cmd]'))) return;
    if (document.querySelector('[data-ws-cmd]') && document.querySelector('[data-ws-cmd]').offsetParent !== null) return;   // a command line is on screen: it takes typing
    if (t && t.closest && t.closest('button, a[href], summary, [role="menuitem"], [role="tab"], [role="toolbar"], .app-bar')) return;   // focus is on a control, not the view
    if (singleKeyOwned(e.key)) return;
    e.preventDefault();
    open(e.key, lastPt);
  }, false);
  // the bar's Find button goes solid while the dialog is open, like Help, Problems and Settings (owner 2026-11-22)
  function setExpanded(on) { document.querySelectorAll('.app-bar-palette[data-palette-open]').forEach(function (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }); }
  function close() { if (dlg && dlg.open) dlg.close(); }

  function styleOwnsCtrlK(t) {
    var I = window.ccInput;
    if (!I || !I.commands || !I.keysOf || document.querySelector('dialog[open]') || (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], dialog, [data-help-panel], [data-app-settings]'))) return false;
    return I.commands.some(function (c) { return c.id !== 'app.palette' && I.keysOf(c.id).indexOf('Ctrl+K') >= 0; });
  }
  // Ctrl+K / ⌘K, captured before the apps (their command lines take typing).
  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
      if (dlg && dlg.open) return;   // the dialog's own handler closes it
      if (styleOwnsCtrlK(e.target)) return;   // MW.1786: a key set gives Ctrl+K to a command of its own (the input engine runs it)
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
    open: function (seed, at) { open(seed, at); },
    close: close,
    /** MW.363: other programs' words — {commandId: [word, …]} (a data file per app). */
    setWords: function (m) { if (m && typeof m === 'object') Object.keys(m).forEach(function (k) { if (Array.isArray(m[k])) WORDS[k] = m[k].map(String); }); },
    words: function () { return WORDS; },
    pins: pins, options: opts,
    /** Add app commands: [{id, label, group?, keywords?, hint?, key?, run}] → unregister(). */
    register: function (list2) {
      var add = (Array.isArray(list2) ? list2 : [list2]).filter(function (c) { return c && c.id && c.label && typeof c.run === 'function'; })
        .map(function (c) { return { id: 'app:' + String(c.id), kind: 'app', label: clean(c.label), group: clean(c.group) || T('shell.palette.group.commands'), keywords: clean(c.keywords), hint: clean(c.hint), key: clean(c.key), also: Array.isArray(c.also) ? c.also.map(clean).filter(Boolean) : [], run: c.run }; });
      registered = registered.concat(add);
      return function () { registered = registered.filter(function (c) { return add.indexOf(c) === -1; }); };
    },
    items: function () { return gather().map(function (i) { return { id: i.id, kind: i.kind, label: i.label, group: i.group, disabled: !!i.disabled, also: i.also || [] }; }); },
    search: function (q) { return search(gather(), q).map(function (i) { return i.id; }); }
  };
})();
