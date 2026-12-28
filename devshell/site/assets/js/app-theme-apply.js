/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-theme-apply.js — a person's own color theme, drawn before the app's first paint (app pages only; lab builds).
 *
 * app-shell.inc writes this file into <head> as an inline script, so there is no flash of the built-in colors. The themes are
 * kept in the shared settings entry "cc-settings-global": themes {name: {base: 'paper'|'model', tokens: {name: '#rrggbb'}}} and
 * theme (the name in use, '' = none). A theme holds only the colors the person changed; the rest follow its base.
 * It applies only while the site theme (localStorage cc-space) is the theme's base, so choosing Light or Dark elsewhere is
 * never painted over with the other side's colors.
 *
 * window.ccTheme: TOKENS, DEFAULTS, LIMIT · cleanTokens / cleanThemes (only known names and #rrggbb values get through) ·
 * css(theme) · apply(global) · parseFile(text) / fileOf(name, theme) · ratio(a, b) · check(theme) → the low-contrast pairs.
 */
(function (win) {
  'use strict';
  // [token, group, default on paper (light), default on model (dark)]; the defaults repeat tokens.css and the Pro skin in
  // app-workspace.css (bin/test-themes.mjs compares them).
  var TABLE = [
    ['sheet', 'surface', '#f3f6f8', '#1d232b'],
    ['sheet-2', 'surface', '#ffffff', '#252d37'],
    ['pro-panel', 'surface', '#ffffff', '#1e242c'],
    ['pro-bar', 'surface', '#e3e8ed', '#232a33'],
    ['pro-band', 'surface', '#f4f6f8', '#2a323c'],
    ['pro-field', 'surface', '#ffffff', '#161b21'],
    ['pro-title', 'surface', '#1e2630', '#12161b'],
    ['ink', 'text', '#17202b', '#e8eef4'],
    ['ink-2', 'text', '#34404e', '#c3cdd8'],
    ['pro-ink', 'text', '#18212c', '#e3e9ef'],
    ['pro-muted', 'text', '#5a6774', '#9ba8b5'],
    ['pro-icon', 'text', '#35414f', '#cbd5df'],
    ['pro-title-ink', 'text', '#e9eef3', '#e6ecf2'],
    ['pro-title-muted', 'text', '#9facb9', '#8e9ba8'],
    ['line', 'line', '#7a8796', '#6c7a8a'],
    ['pro-line', 'line', '#c3cbd4', '#3a4551'],
    ['grid', 'line', '#d5dde5', '#36414e'],
    ['action', 'action', '#1e48c8', '#6e95ff'],
    ['on-action', 'action', '#ffffff', '#1d232b'],
    ['placeholder', 'action', '#6f9fd8', '#7fa9dc'],
    // used by their own places only (a fallback applies while unset)
    ['pro-line-2', 'line', '#dbe1e7', '#303944'],
    ['select', 'state', '#1e48c8', '#6e95ff'],
    ['warn', 'state', '#a15c00', '#e0a030'],
    ['danger', 'state', '#760c1e', '#a83b49']
  ];
  var TOKENS = TABLE.map(function (r) { return { name: r[0], group: r[1] }; });
  var DEFAULTS = { paper: {}, model: {} };
  TABLE.forEach(function (r) { DEFAULTS.paper[r[0]] = r[2]; DEFAULTS.model[r[0]] = r[3]; });
  var LIMIT = { themes: 24, name: 40, bytes: 20000 };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var BAD_NAMES = ['__proto__', 'constructor', 'prototype'];

  function color(v) {
    if (typeof v !== 'string') return null;
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
    if (!m) return null;
    var h = m[1].toLowerCase();
    return '#' + (h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h);
  }
  function cleanName(n) {
    if (typeof n !== 'string') return '';
    var out = n.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, LIMIT.name).trim();
    return BAD_NAMES.indexOf(out) === -1 ? out : '';
  }
  function cleanTokens(t) {
    var out = {};
    if (!t || typeof t !== 'object') return out;
    TOKENS.forEach(function (k) { if (has(t, k.name)) { var c = color(t[k.name]); if (c) out[k.name] = c; } });
    return out;
  }
  function cleanThemes(themes) {
    var out = {}, n = 0;
    if (!themes || typeof themes !== 'object' || Array.isArray(themes)) return out;
    Object.keys(themes).forEach(function (key) {
      var t = themes[key], name = cleanName(key);
      if (!name || !t || typeof t !== 'object' || n >= LIMIT.themes) return;
      out[name] = { base: t.base === 'model' ? 'model' : 'paper', tokens: cleanTokens(t.tokens) };
      n++;
    });
    return out;
  }

  /** The stylesheet text of one theme. Empty when it changes nothing. */
  function css(theme) {
    var t = cleanTokens(theme && theme.tokens), all = '', pro = '';
    Object.keys(t).forEach(function (k) {
      var line = '--' + k + ':' + t[k] + ';';
      if (k.indexOf('pro-') === 0) pro += line; else all += line;
    });
    var R = ':root:root[data-cc-theme]', out = '';
    if (all) out += R + '{' + all + '}';
    if (t.danger) out += R + ' .btn-danger{--danger:' + t.danger + ';}';   // site.css sets it on the button itself
    if (t.select) out += R + ' ::selection{background:' + t.select + ';color:' + (ratio('#ffffff', t.select) >= ratio('#000000', t.select) ? '#ffffff' : '#000000') + ';}';
    // the Pro skin sets its own tones on body (and on torn-off windows), and on html while the layout loads
    if (pro) out += R + '[data-cc-ws-boot],' + R + ' body.ws-skin-pro,' + R + ' .ws-skin-pro:is(.ws-ribbon-window,.ws-popout){' + pro + '}';
    return out;
  }

  function siteSpace() {
    var v = null;
    try { v = win.localStorage.getItem('cc-space'); } catch (e) {}
    return v;
  }
  /** Put the theme in use (global = the parsed cc-settings-global) on the page, or take it off. Returns the name applied, or ''. */
  function apply(global) {
    var doc = win.document, root = doc.documentElement;
    var themes = cleanThemes(global && global.themes), name = cleanName(global && global.theme);
    var theme = name && has(themes, name) && siteSpace() === themes[name].base ? themes[name] : null;
    var el = doc.getElementById('cc-theme-style');
    if (!theme) {
      if (el) el.parentNode.removeChild(el);
      root.removeAttribute('data-cc-theme');
      return '';
    }
    if (!el) { el = doc.createElement('style'); el.id = 'cc-theme-style'; (doc.head || root).appendChild(el); }
    el.textContent = css(theme);
    root.setAttribute('data-cc-theme', name);
    root.setAttribute('data-space', theme.base);
    return name;
  }

  function fileOf(name, theme) {
    return JSON.stringify({ format: 'color-theme', version: 1, name: cleanName(name), base: theme.base === 'model' ? 'model' : 'paper', tokens: cleanTokens(theme.tokens) }, null, 2);
  }
  /** A theme file is data: it is taken whole or not at all. → {name, theme} or {error: 'size'|'json'|'format'|'token'|'color', at}. */
  function parseFile(text) {
    var v;
    if (typeof text !== 'string' || text.length > LIMIT.bytes) return { error: 'size' };
    try { v = JSON.parse(text); } catch (e) { return { error: 'json' }; }
    if (!v || typeof v !== 'object' || v.format !== 'color-theme' || v.version !== 1 || (v.base !== 'paper' && v.base !== 'model')
      || !v.tokens || typeof v.tokens !== 'object' || Array.isArray(v.tokens) || !cleanName(v.name)) return { error: 'format' };
    var keys = Object.keys(v.tokens);
    for (var i = 0; i < keys.length; i++) {
      if (!has(DEFAULTS.paper, keys[i])) return { error: 'token', at: keys[i].slice(0, 40) };
      if (!color(v.tokens[keys[i]])) return { error: 'color', at: keys[i] };
    }
    return { name: cleanName(v.name), theme: { base: v.base, tokens: cleanTokens(v.tokens) } };
  }

  /* WCAG 2 relative luminance and contrast ratio. */
  function lum(hex) {
    var c = color(hex) || '#000000', f = function (i) {
      var x = parseInt(c.substr(i, 2), 16) / 255;
      return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
  }
  function ratio(a, b) {
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // [text, background]: what people read.
  var PAIRS = [['ink', 'sheet'], ['ink', 'sheet-2'], ['ink-2', 'sheet'], ['ink-2', 'sheet-2'], ['on-action', 'action'], ['action', 'sheet-2'],
    ['pro-ink', 'pro-panel'], ['pro-ink', 'pro-bar'], ['pro-ink', 'pro-band'], ['pro-muted', 'pro-panel'], ['pro-title-ink', 'pro-title'], ['pro-title-muted', 'pro-title']];
  // warning and error text are checked once the person chooses them (unset, each place has its own color)
  var CHOSEN = [['warn', 'sheet-2'], ['danger', 'sheet-2']];
  /** The text pairs under 4.5 : 1 (or under min, when given) → [{text, ground, ratio}]. Also checks the warning and error colors when min is given. */
  function check(theme, min) {
    var wanted = typeof min === 'number' && min > 0 ? min : 4.5;
    var base = theme && theme.base === 'model' ? 'model' : 'paper', t = cleanTokens(theme && theme.tokens);
    var val = function (k) { return t[k] || DEFAULTS[base][k]; };
    return PAIRS.concat(CHOSEN.filter(function (p) { return t[p[0]]; })).map(function (p) { return { text: p[0], ground: p[1], ratio: ratio(val(p[0]), val(p[1])) }; })
      .filter(function (r) { return r.ratio < wanted; });
  }

  /* Ready themes: the editor copies one into the person's own themes (same shape as a saved theme); nothing here is applied by itself. */
  function R(base, v) {
    var k = ['sheet', 'sheet-2', 'pro-panel', 'pro-bar', 'pro-band', 'pro-field', 'pro-title', 'ink', 'ink-2', 'pro-ink', 'pro-muted', 'pro-icon',
      'pro-title-ink', 'pro-title-muted', 'line', 'pro-line', 'pro-line-2', 'grid', 'action', 'on-action', 'placeholder', 'select', 'warn', 'danger'], t = {};
    k.forEach(function (n, i) { t[n] = v[i]; });
    return { base: base, tokens: cleanTokens(t) };   // in the order of TOKENS, as a saved theme
  }
  var READY = [
    { id: 'pastel', theme: R('paper', ['#f6f0fb', '#fffafd', '#fbf6fe', '#e9def5', '#f1e8f9', '#ffffff', '#5b4a7a', '#2a2438', '#4a4160', '#2a2438', '#5f5678', '#4a3f66',
      '#ffffff', '#d8cdea', '#8a7fa3', '#d6c9e6', '#e4daf0', '#e0d6ee', '#5a45b0', '#ffffff', '#6f5fa3', '#c2559a', '#8a5200', '#9a1a3a']) },
    { id: 'contrast-light', theme: R('paper', ['#ffffff', '#ffffff', '#ffffff', '#f0f0f0', '#f5f5f5', '#ffffff', '#000000', '#000000', '#1a1a1a', '#000000', '#333333', '#000000',
      '#ffffff', '#e6e6e6', '#000000', '#333333', '#666666', '#999999', '#0033cc', '#ffffff', '#444444', '#0033cc', '#7a3e00', '#a00000']) },
    { id: 'contrast-dark', theme: R('model', ['#000000', '#0a0a0a', '#000000', '#141414', '#1a1a1a', '#000000', '#000000', '#ffffff', '#f0f0f0', '#ffffff', '#d8d8d8', '#ffffff',
      '#ffffff', '#d0d0d0', '#ffffff', '#bbbbbb', '#777777', '#555555', '#ffe14d', '#000000', '#bbbbbb', '#4dd2ff', '#ffb000', '#ff7a7a']) },
    { id: 'navy', theme: R('model', ['#0e1a30', '#14233f', '#101d35', '#162844', '#1b2f50', '#0a1426', '#08111f', '#e6edf8', '#b9c7dd', '#e3eaf6', '#93a6c4', '#c5d2e8',
      '#e6edf8', '#8196b6', '#5d7499', '#2c4066', '#213453', '#24385a', '#6aa0ff', '#0a1426', '#7f9bc9', '#6aa0ff', '#f0b040', '#ff8a95']) },
    { id: 'slate', theme: R('model', ['#21282e', '#2b343b', '#242c33', '#2c363e', '#333e47', '#1b2126', '#151a1e', '#e9eef1', '#c4ced5', '#e4eaee', '#9aa8b2', '#ccd6dc',
      '#e9eef1', '#94a2ac', '#71808c', '#3d4952', '#323d45', '#3a464f', '#5fc3d6', '#12181c', '#84a6b2', '#5fc3d6', '#e3b04b', '#ff8f8f']) },
    { id: 'charcoal', theme: R('model', ['#262321', '#302c29', '#292624', '#332f2c', '#3a3531', '#1e1c1a', '#181615', '#f0ebe5', '#cdc5bb', '#ece6df', '#a89f94', '#d6cec4',
      '#f0ebe5', '#a0978c', '#837a6f', '#4a443e', '#3c3733', '#443e39', '#f0a35a', '#1e1c1a', '#b09a80', '#f0a35a', '#f0c050', '#ff8c80']) },
    { id: 'evergreen', theme: R('model', ['#14241c', '#1b3126', '#162a20', '#1d3428', '#244131', '#0f1b15', '#0a140f', '#e5f0e8', '#b8cfbf', '#e2eee6', '#8fb09b', '#bcd6c4',
      '#e5f0e8', '#86a593', '#5f8a70', '#2f5240', '#264434', '#2a4a39', '#6fd392', '#0f1b15', '#78a88a', '#6fd392', '#e8c050', '#ff8f8f']) }
  ].map(function (r) { return { id: r.id, base: r.theme.base, tokens: r.theme.tokens }; });

  win.ccTheme = { TOKENS: TOKENS, DEFAULTS: DEFAULTS, LIMIT: LIMIT, color: color, cleanName: cleanName, cleanTokens: cleanTokens,
    cleanThemes: cleanThemes, css: css, apply: apply, fileOf: fileOf, parseFile: parseFile, ratio: ratio, check: check, READY: READY };
  try { apply(JSON.parse(win.localStorage.getItem('cc-settings-global') || 'null')); } catch (e) { /* built-in colors */ }
})(window);
