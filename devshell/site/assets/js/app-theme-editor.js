/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-theme-editor.js — Settings › Global › Color theme (lab, and releases from 0.16.1): pick a saved theme, change its colors and see the app
 * change at once, save under a new name, export, import, delete, reset. app-theme-apply.js (in <head>) holds the colors and the
 * checks; app-settings.js keeps the themes in the shared settings entry and hands them over as window.ccShellThemes.
 *
 * Words: keys shell.theme.* (lang/shell/en.json); the English here stands in when a page has not got them yet.
 */
(function () {
  'use strict';
  var set = document.querySelector('[data-theme-editor]');
  var TH = window.ccTheme, store = window.ccShellThemes;
  if (!set || !TH || !store) return;
  var box = set.querySelector('[data-theme-box]');

  /* i18n-ignore-start: English stand-ins for shell.theme.* */
  var EN = {
    'use': 'Theme in use', 'none': 'Built-in colors', 'name': 'Theme name', 'base': 'Start from', 'light': 'Light', 'dark': 'Dark',
    'saveas': 'Save as', 'export': 'Export', 'import': 'Import', 'delete': 'Delete', 'delete.again': 'Click again to delete', 'reset': 'Reset colors',
    'link': 'Ready themes and a theme editor',
    'ready': 'Ready themes', 'ready.pastel': 'Pastel', 'ready.contrast-light': 'High contrast light', 'ready.contrast-dark': 'High contrast dark',
    'ready.navy': 'Deep navy', 'ready.slate': 'Cool slate', 'ready.charcoal': 'Warm charcoal', 'ready.evergreen': 'Evergreen',
    'ready.restore': 'Restore', 'ready.restore.again': 'Click again to restore', 'ready.hint': 'A click adds a copy to your themes and puts it in use. Change its colors below as with any theme; Restore brings the ready colors back.',
    'msg.ready': 'Using "{name}".', 'msg.restored': '"{name}" has its ready colors back.',
    'mine': 'My theme', 'preview': 'Preview', 'preview.panel': 'Panel text', 'preview.second': 'Secondary text', 'preview.button': 'Button',
    'preview.select': 'Selected', 'preview.warn': 'Warning',
    'hint': 'Choose a color and the app changes at once; the change is saved in the theme in use. With no theme in use, the first change makes one.',
    'effect': 'A theme also sets Light or Dark, its starting point, for every app and this website in this browser. Its colors show in the apps only. Choosing Light, Dark or Match the system turns the theme off and keeps it saved.',
    'ok': 'Text contrast is 4.5 : 1 or better in every checked pair.', 'low': 'Hard to read (under 4.5 : 1):', 'low.pair': '{text} on {ground}: {ratio} : 1',
    'msg.saved': 'Saved "{name}".', 'msg.exported': 'Exported "{name}".', 'msg.imported': 'Imported "{name}".', 'msg.deleted': 'Deleted "{name}".',
    'msg.reset': '"{name}" is back to its starting colors.', 'msg.taken': 'A theme called "{name}" already exists. Choose another name.',
    'msg.noname': 'Type a name for the theme.', 'msg.full': 'There is room for {n} themes. Delete one first.',
    'msg.err.size': 'That file is too large for a theme.', 'msg.err.json': 'That file is not a theme file.', 'msg.err.format': 'That file is not a theme file.',
    'msg.err.token': 'Not imported: unknown color name "{at}".', 'msg.err.color': 'Not imported: "{at}" is not a color.',
    'group.surface': 'Backgrounds', 'group.text': 'Text and icons', 'group.line': 'Lines and grid', 'group.action': 'Buttons and fields', 'group.state': 'Selection and warnings',
    'c.sheet': 'Page and drawing background', 'c.sheet-2': 'Panels and cards', 'c.pro-panel': 'Side panels', 'c.pro-bar': 'Toolbars',
    'c.pro-band': 'Ribbon and section bands', 'c.pro-field': 'Fields in panels', 'c.pro-title': 'Title bar', 'c.ink': 'Text', 'c.ink-2': 'Secondary text',
    'c.pro-ink': 'Panel and toolbar text', 'c.pro-muted': 'Panel secondary text', 'c.pro-icon': 'Toolbar icons', 'c.pro-title-ink': 'Title bar text',
    'c.pro-title-muted': 'Title bar secondary text', 'c.line': 'Lines and borders', 'c.pro-line': 'Panel borders', 'c.pro-line-2': 'Fine lines in panels', 'c.grid': 'Drawing grid',
    'c.action': 'Action buttons and links', 'c.on-action': 'Text on buttons', 'c.placeholder': 'Placeholder text',
    'c.select': 'Selection', 'c.warn': 'Warnings', 'c.danger': 'Errors and Delete buttons'
  };
  /* i18n-ignore-end */
  function T(k, v) {
    var key = 'shell.theme.' + k, s = window.ccShellT ? window.ccShellT(key, v) : key;
    if (!s || s === key) s = EN[k] || k;
    return String(s).replace(/\{(\w+)\}/g, function (m, n) { return v && n in v ? String(v[n]) : m; });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    [].concat(kids === undefined ? [] : kids).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function button(cls, icon, key, attr) {
    var b = el('button', { type: 'button', 'class': cls }, [el('i', { 'class': 'bi ' + icon, 'aria-hidden': 'true' }), ' ', el('span', {}, T(key))]);
    b.setAttribute(attr, '');
    return b;
  }

  /* ---- the section ---- */
  var sel = el('select', { 'class': 'select-cc', id: 'shell-theme-use', 'data-theme-use': '' });
  var name = el('input', { type: 'text', 'class': 'field-cc', maxlength: String(TH.LIMIT.name), 'data-theme-name': '', 'aria-label': T('name'), placeholder: T('name') });
  var base = el('select', { 'class': 'select-cc', 'data-theme-base': '', 'aria-label': T('base') }, [el('option', { value: 'paper' }, T('light')), el('option', { value: 'model' }, T('dark'))]);
  var saveAs = button('btn-line btn-sm-cc', 'bi-save', 'saveas', 'data-theme-saveas');
  var exp = button('btn-line btn-sm-cc', 'bi-box-arrow-up', 'export', 'data-theme-export');
  var imp = button('btn-line btn-sm-cc', 'bi-box-arrow-in-down', 'import', 'data-theme-import');
  var del = button('btn-line btn-sm-cc btn-danger', 'bi-trash', 'delete', 'data-theme-delete');
  var reset = button('btn-line btn-sm-cc', 'bi-arrow-counterclockwise', 'reset', 'data-theme-reset');
  var file = el('input', { type: 'file', accept: '.json,application/json', 'data-theme-file': '', hidden: '' });
  var msg = el('p', { 'class': 'shell-hint-text', role: 'status', 'aria-live': 'polite', 'data-theme-msg': '' });
  var contrast = el('div', { 'class': 'shell-theme-check', role: 'status', 'aria-live': 'polite', 'data-theme-contrast': '' });
  var preview = el('div', { 'class': 'shell-theme-preview', 'aria-hidden': 'true', 'data-theme-preview': '' }, [
    el('span', { 'class': 'shell-theme-pv-title' }, T('preview')),
    el('span', { 'class': 'shell-theme-pv-panel' }, [el('span', {}, T('preview.panel')), el('span', { 'class': 'shell-theme-pv-second' }, T('preview.second')),
      el('span', { 'class': 'shell-theme-pv-btn' }, T('preview.button')), el('span', { 'class': 'shell-theme-pv-select' }, T('preview.select')),
      el('span', { 'class': 'shell-theme-pv-warn' }, T('preview.warn'))])
  ]);

  // Ready themes: one button per entry (name and four colors), and a Restore beside each whose copy was changed.
  var readyBox = el('div', { 'class': 'shell-theme-ready', role: 'group', 'aria-labelledby': 'shell-theme-ready-h' });
  var readyUi = {};
  (TH.READY || []).forEach(function (r) {
    var nm = T('ready.' + r.id);
    var sw = el('span', { 'class': 'shell-theme-swatch', 'aria-hidden': 'true' }, ['sheet', 'pro-panel', 'ink', 'action'].map(function (k) {
      var c = el('span', {}); c.style.background = r.tokens[k]; return c;
    }));
    var use = el('button', { type: 'button', 'class': 'btn-line btn-sm-cc shell-theme-ready-btn', 'data-theme-ready': r.id, 'aria-label': nm }, [sw, el('span', {}, nm)]);
    var rest = el('button', { type: 'button', 'class': 'btn-line btn-sm-cc', 'data-theme-restore': r.id, hidden: '' }, [el('i', { 'class': 'bi bi-arrow-counterclockwise', 'aria-hidden': 'true' }), ' ', el('span', {}, T('ready.restore'))]);
    readyUi[r.id] = { use: use, rest: rest, entry: r, name: nm };
    readyBox.appendChild(el('span', { 'class': 'shell-theme-ready-item' }, [use, rest]));
  });

  var inputs = {}, groups = el('div', { 'class': 'shell-theme-colors' }), lists = {};
  TH.TOKENS.forEach(function (t) {
    if (!lists[t.group]) {
      var id = 'shell-theme-g-' + t.group;
      lists[t.group] = el('div', { 'class': 'shell-theme-list' });
      groups.appendChild(el('section', { 'class': 'shell-group', 'aria-labelledby': id }, [el('h3', { 'class': 'shell-group-h', id: id }, T('group.' + t.group)), lists[t.group]]));
    }
    var i = el('input', { type: 'color', 'data-theme-token': t.name });
    inputs[t.name] = i;
    lists[t.group].appendChild(el('label', { 'class': 'shell-theme-color' }, [i, el('span', {}, T('c.' + t.name))]));
  });

  [
    el('div', { 'class': 'shell-row' }, [el('label', { 'for': 'shell-theme-use' }, T('use')), sel]),
    el('p', { 'class': 'shell-hint-text' }, T('hint')),
    el('p', { 'class': 'shell-hint-text' }, T('effect')),
    el('div', { 'class': 'shell-env-row' }, [name, base, saveAs]),
    el('div', { 'class': 'shell-btns' }, [exp, imp, reset, del, file]),
    msg, el('h3', { 'class': 'shell-group-h', id: 'shell-theme-ready-h' }, T('ready')), el('p', { 'class': 'shell-hint-text' }, T('ready.hint')), readyBox,
    preview, contrast, groups
  ].forEach(function (n) { box.appendChild(n); });

  // The Theme section (Light, Dark, Match the system) leads here (s-3273): with one section shown at a time, this one was not found from there.
  var themeRadio = document.querySelector('[data-app-settings] input[name="theme"]'), themeSet = themeRadio && themeRadio.closest('fieldset');
  if (themeSet) {
    var link = el('button', { type: 'button', 'class': 'btn-link-cc', 'data-theme-link': '' }, T('link'));
    link.addEventListener('click', function () { if (window.ccShellSettingsAt) window.ccShellSettingsAt('[data-theme-editor]'); });
    themeSet.appendChild(link);
  }

  /* ---- state ---- */
  var armed = null;   // the delete button asks twice
  var drawn = null;   // the theme and side last drawn: "Start from" keeps the person's pick until one of them changes
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function current() {
    var g = store.get(), themes = TH.cleanThemes(g.themes), n = TH.cleanName(g.theme);
    var shown = document.documentElement.getAttribute('data-space') === 'model' ? 'model' : 'paper';
    if (!n || !has(themes, n) || document.documentElement.getAttribute('data-cc-theme') !== n) n = '';
    return { themes: themes, name: n, theme: n ? themes[n] : { base: shown, tokens: {} } };
  }
  /** Keep the themes and the one in use; app-settings.js saves, applies and redraws the app. */
  function put(themes, n) { store.set(themes, n); render(); }
  function say(key, v) { msg.textContent = T(key, v); }
  function freeName(themes, want) {
    var n = want, i = 2;
    while (has(themes, n)) n = want.slice(0, TH.LIMIT.name - 4) + ' ' + (i++);
    return n;
  }
  var armedReady = null, armedReadyT = null;
  function disarmReady() {
    if (armedReady && readyUi[armedReady]) readyUi[armedReady].rest.querySelector('span').textContent = T('ready.restore');
    armedReady = null; clearTimeout(armedReadyT);
  }
  function sameAsReady(t, r) {
    if (!t || t.base !== r.base) return false;
    var a = t.tokens || {};
    return TH.TOKENS.every(function (k) { return (a[k.name] || null) === (r.tokens[k.name] || null); });
  }
  function disarm() { disarmReady(); if (armed) { clearTimeout(armed); armed = null; del.querySelector('span').textContent = T('delete'); } }

  function render() {
    var c = current();
    var opts = [el('option', { value: '' }, T('none'))].concat(Object.keys(c.themes).map(function (n) { return el('option', { value: n }, n); }));
    sel.textContent = '';
    opts.forEach(function (o) { sel.appendChild(o); });
    sel.value = c.name;
    if (drawn !== c.name + '|' + c.theme.base) { drawn = c.name + '|' + c.theme.base; base.value = c.theme.base; }
    exp.disabled = del.disabled = reset.disabled = !c.name;
    TH.TOKENS.forEach(function (t) {
      // an unset selection color follows the action color
      var v = c.theme.tokens[t.name] || (t.name === 'select' && c.theme.tokens.action) || TH.DEFAULTS[c.theme.base][t.name];
      if (inputs[t.name].value !== v) inputs[t.name].value = v;
    });
    Object.keys(readyUi).forEach(function (id) {
      var u = readyUi[id], mine = has(c.themes, u.name);
      u.rest.hidden = !(mine && !sameAsReady(c.themes[u.name], u.entry));
      u.use.setAttribute('aria-pressed', c.name === u.name ? 'true' : 'false');
    });
    verdict(c.theme);
  }
  /* While a pair is hard to read, this section draws itself in the built-in colors, so a bad pick can always be undone here.
     The preview keeps the theme's colors. */
  var SAFE = ['sheet', 'sheet-2', 'ink', 'ink-2', 'line', 'action', 'on-action', 'placeholder', 'danger'];
  function readable(theme, low) {
    SAFE.forEach(function (k) {
      if (low) {
        set.style.setProperty('--' + k, TH.DEFAULTS[theme.base][k]);
        preview.style.setProperty('--' + k, theme.tokens[k] || TH.DEFAULTS[theme.base][k]);
      } else { set.style.removeProperty('--' + k); preview.style.removeProperty('--' + k); }
    });
    set.classList.toggle('shell-theme-safe', low);
  }
  function verdict(theme) {
    var low = TH.check(theme);
    readable(theme, low.length > 0);
    contrast.textContent = '';
    contrast.setAttribute('data-ok', low.length ? '0' : '1');
    if (!low.length) { contrast.appendChild(el('p', { 'class': 'shell-hint-text' }, [el('i', { 'class': 'bi bi-check-circle', 'aria-hidden': 'true' }), ' ', T('ok')])); return; }
    contrast.appendChild(el('p', {}, [el('i', { 'class': 'bi bi-exclamation-triangle-fill', 'aria-hidden': 'true' }), ' ', T('low')]));
    contrast.appendChild(el('ul', {}, low.map(function (r) {
      // the ratio is cut, not rounded, so 4.497 never reads as 4.5
      return el('li', {}, T('low.pair', { text: T('c.' + r.text), ground: T('c.' + r.ground), ratio: (Math.floor(r.ratio * 100) / 100).toFixed(2) }));
    })));
  }

  /* ---- events ---- */
  // The dialog is one form whose change listener handles the other settings: these controls stop here.
  box.addEventListener('change', function (e) {
    e.stopPropagation();
    disarm();
    var t = e.target;
    if (t === sel) put(current().themes, sel.value);
    else if (t === file) {
      var f = file.files && file.files[0];
      file.value = '';
      if (f) readFile(f);
    } else if (t.hasAttribute('data-theme-token')) pick(t);
  });
  box.addEventListener('input', function (e) {
    e.stopPropagation();
    if (e.target.hasAttribute('data-theme-token')) pick(e.target);
  });
  name.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSaveAs(); } });

  function pick(input) {
    var c = current(), n = c.name, themes = c.themes;
    if (!n) {
      if (Object.keys(themes).length >= TH.LIMIT.themes) { render(); say('msg.full', { n: TH.LIMIT.themes }); return; }
      n = freeName(themes, T('mine'));
      themes[n] = { base: base.value === 'model' ? 'model' : 'paper', tokens: {} };
    }
    themes[n].tokens[input.getAttribute('data-theme-token')] = input.value;
    put(themes, n);
  }
  function doSaveAs() {
    var c = current(), n = TH.cleanName(name.value);
    if (!n) { say('msg.noname'); name.focus(); return; }
    if (has(c.themes, n)) { say('msg.taken', { name: n }); return; }
    if (Object.keys(c.themes).length >= TH.LIMIT.themes) { say('msg.full', { n: TH.LIMIT.themes }); return; }
    var b = base.value === 'model' ? 'model' : 'paper';
    // a copy of the theme in use, unless the person picked the other starting point: then that side's own colors
    c.themes[n] = { base: b, tokens: c.name && c.theme.base === b ? Object.assign({}, c.theme.tokens) : {} };
    name.value = '';
    put(c.themes, n);
    say('msg.saved', { name: n });
  }
  saveAs.addEventListener('click', doSaveAs);
  readyBox.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var c = current(), id;
    if ((id = b.getAttribute('data-theme-ready'))) {
      disarm();
      var u = readyUi[id];
      if (!has(c.themes, u.name)) {
        if (Object.keys(c.themes).length >= TH.LIMIT.themes) { say('msg.full', { n: TH.LIMIT.themes }); return; }
        c.themes[u.name] = { base: u.entry.base, tokens: Object.assign({}, u.entry.tokens) };
      }
      put(c.themes, u.name);
      say('msg.ready', { name: u.name });
    } else if ((id = b.getAttribute('data-theme-restore'))) {
      var r = readyUi[id];
      if (armedReady !== id) {
        disarm();
        armedReady = id;
        r.rest.querySelector('span').textContent = T('ready.restore.again');
        armedReadyT = setTimeout(disarmReady, 4000);
        return;
      }
      disarmReady();
      c.themes[r.name] = { base: r.entry.base, tokens: Object.assign({}, r.entry.tokens) };
      put(c.themes, r.name);
      say('msg.restored', { name: r.name });
    }
  });
  reset.addEventListener('click', function () {
    var c = current();
    if (!c.name) return;
    c.themes[c.name].tokens = {};
    put(c.themes, c.name);
    say('msg.reset', { name: c.name });
  });
  del.addEventListener('click', function () {
    var c = current();
    if (!c.name) return;
    if (!armed) {
      del.querySelector('span').textContent = T('delete.again');
      armed = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    delete c.themes[c.name];
    put(c.themes, '');
    say('msg.deleted', { name: c.name });
  });
  exp.addEventListener('click', function () {
    var c = current();
    if (!c.name) return;
    var url = URL.createObjectURL(new Blob([TH.fileOf(c.name, c.theme)], { type: 'application/json' }));
    var a = el('a', { href: url, download: c.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') + '.theme.json' });
    set.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    say('msg.exported', { name: c.name });
  });
  imp.addEventListener('click', function () { file.click(); });
  function readFile(f) {
    if (f.size > TH.LIMIT.bytes) { say('msg.err.size'); return; }
    f.text().then(function (text) {
      var r = TH.parseFile(text);
      if (r.error) { say('msg.err.' + r.error, { at: r.at || '' }); return; }
      var c = current();
      if (Object.keys(c.themes).length >= TH.LIMIT.themes) { say('msg.full', { n: TH.LIMIT.themes }); return; }
      var n = freeName(c.themes, r.name);
      c.themes[n] = r.theme;
      put(c.themes, n);
      say('msg.imported', { name: n });
    });
  }

  window.addEventListener('cc-theme-setting', render);
  // the sun and moon buttons and the Light / Dark / System radios change the site theme without going through this section
  new MutationObserver(function () { render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-space', 'data-cc-theme'] });
  render();
})();
