/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads goes through window.ccShellT (shell language files); the literals are the English fallbacks. */
/**
 * numpad.js — the number pad for touch and pen (shared shell module; an app loads it on the first touch or pen).
 *
 * A finger or pen tap on a box that takes numbers (inputmode decimal/numeric, type=number, or data-numpad) opens our own pad
 * beside it. A mouse never opens it. The keys write into the box at the caret and send the events a keyboard would
 * (beforeinput/input; keydown for Enter, Tab and Esc; change when the value is taken), so no box needs its own commit code.
 *
 * A box says more with attributes: data-numpad="off" never; data-numpad-units="mm in" unit keys; data-numpad-keys="x ,"
 * further keys; data-numpad-abc="event" (abc only sends a "numpad-abc" event and the app changes the box itself).
 *
 * The setting "Number pad on touch" is localStorage cc-numpad: auto (default: not after a real keyboard was typed on in this
 * session), always, never.
 *
 * Words come from window.ccShellT('shell.numpad.*') (shell language files).
 */

const MODE_KEY = 'cc-numpad';
const KBD_KEY = 'cc-numpad-kbd';
const PLACE_KEY = 'cc-numpad-place';
const GAP = 8;

/* ------------------------------------------------------------------ the pure parts (tools/shell-test/numpad.mjs) */

/** Put `text` over the selection [start, end]; back = true deletes (the selection, else the character before the caret). */
export function applyKey(value, start, end, text, back = false) {
  const s = Math.max(0, Math.min(start ?? value.length, value.length));
  const e = Math.max(s, Math.min(end ?? s, value.length));
  if (back) {
    const from = s === e ? Math.max(0, s - 1) : s;
    return { value: value.slice(0, from) + value.slice(e), caret: from };
  }
  return { value: value.slice(0, s) + text + value.slice(e), caret: s + text.length };
}

/** Auto: not once a real keyboard was used. */
export function mayOpen(mode, sawKeyboard) { return mode === 'always' || (mode !== 'never' && !sawKeyboard); }

const overlaps = (a, b) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/**
 * Where a pad of `size` goes: right of the box, else left, below, above; never over the box, whole inside `view`
 * ({left, top, width, height}: the visual viewport). null when no side has room.
 */
export function placePad(box, size, view, gap = GAP) {
  const L = view.left, T = view.top, R = L + view.width, B = T + view.height;
  const w = size.width, h = size.height;
  if (w > view.width || h > view.height) return null;
  const y = clamp(box.top + box.height / 2 - h / 2, T, B - h), x = clamp(box.left + box.width / 2 - w / 2, L, R - w);
  const sides = [
    ['right', box.left + box.width + gap, y], ['left', box.left - gap - w, y],
    ['below', x, box.top + box.height + gap], ['above', x, box.top - gap - h],
  ];
  for (const [side, left, top] of sides) {
    if (left < L || top < T || left + w > R || top + h > B) continue;
    if (!overlaps({ left, top, width: w, height: h }, box)) return { side, left, top };
  }
  // the gap is what gives way first
  return gap > 0 ? placePad(box, size, view, 0) : null;
}

/** Is this a box the pad serves? */
export function isNumberBox(el) {
  if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly) return false;
  const mark = el.getAttribute('data-numpad');
  if (mark === 'off') return false;
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  if (type === 'password' || type === 'search' || !['text', 'number', 'tel', ''].includes(type)) return false;
  if (/(^|[^a-z])name($|[^a-z])/i.test(el.getAttribute('name') || '') && mark === null) return false;
  if (mark !== null || type === 'number') return true;
  const mode = el.dataset.npMode !== undefined ? el.dataset.npMode : el.getAttribute('inputmode');
  return /^(decimal|numeric)$/.test(mode || '');
}

/* ------------------------------------------------------------------ the pad */

