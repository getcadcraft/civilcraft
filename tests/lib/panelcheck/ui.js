/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the small form kit of the Control panel checks and the Fiber networks panels (0.12 EC.2 / EC.3). The only files of these two engines
 * that touch a page are ui.js and panel.js. tools/panels/sync.mjs copies THIS file into both add-ons' lib/ (lib/fiber has no copy of its own).
 * Text is always set as text, never as HTML. Tooltips are Bootstrap tooltips (never a native title); icons are Bootstrap Icons.
 *
 *   el(tag, attrs, …kids) · css(id, text) · fold(id, title, open, …kids) (the shell draws the caret at the right of every summary in an app page: right when closed, down when open; this file adds none)
 *   field({ label, unit, value, type, options, tip, hint, data, onchange, min, step, placeholder }) → <label>
 *   grid(…fields) · rowsTable({ cols, rows, onchange, add, remove, data, empty }) · table(rows, head) · badge(text, kind) · note(text, kind)
 *   button(label, onclick, { icon, data, kind }) · tips(root) (turns the tooltips on) · untips(root)
 */
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'className') n.className = v; else if (k.startsWith('on') && typeof v === 'function') n[k] = v;
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
export const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });

export const CSS = `
.ecp{display:grid;grid-template-columns:minmax(0,1fr);gap:.55rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.ecp p{white-space:normal;margin:.2rem 0}
.ecp details{border:1px solid var(--line,#7a8796);border-radius:4px;padding:.3rem .5rem;min-width:0}
.ecp details details{margin:.35rem 0}
.ecp summary{cursor:pointer;font-weight:600}
.ecp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.ecp-field{display:grid;gap:.1rem;min-width:0;align-content:start}
.ecp-field>span{font-size:.85em;opacity:.9;display:flex;gap:.3rem;align-items:center}
.ecp input,.ecp select{width:100%;box-sizing:border-box;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.2rem .3rem;font:inherit;min-width:0}
.ecp input[type=checkbox]{width:auto}
.ecp-field small{font-size:.75em;opacity:.85}
.ecp-wide{grid-column:1/-1}
.ecp-check{display:flex;gap:.4rem;align-items:center}
.ecp-note{margin:.2rem 0;font-size:.85em;opacity:.95}
.ecp-warn{color:#b45309}
.ecp-err{color:#b91c1c}
.ecp-ok{color:#15803d}
.ecp-table{width:100%;border-collapse:collapse;font-size:.85em}
.ecp-table{overflow-wrap:normal}
.ecp-table td:nth-child(3){min-width:11rem;overflow-wrap:break-word}
.ecp-table td:nth-child(-n+2),.ecp-table th:nth-child(-n+2){white-space:nowrap}
.ecp-table td,.ecp-table th{text-align:left;padding:.14rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;font-weight:400}
.ecp-table th{font-weight:600}
.ecp-scroll{overflow-x:auto;max-width:100%}
.ecp-rows{width:100%;border-collapse:collapse;font-size:.85em}
.ecp-rows th{font-weight:600;text-align:left;padding:.1rem .2rem;font-size:.9em}
.ecp-rows td{padding:.1rem .15rem;vertical-align:middle}
.ecp-rows input,.ecp-rows select{padding:.12rem .2rem}
.ecp-x{background:none;border:0;color:inherit;opacity:.7;cursor:pointer;padding:0 .15rem;font-size:1em;line-height:1}
.ecp-x:hover{opacity:1;color:#b91c1c}
.ecp-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.3rem 0;align-items:center}
.ecp-badge{display:inline-block;border-radius:999px;padding:0 .45rem;font-size:.8em;border:1px solid currentColor;white-space:nowrap}
.ecp-big{font-size:1.25em;font-weight:700}
.ecp-pic{width:100%;height:auto;max-height:26rem;background:#fff;color:#111;border-radius:4px;border:1px solid rgba(128,128,128,.3)}
.ecp-tip{cursor:help;opacity:.75}
.ecp h4{font-size:1em;margin:.5rem 0 .2rem;font-weight:700}
`;
export function css(id = 'ecp-css') { if (!document.getElementById(id)) document.head.append(el('style', { id }, CSS)); }

/** A Bootstrap tooltip on a small info icon. */
export const tip = (text) => (text ? el('i', { className: 'bi bi-info-circle ecp-tip', tabindex: '0', role: 'img', 'aria-label': text, 'data-bs-toggle': 'tooltip', 'data-bs-title': text }) : null);
export function tips(root) {
  const B = typeof window !== 'undefined' && window.bootstrap && window.bootstrap.Tooltip;
  if (!B) return;
  // i18n-ignore: an option name of the tooltip library
  for (const n of root.querySelectorAll('[data-bs-toggle="tooltip"]')) { try { B.getOrCreateInstance(n, { container: 'body', trigger: 'hover focus' }); } catch { /* a page without Bootstrap's script: the label still reads the text */ } }
}
export function untips(root) {
  const B = typeof window !== 'undefined' && window.bootstrap && window.bootstrap.Tooltip;
  if (!B) return;
  for (const n of root.querySelectorAll('[data-bs-toggle="tooltip"]')) { try { const i = B.getInstance(n); if (i) i.dispose(); } catch { /* gone already */ } }
}

