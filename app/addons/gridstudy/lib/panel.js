/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Grid study panel (0.12 EC.11), the same in every host. The only file of lib/grid that touches a page, and only inside
 * mountPanel(). Text is always set as text, never as HTML. Bootstrap 5.3 classes and tooltips; icons are Bootstrap Icons.
 *
 * mountPanel(root, host) → { net(), setNet(net), run(study, opts) → result, results, loadExample(id), openText(name, text), plant(values), devices(list), unmount() }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), problems?: { set(list) },
 *          actions: [{ id, label, icon, run(ctx) → text | Promise }], notes?: [text] }       ctx = { net, lf, faults, ents, tccEnts, t }
 */
import * as M from './model.js';
import { sldEnts, extent, LAYERS } from './sld.js';
import * as TCC from './tcc.js';
import * as PL from './plant.js';
import * as SCL from './scl.js';
import { readEpw } from '../weather/epw.js';
import { reportMd, reportCsv, offerBinderPage } from './report.js';
import { TOOLS as DEPTH_TOOLS, ORDER as DEPTH_ORDER } from './depth.js';
import { buildTool } from './depth-ui.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });   // i18n-ignore: icon class name
const CSS = `
.gs-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem;font-size:.875rem;min-width:0;max-width:100%;overflow-wrap:anywhere}
.gs-panel p{white-space:normal;margin:.2rem 0}
.gs-fold{min-width:0;max-width:100%}
.gs-fold>.gs-body>*{min-width:0;max-width:100%}
.gs-fold>.gs-head{display:flex;justify-content:space-between;align-items:center;width:100%;background:none;border:0;color:inherit;font-weight:600;padding:.35rem 0;text-align:left}
.gs-fold>.gs-body{padding:.2rem 0 .55rem;display:grid;gap:.4rem;min-width:0}
.gs-fold>.gs-body[hidden]{display:none}
.gs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem}
.gs-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.gs-field>span{font-size:.8em;opacity:.85}
.gs-panel select.form-select{padding-right:1.6rem}
.gs-scroll{overflow:auto;max-height:18rem;max-width:100%}
.gs-table{width:100%;border-collapse:collapse;font-size:.8125rem}
.gs-table th,.gs-table td{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:middle;white-space:nowrap}
.gs-table th{font-weight:600;position:sticky;top:0;background:var(--panel,var(--bs-body-bg,#fff));z-index:1}
.gs-table td.num,.gs-table th.num{text-align:right;font-variant-numeric:tabular-nums}
.gs-edit td{padding:.08rem .12rem}
.gs-edit input.form-control,.gs-edit select.form-select{min-width:3.6rem;width:100%}
.gs-edit input.gs-wide{min-width:7rem}
.gs-x{border:0;background:none;color:inherit;padding:0 .2rem;line-height:1;opacity:.7;font-size:.8rem}
.gs-x:hover{opacity:1;color:#b91c1c}
.gs-note{font-size:.8125rem;opacity:.9}
.gs-warn{color:#b45309}
.gs-err{color:#b91c1c}
.gs-ok{color:#15803d}
.gs-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.gs-pic{width:100%;height:auto;max-height:26rem;background:rgba(128,128,128,.08);border-radius:.25rem}
.gs-panel h4{font-size:.875rem;font-weight:600;margin:.4rem 0 .1rem}
.gs-bars{display:grid;grid-template-columns:repeat(12,1fr);gap:2px;align-items:end;height:4.5rem}
.gs-bars>div{background:#2f8fd8;min-height:1px}
.gs-bars>div.gs-load{background:#b0489b}
`;
const INK = { 'GRID-BUS': 'currentColor', 'GRID-LINE': '#2f6fd8', 'GRID-TRAFO': '#b0489b', 'GRID-GEN': '#2e7d32', 'GRID-LOAD': '#c2410c', 'GRID-TEXT': 'currentColor', 'GRID-RESULT': '#0e7490', 'GRID-FAULT': '#b91c1c' };
const fx = (v, dp = 2) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: dp }) : '–');