const CSS = `
.cc-numpad{position:fixed;inset:auto;margin:0;padding:4px;z-index:2147483000;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;
 overflow:visible;background:var(--sheet,var(--bs-body-bg,#fff));color:var(--ink,var(--bs-body-color,#1d2733));border:1px solid var(--line,var(--bs-border-color,#c9ced6));
 border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.28);font:16px/1.2 system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none}
.cc-numpad-grip{display:flex;align-items:center;gap:4px;cursor:move;height:28px}
.cc-numpad-grip span{flex:1;height:4px;margin:0 30%;border-radius:2px;background:var(--line,var(--bs-border-color,#c9ced6))}
.cc-numpad-keys{display:grid;grid-template-columns:repeat(var(--np-cols),44px);grid-auto-rows:44px;gap:3px}
.cc-numpad button{min-width:0;margin:0;padding:0;font:inherit;color:inherit;background:var(--grid,var(--bs-tertiary-bg,#eef0f3));
 border:1px solid var(--line,var(--bs-border-color,#c9ced6));border-radius:6px;overflow:hidden;white-space:nowrap;touch-action:none}
.cc-numpad button:active{filter:brightness(.88)}
.cc-numpad .is-digit{background:var(--sheet,var(--bs-body-bg,#fff));font-size:19px}
.cc-numpad .is-enter{background:var(--bs-primary,#0d6efd);border-color:var(--bs-primary,#0d6efd);color:#fff}
.cc-numpad .is-small{font-size:13px}
.cc-numpad-grip button{position:absolute;right:4px;top:4px;width:44px;height:28px;z-index:1}
/* the 28 px close button takes touches from a 44 px area */
.cc-numpad-grip button::after{content:"";position:absolute;inset:-8px 0}
`;

let pad = null;