export function fold(id, title, open, ...kids) {
  return el('details', { open: !!open, 'data-ecp-sec': id }, el('summary', {}, title), ...kids);
}

/** One labelled input. type: number | text | select | check. options: [[value, label]]. onchange(value) gets '' for an empty number. */
export function field({ label, unit = '', value = '', type = 'number', options = [], tip: tipText = '', hint = '', data = '', onchange, min, step = 'any', placeholder = '', wide = false }) {
  let input;
  if (type === 'select') { input = el('select', { 'data-ecp': data }, options.map(([v, l]) => el('option', { value: v }, l))); input.value = String(value ?? ''); }
  else if (type === 'check') { input = el('input', { type: 'checkbox', 'data-ecp': data }); input.checked = !!value; }
  else input = el('input', { type, step: type === 'number' ? step : null, min: min ?? null, 'data-ecp': data, placeholder: placeholder || null, value: value === null || value === undefined ? '' : String(value) });
  input.onchange = () => { if (onchange) onchange(type === 'check' ? input.checked : type === 'number' ? (input.value.trim() === '' || !Number.isFinite(Number(input.value)) ? '' : Number(input.value)) : input.value); };
  const head = el('span', {}, label + (unit ? ' (' + unit + ')' : ''), tip(tipText));
  if (type === 'check') return el('label', { className: 'ecp-field ecp-check' + (wide ? ' ecp-wide' : '') }, input, head);
  return el('label', { className: 'ecp-field' + (wide ? ' ecp-wide' : '') }, head, input, hint ? el('small', {}, hint) : null);
}
export const grid = (...fields) => el('div', { className: 'ecp-grid' }, fields);

/**
 * An editable list. cols: [{ key, label, type ('number' | 'text' | 'select'), options, tip, width }]; rows: [object] (edited in place);
 * onchange() after any edit; add = label of the add button; removeLabel = the accessible name of a row's remove button.
 */
export function rowsTable({ cols, rows, onchange, add, removeLabel = '', data = '', blank = () => ({}), max = 200 }) {
  const wrap = el('div', { className: 'ecp-scroll' });
  const draw = () => {
    const body = rows.map((r, i) => el('tr', { 'data-ecp-row': data + ':' + i }, cols.map((c) => {
      let input;
      if (c.type === 'select') { input = el('select', { 'data-ecp-cell': data + ':' + i + ':' + c.key, 'aria-label': c.label }, c.options.map(([v, l]) => el('option', { value: v }, l))); input.value = String(r[c.key] ?? ''); }
      else input = el('input', { type: c.type || 'number', step: c.type === 'text' ? null : 'any', 'data-ecp-cell': data + ':' + i + ':' + c.key, 'aria-label': c.label, value: r[c.key] === null || r[c.key] === undefined ? '' : String(r[c.key]) });
      input.onchange = () => { r[c.key] = c.type === 'text' || c.type === 'select' ? input.value : (input.value.trim() === '' || !Number.isFinite(Number(input.value)) ? '' : Number(input.value)); onchange(); };
      return el('td', { style: c.width ? 'width:' + c.width : null }, input);
    }), el('td', { style: 'width:1.4rem' }, el('button', { type: 'button', className: 'ecp-x', 'aria-label': removeLabel, 'data-ecp-del': data + ':' + i, onclick: () => { rows.splice(i, 1); draw(); onchange(); } }, icon('x')))));
    wrap.replaceChildren(
      rows.length ? el('table', { className: 'ecp-rows' }, el('thead', {}, el('tr', {}, cols.map((c) => el('th', {}, c.label, c.tip ? ' ' : '', tip(c.tip))), el('th', {}))), el('tbody', {}, body)) : null,
      el('div', { className: 'ecp-row' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ecp-add': data, onclick: () => { if (rows.length < max) { rows.push(blank()); draw(); onchange(); } } }, icon('plus'), ' ', add)));
    tips(wrap);
  };
  draw();
  return wrap;
}

export const table = (rows, head = null) => el('div', { className: 'ecp-scroll' }, el('table', { className: 'ecp-table' }, head ? el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))) : null, el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, (r.cells || r).map((c) => el('td', {}, c ?? '')))))));
export const badge = (text, kind = '') => el('span', { className: 'ecp-badge' + (kind ? ' ecp-' + kind : '') }, text);
export const note = (text, kind = '') => el('p', { className: 'ecp-note' + (kind ? ' ecp-' + kind : '') }, text);
export const button = (label, onclick, { icon: ic = '', data = '' } = {}) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ecp-act': data, onclick }, ic ? [icon(ic), ' '] : null, label);

/** Ask for one file and hand its text to `then`. */
export function openFile(accept, then) {
  const i = el('input', { type: 'file', accept, style: 'display:none' });
  i.onchange = async () => { const f = i.files && i.files[0]; i.remove(); if (f && f.size < 5e6) then(await f.text(), f.name); };
  document.body.append(i); i.click();
}

const NS = 'http://www.w3.org/2000/svg';
export const sv = (name, attrs = {}, text = null) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, String(v)); if (text !== null) n.textContent = text; return n; };
