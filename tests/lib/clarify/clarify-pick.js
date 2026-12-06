/* SPDX-License-Identifier: Apache-2.0 */
/**
 * clarify-pick.js: "clarify selection" for PartCraft and ModelCraft (0.13 MW.12). Canonical copy in lib/clarify/;
 * tools/clarify/sync.mjs copies it, byte for byte, next to each app's other files.
 *
 * What it is: a pick helper for things that lie behind each other. A key (Shift+L) or a held click (press and keep still for half a
 * second) opens a list at the pointer of everything under it, front to back: faces, edges, corners, bodies, objects. While the list
 * is open the app makes the nearer things see-through and lights the row you are on, so a face hidden behind another can be seen and
 * chosen. Click a row, or move with Up / Down / Tab and press Enter; Esc closes without picking. This is the 3D cousin of CadCraft's
 * "List at the pointer" and works the same way.
 *
 * The app supplies the things that are its own:
 *   gather(clientX, clientY) -> [{ icon, label, detail? , ...anything the app needs }]  front to back (it asks the selection filter)
 *   show(item, nearer)       light `item`, make the items in front of it (`nearer`, front to back) see-through
 *   clear()                  put the view back as it was
 *   pick(item)               do what a click on that thing does
 *   canUse()                 false while something else owns the pointer (a tool waits for a click, a sketch is open ...)
 * Words come in through `t` (keys clarify.*). No dependency on either app.
 *
 *   const c = mountClarify({ root, t, gather, show, clear, pick, canUse });
 *   c.isOpen()   c.holding() (true from a held click opening the list until its button comes up: the app ignores that click)
 *   c.open(clientX, clientY)   c.close()   c.destroy()
 */

const CSS = `
.cl { position: absolute; z-index: 6; min-width: 14rem; max-width: 22rem; max-height: 60%; display: flex; flex-direction: column; font-size: .8125rem; color: var(--ink); background: var(--sheet-2, var(--sheet)); border: var(--pen-2, 2px) solid var(--ink); border-radius: var(--radius); box-shadow: 0 .25rem 1rem rgba(0, 0, 0, .25); }
.cl-head { padding: .3rem .55rem; font-weight: 700; border-bottom: var(--pen-1, 1px) solid var(--line); }
.cl-list { margin: 0; padding: .2rem; list-style: none; overflow-y: auto; }
.cl-row { display: flex; align-items: baseline; gap: .5rem; padding: .25rem .4rem; border-radius: var(--radius); cursor: pointer; }
.cl-row .bi { flex: none; }
.cl-row small { margin-inline-start: auto; padding-inline-start: .75rem; color: var(--ink-2, var(--ink)); white-space: nowrap; }
.cl-row:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); }
.cl-row[aria-selected="true"] { color: var(--on-action, #fff); background: var(--action); }
.cl-row[aria-selected="true"] small { color: inherit; }
.cl-foot { margin: 0; padding: .3rem .55rem; font-size: .75rem; color: var(--ink-2, var(--ink)); border-top: var(--pen-1, 1px) solid var(--line); }
`;

const HOLD_MS = 550, STILL_PX = 4;

