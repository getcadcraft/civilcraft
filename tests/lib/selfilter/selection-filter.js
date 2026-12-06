/* SPDX-License-Identifier: Apache-2.0 */
/**
 * selection-filter.js: the selection filter shared by PartCraft and ModelCraft (0.13 MW.10). Canonical copy in lib/selfilter/;
 * tools/selfilter/sync.mjs copies it, byte for byte, next to each app's other files.
 *
 * What it is: a set of kinds the pointer may pick (PartCraft: faces, edges, points, bodies, sketch items; ModelCraft: faces,
 * edges, vertices, objects). Empty set = the filter is off and everything is picked, as before. The app asks `f.allows(kind)`
 * while it picks (hover and click ask the same thing), so what lights up under the pointer is what a click takes.
 *
 *   const f = createSelFilter(['faces', 'edges', 'points']);
 *   f.allows('faces')     true while off; while on, only for the kinds that are on
 *   f.set(['edges']) / f.toggle('faces') / f.cycle(1) / f.clear()      each calls the subscribers when something changed
 *   f.cycle: off → first kind → next kind … → last kind → off (one kind at a time: the key's job)
 *
 * The control (mountSelFilter): a button on the stage, "Select: All" while off and "Select: Edges only" (filled, with an outline
 * round the view) while on, a menu with one check box per kind, and the keys Shift+F (next kind, around to All) and
 * Shift+Alt+F (all again). One design, the same in both apps; the words come in through `t` (keys selfilter.*).
 */

