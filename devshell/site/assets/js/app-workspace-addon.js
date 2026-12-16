/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-workspace-addon.js — what a CODE add-on may bring to the layout engine (VX.3, owner 2026-12-15): its own layout, the content of that
 * layout's `addon` blocks, its menus and menu entries, and its commands named in the layout file as `addon:<COMMAND>`. The add-on side is
 * api.workspace (assets/scripts/addons.js, shared by every app); this file is the engine's side, so no add-on reaches into the page.
 *
 * The two sides meet in ONE store on the page, window.ccWorkspaceCode (made by addons.js; read only here), and the event
 * 'cc-workspace-addons' (the same one a file-only add-on layout uses):
 *
 *   store.layouts   Map key → { key, addon, layout (the text), commands: { NAME: { label, icon, key } } }
 *   store.blocks    Map 'addon\u0000slot' → { render(el, ctx), destroy() }
 *   store.menus     [{ addon, id, label, after, items }]            items: { command | run, label, key? } | null (a line)
 *   store.items     [{ addon, menu, at, items }]                     entries added to a menu the layout has
 *   store.runners   Map addon → { has(name), run(name) }             the app's own "run this add-on's command"
 *
 *   codeLayouts(F)            the registered layouts read through the format (addon blocks allowed): like availableLayouts' other sources
 *   capsFor(caps, found)      resolveLayout's caps for a layout of an add-on: it may name that add-on's registered commands
 *   addonHost(E)              the engine's DOM side: mount(block) / unmount() / part(block) / refresh(state) / menus, and notes
 */
const SEP = '\u0000';
const store = () => globalThis.ccWorkspaceCode || null;
const read = new Map();   // layout text → importLayout result (the list is read many times a second while Settings is open)

/** The layouts code add-ons registered, read through the format: [{ key, source: 'addon', code: true, addon, commands, ok, layout, dropped, error }]. */
export function codeLayouts(F) {
  const s = store(), out = [];
  if (!s) return out;
  for (const l of s.layouts.values()) {
    let r = read.get(l.layout);
    if (!r) { r = F.importLayout(l.layout, { addon: true }); read.set(l.layout, r); if (read.size > 64) read.delete(read.keys().next().value); }
    out.push({ key: l.key, source: 'addon', code: true, addon: l.addon, commands: l.commands || {}, ...r });
  }
  return out;
}

/** resolveLayout's caps for one layout: a layout an add-on registered may name that add-on's own commands (`addon:NAME`) while the add-on has them; any other layout may not. */
export function capsFor(caps, found) {
  if (!found || !found.code) return caps;
  const s = store();
  return { ...caps, addonCommand: (name) => !!(s && s.runners.get(found.addon)?.has?.(String(name))) };
}

/** The add-on's id of a registered layout key, else null. */
export const addonOf = (key) => store()?.layouts.get(key)?.addon || null;

