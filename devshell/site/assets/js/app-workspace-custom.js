/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-workspace-custom.js (0.15 MW.496) — hide and reorder the buttons an app ships, for the person, on this computer.
 *
 * This is the person's own act on top of whatever layout is in use: the app's SHIPPED defaults, the layout files and the layout editor's
 * own layouts are never changed. What is kept is a short list per layout (the menu style), per group: the ids of hidden buttons and a
 * stored order. A button that is hidden is only not drawn: its command still runs from the command line, its keys and the menus.
 *   - a button the update brings (not in the stored order) stays in its shipped place; an id the store knows but the page does not is
 *     kept (an add-on may come back);
 *   - Customize the toolbar (right-click the bar): an eye on every button, drag inside its group, H hides or shows the focused button,
 *     Alt+Left / Alt+Right move it, Reset this group, Reset the whole toolbar, Done. Hidden buttons stay visible, dimmed, while it is on,
 *     so there is always a way back.
 * Pure part (no DOM, tested by tools/cadcraft-test/toolbar-custom-test.mjs): cleanStore, orderIds, hiddenSet, toggleHidden, moveBefore, moveBy,
 * resetGroup, resetAll, isEmpty. Then customizer(E) draws it. Saved under `cc-ws-custom:<app>` (the person's settings, not the drawing).
 *
 *   store = { [layoutKey]: { [groupKey]: { hidden: [id…], order: [id…] } } }
 */

const SAFE = /^[A-Za-z0-9:_.\-+]{1,80}$/;
const LIMIT = { layouts: 40, groups: 80, ids: 200 };

/** A store from storage (untrusted): bad entries are left out, lists are held to their limits and keep unique, plain ids. */
export function cleanStore(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const ids = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && SAFE.test(x)))].slice(0, LIMIT.ids);
  for (const lk of Object.keys(raw).slice(0, LIMIT.layouts)) {
    if (!SAFE.test(lk) && !/^file:[\w\-.]{1,60}$/.test(lk)) continue;
    const gs = raw[lk];
    if (!gs || typeof gs !== 'object') continue;
    const g2 = {};
    for (const gk of Object.keys(gs).slice(0, LIMIT.groups)) {
      if (typeof gk !== 'string' || gk.length > 120) continue;
      const hidden = ids(gs[gk]?.hidden), order = ids(gs[gk]?.order);
      if (hidden.length || order.length) g2[gk] = { hidden, order };
    }
    if (Object.keys(g2).length) out[lk] = g2;
  }
  return out;
}
export const isEmpty = (store) => !Object.keys(store || {}).length;

/**
 * The buttons of a group in the order to draw them. `shipped` = the ids as the app ships them; `order` = the stored order.
 * The ones the store lists take the places the listed ones have in the shipped order, in the stored order; every other button stays in
 * its shipped place (so a button an update brings appears where it always would). Ids not in `shipped` are ignored (kept in the store).
 */
export function orderIds(shipped, order) {
  const have = new Set(shipped), listed = [...new Set((order || []).filter((x) => have.has(x)))];
  const set = new Set(listed), queue = listed.slice();
  return shipped.map((id) => (set.has(id) ? queue.shift() : id));
}
export const hiddenSet = (entry) => new Set((entry && entry.hidden) || []);

const slot = (store, layout, group) => ((store[layout] ||= {})[group] ||= { hidden: [], order: [] });
function tidy(store, layout, group) {
  const g = store[layout]?.[group];
  if (g && !g.hidden.length && !g.order.length) delete store[layout][group];
  if (store[layout] && !Object.keys(store[layout]).length) delete store[layout];
}
/** Hide a button, or show it again (`on` forces). Returns true when it is hidden now. */
export function toggleHidden(store, layout, group, id, on) {
  const s = slot(store, layout, group), i = s.hidden.indexOf(id), hide = on === undefined ? i < 0 : !!on;
  if (hide && i < 0) s.hidden.push(id); else if (!hide && i >= 0) s.hidden.splice(i, 1);
  tidy(store, layout, group);
  return hide;
}
/** Put `id` before `beforeId` (null = at the end) among the group's buttons; `shipped` = their ids as shipped. Stores the whole order. */
export function moveBefore(store, layout, group, shipped, id, beforeId) {
  const s = slot(store, layout, group), cur = orderIds(shipped, s.order).filter((x) => x !== id);
  if (!shipped.includes(id)) return false;
  const at = beforeId === null || beforeId === undefined ? cur.length : cur.indexOf(beforeId);
  if (at < 0) return false;
  cur.splice(at, 0, id);
  const unchanged = cur.every((x, i) => x === shipped[i]);
  s.order = unchanged ? [] : cur;
  tidy(store, layout, group);
  return true;
}
/** Move one place earlier (-1) or later (+1). */
export function moveBy(store, layout, group, shipped, id, by) {
  const cur = orderIds(shipped, store[layout]?.[group]?.order), i = cur.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= cur.length) return false;
  const t = cur.slice(); t.splice(i, 1); t.splice(j, 0, id);
  const s = slot(store, layout, group);
  s.order = t.every((x, k) => x === shipped[k]) ? [] : t;
  tidy(store, layout, group);
  return true;
}
export function resetGroup(store, layout, group) { if (store[layout]) { delete store[layout][group]; tidy(store, layout, group); } }
export function resetAll(store) { for (const k of Object.keys(store)) delete store[k]; }

