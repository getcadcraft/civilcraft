/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-launch.js — the two "tools wait until asked for" blocks of the layout engine (app-workspace.js), used by the layouts that give
 * the drawing the window. Any layout may name them; nothing here knows an app or a layout id.
 *
 *   toolrail   one column of icons at a side of the drawing: one per tool set of the app (its ribbon tabs, else its toolbox groups).
 *              A set opens as a fly-out beside the rail; Esc, a click outside or choosing a tool closes it, a pin keeps it open.
 *              The lower end opens the layout's palettes (the `palettes` block: Properties, browser, the app's panel) as fly-outs,
 *              then Settings and Show all tools.
 *   toolwheel  no bars: one round button over the drawing opens a wheel. Inner ring = the tool sets, outer ring = the tools of the
 *              picked set (paged when they do not fit), the middle = command search, Undo, Redo and Show all tools. The layout's
 *              `palettes` block slides in while something is picked. The app's mark and the shell's four buttons stay in the corners.
 *
 * The buttons that run a tool are the engine's own (data-ws-command), so running, greying, the reason and the lit state are the same
 * as in every other layout. Words are shell strings (shell.launch.*).
 *
 * The first half is DOM-free (bin/test-launch-blocks.mjs); mountRail() and mountWheel() draw.
 */

// ---------------------------------------------------------------- DOM-free ----------------------------------------------------------------

/** Ribbon tabs → tool sets [{ id, label, groups: [{ label, tools }] }]: every tool of a tab once, splits and a group's "more" opened out.
 *  `built(id)` false leaves a tool out; a set with nothing left is left out. */
export function setsFromRibbon(tabs, built = () => true) {
  return (tabs || []).map((t) => {
    const seen = new Set();
    const groups = (t.groups || []).map((g) => {
      const ids = [...(g.large || []), ...(g.stacks || []).flat()].flatMap((id) => (g.splits && g.splits[id]) || [id]).concat(g.more || []);
      return { label: g.label || '', tools: ids.filter((id) => !seen.has(id) && built(id) && !!seen.add(id)) };
    }).filter((g) => g.tools.length);
    return { id: String(t.tab), label: t.label || String(t.tab), groups };
  }).filter((s) => s.groups.length);
}
/** The same from toolbox groups, for an app with no ribbon: each group is a set. */
export function setsFromToolbox(groups, built = () => true) {
  return (groups || []).map((g) => ({ id: String(g.id), label: g.label || String(g.id), groups: [{ label: '', tools: [...new Set([...(g.tools || []), ...(g.more || [])])].filter((id) => built(id)) }] }))
    .filter((s) => s.groups[0].tools.length);
}
export const toolsOf = (set) => (set ? set.groups.flatMap((g) => g.tools) : []);

/** The rail's fly-out: { open: name | null, pinned }. */
export function flyout(state, action, name = null) {
  const s = state || { open: null, pinned: false };
  if (action === 'toggle') return s.open === name ? { open: null, pinned: false } : { open: name, pinned: s.pinned };
  if (action === 'pin') return s.open ? { open: s.open, pinned: !s.pinned } : s;
  if (action === 'chose' || action === 'outside') return s.pinned ? s : { open: null, pinned: false };
  if (action === 'escape' || action === 'close') return { open: null, pinned: false };
  return s;
}

/** Arrow keys over `n` items: the next index, or -1 when the key is not one of them. cols > 1 = a grid (Up / Down move a row). */
export function step(i, n, key, cols = 1) {
  if (n < 1) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  const d = key === 'ArrowDown' ? cols : key === 'ArrowUp' ? -cols : cols > 1 && key === 'ArrowRight' ? 1 : cols > 1 && key === 'ArrowLeft' ? -1 : 0;
  if (!d) return -1;
  return (((i + d) % n) + n) % n;
}
/** The same round a ring: Right / Down go clockwise, Left / Up back (Up and Down are kept for changing rings by the wheel). */
export function around(i, n, key) {
  if (n < 1) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  const d = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  return d ? (((i + d) % n) + n) % n : -1;
}

