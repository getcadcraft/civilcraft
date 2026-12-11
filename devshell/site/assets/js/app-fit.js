/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-fit.js — "the menus don't fit this window" (owner 2026-11-01: a screenshot of CadCraft on a zoomed, short window where the
 * toolbar rows took half the height and the drawing was a thin strip; "a modal popup should detect this and let the user know /
 * select setting option with yes, no, don't ask again, or at least a learn more button that teaches menu layout settings or full screen").
 *
 * What it does: a moment after the page is laid out, and again after the window is resized, it looks at the drawing area (the largest
 * visible <canvas> in <main>) and the top bars (measure() says how the two readings combine). When the drawing is under FIT.share of the
 * window's height (or the bars reach past FIT.band of it), a dialog asks:
 *     Yes            tighten the layout: one scrolling row of tools (CadCraft: its own setting; every other app: Settings › Toolbar rows),
 *                    the ribbon folded to its tab names, then icons only if the drawing is still short. Each step is re-measured.
 *                    CadCraft: its compact top area too (Settings › Top area), so its own short-window squeeze stays on (FX.655).
 *     No             not now: no more questions in this tab (sessionStorage).
 *     Don't ask again  never (localStorage cc-fit = 'never', every app). Settings › General › Layout can't undo it: Learn more says how
 *                    (the dialog is also reachable from the command palette "Check the layout fit").
 *     Learn more     the same dialog explains the menu layout settings and full screen, with buttons for Settings and Full screen.
 *     (0.9 SU.1083, opt-in) an app whose window.cadcraft.host has setCmdLines (CadCraft): still short after that → its command line goes
 *                    to one line (F2 keeps the history); the offer says so (shell.fit.offer.cmdline). Other apps: unchanged.
 * Limited drawing area (owner 2026-11-21, after UI.17's sheet found layouts that leave the drawing 11-19 % of the window at 1280 px): the same
 * dialog also opens when the drawing covers under FIT.area of the window's AREA (side panels and tables count, not only the top bars). It is
 * titled "Limited drawing area", says how much of the window the drawing has, and encourages a change: Change interface style (Settings ›
 * Interface style), Change sizes and panels (Settings › Sizes and panels); its Yes is room(true) (compact bars, side panels to the edge).
 * Nothing is changed without the Yes. Not at phone widths (app-phone.js has its own one-row toolbar) and not in full screen already.
 *
 *   // The palette: "Check the layout fit" asks now (and forgets a "Don't ask again"), so a mistaken click can be undone.
const palette = () => window.ccPalette?.register?.([{ id: 'fit-check', label: T('shell.fit.cmd'), group: 'shell', keywords: 'menu layout toolbar ribbon rows full screen fit window small short', run: () => { window.ccFit.reset(); if (!check(true)) say(T('shell.fit.fine')); } }]);
if (window.ccPalette) palette(); else window.addEventListener('load', palette);

window.ccFit = { check(force), measure(), ask(), reset() }     tests and the palette; reset() forgets "don't ask again"
 * Loaded by app-shell.inc for dev builds only. Strings: shell.fit.* (assets/lang/shell).
 */
const FIT = Object.freeze({ share: 0.4, band: 0.45, minPx: 260, area: 0.2, settle: 1800, resize: 1200 });
const KEY = 'cc-fit';
const T = (key, vars) => (typeof window.ccShellT === 'function' ? window.ccShellT(key, vars) : key);
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } return null; };
const sess = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } return null; };
const phone = () => !!window.matchMedia?.('(max-width: 760px)').matches;
const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 20 && getComputedStyle(el).visibility !== 'hidden'; };

/** The drawing area: the largest visible canvas inside <main> (or the page). null when the app has none yet. */
let hiddenUnder = false;   // the last drawing() found a canvas with something lying over it
function drawing() {
  let best = null, area = 0; hiddenUnder = false;
  for (const c of document.querySelectorAll('main canvas, canvas')) {
    if (!visible(c) || c.closest('dialog')) continue;
    const r = c.getBoundingClientRect(), a = r.width * r.height;
    // a canvas a whole page lies over is not the drawing the person is looking at (SuperCad Studio's Home covers the apps mounted under it: the
    // "Limited drawing area" question came up on Home, about a drawing nobody could see). What is on top at its middle must be the canvas or its own stack.
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && top !== c && !(c.parentElement && c.parentElement.contains(top))) { hiddenUnder = true; continue; }
    if (a > area) { best = c; area = a; }
  }
  return best;
}

