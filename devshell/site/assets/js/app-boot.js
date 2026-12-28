/* SPDX-License-Identifier: Apache-2.0 */
/* 0.9 FX.86 (owner 2026-11-06): "Starting up…" beside the app name from the first paint until the app has settled, naming what is really
 * being fetched. Settled = the page has loaded and neither the DOM (outside the bar) nor the main thread (long tasks) has been busy for
 * QUIET ms; never later than MAX ms. The step text comes from the files the page actually requests (Resource Timing), shown the moment
 * its file is requested (no queue, no minimum time); nothing is invented. An app that knows better calls window.ccAppReady()
 * (or dispatches 'cc-app-ready') and the indicator goes at once.
 * Re-armable (SuperCad Studio opens apps in panels long after the page settled): window.ccBoot.begin('Building') shows the same indicator again, naming
 * what is being opened and then the files really requested; window.ccBoot.end() says that one thing is ready (the indicator goes once the page is quiet
 * again). Several can be open at once; while any is, an app's own ccAppReady() does not hide it. */
(function () {
  'use strict';
  var chip = document.querySelector('[data-boot]');
  if (!chip) return;
  var label = chip.querySelector('[data-boot-step]');
  // owner 2026-11-27: the start-up splash (core/components/app-splash.inc, printed before the bar) shows the same step text in its status strip and goes
  // when the first start has settled; a click or Esc takes it away sooner. Re-arming (ccBoot.begin) never brings it back: that is the chip's job.
  var splash = document.querySelector('[data-splash]'), splashStep = splash && splash.querySelector('[data-splash-step]');
  function splashOff() {
    if (!splash) return;
    var s = splash; splash = splashStep = null; document.documentElement.removeAttribute('data-cc-splash-p');
    document.removeEventListener('keydown', splashKey, true);
    s.classList.add('is-done'); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 260);
  }
  function splashKey(e) { if (e.key === 'Escape') splashOff(); }
  // owner 2026-11-28: real progress. The page lists the app's files up front (the module preloads of the head); each one that arrives moves the line and the
  // percentage. Never 100% before the app has settled.
  var filesTotal = splash ? Math.max(document.querySelectorAll('link[rel="modulepreload"], script[src]').length, 40) : 0, filesIn = 0, splashPct = splash && splash.querySelector('[data-splash-pct]');
  // The browser often reports the files in bursts (0% then 97%), so a stage is never skipped: each one shows for at least STAGE_MS before the next.
  var stageNow = 0, stageWant = 0, stageTimer = 0, STAGE_MS = 240;
  function stageStep() {
    if (!splash || stageTimer || stageNow >= stageWant) return;
    stageNow++; document.documentElement.setAttribute('data-cc-splash-p', String(stageNow));
    stageTimer = setTimeout(function () { stageTimer = 0; stageStep(); }, STAGE_MS);
  }
  var splashStrip = null;
  function progress() {
    if (!splash) return;
    var p = Math.min(0.97, filesIn / filesTotal);
    (splashStrip || (splashStrip = splash.querySelector('.spl-status') || splash)).style.setProperty('--spl-p', p.toFixed(3));   // on the strip alone: the 3D scene is never restyled by loading if (splashPct) splashPct.textContent = Math.round(p * 100) + '%';
    // owner 2026-11-28: the page comes in steps while the splash runs: the title bar from 20%, the layout's frame from 40% (app-shell.css, html[data-cc-splash-p])
    stageWant = p >= 0.4 ? 2 : p >= 0.2 ? 1 : 0; stageStep();
  }
  if (splash) {
    splash.addEventListener('click', splashOff); document.addEventListener('keydown', splashKey, true);
    chip.classList.add('is-splash');   // owner 2026-11-28: no "Starting up…" in the title bar on a start that shows the splash; a later re-arm (begin) shows the chip again
    // inside Studio or a mobile shell the page says its edition; the browser is "Web" (the server's word)
    var ed = window.ccEdition; try { if (!ed) ed = (JSON.parse((document.getElementById('cc-edition') || {}).textContent || 'null') || {}).edition; } catch (e) {}
    if (ed) { var ek = 'shell.about.edition.' + (/studio|desktop/.test(ed) ? 'studio' : /ios|ipad|iphone|android|mobile/.test(ed) ? 'mobile' : 'web'); requestAnimationFrame(function () { var t = T(ek), el = splash && splash.querySelector('[data-splash-edition]'); if (t && t !== ek && el) el.textContent = t; }); }
  }
  var QUIET = 300, MAX = 20000, t0 = performance.now(), last = t0, done = false, loaded = document.readyState === 'complete', timer = 0, mo = null, po = null, holds = 0, hideTimer = 0;
  // the page's own catalog (#cc-lang, written before the bar); read lazily, so a step shows as soon as its text exists
  // The step words themselves are on the chip (data-boot-words, app-bar.inc), so the first file can be named at once: on a slow line the catalog comes seconds later.
  var cat = null, words = {};
  try { words = JSON.parse(chip.getAttribute('data-boot-words') || '{}') || {}; } catch (e) { words = {}; }
  var fill = function (s, v) { return s.replace(/\{([A-Za-z_]+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; }); };
  var T = function (k, v) {
    if (typeof words[k] === 'string' && words[k]) return fill(words[k], v);
    if (window.ccShellT) return window.ccShellT(k, v);
    if (!cat) { var tag = document.getElementById('cc-lang'); if (tag) try { cat = JSON.parse(tag.textContent || 'null'); } catch (e) { cat = null; } }
    var s = cat && cat.strings && cat.strings[k];
    return typeof s === 'string' ? s.replace(/\{([A-Za-z_]+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; }) : '';
  };
  var appName = (document.querySelector('.app-bar-home') || {}).textContent || '';
  // [url pattern, message key]; the first match names the step. Order = what a person would care to read first.
  var RULES = [
    [/app-lang-packs|\/lang\//, 'shell.boot.lang'],
    [/\.wasm|opencascade|occt|pyodide|\/engines?\//, 'shell.boot.engine'],
    [/viewer3d|three(\.min)?\.js|webgl/, 'shell.boot.view3d'],
    [/app-workspace/, 'shell.boot.layout'],
    [/app-addons|\/addons\//, 'shell.boot.addons'],
    [/library/, 'shell.boot.library'],
    [/app-input|input-registry/, 'shell.boot.input'],
    [/app-(hardware|problems|devices)/, 'shell.boot.devices'],
    [/help-panel|\/help\//, 'shell.boot.help'],
    [/app-(settings|palette|about|offline|crosshair)|site\.js|bootstrap/, 'shell.boot.menus'],
    [/\/api\//, 'shell.boot.account'],
    [/\/assets\/apps\/[a-z]+\/[^/]+\/[a-z]+\.js/, 'shell.boot.app']
  ];
  var seen = {}, seenCount = 0, pump = 0, ro = null;
  function say(key, vars) {
    var txt = T(key, vars || { app: appName });
    if (!txt || txt === key) return false;   // the catalog is not on the page yet: the caller tries again next frame
    label.textContent = txt; if (splashStep) splashStep.textContent = txt; return true;
  }
  // The page asks for dozens of files while an app starts; each is a real step. Steps are put on a list as the browser reports them and
  // shown one per animation frame (as fast as the screen can draw), so the text keeps changing for as long as the app is loading.
  var steps = [], raf = 0;
  function nice(u) { var f = u.split('?')[0].split('/').pop() || ''; return f.replace(/\.(m?js|json|wasm|css)$/i, '').replace(/[-_.]+/g, ' ').trim(); }
  function drain() {
    raf = 0;
    if (done || !steps.length) return;
    var n = steps.length > 60 ? 3 : steps.length > 20 ? 2 : 1;
    while (n-- && steps.length) { if (!say(steps[0][0], steps[0][1])) break; steps.shift(); }
    if (steps.length) raf = requestAnimationFrame(drain);
  }
  function push(key, vars) { steps.push([key, vars]); if (!raf) raf = requestAnimationFrame(drain); }
  function scan(list) {
    for (var n = 0; n < list.length; n++) {
      var u = list[n].name;
      for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(u)) { if (!seen[RULES[i][1]]) { seen[RULES[i][1]] = 1; push(RULES[i][1]); } break; }
      var nm = /\.(m?js|json|wasm)(\?|$)/i.test(u) ? nice(u) : '';   // every script is a step of its own: the file's name
      if (nm && splash) filesIn++;
      if (nm && !seen['f:' + nm]) { seen['f:' + nm] = 1; push('shell.boot.file', { name: nm }); }
    }
    progress();
  }
  function take() { var l = performance.getEntriesByType('resource'); scan(l.slice(seenCount)); seenCount = l.length; }
  /* Owner 2026-11-28 ("the universal startup sequence … all layouts and all apps start the same way"): every layout's frame, not only PRO-cad1's. The first time a
   * start settles, the regions the layout really has (its bars, panels, drawing area: where they are, their colours and hairlines) are written to localStorage
   * cc-ws-frame under area + app + layout + theme; core/components/app-prepaint.inc draws them as empty boxes at the next start, before any of the app has loaded.
   * Measured, never guessed, so an add-on or imported layout and a person's own panel widths come back as they were. Lab builds (the prepaint element is only there). */
  var framed = false;
  function recordFrame() {
    if (framed) return; framed = true;
    try {
      var pp = document.querySelector('.ws-prepaint'), main = document.querySelector('main');
      if (!pp || !main || !main.classList.contains('ws-on') || (window.matchMedia && matchMedia('(max-width: 760px)').matches)) return;
      var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight, H = document.documentElement;
      var solid = function (e) { for (; e && e !== H; e = e.parentElement) { var c = getComputedStyle(e).backgroundColor; if (c && c !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(c)) return c; } return getComputedStyle(document.body).backgroundColor; };
      var list = [], add = function (els) { for (var i = 0; i < els.length; i++) if (list.indexOf(els[i]) < 0) list.push(els[i]); };
      add(document.querySelectorAll('body > .ws-top > *, body > .ws-bottom > *')); add(main.children);
      add(document.querySelectorAll('.ws-drawing-tabs, .ws-view-controls, .ws-palette-heading, .ws-lower-tabs'));
      var bar = document.querySelector('.ws-titlebar, .vw-menubar') || document.querySelector('body > .app-bar'), top0 = 0;
      if (bar) { var br = bar.getBoundingClientRect(); if (br.height > 0 && br.top < 8) top0 = Math.round(br.bottom); }
      var boxes = [], view = -1, viewArea = 0;
      for (var n = 0; n < list.length && boxes.length < 60; n++) {
        var e = list[n], cs = getComputedStyle(e), r = e.getBoundingClientRect();
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed' || cs.position === 'absolute' || r.width < 4 || r.height < 4 || r.bottom <= top0 + 1 || r.top >= vh || r.left >= vw) continue;
        var b = { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), c: solid(e) };
        ['Top', 'Right', 'Bottom', 'Left'].forEach(function (s) { if (parseFloat(cs['border' + s + 'Width']) >= 1 && cs['border' + s + 'Style'] !== 'none') b['b' + s[0].toLowerCase()] = cs['border' + s + 'Color']; });
        if (e.querySelector('canvas') && r.width * r.height > viewArea && e.parentElement === main) { viewArea = r.width * r.height; view = boxes.length; }
        boxes.push(b);
      }
      if (boxes.length < 2) return;
      if (view >= 0) boxes[view].v = 1;
      var key = location.pathname.split('/').slice(1, 3).join('/') + '|' + (main.getAttribute('data-ws-layout') || '') + '|' + (H.getAttribute('data-space') || '') + (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'd' : 'l');
      var all = {}; try { all = JSON.parse(localStorage.getItem('cc-ws-frame') || '{}') || {}; } catch (e2) { all = {}; }
      all[key] = { vw: vw, vh: vh, top: top0, bg: getComputedStyle(main).backgroundColor, at: Date.now(), boxes: boxes };
      var keys = Object.keys(all); if (keys.length > 24) { keys.sort(function (a, b2) { return (all[a].at || 0) - (all[b2].at || 0); }); delete all[keys[0]]; }
      localStorage.setItem('cc-ws-frame', JSON.stringify(all));
    } catch (e3) { /* storage blocked or full: the next start draws the plain frame */ }
  }
  function finish() {
    if (done) return; done = true; recordFrame();
    clearTimeout(timer); clearInterval(pump); steps.length = 0; if (ro) try { ro.disconnect(); } catch (e) {} if (mo) mo.disconnect(); if (po) try { po.disconnect(); } catch (e) {}
    // MW.1481: Help > Activity log, "App ready" with the time from the start of the page to its last work
    try { var L = window.ccAboutLog; if (L && L.step) L.step(L.word('shell.actlog.step.ready'), '', { since: performance.now() - Math.min(last, performance.now()) }).end(); } catch (e) {}
    splashOff(); chip.classList.add('is-done'); hideTimer = setTimeout(function () { chip.hidden = true; }, 160);
  }
  function check() {
    var now = performance.now();
    // owner 2026-11-28 (speed feel): the splash leaves the moment the page is loaded and its layout is on screen (the pre-paint mark is gone); it does not wait for the
    // page to go quiet as the chip's rule does (that kept the card up about 1.8 s over a finished app).
    if (splash && loaded && !document.documentElement.hasAttribute('data-cc-ws-boot')) splashOff();
    if (!holds && loaded && now - last >= QUIET) return finish();
    if (now - t0 >= MAX) return finish();
    timer = setTimeout(check, 50);
  }
  var bump = function () { last = performance.now(); };
  // the three things that mean "still busy": the DOM changing outside the bar, a long task on the main thread, and a file being requested (each is a step)
  function watch() {
    try {
      mo = new MutationObserver(function (recs) { if (recs.some(function (r) { return !chip.contains(r.target) && !(r.target.closest && r.target.closest('.app-bar, [data-splash]')); })) { bump(); if (loaded) say('shell.boot.draw'); } });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    try { po = new PerformanceObserver(bump); po.observe({ entryTypes: ['longtask'] }); } catch (e) {}
    // each step shows the moment its file is requested: no queue, no minimum time
    try { ro = new PerformanceObserver(function (l) { scan(l.getEntries()); }); ro.observe({ type: 'resource', buffered: true }); seenCount = performance.getEntriesByType('resource').length; } catch (e) { pump = setInterval(take, 40); }
  }
  watch();
  if (!loaded) window.addEventListener('load', function () { loaded = true; bump(); });
  window.ccAppReady = function () { if (!holds) finish(); };
  window.addEventListener('cc-app-ready', function () { if (!holds) finish(); });
  /** Show the indicator again for something being opened (an app in a SuperCad panel). */
  function begin(name) {
    holds++; chip.classList.remove('is-splash');
    if (done) {
      clearTimeout(hideTimer); done = false; seen = {}; steps.length = 0; seenCount = performance.getEntriesByType('resource').length;
      t0 = last = performance.now(); loaded = true; chip.hidden = false; chip.classList.remove('is-done'); watch(); check();
    }
    if (name) push('shell.boot.mount', { app: name });
  }
  /** That one thing is ready; the indicator goes when the page has been quiet for a moment (or at once for the last one if `now`). */
  function end(now) { if (holds > 0) holds--; bump(); if (!holds && now) finish(); }
  window.ccBoot = { begin: begin, end: end };
  take(); check();
})();