/** Sizes of the wheel for a drawing area of w × h: the whole wheel, the two radii, the touch target (never under 44 px). */
export function wheelSize(w, h) {
  const size = Math.max(300, Math.min(560, Math.floor(Math.min(w, h))));
  const item = size >= 480 ? 60 : 44;
  const outer = Math.floor(size / 2 - item / 2 - 2), inner = outer - item - 6;
  return { size, item, outer, inner, fit: (r) => Math.max(4, Math.floor((2 * Math.PI * r) / (item + 4))) };
}
/** One page of a ring: when `list` does not fit in `cap` places, the last place turns to the next page. */
export function ringPage(list, cap, page) {
  if (list.length <= cap) return { items: list.slice(), pages: 1, page: 0 };
  const per = cap - 1, pages = Math.ceil(list.length / per), p = ((page % pages) + pages) % pages;
  return { items: list.slice(p * per, p * per + per), pages, page: p };
}
/** n places round a circle of radius r, the first at the top, clockwise. */
export function ring(n, r) {
  return Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n - Math.PI / 2; return { x: Math.round(r * Math.cos(a) * 100) / 100, y: Math.round(r * Math.sin(a) * 100) / 100 }; });
}

// ---------------------------------------------------------------- the blocks ----------------------------------------------------------------
/*
 * E = what the engine hands over:
 *   T, el, icon(bi) → node, tool(id) → the engine's button for a tool, sets() → tool sets, stage, region(place), main (the app's <main>)
 *   palettes() → { host, names: [..], label(n), show(n) } | null     other() → the app's other panel element | null
 *   selection() → ids      running() → true while a tool runs      settings()   search(text)   undo() / redo() / can(action)   showAll()
 *   brand() → node         shell() → { nodes, off }
 */

/** The panel that is out as a fly-out, placed beside `from` (the rail) and as high as the drawing. */
function placePanels(E, from) {
  const s = E.stage.getBoundingClientRect(), r = from ? from.getBoundingClientRect() : null;
  const right = from && r.left > s.left + s.width / 2;
  const b = document.body.style;
  b.setProperty('--ws-fly-t', Math.round(s.top) + 'px');
  b.setProperty('--ws-fly-h', Math.round(s.height) + 'px');
  b.setProperty('--ws-fly-x', Math.round(from ? (right ? window.innerWidth - r.left : r.right) : 0) + 'px');
}
/** Enter and Space on a focused button of ours press that button: an app that takes Enter for its own line (a CAD command line) must not get it. */
const ownPress = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('button')) e.stopPropagation(); };

const unplace = () => { for (const v of ['--ws-fly-t', '--ws-fly-h', '--ws-fly-x']) document.body.style.removeProperty(v); };

