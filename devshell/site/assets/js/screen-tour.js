/* SPDX-License-Identifier: Apache-2.0 */
/**
 * screen-tour.js — "Tour of the screen" (MW.874): a card and the lessons' drawn pointer go from area to area of the screen the person has
 * (tool bar or ribbon, the 3D view, the tree, properties, command search, help) and say what each is for.
 *
 * The app gives the stops; this draws them. It never opens by itself, presses nothing, opens no menu, changes no file, undo history or
 * setting. A stop whose element is missing, hidden or off the window in the current layout is skipped, so none points at nothing.
 *
 *   window.ccScreenTour.set({ stops: [ { id, title, say, find() → Element | Element[] | null } ] })   the app (words already translated)
 *   .has()      → true once an app has given stops that exist on this screen
 *   .open()     → starts at the first stop that is on screen (false when none is)
 *   .close()    .state() → { open, index, of, id }
 *
 * Keys: Right / Down or Enter on Next = next, Left / Up = back, Esc = close. The card never lies over its target. With reduced motion the
 * pointer is put on the target without gliding (lessons-pointer.js). Opened from Help ([data-screen-tour-open]) and from a quiet link on

 */
import { pointTo, clearPointer } from './lessons-pointer.js';

/** Words come from the app (its own language files), already translated: provider.words = { menu, title, close, back, next, done, count(n, of) }. */
const W = () => provider?.words || {};
const count = (n, of) => (W().count ? W().count(n, of) : `${n} / ${of}`);
const CSS = `
.cc-stour{position:fixed;z-index:2147482900;box-sizing:border-box;width:min(22rem,calc(100vw - 1rem));padding:.6rem .75rem .7rem;background:var(--sheet,#fff);color:var(--ink,#111);border:1px solid var(--ink,#111);border-radius:.4rem;box-shadow:0 .4rem 1.2rem rgba(0,0,0,.28);font-size:.8125rem;line-height:1.4}
.cc-stour h2{margin:0 0 .15rem;font-size:.875rem;font-weight:700}
.cc-stour p{margin:0 0 .5rem}
.cc-stour .cc-stour-n{margin:0 0 .1rem;font-size:.75rem;opacity:.75}
.cc-stour .cc-stour-bar{display:flex;gap:.35rem;align-items:center;justify-content:flex-end;flex-wrap:wrap}
.cc-stour .cc-stour-bar .cc-stour-grow{margin-right:auto}
.cc-stour-hi{position:fixed;z-index:2147482800;pointer-events:none;box-sizing:border-box;border:2px solid var(--ink,#111);border-radius:.3rem;box-shadow:0 0 0 2px var(--sheet,#fff)}
`;

let provider = null, card = null, hi = null, list = [], at = 0, opener = null, offKeys = null, sized = 0;

const shown = (el) => {
  if (!el || !el.isConnected || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4 || getComputedStyle(el).visibility === 'hidden') return false;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  return x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
};
const firstShown = (found) => [].concat(found || []).find(shown) || null;

/** The stops that have something on screen right now (in this layout), in order. */
function available() {
  if (!provider) return [];
  return provider.stops.map((s) => ({ ...s, el: firstShown(s.find?.()) })).filter((s) => s.el);
}

/** For tests: the stops that have something on screen (set the provider with ccScreenTour.set first). */
export const stopsOnScreen = () => available().map((s) => s.id);

function ensureStyle() {
  if (document.getElementById('cc-stour-css')) return;
  const st = document.createElement('style'); st.id = 'cc-stour-css'; st.textContent = CSS; document.head.append(st);
}
function btn(label, on, extra = '') {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'cct-btn btn-line btn-xs-cc ' + extra; b.textContent = label; b.addEventListener('click', on);
  return b;
}

const clip = (r, pad) => ({ l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad });
const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** A place for the card inside the window that does not touch the target: beside it, above or below it, else a free corner. */
/** What the ring and pointer mark: the element's box, or for a big area (the 3D view) a box in its middle, so the card has room beside it. */
function markRect(el) {
  const r = el.getBoundingClientRect();
  if (r.width * r.height <= 0.3 * innerWidth * innerHeight) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  const w = Math.min(r.width * 0.4, 360), h = Math.min(r.height * 0.4, 240), l = r.left + (r.width - w) / 2, t = r.top + (r.height - h) / 2;
  return { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h };
}

function place(r0) {
  const W = window.innerWidth, H = window.innerHeight, m = 8;
  const cw = card.offsetWidth, ch = card.offsetHeight, tr = clip(r0, 10);
  const cand = [
    [tr.r + m, tr.t], [tr.l - cw - m, tr.t], [tr.l, tr.b + m], [tr.r - cw, tr.b + m], [tr.l, tr.t - ch - m], [tr.r - cw, tr.t - ch - m],
    [W - cw - m, H - ch - m], [m, H - ch - m], [W - cw - m, m], [m, m], [(W - cw) / 2, H - ch - m], [(W - cw) / 2, m],
  ];
  for (const [x0, y0] of cand) {
    const x = Math.max(m, Math.min(W - cw - m, x0)), y = Math.max(m, Math.min(H - ch - m, y0));
    if (!hit({ l: x, t: y, r: x + cw, b: y + ch }, tr)) { card.style.left = x + 'px'; card.style.top = y + 'px'; return; }
  }
  card.style.left = m + 'px'; card.style.top = (r0.top > H / 2 ? m : H - ch - m) + 'px';
}

