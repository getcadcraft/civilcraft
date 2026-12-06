/* SPDX-License-Identifier: Apache-2.0 */
/**
 * marking-menu.js: a ring of up to eight commands that opens round the pointer (0.13 MW.22). Canonical copy in
 * lib/markmenu/; each app carries a byte-identical copy in its dev/ folder (tools/markmenu/sync.mjs). Do not edit the copies.
 *
 * App-blind: the module knows nothing of commands. The app passes slots ({ id, label, icon, disabled }) and runs the chosen one.
 *
 * Pure part (tested in Node, no DOM):
 *   sectorOf(dx, dy, n = 8, dead = 14)           which of n directions the offset points to: 0 = up, then clockwise; -1 inside
 *                                                the dead zone (radius `dead` px). A border belongs to the sector clockwise of it.
 *   resolveRing(context, userRings, defaults, known)
 *                                                the n slots (command id or null) of a context: the person's edits laid over the
 *                                                defaults. A slot the person set to null is empty; an id the app does not know
 *                                                (known(id) false) is dropped, and for a person's id the default takes its place.
 *   judgePress({ from, to, elapsed, ... })       what a right-button press and release was: 'click' (moved 4 px or less),
 *                                                'flick' (a quick move away, with its sector) or 'pan' (anything else).
 * DOM part:
 *   openRing(x, y, slots, { onRun, onClose, doc, label })   draws the ring (inside the window), highlights the sector under the
 *       pointer, runs on release (or click) over a sector, closes on Esc, a click in the middle or far outside. Arrow keys go round
 *       the ring, Enter runs; role="menu" / "menuitem"; focus goes back where it was. → { close, isOpen, el }
 *   flash(x, y, text, { doc })                   shows a command's name briefly at the pointer (after a flick).
 * Respects reduced motion. No dependency.
 */

export const RING_SLOTS = 8;
export const DEAD_ZONE = 14;
export const FLICK_DELAY = 180;
export const PAN_PX = 4;
const RADIUS = 84;        // px from the centre to the middle of a slot
const FAR = 220;          // a release this far from the centre is "outside"

/** Which of n directions (0 = up, clockwise), or -1 in the dead zone. */
export function sectorOf(dx, dy, n = RING_SLOTS, dead = DEAD_ZONE) {
  if (!(n >= 1) || !Number.isFinite(dx) || !Number.isFinite(dy)) return -1;
  if (Math.hypot(dx, dy) < dead) return -1;
  let a = Math.atan2(dx, -dy);          // 0 = up, positive clockwise
  if (a < 0) a += 2 * Math.PI;
  const w = 2 * Math.PI / n;
  return Math.floor((a + w / 2 + 1e-12) / w) % n;
}

/** The slots of a context: command ids (or null) for 0..n-1. */
export function resolveRing(context, userRings, defaults, known, n = RING_SLOTS) {
  const ok = (id) => typeof id === 'string' && id !== '' && (!known || known(id));
  const base = (defaults && Array.isArray(defaults[context])) ? defaults[context] : [];
  const mine = userRings && userRings[context];
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = ok(base[i]) ? base[i] : null;
    const u = Array.isArray(mine) ? mine[i] : undefined;
    if (u === null) out.push(null);                // the person emptied the slot
    else if (ok(u)) out.push(u);
    else out.push(d);                              // not set, or an id that is gone: the default
  }
  return out;
}

/** A press and release of the open button: 'click' | 'flick' | 'pan'. */
export function judgePress({ from, to, elapsed, n = RING_SLOTS, panPx = PAN_PX, flickMin = 24, delay = FLICK_DELAY }) {
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy);
  if (d <= panPx) return { kind: 'click', sector: -1 };
  if (elapsed < delay && d >= flickMin) { const s = sectorOf(dx, dy, n, Math.min(DEAD_ZONE, flickMin)); if (s >= 0) return { kind: 'flick', sector: s }; }
  return { kind: 'pan', sector: -1 };
}