/** How far down the window the top bars (the app bar and every visible toolbar in the upper half) reach, 0–1. */
function topBand() {
  const H = window.innerHeight || 0;
  let bottom = 0;
  for (const e of document.querySelectorAll('[role="toolbar"], .app-bar, body > header')) {
    const r = e.getBoundingClientRect();
    if (r.height > 10 && r.width > Math.max(200, window.innerWidth * 0.5) && r.top < H * 0.5 && !e.closest('dialog') && getComputedStyle(e).visibility !== 'hidden') bottom = Math.max(bottom, r.bottom);
  }
  return H ? bottom / H : 0;
}

/**
 * { tight, share, top, height, window } — tight when the drawing is a small part of the window. Two readings, because some apps draw
 * their canvas under floating bars (it then covers the whole window, so its own height says nothing) and others stack the bars above it:
 *   canvas covers < 90 %:  tight under FIT.share of the height (or FIT.minPx), or bars reaching past FIT.band while it has < 60 %
 *   canvas covers the window, or the app has none: tight when the bars reach past FIT.band
 * share = the drawing's room as shown to the person (the canvas, or what the bars leave).
 */
function measure() {
  const c = drawing(), win = window.innerHeight || 0, top = topBand(), W = window.innerWidth || 0;
  if (!win) return { tight: false, share: 1, top, height: 0, window: win, area: 1, why: '' };
  if (!c && hiddenUnder) return { tight: false, share: 1, top, height: 0, window: win, area: 1, why: '' };   // the drawing is under another page (Home): there is nothing to fit now, and its bars are under it too
  if (!c) { const t = top > FIT.band; return { tight: t, share: 1 - top, top, height: 0, window: win, area: 1 - top, why: t ? 'height' : '' }; }   // an app that draws without a canvas: only the bars tell
  const r = c.getBoundingClientRect(), h = r.height, cv = h / win, covers = cv > 0.9 && r.width > W * 0.9;
  const area = W ? Math.min(1, (r.width * h) / (W * win)) : 1;
  const short = covers ? top > FIT.band : (cv < FIT.share || h < FIT.minPx || (top > FIT.band && cv < 0.6));
  const small = !covers && area < FIT.area;   // limited drawing area: the bars, side panels and tables leave the drawing a small part of the window
  return { tight: short || small, share: covers ? 1 - top : cv, top, height: Math.round(h), window: win, area, why: short ? 'height' : small ? 'area' : '' };   // a short window keeps the toolbar wording
}

const open = () => document.querySelector('dialog[open]');
const setting = (name, value) => {                       // the shell's Settings form: one code path with the person's own click
  const r = document.querySelector(`[data-app-settings] input[name="${name}"][value="${value}"]`);
  if (!r || r.checked) return false;
  r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); return true;
};

/** The three steps, each only when it changes something; returns the ids of the ones that did. */
function tighten() {
  const done = [];
  const host = window.cadcraft?.host;
  if (host?.setToolbarRows && host.getToolbarRows?.() !== '1') { host.setToolbarRows('1'); done.push('rows'); }
  else if (setting('tbRows', '1')) done.push('rows');
  const rb = window.ccInput?.ribbon?.();
  if (rb?.on && !rb.collapsed && window.ccInput.setRibbon) { window.ccInput.setRibbon(true); done.push('ribbon'); }
  // FX.655 (2026-11-29): CadCraft squeezes its own bars in a short window (.cc-fit-compact: no group names, smaller buttons), but only while
  // that is needed. One row and a one-line command line free a little height, it then decides it has room, drops the squeeze and the group
  // names come back: Yes left the toolbars TALLER (21 % -> 27 % of a 1440 x 560 window). Its "Top area: compact" setting is that squeeze
  // kept on (0.9 SU.1083), so Yes turns it on too.
  if (host?.setTopArea && host.getTopArea?.() !== 'compact') { host.setTopArea('compact'); done.push('compact'); }
  return done;
}

