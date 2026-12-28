/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-input-ui.js — menu styles, keys and mouse on the page, for every app (0.5 track IP: IP.2 moved BimCraft's
 * input-ui.js here; IP.4 "use this style in every app"; IP.5 export / import; WL.18's carry). The engine is app-input.js.
 * Map: docs/apps/app-input.md.
 *
 * app-shell.inc loads this module only for builds whose manifest says "input": "<registry module>" (AppBuilds::input), with
 * <script type="application/json" id="cc-input">{ app, appName, registry }</script>. Released builds never load it.
 *
 * The registry module (each app's input-<slug>.js; app-input.js header) brings the commands and styles; optionally
 * `hooks(ctx)` → { toolbar(), why(cmd, button, generic), prepare(cmd) (async; '' = ready, else why not), keepKey(combo,
 * plain) (true = a running tool keeps this key), mouse(m) (the views follow it), runText(text) (WL.18 text keys),
 * commandLine: 'own' (the app has its own command line: no second one), keysIn(node) (true = keys still apply although the
 * focus is in this field: an app's own command line while nothing is typed in it) }, ctx = { root, t }. The app's own code may set
 * window.ccInputHooks = { status(text, isError), download(name, text, type), busy() } whenever it is ready (read at each use).
 *
 * The style's bar (a menu bar or a ribbon, plus a command line for styles that have one) is the first child of the app's
 * toolbar (<main>'s direct-child role=toolbar, or hooks.toolbar()); the toolbar's own buttons are hidden by CSS
 * (.cc-in-styled) but stay in the page, and every command runs by clicking its own button, so the app keeps one code
 * path for every style. Keys: one listener on window in the capture phase (before the app's): the profile's keys run
 * their commands, keys the profile keeps as the app's own pass through untouched, and the app's own keys for commands the
 * profile moved are swallowed with a word on where they went. Typing in fields, dialogs, the help panel and Settings is
 * never touched; neither are Esc, Enter, Tab, Delete, Backspace, Space and the arrows — except (0.7.1) Esc and arrows the
 * registry gives to `keep` commands (IP.rebindable: ModelCraft's cancel and axis lock), outside menus, tabs and buttons.
 * Settings › <App> › Menus, keys and mouse ([data-input-settings], printed by app-settings.inc): style cards, "Use this
 * style in every app", Customize…, Export, Import, Delete.
 * Stored: localStorage <registry STORE or '<slug>.input'> (app-input.js readState); the family for every app in
 * 'cc-input-family' (one origin: every app and the Studio hub read it; a change in another window follows at once).
 * window.ccInput = { current, setStyle, run, why, state, styles, commands, keysOf, paletteItems, covers, macros, setMacros,
 * family, useEverywhere, resetLayout, ribbon, setRibbon, typed } for the palette, the workspace layouts (app-workspace-input.js), tests and
 * the console. why(id) → '' when run(id) would run it now, else the reason (the app's hooks().why first, as run asks).
 * 0.6 DF.27 (only where the Settings dialog carries data-shell-ui: dev builds and releases from 0.6 on): a ribbon style can
 * collapse to its tab names (S.collapsed, stored with the style): a click on a tab opens its panels over the drawing (.cc-in-peek)
 * until a command runs, a click lands elsewhere or Esc; a double-click on a tab, the pin button at the end of the tab row, or the
 * toolbar's right-click menu (app-settings.js) collapses it or pins it open. Phones keep their one-row ribbon (CSS).
 * Words: shell strings shell.input.*; the registry's own (input.cmd.*, input.grp.*, input.m.*, input.style.*) from the app.
 */
import * as IP from './app-input.js';
import * as KL from './app-keylist.js';   // MW.1412: the keys as a plain text list
import { matchWord, makeHistory, keyLetters } from './app-cmdline.js';   // 0.10 BK.34: one typed-word matcher and one history for every command line

const T = (k, v) => (window.ccShellT ? window.ccShellT(k, v) : k);
const has = (k) => !!(window.ccShellT && window.ccShellT.has && window.ccShellT.has(k));
const tx = (k) => (k && has(k) ? T(k) : String(k || ''));
const PASS = new Set(IP.PASS_KEYS);
// 0.7.1: where Esc and the arrows keep their own meaning even when a registry lets a style take them (menus, tabs, buttons, lists)
const NAV = 'button, a[href], summary, details, [role="menu"], [role="menuitem"], [role="menubar"], [role="tab"], [role="tablist"], [role="toolbar"], [role="tree"], [role="treeitem"], [role="listbox"], [role="option"], [role="slider"], [role="radiogroup"]';
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const UI06 = () => !!document.querySelector('[data-app-settings][data-shell-ui]');   // 0.6 layout tools (DF.27)
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* this tab keeps it */ } } };

/** el(tag, props, ...children): text only (never HTML); null children skipped. */
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') n.className = v;
    else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'value' || k === 'tabIndex' || k === 'type' || k === 'maxLength' || k === 'colSpan' || k === 'placeholder') n[k] = v;
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : String(c));
  return n;
}

async function boot() {
  const tag = document.getElementById('cc-input');
  if (!tag) return;
  if (window.ccHost && !window.ccHost.done) await window.ccHostReady;   // MW.1685: the host file is read first
  let cfg;
  try { cfg = JSON.parse(tag.textContent || 'null'); } catch (e) { cfg = null; }
  if (!cfg || typeof cfg.registry !== 'string') return;
  let reg;
  // the registry's URL is the page's (the browser edition writes it relative to index.html), not this module's
  try { reg = await import(new URL(cfg.registry, document.baseURI).href); } catch (e) { console.warn('input: the registry did not load', e); return; }
  if (!Array.isArray(reg.COMMANDS) || !reg.STYLES || !Array.isArray(reg.STYLE_ORDER)) return;
  mount(cfg, reg);
}

function mount(cfg, reg) {
  const root = document.querySelector('body > main') || document.body;
  const COMMANDS = reg.COMMANDS, STYLES = reg.STYLES, GROUPS = reg.GROUPS || [...new Set(COMMANDS.map((c) => c.group))];
  const OWN = reg.STYLE_ORDER[0];
  const STORE = typeof reg.STORE === 'string' ? reg.STORE : cfg.app + '.input';
  const OPTS = { macros: !!reg.MACROS, menu: !!reg.MOUSE_MENU };
  const byId = new Map(COMMANDS.map((c) => [c.id, c]));
  const OWNPASS = IP.rebindable(COMMANDS);   // 0.7.1: the pass-through keys this app lets a style take (ModelCraft's Esc and arrows)
  const H = typeof reg.hooks === 'function' ? (reg.hooks({ root, t: T }) || {}) : {};
  const appHooks = () => window.ccInputHooks || {};
  const status = (text, bad) => { const f = appHooks().status; if (f) f(text, bad); else if (window.ccShellScreen && text) window.ccShellScreen.say(text); };
  const download = (name, text, type) => {
    const f = appHooks().download;
    if (f) return f(name, text, type);
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove();
  };
  const toolbar = (H.toolbar && H.toolbar()) || [...root.children].find((n) => n.getAttribute('role') === 'toolbar') || null;

  // ---- state (app-input.js) ----
  let S = IP.readState(store.get(STORE), reg);
  // MW.1350: hooks().hold = { style, note } keeps one built-in style for this window (a class link): nothing about styles is
  // stored or followed from other windows, and the settings show the note with the choices held.
  // MW.1685: the host file may fix the menu style (held the same way) or name the one a person with none of their own starts in
  const HS = window.ccHost?.menuStyle?.() || null;
  const hsStyle = HS?.style && Object.prototype.hasOwnProperty.call(STYLES, HS.style) ? HS.style : null;
  if (HS?.style && !hsStyle) console.warn('host.json: menuStyle "' + HS.style + '" is not a style of this app');
  const held = H.hold || (HS?.fixed ? { style: hsStyle || OWN, text: window.ccHost.note() } : null);
  const HOLD = held && Object.prototype.hasOwnProperty.call(STYLES, held.style) ? held : null;
  const holdWords = () => HOLD.text || T(HOLD.note);
  if (HOLD) S = { ...S, style: HOLD.style, tab: 0, collapsed: undefined };
  if (reg.CARRY && !HOLD) {   // WL.18: an older key store carried into the person's own profile once
    const r = IP.carryInto(S, reg, store.get(reg.CARRY.from), T('shell.input.carry.name', { app: cfg.appName }));
    if (r.state !== S) { S = r.state; save(); }
    if (r.carried) setTimeout(() => status(T('shell.input.carry.done', { n: Object.keys(r.carried.macros).length, style: r.carried.name })), 0);
  }
  if (!HOLD) S = IP.applyFamily(S, reg, IP.readFamily(store.get(IP.FAMILY_KEY)));
  if (!HOLD && hsStyle && (HS.wins || (!window.ccHost.picked() && !window.ccHost.own(STORE)))) S = { ...S, style: hsStyle, tab: 0 };
  function save() { if (!HOLD) store.set(STORE, IP.writeState(S)); }
  save();

  let prof = null, matcher = null, last = null, waitTimer = 0, recording = null, peek = false, rbody = null;
  const LAB = !!cfg.lab;   // 0.10 (bk-r3-shell-10): lab (dev) builds: type anywhere into a docked command line (BK.34), two-stage tooltips (BK.33)
  const cmdHist = makeHistory({ getItem: store.get, setItem: store.set }, 'cc-cmd-history:' + cfg.app), hist = cmdHist.items;   // BK.34: the same history in a style's command line and the docked one
  const raw = (id) => IP.rawStyle(S, reg, id);
  const nameOf = (p) => (p.builtin ? tx(p.name) : p.name);
  const label = (id) => tx((prof && prof.labels && prof.labels[id]) || byId.get(id)?.label || id);

  // ---- running a command: click the app's own button ----
  const target = (c) => (c && c.sel ? root.querySelector(c.sel) || document.querySelector(c.sel) : null);
  function generic(c, b) {
    if (!b) return T('shell.input.why.nothere');
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return b.getAttribute('title') || T('shell.input.why.off');
    if (b.closest('[hidden]') && !b.closest('details')) return T('shell.input.why.off');
    return '';
  }
  const why = (c, b) => (H.why ? H.why(c, b, generic) : generic(c, b));
  async function run(id) {
    const c = byId.get(id);
    if (!c) return false;
    closeMenus();
    if (window.ccHost?.refusesTool?.(id)) { window.ccHost.refuse(); return false; }   // MW.1813: "hide:<id>" in the host file
    const w = why(c, target(c));
    if (w) { status(T('shell.input.cant', { cmd: label(id), why: w }), true); return false; }
    let done = false;
    if (H.prepare) {
      const p = await H.prepare(c);
      if (p && p !== true) { status(T('shell.input.cant', { cmd: label(id), why: p }), true); return false; }
      done = p === true;   // prepare() ran the command itself (CadCraft's Open a sample, FX.1196): no click
    }
    if (!done) target(c)?.click();
    last = id;
    window.dispatchEvent(new CustomEvent('cc-input-run', { detail: { id, label: label(id) } }));   // BK.147: the history of what led to here (ai-history.js) lists the commands a person started
    if (rememberSplit(id)) {   // the used tool is now the split's face
      const inBar = bar.contains(document.activeElement);
      render();
      if (inBar) bar.querySelector('.cc-in-split [data-cmd="' + id + '"]')?.focus();
    }
    syncStates();
    return true;
  }
  async function runText(text) {
    if (!H.runText) { status(T('shell.input.cant', { cmd: text, why: T('shell.input.why.nothere') }), true); return; }
    status(T('shell.input.key.text', { text }));
    await H.runText(text);
  }

  // ---- the bar ----
  const bar = el('div', { className: 'cc-inbar', 'data-input-bar': '' });
  const cmdInput = el('input', { type: 'text', className: 'cc-in-input cc-in-cmdinput', 'data-input-cmdline': '', autocomplete: 'off', spellcheck: 'false', 'aria-label': T('shell.input.cl.label') });
  const cmdMsg = el('span', { className: 'cc-in-cmdmsg', 'aria-live': 'polite' });
  if (toolbar) toolbar.prepend(bar);

  const kbdFor = (id) => { const k = matcher?.keysOf(id)[0]; return k ? el('kbd', {}, IP.showSeq(k)) : null; };
  function menuItem(id) {
    const c = byId.get(id);
    return el('button', { type: 'button', role: 'menuitem', 'data-cmd': id, className: 'cc-in-item' },
      el('i', { className: 'bi ' + (c.icon || 'bi-dot'), 'aria-hidden': 'true' }), el('span', {}, label(id)), kbdFor(id));
  }
  function menu(lbl, items, cls = '') {
    const list = el('div', { className: 'cc-in-list', role: 'menu', 'aria-label': tx(lbl) });
    for (const x of items) {
      if (x === '-') { if (list.lastChild && list.lastChild.tagName !== 'HR') list.append(el('hr')); continue; }
      const c = byId.get(x);
      if (!c || (c.optional && !target(c))) continue;
      list.append(menuItem(x));
    }
    if (list.lastChild?.tagName === 'HR') list.lastChild.remove();
    if (!list.children.length) return null;
    return el('details', { className: 'cc-in-menu ' + cls, 'data-in-menu': '' }, el('summary', { className: 'cc-in-mtitle' }, tx(lbl)), list);
  }
  function toolBtn(id, big, small) {
    const c = byId.get(id);
    if (!c || (c.optional && !target(c))) return null;
    const k = matcher?.keysOf(id)[0];
    return el('button', { type: 'button', className: small ? 'cc-in-tool cc-in-sm' : (big ? 'cc-in-tool cc-in-big' : 'cc-in-tool'), 'data-cmd': id, title: label(id) + (k ? ' (' + IP.showSeq(k) + ')' : '') },
      el('i', { className: 'bi ' + (c.icon || 'bi-dot'), 'aria-hidden': 'true' }), el('span', {}, label(id)));
  }
  /** Toolbar buttons no command knows (an add-on's exporter, …): offered in a More menu / an Add-ons tab. */
  const dataKey = (n) => { const a = n.getAttributeNames().find((x) => x.startsWith('data-')); return a ? a + '=' + n.getAttribute(a) : null; };
  function extras() {
    if (!toolbar) return [];
    // a button is known when it does what a command's button does: the same first data-* attribute
    const known = new Set(COMMANDS.map((c) => target(c)).filter(Boolean).map(dataKey).filter(Boolean));
    // BK.126: a bar's own handle (the tear-off grip) is not a tool: it was listed in the menus as "Move the … toolbar"
    return [...toolbar.querySelectorAll('button, [role="menuitem"]')].filter((b) => !bar.contains(b) && !b.closest('summary') && !b.closest('.shell-tb-tear, .shell-grip')
      && !known.has(dataKey(b)) && (b.textContent || b.title || '').trim());
  }
  function extraBtn(b, asItem) {
    const name = (b.querySelector('span')?.textContent || b.textContent || b.title || '').trim();
    const n = el('button', { type: 'button', className: asItem ? 'cc-in-item' : 'cc-in-tool cc-in-big', role: asItem ? 'menuitem' : null, title: b.title || name, 'data-extra': dataKey(b) || 'button' },   // data-extra: whose button it stands for (BK.126: the test lets only add-on tools through)
      el('i', { className: 'bi ' + ((b.querySelector('i.bi')?.className.match(/bi-[\w-]+/) || ['bi-puzzle'])[0]), 'aria-hidden': 'true' }), el('span', {}, name));
    n.addEventListener('click', () => { closeMenus(); b.click(); queueSync(); });
    return n;
  }

  // ---- 0.7 RIBBON-COMPACT: split buttons, inline controls, a group's extra tools, arrows inside a group ----
  const live = (id) => { const c = byId.get(id); return !!c && !(c.optional && !target(c)); };
  /** A split button: the face is the last tool used (S.splits, per app), a small arrow lists them all. */
  function splitBtn(ids, size, menu) {
    const have = ids.filter(live);
    if (!have.length) return null;
    const key = ids.join('+'), saved = (S.splits || {})[key];
    const face = have.includes(saved) ? saved : have[0];
    const big = size === 'lg';
    if (menu) {   // owner 2026-12-13: a menu split is one button that only opens its list (the face is the summary, named by the menu's label)
      const name = tx(menu.label), c = byId.get(have[0]);
      const list = el('div', { className: 'cc-in-list', role: 'menu', 'aria-label': name });
      for (const id of have) list.append(menuItem(id));
      return el('div', { className: 'cc-in-split cc-in-split-' + size, 'data-split': key },
        el('details', { className: 'cc-in-menu cc-in-splitmenu cc-in-split-menu', 'data-in-menu': '' },
          el('summary', { className: 'cc-in-tool cc-in-rv ' + (big ? 'cc-in-big' : 'cc-in-sm'), title: name, 'aria-label': name },
            el('i', { className: 'bi ' + (c?.icon || 'bi-dot'), 'aria-hidden': 'true' }), el('span', {}, name, el('i', { className: 'bi bi-caret-down-fill cc-in-split-caret', 'aria-hidden': 'true' }))), list));
    }
    const btn = toolBtn(face, big, !big);
    const list = el('div', { className: 'cc-in-list', role: 'menu', 'aria-label': label(face) });
    for (const id of have) list.append(menuItem(id));
    const sum = el('summary', { className: 'cc-in-splitarrow cc-in-rv', 'aria-label': T('shell.input.split.more', { tool: label(face) }), title: T('shell.input.split.more', { tool: label(face) }) },
      el('i', { className: 'bi bi-caret-down-fill', 'aria-hidden': 'true' }));
    return el('div', { className: 'cc-in-split cc-in-split-' + size, 'data-split': key }, btn, el('details', { className: 'cc-in-menu cc-in-splitmenu', 'data-in-menu': '' }, sum, list));
  }
  /** An inline control the app draws (CadCraft: the layer list, colour, linetype, lineweight). Skipped when the app has no such control. */
  const controls = new Map(Object.entries(H.controls || {}));
  function controlNode(name, size) {
    const fn = controls.get(name);
    if (typeof fn !== 'function') return null;
    let node = null;
    try { node = fn({ size, t: T, run, root }); } catch (e) { console.warn('input: control ' + name, e); }
    if (!node || !node.nodeType) return null;
    return el('div', { className: 'cc-in-ctl cc-in-ctl-' + size, 'data-control': name }, node);
  }
  /** The group name's arrow: the group's extra tools in a menu. */
  function moreMenu(pn) {
    const have = (pn.more || []).filter(live);
    if (!have.length) return null;
    const list = el('div', { className: 'cc-in-list', role: 'menu', 'aria-label': tx(pn.label) });
    for (const id of have) list.append(menuItem(id));
    const sum = el('summary', { className: 'cc-in-moresum cc-in-rv', 'aria-label': T('shell.input.group.more', { group: tx(pn.label) }), title: T('shell.input.group.more', { group: tx(pn.label) }) },
      el('i', { className: 'bi bi-chevron-down', 'aria-hidden': 'true' }));
    return el('details', { className: 'cc-in-menu cc-in-pmore', 'data-in-menu': '' }, sum, list);
  }
  /** One tab stop per group (arrows move inside it, Tab leaves it): the group's buttons and arrows share it. */
  function rove(panel) {
    const items = () => [...panel.querySelectorAll('button.cc-in-tool, summary.cc-in-rv')];
    const set = (cur) => items().forEach((n) => { n.tabIndex = n === cur ? 0 : -1; });
    set(items()[0]);
    panel.addEventListener('focusin', (e) => { if (items().includes(e.target)) set(e.target); });
    panel.addEventListener('keydown', (e) => {
      const list = items(), i = list.indexOf(e.target);
      if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
      const sum = e.target.tagName === 'SUMMARY';
      let j = -1;
      if (e.key === 'ArrowRight' || (!sum && e.key === 'ArrowDown')) j = (i + 1) % list.length;
      else if (e.key === 'ArrowLeft' || (!sum && e.key === 'ArrowUp')) j = (i - 1 + list.length) % list.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = list.length - 1;
      else return;
      e.preventDefault(); e.stopPropagation();
      if (e.target.parentElement?.open) e.target.parentElement.open = false;
      list[j].focus();
    });
  }
  /** A ribbon group's buttons: all large as before, or mixed (large, small stacked three high, splits, controls). */
  function panelButtons(pn) {
    const lay = IP.panelLayout(pn);
    const plain = lay.every((x) => x.kind === 'cmd' && x.size === 'lg');
    const nodes = lay.map((x) => (x.kind === 'cmd' ? toolBtn(x.id, true, x.size === 'sm') : x.kind === 'split' ? splitBtn(x.ids, x.size, x.menu) : controlNode(x.name, x.size))).filter(Boolean);
    return { nodes, plain };
  }
  /** The last tool used becomes a split's face (per app, remembered). */
  function rememberSplit(id) {
    if (prof?.layout !== 'ribbon') return false;
    let changed = false;
    for (const tab of prof.tabs || []) for (const pn of tab.panels || []) for (const it of pn.items || []) {
      if (!it || typeof it !== 'object' || !Array.isArray(it.split) || !it.split.includes(id)) continue;
      const key = it.split.join('+');
      if ((S.splits || {})[key] !== id) { S.splits = { ...(S.splits || {}), [key]: id }; changed = true; }
    }
    if (changed) save();
    return changed;
  }

  function render() {
    prof = IP.resolve(raw(S.style) || STYLES[OWN], STYLES);
    matcher = new IP.KeyMatcher(prof, COMMANDS);
    if (H.mouse) H.mouse(prof.mouse);
    window.dispatchEvent(new CustomEvent('cc-input-mouse', { detail: prof.mouse }));
    root.dataset.inputStyle = prof.id;
    const styled = prof.layout !== 'toolbar';
    toolbar?.classList.toggle('cc-in-styled', styled);
    const cl = !!prof.commandLine && H.commandLine !== 'own';
    bar.hidden = !styled && !cl;
    bar.replaceChildren();
    bar.className = 'cc-inbar cc-inbar-' + prof.layout;
    if (prof.layout === 'menubar') {
      const row = el('div', { className: 'cc-in-menus', role: 'menubar', 'aria-label': T('shell.input.menus') });
      for (const mm of prof.menus || []) { const d = menu(mm.label, mm.items); if (d) row.append(d); }
      const ex = extras();
      if (ex.length) row.append(el('details', { className: 'cc-in-menu', 'data-in-menu': '' }, el('summary', { className: 'cc-in-mtitle' }, T('shell.input.more')), el('div', { className: 'cc-in-list', role: 'menu' }, ex.map((b) => extraBtn(b, true)))));
      bar.append(row);
      if ((prof.bar || []).length) {
        const q = el('div', { className: 'cc-in-quickbar', role: 'group', 'aria-label': T('shell.input.quickbar', { app: cfg.appName }) });
        for (const x of prof.bar) { const b = x === '-' ? el('span', { className: 'cc-in-sep', 'aria-hidden': 'true' }) : toolBtn(x); if (b) q.append(b); }
        bar.append(q);
      }
    } else if (prof.layout === 'ribbon') {
      const tabs = prof.tabs || [];
      const ex = extras();
      const coll = UI06() && !!S.collapsed;
      if (!coll) peek = false;
      const all = ex.length ? [...tabs, { label: 'shell.input.addons', panels: [{ label: 'shell.input.addons', extra: true }] }] : tabs;
      if (S.tab >= all.length) S.tab = 0;
      const head = el('div', { className: 'cc-in-rhead' });
      const fileM = (prof.menus || [])[0] ? menu(prof.menus[0].label, prof.menus[0].items, 'cc-in-file') : null;
      if (fileM) head.append(fileM);
      const tl = el('div', { className: 'cc-in-tabs', role: 'tablist', 'aria-label': T('shell.input.tabs') });
      all.forEach((tb, i) => {
        const b = el('button', { type: 'button', role: 'tab', className: 'cc-in-tab', 'aria-selected': i === S.tab ? 'true' : 'false', tabIndex: i === S.tab ? 0 : -1, 'aria-expanded': coll ? (peek && i === S.tab ? 'true' : 'false') : null }, tx(tb.label));
        b.addEventListener('click', () => {
          if (coll) peek = !(peek && i === S.tab);   // collapsed: a tab opens its panels over the drawing; the same tab again closes them
          S.tab = i; save(); render(); bar.querySelector('[role="tab"][aria-selected="true"]')?.focus();
        });
        if (UI06()) b.addEventListener('dblclick', () => setRibbon(!S.collapsed));
        tl.append(b);
      });
      tl.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault(); e.stopPropagation();
        S.tab = (S.tab + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length; save(); render();
        bar.querySelector('[role="tab"][aria-selected="true"]')?.focus();
      });
      head.append(tl);
      const quick = el('div', { className: 'cc-in-quick', role: 'group', 'aria-label': T('shell.input.quick') });
      for (const x of prof.quick || []) { const b = toolBtn(x); if (b) { b.classList.add('cc-in-icon'); quick.append(b); } }
      head.append(quick);
      if (UI06()) {
        const pin = el('button', { type: 'button', className: 'cc-in-pin', 'data-ribbon-pin': '', 'aria-pressed': coll ? 'false' : 'true',
          title: T(coll ? 'shell.input.ribbon.pin' : 'shell.input.ribbon.collapse'), 'aria-label': T(coll ? 'shell.input.ribbon.pin' : 'shell.input.ribbon.collapse') },
          el('i', { className: 'bi ' + (coll ? 'bi-pin-angle' : 'bi-chevron-bar-up'), 'aria-hidden': 'true' }));
        pin.addEventListener('click', () => setRibbon(!S.collapsed));
        head.append(pin);
      }
      bar.append(head);
      const body = el('div', { className: 'cc-in-rbody' + (coll && !peek ? ' cc-in-folded' : ''), role: 'tabpanel', 'aria-label': tx(all[S.tab]?.label) });
      rbody = body;
      bar.classList.toggle('cc-in-collapsed', coll);
      bar.classList.toggle('cc-in-peek', coll && peek);
      for (const pn of (all[S.tab]?.panels || [])) {
        const { nodes: btns, plain } = pn.extra ? { nodes: ex.map((b) => extraBtn(b, false)), plain: true } : panelButtons(pn);
        if (!btns.length) continue;
        const more = pn.extra ? null : moreMenu(pn);
        const box = el('div', { className: 'cc-in-panel' + (plain ? '' : ' cc-in-mixed'), role: 'group', 'aria-label': tx(pn.label) },
          el('div', { className: 'cc-in-pbtns' }, btns), el('div', { className: 'cc-in-plabel' }, el('span', { className: 'cc-in-pname' }, tx(pn.label)), more));
        body.append(box);
        rove(box);
      }
      bar.append(body);
    }
    if (cl) {
      cmdMsg.textContent = cmdMsg.textContent || T('shell.input.cl.ready');
      bar.append(el('div', { className: 'cc-in-cmd' }, el('label', { className: 'cc-in-cmdlabel' }, el('span', {}, T('shell.input.cl.prompt')), cmdInput), cmdMsg));
    }
    syncStates();
    renderSettings();
  }

  // pressed / unavailable states follow the app's own buttons
  function syncStates() {
    for (const b of bar.querySelectorAll('[data-cmd]')) {
      const c = byId.get(b.dataset.cmd), mine = target(c);
      const pressed = mine?.getAttribute('aria-pressed');
      if (pressed) b.setAttribute('aria-pressed', pressed); else b.removeAttribute('aria-pressed');
      const w = why(c, mine);
      b.setAttribute('aria-disabled', w ? 'true' : 'false');
      if (b.getAttribute('role') === 'menuitem') b.title = w || '';
    }
  }
  let syncQueued = false;
  function queueSync() { if (syncQueued) return; syncQueued = true; requestAnimationFrame(() => { syncQueued = false; syncStates(); }); }
  new MutationObserver((recs) => { if (recs.some((r) => !bar.contains(r.target))) queueSync(); })
    .observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-disabled', 'disabled', 'hidden'] });

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]');
    if (b && bar.contains(b)) { e.preventDefault(); if (peek) fold(); run(b.dataset.cmd); }
  });
  /** A collapsed ribbon's open panels go away again (a command ran, a click elsewhere, Esc). */
  function fold() {
    if (!peek) return;
    peek = false;
    bar.classList.remove('cc-in-peek');
    rbody?.classList.add('cc-in-folded');
    for (const t of bar.querySelectorAll('.cc-in-tab')) t.setAttribute('aria-expanded', 'false');
  }
  bar.addEventListener('keydown', (e) => { if (peek && e.key === 'Escape' && !e.target.closest('details[data-in-menu]')) { e.preventDefault(); e.stopPropagation(); fold(); bar.querySelector('[role="tab"][aria-selected="true"]')?.focus(); } });
  /** DF.27: collapse a ribbon style to its tab names (true) or pin it open (false). */
  function setRibbon(c) {
    if (!!S.collapsed === !!c) return;
    S = { ...S, collapsed: c ? true : undefined };
    peek = false;
    save(); render();
    if (prof?.layout === 'ribbon') status(T(c ? 'shell.input.ribbon.collapsed' : 'shell.input.ribbon.pinned'));
  }
  // menus: one open at a time, a click elsewhere or Esc closes, arrows move between items and menus
  function closeMenus(except) { for (const d of bar.querySelectorAll('details[open]')) if (d !== except) d.open = false; }
  bar.addEventListener('toggle', (e) => { if (e.target.open) { closeMenus(e.target); syncStates(); } }, true);
  document.addEventListener('pointerdown', (e) => { if (!bar.contains(e.target)) { closeMenus(); fold(); } }, true);
  bar.addEventListener('pointerover', (e) => {   // a menu bar: moving over the next title opens it while one is open
    const s = e.target.closest('summary');
    if (!s || !bar.querySelector('details[open]')) return;
    const d = s.parentElement;
    if (!d.open) { closeMenus(); d.open = true; }
  });
  bar.addEventListener('keydown', (e) => {
    const d = e.target.closest('details[data-in-menu]');
    if (!d) return;
    const items = [...d.querySelectorAll('[role="menuitem"]')];
    const menus = [...bar.querySelectorAll('details[data-in-menu]')];
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); d.open = false; d.querySelector('summary').focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      if (!d.open) d.open = true;
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1 + (i < 0 ? 1 : 0))) % items.length]?.focus();
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); e.stopPropagation();
      const j = (menus.indexOf(d) + (e.key === 'ArrowRight' ? 1 : menus.length - 1)) % menus.length;
      const wasOpen = d.open;
      closeMenus();
      menus[j].querySelector('summary').focus();
      if (wasOpen) { menus[j].open = true; menus[j].querySelector('[role="menuitem"]')?.focus(); }
    }
  });

  // ---- keys ----
  /** The docked command line (app-cmdline.js) when it is on screen in this window, else null. */
  const dockedField = () => { const f = document.querySelector('[data-ws-cmd]'); return f && f.offsetParent !== null ? f : null; };
  const inField = (n) => n?.closest?.('input, textarea, select, [contenteditable="true"], dialog, [data-help-panel], [data-app-settings]');
  window.addEventListener('keydown', (e) => {
    if (!prof || e.defaultPrevented || e.isComposing || recording) return;
    // 0.10 BK.34: a command line docked in the status strip (a layout's "command": true) takes what is typed anywhere, in every style
    const dock = LAB && H.commandLine !== 'own' ? dockedField() : null;
    if (prof.id === OWN && !matcher.text.size && !dock) return;   // the app's own style, unchanged: nothing at all happens
    // hooks.keysIn(node): the app's own command line takes a style's keys while it is empty (CadCraft; 0.5 IP.3)
    if (e.target === cmdInput || (inField(e.target) && !(H.keysIn && H.keysIn(e.target))) || document.querySelector('dialog[open]')) return;
    const combo = IP.eventCombo(e);
    if (!combo) return;
    if ((combo === 'Ctrl+D' && e.target?.closest?.('[data-dup-row]')) || ((e.key === 'F2' || e.key === 'Delete') && e.target?.closest?.('[data-recent], [data-recent-menu]')) || (e.key === 'F2' && e.target?.closest?.('td, [role="gridcell"], [role="treeitem"], [data-sysb-row]'))) return;   // MW.1558, MW.1610: a focused file row's own keys; MW.1786: F2 edits a focused table cell or row
    if (PASS.has(combo) && (!OWNPASS.has(combo) || e.target?.closest?.(NAV))) { matcher.reset(); return; }
    // a running tool keeps its own keys (the app says which: placing, walking, typed lengths …), except the keys of commands
    // made for a running tool (0.7.1 `whileBusy`: axis lock, cancel)
    const plain = !/^(Ctrl|Alt)\+/.test(combo) && !/^F\d/.test(combo);
    if (plain && appHooks().busy && appHooks().busy()) {
      const bid = matcher.buf.length ? null : (matcher.map.get(combo) || matcher.def.get(combo));
      if (!(bid && byId.get(bid)?.whileBusy)) return;
    }
    if (H.keepKey && H.keepKey(combo, plain)) return;
    if ((dock || (prof.commandLine && H.commandLine !== 'own')) && plain && IP.isTyping(combo) && !matcher.buf.length) {
      e.preventDefault(); e.stopImmediatePropagation();
      // a layout may hide this bar and carry its own command line (statusbar command): the letters go there then
      const field = dock || (cmdInput.offsetParent === null ? document.querySelector('[data-ws-cmd]') || cmdInput : cmdInput);
      field.focus();
      field.value += e.key.length === 1 ? (field === cmdInput ? e.key.toUpperCase() : e.key) : '';
      if (field !== cmdInput) field.dispatchEvent(new Event('input', { bubbles: true }));   // the docked line shows what the letters could mean
      return;
    }
    if (prof.id === OWN && !matcher.text.size) return;   // the app's own style: its other keys stay the app's
    const r = matcher.press(combo);
    clearTimeout(waitTimer);
    if (!r || r.native) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (r.wait) {
      status(T('shell.input.key.wait', { keys: IP.showSeq(r.wait) }));
      waitTimer = setTimeout(() => { matcher.reset(); status(''); }, 1500);
      return;
    }
    if (r.text) { runText(r.text); return; }
    // hooks keyRun(id, keydown) → true: the app ran it from the key itself (MW.1692: a turn that goes on while the key is held)
    if (r.run) { status(''); if (appHooks().keyRun?.(r.run, e)) return; run(r.run); return; }
    if (r.blocked) {
      const k = matcher.keysOf(r.blocked)[0];
      status(k ? T('shell.input.key.moved', { cmd: label(r.blocked), keys: IP.showSeq(k), style: nameOf(prof) })
        : T('shell.input.key.none', { cmd: label(r.blocked), style: nameOf(prof), app: cfg.appName }));
    }
  }, true);

  // ---- the command line (styles with one) ----
  let hi = -1;
  cmdInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); cmdInput.value = ''; cmdInput.blur(); cmdMsg.textContent = T('shell.input.cl.ready'); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (!hist.length) return;
      hi = e.key === 'ArrowUp' ? Math.max(0, (hi < 0 ? hist.length : hi) - 1) : Math.min(hist.length, hi + 1);
      cmdInput.value = hist[hi] || '';
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const word = cmdInput.value.trim();
    cmdInput.value = '';
    hi = -1;
    const id = word ? IP.matchTyped(prof, word) : last;   // Enter on nothing repeats the last command
    if (!id) { cmdMsg.textContent = word ? T('shell.input.cl.unknown', { word: word.toUpperCase().slice(0, 30) }) : T('shell.input.cl.ready'); return; }
    if (word) cmdHist.add(word.toUpperCase());
    cmdMsg.textContent = label(id);
    cmdInput.blur();
    run(id);
  });

  // ---- Settings › <App> › Menus, keys and mouse ----
  const setHost = document.querySelector('[data-input-settings]');
  const fileIn = el('input', { type: 'file', accept: IP.EXT + ',.json,application/json', className: 'visually-hidden', tabIndex: -1, 'aria-hidden': 'true' });
  const sharedFamily = () => IP.readFamily(store.get(IP.FAMILY_KEY));
  function renderSettings() {
    if (!setHost) return;
    const cards = el('div', { className: 'cc-in-cards', role: 'radiogroup', 'aria-label': T('shell.input.legend') });
    const list = [...reg.STYLE_ORDER.map((id) => STYLES[id]), ...S.custom];
    for (const p of list) {
      const r = IP.resolve(p, STYLES);
      const on = p.id === S.style;
      const preview = p.builtin && /keys$/.test(p.id) && has('input.keys.list') ? keySetLines(p).join('\n') : '';   // MW.363: the keys a key set assigns, before it is chosen
      cards.append(el('label', { className: 'cc-in-card' + (on ? ' is-on' : ''), ...(preview ? { title: preview } : {}) },
        el('input', { type: 'radio', name: 'ccInputStyle', value: p.id, checked: on }),
        el('span', { className: 'cc-in-thumb cc-in-thumb-' + r.layout + (r.commandLine ? ' has-cmd' : ''), 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
        el('span', { className: 'cc-in-cname' }, nameOf(p))));
    }
    const cur = IP.resolve(raw(S.style) || STYLES[OWN], STYLES);
    const desc = cur.builtin ? tx('input.style.' + cur.id + '.hint') : T('shell.input.custom.hint', { base: cur.base ? tx(STYLES[cur.base].name) : '' });
    const btn = (k, fn, extra = {}) => { const b = el('button', { type: 'button', className: 'btn-line btn-sm-cc', ...extra }, T(k)); b.addEventListener('click', fn); return b; };
    // IP.4: one family for every app
    const fam = IP.familyOf(reg, S, S.style), sh = sharedFamily();
    const every = el('input', { type: 'checkbox', 'data-input-every': '', checked: !!(fam && sh && sh.family === fam), disabled: !fam });
    every.addEventListener('change', () => useEverywhere(every.checked));
    // 0.9.1: a layout with more tools in a menu, split or list than the engine keeps says so here, in words, instead of showing a shorter menu
    let over = [];
    try { over = IP.validateProfile(cur, COMMANDS, STYLES, OPTS).problems.filter(IP.isLimitProblem); } catch (e) { over = []; }   // the alert must never stop the settings, or the page, from drawing
    const alertBox = over.length ? el('p', { className: 'shell-alert', role: 'alert', 'data-input-limit-alert': '' }, T('shell.input.limit.alert', { n: over.length, style: nameOf(raw(S.style) || STYLES[OWN]), max: IP.LIMITS.items })) : null;
    setHost.replaceChildren(
      cards,
      ...(alertBox ? [alertBox] : []),   // replaceChildren(null) writes the word "null" on the page (seen under the cards, 2026-11-12)
      el('p', { className: 'shell-hint-text' }, desc),
      ...(LAB ? [aboutStyle(cur)] : []),
      el('label', { className: 'shell-check' }, every, ' ', T('shell.input.every')),
      el('p', { className: 'shell-hint-text', 'data-input-every-hint': '' }, fam ? T('shell.input.every.hint', { family: T('shell.input.family.' + fam) }) : T('shell.input.every.none')),
      el('div', { className: 'cc-in-setbtns' },
        btn('shell.input.customize', () => customize()),
        btn('shell.input.export', () => exportCur()),
        btn('shell.input.import', () => fileIn.click()),
        H.exportSettings ? settingsExportBtn() : null,
        cur.builtin ? null : btn('shell.input.delete', () => removeCur()),
        LAB ? btn('shell.input.keys.save', () => saveKeys(false), { 'data-keys-save': '' }) : null,
        LAB ? btn('shell.input.keys.read', () => pickKeys(false), { 'data-keys-read': '' }) : null,
        keysUndo && keysUndo.after === IP.writeState(S) ? btn('shell.input.keys.undo', () => undoKeys(), { 'data-keys-undo': '' }) : null,
        H.classLink ? btn(H.classLink.button, () => copyClassLink(), { 'data-class-copy': '' }) : null),
      ...(H.classLink ? [classSaid] : []),
      fileIn);
    if (HOLD) {   // MW.1350: shown but held
      for (const n of setHost.querySelectorAll('input[name="ccInputStyle"], [data-input-every], .cc-in-setbtns button')) n.disabled = true;
      cards.after(el('p', { className: 'shell-hint-text', 'data-input-held': '', role: 'note' }, holdWords()));
    }
  }
  // MW.1350: hooks().classLink = { url(), button, done, failed }: the address that opens this app for a class
  const classSaid = el('p', { className: 'shell-hint-text', 'data-class-said': '', 'aria-live': 'polite' });
  async function copyClassLink() {
    const url = H.classLink.url();
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (e) { /* no clipboard here: the address is shown to copy by hand */ }
    const text = T(ok ? H.classLink.done : H.classLink.failed, { url });
    classSaid.textContent = text;
    status(text, !ok);
  }
  // ---- what the style in use changes (owner 2026-11-28, lab builds): worked out from the style's own data, so it cannot drift from what the style does ----
  const nowStyle = () => IP.resolve(raw(S.style) || STYLES[OWN], STYLES);
  /** A style that takes orbit off the left button where the app's own views orbit with it (ModelCraft's left button always belongs to the tool). */
  const leftLost = (m) => cfg.app !== 'modelcraft' && m.orbit3d?.left === 'none';
  /** What to do instead: { text key, vars }. Shift with a panning button orbits. */
  function orbitInstead(m) {
    const by = (a) => IP.BUTTONS.find((b) => m.orbit3d?.[b] === a);
    const o = by('orbit'), pan = by('pan');
    if (o) return T('shell.input.about.orbit.drag', { button: T('shell.input.about.btn.' + o) });
    return pan ? T('shell.input.about.orbit.shift', { button: T('shell.input.about.btn.' + pan) }) : T('shell.input.about.orbit.cube');
  }
  // MW.363: the keys a key-set style assigns (one line per command), and which of them a person's own styles also use for another command
  const keySetLines = (p) => {
    const r = IP.resolve(p, STYLES), mk = new IP.KeyMatcher(r, COMMANDS), lines = [];
    for (const c of COMMANDS) { const k = mk.keysOf(c.id); if (k.length && (r.keys || {})[c.id]) lines.push(T('input.keys.list.row', { command: label(c.id), keys: k.map(IP.showSeq).join(', ') })); }
    return lines;
  };
  const keySetClash = (p) => {
    const mine = new IP.KeyMatcher(IP.resolve(p, STYLES), COMMANDS), out = [];
    for (const cs of S.custom) {
      const o = new IP.KeyMatcher(IP.resolve(cs, STYLES), COMMANDS);
      for (const c of COMMANDS) { const a = mine.keysOf(c.id).join('|'), b = o.keysOf(c.id).join('|'); if (a && b && a !== b && COMMANDS.some((d) => d.id !== c.id && o.keysOf(d.id).some((k) => mine.keysOf(c.id).includes(k)))) out.push(label(c.id)); }
    }
    return [...new Set(out)];
  };
  function aboutStyle(cur) {
    const m = cur.mouse, rows = [];
    const row = (k, v) => rows.push(el('dt', {}, T('shell.input.about.' + k)), el('dd', {}, v));
    const screen = T('shell.input.about.layout.' + cur.layout);
    row('screen', cur.commandLine && H.commandLine !== 'own' ? screen + ' ' + T('shell.input.about.cmdline') : screen);
    row('mouse3d', m.orbit3d ? IP.BUTTONS.map((b) => T('shell.input.mouse.' + b) + ': ' + T('shell.input.mouse.act.' + (m.orbit3d[b] || 'none'))).join(' · ') : T('shell.input.about.mouse3d.own'));
    row('pan2d', m.pan2d.length ? m.pan2d.map((b) => T('shell.input.mouse.' + b)).join(', ') : T('shell.input.mouse.act.none'));
    row('wheel', T('shell.input.mouse.wheel.' + (m.wheel === -1 ? 'flip' : 'normal')));
    if (cur.id !== OWN) {
      const mine = new IP.KeyMatcher(cur, COMMANDS), own = new IP.KeyMatcher(IP.resolve(STYLES[OWN], STYLES), COMMANDS);
      const n = COMMANDS.filter((c) => mine.keysOf(c.id).join('\n') !== own.keysOf(c.id).join('\n')).length;
      row('keys', T(n ? 'shell.input.about.keys.n' : 'shell.input.about.keys.same', { n, style: nameOf(STYLES[OWN]) }));
    }
    let keyList = null;
    if (cur.builtin && cur.keys && has('input.keys.list') && has('input.style.' + cur.id + '.hint') && /keys$/.test(cur.id)) {
      const lines = keySetLines(cur), clash = keySetClash(cur);
      keyList = el('details', { className: 'cc-in-keylist', 'data-input-keylist': '', open: true }, el('summary', {}, T('input.keys.list', { n: lines.length })),
        lines.length ? el('ul', {}, ...lines.map((l) => el('li', {}, l))) : el('p', {}, T('input.keys.list.none')),
        clash.length ? el('p', { className: 'shell-alert', 'data-input-keyclash': '' }, T('input.keys.list.clash', { list: clash.join(', ') })) : null);
    }
    const help = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-input-about-help': '' }, T('shell.input.about.help'));
    help.addEventListener('click', () => { setHost.closest('dialog')?.close(); window.cadcraftHelp?.open('menus-keys-and-mouse'); });
    return el('section', { className: 'cc-in-about', 'data-input-about': '', 'aria-live': 'polite' },
      el('h4', {}, T('shell.input.about.title', { style: nameOf(raw(S.style) || STYLES[OWN]) })),
      leftLost(m) ? el('p', { className: 'shell-alert', 'data-input-about-warn': '' }, T('shell.input.about.noleft') + ' ' + orbitInstead(m) + ' ' + T('shell.input.about.change')) : null,
      el('dl', {}, rows), keyList, window.cadcraftHelp ? help : null);
  }
  // …and in the view itself: the first left drag in a 3D view that the style leaves doing nothing says so, once for each style on this page.
  if (LAB) {
    const told = new Set();
    let from = null;
    window.addEventListener('pointerdown', (e) => {
      const view = e.button === 0 && e.pointerType === 'mouse' && !e.shiftKey && !e.ctrlKey && !e.metaKey && (window.ccViews?.list?.() || []).find((v) => v.kind === '3d' && v.el === e.target);
      from = view ? { x: e.clientX, y: e.clientY } : null;
    }, true);
    window.addEventListener('pointerup', () => { from = null; }, true);
    window.addEventListener('pointermove', (e) => {
      if (!from || !(e.buttons & 1) || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 40) return;
      from = null;
      const cur = nowStyle();
      if (!leftLost(cur.mouse) || told.has(cur.id)) return;
      told.add(cur.id);
      status(T('shell.input.about.drag', { style: nameOf(raw(S.style) || STYLES[OWN]) }) + ' ' + orbitInstead(cur.mouse) + ' ' + T('shell.input.about.change.short'), true);
    }, true);
  }
  setHost?.addEventListener('change', (e) => {
    if (e.target.name !== 'ccInputStyle') return;
    e.stopPropagation();
    setStyle(e.target.value);
  });
  function setStyle(id) {
    if (!raw(id)) return false;
    if (HOLD && id !== HOLD.style) { status(holdWords(), true); renderSettings(); return false; }
    window.ccHost?.pick?.();
    S = IP.pickStyle(S, reg, id, Date.now());
    save(); render();
    status(T('shell.input.now', { style: nameOf(raw(id)) }));
    return true;
  }
  /** IP.4: this style's family for every app (on), or every app keeps its own (off). */
  function useEverywhere(on) {
    if (HOLD) return false;
    const fam = IP.familyOf(reg, S, S.style);
    if (on && fam) {
      const at = Date.now();
      store.set(IP.FAMILY_KEY, IP.writeFamily(fam, at));
      S = { ...S, family: fam, familyAt: at, mine: { ...S.mine, [fam]: S.style } };
      save();
      status(T('shell.input.every.on', { family: T('shell.input.family.' + fam) }));
    } else {
      try { localStorage.removeItem(IP.FAMILY_KEY); } catch (e) { /* nothing stored */ }
      status(T('shell.input.every.off'));
    }
    renderSettings();
    return true;
  }
  // another window (another app, or the Studio hub) chose a family for every app: follow it now
  window.addEventListener('storage', (e) => {
    if (HOLD) return;
    if (e.key === STORE && e.newValue) { S = IP.readState(e.newValue, reg); render(); return; }
    if (e.key !== IP.FAMILY_KEY) return;
    const next = IP.applyFamily(S, reg, IP.readFamily(e.newValue));
    if (next !== S) { S = next; save(); render(); } else renderSettings();
  });
  /** MW.1685: the app's whole settings file (hooks().exportSettings), the one a host file's "profile" names. */
  function settingsExportBtn() {
    const b = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-settings-export': '' }, H.exportSettings.label());
    b.addEventListener('click', () => { const f = H.exportSettings.build(IP.resolve(raw(S.style), STYLES)); download(f.name, f.text, 'application/json'); });
    return b;
  }
  function exportCur() {
    const p = IP.resolve(raw(S.style), STYLES);
    download(IP.exportName(nameOf(p)), IP.exportProfile({ ...p, name: nameOf(p), base: p.builtin ? p.id : p.base }), 'application/json');
  }
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files && fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    if (f.size > IP.LIMITS.bytes) { status(T('shell.input.import.big'), true); return; }
    importText(await f.text());
  });
  /** IP.5: a .ccinput.json (a file, or an input add-on's data) → one of the person's own styles. */
  function importText(text) {
    if (HOLD) { status(holdWords(), true); return null; }
    const r = IP.importProfile(text, COMMANDS, STYLES, OPTS);
    if (!r.ok) { status(T('shell.input.import.bad'), true); return null; }
    if (!r.profile.name) r.profile.name = T('shell.input.import.unnamed');
    const a = IP.addCustom(S, r.profile);
    S = a.state;
    setStyle(a.profile.id);
    status(r.problems.length ? T('shell.input.import.some', { name: a.profile.name, n: r.problems.length }) : T('shell.input.import.ok', { name: a.profile.name }), r.problems.length > 0);
    return a.profile;
  }

  // ---- MW.1412: the keys as a plain text list (app-keylist.js); onlyText = CadCraft's Shortcuts window: keys that type a line ----
  let keysUndo = null;
  const keyHost = () => window.ccKeyListHost || null;   // CadCraft (keys-ui.js): is this a command line, may this key type it
  const keyCtx = (style, onlyText) => ({ registry: COMMANDS, name: label, style, onlyText,
    line: reg.MACROS ? keyHost()?.isLine : null, textProblem: reg.MACROS ? keyHost()?.problem : null });
  const styleNow = () => IP.resolve(raw(S.style) || STYLES[OWN], STYLES);
  function saveKeys(onlyText) {
    const rows = KL.keyRows(styleNow(), { registry: COMMANDS, name: label, onlyText });
    download(cfg.app + '-keys.txt', KL.writeKeyList({ head: [T('shell.input.keys.head', { app: cfg.appName }), new Date().toISOString().slice(0, 10)], rows }), 'text/plain');
    status(T('shell.input.keys.saved', { n: rows.length }));
  }
  const keyFile = el('input', { type: 'file', accept: '.txt,text/plain', className: 'visually-hidden', tabIndex: -1, 'aria-hidden': 'true', 'data-keys-file': '' });
  let keyWait = null;
  function pickKeys(onlyText) {
    if (HOLD) { status(holdWords(), true); return Promise.resolve(); }
    if (!keyFile.isConnected) document.body.append(keyFile);
    return new Promise((done) => { keyWait = { onlyText, done }; keyFile.click(); });
  }
  keyFile.addEventListener('change', async () => {
    const f = keyFile.files && keyFile.files[0], w = keyWait;
    keyFile.value = '';
    keyWait = null;
    if (!f || !w) return;
    if (f.size > KL.MAX_BYTES) { status(T('shell.input.keys.big'), true); w.done(); return; }
    askKeys(await f.text(), w.onlyText, w.done);
  });
  /** What reading the list would do, then Read them or Cancel. */
  function askKeys(text, onlyText, done = () => {}) {
    const cur = styleNow();
    const plan = KL.planKeys(cur, KL.parseKeyList(text, keyCtx(cur, onlyText)), COMMANDS);
    const what = (t) => (t.startsWith('text:') ? t.slice(5) : label(t));
    const keys = (list) => list.map(IP.showSeq).join(', ');
    const sec = (head, lines, attr) => (lines.length ? [el('h3', { className: 'cc-in-sub' }, T(head)), el('ul', { [attr]: '' }, lines.map((l) => el('li', {}, l)))] : []);
    const replaced = plan.replaced.map((e) => [T('shell.input.keys.row', { line: e.line, keys: IP.showSeq(e.key), command: what(e.target) }),
      ...e.from.map((f) => T('shell.input.keys.from', { keys: IP.showSeq(f.key), command: what(f.target) })),
      ...(e.old.length ? [T('shell.input.keys.old', { keys: keys(e.old), command: what(e.target) })] : [])].join(' · '));
    const refused = plan.refused.map((r) => T('shell.input.keys.refused.row', { line: r.line, why: T('shell.input.keys.why.' + r.why), text: r.text }));
    const said = el('p', { className: 'cc-in-sub', role: 'status' });
    const copy = el('button', { type: 'button', className: 'btn-link-cc', 'data-keys-copy': '' }, T('shell.input.keys.copy'));
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(refused.join('\n') + '\n'); said.textContent = T('shell.input.keys.copied'); } catch (e) { said.textContent = T('shell.input.keys.copy.failed'); }
    });
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-keys-go': '' }, T('shell.input.keys.go'));
    const no = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-keys-cancel': '' }, T(plan.changes ? 'shell.input.dlg.cancel' : 'shell.input.keys.close'));
    const dlg = el('dialog', { className: 'cc-in-dlg', 'aria-labelledby': 'cc-in-keys-h', 'data-keys-ask': '' },
      el('h2', { className: 'cc-in-h', id: 'cc-in-keys-h' }, T('shell.input.keys.read')),
      el('p', { 'data-keys-summary': '' }, T('shell.input.keys.summary', { added: plan.added.length, replaced: plan.replaced.length, same: plan.same.length, refused: plan.refused.length })),
      plan.changes ? (cur.builtin ? el('p', { className: 'cc-in-sub' }, T('shell.input.dlg.copy')) : null) : el('p', { 'data-keys-nothing': '' }, T('shell.input.keys.nothing')),
      ...sec('shell.input.keys.replaces', replaced, 'data-keys-replaced'),
      ...sec('shell.input.keys.refused', refused, 'data-keys-refused'),
      refused.length ? el('p', {}, copy) : null, said,
      el('div', { className: 'cc-in-dfoot' }, no, plan.changes ? go : null));
    no.addEventListener('click', () => dlg.close());
    go.addEventListener('click', () => { applyKeys(cur, plan.next); dlg.close(); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    dlg.addEventListener('close', () => { dlg.remove(); done(); });
    document.body.append(dlg);
    dlg.showModal();
  }
  /** One change of the style (a built-in gets the person's own copy), which "Undo reading keys" takes back whole. */
  function applyKeys(cur, next) {
    const before = IP.writeState(S);
    const name = cur.builtin ? T('shell.input.my', { style: nameOf(cur) }) : cur.name;
    const p = { ...next, name, builtin: false, base: cur.builtin ? cur.id : cur.base, labels: undefined };
    if (cur.builtin) { const a = IP.addCustom(S, p); S = IP.pickStyle(a.state, reg, a.profile.id, Date.now()); }
    else S = { ...S, custom: S.custom.map((c) => (c.id === S.style ? { ...p, id: S.style } : c)) };
    keysUndo = { before, after: IP.writeState(S) };
    save(); render();
    status(T('shell.input.keys.done', { style: name }));
  }
  function undoKeys() {
    if (!keysUndo || keysUndo.after !== IP.writeState(S)) return;
    S = IP.readState(keysUndo.before, reg);
    keysUndo = null;
    save(); render();
    status(T('shell.input.keys.undone'));
  }
  function removeCur() {
    const i = S.custom.findIndex((c) => c.id === S.style);
    if (i < 0) return;
    const base = S.custom[i].base || OWN;
    const mine = Object.fromEntries(Object.entries(S.mine).filter(([, v]) => v !== S.style));
    S = { ...S, custom: S.custom.filter((_, j) => j !== i), mine };
    setStyle(Object.prototype.hasOwnProperty.call(STYLES, base) ? base : OWN);
  }
  /** WL.18: the current profile's text keys, and setting them (a built-in gets a person's own copy first). */
  function macros() { return IP.macroMap(prof); }
  function setMacros(map) {
    let p = IP.resolve(raw(S.style), STYLES);
    const builtin = !!p.builtin;
    p = { ...p, macros: undefined };
    for (const [k, v] of map) p = IP.setMacro(p, k, v) || p;
    const q = { ...p, builtin: false, base: builtin ? p.id : p.base, labels: undefined, name: builtin ? T('shell.input.carry.name', { app: cfg.appName }) : p.name };
    if (builtin) { const a = IP.addCustom(S, q); S = IP.pickStyle(a.state, reg, a.profile.id, Date.now()); }
    else S = { ...S, custom: S.custom.map((c) => (c.id === S.style ? { ...q, id: S.style } : c)) };
    save(); render();
  }

  // ---- Customize… ----
  function customize() {
    let draft = IP.resolve(raw(S.style), STYLES);
    const builtin = !!draft.builtin;
    const dlg = el('dialog', { className: 'cc-in-dlg', 'aria-labelledby': 'cc-in-dlg-h' });
    const nameIn = el('input', { type: 'text', className: 'cc-in-input field-cc', maxLength: IP.LIMITS.name, value: builtin ? T('shell.input.my', { style: nameOf(draft) }) : draft.name, 'aria-label': T('shell.input.dlg.name') });
    const filter = el('input', { type: 'search', className: 'cc-in-input field-cc', placeholder: T('shell.input.dlg.filter'), 'aria-label': T('shell.input.dlg.filter') });
    const warn = el('div', { className: 'cc-in-warn', 'aria-live': 'polite' });
    const tbody = el('tbody');
    const places = () => {
      const o = [['', T('shell.input.dlg.nowhere')]];
      if (draft.layout === 'menubar') (draft.menus || []).forEach((mm, i) => o.push([String(i), tx(mm.label)]));
      if (draft.layout === 'ribbon') {
        (draft.menus || []).forEach((mm, i) => o.push(['m' + i, tx(mm.label)]));
        (draft.tabs || []).forEach((tb, ti) => tb.panels.forEach((pn, pi) => o.push([ti + '/' + pi, tx(tb.label) + ' › ' + tx(pn.label)])));
      }
      return o;
    };
    const placeVal = (id) => {
      if (draft.layout === 'menubar') { const i = (draft.menus || []).findIndex((mm) => mm.items.includes(id)); return i < 0 ? '' : String(i); }
      if (draft.layout === 'ribbon') {
        const mi = (draft.menus || []).findIndex((mm) => mm.items.includes(id));
        if (mi >= 0) return 'm' + mi;
        for (let ti = 0; ti < (draft.tabs || []).length; ti++) for (let pi = 0; pi < draft.tabs[ti].panels.length; pi++) if (IP.panelHas(draft.tabs[ti].panels[pi], id)) return ti + '/' + pi;
      }
      return '';
    };
    function rows() {
      const q = filter.value.trim().toLowerCase();
      tbody.replaceChildren();
      for (const g of GROUPS) {
        const cmds = COMMANDS.filter((c) => c.group === g && (!q || label(c.id).toLowerCase().includes(q) || c.id.includes(q)));
        if (!cmds.length) continue;
        tbody.append(el('tr', { className: 'cc-in-grp' }, el('th', { colSpan: 3, scope: 'colgroup' }, tx('input.grp.' + g))));
        for (const c of cmds) {
          const keys = (draft.keys && draft.keys[c.id]) || [];
          const kcell = el('td', { className: 'cc-in-keys' });
          if (c.fixed) kcell.append(el('kbd', {}, (c.defKeys || []).map(IP.showSeq).join(', ')), ' ', el('span', { className: 'cc-in-sub' }, T('shell.input.dlg.fixed')));
          else {
            keys.forEach((k, i) => {
              const x = el('button', { type: 'button', className: 'cc-in-chip', title: T('shell.input.dlg.removekey', { keys: IP.showSeq(k) }) }, IP.showSeq(k), el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }));
              x.addEventListener('click', () => { draft = IP.setKeys(draft, c.id, keys.filter((_, j) => j !== i)); rows(); checks(); });
              kcell.append(x);
            });
            if (keys.length < IP.LIMITS.keysPerCommand) {
              const add = el('button', { type: 'button', className: 'cc-in-link btn-link-cc' }, T('shell.input.dlg.addkey'));
              add.addEventListener('click', () => record(add, (seq) => { draft = IP.setKeys(draft, c.id, [...keys, seq]); rows(); checks(); }));
              kcell.append(add);
            }
            // 0.7.1: a key every style needs a way back to (Esc, the arrows): its style's default keys back
            const dk = (c.keep || c.essential) ? IP.defaultKeysOf(draft, STYLES, c) : [];
            if (dk.length && dk.join('|') !== keys.map(IP.normSeq).join('|')) {
              const back = el('button', { type: 'button', className: 'cc-in-link btn-link-cc', 'data-input-default': c.id, title: T('shell.input.dlg.default.title', { keys: dk.map(IP.showSeq).join(', ') }) }, T('shell.input.dlg.default'));
              back.addEventListener('click', () => { draft = IP.setKeys(draft, c.id, dk); rows(); checks(); });
              kcell.append(' ', back);
            }
          }
          let pcell = el('td', {}, el('span', { className: 'cc-in-sub' }, draft.layout === 'toolbar' ? T('shell.input.dlg.toolbar') : '—'));
          if (draft.layout !== 'toolbar' && !c.keyOnly) {
            const sel = el('select', { className: 'select-cc cc-in-where', 'aria-label': T('shell.input.dlg.where', { cmd: label(c.id) }) }, places().map(([v, l]) => el('option', { value: v }, l)));
            sel.value = placeVal(c.id);
            sel.addEventListener('change', () => { draft = IP.moveCommand(draft, c.id, sel.value || null); checks(); });
            pcell = el('td', {}, sel);
          }
          tbody.append(el('tr', {}, el('td', {}, el('i', { className: 'bi ' + (c.icon || 'bi-dot'), 'aria-hidden': 'true' }), ' ', label(c.id)), pcell, kcell));
        }
      }
    }
    function checks() {
      const cs = IP.conflicts(draft, COMMANDS);
      const un = IP.unplaced(draft, COMMANDS);
      const lab = (x) => (x.startsWith('text:') ? x.slice(5) : label(x));
      warn.replaceChildren(
        ...cs.slice(0, 6).map((c) => el('p', { className: 'cc-in-bad' }, el('i', { className: 'bi bi-exclamation-triangle', 'aria-hidden': 'true' }), ' ',
          c.kind === 'prefix' ? T('shell.input.dlg.prefix', { keys: IP.showSeq(c.seq), longer: IP.showSeq(c.longer) })
            : T('shell.input.dlg.clash', { keys: IP.showSeq(c.seq), cmds: c.ids.map(lab).join(', ') }))),
        un.length ? el('p', { className: 'cc-in-sub' }, T('shell.input.dlg.unplaced', { n: un.length, cmds: un.slice(0, 5).map(label).join(', ') })) : null,
        // 0.7.1: no key left for cancel (Esc): its default still works only while no other command takes it
        ...IP.missingEssential(draft, COMMANDS).map((id) => el('p', { className: 'cc-in-bad', 'data-input-essential': id }, el('i', { className: 'bi bi-exclamation-triangle', 'aria-hidden': 'true' }), ' ',
          T('shell.input.dlg.essential', { cmd: label(id), keys: (byId.get(id).defKeys || []).map(IP.showSeq).join(', ') }))));
      saveBtn.disabled = cs.length > 0;
    }
    // keys are recorded by pressing them: one combination, or two in a row for a sequence ("W" then "A")
    function record(btn, done) {
      const got = [];
      btn.textContent = T('shell.input.dlg.press');
      const finish = (ok) => {
        dlg.removeEventListener('keydown', onKey, true);
        clearTimeout(recording);
        recording = null;
        if (ok && got.length) done(got.join(' ')); else rows();
      };
      const onKey = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape' && !got.length) { finish(false); return; }
        const c = IP.eventCombo(e);
        if (!c) return;
        if (PASS.has(c) && c !== 'Delete' && c !== 'Backspace' && !got.length && c !== 'Space' && !OWNPASS.has(c)) { finish(false); return; }
        got.push(c);
        btn.textContent = got.map(IP.showSeq).join(' ') + '…';
        clearTimeout(recording);
        if (got.length >= 2 || /^(Ctrl|Alt)\+|^F\d/.test(c)) finish(true);
        else recording = setTimeout(() => finish(true), 900);   // a single key, unless a second follows quickly
      };
      recording = -1;
      dlg.addEventListener('keydown', onKey, true);
    }
    // mouse
    const mo = () => draft.mouse;
    const wheelSel = el('select', { className: 'select-cc', 'aria-label': T('shell.input.mouse.wheel') },
      el('option', { value: '1' }, T('shell.input.mouse.wheel.normal')), el('option', { value: '-1' }, T('shell.input.mouse.wheel.flip')));
    wheelSel.value = String(mo().wheel);
    wheelSel.addEventListener('change', () => { draft.mouse = { ...mo(), wheel: Number(wheelSel.value) }; });
    const speed = el('input', { type: 'range', min: '0.25', max: '4', step: '0.25', value: String(mo().zoomSpeed), 'aria-label': T('shell.input.mouse.speed') });
    const speedOut = el('output', { className: 'tabular' }, mo().zoomSpeed + '×');
    speed.addEventListener('input', () => { draft.mouse = { ...mo(), zoomSpeed: Number(speed.value) }; speedOut.textContent = speed.value + '×'; });
    const panBoxes = IP.BUTTONS.map((b) => {
      const i = el('input', { type: 'checkbox', checked: mo().pan2d.includes(b) });
      i.addEventListener('change', () => { const s = new Set(mo().pan2d); if (i.checked) s.add(b); else s.delete(b); draft.mouse = { ...mo(), pan2d: IP.BUTTONS.filter((x) => s.has(x)) }; });
      return el('label', { className: 'shell-check' }, i, ' ', T('shell.input.mouse.' + b));
    });
    const ownBtns = el('input', { type: 'checkbox', checked: !mo().orbit3d });
    const sel3 = IP.BUTTONS.map((b) => {
      const acts = OPTS.menu && b !== 'left' ? [...IP.ACTIONS_3D, IP.MENU_ACTION] : IP.ACTIONS_3D;   // 0.7.1: the context menu, where the app has one
      const s = el('select', { className: 'select-cc', 'aria-label': T('shell.input.mouse.3d.of', { button: T('shell.input.mouse.' + b) }) }, acts.map((a) => el('option', { value: a }, T('shell.input.mouse.act.' + a))));
      s.value = (mo().orbit3d || IP.MOUSE_DEFAULT.orbit3d)[b];
      s.disabled = !mo().orbit3d;
      s.addEventListener('change', () => { draft.mouse = { ...mo(), orbit3d: { ...(mo().orbit3d || IP.MOUSE_DEFAULT.orbit3d), [b]: s.value } }; });
      return el('label', { className: 'cc-in-m3' }, el('span', {}, T('shell.input.mouse.' + b)), s);
    });
    ownBtns.addEventListener('change', () => {
      draft.mouse = { ...mo(), orbit3d: ownBtns.checked ? null : { ...IP.MOUSE_DEFAULT.orbit3d } };
      sel3.forEach((l, i) => { const s = l.querySelector('select'); s.disabled = ownBtns.checked; s.value = (draft.mouse.orbit3d || IP.MOUSE_DEFAULT.orbit3d)[IP.BUTTONS[i]]; });
    });

    const saveBtn = el('button', { type: 'button', className: 'btn-plot btn-sm-cc' }, T('shell.input.dlg.save'));
    const cancel = el('button', { type: 'button', className: 'btn-line btn-sm-cc' }, T('shell.input.dlg.cancel'));
    const tabsEl = el('div', { className: 'cc-in-dtabs', role: 'tablist' });
    const paneKeys = el('div', { role: 'tabpanel', className: 'cc-in-pane' }, el('div', { className: 'cc-in-filter' }, filter), warn,
      el('div', { className: 'cc-in-tablewrap' }, el('table', { className: 'cc-in-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, T('shell.input.dlg.cmd')), el('th', { scope: 'col' }, T('shell.input.dlg.place')), el('th', { scope: 'col' }, T('shell.input.dlg.keys')))), tbody)));
    const paneMouse = el('div', { role: 'tabpanel', className: 'cc-in-pane cc-in-mouse', hidden: true },
      el('fieldset', { className: 'shell-set' }, el('legend', {}, T('shell.input.mouse.wheel')), wheelSel, el('label', { className: 'cc-in-speed' }, el('span', {}, T('shell.input.mouse.speed')), el('span', { className: 'shell-range' }, speed, speedOut))),
      el('fieldset', { className: 'shell-set' }, el('legend', {}, T('shell.input.mouse.pan2d')), el('div', { className: 'cc-in-row' }, panBoxes), el('p', { className: 'shell-hint-text' }, T('shell.input.mouse.pan2d.hint'))),
      el('fieldset', { className: 'shell-set' }, el('legend', {}, T('shell.input.mouse.3d')), el('label', { className: 'shell-check' }, ownBtns, ' ', T('shell.input.mouse.3d.own')), el('div', { className: 'cc-in-row' }, sel3), el('p', { className: 'shell-hint-text' }, T('shell.input.mouse.3d.hint'))));
    [['keys', paneKeys], ['mouse', paneMouse]].forEach(([k, pane], i) => {
      const b = el('button', { type: 'button', role: 'tab', className: 'cc-in-dtab', 'aria-selected': i ? 'false' : 'true' }, T('shell.input.dlg.tab.' + k));
      b.addEventListener('click', () => { tabsEl.querySelectorAll('[role="tab"]').forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false')); paneKeys.hidden = k !== 'keys'; paneMouse.hidden = k !== 'mouse'; });
      tabsEl.append(b);
    });
    dlg.append(
      el('h2', { className: 'cc-in-h', id: 'cc-in-dlg-h' }, T('shell.input.dlg.title', { style: nameOf(draft) })),
      el('p', { className: 'cc-in-sub' }, builtin ? T('shell.input.dlg.copy') : T('shell.input.dlg.edit')),
      el('label', { className: 'cc-in-name' }, el('span', {}, T('shell.input.dlg.name')), nameIn),
      tabsEl, paneKeys, paneMouse,
      el('div', { className: 'cc-in-dfoot' }, cancel, saveBtn));
    filter.addEventListener('input', rows);
    cancel.addEventListener('click', () => dlg.close());
    saveBtn.addEventListener('click', () => {
      const name = nameIn.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, IP.LIMITS.name) || T('shell.input.my', { style: nameOf(draft) });
      const p = { ...draft, name, builtin: false, base: builtin ? draft.id : draft.base, labels: undefined };
      if (builtin) { const a = IP.addCustom(S, p); S = IP.pickStyle(a.state, reg, a.profile.id, Date.now()); }
      else S = { ...S, custom: S.custom.map((c) => (c.id === S.style ? { ...p, id: S.style } : c)) };
      save(); dlg.close(); render();
      status(T('shell.input.dlg.saved', { style: name }));
    });
    dlg.addEventListener('close', () => dlg.remove());
    rows(); checks();
    // opens over the Settings dialog (modal dialogs stack); Esc or Cancel goes back to it
    document.body.append(dlg);
    dlg.showModal();
    filter.focus();
  }

  // ---- the command palette (app-palette.js): each command with the key of the style in use ----
  function paletteItems() {
    // the app bar's own buttons (Help, Settings, the palette itself) are listed by the palette as the shell's
    // one button lookup per command (it was three: each is a search of the whole page, and Settings builds this list when it opens)
    return COMMANDS.map((c) => [c, target(c)]).filter(([c, b]) => !(c.optional && !b) && !b?.closest('.app-bar')).map(([c, b]) => {
      const w = why(c, b);
      const k = matcher?.keysOf(c.id)[0] || '';
      const place = IP.placeOf(prof, c.id);
      const where = place === '@bar' || place === '@quick' || !place ? '' : place.split('\u0000').map(tx).join(' › ');
      return { id: 'input:' + c.id, label: label(c.id), group: where || tx('input.grp.' + c.group), key: k ? IP.showSeq(k) : '', disabled: !!w, hint: w || '', run: () => run(c.id) };
    });
  }
  /** Is this toolbar element one the palette should leave to paletteItems() (a command's own button, or the bar)? */
  // FX.679: built once per task, not once per toolbar element (a gather asked it for every element: hundreds of thousands of lookups, about 1.5 s per Ctrl+K in CadCraft)
  let ownSet = null;
  const ownButtons = () => { if (!ownSet) { ownSet = new Set(COMMANDS.map(target).filter(Boolean)); queueMicrotask(() => { ownSet = null; }); } return ownSet; };
  function covers(node) { return bar.contains(node) || ownButtons().has(node); }

  render();
  // the toolbar's own content changes (an add-on adds a button, the DetailCraft hand-off appears): offer it
  if (toolbar) new MutationObserver((recs) => { if (prof.layout !== 'toolbar' && recs.some((r) => !bar.contains(r.target) && r.target !== bar)) render(); }).observe(toolbar, { childList: true });
  const api = {
    app: cfg.app, current: () => prof, setStyle, run, why: (id) => (byId.has(id) ? why(byId.get(id), target(byId.get(id))) : T('shell.input.why.nothere')), get state() { return S; }, styles: STYLES, commands: COMMANDS,
    keysOf: (id) => (matcher ? matcher.keysOf(id).map(IP.showSeq) : []), labelOf: (id) => (byId.has(id) ? label(id) : ''), paletteItems, covers, macros, setMacros,
    family: () => IP.familyOf(reg, S, S.style), useEverywhere, importText,
    // 0.6 DF.8 (app-settings.js "Reset the layout"): the style this app starts with; the person's own styles stay listed
    resetLayout() { if (HOLD) return; S = { ...IP.resetStyle(S, reg, sharedFamily(), Date.now()), collapsed: undefined }; peek = false; save(); render(); },
    ribbon: () => ({ on: UI06() && prof?.layout === 'ribbon', collapsed: !!S.collapsed, open: peek }),
    setRibbon,
    /** 0.7 RIBBON-COMPACT: an app registers the drawing of an inline ribbon control: fn({size, t, run, root}) → an element (or null). */
    registerControl(name, fn) { if (IP.CONTROL_RE.test(name) && typeof fn === 'function') { controls.set(name, fn); if (prof?.layout === 'ribbon') render(); return true; } return false; },
    controlNames: () => [...controls.keys()],
    /** 0.9 RH.1: a word typed at a layout's command line → the style's command for it (its `typed` words), run now. → { id, label } | null (unknown word). */
    typed(word) { const id = word ? IP.matchTyped(prof, word) || (LAB ? matchWord(word, api.words()) : null) : null; if (!id) return null; cmdMsg.textContent = label(id); last = id; run(id); return { id, label: label(id) }; },
    /** 0.10 BK.34 / BK.33: every command with its name in this style, the style's typed words and its keys (raw combos: 'W', 'W A', 'Ctrl+Z'). */
    words: () => COMMANDS.map((c) => ({ id: c.id, label: label(c.id), words: (prof?.typed && prof.typed[c.id]) || [], keys: matcher ? matcher.keysOf(c.id) : [] })),
    history: cmdHist,
    // MW.1412 (lab builds): CadCraft's Shortcuts window saves and reads the keys that type a command line through these
    ...(LAB ? { keyList: { save: () => saveKeys(true), read: () => pickKeys(true) } } : {}),
  };
  // 0.10 BK.33 (lab builds): what the tooltip engine says about a control that runs a command. Stage 1 = the command's name in this
  // style, its keys and its typed word; stage 2 = one line of description. Nothing is written per button: the name, keys and words
  // are the registry's and the style's; the description is the text key `input.desc.<id>` when the app has one, else the title the
  // app's own button for the command already carries (its key in brackets at the end taken off: stage 1 shows the key of THIS style).
  if (LAB) {
    const cmdOf = (n) => {
      const lay = n.getAttribute('data-ws-command') || n.getAttribute('data-tbx-tool'), id = lay || n.getAttribute('data-cmd');
      if (id && byId.has(id)) return byId.get(id);
      if (n.closest('[data-input-bar]')) return null;
      if (lay) { n = window.ccWorkspaceEngine?.sourceOf?.(id, n.getAttribute('data-tbx-tool') ? 'toolbox' : n.getAttribute('data-ws-block') || 'ribbon'); if (!n) return null; }   // a layout's button: the app's own control behind it
      return COMMANDS.find((c) => { try { return !!c.sel && n.matches(c.sel); } catch (e) { return false; } }) || null;
    };
    const describe = (n) => {
      const c = cmdOf(n);
      if (!c || !prof) return null;
      const name = label(c.id), raw = matcher ? matcher.keysOf(c.id) : [], keys = raw.map(IP.showSeq);
      const words = (prof.typed && prof.typed[c.id]) || [];
      const line = !!dockedField() || (!!prof.commandLine && H.commandLine !== 'own' && cmdInput.offsetParent !== null);
      const typed = words[0] || (line && !raw.some(keyLetters) && name.length <= 28 ? name.toUpperCase() : '');
      const own = target(c), off = !own || own.disabled || own.getAttribute('aria-disabled') === 'true';
      let desc = has('input.desc.' + c.id) ? T('input.desc.' + c.id) : (off ? '' : own.getAttribute('title') || own.getAttribute('data-bs-title') || '');
      const shown = new Set([...(c.defKeys || []), ...raw].flatMap((k) => [k, IP.showSeq(k)]));
      // a key in brackets at the end of the app's own title goes: stage 1 shows the keys of the style in use (and an old title may name a key that moved)
      desc = desc.replace(/\s*\(([^()]{1,24})\)\s*$/, (m, k) => (shown.has(k.trim()) || /^((Ctrl|Shift|Alt|Cmd)\+)*([A-Z0-9]|F\d{1,2}|Esc|Del|Delete|Enter|Space|Tab)$/.test(k.trim()) ? '' : m)).trim();
      if (desc.toLowerCase() === name.toLowerCase() || desc.toLowerCase() === tx(c.label).toLowerCase()) desc = '';
      return { id: c.id, name, keys, typed, desc };
    };
    const hook = () => { if (window.ccTooltips?.provide) { window.ccTooltips.provide(describe); return true; } return false; };
    if (!hook()) window.addEventListener('DOMContentLoaded', hook, { once: true });
    api.describe = describe;
  }
  window.ccInput = api;
  window.ccHost?.show?.();   // MW.1685
  window.dispatchEvent(new CustomEvent('cc-input-ready', { detail: { app: cfg.app } }));
  return api;
}

boot();