const pretty = (s) => { const w = String(s || '').toLowerCase().replace(/[-_]+/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };
const iconName = (v) => { const s = String(v || ''); return /^bi-[a-z0-9-]{1,60}$/.test(s) ? s : /^[a-z0-9][a-z0-9-]{0,59}$/.test(s) ? 'bi-' + s : ''; };

/**
 * E = { stage, region(place), el, icon(opts) (the engine's blockIcon), soon(), state(), A, cur() → { key, layout, notes } | null, say(text, bad) }.
 * Everything made here is taken away by unmount() (the engine calls it in leave()).
 */
export function addonHost(E) {
  const { el } = E;
  let parts = [];            // [{ b, slot, el, ctx, destroy, hooks: [] }]
  let virtual = new Map();   // 'addon:NAME' | 'addon-run:n' → command object the menu bar draws
  let cssOn = false;

  function css() {
    if (cssOn || document.getElementById('cc-app-workspace-addon-css')) { cssOn = true; return; }
    const l = document.createElement('link'); l.id = 'cc-app-workspace-addon-css'; l.rel = 'stylesheet';
    l.href = new URL('../css/app-workspace-addon.css', import.meta.url).href;   // relative, like app-block.css: a packed edition lives in a subfolder
    document.head.append(l); cssOn = true;
  }
  const mine = () => { const c = E.cur(); return c && addonOf(c.key) ? { key: c.key, addon: addonOf(c.key) } : null; };
  const log = (...a) => { try { console.warn('[workspace add-on]', ...a); } catch (e) { /* no console */ } };

  // ---------------------------------------------------------------- running a command of the add-on
  const run = (addon, name) => {
    const r = store()?.runners.get(addon);
    if (!r?.run) return null;
    try { const p = r.run(String(name)); return p && typeof p.then === 'function' ? p.catch((e) => log(e)) : p; } catch (e) { log(e); return null; }
  };
  const keyed = (id) => (id.startsWith('addon:') ? id.slice(6) : '');
  const infoOf = (name) => { const m = mine(); return (m && store().layouts.get(m.key)?.commands?.[name]) || {}; };

  /** `addon:NAME` as a registry-like command: { id, label, icon, group, virtual: true, key } (the menu bar, the tool lists and the toolbox read this shape). */
  function commandFor(id) {
    const name = keyed(id), i = infoOf(name);
    return { id, label: i.label || pretty(name), icon: iconName(i.icon) || 'bi-dot', group: 'addon', virtual: true, keyText: i.key || '', name };
  }

  // ---------------------------------------------------------------- the menu bar (app-workspace-vector.js asks)
  /** Every command object the menu bar may need for the layout in use: its `addon:` ids and the add-on's own menu entries. */
  function menuCommands() {
    const m = mine(), s = store();
    virtual = new Map();
    if (!m || !s) return [];
    for (const b of E.cur().layout.blocks || []) for (const menu of b.menus || []) for (const id of menu.items) if (id.startsWith('addon:')) virtual.set(id, commandFor(id));
    let n = 0;
    const entry = (it) => {
      if (!it) return null;
      if (typeof it.command === 'string') { const id = 'addon:' + it.command, base = commandFor(id); const c = { ...base, label: it.label || base.label, keyText: it.key || base.keyText }; if (it.icon) c.icon = iconName(it.icon) || c.icon; virtual.set(id + '#' + (n++), c); c.id = id; c.keyed = true; return c; }
      if (typeof it.run === 'function') { const id = 'addon-run:' + (n++); const c = { id, label: it.label || '', icon: iconName(it.icon) || 'bi-dot', group: 'addon', virtual: true, keyText: it.key || '', fn: it.run }; virtual.set(id, c); return c; }
      return null;
    };
    return { entry, menus: s.menus.filter((x) => x.addon === m.addon), items: s.items.filter((x) => x.addon === m.addon) };
  }

  /**
   * The menu bar's list ([{ id, label?, groups: [{ key, label, ids: [cmd] }] }]) with this add-on's menus and entries put in. Lines (null) start a new group
   * (the menu draws a rule between groups). Called by app-workspace-vector.js for every build of the bar, so a redraw never loses them.
   */
  function shapeMenuList(list) {
    const ctx = menuCommands();
    if (!ctx || !ctx.menus) return list;
    const out = list.map((m) => ({ ...m, groups: m.groups.slice() }));
    const groupsOf = (items, key) => {
      const gs = [[]];
      for (const it of items) { if (!it) { if (gs.at(-1).length) gs.push([]); continue; } const c = ctx.entry(it); if (c) gs.at(-1).push(c); }
      return gs.filter((g) => g.length).map((ids, i) => ({ key: key + i, label: '', ids }));
    };
    for (const it of ctx.items) {
      const at = out.find((m) => m.id === it.menu); if (!at) continue;
      const gs = groupsOf(it.items, 'addon-items-');
      at.groups = it.at === 'start' ? [...gs, ...at.groups] : [...at.groups, ...gs];
    }
    for (const mn of ctx.menus) {
      const gs = groupsOf(mn.items, 'addon-' + mn.id + '-');
      if (!gs.length) continue;
      const menu = { id: 'addon-' + mn.addon.replace(/[^a-z0-9]+/g, '-') + '-' + mn.id, label: mn.label, flat: true, groups: gs };
      const i = mn.after ? out.findIndex((m) => m.id === mn.after) : -1;
      if (i >= 0) { let at = i + 1; while (at < out.length && out[at].flat && out[at].id.startsWith('addon-')) at++; out.splice(at, 0, menu); }   // after its menu (several of ours keep their order)
      else { const h = out.findIndex((m) => m.id === 'help'); out.splice(h >= 0 ? h : out.length, 0, menu); }
    }
    return out;
  }
  /** A virtual command by the id its menu entry carries. */
  const lookup = (id) => virtual.get(id) || (id.startsWith('addon:') ? commandFor(id) : null);
  /** What a menu entry or a tool of `addon:NAME` does. */
  function runId(id) {
    const m = mine();
    if (id.startsWith('addon-run:')) { const c = virtual.get(id); if (typeof c?.fn === 'function') { try { return c.fn(); } catch (e) { log(e); } } return null; }
    if (m && id.startsWith('addon:')) return run(m.addon, keyed(id));
    return null;
  }

  // ---------------------------------------------------------------- blocks
  const partKey = (b) => (b.slot ? 'slot:' + b.slot : 'away:' + b.place);

  const toolId = (t) => String(t.id || t.command || t.label || '');
  /** The words on a tool's tooltip: its title (else its name) and, when it has one, its key: "Rectangle (M)". */
  const tipOf = (t) => { const label = String(t.label || t.command || ''), key = String(t.key || ''); let tip = String(t.title || label); if (key && !tip.includes('(' + key + ')')) tip += ' (' + key + ')'; return tip; };

  /** One tool button. `after()` (nested groups) hears it was used. `row` = a line of a fly-out: icon, name, key. */
  function toolButton(owner, t, after, row) {
    const label = String(t.label || t.command || ''), key = String(t.key || ''), b = el('button', { type: 'button', className: row ? 'ws-addon-row' : 'ws-addon-tool', title: tipOf(t), 'aria-label': label, 'aria-pressed': 'false' });
    if (typeof t.command === 'string') b.setAttribute('data-cmd', t.command);   // the app marks the running command's button pressed through this (CadCraft: cadcraft.js)
    if (key) b.setAttribute('aria-keyshortcuts', key);
    b.append(E.icon({ bi: iconName(t.icon) || 'bi-square', block: 'addon', cls: 'ws-icon-bi' }));
    if (row) { b.append(el('span', { className: 'ws-addon-name' }, label)); if (key) b.append(el('kbd', { className: 'ws-addon-key' }, key)); }
    b.addEventListener('click', () => {
      if (typeof t.command === 'string') run(owner, t.command);
      else if (typeof t.run === 'function') { try { t.run(); } catch (e) { log(e); } }
      if (after) after(t);
      E.soon();
    });
    if (typeof t.pressed === 'function') b.__pressed = t.pressed;
    return b;
  }

  /** Is this tool the one running now? `running` = the app's running command / tool name (state.tool). A pointer tool names itself `tool: 'id'` (the running name is tool:<add-on>:<id>). */
  function isRunning(owner, t, running) {
    if (typeof t.pressed === 'function' && safe(t.pressed)) return true;
    if (!running) return false;
    const r = running.toUpperCase();
    if (typeof t.command === 'string' && t.command.split(' ')[0].toUpperCase() === r) return true;
    if (typeof t.tool === 'string' && t.tool && (r === ('TOOL:' + owner + ':' + t.tool).toUpperCase() || r === t.tool.toUpperCase())) return true;
    return false;
  }

  /**
   * A nested group (VX.8, `{ id, label?, nested: true, note?, tools: [...] }`): ONE button that shows the tool used last with a small corner mark; the whole
   * group opens in a fly-out beside it on press-and-hold (about .4 s), right-click, or ArrowRight. The fly-out lists each tool as icon, name and key (`key`).
   * Arrow keys move in it, Enter / Space uses a tool (it becomes the button's), Escape or a click elsewhere closes it and puts focus back on the button.
   * The tool used last is remembered per add-on, layout and group (the add-on's own storage); the button also follows a tool that was started any other way
   * (menu, command line, a key: the app's running tool is read on every refresh; a tool names itself by `command`, `tool` or `pressed()`), and `setActive(id)` says it by hand.
   * The fly-out is fixed to the window next to the button (the column scrolls and clips), flows into two columns in a short window, and ends with the group's `note`.
   */
  function nestedTool(owner, g, tools, mem, note) {
    const wrap = el('div', { className: 'ws-addon-nest' }), fly = el('div', { className: 'ws-addon-fly', role: 'toolbar', 'aria-orientation': 'vertical' });
    if (g.label) fly.setAttribute('aria-label', String(g.label));
    fly.hidden = true;
    const saved = mem.get();
    let last = tools.find((t) => toolId(t) === saved) || tools[0], main = null, timer = 0, held = false, seen = '';
    const items = tools.map((t) => toolButton(owner, t, (u) => { choose(u); close(true); }, true));
    const rows = el('div', { className: 'ws-addon-rows' }); rows.append(...items); fly.append(rows);
    if (note) fly.append(el('p', { className: 'ws-addon-note' }, note));
    function choose(t) { last = t; mem.set(toolId(t)); showLast(); }
    function showLast() {
      const nb = toolButton(owner, last, () => {});   // draws the icon, label, key, data-cmd and pressed mark of the tool used last
      nb.classList.add('ws-addon-nest-main'); nb.setAttribute('data-group', String(g.id || '')); nb.setAttribute('data-cmds', tools.map((x) => x.command).filter((c) => typeof c === 'string').join(' ')); nb.setAttribute('aria-haspopup', 'true'); nb.setAttribute('aria-expanded', fly.hidden ? 'false' : 'true');
      if (main) main.replaceWith(nb);
      main = nb; wire(nb);
    }
    function place() {
      const r = main.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      fly.style.maxHeight = (vh - 8) + 'px';
      fly.style.setProperty('--ws-fly-rows', String(Math.max(3, Math.min(items.length, Math.floor((vh - 48 - (note ? 40 : 0)) / 33)))));   // a short window: the rows that fit, then the next column
      const fr = fly.getBoundingClientRect();
      fly.style.left = Math.max(4, Math.min(r.right + 3, vw - fr.width - 4)) + 'px';
      fly.style.top = Math.max(4, Math.min(r.top, vh - fr.height - 4)) + 'px';
    }
    function open() {
      if (!fly.hidden) return;
      fly.hidden = false; main.setAttribute('aria-expanded', 'true'); place();
      (items[tools.indexOf(last)] || items[0]).focus({ preventScroll: true });
      document.addEventListener('pointerdown', away, true); window.addEventListener('resize', away); window.addEventListener('scroll', follows, true);
    }
    function close(focus) {
      if (fly.hidden) return;
      fly.hidden = true; main?.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', away); window.removeEventListener('scroll', follows, true);
      if (focus) main?.focus();
    }
    function away(e) { if (e.type !== 'pointerdown' || !e.target || !wrap.contains(e.target)) close(); }
    function follows(e) { if (!fly.contains(e.target)) place(); }   // the column scrolled under the open fly-out: it stays beside its button
    function wire(b) {
      b.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; held = false; clearTimeout(timer); timer = setTimeout(() => { held = true; open(); }, 400); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(timer));
      b.addEventListener('click', (e) => { if (held) { held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);   // the press that opened the fly-out is not a use
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); open(); });
      b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); open(); } });
    }
    fly.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement);
      if (e.key === 'Escape' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (['ArrowUp', 'ArrowDown', 'ArrowRight'].includes(e.key) && i >= 0) { e.preventDefault(); e.stopPropagation(); items[(i + (e.key === 'ArrowUp' ? items.length - 1 : 1)) % items.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); items[e.key === 'Home' ? 0 : items.length - 1].focus(); }
      else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); e.stopPropagation(); items[i].click(); }   // the app's own Enter (repeat the last command) must not take it
      else if (e.key === 'Tab') close();
    });
    showLast(); wrap.append(main, fly);
    /** A tool started any other way: the button shows it (no run, no storage write unless it changed). */
    const follow = (state) => {
      const running = String(state?.tool || ''), sig = running + '|' + tools.map((t) => (typeof t.pressed === 'function' && safe(t.pressed) ? 1 : 0)).join('');
      if (sig === seen) return; seen = sig;
      const t = tools.find((x) => isRunning(owner, x, running));
      if (t && t !== last) choose(t);
    };
    return { el: wrap, follow, has: (id) => tools.some((t) => toolId(t) === id), use: (t) => items[tools.indexOf(t)]?.click(), set: (id) => { const t = tools.find((x) => toolId(x) === id); if (t && t !== last) choose(t); return !!t; }, active: () => toolId(last), close: () => close() };
  }

  /**
   * ctx.toolColumn(groups, { note }?) → the column's element, with `setActive(toolId)` → true when a nested group has that tool (its button shows it; nothing runs) and
   * `active(groupId)` → the id of the tool a nested group shows. `note` = one line of words under each fly-out (where the keys work).
   */
  function toolColumn(owner, ctx, groups, opts) {
    const nav = el('nav', { className: 'ws-addon-tools', role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': ctx.label || '' });
    if (!ctx.label) nav.removeAttribute('aria-label');
    const note = opts && typeof opts.note === 'string' ? opts.note : '', nests = new Map();
    const memory = (g, n) => {
      const k = 'tool:' + ctx.key + ':' + n, st = store()?.storages?.get(owner);
      return { get: () => { try { const v = st && st.get(k); return typeof v === 'string' ? v : null; } catch (e) { return null; } }, set: (v) => { try { st && st.set(k, v); } catch (e) { /* blocked */ } } };
    };
    let n = 0;
    const keyed = [];   // a tool's key, typed while the focus is in the column or a fly-out, uses the tool: [{ key, go() }]
    for (const g of Array.isArray(groups) ? groups : []) {
      const box = el('div', { className: 'ws-addon-group', role: 'group' });
      if (g.label) box.setAttribute('aria-label', String(g.label));
      const tools = (Array.isArray(g.tools) ? g.tools : []).filter((t) => t && typeof t === 'object');
      if (g.nested === true && tools.length > 1) { const gk = String(g.id || 'g' + (n++)), nt = nestedTool(owner, g, tools, memory(g, gk), typeof g.note === 'string' ? g.note : note); nests.set(gk, nt); for (const t of tools) if (t.key) keyed.push({ key: String(t.key).toLowerCase(), go: () => nt.use(t) }); box.append(nt.el); nav.append(box); continue; }   // VX.8: one button, the rest in a fly-out
      for (const t of tools) { const b = toolButton(owner, t); if (g.nested === true && g.id) b.setAttribute('data-group', String(g.id)); if (t.key) keyed.push({ key: String(t.key).toLowerCase(), go: () => b.click() }); box.append(b); }   // a nested group of one tool is one plain button, named by its group too
      if (g.id) box.setAttribute('data-group', String(g.id));
      if (box.children.length) nav.append(box);
    }
    nav.addEventListener('keydown', (e) => {   // one stop in the Tab order's worth of arrows: Up / Down move along the column
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      const all = [...nav.querySelectorAll('button:not(.ws-addon-fly button)')], i = all.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    });
    if (keyed.length) {
      const doc = document, onKey = (e) => {   // on the document, first: the app's own letter keys (the command line) must not take it
        if (!nav.isConnected) { doc.removeEventListener('keydown', onKey, true); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ' || !nav.contains(e.target)) return;
        const k = keyed.find((x) => x.key === e.key.toLowerCase());
        if (k) { e.preventDefault(); e.stopPropagation(); k.go(); }
      };
      doc.addEventListener('keydown', onKey, true);
    }
    if (nests.size) {
      ctx.onRefresh((state) => { for (const nt of nests.values()) nt.follow(state); });
      nav.setActive = (id) => { let found = false; for (const nt of nests.values()) if (nt.set(String(id))) found = true; return found; };
      nav.active = (gid) => { const nt = nests.get(String(gid)); return nt ? nt.active() : null; };
    } else { nav.setActive = () => false; nav.active = () => null; }
    ctx.el.append(nav);
    return nav;
  }

  /** Mount one `addon` block of the layout in use. Never throws: a block that cannot be filled is empty and noted. */
  function mount(b) {
    const m = mine(); css();
    const place = b.place, host = E.region(place);
    if (!host) return;
    if (b.away) { host.classList.add('ws-hide'); parts.push({ b, away: host, hooks: [] }); return; }   // the panel's own contents step aside (the engine's leave() clears every ws-hide)
    const box = el('div', { className: 'ws-addon ws-block ws-addon-' + place, 'data-ws-blk': 'addon', 'data-ws-slot': b.slot });
    if (b.label) { box.setAttribute('role', 'group'); box.setAttribute('aria-label', b.label); }
    host.append(box);
    const part = { b, slot: b.slot, el: box, hooks: [], destroy: null, filled: false };
    parts.push(part);
    fill(part, m);
  }
  function fill(part, m = mine()) {
    const s = store();
    const def = s && m ? s.blocks.get(m.addon + SEP + part.b.slot) : null;
    if (!def) { part.el.hidden = true; if (!part.noted) { part.noted = true; E.cur()?.notes?.push('addon.' + part.b.slot + ': nothing fills this slot'); } return; }
    part.el.hidden = false;
    const ctx = {
      el: part.el, key: m.key, addon: m.addon, slot: part.b.slot, place: part.b.place, label: part.b.label || '',
      run: (name) => run(m.addon, name),
      refresh: () => E.soon(),
      onRefresh: (fn) => { if (typeof fn === 'function') part.hooks.push(fn); },
      toolColumn: (groups, opts) => toolColumn(m.addon, ctx, groups, opts),
      controlBar: () => { const bar = el('div', { className: 'ws-addon-bar', role: 'toolbar' }); if (ctx.label) bar.setAttribute('aria-label', ctx.label); part.el.append(bar); return bar; },
    };
    part.ctx = ctx;
    try { part.destroy = def.destroy || null; def.render(part.el, ctx); part.filled = true; } catch (e) { log(m.addon + ': block ' + part.b.slot + ' failed to draw:', e); }
  }
  /** The element of a block of the layout, for the engine's ordering of each region by `order`. */
  const part = (b) => (parts.find((p) => p.b === b && p.el) || {}).el || null;

  function unmount() {
    for (const p of parts.splice(0)) {
      for (const h of p.hooks) p.hooks.splice(0);
      try { p.destroy?.(); } catch (e) { log('destroy failed:', e); }
      p.el?.setAttribute('data-addon-gone', ''); p.el?.remove();   // gone for good: the engine's homes stack must not put it back
    }
    virtual = new Map();
  }
  /** Engine refresh: pressed marks, the add-on's own onRefresh hooks (selection, document, tool), and a slot whose content arrived after the layout. */
  function refresh(state) {
    for (const p of parts) {
      if (!p.el) continue;
      if (!p.filled && !p.tried) { p.tried = true; }
      for (const h of p.hooks) { try { h(state); } catch (e) { log(e); } }
      const running = String(state?.tool || '').toUpperCase();
      for (const t of p.el.querySelectorAll('.ws-addon-tool, .ws-addon-row')) {
        const on = typeof t.__pressed === 'function' ? !!safe(t.__pressed) : !!t.dataset.cmd && !!running && t.dataset.cmd.split(' ')[0].toUpperCase() === running;
        if (on || t.getAttribute('aria-pressed') !== 'false') t.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
  }
  const safe = (fn) => { try { return fn(); } catch (e) { return false; } };
  /** The add-on registered content for a slot after the layout was mounted: fill the empty block. */
  function late() { for (const p of parts) if (p.el && !p.filled) { p.noted = false; fill(p); } }

  return { mount, unmount, part, refresh, late, shapeMenuList, lookup, runId, commandFor,
    commands: () => { menuCommands(); return [...virtual.values()]; }, mounted: () => parts.length > 0 };
}