const CSS = `
.shell-fit { max-width: min(34rem, calc(100vw - 2rem)); padding: 1.25rem 1.5rem; }
.shell-fit h2 { margin: 0 0 .5rem; }
.shell-fit p, .shell-fit li { margin: 0 0 .6rem; line-height: 1.4; }
.shell-fit ul { margin: 0 0 .6rem; padding-left: 1.2rem; }
.shell-fit .shell-fit-row { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; margin-top: 1rem; }
.shell-fit [hidden] { display: none; }
.shell-fit .shell-fit-switch { justify-content: flex-start; margin: 0 0 .75rem; }
`;

let dlg = null;
function build() {
  if (!document.getElementById('shell-fit-css')) { const s = document.createElement('style'); s.id = 'shell-fit-css'; s.textContent = CSS; document.head.appendChild(s); }
  dlg = document.createElement('dialog');
  dlg.className = 'shell-fit';
  dlg.setAttribute('aria-labelledby', 'shell-fit-title');
  dlg.innerHTML = `
    <h2 id="shell-fit-title"></h2>
    <div data-fit-ask><p data-fit-why></p><p data-fit-switch></p><div class="shell-fit-row shell-fit-switch"><button type="button" data-fit="style" class="btn-line btn-sm-cc"></button><button type="button" data-fit="sizes" class="btn-line btn-sm-cc"></button></div><p data-fit-offer></p></div>
    <div data-fit-more hidden>
      <p data-fit-more-lead></p>
      <ul><li data-fit-m5></li><li data-fit-m1></li><li data-fit-m2></li><li data-fit-m3></li><li data-fit-m4></li></ul>
    </div>
    <div class="shell-fit-row" data-fit-ask-row>
      <button type="button" data-fit="more" class="btn-line btn-sm-cc"></button>
      <button type="button" data-fit="never" class="btn-line btn-sm-cc"></button>
      <button type="button" data-fit="no" class="btn-line btn-sm-cc"></button>
      <button type="button" data-fit="yes" class="shell-fit-yes btn-plot btn-sm-cc"></button>
    </div>
    <div class="shell-fit-row" data-fit-more-row hidden>
      <button type="button" data-fit="settings" class="btn-line btn-sm-cc"></button>
      <button type="button" data-fit="full" class="btn-line btn-sm-cc"></button>
      <button type="button" data-fit="back" class="btn-line btn-sm-cc"></button>
    </div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fit]');
    if (!b) return;
    const a = b.dataset.fit;
    if (a === 'more') show(true);
    else if (a === 'back') show(false);
    else if (a === 'yes') { dlg.close(); if (dlg.dataset.why === 'area') room(true); else apply(); }
    else if (a === 'style' || a === 'sizes') { sess(KEY, 'no'); dlg.close(); if (!window.ccShellSettingsAt?.(a === 'style' ? '[data-layout-set]' : '[data-sizes-set]')) document.querySelector('[data-settings-open]')?.click(); }
    else if (a === 'no') { sess(KEY, 'no'); dlg.close(); }
    else if (a === 'never') { store(KEY, 'never'); dlg.close(); say(T('shell.fit.never.said')); }
    else if (a === 'settings') { dlg.close(); document.querySelector('[data-settings-open]')?.click(); }
    else if (a === 'full') { dlg.close(); if (window.ccShellScreen?.canFull?.()) window.ccShellScreen.goTo('full'); else say(T('shell.fit.full.hint')); }
  });
  dlg.addEventListener('cancel', () => sess(KEY, 'no'));
  const words = { style: T('shell.fit.style'), sizes: T('shell.fit.sizes'), more: T('shell.fit.more'), never: T('shell.fit.never'), no: T('shell.fit.no'), yes: T('shell.fit.yes'), settings: T('shell.fit.settings'), full: T('shell.fit.full'), back: T('shell.fit.back') };
  for (const el of dlg.querySelectorAll('[data-fit]')) el.textContent = words[el.dataset.fit] || '';
  dlg.querySelector('#shell-fit-title').textContent = T('shell.fit.title');
  dlg.querySelector('[data-fit-more-lead]').textContent = T('shell.fit.more.lead');
  [T('shell.fit.more.1'), T('shell.fit.more.2'), T('shell.fit.more.3'), T('shell.fit.more.4'), T('shell.fit.more.5')].forEach((x, i) => { dlg.querySelector(`[data-fit-m${i + 1}]`).textContent = x; });
}
function show(more) {
  dlg.querySelector('[data-fit-ask]').hidden = more; dlg.querySelector('[data-fit-ask-row]').hidden = more;
  dlg.querySelector('[data-fit-more]').hidden = !more; dlg.querySelector('[data-fit-more-row]').hidden = !more;
  dlg.querySelector(more ? '[data-fit="back"]' : '[data-fit="yes"]')?.focus();
}
const say = (t) => { if (window.ccShellScreen?.say) window.ccShellScreen.say(t); };

/** Yes: step by step, measuring after each; icons only last. */
function apply() {
  const done = tighten();
  setTimeout(() => {
    if (measure().tight && setting('tb', 'icons')) done.push('icons');
    const host = window.cadcraft?.host;   // 0.9 SU.1083 (opt-in: an app whose host has setCmdLines): still short → a one-line command line
    if (measure().tight && host?.setCmdLines && host.getCmdLines?.() !== 0) { host.setCmdLines(0); done.push('cmdline'); }
    // FX.655: the app lays its bars out again on the next frames after these changes; read the share after that, not before (it said 21 % for 27 %)
    requestAnimationFrame(() => requestAnimationFrame(() => say(done.length ? T('shell.fit.done', { n: Math.round(measure().top * 100) }) : T('shell.fit.nothing'))));
  }, 450);
}

function ask() {
  if (!dlg) build();
  const m = measure(), area = m.why === 'area';
  dlg.dataset.why = area ? 'area' : 'height';
  dlg.querySelector('[data-fit-why]').textContent = area ? T('shell.fit.why.area', { pct: Math.max(1, Math.round(m.area * 100)) }) : T('shell.fit.why', { pct: Math.max(1, Math.round(m.share * 100)) });
  dlg.querySelector('[data-fit-switch]').textContent = T('shell.fit.switch');
  dlg.querySelector('[data-fit="yes"]').textContent = T(area ? 'shell.fit.yes.area' : 'shell.fit.yes');
  dlg.querySelector('[data-fit-offer]').textContent = area ? T('shell.fit.offer.area') : T('shell.fit.offer') + (window.cadcraft?.host?.setCmdLines ? ' ' + T('shell.fit.offer.cmdline') : '');
  show(false);
  if (!dlg.open) dlg.showModal();
}

let timer = 0;
function check(force) {
  if (!force && (store(KEY) === 'never' || sess(KEY) === 'no')) return false;
  if (phone() || document.fullscreenElement || open()) return false;
  if (document.body.dataset.shellScreen === 'full' || document.body.dataset.shellScreen === 'autohide') return false;
  if (!measure().tight) return false;
  ask();
  return true;
}
const later = (ms) => { clearTimeout(timer); timer = setTimeout(() => check(false), ms); };

/* ---- BK.35 (2026-11-11): "the most room for the drawing" as one command, with a way back ----
 * room(true)  = every tightening step at once, whether or not the window is short: one row of tools, the ribbon folded, icons without
 *               labels (Settings › Toolbar buttons › Icons only: the compact bar), CadCraft's command line on one line, and every
 *               side panel pinned to its edge (app-panels.js: it leaves the dock and waits as an icon in the edge strip).
 * room(false) = what room(true) changed is put back (it remembers only what it changed itself, in localStorage cc-fit-room).
 * Both are in the command palette. tools/shell-test/browser-drawing-share.mjs measures the drawing's share of the window in this state. */
const ROOM_KEY = 'cc-fit-room';
const WS = () => window.ccWorkspaceEngine;
const checkedOf = (name) => {   // the setting as it is now: the Settings form when it is filled, else what is stored, else the shell's default
  const r = document.querySelector(`[data-app-settings] input[name="${name}"]:checked`)?.value;
  if (r) return r;
  if (name === 'tb' && document.body.dataset.shellTb) return document.body.dataset.shellTb;
  try { const v = JSON.parse(store('cc-app-settings:' + (document.querySelector('[data-app-settings]')?.getAttribute('data-app') || '')) || '{}')[name]; if (typeof v === 'string') return v; } catch (e) { /* default */ }
  return { tb: 'both', tbRows: 'wrap' }[name] ?? null;
};
const settle = () => setTimeout(() => { WS()?.refresh?.(); window.dispatchEvent(new Event('resize')); }, 80);   // the bars changed height: layouts and the app measure again
function room(on) {
  const host = window.cadcraft?.host, P = window.ccShellPanels;
  if (on) {
    const was = (() => { try { return JSON.parse(store(ROOM_KEY) || 'null') || {}; } catch (e) { return {}; } })();
    const keep = (k, v) => { if (!(k in was) && v !== null && v !== undefined) was[k] = v; };   // the first state wins: running it twice does not forget where it came from
    if (host?.setToolbarRows && host.getToolbarRows?.() !== '1') keep('hostRows', host.getToolbarRows?.() ?? null);
    if (checkedOf('tbRows') !== '1') keep('tbRows', checkedOf('tbRows'));
    const rb = window.ccInput?.ribbon?.();
    if (rb?.on && !rb.collapsed) keep('ribbon', 'open');
    const wr = WS()?.ribbon?.();   // a layout's own ribbon (app-workspace.js) folds the same way
    if (wr?.on && !wr.collapsed) keep('wsRibbon', 'open');
    if (checkedOf('tb') !== 'icons') keep('tb', checkedOf('tb'));
    if (host?.setCmdLines && host.getCmdLines?.() !== 0) keep('cmd', host.getCmdLines());
    if (host?.setTopArea && host.getTopArea?.() !== 'compact') keep('hostTop', host.getTopArea?.() ?? 'standard');   // FX.655: tighten() turns it on
    tighten();
    if (wr?.on && !wr.collapsed) WS().setRibbon(true);
    setting('tb', 'icons');
    if (host?.setCmdLines && host.getCmdLines?.() !== 0) host.setCmdLines(0);
    const pinned = [];
    for (const p of (P?.panels?.() || [])) if ((p.dock === 'left' || p.dock === 'right') && !p.hidden && !p.pinned && !p.inWindow) { P.pin(p.id); pinned.push(p.id); }
    if (pinned.length) was.pins = [...new Set([...(was.pins || []), ...pinned])];
    store(ROOM_KEY, JSON.stringify(was));
    settle();
    say(T('shell.fit.room.on'));
    return was;
  }
  let was = null;
  try { was = JSON.parse(store(ROOM_KEY) || 'null'); } catch (e) { /* nothing kept */ }
  if (!was) { say(T('shell.fit.room.none')); return null; }
  if (was.hostRows !== undefined && host?.setToolbarRows) host.setToolbarRows(was.hostRows);
  if (was.tbRows) setting('tbRows', was.tbRows);
  if (was.ribbon === 'open' && window.ccInput?.setRibbon) window.ccInput.setRibbon(false);
  if (was.wsRibbon === 'open') WS()?.setRibbon?.(false);
  if (was.tb) setting('tb', was.tb);
  if (was.cmd !== undefined && host?.setCmdLines) host.setCmdLines(was.cmd);
  if (was.hostTop !== undefined && host?.setTopArea) host.setTopArea(was.hostTop);
  for (const id of (was.pins || [])) P?.unpin?.(id);
  store(ROOM_KEY, null);
  settle();
  say(T('shell.fit.room.off'));
  return was;
}
const roomPalette = () => window.ccPalette?.register?.([
  { id: 'fit-room', label: T('shell.fit.room.cmd'), group: 'shell', keywords: 'compact bar icons labels panels pin edge strip drawing room space maximize', run: () => room(true) },
  { id: 'fit-room-back', label: T('shell.fit.room.back'), group: 'shell', keywords: 'compact bar labels panels restore undo roomy', run: () => room(false) }]);
if (window.ccPalette) roomPalette(); else window.addEventListener('load', roomPalette);

window.ccFit = { check, measure, ask, room, reset() { store(KEY, null); sess(KEY, ''); } };
if (document.readyState === 'complete') later(FIT.settle); else window.addEventListener('load', () => later(FIT.settle));
window.addEventListener('resize', () => later(FIT.resize));