// ---------------------------------------------------------------- DOM
const CSS = `
.mm-ring{position:fixed;z-index:3000;width:0;height:0;pointer-events:none}
.mm-ring .mm-hub{position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;background:var(--sheet-2,#fff);border:1px solid var(--line,#b8c2cc);box-shadow:0 2px 10px rgba(0,0,0,.25)}
.mm-ring .mm-item{position:absolute;pointer-events:auto;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:68px;max-width:104px;padding:5px 8px;border-radius:10px;border:1px solid var(--line,#b8c2cc);background:var(--sheet-2,#fff);color:var(--ink,#1d232b);font:inherit;font-size:12px;line-height:1.15;text-align:center;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25);transition:background .08s}
.mm-ring .mm-item i{font-size:17px}
.mm-ring .mm-item[aria-disabled="true"]{opacity:.45;cursor:default}
.mm-ring .mm-item.mm-on,.mm-ring .mm-item:focus-visible{background:var(--accent,#2f6fd6);color:#fff;border-color:var(--accent,#2f6fd6);outline:none}
.mm-ring .mm-item.mm-on[aria-disabled="true"]{background:var(--sheet-2,#fff);color:var(--ink,#1d232b);border-color:var(--line,#b8c2cc)}
.mm-flash{position:fixed;z-index:3000;transform:translate(-50%,-140%);padding:3px 9px;border-radius:8px;background:var(--ink,#1d232b);color:var(--sheet-2,#fff);font-size:12px;pointer-events:none;transition:opacity .25s}
@media (prefers-reduced-motion:reduce){.mm-ring .mm-item,.mm-flash{transition:none}}
`;
function addStyle(doc) {
  if (doc.getElementById('mm-style')) return;
  const s = doc.createElement('style'); s.id = 'mm-style'; s.textContent = CSS; doc.head.appendChild(s);
}

/** Show a name briefly at the pointer. */
export function flash(x, y, text, { doc = document, ms = 900 } = {}) {
  addStyle(doc);
  const el = doc.createElement('div');
  el.className = 'mm-flash'; el.setAttribute('role', 'status'); el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  doc.body.appendChild(el);
  const win = doc.defaultView || window;
  win.setTimeout(() => { el.style.opacity = '0'; win.setTimeout(() => el.remove(), 300); }, ms);
  return el;
}