export function mountRail(E, o) {
  const { T, el } = E;
  const right = o.place === 'stage-right';
  const nav = el('nav', { className: 'ws-launch-rail ws-block', 'data-ws-blk': 'toolrail', 'aria-label': T('shell.launch.rail') });
  E.region(o.place).append(nav);
  const title = el('strong', { className: 'ws-fly-title' });
  const pin = el('button', { type: 'button', className: 'ws-fly-btn', 'data-launch-pin': '', 'aria-pressed': 'false', 'aria-label': T('shell.launch.pin'), title: T('shell.launch.pin') }, E.icon('bi-pin-angle'));
  const close = el('button', { type: 'button', className: 'ws-fly-btn', 'data-launch-close': '', 'aria-label': T('shell.launch.close'), title: T('shell.launch.close') }, E.icon('bi-x-lg'));
  const body = el('div', { className: 'ws-fly-body' });
  const fly = el('div', { className: 'ws-launch-fly ws-block' + (right ? ' ws-fly-right' : ''), role: 'group', hidden: true }, el('header', { className: 'ws-fly-head' }, title, pin, close), body);
  E.stage.append(fly);
  // the head of a palette fly-out sits in the panel itself (the panel is the app's own element, moved nowhere)
  const pinP = pin.cloneNode(true), closeP = close.cloneNode(true), titleP = el('strong', { className: 'ws-fly-title' });
  const panelHead = el('div', { className: 'ws-fly-head ws-launch-panel-head', 'data-ws-keep': '' }, titleP, pinP, closeP);
  let state = { open: null, pinned: false }, sig = '', drawn = '', panelEl = null;

  const buttons = () => [...nav.querySelectorAll('button:not([hidden])')];
  const flyTools = () => [...body.querySelectorAll('[data-ws-command]')];
  const names = () => {
    const P = E.palettes(), out = P ? P.names.map((n) => ({ key: 'pal:' + n, label: P.label(n), icon: n === 'properties' ? 'bi-sliders' : n === 'browser' ? 'bi-list-nested' : 'bi-layers' })) : [];
    if (E.other()) out.push({ key: 'other', label: T('shell.launch.more'), icon: 'bi-window-stack' });
    return out;
  };
  const railBtn = (key, label, icon, extra = {}) => el('button', { type: 'button', className: 'ws-launch-item', 'data-launch': key, 'aria-label': label, title: label, tabindex: -1, ...extra }, icon, el('span', {}, label));

  function draw() {
    const sets = E.sets(), pals = names();
    const next = JSON.stringify([sets.map((s) => [s.id, s.label, toolsOf(s)]), pals.map((p) => [p.key, p.label])]);
    if (next === sig) return;
    sig = next; drawn = '';
    const used = new Set();
    const setIcon = (s) => { const ids = toolsOf(s); let pick = null; for (const id of ids) { const n = E.glyph(id); if (!used.has(n.key)) { pick = n; break; } } pick = pick || E.glyph(ids[0]); used.add(pick.key); return pick.node; };
    const kept = nav.contains(document.activeElement) ? document.activeElement.dataset.launch : null;
    nav.replaceChildren(
      el('div', { className: 'ws-launch-sets' }, railBtn('file', T('shell.ws.file'), E.icon('bi-file-earmark'), { 'aria-haspopup': 'menu' }), sets.map((s) => railBtn('set:' + s.id, s.label, setIcon(s), { 'aria-expanded': 'false' }))),
      el('div', { className: 'ws-launch-low' }, pals.map((p) => railBtn(p.key, p.label, E.icon(p.icon), { 'aria-expanded': 'false' })),
        railBtn('settings', T('shell.ws.settings'), E.icon('bi-gear')), railBtn('all', T('shell.simple.all'), E.icon('bi-grid-3x3-gap'))));
    const first = (kept && nav.querySelector('[data-launch="' + CSS.escape(kept) + '"]')) || buttons()[0];
    if (first) { first.tabIndex = 0; if (kept) first.focus(); }
    show();
  }

  function setPanel(node, name) {
    if (panelEl && panelEl !== node) panelEl.classList.remove('ws-launch-open');
    panelEl = node;
    if (!node) { panelHead.remove(); return; }
    placePanels(E, nav);
    node.classList.add('ws-launch-open');
    titleP.textContent = name;
    if (node.firstChild !== panelHead) node.prepend(panelHead);
  }

  /** Draw what `state` says. */
  function show() {
    const key = state.open;
    for (const b of nav.querySelectorAll('[aria-expanded]')) b.setAttribute('aria-expanded', String(b.dataset.launch === key));
    for (const b of [pin, pinP]) { b.setAttribute('aria-pressed', String(state.pinned)); }
    document.body.classList.toggle('ws-launch-out', !!key);
    const set = key && key.startsWith('set:') ? E.sets().find((s) => 'set:' + s.id === key) : null;
    fly.hidden = !set;
    if (set) {
      const want = key + '|' + toolsOf(set).join(' ');
      if (want !== drawn) {
        drawn = want; title.textContent = set.label; fly.setAttribute('aria-label', set.label);
        body.replaceChildren(...set.groups.map((g) => el('section', { className: 'ws-fly-group', 'aria-label': g.label || set.label }, g.label ? el('h3', {}, g.label) : null,
          el('div', { className: 'ws-fly-grid' }, g.tools.map((id) => E.tool(id))))));
        body.scrollTop = 0;
        E.soon();
      }
    }
    if (key && key.startsWith('pal:')) {
      const P = E.palettes(), n = key.slice(4);
      if (P) { P.show(n); setPanel(P.host, P.label(n)); }
    } else if (key === 'other') setPanel(E.other(), T('shell.launch.more'));
    else setPanel(null);
    if (!key) unplace();
  }
  function go(action, name) { const was = state.open; state = flyout(state, action, name); if (state.open !== was) drawn = ''; show(); }

  const onClick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    // a button pressed with the pointer gives the focus back, so Enter goes on to the running tool (the app's own convention)
    if (e.detail > 0) b.blur();
    if (nav.contains(b)) {
      const key = b.dataset.launch;
      for (const x of buttons()) x.tabIndex = x === b ? 0 : -1;
      if (key === 'file') { go('close'); E.file(b); return; }
      if (key === 'settings') { go('close'); E.settings(); return; }
      if (key === 'all') { go('close'); E.showAll(); return; }
      go('toggle', key);
      return;
    }
    if (b.hasAttribute('data-launch-pin')) { go('pin'); return; }
    if (b.hasAttribute('data-launch-close')) { const k = state.open; go('close'); nav.querySelector('[data-launch="' + CSS.escape(k || '') + '"]')?.focus(); return; }
    // a tool picked from the fly-out: the engine runs it (its own click handler); the fly-out leaves unless pinned
    if (fly.contains(b) && b.dataset.wsCommand && b.getAttribute('aria-disabled') !== 'true') setTimeout(() => go('chose'), 0);
  };
  nav.addEventListener('click', onClick); fly.addEventListener('click', onClick); panelHead.addEventListener('click', onClick);

  const onKey = (e) => {
    const t = e.target;
    if (nav.contains(t) && t.matches('button')) {
      if (e.key === (right ? 'ArrowLeft' : 'ArrowRight') || e.key === 'Enter' || e.key === ' ') {
        const key = t.dataset.launch; if (!/^(set:|pal:|other$)/.test(key)) return;
        e.preventDefault(); e.stopPropagation();
        if (state.open !== key) go('toggle', key);
        else if (e.key === 'Enter' || e.key === ' ') { go('close'); return; }
        (fly.hidden ? panelEl?.querySelector('input, select, textarea, button, [tabindex]') : flyTools()[0])?.focus();
        return;
      }
      const all = buttons(), n = step(all.indexOf(t), all.length, e.key);
      if (n >= 0) { e.preventDefault(); e.stopPropagation(); for (const x of all) x.tabIndex = -1; all[n].tabIndex = 0; all[n].focus(); }
    } else if (body.contains(t) && t.matches('[data-ws-command]')) {
      const grid = t.parentElement, cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
      const all = flyTools(), n = step(all.indexOf(t), all.length, e.key, cols);
      if (n >= 0) { e.preventDefault(); e.stopPropagation(); all[n].focus(); }
    }
  };
  nav.addEventListener('keydown', onKey); fly.addEventListener('keydown', onKey);
  for (const n of [nav, fly, panelHead]) n.addEventListener('keydown', ownPress);

  const onDocKey = (e) => {
    if (e.key !== 'Escape' || !state.open || document.querySelector('dialog:modal')) return;
    const k = state.open, inside = nav.contains(document.activeElement) || fly.contains(document.activeElement) || !!panelEl?.contains(document.activeElement);
    e.preventDefault(); e.stopImmediatePropagation();
    go('escape');
    if (inside) nav.querySelector('[data-launch="' + CSS.escape(k) + '"]')?.focus();
  };
  const onAway = (e) => {
    if (!state.open || state.pinned) return;
    if (nav.contains(e.target) || fly.contains(e.target) || panelEl?.contains(e.target)) return;
    if (e.target.closest?.('dialog, .dropdown-menu, .popover, .shell-panel-menu, .ws-dialog')) return;   // a menu or dialog a palette opened
    go('outside');
  };
  const onResize = () => { if (state.open && panelEl) placePanels(E, nav); };
  window.addEventListener('keydown', onDocKey, true);
  document.addEventListener('pointerdown', onAway, true);
  window.addEventListener('resize', onResize);

  draw();
  return {
    el: nav,
    refresh() { draw(); if (state.open && panelEl) { placePanels(E, nav); if (panelEl.firstChild !== panelHead) panelEl.prepend(panelHead); } },
    state: () => ({ ...state }),
    destroy() {
      window.removeEventListener('keydown', onDocKey, true); document.removeEventListener('pointerdown', onAway, true); window.removeEventListener('resize', onResize);
      setPanel(null); unplace(); document.body.classList.remove('ws-launch-out');
      fly.remove(); nav.remove();
    },
  };
}