/** Neutral entities as a picture (y up in the drawing, down on the screen). */
export function picture(ents, { cls = 'gs-pic', label = '' } = {}) {
  const b = extent(ents), w = Math.max(1, b[2] - b[0]), h = Math.max(1, b[3] - b[1]), pad = Math.max(w, h) * 0.03 + 2, lw = Math.max(w, h) / 420;
  const svg = sv('svg', { viewBox: `${b[0] - pad} ${-(b[3] + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: cls, role: 'img', preserveAspectRatio: 'xMidYMid meet', 'aria-label': label });
  for (const e of ents) {
    const ink = INK[e.layer] || 'currentColor';
    if (e.type === 'poly') svg.append(sv(e.closed ? 'polygon' : 'polyline', { points: e.pts.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: 'none', stroke: ink, 'stroke-width': e.layer === 'GRID-BUS' ? lw * 3.2 : e.curve ? lw * 1.8 : lw, 'stroke-linejoin': 'round' }));
    else if (e.type === 'line') svg.append(sv('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1], stroke: ink, 'stroke-width': e.grid ? lw * 0.4 : lw, 'stroke-opacity': e.grid ? 0.45 : 1 }));
    else if (e.type === 'circle') svg.append(sv('circle', { cx: e.c[0], cy: -e.c[1], r: e.r, fill: 'none', stroke: ink, 'stroke-width': lw }));
    else if (e.type === 'text') { const tx = sv('text', { x: e.at[0], y: -e.at[1] + e.h * 0.35, 'font-size': e.h * 1.25, fill: ink, 'text-anchor': e.ha === 'left' ? 'start' : e.ha === 'right' ? 'end' : 'middle' }); tx.textContent = e.s; svg.append(tx); }
  }
  return svg;
}
/** Lines against time. series = [{ name, pts: [[x, y]] }] */
export function chart(series, { xLabel = '', yLabel = '' } = {}) {
  const W = 320, H = 170, L = 34, B = 22, T = 8, Rm = 8, all = series.flatMap((s) => s.pts);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gs-pic', role: 'img' });
  if (!all.length) return svg;
  let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; } if (x1 - x0 < 1e-9) x1 = x0 + 1;
  const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - Rm), Y = (y) => H - B - (y - y0) / (y1 - y0) * (H - B - T), inks = ['#2f6fd8', '#b0489b', '#2e7d32', '#c2410c', '#0e7490', '#b91c1c', '#7c3aed', '#a16207'];
  svg.append(sv('rect', { x: L, y: T, width: W - L - Rm, height: H - B - T, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.5 }));
  const label = (x, y, s, anchor = 'middle') => { const tx = sv('text', { x, y, 'font-size': 8, fill: 'currentColor', 'text-anchor': anchor }); tx.textContent = s; svg.append(tx); };
  for (let i = 0; i <= 4; i++) { const yv = y0 + (y1 - y0) * i / 4, xv = x0 + (x1 - x0) * i / 4; svg.append(sv('line', { x1: L, x2: W - Rm, y1: Y(yv), y2: Y(yv), stroke: 'currentColor', 'stroke-width': 0.2, 'stroke-opacity': 0.5 })); label(L - 3, Y(yv) + 3, fx(yv, 0), 'end'); label(X(xv), H - B + 9, fx(xv, 2)); }
  label((L + W - Rm) / 2, H - 2, xLabel); label(4, T + 6, yLabel, 'start');
  series.forEach((s, i) => { const step = Math.max(1, Math.floor(s.pts.length / 400)); svg.append(sv('polyline', { points: s.pts.filter((_, k) => k % step === 0 || k === s.pts.length - 1).map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' '), fill: 'none', stroke: inks[i % inks.length], 'stroke-width': 1 })); label(W - Rm - 2, T + 9 + 9 * i, s.name, 'end'); svg.lastChild.setAttribute('fill', inks[i % inks.length]); });
  return svg;
}

const BUS_COLS = [['id', 'text'], ['name', 'text', 'wide'], ['kV', 'num'], ['type', ['slack', 'pv', 'pq']], ['V', 'num'], ['Pd', 'num'], ['Qd', 'num'], ['Bs', 'num']];
const BR_COLS = [['id', 'text'], ['kind', ['line', 'transformer']], ['from', 'bus'], ['to', 'bus'], ['unit', ['pu', 'ohm', 'plate']], ['r', 'num'], ['x', 'num'], ['b', 'num'], ['r0', 'num'], ['x0', 'num'], ['Sr', 'num'], ['uk', 'num'], ['ur', 'num'], ['UrHV', 'num'], ['UrLV', 'num'], ['tap', 'num'], ['vector', ['', 'Dyn', 'YNd', 'YNyn']], ['rating', 'num']];
const GEN_COLS = [['id', 'text'], ['bus', 'bus'], ['kind', ['gen', 'feeder']], ['P', 'num'], ['Qmin', 'num'], ['Qmax', 'num'], ['Sr', 'num'], ['Ur', 'num'], ['xd2', 'num'], ['xd1', 'num'], ['H', 'num'], ['cosphi', 'num'], ['Sk', 'num'], ['rx', 'num'], ['z0r', 'num']];
const DEV_COLS = [['id', 'text'], ['kind', ['relay', 'table', 'cable']], ['standard', ['iec', 'ieee']], ['curve', ['NI', 'VI', 'EI', 'LTI', 'MI']], ['pickup', 'num'], ['tms', 'num'], ['td', 'num'], ['instPickup', 'num'], ['instTime', 'num'], ['kV', 'num'], ['points', 'text', 'wide'], ['k', 'num'], ['S', 'num']];
const PLANT_DEFAULT = { lat: 48, lon: 11, tz: 1, tilt: 30, azimuth: 180, pr: 0.8, yearYield: 1000, loadYear: 4000, shape: 'home', pvKw: 5, batteryKwh: 5, batteryKw: 2.5, effCharge: 0.95, effDischarge: 0.95, socMin: 0.1, exportLimitKw: '', pvSizes: '2, 4, 6, 8, 10', batterySizes: '0, 5, 10', target: 60, costPerKw: '', costPerKwh: '' };
const PLANT_FIELDS = [['lat', 'deg'], ['lon', 'deg'], ['tz', 'h'], ['tilt', 'deg'], ['azimuth', 'deg'], ['pr', ''], ['yearYield', 'kWh/kW'], ['loadYear', 'kWh'], ['pvKw', 'kW'], ['batteryKwh', 'kWh'], ['batteryKw', 'kW'], ['effCharge', ''], ['effDischarge', ''], ['socMin', ''], ['exportLimitKw', 'kW']];
const DEV_DEFAULT = [{ id: 'R1', kind: 'relay', standard: 'iec', curve: 'NI', pickup: 100, tms: 0.1 }, { id: 'R2', kind: 'relay', standard: 'iec', curve: 'NI', pickup: 200, tms: 0.3 }];

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('gs-panel-css')) document.head.append(el('style', { id: 'gs-panel-css' }, CSS));
  const get = (k, d) => { try { const v = host.storage.get(k); return v === undefined || v === null ? d : v; } catch { return d; } };
  const put = (k, v) => { try { host.storage.set(k, v); } catch { /* storage is a convenience */ } };
  let net = M.cleanNet(get('net', null) || M.EXAMPLES.ieee14((k) => t(k)));
  let exampleId = get('example', 'ieee14');
  let devices = get('devices', DEV_DEFAULT), plant = { ...PLANT_DEFAULT, ...get('plant', {}) }, study = { which: 'max', types: ['3ph'], Tk: 1, faultBus: '', at: 0.1, clear: 0.1, trip: '', tEnd: 3, currents: '1000, 3000', cti: 0.3, refKV: '', ...get('study', {}) };
  const results = { lf: null, faults: null, stab: null, grade: null, plant: null, size: null, scl: null };
  let weather = null, loadFile = null, sclDoc = null;
  const open = new Set(get('open', ['net', 'sld']));
  const status = el('p', { className: 'gs-note', role: 'status', 'aria-live': 'polite' });
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'gs-note ' + cls; };
  const save = () => { put('net', net); put('devices', devices); put('plant', plant); put('study', study); put('example', exampleId); };
  const tips = [];
  const tip = (node, text) => { node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); node.setAttribute('aria-label', text); try { if (window.bootstrap && window.bootstrap.Tooltip) tips.push(new window.bootstrap.Tooltip(node, { container: 'body' })); } catch { /* no Bootstrap script on this page */ } return node; };
  const button = (id, label, ic, fn, cls = 'btn-outline-secondary') => el('button', { type: 'button', className: (cls === 'btn-primary' ? 'btn-plot' : 'btn-line') + ' btn-xs-cc', 'data-gs-act': id, onclick: fn }, ic ? icon(ic) : null, ic ? ' ' : null, label);
  const input = (key, value, type = 'number', onchange) => el('input', { type, className: 'form-control form-control-sm', 'data-gs': key, value: value ?? '', step: type === 'number' ? 'any' : null, onchange });
  const select = (key, options, value, onchange) => { const s = el('select', { className: 'form-select form-select-sm', 'data-gs': key, onchange }, options.map(([v, label]) => el('option', { value: v }, label))); s.value = value ?? ''; return s; };
  const field = (label, control, hint) => el('label', { className: 'gs-field' }, el('span', {}, label), control, hint ? el('small', { className: 'gs-note' }, hint) : null);
  const table = (head, rows, numFrom = 1) => el('div', { className: 'gs-scroll' }, el('table', { className: 'gs-table' }, el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { className: i >= numFrom ? 'num' : '' }, h)))), el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, r.cells.map((c, i) => el('td', { className: i >= numFrom ? 'num' : '' }, c ?? '')))))));
  const problemList = (list) => (list && list.length ? el('div', {}, list.slice(0, 40).map((p) => el('p', { className: 'gs-note ' + (p.severity === 'error' ? 'gs-err' : p.severity === 'warning' ? 'gs-warn' : ''), 'data-gs-problem': p.code }, icon(p.severity === 'error' ? 'x-octagon' : p.severity === 'warning' ? 'exclamation-triangle' : 'info-circle'), ' ', t(p.key, p.vars) + (p.line ? ' ' + t('gridstudy.line', { line: p.line }) : '')))) : null);
  const aid = () => el('p', { className: 'gs-note gs-warn' }, t('gridstudy.aid'));

  /** An editable table of rows. cols = [[key, 'text' | 'num' | 'bus' | [options], 'wide'?]] */
  function editor(name, cols, rows, make, changed) {
    const busOpts = () => net.buses.map((b) => [b.id, b.id]);
    const body = el('tbody');
    const draw = () => body.replaceChildren(...rows.map((r, i) => el('tr', {}, cols.map(([k, kind, wide]) => {
      const set = (v) => { if (v === '' && kind === 'num') delete r[k]; else r[k] = kind === 'num' ? Number(v) : v; changed(); };
      if (Array.isArray(kind) || kind === 'bus') { const opts = kind === 'bus' ? busOpts() : kind.map((o) => [o, o === '' ? '–' : t('gridstudy.opt.' + o)]); return el('td', {}, select(name + '.' + i + '.' + k, opts, r[k] ?? (kind === 'bus' ? '' : kind[0]), (e) => set(e.target.value))); }
      const inp = input(name + '.' + i + '.' + k, r[k] ?? '', kind === 'num' ? 'number' : 'text', (e) => set(e.target.value.trim())); if (wide) inp.classList.add('gs-wide'); return el('td', {}, inp);
    }), el('td', {}, tip(el('button', { type: 'button', className: 'gs-x', 'data-gs-remove': name + '.' + i, onclick: () => { rows.splice(i, 1); changed(); draw(); } }, icon('x-lg')), t('gridstudy.row.remove'))))));
    draw();
    return el('div', {}, el('div', { className: 'gs-scroll' }, el('table', { className: 'gs-table gs-edit', 'data-gs-table': name }, el('thead', {}, el('tr', {}, cols.map(([k]) => tip(el('th', {}, t('gridstudy.col.' + k)), t('gridstudy.tip.' + k))), el('th', {}))), body)),
      el('div', { className: 'gs-row' }, button('add-' + name, t('gridstudy.row.add'), 'plus-lg', () => { rows.push(make()); changed(); draw(); })));
  }
  const nextId = (rows, p) => { let i = rows.length + 1; while (rows.some((r) => r.id === p + i)) i++; return p + i; };

  const bodies = {}, heads = {};
  function fold(id, build) {
    const body = el('div', { className: 'gs-body', 'data-gs-sec': id, hidden: !open.has(id) }), caret = icon(open.has(id) ? 'chevron-down' : 'chevron-right');
    { const rc = body.replaceChildren.bind(body); body.replaceChildren = (...k) => rc(...k.filter((c) => c !== null && c !== undefined && c !== false)); }   // a part that is not there (null) must not be written as the word null
    const head = el('button', { type: 'button', className: 'gs-head', 'aria-expanded': open.has(id) ? 'true' : 'false', 'data-gs-fold': id, onclick: () => { const now = body.hidden; body.hidden = !now; head.setAttribute('aria-expanded', now ? 'true' : 'false'); caret.className = 'bi bi-' + (now ? 'chevron-down' : 'chevron-right'); if (now) { open.add(id); build(body); } else open.delete(id); put('open', [...open]); } }, el('span', {}, t('gridstudy.sec.' + id)), caret);   // i18n-ignore: icon class name
    bodies[id] = { body, build }; heads[id] = head;
    if (open.has(id)) build(body);
    return el('div', { className: 'gs-fold' }, head, body);
  }
  const redraw = (id) => { const b = bodies[id]; if (b && !b.body.hidden) b.build(b.body); };
  const stale = () => { for (const k of ['lf', 'faults', 'stab']) results[k] = null; };
  const netChanged = () => { save(); stale(); redraw('sld'); push(); };

  // ------------------------------------------------------------------ studies
  function run(what, opts = {}) {
    try {
      if (what === 'lf') results.lf = M.runLoadFlow(net);
      else if (what === 'sc') results.faults = M.runFaults(net, { types: study.types, which: study.which, Tk: Number(study.Tk) || 1, ...opts });
      else if (what === 'stab' || what === 'cct') { const bus = study.faultBus || (net.buses[0] || {}).id; results.stab = M.runStability(net, { fault: { bus, at: Number(study.at) || 0, clear: Number(study.clear) || 0, trip: study.trip ? [study.trip] : [] }, tEnd: Number(study.tEnd) || 3, cct: what === 'cct', ...opts }); }
      else if (what === 'grade') results.grade = { ...TCC.grade(devList(), { currents: nums(study.currents), cti: Number(study.cti) || 0.3, refKV: Number(study.refKV) || 0 }), curves: TCC.curves(devList(), { Imin: 10, Imax: 1e5, refKV: Number(study.refKV) || 0 }) };
      else if (what === 'plant' || what === 'size') {
        const place = { lat: Number(plant.lat), lon: Number(plant.lon), tz: Number(plant.tz) }, gen = PL.pvProfile({ place: weather ? weather.place : place, tilt: Number(plant.tilt), azimuth: Number(plant.azimuth), pr: Number(plant.pr) || 0.8, hours: weather ? weather.hours : null, yearYield: Number(plant.yearYield) || 1000 });
        const load = PL.loadProfile({ yearKwh: Number(plant.loadYear) || 0, shape: plant.shape, values: loadFile });
        const common = { gen, load, effCharge: Number(plant.effCharge) || 0.95, effDischarge: Number(plant.effDischarge) || 0.95, socMin: Number(plant.socMin) || 0, exportLimitKw: plant.exportLimitKw === '' || plant.exportLimitKw == null ? Infinity : Number(plant.exportLimitKw) };
        if (what === 'plant') results.plant = { ...PL.simulate({ ...common, pvKw: Number(plant.pvKw) || 0, batteryKwh: Number(plant.batteryKwh) || 0, batteryKw: plant.batteryKw === '' ? undefined : Number(plant.batteryKw) }), weather: !!weather, ownLoad: !!loadFile };
        else results.size = { ...PL.size({ ...common, pvSizes: nums(plant.pvSizes), batterySizes: nums(plant.batterySizes), target: (Number(plant.target) || 0) / 100, costPerKw: plant.costPerKw === '' ? null : Number(plant.costPerKw), costPerKwh: plant.costPerKwh === '' ? null : Number(plant.costPerKwh), batteryHours: 2 }), weather: !!weather };
      }
    } catch (err) { say(String((err && err.message) || err), 'gs-err'); return null; }
    const map = { lf: 'lf', sc: 'sc', stab: 'stab', cct: 'stab', grade: 'prot', plant: 'plant', size: 'plant' };
    redraw(map[what]); if (what === 'lf' || what === 'sc') redraw('sld'); push();
    return results[{ sc: 'faults', cct: 'stab' }[what] || what];
  }
  const nums = (s) => String(s || '').split(/[,;\s]+/).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
  const devList = () => devices.map((d) => { const o = { ...d, kind: d.kind || 'relay' }; if (o.instPickup > 0) o.inst = { pickup: o.instPickup, time: o.instTime > 0 ? o.instTime : 0.02 }; if (o.kind === 'table') o.points = String(d.points || '').split(/[;|]/).map((p) => p.split(/[,\s]+/).filter(Boolean).map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)); return o; });
  function push() {
    if (!host.problems) return;
    const list = [...(results.lf ? results.lf.problems : []), ...(results.faults ? results.faults.problems : []), ...(results.stab ? results.stab.problems : []), ...(results.grade ? results.grade.problems : [])];
    try { host.problems.set(list.filter((p) => p.severity !== 'info').map((p, i) => ({ code: p.key, part: p.code + ':' + i, severity: p.severity === 'error' ? 'error' : 'warning', text: t(p.key, p.vars), about: [] }))); } catch { /* a build without Problems */ }
  }
  const ctx = () => ({ net, lf: results.lf, faults: results.faults, ents: sldEnts(net, { lf: results.lf, faults: results.faults }), tccEnts: results.grade ? TCC.plotEnts(results.grade.curves) : null, t });
  const act = async (fn) => { try { say(''); const m = await fn(ctx()); say(m || ''); } catch (err) { say(String((err && err.message) || err), 'gs-err'); } };
  const baseName = () => String(net.name || 'network').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'network';

  function openText(name, text) {
    const lower = String(name).toLowerCase();
    if (/\.(scd|ssd|icd|cid|iid|sed|xml)$/.test(lower) || /^\s*<\?xml|^\s*<SCL/.test(text)) { const r = SCL.readScl(text); results.scl = { name, ...r }; sclDoc = r.ok ? r.doc : null; open.add('scl'); showOpen('scl'); say(r.ok ? t('gridstudy.scl.read', { name, n: r.problems.length }) : t('gridstudy.scl.refused', { name }), r.ok ? '' : 'gs-err'); return results.scl; }
    if (/\.epw$/.test(lower) || /^LOCATION,/i.test(text)) { const r = readEpw(text); if (!r.ok) { say(t('gridstudy.plant.epw.bad', { name }), 'gs-err'); return r; } weather = { place: { lat: r.location.lat, lon: r.location.lon, tz: r.location.tz }, hours: r.hours, city: r.location.city }; Object.assign(plant, { lat: r.location.lat, lon: r.location.lon, tz: r.location.tz }); save(); redraw('plant'); say(t('gridstudy.plant.epw.ok', { city: r.location.city || name })); return r; }
    if (/^\s*\{/.test(text)) { let raw; try { raw = JSON.parse(text); } catch { say(t('gridstudy.file.bad', { name }), 'gs-err'); return null; } if (!raw || raw.format !== M.FORMAT) { say(t('gridstudy.file.bad', { name }), 'gs-err'); return null; } setNet(raw); if (raw.relays) { devices = raw.relays; save(); } say(t('gridstudy.file.opened', { name, buses: net.buses.length, branches: net.branches.length })); return net; }
    if (/BUS DATA FOLLOWS/i.test(text)) { const r = M.netFromCdfText(text, name.replace(/\.[^.]+$/, '')); if (!r.ok) { say(t('gridstudy.file.bad', { name }), 'gs-err'); return null; } setNet(r.net); say(t('gridstudy.file.opened', { name, buses: net.buses.length, branches: net.branches.length })); return net; }
    const series = PL.parseSeries(text); if (series.ok) { loadFile = series.values; redraw('plant'); say(t('gridstudy.plant.load.ok', { name })); return series; }
    say(t('gridstudy.file.bad', { name }), 'gs-err'); return null;
  }
  const picker = (id, label, accept) => { const inp = el('input', { type: 'file', accept, hidden: true, 'data-gs-file': id, onchange: async () => { const f = inp.files && inp.files[0]; if (!f) return; if (f.size > 40e6) { say(t('gridstudy.file.big'), 'gs-err'); return; } openText(f.name, await f.text()); inp.value = ''; } }); return el('span', {}, inp, button('open-' + id, label, 'folder2-open', () => inp.click())); };
  function showOpen(id) { const b = bodies[id]; if (!b) return; if (b.body.hidden) { b.body.hidden = false; heads[id].setAttribute('aria-expanded', 'true'); heads[id].querySelector('i').className = 'bi bi-chevron-down'; put('open', [...open]); } b.build(b.body); }
  function setNet(raw) { net = M.cleanNet(raw); exampleId = ''; save(); stale(); for (const id of ['net', 'sld', 'lf', 'sc', 'stab']) redraw(id); push(); return net; }
  function loadExample(id) { if (!M.EXAMPLES[id]) return null; net = M.cleanNet(M.EXAMPLES[id]((k) => t(k))); exampleId = id; save(); stale(); for (const k of ['net', 'sld', 'lf', 'sc', 'stab']) redraw(k); push(); say(t('gridstudy.example.loaded', { name: t('gridstudy.example.' + id) })); return net; }

  // ------------------------------------------------------------------ sections
  const sections = {
    net(body) {
      const ex = select('example', Object.keys(M.EXAMPLES).map((k) => [k, t('gridstudy.example.' + k)]), exampleId || 'ieee14');
      body.replaceChildren(
        el('div', { className: 'gs-row' }, ex, button('example', t('gridstudy.example.load'), 'box-arrow-in-down', () => loadExample(ex.value)), picker('net', t('gridstudy.file.open'), '.json,.txt,.cdf,.scd,.ssd,.icd,.cid,.iid,.xml'), button('save', t('gridstudy.file.save'), 'download', () => { host.download(baseName() + '.gridstudy.json', JSON.stringify({ ...net, relays: devices }, null, 1), 'application/json'); say(t('gridstudy.file.saved')); })),
        exampleId === 'ieee14' ? el('p', { className: 'gs-note gs-warn' }, t('gridstudy.example.ieee14.note')) : exampleId === 'feeder' ? el('p', { className: 'gs-note' }, t('gridstudy.example.feeder.note')) : null,
        el('div', { className: 'gs-grid' }, field(t('gridstudy.f.name'), input('name', net.name, 'text', (e) => { net.name = e.target.value.slice(0, 120); save(); })), field(t('gridstudy.f.baseMVA'), input('baseMVA', net.baseMVA, 'number', (e) => { if (Number(e.target.value) > 0) net.baseMVA = Number(e.target.value); netChanged(); })),
          field(t('gridstudy.f.hz'), select('hz', [['50', '50 Hz'], ['60', '60 Hz']], String(net.hz), (e) => { net.hz = Number(e.target.value); netChanged(); })), field(t('gridstudy.f.lv'), select('lv', [['lv6', t('gridstudy.opt.lv6')], ['lv10', t('gridstudy.opt.lv10')]], net.lv, (e) => { net.lv = e.target.value; netChanged(); }))),
        el('p', { className: 'gs-note' }, t('gridstudy.units.help')),
        el('h4', {}, t('gridstudy.tab.buses', { n: net.buses.length })), editor('buses', BUS_COLS, net.buses, () => ({ id: nextId(net.buses, 'B'), name: '', kV: (net.buses[0] || {}).kV || 0, type: net.buses.length ? 'pq' : 'slack', V: 1, Pd: 0, Qd: 0, Gs: 0, Bs: 0 }), netChanged),
        el('h4', {}, t('gridstudy.tab.branches', { n: net.branches.length })), editor('branches', BR_COLS, net.branches, () => ({ id: nextId(net.branches, 'L'), kind: 'line', from: (net.buses[0] || {}).id || '', to: (net.buses[1] || {}).id || '', unit: 'pu', r: 0, x: 0.1, b: 0 }), netChanged),
        el('h4', {}, t('gridstudy.tab.gens', { n: net.gens.length })), editor('gens', GEN_COLS, net.gens, () => ({ id: nextId(net.gens, 'G'), bus: (net.buses[0] || {}).id || '', kind: 'gen', P: 0 }), netChanged),
        problemList(M.validate(net)));
    },
    sld(body) {
      const c = ctx();
      body.replaceChildren(net.buses.length ? picture(c.ents, { label: t('gridstudy.sec.sld') }) : el('p', { className: 'gs-note' }, t('gridstudy.net.empty')), el('p', { className: 'gs-note' }, t('gridstudy.sld.note')),
        el('div', { className: 'gs-row' }, (host.actions || []).filter((a) => a.where !== 'prot').map((a) => button(a.id, a.label, a.icon, () => act(a.run)))));
    },
    lf(body) {
      const r = results.lf, kids = [el('div', { className: 'gs-row' }, button('run-lf', t('gridstudy.lf.run'), 'play-fill', () => { run('lf'); say(results.lf && results.lf.ok ? t('gridstudy.lf.done', { n: results.lf.iterations }) : t('gridstudy.lf.none'), results.lf && results.lf.ok ? '' : 'gs-err'); }, 'btn-primary'), r && r.ok ? button('csv-lf', t('gridstudy.act.csv'), 'filetype-csv', () => { host.download(baseName() + '-load-flow.csv', reportCsv(net, results, t), 'text/csv'); say(t('gridstudy.act.csv.done')); }) : null, r && r.ok ? button('md', t('gridstudy.act.md'), 'file-earmark-text', () => { host.download(baseName() + ' calculation.md', reportMd(net, results, t), 'text/markdown'); say(t('gridstudy.act.md.done')); }) : null), el('p', { className: 'gs-note' }, t('gridstudy.lf.help'))];
      if (r && r.ok) kids.push(el('p', { className: 'gs-note gs-ok', 'data-gs-out': 'lf' }, t('gridstudy.lf.summary', { n: r.iterations, slackP: fx(r.slack.P), slackQ: fx(r.slack.Q), lossP: fx(r.loss.P, 3), load: fx(r.load.P) })),
        table([t('gridstudy.col.id'), t('gridstudy.col.Vpu'), t('gridstudy.col.kVres'), t('gridstudy.col.angle'), t('gridstudy.col.Pg'), t('gridstudy.col.Qg'), t('gridstudy.col.Pd'), t('gridstudy.col.Qd')], r.buses.map((b, i) => ({ cls: b.low || b.high ? 'gs-warn' : '', cells: [b.id, fx(b.V, 4), b.kV === null ? '–' : fx(b.kV, 3), fx(b.theta, 3), fx(b.Pg), fx(b.Qg), fx(net.buses[i].Pd), fx(net.buses[i].Qd)] }))),
        table([t('gridstudy.col.id'), t('gridstudy.col.Pf'), t('gridstudy.col.Qf'), t('gridstudy.col.Pt'), t('gridstudy.col.Qt'), t('gridstudy.col.loss'), t('gridstudy.col.loading')], r.branches.map((l) => ({ cls: l.loading > 1 ? 'gs-warn' : '', cells: [l.id, fx(l.Pf), fx(l.Qf), fx(l.Pt), fx(l.Qt), fx(l.loss, 3), l.loading === null ? '–' : fx(l.loading * 100, 0) + ' %'] }))), aid());
      if (r) kids.push(problemList(r.problems));
      body.replaceChildren(...kids);
    },
    sc(body) {
      const r = results.faults, types = ['3ph', 'll', 'lg', 'llg'];
      const boxes = types.map((ty) => el('label', { className: 'form-check form-check-inline m-0' }, el('input', { type: 'checkbox', className: 'form-check-input', 'data-gs': 'type.' + ty, checked: study.types.includes(ty), onchange: (e) => { study.types = types.filter((x) => (x === ty ? e.target.checked : study.types.includes(x))); if (!study.types.length) study.types = ['3ph']; save(); } }), ' ', el('span', { className: 'form-check-label' }, t('gridstudy.fault.' + ty))));
      const kids = [el('div', { className: 'gs-grid' }, field(t('gridstudy.f.which'), select('which', [['max', t('gridstudy.opt.max')], ['min', t('gridstudy.opt.min')]], study.which, (e) => { study.which = e.target.value; save(); })), field(t('gridstudy.f.Tk'), input('Tk', study.Tk, 'number', (e) => { study.Tk = e.target.value; save(); }))), el('div', { className: 'gs-row' }, boxes),
        el('div', { className: 'gs-row' }, button('run-sc', t('gridstudy.sc.run'), 'lightning-charge-fill', () => { run('sc'); say(results.faults && results.faults.ok ? t('gridstudy.sc.done', { n: results.faults.rows.length }) : t('gridstudy.sc.none'), results.faults && results.faults.ok ? '' : 'gs-err'); }, 'btn-primary')), el('p', { className: 'gs-note' }, t('gridstudy.sc.help'))];
      if (r && r.rows.length) { const pu = r.rows.some((x) => x.pu), u = pu ? ' pu' : ' kA';
        kids.push(table([t('gridstudy.col.bus'), t('gridstudy.col.fault'), t('gridstudy.col.Ik') + u, t('gridstudy.col.ip') + u, t('gridstudy.col.Ib') + u, t('gridstudy.col.Ith') + u, t('gridstudy.col.Sk'), 'κ', 'R/X', 'c'], r.rows.map((x) => ({ cells: x.none ? [x.bus, t('gridstudy.fault.' + x.type), t('gridstudy.sc.noearth'), '', '', '', '', '', '', ''] : [x.bus, t('gridstudy.fault.' + x.type), fx(x.Ik, 3), fx(x.ip, 3), fx(x.Ib, 3), fx(x.Ith, 3), fx(x.Sk, 1), fx(x.kappa, 3), fx(x.rx, 3), fx(x.c, 2)] })), 2), pu ? el('p', { className: 'gs-note gs-warn' }, t('gridstudy.sc.pu')) : null, el('p', { className: 'gs-note gs-warn' }, t('gridstudy.sc.far')), el('p', { className: 'gs-note gs-warn' }, t('gridstudy.sc.unread')), aid()); }
      if (r) kids.push(problemList(r.problems));
      body.replaceChildren(...kids);
    },
    stab(body) {
      const r = results.stab, busOpts = net.buses.map((b) => [b.id, b.id + (b.name ? ' ' + b.name : '')]);
      const kids = [el('div', { className: 'gs-grid' }, field(t('gridstudy.f.faultBus'), select('faultBus', busOpts, study.faultBus || (net.buses[0] || {}).id, (e) => { study.faultBus = e.target.value; save(); })), field(t('gridstudy.f.at'), input('at', study.at, 'number', (e) => { study.at = e.target.value; save(); })), field(t('gridstudy.f.clear'), input('clear', study.clear, 'number', (e) => { study.clear = e.target.value; save(); })), field(t('gridstudy.f.trip'), select('trip', [['', t('gridstudy.opt.notrip')], ...net.branches.map((l) => [l.id, l.id])], study.trip, (e) => { study.trip = e.target.value; save(); })), field(t('gridstudy.f.tEnd'), input('tEnd', study.tEnd, 'number', (e) => { study.tEnd = e.target.value; save(); }))),
        el('div', { className: 'gs-row' }, button('run-stab', t('gridstudy.stab.run'), 'activity', () => { run('stab'); const s = results.stab; say(s && s.ok ? t(s.stable ? 'gridstudy.stab.stable' : 'gridstudy.stab.lost.short', { spread: fx(s.spread, 1) }) : t('gridstudy.stab.none'), s && s.ok ? (s.stable ? '' : 'gs-warn') : 'gs-err'); }, 'btn-primary'), button('run-cct', t('gridstudy.stab.cct'), 'stopwatch', () => { run('cct'); const s = results.stab; say(s && s.ok ? (s.cctNone ? t('gridstudy.stab.cct.none') : t('gridstudy.stab.cct.done', { cct: fx(s.cct, 3) })) : t('gridstudy.stab.none'), s && s.ok ? '' : 'gs-err'); })), el('p', { className: 'gs-note' }, t('gridstudy.stab.help'))];
      if (r && r.ok) kids.push(el('p', { className: 'gs-note ' + (r.stable ? 'gs-ok' : 'gs-err'), 'data-gs-out': 'stab' }, t(r.stable ? 'gridstudy.stab.stable' : 'gridstudy.stab.lost.short', { spread: fx(r.spread, 1) }) + (r.cct !== undefined && r.cct !== null ? ' ' + t('gridstudy.stab.cct.done', { cct: fx(r.cct, 3) }) : r.cctNone ? ' ' + t('gridstudy.stab.cct.none') : '')),
        chart(Object.entries(r.delta).map(([id, d]) => ({ name: id, pts: d.map((v, i) => [r.t[i], v]) })), { xLabel: t('gridstudy.axis.time'), yLabel: t('gridstudy.axis.angle') }),
        table([t('gridstudy.col.machine'), t('gridstudy.col.E'), t('gridstudy.col.delta0'), t('gridstudy.col.Pm'), t('gridstudy.col.deltaMax')], Object.keys(r.delta).map((id) => ({ cells: [id, fx(r.E[id].mag, 4), fx(r.E[id].delta0, 2), fx(r.Pm[id] * net.baseMVA, 1), fx(Math.max(...r.delta[id]), 1)] }))), aid());
      if (r) kids.push(problemList(r.problems));
      body.replaceChildren(...kids);
    },
    prot(body) {
      const r = results.grade;
      const kids = [el('p', { className: 'gs-note' }, t('gridstudy.prot.help')), editor('devices', DEV_COLS, devices, () => ({ id: nextId(devices, 'R'), kind: 'relay', standard: 'iec', curve: 'NI', pickup: 100, tms: 0.1 }), () => { save(); results.grade = null; }),
        el('div', { className: 'gs-grid' }, field(t('gridstudy.f.currents'), input('currents', study.currents, 'text', (e) => { study.currents = e.target.value; save(); })), field(t('gridstudy.f.cti'), input('cti', study.cti, 'number', (e) => { study.cti = e.target.value; save(); }), t('gridstudy.f.cti.hint')), field(t('gridstudy.f.refKV'), input('refKV', study.refKV, 'number', (e) => { study.refKV = e.target.value; save(); }))),
        el('div', { className: 'gs-row' }, button('run-grade', t('gridstudy.prot.run'), 'graph-up', () => { run('grade'); const g = results.grade; say(g ? t('gridstudy.prot.done', { n: g.pairs.length, bad: g.problems.length }) : '', g && g.problems.some((p) => p.severity === 'error') ? 'gs-err' : ''); }, 'btn-primary'), r ? (host.actions || []).filter((a) => a.where === 'prot').map((a) => button(a.id, a.label, a.icon, () => act(a.run))) : null)];
      if (r) { kids.push(picture(TCC.plotEnts(r.curves), { label: t('gridstudy.sec.prot') }), el('p', { className: 'gs-note' }, t('gridstudy.prot.axes')));
        for (const p of r.pairs) kids.push(el('h4', {}, t('gridstudy.prot.pair', { down: p.down, up: p.up })), table([t('gridstudy.col.I'), t('gridstudy.col.tdown'), t('gridstudy.col.tup'), t('gridstudy.col.margin'), ''], p.rows.map((x) => ({ cls: x.ok ? '' : 'gs-err', cells: [fx(x.I, 0), fx(x.down, 3), fx(x.up, 3), fx(x.margin, 3), t(x.ok ? 'gridstudy.ok' : 'gridstudy.notok')] }))));
        kids.push(problemList(r.problems), aid()); }
      body.replaceChildren(...kids);
    },
    plant(body) {
      const r = results.plant, s = results.size, set = (k) => (e) => { plant[k] = e.target.value; save(); };
      const kids = [el('p', { className: 'gs-note' }, t('gridstudy.plant.help')),
        el('div', { className: 'gs-row' }, picker('epw', t('gridstudy.plant.epw'), '.epw'), picker('load', t('gridstudy.plant.loadfile'), '.csv,.txt'), weather ? el('span', { className: 'gs-note gs-ok' }, t('gridstudy.plant.epw.ok', { city: weather.city || '' })) : el('span', { className: 'gs-note gs-warn' }, t('gridstudy.plant.noweather')), loadFile ? el('span', { className: 'gs-note gs-ok' }, t('gridstudy.plant.load.own')) : null),
        el('div', { className: 'gs-grid' }, PLANT_FIELDS.map(([k, u]) => field(t('gridstudy.p.' + k) + (u ? ' (' + u + ')' : ''), input('plant.' + k, plant[k], 'number', set(k)))), field(t('gridstudy.p.shape'), select('plant.shape', Object.keys(PL.DAY_SHAPES).map((k) => [k, t('gridstudy.shape.' + k)]), plant.shape, set('shape')), t('gridstudy.p.shape.hint'))),
        el('div', { className: 'gs-row' }, button('run-plant', t('gridstudy.plant.run'), 'sun', () => { run('plant'); const p = results.plant; say(p ? t('gridstudy.plant.done', { pv: fx(p.pv, 0), ss: fx(p.selfSufficiency * 100, 1) }) : ''); }, 'btn-primary'))];
      if (r) kids.push(table([t('gridstudy.col.what'), t('gridstudy.col.kwh')], [['pv', r.pv], ['load', r.load], ['direct', r.direct], ['charged', r.charged], ['discharged', r.discharged], ['exported', r.exported], ['imported', r.imported], ['curtailed', r.curtailed], ['batteryLoss', r.batteryLoss]].map(([k, v]) => ({ cells: [t('gridstudy.r.' + k), fx(v, 0)] }))),
        el('p', { className: 'gs-note gs-ok', 'data-gs-out': 'plant' }, t('gridstudy.plant.summary', { ss: fx(r.selfSufficiency * 100, 1), sc: fx(r.selfConsumption * 100, 1), cycles: fx(r.cycles, 0), peakIn: fx(r.peakImport, 2), peakOut: fx(r.peakExport, 2), spec: fx(Number(plant.pvKw) > 0 ? r.pv / Number(plant.pvKw) : 0, 0) })),
        el('h4', {}, t('gridstudy.plant.months')), (() => { const top = Math.max(1, ...r.monthly.map((m) => Math.max(m.pv, m.load))); return el('div', {}, el('div', { className: 'gs-bars', role: 'img', 'aria-label': t('gridstudy.plant.months') }, r.monthly.map((m) => el('div', { style: 'height:' + (100 * m.pv / top).toFixed(1) + '%' }))), el('div', { className: 'gs-bars' }, r.monthly.map((m) => el('div', { className: 'gs-load', style: 'height:' + (100 * m.load / top).toFixed(1) + '%' }))), el('p', { className: 'gs-note' }, t('gridstudy.plant.months.key'))); })(),
        r.weather ? null : el('p', { className: 'gs-note gs-warn' }, t('gridstudy.plant.shapeonly')), r.ownLoad ? null : el('p', { className: 'gs-note gs-warn' }, t('gridstudy.plant.roundload')), aid());
      kids.push(el('h4', {}, t('gridstudy.plant.sizing')), el('div', { className: 'gs-grid' }, field(t('gridstudy.p.pvSizes'), input('plant.pvSizes', plant.pvSizes, 'text', set('pvSizes'))), field(t('gridstudy.p.batterySizes'), input('plant.batterySizes', plant.batterySizes, 'text', set('batterySizes'))), field(t('gridstudy.p.target'), input('plant.target', plant.target, 'number', set('target'))), field(t('gridstudy.p.costPerKw'), input('plant.costPerKw', plant.costPerKw, 'number', set('costPerKw')), t('gridstudy.p.cost.hint')), field(t('gridstudy.p.costPerKwh'), input('plant.costPerKwh', plant.costPerKwh, 'number', set('costPerKwh')))),
        el('div', { className: 'gs-row' }, button('run-size', t('gridstudy.plant.size'), 'grid-3x3', () => { run('size'); const z = results.size; say(z ? (z.pick ? t('gridstudy.plant.pick', { pv: fx(z.pick.pvKw, 1), b: fx(z.pick.batteryKwh, 1), ss: fx(z.pick.selfSufficiency * 100, 1) }) : t('gridstudy.plant.nopick', { best: fx(z.best.selfSufficiency * 100, 1) })) : ''); })));
      if (s) kids.push(table([t('gridstudy.p.pvKw'), t('gridstudy.p.batteryKwh'), t('gridstudy.col.ss'), t('gridstudy.col.sc'), t('gridstudy.r.imported'), t('gridstudy.r.exported'), t('gridstudy.col.cost')], s.rows.map((x) => ({ cls: s.pick === x ? 'gs-ok' : '', cells: [fx(x.pvKw, 1), fx(x.batteryKwh, 1), fx(x.selfSufficiency * 100, 1) + ' %', fx(x.selfConsumption * 100, 1) + ' %', fx(x.imported, 0), fx(x.exported, 0), x.cost == null ? '–' : fx(x.cost, 0)] })), 0),
        el('p', { className: 'gs-note ' + (s.pick ? 'gs-ok' : 'gs-warn'), 'data-gs-out': 'size' }, s.pick ? t('gridstudy.plant.pick', { pv: fx(s.pick.pvKw, 1), b: fx(s.pick.batteryKwh, 1), ss: fx(s.pick.selfSufficiency * 100, 1) }) : t('gridstudy.plant.nopick', { best: fx(s.best.selfSufficiency * 100, 1) })));
      body.replaceChildren(...kids);
    },
    scl(body) {
      const r = results.scl;
      const kids = [el('p', { className: 'gs-note' }, t('gridstudy.scl.help')), el('div', { className: 'gs-row' }, picker('scl', t('gridstudy.scl.open'), '.scd,.ssd,.icd,.cid,.iid,.sed,.xml'),
        button('scl-net', t('gridstudy.scl.fromnet'), 'diagram-3', () => { const text = SCL.writeScl(SCL.sclFromNetwork(net)); host.download(baseName() + '.ssd', text, 'application/xml'); const back = SCL.readScl(text); say(t('gridstudy.scl.written', { name: baseName() + '.ssd', n: back.problems.length })); }),
        r && r.ok ? button('scl-save', t('gridstudy.scl.save'), 'download', () => { host.download(r.name.replace(/(\.[^.]+)?$/, '-checked$1'), SCL.writeScl(sclDoc.root, sclDoc.prolog), 'application/xml'); say(t('gridstudy.scl.saved')); }) : null,
        r && r.ok && r.summary.substations.length ? button('scl-use', t('gridstudy.scl.use'), 'box-arrow-in-right', () => { const x = SCL.networkFromScl(sclDoc.root); setNet(x.net); open.add('net'); showOpen('net'); say(t(x.notes.bare ? 'gridstudy.scl.used.bare' : 'gridstudy.scl.used', { buses: x.net.buses.length, branches: x.net.branches.length, n: x.notes.bare })); }) : null)];
      if (r && r.ok) { const sm = r.summary, errs = r.problems.filter((p) => p.severity === 'error').length, warns = r.problems.filter((p) => p.severity === 'warning').length;
        kids.push(el('p', { className: 'gs-note ' + (errs ? 'gs-err' : warns ? 'gs-warn' : 'gs-ok'), 'data-gs-out': 'scl' }, t('gridstudy.scl.summary', { name: r.name, edition: r.edition, errors: errs, warnings: warns })),
          table([t('gridstudy.col.what'), t('gridstudy.col.count')], [[t('gridstudy.scl.header'), sm.header ? sm.header.id + ' ' + sm.header.version + ' ' + sm.header.revision : '–'], [t('gridstudy.scl.substations'), sm.substations.map((s) => s.name + ' (' + s.levels.map((l) => l.name + (l.kV ? ' ' + l.kV + ' kV' : '')).join(', ') + ')').join('; ') || '–'], [t('gridstudy.scl.bays'), String(sm.substations.reduce((a, s) => a + s.levels.reduce((b, l) => b + l.bays.length, 0), 0))], [t('gridstudy.scl.equipment'), String(sm.substations.reduce((a, s) => a + s.transformers + s.levels.reduce((b, l) => b + l.bays.reduce((c, y) => c + y.equipment.length, 0), 0), 0))], [t('gridstudy.scl.ieds'), sm.ieds.map((i) => i.name).join(', ') || '–'], [t('gridstudy.scl.subnets'), sm.subnetworks.map((n) => n.name + ' (' + n.aps.length + ')').join(', ') || '–'], [t('gridstudy.scl.templates'), sm.templates.LNodeType + ' / ' + sm.templates.DOType + ' / ' + sm.templates.DAType + ' / ' + sm.templates.EnumType]].map((cells) => ({ cells })), 9),
          sm.ieds.length ? table([t('gridstudy.scl.ied'), t('gridstudy.scl.maker'), t('gridstudy.scl.aps'), t('gridstudy.scl.lds'), t('gridstudy.scl.lns')], sm.ieds.map((i) => ({ cells: [i.name, i.manufacturer, i.accessPoints.join(', '), String(i.devices), String(i.nodes)] })), 3) : null,
          el('p', { className: 'gs-note gs-warn' }, t('gridstudy.scl.scope')), aid()); }
      if (r) kids.push(problemList(r.problems));
      body.replaceChildren(...kids);
    },
  };

  const depthCtx = { t, pfx: 'gs', ns: 'gridstudy', tip, button, say, get, put: (k, v) => put(k, v), download: (...a) => host.download(...a), extra: { devices: () => devList() }, hasKey: (k) => { try { return t(k) !== k; } catch { return false; } } };
  root.replaceChildren(el('div', { className: 'gs-panel' }, el('p', { className: 'gs-note gs-warn' }, t('gridstudy.notice')), ...(host.notes || []).map((n) => el('p', { className: 'gs-note' }, n)),
    ...['net', 'sld', 'lf', 'sc', 'stab', 'prot', 'plant', 'scl'].map((id) => fold(id, sections[id])),
    ...DEPTH_ORDER.map((id) => fold(id, (body) => buildTool(DEPTH_TOOLS[id], body, depthCtx))), status));
  const unoffer = offerBinderPage({ id: 'gridstudy', title: () => t('gridstudy.report.title') + ': ' + (net.name || ''), md: () => reportMd(net, results, t) });
  return {
    net: () => net, results, setNet, loadExample, openText, run,
    study(values) { Object.assign(study, values); save(); return study; },
    plant(values) { Object.assign(plant, values); save(); redraw('plant'); return plant; },
    devices(list) { if (list) { devices = list; save(); results.grade = null; redraw('prot'); } return devices; },
    show(id) { open.add(id); showOpen(id); },
    context: ctx,
    unmount() { unoffer(); for (const x of tips) { try { x.dispose(); } catch { /* gone */ } } document.getElementById('gs-panel-css')?.remove(); },
  };
}
export { LAYERS };