/** Draw the ring at (x, y) in window pixels. slots: n entries of { id, label, icon, disabled } or null. */
export function openRing(x, y, slots, { onRun, onClose, doc = document, label = '', startIndex = -1, keyboard = false } = {}) {
  addStyle(doc);
  const win = doc.defaultView || window, n = slots.length || RING_SLOTS;
  const back = doc.activeElement;
  const reach = RADIUS + 56;     // the ring must fit: keep its centre this far from each window edge
  const cx = Math.min(Math.max(x, reach), Math.max(reach, win.innerWidth - reach));
  const cy = Math.min(Math.max(y, reach / 1.6), Math.max(reach / 1.6, win.innerHeight - reach / 1.6));
  const root = doc.createElement('div');
  root.className = 'mm-ring'; root.setAttribute('role', 'menu'); if (label) root.setAttribute('aria-label', label);
  root.style.left = cx + 'px'; root.style.top = cy + 'px';
  const hub = doc.createElement('div'); hub.className = 'mm-hub'; hub.setAttribute('aria-hidden', 'true'); root.appendChild(hub);
  const items = [];
  slots.forEach((s, i) => {
    if (!s) { items.push(null); return; }
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'mm-item'; b.setAttribute('role', 'menuitem'); b.tabIndex = -1; b.dataset.slot = String(i);
    if (s.id) b.dataset.cmd = s.id;
    if (s.disabled) b.setAttribute('aria-disabled', 'true');
    const a = 2 * Math.PI * i / n;
    b.style.left = Math.round(Math.sin(a) * RADIUS * 1.15) + 'px'; b.style.top = Math.round(-Math.cos(a) * RADIUS) + 'px';
    if (s.icon) { const ic = doc.createElement('i'); ic.className = 'bi ' + s.icon; ic.setAttribute('aria-hidden', 'true'); b.appendChild(ic); }
    const t = doc.createElement('span'); t.textContent = s.label || s.id || ''; b.appendChild(t);
    root.appendChild(b); items.push(b);
  });
  doc.body.appendChild(root);
  let open = true, cur = -1, downSector = null;
  const light = (i) => { cur = i; items.forEach((b, k) => b && b.classList.toggle('mm-on', k === i)); };
  const secAt = (px, py) => sectorOf(px - cx, py - cy, n, DEAD_ZONE);
  const far = (px, py) => Math.hypot(px - cx, py - cy) > FAR;
  function close(refocus = true) {
    if (!open) return;
    open = false;
    win.removeEventListener('pointermove', onMove, true); win.removeEventListener('pointerdown', onDown, true);
    win.removeEventListener('pointerup', onUp, true); win.removeEventListener('keydown', onKey, true);
    win.removeEventListener('contextmenu', onCtx, true);
    root.remove();
    if (refocus && back && back.focus && doc.contains(back)) { try { back.focus({ preventScroll: true }); } catch { /* gone */ } }
    onClose?.();
  }
  function run(i) {
    const s = slots[i];
    if (!s || s.disabled) return false;
    close(true);
    onRun?.(s, i);
    return true;
  }
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); };
  function onMove(e) { const i = secAt(e.clientX, e.clientY); if (i !== cur && (i < 0 || slots[i])) light(i); }
  function onDown(e) { swallow(e); downSector = { s: secAt(e.clientX, e.clientY), far: far(e.clientX, e.clientY) }; }
  function onUp(e) {
    swallow(e);
    const i = secAt(e.clientX, e.clientY), f = far(e.clientX, e.clientY);
    if (i < 0 || f) { close(true); return; }   // the middle, or well outside: closes
    if (slots[i] && !slots[i].disabled) run(i);
  }
  function onCtx(e) { e.preventDefault(); }
  const live = () => slots.map((s, i) => (s && !s.disabled ? i : -1)).filter((i) => i >= 0);
  function focusSlot(i) { light(i); items[i]?.focus({ preventScroll: true }); }
  function onKey(e) {
    const k = e.key;
    if (k === 'Escape') { swallow(e); close(true); return; }
    const all = slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    if (!all.length) { if (k === 'Tab') swallow(e); return; }
    const step = (d) => { const at = all.indexOf(cur); focusSlot(all[(at < 0 ? (d > 0 ? 0 : all.length - 1) : (at + d + all.length) % all.length)]); };
    if (k === 'ArrowRight' || k === 'ArrowDown') { swallow(e); step(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp') { swallow(e); step(-1); }
    else if (k === 'Tab') { swallow(e); step(e.shiftKey ? -1 : 1); }
    else if (k === 'Enter' || k === ' ') { swallow(e); if (cur >= 0) run(cur); }
    else if (k === 'Home') { swallow(e); focusSlot(all[0]); }
  }
  win.addEventListener('pointermove', onMove, true); win.addEventListener('pointerdown', onDown, true);
  win.addEventListener('pointerup', onUp, true); win.addEventListener('keydown', onKey, true);
  win.addEventListener('contextmenu', onCtx, true);
  const first = startIndex >= 0 && slots[startIndex] ? startIndex : -1;
  if (keyboard) { const l = live(); const f = first >= 0 ? first : (l.length ? l[0] : slots.findIndex(Boolean)); if (f >= 0) focusSlot(f); }
  return { close, isOpen: () => open, el: root, center: { x: cx, y: cy } };
}