export function mountNumpad({ first = null } = {}) {
  if (pad) { if (first) pad.arrive(first); return pad; }
  const doc = document, win = window;
  const T = (k, fallback) => { const key = 'shell.numpad.' + k, x = win.ccShellT?.(key); return x && x !== key ? x : fallback; };
  const store = (s, k, v) => { try { if (v === undefined) return win[s].getItem(k); win[s].setItem(k, v); } catch { /* private mode */ } return null; };
  let typedOn = false;   // for a window that keeps no storage
  const sawKeyboard = () => typedOn || store('sessionStorage', KBD_KEY) === '1';
  const mode = () => store('localStorage', MODE_KEY) || 'auto';

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];

  let st = null;        // the open pad: {box, el, keys, committed, wasType, layout, last}
  let armed = null;     // a finger down on a box, not yet lifted
  let letters = null;   // the box whose system keyboard was asked for with abc

  /* ---- the box's inputmode: none while the pad is open ---- */
  const quiet = (box) => {
    if (box.dataset.npMode !== undefined) return;
    box.dataset.npMode = box.getAttribute('inputmode') ?? '';
    box.setAttribute('inputmode', 'none');
  };
  const unquiet = (box) => {
    const old = box.dataset.npMode;
    if (old === undefined) return;
    delete box.dataset.npMode;
    if (box.getAttribute('inputmode') !== 'none') return;   // the app set it meanwhile: keep the app's
    if (old === '') box.removeAttribute('inputmode'); else box.setAttribute('inputmode', old);
  };

  /* ---- writing into the box ---- */
  const send = (box, type, init) => box.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, cancelable: true, composed: true, ...init })
    : new InputEvent(type, { bubbles: true, cancelable: type === 'beforeinput', composed: true, ...init }));
  const key = (box, name, code) => { const ok = send(box, 'keydown', { key: name, code: name, keyCode: code, which: code }); send(box, 'keyup', { key: name, code: name, keyCode: code, which: code }); return ok; };
  const commit = () => {
    if (!st || !st.box.isConnected || st.box.value === st.committed) return;
    st.committed = st.box.value;
    st.box.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const type = (text, back = false) => {
    const box = st.box;
    if (doc.activeElement !== box) box.focus({ preventScroll: true });
    const s = box.selectionStart, e = box.selectionEnd;
    const inputType = back ? 'deleteContentBackward' : 'insertText';
    if (!send(box, 'beforeinput', { inputType, data: back ? null : text })) return;
    const r = applyKey(box.value, s, e, text, back);
    if (!back && box.maxLength >= 0 && r.value.length > box.maxLength) return;
    box.value = r.value;
    try { box.setSelectionRange(r.caret, r.caret); } catch { /* a box without a caret */ }
    send(box, 'input', { inputType, data: back ? null : text });
  };

  const enter = () => {
    const box = st.box, typed = box.value;
    if (doc.activeElement !== box) box.focus({ preventScroll: true });
    const free = key(box, 'Enter', 13);
    if (box.isConnected && box.value === typed) {
      commit();
      if (free && box.form) box.form.requestSubmit();
    }
    close();
  };
  const escape = () => { key(st.box, 'Escape', 27); close(); };

  const shownBoxes = () => [...doc.querySelectorAll('input')].filter((i) => isNumberBox(i) && i.getClientRects().length && getComputedStyle(i).visibility !== 'hidden');
  /** The next number box of the same tool: the nearest ancestor that holds more than this one. */
  const nextBox = (box) => {
    const all = shownBoxes();
    for (let n = box.parentElement; n && n !== doc.body; n = n.parentElement) {
      const mine = all.filter((i) => n.contains(i));
      if (mine.length > 1) return mine[(mine.indexOf(box) + 1) % mine.length];
    }
    return null;
  };
  const next = () => {
    const box = st.box;
    if (doc.activeElement !== box) box.focus({ preventScroll: true });
    const to = nextBox(box), at = to ? shownBoxes().indexOf(to) : -1;
    if (!key(box, 'Tab', 9)) {   // the box handles Tab itself
      const f = doc.activeElement;
      if (f !== box && isNumberBox(f)) { close(); open(f); }
      return;
    }
    commit();
    close();
    if (!to) return;
    take(to);
    stay(ident(to, at), 1500);
  };

  const take = (el) => { el.focus({ preventScroll: false }); if (open(el)) el.select?.(); };
  /** How to find a box again after its panel was drawn again. */
  const ident = (el, at) => {
    for (const a of ['data-param-key', 'data-handle-box', 'data-pg-row', 'data-pform', 'data-fill', 'data-slider-field', 'id', 'name']) {
      const v = el.getAttribute(a);
      if (v) return () => shownBoxes().find((i) => i.getAttribute(a) === v);
    }
    return () => shownBoxes()[at];
  };
  /** After Next the commit may redraw the panel (at once or after a rebuild) and move the focus: keep the pad on the wanted box. */
  let staying = 0;
  const unstay = () => { clearInterval(staying); staying = 0; };
  const stay = (find, ms) => {
    unstay();
    const until = performance.now() + ms;
    staying = setInterval(() => {
      const want = performance.now() < until ? find() : null;
      if (performance.now() >= until) unstay();
      else if (want && (st?.box !== want || doc.activeElement !== want)) { close(); take(want); }
    }, 60);
  };

  const abc = () => {
    const box = st.box;
    if (box.dataset.numpadAbc === 'event') { close(); box.dispatchEvent(new CustomEvent('numpad-abc', { bubbles: true })); return; }
    const caret = [box.selectionStart, box.selectionEnd];
    close(true);
    letters = box;
    const old = box.getAttribute('inputmode');
    box.setAttribute('inputmode', 'text');
    box.blur(); box.focus({ preventScroll: true });   // the keyboard is chosen when a box takes the focus
    try { box.setSelectionRange(...caret); } catch { /* */ }
    box.addEventListener('blur', () => { if (letters === box) letters = null; if (old === null) box.removeAttribute('inputmode'); else box.setAttribute('inputmode', old); }, { once: true });
  };

  /* ---- the pad's own look ---- */
  const button = (label, act, { cls = '', title = '', span = 1, np } = {}) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.textContent = label; b.dataset.np = np ?? label;
    if (cls) b.className = cls;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    if (span > 1) b.style.gridColumn = 'span ' + span;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!st || b.dataset.hold) return; unstay(); act(); });
    return b;
  };

  const layout = (box, cols) => {
    const d = (c) => button(c, () => type(c), { cls: 'is-digit' });
    const s = (c) => button(c, () => type(c));
    const bk = button('⌫', () => type('', true), { title: T('back', 'Backspace'), np: 'back' });
    bk.dataset.hold = '1';
    let timer = 0;
    const stop = () => { clearTimeout(timer); clearInterval(timer); };
    bk.addEventListener('pointerdown', (e) => {
      if (!st) return;
      unstay();
      try { bk.setPointerCapture(e.pointerId); } catch { /* */ }
      type('', true);
      stop();
      timer = setTimeout(() => { timer = setInterval(() => (st && bk.isConnected ? type('', true) : stop()), 70); }, 450);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) bk.addEventListener(t, stop);
    const clear = button(T('clear', 'Clear'), () => { st.box.select?.(); type('', true); }, { cls: 'is-small', np: 'clear' });
    const abcKey = button('abc', abc, { cls: 'is-small', title: T('abc', 'Letter keyboard for this box'), np: 'abc' });
    const extra = [...new Set(((box.dataset.numpadKeys || '') + ' ' + (box.dataset.numpadUnits || '')).split(/\s+/).filter(Boolean))].map(s);
    const nextKey = (span) => button(T('next', 'Next'), next, { span, np: 'next' });
    const enterKey = (span) => button(T('enter', 'Enter'), enter, { cls: 'is-enter', span, np: 'enter' });
    if (cols === 5) {
      return [d('7'), d('8'), d('9'), bk, clear, d('4'), d('5'), d('6'), s('/'), s('('), d('1'), d('2'), d('3'), s('*'), s(')'),
        d('0'), s('.'), s('-'), s('+'), abcKey, ...extra,   // up to three extra keys share the row of Next and Enter
        nextKey(extra.length && extra.length <= 3 ? 1 : 2), enterKey(extra.length && extra.length <= 3 ? 4 - extra.length : 3)];
    }
    return [d('7'), d('8'), d('9'), s('/'), s('('), s(')'), bk, d('4'), d('5'), d('6'), s('*'), s('-'), s('+'), clear,
      d('1'), d('2'), d('3'), d('0'), s('.'), abcKey, ...extra, nextKey(2), enterKey(3)];
  };

  const viewport = () => {
    const v = win.visualViewport;
    return v ? { left: v.offsetLeft, top: v.offsetTop, width: v.width, height: v.height } : { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight };
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  const draw = (cols) => {
    st.layout = cols;
    st.keys.style.setProperty('--np-cols', cols);
    st.keys.replaceChildren(...layout(st.box, cols));
  };
  const at = (left, top) => { st.el.style.left = Math.round(left) + 'px'; st.el.style.top = Math.round(top) + 'px'; };

  /** Beside the box; the narrow tall pad first, the wide low one when the tall one has no room. */
  const place = () => {
    const view = viewport(), box = rectOf(st.box);
    let kept = null;
    try { kept = JSON.parse(store('sessionStorage', PLACE_KEY) || 'null'); } catch { /* */ }
    let spot = null;
    for (const cols of [5, 7]) {
      if (st.layout !== cols) draw(cols);
      const size = { width: st.el.offsetWidth, height: st.el.offsetHeight };
      if (kept) {
        const k = { left: clamp(kept.left, view.left, view.left + view.width - size.width), top: clamp(kept.top, view.top, view.top + view.height - size.height), ...size };
        if (size.width <= view.width && size.height <= view.height && !overlaps(k, box)) { at(k.left, k.top); return; }
      }
      spot = placePad(box, size, view);
      if (spot) { at(spot.left, spot.top); st.el.dataset.side = spot.side; return; }
    }
    // no side has room (a very small window): the far edge from the box, inside the window
    const h = st.el.offsetHeight, w = st.el.offsetWidth;
    at(clamp(box.left, view.left, view.left + view.width - w), box.top + box.height / 2 > view.top + view.height / 2 ? view.top : Math.max(view.top, view.top + view.height - h));
  };

  const track = () => {
    if (!st) return;
    const box = st.box;
    if (!box.isConnected || !box.getClientRects().length || box.disabled) {
      close();
      return;
    }
    const r = rectOf(box), v = viewport();
    const now = [r.left, r.top, r.width, r.height, v.left, v.top, v.width, v.height].map(Math.round).join();
    if (now !== st.last) { st.last = now; place(); }
    st.raf = requestAnimationFrame(track);
  };

  const grip = () => {
    const g = doc.createElement('div');
    g.className = 'cc-numpad-grip'; g.title = T('move', 'Drag to move the number pad');
    const x = button('✕', escape, { title: T('close', 'Close (Esc)'), np: 'esc' });
    g.append(doc.createElement('span'), x);
    let from = null;
    g.addEventListener('pointerdown', (e) => {
      if (e.target === x) return;
      from = { x: e.clientX - st.el.offsetLeft, y: e.clientY - st.el.offsetTop };
      try { g.setPointerCapture(e.pointerId); } catch { /* */ }
    });
    g.addEventListener('pointermove', (e) => {
      if (!from || !st) return;
      const view = viewport();
      const left = clamp(e.clientX - from.x, view.left, view.left + view.width - st.el.offsetWidth);
      const top = clamp(e.clientY - from.y, view.top, view.top + view.height - st.el.offsetHeight);
      at(left, top);
      store('sessionStorage', PLACE_KEY, JSON.stringify({ left, top }));
    });
    g.addEventListener('pointerup', () => { from = null; });
    g.addEventListener('pointercancel', () => { from = null; });
    return g;
  };

  function open(box) {
    if (st?.box === box) return true;
    close();
    if (!isNumberBox(box) || !mayOpen(mode(), sawKeyboard()) || letters === box) { unquiet(box); return false; }
    quiet(box);
    const wasType = box.getAttribute('type');
    if (wasType === 'number') box.type = 'text';   // a number box has no caret and takes no "-" on its own
    const el = doc.createElement('div');
    el.className = 'cc-numpad'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', T('title', 'Number pad'));
    // inside a dialog or popover the pad is part of it, so that it stays usable and a press on it is not "outside"
    const host = box.closest('dialog, [popover], [role="dialog"]') || doc.body;
    st = { box, el, keys: doc.createElement('div'), committed: box.value, wasType, layout: 0, last: '', raf: 0 };
    st.keys.className = 'cc-numpad-keys';
    el.append(grip(), st.keys);
    for (const t of ['pointerdown', 'mousedown']) el.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); });   // the keys never take the focus
    for (const t of ['pointerup', 'mouseup', 'click', 'contextmenu']) el.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
    host.append(el);
    if (el.showPopover) { el.popover = 'manual'; el.showPopover(); }   // the top layer: over dialogs, never clipped
    draw(5);
    if (doc.activeElement !== box) box.focus({ preventScroll: true });
    doc.documentElement.classList.add('cc-numpad-open');
    place();
    st.raf = requestAnimationFrame(track);
    return true;
  }

  function close(keepMode = false) {
    if (!st) return;
    const s = st;
    st = null;
    cancelAnimationFrame(s.raf);
    s.el.remove();
    if (s.wasType === 'number') s.box.type = 'number';
    if (!keepMode) unquiet(s.box); else delete s.box.dataset.npMode;
    doc.documentElement.classList.remove('cc-numpad-open');
  }

  /* ---- the page's listeners ---- */
  const touchy = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
  doc.addEventListener('pointerdown', (e) => {
    const t = e.composedPath()[0];
    if (!st?.el.contains(t)) unstay();
    if (st && (st.el.contains(t) || t === st.box)) return;
    if (st && st.box.labels && [...st.box.labels].some((l) => l.contains(t))) return;
    if (st) { commit(); close(); }
    if (armed) { unquiet(armed.box); armed = null; }
    if (!touchy(e) || !isNumberBox(t) || letters === t || !mayOpen(mode(), sawKeyboard())) return;
    quiet(t);   // before the tap gives the box the focus, so that no system keyboard comes
    armed = { box: t, id: e.pointerId, x: e.clientX, y: e.clientY, fresh: doc.activeElement !== t };
  }, true);
  doc.addEventListener('pointerup', (e) => {
    if (!armed || e.pointerId !== armed.id) return;
    if (Math.hypot(e.clientX - armed.x, e.clientY - armed.y) > 12) { unquiet(armed.box); armed = null; }
  }, true);
  // on the click, when the tap has given the box the focus and put the caret; a box tapped for the first time is taken whole,
  // so the first key replaces its value
  doc.addEventListener('click', (e) => {
    if (!armed || e.composedPath()[0] !== armed.box) return;
    const { box, fresh } = armed;
    armed = null;
    if (open(box) && fresh) box.select();
  }, true);
  doc.addEventListener('pointercancel', (e) => { if (armed && e.pointerId === armed.id) { unquiet(armed.box); armed = null; } }, true);
  // leaving the box takes the value, as leaving a typed box does (capture: before the box's own blur listener)
  doc.addEventListener('blur', (e) => { if (st && e.target === st.box) commit(); }, true);
  doc.addEventListener('focusin', (e) => { if (st && e.target !== st.box && !st.el.contains(e.target)) close(); }, true);
  doc.addEventListener('change', (e) => { if (st && e.target === st.box) st.committed = st.box.value; }, true);
  win.addEventListener('keydown', (e) => {
    // a key the pad did not send, from a real keyboard (a screen keyboard's composing keys do not count)
    if (!st || !e.isTrusted || e.key === 'Unidentified' || e.key === 'Process' || e.isComposing) return;
    if (mode() === 'auto') {
      store('sessionStorage', KBD_KEY, '1');
      if (store('sessionStorage', KBD_KEY) !== '1') typedOn = true;
    }
    close();
  }, true);

  pad = {
    open, close: () => { unstay(); close(); },
    get box() { return st?.box || null; },
    /** The tap that made the app load this module. */
    arrive(el) { if (isNumberBox(el)) setTimeout(() => { if (open(el)) el.select(); }, 100); },
  };
  if (first) pad.arrive(first);
  return pad;
}
