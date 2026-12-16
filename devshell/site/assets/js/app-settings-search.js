/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-settings-search.js — MW.11: a search box at the top of every app's Settings dialog (core/components/app-settings.inc;
 * the dialog carries data-shell-search). One shared file for all eight apps; no copy in any app.
 *
 * While there is text in the box the dialog is in "search mode" (dlg.shell-searching): the section list on the left and the tab
 * choice step aside, every tab's sections are shown one after the other, and only what matches stays. A setting is a block
 * (a row, a label, a hint line, a group of radio buttons ...); it matches when every word typed is in its own text, in the text of
 * the group (the small heading) or section (the legend) it sits in, or in a label, title or placeholder it carries. A section or
 * group whose own heading matches shows all of it. Folded <details> that hold a match open (and go back when the box is cleared).
 * Nothing matching says so. Esc clears the box (a second Esc closes the dialog as usual). Closing or picking a tab also clears it.
 * Nothing is stored: the box always starts empty.
 */
(function () {
  'use strict';
  var dlg = document.querySelector('[data-app-settings][data-shell-search]');
  if (!dlg) return;
  var form = dlg.querySelector('form');
  var row = dlg.querySelector('.shell-tabrow');
  if (!form || !row) return;
  function T(k, v) { return window.ccShellT ? window.ccShellT(k, v) : k; }

  // ---- the box ----
  var bar = document.createElement('div');
  bar.className = 'shell-search';
  bar.setAttribute('role', 'search');
  var input = document.createElement('input');
  input.type = 'text';   // not type=search: the browser's own clear cross and Esc handling would differ per browser
  input.className = 'shell-search-in field-cc';
  input.setAttribute('data-settings-search', '');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('spellcheck', 'false');
  input.setAttribute('aria-label', T('shell.settings.search'));
  input.placeholder = T('shell.settings.search.ph');
  var x = document.createElement('button');
  x.type = 'button'; x.className = 'shell-search-x'; x.hidden = true;
  x.setAttribute('aria-label', T('shell.settings.search.clear'));
  x.innerHTML = '<i class="bi bi-x-circle" aria-hidden="true"></i>';
  var ic = document.createElement('i');
  ic.className = 'bi bi-search shell-search-ic'; ic.setAttribute('aria-hidden', 'true');
  var msg = document.createElement('p');
  msg.className = 'shell-hint-text shell-search-msg'; msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.setAttribute('data-settings-search-msg', '');
  bar.appendChild(ic); bar.appendChild(input); bar.appendChild(x); bar.appendChild(msg);
  row.parentNode.insertBefore(bar, row.nextSibling);
  var none = document.createElement('p');
  none.className = 'shell-search-none'; none.setAttribute('data-settings-search-none', ''); none.hidden = true;

  // ---- text ----
  function fold(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  // FX.1198: a pop-up that is shut (the layout drop-down's list, a menu, a dialog) is not text anyone can see: it never makes a hit
  function shut(n) { return n.nodeType === 1 && (n.hasAttribute('hidden') || (n.matches('[data-ws-pop], .shell-ws-pop, [popover], dialog:not([open])') && getComputedStyle(n).display === 'none')); }
  function visibleText(el) {
    var out = [], w = document.createTreeWalker(el, 1 | 4, { acceptNode: function (n) { return n !== el && shut(n) ? 2 : 1; } }), n;
    while ((n = w.nextNode())) if (n.nodeType === 3) out.push(n.nodeValue);
    return out.join('');
  }
  function inShut(n, root) { for (; n && n !== root; n = n.parentNode) if (shut(n)) return true; return false; }
  function textOf(el) {
    var t = visibleText(el), extra = [], n, i;
    n = el.querySelectorAll('[aria-label], [title], [placeholder]');
    for (i = 0; i < n.length && i < 60; i++) { if (inShut(n[i], el)) continue; extra.push(n[i].getAttribute('aria-label') || '', n[i].getAttribute('title') || '', n[i].getAttribute('placeholder') || ''); }
    if (el.getAttribute) extra.push(el.getAttribute('aria-label') || '', el.getAttribute('title') || '');
    return fold(t + ' ' + extra.join(' '));
  }
  function all(text, terms) { for (var i = 0; i < terms.length; i++) if (text.indexOf(terms[i]) < 0) return false; return true; }

  // ---- what is a block ----
  var LEAF = 'label, .shell-row, p, button, select, input, textarea, table, ul, ol, dl, .shell-seg, .shell-btns, .shell-env, pre, output, canvas';
  function isHidden(el) { return el.hidden || el.hasAttribute('hidden'); }
  function isLeaf(el) { return el.matches(LEAF) || !el.children.length; }
  function isHead(el) { return el.tagName === 'LEGEND' || el.tagName === 'SUMMARY' || /^H[1-6]$/.test(el.tagName); }

  var marked = [];   // every element given shell-find-off this round
  var opened = [];   // details we opened: [el, wasOpen]
  function off(el, on) { if (on) { el.classList.add('shell-find-off'); marked.push(el); } }

  /** Walk one container: returns the number of leaf blocks kept visible. ctx = folded text of the headings above. */
  function walk(box, ctx, terms, all_) {
    var kept = 0, kids = [].slice.call(box.children), i, k, ownHead = '', hit;
    for (i = 0; i < kids.length; i++) if (isHead(kids[i])) ownHead += ' ' + textOf(kids[i]);
    ctx = fold(ctx + ' ' + ownHead);
    var whole = all_ || all(ctx, terms);   // a heading that matches shows everything under it
    var prevHit = false;
    for (i = 0; i < kids.length; i++) {
      k = kids[i];
      if (isHead(k) || isHidden(k) || shut(k) || k === none || k.tagName === 'SCRIPT' || k.tagName === 'STYLE') continue;
      if (k.getAttribute('data-sec-nav') !== null) continue;
      if (isLeaf(k)) {
        hit = whole || all(fold(ctx + ' ' + textOf(k)), terms);
        // a label or hint line that matches brings the control right after it (a radio group, a row of buttons)
        if (!hit && prevHit && !k.matches('p, label')) hit = true;
        prevHit = hit && !whole && k.matches('p, label') && all(textOf(k), terms);
        off(k, !hit);
        if (hit) kept++;
      } else {
        var n = walk(k, ctx, terms, whole);
        if (k.tagName === 'DETAILS') { opened.push([k, k.open]); if (n) k.open = true; }
        off(k, n === 0);
        kept += n; prevHit = false;
      }
    }
    return kept;
  }

  var panes = [].slice.call(dlg.querySelectorAll('[data-settings-pane]'));
  var paneWas = null;
  function clearMarks() {
    marked.forEach(function (el) { el.classList.remove('shell-find-off'); });
    marked = [];
    opened.forEach(function (o) { o[0].open = o[1]; });
    opened = [];
  }
  function sections() {
    var out = [];
    panes.forEach(function (p) {
      [].slice.call(p.children).forEach(function (c) {
        var fs = c.tagName === 'FIELDSET' ? c : (c.tagName === 'DIV' && c.firstElementChild && c.firstElementChild.tagName === 'FIELDSET' ? c.firstElementChild : null);
        if (fs && fs.classList.contains('shell-set') && !isHidden(c) && !isHidden(fs)) out.push({ box: c, fs: fs, pane: p });
      });
    });
    return out;
  }

  var active = false, last = '';
  function enter() {
    if (active) return;
    active = true;
    paneWas = panes.map(function (p) { return p.hidden; });
    panes.forEach(function (p) { p.hidden = false; });
    dlg.classList.add('shell-searching');
    var body = dlg.querySelector('.shell-dlg-body');
    if (body) body.appendChild(none);
  }
  function leave() {
    if (!active) return;
    active = false;
    clearMarks();
    dlg.classList.remove('shell-searching');
    if (paneWas) panes.forEach(function (p, i) { p.hidden = paneWas[i]; });
    paneWas = null;
    none.hidden = true;
    if (none.parentNode) none.parentNode.removeChild(none);
    msg.textContent = '';
  }

  function run() {
    var q = fold(input.value), terms = q ? q.split(' ') : [];
    x.hidden = !q;
    if (!terms.length) { last = ''; leave(); return; }
    enter();
    clearMarks();
    last = q;
    var shown = 0, secs = sections();
    secs.forEach(function (s) {
      // the pane's lede line ("These settings are only in this app") is not a setting: it is hidden while searching (CSS)
      var legend = s.fs.querySelector(':scope > legend'), n = walk(s.fs, '', terms, false);
      if (!n && legend && all(textOf(legend), terms)) n = walk(s.fs, textOf(legend), terms, true);
      off(s.box, n === 0);
      shown += n;
    });
    panes.forEach(function (p) { p.classList.toggle('shell-find-none', !secs.some(function (s) { return s.pane === p && !s.box.classList.contains('shell-find-off'); })); });
    if (!shown) {
      none.textContent = T('shell.settings.search.none', { q: input.value.trim() });
      none.hidden = false;
      msg.textContent = T('shell.settings.search.none', { q: input.value.trim() });
    } else {
      none.hidden = true;
      msg.textContent = shown === 1 ? T('shell.settings.search.one') : T('shell.settings.search.n', { n: shown });
    }
    var sc = dlg.querySelector('.shell-dlg-body'); if (sc) sc.scrollTop = 0;
  }
  function clear(focus) { input.value = ''; run(); if (focus) input.focus(); }

  var timer = 0;
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 60); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && input.value !== '') { e.preventDefault(); e.stopPropagation(); clear(true); }
  });
  x.addEventListener('click', function () { clear(true); });
  // a tab picked while searching ends the search (the tab's own handler then shows its pane)
  dlg.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-settings-tab]'); if (t && active) { input.value = ''; run(); } }, true);
  dlg.addEventListener('close', function () { input.value = ''; run(); });
  dlg.addEventListener('cancel', function (e) { if (input.value !== '') { e.preventDefault(); clear(true); } });
  // Ctrl+F inside the dialog = this box, not the page's find
  dlg.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); input.focus(); input.select(); } });
  // sections that arrive late (units, add-ons, the app's input settings) take part while a search is on
  var mo = new MutationObserver(function () { if (active && input.value) { clearTimeout(timer); timer = setTimeout(function () { var q = fold(input.value); if (q !== '') runAgain(); }, 120); } });
  function runAgain() { mo.disconnect(); run(); observe(); }
  function observe() { panes.forEach(function (p) { mo.observe(p, { childList: true, subtree: true }); }); }
  observe();
  window.ccSettingsSearch = { set: function (q) { input.value = q; run(); }, clear: function () { clear(false); } };
})();