/** A filter over `kinds` (ids). Never persisted: a filter left on in a later session would look like a broken selection. */
export function createSelFilter(kinds) {
  const on = new Set();
  const subs = new Set();
  const f = {
    kinds: [...kinds],
    get active() { return [...on]; },
    isOn: () => on.size > 0,
    allows: (k) => on.size === 0 || on.has(k),
    has: (k) => on.has(k),
    set(list) {
      const next = new Set((list || []).filter((k) => f.kinds.includes(k)));
      if (next.size === on.size && [...next].every((k) => on.has(k))) return false;
      on.clear(); for (const k of next) on.add(k);
      for (const fn of subs) fn(f);
      return true;
    },
    toggle(k) { const l = new Set(on); if (l.has(k)) l.delete(k); else if (f.kinds.includes(k)) l.add(k); return f.set([...l]); },
    clear() { return f.set([]); },
    /** off → kind 1 → kind 2 … → last kind → off (dir -1 goes the other way). From several kinds on (the menu), a step lands on the first (or last) kind alone. */
    cycle(dir = 1) {
      const n = f.kinds.length;
      const idx = on.size === 1 ? f.kinds.indexOf([...on][0]) + dir : dir > 0 ? 0 : n - 1;
      return idx < 0 || idx >= n ? f.clear() : f.set([f.kinds[idx]]);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  return f;
}

const CSS = `
.sf { position: absolute; z-index: 4; top: .5rem; left: .5rem; display: flex; flex-direction: column; align-items: flex-start; gap: .25rem; font-size: .8125rem; }
.sf-btn { display: inline-flex; align-items: center; gap: .4rem; padding: .25rem .55rem; font: inherit; font-weight: 700; color: var(--ink); background: var(--sheet-2, var(--sheet)); border: var(--pen-1, 1px) solid var(--line); border-radius: var(--radius); cursor: pointer; }
.sf-btn:hover { background: color-mix(in srgb, var(--ink) 8%, var(--sheet-2, var(--sheet))); }
.sf-btn:focus-visible, .sf-opt:focus-within { outline: var(--pen-3, 3px) solid var(--action); outline-offset: 1px; }
.sf.is-on .sf-btn { color: var(--on-action, #fff); background: var(--action); border-color: var(--action); }
.sf-caret { border-inline: .25rem solid transparent; border-top: .3rem solid currentColor; }
.sf-menu { min-width: 13rem; padding: .4rem; color: var(--ink); background: var(--sheet-2, var(--sheet)); border: var(--pen-2, 2px) solid var(--ink); border-radius: var(--radius); box-shadow: 0 .25rem 1rem rgba(0, 0, 0, .18); }
.sf-menu[hidden] { display: none; }
.sf-opt { display: flex; align-items: center; gap: .5rem; padding: .25rem .4rem; border-radius: var(--radius); cursor: pointer; }
.sf-opt:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); }
.sf-opt input { accent-color: var(--action); }
.sf-all { display: block; width: 100%; margin-top: .25rem; padding: .25rem .4rem; font: inherit; text-align: start; color: var(--ink); background: transparent; border: 0; border-top: var(--pen-1, 1px) solid var(--line); cursor: pointer; }
.sf-all:disabled { opacity: .5; cursor: default; }
.sf-keys { margin: .35rem .4rem .1rem; font-size: .75rem; color: var(--ink-2, var(--ink)); }
.sf-keys kbd { font-size: .7rem; padding: 0 .25rem; border: var(--pen-1, 1px) solid var(--line); border-radius: 3px; background: transparent; color: inherit; }
.sf-outline { position: absolute; inset: 0; z-index: 3; pointer-events: none; border: var(--pen-3, 3px) solid var(--action); border-radius: var(--radius); }
.sf-outline[hidden] { display: none; }
`;

/**
 * Put the control in `root` (the stage: a positioned element). `defs` = [{ id, icon (bootstrap-icons name), label: () => text }] in menu order.
 * `t` is the app's translate function. `onChange(f)` runs after every change (the app says it in its status line and redraws the hover).
 * Returns { destroy, el, refresh }.
 */
export function mountSelFilter({ f, root, defs, t, onChange, canUseKey = () => true }) {
  const doc = root.ownerDocument;
  if (!doc.getElementById('sf-style')) { const s = doc.createElement('style'); s.id = 'sf-style'; s.textContent = CSS; doc.head.append(s); }
  const lab = (id) => defs.find((d) => d.id === id)?.label() || id;
  const el = doc.createElement('div');
  el.className = 'sf';
  el.dataset.selfilter = '';
  el.innerHTML = `
    <button type="button" class="sf-btn" aria-haspopup="true" aria-expanded="false" aria-pressed="false" data-sf-button>
      <i class="bi bi-funnel" aria-hidden="true" data-sf-icon></i><span data-sf-text></span><span class="sf-caret" aria-hidden="true"></span>
    </button>
    <div class="sf-menu" data-sf-menu role="group" hidden></div>`;
  const outline = doc.createElement('div');
  outline.className = 'sf-outline'; outline.hidden = true; outline.dataset.sfOutline = ''; outline.setAttribute('aria-hidden', 'true');
  const btn = el.querySelector('[data-sf-button]'), text = el.querySelector('[data-sf-text]'), menu = el.querySelector('[data-sf-menu]'), icon = el.querySelector('[data-sf-icon]');
  const boxes = new Map();
  for (const d of defs) {
    const row = doc.createElement('label'); row.className = 'sf-opt';
    const cb = doc.createElement('input'); cb.type = 'checkbox'; cb.dataset.sf = d.id;
    cb.addEventListener('change', () => { f.toggle(d.id); });
    const ic = doc.createElement('i'); ic.className = 'bi bi-' + d.icon; // i18n-ignore: icon class name, not words ic.setAttribute('aria-hidden', 'true');
    const sp = doc.createElement('span'); sp.dataset.sfLabel = d.id;
    row.append(cb, ic, sp); menu.append(row); boxes.set(d.id, { cb, sp });
  }
  const all = doc.createElement('button'); all.type = 'button'; all.className = 'sf-all'; all.dataset.sfAll = '';
  all.addEventListener('click', () => { f.clear(); });
  const keys = doc.createElement('p'); keys.className = 'sf-keys';
  menu.append(all, keys);

  const kbd = (s) => `<kbd>${s}</kbd>`;
  function paint() {
    const act = f.active, on = f.isOn();
    el.classList.toggle('is-on', on);
    outline.hidden = !on;
    btn.setAttribute('aria-pressed', String(on));
    const names = act.map(lab).join(', ');
    text.textContent = on ? t('selfilter.button_on', { kinds: names }) : t('selfilter.button_off');
    icon.className = 'bi ' + (on ? 'bi-funnel-fill' : 'bi-funnel');
    btn.title = t('selfilter.title');
    for (const [id, b] of boxes) { b.cb.checked = f.has(id); b.sp.textContent = lab(id); }
    all.textContent = t('selfilter.all'); all.disabled = !on;
    keys.innerHTML = t('selfilter.keys', { next: kbd('Shift') + '+' + kbd('F'), clear: kbd('Shift') + '+' + kbd('Alt') + '+' + kbd('F') });
    root.dataset.sfKinds = on ? act.join(' ') : '';
  }
  const open = (v) => { menu.hidden = !v; btn.setAttribute('aria-expanded', String(v)); };
  btn.addEventListener('click', () => open(menu.hidden));
  const away = (e) => { if (!menu.hidden && !el.contains(e.target)) open(false); };
  doc.addEventListener('pointerdown', away, true);
  const esc = (e) => { if (e.key === 'Escape' && !menu.hidden && el.contains(doc.activeElement)) { open(false); btn.focus(); e.stopPropagation(); } };
  el.addEventListener('keydown', esc);

  const onKey = (e) => {
    if (e.code !== 'KeyF' || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' && tg.type !== 'checkbox' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)) return;
    if (doc.querySelector('dialog[open]') || !canUseKey(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.altKey) f.clear(); else f.cycle(1);
  };
  const win = doc.defaultView;
  win.addEventListener('keydown', onKey, true);
  const unsub = f.subscribe(() => { paint(); onChange?.(f); });
  root.append(outline, el);
  paint();
  return { el, refresh: paint, open, destroy() { win.removeEventListener('keydown', onKey, true); doc.removeEventListener('pointerdown', away, true); unsub(); el.remove(); outline.remove(); } };
}
