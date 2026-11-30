/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the calculation-sheet panel shared by the Fields and Coupled physics add-ons (0.12 EC.9, EC.10), the same in every host.
 * It draws a list of calculators given as data (tools.js): pick one, fill its boxes, press Calculate, read the rows, the checks against
 * closed forms, the pictures and the warnings, and save them as CSV. The only file that touches a page, and only inside mountPanel().
 * Text is always set as text, never as HTML. ONE source: lib/emfields/panel.js (the sync script copies it into both add-ons).
 *
 * mountPanel(root, { ns, tools, t(key, vars), storage: { get, set }, download(name, text, type), status?(text) })
 *   → { run() → result, set(toolId, values), state(), unmount() }
 * keysFor(ns, tool, result) lists every text key a tool and one of its results use (the tests check the language file with it).
 */
const NS = 'http://www.w3.org/2000/svg';
const INK = ['#1f6feb', '#d1242f', '#1a7f37', '#9a6700', '#8250df'];
const CSS = `
.cs-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.55rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere;padding:.25rem}
.cs-panel p{white-space:normal;margin:.15rem 0}
.cs-panel details{border:1px solid var(--line,#7a8796);border-radius:4px;padding:.3rem .5rem}
.cs-panel summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.cs-panel summary::-webkit-details-marker{display:none}
.cs-panel summary .cs-caret{transition:transform .12s;font-size:.9em}
.cs-panel details[open]>summary .cs-caret{transform:rotate(90deg)}
.cs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.cs-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.cs-field>span{font-size:.85em;opacity:.9}
.cs-field input,.cs-field select,.cs-field textarea{width:100%;box-sizing:border-box;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.2rem .3rem;font:inherit}
.cs-field textarea{resize:vertical;font-family:ui-monospace,monospace;font-size:.85em}
.cs-wide{grid-column:1/-1}
.cs-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.cs-warn{color:#b45309}.cs-err{color:#b91c1c}.cs-good{color:#15803d}
.cs-table{width:100%;border-collapse:collapse;font-size:.9em;table-layout:auto}
.cs-table td,.cs-table th{text-align:left;padding:.14rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;font-weight:normal}
.cs-table th{font-size:.85em;opacity:.8}
.cs-table td.cs-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cs-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.1rem 0;align-items:center}
.cs-plot{width:100%;height:auto;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:4px;display:block}
.cs-fig{margin:.5rem 0 0}.cs-fig figcaption{font-size:.85em;opacity:.9;margin-bottom:.15rem}
.cs-legend{display:flex;flex-wrap:wrap;gap:.2rem .8rem;font-size:.8em;margin-top:.15rem}
.cs-legend i{display:inline-block;width:.9em;height:.25em;margin-right:.3em;vertical-align:middle}
.cs-notice{font-size:.8em;opacity:.85;border-left:3px solid #9a6700;padding-left:.4rem}
`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}, text = null) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== null) n.textContent = text; return n; };

