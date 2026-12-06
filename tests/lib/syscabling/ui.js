/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — small page builders shared by the panel and its tabs (0.13 LVS). The only DOM code of lib/syscabling besides panel.js and the tab files.
 * Text is always set as text, never as HTML. Bootstrap 5.3 classes; tooltips are `data-bs-title` (the app's own tooltip engine); icons are `bi bi-…`.
 */
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') n.className = v;
    else if (k.startsWith('on') && typeof v === 'function') n[k] = v;
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
// i18n-ignore: a CSS class prefix
export const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });
export const tip = (text) => ({ 'data-bs-toggle': 'tooltip', 'data-bs-title': text, 'aria-label': text });

export const CSS = `
.sc-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.sc-panel p{white-space:normal;margin:.2rem 0}
.sc-panel details{border:1px solid var(--line,#7a8796);border-radius:4px;padding:.3rem .5rem}
.sc-panel summary{font-weight:600}
.sc-tabs{display:flex;flex-wrap:wrap;gap:.25rem}
.sc-tabs button{border:1px solid var(--line,#7a8796);background:transparent;color:inherit;border-radius:4px;padding:.15rem .5rem;font-size:.9em}
.sc-tabs button[aria-selected=true]{background:#2f6fd8;border-color:#2f6fd8;color:#fff}
.sc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.sc-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
.sc-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.sc-field>span{font-size:.85em;opacity:.85}
.sc-panel input:not([type=checkbox]),.sc-panel select,.sc-panel textarea{width:100%;box-sizing:border-box;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.2rem .3rem;font:inherit}
.sc-panel textarea{resize:vertical;font-family:ui-monospace,monospace;font-size:.9em}
.sc-wide{grid-column:1/-1}
.sc-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.sc-warn{color:#b45309}.sc-err{color:#b91c1c}.sc-ok{color:#15803d}.sc-info{color:#475569}
.sc-scroll{overflow-x:auto;max-width:100%}
.sc-table{width:100%;border-collapse:collapse;font-size:.85em}
.sc-table td,.sc-table th{text-align:left;padding:.15rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;white-space:normal;overflow-wrap:break-word;word-break:normal}
.sc-table th{font-weight:600;font-size:.95em}
.sc-set{display:grid;gap:.1rem;padding:.25rem 0;border-bottom:1px solid rgba(128,128,128,.25)}
.sc-set .sc-row{margin:0}
.sc-set input{max-width:7rem}
.sc-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.3rem 0;align-items:center}
.sc-x{border:0;background:none;color:inherit;opacity:.7;padding:0 .25rem;line-height:1;cursor:pointer;font-size:.95em}
.sc-x:hover{opacity:1;color:#b91c1c}
.sc-badge{display:inline-block;border-radius:999px;padding:0 .45rem;font-size:.8em;border:1px solid currentColor;white-space:nowrap}
.sc-panel h4{font-size:1em;margin:.6rem 0 .2rem;font-weight:600}
.sc-btn{white-space:normal;text-align:left}
`;

/** A folding block. The app draws the caret itself, at the far right of the summary (closed points right, open points down): none is made here. */
export function section(title, body, open = false, attrs = {}) {
  const d = el('details', attrs, el('summary', {}, title), body);
  if (open) d.open = true;
  return d;
}
export const field = (label, input, cls = '') => el('label', { className: 'sc-field ' + cls }, el('span', {}, label), input);
/** A select: options [[value, label]] or values. */
export function select(options, value, attrs = {}) {
  const n = el('select', attrs, options.map((o) => (Array.isArray(o) ? el('option', { value: o[0] }, o[1]) : el('option', { value: o }, o))));
  if (value !== undefined && value !== null) n.value = String(value);
  return n;
}
export function button(label, iconName, onclick, attrs = {}) {
  return el('button', { type: 'button', className: 'btn btn-sm btn-primary sc-btn', onclick, ...attrs }, iconName ? icon(iconName) : null, iconName ? ' ' : null, label);
}
export const removeX = (label, onclick) => el('button', { type: 'button', className: 'shell-x sc-x', onclick, ...tip(label) }, icon('x-lg'));
export const num = (n, dp = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: dp }));
/** A table: head = [text], rows = [[cell (text | node)]]. */
export function table(head, rows, attrs = {}) {
  return el('div', { className: 'sc-scroll' }, el('table', { className: 'sc-table', ...attrs }, el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))), el('tbody', {}, rows.map((r) => el('tr', { ...(r.attrs || {}) }, r.map((c) => el('td', {}, c)))))));
}
export const sevClass = (s) => (s === 'error' ? 'sc-err' : s === 'warn' ? 'sc-warn' : s === 'ok' ? 'sc-ok' : 'sc-info');