export function mountClarify({ root, t, gather, show, clear, pick, canUse = () => true, holdMs = HOLD_MS }) {
  const doc = root.ownerDocument, win = doc.defaultView;
  if (!doc.getElementById('cl-style')) { const s = doc.createElement('style'); s.id = 'cl-style'; s.textContent = CSS; doc.head.append(s); }
  let box = null, items = [], cur = 0, last = null, timer = 0, downAt = null, held = false, swallow = false;

  const rows = () => (box ? [...box.querySelectorAll('[data-clarify-row]')] : []);
  function light() {
    rows().forEach((r, i) => { r.setAttribute('aria-selected', String(i === cur)); if (i === cur) { r.scrollIntoView?.({ block: 'nearest' }); box.querySelector('[role=listbox]').setAttribute('aria-activedescendant', r.id); } });
    if (items[cur]) show(items[cur], items.slice(0, cur));
  }
  function close() {
    if (!box) return false;
    win.removeEventListener('keydown', onKeyOpen, true);
    doc.removeEventListener('pointerdown', onAway, true);
    box.remove(); box = null; items = [];
    clear();
    return true;
  }
  function choose(i) {
    const it = items[i];
    if (!it) return;
    close();
    pick(it);
  }
  function open(clientX, clientY) {
    close();
    if (!canUse()) return false;
    items = gather(clientX, clientY) || [];
    const r = root.getBoundingClientRect();
    box = doc.createElement('div');
    box.className = 'cl'; box.dataset.clarify = '';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('clarify.heading'));
    const head = doc.createElement('div'); head.className = 'cl-head'; head.textContent = items.length ? t('clarify.heading_n', { n: items.length }) : t('clarify.heading');
    const ul = doc.createElement('ul'); ul.className = 'cl-list'; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', t('clarify.heading'));
    if (!items.length) { const li = doc.createElement('li'); li.className = 'cl-row'; li.textContent = t('clarify.none'); ul.append(li); }
    items.forEach((it, i) => {
      const li = doc.createElement('li'); li.className = 'cl-row'; li.id = 'cl-row-' + i; li.dataset.clarifyRow = String(i); li.setAttribute('role', 'option');
      const ic = doc.createElement('i'); ic.className = 'bi bi-' + (it.icon || 'square'); // i18n-ignore: icon class name, not words ic.setAttribute('aria-hidden', 'true');
      const tx = doc.createElement('span'); tx.textContent = it.label;
      li.append(ic, tx);
      if (it.detail) { const sm = doc.createElement('small'); sm.textContent = it.detail; li.append(sm); }
      li.addEventListener('pointermove', () => { if (cur !== i) { cur = i; light(); } });
      li.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); choose(i); });
      ul.append(li);
    });
    const foot = doc.createElement('p'); foot.className = 'cl-foot'; foot.textContent = t('clarify.keys');
    box.append(head, ul, foot);
    // a click on a row must not reach the view underneath
    for (const ev of ['pointerdown', 'pointerup', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation());
    root.append(box);
    const w = box.offsetWidth || 240, h = box.offsetHeight || 120;
    box.style.left = Math.max(4, Math.min(clientX - r.left + 8, r.width - w - 4)) + 'px';
    box.style.top = Math.max(4, Math.min(clientY - r.top + 8, r.height - h - 4)) + 'px';
    cur = 0;
    win.addEventListener('keydown', onKeyOpen, true);
    doc.addEventListener('pointerdown', onAway, true);
    if (items.length) light();
    return true;
  }
  const onAway = (e) => { if (box && !box.contains(e.target)) close(); };
  function onKeyOpen(e) {
    if (!box) return;
    const k = e.key, n = items.length;
    const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape') { eat(); close(); return; }
    if (k === 'Enter') { eat(); if (n) choose(cur); return; }
    if (k === 'ArrowDown' || (k === 'Tab' && !e.shiftKey)) { eat(); if (n) { cur = (cur + 1) % n; light(); } return; }
    if (k === 'ArrowUp' || (k === 'Tab' && e.shiftKey)) { eat(); if (n) { cur = (cur - 1 + n) % n; light(); } return; }
    if (e.code === 'KeyL' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { eat(); close(); }
  }

  // ---- the key: Shift+L at the last place the pointer was over the view
  const inView = (e) => { const tg = e.target; return tg && tg !== root && root.contains(tg) && (tg.tagName === 'CANVAS'); };
  const onKey = (e) => {
    if (box || e.code !== 'KeyL' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' && tg.type !== 'checkbox' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)) return;
    if (doc.querySelector('dialog[open]') || !last || !canUse()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    open(last.x, last.y);
  };
  // ---- the held click: press and keep still
  const onDown = (e) => {
    if (e.button !== 0 || e.pointerType === 'touch' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !inView(e)) return;
    downAt = { x: e.clientX, y: e.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; if (downAt && canUse() && open(downAt.x, downAt.y)) held = true; }, holdMs);
  };
  const onMove = (e) => {
    if (inView(e)) last = { x: e.clientX, y: e.clientY };
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > STILL_PX) { clearTimeout(timer); timer = 0; downAt = null; }
  };
  const onUp = () => {
    clearTimeout(timer); timer = 0; downAt = null;
    if (held) { held = false; swallow = true; setTimeout(() => { swallow = false; }, 0); }   // the app sees this button come up as a click: it asks holding() and ignores it
  };
  root.addEventListener('pointerdown', onDown, true);
  root.addEventListener('pointermove', onMove, true);
  win.addEventListener('pointerup', onUp, true);
  win.addEventListener('pointercancel', onUp, true);
  win.addEventListener('keydown', onKey, true);
  return {
    open, close, isOpen: () => !!box, holding: () => held || swallow, count: () => items.length,
    destroy() { close(); clearTimeout(timer); root.removeEventListener('pointerdown', onDown, true); root.removeEventListener('pointermove', onMove, true); win.removeEventListener('pointerup', onUp, true); win.removeEventListener('pointercancel', onUp, true); win.removeEventListener('keydown', onKey, true); },
  };
}
