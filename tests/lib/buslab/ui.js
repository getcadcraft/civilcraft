/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the small page helpers the Bus analysis and Test bench panels share (0.12 EC.20 / EC.21). The only shared file that touches
 * a page. Bootstrap 5.3 classes and Bootstrap tooltips (never a native title), Bootstrap Icons, form fields on white, the caret at the
 * right of every folding header (closed points right, open points down). Text is always set as text, never as HTML.
 *
 *   el(tag, attrs, ...kids)   css(id, text)   tabs(root, ns, [{ id, title, render(body) }])   fold(title, open, ...kids)
 *   table(heads, rows, opts)   plot(series, opts) → svg   field(label, control, hint)   tip(node, text)   button(label, icon, onClick, attrs)
 *   parseHex(text) → Uint8Array   toHex(bytes, sep)   pickFile(accept) → { name, bytes, text() }   fmt(n, digits)
 */
import { msg } from './messages.js';
const NS = 'http://www.w3.org/2000/svg';
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'className') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}, text = null) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== null) n.textContent = text; return n; };

export const CSS = `
.bl-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.bl-panel p{white-space:normal;margin:.2rem 0}
.bl-panel .nav-tabs{flex-wrap:wrap;gap:.1rem;font-size:.92em}
.bl-panel .nav-tabs .nav-link{padding:.2rem .5rem;cursor:pointer}
.bl-panel input,.bl-panel select,.bl-panel textarea{background:#fff;color:#111}
.bl-panel .btn.btn-sm{font-size:.85rem;font-weight:500;padding:.2rem .5rem;width:auto;min-height:0;line-height:1.3}
.bl-panel textarea{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.85em}
.bl-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.35rem 0}
.bl-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
.bl-field{display:grid;gap:.1rem;min-width:0;align-content:start}
.bl-field>span{font-size:.85em;opacity:.85}
.bl-field small{font-size:.78em;opacity:.8}
.bl-wide{grid-column:1/-1}
.bl-row{display:flex;flex-wrap:wrap;gap:.35rem;margin:.3rem 0;align-items:center}
.bl-note{font-size:.85em;opacity:.9}
.bl-ok{color:#15803d}.bl-bad{color:#b91c1c}.bl-warn{color:#b45309}
.bl-fold{border:1px solid var(--line,#7a8796);border-radius:4px;padding:.25rem .5rem}
.bl-fold>summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.bl-fold>summary::-webkit-details-marker{display:none}
.bl-fold>summary .bi{transition:transform .12s}
.bl-fold[open]>summary .bi{transform:rotate(90deg)}
.bl-scroll{max-height:17rem;overflow:auto}
.bl-panel table{font-size:.85em;margin:0}
.bl-panel table td,.bl-panel table th{padding:.1rem .3rem;vertical-align:top}
.bl-panel table th{overflow-wrap:normal;word-break:normal;white-space:nowrap}
.bl-panel table.bl-nowrap{display:block;overflow-x:auto;max-width:100%}
.bl-nowrap td{white-space:nowrap;overflow-wrap:normal;word-break:normal}
.bl-mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em}
.bl-plot{width:100%;height:auto;background:rgba(128,128,128,.08);border-radius:4px}
.bl-x{border:0;background:none;padding:0 .2rem;line-height:1;opacity:.7;font-size:.9em;color:inherit}
.bl-x:hover{opacity:1}
.bl-pick{cursor:pointer}
.bl-pick.table-active{font-weight:600}
.bl-canvas{max-width:100%;height:auto;image-rendering:pixelated;border:1px solid rgba(128,128,128,.4)}
`;
export function css(id, text = CSS) {
  if (document.getElementById(id)) return null;
  const s = el('style', { id }); s.textContent = text; document.head.append(s); return s;
}