function show() {
  const s = list[at];
  if (!s) return;
  card.replaceChildren();
  card.setAttribute('aria-label', W().title || '');
  const last = at === list.length - 1;
  const bar = document.createElement('div'); bar.className = 'cc-stour-bar';
  const close = btn(W().close || 'Close', () => closeTour(), 'cc-stour-grow'); close.dataset.tourK = 'close';
  const back = btn(W().back || 'Back', () => go(-1)); back.dataset.tourK = 'back'; back.disabled = at === 0;
  const next = btn(last ? (W().done || 'Done') : (W().next || 'Next'), () => (last ? closeTour() : go(1)), 'btn-plot'); next.dataset.tourK = 'next';
  bar.append(close, back, next);
  const n = document.createElement('p'); n.className = 'cc-stour-n'; n.textContent = count(at + 1, list.length);
  const h = document.createElement('h2'); h.textContent = s.title;
  const p = document.createElement('p'); p.textContent = s.say; p.setAttribute('role', 'status');
  card.append(n, h, p, bar);
  card.dataset.stop = s.id;
  const r = markRect(s.el);
  hi.style.cssText = `left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px`;
  place(r);
  const c = card.getBoundingClientRect();
  clearPointer();
  const tx = r.left + Math.min(r.width / 2, 40), ty = r.top + Math.min(r.height / 2, 24);
  // the pointer's tip sits on the target; it starts at the card's edge nearest to it
  pointTo({ x: Math.max(c.left, Math.min(c.right, tx)), y: Math.max(c.top, Math.min(c.bottom, ty)) }, { x: tx, y: ty });
  next.focus({ preventScroll: true });
}

function go(d) {
  const now = available();
  const id = list[at]?.id;
  list = now.length ? now : list;
  at = Math.max(0, Math.min(list.length - 1, (list.findIndex((s) => s.id === id) >= 0 ? list.findIndex((s) => s.id === id) : at) + d));
  show();
}

function onKey(e) {
  if (!card || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeTour(); return; }
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')) return;
  if (t?.isContentEditable) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); if (at < list.length - 1) go(1); else show(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); if (at > 0) go(-1); else show(); }
  else if (e.key === 'Tab') {   // keep the keyboard on the card
    const bs = [...card.querySelectorAll('button:not([disabled])')];
    if (!bs.length) return;
    const i = bs.indexOf(document.activeElement);
    e.preventDefault(); bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].focus();
  }
}
function onResize() { clearTimeout(sized); sized = setTimeout(() => { if (card) go(0); }, 150); }

export function closeTour() {
  if (!card) return;
  clearTimeout(sized);
  clearPointer();
  offKeys?.(); offKeys = null;
  card.remove(); hi.remove(); card = hi = null; list = [];
  const o = opener; opener = null;
  if (o && o.isConnected && shown(o)) o.focus({ preventScroll: true });
  window.dispatchEvent(new CustomEvent('cc-screen-tour', { detail: { open: false } }));
}

export function openTour(from) {
  closeTour();
  list = available();
  if (!list.length) return false;
  ensureStyle();
  at = 0; opener = from || document.activeElement;
  hi = document.createElement('div'); hi.className = 'cc-stour-hi'; hi.setAttribute('aria-hidden', 'true'); hi.setAttribute('data-cc-stour-ring', '');
  card = document.createElement('div'); card.className = 'cc-stour'; card.setAttribute('role', 'dialog'); card.setAttribute('data-cc-screen-tour', '');
  document.body.append(hi, card);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
  offKeys = () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize); };
  show();
  window.dispatchEvent(new CustomEvent('cc-screen-tour', { detail: { open: true } }));
  return true;
}

/** The buttons that open it: added (never moved) to the Help panel's link row and to the start card, once an app has given its stops. */
function syncButtons() {
  document.querySelectorAll('[data-screen-tour-open]').forEach((b) => { b.hidden = !provider; if (provider && W().menu) b.lastChild.textContent = ' ' + W().menu; });
  if (!provider || !W().menu) return;
  const make = (cls) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.setAttribute('data-screen-tour-open', '');
    const i = document.createElement('i'); i.className = 'bi bi-signpost-2'; i.setAttribute('aria-hidden', 'true');
    b.append(i, document.createTextNode(' ' + W().menu));
    return b;
  };
  document.querySelectorAll('.help-about').forEach((row) => { if (!row.querySelector('[data-screen-tour-open]')) row.append(' ', make('help-link')); });
  document.querySelectorAll('[data-hint]').forEach((card) => {
    if (card.closest('dialog') || card.querySelector('[data-screen-tour-open]')) return;
    const p = document.createElement('p'); p.className = 'shell-hint-tourlink'; p.style.cssText = 'margin:.4rem 0 0;font-size:.75rem';
    p.append(make('btn-link-cc'));
    card.append(p);
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-screen-tour-open]');
  if (!b || !provider) return;
  e.preventDefault();
  openTour(b);
});
new MutationObserver((recs) => { if (provider && recs.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.('.help-about, [data-hint]') || n.querySelector?.('.help-about, [data-hint]'))))) syncButtons(); })
  .observe(document.documentElement, { childList: true, subtree: true });

window.ccScreenTour = {
  set(p) {
    provider = p && Array.isArray(p.stops) && p.stops.length ? p : null;
    syncButtons();
    document.dispatchEvent(new CustomEvent('cc-screen-tour-ready'));
  },
  has: () => !!provider && available().length > 0,
  open: (from) => openTour(from),
  close: closeTour,
  state: () => ({ open: !!card, index: card ? at : -1, of: list.length, id: card ? list[at]?.id : '' }),
};
