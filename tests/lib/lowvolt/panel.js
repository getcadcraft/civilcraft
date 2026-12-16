/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Low-voltage calculation panel (0.12 EC.12), the same in every host. The only file of lib/lowvolt that touches a page, and only
 * inside mountPanel(). Text is always set as text, never as HTML. Bootstrap 5.3 classes; tooltips are data-bs-title (the app's own tooltip engine).
 *
 * mountPanel(root, host) → { result(), project(), set(project), exchange(), offer(doc, only, from), refresh(), unmount() }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), problems?: { set(list) }, notes?: [text],
 *          actions?: [{ id, label, icon?, run(panel) → text to show | Promise }], ownData?: { store } (0.12 EC.23: lib/owndata; without it the "Your own data" blocks are left out) }
 */
import { calculate } from './calc.js';
import { cleanProject, sampleProject, REQUIREMENTS, LOAD_KINDS } from './model.js';
import { parseCapacity } from './cable.js';
import { MCB_TYPES, RELAY_CURVES, parsePoints, curves } from './devices.js';
import { diagram, extent } from './diagram.js';
import { reportCsv, reportMd, reportHtml, fmtVars, offerBinderPage, tableRows, COLUMNS } from './report.js';
import { sections as extraSections, createLiveLink } from './panel2.js';
import { settingsSections, useSupplySystem } from './panel3.js';
import { systemName, allowedSize } from './systems.js';
import { sizeMm2 } from '../elecx/sizes.js';
import { analyzeHarmonics } from './harmonics.js';
import { toExchange, fromExchange, LOWVOLT_FIELDS } from './exchange.js';
import { diff, merge, toText, fromText, newId } from '../elecx/exchange.js';
import { mountOwnData } from '../owndata/panel.js';
import { registerLowvoltFormats, RULES_FORMAT, TABLE_FORMAT, useRules, useTable, citeOf } from './owndata.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  if (tag === 'select' || tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|range|file|color|hidden|button|submit)$/.test(n.getAttribute('type') || 'text'))) n.classList.add('field-cc');   // the site's field look
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}, text) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== undefined) n.textContent = text; return n; };
// i18n-ignore: a CSS class prefix
const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });
const CSS = `
.lv-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.lv-panel p{white-space:normal;margin:.2rem 0}
.lv-panel summary{cursor:pointer;font-weight:600;display:flex;justify-content:space-between;align-items:center;list-style:none;gap:.5rem}
.lv-panel summary::-webkit-details-marker{display:none}
.lv-panel summary .lv-caret{transition:transform .12s;flex:none}
.lv-panel details[open]>summary .lv-caret{transform:rotate(90deg)}
.lv-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.lv-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
.lv-field{display:grid;grid-template-columns:minmax(0,1fr);gap:.1rem;min-width:0;align-content:start;margin:0}
.lv-field>span{font-size:.85em;opacity:.85}
.lv-panel input:not([type=checkbox]),.lv-panel select,.lv-panel textarea{width:100%;box-sizing:border-box}
.lv-panel textarea{resize:vertical;font-family:ui-monospace,monospace;font-size:.9em}
.lv-wide{grid-column:1/-1}
.lv-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.lv-warn{color:#b45309}.lv-err{color:#b91c1c}.lv-ok{color:#15803d}
.lv-scroll{overflow-x:auto;max-width:100%}
.lv-table{width:100%;border-collapse:collapse;font-size:.85em}
.lv-table td,.lv-table th{text-align:left;padding:.15rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:middle;white-space:nowrap}
.lv-table td.lv-wrap{white-space:normal;min-width:9rem}
.lv-table input,.lv-table select{min-width:3.6rem}
.lv-table tr.lv-picked{background:rgba(59,130,246,.12)}
.lv-pic{width:100%;height:auto;max-height:26rem;background:rgba(128,128,128,.08);border-radius:4px}
.lv-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.3rem 0;align-items:center}
.lv-x{border:0;background:none;color:inherit;opacity:.7;padding:0 .25rem;line-height:1;cursor:pointer;font-size:.95em}
.lv-x:hover{opacity:1;color:#b91c1c}
.lv-badge{display:inline-block;border-radius:999px;padding:0 .45rem;font-size:.8em;border:1px solid currentColor;white-space:nowrap}
.lv-tag{font-size:.75em;opacity:.8;border:1px solid currentColor;border-radius:3px;padding:0 .25rem;white-space:nowrap}
.lv-panel h4{font-size:1em;margin:.6rem 0 .2rem;font-weight:600}
.lv-btn{white-space:nowrap}
`;
const INK = { 'LV-SOURCE': '#2f6fd8', 'LV-BUS': '#c2410c', 'LV-CIRCUIT': 'currentColor', 'LV-DEVICE': '#15803d', 'LV-TEXT': 'currentColor' };
const fx = (v, dp = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: dp }));