/** Bootstrap tooltip on a node (never a native title). */
export function tip(node, text) {
  if (!text) return node;
  node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); node.setAttribute('aria-label', text);
  try { const B = globalThis.bootstrap; if (B && B.Tooltip) B.Tooltip.getOrCreateInstance(node, { container: 'body', trigger: 'hover focus' }); } catch { /* no Bootstrap script on this page: the label still reads */ } // i18n-ignore: tooltip option and CSS class names
  return node;
}
export function button(label, icon, onClick, attrs = {}) {
  return el('button', { type: 'button', className: 'btn btn-sm ' + (attrs.primary ? 'btn-primary' : 'btn-outline-secondary'), onclick: onClick, ...attrs, primary: null }, icon ? el('i', { className: 'bi bi-' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, label); // i18n-ignore: tooltip option and CSS class names
}
export function field(label, control, hint = null, wide = false) {
  if (!control.className) control.className = control.tagName === 'SELECT' ? 'form-select form-select-sm' : 'form-control form-control-sm';
  return el('label', { className: 'bl-field' + (wide ? ' bl-wide' : '') }, el('span', { text: label }), control, hint ? el('small', { text: hint }) : null);
}
export function select(options, value, attrs = {}) {
  const s = el('select', { className: 'form-select form-select-sm', ...attrs });
  for (const o of options) { const [v, text] = Array.isArray(o) ? o : [o, o]; s.append(el('option', { value: v, text, selected: String(v) === String(value) })); }
  return s;
}
/** A folding section: the caret sits at the right of the header, points right when closed and down when open. */
export function fold(title, open, ...kids) {
  return el('details', { className: 'bl-fold', open: !!open }, el('summary', {}, el('span', { text: title }), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
}
/** Tabs (Bootstrap nav-tabs). Each body is rendered the first time its tab is shown. → { show(id), body(id), current() } */
export function tabs(root, ns, list) {
  const nav = el('ul', { className: 'nav nav-tabs', role: 'tablist' }), bodies = new Map(), links = new Map(), done = new Set();
  let cur = null;
  const show = (id) => {
    if (!bodies.has(id)) return;
    cur = id;
    for (const [k, a] of links) { a.classList.toggle('active', k === id); a.setAttribute('aria-selected', k === id ? 'true' : 'false'); }
    for (const [k, b] of bodies) b.hidden = k !== id;
    if (!done.has(id)) { done.add(id); list.find((x) => x.id === id).render(bodies.get(id)); }
  };
  for (const t of list) {
    const a = el('a', { className: 'nav-link', role: 'tab', tabindex: '0', ['data-' + ns + '-tab']: t.id, text: t.title, onclick: () => show(t.id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(t.id); } } });
    links.set(t.id, a); nav.append(el('li', { className: 'nav-item', role: 'presentation' }, a));
    const b = el('div', { ['data-' + ns + '-body']: t.id, role: 'tabpanel', hidden: true }); bodies.set(t.id, b);
  }
  root.append(nav, ...bodies.values());
  show(list[0].id);
  return { show, body: (id) => bodies.get(id), current: () => cur };
}
export function table(heads, rows, { max = 300, mono = [], onPick = null, attrs = {}, nowrap = false } = {}) {
  const t = el('table', { className: 'table table-sm' + (nowrap ? ' bl-nowrap' : ''), ...attrs }), tb = el('tbody');
  if (heads) t.append(el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col', text: h })))));
  rows.slice(0, max).forEach((r, i) => {
    const cells = Array.isArray(r) ? r : r.cells;
    const tr = el('tr', { className: (r.className || '') + (onPick ? ' bl-pick' : '') }, cells.map((c, j) => (c instanceof Node ? el('td', {}, c) : el('td', { className: mono.includes(j) ? 'bl-mono' : null, text: c === null || c === undefined ? '' : String(c) }))));
    if (onPick) tr.addEventListener('click', () => { for (const x of tb.children) x.classList.remove('table-active'); tr.classList.add('table-active'); onPick(i, r); });
    tb.append(tr);
  });
  t.append(tb);
  return t;
}
export const fmt = (v, d = 4) => (typeof v !== 'number' ? String(v) : !Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(Math.max(0, d - 1)) : String(Number(v.toPrecision(Math.max(1, d + 1)))));

const INK = ['#2563eb', '#dc2626', '#16a34a', '#c026d3', '#d97706', '#0891b2'];
/** "Nice" tick step: 1, 2 or 5 times a power of ten (the usual chart rule). */
export function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
/** A line plot. series = [{ name, x: number[], y: number[], step? }] → an svg with axes, ticks and a legend. */
export function plot(series, { xlabel = '', ylabel = '', w = 640, h = 260, attrs = {} } = {}) {
  const svg = sv('svg', { viewBox: `0 0 ${w} ${h}`, class: 'bl-plot', role: 'img', ...attrs });
  const L = 56, R = 10, T = 10, B = 34;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of series) for (let i = 0; i < s.x.length; i++) { const x = s.x[i], y = s.y[i]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (x1 === x0) x1 = x0 + 1;
  if (y1 === y0) { y1 += 1; y0 -= 1; }
  const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (w - L - R), Y = (y) => h - B - ((y - y0) / (y1 - y0)) * (h - T - B);
  for (const v of niceTicks(y0, y1)) { svg.append(sv('line', { x1: L, x2: w - R, y1: Y(v), y2: Y(v), stroke: 'currentColor', 'stroke-opacity': 0.15 })); svg.append(sv('text', { x: L - 5, y: Y(v) + 4, 'font-size': 11, 'text-anchor': 'end', fill: 'currentColor' }, fmt(v, 3))); }
  for (const v of niceTicks(x0, x1, 6)) { svg.append(sv('line', { x1: X(v), x2: X(v), y1: T, y2: h - B, stroke: 'currentColor', 'stroke-opacity': 0.15 })); svg.append(sv('text', { x: X(v), y: h - B + 14, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor' }, fmt(v, 3))); }
  svg.append(sv('rect', { x: L, y: T, width: w - L - R, height: h - T - B, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.5 }));
  series.forEach((s, k) => {
    const n = s.x.length, stride = Math.max(1, Math.floor(n / 4000));
    let d = '', prev = null;
    for (let i = 0; i < n; i += stride) {
      if (!Number.isFinite(s.y[i])) continue;
      const px = X(s.x[i]).toFixed(1), py = Y(s.y[i]).toFixed(1);
      d += prev === null ? `M${px},${py}` : s.step ? `H${px}V${py}` : `L${px},${py}`; prev = py;
    }
    svg.append(sv('path', { d, fill: 'none', stroke: s.color || INK[k % INK.length], 'stroke-width': 1.4, 'data-series': s.name || '' }));
    if (s.name) svg.append(sv('text', { x: L + 6 + (k % 3) * ((w - L - R) / 3), y: T + 13 + Math.floor(k / 3) * 13, 'font-size': 11, fill: s.color || INK[k % INK.length] }, s.name));
  });
  if (xlabel) svg.append(sv('text', { x: (L + w - R) / 2, y: h - 4, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor' }, xlabel));
  if (ylabel) svg.append(sv('text', { x: 12, y: (T + h - B) / 2, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor', transform: `rotate(-90 12 ${(T + h - B) / 2})` }, ylabel));
  return svg;
}

export function parseHex(text) {
  const s = String(text || '').replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (s.length % 2) throw new Error(msg('busanalysis.m.lab.ui.odd_number_of_hex_digits'));
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}
export const toHex = (bytes, sep = ' ') => Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(sep);

export function pickFile(accept, maxBytes = 64e6) {
  return new Promise((resolve) => {
    const inp = el('input', { type: 'file', accept });
    inp.addEventListener('change', async () => { const f = inp.files && inp.files[0]; if (!f || f.size > maxBytes) { resolve(null); return; } const bytes = new Uint8Array(await f.arrayBuffer()); resolve({ name: f.name, bytes, text: () => new TextDecoder().decode(bytes) }); });
    inp.click();
  });
}
/** A status line the tests and screen readers read. */
export function statusLine(ns) { return el('p', { className: 'bl-note', role: 'status', ['data-' + ns + '-status']: '' }); }