// ------------------------------------------------------------------------------------------------------------------------------- the page
const TOOL = '.ws-tool[data-ws-command], .tbx-tool[data-tbx-tool]';
const GROUP = '[data-ws-group], [data-tbx-group], [data-tr-group]';
const idOf = (u) => { const b = u.matches(TOOL) ? u : u.querySelector(TOOL); return b ? (b.dataset.wsCommand || b.dataset.tbxTool) : ''; };
const EYE = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M8 3C4.5 3 2 6 1 8c1 2 3.5 5 7 5s6-3 7-5c-1-2-3.500-5-7-5z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M8 3C4.5 3 2 6 1 8c1 2 3.5 5 7 5s6-3 7-5c-1-2-3.500-5-7-5z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 14L14 2" stroke="currentColor" stroke-width="1.6"/></svg>';

/**
 * customizer(E) — E = { el, say, current() → { key } | null, root, openMenu?, word(key, fallback), app (slug) }. Starts watching the page at once:
 * what the person hid or ordered is applied to every bar the shell draws (a layout change, a rebuild) and nothing is drawn when the store is empty.
 * → { start(), customize(on?), isOn(), resetAll(), resetGroup(), hasAny(), menuItems(), store() }
 */
export function customizer(E) {
  const doc = () => E.root.ownerDocument, win = () => doc().defaultView;
  const KEY = 'cc-ws-custom:' + (E.app || (doc().querySelector('[data-app]')?.getAttribute('data-app')) || 'app');
  const word = E.word || ((k, fb) => fb);
  let store = {}, on = false, bar = null, focusGroup = null, timer = 0, applying = false, mo = null, drag = null;
  const load = () => { try { store = cleanStore(JSON.parse(win().localStorage.getItem(KEY) || '{}')); } catch (e) { store = {}; } };
  const save = () => { try { if (isEmpty(store)) win().localStorage.removeItem(KEY); else win().localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* this page only */ } };
  const layoutKey = () => E.current()?.key || null;
  const groupKey = (g) => {
    const kind = g.dataset.wsGroup !== undefined ? (g.closest('[data-ws-blk]')?.dataset.wsBlk || 'ribbon') : g.dataset.tbxGroup !== undefined ? 'toolbox' : 'toolrows';
    const gid = g.dataset.wsGroup ?? g.dataset.tbxGroup ?? g.dataset.trGroup, tab = g.closest('.ws-ribbon')?.dataset.wsTabId || '';
    return kind + '/' + tab + '/' + gid;
  };
  const groups = () => [...E.root.ownerDocument.querySelectorAll(GROUP)].filter((g) => g.querySelector(TOOL));
  /** What moves and hides: the direct children of the group's tool row that hold a tool: a button, or a split button with its flyout as one. */
  const box = (g) => g.querySelector(':scope > .ws-group-tools') || g;
  const tools = (g) => [...box(g).children].filter((u) => u.matches(TOOL) || u.querySelector(TOOL));
  const mainOf = (u) => (u.matches(TOOL) ? u : u.querySelector(TOOL));
  const unitOf = (b) => { const g = b.closest(GROUP); if (!g) return null; const bx = box(g); let n = b; while (n && n.parentElement !== bx) n = n.parentElement; return n && n !== doc().body ? n : null; };
  /** Stamp every button with its shipped place the first time it is seen (a rebuild makes new buttons, drawn in shipped order). A button that
   *  arrives later, in the middle of a group already stamped, takes a place between its neighbors, so it stays where the app put it. */
  const stamp = (g) => {
    const list = tools(g), v = list.map((b) => (b.dataset.wsShip === undefined ? null : Number(b.dataset.wsShip)));
    for (let i = 0; i < list.length; i++) {
      if (v[i] !== null) continue;
      let p = null, q = null;
      for (let k = i - 1; k >= 0 && p === null; k--) p = v[k];
      for (let k = i + 1; k < list.length && q === null; k++) q = v[k];
      v[i] = p !== null && q !== null ? (p + q) / 2 : p !== null ? p + 1 : q !== null ? q - 1 : i;
      list[i].dataset.wsShip = String(v[i]);
    }
    return list;
  };
  const shippedOf = (g) => tools(g).slice().sort((a, b) => Number(a.dataset.wsShip) - Number(b.dataset.wsShip)).map(idOf);

  function placeInOrder(g, ids) {
    const list = tools(g), byId = new Map(list.map((b) => [idOf(b), b]));
    const now = list.map(idOf);
    if (ids.length === now.length && ids.every((x, i) => x === now[i])) return;
    const marks = list.map((b) => { const m = doc().createComment(''); b.replaceWith(m); return m; });
    ids.forEach((id, i) => marks[i].replaceWith(byId.get(id)));
  }
  function apply() {
    if (applying) return;
    applying = true; mo?.disconnect();
    try {
      const lk = layoutKey();
      for (const g of groups()) {
        stamp(g);
        const entry = lk ? store[lk]?.[groupKey(g)] : null, hid = hiddenSet(entry), ship = shippedOf(g);
        placeInOrder(g, orderIds(ship, entry?.order));
        for (const b of tools(g)) { if (hid.has(idOf(b))) b.setAttribute('data-ws-cust', 'off'); else b.removeAttribute('data-ws-cust'); }
      }
      if (on) decorate();
    } finally { applying = false; observe(); }
  }
  const soon = () => { clearTimeout(timer); timer = setTimeout(apply, 60); };
  function observe() {
    if (!mo) mo = new (win().MutationObserver)((muts) => { if (!applying && muts.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.(TOOL + ', ' + GROUP) || n.querySelector?.(TOOL))))) soon(); });
    mo.observe(E.root.ownerDocument.body, { childList: true, subtree: true });
  }

  // ---- the mode
  function decorate() {
    for (const g of groups()) for (const u of tools(g)) {
      u.draggable = true;
      const main = mainOf(u);
      let eye = main.querySelector(':scope > .ws-cust-eye');
      const off = u.getAttribute('data-ws-cust') === 'off';
      if (!eye) { eye = E.el('span', { className: 'ws-cust-eye', 'data-ws-eye': '', role: 'button', tabindex: '-1' }); main.append(eye); }
      eye.innerHTML = off ? EYE_OFF : EYE;
      const label = word(off ? 'shell.ws.cust.show' : 'shell.ws.cust.hide', off ? 'Show this button' : 'Hide this button');
      eye.setAttribute('aria-label', label); eye.title = label;
    }
  }
  function undecorate() { for (const e of doc().querySelectorAll('.ws-cust-eye')) e.remove(); for (const g of groups()) for (const u of tools(g)) u.removeAttribute('draggable'); }
  const find = (b) => { const u = b ? unitOf(b) : null, g = u?.closest(GROUP); return g ? { g, u, gk: groupKey(g), lk: layoutKey(), id: idOf(u) } : null; };
  function changed(focus) {
    save(); apply(); syncBar();
    if (focus) { for (const g of groups()) if (groupKey(g) === focus.gk) { const u = tools(g).find((x) => idOf(x) === focus.id); if (u) mainOf(u).focus(); } }
  }
  function hideToggle(b) {
    const f = find(b); if (!f || !f.lk) return;
    const hidden = toggleHidden(store, f.lk, f.gk, f.id);
    focusGroup = f.gk; changed(f);
    E.say(word(hidden ? 'shell.ws.cust.hidden' : 'shell.ws.cust.shown', hidden ? 'Hidden. Its command still works from the command line, its keys and the menus.' : 'Shown again.'));
  }
  function moveTool(b, by) {
    const f = find(b); if (!f || !f.lk) return;
    if (moveBy(store, f.lk, f.gk, shippedOf(f.g), f.id, by)) { focusGroup = f.gk; changed(f); }
  }
  function dropOn(b, target, after) {
    const f = find(b), t = find(target); if (!f || !t || f.gk !== t.gk || f.id === t.id || !f.lk) return;
    const cur = orderIds(shippedOf(f.g), store[f.lk]?.[f.gk]?.order), i = cur.indexOf(t.id), before = after ? cur[i + 1] ?? null : t.id;
    if (moveBefore(store, f.lk, f.gk, shippedOf(f.g), f.id, before === f.id ? cur[i + 2] ?? null : before)) { focusGroup = f.gk; changed(f); }
  }
  const onClick = (e) => {
    if (!on) return;
    const eye = e.target.closest?.('.ws-cust-eye'), b = e.target.closest?.(TOOL);
    if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    focusGroup = find(b)?.gk || focusGroup; syncBar();
    if (eye) hideToggle(b);
  };
  const onKey = (e) => {
    if (!on) return;
    const b = e.target.closest?.(TOOL); if (!b) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'h' || e.key === 'H')) { e.preventDefault(); e.stopPropagation(); hideToggle(b); return; }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); e.stopPropagation(); moveTool(b, (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1);
    }
  };
  const onDragStart = (e) => { const u = e.target.closest?.(GROUP) ? unitOf(e.target) : null; if (!on || !u || !u.querySelector?.(TOOL) && !u.matches(TOOL)) return; drag = u; try { e.dataTransfer.setData('text/plain', idOf(u)); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* none */ } };
  const onDragOver = (e) => { if (!on || !drag) return; const t = e.target.closest?.(GROUP) ? unitOf(e.target) : null; if (t && t !== drag && t.parentElement === drag.parentElement) { e.preventDefault(); t.classList.add('ws-cust-over'); } };
  const onDragLeave = (e) => { (e.target.closest?.(GROUP) ? unitOf(e.target) : null)?.classList.remove('ws-cust-over'); };
  const onDrop = (e) => {
    if (!on || !drag) return;
    const t = e.target.closest?.(GROUP) ? unitOf(e.target) : null; for (const x of doc().querySelectorAll('.ws-cust-over')) x.classList.remove('ws-cust-over');
    if (!t || t === drag || t.parentElement !== drag.parentElement) { drag = null; return; }
    e.preventDefault();
    const list = tools(t.closest(GROUP)), after = list.indexOf(drag) < list.indexOf(t) && list.indexOf(drag) >= 0;
    const d = drag; drag = null; dropOn(d, t, after);
  };
  const onDragEnd = () => { drag = null; for (const x of doc().querySelectorAll('.ws-cust-over')) x.classList.remove('ws-cust-over'); };

  function syncBar() {
    if (!bar) return;
    const g = focusGroup ? groups().find((x) => groupKey(x) === focusGroup) : null, name = g?.getAttribute('aria-label') || '';
    const r = bar.querySelector('[data-ws-cust-resetgroup]'); r.disabled = !g || !store[layoutKey()]?.[focusGroup];
    r.textContent = word('shell.ws.cust.resetgroup', 'Reset this group') + (name ? ' (' + name + ')' : '');
    bar.querySelector('[data-ws-cust-resetall]').disabled = !store[layoutKey()];
  }
  function customize(want = !on) {
    if (want === on) return on;
    const d = doc();
    if (!want) { on = false; bar?.remove(); bar = null; d.body.classList.remove('ws-customizing'); undecorate(); apply(); return false; }
    if (!layoutKey()) return false;
    on = true; d.body.classList.add('ws-customizing');
    const btn = (key, fb, attr) => E.el('button', { type: 'button', [attr]: '' }, word(key, fb));
    bar = E.el('div', { className: 'ws-arr-bar ws-cust-bar', role: 'toolbar', 'aria-label': word('shell.ws.cust.bar', 'Customize the toolbar') },
      E.el('span', {}, word('shell.ws.cust.hint', 'Click the eye to hide or show a button, drag a button to a new place in its group, or focus one and press H to hide it, Alt with the arrow keys to move it.')),
      btn('shell.ws.cust.resetgroup', 'Reset this group', 'data-ws-cust-resetgroup'), btn('shell.ws.cust.resetall', 'Reset the whole toolbar', 'data-ws-cust-resetall'), btn('shell.ws.cust.done', 'Done', 'data-ws-cust-done'));
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-ws-cust-done')) customize(false);
      else if (b.hasAttribute('data-ws-cust-resetgroup')) resetGroupNow();
      else if (b.hasAttribute('data-ws-cust-resetall')) resetAllNow();
    });
    d.body.append(bar);
    apply(); syncBar();
    return true;
  }
  function resetGroupNow() { const lk = layoutKey(); if (!lk || !focusGroup) return; resetGroup(store, lk, focusGroup); save(); apply(); syncBar(); E.say(word('shell.ws.cust.group.done', 'The group is as the app ships it.')); }
  function resetAllNow() { resetAll(store); save(); apply(); syncBar(); E.say(word('shell.ws.cust.all.done', 'The whole toolbar is as the app ships it.')); }

  function start() {
    load();
    const d = doc();
    d.addEventListener('click', onClick, true); d.addEventListener('keydown', onKey, true);
    d.addEventListener('dragstart', onDragStart, true); d.addEventListener('dragover', onDragOver, true); d.addEventListener('dragleave', onDragLeave, true); d.addEventListener('drop', onDrop, true); d.addEventListener('dragend', onDragEnd, true);
    win().addEventListener('storage', (e) => { if (e.key === KEY) { load(); apply(); } });
    observe(); soon();
  }
  const menuItems = () => [
    [word('shell.ws.cust.menu', 'Customize the toolbar'), () => customize(true)],
    ...(store && Object.keys(store).length ? [[word('shell.ws.cust.resetall', 'Reset the whole toolbar'), () => resetAllNow()]] : []),
  ];
  return { start, customize, isOn: () => on, resetAll: resetAllNow, resetGroup: resetGroupNow, hasAny: () => !isEmpty(store), menuItems, store: () => store, apply };
}
