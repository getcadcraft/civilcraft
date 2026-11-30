/* SPDX-License-Identifier: Apache-2.0 */
/**
 * float-panel.js — a non-modal panel (not a <dialog>) that is dragged by its header, kept on screen, remembers where it was
 * (localStorage, in try/catch) and docks to the right or left edge of the plan as a side panel, and back to floating
 * (0.12, pass 163: the Terrains explorer could not be moved). The shell's own dock manager (app-dock.js, app-panels.js) lays out
 * the shell's palettes and <main> asides only, so this is the small piece CivilCraft's own panels use.
 *
 *   floatPanel(el, { handle, key, plan, onChange, labels }) → { dock(side | null), side(), place(), destroy() }
 *     el      the panel (position: fixed in CSS while floating)
 *     handle  the element dragged (its header); a button inside it is not a drag start
 *     key     the localStorage key for { x, y, dock }
 *     plan    () → the plan element (docked panels sit against its edge and the plan gives up the room)
 *     onChange()  called after a dock change so the plan can be redrawn at its new size
 *     labels  { left, right, float } the dock buttons' words (a button for each is added to the handle, data-fp-dock="left|right|float")
 *   Keys: on the handle, arrow keys move a floating panel 16 px (Shift: 64); Alt+arrow Left/Right docks, Alt+Down floats.
 */
export function floatPanel(el, { handle, key, plan, onChange, labels }) {
  const doc = el.ownerDocument, win = doc.defaultView;
  let dock = null, pos = null, drag = null;
  const read = () => { try { const v = JSON.parse(win.localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  const write = () => { try { win.localStorage.setItem(key, JSON.stringify({ x: pos?.x, y: pos?.y, dock })); } catch { /* storage may be blocked */ } };
  const clamp = (x, y) => {
    const w = el.offsetWidth || 400, h = Math.min(el.offsetHeight || 300, win.innerHeight), M = 120;   // this much of the header stays on screen
    return { x: Math.round(Math.min(Math.max(x, M - w), win.innerWidth - M)), y: Math.round(Math.min(Math.max(y, 0), win.innerHeight - Math.min(h, 40))) };
  };
  function planBox() { const p = plan?.(); return p ? p.getBoundingClientRect() : { left: 0, right: win.innerWidth, top: 0, bottom: win.innerHeight }; }
  let reserved = null;   // the plan element given room, and the margin it was given
  function freePlan() { if (reserved) { reserved.el.style[reserved.prop] = ''; reserved = null; } }
  function apply() {
    el.classList.toggle('is-docked', !!dock);
    el.dataset.fpState = dock || 'float';
    freePlan();
    if (dock) {
      const r = planBox(), p = plan?.();
      el.style.top = Math.round(r.top) + 'px'; el.style.height = Math.round(r.bottom - r.top) + 'px'; el.style.maxHeight = 'none';
      el.style.width = ''; const w = el.offsetWidth;
      if (dock === 'right') { el.style.left = 'auto'; el.style.right = Math.max(0, Math.round(win.innerWidth - r.right)) + 'px'; } else { el.style.right = 'auto'; el.style.left = Math.round(r.left) + 'px'; }
      if (p) { const prop = dock === 'right' ? 'marginRight' : 'marginLeft'; p.style[prop] = w + 'px'; reserved = { el: p, prop }; }
    } else {
      el.style.height = ''; el.style.maxHeight = '';
      if (pos) { const c = clamp(pos.x, pos.y); pos = c; el.style.left = c.x + 'px'; el.style.top = c.y + 'px'; el.style.right = 'auto'; }
      else { el.style.left = ''; el.style.top = ''; el.style.right = ''; }
    }
    for (const b of el.querySelectorAll('[data-fp-dock]')) b.setAttribute('aria-pressed', String((b.dataset.fpDock === 'float' ? !dock : b.dataset.fpDock === dock)));
  }
  function setDock(side) {
    dock = side === 'left' || side === 'right' ? side : null;
    if (!dock && !pos) { const r = el.getBoundingClientRect(); pos = clamp(r.left, r.top); }
    apply(); write(); onChange?.();
  }
  const mkBtn = (side, icon, text) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'cv-x'; b.dataset.fpDock = side; b.title = text; b.setAttribute('aria-label', text); b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<i class="bi ' + icon + '" aria-hidden="true"></i>';
    b.addEventListener('click', () => setDock(side === 'float' ? null : side));
    return b;
  };
  const box = doc.createElement('span'); box.className = 'cv-fp-docks';
  box.append(mkBtn('left', 'bi-layout-sidebar', labels.left), mkBtn('float', 'bi-window', labels.float), mkBtn('right', 'bi-layout-sidebar-reverse', labels.right));
  handle.insertBefore(box, handle.lastElementChild);   // before the close button
  handle.classList.add('cv-fp-handle'); handle.setAttribute('tabindex', '0');
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, a, input, select')) return;
    const r = el.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId, wasDocked: dock };
    handle.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (dock) { dock = null; el.style.width = ''; apply(); }   // pulling a docked panel off its edge floats it
    pos = clamp(e.clientX - drag.dx, e.clientY - drag.dy);
    el.style.left = pos.x + 'px'; el.style.top = pos.y + 'px'; el.style.right = 'auto';
  });
  const end = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const was = drag; drag = null;
    try { handle.releasePointerCapture?.(was.id); } catch { /* */ }
    if (was.wasDocked && !dock) onChange?.();
    write();
  };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (e) => {
    if (e.target !== handle) return;
    const step = e.shiftKey ? 64 : 16;
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setDock('left'); return; }
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); setDock('right'); return; }
    if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); setDock(null); return; }
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || dock) return;
    e.preventDefault(); e.stopPropagation();
    const r = el.getBoundingClientRect(); pos = clamp((pos?.x ?? r.left) + d[0], (pos?.y ?? r.top) + d[1]); apply(); write();
  });
  const onResize = () => { apply(); };
  win.addEventListener('resize', onResize);
  const saved = read();
  if (saved) { if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) pos = { x: saved.x, y: saved.y }; if (saved.dock === 'left' || saved.dock === 'right') dock = saved.dock; }
  apply();
  if (dock) onChange?.();
  return { dock: setDock, side: () => dock, place: apply, destroy() { win.removeEventListener('resize', onResize); freePlan(); onChange?.(); } };
}
