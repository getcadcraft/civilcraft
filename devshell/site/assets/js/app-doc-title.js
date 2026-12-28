/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — no words of its own. */
/**
 * app-doc-title.js — the tab title follows the open document in EVERY app (owner 2026-11-09), through the one pattern function ccSetDocTitle (app-shell.js):
 *   <document name> — <App>[ — Lab] | CadCraft, with "• " first while unsaved; no document name = the plain page title.
 * An app's shell-mount hands over the host it already builds for the shared modules: ccDocTitleFollow(host) reads host.document().name and host.dirty() (optional) about once a
 * second and only calls ccSetDocTitle when the pair changed. Dev builds only (app-shell.inc); nothing is read from the network.
 * A window that HOSTS other apps (SuperCad Studio runs the apps in its panels, and each app's shell-mount asks to be followed) may define
 * window.ccDocTitleHosted(host): when it returns true it has taken that host (it reads it itself) and no follower is started for it, so the one
 * tab title is the host window's, from the file in front, instead of whichever hosted app wrote last. No hook = every host is followed as before.
 */
(function () {
  'use strict';
  if (window.ccDocTitleFollow) return;
  window.ccDocTitleFollow = function (host) {
    try { if (typeof window.ccDocTitleHosted === 'function' && window.ccDocTitleHosted(host) === true) return; } catch (e) { /* the hook is the host window's: a mistake there never stops the follower */ }
    window.ccDocNow = function () { try { return host && host.document ? host.document() : null; } catch (e) { return null; } };   // MW.1610: Recent files asks whether the document is a new one
    var last = null;   // per follower: the app's own follower rewrites the title only when ITS name or unsaved state changes
    function tick() {
      var d = null, dirty = false;
      try { d = host && host.document && host.document(); dirty = !!(host && host.dirty && host.dirty()); } catch (e) { return; }
      var name = d && d.name ? String(d.name) : '', key = name + '|' + dirty;
      if (key === last) return; last = key;
      if (typeof window.ccSetDocTitle === 'function') window.ccSetDocTitle(name, dirty);
    }
    tick(); setInterval(tick, 900);
    window.addEventListener('focus', tick);
  };
})();
