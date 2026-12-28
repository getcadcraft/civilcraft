/* SPDX-License-Identifier: Apache-2.0 */
/**
 * len-box.js — MW.1780: a number box whose label names a length unit also reads a typed unit, a sign and a sum, when the host
 * app gives a reader. The box then shows the answer in its own unit, so the code that reads the box stays as it was.
 *
 *   lenBox(input, { read, unit, refuse }) → input
 *     read(text, unit) → { ok: true, value (in `unit`) } | { ok: false, why (a line for the person) }; without it the box is left as it is
 *     unit: 'mm' | 'm' | …  the box's own unit (a bare number is in it);  refuse(why) shows the line; the old value is put back
 * Call it before the box gets its own change listeners (a refused value never reaches them).
 */
export function lenBox(input, { read, unit = 'm', refuse = () => {} } = {}) {
  if (!read || !input) return input;
  input.type = 'text';
  input.setAttribute('inputmode', 'text');
  input.setAttribute('data-len-box', unit);
  let good = input.value;
  const keepGood = () => { good = input.value; };
  input.addEventListener('focus', keepGood);
  // half-typed text ("2400/", "12'") is not handed on
  input.addEventListener('input', (e) => { const s = input.value.trim(); if (s !== '' && !/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s)) e.stopImmediatePropagation(); });
  input.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'Enter' && e.key !== 'Tab') e.stopPropagation(); });
  input.addEventListener('change', (e) => {
    const s = input.value.trim();
    if (s === '') { good = ''; return; }
    const r = read(s, unit);
    if (!r.ok) { e.stopImmediatePropagation(); input.value = good; refuse(r.why); return; }
    input.value = String(Math.round(r.value * 1e6) / 1e6);
    good = input.value;
  });
  return input;
}