/** A number as a person reads it: d significant digits (0 = whole number), no trailing zeros. */
export function fmt(v, d = 4) {
  if (typeof v !== 'number' || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (d === 0) return String(Math.round(v));
  const a = Math.abs(v); if (a !== 0 && (a < 1e-4 || a >= 1e7)) return v.toExponential(Math.max(1, d - 1)).replace('e+', 'e').replace('-', '−').replace('e-', 'e−');
  return String(Number(v.toPrecision(d))).replace('-', '−');
}

/** Every text key a tool and one result of it use. */
export function keysFor(ns, tool, result = null) {
  const p = ns + '.' + tool.id + '.', out = [ns + '.tool.' + tool.id, p + 'intro'];
  for (const f of tool.fields) { out.push(p + 'f.' + f.key); if (f.type === 'select') for (const o of f.options) out.push(p + 'o.' + f.key + '.' + o); if (f.type === 'table') out.push(p + 'h.' + f.key); }
  if (result) {
    for (const r of result.rows || []) { if (r.id) out.push(p + 'r.' + r.id); if (r.suffix) out.push(p + 'r.' + r.suffix); }
    for (const c of result.checks || []) out.push(p + 'c.' + c.id);
    for (const n of result.notes || []) out.push(p + 'n.' + n);
    for (const w of result.problems || []) if (w.id) out.push(p + 'w.' + w.id);
    for (const g of result.plots || []) { out.push(p + 'p.' + g.id); for (const s of g.series || []) out.push(p + 'p.' + g.id + '.' + s.id); if (g.x) out.push(p + 'a.' + g.x); if (g.y) out.push(p + 'a.' + g.y); }
  }
  return out;
}
export const UI_KEYS = ['name', 'notice', 'ui.tool', 'ui.inputs', 'ui.results', 'ui.run', 'ui.reset', 'ui.csv', 'ui.checks', 'ui.checks.note', 'ui.quantity', 'ui.value', 'ui.got', 'ui.want', 'ui.diff', 'ui.working', 'ui.done', 'ui.failed', 'ui.empty', 'ui.warnings', 'ui.notes', 'ui.saved', 'ui.reset.done'];

/** The rows, checks and curves of a result as CSV text (cells a spreadsheet would run as a formula are quoted with a leading apostrophe). */
export function toCsv(ns, tool, result, t) {
  const cell = (x) => { let s = typeof x === 'number' ? String(x) : String(x ?? ''); if (typeof x !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const p = ns + '.' + tool.id + '.', lines = [[t(ns + '.tool.' + tool.id)], [t(ns + '.ui.quantity'), t(ns + '.ui.value'), '']];
  for (const r of result.rows || []) lines.push([(r.id ? t(p + 'r.' + r.id) : r.label) + (r.suffix ? ' ' + t(p + 'r.' + r.suffix) : ''), r.v, r.unit || '']);
  if ((result.checks || []).length) { lines.push([], [t(ns + '.ui.checks'), t(ns + '.ui.got'), t(ns + '.ui.want')]); for (const c of result.checks) lines.push([t(p + 'c.' + c.id), c.got, c.want, c.unit || '']); }
  for (const g of result.plots || []) if (g.kind === 'xy' || g.kind === 'polar') for (const s of g.series) { lines.push([], [t(p + 'p.' + g.id) + ': ' + t(p + 'p.' + g.id + '.' + s.id)]); for (const pt of s.pts) lines.push([pt[0], Number.isFinite(pt[1]) ? pt[1] : '']); }
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

// ---- pictures ----------------------------------------------------------------------------------------------------------
function ticks(lo, hi, n = 5) {
  if (!(hi > lo)) { hi = lo + 1; }
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw, out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
function plotXY(g, label) {
  const W = 420, H = 260, L = 52, R = 12, T = 10, B = 36, svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cs-plot', role: 'img' });
  const all = g.series.flatMap((s) => s.pts).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!all.length) return svg;
  let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  if (x1 === x0) x1 = x0 + 1; if (y1 === y0) { y1 = y0 + Math.abs(y0 || 1) * 0.5; y0 -= Math.abs(y0 || 1) * 0.5; }
  const py = (y1 - y0) * 0.05; y0 -= py; y1 += py;
  const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - R), Y = (y) => H - B - (y - y0) / (y1 - y0) * (H - T - B);
  for (const v of ticks(x0, x1)) { svg.append(sv('line', { x1: X(v), y1: T, x2: X(v), y2: H - B, stroke: '#ddd', 'stroke-width': 1 }), sv('text', { x: X(v), y: H - B + 13, 'font-size': 10, 'text-anchor': 'middle', fill: '#333' }, fmt(v, 4))); }
  for (const v of ticks(y0, y1)) { svg.append(sv('line', { x1: L, y1: Y(v), x2: W - R, y2: Y(v), stroke: v === 0 ? '#999' : '#ddd', 'stroke-width': 1 }), sv('text', { x: L - 4, y: Y(v) + 3, 'font-size': 10, 'text-anchor': 'end', fill: '#333' }, fmt(v, 4))); }
  svg.append(sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'none', stroke: '#666', 'stroke-width': 1 }));
  g.series.forEach((s, k) => { const pts = s.pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])); svg.append(sv('polyline', { points: pts.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' '), fill: 'none', stroke: INK[k % INK.length], 'stroke-width': 1.8, 'stroke-dasharray': s.dash ? '5 3' : 'none' })); });
  if (g.x) svg.append(sv('text', { x: (L + W - R) / 2, y: H - 6, 'font-size': 11, 'text-anchor': 'middle', fill: '#111' }, label('a.' + g.x)));
  if (g.y) svg.append(sv('text', { x: 12, y: (T + H - B) / 2, 'font-size': 11, 'text-anchor': 'middle', fill: '#111', transform: `rotate(-90 12 ${(T + H - B) / 2})` }, label('a.' + g.y)));
  return svg;
}
function plotPolar(g) {
  const S = 320, c = S / 2, Rm = S / 2 - 22, svg = sv('svg', { viewBox: `0 0 ${S} ${S}`, class: 'cs-plot', role: 'img' }), floor = g.floor ?? -30;
  const top = Math.ceil(Math.max(0, ...g.series.flatMap((s) => s.pts.map((p) => p[1])).filter(Number.isFinite)) / 5) * 5, rad = (db) => Rm * Math.max(0, (Math.max(db, floor) - floor) / (top - floor));
  for (let db = top; db > floor; db -= 10) { svg.append(sv('circle', { cx: c, cy: c, r: rad(db), fill: 'none', stroke: '#ccc', 'stroke-width': 1 }), sv('text', { x: c + 3, y: c - rad(db) + 10, 'font-size': 9, fill: '#555' }, fmt(db, 3))); }
  for (let a = 0; a < 360; a += 30) { const r = a * Math.PI / 180; svg.append(sv('line', { x1: c, y1: c, x2: c + Rm * Math.sin(r), y2: c - Rm * Math.cos(r), stroke: '#ddd', 'stroke-width': 1 }), sv('text', { x: c + (Rm + 11) * Math.sin(r), y: c - (Rm + 11) * Math.cos(r) + 3, 'font-size': 9, 'text-anchor': 'middle', fill: '#555' }, a + '°')); }
  g.series.forEach((s, k) => { svg.append(sv('polyline', { points: s.pts.map((p) => { const r = p[0] * Math.PI / 180, q = rad(Number.isFinite(p[1]) ? p[1] : floor); return (c + q * Math.sin(r)).toFixed(1) + ',' + (c - q * Math.cos(r)).toFixed(1); }).join(' '), fill: 'none', stroke: INK[k % INK.length], 'stroke-width': 1.8 })); });
  return svg;
}
function fitBox(pts, W, H, pad) {
  let x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const span = Math.max(x1 - x0, y1 - y0, 1e-300); x0 = (x0 + x1) / 2 - span / 2; y0 = (y0 + y1) / 2 - span / 2;
  const k = (Math.min(W, H) - 2 * pad) / span;
  return { X: (x) => W / 2 + (x - x0 - span / 2) * k, Y: (y) => H / 2 - (y - y0 - span / 2) * k, k, span };
}
function plotShape(g) {
  const W = 420, H = g.tall ? 300 : 200, svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cs-plot', role: 'img' }), all = g.paths.flatMap((p) => p.pts);
  if (!all.length) return svg;
  let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  const sx = (x1 - x0) || 1e-9, sy = (y1 - y0) || 1e-9, ky = g.stretch ? (H - 30) / sy : Math.min((W - 30) / sx, (H - 30) / sy), kx = g.stretch ? (W - 30) / sx : ky;
  const X = (x) => W / 2 + (x - (x0 + x1) / 2) * kx, Y = (y) => H / 2 - (y - (y0 + y1) / 2) * ky;
  for (const p of g.paths) svg.append(sv(p.closed ? 'polygon' : 'polyline', { points: p.pts.map((q) => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' '), fill: p.fill || 'none', stroke: p.ink || '#111', 'stroke-width': p.w || 1.6, 'stroke-opacity': p.o ?? 1 }));
  return svg;
}
function plotScatter(g) {
  const S = 300, svg = sv('svg', { viewBox: `0 0 ${S} ${S}`, class: 'cs-plot', role: 'img' }), pts = g.pts.length ? g.pts : [[0, 0]];
  const ring = g.circle > 0 ? [[-g.circle, -g.circle], [g.circle, g.circle]] : [], f = fitBox([...pts, ...ring], S, S, 26);
  svg.append(sv('line', { x1: 0, y1: f.Y(0), x2: S, y2: f.Y(0), stroke: '#ddd' }), sv('line', { x1: f.X(0), y1: 0, x2: f.X(0), y2: S, stroke: '#ddd' }));
  if (g.circle > 0) svg.append(sv('circle', { cx: f.X(0), cy: f.Y(0), r: g.circle * f.k, fill: 'none', stroke: INK[1], 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }));
  for (const p of pts) svg.append(sv('circle', { cx: f.X(p[0]).toFixed(1), cy: f.Y(p[1]).toFixed(1), r: 1.6, fill: INK[0] }));
  svg.append(sv('text', { x: S - 6, y: S - 6, 'font-size': 10, 'text-anchor': 'end', fill: '#333' }, fmt(f.span, 3) + ' ' + (g.unit || '')));
  return svg;
}
/** Blue → white → red for 0 … 1. */
const heatInk = (u) => { const v = Math.min(1, Math.max(0, u)), a = v < 0.5 ? [33 + (255 - 33) * v * 2, 102 + (255 - 102) * v * 2, 172 + (255 - 172) * v * 2] : [255 - (255 - 178) * (v - 0.5) * 2, 255 - (255 - 24) * (v - 0.5) * 2, 255 - (255 - 43) * (v - 0.5) * 2]; return a.map((c) => Math.round(c)); };
function plotHeat(g) {
  const nx = g.xs.length - 1, box = g.box || [g.xs[0], g.ys[0], g.xs[nx], g.ys[g.ys.length - 1]], W = 420, H = Math.max(120, Math.min(420, Math.round(W * (box[3] - box[1]) / (box[2] - box[0]))));
  const cv = el('canvas', { width: W, height: H + 26, className: 'cs-plot' }), ctx = cv.getContext && cv.getContext('2d');
  if (!ctx) return cv;
  let hi = 0, lo = Infinity; for (const v of g.cells) { const a = v * g.scale; if (a > hi) hi = a; if (a < lo) lo = a; } if (!(hi > lo)) { hi = lo + 1; }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H + 26);
  const X = (x) => (x - box[0]) / (box[2] - box[0]) * W, Y = (y) => H - (y - box[1]) / (box[3] - box[1]) * H;
  for (let j = 0; j + 1 < g.ys.length; j++) { if (g.ys[j + 1] < box[1] || g.ys[j] > box[3]) continue; for (let i = 0; i < nx; i++) { if (g.xs[i + 1] < box[0] || g.xs[i] > box[2]) continue; const c = heatInk((g.cells[j * nx + i] * g.scale - lo) / (hi - lo)); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; const xa = X(g.xs[i]), xb = X(g.xs[i + 1]), ya = Y(g.ys[j + 1]), yb = Y(g.ys[j]); ctx.fillRect(Math.floor(xa), Math.floor(ya), Math.ceil(xb - xa) + 1, Math.ceil(yb - ya) + 1); } }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, H, W, 26);
  for (let k = 0; k < 160; k++) { const c = heatInk(k / 159); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(60 + k, H + 8, 1, 10); }
  ctx.fillStyle = '#111'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right'; ctx.fillText(fmt(lo, 3), 56, H + 17); ctx.textAlign = 'left'; ctx.fillText(fmt(hi, 3) + ' ' + (g.unit || ''), 226, H + 17);
  cv.dataset.csHeat = fmt(hi, 4);
  return cv;
}

