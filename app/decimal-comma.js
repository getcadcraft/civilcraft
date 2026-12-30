/* SPDX-License-Identifier: Apache-2.0 */
/**
 * decimal-comma.js — a number box (<input type="number">) reads a typed decimal comma. An English browser drops the comma there,
 * so "1,5" becomes 15. While such a box has the focus it is a text box that answers like a number box, read through units.js
 * readCommas; it is a number box again when the focus leaves. A browser set to a comma language takes the comma itself and is
 * left alone. The number boxes of PartCraft's and ModelCraft's decimal-comma.js, here in every language. Text boxes read their
 * commas where their value is read. A box the number pad has (numpad.js: no comma key) is left to the pad.
 *
 *   mount(where)   every number box in a document reads so when it takes the focus
 */
import { readCommas } from './units.js';

const FLOAT = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const native = (el) => Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
const routed = new WeakSet();
const onPad = (el) => el.dataset?.npMode !== undefined;   // the number pad is open on it, or about to be
const isNumberBox = (el) => el?.tagName === 'INPUT' && el.type === 'number';
const browserTakesComma = () => new Intl.NumberFormat().format(1.5).includes(',');

/** One arrow press, by the box's own step, min and max (a text box has no arrows of its own). */
function stepped(el, up) {
  const p = el.ownerDocument.createElement('input');
  p.type = 'number';
  p.min = el.min; p.max = el.max; p.step = el.step === 'any' ? '' : el.step;
  p.value = el.value || '0';
  if (up) p.stepUp(); else p.stepDown();
  return p.value;
}

const fire = (el, type) => el.dispatchEvent(new (el.ownerDocument.defaultView.Event)(type, { bubbles: true }));

function numberAsText(el) {
  const d = native(el), inputmode = el.getAttribute('inputmode'), pad = el.getAttribute('data-numpad'), width = el.style.width, px = el.offsetWidth;
  el.type = 'text';
  if (inputmode === null) el.setAttribute('inputmode', 'decimal');
  if (pad === null) el.setAttribute('data-numpad', '');   // the number pad (numpad.js) still serves it
  if (px) el.style.width = px + 'px';   // style sheets size number boxes by their type
  const number = () => { const s = readCommas(d.get.call(el).trim()); return FLOAT.test(s) ? s : ''; };   // as a number box: "" when it is no number
  // the pad builds its entry key by key from the value: it must get a half-typed "-" or "." back, or ".5" would become 5
  const read = () => (onPad(el) && !d.get.call(el).includes(',') ? d.get.call(el) : number());
  Object.defineProperties(el, {
    value: { configurable: true, get: read, set: (v) => d.set.call(el, v) },
    valueAsNumber: { configurable: true, get: () => (read() === '' ? NaN : Number(read())) },
    validity: { configurable: true, get: () => { const bad = d.get.call(el).trim() !== '' && read() === ''; return { badInput: bad, valid: !bad }; } },
  });
  const key = (e) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    d.set.call(el, stepped(el, e.key === 'ArrowUp'));
    fire(el, 'input'); fire(el, 'change');
  };
  // as a number box, it takes no letters
  const only = (e) => { const s = e.data ?? e.dataTransfer?.getData('text/plain'); if (s && /[^\d.,eE+\-\s]/.test(s)) e.preventDefault(); };
  const leave = () => {
    if (el.ownerDocument.activeElement === el) return;   // the window lost the focus, not the box
    const raw = d.get.call(el), v = number();
    if (v === '' && raw.trim() !== '') return;   // not a number: keep what was typed in view, and read it as none
    el.removeEventListener('focusout', leave);
    el.removeEventListener('keydown', key);
    el.removeEventListener('beforeinput', only);
    delete el.value; delete el.valueAsNumber; delete el.validity;
    el.type = 'number';
    d.set.call(el, v === '' ? '' : String(Number(v)));
    if (inputmode === null) el.removeAttribute('inputmode');
    if (pad === null) el.removeAttribute('data-numpad');
    el.style.width = width;
    routed.delete(el);
  };
  routed.add(el);
  el.addEventListener('keydown', key);
  el.addEventListener('beforeinput', only);
  el.addEventListener('focusout', leave);
}

export function mount(where, { browserComma = browserTakesComma() } = {}) {
  if (browserComma) return;
  let onArrows = null;   // the box whose own arrows were pressed: it stays a number box
  let pressed = null;    // the box under the pointer press that is giving the focus
  const plain = (el) => isNumberBox(el) && !el.readOnly;
  where.addEventListener('pointerdown', (e) => {
    const el = e.target;
    onArrows = pressed = null;
    if (!isNumberBox(el)) return;
    pressed = el;
    const s = el.ownerDocument.defaultView.getComputedStyle(el), rtl = s.direction === 'rtl';
    // the arrows sit inside the padding and are under 20 px wide; a tap meets no arrows
    const zone = (parseFloat(rtl ? s.paddingLeft : s.paddingRight) || 0) + 20;
    const finger = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!finger && (rtl ? e.offsetX < zone : e.offsetX > el.clientWidth - zone)) onArrows = el;
    else if (el.ownerDocument.activeElement === el && plain(el)) numberAsText(el);   // pressed again after its arrows
  }, true);
  where.addEventListener('pointerup', () => { pressed = null; }, true);
  // after its arrows the box is still a number box: typing a number starts it again, as after Tab
  where.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!/^[\d.,-]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || !plain(el)) return;
    numberAsText(el);
    el.select();
  }, true);
  where.addEventListener('focusin', (e) => {
    const el = e.target, arrows = onArrows === el, byPointer = pressed === el;
    onArrows = pressed = null;
    if (arrows || !plain(el) || routed.has(el) || onPad(el)) return;
    numberAsText(el);
    el.select();   // a change of type drops the caret at the start
    if (byPointer) el.addEventListener('mouseup', (m) => m.preventDefault(), { once: true });
  }, true);
}