/** The single-line diagram as a picture (y up in the drawing, down on the screen). */
export function picture(ents) {
  const b = extent(ents), w = Math.max(1, b[2] - b[0]), h = Math.max(1, b[3] - b[1]), pad = 4;
  const svg = sv('svg', { viewBox: `${b[0] - pad} ${-(b[3] + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: 'lv-pic', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  for (const e of ents) {
    const ink = INK[e.layer] || 'currentColor';
    if (e.type === 'poly') svg.append(sv(e.closed ? 'polygon' : 'polyline', { points: e.pts.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: 'none', stroke: ink, 'stroke-width': 0.35 }));
    else if (e.type === 'line') svg.append(sv('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1], stroke: ink, 'stroke-width': e.layer === 'LV-BUS' ? 1 : 0.35 }));
    else if (e.type === 'text') svg.append(sv('text', { x: e.at[0], y: -e.at[1], 'font-size': e.h * 1.25, fill: ink, 'text-anchor': e.ha === 'right' ? 'end' : e.ha === 'center' ? 'middle' : 'start' }, e.s));
  }
  return svg;
}
/** Time-current curves of two devices on log-log axes: each as its latest (solid) and earliest (dashed) tripping time. marks = [{ I, label }]. */
export function tccChart(devs, marks, words) {
  const W = 420, Hh = 300, L = 44, B = 26, T = 8, R = 8;
  const finite = marks.map((m) => m.I).filter((v) => v > 0), lows = devs.map((d) => d.cv.pickup).filter((v) => v > 0);
  const i0 = Math.pow(10, Math.floor(Math.log10(Math.max(1, Math.min(...lows, ...finite) * 0.8)))), i1 = Math.pow(10, Math.ceil(Math.log10(Math.max(i0 * 100, ...finite, ...lows.map((v) => v * 30)))));
  const t0 = 0.01, t1 = 10000;
  const X = (I) => L + (Math.log10(I) - Math.log10(i0)) / (Math.log10(i1) - Math.log10(i0)) * (W - L - R), Y = (t) => T + (Math.log10(t1) - Math.log10(Math.min(t1, Math.max(t0, t)))) / (Math.log10(t1) - Math.log10(t0)) * (Hh - T - B);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${Hh}`, class: 'lv-pic', role: 'img', 'data-lv-tcc': '' });
  for (let e = Math.log10(i0); e <= Math.log10(i1) + 1e-9; e++) { const x = X(10 ** e); svg.append(sv('line', { x1: x, y1: T, x2: x, y2: Hh - B, stroke: 'currentColor', 'stroke-opacity': 0.18, 'stroke-width': 0.6 }), sv('text', { x, y: Hh - B + 11, 'font-size': 9, 'text-anchor': 'middle', fill: 'currentColor' }, 10 ** e >= 1000 ? 10 ** e / 1000 + ' kA' : 10 ** e + ' A')); }
  for (let e = -2; e <= 4; e++) { const y = Y(10 ** e); svg.append(sv('line', { x1: L, y1: y, x2: W - R, y2: y, stroke: 'currentColor', 'stroke-opacity': 0.18, 'stroke-width': 0.6 }), sv('text', { x: L - 4, y: y + 3, 'font-size': 9, 'text-anchor': 'end', fill: 'currentColor' }, 10 ** e + ' s')); }
  svg.append(sv('text', { x: (L + W - R) / 2, y: Hh - 3, 'font-size': 9, 'text-anchor': 'middle', fill: 'currentColor' }, words.current), sv('text', { x: 9, y: (T + Hh - B) / 2, 'font-size': 9, 'text-anchor': 'middle', fill: 'currentColor', transform: `rotate(-90 9 ${(T + Hh - B) / 2})` }, words.time));
  const trace = (f) => { const segs = []; let cur = []; for (let i = 0; i <= 400; i++) { const I = i0 * Math.pow(i1 / i0, i / 400), t = f(I); if (Number.isFinite(t)) cur.push(X(I).toFixed(1) + ',' + Y(t).toFixed(1)); else if (cur.length) { segs.push(cur); cur = []; } } if (cur.length) segs.push(cur); return segs; };
  devs.forEach((d, n) => {
    const ink = n === 0 ? '#2563eb' : '#dc2626';
    for (const s of trace(d.cv.slow)) svg.append(sv('polyline', { points: s.join(' '), fill: 'none', stroke: ink, 'stroke-width': 1.6, 'data-lv-curve': d.id }));
    if (d.cv.band) for (const s of trace(d.cv.fast)) svg.append(sv('polyline', { points: s.join(' '), fill: 'none', stroke: ink, 'stroke-width': 1, 'stroke-dasharray': '4 3' }));
    svg.append(sv('text', { x: W - R - 2, y: T + 11 + n * 11, 'font-size': 9.5, 'text-anchor': 'end', fill: ink }, d.label));
  });
  marks.forEach((m) => { if (!(m.I >= i0 && m.I <= i1)) return; const x = X(m.I); svg.append(sv('line', { x1: x, y1: T, x2: x, y2: Hh - B, stroke: '#6b7280', 'stroke-width': 0.9, 'stroke-dasharray': '2 3' }), sv('text', { x: x + 2, y: Hh - B - 4, 'font-size': 8.5, fill: 'currentColor' }, m.label)); });
  return svg;
}

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('lv-panel-css')) document.head.append(el('style', { id: 'lv-panel-css' }, CSS));
  let project; try { const saved = host.storage.get('project'); project = saved ? cleanProject(saved) : sampleProject(); } catch { project = sampleProject(); }
  let current = null, pick = '', pairPick = '', pending = null, boardFilter = '', liveLink = null;
  const status = el('p', { className: 'lv-note', role: 'status', 'data-lv-status': '' });
  const save = () => { try { host.storage.set('project', project); } catch { /* storage is a convenience */ } };
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'lv-note ' + cls; };
  const tip = (text) => ({ 'data-bs-toggle': 'tooltip', 'data-bs-title': text, 'aria-label': text });
  const base = () => String(project.name || 'low-voltage').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'low-voltage';

  // ---- small builders
  const commit = () => { project = cleanProject(project); save(); draw(); if (liveLink) liveLink.publish(); };
  /** An input bound to obj[key]. kind: 'text' | 'num' | 'area' | [options] | 'check'. */
  function input(obj, key, kind, attrs = {}, opts = {}) {
    let n;
    const cur = obj[key];
    if (Array.isArray(kind)) { n = el('select', attrs, kind.map((o) => (Array.isArray(o) ? el('option', { value: o[0] }, o[1]) : el('option', { value: o }, o)))); n.value = cur === null || cur === undefined ? '' : String(cur); }
    else if (kind === 'check') { n = el('input', { type: 'checkbox', className: 'form-check-input', ...attrs }); n.checked = !!cur; }
    else if (kind === 'area') { n = el('textarea', { rows: 5, spellcheck: 'false', ...attrs }); n.value = cur ?? ''; }
    else { n = el('input', { type: kind === 'num' ? 'number' : 'text', ...(kind === 'num' ? { step: 'any' } : { maxlength: 120 }), ...attrs }); n.value = cur === null || cur === undefined ? '' : String(cur); }
    n.onchange = () => {
      const s = kind === 'check' ? n.checked : n.value.trim();
      obj[key] = kind === 'check' ? s : kind === 'num' ? (s === '' ? null : Number(s)) : opts.num && s !== '' ? Number(s) : (s === '' && opts.nullable ? null : s);
      if (opts.after) opts.after();
      commit();
    };
    return n;
  }
  const field = (label, node, unit = '', wide = false, hint = null) => el('label', { className: 'lv-field' + (wide ? ' lv-wide' : '') }, el('span', {}, label + (unit ? ' (' + unit + ')' : '')), node, hint);
  const fold = (id, open, title, ...kids) => { const d = el('details', { open, 'data-lv-sec': id }, el('summary', {}, el('span', {}, title), el('i', { className: 'bi bi-chevron-right lv-caret', 'aria-hidden': 'true' })), ...kids); return d; };
  const xBtn = (label, fn, attrs = {}) => el('button', { type: 'button', className: 'lv-x', onclick: fn, ...tip(label), ...attrs }, icon('x-lg'));
  const btn = (label, ic, fn, attrs = {}) => el('button', { type: 'button', className: 'btn-line btn-xs-cc lv-btn', onclick: fn, ...attrs }, ic ? icon(ic) : null, ic ? ' ' : null, label);
  const table = (head, rows, attrs = {}) => el('div', { className: 'lv-scroll' }, el('table', { className: 'lv-table', ...attrs }, head ? el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))) : null, el('tbody', {}, rows)));
  const unread = () => el('span', { className: 'lv-tag lv-warn' }, t('lowvolt.read.none'));
  // ---- Your own data (0.12 EC.23): one persistent block per format, moved into its section on every redraw so half-done work survives
  const blocks = new Map();
  const USE = {
    [RULES_FORMAT]: (o) => {
      const r = useRules(project, o.text);
      try { host.storage.set('packname', r.pack.name + ' (' + t('lowvolt.od.own') + ')'); } catch { /* storage */ }
      project = r.project; pick = ''; pending = null; save(); draw();
      return t('lowvolt.rl.applied', { name: r.pack.name, n: r.changes.length, c: r.circuits });
    },
    [TABLE_FORMAT]: (o) => {
      const r = useTable(project, { name: o.name, text: o.text, cite: citeOf(o.source, t('lowvolt.od.cite')) });
      project = r.project; save(); draw();
      return t('lowvolt.od.table.used', { name: o.name });
    },
  };
  function own(format, help) {
    if (!host.ownData) return null;
    if (!blocks.has(format)) { registerLowvoltFormats(); blocks.set(format, mountOwnData({ t, store: host.ownData.store, format, help, download: host.download, onUse: (o) => USE[format](o) })); }
    return blocks.get(format).el;
  }

  // ---- sections
  function secSource() {
    const s = project.source, three = s.phases === 3;
    return fold('source', false, t('lowvolt.sec.source'),
      el('div', { className: 'lv-grid' },
        field(t('lowvolt.es.supplySystem'), supplySelect(), '', true),
        field(t('lowvolt.f.project'), input(project, 'name', 'text', { 'data-lv': 'name' })),
        field(t('lowvolt.f.sourceName'), input(s, 'name', 'text')),
        field(t('lowvolt.f.phases'), input(s, 'phases', [['3', t('lowvolt.opt.phases.3')], ['1', t('lowvolt.opt.phases.1')]], { 'data-lv': 'phases' }, { num: true })),
        field(three ? t('lowvolt.f.voltsLL') : t('lowvolt.f.voltsLN'), input(s, 'volts', 'num', { 'data-lv': 'volts' }), 'V'),
        three ? field(t('lowvolt.f.kind'), input(s, 'kind', [['transformer', t('lowvolt.opt.kind.transformer')], ['grid', t('lowvolt.opt.kind.grid')]], { 'data-lv': 'kind' })) : null,
        field(t('lowvolt.f.earthing'), input(s, 'earthing', [['TN', t('lowvolt.opt.earthing.TN')], ['TT', t('lowvolt.opt.earthing.TT')]], { 'data-lv': 'earthing' })),
        ...(s.kind === 'transformer' ? [field(t('lowvolt.f.kva'), input(s, 'kva', 'num', { 'data-lv': 'kva' }), 'kVA'), field(t('lowvolt.f.ukPct'), input(s, 'ukPct', 'num', { 'data-lv': 'ukPct' }), '%'), field(t('lowvolt.f.pkW'), input(s, 'pkW', 'num'), 'kW'), field(t('lowvolt.f.upstreamMVA'), input(s, 'upstreamMVA', 'num'), 'MVA')]
          : [field(t('lowvolt.f.ikMaxA'), input(s, 'ikMaxA', 'num', { 'data-lv': 'ikMaxA' }), 'A'), field(t('lowvolt.f.ikMinA'), input(s, 'ikMinA', 'num'), 'A'), field(t('lowvolt.f.ik1A'), input(s, 'ik1A', 'num'), 'A'), field(t('lowvolt.f.xr'), input(s, 'xr', 'num'))]),
        ...(s.earthing === 'TT' ? [field(t('lowvolt.f.ra'), input(s, 'ra', 'num', { 'data-lv': 'ra' }), 'Ω'), field(t('lowvolt.f.rb'), input(s, 'rb', 'num'), 'Ω')] : [])),
      el('h4', {}, t('lowvolt.f.mainDevice')),
      el('p', { className: 'lv-note' }, t('lowvolt.f.mainDevice.help')),
      s.device ? el('div', {}, deviceFields(s.device, 'src'), el('div', { className: 'lv-row' }, btn(t('lowvolt.act.noMain'), 'x-lg', () => { s.device = null; commit(); }))) : el('div', { className: 'lv-row' }, btn(t('lowvolt.act.addMain'), 'plus-lg', () => { s.device = { kind: 'relay', ratingA: 1000, curve: 'NI', tms: 0.3 }; commit(); })));
  }
  const systemOptions = () => project.systems.map((x) => [x.id, systemName(x, t)]);
  function supplySelect() {
    const n = el('select', { 'data-lv': 'system' }, systemOptions().map(([v, label]) => el('option', { value: v }, label)));
    n.value = project.source.system;
    n.onchange = () => { useSupplySystem(project, n.value); commit(); };
    return n;
  }
  /** The size of a circuit's cable: any figure, or with a wire type one of its allowed sizes. */
  function sizeInput(c, attrs) {
    const w = project.wireTypes.find((x) => x.id === c.cable.wireType);
    if (!w) return input(c.cable, 'sizeMm2', 'num', attrs);
    const cur = c.cable.sizeMm2, hit = cur ? allowedSize(w, cur) : null;
    const options = [['', t('lowvolt.c.pick')], ...w.sizes.map((label) => [String(sizeMm2(label)), label])];
    if (cur && !hit) options.push([String(cur), t('lowvolt.es.notAllowed', { size: Math.round(cur * 100) / 100 })]);
    const n = el('select', attrs, options.map(([v, label]) => el('option', { value: v }, label)));
    n.value = cur ? String(hit ? hit.mm2 : cur) : '';
    n.onchange = () => { c.cable.sizeMm2 = n.value === '' ? null : Number(n.value); commit(); };
    return n;
  }
  function deviceFields(d, tag) {
    const kinds = [['mcb', t('lowvolt.opt.device.mcb')], ['relay', t('lowvolt.opt.device.relay')], ['table', t('lowvolt.opt.device.table')]];
    const pts = d.kind === 'table' ? parsePoints(d.points) : null;
    return el('div', { className: 'lv-grid lv-grid3' },
      field(t('lowvolt.f.deviceKind'), input(d, 'kind', kinds, { 'data-lv-dev': tag + '.kind' })),
      d.kind !== 'table' ? field(t('lowvolt.f.ratingA'), input(d, 'ratingA', 'num', { 'data-lv-dev': tag + '.ratingA' }), 'A') : null,
      d.kind === 'mcb' ? field(t('lowvolt.f.curve'), input(d, 'curve', Object.keys(MCB_TYPES), { 'data-lv-dev': tag + '.curve' })) : null,
      ...(d.kind === 'relay' ? [field(t('lowvolt.f.relayCurve'), input(d, 'curve', RELAY_CURVES.map((c) => [c, t('lowvolt.opt.relay.' + c)]))), field(t('lowvolt.f.pickupX'), input(d, 'pickupX', 'num'), '× In'), field(t('lowvolt.f.tms'), input(d, 'tms', 'num')), field(t('lowvolt.f.instX'), input(d, 'instX', 'num'), '× In'), field(t('lowvolt.f.instS'), input(d, 'instS', 'num'), 's')] : []),
      d.kind === 'table' ? field(t('lowvolt.f.points'), input(d, 'points', 'area', { placeholder: t('lowvolt.ph.points'), 'data-lv-dev': tag + '.points' }), '', true, el('small', { className: pts.ok ? '' : 'lv-warn' }, pts.ok ? t('lowvolt.points.ok', { n: pts.points.length }) : t('lowvolt.points.bad'))) : null,
      field(t('lowvolt.f.icuKA'), input(d, 'icuKA', 'num'), 'kA'),
      field(t('lowvolt.f.i2t'), input(d, 'i2t', 'num'), 'A²s'),
      d.kind !== 'mcb' ? field(t('lowvolt.f.i2x'), input(d, 'i2x', 'num'), '× In') : null,
      d.kind === 'mcb' ? el('p', { className: 'lv-note lv-wide' }, t('lowvolt.mcb.note') + ' ', unread()) : null);
  }
  function secBoards() {
    const feeds = (b) => [[project.source.id, project.source.name], ...project.circuits.filter((c) => c.board !== b.id).map((c) => [c.id, (project.boards.find((x) => x.id === c.board)?.tag || '') + ' ' + (c.number || '') + ' ' + c.name])];
    return fold('boards', false, t('lowvolt.sec.boards'),
      table([t('lowvolt.b.tag'), t('lowvolt.b.name'), t('lowvolt.es.system'), t('lowvolt.b.fedFrom'), t('lowvolt.b.diversity'), t('lowvolt.b.equipment'), ''], project.boards.map((b) => el('tr', { 'data-lv-board': b.id },
        el('td', {}, input(b, 'tag', 'text', { size: 5 })), el('td', {}, input(b, 'name', 'text')), el('td', {}, input(b, 'system', systemOptions(), { 'data-lv-board-system': b.id })), el('td', {}, input(b, 'fedFrom', feeds(b))), el('td', {}, input(b, 'diversity', 'num', { min: 0, max: 1 })),
        el('td', {}, input(b, 'equipment', [['', t('lowvolt.opt.equipment.default')], ...['panel', 'switchgear', 'open', 'cable'].map((k) => [k, t('lowvolt.opt.equipment.' + k)])])),
        el('td', {}, xBtn(t('lowvolt.act.removeBoard'), () => { project.circuits = project.circuits.filter((c) => c.board !== b.id); project.boards = project.boards.filter((x) => x.id !== b.id); commit(); }))))),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.act.addBoard'), 'plus-lg', () => { project.boards.push({ id: newId('lv'), name: t('lowvolt.new.board'), tag: 'DB' + (project.boards.length + 1), fedFrom: project.source.id, system: project.source.system }); commit(); }, { 'data-lv-act': 'addBoard' })),
      el('p', { className: 'lv-note' }, t('lowvolt.b.help')));
  }
  function secCircuits() {
    if (!project.boards.some((b) => b.id === boardFilter)) boardFilter = '';
    const list = project.circuits.filter((c) => !boardFilter || c.board === boardFilter);
    const sel = el('select', { 'data-lv': 'boardFilter', 'aria-label': t('lowvolt.c.board') }, el('option', { value: '' }, t('lowvolt.c.allBoards')), project.boards.map((b) => el('option', { value: b.id }, (b.tag ? b.tag + ' ' : '') + b.name)));
    sel.value = boardFilter; sel.onchange = () => { boardFilter = sel.value; draw(); };
    const boardsOpt = project.boards.map((b) => [b.id, b.tag || b.name]);
    const rows = list.map((c) => el('tr', { 'data-lv-circuit': c.id, className: c.id === pick ? 'lv-picked' : '' },
      el('td', {}, input(c, 'board', boardsOpt)), el('td', {}, input(c, 'number', 'text', { size: 3 })), el('td', {}, input(c, 'name', 'text', { size: 16 })),
      el('td', {}, input(c, 'poles', ['1', '2', '3'], {}, { num: true })),
      el('td', {}, input(c.device, 'ratingA', 'num', { 'data-lv-c': 'ratingA' })),
      el('td', {}, sizeInput(c, { placeholder: t('lowvolt.c.pick'), 'data-lv-c': 'sizeMm2' })),
      el('td', {}, input(c.cable, 'lengthM', 'num', { 'data-lv-c': 'lengthM' })),
      el('td', {}, fx(c.loads.reduce((s, l) => s + l.watts * l.qty, 0) / 1000, 2)),
      el('td', {}, el('button', { type: 'button', className: 'lv-x', onclick: () => { pick = pick === c.id ? '' : c.id; draw(); }, ...tip(t('lowvolt.act.editCircuit')), 'data-lv-edit': c.id }, icon('pencil')),
        xBtn(t('lowvolt.act.removeCircuit'), () => { for (const b of project.boards) if (b.fedFrom === c.id) b.fedFrom = project.source.id; project.circuits = project.circuits.filter((x) => x.id !== c.id); commit(); }))));
    const c = project.circuits.find((x) => x.id === pick);
    return fold('circuits', false, t('lowvolt.sec.circuits'),
      el('div', { className: 'lv-row' }, sel, btn(t('lowvolt.act.addCircuit'), 'plus-lg', () => {
        const b = boardFilter || project.boards[0]?.id; if (!b) { say(t('lowvolt.err.noboard'), 'lv-err'); return; }
        const id = newId('lv'), n = project.circuits.filter((x) => x.board === b).length + 1;
        project.circuits.push({ id, board: b, number: String(n), name: t('lowvolt.new.circuit', { n }), poles: 1, device: { kind: 'mcb', ratingA: 16, curve: 'B' }, cable: { lengthM: 20 }, loads: [{ name: t('lowvolt.new.load'), watts: 1000 }] });
        pick = id; commit();
      }, { 'data-lv-act': 'addCircuit' })),
      table([t('lowvolt.c.board'), t('lowvolt.c.number'), t('lowvolt.c.name'), t('lowvolt.c.poles'), t('lowvolt.c.rating'), t('lowvolt.c.size'), t('lowvolt.c.length'), t('lowvolt.c.kw'), ''], rows, { 'data-lv-table': 'circuits' }),
      c ? circuitDetail(c) : el('p', { className: 'lv-note' }, t('lowvolt.c.help')));
  }
  function circuitDetail(c) {
    const k = c.cable, tables = [['', t('lowvolt.c.noTable')], ...project.tables.map((x) => [x.id, x.name])];
    const wired = k.wireType ? { disabled: true } : {};
    const sys = project.systems.find((x) => x.id === project.boards.find((b) => b.id === c.board)?.system);
    return el('div', { 'data-lv-detail': c.id },
      el('h4', {}, t('lowvolt.c.detail', { name: c.name || c.number })),
      sys ? el('p', { className: 'lv-note', 'data-lv-csys': '' }, t('lowvolt.es.circuitSystem', { system: systemName(sys, t), v: fx(c.poles === 1 ? sys.voltsLN : (sys.voltsLL || sys.voltsLN), 0) })) : null,
      el('h4', {}, t('lowvolt.c.device')), deviceFields(c.device, 'c'),
      el('div', { className: 'lv-grid lv-grid3' },
        field(t('lowvolt.f.rcdMa'), input(c, 'rcdMa', 'num', { 'data-lv-c': 'rcdMa' }), 'mA'),
        field(t('lowvolt.f.final'), input(c, 'final', [['', t('lowvolt.opt.final.auto')], ['true', t('lowvolt.opt.final.yes')], ['false', t('lowvolt.opt.final.no')]], {}, { after: () => { c.final = c.final === 'true' ? true : c.final === 'false' ? false : null; } })),
        field(t('lowvolt.f.maxDropPct'), input(c, 'maxDropPct', 'num', { placeholder: String(project.settings.maxDropPct) }), '%'),
        field(t('lowvolt.f.phase'), input(c, 'phase', 'text', { maxlength: 3 }))),
      el('h4', {}, t('lowvolt.c.cable')),
      el('div', { className: 'lv-grid lv-grid3' },
        field(t('lowvolt.es.wireType'), input(k, 'wireType', [['', t('lowvolt.es.anyWire')], ...project.wireTypes.map((w) => [w.id, w.name])], { 'data-lv-c': 'wireType' }), '', true),
        field(t('lowvolt.f.material'), input(k, 'material', [['cu', t('lowvolt.opt.material.cu')], ['al', t('lowvolt.opt.material.al')]], wired)),
        field(t('lowvolt.f.insulation'), input(k, 'insulation', [['pvc', t('lowvolt.opt.insulation.pvc')], ['xlpe', t('lowvolt.opt.insulation.xlpe')]], wired)),
        field(t('lowvolt.f.peMm2'), input(k, 'peMm2', 'num', { placeholder: t('lowvolt.ph.pe') }), 'mm²'),
        field(t('lowvolt.f.table'), input(k, 'table', tables, { 'data-lv-c': 'table' })),
        field(t('lowvolt.f.ambientC'), input(k, 'ambientC', 'num', { placeholder: String(project.settings.ambientC) }), '°C'),
        field(t('lowvolt.f.kGroup'), input(k, 'kGroup', 'num', { 'data-lv-c': 'kGroup' })),
        field(t('lowvolt.f.kOther'), input(k, 'kOther', 'num')),
        field(t('lowvolt.f.parallel'), input(k, 'parallel', 'num')),
        field(t('lowvolt.f.xMohmPerM'), input(k, 'xMohmPerM', 'num', { placeholder: '0.08' }), 'mΩ/m')),
      el('h4', {}, t('lowvolt.c.loads')),
      table([t('lowvolt.l.name'), t('lowvolt.l.kind'), t('lowvolt.l.watts'), t('lowvolt.l.qty'), t('lowvolt.l.pf'), t('lowvolt.l.factor'), t('lowvolt.l.managedW'), ''], c.loads.map((l) => el('tr', {},
        el('td', {}, input(l, 'name', 'text', { size: 14 })), el('td', {}, input(l, 'kind', LOAD_KINDS.map((x) => [x, t('lowvolt.opt.load.' + x)]), { 'data-lv-l': 'kind' })), el('td', {}, input(l, 'watts', 'num', { 'data-lv-l': 'watts' })), el('td', {}, input(l, 'qty', 'num', { 'data-lv-l': 'qty' })),
        el('td', {}, input(l, 'pf', 'num')), el('td', {}, input(l, 'factor', 'num')), el('td', {}, l.kind === 'ev' ? input(l, 'managedW', 'num', { 'data-lv-l': 'managedW' }) : ''),
        el('td', {}, xBtn(t('lowvolt.act.removeLoad'), () => { c.loads = c.loads.filter((x) => x !== l); commit(); }))))),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.act.addLoad'), 'plus-lg', () => { c.loads.push({ name: t('lowvolt.new.load'), watts: 1000 }); commit(); }), btn(t('lowvolt.act.addEv'), 'ev-station', () => { c.loads.push({ name: t('lowvolt.new.ev'), kind: 'ev', watts: 11000, qty: 2, pf: 0.99 }); commit(); }, { 'data-lv-act': 'addEv' })),
      el('p', { className: 'lv-note' }, t('lowvolt.ev.note') + ' ', unread()),
      c.feeds ? el('p', { className: 'lv-note' }, t('lowvolt.c.feeds', { name: project.boards.find((b) => b.id === c.feeds)?.name || '' })) : null);
  }
  function secTables() {
    return fold('tables', false, t('lowvolt.sec.tables'),
      el('p', { className: 'lv-note' }, t('lowvolt.tbl.help')),
      project.tables.map((tb) => { const p = parseCapacity(tb.text); return el('div', { 'data-lv-tbl': tb.id, className: 'lv-grid' },
        field(t('lowvolt.tbl.name'), input(tb, 'name', 'text')), field(t('lowvolt.tbl.refC'), input(tb, 'refC', 'num'), '°C'),
        field(t('lowvolt.tbl.cite'), input(tb, 'cite', 'text', { maxlength: 300, placeholder: t('lowvolt.ph.cite') }), '', true),
        field(t('lowvolt.tbl.text'), input(tb, 'text', 'area', { placeholder: t('lowvolt.ph.table'), 'data-lv-tbl-text': '' }), '', true, el('small', { className: p.errors.length ? 'lv-warn' : '' }, t('lowvolt.tbl.count', { n: p.rows.length }) + (p.errors.length ? ' ' + t('lowvolt.tbl.bad', { n: p.errors.length, line: p.errors[0].line }) : ''))),
        el('div', { className: 'lv-row lv-wide' }, btn(t('lowvolt.act.useEverywhere'), 'check2-all', () => { for (const c of project.circuits) c.cable.table = tb.id; commit(); }, { 'data-lv-act': 'useTable' }), btn(t('lowvolt.act.removeTable'), 'x-lg', () => { project.tables = project.tables.filter((x) => x !== tb); for (const c of project.circuits) if (c.cable.table === tb.id) c.cable.table = ''; commit(); }))); }),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.act.addTable'), 'plus-lg', () => { project.tables.push({ id: newId('lv'), name: t('lowvolt.new.table', { n: project.tables.length + 1 }), cite: '', text: '' }); commit(); }, { 'data-lv-act': 'addTable' })),
      own(TABLE_FORMAT, t('lowvolt.od.table.help')));
  }
  function secSettings() {
    const S = project.settings, row = (k, unit) => field(t('lowvolt.set.' + k), input(S, k, 'num', { 'data-lv-set': k }), unit, false, REQUIREMENTS[k] ? el('small', {}, REQUIREMENTS[k].cite + ' ', REQUIREMENTS[k].read === 'none' ? unread() : el('span', { className: 'lv-tag' }, t('lowvolt.read.' + REQUIREMENTS[k].read))) : null);
    return fold('settings', false, t('lowvolt.sec.settings'),
      el('p', { className: 'lv-note lv-warn' }, t('lowvolt.req.note')),
      el('div', { className: 'lv-grid' }, row('maxDropPct', '%'), row('ambientC', '°C'), row('tableRefC', '°C'), row('cMax', ''), row('cMin', ''), row('tFinalS', 's'), row('tDistS', 's'), row('ttFinalS', 's'), row('ttDistS', 's'), row('finalMaxA', 'A'), row('rcdS', 's'), row('marginS', 's'),
        field(t('lowvolt.set.arcEquipment'), input(S, 'arcEquipment', ['panel', 'switchgear', 'open', 'cable'].map((k) => [k, t('lowvolt.opt.equipment.' + k)]))), row('arcDistanceMm', 'mm'), row('arcMaxS', 's'),
        field(t('lowvolt.set.arcGrounded'), input(S, 'arcGrounded', [['true', t('lowvolt.opt.yes')], ['false', t('lowvolt.opt.no')]], {}, { after: () => { S.arcGrounded = S.arcGrounded !== 'false' && S.arcGrounded !== false; } }))));
  }
  function secResult(r) {
    const boards = new Map(r.boards.map((b) => [b.id, b]));
    const badge = (st) => el('span', { className: 'lv-badge ' + (st === 'fail' ? 'lv-err' : st === 'warn' ? 'lv-warn' : 'lv-ok') }, t('lowvolt.status.' + st));
    let pic = null; try { pic = picture(diagram(r, { ik: t('lowvolt.w.ik'), ikmin: t('lowvolt.w.ikmin') })); pic.setAttribute('data-lv-pic', ''); } catch { pic = null; }
    const cells = tableRows(r, t);
    const pairs = r.pairs; if (!pairs.some((p) => p.down === pairPick)) pairPick = pairs[0]?.down || '';
    const pairSel = el('select', { 'data-lv': 'pair', 'aria-label': t('lowvolt.sel.pick') }, pairs.map((p) => el('option', { value: p.down }, p.downName + ' / ' + p.upName)));
    pairSel.value = pairPick; pairSel.onchange = () => { pairPick = pairSel.value; draw(); };
    const pr = pairs.find((p) => p.down === pairPick), row = pr && r.circuits.find((c) => c.id === pr.down), b = row && boards.get(row.board);
    let chart = null;
    if (pr && row && row.device.ok) {
      const upCv = b.feeder ? r.circuits.find((c) => c.id === b.feeder).device : (r.project.source.device ? curves(r.project.source.device) : null);
      const devs = [{ id: 'down', cv: row.device, label: pr.downName }]; if (upCv && upCv.ok) devs.push({ id: 'up', cv: upCv, label: pr.upName });
      chart = tccChart(devs, [{ I: row.ik1Min, label: t('lowvolt.w.ikmin') }, { I: b.ikMax, label: t('lowvolt.w.ik') }].filter((m) => m.I > 0), { current: t('lowvolt.tcc.current'), time: t('lowvolt.tcc.time') });
    }
    return fold('result', true, t('lowvolt.sec.result'),
      el('p', { className: 'lv-note', 'data-lv-total': '' }, t('lowvolt.total', { kw: fx(r.totals.demandW / 1000, 2), kva: fx(Math.hypot(r.totals.demandW, r.totals.demandVar) / 1000, 2) })),
      pic,
      el('h4', {}, t('lowvolt.sec.boards')),
      table([t('lowvolt.col.board'), t('lowvolt.b.demand'), t('lowvolt.b.drop'), t('lowvolt.b.ikmax'), t('lowvolt.b.ip'), t('lowvolt.b.ikmin')], r.boards.map((x) => el('tr', { 'data-lv-rboard': x.id }, el('td', {}, (x.tag ? x.tag + ' ' : '') + x.name), el('td', {}, fx(x.demandW / 1000, 2) + ' kW'), el('td', {}, fx(x.dropPct, 2) + ' %'), el('td', { 'data-lv-ikmax': '' }, fx(x.ikMax, 0) + ' A'), el('td', {}, fx(x.ip, 0) + ' A'), el('td', {}, fx(x.ik1Min, 0) + ' A'))), { 'data-lv-table': 'rboards' }),
      el('h4', {}, t('lowvolt.sec.circuits')),
      table(COLUMNS.map((c) => t('lowvolt.col.' + c)), r.circuits.map((c, i) => el('tr', { 'data-lv-row': c.id }, cells[i].map((v, j) => el('td', { 'data-lv-col': COLUMNS[j] }, j === cells[i].length - 1 ? badge(c.status) : String(v))))), { 'data-lv-table': 'result' }),
      el('p', { className: 'lv-note' }, t('lowvolt.r.pickednote')),
      r.notes.map((n) => el('p', { className: 'lv-note lv-warn' }, t(n.key))),
      el('h4', {}, t('lowvolt.sel.title')),
      pairs.length ? el('div', {}, el('div', { className: 'lv-row' }, pairSel, pr ? el('span', { className: 'lv-badge ' + (pr.verdict === 'full' ? 'lv-ok' : 'lv-warn'), 'data-lv-verdict': '' }, t('lowvolt.sel.' + pr.verdict) + (pr.limitA ? ' ' + fx(pr.limitA, 0) + ' A' : '')) : null), chart, el('p', { className: 'lv-note' }, t('lowvolt.sel.note'))) : el('p', { className: 'lv-note' }, t('lowvolt.sel.none.pairs')),
      el('h4', {}, t('lowvolt.arc.title')),
      // i18n-ignore: a unit symbol
      r.arc.length ? table([t('lowvolt.col.board'), t('lowvolt.arc.ibf'), t('lowvolt.arc.ia'), t('lowvolt.arc.time'), t('lowvolt.arc.cal'), t('lowvolt.arc.boundary')], r.arc.map((a) => el('tr', { 'data-lv-arc': a.board }, el('td', {}, a.name), el('td', {}, fx(boards.get(a.board).ikMax / 1000, 2) + ' kA'), el('td', {}, fx(a.iaKA, 2) + ' kA'), el('td', {}, fx(a.timeS, 3) + ' s' + (a.capped ? ' ' + t('lowvolt.arc.capped') : '')), el('td', { 'data-lv-cal': '' }, fx(a.cal, 2) + ' cal/cm² (' + fx(a.joule, 1) + ' J/cm²)'), el('td', {}, fx(a.boundaryMm, 0) + ' mm'))), { 'data-lv-table': 'arc' }) : null,
      el('p', { className: 'lv-note lv-warn', 'data-lv-arcnote': '' }, t('lowvolt.arc.note') + ' ', unread()),
      el('h4', {}, t('lowvolt.sec.problems')),
      r.problems.length ? table(null, r.problems.map((q) => el('tr', { className: q.severity === 'error' ? 'lv-err' : q.severity === 'warning' ? 'lv-warn' : '', 'data-lv-problem': q.code }, el('td', {}, t('lowvolt.sev.' + q.severity)), el('td', { className: 'lv-wrap' }, t(q.key, fmtVars(q.vars)))))) : el('p', { className: 'lv-note lv-ok' }, t('lowvolt.p.none')));
  }
  function secExchange() {
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-lv-file': '' });
    file.onchange = async () => { const f = file.files && file.files[0]; if (!f) return; const r = fromText(await f.text()); file.value = ''; if (!r.ok) { say(t('lowvolt.x.badfile', { why: r.errors[0] ? r.errors[0].text : '' }), 'lv-err'); return; } api.offer(r.doc, null, f.name); };
    const kindWord = (k) => t('lowvolt.x.kind.' + k);
    let body = null;
    if (pending) {
      const boxes = [];
      body = el('div', { 'data-lv-diff': '' },
        el('p', { className: 'lv-note' }, t('lowvolt.x.diffs', { n: pending.diffs.length, from: pending.from || '' })),
        pending.diffs.length ? table([' ', t('lowvolt.x.what'), t('lowvolt.x.change')], pending.diffs.map((d) => {
          const cb = el('input', { type: 'checkbox', className: 'form-check-input', 'data-lv-diffbox': d.kind + ':' + d.id }); cb.checked = d.change !== 'removed'; boxes.push([cb, d]);
          return el('tr', { 'data-lv-diffrow': d.change }, el('td', {}, cb), el('td', {}, kindWord(d.kind) + ' ' + (d.name || d.id)), el('td', { className: 'lv-wrap' }, d.change === 'changed' ? d.fields.map((f) => t('lowvolt.x.field', { field: f.field, from: f.from === null ? '–' : Array.isArray(f.from) ? f.from.length : String(f.from), to: f.to === null ? '–' : Array.isArray(f.to) ? f.to.length : String(f.to) })).join('; ') : t('lowvolt.x.' + d.change)));
        }), { 'data-lv-table': 'diff' }) : null,
        el('div', { className: 'lv-row' },
          pending.diffs.length ? btn(t('lowvolt.x.take'), 'check-lg', () => {
            const picks = new Set(boxes.filter(([cb]) => cb.checked).map(([, d]) => d.kind + ':' + d.id));
            const merged = merge(mineDoc(), pending.doc, picks, pending.only);
            project = fromExchange(merged, project, null); const n = picks.size; pending = null; save(); draw(); say(t('lowvolt.x.taken', { n }));
          }, { 'data-lv-act': 'take' }) : null,
          btn(t('lowvolt.x.cancel'), 'x-lg', () => { pending = null; draw(); })));
    }
    return fold('exchange', !!pending, t('lowvolt.sec.exchange'),
      el('p', { className: 'lv-note' }, t('lowvolt.x.help')),
      el('div', { className: 'lv-row' },
        btn(t('lowvolt.x.save'), 'box-arrow-up', () => { host.download(base() + '.elecx.json', toText(api.exchange()), 'application/json'); say(t('lowvolt.x.saved')); }, { 'data-lv-act': 'xsave' }),
        btn(t('lowvolt.x.open'), 'box-arrow-in-down', () => file.click(), { 'data-lv-act': 'xopen' }), file,
        ...(host.actions || []).map((a) => btn(a.label, a.icon || null, () => run(a.run), { 'data-lv-act': a.id }))),
      body);
  }

  /** What the EC.5.2 / EC.12.2 sections use (panel2.js): the same small builders and the live project. */
  const extra = { own, state: { routePick: '', harmPick: '', packPick: '', curvePick: '', curveCircuit: '' }, t, el, icon, fold, input, field, btn, xBtn, table, tip, unread, host, storage: host.storage, download: host.download, project: () => project, commit: () => commit(), draw: () => draw(), say, current: () => current,
    set: (p) => api.set(p), openSection: (id) => api.openSection(id), exchange: () => mineDoc(new Date().toISOString()), offer: (doc, only, from) => api.offer(doc, only, from), applyLive: (doc, from) => applyLive(doc, from) };
  /** A live document from the other window, taken at once: everything it carries and I do not have the same; what it removed stays until the person says. */
  function applyLive(doc, from) {
    const only = doc && doc.origin && doc.origin.tool === 'lowvolt' ? null : LOWVOLT_FIELDS;
    const diffs = diff(mineDoc(), doc, only), picks = new Set(diffs.filter((d) => d.change !== 'removed').map((d) => d.kind + ':' + d.id));
    if (picks.size) { const merged = merge(mineDoc(), doc, picks, only); project = fromExchange(merged, project, null); }
    const rt = doc && doc.ext && doc.ext.lowvolt && doc.ext.lowvolt.routes;
    if (rt && doc.origin && doc.origin.tool === 'lowvolt' && JSON.stringify(rt) !== JSON.stringify(project.routes)) { project.routes = rt; picks.add('routes'); }
    project = cleanProject(project); save();
    return { n: picks.size, left: diffs.length - [...picks].filter((x) => x !== 'routes').length, from };
  }
  const svgText = (n) => (n ? new XMLSerializer().serializeToString(n) : '');
  function reportPage() {
    let pic = ''; try { pic = svgText(picture(diagram(current, { ik: t('lowvolt.w.ik'), ikmin: t('lowvolt.w.ikmin') }))); } catch { pic = ''; }
    const curves = [];
    for (const pr of current.pairs.slice(0, 12)) {
      try {
        const row = current.circuits.find((c) => c.id === pr.down), b = current.boards.find((x) => x.id === row.board), upCv = b.feeder ? current.circuits.find((c) => c.id === b.feeder).device : (current.project.source.device ? curves_(current.project.source.device) : null);
        const devs = [{ id: 'down', cv: row.device, label: pr.downName }]; if (upCv && upCv.ok) devs.push({ id: 'up', cv: upCv, label: pr.upName });
        curves.push({ title: pr.downName + ' / ' + pr.upName, svg: svgText(tccChart(devs, [{ I: row.ik1Min, label: t('lowvolt.w.ikmin') }, { I: b.ikMax, label: t('lowvolt.w.ik') }].filter((m) => m.I > 0), { current: t('lowvolt.tcc.current'), time: t('lowvolt.tcc.time') })) });
      } catch { /* a chart that cannot be drawn is left out */ }
    }
    return reportHtml(current, t, { picture: pic, curves, harmonics: analyzeHarmonics(current), packName: (host.storage.get && host.storage.get('packname')) || '' });
  }
  const curves_ = curves;
  const mineDoc = (at = '') => toExchange(project, { result: current, app: host.id || '', at });
  const run = async (fn) => { try { const m = await fn(api); say(m || ''); } catch (err) { say(String((err && err.message) || err), 'lv-err'); } };
  function draw() {
    const was = new Set([...root.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-lv-sec'))), first = !root.querySelector('details');
    const scroll = root.parentElement ? root.parentElement.scrollTop : 0;
    current = calculate(project);
    if (!liveLink) liveLink = createLiveLink(extra);
    const es = settingsSections(extra);
    const secs = [es.electrical(), secSource(), secBoards(), secCircuits(), secTables(), secSettings(), ...extraSections(extra, liveLink), secResult(current), es.demand(), secExchange()];
    for (const d of secs) { const id = d.getAttribute('data-lv-sec'); if (!first && id !== 'exchange') d.open = was.has(id); if (id === 'circuits' && pick) d.open = true; if (id === 'exchange' && (pending || was.has('exchange'))) d.open = true; }
    root.replaceChildren(el('div', { className: 'lv-panel' },
      el('p', { className: 'lv-note lv-warn', 'data-lv-notice': '' }, icon('exclamation-triangle'), ' ', t('lowvolt.notice')),
      ...(host.notes || []).map((n) => el('p', { className: 'lv-note' }, n)),
      ...secs,
      el('div', { className: 'lv-row' },
        btn(t('lowvolt.act.csv'), 'filetype-csv', () => { host.download(base() + '-circuits.csv', reportCsv(current, t), 'text/csv'); say(t('lowvolt.act.csv.done')); }, { 'data-lv-act': 'csv' }),
        btn(t('lowvolt.act.html'), 'printer', () => { host.download(base() + ' report.html', reportPage(), 'text/html'); say(t('lowvolt.act.html.done')); }, { 'data-lv-act': 'html' }),
        btn(t('lowvolt.act.md'), 'file-earmark-text', () => { host.download(base() + ' calculation.md', reportMd(current, t), 'text/markdown'); say(t('lowvolt.act.md.done')); }, { 'data-lv-act': 'md' }),
        btn(t('lowvolt.act.sample'), 'arrow-counterclockwise', () => { project = sampleProject(); pick = ''; pending = null; save(); draw(); say(t('lowvolt.act.sample.done')); }, { 'data-lv-act': 'sample' })),
      status));
    if (root.parentElement) root.parentElement.scrollTop = scroll;
    if (host.problems) { try { host.problems.set(current.problems.filter((q) => q.severity !== 'info').map((q) => ({ code: q.code, part: q.code + ':' + q.about, severity: q.severity === 'error' ? 'error' : 'warning', text: t(q.key, fmtVars(q.vars)), about: [] }))); } catch { /* a build without Problems */ } }
    return current;
  }
  const api = {
    result: () => current, project: () => cleanProject(project), refresh: draw,
    /** Open a section and bring it into view (the app's Building demand command). */
    openSection(id) { const d = root.querySelector('[data-lv-sec="' + id + '"]'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } return !!d; },
    set(p) { project = cleanProject(p); pick = ''; pending = null; save(); return draw(); },
    exchange: () => mineDoc(new Date().toISOString()), reportHtml: () => reportPage(), live: () => liveLink, applyLive,
    /** Show what a file or a host's model has that this project does not; nothing is taken until the person says so. */
    offer(doc, only = null, from = '') { const use = only || (doc && doc.origin && doc.origin.tool === 'lowvolt' ? null : LOWVOLT_FIELDS); pending = { doc, only: use, from, diffs: diff(mineDoc(), doc, use) }; draw(); say(t('lowvolt.x.diffs', { n: pending.diffs.length, from })); return pending.diffs; },
    pending: () => pending,
    unmount() { removeEventListener('cc-lowvolt-rules', onRules); for (const b of blocks.values()) b.destroy(); if (liveLink) liveLink.close(); unoffer(); document.getElementById('lv-panel-css')?.remove(); },
  };
  const onRules = () => { try { draw(); } catch { /* the panel is gone */ } };
  addEventListener('cc-lowvolt-rules', onRules);   // a rule add-on switched on or off (EC.12.2)
  draw();
  const unoffer = offerBinderPage({ id: 'lowvolt', title: () => t('lowvolt.report.title') + ': ' + project.name, md: () => (current ? reportMd(current, t) : '') });
  return api;
}