// ---- the panel ---------------------------------------------------------------------------------------------------------
export function mountPanel(root, host) {
  const { ns, tools, t } = host, T = (k, v) => t(ns + '.' + k, v);
  if (!document.querySelector('style[data-cs-style]')) document.head.append(el('style', { 'data-cs-style': '' }, CSS));
  let saved = null; try { saved = host.storage && host.storage.get('sheet'); } catch { saved = null; }
  const S = { tool: tools.find((x) => x.id === (saved && saved.tool)) || tools[0], values: (saved && saved.values) || {}, result: null, busy: false };
  const cleanOf = (tool) => host.clean(tool, S.values[tool.id] || {});
  const keep = () => { try { host.storage && host.storage.set('sheet', { tool: S.tool.id, values: S.values }); } catch { /* storage blocked: the values stay on the page */ } };
  const box = el('div', { className: 'cs-panel', 'data-sheet-panel': ns });
  root.append(box);
  const status = el('div', { role: 'status', 'data-cs-status': '', className: 'cs-note' });
  const say = (m, cls = '') => { status.textContent = m; status.className = 'cs-note ' + cls; try { host.status && host.status(m); } catch { /* no status line */ } };
  const P = (k, v) => t(ns + '.' + S.tool.id + '.' + k, v);
  const fold = (id, title, ...kids) => el('details', { open: true, 'data-cs-sec': id }, el('summary', {}, el('span', {}, title), el('i', { className: 'bi bi-chevron-right cs-caret', 'aria-hidden': 'true' })), ...kids);

  function fieldsGrid() {
    const v = cleanOf(S.tool), grid = el('div', { className: 'cs-grid' });
    for (const f of S.tool.fields) {
      if (f.show && !f.show(v)) continue;
      let input;
      if (f.type === 'select') { input = el('select', { 'data-cs-field': f.key }, f.options.map((o) => el('option', { value: o, selected: v[f.key] === o }, P('o.' + f.key + '.' + o)))); input.value = v[f.key]; }
      else if (f.type === 'table') input = el('textarea', { 'data-cs-field': f.key, rows: 4, spellcheck: 'false' }, v[f.key]);
      else input = el('input', { type: 'number', 'data-cs-field': f.key, value: v[f.key], step: f.step || 'any', min: f.min, max: f.max, inputmode: 'decimal' });
      input.onchange = () => {
        const cur = { ...cleanOf(S.tool), [f.key]: f.type === 'num' ? parseFloat(input.value) : input.value };
        if (f.type === 'select' && S.tool.applies && S.tool.applies[f.key] && S.tool.applies[f.key][input.value]) Object.assign(cur, S.tool.applies[f.key][input.value]);
        S.values[S.tool.id] = host.clean(S.tool, cur); keep();
        if (f.type === 'select') draw(); else if (f.type === 'num') input.value = S.values[S.tool.id][f.key];
      };
      grid.append(el('label', { className: 'cs-field' + (f.type === 'table' ? ' cs-wide' : '') }, el('span', {}, P('f.' + f.key) + (f.unitKey ? ' (' + P('u.' + f.unitKey) + ')' : f.unit ? ' (' + f.unit + ')' : '')), input, f.type === 'table' ? el('small', {}, P('h.' + f.key)) : null));
    }
    return grid;
  }

  function resultsView() {
    const r = S.result, out = [];
    if (!r) return [el('p', { className: 'cs-note', 'data-cs-empty': '' }, T('ui.empty'))];
    const probs = (r.problems || []).map((w) => el('p', { className: w.severity === 'error' ? 'cs-err' : 'cs-warn', 'data-cs-problem': w.id || '' }, el('i', { className: 'bi bi-exclamation-triangle', 'aria-hidden': 'true' }), ' ', w.id ? P('w.' + w.id) : String(w.text || '')));
    if (probs.length) out.push(el('div', { 'data-cs-warnings': '' }, probs));
    if ((r.rows || []).length) out.push(el('table', { className: 'cs-table', 'data-cs-rows': '' }, el('thead', {}, el('tr', {}, el('th', {}, T('ui.quantity')), el('th', {}, T('ui.value')), el('th', {}, ''))),
      el('tbody', {}, r.rows.map((x) => el('tr', { 'data-cs-row': x.id || x.label, 'data-cs-value': x.v }, el('td', {}, (x.id ? P('r.' + x.id) : x.label) + (x.suffix ? ' ' + P('r.' + x.suffix) : '')), el('td', { className: 'cs-num' }, fmt(x.v, x.d ?? 4)), el('td', {}, x.unit || ''))))));
    if ((r.checks || []).length) {
      out.push(el('h6', { className: 'mt-2 mb-0' }, T('ui.checks')), el('p', { className: 'cs-note' }, T('ui.checks.note')), el('table', { className: 'cs-table', 'data-cs-checks': '' },
        el('thead', {}, el('tr', {}, el('th', {}, T('ui.quantity')), el('th', {}, T('ui.got')), el('th', {}, T('ui.want')), el('th', {}, T('ui.diff')))),
        el('tbody', {}, r.checks.map((c) => { const diff = c.want !== 0 ? (c.got / c.want - 1) * 100 : c.got; return el('tr', { 'data-cs-check': c.id, 'data-cs-diff': diff }, el('td', {}, P('c.' + c.id)), el('td', { className: 'cs-num' }, fmt(c.got, 5) + (c.unit ? ' ' + c.unit : '')), el('td', { className: 'cs-num' }, fmt(c.want, 5) + (c.unit ? ' ' + c.unit : '')), el('td', { className: 'cs-num' }, (diff >= 0 ? '+' : '−') + fmt(Math.abs(diff), 2) + (c.want !== 0 ? ' %' : ''))); }))));
    }
    for (const g of r.plots || []) {
      const pic = g.kind === 'xy' ? plotXY(g, P) : g.kind === 'polar' ? plotPolar(g) : g.kind === 'scatter' ? plotScatter(g) : g.kind === 'heat' ? plotHeat(g) : plotShape(g);
      pic.setAttribute('data-cs-plot', g.id); pic.setAttribute('aria-label', P('p.' + g.id));
      const legend = (g.series || []).length > 1 ? el('div', { className: 'cs-legend' }, g.series.map((s, k) => el('span', {}, el('i', { style: 'background:' + INK[k % INK.length] }), P('p.' + g.id + '.' + s.id)))) : null;
      out.push(el('figure', { className: 'cs-fig' }, el('figcaption', {}, P('p.' + g.id)), pic, legend));
    }
    if ((r.notes || []).length) out.push(el('div', { 'data-cs-notes': '' }, r.notes.map((n) => el('p', { className: 'cs-note' }, P('n.' + n)))));
    return out;
  }

  let resultsBox = null;
  function draw() {
    const pick = el('select', { 'data-cs-tool': '' }, tools.map((x) => el('option', { value: x.id }, T('tool.' + x.id)))); pick.value = S.tool.id;
    pick.onchange = () => { S.tool = tools.find((x) => x.id === pick.value) || tools[0]; S.result = null; keep(); say(''); draw(); };
    const runBtn = el('button', { type: 'button', className: 'btn btn-sm btn-primary', 'data-cs-run': '' }, el('i', { className: 'bi bi-calculator', 'aria-hidden': 'true' }), ' ', T('ui.run'));
    runBtn.onclick = () => run();
    const resetBtn = el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-cs-reset': '' }, T('ui.reset'));
    resetBtn.onclick = () => { delete S.values[S.tool.id]; S.result = null; keep(); say(T('ui.reset.done')); draw(); };
    const csvBtn = el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-cs-csv': '', disabled: !S.result || !(S.result.rows || []).length }, el('i', { className: 'bi bi-download', 'aria-hidden': 'true' }), ' ', T('ui.csv'));
    csvBtn.onclick = () => { if (!S.result) return; const name = ns + '-' + S.tool.id + '.csv'; host.download(name, toCsv(ns, S.tool, S.result, t), 'text/csv'); say(T('ui.saved', { name })); };
    resultsBox = el('div', { 'data-cs-results': '' }, resultsView());
    box.replaceChildren(
      el('p', { className: 'cs-notice' }, T('notice')),
      el('label', { className: 'cs-field' }, el('span', {}, T('ui.tool')), pick),
      el('p', { className: 'cs-note', 'data-cs-intro': '' }, P('intro')),
      fold('in', T('ui.inputs'), fieldsGrid()),
      el('div', { className: 'cs-row' }, runBtn, resetBtn, csvBtn), status,
      fold('out', T('ui.results'), resultsBox));
    oneCaret();
  }

  async function run() {
    if (S.busy) return S.result;
    S.busy = true; say(T('ui.working'));
    await new Promise((r) => setTimeout(r, 30));   // let the page show "Working" before a long solve
    try {
      const v = cleanOf(S.tool); S.values[S.tool.id] = v; keep();
      S.result = await S.tool.run(v);
      const bad = (S.result.problems || []).some((p) => p.severity === 'error');
      say(bad ? T('ui.failed', { error: '' }).trim() : T('ui.done'), bad ? 'cs-err' : 'cs-good');
    } catch (e) { S.result = null; say(T('ui.failed', { error: e && e.message ? e.message : String(e) }), 'cs-err'); }
    S.busy = false; draw();
    return S.result;
  }

  // A host whose stylesheet already draws the caret at the right of every fold (the app shell does) gets only that one; elsewhere the panel's own stays.
  const oneCaret = () => { for (const sm of box.querySelectorAll('summary')) { let c = ''; try { c = getComputedStyle(sm, '::after').content; } catch { /* no styles */ } if (c && c !== 'none' && c !== 'normal' && c !== '""') sm.querySelector('.cs-caret')?.remove(); } };
  draw();
  return {
    run,
    set(toolId, values = {}) { const tl = tools.find((x) => x.id === toolId); if (!tl) return false; S.tool = tl; S.values[tl.id] = host.clean(tl, { ...cleanOf(tl), ...values }); S.result = null; keep(); draw(); return true; },
    state: () => ({ tool: S.tool.id, values: cleanOf(S.tool), result: S.result }),
    unmount() { box.remove(); },
  };
}
