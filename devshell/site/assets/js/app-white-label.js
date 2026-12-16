/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — no words of its own. */
/**
 * app-white-label.js — White Label: a company's own name beside the app name in the header, in every interface style (FX.1150, owner 2026-12-13). ONE shared script; no app edits.
 *
 *   The name belongs to the ACCOUNT and is set on the website's Purchases page, Account > Purchases (the check box "Enable White Label" + the name box). Only a paid licensed account has it: the server
 *   (WhiteLabel, GET /api/v1/me/white-label) returns the name only while a paid license is in force AND the box is ticked; this script draws what it is told and nothing else.
 *   Where the name comes from:
 *   - an app page of getcadcraft.com: when the person is signed in (the account sync's token, ccAccountSync.bearer(), picked up from the website sign-in), it asks the account API once at sign-in,
 *     keeps the answer in memory, and asks again when the sign-in changes (event cc-account-sync: sign in, sign out) and when the tab comes back into focus (so a change saved on the account page
 *     shows as soon as the person returns to the app, no reload);
 *   - an app inside Studio: Studio's hub holds the desktop sign-in and writes the same answer to localStorage "cc-white-label" ({allowed: show it, name, at}); the apps of that window read it
 *     and follow it live (storage event). The hub clears it at sign-out.
 *   Signed out, a free account, an unticked box, a lapsed license, no answer yet or any failure = the standard header: never an error, never a name that is not confirmed.
 *
 * What it draws (the CadCraft logo mark and the app name stay in every layout; the name is ADDED before the app name, never replacing either):
 *   <b class="cc-wl" data-cc-wl><span class="cc-wl-t">Name</span><span class="cc-wl-bar">|</span></b>
 *   in the classic app bar (.app-bar-name), the layout brand of the title bar and the menu bar (.ws-brand), and the Pro title bar block (.blk-tb-brand).
 *   The name is always set as text (typed HTML shows as characters), at most 24 characters; a narrow bar shortens it with an ellipsis (app-shell.css), never wider than a share of the bar.
 *   The tab / window title becomes "<Name> | <App> | CadCraft" (and "<document> — <Name> | <App> | CadCraft").
 *   About and licence screens, saved files, exports, plots and shared sessions are never touched.
 */