export function mountWheel(E, o) {
  const { T, el } = E;
  const at = o.at === 'left' || o.at === 'right' ? o.at : 'bottom';
  const button = el('button', { type: 'button', className: 'ws-wheel-btn ws-block ws-wheel-at-' + at, 'data-ws-blk': 'toolwheel', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    'aria-label': T('shell.launch.wheel.open'), title: T('shell.launch.wheel.open') }, E.icon('bi-grid-3x3-gap'));
  const brand = E.brand(); brand.classList.add('ws-launch-brand', 'ws-block');
  const sh = E.shell();
  const corner = el('div', { className: 'ws-launch-shell ws-block', role: 'toolbar', 'aria-label': T('shell.launch.shell') }, sh.nodes);
  // what the running tool asks for, and its own options (the engine moves the row in), only while one runs
  const hint = el('div', { className: 'ws-launch-hint ws-block', role: 'status', hidden: true }, el('strong', {}), el('span', { 'data-launch-hint-text': '' }), el('div', { className: 'ws-tool-options', 'data-ws-tool-options': '' }));
  const search = el('input', { type: 'text', className: 'field-cc ws-wheel-search', 'data-launch-search': '', autocomplete: 'off', placeholder: T('shell.launch.search'), 'aria-label': T('shell.launch.search') });
  const act = (key, label, icon) => el('button', { type: 'button', className: 'ws-wheel-act', 'data-launch-act': key, 'aria-label': label, title: label }, E.icon(icon));
  const acts = el('div', { className: 'ws-wheel-acts' }, act('undo', T('shell.launch.undo'), 'bi-arrow-counterclockwise'), act('redo', T('shell.launch.redo'), 'bi-arrow-clockwise'), act('all', T('shell.simple.all'), 'bi-layout-text-window'));
  const name = el('div', { className: 'ws-wheel-name', 'aria-live': 'polite' });
  const inner = el('div', { className: 'ws-wheel-ring ws-wheel-sets', role: 'group', 'aria-label': T('shell.launch.sets') });
  const outer = el('div', { className: 'ws-wheel-ring ws-wheel-tools', role: 'group', 'aria-label': T('shell.launch.tools') });
  const wheel = el('div', { className: 'ws-wheel', role: 'dialog', 'aria-label': T('shell.launch.wheel') }, inner, outer, el('div', { className: 'ws-wheel-mid' }, search, acts, name));
  const veil = el('div', { className: 'ws-wheel-veil ws-block', hidden: true }, wheel);
  E.stage.append(brand, corner, hint, veil, button);
  let picked = null, page = 0, open = false;

  const place = (node, p) => { node.style.setProperty('--x', p.x + 'px'); node.style.setProperty('--y', p.y + 'px'); };
  const items = (host) => [...host.querySelectorAll('button')];
  const roving = (host, on) => { const all = items(host); const i = Math.max(0, all.indexOf(on)); all.forEach((b, k) => { b.tabIndex = k === i ? 0 : -1; }); };

  function draw() {
    if (!open) return;
    const r = E.stage.getBoundingClientRect(), G = wheelSize(r.width - 8, r.height - 8);
    wheel.style.setProperty('--size', G.size + 'px'); wheel.style.setProperty('--item', G.item + 'px');
    wheel.classList.toggle('ws-wheel-small', G.item < 56);
    const sets = E.sets(), set = sets.find((s) => s.id === picked) || null;
    const used = new Set();
    const setBtns = sets.map((s) => { let pick = null; for (const id of toolsOf(s)) { const n = E.glyph(id); if (!used.has(n.key)) { pick = n; break; } } pick = pick || E.glyph(toolsOf(s)[0]); used.add(pick.key);
      return el('button', { type: 'button', className: 'ws-wheel-item', 'data-launch-set': s.id, 'aria-label': s.label, title: s.label, 'aria-pressed': String(s === set), 'aria-expanded': String(s === set) }, pick.node, el('span', {}, s.label)); });
    setBtns.push(el('button', { type: 'button', className: 'ws-wheel-item', 'data-launch-file': '', 'aria-haspopup': 'menu', 'aria-label': T('shell.ws.file'), title: T('shell.ws.file') }, E.icon('bi-file-earmark'), el('span', {}, T('shell.ws.file'))));
    // many sets on a small screen: the inner ring takes what fits on the outer radius as well, never smaller than a finger
    const radius = setBtns.length > G.fit(G.inner) ? (set ? G.inner : G.outer) : G.inner;
    ring(setBtns.length, radius).forEach((p, i) => place(setBtns[i], p));
    inner.replaceChildren(...setBtns);
    roving(inner, setBtns[Math.max(0, sets.indexOf(set))]);
    if (set) {
      const pg = ringPage(toolsOf(set), G.fit(G.outer), page); page = pg.page;
      const toolBtns = pg.items.map((id) => { const b = E.tool(id); b.classList.add('ws-wheel-item'); return b; });
      if (pg.pages > 1) toolBtns.push(el('button', { type: 'button', className: 'ws-wheel-item ws-wheel-next', 'data-launch-next': '', 'aria-label': T('shell.launch.next', { n: pg.page + 1, of: pg.pages }), title: T('shell.launch.next', { n: pg.page + 1, of: pg.pages }) },
        E.icon('bi-three-dots'), el('span', {}, (pg.page + 1) + '/' + pg.pages)));
      ring(toolBtns.length, G.outer).forEach((p, i) => place(toolBtns[i], p));
      outer.replaceChildren(...toolBtns);
      roving(outer, toolBtns[0]);
    } else outer.replaceChildren();
    name.textContent = set ? set.label : '';
    E.soon();
  }
  function setOpen(on, focus = true) {
    if (on === open) return;
    open = on; veil.hidden = !on; button.setAttribute('aria-expanded', String(on));
    button.setAttribute('aria-label', T(on ? 'shell.launch.wheel.close' : 'shell.launch.wheel.open')); button.title = button.getAttribute('aria-label');
    document.body.classList.toggle('ws-wheel-open', on);
    if (on) { search.value = ''; draw(); if (focus) items(inner).find((b) => b.tabIndex === 0)?.focus(); }
    else if (focus && (veil.contains(document.activeElement) || document.activeElement === document.body)) button.focus();
  }
  function pick(id, focusTools) {
    picked = id; page = 0; draw();
    if (focusTools) items(outer)[0]?.focus(); else inner.querySelector('[data-launch-set="' + CSS.escape(id) + '"]')?.focus();
  }

  button.addEventListener('click', () => setOpen(!open));
  for (const n of [button, veil, corner]) n.addEventListener('keydown', ownPress);
  veil.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) { if (e.target === veil || e.target === wheel) setOpen(false); return; }
    if (b.dataset.launchSet !== undefined) { pick(b.dataset.launchSet, e.detail === 0); return; }
    if (b.hasAttribute('data-launch-file')) { setOpen(false, false); E.file(button); return; }
    if (b.hasAttribute('data-launch-next')) { page++; draw(); items(outer)[0]?.focus(); return; }
    if (b.dataset.launchAct === 'all') { setOpen(false, false); E.showAll(); return; }
    if (b.dataset.launchAct) { E.action(b.dataset.launchAct); return; }   // Undo / Redo keep the wheel open
    if (b.dataset.wsCommand && b.getAttribute('aria-disabled') !== 'true') setTimeout(() => setOpen(false, false), 0);
  });
  // the middle: the first letter typed opens the command search with it (the same list Ctrl+K shows)
  const find = () => { const q = search.value; setOpen(false, false); E.search(q); };
  search.addEventListener('input', () => { if (search.value) find(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); find(); } });
  veil.addEventListener('keydown', (e) => {
    const t = e.target;
    if (inner.contains(t) || outer.contains(t)) {
      const host = inner.contains(t) ? inner : outer, all = items(host), n = around(all.indexOf(t), all.length, e.key);
      if (n >= 0) { e.preventDefault(); e.stopPropagation(); roving(host, all[n]); all[n].focus(); return; }
      if (host === inner && t.dataset.launchSet !== undefined && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp')) { e.preventDefault(); e.stopPropagation(); pick(t.dataset.launchSet, true); return; }
      if (host === outer && e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); inner.querySelector('[data-launch-set="' + CSS.escape(picked || '') + '"]')?.focus(); }
    }
  });
  const onDocKey = (e) => {
    if (e.key !== 'Escape' || !open || document.querySelector('dialog:modal')) return;
    e.preventDefault(); e.stopImmediatePropagation(); setOpen(false);
  };
  window.addEventListener('keydown', onDocKey, true);
  const onResize = () => { draw(); slide(); };
  window.addEventListener('resize', onResize);

  // ---- the palette that slides in while something is picked ----
  const closeP = el('button', { type: 'button', className: 'ws-fly-btn', 'data-launch-close': '', 'aria-label': T('shell.launch.close'), title: T('shell.launch.close') }, E.icon('bi-x-lg'));
  const titleP = el('strong', { className: 'ws-fly-title' });
  const panelHead = el('div', { className: 'ws-fly-head ws-launch-panel-head', 'data-ws-keep': '' }, titleP, closeP);
  let shownFor = '', dismissed = '', panelEl = null;
  closeP.addEventListener('click', () => { dismissed = shownFor; slide(); });
  panelHead.addEventListener('keydown', ownPress);
  function hidePanel() { if (panelEl) { panelEl.classList.remove('ws-launch-open'); panelEl = null; } panelHead.remove(); document.body.classList.remove('ws-launch-out'); unplace(); }
  function slide() {
    const P = E.palettes(), ids = E.selection(), sig = ids.join(' ');
    if (!sig) dismissed = '';
    if (!P || !P.names.length || !ids.length || sig === dismissed || E.running()) { hidePanel(); return; }
    shownFor = sig; panelEl = P.host; P.show(P.names[0]);
    placePanels(E, null);
    titleP.textContent = P.label(P.names[0]);
    panelEl.classList.add('ws-launch-open');
    document.body.classList.add('ws-launch-out');
    if (panelEl.firstChild !== panelHead) panelEl.prepend(panelHead);
  }

  return {
    el: button, hint,
    refresh(s, words) {
      const running = E.running();
      hint.hidden = !running;
      if (running) { hint.querySelector('strong').textContent = words?.title || s.toolLabel || ''; hint.querySelector('[data-launch-hint-text]').textContent = words?.text || ''; }
      document.body.classList.toggle('ws-tool-running', running);
      slide();
    },
    open: () => open,
    close: () => setOpen(false, false),
    destroy() {
      window.removeEventListener('keydown', onDocKey, true); window.removeEventListener('resize', onResize);
      hidePanel(); document.body.classList.remove('ws-wheel-open', 'ws-tool-running');
      sh.off(); for (const n of [button, brand, corner, hint, veil]) n.remove();
    },
  };
}
