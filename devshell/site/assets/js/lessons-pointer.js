/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lessons-pointer.js — "Show me" (MW.780): a drawn pointer glides from the Lessons panel to what the person should press next, then ripples.
 * It only draws: the layer takes no pointer events, any click, key, wheel turn or window resize removes it and does its own job as usual.
 * With prefers-reduced-motion it is placed on the target without gliding or rippling.
 *
 *   pointTo(from, to)        from, to = { x, y } in client pixels
 *   clearPointer()
 *   covered(el) → boolean              something else lies over the button's middle
 *   openMenus(el) → boolean            opens the closed menus around the button; call it a few frames before revealTarget
 *   revealTarget(el) → element | null    opens the closed menus around the button; when the layout hides the app's own toolbar, finds the
 *                                        same command on the layout's ribbon (switching to the tab that holds it)
 */
const NS = 'http://www.w3.org/2000/svg';
const GLIDE_MS = 800, RIPPLE_MS = 700;
let layer = null, frame = 0, off = null;

const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function clearPointer() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  off?.(); off = null;
  layer?.remove(); layer = null;
}

export function pointTo(from, to) {
  clearPointer();
  if (![from?.x, from?.y, to?.x, to?.y].every(Number.isFinite)) return false;
  layer = svg('svg', { 'data-cc-pointer': '', 'data-x': to.x, 'data-y': to.y, 'aria-hidden': 'true', width: '100%', height: '100%' });
  layer.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;overflow:visible;pointer-events:none;z-index:2147483000';
  const rings = [0, 1].map(() => {
    const c = svg('circle', { cx: to.x, cy: to.y, r: 0 });
    c.style.cssText = 'fill:none;stroke:var(--ink,#111);stroke-width:2.5;opacity:0;filter:drop-shadow(0 0 2px var(--sheet,#fff))';
    return c;
  });
  const arrow = svg('g', { 'data-cc-pointer-arrow': '' });
  const shape = svg('path', { d: 'M0 0 L0 26 L6.5 20 L11 30 L16 27.8 L11.6 18.2 L20 18 Z' });   // the tip is at 0,0
  shape.style.cssText = 'fill:var(--ink,#111);stroke:var(--sheet,#fff);stroke-width:2;stroke-linejoin:round;filter:drop-shadow(1px 2px 2px rgba(0,0,0,.35))';
  arrow.append(shape);
  layer.append(...rings, arrow);
  document.body.append(layer);
  const place = (x, y) => arrow.setAttribute('transform', `translate(${x} ${y})`);
  const done = () => { layer?.setAttribute('data-arrived', ''); };
  if (reduced()) {
    place(to.x, to.y);
    rings[0].setAttribute('r', 16); rings[0].style.opacity = '1';
    done();
  } else {
    place(from.x, from.y);
    let t0 = null;
    const step = (now) => {
      t0 ??= now;
      const k = Math.min(1, (now - t0) / GLIDE_MS), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      place(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      if (k >= 1) done();
      const r = (now - t0 - GLIDE_MS) / RIPPLE_MS;
      rings.forEach((c, i) => {
        const p = r - i * 0.35;
        const on = p > 0 && p < 1;
        c.setAttribute('r', on ? 6 + 28 * p : 0);
        c.style.opacity = on ? String(1 - p) : '0';
      });
      // after the two ripples a steady ring stays on the target until the next click or key
      if (r >= 1.35) { rings[0].setAttribute('r', 16); rings[0].style.opacity = '1'; frame = 0; return; }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  const gone = () => clearPointer();
  const kinds = ['pointerdown', 'keydown', 'wheel', 'resize'];
  for (const k of kinds) window.addEventListener(k, gone, { capture: true, passive: true });
  off = () => { for (const k of kinds) window.removeEventListener(k, gone, { capture: true }); };
  return true;
}

const shown = (el) => { if (!el || !el.isConnected || !el.getClientRects().length) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
/** Shown, and its middle inside the window (a button parked off screen cannot be pointed at). */
const inView = (el) => { if (!shown(el)) return false; const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight; };
/** Something else is on top of the button's middle: a scroll arrow of its bar, say. */
export const covered = (el) => { const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && !el.contains(top) && !top.contains(el); };
/** Scrolls a menu, toolbar or panel that has its own scroll bar, each only as far as it needs itself, until the button is in sight and in the
 *  clear. scrollIntoView is not used: it also moves boxes that already show the button, and the page. */
function scrollTo(el) {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p), sx = /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth, sy = /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight;
    if (!sx && !sy) continue;
    let r = el.getBoundingClientRect();
    const box = p.getBoundingClientRect(), left = box.left + p.clientLeft, top = box.top + p.clientTop;
    if (sx) p.scrollLeft += r.left < left ? r.left - left : Math.max(0, Math.min(r.left - left, r.right - left - p.clientWidth));
    if (sy) p.scrollTop += r.top < top ? r.top - top : Math.max(0, Math.min(r.top - top, r.bottom - top - p.clientHeight));
    // under a bar's ‹ › arrows or a floating card: move it towards the middle of this scroller
    if (!covered(el)) continue;
    r = el.getBoundingClientRect();
    if (sx) p.scrollLeft += r.left + r.width / 2 - (box.left + box.width / 2);
    if (sy) p.scrollTop += r.top + r.height / 2 - (box.top + box.height / 2);
  }
}
const bring = (el) => { openMenus(el); if (shown(el)) scrollTo(el); return inView(el); };
/** Opens the closed menus around a button; true when one had to be opened (the page then sizes it a moment later). */
export const openMenus = (el) => {
  let opened = false;
  for (let d = el?.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) if (!d.open) { d.open = true; opened = true; }
  return opened;
};

/** The same command on a layout's ribbon or toolbox, switching ribbon tabs (a view change only) to find it. */
function onLayout(el) {
  const ids = (window.ccInput?.commands || []).filter((c) => { try { return c.sel && el.matches(c.sel); } catch { return false; } }).map((c) => c.id);
  if (!ids.length) return null;
  const find = () => { for (const id of ids) for (const sel of [`[data-ws-command="${CSS.escape(id)}"]`, `[data-tbx-tool="${CSS.escape(id)}"]`]) for (const b of document.querySelectorAll(sel)) if (bring(b)) return b; return null; };
  let hit = find();
  if (hit) return hit;
  const tabs = [...document.querySelectorAll('[data-ws-tab]')];
  const before = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
  for (const tab of tabs) { tab.click(); hit = find(); if (hit) return hit; }
  before?.click();
  return null;
}

export function revealTarget(el) {
  if (!el) return null;
  return bring(el) ? el : onLayout(el);
}