(function () {
  'use strict';
  var KEY = 'cc-white-label', MAX = 24;
  var onSite = /(^|\.)getcadcraft\.com$/.test(location.hostname);
  var shownName = '';   // only ever set from a confirmed answer

  function clean(v) {
    if (typeof v !== 'string') return '';
    v = v.replace(new RegExp('[\\u0000-\\u001f\\u007f\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]', 'g'), ' ').replace(/\s+/g, ' ').trim();
    var a = Array.from(v);
    return a.length > MAX ? a.slice(0, MAX).join('') : v;
  }
  function set(name) { name = clean(name); if (name !== shownName) { shownName = name; queue(); } }

  // ---- where the answer comes from ----
  var tries = 0, lastAsk = 0, gen = 0;
  function acc() { return window.ccAccountSync && typeof window.ccAccountSync.bearer === 'function' ? window.ccAccountSync : null; }
  function writeStore(show, name) { try { if (show) localStorage.setItem(KEY, JSON.stringify({ allowed: true, name: name, at: Date.now() })); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function fromAccount() {
    var a = acc();
    if (!a) { if (tries++ < 30) setTimeout(fromAccount, 200); return; }   // the account sync starts a moment after this script
    var tk = a.bearer(); wasIn = !!tk;
    if (!tk) { set(''); writeStore(false); return; }   // signed out
    var my = ++gen; lastAsk = Date.now();
    fetch('/api/v1/me/white-label', { headers: { Accept: 'application/json', Authorization: 'Bearer ' + tk }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (my !== gen) return;   // a newer ask decides
        var d = j && j.data, show = !!(d && d.allowed === true && d.enabled === true && clean(d.name));
        set(show ? d.name : ''); writeStore(show, show ? clean(d.name) : '');
      }, function () { if (my === gen) set(''); });
  }
  function fromStore() {
    var name = '';
    try { var j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.allowed === true) name = clean(j.name); } catch (e) { /* none */ }
    set(name);
  }
  function refresh() { if (onSite) fromAccount(); else fromStore(); }

  // ---- the header ----
  function mark(host, before, text) {
    var cur = host.querySelector(':scope > [data-cc-wl]');
    if (!text) { if (cur) cur.remove(); return; }
    if (cur) {
      if (cur.nextElementSibling === before || cur.nextSibling === before) { var t0 = cur.firstChild; if (t0 && t0.textContent !== text) { t0.textContent = text; cur.title = text; } return; }
      cur.remove();
    }
    var b = document.createElement('b'), t = document.createElement('span'), bar = document.createElement('span');
    b.className = 'cc-wl'; b.setAttribute('data-cc-wl', ''); b.title = text;
    t.className = 'cc-wl-t'; t.textContent = text;   // text, never markup
    bar.className = 'cc-wl-bar'; bar.setAttribute('aria-hidden', 'true'); bar.textContent = '|';
    b.append(t, bar);
    host.insertBefore(b, before);
  }
  // the element each brand puts its app name in: the name goes right before it (ONE per brand: the app bar also holds the area chip, the starting-up chip and so on)
  function nameSpots() {
    var out = [];
    document.querySelectorAll('.app-bar-name').forEach(function (h) { var n = h.querySelector(':scope > span:not(.layer-swatch)'); if (n) out.push(n); });
    document.querySelectorAll('[data-ws-brand]').forEach(function (h) { var n = h.querySelector(':scope > span:last-child'); if (n) out.push(n); });
    document.querySelectorAll('.blk-tb-name').forEach(function (n) { out.push(n); });
    return out;
  }
  var queued = false;
  function paint() {
    queued = false;
    nameSpots().forEach(function (n) { if (n.parentNode) mark(n.parentNode, n, shownName); });
    if (!shownName) document.querySelectorAll('[data-cc-wl]').forEach(function (n) { n.remove(); });
    document.documentElement.toggleAttribute('data-cc-wl-on', !!shownName);
    retitle();
  }
  function queue() { if (queued) return; queued = true; requestAnimationFrame(paint); }

  // ---- the tab / window title ----
  var orig = document.title, ours = null;
  function appName() { var n = document.querySelector('.app-bar-name > span:not(.layer-swatch)'); return n ? n.textContent.replace(/[\u2122\u00ae]/g, '').trim() : ''; }   // the bar prints "CadCraft™"; the tab title has the plain name
  function compose(t) {
    var app = appName();
    if (!shownName || !app) return t;
    var SUF = ' | CadCraft', tail = t.slice(-SUF.length) === SUF ? SUF : '', head = tail ? t.slice(0, -SUF.length) : t;   // "<doc> — <App>[ — Lab]" + the suffix (app-shell.js): put the name before the app's own name in the head
    var i = head.lastIndexOf(app);
    return i < 0 ? t : head.slice(0, i) + shownName + ' | ' + head.slice(i) + tail;
  }
  function retitle() {
    var want = compose(orig);
    if (document.title !== want) { ours = want; document.title = want; }
  }
  var titleEl = document.querySelector('title');
  if (titleEl) new MutationObserver(function () {
    if (document.title === ours) return;
    orig = document.title; ours = null;   // somebody else (ccSetDocTitle) wrote the title: compose again over it
    var want = compose(orig);
    if (want !== orig) { ours = want; document.title = want; }
  }).observe(titleEl, { childList: true, characterData: true, subtree: true });

  window.ccWhiteLabel = { get: function () { return shownName; }, clean: clean, MAX: MAX, refresh: refresh };
  function start() {
    refresh();
    // layouts draw their brand later and again (switching a layout): repaint on any change of the header parts, one frame after
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) { var m = list[i]; if (m.target && m.target.closest && m.target.closest('[data-cc-wl]')) continue; queue(); return; }
    }).observe(document.body, { childList: true, subtree: true });
  }
  var wasIn = null;
  window.addEventListener('cc-account-sync', function () {   // sign in or out in the app: no reload (the event also fires for plain syncs: ask only when the sign-in changed)
    var a = acc(), now = !!(a && a.bearer());
    if (onSite && now !== wasIn) { wasIn = now; fromAccount(); }
  });
  window.addEventListener('focus', function () { if (onSite && Date.now() - lastAsk > 15000) fromAccount(); });   // a change saved on the account page shows when the person comes back
  document.addEventListener('visibilitychange', function () { if (!document.hidden && onSite && Date.now() - lastAsk > 15000) fromAccount(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY && !onSite) fromStore(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
